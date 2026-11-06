// Sand to sea island: the cape's people as figures (November 6): sixteen of the Holy Cities crowd's MakeHuman figures
// (CC0; pipeline/holy_cities_people.py makes them, pipeline/sand_to_sea_people.py copies them into
// /_islands/sand-to-sea/people.bin), the eight bodies in the crowd's `rest` and `phone` poses, read by
// ../holy-cities/people.ts loadPeople. life.ts places the people (THE PEOPLE there) and draws them; here they are
// dressed and baked into geometry, the Australia lookout's way (../australia/lookout.ts, THE PEOPLE): every person
// placed, turned, scaled and coloured on the CPU into one geometry a level of detail (near about 1,500 triangles a
// figure, mid 400, low 150, far the crowd's one shape a pose of 58), with a cap where one is worn.
//
// DRESSED for 6 April 2025 at about 7 pm on the cape: 17 degrees and the wind up, the sun low in the west. Light
// jackets, softshells and fleeces (navy, black, charcoal, olive, stone, a red and a sky-blue windbreaker, a denim
// jacket); three in t-shirts; jeans and chinos; one pair of shorts at most; two caps; sunglasses on about a third.
// Each body's hair as its age has it (the older men grey or bald, the women of 55 dark or greying). All of it drawn
// from the island's seed (life.ts `rand`), after the placing, so the places are as they were.
//
// THE HEM. The crowd's figures give each triangle one garment, so where the jacket meets the band over the hips, and
// that band the trousers, the colour steps along the triangles' edges, zigzagging by up to 20 cm: a ragged hem seen
// from a few metres. Here the colour round the hem is the jacket's above a level line and the trousers' below it, at
// the mean height of that meeting on the figure (the band coloured as the trousers, a short jacket; or as the jacket,
// a longer one). The figure's triangles of the jacket, the band and the trousers that cross the line are cut along it
// (hemCut), each piece taking its own side's colour, so the hem is an edge of the mesh, straight and sharp at any
// distance. (Until November 6 the colours were blended over 2.4 cm by vertex, and so across whole triangles of 5 to
// 10 cm: Jack's proxy saw every top smear into the trousers across the hips at 3 m.) Shorts end the same way, on a
// level line across the knee.
//
// THE WALK (the strollers, from the `rest` figures). Each leg turns about its hip, its shin about its knee, its foot
// about its ankle, all about the figure's own sideways axis; the weights are worked out here from the figure itself.
// The crotch is found as the highest cut under which the figure's welded surface falls into two pieces (the legs: at
// 0.41 to 0.43 of its height, the trousers' crotch), the midline between their inner edges just below it. A vertex's
// side is its distance from the midline over 3.5 cm (clamped to -1..1, so the trousers' crotch blends from one leg to
// the other and does not tear), its hip weight a smoothstep from 6 cm over the crotch to 5 cm under it (the hands,
// which hang just above the crotch, take none), its knee and foot weights smoothsteps across the knee (0.285 of its
// height) and the ankle. The hip's pivot is at 0.51 of the height over the pelvis' middle, the knee's and the ankle's
// at each leg's own centre there. The rest pose stands on one leg, the right a little forward (5 to 7 degrees) and
// the left a little back (3 to 4): each leg's lean is turned out, so the gait is even. life.ts plays it: each leg in
// stance half the stride, swept back at an even rate (so the planted foot keeps its place), in swing the other half,
// forward on a cosine with the knee bent to 43 degrees at its middle; the feet kept level; the body lowered by what
// the stance leg's angle takes off its height (so a foot stays on the ground). The sweep, `amp`, is what a step of
// 0.65 m takes from the figure's own leg (about 23 to 28 degrees). The arms are joined to the body's sides through
// the voxel skin the figures are made with, so they cannot swing without tearing it; they stay as they hang.
import * as THREE from 'three/webgpu';
import { BODIES, PART, type Figure, type People } from '../holy-cities/people';

type V3 = [number, number, number];
export type Body = (typeof BODIES)[number];
export type Pose = 'rest' | 'phone';
export const LEVELS = ['near', 'mid', 'low', 'far'] as const;
export type Level = (typeof LEVELS)[number];

/** Clothes as sRGB hex; skin 0 (fair) to 1 (dark); hair 0 black to 0.33 brown, to 0.66 fair, to 1 grey, 2 bald
 *  (the crowd's codes, ../australia/lookout.ts). `hem` is the band over the upper thigh: the jacket's or the trousers'. */
export interface Look { top: string; shirt: string; hem: 'legs' | 'top'; legs: string; shoes: string; hair: number; skin: number; glasses?: boolean; cap?: string; shorts?: boolean }
export interface Dressed { body: Body; pose: Pose; scale: number; look: Look }
export interface Walk { bx: number; bz: number; period: number; phase: number }
/** A person as life.ts places them: the ground under the feet, the heading (radians, turning +z toward +x) and the
 *  stroll, if any. */
export interface Placed { x: number; y: number; z: number; heading: number; walk?: Walk; d: Dressed }

/** A step (m): the strollers' stride is two (life.ts keeps the walk's own numbers: 1.25 m/s, a stride of 1.3 m). */
export const STEP = 0.65;
/** The knee's bend at the middle of a swing (radians). */
export const KNEE_BEND = 0.75;

// ---- dressing
const TOPS: [string, number][] = [
  ['#1f2a3d', 9], ['#1c1d20', 8], ['#3b3e44', 6], ['#5a5f45', 4], ['#a9987a', 4], ['#8f2b27', 3], ['#9ca3ab', 4],
  ['#e6e2d8', 3], ['#4a6286', 3], ['#2d5c63', 2], ['#6b2f3a', 2], ['#c7a24a', 1], ['#7f9fc6', 2],
];
const TEES: [string, number][] = [['#f1efe9', 3], ['#2a2b2e', 2], ['#a8bed6', 2], ['#c45a3c', 1]];
/** under an open jacket (the V at the throat); zipped, it is the jacket's own */
const SHIRTS: [string, number][] = [['#efede8', 4], ['#c9d5e6', 3], ['#8d8d8d', 2], ['#1b1a1d', 2], ['#d8c8b0', 2]];
const TROUSERS: [string, number][] = [
  ['#3a4b69', 10], ['#2b3242', 8], ['#56698b', 5], ['#1b1c20', 6], ['#b5a88a', 5], ['#c9bea6', 3], ['#2c3448', 3], ['#5a5b46', 2], ['#6b6a68', 3],
];
const SHORTS: [string, number][] = [['#b5a88a', 2], ['#3a4b69', 1], ['#5a5b46', 1]];
const SHOES: [string, number][] = [['#efefea', 8], ['#8a8a88', 3], ['#26262a', 6], ['#5a4a3c', 3], ['#2c3448', 2]];
const CAPS = ['#1c1c1e', '#e8e4da', '#2c3e5a', '#b9b2a4'];

const wpick = (r: () => number, list: [string, number][]): string => {
  let x = r() * list.reduce((s, [, w]) => s + w, 0);
  for (const [c, w] of list) if ((x -= w) <= 0) return c;
  return list[0][0];
};
const shuffle = <T>(r: () => number, a: T[]): T[] => {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};
const hairFor = (body: Body, r: () => number): number => {
  switch (body) {
    case 'm22': case 'w22': return r() * 0.62;
    case 'm40': case 'w35': return r() < 0.12 ? 0.7 + r() * 0.1 : r() * 0.6;
    case 'm60': return r() < 0.3 ? 2 : 0.66 + r() * 0.24;
    case 'w55': return r() < 0.5 ? 0.12 + r() * 0.4 : 0.68 + r() * 0.14;
    case 'm72': return r() < 0.4 ? 2 : 0.86 + r() * 0.14;
    case 'w70': return 0.8 + r() * 0.2;
  }
};

/**
 * Bodies, poses and clothes for n people (`standing[i]` false for a stroller; `u[i]` each one's own draw for their
 * height): the eight bodies dealt round in turns of a fresh shuffle each (so each comes up about n / 8 times, and
 * neighbours differ); four in ten of the standing with a phone up; the strollers at rest.
 */
export function dressFolk(standing: boolean[], u: number[], r: () => number): Dressed[] {
  const n = standing.length;
  const order: Body[] = [];
  while (order.length < n) order.push(...shuffle(r, [...BODIES]));
  const stand = shuffle(r, standing.map((s, i) => (s ? i : -1)).filter((i) => i >= 0));
  const phones = new Set(stand.slice(0, Math.round(stand.length * 0.4)));
  const all = shuffle(r, standing.map((_, i) => i));
  const tees = new Set(all.slice(0, Math.min(3, n)));
  // one pair of shorts: the first of the t-shirts on a younger body
  const shorts = all.slice(0, 3).find((i) => ['m22', 'm40', 'w22', 'w35'].includes(order[i]));
  // two caps, on the men first
  const caps = new Set([...all.filter((i) => order[i][0] === 'm'), ...all.filter((i) => order[i][0] === 'w')].slice(0, Math.min(2, n)));
  let capK = Math.floor(r() * CAPS.length);
  return standing.map((_, i) => {
    const body = order[i];
    const tee = tees.has(i);
    const top = tee ? wpick(r, TEES) : wpick(r, TOPS);
    const open = !tee && r() < 0.55;
    const look: Look = {
      top,
      shirt: open ? wpick(r, SHIRTS) : top,
      hem: standing[i] && !tee && r() < 0.25 ? 'top' : 'legs',
      legs: i === shorts ? wpick(r, SHORTS) : wpick(r, TROUSERS),
      shoes: wpick(r, SHOES),
      hair: hairFor(body, r),
      skin: r() < 0.1 ? 0.55 + r() * 0.3 : 0.04 + r() * 0.4,
    };
    if (r() < 0.35) look.glasses = true;
    if (caps.has(i)) look.cap = CAPS[capK++ % CAPS.length];
    if (i === shorts) look.shorts = true;
    return { body, pose: phones.has(i) ? 'phone' : 'rest', scale: 0.97 + 0.06 * u[i], look };
  });
}

// ---- colour (the Australia lookout's, the same skin and hair)
const lin = (hex: string | number): V3 => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
const mixc = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sm = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/**
 * Where a figure's garments meet: the mean height of the vertices its levels split between the jacket and the band
 * over the hips (`topHem`) and between that band and the trousers (`hemLegs`). The crowd's figures take each triangle's
 * garment whole, so those meetings zigzag up and down the triangles' edges by as much as 20 cm (a ragged hem close to);
 * the palette draws the hem as a level line there instead, across the triangles (THE HEM, in the head).
 */
const hemsOf = new WeakMap<Figure, { topHem: number; hemLegs: number }>();
function hems(f: Figure) {
  let h = hemsOf.get(f);
  if (h) return h;
  const P = f.near.getAttribute('position'), PA = f.near.getAttribute('pa');
  const at = new Map<string, Set<number>>(), ys = new Map<string, number>();
  for (let i = 0; i < P.count; i++) {
    const k = `${Math.round(P.getX(i) * 1e4)},${Math.round(P.getY(i) * 1e4)},${Math.round(P.getZ(i) * 1e4)}`;
    if (!at.has(k)) { at.set(k, new Set()); ys.set(k, P.getY(i)); }
    at.get(k)!.add(Math.round(PA.getX(i)));
  }
  const mean = (a: number, b: number, fallback: number) => {
    let s = 0, n = 0;
    for (const [k, parts] of at) if (parts.has(a) && parts.has(b)) { s += ys.get(k)!; n++; }
    return n ? s / n : fallback;
  };
  h = { topHem: mean(PART.top, PART.hem, 0.52 * f.top), hemLegs: mean(PART.hem, PART.legs, 0.445 * f.top) };
  hemsOf.set(f, h);
  return h;
}
/** The hem's level line for a look (the figure's frame), and the shorts' line across the knee. */
const hemLine = (L: Look, f: Figure) => (L.hem === 'top' ? hems(f).hemLegs : hems(f).topHem);
const kneeOf = (f: Figure) => 0.3 * f.top;

/**
 * A level's geometry with its triangles of the given parts that cross each level line cut along it (THE HEM): the
 * piece on each side its own triangles, the corners on the line made twice, once a side, and given `nudge` (+1 for the
 * piece above, -1 below; 0 off the lines), which the palette adds to the height as a hair, so a cut corner takes its
 * own piece's colour. Position, normal, `pa` and the two idle motions (`mT`, `mS`) are interpolated along the cut edge.
 * Cached by geometry and lines; read on the CPU only (the baking), never drawn.
 */
type Cut = { y: number; parts: number[] };
const cutsOf = new WeakMap<THREE.BufferGeometry, Map<string, THREE.BufferGeometry>>();
export function hemCut(g: THREE.BufferGeometry, cuts: Cut[]): THREE.BufferGeometry {
  const key = cuts.map((c) => `${c.y.toFixed(5)}:${c.parts.join(',')}`).join('|');
  let byKey = cutsOf.get(g);
  if (!byKey) cutsOf.set(g, (byKey = new Map()));
  const hit = byKey.get(key);
  if (hit) return hit;
  const names = ['position', 'normal', 'pa', 'mT', 'mS'].filter((n) => g.getAttribute(n));
  const size = names.map((n) => g.getAttribute(n).itemSize);
  const nv0 = g.getAttribute('position').count;
  const data: number[][] = names.map(() => []);
  const nudge: number[] = [];
  for (let i = 0; i < nv0; i++) {
    names.forEach((n, k) => {
      const a = g.getAttribute(n);
      for (let c = 0; c < size[k]; c++) data[k].push(a.getComponent(i, c));
    });
    nudge.push(0);
  }
  const Y = (i: number) => data[0][3 * i + 1];
  const I0 = g.getIndex()!;
  let tris: number[] = [];
  for (let t = 0; t < I0.count; t++) tris.push(I0.getX(t));
  for (const cut of cuts) {
    const made = new Map<string, number>();
    /** the corner on the line on edge a-b, for the piece on side s (made once an edge and side) */
    const onLine = (a: number, b: number, s: number) => {
      const [lo, hi] = Y(a) <= Y(b) ? [a, b] : [b, a];
      const k = `${lo}_${hi}_${s}`;
      let v = made.get(k);
      if (v !== undefined) return v;
      const t = (cut.y - Y(lo)) / (Y(hi) - Y(lo) || 1);
      v = nudge.length;
      names.forEach((_, k2) => {
        const d = data[k2], n = size[k2];
        for (let c = 0; c < n; c++) d.push(d[lo * n + c] + (d[hi * n + c] - d[lo * n + c]) * t);
      });
      // (the part is the edge's own: the crowd's figures split their vertices where the garment changes)
      data[names.indexOf('pa')][v * 2] = data[names.indexOf('pa')][lo * 2];
      const nn = data[1];
      const l = Math.hypot(nn[3 * v], nn[3 * v + 1], nn[3 * v + 2]) || 1;
      nn[3 * v] /= l; nn[3 * v + 1] /= l; nn[3 * v + 2] /= l;
      data[0][3 * v + 1] = cut.y;
      nudge.push(s);
      made.set(k, v);
      return v;
    };
    const out: number[] = [];
    for (let t = 0; t < tris.length; t += 3) {
      const v = [tris[t], tris[t + 1], tris[t + 2]];
      const part = Math.round(data[names.indexOf('pa')][v[0] * 2]);
      // a corner exactly on the line (or already cut onto it) counts on the side its nudge says, else above
      const side = v.map((i) => (Y(i) > cut.y || (Y(i) === cut.y && nudge[i] >= 0) ? 1 : -1));
      if (!cut.parts.includes(part) || (side[0] === side[1] && side[1] === side[2])) { out.push(...v); continue; }
      // the corner alone on its side first, the order (so the winding) kept
      const r = side[0] !== side[1] && side[0] !== side[2] ? 0 : side[1] !== side[0] && side[1] !== side[2] ? 1 : 2;
      const a = v[r], b = v[(r + 1) % 3], c = v[(r + 2) % 3], sa = side[r];
      const ab = onLine(a, b, sa), ac = onLine(a, c, sa);
      const ab2 = onLine(a, b, -sa), ac2 = onLine(a, c, -sa);
      out.push(a, ab, ac, ab2, b, c, ab2, c, ac2);
    }
    tris = out;
  }
  const res = new THREE.BufferGeometry();
  names.forEach((n, k) => res.setAttribute(n, new THREE.BufferAttribute(new Float32Array(data[k]), size[k])));
  res.setAttribute('nudge', new THREE.BufferAttribute(new Float32Array(nudge), 1));
  res.setIndex(tris);
  byKey.set(key, res);
  return res;
}
/** A person's figure at a level with the hem (and the shorts' end) cut along their lines. */
const cutFor = (g: THREE.BufferGeometry, L: Look, f: Figure) =>
  hemCut(g, [{ y: hemLine(L, f), parts: [PART.top, PART.hem, PART.legs] }, ...(L.shorts ? [{ y: kneeOf(f), parts: [PART.legs] }] : [])]);
/** the nudge a cut corner's height takes in the palette (m) */
const HAIR = 1e-4;

/** A person's colour for each part (linear), a function of the vertex's height: shorts bare under the knee; round the
 *  hem (13 cm either side of its line) the jacket above the line and the trousers below, whatever the garment. A vertex
 *  hemCut put on a line passes its height nudged a hair to the side of the piece it belongs to. */
function palette(L: Look, f: Figure) {
  const top = f.top;
  const skin = mixc(lin(0xe0bca6), lin(0x6b4636), L.skin);
  const hc = L.hair;
  const hair: V3 = hc > 1.5 ? [skin[0] * 0.92, skin[1] * 0.92, skin[2] * 0.92]
    : hc < 0.66 ? mixc(mixc(lin(0x120f0d), lin(0x3b2a20), sm(0, 0.33, hc)), lin(0x8a6c48), sm(0.4, 0.66, hc))
      : mixc(lin(0x6c6965), lin(0xb4b0a8), sm(0.66, 1, hc));
  const topC = lin(L.top), shirtC = lin(L.shirt), legsC = lin(L.legs), shoesC = lin(L.shoes);
  const eyes: V3 = L.glasses ? lin(0x0b0b0c) : [skin[0] * 0.8, skin[1] * 0.8, skin[2] * 0.8];
  const phone = lin(0x232327);
  const knee = kneeOf(f);
  const line = hemLine(L, f);
  return (part: number, y: number): V3 => {
    if ((part === PART.top || part === PART.hem || part === PART.legs) && Math.abs(y - line) < 0.13) return y >= line ? topC : legsC;
    if (part === PART.skin) return skin;
    if (part === PART.hair) return hair;
    if (part === PART.top) return topC;
    if (part === PART.legs) return L.shorts && y < knee ? skin : legsC;
    if (part === PART.shoes) return shoesC;
    if (part === PART.shirt) return shirtC;
    if (part === PART.hem) return L.hem === 'top' ? topC : legsC;
    if (part === PART.eyes) return eyes;
    return phone;
  };
}

// ---- the cap (the Australia lookout's capInto: a dome and a peak on the crown)
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** A cap in the figure's frame on its crown: positions, normals, colours (non-indexed). */
function cap(f: Figure, colour: V3, seg: number) {
  const out = { pos: [] as number[], nor: [] as number[], col: [] as number[] };
  const C = f.crown, U = norm(f.up), F0 = norm(f.fwd);
  const R = norm(cross(U, F0));
  const F = norm(cross(R, U));
  const base = add(C, scale(U, -0.07));
  const rx = 0.098, ry = 0.085;
  const dark: V3 = scale(colour, 0.55);
  const tri = (a: V3, b: V3, c: V3, col: V3, outward: V3) => {
    let n = norm(cross(sub(b, a), sub(c, a)));
    let pts = [a, b, c];
    if (dot(n, outward) < 0) {
      n = scale(n, -1);
      pts = [a, c, b];
    }
    for (const p of pts) {
      out.pos.push(...p);
      out.nor.push(...n);
      out.col.push(...col);
    }
  };
  const rings = 4;
  const pt = (i: number, j: number): V3 => {
    const a = (i / seg) * Math.PI * 2, b = (j / rings) * (Math.PI / 2);
    const h = Math.cos(b) * rx;
    return add(add(base, scale(U, Math.sin(b) * ry)), add(scale(R, Math.cos(a) * h), scale(F, Math.sin(a) * h)));
  };
  for (let j = 0; j < rings; j++)
    for (let i = 0; i < seg; i++) {
      const p00 = pt(i, j), p10 = pt(i + 1, j), p01 = pt(i, j + 1), p11 = pt(i + 1, j + 1);
      const outward = sub(scale(add(p00, p11), 0.5), base);
      tri(p00, p10, p11, colour, outward);
      if (j < rings - 1) tri(p00, p11, p01, colour, outward);
    }
  const peakC = add(base, scale(F, rx * 0.6));
  for (let i = 0; i < seg / 2; i++) {
    const a0 = -Math.PI / 2 + (i / (seg / 2)) * Math.PI, a1 = -Math.PI / 2 + ((i + 1) / (seg / 2)) * Math.PI;
    const e = (a: number): V3 => add(add(base, scale(U, -0.012)), add(scale(R, Math.sin(a) * rx * 0.95), scale(F, Math.cos(a) * rx * 1.65)));
    const p0 = e(a0), p1 = e(a1);
    tri(peakC, p0, p1, colour, U);
    tri(peakC, p1, p0, dark, scale(U, -1));
  }
  return out;
}

// ---- the walk's rig (THE WALK)
export interface Rig {
  /** the crotch's height and the midline's x (the figure's frame, unscaled) */
  crotch: number;
  mid: number;
  hip: [number, number];
  /** the knee's and the ankle's (y, z) for the right leg (-x) and the left (+x) */
  knee: [[number, number], [number, number]];
  ankle: [[number, number], [number, number]];
  /** each leg's lean from its hip at rest (radians, + forward): right, left */
  lean: [number, number];
  /** hip to ankle (m) and the swing's half-angle for a step of STEP */
  leg: number;
  amp: number;
}

/** The figure's rig from its near level (THE WALK). */
export function rigOf(f: Figure): Rig {
  const g = f.near, top = f.top;
  const P = g.getAttribute('position'), PA = g.getAttribute('pa'), I = g.getIndex()!;
  const nv = P.count;
  // welded by position (the levels split vertices where a garment changes)
  const key = new Map<string, number>();
  const W = new Int32Array(nv);
  for (let i = 0; i < nv; i++) {
    const k = `${Math.round(P.getX(i) * 1e4)},${Math.round(P.getY(i) * 1e4)},${Math.round(P.getZ(i) * 1e4)}`;
    let w = key.get(k);
    if (w === undefined) key.set(k, (w = key.size));
    W[i] = w;
  }
  const nw = key.size;
  const Y = new Float32Array(nw), X = new Float32Array(nw);
  for (let i = 0; i < nv; i++) { Y[W[i]] = P.getY(i); X[W[i]] = P.getX(i); }
  const par = new Int32Array(nw);
  const find = (a: number): number => {
    while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; }
    return a;
  };
  /** the pieces under a cut: each piece's welded vertices, biggest first */
  const below = (yc: number) => {
    for (let i = 0; i < nw; i++) par[i] = i;
    for (let t = 0; t < I.count; t += 3) {
      const v = [W[I.getX(t)], W[I.getX(t + 1)], W[I.getX(t + 2)]];
      for (let e = 0; e < 3; e++) {
        const a = v[e], b = v[(e + 1) % 3];
        if (Y[a] < yc && Y[b] < yc) {
          const ra = find(a), rb = find(b);
          if (ra !== rb) par[ra] = rb;
        }
      }
    }
    const groups = new Map<number, number[]>();
    for (let i = 0; i < nw; i++) if (Y[i] < yc) {
      const r = find(i);
      if (!groups.has(r)) groups.set(r, []);
      groups.get(r)!.push(i);
    }
    return [...groups.values()].sort((a, b) => b.length - a.length);
  };
  let crotch = 0.42 * top, legs: number[][] | null = null;
  for (let y = 0.36 * top; y < 0.5 * top; y += 0.005) {
    const pcs = below(y);
    const tot = pcs.reduce((s, p) => s + p.length, 0);
    if (pcs.length >= 2 && pcs[1].length > 0.2 * tot) { crotch = y; legs = pcs.slice(0, 2); }
  }
  let mid = 0;
  if (legs) {
    const mean = (p: number[]) => p.reduce((s, i) => s + X[i], 0) / p.length;
    const [right, left] = mean(legs[0]) < mean(legs[1]) ? legs : [legs[1], legs[0]];
    const top6 = (p: number[]) => p.filter((i) => Y[i] > crotch - 0.06);
    const rIn = Math.max(...top6(right).map((i) => X[i])), lIn = Math.min(...top6(left).map((i) => X[i]));
    mid = (rIn + lIn) / 2;
  }
  // the pivots: means of the slices there (the pelvis, each knee and each ankle)
  const slice = (y0: number, y1: number, want: (i: number) => boolean) => {
    let s = 0, n = 0;
    for (let i = 0; i < nv; i++) {
      const y = P.getY(i);
      if (y >= y0 && y <= y1 && want(i)) { s += P.getZ(i); n++; }
    }
    return n ? s / n : 0;
  };
  // (the pelvis without the hands, which hang beside it)
  const hipY = 0.51 * top, hipZ = slice(crotch + 0.01, crotch + 0.07, (i) => Math.abs(P.getX(i) - mid) < 0.17);
  const kneeY = 0.285 * top, ankleY = 0.055 * top;
  const isLeg = (i: number) => Math.round(PA.getX(i)) === PART.legs;
  const sideIs = (s: number) => (i: number) => Math.sign(P.getX(i) - mid) === s;
  const knee = [-1, 1].map((s) => [kneeY, slice(kneeY - 0.04, kneeY + 0.04, (i) => isLeg(i) && sideIs(s)(i))]) as [[number, number], [number, number]];
  const ankle = [-1, 1].map((s) => [ankleY, slice(0.07 * top, 0.13 * top, (i) => isLeg(i) && sideIs(s)(i))]) as [[number, number], [number, number]];
  const lean = ankle.map(([ay, az]) => Math.atan2(az - hipZ, hipY - ay)) as [number, number];
  const leg = hipY - ankleY;
  return { crotch, mid, hip: [hipY, hipZ], knee, ankle, lean, leg, amp: Math.asin(Math.min(0.55, STEP / 2 / leg)) };
}

// ---- the baking
const smooth = (a: number, b: number, x: number) => sm(a, b, x);

interface Out { pos: number[]; nor: number[]; col: number[]; extra: number[]; idx: number[] }

/** A person's level: its geometry (the far level the pose's one shape, scaled to the body's height) and whether a cap
 *  goes on it. */
function levelOf(p: Placed, figs: Map<string, Figure>, far: People['far'], level: Level) {
  const f = figs.get(`${p.d.body}-${p.d.pose}`);
  if (!f) return null;
  if (level !== 'far') return { f, g: f[level], k: p.d.scale, far: false };
  const g = far[p.d.pose];
  g.computeBoundingBox();
  return { f, g, k: (p.d.scale * f.top) / Math.max(0.5, g.boundingBox!.max.y), far: true };
}

function geometryOf(o: Out, extra: { name: string; size: number; offset: number }[], stride: number): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(o.pos), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(o.nor), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(o.col), 3));
  // (the rest in one interleaved buffer: a draw has at most eight vertex buffers)
  const ib = new THREE.InterleavedBuffer(new Float32Array(o.extra), stride);
  for (const e of extra) geo.setAttribute(e.name, new THREE.InterleavedBufferAttribute(ib, e.size, e.offset));
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(o.idx), 1));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * The standing people at one level, in world metres: `color` (linear, with the figure's occlusion in it), `mT` and
 * `mS` (the crowd's head turn and weight shift, turned and scaled with the figure) and `lk` (each person's own phase
 * for them, the occlusion, and the person's index in the list).
 */
export function standingLevel(list: Placed[], figs: Map<string, Figure>, far: People['far'], level: Level): THREE.BufferGeometry {
  const o: Out = { pos: [], nor: [], col: [], extra: [], idx: [] };
  let phase = 0.137;
  list.forEach((p, idx) => {
    const lv = levelOf(p, figs, far, level);
    if (!lv) return;
    const { f, k } = lv;
    const g = lv.far ? lv.g : cutFor(lv.g, p.d.look, f);
    const c = Math.cos(p.heading), s = Math.sin(p.heading);
    const turn = (x: number, y: number, z: number, sc: number): V3 => [(x * c + z * s) * sc, y * sc, (-x * s + z * c) * sc];
    const colour = palette(p.d.look, f);
    const P = g.getAttribute('position'), N = g.getAttribute('normal'), PA = g.getAttribute('pa');
    const MT = g.getAttribute('mT'), MS = g.getAttribute('mS'), NU = g.getAttribute('nudge');
    const base = o.pos.length / 3;
    for (let i = 0; i < P.count; i++) {
      const [x, y, z] = turn(P.getX(i), P.getY(i), P.getZ(i), k);
      o.pos.push(x + p.x, y + p.y, z + p.z);
      o.nor.push(...turn(N.getX(i), N.getY(i), N.getZ(i), 1));
      const occ = PA.getY(i) * 0.8 + 0.2;
      const cc = colour(Math.round(PA.getX(i)), P.getY(i) + (NU ? NU.getX(i) * HAIR : 0)), ao = occ * 0.35 + 0.65;
      o.col.push(cc[0] * ao, cc[1] * ao, cc[2] * ao);
      o.extra.push(...turn(MT.getX(i), MT.getY(i), MT.getZ(i), k), ...turn(MS.getX(i), MS.getY(i), MS.getZ(i), k), phase, occ, idx);
    }
    const I = g.getIndex()!;
    for (let i = 0; i < I.count; i++) o.idx.push(base + I.getX(i));
    if (p.d.look.cap && (level === 'near' || level === 'mid')) {
      const cp = cap(f, lin(p.d.look.cap), level === 'near' ? 12 : 6);
      const mv = f.moves.crown;
      const t = turn(mv[3], mv[4], mv[5], k), sh = turn(mv[6], mv[7], mv[8], k);
      const b0 = o.pos.length / 3;
      for (let i = 0; i < cp.pos.length / 3; i++) {
        const [x, y, z] = turn(cp.pos[3 * i], cp.pos[3 * i + 1], cp.pos[3 * i + 2], k);
        o.pos.push(x + p.x, y + p.y, z + p.z);
        o.nor.push(...turn(cp.nor[3 * i], cp.nor[3 * i + 1], cp.nor[3 * i + 2], 1));
        o.col.push(cp.col[3 * i], cp.col[3 * i + 1], cp.col[3 * i + 2]);
        o.extra.push(...t, ...sh, phase, 1, idx);
        o.idx.push(b0 + i);
      }
    }
    phase = (phase + 0.618034) % 1;
  });
  return geometryOf(o, [{ name: 'mT', size: 3, offset: 0 }, { name: 'mS', size: 3, offset: 3 }, { name: 'lk', size: 3, offset: 6 }], 9);
}

/**
 * The strollers at one level, each in its own frame (scaled, not turned or placed: life.ts walks them), with their
 * walk in five attributes of one buffer: `w0` the stroll's first end (x, ground y, z) and its phase (s), `w1` its other
 * end (x, z), its period and the person's own place in a stride to start from; `j0` the vertex's side times its hip
 * weight, its knee and foot weights and the turn that takes out its leg's lean; `j1` the hip's pivot (y, z) and its
 * leg's knee (y, z); `j2` its leg's ankle (y, z), the leg's length hip to ankle and the vertex's occlusion. The far
 * level is not jointed.
 */
export function strollingLevel(list: Placed[], figs: Map<string, Figure>, far: People['far'], level: Level, rigs: Map<string, Rig>): THREE.BufferGeometry {
  const o: Out = { pos: [], nor: [], col: [], extra: [], idx: [] };
  let phase = 0.29;
  for (const p of list) {
    const lv = levelOf(p, figs, far, level);
    if (!lv || !p.walk) continue;
    const { f, k } = lv;
    const g = lv.far ? lv.g : cutFor(lv.g, p.d.look, f);
    const rig = rigs.get(f.name)!;
    const colour = palette(p.d.look, f);
    const P = g.getAttribute('position'), N = g.getAttribute('normal'), PA = g.getAttribute('pa'), NU = g.getAttribute('nudge');
    const w = p.walk;
    const base = o.pos.length / 3;
    const ofLeg = (x: number) => (x < rig.mid ? 0 : 1);
    const push = (x: number, y: number, z: number, nx: number, ny: number, nz: number, cc: V3, occ: number, jointed: boolean, skin: boolean) => {
      o.pos.push(x * k, y * k, z * k);
      o.nor.push(nx, ny, nz);
      o.col.push(cc[0], cc[1], cc[2]);
      let sHip = 0, wKnee = 0, wFoot = 0;
      if (jointed) {
        const side = Math.max(-1, Math.min(1, (x - rig.mid) / 0.035));
        const wh = skin ? 0 : smooth(rig.crotch + 0.06, rig.crotch - 0.05, y);
        sHip = side * wh;
        wKnee = wh * smooth(rig.knee[0][0] + 0.06, rig.knee[0][0] - 0.05, y);
        wFoot = wh * smooth(rig.ankle[0][0] + 0.05, rig.ankle[0][0] - 0.015, y);
      }
      const L = ofLeg(x);
      o.extra.push(
        p.x, p.y, p.z, w.phase,
        w.bx, w.bz, w.period, phase,
        sHip, wKnee, wFoot, -rig.lean[L],
        rig.hip[0] * k, rig.hip[1] * k, rig.knee[L][0] * k, rig.knee[L][1] * k,
        rig.ankle[L][0] * k, rig.ankle[L][1] * k, rig.leg * k, occ,
      );
    };
    for (let i = 0; i < P.count; i++) {
      const part = Math.round(PA.getX(i));
      const occ = PA.getY(i) * 0.8 + 0.2, ao = occ * 0.35 + 0.65;
      const cc = colour(part, P.getY(i) + (NU ? NU.getX(i) * HAIR : 0));
      push(P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i), N.getZ(i), [cc[0] * ao, cc[1] * ao, cc[2] * ao], occ, !lv.far, part === PART.skin);
    }
    const I = g.getIndex()!;
    for (let i = 0; i < I.count; i++) o.idx.push(base + I.getX(i));
    if (p.d.look.cap && (level === 'near' || level === 'mid')) {
      const cp = cap(f, lin(p.d.look.cap), level === 'near' ? 12 : 6);
      const b0 = o.pos.length / 3;
      for (let i = 0; i < cp.pos.length / 3; i++) {
        push(cp.pos[3 * i], cp.pos[3 * i + 1], cp.pos[3 * i + 2], cp.nor[3 * i], cp.nor[3 * i + 1], cp.nor[3 * i + 2], [cp.col[3 * i], cp.col[3 * i + 1], cp.col[3 * i + 2]], 1, false, false);
        o.idx.push(b0 + i);
      }
    }
    phase = (phase + 0.618034) % 1;
  }
  return geometryOf(o, [{ name: 'w0', size: 4, offset: 0 }, { name: 'w1', size: 4, offset: 4 }, { name: 'j0', size: 4, offset: 8 }, { name: 'j1', size: 4, offset: 12 }, { name: 'j2', size: 4, offset: 16 }], 20);
}

/** Triangles of a geometry. */
export const trianglesOf = (g: THREE.BufferGeometry) => (g.getIndex()?.count ?? g.getAttribute('position').count) / 3;
export type { People };
