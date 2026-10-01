// The ink hand for the mountains section's drawn things (the shoes): copied from the Abisko room's sled team
// (abisko/_team/ink.ts, October 1, 2026; rooms do not import across each other). A brush line whose weight swells
// and tapers along its length and leans heavier on the shadow side, washes as soft gradients inside a contour, and a
// paper tooth that knocks small holes out of the ink. Everything is seeded: the same stroke on every frame.

export type Pt = [number, number];
export const TAU = Math.PI * 2;
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const lerpPt = (a: Pt, b: Pt, k: number): Pt => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

/** Seeded hash, 0..1. */
export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
/** Smooth value noise in one dimension, −1..1. */
export function noise(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return (hash(i) * (1 - u) + hash(i + 1) * u) * 2 - 1;
}

/** An RGBA colour, mixed towards paper by `k` (depth: the far dog of a pair is paler). */
export type RGBA = [number, number, number, number];
export function css(c: RGBA, toward?: RGBA, k = 0, alpha = 1): string {
  let [r, g, b, a] = c;
  if (toward && k > 0) {
    r = lerp(r, toward[0], k);
    g = lerp(g, toward[1], k);
    b = lerp(b, toward[2], k);
  }
  return `rgba(${r | 0},${g | 0},${b | 0},${(a * alpha).toFixed(3)})`;
}
export function parseColor(s: string, fallback: RGBA): RGBA {
  const m = s.match(/^#([0-9a-f]{6})$/i);
  if (m) {
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const r = s.match(/rgba?\(([^)]+)\)/);
  if (r) {
    const p = r[1].split(',').map((x) => Number(x.trim()));
    return [p[0], p[1], p[2], p[3] ?? 1];
  }
  return fallback;
}

/** Points along a Catmull-Rom curve through `pts`, about `step` apart. */
export function spline(pts: Pt[], closed: boolean, step: number): Pt[] {
  const n = pts.length;
  if (n < 3) return pts.slice();
  const at = (i: number): Pt => (closed ? pts[((i % n) + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  const out: Pt[] = [];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const m = Math.max(1, Math.ceil(len / step));
    for (let j = 0; j < m; j++) {
      const t = j / m;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}

/** A smooth closed path through points (for fills and clips). */
export function smoothPath(pts: Pt[], closed = true): Path2D {
  const p = new Path2D();
  const n = pts.length;
  if (n < 3) {
    p.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < n; i++) p.lineTo(pts[i][0], pts[i][1]);
    if (closed) p.closePath();
    return p;
  }
  const at = (i: number): Pt => (closed ? pts[((i % n) + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  const T = 1 / 6;
  p.moveTo(pts[0][0], pts[0][1]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    p.bezierCurveTo(p1[0] + (p2[0] - p0[0]) * T, p1[1] + (p2[1] - p0[1]) * T, p2[0] - (p3[0] - p1[0]) * T, p2[1] - (p3[1] - p1[1]) * T, p2[0], p2[1]);
  }
  if (closed) p.closePath();
  return p;
}

/**
 * A brush stroke: a filled ribbon along a curve through `pts`, its half-width at each point given by
 * `width(t, nx, ny, s)` (t 0..1 along, the unit normal, arc length) times a seeded tremor. Tapered in
 * and out unless the stroke is closed.
 */
export function brush(
  ctx: CanvasRenderingContext2D,
  pts: Pt[],
  width: number | ((t: number, nx: number, ny: number, s: number) => number),
  o: { seed?: number; closed?: boolean; step?: number; tin?: number; tout?: number; tremor?: number } = {},
) {
  const q = spline(pts, !!o.closed, o.step ?? 0.035);
  const n = q.length;
  if (n < 2) return;
  const seed = o.seed ?? 1;
  const tin = o.tin ?? 0.18;
  const tout = o.tout ?? 0.28;
  const trem = o.tremor ?? 0.3;
  let total = 0;
  const S = [0];
  for (let i = 1; i < n; i++) {
    total += Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]);
    S.push(total);
  }
  if (total <= 0) return;
  const L: Pt[] = [];
  const R: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = q[o.closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const b = q[o.closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0];
    let ty = b[1] - a[1];
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    const nx = ty;
    const ny = -tx;
    const t = S[i] / total;
    let w = typeof width === 'number' ? width : width(t, nx, ny, S[i]);
    if (!o.closed) w *= smooth(t / tin) * smooth((1 - t) / tout);
    w *= 1 + trem * noise(seed * 13.7 + S[i] * 9.3);
    w = Math.max(0, w);
    L.push([q[i][0] + nx * w, q[i][1] + ny * w]);
    R.push([q[i][0] - nx * w, q[i][1] - ny * w]);
  }
  ctx.beginPath();
  ctx.moveTo(L[0][0], L[0][1]);
  for (let i = 1; i < n; i++) ctx.lineTo(L[i][0], L[i][1]);
  if (o.closed) {
    // the band between the outer and inner loops
    ctx.closePath();
    ctx.moveTo(R[0][0], R[0][1]);
    for (let i = 1; i < n; i++) ctx.lineTo(R[i][0], R[i][1]);
    ctx.closePath();
    ctx.fill('evenodd');
    return;
  }
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
  ctx.closePath();
  ctx.fill();
}

/**
 * A contour around a closed outline: heavier where the edge faces down (the shadow side), lighter and
 * now and then lost where it faces the sky. `w` is the line's weight in drawing units.
 */
export function contour(ctx: CanvasRenderingContext2D, pts: Pt[], w: number, seed: number, o: { top?: number; bottom?: number; breaks?: number } = {}) {
  const top = o.top ?? 0.45;
  const bottom = o.bottom ?? 1.5;
  const breaks = o.breaks ?? 0.5;
  brush(
    ctx,
    pts,
    (_t, _nx, ny, s) => {
      // ny < 0: the outward normal points up (the canvas's y runs down)
      const light = ny < 0 ? lerp(1, top, -ny) : lerp(1, bottom, ny);
      const gap = breaks > 0 ? smooth((noise(seed * 3.1 + s * 3.2) + 0.55 - breaks * (ny < 0 ? -ny : 0) * 1.4) * 3) : 1;
      return w * light * (0.25 + 0.75 * gap);
    },
    { seed, closed: true, tremor: 0.35, step: 0.03 },
  );
}

/** A tapered limb along joints: half-widths to the front and back of each joint. Returns the outline. */
export function limbOutline(pts: Pt[], front: number[], back: number[]): Pt[] {
  const left: Pt[] = [];
  const right: Pt[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0];
    let ty = b[1] - a[1];
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    left.push([pts[i][0] - ty * front[i], pts[i][1] + tx * front[i]]);
    right.push([pts[i][0] + ty * back[i], pts[i][1] - tx * back[i]]);
  }
  // round the ends a little
  const e0: Pt = [pts[0][0] - (pts[1][0] - pts[0][0]) * 0.15, pts[0][1] - (pts[1][1] - pts[0][1]) * 0.15];
  return [e0, ...left, ...right.reverse()];
}

/** Two-bone IK: the middle joint between `a` and `c`, lengths l1 and l2; `side` ±1 chooses the bend. */
export function ik(a: Pt, c: Pt, l1: number, l2: number, side: number): Pt {
  const dx = c[0] - a[0];
  const dy = c[1] - a[1];
  const d = Math.min(l1 + l2 - 1e-4, Math.max(Math.abs(l1 - l2) + 1e-4, Math.hypot(dx, dy)));
  const ang = Math.atan2(dy, dx);
  const k = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  const t = ang + side * k;
  return [a[0] + Math.cos(t) * l1, a[1] + Math.sin(t) * l1];
}

/** Fur: short tapered flicks out from points along an edge. */
export function flicks(ctx: CanvasRenderingContext2D, base: Pt[], dir: Pt[], len: number, w: number, seed: number) {
  for (let i = 0; i < base.length; i++) {
    const b = base[i];
    const d = dir[i];
    const l = len * (0.6 + 0.6 * hash(seed + i * 7.7));
    const bend = (hash(seed + i * 3.3) - 0.5) * 0.4;
    const tip: Pt = [b[0] + d[0] * l, b[1] + d[1] * l];
    const mid: Pt = [b[0] + d[0] * l * 0.5 - d[1] * l * bend, b[1] + d[1] * l * 0.5 + d[0] * l * bend];
    brush(ctx, [b, mid, tip], w, { seed: seed + i, tin: 0.05, tout: 0.9, tremor: 0.1, step: 0.02 });
  }
}

/** A tile of paper tooth: specks and short drag marks, knocked out of the ink at low strength. */
export function grainTile(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 192;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  for (let i = 0; i < 1400; i++) {
    const x = hash(i * 1.37) * 192;
    const y = hash(i * 2.71 + 9) * 192;
    const r = 0.35 + hash(i * 5.3) * 0.9;
    g.globalAlpha = 0.2 + hash(i * 7.9) * 0.6;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }
  // drag marks: the brush skipping along the way it moved
  for (let i = 0; i < 160; i++) {
    const x = hash(i * 3.17 + 2) * 192;
    const y = hash(i * 4.41 + 5) * 192;
    const l = 3 + hash(i * 6.1) * 9;
    g.globalAlpha = 0.25 + hash(i * 8.3) * 0.45;
    g.fillRect(x, y, l, 0.6 + hash(i) * 0.5);
  }
  return c;
}

/** A soft round sprite for puffs of snow and shadows. */
export function softDot(rgb: [number, number, number]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},1)`);
  gr.addColorStop(0.45, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.55)`);
  gr.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return c;
}
