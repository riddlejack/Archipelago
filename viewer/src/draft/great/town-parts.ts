// WHAT TOWN HALLS, CASTLES AND STATIONS ARE PUT TOGETHER WITH: a body raised storey by storey over whatever crooked outline the map has, its windows in even bays; the roof that
// outline asks for (hipped, gabled, mansard, flat) by the skeleton; gables, dormers, chimneys; towers of any plan with their hats; battlements in the shape of each land, on corbels
// or without. Rings run from left to right as one sees them from outside, courts too, so that every edge is a wall's frame. Heights are over the ground.
import { type Hole as Gap, type Axis, axis, band, corners, onSkin, plain, skin } from './shaft';
import { area, inside, near } from './shape';
import { clamp, Face, look, METAL, mix, PANE, PLASTER, TAU, TILE, WOOD, type Look, type P2, type P3, type Stamp, type Work } from './work';
import { skeleton } from '../houses-skeleton';

export const lengthOf = (a: P2, b: P2): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const DARK = look(PANE, '#2c353b'), GLASS = look(PANE, '#4c5a62'), BLACK = look(METAL, '#25282a');
/** An outline moved out (or in, below zero) by so much. */
export function grow(r: readonly P2[], d: number): P2[] {
  const n = r.length, e = r.map((a, i): P2 => { const b = r[(i + 1) % n], l = lengthOf(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
  return r.map((p, i): P2 => { const a = e[(i + n - 1) % n], b = e[i], k = d / Math.max(0.3, 1 + a[0] * b[0] + a[1] * b[1]); return [p[0] - (a[1] + b[1]) * k, p[1] + (a[0] + b[0]) * k]; });
}
/** A turned rectangle: its middle, the way its front looks out, half width along the front, half depth. Its first edge is the front. */
export const boxAt = (x: number, z: number, nx: number, nz: number, hw: number, hd: number): P2[] => { const ux = nz, uz = -nx, p = (u: number, o: number): P2 => [x + ux * u + nx * o, z + uz * u + nz * o]; return [p(-hw, hd), p(hw, hd), p(hw, -hd), p(-hw, -hd)]; };
/** What of an outline lies on the side n·p >= c. */
export const cut = (r: readonly P2[], nx: number, nz: number, c: number): P2[] => { const o: P2[] = []; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[j], b = r[i], d = a[0] * nx + a[1] * nz - c, e = b[0] * nx + b[1] * nz - c; if (d >= 0 !== e >= 0) { const t = d / (d - e); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } if (e >= 0) o.push(b); } return o.filter((p, i) => lengthOf(p, o[(i + 1) % o.length]) > 0.05); };

// ---- openings -----------------------------------------------------------------------------------------------------------------------------------------
export type Head = 'flat' | 'round' | 'seg' | 'point' | 'horse';
/** The line of an opening from its left foot up and over to its right one. */
export function headLine(head: Head, hw: number, h: number, fine: number, y0 = 0, u0 = 0): P2[] {
  const m = fine > 1 ? 6 : fine ? 4 : 2, L: P2 = [u0 - hw, y0], R: P2 = [u0 + hw, y0]; if (head === 'flat') return [L, [u0 - hw, y0 + h], [u0 + hw, y0 + h], R];
  if (head === 'horse') { const r = hw * 1.12, a0 = -Math.acos(hw / r), c = y0 + h - r; return [L, ...Array.from({ length: m * 2 + 1 }, (_, i): P2 => { const a = Math.PI - a0 - ((Math.PI - 2 * a0) * i) / (2 * m); return [u0 + r * Math.cos(a), c + r * Math.sin(a)]; }), R]; }
  const rise = Math.min(h * 0.75, head === 'round' ? hw : head === 'seg' ? hw * 0.32 : hw * 1.55), s = y0 + h - rise;
  if (head === 'point') { const q = (hw * hw + rise * rise) / (2 * hw), a1 = Math.asin(Math.min(1, rise / q)), l = Array.from({ length: m + 1 }, (_, i): P2 => { const a = (a1 * i) / m; return [q - hw - q * Math.cos(a), s + q * Math.sin(a)]; }); return [L, ...l.map(([u, y]): P2 => [u0 + u, y]), ...l.slice(0, -1).reverse().map(([u, y]): P2 => [u0 - u, y]), R]; }
  const q = (hw * hw + rise * rise) / (2 * rise), a1 = Math.asin(Math.min(1, hw / q)) ; const big = rise > hw * 0.999 ? Math.PI / 2 : a1;
  return [L, ...Array.from({ length: 2 * m + 1 }, (_, i): P2 => { const a = -big + (2 * big * i) / (2 * m); return [u0 + q * Math.sin(a), y0 + h - q + q * Math.cos(a)]; }), R];
}
const topAt = (l: readonly P2[], u: number): number => { let y = 0; for (let i = 0; i + 1 < l.length; i++) { const a = l[i], b = l[i + 1]; if (Math.abs(b[0] - a[0]) > 1e-6 && (a[0] <= u) !== (b[0] <= u)) y = Math.max(y, a[1] + ((b[1] - a[1]) * (u - a[0])) / (b[0] - a[0])); } return y || l[1][1]; };
const across = (l: readonly P2[], y: number): number => { let r = 0; for (let i = 0; i + 1 < l.length; i++) { const a = l[i], b = l[i + 1]; if ((a[1] <= y) !== (b[1] <= y)) r = Math.max(r, a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])); } return r; };
export interface WinSpec {
  /** half its clear width, its height */ hw: number; h: number; head: Head;
  fill: 'sash' | 'cross' | 'lights' | 'door' | 'gate' | 'louver' | 'dark' | 'open' | 'grid';
  /** panes across and up; for `lights` how many arched lights stand side by side */ bars?: readonly [number, number]; trim: Look; sash?: Look;
  /** the surround: how wide, how far out; the glass so far back */ rim?: number; out?: number; deep?: number; sill?: boolean; hood?: 'cornice' | 'tri' | 'arc' | 'drip' | 'key'; shut?: Look; balcony?: boolean;
  /** what the wall round it is of, where it is set on a round or leaning wall */ wall?: Look; /** the glass */ glass?: Look; /** light burns behind it: no */ blind?: boolean;
}
export interface Win { s: WinSpec; hole: P2[]; st: Stamp; /** half of all its width, and its height with its hood */ side: number; top: number }
const extrude = (w: Work, F: Face, q: readonly P2[], front: number, back: number): void => { w.cap(q.map(([u, y]) => F.at(u, y, front))); for (let i = 0, n = q.length; i < n; i++) { const a = q[i], b = q[(i + 1) % n]; w.flat([F.at(b[0], b[1], front), F.at(a[0], a[1], front), F.at(a[0], a[1], back), F.at(b[0], b[1], back)]); } };
/** The same with its own back, for what one sees from behind. q runs counterclockwise as seen from the front. */
export const slab = (w: Work, F: Face, q: readonly P2[], front: number, back: number): void => { extrude(w, F, q, front, back); w.cap(q.map(([u, y]) => F.at(u, y, back)).reverse()); };
/** Makes a window or door once: its frame has the middle of its sill for its origin. */
export function win(w: Work, s: WinSpec): Win {
  const { hw, h } = s, line = headLine(s.head, hw, h, w.fine), door = s.fill === 'door' || s.fill === 'gate', rim = s.rim ?? 0, out = s.out ?? 0, deep = s.deep ?? 0.22, sash = s.sash ?? look(WOOD, '#e4e0d6'), [nx, ny] = s.bars ?? [2, 3], fine = w.fine;
  const st = w.stamp((k) => {
    const F = new Face(0, 0, 1, 0);
    if (s.wall) { const e = 0.14; k.use(s.wall).wall(F, door ? [[-hw - e, 0], ...line, [hw + e, 0], [hw + e, h + e], [-hw - e, h + e]] : [[-hw - e, -e], [hw + e, -e], [hw + e, h + e], [-hw - e, h + e]], door ? [] : [line], 0.015); }
    k.use(s.trim); if (rim && out && fine) k.sweep(F, line, fine > 1 && rim > 0.16 ? [[rim, 0], [rim, out], [rim * 0.45, out], [rim * 0.4, out * 0.6], [0, out * 0.6]] : [[rim, 0], [rim, out], [0, out]], false);
    k.reveal(F, line, rim && out && fine ? (fine > 1 && rim > 0.16 ? out * 0.6 : out) : 0, -deep, 0, !door);
    if (s.sill && fine) k.block(F, -hw - rim - 0.06, hw + rim + 0.06, -0.14, 0.02, out + 0.09, 0, 0.03);
    const y1 = h + (rim || 0.02); if (fine) switch (s.hood) {
      case 'cornice': k.string(F, -hw - rim - 0.12, hw + rim + 0.12, y1 + 0.08, [[0, 0], [0.06, 0], [0.09, 0.08], [0.22, 0.12], [0.22, 0.2], [0, 0.26]]); k.block(F, -hw - rim, hw + rim, y1 - 0.02, y1 + 0.09, 0.05); break;
      case 'tri': { const e = hw + rim + 0.14, t = e * 0.42; k.string(F, -e, e, y1 + 0.06, [[0, 0], [0.08, 0.02], [0.22, 0.08], [0.22, 0.16], [0, 0.18]]); extrude(k, F, [[-e, y1 + 0.24], [e, y1 + 0.24], [0, y1 + 0.24 + t]], 0.07, 0); for (const d of [-1, 1]) k.flat(d < 0 ? [F.at(-e, y1 + 0.2, 0.24), F.at(0, y1 + 0.2 + t, 0.24), F.at(0, y1 + 0.36 + t, 0.24), F.at(-e, y1 + 0.36, 0.24)] : [F.at(0, y1 + 0.2 + t, 0.24), F.at(e, y1 + 0.2, 0.24), F.at(e, y1 + 0.36, 0.24), F.at(0, y1 + 0.36 + t, 0.24)]); k.flat([F.at(-e, y1 + 0.36, 0.24), F.at(0, y1 + 0.36 + t, 0.24), F.at(0, y1 + 0.36 + t, 0), F.at(-e, y1 + 0.36, 0)]); k.flat([F.at(0, y1 + 0.36 + t, 0.24), F.at(e, y1 + 0.36, 0.24), F.at(e, y1 + 0.36, 0), F.at(0, y1 + 0.36 + t, 0)]); break; }
      case 'arc': { const e = hw + rim + 0.12, n = 8, l = Array.from({ length: n + 1 }, (_, i): P2 => { const a = (i / n) * 2 - 1; return [a * e, y1 + 0.2 + e * 0.38 * (1 - a * a)]; }); k.string(F, -e, e, y1 + 0.06, [[0, 0], [0.08, 0.02], [0.2, 0.08], [0.2, 0.14]]); extrude(k, F, [...l].reverse(), 0.06, 0); k.sweep(F, l, [[0.14, 0], [0.14, 0.24], [0, 0.24], [0, 0.05]]); break; }
      case 'drip': { const e = hw + Math.max(rim, 0.08) + 0.04; if (s.head === 'flat') k.sweep(F, [[-e, h * 0.78], [-e, y1 + 0.05], [e, y1 + 0.05], [e, h * 0.78]], [[0.12, 0], [0.12, 0.05], [0.04, 0.13], [0, 0.13], [0, 0]]); else k.sweep(F, line.slice(1, -1), [[rim + 0.14, 0], [rim + 0.14, 0.06], [rim + 0.04, 0.14], [rim, 0.14], [rim, 0]]); break; }
      case 'key': k.block(F, -0.13 - hw * 0.05, 0.13 + hw * 0.05, h - 0.12, h + Math.max(rim, 0.2) + 0.12, out + 0.08, 0); break;
    }
    if (s.balcony && fine) { const e = hw + rim + 0.35; k.block(F, -e, e, -0.3, -0.08, 0.95, 0); for (const u of [-e + 0.25, e - 0.25]) k.block(F, u - 0.13, u + 0.13, -0.85, -0.3, 0.6, 0); k.use(BLACK); const ry = 0.95; for (const [a, b] of [[F.at(-e + 0.05, ry, 0), F.at(-e + 0.05, ry, 0.9)], [F.at(-e + 0.05, ry, 0.9), F.at(e - 0.05, ry, 0.9)], [F.at(e - 0.05, ry, 0.9), F.at(e - 0.05, ry, 0)]] as [P3, P3][]) { k.tube([a, b], 0.035, 4, false); const n = Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / (fine > 1 ? 0.14 : 0.4)); for (let i = 0; i <= n; i++) { const x = mix(a[0], b[0], i / n), z = mix(a[2], b[2], i / n); k.tube([[x, -0.08, z], [x, ry, z]], 0.012, 3, false); } } }
    // what is in it
    const G = s.glass ?? DARK, pane = (o: number): void => { k.use(G).wall(F, line, [], o); }, bar = (u0: number, u1: number, v0: number, v1: number, o: number, b: number): void => k.block(F, u0, u1, v0, v1, o, b, 0, false);
    if (s.fill === 'dark') { k.use(look(PANE, '#171b1e')).wall(F, line, [], -deep); return; }
    if (s.fill === 'open') return;
    if (s.fill === 'louver') { k.use(look(PANE, '#15181a')).wall(F, line, [], -deep - 0.02); if (!fine) return; k.use(sash); const n = Math.max(3, Math.round(h / (fine > 1 ? 0.3 : 0.6))); for (let i = 0; i < n; i++) { const y = ((i + 0.4) * h) / n, e = across(line, y + 0.08); if (e > 0.08) k.flat([F.at(-e, y - 0.08, -deep + 0.2), F.at(e, y - 0.08, -deep + 0.2), F.at(e, y + 0.1, -deep), F.at(-e, y + 0.1, -deep)]); } if ((s.bars?.[0] ?? 1) > 1) { k.use(s.trim); bar(-0.1, 0.1, 0, topAt(line, 0), -0.04, -deep); } return; }
    if (s.fill === 'gate') { k.use(look(PANE, '#0f1214')).wall(F, line, [], -deep); k.use(look(WOOD, '#3a2d22')); if (fine) for (let u = -hw + 0.22; u < hw; u += 0.36) k.block(F, u - 0.05, u + 0.05, h * 0.42, topAt(line, u), -deep * 0.45, -deep * 0.45 - 0.1); if (fine) for (let y = h * 0.5; y < h; y += 0.42) { const e = across(line, y); if (e > 0.1) k.block(F, -e, e, y - 0.05, y + 0.05, -deep * 0.45 + 0.02, -deep * 0.45 - 0.1); } return; }
    if (s.fill === 'door') { const t = s.head === 'flat' && h < 2.7 ? h : s.head === 'flat' ? h * 0.76 : Math.min(h - (s.head === 'point' ? hw * 1.2 : s.head === 'seg' ? hw * 0.3 : hw), h * 0.8); k.use(G).wall(F, line, [], -deep); k.use(sash); bar(-hw, hw, 0, t, -deep + 0.05, -deep); if (!fine) return; for (const d of [-1, 1]) { const a = Math.min(d * 0.04, d * (hw - 0.07)), b = Math.max(d * 0.04, d * (hw - 0.07)); for (const [v0, v1] of [[0.18, t * 0.38], [t * 0.43, t - 0.14]]) for (const [o, i] of [[0.11, 0]]) bar(a + i, b - i, v0, v1, -deep + o, -deep + 0.05); } bar(-hw, hw, t - 0.03, t + 0.1, -deep + 0.14, -deep); if (h - t > 0.3) for (const u of hw > 0.8 ? [-hw / 2, 0, hw / 2] : [0]) bar(u - 0.03, u + 0.03, t, topAt(line, u), -deep + 0.05, -deep); return; }
    if (s.fill === 'lights') {
      const n = s.bars?.[0] ?? 2, m = 0.075, e = (hw - m * (n + 1) * 0.5) / n, sp = line[1][1], tall = h - sp, sub: P2[][] = [], round = s.head === 'point' ? 'point' : 'round', flat = s.head === 'flat', top = flat ? h - 0.14 : sp + tall * (n > 2 ? 0.02 : 0.16);
      if (!fine) { pane(-deep); return; }
      for (let i = 0; i < n; i++) sub.push(headLine(round, e, Math.min(top, topAt(line, -hw + ((i + (i < n / 2 ? 0.12 : 0.88)) * 2 * hw) / n) - 0.1) - 0.05, 1, 0.05, -hw + ((2 * i + 1) * hw) / n));
      if (!flat && tall > 0.7) { const r = Math.min(tall * 0.27, hw * 0.4), cy = top + r + 0.1; if (cy + r < h - 0.08) sub.push(Array.from({ length: 12 }, (_, i): P2 => [r * Math.sin((i / 12) * TAU), cy + r * Math.cos((i / 12) * TAU)])); }
      const o = -deep * 0.3; k.use(s.trim).wall(F, line, sub, o); for (const q of sub) k.reveal(F, q, o, -deep, 0, true); pane(-deep); return;
    }
    pane(-deep); if (!fine) return;
    if (s.fill === 'cross') { k.use(s.trim); const m = Math.min(0.09, hw * 0.16), t = h * 0.64, o = -deep * 0.25; for (let i = 1; i < nx; i++) { const u = -hw + (2 * hw * i) / nx; bar(u - m, u + m, 0, topAt(line, u), o, -deep); } if (h > hw * 1.9) bar(-hw, hw, t - m, t + m, o - 0.003, -deep); if (fine > 1) { k.use(sash); for (let i = 0; i < nx; i++) { const u = -hw + ((2 * i + 1) * hw) / nx; bar(u - 0.02, u + 0.02, 0, topAt(line, u), -deep + 0.03, -deep); } } return; }
    const b = s.fill === 'grid' ? 0.05 : 0.032, z = -deep + 0.05; k.use(sash).sweep(F, line, [[0, z + 0.01], [-0.06, z + 0.01], [-0.06, -deep]], true);
    for (let i = 1; i < nx; i++) { const u = -hw + (2 * hw * i) / nx, f = s.fill === 'sash' && i * 2 === nx ? 1.6 : 1; bar(u - b * f, u + b * f, 0, topAt(line, u), z + (f > 1 ? 0.02 : 0), -deep); }
    for (let i = 1; i < ny; i++) { const y = ((line[1][1] > h * 0.99 || s.fill === 'grid' ? h : line[1][1]) * i) / (s.head === 'flat' || s.fill === 'grid' ? ny : ny - 1), e = across(line, y - 0.001) || hw; if (y < h - 0.1) bar(-e, e, y - b, y + b, z - 0.003, -deep); }
    if (s.shut) { k.use(s.shut); const t = line[1][1]; for (const d of [-1, 1]) { const a = d * (hw + Math.max(rim, 0.04)), c = d * (hw * 1.95 + Math.max(rim, 0.04)); k.block(F, Math.min(a, c), Math.max(a, c), 0.02, t, 0.06, 0); if (fine > 1) for (let y = 0.15; y < t - 0.1; y += 0.16) k.block(F, Math.min(a, c) + 0.05, Math.max(a, c) - 0.05, y, y + 0.06, 0.08, 0.06, 0.03, false); } }
  });
  return { s, hole: line, st, side: Math.max(hw + rim + (s.hood === 'cornice' || s.hood === 'tri' || s.hood === 'arc' ? 0.14 : 0), s.shut ? hw * 1.95 + rim : 0), top: h + rim + (s.hood === 'tri' ? hw * 0.42 + 0.5 : s.hood === 'arc' ? hw * 0.38 + 0.4 : s.hood ? 0.36 : 0) };
}

/** What its walls are of: the first stuff its record names, or all it says if none is a wall's. */
export const stuffOf = (s: { stuff?: string; known?: { stuff?: string } }): string => { const all = `${s.stuff ?? ''}, ${s.known?.stuff ?? ''}`.toLowerCase(); return all.split(',').find((q) => /brick|plaster|stucco|stone|granite|marble|concrete|rubble|earth|adobe|wood|timber/.test(q)) ?? all; };
/** Closes slits and takes off slivers: places where an outline comes back to within a step of itself. */
export function mend(r: readonly P2[], wide = 0.9): P2[] {
  let q = [...r]; const all = Math.abs(area(r)); for (let turns = 0; turns < 40 && q.length > 6; turns++) { let cut = false; const n = q.length; for (let i = 0; i < n && !cut; i++) for (let k = 2; k < 6 && k < n - 3; k++) { if (lengthOf(q[i], q[(i + k) % n]) > wide) continue; const gone = new Set(Array.from({ length: k - 1 }, (_, j) => (i + j + 1) % n)), o = q.filter((_, j) => !gone.has(j)); let run = 0; for (let j = 0; j < k; j++) run += lengthOf(q[(i + j) % n], q[(i + j + 1) % n]); if (run < wide * 2.4 || Math.abs(Math.abs(area(o)) - Math.abs(area(q))) > all * 0.04) continue; q = o; cut = true; break; } if (!cut) break; }
  return q;
}
/** What the record forgot: a country's sign, told by the spot where it is plain. */
export const homeOf = <T extends { land: string }>(site: { cc: string; lat: number; lon: number }, b: T): T => (site.cc ? b : { ...b, land: site.lat > 49.4 && site.lat < 53.8 && site.lon > 2.4 && site.lon < 7.3 ? 'lowlands' : site.lat > 53 && site.lon > -11 && site.lon < 2 ? 'england' : site.lat > 28 && site.lat < 34 && site.lon > 33 && site.lon < 40 ? 'arabia' : b.land });
/** Colors people wrote into the map are often plain paint words: a roof is `red`. No wall or roof is so bright; this brings them back to what stands in the weather. */
export const mild = (c: string): string => { const n = parseInt(c.slice(1), 16), v = [(n >> 16) & 255, (n >> 8) & 255, n & 255], hi = Math.max(...v), lo = Math.min(...v), g = v[0] * 0.3 + v[1] * 0.59 + v[2] * 0.11, sat = hi ? (hi - lo) / hi : 0, k = sat > 0.44 ? 0.44 / sat : 1, dark = hi < 45 ? 45 - hi : 0; return `#${v.map((q) => Math.round(clamp((g + (q - g) * k) * (hi > 235 && sat < 0.2 ? 0.93 : 1) + dark, 0, 255)).toString(16).padStart(2, '0')).join('')}`; };
// ---- walls --------------------------------------------------------------------------------------------------------------------------------------------
export interface Set { u: number; y: number; k: Win }
/** A stretch of wall from y0 to y1 with windows in it. */
export function face(w: Work, F: Face, len: number, y0: number, y1: number, sets: readonly Set[], l: Look, o = 0): void {
  if (len < 0.02 || y1 - y0 < 0.02) return;
  w.use(l).wall(F, [[0, y0], [len, y0], [len, y1], [0, y1]], sets.map((s) => s.k.hole.map(([u, y]): P2 => [u + s.u, Math.max(y0 + 0.004, y + s.y)])), o);
  for (const s of sets) w.put(s.k.st, F, s.u, s.y, o);
}
export interface Storey { h: number; k?: Win; /** another kind on the front, and in the front's middle */ front?: Win; mid?: Win; /** the sill over its floor */ sill: number; wall?: Look; /** a level moulding under it */ string?: 'thin' | 'broad' | 'none'; /** only every so many-th bay has one */ rare?: number }
export interface Body {
  rings: readonly (readonly P2[])[]; y: number; st: Storey[]; bay: number; wall: Look; trim: Look;
  /** nothing is set where this says so */ shut?: (x: number, z: number) => boolean; /** a wall of the front */ isFront?: (nx: number, nz: number, x: number, z: number) => boolean; plinth?: number; quoins?: Look; /** flat pilasters between the bays from this storey up */ order?: { from: number; look: Look; wide: number; out: number; all?: boolean };
  /** things set at a spot of their own: a door, a balcony's window */ own?: { x: number; z: number; y: number; k: Win }[];
  /** no window here on this storey */ skip?: (i: number, x: number, z: number) => boolean;
  /** draws a wall's storey itself, if it says so */ take?: (F: Face, len: number, i: number, y0: number, y1: number, front: boolean) => boolean; /** adds to it when it stands: timbers, bands */ over?: (F: Face, len: number, i: number, y0: number, y1: number, sets: readonly Set[], front: boolean) => void;
}
/** Even places along a wall. */
export const bays = (len: number, bay: number, side: number): number[] => { const n = Math.max(len > side * 2 + 1.1 ? 1 : 0, Math.floor((len - side * 0.6) / bay + 0.15)), e = Math.max(0, Math.min((len - n * bay) / 2, bay * 0.35)); return Array.from({ length: n }, (_, i) => e + ((i + 0.5) * (len - 2 * e)) / n); };
export function body(w: Work, b: Body): number {
  let y = b.y; const top = b.y + b.st.reduce((s, q) => s + q.h, 0); let id = 0;
  for (const r of b.rings) r.forEach((p, i) => {
    const q = r[(i + 1) % r.length], len = lengthOf(p, q); if (len < 0.03) return; id++;
    const F = Face.of(p, q), nx = -F.uz, nz = F.ux, front = b.isFront?.(nx, nz, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2) ?? false, most = Math.max(...b.st.map((s) => (s.k ? s.k.side : 0)), 0.3), us = bays(len, b.bay, most), mid = us.length % 2 ? us.length >> 1 : -1; y = b.y;
    const mine = (b.own ?? []).map((e) => ({ e, u: (e.x - p[0]) * F.ux + (e.z - p[1]) * F.uz, o: (e.x - p[0]) * -F.uz + (e.z - p[1]) * F.ux })).filter((e) => Math.abs(e.o) < 0.3 && e.u > e.e.k.s.hw + 0.05 && e.u < len - e.e.k.s.hw - 0.05);
    b.st.forEach((s, si) => {
      const k0 = front && s.front ? s.front : s.k, sets: Set[] = mine.filter((e) => e.e.y >= y - 0.01 && e.e.y < y + s.h - 0.3).map((e) => ({ u: e.u, y: e.e.y, k: { ...e.e.k, hole: e.e.k.hole.map(([a, c]): P2 => [a, Math.min(c, y + s.h - e.e.y - 0.05)]) } })); if (k0) us.forEach((u, j) => {
        const k = front && s.mid && j === mid ? s.mid : k0; if (u - k.side < 0.12 || u + k.side > len - 0.12) return; if (mine.some((e) => Math.abs(e.u - u) < e.e.k.side + k.side + 0.1 && e.e.y < y + Math.max(s.sill, 0) + k.top && e.e.y + e.e.k.top > y + s.sill)) return; if (s.rare && ((j + id) * 7 + si * 3) % s.rare) return;
        const c = F.at(u, 0, 0.35), l = F.at(u - k.side, 0, 0.35), d = F.at(u + k.side, 0, 0.35); if (b.shut && [c, l, d].some((v) => b.shut!(v[0], v[2]))) return;
        if (b.skip?.(si, c[0], c[2])) return; sets.push({ u, y: k.s.fill === 'door' || k.s.fill === 'gate' ? y + 0.004 : y + Math.max(s.sill, 0.02), k });
      });
      if (!b.take?.(F, len, si, y, y + s.h, front)) { face(w, F, len, y, y + s.h, sets, s.wall ?? b.wall); b.over?.(F, len, si, y, y + s.h, sets, front); } y += s.h;
    });
    if (b.order && (front || b.order.all) && us.length > 1 && w.fine) { const o = b.order, y0 = b.y + b.st.slice(0, o.from).reduce((t, s) => t + s.h, 0), step = us[1] - us[0], hh = top - y0; w.use(o.look); for (let j = 0; j <= us.length; j++) { const u = clamp(us[0] - step / 2 + j * step, o.wide / 2, len - o.wide / 2), c = F.at(u, 0, 0.4); if (b.shut?.(c[0], c[2])) continue; w.block(F, u - o.wide / 2, u + o.wide / 2, y0 + 0.5, top - 0.55, o.out); w.block(F, u - o.wide / 2 - 0.07, u + o.wide / 2 + 0.07, y0, y0 + 0.5, o.out + 0.06); w.block(F, u - o.wide / 2 - 0.05, u + o.wide / 2 + 0.05, top - 0.72, top - 0.6, o.out + 0.05); w.block(F, u - o.wide / 2 - 0.1, u + o.wide / 2 + 0.1, top - 0.55, top - 0.1, o.out + 0.1); } void hh; }
  });
  y = b.y; for (const [i, s] of b.st.entries()) { if (i && s.string && s.string !== 'none' && w.fine) { w.use(b.trim); for (const r of b.rings) w.course(r, y, s.string === 'thin' ? [[0, -0.12], [0.09, -0.1], [0.09, 0.04], [0, 0.08]] : [[0, -0.32], [0.05, -0.32], [0.05, -0.12], [0.2, -0.04], [0.2, 0.08], [0, 0.14]]); } y += s.h; }
  if (b.plinth) { w.use(b.trim); for (const r of b.rings) w.course(r, b.y, [[0.12, -0.6], [0.12, b.plinth - 0.08], [0, b.plinth]]); }
  if (b.quoins && w.fine) quoins(w, b.rings[0], b.y, top, b.quoins);
  return top;
}
/** Dressed stones at its outer corners, long and short in turn. */
export function quoins(w: Work, r: readonly P2[], y0: number, y1: number, l: Look, o = 0.05): void {
  w.use(l); const n = r.length, h = 0.42; for (let i = 0; i < n; i++) { const p = r[(i + n - 1) % n], c = r[i], q = r[(i + 1) % n], a = lengthOf(p, c), b = lengthOf(c, q); if (a < 1.6 || b < 1.6) continue; const s = ((c[0] - p[0]) * (q[1] - c[1]) - (c[1] - p[1]) * (q[0] - c[0])) / (a * b); if (s > -0.6) continue; const A = Face.of(p, c), B = Face.of(c, q); for (let y = y0, k = 0; y < y1 - 0.2; y += h, k++) { const l0 = k % 2 ? 0.34 : 0.62, l1 = k % 2 ? 0.62 : 0.34, t = Math.min(y1, y + h - 0.03); w.block(A, a - l0, a + o, y, t, o); w.block(B, 0, l1, y, t, o); } }
}
export type Eave = 'classic' | 'plain' | 'lombard' | 'brick' | 'beams' | 'thin' | 'none';
/** What crowns a wall under the roof; its upper side lies at y. */
export function cornice(w: Work, rings: readonly (readonly P2[])[], y: number, kind: Eave, out: number, l: Look): void {
  if (kind === 'none') return; const d = out;
  for (const r of rings) {
    w.use(l).course(r, y, kind === 'classic' ? [[0, -d * 2.3], [0.06, -d * 2.3], [0.06, -d * 1.3], [0.16, -d * 1.2], [d * 0.45, -d * 0.62], [d * 0.9, -d * 0.5], [d * 0.9, -d * 0.28], [d, -d * 0.1], [d, 0], [-0.2, 0]] : kind === 'plain' ? [[0, -d * 1.1], [d * 0.3, -d * 0.9], [d * 0.45, -d * 0.4], [d, -d * 0.3], [d, 0], [-0.2, 0]] : kind === 'brick' ? [[0, -d * 1.8], [d * 0.34, -d * 1.8], [d * 0.34, -d * 1.2], [d * 0.67, -d * 1.2], [d * 0.67, -d * 0.6], [d, -d * 0.6], [d, 0], [-0.2, 0]] : kind === 'thin' ? [[0, -0.18], [d, -0.18], [d, 0], [-0.2, 0]] : [[0, -0.16], [d, -0.14], [d, 0], [-0.2, 0]]);
    if (w.fine < 2 || kind === 'plain' || kind === 'thin') continue;
    const long = clamp(r.reduce((q, p, i) => q + lengthOf(p, r[(i + 1) % r.length]), 0) / 170, 1, 2), step = kind === 'classic' ? Math.max(0.55, d * 0.9) * long : kind === 'lombard' ? 0.85 : kind === 'beams' ? 0.8 * long : 0.32 * long, st = w.stamp((k) => { const F = new Face(0, 0, 1, 0); k.use(kind === 'beams' ? look(WOOD, '#5a4433') : l); if (kind === 'classic') { k.block(F, -d * 0.16, d * 0.16, -d * 0.78, -d * 0.5, d * 0.86); k.block(F, -d * 0.12, d * 0.12, -d * 1.0, -d * 0.78, d * 0.42); } else if (kind === 'beams') k.block(F, -0.07, 0.07, -0.32, -0.15, d * 0.92); else if (kind === 'brick') k.block(F, -0.07, 0.07, -d * 1.55, -d * 1.2, d * 0.62); else { const a: P2[] = Array.from({ length: 7 }, (_, i): P2 => { const t = Math.PI * (1 - i / 6); return [0.32 * Math.cos(t), -0.55 + 0.32 * Math.sin(t)]; }); k.wall(F, [[-step / 2, -0.62], [-0.32, -0.62], ...a, [0.32, -0.62], [step / 2, -0.62], [step / 2, -0.14], [-step / 2, -0.14]], [], d * 0.6); k.reveal(F, a, d * 0.6, 0); k.block(F, -step / 2 - 0.1, -step / 2 + 0.1, -0.8, -0.62, d * 0.55); } });
    r.forEach((a, i) => { const b = r[(i + 1) % r.length], len = lengthOf(a, b), n = Math.floor(len / step); if (n < 1) return; const F = Face.of(a, b, y), e = len / n; for (let j = 0; j < n; j++) w.put(st, F, (j + 0.5) * e, 0, 0); });
  }
}

// ---- roofs --------------------------------------------------------------------------------------------------------------------------------------------
export interface RoofSpec { pitch: number; eave: number; look: Look; under: Look; /** it goes no higher than this: a flat, or a second slope above */ cap?: number; second?: number; /** which short ends have gables: the edge's number over all rings */ gable?: (i: number, len: number) => boolean; /** those gables stand up over it: it stops behind them */ tuck?: boolean; ridge?: Look }
export interface Gable { F: Face; len: number; h: number; mid: number }
export interface Roofed { top: number; gables: Gable[]; /** its highest line's ends */ ridge: P3[]; /** how high it is over a spot so far in from its edge */ pitch: number }
const run = (a: P2, b: P2): ((p: P3) => number) => { const l = lengthOf(a, b) || 1; return (p) => ((p[0] - a[0]) * (b[0] - a[0]) + (p[2] - a[1]) * (b[1] - a[1])) / l + 1000; };
/** An outline without points on top of each other or on a straight line: what is left of a roof cut off under its ridge has such, and no second roof stands on it. */
const clean = (r: readonly P2[]): P2[] => { let q = [...r]; for (let go = true; go && q.length > 2; ) { go = false; for (let i = 0; i < q.length; i++) { const a = q[(i + q.length - 1) % q.length], b = q[i], c = q[(i + 1) % q.length], l = lengthOf(a, c); if (lengthOf(b, c) < 0.15 || (l > 0.15 && Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / l < 0.03)) { q = q.filter((_, j) => j !== i); go = true; break; } } } return q; };
/** A face of any shape that tells its tiles which way is along. */
function slope(w: Work, q: P3[], a: P2, b: P2, tile: boolean): void {
  if (q.length <= 3 || !tile) { if (q.length <= 3) w.flat(q, tile ? run(a, b) : undefined); else w.cap(q); return; }
  const o = w.corners, r = run(a, b); w.cap(q); for (let i = 0; i < q.length && o + i < w.corners; i++) w.A.a[o + i] = r(q[i]);
}
export function roof(w: Work, rings: readonly (readonly P2[])[], y: number, o: RoofSpec): Roofed {
  const G: Gable[] = [], done: Roofed = { top: y, gables: G, ridge: [], pitch: o.pitch }, tile = o.look.of === TILE, all = rings.map((r) => [...r]), flatRing = rings.map((r) => grow(r, o.eave)), count = flatRing.map((r) => r.length), at0 = count.map((_, i) => count.slice(0, i).reduce((a, b) => a + b, 0));
  if (o.eave > 0.02) { w.use(o.under); for (const r of flatRing) w.course(r, y, [[-o.eave - 0.02, -0.13], [0, -0.13], [0, 0.02]]); }
  // a plain house with a gable at either end
  if (all.length === 1 && all[0].length === 4 && o.gable) {
    const r = flatRing[0], R = all[0], L = [0, 1].map((i) => lengthOf(r[i], r[(i + 1) % 4])), k = o.gable(0, L[0]) && !o.gable(1, L[1]) ? 0 : o.gable(1, L[1]) && !o.gable(0, L[0]) ? 1 : o.gable(0, L[0]) ? (L[0] < L[1] ? 0 : 1) : -1;
    if (k >= 0 && !(o.cap && (L[k] / 2) * o.pitch > o.cap)) {
      const q = [0, 1, 2, 3].map((i): P2 => { const c = r[(i + k) % 4]; if (!o.tuck) return c; const n = r[((i % 2 ? i + 1 : i + 3) + k) % 4], l = lengthOf(c, n), e = Math.min(0.4, (o.eave + 0.1) / l); return [mix(c[0], n[0], e), mix(c[1], n[1], e)]; }), Q = [0, 1, 2, 3].map((i) => R[(i + k) % 4]), h = (Math.min(L[k], lengthOf(q[2], q[3])) / 2) * o.pitch, m: P2 = [(q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2], n: P2 = [(q[2][0] + q[3][0]) / 2, (q[2][1] + q[3][1]) / 2], M: P3 = [m[0], y + h, m[1]], N: P3 = [n[0], y + h, n[1]], g = (p: P2): P3 => [p[0], y, p[1]];
      w.use(o.look); slope(w, [g(q[1]), g(q[2]), N, M], q[1], q[2], tile); slope(w, [g(q[3]), g(q[0]), M, N], q[3], q[0], tile); w.use(o.under); for (const [a, b, t] of [[q[0], q[1], M], [q[2], q[3], N]] as [P2, P2, P3][]) { const F = Face.of(a, b, y), l = lengthOf(a, b); w.flat([F.at(0, -0.1, 0), F.at(l / 2, h - 0.1, 0), t, F.at(0, 0, 0)]); w.flat([F.at(l / 2, h - 0.1, 0), F.at(l, -0.1, 0), F.at(l, 0, 0), t]); }
      w.use(o.ridge ?? o.look).tube([[M[0], M[1] + 0.03, M[2]], [N[0], N[1] + 0.03, N[2]]], 0.11, 5);
      for (const i of [0, 2]) { const l = lengthOf(Q[i], Q[(i + 1) % 4]); G.push({ F: Face.of(Q[i], Q[(i + 1) % 4], y), len: l, h: h - o.eave * o.pitch * 0.5, mid: l / 2 }); } done.top = y + h; done.ridge = [M, N]; return done;
    }
  }
  const stop = o.cap ? o.cap / o.pitch : Infinity; let sk = skeleton(flatRing.map((r) => r.flatMap((p) => [p[0], p[1]])), stop);
  if (!sk) { w.use(o.look); for (const r of flatRing) if (area(r) < 0) { let tx = 0, tz = 0; for (const p of r) { tx += p[0] / r.length; tz += p[1] / r.length; } const s = Math.min(0.5, 6 / Math.sqrt(Math.abs(area(r)))), q = r.map((p): P2 => [mix(p[0], tx, s), mix(p[1], tz, s)]), hh = Math.min(3, Math.sqrt(Math.abs(area(r))) * s * 0.5 * o.pitch); if (rings.length === 1) { w.taper(r, y, q, y + hh, tile); w.lid([q], y + hh); } else w.lid(flatRing, y); done.top = y + hh; } return done; }
  const nodes = [...sk.nodes], seen = new Map<number, number>(); for (const f of sk.faces) for (const k of f) seen.set(k, (seen.get(k) ?? 0) + 1); const ends = new Set<number>(), edges: [P2, P2, number, number][] = []; flatRing.forEach((r, ri) => r.forEach((a, i) => edges.push([a, r[(i + 1) % r.length], at0[ri] + i, at0[ri] + ((i + 1) % r.length)])));
  // an end that is asked to be a gable: its ridge runs on to the wall
  edges.forEach(([a, b], i) => { const f = sk!.faces[i], len = lengthOf(a, b); if (!o.gable || f.length !== 1 || seen.get(f[0]) !== 3 || !o.gable(i, len)) return; const F = Face.of(a, b), n = f[0] * 3, dx = nodes[n] - a[0], dz = nodes[n + 1] - a[1], u = dx * F.ux + dz * F.uz; if (u < len * 0.3 || u > len * 0.7) return; const e = o.tuck ? o.eave + 0.1 : 0, ix = F.uz * e, iz = -F.ux * e; nodes[n] = a[0] + F.ux * u + ix; nodes[n + 1] = a[1] + F.uz * u + iz; if (e) for (const c of [edges[i][2], edges[i][3]]) { nodes[c * 3] += ix; nodes[c * 3 + 1] += iz; } ends.add(i); const ri = at0.filter((v) => v <= i).length - 1, R = all[ri], j = i - at0[ri], l = lengthOf(R[j], R[(j + 1) % R.length]); G.push({ F: Face.of(R[j], R[(j + 1) % R.length], y), len: l, h: nodes[n + 2] * o.pitch - o.eave * o.pitch * 0.5, mid: l / 2 }); });
  const P = (k: number): P3 => { const h = y + nodes[k * 3 + 2] * o.pitch; if (h > done.top) done.top = h; return [nodes[k * 3], h, nodes[k * 3 + 1]]; };
  edges.forEach(([a, b, i, j], e) => { if (ends.has(e)) return; w.use(o.look); slope(w, [P(i), P(j), ...sk!.faces[e].map(P)] as P3[], a, b, tile); });
  if (w.fine && o.ridge) { w.use(o.ridge); const drawn = new Set<string>(); sk.faces.forEach((f, e) => { const c = [edges[e][3], ...f, edges[e][2]]; for (let q = 0; q + 1 < c.length; q++) { const a = Math.min(c[q], c[q + 1]), b = Math.max(c[q], c[q + 1]), key = `${a} ${b}`; if (drawn.has(key) || a < edges.length && b < edges.length) continue; drawn.add(key); const s = P(a), t = P(b); if (Math.hypot(s[0] - t[0], s[2] - t[2]) > 0.6) w.tube([[s[0], s[1] + 0.02, s[2]], [t[0], t[1] + 0.02, t[2]]], 0.1, 5, false); } }); }
  for (const f of sk.faces) for (const k of f) if (nodes[k * 3 + 2] * o.pitch + y > done.top - 0.05) done.ridge.push(P(k));
  if (sk.left.length) {
    const L = sk.left.map((r) => clean(r.map((k): P2 => [nodes[k * 3], nodes[k * 3 + 1]]))).filter((r) => r.length > 2 && Math.abs(area(r)) > 0.4), outs = L.filter((r) => area(r) < 0), ins = L.filter((r) => area(r) >= 0), yy = y + stop * o.pitch; done.top = yy;
    for (const r of outs) { const mine = ins.filter((h) => inside(r, h[0][0], h[0][1])); if (o.second !== 0 && (o.second || o.look.of !== METAL)) { const s = roof(w, [r, ...mine], yy, { ...o, pitch: o.second ?? 0.16, eave: 0.12, cap: (o.second ?? 0.16) * 9, second: 0, gable: undefined }); done.top = Math.max(done.top, s.top); } else { w.use(look(METAL, '#83888a')).lid([r, ...mine], yy); w.use(o.ridge ?? o.under); for (const h of [r, ...mine]) w.course(h, yy, [[0.03, -0.12], [0.12, -0.05], [0.12, 0.1], [-0.15, 0.12], [-0.15, 0]]); } }
  }
  return done;
}
/** Where a roof's foot is wide enough, dormers sit on it: `at` metres in from the wall, all of a kind. */
export interface Dormer { hw: number; h: number; k: Win; wall: Look; trim: Look; roof: Look; shape: 'gable' | 'arc' | 'flat' | 'tall'; back: number }
export function dormers(w: Work, r: readonly P2[], y: number, pitch: number, d: Dormer, bay: number, least = 5, shut?: (x: number, z: number) => boolean, room?: (len: number) => boolean, every = 1): void {
  const y0 = d.back * pitch, st = w.stamp((k) => {
    const F = new Face(0, 0, 1, 0), e = d.hw + 0.12, deepAt = (h: number): number => -(h / pitch), sets: Set[] = [{ u: e, y: y0 + 0.12, k: d.k }]; void sets;
    k.use(d.wall).wall(F, [[-d.hw, y0 - 0.1], [d.hw, y0 - 0.1], [d.hw, y0 + d.h], [-d.hw, y0 + d.h]], [d.k.hole.map(([u, v]): P2 => [u, v + y0 + 0.12])], -d.back); k.put(d.k.st, F, 0, y0 + 0.12, -d.back);
    for (const s of [-1, 1]) { const q: P3[] = [F.at(s * d.hw, y0 - 0.1, -d.back), F.at(s * d.hw, y0 + d.h, deepAt(y0 + d.h)), F.at(s * d.hw, y0 + d.h, -d.back)]; k.flat(s > 0 ? q : q.reverse()); }
    const f = -d.back + 0.06, ye = y0 + d.h; if (d.shape === 'gable' || d.shape === 'tall') { const g = e * (d.shape === 'tall' ? 1.7 : 0.85); k.use(d.wall).cap([F.at(-d.hw, ye, -d.back), F.at(d.hw, ye, -d.back), F.at(0, ye + g * (d.hw / e), -d.back)]); k.use(d.roof); const t = F.at(0, ye + g, f), b = F.at(0, ye + g, deepAt(ye + g) - 0.05), arcs = (p: P3): number => 1000 + p[2]; k.flat([F.at(-e, ye - 0.05, f), t, b, F.at(-e, ye - 0.05, deepAt(ye) - 0.05)], arcs); k.flat([t, F.at(e, ye - 0.05, f), F.at(e, ye - 0.05, deepAt(ye) - 0.05), b], arcs); k.use(d.trim); for (const s of [-1, 1]) k.tube([F.at(s * e, ye - 0.06, f), F.at(0, ye + g - 0.04, f)], 0.07, 4); if (d.shape === 'tall') k.lathe(0, ye + g - 0.1, -f, [[0.12, 0], [0.05, 0.3], [0.13, 0.45], [0, 0.7]], 6); }
    else if (d.shape === 'arc') { const n = 8, hh = d.hw * 0.55, l = Array.from({ length: n + 1 }, (_, i): P2 => { const a = (i / n) * 2 - 1; return [a * e, ye + hh * Math.cos((a * Math.PI) / 2) ** 0.8]; }); k.use(d.wall).cap([...l].reverse().map(([u, v]) => F.at(u, v, -d.back))); k.use(d.roof); for (let i = 0; i < n; i++) k.flat([F.at(l[i][0], l[i][1], f), F.at(l[i + 1][0], l[i + 1][1], f), F.at(l[i + 1][0], l[i + 1][1], deepAt(l[i + 1][1]) - 0.05), F.at(l[i][0], l[i][1], deepAt(l[i][1]) - 0.05)]); k.use(d.trim).sweep(F, l, [[0.03, -d.back], [0.03, f + 0.05], [-0.12, f + 0.05], [-0.12, -d.back]]); }
    else { k.use(d.trim); k.block(F, -e, e, ye - 0.05, ye + 0.1, f, deepAt(ye) - 0.1); }
  });
  r.forEach((a, i) => { const b = r[(i + 1) % r.length], len = lengthOf(a, b); if (len < least || (room && !room(len))) return; const F = Face.of(a, b, y), us = bays(len, bay, d.hw); us.forEach((u, j) => { if (j % every !== (every >> 1) % every || u < y0 / pitch + d.hw + 0.8 || u > len - y0 / pitch - d.hw - 0.8) return; const c = F.at(u, 0, 0.3), g = F.at(u, 0, -d.back); if (shut && (shut(c[0], c[2]) || shut(g[0], g[2]))) return; w.put(st, F, u, 0, 0); }); });
}
export function chimney(w: Work, x: number, z: number, y0: number, y1: number, face: number, l: Look, size = 0.45): void { const a: Axis = { x, z, n: 4, face, flat: true }; w.use(l); band(w, a, 0, [[size, y0], [size, y1 - 0.4], [size + 0.09, y1 - 0.3], [size + 0.09, y1], [0, y1]]); w.use(look(TILE, '#96583f')); if (w.fine > 1) for (const s of [-0.5, 0.5]) w.lathe(x + s * size, y1, z + s * size * 0.2, [[0.11, 0], [0.09, 0.4], [0, 0.4]], 8); }

// ---- gables that stand up as walls ---------------------------------------------------------------------------------------------------------------------
export type GableKind = 'plain' | 'step' | 'curl' | 'pinnacle' | 'raking';
/** The outline of a gable over a wall so wide and a roof so high, from its left foot over to its right one. */
export function gableLine(kind: GableKind, hw: number, h: number, fine: number): P2[] {
  const m: P2[] = []; // the right half from the top down
  if (kind === 'step' || kind === 'pinnacle') { const n = clamp(Math.round(h / 1.35), 3, 9), st = hw / (n + 0.35); m.push([st * 0.6, h + h / n * 0.9]); for (let i = 0; i < n; i++) { const u = st * 0.6 + st * i, y = h + (h / n) * 0.9 - (h / n) * (i + 1); m.push([u, y], [Math.min(hw, u + st), y]); } m.push([hw, 0]); }
  else if (kind === 'curl') { const n = h > 6 ? 3 : 2, e = h / n; let u = hw; const up: P2[] = [[hw, 0]]; for (let i = 0; i < n; i++) { const next = hw * (1 - (i + 1) / (n + 0.42)), y = i * e, q = fine > 1 ? 7 : 4; up.push([u, y + e * 0.12]); for (let j = 1; j <= q; j++) { const t = j / q; up.push([mix(u, next, Math.sin((t * Math.PI) / 2) ** 0.8 * 0.93 + 0.07 * t), y + e * 0.12 + e * 0.78 * (1 - Math.cos((t * Math.PI) / 2)) ** 0.9]); } up.push([next, y + e * 0.9], [next + 0.12, y + e * 0.9], [next + 0.12, y + e]); u = next; } const q = 5; for (let j = 0; j <= q; j++) up.push([u * Math.cos((j / q) * (Math.PI / 2)), h + u * 0.75 * Math.sin((j / q) * (Math.PI / 2))]); m.push(...up.reverse()); }
  else { const k = kind === 'raking' ? 0.45 : 0; m.push([0, h + k], [hw, k], ...(k ? [[hw, 0] as P2] : [])); }
  const R = m.filter((p, i) => !i || lengthOf(p, m[i - 1]) > 1e-3), L = R.filter((p) => p[0] > 1e-3).map(([u, y]): P2 => [-u, y]).reverse(); return [...L, ...R];
}
/** Raises it: a wall of its own thickness, a coping, windows in rows that grow fewer, a finial. */
export function gable(w: Work, g: Gable, kind: GableKind, wall: Look, trim: Look, k?: Win, o: { out?: number; bay?: number; row?: number; clock?: number; finial?: boolean; blind?: boolean } = {}): void {
  const hw = g.len / 2, out = o.out ?? 0.12, line = gableLine(kind, hw, g.h, w.fine), F = g.F.move(g.mid), sets: Set[] = [], row = o.row ?? 3.2, bay = o.bay ?? 2.6; if (g.h < 0.5) return;
  const fits = (u: number, y: number): boolean => { const e = across(line, y); return e > Math.abs(u) + (k?.side ?? 0) + 0.18; };
  if (k) for (let y = 0.7; y + k.top < g.h; y += row) { const e = across(line, y + k.s.h) - k.side - 0.3; if (e < 0) break; const n = Math.max(1, Math.floor((2 * e) / bay) + 1); for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * bay; if (fits(u, y + k.s.h) && !(o.clock && Math.abs(y - o.clock) < 1.6 + k.s.h && Math.abs(u) < 1.8)) sets.push({ u, y, k }); } }
  w.use(wall).wall(F, [...line].reverse(), sets.map((s) => s.k.hole.map(([u, y]): P2 => [u + s.u, y + s.y])), out); for (const s of sets) w.put(s.k.st, F, s.u, s.y, out);
  w.use(wall).cap(line.map(([u, y]) => F.at(u, y, out - 0.55))); const cope = kind === 'plain' ? 0.02 : 0.07;
  w.use(trim).sweep(F, line, kind === 'plain' ? [[0, out - 0.55], [0, out]] : [[-0.05, out - 0.6], [0.09, out - 0.6], [0.09, out + cope], [-0.14, out + cope], [-0.14, out]]);
  if (kind === 'plain') return;
  if (w.fine && (kind === 'pinnacle' || (kind === 'curl' && o.finial !== false))) { const pts = line.filter((p, i) => i && i < line.length - 1 && (kind === 'pinnacle' ? line[i - 1][1] < p[1] - 0.1 && p[0] < 0 : line[i + 1][1] > p[1] && Math.abs(line[i - 1][1] - p[1]) < 0.01 && p[0] < 0)), st = w.stamp((s) => { if (kind === 'pinnacle') { s.use(trim).lathe(0, 0, 0, [[0.2, 0], [0.2, 0.9], [0.26, 0.95], [0.26, 1.05], [0, 1.9]], 4, { flat: true, phase: Math.PI / 4 }); } else s.use(trim).lathe(0, 0, 0, [[0.12, 0], [0.16, 0.1], [0.07, 0.2], [0.18, 0.42], [0.2, 0.6], [0.06, 0.78], [0, 1.2]], w.fine > 1 ? 10 : 6); }); for (const p of pts) for (const s of [-1, 1]) w.put(st, F, s * (Math.abs(p[0]) - 0.12), p[1] + 0.05, out - 0.26); }
  if (o.finial !== false && w.fine) { const top = Math.max(...line.map((p) => p[1])), p = F.at(0, top, out - 0.26); w.use(trim).lathe(p[0], p[1], p[2], [[0.2, 0], [0.2, 0.25], [0.1, 0.35], [0.24, 0.62], [0.24, 0.8], [0.05, 1.1], [0.05, 1.5], [0, 1.55]], w.fine > 1 ? 10 : 6); }
}
/** A gable that stands on the wall's edge before a roof that slopes back behind it: its own little roof runs into the big one. */
export function crossGable(w: Work, F: Face, hw: number, h: number, pitch: number, kind: GableKind, wall: Look, trim: Look, top: Look, k?: Win, o: { out?: number; bay?: number; row?: number; clock?: number; low?: number; finial?: boolean; /** how high the big roof is over this foot: the little one goes no higher */ most?: number } = {}): void {
  const low = o.low ?? 0, d = (y: number): number => -(y / pitch) - 0.05, out = o.out ?? 0.12; w.use(top);
  // (its roof stays under the gable's own line, however that curls)
  const line = gableLine(kind, hw, h, w.fine), rh = Math.min(Math.max(0.5, (o.most ?? 99) - low), Math.max(h * 0.3, Math.min(h, ...line.filter((p) => p[0] > 0 && p[0] < hw * 0.97).map((p) => p[1] / (1 - p[0] / hw))))) - 0.04, t0 = F.at(0, low + rh, out - 0.3), t1 = F.at(0, low + rh, d(low + rh)), arcs = (p: P3): number => 1000 + (p[0] - F.x) * -F.uz + (p[2] - F.z) * F.ux;
  for (const s of [-1, 1]) { const q = [F.at(s * hw, low, out - 0.3), t0, t1, F.at(s * hw, low, d(low))]; w.use(top).flat(s < 0 ? q : q.reverse(), arcs); if (low > 0.1) { const c = [F.at(s * hw, 0, out - 0.3), F.at(s * hw, 0, 0), F.at(s * hw, low, d(low)), F.at(s * hw, low, out - 0.3)]; w.use(wall).flat(s > 0 ? c : c.reverse()); } }
  if (low > 0.1) w.use(wall).wall(F, [[-hw, 0], [hw, 0], [hw, low], [-hw, low]], [], out);
  gable(w, { F: F.move(-hw, low), len: hw * 2, h, mid: hw }, kind, wall, trim, k, { ...o, out });
}

// ---- battlements --------------------------------------------------------------------------------------------------------------------------------------
export type Merlon = 'square' | 'swallow' | 'point' | 'step' | 'round' | 'slit' | 'coped';
export interface Crown { kind: Merlon; /** a merlon's width, the gap, its height, the breast wall under it, how thick */ m: number; gap: number; h: number; breast: number; thick: number; look: Look; cope?: Look }
export const crown = (kind: Merlon, l: Look, k = 1): Crown => ({ kind, look: l, ...({ square: { m: 1.3, gap: 0.85, h: 1, breast: 1 }, slit: { m: 1.6, gap: 0.8, h: 1.1, breast: 0.95 }, coped: { m: 1.15, gap: 0.8, h: 0.85, breast: 0.8 }, swallow: { m: 1.25, gap: 0.95, h: 1.7, breast: 0.9 }, point: { m: 0.8, gap: 0.55, h: 1.15, breast: 0.95 }, step: { m: 1.15, gap: 0.45, h: 1.15, breast: 0.8 }, round: { m: 0.95, gap: 0.22, h: 1.15, breast: 0.9 } } as Record<Merlon, { m: number; gap: number; h: number; breast: number }>)[kind], thick: 0.5 * k });
/** Even places round an outline: on each wall by itself, or running on over the many short walls of a round one. */
export function spots(r: readonly P2[], step: number, round: boolean): { F: Face; u: number; step: number }[] {
  const o: { F: Face; u: number; step: number }[] = [], n = r.length;
  if (!round) { r.forEach((a, i) => { const b = r[(i + 1) % n], l = lengthOf(a, b), m = Math.max(1, Math.round(l / step)), F = Face.of(a, b); if (l < step * 0.45) return; for (let j = 0; j < m; j++) o.push({ F, u: ((j + 0.5) * l) / m, step: l / m }); }); return o; }
  const len = r.map((a, i) => lengthOf(a, r[(i + 1) % n])), all = len.reduce((a, b) => a + b, 0), m = Math.max(3, Math.round(all / step)); let i = 0, s = 0; for (let j = 0; j < m; j++) { const at = ((j + 0.5) * all) / m; while (s + len[i] < at && i < n - 1) s += len[i++]; o.push({ F: Face.of(r[i], r[(i + 1) % n]), u: at - s, step: all / m }); } return o;
}
export function battle(w: Work, r: readonly P2[], y: number, c: Crown, round = false, shut?: (x: number, z: number) => boolean): void {
  const t = c.thick, b = c.breast; w.use(c.look).course(r, y, [[0, -0.02], [0, b], [-t, b], [-t, 0]]); if (!w.fine) return;
  const hw = c.m / 2, h = c.h, q: P2[] = c.kind === 'swallow' ? [[-hw, 0], [hw, 0], [hw * 1.02, h], [hw * 0.55, h * 0.93], [0, h * 0.62], [-hw * 0.55, h * 0.93], [-hw * 1.02, h]] : c.kind === 'round' ? [[-hw, 0], [hw, 0], [hw, h * 0.5], [hw * 0.8, h * 0.76], [0, h], [-hw * 0.8, h * 0.76], [-hw, h * 0.5]] : c.kind === 'step' ? [[-hw, 0], [hw, 0], [hw, h * 0.34], [hw * 0.64, h * 0.34], [hw * 0.64, h * 0.67], [hw * 0.28, h * 0.67], [hw * 0.28, h], [-hw * 0.28, h], [-hw * 0.28, h * 0.67], [-hw * 0.64, h * 0.67], [-hw * 0.64, h * 0.34], [-hw, h * 0.34]] : [[-hw, 0], [hw, 0], [hw, h * (c.kind === 'point' ? 0.66 : 1)], [-hw, h * (c.kind === 'point' ? 0.66 : 1)]];
  const st = w.stamp((k) => { const F = new Face(0, 0, 1, 0); k.use(c.look); if (c.kind === 'slit' && w.fine > 1) { const s: P2[] = [[-0.05, 0.12], [-0.05, h * 0.72], [0.05, h * 0.72], [0.05, 0.12]]; k.wall(F, q, [s], 0); k.wall(new Face(0, 0, -1, 0), q.map(([u, v]): P2 => [-u, v]).reverse(), [s], t); k.reveal(F, s, 0, -t, 0, true); q.forEach((a, i) => { if (!i) return; const e = q[(i + 1) % q.length]; k.flat([F.at(e[0], e[1], 0), F.at(a[0], a[1], 0), F.at(a[0], a[1], -t), F.at(e[0], e[1], -t)]); }); } else slab(k, F, q, 0, -t); if (c.kind === 'point') { const y1 = h * 0.66, p: P3[] = [F.at(-hw - 0.04, y1, 0.04), F.at(hw + 0.04, y1, 0.04), F.at(hw + 0.04, y1, -t - 0.04), F.at(-hw - 0.04, y1, -t - 0.04)], a = F.at(0, h, -t / 2); for (let i = 0; i < 4; i++) k.flat([p[i], p[(i + 1) % 4], a]); } if (c.cope && (c.kind === 'coped' || c.kind === 'slit' || c.kind === 'square')) { k.use(c.cope); k.block(F, -hw - 0.05, hw + 0.05, h - 0.02, h + 0.1, 0.07, -t - 0.07, 0.1); k.flat([F.at(hw + 0.05, h - 0.02, -t - 0.07), F.at(-hw - 0.05, h - 0.02, -t - 0.07), F.at(-hw - 0.05, h + 0.2, -t - 0.07), F.at(hw + 0.05, h + 0.2, -t - 0.07)]); } });
  for (const p of spots(r, c.m + c.gap, round)) { const at = p.F.at(p.u, 0, 0.2); if (!shut?.(at[0], at[2])) w.put(st, p.F, p.u, y + b, 0, 1); }
  if (c.cope) { w.use(c.cope).course(r, y + b, [[0, -0.12], [0.06, -0.1], [0.06, 0], [0, 0.02]]); w.use(c.cope).course(r, y, [[0, -0.16], [0.12, -0.08], [0.12, 0.04], [0, 0.1]]); }
}
/** A row of corbels that carries what stands out over a wall by `out`; its upper side lies at y. Says the outline above. */
export function corbels(w: Work, r: readonly P2[], y: number, out: number, l: Look, round = false, arched = true, h = out * 1.7, step = 0.95): P2[] {
  const R = grow(r, out); w.use(l).course(r, y, [[-0.05, -0.02], [out, -0.02], [out, 0.03]]); if (!w.fine) { w.course(r, y, [[0, -h], [out, 0]]); return R; }
  const st = w.stamp((k) => { const F = new Face(0, 0, 1, 0), c = 0.15; k.use(l); const side: P2[] = [[0, -h], [out * 0.34, -h * 0.9], [out * 0.4, -h * 0.66], [out * 0.7, -h * 0.58], [out * 0.76, -h * 0.34], [out, -h * 0.26], [out, 0], [0, 0]]; k.cap(side.map(([o, v]) => F.at(-c, v, o)).reverse().reverse()); k.cap(side.map(([o, v]) => F.at(c, v, o)).reverse()); for (let i = 0; i + 2 < side.length; i++) k.flat([F.at(-c, side[i][1], side[i][0]), F.at(c, side[i][1], side[i][0]), F.at(c, side[i + 1][1], side[i + 1][0]), F.at(-c, side[i + 1][1], side[i + 1][0])]); });
  const ah = Math.min(h * 0.3, step * 0.4), bay = w.stamp((k) => { const F = new Face(0, 0, 1, 0), e = step / 2 + 0.02, a = headLine('round', step / 2 - 0.15, ah, 1, -ah - 0.02); k.use(l).wall(F, [[-e, -ah - 0.02], ...a, [e, -ah - 0.02], [e, 0.02], [-e, 0.02]], [], out - 0.002); k.reveal(F, a, out, 0); });
  for (const p of spots(r, step, round)) { w.put(st, p.F, p.u - p.step / 2, y, 0); if (arched && w.fine > 1) w.put(bay, p.F, p.u, y, 0, 1); } return R;
}

// ---- towers -------------------------------------------------------------------------------------------------------------------------------------------
export interface Plan { x: number; z: number; /** half its width */ r: number; /** 0 round, else its sides */ n: number; /** the way its first side looks, radians from x to z */ face: number }
export const axisOf = (p: Plan, fine: number): Axis => axis(p.x, p.z, p.n, p.face, fine);
export const ringOf = (p: Plan, r = p.r, fine = 2): P2[] => corners(axisOf(p, fine), r);
export interface Lift { y0: number; y1: number; /** half widths below and above */ r0: number; r1: number; look: Look; /** windows: on every side, so many each, sill height; `on` picks sides or directions */ sets?: { k: Win; y: number; n: number; on?: (side: number) => boolean }[] }
/** A length of tower. Windows on round or leaning walls must have been made with `wall`. */
export function lift(w: Work, p: Plan, l: Lift): void {
  const a = axisOf(p, w.fine);
  if (p.n && Math.abs(l.r0 - l.r1) < 1e-3) { const c = corners(a, l.r0); c.forEach((q, i) => { const F = Face.of(q, c[(i + 1) % c.length]), len = lengthOf(q, c[(i + 1) % c.length]), sets: Set[] = []; for (const s of l.sets ?? []) if (!s.on || s.on(i)) for (let j = 0; j < s.n; j++) { const u = ((j + 0.5) * len) / s.n; if (u - s.k.s.hw > 0.1) sets.push({ u, y: s.y, k: s.k }); } face(w, F, len, l.y0, l.y1, sets, l.look); }); return; }
  const n = p.n || 8, gaps: Gap[] = [], put: [Win, number, number, number][] = []; for (const s of l.sets ?? []) for (let i = 0; i < n; i++) if (!s.on || s.on(i)) for (let j = 0; j < s.n; j++) { const u = ((i + (j + 0.5) / s.n) * a.n) / n, door = s.k.s.fill === 'door' || s.k.s.fill === 'gate', r = mix(l.r0, l.r1, (s.y - l.y0) / (l.y1 - l.y0)); gaps.push({ u, hw: s.k.s.hw + 0.12, y0: s.y - (door ? 0 : 0.12), y1: s.y + s.k.s.h + 0.12 }); put.push([s.k, u, r, s.y]); }
  skin(w, a, [[l.r0, l.y0], [l.r1, l.y1]], plain(l.look), gaps); for (const [k, u, r, y] of put) w.put(k.st, onSkin(a, u, r + (p.n ? 0 : 0.05), y));
}
export type Hat = 'cone' | 'tent' | 'needle' | 'onion' | 'helm' | 'dome' | 'cupola' | 'pavilion' | 'hip' | 'flat';
/** A line of half widths and heights, unit wide and unit high. */
const HATS: Record<Exclude<Hat, 'hip' | 'flat' | 'cupola'>, P2[]> = {
  cone: [[1.1, 0], [0.86, 0.12], [0, 1]], tent: [[1.08, 0], [0.88, 0.1], [0, 1]], needle: [[1.05, 0], [0.8, 0.07], [0.6, 0.16], [0, 1]], dome: [[1.04, 0], [1, 0.12], [0.94, 0.3], [0.82, 0.5], [0.62, 0.7], [0.36, 0.86], [0.12, 0.96], [0.1, 1]],
  onion: [[1.06, 0], [0.8, 0.06], [0.74, 0.1], [0.86, 0.17], [0.92, 0.25], [0.86, 0.34], [0.62, 0.45], [0.38, 0.52], [0.3, 0.55]], helm: [[1.08, 0], [0.96, 0.07], [0.92, 0.14], [0.82, 0.22], [0.6, 0.31], [0.42, 0.36], [0.38, 0.39]], pavilion: [[1.06, 0], [0.96, 0.1], [0.84, 0.34], [0.74, 0.62], [0.66, 0.86], [0.6, 1]],
};
/** The hat of a tower: `r` its half width at the wall, `h` how high. Tiles know their way along. */
export function hat(w: Work, p: Plan, r: number, y: number, h: number, kind: Hat, l: Look, trim: Look, o: { ball?: Look; flag?: boolean; lantern?: Look } = {}): number {
  const a = axisOf(p, w.fine), k = a.flat ? 1 / Math.cos(Math.PI / a.n) : 1, gold = o.ball ?? look(METAL, '#8a7440'), shell = (line: readonly P2[], yy = y): void => { w.use(l); if (!a.flat) { w.lathe(p.x, yy, p.z, line, a.n, { flat: false, phase: a.face + Math.PI / a.n }); return; } for (let i = 0; i + 1 < line.length; i++) { const A = corners(a, line[i][0]), B = corners(a, line[i + 1][0]); if (line[i + 1][0] < 0.02) w.taper(A, yy + line[i][1], [p.x, p.z], yy + line[i + 1][1], true); else w.taper(A, yy + line[i][1], B, yy + line[i + 1][1], true); } void k; };
  const tip = (yy: number, s: number): number => { if (!w.fine) return yy; w.use(gold).lathe(p.x, yy, p.z, [[s * 0.35, -0.1], [s * 0.35, s * 0.3], [s, s], [s * 1.1, s * 1.6], [s * 0.7, s * 2.3], [s * 0.2, s * 2.6], [s * 0.16, s * 7], [0, s * 7.2]], 8, { flat: false }); if (o.flag) { const d: P2 = [Math.cos(p.face + 0.8), Math.sin(p.face + 0.8)], v = yy + s * 5.4, q: P3[] = [[p.x, v, p.z], [p.x + d[0] * s * 4, v + s * 0.4, p.z + d[1] * s * 4], [p.x + d[0] * s * 3.2, v + s, p.z + d[1] * s * 3.2], [p.x + d[0] * s * 4, v + s * 1.6, p.z + d[1] * s * 4], [p.x, v + s * 1.6, p.z]]; w.cap(q); w.cap([...q].reverse()); } return yy + s * 7; };
  w.use(trim); if (kind !== 'flat') band(w, a, y, [[r - 0.05, -0.12], [r * 1.08, -0.1], [r * 1.08, 0.02]]);
  if (kind === 'flat') { w.use(look(METAL, '#83888a')); band(w, a, y, [[r, 0], [0, 0.05]]); return y; }
  if (kind === 'hip') { const q = corners(a, r * 1.08), long = 0.45, m = (i: number, j: number): P2 => [(q[i][0] + q[j][0]) / 2, (q[i][1] + q[j][1]) / 2], A = m(0, 1), B = m(2, 3), r0: P2 = [mix(A[0], B[0], long), mix(A[1], B[1], long)], r1: P2 = [mix(A[0], B[0], 1 - long), mix(A[1], B[1], 1 - long)], g = (e: P2, yy = y): P3 => [e[0], yy, e[1]]; w.use(l); slope(w, [g(q[0]), g(q[1]), g(r0, y + h)], q[0], q[1], true); slope(w, [g(q[1]), g(q[2]), g(r1, y + h), g(r0, y + h)], q[1], q[2], true); slope(w, [g(q[2]), g(q[3]), g(r1, y + h)], q[2], q[3], true); slope(w, [g(q[3]), g(q[0]), g(r0, y + h), g(r1, y + h)], q[3], q[0], true); w.use(gold); for (const e of [r0, r1]) w.lathe(e[0], y + h, e[1], [[0.06, -0.1], [0.14, 0.3], [0.05, 0.5], [0, 1.2]], 6); return y + h; }
  const eight: Plan = { ...p, n: p.n === 4 ? 8 : p.n, r: 1 };
  if (kind === 'cupola') { // a drum with open arches, a dome on it
    const d = r * 0.66, hh = h * 0.42, P: Plan = { ...eight, n: p.n || 0 }; const P8 = { ...P, n: P.n === 4 ? 8 : P.n || 8 }, kw = win(w, { hw: d * 0.24, h: hh * 0.72, head: 'round', fill: 'louver', trim, sash: trim, deep: 0.3, rim: 0.1, out: 0.05 }); w.use(trim); band(w, a, y, [[r * 1.02, 0], [r * 1.02, 0.12], [d * 1.12, 0.2], [d * 1.12, 0.5], [d, 0.5]]); lift(w, P8, { y0: y + 0.4, y1: y + 0.4 + hh, r0: d, r1: d, look: o.lantern ?? trim, sets: [{ k: kw, y: y + 0.6, n: 1 }] }); w.use(trim); band(w, axisOf(P8, w.fine), y + 0.4 + hh, [[d, -0.2], [d * 1.08, -0.1], [d * 1.16, 0], [d * 1.16, 0.1], [d * 0.9, 0.1]]); return hat(w, P8, d, y + 0.5 + hh, d * 1.05, 'dome', l, trim, o); }
  shell(HATS[kind].map(([a0, b0]): P2 => [a0 * r, b0 * h]));
  if (kind === 'onion' || kind === 'helm') { // a lantern one looks through, and a smaller bulb over it
    const e = HATS[kind][HATS[kind].length - 1], d = e[0] * r, y1 = y + e[1] * h, lh = Math.max(h * 0.2, d * 1.6), P: Plan = { ...eight, n: p.n === 4 ? 8 : p.n || 8 }, A = axisOf(P, w.fine), c = corners(A, d * 0.86); w.use(trim); band(w, A, y1, [[d, -0.05], [d * 1.12, 0], [d * 1.12, 0.12], [0, 0.12]]); for (const q of c) w.tube([[q[0], y1 + 0.1, q[1]], [q[0], y1 + lh, q[1]]], d * 0.13, 4, false); band(w, A, y1 + lh, [[0, -0.12], [d * 1.08, -0.1], [d * 1.12, 0], [0, 0.02]]); const u = h - e[1] * h - lh, line: P2[] = kind === 'onion' ? [[1.15, 0], [0.8, 0.08], [0.95, 0.2], [0.9, 0.34], [0.5, 0.5], [0.16, 0.66], [0.05, 1]] : [[1.15, 0], [0.9, 0.14], [0.5, 0.3], [0.2, 0.46], [0.05, 1]]; w.use(l); for (let i = 0; i + 1 < line.length; i++) w.taper(corners(A, line[i][0] * d), y1 + lh + line[i][1] * u, corners(A, line[i + 1][0] * d), y1 + lh + line[i + 1][1] * u, true); return tip(y + h, clamp(r * 0.07, 0.1, 0.3)); }
  if (kind === 'pavilion') { w.use(trim); band(w, a, y + h, [[r * 0.6, -0.1], [r * 0.68, 0], [r * 0.68, 0.15], [0, 0.2]]); if (w.fine) { w.use(BLACK); const c = corners(a, r * 0.58); for (let i = 0; i < c.length; i++) { const s = c[i], t = c[(i + 1) % c.length], m = 5; w.tube([[s[0], y + h + 0.85, s[1]], [t[0], y + h + 0.85, t[1]]], 0.035, 3, false); for (let j = 0; j < m; j++) w.tube([[mix(s[0], t[0], j / m), y + h, mix(s[1], t[1], j / m)], [mix(s[0], t[0], j / m), y + h + 1.05, mix(s[1], t[1], j / m)]], 0.025, 3, false); } } return y + h; }
  return tip(y + h * (kind === 'dome' ? 1 : 0.985), clamp(r * 0.06, 0.08, 0.32));
}
/** A clock's face as a thing to set on a wall, so big across its middle. */
export function clock(w: Work, r: number, dial: Look, ink: Look, ring: Look): Stamp {
  return w.stamp((k) => { const F = new Face(0, 0, 1, 0), n = w.fine > 1 ? 32 : 16, c = (q: number): P2[] => Array.from({ length: n }, (_, i): P2 => [q * Math.sin((i / n) * TAU), q * Math.cos((i / n) * TAU)]); k.use(dial).wall(F, c(r).reverse(), [], 0.05); k.use(ring).sweep(F, c(r), [[r * 0.13, 0], [r * 0.13, 0.12], [r * 0.03, 0.16], [0, 0.12], [0, 0.05]], true); if (!w.fine) return; k.use(ink);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, s = Math.sin(a), q = Math.cos(a), t = i % 3 ? 0.035 : 0.055; k.wall(F, [[s * r * 0.74 - q * r * t, q * r * 0.74 + s * r * t], [s * r * 0.74 + q * r * t, q * r * 0.74 - s * r * t], [s * r * 0.94 + q * r * t, q * r * 0.94 - s * r * t], [s * r * 0.94 - q * r * t, q * r * 0.94 + s * r * t]], [], 0.075); }
    for (const [a, l, t] of [[(10.15 / 12) * TAU, 0.5, 0.06], [(9 / 60) * TAU, 0.8, 0.04]]) { const s = Math.sin(a), q = Math.cos(a); k.wall(F, [[-s * r * 0.14 - q * r * t, -q * r * 0.14 + s * r * t], [-s * r * 0.14 + q * r * t, -q * r * 0.14 - s * r * t], [s * r * l + q * r * t * 0.4, q * r * l - s * r * t * 0.4], [s * r * l - q * r * t * 0.4, q * r * l + s * r * t * 0.4]], [], 0.1); } });
}
export const DIAL = look(PLASTER, '#e9e5d8', 5.1), INK = look(METAL, '#1f2123'), GILT = look(METAL, '#a8893f');
export { near };
