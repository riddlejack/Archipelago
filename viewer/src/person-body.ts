// Adapted from slop-newyork (https://github.com/mrdoob/slop-newyork), MIT License, Copyright (c) 2026 Mr.doob
// What people are made of: every part is a grid of points worked out by a function. Hair is in
// person-hair.ts, clothes in person-cloth.ts, cloth over the head in person-veil.ts, hats, shoes and bags in person-gear.ts; heads, hands and bare feet are modelled (person-kit.ts). The shapes a world needs go into one texture and one
// draw can hold a whole crowd; the rest are made when somebody turns up in them. Simpler levels are the same points with most left out.
import * as THREE from 'three/webgpu';
import { ARM_OUT, BONE, FORE, HIP_X, UPPER, shoulder } from './person-rig';
import { ARM_SPREAD, Part, SETS, Set, every, grid, grids, lerp, mesh, one, smooth, wristSkin, type At, type Point } from './person-form';
import { HAIR_NAMES, doneCombing } from './person-hair';
import { HEAD_TEXELS, type Kit } from './person-kit';
import { BOTTOM_NAMES, DRAPE_NAMES, TOP_NAMES, doneHanging, isLaid, LEG_ROWS } from './person-cloth';
import { doneVeiling } from './person-veil';
import { HAT_NAMES, PROPS, SHOES, SHOE_KINDS } from './person-gear';

export { Part, Set } from './person-form';
export { HAIRS, HAIR_NAMES } from './person-hair';

const { sin, cos, abs, max, min, floor } = Math;

// --------------------------------------------- hands

/** Hanging, round a phone, closed on something, laid flat on something, and pointing. */
export const HANDS = ['easy', 'phone', 'fist', 'flat', 'point'] as const;

/** From the hand's own directions (down the fingers, toward the thumb, out of the back) to the modelled pose. */
function handPoint(woman: boolean, d: number, f: number, s: number, o: THREE.Vector3): void {
  const [sx, sy, sz] = shoulder(woman), k = woman ? 0.90 : 1, n = cos(ARM_OUT), t = sin(ARM_OUT), D = UPPER + FORE + d * k;
  o.set(sx + t * D + n * s * k, sy - n * D + t * s * k, sz + f * k);
}
/** For what is modelled here and not in people.bin. */
const handAt = (fn: (pose: number, woman: boolean, c: number, r: number, o: Point) => boolean): At => (m, heavy, c, r, side, o) => {
  o.ao = 1; o.u = 0; o.v = 0; o.crease = 0;
  if (!fn(m % HANDS.length, m >= HANDS.length, c, r, o)) return false;
  o.p.x += heavy * ARM_SPREAD;
  o.s = one(side > 0 ? BONE.HAND_L : BONE.HAND_R);
  return true;
};
grid(Part.PHONE, Set.HAND_L, 8, 5, handAt((pose, w, c, r, o) => {
  if (pose !== 1) return false;
  // a slab lying along the fingers
  const X0 = [-1, -0.8, 0.8, 1, 1, 0.8, -0.8, -1, -1][c], S0 = [-1, -1, -1, -1, 1, 1, 1, 1, -1][c], t = [0, 0, 0.03, 0.97, 1, 1][r], in_ = r === 0 || r === 5 ? 0 : r === 1 || r === 4 ? 0.93 : 1;
  handPoint(w, 0.036 + 0.148 * t, 0.004 + X0 * 0.036 * in_, -0.036 + S0 * 0.0042 * in_, o.p);
  o.u = X0; o.v = t; o.ao = S0 > 0 ? 0.6 : 1;
  return true;
}), undefined, undefined, { mirror: true, setR: Set.HAND_R });

/** The hands and feet of people.bin, once it is here. */
let kitted = false;
function addKit(kit: Kit): void {
  if (kitted) return;
  kitted = true;
  const n = cos(ARM_OUT), t = sin(ARM_OUT);
  // u across the hand or finger, v how far from its end, crease how near a knuckle; x is how far down the hand, how much it is the back of it, and where across
  const hand: At = (m, _w, i, _r, side, o) => {
    const H = kit.hands[m % HANDS.length], d = H.at[i * 3], [fd, ff, fs] = H.facing.subarray(i * 3);
    const in_ = lerp(0.84, 1, smooth(-0.012, 0.022, d)); // the wrist keeps inside a cuff
    handPoint(m >= HANDS.length, d, H.at[i * 3 + 1] * in_, H.at[i * 3 + 2] * in_, o.p);
    o.n = nn.set(t * fd + n * fs, t * fs - n * fd, ff).clone();
    o.ao = H.sky[i]; o.u = H.uv[i * 4]; o.v = H.uv[i * 4 + 1]; o.crease = H.uv[i * 4 + 2];
    o.x.set(d, fs, H.uv[i * 4 + 3]);
    o.s = wristSkin(UPPER + FORE + d, side);
    return true;
  };
  mesh(Part.HAND, Set.HAND_L, kit.hands[0].n, hand, kit.handNear, { mid: kit.handMid, second: kit.handSecond, mirror: true, setR: Set.HAND_R });
  // a bare foot, on whatever sole there is under it
  mesh(Part.SHOE, Set.SHOE, kit.foot.n, (m, _w, i, _r, side, o) => {
    const K = SHOE_KINDS[SHOES[m % SHOES.length]], k = m >= SHOES.length ? 0.90 : 1, F = kit.foot, B = side > 0 ? BONE.FOOT_L : BONE.FOOT_R, z = F.at[i * 3 + 2] * k;
    if (!K.foot) return false;
    // the ball and heel of it are flat on the ground, and the toes with them once the foot rolls
    o.p.set(HIP_X + F.at[i * 3] * k, F.at[i * 3 + 1] * lerp(1, k, 0.5) + (K.lift ? 0.012 : 0), z);
    o.n = nn.fromArray(F.facing, i * 3).clone();
    o.ao = F.sky[i]; o.u = F.at[i * 3]; o.v = F.at[i * 3 + 1]; o.crease = 1;
    o.x.set(F.uv[i * 2], F.uv[i * 2 + 1], F.at[i * 3 + 2]);
    o.s = { a: B, b: B + 1, c: B, wb: smooth(0.075, 0.155, z), wc: 0 };
    return true;
  }, kit.footNear, { second: kit.footSecond, mirror: true });
}

// ------------------------------------------------------------------------------------------------ into a texture

const both = (l: readonly string[]): string[] => [...l, ...l.map((n) => `${n} w`)];
/** The names of everything there is to choose from, by what is chosen. Shoes and hands come for a man and then for a woman or child. */
export const NAMES: Record<Set, readonly string[]> = {
  [Set.TOP]: TOP_NAMES, [Set.HEAD]: ['head'], [Set.HAIR]: HAIR_NAMES, [Set.HAT]: HAT_NAMES, [Set.SHOE]: both(SHOES), [Set.PROP]: PROPS,
  [Set.HAND_L]: both(HANDS), [Set.HAND_R]: both(HANDS), [Set.BOTTOM]: BOTTOM_NAMES, [Set.DRAPE]: DRAPE_NAMES,
};
/** Room kept for shapes that nobody was expected to need. */
const SPARE: Partial<Record<Set, number>> = { [Set.TOP]: 10, [Set.BOTTOM]: 6, [Set.DRAPE]: 3, [Set.HAIR]: 4, [Set.HAT]: 5, [Set.SHOE]: 5, [Set.PROP]: 2 };
export const TEX_W = 2048;
/** Texels a point takes in the shape texture. */
export const TEXELS = 4;

/** All shapes that are in use, in one texture: made at the start for what `wanted` lists, and later one by one. */
/** Parts that a heavy body does not change (in its place stands `x` of the point), and those it only holds a little further out. */
const SAME = new globalThis.Set<number>([Part.HEAD, Part.EYE, Part.HAIR, Part.HAT, Part.SHOE, Part.HAND]), HELD = new globalThis.Set<number>([Part.PHONE]);

/** `?people=full`: as they were before there was a light shape: the nearest 36 whole to 18 m, the next 84 with every other row and column. */
export const PEOPLE_FULL = new URLSearchParams(globalThis.location?.search ?? '').get('people') === 'full';

/** What the light shape keeps of a grid. Where two of them meet, both must keep the same rows, or there is a slit between them. */
function lighter({ part, cols, rows }: { part: Part; cols: number; rows: number }): { cols: number[]; rows: number[] } {
  const some = (whole: number, end: number): number[] => every(1, rows).filter((r) => r <= whole || r > rows - end || (r - whole) % 2 === 0);
  // whole round the arm hole and at the hem; hair and straps, which would sink into what is under them, everywhere
  if (part === Part.TOP) return { cols: every(1, cols), rows: some(10, 3) };
  if (part === Part.SLEEVE) return { cols: every(1, cols), rows: some(6, 3) };
  if (part === Part.COLLAR || part === Part.HAIR || part === Part.STRAP) return { cols: every(1, cols), rows: every(1, rows) };
  // (the hem, and the row behind it that is turned in)
  if (part === Part.DRAPE && rows > 40 || part === Part.SKIRT && cols > 60) return { cols: every(2, cols), rows: [...every(2, rows).slice(0, -1), rows - 1, rows] };
  // the inner side of a leg begins five rows below the outer
  if (part === Part.PANTS && rows === LEG_ROWS) return { cols: every(2, cols), rows: [0, 2, 4, ...every(2, rows - 5).map((r) => r + 5)] };
  return { cols: every(2, cols), rows: every(2, rows) };
}

/** THE MIDDLE SHAPE FROM AFAR. At fifty metres somebody is thirty pixels high in the picture that is drawn, and the middle shape has 1,200 triangles there, more than the pixels they
 *  cover, each worked out and painted at least once. This one has every other column of it, so that a body has six sides and an arm four, fewer rows along the limbs, and the far shape's
 *  shoes; head, hands and bags are the middle one's. 650 triangles are left of what somebody has on. */
function afar(g: { part: Part; rows: number; mid?: { cols: number[]; rows: number[] }; far?: { cols: number[]; rows: number[] } }): { cols: number[]; rows: number[] } | undefined {
  const { part, mid } = g, some = (l: number[]): number[] => l.filter((_, i) => i % 2 === 0 || i === l.length - 1);
  if (part === Part.SHOE || !mid) return g.far;
  if (part === Part.BAG || part === Part.STRAP || part === Part.PHONE) return mid;
  // the inner side of a leg begins five rows below the outer
  if (part === Part.PANTS) return g.rows === LEG_ROWS ? { cols: [0, 5, 9, 14], rows: [2, 5, 7, 13, 20, 26] } : { cols: mid.cols, rows: [0, 2, 8, 15, 21] };
  return { cols: some(mid.cols), rows: part === Part.SLEEVE ? some(mid.rows) : mid.rows };
}

/** SHAPES MADE BEFORE ANYBODY IS THERE. Working out what people have on takes a second of a crowded street's opening, and while a draft is made the page has
 *  nothing to do. A shape hangs on nothing but its grid and its number, so those a crowd there is likely to wear are worked out then (`stock`) and only
 *  copied when somebody puts them on. `out`: what `make` found of its faces, or null where the grid has nothing of that shape. */
const larder = new Map<number, { d: Float32Array; own: Uint8Array; out: boolean | null }>();
const shelfOf = (gi: number, m: number): number => gi * 65536 + m;
/** Make these, by set and those needed most first; it can be put down at every `yield`. */
export function* stock(kit: Kit, wanted: Partial<Record<Set, readonly number[]>>): Generator<void, void> {
  addKit(kit);
  const robed = [Set.DRAPE, Set.BOTTOM].some((s) => (wanted[s] ?? []).some((m) => isLaid(s, m))), lists = Object.entries(wanted).map(([s, l]) => [Number(s) as Set, l!] as const);
  for (let i = 0, on = true; on; i++) { on = false; for (const [s, l] of lists) if (i < l.length) {
    on = true;
    for (const [gi, g] of grids.entries()) if (g.set === s && (robed || !g.apart) && !larder.has(shelfOf(gi, l[i]))) {
      const d = new Float32Array((g.cols + 1) * (g.rows + 1) * TEXELS * 4);
      larder.set(shelfOf(gi, l[i]), { d, ...Shapes.shape(g, l[i], d, 0) });
      yield;
    }
  } }
  doneHanging(); doneCombing(); doneVeiling();
}

export class Shapes {
  readonly texture: THREE.DataTexture;
  /** near, middle, far. Attribute `at`: first texel of the point, texels from one shape to the next, which set, which part. */
  readonly levels: THREE.BufferGeometry[];
  /** Between near and middle, from 6 m on, where a head is fifty pixels or fewer: a third of the near one's triangles, on its own points. Heads, hands and feet have lists of their
   *  own (tools/people_second.py), tops and sleeves are whole round the arm hole, locks of hair have fewer bends, and there are no bristles or lashes. */
  readonly close: THREE.BufferGeometry;
  /** Between middle and far. */
  readonly afar: THREE.BufferGeometry;
  /** Whether anybody here may wear a robe that is laid on them as cloth; and those robes for the near and for the next ones, on many more points than anything else, for only those who wear them. */
  readonly robed: boolean;
  readonly robes: THREE.BufferGeometry[];
  private readonly data: Float32Array;
  private readonly count: number[] = new Array(SETS).fill(0);
  private readonly first: number[];
  private readonly base: number[] = [];
  private readonly room: number[] = [];
  /** how much of the farthest shape comes before its umbrellas */
  dry = 0;
  private readonly slots: Map<number, number>[] = Array.from({ length: SETS }, () => new Map());
  private readonly flips: (boolean | undefined)[] = [];

  /** Shapes that are likely to be needed and are not made yet; and whether one has been made that the texture on the card has not got. */
  private readonly queue: [Set, number][] = [];
  private stale = false;
  /** What will be in the texture once everybody has changed: which shape goes where, and those still to be made. Until `turn` the card keeps what it has. */
  private next: { slots: Map<number, number>[]; jobs: [Set, number, number][] } | null = null;
  /** shapes that are still worn but whose numbers have been written over */
  private readonly lost = new globalThis.Set<string>();

  /** `wanted` holds, by set, the numbers of the names in NAMES, those needed most first: they are made as long as `ms` lasts, and the rest
   *  a few at a time by `more`, or when somebody needs them. A set it leaves out is made whole. `most` says how many of
   *  each there must be room for in any weather. */
  constructor(private readonly kit: Kit, wanted: Partial<Record<Set, Iterable<number>>> = {}, most: Partial<Record<Set, number>> = {}, ms = 70) {
    addKit(kit);
    this.robed = [Set.DRAPE, Set.BOTTOM].some((s) => [...wanted[s] ?? []].some((m) => isLaid(s, m)));
    this.first = grids.map((g) => { const v = this.count[g.set]; if (this.robed || !g.apart) this.count[g.set] += (g.cols + 1) * (g.rows + 1); return v; });
    const lists: number[][] = [];
    let total = 0;
    for (let s = 0; s < SETS; s++) {
      const all = NAMES[s as Set].length, w = wanted[s as Set];
      lists[s] = w ? [...new globalThis.Set(w)] : Array.from({ length: all }, (_, i) => i);
      this.room[s] = min(all, max(lists[s].length, most[s as Set] ?? 0) + (SPARE[s as Set] ?? 0));
      this.base[s] = total;
      total += this.count[s] * this.room[s] * TEXELS;
    }
    this.data = new Float32Array(TEX_W * Math.ceil(total / TEX_W) * 4);
    this.texture = new THREE.DataTexture(this.data, TEX_W, this.data.length / TEX_W / 4, THREE.RGBAFormat, THREE.FloatType);
    const t0 = performance.now();
    lists.forEach((l, s) => { if (!wanted[s as Set]) l.forEach((m) => this.slot(s, m)); });
    for (let i = 0, on = true; on; i++) { on = false; lists.forEach((l, s) => { if (wanted[s as Set] && i < l.length) { on = true; if (i < 1 || performance.now() - t0 < ms) this.slot(s, l[i]); else this.queue.push([s, l[i]]); } }); }
    grids.forEach((_, gi) => { for (let m = 0; this.flips[gi] === undefined && m < NAMES[grids[gi].set].length; m++) this.make(gi, m, -1); });
    this.texture.needsUpdate = true;
    this.levels = [0, 1, 2].map((l) => this.level(l));
    this.close = this.level(0, PEOPLE_FULL ? 1 : 2);
    this.afar = this.level(1, 0, false, true);
    this.robes = this.robed ? [this.level(0, 0, true), this.level(0, 2, true)] : [];
    this.stale = false;
    doneHanging(); doneCombing(); doneVeiling();
  }

  /** Whether every shape that was asked for is made. */
  get whole(): boolean { return !this.next && !this.queue.length; }
  /** Makes what is still likely to be needed, for about `ms`. The texture goes to the card once, at the end. */
  more(ms = 3): void {
    if (this.next || !this.queue.length) { larder.clear(); return; }
    for (const t0 = performance.now(); this.queue.length && performance.now() - t0 < ms; ) { const [s, m] = this.queue.shift()!; if (!this.slots[s].has(m) && this.slots[s].size < this.room[s]) this.put(s, m); }
    if (!this.queue.length) { larder.clear(); if (this.stale) this.texture.needsUpdate = true; this.stale = false; doneHanging(); doneCombing(); doneVeiling(); }
  }

  /** Where in the texture a shape is, made now if it has not been. When there is no room left the nearest thing that is there does. */
  slot(set: Set, model: number): number {
    const l = this.slots[set], at = l.get(model);
    if (at !== undefined) { if (this.stale) { this.texture.needsUpdate = true; this.stale = false; } return at; }
    if (this.next || l.size >= this.room[set]) { let best = 0, d = 1e9; for (const [m, k] of l) if (abs(m - model) < d) { d = abs(m - model); best = k; } return best; }
    const k = this.put(set, model);
    this.texture.needsUpdate = true;
    this.stale = false;
    return k;
  }

  private put(set: Set, model: number): number {
    const l = this.slots[set], taken = new globalThis.Set(l.values());
    let k = 0;
    while (taken.has(k)) k++;
    l.set(model, k);
    this.clear(set, k);
    grids.forEach((g, gi) => { if (g.set === set) this.make(gi, model, k); });
    this.stale = true;
    return k;
  }

  /** Everybody is to put on other clothes: these, by set and those of most people first. What they have in common with the old ones stays where it is, and the
   *  rest takes the place of what nobody will wear. `ahead` makes the new shapes, a few at a time and out of sight; `turn` shows them, all at once. */
  change(wanted: Partial<Record<Set, number[]>>): void {
    if (this.stale) { this.texture.needsUpdate = true; this.stale = false; }
    this.queue.length = 0;
    const jobs: [Set, number, number][] = [], slots = this.slots.map((had, s) => {
      const list = wanted[s as Set];
      if (!list) return had;
      // a set always keeps its nought: the shaders know it as nothing at all
      const some = list.slice(0, this.room[s]), stay = new Map([...had].filter(([m, k]) => k === 0 && NAMES[s as Set][0] === 'none' || (some.includes(m) && !this.lost.has(`${s}:${m}`)))), taken = new globalThis.Set(stay.values());
      let k = 0;
      for (const m of some) {
        if (stay.has(m)) continue;
        while (taken.has(k)) k++;
        if (k >= this.room[s]) break;
        taken.add(k); stay.set(m, k); jobs.push([s as Set, m, k]);
      }
      return stay;
    });
    this.next = { slots, jobs };
  }
  /** Works on the shapes to come for about `ms`; true once all are there. */
  ahead(ms: number): boolean {
    const jobs = this.next?.jobs;
    if (!jobs) return true;
    for (const t0 = performance.now(); jobs.length && performance.now() - t0 < ms; ) { const [s, m, k] = jobs.shift()!; for (const [old, at] of this.slots[s]) if (at === k) this.lost.add(`${s}:${old}`); this.clear(s, k); grids.forEach((g, gi) => { if (g.set === s) this.make(gi, m, k); }); }
    return !jobs.length;
  }
  /** From here on the new ones are what there is. */
  turn(): void {
    if (!this.next) return;
    this.next.slots.forEach((l, s) => { this.slots[s] = l; });
    this.next = null;
    this.lost.clear();
    this.texture.needsUpdate = true;
    doneHanging(); doneCombing(); doneVeiling();
  }

  /** A shape has fewer parts than another: whatever was here before must not show through. */
  private clear(set: Set, slot: number): void { const n = this.count[set] * TEXELS * 4, at = this.base[set] * 4 + slot * n; this.data.fill(0, at, at + n); }

  /** Works out one shape of one grid. Which way round its faces go is found from the shape itself: its normals should leave its middle. */
  private make(gi: number, m: number, slot: number): void {
    const g = grids[gi], D = this.data, at = slot < 0 ? -1 : (this.base[g.set] + (slot * this.count[g.set] + this.first[gi]) * TEXELS) * 4;
    if (g.apart && !this.robed) return;
    const had = larder.get(shelfOf(gi, m));
    // (cloth that is laid on the other way than the first of its kind has to be worked out again)
    if (had && at >= 0 && (g.part !== Part.DRAPE || had.out === null || this.flips[gi] === undefined || this.flips[gi] === had.out)) {
      D.set(had.d, at);
      larder.delete(shelfOf(gi, m));
      if (had.out === null) return;
      this.flips[gi] ??= had.out;
      if (this.flips[gi] !== had.out) had.own.forEach((own, i) => { if (!own) for (let q = 4; q < 7; q++) D[at + i * TEXELS * 4 + q] *= -1; });
      return;
    }
    const { out } = Shapes.shape(g, m, D, at, this.flips[gi]);
    if (out !== null) this.flips[gi] ??= out;
  }

  /** The shape itself, into `D` from `at` on (below nought: nowhere): whether its faces point inward, or null where there is nothing of it, and which of
   *  its points say themselves which way they face. `as`: which way the first of its kind faced, if there was one. */
  static shape(g: (typeof grids)[number], m: number, D: Float32Array, at: number, as?: boolean): { out: boolean | null; own: Uint8Array } {
    const nc = g.cols + 1, nr = g.rows + 1, P = new Float32Array(nc * nr * 3), N = new Float32Array(nc * nr * 3), own = new Uint8Array(nc * nr), closed = g.part !== Part.PANTS;
    let turned = false;
    for (let pass = 0; pass < 2; pass++) {
      for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
        const i = r * nc + c, k = at + i * TEXELS * 4, cc = turned ? nc - 1 - c : c;
        o.n = null; o.loose = 0; o.fold = 0; o.deep = 0; o.x.set(0, 0, 0);
        if (!g.at(m, 0, cc, r, g.side, o)) return { out: null, own }; // left at nought: every triangle folds up to nothing
        P[i * 3] = o.p.x * g.side; P[i * 3 + 1] = o.p.y; P[i * 3 + 2] = o.p.z;
        own[i] = 0;
        if (o.n) { own[i] = 1; const n = o.n as THREE.Vector3; N[i * 3] = n.x * g.side; N[i * 3 + 1] = n.y; N[i * 3 + 2] = n.z; }
        if (at < 0) continue;
        D[k] = P[i * 3]; D[k + 1] = P[i * 3 + 1]; D[k + 2] = P[i * 3 + 2]; D[k + 3] = o.ao;
        D[k + 7] = o.s.a + o.s.b * 32 + o.s.c * 1024 + 32768 * (o.fold + 16 * min(Math.round(o.deep * 8), 15));
        D[k + 11] = o.s.wb;
        D[k + 12] = min(o.s.wc, 0.998) + floor(max(o.loose, 0) * 1000); D[k + 13] = o.u; D[k + 14] = o.v; D[k + 15] = o.crease;
        if (SAME.has(g.part)) { D[k + 8] = o.x.x * (g.part === Part.HAIR ? g.side : 1); D[k + 9] = o.x.y; D[k + 10] = o.x.z; continue; }
        if (HELD.has(g.part)) { D[k + 8] = ARM_SPREAD * g.side; continue; }
        g.at(m, 1, cc, r, g.side, o);
        D[k + 8] = o.p.x * g.side - P[i * 3]; D[k + 9] = o.p.y - P[i * 3 + 1]; D[k + 10] = o.p.z - P[i * 3 + 2];
      }
      Shapes.normals(g, m, P, N, own, closed);
      const f = Shapes.outward(g, P, N, own);
      as ??= f;
      // cloth that is laid on may run the other way: then its columns are taken from the other end
      if (g.part !== Part.DRAPE || f === as || turned) break;
      turned = true;
    }
    if (at < 0) return { out: as!, own };
    const f = as ? -1 : 1;
    for (let i = 0; i < nc * nr; i++) for (let q = 0; q < 3; q++) D[at + i * TEXELS * 4 + 4 + q] = N[i * 3 + q] * (own[i] ? 1 : f);
    return { out: as!, own };
  }

  private static normals(g: (typeof grids)[number], m: number, P: Float32Array, N: Float32Array, own: Uint8Array, closed: boolean): void {
    if (g.mesh) return;
    const nc = g.cols + 1, nr = g.rows + 1, pt = (c: number, r: number, out: THREE.Vector3) => out.fromArray(P, (r * nc + c) * 3), past = (c: number, r: number, out: THREE.Vector3) => { g.at(m, 0, c, r, g.side, o); return out.set(o.p.x * g.side, o.p.y, o.p.z); };
    for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
      if (own[r * nc + c]) continue;
      const c0 = c > 0 ? c - 1 : closed ? nc - 2 : 0, c1 = c < nc - 1 ? c + 1 : closed ? 1 : nc - 1, r0 = max(r - 1, 0), r1 = min(r + 1, nr - 1);
      if (!closed && (c === 0 || c === nc - 1)) past(c ? c : 1, r, e1).sub(past(c ? c - 1 : -1, r, nn)), c && e1.add(past(nc, r, e2)).sub(pt(c, r, nn));
      else pt(c1, r, e1).sub(pt(c0, r, nn));
      pt(c, r1, e2).sub(pt(c, r0, nn));
      if (e1.lengthSq() < 1e-10) { const q = r === 0 ? 1 : r === nr - 1 ? nr - 2 : r; pt(c1, q, e1).sub(pt(c0, q, nn)); }
      nn.crossVectors(e2, e1);
      if (nn.lengthSq() < 1e-14) nn.set(0, r === 0 ? 1 : -1, 0); else nn.normalize();
      nn.toArray(N, (r * nc + c) * 3);
    }
    // the points of a ring that has shrunk to nothing share one normal
    for (const r of [0, nr - 1]) {
      let spread = 0;
      for (let c = 1; c < nc; c++) spread = max(spread, pt(c, r, e1).distanceTo(pt(0, r, e2)));
      if (spread > 0.006 || !closed) continue;
      nn.set(0, 0, 0);
      const q = r ? nr - 2 : 1;
      for (let c = 0; c < nc - 1; c++) nn.add(e1.fromArray(N, (q * nc + c) * 3));
      if (nn.lengthSq() > 1e-6) { nn.normalize(); for (let c = 0; c < nc; c++) nn.toArray(N, (r * nc + c) * 3); }
    }
  }

  /** Whether the normals just found point inward. */
  private static outward(g: (typeof grids)[number], P: Float32Array, N: Float32Array, own: Uint8Array): boolean {
    const nc = g.cols + 1, nr = g.rows + 1, pt = (c: number, r: number, out: THREE.Vector3) => out.fromArray(P, (r * nc + c) * 3);
    let volume = 0;
    if (g.mesh) return false;
    // Collars are all worked round the same way, up outside and down by the neck. A thin one has as much inside as out and gives the wrong answer; where such a one came first,
    // every other collar and hood in the place was drawn inside out.
    if (g.part === Part.COLLAR) return true;
    if (g.part === Part.STRAP) for (let r = 4; r < nr - 4; r++) { pt(0, r, e1).add(pt(1, r, nn)).sub(pt(2, r, nn)).sub(pt(3, r, nn)); for (const c of [0, 1]) volume += e1.dot(nn.fromArray(N, (r * nc + c) * 3)) * 100; }
    else if (own[nc * (nr >> 1) + 1] && (g.part === Part.DRAPE || g.apart)) {
      // a sheet says itself which way it faces: see whether its columns and rows agree
      for (let r = 1; r < nr - 1; r++) for (let c = 1; c < nc - 1; c++) { const k = (r * nc + c) * 3; pt(c + 1, r, e1).sub(pt(c - 1, r, nn)); pt(c, r + 1, e2).sub(pt(c, r - 1, nn)); volume += e2.cross(e1).dot(nn.fromArray(N, k)); }
    } else {
      e2.set(0, 0, 0);
      for (let i = 0; i < nc * nr; i++) e2.add(e1.fromArray(P, i * 3));
      e2.divideScalar(nc * nr);
      for (let r = 0; r < nr; r++) {
        let cx = e2.x, cy = e2.y, cz = e2.z;
        const ringed = g.part !== Part.PHONE && g.part !== Part.BAG;
        if (ringed && g.part !== Part.PANTS) {
          cx = cy = cz = 0;
          for (let q = 0; q < nc - 1; q++) { pt(q, r, nn); cx += nn.x; cy += nn.y; cz += nn.z; }
          cx /= nc - 1; cy /= nc - 1; cz /= nc - 1;
        }
        for (let c = 0; c < nc; c++) {
          pt(c, r, e1);
          if (g.part === Part.PANTS) { cx = g.side * HIP_X * (e1.y > 0.832 ? 0.4 : 1); cz = 0; cy = e1.y; }
          if (own[r * nc + c]) continue;
          e1.set(e1.x - cx, e1.y - cy, e1.z - cz);
          volume += e1.dot(nn.fromArray(N, (r * nc + c) * 3)) * 100;
        }
      }
    }
    return volume < 0;
  }

  private level(level: number, sparse: 0 | 1 | 2 = 0, apart = false, thin = false): THREE.BufferGeometry {
    const at: number[] = [], index: number[] = [], last: number[] = [];
    // heads are not among the shapes but have a texture of their own (person-kit.ts): `at` says where in it, and whether skin, eye, lash, glasses or beard
    const { index: heads, eye, lash, glass, bristle, half } = this.kit, used = new Map<number, number>();
    if (!apart) for (const i of heads[sparse > 1 ? 3 : level]) { if (sparse && i % half >= bristle) continue; let v = used.get(i); if (v === undefined) { used.set(i, (v = used.size)); const k = i % half; at.push(i * HEAD_TEXELS, k < eye ? 0 : k < lash ? 1 : k < glass ? 2 : k < bristle ? 3 : 4, Set.HEAD, k < eye ? Part.HEAD : Part.EYE); } index.push(v); }
    grids.forEach((g, gi) => {
      if (g.apart ? !this.robed : apart) return;
      if (g.mesh) {
        const l = sparse > 1 ? g.mesh[2] ?? g.mesh[0] : level < 2 ? g.mesh[level] : undefined;
        if (!l) return;
        const v0 = at.length / 4, own = new Map<number, number>(), id = (i: number): number => { let v = own.get(i); if (v === undefined) { own.set(i, (v = v0 + own.size)); at.push(this.base[g.set] + (this.first[gi] + i) * TEXELS, this.count[g.set] * TEXELS, g.set, g.part); } return v; };
        for (let i = 0; i < l.length; i += 3) { const a = id(l[i]), b = id(l[i + 1]), c = id(l[i + 2]); if (g.side < 0) index.push(a, c, b); else index.push(a, b, c); }
        return;
      }
      const step = sparse && g.part !== Part.TOP && g.part !== Part.SLEEVE && g.part !== Part.COLLAR ? 2 : 1;
      const L = thin ? afar(g) : level === 1 ? g.mid : level === 2 ? g.far : !g.near && !apart ? undefined : sparse > 1 ? lighter(g) : { cols: every(step, g.cols), rows: every(step, g.rows) };
      if (!L) return;
      const v0 = at.length / 4, nc = L.cols.length;
      for (const r of L.rows) for (const c of L.cols) at.push(this.base[g.set] + (this.first[gi] + r * (g.cols + 1) + c) * TEXELS, this.count[g.set] * TEXELS, g.set, g.part);
      for (let r = 0; r < L.rows.length - 1; r++) for (let c = 0; c < nc - 1; c++) {
        const a = v0 + r * nc + c, b = a + 1, d = a + nc, e = d + 1;
        // rows go down and columns to the left of the one who wears them
        const to = level === 2 && g.part === Part.BAG ? last : index;
        if (this.flips[gi]) to.push(a, b, d, b, e, d); else to.push(a, d, b, b, d, e);
      }
    });
    // umbrellas of those far off come last, so that they can be left out while it is dry
    if (level === 2) this.dry = index.length;
    for (const i of last) index.push(i);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('at', new THREE.Float32BufferAttribute(at, 4));
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((at.length / 4) * 3), 3));
    geo.setIndex(index);
    return geo;
  }
}
const o: Point = { p: new THREE.Vector3(), ao: 1, u: 0, v: 0, crease: 0, s: one(0), fold: 0, deep: 0, n: null, loose: 0, x: new THREE.Vector3() }, e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nn = new THREE.Vector3();
