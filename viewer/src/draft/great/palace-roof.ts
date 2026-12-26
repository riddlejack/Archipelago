// ROOFS OVER ANY OUTLINE, courts and all, for palaces and the great public houses: every slope is what an edge sweeps as the outline shrinks (../houses-skeleton.ts), so valleys and hips fall where a
// carpenter would have them. A mansard is that shrinking stopped on its way: steep to the curb, then low.
import { skeleton, type Skeleton } from '../houses-skeleton';
import { area, tidy } from './shape';
import { curve } from './orders';
import type { Look, P2, P3, Work } from './work';

export const flatten = (r: readonly P2[]): number[] => r.flatMap((p) => [p[0], p[1]]);
/** An outline moved out by so much (in, if below nought); courts, running the other way, grow narrower by the same call. */
export function swell(r: readonly P2[], d: number): P2[] {
  const n = r.length; return r.map((p, i): P2 => { const a = r[(i + n - 1) % n], b = r[(i + 1) % n], l0 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, l1 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1, x0 = (p[0] - a[0]) / l0, z0 = (p[1] - a[1]) / l0, x1 = (b[0] - p[0]) / l1, z1 = (b[1] - p[1]) / l1, k = d / Math.max(0.3, 1 + x0 * x1 + z0 * z1); return [p[0] - (z0 + z1) * k, p[1] + (x0 + x1) * k]; });
}
/** Lays the slopes that `sk` found, `rise(depth)` high over y, and gives the height of the highest node. */
function slopes(w: Work, sk: Skeleton, y: number, rise: (d: number) => number, l: Look): number {
  const N = sk.nodes, at = (k: number): P3 => [N[k * 3], y + rise(N[k * 3 + 2]), N[k * 3 + 1]]; let top = y; w.use(l);
  const after: number[] = []; {
    let o = 0; for (const n of sizesOf(sk)) { for (let i = 0; i < n; i++) after.push(o + ((i + 1) % n)); o += n; } }
  for (let e = 0; e < sk.faces.length; e++) { const q = [e, after[e], ...sk.faces[e]].map(at); for (const p of q) top = Math.max(top, p[1]); const o = w.S.n, a = q[0], b = q[1], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; w.cap(q); for (let i = o; i < w.S.n; i++) w.A.a[i] = ((w.P.a[i * 3] - a[0]) * (b[0] - a[0]) + (w.P.a[i * 3 + 2] - a[2]) * (b[2] - a[2])) / L + 1000; }
  return top;
}
const SIZES = new WeakMap<Skeleton, number[]>();
const sizesOf = (sk: Skeleton): number[] => SIZES.get(sk) ?? [sk.faces.length];
/** The skeleton of these outlines, or of simpler ones where its sums fail. */
function drawn(rings: readonly (readonly P2[])[], stop = Infinity): Skeleton | null {
  for (const tol of [0.02, 0.25, 0.6, 1.2]) { const q = rings.map((r) => tidy(r, tol)).filter((r) => r.length > 2); for (const j of [0, 0.013, 0.031]) { const sk = skeleton(q.map((r, i) => flatten(r.map((p, k): P2 => [p[0] + j * Math.sin(k * 7 + i), p[1] + j * Math.cos(k * 5 + i)]))), stop); if (sk) { SIZES.set(sk, q.map((r) => r.length)); return sk; } } }
  return null;
}

export interface Topped { top: number; /** the curb of a mansard, or what else is left flat, as outlines */ curb: P2[][]; /** how high the roof is so far in from a wall */ at: (d: number) => number }
export const lengthOf = (r: readonly P2[]): number => r.reduce((o, p, i) => { const q = r[(i + 1) % r.length]; return o + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0);
/** Hipped slopes with `pitch` (rise over run), over the walls by `eave`; cut off flat at `cap` metres if given. */
export function hipped(w: Work, rings: readonly (readonly P2[])[], y: number, pitch: number, l: Look, o: { eave?: number; under?: Look; cap?: number; edge?: number; flat?: Look } = {}): Topped {
  const e = o.eave ?? 0, R = e ? rings.map((r) => swell(r, e)) : rings, y0 = y, stop = o.cap ? o.cap / pitch : Infinity, sk = drawn(R, stop), t = o.edge ?? (e ? 0.12 : 0);
  if (!sk) { flat(w, R, y, o.flat ?? l); return { top: y, curb: rings.map((r) => [...r]), at: () => 0 }; }
  if (t) { w.use(o.under ?? l); for (const r of R) w.course(r, y0, [[-e - 0.05, 0], [0, 0], [0, t], [-0.1, t]]); }
  const top = slopes(w, sk, y0 + t, (d) => d * pitch, l), curb = sk.left.map((r) => r.map((k): P2 => [sk.nodes[k * 3], sk.nodes[k * 3 + 1]]));
  if (curb.length) flat(w, curb, y0 + t + stop * pitch, o.flat ?? l);
  if (w.fine > 0 && l.of === 12) ridges(w, sk, y0 + t, pitch, l);
  return { top, curb, at: (d) => t + Math.min(stop, Math.max(0, d + e)) * pitch };
}
/** Round tiles or lead rolls along hips and ridges. */
function ridges(w: Work, sk: Skeleton, y: number, pitch: number, l: Look): void {
  const N = sk.nodes, seen = new Set<string>(), sz = sizesOf(sk); let o = 0; const after: number[] = []; for (const n of sz) { for (let i = 0; i < n; i++) after.push(o + ((i + 1) % n)); o += n; } w.use(l); let k = 0;
  sk.faces.forEach((f, e) => { const q = [after[e], ...f, e]; for (let i = 0; i + 1 < q.length; i++) { const a = Math.min(q[i], q[i + 1]), b = Math.max(q[i], q[i + 1]), key = a + ',' + b; if (seen.has(key) || k > 160) continue; seen.add(key); k++; const p = (n: number): P3 => [N[n * 3], y + N[n * 3 + 2] * pitch + 0.03, N[n * 3 + 1]], A = p(a), B = p(b); if (Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) > 0.4) w.tube([A, B], 0.13, 5); } });
}
export function flat(w: Work, rings: readonly (readonly P2[])[], y: number, l: Look): void {
  w.use(l); const outer = rings.filter((r) => area(r) < 0), holes = rings.filter((r) => area(r) > 0); for (const r of outer) w.lid([r, ...holes.filter((h) => insideOf(r, h[0]))], y);
}
const insideOf = (r: readonly P2[], p: P2): boolean => { let on = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > p[1] !== r[j][1] > p[1] && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) on = !on; return on; };
/** Steep to the curb, `h` high and `run` deep, then `pitch` low; `round` the lower slope swells like a bell. */
export function mansard(w: Work, rings: readonly (readonly P2[])[], y: number, h: number, run: number, pitch: number, l: Look, o: { top?: Look; trim: Look; }): Topped {
  const sk = drawn(rings, run); if (!sk) return hipped(w, rings, y, 0.6, l);
  slopes(w, sk, y, (d) => (h * d) / run, l); const curb = sk.left.map((r) => r.map((k): P2 => [sk.nodes[k * 3], sk.nodes[k * 3 + 1]])).filter((r) => r.length > 2); let top = y + h;
  if (curb.length) { w.use(o.trim); for (const r of curb) w.course(r, y + h - 0.12, w.fine ? [[0, 0], [0.09, 0.02], ...curve([0.09, 0.06], [0.16, 0.2], 'out', 2), [0.12, 0.26], [-0.1, 0.27]] : [[0, 0], [0.14, 0.05], [0.14, 0.25], [-0.1, 0.27]]);
    const up = drawn(curb); if (up) top = slopes(w, up, y + h + 0.12, (d) => d * pitch, o.top ?? l); else flat(w, curb, y + h + 0.12, o.top ?? l); }
  return { top, curb, at: (d) => (d < run ? (h * Math.max(0, d)) / run : h + 0.12 + (d - run) * pitch) };
}
