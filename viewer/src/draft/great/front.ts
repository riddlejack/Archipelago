// ANY STREET FRONT FROM ITS NUMBERS: what an open detector and the colors of many street photos told of one house (photocopy's reader), built clean. The front as it
// was seen; the other sides, which no photo shows, plain after the front's own rows. What was not measured is said in `notes`.
import type { Look } from './work';
import { BRICK, CONCRETE, METAL, PANE, PLASTER, STONE, TILE, WOOD, Face, look, mix, shade, type P2, type P3, type Work } from './work';
import { dressOf, opening, pierce } from './orders';
import { letters, type Word } from './measured';

interface Box { u0: number; u1: number; y0: number; y1: number }
export interface Read {
  /** the stretch of wall that was read */ u0: number; u1: number; wall: string; brick: boolean; /** where the shops end */ shop: number; eave: number;
  roof: { kind: 'flat' | 'pitched'; top?: number; color?: string };
  /** stripes of another color along the front */ bands?: { y0: number; y1: number; color: string }[]; glass?: string | null;
  windows: { floor: number; u: number; w: number; y0: number; y1: number }[]; frame: string | null; shutters: string | null; dormers: { u: number; w: number; y0: number; y1: number }[];
  ground: (Box & { door: boolean; color?: string; /** how lively what is behind it looks */ rough?: number; mull?: number[]; /** a roller blind that is down */ blind?: boolean })[]; pier: string;
  awnings: (Box & { color: string })[]; balconies: { u0: number; u1: number; y: number; color: string }[]; boards: (Box & { color: string })[]; signs: (Box & { color: string; ground: string; word?: Word })[];
  /** the house on the map, in the front's own frame, left to right from outside */ outline: P2[]; notes: string[];
}
const lum = (c: string): number => (parseInt(c.slice(1, 3), 16) * 2 + parseInt(c.slice(3, 5), 16) * 5 + parseInt(c.slice(5, 7), 16)) / 8;

export function front(w: Work, F: Face, h: Read): void {
  const { u0, u1, shop, eave } = h, wall = look(h.brick ? BRICK : PLASTER, h.wall), pale = lum(h.wall) > 150, trim = h.frame ?? (pale ? '#cfcabd' : '#d9d4c8'), stone = look(STONE, trim), light = '#e6e3da', tint = (c?: string | null): Look => { if (!c) return look(PANE, '#303a42'); const k = Math.min(0.8, 78 / Math.max(lum(c), 30)); return look(PANE, '#' + [1, 3, 5].map((i) => Math.round(parseInt(c.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')); }, dress = dressOf(stone, light, '#2c2d2f', tint(h.glass));
  // ---- the front over the shops
  const set = h.windows.map((q) => { const H = q.y1 - q.y0, framed = !!h.frame, aw = framed ? 0.13 : 0, W = q.w - 2 * aw, high = H - (framed ? aw : 0) - 0.07;
    const o = opening(w, { w: W, h: high, head: 'flat', frame: framed ? 'plain' : 'none', aw: aw || 0.05, p: 0.03, top: 'none', sill: 'sill', deep: 0.16, fill: W > 1.9 ? 'glazed' : 'casement', cols: Math.max(1, Math.round(W / 0.62)), rows: high > 1.9 ? 2 : 1 }, dress); return { u: q.u, y: q.y0 + 0.07, o }; });
  if (eave > shop + 0.05) pierce(w, F, u0, u1, shop, eave, set, wall);
  for (const b of h.bands ?? []) { const cap = b.y1 > eave - 0.4; w.use(look(h.brick ? STONE : PLASTER, b.color)); w.block(F, u0, u1, b.y0, b.y1 + (cap ? 0.34 : 0), cap ? 0.1 : 0.04, 0); if (cap) w.string(F, u0, u1, b.y1 + 0.1, [[0.1, 0], [0.32, 0.12], [0.34, 0.3], [0, 0.32]]); }
  if (h.shutters) { const l = look(WOOD, h.shutters); for (const q of h.windows) { const s = Math.min(q.w / 2, 0.62); if (q.w > 2) continue; for (const e of [-1, 1]) { const a = e < 0 ? q.u - q.w / 2 - s - 0.03 : q.u + q.w / 2 + 0.03; if (a < u0 || a + s > u1) continue; w.use(l).block(F, a, a + s, q.y0 + 0.05, q.y1, 0.05, 0); const n = Math.max(4, Math.round((q.y1 - q.y0) / 0.16)); w.use(shade(l, 0.86)); for (let i = 1; i < n; i++) { const y = mix(q.y0 + 0.1, q.y1 - 0.05, i / n); w.block(F, a + 0.06, a + s - 0.06, y, y + 0.03, 0.062, 0.05); } } } }
  for (const b of h.balconies) { const out = 0.95, l = look(CONCRETE, h.wall), iron = look(METAL, lum(b.color) > 60 ? b.color : '#2c2d2f'); w.use(l).block(F, b.u0, b.u1, b.y - 0.16, b.y, out, 0); w.use(iron); w.block(F, b.u0, b.u1, b.y + 0.95, b.y + 1, out - 0.03, out - 0.08); w.block(F, b.u0, b.u1, b.y + 0.08, b.y + 0.11, out - 0.03, out - 0.07);
    const n = Math.max(3, Math.round((b.u1 - b.u0) / 0.13)); for (let i = 0; i <= n; i++) { const u = mix(b.u0 + 0.02, b.u1 - 0.02, i / n); w.block(F, u - 0.009, u + 0.009, b.y, b.y + 0.96, out - 0.04, out - 0.06); }
    for (const u of [b.u0 + 0.02, b.u1 - 0.02]) { w.block(F, u - 0.02, u + 0.02, b.y + 0.95, b.y + 1, out - 0.03, 0); for (let o = 0.12; o < out - 0.1; o += 0.13) w.block(F, u - 0.009, u + 0.009, b.y, b.y + 0.96, o + 0.018, o); } }
  // ---- the ground floor: a hole where a photo shows one
  const base = look(h.brick && h.pier === h.wall ? BRICK : PLASTER, h.pier), ops = [...h.ground].sort((a, b) => a.u0 - b.u0), edge: P2[] = [[u0, 0]], holes: P2[][] = [], top = Math.min(shop, eave);
  for (const o of ops) if (o.y0 < 0.12) edge.push([o.u0, 0], [o.u0, o.y1], [o.u1, o.y1], [o.u1, 0]); else holes.push([[o.u0, o.y0], [o.u0, o.y1], [o.u1, o.y1], [o.u1, o.y0]]);
  edge.push([u1, 0], [u1, top], [u0, top]); w.use(base).wall(F, edge, holes);
  for (const o of ops) { const W = o.u1 - o.u0, y0 = o.y0 < 0.12 ? 0 : o.y0, H = o.y1 - y0, G = F.move(o.u0, y0), z = -0.24, on = y0 === 0, line: P2[] = [[0, 0], [0, H], [W, H], [W, 0]], frame = look(METAL, lum(h.pier) > 110 ? '#33363a' : '#c9c8c2'), bar = (a: number, b: number, c: number, d: number, t = 0.05): void => { w.block(G, a, b, c, d, z + t, z); }; w.use(base).sweep(G, line, [[0, 0], [0, z]], !on);
    if (o.blind) { const n = Math.max(6, Math.round(H / 0.1)); w.use(look(METAL, o.color ?? '#9a9a98')); for (let i = 0; i < n; i++) w.block(G, 0, W, (H * i) / n, (H * (i + 1)) / n, z + 0.05, z, -0.0, false); continue; }
    const leaf = o.door && W < 1.7 && (o.rough ?? 99) < 26 && o.color; w.use(leaf ? look(WOOD, o.color!) : tint(o.color)).wall(G, [[0, 0], [W, 0], [W, H], [0, H]], [], z); w.use(leaf ? shade(look(WOOD, o.color!), 0.8) : frame); const f = 0.055; bar(0, f, 0, H); bar(W - f, W, 0, H); bar(0, W, H - f, H); bar(0, W, 0, on ? 0.12 : f);
    if (leaf) { for (const [a, b] of [[0.12, 0.46], [0.54, 0.9]]) w.sweep(G, [[W * 0.18, H * a], [W * 0.18, H * b], [W * 0.82, H * b], [W * 0.82, H * a]], [[0, z + 0.03], [0.04, z + 0.03], [0.05, z]], true); w.use(look(METAL, '#b9bcbd')).block(G, W * 0.88, W * 0.88 + 0.03, H * 0.42, H * 0.5, z + 0.09, z); continue; }
    const m = (o.mull ?? []).map((u) => u - o.u0).filter((u) => u > 0.3 && u < W - 0.3), n = Math.max(1, Math.round(W / 1.7)), at = m.length ? m : Array.from({ length: n - 1 }, (_, i) => ((i + 1) * W) / n); w.use(frame); for (const u of at) bar(u - 0.03, u + 0.03, 0, H); if (H > 2.5) bar(0, W, 2.15, 2.21);
    if (o.door) w.use(look(METAL, '#b9bcbd')).tube([G.at(Math.min(W, 1.1) - 0.16, 0.85, z + 0.1), G.at(Math.min(W, 1.1) - 0.16, 1.35, z + 0.1)], 0.015, 6); }
  // a course where the shops end
  if (eave > shop + 0.6) w.use(shade(base, 0.95)).string(F, u0, u1, top - 0.07, [[0, 0], [0.06, 0.02], [0.06, 0.09], [0, 0.12]]);
  for (const b of h.boards) if (b.u1 - b.u0 > 0.4) w.use(look(METAL, b.color)).block(F, b.u0, b.u1, b.y0, b.y1, 0.09, 0);
  for (const q of h.signs) if (q.word) { const on = h.boards.some((b) => b.u0 < (q.u0 + q.u1) / 2 && b.u1 > (q.u0 + q.u1) / 2 && b.y0 < q.y1 && b.y1 > q.y0) ? 0.09 : 0; if (!on) { const c = q.ground; w.use(look(METAL, c)).block(F, q.u0 - 0.1, q.u1 + 0.1, q.y0 - 0.08, q.y1 + 0.08, 0.06, 0); } letters(w, F, q.word, q.u0, q.u1, q.y0, q.y1, on || 0.06, 0.03, look(METAL, q.color)); }
  for (const a of h.awnings) { const cloth = look(PLASTER, a.color), r = 1.1, y1 = a.y1, y0 = Math.max(a.y0 + 0.12, Math.min(a.y1 - 0.3, a.y0 + 0.2)); w.use(cloth); w.flat([F.at(a.u0, y0, r), F.at(a.u1, y0, r), F.at(a.u1, y1, 0.1), F.at(a.u0, y1, 0.1)]); w.flat([F.at(a.u1, y0 - 0.012, r), F.at(a.u0, y0 - 0.012, r), F.at(a.u0, y1 - 0.012, 0.1), F.at(a.u1, y1 - 0.012, 0.1)]); w.block(F, a.u0, a.u1, y0 - 0.2, y0, r + 0.012, r);
    for (const u of [a.u0, a.u1]) { const q = [F.at(u, y0, r), F.at(u, y1, 0.1), F.at(u, y0, 0.1)]; w.cap(q); w.cap([...q].reverse()); } }
  // ---- the rest of the house, as the map has its outline
  const R = h.outline, n = R.length, rows = [...new Map(h.windows.map((q) => [q.floor, q])).values()], hi = Math.max(eave, shop), roofed = h.roof.kind === 'pitched';
  for (let i = 0; i < n; i++) { const a = R[i], b = R[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.05) continue; const A = F.at(a[0], 0, a[1]), B = F.at(b[0], 0, b[1]), G = Face.of([A[0], A[2]], [B[0], B[2]]), own = Math.abs(a[1]) < 0.6 && Math.abs(b[1]) < 0.6 && b[0] > a[0];
    if (own) { if (a[0] < u0 - 0.05) w.use(wall).wall(F, [[a[0], 0], [u0, 0], [u0, hi], [a[0], hi]]); if (b[0] > u1 + 0.05) w.use(wall).wall(F, [[u1, 0], [b[0], 0], [b[0], hi], [u1, hi]]); continue; }
    const k = L > 4 && rows.length ? Math.floor(L / 3.4) : 0, o = k ? opening(w, { w: 1.1, h: Math.min(1.5, rows[0].y1 - rows[0].y0), frame: 'none', sill: 'sill', deep: 0.14, fill: 'casement', cols: 2 }, dress) : null; pierce(w, G, 0, L, 0, hi, o ? rows.flatMap((r) => Array.from({ length: k }, (_, j) => ({ u: ((j + 0.5) * L) / k, y: r.y0, o }))) : [], wall); }
  const ring = R.map((q): P2 => { const p = F.at(q[0], 0, q[1]); return [p[0], p[2]]; });
  const lo = Math.min(...R.map((q) => q[1])), a0 = Math.min(...R.map((q) => q[0])), a1 = Math.max(...R.map((q) => q[0])), o1 = Math.max(...R.map((q) => q[1])), area = Math.abs(R.reduce((s, q, i) => s + q[0] * R[(i + 1) % n][1] - R[(i + 1) % n][0] * q[1], 0) / 2), box = area / ((a1 - a0) * (o1 - lo));
  if (!roofed || box < 0.72 || o1 > 0.8) { // flat, with a rim round it
    const cope = look(CONCRETE, pale ? '#c4c0b6' : '#8d8a84'); w.use(look(CONCRETE, '#7f7d79')).lid([ring], hi - 0.02); w.use(wall).course(ring, hi, [[0, 0], [0, 0.42]]); w.course([...ring].reverse(), hi, [[-0.0, 0], [0, 0.42]]); w.use(cope).course(ring, hi + 0.42, [[-0.25, 0], [0.06, 0], [0.06, 0.08], [-0.25, 0.08], [-0.25, 0]]);
  } else { // two slopes, or a steep one where dormers stand in it, then a low one to the ridge
    const tile = look(TILE, h.roof.color ?? '#7d5a4c'), D = o1 - lo, steep = h.dormers.length > 0 && (h.roof.top ?? 0) - eave > 1.6, T = steep ? h.roof.top! : 0, e = 0.35, m = (o1 + lo) / 2, y0 = eave, P = (u: number, y: number, o: number): P3 => F.at(u, y, o), ridge = steep ? T + 0.22 * (D / 2) : eave + Math.min(D / 2, 6) * 0.78, b = steep ? Math.min(1.1, D * 0.2) : 0;
    w.use(tile); if (steep) { w.flat([P(a0, y0, o1 + e), P(a1, y0, o1 + e), P(a1, T, o1 - b), P(a0, T, o1 - b)]); w.flat([P(a1, y0, lo - e), P(a0, y0, lo - e), P(a0, T, lo + b), P(a1, T, lo + b)]); w.flat([P(a0, T, o1 - b), P(a1, T, o1 - b), P(a1, ridge, m), P(a0, ridge, m)]); w.flat([P(a1, T, lo + b), P(a0, T, lo + b), P(a0, ridge, m), P(a1, ridge, m)]); }
    else { w.flat([P(a0, y0, o1 + e), P(a1, y0, o1 + e), P(a1, ridge, m), P(a0, ridge, m)]); w.flat([P(a1, y0, lo - e), P(a0, y0, lo - e), P(a0, ridge, m), P(a1, ridge, m)]); }
    w.use(wall); for (const s of [0, 1]) { const u = s ? a1 : a0, q = steep ? [P(u, y0, o1 + e), P(u, y0, lo - e), P(u, T, lo + b), P(u, ridge, m), P(u, T, o1 - b)] : [P(u, y0, o1 + e), P(u, y0, lo - e), P(u, ridge, m)]; w.cap(q); w.cap([...q].reverse()); }
    w.use(look(METAL, '#55534f')).string(F, a0, a1, eave - 0.02, [[o1 + e - 0.02, 0], [o1 + e + 0.1, 0.01], [o1 + e + 0.1, 0.12], [o1 + e, 0.12]]); w.use(shade(wall, 0.95)).block(F, a0, a1, eave - 0.05, eave, o1 + e, o1);
    const back = (y: number): number => (steep ? mix(o1 + e, o1 - b, (y - y0) / (T - y0)) : mix(o1 + e, m, (y - y0) / (ridge - y0)));
    for (const d of h.dormers) { const x = Math.max(d.y0, eave + 0.15), H = Math.min(d.y1 - x, ridge - x - 0.2); if (H < 0.5) continue; const G = F.move(d.u, x, back(x) + 0.03), a = d.w / 2, f = 0.1, deep = 2, white = look(WOOD, '#e4e0d4'), hole: P2[] = [[-a + f, f], [-a + f, H - f], [a - f, H - f], [a - f, f]]; w.use(white).wall(G, [[-a, 0], [a, 0], [a, H], [-a, H]], [hole]); w.reveal(G, hole, 0, -0.1, 0, true); w.use(look(PANE, '#303a42')).wall(G, hole.map((q): P2 => q).reverse(), [], -0.1); w.use(look(WOOD, light)); w.block(G, -0.03, 0.03, f, H - f, -0.05, -0.1); w.use(tile); w.flat([G.at(-a, 0, -deep), G.at(-a, 0, 0), G.at(-a, H, 0), G.at(-a, H, -deep)]); w.flat([G.at(a, 0, 0), G.at(a, 0, -deep), G.at(a, H, -deep), G.at(a, H, 0)]); w.use(look(METAL, '#6b6a66')).block(G, -a - 0.1, a + 0.1, H, H + 0.09, 0.12, -deep); }
  }
}
