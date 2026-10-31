// The cast, drawn (Wyoming room): the sheet every part of the drawing shares. Its size and the lie of the pond, the
// fisherman's place on the bank, a seeded random source, and the stroke buffer the place is written into.
//
// Sheet px: x to the right, y down; the sheet is SHEET_W x SHEET_H and is scaled to the strip's width (about 1,612
// CSS px in the room at 2000 px). The world of the figure and his line is metres: x forward (to the left on the
// sheet: he faces the water at the left, as his father faces it in DSC_8152), y up, z toward the viewer. M is sheet
// px a metre; FEET is where his feet stand.

export const SHEET_W = 1600;
export const SHEET_H = 580;
/** sheet px a metre at the fisherman's distance */
export const M = 60;
/** the fisherman: the point on the bank between his feet (sheet px) */
export const FEET = { x: 1100, y: 404 };
/** the water's surface in the plane he stands in (sheet px): his line lies on it */
export const WATER_Y = 417;
/** how much lower on the sheet a point a metre nearer the viewer is (the eye is a little above the pond) */
export const NEAR_DROP = 0.32;

/** sheet x of a world point (metres, forward) */
export const sx = (x: number) => FEET.x - x * M;
/** sheet y of a world point (metres up, toward the viewer) */
export const sy = (y: number, z = 0) => FEET.y - y * M + z * NEAR_DROP * M;
/** world height of the water surface, metres (negative: the bank stands a little above it) */
export const WATER_H = (FEET.y - WATER_Y) / M;

// --- the lie of the land (sheet px) -----------------------------------------------------------------------------

/** the far bank's waterline at x: the foot of the spruce across the pond */
export function farBank(x: number): number {
  return 298 + 2.2 * Math.sin(x * 0.011) + 1.3 * Math.sin(x * 0.037 + 1.7) - (x > 1250 ? (x - 1250) * 0.012 : 0);
}

/** the near bank, where he stands: its edge on the water, as x at each y (the land is to the right of it) */
const EDGE: [number, number][] = [
  [1300, 290],
  [1238, 314],
  [1150, 344],
  [1086, 372],
  [1050, 396],
  [1032, 420],
  [1012, 462],
  [988, 520],
  [972, 580],
];
export function edgeX(y: number): number {
  if (y <= EDGE[0][1]) return EDGE[0][0];
  for (let i = 1; i < EDGE.length; i++) {
    const [x1, y1] = EDGE[i];
    if (y <= y1) {
      const [x0, y0] = EDGE[i - 1];
      const t = (y - y0) / (y1 - y0);
      // a Catmull-Rom through the neighbours for a bank without corners
      const pm = EDGE[Math.max(0, i - 2)];
      const pp = EDGE[Math.min(EDGE.length - 1, i + 1)];
      const t2 = t * t;
      const t3 = t2 * t;
      return 0.5 * (2 * x0 + (-pm[0] + x1) * t + (2 * pm[0] - 5 * x0 + 4 * x1 - pp[0]) * t2 + (-pm[0] + 3 * x0 - 3 * x1 + pp[0]) * t3);
    }
  }
  return EDGE[EDGE.length - 1][0];
}
/** whether a sheet point is open water */
export const isWater = (x: number, y: number) => y > farBank(x) + 0.5 && x < edgeX(y) - 0.5;
/** whether a sheet point is the near bank's grass */
export const isNearBank = (x: number, y: number) => y > farBank(x) - 4 && x >= edgeX(y);

// --- a seeded random source -------------------------------------------------------------------------------------

export function rng(seed: number) {
  let a = seed >>> 0 || 1;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    /** uniform in [a, b) */
    r: (lo = 0, hi = 1) => lo + (hi - lo) * next(),
    /** roughly normal, mean 0, sd 1 */
    n: () => (next() + next() + next() + next() - 2) * 1.732,
    pick: <T>(xs: T[]) => xs[Math.floor(next() * xs.length)],
  };
}
export type Rng = ReturnType<typeof rng>;

// --- strokes ----------------------------------------------------------------------------------------------------

/** inks: 0 the drawing's blue-black, 1 the blue of his shirt */
export type InkId = 0 | 1;

/** A buffer of pen strokes in sheet px, each with its weight, ink, alpha and the share of the drawing's clock at which
 * the pen sets down on it. */
export class Strokes {
  xy: number[] = [];
  off: number[] = [0];
  w: number[] = [];
  ink: number[] = [];
  a: number[] = [];
  t0: number[] = [];
  get n() {
    return this.w.length;
  }
  /** add a polyline [x0, y0, x1, y1, ...] */
  add(pts: number[], w: number, t0: number, ink: InkId = 0, a = 1) {
    if (pts.length < 4) return;
    for (const v of pts) this.xy.push(v);
    this.off.push(this.xy.length / 2);
    this.w.push(w);
    this.ink.push(ink);
    this.a.push(a);
    this.t0.push(t0);
  }
  /** a dot: a stroke so short that its round caps make it a point */
  dot(x: number, y: number, w: number, t0: number, ink: InkId = 0, a = 1) {
    this.add([x, y, x + 0.12, y + 0.08], w, t0, ink, a);
  }
}

/** Packed strokes, ordered by when the pen sets down, grouped by style for batched drawing. */
export interface Packed {
  n: number;
  xy: Float32Array;
  off: Uint32Array;
  len: Float32Array;
  cum: Float32Array;
  t0: Float32Array;
  style: Uint16Array;
  styles: { ink: number; w: number; a: number; list: Int32Array }[];
}

export function pack(s: Strokes): Packed {
  const n = s.n;
  const order = Array.from({ length: n }, (_, i) => i).sort((i, j) => s.t0[i] - s.t0[j]);
  const pts = s.xy.length / 2;
  const xy = new Float32Array(pts * 2);
  const cum = new Float32Array(pts);
  const off = new Uint32Array(n + 1);
  const len = new Float32Array(n);
  const t0 = new Float32Array(n);
  const style = new Uint16Array(n);
  const keyOf = new Map<string, number>();
  const styles: { ink: number; w: number; a: number; list: number[] }[] = [];
  let p = 0;
  order.forEach((src, i) => {
    const a = s.off[src];
    const b = s.off[src + 1];
    off[i] = p;
    let l = 0;
    for (let k = a; k < b; k++, p++) {
      xy[p * 2] = s.xy[k * 2];
      xy[p * 2 + 1] = s.xy[k * 2 + 1];
      if (k > a) l += Math.hypot(xy[p * 2] - xy[p * 2 - 2], xy[p * 2 + 1] - xy[p * 2 - 1]);
      cum[p] = l;
    }
    len[i] = l;
    t0[i] = s.t0[src];
    const w = Math.round(s.w[src] * 20) / 20;
    const al = Math.round(s.a[src] * 10) / 10;
    const key = `${s.ink[src]}|${w}|${al}`;
    let si = keyOf.get(key);
    if (si === undefined) {
      si = styles.length;
      keyOf.set(key, si);
      styles.push({ ink: s.ink[src], w, a: al, list: [] });
    }
    styles[si].list.push(i);
    style[i] = si;
  });
  off[n] = p;
  return { n, xy, off, len, cum, t0, style, styles: styles.map((st) => ({ ...st, list: Int32Array.from(st.list) })) };
}
