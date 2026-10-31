// Coast tussock grass (Poa poiformis): a fountain of thin blades, bluish grey-green, a share of them straw-dead, the
// tips carried downwind by the wind they grew in and swaying in the record's breeze. One instance record per tussock
// (field.ts, TUFT). Two draws: every blade near the camera; a fifth of them, wider, in the middle distance; the canopy
// far off. Each hands over blade by blade, and to the canopy tussock by tussock (common.ts).
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  MeshStandardNodeMaterial,
} from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, clamp, cos, cross, distance, dot, float, fract, max, mix, normalize, positionWorld, pow, sin, smoothstep, step, vec3 } from 'three/tsl';
import { TUFT_FAR, farShare, heathMaterial, nearShare, throughLeaves, placeHash, plantHash, unpackColour, windPush, yawKind, type HeathUniforms, type N } from './common';
import { TUFT } from './field';

export const BLADES = 120;
/** blades the middle distance keeps */
export const LITE = 14;
const SEGMENTS = 4;

function bladeGeometry(): BufferGeometry {
  const rows = SEGMENTS + 1;
  const nv = BLADES * rows * 2;
  const blade = new Float32Array(nv * 4);
  const seg = new Float32Array(nv * 2);
  const bid = new Float32Array(nv);
  const index: number[] = [];
  let seed = 4242;
  const r = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let b = 0; b < BLADES; b++) {
    // inner blades stand up, outer ones arch out and over; all curl down toward their tips
    const out = Math.pow(r(), 0.8);
    const az = r() * Math.PI * 2;
    const tilt = 0.08 + 0.75 * out + 0.1 * r();
    const len = 0.72 + 0.4 * r() - 0.15 * out;
    const curl = 0.5 + 1.5 * out * r() + 0.3 * r();
    for (let q = 0; q < rows; q++) {
      for (let side = 0; side < 2; side++) {
        const v = (b * rows + q) * 2 + side;
        blade.set([az, tilt, len, curl], v * 4);
        seg.set([q / SEGMENTS, side * 2 - 1], v * 2);
        bid[v] = b / BLADES;
      }
      if (q < SEGMENTS) {
        const a = (b * rows + q) * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(nv * 3), 3));
  g.setAttribute('blade', new BufferAttribute(blade, 4));
  g.setAttribute('bseg', new BufferAttribute(seg, 2));
  g.setAttribute('bid', new BufferAttribute(bid, 1));
  g.setIndex(index);
  return g;
}

export interface TuftLayer {
  mesh: Mesh;
  data: Float32Array;
  count: number;
  capacity: number;
  set(count: number): void;
  grow(capacity: number): void;
}

function material(U: HeathUniforms, lite: boolean, name: string, lit?: (p: N) => N): MeshStandardNodeMaterial {
  const m = heathMaterial({ roughness: 0.8, side: DoubleSide });
  m.name = name;
  const iA: N = attribute('iA', 'vec4');
  const iB: N = attribute('iB', 'vec4');
  const B: N = attribute('blade', 'vec4');
  const S: N = attribute('bseg', 'vec2');
  const id: N = attribute('bid', 'float');
  const { yaw, kind } = yawKind(iA.w);
  const deadShare: N = kind.div(8);
  const seed: N = placeHash(iA.x, iA.z);
  const h1: N = fract(sin(id.mul(91.7).add(seed.mul(37.1))).mul(43758.5453));
  const h2: N = fract(h1.mul(13.7).add(0.31));
  const t: N = S.x;
  const az: N = B.x.add(yaw);
  const dirH: N = vec3(cos(az), 0, sin(az));
  const across: N = vec3(sin(az).negate(), 0, cos(az));
  const height: N = iB.x;
  const reach: N = iB.y.div(max(height.mul(0.6), 0.05));
  const Lb: N = height.mul(B.z).mul(mix(0.82, 1.12, h1)).mul(1.1);
  const th0: N = B.y.mul(mix(0.85, 1.15, h2));
  const k: N = max(B.w.mul(mix(0.8, 1.2, h1)), 0.05);
  const th: N = th0.add(k.mul(t));
  const xr: N = Lb.div(k).mul(cos(th0).sub(cos(th))).mul(reach);
  const yr: N = Lb.div(k).mul(sin(th).sub(sin(th0)));
  // blades rise from a crown a few centimetres across
  const crown: N = height.mul(0.08).add(0.03).mul(h2);
  const lean: N = iB.z;
  const dCam: N = distance(cameraPosition, iA.xyz);
  const toLite: N = nearShare(U, dCam);
  const toCanopy: N = farShare(U, dCam, TUFT_FAR);
  const push: N = windPush(U, iA.x, iA.z, seed.add(id.mul(0.13))).mul(0.06).mul(t.mul(t)).mul(Lb);
  const w0: N = lite ? float(0.016) : float(0.0056);
  const width: N = w0.mul(pow(float(1).sub(t), 0.6)).mul(mix(0.8, 1.25, h2));
  const centre: N = iA.xyz
    .add(dirH.mul(crown.add(xr)))
    .add(vec3(0, yr, 0))
    .add(vec3(U.windTo.x, 0, U.windTo.y).mul(lean.mul(yr).add(push)));
  const p: N = centre.add(across.mul(S.y.mul(width.mul(0.5))));
  // the full plant loses its blades one by one through the near band and the few broad ones come in the same way;
  // far off the whole tussock hands over to the canopy at its own distance, where the canopy's patch of it appears
  const hb: N = fract(h1.mul(7.77).add(h2.mul(3.1)).add(0.13));
  const gone: N = lite ? max(step(plantHash(iB.x), toCanopy), float(1).sub(step(hb, toLite))) : step(hb, toLite);
  m.positionNode = mix(p, iA.xyz, gone);
  // light: the blade's own face, leaning on the sky's up so a blade seen edge-on is not black
  const tangent: N = dirH.mul(sin(th)).add(vec3(0, cos(th), 0));
  const bn: N = normalize(cross(tangent, across));
  const nV: N = normalize(bn.mul(0.55).add(vec3(0, 1, 0).mul(0.45)).add(dirH.mul(0.25))).toVarying('vTuftN');
  const dead: N = step(h1, deadShare.mul(mix(0.6, 1.5, B.y.div(0.95))));
  const live: N = unpackColour(iB.w);
  const straw: N = vec3(0.36, 0.29, 0.13).mul(mix(0.8, 1.15, h2));
  // live blades dry toward their tips
  const tip: N = smoothstep(0.6, 1, t).mul(0.3);
  const colour: N = mix(mix(live, straw, tip.mul(0.6)), straw, dead).toVarying('vTuftColour');
  const aoV: N = mix(0.3, 1, smoothstep(0, 0.7, t)).toVarying('vTuftAO');
  const toEye: N = normalize(cameraPosition.sub(positionWorld));
  const nn: N = normalize(nV).mul(mix(float(-1), float(1), step(0, dot(nV, toEye))));
  m.normalNode = (cameraViewMatrix as N).transformDirection(normalize(mix(nn, vec3(0, 1, 0), 0.3)));
  m.colorNode = colour;
  m.aoNode = aoV;
  if (lit) (m as unknown as { receivedShadowNode: unknown }).receivedShadowNode = () => lit(positionWorld);
  if (lit) (m as unknown as { emissiveNode: unknown }).emissiveNode = throughLeaves(U, colour, nV, lit(positionWorld));
  void clamp;
  return m;
}

export function tuftLayer(U: HeathUniforms, capacity: number, lite: boolean, name: string, shadowed = false, lit?: (p: N) => N): TuftLayer {
  const base = bladeGeometry();
  const make = (cap: number) => {
    const geo = new InstancedBufferGeometry();
    for (const [n, a] of Object.entries(base.attributes)) geo.setAttribute(n, a);
    geo.setIndex(base.index);
    if (lite) geo.setDrawRange(0, LITE * SEGMENTS * 6);
    const data = new Float32Array(cap * TUFT);
    const buffer = new InstancedInterleavedBuffer(data, TUFT, 1);
    buffer.setUsage(DynamicDrawUsage);
    geo.setAttribute('iA', new InterleavedBufferAttribute(buffer, 4, 0));
    geo.setAttribute('iB', new InterleavedBufferAttribute(buffer, 4, 4));
    geo.instanceCount = 0;
    return { geo, buffer, data };
  };
  let { geo, buffer, data } = make(capacity);
  const mesh = new Mesh(geo, material(U, lite, name, lit));
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.receiveShadow = shadowed || !!lit;
  mesh.castShadow = false;
  mesh.visible = false;
  const L: TuftLayer = {
    mesh,
    data,
    count: 0,
    capacity,
    set(count: number) {
      L.count = count;
      geo.instanceCount = count;
      mesh.visible = count > 0;
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(0, count * TUFT);
      buffer.needsUpdate = true;
    },
    grow(cap: number) {
      if (cap <= L.capacity) return;
      const old = geo;
      ({ geo, buffer, data } = make(cap));
      // (all of it: a gather may grow the buffer part-way through writing it)
      data.set(L.data);
      L.data = data;
      L.capacity = cap;
      mesh.geometry = geo;
      for (const n of ['iA', 'iB']) old.deleteAttribute(n);
      for (const n of Object.keys(base.attributes)) old.deleteAttribute(n);
      old.setIndex(null);
      old.dispose();
    },
  };
  return L;
}
