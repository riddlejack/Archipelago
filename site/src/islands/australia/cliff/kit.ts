// Round six, trial 1 (`?rock=kit`): the stretch of wall A in his frame (stations 34 to 186, the foot to the brink)
// built from scanned rock instead of the painted sheet. cliff.ts calls build() before it makes the face's meshes.
//
// The rock: three CC0 photogrammetry scans of bedded sea-cliff limestone (Poly Haven's coastal_cliff_02, _04, _01, the
// Smugglers Cove set), made into a library by pipeline/australia_rock/kit/bake_kit.mjs (its head: simplified to two
// levels, the depth high-passed so only the rock's own shape from centimetres to a few metres is kept, triangles in
// 1 m columns, the textures in two atlases), served from /_islands/australia/kit/.
//
// The laying. The face is cut into tiers TIER.step metres high (overlapping TIER.over) and each tier into pieces 8 to
// 15 m along (overlapping OVER); each piece is a window of one scan at its own size (a little taller where a scan's face
// is short: at most 1.25), mirrored at random, the scans by height (the notched one low, the blocky one high). A
// piece is bent onto the face's measured sheet (face.ts pointAt: his foot and brink, the overhang under the pale bed,
// the alcove, the undercut foot): a vertex at (u, v, d) in the scan goes to station s along the wall, height y, and d
// metres out along the station's normal from the sheet. Its edges dive EDGE metres behind over the overlap, so two
// neighbours cross inside the overlap and no cut edge shows. Under the talus the piece stands behind it (the sheet is
// read at the talus top); over the brink it stops under the cap. The old sheet sinks SINK metres behind the stretch
// (its face rows only: the cap, the bank and the talus stay), so it shows only in the deepest cracks, and comes back
// over 4 m at each end (the join).
//
// Colour: the unit's colour from today's table (material.ts ALBEDO, the units' heights per station as face.ts and
// material.ts map them: the grey lower third, the burrowed band, the pale bed, the gold face and its three dark beds)
// with his cover's marks (the stain map: dark, green, pale and the wash) per vertex, times the scan's own detail
// about its mean (the atlas). Light as the face's (material.ts): the sun and its shadow, the sky by the sheet's own
// occlusion (face.ts occ) and SKY_DIR, the beach's light thrown back (bounce.ts) by the perturbed normal, the scan's
// own ambient occlusion on both.
//
// Levels: chunks of CHUNK metres of wall; the coarse level for all at mount, the fine one within NEAR metres of the
// camera (one chunk a frame). Lab: window.__kit reports pieces, chunks and triangles drawn; ?kitdebug=ends (r3) colours
// the ends' runs (red within END, green within HIDE.out, blue 5 m station bands); ?kitnor=0 drops the normal
// map, ?kitsink=<m> the old sheet's sink, ?kitseed=<n> another laying, ?kitdebug=pieces colours each piece.
import { BufferAttribute, BufferGeometry, Group, InterleavedBuffer, InterleavedBufferAttribute, Mesh, MeshStandardNodeMaterial, NoColorSpace, Vector3 } from 'three/webgpu';
import { attribute, cameraViewMatrix, clamp, cross, dFdx, dFdy, dot, float, inverseSqrt, max, min, mix, smoothstep, normalize, normalWorldGeometry, positionWorld, pow, sqrt, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { IslandContext } from '../../types';
import { loadTexture } from '../../textures';
import { FIELD, bedY, field, pointAt, type FaceMeta, type Wall } from './face';
import { stripBounce } from './bounce';
import { ALBEDO, SAND, SEA, type CliffTextures } from './material';
import { REF } from './face';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const BASE = `${((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/australia/kit`;

/** The stretch (wall A's stations: his frame is s0 to s1) and where the pieces start and end: (r2) in the face's own
 *  gullies on either side of it (s 22.4 and 226.1, face-lookout.json), so the rock meets the painted face where the
 *  wall itself breaks, in a recess, and not in the open face (the first draft's hard vertical seam at 186). */
export const STRETCH = { wall: 'A', s0: 34, s1: 186, lay0: 22.4, lay1: 226.1 };
/** (r2) At the stretch's two ends the rock eases out: over the last END metres it sinks gently to END_DIVE behind
 *  while the old sheet comes forward from its sink, so across the middle of that run the two surfaces interlock (the
 *  rock's blocks standing through the painted face, the painted face filling its hollows) and no line shows where
 *  one gives way to the other; the last metres are in the gully. */
const END = 14;
const END_DIVE = 1.8;
/** (r3) And from HIDE.out metres from an end the rock goes under the painted face: its height in front of the face
 *  (the old sheet as it stands there) falls evenly to nothing at HIDE.in, the face then HIDE.gap in front of it; the
 *  old sheet comes forward from its sink between HIDE.sheet[1] and [0], so wherever the rock thins the face is the face
 *  as it was (r2's sheet rose and the rock dived over the same few metres at the very end: the rock ended 2 m proud of
 *  a sinking face, a block with a hard outline at the gully, and the half-sunk sheet showed dark at the foot). Metres. */
const HIDE = { in: 3, out: 20, gap: 0.25, sheet: [12, 22] };
/** (r3) The painted face's colour over the rock's, per channel, as the rock's look comes to the face's at the ends
 *  (measured at the two ends, headless, where the rock shows in the run). */
const FACE_TINT = [1.1, 1.29, 1.45];
/** Tiers: the first's foot, the step between tiers, the overlap; pieces: their length and overlap (metres). */
// (r2) tiers of 4.6 m (the first draft's 6.2): a piece 8.2 m tall with its overlaps fits every scan's window, so no
// tier falls short of the next and leaves a hole to the sunk sheet (the dark gap under a jagged foot up close)
const TIER = { y0: -1.6, step: 4.6, over: 2.4, jitter: 0.6, n: 11 };
const LEN = [8, 15];
const OVER = 3.0;
/** (r2) How far a piece's edge dives behind over the outer half of its overlap: past the relief's whole range
 *  (RELIEF), so a cut edge is always behind its neighbour, while across the overlap's inner half both stand at full
 *  relief (no groove where they meet: the first draft's edges dived over the whole overlap, so every seam was a
 *  recessed line, the tier seams at 120 m and the flakes up close). And how far the old sheet sinks (metres). */
const EDGE = 1.5;
const SINK = 2.2;
/** The scan's relief as laid: a gain, then pressed softly into RELIEF[0] behind and RELIEF[1] in front (metres), so no
 *  piece's own deep cave or standing block is out of scale with his face. */
const GAIN = 0.55;
const RELIEF = [0.9, 0.5];
/** The sheet the pieces are bent onto: the measured one blurred over SHEET_SIG metres (along, up), so its steps (the
 *  beds' notches, the alcove's roof) become slopes the rock can follow without shearing into shelves. */
const SHEET_SIG = [2, 1];
/** A chunk's length along the wall, and the distance within which the fine level is drawn (metres). */
const CHUNK = 24;
const NEAR = 40;
/** cliff.ts's BOUNCE and SKY (the face's calibration at his vantage), and material.ts's SKY_DIR (the dome's sky by direction). */
const BOUNCE = 3.2;
const SKY = 0.7;
const SKY_DIR = [1.0805, -0.1661, -0.1375, 0.2441, 0.1319];
/** material.ts's veils: his darkening over DARK_SPAN, never past DARK_MAX; the stains' own colours. */
const DARK_SPAN = 0.8;
const DARK_MAX = 0.68;
const CH = { stain: [1.14, 0.985, 0.74], stainLow: [1.16, 0.97, 0.8], wash: [1.0, 1.0, 0.96], moss: [0.76, 1.08, 0.9], flow: [0.98, 0.99, 1.17] };
/** Which scans lay which tiers (weights per scan in atlas order: 02 blocky, 04 bedded, 01 notched), from the foot up. */
const MIX = [
  [0.1, 0.3, 0.6],
  [0.15, 0.35, 0.5],
  [0.2, 0.4, 0.4],
  [0.25, 0.45, 0.3],
  [0.25, 0.45, 0.3],
  [0.3, 0.45, 0.25],
  [0.3, 0.45, 0.25],
  [0.3, 0.45, 0.25],
  [0.3, 0.45, 0.25],
  [0.3, 0.45, 0.25],
  [0.3, 0.45, 0.25],
];
/** The scan's own tone about its mean, kept at this share (his face is smoother in tone than the scans' rock). */
const DETAIL = 0.6;
/** (r2) The near grain: the old face's beds set (cliff_side, 2.3 mm texels) laid on the face's own (s, y) every
 *  GRAIN.size metres, its tone about its own mean at GRAIN.tone (a power) and its normal at GRAIN.bump, so up close the
 *  rock has grain under the scans' 1.3 to 2.6 cm texels; it fades to nothing as the pixel's footprint grows (mips). */
const GRAIN = { size: 4.7, tone: 0.45, bump: 0.55 };
/** Floats a vertex carries besides its position, normal and uv: colour 3, light 4, seaward 2, beach occlusion, s. */
const STRIDE = 11;

interface Level { verts: number; tris: number; pos: number; uv: number; index: number; cols: number }
interface ScanMeta { id: string; x0: number; x1: number; y0: number; y1: number; ncol: number; top: number[]; foot: number[]; levels: Level[]; mean: number[] }
interface KitMeta { q: number; scans: ScanMeta[] }
interface Lib { pos: Int16Array; uv: Uint16Array; index: Uint32Array; cols: Uint32Array; remap: Int32Array }
interface Piece { k: number; s: number; len: number; y: number; h: number; u0: number; v0: number; sv: number; mirror: boolean; bias: number; tier: number; id: number }

/** (round seven) The kit's material once built, for cliff/photo.ts's layer (?rockphoto=on). */
export let kitMaterial: MeshStandardNodeMaterial | null = null;
export const report = { pieces: 0, chunks: 0, triangles: [0, 0], fine: 0, ms: 0, sink: SINK, slice: 0 };

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hex = (h: number): [number, number, number] => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255].map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
const mix3 = (a: number[], b: number[], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** The occlusion at (s, y) from the wall's occ rows (face.ts occAt): channel 0 the sky, 1 the beach. */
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

/**
 * Sinks the old sheet behind the stretch and lays the scanned rock in front of it. Call before the face's meshes are
 * made (it changes wall A's offsets); resolves once the coarse level is in the world.
 */
export async function build(ctx: IslandContext, walls: Wall[], meta: FaceMeta, buf: ArrayBuffer, tex?: CliffTextures): Promise<void> {
  const t0 = performance.now();
  const A0 = walls.find((w) => w.name === STRETCH.wall);
  if (!A0) return;
  const A: Wall = A0;
  // the sheet the laying reads: the measured one, its face rows blurred (the rows under the face and over it take the
  // nearest face row's offset first, so the talus and the cap do not bleed in), then the old face sunk behind
  const sheet: Wall = { ...A, off: A.off.slice() };
  {
    const { n: nr0 } = A.rows;
    // (stations are whole: the stretch's ends are not, since r2)
    const a0 = Math.max(0, Math.floor(STRETCH.lay0) - 10);
    const a1 = Math.min(A.n - 1, Math.ceil(STRETCH.lay1) + 10);
    const col = new Float32Array((a1 - a0 + 1) * nr0);
    for (let i = a0; i <= a1; i++) {
      let lo = -1;
      let hi = -1;
      for (let r = 0; r < nr0; r++) if (A.kind[i * nr0 + r] === 0) (lo < 0 && (lo = r)), (hi = r);
      for (let r = 0; r < nr0; r++) {
        const rr = lo < 0 ? r : Math.max(lo, Math.min(hi, r));
        col[(i - a0) * nr0 + r] = A.off[i * nr0 + rr];
      }
    }
    const blur = (src: Float32Array, along: boolean, sig: number): Float32Array => {
      const out = new Float32Array(src.length);
      const R = Math.ceil(sig * 2.5);
      const ns = a1 - a0 + 1;
      for (let i = 0; i < ns; i++) for (let r = 0; r < nr0; r++) {
        let sum = 0;
        let w = 0;
        for (let t = -R; t <= R; t++) {
          const ii = along ? Math.max(0, Math.min(ns - 1, i + t)) : i;
          const rr = along ? r : Math.max(0, Math.min(nr0 - 1, r + t));
          const k = Math.exp((-t * t) / (2 * sig * sig));
          sum += src[ii * nr0 + rr] * k;
          w += k;
        }
        out[i * nr0 + r] = sum / w;
      }
      return out;
    };
    const sm2 = blur(blur(col, true, SHEET_SIG[0]), false, SHEET_SIG[1] / A.rows.dy);
    for (let i = a0; i <= a1; i++) for (let r = 0; r < nr0; r++) if (A.kind[i * nr0 + r] === 0) sheet.off[i * nr0 + r] = Math.round(sm2[(i - a0) * nr0 + r]);
  }
  const sink = Number(ctx.query.get('kitsink') ?? SINK);
  report.sink = sink;
  const { n: nr } = A.rows;
  for (let i = Math.floor(STRETCH.lay0) - 2; i <= Math.ceil(STRETCH.lay1) + 2; i++) {
    const k = smooth(STRETCH.lay0 + HIDE.sheet[0], STRETCH.lay0 + HIDE.sheet[1], i) * (1 - smooth(STRETCH.lay1 - HIDE.sheet[1], STRETCH.lay1 - HIDE.sheet[0], i));
    if (k <= 0) continue;
    for (let r = 0; r < nr; r++) if (A.kind[i * nr + r] === 0) A.off[i * nr + r] -= Math.round(sink * 100 * k);
  }

  // his cover's marks over the stretch (make_face.py's stain map), read per vertex
  const wi = meta.walls.findIndex((w) => w.name === STRETCH.wall);
  const sm = meta.walls[wi]?.stain;
  const nc = sm?.channels?.length ?? 3;
  const stain = sm ? new Uint8Array(buf, sm.offset, sm.ns * sm.ny * nc) : null;
  const stainAt = (s: number, y: number, out: number[]): void => {
    out[0] = out[1] = out[2] = out[3] = 0;
    if (!sm || !stain) return;
    const fs = (s - sm.s0) / sm.ds;
    const fy = (y - sm.y0) / sm.dy;
    if (fs < 0 || fy < 0 || fs > sm.ns - 1 || fy > sm.ny - 1) return;
    const i = Math.min(sm.ns - 2, Math.floor(fs));
    const j = Math.min(sm.ny - 2, Math.floor(fy));
    const a = fs - i;
    const b = fy - j;
    for (let c = 0; c < nc; c++) {
      const at = (ii: number, jj: number): number => stain[(jj * sm.ns + ii) * nc + c];
      out[c] = (at(i, j) * (1 - a) * (1 - b) + at(i + 1, j) * a * (1 - b) + at(i, j + 1) * (1 - a) * b + at(i + 1, j + 1) * a * b) / 255;
    }
  };

  const [kit, bytes, diff, nor] = await Promise.all([
    fetch(`${BASE}/kit.json`).then((r) => r.json() as Promise<KitMeta>),
    fetch(`${BASE}/kit.bin`).then(async (r) => new Uint8Array(await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())),
    loadTexture(`${BASE}/diff.webp`, { preview: false, name: 'australia kit diffuse' }),
    loadTexture(`${BASE}/nor.webp`, { preview: false, name: 'australia kit normal', colorSpace: NoColorSpace }),
  ]);
  ctx.onDispose(() => (diff.dispose(), nor.dispose()));
  const Q = kit.q;
  const libs: Lib[][] = kit.scans.map((sc) =>
    sc.levels.map((L) => ({
      pos: new Int16Array(bytes.buffer, L.pos, L.verts * 3),
      uv: new Uint16Array(bytes.buffer, L.uv, L.verts * 2),
      index: new Uint32Array(bytes.buffer, L.index, L.tris * 3),
      cols: new Uint32Array(bytes.buffer, L.cols, sc.ncol + 1),
      remap: new Int32Array(L.verts).fill(-1),
    })),
  );

  // (r2) each scan's roughness per 1 m column (its coarse level): how far its relief stands proud of the column's mean
  // (98th centile) and how deep it goes behind it (2nd), the proud counting double
  const ROUGH: number[][] = kit.scans.map((sc, k) => {
    const L = libs[k][1];
    const out: number[] = [];
    for (let c = 0; c < sc.ncol; c++) {
      const ds: number[] = [];
      for (let t = L.cols[c] * 3; t < L.cols[c + 1] * 3; t++) {
        const v = L.index[t];
        const vv = L.pos[v * 3 + 1] * Q;
        if (vv >= sc.foot[c] && vv <= sc.top[c]) ds.push(L.pos[v * 3 + 2] * Q);
      }
      if (!ds.length) {
        out.push(9);
        continue;
      }
      ds.sort((a, b) => a - b);
      const mean = ds.reduce((a, b) => a + b, 0) / ds.length;
      // and its holes (the bake dropped what was not face): the share of its height in 0.5 m bins no triangle spans,
      // each a window to the sunk sheet
      const nb = Math.max(1, Math.ceil((sc.top[c] - sc.foot[c]) / 0.5));
      const hit = new Uint8Array(nb);
      for (let t = L.cols[c] * 3; t < L.cols[c + 1] * 3; t += 3) {
        let lo = Infinity;
        let hi = -Infinity;
        for (let q = 0; q < 3; q++) {
          const vv = L.pos[L.index[t + q] * 3 + 1] * Q;
          lo = Math.min(lo, vv);
          hi = Math.max(hi, vv);
        }
        for (let j = Math.max(0, Math.floor((lo - sc.foot[c]) / 0.5)); j <= Math.min(nb - 1, Math.floor((hi - sc.foot[c]) / 0.5)); j++) hit[j] = 1;
      }
      const holes = 1 - hit.reduce((a, b) => a + b, 0) / nb;
      out.push(2 * (ds[Math.floor(ds.length * 0.98)] - mean) + (mean - ds[Math.floor(ds.length * 0.02)]) + 12 * holes);
    }
    return out;
  });

  // ---- the laying (deterministic)
  let seed = 20260317 + Number(ctx.query.get('kitseed') ?? 6);
  const rand = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pieces: Piece[] = [];
  const H = TIER.step + TIER.over + 2 * TIER.jitter;
  for (let tier = 0; tier < TIER.n; tier++) {
    const yT = TIER.y0 + tier * TIER.step;
    let s = STRETCH.lay0 - rand() * 6;
    while (s < STRETCH.lay1) {
      let len = LEN[0] + rand() * (LEN[1] - LEN[0]);
      if (STRETCH.lay1 - (s + len) < LEN[0] * 0.6) len = Math.max(LEN[0] * 0.6, STRETCH.lay1 - s + 0.5);
      // the scan, by height
      const wts = MIX[Math.min(tier, MIX.length - 1)];
      let r = rand();
      let k = 0;
      while (k < wts.length - 1 && r > wts[k]) r -= wts[k++];
      const sc = kit.scans[k];
      // a window clear of the grass on top and the beach below, of the few tries the one that is tallest and calmest:
      // (r2) its relief's spread counts against it (the scans' standing blocks and deep caves: his face is smoother,
      // and a block a metre or more proud of its neighbours, lit on top, was the pale blob up close)
      let best: { u0: number; lo: number; hi: number; cost: number } | null = null;
      for (let tr = 0; tr < 16; tr++) {
        const u0 = sc.x0 + 0.5 + rand() * Math.max(0, sc.x1 - sc.x0 - 1 - len);
        let lo = -Infinity;
        let hi = Infinity;
        let rough = 0;
        for (let c = Math.floor(u0 - sc.x0); c < Math.min(sc.ncol, Math.ceil(u0 + len - sc.x0)); c++) {
          lo = Math.max(lo, sc.foot[c] ?? Infinity);
          hi = Math.min(hi, sc.top[c] ?? -Infinity);
          rough = Math.max(rough, ROUGH[k][c] ?? 0);
        }
        lo += 0.15;
        hi -= 0.35;
        const cost = Math.max(0, H / 1.25 - (hi - lo)) * 1.2 + rough;
        if (!best || cost < best.cost) best = { u0, lo, hi, cost };
      }
      const avail = Math.max(1, best!.hi - best!.lo);
      // (r2) stretched up as far as it must to cover its tier and both overlaps (at most 1.6): a short window left a
      // hole to the sunk sheet where its edge dives
      const sv = Math.min(1.6, Math.max(1, H / avail));
      const v0 = tier === 0 ? best!.lo : best!.lo + rand() * Math.max(0, avail - H);
      // each piece a little up or down, so the tiers' seams do not line up into bands
      const y = yT - TIER.jitter + (tier === 0 ? 0 : (rand() * 2 - 1) * TIER.jitter);
      pieces.push({ k, s, len, y, h: H, u0: best!.u0, v0, sv, mirror: rand() < 0.5, bias: 0, tier, id: pieces.length });
      s += len - OVER;
    }
  }
  // each piece's mean relief (its coarse level's), so its mean sits on the sheet
  for (const p of pieces) {
    const L = libs[p.k][1];
    const sc = kit.scans[p.k];
    let sum = 0;
    let n = 0;
    for (let c = Math.floor(p.u0 - sc.x0); c < Math.min(sc.ncol, Math.ceil(p.u0 + p.len - sc.x0)); c++) {
      for (let t = L.cols[c] * 3; t < L.cols[c + 1] * 3; t += 3) {
        const v = L.index[t];
        const vv = L.pos[v * 3 + 1] * Q;
        if (vv < p.v0 || vv > p.v0 + p.h / p.sv) continue;
        sum += L.pos[v * 3 + 2] * Q;
        n++;
      }
    }
    p.bias = n ? -sum / n : 0;
  }
  report.pieces = pieces.length;

  // the frame: which way +s runs against the scans' +x (a reflection flips the winding)
  const sMid = (STRETCH.s0 + STRETCH.s1) / 2;
  const tx = field(A, sMid + 0.5, FIELD.x) - field(A, sMid - 0.5, FIELD.x);
  const tz = field(A, sMid + 0.5, FIELD.z) - field(A, sMid - 0.5, FIELD.z);
  const handed = -tz * field(A, sMid, FIELD.nx) + tx * field(A, sMid, FIELD.nz) >= 0 ? 1 : -1;

  // ---- colour of the face at (s, y): the units, and his marks
  const C = {
    gold: hex(ALBEDO.gold), goldDeep: hex(ALBEDO.goldDeep), pale: hex(ALBEDO.pale), burrowed: hex(ALBEDO.burrowed), grey: hex(ALBEDO.grey), dark: hex(ALBEDO.dark),
  };
  const st = [0, 0, 0, 0];
  const colourAt = (s: number, y: number, out: Float32Array, o: number): void => {
    const yb = bedY(y, field(A, s, FIELD.y_grey), field(A, s, FIELD.y_pale), field(A, s, FIELD.bed_c), field(A, s, FIELD.bed_b), field(A, s, FIELD.bed_a));
    const g1 = 0.5 + 0.5 * Math.sin(s * 0.19 + Math.sin(s * 0.051) * 3);
    const gold = mix3(C.goldDeep, C.gold, 0.25 + 0.6 * g1);
    const lower = mix3(C.grey, C.burrowed, smooth(REF.grey - 6.5, REF.grey - 4, yb) * 0.75);
    let f = mix3(lower, C.pale, smooth(REF.grey - 0.2, REF.grey + 0.2, yb));
    f = mix3(f, mix3(gold, C.grey, 0.35), smooth(REF.grey + 1.1, REF.grey + 1.6, yb));
    f = mix3(f, gold, smooth(REF.pale - 0.1, REF.pale + 0.5, yb));
    const pulse = (a: number, b: number): number => smooth(a - 0.15, a + 0.15, yb) * (1 - smooth(b - 0.15, b + 0.15, yb));
    f = f.map((c) => c * (1 - pulse(REF.pale - 0.55, REF.pale - 0.15) * 0.45)) as [number, number, number];
    const darks = Math.min(1, pulse(REF.a - 0.25, REF.a + 0.25) + pulse(REF.b - 0.15, REF.b + 0.15) + pulse(REF.b + 0.62, REF.b + 0.88) + pulse(REF.c - 0.22, REF.c + 0.22));
    f = mix3(f, C.dark, darks * 0.3);
    // his marks: the wash (lower third), the dark veils turning to the stain's colour, the pale film
    stainAt(s, y, st);
    const lowerK = 1 - smooth(REF.grey - 1, REF.grey + 2, yb);
    let kept = 1;
    const veil = (aIn: number, green: number, chroma: number[], reach: number): void => {
      const a = Math.max(0, Math.min(aIn, Math.max(0, 1 - (1 - DARK_MAX) / kept)));
      kept *= 1 - a;
      const lum = 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
      const tint = mix3(chroma, CH.moss, Math.min(1, green)).map((c) => c * lum);
      f = mix3(f, tint, smooth(0, reach, a) * 0.8).map((c) => c * (1 - a)) as [number, number, number];
    };
    veil(st[3] * lowerK, 0, CH.wash, 0.3);
    veil(st[0] * DARK_SPAN, st[1] * 1.4, mix3(CH.stain, CH.stainLow, lowerK), 0.55);
    const lum = 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
    f = mix3(f, CH.flow.map((c) => c * lum * 1.18), Math.min(1, st[2] * 1.3) * 0.6);
    out[o] = f[0];
    out[o + 1] = f[1];
    out[o + 2] = f[2];
  };

  // ---- a chunk's geometry at a level
  const debug = ctx.query.get('kitdebug');
  const pos3 = new Vector3();
  // (r2) a generator, so the fine level is built a few milliseconds a frame (the first draft built a chunk in one
  // go on the main thread, tens of ms, the hitch in flight): it yields every 192 triangles once `slice.until` is past
  const slice = { until: Infinity };
  function* buildChunk(list: Piece[], level: number): Generator<void, { geometry: BufferGeometry; triangles: number } | null, void> {
    const P: number[] = [];
    const NR: number[] = [];
    let counted = 0;
    const UV: number[] = [];
    const AT: number[] = [];
    const IX: number[] = [];
    const col = new Float32Array(3);
    for (const p of list) {
      const sc = kit.scans[p.k];
      const L = libs[p.k][level];
      const used: number[] = [];
      const base = P.length / 3;
      const vTop = p.v0 + p.h / p.sv;
      const flip = (p.mirror ? -1 : 1) * handed < 0;
      for (let c = Math.max(0, Math.floor(p.u0 - sc.x0)); c < Math.min(sc.ncol, Math.ceil(p.u0 + p.len - sc.x0)); c++) {
        for (let t = L.cols[c] * 3; t < L.cols[c + 1] * 3; t += 3) {
          const a = L.index[t];
          const b = L.index[t + 1];
          const d = L.index[t + 2];
          if (++counted % 512 === 0 && performance.now() > slice.until) yield;
          const cu = (L.pos[a * 3] + L.pos[b * 3] + L.pos[d * 3]) * (Q / 3);
          const cv = (L.pos[a * 3 + 1] + L.pos[b * 3 + 1] + L.pos[d * 3 + 1]) * (Q / 3);
          if (cu < p.u0 || cu > p.u0 + p.len || cv < p.v0 || cv > vTop) continue;
          // the world height of the centroid: nothing over the brink nor deep in the sand
          const along = p.mirror ? p.u0 + p.len - cu : cu - p.u0;
          const s = p.s + along;
          const yy = p.y + (cv - p.v0) * p.sv;
          if (s < STRETCH.lay0 - 1 || s > STRETCH.lay1 + 1) continue;
          if (yy > field(A, s, FIELD.y_brink) + 0.5 || yy < field(A, s, FIELD.y_ground) - 1.2) continue;
          const tri = [a, b, d];
          for (let q = 0; q < 3; q++) {
            const v = tri[q];
            if (L.remap[v] < 0) {
              L.remap[v] = P.length / 3 - base;
              used.push(v);
              const u = L.pos[v * 3] * Q;
              const vv = L.pos[v * 3 + 1] * Q;
              const dd = L.pos[v * 3 + 2] * Q;
              const al = p.mirror ? p.u0 + p.len - u : u - p.u0;
              const sv = Math.max(0, Math.min(A.n - 1, p.s + al));
              const y = p.y + (vv - p.v0) * p.sv;
              // the sheet: behind the talus, its top under the cap
              const talus = field(A, sv, FIELD.talus_top);
              const brink = field(A, sv, FIELD.y_brink);
              const ground = field(A, sv, FIELD.y_ground);
              const yc = Math.min(brink, Math.max(y, ground, talus + 0.4));
              const q0 = pointAt(sheet, sv, yc).p;
              const nx = field(A, sv, FIELD.nx);
              const nz = field(A, sv, FIELD.nz);
              const nl = Math.hypot(nx, nz) || 1;
              // the edges dive behind over the overlaps
              const eS = Math.min(al, p.len - al);
              const eY = Math.min(y - p.y, p.y + p.h - y);
              const eEnd = Math.min(sv - STRETCH.lay0, STRETCH.lay1 - sv);
              // (r2) a top or bottom edge dives further by as far as the sheet stands in front of the sheet 2.5 m past
              // it (under the overhang the upper tier's foot hung in front of the lower tier as a jagged lip)
              let stepY = 0;
              if (eY < TIER.over / 2) {
                const yo = y - p.y < p.y + p.h - y ? -2.5 : 2.5;
                const q1 = pointAt(sheet, sv, Math.min(brink, Math.max(yc + yo, ground, talus + 0.4))).p;
                stepY = Math.max(0, ((q0[0] - q1[0]) * nx + (q0[2] - q1[2]) * nz) / nl);
              }
              const dive = Math.max(EDGE * (1 - smooth(0, OVER / 2, eS)), (EDGE + stepY) * (1 - smooth(0, TIER.over / 2, eY)), 0.5 * smooth(brink - 0.4, brink + 0.4, y), END_DIVE * (1 - smooth(0, END, eEnd)));
              // (r2) and its relief calms toward the stretch's ends, nearer the painted face's
              const dr = (dd + p.bias) * GAIN * (0.45 + 0.55 * smooth(0, END, eEnd));
              let out = (dr < 0 ? -RELIEF[0] * Math.tanh(-dr / RELIEF[0]) : RELIEF[1] * Math.tanh(dr / RELIEF[1])) - dive;
              // (r3) and near the ends it goes under the painted face itself: what stands in front of the old sheet as it
              // is there (pointAt on A, its sink easing out) is pressed evenly toward HIDE.gap behind it, wholly within
              // HIDE.in of the end, so the last pieces go under the face bump by bump, no edge standing out of it
              const keep = smooth(HIDE.in, HIDE.out, eEnd);
              if (keep < 1) {
                const qo = pointAt(A, sv, yc).p;
                const under = ((qo[0] - q0[0]) * nx + (qo[2] - q0[2]) * nz) / nl - HIDE.gap;
                if (out > under) out = under + keep * (out - under);
              }
              pos3.set(q0[0] + (nx / nl) * out, y, q0[2] + (nz / nl) * out);
              P.push(pos3.x, pos3.y, pos3.z);
              NR.push(0, 0, 0);
              UV.push(L.uv[v * 2] / 65535, 1 - L.uv[v * 2 + 1] / 65535);
              if (debug === 'scan') {
                col[0] = p.k === 0 ? 0.8 : 0.1; col[1] = p.k === 1 ? 0.8 : 0.1; col[2] = p.k === 2 ? 0.8 : 0.1;
              } else if (debug === 'pieces') {
                const h = (p.id * 0.618034) % 1;
                col[0] = 0.2 + 0.6 * h; col[1] = 0.2 + 0.6 * ((h * 7) % 1); col[2] = 0.2 + 0.6 * ((h * 13) % 1);
              } else if (debug === 'ends') {
                // (r3) the ends: red within END of an end, green within HIDE.out, blue every 5 m station band
                col[0] = eEnd < END ? 0.8 : 0.15; col[1] = eEnd < HIDE.out ? 0.8 : 0.15; col[2] = Math.floor(sv / 5) % 2 ? 0.7 : 0.1;
              } else colourAt(sv, y, col, 0);
              // the light: height over the ground, the sunlit ground's near and far edge out from here, the sky's and
              // the beach's share by the sheet's own occlusion, the seaward direction
              const h = Math.max(0.05, y - ground);
              const rel = q0[0] * nx / nl + q0[2] * nz / nl + out - (field(A, sv, FIELD.x) * nx / nl + field(A, sv, FIELD.z) * nz / nl) - field(A, sv, FIELD.o_foot);
              const shade = field(A, sv, FIELD.shade_m);
              const wet = field(A, sv, FIELD.wet_m);
              AT.push(col[0], col[1], col[2], h, Math.max(shade - rel, 0), Math.max(wet - rel, shade - rel + 1, 1), occAt(sheet, sv, yc, 0), nx / nl, nz / nl, occAt(sheet, sv, yc, 1), sv);
            }
          }
          const i0 = base + L.remap[a];
          const i1 = base + L.remap[flip ? d : b];
          const i2 = base + L.remap[flip ? b : d];
          IX.push(i0, i1, i2);
          // the face's normal, area-weighted, onto its three corners (a piece's vertices are its own)
          const ax = P[i1 * 3] - P[i0 * 3], ay = P[i1 * 3 + 1] - P[i0 * 3 + 1], az = P[i1 * 3 + 2] - P[i0 * 3 + 2];
          const bx = P[i2 * 3] - P[i0 * 3], by = P[i2 * 3 + 1] - P[i0 * 3 + 1], bz = P[i2 * 3 + 2] - P[i0 * 3 + 2];
          const fx = ay * bz - az * by, fy = az * bx - ax * bz, fz = ax * by - ay * bx;
          for (const i of [i0, i1, i2]) (NR[i * 3] += fx), (NR[i * 3 + 1] += fy), (NR[i * 3 + 2] += fz);
        }
      }
      for (const v of used) L.remap[v] = -1;
      if (performance.now() > slice.until) yield;
    }
    if (!IX.length) return null;
    const nv = P.length / 3;
    for (let i = 0; i < nv; i++) {
      const l = Math.hypot(NR[i * 3], NR[i * 3 + 1], NR[i * 3 + 2]) || 1;
      NR[i * 3] /= l;
      NR[i * 3 + 1] /= l;
      NR[i * 3 + 2] /= l;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(NR), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(UV), 2));
    g.setIndex(nv > 65535 ? new BufferAttribute(Uint32Array.from(IX), 1) : new BufferAttribute(Uint16Array.from(IX), 1));
    const ib = new InterleavedBuffer(new Float32Array(AT), STRIDE);
    g.setAttribute('kcol', new InterleavedBufferAttribute(ib, 3, 0));
    g.setAttribute('klit', new InterleavedBufferAttribute(ib, 4, 3));
    g.setAttribute('ksea', new InterleavedBufferAttribute(ib, 4, 7));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return { geometry: g, triangles: IX.length / 3 };
  }
  const runAll = <R,>(gen: Generator<void, R, void>): R => {
    for (;;) {
      const r = gen.next();
      if (r.done) return r.value;
    }
  };

  // ---- the material
  const material = new MeshStandardNodeMaterial();
  material.name = 'australia cliff kit';
  kitMaterial = material;
  const T: N = texture(diff, uv());
  const NM: N = texture(nor, uv());
  const Ng: N = normalize(normalWorldGeometry);
  let nW: N = Ng;
  if (ctx.query.get('kitnor') !== '0') {
    // the scan's normal map (OpenGL's: green up the image; the engine's bitmaps come up the image, so the uv's v runs
    // up it too and green is taken as it is), on a frame from the screen derivatives (no tangents; mirrored pieces come
    // right by themselves)
    const nx: N = NM.r.mul(2).sub(1);
    const ny: N = NM.g.mul(2).sub(1);
    const nz: N = sqrt(max(float(1).sub(nx.mul(nx)).sub(ny.mul(ny)), 0));
    const p: N = positionWorld;
    const dp1: N = dFdx(p);
    const dp2: N = dFdy(p);
    const duv1: N = dFdx(uv());
    const duv2: N = dFdy(uv());
    const dp2perp: N = cross(dp2, Ng);
    const dp1perp: N = cross(Ng, dp1);
    const Tg: N = dp2perp.mul(duv1.x).add(dp1perp.mul(duv2.x));
    const Bg: N = dp2perp.mul(duv1.y).add(dp1perp.mul(duv2.y));
    const inv: N = inverseSqrt(max(max(dot(Tg, Tg), dot(Bg, Bg)), 1e-20));
    nW = normalize(Tg.mul(inv).mul(nx).add(Bg.mul(inv).mul(ny)).add(Ng.mul(nz))).toVar();
    material.normalNode = normalize(cameraViewMatrix.mul(vec4(nW, 0)).xyz);
  }
  const kcol: N = attribute('kcol', 'vec3');
  const klit: N = attribute('klit', 'vec4');
  const ksea: N = attribute('ksea', 'vec4');
  // (r3) the ends: where the rock goes under the face (HIDE.out to HIDE.in from an end) its look eases to the painted
  // face's beside it: the scan's tone and occlusion fade out, its normal turns to the wall's, its colour comes to the
  // face's (FACE_TINT), so its last bumps are the face's colour and not a darker block
  const toFace: N = float(1).sub(smoothstep(float(HIDE.in), float(HIDE.out), min(ksea.w.sub(STRETCH.lay0), float(STRETCH.lay1).sub(ksea.w))));
  const ao: N = mix(NM.b.mul(0.45).add(0.55), float(1), toFace);
  let albedo: N = kcol.mul(T.rgb.mul(2).sub(1).mul(float(DETAIL).mul(float(1).sub(toFace))).add(1));
  if (tex && ctx.query.get('kitgrain') !== '0') {
    // (r2) the near grain on the face's (s, y): the beds set's tone about its own mean (its own 8 px mip), and its
    // normal on the frame along the wall and up
    const mm: N = vec2(ksea.w, positionWorld.y).div(GRAIN.size).add(vec2(0.13, 0.37));
    const sharp: N = texture(tex.bedDiff, mm).rgb;
    const low = Math.max(0, Math.log2(((tex.bedDiff.image as { width?: number } | null)?.width ?? 2048) / 8));
    const blur: N = texture(tex.bedDiff, mm).level(float(low)).rgb;
    const LUMA: N = vec3(0.2126, 0.7152, 0.0722);
    const g: N = dot(sharp, LUMA).div(max(dot(blur, LUMA), float(0.012))).clamp(0.35, 2.2).pow(GRAIN.tone);
    albedo = albedo.mul(g);
    const b: N = texture(tex.bedNor, mm).rg.mul(2).sub(1).mul(GRAIN.bump);
    const along: N = vec3(ksea.y.negate(), 0, ksea.x).mul(-handed);
    nW = normalize(nW.add(along.mul(b.x)).add(vec3(0, 1, 0).mul(b.y))).toVar();
    material.normalNode = normalize(cameraViewMatrix.mul(vec4(nW, 0)).xyz);
  }
  nW = normalize(mix(nW, vec3(ksea.x, 0, ksea.y), toFace)).toVar();
  material.normalNode = normalize(cameraViewMatrix.mul(vec4(nW, 0)).xyz);
  albedo = albedo.mul(mix(vec3(1), vec3(...FACE_TINT), toFace)).toVar();
  material.colorNode = albedo;
  material.roughnessNode = float(0.95);
  const sunDir = uniform(new Vector3(0, 1, 0));
  const placeSun = (): void => {
    (sunDir.value as Vector3).copy(ctx.sunDirection as Vector3).normalize();
  };
  placeSun();
  ctx.onFrame(placeSun);
  const ns: N = dot(nW, sunDir);
  const skyDir: N = float(SKY_DIR[0]).add(nW.y.mul(float(SKY_DIR[1]).add(nW.y.mul(SKY_DIR[2])))).add(ns.mul(float(SKY_DIR[3]).add(ns.mul(SKY_DIR[4]))));
  material.aoNode = clamp(pow(klit.w, 1.6), 0.3, 1).mul(SKY).mul(skyDir).mul(ao);
  const back: N = stripBounce(ctx, { normal: nW, seaward: vec2(ksea.x, ksea.y), height: klit.x, near: klit.y, far: klit.z, ground: SAND, sea: SEA });
  material.emissiveNode = albedo.mul(back).mul(BOUNCE).mul(pow(ksea.z, 1.3)).mul(ao);
  if (debug === 'pieces' || debug === 'scan' || debug === 'ends') material.colorNode = kcol;
  if (debug === 'tex') {
    material.colorNode = vec3(0);
    material.aoNode = float(0);
    material.emissiveNode = T.rgb;
  }
  ctx.onDispose(() => material.dispose());

  // ---- the chunks
  const group = new Group();
  group.name = 'australia cliff kit';
  interface Live { pieces: Piece[]; box: [number, number, number, number, number, number]; mesh: (Mesh | null)[]; shown: number }
  const live: Live[] = [];
  const make = (L: Live, level: number, g: { geometry: BufferGeometry; triangles: number } | null): Mesh | null => {
    if (!g) return null;
    const mesh = new Mesh(g.geometry, material);
    mesh.name = `australia cliff kit ${L.pieces[0].s.toFixed(0)} L${level}`;
    // the rock does not cast: the old sheet sunk behind it casts the cliff's shadow as before (the sun is behind the
    // face at his minute, so the face is in its own shade either way), and a level's change then never redraws the
    // shadow map
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = ctx.order.ground;
    mesh.userData.triangles = g.triangles;
    mesh.visible = false;
    group.add(mesh);
    const b = g.geometry.boundingBox!;
    L.box = [Math.min(L.box[0], b.min.x), Math.min(L.box[1], b.min.y), Math.min(L.box[2], b.min.z), Math.max(L.box[3], b.max.x), Math.max(L.box[4], b.max.y), Math.max(L.box[5], b.max.z)];
    return mesh;
  };
  for (let s0 = STRETCH.lay0 - 8; s0 < STRETCH.lay1 + 2; s0 += CHUNK) {
    const list = pieces.filter((p) => p.s + p.len / 2 >= s0 && p.s + p.len / 2 < s0 + CHUNK);
    if (!list.length) continue;
    const L: Live = { pieces: list, box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], mesh: [null, null], shown: 1 };
    L.mesh[1] = make(L, 1, runAll(buildChunk(list, 1)));
    if (!L.mesh[1]) continue;
    L.mesh[1].visible = true;
    live.push(L);
  }
  report.chunks = live.length;
  ctx.world.add(group);
  ctx.shadows.invalidate();
  ctx.onDispose(() => {
    for (const m of group.children as Mesh[]) m.geometry.dispose();
    group.removeFromParent();
  });

  const dist = (b: Live['box'], x: number, y: number, z: number): number =>
    Math.hypot(Math.max(b[0] - x, 0, x - b[3]), Math.max(b[1] - y, 0, y - b[4]), Math.max(b[2] - z, 0, z - b[5]));
  // (r2) the fine level: one chunk at a time, begun AHEAD metres before it is wanted, built SLICE ms a frame; shown
  // within NEAR once it is whole; let go past DROP
  const AHEAD = 30;
  const SLICE = Number(ctx.query.get('kitslice') ?? 3);
  const DROP = NEAR + AHEAD + 25;
  let job: { L: Live; gen: Generator<void, { geometry: BufferGeometry; triangles: number } | null, void> } | null = null;
  const failed = new Set<Live>();
  const step = (): void => {
    const c = ctx.camera.position;
    const tris = [0, 0];
    let fine = 0;
    // the nearest chunk that wants its fine level and has none
    if (!job) {
      let near: Live | null = null;
      let nd = NEAR + AHEAD;
      for (const L of live) {
        const d = dist(L.box, c.x, c.y, c.z);
        if (d < nd && !L.mesh[0] && !failed.has(L)) (nd = d), (near = L);
      }
      if (near) job = { L: near, gen: buildChunk(near.pieces, 0) };
    }
    if (job) {
      const t = performance.now();
      slice.until = t + SLICE;
      const r = job.gen.next();
      slice.until = Infinity;
      report.slice = Math.max(report.slice, performance.now() - t);
      if (r.done) {
        job.L.mesh[0] = make(job.L, 0, r.value);
        if (!job.L.mesh[0]) failed.add(job.L);
        job = null;
      }
      ctx.requestFrame();
    }
    for (const L of live) {
      const d = dist(L.box, c.x, c.y, c.z);
      const want = d < NEAR && L.mesh[0] ? 0 : 1;
      if (want !== L.shown) {
        L.mesh[L.shown]!.visible = false;
        L.mesh[want]!.visible = true;
        L.shown = want;
      }
      if (L.mesh[0] && L.shown === 1 && d > DROP && job?.L !== L) {
        group.remove(L.mesh[0]);
        L.mesh[0].geometry.dispose();
        L.mesh[0] = null;
      }
      if (L.mesh[0]) fine++;
      tris[L.shown] += L.mesh[L.shown]!.userData.triangles as number;
    }
    report.triangles = tris;
    report.fine = fine;
  };
  step();
  ctx.onFrame(step);
  report.ms = performance.now() - t0;
  if (typeof window !== 'undefined' && /\/lab\//.test(window.location?.pathname ?? '')) (window as unknown as { __kit: unknown }).__kit = Object.assign(report, {
    meshes: (): string =>
      (group.children as Mesh[]).map((m) => {
        const a = m.geometry.getAttribute('position').array as Float32Array;
        let bad = 0;
        for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) bad++;
        return `${m.name} vis=${m.visible} v=${a.length / 3} r=${m.geometry.boundingSphere?.radius.toFixed(1)} nan=${bad}`;
      }).join('; '),
  });
}
