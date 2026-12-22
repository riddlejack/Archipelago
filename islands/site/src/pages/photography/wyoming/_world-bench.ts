// The bench's planting (_world.ts; the gate's third round, October 7, 2026): big crowns at their own pixels, standing
// as one mass, as the foreground of his saddle frames does (DSC_8691: crowns overlapping, hardly any ground, bright
// tops and the dark of the brush between and under them).
//
// - Size. A crown is drawn at SCALE[0]..SCALE[1] of its atlas pixels on a 2x screen: CSS_PER_TEXEL CSS px to an atlas
//   px, times its own scale. It is never drawn larger than its pixels (the canvas's backing store is at most 2x).
//   Nothing else sets a plant's size: the bench has no metre.
// - A crown and what is under it. Every sprite's foot is hidden (the atlas says so): it is a crown, ending along its
//   own lowest fronds. Under a crown is its own shade: from inside its body down to its rectangle's foot the shader
//   fills in the dark of the brush (_world-bench-glsl.ts, with the outline measured here). So a crown is solid from
//   its top to its rectangle's foot wherever its outline is solid, and what shows under a crown's side is never the
//   lit top of something further off: it is shade, as it is in his frames.
// - The mass is built from far to near, like shingles. An envelope L(x) (page px along the ride, to a BIN of width)
//   is the lower edge of everything standing so far: all the ground behind it is covered. The next crown goes where
//   the envelope lags furthest behind, its top laid over the lower part (HIDE of the depth) of the crowns it stands
//   in front of, at every solid column of its own outline (never by less than MIN_OVER), and far enough forward to
//   take the envelope on across its whole width; then the envelope is its foot. So every crown's lower edge is behind
//   a nearer crown's body by construction, each nearer crown hides about the lower half of those behind (rows are
//   about 0.4 of a crown's height apart), and no ground is left between them. Crowns are drawn in the order they are
//   planted.
// - Which crown: of the sprites whose nearest standing copy is furthest away (within REPEAT_SLACK of the furthest; any that is
//   REPEAT_FAR px clear; a sprite of less weight counts as nearer), one by weight; it stands with whichever of its columns over the place takes the
//   envelope on most. With few sprites this spaces the copies as widely as they can be spaced; with many it keeps a
//   sprite out of its own neighbourhood altogether. Sprites too small to be crowns at their own pixels (under
//   MIN_CROWN atlas px) are left to the valley.
// - What is not sage (rabbitbrush, in flower or not) is conspicuous: one to a stretch of ground, ACCENT_EVERY px
//   times 13 over the atlas's sprites and never under ACCENT_LEAST (two screens of ground with 13 sprites, one
//   screen with 26 or more), no two nearer than three quarters of a stretch (more ground than a window shows at
//   once, so at most one is in view), each stretch a different one from the last.
// - A plant with a foot of its own (the atlas says so by leaving `footHidden` out) is not planted: it is for an
//   opening, and the bench has none (the gate, October 7: a closed mass everywhere).
// - The planting is a chain: band k (BAND px of envelope) starts from where band k - 1 left the envelope, so there is
//   no seam between bands and the ground is the same ground whatever the window's size or the way it was reached.
//   Bands are planted once and kept.

/** CSS px to an atlas px at a crown's full size (a 2x screen shows the atlas's own pixels) */
export const CSS_PER_TEXEL = 0.5;
/** each crown's own scale, as a share of its atlas pixels */
export const SCALE: [number, number] = [0.8, 1];
/** the envelope's bins, CSS px; half the planted width (windows up to about 4,300 px wide), CSS px */
export const BIN = 16;
export const XH = 2304;
const NB = (2 * XH) / BIN;
/** a band of the chain, CSS px of envelope; the first band (the chain's origin is well above the page's top) */
export const BAND = 480;
export const K0 = -3;
/** floats to an instance */
export const BFLOATS = 20;
/** atlas px to a column of a sprite's outline */
const COL = 32;
/** a sprite is a crown for the bench if it is at least this wide and tall, atlas px */
const MIN_CROWN: [number, number] = [180, 120];
/** a crown rises at most this far above the line it meets the ground on, atlas px (what is below that line hangs
 *  under the ground line, behind the nearer crowns; over the brow it is behind the brow) */
const RISE_CAP = 300;
/** a crown's top is laid over this share of the depth of what it stands in front of (and never over more than
 *  HIDE_CAP of its own depth there, so the envelope always advances; never by less than MIN_OVER, CSS px) */
const HIDE: [number, number] = [0.52, 0.62];
const HIDE_CAP = 0.72;
const MIN_OVER = 18;
/** samples across a sprite in the outline the shader reads */
export const PROFILE_W = 64;
/** the envelope's own unevenness: how far one place may run ahead of another, CSS px */
const RAGGED = 46;
const RING = 384;
const REPEAT_SLACK = 0.7;
const REPEAT_FAR = 1400;
/** one conspicuous plant to this much ground along the ride with 13 sprites, CSS px (two screens at 1200 px) */
const ACCENT_EVERY = 2400;
const ACCENT_LEAST = 1200;
/** it stands within this far of the window's middle, CSS px */
const ACCENT_X = 900;

export interface Crown {
  id: string;
  /** its rectangle in the atlas, px; in the texture, 0..1 */
  rect: [number, number, number, number];
  uv: [number, number, number, number];
  tone: [number, number, number];
  /** not sage; and in yellow flower */
  accent: boolean;
  yellow: boolean;
  weight: number;
  /** its outline in columns of COL atlas px, measured from the rectangle's top: where it is solid, the solid body's
   *  top and lower edge there, and a line inside the body (the shade under it is drawn from that line down) */
  ncol: number;
  top: Float32Array;
  bot: Float32Array;
  mid: Float32Array;
  solid: Uint8Array;
  /** how wide its solid body is, atlas px */
  wide: number;
  /** its depth, top to the rectangle's foot (the median of its solid columns), atlas px; where its mass is, across
   *  (a share of its width) */
  depth: number;
  cx: number;
  /** the line it meets the ground on, atlas px from the rectangle's top; how far it rises above it */
  groundY: number;
  rise: number;
  /** below this (a share of its height from the top) it is expected to be behind the next crowns */
  coverY: number;
  /** how far it bends against a sage */
  flex: number;
}

export interface CrownSet {
  crowns: Crown[];
  accents: Crown[];
  /** how many sprites the atlas holds in all (the conspicuous plants' spacing goes by it) */
  atlasCount: number;
  /** (a check's aid) the share of a crown's depth the next crown's top is laid over, in place of HIDE */
  hide?: [number, number];
}

/** the chain's running state: the envelope of everything standing so far (L: the feet of the crowns' rectangles; all
 *  behind it is covered), and of the nearest crown at each place its body's top (T) and lower edge (B: between B
 *  and L is that crown's shade); where the last crowns went; counters */
export interface Chain {
  k: number;
  L: Float32Array;
  T: Float32Array;
  B: Float32Array;
  ring: Float32Array;
  ringAt: number;
  count: number;
  accentDone: number;
  stalls: number;
  /** the band being planted: how many crowns it has so far, and their ground lines and rise */
  n: number;
  gMin: number;
  gMax: number;
  rise: number;
}

export interface Band {
  k: number;
  n: number;
  data: Float32Array;
  /** the ground lines of its crowns run from gMin to gMax (page px along the ride); the tallest rises `rise` px */
  gMin: number;
  gMax: number;
  rise: number;
}

function hashu(x: number, y: number): number {
  const px = Math.imul(x, 0x9e3779b1) >>> 0;
  const py = Math.imul(y, 0x85ebca77) >>> 0;
  let h = (px ^ ((py + 0x165667b1 + ((px << 6) >>> 0) + (px >>> 2)) >>> 0)) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h = (h ^ (h >>> 12)) >>> 0;
  h = Math.imul(h, 0x297a2d39) >>> 0;
  return (h ^ (h >>> 15)) >>> 0;
}
const u01 = (a: number, b: number) => (hashu(a, b) >>> 8) / 16777216;
function vnoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let fx = x - ix;
  let fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = u01(ix, iy);
  const b = u01(ix + 1, iy);
  const c = u01(ix, iy + 1);
  const d = u01(ix + 1, iy + 1);
  return a + (b - a) * fx + (c + (d - c) * fx - (a + (b - a) * fx)) * fy;
}
const median = (v: number[]) => {
  const s = v.slice().sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

/**
 * Read a sprite's outline from the atlas's alpha (`px`: RGBA of a copy of the image `cw` wide, `k` its scale) and
 * make it a crown, or null if it is too small to stand on the bench at its own pixels or has no solid body.
 */
export function crownOf(
  px: Uint8ClampedArray | undefined,
  cw: number,
  ch: number,
  k: number,
  s: { id: string; rect: [number, number, number, number]; uv: [number, number, number, number]; tone: [number, number, number]; kind: string; yellow: boolean; weight: number },
): Crown | null {
  const [x, y, w, h] = s.rect;
  if (!px || w < MIN_CROWN[0] || h < MIN_CROWN[1]) return null;
  const ncol = Math.max(1, Math.round(w / COL));
  const top = new Float32Array(ncol);
  const bot = new Float32Array(ncol);
  const mid = new Float32Array(ncol);
  const solid = new Uint8Array(ncol);
  const y0 = Math.max(0, Math.floor(y * k));
  const y1 = Math.min(ch, Math.ceil((y + h) * k));
  const depths: number[] = [];
  const tops: number[] = [];
  let apex = h;
  let mass = 0;
  let massX = 0;
  for (let c = 0; c < ncol; c++) {
    const xa = Math.max(0, Math.floor((x + (c * w) / ncol) * k));
    const xb = Math.min(cw, Math.max(xa + 1, Math.ceil((x + ((c + 1) * w) / ncol) * k)));
    // the column is solid from the lowest of its tops to the highest of its lower edges, if every strip of it has a body
    let ct = 0;
    let cb = h;
    let all = true;
    let filled = 0;
    let span = 0;
    for (let xx = xa; xx < xb; xx++) {
      let first = -1;
      let last = -1;
      let n = 0;
      for (let yy = y0; yy < y1; yy++) {
        if (px[(yy * cw + xx) * 4 + 3] > 140) {
          if (first < 0) first = yy;
          last = yy;
          n++;
        }
      }
      if (first < 0) {
        all = false;
        break;
      }
      ct = Math.max(ct, first / k - y);
      cb = Math.min(cb, (last + 1) / k - y);
      filled += n;
      span += last + 1 - first;
    }
    top[c] = ct;
    bot[c] = cb;
    mid[c] = (ct + cb) / 2;
    if (all && cb - ct >= 30 && filled >= 0.8 * span) {
      solid[c] = 1;
      depths.push(h - ct);
      tops.push(ct);
      apex = Math.min(apex, ct);
      mass += cb - ct;
      massX += (cb - ct) * (c + 0.5);
    }
  }
  if (!depths.length) return null;
  const depth = median(depths);
  const groundY = Math.min(h, apex + RISE_CAP);
  const tall = Math.min(1, Math.max(0, (h / w - 1.15) / 0.5));
  return {
    id: s.id,
    rect: s.rect,
    uv: s.uv,
    tone: s.tone,
    accent: s.kind !== 'sage',
    yellow: s.yellow,
    // big clumps less often than small crowns (by the square root of what they cover), so no one of them fills a window
    weight: s.weight * (1 - 0.5 * tall) * Math.min(1.3, Math.sqrt(40000 / Math.max(8000, mass * COL))),
    ncol,
    top,
    bot,
    mid,
    solid,
    wide: (depths.length * w) / ncol,
    depth,
    cx: massX / mass / ncol,
    groundY,
    rise: groundY - apex,
    coverY: Math.min(0.98, 1 - (0.57 * (h - median(tops))) / h),
    flex: s.kind === 'sage' ? 1 : 1.15,
  };
}

/**
 * The outlines the shader reads, one row to a crown (the set's crowns, then its conspicuous plants), PROFILE_W
 * samples across, RGBA: red, a line inside the body (a share of the sprite's height from its top), from which the
 * shade under it starts; green, whether there is shade under it there (the solid columns and a little either side,
 * the edge soft).
 */
export function profilesOf(set: CrownSet): { data: Uint8Array; rows: number } {
  const all = [...set.crowns, ...set.accents];
  const rows = Math.max(1, all.length);
  const data = new Uint8Array(PROFILE_W * rows * 4);
  const m = new Float32Array(PROFILE_W);
  all.forEach((c, r) => {
    const h = c.rect[3];
    for (let i = 0; i < PROFILE_W; i++) {
      const col = Math.min(c.ncol - 1, Math.floor(((i + 0.5) / PROFILE_W) * c.ncol));
      // (where it is not solid, the nearest solid column's line)
      let near = col;
      for (let d = 1; d < c.ncol && !c.solid[near]; d++) near = c.solid[Math.min(c.ncol - 1, col + d)] ? Math.min(c.ncol - 1, col + d) : c.solid[Math.max(0, col - d)] ? Math.max(0, col - d) : near;
      const o = (r * PROFILE_W + i) * 4;
      data[o] = Math.round(255 * Math.min(1, c.mid[near] / h));
      data[o + 3] = 255;
      m[i] = c.solid[col];
    }
    for (let i = 0; i < PROFILE_W; i++) {
      // the solid span, a sample wider either side, its edge softened over two more
      let wide = 0;
      for (let d = -1; d <= 1; d++) wide = Math.max(wide, m[Math.min(PROFILE_W - 1, Math.max(0, i + d))]);
      let soft = 0;
      for (let d = -3; d <= 3; d++) soft += m[Math.min(PROFILE_W - 1, Math.max(0, i + d))];
      data[(r * PROFILE_W + i) * 4 + 1] = Math.round(255 * Math.max(wide, Math.min(1, soft / 4)));
    }
  });
  return { data, rows };
}

/**
 * The shade's material: the darkest piece of solid body in any crown (SHADE_PATCH atlas px, with some texture in it:
 * stems in their own shadow), as a rectangle of the atlas in px, or null. The shade under every crown is this piece
 * of his photographs, repeated (never turned over) and darkened.
 */
const SHADE_PATCH: [number, number] = [192, 112];
export function shadePatch(px: Uint8ClampedArray | undefined, cw: number, k: number, crowns: Crown[]): [number, number, number, number] | null {
  if (!px) return null;
  const span = Math.round(SHADE_PATCH[0] / COL);
  let best: [number, number, number, number] | null = null;
  let score = Infinity;
  for (const c of crowns) {
    const [x, y, w, h] = c.rect;
    for (let c0 = 0; c0 + span <= c.ncol; c0++) {
      let top = 0;
      let bot = h;
      let ok = true;
      for (let q = c0; q < c0 + span; q++) {
        if (!c.solid[q]) ok = false;
        top = Math.max(top, c.top[q]);
        bot = Math.min(bot, c.bot[q]);
      }
      if (!ok) continue;
      const x0 = x + (c0 * w) / c.ncol;
      for (let y0 = top + 12; y0 + SHADE_PATCH[1] <= bot - 12; y0 += 16) {
        // its mean lightness and how much that varies, on the copy
        let sum = 0;
        let sq = 0;
        let n = 0;
        let clear = false;
        for (let yy = Math.floor((y + y0) * k); yy < (y + y0 + SHADE_PATCH[1]) * k; yy += 2) {
          for (let xx = Math.floor(x0 * k); xx < (x0 + SHADE_PATCH[0]) * k; xx += 2) {
            const i = (yy * cw + xx) * 4;
            if (px[i + 3] < 250) clear = true;
            const l = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
            sum += l;
            sq += l * l;
            n++;
          }
        }
        if (clear || !n) continue;
        const mean = sum / n;
        const sd = Math.sqrt(Math.max(0, sq / n - mean * mean));
        const sc = mean - 0.6 * Math.min(sd, 0.12);
        if (sc < score) {
          score = sc;
          best = [x0, y + y0, SHADE_PATCH[0], SHADE_PATCH[1]];
        }
      }
    }
  }
  return best;
}

export function chainStart(): Chain {
  const L = new Float32Array(NB);
  const T = new Float32Array(NB);
  for (let b = 0; b < NB; b++) {
    L[b] = K0 * BAND + 70 * (vnoise(b * 0.07 + 5.5, 1.3) - 0.5);
    T[b] = L[b] - 90;
  }
  return { k: K0 - 1, L, T, B: L.slice(), ring: new Float32Array(RING * 3).fill(1e9), ringAt: 0, count: 0, accentDone: -1e9, stalls: 0, n: 0, gMin: Infinity, gMax: -Infinity, rise: 0 };
}

/** scratch for one band (never more than this many crowns in one) */
const MAXB = 1400;
const scratch = new Float32Array(MAXB * BFLOATS);
const dist = new Float32Array(256);
const tried = new Uint8Array(256);
/** a crown is planted only where it brings the bodies' envelope on by at least this much, CSS px */
const ADVANCE = 12;

/**
 * Where a crown of sprite `sp` at scale kk can stand with its column `col` over bin `bi`: its rectangle's foot (page
 * px). Its top is to lie over the lower part of the bodies it stands in front of (`hide` of each body's depth) at
 * most of its solid columns (all but SOFT_Q of them: under a side that stands high, the crown behind may show its
 * shade), and at every one at the least MIN_OVER over the envelope; its foot is to lie below the lower edge of every
 * body behind it (in that crown's shade or beyond it: a foot is never seen against anything lit). fit.ok says whether
 * there is such a place; fit.gain how far it brings the bodies on in all, fit.adv at `bi`.
 */
const SOFT_Q = 0.3;
const fit = { ab: 0, gain: 0, adv: 0, left: 0, ok: false };
const softs = new Float32Array(160);
function place(st: Chain, sp: Crown, kk: number, hide: number, bi: number, col: number): void {
  const { L, T, B } = st;
  const [, , w, h] = sp.rect;
  const wc = w * kk;
  const colW = wc / sp.ncol;
  const left = (bi + 0.5) * BIN - XH - (col + 0.5) * colW;
  const b0 = Math.max(0, Math.ceil((left + XH) / BIN - 0.5));
  const b1 = Math.min(NB - 1, Math.floor((left + wc + XH) / BIN - 0.5));
  let hard = Infinity;
  let least = -Infinity;
  let n = 0;
  for (let b = b0; b <= b1 && n < softs.length; b++) {
    const c = Math.min(sp.ncol - 1, Math.max(0, Math.floor(((b + 0.5) * BIN - XH - left) / colW)));
    if (!sp.solid[c]) continue;
    const depth = (h - sp.top[c]) * kk;
    const over = Math.max(MIN_OVER, Math.min(hide * (B[b] - T[b]), HIDE_CAP * depth));
    softs[n++] = B[b] - over + depth;
    hard = Math.min(hard, L[b] - MIN_OVER + depth);
    least = Math.max(least, B[b] + 2);
  }
  fit.left = left;
  fit.ok = n > 0 && least <= hard;
  fit.gain = fit.adv = 0;
  if (!fit.ok) return;
  const sorted = softs.subarray(0, n).sort();
  const ab = Math.min(Math.max(sorted[Math.min(n - 1, Math.floor(SOFT_Q * n))], least), hard);
  fit.ab = ab;
  for (let b = b0; b <= b1; b++) {
    const c = Math.min(sp.ncol - 1, Math.max(0, Math.floor(((b + 0.5) * BIN - XH - left) / colW)));
    if (!sp.solid[c]) continue;
    const d = ab - (h - sp.bot[c]) * kk - B[b];
    fit.gain += d;
    if (b === bi) fit.adv = d;
  }
}

/**
 * Plant on at the chain's next band: crowns until the whole envelope has passed the band's far line, or `most`
 * crowns have been planted at this call (the band is then taken up again at the next). Returns the band when it is
 * whole, else null.
 */
export function plantNext(st: Chain, set: CrownSet, most = Infinity): Band | null {
  const k = st.k + 1;
  const A0 = k * BAND;
  const A1 = A0 + BAND;
  const { L, T, B, ring } = st;
  const every = Math.max(ACCENT_LEAST, (ACCENT_EVERY * 13) / Math.max(13, set.atlasCount));
  const nc = Math.min(dist.length, set.crowns.length);
  const rows = Math.max(1, set.crowns.length + set.accents.length);
  let n = st.n;
  let gMin = st.gMin;
  let gMax = st.gMax;
  let rise = st.rise;
  let whole = nc === 0;
  for (let guard = 0; n < MAXB && nc > 0; guard++) {
    if (guard >= most) break;
    // the place furthest behind (a little unevenness, so the mass does not advance as a line)
    let bi = 0;
    let best = Infinity;
    let lo = Infinity;
    for (let b = 0; b < NB; b++) {
      const l = B[b];
      if (l < lo) lo = l;
      const sc = l + RAGGED * vnoise(b * 0.13 + 3.1, l * 0.004 + 9.7);
      if (sc < best) {
        best = sc;
        bi = b;
      }
    }
    if (lo >= A1) {
      whole = true;
      break;
    }
    const id = st.count++;
    const xc = (bi + 0.5) * BIN - XH;
    const h1 = hashu(id, 32452843);
    const h2 = hashu(id, 86028121);
    const size = SCALE[0] + (SCALE[1] - SCALE[0]) * ((h1 & 0xffff) / 65536);
    const kk = CSS_PER_TEXEL * size;
    const hideBy = set.hide ?? HIDE;
    const hide = hideBy[0] + (hideBy[1] - hideBy[0]) * ((h2 & 0xffff) / 65536);
    // a sprite's solid columns, a few of them, each tried over the place: the one that covers most ground (one that
    // keeps the overlap asked for, before one that does not)
    const tryOn = (cand: Crown): boolean => {
      let bestCol = -1;
      let bestScore = 0;
      const step = Math.max(1, Math.floor(cand.ncol / 9));
      for (let c = (h2 >>> 16) % step; c < cand.ncol; c += step) {
        if (!cand.solid[c]) continue;
        place(st, cand, kk, hide, bi, c);
        // (it must bring the bodies on where the envelope lags, and on the whole)
        const score = fit.ok && fit.adv >= ADVANCE ? fit.gain : 0;
        if (score > bestScore) {
          bestScore = score;
          bestCol = c;
        }
      }
      if (bestCol < 0) return false;
      place(st, cand, kk, hide, bi, bestCol);
      return true;
    };
    // the stretch's one conspicuous plant, when the envelope reaches where it stands
    let sp: Crown | null = null;
    let spi = -1;
    let row = 0;
    if (set.accents.length) {
      const e = Math.floor(B[bi] / every);
      if (e !== st.accentDone) {
        const at = (e + 0.125 + 0.25 * u01(e, 4409)) * every;
        const ax = (u01(e, 733) - 0.5) * 2 * ACCENT_X;
        if (B[bi] >= at && Math.abs(xc - ax) <= BIN) {
          // (never the one of the stretch before)
          const pick = (hashu(e, 9001) >>> 5) % set.accents.length;
          const prev = (hashu(e - 1, 9001) >>> 5) % set.accents.length;
          const ai = set.accents.length > 1 && pick === prev ? (pick + 1) % set.accents.length : pick;
          st.accentDone = e;
          if (tryOn(set.accents[ai])) {
            sp = set.accents[ai];
            spi = 1000 + ai;
            row = set.crowns.length + ai;
          }
        }
      }
    }
    if (!sp) {
      // of the sprites whose nearest standing copy is furthest off, one by weight; one that cannot stand here is
      // passed over
      for (let i = 0; i < nc; i++) {
        dist[i] = 1e5;
        tried[i] = 0;
      }
      for (let r = 0; r < RING; r++) {
        const si = ring[r * 3 + 2];
        if (si >= nc) continue;
        const d = Math.hypot(ring[r * 3] - xc, (ring[r * 3 + 1] - B[bi]) * 1.3);
        if (d < dist[si]) dist[si] = d;
      }
      // (a sprite planted half as often is kept root two further from its copies)
      for (let i = 0; i < nc; i++) dist[i] *= Math.sqrt(set.crowns[i].weight);
      for (let attempt = 0; attempt < Math.min(nc, 6) && !sp; attempt++) {
        let far = 0;
        for (let i = 0; i < nc; i++) if (!tried[i]) far = Math.max(far, dist[i]);
        const thr = REPEAT_SLACK * Math.min(far, REPEAT_FAR);
        let sum = 0;
        for (let i = 0; i < nc; i++) if (!tried[i] && dist[i] >= thr) sum += set.crowns[i].weight;
        let roll = u01(id, 15485863 + attempt) * sum;
        let pick = -1;
        for (let i = 0; i < nc; i++) {
          if (tried[i] || dist[i] < thr) continue;
          pick = i;
          roll -= set.crowns[i].weight;
          if (roll <= 0) break;
        }
        if (pick < 0) break;
        tried[pick] = 1;
        if (tryOn(set.crowns[pick])) {
          sp = set.crowns[pick];
          spi = row = pick;
        }
      }
    }
    if (!sp) {
      // (nothing can stand here as the envelope lies: it is nudged on; the chink is the brush's shade)
      B[bi] += 8;
      L[bi] = Math.max(L[bi], B[bi]);
      st.stalls++;
      continue;
    }
    const [, , w, h] = sp.rect;
    const wc = w * kk;
    const colW = wc / sp.ncol;
    const left = fit.left;
    const ab = fit.ab;
    const b0 = Math.max(0, Math.ceil((left + XH) / BIN - 0.5));
    const b1 = Math.min(NB - 1, Math.floor((left + wc + XH) / BIN - 0.5));
    for (let b = b0; b <= b1; b++) {
      const c = Math.min(sp.ncol - 1, Math.max(0, Math.floor(((b + 0.5) * BIN - XH - left) / colW)));
      if (!sp.solid[c]) continue;
      T[b] = ab - (h - sp.top[c]) * kk;
      B[b] = ab - (h - sp.bot[c]) * kk;
      if (ab > L[b]) L[b] = ab;
    }
    const ground = ab - (h - sp.groundY) * kk;
    const o = n * BFLOATS;
    const footX = Math.min(0.9, Math.max(0.1, sp.cx));
    scratch[o] = left + footX * wc;
    scratch[o + 1] = ground - A0;
    scratch[o + 2] = wc;
    scratch[o + 3] = h * kk;
    scratch[o + 4] = sp.uv[0];
    scratch[o + 5] = sp.uv[1];
    scratch[o + 6] = sp.uv[2];
    scratch[o + 7] = sp.uv[3];
    scratch[o + 8] = footX;
    scratch[o + 9] = sp.groundY / h;
    // (its own brightness, 5% either way)
    scratch[o + 10] = 0.95 + 0.1 * (((h2 >>> 3) & 0x3ff) / 1024);
    scratch[o + 11] = (h1 & 0xfffff) / 1048576;
    scratch[o + 12] = sp.tone[0];
    scratch[o + 13] = sp.tone[1];
    scratch[o + 14] = sp.tone[2];
    scratch[o + 15] = sp.accent ? (sp.yellow ? 2 : 1) : 0;
    scratch[o + 16] = sp.flex;
    scratch[o + 17] = sp.coverY;
    scratch[o + 18] = spi;
    scratch[o + 19] = (row + 0.5) / rows;
    n++;
    gMin = Math.min(gMin, ground);
    gMax = Math.max(gMax, ground);
    rise = Math.max(rise, sp.groundY * kk);
    const r = (st.ringAt++ % RING) * 3;
    ring[r] = left + 0.5 * wc;
    ring[r + 1] = ab - 0.5 * h * kk;
    ring[r + 2] = spi;
  }
  if (!whole && n < MAXB) {
    st.n = n;
    st.gMin = gMin;
    st.gMax = gMax;
    st.rise = rise;
    return null;
  }
  st.k = k;
  st.n = 0;
  st.gMin = Infinity;
  st.gMax = -Infinity;
  st.rise = 0;
  return { k, n, data: scratch.slice(0, n * BFLOATS), gMin, gMax, rise };
}

/**
 * What need not be drawn. A crown is hidden below the tops of the nearer crowns that stand in front of it, and the
 * planting says exactly where those are: for every crown of `band`, the share of its height (from its top) below
 * which it is surely behind the solid bodies of crowns planted after it (in its own band and in `later`, the bands
 * that follow, nearest last), with CUT_MARGIN to spare for the wind's bend. Written into `out` (a copy of the band's
 * instances for the graphics card) in place of the sprite's number. A crown not yet covered (the later bands are not
 * planted) is drawn whole.
 */
const CUT_MARGIN = 12;
const cutA = new Float32Array(NB);
export function cutBelow(band: Band, later: Band[], set: CrownSet, out: Float32Array): void {
  cutA.fill(Infinity);
  const sweep = (b: Band, write: boolean) => {
    const A0 = b.k * BAND;
    for (let i = b.n - 1; i >= 0; i--) {
      const o = i * BFLOATS;
      const spi = b.data[o + 18];
      const sp = spi >= 1000 ? set.accents[spi - 1000] : set.crowns[spi];
      if (!sp) continue;
      const wc = b.data[o + 2];
      const hc = b.data[o + 3];
      const left = b.data[o] - b.data[o + 8] * wc;
      const ab = A0 + b.data[o + 1] + (1 - b.data[o + 9]) * hc;
      const kk = hc / sp.rect[3];
      const colW = wc / sp.ncol;
      const b0 = Math.max(0, Math.floor((left + XH) / BIN) - 1);
      const b1 = Math.min(NB - 1, Math.floor((left + wc + XH) / BIN) + 1);
      if (write) {
        // the lowest place anything of it can show
        let low = -Infinity;
        for (let q = b0; q <= b1; q++) low = Math.max(low, Math.min(cutA[q], ab));
        // (nothing of it can: it is left out altogether)
        const share = (low + CUT_MARGIN - (ab - hc)) / hc;
        out[o + 18] = share < 0.03 ? 0 : Math.min(1, share);
      }
      // what it hides in its turn: at each place, from the lowest of its solid tops there and either side (a bent
      // crown's top is a little to one side of where it was planted)
      for (let q = b0 + 1; q <= b1 - 1; q++) {
        let t = -Infinity;
        for (let d = -1; d <= 1; d++) {
          const c = Math.floor(((q + d + 0.5) * BIN - XH - left) / colW);
          t = c < 0 || c >= sp.ncol || !sp.solid[c] ? Infinity : Math.max(t, ab - (sp.rect[3] - sp.top[c]) * kk);
        }
        if (t < cutA[q]) cutA[q] = t;
      }
    }
  };
  for (let i = later.length - 1; i >= 0; i--) sweep(later[i], false);
  out.set(band.data);
  sweep(band, true);
}

