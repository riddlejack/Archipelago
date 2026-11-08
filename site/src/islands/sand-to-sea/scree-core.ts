// Sand to sea island: where the cape's scree lies and what each stone is (scree.ts draws them). No three.js here: the
// worker imports it.
//
// WHERE (his photographs of the cape, 6 April 2025: the lighthouse from the Talaia, mallorca-20250405-004, and the
// cliff top with the goats, 009). The cape is bare limestone between the maquis, and the limestone lies broken on it:
//  - in aprons at the foot of what stands steep: below the crags and the ledges, and below the road's cut banks and
//    the fills its hairpins stand on, pale fans of angular stone, the fine at the face and the coarse further out
//    (a falling block runs further than a chip: the largest lie at the apron's toe);
//  - and loose over all the bare ground, a stone here and a few there, more where the rock is broken (009: blocks
//    among the grass, orange lichen on the larger).
// So, on the cape's half-metre window (the survey, as the engine draws it), taken a metre a cell: what is a face
// (steeper than about 50 degrees), and for every cell gentle enough to keep a stone (under about 45), how far up its
// fall line the nearest face's foot is and how much ground stands over it; the apron runs out from the foot over a
// reach that grows with the face's height. None on the maquis (the cover sheet), the rubble walls, the road (its
// stations, with a metre for the parapets and verges), in the sea or where the caller keeps them out.
//
// WHAT. Each stone: its centre, its turn (a quaternion: a random one of the shapes laid on the ground's slope, most
// lying flat, some tipped up), its three half-sizes (r the longest), the ground's normal, its tint (the cliffs'
// limestone a little over the bare ground's value there, a few weathered darker) and its shape (screeShapes: the
// gravel's from the small ones, the rest from the large; the whole part of the fourth vec4's last float, whose
// fraction is how far its centre stands over the ground, in its half-heights); and how much of its height casts (its shadow held
// round it under the sun as the field is made: scree.ts). Kept in 16 m tiles, each
// tile's stones largest first, so the drawing takes a prefix of a tile for the stones big enough to see from there.

import { type GritPixels, gritOver, gritWeight } from './scree-grit';

export const STRIDE = 20;
/** A stone's shadow runs at most this many times its height from it (scree.ts) */
export const CAST_HEIGHTS = 2.5;
/** its shadow's way marched this far, in steps of MARCH_STEP m */
const MARCH_STEP = 0.5;
const MARCH_STEPS = 32;
export const TILE = 16;
/** The shapes (site-tnw2): SHAPES_SMALL for the gravel (a radius under GRAVEL_R), SHAPES_BIG for the cobbles and
 *  blocks, drawn as two meshes so the gravel's few faces are not padded to the blocks' many (scree.ts); under
 *  ?screeshape=old the first SHAPES_OLD as before, for both */
export const SHAPES_SMALL = 6;
export const SHAPES_BIG = 10;
export const SHAPES = SHAPES_SMALL + SHAPES_BIG;
export const SHAPES_OLD = 8;
export const GRAVEL_R = 0.085;
/** The most triangles a small and a large shape may have (each draw pads its shapes to its largest) */
const SHAPE_TRIANGLES = [28, 52];
/** The stones' limestone: the cliffs' weathered grey (rock.ts FACE_GREY, 0.325 0.312 0.252, linear) in its hue (here
 *  over its luminance, 0.31), at LIME_OVER times the luminance of the bare ground it lies on, within LIME_VALUE: a stone
 *  is to stand a little paler than the ground about it. (At the faces' own value the stones' tops read darker than the
 *  brown aprons, the ground taking the cape's whole bounce and its sheen; on the pale tops at the cliffs' lip, from the
 *  first view, none paler than the old stones, which stood there as white cubes) */
export const LIME_HUE = [0.325 / 0.31, 0.312 / 0.31, 0.252 / 0.31];
const LIME_OVER = 1.3;
/** a stone a few px across at the bare ground's own value this much over (round three; scree.ts reads it from iE.y) */
const FAR_OVER = 1.1;
const LIME_VALUE = [0.24, 0.4];
/** Round four (TONE2): a stone on the grit at the grit's own value times GRIT_STONE (its top comes out a tenth under
 *  that through its faces' own tone; at the ground's own value a flat block read as a lump of the ground, so its top a
 *  little paler, as his blocks stand a little paler than the grit between them), a little warmer (STONE_WARM: in the
 *  crags' shade the ground takes the whole of the cape's warm bounce and a stone half, and at the grit's own hue the
 *  stones read neutral grey on warm grey); and a stone a few px across there at the grit's own value times FAR_GRIT
 *  (scree.ts reads it from iE.y: a few px across, a stone is its lit top, its shaded sides and its shadow together,
 *  darker than the ground; at the ground's own value the aprons from the foot view read as bare grit) */
const GRIT_STONE = 1.22;
export const STONE_WARM: [number, number, number] = [1.06, 1, 0.92];
const FAR_GRIT = 0.8;

export interface ScreeIn {
  /** the window's heights (world y), row j at world z = rect[1] + j * dz, column i at x = rect[0] + i * dx */
  y: Float32Array;
  nx: number;
  nz: number;
  rect: [number, number, number, number];
  /** the cape's cover sheet (RGBA bytes: R maquis, G relief / 6, B standing stone), over the slab's `sheet` rect,
   *  image row 0 at slab z = sheet.z0 */
  cover: { data: Uint8ClampedArray; w: number; h: number };
  /** the cape's tones (RGBA bytes, sRGB): the bare stone's colour in the left half, over the same rect, `toneCell` m */
  tones: { data: Uint8ClampedArray; w: number; h: number };
  sheet: { x0: number; z0: number; cell: number; nx: number; nz: number };
  toneCell: number;
  /** the slab's size: world x = xs - L / 2, z = W / 2 - zs (the cape lies as layout a) */
  L: number;
  W: number;
  /** the road's chains: [slab x, slab z, width m, y] a station a metre */
  road: number[][][];
  /** linear multipliers on the bare stone's tone (cape-ground.ts STONE_GRADE) */
  grade: [number, number, number];
  /** world circles [x, z, r] no stone lies in */
  keepOut: [number, number, number][];
  /** a multiplier on every count (lab: ?screedens) */
  density: number;
  /** none in ground lower than this (the sea's own, the wet foot of the cliffs) */
  dry: number;
  /** unit vector to the sun as the field is made (for each stone's shadow) */
  sun: [number, number, number];
  /** metres the caster is held under the least clearance past its reach (lab: ?screecastm) */
  castMargin: number;
  /** the shapes as before (?screeshape=old) and the tones as before (?screetone=old) */
  oldShapes: boolean;
  oldTones: boolean;
  /** the far stones at their own tone (?screefar=old) */
  oldFar?: boolean;
  /** no light from the lit ground and the foot shut in wherever it stands (?screebounce=old) */
  oldBounce?: boolean;
  /** the stones as round one placed them (?screebig=old): the largest as pale and as shallow, and on ground to 52 degrees */
  oldBig: boolean;
  /** stones the caller lays itself, after the field's own (ScreeExtra; the goats' ledge, goats-ledge.ts) */
  extra?: ScreeExtra[];
  /** round four: the grit's tile made too, after the field (scree-grit.ts, by the worker or scree.ts; ?screegrit=old
   *  none) */
  grit?: boolean;
  /** round four: the field's own stones where the grit lies at the grit's value (?screetone2=old as round three) */
  tone2?: boolean;
}

/**
 * A stone the caller lays itself (goats-ledge.ts: the rubble on the goats' brink and the lichened stones up the slope
 * toward his tripod, November 7), drawn as the field's own are: a shape at random from its size's set, seated on the
 * window's ground in the cliffs' limestone, tiled with the rest. Where the field's own keep to ground under 40 degrees
 * and lie with it, these may lie on ground as steep as `minUp` allows, leant from upright toward its slope by `lean`
 * and WEDGED: set down until no corner of their underside stands off the ground, then `sink` of their half-height
 * further, so on a steep brink a block's uphill side is in the slope and its downhill side juts from it, as broken
 * limestone lies on his 009's brink.
 */
export interface ScreeExtra {
  x: number;
  z: number;
  /** its longest half-size, metres; its height and depth as shares of it */
  r: number;
  h: number;
  d: number;
  yaw: number;
  /** 0 upright, 1 lying with the ground's slope */
  lean: number;
  /** half-heights under where its lowest corner meets the ground */
  sink: number;
  /** none where the ground's normal (over its width) has less up than this */
  minUp: number;
  /** its linear tint; null the field's own for the ground it lies on */
  tint: [number, number, number] | null;
  /** metres from the eye it casts to, where the field's own cast to CAST_RADII radii and CAST_REACH m (scree.ts) */
  cast: number;
  /** 0 to 1: its orange lichen (scree.ts; 0 the field's own, a third of the larger) */
  lichen: number;
}

export interface ScreeOut {
  data: Float32Array;
  /** per tile: its first stone and its count */
  tiles: Int32Array;
  /** per tile: the lowest and highest a stone reaches, and its largest r */
  box: Float32Array;
  grid: { x0: number; z0: number; nx: number; nz: number; size: number };
  stats: { stones: number; gravel: number; cobbles: number; blocks: number; apronM2: number; ms: number; extra: number };
  /** the gravel bed under them (site-1ust): 0..255 a metre a texel over the cover sheet's rect, row j at slab
   *  zs = sheet.z0 + j, column i at xs = sheet.x0 + i (bedSize) */
  bed: Uint8Array;
  /** the grit's tile (round four): the worker sends it on its own after the field (scree.worker.ts) */
  grit?: GritPixels | null;
}

/** The bed's texels across and down for a cover sheet (a metre each) */
export function bedSize(sheet: ScreeIn['sheet']): [number, number] {
  return [Math.floor(((sheet.nx - 1) * sheet.cell) / BED_CELL) + 1, Math.floor(((sheet.nz - 1) * sheet.cell) / BED_CELL) + 1];
}
export const BED_CELL = 1;

// ---- the shapes (site-tnw2, the proxy's second walk of November 7: at 3 m "smooth bevelled blocks ... soap bars / dice",
// box-cut shapes with their corners and edges chamfered, their faces' normals leant to the corners, so every stone read
// as a rounded block). His cape's scree is broken limestone: angular, its faces uneven, its breaks clean-edged, stepped
// and notched where a piece came away. So each shape here is a block of the beds (its bed and joint faces a few degrees
// off square) broken by two or three large fractures at a slant (a fifth to a half of it gone each), its faces split
// into facets that meet at a shallow crease, and most of the larger ones notched: a step taken out of an edge or a
// corner, which no convex shape has (the union of the block cut by each of the step's two planes: their two faces meet
// in the notch's re-entrant edge). The gravel's chips the same without the notch and with fewer faces. Its edges are
// left sharp (no normal leant across them). Three-free, so the lab can draw them offline.

/** A shape's triangles in the unit cube (each axis -1..1, as scree.ts scales it by the stone's half-sizes). */
export interface ShapeMesh {
  /** the corners, three a triangle */
  pos: number[];
  /** each corner's face normal in that frame (divided by its fit, as the shader divides by the stone's half-sizes) */
  nrm: number[];
  /** each corner's face's own number 0..1 (the same over a face) */
  own: number[];
  /** 1 on a fresh break, 0 on the weathered skin */
  fresh: number[];
  /** each corner's normal as the mean of the faces that meet there (the same frame as nrm; round two leans a share of
   *  each face toward it, so a face is not one flat value from edge to edge) */
  snrm: number[];
}

type V3 = [number, number, number];
interface Plane { n: V3; d: number; fresh: boolean }
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit3 = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** The faces of the intersection of the half-spaces n . x <= d of planes[use], each an outward (counter-clockwise from
 *  outside) loop of corners with its plane's index */
function polytope(planes: Plane[], use: number[]): { pi: number; loop: V3[] }[] {
  const pts: V3[] = [];
  for (let a = 0; a < use.length; a++) for (let b = a + 1; b < use.length; b++) for (let c = b + 1; c < use.length; c++) {
    const A = planes[use[a]], B = planes[use[b]], C = planes[use[c]];
    const bc = cross3(B.n, C.n), ca = cross3(C.n, A.n), ab = cross3(A.n, B.n);
    const det = dot3(A.n, bc);
    if (Math.abs(det) < 1e-9) continue;
    const p: V3 = [0, 1, 2].map((i) => (A.d * bc[i] + B.d * ca[i] + C.d * ab[i]) / det) as V3;
    if (!use.every((i) => dot3(planes[i].n, p) <= planes[i].d + 1e-7)) continue;
    if (!pts.some((q) => Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) + Math.abs(q[2] - p[2]) < 1e-6)) pts.push(p);
  }
  const faces: { pi: number; loop: V3[] }[] = [];
  for (const i of use) {
    const P = planes[i];
    const on = pts.filter((p) => Math.abs(dot3(P.n, p) - P.d) < 1e-6);
    if (on.length < 3) continue;
    const c: V3 = [0, 1, 2].map((k) => on.reduce((s, p) => s + p[k], 0) / on.length) as V3;
    const u = unit3(cross3(P.n, Math.abs(P.n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const v = cross3(P.n, u);
    const ang = (p: V3) => { const d: V3 = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]; return Math.atan2(dot3(d, v), dot3(d, u)); };
    on.sort((p, q) => ang(p) - ang(q));
    faces.push({ pi: i, loop: on });
  }
  return faces;
}

/** The shapes (SHAPES of them: SHAPES_SMALL chips, then SHAPES_BIG blocks). Round two (`r2`, the proxy's third walk of
 *  November 7: the large ones "rounded potato shapes"): the blocks broken by two or three deeper fractures and no
 *  facets, so a block is a few large faces meeting at hard angles and its notch; `r1` the shapes of round one (?screeshape=r1). */
export function screeShapes(variant: 'r1' | 'r2' = 'r2'): ShapeMesh[] {
  const r2 = variant === 'r2';
  let s = 4211;
  const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
  const between = (a: number, b: number) => a + (b - a) * rnd();
  const out: ShapeMesh[] = [];
  for (let k = 0; k < SHAPES; k++) for (let attempt = 0; attempt < 24; attempt++) {
    const big = k >= SHAPES_SMALL;
    const planes: Plane[] = [];
    // the block: its bed faces (y) and its joints (x, z) a few degrees off square, the chips more
    // (the bed faces of a block as much as 12 degrees off each other, so it is a wedge, not a slab)
    for (let a = 0; a < 3; a++) for (const sg of [-1, 1]) {
      const jit = big ? (a === 1 ? 0.2 : 0.14) : 0.22;
      const n: V3 = [0, 0, 0];
      n[a] = sg;
      n[(a + 1) % 3] = (rnd() - 0.5) * jit * 2;
      n[(a + 2) % 3] = (rnd() - 0.5) * jit * 2;
      planes.push({ n: unit3(n), d: big ? 1 : between(0.8, 1), fresh: false });
    }
    // the fractures: large planes at a slant, each taking a fifth to a half of the block's depth that way (the second
    // and third turned well round from the first, so the block is broken on more than one side)
    const nCuts = big ? (r2 ? 2 + (rnd() < 0.5 ? 1 : 0) : 3) : 2 + (rnd() < 0.6 ? 1 : 0);
    const az0 = rnd() * Math.PI * 2;
    for (let c = 0; c < nCuts; c++) {
      const az = az0 + c * (Math.PI * 2 / nCuts) + between(-0.5, 0.5);
      const el = big ? between(-0.35, 0.75) : between(-0.8, 0.9);
      const n = unit3([Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)]);
      const reach = Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]);
      planes.push({ n, d: reach * (big ? (r2 ? between(0.32, 0.55) : between(0.4, 0.66)) : between(0.45, 0.75)), fresh: true });
    }
    // its faces split in facets: a plane turned 8 to 15 degrees off a face, through it, so part of the face falls away
    // from the rest at a shallow crease (one or two on a block, one on some chips)
    const nFacets = big ? (r2 ? 0 : 1 + (rnd() < 0.6 ? 1 : 0)) : rnd() < 0.5 ? 1 : 0;
    for (let f = 0; f < nFacets; f++) {
      const P = planes[Math.floor(rnd() * planes.length)];
      const w0 = unit3(cross3(P.n, [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]));
      const th = between(0.14, 0.26);
      const n = unit3([0, 1, 2].map((i) => P.n[i] * Math.cos(th) + w0[i] * Math.sin(th)) as V3);
      planes.push({ n, d: P.d * Math.cos(th) + Math.sin(th) * between(-0.15, 0.45), fresh: P.fresh });
    }
    const body = planes.map((_, i) => i);
    let pieces = [body];
    // the notch: a step out of an edge or a corner, where both its planes would cut (most of the blocks)
    if (big && rnd() < 0.8) {
      // (a step down from its top, or a bite out of an upright edge; the blocks are laid top up, scree-core's place)
      const pairs: [number, number][] = [[1, 0], [1, 2], [0, 2], [2, 0], [1, 0], [1, 2]];
      const [a, b] = pairs[Math.floor(rnd() * pairs.length)];
      const sa = a === 1 || rnd() < 0.5 ? 1 : -1, sb = rnd() < 0.5 ? -1 : 1;
      const nA: V3 = [0, 0, 0], nB: V3 = [0, 0, 0];
      nA[a] = sa; nA[b] = between(-0.12, 0.12); nA[3 - a - b] = between(-0.12, 0.12);
      nB[b] = sb; nB[a] = between(-0.12, 0.12); nB[3 - a - b] = between(-0.12, 0.12);
      planes.push({ n: unit3(nA), d: 1 - between(0.3, 0.6), fresh: true });
      planes.push({ n: unit3(nB), d: between(-0.15, 0.4), fresh: true });
      pieces = [[...body, planes.length - 2], [...body, planes.length - 1]];
    }
    const faces = pieces.flatMap((use) => polytope(planes, use));
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const f of faces) for (const p of f.loop) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); }
    const fit = [0, 1, 2].map((i) => 2 / (hi[i] - lo[i]));
    const m = meshOf(planes, faces, k);
    // (a draw pads every shape to its largest: one with more faces than SHAPE_TRIANGLES allows is broken again)
    if (m.pos.length / 9 > SHAPE_TRIANGLES[big ? 1 : 0] && attempt < 23) continue;
    out.push(m);
    break;
  }
  return out;
}

/** A shape's faces as triangles fitted to the unit cube, with each corner's face normal and the mean of the normals
 *  that meet at it */
function meshOf(planes: Plane[], faces: { pi: number; loop: V3[] }[], k: number): ShapeMesh {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const f of faces) for (const p of f.loop) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); }
  const fit = [0, 1, 2].map((i) => 2 / (hi[i] - lo[i]));
  const key = (p: V3) => `${p[0].toFixed(4)},${p[1].toFixed(4)},${p[2].toFixed(4)}`;
  const meet = new Map<string, V3>();
  for (const f of faces) for (const p of f.loop) {
    const n = planes[f.pi].n, m0 = meet.get(key(p)) ?? [0, 0, 0];
    meet.set(key(p), [m0[0] + n[0], m0[1] + n[1], m0[2] + n[2]]);
  }
  const m: ShapeMesh = { pos: [], nrm: [], own: [], fresh: [], snrm: [] };
  for (const f of faces) {
    const n = unit3([0, 1, 2].map((i) => planes[f.pi].n[i] / fit[i]) as V3);
    const own = Math.abs((Math.sin((f.pi + 1) * 12.9898 + k * 78.233) * 43758.5453) % 1);
    for (let i = 1; i < f.loop.length - 1; i++) for (const p of [f.loop[0], f.loop[i], f.loop[i + 1]]) {
      m.pos.push(...[0, 1, 2].map((a) => (p[a] - (lo[a] + hi[a]) / 2) * fit[a]));
      m.nrm.push(...n);
      const sm = meet.get(key(p))!;
      m.snrm.push(...unit3([0, 1, 2].map((a) => sm[a] / fit[a]) as V3));
      m.own.push(own);
      m.fresh.push(planes[f.pi].fresh ? 1 : 0);
    }
  }
  return m;
}

/** The chips between the stones (round two; scree.ts draws them near the eye): CHIP_SHAPES small flat flakes, a block
 *  a good deal off square with one or two breaks across it, ten triangles at most (as tetrahedra they stood up as
 *  dark points, a scatter of shards) */
export const CHIP_SHAPES = 4;
export function chipShapes(): ShapeMesh[] {
  let s = 977;
  const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
  const out: ShapeMesh[] = [];
  for (let k = 0; k < CHIP_SHAPES; k++) for (let attempt = 0; attempt < 60; attempt++) {
    const planes: Plane[] = [];
    for (let a = 0; a < 3; a++) for (const sg of [-1, 1]) {
      const n: V3 = [0, 0, 0];
      n[a] = sg;
      n[(a + 1) % 3] = (rnd() - 0.5) * 0.5;
      n[(a + 2) % 3] = (rnd() - 0.5) * 0.5;
      planes.push({ n: unit3(n), d: 0.8 + 0.2 * rnd(), fresh: a !== 1 });
    }
    const cuts = 1 + (rnd() < 0.5 ? 1 : 0);
    for (let c = 0; c < cuts; c++) {
      const az = rnd() * Math.PI * 2, el = (rnd() - 0.5) * 0.9;
      const n = unit3([Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)]);
      planes.push({ n, d: (Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2])) * (0.4 + 0.25 * rnd()), fresh: true });
    }
    const faces = polytope(planes, planes.map((_, i) => i));
    const m = meshOf(planes, faces, k + 40);
    if ((m.pos.length / 9 > 10 || m.pos.length < 9 * 6) && attempt < 59) continue;
    out.push(m);
    break;
  }
  return out;
}

/** a hash of two integers and a salt to 0..1 */
function h2(i: number, j: number, s: number): number {
  let h = (Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** A running box filter of half-width r over a grid, both ways, in place (through tmp). */
function blur(a: Float32Array, nx: number, nz: number, r: number): void {
  const tmp = new Float32Array(a.length);
  const k = 1 / (2 * r + 1);
  for (let j = 0; j < nz; j++) {
    const o = j * nx;
    let s = 0;
    for (let q = -r; q <= r; q++) s += a[o + Math.min(Math.max(q, 0), nx - 1)];
    for (let i = 0; i < nx; i++) {
      tmp[o + i] = s * k;
      s += a[o + Math.min(i + r + 1, nx - 1)] - a[o + Math.max(i - r, 0)];
    }
  }
  for (let i = 0; i < nx; i++) {
    let s = 0;
    for (let q = -r; q <= r; q++) s += tmp[Math.min(Math.max(q, 0), nz - 1) * nx + i];
    for (let j = 0; j < nz; j++) {
      a[j * nx + i] = s * k;
      s += tmp[Math.min(j + r + 1, nz - 1) * nx + i] - tmp[Math.max(j - r, 0) * nx + i];
    }
  }
}

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/** A smooth value noise, 0..1, cells of `cell` metres. */
function vnoise(x: number, z: number, cell: number, salt: number): number {
  const u = x / cell, v = z / cell;
  const i = Math.floor(u), j = Math.floor(v);
  let fu = u - i, fv = v - j;
  fu = fu * fu * (3 - 2 * fu);
  fv = fv * fv * (3 - 2 * fv);
  const a = h2(i, j, salt), b = h2(i + 1, j, salt), c = h2(i, j + 1, salt), d = h2(i + 1, j + 1, salt);
  return a + (b - a) * fu + (c - a) * fv + (a - b - c + d) * fu * fv;
}

/** The drawn ground at a world point of a window: its cell split along the diagonal whose ends are nearer in height, as
 *  the engine's patches split it */
export function windowGround(y: Float32Array, nx: number, nz: number, rect: [number, number, number, number]): (x: number, z: number) => number {
  const dx = (rect[2] - rect[0]) / (nx - 1), dz = (rect[3] - rect[1]) / (nz - 1);
  return (x: number, z: number): number => {
    const u = Math.min(Math.max((x - rect[0]) / dx, 0), nx - 1.001), v = Math.min(Math.max((z - rect[1]) / dz, 0), nz - 1.001);
    const i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j;
    const h00 = y[j * nx + i], h10 = y[j * nx + i + 1], h01 = y[(j + 1) * nx + i], h11 = y[(j + 1) * nx + i + 1];
    if (Math.abs(h00 - h11) <= Math.abs(h10 - h01)) {
      return fx >= fz ? h00 + fx * (h10 - h00) + fz * (h11 - h10) : h00 + fz * (h01 - h00) + fx * (h11 - h01);
    }
    return fx + fz <= 1 ? h00 + fx * (h10 - h00) + fz * (h01 - h00) : h11 + (1 - fx) * (h01 - h11) + (1 - fz) * (h10 - h11);
  };
}

export function screeField(I: ScreeIn): ScreeOut {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const { y, nx, nz, rect } = I;
  const dx = (rect[2] - rect[0]) / (nx - 1);
  const ground = windowGround(y, nx, nz, rect);

  // ---- the field, a metre a cell (every other sample of the window)
  const step = Math.max(1, Math.round(1 / dx));
  const G = step * dx; // metres a cell
  const gx = Math.floor((nx - 1) / step) + 1, gz = Math.floor((nz - 1) / step) + 1;
  const N = gx * gz;
  const h = new Float32Array(N);
  for (let j = 0; j < gz; j++) for (let i = 0; i < gx; i++) h[j * gx + i] = y[j * step * nx + i * step];
  const hs = h.slice();
  blur(hs, gx, gz, 1);
  const S = new Float32Array(N), ux = new Float32Array(N), uz = new Float32Array(N);
  for (let j = 0; j < gz; j++) {
    const j0 = Math.max(j - 1, 0), j1 = Math.min(j + 1, gz - 1);
    for (let i = 0; i < gx; i++) {
      const i0 = Math.max(i - 1, 0), i1 = Math.min(i + 1, gx - 1);
      const ax = (hs[j * gx + i1] - hs[j * gx + i0]) / ((i1 - i0) * G), az = (hs[j1 * gx + i] - hs[j0 * gx + i]) / ((j1 - j0) * G);
      const s = Math.hypot(ax, az);
      S[j * gx + i] = s;
      ux[j * gx + i] = s > 1e-3 ? ax / s : 0;
      uz[j * gx + i] = s > 1e-3 ? az / s : 0;
    }
  }
  // the way up the fall line, held over a few metres (the half-metre ground's facets turn it cell by cell)
  blur(ux, gx, gz, 2);
  blur(uz, gx, gz, 2);
  const face = new Uint8Array(N);
  for (let k = 0; k < N; k++) face[k] = S[k] > 1.25 && h[k] > I.dry ? 1 : 0;
  const rough = h.slice();
  blur(rough, gx, gz, 3);
  for (let k = 0; k < N; k++) rough[k] = Math.abs(h[k] - rough[k]);

  // the cover, read at a world point (bilinear on its 0.5 m texels), and the maquis held over 5 m
  const cov = I.cover, sh = I.sheet;
  const coverAt = (x: number, z: number, ch: number): number => {
    const xs = x + I.L / 2, zs = I.W / 2 - z;
    const u = Math.min(Math.max((xs - sh.x0) / sh.cell, 0), cov.w - 1.001), v = Math.min(Math.max((zs - sh.z0) / sh.cell, 0), cov.h - 1.001);
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const at = (a: number, b: number) => cov.data[((j + b) * cov.w + i + a) * 4 + ch];
    return ((at(0, 0) * (1 - fu) + at(1, 0) * fu) * (1 - fv) + (at(0, 1) * (1 - fu) + at(1, 1) * fu) * fv) / 255;
  };
  const veg = new Float32Array(N), wall = new Float32Array(N);
  for (let j = 0; j < gz; j++) for (let i = 0; i < gx; i++) {
    const x = rect[0] + i * G, z = rect[1] + j * G;
    veg[j * gx + i] = coverAt(x, z, 0);
    wall[j * gx + i] = coverAt(x, z, 2);
  }
  const vegNear = veg.slice();
  blur(vegNear, gx, gz, 2);

  // the road: every station's width and a metre for its parapets, verges and cut, on the field's cells
  const road = new Uint8Array(N);
  for (const chain of I.road) for (const st of chain) {
    const x = st[0] - I.L / 2, z = I.W / 2 - st[1], r = st[2] / 2 + 1.2;
    const i0 = Math.max(0, Math.floor((x - r - rect[0]) / G)), i1 = Math.min(gx - 1, Math.ceil((x + r - rect[0]) / G));
    const j0 = Math.max(0, Math.floor((z - r - rect[1]) / G)), j1 = Math.min(gz - 1, Math.ceil((z + r - rect[1]) / G));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const ex = rect[0] + i * G - x, ez = rect[1] + j * G - z;
      if (ex * ex + ez * ez <= r * r) road[j * gx + i] = 1;
    }
  }
  /** the road at a point, by its nearest cell (a cell is a metre: the margin covers the rounding) */
  const onRoad = (x: number, z: number) => {
    const i = Math.round((x - rect[0]) / G), j = Math.round((z - rect[1]) / G);
    return i < 0 || j < 0 || i >= gx || j >= gz ? true : road[j * gx + i] === 1;
  };

  // ---- the apron: from each gentle cell up its fall line to the first face, 40 m at most
  const MARCH = 40;
  const apron = new Float32Array(N), toe = new Float32Array(N), drop = new Float32Array(N);
  let apronM2 = 0;
  for (let j = 0; j < gz; j++) for (let i = 0; i < gx; i++) {
    const k = j * gx + i;
    if (h[k] <= I.dry || S[k] > 1.05 || face[k]) continue;
    let ax = ux[k], az = uz[k];
    const n = Math.hypot(ax, az);
    if (n < 0.2) continue; // level ground: no fall line to look up
    ax /= n; az /= n;
    let dist = -1;
    for (let s = 1; s <= MARCH; s++) {
      const si = Math.round(i + (ax * s) / G), sj = Math.round(j + (az * s) / G);
      if (si < 0 || sj < 0 || si >= gx || sj >= gz) break;
      if (face[sj * gx + si]) { dist = s; break; }
    }
    if (dist < 0) continue;
    const ti = Math.min(Math.max(Math.round(i + (ax * (dist + 12)) / G), 0), gx - 1), tj = Math.min(Math.max(Math.round(j + (az * (dist + 12)) / G), 0), gz - 1);
    const d = Math.min(Math.max(h[tj * gx + ti] - h[k], 0), 80);
    if (d < 2.5) continue; // a step, not a face
    const reach = 0.45 * d + 4;
    // (it rests where the ground is gentler than its angle of repose, about 35 degrees, and none past 46)
    const rest = Math.min(Math.max((1.05 - S[k]) / 0.35, 0), 1);
    apron[k] = Math.exp(-dist / reach) * rest * Math.min(1, (d - 2.5) / 4);
    toe[k] = Math.min(dist / (1.6 * reach), 1);
    drop[k] = d;
    if (apron[k] > 0.3) apronM2 += G * G;
  }

  // ---- the stones
  const tnx = Math.ceil((rect[2] - rect[0]) / TILE), tnz = Math.ceil((rect[3] - rect[1]) / TILE);
  const lists: number[][] = Array.from({ length: tnx * tnz }, () => []);
  const all: number[] = [];
  let gravel = 0, cobbles = 0, blocks = 0;
  const tones = I.tones, tw = tones.w / 2;
  const toneAt = (x: number, z: number): [number, number, number] => {
    const xs = x + I.L / 2, zs = I.W / 2 - z;
    const u = Math.min(Math.max((xs - sh.x0) / I.toneCell, 0), tw - 1.001), v = Math.min(Math.max((zs - sh.z0) / I.toneCell, 0), tones.h - 1.001);
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const out: [number, number, number] = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      const at = (a: number, b: number) => srgbToLinear(tones.data[((j + b) * tones.w + i + a) * 4 + c] / 255);
      out[c] = ((at(0, 0) * (1 - fu) + at(1, 0) * fu) * (1 - fv) + (at(0, 1) * (1 - fu) + at(1, 1) * fu) * fv) * I.grade[c];
    }
    return out;
  };
  /** Poisson count for a mean, from a uniform */
  const poisson = (lambda: number, u: number) => {
    if (lambda <= 0) return 0;
    let p = Math.exp(-lambda), c = p, n = 0;
    while (u > c && n < 64) { n++; p *= lambda / n; c += p; }
    return n;
  };
  /** a size between a and b, its density as r^-alpha */
  const powerSize = (a: number, b: number, alpha: number, u: number) => {
    const e = 1 - alpha;
    return Math.pow(Math.pow(a, e) + u * (Math.pow(b, e) - Math.pow(a, e)), 1 / e);
  };
  const keepOut = I.keepOut;
  const q = [0, 0, 0, 1];
  const mulQ = (a: number[], b: number[]) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
  const axisQ = (x: number, yy: number, z: number, ang: number) => {
    const s = Math.sin(ang / 2);
    return [x * s, yy * s, z * s, Math.cos(ang / 2)];
  };

  // the sun's way down over the ground (for each stone's shadow)
  const sunH = Math.hypot(I.sun[0], I.sun[2]);
  const downX = sunH > 1e-6 ? -I.sun[0] / sunH : 0, downZ = sunH > 1e-6 ? -I.sun[2] / sunH : 0, tanSun = I.sun[1] / Math.max(sunH, 1e-6);

  /** a stone's tint where it lies (place, and an extra stone without its own) */
  /** the bare ground's luminance where tintOf last looked */
  let lastGround = 0.3;
  const tintOf = (x: number, z: number, kind: 0 | 1 | 2, u1: number, u3: number, u5: number): [number, number, number] => {
    // its tint: halfway from the bare ground's tone here to the cape's limestone as his photographs show it (rock.ts:
    // the faces they fell from), a little paler or darker each, some greyer and some warmer; a few weathered darker
    // (on the orthophoto's black shore, the flight's shade under the cliffs, its tone is no stone's: the median bare
    // limestone's there, as ground.ts gives such ground rock.ts's stone)
    let base = toneAt(x, z);
    const lum = 0.2126 * base[0] / I.grade[0] + 0.7152 * base[1] / I.grade[1] + 0.0722 * base[2] / I.grade[2];
    if (lum < 0.11) {
      const k = Math.min(1, (0.11 - lum) / 0.06);
      base = base.map((v, c) => v + (0.23 * I.grade[c] * [1.04, 1, 0.94][c] - v) * k) as [number, number, number];
    }
    // (the gravel a little darker: a chip's lit face is all its face, and at the larger stones' tone they read as white
    // slivers on the bed; site-1ust)
    // (four fifths of the way to the cliffs' own pale limestone, as the faces above them show it: at a half the stones on
    // the brown earth read as chocolate under the pale crag they fell from; the lane's own look, November 7)
    // (site-tnw2: and that limestone the cliffs' own, as rock.ts draws their faces: its weathered grey, FACE_GREY, whose
    // blue is held down so that the dome's blue sky brings it to his warm grey. At 0.43 0.41 0.36 the stones' tops read
    // blue-grey beside the cliff and their lit sides cream; here nine tenths of the way to its hue a little over the
    // ground's value, LIME_HUE, paler or darker each by less)
    const pale = I.oldTones ? (u5 < 0.14 ? 0.8 + 0.1 * u3 : 0.92 + 0.22 * u3) * (kind === 0 ? 0.86 : 1)
      : (u5 < 0.14 ? 0.82 + 0.1 * u3 : 0.92 + 0.16 * u3) * (kind === 0 ? 0.92 : 1);
    const warm = I.oldTones ? 0.94 + 0.12 * u1 : 0.97 + 0.06 * u1;
    const groundLum = 0.2126 * base[0] + 0.7152 * base[1] + 0.0722 * base[2];
    lastGround = groundLum;
    // (and a block at the ground's own value, its grey: a little over it, in the low sun, they read as white cubes)
    const value = Math.min(Math.max(groundLum * (kind === 2 && !I.oldBig ? 1.02 : LIME_OVER), LIME_VALUE[0]), LIME_VALUE[1]);
    const lime = I.oldTones ? [0.43, 0.41, 0.36] : LIME_HUE.map((v) => v * value);
    const toward = I.oldTones ? 0.8 : 0.9;
    const mixd = (c: number) => (base[c] + (lime[c] - base[c]) * toward) * pale;
    return [Math.min(mixd(0) * warm, 0.62), Math.min(mixd(1), 0.6), Math.min(mixd(2) / warm, 0.55)];
  };

  // how much of its height may cast (scree.ts, site-vrd5): a stone's shadow is to lie round it, CAST_HEIGHTS times its
  // height at most, and none further down the sun's way. Marched down the sun's way over the ground: at each step the
  // sun's ray from that ground passes the stone at u over its foot, so a caster h high shades it where u < h; held
  // under the least u past the reach, a stone shades nothing beyond it (from a crest, nothing on the face beyond that
  // the sun grazes, where the ground's own shadow is lost at the map's bias)
  const pressOf = (x: number, z: number, g0: number, cy: number, sy: number): number => {
    let press = 1;
    if (sunH > 0.02) {
      const top = cy - g0 + sy, reachS = CAST_HEIGHTS * top;
      let least = Infinity;
      for (let st = 1; st <= MARCH_STEPS; st++) {
        const sd = st * MARCH_STEP;
        if (sd <= reachS) continue;
        least = Math.min(least, ground(x + downX * sd, z + downZ * sd) - g0 + sd * tanSun);
      }
      press = Math.min(Math.max((least - I.castMargin) / top, 0), 1);
    }
    return press;
  };

  const place = (x: number, z: number, r: number, kind: 0 | 1 | 2, salt: number) => {
    if (onRoad(x, z)) return;
    for (const [kx, kz, kr] of keepOut) if ((x - kx) ** 2 + (z - kz) ** 2 < (kr + r) ** 2) return;
    // none on the maquis or the walls at the stone's own place (a big one: round its outline too)
    if (coverAt(x, z, 0) > 0.3 || coverAt(x, z, 2) > 0.3) return;
    if (r > 0.25 && (coverAt(x + r, z, 0) > 0.45 || coverAt(x - r, z, 0) > 0.45 || coverAt(x, z + r, 0) > 0.45 || coverAt(x, z - r, 0) > 0.45)) return;
    const g0 = ground(x, z);
    if (g0 <= I.dry) return;
    // the ground's normal over the stone's own width
    const e = Math.max(0.5, r);
    const gxp = ground(x + e, z), gxm = ground(x - e, z), gzp = ground(x, z + e), gzm = ground(x, z - e);
    let nX = -(gxp - gxm) / (2 * e), nY = 1, nZ = -(gzp - gzm) / (2 * e);
    const nl = Math.hypot(nX, nY, nZ);
    nX /= nl; nY /= nl; nZ /= nl;
    if (nY < 0.62) return; // steeper than about 52 degrees: nothing stays
    // (round two: and none on ground steeper than about 40 degrees, a little past scree's angle of repose: a lone block on
    // his rock's steep lit flank read as pasted on; ?screebig=old as round one)
    if (!I.oldBig && nY < 0.77) return;
    // how far the ground under its outline stands off the plane through its centre (sunk by the most of it)
    const off = Math.max(
      Math.abs(gxp - (g0 + (gxp - gxm) / 2)), Math.abs(gzp - (g0 + (gzp - gzm) / 2)),
      Math.abs(gxm - (g0 - (gxp - gxm) / 2)), Math.abs(gzm - (g0 - (gzp - gzm) / 2)),
    ) * Math.min(1, r / e);
    const u1 = h2(Math.floor(x * 97.3), Math.floor(z * 89.1), salt + 1), u2 = h2(Math.floor(x * 61.7), Math.floor(z * 73.9), salt + 2);
    const u3 = h2(Math.floor(x * 43.1), Math.floor(z * 37.7), salt + 3), u4 = h2(Math.floor(x * 29.9), Math.floor(z * 53.3), salt + 4);
    const u5 = h2(Math.floor(x * 17.3), Math.floor(z * 23.1), salt + 5);
    // the half-sizes: limestone breaks along its beds, so most are tabular, the blocks less so
    // its turn: a shape at any yaw, most lying on their broad face (a few degrees off), a tenth tipped up to 35, and
    // those thicker (a thin slab on its edge caught the low sun as a white sliver: the lane's own look, November 7)
    const yaw = u3 * Math.PI * 2;
    const tipped = u4 < 0.1;
    // (the blocks chunkier: as slabs half as thick as long, a metre across, they read as paving dropped on the slope;
    // site-1ust, the proxy of November 7)
    // (site-tnw2: and the new shapes' chips and cobbles a little thicker: a thin one on its side caught the low sun as a
    // cream sliver)
    const thick = I.oldShapes ? 0 : 0.08;
    const sx = r, sz = r * (0.55 + 0.45 * u1), sy = r * (kind === 2 ? 0.62 + 0.3 * u2 : tipped ? 0.62 + 0.28 * u2 : kind === 0 ? 0.5 + thick + 0.35 * u2 : 0.42 + thick + 0.38 * u2);
    const tilt = tipped ? 0.15 + 0.25 * u5 : 0.14 * (u5 - 0.5);
    const ta = u1 * Math.PI * 2;
    let rq = mulQ(axisQ(0, 1, 0, yaw), axisQ(Math.cos(ta), 0, Math.sin(ta), tilt));
    // upside down: another shape (not the new blocks, whose notch is a step down from the top)
    if (u2 < 0.5 && (I.oldShapes || r < GRAVEL_R)) rq = mulQ(rq, axisQ(1, 0, 0, Math.PI));
    // onto the slope: the shortest turn from up to the normal
    const ax = nZ, az = -nX, s = Math.hypot(ax, az);
    const align = s > 1e-5 ? axisQ(ax / s, 0, az / s, Math.acos(Math.min(1, nY))) : [0, 0, 0, 1];
    rq = mulQ(align, rq);
    q[0] = rq[0]; q[1] = rq[1]; q[2] = rq[2]; q[3] = rq[3];
    // sunk a quarter to two fifths of its height (tipped ones deeper), and by what the ground under it stands off
    // (round two, the proxy's third walk: from the first view the largest stood as pale cubes at the cliff's lip and on
    // the slope to the right; now a block is sunk a third of its height and more, as a fallen block beds itself)
    const sink = kind === 2 ? (I.oldBig ? 0.16 + 0.12 * u4 : 0.33 + 0.1 * u4) : (tipped ? 0.32 : 0.22) + 0.12 * u4;
    const lift = sy * (1 - 2 * sink) - off * 0.8;
    const cx = x + nX * lift, cy = g0 + nY * lift, cz = z + nZ * lift;
    const [tr, tg, tb] = tintOf(x, z, kind, u1, u3, u5);
    // (the gravel's chips from the small shapes, the cobbles' and blocks' from the large: scree.ts draws them apart)
    const pick = u2 * 7.31 % 1;
    const shape = I.oldShapes ? Math.min(SHAPES_OLD - 1, Math.floor(pick * SHAPES_OLD))
      : r < GRAVEL_R ? Math.min(SHAPES_SMALL - 1, Math.floor(pick * SHAPES_SMALL)) : SHAPES_SMALL + Math.min(SHAPES_BIG - 1, Math.floor(pick * SHAPES_BIG));
    // (the seed's whole part is the shape, its fraction how far the centre stands over the ground, in half-heights)
    const seed = shape + Math.min(0.999, Math.max(0, lift / sy));
    const press = pressOf(x, z, g0, cy, sy);
    const at = all.length / STRIDE;
    // (iE.y, negative: the value a stone takes when it is a few px across, the bare ground's own a tenth over: from the
    // first view the small cobbles at their own a little over it, their lit facets pale, read as specks; FAR_VALUE)
    const far = I.oldFar ? 0 : -Math.min(Math.max(lastGround * FAR_OVER, LIME_VALUE[0] * 0.8), LIME_VALUE[1]);
    // (iE.z, negative: how far the ground falls away about it, 0 to 1, the most of eight ways at 1 and 2 m below its
    // own plane; a stone on a crest or a lip shows its foot, which is not then shut in by the ground: scree.ts, round
    // three, his rock view's crest stone)
    let fall = 0;
    for (const dd of [1, 2]) for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4, ex = Math.cos(a) * dd, ez = Math.sin(a) * dd;
      fall = Math.max(fall, (g0 - (nX / nY) * ex - (nZ / nY) * ez - ground(x + ex, z + ez)) / dd);
    }
    const open = I.oldBounce ? 0 : -Math.min(Math.max((fall - 0.08) / 0.4, 0), 1);
    all.push(cx, cy, cz, nX, q[0], q[1], q[2], q[3], sx, sy, sz, nZ, tr, tg, tb, seed, press, far, open, 0);
    const ti = Math.min(tnx - 1, Math.max(0, Math.floor((x - rect[0]) / TILE))), tj = Math.min(tnz - 1, Math.max(0, Math.floor((z - rect[1]) / TILE)));
    lists[tj * tnx + ti].push(at);
    if (kind === 0) gravel++; else if (kind === 1) cobbles++; else blocks++;
  };

  const D = I.density;
  /** the gravel between the stones, by field cell: the aprons whole, the bare ground's loose stones a little */
  const bedF = new Float32Array(N);
  for (let j = 0; j < gz; j++) for (let i = 0; i < gx; i++) {
    const k = j * gx + i;
    if (h[k] <= I.dry || road[k] || face[k] || veg[k] > 0.6 || wall[k] > 0.5) continue;
    const x0 = rect[0] + (i - 0.5) * G, z0 = rect[1] + (j - 0.5) * G;
    // the bare ground's stones: a few everywhere, more where the rock is broken, in drifts; less by the maquis
    const kept = Math.min(Math.max((0.6 - vegNear[k]) / 0.45, 0), 1) * (1 - Math.min(1, wall[k] * 2));
    if (kept <= 0) continue;
    const cl = (0.3 + 0.7 * Math.min(Math.max((rough[k] - 0.08) / 0.45, 0), 1)) * Math.min(Math.max((1.15 - S[k]) / 0.4, 0), 1);
    const drift = 0.25 + 1.5 * vnoise(x0, z0, 5.5, 11) * vnoise(x0, z0, 17, 12) * 1.6;
    const A = apron[k], t = toe[k];
    const C = cl * kept * drift;
    const Ak = A * kept * (0.55 + 0.45 * drift);
    // (the aprons a third again as thick as at first: a scree is stones on stones, and at the first counts they lay apart
    // on the bed, site-1ust)
    const lg = D * (15 * Ak * (1 - 0.6 * t) + 0.32 * C);
    const lc = D * (5.6 * Ak * (0.55 + 0.7 * t) + 0.12 * C);
    const lb = D * (0.38 * Math.sqrt(Ak) * (0.15 + 0.85 * t) * (A > 0.04 ? 1 : 0) + 0.008 * C);
    bedF[k] = Math.min(1, 1.7 * A * kept + 0.22 * Math.min(C, 1));
    // (the largest 0.42 m: at 0.6, a metre and more across, the proxy read them from close by as "car-sized slabs")
    const bigMax = 0.3 + 0.12 * Math.min(drop[k] / 30, 1) * (0.5 + 0.5 * t);
    const alpha = 2.7 - 1.0 * t * Math.min(1, A * 3);
    const kinds: [number, number, number, 0 | 1 | 2][] = [[lg, 0.035, 0.085, 0], [lc, 0.085, 0.22, 1], [lb, 0.22, Math.max(0.3, bigMax), 2]];
    for (const [lambda, a, b, kind] of kinds) {
      const n = poisson(lambda, h2(i, j, 31 + kind));
      for (let m = 0; m < n; m++) {
        const px = x0 + h2(i, j, 100 + kind * 16 + m * 3) * G, pz = z0 + h2(i, j, 101 + kind * 16 + m * 3) * G;
        const r = powerSize(a, b, alpha, h2(i, j, 102 + kind * 16 + m * 3));
        place(px, pz, r, kind, 1000 + kind * 7 + m);
      }
    }
  }

  // ---- the caller's own stones (ScreeExtra), wedged into ground as steep as each allows
  /** the field's own stones, before the caller's */
  const own = all.length / STRIDE;
  let extra = 0;
  /** v turned by the quaternion qq */
  const turn = (qq: number[], v: [number, number, number]): [number, number, number] => {
    const [vx, vy, vz] = v, [qx, qy, qz, qw] = qq;
    const tx = 2 * (qy * vz - qz * vy), ty = 2 * (qz * vx - qx * vz), tz = 2 * (qx * vy - qy * vx);
    return [vx + qw * tx + (qy * tz - qz * ty), vy + qw * ty + (qz * tx - qx * tz), vz + qw * tz + (qx * ty - qy * tx)];
  };
  /** where a stone's underside is tested against the ground: its corners (a little in: the shapes are broken at them),
   *  its edges' middles and its middle, in its half-sizes */
  const UNDER: [number, number][] = [[-0.85, -0.85], [0.85, -0.85], [-0.85, 0.85], [0.85, 0.85], [0, -1], [0, 1], [-1, 0], [1, 0], [0, 0]];
  (I.extra ?? []).forEach((e, n) => {
    const { x, z, r } = e;
    const g0 = ground(x, z);
    if (g0 <= I.dry) return;
    const w = Math.max(0.5, r);
    const gxp = ground(x + w, z), gxm = ground(x - w, z), gzp = ground(x, z + w), gzm = ground(x, z - w);
    let nX = -(gxp - gxm) / (2 * w), nY = 1, nZ = -(gzp - gzm) / (2 * w);
    const nl = Math.hypot(nX, nY, nZ);
    nX /= nl; nY /= nl; nZ /= nl;
    if (nY < e.minUp) return;
    const u1 = h2(Math.floor(x * 97.3), Math.floor(z * 89.1), 7001 + n), u2 = h2(Math.floor(x * 61.7), Math.floor(z * 73.9), 7002 + n);
    const u3 = h2(Math.floor(x * 43.1), Math.floor(z * 37.7), 7003 + n), u5 = h2(Math.floor(x * 17.3), Math.floor(z * 23.1), 7005 + n);
    const sx = r, sy = r * e.h, sz = r * e.d;
    // its turn: its yaw, a few degrees' tilt, then leant from upright toward the slope by its share
    const ta = u1 * Math.PI * 2;
    let rq = mulQ(axisQ(0, 1, 0, e.yaw), axisQ(Math.cos(ta), 0, Math.sin(ta), 0.12 * (u5 - 0.5)));
    const ax = nZ, az = -nX, s = Math.hypot(ax, az);
    if (s > 1e-5) rq = mulQ(axisQ(ax / s, 0, az / s, Math.acos(Math.min(1, nY)) * e.lean), rq);
    // wedged: set down until no point of its underside stands off the ground, then sunk by its share of a half-height
    let cy = Infinity;
    for (const [a, b] of UNDER) {
      const o = turn(rq, [a * sx, -sy, b * sz]);
      cy = Math.min(cy, ground(x + o[0], z + o[2]) - o[1]);
    }
    cy -= e.sink * sy;
    // (how far its centre stands over the ground's plane, in half-heights: its foot's shade and its contact, scree.ts)
    const lift = Math.min(0.999, Math.max(0, ((cy - g0) * nY) / sy));
    const kind: 0 | 1 | 2 = r < GRAVEL_R ? 0 : r < 0.22 ? 1 : 2;
    const pick = u2 * 7.31 % 1;
    const shape = I.oldShapes ? Math.min(SHAPES_OLD - 1, Math.floor(pick * SHAPES_OLD))
      : r < GRAVEL_R ? Math.min(SHAPES_SMALL - 1, Math.floor(pick * SHAPES_SMALL)) : SHAPES_SMALL + Math.min(SHAPES_BIG - 1, Math.floor(pick * SHAPES_BIG));
    const [tr, tg, tb] = e.tint ?? tintOf(x, z, kind, u1, u3, u5);
    const press = pressOf(x, z, g0, cy, sy);
    const at = all.length / STRIDE;
    all.push(x, cy, z, nX, rq[0], rq[1], rq[2], rq[3], sx, sy, sz, nZ, tr, tg, tb, shape + lift, press, 0, e.cast, e.lichen);
    const ti = Math.min(tnx - 1, Math.max(0, Math.floor((x - rect[0]) / TILE))), tj = Math.min(tnz - 1, Math.max(0, Math.floor((z - rect[1]) / TILE)));
    lists[tj * tnx + ti].push(at);
    extra++;
  });

  // ---- the bed, a metre a texel over the cover sheet's rect (softened a cell; none where nothing may lie)
  blur(bedF, gx, gz, 1);
  const [bnx, bnz] = bedSize(sh);
  const bed = new Uint8Array(bnx * bnz);
  for (let j = 0; j < bnz; j++) for (let i = 0; i < bnx; i++) {
    const x = sh.x0 + i * BED_CELL - I.L / 2, z = I.W / 2 - (sh.z0 + j * BED_CELL);
    const fi = (x - rect[0]) / G, fj = (z - rect[1]) / G;
    if (fi < 0 || fj < 0 || fi > gx - 1 || fj > gz - 1) continue;
    const i0 = Math.min(Math.floor(fi), gx - 2), j0 = Math.min(Math.floor(fj), gz - 2), u = fi - i0, v = fj - j0;
    const k = j0 * gx + i0;
    const b = (bedF[k] * (1 - u) + bedF[k + 1] * u) * (1 - v) + (bedF[k + gx] * (1 - u) + bedF[k + gx + 1] * u) * v;
    bed[j * bnx + i] = Math.round(Math.min(1, b) * 255);
  }

  // ---- (round four, TONE2) the field's own stones where the grit lies (the proxy's fourth walk of November 7: on the
  // pale grit the stones read darker than their own ground, charcoal chunks on cool grey): the same limestone as the
  // grit about them, at its own value times GRIT_STONE and a little warmer, each its own a little paler or darker (a
  // tenth weathered darker; the gravel a shade under), by the grit's weight where it lies; and a stone a few px across
  // there at four fifths of the grit's own value (FAR_GRIT). The caller's own stones as they were.
  if (I.tone2) for (let s = 0; s < own; s++) {
    const o = s * STRIDE, x = all[o], z = all[o + 2];
    const fi = Math.min(Math.max((x - rect[0]) / G, 0), gx - 1.001), fj = Math.min(Math.max((z - rect[1]) / G, 0), gz - 1.001);
    const i0 = Math.floor(fi), j0 = Math.floor(fj), u = fi - i0, v = fj - j0, k0 = j0 * gx + i0;
    const b = (bedF[k0] * (1 - u) + bedF[k0 + 1] * u) * (1 - v) + (bedF[k0 + gx] * (1 - u) + bedF[k0 + gx + 1] * u) * v;
    const w = gritWeight(b);
    if (w <= 0.001) continue;
    const gr = gritOver(toneAt(x, z));
    const uv = h2(Math.floor(x * 131.7), Math.floor(z * 113.3), 4401);
    const ownV = (uv < 0.1 ? 0.8 + 0.8 * uv : 0.92 + 0.16 * (uv - 0.1) / 0.9) * (all[o + 8] < GRAVEL_R ? 0.95 : 1) * GRIT_STONE;
    for (let c = 0; c < 3; c++) all[o + 12 + c] += (gr[c] * ownV * STONE_WARM[c] - all[o + 12 + c]) * w;
    if (!I.oldFar) {
      const far = -all[o + 17], gl = 0.2126 * gr[0] + 0.7152 * gr[1] + 0.0722 * gr[2];
      all[o + 17] = -(far + (gl * FAR_GRIT - far) * w);
    }
  }

  // ---- by tile, the largest first
  const count = all.length / STRIDE;
  const data = new Float32Array(count * STRIDE);
  const tiles = new Int32Array(tnx * tnz * 2);
  const box = new Float32Array(tnx * tnz * 3);
  let w = 0;
  for (let t = 0; t < lists.length; t++) {
    const l = lists[t];
    l.sort((a, b) => all[b * STRIDE + 8] - all[a * STRIDE + 8]);
    tiles[t * 2] = w;
    tiles[t * 2 + 1] = l.length;
    let lo = Infinity, hi = -Infinity, rmax = 0;
    for (const s of l) {
      const o = s * STRIDE;
      for (let c = 0; c < STRIDE; c++) data[w * STRIDE + c] = all[o + c];
      const r = all[o + 8];
      lo = Math.min(lo, all[o + 1] - r);
      hi = Math.max(hi, all[o + 1] + r);
      rmax = Math.max(rmax, r);
      w++;
    }
    box[t * 3] = l.length ? lo : 0;
    box[t * 3 + 1] = l.length ? hi : 0;
    box[t * 3 + 2] = rmax;
  }
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    data, tiles, box, grid: { x0: rect[0], z0: rect[1], nx: tnx, nz: tnz, size: TILE },
    stats: { stones: count, gravel, cobbles, blocks, apronM2, ms: Math.round(t1 - t0), extra },
    bed,
  };
}
