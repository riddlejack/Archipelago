// THE ORDERS, and everything a classical front is put together with. All in metres. Everything small is a stamp: made once about its own foot (u 0 its middle, y 0 its foot, o 0 the wall or its axis) and set down with
// `w.put(stamp, face, u, y, o)`. Looks are always handed over, never what happens to be in use. `once` keeps what was made, so asking for the same column twice costs nothing.
//   column(w, order, h, stone, {d, flutes, half, pedestal, lod})      a whole column h tall, base and capital in it; its axis at u 0, o 0. `half`: only what stands out of a wall. `lod` 0..2 less or more carving (else w.fine)
//   pilaster(w, order, h, stone, {d, deep, flutes, lod})              a flat one, its back at o 0
//   sizes(order, h, d?)                                               its measures: d below, top radius, heights of base and capital, reach of the abacus; entablature(…)'s usual height is `sizes().beam`
//   entablature(w, line, y, H, order, stone, {closed, out, soffit, plain, step, lod}) round an outline or along some walls (x z, left to right from outside); `out` how far its architrave stands off that line; gives {top, out}
//   crown(w, line, y, h, stone, {closed, kind, out, step})            only a cornice, for walls without an order: 'plain', 'dentil', 'bracket' (a palazzo's great consoles). band(…) a string course
//   pediment(w, F, u0, u1, y, stone, {rise, kind, out, field, relief}) over a level cornice at y: 'triangle', 'segment', 'broken', 'swan'; `out` how far the cornice reaches out from F
//   opening(w, {…Win}, dress)                                         a window or door of any rank with its reveal, frame, glass, surround. pierce(…) cuts a wall for many of them and sets them in
//   rustic, quoins, ashlar bands; balustrade; arcade; dormer; chimney; console; plate
// Proportions: Tuscan 7 diameters high, Doric 8, Greek Doric 5.6 without a base, Ionic 9, Corinthian and Composite 10; an entablature a fifth to a quarter of the column; a pediment's rise 0.22 of its width.
import { carving } from './carving';
import { gapLine } from './domes';
import { clamp, Face, look, METAL, mix, PANE, shade, STONE, TAU, WOOD, type Look, type P2, type P3, type Stamp, type Work } from './work';

export type Order = 'tuscan' | 'doric' | 'greek' | 'ionic' | 'corinthian' | 'composite';
/** the frame of a stamp: u is x, y is y, o is z */
export const HERE = new Face(0, 0, 1, 0);
const kept = new WeakMap<Work, Map<string, Stamp>>(), tag = (l: Look): string => `${l.of}${l.c.map((v) => v.toFixed(3))}${l.size}`;
/** What `key` names, made the first time it is asked for. */
export function once(w: Work, key: string, make: (w: Work) => void): Stamp { let m = kept.get(w); if (!m) kept.set(w, (m = new Map())); let s = m.get(key); if (!s) m.set(key, (s = w.stamp(make))); return s; }

// ---- mouldings -------------------------------------------------------------------------------------------------------------------------------------------------------------------
/** A curve of a section from below [out, up] to above: `in` hollow, `out` round, `s` a sima (round below, hollow above), `z` the same turned over. */
export function curve(a: P2, b: P2, kind: 'in' | 'out' | 's' | 'z', n = 4): P2[] {
  return Array.from({ length: n + 1 }, (_, i): P2 => { const t = i / n, q = (t * Math.PI) / 2, m = t * t * (3 - 2 * t), [p, r] = kind === 'in' ? [1 - Math.cos(q), Math.sin(q)] : kind === 'out' ? [Math.sin(q), 1 - Math.cos(q)] : kind === 's' ? [t, m] : [m, t]; return [mix(a[0], b[0], p), mix(a[1], b[1], r)]; });
}
const steps = (w: Work): number => (w.fine > 1 ? 4 : w.fine ? 2 : 1);
/** A moulding that runs level or slanting along a wall: `line` (u, y) from left to right, its section [out, up] lifted along it, its ends upright. */
export function rake(w: Work, F: Face, line: readonly P2[], section: readonly P2[], ends = true): void {
  const p = (i: number, q: P2): P3 => F.at(line[i][0], line[i][1] + q[1], q[0]);
  for (let i = 0; i + 1 < line.length; i++) for (let s = 0; s + 1 < section.length; s++) w.flat([p(i, section[s]), p(i + 1, section[s]), p(i + 1, section[s + 1]), p(i, section[s + 1])]);
  if (ends) { w.cap(section.map((q) => p(0, q))); w.cap(section.map((q) => p(line.length - 1, q)).reverse()); }
}
/** A thick plate on a wall: any outline (u, y), counterclockwise as seen, from `back` to `front`. */
export function plate(w: Work, F: Face, q: readonly P2[], front: number, back = 0): void {
  w.cap(q.map((p) => F.at(p[0], p[1], front)));
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) w.flat([F.at(q[j][0], q[j][1], back), F.at(q[i][0], q[i][1], back), F.at(q[i][0], q[i][1], front), F.at(q[j][0], q[j][1], front)]);
}
/** The same standing the other way: an outline (o, y) as seen from the right, drawn from u0 to u1: a console, a cheek. */
export function profile(w: Work, F: Face, q0: readonly P2[], u0: number, u1: number): void {
  let s = 0; for (let i = 0, j = q0.length - 1; i < q0.length; j = i++) s += q0[j][0] * q0[i][1] - q0[i][0] * q0[j][1]; const q = s > 0 ? [...q0].reverse() : q0;
  w.cap(q.map((p) => F.at(u0, p[1], p[0])).reverse()); w.cap(q.map((p) => F.at(u1, p[1], p[0])));
  for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; if (a[0] < 1e-4 && b[0] < 1e-4) continue; w.flat([F.at(u0, a[1], a[0]), F.at(u0, b[1], b[0]), F.at(u1, b[1], b[0]), F.at(u1, a[1], a[0])]); }
}
/** A scrolled bracket under a cornice or a balcony: `h` tall from y −h to 0, reaching `out`, `t` thick. Its u is its middle. */
export function console_(w: Work, h: number, out: number, t: number, stone: Look): Stamp {
  return once(w, `console${h.toFixed(2)},${out.toFixed(2)},${t.toFixed(2)}${tag(stone)}`, (s) => {
    const n = s.fine > 1 ? 9 : 4, q: P2[] = [[0, 0]], F = HERE; s.use(stone);
    for (let i = 0; i <= n; i++) { const a = i / n; q.push([out * (a < 0.35 ? 1 - 0.1 * (a / 0.35) ** 2 : mix(0.9, 0.24, ((a - 0.35) / 0.65) ** 0.75) + 0.1 * Math.sin(((a - 0.35) / 0.65) * Math.PI * 2) * -0.7), -h * a]); }
    q.push([0, -h]); profile(s, F, q.map((p): P2 => [Math.max(0, p[0]), p[1]]), -t / 2, t / 2);
  });
}

// ---- columns ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
const TALL: Record<Order, number> = { tuscan: 7, doric: 8, greek: 5.6, ionic: 9, corinthian: 10, composite: 10 };
export interface Sizes { d: number; /** radius at the top */ r1: number; base: number; cap: number; /** half its widest above */ reach: number; /** the entablature that goes with it */ beam: number }
export function sizes(order: Order, h: number, d = h / TALL[order]): Sizes {
  const cap = order === 'corinthian' ? 1.14 : order === 'composite' ? 1.14 : order === 'ionic' ? 0.42 : order === 'greek' ? 0.5 : 0.5;
  return { d, r1: d * (order === 'greek' ? 0.39 : 0.42), base: order === 'greek' ? 0 : d * 0.5, cap: d * cap, reach: d * (order === 'corinthian' || order === 'composite' ? 0.74 : order === 'ionic' ? 0.72 : order === 'greek' ? 0.62 : 0.6), beam: h * (order === 'greek' ? 0.3 : order === 'doric' || order === 'tuscan' ? 0.235 : 0.215) };
}
export interface ColumnWay { d?: number; flutes?: boolean; /** how much of the round stands out of the wall, else all */ half?: boolean; /** a pedestal under it, so high, taken off h */ pedestal?: number; lod?: 0 | 1 | 2; /** the stone of base and capital, if another */ trim?: Look }

const square = (h: number): P2[] => [[-h, h], [h, h], [h, -h], [-h, -h]];
/** a turned part, whole or its front half and a little more */
const turned = (s: Work, line: readonly P2[], sides: number, half: boolean, y = 0): void => { if (half) s.lathe(0, y, 0, line, Math.ceil(sides * 0.62), { flat: false, from: -0.12 * Math.PI, to: 1.12 * Math.PI }); else s.lathe(0, y, 0, line, sides, { flat: false }); };
function shaftOf(s: Work, order: Order, y0: number, y1: number, r0: number, r1: number, flutes: boolean, half: boolean, lod: number): void {
  const n = lod > 1 ? 6 : lod ? 3 : 1, r = (t: number): number => order === 'greek' ? mix(r0, r1, t * 0.82 + 0.18 * t * t) : t < 0.33 ? r0 : r0 - (r0 - r1) * ((t - 0.33) / 0.67) ** 1.55, line = Array.from({ length: n + 1 }, (_, i): P2 => { const t = i / n; return [r(t), mix(y0, y1, t)]; });
  if (!flutes || lod < 1) { turned(s, line, lod > 1 ? 20 : lod ? 12 : 8, half); return; }
  // hollows with a sharp edge (Greek Doric) or a fillet between them, cut in flat facets that catch the sun one by one
  const m = order === 'greek' ? 20 : lod > 1 ? 24 : 16, a0 = half ? -0.1 * Math.PI : 0, all = half ? 1.2 * Math.PI : TAU, k = half ? Math.round(m * 0.6) : m, plan: { a: number; q: number }[] = [], f = order === 'greek' ? 0.0 : 0.12, deep = order === 'greek' ? 0.075 : 0.1;
  for (let i = 0; i < k; i++) { const a = a0 + (all * i) / k, da = all / k; if (f) plan.push({ a: a - da * f, q: 1 }); plan.push({ a: a + da * f, q: 1 }); if (lod > 1) { plan.push({ a: a + da * 0.32, q: 1 - deep * 0.85 }, { a: a + da * 0.68, q: 1 - deep * 0.85 }); } else plan.push({ a: a + da * 0.5, q: 1 - deep }); }
  const e = half ? plan.length - 1 : plan.length;
  for (let i = 0; i < e; i++) { const p = plan[i], q = plan[(i + 1) % plan.length], x = (c: { a: number; q: number }, R: number, y: number): P3 => [Math.cos(c.a) * c.q * R, y, Math.sin(c.a) * c.q * R]; for (let j = 0; j < n; j++) s.flat([x(q, line[j][0], line[j][1]), x(p, line[j][0], line[j][1]), x(p, line[j + 1][0], line[j + 1][1]), x(q, line[j + 1][0], line[j + 1][1])]); }
}
/** Attic base: a plinth, two rolls and a hollow between. */
function baseOf(s: Work, order: Order, d: number, half: boolean, lod: number): void {
  const R = d / 2, b = d * 0.5, side = lod > 1 ? 20 : lod ? 12 : 8, pl = R * 1.36;
  if (half) s.block(HERE, -pl, pl, 0, b * 0.34, pl, 0); else s.prism(square(pl), 0, b * 0.34);
  const roll = (r: number, y0: number, y1: number, k: number): P2[] => Array.from({ length: k + 1 }, (_, i): P2 => { const a = -Math.PI / 2 + (Math.PI * i) / k; return [r + ((y1 - y0) / 2) * (Math.cos(a) - 1), (y0 + y1) / 2 + ((y1 - y0) / 2) * Math.sin(a)]; }), k = lod > 1 ? 5 : lod ? 3 : 2;
  const line: P2[] = order === 'tuscan' || order === 'doric' || !lod ? [...roll(R * 1.34, b * 0.34, b * 0.78, k), [R * 1.1, b * 0.78], [R * 1.1, b * 0.88], [R, b]] : [...roll(R * 1.34, b * 0.34, b * 0.58, k), [R * 1.2, b * 0.6], [R * 1.12, b * 0.67], [R * 1.13, b * 0.73], ...roll(R * 1.22, b * 0.75, b * 0.92, k), [R * 1.06, b * 0.94], [R, b]];
  turned(s, line, side, half);
}
/** One acanthus leaf, foot at y 0 against the bell, curling out at its tip: `wide`, `tall`, how far its tip leans out, how far the bell itself leans. */
function leaf(s: Work, wide: number, tall: number, out: number, lean: number, lod: number): Stamp {
  return s.stamp((q) => {
    const n = lod > 1 ? 6 : 3, at = (t: number): { y: number; o: number; h: number } => { const c = Math.max(0, (t - 0.6) / 0.4); return { y: tall * (t < 0.6 ? t * 1.38 : 0.828 + 0.172 * Math.sin(c * Math.PI * 0.62) / Math.sin(Math.PI * 0.62) * 1 - (c > 0.8 ? (c - 0.8) * 0.5 : 0)), o: lean * t + out * c * c * (1.2 - 0.2 * c) + tall * 0.035, h: wide * 0.5 * (t < 0.72 ? 0.8 + 0.2 * Math.sin(t * 9) : 1 - ((t - 0.72) / 0.28) ** 1.6 * 0.62) }; };
    for (let i = 0; i < n; i++) { const a = at(i / n), b = at((i + 1) / n), g = wide * 0.13, L = (p: typeof a, k: number): P3 => [p.h * k, p.y + (k ? (i % 2 && p === b ? 0 : 0) : 0), p.o - (k ? g : 0)];
      for (const f of [[L(a, -1), L(a, 0), L(b, 0), L(b, -1)], [L(a, 0), L(a, 1), L(b, 1), L(b, 0)]]) q.flat(b.y < a.y ? f.reverse() : f); } // (where the tip bends over, one sees its other side)
    const e = at(1), m = at(0.72); q.flat([[-m.h * 0.7, m.y - tall * 0.02, m.o - wide * 0.04], [m.h * 0.7, m.y - tall * 0.02, m.o - wide * 0.04], [e.h, e.y, e.o - wide * 0.13], [0, e.y, e.o], [-e.h, e.y, e.o - wide * 0.13]]);
  });
}
/** A scroll seen from its flat side: middle at u 0, y 0, `r` its half height, from o 0 forward by `t`; `turn` 1 or −1 which way it winds. */
function scroll(s: Work, r: number, t: number, turn: number, lod: number): Stamp {
  return s.stamp((q) => {
    const n = lod > 1 ? 14 : 8, F = HERE, rim = Array.from({ length: n }, (_, i): P2 => [Math.cos((TAU * i) / n) * r, Math.sin((TAU * i) / n) * r]); plate(q, F, rim, t * 0.72);
    if (lod < 1) return;
    const m = lod > 1 ? 22 : 10, line: P3[] = Array.from({ length: m + 1 }, (_, i): P3 => { const k = i / m, a = Math.PI / 2 - turn * k * (lod > 1 ? 2.1 : 1.3) * TAU, R = r * (0.93 - 0.74 * k ** 0.8); return [Math.cos(a) * R, Math.sin(a) * R, t * 0.75]; }); q.tube(line, r * 0.115, 4, false);
    plate(q, F, Array.from({ length: 6 }, (_, i): P2 => [Math.cos((TAU * i) / 6) * r * 0.17, Math.sin((TAU * i) / 6) * r * 0.17]), t * 1.1);
  });
}
/** The frame at a bearing `a` about the axis, its o pointing outward. */
const about = (a: number, r = 0): Face => new Face(Math.cos(a) * r, Math.sin(a) * r, Math.sin(a), -Math.cos(a));
function capitalOf(s: Work, order: Order, y: number, h: number, r: number, d: number, half: boolean, lod: number): void {
  const F = HERE, side = lod > 1 ? 20 : lod ? 12 : 8, n = lod > 1 ? 4 : lod ? 2 : 1, slab = (a: number, y0: number, y1: number): void => { if (half) s.block(F, -a, a, y0, y1, a, 0); else { s.prism(square(a), y0, y1); s.lid([square(a)], y0, false); } };
  if (order === 'tuscan' || order === 'doric' || order === 'greek') {
    const a = d * (order === 'greek' ? 0.62 : 0.6), g = order === 'greek', y1 = y + h * (g ? 0.1 : 0.34), y2 = y + h * (g ? 0.58 : 0.66);
    turned(s, g ? [[r, y], [r, y + h * 0.04], [r * 1.05, y + h * 0.06], [r * 1.05, y1], ...curve([r * 1.08, y1], [a * 0.98, y2], 'z', n).map((p, i, q): P2 => [i && i < q.length - 1 ? p[0] + (a - r) * 0.12 : p[0], p[1]]), [a * 0.9, y + h * 0.6]] : [[r, y], [r * 1.12, y + h * 0.03], [r * 1.12, y + h * 0.09], [r, y + h * 0.12], [r, y1], [r * 1.1, y1 + h * 0.02], [r * 1.1, y1 + h * 0.07], ...curve([r * 1.14, y1 + h * 0.08], [a * 0.93, y2], 'out', n)], side, half);
    slab(a * (g ? 1 : 0.95), y2, y + h * (g ? 1 : 0.9)); if (!g) slab(a, y + h * 0.9, y + h);
    return;
  }
  if (order === 'ionic') {
    const v = d * 0.215, vy = y + h - d * 0.1 - v, vu = d * 0.5, face = r * 1.02;
    turned(s, [[r, y], [r * 1.08, y + h * 0.05], [r * 1.08, y + h * 0.14], ...curve([r, y + h * 0.16], [r * 1.24, y + h * 0.6], 'out', n)], side, half);
    if (half) s.block(F, -vu, vu, y + h - d * 0.2, y + h - d * 0.09, face, 0); else s.block(F, -vu, vu, y + h - d * 0.2, y + h - d * 0.09, face, -face);
    const L = scroll(s, v, d * 0.1, -1, lod), R = scroll(s, v, d * 0.1, 1, lod);
    s.put(L, F, -vu, vy, face * 0.9); s.put(R, F, vu, vy, face * 0.9); if (!half) { const B = new Face(0, 0, -1, 0); s.put(L, B, -vu, vy, face * 0.9); s.put(R, B, vu, vy, face * 0.9); }
    // the bolsters between front scroll and back
    for (const e of [-1, 1]) { const m = lod > 1 ? 10 : 6, line: P2[] = [[v * 0.96, face * 0.92], [v * 0.8, face * 0.55], [v * 0.72, 0], [v * 0.8, -face * 0.55], [v * 0.96, -face * 0.92]]; for (let i = 0; i < m; i++) for (let j = 0; j + 1 < line.length; j++) { if (half && line[j][1] <= 0) continue; const p = (q: P2, k: number): P3 => [e * vu + Math.cos((TAU * k) / m) * q[0], vy + Math.sin((TAU * k) / m) * q[0], q[1]]; s.flat([p(line[j + 1], i), p(line[j], i), p(line[j], i + 1), p(line[j + 1], i + 1)].reverse()); } }
    slab(d * 0.54, y + h - d * 0.09, y + h - d * 0.03); slab(d * 0.57, y + h - d * 0.03, y + h);
    return;
  }
  const comp = order === 'composite', ab = h * 0.13, top = y + h - ab, R = d * 0.74, bell = (t: number): number => r * (0.98 + 0.05 * t + 0.36 * t ** 4);
  turned(s, [[r, y - h * 0.05], [r * 1.12, y - h * 0.035], [r * 1.12, y + h * 0.01], [r * 0.98, y + h * 0.02], ...Array.from({ length: n + 1 }, (_, i): P2 => { const t = (i + 0.2) / (n + 0.2); return [bell(t), mix(y, top, t)]; })], side, half);
  // two rows of eight leaves, the second between the first
  const all = lod > 0 ? 8 : 4, bearing = (k: number): number => (TAU * k) / 8, seen = (a: number): boolean => !half || Math.sin(a) > -0.2;
  if (lod > 0) { const A = leaf(s, d * 0.36, h * 0.4, d * 0.13, 0.02 * d, lod), B = leaf(s, d * 0.36, h * 0.68, d * 0.17, 0.05 * d, lod);
    for (let k = 0; k < all; k++) { const a = bearing(k) + Math.PI / 8, b = bearing(k); if (seen(b)) s.put(B, about(b, bell(0) * 0.99), 0, y, 0); if (seen(a)) s.put(A, about(a, bell(0) * 1.03), 0, y, 0); } }
  // scrolls out to the four corners
  const v = d * (comp ? 0.19 : 0.125), arm = R * 1.2 - v * 0.8, S = lod > 0 ? scroll(s, v, d * 0.07, 1, lod) : null, T = lod > 0 ? scroll(s, v, d * 0.07, -1, lod) : null;
  for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + (k * Math.PI) / 2; if (!seen(a) || !S || !T) continue; const G = about(a), P = new Face(G.at(0, 0, 0)[0], G.at(0, 0, 0)[2], Math.cos(a), Math.sin(a)); // P runs outward along the diagonal; its two sides show a scroll each
    s.put(S, P, arm, top - v * 0.86, d * 0.01); s.put(T, new Face(P.x, P.z, -P.ux, -P.uz), -arm, top - v * 0.86, d * 0.01);
    if (!comp) { const q = (u: number, h0: number, o: number): P3 => P.at(u, h0, o), t = d * 0.05, u0 = r * 1.0, y0 = y + h * 0.52; for (const e of [1, -1]) { const w4: P3[] = [q(u0, y0, e * t), q(arm - v * 0.3, top - v * 0.5, e * t), q(arm - v * 0.8, top, e * t), q(u0 * 1.02, top - h * 0.1, e * t)]; s.flat(e > 0 ? w4 : w4.reverse()); } s.flat([q(u0, y0, t), q(u0, y0, -t), q(arm - v * 0.3, top - v * 0.5, -t), q(arm - v * 0.3, top - v * 0.5, t)]); } }
  if (comp) { turned(s, [[r * 1.2, top - h * 0.26], ...curve([r * 1.22, top - h * 0.24], [r * 1.5, top - h * 0.1], 'out', n), [r * 1.42, top]], side, half); for (const a of [Math.PI / 2, 0, -Math.PI / 2, Math.PI]) if (seen(a)) s.block(about(a), -arm * 0.66, arm * 0.66, top - v * 0.5, top, r * 1.42, r * 0.8); }
  else if (lod > 0) { const I = scroll(s, v * 0.62, d * 0.05, 1, lod - 1), J = scroll(s, v * 0.62, d * 0.05, -1, lod - 1); for (const a of [Math.PI / 2, 0, -Math.PI / 2, Math.PI]) if (seen(a)) { s.put(J, about(a), -v * 0.72, top - v * 0.66, bell(1) * 0.98); s.put(I, about(a), v * 0.72, top - v * 0.66, bell(1) * 0.98); } }
  // the abacus: hollow sides, blunt horns, a flower in the middle of each
  const horn = R * 0.13, plan: P2[] = []; for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + (k * Math.PI) / 2, c = Math.cos(a), z = Math.sin(a), H = R * 1.2, p0: P2 = [c * H + z * horn, z * H - c * horn], p1: P2 = [c * H - z * horn, z * H + c * horn], a2 = a + Math.PI / 4, m = R * 0.75; plan.push(p0, p1); if (lod > 0) for (const t of [0.25, 0.5, 0.75]) { const a3 = a + Math.PI / 2, e: P2 = [Math.cos(a3) * H + Math.sin(a3) * horn, Math.sin(a3) * H - Math.cos(a3) * horn], bow = 4 * t * (1 - t); const mid = [Math.cos(a2) * m, Math.sin(a2) * m], x = mix(p1[0], e[0], t), Z = mix(p1[1], e[1], t), cx = (p1[0] + e[0]) / 2, cz = (p1[1] + e[1]) / 2; plan.push([x + (mid[0] - cx) * bow, Z + (mid[1] - cz) * bow]); } }
  const ring = (half ? plan.map((p): P2 => [p[0], Math.max(p[1], 0)]) : plan).reverse(), grow = (k: number): P2[] => ring.map((p): P2 => [p[0] * k, p[1] * k]);
  s.lid([grow(0.95)], top, false); s.taper(grow(0.95), top, grow(0.97), top + ab * 0.6); s.taper(grow(0.97), top + ab * 0.6, ring, top + ab * 0.72); s.prism(ring, top + ab * 0.72, y + h);
  if (lod > 0) for (const a of [Math.PI / 2, 0, -Math.PI / 2, Math.PI]) if (seen(a)) s.block(about(a), -d * 0.09, d * 0.09, top - ab * 0.1, y + h * 0.99, R * 0.84, R * 0.5);
}
export function column(w: Work, order: Order, h: number, stone: Look, o: ColumnWay = {}): Stamp {
  const lod = o.lod ?? w.fine, ped = o.pedestal ?? 0, H = h - ped, z = sizes(order, H, o.d), half = !!o.half, trim = o.trim ?? stone, fl = o.flutes ?? order === 'greek';
  return once(w, `col${order}${h.toFixed(2)},${z.d.toFixed(3)}${fl}${half}${ped}${lod}${tag(stone)}${tag(trim)}`, (s) => {
    s.use(trim); if (ped) pedestal(s, ped, z.d * 0.72, half);
    if (z.base) s.put(s.stamp((q) => { q.use(trim); baseOf(q, order, z.d, half, lod); }), HERE, 0, ped);
    s.use(stone); shaftOf(s, order, ped + z.base, ped + H - z.cap, z.d / 2, z.r1, fl, half, lod);
    s.use(trim); capitalOf(s, order, ped + H - z.cap, z.cap, z.r1, z.d, half, lod);
  });
}
/** A die with a foot and a cap, `r` half its width. */
export function pedestal(s: Work, h: number, r: number, half = false): void {
  const q = half ? ([[-r, 0], [-r, r], [r, r], [r, 0]] as P2[]) : ([[-r, -r], [-r, r], [r, r], [r, -r]] as P2[]), e = h * 0.1;
  s.course(q, 0, [[r * 0.14, 0], [r * 0.14, e * 1.4], [r * 0.03, e * 1.9], [0, e * 1.9], [0, h - e * 1.4], [r * 0.05, h - e * 1.4], [r * 0.16, h - e * 0.7], [r * 0.16, h], [-r * 0.5, h]], !half); if (!half) s.lid([q.map((p): P2 => [p[0] * 1.1, p[1] * 1.1])], h - 0.001); else s.block(HERE, -r, r, h - 0.02, h - 0.001, r);
}
export function pilaster(w: Work, order: Order, h: number, stone: Look, o: { d?: number; deep?: number; flutes?: boolean; lod?: 0 | 1 | 2; trim?: Look; pedestal?: number } = {}): Stamp {
  const lod = o.lod ?? w.fine, ped = o.pedestal ?? 0, H = h - ped, z = sizes(order, H, o.d), d = z.d, t = o.deep ?? d * 0.18, trim = o.trim ?? stone, a = d * 0.46, fl = !!o.flutes && lod > 0;
  return once(w, `pil${order}${h.toFixed(2)},${d.toFixed(3)},${t.toFixed(3)}${fl}${ped}${lod}${tag(stone)}${tag(trim)}`, (s) => {
    const F = HERE, wrap = (hw: number, y: number, sec: readonly P2[]): void => s.course([[-hw, 0], [-hw, t], [hw, t], [hw, 0]], y, sec, false), n = lod > 1 ? 3 : lod ? 2 : 1, y0 = ped + d * 0.45, y1 = h - z.cap;
    s.use(trim); if (ped) wrap(d * 0.6, 0, [[d * 0.09, 0], [d * 0.09, ped * 0.14], [0, ped * 0.2], [0, ped * 0.86], [d * 0.1, ped * 0.93], [d * 0.1, ped], [-d * 0.2, ped]]);
    wrap(a, ped, lod ? [[d * 0.17, 0], [d * 0.17, d * 0.15], ...curve([d * 0.17, d * 0.16], [d * 0.13, d * 0.28], 'z', n), [d * 0.07, d * 0.3], [d * 0.07, d * 0.34], ...curve([d * 0.1, d * 0.35], [d * 0.05, d * 0.42], 'z', n), [0, d * 0.45]] : [[d * 0.15, 0], [d * 0.15, d * 0.25], [0, d * 0.45]]);
    s.use(stone);
    if (fl) { const m = 5, e = a * 0.14, k = (2 * a - e) / m, pts: P2[] = [[-a, 0], [-a, t]]; for (let i = 0; i < m; i++) { const u = -a + e + i * k; pts.push([u, t], [u + (k - e) * 0.25, t - d * 0.045], [u + (k - e) * 0.75, t - d * 0.045], [u + k - e, t]); } pts.push([a, t], [a, 0]); for (let i = 0; i + 1 < pts.length; i++) s.flat([[pts[i][0], y0, pts[i][1]], [pts[i + 1][0], y0, pts[i + 1][1]], [pts[i + 1][0], y1, pts[i + 1][1]], [pts[i][0], y1, pts[i][1]]]); }
    else s.block(F, -a, a, y0, y1, t, 0, 0, false);
    s.use(trim); const c = z.cap;
    if (order === 'tuscan' || order === 'doric' || order === 'greek') { wrap(a, y1, [[0, 0], [d * 0.05, c * 0.03], [d * 0.05, c * 0.1], [0, c * 0.13], [0, c * 0.34], [d * 0.05, c * 0.36], ...curve([d * 0.06, c * 0.42], [d * 0.14, c * 0.66], 'out', n), [d * 0.15, c * 0.68], [d * 0.15, c], [-d * 0.1, c]]); return; }
    if (order === 'ionic') { const v = d * 0.215, vy = h - d * 0.1 - v; wrap(a, y1, [[0, 0], [d * 0.05, c * 0.06], [d * 0.05, c * 0.14], [0, c * 0.17], [d * 0.08, c * 0.6]]); s.block(F, -d * 0.5, d * 0.5, h - d * 0.2, h - d * 0.09, t + d * 0.05); s.put(scroll(s, v, d * 0.1, -1, lod), F, -d * 0.48, vy, t); s.put(scroll(s, v, d * 0.1, 1, lod), F, d * 0.48, vy, t); s.block(F, -d * 0.48 - v, -d * 0.48 + v * 0.6, vy - v * 0.6, vy + v * 0.6, t); s.block(F, d * 0.48 - v * 0.6, d * 0.48 + v, vy - v * 0.6, vy + v * 0.6, t); s.block(F, -d * 0.56, d * 0.56, h - d * 0.09, h, t + d * 0.13); return; }
    // the bell flattened, leaves on its front, scrolls at its corners
    const ab = c * 0.13, top = h - ab, comp = order === 'composite'; wrap(a, y1, [[0, -c * 0.05], [d * 0.05, -c * 0.03], [d * 0.05, c * 0.01], [-d * 0.0, c * 0.03], [d * 0.01, c * 0.5], [d * 0.05, c * 0.75], [d * 0.13, c * 0.87], [-d * 0.1, c * 0.87]]);
    if (lod) { const A = leaf(s, d * 0.36, c * 0.4, d * 0.13, 0.02 * d, lod), B = leaf(s, d * 0.34, c * 0.68, d * 0.17, 0.05 * d, lod); for (const u of [-0.32, 0, 0.32]) s.put(A, F, u * d, y1, t + d * 0.02); for (const u of [-0.46, -0.16, 0.16, 0.46]) s.put(B, F, u * d * 0.98, y1, t - d * 0.01); }
    const v = d * (comp ? 0.19 : 0.125), arm = d * 0.6; for (const e of [-1, 1]) { s.put(scroll(s, v, d * 0.08, e, lod), F, e * (arm - v * 0.35), top - v * 0.86, t + d * 0.05); s.block(F, e * arm * 0.8 - v * 0.5, e * arm * 0.8 + v * 0.5, top - v * 1.2, top, t + d * 0.04); if (!comp && lod > 1) s.put(scroll(s, v * 0.62, d * 0.05, -e, 1), F, e * v * 0.72, top - v * 0.66, t + d * 0.09); }
    if (comp) { s.block(F, -arm, arm, top - v * 0.55, top, t + d * 0.1); wrap(a, top - c * 0.26, curve([d * 0.02, 0], [d * 0.13, c * 0.14], 'out', n)); }
    s.block(F, -d * 0.66, d * 0.66, top, top + ab * 0.55, t + d * 0.12, 0); s.block(F, -d * 0.69, d * 0.69, top + ab * 0.55, h, t + d * 0.15, 0); if (lod) s.block(F, -d * 0.08, d * 0.08, top - ab * 0.1, h * 1, t + d * 0.2);
  });
}

// ---- what lies on them ---------------------------------------------------------------------------------------------------------------------------------------------------------------
const edges = (line: readonly P2[], closed: boolean): { a: P2; b: P2; l: number; F: Face; c0: boolean; c1: boolean }[] => { const n = line.length, m = closed ? n : n - 1, bend = (i: number): boolean => { if (!closed && (i <= 0 || i >= n - 1)) return true; const p = line[(i + n - 1) % n], q = line[(i + n) % n], r = line[(i + 1) % n]; return (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]) > 0; }; return Array.from({ length: m }, (_, i) => { const a = line[i], b = line[(i + 1) % n]; return { a, b, l: Math.hypot(b[0] - a[0], b[1] - a[1]), F: Face.of(a, b), c0: bend(i), c1: bend(i + 1) }; }); };
/** Sets a stamp evenly along every edge of a line, `out` from it, about `step` apart; inner corners are kept free. */
export function along(w: Work, line: readonly P2[], closed: boolean, y: number, out: number, step: number, t: Stamp, o = 0, free = 0): void {
  for (const e of edges(line, closed)) { const u0 = !closed && e.a === line[0] ? free : e.c0 ? -out : out + free, u1 = e.l + (!closed && e.b === line[line.length - 1] ? -free : e.c1 ? out : -out - free), n = Math.max(1, Math.round((u1 - u0) / step)); if (u1 - u0 < step * 0.6) continue; for (let i = 0; i < n; i++) w.put(t, e.F, u0 + ((i + 0.5) * (u1 - u0)) / n, y, o || out); }
}
export interface BeamWay { closed?: boolean; /** how far the architrave's face stands off the line */ out?: number; /** how deep one sees its underside, over free columns */ soffit?: number; /** no teeth, no brackets */ plain?: boolean; /** the bays, so that triglyphs stand over columns */ step?: number; lod?: 0 | 1 | 2; /** another stuff for the frieze */ frieze?: Look; /** the cornice's reach over H, else 0.42 */ reach?: number }
export function entablature(w: Work, line: readonly P2[], y: number, H: number, order: Order, stone: Look, o: BeamWay = {}): { top: number; out: number } {
  const lod = o.lod ?? w.fine, closed = o.closed ?? true, x = o.out ?? 0, n = lod > 1 ? 4 : lod ? 2 : 1, dor = order === 'doric' || order === 'greek', rich = !dor && order !== 'tuscan' && !o.plain, P = H * (o.reach ?? (dor ? 0.4 : order === 'tuscan' ? 0.36 : 0.44)), S = (q: P2[]): P2[] => q.map((p): P2 => [x + p[0], p[1]]), s0: P2[] = o.soffit ? [[-o.soffit, 0]] : x > 0.01 ? [[-x, 0]] : [];
  w.use(stone);
  const a1 = H * (dor ? 0.27 : 0.3), f1 = H * (dor ? 0.64 : 0.58), e = H * 0.014;
  if (lod < 1) { w.course(line, y, S([...s0, [0, 0], [0, f1], [P * 0.3, f1 + (H - f1) * 0.3], [P * 0.85, f1 + (H - f1) * 0.45], [P, H], [-0.3, H + 0.02]]), closed); return { top: y + H, out: x + P }; }
  w.course(line, y, S(dor || order === 'tuscan' ? [...s0, [0, 0], [0, a1 * 0.86], [e * 2, a1 * 0.86], [e * 2, a1]] : [...s0, [0, 0], [0, a1 * 0.28], [e, a1 * 0.28], [e, a1 * 0.62], [e * 2, a1 * 0.62], [e * 2, a1 * 0.86], ...curve([e * 2, a1 * 0.86], [e * 4.4, a1 * 0.95], 'z', n), [e * 4.4, a1]]), closed);
  w.use(o.frieze ?? stone); w.course(line, y, S([[e * (dor || order === 'tuscan' ? 2 : 4.4), a1], [0, a1], [0, f1]]), closed); w.use(stone);
  const c = H - f1, at = (k: number): number => f1 + c * k;
  if (dor) { w.course(line, y, S([[0, f1], [e * 3, f1], [e * 3, at(0.14)], [P * 0.2, at(0.2)], [P * 0.86, at(0.3)], [P * 0.86, at(0.62)], [P * 0.9, at(0.64)], ...curve([P * 0.9, at(0.68)], [P, at(0.94)], 's', n), [P, H], [-0.3, H + 0.02]]), closed); }
  else w.course(line, y, S([[0, f1], ...curve([0, f1], [P * 0.1, at(0.12)], 'z', n), [P * 0.1, at(rich ? 0.3 : 0.14)], ...curve([P * (rich ? 0.2 : 0.12), at(rich ? 0.31 : 0.16)], [P * 0.27, at(0.4)], 'out', n), [P * 0.27, at(0.54)], [P * 0.8, at(0.55)], [P * 0.8, at(0.74)], [P * 0.83, at(0.75)], ...curve([P * 0.83, at(0.78)], [P * 0.98, at(0.95)], 's', n), [P, at(0.96)], [P, H], [-0.3, H + 0.02]]), closed);
  if (o.plain) return { top: y + H, out: x + P };
  if (dor) { // triglyphs over every column and between; the drops under them
    const fh = f1 - a1, tw = fh * 0.62, step = o.step ? o.step / Math.max(1, Math.round(o.step / (fh * 1.62))) : fh * 1.62, T = once(w, `trig${fh.toFixed(3)}${lod}${tag(stone)}`, (s) => { s.use(stone); const F = HERE, k = tw / 3, d = fh * 0.09; if (lod > 1) { for (let i = 0; i < 3; i++) { const u = -tw / 2 + i * k; s.flat([[u + k * 0.2, 0, d], [u + k * 0.8, 0, d], [u + k * 0.8, fh * 0.9, d], [u + k * 0.2, fh * 0.9, d]]); s.flat([[u, 0, d * 0.4], [u + k * 0.2, 0, d], [u + k * 0.2, fh * 0.9, d], [u, fh * 0.9, d * 0.4]]); s.flat([[u + k * 0.8, 0, d], [u + k, 0, d * 0.4], [u + k, fh * 0.9, d * 0.4], [u + k * 0.8, fh * 0.9, d]]); } s.block(F, -tw / 2, tw / 2, fh * 0.9, fh, d * 1.2); s.block(F, -tw / 2, -tw / 2 + 0.002, 0, fh * 0.9, d * 0.4); s.block(F, tw / 2 - 0.002, tw / 2, 0, fh * 0.9, d * 0.4); for (let i = 0; i < 6; i++) s.block(F, -tw / 2 + (tw * (i + 0.2)) / 6, -tw / 2 + (tw * (i + 0.8)) / 6, -a1 * 0.24, -a1 * 0.15, e * 4); s.block(F, -tw / 2, tw / 2, -a1 * 0.15, 0, e * 4); } else s.block(F, -tw / 2, tw / 2, 0, fh, d); });
    for (const g of edges(line, closed)) { const e0 = !closed && g.a === line[0], e1 = !closed && g.b === line[line.length - 1], n2 = Math.max(1, Math.round((g.l + 2 * x * (g.c0 && g.c1 ? 1 : 0)) / step)), u0 = e0 ? tw / 2 : g.c0 ? -x + tw / 2 : tw, u1 = g.l + (e1 ? -tw / 2 : g.c1 ? x - tw / 2 : -tw); if (g.l < tw * 2) continue; for (let i = 0; i <= n2; i++) w.put(T, g.F, mix(u0, u1, i / n2), y + a1, x); }
  } else if (rich && lod) {
    const dh = c * 0.15, dw = dh * 0.72, big = order === 'corinthian' || order === 'composite'; if (lod > 1 || H > 1.2) along(w, line, closed, y + at(0.14), x + P * 0.1, Math.max(dw * 1.55, H > 0.8 ? 0 : 0.09), once(w, `dent${dh.toFixed(3)}${P.toFixed(3)}${lod}${tag(stone)}`, (s) => { s.use(stone).block(HERE, -dw / 2, dw / 2, 0, dh, P * 0.1, -0.01); }));
    if (big) { const t = P * 0.17; along(w, line, closed, y + at(0.545), x + P * 0.27, t * 3.1, once(w, `modi${P.toFixed(3)}${c.toFixed(3)}${lod}${tag(stone)}`, (s) => { s.use(stone); profile(s, HERE, lod > 1 ? [[0, 0], [P * 0.46, 0], [P * 0.47, -c * 0.035], [P * 0.43, -c * 0.06], [P * 0.3, -c * 0.055], [P * 0.16, -c * 0.11], [P * 0.04, -c * 0.14], [0, -c * 0.13]] : [[0, 0], [P * 0.46, 0], [P * 0.44, -c * 0.06], [0, -c * 0.13]], -t / 2, t / 2); })); }
  }
  return { top: y + H, out: x + P };
}
/** Only a cornice. */
export function crown(w: Work, line: readonly P2[], y: number, h: number, stone: Look, o: { closed?: boolean; kind?: 'plain' | 'dentil' | 'bracket'; out?: number; reach?: number; step?: number } = {}): { top: number; out: number } {
  const closed = o.closed ?? true, k = o.kind ?? 'plain', P = o.reach ?? h * (k === 'bracket' ? 0.7 : 0.9), x = o.out ?? 0, n = steps(w), S = (q: P2[]): P2[] => q.map((p): P2 => [x + p[0], p[1] * h]); w.use(stone);
  if (k === 'bracket') { w.course(line, y, S([[0, 0], [0.05 * h, 0], [0.05 * h, 0.08], [0, 0.1], [0, 0.56], [P * 0.12, 0.6], [P * 0.84, 0.62], [P * 0.84, 0.78], ...curve([P * 0.86, 0.8], [P, 0.95], 's', n), [P, 1], [-0.3, 1.01]]), closed); const t = h * 0.2; if (w.fine) along(w, line, closed, y + h * 0.6, x, o.step ?? h * 0.62, console_(w, h * 0.46, P * 0.7, t, stone), x, t * 0.6); }
  else { w.course(line, y, S([[0, 0], [0.04 * h, 0], [0.04 * h, 0.12], ...curve([0.06 * h, 0.14], [P * 0.2, 0.28], 'out', n), [P * 0.2, 0.46], ...curve([P * 0.24, 0.47], [P * 0.34, 0.54], 'out', n), [P * 0.8, 0.56], [P * 0.8, 0.76], ...curve([P * 0.83, 0.78], [P, 0.95], 's', n), [P, 1], [-0.3, 1.01]]), closed); if (k === 'dentil' && w.fine) { const d = h * 0.15; along(w, line, closed, y + h * 0.3, x + P * 0.2, Math.max(0.1, d * 1.5), once(w, `cd${h.toFixed(3)}${tag(stone)}`, (s) => { s.use(stone).block(HERE, -d * 0.35, d * 0.35, 0, d, P * 0.13, -0.01); })); } }
  return { top: y + h, out: x + P };
}
/** A string course: a flat band with a small moulding over it. */
export function band(w: Work, line: readonly P2[], y: number, h: number, stone: Look, o: { closed?: boolean; out?: number } = {}): void { const p = o.out ?? h * 0.35; w.use(stone); w.course(line, y, w.fine ? [[0, 0], [p * 0.45, 0], [p * 0.45, h * 0.55], ...curve([p * 0.55, h * 0.58], [p, h * 0.78], 'out', w.fine > 1 ? 3 : 1), [p, h * 0.94], [-0.02, h]] : [[0, 0], [p, h * 0.2], [p, h], [0, h]], o.closed ?? true); }

export interface PedimentWay { rise?: number; kind?: 'triangle' | 'segment' | 'broken' | 'swan'; /** how far the level cornice under it reaches from F */ out?: number; /** thickness of the raking cornice */ t?: number; /** its tympanum's stuff, where it stands (o) and what is carved there */ field?: Look; at?: number; relief?: 'none' | 'figures' | 'arms'; /** how far back its top goes, onto the roof */ back?: number; teeth?: boolean }
export function pediment(w: Work, F: Face, u0: number, u1: number, y: number, stone: Look, o: PedimentWay = {}): { top: number } {
  const L = u1 - u0, out = o.out ?? 0.3, kind = o.kind ?? 'triangle', rise = o.rise ?? L * (kind === 'segment' ? 0.17 : 0.2), t = o.t ?? Math.max(0.08, L * 0.035), at = o.at ?? 0, back = o.back ?? 0.05, um = (u0 + u1) / 2, n = w.fine > 1 ? 10 : w.fine ? 6 : 3, k = steps(w);
  const bow = (v: number): number => { const h = rise, R = (L * L) / (8 * h) + h / 2; return Math.sqrt(Math.max(0, R * R - ((v - 0.5) * L) ** 2)) - (R - h); }, line: P2[] = kind === 'segment' ? Array.from({ length: n + 1 }, (_, i): P2 => [mix(u0, u1, i / n), y + bow(i / n)]) : [[u0, y], [um, y + rise], [u1, y]];
  const sec: P2[] = [[at, 0], [mix(at, out, 0.25), 0], ...curve([mix(at, out, 0.3), t * 0.04], [mix(at, out, 0.42), t * 0.24], 'out', Math.min(2, k)), [out * 0.8 + at * 0.2, t * 0.3], [out * 0.8 + at * 0.2, t * 0.62], ...curve([out * 0.82 + at * 0.18, t * 0.64], [out, t * 0.96], 's', Math.min(3, k)), [out, t], [-back, t]];
  w.use(stone);
  if (kind === 'broken' || kind === 'swan') { const g = L * (kind === 'swan' ? 0.09 : 0.13), side = (e: number): P2[] => kind === 'broken' ? [[u0, y], [um - g, y + rise * (1 - (2 * g) / L)]] : Array.from({ length: n + 1 }, (_, i): P2 => { const v = i / n; return [mix(u0, um - g, v), y + rise * (v * v * (3 - 2 * v)) * e]; }), a = side(1), b = a.map((p): P2 => [2 * um - p[0], p[1]]).reverse(); rake(w, F, a, sec); rake(w, F, b, sec); if (kind === 'swan') for (const e of [-1, 1]) w.put(scroll(w, t * 0.9, out, e, w.fine), F, um + e * g, y + rise + t * 0.2, 0); w.use(o.field ?? stone); w.wall(F, [[u0, y], ...a.slice(1), ...b.slice(0, -1), [u1, y]], [], at); }
  else { rake(w, F, line, sec); w.use(o.field ?? stone); w.wall(F, [[u0, y], ...line.slice(1, -1), [u1, y]], [], at); if (o.teeth && w.fine) { const d = t * 0.3, m = Math.round(L / (d * 1.7)); w.use(stone); for (let i = 1; i < m; i++) { const v = (i + 0.5) / m, h = kind === 'segment' ? bow(v) : rise * (1 - Math.abs(2 * v - 1)), u = mix(u0, u1, v); if (h > d * 2) w.block(F, u - d / 2, u + d / 2, y + h - d, y + h, mix(at, out, 0.42), at); } } }
  if (o.relief === 'arms' && w.fine) { const r = rise * 0.3; w.put(shield(w, r, stone), F, um, y + rise * 0.44, at); }
  if (o.relief === 'figures' && w.fine) { // a tall one in the middle, the others bowing lower and lower toward the corners
    const m = Math.max(2, Math.round((L / rise) * 1.15)), H = rise * 0.84; for (let i = -m; i <= m; i++) { const v = i / (m + 0.8), h = H * (1 - Math.abs(v)), u = um + v * L * 0.5; if (h < rise * 0.13) continue; const low = Math.abs(i) > m * 0.72; w.put(figure(w, (i * 5 + 100) % 3, stone), F, u, y + (low ? h * 0.35 : 0) + 0.02, at, h * (low ? 1.25 : 1), low ? Math.sign(-i) * 1.15 : i ? Math.sign(-i) * 0.1 : 0); } }
  return { top: y + rise + t };
}
/** A draped figure in high relief, one metre tall, for tympana. */
export function figure(w: Work, k: number, stone: Look): Stamp { return carving(w, 'saint', stone, k); }
/** A coat of arms under a crown, `r` half its height. */
export function shield(w: Work, r: number, stone: Look): Stamp {
  return once(w, `arms${r.toFixed(2)}${tag(stone)}`, (s) => { s.use(stone); const F = HERE; plate(s, F, [[0, -r], [r * 0.45, -r * 0.7], [r * 0.68, -r * 0.2], [r * 0.7, r * 0.5], [r * 0.35, r * 0.42], [0, r * 0.55], [-r * 0.35, r * 0.42], [-r * 0.7, r * 0.5], [-r * 0.68, -r * 0.2], [-r * 0.45, -r * 0.7]], r * 0.22); plate(s, F, [[0, -r * 0.7], [r * 0.4, -r * 0.4], [r * 0.45, r * 0.26], [-r * 0.45, r * 0.26], [-r * 0.4, -r * 0.4]], r * 0.3); s.lathe(0, r * 0.62, 0, [[r * 0.4, 0], [r * 0.44, r * 0.14], [r * 0.52, r * 0.32], [r * 0.2, r * 0.42], [0.001, r * 0.5]], 8, { flat: false, from: 0, to: Math.PI }); for (const e of [-1, 1]) s.tube([[e * r * 0.62, r * 0.52, r * 0.1], [e * r * 1.02, r * 0.2, r * 0.14], [e * r * 0.92, -r * 0.35, r * 0.14], [e * r * 0.5, -r * 0.82, r * 0.12], [e * r * 0.1, -r * 1.02, r * 0.1]], r * 0.13, 5); });
}

// ---- windows and doors ---------------------------------------------------------------------------------------------------------------------------------------------------------------
export interface Dress { /** dressings */ trim: Look; /** sashes and leaves */ wood: Look; iron: Look; pane: Look }
export const PANES = look(PANE, '#36434d');
export const dressOf = (trim: Look, wood = '#dcd8cc', iron = '#26282a', pane = PANES): Dress => ({ trim, wood: look(WOOD, wood), iron: look(METAL, iron), pane });
export interface Win {
  /** the clear opening */ w: number; h: number; head?: 'flat' | 'round' | 'segment' | 'point' | 'horse' | 'cusp' | 'keel'; /** what runs round it; its width `aw`, its thickness `p` */ frame?: 'none' | 'plain' | 'moulded' | 'gibbs' | 'fan'; aw?: number; p?: number;
  /** over it */ top?: 'none' | 'key' | 'cornice' | 'triangle' | 'segment' | 'broken' | 'swan' | 'lintel'; /** beside it */ sides?: 'none' | 'pilasters' | 'columns' | 'consoles'; order?: Order;
  sill?: 'none' | 'sill' | 'brackets' | 'apron' | 'guard'; /** a balcony before it, so much wider than the hole */ balcony?: 'none' | 'iron' | 'stone' | 'grille'; /** the hole's depth before the glass */ deep?: number;
  /** how it is filled; `rows` across the height */ fill?: 'sash' | 'french' | 'casement' | 'cross' | 'door' | 'glazed' | 'blind' | 'open' | 'louver' | 'lattice' | 'plain'; cols?: number; rows?: number; shutters?: Look; carve?: boolean; lod?: 0 | 1 | 2;
}
/** What stands ready to be set into a wall: its hole about (0, 0), the middle of its sill, and how far its dressings reach. */
export interface Opening { stamp: Stamp; hole: P2[]; w: number; h: number; /** half width, top and foot of everything */ half: number; top: number; foot: number; win: Win }
/** A hole's line from its left foot over its head to its right foot. */
export function headLine(wide: number, h: number, head: Win['head'] = 'flat', n = 12): P2[] {
  const a = wide / 2; if (head === 'point' || head === 'horse' || head === 'cusp' || head === 'keel') return gapLine(head, a, h, n >> 1); if (head === 'flat') return [[-a, 0], [-a, h], [a, h], [a, 0]];
  const rise = head === 'round' ? a : wide * 0.13, R = (a * a + rise * rise) / (2 * rise), A = Math.asin(Math.min(1, a / R)), m = head === 'round' ? n : Math.max(2, n >> 1);
  return [[-a, 0], ...Array.from({ length: m + 1 }, (_, i): P2 => { const q = -A + (2 * A * i) / m; return [Math.sin(q) * R, h - R + Math.cos(q) * R]; }), [a, 0]];
}
export function opening(w: Work, v: Win, d: Dress): Opening {
  const lod = v.lod ?? w.fine, W = v.w, H = v.h, a = W / 2, head = v.head ?? 'flat', frame = v.frame ?? 'moulded', aw = frame === 'none' ? 0 : v.aw ?? clamp(W * 0.17, 0.1, 0.34), p = v.p ?? clamp(W * 0.05, 0.04, 0.12), deep = v.deep ?? clamp(W * 0.22, 0.18, 0.5), top = v.top ?? 'none', sides = v.sides ?? 'none', fill = v.fill ?? 'sash', sill = v.sill ?? 'sill', rise = head === 'round' ? a : head === 'segment' ? W * 0.13 : 0;
  const eastern = head === 'point' || head === 'horse' || head === 'cusp' || head === 'keel', line = headLine(W, H, head, lod > 1 ? 14 : lod ? 8 : 4), hole = line, hung = top !== 'none' && top !== 'key' && top !== 'lintel', order = v.order ?? 'ionic', aed = sides === 'columns' || sides === 'pilasters', cw = aed ? sizes(order, H + aw).d : sides === 'consoles' ? aw * 0.8 : 0, hw = a + aw + (aed ? cw * 1.45 : cw), fr = hung ? (sides === 'none' ? aw * 0.55 : aw * 0.9) : 0, ch = hung ? Math.max(0.14, W * 0.13) : 0, cp = hung ? Math.max(0.16, W * 0.16) + (sides === 'columns' ? cw * 1.1 : aed ? cw * 0.25 : 0) : 0, y1 = H + aw, y2 = y1 + fr, y3 = y2 + ch, L = 2 * (hw + cp * 0.6), pr = top === 'triangle' || top === 'broken' ? L * 0.21 : top === 'segment' || top === 'swan' ? L * 0.17 : 0;
  const bal = v.balcony ?? 'none', out = bal === 'stone' ? 0.75 : bal === 'iron' ? 0.55 : 0, bw = a + aw + (bal === 'stone' ? 0.35 : 0.2);
  const o: Opening = { stamp: null as unknown as Stamp, hole, w: W, h: H, half: Math.max(hung ? hw + cp : a + aw, bal === 'stone' || bal === 'iron' ? bw : 0), top: hung ? y3 + pr + (pr ? L * 0.03 : 0) : top === 'key' || frame === 'fan' ? H + aw * 1.4 : H + aw, foot: bal === 'stone' ? -0.7 : bal === 'iron' ? -0.18 : sill === 'apron' ? -0.8 : sill === 'brackets' ? -0.4 : sill === 'sill' ? -0.16 : 0, win: v };
  o.stamp = once(w, 'win' + JSON.stringify(v) + lod + tag(d.trim) + tag(d.wood) + tag(d.iron) + tag(d.pane), (s) => {
    const F = HERE, { trim, wood, iron, pane } = d, closed = fill !== 'door';
    if (lod < 1) { // seen from over the roofs: a true hole, a flat frame about it, a sill, a hood
      s.use(trim).sweep(F, line, [[0, 0], [0, -deep]], closed); s.use(fill === 'door' ? wood : fill === 'open' ? look(PANE, '#15181a') : fill === 'blind' ? trim : pane).wall(F, line, [], -deep); s.use(trim); if (aw) s.sweep(F, line, [[aw, p], [0, p]], closed); if (aw || hung) s.block(F, -a - aw, a + aw, H + aw - (hung ? 0 : 0.02), H + aw + (hung ? fr + ch : 0.02), hung ? cp * 0.8 : p); if (sill !== 'none' && fill !== 'door') s.block(F, -a - aw, a + aw, -0.13, 0, p * 2);
      if (pr) s.flat([F.at(-hw, y3, cp * 0.5), F.at(hw, y3, cp * 0.5), F.at(0, y3 + pr, cp * 0.5)]); return; }
    // the wall's own thickness, and what fills the hole
    s.use(trim); s.sweep(F, line, [[0, 0], [0, -deep]], closed);
    if (fill === 'blind') { s.use(trim).wall(F, line, [], -Math.min(deep, 0.15)); }
    else if (fill === 'open') { s.use(look(PANE, '#15181a')).wall(F, line, [], -deep - 0.02); }
    else if (fill === 'door') doorLeaf(s, W, H, head, line, deep, d, lod);
    else {
      s.use(pane).wall(F, line, [], -deep); const f = clamp(W * 0.055, 0.045, 0.11), z = -deep, up = (u: number): number => { if (head === 'flat') return H; if (head === 'round') return H - a + Math.sqrt(Math.max(0, a * a - u * u)); let m = 0; for (let i = 0; i + 1 < line.length; i++) { const p0 = line[i], p1 = line[i + 1]; if ((p0[0] - u) * (p1[0] - u) <= 0 && Math.abs(p0[0] - p1[0]) > 1e-6) m = Math.max(m, mix(p0[1], p1[1], (u - p0[0]) / (p1[0] - p0[0]))); } return m; }, bar = (u0: number, u1: number, v0: number, v1: number, t: number): void => { if (lod > 1) s.block(F, u0, u1, v0, v1, z + t, z); else s.flat([F.at(u0, v0, z + t), F.at(u1, v0, z + t), F.at(u1, v1, z + t), F.at(u0, v1, z + t)]); };
      const cross = fill === 'cross', stone = cross ? trim : wood; if (fill !== 'plain') { s.use(stone); s.sweep(F, line, lod > 1 ? [[0, z + 0.07], [-f, z + 0.07], [-f, z]] : [[0, z + 0.05], [-f, z + 0.05]], true); }
      if (lod > 0 && fill !== 'plain') {
        const ys = eastern ? H - W * 0.62 : head === 'round' ? H - a : cross ? H * 0.62 : fill === 'french' ? H * 0.76 : fill === 'casement' ? H * 0.68 : fill === 'sash' ? H * 0.5 : 0, g = f * 0.34, cols = v.cols ?? (W > 1.5 ? 4 : W > 1 ? 3 : 2), rows = v.rows ?? Math.max(2, Math.round(H / (fill === 'sash' ? 0.55 : 0.62)));
        s.use(stone);
        if (fill === 'glazed' || fill === 'lattice') { const c = v.cols ?? Math.max(2, Math.round(W / 0.9)); for (let i = 1; i < c; i++) { const u = -a + (W * i) / c; bar(u - f * 0.45, u + f * 0.45, 0, up(u), 0.09); } for (let i = 1; i < rows; i++) { const y = (H * i) / rows, e = head === 'round' && y > H - a ? Math.sqrt(Math.max(0, a * a - (y - H + a) ** 2)) : a; bar(-e, e, y - f * 0.35, y + f * 0.35, 0.07); } }
        else if (fill === 'louver') { const m = Math.round(H / 0.22); for (let i = 0; i < m; i++) { const y = (H * (i + 0.5)) / m, e = up(0) - y < rise ? Math.sqrt(Math.max(0, a * a - (y - H + a) ** 2)) : a; s.flat([F.at(-e, y - 0.08, z + 0.14), F.at(e, y - 0.08, z + 0.14), F.at(e, y + 0.06, z + 0.02), F.at(-e, y + 0.06, z + 0.02)]); } }
        else {
          const ty = ys || H; if (ys) bar(-a, a, ys - f * (cross ? 0.9 : 0.6), ys + f * (cross ? 0.9 : 0.6), cross ? 0.16 : 0.09);
          if (fill === 'french' || fill === 'casement' || cross) { bar(-f * 0.75, f * 0.75, 0, head === 'round' ? ty : H, cross ? 0.16 : 0.085); if (cross) s.use(wood); const r = Math.max(2, Math.round(ty / (cross ? 0.45 : 0.62))); for (let i = 1; i < r; i++) for (const e of [-1, 1]) bar(e < 0 ? -a + f : f * 0.7, e < 0 ? -f * 0.7 : a - f, (ty * i) / r - g * 0.5, (ty * i) / r + g * 0.5, 0.05); if (W > 1.3) for (const e of [-1, 1]) bar(e * a * 0.52 - g / 2, e * a * 0.52 + g / 2, 0, ty, 0.05); }
          else { for (let i = 1; i < cols; i++) { const u = -a + (W * i) / cols; bar(u - g / 2, u + g / 2, 0, head === 'round' ? ty : up(u), 0.05); } const r = Math.max(2, Math.round(rows)); for (let i = 1; i < r; i++) if (Math.abs((H * i) / r - ys) > 0.12 && ((H * i) / r < ty || head !== 'round')) bar(-a, a, (H * i) / r - g / 2, (H * i) / r + g / 2, 0.05); }
          if (head === 'round') for (const q of W > 1.3 ? [-0.32, 0, 0.32].map((k) => k * Math.PI) : [0]) { const c = Math.sin(q), e = Math.cos(q), n2 = f * 0.25; s.flat([F.at(-n2 * e, ys + n2 * c, z + 0.06), F.at(n2 * e, ys - n2 * c, z + 0.06), F.at(c * a * 0.95 + n2 * e, ys + e * a * 0.95 - n2 * c, z + 0.06), F.at(c * a * 0.95 - n2 * e, ys + e * a * 0.95 + n2 * c, z + 0.06)]); }
        }
      }
    }
    // its surround
    s.use(trim);
    if (frame === 'plain') s.sweep(F, line, [[aw, 0], [aw, p], [0, p], [0, 0]]);
    else if (frame === 'moulded') s.sweep(F, line, lod > 1 ? [[aw, 0], [aw, p * 1.25], [aw * 0.8, p * 1.25], [aw * 0.66, p * 0.85], [aw * 0.62, p * 0.7], [aw * 0.12, p * 0.55], [0, p * 0.4], [0, 0]] : [[aw, 0], [aw, p * 1.2], [aw * 0.7, p * 0.8], [0, p * 0.5], [0, 0]]);
    if (frame !== 'none' && frame !== 'fan') for (const e of [-1, 1]) s.flat(e < 0 ? [F.at(-a - aw, 0, 0), F.at(-a, 0, 0), F.at(-a, 0, p), F.at(-a - aw, 0, p)] : [F.at(a, 0, 0), F.at(a + aw, 0, 0), F.at(a + aw, 0, p), F.at(a, 0, p)]);
    if (frame === 'gibbs' || frame === 'fan') { // blocks up the jambs, long and short, and a fan of voussoirs over the head
      const y0 = H - rise, k = Math.max(3, Math.round(y0 / 0.42)), q = Math.max(p, 0.07); if (frame === 'gibbs') for (let i = 0; i < k; i++) for (const e of [-1, 1]) { const x = aw * (i % 2 ? 0.75 : 1.35); s.block(F, e < 0 ? -a - x : a, e < 0 ? -a : a + x, (y0 * i) / k + 0.012, (y0 * (i + 1)) / k - 0.012, q); }
      if (head !== 'flat') { const m = lod > 1 ? 9 : 7, R = head === 'round' ? a : (a * a + rise * rise) / (2 * rise), A = Math.asin(Math.min(1, a / R)), cy = H - R; for (let i = 0; i < m; i++) { const q0 = -A + (2 * A * (i + 0.04)) / m, q1 = -A + (2 * A * (i + 0.96)) / m, mid = i === (m - 1) / 2, r1 = R + aw * (mid ? 1.7 : i % 2 ? 1.05 : 1.35), P = (g: number, r: number): P2 => [Math.sin(g) * r, cy + Math.cos(g) * r]; plate(s, F, [P(q0, R), P((q0 + q1) / 2, R), P(q1, R), P(q1, r1), P(q0, r1)], mid ? q * 1.7 : q); } }
      else { const m = 5, h1 = aw * 1.6; for (let i = 0; i < m; i++) { const t0 = -1 + (2 * (i + 0.03)) / m, t1 = -1 + (2 * (i + 0.97)) / m, mid = i === 2; plate(s, F, [[t0 * a, H], [t1 * a, H], [t1 * (a + h1 * 0.42), H + h1 * (mid ? 1.15 : 1)], [t0 * (a + h1 * 0.42), H + h1 * (mid ? 1.15 : 1)]], mid ? q * 1.7 : q); } }
    }
    if (top === 'key') { const k = clamp(W * 0.11, 0.09, 0.24); plate(s, F, [[-k * 0.8, H - 0.01], [k * 0.8, H - 0.01], [k * 1.25, H + aw * 1.35], [-k * 1.25, H + aw * 1.35]], p * 2.2); if (v.carve && lod > 1) s.put(figureHead(s, k * 1.1, trim), F, 0, H + aw * 0.5, p * 2); }
    if (top === 'lintel') s.block(F, -a - aw, a + aw, H + (frame === 'none' ? 0 : aw), H + aw + Math.max(0.12, W * 0.14), p * 1.3);
    if (hung) {
      const lev = (n: number): P2[] => [[0, 0], [cp * 0.2, 0], ...curve([cp * 0.24, ch * 0.1], [cp * 0.4, ch * 0.32], 'out', n), [cp * 0.82, ch * 0.38], [cp * 0.82, ch * 0.7], ...curve([cp * 0.84, ch * 0.72], [cp, ch * 0.96], 's', n), [cp, ch], [0, ch + (pr ? 0 : cp * 0.12)]];
      s.block(F, -hw + (aed ? cw * 0.4 : 0), hw - (aed ? cw * 0.4 : 0), y1, y2, p * 0.7 + (sides === 'columns' ? cw * 0.9 : aed ? cw * 0.2 : 0), 0, 0, true);
      const sec = lev(lod > 1 ? 2 : 1), sec2 = sec.map((q): P2 => [q[0], q[1]]); s.course([[-hw, 0], [-hw, 0.001], [hw, 0.001], [hw, 0]], y2, sec2, false);
      if (v.carve && lod > 1) s.put(shield(s, Math.min(fr * 0.8, W * 0.12), trim), F, 0, y1 + fr * 0.5, p);
      if (pr) pediment(s, F, -hw - cp, hw + cp, y3, trim, { kind: top as PedimentWay['kind'], rise: pr, out: cp, t: ch * 0.75, relief: v.carve ? 'arms' : 'none', at: aed ? cw * 0.2 : p * 0.5 });
      if (sides === 'consoles') for (const e of [-1, 1]) s.put(console_(s, Math.min(H * 0.24, cw * 3.4), cp * 0.8, cw * 0.8, trim), F, e * (a + aw + cw * 0.5), y2, 0);
      if (aed) { const c = sides === 'columns' ? column(s, order, y1, trim, { half: false, lod: Math.max(0, lod - 1) as 0 | 1 }) : pilaster(s, order, y1, trim, { lod: Math.max(0, lod - 1) as 0 | 1 }); for (const e of [-1, 1]) { s.put(c, F, e * (a + aw + cw * 0.68), 0, sides === 'columns' ? cw * 0.72 : 0); if (sides === 'columns') s.block(F, e * (a + aw + cw * 0.68) - cw * 0.75, e * (a + aw + cw * 0.68) + cw * 0.75, -Math.max(0.25, W * 0.18), 0, cw * 1.45); } }
    }
    // its foot
    const sw = Math.max(a + aw, aed ? hw : 0) + 0.05;
    if ((sill !== 'none' && fill !== 'door') || aed) { s.course([[-sw, 0], [-sw, 0.001], [sw, 0.001], [sw, 0]], -0.13, [[0, 0], [p * 1.4, 0.03], [p * 2, 0.06], [p * 2, 0.12], [0, 0.13]], false); s.flat([F.at(-a, 0, 0), F.at(a, 0, 0), F.at(a, 0.0, -deep), F.at(-a, 0.0, -deep)]); }
    if (sill === 'brackets') for (const e of [-1, 1]) s.put(console_(s, 0.34, p * 1.9, aw * 0.75, trim), F, e * (a + aw * 0.5), -0.13, 0);
    if (sill === 'apron') { s.block(F, -a - aw * 0.8, a + aw * 0.8, -0.8, -0.13, p * 0.6); s.block(F, -a * 0.72, a * 0.72, -0.68, -0.26, p * 1.1); }
    if (sill === 'guard') { s.use(trim).block(F, -a, a, 0.86, 0.98, p, -0.12); if (lod) s.put(once(s, 'x', () => undefined), F); const m = Math.max(3, Math.round(W / 0.24)), b = baluster(s, 0.86, trim, lod ? 1 : 0); for (let i = 0; i < m; i++) s.put(b, F, -a + ((i + 0.5) * W) / m, 0, -0.02); }
    if (bal === 'iron' || bal === 'grille') { const y0 = 0, z1 = bal === 'iron' ? out : 0.1, B = bal === 'iron' ? bw : a; if (bal === 'iron') { s.use(trim).block(F, -bw, bw, -0.16, 0, out + 0.05); for (const e of [-1, 1]) s.put(console_(s, 0.4, out * 0.75, 0.13, trim), F, e * a * 0.8, -0.16, 0); }
      s.use(iron); const rail = (h: number, t: number): void => { s.block(F, -B, B, h, h + t, z1, z1 - t); if (bal === 'iron') for (const e of [-1, 1]) s.block(F, e * B - (e > 0 ? t : 0), e * B + (e < 0 ? t : 0), h, h + t, z1, 0); }; rail(0.98, 0.045); if (lod) { rail(0.06, 0.03); const m = Math.max(4, Math.round((2 * B) / (lod > 1 ? 0.13 : 0.26))); for (let i = 0; i <= m; i++) { const u = -B + (2 * B * i) / m; s.flat([F.at(u - 0.011, y0, z1), F.at(u + 0.011, y0, z1), F.at(u + 0.011, 0.98, z1), F.at(u - 0.011, 0.98, z1)]); s.flat([F.at(u + 0.011, y0, z1), F.at(u + 0.011, y0, z1 - 0.022), F.at(u + 0.011, 0.98, z1 - 0.022), F.at(u + 0.011, 0.98, z1)]); } if (bal === 'iron') for (let i = 1; i < 4; i++) for (const e of [-1, 1]) s.block(F, e * B - 0.011, e * B + 0.011, 0, 0.98, (out * i) / 4 + 0.011, (out * i) / 4 - 0.011); if (lod > 1) for (let i = 0; i < Math.round((2 * B) / 0.5); i++) { const n = Math.round((2 * B) / 0.5), u = -B + ((i + 0.5) * 2 * B) / n; s.tube(Array.from({ length: 9 }, (_, k): P3 => F.at(u + Math.cos((k * TAU) / 8) * 0.15, 0.52 + Math.sin((k * TAU) / 8) * 0.2, z1 + 0.005)), 0.012, 3, false); } } }
    if (bal === 'stone') { s.use(trim).block(F, -bw, bw, -0.2, 0, out + 0.06); s.block(F, -bw + 0.05, bw - 0.05, -0.28, -0.2, out); const m = Math.max(2, Math.round((2 * bw) / 1.1)); for (let i = 0; i < m; i++) s.put(console_(s, 0.55, out * 0.85, 0.2, trim), F, mix(-bw + 0.22, bw - 0.22, i / (m - 1)), -0.28, 0); balustrade(s, [[-bw, 0], [-bw, out], [bw, out], [bw, 0]], 0, 0.92, trim, { closed: false, pier: 9, lod: Math.min(1, lod) as 0 | 1, t: 0.16, inset: 0.12 }); }
    if (v.shutters && lod) { s.use(v.shutters); const sw2 = a * 0.98; for (const e of [-1, 1]) { const u0 = e < 0 ? -a - aw - sw2 : a + aw; s.block(F, u0, u0 + sw2, 0, H, 0.05); if (lod > 1) for (const [y0, y4] of [[0.06, 0.46], [0.52, 0.94]]) { const m = Math.round(((y4 - y0) * H) / 0.16); for (let i = 0; i < m; i++) { const y = H * y0 + ((y4 - y0) * H * i) / m; s.flat([F.at(u0 + 0.07, y, 0.075), F.at(u0 + sw2 - 0.07, y, 0.075), F.at(u0 + sw2 - 0.07, y + 0.13, 0.052), F.at(u0 + 0.07, y + 0.13, 0.052)]); } } } }
  });
  return o;
}
const figureHead = (s: Work, r: number, stone: Look): Stamp => once(s, `mask${r.toFixed(2)}${tag(stone)}`, (q) => { q.use(stone).lathe(0, 0, 0, [[0.001, -r * 1.2], [r * 0.5, -r * 1.05], [r * 0.85, -r * 0.4], [r * 0.95, r * 0.2], [r * 0.7, r * 0.85], [0.001, r * 1.1]], 8, { flat: false, from: 0, to: Math.PI }); });
function doorLeaf(s: Work, W: number, H: number, head: Win['head'], line: readonly P2[], deep: number, d: Dress, lod: number): void {
  const F = HERE, a = W / 2, yd = head !== 'flat' && head !== 'segment' && head !== 'round' ? H - W * 0.62 : head === 'round' ? H - a : head === 'segment' ? H * 0.8 : H > 3 ? H * 0.78 : H, z = -deep; s.use(d.pane).wall(F, line, [], z); s.use(d.wood);
  s.block(F, -a, a, 0, yd - 0.06, z + 0.05, z); s.block(F, -a, a, yd - 0.1, yd + 0.04, z + 0.13, z);
  if (lod > 0) { const two = W > 1.25 ? [-1, 1] : [0]; for (const e of two) { const u0 = e === 0 ? -a + 0.12 : e < 0 ? -a + 0.12 : 0.07, u1 = e === 0 ? a - 0.12 : e < 0 ? -0.07 : a - 0.12; for (const [y0, y1] of [[0.06, 0.3], [0.35, 0.72], [0.77, 0.94]]) { s.block(F, u0, u1, yd * y0, yd * y1, z + 0.075, z + 0.04, 0); if (lod > 1) s.block(F, u0 + 0.09, u1 - 0.09, yd * y0 + 0.09, yd * y1 - 0.09, z + 0.1, z + 0.07); } } s.block(F, -0.035, 0.035, 0, yd - 0.1, z + 0.095, z);
    if (yd < H - 0.3) { const n = W > 1.6 ? 5 : 3; if (head === 'round') for (let i = 1; i < n + 1; i++) { const q = -Math.PI / 2 + (Math.PI * i) / (n + 1), c = Math.sin(q), e = Math.cos(q); s.flat([F.at(-0.02 * e, yd + 0.02 * c, z + 0.05), F.at(0.02 * e, yd - 0.02 * c, z + 0.05), F.at(c * a + 0.02 * e, yd + e * a - 0.02 * c, z + 0.05), F.at(c * a - 0.02 * e, yd + e * a + 0.02 * c, z + 0.05)]); } else for (let i = 1; i < n; i++) { const u = -a + (W * i) / n; s.block(F, u - 0.02, u + 0.02, yd, H * (head === 'segment' ? 0.96 : 1), z + 0.05, z); } } }
}
/** Cuts a stretch of wall (u0..u1, y0..y1) for its openings, each at u (its middle) and y (its sill), and sets them in. Several may stand over one another. */
export function pierce(w: Work, F: Face, u0: number, u1: number, y0: number, y1: number, list: readonly { u: number; y: number; o: Opening }[], wall: Look, out = 0): void {
  const q = [...list].sort((a, b) => a.u - b.u), cols: (typeof q)[] = []; for (const p of q) { const c = cols[cols.length - 1]; if (c && c.some((e) => Math.abs(e.u - p.u) < (e.o.w + p.o.w) / 2 + 0.05)) c.push(p); else cols.push([p]); }
  w.use(wall); let a = u0;
  cols.forEach((c, i) => { const right = Math.max(...c.map((p) => p.u + p.o.w / 2)), next = cols[i + 1], b = next ? (right + Math.min(...next.map((p) => p.u - p.o.w / 2))) / 2 : u1; w.wall(F, [[a, y0], [b, y0], [b, y1], [a, y1]], c.map((p) => { const yb = p.y <= y0 + 0.02 ? y0 + 0.004 - p.y : 0; return p.o.hole.map((h): P2 => [h[0] + p.u, Math.max(h[1], yb) + p.y]); }), out); a = b; });
  if (!cols.length) w.wall(F, [[u0, y0], [u1, y0], [u1, y1], [u0, y1]], [], out);
  for (const p of list) w.put(p.o.stamp, F, p.u, p.y, out);
}

// ---- strong walls ----------------------------------------------------------------------------------------------------------------------------------------------------------------
export interface Gap { u0: number; u1: number; y0: number; y1: number; /** so much of its top is a round head */ round?: boolean }
/** Bands of ashlar with deep joints between, before a wall; they stop at the gaps. `cut` upright joints too, so far apart. */
export function rustic(w: Work, F: Face, u0: number, u1: number, y0: number, y1: number, gaps: readonly Gap[], stone: Look, o: { h?: number; out?: number; joint?: number; cut?: number } = {}): void {
  const n = Math.max(1, Math.round((y1 - y0) / ((o.h ?? 0.45) * (w.fine > 1 ? 1 : 1.6)))), k = (y1 - y0) / n, out = o.out ?? 0.07, j = o.joint ?? 0.05; w.use(stone);
  for (let i = 0; i < n; i++) { const a = y0 + i * k + j / 2, b = y0 + (i + 1) * k - j / 2, cuts = gaps.filter((g) => g.y0 < b - 0.02 && g.y1 > a + 0.02).map((g): P2 => { const r = (g.u1 - g.u0) / 2, m = (g.u0 + g.u1) / 2, e = g.round && a > g.y1 - r ? Math.sqrt(Math.max(0, r * r - (a - g.y1 + r) ** 2)) : r; return [m - e, m + e]; }).sort((p, q) => p[0] - q[0]);
    let x = u0; for (const c of [...cuts, [u1, u1] as P2]) { if (c[0] - x > 0.12) { const m = o.cut && w.fine > 1 ? Math.max(1, Math.round((c[0] - x) / o.cut)) : 1; for (let q = 0; q < m; q++) w.block(F, x + ((c[0] - x) * q) / m + (q ? j / 2 : 0), x + ((c[0] - x) * (q + 1)) / m - (q < m - 1 ? j / 2 : 0), a, b, out); } x = Math.max(x, c[1]); } }
}
/** Long and short blocks up the outer corner b of the walls a→b→c. */
export function quoins(w: Work, a: P2, b: P2, c: P2, y0: number, y1: number, stone: Look, o: { h?: number; long?: number; out?: number } = {}): void {
  const h = o.h ?? 0.42, n = Math.max(2, Math.round((y1 - y0) / h)), k = (y1 - y0) / n, L = o.long ?? 0.75, out = o.out ?? 0.06, l0 = Math.hypot(a[0] - b[0], a[1] - b[1]), l1 = Math.hypot(c[0] - b[0], c[1] - b[1]), on = (p: P2, l: number, d: number): P2 => [b[0] + ((p[0] - b[0]) * Math.min(d, l * 0.48)) / l, b[1] + ((p[1] - b[1]) * Math.min(d, l * 0.48)) / l]; if (l0 < 0.3 || l1 < 0.3) return;
  w.use(stone); for (let i = 0; i < n; i++) { const e = i % 2 ? [L, L * 0.62] : [L * 0.62, L]; w.course([on(a, l0, e[0]), b, on(c, l1, e[1])], y0 + i * k, [[0, 0.015], [out, 0.015], [out, k - 0.015], [0, k - 0.015]], false); }
}

// ---- balustrades, arcades -----------------------------------------------------------------------------------------------------------------------------------------------------------
export const baluster = (w: Work, h: number, stone: Look, lod: number): Stamp => once(w, `balu${h.toFixed(2)}${lod}${tag(stone)}`, (s) => { const r = h * 0.115, F = HERE; s.use(stone); if (lod < 1) { s.block(F, -r * 0.8, r * 0.8, 0, h, r * 0.8, -r * 0.8, 0, false); return; } const L = (q: P2[]): P2[] => q.map((p): P2 => [p[0] * r, p[1] * h]); s.lathe(0, 0, 0, L(lod > 1 ? [[1, 0], [1, 0.08], [0.55, 0.13], [0.62, 0.17], [1.02, 0.31], [0.95, 0.42], [0.5, 0.68], [0.48, 0.8], [0.8, 0.84], [0.8, 0.88], [1, 0.92], [1, 1]] : [[0.95, 0], [0.95, 0.1], [0.55, 0.15], [1, 0.33], [0.48, 0.72], [0.9, 0.92], [0.9, 1]]), lod > 1 ? 8 : 6, { flat: false }); });
/** A balustrade along a line (or closed round), its foot at y, `h` high: plinth, turned balusters, rail, a pier at every corner and about every `pier` metres; `on(F, u, y)` may set something on each pier. */
export function balustrade(w: Work, line: readonly P2[], y: number, h: number, stone: Look, o: { closed?: boolean; pier?: number; lod?: 0 | 1 | 2; t?: number; /** how far in from the line its middle runs */ inset?: number; step?: number; solid?: boolean; /** which stretches have turned balusters; the others get square ones */ turned?: (F: Face) => boolean; on?: (F: Face, u: number, y: number, k: number) => void } = {}): void {
  const closed = o.closed ?? true, t = o.t ?? h * 0.26, inset = o.inset ?? t / 2, lod = o.lod ?? w.fine, pw = t * 1.25, f = h * 0.17, r = h * 0.15, B1 = baluster(w, h - f - r, stone, lod), B0 = o.turned ? baluster(w, h - f - r, stone, 0) : B1; let k = 0;
  const es = edges(line, closed);
  es.forEach((e, i) => { const G = e.F.move(0, 0, -inset), n = Math.max(1, Math.round(e.l / (o.pier ?? 3.6))); if (e.l < 0.25) return; const a = e.c0 ? inset : -inset, b = e.l - (e.c1 ? inset : -inset);
    w.use(stone); w.block(G, a, b, y, y + f, t / 2, -t / 2); w.string(G, a, b, y + h - r, [[t * 0.4, 0], [t * 0.62, r * 0.35], [t * 0.62, r * 0.85], [t * 0.5, r], [-t * 0.5, r], [-t * 0.62, r * 0.85], [-t * 0.62, r * 0.35], [-t * 0.4, 0], [t * 0.4, 0]], false); w.flat([G.at(a, y + f, -t / 2), G.at(a, y + f, t / 2), G.at(b, y + f, t / 2), G.at(b, y + f, -t / 2)]); if (o.solid || lod < 1) w.block(G, a, b, y + f, y + h - r, t * 0.3, -t * 0.3, 0, false), w.flat([G.at(b, y + f, -t * 0.3), G.at(a, y + f, -t * 0.3), G.at(a, y + h - r, -t * 0.3), G.at(b, y + h - r, -t * 0.3)]);
    for (let j = 0; j <= n; j++) { const u = mix(a, b, j / n); if (j < n || (!closed && i === es.length - 1)) { w.use(stone); w.block(G, u - pw / 2, u + pw / 2, y, y + h + 0.03, pw / 2 + 0.01, -pw / 2 - 0.01, 0, false); w.flat([G.at(u + pw / 2, y, -pw / 2 - 0.01), G.at(u - pw / 2, y, -pw / 2 - 0.01), G.at(u - pw / 2, y + h + 0.03, -pw / 2 - 0.01), G.at(u + pw / 2, y + h + 0.03, -pw / 2 - 0.01)]); o.on?.(G, u, y + h + 0.03, k++); }
      if (j < n && !o.solid && lod > 0) { const u1 = mix(a, b, (j + 1) / n), g = u1 - u - pw, m = Math.max(1, Math.round(g / (o.step ?? h * 0.31))); for (let q = 0; q < m; q++) w.put(!o.turned || o.turned(G) ? B1 : B0, G, u + pw / 2 + ((q + 0.5) * g) / m, y + f, 0); } } });
}
export interface ArcadeWay { n: number; /** the arches' clear width; else the piers take a third of a bay */ wide?: number; h: number; deep?: number; head?: 'round' | 'segment' | 'flat'; key?: boolean; /** a passage behind, so deep, with a wall at its back */ room?: number; back?: (F: Face, u: number, i: number) => void; trim: Look; impost?: boolean; /** arches stand on columns, not on piers */ columns?: Order; sill?: number }
/** A row of arches in a wall from u0 to u1, y0 to y1; h the clear height of an arch. Gives the middles of its bays. */
export function arcade(w: Work, F: Face, u0: number, u1: number, y0: number, y1: number, wall: Look, o: ArcadeWay): number[] {
  const n = o.n, bay = (u1 - u0) / n, W = o.wide ?? bay * 0.64, deep = o.deep ?? Math.min(0.8, bay * 0.18), head = o.head ?? 'round', line = headLine(W, o.h, head, w.fine > 1 ? 16 : w.fine ? 10 : 5), at = Array.from({ length: n }, (_, i) => u0 + (i + 0.5) * bay), aw = Math.min((bay - W) * 0.36, W * 0.13), ys = head === 'round' ? o.h - W / 2 : o.h - (head === 'segment' ? W * 0.13 : 0), base = o.sill ?? 0;
  for (const u of at) { w.use(wall).wall(F, [[u - bay / 2, y0], [u + bay / 2, y0], [u + bay / 2, y1], [u - bay / 2, y1]], [line.map((p): P2 => [p[0] + u, y0 + Math.max(p[1], base || 0.004)])]); }
  const S = once(w, `arc${[n, W, o.h, deep, bay].map((v) => v.toFixed(2))}${head}${o.key}${o.impost}${base}${tag(wall)}${tag(o.trim)}`, (s) => { s.use(wall); s.sweep(HERE, line.map((p): P2 => [p[0], Math.max(p[1], base)]), [[0, 0], [0, -deep]], base > 0); s.use(o.trim); if (head !== 'flat') s.sweep(HERE, line.slice(1, -1), s.fine > 1 ? [[aw, 0], [aw, 0.09], [aw * 0.75, 0.09], [aw * 0.65, 0.055], [0, 0.04], [0, 0]] : [[aw, 0], [aw, 0.08], [0, 0.04], [0, 0]]); if (o.impost !== false && head !== 'flat') for (const e of [-1, 1]) { const q = bay / 2 - W / 2 - 0.02, a = e < 0 ? -W / 2 - Math.min(q, aw * 1.6) : W / 2, b = e < 0 ? -W / 2 : W / 2 + Math.min(q, aw * 1.6); s.string(HERE, a, b, ys - 0.24, [[0, 0], [0.05, 0.02], [0.07, 0.12], [0.11, 0.17], [0.11, 0.24], [0, 0.24]]); } if (o.key !== false && head !== 'flat') { const k = clamp(W * 0.07, 0.1, 0.22); plate(s, HERE, [[-k * 0.8, o.h - 0.01], [k * 0.8, o.h - 0.01], [k * 1.3, o.h + aw * 1.5], [-k * 1.3, o.h + aw * 1.5]], 0.17); } });
  for (const u of at) w.put(S, F, u, y0, 0);
  if (o.room) { const z = -deep, b = -deep - o.room, G = F.move(0, 0, b); w.use(wall); // the inner side of the piers, floor, ceiling, back
    w.flat([F.at(u0, y0 + 0.01, z), F.at(u1, y0 + 0.01, z), F.at(u1, y0 + 0.01, b), F.at(u0, y0 + 0.01, b)]); w.flat([F.at(u0, y1 - 0.05, b), F.at(u1, y1 - 0.05, b), F.at(u1, y1 - 0.05, z), F.at(u0, y1 - 0.05, z)]); w.flat([F.at(u0, y0, z), F.at(u0, y0, b), F.at(u0, y1, b), F.at(u0, y1, z)]); w.flat([F.at(u1, y0, b), F.at(u1, y0, z), F.at(u1, y1, z), F.at(u1, y1, b)]);
    if (o.back) at.forEach((u, i) => o.back!(G, u, i)); else w.wall(G, [[u0, y0], [u1, y0], [u1, y1], [u0, y1]]); }
  return at;
}

// ---- on the roof ------------------------------------------------------------------------------------------------------------------------------------------------------------------
/** A dormer: its front at o 0, its sill at y 0; `back` how far its cheeks run into the roof. */
export function dormer(w: Work, v: { w: number; h: number; back: number; head?: 'triangle' | 'segment' | 'round' | 'flat' | 'eye'; stone: Look; roof: Look; dress: Dress; carve?: boolean; fill?: Win['fill'] }): Stamp {
  const head = v.head ?? 'triangle';
  return once(w, `dorm${[v.w, v.h, v.back].map((q) => q.toFixed(2))}${head}${v.fill}${tag(v.stone)}${tag(v.roof)}${tag(v.dress.wood)}`, (s) => {
    const F = HERE, a = v.w / 2, c = v.w * 0.24, A = a + c, H = v.h, L: P2[] = head === 'round' || head === 'eye' ? headLine(2 * A, H + c + A * 0.35, 'segment', 12).slice(1, -1) : [[-A, H + c], [A, H + c]];
    if (head === 'eye') { const n = s.fine > 1 ? 16 : 8, r = Math.min(a, H / 2), ring = (k: number): P2[] => Array.from({ length: n }, (_, i): P2 => [Math.sin((TAU * i) / n) * k, H / 2 + Math.cos((TAU * i) / n) * k]); s.use(v.stone).wall(F, ring(r + c * 1.1), [ring(r)]); s.sweep(F, ring(r), [[c * 1.1, -v.back * 0.7], [c * 1.1, 0.0], [c * 0.8, 0.12], [c * 0.2, 0.12], [0, 0.03], [0, -0.18]], true); s.use(v.dress.pane).wall(F, ring(r), [], -0.18); s.use(v.dress.wood); s.block(F, -0.03, 0.03, H / 2 - r, H / 2 + r, -0.12, -0.18); s.block(F, -r, r, H / 2 - 0.03, H / 2 + 0.03, -0.12, -0.18); return; }
    const o = opening(s, { w: v.w, h: H, head: head === 'round' ? 'segment' : 'flat', frame: 'none', sill: 'none', fill: v.fill ?? 'casement', deep: 0.16 }, v.dress), eave = H + c * 0.7; pierce(s, F, -A, A, -0.3, eave, [{ u: 0, y: 0, o }], v.stone); s.use(v.stone); for (const e of [-1, 1]) s.block(F, e * (a + c * 0.5) - c * 0.32, e * (a + c * 0.5) + c * 0.32, -0.3, eave, 0.05); s.string(F, -A - 0.05, A + 0.05, -0.34, [[0, 0], [0.1, 0.02], [0.1, 0.12], [0, 0.14]]);
    s.use(v.roof); s.flat([F.at(-A, -0.3, -v.back), F.at(-A, -0.3, 0), F.at(-A, eave, 0), F.at(-A, eave, -v.back)]); s.flat([F.at(A, -0.3, 0), F.at(A, -0.3, -v.back), F.at(A, eave, -v.back), F.at(A, eave, 0)]);
    const cp = 0.16, E = A + cp, t = Math.max(0.12, v.w * 0.11); s.use(v.stone).course([[-A, 0], [-A, 0.001], [A, 0.001], [A, 0]], eave, [[0, 0], [cp * 0.4, t * 0.3], [cp * 0.9, t * 0.5], [cp, t], [0, t]], false); const y0 = eave + t; if (head !== 'flat') for (const e of [-1, 1]) { const k = [F.at(e * A, eave, -v.back), F.at(e * A, eave, 0), F.at(e * E, y0 + t * 0.7, 0), F.at(e * E, y0 + t * 0.7, -v.back * 1.25)]; s.use(v.stone).flat(e < 0 ? k : k.reverse()); }
    if (head === 'flat') { s.use(v.roof).flat([F.at(-E, y0, cp), F.at(E, y0, cp), F.at(E, y0 + 0.1, -v.back), F.at(-E, y0 + 0.1, -v.back)]); return; }
    const rise = head === 'triangle' ? E * 0.5 : E * 0.42; pediment(s, F, -E, E, y0, v.stone, { kind: head === 'triangle' ? 'triangle' : 'segment', rise, out: cp, t: t * 0.7, relief: v.carve ? 'arms' : 'none' });
    const n = head === 'triangle' ? 2 : 6, top = Array.from({ length: n + 1 }, (_, i): P2 => { const x = i / n, R = (4 * E * E) / (8 * rise) + rise / 2; return [mix(-E, E, x), y0 + t * 0.7 + (head === 'triangle' ? rise * (1 - Math.abs(2 * x - 1)) : Math.sqrt(R * R - ((x - 0.5) * 2 * E) ** 2) - R + rise)]; }); s.use(v.roof); for (let i = 0; i < n; i++) s.flat([F.at(top[i][0], top[i][1], 0), F.at(top[i + 1][0], top[i + 1][1], 0), F.at(top[i + 1][0], top[i + 1][1], -v.back * 1.25), F.at(top[i][0], top[i][1], -v.back * 1.25)]); void L;
  });
}
/** A chimney stack from y 0 up: along u `wide`, `deep` thick, with a cap and pots. */
export function chimney(w: Work, wide: number, deep: number, h: number, wall: Look, trim: Look, pots = true): Stamp {
  return once(w, `chim${[wide, deep, h].map((q) => q.toFixed(2))}${pots}${tag(wall)}${tag(trim)}`, (s) => { const r = ([[-1, -1], [-1, 1], [1, 1], [1, -1]] as P2[]).map((p): P2 => [(p[0] * wide) / 2, (p[1] * deep) / 2]); s.use(wall).prism(r, 0, h, false); s.use(trim); s.course(r, h * 0.62, [[0, 0], [0.05, 0.02], [0.05, 0.1], [0, 0.12]]); s.course(r, h - 0.34, [[0, 0], [0.06, 0.05], [0.06, 0.12], [0.13, 0.18], [0.13, 0.32], [-0.1, 0.36]]); s.lid([r], h + 0.02); if (pots) { const n = Math.max(1, Math.round(wide / 0.45)); s.use(look(STONE, '#a5664a')); for (let i = 0; i < n; i++) s.lathe(-wide / 2 + ((i + 0.5) * wide) / n, h, 0, [[0.13, 0], [0.1, 0.45], [0.13, 0.5], [0.08, 0.5]], s.fine > 1 ? 8 : 5, { flat: false }); } });
}
export { shade };
