// WHAT LIGHTS AND LONE TOWERS ARE PUT TOGETHER WITH: a skin that narrows as it rises, round or with flat sides, with real holes in it and its daymark painted on; the windows and
// doors in those holes; a gallery on brackets or a moulding, with a rail one can see through; the lantern with its bars, the lens in it, the cap, ball and vane over it; a frame of iron
// legs; and the low house a keeper lives in. All of it is round one upright line, `Axis`.
import { clamp, Face, look, METAL, mix, PANE, shade, TAU, TILE, WOOD, type Look, type P2, type P3, type Stamp, type Work } from './work';
import { skeleton } from '../houses-skeleton';

/** An upright line, and the plan of what stands about it: how many sides, the way the first of them looks (radians from x to z), and whether they are flats. */
export interface Axis { x: number; z: number; n: number; face: number; flat: boolean }
export const axis = (x: number, z: number, sides: number, face: number, fine: number): Axis => (sides ? { x, z, n: sides, face, flat: true } : { x, z, n: fine > 1 ? 40 : fine ? 24 : 14, face, flat: false });
const phase = (a: Axis): number => a.face + Math.PI / a.n, wide = (a: Axis): number => (a.flat ? 1 / Math.cos(Math.PI / a.n) : 1);
/** the angle of a place on the skin: `u` counts sides from left to right as one sees it from outside, the middle of the first is 0.5 */
const angle = (a: Axis, u: number): number => phase(a) - (u * TAU) / a.n;
export const sideAt = (a: Axis, ang: number): number => { let u = ((phase(a) - ang) * a.n) / TAU; u %= a.n; return u < 0 ? u + a.n : u; };
/** its corners at a half width, left to right */
export const corners = (a: Axis, r: number): P2[] => Array.from({ length: a.n }, (_, i): P2 => { const t = angle(a, i), R = r * wide(a); return [a.x + R * Math.cos(t), a.z + R * Math.sin(t)]; });
/** Something that runs all round: half width and height, from below up. */
export function band(w: Work, a: Axis, y: number, line: readonly P2[]): void { const k = wide(a); w.lathe(a.x, y, a.z, line.map(([r, h]): P2 => [r * k, h]), a.n, { flat: a.flat, phase: phase(a) }); }
/** A wall's frame that touches the skin at side `u`, half width r, height y. */
export function onSkin(a: Axis, u: number, r: number, y: number): Face {
  const i = Math.floor(u), m = a.flat ? angle(a, i + 0.5) : angle(a, u), d = a.flat ? (u - i - 0.5) * 2 * r * Math.tan(Math.PI / a.n) : 0; // (d: along the flat from its middle, to the right)
  return new Face(a.x + r * Math.cos(m) + d * Math.sin(m), a.z + r * Math.sin(m) - d * Math.cos(m), Math.sin(m), -Math.cos(m), y);
}

// ---- the daymark -------------------------------------------------------------------------------------------------------------------------------------
/** How it is painted: all one, in rings that change at the given heights, in a screw of `starts` ribbons that climb `rise` metres a turn, in lozenges, or in upright halves. */
export interface Paint { kind: 'plain' | 'rings' | 'screw' | 'lozenge' | 'upright'; looks: Look[]; at?: number[]; starts?: number; rise?: number }
export const plain = (l: Look): Paint => ({ kind: 'plain', looks: [l] });
type Poly = P2[];
const clip = (p: Poly, A: number, B: number, C: number): Poly => { const o: Poly = []; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[j], b = p[i], d = A * a[0] + B * a[1] + C, e = A * b[0] + B * b[1] + C; if (d >= 0 !== e >= 0) { const t = d / (d - e); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } if (e >= 0) o.push(b); } return o.length > 2 ? o : []; };
const cutBy = (ps: Poly[], A: number, B: number, C: number): Poly[] => ps.flatMap((p) => [clip(p, A, B, C), clip(p, -A, -B, -C)]).filter((p) => p.length);

export interface Hole { u: number; /** half its width, metres */ hw: number; y0: number; y1: number }
/** The skin itself: `prof` half width and height from below up, breaking wherever it bends. Holes lie on it by side and height. */
export function skin(w: Work, a: Axis, prof: readonly P2[], paint: Paint, holes: readonly Hole[] = []): void {
  const k = wide(a), n = a.n, tan = 2 * Math.tan(Math.PI / n);
  for (let q = 0; q + 1 < prof.length; q++) {
    const [r0, y0] = prof[q], [r1, y1] = prof[q + 1]; if (y1 - y0 < 1e-4) continue;
    const rAt = (y: number): number => r0 + ((r1 - r0) * (y - y0)) / (y1 - y0), sl = (r0 - r1) / (y1 - y0), ln = Math.hypot(1, sl), mine = holes.filter((h) => h.y1 > y0 && h.y0 < y1);
    for (let i = 0; i < n; i++) {
      let ps: Poly[] = [[[0, y0], [1, y0], [1, y1], [0, y1]]];
      for (const h of mine) for (const turn of [0, n, -n]) {
        const hw = h.hw / (tan * rAt(clamp((h.y0 + h.y1) / 2, y0, y1))), t0 = h.u + turn - i - hw, t1 = h.u + turn - i + hw; if (t1 <= 0 || t0 >= 1) continue;
        ps = ps.flatMap((p) => { const mid = clip(clip(p, 0, 1, -h.y0), 0, -1, h.y1); return [clip(p, 0, -1, h.y0), clip(p, 0, 1, -h.y1), clip(mid, -1, 0, t0), clip(mid, 1, 0, -t1)].filter((o) => o.length); });
      }
      if (paint.kind === 'rings') for (const y of paint.at!) if (y > y0 && y < y1) ps = cutBy(ps, 0, 1, -y);
      const rib = paint.kind === 'screw' || paint.kind === 'lozenge' ? paint.rise! / (2 * paint.starts!) : 0, up = rib ? paint.rise! / n : 0;
      if (rib) for (const s of paint.kind === 'screw' ? [1] : [1, -1]) for (let c = Math.floor((y0 - Math.max(0, s * up * (i + 1), s * up * i)) / rib) - 1; c * rib + Math.min(s * up * i, s * up * (i + 1)) < y1; c++) ps = cutBy(ps, -s * up, 1, -(c * rib + s * up * i));
      for (const p of ps) {
        let mt = 0, my = 0; for (const c of p) { mt += c[0] / p.length; my += c[1] / p.length; }
        const lk = paint.kind === 'rings' ? paint.at!.filter((y) => y <= my).length : paint.kind === 'screw' ? Math.floor((my - up * (i + mt)) / rib) : paint.kind === 'lozenge' ? Math.floor((my - up * (i + mt)) / rib) + Math.floor((my + up * (i + mt)) / rib) : paint.kind === 'upright' ? Math.floor((i * paint.starts! * 2) / n) : 0, L = paint.looks[((lk % paint.looks.length) + paint.looks.length) % paint.looks.length];
        w.use(L); const o = w.corners;
        for (const [t, y] of p) {
          const R = rAt(y) * k, A = angle(a, i), B = angle(a, i + 1), m = a.flat ? angle(a, i + 0.5) : angle(a, i + t), c = Math.cos(m) / ln, s = Math.sin(m) / ln;
          w.v(a.x + R * mix(Math.cos(A), Math.cos(B), t), y, a.z + R * mix(Math.sin(A), Math.sin(B), t), c, sl / ln, s, a.flat ? undefined : angle(a, i + t) * R + 500);
        }
        for (let j = 1; j + 1 < p.length; j++) w.tri(o, o + j, o + j + 1);
      }
    }
  }
}

// ---- what is in the holes -----------------------------------------------------------------------------------------------------------------------------
export interface Dress { /** half its width */ hw: number; /** its height, the arch in it */ h: number; arch: boolean; /** how wide its surround is, how far it stands out */ rim: number; out: number; deep: number; trim: Look; /** panes across and up */ bars: readonly [number, number]; sash: Look; fill?: 'glass' | 'door' | 'louver' | 'blind' | 'open'; /** a pointed arch rather than a round one */ point?: boolean; sill?: boolean; hood?: boolean; /** shutters folded back on the wall */ shut?: Look }
const DARK = look(PANE, '#39444c');
/** The line of an opening round about, from its left foot up and over; the hole lies to the right. */
const opening = (hw: number, h: number, arch: boolean, fine: number, point = false): P2[] => { if (!arch) return [[-hw, 0], [-hw, h], [hw, h], [hw, 0]]; if (point) { const m = fine > 1 ? 6 : 3, top = hw * 1.35, side = (s: number): P2[] => Array.from({ length: m + 1 }, (_, i): P2 => { const t = i / m; return [s * hw * Math.cos(t * Math.PI / 2) ** 0.8, h - top + top * Math.sin((t * Math.PI) / 2) ** 0.92]; }); return [[-hw, 0], ...side(-1), ...side(1).reverse().slice(1), [hw, 0]]; } const m = fine > 1 ? 10 : 6; return [[-hw, 0], ...Array.from({ length: m + 1 }, (_, i): P2 => { const t = Math.PI * (1 - i / m); return [hw * Math.cos(t), h - hw + hw * Math.sin(t)]; }), [hw, 0]]; };
/** Sets a window or door on a frame whose origin is the middle of its sill. The wall behind must have a hole `hw + rim/2` wide or so. */
export function dress(w: Work, F: Face, d: Dress): void {
  const { hw, h, rim, out } = d, line = opening(hw, h, d.arch, w.fine, d.point), r = Math.max(rim, 0.04), foot = d.fill === 'door' ? 0 : -r, outer: P2[] = [[-hw - r, foot], [hw + r, foot], [hw + r, h + r], [-hw - r, h + r]];
  w.use(d.trim);
  if (d.fill === 'door') { w.wall(F, [[-hw - r, 0], ...line, [hw + r, 0], [hw + r, h + r], [-hw - r, h + r]], [], out); } else w.wall(F, outer, [line], out);
  for (let i = 0; i < 4; i++) { const a = outer[i], b = outer[(i + 1) % 4]; w.flat([F.at(b[0], b[1], out), F.at(a[0], a[1], out), F.at(a[0], a[1], -0.35), F.at(b[0], b[1], -0.35)]); }
  w.reveal(F, line, out, -d.deep - (d.fill === 'louver' ? 0.25 : d.fill === 'open' ? 0.6 : 0), 0, d.fill !== 'door');
  if (d.sill && w.fine) w.block(F, -hw - r - 0.05, hw + r + 0.05, -r - 0.02, 0, out + 0.07, out - 0.05);
  if (d.hood && w.fine) w.block(F, -hw - r - 0.06, hw + r + 0.06, h + r - 0.03, h + r + 0.09, out + 0.11, out - 0.05, 0.04);
  if (d.shut && w.fine && d.fill !== 'door') for (const s of [-1, 1]) { const e = s * (hw + 0.03), f = s * (hw * 1.92 + 0.03), u0 = Math.min(e, f), u1 = Math.max(e, f), top = d.arch ? h - hw * 0.5 : h; w.use(d.shut); w.block(F, u0, u1, 0.02, top, out + 0.05, 0, 0, true); if (w.fine > 1) for (let y = 0.12; y < top - 0.1; y += 0.11) w.block(F, u0 + 0.05, u1 - 0.05, y, y + 0.035, out + 0.066, out + 0.05, 0.03, false); }
  if (d.fill === 'door') {
    w.use(d.sash).wall(F, line, [], -d.deep); if (!w.fine) return;
    const top = d.arch ? h - hw : h; for (const s of [-1, 1]) for (const [y0, y1] of [[0.14, top * 0.42], [top * 0.48, top - 0.12]]) w.block(F, Math.min(s * 0.07, s * (hw - 0.1)), Math.max(s * 0.07, s * (hw - 0.1)), y0, y1, -d.deep + 0.03, -d.deep); return;
  }
  if (d.fill === 'blind') { w.use(d.sash).wall(F, line, [], -d.deep); return; }
  if (d.fill === 'open') { w.use(look(PANE, '#14171a')).wall(F, line, [], -d.deep - 0.6); w.use(d.trim); for (let i = 1; i < d.bars[0]; i++) { const u = -hw + (2 * hw * i) / d.bars[0]; w.lathe(F.at(u, 0, 0)[0] - F.at(0, 0, 0)[0] + F.at(0, 0, -d.deep * 0.5)[0], F.y, F.at(u, 0, 0)[2] - F.at(0, 0, 0)[2] + F.at(0, 0, -d.deep * 0.5)[2], [[0.16, 0], [0.16, 0.12], [0.1, 0.18], [0.1, h - hw * 1.35], [0.17, h - hw * 1.2], [0.17, h - hw * 1.1]], 8, { flat: false }); } if (d.bars[0] === 2 && d.arch) { const ys = d.point ? h - hw * 1.35 : h - hw, top = line.slice(1, -1), sc = (c: number): P2[] => Array.from({ length: 9 }, (_, i): P2 => [c + (hw / 2 - 0.04) * Math.cos((i / 8) * Math.PI), ys + (hw / 2 - 0.04) * (d.point ? 1.25 : 1) * Math.sin((i / 8) * Math.PI)]); w.wall(F, [[-hw, ys], ...top, [hw, ys], ...sc(hw / 2), ...sc(-hw / 2)], [], -d.deep * 0.4); } return; }
  if (d.fill === 'louver') { w.use(look(PANE, '#15181a')).wall(F, line, [], -d.deep - 0.25); w.use(d.sash); const m = Math.max(3, Math.round(h / (w.fine > 1 ? 0.24 : 0.5))); for (let i = 0; i < m; i++) { const y = ((i + 0.5) * h) / m, e = d.arch && y > h - hw ? Math.sqrt(Math.max(0, hw * hw - (y - h + hw) ** 2)) * (d.point ? 0.86 : 1) : hw; if (e > 0.05) { const q: P3[] = [F.at(-e, y - 0.09, -d.deep + 0.12), F.at(e, y - 0.09, -d.deep + 0.12), F.at(e, y + 0.09, -d.deep - 0.1), F.at(-e, y + 0.09, -d.deep - 0.1)]; w.flat(q); w.flat(q.reverse()); } } return; }
  w.use(DARK).wall(F, line, [], -d.deep); if (!w.fine) return;
  const b = 0.035, z = -d.deep + 0.045, [nx, ny] = d.bars, up = (u: number): number => (d.arch ? h - hw + Math.sqrt(Math.max(0, hw * hw - u * u)) : h); w.use(d.sash);
  w.sweep(F, line, [[0, z], [-0.055, z], [-0.055, -d.deep]], true);
  for (let i = 1; i < nx; i++) { const u = -hw + (2 * hw * i) / nx; w.block(F, u - b / 2, u + b / 2, 0, up(u), z - 0.01, -d.deep, 0, false); }
  for (let i = 1; i < ny; i++) { const y = (h * i) / ny, e = d.arch && y > h - hw ? Math.sqrt(Math.max(0, hw * hw - (y - h + hw) ** 2)) : hw; w.block(F, -e, e, y - b / 2, y + b / 2, z + (ny > 2 && i === ny >> 1 ? 0.02 : 0), -d.deep, 0, false); }
}
/** The hole a dressed window needs. */
export const holeOf = (u: number, y: number, d: Dress): Hole => ({ u, hw: d.hw + Math.max(d.rim, 0.04) * 0.6, y0: y - (d.fill === 'door' ? 0 : d.rim * 0.6), y1: y + d.h + d.rim * 0.6 });
/** Steps before a door, down to the ground. */
export function steps(w: Work, F: Face, hw: number, rise: number, l: Look): void { const n = Math.max(1, Math.round(rise / 0.18)); w.use(l); for (let i = 0; i < n; i++) w.block(F, -hw - 0.15 * Math.min(3, n - i), hw + 0.15 * Math.min(3, n - i), i ? (rise * i) / n : -0.4, (rise * (i + 1)) / n, 0.35 + 0.3 * (n - i), -0.2); }

// ---- gallery and rail ---------------------------------------------------------------------------------------------------------------------------------
export type Rail = 'bars' | 'posts' | 'lattice' | 'wall' | 'none';
/** A rail round a floor: at half width r, on height y. */
export function rail(w: Work, a: Axis, r: number, y: number, kind: Rail, l: Look, h = 1.05): void {
  if (kind === 'none') return; w.use(l);
  if (kind === 'wall') { band(w, a, y, [[r, 0], [r, h - 0.14], [r + 0.06, h - 0.14], [r + 0.06, h], [r - 0.26, h], [r - 0.26, h - 0.14], [r - 0.2, h - 0.14], [r - 0.2, 0]]); return; }
  const c = a.flat ? corners(a, r) : corners({ ...a, n: w.fine > 1 ? 32 : 16 }, r), P = (q: P2, h_: number): P3 => [q[0], y + h_, q[1]], loop = (h_: number, t: number): void => w.tube([...c, c[0], c[1]].map((q) => P(q, h_)), t, w.fine > 1 ? 5 : 3, false);
  let all = 0; const len = c.map((q, i) => { const o = c[(i + 1) % c.length], d = Math.hypot(o[0] - q[0], o[1] - q[1]); all += d; return d; });
  const at = (s: number): P2 => { s = ((s % all) + all) % all; let i = 0; while (s > len[i] && i < len.length - 1) s -= len[i++]; const p = c[i], q = c[(i + 1) % c.length], t = s / len[i]; return [mix(p[0], q[0], t), mix(p[1], q[1], t)]; };
  loop(h, 0.032); if (w.fine) { loop(0.12, 0.018); loop(h * 0.55, 0.018); }
  const m = a.flat ? a.n * Math.max(1, Math.round(len[0] / 1.5)) : Math.max(8, Math.round(all / 1.35)); for (let i = 0; i < m; i++) { const q = at((i * all) / m); w.tube([P(q, 0), P(q, h + 0.05)], 0.03, 4, false); }
  if (w.fine < 2) return;
  if (kind === 'bars') { const n = Math.round(all / 0.16); for (let i = 0; i < n; i++) { const q = at((i * all) / n); w.tube([P(q, 0.1), P(q, h)], 0.011, 3, false); } }
  if (kind === 'lattice') for (let i = 0; i < m; i++) { const p = at((i * all) / m), q = at(((i + 1) * all) / m); w.tube([P(p, 0.12), P(q, h)], 0.013, 3, false); w.tube([P(p, h), P(q, 0.12)], 0.013, 3, false); }
}
export type Under = 'cove' | 'brackets' | 'corbels' | 'mould' | 'bare';
/** The floor of a gallery, its upper side at y, out to `R`, off a tower of half width r; and what carries it. Says how far below it that begins. */
export function floorOut(w: Work, a: Axis, r: number, R: number, y: number, under: Under, stone: Look, iron: Look): number {
  const o = R - r, slab = under === 'brackets' ? 0.12 : 0.24; w.use(under === 'brackets' ? iron : stone);
  band(w, a, y, [[r - 0.3, -slab], [R - 0.05, -slab], [R, -slab + 0.05], [R, 0], [0, 0]]);
  if (under === 'bare') return slab;
  if (under === 'cove') { const h = o * 1.25; band(w, a, y - slab, Array.from({ length: 7 }, (_, i): P2 => { const t = (i / 6) * (Math.PI / 2); return [r + 0.02 + (o - 0.12) * (1 - Math.cos(t)), -h + h * Math.sin(t)]; })); band(w, a, y - slab - h, [[r - 0.05, -0.16], [r + 0.09, -0.1], [r + 0.09, 0], [r, 0.03]]); return slab + h + 0.16; }
  if (under === 'mould') { const h = o * 0.9; band(w, a, y - slab, [[r - 0.05, -h - 0.22], [r + 0.08, -h - 0.16], [r + 0.08, -h], [r + o * 0.3, -h * 0.8], [r + o * 0.42, -h * 0.5], [r + o * 0.42, -h * 0.4], [r + o * 0.75, -h * 0.12], [r + o * 0.88, 0]]); return slab + h + 0.22; }
  // brackets of iron or stone, one after another
  const n = a.flat ? a.n * Math.max(2, Math.round((2 * r * Math.tan(Math.PI / a.n)) / (under === 'corbels' ? 0.85 : 1.1))) : Math.max(8, Math.round((TAU * r) / (under === 'corbels' ? 0.85 : 1.25))), h = under === 'corbels' ? Math.max(0.5, o * 0.95) : Math.max(0.6, o * 1.15), e = o * 0.86, t = under === 'corbels' ? 0.17 : 0.05;
  const st: Stamp = w.stamp((s) => { const F = new Face(0, 0, 1, 0); s.use(under === 'corbels' ? stone : iron);
    const side: P2[] = under === 'corbels' ? [[0, -h], [e * 0.3, -h * 0.94], [e * 0.36, -h * 0.66], [e * 0.66, -h * 0.58], [e * 0.72, -h * 0.32], [e, -h * 0.24], [e, 0], [0, 0]] : [[0, -h], [0.06, -h], [e * 0.28, -h * 0.5], [e * 0.62, -h * 0.2], [e, -0.09], [e, 0], [0, 0]];
    s.cap(side.map(([q, v]) => F.at(-t, v, q))); s.cap(side.map(([q, v]) => F.at(t, v, q)).reverse()); for (let i = 0; i + 1 < side.length - 1; i++) { const [q0, v0] = side[i], [q1, v1] = side[i + 1]; s.flat([F.at(-t, v0, q0), F.at(t, v0, q0), F.at(t, v1, q1), F.at(-t, v1, q1)]); } });
  for (let i = 0; i < n; i++) w.put(st, onSkin(a, a.flat ? Math.floor((i * a.n) / n) + (((i * a.n) / n) % 1) + a.n / n / 2 : ((i + 0.5) * a.n) / n, r - 0.03, y - slab));
  if (under === 'corbels') { w.use(stone); band(w, a, y - slab, [[r - 0.04, -h - 0.26], [r + 0.08, -h - 0.2], [r + 0.08, -h - 0.04], [r - 0.02, -h]]); }
  return slab + h + 0.26;
}

// ---- the lantern --------------------------------------------------------------------------------------------------------------------------------------
export interface Lamp { r: number; /** the low wall under the glass */ foot: number; glass: number; cap: number; /** its bars and cap, that low wall */ frame: Look; roof: Look; wall: Look; bars: 'upright' | 'diamond'; dome: 'cone' | 'bowl' | 'ogee' | 'low'; sides: number; lens: boolean }
export const lampHigh = (l: Lamp): number => l.foot + l.glass + l.cap + l.r * 0.42;
/** A glazed room for the light, standing on height y. One looks through it. */
export function lantern(w: Work, x: number, z: number, y: number, l: Lamp, face: number): void {
  const n = l.sides, A = (i: number): number => face + ((i + 0.5) * TAU) / n, R = l.r, p = (i: number, r: number, h: number): P3 => [x + r * Math.cos(A(i)), y + h, z + r * Math.sin(A(i))], g0 = l.foot, g1 = l.foot + l.glass, fl = { flat: true, phase: face + Math.PI / n };
  w.use(l.wall).lathe(x, y, z, [[R + 0.05, 0], [R + 0.05, 0.1], [R, 0.14], [R, g0 - 0.12], [R + 0.08, g0 - 0.1], [R + 0.08, g0], [0, g0]], Math.max(n, 16), { phase: face });
  w.use(l.frame); const t = w.fine ? 0.036 : 0.05, rows = w.fine ? (l.glass > 1.9 ? 3 : 2) : 1;
  if (l.bars === 'upright') { for (let i = 0; i < n; i++) w.tube([p(i, R, g0), p(i, R, g1)], t, 4, false); for (let k = 1; k < rows; k++) for (let i = 0; i < n; i++) w.tube([p(i, R, g0 + (l.glass * k) / rows), p(i + 1, R, g0 + (l.glass * k) / rows)], 0.022, 4, false); }
  else for (let i = 0; i < n; i++) for (const s of [1, -1]) w.tube(Array.from({ length: 5 }, (_, k) => p(i + (s * k * 2) / 4, R, g0 + (l.glass * k) / 4)), 0.024, 4, false);
  // the lens: rings of glass prisms in a frame of brass, a barrel's shape
  if (l.lens) {
    const h = l.glass * 0.86, r = Math.min(R * 0.56, h * 0.5), m = w.fine > 1 ? 13 : w.fine ? 5 : 2, line: P2[] = []; for (let i = 0; i <= m; i++) { const v = i / m, b = r * (0.62 + 0.38 * Math.sin(Math.PI * v) ** 0.8); line.push([b * 0.93, v * h]); if (i < m) line.push([b * 1.03, (v + 0.62 / m) * h]); }
    w.use(look(PANE, '#b9cbbd')).lathe(x, y + g0 + l.glass * 0.07, z, line, w.fine > 1 ? 16 : 10, { flat: false });
    if (w.fine) { w.use(look(METAL, '#94794a')); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; w.tube(Array.from({ length: 5 }, (_, k): P3 => { const v = k / 4, b = r * (0.62 + 0.38 * Math.sin(Math.PI * v) ** 0.8) * 1.05; return [x + b * Math.cos(a), y + g0 + l.glass * 0.07 + v * h, z + b * Math.sin(a)]; }), 0.022, 4, false); } w.lathe(x, y + g0, z, [[r * 0.5, 0], [r * 0.5, l.glass * 0.07], [r * 0.66, l.glass * 0.08]], 12); }
  }
  // the cap: a gutter that stands out over the glass, a shell of sheets with a rib on every seam, a ball to let the heat out, a rod and a vane
  const e = R + 0.16, c = l.cap, dome: P2[] = l.dome === 'cone' ? [[e, 0], [R * 0.52, c * 0.62], [R * 0.2, c]] : l.dome === 'low' ? [[e, 0], [R * 0.7, c * 0.42], [R * 0.36, c * 0.8], [R * 0.16, c]] : l.dome === 'ogee' ? [[e, 0], [R * 0.95, c * 0.2], [R * 0.74, c * 0.48], [R * 0.42, c * 0.7], [R * 0.22, c * 0.84], [R * 0.14, c]] : Array.from({ length: 8 }, (_, i): P2 => { const t = (i / 7) * 1.42; return [e * Math.cos(t), (c * Math.sin(t)) / Math.sin(1.42)]; });
  w.use(l.roof).lathe(x, y + g1, z, [[0, 0.3], [R - 0.12, -0.02], [e, -0.02], [e + 0.05, 0.05], [e + 0.05, 0.15], [e - 0.02, 0.15]], Math.max(16, n), fl); w.lathe(x, y + g1 + 0.12, z, dome, Math.max(n, l.dome === 'cone' || l.dome === 'low' ? n : 24), l.dome === 'cone' || l.dome === 'low' ? fl : {});
  if (w.fine) for (let i = 0; i < n; i++) w.tube(dome.map(([r, h]) => p(i, r + 0.015, g1 + 0.12 + h)), 0.024, 4, false);
  const top = y + g1 + 0.12 + c, b = R * 0.17; w.lathe(x, top, z, [[b * 0.75, -0.05], [b * 0.75, b * 0.7], [b * 1.35, b * 1.1], [b * 1.5, b * 1.9], [b * 1.1, b * 2.6], [b * 0.4, b * 2.95], [0, b * 3]], 12);
  w.tube([[x, top + b * 2.8, z], [x, top + b * 2.8 + R * 0.75, z]], 0.022, 4); if (w.fine > 1) { const v = top + b * 2.8 + R * 0.42, d: P2 = [Math.cos(face + 0.9), Math.sin(face + 0.9)]; w.tube([[x - d[0] * 0.42, v, z - d[1] * 0.42], [x + d[0] * 0.5, v, z + d[1] * 0.5]], 0.014, 3); for (const s of [1, -1]) { const q: P3[] = [[x - d[0] * 0.45, v - 0.12, z - d[1] * 0.45], [x - d[0] * 0.1, v, z - d[1] * 0.1], [x - d[0] * 0.45, v + 0.12, z - d[1] * 0.45]]; w.flat(s > 0 ? q : q.reverse()); } }
}

// ---- legs of iron -------------------------------------------------------------------------------------------------------------------------------------
/** Legs that lean in as they rise, tied by level rings and crossed rods. */
export function legs(w: Work, x: number, z: number, n: number, face: number, r0: number, r1: number, y0: number, y1: number, floors: number, l: Look, thick: number): void {
  const p = (i: number, k: number): P3 => { const t = k / floors, a = face + ((i + 0.5) * TAU) / n, r = mix(r0, r1, t); return [x + r * Math.cos(a), mix(y0, y1, t), z + r * Math.sin(a)]; }; w.use(l);
  for (let i = 0; i < n; i++) { w.tube([p(i, 0), p(i, floors)], thick, w.fine > 1 ? 8 : 4, false); for (let k = 0; k < floors; k++) { w.tube([p(i, k + 1), p(i + 1, k + 1)], thick * 0.62, 4, false); if (w.fine || k % 2 === 0) { w.tube([p(i, k), p(i + 1, k + 1)], thick * 0.3, 3, false); w.tube([p(i + 1, k), p(i, k + 1)], thick * 0.3, 3, false); } } w.lathe(p(i, 0)[0], y0, p(i, 0)[2], [[thick * 2.6, -0.5], [thick * 2.6, 0.35], [thick * 1.2, 0.5]], 8); }
}

// ---- a low house --------------------------------------------------------------------------------------------------------------------------------------
export interface Home { ring: P2[]; /** to the eave */ high: number; floors: number; roof: 'flat' | 'hip' | 'gable' | 'mansard'; pitch: number; eave: number; wall: Look; trim: Look; top: Look; plinth: Look; win: Dress; /** cut stones up the corners */ quoins: boolean; /** the way out of its door */ out: P2; chimneys: number; chimney?: Look; luck: (k: number) => number; /** no windows within this circle */ keep?: { x: number; z: number; r: number }; door: Look; /** boards rather than plaster: posts at the corners */ boards?: boolean }
const lengthOf = (a: P2, b: P2): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** Pushes a ring out by so much, corner by corner. */
export const push = (ring: readonly P2[], d: number): P2[] => ring.map((p, i) => { const a = ring[(i + ring.length - 1) % ring.length], b = ring[(i + 1) % ring.length], l = lengthOf(a, p) || 1, m = lengthOf(p, b) || 1, u: P2 = [(p[0] - a[0]) / l, (p[1] - a[1]) / l], v: P2 = [(b[0] - p[0]) / m, (b[1] - p[1]) / m], k = d / Math.max(0.35, 1 + u[0] * v[0] + u[1] * v[1]); return [p[0] - (u[1] + v[1]) * k, p[1] + (u[0] + v[0]) * k]; });
/** Walls with windows in even steps, a door, a plinth, a cornice, and a roof. Says where the door is and how high its roof goes. */
export function home(w: Work, h: Home): { door: P2; face: P2; top: number } {
  const R = h.ring, n = R.length, H = h.high, fh = H / h.floors, d = h.win; let best = -Infinity, at = 0;
  R.forEach((a, i) => { const b = R[(i + 1) % n], l = lengthOf(a, b), nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, v = (nx * h.out[0] + nz * h.out[1]) * 2 + Math.min(1, l / 9); if (l > 2.2 && v > best) { best = v; at = i; } });
  let door: P2 = [0, 0], face: P2 = [0, 1];
  R.forEach((a, i) => {
    const b = R[(i + 1) % n], L = lengthOf(a, b), F = Face.of(a, b), holes: P2[][] = [], set: { u: number; y: number; d: Dress }[] = [], step = 2.7 + 0.5 * h.luck(30), m = L < 1.9 ? 0 : Math.max(1, Math.floor((L - 0.9) / step)), front = i === at, mid = m >> 1;
    for (let f = 0; f < h.floors; f++) for (let j = 0; j < m; j++) {
      const u = (L * (j + 0.5)) / m, y = f * fh + 0.95, q = F.at(u, y, 0.4), entry = front && !f && j === mid; if (h.keep && Math.hypot(q[0] - h.keep.x, q[2] - h.keep.z) < h.keep.r) continue; if (!entry && !front && h.luck(100 + i * 31 + j * 7) < 0.14) continue;
      const D: Dress = entry ? { ...d, hw: 0.56, h: Math.min(2.25, fh - 0.55), fill: 'door', sash: h.door, sill: false, deep: 0.22 } : { ...d, h: Math.min(d.h, fh - 1.35) }, y0 = entry ? 0.3 : y, r = D.rim * 0.6; if (D.h < 0.5) continue;
      set.push({ u, y: y0, d: D }); holes.push([[u - D.hw - r, y0 - (entry ? 0 : r)], [u + D.hw + r, y0 - (entry ? 0 : r)], [u + D.hw + r, y0 + D.h + r], [u - D.hw - r, y0 + D.h + r]]);
      if (entry) { const o = F.at(u, 0, 0); door = [o[0], o[2]]; face = [-F.uz, F.ux]; }
    }
    w.use(h.wall).wall(F, [[0, 0], [L, 0], [L, H], [0, H]], holes); for (const s of set) dress(w, F.move(s.u, s.y), s.d);
    if (front) steps(w, F.move((L * (mid + 0.5)) / Math.max(1, m)), 0.6, 0.3, h.plinth);
    if (h.quoins && w.fine) { w.use(h.trim); for (const [e, s] of [[0, 1], [L, -1]] as const) for (let k = 0, y = 0.35; y < H - 0.5; k++, y += 0.34) { const q = k % 2 ? 0.3 : 0.5; if (L > 1.6) w.block(F, Math.min(e, e + s * q), Math.max(e, e + s * q), y, y + 0.33, 0.035, 0, 0, false); } }
    if (h.boards) { w.use(h.trim); if (L > 0.8) { w.block(F, -0.02, 0.14, 0.3, H, 0.03); w.block(F, L - 0.14, L + 0.02, 0.3, H, 0.03); } }
  });
  w.use(h.plinth).course(R, 0, [[0.07, -0.5], [0.07, 0.24], [0, 0.32]]);
  let top = H; const box = [0, 1].map((k) => { const v = R.map((p) => p[k]); return Math.max(...v) - Math.min(...v); }); void box;
  if (h.roof === 'flat') { w.use(h.trim).course(R, H, [[0, -0.5], [0.05, -0.46], [0.05, -0.36], [0.16, -0.2], [0.24, -0.12], [0.24, 0], [0.04, 0.05]]); const inn = push(R, -0.22); w.use(h.wall).course(R, H, [[0.03, 0.02], [0.03, 0.55]]); w.use(h.trim).course(R, H + 0.55, [[0.03, 0], [0.08, 0.02], [0.08, 0.1], [-0.25, 0.12]]); w.use(h.wall).course([...inn].reverse(), H, [[0, 0], [0, 0.62]]); w.use(h.top).lid([R], H + 0.05); top = H + 0.65; }
  else {
    const out = push(R, h.eave), tile = h.top.of === TILE, y0 = H - 0.02;
    const long = R.length === 4 ? (lengthOf(R[0], R[1]) > lengthOf(R[1], R[2]) ? 0 : 1) : -1; w.use(h.trim);
    // the eave: all round under a hip, only along the two long walls under a gable
    if (h.roof === 'gable' && long >= 0) for (const k of [long, long + 2]) { const a = R[k % 4], b = R[(k + 1) % 4], F = Face.of(a, b, y0), L = lengthOf(a, b); w.block(F, -h.eave, L + h.eave, -0.16, 0.05, h.eave); for (const u of [0, L + h.eave]) w.flat([F.at(u, -0.16, 0), F.at(u - h.eave, -0.16, 0), F.at(u - h.eave, 0.05, 0), F.at(u, 0.05, 0)]); w.block(F, 0, L, -0.3, -0.16, h.boards ? 0.05 : 0.1); }
    else { w.course(R, H, h.boards ? [[0, -0.3], [0.05, -0.28], [0.05, 0]] : [[0, -0.32], [0.08, -0.24], [0.08, -0.14], [0.2, 0]]); w.course(out, y0, [[0, -0.16], [0, 0.03]]); w.lid([out], y0 - 0.14, false); }
    if (h.roof === 'gable' && long >= 0) {
      const q = [0, 1, 2, 3].map((k) => out[(k + long) % 4]), half = lengthOf(q[1], q[2]) / 2, rise = half * h.pitch, m0: P2 = [(q[3][0] + q[0][0]) / 2, (q[3][1] + q[0][1]) / 2], m1: P2 = [(q[1][0] + q[2][0]) / 2, (q[1][1] + q[2][1]) / 2], y1 = y0 + rise, f = (a: P2, b: P2, c: P2, d_: P2): void => { const run = (p: P3): number => ((p[0] - a[0]) * (b[0] - a[0]) + (p[2] - a[1]) * (b[1] - a[1])) / lengthOf(a, b) + 1000; for (const [t, s] of [[0.05, 1], [-0.07, -1]] as const) { const v: P3[] = [[a[0], y0 + t, a[1]], [b[0], y0 + t, b[1]], [c[0], y1 + t, c[1]], [d_[0], y1 + t, d_[1]]]; w.use(s > 0 ? h.top : h.trim).flat(s > 0 ? v : v.reverse(), tile && s > 0 ? run : undefined); } };
      f(q[0], q[1], m1, m0); f(q[2], q[3], m0, m1); const g = [0, 1, 2, 3].map((k) => R[(k + long) % 4]), hh = (half - h.eave) * h.pitch + h.eave * h.pitch;
      for (const [a, b] of [[g[1], g[2]], [g[3], g[0]]]) { const m: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], F = Face.of(a, b, H), L = lengthOf(a, b); w.use(h.wall).cap([[a[0], H - 0.02, a[1]], [b[0], H - 0.02, b[1]], [m[0], H + hh - 0.03, m[1]]]); if (hh > 2.2 && !(h.keep && Math.hypot(m[0] - h.keep.x, m[1] - h.keep.z) < h.keep.r)) dress(w, F.move(L / 2, 0.45, 0.06), { ...d, h: Math.min(1.1, hh * 0.36), hw: Math.min(d.hw, 0.42), deep: 0.03, out: 0.05 }); w.use(h.trim); for (const e of [a, b]) { const o = F.at(e === a ? -h.eave : L + h.eave, -0.06, h.eave), p2 = F.at(L / 2, rise - 0.06, h.eave); w.tube(e === a ? [o, p2] : [p2, o], 0.09, 4); } }
      w.use(h.top.of === TILE ? h.top : h.trim).tube([[m0[0], y1 + 0.05, m0[1]], [m1[0], y1 + 0.05, m1[1]]], 0.09, 6); top = y1;
    } else {
      const stop = h.roof === 'mansard' ? 1.1 : Infinity, pit = h.roof === 'mansard' ? 2 : h.pitch, sk = skeleton([out.flatMap((p) => [p[0], p[1]])], stop);
      if (sk) { const P = (k: number): P3 => { top = Math.max(top, y0 + sk.nodes[k * 3 + 2] * pit); return [sk.nodes[k * 3], y0 + 0.03 + sk.nodes[k * 3 + 2] * pit, sk.nodes[k * 3 + 1]]; };
        sk.faces.forEach((f, i) => { const a = out[i], b = out[(i + 1) % n], q = [P(i), P((i + 1) % n), ...f.map(P)], l = lengthOf(a, b), run = (p: P3): number => ((p[0] - a[0]) * (b[0] - a[0]) + (p[2] - a[1]) * (b[1] - a[1])) / l + 1000; w.use(h.top); if (tile && q.length <= 4) w.flat(q, run); else w.cap(q); });
        if (sk.left.length) for (const r of sk.left) { const e = r.map((k): P2 => [sk.nodes[k * 3], sk.nodes[k * 3 + 1]]); w.use(h.top).lid([e], y0 + 0.03 + stop * pit); w.use(h.trim).course(e, y0 + stop * pit, [[0, -0.1], [0.1, -0.05], [0.1, 0.08], [-0.1, 0.1]]); }
      } else w.use(h.top).lid([out], y0 + 0.1);
    }
  }
  if (h.chimneys && w.fine) { const c = h.chimney ?? h.wall; let cx = 0, cz = 0; for (const p of R) { cx += p[0] / n; cz += p[1] / n; } for (let k = 0; k < h.chimneys; k++) { const p = R[(k * 2 + 1) % n], q = R[(k * 2 + 2) % n], x = mix((p[0] + q[0]) / 2, cx, 0.62), z = mix((p[1] + q[1]) / 2, cz, 0.62); if (h.keep && Math.hypot(x - h.keep.x, z - h.keep.z) < h.keep.r + 0.6) continue; const a: Axis = { x, z, n: 4, face: Math.atan2(R[1][1] - R[0][1], R[1][0] - R[0][0]), flat: true }, t = top + 0.7; w.use(c); band(w, a, 0, [[0.34, H - 0.5], [0.34, t]]); w.use(shade(h.trim, 0.9)); band(w, a, t, [[0.34, -0.12], [0.42, -0.06], [0.42, 0.06], [0.2, 0.08]]); w.use(look(TILE, '#9c5a41')); for (const s of [-0.13, 0.13]) w.lathe(x + s, t + 0.05, z, [[0.09, 0], [0.08, 0.32], [0, 0.32]], 8); } }
  return { door, face, top };
}
export { WOOD };
