// A CHURCH WITHOUT ITS ROOF, as a thousand abbeys stand: the plan of a whole one (plan.ts), of which the gables with their great empty windows stand highest, one side of the nave better than the
// other, piers here, a row of stumps there, and grass inside. Every wall has its thickness and one sees the sky through its windows.
import { BRICK, clamp, Face, look, mix, ROCK, RUBBLE, shade, type Look, type P2, type Work } from './work';
import type { Brief } from './brief';
import type { Site } from './site';
import type { Done } from './index';
import { read, to } from './shape';
import { plan } from './plan';
import { hole, type Arch } from './gothic';

/** Whether it has lost its roof: seen in its photograph, told by the map or its name. */
export const roofless = (s: Site): boolean => (s.known?.says ?? []).includes('roofless') || s.kind === 'ruins' || /\b(ruins?|ruine|rovine|ruinas)\b/i.test(`${s.name} ${s.known?.name ?? ''}`);

interface Gap { u: number; hw: number; y0: number; y1: number; /** 0 to 1, how surely it stands whole */ firm?: number }

export function fallen(w: Work, site: Site, b: Brief): Done {
  const S = read(site, 'east'), p = plan(site, S, b), f = S.frame, L = b.luck, g = b.manner === 'gothic' || b.year >= 1190, arch: Arch = g ? (b.year < 1260 ? 'lancet' : 'point') : 'round', front = (Math.atan2(f.ax, -f.az) * 180) / Math.PI;
  const wall: Look = b.wall.of === BRICK ? shade(b.wall, 0.95) : shade(b.wall, 0.94, RUBBLE, 0.3), trim = shade(b.trim, 0.97);
  // how much of a wall stands at a spot: broad heaves, bites, single stones
  const n1 = (x: number, k: number): number => { const s = Math.sin(x * 12.9898 + k * 78.233 + L(k) * 40) * 43758.5453; return s - Math.floor(s); }, wave = (u: number, k: number): number => { const v = (q: number, j: number): number => { const i = Math.floor(u / q), e = u / q - i, t = e * e * (3 - 2 * e); return mix(n1(i, k * 7 + j), n1(i + 1, k * 7 + j), t); }; return v(11, 1) * 0.6 + v(3.4, 2) * 0.27 + v(1.1, 3) * 0.13; };
  let nth = 0;
  /** A wall from a to b in (s, t), seen from its right as from its left. `shape` how high it was, `left` what share of it time has left at least and at most. */
  const slab = (a: P2, c: P2, thick: number, shape: (u: number, l: number) => number, left: P2, gaps: Gap[], rim = false, piers = false): void => {
    const id = ++nth, A = to(f, a[0], a[1]), C = to(f, c[0], c[1]), F = Face.of(A, C), l = Math.hypot(C[0] - A[0], C[1] - A[1]); if (l < 0.5) return;
    const near = (q: Gap): number => (left[0] + left[1]) / 2 + 0.25 * (wave(q.u, id) - 0.5) * 2, kept = gaps.filter((q) => q.u - q.hw > 0.5 && q.u + q.hw < l - 0.5).map((q, i) => ({ ...q, up: (q.firm ?? 0) + near(q) + 0.4 * (L(300 + id * 13 + i) - 0.5) > 0.62 }));
    const top = (u: number): number => { const full = shape(u, l); let y = clamp(full * mix(left[0], left[1], wave(u, id) * 1.5 - 0.25), 0.7, full); for (const q of kept) { const d = Math.abs(u - q.u) - q.hw; if (q.up) { if (d < 0.75) y = Math.max(y, Math.min(full, q.y1 + 0.55 + 0.5 * wave(u * 2, id + 50))); } else if (d < 0.1) y = Math.min(y, Math.max(0.5, q.y0 + 0.2)); } return y; };
    const cuts = kept.filter((q) => q.up && shape(q.u, l) > q.y1 + 0.5), step = w.fine > 1 ? 0.45 : 1.2, us = new Set<number>([0, l]); for (let u = step; u < l - 0.2; u += step) us.add(u); for (const q of kept) for (const d of [-q.hw - 0.75, -q.hw - 0.1, -q.hw, q.hw, q.hw + 0.1, q.hw + 0.75]) if (q.u + d > 0.1 && q.u + d < l - 0.1) us.add(q.u + d);
    const U = [...us].sort((x, y) => x - y).filter((u, i, r) => !i || u - r[i - 1] > 0.02), Y = U.map(top), R = new Face(C[0], C[1], -F.ux, -F.uz), line = (q: Gap): P2[] => hole(q.hw > 1.6 && g ? 'point' : arch, q.u - q.hw, q.u + q.hw, q.y0, q.y1, w.fine > 1 ? 7 : 4), low = (q: Gap): boolean => q.y0 < 0.1;
    // (a hole that reaches the ground is cut out of the outline, not out of the middle)
    const out: P2[] = [[0, -1]]; for (const q of cuts.filter(low).sort((x, y) => x.u - y.u)) { const k = line(q); out.push([k[0][0], -1], ...k.slice(1, -1), [k[k.length - 1][0], -1]); } out.push([l, -1]); for (let i = U.length - 1; i >= 0; i--) out.push([U[i], Y[i]]);
    w.use(wall).wall(F, out, cuts.filter((q) => !low(q)).map(line), thick / 2); const flip = (r: P2[]): P2[] => r.map(([u, y]): P2 => [l - u, y]).reverse(); w.wall(R, flip(out), cuts.filter((q) => !low(q)).map((q) => flip(line(q))), thick / 2);
    for (let i = 0; i < U.length - 1; i++) w.flat([F.at(U[i], Y[i], thick / 2), F.at(U[i + 1], Y[i + 1], thick / 2), F.at(U[i + 1], Y[i + 1], -thick / 2), F.at(U[i], Y[i], -thick / 2)]);
    w.flat([F.at(0, -1, -thick / 2), F.at(0, -1, thick / 2), F.at(0, Y[0], thick / 2), F.at(0, Y[0], -thick / 2)]); const e = U.length - 1; w.flat([F.at(l, -1, thick / 2), F.at(l, -1, -thick / 2), F.at(l, Y[e], -thick / 2), F.at(l, Y[e], thick / 2)]);
    // piers against it between the windows, as high as the wall still is behind them, and the course under the sills
    if (piers && w.fine && kept.length) { const at = [0.45, ...kept.slice(1).map((q, i) => (q.u + kept[i].u) / 2), l - 0.45], sill = Math.min(...kept.map((q) => q.y0)) - 0.25; for (const u of at) { const h = Math.min(top(u - 0.4), top(u), top(u + 0.4)) - 0.25, full = shape(u, l) * 0.86, o = thick / 2; if (h < 1.2) continue; const y = Math.min(h, full), m = Math.min(y, full * 0.55); w.use(wall).block(F, u - 0.45, u + 0.45, -1, m, o + 0.95, o); if (y > m + 0.6) w.block(F, u - 0.4, u + 0.4, m, y, o + 0.55, o); w.use(trim); w.flat([F.at(u - 0.47, m, o + 0.97), F.at(u + 0.47, m, o + 0.97), F.at(u + 0.47, m + 0.5, o + 0.5), F.at(u - 0.47, m + 0.5, o + 0.5)]); if (y >= full - 0.01) w.flat([F.at(u - 0.42, y, o + 0.57), F.at(u + 0.42, y, o + 0.57), F.at(u + 0.42, y + 0.5, o), F.at(u - 0.42, y + 0.5, o)]); }
      if (sill > 0.6) { w.use(trim); let from = -1; for (let i = 0; i < U.length; i++) { const on = Y[i] > sill + 0.3; if (on && from < 0) from = U[i]; if ((!on || i === U.length - 1) && from >= 0) { const to_ = on ? U[i] : U[i - 1]; if (to_ - from > 0.8) w.string(F, from, to_, sill, [[thick / 2, -0.1], [thick / 2 + 0.14, -0.04], [thick / 2 + 0.14, 0.06], [thick / 2, 0.2]]); from = -1; } } } }
    for (const q of cuts) { const k = line(q); w.use(trim).reveal(F, k, thick / 2, -thick / 2, 0, !low(q)); if (w.fine && (rim || q.hw > 1)) for (const G of [F, R]) { const r = G === F ? k : flip(k); w.sweep(G, r, [[0.28, thick / 2], [0.28, thick / 2 + 0.1], [0, thick / 2 + 0.06], [0, thick / 2]], !low(q)); }
      // what is left of the stone in a great window: two or three bars, broken off
      if (w.fine > 1 && !low(q) && q.hw > 1.5) { const m = q.hw > 2.6 ? 3 : 2; for (let i = 1; i <= m; i++) { const u = mix(q.u - q.hw, q.u + q.hw, i / (m + 1)), h = (q.y1 - q.y0) * mix(0.1, 0.45, L(500 + id * 5 + i)); w.block(F, u - 0.15, u + 0.15, q.y0, q.y0 + h, 0.16, -0.16); } } }
  };
  const flat = (h: number) => (): number => h, gabled = (h: number, rise: number) => (u: number, l: number): number => h + rise * (1 - Math.abs(u / (l / 2) - 1)), row = (l: number, bay: number, hw: number, y0: number, y1: number, firm = 0): Gap[] => { const n = Math.max(1, Math.round(l / bay)); return Array.from({ length: n }, (_, i) => ({ u: ((i + 0.5) * l) / n, hw: Math.min(hw, (l / n) * 0.36), y0, y1, firm })); };
  const good = L(70) < 0.5 ? -1 : 1, back = p.back, thick = clamp(p.n * 0.2, 0.8, 1.6), bay = clamp(p.bay, 3.6, 8), hw = clamp(bay * 0.17, 0.5, 1.3), H = p.high, steep = Math.max(p.rise, p.n * (g ? 1.1 : 0.7)), low = p.aisles ? p.low : H, half = p.aisles ? p.half : p.n, keep = (t: number): P2 => (t === good ? [0.62, 1.1] : [0.1, 0.72]), N1 = p.nave.s1, end = Math.max(N1, back - 0.01);
  w.use(look(ROCK, '#71804f')).lid([p.body], 0.14);
  // the west front and the east gable
  const portal = clamp(p.n * 0.3, 0.9, 2.2);
  slab([p.front, -half], [p.front, half], thick * 1.15, (u, l) => { const d = Math.abs(u - l / 2); return d < p.n ? H + steep * (1 - d / p.n) : low; }, [0.72, 1.12], [{ u: half, hw: portal, y0: 0, y1: portal * 3, firm: 0.3 }, { u: half, hw: p.n * 0.5, y0: portal * 3 + 1.6, y1: H + steep * 0.42, firm: 0.35 }, ...(p.aisles ? [-1, 1].map((k): Gap => ({ u: half + k * (p.n + p.half) * 0.5, hw: Math.min(0.9, (p.half - p.n) * 0.22), y0: low * 0.34, y1: low * 0.8 })) : [])], true);
  const nE = p.choir?.n ?? p.n, hE = Math.min(H, p.choirHigh || H); slab([end, nE], [end, -nE], thick * 1.1, gabled(hE, steep), [0.78, 1.12], [{ u: nE, hw: nE * 0.56, y0: hE * 0.24, y1: hE + steep * 0.36, firm: 0.4 }], true);
  for (const k of [-1, 1]) {
    const run = (s0: number, s1: number, t: number, h: number, th: number, left: P2, gaps: Gap[], open = false): void => (k < 0 ? slab([s1, t * k], [s0, t * k], th, flat(h), left, gaps, false, !open) : slab([s0, t * k], [s1, t * k], th, flat(h), left, gaps, false, !open)), a = p.arm, l = N1 - p.front;
    if (p.aisles) { run(p.front, N1, p.half, low, thick * 0.8, keep(k), row(l, bay, hw, low * 0.3, low * 0.84)); const y1 = low * 1.02, up = H - y1 > 3.4; run(p.front + 0.4, a ? a.s0 : N1, p.n, H, thick, k === good ? [0.5, 1.15] : [0.06, 0.6], [...row((a ? a.s0 : N1) - p.front - 0.4, bay, bay * 0.36, 0, y1, 0.12), ...(up ? row((a ? a.s0 : N1) - p.front - 0.4, bay, hw * 0.8, y1 + 1, H - 0.8, -0.05) : [])], true); }
    else run(p.front, a ? a.s0 : N1, p.n, H, thick, keep(k), row((a ? a.s0 : N1) - p.front, bay, hw, H * 0.3, H * 0.84));
    if (end - N1 > 2 && p.choir) run(a ? Math.max(a.s1, p.choir.s0) : p.choir.s0, end, nE, hE, thick, k === good ? [0.72, 1.12] : [0.3, 1], row(end - (a ? Math.max(a.s1, p.choir.s0) : p.choir.s0), bay, hw * 1.15, hE * 0.26, hE * 0.86, 0.1));
    if (a) { const far = k < 0 ? -a.left : a.right, t1 = Math.abs(far); if (t1 > p.n + 2) { const m = (a.s0 + a.s1) / 2, r = (a.s1 - a.s0) / 2; void m; if (k > 0) slab([a.s1, t1], [a.s0, t1], thick * 1.1, gabled(H, steep), [0.6, 1.12], [{ u: r, hw: r * 0.42, y0: H * 0.34, y1: H + steep * 0.2, firm: 0.25 }], true); else slab([a.s0, -t1], [a.s1, -t1], thick * 1.1, gabled(H, steep), [0.6, 1.12], [{ u: r, hw: r * 0.42, y0: H * 0.34, y1: H + steep * 0.2, firm: 0.25 }], true); for (const s of [a.s0, a.s1]) slab([s, k * p.n], [s, k * t1], thick, flat(H), [0.35, 1.05], row(t1 - p.n, bay, hw, H * 0.3, H * 0.84)); } }
  }
  // a tower goes on standing longest, a wall of it at least
  for (const t of p.towers.filter((q) => q.told || L(80) < 0.4).slice(0, 2)) { const h = t.shaft * 0.96, r = t.r, c: P2[] = [[t.s - r, t.t - r], [t.s + r, t.t - r], [t.s + r, t.t + r], [t.s - r, t.t + r]]; c.forEach((q, i) => slab(q, c[(i + 1) % 4], thick, flat(h), i === 1 && L(81) < 0.5 ? [0.3, 0.8] : [0.8, 1.1], [{ u: r, hw: r * 0.34, y0: h * 0.66, y1: h * 0.88, firm: 0.4 }, ...(h > 18 ? [{ u: r, hw: r * 0.16, y0: h * 0.36, y1: h * 0.5, firm: 0.4 }] : [])])); }
  // stones where they fell
  if (w.fine) for (let i = 0; i < 26; i++) { const s = mix(p.front - 3, end, L(600 + i)), t = (L(640 + i) * 2 - 1) * (half + 2.5), [x, z] = to(f, s, t), q = 0.2 + 0.45 * L(680 + i) ** 2, F = new Face(x, z, Math.cos(i * 2.4), Math.sin(i * 2.4)); w.use(i % 3 ? wall : trim).block(F, -q, q, -0.1, q * 0.9, q * 0.7, -q * 0.7); }
  const d = to(f, p.front, 0); return { front, door: [d[0], d[1]] };
}
