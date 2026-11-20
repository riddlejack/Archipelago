// The shrubs' lobes (field.ts, LOBE records), drawn three ways from one instance buffer:
//   core      a lumpy ellipsoid: the shrub's dense body, shaded as one rounded mass; near the camera it shrinks a
//             little and darkens into the shaded inside of the shrub;
//   clusters  in the middle distance, a few dozen cards over the core, each a clump of the kind's twigs and leaves
//             (atlas.ts), turned to the eye and rooted toward the lobe's middle, so the outline is leafy and broken;
//   sprigs    near the camera, a shell of two hundred twigs over the core, each a card of one twig and its leaves.
// They hand over through bands, card by card and lobe by lobe (common.ts): sprigs inside `near`, clusters from there out to `far`, the canopy
// beyond. Lobes on the cliff (drapes, the slump and its curtain, anyone's clumps) are never canopy.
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
import {
  abs,
  attribute,
  fract,
  fwidth,
  cameraPosition,
  cameraViewMatrix,
  clamp,
  cos,
  cross,
  distance,
  dot,
  float,
  floor,
  length,
  max,
  mix,
  mod,
  normalize,
  positionGeometry,
  positionWorld,
  sin,
  smoothstep,
  step,
  texture,
  vec2,
  vec3,
} from 'three/tsl';
import { CLUSTER_M, COLS, SPRIG_M, TILE, tileOf, type HeathAtlas } from './atlas';
import { farShare, heathMaterial, nearShare, throughLeaves, noiseTexture, placeHash, plantHash, unpackColour, windPush, yawKind, yawed, type HeathUniforms, type N } from './common';
import { KIND, LOBE, PALETTE, SKIN_FAR, SKIN_YAW } from './field';

/** The sprig cards' albedo against the clusters' (see cardMaterial). */
export const SPRIG_GAIN = 1.5;

/** The share of the canopy's distance out to which the cluster cards are drawn. */
export const CLUSTER_FAR = 0.55;

/** An icosphere: 12 vertices subdivided `detail` times, indexed. */
export function icosphere(detail: number): { pos: Float32Array; index: Uint32Array } {
  const t = (1 + Math.sqrt(5)) / 2;
  const v: number[][] = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map((p) => {
    const l = Math.hypot(p[0], p[1], p[2]);
    return [p[0] / l, p[1] / l, p[2] / l];
  });
  let f: number[][] = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  for (let s = 0; s < detail; s++) {
    const cache = new Map<string, number>();
    const mid = (a: number, b: number): number => {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      let m = cache.get(key);
      if (m === undefined) {
        const p = [(v[a][0] + v[b][0]) / 2, (v[a][1] + v[b][1]) / 2, (v[a][2] + v[b][2]) / 2];
        const l = Math.hypot(p[0], p[1], p[2]);
        v.push([p[0] / l, p[1] / l, p[2] / l]);
        m = v.length - 1;
        cache.set(key, m);
      }
      return m;
    };
    const g: number[][] = [];
    for (const [a, b, c] of f) {
      const ab = mid(a, b);
      const bc = mid(b, c);
      const ca = mid(c, a);
      g.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    f = g;
  }
  return { pos: new Float32Array(v.flat()), index: new Uint32Array(f.flat()) };
}

/** Cards spread over a lobe: a Fibonacci sphere from the top down to `low` (the buried bottom has none). */
function cardGeometry(n: number, low: number, seedIn: number, sunk: number): BufferGeometry {
  const anchor = new Float32Array(n * 4 * 4);
  const corner = new Float32Array(n * 4 * 2);
  const rnd = new Float32Array(n * 4 * 4);
  const index = new Uint32Array(n * 6);
  let seed = seedIn;
  const r = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const cs: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let k = 0; k < n; k++) {
    const y = 1 - ((k + 0.5) / n) * (1 - low);
    const rr = Math.sqrt(Math.max(0, 1 - y * y));
    const phi = k * 2.399963 + r() * 0.5;
    const depth = r() < sunk ? 0.1 + 0.35 * r() : r() * 0.05;
    const a = [Math.cos(phi) * rr, y, Math.sin(phi) * rr];
    const rec = [r() * 6.283, r() * 2 - 1, r() * 2 - 1, r()];
    for (let q = 0; q < 4; q++) {
      const v = k * 4 + q;
      anchor.set([a[0], a[1], a[2], depth], v * 4);
      corner.set(cs[q], v * 2);
      rnd.set(rec, v * 4);
    }
    index.set([k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3], k * 6);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(n * 4 * 3), 3));
  g.setAttribute('anchor', new BufferAttribute(anchor, 4));
  g.setAttribute('corner', new BufferAttribute(corner, 2));
  g.setAttribute('crand', new BufferAttribute(rnd, 4));
  g.setIndex(new BufferAttribute(index, 1));
  return g;
}

/** The lumps that break a lobe's round: the same at a direction whoever draws it (core, clusters, sprigs). */
function lumpy(dir: N, seed: N): N {
  const s = seed.mul(6.283);
  return float(1)
    .add(sin(dot(dir, vec3(0.83, 0.31, -0.46)).mul(2.9).add(s)).mul(0.11))
    .add(sin(dot(dir, vec3(-0.27, 0.91, 0.31)).mul(5.3).add(s.mul(2.7))).mul(0.07))
    .add(sin(dot(dir, vec3(0.41, -0.22, 0.88)).mul(8.9).add(s.mul(5.1))).mul(0.04));
}

/** The record's frame. */
function lobeFrame() {
  const iA: N = attribute('iA', 'vec4');
  const iB: N = attribute('iB', 'vec4');
  const { yaw, kind } = yawKind(iA.w);
  const seed: N = placeHash(iA.x, iA.z);
  const c = cos(yaw);
  const s = sin(yaw);
  const radii: N = vec3(iB.x, iB.z, iB.y);
  return { iA, iB, kind, seed, c, s, radii };
}

/** The atlas's uv for a card corner (-1..1) in a kind's tile (the canvas is uploaded flipped: its top is v = 1). */
function atlasUv(kind: N, cluster: N, corner: N): N {
  // tileOf as nodes: ORDER in atlas.ts is OLEARIA, RHAGODIA, ALYXIA, LEUCOPOGON, CUSHION, MAT, SLUMP, DEAD (2..8 but
  // CUSHION 1, MAT 6, SLUMP 7, DEAD 8): position in that list
  const pos: N = mix(
    mix(kind.sub(2), float(4), step(abs(kind.sub(1)), float(0.5))),
    kind.sub(1),
    step(5.5, kind),
  );
  void KIND;
  const idx: N = pos.mul(2).add(cluster);
  const col: N = mod(idx, COLS);
  const row: N = floor(idx.div(COLS));
  const inset = 3 / (TILE * COLS);
  const size = 1 / COLS - inset * 2;
  const u0: N = col.div(COLS).add(inset);
  const v0: N = float(1).sub(row.add(1).div(COLS)).add(inset);
  return vec2(u0, v0).add(corner.mul(0.5).add(0.5).mul(size));
}
void tileOf;

export interface LobeLayer {
  meshes: Mesh[];
  data: Float32Array;
  count: number;
  capacity: number;
  set(count: number): void;
  grow(capacity: number): void;
}

/** One instance buffer drawn by several meshes (each base geometry with its material). */
function layer(parts: [BufferGeometry, MeshStandardNodeMaterial, string, boolean?][], capacity: number, shadowed: boolean): LobeLayer {
  const make = (cap: number) => {
    const data = new Float32Array(cap * LOBE);
    const buffer = new InstancedInterleavedBuffer(data, LOBE, 1);
    buffer.setUsage(DynamicDrawUsage);
    const geos = parts.map(([base]) => {
      const geo = new InstancedBufferGeometry();
      for (const [name, attr] of Object.entries(base.attributes)) geo.setAttribute(name, attr);
      geo.setIndex(base.index);
      geo.setAttribute('iA', new InterleavedBufferAttribute(buffer, 4, 0));
      geo.setAttribute('iB', new InterleavedBufferAttribute(buffer, 4, 4));
      geo.instanceCount = 0;
      return geo;
    });
    return { data, buffer, geos };
  };
  let st = make(capacity);
  const meshes = parts.map(([, material, name, own], k) => {
    const mesh = new Mesh(st.geos[k], material);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.receiveShadow = own ?? shadowed;
    mesh.castShadow = false;
    mesh.visible = false;
    return mesh;
  });
  const L: LobeLayer = {
    meshes,
    data: st.data,
    count: 0,
    capacity,
    set(count: number) {
      L.count = count;
      for (const g of st.geos) g.instanceCount = count;
      for (const m of meshes) m.visible = count > 0;
      st.buffer.clearUpdateRanges();
      st.buffer.addUpdateRange(0, count * LOBE);
      st.buffer.needsUpdate = true;
    },
    grow(cap: number) {
      if (cap <= L.capacity) return;
      const old = st;
      st = make(cap);
      // (all of it: a gather may grow the buffer part-way through writing it)
      st.data.set(L.data);
      L.data = st.data;
      L.capacity = cap;
      meshes.forEach((m, k) => (m.geometry = st.geos[k]));
      old.geos.forEach((g, k) => {
        for (const n of ['iA', 'iB']) g.deleteAttribute(n);
        for (const n of Object.keys(parts[k][0].attributes)) g.deleteAttribute(n);
        g.setIndex(null);
        g.dispose();
      });
    },
  };
  return L;
}

/**
 * A closed mass's lobe (field.ts SKIN_YAW: the alcove's thicket, sheet.ts) is shaded as part of the mass, not as a ball
 * (the final round, November 20): with its own sphere's normal each lobe's top took the sky and its underside the
 * hemisphere's warm ground, which the far albedo (SKIN_FAR) turns orange, so from his spot the thicket read as separate
 * balls with orange-brown rims. Its shading normal goes SKIN_FLAT of the way to the mass's outward normal (the record's
 * yaw, sheet.ts) tilted up by SKIN_UP; its leafy bump is SKIN_BUMP of the others'; its light (ao) falls to SKIN_AO where
 * its own sphere turns away from the mass's outside (the gaps between crowns) and is full where it faces out; and it
 * has no dead twigs (grey-brown cards on its rim, near). Measured at his spot: PATCH-FINAL.md.
 */
export const SKIN_FLAT = 0.75;
export const SKIN_UP = 0.35;
export const SKIN_BUMP = 0.6;
export const SKIN_AO = 0.45;

/** A closed mass's lobe (field.ts SKIN_YAW): its near colour, tinted to its far one from 80 to 220 m (SKIN_FAR); 1 else. */
function skinTint(w: N, dCam: N): N {
  const { yaw } = yawKind(w);
  return mix(vec3(1), vec3(SKIN_FAR[0], SKIN_FAR[1], SKIN_FAR[2]), step(SKIN_YAW, yaw).mul(smoothstep(80, 220, dCam)));
}

/** A closed mass's outward normal: its lobes' yaw (cos, sin: sheet.ts), tilted up by SKIN_UP. */
function massNormal(c: N, s: N): N {
  return normalize(vec3(c, SKIN_UP, s));
}

/** The core: a lumpy ellipsoid shaded as one mass. */
function coreMaterial(U: HeathUniforms, canopy: boolean, name: string, lit?: (p: N) => N): MeshStandardNodeMaterial {
  const m = heathMaterial({ roughness: 0.9 });
  m.name = name;
  const { iA, iB, seed, c, s, radii } = lobeFrame();
  const dir: N = positionGeometry;
  const dCam: N = distance(cameraPosition, iA.xyz);
  const toSprigs: N = nearShare(U, dCam);
  const toCanopy: N = canopy ? farShare(U, dCam) : float(0);
  // a dead shrub is twigs: its body is a small dark knot
  const { yaw: yawW, kind } = yawKind(iA.w);
  const dead: N = step(abs(kind.sub(KIND.DEAD)), float(0.5));
  // a lobe of a closed mass (field.ts SKIN_YAW): no dark underside of its own
  const skin: N = step(SKIN_YAW, yawW).toVarying('vHeathCoreSkin');
  const shape: N = lumpy(dir, seed).mul(mix(0.76, 0.96, toSprigs)).mul(mix(1, 0.4, dead));
  const local: N = dir.mul(radii).mul(shape);
  const up: N = clamp(dir.y.mul(0.5).add(0.5), 0, 1);
  const push: N = windPush(U, iA.x, iA.z, seed).mul(0.015).mul(up).mul(iB.z);
  const p: N = yawed(local, c, s).add(iA.xyz).add(vec3(U.windTo.x, 0, U.windTo.y).mul(push));
  // each lobe hands over to the canopy at its own distance in the band (the canopy's patch of it appears there)
  // the camera inside a shrub (the 2 m view stands about a metre over the ground, among the shrubs): the core goes as
  // the eye comes within its reach, so the view is through the shrub, not into a blur of its body
  const eyeIn: N = float(1).sub(smoothstep(length(radii).mul(0.75), length(radii).mul(1.05).add(0.2), dCam));
  m.positionNode = mix(p, iA.xyz, max(step(plantHash(iB.x), toCanopy), step(0.5, eyeIn)));
  const nSph: N = yawed(normalize(dir.div(radii)), c, s);
  const skinF: N = step(SKIN_YAW, yawW);
  const massN: N = massNormal(c, s);
  // (a closed mass's lobe: toward the mass's outward normal, SKIN_FLAT)
  const nW: N = mix(nSph, massN, skinF.mul(SKIN_FLAT)).toVarying('vHeathCoreN');
  const outV: N = dot(nSph, massN).toVarying('vHeathCoreOut');
  const nearV: N = toSprigs.toVarying('vHeathCoreNear');
  const colour: N = unpackColour(iB.w).mul(skinTint(iA.w, dCam)).toVarying('vHeathCoreColour');
  const upV: N = up.toVarying('vHeathCoreUp');
  const noise = noiseTexture();
  const wp: N = positionWorld;
  const fine: N = texture(noise, wp.xz.add(wp.y.mul(0.61)).div(0.9)).toVar();
  const fine2: N = texture(noise, wp.zx.sub(wp.y.mul(0.47)).div(0.37)).toVar();
  // leaf-sized speckle (about 3 cm), for the inside seen between the sprigs near the camera
  const tiny: N = texture(noise, wp.xz.add(wp.y.mul(0.83)).div(0.09)).toVar();
  // clumps of leaves with dark gaps between them (about 10 and 4 cm), so a shrub reads as foliage, not dough
  const leafy: N = smoothstep(0.26, 0.74, fine.r.mul(0.55).add(fine2.g.mul(0.45))).toVar();
  const near: N = float(1).sub(nearV);
  const bump: N = vec3(fine.g.sub(0.5), fine2.r.sub(0.5), fine.b.sub(0.5)).mul(mix(1.1, 1.6, near)).add(vec3(tiny.g.sub(0.5), 0, tiny.b.sub(0.5)).mul(near.mul(2)));
  m.normalNode = (cameraViewMatrix as N).transformDirection(normalize(normalize(nW).add(bump.mul(mix(float(1), float(SKIN_BUMP), skin)))));
  // near the camera the core is what shows between the sprigs: the shrub's own deep shade, leaves in it
  // (by the eye's own distance, not the hand-over's: the core darkens only where one can see into a shrub, a few
  // metres off, so at the hand-over to the clusters it is the same core in the same light)
  const closeK: N = float(1).sub(smoothstep(2, 9, dCam)).toVarying('vHeathCoreClose');
  const inside: N = mix(float(1), float(0.55), closeK);
  const speck: N = mix(float(1), smoothstep(0.25, 0.75, tiny.r).mul(0.9).add(0.25), closeK);
  // the tops catch the light and carry the season's new growth, a little yellower (the cover's lit tops)
  const tops: N = smoothstep(0.55, 0.95, normalize(nW).y).mul(nearV);
  // as the clusters leave (77 to 99 m) the core takes up their share of the light, so the dolly holds its brightness
  const lift: N = canopy ? mix(float(1), float(1.3), farShare(U, dCam, CLUSTER_FAR)) : float(1);
  m.colorNode = colour.mul(mix(0.5, 1.2, leafy)).mul(lift).mul(inside).mul(speck).mul(mix(vec3(1), vec3(1.1, 1.1, 1.04), tops));
  // (a closed mass's lobe: no dark underside of its own; dark where it turns from the mass's outside, SKIN_AO)
  const skinAo: N = mix(float(SKIN_AO), float(1), smoothstep(-0.2, 0.8, outV));
  m.aoNode = mix(mix(0.25, 1, smoothstep(0.1, 0.9, upV)), skinAo, skin).mul(mix(0.7, 1, leafy)).mul(inside);
  if (lit) (m as unknown as { receivedShadowNode: unknown }).receivedShadowNode = () => lit(positionWorld);
  if (lit) (m as unknown as { emissiveNode: unknown }).emissiveNode = throughLeaves(U, m.colorNode, nW, lit(positionWorld));
  return m;
}

/** Cards cut from the atlas: `cluster` cards face the eye (middle distance), sprig cards stand out of the lobe. */
function cardMaterial(U: HeathUniforms, atlas: HeathAtlas, cluster: boolean, canopy: boolean, name: string, lit?: (p: N) => N): MeshStandardNodeMaterial {
  const m = heathMaterial({ roughness: 0.8, side: DoubleSide });
  m.name = name;
  const { iA, iB, kind, seed, c, s, radii } = lobeFrame();
  const A: N = attribute('anchor', 'vec4');
  const cn: N = attribute('corner', 'vec2');
  const cr: N = attribute('crand', 'vec4');
  const dCam: N = distance(cameraPosition, iA.xyz);
  const toSimple: N = nearShare(U, dCam);
  // clusters stop at about half the canopy's distance: beyond, a lobe is ten to twenty pixels and its core alone
  // carries it (the cards were three of the middle view's five milliseconds); sprigs never reach the canopy
  const toCanopy: N = cluster ? farShare(U, dCam, CLUSTER_FAR) : canopy ? farShare(U, dCam) : float(0);
  const dir: N = A.xyz;
  const shape: N = lumpy(dir, seed).mul(float(1).sub(A.w));
  const nE: N = yawed(normalize(dir.div(radii)), c, s);
  const at: N = yawed(dir.mul(radii).mul(shape), c, s).add(iA.xyz);
  const reach: N = length(radii);
  const toEye: N = normalize(cameraPosition.sub(at));
  let right: N;
  let up: N;
  let size: N;
  if (cluster) {
    // rooted toward the lobe's middle: the card's up is the lobe's outward normal as seen
    const seen: N = nE.sub(toEye.mul(dot(nE, toEye)));
    const fallback: N = normalize(cross(toEye, cross(vec3(0, 1, 0), toEye)));
    up = normalize(mix(fallback, seen, step(0.05, length(seen))));
    right = normalize(cross(up, toEye));
    size = clamp(reach.mul(0.9), 0.3, 1.7).mul(mix(0.8, 1.2, cr.w));
  } else {
    // near: most cards are clumps of leaves lying over the lobe's surface, a few are single twigs standing out of it
    up = normalize(nE.add(vec3(cr.y, cr.z.mul(0.5), cr.z.negate()).mul(0.7)));
    const helper: N = mix(vec3(0, 1, 0), vec3(1, 0, 0), step(0.9, abs(up.y)));
    const t0: N = normalize(cross(helper, up));
    const b0: N = cross(up, t0);
    right = t0.mul(cos(cr.x)).add(b0.mul(sin(cr.x)));
    // the card is the tile's own span of world (a sprig 0.2 m, a clump 0.4 m), so a leaf is its real size whatever the
    // lobe (round two grew the cards with the lobe, to 0.6 m: leaves of 7 cm); a small lobe (a cushion, a mat) takes
    // smaller cards so they do not stand out past it
    const clumpCard: N = step(cr.w, float(0.68));
    size = mix(float(SPRIG_M), float(CLUSTER_M), clumpCard).mul(mix(0.85, 1.15, fract(cr.w.mul(7.3)))).mul(clamp(reach.div(0.55), 0.5, 1));
  }
  const flutter: N = sin(U.time.mul(mix(5.5, 8.5, cr.w)).add(cr.x.mul(3))).mul(0.005).mul(U.windSpeed.div(3)).mul(U.sway);
  const push: N = windPush(U, iA.x, iA.z, seed).mul(0.018).mul(clamp(dir.y.mul(0.5).add(0.5), 0, 1)).mul(iB.z);
  const foot: N = cluster ? float(-0.35) : mix(float(-0.12), float(-0.45), step(cr.w, float(0.68)));
  const p: N = at
    .add(right.mul(cn.x.mul(size.mul(0.5))))
    .add(up.mul(cn.y.mul(0.5).add(0.5).add(foot).mul(size)))
    .add(cross(right, up).mul(flutter))
    .add(vec3(U.windTo.x, 0, U.windTo.y).mul(push));
  // a sprig is drawn only near; a cluster only between near and the canopy; neither on the lobe's far side, where the
  // core hides it; and a cluster only on the lobe's rim as seen, where it makes the outline (the face toward the eye
  // is the core's leafy shading): most of the cost was cards no one could see
  const facing: N = cluster
    ? step(float(-0.3), dot(nE, toEye)).mul(step(dot(nE, toEye), float(0.62)))
    : step(float(-0.25), dot(nE, toEye));
  // each card comes or goes at its own point in a band (a dissolve by card, not a dither by pixel)
  const h1: N = fract(cr.w.mul(13.37).add(cr.x.mul(0.517)));
  const h2: N = fract(cr.w.mul(29.71).add(cr.y.mul(3.3)).add(0.5));
  const h3: N = fract(cr.y.mul(17.1).add(cr.z.mul(3.7)).add(seed));
  const nearEye: N = step(distance(cameraPosition, at), mix(0.3, 0.8, h3));
  const skinF: N = step(SKIN_YAW, yawKind(iA.w).yaw);
  const drawn: N = float(1).sub(nearEye).mul(cluster ? step(h1, toSimple).mul(float(1).sub(step(h2, toCanopy))) : float(1).sub(step(h1, toSimple))).mul(facing);
  m.positionNode = mix(iA.xyz, p, drawn);
  // dead twigs through the live shell (his 010, 015, 018: grey-brown dead wood in most shrubs, more in some): a share
  // of each lobe's cards, 5 to 25% by lobe, drawn from the dead tile in the dead colour (none on a closed mass's lobe)
  const deadShare: N = float(0.05).add(fract(seed.mul(7.13)).mul(0.2)).mul(float(1).sub(skinF));
  const deadCard: N = step(fract(cr.w.mul(41.3).add(cr.x.mul(0.31))), deadShare);
  const kindUsed: N = mix(kind, float(KIND.DEAD), deadCard);
  const uv: N = atlasUv(kindUsed, cluster ? float(1) : step(cr.w, float(0.68)), vec2(cn.x.mul(mix(float(-1), float(1), step(0.5, fract(cr.x.mul(5.7))))), cn.y)).toVarying(cluster ? 'vHeathClusterUv' : 'vHeathSprigUv');
  const massN: N = massNormal(c, s);
  const nEV: N = mix(nE, massN, skinF.mul(SKIN_FLAT)).toVarying(cluster ? 'vHeathClusterNE' : 'vHeathSprigNE');
  const outV: N = dot(nE, massN).toVarying(cluster ? 'vHeathClusterOut' : 'vHeathSprigOut');
  const skinV: N = skinF.toVarying(cluster ? 'vHeathClusterSkin' : 'vHeathSprigSkin');
  const faceV: N = cross(right, up).toVarying(cluster ? 'vHeathClusterF' : 'vHeathSprigF');
  const deadRgb = PALETTE[KIND.DEAD].base.map((v) => Math.pow(v / 255, 2.2));
  const colour: N = mix(unpackColour(iB.w).mul(skinTint(iA.w, dCam)), vec3(deadRgb[0], deadRgb[1], deadRgb[2]), deadCard).toVarying(cluster ? 'vHeathClusterColour' : 'vHeathSprigColour');
  // the inside of the shell is darker than its outside, and the underside darker than the top
  const openV: N = clamp(dir.y.mul(0.6).add(0.42), 0, 1).mul(float(1).sub(A.w.mul(1.8))).toVarying(cluster ? 'vHeathClusterOpen' : 'vHeathSprigOpen');
  const t: N = texture(atlas.leaves, uv);
  // seen large, a leaf is cut on its outline's distance (sharp at any magnification); seen small, on the mipmapped
  // coverage (the leaves' share kept at every distance); between, a blend over the texel's footprint
  const e: N = texture(atlas.edges, uv).r;
  const ew: N = max(fwidth(e).mul(0.7), float(0.002));
  const sharp: N = smoothstep(float(0.5).sub(ew), float(0.5).add(ew), e);
  const footprint: N = max(fwidth(uv.x), fwidth(uv.y)).mul(TILE * COLS);
  // (the coverage kept as the mipmaps thin it: a twig averaged into its background would fall under the alpha test and
  // the shell would empty with distance, showing its dark core: the dolly's darkening at the hand-over)
  const keep: N = clamp(float(1).add(max(footprint, 1).log2().mul(0.5)), 1, 2.5);
  const cover: N = mix(sharp, t.a.mul(keep), smoothstep(0.9, 1.8, footprint));
  // a card seen edge-on is a smear of its texture: it thins away as it turns from the eye (the shell is full enough
  // without it), and is gone side-on
  const eyeDir: N = normalize(cameraPosition.sub(positionWorld));
  const edgeOn: N = cluster ? float(1) : smoothstep(0.12, 0.38, abs(dot(normalize(faceV), eyeDir)));
  m.opacityNode = cover.mul(edgeOn);
  m.alphaTest = 0.3;
  m.alphaToCoverage = true;
  const eye: N = normalize(cameraPosition.sub(positionWorld));
  const face: N = normalize(faceV).mul(mix(float(-1), float(1), step(0, dot(faceV, eye))));
  m.normalNode = (cameraViewMatrix as N).transformDirection(normalize(mix(normalize(nEV), face, cluster ? 0.2 : 0.4)));
  // the atlas holds each leaf's lightness and tint as factors about grey (un-premultiplied, bled past its outline)
  const factor: N = t.rgb.mul(2);
  const tops: N = smoothstep(0.55, 0.95, normalize(nEV).y);
  const sprayV: N = vec2(fract(cr.y.mul(23.1).add(cr.x.mul(1.7))), fract(cr.z.mul(31.7).add(cr.w.mul(5.3)))).toVarying(cluster ? 'vHeathClusterSpray' : 'vHeathSprayV');
  const spray: N = mix(0.72, 1.18, sprayV.x).mul(mix(vec3(0.97, 1, 1.07), vec3(1.04, 1, 0.92), sprayV.y));
  // the sprig shell, seen from the hand-over's distance, as bright as the core and clusters it hands to (measured:
  // the dolly's patch with every plant whole against the default, australia-log.md round three, heath2)
  // (from a few metres the shell is leaves wall to wall, and takes its own colour; the gain comes in as its gaps open)
  const gain: N = cluster ? float(1) : mix(float(1), float(SPRIG_GAIN), smoothstep(3, 12, distance(cameraPosition, iA.xyz))).toVarying('vHeathSprigGain');
  m.colorNode = colour.mul(factor).mul(spray).mul(gain).mul(mix(vec3(1), vec3(1.1, 1.1, 1.04), tops));
  // the sky reaches the top of the shell and hardly into it or under it (his 010: dark insides, bright tops)
  const cardAo: N = mix(0.3, 0.95, openV);
  // (a closed mass's lobe: by the mass, as its core, not darker low on each lobe)
  m.aoNode = mix(cardAo, mix(float(SKIN_AO), float(0.95), smoothstep(-0.2, 0.8, outV)), skinV);
  // the sun's shade from the canopy's own bake (canopy.ts) in place of the shadow map, whose caster lies inside the
  // shrub and whose bias would shade it whole
  if (lit) (m as unknown as { receivedShadowNode: unknown }).receivedShadowNode = () => lit(positionWorld);
  if (lit) (m as unknown as { emissiveNode: unknown }).emissiveNode = throughLeaves(U, m.colorNode, nEV, lit(positionWorld));
  return m;
}

/** Core and clusters: the middle distance (and, near, the core under the sprigs). */
export function simpleLobes(U: HeathUniforms, atlas: HeathAtlas, capacity: number, canopy: boolean, name: string, shadowed = false, lit?: (p: N) => N): LobeLayer {
  const ico = icosphere(1);
  const base = new BufferGeometry();
  base.setAttribute('position', new BufferAttribute(ico.pos, 3));
  base.setIndex(new BufferAttribute(ico.index, 1));
  return layer(
    [
      // (no clifftop lobe takes the island's shadow: the canopy's caster lies just under its surface, and the engine's
      // bias, made to shade the foot of a wall, would count it as shade; their shade is their own form and the sky's)
      [base, coreMaterial(U, canopy, name + ' core', lit), name + ' core'],
      [cardGeometry(12, -0.1, 5150, 0.15), cardMaterial(U, atlas, true, canopy, name + ' clusters', lit), name + ' clusters'],
    ],
    capacity,
    shadowed || !!lit,
  );
}

/** The sprig shell, near the camera. */
export function sprigLobes(U: HeathUniforms, atlas: HeathAtlas, capacity: number, name: string, shadowed = false, lit?: (p: N) => N, cards = 220): LobeLayer {
  return layer([[cardGeometry(cards, -0.45, 9091, 0.3), cardMaterial(U, atlas, false, false, name, lit), name]], capacity, shadowed || !!lit);
}
