// Draws the things on the pavement: one mesh for each kind and level of detail, holding whichever of them are in reach.
// Beside them: the glow round every lamp, the wires, and what lies flat in the road.
import * as THREE from 'three/webgpu';
import {
  Fn, abs, atan, attribute, cameraPosition, cameraWorldMatrix, clamp, cos, cross, dot, float, floor, fract, int, ivec2, length, max, min, mix, mod, normalize, oneMinus, positionGeometry, renderGroup, select, sin,
  smoothstep, sqrt, step, texture, textureLoad, transformNormalToView, uniform, varying, vec2, vec3, vec4,
} from './nodes';
import { solid } from './casters';
import { noiseTexture } from './noise';
import { GLOW, type Prop } from './props';
import type { Sky } from './sky';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type V3 = [number, number, number];

/** What the lamps need to know each frame. */
export class Glow {
  /** a lamp that should look bright, whatever the eye is used to */
  readonly screen = uniform(1).setGroup(renderGroup) as N;
  /** metres a pixel covers, at one metre away */
  readonly pixel = uniform(0.001).setGroup(renderGroup) as N;
  /** one texel for each thing that changes: 0 go, 1 amber, 2 stop; or for people 0 wait, 1 walk, 3 dark */
  readonly states: THREE.DataTexture;
  constructor(readonly sky: Sky, clocks: number, readonly america: boolean) {
    this.states = new THREE.DataTexture(new Uint8Array(Math.max(1, clocks) * 4), Math.max(1, clocks), 1);
    this.states.needsUpdate = true;
  }
  /** Is the lamp of this sort, on this clock, lit? */
  lit(glow: N, clock: N): N {
    const s = floor(textureLoad(this.states, ivec2(int(clock.add(0.5)), 0), int(0)).r.mul(255).add(0.5)), is = (a: N, b: number): N => step(abs(a.sub(b)), 0.5);
    return is(glow, GLOW.red).mul(is(s, 2)).add(is(glow, GLOW.amber).mul(is(s, 1))).add(is(glow, GLOW.green).mul(is(s, 0))).add(is(glow, GLOW.wait).mul(is(s, 0))).add(is(glow, GLOW.walk).mul(is(s, 1)));
  }
  hue(glow: N): N {
    const wait = this.america ? vec3(1, 0.30, 0.05) : vec3(1, 0.05, 0.02), walk = this.america ? vec3(0.9, 0.95, 1) : vec3(0.05, 1, 0.45);
    return select(glow.lessThan(2.5), vec3(1, 0.02, 0.006), select(glow.lessThan(3.5), vec3(1, 0.26, 0.004), select(glow.lessThan(4.5), vec3(0.01, 0.85, 0.26), select(glow.lessThan(5.5), wait, walk))));
  }
}

const unpack = (h: N): N => vec3(floor(h.div(65536)), floor(mod(h.div(256), 256)), mod(h, 256)).div(255);

export function propMaterial(g: Glow, glass = false): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial(glass ? { transparent: true, depthWrite: false, side: THREE.DoubleSide } : {});
  // at: place and yaw. more: clock, stretch of an arm, a colour, how strong its lamp is
  const at = attribute('at', 'vec4') as N, more = attribute('more', 'vec4') as N, paint = varying(attribute('paint', 'vec3')) as N, stuff = varying(attribute('stuff', 'vec3')) as N;
  const cs = cos(at.w), sn = sin(at.w), turn = (v: N): N => vec3(v.x.mul(cs).add(v.z.mul(sn)), v.y, v.z.mul(cs).sub(v.x.mul(sn)));
  m.positionNode = Fn(() => {
    const p = vec3(positionGeometry).toVar();
    p.z.assign(select(p.z.greaterThan(0.4), p.z.sub(0.4).mul(more.y).add(0.4), p.z));
    // feet go down into sloping ground
    p.y.assign(select(abs(p.y).lessThan(0.0005), float(-0.3), p.y));
    return turn(p).add(at.xyz);
  })();
  m.normalNode = transformNormalToView(normalize(varying(turn(attribute('normal', 'vec3')))));
  const tint = varying(unpack(more.z)) as N, glow = stuff.z;
  m.colorNode = vec4(mix(paint, tint.mul(tint), step(GLOW.tint - 0.5, glow)), glass ? 0.22 : 1);
  if (!glass) solid(m);
  m.roughnessNode = stuff.x;
  m.metalnessNode = stuff.y;
  if (glass) return m;
  const code = attribute('stuff', 'vec3').z as N, lamp = step(abs(code.sub(GLOW.lamp)), 0.5), lens = step(1.5, code).mul(step(code, GLOW.tint - 0.5));
  const lampLight = unpack(more.z).mul(more.w).mul(g.sky.darkness).mul(5);
  m.emissiveNode = varying(lampLight.mul(lamp).add(g.hue(code).mul(g.lit(code, more.x)).mul(lens).mul(1.25))).mul(g.screen);
  return m;
}

/** Everything of one kind, wherever it stands. */
export class Stock {
  readonly at: number[] = [];
  readonly more: number[] = [];
  private readonly meshes: THREE.Mesh[] = [];
  private readonly bufs: [THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute][] = [];
  constructor(readonly prop: Prop) {}

  add(x: number, y: number, z: number, yaw: number, more: { clock?: number; stretch?: number; tint?: number; power?: number } = {}): void {
    this.at.push(x, y, z, yaw);
    this.more.push(more.clock ?? 0, more.stretch ?? 1, more.tint ?? 0xffffff, more.power ?? 0);
  }

  build(mat: THREE.Material, into: THREE.Group): void {
    const n = this.at.length / 4;
    for (const shape of [this.prop.near, this.prop.far]) {
      const g = new THREE.InstancedBufferGeometry();
      for (const k of ['position', 'normal', 'paint', 'stuff']) g.setAttribute(k, shape.attributes[k]);
      g.setIndex(shape.index);
      const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('at', a); g.setAttribute('more', b);
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.castShadow = !this.meshes.length && !mat.transparent;
      mesh.receiveShadow = true;
      this.meshes.push(mesh);
      this.bufs.push([a, b]);
      into.add(mesh);
    }
  }

  /** Pick out what is in reach. */
  fill(e: THREE.Vector3, dir: THREE.Vector3, cosH: number, zoom: number): void {
    const r0 = this.prop.reach[0] * zoom, r1 = this.prop.reach[1] * zoom, n = [0, 0], A = this.at, M = this.more;
    for (let i = 0; i < A.length; i += 4) {
      const dx = A[i] - e.x, dy = A[i + 1] + this.prop.mid - e.y, dz = A[i + 2] - e.z;
      if (Math.abs(dx) > r1 || Math.abs(dz) > r1) continue;
      const L = Math.hypot(dx, dy, dz);
      if (L > r1 || (L > 60 && dx * dir.x + dy * dir.y + dz * dir.z < cosH * L)) continue;
      const l = L < r0 ? 0 : 1, k = n[l]++ * 4, a = this.bufs[l][0].array, b = this.bufs[l][1].array;
      for (let c = 0; c < 4; c++) { a[k + c] = A[i + c]; b[k + c] = M[i + c]; }
    }
    for (const l of [0, 1]) {
      this.meshes[l].visible = n[l] > 0;
      (this.meshes[l].geometry as THREE.InstancedBufferGeometry).instanceCount = n[l];
      if (!n[l]) continue;
      for (const b of this.bufs[l]) { b.clearUpdateRanges(); b.addUpdateRange(0, n[l] * 4); b.needsUpdate = true; }
    }
  }
}

const quad = (n: number, sets: Record<string, [number[], number]>): THREE.InstancedBufferGeometry => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const k in sets) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(sets[k][0]), sets[k][1]));
  g.instanceCount = n;
  return g;
};
const still = (g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh => {
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
};

export interface Halo { x: number; y: number; z: number; r: number; power: number; tone: V3; /** where it shines, and how much of it shows from behind */ face: V3; back: number; glow: number; clock: number }

/** Light spread in the eye and the air round a lamp. Far off it is all that is left of one: never smaller than a pixel or two. */
export function halos(list: Halo[], g: Glow): THREE.Mesh {
  const geo = quad(list.length, {
    at: [list.flatMap((h) => [h.x, h.y, h.z, h.r]), 4], tone: [list.flatMap((h) => [...h.tone, h.power]), 4], face: [list.flatMap((h) => [...h.face, h.back]), 4], code: [list.flatMap((h) => [h.glow, h.clock]), 2],
  });
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const at = attribute('at', 'vec4') as N, tone = attribute('tone', 'vec4') as N, face = attribute('face', 'vec4') as N, code = attribute('code', 'vec2') as N;
  const to = cameraPosition.sub(at.xyz), d = length(to).toVar(), u = to.div(max(d, 0.01)), least = g.pixel.mul(d).mul(1.7), size = max(at.w, least);
  const on = select(code.x.lessThan(1.5), float(1), g.lit(code.x, code.y));
  m.positionNode = at.xyz.add(u.mul(min(0.45, d.mul(0.3)))).add(cameraWorldMatrix[0].xyz.mul(positionGeometry.x).add(cameraWorldMatrix[1].xyz.mul(positionGeometry.y)).mul(size).mul(on));
  const shown = mix(face.w, float(1), smoothstep(-0.12, 0.3, dot(face.xyz, u)));
  // what is smaller than its pixel is dimmer for it, but less than it ought to be: that is how lamps look down a long street
  const thin = sqrt(clamp(at.w.div(size), 0, 1)).mul(smoothstep(4500, 1500, d));
  const light = varying(select(code.x.lessThan(1.5), tone.rgb, g.hue(code.x)).mul(tone.w).mul(shown).mul(thin).mul(on)).mul(g.sky.darkness).mul(g.screen);
  const far = varying(smoothstep(1, 2.5, least.div(at.w))), r = length(varying(positionGeometry.xy)), v = clamp(oneMinus(r), 0, 1);
  m.colorNode = vec4(light.mul(mix(v.mul(v).mul(v).mul(0.9).add(v.pow(12).mul(9)), v.mul(5), far)), 1);
  const mesh = still(geo, m);
  mesh.renderOrder = 20;
  return mesh;
}

export interface Wire { a: V3; b: V3; /** how far it hangs below the straight line at its middle */ sag: number; r: number }

/** Wires as ribbons that face the eye. One thinner than a pixel is drawn a pixel wide and that much fainter, with soft edges. */
export function wires(list: Wire[], g: Glow): THREE.Mesh {
  const K = 14, geo = new THREE.InstancedBufferGeometry(), p: number[] = [], ix: number[] = [];
  for (let i = 0; i <= K; i++) p.push(i / K, -1, 0, i / K, 1, 0);
  for (let i = 0; i < K; i++) ix.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.setIndex(ix);
  geo.setAttribute('wireA', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((w) => [...w.a, w.sag])), 4));
  geo.setAttribute('wireB', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((w) => [...w.b, w.r])), 4));
  geo.instanceCount = list.length;
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const a = attribute('wireA', 'vec4') as N, b = attribute('wireB', 'vec4') as N, t = positionGeometry.x as N;
  const q = mix(a.xyz, b.xyz, t).sub(vec3(0, a.w.mul(4).mul(t).mul(oneMinus(t)), 0)).toVar();
  const run = b.xyz.sub(a.xyz).add(vec3(0, a.w.mul(-4).mul(oneMinus(t.mul(2))), 0)), to = cameraPosition.sub(q), d = length(to), px = d.mul(g.pixel), thick = max(b.w, px.mul(0.5)), w = thick.add(px.mul(0.6));
  m.positionNode = q.add(normalize(cross(run, to).add(vec3(1e-5, 0, 0))).mul(w).mul(positionGeometry.y));
  const lit = g.sky.key.mul(0.005).add(g.sky.clear(vec3(0.01, 1, 0.01)).mul(0.012)), off = abs(varying(positionGeometry.y)).mul(varying(w));
  m.colorNode = vec4(lit, clamp(varying(thick).sub(off).div(varying(px)).add(0.5), 0, 1).mul(varying(b.w.div(thick).mul(smoothstep(320, 200, d)))));
  const mesh = still(geo, m);
  mesh.renderOrder = 5;
  return mesh;
}

export interface Plate { x: number; y: number; z: number; yaw: number; nx: number; nz: number; kind: Lid; seed: number }
/** A round cover, a drain; and round a tree's trunk a square of soil, a longer bed of it, an iron grate. */
export const enum Lid { cover, drain, soil, bed, iron }

/** What lies flat in the street: covers, drains, and the squares that trees stand in. */
export function plates(list: Plate[]): THREE.Mesh {
  const geo = quad(list.length, { at: [list.flatMap((h) => [h.x, h.y, h.z, h.yaw]), 4], lie: [list.flatMap((h) => [h.nx, h.nz, h.kind, h.seed]), 4] });
  geo.setIndex([0, 2, 1, 0, 3, 2]); // face up
  const m = new THREE.MeshStandardNodeMaterial({ alphaTest: 0.5 });
  const at = attribute('at', 'vec4') as N, lie = attribute('lie', 'vec4') as N, n = normalize(vec3(lie.x, 1, lie.y)), cs = cos(at.w), sn = sin(at.w);
  const flat = positionGeometry.xy.mul(select(lie.z.lessThan(0.5), vec2(0.36, 0.36), select(lie.z.lessThan(1.5), vec2(0.42, 0.26), select(abs(lie.z.sub(3)).lessThan(0.5), vec2(1.05, 0.62), vec2(0.64, 0.64))))) as N, tree = step(1.5, lie.z) as N;
  const x = flat.x.mul(cs).add(flat.y.mul(sn)), z = flat.y.mul(cs).sub(flat.x.mul(sn)), w = at.xyz.add(vec3(x, x.mul(lie.x).add(z.mul(lie.y)).negate(), z)), d = cameraPosition.sub(w);
  // drawn a little toward the eye, so that ground a few millimetres off does not swallow it
  m.positionNode = select(length(d).lessThan(mix(float(70), float(180), tree)), w.add(n.mul(0.012)).add(d.mul(0.006)), vec3(0, -1e4, 0));
  m.normalNode = transformNormalToView(varying(n));
  const p = varying(flat) as N, kind = varying(lie.z) as N, grate = step(0.5, kind), pit = step(1.5, kind), iron = step(3.5, kind), seed = varying(lie.w), r = length(p);
  const cell = fract(p.div(0.052)).sub(0.5), bump = smoothstep(0.34, 0.24, max(abs(cell.x), abs(cell.y))).mul(step(r, 0.27)), rim = smoothstep(0.285, 0.29, r).mul(smoothstep(0.305, 0.30, r));
  const cover = mix(vec3(0.035), vec3(0.075), bump).mul(oneMinus(rim.mul(0.85)));
  const slot = step(0.45, fract(p.x.div(0.05))).mul(step(abs(p.x), 0.36)).mul(step(abs(p.y), 0.20)).mul(step(0.018, abs(p.y)));
  // trodden soil with last year's leaves in it, edged with stone; or rings of iron bars with soil between them and round the trunk
  const hx = mix(float(0.64), float(1.05), pit.mul(oneMinus(step(0.5, abs(kind.sub(3)))))), hy = mix(float(0.64), float(0.62), pit.mul(oneMinus(step(0.5, abs(kind.sub(3)))))), edge = max(abs(p.x).sub(hx), abs(p.y).sub(hy)).negate(), fine = texture(noiseTexture(), p.div(0.9).add(seed.mul(7))), wide = texture(noiseTexture(), p.div(3.1).add(seed.mul(3)));
  const soil = mix(vec3(0.050, 0.037, 0.025), vec3(0.115, 0.088, 0.060), fine.g.mul(0.6).add(wide.r.mul(0.4))).add(vec3(0.10, 0.070, 0.028).mul(smoothstep(0.72, 0.80, fine.b))).mul(mix(float(1), float(0.55), smoothstep(0.45, 0.15, r)));
  const setts = vec3(0.24, 0.235, 0.22).mul(fine.r.mul(0.5).add(0.7)).mul(mix(float(0.35), float(1), smoothstep(0.0, 0.012, min(edge, abs(edge.sub(0.095)))))), kerbed = step(edge, 0.095);
  const bars = step(0.42, fract(r.div(0.062))).mul(step(0.25, r)), spokes = step(abs(fract(atan(p.y, p.x).div(6.2832).mul(8)).sub(0.5)), float(0.035).div(r.max(0.1))).mul(step(0.23, r)), rimmed = max(step(edge, 0.05), step(abs(r.sub(0.24)), 0.018)), metal = clamp(max(max(bars, spokes), rimmed), 0, 1);
  const square = mix(mix(soil, setts, kerbed), mix(soil.mul(0.45), vec3(0.060, 0.056, 0.052), metal), iron);
  m.colorNode = vec4(mix(mix(cover, mix(vec3(0.06), vec3(0.004), slot), grate).mul(seed.mul(0.5).add(0.75)), square, pit), select(grate.greaterThan(0.5), float(1), step(r, 0.345)));
  m.roughnessNode = mix(float(0.55), mix(float(0.95), float(0.6), metal.mul(iron)), pit);
  m.metalnessNode = mix(float(0.35), metal.mul(iron).mul(0.35), pit);
  const mesh = still(geo, m);
  mesh.receiveShadow = true;
  return mesh;
}
