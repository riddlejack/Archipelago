// His lip, grown: the big sagebrush on the bluff's lip at the lower left of "The river bend under the range"
// (wyoming-20250808-001), the cutbank under it, and the bull thistles in the bottom middle of his frame. No three.js
// here: this runs in a worker (worker.ts) and hands back plain arrays in the island's world frame (x north - n0,
// y up, z east - e0). Everything placed here is MODELLED from his photograph through his solved pose (bend.json
// `pose`): the 2022 lidar's 1 m model rounds the lip off and stands 1 to 1.8 m lower than the cutbank his frame shows
// at bearings 236 to 245 (no eye within the tree row's fit brings it up), so the lip is laid where his frame has it.
//
// THE BUSH is the sage module's own plant (sage/grow.ts `grow`, read only), one old bush grown at 2.5 m across, its
// height warped per bearing from his eye so its top lies on his outline (HIS_TOP), turned about his eye so its right
// edge stands where his does against the water (HIS_RIGHT), its foot on the lip.
// THE BANK is the bluff's own ground raised to his lip's height behind a vertical face along the lip (a cutbank
// facing his eye, in shade at his minute), sinking back into the lidar's ground within a few metres. Round seven
// (`bluff` below) keeps what his frame sees of it and lays the rest so it is the bluff's lip from every side: from
// the far bank the old back (a 70 degree wall 2 m tall on a slope falling 0.6 m a metre) and its square corner read
// as a red block on the crest. &lip=old the old bank.
// THE THISTLES are bull thistle (Cirsium vulgare) as his frame shows them: two plants, five stems, fifteen heads in
// bud, open purple and gone to seed, each head where his is (HIS_HEADS, back-projected through his pose).
import { grow } from '../sage/grow';
import { BLADE_FLOATS, WOOD_FLOATS, SAGE_STALK, INNER_LEAF, DRY_LEAF } from '../sage/types';
import { PALETTE, PALETTE_OLD } from '../sage/palette';

type V3 = [number, number, number];
export interface LipInput {
  /** his solved pose: the eye (east, north, up) and camera_x [heading, pitch, roll, focal px, cx, cy] of the 3200 px rendition */
  eye: V3;
  camera: number[];
  e0: number;
  n0: number;
  /** the island's mesh ground on a patch round the eye: heights[j * size + i] at east = west + j * cell, north = south + i * cell */
  ground: { west: number; south: number; cell: number; size: number; heights: Float32Array };
  /** toward the wind, east and north, and its speed (bend.json wind.at_1608) */
  wind: [number, number, number];
  /** toward the sun, east, north, up (the engine's, at his minute) */
  sun: V3;
  seed: number;
  /** the bank as round three left it (&lip=old) */
  old?: boolean;
  /** round seven's new parts in flat colours (&lip=parts, for checks) */
  parts?: boolean;
  /** the face's soil in the bluff's bare hue (&lip=bare) */
  bareFace?: boolean;
  /** the face flat, as before round eight's ERODED (&lip=flat) */
  flatFace?: boolean;
  /** the sage's colours as before his cover's (E21, ?flora=old; sage/palette.ts) */
  floraOld?: boolean;
}
export interface Part {
  position: Float32Array;
  normal: Float32Array;
  color: Float32Array;
  /** per vertex: a sideways vector (half the blade's width) and the vertex's place across it (-1, 0, 1): the material
   *  widens what would draw under a pixel and a half; zero for solid parts */
  side: Float32Array;
  /** per vertex: how much it sways (0 at the foot), its phase */
  sway: Float32Array;
  count: number;
}
export interface LipOutput {
  bush: Part;
  wood: Part;
  bank: Part;
  thistle: Part;
  stats: { bushBlades: number; bushWood: number; thistleTris: number; bankTris: number; ms: number; foot: V3; lip: { distance: number; up: number }; heads: number };
}

/**
 * His frame, read on the 3200 px rendition (MODELLED inputs, read by builder B, October 9; scripts in the round's
 * scratch: hisoutline.py): the top of the solid bush per column (x every 20 px from 20 to 640: the water's blue and its
 * glints against everything else), and its right edge against the water, rows 1400 to 1520.
 */
const HIS_TOP: [number, number][] = [[20, 1298], [40, 1293], [60, 1306], [80, 1309], [100, 1315], [120, 1324], [140, 1338], [160, 1339], [180, 1346], [200, 1350], [220, 1339], [240, 1349], [260, 1332], [280, 1338], [300, 1362], [320, 1358], [340, 1351], [360, 1351], [380, 1362], [400, 1355], [420, 1341], [440, 1336], [460, 1368], [480, 1375], [500, 1368], [520, 1395], [540, 1398], [560, 1388], [580, 1410], [600, 1390], [620, 1395], [640, 1445]];
const HIS_RIGHT = { x: 634, rows: [1400, 1520] };
/** the cutbank under the bush: its face's corner against the water (x 575 to 600 for rows 1600 to 1740); its top at about row 1600 at x 500 and 1660 at x 100 */
const HIS_CORNER_X = 592;
/** the lip's height under his feet (metres; his frame: the face's top at rows 1600 to 1670 across x 100 to 560 at 7.2 m) */
const LIP_DROP = 0.5;
/** Enter's last frame (2000 x 1200, his pose): its foot lies 0.361 under the level (as a slope from his eye) at the
 *  corner's column and higher toward its left edge; what round seven lays where his frame looks stays under 0.40 */
const FRAME_FOOT = 0.4;
/** ...and its left edge is the bearing 235.4 from his eye: the face past it (to 222) is outside his frame */
const FRAME_LEFT = 235.4;
const LIP_DISTANCE = 7.2;
/** round eight's corner (ERODED, below): how far its end curls back from the face, metres, at t down the face (0 its
 *  top, under the sod, to 1 its foot) */
const CORNER_CURL = 0.45;
const cornerCurl = (t: number): number => {
  const a = Math.max(0, Math.min(1, (t - 0.02) / 0.1));
  return CORNER_CURL * a * a * (3 - 2 * a) * (0.7 + 0.3 * Math.sin(t * 5));
};
/**
 * The thistle heads, his frame (3200 px): x, y of the head's middle, its width in px, and what it is (0 bud, 1 open,
 * 2 gone to seed); and which stem carries it. Read by eye on the 1:1 crop of his bottom middle.
 */
const HIS_HEADS: [number, number, number, number, number][] = [
  [1638, 1420, 44, 2, 0], [1632, 1528, 30, 0, 1], [1698, 1520, 38, 1, 1], [1675, 1547, 50, 2, 0],
  [1818, 1523, 50, 2, 3], [1908, 1555, 35, 1, 4], [1890, 1580, 34, 0, 4], [1588, 1645, 44, 2, 2],
  [1648, 1665, 28, 0, 1], [1583, 1680, 34, 0, 2], [1855, 1657, 38, 1, 3], [1840, 1682, 25, 0, 3],
  [1655, 1702, 38, 1, 0], [1835, 1765, 30, 1, 4], [1662, 1790, 38, 1, 1],
];
/** the five stems: the image column they rise through at the frame's bottom, their distance from the eye (m) */
const STEMS: [number, number][] = [[1650, 2.05], [1668, 2.15], [1592, 2.0], [1830, 2.1], [1872, 2.25]];

const RAD = Math.PI / 180;
const norm = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mixv = (a: readonly number[], b: readonly number[], t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const lin = (r: number, g: number, b: number): V3 => { const f = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return [f(r), f(g), f(b)]; };
/** the bluff's bare soil and its cover as the slab draws them by the lip (matched lit in the far bank's frame) */
const BARE = lin(114, 103, 99), COVER = lin(98, 94, 64);

/** The camera as views.ts axes() builds it: forward, right, up in real space (east, north, up). */
function axes(h: number, p: number, r: number) {
  h *= RAD; p *= RAD; r *= RAD;
  const fwd: V3 = [Math.cos(p) * Math.sin(h), Math.cos(p) * Math.cos(h), Math.sin(p)];
  const r0: V3 = [Math.cos(h), -Math.sin(h), 0], u0: V3 = [-Math.sin(p) * Math.sin(h), -Math.sin(p) * Math.cos(h), Math.cos(p)];
  return { fwd, right: [0, 1, 2].map((i) => Math.cos(r) * r0[i] + Math.sin(r) * u0[i]) as V3, up: [0, 1, 2].map((i) => -Math.sin(r) * r0[i] + Math.cos(r) * u0[i]) as V3 };
}

class Out {
  p: number[] = []; n: number[] = []; c: number[] = []; s: number[] = []; w: number[] = [];
  v(p: V3, n: V3, c: V3, side: V3 = [0, 0, 0], across = 0, sway = 0, phase = 0) {
    this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.c.push(c[0], c[1], c[2]);
    this.s.push(side[0], side[1], side[2], across); this.w.push(sway, phase);
  }
  part(toWorld: (p: V3) => V3): Part {
    const count = this.p.length / 3;
    // every triangle wound to face where its normal points (a front face from that side)
    const P = this.p, Nn = this.n;
    for (let t = 0; t + 2 < count; t += 3) {
      const o = t * 3;
      const ux = P[o + 3] - P[o], uy = P[o + 4] - P[o + 1], uz = P[o + 5] - P[o + 2], vx = P[o + 6] - P[o], vy = P[o + 7] - P[o + 1], vz = P[o + 8] - P[o + 2];
      const cxp = uy * vz - uz * vy, cyp = uz * vx - ux * vz, czp = ux * vy - uy * vx;
      if (cxp * Nn[o] + cyp * Nn[o + 1] + czp * Nn[o + 2] >= 0) continue;
      const sw = (arr: number[], k: number, a: number, b: number) => { for (let i = 0; i < k; i++) { const x = arr[a * k + i]; arr[a * k + i] = arr[b * k + i]; arr[b * k + i] = x; } };
      for (const [arr, k] of [[this.p, 3], [this.n, 3], [this.c, 3], [this.s, 4], [this.w, 2]] as [number[], number][]) sw(arr, k, t + 1, t + 2);
    }
    const position = new Float32Array(this.p.length), normal = new Float32Array(this.n.length), side = new Float32Array(this.s.length);
    for (let i = 0; i < count; i++) {
      const q = toWorld([this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]]);
      position.set(q, i * 3);
      // real (east, north, up) directions to world (north, up, east)
      normal.set([this.n[i * 3 + 1], this.n[i * 3 + 2], this.n[i * 3]], i * 3);
      side.set([this.s[i * 4 + 1], this.s[i * 4 + 2], this.s[i * 4], this.s[i * 4 + 3]], i * 4);
    }
    return { position, normal, color: new Float32Array(this.c), side, sway: new Float32Array(this.w), count };
  }
}

export function growLip(I: LipInput): LipOutput {
  const t0 = performance.now();
  const [E, N, U] = I.eye;
  const cam = I.camera, f = cam[3], cx = cam[4], cy = cam[5];
  const A = axes(cam[0], cam[1], cam[2]);
  const G = I.ground;
  const groundAt = (e: number, n: number): number => {
    const fj = Math.max(0, Math.min(G.size - 1.001, (e - G.west) / G.cell)), fi = Math.max(0, Math.min(G.size - 1.001, (n - G.south) / G.cell));
    const j = Math.floor(fj), i = Math.floor(fi), b = fj - j, a = fi - i, H = G.heights, S = G.size;
    const h00 = H[j * S + i], h01 = H[j * S + i + 1], h10 = H[(j + 1) * S + i], h11 = H[(j + 1) * S + i + 1];
    return (h00 + (h01 - h00) * a) * (1 - b) + (h10 + (h11 - h10) * a) * b;
  };
  const feet = groundAt(E, N);
  /** a pixel of his frame to a ray (real) */
  const ray = (x: number, y: number): V3 => norm(add(add(A.fwd, A.right, (x - cx) / f), A.up, -(y - cy) / f));
  const bearingOf = (d: V3) => (Math.atan2(d[0], d[1]) / RAD + 360) % 360;
  const elevOf = (d: V3) => Math.atan2(d[2], Math.hypot(d[0], d[1])) / RAD;
  const at = (b: number, d: number): [number, number] => [E + Math.sin(b * RAD) * d, N + Math.cos(b * RAD) * d];
  const toWorld = (p: V3): V3 => [p[1] - I.n0, p[2], p[0] - I.e0];
  const wind = norm([I.wind[0], I.wind[1], 0]);

  // ---------------------------------------------------------------- the lip: where his cutbank's face stands
  const lipUp = feet - LIP_DROP;
  const cornerB = bearingOf(ray(HIS_CORNER_X, 1700));
  const B0 = 222, B1 = cornerB;
  /** how far the bank lifts the ground at bearing b, distance r from the eye (0 off the bank) */
  const lift = (b: number, r: number): number => {
    if (r < LIP_DISTANCE - 1e-6) return 0;
    const u = r - LIP_DISTANCE;
    const along = smooth(B0, B0 + 4, b) * (1 - smooth(B1 - 0.2, B1 + 0.6, b));
    // (round seven's back is `bluff`'s BACK; this one is &lip=old's, and the level top his frame sees for both)
    // behind the face the top runs level for 0.7 m under the bush, then falls steeply (70 degrees, a cutbank's back
    // toward the river) until it meets the lidar's ground within about two metres: the knob's corner made sharp, not
    // a block standing out on the slope
    const topAt = lipUp - Math.max(0, u - 0.7) * 2.8;
    return Math.max(0, topAt - groundAt(...at(b, r))) * along;
  };
  const bank = new Out();
  // (&lip=bare: the face's soil in the bluff's own bare hue at the luminance it had, so the cut in shade reads as the
  // slope's soil from the crest; at his minute it reads 40 35 35 where the redder soil reads 45 34 32 and his frame's
  // shaded cutbank 43 34 41: nearer his photograph, but a change seen side by side at 1:1, so not the default)
  const lum = (c: V3) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const asBare = (c: V3): V3 => BARE.map((v) => (v * lum(c)) / lum(BARE)) as V3;
  const soil0 = lin(104, 86, 80), soilDark0 = lin(74, 60, 58), topC = lin(86, 82, 56);
  const soil = I.bareFace ? asBare(soil0) : soil0, soilDark = I.bareFace ? asBare(soilDark0) : soilDark0;
  const R = rng(I.seed ^ 0xb4a7);
  /**
   * Round seven: the bank made part of the bluff from every side. What his frame sees is kept as it was (the face
   * toward his eye and the level top to 7.8 m, from the generator above with its own random draws); what it cannot
   * see is laid here: the back toward the river as a cutbank's scarp easing into the slope over two to three
   * metres (BACK), the corner's side standing only above his frame's foot (SIDE), and a talus of slumped soil along
   * the foot of the face and round the corner that runs into the lidar's ground (TALUS), the back and the talus in
   * the bluff's own bare soil and cover (BARE, COVER), so from the far bank and along the crest it reads as the
   * bluff's lip, not a block on it.
   */
  /**
   * ERODED (round eight, November 7; the proxy review of the lane where-i-stood: "the sage-topped bank at his feet is
   * a brown rectangular block with a flat vertical face, like a planter"; the cover's lower left has an earthen bank
   * with the sage hanging over it). The face toward his eye, as round three laid it, was one vertical sheet on a
   * circle round his eye: from his eye a cutbank in shade, from beside him a board. Here every point of it is moved
   * only along its own ray from his eye (so his frame, and Enter's last frame, see the same pixels): the sod and root
   * mat at the top overhang toward him (OVER), the soil under it is cut back (UNDER), the face is fluted by runnels
   * where rain ran down it (FLUTE) and lumpy between them (LUMP), never in front of where it was below its upper third
   * (the talus lies there); a strip of sod joins the overhang to the level top behind it. Its soil darker in the
   * runnels and banded by level (the river's old beds), its root mat dark. &lip=flat: the flat face as before.
   */
  const eroded = (grid: V3[][], ib: number, db: number): void => {
    const RE = rng(I.seed ^ 0x51e7);
    const OVER = 0.22, UNDER = 0.2, FLUTE = 0.22, LUMP = 0.12, LOBE = 0.22, ROWS = 16;
    const cols = ib + 2;
    const L = LIP_DISTANCE;
    // runnels: their places along the face (metres from its far end), widths and depths, drawn once
    const runs: [number, number, number][] = [];
    const span = (B1 + 0.8 - B0) * RAD * L;
    for (let x = 0.15; x < span; x += 0.28 + 0.5 * RE()) runs.push([x, 0.1 + 0.16 * RE(), 0.5 + 0.5 * RE()]);
    const lumpF = (x: number, y: number) => Math.sin(x * 5.1 + Math.sin(y * 3.7) * 1.3) * 0.5 + Math.sin(x * 11.3 + y * 6.1 + 1.7) * 0.3 + Math.sin(y * 13.7 - x * 2.3) * 0.2;
    /** a point's move along its ray (horizontal metres, + away from his eye), and how deep in a runnel it lies (0..1) */
    const moveAt = (c: number, t: number, z: number): [number, number] => {
      const x = c * db * RAD * L;
      // (nothing moves at either end of the face, where it meets the corner's side and sinks into the talus)
      const ends = smooth(0, 4, c) * smooth(0, 4, ib + 1 - c);
      let groove = 0;
      for (const [rx, w, d] of runs) { const u = (x - rx) / w; if (Math.abs(u) < 1) groove = Math.max(groove, d * (0.5 + 0.5 * Math.cos(u * Math.PI))); }
      const mid = smooth(0.06, 0.25, t) * (1 - smooth(0.8, 1, t));
      const over = -OVER * (1 - smooth(0, 0.09, t)) * (0.75 + 0.25 * Math.sin(x * 3.1 + 0.4));
      const under = UNDER * smooth(0.07, 0.16, t) * (1 - smooth(0.3, 0.55, t));
      const flute = FLUTE * groove * mid;
      const lump = LUMP * (0.5 + 0.5 * lumpF(x, z)) * mid;
      // (slumped lobes a metre or two across: where the face has fallen away, and where it still stands proud)
      const lobe = LOBE * (0.5 + 0.5 * Math.sin(x * 2.3 + 1.1 + Math.sin(x * 0.9) * 1.5)) * smooth(0.12, 0.4, t) * (1 - smooth(0.85, 1, t));
      // (the corner curls back from its last couple of degrees, under the sod: a rounded, fallen-away end, not a
      // square one; the corner's side goes back with it, CORNER_CURL)
      const curl = cornerCurl(t) * (1 - smooth(0, 7, ib + 1 - c)) ** 1.5;
      return [(over + under + flute + lump + lobe) * ends + curl, groove * mid];
    };
    const P: V3[][] = [], G: number[][] = [], T: number[][] = [], D: number[][] = [];
    for (let c = 0; c < cols && c <= grid.length - 1; c++) {
      const top = grid[c][0];
      const bot = groundAt(top[0], top[1]) - 0.4;
      const row: V3[] = [], gr: number[] = [], tr: number[] = [], dr2: number[] = [];
      for (let s2 = 0; s2 <= ROWS; s2++) {
        const t = s2 / ROWS;
        const p: V3 = [top[0], top[1], top[2] + (bot - top[2]) * t];
        const [d, g] = moveAt(c, t, p[2]);
        const k = (L + d) / L;
        row.push([E + (p[0] - E) * k, N + (p[1] - N) * k, U + (p[2] - U) * k]);
        gr.push(g); tr.push(t); dr2.push(t < 0.1 ? 0 : d);
      }
      P.push(row); G.push(gr); T.push(tr); D.push(dr2);
    }
    const nC = P.length;
    // smooth normals from the grid, turned toward his eye
    const nrm = (c: number, s2: number): V3 => {
      const a = P[Math.min(nC - 1, c + 1)][s2], b = P[Math.max(0, c - 1)][s2];
      const u = P[c][Math.min(ROWS, s2 + 1)], v = P[c][Math.max(0, s2 - 1)];
      let n = norm(cross([a[0] - b[0], a[1] - b[1], a[2] - b[2]], [u[0] - v[0], u[1] - v[1], u[2] - v[2]]));
      const q = P[c][s2];
      if (dot(n, [E - q[0], N - q[1], 0]) < 0) n = [-n[0], -n[1], -n[2]];
      return n;
    };
    // the soil: the root mat dark at the top, bands by level, darker in the runnels and toward the foot
    const tint = (c: number, s2: number): V3 => {
      const t = T[c][s2], z = P[c][s2][2], g = G[c][s2];
      const band = 1 + 0.16 * Math.sin(z * 11 + Math.sin(z * 3.3) * 2) + 0.07 * Math.sin(z * 29);
      // (what stands proud of the face is the fresher, paler soil; what has fallen back, and the runnels, darker)
      const proud = Math.max(0.65, Math.min(1.35, 1 - 1.6 * D[c][s2]));
      // (silt washed down the face in streaks, paler, between the runnels)
      const x = c * db * RAD * LIP_DISTANCE;
      const streak = 0.5 + 0.5 * Math.sin(x * 7.3 + Math.sin(x * 2.1) * 2.4 + z * 0.8);
      const k = (t < 0.07 ? 0.5 : 1) * band * proud * (1 - 0.3 * g) * (0.82 + 0.38 * streak * smooth(0.1, 0.3, t)) * (0.9 + 0.16 * RE());
      return mixv(soil, soilDark, Math.min(1, 0.15 + t * 0.85)).map((v) => v * k) as V3;
    };
    const N2: V3[][] = P.map((row, c) => row.map((_, s2) => nrm(c, s2)));
    const C2: V3[][] = P.map((row, c) => row.map((_, s2) => tint(c, s2)));
    const topSod = (p: V3): V3 => topC.map((v) => v * (0.55 + 0.15 * RE())) as V3;
    for (let c = 0; c + 1 < nC; c++) {
      const a0 = grid[c][0], b0 = grid[c + 1][0];
      // (as the flat face: none where the bank stands under 0.45 m over the ground at both ends)
      if (a0[2] - (groundAt(a0[0], a0[1]) - 0.4) < 0.45 && b0[2] - (groundAt(b0[0], b0[1]) - 0.4) < 0.45) continue;
      for (let s2 = 0; s2 < ROWS; s2++) {
        const p0 = P[c][s2], q0 = P[c + 1][s2], q1 = P[c + 1][s2 + 1], p1 = P[c][s2 + 1];
        bank.v(p0, N2[c][s2], C2[c][s2]); bank.v(q0, N2[c + 1][s2], C2[c + 1][s2]); bank.v(q1, N2[c + 1][s2 + 1], C2[c + 1][s2 + 1]);
        bank.v(p0, N2[c][s2], C2[c][s2]); bank.v(q1, N2[c + 1][s2 + 1], C2[c + 1][s2 + 1]); bank.v(p1, N2[c][s2 + 1], C2[c][s2 + 1]);
      }
      // the sod's top: from the overhang's edge back to the level top where it was
      const s0 = P[c][0], s1 = P[c + 1][0];
      let n = norm(cross([s1[0] - s0[0], s1[1] - s0[1], s1[2] - s0[2]], [a0[0] - s0[0], a0[1] - s0[1], a0[2] - s0[2]]));
      if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
      const ca = topSod(s0), cb = topSod(s1);
      bank.v(s0, n, ca); bank.v(s1, n, cb); bank.v(b0, n, cb);
      bank.v(s0, n, ca); bank.v(b0, n, cb); bank.v(a0, n, ca);
    }
    // ROOTS: the sage's and the grass's, hanging from the sod over the face (the cover's dead twigs and roots over its
    // cutbank), each a thin strand of two crossed ribbons, seen from both sides
    // (dead sage twigs among them, as hang over the cover's cutbank: dark on its dark face at his eye, as there)
    const rootC = lin(56, 43, 35), twigC = lin(72, 64, 57);
    for (let c = 2; c + 2 < nC; c++) {
      if (RE() > 0.55) continue;
      const a0 = grid[c][0];
      if (a0[2] - (groundAt(a0[0], a0[1]) - 0.4) < 0.6) continue;
      const o = P[c][0];
      const len = 0.12 + 0.45 * RE() ** 1.5, w = 0.004 + 0.006 * RE(), ph = RE() * 6.28, fq = 9 + 8 * RE();
      const out = norm([E - o[0], N - o[1], 0]);
      const bend = (RE() - 0.3) * 0.12, sway = (RE() - 0.5) * 0.1;
      const across = norm(cross(out, [0, 0, 1]));
      const wig = (u: number) => sway * u + 0.025 * u * Math.sin(u * fq + ph);
      const at2 = (u: number): V3 => [o[0] + out[0] * (bend * u * u - 0.01) + across[0] * wig(u), o[1] + out[1] * (bend * u * u - 0.01) + across[1] * wig(u), o[2] - len * u];
      const col = (RE() < 0.4 ? twigC : rootC).map((v) => v * (0.6 + 0.5 * RE())) as V3;
      const SEG = 7;
      for (const side of [across, out]) {
        const nn = norm(cross(side, [0, 0, 1]));
        for (let k = 0; k < SEG; k++) {
          const u0 = k / SEG, u1 = (k + 1) / SEG;
          const w0 = w * (1 - 0.7 * u0), w1 = w * (1 - 0.7 * u1);
          const A = at2(u0), B = at2(u1);
          const p0: V3 = add(A, side, -w0), p1: V3 = add(A, side, w0), q0: V3 = add(B, side, -w1), q1: V3 = add(B, side, w1);
          for (const n of [nn, [-nn[0], -nn[1], -nn[2]] as V3]) {
            bank.v(p0, n, col); bank.v(p1, n, col); bank.v(q1, n, col);
            bank.v(p0, n, col); bank.v(q1, n, col); bank.v(q0, n, col);
          }
        }
      }
    }
  };
  const bluff = (grid: V3[][], ib: number, db: number, dr: number): void => {
    const L = LIP_DISTANCE;
    const bS = B0 + ib * db;
    const g = (b: number, r: number) => groundAt(...at(b, r));
    const zLim = (r: number) => U - FRAME_FOOT * r;
    // a cheap smooth wobble in [-1, 1], so the scarp's reach and the talus's spread are not drawn with a rule
    const wob = (x: number) => Math.sin(x * 1.7 + 0.3) * 0.5 + Math.sin(x * 4.3 + 1.1) * 0.3 + Math.sin(x * 9.1 + 2.0) * 0.2;
    const tri2 = (a: V3, b: V3, c: V3, colour: (nz: number) => V3) => {
      let n = norm(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
      if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
      bank.v(a, n, colour(n[2])); bank.v(b, n, colour(n[2])); bank.v(c, n, colour(n[2]));
    };
    // bare soil where it is steep, the crest's cover where it lies back (as the slab's own ground goes)
    const flat = (r: number, gg: number, bb: number) => (): V3 => [r * 0.3, gg * 0.3, bb * 0.3];
    // (one colour per facet, no random per corner: on cells a few centimetres across that drew as streaks down the
    // slope; the soil material's clods give the grain)
    const ground = (nz: number): V3 => mixv(BARE, COVER, smooth(0.74, 0.9, nz));

    // ---- BACK: the level top to 0.7 m behind the face (kept), then the scarp: (1 - t)^2 over a reach that grows with
    // the height it has to lose, so it leaves the top steep (a cutbank's edge) and meets the slope tangent
    const along = (b: number) => smooth(B0, B0 + 4, b) * (1 - smooth(B1 - 0.2, B1 + 0.6, b));
    const lift0 = (b: number) => Math.max(0, lipUp - g(b, L + 0.7)) * along(b);
    const reach = (b: number, l0: number) => Math.min(2.6, Math.max(0.6, 0.5 + 0.75 * l0)) * (1 + 0.15 * wob(b * 0.9));
    const backLift = (b: number, r: number) => {
      const u = r - L;
      if (u <= 0.7) return lift(b, r);
      const l0 = lift0(b), t = (u - 0.7) / reach(b, l0);
      return t >= 1 ? 0 : l0 * (1 - t) ** 2.2;
    };
    // the surface over the lidar's ground: sunk 8 cm, and a further 30 cm as it runs out, so its edge goes under the
    // slab's ground even where the slab draws coarser than the lidar's metre (a chord under a rounded crest)
    const over = (l: number) => l - 0.08 - 0.3 * (1 - smooth(0, 0.35, l));
    const k3 = 3, nr2 = Math.ceil(5.3 / dr);
    const sh: V3[][] = [], shL: number[][] = [];
    for (let i = 0; i <= ib; i++) {
      const row: V3[] = [], rl: number[] = [];
      for (let k = k3; k <= nr2; k++) {
        const b = B0 + i * db, r = L + k * dr;
        const l = backLift(b, r);
        rl.push(l);
        if (k === k3) { row.push(grid[i][k3]); continue; }
        const [e, n] = at(b, r);
        // (no jitter here: on cells 4 cm across at the scarp it shaded as streaks down the slope)
        row.push([e, n, groundAt(e, n) + over(l) + (l > 0 ? 0 : -0.1)]);
      }
      sh.push(row); shL.push(rl);
    }
    for (let i = 0; i < ib; i++) for (let k = 0; k < nr2 - k3; k++) {
      if (Math.max(shL[i][k], shL[i + 1][k], shL[i + 1][k + 1], shL[i][k + 1]) <= 0.02) continue;
      const a = sh[i][k], b = sh[i + 1][k], c = sh[i + 1][k + 1], d = sh[i][k + 1];
      tri2(a, b, c, I.parts ? flat(1, 0, 0) : ground); tri2(a, c, d, I.parts ? flat(1, 0, 0) : ground);
    }

    // ---- SIDE: the corner's side (the bearing of grid column ib, edge on to his eye) as a wall only down to his
    // frame's foot; the talus takes it from there
    const edge: V3[] = [];
    for (let k = 0; k <= nr2; k++) edge.push(k <= k3 ? grid[ib][k] : sh[ib][k - k3]);
    const sideTop = (r: number) => { const x = Math.max(0, Math.min(nr2 - 1e-6, (r - L) / dr)); const k = Math.floor(x), t = x - k; return edge[k][2] * (1 - t) + edge[k + 1][2] * t; };
    const hS = (r: number) => Math.min(zLim(r), sideTop(r));
    {
      const n0: V3 = [Math.cos(bS * RAD), -Math.sin(bS * RAD), 0];
      // (round eight, unless &lip=flat: the side carved back into the bank, behind the face from his eye, by a
      // wobbling few centimetres to a quarter metre, so from beside him it is a broken earth face, not a board)
      const carve = (p: V3, t: number): V3 => {
        if (I.flatFace) return p;
        let de = p[0] - E, dn = p[1] - N, r = Math.hypot(de, dn);
        // (its front edge back along its own ray with the face's curled end)
        const back = 0.92 * cornerCurl(t);
        if (r - L < back && r > 1e-6) { const k = (L + back) / r; de *= k; dn *= k; r = L + back; }
        const u = r - L;
        if (u <= 0) return p;
        const lat = smooth(0, 0.35, u) * smooth(0, 0.2, t) * (0.13 + 0.07 * Math.sin(u * 4.1 + p[2] * 7.3) + 0.05 * Math.sin(p[2] * 13 + u * 2.3));
        const [e, nn] = at(bearingOf([de, dn, 0]) - lat / (r * RAD), r);
        return [e, nn, p[2]];
      };
      for (let k = 0; k < nr2; k++) {
        const P = edge[k], Q = edge[k + 1], rp = L + k * dr, rq = rp + dr;
        const pb = hS(rp) - 0.45, qb = hS(rq) - 0.45;
        if (P[2] - hS(rp) < 0.01 && Q[2] - hS(rq) < 0.01) continue;
        const steps = I.flatFace ? 3 : 6;
        for (let s = 0; s < steps; s++) {
          const t0 = s / steps, t1 = (s + 1) / steps;
          const P0: V3 = carve([P[0], P[1], P[2] + (pb - P[2]) * t0], t0), P1: V3 = carve([P[0], P[1], P[2] + (pb - P[2]) * t1], t1);
          const Q0: V3 = carve([Q[0], Q[1], Q[2] + (qb - Q[2]) * t0], t0), Q1: V3 = carve([Q[0], Q[1], Q[2] + (qb - Q[2]) * t1], t1);
          let n = n0;
          if (!I.flatFace) { n = norm(cross([Q1[0] - P0[0], Q1[1] - P0[1], Q1[2] - P0[2]], [Q0[0] - P1[0], Q0[1] - P1[1], Q0[2] - P1[2]])); if (dot(n, n0) < 0) n = [-n[0], -n[1], -n[2]]; }
          // the root mat under the sod, then bare soil darkening down the cut
          // (the face's soil, as the corner's drop it meets carries it: a cut in shade from every side that sees it)
          const col = (t: number): V3 => { const k = t < 0.15 ? 0.6 : 1; return mixv(mixv(soil, soilDark, 0.3), soilDark, Math.min(1, t)).map((v) => v * k) as V3; };
          const c0 = I.parts ? ([0, 0, 1] as V3) : col(t0), c1 = I.parts ? ([0, 0, 1] as V3) : col(t1);
          bank.v(P0, n, c0); bank.v(Q0, n, c0); bank.v(Q1, n, c1);
          bank.v(P0, n, c0); bank.v(Q1, n, c1); bank.v(P1, n, c1);
        }
      }
    }

    // ---- TALUS: slumped soil at the foot of the face (toward his eye) and round the corner, from a line along the
    // walls (never above his frame's foot where his frame looks, rising to just under the top past his frame's left
    // edge so the face's far end sinks into it) out over a spread that grows with its height, (1 - t)^1.6, into the
    // lidar's ground
    const faceTop = (b: number) => { const x = Math.max(0, Math.min(ib - 1e-6, (b - B0) / db)); const i = Math.floor(x), t = x - i; return grid[i][0][2] * (1 - t) + grid[i + 1][0][2] * t; };
    const hA = (b: number) => Math.min(faceTop(b) - 0.3, zLim(L) + Math.max(0, FRAME_LEFT - 1 - b) * 0.12);
    const dbT = 0.4, drT = 0.15;
    const j0 = Math.floor((B0 - 3 - bS) / dbT), j1 = Math.ceil(22 / dbT), q0 = -Math.ceil(2.6 / drT), q1 = Math.ceil(5.3 / drT);
    const tv: V3[][] = [], tl: number[][] = [];
    for (let j = j0; j <= j1; j++) {
      const row: V3[] = [], rl: number[] = [];
      for (let q = q0; q <= q1; q++) {
        const b = bS + j * dbT, r = L + q * drT;
        let h0: number, gO: number, s: number, key: number;
        // (its line along the walls lies up to 20 cm under them, unevenly, so the wall's foot is not ruled)
        const hSu = (r: number) => hS(r) - 0.1 * (1 + wob(r * 4.1 + 7));
        const hAu = (b: number) => hA(b) - 0.08 * (1 + wob(b * 0.8 + 2));
        if (j <= 0 && q >= 0) { if (j === 0) { h0 = hSu(r); gO = g(bS, r); key = r * 3; } else { h0 = hAu(b); gO = g(b, L); key = b; } s = 0; if (j < 0 && q > 0) { h0 = -1e9; } }
        else if (j <= 0) { h0 = hAu(b); gO = g(b, L); s = L - r; key = b; }
        else if (q >= 0) { h0 = hSu(r); gO = g(bS, r); s = (b - bS) * RAD * r; key = r * 3; }
        else { h0 = Math.min(hAu(bS), hSu(L)); gO = g(bS, L); s = Math.hypot(L - r, (b - bS) * RAD * L); key = bS; }
        const l0 = Math.max(0, h0 - gO);
        const spread = Math.min(1.4, Math.max(0.35, 0.35 + 0.5 * l0)) * (1 + 0.2 * wob(key * 0.7 + 3));
        const t = s / spread;
        const l = t >= 1 ? 0 : l0 * (1 - t) ** 1.8;
        const [e, n] = at(b, r);
        let z = groundAt(e, n) + over(l) + (l > 0 ? 0 : -0.1);
        // where his frame looks (past its left edge), never above its foot
        if (b > FRAME_LEFT - 1.5) z = Math.min(z, zLim(r) - 0.02);
        row.push([e, n, z]); rl.push(l);
      }
      tv.push(row); tl.push(rl);
    }
    for (let j = 0; j < j1 - j0; j++) for (let q = 0; q < q1 - q0; q++) {
      // (inside the body: behind the face and short of the side)
      if (j + j0 + 1 <= 0 && q + q0 >= 0) continue;
      if (Math.max(tl[j][q], tl[j + 1][q], tl[j + 1][q + 1], tl[j][q + 1]) <= 0.02) continue;
      const a = tv[j][q], b = tv[j + 1][q], c = tv[j + 1][q + 1], d = tv[j][q + 1];
      const lm = (tl[j][q] + tl[j + 1][q] + tl[j + 1][q + 1] + tl[j][q + 1]) / 4;
      const slump = (nz: number): V3 => { const c = ground(nz); const s = 0.6 * (1 - smooth(0.15, 0.6, lm)); return mixv(c, COVER, s); };
      tri2(a, b, c, I.parts ? flat(0, 1, 0) : slump); tri2(a, c, d, I.parts ? flat(0, 1, 0) : slump);
    }
  };
  {
    const db = 0.25, dr = 0.2;
    const nb = Math.ceil((B1 + 0.8 - B0) / db), nr = Math.ceil(4.4 / dr);
    const top = (b: number, r: number): V3 => { const [e, n] = at(b, r); const l = lift(b, r); return [e, n, groundAt(e, n) + l - 0.08 + (l > 0 ? (R() - 0.5) * 0.03 : -0.1)]; };
    const grid: V3[][] = [];
    for (let i = 0; i <= nb; i++) { const row: V3[] = []; for (let k = 0; k <= nr; k++) row.push(top(B0 + i * db, LIP_DISTANCE + k * dr)); grid.push(row); }
    // (keep false: the triangle is worked out and its random draws taken, so what is kept comes out as it always
    // did, but it is not laid: round seven's bank replaces it)
    const tri = (a: V3, b: V3, c: V3, col: (p: V3) => V3, keep = true, strip = false) => {
      let n = norm(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
      if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
      // (steep ground behind the lip is bare soil, not the terrace's cover)
      const cc = n[2] < 0.6 ? (p: V3): V3 => mixv(soil, soilDark, 0.3).map((v) => v * (0.85 + 0.3 * R())) as V3 : col;
      let ca = cc(a), cb = cc(b), cd = cc(c);
      if (I.parts && strip) ca = cb = cd = [0.3, 0, 0.3];
      if (keep) { bank.v(a, n, ca); bank.v(b, n, cb); bank.v(c, n, cd); }
    };
    const ib = Math.min(nb, Math.round((B1 - B0) / db));
    const liftAt = (p: V3) => { const e = p[0] - E, n = p[1] - N; return lift(bearingOf([e, n, 0]), Math.hypot(e, n)); };
    // (the litter and root mat under the crown, darker within a metre and a half of the lip)
    const topCol = (p: V3): V3 => { const r = Math.hypot(p[0] - E, p[1] - N) - LIP_DISTANCE; const k = (0.8 + 0.3 * R()) * (r < 1.2 ? 0.7 : 1.25); return [topC[0] * k, topC[1] * k, topC[2] * k]; };
    for (let i = 0; i < nb; i++) for (let k = 0; k < nr; k++) {
      const a = grid[i][k], b = grid[i + 1][k], c = grid[i + 1][k + 1], d = grid[i][k + 1];
      if (Math.max(liftAt(a), liftAt(b), liftAt(c), liftAt(d)) <= 0.02) continue;
      // round seven keeps the level top his frame sees (to 7.8 m) and the corner's drop (one column past the side's
      // line; the next, all under his frame's foot, goes to the talus) and lays its own back behind them
      const keep = I.old || (k <= 2 && i <= ib);
      tri(a, b, c, topCol, keep, i === ib); tri(a, c, d, topCol, keep, i === ib);
    }
    // the face along the lip, from the raised top down under the lidar's ground, facing the eye; soil, a dark mat of
    // roots under its lip, darker toward its foot
    const face = (p: V3, q: V3, pTop: number, qTop: number, keep = true) => {
      const pb = groundAt(p[0], p[1]) - 0.4, qb = groundAt(q[0], q[1]) - 0.4;
      if (pTop - pb < 0.45 && qTop - qb < 0.45) return;
      const n = norm(cross([q[0] - p[0], q[1] - p[1], 0], [0, 0, 1]));
      const toEye = norm([E - p[0], N - p[1], 0]);
      const nn: V3 = dot(n, toEye) < 0 ? [-n[0], -n[1], -n[2]] : n;
      const steps = 6;
      for (let s = 0; s < steps; s++) {
        const t0s = s / steps, t1s = (s + 1) / steps;
        const P0: V3 = [p[0], p[1], pTop + (pb - pTop) * t0s], P1: V3 = [p[0], p[1], pTop + (pb - pTop) * t1s];
        const Q0: V3 = [q[0], q[1], qTop + (qb - qTop) * t0s], Q1: V3 = [q[0], q[1], qTop + (qb - qTop) * t1s];
        const col = (t: number): V3 => { const k = (0.8 + 0.35 * R()) * (t < 0.12 ? 0.55 : 1); return mixv(soil, soilDark, Math.min(1, t * 0.9)).map((v) => v * k) as V3; };
        const c0 = col(t0s), c1 = col(t1s);
        if (!keep) continue;
        bank.v(P0, nn, c0); bank.v(Q0, nn, c0); bank.v(Q1, nn, c1);
        bank.v(P0, nn, c0); bank.v(Q1, nn, c1); bank.v(P1, nn, c1);
      }
    };
    // (round eight lays its own face, ERODED below; the flat one stays under &lip=flat and &lip=old)
    const flatFace = !!I.old || !!I.flatFace;
    for (let i = 0; i < nb; i++) {
      const a = grid[i][0], b = grid[i + 1][0];
      face(a, b, a[2], b[2], I.old || (flatFace && i <= ib));
    }
    if (!flatFace) eroded(grid, ib, db);
    // the corner's side toward the river: from the face's end straight away from the eye
    for (let k = 0; k < nr; k++) {
      const a = grid[ib][k], b = grid[ib][k + 1];
      face(a, b, a[2], b[2], !!I.old);
    }
    if (!I.old) bluff(grid, ib, db, dr);
  }

  // ---------------------------------------------------------------- the bush
  const bushOut = new Out(), woodOut = new Out();
  const plant = grow({ seed: I.seed, species: 'sage', habit: 'round', height: 1.1, width: 2.5, dead: 0.45, stalks: 0.4 });
  const yaw = 2.2;
  const cyw = Math.cos(yaw), syw = Math.sin(yaw);
  let footB = 236.5;
  const footD = LIP_DISTANCE + 0.3;
  // per bearing bin (0.25 degrees from 220 to 250): the crown's vertical scale
  const BIN0 = 220, BINS = 120, BW = 0.25;
  const scale = new Float32Array(BINS).fill(1);
  const scaleAt = (b: number) => { const x = (b - BIN0) / BW; const i = Math.max(0, Math.min(BINS - 2, Math.floor(x))); const t = Math.max(0, Math.min(1, x - i)); return scale[i] * (1 - t) + scale[i + 1] * t; };
  let foot: V3 = [0, 0, 0];
  const place = (q: readonly number[] | Float32Array, o: number, warp: boolean): V3 => {
    const x = q[o], y = q[o + 1], z = q[o + 2];
    const e = foot[0] + x * cyw - z * syw, n = foot[1] + x * syw + z * cyw;
    const s = warp ? scaleAt(bearingOf([e - E, n - N, 0])) : 1;
    return [e, n, foot[2] + y * s];
  };
  const setFoot = () => { const [e, n] = at(footB, footD); foot = [e, n, lipUp - 0.05]; };
  const BL = plant.blades, nbl = plant.bladeCount;
  /** the blade's three corners in the plant's own frame (as sage/materials.ts builds them: point, then the wide end) */
  const corners = (k: number): [V3, V3, V3, V3] => {
    const o = k * BLADE_FLOATS;
    const p: V3 = [BL[o], BL[o + 1], BL[o + 2]], ax: V3 = [BL[o + 4], BL[o + 5], BL[o + 6]], hw = BL[o + 7], roll = BL[o + 11];
    const dir = norm(ax);
    const sg = dir[2] >= 0 ? 1 : -1, a = -1 / (sg + dir[2]), b = dir[0] * dir[1] * a;
    const b1: V3 = [sg * dir[0] * dir[0] * a + 1, sg * b, -sg * dir[0]], b2: V3 = [b, dir[1] * dir[1] * a + sg, -dir[1]];
    const side: V3 = [b1[0] * Math.cos(roll) + b2[0] * Math.sin(roll), b1[1] * Math.cos(roll) + b2[1] * Math.sin(roll), b1[2] * Math.cos(roll) + b2[2] * Math.sin(roll)];
    const w = add(p, ax);
    return [p, add(w, side, hw), add(w, side, -hw), [side[0] * hw, side[1] * hw, side[2] * hw]];
  };
  const flat = new Float32Array(nbl * 9);
  const isStalk = new Uint8Array(nbl);
  for (let k = 0; k < nbl; k++) { const kv = BL[k * BLADE_FLOATS + 10] + 0.5; isStalk[k] = Math.floor(kv) - Math.floor(kv / 8) * 8 === SAGE_STALK ? 1 : 0; }
  const sun = norm(I.sun);
  for (let k = 0; k < nbl; k++) { const c = corners(k); flat.set(c[0], k * 9); flat.set(c[1], k * 9 + 3); flat.set(c[2], k * 9 + 6); }
  const topRow = (x: number) => { let i = 0; while (i < HIS_TOP.length - 1 && HIS_TOP[i + 1][0] < x) i++; const [x0, y0] = HIS_TOP[i], [x1, y1] = HIS_TOP[Math.min(i + 1, HIS_TOP.length - 1)]; return x1 === x0 ? y0 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0); };
  // his top per bin, as an elevation from his eye
  const target = new Float32Array(BINS).fill(NaN);
  for (let x = 0; x <= 660; x += 2) {
    const d = ray(x, topRow(Math.max(20, Math.min(640, x))));
    const i = Math.round((bearingOf(d) - BIN0) / BW);
    if (i >= 0 && i < BINS) target[i] = elevOf(d);
  }
  const rightB = bearingOf(ray(HIS_RIGHT.x, (HIS_RIGHT.rows[0] + HIS_RIGHT.rows[1]) / 2));
  const elA = elevOf(ray(HIS_RIGHT.x, HIS_RIGHT.rows[0])), elB = elevOf(ray(HIS_RIGHT.x, HIS_RIGHT.rows[1]));
  for (let pass = 0; pass < 4; pass++) {
    setFoot();
    // the crown's right edge (its outermost bearing in his rows 1400 to 1520) to his
    // the crown's bulk, not its finest tips: the leaves' 97th percentile of elevation per bin (his outline is read
    // on the solid crown), the 99.5th of bearing in his rows for the right edge
    const band: number[] = [];
    const per: { el: number; d: number; up: number }[][] = Array.from({ length: BINS }, () => []);
    for (let k = 0; k < nbl * 3; k++) {
      if (isStalk[Math.floor(k / 3)]) continue;
      const p = place(flat, k * 3, pass > 0);
      const d: V3 = [p[0] - E, p[1] - N, p[2] - U];
      const b = bearingOf(d), el = elevOf(d);
      if (el <= elA && el >= elB) band.push(b);
      const i = Math.round((b - BIN0) / BW);
      if (i >= 0 && i < BINS) per[i].push({ el, d: Math.hypot(d[0], d[1]), up: p[2] });
    }
    band.sort((a, b) => a - b);
    const maxB = band.length ? band[Math.floor(band.length * 0.995)] : -1;
    const topEl = new Float32Array(BINS).fill(-90), topD = new Float32Array(BINS), topUp = new Float32Array(BINS);
    for (let i = 0; i < BINS; i++) {
      const L = per[i];
      if (L.length < 20) continue;
      L.sort((a, b) => a.el - b.el);
      const q = L[Math.floor(L.length * 0.97)];
      topEl[i] = q.el; topD[i] = q.d; topUp[i] = q.up;
    }
    if (pass < 3 && maxB > 0) footB += rightB - maxB;
    // the vertical scale per bin that puts the crown's top on his
    const want = new Float32Array(BINS);
    for (let i = 0; i < BINS; i++) {
      if (!(topEl[i] > -89) || !Number.isFinite(target[i])) { want[i] = NaN; continue; }
      const upT = U + Math.tan(target[i] * RAD) * topD[i];
      const s0 = scaleAt(BIN0 + i * BW);
      want[i] = Math.max(0.55, Math.min(1.8, (s0 * (upT - foot[2])) / Math.max(0.05, topUp[i] - foot[2])));
    }
    // smoothed (a 1 degree window) and carried flat past his frame's edge
    for (let i = 0; i < BINS; i++) {
      let s = 0, w = 0;
      for (let j = -4; j <= 4; j++) { const v = want[i + j]; if (i + j >= 0 && i + j < BINS && Number.isFinite(v)) { const k = Math.exp(-(j * j) / 8); s += v * k; w += k; } }
      if (w > 0) scale[i] = s / w;
    }
    let first = -1;
    for (let i = 0; i < BINS; i++) if (Number.isFinite(want[i])) { first = i; break; }
    if (first > 0) for (let i = 0; i < first; i++) scale[i] = scale[first];
  }
  setFoot();
  // the blades as triangles: colour by kind and the blade's own light and sky, the normal the crown's leaning on the leaf's
  const P = I.floraOld ? PALETTE_OLD : PALETTE;
  const sunAo = (sky: number) => 0.5 + 0.5 * sky;
  /** his crown is warmer than the flat's sage (his frame's crown median 99, 91, 71) */
  const warm: V3 = [1.3, 1.18, 1.05];
  for (let k = 0; k < nbl; k++) {
    const o = k * BLADE_FLOATS;
    const skyI = Math.floor((BL[o + 3] + 0.5) / 32), sky = skyI / 31, deep = (BL[o + 3] - skyI * 32) / 31;
    const kv = BL[o + 10] + 0.5, valI = Math.floor(kv / 8), kind = Math.floor(kv) - valI * 8, val = valI / 127;
    const [footC, tipC] = kind === SAGE_STALK ? [P.stalkFoot, P.stalkTip] : kind === INNER_LEAF ? [P.innerFoot, P.innerTip] : kind === DRY_LEAF ? [P.dryFoot, P.dryTip] : [P.sageFoot, P.sageTip];
    const lightK = (0.78 + 0.44 * val) * sunAo(sky) * (1 - 0.3 * (kind === SAGE_STALK ? 0 : deep));
    const a = place(flat, k * 9, true), b = place(flat, k * 9 + 3, true), c = place(flat, k * 9 + 6, true);
    // the crown's outward normal (octahedral, as materials.ts unfolds it), turned by the bush's yaw
    const ox = BL[o + 8], oz = BL[o + 9];
    const ny = 1 - Math.abs(ox) - Math.abs(oz), fold = Math.max(-ny, 0);
    const cn0 = norm([ox + (ox >= 0 ? -fold : fold), ny, oz + (oz >= 0 ? -fold : fold)]);
    const crownN: V3 = norm([cn0[0] * cyw - cn0[2] * syw, cn0[0] * syw + cn0[2] * cyw, cn0[1]]);
    let bn = norm(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
    if (dot(bn, crownN) < 0) bn = [-bn[0], -bn[1], -bn[2]];
    const nrm = norm(add(add(bn, crownN, 1.4), sun, 0.9));
    const side0 = corners(k)[3];
    const sideR: V3 = [side0[0] * cyw - side0[2] * syw, side0[0] * syw + side0[2] * cyw, side0[1]];
    const hA = Math.max(0, a[2] - foot[2]), hB = Math.max(0, b[2] - foot[2]);
    const ph = ((k * 0.618034) % 1) * 6.283;
    const cA = footC.map((v, i) => v * lightK * warm[i]) as V3, cB = tipC.map((v, i) => v * lightK * warm[i]) as V3;
    if (kind === INNER_LEAF) {
      // the body's fascicle is a fan of three leaves from one foot (as sage/materials.ts cuts it), not one flake
      const sub: V3 = [sideR[0] / 6, sideR[1] / 6, sideR[2] / 6];
      for (const u of [0.17, 0.5, 0.83]) {
        const m: V3 = [b[0] + (c[0] - b[0]) * u, b[1] + (c[1] - b[1]) * u, b[2] + (c[2] - b[2]) * u];
        const hw: V3 = [(c[0] - b[0]) * 0.06, (c[1] - b[1]) * 0.06, (c[2] - b[2]) * 0.06];
        bushOut.v(a, nrm, cA, sub, 0, hA, ph);
        bushOut.v(add(m, hw, -1), nrm, cB, sub, 1, hB, ph);
        bushOut.v(add(m, hw), nrm, cB, sub, -1, hB, ph);
      }
      continue;
    }
    bushOut.v(a, nrm, cA, sideR, 0, hA, ph);
    bushOut.v(b, nrm, cB, sideR, 1, hB, ph);
    bushOut.v(c, nrm, cB, sideR, -1, hB, ph);
  }
  // the wood: each segment a five-sided tapering stem, bark or dead grey wood, darker where the crown hides it
  const W = plant.wood;
  for (let k = 0; k < plant.woodCount; k++) {
    const o = k * WOOD_FLOATS;
    const a = place(W, o, true), b = place(W, o + 4, true);
    const ra = W[o + 3], rb = W[o + 7], sky = W[o + 8], dead = W[o + 9] > 0.5, rnd = W[o + 11];
    const ax = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const ref: V3 = Math.abs(ax[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const u = norm(cross(ax, ref)), v = cross(ax, u);
    const col = (dead ? mixv(P.deadDark, P.deadLight, rnd) : mixv(P.barkDark, P.barkLight, rnd * 0.45)).map((x) => x * (0.3 + 0.7 * sky)) as V3;
    const hA = Math.max(0, a[2] - foot[2]), hB = Math.max(0, b[2] - foot[2]);
    const ph = ((k * 0.618034) % 1) * 6.283;
    const S = 5;
    for (let s = 0; s < S; s++) {
      const t0w = (s / S) * 6.283, t1w = ((s + 1) / S) * 6.283;
      const d0: V3 = add([0, 0, 0], add(u.map((x) => x * Math.cos(t0w)) as V3, v, Math.sin(t0w)));
      const d1: V3 = add([0, 0, 0], add(u.map((x) => x * Math.cos(t1w)) as V3, v, Math.sin(t1w)));
      const A0 = add(a, d0, ra), A1 = add(a, d1, ra), B0w = add(b, d0, rb), B1w = add(b, d1, rb);
      woodOut.v(A0, d0, col, [0, 0, 0], 0, hA, ph); woodOut.v(B0w, d0, col, [0, 0, 0], 0, hB, ph); woodOut.v(B1w, d1, col, [0, 0, 0], 0, hB, ph);
      woodOut.v(A0, d0, col, [0, 0, 0], 0, hA, ph); woodOut.v(B1w, d1, col, [0, 0, 0], 0, hB, ph); woodOut.v(A1, d1, col, [0, 0, 0], 0, hA, ph);
    }
  }

  // ---------------------------------------------------------------- the thistles
  const th = new Out();
  const T = rng(I.seed ^ 0x7157);
  const stemGreen = lin(150, 158, 120), stemPale = lin(186, 188, 158), leafGreen = lin(112, 124, 84), spineC = lin(222, 210, 168);
  const bractC = lin(112, 120, 80), bractTip = lin(162, 152, 112), purple = lin(178, 44, 146), purpleDark = lin(122, 26, 96);
  const pappus = lin(206, 188, 150), pappusDark = lin(146, 122, 92), budC = lin(126, 136, 90), seedBract = lin(150, 128, 92);
  // a thin segment drawn as a ribbon pair (two crossed blades), widened by the material under a pixel and a half
  const ribbon = (a: V3, b: V3, wa: number, wb: number, ca: V3, cb: V3, sa: number, sb: number, ph: number) => {
    const ax = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    for (const ref of [[0, 0, 1], [1, 0, 0]] as V3[]) {
      const s = norm(cross(ax, Math.abs(dot(ax, ref)) > 0.95 ? [0, 1, 0] : ref));
      const n = norm(cross(ax, s));
      const SA: V3 = [s[0] * wa, s[1] * wa, s[2] * wa], SB: V3 = [s[0] * wb, s[1] * wb, s[2] * wb];
      th.v(add(a, SA), n, ca, SA, 1, sa, ph); th.v(add(b, SB), n, cb, SB, 1, sb, ph); th.v(add(b, SB, -1), n, cb, SB, -1, sb, ph);
      th.v(add(a, SA), n, ca, SA, 1, sa, ph); th.v(add(b, SB, -1), n, cb, SB, -1, sb, ph); th.v(add(a, SA, -1), n, ca, SA, -1, sa, ph);
    }
  };
  /** a flat triangle (a leaf lobe, a spine, a bract, a floret), widened like a blade */
  const blade = (p: V3, tip: V3, half: V3, c0: V3, c1: V3, s0: number, s1: number, ph: number) => {
    let n = norm(cross([tip[0] - p[0], tip[1] - p[1], tip[2] - p[2]], half));
    if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
    n = norm(add(n, sun, 0.5));
    th.v(add(p, half), n, c0, half, 1, s0, ph); th.v(add(p, half, -1), n, c0, half, -1, s0, ph); th.v(tip, n, c1, [0, 0, 0], 0, s1, ph);
  };
  // the stems' feet and their heads
  const stemFoot: V3[] = STEMS.map(([x, d]) => {
    const r0 = ray(x, 1800);
    const fw = Math.hypot(r0[0], r0[1]);
    const [e, n] = [E + (r0[0] / fw) * d, N + (r0[1] / fw) * d];
    return [e, n, groundAt(e, n)];
  });
  const heads = HIS_HEADS.map(([x, y, px, kind, stem]) => {
    const d = STEMS[stem][1] + (T() - 0.5) * 0.25;
    const r0 = ray(x, y);
    const fw = Math.hypot(r0[0], r0[1]);
    const p: V3 = [E + r0[0] * (d / fw), N + r0[1] * (d / fw), U + r0[2] * (d / fw)];
    const dist = Math.hypot(p[0] - E, p[1] - N, p[2] - U);
    return { p, size: (px / f) * dist, kind, stem };
  });
  let maxH = 0;
  for (const s of stemFoot) for (const h of heads) maxH = Math.max(maxH, h.p[2] - s[2]);
  const swayOf = (p: V3, s: V3) => Math.max(0, p[2] - s[2]) / Math.max(1, maxH);
  for (let si = 0; si < STEMS.length; si++) {
    const F = stemFoot[si];
    const mine = heads.filter((h) => h.stem === si).sort((a, b) => b.p[2] - a.p[2]);
    if (!mine.length) continue;
    const ph = T() * 6.283;
    // the main stem: from the foot to the highest head, gently bowed; each other head on a branch from the stem below it
    const top = mine[0].p;
    const pts: V3[] = [];
    const bow: V3 = [(T() - 0.5) * 0.08, (T() - 0.5) * 0.08, 0];
    for (let i = 0; i <= 12; i++) { const t = i / 12; const k = Math.sin(t * Math.PI); pts.push([F[0] + (top[0] - F[0]) * t + bow[0] * k, F[1] + (top[1] - F[1]) * t + bow[1] * k, F[2] + (top[2] - F[2]) * t]); }
    for (let i = 0; i < 12; i++) {
      const t = i / 12;
      ribbon(pts[i], pts[i + 1], 0.0022 * (1 - t * 0.4), 0.0022 * (1 - (t + 1 / 12) * 0.4), mixv(stemGreen, stemPale, t), mixv(stemGreen, stemPale, t + 0.08), swayOf(pts[i], F), swayOf(pts[i + 1], F), ph);
      // the stem's spiny wings: a few spines a segment
      for (let s = 0; s < 3; s++) {
        const q = mixv(pts[i], pts[i + 1], T());
        const a2 = T() * 6.283;
        const out: V3 = [Math.cos(a2), Math.sin(a2), 0.25];
        blade(q, add(q, out, 0.012 + 0.01 * T()), [0, 0, 0.0012], spineC, spineC, swayOf(q, F), swayOf(q, F), ph);
      }
    }
    // the leaves on the stem: lance-shaped, deeply lobed, every lobe ending in a spine; small and few high up
    for (let L = 0; L < 7; L++) {
      const t = 0.08 + L * 0.13 + T() * 0.05;
      if (t > 0.92) break;
      const i = Math.min(11, Math.floor(t * 12));
      const q = pts[i];
      const az = T() * 6.283;
      const len = (0.16 - 0.12 * t) * (0.8 + 0.4 * T());
      const dirL = norm([Math.cos(az), Math.sin(az), 0.35 + 0.5 * t]);
      const sideL = norm(cross(dirL, [0, 0, 1]));
      const lobes = 5;
      for (let k = 0; k < lobes; k++) {
        const u0 = k / lobes, u1 = (k + 1) / lobes;
        const m0 = add(q, dirL, len * u0), m1 = add(q, dirL, len * u1);
        const w = len * 0.22 * Math.sin((u0 + 0.1) * Math.PI) ;
        for (const sg of [1, -1]) {
          const lobeTip = add(add(m1, sideL, sg * w * 1.6), [0, 0, 1], w * 0.3);
          blade(mixv(m0, m1, 0.3), lobeTip, sideL.map((x) => x * w * 0.5 * sg) as V3, leafGreen, mixv(leafGreen, stemPale, 0.3), swayOf(q, F), swayOf(m1, F), ph);
          blade(lobeTip, add(lobeTip, norm(add(sideL.map((x) => x * sg) as V3, dirL)), 0.012), [0, 0, 0.0008], spineC, spineC, swayOf(m1, F), swayOf(m1, F), ph);
        }
        ribbon(m0, m1, w * 0.35, w * 0.3, leafGreen, leafGreen, swayOf(m0, F), swayOf(m1, F), ph);
      }
    }
    for (let hi = 0; hi < mine.length; hi++) {
      const h = mine[hi];
      let from = top;
      if (hi > 0) {
        // the branch leaves the stem at a node somewhat below the head
        let best = 0, bd = Infinity;
        for (let i = 0; i <= 12; i++) { const dz = pts[i][2] - (h.p[2] - 0.12 - 0.1 * T()); const dd = Math.abs(dz); if (dd < bd) { bd = dd; best = i; } }
        from = pts[best];
        const mid: V3 = [(from[0] + h.p[0]) / 2, (from[1] + h.p[1]) / 2, (from[2] + h.p[2]) / 2 + 0.03];
        ribbon(from, mid, 0.0016, 0.0014, stemGreen, stemPale, swayOf(from, F), swayOf(mid, F), ph);
        ribbon(mid, h.p, 0.0014, 0.0013, stemPale, stemPale, swayOf(mid, F), swayOf(h.p, F), ph);
      }
      // the head: a globe of spine-tipped bracts; open: a purple brush of florets on top; gone to seed: a pale puff of
      // pappus; a bud: the globe alone, tight and green
      const r = h.size * (h.kind === 0 ? 0.5 : h.kind === 1 ? 0.5 : 0.46);
      const sw = swayOf(h.p, F);
      const C: V3 = [h.p[0], h.p[1], h.p[2] - r * 0.2];
      const nb = h.kind === 0 ? 40 : 56;
      for (let k = 0; k < nb; k++) {
        const zz = 1 - 2 * ((k + 0.5) / nb) * 0.85, rr = Math.sqrt(1 - zz * zz), ang = k * 2.39996;
        const nrm: V3 = [rr * Math.cos(ang), rr * Math.sin(ang), zz];
        const base = add(C, nrm, r * 0.7);
        const tip = add(add(C, nrm, r * 1.02), [0, 0, 1], r * 0.12);
        const half = norm(cross(nrm, [0, 0, 1])).map((x) => x * r * 0.42) as V3;
        blade(base, tip, half, h.kind === 0 ? budC : h.kind === 2 ? seedBract : bractC, h.kind === 2 ? pappusDark : bractTip, sw, sw, ph);
        blade(tip, add(tip, nrm, r * 0.2), [0, 0, r * 0.02], spineC, spineC, sw, sw, ph);
      }
      // the globe's own body under the bracts
      for (let k = 0; k < 24; k++) {
        const a0 = (k / 24) * 6.283, a1 = ((k + 1) / 24) * 6.283;
        for (const zz of [-0.5, 0.2]) {
          const p0: V3 = add(C, [Math.cos(a0) * Math.sqrt(1 - zz * zz), Math.sin(a0) * Math.sqrt(1 - zz * zz), zz], r * 0.78);
          const p1: V3 = add(C, [Math.cos(a1) * Math.sqrt(1 - zz * zz), Math.sin(a1) * Math.sqrt(1 - zz * zz), zz], r * 0.78);
          const p2: V3 = add(C, [0, 0, zz < 0 ? -1 : 1], r * 0.78);
          const n0 = norm([p0[0] - C[0], p0[1] - C[1], p0[2] - C[2]]);
          th.v(p0, n0, h.kind === 0 ? budC : bractC, [0, 0, 0], 0, sw, ph); th.v(p1, n0, h.kind === 0 ? budC : bractC, [0, 0, 0], 0, sw, ph); th.v(p2, n0, h.kind === 0 ? budC : bractC, [0, 0, 0], 0, sw, ph);
        }
      }
      if (h.kind === 1 || h.kind === 0) {
        // florets: a brush of thin purple tubes from the globe's top, spreading (a bud shows only a purple tip)
        const nf = h.kind === 1 ? 120 : 10;
        const reach = h.kind === 1 ? r * 1.0 : r * 0.35;
        for (let k = 0; k < nf; k++) {
          const ang = k * 2.39996, rr = Math.sqrt((k + 0.5) / nf) * 0.72;
          const base: V3 = add(C, [Math.cos(ang) * rr, Math.sin(ang) * rr, 0.8], r);
          const out: V3 = norm([Math.cos(ang) * rr * 1.2, Math.sin(ang) * rr * 1.2, 1]);
          blade(base, add(base, out, reach * (0.75 + 0.5 * T())), [Math.cos(ang + 1.57) * r * 0.09, Math.sin(ang + 1.57) * r * 0.09, 0], purpleDark, purple, sw, sw, ph);
        }
      } else {
        // gone to seed: the pappus, a pale silky puff spilling out of the open globe
        for (let k = 0; k < 160; k++) {
          const zz = 1 - ((k + 0.5) / 160) * 0.85, rr = Math.sqrt(Math.max(0, 1 - zz * zz)), ang = k * 2.39996;
          const out: V3 = [rr * Math.cos(ang), rr * Math.sin(ang), Math.max(zz, -0.3)];
          const base = add(C, [out[0] * 0.3, out[1] * 0.3, 0.6], r);
          blade(base, add(base, out, r * (0.45 + 0.3 * T())), norm(cross(out, Math.abs(out[2]) > 0.95 ? [1, 0, 0] : [0, 0, 1])).map((x) => x * r * 0.2) as V3, pappusDark, pappus, sw, sw, ph);
        }
      }
    }
  }

  const bush = bushOut.part(toWorld), woodP = woodOut.part(toWorld), bankP = bank.part(toWorld), thP = th.part(toWorld);
  return {
    bush, wood: woodP, bank: bankP, thistle: thP,
    stats: { bushBlades: nbl, bushWood: plant.woodCount, thistleTris: thP.count / 3, bankTris: bankP.count / 3, ms: Math.round(performance.now() - t0), foot, lip: { distance: LIP_DISTANCE, up: lipUp }, heads: heads.length },
  };
}
