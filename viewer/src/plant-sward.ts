// The ground's cover: grass about the eye in three rings, and stones where nothing roots. A tile of blades is drawn many
// times over; the vertex shader plants each blade, asks the ground what grows there and drops the ones that don't.
import { fill as buried } from './snow';
import * as THREE from 'three/webgpu';
import {
  Fn, abs, attribute, clamp, cos, dot, float, floor, fract, int, ivec2, length, max, mix, normalize, oneMinus, positionWorld, property, renderGroup, select, sign, sin,
  smoothstep, step, texture, textureLoad, time, cross, dFdx, dFdy, transformNormalToView, uniform, uniformArray, varyingProperty, vec2, vec3, vec4,
} from './nodes';
import type { PlantsDoc } from './load';
import { aside } from './aside';
import { noiseTexture } from './noise';
import { BED, FOREST, GRAVEL, type PlantGround, ROCK, SAND, SCRUB, SOIL } from './plant-ground';
import type { Turf } from './plant-wander';
import { gathered } from './rocks';
import { OWN, REST } from './grass-colour';
import type { Sky } from './sky';
import { FALLEN, LYING, STREWN, fallenMap, leafMaterial, leaves, type FallenDoc } from './plant-leaves';
import { TUFTS, tuftMaterial, tuftRow, tuftShape, type TuftSheet } from './plant-tuft';
import type { Layers } from './terrain';
import { STONES, type Cut, type Ring } from './sward-sums';

export { scatter, stone, type Ring } from './sward-sums';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export const ROWS = 17;

/** how many first views have the tall grass before them trodden down */
export const FRONTS = 3;
export interface Shared { eye: N; /** where people stand to look, x and z, and which way */ front: N; px: N; gust: (xz: N) => N; ground: Turf; sky: Sky; table: THREE.DataTexture; /** the usual colour of the country's rock, where that is known */ rock: readonly number[] | null; /** and whether it came up as lava: grey stones without a crystal to be seen, in slabs */ molten: boolean; /** how much of all that falls from the trees lies there now, 0 to 1 */ lying: N; /** and how much of that is brown by now, over what always is */ stale: N; /** the shares of them that have points, and bays */ lobed: N }

/** The builder's swards as a texture: height, fullness, width, tussocks; bend, seed, dry, rows; its own green, stones, how grey that green is, stones that lie even between their drifts; its tuft (plant-tuft.ts). */
export function swardTable(d: PlantsDoc): THREE.DataTexture {
  const t = new Float32Array(ROWS * 4 * 4);
  const stones: Record<number, number> = { [GRAVEL]: 1, [BED]: 1, [ROCK]: 0.35, [SOIL]: 0.20, [SCRUB]: 0.10, [SAND]: 0.02, [FOREST]: 0.02 };
  // where little grows nothing hides them: wind and rain carry the fine earth off and leave its stones
  const strewn: Record<number, number> = ({ desert: { [SOIL]: 0.75, [SCRUB]: 0.60 }, steppe: { [SOIL]: 0.45, [SCRUB]: 0.32 }, mediterranean: { [SOIL]: 0.55, [SCRUB]: 0.42 } } as Record<string, Record<number, number>>)[d.kind] ?? {};
  d.sward.forEach((s, i) => {
    t.set([s[0], s[1], s[2] / 1000, s[3]], i * 4);
    t.set([s[4], s[5], s[6], s[7]], (ROWS + i) * 4);
    t.set([s[9] ?? OWN[i] ?? REST, strewn[i] ?? stones[i] ?? 0, s[8] ?? 0, (strewn[i] ?? 0) * 0.35], (ROWS * 2 + i) * 4);
    t.set(tuftRow(d, i), (ROWS * 3 + i) * 4);
  });
  const x = new THREE.DataTexture(t, ROWS, 4, THREE.RGBAFormat, THREE.FloatType);
  x.needsUpdate = true;
  return x;
}

/** The sward's first two rows as the river has changed them: on a bar next to nothing where floods wash it, seedlings above and turf at the top of it; elsewhere a meadow kept full and tall. */
export function watered(row: N, A: N, B: N, C: N, feed: N): void {
  const bar = step(row.toFloat().sub(GRAVEL).abs(), 0.5).toVar(), up = smoothstep(0.42, 0.98, feed).toVar(), rich = mix(smoothstep(0.1, 0.7, feed), up, bar).toVar();
  A.assign(vec4(A.x.mul(mix(float(1), mix(float(1.15), float(1.7), bar), rich)), max(A.y, mix(rich.mul(0.98), up.mul(up).mul(1.05).add(up.mul(0.10)), bar)), mix(A.z, float(0.0050), rich), mix(A.w, float(0.42), rich)));
  B.z.assign(B.z.mul(oneMinus(rich.mul(0.7))));
  C.x.assign(mix(C.x, float(0.35), rich));
}

/** Light on something thin (`sun`: the share of the sun that shows): it takes the sun on whichever side it falls (as far as `turn` lets it), and glows when that is the far side. */
export function thin(sky: Sky, eye: N, normal: N, up: N, col: N, leaf: N, soft: N, turn: N = leaf, felt = 0.25): { col: N; normal: N; sun: N } {
  const n = normalize(normal), v = normalize(eye.sub(positionWorld)), l = sky.sunDir;
  // green lets light through; felted grey leaves and wood let little
  const clear = smoothstep(felt, 0.75, col.g.sub(col.b).div(max(col.g, 1e-3)));
  const nl = dot(n, l), through = smoothstep(0.12, -0.2, nl.mul(sign(dot(n, v)))).mul(leaf).mul(clear);
  // straight through toward the eye it is brightest
  const ahead = clamp(dot(v, l).negate(), 0, 1).pow(4);
  const lit = normalize(mix(n.mul(select(nl.lessThan(0), float(-1), float(1))), up, soft));
  // what lets no light through shows its shaded side to an eye that faces the sun
  const shut = felt > 0.3 ? oneMinus(clamp(dot(v, l).negate(), 0, 1).mul(oneMinus(clear)).mul(leaf.min(1)).mul(0.62)) : float(1);
  return { sun: shut, col: col.mul(mix(vec3(1), vec3(1.15, 1.32, 0.50).mul(ahead.mul(felt > 0.3 ? 0.4 : 1.1).add(0.85)), through)), normal: normalize(mix(n, lit, turn.mul(mix(turn, float(1), clear)))) };
}

export const hash2 = (c: N): N => {
  const p = c.sub(floor(c.div(1024)).mul(1024)), q = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.1030, 0.0973))).toVar();
  const s = q.add(dot(q, q.yzx.add(33.33))).toVar();
  return fract(s.xxy.add(s.yzz).mul(s.zyx));
};

class Tiles {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly at: THREE.InstancedBufferAttribute;
  /** tiles about the eye, nearest first */
  private readonly order: Int16Array;
  count = 0;

  constructor(readonly ring: Ring, public any: Uint8Array, readonly side: number, mat: THREE.Material, readonly shape: THREE.BufferGeometry, readonly want = 0) {
    for (const k of Object.keys(shape.attributes)) this.geo.setAttribute(k, shape.getAttribute(k));
    // the blades come in the order they are dropped in, so the first half is a thinner sward
    this.geo.index = want === 1 && !ring.stone ? new THREE.BufferAttribute(shape.index!.array.slice(0, Math.floor(shape.index!.count / 6) * 3), 1) : shape.index;
    const R = Math.ceil(ring.band[3] / ring.size) + 1, o: [number, number, number][] = [];
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const d = Math.hypot(Math.max(0, Math.abs(i) - 1), Math.max(0, Math.abs(j) - 1)) * ring.size;
      if (d < ring.band[3]) o.push([i, j, Math.hypot(i, j)]);
    }
    o.sort((a, b) => a[2] - b[2]);
    this.order = Int16Array.from(o.flatMap((v) => [v[0], v[1]]));
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(o.length * 4), 4);
    this.at.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('tile', this.at);
    this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }

  get triangles(): number { return (this.count * this.geo.index!.count) / 3; }

  select(e: THREE.Vector3, view: THREE.Frustum, ball: THREE.Sphere, g: Turf): void {
    const s = this.ring.size, out = this.at.array as Float32Array, ci = Math.floor((e.x - g.x0) / s), cj = Math.floor((e.z - g.z0) / s);
    const near = this.ring.band[0], far = this.ring.band[3];
    let n = 0;
    for (let q = 0; q < this.order.length; q += 2) {
      const i = ci + this.order[q], j = cj + this.order[q + 1];
      if (i < 0 || j < 0 || i >= this.side || j >= this.side || !this.any[j * this.side + i] || (this.want && this.any[j * this.side + i] !== this.want)) continue;
      const x = g.x0 + i * s, z = g.z0 + j * s, cx = x + s / 2, cz = z + s / 2, y = g.height(cx, cz);
      const d = Math.hypot(cx - e.x, y - e.y, cz - e.z), r = s * 0.95 + 0.4;
      if (d - r > far || d + r < near) continue;
      ball.center.set(cx, y + 0.2, cz);
      ball.radius = r;
      if (!view.intersectsSphere(ball)) continue;
      const h = Math.imul(Math.round(x / s) * 73856093 ^ Math.round(z / s) * 19349663, 0x9e3779b1) >>> 8; // (by where it is on the ground, for that may be laid out anew)
      out[n * 4] = x; out[n * 4 + 1] = z; out[n * 4 + 2] = h & 3; out[n * 4 + 3] = ((h >> 2) & 4095) / 4096;
      n++;
    }
    this.count = this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n) { this.at.clearUpdateRanges(); this.at.addUpdateRange(0, n * 4); this.at.needsUpdate = true; }
  }
}

export const pack = (a: Record<string, [Float32Array, number]>, idx: number[] | Uint16Array | Uint32Array): THREE.BufferGeometry => {
  const g = new THREE.BufferGeometry();
  for (const k of Object.keys(a)) g.setAttribute(k, new THREE.BufferAttribute(a[k][0], a[k][1]));
  g.setIndex(Array.isArray(idx) ? idx : new THREE.BufferAttribute(idx, 1));
  return g;
};

/** Where a tile's thing stands, its own four numbers, and its rank. */
export function placed(ring: Ring): { xz: N; r: N; rank: N } {
  const tile = attribute('tile', 'vec4') as N, a = tile.z.mul(Math.PI / 2), c = cos(a), s = sin(a), p = (attribute('position', 'vec3') as N).toVar(), q = p.xy.sub(0.5);
  return {
    xz: tile.xy.add(vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c))).add(0.5).mul(ring.size)).toVar(),
    r: fract((attribute('rnd', 'vec4') as N).add(tile.w.mul(vec4(1, 7.31, 13.7, 29.3)))).toVar(),
    rank: p.z,
  };
}

export const share = (ring: Ring, d: N): N => smoothstep(ring.band[0], ring.band[1], d).mul(oneMinus(smoothstep(ring.band[2], ring.band[3], d)));
/** The same for a heap, where one ring has all of its stones out before the last takes any away: two halves of a heap have holes in them. */
const packedShare = (ring: Ring, d: N): N => { const [a, b, c, e] = ring.band; return smoothstep(a, (a + b) / 2, d).mul(oneMinus(smoothstep((c + e) / 2, e, d))); };

/** The skin of a river's cobbles. The grain is the stone's own, `at` a place inside it and what kind it is of: most are speckled or plain, a few have veins or beds, each at its own slant. */
function cobbleSkin(m: THREE.MeshStandardNodeMaterial, col: N, nor: N, wet: N, at: N, /** which way its own surface looks there, before it was turned or lit */ face: N, molten: boolean, lone?: { /** the ground's colour about it */ earth: N; /** metres over the ground */ up: N; /** 0 a river's stone, 1 one that broke off and never rolled */ broken: N }): void {
  const own = property('vec3', 'cobbleN');
  m.colorNode = Fn(() => {
    const q = at.xyz.toVar(), kind = at.w.toVar(), n = normalize(nor).toVar();
    if (lone) { // a broken stone has faces, not a round
      const p = positionWorld, g = cross(dFdx(p), dFdy(p)).toVar(), f = g.div(length(g).max(1e-12)).toVar();
      n.assign(normalize(mix(n, f.mul(select(dot(f, n).lessThan(0), float(-1), float(1))), lone.broken.mul(0.85))));
    }
    const a = abs(face).toVar(), k = a.mul(a).mul(a).toVar(), T = texture(noiseTexture());
    k.divAssign(k.x.add(k.y).add(k.z));
    // seen from three sides, so that nothing is drawn out down a steep one
    const grain = (f: number) => T.sample(q.zy.mul(f)).mul(k.x).add(T.sample(q.xz.mul(f)).mul(k.y)).add(T.sample(q.xy.mul(f)).mul(k.z)).toVar();
    const fine = grain(7.3), mid = grain(1.9), mica = grain(26), crystal = molten ? 0.05 : 0.42, laid = molten ? 0.97 : 0.86, granite = step(kind, crystal), plain = step(crystal, kind).mul(step(kind, laid)), bedded = step(laid, kind);
    const c = col.mul(fine.r.sub(0.5).mul(mix(float(0.30), float(0.95), granite)).add(mid.g.sub(0.5).mul(0.55)).add(1)).toVar();
    // granite: pale and black crystals, a few millimetres each; the rest are rubbed and pitted finer still
    c.mulAssign(mix(mica.r.add(mica.b).sub(1).mul(0.35).add(1), smoothstep(0.60, 0.68, mica.g).mul(0.45).sub(smoothstep(0.42, 0.34, mica.g).mul(0.6)).add(1), granite));
    const way = normalize(vec3(kind.mul(91).sin(), kind.mul(57).cos(), kind.mul(33).sin())), along = q.dot(way).mul(mix(float(70), float(190), kind.mul(47).fract())).add(mid.r.mul(5)).toVar();
    // (beds too fine for a pixel are one tone, not a comb)
    c.mulAssign(along.sin().mul(smoothstep(2, 0.7, abs(dFdx(along)).add(abs(dFdy(along))))).mul(bedded).mul(0.16).add(1));
    // a vein of quartz in one of a dozen
    c.assign(mix(c, vec3(0.55, 0.53, 0.49), smoothstep(0.035, 0.012, abs(mid.b.sub(0.5))).mul(plain).mul(step(kind.mul(13).fract(), 0.2)).mul(0.6)));
    // it lies in the ground, not on it: earth to an uneven line about its foot, and some of it dusted over the rest
    if (lone) c.assign(mix(c, lone.earth.mul(0.85), smoothstep(0.024, 0.0, lone.up.add(mid.r.sub(0.5).mul(0.05)).add(fine.g.sub(0.5).mul(0.012))).mul(0.85).max(smoothstep(0.45, 0.62, mid.b).mul(0.35))));
    own.assign(normalize(n.add(vec3(fine.g, fine.b, fine.r).sub(0.5).mul(0.28).add(vec3(mica.g, mica.r, mica.b).sub(0.5).mul(0.45)))));
    return vec4(c.mul(mix(vec3(1), molten ? vec3(0.37, 0.36, 0.35) : vec3(0.34, 0.245, 0.16), wet)), 1);
  })();
  m.normalNode = transformNormalToView(own);
  m.roughnessNode = mix(float(0.92), float(0.34), wet);
  m.metalnessNode = float(0);
}

function pebbleMaterial(ring: Ring, S: Shared, terraced: boolean, packed = false): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial(), { ground } = S, big = ring.band[0] > 0;
  m.userData.snow = 'twigs';
  const vCol = varyingProperty('vec3', 'vStoneCol') as N, vNor = varyingProperty('vec3', 'vStoneNor') as N, vWet = varyingProperty('vec4', 'vStoneWet') as N, vEarth = varyingProperty('vec3', 'vStoneEarth') as N, vAt = varyingProperty('vec4', 'vStoneAt') as N, vFace = varyingProperty('vec3', 'vStoneFace') as N;
  const grey = S.rock && (S.rock[0] + S.rock[1] + S.rock[2]) / 3; // (what makes a lava cliff brown is its rust and its moss, and a river has rubbed them off)
  const of = (any: number[]): N => uniform(new THREE.Vector3(...any.map((v, i) => (S.rock ? gathered(v, S.molten ? (S.rock[i] + grey!) / 2 : S.rock[i]) : v)))); // (no number of a place's own in a shader's text: ahead.mjs)
  m.positionNode = Fn(() => {
    const { xz, r, rank } = placed(ring), row = int(ground.classNode(xz.add(r.xy.sub(0.5)))).toVar();
    const site = ground.siteNode(xz), g = ground.groundNode(xz), dist = length(S.eye.sub(vec3(xz.x, g.y, xz.y)));
    const n1 = texture(noiseTexture(), xz.div(11)).level(0).toVar();
    // on a river's bed they show along its margin; in deep water they are the bed's own business
    const shore = smoothstep(26, 1, site.water).toVar(), n2 = texture(noiseTexture(), xz.div(3.7).add(0.3)).level(0).toVar();
    // thick where the water sorts them, in drifts and streaks further up
    const lot = textureLoad(S.table, ivec2(row, int(2)), int(0)).toVar(), dens = lot.y.mul(mix(smoothstep(0.42, 0.72, n1.g).mul(smoothstep(0.3, 0.6, n2.r)).mul(0.75).add(0.06).add(lot.w), smoothstep(0.15, 0.5, n2.r).mul(0.7).add(0.4), shore)).mul(smoothstep(-9, -5, site.water)).mul(site.free).mul(smoothstep(0.5, 0.75, g.up.y)).toVar();
    const bar = packed ? smoothstep(0.5, 0.95, lot.y).mul(step(lot.w, 0.001)).toVar() : float(0);
    if (packed) dens.mulAssign(select(lot.w.greaterThan(0.001), float(0.16), float(1))); // (a heap's tile holds eight times as many)
    const small = packed ? (attribute('rad', 'vec2') as N).x : big ? mix(float(0.045), float(0.17), r.z.pow(4)) : mix(float(0.016), float(0.115), r.z.pow(3.2));
    // a bar is stones and nothing else, but for where the last of a flood has dropped its sand between them, in the lee. A flood sorts what it
    // carries: here the great ones lie together, there it is all shingle, and the sand buries the small ones and leaves the great ones' heads out
    if (packed) {
      const sand = smoothstep(S.molten ? 0.62 : 0.80, S.molten ? 0.78 : 0.92, n1.g.mul(0.75).add(n2.g.mul(0.25))).mul(oneMinus(shore.mul(0.3))).toVar(), great = smoothstep(0.075, 0.13, small).toVar(), coarse = smoothstep(0.52, 0.66, n1.b.mul(0.6).add(n2.b.mul(0.4)));
      const lies = mix(float(1.08), mix(float(0.05), float(0.55), great), sand).mul(mix(float(1), mix(float(S.molten ? 0.05 : 0.12), float(S.molten ? 0.45 : 1), coarse), great));
      dens.assign(mix(dens, lies.mul(smoothstep(-9, -5, site.water)).mul(site.free).mul(smoothstep(0.5, 0.75, g.up.y)), bar));
    }
    // only a whole heap holds its upper stones up: where sand or turf has taken the most of them, the rest lie in the ground like any other, or they hang in the air
    const held = packed ? bar.mul(smoothstep(0.72, 0.98, dens)).toVar() : float(0);
    const shown = clamp(dens.mul(packed ? mix(share(ring, dist), packedShare(ring, dist), bar) : share(ring, dist)).sub(rank).div(0.06), 0, 1), size = small.mul(shown).toVar();
    const a = r.w.mul(6.2832), c = cos(a), s = sin(a), v = (attribute('blade', 'vec3') as N).toVar(), n = (attribute('normal', 'vec3') as N).toVar();
    // by a river every stone has been rolled round, and so have most on the terraces it has left (a desert has none: its rivers run deep below); anywhere else they lie as they broke
    const worn = step(fract(r.y.mul(9.1)), mix(terraced ? select(lot.w.greaterThan(0.2), float(0.08), float(0.65)) : float(0), float(1), smoothstep(30, 14, site.water))).toVar();
    if (!packed && !big) { const ball = normalize(v).toVar(); v.assign(mix(v, ball.mul(vec3(1, 0.6, 1)), worn.mul(0.8))); n.assign(normalize(mix(n, normalize(ball.mul(vec3(1, 1.7, 1))), worn))); }
    // lava breaks into slabs
    if (S.molten) { v.assign(v.mul(vec3(1, 0.68, 1))); n.assign(n.mul(vec3(1, 1.47, 1))); if (!packed) n.assign(normalize(n)); }
    const card = packed ? step(dot(n, n), 0.5).toVar() : float(0), facing = packed ? normalize(S.eye.sub(vec3(xz.x, g.y, xz.y))).toVar() : vec3(0, 1, 0), side = normalize(vec3(facing.z, 0, facing.x.negate())).toVar(), flat = r.w.mul(0.36).add(0.32).mul(S.molten ? 0.7 : 1);
    // where in its own stone each point is; one drawn as an outline has nothing but its face, looked at from above
    vFace.assign(mix(n, vec3(0, 1, 0), card));
    const inside = mix(v, vec3(v.x, 0, v.y), card).toVar();
    if (packed) { // seen from above it is broad, from the side it is low
      const tall = facing.y.mul(facing.y).add(flat.mul(flat).mul(oneMinus(facing.y.mul(facing.y)))).sqrt(), top = cross(facing, side).toVar(), wide = r.x.mul(0.3).add(0.85), rim = side.mul(v.x).add(top.mul(v.y)).toVar();
      n.assign(mix(n, normalize(rim.add(facing.mul(0.75)).mul(vec3(1, float(1).div(flat), 1))), card));
      v.assign(mix(v, side.mul(v.x.mul(wide)).add(top.mul(v.y).mul(tall)), card));
    }
    // in a heap they lean on one another, the flat ones like tiles on a roof, tipped up the stream
    const lean = packed ? r.z.mul(r.z).mul(0.62).add(0.08).mul(held).toVar() : float(0), kl = cos(lean), sl = sin(lean), way = packed ? n1.r.sub(0.5).mul(2.2).add(r.x.sub(0.5).mul(2.4)).toVar() : float(0), cw = cos(way), sw = sin(way);
    const tip = (q: N) => { if (!packed) return q; const u = q.x.mul(cw).add(q.z.mul(sw)).toVar(), v = q.z.mul(cw).sub(q.x.mul(sw)).toVar(), x = u.mul(kl).sub(q.y.mul(sl)).toVar(); return vec3(x.mul(cw).sub(v.mul(sw)), u.mul(sl).add(q.y.mul(kl)), x.mul(sw).add(v.mul(cw))); };
    const spin = (q: N) => tip(vec3(q.x.mul(c).sub(q.z.mul(s)), q.y, q.x.mul(s).add(q.z.mul(c))).toVar());
    // greys for the most part, some tan, a few rusty, a few all but black or white
    const h1 = fract(r.y.mul(17.3)), hue = mix(mix(vec3(0.97, 1.0, 1.02), vec3(1.14, 1.0, 0.80), smoothstep(0.55, 0.75, r.y)), vec3(1.28, 0.92, 0.72), step(0.93, r.y));
    const tone = mix(mix(float(0.62), float(ring.size > 4 ? 0.72 : 0.58), bar), mix(float(1.25), float(ring.size > 4 ? 1.18 : 1.30), bar), r.x).mul(mix(float(1), float(0.5), step(0.90, h1))).mul(mix(float(1), packed ? mix(float(1.3), float(1.7), bar) : float(1.3), step(h1, 0.05)));
    // (dry, they are dusted with the river's pale silt, and are the brightest ground in sight)
    vCol.assign(mix(ground.colourNode(xz), mix(of([0.230, 0.222, 0.208]), of([0.565, 0.553, 0.532]), bar), mix(float(0.6), float(0.85), bar)).mul(mix(hue, vec3(1), S.molten ? float(0.85) : S.rock ? float(0.65) : bar.mul(0.62))).mul(tone).mul(mix(clamp(v.y.mul(0.6).add(0.75), 0.35, 1), smoothstep(-0.40, 0.10, v.y).mul(ring.size < 4 ? 0.62 : ring.size < 8 ? 0.52 : 0.40).add(ring.size < 4 ? 0.38 : ring.size < 8 ? 0.48 : 0.60), bar)));
    vNor.assign(normalize(mix(spin(n), n, card).add(vec3(0, mix(float(0.6), float(ring.size > 4 ? 1.5 : 0.95).add(smoothstep(9, 30, dist).mul(2.5)), bar), 0)))); // light off the ground fills the shaded side of small things (and far off a heap is one floor, no blacker against the sun than the gravel round it)
    // how it lies: a third to a half of it in the ground, and a round one, that has lain there for ages, deeper: one sees its back and never the turn below its widest
    const lies = fract(r.x.mul(7.7)), deep = (packed ? mix(float(-0.24), float(0.08), lies) : mix(mix(float(-0.24), float(0.08), lies), mix(float(-0.42), float(-0.14), lies), worn)).toVar();
    vWet.assign(vec4(mix(smoothstep(0.5, -0.4, site.water), smoothstep(0.65, 0.05, site.water.add(r.y.sub(0.5).mul(0.5))), bar), v.y, v.y.add(deep).mul(size), oneMinus(worn)));
    if (!packed) vEarth.assign(ground.colourNode(xz));
    vAt.assign(vec4(inside.mul(small).add(r.xyz.mul(9)), r.y.mul(31.7).add(r.w.mul(5.3)).fract()));
    return select(shown.lessThan(0.004), vec3(xz.x, g.y.sub(3), xz.y), vec3(xz.x, g.y, xz.y).add(mix(spin(v), v, card).mul(size)).add(g.up.mul(size.mul(deep).mul(oneMinus(held)))).add(vec3(0, packed ? (attribute('rad', 'vec2') as N).y.mul(held).mul(shown) : float(0), 0)));
  })();
  cobbleSkin(m, vCol, vNor, vWet.x, vAt, vFace, S.molten, packed ? undefined : { earth: vEarth, up: vWet.z, broken: ring.size > 4 ? float(0) : vWet.w });
  m.aoNode = packed ? smoothstep(-0.35, 0.15, vWet.y).mul(0.35).add(0.65) : smoothstep(-0.5, 0.35, vWet.y).mul(0.7).add(0.3);
  return m;
}

/** The stones to lie on it, cut aside: scattered, and heaped as on a river's bar if there may be one. */
export const cutStones = (g: PlantGround): Promise<{ loose: Cut; heap: Cut | null }[]> =>
  Promise.all(STONES.map(async (_, i) => { const [loose, heap] = await Promise.all([aside('pebbles', i), g.gravelly ? aside('heap', i) : null]); return { loose, heap }; }));

export class Sward {
  readonly group = new THREE.Group();
  readonly tiles: Tiles[] = [];
  private readonly litter: Tiles[] = [];
  private readonly ball = new THREE.Sphere();

  private constructor(readonly S: Shared, private readonly home: PlantGround | null) {}

  /** On the near ring, with its stones and fallen leaves; or `like` that one, on the ground that goes along with a visitor. */
  static *lay(sheet: TuftSheet, S: Shared, layers: Layers, stones: Awaited<ReturnType<typeof cutStones>> | Sward, home: PlantGround | null = null, fallen: { doc: FallenDoc; bytes: Uint8Array } | null = null): Generator<void, Sward> {
    const lawn = new Sward(S, home), g = S.ground, like = stones instanceof Sward ? stones : null;
    const add = (r: Ring, a: Uint8Array, shape: THREE.BufferGeometry, mat: THREE.Material, want = 0) => {
      const t = new Tiles(r, a, Math.sqrt(a.length), mat, shape, want);
      lawn.tiles.push(t);
      lawn.group.add(t.mesh);
    };
    const has = lawn.finds();
    yield;
    for (const r of TUFTS) { add(r, has(r.size, false), like?.tiles.find((t) => t.ring === r)?.shape ?? tuftShape(r), tuftMaterial(r, S, sheet)); yield; }
    if (fallen) {
      const { n } = fallen.doc, side = g.half * 2, map = fallenMap(fallen.doc, fallen.bytes);
      for (const ring of [FALLEN, LYING, STREWN]) {
        const k = Math.floor(side / ring.size), a = new Uint8Array(k * k);
        for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) if (fallen.bytes[(Math.floor(((j + 0.5) / k) * n) * n + Math.floor(((i + 0.5) / k) * n)) * 4 + 3] > 3) a[j * k + i] = 1;
        add(ring, a, leaves(ring), leafMaterial(ring, S, map, g.x0, g.z0, side));
        lawn.litter.push(lawn.tiles[lawn.tiles.length - 1]);
        yield;
      }
    }
    for (const [i, r] of STONES.entries()) {
      const a = has(r.size, true);
      if (stones instanceof Sward) { add(r, a, stones.tiles.find((t) => t.ring === r && t.want === 1)!.shape, pebbleMaterial(r, S, false), 1); yield; continue; }
      if (a.includes(2)) add(r, a, pack(stones[i].heap!.a, stones[i].heap!.idx), pebbleMaterial(r, S, true, true), 2);
      add(r, a, pack(stones[i].loose.a, stones[i].loose.idx), pebbleMaterial(r, S, a.includes(2)), 1);
      yield;
    }
    return lawn;
  }

  /** The ground has been laid out anew: which tiles hold anything now? */
  look(): void {
    const has = this.finds();
    for (const t of this.tiles) t.any = has(t.ring.size, !!t.ring.stone);
  }

  /** Which tiles hold anything at all, for each size of tile. */
  private finds(): (size: number, stone: boolean) => Uint8Array {
    const g = this.S.ground, table = this.S.table.image.data as unknown as Float32Array, any = new Map<string, Uint8Array>();
    // what a point has, 2 for a river's bar; a tile's points lie whole metres apart, and are shared by all the sizes
    const side = g.half * 2 + 1, seen = [new Uint8Array(side * side), new Uint8Array(side * side)];
    const look = (x: number, z: number, stone: boolean): number => {
      const c = g.classAt(x, z);
      return c >= 0 && (stone ? table[(ROWS * 2 + c) * 4 + 1] > 0.05 && (!this.home || g.nearWater(x, z) > -10) : table[c * 4 + 1] > 0.004) ? (stone && !g.bar(x, z) ? 1 : 2) : 0;
    };
    return (size, stone) => {
      const key = `${size}${stone}`;
      let a = any.get(key);
      if (!a) {
        const n = Math.floor((g.half * 2) / size), k = Math.max(1, size / 4), known = seen[+stone], whole = size % 1 === 0 && k % 1 === 0;
        any.set(key, (a = new Uint8Array(n * n)));
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let q = 0; q <= size && a[j * n + i] < 2; q += k) for (let p = 0; p <= size && a[j * n + i] < 2; p += k) {
          const x = i * size + p, z = j * size + q, m = z * side + x;
          let v = whole ? known[m] : 0; // (one more than what is there)
          if (!v) { v = look(g.x0 + x, g.z0 + z, stone) + 1; if (whole) known[m] = v; }
          if (v - 1 > a[j * n + i]) a[j * n + i] = v - 1;
        }
      }
      return a;
    };
  }

  select(eye: THREE.Vector3, view: THREE.Frustum): void {
    for (const t of this.litter) t.mesh.visible = this.S.lying.value > 0.05 && buried.value < 0.5; // (a hand's breadth of snow lies over the autumn's leaves)
    for (const t of this.tiles) if (t.mesh.visible || !this.litter.includes(t)) t.select(eye, view, this.ball, this.S.ground);
  }
}

export const shared = (ground: PlantGround, sky: Sky, d: PlantsDoc, rock: readonly number[] | null = null, molten = false): Shared & { ground: PlantGround } => {
  const eye = uniform(new THREE.Vector3()).setGroup(renderGroup), px = uniform(1000).setGroup(renderGroup);
  // gusts cross the ground with the wind, a dozen metres apart
  const gust = (xz: N): N => {
    const w = sky.wind.mul(time.mul(0.8));
    return texture(noiseTexture(), xz.sub(w).div(62)).level(0).r.mul(0.75).add(texture(noiseTexture(), xz.sub(w.mul(1.35)).div(19)).level(0).g.mul(0.35)).sub(0.12);
  };
  return { front: uniformArray(Array.from({ length: FRONTS }, () => new THREE.Vector4(1e6, 1e6, 0, 0)), 'vec4'), eye, px, gust, ground, sky, table: swardTable(d), rock, molten, lying: uniform(d.fallen?.much ?? 1), stale: uniform(0), lobed: uniform(new THREE.Vector2(...(d.fallen?.lobed ?? [0.45, 0.25]))) };
};
