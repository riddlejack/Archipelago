// THE FRONTS OF THE NEW AGE: what every church between 1450 and 1900 that is not Gothic is dressed in. The ancients' order (a pedestal, a pilaster or a column, a beam in three
// parts, a pediment) laid over a wall, storey upon storey; windows and doors with frames and hoods; niches with saints; scrolls that lead from the wide storey below to the narrow
// one above; bell towers in stages with their helms. baroque.ts says which of it a church gets and how high; here is how it is made.
import { blob, carve, loft, plate, volute } from './carving';
import { broaches, dome, finial, looking, ngon, turned, DARKNESS, type Cover, type Finial } from './domes';
import { arcade } from './orders';
import { clamp, Face, look, METAL, mix, PANE, shade, TAU, WOOD, type Look, type P2, type P3, type Stamp, type Work } from './work';

export type Cap = 'tuscan' | 'ionic' | 'corinthian';
export interface Style {
  /** the wall, the pilasters and beams, frames and carving, the walls at the sides, the niches' ground */ wall: Look; order: Look; trim: Look; side: Look; ground: Look; saint: Look;
  roof: Look; /** lead, copper or slate of helms and domes */ helm: Look; helmKind: Cover['kind']; /** a second tile for a dome's ribs */ rib?: Look; cap: Cap; sash: Look; door: Look; gilt: Look; finial: Finial; /** how much carving, 0 to 1 */ rich: number;
  /** panels of blue and white tiles */ azulejo?: boolean;
}
export type Win = 'arch' | 'seg' | 'rect' | 'oval' | 'round' | 'thermal';
export const GLASS = look(PANE, '#39444c');

/** The line of a hole, with the hole on its right hand: from the left foot up and over. */
export function holeLine(kind: Win, u: number, y: number, wd: number, ht: number, n = 12): P2[] {
  const a = wd / 2, arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, m: number): P2[] => Array.from({ length: m + 1 }, (_, i): P2 => { const t = mix(from, to, i / m); return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)]; });
  if (kind === 'rect') return [[u - a, y], [u - a, y + ht], [u + a, y + ht], [u + a, y]];
  if (kind === 'oval' || kind === 'round') return arc(u, y + ht / 2, a, kind === 'round' ? a : ht / 2, Math.PI, -Math.PI * (1 - 2 / (n * 1.6)), Math.round(n * 1.6) - 1);
  if (kind === 'thermal') return arc(u, y, a, ht, Math.PI, 0, n);
  if (kind === 'seg') { const r = wd * 0.17, R = (a * a + r * r) / (2 * r), t = Math.asin(a / R); return [[u - a, y], ...arc(u, y + ht - R, R, R, Math.PI / 2 + t, Math.PI / 2 - t, Math.max(3, n >> 1)), [u + a, y]]; }
  return [[u - a, y], ...arc(u, y + ht - a, a, a, Math.PI, 0, n), [u + a, y]];
}
/** How high a hole reaches at a place across it, over its foot, and from where. */
const reach = (line: readonly P2[], u: number): P2 | null => { let a = Infinity, b = -Infinity; for (let i = 0, j = line.length - 1; i < line.length; j = i++) { const p = line[j], q = line[i]; if (p[0] > u !== q[0] > u) { const y = p[1] + ((q[1] - p[1]) * (u - p[0])) / (q[0] - p[0]); a = Math.min(a, y); b = Math.max(b, y); } } return b > a ? [a, b] : null; };

export interface Opening { fill?: 'glass' | 'louvre' | 'bell' | 'door' | 'blind'; frame?: number; out?: number; hood?: 'tri' | 'seg' | 'flat' | 'crest' | 'none'; sill?: boolean; key?: boolean; deep?: number; leaf?: Look; trim?: Look }
/** One side of something, on which things are put; when all is there, `done` cuts the holes. */
export class Side {
  readonly holes: P2[][] = []; readonly G: Face; /** from where to where the doors reach, that no plinth runs across them */ readonly doors: P2[] = [];
  constructor(readonly w: Work, F: Face, readonly st: Style, o = 0, readonly wall: Look = st.wall) { this.G = o ? F.move(0, 0, o) : F; }
  done(outline: readonly P2[]): void { this.w.use(this.wall).wall(this.G, outline, this.holes); }
  window(kind: Win, u: number, y: number, wd: number, ht: number, o: Opening = {}): void {
    const { w, G, st } = this, line = holeLine(kind, u, y, wd, ht, [5, 8, 14][w.fine]), deep = o.deep ?? clamp(wd * 0.28, 0.22, 0.6), a = wd / 2, fw = o.frame ?? clamp(wd * 0.15, 0.1, 0.42), po = o.out ?? clamp(fw * 0.45, 0.05, 0.16), trim = o.trim ?? st.trim, fill = o.fill ?? 'glass', whole = kind === 'oval' || kind === 'round';
    this.holes.push(line); if (fill === 'door') this.doors.push([u - a - fw * 1.3, u + a + fw * 1.3]); w.use(fw > 0 ? trim : this.wall).reveal(G, line, 0, -deep, 0, true);
    if (fill === 'louvre' || fill === 'bell') { w.use(DARKNESS).wall(G, line, [], -deep - 0.02); if (w.fine) { if (fill === 'louvre') { w.use(look(WOOD, '#4c463d')); const n = Math.min(14, Math.floor(ht / 0.42)); for (let i = 0; i < n; i++) { const h = y + ((i + 0.4) * ht) / n, s = kind === 'arch' && h > y + ht - a ? Math.sqrt(Math.max(0, a * a - (h - y - ht + a) ** 2)) : a; if (s > 0.12) w.flat([G.at(u - s, h, -0.06), G.at(u + s, h, -0.06), G.at(u + s, h + (ht / n) * 0.8, -deep), G.at(u - s, h + (ht / n) * 0.8, -deep)]); } } else bell(w, G, u, y + ht * 0.86, -deep * 0.5, Math.min(wd * 0.66, ht * 0.4)); } }
    else if (fill === 'door') doors(w, G, u, y, wd, ht, line, deep, o.leaf ?? st.door, kind, st);
    else if (fill === 'blind') w.use(st.ground).wall(G, line, [], -deep);
    else {
      w.use(GLASS).wall(G, line, [], -deep);
      if (w.fine) { w.use(st.sash); const t = 0.05, o1 = -deep + 0.05, nx = Math.max(1, Math.round(wd / (w.fine > 1 ? 0.6 : 1.1))), ny = Math.max(1, Math.round(ht / (w.fine > 1 ? 0.75 : 1.4)));
        for (let i = 1; i < nx; i++) { const x = u - a + (wd * i) / nx, r = reach(line, x); if (r) w.block(G, x - t / 2, x + t / 2, r[0], r[1], o1, -deep, 0, false); }
        for (let i = 1; i < ny; i++) { const h = y + (ht * i) / ny; let s = a; if (whole) s = a * Math.sqrt(Math.max(0, 1 - ((h - y - ht / 2) / (ht / 2)) ** 2)); else if (kind === 'thermal') s = a * Math.sqrt(Math.max(0, 1 - ((h - y) / ht) ** 2)); else if (kind === 'arch' && h > y + ht - a) s = Math.sqrt(Math.max(0, a * a - (h - y - ht + a) ** 2)); if (s > 0.1) w.block(G, u - s, u + s, h - t / 2, h + t / 2, o1, -deep, 0, false); }
        if (kind === 'thermal' && wd > 2) { w.use(trim); for (const s of [-1, 1]) { const x = u + s * wd * 0.17, r = reach(line, x); if (r) w.block(G, x - wd * 0.035, x + wd * 0.035, r[0], r[1], 0, -deep, 0, false); } } } }
    if (!w.fine || fw <= 0) return;
    w.use(trim); const sec: P2[] = w.fine > 1 ? [[fw, 0], [fw, po], [fw * 0.7, po * 1.25], [fw * 0.45, po * 0.7], [0.0, po * 0.7], [0, 0]] : [[fw, 0], [fw, po], [0, po * 0.8], [0, 0]];
    w.sweep(G, line, sec, true);
    if (o.sill && !whole) { w.block(G, u - a - fw * 1.5, u + a + fw * 1.5, y - fw * 1.05, y - fw * 0.2, po + 0.14, 0, 0.03); }
    const top = y + ht + (o.hood && o.hood !== 'none' ? fw : 0);
    if (o.key && fill !== 'blind') carve(w, 'keystone', trim, G, u, y + ht - fw * 0.15, 0, fw * 2.1);
    if (o.hood && o.hood !== 'none') { const H = clamp(wd * 0.2, 0.16, 0.5), b = a + fw * 1.35;
      if (o.hood === 'crest') { w.block(G, u - b, u + b, top + H * 0.2, top + H * 0.55, po + 0.16, 0, 0.03); carve(w, 'cartouche', trim, G, u, top + H * 0.5 + wd * 0.3, 0.02, wd * 0.62); for (const s of [-1, 1]) volute(w, G, u + s * wd * 0.2, top + H * 0.55, wd * 0.42, wd * 0.34, s, po + 0.06, 0); }
      else { beam(w, G, [[u - b, 0], [u - b, 0.05], [u + b, 0.05], [u + b, 0]], top + 0.02, H * 1.5, trim, 0); if (o.hood !== 'flat') pediment(w, G, u - b - 0.04, u + b + 0.04, top + 0.02 + H * 1.5, wd * (o.hood === 'tri' ? 0.27 : 0.24), 0.05, o.hood, trim, this.wall, H * 0.45); if (st.rich > 0.4) for (const s of [-1, 1]) carve(w, 'console', trim, G, u + s * (b - fw * 0.5), top + 0.02, 0, fw * 1.9); } }
  }
  /** A niche: a hollow half round with a half dome over it, and who stands in it. */
  niche(u: number, y: number, wd: number, ht: number, who: number | null, hood: Opening['hood'] = 'none', kind = this.st.trim): void {
    const { w, G, st } = this, line = holeLine('arch', u, y, wd, ht, w.fine > 1 ? 12 : 6), a = wd / 2, n = w.fine > 1 ? 8 : 4, dp = a * 0.86, sp = y + ht - a; this.holes.push(line); w.use(st.ground);
    const c = (i: number): P2 => { const t = Math.PI * (1 - i / n); return [Math.cos(t), Math.sin(t)]; };
    for (let i = 0; i < n; i++) { const [x0, o0] = c(i), [x1, o1] = c(i + 1), P = (x: number, h: number, o: number): P3 => G.at(u + x * a, h, -o * dp), N = (x: number, o: number): P3 => { const q = G.at(-x, 0, o), z = G.at(0, 0, 0); return [q[0] - z[0], 0, q[2] - z[2]]; };
      w.soft([P(x0, y, o0), P(x1, y, o1), P(x1, sp, o1), P(x0, sp, o0)], [N(x0, o0), N(x1, o1), N(x1, o1), N(x0, o0)]);
      for (let k = 0; k < 3; k++) { const b0 = (k * Math.PI) / 6, b1 = ((k + 1) * Math.PI) / 6, M = (x: number, o: number, b: number): P3 => { const q = N(x, o), s = Math.cos(b); return [q[0] * s, -Math.sin(b), q[2] * s]; }, Q = (x: number, o: number, b: number): P3 => P(x * Math.cos(b), sp + a * Math.sin(b), o * Math.cos(b)); w.soft([Q(x0, o0, b0), Q(x1, o1, b0), Q(x1, o1, b1), Q(x0, o0, b1)], [M(x0, o0, b0), M(x1, o1, b0), M(x1, o1, b1), M(x0, o0, b1)]); } }
    w.flat([G.at(u - a, y, 0), G.at(u + a, y, 0), ...Array.from({ length: n - 1 }, (_, i): P3 => { const [x, o] = c(n - 1 - i); return G.at(u + x * a, y, -o * dp); })]);
    if (!w.fine) return; const fw = clamp(wd * 0.14, 0.08, 0.3); w.use(kind).sweep(G, line, [[fw, 0], [fw, 0.09], [0, 0.06], [0, 0]], true); w.block(G, u - a - fw * 1.4, u + a + fw * 1.4, y - fw * 1.2, y, 0.2, 0);
    if (who !== null) { w.use(st.saint).block(G, u - a * 0.5, u + a * 0.5, y, y + ht * 0.06, -a * 0.02, -a * 0.75, 0, false); carve(w, 'saint', st.saint, G, u, y + ht * 0.06, -a * 0.36, ht * 0.76, who); }
    if (hood && hood !== 'none') { const b = a + fw * 1.4, h = wd * 0.2; beam(w, G, [[u - b, 0], [u - b, 0.04], [u + b, 0.04], [u + b, 0]], y + ht + fw, h, kind, 0); pediment(w, G, u - b, u + b, y + ht + fw + h, wd * 0.25, 0.04, hood === 'tri' ? 'tri' : 'seg', kind, this.wall, h * 0.55); }
  }
  /** A sunk or raised field with a frame. */
  field(u: number, y: number, wd: number, ht: number, what: 'frame' | 'azulejo' | 'cartouche' | 'swag'): void {
    const { w, G, st } = this; if (!w.fine || wd < 0.4 || ht < 0.4) return;
    if (what === 'swag') { carve(w, 'garland', st.trim, G, u, y + ht * 0.7, 0, Math.min(wd * 0.8, ht * 1.6)); return; }
    if (what === 'cartouche') { carve(w, 'cartouche', st.trim, G, u, y + ht / 2, 0, Math.min(ht, wd) * 0.95); return; }
    const l = holeLine('rect', u, y, wd, ht), t = clamp(Math.min(wd, ht) * 0.08, 0.06, 0.16);
    if (what === 'azulejo') { w.use(look(11, '#8fa3bd', 5.1)).wall(G, [[u - wd / 2, y], [u + wd / 2, y], [u + wd / 2, y + ht], [u - wd / 2, y + ht]], [], 0.02); const n = w.fine > 1 ? 5 : 3; for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const a = wd / n; w.use(look(11, (i + j) % 2 ? '#c9d2dc' : '#54719c', 5.1)).wall(G, holeLine('oval', u - wd / 2 + (i + 0.5) * a, y + ht * (0.12 + j * 0.46), a * 0.74, ht * 0.3, 8), [], 0.03); } w.use(st.trim); }
    w.use(st.trim).sweep(G, l, [[t, 0], [t, 0.05], [0, 0.07], [0, 0]], true);
  }
}
/** A bell on its headstock. */
export function bell(w: Work, G: Face, u: number, y: number, o: number, d: number): void {
  const r = d / 2, p = G.at(u, y, o); w.use(look(METAL, '#6b6247')).lathe(p[0], p[1] - d, p[2], [[r, 0], [r * 0.97, d * 0.06], [r * 0.72, d * 0.3], [r * 0.58, d * 0.6], [r * 0.5, d * 0.76], [r * 0.2, d * 0.84], [0.0, d * 0.86]], w.fine > 1 ? 12 : 7, { flat: false });
  w.lathe(p[0], p[1] - d, p[2], [[0, d * 0.02], [r * 0.95, 0.0]], 8, { flat: false }); w.use(look(WOOD, '#4a3a2c')).block(G, u - r * 1.25, u + r * 1.25, y - d * 0.16, y + d * 0.06, o + r * 0.22, o - r * 0.22);
}
function doors(w: Work, G: Face, u: number, y: number, wd: number, ht: number, line: readonly P2[], deep: number, l: Look, kind: Win, st: Style): void {
  const a = wd / 2, fan = kind === 'arch' && ht > wd * 1.5, h = fan ? ht - a : ht; w.use(l).wall(G, line, [], -deep); if (!w.fine) return;
  if (fan) { w.use(GLASS).wall(G, holeLine('thermal', u, y + h + 0.12, wd * 0.9, a * 0.84, 10), [], -deep + 0.02); w.use(st.sash); for (let i = 1; i < 6; i++) { const t = (Math.PI * i) / 6; w.tube([G.at(u, y + h + 0.12, -deep + 0.05), G.at(u + Math.cos(t) * a * 0.9, y + h + 0.12 + Math.sin(t) * a * 0.84, -deep + 0.05)], 0.025, 4, false); } }
  w.use(shade(l, 0.82)).block(G, u - a, u + a, y + h - 0.02, y + h + 0.12, -deep + 0.12, -deep); const q = wd > 1.5 ? 2 : 1, rows = Math.max(2, Math.round(h / 1.3));
  for (let i = 0; i < q; i++) for (let k = 0; k < rows; k++) { const m = 0.1, x0 = u - a + (wd * i) / q + m, x1 = u - a + (wd * (i + 1)) / q - m, y0 = y + 0.1 + ((h - 0.1) * k) / rows + m * 0.4, y1 = y + 0.1 + ((h - 0.1) * (k + 1)) / rows - m * 0.7; w.use(shade(l, 1.18)).sweep(G, holeLine('rect', (x0 + x1) / 2, y0, x1 - x0, y1 - y0), [[0, -deep], [0, -deep + 0.06], [-0.06, -deep + 0.05], [-0.1, -deep + 0.015]], true); }
  if (q > 1) w.use(shade(l, 0.6)).block(G, u - 0.025, u + 0.025, y, y + h, -deep + 0.05, -deep);
}

// ---- the order ----------------------------------------------------------------------------------------------------------------------------------------
const CAPS = new Map<string, Stamp>(), HIGH: Record<Cap, number> = { tuscan: 0.42, ionic: 0.46, corinthian: 1.08 };
/** The head of a pilaster (flat) or of a column: 1 the width of its shaft, foot at y 0. */
function capital(w: Work, kind: Cap, flat: boolean, l: Look): Stamp {
  const key = `${kind}${flat}${w.fine}`; let r = CAPS.get(key);
  if (!r) CAPS.set(key, (r = w.stamp((q) => {
    const F = new Face(0, 0, 1, 0), dp = 0.17, plateAt = (h: number, y0: number, y1: number): void => { if (flat) q.block(F, -h, h, y0, y1, dp + h - 0.5, 0); else { q.block(F, -h, h, y0, y1, h, -h); q.flat([F.at(h, y0, -h), F.at(-h, y0, -h), F.at(-h, y1, -h), F.at(h, y1, -h)]); } }, body = (line: readonly P2[]): void => { if (flat) for (let i = 0; i + 1 < line.length; i++) { const [a, y0] = line[i], [b, y1] = line[i + 1], p = (s: number, y: number, r_: number): P3 => F.at(s * r_, y, dp + r_ - 0.5); q.flat([p(-1, y0, a), p(1, y0, a), p(1, y1, b), p(-1, y1, b)]); q.flat([F.at(-a, y0, 0), p(-1, y0, a), p(-1, y1, b), F.at(-b, y1, 0)]); q.flat([p(1, y0, a), F.at(a, y0, 0), F.at(b, y1, 0), p(1, y1, b)]); } else q.lathe(0, 0, 0, line, q.fine > 1 ? 16 : 8, { flat: false }); };
    const curl = (x: number, y: number, z: number, rr: number): void => { if (q.fine > 1) loft(q, [[1, -0.05], [1, 0.05], [0.55, 0.075], [0.3, 0.05]].map(([k, d]) => Array.from({ length: 9 }, (_, j): P3 => { const a = -(TAU * j) / 9; return [x + Math.cos(a) * rr * k, y + Math.sin(a) * rr * k, z + d]; }))); else blob(q, x, y, z, rr, rr, 0.06, 6, 2); };
    if (kind === 'tuscan') { body([[0.5, 0], [0.56, 0.02], [0.56, 0.06], [0.5, 0.08], [0.5, 0.18], [0.54, 0.2], [0.63, 0.29]]); plateAt(0.66, 0.29, 0.42); }
    else if (kind === 'ionic') { body([[0.5, 0], [0.5, 0.1], [0.6, 0.2], [0.6, 0.26]]); for (const s of [-1, 1]) { curl(s * 0.52, 0.18, flat ? dp + 0.1 : 0.5, 0.18); if (!flat) curl(s * 0.52, 0.18, -0.5, 0.18); } if (flat) q.block(F, -0.5, 0.5, 0.2, 0.33, dp + 0.12, 0); else q.block(F, -0.5, 0.5, 0.2, 0.33, 0.52, -0.52); plateAt(0.62, 0.35, 0.46); }
    else { body([[0.54, 0], [0.54, 0.05], [0.47, 0.07], [0.45, 0.45], [0.52, 0.72], [0.62, 0.9]]); plateAt(0.68, 0.93, 1.08);
      const leaf = (x: number, z: number, nx: number, nz: number, h: number, wd: number): void => { const tx = nz, tz = -nx, rows: [number, number, number][] = [[0, 0.02, 0.8], [h * 0.45, 0.05, 1], [h * 0.8, 0.11, 0.86], [h, 0.2, 0.55], [h * 0.93, 0.25, 0.25]], pt = (s: number, [y, o, k]: [number, number, number], up: number): P3 => [x + nx * (o + up) + tx * s * wd * k * 0.5, 0.07 + y, z + nz * (o + up) + tz * s * wd * k * 0.5]; for (let i = 0; i + 1 < rows.length; i++) { q.flat([pt(-1, rows[i], 0), pt(0, rows[i], 0.045), pt(0, rows[i + 1], 0.045), pt(-1, rows[i + 1], 0)]); q.flat([pt(0, rows[i], 0.045), pt(1, rows[i], 0), pt(1, rows[i + 1], 0), pt(0, rows[i + 1], 0.045)]); } };
      if (q.fine) { if (flat) { for (const x of [-0.34, 0, 0.34]) leaf(x, dp - 0.05, 0, 1, 0.36, 0.34); for (const x of [-0.42, -0.17, 0.17, 0.42]) leaf(x, dp - 0.05, 0, 1, 0.64, 0.3); for (const s of [-1, 1]) leaf(s * 0.45, dp * 0.4, s, 0, 0.4, 0.2); } else for (let k = 0; k < 16; k++) { const a = (TAU * k) / 16, h = k % 2 ? 0.64 : 0.36; leaf(Math.cos(a) * 0.44, Math.sin(a) * 0.44, Math.cos(a), Math.sin(a), h, 0.3); }
        for (const s of [-1, 1]) { curl(s * 0.56, 0.84, flat ? dp + 0.1 : 0.52, 0.11); if (!flat) curl(s * 0.56, 0.84, -0.52, 0.11); } blob(q, 0, 0.97, flat ? dp + 0.16 : 0.66, 0.09, 0.09, 0.05, 6, 3); } }
  })));
  return w.use(l).dye(r);
}
export function pilaster(w: Work, G: Face, u: number, y0: number, y1: number, wd: number, cap: Cap, l: Look, out = wd * 0.17): void {
  const h = HIGH[cap] * wd, a = wd / 2, b = w.fine ? wd * 0.42 : 0; w.use(l);
  if (b) { w.block(G, u - a * 1.34, u + a * 1.34, y0, y0 + b * 0.42, out + a * 0.34, 0); w.string(G, u - a, u + a, y0 + b * 0.42, [[out + a * 0.26, 0], [out + a * 0.3, b * 0.12], [out + a * 0.26, b * 0.26], [out + a * 0.08, b * 0.3], [out + a * 0.14, b * 0.42], [out + a * 0.12, b * 0.52], [out, b * 0.58]]); for (const s of [-1, 1]) w.block(G, s < 0 ? u - a * 1.2 : u + a, s < 0 ? u - a : u + a * 1.2, y0 + b * 0.42, y0 + b * 0.9, out + a * 0.1, 0); }
  w.block(G, u - a, u + a, y0 + b, y1 - h, out, 0, 0, false); w.put(capital(w, cap, true, l), G, u, y1 - h, out - wd * 0.17, wd);
}
export function column(w: Work, G: Face, u: number, o: number, y0: number, y1: number, d: number, cap: Cap, l: Look): void {
  const h = HIGH[cap] * d * 0.86, r = d / 2, p = G.at(u, y0, o), H = y1 - y0 - h; w.use(l).block(G, u - r * 1.36, u + r * 1.36, y0, y0 + d * 0.16, o + r * 1.36, o - r * 1.36);
  w.lathe(p[0], p[1], p[2], w.fine ? [[r * 1.32, d * 0.16], [r * 1.38, d * 0.22], [r * 1.3, d * 0.29], [r * 1.12, d * 0.32], [r * 1.2, d * 0.4], [r * 1.12, d * 0.46], [r, d * 0.5], [r * 0.99, H * 0.34], [r * 0.93, H * 0.7], [r * 0.85, H]] : [[r, d * 0.16], [r * 0.85, H]], w.fine > 1 ? (d > 0.7 ? 20 : 12) : 8, { flat: false });
  w.put(capital(w, cap, false, l), G, u, y1 - h, o, d * 0.86);
}
/** A pedestal under one of them. */
export function pedestal(w: Work, G: Face, u: number, y0: number, y1: number, wd: number, out: number, l: Look): void { const a = wd / 2, h = y1 - y0; w.use(l).block(G, u - a, u + a, y0, y1 - h * 0.14, out, 0); w.block(G, u - a - 0.07, u + a + 0.07, y0, y0 + h * 0.16, out + 0.07, 0, 0.03); w.block(G, u - a - 0.09, u + a + 0.09, y1 - h * 0.14, y1, out + 0.09, 0); }
/** A path along a wall that steps forward over what stands there: [middle, half width, how far out]. */
export function breaks(u0: number, u1: number, at: readonly (readonly [number, number, number])[], ends = 0): [number, number][] {
  const o: [number, number][] = ends ? [[u0, -ends]] : [], put = (u: number, d: number): void => { const l = o[o.length - 1]; if (!l || Math.abs(l[0] - u) + Math.abs(l[1] - d) > 0.01) o.push([u, d]); }; let last = u0;
  const s = [...at].sort((a, b) => a[0] - b[0]), m: [number, number, number][] = []; for (const [c, h, d] of s) { const a = Math.max(u0, c - h), b = Math.min(u1, c + h), q = m[m.length - 1]; if (q && a - q[1] < 0.35 && Math.abs(q[2] - d) < 0.02) q[1] = b; else m.push([a, b, d]); }
  for (const [a, b, d] of m) { if (a > last + 0.01 || (o.length <= (ends ? 1 : 0) && a > u0 + 0.01)) { put(last, 0); put(a, 0); } put(a, d); put(b, d); last = b; }
  if (last < u1 - 0.01) { put(last, 0); put(u1, 0); } if (ends) o.push([u1, -ends]); return o;
}
/** What is left of a stretch when some are taken out of it. */
export function between(a: number, b: number, out: readonly P2[]): P2[] { const o: P2[] = []; let x = a; for (const [p, q] of [...out].sort((m, n) => m[0] - n[0])) { if (p - x > 0.05) o.push([x, p]); x = Math.max(x, q); } if (b - x > 0.05) o.push([x, b]); return o; }
/** A porch as wide as a church's front: arches on piers, or an old beam on columns, under a roof that leans on the wall. `most` its greatest height. */
export function leaning(w: Work, F: Face, half: number, y0: number, most: number, kind: 'arches' | 'columns', st: Pick<Style, 'wall' | 'order' | 'trim' | 'roof' | 'cap'>): void {
  const d = clamp(half * 0.42, 2.4, 4.6), h = clamp(half * 0.62, 3.4, Math.min(6.4, most)), G = F.move(0, 0, d), n = Math.max(3, Math.round((half * 2) / (h * 0.68)) | 1), y1 = y0 + h, up = y1 + d * 0.42, nx = -F.uz, nz = F.ux; w.use(shade(st.trim, 0.92)).block(F, -half - 0.1, half + 0.1, 0, y0, d + 0.12, 0);
  if (kind === 'arches') arcade(w, G, -half, half, y0, y1, st.wall, { n, h: h * 0.8, room: d - 0.75, deep: 0.6, trim: st.trim });
  else { const dia = clamp(h * 0.12, 0.42, 0.8), eh = h * 0.17; for (let i = 0; i <= n; i++) column(w, F, mix(-half + dia, half - dia, i / n), d - dia * 0.75, y0, y1 - eh, dia, st.cap, st.order); beam(w, F, [[-half, 0], [-half, d], [half, d], [half, 0]], y1 - eh, eh, st.order, 1); w.use(st.trim).flat([F.at(-half, y1 - eh, 0), F.at(half, y1 - eh, 0), F.at(half, y1 - eh, d - 0.1), F.at(-half, y1 - eh, d - 0.1)]); }
  const e = half + 0.3, o = d + 0.35; w.use(st.roof).flat([F.at(-e, y1 + 0.05, o), F.at(e, y1 + 0.05, o), F.at(e, up, 0), F.at(-e, up, 0)], (q) => q[0] * nz - q[2] * nx + 1000); w.use(st.wall); for (const s of [-1, 1]) { const t = [F.at(s * half, y1, 0), F.at(s * half, y1, d), F.at(s * half, up, 0)]; w.flat(s > 0 ? [t[1], t[0], t[2]] : [t[0], t[1], t[2]]); }
}
/** The beam the order bears: architrave, frieze, cornice, along a path [u, o] on the wall. `rich` 0 plain, 1 with dentils, 2 with brackets. */
export function beam(w: Work, G: Face, path: readonly (readonly [number, number])[], y: number, h: number, l: Look, rich = 1, frieze?: Look): void {
  const ring = path.map(([u, o]): P2 => { const p = G.at(u, 0, o); return [p[0], p[2]]; }), Y = G.y + y, k = (q: readonly P2[]): P2[] => q.map(([a, b]): P2 => [a * h, b * h]); w.use(l);
  if (!w.fine) { w.course(ring, Y, k([[0, 0], [0.04, 0.6], [0.4, 0.8], [0.4, 1], [-0.4, 1]]), false); return; }
  w.course(ring, Y, k([[0, 0], [0.02, 0.0], [0.02, 0.12], [0.045, 0.13], [0.045, 0.27], [0.09, 0.31], [0.09, 0.35], [0.02, 0.36]]), false); w.use(frieze ?? l).course(ring, Y, k([[0.02, 0.36], [0.02, 0.62]]), false);
  w.use(l).course(ring, Y, k([[0.02, 0.62], [0.08, 0.65], [0.08, 0.76], [0.13, 0.79], [0.3, 0.8], [0.3, 0.885], [0.33, 0.895], [0.36, 0.93], [0.42, 0.98], [0.42, 1.0], [-0.42, 1.02]]), false);
  if (rich && w.fine > 1) for (let i = 0; i + 1 < path.length; i++) { const [u0, o0] = path[i], [u1, o1] = path[i + 1], len = u1 - u0; if (Math.abs(o1 - o0) > 0.01 || len < h * 0.3) continue;
    if (rich > 1) { const n = Math.max(1, Math.round(len / (h * 0.42))); for (let j = 0; j < n; j++) carveAt(w, G, u0 + ((j + 0.5) * len) / n, y + h * 0.8, o0 + 0.08 * h, h * 0.2, l); } else { const n = Math.max(2, Math.round(len / (h * 0.15))), a = (len / n) * 0.32; for (let j = 0; j < n; j++) { const c = u0 + ((j + 0.5) * len) / n; w.block(G, c - a, c + a, y + h * 0.665, y + h * 0.765, o0 + h * 0.155, o0 + h * 0.07); } } }
}
const carveAt = (w: Work, G: Face, u: number, y: number, o: number, s: number, l: Look): void => { w.use(l).block(G, u - s * 0.3, u + s * 0.3, y - s * 0.55, y, o + s * 0.95, o); };
/** A pediment on a beam: its foot from u0 to u1 at y, standing `o` out. */
export function pediment(w: Work, G0: Face, u0: number, u1: number, y: number, rise: number, o: number, kind: 'tri' | 'seg' | 'swan' | 'broken', l: Look, ground: Look, t = rise * 0.2, back = 0): void {
  const G = o ? G0.move(0, 0, o) : G0, m = (u0 + u1) / 2, a = (u1 - u0) / 2, N = w.fine > 1 ? 14 : 8; let line: P2[];
  if (kind === 'swan') { for (const s of [-1, 1]) { const q = Array.from({ length: N + 1 }, (_, i): P2 => { const e = i / N; return [m + s * a * (1 - e * 0.8), y + rise * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, e * 1.08))) * 0.92]; }); if (s > 0) q.reverse(); w.use(ground).wall(G, s < 0 ? [[m - a * 0.2, y], ...[...q].reverse()] : [[m + a, y], ...[...q].reverse(), [m + a * 0.2, y]], [], 0); w.use(l).sweep(G, q, [[t, -0.1 - back], [t, t * 1.5], [t * 0.5, t * 1.2], [t * 0.4, t * 0.6], [0, t * 0.3], [0, 0]]); const c = G.at(m + s * a * 0.2, y + rise * 0.92 - t * 0.4, t * 0.7); blob(w, c[0], c[1], c[2], t * 1.25, t * 1.25, t * 1.25, 8, 4); } return; }
  if (kind === 'tri' || kind === 'broken') line = [[u0, y], [m, y + rise], [u1, y]]; else { const R = (a * a + rise * rise) / (2 * rise), q = Math.asin(Math.min(1, a / R)); line = Array.from({ length: N + 1 }, (_, i): P2 => { const e = mix(-q, q, i / N); return [m + R * Math.sin(e), y + rise - R + R * Math.cos(e)]; }); }
  w.use(ground).wall(G, [...line].reverse(), [], 0); const sec: P2[] = w.fine ? [[t, -0.1 - back], [t, t * 1.75], [t * 0.86, t * 1.7], [t * 0.62, t * 1.3], [t * 0.36, t * 1.2], [t * 0.32, t * 0.4], [0, t * 0.25], [0, 0]] : [[t, -back], [t, t * 1.6], [0, t], [0, 0]];
  if (kind === 'broken') { w.use(l).sweep(G, [[u0, y], [mix(u0, m, 0.68), y + rise * 0.68]], sec); w.sweep(G, [[mix(u1, m, 0.68), y + rise * 0.68], [u1, y]], sec); for (const s of [-1, 1]) { const c = G.at(m + s * a * 0.32, y + rise * 0.68 + t * 0.4, 0); w.use(l).block(new Face(c[0], c[2], G.ux, G.uz, c[1]), -t * 0.1, t * 0.1, -t * 0.7, t * 0.6, t * 1.6, 0); } } else { w.use(l).sweep(G, line, sec); if (w.fine) for (const e of [0, 1]) { const i = e ? line.length - 2 : 0, p = line[i], q = line[i + 1], d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, n: P2 = [-(q[1] - p[1]) / d, (q[0] - p[0]) / d], c = e ? q : p, m = sec.map(([a, b]): P3 => G.at(c[0] + n[0] * a, c[1] + n[1] * a, b)); m.push(G.at(c[0], c[1], -0.1 - back)); w.cap(e ? m : m.reverse()); w.cap(e ? [...m].reverse() : [...m].reverse()); } }
}
/** A row of turned balusters between two rails. */
export function balustrade(w: Work, G: Face, u0: number, u1: number, y: number, h: number, l: Look, posts = true): void {
  const len = u1 - u0; if (len < 0.4) return; w.use(l); w.block(G, u0, u1, y, y + h * 0.14, 0.16, -0.16); w.block(G, u0, u1, y + h * 0.84, y + h, 0.2, -0.2); w.flat([G.at(u1, y + h * 0.84, -0.2), G.at(u0, y + h * 0.84, -0.2), G.at(u0, y + h, -0.2), G.at(u1, y + h, -0.2)]);
  if (posts) for (const u of [u0, u1]) { w.block(G, u - 0.22, u + 0.22, y, y + h * 1.04, 0.24, -0.24); w.flat([G.at(u + 0.22, y, -0.24), G.at(u - 0.22, y, -0.24), G.at(u - 0.22, y + h * 1.04, -0.24), G.at(u + 0.22, y + h * 1.04, -0.24)]); }
  if (!w.fine) { w.block(G, u0, u1, y, y + h, 0.08, -0.08); return; } const n = Math.max(1, Math.round(len / (h * (w.fine > 1 ? 0.26 : 0.5)))), r = h * 0.085; const b = w.stamp((q) => { q.use(l).lathe(0, 0, 0, w.fine > 1 ? [[r * 0.8, h * 0.14], [r * 0.6, h * 0.22], [r * 1.1, h * 0.38], [r * 0.5, h * 0.62], [r * 0.5, h * 0.74], [r * 0.9, h * 0.84]] : [[r, h * 0.14], [r * 0.6, h * 0.84]], w.fine > 1 ? 6 : 4, { flat: false }); }); for (let i = 0; i < n; i++) w.put(b, G, u0 + ((i + 0.5) * len) / n, y, 0);
}

// ---- a storey of a front ------------------------------------------------------------------------------------------------------------------------------
export type What = 'portal' | 'door' | 'window' | 'niche' | 'oval' | 'field' | 'azulejo' | 'arch' | 'swag' | 'none';
export interface Storey {
  /** half its width, foot, height */ hw: number; y: number; h: number; /** where pilasters stand on the right half; the left mirrors it */ cols: number[]; /** which of them come as twins */ twin?: boolean; /** full columns before the wall on the first so many */ full?: number; pw: number;
  /** share of its height for the pedestal and for the beam */ ped: number; ent: number; cap: Cap; /** the middle field, then outward */ what: What[]; win?: Win; /** walls run back at its ends */ deep: number; rich?: number; plain?: boolean; /** the whole middle steps forward */ risalit?: number; frieze?: Look; saints?: number; /** more openings in the same wall */ more?: (S: Side) => void; /** how far down the ground lies under its foot */ base?: number;
}
export function storey(w: Work, F: Face, st: Style, q: Storey): number {
  const { hw, y, h, pw, cap, deep } = q, top = y + h, eh = h * q.ent, pd = h * q.ped, z0 = y + pd, z1 = top - eh, S = new Side(w, F, st), out = pw * 0.17, all: [number, number, number][] = [], full = q.full ?? 0;
  const at = (q.cols.flatMap((c, i) => (q.twin && i < q.cols.length ? [[c, i], [c + pw * 1.55, i]] : [[c, i]])) as [number, number][]).filter(([c]) => c < hw - pw * 0.4);
  // what stands between them
  const edge = q.cols.map((c) => c), gaps: [number, number][] = edge.length ? [[-edge[0] + pw / 2, edge[0] - pw / 2], ...edge.map((c, i): [number, number] => [c + (q.twin ? pw * 2.05 : pw * 0.5), (edge[i + 1] ?? hw) - (i + 1 < edge.length ? pw * 0.5 : 0)])] : [[-hw, hw]];
  gaps.forEach(([a, b], i) => { const what = q.what[i] ?? 'none', g = b - a; if (g < 0.9 || what === 'none') return; for (const s of i ? [-1, 1] : [1]) fillField(S, what, (s * (a + b)) / 2, g, y, z0, z1, q, i, s); });
  q.more?.(S); S.done([[-hw, y], [hw, y], [hw, top], [-hw, top]]);
  if (deep > 0) { w.use(st.wall); for (const s of [-1, 1]) { const p = (o: number, v: number): P3 => F.at(s * hw, v, o); w.flat(s > 0 ? [p(0, y), p(-deep, y), p(-deep, top), p(0, top)] : [p(-deep, y), p(0, y), p(0, top), p(-deep, top)]); } }
  // the order
  for (const s of [-1, 1]) for (const [c, i] of at) { const u = s * c, col = i < full, o = col ? pw * 1.02 : out; if (col && q.base) w.use(st.order).block(F, u - pw * 0.78, u + pw * 0.78, y - q.base, y, pw * 1.8, 0); if (pd > 0.25) pedestal(w, F, u, y, z0, pw * 1.3, col ? pw * 1.62 : out + 0.1, st.order); if (col) column(w, F, u, pw * 0.92, z0, z1, pw, cap, st.order); else pilaster(w, F, u, z0, z1, pw, cap, st.order, out); all.push([u, pw * 0.62, col ? o + pw * 0.38 : out]); }
  if (pd > 0.25) for (const [a, b] of between(-hw, hw, S.doors)) { const e = deep > 0 ? Math.min(deep, 1) : 0, path: [number, number][] = [...(a === -hw && e ? [[a, -e]] : []), [a, 0], [b, 0], ...(b === hw && e ? [[b, -e]] : [])] as [number, number][]; w.use(st.order).course(path.map(([u, o]): P2 => { const p = F.at(u, 0, o); return [p[0], p[2]]; }), F.y + y, [[0.1, 0], [0.1, pd * 0.16], [0.05, pd * 0.2], [0.05, pd * 0.86], [0.1, pd * 0.9], [0.1, pd], [0, pd + 0.02]], false); }
  if (q.risalit) all.push([0, q.risalit, out * 0.6]);
  beam(w, F, breaks(-hw, hw, q.plain ? (at.length && full ? [[0, q.cols[0] + pw * 2.2, pw * 1.4]] : []) : all, deep > 0 ? Math.min(deep, 1.4) : 0), z1, eh, st.order, q.rich ?? (cap === 'corinthian' ? 2 : 1), q.frieze);
  return top;
}
function fillField(S: Side, what: What, u: number, g: number, y: number, z0: number, z1: number, q: Storey, i: number, s: number): void {
  const { w, G, st } = S, H = z1 - y, Z = z1 - z0, who = (i * 2 + (s > 0 ? 1 : 0) + (q.saints ?? 0)) % 3;
  if (what === 'portal') return portal(S, u, y, g, H, st);
  if (what === 'door') { const wd = clamp(g * 0.36, 0.9, Math.min(2.2, H * 0.18)), ht = Math.min(wd * 2.05, H * 0.5); S.window('rect', u, y + 0.02, wd, ht, { fill: 'door', hood: 'seg', key: false, deep: 0.4 }); const y1 = y + ht + wd * 1.0, room = z1 - y1; if (room > 1.2) { const oh = Math.min(room * 0.72, g * 0.62, 2.8); if (st.rich > 0.55) S.niche(u, y1 + (room - oh) * 0.5, oh * 0.5, oh, who); else S.window(q.win === 'rect' ? 'rect' : 'oval', u, y1 + (room - oh) * 0.45, oh * 0.72, oh, { sill: false }); } return; }
  if (what === 'window' || what === 'arch') { const k = q.win ?? 'arch', wd = clamp(g * (i ? 0.44 : 0.5), 0.8, Math.max(1, Z * 0.42)), ht = Math.min(k === 'thermal' ? wd * 0.5 : k === 'round' ? wd : wd * 1.85, Z * 0.68), hood = k === 'rect' || k === 'seg' ? (i % 2 ? 'tri' : st.rich > 0.6 ? 'seg' : 'tri') : k === 'arch' && st.rich > 0.35 ? (i ? 'flat' : 'seg') : 'none', lift = hood === 'none' ? 0.5 : 0.36; S.window(k, u, z0 + (Z - ht) * lift, wd, ht, { hood, sill: true, key: k === 'arch' && hood === 'none' }); if (!i && Z - ht > 1.6 && st.rich > 0.5 && hood !== 'none' && k !== 'round') balustrade(w, G.move(0, 0, 0.12), u - wd * 0.7, u + wd * 0.7, z0 + 0.02, Math.min(1, (Z - ht) * lift - 0.25), st.trim, false); return; }
  if (what === 'niche') { const wd = clamp(g * 0.46, 0.7, 1.45), ht = Math.min(wd * 2.35, Z * 0.52), yy = z0 + (Z - ht) * (Z > ht * 1.9 ? 0.3 : 0.4); S.niche(u, yy, ht / 2.35, ht, who, 'seg'); const over = z1 - yy - ht - ht * 0.42; if (over > 1) S.field(u, z1 - over * 0.86, Math.min(g * 0.62, over * 1.5), over * 0.62, st.rich > 0.6 ? 'swag' : 'frame'); return; }
  if (what === 'oval') { const ht = clamp(Math.min(g * 0.72, Z * 0.36), 0.7, 3), wd = ht * 0.72; S.window('oval', u, z0 + (Z - ht) * 0.55, wd, ht, { key: false }); if (st.rich > 0.5 && w.fine > 1) carve(w, 'cherub', st.trim, G, u, z0 + (Z - ht) * 0.55 + ht * 1.24, 0, wd * 1.1); return; }
  if (what === 'swag') S.field(u, z0 + Z * 0.3, g * 0.8, Z * 0.4, 'swag'); else if (what === 'azulejo') S.field(u, z0 + Z * 0.14, g * 0.74, Z * 0.66, 'azulejo'); else S.field(u, z0 + Z * 0.12, g * 0.7, Z * 0.74, 'frame');
}
/** The great door: between columns or pilasters under a pediment, and what is over it. */
export function portal(S: Side, u: number, y: number, g: number, H: number, st: Style, tiers = 1): void {
  const { w, G } = S, wd = clamp(Math.min(g * (g < H * 0.55 ? 0.52 : 0.44), H * 0.3), 1.1, 4.6), ht = Math.min(wd * 1.95, H * 0.56), arch = st.rich > 0.45, cw = wd * 0.15, room = g / 2 - wd / 2; S.window(arch ? 'arch' : 'rect', u, y, wd, ht, { fill: 'door', key: arch, deep: clamp(wd * 0.28, 0.4, 0.9) });
  if (!w.fine) return; const x = wd / 2 + Math.min(cw * 1.35, room * 0.45), top = y + ht + wd * 0.13, eh = wd * 0.26, two = room > cw * 4.4 && st.rich > 0.6, cols = two ? [x, x + cw * 1.75] : [x], end = cols[cols.length - 1] + cw * 0.95, po = cw * 1.45;
  if (room < cw * 1.6) { beam(w, G, [[u - wd * 0.72, 0], [u - wd * 0.72, 0.08], [u + wd * 0.72, 0.08], [u + wd * 0.72, 0]], top, eh, st.trim, 1); pediment(w, G, u - wd * 0.72, u + wd * 0.72, top + eh, wd * 0.26, 0.08, 'seg', st.trim, S.wall, wd * 0.055); return; }
  for (const s of [-1, 1]) for (const c of cols) { pedestal(w, G, u + s * c, y, y + ht * 0.2, cw * 1.35, cw * 1.6, st.trim); column(w, G, u + s * c, cw * 0.86, y + ht * 0.2, top, cw, st.cap === 'tuscan' ? 'tuscan' : 'corinthian', st.trim); }
  beam(w, G, breaks(u - end, u + end, [[u - (cols[0] + end - cw * 0.95) / 2, (end - cols[0]) / 2 + cw * 0.5, po], [u + (cols[0] + end - cw * 0.95) / 2, (end - cols[0]) / 2 + cw * 0.5, po]]), top, eh, st.trim, 1); const y1 = top + eh, left = y + H - y1;
  if (tiers > 1 && left > wd * 1.1) { // a second tier over the first: a saint between smaller columns
    const h2 = Math.min(left * 0.72, wd * 1.5), c2 = cw * 0.72, e2 = wd * 0.52; S.niche(u, y1 + h2 * 0.12, Math.min(wd * 0.44, h2 * 0.34), Math.min(wd * 0.44, h2 * 0.34) * 2.2, 0); for (const s of [-1, 1]) { column(w, G, u + s * e2, c2 * 0.8, y1 + 0.04, y1 + h2 * 0.86, c2, 'corinthian', st.trim); carve(w, 'vase', st.trim, G, u + s * cols[cols.length - 1], y1, cw * 0.8, wd * 0.34); volute(w, G, u + s * (e2 + c2 * 0.7), y1, Math.max(0.3, end - e2 - c2), h2 * 0.62, s, 0.12, 0); } beam(w, G, [[u - e2 - c2, 0], [u - e2 - c2, c2 * 1.3], [u + e2 + c2, c2 * 1.3], [u + e2 + c2, 0]], y1 + h2 * 0.86, h2 * 0.14, st.trim, 0); pediment(w, G, u - e2 - c2, u + e2 + c2, y1 + h2, wd * 0.24, c2 * 1.2, 'broken', st.trim, S.wall, wd * 0.05); return; }
  const rise = Math.min(wd * 0.36, left * 0.6); if (rise < 0.25) return; pediment(w, G, u - end, u + end, y1, rise, po * 0.75, st.rich > 0.75 ? 'broken' : st.rich > 0.45 ? 'seg' : 'tri', st.trim, S.wall, wd * 0.06);
  if (st.rich > 0.45 && w.fine > 1) { const k = Math.min(wd * 0.5, left * 0.75); carve(w, 'cartouche', st.saint, G, u, y1 + k * 0.52, po * 0.8, k); if (st.rich > 0.75) for (const s of [-1, 1]) carve(w, 'angel', st.saint, G, u + s * end * 0.72, y1 + rise * 0.36, po * 0.6, wd * 0.42, 0, -s * 0.1); }
}

// ---- what a front ends in -----------------------------------------------------------------------------------------------------------------------------
export type Gable = 'scroll' | 'bell' | 'mission' | 'round' | 'steps' | 'straight';
/** The skyline of a gable as a line from its left foot over to its right, for a half width of one and a height of one. */
const GABLES: Record<Gable, P2[]> = {
  straight: [[1, 0], [0, 1]], round: [[1, 0], [1, 0.16], [0.93, 0.3], [0.78, 0.42], [0.62, 0.48], [0.62, 0.62], [0.55, 0.78], [0.38, 0.92], [0.18, 0.985], [0, 1]],
  scroll: [[1, 0], [1, 0.07], [0.97, 0.15], [0.9, 0.19], [0.83, 0.16], [0.76, 0.17], [0.66, 0.24], [0.58, 0.36], [0.55, 0.5], [0.57, 0.58], [0.52, 0.64], [0.46, 0.64], [0.46, 0.78], [0.38, 0.89], [0.24, 0.965], [0, 1]],
  bell: [[1, 0], [1, 0.1], [0.94, 0.13], [0.8, 0.17], [0.68, 0.27], [0.6, 0.42], [0.56, 0.56], [0.5, 0.68], [0.38, 0.77], [0.28, 0.82], [0.26, 0.9], [0.16, 0.97], [0, 1]],
  mission: [[1, 0], [1, 0.12], [0.86, 0.12], [0.84, 0.22], [0.77, 0.32], [0.65, 0.38], [0.6, 0.38], [0.6, 0.54], [0.5, 0.54], [0.48, 0.66], [0.4, 0.78], [0.27, 0.86], [0.14, 0.9], [0.14, 1], [0, 1]], steps: [[1, 0], [1, 0.2], [0.75, 0.2], [0.75, 0.42], [0.52, 0.42], [0.52, 0.64], [0.3, 0.64], [0.3, 0.84], [0.14, 0.84], [0.14, 1], [0, 1]],
};
export function gable(w: Work, F: Face, st: Style, hw: number, y: number, h: number, kind: Gable, back = 0.8, hole: 'window' | 'niche' | 'oval' | 'bells' | 'none' = 'oval', top: 'cross' | 'none' = 'cross'): void {
  const right = GABLES[kind].map(([a, b]): P2 => [a * hw, y + b * h]), line: P2[] = [...right.map(([a, b]): P2 => [-a, b]), ...right.slice(0, -1).reverse()], S = new Side(w, F, st);
  const widest = (v: number): number => { let a = 0; for (let i = 0; i + 1 < right.length; i++) { const [p, q] = [right[i], right[i + 1]]; if (v >= p[1] - 1e-6 && v <= q[1] + 1e-6) a = Math.max(a, Math.min(p[0], q[0])); } return a; };
  if (hole === 'bells') { const n = hw > 4.5 ? 3 : hw > 2.6 ? 2 : 1, wd = Math.min((widest(y + h * 0.42) * 2) / (n + 0.9), h * 0.24), ht = wd * 1.8; for (let i = 0; i < n; i++) through(w, F, S, (i - (n - 1) / 2) * wd * 1.45, y + h * 0.1, wd, ht, back, st); if (n > 1) { const w2 = wd * 0.86; if (widest(y + h * 0.1 + ht + w2 * 2.1) > w2 * 0.8) through(w, F, S, 0, y + h * 0.1 + ht + wd * 0.42, w2, w2 * 1.6, back, st); } }
  else if (hole !== 'none') { const v = y + h * (kind === 'straight' ? 0.18 : 0.24), wd = Math.min(widest(v + h * 0.34) * 0.8, h * 0.3), ht = wd * (hole === 'oval' ? 1.3 : 2); if (wd > 0.5) { if (hole === 'niche') S.niche(0, v, wd * 0.9, Math.min(ht, h * 0.5), 1, 'none'); else S.window(hole === 'oval' ? (kind === 'straight' ? 'round' : 'oval') : 'arch', 0, v, wd, Math.min(ht, h * 0.46), { sill: hole === 'window' }); } }
  S.done([...line].reverse()); w.use(st.wall).reveal(F, [...line].reverse(), 0, -back, 0, false); const B = new Face(F.at(0, 0, -back)[0], F.at(0, 0, -back)[2], -F.ux, -F.uz, F.y); if (hole === 'bells') w.wall(B, [...line].reverse().map(([a, b]): P2 => [-a, b]).reverse(), S.holes.map((q) => q.map(([a, b]): P2 => [-a, b]))); else w.wall(B, [...line].reverse());
  const t = clamp(h * 0.055, 0.16, 0.5); w.use(st.trim).sweep(F, line, w.fine ? [[0, -back], [0, -back - 0.12], [t, -back - 0.12], [t, t * 1.1], [t * 0.7, t], [t * 0.5, t * 0.45], [0, t * 0.3], [0, 0]] : [[t, -back], [t, t], [0, t], [0, 0]]);
  if (st.rich > 0.2 && w.fine) for (const s of [-1, 1]) if (kind !== 'straight') carve(w, st.rich > 0.6 ? 'vase' : 'ball', st.trim, F, s * (hw - t * 0.6), y + (GABLES[kind][1][1]) * h + t, -back * 0.5, clamp(h * 0.17, 0.7, 2.2)); else carve(w, 'ball', st.trim, F, s * hw * 0.97, y + t, -back * 0.5, clamp(h * 0.12, 0.6, 1.4));
  if (top === 'cross') { carve(w, 'ball', st.trim, F, 0, y + h + t, -back * 0.5, clamp(h * 0.1, 0.4, 1)); carve(w, 'latin', shade(st.gilt, 0.7), F, 0, y + h + t + clamp(h * 0.1, 0.4, 1) * 0.95, -back * 0.5, clamp(h * 0.24, 0.9, 2.6)); }
}
/** An arch right through a wall, a bell in it. */
export function through(w: Work, F: Face, S: Side, u: number, y: number, wd: number, ht: number, back: number, st: Style): void { const l = holeLine('arch', u, y, wd, ht, w.fine > 1 ? 12 : 6); S.holes.push(l); w.use(st.wall).reveal(F, l, 0, -back, 0, true); if (w.fine) { w.use(st.trim).sweep(F, l, [[wd * 0.12, 0], [wd * 0.12, 0.07], [0, 0.07], [0, 0]], true); w.block(F, u - wd * 0.72, u + wd * 0.72, y - 0.18, y, 0.16, -back - 0.12); bell(w, F, u, y + ht * 0.84, -back * 0.5, wd * 0.62); } }

// ---- towers -------------------------------------------------------------------------------------------------------------------------------------------
export interface Stage { y0: number; y1: number; /** half its width */ r: number; win: Win; fill: 'glass' | 'louvre' | 'bell' | 'none'; order: boolean; cap?: Cap; lights?: number; clock?: boolean; /** which sides have windows: front, right, back, left */ sides?: readonly boolean[]; niche?: boolean; door?: boolean; wide?: number; ent?: number; octo?: boolean }
export function tower(w: Work, x: number, z: number, face: number, stages: readonly Stage[], st: Style): void {
  for (const q of stages) {
    const { r, y0, y1 } = q, h = y1 - y0, eh = Math.min(h * (q.ent ?? (q.order ? 0.17 : 0.1)), 2.4), n = q.octo ? 8 : 4, R = ngon(x, z, r, n, face), side = q.octo ? 2 * r * Math.tan(Math.PI / 8) : 2 * r, pw = clamp(side * (q.octo ? 0.16 : 0.15), 0.3, 1.7), po = pw * 0.17;
    const ring: P2[] = [];
    for (let i = 0; i < n; i++) { const a = R[i], b = R[(i + 1) % n], F = Face.of(a, b, 0), S = new Side(w, F, st), m = side / 2, on = q.octo ? true : (q.sides?.[i] ?? true), lights = q.lights ?? 1, room = side - (q.order ? pw * 2.6 : side * 0.24), wd = Math.min((room / lights) * (q.wide ?? (lights > 1 ? 0.62 : 0.52)), (h - eh) * 0.42, q.fill === 'glass' ? 2.4 : 9), ht = Math.min((h - eh) * 0.66, wd * (q.win === 'oval' ? 1.35 : q.win === 'round' ? 1 : q.fill === 'glass' ? 2 : 2.2)), up = (h - eh - ht) * (q.fill === 'glass' ? 0.5 : 0.42);
      if (q.door && i === 0) portal(S, m, y0, room, h - eh, st); else if (q.niche && on && i !== 2) { const nh = Math.min(ht, 3.4, wd * 2.3); S.niche(m, y0 + (h - eh - nh) * 0.45, nh / 2.3, nh, i, 'seg'); } else if (q.fill !== 'none' && on && wd > 0.35) for (let k = 0; k < lights; k++) { const u = m + (k - (lights - 1) / 2) * (room / lights); S.window(q.win, u, y0 + up, wd, ht, { fill: q.fill, sill: true, key: st.rich > 0.3, frame: clamp(wd * 0.16, 0.1, 0.4) }); }
      if (q.clock && w.fine) { const c = Math.min(side * 0.2, 1.7, h * 0.13), v = y1 - eh - c * 1.12; if (v - c > y0 + up + ht || q.fill === 'none') clock(w, F, m, v, c, st); }
      S.done([[0, y0], [side, y0], [side, y1], [0, y1]]);
      if (q.order) { for (const u of [pw * 0.5, side - pw * 0.5]) pilaster(w, F, u, y0 + h * 0.05, y1 - eh, pw, q.cap ?? st.cap, st.order, po); w.use(st.order); w.block(F, -po, side + po, y0, y0 + h * 0.05, po * 1.5, 0); }
      const e = q.order ? po : 0, P = (u: number, o: number): P2 => { const p = F.at(u, 0, o); return [p[0], p[2]]; }; if (q.order && w.fine && !q.octo) ring.push(P(-e, e), P(pw * 1.12, e), P(pw * 1.12, 0), P(side - pw * 1.12, 0), P(side - pw * 1.12, e)); else ring.push(P(q.octo ? 0 : -e, e)); }
    w.use(st.order); const k = (l: readonly P2[]): P2[] => l.map(([a, b]): P2 => [a * eh, b * eh]); w.course(ring, y1 - eh, k(w.fine ? (q.order ? [[0, 0], [0.03, 0], [0.03, 0.3], [0.08, 0.34], [0.08, 0.38], [0.02, 0.4], [0.02, 0.62], [0.1, 0.68], [0.1, 0.78], [0.32, 0.82], [0.32, 0.9], [0.42, 0.98], [0.42, 1], [-0.6, 1.02]] : [[0, 0], [0.12, 0.2], [0.12, 0.45], [0.5, 0.75], [0.55, 1], [-1, 1.02]]) : [[0, 0], [0.4, 0.8], [0.4, 1], [-1, 1]])); w.lid([ngon(x, z, r, n, face)], y1);
  }
}
/** A round pane or a blind one laid on a wall, with a frame: for a pediment. */
export function disc(w: Work, F: Face, u: number, y: number, r: number, l: Look, st: Style): void { const c = holeLine('round', u, y - r, 2 * r, 2 * r, w.fine > 1 ? 15 : 8); w.use(l).wall(F, [...c].reverse(), [], 0.02); w.use(st.trim).sweep(F, c, [[r * 0.2, 0], [r * 0.2, 0.1], [0, 0.1], [0, 0.01]], true); }
export function clock(w: Work, F: Face, u: number, y: number, r: number, st: Style): void {
  const n = w.fine > 1 ? 24 : 12, c = holeLine('round', u, y - r, 2 * r, 2 * r, n * 0.63); w.use(look(11, '#e6e1d2', 5.1)).wall(F, [...c].reverse(), [], 0.05); w.use(st.trim).sweep(F, c, [[r * 0.16, 0], [r * 0.16, 0.12], [0, 0.12], [0, 0.03]], true); w.use(look(METAL, '#26282a')); if (w.fine > 1) for (let i = 0; i < 12; i++) { const a = (TAU * i) / 12, s = Math.sin(a), k = Math.cos(a), p = F.at(u, y, 0), G = new Face(p[0], p[2], F.ux, F.uz, 0); void G; w.flat([F.at(u + s * r * 0.74 - k * 0.03, y + k * r * 0.74 + s * 0.03, 0.07), F.at(u + s * r * 0.74 + k * 0.03, y + k * r * 0.74 - s * 0.03, 0.07), F.at(u + s * r * 0.92 + k * 0.03, y + k * r * 0.92 - s * 0.03, 0.07), F.at(u + s * r * 0.92 - k * 0.03, y + k * r * 0.92 + s * 0.03, 0.07)]); }
  for (const [a, l] of [[0.9, 0.52], [5.2, 0.78]]) w.tube([F.at(u, y, 0.09), F.at(u + Math.sin(a) * r * l, y + Math.cos(a) * r * l, 0.09)], r * 0.035, 4);
}

/** The four sides of a square of half width r, the first of them looking along `face`, then to the right as one goes round; u is 0 in the middle of each. */
export const box = (x: number, z: number, face: number, r: number): Face[] => [0, 1, 2, 3].map((k) => looking(x, z, face - (k * Math.PI) / 2, r));

export type Top = 'onion' | 'double' | 'hood' | 'pear' | 'dome' | 'spire' | 'needle' | 'steeple' | 'pyramid' | 'cone' | 'flat' | 'chapitel';
/** What a tower wears. `r` half its width, `H` the height asked for from y to the ball; many have a height of their own. Gives back its tip. */
export function top(w: Work, x: number, z: number, y: number, r: number, face: number, kind: Top, st: Style, H = 0): number {
  const S = (line: readonly P2[], n: number, k = r, tall = r): void => turned(w, x, z, y, line.map(([a, b]): P2 => [a * k, b * tall]), n, face), rod = clamp(r * 0.75, 1, 3.4), F = looking(x, z, face, 0, 0);
  const corners = (what: 'ball' | 'urn' | 'vase' | 'obelisk', size: number, d = 0.86): void => { if (w.fine) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) carve(w, what, st.order, F, a * r * d, y, b * r * d, size); };
  // a lantern of eight posts with a little cap
  const lantern = (yy: number, a: number, h: number, bulb: 'onion' | 'cap'): number => { w.use(st.order); if (w.fine) { for (let i = 0; i < 8; i++) { const t = face + ((i + 0.5) * TAU) / 8; w.lathe(x + a * 0.86 * Math.cos(t), yy, z + a * 0.86 * Math.sin(t), [[a * 0.16, 0], [a * 0.12, h * 0.1], [a * 0.12, h * 0.85], [a * 0.18, h]], 5, { flat: false }); } w.use(DARKNESS); turned(w, x, z, yy, [[a * 0.55, 0], [a * 0.55, h]], 8, face); } else turned(w, x, z, yy, [[a, 0], [a, h]], 8, face); w.use(st.helm); const l: P2[] = bulb === 'onion' ? [[0.5, 0], [1.18, 0], [1.18, 0.08], [0.82, 0.2], [0.72, 0.34], [0.95, 0.56], [1.08, 0.82], [1.0, 1.1], [0.72, 1.4], [0.42, 1.65], [0.2, 1.95], [0.08, 2.4], [0, 2.5]] : [[0.5, 0], [1.2, 0], [1.2, 0.1], [1.0, 0.25], [0.9, 0.55], [0.66, 0.85], [0.3, 1.05], [0.1, 1.4], [0, 1.5]]; turned(w, x, z, yy + h, l.map(([p, q]): P2 => [p * a, q * a]), 8, face); return yy + h + l[l.length - 1][1] * a; };
  switch (kind) {
    case 'onion': case 'double': { // a skirt that sweeps from the square to eight sides, the bulb, a neck
      const k = H ? clamp(H / (r * (kind === 'double' ? 4.9 : 3.5)), 0.75, 1.5) : 1; w.use(st.helm); S([[1.1, 0], [1.1, 0.05], [0.96, 0.12], [0.84, 0.26], [0.76, 0.44]], 4, r, r * k); S([[0.78, 0.3], [0.76, 0.44], [0.8, 0.56], [0.92, 0.72], [1.0, 0.92], [0.98, 1.12], [0.84, 1.36], [0.62, 1.58], [0.42, 1.74], [0.31, 1.88], [0.28, 2.0]], 8, r, r * k); corners('ball', r * 0.42, 0.93); let t = y + 2 * r * k;
      if (kind === 'double') t = lantern(t, r * 0.3, r * 0.95 * k, 'onion'); else { w.use(st.helm); turned(w, x, z, t, [[r * 0.28, 0], [r * 0.34, 0.03 * r], [r * 0.34, 0.1 * r], [r * 0.16, r * 0.3], [r * 0.05, r * 0.75], [0, r * 0.8]], 8, face); t += r * 0.75; } return finial(w, x, t - 0.05, z, rod, st.finial, st.gilt, face + Math.PI / 2 * 0); }
    case 'hood': { w.use(st.helm); const k = H ? clamp(H / (r * 3), 1.1, 1.6) : 1.25; S([[1.13, 0], [1.13, 0.05], [1.0, 0.1], [0.94, 0.2], [0.95, 0.38], [0.9, 0.6], [0.76, 0.84], [0.55, 1.0], [0.38, 1.08], [0.34, 1.14]], 4, r, r * k); corners('ball', r * 0.42, 0.95); return finial(w, x, lantern(y + 1.12 * r * k, r * 0.36, r * 0.72, 'onion') - 0.05, z, rod, st.finial, st.gilt, face); }
    case 'pear': return dome(w, x, z, y, { r: r * 0.92, curve: 'pear', h: H || r * 2.6, sides: 8, cover: { look: st.helm, kind: 'ribs' }, finial: st.finial, tip: rod, gilt: st.gilt, face });
    case 'dome': { corners(st.rich > 0.5 ? 'vase' : 'ball', clamp(r * 0.5, 0.8, 1.9), 0.88); const h = r * 0.5; return dome(w, x, z, y, { r: r * 0.8, sides: 8, drum: { h, wall: st.wall, trim: st.order, sides: 8, windows: 8, style: 'plain', wide: 0.5, fill: r > 2.4 ? 'glass' : 'blind' }, h: r * 0.9, cover: { look: st.helm, kind: st.helmKind === 'seams' ? 'ribs' : st.helmKind, n: 8, rib: st.rib ?? st.order }, lantern: { r: r * 0.17, h: r * 0.5, wall: st.wall, trim: st.order }, finial: st.finial, tip: rod * 0.8, gilt: st.gilt, face, eave: 0.12 }); }
    case 'spire': { const h = Math.max(H || r * 4.4, r * 3.4), k = r * 0.88; w.use(st.helm); const b = r * 1.0; broaches(w, x, z, y, r * 1.06, k, b, st.helm, face); w.use(st.helm); turned(w, x, z, y, [[r * 1.06 * 0.98, 0], [k, b], [0.04, h]], 8, face); return finial(w, x, y + h - 0.1, z, rod, st.finial, st.gilt, face); }
    case 'needle': { // the North: a bell-shaped foot, an open lantern or two, a thin spike
      const h = Math.max(H || r * 5, r * 4); w.use(st.helm); S([[1.1, 0], [1.08, 0.05], [0.9, 0.22], [0.78, 0.5], [0.7, 0.85], [0.52, 1.1]], 4); let t = y + 1.05 * r; w.use(st.helm); turned(w, x, z, t, [[r * 0.6, 0], [r * 0.5, r * 0.1]], 8, face); t += r * 0.08; const post = (a: number, ht: number): void => { w.use(st.order); for (let i = 0; i < 8; i++) { const e = face + ((i + 0.5) * TAU) / 8; w.lathe(x + a * 0.9 * Math.cos(e), t, z + a * 0.9 * Math.sin(e), [[a * 0.13, 0], [a * 0.13, ht]], 4); } w.use(DARKNESS); turned(w, x, z, t, [[a * 0.5, 0], [a * 0.5, ht]], 8, face); t += ht; w.use(st.helm); turned(w, x, z, t, [[a * 1.15, -0.02], [a * 1.15, a * 0.1], [a * 0.8, a * 0.42], [a * 0.62, a * 0.8]], 8, face); t += a * 0.78; }; post(r * 0.5, r * 0.95); post(r * 0.31, r * 0.62); const rest = Math.max(r * 1.2, y + h - t); turned(w, x, z, t, [[r * 0.2, 0], [r * 0.13, rest * 0.2], [0.03, rest]], 8, face); return finial(w, x, t + rest - 0.05, z, rod, st.finial, st.gilt, face); }
    case 'steeple': { // Wren and Gibbs: a stage with columns, a smaller one with eight sides, an obelisk
      corners('urn', clamp(r * 0.62, 1, 2.6), 0.84); const h = Math.max(H || r * 5, r * 3.4), a = r * 0.76, h1 = h * 0.24, h2 = h * 0.2; let t = y; w.use(st.order); turned(w, x, z, t, [[r * 0.9, 0], [r * 0.9, h * 0.02], [a, h * 0.03]], 8, face); t += h * 0.025;
      tower(w, x, z, face, [{ y0: t, y1: t + h1, r: a, win: 'arch', fill: 'louvre', order: false, octo: true, ent: 0.16 }], { ...st, rich: 0.2 }); if (w.fine) for (let i = 0; i < 8; i++) { const e = face + ((i + 0.5) * TAU) / 8, G = looking(x, z, e, a / Math.cos(Math.PI / 8)); column(w, G, 0, 0.0, t, t + h1 * 0.84, a * 0.17, 'tuscan', st.order); } t += h1; const c = a * 0.72; tower(w, x, z, face, [{ y0: t, y1: t + h2, r: c, win: h2 > c * 1.7 ? 'arch' : 'oval', fill: 'louvre', order: false, octo: true, ent: 0.16 }], { ...st, rich: 0.2 }); t += h2; const e = y + h - t; w.use(st.helm); turned(w, x, z, t, [[c * 0.86, 0], [c * 0.86, e * 0.02], [c * 0.7, e * 0.06], [c * 0.62, e * 0.1], [0.05, e]], 8, face); return finial(w, x, y + h - 0.1, z, rod, st.finial === 'cross' && st.rich > 0.5 ? 'cross' : 'ball', st.gilt, face); }
    case 'chapitel': { const h = H || r * 2.6; corners('ball', r * 0.55, 0.9); w.use(st.helm); S([[1.08, 0], [1.08, 0.06], [0.8, 0.22], [0.55, 0.5]], 4); const t = lantern(y + r * 0.46, r * 0.42, r * 0.5, 'cap') - r * 0.42 * 1.5; w.use(st.helm); turned(w, x, z, t, [[r * 0.5, 0], [r * 0.34, r * 0.2], [0.05, Math.max(r, h - r * 0.96)]], 8, face); return finial(w, x, t + Math.max(r, h - r * 0.96) - 0.1, z, rod, st.finial, st.gilt, face); }
    case 'pyramid': { const h = H && H < r * 2.4 ? H : r * 0.62, q = ngon(x, z, r * 1.12, 4, face); w.use(st.roof).taper(q, y, [x, z], y + h, true); w.use(st.order).lid([q], y - 0.02, false); return finial(w, x, y + h - 0.1, z, rod * 0.8, st.finial, st.gilt, face); }
    case 'cone': { corners('obelisk', r * 0.9, 0.88); w.use(st.helm); const h = Math.max(H, r * 2.2); turned(w, x, z, y, [[r * 0.8, 0], [r * 0.8, r * 0.5], [0.06, h]], 8, face); return finial(w, x, y + h - 0.1, z, rod, st.finial, st.gilt, face); }
    default: { w.use(st.order); const F4 = box(x, z, face, r - 0.25); for (const G of F4) balustrade(w, G, -(r - 0.25), r - 0.25, y, clamp(r * 0.35, 0.8, 1.3), st.order); corners('ball', clamp(r * 0.5, 0.8, 1.6), 0.9); return y + 1.3; }
  }
}
export { plate };
