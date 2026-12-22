// The hand for the Sand to sea figures: math for the rigs (keyed tracks, 3D vectors, two-bone IK), and a
// painter in the manner of a hand-painted film: each part is a gouache fill with one soft shadow shape cut by
// the light, and a warm line round the outside that is heavier on the side away from the light. Parts are
// drawn in layers; inside a layer only the outer silhouette is inked (lines under, fills over), so a head
// and its nose or a foot and its toes read as one form, and a near limb over a far one gets its own line.
//
// No DOM here beyond Path2D and the 2D context, so the rigs can be driven from anywhere.

export type P2 = [number, number];
export type V3 = [number, number, number];
export const TAU = Math.PI * 2;
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
export const smoother = (x: number) => {
  const t = clamp01(x);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** A window: rises over `r` after a, falls over `r` before b. */
export const win = (u: number, a: number, b: number, r = 0.1) => smooth((u - a) / r) * smooth((b - u) / r);
export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
/** Soft minimum: a smooth min(a, b) within about k of the corner. */
export function smin(a: number, b: number, k: number): number {
  const h = clamp01(0.5 + (0.5 * (b - a)) / k);
  return lerp(b, a, h) - k * h * (1 - h);
}

// ---------- vectors ----------
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const mix3 = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

/** A frame: an origin and three unit axes (forward, up, side toward the viewer). */
export interface Frame {
  o: V3;
  f: V3;
  u: V3;
  s: V3;
}
export const at = (F: Frame, x: number, y: number, z: number): V3 => [
  F.o[0] + F.f[0] * x + F.u[0] * y + F.s[0] * z,
  F.o[1] + F.f[1] * x + F.u[1] * y + F.s[1] * z,
  F.o[2] + F.f[2] * x + F.u[2] * y + F.s[2] * z,
];
export const dirIn = (F: Frame, x: number, y: number, z: number): V3 => [
  F.f[0] * x + F.u[0] * y + F.s[0] * z,
  F.f[1] * x + F.u[1] * y + F.s[1] * z,
  F.f[2] * x + F.u[2] * y + F.s[2] * z,
];
/** Rotate v about a unit axis k by angle a (Rodrigues). */
export function rot(v: V3, k: V3, a: number): V3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const kv = cross(k, v);
  const kd = dot(k, v) * (1 - c);
  return [v[0] * c + kv[0] * s + k[0] * kd, v[1] * c + kv[1] * s + k[1] * kd, v[2] * c + kv[2] * s + k[2] * kd];
}
/** A frame rotated by yaw (about up; + turns forward toward the viewer), then pitch (+ leans forward), then roll (+ tips toward the viewer). */
export function turn(F: Frame, yaw: number, pitch: number, roll: number, o?: V3): Frame {
  let f = F.f;
  let u = F.u;
  let s = F.s;
  if (yaw) {
    f = rot(f, u, -yaw);
    s = rot(s, u, -yaw);
  }
  if (pitch) {
    f = rot(f, s, -pitch);
    u = rot(u, s, -pitch);
  }
  if (roll) {
    u = rot(u, f, roll);
    s = rot(s, f, roll);
  }
  return { o: o ?? F.o, f, u, s };
}
export const WORLD: Frame = { o: [0, 0, 0], f: [1, 0, 0], u: [0, 1, 0], s: [0, 0, 1] };

/** Two-bone IK in 3D: the middle joint between a and c, bending toward `pole`. Also returns the reached end. */
export function ik3(a: V3, c: V3, l1: number, l2: number, pole: V3): { mid: V3; end: V3; reach: number } {
  const d = sub(c, a);
  const dl = len(d) || 1e-6;
  const dist = clamp(dl, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
  const u = mul(d, 1 / dl);
  let v = sub(pole, mul(u, dot(pole, u)));
  if (len(v) < 1e-6) v = [0, 1, 0];
  v = norm(v);
  const ca = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  const sa = Math.sqrt(1 - ca * ca);
  const mid = add(a, add(mul(u, l1 * ca), mul(v, l1 * sa)));
  const end = add(a, mul(u, dist));
  return { mid, end, reach: dl / (l1 + l2) };
}

// ---------- keyed tracks ----------
/**
 * A periodic channel through keys, interpolated with a monotone cubic (Fritsch-Carlson): it never overshoots
 * its keys, two equal keys hold exactly, and velocity is continuous. `offset` is added per period (a position
 * that advances each cycle).
 */
export class Track {
  private t: number[] = [];
  private v: number[] = [];
  private m: number[] = [];
  constructor(keys: [number, number][], readonly period: number, readonly offset = 0) {
    const k = keys.slice().sort((a, b) => a[0] - b[0]);
    const n = k.length;
    const ext: [number, number][] = [];
    for (let i = Math.max(0, n - 3); i < n; i++) ext.push([k[i][0] - period, k[i][1] - offset]);
    for (const x of k) ext.push(x);
    for (let i = 0; i < Math.min(3, n); i++) ext.push([k[i][0] + period, k[i][1] + offset]);
    this.t = ext.map((e) => e[0]);
    this.v = ext.map((e) => e[1]);
    const N = ext.length;
    const d: number[] = [];
    for (let i = 0; i < N - 1; i++) d.push((this.v[i + 1] - this.v[i]) / (this.t[i + 1] - this.t[i]));
    const m: number[] = new Array(N).fill(0);
    m[0] = d[0];
    m[N - 1] = d[N - 2];
    for (let i = 1; i < N - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    for (let i = 0; i < N - 1; i++) {
      if (d[i] === 0) {
        m[i] = 0;
        m[i + 1] = 0;
        continue;
      }
      const a = m[i] / d[i];
      const b = m[i + 1] / d[i];
      const h = a * a + b * b;
      if (h > 9) {
        const tau = 3 / Math.sqrt(h);
        m[i] = tau * a * d[i];
        m[i + 1] = tau * b * d[i];
      }
    }
    this.m = m;
  }
  at(time: number): number {
    const P = this.period;
    const cyc = Math.floor(time / P);
    const x = time - cyc * P;
    const t = this.t;
    let i = 0;
    while (i < t.length - 2 && t[i + 1] <= x) i++;
    const h = t[i + 1] - t[i];
    const s = (x - t[i]) / h;
    const s2 = s * s;
    const s3 = s2 * s;
    const y = (2 * s3 - 3 * s2 + 1) * this.v[i] + (s3 - 2 * s2 + s) * h * this.m[i] + (-2 * s3 + 3 * s2) * this.v[i + 1] + (s3 - s2) * h * this.m[i + 1];
    return y + cyc * this.offset;
  }
}

// ---------- 2D paths ----------
/** A smooth closed (or open) path through points: Catmull-Rom as Béziers. `tension` 1 is standard. */
export function smoothPath(pts: P2[], closed = true, tension = 1, into?: Path2D): Path2D {
  const p = into ?? new Path2D();
  const n = pts.length;
  if (closed && n > 2) {
    // one winding for every closed outline, so parts added into one path fill as a union (nonzero)
    let a = 0;
    for (let i = 0; i < n; i++) {
      const q = pts[i];
      const r = pts[(i + 1) % n];
      a += q[0] * r[1] - r[0] * q[1];
    }
    if (a < 0) pts = pts.slice().reverse();
  }
  if (n < 3) {
    p.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < n; i++) p.lineTo(pts[i][0], pts[i][1]);
    if (closed) p.closePath();
    return p;
  }
  const g = (i: number): P2 => (closed ? pts[((i % n) + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  const T = tension / 6;
  p.moveTo(pts[0][0], pts[0][1]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = g(i - 1);
    const p1 = g(i);
    const p2 = g(i + 1);
    const p3 = g(i + 2);
    p.bezierCurveTo(p1[0] + (p2[0] - p0[0]) * T, p1[1] + (p2[1] - p0[1]) * T, p2[0] - (p3[0] - p1[0]) * T, p2[1] - (p3[1] - p1[1]) * T, p2[0], p2[1]);
  }
  if (closed) p.closePath();
  return p;
}
/** A closed outline round a chain of joints, half-widths to the left and right of each (in the 2D plane). */
export function tube(pts: P2[], left: number[], right: number[], capA = 0.5, capB = 0.5): P2[] {
  const L: P2[] = [];
  const R: P2[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0];
    let ty = b[1] - a[1];
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    L.push([pts[i][0] + ty * left[i], pts[i][1] - tx * left[i]]);
    R.push([pts[i][0] - ty * right[i], pts[i][1] + tx * right[i]]);
  }
  // rounded ends
  const d0 = norm2([pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]]);
  const d1 = norm2([pts[n - 1][0] - pts[n - 2][0], pts[n - 1][1] - pts[n - 2][1]]);
  const e0: P2 = [pts[0][0] + d0[0] * (left[0] + right[0]) * 0.5 * capA, pts[0][1] + d0[1] * (left[0] + right[0]) * 0.5 * capA];
  const e1: P2 = [pts[n - 1][0] + d1[0] * (left[n - 1] + right[n - 1]) * 0.5 * capB, pts[n - 1][1] + d1[1] * (left[n - 1] + right[n - 1]) * 0.5 * capB];
  return [e0, ...R, e1, ...L.reverse()];
}
export const norm2 = (a: P2): P2 => {
  const l = Math.hypot(a[0], a[1]) || 1;
  return [a[0] / l, a[1] / l];
};
export const lerp2 = (a: P2, b: P2, k: number): P2 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
/** Convex hull (monotone chain), counter-clockwise. */
export function hull(points: P2[]): P2[] {
  const p = points.slice().sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]));
  if (p.length < 3) return p;
  const cr = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: P2[] = [];
  for (const q of p) {
    while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  const up: P2[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop();
    up.push(q);
  }
  lo.pop();
  up.pop();
  return lo.concat(up);
}
/** Thin a closed polygon so no two neighbours are closer than `d` (keeps hull smoothing from kinking). */
export function thin(pts: P2[], d: number): P2[] {
  const out: P2[] = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) >= d) out.push(p);
  }
  if (out.length > 3) {
    const a = out[0];
    const b = out[out.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < d) out.pop();
  }
  return out;
}

// ---------- the painter ----------
// Each part: a fill keyed to the scene's late light, a gouache grain anchored to the part (it moves with the
// limb, so nothing crawls), one soft-edged shadow shape cut by the light from the upper right, a bounce of warm
// sand light along its underside, and a warm line that is full on the side away from the light and thin and
// broken on the lit side (the breaks are a texture anchored to the part, so they hold still and travel with it).
export interface Paper {
  /** soft-light grain, mid-grey = no change */
  grain: CanvasPattern;
  /** the line's colour with gaps in it */
  ink: CanvasPattern;
  /** drawing units per texel */
  scale: number;
  /** strength of the grain (0..1) */
  k: number;
}
export interface Style {
  /** line weight in drawing units: the outline's width outside the fill on the lit side */
  lw: number;
  ink: string;
  /** unit vector toward the light, in drawing units (y down) */
  L: P2;
  /** the one shadow tone, multiplied over the fill */
  shade: string;
  /** the far side of the body: a multiply over far limbs (or '' for none) */
  far: string;
  /** device px per drawing unit (canvas filters measure in the canvas's own pixels) */
  dev?: number;
  /** softness of the shadow's edge, as a fraction of each part's shade depth (0: a hard cel edge) */
  soft?: number;
  /** the warm light thrown up from the sand onto undersides (a colour for 'screen'), and how deep it reaches */
  bounce?: string;
  bounceW?: number;
  /** a rect (drawing units) holding the whole figure: it bounds the shadow fills */
  box?: [number, number, number, number];
  paper?: Paper | null;
  /** a scratch context the size of the one drawn into, for the soft shapes (without it they are hard cels) */
  scratch?: CanvasRenderingContext2D | null;
}
export type Fill = string | ((ctx: CanvasRenderingContext2D, path: Path2D) => void);
export interface Part {
  path: Path2D;
  fill: Fill;
  /** how far the light's edge is pushed in, in drawing units (0: no shadow) */
  shade?: number;
  /** outline weight multiplier (0: no line) */
  ink?: number;
  far?: boolean;
  /** a shadow tone for this part instead of the style's */
  shadeColor?: string;
  /** the part's own frame for its textures: x, y (drawing units) and angle (rad); the grain moves with it */
  anchor?: [number, number, number];
  /** bounce depth multiplier (0: none) */
  bounce?: number;
  /** grain strength multiplier (default 1) */
  grain?: number;
  /** drawn after the fills of the layer, unshaded (details: eyes, stripes on top) */
  after?: (ctx: CanvasRenderingContext2D) => void;
}

const paperCache = new WeakMap<object, Map<string, { grain: CanvasPattern; ink: CanvasPattern }>>();
/** Tileable value noise on a `cells` lattice over a `size` texture. */
function vnoise(size: number, cells: number, seed: number): Float32Array {
  const out = new Float32Array(size * size);
  const g = (i: number, j: number) => hash(((i % cells) + cells) % cells * 7.31 + (((j % cells) + cells) % cells) * 113.7 + seed * 31.9);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells;
      const fy = (y / size) * cells;
      const i = Math.floor(fx);
      const j = Math.floor(fy);
      const u = smooth(fx - i);
      const v = smooth(fy - j);
      out[y * size + x] = lerp(lerp(g(i, j), g(i + 1, j), u), lerp(g(i, j + 1), g(i + 1, j + 1), u), v);
    }
  return out;
}
/** The grain and the broken line's texture, made once per context (the noise is fixed: the same every load). */
export function paperFor(ctx: CanvasRenderingContext2D, ink: string): { grain: CanvasPattern; ink: CanvasPattern } | null {
  let m = paperCache.get(ctx);
  if (!m) paperCache.set(ctx, (m = new Map()));
  const hit = m.get(ink);
  if (hit) return hit;
  const make = (n: number): HTMLCanvasElement | OffscreenCanvas | null => {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(n, n);
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = c.height = n;
      return c;
    }
    return null;
  };
  const N = 128;
  const gc = make(N);
  const ic = make(N);
  if (!gc || !ic) return null;
  // gouache: broad pools of a little more and a little less paint, a finer tooth, nothing at texel scale
  const a = vnoise(N, 4, 1);
  const b = vnoise(N, 9, 2);
  const c = vnoise(N, 21, 3);
  const gx = gc.getContext('2d') as CanvasRenderingContext2D;
  const gd = gx.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    const v = 128 + 70 * (a[i] - 0.5) + 34 * (b[i] - 0.5) + 22 * (c[i] - 0.5);
    gd.data[i * 4] = gd.data[i * 4 + 1] = gd.data[i * 4 + 2] = clamp(Math.round(v), 0, 255);
    gd.data[i * 4 + 3] = 255;
  }
  gx.putImageData(gd, 0, 0);
  // the line: solid, with short dry gaps
  const d = vnoise(N, 12, 4);
  const e = vnoise(N, 5, 5);
  const m3 = /\d+(\.\d+)?/g;
  const rgb = (ink.match(m3) ?? ['74', '44', '30']).map(Number);
  const ix = ic.getContext('2d') as CanvasRenderingContext2D;
  const id = ix.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    const n = 0.7 * d[i] + 0.3 * e[i];
    id.data[i * 4] = rgb[0];
    id.data[i * 4 + 1] = rgb[1];
    id.data[i * 4 + 2] = rgb[2];
    id.data[i * 4 + 3] = Math.round(255 * (1 - smooth((n - 0.62) / 0.12) * 0.6));
  }
  ix.putImageData(id, 0, 0);
  const grain = ctx.createPattern(gc as CanvasImageSource, 'repeat');
  const inkP = ctx.createPattern(ic as CanvasImageSource, 'repeat');
  if (!grain || !inkP) return null;
  const out = { grain, ink: inkP };
  m.set(ink, out);
  return out;
}
const anchorM = (a: [number, number, number] | undefined, scale: number) => {
  const m = new DOMMatrix();
  if (a) m.translateSelf(a[0], a[1]).rotateSelf((a[2] * 180) / Math.PI);
  return m.scaleSelf(scale, scale);
};

const BIG = 1e5;
export function drawLayer(ctx: CanvasRenderingContext2D, parts: Part[], st: Style) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const paper = st.paper;
  // lines under: the full line pushed away from the light (it shows on the shadow side and tapers out round
  // toward the light, a crescent), then a thin broken line all round
  for (const p of parts) {
    const k = p.ink ?? 1;
    if (k <= 0) continue;
    ctx.save();
    ctx.strokeStyle = st.ink;
    ctx.translate(-st.L[0] * st.lw * 0.95 * k, -st.L[1] * st.lw * 0.95 * k);
    ctx.lineWidth = st.lw * 1.45 * k;
    ctx.stroke(p.path);
    ctx.restore();
    if (paper) {
      paper.ink.setTransform(anchorM(p.anchor, paper.scale * 1.6));
      ctx.strokeStyle = paper.ink;
    } else ctx.strokeStyle = st.ink;
    ctx.lineWidth = st.lw * 1.75 * k;
    ctx.stroke(p.path);
  }
  const dev = st.dev ?? 1;
  for (const p of parts) {
    const paint = () => {
      if (typeof p.fill === 'string') {
        ctx.fillStyle = p.fill;
        ctx.fill(p.path);
      } else p.fill(ctx, p.path);
    };
    paint();
    ctx.save();
    ctx.clip(p.path);
    if (paper && paper.k * (p.grain ?? 1) > 0) {
      paper.grain.setTransform(anchorM(p.anchor, paper.scale));
      ctx.globalCompositeOperation = 'soft-light';
      ctx.globalAlpha = paper.k * (p.grain ?? 1);
      ctx.fillStyle = paper.grain;
      ctx.fill(p.path);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    if (p.shade) {
      // one shadow shape: the part less itself moved toward the light, its edge softened
      const dx = st.L[0] * p.shade;
      const dy = st.L[1] * p.shade;
      softShape(ctx, st, p, p.shadeColor ?? st.shade, 'multiply', [moved(p.path, dx, dy), moved(p.path, 2 * dx, 2 * dy)], (st.soft ?? 0) * p.shade * dev, paint);
    }
    const bw = (st.bounceW ?? 0) * (p.bounce ?? 0);
    if (st.bounce && bw > 0 && st.scratch) {
      // warm light thrown up from the sand along the underside
      softShape(ctx, st, p, st.bounce, 'screen', [moved(p.path, 0, -bw), moved(p.path, 0, -2 * bw)], 0.5 * bw * dev, paint);
    }
    ctx.save();
    ctx.clip(p.path);
    if (p.far && st.far) {
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = st.far;
      ctx.fill(p.path);
    }
    ctx.restore();
    p.after?.(ctx);
  }
}
/**
 * Lay `color` (with `op`) over the part of `p` outside the `holes`, the edge softened by `blurPx` (device px).
 * Done in a scratch layer (the part filled, the holes cut out blurred), so a part made of many overlapping
 * pieces shades as one. Without a scratch layer: a hard edge, by painting the lit fill back over the shade.
 */
function softShape(ctx: CanvasRenderingContext2D, st: Style, p: Part, color: string, op: GlobalCompositeOperation, holes: Path2D[], blurPx: number, repaint: () => void) {
  const sc = st.scratch;
  if (!sc) {
    if (op !== 'multiply') return;
    ctx.save();
    ctx.clip(p.path);
    ctx.globalCompositeOperation = op;
    ctx.fillStyle = color;
    ctx.fill(p.path);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clip(holes[0]);
    repaint();
    ctx.restore();
    return;
  }
  const m = ctx.getTransform();
  const W = sc.canvas.width;
  const H = sc.canvas.height;
  sc.setTransform(1, 0, 0, 1, 0, 0);
  sc.globalCompositeOperation = 'source-over';
  sc.clearRect(0, 0, W, H);
  sc.setTransform(m);
  sc.fillStyle = color;
  sc.fill(p.path);
  sc.globalCompositeOperation = 'destination-out';
  if (blurPx > 0.6) sc.filter = `blur(${blurPx.toFixed(2)}px)`;
  sc.fillStyle = '#000';
  for (const h of holes) sc.fill(h);
  sc.filter = 'none';
  sc.globalCompositeOperation = 'source-over';
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = op;
  ctx.drawImage(sc.canvas as CanvasImageSource, 0, 0);
  ctx.restore();
}
/** The shadow tone over the part of `path` not covered by `path` moved (dx, dy) toward the light. */
export function shadeCut(ctx: CanvasRenderingContext2D, path: Path2D, dx: number, dy: number, color: string) {
  ctx.save();
  ctx.clip(path);
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = color;
  const q = new Path2D();
  q.rect(-BIG, -BIG, 2 * BIG, 2 * BIG);
  q.addPath(path, new DOMMatrix([1, 0, 0, 1, dx, dy]));
  ctx.fill(q, 'evenodd');
  ctx.restore();
}
/** A shadow cast by `caster` (moved dx, dy away from the light) onto `receiver`, its edge softened by `blurPx`. */
export function castOn(ctx: CanvasRenderingContext2D, caster: Path2D, receiver: Path2D, dx: number, dy: number, color: string, blurPx = 0) {
  ctx.save();
  ctx.clip(receiver);
  ctx.globalCompositeOperation = 'multiply';
  if (blurPx > 0.6) ctx.filter = `blur(${blurPx.toFixed(2)}px)`;
  ctx.fillStyle = color;
  ctx.fill(moved(caster, dx, dy));
  ctx.restore();
}
export function moved(p: Path2D, dx: number, dy: number): Path2D {
  const q = new Path2D();
  q.addPath(p, new DOMMatrix([1, 0, 0, 1, dx, dy]));
  return q;
}
/** An open stroke that tapers at both ends (a brush line) through points, half-width w. */
export function strokeLine(ctx: CanvasRenderingContext2D, pts: P2[], w: number, tin = 0.3, tout = 0.3) {
  const n = 18;
  const q: P2[] = [];
  // sample the Catmull-Rom curve
  const m = pts.length;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * (m - 1);
    const k = Math.min(m - 2, Math.floor(t));
    const s = t - k;
    const p0 = pts[Math.max(0, k - 1)];
    const p1 = pts[k];
    const p2 = pts[k + 1];
    const p3 = pts[Math.min(m - 1, k + 2)];
    const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * s + (2 * a - 5 * b + 4 * c - d) * s * s + (-a + 3 * b - 3 * c + d) * s * s * s);
    q.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
  }
  const L: P2[] = [];
  const R: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const a = q[Math.max(0, i - 1)];
    const b = q[Math.min(n, i + 1)];
    const t = norm2([b[0] - a[0], b[1] - a[1]]);
    const u = i / n;
    const ww = w * Math.min(1, tin > 0 ? 0.25 + (0.75 * u) / tin : 1, tout > 0 ? 0.25 + (0.75 * (1 - u)) / tout : 1);
    L.push([q[i][0] + t[1] * ww, q[i][1] - t[0] * ww]);
    R.push([q[i][0] - t[1] * ww, q[i][1] + t[0] * ww]);
  }
  ctx.beginPath();
  ctx.moveTo(L[0][0], L[0][1]);
  for (let i = 1; i <= n; i++) ctx.lineTo(L[i][0], L[i][1]);
  for (let i = n; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
  ctx.closePath();
  ctx.fill();
}
