// The cliff's face as meshes (cliff.ts calls these): the sheet make_face.py designed (face-<cut>.bin, .json), built at
// three levels of detail in chunks along each wall, with the relief under a metre that the field cannot hold.
//
// The field. Each wall is a reference line with a station every metre (its seaward normal, the rows the sheet
// spans, the beach in front, the brink and the cap, how far the cliff's shadow reaches out on the beach, the
// units' heights); for every station and every row of 0.25 m the sheet's offset along the normal. A point of
// the face is the station's point plus the normal times the offset (and relief), at the row's height.
//
// Levels. A chunk is 24 m of wall over all the rows it spans. Level 0 has a column every 0.3 m and a row every
// 0.25 m (ledges, notches, the cave's lip and the gully walls in the geometry); level 1 every 0.6 by 0.5 m;
// level 2 every 1.2 by 1 m (always there: the far view, and the collision proxy). A chunk takes level 0 within
// RANGE[0] metres of the camera and level 1 within RANGE[1]; every vertex carries where the next level down puts
// it, and slides there as its own distance nears the range's end (CDLOD's morph: Strugar 2009), so a chunk that
// changes level does not pop and two neighbours at different levels meet without a crack.
//
// Relief under the field's metre (built here, per level, so a coarse level never draws what it cannot hold):
// the beds, each a little proud or a little back of the next (hard plates stand out, soft beds are notched),
// coming and going along the wall; vertical joints; lumps a few metres across; pits in the burrowed band. All of
// it fades out at the cut planes (where the sheet lies on the bake's wall).
import { BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute } from 'three/webgpu';

export const STATION_FIELDS = ['x', 'z', 'nx', 'nz', 'y_lo', 'y_hi', 'y_ground', 'y_brink', 'y_cap', 'shade_m', 'wet_m', 'photo', 'talus_top', 'fade', 'y_grey', 'y_pale', 'bed_a', 'bed_b', 'bed_c', 'o_foot'] as const;
const NF = STATION_FIELDS.length;
const F = Object.fromEntries(STATION_FIELDS.map((k, i) => [k, i])) as Record<(typeof STATION_FIELDS)[number], number>;

export interface FaceMeta {
  cut: string;
  rows: { y0: number; dy: number; n: number };
  station_fields: string[];
  walls: { name: string; stations: number; station_offset: number; offsets_offset: number; kind_offset: number; gullies: { s: number; half: number; depth: number; down: number }[]; photo_s: number[] | null; occ?: { offset: number; y0: number; dy: number; n: number }; stain?: { s0: number; ds: number; ns: number; y0: number; dy: number; ny: number; offset: number; channels?: string[] }; slots?: FaceSlot[] }[];
  features: { name: string; wall: string; s: number; half: number; y0: number; y1: number }[];
  colliders?: number[][];
}

export interface Wall {
  name: string;
  index: number;
  n: number;
  st: Float32Array;
  off: Int16Array;
  kind: Uint8Array;
  rows: { y0: number; dy: number; n: number };
  /** (round four, cliffs) What the face's relief leaves it of the sky and of the beach, per station and every occRows.dy
   *  up (make_face.py's occlusion), 0..255 in pairs; null in older data. */
  occ: Uint8Array | null;
  occRows: { y0: number; dy: number; n: number } | null;
  /** The photographed marks on this wall: seep stains, flowstone, green ledges (s, half, y0, y1). */
  marks: { kind: 'seep' | 'flow' | 'green' | 'alcove'; s: number; half: number; y0: number; y1: number }[];
}

export function readWalls(meta: FaceMeta, buf: ArrayBuffer): Wall[] {
  return meta.walls.map((w, index) => {
    const marks: Wall['marks'] = [];
    for (const f of meta.features) {
      if (f.wall !== w.name) continue;
      const kind = /flowstone/.test(f.name) ? 'flow' : /seep/.test(f.name) ? 'seep' : /green on face|green ledges/.test(f.name) ? 'green' : /^alcove/.test(f.name) ? 'alcove' : null;
      if (kind) marks.push({ kind, s: f.s, half: f.half, y0: f.y0, y1: f.y1 });
    }
    return {
      name: w.name,
      index,
      n: w.stations,
      st: new Float32Array(buf, w.station_offset, w.stations * NF),
      off: new Int16Array(buf, w.offsets_offset, w.stations * meta.rows.n),
      kind: new Uint8Array(buf, w.kind_offset, w.stations * meta.rows.n),
      rows: meta.rows,
      occ: w.occ ? new Uint8Array(buf, w.occ.offset, w.stations * w.occ.n * 2) : null,
      occRows: w.occ ? { y0: w.occ.y0, dy: w.occ.dy, n: w.occ.n } : null,
      marks,
    };
  });
}

/** A station field at a fractional station (linear). */
export function field(w: Wall, s: number, k: number): number {
  const i = Math.max(0, Math.min(w.n - 1, s));
  const i0 = Math.min(w.n - 2, Math.floor(i));
  const f = i - i0;
  return w.st[i0 * NF + k] * (1 - f) + w.st[(i0 + 1) * NF + k] * f;
}
export const FIELD = F;

/** The sheet's offset at (s, y), metres along the normal (bilinear in the field). */
function offsetAt(w: Wall, s: number, y: number): number {
  const { y0, dy, n } = w.rows;
  const i = Math.max(0, Math.min(w.n - 1, s));
  const i0 = Math.min(w.n - 2, Math.floor(i));
  const fi = i - i0;
  const r = Math.max(0, Math.min(n - 1, (y - y0) / dy));
  const r0 = Math.min(n - 2, Math.floor(r));
  const fr = r - r0;
  const a = w.off[i0 * n + r0] * (1 - fr) + w.off[i0 * n + r0 + 1] * fr;
  const b = w.off[(i0 + 1) * n + r0] * (1 - fr) + w.off[(i0 + 1) * n + r0 + 1] * fr;
  return (a * (1 - fi) + b * fi) * 0.01;
}

/** (round four, cliffs) The occlusion at (s, y), channel 0 the sky, 1 the beach (bilinear; 1 where there is none). */
function occAt(w: Wall, s: number, y: number, ch: number): number {
  if (!w.occ || !w.occRows) return 1;
  const { y0, dy, n } = w.occRows;
  const i = Math.max(0, Math.min(w.n - 1, s));
  const i0 = Math.min(w.n - 2, Math.floor(i));
  const fi = i - i0;
  const r = Math.max(0, Math.min(n - 1, (y - y0) / dy));
  const r0 = Math.min(n - 2, Math.floor(r));
  const fr = r - r0;
  const o = w.occ;
  const a = o[(i0 * n + r0) * 2 + ch] * (1 - fr) + o[(i0 * n + r0 + 1) * 2 + ch] * fr;
  const b = o[((i0 + 1) * n + r0) * 2 + ch] * (1 - fr) + o[((i0 + 1) * n + r0 + 1) * 2 + ch] * fr;
  return (a * (1 - fi) + b * fi) / 255;
}

/** (round five, faces4) The face's occlusion as one texture for the material to read per pixel at (s, y): the walls
 *  stacked up (each its occ rows and two rows of open sky between), red the sky, green the beach, blue how far
 *  (0.05 m a step, 12.75 m at most) under the nearest overhang above (the sheet above standing 0.3 m or more in front
 *  within 12 m). Read per vertex the occlusion's 1 m texel was drawn again at the level's own spacing (0.6 and 1.2 m
 *  at 100 and 300 m) and its soft ramps were the soft grid's dark bars and bands (faces4's cause). Null when the walls'
 *  occ rows differ. */
export interface OccMap { data: Uint8Array; width: number; height: number; stride: number; y0: number; dy: number; n: number }
export function occMap(walls: Wall[]): OccMap | null {
  const r0 = walls[0]?.occRows;
  if (!r0 || walls.some((w) => !w.occ || !w.occRows || w.occRows.n !== r0.n || w.occRows.y0 !== r0.y0 || w.occRows.dy !== r0.dy)) return null;
  const width = Math.max(...walls.map((w) => w.n));
  const stride = r0.n + 2;
  const height = stride * walls.length;
  const data = new Uint8Array(width * height * 4).fill(255);
  for (const w of walls) {
    const { y0, dy, n } = w.rows;
    const reach = Math.round(12 / dy);
    for (let i = 0; i < w.n; i++) {
      for (let r = 0; r < r0.n; r++) {
        const k = ((w.index * stride + r) * width + i) * 4;
        data[k] = w.occ![(i * r0.n + r) * 2];
        data[k + 1] = w.occ![(i * r0.n + r) * 2 + 1];
        // the overhang above: the first row up whose sheet stands 0.3 m in front of this one
        const j = Math.round((r0.y0 + r * r0.dy - y0) / dy);
        let d = 255;
        if (j >= 0 && j < n) {
          const o = w.off[i * n + j];
          for (let q = j + 1; q < Math.min(n, j + reach); q++) {
            if (w.off[i * n + q] - o > 30) {
              d = Math.min(255, Math.round(((q - j) * dy) / 0.05));
              break;
            }
          }
        }
        data[k + 2] = d;
      }
    }
  }
  return { data, width, height, stride, y0: r0.y0, dy: r0.dy, n: r0.n };
}

/** (round five, faces7) A slot or cleft as make_face.py leaves it for the material: n occ rows from r0 up, at `offset`
 *  in the .bin three int16 runs of n: its centre's offset from s, its half-width and its depth, in cm. */
export interface FaceSlot { s: number; r0: number; n: number; offset: number; cleft?: number }
/** (faces7) The slots as one texture for the material to cut per pixel, laid out as occMap (walls stacked `stride`
 *  rows apart, a texel per station and occ row). Each texel holds its nearest slot within SLOT_REACH: red how far the
 *  station is from the slot's centre along the wall (signed so it grows along up x the seaward normal: wallSign;
 *  +-SLOT_REACH over 0..1), green the half-width (SLOT_HW m at 1), blue the depth (SLOT_D m at 1; 0 past SLOT_RUN of
 *  the centre, so a slot's edge never reads a neighbour's centre), alpha the slot's parity along the wall (two slots
 *  nearer than twice SLOT_RUN meet between texels of unlike parity, and the material draws nothing there). Linear
 *  filtering carries the distance exactly between two texels of one slot: the edge falls where it is, not on a
 *  station. Null when there are no slots or no occ rows. */
export const SLOT_REACH = 4;
export const SLOT_RUN = 3;
export const SLOT_HW = 2.5;
export const SLOT_D = 6;
export interface SlotMap { data: Uint8Array; width: number; height: number; stride: number; y0: number; dy: number }
export function slotMap(meta: FaceMeta, walls: Wall[], buf: ArrayBuffer): SlotMap | null {
  const r0 = walls[0]?.occRows;
  if (!r0 || walls.some((w) => !w.occRows || w.occRows.n !== r0.n || w.occRows.y0 !== r0.y0 || w.occRows.dy !== r0.dy)) return null;
  if (!meta.walls.some((m) => (m.slots ?? []).length)) return null;
  const width = Math.max(...walls.map((w) => w.n));
  const stride = r0.n + 2;
  const height = stride * walls.length;
  const data = new Uint8Array(width * height * 4);
  const best = new Float32Array(width * height).fill(Infinity);
  for (let k = 0; k < width * height; k++) data[k * 4] = 255;
  for (const w of walls) {
    const sg = wallSign(w);
    const slots = meta.walls[w.index].slots ?? [];
    slots.forEach((sl, p) => {
      const v = new Int16Array(buf, sl.offset, sl.n * 3);
      for (let q = 0; q < sl.n; q++) {
        const r = sl.r0 + q;
        if (r < 0 || r >= r0.n) continue;
        const cy = sl.s + v[q] * 0.01;
        const hw = v[sl.n + q] * 0.01;
        const dd = v[2 * sl.n + q] * 0.01;
        for (let i = Math.max(0, Math.ceil(cy - SLOT_REACH)); i <= Math.min(w.n - 1, Math.floor(cy + SLOT_REACH)); i++) {
          const e = sg * (i - cy);
          const t = (w.index * stride + r) * width + i;
          if (Math.abs(e) >= best[t]) continue;
          best[t] = Math.abs(e);
          data[t * 4] = Math.round((Math.max(-1, Math.min(1, e / SLOT_REACH)) * 0.5 + 0.5) * 255);
          data[t * 4 + 1] = Math.round(Math.min(1, hw / SLOT_HW) * 255);
          data[t * 4 + 2] = Math.abs(e) <= SLOT_RUN ? Math.round(Math.min(1, dd / SLOT_D) * 255) : 0;
          data[t * 4 + 3] = (p % 2) * 255;
        }
      }
    });
  }
  return { data, width, height, stride, y0: r0.y0, dy: r0.dy };
}

/** The talus' share at (s, y): 1 on the cone, 0 on the face (from the field's kinds). */
function talusAt(w: Wall, s: number, y: number): number {
  const { y0, dy, n } = w.rows;
  const i = Math.round(Math.max(0, Math.min(w.n - 1, s)));
  const r = Math.round(Math.max(0, Math.min(n - 1, (y - y0) / dy)));
  return w.kind[i * n + r] === 3 ? 1 : 0;
}

// ------------------------------------------------------------------------------------------------ noise
function hash1(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise1(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return (hash1(i + seed * 57.3) * (1 - u) + hash1(i + 1 + seed * 57.3) * u) * 2 - 1;
}
function vnoise2(x: number, y: number, seed: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = x - i;
  const fy = y - j;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const h = (a: number, b: number): number => hash1(a * 1.0 + b * 157.0 + seed * 31.7);
  const a = h(i, j) + (h(i + 1, j) - h(i, j)) * ux;
  const b = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * ux;
  return (a + (b - a) * uy) * 2 - 1;
}
const smooth = (e0: number, e1: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

// ------------------------------------------------------------------------------------------------ the beds
/** The regional bed coordinate: the local units' heights mapped onto the stacks' levels, so the beds run parallel
 *  to the measured ones (the same map is drawn per pixel in material.ts). */
export const REF = { grey: 21.5, pale: 24.6, c: 32.2, b: 34.6, a: 37.6 };
export function bedY(y: number, grey: number, pale: number, c: number, b: number, a: number): number {
  const ks = [grey, Math.max(pale, grey + 0.5), Math.max(c, pale + 1), Math.max(b, c + 0.5), Math.max(a, b + 0.5)];
  const rs = [REF.grey, REF.pale, REF.c, REF.b, REF.a];
  if (y <= ks[0]) return y - ks[0] + rs[0];
  for (let i = 0; i < 4; i++) if (y <= ks[i + 1]) return rs[i] + ((y - ks[i]) / (ks[i + 1] - ks[i])) * (rs[i + 1] - rs[i]);
  return y - ks[4] + rs[4];
}

/** The bed sequence of a wall in the bed coordinate: boundaries and each bed's hardness (-1 soft .. 1 hard). */
interface Beds { top: Float32Array; hard: Float32Array }
function bedsFor(seed: number): Beds {
  const top: number[] = [];
  const hard: number[] = [];
  let y = -8;
  let k = 0;
  while (y < 90) {
    // thinner beds in the grey lower unit and in the upper face's plates; the pale bed one thick bed
    const inPale = y > REF.grey - 0.2 && y < REF.pale - 0.3;
    const t = inPale ? REF.pale - y : 0.35 + 1.35 * hash1(k * 3.1 + seed) ** 1.6;
    const h = inPale ? 0.6 : hash1(k * 7.7 + seed + 3) * 2 - 1;
    y += Math.max(0.3, t);
    top.push(y);
    hard.push(h);
    k++;
  }
  return { top: Float32Array.from(top), hard: Float32Array.from(hard) };
}

/** The relief of the beds at bed height yb: proud hard beds, notched soft ones, rounded at their edges over `soft`
 *  metres (a coarse level rounds them over its own row spacing). */
function bedRelief(B: Beds, yb: number, soft: number): number {
  // binary search the bed
  let lo = 0;
  let hi = B.top.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (B.top[m] < yb) lo = m + 1;
    else hi = m;
  }
  const i = lo;
  const bottom = i > 0 ? B.top[i - 1] : -8;
  const topY = B.top[i];
  const h = B.hard[i];
  const hBelow = i > 0 ? B.hard[i - 1] : h;
  const hAbove = i + 1 < B.hard.length ? B.hard[i + 1] : h;
  const amp = (v: number): number => (v > 0 ? 0.16 * v : 0.2 * v);
  // the bed's own offset, blended into its neighbours over `soft` at each boundary (a hard bed's top edge sharper)
  const wb = Math.max(soft, 0.06);
  const up = smooth(topY - wb, topY + wb * 0.6, yb);
  const down = 1 - smooth(bottom - wb * 0.6, bottom + wb, yb);
  let v = amp(h);
  v = v + (amp(hAbove) - v) * up * 0.5;
  v = v + (amp(hBelow) - v) * down * 0.5;
  return v;
}

// ------------------------------------------------------------------------------------------------ relief
interface ReliefCtx { beds: Beds; wall: Wall; seed: number }

/** Metres of relief along the normal at (s, y) for a level of row spacing `dy`; `kind` 0 face, 1 cap, 2 bank, 3 talus. */
function relief(R: ReliefCtx, s: number, y: number, dy: number, talus: number): number {
  const w = R.wall;
  const fade = field(w, s, F.fade);
  if (fade > 0.995) return 0;
  const brink = field(w, s, F.y_brink);
  const cap = field(w, s, F.y_cap);
  const yb = bedY(y, field(w, s, F.y_grey), field(w, s, F.y_pale), field(w, s, F.bed_c), field(w, s, F.bed_b), field(w, s, F.bed_a));
  let r = 0;
  // lumps a few metres across, drawn out along the beds (every level)
  r += 0.14 * vnoise2(s / 6.5, yb / 2.6, R.seed + 1) + 0.08 * vnoise2(s / 2.7, yb / 1.4, R.seed + 2);
  if (y < brink) {
    // the beds: coming and going along the wall
    const along = 0.55 + 0.45 * vnoise1(s / 9 + yb * 0.07, R.seed + 3);
    r += bedRelief(R.beds, yb, dy * 0.9) * along * (dy <= 0.25 ? 1 : dy <= 0.5 ? 0.6 : 0.35);
    // vertical joints: grooves every 5 to 12 m, through some beds
    if (dy <= 0.5) {
      const js = s / 8.3 + 0.37 * vnoise1(yb / 5, R.seed + 4);
      const j = Math.floor(js);
      const fj = js - j;
      const where = 0.2 + 0.6 * hash1(j * 13.1 + R.seed);
      const width = (0.25 + 0.4 * hash1(j * 5.3 + R.seed + 1)) / 8.3;
      const live = vnoise1(yb / 7 + j * 3.1, R.seed + 5) > -0.2 ? 1 : 0;
      const d = Math.abs(fj - where) / width;
      if (d < 1 && live) r -= 0.22 * (1 - d * d);
    }
    // pits and burrows in the burrowed band under the change, and smaller ones everywhere near the camera
    if (dy <= 0.3) {
      const band = smooth(REF.grey - 5.5, REF.grey - 4, yb) * (1 - smooth(REF.grey - 0.6, REF.grey, yb));
      r += (0.05 + 0.07 * band) * vnoise2(s / 0.55, yb / 0.45, R.seed + 6);
    }
  } else if (y < cap) {
    // the cap: crumbly clay and broken karst
    r += 0.12 * vnoise2(s / 1.3, y / 0.9, R.seed + 7) + (dy <= 0.3 ? 0.05 * vnoise2(s / 0.5, y / 0.5, R.seed + 8) : 0);
  } else {
    // the bank: soil hummocks and slip scars
    r += 0.18 * vnoise2(s / 3.1, y / 2.2, R.seed + 9);
  }
  if (talus > 0) {
    // rubble: blocks half a metre to two metres, standing out
    const blocks = Math.max(0, vnoise2(s / 1.7, y / 1.2, R.seed + 10)) * 0.35 + (dy <= 0.3 ? Math.max(0, vnoise2(s / 0.6, y / 0.5, R.seed + 11)) * 0.15 : 0);
    r = r * (1 - talus) + (blocks + 0.05 * vnoise2(s / 4, y / 3, R.seed + 12)) * talus;
  }
  return Math.max(-0.28, Math.min(0.4, r)) * (1 - fade);
}

// ------------------------------------------------------------------------------------------------ chunks
export const LEVELS = [
  { ds: 0.3, dy: 0.25 },
  { ds: 0.6, dy: 0.5 },
  { ds: 1.2, dy: 1.0 },
] as const;
export const CHUNK_M = 24;
/** A chunk takes level 0 within RANGE[0] metres of the camera, level 1 within RANGE[1]; each level's vertices
 *  slide to the next level's places from MORPH x its range to its range. */
export const RANGE = [70, 230];
export const MORPH = 0.62;
/** (round five, faces4) Lab: beyond his frame the beach a ledge or bench below hides (the bounce's `seen`) is left to
 *  the occlusion, which the material reads per pixel and draws crisp (it was a column's own, so it ended square where
 *  a bench ended: the grid's dark rectangles' lower half). cliff.ts sets `seenOut` to 1 for ?cliffoccpx=0 (the before). */
export const FACE_LAB = { seenOut: 0, relOut: 1 };

export interface Chunk {
  wall: Wall;
  s0: number;
  s1: number;
  y0: number;
  y1: number;
  /** The chunk's box (world), for its distance to the camera. */
  box: [number, number, number, number, number, number];
}

export function chunksOf(w: Wall): Chunk[] {
  const out: Chunk[] = [];
  const total = w.n - 1;
  for (let s0 = 0; s0 < total; s0 += CHUNK_M) {
    const s1 = Math.min(total, s0 + CHUNK_M);
    let y0 = Infinity;
    let y1 = -Infinity;
    const box: Chunk['box'] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let s = s0; s <= s1; s += 1) {
      const lo = field(w, s, F.y_lo);
      const hi = field(w, s, F.y_hi);
      y0 = Math.min(y0, lo);
      y1 = Math.max(y1, hi);
      for (const y of [lo, (lo + hi) / 2, hi]) {
        const o = offsetAt(w, s, y);
        const x = field(w, s, F.x) + field(w, s, F.nx) * o;
        const z = field(w, s, F.z) + field(w, s, F.nz) * o;
        box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.min(box[2], z);
        box[3] = Math.max(box[3], x); box[4] = Math.max(box[4], y); box[5] = Math.max(box[5], z);
      }
    }
    // rows on a whole metre, so every level's rows line up
    out.push({ wall: w, s0, s1, y0: Math.floor(y0), y1: Math.ceil(y1), box });
  }
  return out;
}

/** +1 where up x along (b x a) points to the sea along this wall, -1 where it points inland. */
const signs = new Map<Wall, number>();
function wallSign(w: Wall): number {
  let v = signs.get(w);
  if (v === undefined) {
    const i = Math.floor(w.n / 2);
    const tx = field(w, i + 1, F.x) - field(w, i, F.x);
    const tz = field(w, i + 1, F.z) - field(w, i, F.z);
    // b = up, a = along: b x a = (tz, 0, -tx)
    v = tz * field(w, i, F.nx) - tx * field(w, i, F.nz) >= 0 ? 1 : -1;
    signs.set(w, v);
  }
  return v;
}

const wallSeeds = new Map<Wall, ReliefCtx>();
function reliefCtx(w: Wall): ReliefCtx {
  let r = wallSeeds.get(w);
  if (!r) {
    const seed = 11 + w.index * 101;
    r = { beds: bedsFor(seed), wall: w, seed };
    wallSeeds.set(w, r);
  }
  return r;
}

interface Grid { nc: number; nr: number; ds: number; dy: number; pos: Float32Array; nor: Float32Array; ys: Float32Array }

/** The positions of a chunk at one level (columns along s, rows up y), with normals. */
function grid(c: Chunk, level: number): Grid {
  const { ds, dy } = LEVELS[level];
  const w = c.wall;
  const R = reliefCtx(w);
  const nc = Math.round((c.s1 - c.s0) / ds) + 1;
  const nr = Math.round((c.y1 - c.y0) / dy) + 1;
  const pos = new Float32Array(nc * nr * 3);
  const ys = new Float32Array(nc * nr);
  for (let i = 0; i < nc; i++) {
    const s = c.s0 + i * ds;
    const x0 = field(w, s, F.x);
    const z0 = field(w, s, F.z);
    let nx = field(w, s, F.nx);
    let nz = field(w, s, F.nz);
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    const lo = field(w, s, F.y_lo);
    const hi = field(w, s, F.y_hi);
    for (let j = 0; j < nr; j++) {
      const y = Math.min(hi, Math.max(lo, c.y0 + j * dy));
      const talus = talusAt(w, s, y);
      // where the sheet runs out or in fast with height (an overhang's roof, a ledge's top) the relief, which moves
      // points along the level normal, would fold it: it fades there
      const lean = Math.abs(offsetAt(w, s, y + 0.3) - offsetAt(w, s, y - 0.3)) / 0.6;
      const o = offsetAt(w, s, y) + relief(R, s, y, dy, talus) / (1 + 2.5 * lean * lean);
      const k = (j * nc + i) * 3;
      pos[k] = x0 + nx * o;
      pos[k + 1] = y;
      pos[k + 2] = z0 + nz * o;
      ys[j * nc + i] = y;
    }
  }
  // normals: across the grid, from the neighbours (one-sided at the edges; collapsed rows take the nearest live one)
  const nor = new Float32Array(nc * nr * 3);
  const P = (i: number, j: number, a: number): number => pos[(j * nc + i) * 3 + a];
  for (let j = 0; j < nr; j++) {
    for (let i = 0; i < nc; i++) {
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(nc - 1, i + 1);
      let j0 = Math.max(0, j - 1);
      let j1 = Math.min(nr - 1, j + 1);
      // skip collapsed rows (clamped to the same point)
      while (j1 < nr - 1 && Math.abs(P(i, j1, 1) - P(i, j, 1)) < 1e-4) j1++;
      while (j0 > 0 && Math.abs(P(i, j0, 1) - P(i, j, 1)) < 1e-4) j0--;
      const ax = P(i1, j, 0) - P(i0, j, 0);
      const ay = P(i1, j, 1) - P(i0, j, 1);
      const az = P(i1, j, 2) - P(i0, j, 2);
      let bx = P(i, j1, 0) - P(i, j0, 0);
      let by = P(i, j1, 1) - P(i, j0, 1);
      let bz = P(i, j1, 2) - P(i, j0, 2);
      if (Math.abs(by) < 1e-5 && Math.abs(bx) + Math.abs(bz) < 1e-5) {
        bx = 0;
        by = 1;
        bz = 0;
      }
      // n = b x a, turned to the sea by the wall's own handedness (up x along points out to sea on one side)
      const sg = wallSign(w);
      const nx = (by * az - bz * ay) * sg;
      const ny = (bz * ax - bx * az) * sg;
      const nz = (bx * ay - by * ax) * sg;
      const k = (j * nc + i) * 3;
      const l = Math.hypot(nx, ny, nz) || 1;
      nor[k] = nx / l;
      nor[k + 1] = ny / l;
      nor[k + 2] = nz / l;
    }
  }
  return { nc, nr, ds, dy, pos, nor, ys };
}

/** The coarse grid's value at a fine vertex (bilinear between the coarse vertices around it). */
function sampleCoarse(g: Grid, fx: number, fy: number, arr: Float32Array, out: number[]): void {
  const i = Math.min(g.nc - 1, Math.max(0, fx));
  const j = Math.min(g.nr - 1, Math.max(0, fy));
  const i0 = Math.min(g.nc - 2, Math.floor(i));
  const j0 = Math.min(g.nr - 2, Math.floor(j));
  const a = i - i0;
  const b = j - j0;
  for (let c = 0; c < 3; c++) {
    const p00 = arr[(j0 * g.nc + i0) * 3 + c];
    const p10 = arr[(j0 * g.nc + i0 + 1) * 3 + c];
    const p01 = arr[((j0 + 1) * g.nc + i0) * 3 + c];
    const p11 = arr[((j0 + 1) * g.nc + i0 + 1) * 3 + c];
    out[c] = (p00 * (1 - a) + p10 * a) * (1 - b) + (p01 * (1 - a) + p11 * a) * b;
  }
}

/** What the light on each vertex needs (per wall station, interpolated): see material.ts and bounce.ts. */
export interface ChunkGeometry { geometry: BufferGeometry; triangles: number; level: number }

export function chunkGeometry(c: Chunk, level: number, cache: Map<string, Grid>): ChunkGeometry {
  const key = (l: number): string => `${c.wall.name}:${c.s0}:${l}`;
  const get = (l: number): Grid => {
    let g = cache.get(key(l));
    if (!g) {
      g = grid(c, l);
      cache.set(key(l), g);
    }
    return g;
  };
  const g = get(level);
  const coarse = level < LEVELS.length - 1 ? get(level + 1) : g;
  const w = c.wall;
  const { nc, nr } = g;
  const nv = nc * nr;
  const position = g.pos;
  const normal = g.nor;
  const coarsePos = new Float32Array(nv * 3);
  const coarseNor = new Float32Array(nv * 3);
  const morph = new Float32Array(nv * 2);
  const cliffA = new Float32Array(nv * 4);
  const units = new Float32Array(nv * 4);
  const beds = new Float32Array(nv * 3);
  const marks = new Float32Array(nv * 4);
  const bounce = new Float32Array(nv * 3);
  const sea = new Float32Array(nv * 2);
  const occ = new Float32Array(nv * 2);
  const r1 = level < RANGE.length ? RANGE[level] : 1e7;
  const r0 = r1 * MORPH;
  const ratioS = g.ds / coarse.ds;
  const ratioY = g.dy / coarse.dy;
  const tmp = [0, 0, 0];
  // per column: the sky each vertex sees past the overhangs above it, and how far out the beach first shows
  // below the talus and ledges in front of it
  for (let i = 0; i < nc; i++) {
    const s = c.s0 + i * g.ds;
    const sx = field(w, s, F.nx);
    const sz = field(w, s, F.nz);
    const ox = field(w, s, F.x);
    const oz = field(w, s, F.z);
    const yGround = field(w, s, F.y_ground);
    const shade = field(w, s, F.shade_m);
    const wet = field(w, s, F.wet_m);
    const oFoot = field(w, s, F.o_foot);
    const photo = field(w, s, F.photo);
    const off = new Float32Array(nr);
    for (let j = 0; j < nr; j++) {
      const k = (j * nc + i) * 3;
      off[j] = (position[k] - ox) * sx + (position[k + 2] - oz) * sz;
    }
    for (let j = 0; j < nr; j++) {
      const k = j * nc + i;
      const y = position[k * 3 + 1];
      // the sky: the steepest lean-out of the sheet above within 18 m
      let lean = 0;
      for (let q = j + 1; q < nr; q++) {
        const dyq = position[(q * nc + i) * 3 + 1] - y;
        if (dyq > 18) break;
        if (dyq < 1e-3) continue;
        lean = Math.max(lean, (off[q] - off[j]) / (dyq + 0.3));
      }
      const sky = 1 - 0.85 * Math.min(1, Math.max(0, Math.sin(Math.atan(lean))));
      // (round three) how deep under an overhang: the most the sheet above (within 7 m) stands out in front of this
      // vertex; the alcove's back is several metres under its lip, in shade the slump's shrubs keep the beach's light out of
      let under = 0;
      for (let q = j + 1; q < nr; q++) {
        const dyq = position[(q * nc + i) * 3 + 1] - y;
        if (dyq > 7) break;
        under = Math.max(under, off[q] - off[j]);
      }
      // the beach: the shallowest line down past anything standing out below (the talus, a ledge)
      let block = 1e9;
      for (let q = j - 1; q >= 0; q--) {
        const dyq = y - position[(q * nc + i) * 3 + 1];
        if (dyq > 25) break;
        const out = off[q] - off[j];
        if (out > 0.05 && dyq > 1e-3) block = Math.min(block, dyq / out);
      }
      const h = Math.max(0.05, y - yGround);
      // the first ground seen (metres out from this vertex): past the shadow's edge, past what blocks below
      const rel = (off[j] - oFoot) * (photo + (1 - photo) * FACE_LAB.relOut);
      const seen = (block < 1e8 ? h / block : 0) * (photo + (1 - photo) * FACE_LAB.seenOut);
      cliffA[k * 4] = s + w.index * 10000;
      cliffA[k * 4 + 1] = talusAt(w, s, y);
      cliffA[k * 4 + 2] = sky;
      cliffA[k * 4 + 3] = photo;
      units[k * 4] = field(w, s, F.y_grey);
      units[k * 4 + 1] = field(w, s, F.y_pale);
      units[k * 4 + 2] = field(w, s, F.y_brink);
      units[k * 4 + 3] = field(w, s, F.y_cap);
      beds[k * 3] = field(w, s, F.bed_a);
      beds[k * 3 + 1] = field(w, s, F.bed_b);
      beds[k * 3 + 2] = field(w, s, F.bed_c);
      marksAt(w, s, y, marks, k * 4);
      // the fourth mark is the overhang's shade, from the shape (was the alcove's photographed box)
      marks[k * 4 + 3] = smooth(0.6, 3.2, under);
      bounce[k * 3] = h;
      bounce[k * 3 + 1] = Math.max(shade - rel, seen, 0);
      bounce[k * 3 + 2] = Math.max(wet - rel, shade - rel + 1, seen + 1);
      sea[k * 2] = sx;
      sea[k * 2 + 1] = sz;
      occ[k * 2] = occAt(w, s, y, 0);
      occ[k * 2 + 1] = occAt(w, s, y, 1);
      // the morph: where the next level puts this vertex (the coarse grid at the same row and column)
      sampleCoarse(coarse, i * ratioS, j * ratioY, coarse.pos, tmp);
      coarsePos[k * 3] = tmp[0];
      coarsePos[k * 3 + 1] = tmp[1];
      coarsePos[k * 3 + 2] = tmp[2];
      sampleCoarse(coarse, i * ratioS, j * ratioY, coarse.nor, tmp);
      const l = Math.hypot(tmp[0], tmp[1], tmp[2]) || 1;
      coarseNor[k * 3] = tmp[0] / l;
      coarseNor[k * 3 + 1] = tmp[1] / l;
      coarseNor[k * 3 + 2] = tmp[2] / l;
      morph[k * 2] = r0;
      morph[k * 2 + 1] = r1;
    }
  }
  // triangles, skipping those whose rows have collapsed (above the sheet's top or under its foot). (a, e, d) winds
  // to along x up; the sea is that side when the wall's handedness is negative
  const flip = wallSign(w) > 0;
  const index: number[] = [];
  for (let j = 0; j < nr - 1; j++) {
    for (let i = 0; i < nc - 1; i++) {
      const a = j * nc + i;
      const b = a + 1;
      const d = a + nc;
      const e = d + 1;
      const live = (p: number, q: number): boolean => Math.abs(position[p * 3 + 1] - position[q * 3 + 1]) > 1e-4;
      if (!live(a, d) && !live(b, e)) continue;
      // the diagonal whose ends are nearer; wound so the sea side is the front (three: anticlockwise)
      const dae = Math.hypot(position[a * 3] - position[e * 3], position[a * 3 + 1] - position[e * 3 + 1], position[a * 3 + 2] - position[e * 3 + 2]);
      const dbd = Math.hypot(position[b * 3] - position[d * 3], position[b * 3 + 1] - position[d * 3 + 1], position[b * 3 + 2] - position[d * 3 + 2]);
      if (flip) {
        if (dae <= dbd) index.push(a, d, e, a, e, b);
        else index.push(a, d, b, b, d, e);
      } else if (dae <= dbd) index.push(a, e, d, a, b, e);
      else index.push(a, b, d, b, e, d);
    }
  }
  // (WebGPU takes eight vertex buffers at most: the rest are interleaved into two)
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(position, 3));
  geo.setAttribute('normal', new BufferAttribute(normal, 3));
  const interleave = (parts: [string, Float32Array, number][]): void => {
    const stride = parts.reduce((a, p) => a + p[2], 0);
    const data = new Float32Array(nv * stride);
    let at = 0;
    for (const [, arr, size] of parts) {
      for (let v = 0; v < nv; v++) for (let c = 0; c < size; c++) data[v * stride + at + c] = arr[v * size + c];
      at += size;
    }
    const buf = new InterleavedBuffer(data, stride);
    at = 0;
    for (const [name, , size] of parts) {
      geo.setAttribute(name, new InterleavedBufferAttribute(buf, size, at));
      at += size;
    }
  };
  interleave([['coarse', coarsePos, 3], ['coarseNormal', coarseNor, 3], ['morph', morph, 2], ['sea', sea, 2], ['bounce', bounce, 3], ['occ', occ, 2]]);
  interleave([['cliff', cliffA, 4], ['units', units, 4], ['beds', beds, 3], ['marks', marks, 4]]);
  geo.setIndex(nv > 65535 ? new BufferAttribute(Uint32Array.from(index), 1) : new BufferAttribute(Uint16Array.from(index), 1));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return { geometry: geo, triangles: index.length / 3, level };
}

/** The photographed marks at (s, y): seep stain, flowstone, green on the ledges, the alcove's deep shade, each 0..1
 *  (a broad cone over the feature's box: the material shapes the edge with noise), into out[o..o+3]. */
function marksAt(w: Wall, s: number, y: number, out: Float32Array, o: number): void {
  out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0;
  for (const m of w.marks) {
    const d = Math.abs(s - m.s) / Math.max(1.5, m.half);
    if (d > 1.6) continue;
    const span = Math.max(1, m.y1 - m.y0);
    const inY = smooth(m.y0 - 0.25 * span, m.y0 + 0.2 * span, y) * (1 - smooth(m.y1 - 0.2 * span, m.y1 + 0.15 * span, y));
    const v = (1 - smooth(0, 1.6, d)) * inY;
    const c = m.kind === 'seep' ? 0 : m.kind === 'flow' ? 1 : m.kind === 'green' ? 2 : 3;
    out[o + c] = Math.max(out[o + c], v);
  }
}

/** A point of the face as the field has it (no relief): world [x, y, z], and what is there (0 face, 1 cap, 2 bank,
 *  3 talus), for whoever puts things on it (plants on the bank, the talus and the ledges). */
export function pointAt(w: Wall, s: number, y: number): { p: [number, number, number]; kind: number; inside: boolean } {
  const lo = field(w, s, F.y_lo);
  const hi = field(w, s, F.y_hi);
  const yy = Math.min(hi, Math.max(lo, y));
  const o = offsetAt(w, s, yy);
  const { y0, dy, n } = w.rows;
  const i = Math.round(Math.max(0, Math.min(w.n - 1, s)));
  const r = Math.round(Math.max(0, Math.min(n - 1, (yy - y0) / dy)));
  return {
    p: [field(w, s, F.x) + field(w, s, F.nx) * o, yy, field(w, s, F.z) + field(w, s, F.nz) * o],
    kind: w.kind[i * n + r],
    inside: y >= lo && y <= hi,
  };
}
