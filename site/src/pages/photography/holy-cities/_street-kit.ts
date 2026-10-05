// The street part of the Holy Cities room: what its four scenes share. Every scene is drawn in one picture space of
// 2000 by 1200 units (Jack's window), which the window is fitted to; a Layer is a piece of a scene painted once, at the
// screen's own pixels, and moved as a whole afterwards. Sources and what is estimated: _street.ts's header.

export type RGB = [number, number, number];
export type Pt = [number, number];

/** The picture space every scene is drawn in. */
export const DW = 2000;
export const DH = 1200;

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const css = (c: RGB, a = 1) => (a >= 1 ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a.toFixed(3)})`);
export const tone = (c: RGB, k: number): RGB => [clamp(c[0] * k, 0, 255), clamp(c[1] * k, 0, 255), clamp(c[2] * k, 0, 255)];
const lin = (v: number) => (v <= 10.3 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
export const luminance = (c: RGB) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);

/** A small seeded generator (mulberry32): the same picture on every visit. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hash = (a: number, b = 0) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
export const pick = <T,>(r: () => number, list: readonly T[]): T => list[Math.floor(r() * list.length) % list.length];

export type Ctx = CanvasRenderingContext2D;

/** A painted piece of a scene: its canvas and the rectangle of the picture space it covers. */
export interface Layer { c: HTMLCanvasElement; x: number; y: number; w: number; h: number }
/** Makes a layer for a rectangle of the picture space and hands back a context that draws in picture units. */
export type MakeLayer = (x: number, y: number, w: number, h: number) => { layer: Layer; ctx: Ctx };

export function layerMaker(px: number, sx: number, sy: number): MakeLayer {
  return (x, y, w, h) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * sx * px));
    c.height = Math.max(1, Math.round(h * sy * px));
    const ctx = c.getContext('2d')!;
    ctx.setTransform(c.width / w, 0, 0, c.height / h, (-x * c.width) / w, (-y * c.height) / h);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    return { layer: { c, x, y, w, h }, ctx };
  };
}
export const drawLayer = (ctx: Ctx, l: Layer, ox = 0, oy = 0) => ctx.drawImage(l.c, l.x + ox, l.y + oy, l.w, l.h);
export const freeLayer = (l: Layer | null) => { if (l) { l.c.width = 0; l.c.height = 0; } };

export function poly(ctx: Ctx, pts: readonly Pt[], close = true): void {
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  if (close) ctx.closePath();
}
export function fillPoly(ctx: Ctx, pts: readonly Pt[], fill: string): void {
  ctx.beginPath();
  poly(ctx, pts);
  ctx.fillStyle = fill;
  ctx.fill();
}
/** A drawn line: a stroke whose weight swells toward its middle and thins to its ends, as a pen's does. */
export function pen(ctx: Ctx, pts: readonly Pt[], w: number, color: string, taper = 0.35): void {
  if (pts.length < 2) return;
  const n = pts.length;
  const left: Pt[] = [], right: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    const u = n > 1 ? i / (n - 1) : 0;
    const k = (taper + (1 - taper) * Math.sin(Math.PI * clamp(u * 0.9 + 0.05))) * w * 0.5;
    left.push([pts[i][0] - dy * k, pts[i][1] + dx * k]);
    right.push([pts[i][0] + dy * k, pts[i][1] - dx * k]);
  }
  ctx.beginPath();
  poly(ctx, [...left, ...right.reverse()]);
  ctx.fillStyle = color;
  ctx.fill();
}
/** A straight drawn line between two points, of one weight. */
export function line(ctx: Ctx, a: Pt, b: Pt, w: number, color: string): void {
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.lineWidth = w;
  ctx.strokeStyle = color;
  ctx.stroke();
}
/** Points along a line between two points, each nudged a little off it: a hand's line, not a ruler's. */
export function wobble(a: Pt, b: Pt, n: number, amp: number, r: () => number): Pt[] {
  const out: Pt[] = [];
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
  for (let i = 0; i <= n; i++) {
    const u = i / n, k = i === 0 || i === n ? 0 : (r() - 0.5) * 2 * amp;
    out.push([a[0] + dx * u - (dy / d) * k, a[1] + dy * u + (dx / d) * k]);
  }
  return out;
}
/** A point between four corners (a, b along the top; d, c along the foot), u across and v down. */
export const quadPt = (q: readonly [Pt, Pt, Pt, Pt], u: number, v: number): Pt => {
  const tx = lerp(q[0][0], q[1][0], u), ty = lerp(q[0][1], q[1][1], u);
  const bx = lerp(q[3][0], q[2][0], u), by = lerp(q[3][1], q[2][1], u);
  return [lerp(tx, bx, v), lerp(ty, by, v)];
};
