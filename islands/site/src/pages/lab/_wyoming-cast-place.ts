// The cast, drawn: the place. The pond at the ranch as Jack photographed it on August 9, 2025 (jacksonlakefishing2,
// DSC_8152): spruce standing close along the far bank, their reflections hanging in still water, a fallen log at the
// far shore and a snag in the open water, a meadow opening at the left with low hills beyond, and the near bank
// where the fisherman stands, deep in grass. Drawn in the room's pen hand, with the patience of an engraving: boughs
// as layered hooks of short strokes, shade by closer and longer strokes, flat ground by stipple, grass by tufts of
// radiating marks that grow toward the foreground, reflections as broken level strokes whose density follows the
// tone of what they reflect.
//
// Everything is generated here from a fixed seed (no record is read: the place is drawn from the two photographs by
// eye), into a Strokes buffer in sheet px with the share of the drawing's clock at which each is set down. Nearer
// things are generated first and mark an occupancy grid; farther strokes are cut where they would cross them, so
// every form is drawn round, never through. A tone grid keeps how dark each part of the land is, for the water to
// reflect.
import { SHEET_H, SHEET_W, Strokes, edgeX, farBank, FEET, M, rng, type Rng } from './_wyoming-cast-sheet';

const W = SHEET_W;
const H = SHEET_H;
/** the sky of the upper left kept clear for the words (sheet px) */
export const WORDS_BOX = { x: 18, y: 26, w: 380, h: 70 };

interface Ctx {
  S: Strokes;
  occ: Uint8Array;
  tone: Float32Array;
  R: Rng;
}

// --- grids ----------------------------------------------------------------------------------------------------
const TS = 2; // tone grid cell, sheet px
const TW = Math.ceil(W / TS);
const TH = Math.ceil(H / TS);
const occAt = (c: Ctx, x: number, y: number) => {
  const xi = x | 0;
  const yi = y | 0;
  if (xi < 0 || yi < 0 || xi >= W || yi >= H) return 0;
  return c.occ[yi * W + xi];
};
const markOcc = (c: Ctx, x0: number, x1: number, y: number) => {
  const yi = Math.round(y);
  if (yi < 0 || yi >= H) return;
  const a = Math.max(0, Math.floor(x0));
  const b = Math.min(W - 1, Math.ceil(x1));
  for (let x = a; x <= b; x++) c.occ[yi * W + x] = 1;
};
const markTone = (c: Ctx, x0: number, x1: number, y: number, t: number) => {
  const yi = Math.floor(y / TS);
  if (yi < 0 || yi >= TH) return;
  const a = Math.max(0, Math.floor(x0 / TS));
  const b = Math.min(TW - 1, Math.floor(x1 / TS));
  for (let x = a; x <= b; x++) if (c.tone[yi * TW + x] < t) c.tone[yi * TW + x] = t;
};
export const toneAt = (tone: Float32Array, x: number, y: number) => {
  const xi = Math.floor(x / TS);
  const yi = Math.floor(y / TS);
  if (xi < 0 || yi < 0 || xi >= TW || yi >= TH) return 0;
  return tone[yi * TW + xi];
};

/** Add a polyline, cut wherever it would cross something nearer (the occupancy grid). */
function addClipped(c: Ctx, pts: number[], w: number, t0: number, a = 1) {
  let cur: number[] = [];
  const flush = () => {
    if (cur.length >= 4) {
      let l = 0;
      for (let i = 2; i < cur.length; i += 2) l += Math.hypot(cur[i] - cur[i - 2], cur[i + 1] - cur[i - 1]);
      if (l > 0.7) c.S.add(cur, w, t0, 0, a);
    }
    cur = [];
  };
  for (let i = 0; i < pts.length; i += 2) {
    const x1 = pts[i];
    const y1 = pts[i + 1];
    if (i === 0) {
      if (!occAt(c, x1, y1)) cur.push(x1, y1);
      continue;
    }
    const x0 = pts[i - 2];
    const y0 = pts[i - 1];
    const l = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(l / 0.9));
    for (let k = 1; k <= steps; k++) {
      const x = x0 + ((x1 - x0) * k) / steps;
      const y = y0 + ((y1 - y0) * k) / steps;
      if (occAt(c, x, y)) flush();
      else if (k === steps || cur.length === 0) cur.push(x, y);
    }
  }
  flush();
}

/** a quadratic curve as a polyline */
function quad(x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, n = 6): number[] {
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push(u * u * x0 + 2 * u * t * cx + t * t * x1, u * u * y0 + 2 * u * t * cy + t * t * y1);
  }
  return out;
}

// --- a spruce ---------------------------------------------------------------------------------------------------
interface Tree {
  x: number;
  base: number;
  h: number;
  /** half-width at the foot of the crown */
  r: number;
  /** 0 front row .. 1 far (lighter, finer) */
  far: number;
  /** a fir: narrower, with a spire */
  fir: boolean;
  seed: number;
  lean: number;
}

/** The drawing's clock for a stroke at x, within a band [a, b] of the clock, left to right. */
const sweep = (x: number, a: number, b: number) => a + ((b - a) * Math.max(0, Math.min(W, x))) / W;

function spruce(c: Ctx, t: Tree) {
  const R = rng(t.seed);
  const top = t.base - t.h;
  const crownBot = t.base - 4 - R.r(0, 6);
  const crownH = crownBot - top;
  const env = (v: number) => t.r * Math.pow(Math.max(0, v), t.fir ? 0.95 : 0.8);
  const wPen = t.far ? 0.42 : 0.5;
  const wLine = t.far ? 0.5 : 0.62;
  const alpha = t.far ? 0.78 : 1;
  const tA = sweep(t.x, 0.03, 0.42);
  const tSpan = 0.07 + 0.05 * (t.h / 280);
  const clk = (y: number) => tA + (tSpan * (y - top)) / Math.max(1, t.base - top);
  const axis = (y: number) => t.x + t.lean * (crownBot - y);

  // the boughs, top to bottom, alternating a little in height left and right
  const tiers: { y: number; s: number; reach: number; droop: number }[] = [];
  const rag = R.r(0.06, 0.3);
  const stepK = R.r(0.85, 1.2);
  const droop0 = R.r(0.16, 0.34);
  let y = top + 3;
  while (y < crownBot) {
    const v = (y - top) / crownH;
    const step = (t.fir ? 3.4 : 4.2) * stepK + 2.4 * v + R.r(-0.6, 1.4);
    for (const s of [-1, 1]) {
      const reach = env(v) * R.r(0.68, 1.15) * (R.next() < rag ? R.r(0.35, 0.65) : 1) * (R.next() < 0.04 ? 1.25 : 1);
      tiers.push({ y: y + (s > 0 ? step * 0.45 : 0) + R.r(-0.8, 0.8), s, reach, droop: R.r(droop0, droop0 + 0.2) });
    }
    y += step;
  }

  const occRows: [number, number, number][] = [];
  for (const b of tiers) {
    const ax = axis(b.y);
    const shade = b.s > 0; // the sun is at the left
    const tipX = ax + b.s * b.reach;
    const tipY = b.y + b.reach * b.droop * 0.75;
    const cx = ax + b.s * b.reach * 0.55;
    const cy = b.y + b.reach * b.droop * 1.25;
    const arc = quad(ax, b.y, cx, cy, tipX, tipY, Math.max(3, Math.round(b.reach / 4)));
    const tc = clk(b.y);
    // the bough's upper line: whole in shade, broken in the light
    if (shade || b.reach < 6) addClipped(c, arc, wLine, tc, alpha);
    else {
      const n = arc.length / 2;
      const cut = 1 + Math.floor(R.r(1, n - 1));
      addClipped(c, arc.slice(0, cut * 2), wLine * 0.9, tc, alpha);
      if (R.next() < 0.7) addClipped(c, arc.slice(Math.min(arc.length - 4, cut * 2 + 2)), wLine * 0.85, tc, alpha);
    }
    // needles hanging under it: close and long in shade, sparse and short in the light, darkest near the trunk
    const gap = shade ? 1.25 : 2.3;
    const count = Math.max(2, Math.round(b.reach / gap));
    for (let k = 0; k < count; k++) {
      const u = 0.08 + (0.92 * (k + R.r(0, 0.8))) / count;
      const uu = 1 - u;
      const px = uu * uu * ax + 2 * uu * u * cx + u * u * tipX;
      const py = uu * uu * b.y + 2 * uu * u * cy + u * u * tipY;
      if (!shade && R.next() < 0.3 + 0.35 * u) continue; // paper left in the light
      const len = (shade ? R.r(2.6, 5.6) : R.r(1.6, 3.4)) * (1.15 - 0.45 * u) * (t.far ? 0.8 : 1);
      const ang = b.s * R.r(0.12, 0.5) * (0.4 + u);
      const ex = px + Math.sin(ang) * len;
      const ey = py + Math.cos(ang) * len;
      addClipped(c, [px, py, (px + ex) / 2 + b.s * 0.25, (py + ey) / 2, ex, ey], wPen, tc, alpha);
      // the dark core by the trunk: a second, crossing layer
      if ((shade ? u < 0.6 : u < 0.22) && R.next() < (shade ? 0.95 : 0.6)) {
        const l2 = len * 0.9;
        addClipped(c, [px + b.s * 0.6, py + 0.6, px - b.s * l2 * 0.35, py + l2], wPen * 0.9, tc, alpha);
      }
    }
    // a tuft at the tip
    if (b.reach > 5) {
      const nt = shade ? 3 : 2;
      for (let k = 0; k < nt; k++) {
        const ang = -0.9 + (1.6 * (k + 0.5)) / nt + R.r(-0.2, 0.2);
        const l = R.r(1.6, 3.2);
        addClipped(c, [tipX - b.s * 0.4, tipY, tipX + b.s * Math.cos(ang) * l, tipY + Math.sin(ang) * l], wPen, tc, alpha);
      }
    }
    // the crown's dark inside, round the trunk under each bough: close strokes falling from it
    const inner = b.reach * (shade ? 0.42 : 0.18);
    for (let xx = 0.6; xx < inner; xx += shade ? 0.95 : 1.6) {
      const yy = b.y + xx * b.droop * 0.9 + R.r(0, 1.2);
      const l = R.r(2.5, 5.5) * (1 - (0.5 * xx) / Math.max(1, inner));
      addClipped(c, [ax + b.s * xx, yy, ax + b.s * (xx + 0.4), yy + l], wPen * 0.95, tc, alpha);
    }
    occRows.push([b.y, ax, b.s * b.reach]);
  }
  // the leader and the spire's ticks
  const ax0 = axis(top);
  addClipped(c, [ax0, top - (t.fir ? 7 : 4), ax0 + 0.2, top + 6, axis(top + 14), top + 14], wLine, clk(top), alpha);
  for (let k = 0; k < (t.fir ? 4 : 2); k++) {
    const yy = top - 4 + k * 3;
    const l = 1.4 + k * 0.5;
    addClipped(c, [ax0, yy, ax0 - l, yy + l * 0.9], wPen, clk(top), alpha);
    addClipped(c, [ax0, yy + 1, ax0 + l, yy + 1 + l * 0.9], wPen, clk(top), alpha);
  }
  // the trunk under the skirt, in shadow
  const tx = axis(crownBot);
  for (let k = 0; k < 3; k++) addClipped(c, [tx - 1 + k, crownBot - 4, tx - 1.2 + k + R.r(-0.3, 0.3), t.base + 1], wPen, clk(t.base), alpha);

  // occupancy and tone: the crown's envelope, a halo round it
  const halo = t.far ? 1.2 : 1.6;
  for (let yy = Math.floor(top - 6); yy <= Math.ceil(t.base); yy++) {
    const v = (yy - top) / crownH;
    const ax = axis(yy);
    let left = 0;
    let right = 0;
    for (const [by, bx, reach] of occRows) {
      const dy = yy - by;
      const drop = Math.abs(reach) * 0.42;
      if (dy < -1 || dy > drop + 5) continue;
      if (reach < 0) left = Math.max(left, -reach * (dy > drop ? 0.6 : 1) + Math.abs(bx - ax));
      else right = Math.max(right, reach * (dy > drop ? 0.6 : 1) + Math.abs(bx - ax));
    }
    if (yy < top + 2) {
      left = right = 1.5;
    }
    if (yy > crownBot) left = right = 2.5;
    if (v < 0 && yy < top - 7) continue;
    markOcc(c, ax - left - halo, ax + right + halo, yy);
    markTone(c, ax - left, ax, yy, t.far ? 0.55 : 0.62);
    markTone(c, ax, ax + right, yy, t.far ? 0.75 : 0.9);
  }
}

// --- the far shore ----------------------------------------------------------------------------------------------
function trees(c: Ctx) {
  const R = rng(91);
  const list: Tree[] = [];
  // the front row along the far bank, from the meadow's opening at the left to behind the fisherman; heights and
  // girths as the father's frame has them (tall spruce close together, a few firs among them)
  const front: [number, number, number, boolean][] = [
    // x, height, half-width, fir
    [388, 112, 22, true],
    [452, 168, 30, false],
    [540, 238, 44, false],
    [622, 196, 34, true],
    [700, 262, 48, false],
    [790, 214, 38, false],
    [872, 278, 50, false],
    [948, 226, 36, true],
    [1030, 258, 46, false],
    [1116, 214, 38, false],
    [1200, 272, 50, false],
    [1292, 236, 40, true],
    [1372, 270, 50, false],
    [1452, 244, 42, false],
    [1534, 282, 52, false],
    [1596, 230, 40, true],
  ];
  for (const [x, h, r, fir] of front) {
    list.push({ x: x + R.r(-8, 8), base: farBank(x) - 1, h: h * R.r(0.94, 1.06), r: r * R.r(0.9, 1.1), far: 0, fir, seed: (x * 13) | 0, lean: R.r(-0.012, 0.012) });
  }
  // the second row, standing behind the gaps
  for (let x = 420; x < W + 30; x += R.r(34, 52)) {
    const h = R.r(130, 230) * (x < 520 ? 0.6 : 1);
    list.push({ x, base: farBank(x) - 6, h, r: h * R.r(0.15, 0.19), far: 1, fir: R.next() < 0.35, seed: (x * 31) | 0, lean: R.r(-0.01, 0.01) });
  }
  // small trees out on the meadow at the left, far off
  for (const [x, h] of [
    [72, 38],
    [96, 52],
    [118, 30],
    [214, 44],
    [236, 58],
    [300, 34],
    [330, 70],
  ] as [number, number][]) {
    list.push({ x, base: 262 + (x % 7), h, r: h * 0.2, far: 1, fir: false, seed: x * 7 + 3, lean: 0 });
  }
  // nearer first, so the farther are drawn round them
  list.sort((a, b) => a.far - b.far || b.base - a.base);
  for (const t of list) spruce(c, t);
}

/** the dark of the forest floor along the far shore, between and under the trees */
function forestFloor(c: Ctx) {
  const R = rng(17);
  for (let x = 372; x < W; x += R.r(0.8, 1.3)) {
    const fb = farBank(x);
    const top = fb - R.r(10, 26) - (x > 500 ? R.r(0, 22) : 0);
    const t0 = sweep(x, 0.12, 0.46);
    // vertical strokes darkening down to the shore, broken
    let y = top;
    while (y < fb - 2) {
      const l = R.r(3, 8);
      const dens = (y - top) / Math.max(1, fb - top);
      if (R.next() < 0.55 + 0.45 * dens) addClipped(c, [x, y, x + R.r(-0.3, 0.3), Math.min(fb - 1.5, y + l)], 0.5, t0, 1);
      y += l + R.r(0.4, 1.8) * (1 - dens);
    }
    markTone(c, x - 1, x + 1, fb - 8, 0.7);
  }
}

/** the meadow's opening at the left: low hills far off, and the flat between */
function hills(c: Ctx) {
  const R = rng(5);
  const ridge = (x: number) => 214 + 16 * Math.sin(x * 0.009 + 0.6) + 7 * Math.sin(x * 0.027 + 2) - 10 * Math.exp(-((x - 160) ** 2) / 9000);
  const pts: number[] = [];
  for (let x = 0; x <= 520; x += 4) pts.push(x, ridge(x));
  addClipped(c, pts, 0.55, 0.02, 0.8);
  // level strokes following the hills' form, closer on the slopes turned from the sun
  for (let y0 = 0; y0 < 60; y0 += 2.3) {
    let x = R.r(0, 10);
    while (x < 520) {
      const yr = ridge(x);
      const yy = yr + y0 + 1.5;
      const slope = (ridge(x + 3) - ridge(x - 3)) / 6; // > 0: falling to the right, in shade
      const dark = Math.max(0, Math.min(1, 0.3 + slope * 2.4 - y0 / 90));
      const l = R.r(5, 16);
      if (yy < 262 && R.next() < 0.2 + 0.7 * dark) {
        const a = [x, yy, x + l * 0.5, yy + (ridge(x + l * 0.5) - yr) * 0.6, x + l, yy + (ridge(x + l) - yr) * 0.6];
        addClipped(c, a, 0.42, 0.02 + 0.06 * (x / 520), 0.7);
      }
      x += l + R.r(2, 9);
    }
  }
  for (let y = 214; y < 262; y += 2) markTone(c, 0, 520, y, 0.22);
  // the flat: stipple and small marks of grass to the shore
  for (let i = 0; i < 1300; i++) {
    const x = R.r(0, 560);
    const y = R.r(244, farBank(x) - 1);
    if (occAt(c, x, y)) continue;
    const near = (y - 244) / 56;
    const t0 = 0.04 + 0.1 * (x / 560);
    if (R.next() < 0.6) c.S.dot(x, y, 0.55 + near * 0.3, t0, 0, 0.8);
    else addClipped(c, [x, y, x + R.r(-0.8, 0.8), y - R.r(1.2, 2.6) * (0.6 + near)], 0.42, t0, 0.8);
  }
  for (let y = 244; y < 300; y += 2) markTone(c, 0, 560, y, 0.12);
}

/** the shore line across the pond, and the low growth along it */
function shore(c: Ctx) {
  const R = rng(23);
  // the waterline, drawn in pieces as a pen would
  let x = 0;
  while (x < 1330) {
    const l = R.r(14, 42);
    const pts: number[] = [];
    for (let k = 0; k <= 6; k++) {
      const xx = Math.min(1330, x + (l * k) / 6);
      pts.push(xx, farBank(xx) + 0.4);
    }
    addClipped(c, pts, 0.62, sweep(x, 0.36, 0.5));
    x += l + R.r(1, 5);
  }
  // grass and sedge along the shore: little upright tufts, a darker fringe under them
  for (let x = 2; x < 1320; x += R.r(2, 5)) {
    const fb = farBank(x);
    const t0 = sweep(x, 0.38, 0.52);
    const n = 2 + Math.floor(R.r(0, 3));
    for (let k = 0; k < n; k++) {
      const ang = R.r(-0.5, 0.5);
      const l = R.r(1.6, 4.2);
      addClipped(c, [x, fb - 0.3, x + Math.sin(ang) * l, fb - Math.cos(ang) * l], 0.42, t0, 0.9);
    }
  }
}

/** the fallen log at the far shore, and the snag in the open water */
function snags(c: Ctx) {
  const R = rng(77);
  // the log: from the far bank into the water, half under
  const lx0 = 812;
  const ly0 = farBank(812) + 1;
  const lx1 = 930;
  const ly1 = 330;
  const n = 16;
  const top: number[] = [];
  const bot: number[] = [];
  const mid: [number, number, number][] = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const x = lx0 + (lx1 - lx0) * t;
    const y = ly0 + (ly1 - ly0) * t + Math.sin(t * 5) * 0.6;
    const th = 7.5 - 3.5 * t;
    top.push(x + 0.9 * t, y - th * 0.5);
    bot.push(x - 0.9 * t, y + th * 0.5);
    mid.push([x, y, th]);
  }
  const t0 = 0.6;
  c.S.add(top, 0.85, t0);
  // its underside only where it is above the water: the far end goes under
  c.S.add(bot.slice(0, 24), 0.95, t0);
  // the end where it broke off the bank, ragged
  c.S.add([top[0], top[1], top[0] - 1.6, top[1] + 2.2, bot[0] + 0.6, bot[1] - 1.2, bot[0], bot[1]], 0.7, t0);
  for (let k = 0; k < n - 2; k++) {
    const [x, y, th] = mid[k];
    // bark along the grain, broken; close strokes under its round, in shade
    for (let j = 0; j < 3; j++) {
      const off = (j - 1) * th * 0.22 - th * 0.1;
      if (R.next() < 0.75) c.S.add([x + R.r(0, 2), y + off, x + R.r(5, 8), y + off + (ly1 - ly0) / n * 0.7 + R.r(-0.2, 0.2)], 0.42, t0);
    }
    for (let j = 0; j < 3; j++) {
      const xx = x + j * 2.6;
      const yy = y + ((ly1 - ly0) / n) * (j / 3);
      c.S.add([xx, yy + th * 0.12, xx - 0.6, yy + th * 0.48], 0.45, t0);
    }
  }
  // its shadow on the water close under it
  for (let k = 0; k < n - 4; k++) {
    const [x, y, th] = mid[k];
    c.S.add([x - 2, y + th * 0.5 + 1.6, x + 6, y + th * 0.5 + 1.9 + (ly1 - ly0) / n], 0.6, t0 + 0.01, 0, 0.9);
    if (k % 2 === 0) c.S.add([x - 1, y + th * 0.5 + 3.6, x + 4, y + th * 0.5 + 3.8], 0.45, t0 + 0.01, 0, 0.8);
  }
  // a broken branch stub standing up from it, and its stub's reflection
  c.S.add([862, 312, 860, 302, 857.5, 295], 0.6, t0);
  c.S.add([860, 303, 864, 299], 0.45, t0);
  // ripples where it goes under: level strokes, broken
  for (let k = 0; k < 6; k++) {
    const yy = ly1 - 1 + k * 2.6;
    const xx = lx1 - 6 + R.r(-4, 4);
    c.S.add([xx - 10 - k * 3, yy, xx + 6 + k * 3, yy + 0.2], 0.42, t0 + 0.01, 0, 0.75);
  }
  // the snag: a bare forked branch standing out of the water at the left
  const bx = 236;
  const by = 384;
  const limb = (pts: number[], w: number) => c.S.add(pts, w, 0.63);
  limb([bx, by, bx - 2, by - 18, bx - 1, by - 34, bx + 3, by - 52], 1.0);
  limb([bx + 2.2, by, bx + 0.6, by - 18, bx + 1.6, by - 34], 0.6);
  limb([bx - 1, by - 30, bx - 9, by - 40, bx - 13, by - 47], 0.75);
  limb([bx - 9, by - 40, bx - 8, by - 46], 0.5);
  limb([bx + 1, by - 22, bx + 10, by - 29, bx + 17, by - 31], 0.65);
  limb([bx + 10, by - 29, bx + 12, by - 35], 0.45);
  // its reflection: broken level strokes under it
  for (let k = 0; k < 16; k++) {
    const yy = by + 2 + k * 2.4;
    const xx = bx - 1 + (k * 0.12 + R.r(-0.6, 0.6));
    const l = R.r(2, 4.5) * (k > 9 ? 0.6 : 1);
    if (k > 4 && R.next() < 0.3) continue;
    c.S.add([xx - l / 2, yy, xx + l / 2, yy], 0.7, 0.66, 0, 0.9);
  }
  for (let k = 0; k < 5; k++) {
    const yy = by + 0.5 + k * 2.2;
    c.S.add([bx - 8 - k * 4, yy, bx - 3 - k * 2, yy + 0.1], 0.42, 0.66, 0, 0.7);
    c.S.add([bx + 4 + k * 2, yy, bx + 10 + k * 4, yy + 0.1], 0.42, 0.66, 0, 0.7);
  }
  for (let y = by - 52; y < by; y++) markTone(c, bx - 3, bx + 3, y, 0.9);
}
const addBare = (c: Ctx, pts: number[], w: number, t0: number) => c.S.add(pts, w, t0);

/** the water: the far shore's reflection as broken level strokes, and the open sky's as a few long fine ones */
function water(c: Ctx) {
  const R = rng(41);
  let y = 300;
  let row = 0;
  while (y < H) {
    const d = y - 298;
    const spacing = 1.9 + 1.5 * Math.min(1, d / 280) + R.r(-0.2, 0.3);
    const ripple = 1.2 * Math.sin(row * 1.3) + 0.8 * Math.sin(row * 0.47 + 1);
    let x = R.r(0, 6);
    const xEnd = edgeX(y) - 3;
    while (x < xEnd) {
      const fb = farBank(x);
      if (y <= fb + 1.2) {
        x += 3;
        continue;
      }
      const dd = y - fb;
      const my = fb - dd * 1.02 - 1.5;
      const tone = toneAt(c.tone, x + ripple, my);
      const brk = Math.min(1, dd / 260); // farther from the shore, more broken
      const l = (tone > 0.3 ? R.r(5, 24) : R.r(14, 60)) * (1 - 0.45 * brk);
      const keep = tone > 0.3 ? tone * (1.05 - 0.55 * brk) : 0.018;
      const xe = Math.min(xEnd, x + l);
      // the dash runs only as far as the tone holds
      let xr = x;
      while (xr < xe && toneAt(c.tone, xr + ripple, my) > 0.3 === tone > 0.3) xr += 1.5;
      if (R.next() < keep && xr - x > 1.2 && !occAt(c, x, y)) {
        const w = tone > 0.3 ? 0.42 + 0.38 * tone : 0.38;
        const a = tone > 0.3 ? 0.95 : 0.5;
        const t0 = 0.44 + 0.2 * (x / W) + 0.08 * Math.min(1, dd / 280);
        c.S.add([x, y + R.r(-0.2, 0.2), xr, y + R.r(-0.2, 0.2)], w, t0, 0, a);
      }
      x = xr + R.r(1, 3) + (tone > 0.3 ? R.r(0, 5) * brk : R.r(4, 30));
    }
    y += spacing;
    row++;
  }
}

/** the near bank where he stands: its lip over the water, deep grass in tufts, stipple, a few flowers, his shadow */
function nearBank(c: Ctx) {
  const R = rng(63);
  const tClock = (y: number) => 0.56 + 0.16 * ((y - 290) / (H - 290));
  // the lip: a heavy broken line, the undercut's shadow on the water, grass hanging over
  let y = farBank(1320) - 2;
  while (y < H) {
    const l = R.r(10, 26);
    const pts: number[] = [];
    for (let k = 0; k <= 5; k++) {
      const yy = Math.min(H, y + (l * k) / 5);
      pts.push(edgeX(yy) + R.r(-0.3, 0.3), yy);
    }
    c.S.add(pts, 1.05, tClock(y));
    y += l + R.r(0.5, 2.5);
  }
  for (let yy = farBank(1320) + 2; yy < H; yy += R.r(1.6, 2.4)) {
    const ex = edgeX(yy);
    const depth = 3 + 5 * ((yy - 290) / 290);
    // the undercut: short level strokes on the water side, closest under the lip
    c.S.add([ex - 0.8, yy, ex - depth * R.r(0.6, 1.1), yy + R.r(-0.2, 0.2)], 0.55, tClock(yy), 0, 0.95);
    if (R.next() < 0.6) {
      const dl = R.r(4, 14);
      c.S.add([ex - depth - R.r(1, 3), yy + 0.5, ex - depth - dl, yy + 0.6], 0.45, tClock(yy), 0, 0.8);
    }
    // blades hanging over the lip
    if (R.next() < 0.55) {
      const l = R.r(3, 7) * (0.6 + (yy - 290) / 290);
      c.S.add([ex + 1, yy - 1, ex - l * 0.5, yy - l * 0.3, ex - l * 0.8, yy + l * 0.2], 0.5, tClock(yy));
    }
  }
  // tufts of grass, growing toward the foreground
  const tuft = (x: number, y: number, size: number, dark = 1) => {
    const n = 4 + Math.floor(R.r(0, 4));
    const t0 = tClock(y);
    for (let k = 0; k < n; k++) {
      const ang = R.r(-0.8, 0.8);
      const l = size * R.r(0.5, 1.1);
      const bend = R.r(-0.25, 0.25) * l;
      const bx = x + R.r(-1, 1) * size * 0.12;
      const ex = bx + Math.sin(ang) * l;
      const ey = y - Math.cos(ang) * l;
      c.S.add([bx, y, (bx + ex) / 2 + bend * 0.3, (y + ey) / 2, ex + bend * 0.15, ey], 0.42 + size * 0.01, t0, 0, Math.min(1, 0.75 * dark + 0.1));
    }
    // the shade at its foot
    c.S.add([x - size * 0.3, y + 0.4, x + size * 0.4, y + 0.6], 0.45, t0, 0, 0.7 * dark);
  };
  // The bank is a quiet pale ground, as an engraver leaves a foreground: mostly paper, a fine stipple, a few tufts
  // that grow larger toward the viewer, and the grass thick only along the lip where the bank turns over to the
  // water. The figure stands out against it.
  const lip = (x: number, y: number) => x - edgeX(y);
  for (let gy = 296; gy < H + 6; ) {
    const near = Math.max(0, (gy - 290) / (H - 290));
    const base = 2.4 + 12 * Math.pow(near, 1.25);
    const stepY = Math.max(1.6, base * 0.42);
    for (let gx = edgeX(gy) + 1.5; gx < W + 8; gx += base * R.r(0.55, 0.95)) {
      const x = gx + R.r(-2, 2);
      const yy = gy + R.r(-stepY * 0.45, stepY * 0.45);
      if (yy < farBank(x) + 3) continue;
      const df = Math.hypot((x - FEET.x) / 26, (yy - FEET.y) / 7);
      if (df < 1) continue;
      const d = lip(x, yy);
      // the lip: a band of grass a few tufts deep, thinning inward
      const edge = Math.exp(-Math.max(0, d) / (7 + 16 * near));
      const r = R.next();
      if (r < 0.62 * edge) {
        tuft(x, yy, base * R.r(0.55, 1.0) * (0.8 + 0.4 * near), 0.9);
        continue;
      }
      // the open bank: a tuft now and then, larger toward the viewer
      if (r < 0.62 * edge + 0.012 + 0.03 * near * near) {
        tuft(x, yy, base * R.r(0.7, 1.3), 0.75 + 0.25 * near);
        continue;
      }
      // stipple, sparse and fine, a little closer by the lip and toward the viewer
      if (R.next() < 0.16 + 0.22 * edge + 0.1 * near) {
        const nd = 1 + Math.floor(R.r(0, 1.6 + 2 * edge));
        for (let k = 0; k < nd; k++) c.S.dot(x + R.r(-base, base) * 0.5, yy + R.r(-stepY, stepY) * 0.5, 0.42 + near * 0.25, tClock(yy), 0, 0.65);
      }
      if (near > 0.55 && R.next() < 0.006 + 0.012 * near) {
        // a tall stalk with a seed head, bowed
        const l = base * R.r(1.4, 2.4);
        const bend = R.r(-0.35, 0.35) * l;
        const ex = x + bend;
        const ey = yy - l;
        c.S.add([x, yy, x + bend * 0.2, yy - l * 0.5, ex, ey], 0.42, tClock(yy), 0, 0.85);
        for (let k = 0; k < 5; k++) {
          const hy = ey + k * 1.3;
          c.S.add([ex + bend * 0.02 * k, hy, ex + bend * 0.02 * k + (k % 2 ? 1.6 : -1.6), hy + 1.1], 0.42, tClock(yy), 0, 0.85);
        }
      }
      if (R.next() < 0.004 && near > 0.2) {
        // a flower: a small star of five marks
        const fx = x + R.r(-2, 2);
        const fy = yy - base * R.r(0.6, 1.1);
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2 + R.r(0, 0.4);
          const fl = 0.9 + near * 1.6;
          c.S.add([fx + Math.cos(a) * 0.5, fy + Math.sin(a) * 0.5, fx + Math.cos(a) * fl, fy + Math.sin(a) * fl], 0.4, tClock(yy));
        }
        c.S.add([fx, fy, fx + 0.2, fy + base * 0.8], 0.4, tClock(yy));
      }
    }
    gy += stepY;
  }
  // the trodden ground under his boots: a little stipple, and his shadow laid back from his heels up the bank, away
  // from the sun at the upper left
  for (let i = 0; i < 40; i++) {
    const x = FEET.x + R.r(-24, 26);
    const yy = FEET.y + R.r(-4, 6);
    c.S.dot(x, yy, 0.5, 0.74, 0, 0.7);
  }
  for (let k = 0; k < 7; k++) {
    const f = k / 6;
    const yy = FEET.y + 2.5 - f * 9 + R.r(-0.3, 0.3);
    const x0 = FEET.x - 4 + f * 18 + R.r(-1, 1);
    const x1 = FEET.x + 20 + f * 34 - Math.pow(f, 2) * 12 + R.r(-2, 2);
    c.S.add([x0, yy, x1, yy - 1.2], 0.5, 0.76, 0, 0.75 - 0.25 * f);
  }
}

export interface Place {
  strokes: Strokes;
  tone: Float32Array;
}

/** The whole place, generated (about 30 ms). */
export function place(): Place {
  const c: Ctx = { S: new Strokes(), occ: new Uint8Array(W * H), tone: new Float32Array(TW * TH), R: rng(1) };
  // nearer first: the near bank's land is kept clear of everything behind it
  for (let y = 280; y < H; y++) markOcc(c, edgeX(y) + 1, W, y);
  snagsOcc(c);
  trees(c);
  forestFloor(c);
  hills(c);
  shore(c);
  // the water reads the tone of what stands above it; the land of the near bank is not reflected here
  c.occ.fill(0);
  for (let y = 280; y < H; y++) markOcc(c, edgeX(y) - 1, W, y);
  water(c);
  snags(c);
  nearBank(c);
  // nothing generated in the words' corner
  return { strokes: c.S, tone: c.tone };
}
function snagsOcc(c: Ctx) {
  // the log lies in front of the far shore: nothing behind it is drawn through it
  for (let k = 0; k <= 30; k++) {
    const t = k / 30;
    const x = 812 + 118 * t;
    const y = farBank(812) + 1 + (330 - farBank(812) - 1) * t;
    for (let dy = -3; dy <= 3; dy++) markOcc(c, x - 1, x + 1, y + dy);
  }
  void M;
}
