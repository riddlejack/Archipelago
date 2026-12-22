// The street part of the Holy Cities room: what its four grounds share. Every ground is drawn looking down, in one
// unit space that the window's width is fitted to (2000 units across Jack's window; y runs down the page from the
// top of the street's sheet), so a thing drawn at (x, y) is at the same place on the page on every visit and scrolls
// with it. Nothing here keeps state. Sources and what is estimated: _street.ts's header.

export type RGB = [number, number, number];
export type Pt = [number, number];
export type Ctx = CanvasRenderingContext2D;

/** Where the grounds meet, and the window, all in units: the quay's edge (paving to water), the bank (water to
 *  grass), the path's border (grass to gravel), the sheet's foot; the window's width and height. */
export interface Edges { quay: number; bank: number; path: number; end: number; UW: number; UH: number }

/** Units to a metre, for every length that comes from the sun's height (an estimate of the eye's distance). */
export const M = 300;
/** The rail's column and a margin, in units: what must stay pale (or dark) enough for its inks lies left of this. */
export const RAIL = 390;

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const css = (c: RGB, a = 1) => (a >= 1 ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a.toFixed(3)})`);
export const tone = (c: RGB, k: number): RGB => [clamp(c[0] * k, 0, 255), clamp(c[1] * k, 0, 255), clamp(c[2] * k, 0, 255)];
export const rad = (d: number) => (d * Math.PI) / 180;

/** A hash of two or three whole numbers, 0 to 1: the same picture on every visit, and no two stones alike. */
export function hash(a: number, b = 0, c = 0): number {
  let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b) ^ Math.imul(c | 0, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
/** A small seeded generator (mulberry32). */
export function rng(seed: number): () => number {
  let a = (Math.imul(seed | 0, 0x9e3779b1) + 0x7f4a7c15) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Smooth value noise, 0 to 1. */
export function noise(x: number, y: number, seed = 0): number {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a + (a - b + d - c) * ux) * uy;
}

/** How far, and which way, the shadow of a thing `h` metres up lies from the point under it, in units: north is up
 *  the page, so with the sun in the south the shadow lies up the page, and to the left of it when the sun is east. */
export function shadowOffset(h: number, az: number, alt: number): Pt {
  const L = (h * M) / Math.tan(rad(Math.max(alt, 6)));
  return [-Math.sin(rad(az)) * L, Math.cos(rad(az)) * L];
}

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
/** A closed soft-cornered shape through points (quadratic through the midpoints). */
export function blob(ctx: Ctx, pts: readonly Pt[]): void {
  const n = pts.length;
  const mid = (i: number): Pt => [(pts[i % n][0] + pts[(i + 1) % n][0]) / 2, (pts[i % n][1] + pts[(i + 1) % n][1]) / 2];
  const m0 = mid(n - 1);
  ctx.moveTo(m0[0], m0[1]);
  for (let i = 0; i < n; i++) { const m = mid(i); ctx.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]); }
  ctx.closePath();
}
/** A straight drawn line of one weight. */
export function line(ctx: Ctx, a: Pt, b: Pt, w: number, color: string): void {
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.lineWidth = w;
  ctx.strokeStyle = color;
  ctx.stroke();
}
