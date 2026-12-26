// DOMES, DRUMS, LANTERNS AND MINARETS, for whoever needs one. All is in metres and stands round one upright line (x, z) on a height y; `r` is always half the width across the flats
// or the round; angles are radians from x (east) to z (south). `face` is the way the first side looks: give it atan2(az, ax) of the building's axis and the flats lie square with it.
//   dome(w, x, z, y, {...})      a dome, with the drum under it and the lantern and finial over it if you ask; gives back the height of its tip. Only `r` and `cover` must be given:
//        curve  half | saucer | pointed | persian | bulb (Mughal) | onion, helmet (Russian) | pear (Ukrainian) | bell (Baroque) | cone (Armenian) | cloister;  h  its height without drum and lantern
//        cover  { look, kind: plain | seams (lead, copper) | ribs | tiles | melon (lobes) | lozenge, bands (faience, needs `more` looks), n how many seams, ribs or lobes, rib their look }
//        drum   { h, wall, trim, sides 0 round or how many, windows how many, arch, style: plain | buttress | pilasters | columns | arcade, wavy eaves as in Greece, fill }
//        lantern { r, h, ... }  finial: crescent | cross | russian | ball | spike | none
//        half   a direction: only the half of the dome that lies that way (the half domes of Ottoman mosques, the shells of apses)
//   curve(kind, r, h, n)         the bare line of a dome from its foot to its tip, for `lathe` or `shell`
//   shell(w, x, z, y, line, o)   a turned skin whose lobes, waves and colors one can set
//   minaret(w, x, z, y, {...})   { kind: ottoman | mamluk | maghrebi | persian | mughal | seljuk | malay | gulf | modern | arab, h to its tip, r half its width at the foot, wall, trim, cap, balconies, face }
//   muqarnas(w, ...)             the folded corbels that carry a balcony or a cornice;  finial(w, ...), cross, crescent
//   pierced(w, F, outline, gaps, wall)  a wall with windows and doors in it, each in a true hole: `Gap`;  gapLine(...) the line of an arch: flat | round | point | keel | horse | cusp | seg
import { clamp, Face, GOLD, hex, look, METAL, mix, PANE, shade, TAU, TILE, type Look, type P2, type P3, type Work } from './work';

export const GILT = look(GOLD, '#c9a24a'), LEAD = look(METAL, '#7d8488'), COPPER = look(METAL, '#6f9c89'), GLASS = look(PANE, '#39444c'), DARKNESS = look(PANE, '#14171a');
/** The angle an outline's wall looks toward. */
export const facing = (F: Face): number => Math.atan2(F.ux, -F.uz);
/** A frame that looks along `a` and stands r from (x, z); its u is 0 in the middle. */
export const looking = (x: number, z: number, a: number, r: number, y = 0): Face => new Face(x + r * Math.cos(a), z + r * Math.sin(a), Math.sin(a), -Math.cos(a), y);
/** A ring of n equal sides, left to right as seen from outside, the first of them looking along `face`; r to the middle of a side. */
export const ngon = (x: number, z: number, r: number, n: number, face = 0): P2[] => Array.from({ length: n }, (_, i): P2 => { const a = face + Math.PI / n - (i * TAU) / n, R = r / Math.cos(Math.PI / n); return [x + R * Math.cos(a), z + R * Math.sin(a)]; });
/** Something turned with n flat sides, whose radii are half widths. n 0: round. */
export function turned(w: Work, x: number, z: number, y: number, line: readonly P2[], n: number, face = 0): void {
  if (n > 0 && n < 21) { const k = 1 / Math.cos(Math.PI / n); w.lathe(x, y, z, line.map(([r, h]): P2 => [r * k, h]), n, { flat: true, phase: face + Math.PI / n }); } else w.lathe(x, y, z, line, n || round(w, Math.max(...line.map((p) => p[0]))));
}
/** How many sides make a round of that size. */
export const round = (w: Work, r: number): number => (w.fine > 1 ? Math.round(clamp(14 + r * 5, 14, 56)) : w.fine ? Math.round(clamp(10 + r * 2, 10, 28)) : Math.round(clamp(8 + r, 8, 16)));

// ---- openings -----------------------------------------------------------------------------------------------------------------------------------------
export type Arch = 'flat' | 'round' | 'point' | 'keel' | 'horse' | 'cusp' | 'seg';
/** The line of an opening from its left foot up and over to its right one, h high in all, its foot at 0; the hole lies on its right hand. */
export function gapLine(kind: Arch, hw: number, h: number, n = 10): P2[] {
  if (kind === 'flat') return [[-hw, 0], [-hw, h], [hw, h], [hw, 0]];
  const right: P2[] = []; let rise = hw; // the right half, from the springing to the crown, over the springing
  if (kind === 'round' || kind === 'horse') { const a0 = kind === 'horse' ? -0.42 : 0; for (let i = 0; i <= n; i++) { const t = mix(a0, Math.PI / 2, i / n); right.push([hw * Math.cos(t), hw * Math.sin(t)]); } }
  else if (kind === 'seg') { rise = hw * 0.36; const R = (hw * hw + rise * rise) / (2 * rise), a = Math.asin(hw / R); for (let i = 0; i <= n >> 1; i++) { const t = a * (1 - i / (n >> 1)); right.push([R * Math.sin(t), rise - R + R * Math.cos(t)]); } }
  else if (kind === 'keel') { rise = hw * 0.92; const r = hw * 0.5, m = Math.max(3, n >> 1), k = rise / (0.866 * hw); for (let i = 0; i <= m; i++) { const t = (i / m) * (Math.PI / 3); right.push([hw - r + r * Math.cos(t), r * Math.sin(t) * k]); } right.push([hw * 0.36, rise * 0.77], [0, rise]); }
  else { rise = hw * 1.28; const c = (rise * rise - hw * hw) / (2 * hw), R = hw + c, a1 = Math.asin(rise / R), at = (t: number, d = 0): P2 => [-c + (R - d) * Math.cos(a1 * t), (R - d) * Math.sin(a1 * t)]; // two arcs struck from beyond the middle
    if (kind === 'cusp') { const m = 4; for (let i = 0; i < m; i++) for (let j = 0; j < (n > 7 ? 5 : 3); j++) { const e = j / (n > 7 ? 5 : 3); right.push(at((i + e) / m, hw * 0.17 * (1 - Math.sin(Math.PI * e)))); } right.push([0, rise]); }
    else for (let i = 0; i <= n; i++) right.push(i === n ? [0, rise] : at(i / n)); }
  const spring = Math.max(0, h - rise), up = right.map(([x, y]): P2 => [Math.max(0, x), y + spring]), foot = up[0][0];
  const low: P2[] = up[0][1] > 0.01 ? [[-foot, 0]] : []; if (low.length === 0) up[0] = [foot, 0];
  return [...low, ...up.map(([x, y]): P2 => [-x, y]), ...up.slice(0, -1).reverse(), ...low.map(([x]): P2 => [-x, 0])];
}
/** From where to where an outline is open at a height, or at a place along it. */
const openAt = (line: readonly P2[], v: number, k: 0 | 1): P2 | null => { let a = Infinity, b = -Infinity; for (let i = 0, j = line.length - 1; i < line.length; j = i++) { const p = line[j], q = line[i]; if (p[k] > v !== q[k] > v) { const e = p[1 - k] + ((q[1 - k] - p[1 - k]) * (v - p[k])) / (q[k] - p[k]); a = Math.min(a, e); b = Math.max(b, e); } } return b > a ? [a, b] : null; };
export interface Gap {
  /** its middle, its sill, half its width, its height */ u: number; y: number; hw: number; h: number; arch: Arch; /** how deep the glass lies */ deep?: number;
  /** the surround: its look, how wide, how far it stands out; `mark` stones of two looks by turns over the arch */ trim?: Look; rim?: number; out?: number; mark?: readonly Look[]; sill?: boolean;
  /** `none` an open arch with nothing behind it, `dark` a deep one; `screen` a lattice of plaster or stone */ fill?: 'glass' | 'screen' | 'door' | 'blind' | 'dark' | 'none'; sash?: Look; back?: Look; bars?: readonly [number, number]; splay?: number;
  /** two or three lights under one arch, with thin columns between */ lights?: number; /** a square panel round it that lies back (or stands out, if below 0) so far; its margin */ panel?: number; margin?: number;
}
/** A band of cut stones along an arch, by turns of one look and another. */
export function voussoirs(w: Work, F: Face, line: readonly P2[], wide: number, out: number, looks: readonly Look[], each = 0.42): void {
  const top = line.slice(1, -1); if (top.length < 3) return; const c: P2 = [0, top[0][1]], s: number[] = [0]; for (let i = 1; i < top.length; i++) s.push(s[i - 1] + Math.hypot(top[i][0] - top[i - 1][0], top[i][1] - top[i - 1][1]));
  const all = s[s.length - 1], n = Math.max(5, 2 * Math.round(all / each / 2) + 1), at = (t: number): P2 => { let i = 1; while (i < s.length - 1 && s[i] < t) i++; const e = (t - s[i - 1]) / (s[i] - s[i - 1] || 1); return [mix(top[i - 1][0], top[i][0], e), mix(top[i - 1][1], top[i][1], e)]; };
  const off = (p: P2): P2 => { const dx = p[0] - c[0], dy = Math.max(0, p[1] - c[1]) + 0.001, l = Math.hypot(dx, dy) || 1; return [p[0] + (dx / l) * wide, p[1] + (dy / l) * wide]; };
  for (let k = 0; k < n; k++) { const a = at((all * k) / n), b = at((all * (k + 1)) / n), A = off(a), B = off(b), o = out + (k % 2 ? 0.012 : 0); w.use(looks[k % looks.length]); w.flat([F.at(a[0], a[1], o), F.at(b[0], b[1], o), F.at(B[0], B[1], o), F.at(A[0], A[1], o)]); w.flat([F.at(A[0], A[1], o), F.at(B[0], B[1], o), F.at(B[0], B[1], o - 0.07), F.at(A[0], A[1], o - 0.07)]); w.flat([F.at(b[0], b[1], o), F.at(a[0], a[1], o), F.at(a[0], a[1], o - 0.07), F.at(b[0], b[1], o - 0.07)]); }
}
/** What stands in one opening; the wall round it has its hole already. */
export function fillGap(w: Work, F0: Face, g: Gap, wall: Look): void {
  if (w.fine > 1 && w.triangles > 130000) { w.fine = 1; fillGap(w, F0, g, wall); w.fine = 2; return; } // (a very big building gets plainer windows)
  const F = F0.move(g.u, g.y), n = w.fine > 1 ? (g.hw > 1.2 ? 14 : 8) : w.fine ? 5 : 3, line = gapLine(g.arch, g.hw, g.h, n), deep = g.deep ?? 0.28, fill = g.fill ?? 'glass', open = fill === 'door' || fill === 'none' || fill === 'dark', trim = g.trim ?? wall, base = g.panel && g.panel > 0 ? -g.panel : 0;
  w.use(trim); w.reveal(F, line, base, -deep, g.splay ?? 0, !open);
  if (g.mark && w.fine) voussoirs(w, F, line, g.rim ?? 0.35, base + (g.out ?? 0.03), g.mark);
  else if (g.rim) { const r = g.rim, o = base + (g.out ?? 0.06); w.use(trim); if (w.fine) w.sweep(F, line, w.fine > 1 && r > 0.14 ? [[r, base], [r, o], [r * 0.45, o], [r * 0.32, o - (o - base) * 0.45], [0, o - (o - base) * 0.45], [0, base]] : [[r, base], [r, o], [0, o], [0, base]], !open && !g.sill); }
  if (g.sill && w.fine) { w.use(trim); w.block(F, -g.hw - (g.rim ?? 0.05) - 0.06, g.hw + (g.rim ?? 0.05) + 0.06, -0.16, 0, base + 0.12, base - 0.02, 0.03); }
  if (fill === 'none') return;
  const sash = g.sash ?? trim, z = -deep; w.use(fill === 'door' ? sash : fill === 'blind' ? (g.back ?? wall) : fill === 'dark' ? DARKNESS : (g.back ?? GLASS)).wall(F, g.splay ? line.map(([u, y]): P2 => [u * (1 - g.splay! / g.hw), y]) : line, [], z);
  if (!w.fine || fill === 'blind' || fill === 'dark') return;
  const bar = (u: number, t: number, o: number, y0 = 0): void => { const s = openAt(line, u, 0); if (s) w.block(F, u - t / 2, u + t / 2, y0, s[1], z + o, z, 0, false); }, rung = (y: number, t: number, o: number): void => { const s = openAt(line, y, 1); if (s) w.block(F, s[0], s[1], y - t / 2, y + t / 2, z + o, z, 0, false); };
  const lights = g.lights ?? 1; if (lights > 1) { // thin columns, and a little arch over each light
    w.use(trim); const e = (2 * g.hw) / lights, hs = g.h - g.hw * (g.arch === 'point' ? 1.28 : 1) * (lights > 2 ? 0.55 : 0.95), sub = gapLine(g.arch === 'flat' ? 'round' : g.arch, e / 2 - 0.05, e * 0.62, 5).map(([u, y]): P2 => [u, y]), zf = z + Math.min(0.2, deep * 0.7);
    const head: P2[][] = [], top: P2[] = line.filter((p) => p[1] > hs - 0.001); const sL = openAt(line, hs, 1); if (sL && top.length > 1) { for (let i = 0; i < lights; i++) { const c = -g.hw + (i + 0.5) * e; if (sub.every(([u, y]) => { const s = openAt(line, hs + y + 0.03, 1); return s && u + c > s[0] - 0.02 && u + c < s[1] + 0.02; })) head.push(sub.map(([u, y]): P2 => [u + c, hs + y + (y < 0.001 ? 0.004 : 0)])); } w.wall(F, [[sL[0], hs], ...top, [sL[1], hs]], head, zf); for (const q of head) w.reveal(F, q, zf, z); }
    for (let i = 1; i < lights; i++) { const p = F.at(-g.hw + i * e, 0, zf - 0.08), r = Math.min(0.11, e * 0.13); w.lathe(p[0], p[1], p[2], [[r * 1.5, 0], [r * 1.5, r], [r, r * 1.6], [r, hs - r * 3], [r * 1.7, hs - r * 0.8], [r * 1.7, hs + 0.02]], w.fine > 1 ? 8 : 5, { flat: false }); }
  }
  w.use(sash); const [bx, by] = g.bars ?? [2, Math.max(2, Math.round(g.h / 0.7))];
  if (fill === 'door') { const s = gapLine(g.arch, g.hw, g.h, 4), top = openAt(s, 0, 0)?.[1] ?? g.h, tr = g.arch === 'flat' ? top - 0.08 : top - g.hw * 1.05; bar(0, 0.05, 0.05); if (g.arch !== 'flat' && g.h > 2.6) rung(tr, 0.12, 0.08); for (const e of [-1, 1]) for (const [a, b] of [[0.08, 0.42], [0.48, 0.92]]) { const u0 = e > 0 ? 0.09 : -g.hw + 0.12, u1 = e > 0 ? g.hw - 0.12 : -0.09; if (u1 - u0 > 0.15) w.block(F, u0, u1, a * tr, b * tr, z + 0.035, z, 0, false); } return; }
  if (fill === 'screen' && w.fine > 1) { // a lattice that stands before dark glass
    const e = clamp(g.hw / 2.6, 0.16, 0.34), t = e * 0.3, inside = (u: number, y: number): boolean => { const s = openAt(line, y, 1); return !!s && u > s[0] && u < s[1]; };
    for (let u = e * 0.5; u < g.hw; u += e) for (const s of [-1, 1]) bar(u * s, t, 0.07); for (let y = e * 0.6; y < g.h; y += e) rung(y, t, 0.055);
    if (g.hw < 1) for (let y = e * 0.1; y < g.h; y += e) for (let u = 0; u < g.hw; u += e) for (const s of u ? [-1, 1] : [1]) if (inside(u * s, y) && inside(u * s + 0.1 * s, y)) w.block(F, u * s - t * 0.62, u * s + t * 0.62, y - t * 0.62, y + t * 0.62, z + 0.085, z + 0.04, 0, false);
    return;
  }
  for (let i = 1; i < bx; i++) if (lights < 2) bar(-g.hw + (2 * g.hw * i) / bx, 0.05, 0.05); for (let i = 1; i < by; i++) rung((g.h * i) / by, 0.045, 0.045);
}
/** A piece of wall (outline in u, y) with windows and doors in it. */
/** Where doors have been cut down to the ground, and half how wide with their frames: a plinth laid afterwards leaves them open. */
export const doors = new WeakMap<Work, { x: number; z: number; hw: number }[]>();
export function pierced(w: Work, F: Face, outer: readonly P2[], gaps: readonly Gap[], wall: Look): void {
  if (w.fine > 1 && w.triangles > 130000) { w.fine = 1; pierced(w, F, outer, gaps, wall); w.fine = 2; return; }
  for (const g of gaps) if (g.fill === 'door' && F.y + g.y < 0.3) { const p = F.at(g.u, 0, 0), o = doors.get(w) ?? []; o.push({ x: p[0], z: p[2], hw: g.hw + (g.panel ? g.margin ?? 0.2 : g.rim ?? 0) }); doors.set(w, o); }
  const n = w.fine > 1 ? 14 : w.fine ? 5 : 3, holes: P2[][] = []; let edge = [...outer];
  for (const g of gaps) { const hole = g.panel ? gapPanel(g) : gapLine(g.arch, g.hw, g.h, w.fine > 1 ? (g.hw > 1.2 ? n : 8) : n).map(([u, y]): P2 => [u + g.u, y + g.y]), low = Math.min(...outer.map((p) => p[1])); // an opening down to the ground is a bay in the outline, not a hole
    if (g.y <= low + 0.02) { let k = -1; edge.forEach((p, i) => { const q = edge[(i + 1) % edge.length]; if (Math.abs(p[1] - low) < 0.03 && Math.abs(q[1] - low) < 0.03 && p[0] < hole[0][0] && q[0] > hole[hole.length - 1][0]) k = i; }); if (k >= 0) { edge = [...edge.slice(0, k + 1), ...hole.map(([u, y]): P2 => [u, Math.max(low, y)]), ...edge.slice(k + 1)]; continue; } }
    holes.push(hole); }
  w.use(wall).wall(F, edge, holes);
  for (const g of gaps) { if (g.panel) { const q = gapPanel(g), P = F.move(g.u, g.y), line = gapLine(g.arch, g.hw, g.h, w.fine > 1 ? (g.hw > 1.2 ? n : 8) : n), low = q[0][1] - g.y; w.use(wall); w.reveal(F, q, 0, -g.panel, 0, g.y > 0.03); w.wall(P, low < -0.01 ? q.map(([u, y]): P2 => [u - g.u, y - g.y]) : [[q[0][0] - g.u, 0], ...line, [q[3][0] - g.u, 0], [q[3][0] - g.u, q[2][1] - g.y], [q[0][0] - g.u, q[2][1] - g.y]], low < -0.01 ? [line] : [], -g.panel); } fillGap(w, F, g, wall); }
}
const gapPanel = (g: Gap): P2[] => { const m = g.margin ?? 0.35, y = g.y > 0.03 ? g.y - m * 0.6 : g.y; return [[g.u - g.hw - m, y], [g.u - g.hw - m, g.y + g.h + m], [g.u + g.hw + m, g.y + g.h + m], [g.u + g.hw + m, y]]; };

// ---- the skin of a dome -------------------------------------------------------------------------------------------------------------------------------
export type Curve = 'half' | 'saucer' | 'pointed' | 'persian' | 'bulb' | 'onion' | 'helmet' | 'pear' | 'bell' | 'cone' | 'cloister';
const LINES: Partial<Record<Curve, [number, P2[]]>> = { // its usual height for a half width of one, then half width and height from foot to tip
  persian: [1.42, [[1, 0], [1.035, 0.1], [1.045, 0.21], [1.01, 0.37], [0.89, 0.55], [0.67, 0.73], [0.39, 0.87], [0.15, 0.965], [0, 1]]],
  bulb: [1.6, [[0.94, 0], [1.03, 0.05], [1.11, 0.15], [1.13, 0.27], [1.07, 0.41], [0.92, 0.56], [0.68, 0.705], [0.4, 0.83], [0.19, 0.91], [0.09, 0.96], [0.04, 1]]],
  onion: [2.05, [[0.93, 0], [1.13, 0.06], [1.26, 0.15], [1.28, 0.245], [1.16, 0.36], [0.88, 0.485], [0.56, 0.6], [0.32, 0.7], [0.16, 0.8], [0.07, 0.9], [0.03, 1]]],
  helmet: [1.5, [[1.02, 0], [1.04, 0.1], [1.0, 0.22], [0.87, 0.39], [0.66, 0.55], [0.42, 0.69], [0.22, 0.81], [0.1, 0.91], [0.04, 1]]],
  pear: [2.5, [[1.12, 0], [1.02, 0.03], [1.08, 0.09], [1.1, 0.15], [1.0, 0.235], [0.78, 0.31], [0.55, 0.37], [0.42, 0.43], [0.4, 0.49], [0.5, 0.535], [0.56, 0.59], [0.5, 0.67], [0.31, 0.765], [0.15, 0.86], [0.06, 0.94], [0.03, 1]]],
  bell: [1.5, [[1.1, 0], [1.0, 0.05], [0.96, 0.17], [0.9, 0.33], [0.76, 0.52], [0.54, 0.7], [0.34, 0.83], [0.24, 0.92], [0.22, 1]]],
  cone: [1.25, [[1, 0], [0, 1]]],
};
/** The line of a dome, from [r, 0] to its tip. h 0: as high as such domes are. */
export function curve(kind: Curve, r: number, h = 0, n = 12): P2[] {
  const L = LINES[kind]; if (L) { const H = h || L[0] * r, q = L[1]; if (q.length < 3) return q.map(([a, b]): P2 => [a * r, b * H]); const o: P2[] = []; for (let i = 0; i <= n; i++) { const t = (i / n) * (q.length - 1), k = Math.min(q.length - 2, Math.floor(t)), e = t - k, p = (j: number, c: 0 | 1): number => q[clamp(j, 0, q.length - 1)][c], f = (c: 0 | 1): number => 0.5 * (2 * p(k, c) + (p(k + 1, c) - p(k - 1, c)) * e + (2 * p(k - 1, c) - 5 * p(k, c) + 4 * p(k + 1, c) - p(k + 2, c)) * e * e + (3 * p(k, c) - p(k - 1, c) - 3 * p(k + 1, c) + p(k + 2, c)) * e ** 3); o.push([Math.max(0, f(0)) * r, f(1) * H]); } return o; }
  const H = h || (kind === 'saucer' ? 0.45 : kind === 'pointed' ? 1.18 : 1) * r;
  if (H > r * 1.02) { const c = (H * H - r * r) / (2 * r), R = r + c, a = Math.asin(H / R); return Array.from({ length: n + 1 }, (_, i): P2 => (i === n ? [0, H] : [-c + R * Math.cos((a * i) / n), R * Math.sin((a * i) / n)])); }
  const R = (r * r + H * H) / (2 * H), a0 = Math.asin(clamp((R - H) / R, -1, 1)); return Array.from({ length: n + 1 }, (_, i): P2 => { const t = mix(a0, Math.PI / 2, i / n); return [i === n ? 0 : R * Math.cos(t), R * Math.sin(t) - (R - H)]; });
}
export interface Skin { n: number; flat?: boolean; /** the angle of its first corner */ phase?: number; from?: number; to?: number; /** lobes: how many, how far they swell for a radius of one */ lobes?: number; swell?: number; /** eaves that rise in so many waves by so many metres */ waves?: number; wave?: number; /** the look of one patch: step round, row, of so many rows */ paint?: (i: number, k: number, rows: number) => Look }
/** A turned skin. The line runs from below up as for `lathe`; radii to the corners. */
export function shell(w: Work, x: number, z: number, y: number, line: readonly P2[], o: Skin): void {
  const a0 = o.from ?? o.phase ?? 0, a1 = o.to ?? a0 + TAU, n = o.n, m = line.length - 1, big = Math.max(...line.map((p) => p[0])), H = line[m][1] - line[0][1] || 1, S = o.swell ?? 0, L = o.lobes ?? 0, W = o.waves ?? 0;
  const lobe = (a: number): number => (L ? 1 + S * (Math.abs(Math.sin(((a - (o.phase ?? 0)) * L) / 2)) - 0.6) : 1), slope = (a: number): number => { if (!L) return 0; const e = ((a - (o.phase ?? 0)) * L) / 2; return (S * (L / 2) * Math.cos(e) * Math.sign(Math.sin(e) || 1)) / lobe(a); };
  const lift = (a: number, k: number): number => (W ? (o.wave ?? 0) * Math.abs(Math.sin(((a - (o.phase ?? 0)) * W) / 2)) ** 0.8 * Math.max(0, 1 - ((line[k][1] - line[0][1]) / H) * 2.2) ** 1.5 : 0);
  const e = line.slice(1).map((q, k): P2 => { const [r0, y0] = line[k], l = Math.hypot(q[0] - r0, q[1] - y0) || 1; return [(q[1] - y0) / l, (r0 - q[0]) / l]; }), nk = (k: number, side: number): P2 => { const a = e[side], b = e[k === side ? k - 1 : k]; if (!b || a[0] * b[0] + a[1] * b[1] < 0.75) return a; const l = Math.hypot(a[0] + b[0], a[1] + b[1]); return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]; };
  for (let k = 0; k < m; k++) for (let i = 0; i < n; i++) {
    const a = mix(a0, a1, i / n), b = mix(a0, a1, (i + 1) / n), mid = (a + b) / 2; if (o.paint) w.use(o.paint(i, k, m));
    const p = (t: number, j: number): P3 => { const r = line[j][0] * lobe(t); return [x + r * Math.cos(t), y + line[j][1] + lift(t, j), z + r * Math.sin(t)]; }, q = (t: number, j: number): P3 => { const v = nk(j, k), s = o.flat ? mid : t, c = Math.cos(s), d = Math.sin(s), g = o.flat ? 0 : L ? slope(t === a ? t + 1e-4 : t - 1e-4) : 0, l = Math.hypot(v[0], v[1], v[0] * g) || 1; return [(v[0] * (c + g * d)) / l, v[1] / l, (v[0] * (d - g * c)) / l]; };
    const ua = a * big + 500, ub = b * big + 500;
    if (line[k + 1][0] < 1e-4) w.soft([p(b, k), p(a, k), p(a, k + 1)], [q(b, k), q(a, k), q(mid, k + 1)], [ub, ua, (ua + ub) / 2]); else w.soft([p(b, k), p(a, k), p(a, k + 1), p(b, k + 1)], [q(b, k), q(a, k), q(a, k + 1), q(b, k + 1)], [ub, ua, ua, ub]);
  }
}
/** Ribs up a dome: `n` of them, so wide at the foot (narrower as it narrows), standing out so far. */
export function ribs(w: Work, x: number, z: number, y: number, line: readonly P2[], n: number, wide: number, out: number, phase = 0, from = 0, span = TAU): void {
  const big = Math.max(...line.map((p) => p[0])), whole = span > TAU - 0.01, keen = w.fine < 2 || wide < 0.16;
  for (let i = 0; i < (whole ? n : n + 1); i++) { const a = phase + from + (span * i) / n, c = Math.cos(a), s = Math.sin(a), P = (k: number, e: number, o: number): P3 => { const p = line[Math.max(0, k - 1)], q = line[Math.min(line.length - 1, k + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, f = (wide / 2) * e * clamp(line[k][0] / big, 0.25, 1), r = Math.max(0, line[k][0] + ((q[1] - p[1]) / l) * o); return [x + r * c - s * f, y + line[k][1] + ((p[0] - q[0]) / l) * o, z + r * s + c * f]; };
    for (let k = 0; k + 1 < line.length; k++) { if (line[k][0] < 0.05) break; if (keen) { w.flat([P(k, 1, -0.02), P(k, 0, out), P(k + 1, 0, out), P(k + 1, 1, -0.02)]); w.flat([P(k, 0, out), P(k, -1, -0.02), P(k + 1, -1, -0.02), P(k + 1, 0, out)]); } else { w.flat([P(k, 1, out), P(k, -1, out), P(k + 1, -1, out), P(k + 1, 1, out)]); w.flat([P(k, 1, -0.05), P(k, 1, out), P(k + 1, 1, out), P(k + 1, 1, -0.05)]); w.flat([P(k, -1, out), P(k, -1, -0.05), P(k + 1, -1, -0.05), P(k + 1, -1, out)]); } } }
}

// ---- what stands on the tip ---------------------------------------------------------------------------------------------------------------------------
export type Finial = 'crescent' | 'cross' | 'russian' | 'ball' | 'balls' | 'spike' | 'star' | 'none';
/** A flat plate in the upright plane that looks along `face`, by its outline (u, y from its foot), so thick. */
export function plate(w: Work, F: Face, q: readonly P2[], thick: number): void { const t = thick / 2; w.cap(q.map(([u, y]) => F.at(u, y, t))); w.cap(q.map(([u, y]) => F.at(u, y, -t)).reverse()); for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; w.flat([F.at(b[0], b[1], t), F.at(a[0], a[1], t), F.at(a[0], a[1], -t), F.at(b[0], b[1], -t)]); } }
/** A cross h high; `bars` 1 Latin, 2 with a small upper bar, 3 the Russian one with its slanting foot rest. It looks along `face`. */
export function cross(w: Work, x: number, y: number, z: number, h: number, bars: 1 | 2 | 3 = 1, face = 0): void {
  const F = looking(x, z, face, 0, y), t = Math.max(0.035, h * 0.055), B = (u0: number, u1: number, y0: number, y1: number): void => { w.block(F, u0, u1, y0, y1, t / 2, -t / 2); w.flat([F.at(u1, y0, -t / 2), F.at(u0, y0, -t / 2), F.at(u0, y1, -t / 2), F.at(u1, y1, -t / 2)]); };
  B(-t / 2, t / 2, -0.05, h); B(-h * 0.29, h * 0.29, h * 0.62, h * 0.62 + t); if (bars > 1) B(-h * 0.14, h * 0.14, h * 0.8, h * 0.8 + t * 0.9);
  if (bars > 2) { const q: P2[] = [[-h * 0.17, h * 0.4], [h * 0.17, h * 0.3], [h * 0.17, h * 0.3 + t], [-h * 0.17, h * 0.4 + t]]; plate(w, F, q, t); }
}
/** The thing on the tip, h high from y. Gives back its top. */
export function finial(w: Work, x: number, y: number, z: number, h: number, kind: Finial, l: Look = GILT, face = 0): number {
  if (kind === 'none') return y; w.use(l); const n = w.fine > 1 ? 10 : 6, ball = (r: number, at: number): void => w.lathe(x, y + at, z, Array.from({ length: 6 }, (_, i): P2 => { const t = (i / 5 - 0.5) * Math.PI; return [r * Math.cos(t), r * Math.sin(t)]; }), n, { flat: false });
  if (kind === 'cross' || kind === 'russian') { ball(h * 0.09, h * 0.07); w.tube([[x, y - 0.05, z], [x, y + h * 0.2, z]], h * 0.022, 5); cross(w, x, y + h * 0.15, z, h * 0.85, kind === 'russian' ? 3 : 1, face); return y + h; }
  if (kind === 'ball') { w.tube([[x, y - 0.05, z], [x, y + h, z]], h * 0.03, 5); ball(h * 0.22, h * 0.24); return y + h; }
  if (kind === 'spike') { w.lathe(x, y, z, [[h * 0.1, -0.05], [h * 0.05, h * 0.12], [h * 0.09, h * 0.2], [h * 0.03, h * 0.3], [0, h]], n); return y + h; }
  if (kind === 'star') { ball(h * 0.08, h * 0.1); w.tube([[x, y, z], [x, y + h * 0.4, z]], h * 0.025, 5); const F = looking(x, z, face, 0, y + h * 0.7); for (const s of [1, -1]) plate(w, F, [0, 1, 2].map((i): P2 => { const a = (i * TAU) / 3 + (s * Math.PI) / 2; return [h * 0.28 * Math.cos(a), h * 0.28 * Math.sin(a)]; }), h * (s > 0 ? 0.04 : 0.05)); return y + h; }
  // three balls of falling size on a rod, and over them, if it is wanted, the crescent, open to the sky
  w.tube([[x, y - 0.05, z], [x, y + h * (kind === 'balls' ? 1 : 0.62), z]], Math.max(0.02, h * 0.018), 5); ball(h * 0.12, h * 0.12); ball(h * 0.08, h * 0.32); ball(h * 0.055, h * 0.47); if (kind === 'balls') return y + h;
  const F = looking(x, z, face, 0, y + h * 0.8), R = h * 0.2, m = w.fine > 1 ? 12 : 6, q: P2[] = []; for (let i = 0; i <= m; i++) { const a = Math.PI / 2 + 0.45 + ((TAU - 0.9) * i) / m; q.push([R * Math.cos(a), R * Math.sin(a)]); } for (let i = m - 1; i > 0; i--) { const t = i / m, a = Math.PI / 2 + 0.45 + (TAU - 0.9) * t, r = R * (1 - 0.42 * Math.sin(Math.PI * t)); q.push([r * Math.cos(a), r * Math.sin(a) ]); } plate(w, F, q, Math.max(0.03, h * 0.035)); return y + h;
}

// ---- drums, lanterns, domes ---------------------------------------------------------------------------------------------------------------------------
export interface Drum { h: number; wall: Look; trim?: Look; /** 0 round */ sides?: number; /** how many windows; they stand in the middle of sides */ windows?: number; arch?: Arch; /** share of a side's width and of the height that a window takes */ wide?: number; tall?: number; style?: 'plain' | 'buttress' | 'pilasters' | 'columns' | 'arcade'; fill?: Gap['fill']; sash?: Look; mark?: readonly Look[]; cornice?: number; wavy?: boolean; bars?: readonly [number, number] }
/** The upright ring under a dome. Gives back the height of its top. */
export function drum(w: Work, x: number, z: number, y: number, r: number, d: Drum, face = 0): number {
  const win = d.windows ?? 8, trim = d.trim ?? d.wall, many = d.sides || Math.max(win, 1) * Math.max(1, Math.round((w.fine > 1 ? 24 : 16) / Math.max(win, 1))), each = Math.max(1, Math.round(many / Math.max(win, 1))), n = d.sides || many, side = 2 * r * Math.tan(Math.PI / n), style = d.style ?? 'plain', c = d.cornice ?? Math.min(0.5, d.h * 0.12), ring = ngon(x, z, r, n, face), top = y + d.h;
  const gap = d.sides ? side : (TAU * r) / Math.max(win, 1), hw0 = Math.min(side * 0.44, gap * 0.5 * (d.wide ?? 0.42)), wh = Math.min((d.h - c) * (d.tall ?? 0.66), hw0 * 7), hw = Math.max(0.12, hw0), sill = Math.max(0.08, (d.h - c - wh) * 0.55), arch = d.arch ?? 'round';
  for (let i = 0; i < n; i++) { const F = Face.of(ring[i], ring[(i + 1) % n], y), has = win > 0 && i % each === 0 && d.h > 0.7, peak = d.wavy ? side * 0.26 : 0;
    const out: P2[] = d.wavy ? [[0, 0], [side, 0], ...Array.from({ length: 7 }, (_, k): P2 => [side * (1 - k / 6), d.h + peak * Math.sin((Math.PI * k) / 6)])] : [[0, 0], [side, 0], [side, d.h], [0, d.h]];
    pierced(w, F, out, has ? [{ u: side / 2, y: sill, hw, h: Math.min(wh, d.h - sill - 0.1), arch, deep: Math.min(0.45, r * 0.12), trim, rim: d.mark ? hw * 0.4 : Math.min(0.2, hw * 0.35), out: 0.05, fill: d.fill ?? 'glass', sash: d.sash, mark: d.mark, bars: d.bars ?? [hw > 0.7 ? 3 : 2, Math.max(2, Math.round(wh / 0.8))] }] : [], d.wall);
    if (d.wavy && w.fine) { w.use(trim); w.sweep(F, Array.from({ length: 7 }, (_, k): P2 => [(side * k) / 6, d.h + peak * Math.sin((Math.PI * k) / 6)]), [[0.1, -0.05], [0.1, 0.16], [-0.06, 0.14], [-0.14, 0]]); const p = ring[i]; w.lathe(p[0], y, p[1], [[0.13, 0], [0.13, d.h * 0.9], [0.2, d.h * 0.97], [0.2, d.h]], 8, { flat: false }); } }
  if (w.fine && style !== 'plain') { w.use(style === 'buttress' ? d.wall : trim); const m = win || n; for (let i = 0; i < m; i++) { const a = face + ((i + 0.5) * TAU) / m, s = gap * 0.5 - hw * 1.2, R = d.sides && m === n ? r / Math.cos(Math.PI / n) : r;
      if (style === 'buttress') { const F = looking(x, z, a, R, y), b = clamp(s * 0.8, 0.25, 1.4), o = clamp(r * 0.14, 0.3, 1.6); w.block(F, -b / 2, b / 2, 0, d.h * 0.8, o, -0.1, 0.0); w.use(LEAD).lathe(...(F.at(0, 0, o * 0.45) as [number, number, number]).map((v, k) => (k === 1 ? y + d.h * 0.8 : v)) as [number, number, number], [[b * 0.62, 0], [b * 0.5, b * 0.34], [0, b * 0.62]], 8, { flat: false }); w.use(d.wall); }
      else if (style === 'pilasters') { const F = looking(x, z, a, R, y), b = clamp(s * 0.55, 0.18, 0.9); w.block(F, -b / 2, b / 2, 0, d.h - c, Math.min(0.22, b * 0.4), -0.2); w.block(F, -b * 0.62, b * 0.62, d.h - c - b * 0.8, d.h - c, Math.min(0.32, b * 0.6), -0.2); w.block(F, -b * 0.6, b * 0.6, 0, b * 0.5, Math.min(0.3, b * 0.55), -0.2); }
      else { const e = style === 'columns' ? clamp(gap * 0.13, 0.12, 0.6) : clamp(gap * 0.07, 0.08, 0.3), q = looking(x, z, a, R + e * (style === 'columns' ? 1.1 : 0.4)), H = d.h - c; w.lathe(q.x, y, q.z, [[e * 1.35, 0], [e * 1.35, e * 0.5], [e, e * 0.9], [e * 0.86, H - e * 2.2], [e * 1.35, H - e * 0.5], [e * 1.4, H]], w.fine > 1 ? 10 : 6, { flat: false }); } } }
  if (style === 'columns') { w.use(trim); turned(w, x, z, top, [[r, -c], [r + clamp(gap * 0.3, 0.3, 1.3), -c], [r + clamp(gap * 0.3, 0.3, 1.3), -c * 0.4], [r + clamp(gap * 0.36, 0.36, 1.5), 0], [0, 0.05]], d.sides ?? 0, face); }
  else if (!d.wavy) { w.use(trim); turned(w, x, z, top, w.fine ? [[r, -c], [r + c * 0.22, -c * 0.9], [r + c * 0.22, -c * 0.55], [r + c * 0.62, -c * 0.18], [r + c * 0.62, 0], [Math.max(0, r - 0.4), 0.04]] : [[r + c * 0.5, -c], [r + c * 0.5, 0], [0, 0.04]], d.sides ?? 0, face); }
  return top;
}
export interface Cover { look: Look; kind: 'plain' | 'seams' | 'ribs' | 'tiles' | 'melon' | 'lozenge' | 'bands'; n?: number; rib?: Look; more?: readonly Look[]; /** how far ribs stand out, or lobes swell */ out?: number }
export interface Dome { r: number; curve?: Curve; h?: number; cover: Cover; /** flat sides, as a cloister vault or a tent has; 0 round */ sides?: number; drum?: Drum; lantern?: { r?: number; h?: number; wall: Look; trim?: Look; open?: boolean; curve?: Curve }; finial?: Finial; /** its height */ tip?: number; gilt?: Look; face?: number; /** only the half that looks this way */ half?: number; /** how far the eave stands over the drum */ eave?: number }
/** A dome with whatever is over and under it, from y. Gives back the height of its tip. */
export function dome(w: Work, x: number, z: number, y: number, d: Dome): number {
  const face = d.face ?? 0, r = d.r, eave = d.eave ?? 0; if (d.drum) y = drum(w, x, z, y, r, d.drum, face);
  const kind = d.curve ?? 'half', wavy = d.drum?.wavy, sides = d.sides ?? 0, C = d.cover, rows = kind === 'cone' ? 1 : (w.fine > 1 ? (C.kind === 'lozenge' || C.kind === 'bands' ? 22 : r > 6 ? 16 : LINES[kind] ? 14 : 10) : w.fine ? 9 : 6); let line = curve(kind, r + eave, d.h, rows); const lr = d.lantern ? (d.lantern.r ?? r * 0.17) : 0;
  if (lr) { let k = line.length - 1; while (k > 1 && line[k - 1][0] < lr) k--; const a = line[k - 1], b = line[k], t = clamp((a[0] - lr) / (a[0] - b[0] || 1), 0, 1); line = [...line.slice(0, k), [lr, mix(a[1], b[1], t)]]; }
  const half = d.half !== undefined, from = half ? d.half! - Math.PI / 2 : 0, span = half ? Math.PI : TAU, seams = C.n ?? (C.kind === 'melon' ? 16 : C.kind === 'ribs' ? 8 : clamp(Math.round(r * 5.2), 12, 48)), base = round(w, r), n0 = sides || (C.kind === 'melon' ? seams * (w.fine > 1 ? 6 : w.fine ? 4 : 2) : C.kind === 'lozenge' || C.kind === 'bands' ? Math.max(24, seams * 2) : base), n = half ? Math.max(4, Math.round(n0 / 2)) : wavy ? Math.ceil(n0 / 16) * 16 : n0, k0 = sides ? 1 / Math.cos(Math.PI / sides) : 1, out = line.map(([a, b]): P2 => [a * k0, b]);
  const looks = [C.look, ...(C.more ?? [])], paint = C.kind === 'lozenge' && looks.length > 1 ? (i: number, k: number, m: number): Look => { if (k < 2) return looks[(k + 1) % looks.length]; if (k > m - 3) return looks[1]; const a = (i + k) % 6, b = (((i - k) % 6) + 6) % 6; return a === 0 || b === 0 ? looks[1] : looks.length > 2 && a === 3 && b === 3 ? looks[2] : looks[0]; } : C.kind === 'bands' && looks.length > 1 ? (i: number, k: number, m: number): Look => (k === 1 || k === 3 ? looks[1] : k === 2 ? ((i >> 1) % 2 ? looks[looks.length - 1] : looks[0]) : k > m - 4 ? looks[1] : looks[0]) : undefined;
  w.use(C.look); if (wavy) out.unshift([r * 0.93, -0.03]); else if (eave > 0.02) turned(w, x, z, y, [[r - 0.1, -0.08], [line[0][0], -0.08], [line[0][0], 0]], sides, face); else if (line[0][0] > r + 0.03) turned(w, x, z, y, [[r * 0.94, 0.02], [line[0][0] * 1.01, 0.02]], sides, face); // (a foot wider than its drum is seen from the street)
  shell(w, x, z, y, out, { n, flat: !!sides, phase: face + (sides ? Math.PI / sides : wavy ? Math.PI / (d.drum!.sides || 8) : 0), from: half ? from : undefined, to: half ? from + span : undefined, lobes: C.kind === 'melon' ? seams : 0, swell: C.out ?? 0.09, waves: wavy ? d.drum!.sides || 8 : 0, wave: wavy ? 2 * r * Math.tan(Math.PI / (d.drum!.sides || 8)) * 0.26 : 0, paint });
  if ((C.kind === 'seams' && w.fine > 1) || C.kind === 'ribs') { w.use(C.rib ?? (C.kind === 'seams' ? shade(C.look, 0.86) : C.look)); const m = C.kind === 'ribs' ? seams : half ? seams >> 1 : seams, wd = C.kind === 'ribs' ? clamp(r * 0.12, 0.12, 1.1) : clamp(r * 0.018, 0.05, 0.12), o = C.out ?? (C.kind === 'ribs' ? clamp(r * 0.045, 0.06, 0.45) : 0.045); ribs(w, x, z, y, sides ? out : line, m, wd, o, half ? 0 : face + (sides ? Math.PI / sides : Math.PI / m), from, span); }
  if (half) return y + line[line.length - 1][1];
  let top = y + line[line.length - 1][1];
  if (d.lantern) { const L = d.lantern, h = L.h ?? lr * 3, t = L.trim ?? L.wall; w.use(t); w.lathe(x, top, z, [[lr * 1.02, -lr * 0.3], [lr * 1.32, -lr * 0.1], [lr * 1.32, lr * 0.14], [0, lr * 0.16]], base); top += lr * 0.14;
    if (L.open && w.fine) { w.use(t); for (let i = 0; i < 8; i++) { const a = face + ((i + 0.5) * TAU) / 8; w.lathe(x + lr * 0.88 * Math.cos(a), top, z + lr * 0.88 * Math.sin(a), [[lr * 0.13, 0], [lr * 0.1, h * 0.08], [lr * 0.1, h * 0.86], [lr * 0.16, h]], 6, { flat: false }); } w.use(DARKNESS).lathe(x, top, z, [[lr * 0.5, 0], [lr * 0.5, h]], 8); w.use(t).lathe(x, top + h, z, [[lr * 0.7, 0], [lr * 1.12, 0], [lr * 1.2, lr * 0.16], [0, lr * 0.2]], base); top += h; } else top = drum(w, x, z, top, lr * 0.9, { h, wall: L.wall, trim: t, sides: 8, windows: 8, wide: 0.6, tall: 0.72, style: 'pilasters', cornice: lr * 0.25, bars: [1, 2] }, face);
    top = dome(w, x, z, top + 0.04, { r: lr * 0.95, curve: L.curve ?? 'half', cover: { ...C, kind: C.kind === 'ribs' ? 'ribs' : 'plain', n: 8 }, face }); }
  const rod = d.tip ?? clamp(r * 0.42, 0.7, 4.5); return finial(w, x, top - rod * 0.04, z, rod, d.finial ?? 'none', d.gilt ?? GILT, face);
}
/** The lead-covered slopes that lead from the corners of a square to a round or an eight-sided drum: half the square's width, the drum's. */
export function broaches(w: Work, x: number, z: number, y: number, half: number, r: number, h: number, l: Look, face = 0): void {
  const q = ngon(x, z, half, 4, face), o = ngon(x, z, r, 8, face); w.use(l);
  q.forEach((c, i) => { const a = o[(i * 2 + 7) % 8], b = o[(i * 2) % 8], p0 = q[(i + 3) % 4], p1 = q[(i + 1) % 4], t = 1 - (r * Math.tan(Math.PI / 8)) / half, m0 = [mix(c[0], p0[0], t / 2), mix(c[1], p0[1], t / 2)] as P2, m1 = [mix(c[0], p1[0], t / 2), mix(c[1], p1[1], t / 2)] as P2; w.flat([[m0[0], y, m0[1]], [c[0], y, c[1]], [b[0], y + h, b[1]], [a[0], y + h, a[1]]]); w.flat([[c[0], y, c[1]], [m1[0], y, m1[1]], [b[0], y + h, b[1]]]); });
}

// ---- balconies ----------------------------------------------------------------------------------------------------------------------------------------
/** Folded corbels in tiers, each cell between two of the tier under it: from half width r0 at y out to r1 at y + h. */
export function muqarnas(w: Work, x: number, z: number, y: number, r0: number, r1: number, h: number, tiers = 3, cells = 0, face = 0): void {
  const n = 2 * (cells || Math.max(8, Math.round((TAU * r0) / (w.fine > 1 ? 0.5 : 1)))), T = w.fine ? tiers : 1, step = (r1 - r0) / T, ring = (r: number, d: number, odd: number): P2[] => Array.from({ length: n }, (_, i): P2 => { const a = face - (i * TAU) / n, R = r + (i % 2 === odd ? d : 0); return [x + R * Math.cos(a), z + R * Math.sin(a)]; });
  for (let k = 0; k < T; k++) { const a = r0 + step * k, y0 = y + (h * k) / T, y1 = y + (h * (k + 0.82)) / T, y2 = y + (h * (k + 1)) / T, o = k % 2; const up = ring(a + step * 0.45, step * 0.55, 1 - o); w.taper(ring(a, step * 0.3, o), y0, up, y1); w.taper(up, y1, up, y2); if (k) w.lid([ring(a + 0.01, step * 0.31, o)], y0, false); }
}
/** A balcony round a shaft: carried by corbels from y - under up to y, its floor, and a parapet so high. Gives back the parapet's top. */
export function balcony(w: Work, x: number, z: number, y: number, r: number, R: number, o: { wall: Look; trim: Look; sides?: number; face?: number; under?: number; rail?: number; kind?: 'folded' | 'cove'; open?: boolean }): number {
  const s = o.sides ?? 0, f = o.face ?? 0, u = o.under ?? (R - r) * 1.7, h = o.rail ?? 1; w.use(o.trim); if (o.kind === 'cove' || !w.fine) turned(w, x, z, y, Array.from({ length: 5 }, (_, i): P2 => { const t = (i / 4) * (Math.PI / 2); return [r + (R - r) * (1 - Math.cos(t)), -u + u * Math.sin(t)]; }), s, f); else muqarnas(w, x, z, y - u, r, R, u, 3, 0, f);
  turned(w, x, z, y, [[r * 0.98, -0.02], [R + 0.06, 0.02], [R + 0.06, 0.16], [R, 0.18]], s, f);
  if (o.open && w.fine) { const n = s || Math.max(8, Math.round(R * 7)); for (let i = 0; i < n * 2; i++) { const a = f + ((i + 0.5) * Math.PI) / n; w.lathe(x + R * 0.97 * Math.cos(a), y + 0.16, z + R * 0.97 * Math.sin(a), [[0.045, 0], [0.045, h - 0.2]], 4); } turned(w, x, z, y + h, [[R - 0.08, -0.06], [R + 0.05, -0.06], [R + 0.05, 0.03], [R - 0.08, 0.03], [R - 0.08, -0.06]], s, f); }
  else { w.use(o.wall); turned(w, x, z, y, [[R, 0.16], [R, h - 0.1]], s, f); if (w.fine > 1) { const n = s || Math.max(8, Math.round((TAU * R) / 0.75)); w.use(o.trim); for (let i = 0; i < n; i++) { const F = looking(x, z, f + ((i + 0.5) * TAU) / n, s ? R / Math.cos(Math.PI / n) : R, y); w.block(F, -0.05, 0.05, 0.16, h - 0.1, 0.04, -0.06, 0, false); } } w.use(o.trim); turned(w, x, z, y + h, [[R, -0.1], [R + 0.06, -0.08], [R + 0.06, 0.02], [R - 0.14, 0.04], [R - 0.14, -h + 0.05]], s, f); }
  turned(w, x, z, y, [[R - 0.05, 0.05], [0, 0.05]], s, f); return y + h;
}
/** A little roofed place of columns, as on a Mughal roof or a minaret's top: columns on half width r, h high, its dome over them. Gives back the tip. */
export function chhatri(w: Work, x: number, z: number, y: number, r: number, h: number, o: { wall: Look; roof: Cover; n?: number; face?: number; curve?: Curve; finial?: Finial; arch?: Arch; eave?: number; high?: number; tip?: number }): number {
  const n = o.n ?? 8, f = o.face ?? 0, ring = ngon(x, z, r, n, f), side = 2 * r * Math.tan(Math.PI / n), t = Math.min(0.2, side * 0.12), inn = ngon(x, z, r - t * 1.3, n, f); w.use(o.wall);
  if (!w.fine) turned(w, x, z, y, [[r * 0.8, 0], [r * 0.8, h]], n, f);
  else for (let i = 0; i < n; i++) { const F = Face.of(ring[i], ring[(i + 1) % n], y), G = Face.of(inn[(i + 1) % n], inn[i], y), si = side * ((r - t * 1.3) / r), hw = side / 2 - t, line = gapLine(o.arch ?? 'cusp', hw, h * 0.9, w.fine > 1 ? 8 : 4), out = (L: number, k: number): P2[] => [[0, 0], ...line.map(([u, v]): P2 => [u * k + L / 2, v]), [L, 0], [L, h], [0, h]], ki = (si / 2 - t * 0.9) / hw; w.wall(F, out(side, 1)); w.wall(G, out(si, ki)); w.reveal(F.move(side / 2), line, 0, -t * 1.3, hw * (1 - ki)); }
  const e = o.eave ?? r * 0.32; turned(w, x, z, y + h, [[0, -0.02], [r - t, 0], [r + e, -e * 0.28], [r + e, -e * 0.28 + 0.07], [r * 1.0, e * 0.18], [r * 1.0, e * 0.5], [0, e * 0.5]], n, f);
  return dome(w, x, z, y + h + e * 0.45, { r: r * 0.93, curve: o.curve ?? 'bulb', h: o.high, cover: o.roof, finial: o.finial ?? 'spike', tip: o.tip ?? r * 0.8, face: f });
}

// ---- minarets -----------------------------------------------------------------------------------------------------------------------------------------
export type MinaretKind = 'ottoman' | 'mamluk' | 'maghrebi' | 'persian' | 'mughal' | 'seljuk' | 'malay' | 'gulf' | 'modern' | 'arab';
export interface Minaret { kind: MinaretKind; /** from y to its tip */ h: number; /** half its width at the foot; 0 as slim as its kind is */ r?: number; wall: Look; trim?: Look; cap?: Look; /** a second and third look for tiles, stripes and bands */ more?: readonly Look[]; balconies?: number; face?: number; finial?: Finial; /** the height at which it comes free of the building: doors and windows below are left out */ free?: number }
/** How wide such a tower is at the foot, half, for its height. */
export const slimness = (k: MinaretKind, h: number): number => clamp(h * ({ ottoman: 0.034, mamluk: 0.068, maghrebi: 0.098, persian: 0.05, mughal: 0.05, seljuk: 0.055, malay: 0.055, gulf: 0.05, modern: 0.045, arab: 0.075 } as const)[k], 0.5, k === 'maghrebi' ? 8 : 4.5);
const slit = (w: Work, x: number, z: number, y: number, a: number, r: number, wall: Look): void => { if (w.fine > 1) { const F = looking(x, z, a, r, y); w.use(shade(wall, 0.9)); w.sweep(F, gapLine('round', 0.13, 0.95, 4), [[0.09, -0.06], [0.09, 0.05], [0, 0.05], [0, -0.03]], true); w.use(DARKNESS).wall(F, gapLine('round', 0.13, 0.95, 4), [], 0.015); } };
/** A band of small upright leaves along an edge: merlons. */
export function merlons(w: Work, ring: readonly P2[], y: number, h: number, each: number, l: Look, kind: 'step' | 'leaf' = 'step', closed = true): void {
  if (!w.fine) return; const q: P2[] = kind === 'step' ? [[-0.42, 0], [0.42, 0], [0.42, 0.34], [0.27, 0.34], [0.27, 0.66], [0.12, 0.66], [0.12, 1], [-0.12, 1], [-0.12, 0.66], [-0.27, 0.66], [-0.27, 0.34], [-0.42, 0.34]] : [[-0.3, 0], [0.3, 0], [0.42, 0.3], [0.38, 0.58], [0.16, 0.8], [0, 1], [-0.16, 0.8], [-0.38, 0.58], [-0.42, 0.3]], t = Math.min(0.24, h * 0.3), F0 = new Face(0, 0, 1, 0), use = w.fine > 1 ? q : ([[-0.36, 0], [0.36, 0], [0.12, 1], [-0.12, 1]] as P2[]), st = w.stamp((s) => { s.use(l); plate(s, F0, use.map(([u, v]): P2 => [u * each, v * h]), t); });
  for (let i = 0; i < (closed ? ring.length : ring.length - 1); i++) { const a = ring[i], b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(L / each), F = Face.of(a, b, y); if (n < 1 || L < each * 0.7) continue; for (let k = 0; k < n; k++) w.put(st, F, (L * (k + 0.5)) / n, 0, -t / 2 - 0.02); }
}
/** A net of interlaced lozenges in relief, as on the towers of Morocco and Andalusia: between u0 and u1, y0 and y1. */
export function sebka(w: Work, F: Face, u0: number, u1: number, y0: number, y1: number, l: Look, across = 3): void {
  if (!w.fine) return; const e = (u1 - u0) / across, up = e * 1.35, rows = Math.max(1, Math.round((y1 - y0) / up)), v = (y1 - y0) / rows, t = Math.max(0.07, e * 0.13), at = (i: number, j: number): P2 => [u0 + (i * e) / 2, y0 + (j * v) / 2]; w.use(l);
  for (let j = 0; j < rows * 2; j++) for (let i = 0; i < across * 2; i++) { const [a, b] = (i + j) % 2 ? [at(i, j + 1), at(i + 1, j)] : [at(i, j), at(i + 1, j + 1)], d = [b[0] - a[0], b[1] - a[1]], n = Math.hypot(d[0], d[1]), s = (i + j) % 2 ? 1 : -1, bow = e * 0.12 * s, m: P2 = [(a[0] + b[0]) / 2 + (bow * d[1]) / n, (a[1] + b[1]) / 2 - (bow * d[0]) / n];
    const q = [-d[1] / n, d[0] / n], P = (p: P2, k: number, o: number): P3 => F.at(p[0] + (q[0] * t * k) / 2, p[1] + (q[1] * t * k) / 2, o), path = w.fine > 1 ? [a, m, b] : [a, b]; for (let k = 0; k + 1 < path.length; k++) { const A = path[k], B = path[k + 1]; w.flat([P(A, -1, 0.07), P(B, -1, 0.07), P(B, 1, 0.07), P(A, 1, 0.07)]); if (w.fine > 1) { w.flat([P(A, 1, 0.07), P(B, 1, 0.07), P(B, 1, 0), P(A, 1, 0)]); w.flat([P(B, -1, 0.07), P(A, -1, 0.07), P(A, -1, 0), P(B, -1, 0)]); } } }
}
/** A tower to call from. Gives back the height of its tip. */
export function minaret(w: Work, x: number, z: number, y: number, m: Minaret): number {
  const H = m.h, k = m.kind, r = m.r || slimness(k, H), face = m.face ?? 0, wall = m.wall, trim = m.trim ?? shade(wall, 1.06), cap = m.cap ?? LEAD, more = m.more ?? [], free = m.free ?? 0, tip = m.finial ?? 'crescent';
  const T = (y0: number, line: readonly P2[], n: number, l = wall): void => { w.use(l); turned(w, x, z, y + y0, line, n, face); }, ring = (at: number, R: number, n: number, o = 0.09, l = trim): void => { if (w.fine) T(at, [[R - 0.02, -o * 1.1], [R + o, -o * 0.6], [R + o, o * 0.5], [R - 0.02, o * 1.1]], n, l); };
  if (k === 'ottoman') { // a foot of flat sides, a slope to the slim shaft, one to three balconies, a tall cone of lead
    const n = w.fine > 1 ? 16 : 12, cone = clamp(H * 0.17, r * 3.2, r * 7), rod = clamp(H * 0.05, 0.7, 2.6), nb = m.balconies ?? (H > 58 ? 3 : H > 42 ? 2 : 1), top = H - cone - rod, base = Math.max(free, H * 0.13), rs = r * 0.78, bal = (i: number): number => mix(base + (top - base) * (nb > 1 ? 0.5 : 0.72), top - Math.max(2.4, H * 0.07) * 1.05, nb > 1 ? i / (nb - 1) : 0.8);
    T(0, [[r * 1.12, -0.5], [r * 1.12, 0.5], [r * 1.04, 0.7], [r * 1.04, base]], 8); ring(base, r * 1.04, 8); T(base, [[r * 1.04, 0], [rs * 1.02, r * 1.9]], 8); let at = base + r * 1.9, R = rs; ring(at, R * 1.02, n, 0.1);
    for (let i = 0; i < nb; i++) { const b = bal(i), out = R + clamp(r * 0.72, 0.5, 1.2); T(0, [[R, at], [R * 0.985, b]], n); for (let s = at + 2; s < b - 3; s += 5.5) slit(w, x, z, y + s, face + s * 1.3, R * 0.99, wall); balcony(w, x, z, y + b, R * 0.985, out, { wall, trim, under: (out - R) * 1.9, rail: 1.05, sides: 0, face }); at = b; const F = looking(x, z, face, R * 0.88, y + b); w.use(DARKNESS).block(F, -0.28, 0.28, 0, 1.8, 0.04, -0.2); R *= 0.88; }
    T(0, [[R, at], [R, top]], n); ring(top - 0.25, R, n, 0.12); T(top, [[R - 0.02, -0.12], [R * 1.14, -0.02], [R * 1.14, 0.08], [R * 0.86, cone * 0.2], [0.06, cone]], 0, cap); if (w.fine > 1) { w.use(shade(cap, 0.85)); ribs(w, x, z, y + top, [[R * 1.14, 0.08], [R * 0.86, cone * 0.2], [0.06, cone]], 12, 0.06, 0.03); }
    return finial(w, x, y + top + cone - 0.05, z, rod, tip, GILT, face);
  }
  if (k === 'mamluk' || k === 'gulf' || k === 'arab') { // three stages: square, eight-sided, round (or a ring of columns under a bulb)
    const plain = k !== 'mamluk', h1 = Math.max(free, H * 0.36), h2 = H * (plain ? 0.62 : 0.64), h3 = H * 0.8, rod = clamp(H * 0.05, 0.6, 2.4), r2 = r * 0.82, r3 = r * 0.6, F = ngon(x, z, r, 4, face), stripes = more[0];
    w.use(wall); F.forEach((a, i) => { const W = Face.of(a, F[(i + 1) % 4], y), g: Gap[] = []; const b = h1 - Math.min(free, h1 - 0.1); if (b > 3) { const hh = Math.min(b * 0.62, r * 3.2); g.push({ u: r, y: h1 - hh - r * 0.7, hw: r * 0.42, h: hh, arch: k === 'arab' ? 'round' : 'keel', fill: 'blind', deep: 0.22, panel: 0.12, margin: r * 0.2, trim, back: wall }); } pierced(w, W, [[0, 0], [2 * r, 0], [2 * r, h1], [0, h1]], g, wall); if (g.length && w.fine) { const q = gapLine('round', r * 0.17, Math.min(1.7, g[0].h * 0.5), 6), G = W.move(r, g[0].y + 0.9, -0.22); w.use(DARKNESS).wall(G, q, [], 0.015); w.use(trim).sweep(G, q, [[0.12, 0], [0.12, 0.08], [0, 0.08], [0, 0]], true); } });
    if (stripes && w.fine) for (let s = Math.max(0.4, free); s < h1 - 0.6; s += 0.9) { w.use(stripes); for (let i = 0; i < 4; i++) { const W = Face.of(F[i], F[(i + 1) % 4], y); for (const [a, b] of [[0, r * 0.33], [r * 1.67, r * 2]]) w.block(W, a, b, s, s + 0.45, 0.012, 0, 0, false); } }
    // corners cut to the eight-sided stage under its balcony
    w.use(trim); w.lid([F], y + h1);
    const b1 = y + h1 + r * 0.55; T(h1, [[r * 0.98, 0], [r2 * 1.0, r * 0.55]], 8); balcony(w, x, z, b1 + r * 0.55, r2, r2 + clamp(r * 0.42, 0.45, 1.1), { wall, trim, sides: 8, face, open: !plain, under: r * 0.55 }); const y1 = b1 - y + r * 0.55;
    const e = ngon(x, z, r2 * 0.92, 8, face), s8 = 2 * r2 * 0.92 * Math.tan(Math.PI / 8), hh = h2 - y1; e.forEach((a, i) => pierced(w, Face.of(a, e[(i + 1) % 8], y + y1), [[0, 0], [s8, 0], [s8, hh], [0, hh]], hh > 2.5 ? [{ u: s8 / 2, y: Math.min(1.1, hh * 0.2), hw: s8 * 0.3, h: hh * 0.62, arch: k === 'arab' ? 'round' : 'keel', deep: 0.2, trim, rim: 0.1, out: 0.05, fill: i % 2 ? 'blind' : 'dark' }] : [], wall)); ring(h2 - 0.3, r2 * 0.92, 8, 0.08);
    balcony(w, x, z, y + h2 + r * 0.4, r2 * 0.92, r2 * 0.92 + clamp(r * 0.36, 0.4, 1), { wall, trim, face, sides: 8, under: r * 0.62, open: !plain }); const y2 = h2 + r * 0.4;
    if (plain) { T(0, [[r3, y2], [r3, h3]], 0); for (let i = 0; i < 4; i++) slit(w, x, z, y + y2 + 1.3, face + (i * TAU) / 4, r3, wall); ring(h3 - 0.35, r3, 0, 0.16); const c = H - rod - h3; dome(w, x, z, y + h3, { r: r3, curve: c > r3 * 1.5 ? 'bulb' : c > r3 * 1.1 ? 'pointed' : 'half', h: Math.min(c, r3 * 2.1), cover: { look: cap, kind: 'plain' }, face }); return finial(w, x, y + h3 + Math.min(c, r3 * 2.1) - 0.05, z, H - h3 - Math.min(c, r3 * 2.1), tip, GILT, face); }
    chhatri(w, x, z, y + y2, r3, h3 - y2, { wall: trim, roof: { look: wall, kind: 'plain' }, face, arch: 'keel', curve: 'bulb', high: (H - rod - h3) * 0.85, eave: r3 * 0.4, finial: 'none' }); return finial(w, x, y + H - rod - (H - rod - h3) * 0.15 + r3 * 0.18, z, rod, tip, GILT, face);
  }
  if (k === 'maghrebi') { // a square shaft with nets of relief, merlons, a small second tower, a ribbed cap and three gilt balls
    const h1 = H * 0.76, r2 = r * 0.46, h2 = H * 0.92, R = ngon(x, z, r, 4, face), low = Math.max(free, h1 * 0.3), tiles = more[0] ?? look(TILE, '#2f7a5c');
    R.forEach((a, i) => { const W = Face.of(a, R[(i + 1) % 4], y), g: Gap[] = [], a1 = h1 * 0.93; if (h1 - low > 5 && w.fine) { const m1 = mix(low, a1, 0.46); g.push({ u: r, y: low + (m1 - low) * 0.2, hw: r * 0.3, h: (m1 - low) * 0.55, arch: 'horse', deep: 0.35, trim, rim: r * 0.09, out: 0.05, fill: 'dark', lights: r > 1.6 ? 2 : 1, panel: 0.1, margin: r * 0.26 }); g.push({ u: r, y: (m1 + a1) / 2, hw: r * 0.82, h: (a1 - m1) * 0.94, arch: 'flat', deep: 0.14, fill: 'blind', trim, back: more[1] ?? wall }); g[1].y = m1; } pierced(w, W, [[0, 0], [2 * r, 0], [2 * r, h1], [0, h1]], g, wall); if (g.length) sebka(w, W.move(0, 0, -0.14), r * 0.2, r * 1.8, g[1].y + 0.04, g[1].y + g[1].h - 0.04, trim, r > 2.4 ? 4 : 3); });
    if (more[0]) T(h1, [[r, -h1 * 0.055], [r + 0.03, -h1 * 0.055], [r + 0.03, -0.12]], 4, look(TILE, tiles.c, 0.2)); T(h1, [[r, -0.16], [r + 0.1, -0.12], [r + 0.1, 0.04], [r - 0.35, 0.06]], 4, trim); w.use(wall).lid([R], y + h1 + 0.03); merlons(w, R, y + h1 + 0.04, clamp(r * 0.36, 0.5, 1.2), clamp(r * 0.36, 0.5, 1.2), wall);
    const S = ngon(x, z, r2, 4, face), hs = h2 - h1; S.forEach((a, i) => pierced(w, Face.of(a, S[(i + 1) % 4], y + h1), [[0, 0], [2 * r2, 0], [2 * r2, hs], [0, hs]], [{ u: r2, y: hs * 0.22, hw: r2 * 0.42, h: hs * 0.56, arch: 'horse', deep: 0.2, trim, rim: 0.08, fill: 'dark', panel: 0.06, margin: r2 * 0.18 }], wall)); T(h2, [[r2, -0.12], [r2 + 0.08, -0.1], [r2 + 0.08, 0.03], [0, 0.05]], 4, trim); merlons(w, S, y + h2 + 0.03, r2 * 0.3, r2 * 0.4, wall);
    const c = r2 * 0.95; dome(w, x, z, y + h2, { r: r2 * 0.78, h: c, curve: 'pointed', cover: { look: cap.of === METAL ? wall : cap, kind: 'melon', n: 12 }, face }); return finial(w, x, y + h2 + c - 0.05, z, H - h2 - c, 'balls', GILT, face);
  }
  if (k === 'persian' || k === 'seljuk') { // a round shaft that narrows, bands and a net of colored brick, a gallery on folded corbels, a little roofed top
    const b = H * (k === 'persian' ? 0.86 : 0.9), r1 = r * (k === 'persian' ? 0.8 : 0.66), n = w.fine > 1 ? 24 : 12, foot = Math.max(free, H * 0.06), A = more[0] ?? shade(wall, 0.8), B = more[1] ?? trim, rAt = (h: number): number => mix(r, r1, h / b); T(0, [[r * 1.14, -0.5], [r * 1.14, foot]], 8); T(foot, [[r * 1.16, 0], [r, 0.25]], 8, trim);
    const rows = w.fine > 1 ? Math.round((b - foot) / (TAU * r / n)) : w.fine ? 12 : 3, line: P2[] = Array.from({ length: rows + 1 }, (_, i): P2 => { const h = mix(foot, b, i / rows); return [rAt(h), h]; }), band = Math.max(4, Math.round(rows / (k === 'persian' ? 4 : 6)));
    shell(w, x, z, y, line, { n, phase: face, paint: w.fine > 1 && k === 'persian' ? (i, j) => { const q = j % band; return q === 0 || q === band - 1 ? B : ((i + j) % 6 === 0 || (((i - j) % 6) + 6) % 6 === 0) ? A : wall; } : (_, j) => (j % band === 0 ? A : wall) }); if (k === 'seljuk') for (let i = 1; i < 6; i++) { const h = mix(foot, b, i / 6); T(h, [[rAt(h), -0.35], [rAt(h) + 0.1, -0.28], [rAt(h) + 0.1, 0.28], [rAt(h), 0.35]], n, trim); }
    const out = r1 + clamp(r * 0.5, 0.45, 1.3); balcony(w, x, z, y + b, r1, out, { wall: k === 'persian' ? A : wall, trim: k === 'persian' ? B : trim, face, under: (out - r1) * 2, open: k === 'persian' }); const ht = H - b, rt = r1 * 0.78;
    if (k === 'persian') return chhatri(w, x, z, y + b, rt, ht * 0.42, { wall: trim, n: 8, face, arch: 'keel', roof: { look: cap.of === METAL ? A : cap, kind: 'plain' }, curve: 'persian', high: ht * 0.32, tip: ht * 0.22, eave: rt * 0.25, finial: 'balls' });
    T(b, [[rt, 0], [rt, ht * 0.5]], n); T(b + ht * 0.5, [[rt * 1.1, 0], [0, ht * 0.4]], n, cap.of === METAL ? wall : cap); return finial(w, x, y + b + ht * 0.88, z, ht * 0.12 + 0.4, 'balls', GILT, face);
  }
  if (k === 'mughal') { // tapering, girt by balconies on brackets, a domed kiosk over it
    const nb = m.balconies ?? (H > 24 ? 3 : 2), kiosk = clamp(H * 0.2, r * 1.6, r * 3.4), b = H - kiosk, r1 = r * 0.72, n = 8, rAt = (h: number): number => mix(r, r1, h / b), mark = more[0] ?? trim; T(0, [[r * 1.2, -0.5], [r * 1.2, Math.max(0.8, r * 0.9)], [r * 1.02, Math.max(0.9, r * 1.05)]], n);
    for (let i = 0; i < nb; i++) { const h0 = (b * i) / nb, h1 = (b * (i + 1)) / nb; T(0, [[rAt(h0), Math.max(h0, 0.6)], [rAt(h1), h1]], n); if (w.fine) { for (const e of [0.12, 0.5, 0.86]) ring(mix(h0, h1, e), rAt(mix(h0, h1, e)), n, 0.05, mark); if (w.fine > 1) { w.use(mark); for (let s = 0; s < n; s++) { const a = face + ((s + 0.5) * TAU) / n, q = (h: number): P3 => { const R = rAt(h) / Math.cos(Math.PI / n); return [x + R * Math.cos(a), y + h, z + R * Math.sin(a)]; }; w.tube([q(Math.max(h0, 0.9)), q(h1)], 0.06, 4, false); } } } const out = rAt(h1) + clamp(r * 0.42, 0.35, 1); balcony(w, x, z, y + h1, rAt(h1), out, { wall: trim, trim, sides: n, face, open: true, rail: Math.min(1, r * 0.7), under: (out - rAt(h1)) * 1.1 }); }
    return chhatri(w, x, z, y + b, r1 * 0.88, kiosk * 0.36, { wall, n, face, roof: { look: cap.of === METAL ? trim : cap, kind: 'plain' }, high: kiosk * 0.4, tip: kiosk * 0.24, finial: 'balls', eave: r1 * 0.36 });
  }
  if (k === 'malay') { // plain, eight-sided or round, white, with rings of balcony, and an onion of metal or color
    const nb = m.balconies ?? (H > 26 ? 3 : 2), dom = clamp(H * 0.13, r * 1.4, r * 2.4), b = H - dom - H * 0.05, st = H * 0.13, body = b - st; T(0, [[r * 1.18, -0.5], [r * 1.18, Math.max(1.4, H * 0.05)], [r, Math.max(1.5, H * 0.056)]], 8); let R = r;
    for (let i = 0; i < nb; i++) { const h0 = (body * i) / nb, h1 = (body * (i + 1)) / nb, s = 2 * R * Math.tan(Math.PI / 8), q = ngon(x, z, R, 8, face), y0 = i ? h0 : Math.max(1.4, H * 0.05), hh = h1 - y0; q.forEach((a, j) => pierced(w, Face.of(a, q[(j + 1) % 8], y + y0), [[0, 0], [s, 0], [s, hh], [0, hh]], hh > 3 && j % 2 === 0 && h0 + 1 > free ? [{ u: s / 2, y: hh * 0.3, hw: s * 0.2, h: hh * 0.5, arch: 'point', deep: 0.15, trim, rim: 0.08, fill: 'dark' }] : [], wall)); balcony(w, x, z, y + h1, R, R + clamp(r * 0.5, 0.4, 1), { wall, trim, sides: 8, face, kind: 'cove', under: r * 0.6, open: i === nb - 1 }); R *= 0.86; }
    chhatri(w, x, z, y + body, R * 0.95, st, { wall, n: 8, face, arch: 'point', roof: { look: cap, kind: 'plain' }, curve: 'bulb', high: dom, eave: R * 0.3, finial: 'none' }); return finial(w, x, y + b + dom - 0.05 + R * 0.12, z, H * 0.05, tip, GILT, face);
  }
  // modern: a slim square shaft of concrete with upright grooves, an open top between its four corner fins, a small dome or a spike
  const b = H * 0.74, t = r * 0.3, b2 = H * 0.86; T(0, [[r * 0.86, 0], [r * 0.86, b]], 4, shade(wall, 0.93)); const q = ngon(x, z, r - t / 2, 4, face); w.use(wall); for (const c of q) { const F = looking(c[0], c[1], face, t / 2, y); w.block(F, -t / 2, t / 2, -0.3, b2, 0, -t); w.flat([F.at(t / 2, 0, -t), F.at(-t / 2, 0, -t), F.at(-t / 2, b2, -t), F.at(t / 2, b2, -t)]); }
  for (let i = 0; i < 4; i++) { const a = face + (i * TAU) / 4; for (let s = Math.max(free, 2) + 1; s < b - 3; s += 4.2) if (w.fine) { const F = looking(x, z, a, r * 0.86, y + s); w.use(DARKNESS).block(F, -r * 0.16, r * 0.16, 0, 2.4, 0.02); } }
  T(b, [[r * 0.84, -0.4], [r * 1.42, -0.1], [r * 1.42, 0.95], [r * 1.34, 0.95], [r * 1.34, 0.05], [0, 0.05]], 4, wall); T(b2, [[0, 0], [r * 1.12, 0], [r * 1.12, 0.35], [0, 0.4]], 4, wall); const d = Math.min(H * 0.09, r * 1.5); dome(w, x, z, y + b2 + 0.35, { r: r * 0.86, h: d, curve: d > r * 1.2 ? 'bulb' : 'pointed', cover: { look: cap, kind: 'plain' }, face }); return finial(w, x, y + b2 + 0.3 + d, z, H - b2 - d - 0.3, tip, GILT, face);
}
export { hex, TILE as TILES };
