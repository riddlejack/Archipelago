// TIMBER HALLS OF THE EAST, and the pagodas that go with them: posts on a terrace, beams, brackets that carry a deep roof (eaves.ts), and between the posts doors of lattice or walls that
// carry nothing. China, Korea, Vietnam and Japan build with the same parts and differ in measure, color and cover; `Style` holds the difference. The map draws such a hall by what one
// sees from the air, its eaves, so the walls stand in from the outline by the overhang.
import { cover, faces, slab, slope, steep, tent, type Cover, type Curve, type Dress, type Form } from './eaves';
import { BRICK, clamp, Face, GOLD, look, METAL, mix, PANE, PLASTER, STONE, TAU, TILE, WOOD, type Look, type P2, type P3, type Stamp, type Work } from './work';

export type Fill = 'doors' | 'wall' | 'panel' | 'lattice' | 'slats' | 'window' | 'open' | 'planks' | 'shoji';
export type Lands = 'cn' | 'south' | 'kr' | 'vn' | 'jp' | 'shinto';
export interface Style {
  land: Lands; post: Look; beam: Look; beam2: Look; line: Look; wall: Look; foot?: Look; door: Look; pane: Look; bracket: Look; bracket2: Look; stone: Look; stone2: Look;
  cover: Cover; dress: Dress; form: Form; /** height of the roof over half its depth */ pitch: number; sag: number; /** corner lift as a share of the overhang */ lift: number;
  /** overhang over the posts' height */ over: number; /** posts' height against the usual */ tall: number; /** bracket sets between two posts; how high the brackets are, as a share of the posts */ sets: number; brackets: number;
  front: Fill; side: Fill; back: Fill; ends: Fill; /** a wooden floor and veranda round about, metres up */ floor: number; terrace: number; rail: 'stone' | 'wood' | 'none';
}
export interface Hall { C: Face; /** half sizes of the eaves */ a: number; b: number; st: Style; /** roofs one over the other */ roofs?: number; /** height of the posts, if known */ posts?: number; top?: number; terrace?: number; /** a storey over the first, as gates have */ upper?: boolean; gate?: boolean; /** the roof runs on over the stairs; its front bowed */ porch?: boolean; kara?: boolean; /** a gable on the front slope */ chidori?: boolean; plainBack?: boolean; /** no steps */ level?: boolean }

const DARK = look(PANE, '#1d2022');
export const deckRing = (C: Face, a: number, b: number): P2[] => faces(C, a, b).map((F, i): P2 => { const p = F.at(-(i % 2 ? b : a), 0, 0); return [p[0], p[2]]; });
/** A bar one can walk round: a block with its back. */
export const beam = (w: Work, F: Face, u0: number, u1: number, y0: number, y1: number, o1: number, o0: number): void => { w.block(F, u0, u1, y0, y1, o1, o0); w.flat([F.at(u1, y0, o0), F.at(u0, y0, o0), F.at(u0, y1, o0), F.at(u1, y1, o0)]); };
/** A post on its stone. */
const post = (w: Work, p: P3, r: number, h: number, st: Style): void => { const n = w.fine > 1 ? 10 : 6; w.use(st.post).lathe(p[0], p[1], p[2], [[r, 0], [r, h * 0.7], [r * 0.93, h]], n, { flat: false }); if (w.fine) w.use(st.stone).lathe(p[0], p[1], p[2], [[r * 1.7, -0.02], [r * 1.7, 0.08], [r * 1.35, 0.2], [r, 0.22]], n, { flat: false }); };

/** What fills the room between two posts. */
export function fill(w: Work, F: Face, u0: number, u1: number, y0: number, y1: number, kind: Fill, st: Style): void {
  const W = u1 - u0, H = y1 - y0; if (W < 0.2 || H < 0.3 || kind === 'open') return; const f2 = w.fine > 1, bar = (a: number, b: number, c: number, d: number, o: number, t = 0.05): void => w.block(F, a, b, c, d, o, o - t, 0, false), whole: P2[] = [[u0, y0], [u1, y0], [u1, y1], [u0, y1]];
  if (kind === 'wall') { const h = st.foot ? Math.min(H * 0.26, 1.1) : 0; w.use(st.wall).wall(F, [[u0, y0 + h], [u1, y0 + h], [u1, y1], [u0, y1]], [], 0.02); if (h) w.use(st.foot!).block(F, u0, u1, y0, y0 + h, 0.12, 0, 0.03, false); return; }
  if (kind === 'panel') { w.use(st.wall).wall(F, whole, [], -0.05); w.use(st.beam); for (const t of [0, 0.3, 0.72]) bar(u0, u1, y0 + H * t, y0 + H * t + 0.2, 0.05, 0.1); if (f2 && W > 2.6) bar((u0 + u1) / 2 - 0.07, (u0 + u1) / 2 + 0.07, y0, y1, 0.02, 0.07); return; } // white plaster between dark timbers
  if (kind === 'planks') { w.use(st.door).wall(F, whole, [], -0.06); if (w.fine) { const n = Math.max(2, Math.round(W / 0.45)); for (let i = 0; i <= n; i++) { const u = mix(u0 + 0.03, u1 - 0.03, i / n); bar(u - 0.03, u + 0.03, y0, y1, -0.02, 0.04); } w.use(st.beam); for (const t of [0, 0.34, 0.74]) bar(u0, u1, y0 + H * t, y0 + H * t + 0.18, 0.04, 0.1); } return; }
  if (kind === 'window') { const h = H * 0.36; fill(w, F, u0, u1, y0, y0 + h, 'wall', { ...st, foot: undefined }); fill(w, F, u0, u1, y0 + h, y1, 'lattice', st); w.use(st.beam); bar(u0, u1, y0 + h - 0.06, y0 + h + 0.1, 0.12, 0.12); return; }
  if (kind === 'slats') { // upright bars before the dark, a panel under and over
    const h0 = y0 + H * 0.3, h1 = y0 + H * 0.74; w.use(st.wall).wall(F, whole, [[[u0 + 0.12, h0], [u0 + 0.12, h1], [u1 - 0.12, h1], [u1 - 0.12, h0]]], -0.05); w.use(DARK).wall(F, [[u0, h0 - 0.1], [u1, h0 - 0.1], [u1, h1 + 0.1], [u0, h1 + 0.1]], [], -0.2);
    w.use(st.beam); for (const y of [y0, h0 - 0.2, h1]) bar(u0, u1, y, y + 0.2, 0.05, 0.12); w.use(st.door); const n = Math.max(3, Math.round(W / (f2 ? 0.2 : 0.4))); for (let i = 0; i < n; i++) { const u = mix(u0 + 0.12, u1 - 0.12, (i + 0.5) / n); bar(u - 0.045, u + 0.045, h0, h1, 0, 0.09); } return; }
  // leaves of lattice: 'doors' with a panel below, 'lattice' all over, 'shoji' with white paper behind
  const top = kind === 'doors' && H > 3.6 ? Math.min(1.1, H * 0.2) : 0, n = Math.max(kind === 'lattice' ? 1 : 2, Math.round(W / (kind === 'lattice' ? 2 : clamp(H * 0.3, 0.75, 1.25)))), lw = W / n;
  w.use(kind === 'shoji' ? look(PLASTER, '#d9d4c6') : st.pane).wall(F, whole, [], -0.16); w.use(st.door);
  if (top) bar(u0, u1, y1 - top - 0.09, y1 - top + 0.09, 0, 0.16);
  bar(u0, u1, y1 - 0.1, y1, 0, 0.16); bar(u0, u1, y0, y0 + 0.16, 0.02, 0.18);
  const hh = H - top, low = kind === 'doors' ? hh * 0.36 : kind === 'shoji' ? hh * 0.3 : 0.1;
  const leaf = w.stamp((v) => {
    const G = new Face(0, 0, 1, 0), B = (a: number, b: number, c: number, d: number, o: number, t = 0.05): void => v.block(G, a, b, c, d, o, o - t, 0, false), fr = Math.min(0.09, lw * 0.1); v.use(st.door);
    B(0.01, fr, 0.1, hh - 0.09, 0, 0.12); B(lw - fr, lw - 0.01, 0.1, hh - 0.09, 0, 0.12); B(fr, lw - fr, hh - 0.09 - fr, hh - 0.09, 0, 0.1);
    if (low > 0.2) { B(fr, lw - fr, 0.12, low, -0.05, 0.08); B(fr, lw - fr, low - fr * 0.5, low + fr * 0.5, 0, 0.1); if (v.fine > 1) { const m = fr + 0.05; v.use(st.line); B(m, lw - m, 0.24, low * 0.62, -0.03, 0.02); v.use(st.door); B(m + 0.05, lw - m - 0.05, 0.3, low * 0.62 - 0.06, -0.015, 0.02); B(fr, lw - fr, low * 0.7, low * 0.74, -0.02, 0.03); } }
    if (v.fine) { const g = v.fine > 1 ? 0.17 : 0.34, nx = Math.max(2, Math.round((lw - 2 * fr) / g)), y00 = Math.max(low, 0.1), ny = Math.max(2, Math.round((hh - y00 - 0.2) / (g * (kind === 'shoji' ? 1.8 : 1.15)))); for (let i = 1; i < nx; i++) { const u = mix(fr, lw - fr, i / nx); B(u - 0.018, u + 0.018, y00, hh - 0.15, -0.04, 0.04); } for (let i = 1; i < ny; i++) { const y = mix(y00, hh - 0.15, i / ny); B(fr, lw - fr, y - 0.018, y + 0.018, -0.045, 0.04); } }
  });
  for (let i = 0; i < n; i++) w.put(leaf, F, u0 + i * lw, y0, 0);
  if (top && w.fine) { const m = Math.max(2, Math.round(W / 1.1)); for (let i = 0; i <= m; i++) { const u = mix(u0 + 0.05, u1 - 0.05, i / m); bar(u - 0.05, u + 0.05, y1 - top, y1, 0, 0.14); } if (f2) for (let i = 0; i < W / 0.24; i++) bar(u0 + i * 0.24, u0 + i * 0.24 + 0.03, y1 - top + 0.08, y1 - 0.08, -0.04, 0.04); }
}

/** One set of brackets, `h` high and reaching `out`: a block on the post, arms that cross, small blocks on their ends, tier over tier. */
function brackets(w: Work, h: number, out: number, st: Style): Stamp {
  return w.stamp((v) => {
    const G = new Face(0, 0, 1, 0), t = v.fine > 1 ? clamp(Math.round(out / 0.42), 1, 3) : 1, s = h / (t + 0.75), k = s * 0.95, B = (u0: number, u1: number, y0: number, y1: number, o1: number, o0: number): void => v.block(G, u0, u1, y0, y1, o1, o0);
    v.use(st.bracket); B(-k * 0.42, k * 0.42, 0, s * 0.55, k * 0.42, -0.1);
    for (let i = 0; i < t; i++) {
      const y = s * (0.55 + i), o = (out * (i + 1)) / t, half = k * (0.95 + 0.28 * i), prev = (out * i) / t; v.use(i % 2 ? st.bracket : st.bracket2);
      B(-k * 0.15, k * 0.15, y, y + s * 0.5, o + k * 0.16, -0.1); // the arm that reaches out
      B(-half, half, y + s * 0.02, y + s * 0.42, prev + k * 0.14, prev - k * 0.14); // and the one along the wall
      v.use(st.bracket); for (const u of [-half + k * 0.17, 0, half - k * 0.17]) B(u - k * 0.2, u + k * 0.2, y + s * 0.44, y + s, prev + k * 0.2, prev - k * 0.2); B(-k * 0.2, k * 0.2, y + s * 0.5, y + s, o + k * 0.2, o - k * 0.2);
    }
    const e = s * (0.55 + t); if (h > e + 0.03) { v.use(st.bracket2); B(-k * 1.25, k * 1.25, e, h, out + k * 0.13, out - k * 0.13); }
  });
}
/** Steps up to a floor `h` high, before a frame whose origin is on the edge at the ground: `hw` half their width. `cheek` a slope of stone at each side, `ramp` a carved one up the middle. */
export function stair(w: Work, F: Face, hw: number, h: number, l: Look, cheek?: Look, ramp?: Look, /** how far it may run out, else as steep as is easy to climb */ far?: number): number {
  const n = Math.max(1, Math.round(h / (far ? 0.26 : 0.17))), d = far ? far / n : 0.32, run = n * d, p = (u: number, y: number, o: number): P3 => F.at(u, y, o); w.use(l);
  for (let i = 0; i < n; i++) w.block(F, -hw, hw, i ? (h * i) / n : -0.3, (h * (i + 1)) / n, d * (n - i), i === n - 1 ? -0.1 : 0, 0, false);
  if (cheek && w.fine) for (const s of [-1, 1]) { const u0 = s > 0 ? hw : -hw - 0.42, u1 = u0 + 0.42, g = 0.1; w.use(cheek); w.flat([p(u0, g, run + 0.2), p(u1, g, run + 0.2), p(u1, h + g, 0), p(u0, h + g, 0)]); w.flat([p(u0, -0.3, run + 0.2), p(u1, -0.3, run + 0.2), p(u1, g, run + 0.2), p(u0, g, run + 0.2)]); w.flat([p(u0, -0.3, 0), p(u0, -0.3, run + 0.2), p(u0, g, run + 0.2), p(u0, h + g, 0)]); w.flat([p(u1, -0.3, run + 0.2), p(u1, -0.3, 0), p(u1, h + g, 0), p(u1, g, run + 0.2)]); }
  if (ramp && w.fine && hw > 1.8) { const q = hw * 0.3; w.use(ramp); w.flat([p(-q, 0.12, run + 0.05), p(q, 0.12, run + 0.05), p(q, h + 0.1, 0), p(-q, h + 0.1, 0)]); w.flat([p(-q, 0, 0), p(-q, 0, run), p(-q, 0.12, run + 0.05), p(-q, h + 0.1, 0)]); w.flat([p(q, 0, run), p(q, 0, 0), p(q, h + 0.1, 0), p(q, 0.12, run + 0.05)]); w.flat([p(-q, -0.2, run + 0.05), p(q, -0.2, run + 0.05), p(q, 0.12, run + 0.05), p(-q, 0.12, run + 0.05)]); }
  return run;
}
/** A rail along a frame from u0 to u1, standing on height y: stone panels between posts with carved heads, or three wooden bars. */
export function railing(w: Work, F: Face, u0: number, u1: number, y: number, kind: 'stone' | 'wood', l: Look, h = 1.05): void {
  const L = u1 - u0; if (L < 0.5) return; w.use(l);
  if (kind === 'wood') { const n = Math.max(1, Math.round(L / 1.9)); for (const t of [0.22, 0.62, 1]) beam(w, F, u0 - (t === 1 ? 0.18 : 0), u1 + (t === 1 ? 0.18 : 0), y + h * t - 0.09, y + h * t, 0.05, -0.05); for (let i = 0; i <= n; i++) { const u = mix(u0, u1, i / n), e = i === 0 || i === n; beam(w, F, u - 0.06, u + 0.06, y, y + h * (e ? 1.18 : 0.95), 0.06, -0.06); } return; }
  if (!w.fine) { beam(w, F, u0, u1, y, y + h * 0.8, 0.07, -0.07); return; }
  const n = Math.max(1, Math.round(L / 1.55)), g = L / n, S = w.stamp((v) => { v.use(l); const G = new Face(0, 0, 1, 0); beam(v, G, 0.1, g - 0.1, 0, h * 0.5, 0.06, -0.06); if (v.fine > 1) { v.block(G, 0.24, g - 0.24, h * 0.1, h * 0.4, 0.09, 0.06); for (const u of [0.3, 0.5, 0.7]) beam(v, G, g * u - 0.07, g * u + 0.07, h * 0.5, h * 0.72, 0.05, -0.05); } beam(v, G, 0.1, g - 0.1, h * 0.7, h * 0.82, 0.075, -0.075); }), P = w.stamp((v) => { v.use(l); beam(v, new Face(0, 0, 1, 0), -0.11, 0.11, 0, h * 0.95, 0.11, -0.11); v.lathe(0, h * 0.95, 0, [[0.07, 0], [0.12, 0.05], [0.13, 0.22], [0.09, 0.32], [0, 0.36]], v.fine > 1 ? 7 : 4, { flat: false }); });
  for (let i = 0; i <= n; i++) { w.put(P, F, u0 + i * g, y, 0); if (i < n) w.put(S, F, u0 + i * g, y, 0); }
}
/** where the posts stand along a wall 2 * half long: an odd number of bays in front, the middle one widest */
const posts = (half: number, bay: number, odd = true): number[] => { let n = Math.max(1, Math.round((2 * half) / bay)); if (odd && n % 2 === 0) n += (2 * half) / (n + 1) > bay * 0.78 ? 1 : -1; n = clamp(n, 1, 13); const wide = Array.from({ length: n }, (_, i) => 1 + 0.22 * (1 - Math.abs(i - (n - 1) / 2) / Math.max(1, (n - 1) / 2))), sum = wide.reduce((p, q) => p + q, 0), o = [-half]; for (const v of wide) o.push(o[o.length - 1] + (v / sum) * 2 * half); return o; };

interface Ring { A: number; B: number; y0: number; y1: number; bayF: number[]; bayS: number[] }
/** Posts, beams, brackets and what fills the bays, round a box: from height y0 to the tops of the posts y1. Answers the height of the brackets' top. */
function frame(w: Work, C: Face, r: Ring, st: Style, over: number, rad: number, how: (side: number, bay: number, n: number) => Fill | null, dg: number): number {
  const h = r.y1 - r.y0, bh = clamp(h * 0.09, 0.2, 0.55), jp = st.land === 'jp' || st.land === 'shinto', set = dg > 0.15 ? brackets(w, dg, clamp(over * 0.34, 0.2, 1.4), st) : null, two = h > 2.4;
  faces(C, r.A, r.B, 0).forEach((F, i) => {
    const us = i % 2 ? r.bayS : r.bayF, n = us.length - 1, half = i % 2 ? r.B : r.A; for (let k = 0; k < n; k++) post(w, F.at(us[k], r.y0, 0), rad, h, st);
    // the beams over them: the upper one painted, a thinner one below with a board between
    w.use(st.beam).block(F, -half - rad * 0.8, half + rad * 0.8, r.y1 - bh, r.y1, rad * 0.75, -0.1);
    if (two) { w.use(st.beam2).block(F, -half, half, r.y1 - bh * 2.5, r.y1 - bh * 1.7, rad * 0.6, -0.1); w.use(jp ? st.wall : st.line).flat([F.at(-half, r.y1 - bh * 1.7, 0.01), F.at(half, r.y1 - bh * 1.7, 0.01), F.at(half, r.y1 - bh, 0.01), F.at(-half, r.y1 - bh, 0.01)]); }
    if (w.fine > 1 && !jp && st.land !== 'vn') for (let k = 0; k < n; k++) { const m = (us[k] + us[k + 1]) / 2, q = (us[k + 1] - us[k]) * 0.5 - rad; w.use(st.line); for (const s of [-1, 1]) w.block(F, m + s * q * 0.42 - 0.05, m + s * q * 0.42 + 0.05, r.y1 - bh, r.y1, rad * 0.75 + 0.02, rad * 0.7); w.use(st.beam2).block(F, m - q * 0.34, m + q * 0.34, r.y1 - bh * 0.8, r.y1 - bh * 0.2, rad * 0.75 + 0.02, rad * 0.7); }
    const yf = r.y1 - bh * (two ? 2.5 : 1); for (let k = 0; k < n; k++) { const q = how(i, k, n); if (q) fill(w, F, us[k] + rad * 0.6, us[k + 1] - rad * 0.6, r.y0, yf, q, st); }
    // brackets, and the wall behind them up to the rafters
    w.use(jp ? st.wall : st.line).wall(F, [[-half, r.y1], [half, r.y1], [half, r.y1 + dg + 0.45], [-half, r.y1 + dg + 0.45]], [], -0.04); w.use(st.beam).block(F, -half - 0.2, half + 0.2, r.y1, r.y1 + 0.1, rad * 1.1, -0.1);
    if (set && w.fine) { const sets = w.fine > 1 ? Math.min(st.sets, r.A > 24 ? 1 : 3) : Math.min(st.sets, 1); for (let k = 0; k < n; k++) for (let j = 0; j <= sets; j++) w.put(set, F, mix(us[k], us[k + 1], j / (sets + 1)), r.y1 + 0.1, 0); }
  });
  return r.y1 + dg;
}

/** The whole hall. Answers its height. */
export function hall(w: Work, H: Hall): number {
  const { C, a, b } = H, st = Math.min(a, b) > 9 && H.st.cover.row ? { ...H.st, cover: { ...H.st.cover, row: H.st.cover.row * clamp(Math.min(a, b) / 9, 1, 1.5) } } : H.st, // great halls have great tiles
    jp = st.land === 'jp' || st.land === 'shinto', depth = Math.min(a, b), roofs = H.roofs ?? 1, upper = H.upper ?? false, storeys = Math.max(roofs, upper ? 2 : 1);
  // how tall the posts are follows from the depth they span, how deep the eaves from the posts
  let ph = H.posts ?? clamp(1.7 + depth * 0.36, 2.5, 8.5) * st.tall; if (H.top && !H.posts) ph = clamp(H.top * (storeys > 1 ? 0.3 : 0.38), 2.4, ph * 1.5);
  const over = clamp(ph * st.over, 0.55, depth * 0.42), A = a - over, B = b - over, bay = clamp(ph * 1.02, 2.2, 5.6), fl = st.floor, base = H.terrace ?? st.terrace, y0 = base + fl, rad = clamp(ph * 0.047, 0.12, 0.42), gate = H.gate;
  // below: a terrace, or a low mound and a wooden floor on short posts
  const out = jp ? over * 0.72 : over * 0.86, TA = A + out, TB = B + out, deck = faces(C, TA, TB, 0);
  if (base > 0.06) { const ring = deckRing(C, fl ? A + over * 0.5 : TA, fl ? B + over * 0.5 : TB); w.use(st.stone2).prism(ring, -0.6, base - 0.02); w.use(st.stone); if (w.fine && base > 0.7) { w.course(ring, 0, [[0, -0.1], [0.16, -0.1], [0.16, 0.14], [0.05, 0.26], [0, 0.26]]); w.course(ring, base, [[0, -0.34], [0.05, -0.3], [0.14, -0.16], [0.14, 0], [-0.4, 0]]); } else w.course(ring, base, [[0, -0.16], [0.08, -0.16], [0.08, 0], [-0.4, 0]]); }
  const bf = posts(A, bay), bs = posts(B, bay, false), mid = bf[Math.ceil((bf.length - 1) / 2)], hwS = Math.max(1.1, mid * (bf.length > 6 && !jp ? 2.1 : 1.05)), backS = H.plainBack || gate ? 0 : Math.min(hwS, 1.6);
  if (fl > 0.1) { // the veranda
    deck.forEach((F, i) => { const half = i % 2 ? TB : TA, hw = i % 2 ? B : A, n = Math.max(2, Math.round((2 * half) / 1.9)); w.use(st.beam).block(F, -half, half, y0 - 0.24, y0 - 0.02, 0.03, -0.3); if (w.fine) for (let k = 0; k <= n; k++) { const u = mix(-half + 0.12, half - 0.12, k / n); beam(w, F, u - 0.08, u + 0.08, 0, y0 - 0.2, -0.06, -0.22); } w.use(look(PANE, '#201d1a')).wall(faces(C, A, B, 0)[i], [[-hw, 0], [hw, 0], [hw, y0 - 0.2], [-hw, y0 - 0.2]]); });
    w.use(st.post).lid([deckRing(C, TA, TB)], y0); }
  deck.forEach((F, i) => {
    const half = i % 2 ? TB : TA, gap = i === 0 || (i === 2 && gate) ? hwS : i === 2 ? backS : 0;
    if (y0 > 0.12 && gap && !H.level) { if (fl > 0.1) stair(w, F, gap, y0, st.post, st.beam); else stair(w, F, gap, y0, st.stone, st.stone, y0 > 0.8 && st.land === 'cn' && i === 0 ? st.stone : undefined); }
    if (st.rail !== 'none' && y0 > 0.55 && w.fine) { const G = F.move(0, 0, -0.16), wood = st.rail === 'wood', R = (u0: number, u1: number): void => railing(w, G, u0, u1, y0, wood ? 'wood' : 'stone', wood ? st.post : st.stone, wood ? 0.8 : 1.05); if (gap) { R(-half + 0.16, -gap - 0.2); R(gap + 0.2, half - 0.16); } else R(-half + 0.16, half - 0.16); }
  });
  w.use(DARK).lid([deckRing(C, A - 0.05, B - 0.05)], y0 + 0.02);
  // the box of posts, and the roof on it
  const dg = ph * st.brackets, how = (s: number, k: number, n: number): Fill | null => { const m = Math.abs(k - (n - 1) / 2); if (gate) return s % 2 ? st.side : m < Math.max(1, n * 0.21) ? 'open' : st.ends; if (s === 0) return m < Math.max(0.6, n * 0.31) ? st.front : st.ends; if (s === 2) return m < 0.6 && !H.plainBack ? st.front : st.back; return n > 2 && (s === 1 ? k === 0 : k === n - 1) ? st.ends : st.side; };
  const cv = (ov: number, rise: number, D0: number, sag: number, lift: number): Curve => ({ rise, D0, sag, lift: lift * ov, reach: clamp(D0 * 0.95, 1.5, a * 0.7), push: lift > 0.1 ? ov * 0.12 : 0, fade: Math.max(ov * 2.6, 2) }), T = st.cover.thick + (st.cover.each ? st.cover.beam : 0), eave = (tp: number, c: Curve, ov: number): number => tp + 0.12 - steep(c, ov) + T;
  let top = frame(w, C, { A, B, y0, y1: y0 + ph, bayF: bf, bayS: bs }, st, over, rad, how, dg), a1 = a, b1 = b; if (gate) { w.use(st.beam).lid([deckRing(C, A, B)], y0 + ph - 0.05, false); w.use(st.door); const N = bf.length - 1, mid = bf[(N + 1) / 2 + Math.ceil(Math.max(1, N * 0.21) - 1)] ?? A; for (const e of [-1, 1]) { const p = C.at(e * mid - 0.05, y0, 0), p2 = C.at(e * mid + 0.05, y0, 0), F = new Face((e > 0 ? p : p2)[0], (e > 0 ? p : p2)[2], C.uz * -e, C.ux * e, 0), B2 = e > 0 ? p2 : p; w.wall(F, [[-B, y0], [B, y0], [B, y0 + ph], [-B, y0 + ph]]); w.wall(new Face(B2[0], B2[2], C.uz * e, -C.ux * e, 0), [[-B, y0], [B, y0], [B, y0 + ph], [-B, y0 + ph]]); } }
  for (let q = 1; q < storeys; q++) { // a skirt of roof, and the walls go on up behind it
    const g = clamp(depth * 0.14, 0.5, 3.2) * (upper ? 0.35 : 1), inset = over + g, c = cv(over, inset * st.pitch * 0.72, inset, 0.18, st.lift), t1 = cover(w, C, a1, b1, eave(top, c, over), { form: 'skirt', over, curve: c, cover: st.cover, dress: { ...st.dress, beasts: Math.min(3, st.dress.beasts) }, inset });
    w.use(st.dress.ridge).course(deckRing(C, a1 - inset + 0.12, b1 - inset + 0.12), t1 - 0.05, [[0.12, -0.12], [0.12, 0.26], [-0.2, 0.3]]);
    a1 -= g; b1 -= g; const A1 = a1 - over, B1 = b1 - over, h2 = upper ? ph * 0.78 : ph * 0.36; let yb = t1 + 0.1;
    if (upper) { yb += 0.35; w.use(st.beam).course(deckRing(C, A1 + 0.95, B1 + 0.95), yb, [[-1.0, -0.5], [-0.55, -0.3], [0, -0.22], [0, 0], [-1.1, 0]]); faces(C, A1 + 0.9, B1 + 0.9, 0).forEach((F, i) => { const e = (i % 2 ? B1 : A1) + 0.85; railing(w, F, -e, e, yb, 'wood', st.post, 0.85); }); }
    top = frame(w, C, { A: A1, B: B1, y0: yb, y1: yb + h2, bayF: posts(A1, bay), bayS: posts(B1, bay, false) }, st, over, rad * 0.9, (s, k, n) => (upper ? (Math.abs(k - (n - 1) / 2) < 0.6 ? st.front : jp ? (s % 2 ? 'panel' : 'slats') : 'lattice') : jp ? 'panel' : 'planks'), dg);
  }
  const D0 = Math.min(b1, a1), c = cv(over, b1 * st.pitch, b1, st.sag, st.lift), ey = eave(top, c, over), inset = clamp(D0 * (jp ? 0.42 : 0.4), over * 1.02, D0 * 0.66); if (H.top) { const room = H.top - ey - st.dress.main[1]; if (room > b1 * 0.35 && room < b1 * 1.3) c.rise = room; }
  const dress: Dress = { ...st.dress, endSize: st.dress.endSize * clamp(b1 * 0.17, 0.7, 2.7), main: [st.dress.main[0], st.dress.main[1] * clamp(b1 * 0.12, 0.7, 1.7)], bend: st.dress.bend * b1 }, peak = cover(w, C, a1, b1, ey, { form: st.form, over, curve: c, cover: st.cover, dress, inset, verge: clamp(over * 0.4, 0.3, 1) });
  if (H.porch) porch(w, C, b1, ey, c, st, over, y0, rad, Math.min(a * 0.42, mid * (bf.length > 4 ? 3 : 1.3)), H.kara ?? false);
  if (H.chidori) dormer(w, C, b1, ey, c, st, clamp(a1 * 0.24, 1.6, 4.5));
  return peak;
}

/** The roof runs on over the stairs, on posts of its own; its front straight, or bent like a bow. */
function porch(w: Work, C: Face, b: number, ey: number, c: Curve, st: Style, over: number, y0: number, rad: number, hw: number, kara: boolean): void {
  const run = clamp(over * 1.1, 1.4, 3.6), up0 = steep(c, 0.6) / 0.6, drop = run * Math.min(0.42, up0 * 0.8), F = C.move(0, ey - C.y - drop, b + run - 0.5);
  if (!kara) {
    const cu: Curve = { rise: steep(c, 0.5) + drop, D0: run + 0.55, sag: 0.15, lift: 0, reach: 1, push: 0, fade: 1 }; slope(w, { F, hw, k: 0, D: run + 0.55 }, cu, st.cover, run); w.use(st.dress.board);
    for (const e of [-1, 1]) { const q = (o: number, y: number, k: number): P3 => F.at(e * (hw + 0.06) - e * k, y, o), side = (k: number): P3[] => [q(0.05, -0.34, k), q(-cu.D0, cu.rise - 0.34, k), q(-cu.D0, cu.rise + 0.12, k), q(0.05, 0.12, k)], s = side(0), t = side(0.14); w.flat(e > 0 ? s : [...s].reverse()); w.flat(e > 0 ? [...t].reverse() : t); }
  } else { // the bowed gable: a flat S from each side up to the middle, run straight back into the slope
    const hy = hw * 0.36, n = w.fine > 1 ? 20 : 8, f = (u: number): number => { const t = Math.abs(u) / hw; return hy * (0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, t * 1.12))) + 0.84 * hy * Math.max(0, t - 0.86); }, back = run + 1.6 + hy / Math.max(0.3, up0), y1 = -0.1 + drop * 0.55, T = 0.42, us = Array.from({ length: n + 1 }, (_, i) => -hw + (2 * hw * i) / n), P = (u: number, o: number, d = 0): P3 => F.at(u, y1 + f(u) - d, o), nn = (u: number): P3 => { const s = (f(u + 0.05) - f(u - 0.05)) / 0.1, l = Math.hypot(1, s); return [(-s * F.ux) / l, 1 / l, (-s * F.uz) / l]; };
    for (let i = 0; i < n; i++) { const p = us[i], q = us[i + 1]; w.use(st.cover.tile).soft([P(p, 0.1), P(q, 0.1), P(q, -back), P(p, -back)], [nn(p), nn(q), nn(q), nn(p)], [p + 900, q + 900, q + 900, p + 900]); w.use(st.dress.board).flat([P(p, 0.12, T), P(q, 0.12, T), P(q, 0.12), P(p, 0.12)]); w.use(st.cover.under).flat([P(p, -back, T), P(q, -back, T), P(q, 0.12, T), P(p, 0.12, T)]); }
    w.use(st.dress.board); for (const e of [-1, 1]) { const q = [P(e * hw, 0.12, T), P(e * hw, -back, T), P(e * hw, -back), P(e * hw, 0.12)]; w.flat(e > 0 ? q : [...q].reverse()); }
    w.use(st.dress.ridge).block(F, -0.24, 0.24, y1 + hy - 0.05, y1 + hy + 0.42, 0.2, -back + 0.6); w.use(st.dress.pendant ?? st.dress.board); slab(w, F, [[-0.9, 0], [-0.5, -0.35], [0, -0.75], [0.5, -0.35], [0.9, 0], [0.4, 0.12], [-0.4, 0.12]], 0.12, 0, y1 + hy - 0.45, 0.16, clamp(hw * 0.3, 0.5, 1.2));
  }
  const by = ey - drop - st.cover.thick - st.cover.beam - 0.05, n = hw > 2.6 ? 3 : 1, pr = rad * 0.95, G = C.move(0, -C.y, b + run - 1.5);
  for (let i = 0; i <= n; i++) { const u = mix(-hw + 0.6, hw - 0.6, i / n); w.use(st.post); beam(w, G, u - pr, u + pr, 0.1, by - 0.35, pr, -pr); w.use(st.stone).block(G, u - pr * 1.7, u + pr * 1.7, -0.2, 0.14, pr * 1.7, -pr * 1.7); if (w.fine) { w.use(st.bracket2); beam(w, G, u - pr * 2.6, u + pr * 2.6, by - 0.62, by - 0.4, pr * 0.9, -pr * 0.9); } }
  w.use(st.beam); beam(w, G, -hw + 0.1, hw - 0.1, by - 0.38, by + 0.02, pr * 0.9, -pr * 0.9); beam(w, G, -hw + 0.6, hw - 0.6, y0 + (by - y0) * 0.7, y0 + (by - y0) * 0.7 + 0.24, pr * 0.7, -pr * 0.7);
}
/** A gable with no room behind it, set on the front slope to give it a middle. */
function dormer(w: Work, C: Face, b: number, ey: number, c: Curve, st: Style, hw: number): void {
  const d0 = b * 0.34, y = ey + steep(c, d0), rise = hw * 0.72, F = C.move(0, y - C.y, b - d0), th = 0.32, n = 5; let back = d0; while (back < b * 0.97 && ey + steep(c, back) < y + rise) back += 0.1; const deep = back - d0 + 0.3;
  for (const e of [-1, 1]) for (let i = 0; i < n; i++) { const f = (t: number): P2 => [e * hw * (1 - t), rise * (0.72 * t + 0.28 * t * t)], p = f(i / n), q = f((i + 1) / n), P = (v: P2, o: number, dn = 0): P3 => F.at(v[0], v[1] - dn, o), top: P3[] = [P(p, 0.35), P(p, -deep), P(q, -deep), P(q, 0.35)], bd: P3[] = [P(p, 0.38, th), P(p, 0.38), P(q, 0.38), P(q, 0.38, th)], arc = (v: P3): number => (v[0] - F.x) * -F.uz + (v[2] - F.z) * F.ux + 500; w.use(st.cover.tile).flat(e > 0 ? top : [...top].reverse(), arc); w.use(st.dress.board).flat(e < 0 ? [...bd].reverse() : bd); }
  w.use(st.dress.gable).wall(F, [[-hw * 0.94, 0], [hw * 0.94, 0], [0, rise * 0.96]], [], -0.05); w.use(st.dress.ridge).block(F, -0.2, 0.2, rise - 0.05, rise + 0.38, 0.42, -deep); w.use(st.dress.pendant ?? st.dress.board); slab(w, F, [[-0.35, 0], [-0.42, -0.5], [0, -1], [0.42, -0.5], [0.35, 0]], 0.1, 0, rise - 0.25, 0.44, clamp(hw * 0.3, 0.4, 1));
}

const side = (x: number, z: number, a: number, r: number, y = 0): Face => new Face(x + r * Math.cos(a), z + r * Math.sin(a), Math.sin(a), -Math.cos(a), y);
export interface Pagoda { H?: number; /** of brick, else of timber */ brick?: Look; trim?: Look; spire: 'rings' | 'gourd' | 'lotus'; base?: number; /** the last eave against the first */ shrink?: number; /** no windows above */ blind?: boolean; /** many eaves close over each other on a tall first storey */ dense?: boolean }
/** A pagoda: storeys that narrow, each with its own roof. `n` sides, half width of the first eave r. Answers its height. */
export function pagoda(w: Work, x: number, z: number, turn: number, n: number, r: number, storeys: number, st: Style, o: Pagoda): number {
  const masonry = !!o.brick, k = Math.tan(Math.PI / n), base = o.base ?? 0.9, H0 = o.H ?? r * (n === 4 ? 5.6 : 6.2), spireH = o.spire === 'rings' ? H0 * 0.29 : H0 * 0.11, bodyH = H0 - spireH - base, shrink = o.shrink ?? 0.64, ov = masonry ? r * 0.2 : r * 0.4;
  const ringOf = (R: number): P2[] => Array.from({ length: n }, (_, i): P2 => { const a = turn + Math.PI / n - (i * TAU) / n, q = R / Math.cos(Math.PI / n); return [x + q * Math.cos(a), z + q * Math.sin(a)]; }), rb = r * (masonry ? 1.08 : 0.86);
  { const g = ringOf(rb); w.use(st.stone2).prism(g, -0.5, base); w.use(st.stone).course(g, base, [[0, -0.2], [0.1, -0.16], [0.1, 0], [-0.3, 0]]); stair(w, side(x, z, turn, rb), Math.min(r * 0.3, 1.5), base, st.stone, st.stone); }
  // storeys get lower as they get narrower
  const hs = Array.from({ length: storeys }, (_, i) => (o.dense ? (i ? 0.34 : 2.4) : 1 - 0.34 * (storeys > 1 ? i / (storeys - 1) : 0) + (i ? 0 : 0.3))), sum = hs.reduce((p, q) => p + q, 0) + (o.dense ? 0.5 : 0.55), wide = (i: number): number => r * mix(1, shrink, (i / Math.max(1, storeys - 1)) ** (o.dense ? 2.2 : masonry ? 1.2 : 1)); let y = base;
  for (let i = 0; i < storeys; i++) {
    const R = wide(i), wall = R - ov, h = (bodyH * hs[i]) / sum, last = i === storeys - 1, wallH = masonry ? h * 0.78 : h * (i ? 0.46 : 0.6), eH = masonry ? Math.min(h * 0.16, 0.7) : h * 0.12, inset = last ? R : Math.max(ov * 1.05, R - wide(i + 1) + ov);
    if (masonry) for (let s = 0; s < n; s++) {
      const F = side(x, z, turn - (s * TAU) / n, wall, y), hw = wall * k, main = n === 4 || s % 2 === 0, dw = Math.min(hw * 0.32, 0.75), dh = Math.min(wallH * 0.66, dw * 3.2), y1 = i ? wallH * 0.2 : 0.12, open = main && !(o.blind && i) && h > 1.6 && (i > 0 || s === 0), arch: P2[] = [[-dw, y1], ...Array.from({ length: 7 }, (_, q): P2 => { const g = Math.PI * (1 - q / 6); return [dw * Math.cos(g), y1 + dh - dw + dw * Math.sin(g)]; }), [dw, y1]];
      w.use(o.brick!).wall(F, [[-hw, 0], [hw, 0], [hw, wallH + eH * 2], [-hw, wallH + eH * 2]], open && w.fine ? [arch] : []); const tr = o.trim ?? st.stone;
      if (open && w.fine) { w.reveal(F, arch, 0, -0.5, 0, true); w.use(DARK).wall(F, arch, [], -0.45); w.use(tr).sweep(F, arch, [[0.14, 0], [0.14, 0.05], [0, 0.05], [0, -0.1]]); if (i && w.fine > 1) railing(w, F.move(0, 0, 0.04), -dw, dw, y1, 'wood', tr, 0.5); }
      else if (w.fine > 1 && h > 1.6) { w.use(tr).block(F, -hw * 0.4, hw * 0.4, wallH * 0.3, wallH * 0.66, 0.05, 0); w.use(o.brick!).block(F, -hw * 0.32, hw * 0.32, wallH * 0.34, wallH * 0.62, 0.07, 0); }
      w.use(tr); if (w.fine) { for (const e of [-1, 1]) w.block(F, e > 0 ? hw - 0.16 : -hw - 0.02, e > 0 ? hw + 0.02 : -hw + 0.16, 0, wallH, 0.08, 0); w.block(F, -hw, hw, wallH * 0.94, wallH, 0.08, 0); const m = Math.max(2, Math.round((2 * hw) / 0.85)); if (w.fine > 1) for (let q = 0; q <= m; q++) { const u = mix(-hw, hw, q / m); w.block(F, u - 0.12, u + 0.12, wallH, wallH + eH * 0.5, 0.18, 0); w.block(F, u - 0.24, u + 0.24, wallH + eH * 0.5, wallH + eH, 0.34, 0); } }
    } else if (n === 4) {
      const G = new Face(x, z, Math.sin(turn), -Math.cos(turn), 0), us = posts(wall, Math.max(1.2, wall * 0.68)), g = 0.42 * clamp(r / 5, 0.6, 1.4); let yb = y; if (i) { yb += 0.12; w.use(st.beam).course(deckRing(G, wall + g, wall + g), yb, [[-0.4, -0.2], [0, -0.14], [0, 0], [-0.5, 0]]); if (w.fine) for (const F of faces(G, wall + g, wall + g)) railing(w, F, -wall - g, wall + g, yb, 'wood', st.post, wallH * 0.32); }
      frame(w, G, { A: wall, B: wall, y0: yb, y1: y + wallH, bayF: us, bayS: us }, st, ov, clamp(r * 0.028, 0.09, 0.2), (_s, q, m) => (Math.abs(q - (m - 1) / 2) < 0.6 ? 'planks' : i ? 'panel' : 'slats'), eH + h * 0.1);
    } else for (let s = 0; s < n; s++) {
      const a = turn - (s * TAU) / n, F = side(x, z, a, wall, y), hw = wall * k; post(w, F.at(-hw, 0, 0), 0.16, wallH, st); fill(w, F, -hw + 0.1, hw - 0.1, 0, wallH * 0.88, s % 2 ? 'lattice' : 'doors', st); w.use(st.beam).block(F, -hw, hw, wallH * 0.88, wallH, 0.12, -0.1); w.use(st.line).wall(F, [[-hw, wallH], [hw, wallH], [hw, wallH + eH * 2 + 0.4], [-hw, wallH + eH * 2 + 0.4]]);
      if (w.fine) { const q = brackets(w, eH + h * 0.08, ov * 0.3, st), m = Math.max(2, Math.round((2 * hw) / 1.1)); for (let j = 0; j <= m; j++) w.put(q, F, mix(-hw, hw, j / m), wallH, 0); if (i) { const G = side(x, z, a, wall + 0.7, y), g = (wall + 0.7) * k; w.use(st.beam).block(G, -g, g, -0.15, 0.02, 0.04, -0.8); railing(w, G, -g, g, 0.02, 'wood', st.post, 0.85); } }
    }
    const c: Curve = { rise: last ? R * (masonry ? 0.85 : 0.75) : inset * (masonry ? 0.5 : 0.45), D0: inset, sag: last ? 0.42 : 0.15, lift: st.lift * ov * (masonry ? 0.8 : 1), reach: R * k * 0.95, push: ov * 0.12, fade: ov * 2 }, cov: Cover = masonry ? { ...st.cover, each: 0, thick: 0.2 } : { ...st.cover, thick: st.cover.thick * 0.8, beam: 0.1, each: 0.3 };
    const tp = tent(w, x, z, y + wallH + eH + (masonry ? 0.2 : h * 0.1 + 0.3) - steep(c, ov) + 0.05, n, turn, R, { curve: c, cover: cov, over: ov, inset, dress: { ...st.dress, hip: [st.dress.hip[0] * 0.75, st.dress.hip[1] * 0.7], curl: st.dress.curl * 0.6, beasts: 0 } });
    y = last ? tp : tp - 0.02; if (last) spire(w, x, y, z, Math.max(H0 - y, spireH * 0.7), o.spire, r);
  }
  return H0;
}
/** The gate of a shrine: two posts that lean in, a bar through them, a heavier one on top that lifts at its ends. `h` to the top. */
export function torii(w: Work, F: Face, h: number, post: Look, top: Look): void {
  const g = h * 0.42, r = h * 0.045, n = w.fine > 1 ? 14 : 7, m = w.fine > 1 ? 10 : 4; for (const e of [-1, 1]) { const p = F.at(e * g, 0, 0); w.use(look(STONE, '#a9a69c', 0)).lathe(p[0], F.y - 0.2, p[2], [[r * 1.7, 0], [r * 1.7, 0.4], [r * 1.2, 0.5]], n, { flat: false }); w.use(post); const q = F.at(e * g * 0.9, h * 0.9, 0); w.tube([[p[0], F.y, p[2]], q], r, n); }
  w.use(post); beam(w, F, -g * 1.24, g * 1.24, h * 0.68, h * 0.75, r * 0.6, -r * 0.6); if (w.fine) beam(w, F, -r * 0.8, r * 0.8, h * 0.75, h * 0.87, r * 0.5, -r * 0.5);
  const L = g * 1.5, up = (u: number): number => h * 0.07 * (Math.abs(u) / L) ** 2.2, bar = (l: Look, y0: number, y1: number, d: number, k: number): void => { w.use(l); for (let i = 0; i < m; i++) { const u0 = mix(-L * k, L * k, i / m), u1 = mix(-L * k, L * k, (i + 1) / m), P = (u: number, y: number, o: number): P3 => F.at(u, y + up(u), o); w.flat([P(u0, y0, d), P(u1, y0, d), P(u1, y1, d), P(u0, y1, d)]); w.flat([P(u1, y0, -d), P(u0, y0, -d), P(u0, y1, -d), P(u1, y1, -d)]); w.flat([P(u0, y1, d), P(u1, y1, d), P(u1, y1, -d), P(u0, y1, -d)]); w.flat([P(u0, y0, -d), P(u1, y0, -d), P(u1, y0, d), P(u0, y0, d)]); if (!i) w.flat([P(u0, y0, -d), P(u0, y0, d), P(u0, y1, d), P(u0, y1, -d)]); if (i === m - 1) w.flat([P(u1, y0, d), P(u1, y0, -d), P(u1, y1, -d), P(u1, y1, d)]); } };
  bar(post, h * 0.87, h * 0.93, r * 0.8, 0.95); bar(top, h * 0.93, h, r * 1.25, 1);
}
/** The mast on a pagoda: nine rings and a flame, a gourd, a lotus. */
export function spire(w: Work, x: number, y: number, z: number, h: number, kind: Pagoda['spire'], r: number): void {
  const s = w.fine > 1 ? 14 : 7;
  if (kind === 'rings') {
    const q = Math.min(r * 0.13, h * 0.09), n = w.fine ? 9 : 5; w.use(look(METAL, '#5d6b5f')); beam(w, new Face(x, z, 1, 0, y - 0.35), -q * 1.3, q * 1.3, 0, 0.35 + q * 0.9, q * 1.3, -q * 1.3); w.lathe(x, y + q * 0.9, z, [[q * 1.05, 0], [q, q * 0.5], [q * 0.5, q * 0.95], [q * 0.3, q], [q * 0.7, q * 1.3], [q * 0.2, q * 1.45]], s); w.lathe(x, y, z, [[0.09, 0], [0.09, h * 0.82], [0.05, h]], 6);
    for (let i = 0; i < n; i++) { const Y = y + h * mix(0.27, 0.72, i / (n - 1)), R = q * mix(1.15, 0.7, i / (n - 1)), t = h * 0.013; w.lathe(x, Y, z, [[R * 0.75, 0], [R, 0], [R, t * 1.6], [R * 0.75, t * 1.6], [R * 0.75, 0]], s); if (w.fine > 1) for (let j = 0; j < 4; j++) { const a = (j * Math.PI) / 2; w.tube([[x, Y + t * 0.8, z], [x + R * 0.8 * Math.cos(a), Y + t * 0.8, z + R * 0.8 * Math.sin(a)]], t * 0.5, 4, false); } }
    for (const a of [0, Math.PI / 2]) slab(w, new Face(x, z, Math.cos(a), Math.sin(a), 0), [[-0.5, 0], [-0.75, 0.5], [-0.35, 1.1], [0, 1.6], [0.35, 1.1], [0.75, 0.5], [0.5, 0]], 0.04, 0, y + h * 0.76, 0, h * 0.075); w.lathe(x, y + h * 0.93, z, [[0.02, -q * 0.3], [q * 0.35, 0], [q * 0.22, q * 0.4], [0, q * 0.8]], s); return;
  }
  const q = h * 0.2; w.use(kind === 'gourd' ? look(GOLD, '#b98a3a') : look(STONE, '#c9c2b2', 0)).lathe(x, y - 0.1, z, [[q * 1.3, 0], [q * 1.4, q * 0.25], [q * 0.7, q * 0.45], [q * 0.95, q * 0.9], [q * 0.9, q * 1.4], [q * 0.35, q * 1.9], [q * 0.3, q * 2.05], [q * 0.62, q * 2.5], [q * 0.5, q * 3.1], [q * 0.16, q * 3.5], [q * 0.08, q * 4.4], [0, q * 5]], s);
}

// ---- the styles ---------------------------------------------------------------------------------------------------------------------------------------
const wd = (c: string): Look => look(WOOD, c), pl = (c: string): Look => look(PLASTER, c, 5.1), rock = (c: string): Look => look(STONE, c, 0.4);
export type Tile = 'gray' | 'gold' | 'green' | 'black' | 'red' | 'bark' | 'copper' | 'orange' | 'blue';
const TILES: Record<Tile, string> = { gray: '#676862', gold: '#ad8236', green: '#466953', black: '#55585b', red: '#8d5540', bark: '#665847', copper: '#62756a', orange: '#a2643a', blue: '#3a5a72' };
export function style(land: Lands, tile: Tile, luck: (k: number) => number, rank: number): Style {
  const t = TILES[tile], shingle = tile === 'bark' || tile === 'copper', cov = (o: Partial<Cover>, timber: string): Cover => ({ tile: shingle ? look(tile === 'bark' ? WOOD : METAL, t) : look(TILE, t, 0.3), row: shingle ? 0 : 0.3, thick: shingle ? 0.42 : 0.24, edge: shingle ? wd(tile === 'bark' ? '#54463a' : '#4a3a30') : wd(timber), under: wd(timber), rafter: wd(timber), each: 0.42, beam: 0.13, ...o });
  const dress = (c: string, o: Partial<Dress>): Dress => ({ ridge: look(TILE, c, 0.5), main: [0.42, 0.62], hip: [0.32, 0.34], end: 'fish', endSize: 1, ornament: look(PLASTER, c), beasts: 0, curl: 0.3, bend: 0, board: wd('#6a3428'), gable: wd('#743b2e'), boardHigh: 0.5, ...o });
  const base = { land, pane: look(PANE, '#4a463c'), stone: rock('#bcb8ad'), stone2: rock('#a9a59a') };
  if (land === 'cn') { const glazed = tile !== 'gray' && tile !== 'black', rid = tile === 'gold' ? '#a87c33' : tile === 'green' ? '#466953' : '#5a5c58', wall = luck(31) < 0.62 ? pl('#8d4a3b') : luck(31) < 0.85 ? look(BRICK, '#8b8a83') : pl('#b98f4a'), fair = rank > 0.55;
    return { ...base, post: wd('#7a3a2d'), beam: wd('#3c574f'), beam2: wd('#3a5066'), line: wd('#80402f'), wall, foot: look(BRICK, '#8d8b84'), door: wd('#73362a'), bracket: wd('#456355'), bracket2: wd('#3f566c'), stone: fair ? look(18, '#d6d2c6', 0.5) : base.stone, stone2: fair ? look(18, '#cdc8ba', 0.5) : base.stone2,
      cover: cov({ tip: wd('#4c705e'), disc: look(PLASTER, glazed ? (tile === 'gold' ? '#b9954f' : '#5b8468') : '#7d7e78') }, '#69392c'), dress: dress(rid, { beasts: rank > 0.4 ? Math.round(3 + rank * 5) : 3, ornament: look(PLASTER, glazed ? rid : '#6b6d68'), pendant: look(GOLD, '#b08a3e'), endSize: 1.15, gable: wd('#7c4435') }), form: rank > 0.75 && luck(32) < 0.5 ? 'hip' : 'gablehip', pitch: 0.66, sag: 0.34, lift: 0.3, over: 0.42, tall: 1, sets: 3, brackets: 0.2, front: 'doors', side: 'wall', back: 'wall', ends: rank > 0.45 ? 'doors' : 'window', floor: 0, terrace: clamp(0.5 + rank * 1.5, 0.5, 2.1), rail: rank > 0.4 ? 'stone' : 'none' }; }
  if (land === 'south') return { ...base, post: wd('#76392c'), beam: wd('#73402f'), beam2: wd('#466a63'), line: wd('#a07a42'), wall: luck(31) < 0.5 ? pl('#ddd3bf') : look(BRICK, '#a26650'), foot: rock('#aaa69b'), door: wd('#7a3a30'), bracket: wd('#8f683a'), bracket2: wd('#486e64'), cover: cov({ disc: look(PLASTER, '#6f8a5a') }, '#73463a'), dress: dress('#a06c44', { end: 'swallow', endSize: 0.8, main: [0.4, 0.75], bend: 0.12, curl: 0.75, ornament: look(PLASTER, '#a05a45'), pendant: look(PLASTER, '#6c8a86'), board: pl('#c9b48c') }), form: 'gablehip', pitch: 0.6, sag: 0.32, lift: 0.36, over: 0.34, tall: 1.02, sets: 1, brackets: 0.15, front: 'doors', side: 'wall', back: 'wall', ends: 'window', floor: 0, terrace: 0.6, rail: 'none' };
  if (land === 'kr') return { ...base, post: wd('#74402f'), beam: wd('#466253'), beam2: wd('#4d7060'), line: wd('#94543a'), wall: pl('#cdb98d'), door: wd('#55705f'), pane: look(PLASTER, '#cfc7b4'), bracket: wd('#527764'), bracket2: wd('#985f42'), stone: rock('#b9b4a7'), stone2: rock('#a8a396'), cover: cov({ tip: wd('#5b8a70'), disc: look(PLASTER, '#84867f'), thick: 0.28 }, '#4e6a5c'), dress: dress('#63665f', { end: 'plain', main: [0.4, 0.7], bend: 0.05, ornament: look(PLASTER, '#7b7d76'), board: wd('#73432f'), gable: wd('#80503d'), curl: 0.1 }), form: rank < 0.15 && luck(33) < 0.6 ? 'gable' : 'gablehip', pitch: 0.7, sag: 0.32, lift: 0.26, over: 0.5, tall: 0.92, sets: 3, brackets: 0.24, front: 'doors', side: 'panel', back: 'panel', ends: 'doors', floor: 0, terrace: clamp(0.7 + rank, 0.7, 1.6), rail: 'none' };
  if (land === 'vn') return { ...base, post: wd('#50352a'), beam: wd('#58392a'), beam2: wd('#634231'), line: wd('#63402d'), wall: luck(31) < 0.6 ? pl('#c9a660') : pl('#d9d3c2'), door: wd('#583829'), bracket: wd('#583829'), bracket2: wd('#66452f'), stone: rock('#b7ac97'), stone2: look(BRICK, '#94655a'), cover: cov({ disc: look(PLASTER, '#a06c55'), row: 0.24, thick: 0.16 }, '#563b2b'), dress: dress('#a58a68', { end: 'dragon', endSize: 0.85, main: [0.36, 0.5], ornament: look(PLASTER, '#7d7766'), curl: 0.95, board: pl('#d6cab0'), gable: pl('#cdbf9f') }), form: 'gablehip', pitch: 0.74, sag: 0.12, lift: 0.42, over: 0.4, tall: 0.8, sets: 0, brackets: 0.06, front: 'doors', side: 'wall', back: 'wall', ends: luck(34) < 0.5 ? 'doors' : 'window', floor: 0, terrace: 0.55, rail: 'none' };
  const zen = luck(35) < 0.25 && land === 'jp', red = land === 'shinto' && luck(36) < 0.42, timber = red ? '#9c4e33' : ['#7a6552', '#8b7966', '#66564a'][Math.floor(luck(37) * 3)];
  return { ...base, post: wd(timber), beam: wd(timber), beam2: wd(timber), line: wd(timber), wall: pl('#dfdacc'), door: wd(red ? '#4b6354' : timber), pane: look(PANE, '#2b2824'), bracket: wd(timber), bracket2: wd(red ? '#a05c42' : '#8a7762'), stone: rock('#a9a69c'), stone2: rock('#97948a'),
    cover: cov({ tip: wd(red ? '#c9a24a' : '#cfc9b8'), disc: look(PLASTER, tile === 'gray' ? '#84867f' : '#74777a'), each: 0.36, beam: 0.12 }, timber), dress: dress(tile === 'bark' ? '#4f4439' : tile === 'copper' ? '#5f7066' : '#5b5e5f', { end: shingle ? 'plain' : 'demon', endSize: 0.85, main: [0.46, 0.75], ornament: look(PLASTER, tile === 'copper' ? '#5f7066' : '#56595b'), curl: 0, board: wd(timber), gable: luck(38) < 0.5 ? wd(timber) : pl('#d9d3c4'), pendant: wd(timber), boardHigh: 0.42 }),
    form: land === 'shinto' ? (luck(39) < 0.5 ? 'gable' : 'gablehip') : luck(39) < 0.14 ? 'hip' : 'gablehip', pitch: land === 'shinto' ? 0.8 : 0.74, sag: 0.3, lift: zen ? 0.24 : 0.13, over: 0.6, tall: 0.86, sets: zen ? 2 : 1, brackets: 0.15, front: zen ? 'planks' : luck(40) < 0.5 ? 'lattice' : 'planks', side: 'panel', back: 'panel', ends: luck(41) < 0.4 ? 'slats' : luck(41) < 0.75 ? 'lattice' : 'panel', floor: zen ? 0 : clamp(0.7 + rank * 0.7, 0.6, 1.5), terrace: zen ? 0.9 : 0.3, rail: zen ? 'none' : 'wood' };
}
