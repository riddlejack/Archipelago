// Kerbs, pavements and the paint on the road. photocopy/paving.py gives them as lines: along each kerb a row of points with
// how broad the pavement is and how high, and for the paint a list of strips. Pavements are laid along their street, as
// they are built: the joints run with the kerb and square to it, not with the compass.
import * as THREE from 'three/webgpu';
import {
  Discard, Fn, abs, attribute, cameraPosition, cos, dFdx, dFdy, dot, float, floor, fract, fwidth, int, length, max, min, mix, normalize, oneMinus, positionWorld, property, select, sign, sin, smoothstep, step, texture, uniformArray,
  transformNormalToView, vec2, vec3, vec4,
} from './nodes';
import { glints, sheen } from './glint';
import { lampLight, thrownLight } from './lamplight';
import { trodden } from './leaf-light';
import { noiseTexture } from './noise';
import { sampleLayer, type Layers, type Terrain } from './terrain';
import { aside } from './aside';
import { clear, paintMaterial, roadMaterial } from './carriage';
import { Bed, POINTS, STONE, lifted, type CarriageDoc, type PavingGot, type Piece } from './paving-sums';
import { Surfaces, type Surface } from './materials';
import type { Horizon } from './horizon';
import { madeOf } from './houses-seen';
import type { Ground } from './roads';
import type { Ring, Source, WorldDoc } from './load';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** the turf that runs up to the back of a kerb (paving-sums.ts), and the library's picture of it */
const SOD = 10, GRASS = ['mown-turf', 'turf', 'thin-turf'];

export interface PavingDoc { /** grates in the gutters of streets without kerbs: x, z, and the way across the street, x, z */ drains?: number[]; carriage?: CarriageDoc; /** how far the floors that things bring lie over the ground, in the cells and steps of `up` */ floors?: string; /** squares and terraces: photocopy/squares.py */ squares?: { points: number; at: string; index: string }; skins?: { steep: number; list: Surface[] }; /** the library's material for each kind of pavement */ laid?: (string | null)[]; points: number; kerbs: string; strips: number; paint: string; /** first point, how many, surface, tint, the kerb's two colours, length of a painted band, a number of its own */ runs: number[][]; /** studs for the blind: x, z, the way in, how long, how deep, how far in, colour, bars instead */ /** along the middle of the open road: x, z, yaw, is it yellow */ studs?: { kind: 'iron' | 'plastic'; at: number[][] }; mats?: number[][] }

/** plain concrete among the close-up layers */
const FINE = 23;

/** many squares to one draw (paving-sums.ts `gathered`); `?paving=apart` has a draw for each */
const TOGETHER = new URLSearchParams(globalThis.location?.search ?? '').get('paving') !== 'apart';

export class Paving {
  readonly group = new THREE.Group();
  /** what the lines on the road are painted with, where there are any */ paint: THREE.Material | null = null;
  private up: Uint8Array | null = null;
  private road: Bed | null = null;
  private readonly n = 2048;
  private ring!: Ring;
  private ground!: Ground;

  static async load(src: Source, doc: WorldDoc, terrain: Terrain, layers: Layers): Promise<Paving> {
    const p = new Paving(), d = doc.paving;
    p.ring = doc.rings[0];
    p.ground = terrain;
    if (!d) return p;
    const c = doc.roads && d.skins ? d.carriage : undefined;
    const files = async (): Promise<PavingGot> => {
      const [kerbs, paint, road, index, square, tri] = await Promise.all([src.bin(d.kerbs), src.bin(d.paint), c && src.bin(c.at), c && src.bin(c.index), d.squares && src.bin(d.squares.at), d.squares && src.bin(d.squares.index)]);
      const { cx, cz, half } = p.ring;
      // how far from the middle any of it lies, and a little more for what is laid beside a point: ground beyond that need not be sent along
      let far = half;
      for (const [file, of] of [[kerbs, d.runs.length ? kerbs.byteLength / 4 / d.runs.reduce((n, r) => Math.max(n, r[0] + r[1]), 0) : 0], [road, POINTS.road], [square, POINTS.square], [paint, POINTS.paint]] as const) {
        if (!file || !of) continue;
        const P = new Float32Array(file);
        for (let i = 0; i < P.length; i += of) far = Math.max(far, Math.abs(P[i] - cx), Math.abs(P[i + 1] - cz));
      }
      const sheets = terrain.sheets(cx, cz, far + 60);
      return aside('paved', {
        sheets, sink: d.skins ? terrain.sinks.map((m) => terrain.all.indexOf(m)) : [], ring: { cx, cz, half }, n: p.n, road: road && index ? { points: road, index, doc: c! } : null, kerbs: d.points ? { points: kerbs, runs: d.runs, mats: d.mats ?? [] } : null,
        squares: square && tri ? { points: square, index: tri } : null, paint: d.strips && d.skins ? paint : null, together: TOGETHER,
      });
    };
    const lawn = GRASS.map((id) => doc.materials?.list?.find((q) => q.id === id)).find((q) => q); // what the lawns of the place are of
    const [got, S, floors] = await Promise.all([files(), d.skins && Surfaces.load(src, [...d.skins.list, ...(lawn && !d.skins.list.some((r) => r.id === lawn.id) ? [lawn] : [])], d.skins.steep), d.floors && src.bin(d.floors)]);
    p.up = got.up;
    if (floors) new Uint8Array(floors).forEach((h, i) => { if (h > p.up![i]) p.up![i] = h; });
    p.road = got.bed && new Bed(got.bed);
    const stone = stoneMaterial(layers, S ?? null, [...Array.from({ length: SOD }, (_, i) => d.laid?.[i] ?? null), lawn?.id ?? null]);
    if (got.road.length) p.add(got.road, roadMaterial(doc.roads!, S!, layers));
    p.add(got.stones, stone);
    if (got.mats) p.add([got.mats], matMaterial());
    p.add(got.squares, stone);
    if (got.paint.length) p.add(got.paint, (p.paint = paintMaterial(S!)), -1); // (before all else that can be seen through)
    got.sunk.forEach((h, i) => terrain.sinks[i].sink(h));
    return p;
  }

  private add(all: Piece[], mat: THREE.Material, order = 0): void {
    for (const { lists, index, parts } of all) {
      const g = new THREE.BufferGeometry(), n = lists.position.length / 3;
      for (const [k, a] of Object.entries(lists)) g.setAttribute(k, new THREE.BufferAttribute(a, a.length / n));
      g.setIndex(new THREE.BufferAttribute(index, 1));
      const m = new THREE.Mesh(g, mat);
      if (parts) {
        const each = parts.map(({ start, count, box: b }) => ({ start, count, box: new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5])) })), box = (g.boundingBox = new THREE.Box3());
        for (const e of each) box.union(e.box);
        g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
        madeOf(m, each);
      }
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      m.renderOrder = order;
      this.group.add(m);
    }
  }

  /** Leave out what the land and the houses hide, or with null nothing. */
  behind(land: Horizon | null): void {
    for (const m of this.group.children as THREE.Mesh[]) {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const b = m.geometry.boundingBox!;
      m.visible = !land?.hides(b.min.x, b.min.z, b.max.x, b.max.z, b.max.y);
    }
  }

  /** How far the pavement stands over the ground here. */
  lift(x: number, z: number): number {
    return this.up ? lifted(this.up, this.n, this.ring, x, z) : 0;
  }

  /** How far the road lies over the ground here, or under it: risen to its middle for the rain, and evener than the ground. */
  crown(x: number, z: number): number {
    const h = this.road?.height(x, z) ?? null;
    return h === null ? 0 : h - this.ground.height(x, z);
  }
}

/** How far one is into the joint between slabs of this size, 0 to 1, and a number for the slab one stands on. `bond` shifts every other row by half. */
const slabs = (p: N, size: N, gap: N, bond: N): { joint: N; id: N; /** metres to the nearest joint each way, and which way that is */ near: N; to: N; /** where in the slab, 0 to 1 */ in: N } => {
  const row = floor(p.y.div(size.y)), q = vec2(p.x.div(size.x).add(row.mul(bond)), p.y.div(size.y)), f = fract(q), w = fwidth(p).toVar();
  const near = min(f, oneMinus(f)).mul(size), soft = max(w, 0.002);
  // far off, where several joints fall into one pixel, it has what they cover together
  const line = (d: N, s: N, long: N) => mix(oneMinus(smoothstep(gap.sub(s.mul(0.5)).max(0), gap.add(s), d)).mul(gap.mul(2).div(max(s, gap.mul(2))).min(1)), gap.mul(2).div(long).min(1), smoothstep(0.25, 0.7, s.div(long)));
  return { joint: max(line(near.x, soft.x, size.x), line(near.y, soft.y, size.y)), id: fract(sin(dot(floor(q), vec2(127.1, 311.7))).mul(43758.5453)), near, to: sign(f.sub(0.5)), in: f };
};

/** Broken stones of about `size` that show in ground concrete: how pale each is, up to 1. `turn`: how far their rows are turned, so that no two layers' rows agree and none is seen. */
const pebbles = (at: N, size: number, turn: number): N => {
  const p = vec2(at.x.mul(Math.cos(turn)).sub(at.y.mul(Math.sin(turn))), at.x.mul(Math.sin(turn)).add(at.y.mul(Math.cos(turn)))).toVar();
  const c = floor(p.div(size)), h = fract(sin(vec3(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)), dot(c, vec2(419.2, 371.9)))).mul(43758.5453)).toVar(), d = p.div(size).sub(c).sub(h.xy.mul(0.56).add(0.22)).mul(h.z.mul(0.9).add(0.95)).toVar(), a = h.z.mul(6.28);
  const u = abs(d.x.mul(cos(a)).add(d.y.mul(sin(a)))), v = abs(d.y.mul(cos(a)).sub(d.x.mul(sin(a))));
  return smoothstep(0.34, 0.26, max(max(u, v.mul(1.4)), u.add(v).mul(0.76))).mul(step(0.3, fract(h.x.add(h.z).mul(37.7)))).mul(h.y.mul(0.75).add(0.25));
};

/** Old gum, trodden flat: how much of it lies here, and how pale it is. `busy` 0 to 1. */
const gums = (p: N, busy: N, w: N): { much: N; pale: N } => {
  let much: N = float(0), pale: N = float(0);
  for (const [size, turn] of [[0.31, 0], [0.19, 7.3]]) {
    const q = p.add(turn).div(size), c = floor(q), h = fract(sin(vec3(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)), dot(c, vec2(419.2, 371.9)))).mul(43758.5453)).toVar();
    const d = q.sub(c).sub(h.xy.mul(0.74).add(0.13)).mul(size), r = h.z.mul(h.z).mul(h.z).mul(0.017).add(0.007), i = fract(h.x.mul(91.7).add(h.y.mul(37.3)));
    const on = step(i, busy).mul(smoothstep(r.add(w), r.sub(w.max(0.0015)), length(d.mul(vec2(1, h.y.mul(0.5).add(0.8)))))).mul(r.div(w.max(1e-4)).min(1));
    pale = mix(pale, step(0.86, fract(h.z.mul(53.1))), step(much, on)); much = max(much, on);
  }
  return { much, pale };
};


function stoneMaterial(layers: Layers, S: Surfaces | null, skins: (string | null)[]): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  mat.userData.snow = 'paved';
  mat.positionNode = clear(0);
  const pN = property('vec3', 'pvN'), pR = property('float', 'pvR'), pC = property('vec3', 'pvC'), pE = property('vec3', 'pvE');
  mat.colorNode = Fn(() => {
    const at = attribute('at', 'vec4').toVar(), tint = attribute('tint', 'vec4').toVar(), ka = attribute('kerbA', 'vec4').toVar(), kb = attribute('kerbB', 'vec4').toVar();
    const p = positionWorld, s = at.x, t = at.y, at3 = attribute('grid', 'vec3').toVar(), G = at3.xy.toVar(), part = floor(at.z.add(0.5)), kind = floor(at.w.add(0.5)).toVar(), dist = length(p.sub(cameraPosition)).toVar();
    const is = (k: number) => k === 5 ? max(step(abs(kind.sub(5)), 0.5), step(abs(kind.sub(7)), 0.5)) : k === 3 ? max(step(abs(kind.sub(3)), 0.5), step(abs(kind.sub(9)), 0.5)) : step(abs(kind.sub(k)), 0.5); // 7: blocks as well, but laid in a herringbone; 9: setts, in courses where the pavement's are a mosaic; 10: the turf behind a kerb
    const flat = select(abs(part.sub(1)).lessThan(0.5), vec2(s, p.y), p.xz).toVar(); // a kerb's face stands up
    const n1 = texture(noiseTexture(), flat.div(3.7)).b, n2 = texture(noiseTexture(), p.xz.div(17)).b, n3 = texture(noiseTexture(), flat.div(0.9)).r;
    const fine = sampleLayer(layers, flat.div(1.7), int(FINE)), rock = sampleLayer(layers, vec2(s, t).div(1.1), int(3));
    // size of a slab, along the street and across it: concrete bays, flagstones, small squares, setts, tar, blocks, stone
    const size = vec2(1.52, 1.52).mul(is(0)).add(vec2(0.9, 0.6).mul(is(1))).add(vec2(0.4, 0.4).mul(is(2))).add(vec2(0.105, 0.105).mul(is(3))).add(vec2(1e4, 1e4).mul(is(4).add(is(SOD)))).add(vec2(0.2, 0.1).mul(is(5))).add(vec2(0.75, 0.5).mul(is(6))).add(vec2(0.28, 0.24).mul(is(8))).toVar();
    const gap = is(0).mul(0.0055).add(is(1).mul(0.004)).add(is(2).mul(0.0035)).add(is(3).mul(0.008)).add(is(5).mul(0.003)).add(is(6).mul(0.005)).add(is(8).mul(0.02)).add(1e-4).toVar();
    const wob = vec2(n3, n1).sub(0.5).mul(is(3).mul(0.03).add(is(8).mul(0.16)));
    const J = slabs(G.add(wob), size, gap, is(1).add(is(5)).add(is(6)).mul(0.5));
    const mitre = oneMinus(smoothstep(gap.sub(fwidth(at3.z).mul(0.5)).max(0), gap.add(fwidth(at3.z).max(0.002)), at3.z)).mul(gap.mul(2).div(max(fwidth(at3.z), gap.mul(2))).min(1)).mul(oneMinus(is(3))).mul(oneMinus(is(4)));
    J.joint = max(J.joint, mitre).toVar();
    J.near = min(J.near, vec2(at3.z)).toVar();
    const vary = is(0).mul(0.36).add(is(1).mul(0.16)).add(is(2).mul(0.12)).add(is(3).mul(0.34)).add(is(5).mul(0.22)).add(is(6).mul(0.2)), shown = smoothstep(130, 25, dist);
    // here and there a slab was taken up and laid again
    const tar = is(4);
    const base = mix(tint.rgb, tint.rgb.mul(vec3(0.50, 0.51, 0.535)), tar); // tar that only feet tread turns grey
    // the library's own slabs, setts and blocks, laid along the street
    const T = { tint: vec3(1).toVar(), slope: vec2(0).toVar(), rough: float(0.86).toVar(), on: 0 };
    if (S && skins.some((q) => q && S.at(q) >= 0)) {
      const which = (uniformArray(Array.from({ length: skins.length }, (_, i) => Math.max(0, i === SOD && S.at(skins[i] ?? '') < 0 ? S.at(skins[4] ?? '') : S.at(skins[i] ?? ''))), 'float') as N).element(int(kind)).toVar(), m = S.fact(S.metres, which).toVar(), q = G.div(m).toVar();
      const r = S.read(which, q, dFdx(q), dFdy(q));
      // (the bricks' own colours are shares of a red one: on grey blocks they came out pink, blue and cream)
      const hue = max(max(tint.r, tint.g), tint.b).toVar(), red = smoothstep(0.2, 0.5, hue.sub(min(min(tint.r, tint.g), tint.b)).div(max(hue, 1e-3))), pale = dot(r.tint, vec3(0.2126, 0.7152, 0.0722));
      T.tint.assign(mix(r.tint, mix(vec3(pale), r.tint, mix(float(0.18), float(1), red)), is(5))); T.slope.assign(r.slope); T.rough.assign(S.fact(S.rough, which)); T.on = 1;
    }
    // the library's slabs lie in courses of 60 cm, 90 and 60 long by turns: no two are of one batch, and where they are dark, as on New
    // York's plazas, some are ground down to the pale stones in them
    const row = floor(G.y.div(0.6)), turn_ = row.sub(floor(row.div(3)).mul(3)), sixty = step(abs(turn_.sub(1)), 0.5), cut = floor(G.x.sub(sixty.mul(0.3)).sub(step(1.5, turn_).mul(0.45)).div(mix(float(0.9), float(0.6), sixty)));
    const lot = fract(sin(vec2(row.mul(12.99).add(cut.mul(78.23)), row.mul(39.35).add(cut.mul(11.13)))).mul(43758.5453)).toVar(), plaza = step(tint.g, 0.14).toVar(), ground = step(0.85, lot.y).mul(plaza).toVar();
    const chip = max(pebbles(p.xz, 0.013, 0.4), max(pebbles(p.xz, 0.0083, 1.13), max(pebbles(p.xz, 0.0105, 2.05), pebbles(p.xz, 0.019, 2.71)))), chips = mix(chip, float(0.36), smoothstep(0.004, 0.02, max(fwidth(p.x), fwidth(p.z))));
    const batch = T.on ? lot.x.sub(0.5).mul(mix(float(0.24), float(0.52), plaza)).add(step(lot.y, 0.045).mul(0.2).mul(oneMinus(plaza))).add(1).mul(mix(float(1), chips.mul(1.15).add(0.88), ground)) : float(1);
    const ruled = T.on ? is(0) : float(1); // concrete is poured, and only ruled into squares
    // poured a few squares at a time, every pour its own grey, with a gap for the heat between one and the next
    const P = slabs(G.add(vec2(0.76, 0)), vec2(6.08, 4.56), float(0.009), float(0)), of = fract(J.id.mul(71.7)).toVar(), new_ = is(0).mul(step(0.94, of)).toVar(), dug = fract(vec2(J.id.mul(57.3), J.id.mul(23.9))).mul(0.3).toVar(),
      tarred = is(0).mul(step(0.982, fract(J.id.mul(83.1)))).mul(step(dug.x.add(0.06), J.in.x)).mul(step(J.in.x, dug.y.add(0.6))).mul(step(dug.y, J.in.y)).mul(step(J.in.y, dug.x.add(0.42))).toVar(); // dug up for a pipe, never just one slab of it
    // (squares.py numbers the courses of a sidewalk among gardens from a thousand: no pipe crosses there, and nobody stands about)
    const garden = step(700, G.y).toVar();
    tarred.mulAssign(oneMinus(garden));
    const edge = min(J.near.x, J.near.y).toVar(), tooled = is(0).mul(smoothstep(0.062, 0.05, edge)).mul(smoothstep(0.03, 0.008, max(fwidth(G.x), fwidth(G.y)))).toVar(); // smoothed along the joint with an iron
    const bow = J.in.x.sub(0.5).mul(fract(J.id.mul(33.1)).sub(0.5)).add(texture(noiseTexture(), vec2(G.x.div(41), J.id)).b.sub(0.5).mul(0.42)).add(texture(noiseTexture(), vec2(G.x.div(8.3), J.id.add(0.3))).r.sub(0.5).mul(0.05));
    const off = J.in.y.sub(0.35).sub(fract(J.id.mul(9.7)).mul(0.3)).sub(bow).mul(size.y), steep = length(vec2(dFdx(off), dFdy(off))).div(max(length(vec4(dFdx(G), dFdy(G))).mul(0.71), 1e-6)).clamp(0.7, 3); // as wide where it runs steeply
    const split = is(0).mul(step(0.84, fract(J.id.mul(5.9)))).mul(oneMinus(smoothstep(0.0018, max(float(0.0045), fwidth(G.y).mul(1.2)), abs(off).div(steep)))).mul(smoothstep(26, 8, dist)).toVar();
    const mended = step(0.93, fract(J.id.mul(17.3))).mul(is(0).add(is(1)).add(is(6)).min(1)).mul(T.on ? is(0) : 1).mul(0.22);
    const walk = base.mul(J.id.sub(0.5).mul(vary).mul(ruled).mul(mix(float(0.35), float(1), shown)).add(1).sub(mended)).mul(oneMinus(J.joint.mul(0.62).mul(ruled)))
      .mul(P.id.sub(0.5).mul(0.24).mul(is(0)).add(1)).mul(oneMinus(P.joint.mul(is(0)).mul(0.5))).mul(new_.mul(0.32).add(1)).mul(tooled.mul(0.07).add(1)).mul(is(0).mul(smoothstep(0.034, 0.004, edge)).mul(-0.2).add(1)).mul(oneMinus(split.mul(0.6)))
      .mul(mix(vec3(1), mix(vec3(1.025, 1, 0.965), vec3(0.98, 1, 1.02), fract(J.id.mul(41.3).add(P.id))), is(0)))
      .mul(T.on ? T.tint : mix(mix(vec3(1), fine.tint, 0.8), rock.tint, tar)).mul(mix(float(1), batch, is(1))).toVar();
    // trodden dark, dirt gathered along walls, and old gum
    const feet = is(0).add(is(1)).add(is(2)).add(is(6)).add(is(5).mul(0.8)).min(1).toVar(), n4 = texture(noiseTexture(), p.xz.div(5.3)).toVar(), 
      // people stand and wait in some places, by a door, a corner, a stop, and that is where it lies thick; most of a pavement has hardly any
      busy = smoothstep(0.5, 0.8, n4.g).mul(smoothstep(0.35, 0.7, texture(noiseTexture(), p.xz.div(1.7).add(0.37)).b)).mul(0.6).mul(step(0.35, fract(J.id.mul(29.3)))).add(0.002).mul(oneMinus(garden.mul(0.9)));
    const gum = gums(p.xz, busy.mul(feet), fwidth(p.xz).length()), spilt = smoothstep(0.74, 0.78, texture(noiseTexture(), p.xz.div(2.9)).g.add(n3.sub(0.5).mul(0.06))).mul(smoothstep(0.5, 0.56, n3.mul(0.3).add(n4.r.mul(0.7)))).mul(feet).toVar(); // (what dried there has a rim)
    walk.assign(mix(walk, vec3(0.052, 0.052, 0.054).mul(rock.tint), tarred));
    // small stones taken up for a pipe go back a little proud or sunk, some of them from another load: a patch of its own tone every dozen steps, square with the courses. (Its rim
    // wanders from stone to stone: ruled, and with a line round it, it lay on the square like a drawn frame)
    const plot_ = floor(G.div(6.4)), luck = fract(sin(vec4(dot(plot_, vec2(12.99, 78.23)), dot(plot_, vec2(39.35, 11.13)), dot(plot_, vec2(73.16, 52.24)), dot(plot_, vec2(27.17, 91.37)))).mul(43758.5453)).toVar(),
      inn = G.sub(plot_.mul(6.4)).sub(luck.xy.mul(3.2)).toVar(), wide_ = vec2(luck.z.mul(2.1).add(0.6), luck.w.mul(1.1).add(0.6)), rim_ = min(min(inn.x, inn.y), min(wide_.x.sub(inn.x), wide_.y.sub(inn.y))).toVar(),
      relaid = is(5).add(is(3)).add(is(2)).min(1).mul(step(0.42, fract(luck.x.add(luck.w).mul(7.3)))).toVar();
    walk.mulAssign(mix(float(1), mix(float(0.74), float(1.2), step(0.45, fract(luck.y.mul(13.7)))), smoothstep(-0.03, 0.05, rim_.add(n3.sub(0.5).mul(0.16))).mul(relaid)));
    // each square is of one tone. What is dark on it is dirt, and dirt lies where the broom and the soles miss it: along the joints, deepest in the corners
    const grimed = smoothstep(0.17, 0.0, edge.add(n3.sub(0.5).mul(0.10)).add(n1.sub(0.5).mul(0.16))).mul(is(0)).mul(smoothstep(0.2, 0.7, fract(J.id.mul(13.7)).mul(0.6).add(n4.g.mul(0.6)))).mul(mix(float(0.4), float(1), shown)).toVar(), calm = mix(float(1), float(0.3), is(0));
    walk.mulAssign(n2.sub(0.5).mul(calm.mul(0.22)).add(n1.sub(0.5).mul(calm.mul(0.16))).add(n4.b.sub(0.5).mul(calm.mul(0.14))).add(1).mul(oneMinus(spilt.mul(0.2))).mul(oneMinus(grimed.mul(0.24))));
    walk.assign(mix(walk, mix(walk.mul(0.46), base.mul(1.18), gum.pale), gum.much.mul(0.85)));
    // a street of bricks or setts is driven on: rubber and oil lie dark where the wheels go and drip between them, and its own colour lasts along the edges
    const street = step(9.5, at3.z), broad = at3.z.sub(9).max(0.1).toVar(), mid = abs(t.sub(broad.div(2))).toVar(), lane_ = select(broad.greaterThan(4.6), abs(mid.sub(broad.div(4))), mid).add(n1.sub(0.5).mul(0.35)).toVar(),
      wheeled = smoothstep(0.42, 0.05, abs(lane_.sub(0.76))), oiled = smoothstep(0.42, 0.0, lane_).mul(0.7), kept = smoothstep(1.25, 1.9, lane_).mul(smoothstep(0, 0.35, broad.div(2).sub(mid))),
      patchy = texture(noiseTexture(), vec2(s.div(23), t.div(2.7))).b.mul(0.7).add(0.6);
    const driven = max(wheeled, oiled).mul(patchy).mul(street).clamp(0, 1).toVar();
    walk.assign(mix(walk, vec3(dot(walk, vec3(0.2126, 0.7152, 0.0722))).mul(vec3(0.74, 0.70, 0.68)), driven.mul(0.5)));
    walk.mulAssign(mix(vec3(1), vec3(1.10, 0.98, 0.93), kept.mul(street)));
    // black where no broom reaches: along the walls, and in the seam behind the kerb
    const wallward = smoothstep(0, 1, tint.w.div(n1.mul(0.5).add(n3.mul(0.35)).add(0.1))), seam = oneMinus(smoothstep(0.004, max(float(0.013), fwidth(t).mul(1.5)), abs(t.sub(STONE + 0.006)))).mul(step(0, kb.w)).toVar();
    walk.mulAssign(mix(float(0.52), float(1), wallward).mul(oneMinus(seam.mul(0.6))).mul(mix(float(0.86), float(1), smoothstep(0, 0.35, t.sub(STONE).add(n1.sub(0.5).mul(0.3)).add(step(kb.w, -0.5))))));
    // kerbs and channels are cast of the same concrete, or cut from stone as fine
    const cast = S?.at('pave-concrete') ?? -1, C = { tint: fine.tint as N, slope: vec2(0) as N };
    if (S && cast >= 0) { const m = S.metres[cast], q = vec2(s, select(abs(part.sub(1)).lessThan(0.5), p.y, t)).div(m).toVar(), r = S.read(cast, q, dFdx(q), dFdy(q)); C.tint = mix(r.tint, vec3(1), step(abs(part.sub(1)), 0.5).mul(0.55)); C.slope = r.slope; } // (the face was cast against a board and not brushed)
    // kerb stones a metre long, some painted in bands and the paint worn at the edge
    const stone = slabs(vec2(s, float(0.5)), vec2(mix(float(0.95), float(2.4), is(0)), float(1)), float(0.004), float(0));
    // or one length of it all in one colour, and then `kerbB` is the stone
    const solid = step(ka.w, -0.5), bare = mix(ka.rgb, kb.rgb, solid);
    const banded = step(0.01, ka.w), second = step(0.5, fract(s.div(max(ka.w, 0.01).mul(2)))), coat = smoothstep(mix(float(0.30), float(0.27), solid), mix(float(0.52), float(0.36), solid), mix(n3.mul(0.5).add(n1.mul(0.5)), texture(noiseTexture(), flat.div(vec2(1.9, 0.5))).b.mul(0.75).add(n3.mul(0.25)), solid)).mul(max(banded, solid));
    const paint_ = mix(mix(ka.rgb.mul(1.35), kb.rgb, second), ka.rgb, solid);
    const faced = S && S.at('pave-brick') >= 0 ? step(ka.w, -1.5) : float(0), kerb = mix(bare.mul(stone.id.sub(0.5).mul(0.24).add(1)).mul(C.tint), paint_, coat.mul(0.85)).mul(oneMinus(stone.joint.mul(0.5))).mul(n1.sub(0.5).mul(0.14).add(0.98)).toVar();
    if (S && S.at('pave-brick') >= 0) { // a low wall is faced with bricks, under a coping
      const i = S.at('pave-brick'), q = flat.div(S.metres[i] * 0.66).toVar(), r = S.read(i, q, dFdx(q), dFdy(q));
      kerb.assign(mix(kerb, mix(ka.rgb.mul(r.tint), kb.rgb.mul(C.tint), step(1.5, part)), faced));
    }
    // in New York half of them are nosed with steel, browned a little, and rubbed bright by tyres
    const nosed = step(1.5, kb.w).mul(step(0.45, fract(kb.w.mul(7.7)))).mul(oneMinus(faced)).toVar(), nose = nosed.mul(max(step(part, 1.5), smoothstep(0.052, 0.048, t))).toVar(), rise_ = select(part.lessThan(1.5), p.y, t), rubbed = smoothstep(0.42, 0.75, texture(noiseTexture(), vec2(s.div(2.3), rise_.div(0.42))).b.mul(0.65).add(texture(noiseTexture(), vec2(s.div(0.9), rise_.div(0.29).add(0.4))).g.mul(0.35))).toVar();
    kerb.assign(mix(kerb, mix(mix(vec3(0.076, 0.076, 0.077), vec3(0.088, 0.080, 0.073), n1.mul(0.6)), vec3(0.128, 0.128, 0.129), rubbed.mul(0.45)), nose));
    // the steel comes in ten-foot lengths, and rusts where two of them meet and along its foot
    const plate_ = fract(s.div(3.05)).sub(0.5).abs().mul(-3.05).add(1.525), fine_ = max(fwidth(s), 1e-4), eaten = max(smoothstep(0.09, 0.0, plate_.add(n3.sub(0.5).mul(0.12))), smoothstep(0.62, 0.78, texture(noiseTexture(), vec2(s.div(2.1), rise_.div(0.8))).r).mul(0.7));
    kerb.assign(mix(kerb, vec3(0.098, 0.056, 0.034), eaten.mul(nose).mul(0.6)));
    kerb.mulAssign(oneMinus(smoothstep(max(float(0.0035), fine_), 0, plate_).mul(nose).mul(float(0.0035).div(max(fine_, 0.0035))).mul(0.8)));
    // the face takes the splashes, and is dark at its foot; nobody treads on the rest of it, and the lit road before it shines on it. How high up it a spot is: `t` runs from five centimetres under the ground to the top, however far that is
    const climb = vec2(dFdx(p.y), dFdy(p.y)).length().div(vec2(dFdx(t), dFdy(t)).length().max(1e-7)).toVar(), above = t.mul(climb).sub(0.05);
    // tyres scuff every kerb, in long black streaks half way up
    const scuff = smoothstep(0.60, 0.74, texture(noiseTexture(), vec2(s.div(2.7).add(0.2), above.div(0.5))).g).mul(step(abs(part.sub(1)), 0.5)).mul(oneMinus(faced));
    kerb.mulAssign(oneMinus(scuff.mul(0.24)));
    kerb.mulAssign(select(part.lessThan(1.5), mix(float(0.74), float(1.12), smoothstep(0, 0.07, above.add(n3.sub(0.5).mul(0.06)))), float(1)));
    // the channel: concrete by an American kerb, else the road's own tar under a line of silt
    const silt = smoothstep(-0.22, 0, t.add(n1.sub(0.5).mul(0.2)));
    const channel = mix(vec3(0.082, 0.082, 0.084).mul(rock.tint), vec3(0.24, 0.235, 0.22).mul(C.tint).mul(oneMinus(stone.joint.mul(0.5))), is(0)).mul(oneMinus(silt.mul(0.42))).mul(n2.sub(0.5).mul(0.14).add(1));
    const col = select(part.lessThan(0.5), channel, select(part.lessThan(2.5), kerb, walk)).toVar();
    const n = normalize(attribute('normal', 'vec3')).toVar(), rel = mix(fine.relief, rock.relief, tar).xy.mul(smoothstep(60, 6, dist)).mul(0.7);
    // which way the street runs here, and which way is over the pavement
    const px = dFdx(p), py = dFdy(p), sx = dFdx(G.x), sy = dFdy(G.x), tx = dFdx(G.y), ty = dFdy(G.y), hand = sign(sx.mul(ty).sub(sy.mul(tx)));
    const A = normalize(px.mul(ty).sub(py.mul(tx)).mul(hand).add(vec3(1e-7, 0, 0))), B = normalize(py.mul(sx).sub(px.mul(sy)).mul(hand).add(vec3(0, 0, 1e-7)));
    const dip = J.to.mul(vec2(step(J.near.x, J.near.y), step(J.near.y, J.near.x))).mul(smoothstep(0.016, 0.004, edge)).mul(is(0)).mul(0.42).toVar(); // the ruled joint is a groove
    const lean = A.mul(T.slope.x.mul(oneMinus(tooled.mul(0.6))).negate()).add(B.mul(T.slope.y.mul(oneMinus(tooled.mul(0.6))))).add(A.mul(dip.x)).add(B.mul(dip.y)).mul(smoothstep(40, 4, dist).mul(0.8).add(0.1)), foot = step(2.5, part).mul(T.on);
    pN.assign(normalize(n.add(mix(vec3(rel.x, 0, rel.y).mul(oneMinus(nose.mul(0.8))), lean, foot))));
    pR.assign(select(part.lessThan(0.5), float(0.9), select(part.greaterThan(2.5), T.on ? T.rough.sub(driven.mul(0.12)).add(J.joint.mul(is(0)).mul(0.08)).sub(gum.much.mul(0.18)).sub(spilt.mul(0.07)).sub(n2.sub(0.35).max(0).mul(feet).mul(0.22)).clamp(0.3, 0.97) : float(0.86).sub(is(6).mul(0.22)).sub(is(2).mul(0.06)), mix(float(0.82), mix(float(0.7), float(0.42), rubbed), nose))));
    // (the turf along a kerb ends like turf, blade by blade, not along a ruler)
    Discard(is(SOD).greaterThan(0.5).and(tint.w.sub(9).div(0.9).greaterThan(smoothstep(0.3, 0.7, texture(noiseTexture(), p.xz.div(0.9)).g.mul(0.5).add(texture(noiseTexture(), p.xz.div(0.21)).r.mul(0.5))).mul(0.85).add(0.12))));
    Discard(part.lessThan(0.5).and(kind.greaterThan(0.5)).and(float(T.on).greaterThan(0.5))); // only beside poured kerbs is the channel poured too; elsewhere the tar runs up to the stone
    pE.assign(glints(p, pN, oneMinus(pR).mul(1.4)).add(sheen(p, pN, mix(float(0.3), float(0.55), smoothstep(0.55, 0.95, pR)))));
    // (light tips and dark gaps between the blades, as the lawn beside it has: evenly green it was a strip of felt)
    const blades = texture(noiseTexture(), p.xz.div(vec2(0.13, 0.17))).r.mul(0.6).add(texture(noiseTexture(), p.zx.div(0.37)).g.mul(0.4)).sub(0.5).mul(smoothstep(22, 5, dist).mul(1.5).add(0.5));
    col.mulAssign(mix(float(1), blades.mul(1.3).add(1).clamp(0.45, 1.6), is(SOD)));
    pC.assign(col);
    return vec4(col, 1);
  })();
  mat.normalNode = transformNormalToView(pN);
  mat.userData.faced = true;
  mat.roughnessNode = pR;
  mat.setupLightingModel = () => trodden(pR) as never;
  mat.emissiveNode = pC.mul(lampLight(positionWorld).add(thrownLight(positionWorld, normalize(attribute('normal', 'vec3')), float(0)))).add(pE);
  mat.side = THREE.DoubleSide;
  mat.shadowSide = THREE.FrontSide;
  return mat;
}

/** Studs, or bars to follow, let into the pavement for those who find their way with their feet. */
function matMaterial(): THREE.Material {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0, side: THREE.DoubleSide }), pN = property('vec3', 'mtN'), pC = property('vec3', 'mtC');
  mat.userData.snow = 'paved';
  mat.positionNode = clear(0.002);
  mat.colorNode = Fn(() => {
    const at = attribute('at', 'vec4').toVar(), tint = attribute('tint', 'vec4').toVar(), p = positionWorld, inn = normalize(attribute('normal', 'vec3')).toVar(), bars = step(1, tint.w), w = max(fwidth(at.x), fwidth(at.y)).toVar(), near = smoothstep(0.03, 0.006, w).toVar();
    // truncated domes 60 mm apart, 23 mm broad and flat on top; or four bars along
    const c = fract(at.xy.div(0.06)).sub(0.5).mul(0.06), b = fract(at.y.div(0.075)).sub(0.5).mul(0.075), r = mix(length(c), abs(b), bars).toVar(), wide = mix(float(0.0125), float(0.017), bars);
    const top = smoothstep(wide.add(w.mul(0.5)), wide.sub(0.005).sub(w.mul(0.5)), r).toVar(), flank = top.mul(oneMinus(top)).mul(4).mul(near).toVar(), away = mix(c.div(r.max(1e-4)), vec2(0, sign(b)), bars);
    const across = vec3(inn.z.negate(), 0, inn.x);
    pN.assign(normalize(vec3(0, 1, 0).add(across.mul(away.x).add(inn.mul(away.y)).mul(flank.mul(0.9)))));
    const n = texture(noiseTexture(), p.xz.div(1.3)), f = texture(noiseTexture(), p.xz.div(0.21)), rim = smoothstep(0, 0.006, min(min(at.x, at.z.sub(at.x)), min(at.y, at.w.sub(at.y))));
    const tread = n.b.sub(0.5).mul(0.35).add(f.b.sub(0.5).mul(0.25));
    pC.assign(mix(tint.rgb, vec3(0.16, 0.15, 0.13), tread.add(0.30).clamp(0, 0.7)).mul(mix(float(0.86), top.mul(0.22).add(0.86), near)).mul(rim.mul(0.5).add(0.5)).mul(flank.mul(-0.2).add(1)));
    return vec4(pC, 1);
  })();
  mat.normalNode = transformNormalToView(pN);
  mat.userData.faced = true;
  mat.roughnessNode = float(0.8);
  mat.setupLightingModel = () => trodden(float(0.8)) as never;
  mat.emissiveNode = pC.mul(lampLight(positionWorld).add(thrownLight(positionWorld, vec3(0, 1, 0), float(0))));
  return mat;
}
