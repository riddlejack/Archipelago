// WHAT PHOTOS MEASURED, BUILT CLEAN: a street house from the numbers read off its own front (../../../../photocopy/read_front.py): where each window stands, how
// wide its stone frame is, where one shop ends and the next begins, what hangs over the door. Photos give numbers only; every edge here is made by the workshop.
import { BRICK, TILE, METAL, PANE, PLASTER, STONE, WOOD, clamp, look, mix, shade, type Face, type Look, type P2, type Work } from './work';
import { dressOf, opening, pierce } from './orders';

/** A word as flat shapes, one unit high (letters.py). */
export interface Word { text: string; wide: number; shapes: { out: P2[]; holes: P2[][] }[] }
export interface Hole { u0: number; u1: number; y0: number; y1: number }
export interface Shop { u0: number; u1: number; top: number; board: string; /** how far it stands out from the wall */ out?: number; openings: (Hole & { /** where bars cross the glass */ bars?: number[]; /** what a wide one holds from left to right */ parts?: { u0: number; u1: number; of: 'glass' | 'blind' | 'pier'; color: string }[] })[]; signs: (Hole & { on: 'glass' | 'board'; color: string; word?: Word })[]; awning?: Hole & { color: string; out?: number }; /** panelled timber, or a smooth board over plain piers */ timber?: boolean; pier?: string }
export interface House {
  house: { u0: number; u1: number; wall: string }; ground: number; eave: number; depth: number;
  bands: { y0: number; y1: number; color: string }[];
  windows: { floor: number; u: number; w: number; y0: number; y1: number; rise: number }[]; /** the stone round them, as wide as measured */ rim: number; frame: string; /** white shutters folded into the reveal, by floor: what share of the opening they cover */ leaves?: number[];
  roof: { top: number; color: string; /** how far its top lies behind its foot */ back: number }; dormers: { u: number; w: number; y0: number; y1?: number; /** which of its lights have a blind down */ blinds?: number[]; lights?: number }[];
  /** its windows have straight heads */ flat?: boolean;
  shops: Shop[];
}
const mid = (a: readonly number[]): number => { const s = [...a].sort((p, q) => p - q); return s.length % 2 ? s[s.length >> 1] : (s[(s.length >> 1) - 1] + s[s.length >> 1]) / 2; };

/** Letters that stand on a wall: flat faces and their thickness. The word fills u0..u1 (or its height, whichever is less) about its middle. */
export function letters(w: Work, F: Face, q: Word, u0: number, u1: number, y0: number, y1: number, o: number, thick: number, l: Look): void {
  const k = Math.min((u1 - u0) / q.wide, (y1 - y0)), x = (u0 + u1) / 2 - (q.wide * k) / 2, y = (y0 + y1) / 2 - k / 2, at = (p: P2): P2 => [x + p[0] * k, y + p[1] * k]; w.use(l);
  for (const s of q.shapes) { const out = s.out.map(at), holes = s.holes.map((h) => h.map(at)); w.wall(F, out, holes, o + thick);
    for (const c of [out, ...holes]) for (let i = 0; i < c.length; i++) { const a = c[i], b = c[(i + 1) % c.length]; w.flat([F.at(a[0], a[1], o + thick), F.at(a[0], a[1], o), F.at(b[0], b[1], o), F.at(b[0], b[1], o + thick)]); } }
}

export function house(w: Work, F0: Face, h: House): void {
  const { u0, u1 } = h.house, g = h.ground, F = F0.move(0, -g), up = (y: number): number => y, wall = look(PLASTER, h.house.wall), stone = look(STONE, h.frame, 0), D = h.depth, white = '#e4e1d8', dress = dressOf(stone, white, '#2a2b2c', look(PANE, '#2f373c'));
  const shopTop = Math.max(...h.shops.map((s) => s.top)), rows = [...new Set(h.windows.map((q) => q.floor))].sort((a, b) => a - b), cols: number[][] = [];
  for (const q of h.windows) { const c = cols.find((k) => Math.abs(k[0] - q.u) < 0.4); if (c) c.push(q.u); else cols.push([q.u]); }
  // the front over the shops. Masons set windows in lines: a row shares its sill and head, a column its middle
  const set = rows.flatMap((r) => { const own = h.windows.filter((q) => q.floor === r), W = mid(own.map((q) => q.w)), a = mid(own.map((q) => q.y0)), b = mid(own.map((q) => q.y1)), cw = W - 2 * h.rim, sill = 0.12, H = b - a - sill - h.rim, part = h.leaves?.[r] ?? 0;
    return own.map((q) => { const u = mid(cols.find((k) => k.includes(q.u)) ?? [q.u]), o = opening(w, { w: cw, h: H, head: h.flat ? 'flat' : 'segment', frame: 'moulded', aw: h.rim, p: h.flat ? 0.03 : 0.07, top: h.flat ? 'none' : 'key', sill: 'sill', balcony: h.flat ? 'none' : 'grille', deep: 0.3, fill: 'casement', cols: 2 }, dress);
      if (part) for (const e of [-1, 1]) { const x = cw * part * 0.5, a0 = e < 0 ? -cw / 2 : cw / 2 - x, G = F.move(u, a + sill); w.use(look(WOOD, white)); w.block(G, a0, a0 + x, 0.02, H - 0.17, -0.1, -0.15); const n = Math.round(H / 0.09); w.use(look(WOOD, '#cfccc3')); for (let i = 1; i < n - 2; i++) w.block(G, a0 + 0.05, a0 + x - 0.05, (H * i) / n, (H * i) / n + 0.045, -0.085, -0.1, 0); }
      return { u, y: up(a + sill), o }; }); });
  pierce(w, F, u0, u1, shopTop, h.eave, set, wall);
  for (const b of h.bands) { const t = b.y1 - b.y0; w.use(look(STONE, b.color)).string(F, u0 - 0.02, u1 + 0.02, b.y0, t > 0.14 ? [[0, 0], [0.06, 0.02], [0.06, t * 0.55], [0.1, t * 0.7], [0.1, t], [0, t + 0.03]] : [[0, 0], [0.07, 0.02], [0.07, t], [0, t + 0.03]]); }
  // the other three sides: nobody photographed them, so the front's own rows go on, plainer
  const sides: Face[] = [F.move(u1, 0, 0).turn(Math.PI / 2), F.move(u1, 0, -D).turn(Math.PI), F.move(u0, 0, -D).turn(-Math.PI / 2)], long = [D, u1 - u0, D];
  sides.forEach((G, i) => { const L = long[i], n = i === 1 ? cols.length : 0, plain = rows.flatMap((r) => { const own = h.windows.filter((q) => q.floor === r), a = mid(own.map((q) => q.y0)), b = mid(own.map((q) => q.y1)), o = n ? opening(w, { w: mid(own.map((q) => q.w)) - 2 * h.rim, h: b - a - h.rim, frame: 'plain', aw: 0.14, p: 0.03, fill: 'casement', deep: 0.2 }, dress) : null; return o ? Array.from({ length: n }, (_, k) => ({ u: ((k + 0.5) * L) / n, y: a, o })) : []; }); pierce(w, G, 0, L, g, h.eave, plain, wall); });
  // under the eave: a cove, then the gutter
  w.use(wall).string(F, u0, u1, h.eave - 0.34, [[0, 0], [0.04, 0.02], [0.05, 0.1], [0.16, 0.2], [0.3, 0.26], [0.3, 0.34]]);
  const E = 0.36, zinc = look(METAL, '#3c3a39'); w.use(zinc).string(F, u0 - 0.05, u1 + 0.05, h.eave, [[E - 0.06, 0], [E + 0.03, 0.02], [E + 0.07, 0.08], [E + 0.06, 0.13], [E, 0.13], [E - 0.04, 0.1]]);
  for (const u of [u0 + 0.1]) { w.use(zinc).tube([F.at(u, h.eave, E), F.at(u, h.eave - 0.2, E), F.at(u, h.eave - 0.55, 0.1), F.at(u, shopTop + 0.2, 0.1)], 0.045, 6); }
  // the steep roof, its slope as measured, then a low one to the ridge
  const tile = look(TILE, h.roof.color), T = h.roof.top, back = h.roof.back, ridge = T + 0.18 * D * 0.5, y0 = h.eave + 0.08, P = (u: number, y: number, o: number) => F.at(u, y, o), top = E - back;
  w.use(tile); w.flat([P(u0, y0, E), P(u1, y0, E), P(u1, T, top), P(u0, T, top)]); w.flat([P(u1, y0, -D - E), P(u0, y0, -D - E), P(u0, T, -D - top), P(u1, T, -D - top)]);
  w.flat([P(u0, T, top), P(u1, T, top), P(u1, ridge, -D / 2), P(u0, ridge, -D / 2)]); w.flat([P(u1, T, -D - top), P(u0, T, -D - top), P(u0, ridge, -D / 2), P(u1, ridge, -D / 2)]);
  w.use(wall); for (const e of [0, 1]) { const u = e ? u1 : u0, q = [P(u, h.eave, 0), P(u, h.eave, -D), P(u, y0, -D - E), P(u, T, -D - top), P(u, ridge, -D / 2), P(u, T, top), P(u, y0, E)]; w.cap(e ? q : q.reverse()); }
  w.use(zinc).string(F, u0, u1, T - 0.06, [[top + 0.02, 0], [top + 0.08, 0.03], [top + 0.06, 0.12], [top - 0.1, 0.14]]);
  // dormers: a cream timber case, one or two lights, a bowed lid
  const cream = look(WOOD, '#e2dccb'), blind = look(METAL, '#d3d6d5');
  for (const d of h.dormers) { const f = 0.16, y = mid(h.dormers.map((q) => q.y0)), a = d.w / 2, H = (d.y1 ?? T - 0.25) - y, o = E - ((y - y0) * back) / (T - y0) + 0.03, G = F.move(d.u, y, o), n = d.lights ?? (d.w > 2.2 ? 2 : 1), lw = (d.w - f * (n + 1)) / n, deep = 2.2;
    const holes = Array.from({ length: n }, (_, i): P2[] => { const x = -a + f + i * (lw + f); return [[x, f * 0.9], [x, H - f * 0.8], [x + lw, H - f * 0.8], [x + lw, f * 0.9]]; }); w.use(cream).wall(G, [[-a, 0], [a, 0], [a, H], [-a, H]], holes);
    holes.forEach((q, i) => { w.use(cream).reveal(G, q, 0, -0.14, 0, true); const W2 = q[2][0] - q[0][0], H2 = q[1][1] - q[0][1], K = G.move(q[0][0], q[0][1]), down = d.blinds?.[i] ?? 0; w.use(look(PANE, '#3a444a')).wall(K, [[0, 0], [W2, 0], [W2, H2], [0, H2]], [], -0.13); w.use(look(WOOD, white)); w.block(K, W2 / 2 - 0.035, W2 / 2 + 0.035, 0, H2, -0.07, -0.13); w.block(K, 0, W2, H2 * 0.62, H2 * 0.62 + 0.04, -0.08, -0.13); for (const e of [0, W2 - 0.06]) w.block(K, e, e + 0.06, 0, H2, -0.07, -0.13); w.block(K, 0, W2, 0, 0.07, -0.07, -0.13);
      if (down) { const y = H2 * (1 - down), k = Math.max(1, Math.round((H2 * down) / 0.3)); w.use(blind).block(K, 0, W2, y, H2, -0.04, -0.06, 0); for (let j = 0; j <= k; j++) { const at = Math.min(H2 - 0.03, mix(y, H2, j / k)); w.block(K, 0, W2, at, at + 0.03, -0.03, -0.045, 0); } } });
    w.use(tile); w.flat([G.at(-a, 0, -deep), G.at(-a, 0, 0), G.at(-a, H, 0), G.at(-a, H, -deep)]); w.flat([G.at(a, 0, 0), G.at(a, 0, -deep), G.at(a, H, -deep), G.at(a, H, 0)]); w.use(cream).string(G, -a - 0.06, a + 0.06, -0.08, [[0, 0], [0.1, 0.02], [0.1, 0.08], [0, 0.1]]);
    const B = a + 0.17, rise = clamp(d.w * 0.075, 0.12, 0.24), m = 10, R = (B * B + rise * rise) / (2 * rise), arc = Array.from({ length: m + 1 }, (_, i): P2 => { const x = -B + (2 * B * i) / m; return [x, H + Math.sqrt(R * R - x * x) - R + rise]; });
    w.use(cream).wall(G, [[-B, H - 0.02], [B, H - 0.02], ...[...arc].reverse()], [], 0.06); w.flat([G.at(-B, H - 0.02, -deep), G.at(B, H - 0.02, -deep), G.at(B, H - 0.02, 0.06), G.at(-B, H - 0.02, 0.06)]); w.sweep(G, arc, [[0, 0.06], [0, 0.16], [0.09, 0.2], [0.13, 0.2], [0.13, -deep]]); }
  // the shops
  w.use(wall); const S0 = Math.min(u0, ...h.shops.map((s) => s.u0)), S1 = Math.max(u1, ...h.shops.map((s) => s.u1)); void S0; void S1;
  h.shops.forEach((s, i) => shop(w, F, s, i ? s.u0 : Math.min(u0, s.u0), i === h.shops.length - 1 ? Math.max(u1, s.u1) : s.u1, g));
}

/** One shop front: a case that stands before the wall, its openings where the photos show them. */
function shop(w: Work, F: Face, s: Shop, u0: number, u1: number, g: number): void {
  const out = s.out ?? 0.14, lum = parseInt(s.board.slice(1, 3), 16), timber = s.timber ?? lum < 0xa8, board = look(timber ? WOOD : PLASTER, s.board), pier = timber ? board : look(PLASTER, s.pier ?? '#cfc6b4'), T = s.top, ops = [...s.openings].sort((a, b) => a.u0 - b.u0), dark = look(METAL, '#26282a'), glass = look(PANE, '#262d31');
  const head = Math.max(...ops.map((o) => o.y1)), edge: P2[] = [[u0, g]], holes: P2[][] = [];
  for (const o of ops) { if (o.y0 <= g + 0.12) edge.push([o.u0, g], [o.u0, o.y1], [o.u1, o.y1], [o.u1, g]); else holes.push([[o.u0, o.y0], [o.u0, o.y1], [o.u1, o.y1], [o.u1, o.y0]]); }
  const split = timber ? T : head + 0.1; edge.push([u1, g], [u1, split], [u0, split]); w.use(pier).wall(F, edge, holes, out); if (split < T) { w.use(board).block(F, u0, u1, split, T, out + 0.05, 0); }
  w.use(timber ? board : look(PLASTER, '#d8d2c0')); w.string(F, u0, u1, T, [[out + (split < T ? 0.05 : 0), 0], [out + 0.12, 0.03], [out + 0.12, 0.1], [out + 0.04, 0.14], [0, 0.2]]); w.use(pier); w.flat([F.at(u0, g, 0), F.at(u0, g, out), F.at(u0, T, out), F.at(u0, T, 0)]); w.flat([F.at(u1, g, out), F.at(u1, g, 0), F.at(u1, T, 0), F.at(u1, T, out)]);
  for (const o of ops) { const W = o.u1 - o.u0, door = o.y0 <= g + 0.12, y0 = door ? g : o.y0, H = o.y1 - y0, G = F.move(o.u0, y0), deep = door ? 0.34 : 0.2, z = out - deep, line: P2[] = [[0, 0], [0, H], [W, H], [W, 0]]; w.use(pier).sweep(G, line, [[0, out], [0, z]], !door);
    const fr = timber ? shade(board, 0.8) : dark, f = 0.06, bar = (a: number, b: number, c: number, d: number, t = 0.05): void => { w.block(G, a, b, c, d, z + t, z); }; w.use(glass).wall(G, [[0, 0], [W, 0], [W, H], [0, H]], [], z); w.use(fr); bar(0, f, 0, H); bar(W - f, W, 0, H); bar(0, W, H - f, H);
    if (o.parts && o.parts.length > 1) { // glass, a blind that is down, a pier between: each as wide as it was seen
      for (const q of o.parts) { const a = Math.max(0, q.u0 - o.u0), b = Math.min(W, q.u1 - o.u0); if (q.of === 'pier') { w.use(look(BRICK, q.color)).block(G, a, b, 0, H, out - 0.03, z); } else if (q.of === 'blind') { const n = Math.round((H - 0.1) / 0.09); w.use(look(METAL, q.color)); for (let i = 0; i < n; i++) w.block(G, a + 0.04, b - 0.04, 0.02 + ((H - 0.1) * i) / n, ((H - 0.1) * (i + 1)) / n, z + 0.11, z + 0.07, 0.012, false); w.use(dark); w.block(G, a, a + 0.05, 0, H, z + 0.14, z); w.block(G, b - 0.05, b, 0, H, z + 0.14, z); } else { w.use(fr); bar(a, b, 0, 0.14); bar(a, a + 0.05, 0, H); bar(b - 0.05, b, 0, H); if (b - a > 0.95) w.use(look(METAL, '#b9bcbd')).tube([G.at(b - 0.2, 0.85, z + 0.1), G.at(b - 0.2, 1.35, z + 0.1)], 0.015, 6); } }
      continue; }
    if (!door) { bar(0, W, 0, f); for (const y of o.bars ?? []) { w.use(timber ? board : fr); bar(0, W, y - y0 - 0.04, y - y0 + 0.04, 0.08); } }
    else { const single = W < 1.7, dw = single ? W : Math.min(1.15, W * 0.36); w.use(fr); bar(0, dw, 0, 0.16, 0.06); if (H > 2.35) bar(0, W, 2.12, 2.18, 0.06); if (!single) { bar(dw - f, dw + f, 0, H, 0.07); bar(dw, W, 0, 0.12, 0.07); const n = Math.max(1, Math.round((W - dw) / 1.6)); for (let i = 1; i < n; i++) bar(dw + ((W - dw) * i) / n - 0.03, dw + ((W - dw) * i) / n + 0.03, 0, H); } w.use(look(METAL, '#b9bcbd')).tube([G.at(dw - 0.16, 0.85, z + 0.1), G.at(dw - 0.16, 1.35, z + 0.1)], 0.015, 6); } }
  if (timber && w.fine) { // panels: over each opening, under each window
    const pan = (a: number, b: number, c: number, d: number): void => { if (b - a < 0.25 || d - c < 0.2) return; w.use(board).sweep(F, [[a, c], [a, d], [b, d], [b, c]], [[0.05, out], [0.05, out + 0.03], [0.015, out + 0.03], [0, out + 0.004]], true); };
    for (const o of ops) { pan(o.u0 + 0.03, o.u1 - 0.03, o.y1 + 0.16, T - 0.12); if (o.y0 > g + 0.4) { const m = (o.u0 + o.u1) / 2; pan(o.u0 + 0.03, m - 0.04, g + 0.2, o.y0 - 0.12); pan(m + 0.04, o.u1 - 0.03, g + 0.2, o.y0 - 0.12); w.use(shade(board, 1.05)).block(F, o.u0 - 0.06, o.u1 + 0.06, o.y0 - 0.06, o.y0, out + 0.07, 0); } }
    w.use(shade(board, 0.85)).block(F, u0, ops.find((o) => o.y0 <= g + 0.12)?.u0 ?? u1, g, g + 0.14, out + 0.03, 0); }
  for (const q of s.signs) if (q.word) { const on = q.on === 'glass' ? out - 0.2 + 0.1 : out + 0.05; letters(w, F, q.word, q.u0, q.u1, q.y0, q.y1, on, q.on === 'glass' ? 0.02 : 0.045, look(q.on === 'glass' ? PLASTER : METAL, q.color)); }
  if (s.awning) { const a = s.awning, r = a.out ?? 0.95, cloth = look(PLASTER, a.color), y1 = Math.max(a.y1 + 0.38, head + 0.02), y0 = a.y1, o = out + 0.06; w.use(look(METAL, '#d9d6cf')).block(F, a.u0, a.u1, y1 - 0.02, y1 + 0.12, o + 0.12, out); w.use(cloth); w.flat([F.at(a.u0, y0, o + r), F.at(a.u1, y0, o + r), F.at(a.u1, y1, o), F.at(a.u0, y1, o)]); w.flat([F.at(a.u1, y0 - 0.012, o + r), F.at(a.u0, y0 - 0.012, o + r), F.at(a.u0, y1 - 0.012, o), F.at(a.u1, y1 - 0.012, o)]);
    w.block(F, a.u0, a.u1, a.y0, y0, o + r + 0.012, o + r); w.flat([F.at(a.u1, a.y0, o + r), F.at(a.u0, a.y0, o + r), F.at(a.u0, y0, o + r), F.at(a.u1, y0, o + r)]); w.use(look(METAL, '#c9c8c4')); for (const u of [a.u0 + 0.15, a.u1 - 0.15]) w.tube([F.at(u, y1 - 0.12, o), F.at(u, y0 - 0.02, o + r - 0.02)], 0.018, 5); }
}
