// The carriageway. photocopy/carriage.py cuts it to the streets and tells every point how far along its street and how far across
// it lies, and what the strip under it is for; here that is dressed as tar is: paler where the wheels run, a line of oil between
// them, seams between two passes of the paver, trenches dug and filled again, cracks poured full, silt by the kerb. All of it
// lies along the street or square to it, for that is how it comes about: nothing on a road is a round blotch without a cause.
import * as THREE from 'three/webgpu';
import {
  Discard, Fn, If, abs, attribute, cameraPosition, clamp, cos, dFdx, dFdy, dot, exp, float, floor, fract, fwidth, length, max, min, mix, normalize, oneMinus, positionLocal, positionWorld, property, select, sin, smoothstep, step,
  texture, transformNormalToView, vec2, vec3, vec4, vec4 as four,
} from './nodes';
import { glints, sheen } from './glint';
import { lampLight, thrownLight } from './lamplight';
import type { Surfaces } from './materials';
import { noiseTexture } from './noise';
import { heaped, wheels } from './snow';
import { sampleLayer, type Layers } from './terrain';
import type { RoadLook } from './road-doc';
import type { Ground } from './roads';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface CarriageDoc { points: number; at: string; index: string; /** seed, kind (0 tar, 1 concrete), how worn 0 to 1, whether in a town, how wide, its rank, whether on a bridge */ streets: number[][] }

/** x, z, height, along, across, from the strip's middle, half the strip, from the kerb, use, street, to where one stops */
const POINT = 11, GROUND = -9000, TILE = 128;
export const USE = { cars: 0, turn: 1, bus: 2, cycle: 3, park: 4, angled: 5, square: 6, half: 7, edge: 8, tram: 9, junction: 10, verge: 11 } as const;
/** the most a road rises toward its middle, for the rain to run off */
export const CROWN = 0.036;
const crown = (d: number): number => Math.min(CROWN, d * 0.03 - 0.034);

export interface Road { meshes: THREE.Mesh[]; bed: Bed }

export function* layRoad(P: Float32Array, index: Uint32Array, d: CarriageDoc, ground: Ground, look: RoadLook, S: Surfaces, layers: Layers): Generator<void, Road> {
  const n = d.points, tiles = new Map<string, number[]>();
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), at = new Float32Array(n * 4), of = new Float32Array(n * 4), who = new Float32Array(n * 4);
  const slope = (x: number, z: number, ax: number, az: number): number => (ground.height(x + ax, z + az) - ground.height(x - ax, z - az)) / 2;
  // a paver rides over the lumps of a few hands' breadth that the ground has; by the kerb the two must meet
  const lie = (x: number, z: number, much: number): number => { const h = ground.height(x, z); return much ? h + ((ground.height(x + 0.8, z) + ground.height(x - 0.8, z) + ground.height(x, z + 0.8) + ground.height(x, z - 0.8)) / 4 - h) * 0.75 * much : h; };
  for (let i = 0; i < n; i++) {
    if (!(i & 511)) yield;
    const o = i * POINT, [x, z, y, s, t, v, hw, edge, use, street, stop] = P.subarray(o, o + POINT), own = y > GROUND, r = d.streets[street], wild = !own && !r[3],
      // by a kerb the tar dips into the channel. With none it lies on the ground as a slab, and chips lie heaped against it, or the ground's own lumps would come up through both
      up = use === USE.verge ? (edge > 0 ? 0.03 : 0) : wild ? Math.min(CROWN, edge * 0.03) + 0.045 : crown(own ? edge + 0.3 : edge);
    pos[i * 3] = x; pos[i * 3 + 1] = (own ? y : lie(x, z, Math.min(1, Math.max(0, edge - 0.3) / 1.5))) + up; pos[i * 3 + 2] = z;
    let nx = 0, nz = 0;
    if (!own) { nx = -slope(x, z, 1, 0); nz = -slope(x, z, 0, 1); }
    const l = Math.hypot(nx, 1, nz);
    nor[i * 3] = nx / l; nor[i * 3 + 1] = 1 / l; nor[i * 3 + 2] = nz / l;
    at[i * 4] = s; at[i * 4 + 1] = t; at[i * 4 + 2] = v; at[i * 4 + 3] = hw;
    of[i * 4] = edge; of[i * 4 + 1] = use; of[i * 4 + 2] = Math.min(stop, 99); of[i * 4 + 3] = r[4];
    who[i * 4] = r[0]; who[i * 4 + 1] = r[1]; who[i * 4 + 2] = r[2]; who[i * 4 + 3] = r[3] + r[6] * 2; // 1 in a town, 2 more on a bridge
  }
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * POINT, k = `${Math.floor(P[a] / TILE)},${Math.floor(P[a + 1] / TILE)}`;
    let t = tiles.get(k);
    if (!t) tiles.set(k, (t = []));
    t.push(index[i], index[i + 1], index[i + 2]);
  }
  const mat = roadMaterial(look, S, layers), meshes: THREE.Mesh[] = [];
  for (const t of tiles.values()) {
    yield;
    // each square has its own points, so that the card is sent no more than is seen
    const map = new Map<number, number>(), idx = t.map((i) => { let k = map.get(i); if (k === undefined) map.set(i, (k = map.size)); return k; }), g = new THREE.BufferGeometry();
    for (const [name, from, size] of [['position', pos, 3], ['normal', nor, 3], ['at', at, 4], ['kind', of, 4], ['who', who, 4]] as const) {
      const a = new Float32Array(map.size * size);
      for (const [i, k] of map) for (let c = 0; c < size; c++) a[k * size + c] = from[i * size + c];
      g.setAttribute(name, new THREE.BufferAttribute(a, size));
    }
    g.setIndex(idx);
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    meshes.push(m);
  }
  return { meshes, bed: new Bed(pos, index, (i) => P[i * POINT + 2] < GROUND && P[i * POINT + 8] !== USE.verge) }; // a bridge has decks.ts
}

/** Triangles filed under where they are: how high a road or a pavement truly is, for whatever stands or is painted on it. */
export class Bed {
  private readonly cells = new Map<number, number[]>();
  constructor(private readonly pos: ArrayLike<number>, private readonly index: ArrayLike<number>, keep: (first: number) => boolean = () => true) {
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i], b = index[i + 1], c = index[i + 2];
      if (!keep(a)) continue;
      const x = [a, b, c].map((q) => pos[q * 3]), z = [a, b, c].map((q) => pos[q * 3 + 2]);
      for (let u = Math.floor(Math.min(...x) / 2); u <= Math.floor(Math.max(...x) / 2); u++) for (let v = Math.floor(Math.min(...z) / 2); v <= Math.floor(Math.max(...z) / 2); v++) {
        const k = (u + 32768) * 65536 + v + 32768, l = this.cells.get(k);
        if (l) l.push(i); else this.cells.set(k, [i]);
      }
    }
  }

  /** How high it lies here, or null beside it. */
  height(x: number, z: number): number | null {
    const l = this.cells.get((Math.floor(x / 2) + 32768) * 65536 + Math.floor(z / 2) + 32768), p = this.pos;
    if (l) for (const i of l) {
      const a = this.index[i] * 3, b = this.index[i + 1] * 3, c = this.index[i + 2] * 3, bx = p[b] - p[a], bz = p[b + 2] - p[a + 2], cx = p[c] - p[a], cz = p[c + 2] - p[a + 2], qx = x - p[a], qz = z - p[a + 2];
      const det = bx * cz - cx * bz;
      if (Math.abs(det) < 1e-7) continue;
      const u = (qx * cz - cx * qz) / det, v = (bx * qz - qx * bz) / det;
      if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) return p[a + 1] + (p[b + 1] - p[a + 1]) * u + (p[c + 1] - p[a + 1]) * v;
    }
    return null;
  }
}

/** Lifted a little more the farther off it is, or the ground's own triangles would come through. */
export const clear = (least: number): N => positionLocal.add(vec3(0, length(positionLocal.sub(cameraPosition)).mul(0.0006).add(least), 0));

const h1 = (a: N): N => fract(sin(a.mul(127.1).add(3.7)).mul(43758.5453));
const h2 = (a: N, b: N): N => fract(sin(a.mul(127.1).add(b.mul(311.7))).mul(43758.5453));
const noise = (q: N): N => texture(noiseTexture(), q);
/** How much of a pixel `w` wide a line `half` a width either side of it covers, `d` away from its middle. */
const line = (d: N, half: N, w: N): N => smoothstep(half.add(w.mul(0.6)), max(half.sub(w.mul(0.6)), 0), d).mul(min(half.mul(2).div(w), 1));

/** A material of the library over a street, never seen to repeat: the square is laid twice, askew, and each stretch of the road has
 *  one or the other. */
export function laid(S: Surfaces, layer: number, p: N, dx: N, dy: N): { tint: N; slope: N; height: N; open: N } {
  const m = S.metres[layer], which = smoothstep(0.42, 0.58, noise(p.div(5.1)).b).toVar();
  const a = S.read(layer, p.div(m), dx.div(m), dy.div(m));
  const c = 0.8253, s = 0.5646, turn = (q: N): N => vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c)));
  const b = S.read(layer, turn(p).div(m).add(0.37), turn(dx).div(m), turn(dy).div(m)), bs = vec2(b.slope.x.mul(c).sub(b.slope.y.mul(s)), b.slope.y.mul(c).add(b.slope.x.mul(s)));
  return { tint: mix(a.tint, b.tint, which), slope: mix(a.slope, bs, which), height: mix(a.height, b.height, which), open: mix(a.open, b.open, which) };
}

/** Tar as it is told, but for most of its warmth: the stone in it is grey, and what a camera makes yellow is the evening. */
const grey = (c: readonly number[]): N => { const l = c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1; return vec3(l + (c[0] - l) * 0.35, l + (c[1] - l) * 0.35, l + (c[2] - l) * 0.35); };

/** Loose chips of about `size` metres on the ground, as many as `much` says, 0 to 1: how much of one lies here, and how pale it is. */
const chips = (at: N, size: number, much: N, w: N): { on: N; pale: N } => {
  const q = at.div(size), c = floor(q), h = fract(sin(vec3(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)), dot(c, vec2(419.2, 371.9)))).mul(43758.5453)).toVar();
  const d = q.sub(c).sub(h.xy.mul(0.5).add(0.25)), a = h.z.mul(6.28), u = abs(d.x.mul(cos(a)).add(d.y.mul(sin(a)))), v = abs(d.y.mul(cos(a)).sub(d.x.mul(sin(a)))), r = h.y.mul(0.16).add(0.16), soft = w.div(size).max(0.04);
  const one = smoothstep(r.add(soft), r.sub(soft).max(0), max(u, v.mul(1.35)).max(u.add(v).mul(0.78))).mul(step(fract(h.x.add(h.z).mul(37.7)), much));
  return { on: mix(one, much.mul(0.3), smoothstep(0.25, 0.7, w.div(size))), pale: h.x };
};

/** Drops of oil that fell and spread, in squares of `size` metres and as many as `much` says: how much of one lies here. */
const drops = (at: N, size: number, much: N, w: N): N => {
  const q = at.div(size), c = floor(q), h = fract(sin(vec3(dot(c, vec2(269.5, 183.3)), dot(c, vec2(127.1, 311.7)), dot(c, vec2(419.2, 371.9)))).mul(43758.5453)).toVar();
  const r = h.z.mul(h.z).mul(0.2).add(0.09), soft = w.div(size).add(r.mul(0.3)), one = smoothstep(r.add(soft), r.sub(soft).max(0), length(q.sub(c).sub(h.xy.mul(0.4).add(0.3)))).mul(step(fract(h.x.add(h.y).mul(53.3)), much));
  return mix(one, much.mul(0.09), smoothstep(0.2, 0.6, w.div(size)));
};

function roadMaterial(look: RoadLook, S: Surfaces, layers: Layers): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  mat.userData.snow = 'road';
  mat.positionNode = clear(0);
  const pN = property('vec3', 'cwN'), pR = property('float', 'cwR'), pC = property('vec3', 'cwC'), pE = property('vec3', 'cwE');
  const rgb = (c: readonly number[]): N => vec3(c[0], c[1], c[2]), TAR = S.at('pave-asphalt'), SLAB = S.at('pave-concrete');
  mat.colorNode = Fn(() => {
    const at = attribute('at', 'vec4').toVar(), of = attribute('kind', 'vec4').toVar(), who = attribute('who', 'vec4').toVar();
    const p = positionWorld.toVar(), s = at.x, t = at.y, v0 = at.z, hw = at.w, edge = of.x, use = floor(of.y.add(0.5)).toVar(), stop = of.z, wide = of.w, seed = who.x, worn = who.z, dist = length(p.sub(cameraPosition)).toVar();
    const dx = dFdx(p).toVar(), dy = dFdy(p).toVar(), ps = max(fwidth(s), 0.0008).toVar(), pt = max(fwidth(t), 0.0008).toVar();
    const place = floor(who.w.add(0.5)), bridge = step(1.5, place), town = max(step(0.5, place.sub(bridge.mul(2))), bridge);
    const is = (k: number): N => step(abs(use.sub(k)), 0.5);
    const driven = max(max(is(USE.cars), is(USE.turn)), max(is(USE.bus), is(USE.tram))).toVar(), stood = max(max(is(USE.park), is(USE.half)), max(is(USE.angled), is(USE.square))).toVar(), beside = is(USE.verge).toVar();
    const n3 = noise(p.xz.div(2.9)).toVar(), n1 = noise(p.xz.div(0.83)).toVar();

    const T = laid(S, TAR, p.xz, dx.xz, dy.xz), near = smoothstep(70, 8, dist).toVar();
    const tint = mix(vec3(1), T.tint, mix(float(0.5), float(0.82), near)).toVar(), slope = T.slope.toVar(), rough = float(0.93).toVar();
    // new tar is black, and goes grey as the binder wears off the stones; a street is laid anew in stretches
    const pass = h2(floor(s.div(83).add(seed.mul(7))), seed), age = clamp(worn.add(pass.sub(0.5).mul(0.24)), 0, 1).toVar();
    const old = grey(look.tar), fresh = grey(look.tar_new), plain = mix(fresh, old, age.pow(0.7)).toVar(), col = vec3(plain).toVar();
    // some streets are clean and even, most are not
    const lived = h1(seed.mul(3.7).add(0.13)).mul(0.9).add(0.65).toVar();
    // it was not all mixed and rolled alike, but in passes: what is round on the ground is seen flat, and would lie across the road as bands
    const strewn = noise(vec2(s.div(140).add(seed.mul(9)), t.div(9))).r.sub(0.5).toVar();
    // and it has worn, dried and drunk in dust by itself, in long bands: whatever wears a road goes along it. Across the way it would be clouds
    const spent = noise(vec2(s.div(95).add(seed.mul(5)), t.div(5.2))).toVar(), blot = spent.g.sub(0.5).mul(0.95).add(n3.g.sub(0.5).mul(0.12)).toVar();
    col.mulAssign(strewn.mul(0.30).add(blot.mul(age.mul(0.42).add(0.12)).mul(lived)).add(1));

    // ---- what the traffic does: two tracks polished by the wheels, and between them what drips
    const sway = sin(s.div(23).add(seed.mul(41))).mul(0.07).add(sin(s.div(59).add(seed.mul(17))).mul(0.11)), v = v0.add(sway.mul(driven)).toVar(), fromEdge = min(hw.sub(abs(v0)).div(0.35), 1);
    const track = exp(abs(v).sub(0.87).div(0.27).pow(2).negate()).mul(driven).mul(fromEdge).toVar(), waits = smoothstep(34, 1, stop).toVar();
    col.mulAssign(track.mul(age.mul(0.22).add(0.04)).mul(lived).add(1));
    rough.subAssign(track.mul(0.15));
    slope.mulAssign(track.mul(-0.35).add(1));
    const drip = noise(vec2(s.div(1.9), t.div(0.55)).add(seed.mul(13))).b, oil = exp(v.div(0.27).pow(2).negate()).mul(driven).mul(mix(float(0.42), float(1), waits)).mul(smoothstep(0.2, 0.75, drip.add(waits.mul(0.2))).mul(0.5).add(0.5)).toVar();
    col.mulAssign(oil.mul(-0.36).mul(lived).max(-0.55).add(1));
    // tyres leave some of themselves where cars brake for a line, and one now and then all of it
    const skid = smoothstep(0.70, 0.78, noise(vec2(s.div(14).add(seed), v.div(0.8))).g).mul(line(abs(abs(v).sub(0.8)), float(0.09), pt)).mul(waits).mul(driven);
    col.mulAssign(track.mul(waits).mul(-0.14).add(1).sub(skid.mul(0.3)));
    // where cars stand, each leaves its own pool of drops
    const pool = smoothstep(0.62, 0.86, noise(vec2(s.div(5.3).add(seed.mul(3)), t.div(3.7))).g.mul(0.7).add(n1.b.mul(0.3))).mul(stood).mul(smoothstep(0.9, 0.2, abs(v0)));
    col.mulAssign(pool.mul(-0.26).add(1).sub(stood.mul(0.07)));
    rough.subAssign(pool.mul(0.12));
    // close by each drop is seen for itself, small ones in lines and here and there one that a sump let go
    const sump = max(oil.mul(0.8), pool).mul(drip.mul(0.9).add(0.3)).clamp(0, 1).toVar(), fell = max(drops(vec2(s, t), 0.085, sump.mul(0.8), pt), drops(vec2(s, t).add(0.37), 0.41, sump.mul(0.55), pt)).toVar();
    col.mulAssign(fell.mul(-0.4).add(1));
    rough.subAssign(fell.mul(0.16));

    // ---- how it was laid: seams along the street and, where a day's work ended, across it
    const seams = look.seams ? 1 : 0.25, along = line(abs(abs(v0).sub(hw)), float(0.007), pt).mul(driven).mul(step(0.4, edge)).mul(step(5.6, wide)) /* a lane is laid in one pass */, cut = abs(fract(s.div(83).add(seed.mul(7)).add(0.5)).sub(0.5)).mul(83), day = line(cut, float(0.008), ps);
    const frayed = smoothstep(0.3, 0.62, noise(vec2(s.div(3.1), seed.mul(5))).b).toVar();
    col.mulAssign(max(along.mul(frayed.mul(0.7).add(0.3)).mul(seams), day).mul(-0.5).add(1));

    // ---- trenches dug for pipes and filled again: straight edges, darker the newer they are, sealed along the rim
    const lives = col.g.div(max(plain.g, 1e-3)).sub(1).mul(0.85).add(1).toVar(); // what has happened to the street here since
    const mend = (cell: number, share: N, lo: [number, number], hi: [number, number], key: number): void => {
      const c = s.div(cell).add(seed.mul(key)).toVar(), id = floor(c).toVar(), a = h2(id, seed.add(key)).toVar(), b = h2(id.add(0.31), seed.add(key)).toVar(), e = h2(id.add(0.57), seed.add(key)).toVar(), f = h2(id.add(0.83), seed.add(key)).toVar();
      const half = mix(float(lo[0]), float(hi[0]), b.mul(b)).toVar(), across = min(mix(float(lo[1]), float(hi[1]), e), wide.mul(0.5)).toVar(), room = float(cell * 0.5).sub(half).sub(0.4);
      const ds = abs(fract(c).sub(0.5).mul(cell).sub(f.sub(0.5).mul(2).mul(room))).sub(half), dt = abs(t.sub(b.mul(7.13).fract().sub(0.5).mul(2).mul(wide.mul(0.5).sub(across).max(0)))).sub(across);
      const wob = n1.b.sub(0.5).mul(0.02), d = max(ds, dt).add(wob).toVar(), px = max(ps, pt), on = step(a, share).toVar();
      const inside = smoothstep(px.mul(0.6), px.mul(-0.6), d).mul(on).toVar(), rim = line(abs(d), float(0.016), px).mul(on).mul(step(0.12, f)).mul(smoothstep(0.2, 0.5, n3.r.add(f.mul(0.3)))).toVar();
      const kept = e.mul(3.7).fract(), had = select(kept.lessThan(0.62), mix(fresh.mul(lives), col, kept.mul(0.75)), col.mul(mix(float(0.84), float(1.16), kept))); // most are newer than the road, a few older and paler
      col.assign(mix(col, had.mul(strewn.mul(0.12).add(1)), inside));
      // laid by hand, of a finer stone, and in time the wheels go over it as over the rest
      slope.mulAssign(inside.mul(-0.4).add(1));
      tint.assign(mix(tint, mix(vec3(1), tint, 0.5), inside));
      rough.assign(mix(rough, float(0.93), inside));
      col.assign(mix(col, vec3(0.022), rim.mul(0.75)));
      rough.assign(mix(rough, float(0.6), rim));
    };
    const patched = float(look.patched).mul(age.mul(0.8).add(0.3)).mul(oneMinus(bridge)).toVar();
    mend(19, patched.mul(0.95), [0.35, 0.3], [2.4, 1.3], 11.3);
    mend(43, patched.mul(0.9), [0.28, 9], [0.7, 9], 5.7); // right across the road, from house to main
    mend(97, patched.mul(0.8).mul(town), [6, 0.28], [38, 0.6], 2.9); // and along it
    mend(173, patched.mul(1.3).mul(town), [14, 1.5], [70, 2.3], 8.3); // a lane of it laid anew, or a strip by the kerb

    // ---- cracks. Those across come every so many metres as the tar shrinks; those along follow the seams and the tracks
    const crack = (across: boolean, cell: number, share: N, thin: number, key: number, sealed: boolean): void => {
      const a = across ? s : t, b = across ? t : s, w = across ? ps : pt, c = a.div(cell).add(seed.mul(key)).toVar(), id = floor(c).toVar(), u = h2(id, seed.add(key)).toVar(), q = h2(id.add(0.4), seed.add(key)).toVar();
      // it wanders in long waves with small kinks on them; the noise's own finest waves alone would draw a saw
      const ph = u.mul(37).add(q.mul(11)).toVar(), go = sin(b.div(2.9).add(ph)).mul(across ? 0.14 : 0.10).add(sin(b.div(1.13).add(ph.mul(2.3))).mul(0.045)).add(noise(vec2(b.div(sealed ? 9 : 3.2), id.mul(0.29))).r.sub(0.5).mul(sealed ? 0.22 : 0.16)).toVar();
      const off = fract(c).sub(0.5).mul(cell).sub(q.sub(0.5).mul(cell * 0.4)).sub(go).toVar(), fork = smoothstep(0.35, 1, sin(b.div(across ? 1.3 : 3.7).add(ph.mul(1.7)))).mul(across ? 0.22 : 0.34);
      const d = sealed ? min(abs(off), abs(off.sub(fork)).add(thin * 0.3)).toVar() : abs(off).toVar(); // (it forks, and the arm comes back)
      const upto = across ? smoothstep(-0.05, 0.05, q.mul(wide.mul(1.7)).sub(t.mul(select(u.mul(91).fract().greaterThan(0.5), 1, -1)).add(wide.mul(0.5)))) : smoothstep(0.42, 0.5, noise(vec2(s.div(310), id.mul(0.37).add(seed.mul(3)))).r) /* tens of metres without a break */;
      const half = sealed ? float(thin).mul(sin(b.div(0.37).add(ph)).mul(0.14).add(1)) : float(thin).mul(noise(vec2(b.div(0.9), id)).g.mul(0.9).add(0.5)), on = line(d, half, w).mul(step(u, share)).mul(upto).mul(oneMinus(beside)).toVar();
      col.assign(mix(col, sealed ? vec3(0.024, 0.024, 0.025) : col.mul(0.32), on.mul(0.92)));
      if (sealed) { rough.assign(mix(rough, float(0.76), on)); slope.mulAssign(oneMinus(on.mul(0.85))); }
    };
    const poured = float(look.sealed_cracks).mul(smoothstep(0.35, 0.75, age)).mul(step(0.25, h1(seed.add(0.21))).mul(0.8).add(0.2)).toVar(), open = float(look.cracked).mul(age).toVar();
    crack(true, 9.7, poured.mul(0.9), 0.012, 3.1, true);
    crack(false, 3.4, poured.mul(0.8), 0.011, 7.7, true);
    If(dist.lessThan(60), () => {
      crack(true, 6.1, open.mul(0.8), 0.0035, 1.7, false);
      crack(false, 2.3, open.mul(0.55), 0.0035, 9.1, false);
    });

    // ---- concrete, where a street is of that: slabs as broad as a lane
    if (SLAB >= 0) {
      const slab = step(0.5, who.y).toVar();
      If(slab.greaterThan(0.5), () => {
        const c = laid(S, SLAB, p.xz, dx.xz, dy.xz), joint = max(line(abs(fract(s.div(4.8)).sub(0.5)).mul(4.8), float(0.006), ps), line(abs(abs(v0).sub(hw)), float(0.006), pt));
        const each = h2(floor(s.div(4.8).add(0.5)), floor(t.div(3.3)).add(seed));
        col.assign(vec3(0.30, 0.285, 0.255).mul(each.sub(0.5).mul(0.16).add(1)).mul(track.mul(-0.10).add(1)).mul(oil.mul(-0.42).add(1)).mul(pool.mul(-0.3).add(1)).mul(joint.mul(-0.62).add(1)).mul(strewn.mul(0.16).add(1)));
        tint.assign(c.tint);
        slope.assign(c.slope);
        rough.assign(float(0.86).sub(track.mul(0.08)));
      });
    }

    // ---- by the kerb: silt that the rain leaves, and the wheels never reach
    const silt = smoothstep(0.75, 0.1, edge.add(n3.b.sub(0.5).mul(0.35))).mul(town).mul(oneMinus(bridge)).toVar();
    col.assign(mix(col, col.mul(vec3(0.80, 0.78, 0.74)), silt));
    slope.mulAssign(silt.mul(-0.4).add(1));
    // grit and crumbs lie in it, in drifts where the water dropped them, with a cigarette end or a scrap of paper here and there
    If(silt.greaterThan(0.02).and(edge.lessThan(0.6)).and(dist.lessThan(26)), () => {
      const near = smoothstep(26, 14, dist), drift = noise(vec2(s.div(5.3), edge.div(1.9))).b.mul(0.7).add(n3.g.mul(0.3)), thick = smoothstep(0.34, 0.03, edge.add(drift.sub(0.5).mul(0.55))).mul(town).mul(near).toVar(), w = max(ps, pt);
      for (const [size, k] of [[0.017, 0.26], [0.0085, 0.5]] as const) {
        const c = chips(p.xz.add(size * 40), size, thick.mul(k), w);
        col.assign(mix(col, mix(vec3(0.052, 0.046, 0.040), vec3(0.165, 0.150, 0.128), c.pale), c.on.mul(0.85)));
      }
      const scrap = chips(p.xz.add(7.3), 0.03, thick.mul(0.022), w);
      col.assign(mix(col, mix(vec3(0.30, 0.19, 0.10), vec3(0.42, 0.41, 0.38), step(0.5, scrap.pale)), scrap.on));
    });
    const wild = oneMinus(town).toVar(), soil = rgb(look.soil), loose = look.shoulder_open === 'gravel' || look.shoulder_open === 'paved';
    // and where there is no kerb the tar crumbles into the ground beside it, which is driven over the edge
    const bite = n1.b.mul(0.5).add(n3.g.mul(0.5)).toVar(), dust = smoothstep(0.55, 0.0, edge.add(bite.sub(0.5).mul(0.5))).mul(wild).mul(oneMinus(beside));
    const grit = mix(soil, vec3(0.255, 0.25, 0.215), look.shoulder_open === 'gravel' ? 0.72 : loose ? 0.35 : 0.2).toVar();
    col.assign(mix(col, grit.mul(0.9), dust.mul(0.55)));
    // chips roll in from the verge and lie on it, thick along the edge, single ones as far as the wheels
    If(dust.add(wild).mul(oneMinus(beside)).mul(smoothstep(0.7, 0.5, edge)).mul(smoothstep(45, 30, dist)).greaterThan(0.01), () => {
      const thick = smoothstep(0.46, 0.02, edge.add(bite.sub(0.5).mul(0.34))).pow(1.7).mul(wild).toVar(), w = max(ps, pt);
      for (const [size, k] of [[0.026, 0.55], [0.013, 0.85], [0.007, 0.9]] as const) {
        const c = chips(p.xz.add(size * 40), size, thick.mul(k), w);
        col.assign(mix(col, grit.mul(c.pale.mul(0.7).add(0.65)), c.on));
        rough.assign(mix(rough, float(0.95), c.on));
      }
    });
    // the paver leaves it nearly straight: it frays by a finger's breadth, and here and there a wheel has broken a piece off
    const nib = noise(p.xz.div(0.23)).b, lane = step(wide, 5.6), /* most of all beside a lane where two cars meet with a wheel in the grass */
      broken = smoothstep(lane.mul(-0.12).add(0.62), 0.70, n1.b.mul(0.75).add(n3.g.mul(0.25))).mul(nib.mul(0.10).add(0.09)).mul(lane.mul(0.7).add(1));
    Discard(wild.mul(oneMinus(beside)).greaterThan(0.5).and(edge.lessThan(nib.mul(0.05).add(n3.g.mul(0.05)).mul(lane.add(1)).add(broken).sub(0.02))));
    If(beside.greaterThan(0.5), () => {
      const off = edge.negate().div(hw).clamp(0, 1), G = sampleLayer(layers, p.xz.div(loose ? 0.5 : 0.9), float(loose ? 7 : 0) as never); // chippings are a finger's breadth, not cobbles
      // it thins out into the ground stone by stone, and earth and dry litter have come in between
      const scant = off.sub(bite.mul(1.3).sub(0.1)).add(noise(p.xz.div(0.31)).b.sub(0.5).mul(0.9)).add(noise(p.xz.div(0.045)).g.sub(0.5).mul(0.8)).toVar();
      Discard(scant.greaterThan(0));
      col.assign(mix(grit, soil.mul(0.9), smoothstep(-0.9, 0.1, scant).mul(0.75)).mul(n3.b.mul(0.35).add(0.8)));
      tint.assign(G.tint);
      slope.assign(vec2(G.relief.x, G.relief.y.negate()).mul(0.8));
      rough.assign(0.97);
    });

    col.mulAssign(tint);
    rough.addAssign(T.open.sub(0.5).mul(0.12).mul(near));
    // (the picture's own way up is away from z)
    pN.assign(normalize(attribute('normal', 'vec3').add(vec3(slope.x.negate(), 0, slope.y).mul(smoothstep(30, 4, dist).mul(0.55).add(0.12)))));
    pR.assign(clamp(rough, 0.3, 1));
    wheels.assign(track); // (snow lies between them, and the plough heaps it along the kerb)
    heaped.assign(smoothstep(1.75, 0.75, edge.add(n3.b.sub(0.5).mul(0.9)).add(n1.g.sub(0.5).mul(0.3))).mul(town).mul(oneMinus(beside)));
    pC.assign(col);
    // the wheels have worn the tops of the stones smooth: there it shines the most. Between the tracks the tar stays dark, and
    // of every spot only the stones that lie just so: an even gleam over all of it was a grey veil that hid the grain
    const rubbed = track.mul(mix(float(1), noise(vec2(s.div(7.3), t.div(0.83)).add(seed)).g.mul(0.7).add(noise(vec2(s.div(1.9), t.div(0.31)).add(seed)).b.mul(0.3)).mul(2), 0.4)).toVar(); // not evenly, as the lorries' tyres left it
    pE.assign(glints(p, pN, oneMinus(rough).mul(1.6).add(rubbed.mul(0.36))).mul(rubbed.mul(1.6).add(0.55)).add(sheen(p, pN, mix(float(0.52), float(0.30), track.mul(0.7).add(oneMinus(rough).mul(1.2)).clamp(0, 1))).mul(rubbed.mul(0.6).add(oil.mul(0.4)).add(0.45))).mul(mix(float(1), T.open.mul(T.open).mul(2.3).add(0.25), near)));
    return four(col, 1);
  })();
  mat.normalNode = transformNormalToView(pN);
  mat.roughnessNode = pR;
  mat.emissiveNode = pC.mul(lampLight(positionWorld).add(thrownLight(positionWorld, vec3(0, 1, 0), float(0)))).add(pE);
  return mat;
}

/** Colours of road paint, linear, in the order of photocopy/markings.py. */
const PAINTS = [[0.53, 0.525, 0.505], [0.60, 0.355, 0.035], [0.34, 0.045, 0.035], [0.035, 0.11, 0.33], [0.025, 0.19, 0.09], [0.62, 0.2, 0.02], [0.13, 0.32, 0.5], [0.04, 0.33, 0.33], [0.15, 0.065, 0.025], [0.018, 0.018, 0.018], [0.17, 0.02, 0.018], [0.30, 0.52, 0.28]];
export const STRIP = 12;

/** Paint: ruler edges, for it is sprayed through a mask or laid hot between two shoes, and worn from within, first off the stones that
 *  stand highest and where the tyres run. */
export function layPaint(P: Float32Array, stand: (x: number, z: number) => number, S: Surfaces): THREE.Mesh[] {
  const tiles = new Map<string, { pos: number[]; nor: number[]; at: number[]; of: number[]; idx: number[]; n: number }>();
  for (let i = 0; i < P.length; i += STRIP) {
    const [x0, z0, x1, z1, w0, w1, colour, r0, r1, y0, y1, from] = P.subarray(i, i + STRIP), L = Math.hypot(x1 - x0, z1 - z0) || 1, dx = (x1 - x0) / L, dz = (z1 - z0) / L, own = y0 > GROUND, k = `${Math.floor(x0 / TILE)},${Math.floor(z0 / TILE)}`;
    let t = tiles.get(k);
    if (!t) tiles.set(k, (t = { pos: [], nor: [], at: [], of: [], idx: [], n: 0 }));
    // broad bars bend with the road under them, or it would come through
    const broad = Math.max(w0, w1) > 0.3, long = Math.max(1, Math.ceil(L / (broad ? 0.7 : 1.3))), across = Math.max(1, Math.ceil(Math.max(w0, w1) / (broad ? 0.45 : 1.6)));
    for (let a = 0; a <= long; a++) for (let c = 0; c <= across; c++) {
      const f = a / long, wide = w0 + (w1 - w0) * f, v = -wide / 2 + (wide * c) / across, x = x0 + dx * L * f - dz * v, z = z0 + dz * L * f + dx * v;
      t.pos.push(x, own ? y0 + (y1 - y0) * f + CROWN : stand(x, z), z);
      t.nor.push(-dz, 0, dx); // which way is across, for lines too fine to be seen from afar
      t.at.push(from + L * f, v, wide, colour);
      t.of.push(r0 + (r1 - r0) * f, L);
      if (a < long && c < across) { const q = t.n + a * (across + 1) + c; t.idx.push(q, q + 1, q + across + 1, q + 1, q + across + 2, q + across + 1); }
    }
    t.n += (long + 1) * (across + 1);
  }
  const mat = paintMaterial(S);
  return [...tiles.values()].map((t) => {
    const g = new THREE.BufferGeometry();
    for (const [name, a, size] of [['position', t.pos, 3], ['normal', t.nor, 3], ['at', t.at, 4], ['kind', t.of, 2]] as const) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(a), size));
    g.setIndex(t.idx);
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    m.renderOrder = -1; // before all else that can be seen through
    return m;
  });
}

function paintMaterial(S: Surfaces): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0, transparent: true, depthWrite: false }), TAR = S.at('pave-asphalt');
  mat.userData.snow = 'road';
  const at = attribute('at', 'vec4'), of = attribute('kind', 'vec2'), side = attribute('normal', 'vec3');
  // a line far off is drawn as broad as a pixel and as much fainter
  const eye = positionLocal.sub(cameraPosition), far = length(eye), facing = dot(eye.div(far), side), least = far.mul(0.0011).div(max(oneMinus(facing.mul(facing)), 0.04).sqrt()), // what lies aslant of the eye is narrower still
    more = max(least.sub(at.z), 0).mul(0.5), room = more.add(at.z.mul(0.5)).div(at.z.mul(0.5).max(0.001));
  mat.positionNode = positionLocal.add(side.mul(at.y.mul(room.sub(1)))).add(vec3(0, far.mul(0.0007).add(0.006), 0));
  const pR = property('float', 'ptR'), pC = property('vec3', 'ptC');
  mat.colorNode = Fn(() => {
    const p = positionWorld, dist = length(p.sub(cameraPosition)), dx = dFdx(p.xz).toVar(), dy = dFdy(p.xz).toVar(), T = laid(S, TAR, p.xz, dx, dy), near = smoothstep(26, 5, dist).toVar();
    const code = floor(at.w.add(0.5)).toVar(), colour = vec3(0).toVar();
    PAINTS.forEach((c, i) => colour.addAssign(vec3(c[0], c[1], c[2]).mul(step(abs(code.sub(i)), 0.5))));
    colour.assign(mix(colour, vec3(0.115, 0.108, 0.10), step(1.4, at.z).mul(0.42))); // a whole lane of colour is driven dull within a year
    const n9 = noise(p.xz.div(2.3)).toVar(), n4 = noise(p.xz.div(0.41)).toVar(), n0 = noise(p.xz.div(0.093)).b;
    // a whole lane of it: rubbed black in long streaks where the wheels run, dripped on between them, cracked with the tar below, and dug up in places and never painted again
    const lane = step(1.4, at.z).toVar(), wheel = smoothstep(0.42, 0.12, abs(abs(at.y).sub(0.95))).toVar(), streak = noise(vec2(at.x.div(9), at.y.div(1.1))).b.mul(0.6).add(noise(vec2(at.x.div(2.3), at.y.div(0.6))).g.mul(0.4)).toVar();
    const bay = floor(at.x.div(17)), dug = fract(sin(vec3(bay.mul(12.99), bay.mul(78.23), bay.mul(37.71)).add(code)).mul(43758.5453)).toVar(), hole = abs(vec2(at.x.div(17).fract().sub(0.5).mul(17).sub(dug.x.sub(0.5).mul(9)), at.y.sub(dug.y.sub(0.5).mul(1.6)))).sub(vec2(dug.z.mul(1.6).add(0.5), dug.x.mul(0.35).add(0.35)));
    const patch = lane.mul(step(max(hole.x, hole.y), 0)).mul(step(0.62, fract(dug.z.mul(7.7)))).toVar(), veins = noise(p.xz.div(7.3)).b.add(n4.b.sub(0.5).mul(0.05)).toVar(), torn = lane.mul(0.3).add(0.7).mul(smoothstep(0.006, 0.0025, abs(veins.sub(0.5)).sub(n0.sub(0.45).max(0).mul(0.02)))).mul(near).mul(step(0.42, n9.r)).toVar();
    const rubbed = lane.mul(wheel.mul(0.55).add(0.25)).mul(smoothstep(0.32, 0.72, streak)).toVar(), dripped = lane.mul(smoothstep(0.62, 0.80, n4.r.mul(0.5).add(n9.g.mul(0.5)))).mul(smoothstep(0.8, 0.2, abs(at.y))).toVar();
    // how much of it is gone, and what goes first
    const gone = min(of.x.add(rubbed.mul(0.28)), 0.8), first = n4.b.mul(0.42).add(n0.mul(0.30)).add(n9.g.mul(0.28)).add(T.height.mul(60).clamp(-0.12, 0.12).negate().mul(near)).toVar(), soft = mix(float(0.16), float(0.055), near);
    const least_ = gone.mul(mix(float(0.92), float(0.66), lane)).add(0.10).toVar(), broad = smoothstep(least_.sub(soft), least_.add(soft), first.mul(0.9).add(0.14));
    // a line or a bar goes otherwise: whole but where wheels run, for each pass takes a little and the bond goes last; what goes then goes as chips
    // a finger to a hand across, ragged where stones hold on to it, so there is a clean paint between them and never a sprinkling
    const half = at.z.mul(0.5), stone = max(length(dx), length(dy)).toVar(), lip = smoothstep(0.035, 0, half.sub(abs(at.y)));
    // some yards of it are nearly whole and the next half gone: the wear itself comes in patches
    const lost = min(of.x.add(noise(p.xz.div(9.7)).g.sub(0.5).mul(0.16)).add(noise(p.xz.div(4.3)).b.sub(0.5).mul(of.x).mul(1.1)), 1).max(0).pow(2.2).mul(0.6).add(lip.mul(of.x).mul(0.14)).toVar();
    // nicks of a finger's breadth, flakes of a hand's, and a few that ran together: never all of one size
    const bent = noise(p.xz.div(0.67)).gb.sub(0.5).mul(0.14).add(p.xz).toVar(); // no flake has a round rim
    const nick = noise(p.xz.div(0.47)).b, flake = noise(bent.div(0.83)).g, slab = noise(bent.yx.div(1.71)).r;
    const chip = nick.mul(0.36).add(flake.mul(0.24)).add(slab.mul(0.30)).add(noise(p.xz.div(1.13).add(0.4)).a.mul(0.10)).add(T.height.mul(40).clamp(-0.05, 0.05).negate().mul(near)).toVar();
    // what is lower than this has come off: the share of the noise that is (its middle is .52, two thirds of it within .11)
    const odds = lost.clamp(0.004, 0.996).toVar(), low = odds.div(oneMinus(odds)).log().mul(0.056).add(0.52), edge = stone.mul(0.6).add(0.012);
    const chips = mix(smoothstep(low.sub(edge), low.add(edge), chip), oneMinus(lost), smoothstep(0.02, 0.09, stone)), keep = mix(chips, broad, lane);
    // worn thin before it flakes: the tops of the stones look through, and fine cracks run across it
    const thinned = smoothstep(0.12, 0.42, of.x.add(slab.sub(0.5).mul(0.5))), crack = smoothstep(0.010, 0.003, abs(noise(p.xz.div(1.9)).b.sub(0.5).add(n0.sub(0.5).mul(0.03)))).mul(step(0.5, n9.g)).mul(near);
    const pores = oneMinus(oneMinus(lane).mul(max(thinned.mul(smoothstep(0.46, 0.64, noise(p.xz.div(0.31)).a.mul(0.5).add(n0.mul(0.5)))).mul(0.55).mul(near.mul(0.6).add(0.4)), crack.mul(0.7))));
    const w = fwidth(at.y).max(0.0008), rim = clamp(half.sub(abs(at.y)).div(w).add(0.5), 0, 1), thin = at.z.div(max(least, at.z));
    const grime = mix(float(1), float(0.72), mix(lost.mul(1.2).min(1), gone.mul(0.8), lane)).mul(n9.b.sub(0.5).mul(0.18).add(1)).mul(mix(vec3(1), T.tint, 0.38));
    pC.assign(mix(colour.mul(grime).mul(n9.g.sub(0.5).mul(lane).mul(0.3).add(1)), vec3(0.058, 0.055, 0.053).mul(T.tint), rubbed.mul(0.66).add(dripped.mul(0.4)).min(0.8)));
    pR.assign(float(0.62).add(gone.mul(0.2)).add(lane.mul(0.12)).sub(rubbed.mul(0.16)));
    return vec4(pC, rim.mul(thin).mul(keep.mul(0.94).add(0.03)).mul(pores).mul(oneMinus(patch)).mul(oneMinus(torn.mul(0.8))));
  })();
  mat.normalNode = transformNormalToView(vec3(0, 1, 0));
  mat.roughnessNode = pR;
  mat.emissiveNode = pC.mul(lampLight(positionWorld).add(thrownLight(positionWorld, vec3(0, 1, 0), float(0)))).add(glints(positionWorld, vec3(0, 1, 0), float(0.35))).add(sheen(positionWorld, vec3(0, 1, 0), float(0.42)));
  return mat;
}
