// THE MASON'S WORDS of pointed and round-arched building: arches, windows with their tracery cut through real stone, roses, portals that step back order by order, buttresses in stages,
// flyers, pinnacles with crockets, pierced parapets, belfries, spires. Everything is told in metres on a wall's own Face and made of a Mason's three stuffs. What repeats is made once.
import { clamp, Face, hex, look, mix, PANE, shade, TAU, WOOD, CARVED, METAL, type Look, type P2, type P3, type Stamp, type Work } from './work';

export type Arch = 'point' | 'lancet' | 'drop' | 'round' | 'segment' | 'flat' | 'ogee' | 'tudor';
export type Tracery = 'none' | 'lancet' | 'geometric' | 'flowing' | 'panel' | 'bars' | 'louvre';
/** The arch alone from its left foot over to its right one. The feet stand at `spring`; `n` steps on each side. */
export function arch(kind: Arch, u0: number, u1: number, spring: number, n = 7): P2[] {
  const W = u1 - u0, m = (u0 + u1) / 2, o: P2[] = [];
  if (kind === 'flat') return [[u0, spring], [u1, spring]];
  if (kind === 'round') { for (let i = 0; i <= 2 * n; i++) { const a = Math.PI * (1 - i / (2 * n)); o.push([m + (Math.cos(a) * W) / 2, spring + (Math.sin(a) * W) / 2]); } return o; }
  if (kind === 'segment') { const h = W * 0.2, R = (W * W) / 8 / h + h / 2, a0 = Math.asin(W / 2 / R); for (let i = 0; i <= n; i++) { const a = mix(-a0, a0, i / n); o.push([m + Math.sin(a) * R, spring + h - R + Math.cos(a) * R]); } return o; }
  if (kind === 'ogee' || kind === 'tudor') { const h = kind === 'ogee' ? W * 0.85 : W * 0.34, l: P2[] = []; for (let i = 0; i <= n; i++) { const t = i / n; l.push(kind === 'ogee' ? [W / 2 * (1 - t) ** 1.15 * (1 + 0.55 * Math.sin(Math.PI * t) * (1 - t)), h * (t < 0.55 ? 0.62 * Math.sin((t / 0.55) * Math.PI / 2) : mix(0.62, 1, ((t - 0.55) / 0.45) ** 1.6))] : [W / 2 * Math.cos((t * Math.PI) / 2) ** 0.8 * (1 - t * 0) , h * Math.sin((t * Math.PI) / 2) ** 0.7]); } return [...l.map((p): P2 => [m - Math.min(p[0], W / 2), spring + p[1]]), ...l.slice(0, -1).reverse().map((p): P2 => [m + Math.min(p[0], W / 2), spring + p[1]])]; }
  const R = W * ratio(kind), h = Math.sqrt(R * R - (R - W / 2) ** 2), a1 = Math.atan2(h, W / 2 - R); // the left arc's middle is R to the right of its foot
  for (let i = 0; i <= n; i++) { const a = mix(Math.PI, a1 > Math.PI / 2 ? a1 : Math.PI - Math.asin(h / R), i / n); o.push([u0 + R + Math.cos(a) * R, spring + Math.sin(a) * R]); }
  return [...o, ...o.slice(0, -1).reverse().map((p): P2 => [2 * m - p[0], p[1]])];
}
/** the arch's circle against its width */
export const ratio = (kind: Arch): number => (kind === 'lancet' ? 1.35 : kind === 'drop' ? 0.78 : 1);
/** how high an arch rises over its feet, for a width of 1 */
export const rises = (kind: Arch): number => { if (kind === 'flat') return 0; if (kind === 'round') return 0.5; if (kind === 'segment') return 0.2; if (kind === 'ogee') return 0.85; if (kind === 'tudor') return 0.34; const R = ratio(kind); return Math.sqrt(R * R - (R - 0.5) ** 2); };
/** A whole opening: sill at y0, tip at y1; closed, clockwise from its left foot (the hole on the right hand, as `reveal` and `sweep` want it). */
export function hole(kind: Arch, u0: number, u1: number, y0: number, y1: number, n = 7): P2[] { const s = Math.max(y0 + 0.05, y1 - rises(kind) * (u1 - u0)); return [[u0, y0], ...arch(kind, u0, u1, s, n), [u1, y0]]; }
/** A closed line drawn in (or out) by so much; the hole on its right hand. */
export function inset(line: readonly P2[], d: number): P2[] { const n = line.length; return line.map((p, i) => { const a = line[(i + n - 1) % n], b = line[(i + 1) % n], l0 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, l1 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1, x0 = (p[0] - a[0]) / l0, y0 = (p[1] - a[1]) / l0, x1 = (b[0] - p[0]) / l1, y1 = (b[1] - p[1]) / l1, k = d / Math.max(0.35, 1 + x0 * x1 + y0 * y1); return [p[0] + (y0 + y1) * k, p[1] - (x0 + x1) * k]; }); }
export const circle = (x: number, y: number, r: number, n = 16, a0 = Math.PI): P2[] => Array.from({ length: n }, (_, i): P2 => [x + Math.cos(a0 - (TAU * i) / n) * r, y + Math.sin(a0 - (TAU * i) / n) * r]);
/** A leaf of so many lobes within a circle: trefoil, quatrefoil. */
export function foil(x: number, y: number, r: number, lobes: number, per = 5, turn = Math.PI / 2): P2[] { const q = r / (1 + 1 / Math.sin(Math.PI / lobes)) * (1 / Math.sin(Math.PI / lobes)), e = (r - q) * 1.12, o: P2[] = []; for (let i = 0; i < lobes; i++) { const c = turn - (TAU * i) / lobes, open = Math.PI / 2 + Math.PI / lobes * 0.55; for (let k = 0; k < per; k++) { const a = c + open - (2 * open * k) / (per - 1); o.push([x + Math.cos(c) * q + Math.cos(a) * e, y + Math.sin(c) * q + Math.sin(a) * e]); } } return o; }

/** A slab: a closed outline on a face (counterclockwise as seen), from `back` to `out`, both sides and its rim. */
export function slab(w: Work, F: Face, line: readonly P2[], out: number, back: number, both = true): void {
  const q = line.map((p) => F.at(p[0], p[1], out)); w.cap(q); const r = line.map((p) => F.at(p[0], p[1], back)); if (both) w.cap([...r].reverse());
  for (let i = 0; i < line.length; i++) { const j = (i + 1) % line.length; w.flat([q[i], r[i], r[j], q[j]]); }
}

export interface Win { /** arch */ kind?: Arch; lights?: number; tracery?: Tracery; /** how deep the glass lies */ deep?: number; hood?: boolean; sill?: boolean; /** a stepped jamb with shafts */ shafts?: boolean; frame?: number }
export class Mason {
  readonly w: Work; readonly wall: Look; readonly trim: Look; readonly glass: Look; readonly dark: Look; private readonly kept = new Map<string, Stamp>();
  constructor(w: Work, wall: Look, trim: Look, glass: Look = look(PANE, '#39424a', 0)) { this.w = w; this.wall = wall; this.trim = trim; this.glass = glass; this.dark = look(PANE, '#17181a', 5.1); }
  /** Made once under this name, then set down. */
  one(name: string, make: (w: Work) => void): Stamp { let s = this.kept.get(name); if (!s) this.kept.set(name, (s = this.w.stamp(make))); return s; }

  /** A window's stone and glass set in a wall at u, sill y0, tip y1; gives the hole to cut in the wall. */
  window(F: Face, u: number, y0: number, y1: number, W: number, o: Win = {}): P2[] {
    const kind = o.kind ?? 'point', H = y1 - y0, f = this.w.fine, key = `w${kind}${W.toFixed(2)}|${H.toFixed(2)}|${JSON.stringify(o)}`, n = f === 2 ? (W > 2.4 ? 9 : 6) : f ? 4 : 2;
    this.w.put(this.one(key, (w) => { this.pane(w, W, H, kind, n, o); }), F, u, y0, 0);
    return hole(kind, u - W / 2, u + W / 2, y0, y1, n);
  }
  private pane(w: Work, W: number, H: number, kind: Arch, n: number, o: Win): void {
    const F = new Face(0, 0, 1, 0), f = w.fine, deep = o.deep ?? clamp(W * 0.22, 0.28, 0.85), line = hole(kind, -W / 2, W / 2, 0, H, n), sp = Math.min(deep * 0.55, W * 0.13), lights = o.lights ?? 1, tr = o.tracery ?? 'lancet';
    w.use(this.trim);
    if (f === 2 && W > 1) { const a = sp / 3, d = deep / 3; w.sweep(F, line, [[0, 0], [-a * 0.5, -d * 0.2], [-a * 0.5, -d], [-a * 1.6, -d * 1.15], [-a * 1.6, -d * 2], [-a * 3, -d * 2.15], [-a * 3, -deep]], true); } else w.reveal(F, line, 0, -deep, sp, true);
    // the sill slopes out
    if (o.sill !== false) { w.flat([F.at(-W / 2 - 0.08, 0, 0.1), F.at(W / 2 + 0.08, 0, 0.1), F.at(W / 2, 0.28, -deep), F.at(-W / 2, 0.28, -deep)]); w.block(F, -W / 2 - 0.08, W / 2 + 0.08, -0.16, 0, 0.1); }
    if (o.frame) w.sweep(F, line, [[o.frame, 0], [o.frame, 0.06], [0, 0.06], [0, 0]], true);
    if (o.hood !== false && f && kind !== 'flat') { const top = line.slice(1, -1), e = W > 1.6 ? 1 : 0.7; w.sweep(F, top, [[0.3 * e, 0], [0.3 * e, 0.12 * e], [0.2 * e, 0.17 * e], [0.08 * e, 0.1 * e], [0.04 * e, 0]]); if (f === 2) for (const s of [-1, 1]) w.block(F, s * (W / 2 + 0.17 * e) - 0.14 * e, s * (W / 2 + 0.17 * e) + 0.14 * e, top[0][1] - 0.22 * e, top[0][1] + 0.04, 0.2 * e); }
    if (o.shafts && f) for (const s of [-1, 1]) this.shaft(w, F, s * (W / 2 - sp * 0.35), 0.1, line[1][1], -deep * 0.42, clamp(W * 0.045, 0.06, 0.14));
    const inn = inset(line, sp - 0.02), W2 = W - 2 * sp, spring = line[1][1], bar = clamp(W2 / lights * 0.13, 0.07, 0.17), back = -deep;
    if (tr === 'louvre') { w.use(this.dark); w.wall(F, inn, [], back - 0.5); w.use(look(WOOD, '#5b5348', 0)); const top = H - sp, half = (y: number): number => { let a = W2 / 2; for (let i = 0; i + 1 < inn.length; i++) { const [p, q] = [inn[i], inn[i + 1]]; if ((p[1] - y) * (q[1] - y) <= 0 && Math.abs(p[1] - q[1]) > 1e-6) a = Math.min(a, Math.abs(p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]))); } return a; }; const step = f === 2 ? 0.42 : 0.9; for (let y = 0.3; y < top - 0.25; y += step) { const a = half(y + 0.2); if (a > 0.12) w.flat([F.at(-a, y, back + 0.1), F.at(a, y, back + 0.1), F.at(a, y + step * 0.95, back - 0.3), F.at(-a, y + step * 0.95, back - 0.3)]); w.flat([F.at(-a, y, back + 0.1), F.at(-a, y - 0.05, back + 0.08), F.at(a, y - 0.05, back + 0.08), F.at(a, y, back + 0.1)]); } if (lights > 1) { w.use(this.trim); this.bars(w, F, inn, W2, spring, H - sp, lights, kind, bar * 1.6, back + 0.12, tr); } return; }
    w.use(this.glass); w.wall(F, inn, [], back - 0.1);
    if (f && tr !== 'none') { w.use(this.trim); this.bars(w, F, inn, W2, spring, H - sp, lights, kind, bar, back, tr); }
  }
  /** The stone net in a window: a plate with its lights and foils cut through. */
  private bars(w: Work, F: Face, outer: readonly P2[], W: number, spring: number, top: number, lights: number, kind: Arch, b: number, o: number, tr: Tracery): void {
    const holes: P2[][] = [], f = w.fine, n = f === 2 ? 5 : 3, y0 = Math.min(...outer.map((p) => p[1])) + 0.14, q = kind === 'round' || kind === 'segment' || kind === 'flat' || kind === 'tudor' || kind === 'ogee' ? 'point' as Arch : kind, sub: Arch = kind === 'round' && tr !== 'geometric' ? 'round' : q;
    const half = (y: number): number => { let a = W / 2; for (let i = 0; i + 1 < outer.length; i++) { const p = outer[i], r = outer[i + 1]; if (p[1] !== r[1] && (p[1] - y) * (r[1] - y) <= 0) a = Math.min(a, Math.abs(p[0] + ((r[0] - p[0]) * (y - p[1])) / (r[1] - p[1]))); } return y >= top ? 0 : a; };
    const cusped = (u0: number, u1: number, a: number, s: number, k: Arch): P2[] => { // a light with a head of three lobes
      const g = arch(k, u0, u1, s, n), wd = u1 - u0; if (f < 2 || wd < 0.35 || tr === 'lancet' && kind === 'round') return [[u0, a], ...g, [u1, a]];
      const c = (u0 + u1) / 2, h = rises(k) * wd, r = wd * 0.27; const lob: P2[] = []; for (let i = 0; i <= 4; i++) { const t = Math.PI * (1.05 - i * 0.3); lob.push([u0 + r + Math.cos(t) * r, s + Math.sin(t) * r * 1.1 + 0.02 * wd]); } const tip: P2[] = arch('point', c - r, c + r, s + h * 0.42, 3).map((p) => [p[0], Math.min(p[1], s + h)]); return [[u0, a], [u0, s], ...lob.slice(1, 4), ...tip, ...lob.slice(1, 4).map((p): P2 => [2 * c - p[0], p[1]]).reverse(), [u1, s], [u1, a]]; };
    const field = (x0: number, x1: number, s: number, k: number, lift: number): void => { // the heads over the lights between x0 and x1, whose arch springs at s
      const wd = x1 - x0, c = (x0 + x1) / 2;
      if (k <= 1) { holes.push(cusped(x0 + b / 2, x1 - b / 2, y0, s, sub)); return; }
      const R = wd * ratio(q), sw = k === 3 ? wd / 3 : wd / 2, rr = sw * ratio(q), low = s - (k === 3 ? wd * 0.1 : 0);
      if (k === 3) { for (let i = 0; i < 3; i++) holes.push(cusped(x0 + sw * i + b / 2, x0 + sw * (i + 1) - b / 2, y0, i === 1 ? low + sw * 0.35 : low, sub)); } else { field(x0, c, low, k / 2, lift + 1); field(c, x1, low, k / 2, lift + 1); }
      // the circle that touches the great arch and the lesser ones
      let lo = 0, hi = wd * rises(q), y = 0, r = 0; for (let i = 0; i < 24; i++) { y = (lo + hi) / 2; r = R - Math.hypot(wd / 2 - R, y); const need = k === 3 ? y - (sw * rises(q) + sw * 0.35 - wd * 0.1) : Math.hypot(rr, y) - rr; if (need < r) lo = y; else hi = y; }
      r -= b * 0.75; if (r > 0.14) { holes.push(f < 2 ? circle(c, s + y, r, 10) : lift || r < 0.5 ? foil(c, s + y, r, tr === 'flowing' ? 3 : 4, 5) : foil(c, s + y, r, k >= 4 || k === 3 ? 6 : 4, 5)); if (k === 3 && f === 2) for (const e of [-1, 1]) { const rx = r * 0.42; holes.push(foil(c + e * wd * 0.27, s + wd * 0.4, rx, 3, 4)); } }
    };
    const cols = (yTop: (a: number, c: number) => number, tiers: number): void => { const lw = W / lights; for (let i = 0; i < lights; i++) { const a = -W / 2 + lw * i + b / 2, c = a + lw - b; let y = y0; const end = yTop(a, c); const cuts = [spring - lw * 0.55]; for (let t = 1; t < tiers; t++) cuts.push(spring + ((top - spring) * t) / tiers); cuts.push(Infinity); for (const e of cuts) { const h = Math.min(e, end); if (h - y < lw * 0.4) continue; if (h < end - 0.02 || kind === 'flat') { holes.push(cusped(a, c, y, h - rises('drop') * (c - a), 'drop')); y = h + b; } else { const s0 = Math.min(rim(a), h), s1 = Math.min(rim(c), h), hm = (s0 + s1) / 2; if (hm - y > 0.15) holes.push([[a, y], [a, Math.max(y + 0.05, s0)], [(a + c) / 2, Math.max(y + 0.1, rim((a + c) / 2))], [c, Math.max(y + 0.05, s1)], [c, y]]); y = 1e9; } } } }, rim = (u: number): number => { let lo = y0, hi = top; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (half(m) - b * 0.42 > Math.abs(u)) lo = m; else hi = m; } return lo; };
    const grid = tr === 'bars'; if (!grid && (kind === 'flat' || kind === 'tudor' || kind === 'segment' || kind === 'ogee' || tr === 'panel' || lights > 6)) cols((a, c) => Math.max(rim(a), rim(c)), kind === 'flat' ? 1 : 2);
    else if (grid) { const lw = W / lights, rows = Math.max(1, Math.round((top - y0) / Math.max(0.6, lw * 1.2))); for (let i = 0; i < lights; i++) for (let j = 0; j < rows; j++) { const a = -W / 2 + lw * i + b / 2, c = a + lw - b, p = y0 + ((top - y0) * j) / rows + b / 2, t = y0 + ((top - y0) * (j + 1)) / rows - b / 2, r0 = Math.min(t, rim(a)), r1 = Math.min(t, rim(c)); if (Math.min(r0, r1) > p + 0.08) holes.push([[a, p], [a, r0], [c, r1], [c, p]]); } }
    else if (lights === 5 || lights === 6) { cols((a, c) => Math.max(rim(a), rim(c)), 2); }
    else field(-W / 2, W / 2, spring, lights, 0);
    w.wall(F, outer, holes, o); if (f === 2 || holes.length < 3) for (const h of holes) w.reveal(F, h, o, o - 0.12, 0, true);
  }
  /** A slender round shaft with base and capital. */
  shaft(w: Work, F: Face, u: number, y0: number, y1: number, o: number, r: number): void { const p = F.at(u, y0, o), h = y1 - y0, s = w.fine === 2 ? 8 : 5; w.lathe(p[0], p[1], p[2], [[r * 1.7, 0], [r * 1.7, r * 0.7], [r * 1.25, r * 1.3], [r, r * 1.8], [r, h - r * 3.4], [r * 1.35, h - r * 3.1], [r * 1.05, h - r * 2.7], [r * 1.9, h - r * 0.6], [r * 1.9, h]], s, { flat: false }); }

  /** A wheel of stone in a round hole. Gives the hole. */
  rose(F: Face, u: number, y: number, r: number, petals = r > 3.4 ? 16 : r > 1.8 ? 12 : 8, deep = clamp(r * 0.28, 0.35, 1)): P2[] {
    const f = this.w.fine, n = f === 2 ? 40 : f ? 24 : 14;
    this.w.put(this.one(`r${r.toFixed(2)}|${petals}|${deep.toFixed(2)}`, (w) => {
      const F0 = new Face(0, 0, 1, 0), line = circle(0, 0, r, n), sp = deep * 0.35; w.use(this.trim); const a = sp / 3, d = deep / 3;
      w.sweep(F0, line, [[r * 0.13, 0], [r * 0.13, 0.12], [r * 0.05, 0.17], [0, 0.04], [0, 0], [-a, -d * 0.4], [-a, -d], [-a * 2, -d * 1.2], [-a * 2, -d * 2], [-a * 3, -d * 2.2], [-a * 3, -deep]], true);
      const R = r - sp, o = -deep; w.use(this.glass); w.wall(F0, circle(0, 0, R, n), [], o - 0.12); if (!f) return; w.use(this.trim);
      const holes: P2[][] = [], b = clamp(R * 0.045, 0.06, 0.16), c = R * 0.2, ring = R * 0.68; holes.push(f === 2 ? foil(0, 0, c - b, petals >= 12 ? 6 : 4, 5) : circle(0, 0, c - b, 8));
      for (let i = 0; i < petals; i++) { const m = (TAU * i) / petals + Math.PI / 2, th = Math.PI / petals, at = (rr: number, k: number): P2 => { const e = m + k; return [Math.cos(e) * rr, Math.sin(e) * rr]; }, g = (rr: number): number => th - Math.asin(Math.min(0.9, b / 2 / rr)); const h = c + b * 0.6, k1 = ring * 0.86; holes.push([at(h, g(h)), at(k1, g(k1)), at(ring, g(ring) * 0.72), at(ring * 1.06, 0), at(ring, -g(ring) * 0.72), at(k1, -g(k1)), at(h, -g(h))].filter((_, j) => petals < 14 || j !== 9));
        const rm = R * 0.86, sr = Math.min(R - rm - b * 0.6, rm * Math.sin(th) - b * 0.5); if (f === 2 && sr > 0.09) { const e = m + th; holes.push(foil(Math.cos(e) * rm, Math.sin(e) * rm, sr, 4, 4, e)); } }
      const good = holes.map((h) => { let s = 0; for (let i = 0; i < h.length; i++) { const p = h[i], q = h[(i + 1) % h.length]; s += p[0] * q[1] - q[0] * p[1]; } return s > 0 ? h.reverse() : h; }); w.wall(F0, circle(0, 0, R + 0.02, n), good, o); if (f === 2) for (const h of good) w.reveal(F0, h, o, o - 0.14, 0, true);
    }), F, u, y, 0);
    return circle(u, y, r, n);
  }

  /** A great door: orders of shafts and arches stepping back, a tympanum over its lintel, two leaves; a gable before it if wanted. `W` the width between the outermost jambs, `H` to the arch's tip. Gives the hole. */
  portal(F: Face, u: number, W: number, H: number, o: { kind?: Arch; orders?: number; gable?: boolean; saints?: boolean; rich?: boolean; door?: string; y?: number } = {}): P2[] {
    const kind = o.kind ?? 'point', f = this.w.fine, n = f === 2 ? 9 : f ? 5 : 3, orders = o.orders ?? clamp(Math.round(W / 1.6), 1, 5), step = clamp(W * 0.085, 0.18, 0.42), y = o.y ?? 0;
    this.w.put(this.one(`p${JSON.stringify([kind, W.toFixed(2), H.toFixed(2), o])}`, (w) => {
      const F0 = new Face(0, 0, 1, 0), line = hole(kind, -W / 2, W / 2, 0, H, n), spring = line[1][1]; w.use(this.trim);
      const sec: P2[] = [[step * 0.9, 0], [step * 0.9, 0.1], [step * 0.4, 0.2], [0, 0.12], [0, 0]]; let d = 0, z = 0;
      for (let i = 0; i < orders; i++) { sec.push([d, z - step * 0.9]); if (f === 2) { sec.push([d - step * 0.25, z - step * 0.72], [d - step * 0.55, z - step * 0.78], [d - step * 0.72, z - step * 1.02]); } d -= step; z -= step; sec.push([d, z]); }
      sec.push([d, z - 0.35]); w.sweep(F0, line, sec.slice(4), false); if (f) w.sweep(F0, line.slice(1, -1), sec.slice(0, 5)); const back = z - 0.35, iw = W + 2 * d;
      if (f) for (let i = 0; i < orders; i++) for (const s of [-1, 1]) { const uu = s * (W / 2 - step * (i + 0.42)), oo = -step * (i + 0.45); if (o.saints && f === 2 && orders > 2 && W > 4) { this.shaft(w, F0, uu, 0, spring * 0.34, oo, step * 0.3); w.use(shade(this.trim, 0.94, CARVED)); this.saint(w, F0, uu, spring * 0.36, oo + step * 0.1, spring * 0.5); w.use(this.trim); w.lathe(uu, spring * 0.93, oo + step * 0.1, [[step * 0.5, 0], [step * 0.55, spring * 0.03], [step * 0.3, spring * 0.07]], 6); } else this.shaft(w, F0, uu, 0, spring, oo, step * 0.27); }
      // the door's own frame, tympanum, leaves
      const inn = hole(kind, -iw / 2 - 0.02, iw / 2 + 0.02, 0, H + d * (kind === 'round' ? 1 : 1.3), n), lin = Math.min(spring, inn[1][1]), tym = kind !== 'flat' && H - lin > 0.6, two = iw > 2.3; w.use(tym ? shade(this.trim, 0.95, o.rich === false ? this.trim.of : CARVED) : look(WOOD, o.door ?? '#5a3a26'));
      if (tym) { w.wall(F0, inn.slice(1, -1), [], back + 0.05); if (f === 2 && o.rich !== false && iw > 2) this.throng(w, F0, inn.slice(1, -1), lin, back + 0.05, iw); w.use(this.trim); w.string(F0, -iw / 2, iw / 2, lin - 0.42, [[back, 0], [back + 0.18, 0], [back + 0.18, 0.34], [back + 0.26, 0.42], [back, 0.46]], false); }
      const dh = tym ? lin - 0.42 : lin; if (!tym) w.wall(F0, inn, [], back);
      if (two && tym) { w.block(F0, -0.17, 0.17, 0, dh, back + 0.12, back - 0.2); if (f === 2 && o.saints) { w.use(shade(this.trim, 0.94, CARVED)); this.saint(w, F0, 0, dh * 0.42, back + 0.24, dh * 0.5); } }
      for (const s of two ? [-1, 1] : [0]) { const lw = two ? iw / 2 - 0.17 : iw, c = two ? s * (0.17 + lw / 2) : 0; w.use(look(WOOD, o.door ?? '#5a3a26')); w.wall(F0, [[c - lw / 2, 0], [c + lw / 2, 0], [c + lw / 2, dh], [c - lw / 2, dh]], [], back - 0.12); if (f === 2) { for (let r = 0; r < 4; r++) for (const e of [-1, 1]) w.block(F0, c + e * lw * 0.24 - lw * 0.17, c + e * lw * 0.24 + lw * 0.17, dh * (0.05 + r * 0.24), dh * (0.24 + r * 0.24), back - 0.07, back - 0.12); w.use(look(METAL, '#33312e')); for (const yy of [0.18, 0.55, 0.88]) w.block(F0, c - lw / 2, c + lw / 2, dh * yy - 0.035, dh * yy + 0.035, back - 0.045, back - 0.12); w.block(F0, c - 0.03, c + 0.03, 0, dh, back - 0.05, back - 0.12); } }
      w.use(this.trim); w.block(F0, -W / 2 - 0.4, W / 2 + 0.4, 0, 0.16, 0.55, back); w.block(F0, -W / 2 - 0.1, W / 2 + 0.1, 0.16, 0.3, 0.2, back);
      if (o.gable) this.gablet(w, F0, 0, spring * 0.98, W * 1.12, Math.max(W * 0.98, H - spring + W * 0.34), 0.28, f === 2, inn.length ? hole(kind, -W / 2 - step * 0.8, W / 2 + step * 0.8, spring * 0.9, H + step * 0.9, n) : []);
    }), F, u, y, 0);
    return hole(kind, u - W / 2, u + W / 2, y, y + H, n);
  }
  /** Small figures in rows on a tympanum. */
  private throng(w: Work, F: Face, field: readonly P2[], y0: number, o: number, W: number): void { const tip = Math.max(...field.map((p) => p[1])), H = tip - y0, wide = (y: number): number => { let a = 0; for (let i = 0; i + 1 < field.length; i++) { const p = field[i], q = field[i + 1]; if ((p[1] - y) * (q[1] - y) <= 0 && p[1] !== q[1]) a = Math.max(a, Math.abs(p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]))); } return a; }; const rows = W > 3.2 ? 2 : 1; let y = y0 + 0.08; for (let r = 0; r < rows; r++) { const h = H * (rows === 2 ? 0.3 : 0.34), a = wide(y + h * 0.9) - 0.1, n = Math.max(1, Math.floor((2 * a) / (h * 0.42))); for (let i = 0; i < n; i++) this.saint(w, F, -a + ((i + 0.5) * 2 * a) / n, y, o + 0.05, h, 5); y += h * 1.12; w.string(F, -wide(y), wide(y), y - h * 0.08, [[o, 0], [o + 0.1, 0.02], [o, 0.08]], false); } const h = tip - y - H * 0.1; if (h > 0.35) this.saint(w, F, 0, y, o + 0.06, h, 6); }
  /** A standing figure in a long robe. */
  saint(w: Work, F: Face, u: number, y: number, o: number, h: number, sides = 8): void { const p = F.at(u, y, o), r = h * 0.15; w.lathe(p[0], p[1], p[2], [[r * 1.05, 0], [r * 0.95, h * 0.2], [r * 0.82, h * 0.5], [r * 1.12, h * 0.7], [r * 1.02, h * 0.79], [r * 0.4, h * 0.835], [r * 0.52, h * 0.88], [r * 0.5, h * 0.95], [0, h]], sides, { flat: false }); if (w.fine === 2 && sides > 5) { const a = F.at(u - r * 0.9, y + h * 0.7, o + r * 0.3), b = F.at(u - r * 0.5, y + h * 0.55, o + r * 1.15), c = F.at(u + r * 0.3, y + h * 0.6, o + r * 1.2), d = F.at(u + r * 0.95, y + h * 0.7, o + r * 0.2); w.tube([a, b, c, d], r * 0.28, 5); } }

  /** A steep little gable before a wall: triangle with a foil, crockets up its sides and a flower on its tip. `not` is left open (the arch it crowns). */
  gablet(w: Work, F: Face, u: number, y: number, W: number, H: number, out: number, rich: boolean, not: readonly P2[] = []): void {
    const t = clamp(W * 0.05, 0.08, 0.24), side = (e: number): P2[] => [[u + (e * W) / 2, y], [u, y + H]];
    // what of the triangle stands over the arch
    const tip = not.length ? not.slice(1, -1).filter((p) => p[1] > y + 0.02 && Math.abs(p[0] - u) < (W / 2) * (1 - (p[1] - y) / H) - 0.02) : [];
    const line: P2[] = tip.length > 2 ? [[u - W / 2, y], ...tip, [u + W / 2, y], [u, y + H]] : [[u - W / 2, y], [u + W / 2, y], [u, y + H]];
    const free = tip.length > 2 ? Math.max(...tip.map((p) => p[1])) : y, r = Math.min((y + H - free) * 0.26, W * 0.17), c = free + r * 1.25, foilAt = r > 0.12 ? [foil(u, c, r, 3, 5)] : []; w.wall(F, line, foilAt, out); for (const h of foilAt) { w.reveal(F, h, out, out - 0.1, 0, true); w.wall(F, h, [], out - 0.1); }
    const back = line.map((p) => F.at(p[0], p[1], 0)); void back; for (const e of [-1, 1]) { const [a, b] = side(e); w.flat(e < 0 ? [F.at(a[0], a[1], out), F.at(b[0], b[1], out), F.at(b[0], b[1], -0.2), F.at(a[0], a[1], -0.2)] : [F.at(a[0], a[1], out), F.at(a[0], a[1], -0.2), F.at(b[0], b[1], -0.2), F.at(b[0], b[1], out)]); }
    w.sweep(F, [[u - W / 2, y], [u, y + H], [u + W / 2, y]], [[t, 0], [t, out + 0.1], [-t, out + 0.1], [-t, out]]);
    if (rich) { const L = Math.hypot(W / 2, H), n = Math.max(2, Math.floor(L / clamp(W * 0.17, 0.35, 0.8))), s = clamp(W * 0.05, 0.07, 0.2); for (const e of [-1, 1]) for (let i = 1; i < n; i++) { const k = i / n; this.crocket(w, F, u + e * (W / 2) * (1 - k) + e * t, y + H * k + t * 0.5, out * 0.6, s, e); } this.flower(w, F, u, y + H, out * 0.6, clamp(W * 0.17, 0.25, 0.9)); }
  }
  /** A curled leaf on an edge. */
  crocket(w: Work, F: Face, u: number, y: number, o: number, s: number, e = 1): void { const p = (a: number, h: number, d: number): P3 => F.at(u + e * a * s, y + h * s, o + d * s); const q = [p(-0.5, -0.5, 0.5), p(-0.5, -0.5, -0.5), p(1.5, 0.7, 0), p(0.9, 1.7, 0), p(-0.2, 1, 0)], f = (...k: number[]): void => { w.flat((e < 0 ? k.reverse() : k).map((i) => q[i])); }; f(0, 2, 3, 4); f(1, 4, 3, 2); f(0, 1, 2); }
  /** The flower on a tip. */
  flower(w: Work, F: Face, u: number, y: number, o: number, h: number): void { const p = F.at(u, y - h * 0.12, o), r = h * 0.09; w.lathe(p[0], p[1], p[2], [[r * 1.2, 0], [r, h * 0.3], [r * 3.2, h * 0.46], [r * 2.4, h * 0.6], [r, h * 0.64], [r * 1.9, h * 0.8], [r * 0.8, h * 0.95], [0, h * 1.05]], w.fine === 2 ? 6 : 4); }

  /** A pinnacle: a square shaft with a gablet on each side and a crocketed spirelet. `s` its side, `h` its whole height. */
  pinnacle(p: P3, s: number, h: number, F: Face): void {
    const f = this.w.fine, k = f === 2 ? 1 : 0; const t = this.one(`n${(h / s).toFixed(1)}|${s > 0.9 ? 1 : 0}${k}`, (w) => { const H = h / s, F0 = new Face(0, 0, 1, 0), b = H * 0.42; w.use(this.trim); const sq = (r: number): P2[] => [[-r, r], [r, r], [r, -r], [-r, -r]]; w.prism(sq(0.5), 0, b, false); w.course(sq(0.5), -0.02, [[0.1, 0], [0.1, 0.12], [0, 0.22]]);
      if (!f) { w.taper(sq(0.5), b, [0, 0], H); return; }
      for (let i = 0; i < 4; i++) { const G = new Face(0, 0, 1, 0).turn((i * Math.PI) / 2).move(0, 0, 0.5); if (f === 2) { w.use(shade(this.trim, 0.62)); w.wall(G, hole('point', -0.24, 0.24, b * 0.2, b * 0.92, 3), [], 0.012); w.use(this.trim); w.sweep(G, hole('point', -0.24, 0.24, b * 0.2, b * 0.92, 3), [[0.1, 0], [0.1, 0.07], [0, 0.07], [0, 0]], true); } w.flat([G.at(-0.6, b, 0.09), G.at(0.6, b, 0.09), G.at(0, b + 1.05, 0.09)]); w.flat([G.at(0.6, b, 0.09), G.at(0.6, b, -0.5), G.at(0, b + 1.05, -0.5), G.at(0, b + 1.05, 0.09)]); w.flat([G.at(-0.6, b, 0.09), G.at(0, b + 1.05, 0.09), G.at(0, b + 1.05, -0.5), G.at(-0.6, b, -0.5)]); w.flat([G.at(-0.6, b, -0.09), G.at(0.6, b, -0.09), G.at(0.6, b, 0.09), G.at(-0.6, b, 0.09)]); }
      w.taper(sq(0.43), b + 0.12, [0, 0], H * 0.95); if (f === 2) { const n = 4, y0 = b + 1.1, y1 = H * 0.9; for (let i = 0; i < n; i++) { const y = mix(y0, y1, i / n), r = 0.43 * (1 - (y - b - 0.12) / (H * 0.95 - b - 0.12)); for (let q = 0; q < 4; q++) { const G = F0.turn((q * Math.PI) / 2 + Math.PI / 4); this.crocket(w, G, r * Math.SQRT2, y, 0, 0.13, 1); } } } this.flower(w, F0, 0, H * 0.93, 0, 0.75); });
    this.w.put(t, new Face(p[0], p[2], F.ux, F.uz, p[1]), 0, 0, 0, s, 0, s);
  }

  /** A buttress at u of a wall, `y0` to `y1`, standing `deep` out at its foot, in stages that fall back; its head a slope, a little gable or a pinnacle. */
  buttress(F: Face, u: number, y0: number, y1: number, wide: number, deep: number, o: { stages?: number; head?: 'slope' | 'gable' | 'pinnacle'; tall?: number } = {}): void {
    const w = this.w, H = y1 - y0, n = o.stages ?? clamp(Math.round(H / 5.5), 1, 4), head = o.head ?? 'slope', a = u - wide / 2, b = u + wide / 2; let y = y0, d = deep;
    if (w.fine) { w.use(this.trim); w.block(F, a - 0.12, b + 0.12, y0, y0 + 0.7, deep + 0.14, 0, 0.0); w.flat([F.at(a - 0.12, y0 + 0.7, deep + 0.14), F.at(b + 0.12, y0 + 0.7, deep + 0.14), F.at(b, y0 + 0.88, deep), F.at(a, y0 + 0.88, deep)]); }
    for (let i = 0; i < n; i++) { const last = i === n - 1, h = (H * (last ? 1 : 0.92 + 0.08 * i)) / n, t = last ? y1 : y + h, nd = last ? 0 : d * (1 - 0.42 / n - 0.06), drop = last ? 0 : (d - nd) * 1.35; w.use(this.wall); const top = last && head !== 'slope' ? t : t - (last ? Math.min(d * 1.1, H * 0.3) : drop);
      w.flat([F.at(a, y, d), F.at(b, y, d), F.at(b, top, d), F.at(a, top, d)]); w.flat([F.at(a, y, 0), F.at(a, y, d), F.at(a, top, d), F.at(a, last && head !== 'slope' ? top : t, last ? (head === 'slope' ? 0 : 0) : nd), F.at(a, t, 0)]); w.flat([F.at(b, y, d), F.at(b, y, 0), F.at(b, t, 0), F.at(b, last && head !== 'slope' ? top : t, last ? 0 : nd), F.at(b, top, d)]);
      w.use(this.trim); if (!last || head === 'slope') { const e = w.fine ? 0.07 : 0; w.flat([F.at(a - e, top - e, d + e), F.at(b + e, top - e, d + e), F.at(b + e, t + e * 0.4, nd), F.at(a - e, t + e * 0.4, nd)]); if (e) { w.flat([F.at(a - e, top - e - 0.14, d + e), F.at(b + e, top - e - 0.14, d + e), F.at(b + e, top - e, d + e), F.at(a - e, top - e, d + e)]); w.flat([F.at(a - e, top - e - 0.14, d), F.at(b + e, top - e - 0.14, d), F.at(b + e, top - e - 0.14, d + e), F.at(a - e, top - e - 0.14, d + e)]); w.flat([F.at(a - e, top - e - 0.14, d + e), F.at(a - e, top - e, d + e), F.at(a - e, t + e * 0.4, nd), F.at(a - e, t - 0.14, nd)]); w.flat([F.at(b + e, top - e, d + e), F.at(b + e, top - e - 0.14, d + e), F.at(b + e, t - 0.14, nd), F.at(b + e, t + e * 0.4, nd)]); } }
      else if (head === 'gable') { const g = wide * 0.85; w.flat([F.at(a, t, d), F.at(b, t, d), F.at(u, t + g, d)]); w.flat([F.at(b, t, d), F.at(b, t, 0), F.at(u, t + g, 0), F.at(u, t + g, d)]); w.flat([F.at(a, t, 0), F.at(a, t, d), F.at(u, t + g, d), F.at(u, t + g, 0)]); }
      else { w.flat([F.at(a, t, d), F.at(b, t, d), F.at(b, t, 0), F.at(a, t, 0)]); const s = Math.min(wide * 0.92, d * 0.95); this.pinnacle(F.at(u, t, d - s / 2 - 0.02), s, o.tall ?? s * 4.6, F); }
      y = t; d = nd; }
  }
  /** A flying buttress: from a pier `span` out from the wall up to the wall at height `y1`; its back slopes, its belly is part of a round. */
  flyer(F: Face, u: number, span: number, yPier: number, y1: number, wide: number, from = 0): void {
    const G = F.move(u, 0, from).turn(Math.PI / 2 * -1), n = this.w.fine === 2 ? 9 : 5, S = span; // G's u runs out of the wall or into it: find which
    const p = G.at(1, 0, 0), q = F.at(u, 0, from + 1), k = Math.hypot(p[0] - q[0], p[2] - q[2]) < 0.1 ? 1 : -1, th = clamp(S * 0.11, 0.45, 0.95), line: P2[] = [], belly: P2[] = []; for (let i = 0; i <= n; i++) { const a = (i / n) * (Math.PI / 2) * 0.98; belly.push([k * S * Math.cos(a) , yPier - S * 0.25 + (y1 - th * 1.1 - yPier + S * 0.25) * Math.sin(a) ** 0.9]); }
    line.push([k * S, yPier + th * 1.1], [0, y1 + th * 0.4]); const all: P2[] = [...belly, [0, y1 + th * 0.4], [k * S, yPier + th * 0.6]]; void line; this.w.use(this.trim); slab(this.w, G, k > 0 ? all : [...all].reverse(), wide / 2, -wide / 2);
    // its coping
    const a = [k * S, yPier + th * 0.6] as P2, b = [0, y1 + th * 0.4] as P2; if (this.w.fine) slab(this.w, G, k > 0 ? [a, [a[0], a[1] + 0.22], [b[0], b[1] + 0.22], b] : [a, [a[0], a[1] + 0.22], [b[0], b[1] + 0.22], b].reverse() as P2[], wide / 2 + 0.1, -wide / 2 - 0.1);
  }

  /** A parapet along the top of a wall: pierced with foils, notched for bowmen, or plain; standing `o` out. */
  parapet(F: Face, u0: number, u1: number, y: number, kind: 'pierced' | 'battle' | 'plain' | 'arcade', o = 0.12, h = 1.15): void {
    const w = this.w, L = u1 - u0, f = w.fine; if (L < 0.4) return; w.use(this.trim); if (f) w.string(F, u0, u1, y - 0.42, [[0, 0], [o * 0.6, 0.1], [o + 0.12, 0.3], [o + 0.16, 0.42], [0, 0.46]]);
    if (kind === 'battle') { const pitch = clamp(h * 1.55, 1.2, 2.6), n = Math.max(1, Math.round(L / pitch)), s = L / n; w.use(this.wall); w.block(F, u0, u1, y, y + h * 0.45, o, o - 0.35); w.flat([F.at(u1, y, o - 0.35), F.at(u0, y, o - 0.35), F.at(u0, y + h * 0.45, o - 0.35), F.at(u1, y + h * 0.45, o - 0.35)]); for (let i = 0; i < n; i++) { const a = u0 + s * i + s * 0.22, b = a + s * 0.56; w.use(this.wall); w.block(F, a, b, y + h * 0.45, y + h, o, o - 0.35, 0, false); w.flat([F.at(b, y + h * 0.45, o - 0.35), F.at(a, y + h * 0.45, o - 0.35), F.at(a, y + h, o - 0.35), F.at(b, y + h, o - 0.35)]); if (f) { w.use(this.trim); w.block(F, a - 0.06, b + 0.06, y + h, y + h + 0.13, o + 0.06, o - 0.41); } } return; }
    if (kind === 'plain' || !f) { w.use(this.wall); w.block(F, u0, u1, y, y + h, o, o - 0.35); w.flat([F.at(u1, y, o - 0.35), F.at(u0, y, o - 0.35), F.at(u0, y + h, o - 0.35), F.at(u1, y + h, o - 0.35)]); w.use(this.trim); w.block(F, u0, u1, y + h, y + h + 0.14, o + 0.07, o - 0.42); return; }
    const n = Math.max(1, Math.round(L / (kind === 'arcade' ? h * 0.62 : h * 0.98))), s = L / n, t = this.one(`q${kind}${s.toFixed(2)}|${h.toFixed(2)}`, (v) => { const F0 = new Face(0, 0, 1, 0), hs = kind === 'arcade' ? hole('point', -s * 0.36, s * 0.36, h * 0.1, h * 0.9, f === 2 ? 4 : 2) : f === 2 ? foil(0, h * 0.5, Math.min(s, h) * 0.41, 4, 5, Math.PI / 4) : circle(0, h * 0.5, Math.min(s, h) * 0.36, 8); v.use(this.trim); const out: P2[] = [[-s / 2, 0], [s / 2, 0], [s / 2, h], [-s / 2, h]]; v.wall(F0, out, [hs], 0); v.reveal(F0, hs, 0, -0.2, 0, true); if (f === 2) { const B = new Face(0, -0.2, -1, 0); v.wall(B, out, [hs.map((p): P2 => [-p[0], p[1]])], 0); } });
    for (let i = 0; i < n; i++) w.put(t, F, u0 + s * (i + 0.5), y, o); w.use(this.trim); w.block(F, u0, u1, y + h, y + h + 0.16, o + 0.08, o - 0.28);
  }
  /** Small arches in a row under an eave or a string course, each on its corbel. */
  frieze(F: Face, u0: number, u1: number, y: number, size = 0.7, out = 0.14): void {
    const w = this.w, L = u1 - u0; if (L < size || !w.fine) { if (w.fine) { w.use(this.trim); w.block(F, u0, u1, y - 0.2, y, out); } return; } const n = Math.max(1, Math.round(L / size)), s = L / n, k = w.fine === 2 ? 4 : 2;
    const t = this.one(`f${s.toFixed(2)}|${out}`, (v) => { const F0 = new Face(0, 0, 1, 0), a = arch('round', -s * 0.36, s * 0.36, -s * 0.55, k); v.use(this.trim); v.wall(F0, [[-s / 2, -s * 0.55], ...a, [s / 2, -s * 0.55], [s / 2, 0], [-s / 2, 0]].map((p) => p as P2), [], out); v.reveal(F0, a, out, 0, 0, false); v.block(F0, -s / 2, -s * 0.36, -s * 0.85, -s * 0.55, out * 0.9, 0); v.block(F0, s * 0.36, s / 2, -s * 0.85, -s * 0.55, out * 0.9, 0); }); for (let i = 0; i < n; i++) w.put(t, F, u0 + s * (i + 0.5), y, 0);
    w.use(this.trim); w.string(F, u0, u1, y, [[0, 0], [out, 0], [out + 0.12, 0.16], [out + 0.12, 0.26], [0, 0.3]]);
  }

  /** A pointed roof over a square or eight-sided tower top. `r` half the side at the eave. */
  spire(x: number, y: number, z: number, F: Face, r: number, h: number, of: Look, o: { sides?: 4 | 8; crockets?: boolean; broach?: boolean; lucarnes?: boolean; needle?: boolean; flare?: number } = {}): void {
    const w = this.w, sides = o.sides ?? 8, tip: P2 = [x, z], G = new Face(x, z, F.ux, F.uz), pt = (a: number, b: number): P2 => { const p = G.at(a, 0, b); return [p[0], p[2]]; }, sq = (q: number): P2[] => [pt(-q, q), pt(q, q), pt(q, -q), pt(-q, -q)], oct = (q: number): P2[] => { const e = q * Math.tan(Math.PI / 8); return [pt(-e, q), pt(e, q), pt(q, e), pt(q, -e), pt(e, -q), pt(-e, -q), pt(-q, -e), pt(-q, e)]; };
    const tile = of.of === 12 || of.of === 4 || of.of === 5; w.use(of);
    if (sides === 4) { if (o.flare) { const f1 = r * (1 - o.flare); w.taper(sq(r), y, sq(f1), y + (r - f1) * 1.1, tile); w.taper(sq(f1), y + (r - f1) * 1.1, tip, y + h, tile); } else w.taper(sq(r), y, tip, y + h, tile); }
    else { w.taper(oct(r), y, tip, y + h, tile); if (o.broach !== false) { const e = r * Math.tan(Math.PI / 8), bh = h * 0.24, k = 1 - bh / h; for (let i = 0; i < 4; i++) { const J = new Face(x, z, F.ux, F.uz).turn((i * Math.PI) / 2), c = J.at(r, y, r), a = J.at(e, y, r), b = J.at(r, y, e), m = J.at(((e + r) / 2) * k * 0.98, y + bh, ((e + r) / 2) * k * 0.98); w.flat([a, c, m]); w.flat([c, b, m]); } } }
    if (o.crockets && w.fine === 2 && sides === 8) { w.use(this.trim); const n = clamp(Math.round(h / 1.5), 5, 22), t = this.one('crk', (v) => { v.use(this.trim); this.crocket(v, new Face(0, 0, 1, 0), 0, 0, 0, 1, 1); }); for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + (i * Math.PI) / 4, J = new Face(x, z, F.ux, F.uz).turn(a); for (let k = 1; k < n; k++) { const q = k / n; w.put(t, J, (r / Math.cos(Math.PI / 8)) * (1 - q), y + h * q, 0, clamp(r * 0.09, 0.12, 0.36)); } } }
    if (o.lucarnes && w.fine) for (let i = 0; i < 4; i++) { const J = G.turn((i * Math.PI) / 2), lw = clamp(r * 0.42, 0.5, 1.7), lh = lw * 1.9, yy = y + h * 0.13, at = r * (1 - 0.13); w.use(this.trim); const K = J.move(0, yy, at + 0.02), hl = hole('point', -lw * 0.3, lw * 0.3, lh * 0.08, lh * 0.88, 3); w.wall(K, [[-lw / 2, 0], [lw / 2, 0], [lw / 2, lh * 0.7], [0, lh * 1.45], [-lw / 2, lh * 0.7]], [hl], 0); w.reveal(K, hl, 0, -0.2, 0, true); w.use(this.dark); w.wall(K, hl, [], -0.2); w.use(of); const bk = -r * 0.45; w.flat([K.at(-lw / 2, 0, bk), K.at(-lw / 2, 0, 0), K.at(-lw / 2, lh * 0.7, 0), K.at(-lw / 2, lh * 0.7, bk)]); w.flat([K.at(lw / 2, 0, 0), K.at(lw / 2, 0, bk), K.at(lw / 2, lh * 0.7, bk), K.at(lw / 2, lh * 0.7, 0)]); w.flat([K.at(lw / 2 + 0.08, lh * 0.64, 0.08), K.at(lw / 2 + 0.08, lh * 0.64, bk), K.at(0, lh * 1.5, bk), K.at(0, lh * 1.5, 0.08)]); w.flat([K.at(-lw / 2 - 0.08, lh * 0.64, bk), K.at(-lw / 2 - 0.08, lh * 0.64, 0.08), K.at(0, lh * 1.5, 0.08), K.at(0, lh * 1.5, bk)]); }
    if (o.needle !== false) this.vane(x, y + h, z, clamp(r * 0.55, 0.7, 2.4), F);
  }
  /** Ball and cross. */
  vane(x: number, y: number, z: number, h: number, F: Face): void { const w = this.w; w.use(look(METAL, '#6b6348')); const r = h * 0.035; w.tube([[x, y - h * 0.3, z], [x, y + h, z]], r, 4); if (!w.fine) return; w.lathe(x, y - h * 0.02, z, [[0, 0], [h * 0.1, h * 0.05], [h * 0.12, h * 0.12], [h * 0.08, h * 0.2], [0, h * 0.24]], 8, { flat: false }); w.tube([[x - F.ux * h * 0.24, y + h * 0.7, z - F.uz * h * 0.24], [x + F.ux * h * 0.24, y + h * 0.7, z + F.uz * h * 0.24]], r, 4); }
  /** A clock on a wall. */
  clock(F: Face, u: number, y: number, r: number, face = '#e9e4d6', hands = '#2a2622'): void { const w = this.w, n = w.fine === 2 ? 24 : 12, ring = circle(u, y, r, n); w.use(look(11, face, 5.1)); w.wall(F, ring, [], 0.06); w.use(this.trim); w.sweep(F, ring, [[r * 0.16, 0], [r * 0.16, 0.1], [0, 0.12], [0, 0.05]], true); if (!w.fine) return; w.use(look(METAL, hands)); for (let i = 0; i < 12; i++) { const a = (TAU * i) / 12, c = Math.cos(a), s = Math.sin(a), t = r * 0.035, p = (k: number, e: number): P3 => F.at(u + c * r * k - s * e, y + s * r * k + c * e, 0.075); w.flat([p(0.76, -t), p(0.92, -t), p(0.92, t), p(0.76, t)]); } for (const [a, l, t] of [[2.2, 0.55, 0.05], [0.9, 0.82, 0.035]] as const) { const c = Math.cos(a), s = Math.sin(a), p = (k: number, e: number): P3 => F.at(u + c * r * k - s * e * r, y + s * r * k + c * e * r, 0.09); w.flat([p(-0.12, -t), p(l, -t * 0.4), p(l, t * 0.4), p(-0.12, t)]); } }
}
export { hex };
