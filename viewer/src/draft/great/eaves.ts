// CURVED ROOFS OF THE EAST. All of them, from a village shrine to a palace hall, are slopes that hang like a sail: flat at the eave, steep at the ridge, and drawn up at the corners.
// A slope here is a frame on its eave line, half that line's length, and how fast it narrows upward (1 at a square corner, less at a many-sided one). One rule, `skin`, says where any
// spot of it lies in space, so that tiles, rafters, hips, gable boards and whatever stands on them always meet. Two slopes of one curve meet along their hip of themselves.
import { clamp, Face, look, TILE, WOOD, type Look, type P2, type P3, type Work } from './work';

export interface Slope { /** on the middle of the eave, at its height; o points out */ F: Face; hw: number; /** metres it loses on each side for a metre inward */ k: number; /** how far in it goes */ D: number; /** where it stops narrowing: a gable begins there */ stop?: number }
export interface Curve { /** how high it is at D0 metres in */ rise: number; D0: number; /** 0 straight, 0.5 a deep sail */ sag: number; /** how much a corner is drawn up, over what length of eave, how far out, and how far in that is felt */ lift: number; reach: number; push: number; fade: number }
export interface Cover {
  tile: Look; /** metres from one row of round tiles to the next; 0 for bark, shingle, thatch and sheet */ row: number; disc?: Look; /** thickness at the eave and its color */ thick: number; edge: Look;
  under: Look; rafter: Look; tip?: Look; /** metres between rafters, 0 none */ each: number; /** how thick one is */ beam: number;
}
export const steep = (c: Curve, d: number): number => { const t = d / c.D0; return c.rise * (t * (1 - c.sag) + c.sag * t * t); };
const wideAt = (s: Slope, d: number): number => Math.max(0, s.hw - s.k * Math.min(d, s.stop ?? Infinity));
/** Where a spot of the slope lies: u along the eave, d in from it. */
export function skin(s: Slope, c: Curve, u: number, d: number, down = 0): P3 {
  let q = 0; if (c.lift || c.push) { const h = wideAt(s, d), r = Math.min(c.reach, h) || 1, e = Math.max(0, h - Math.abs(u)); q = clamp(1 - e / r, 0, 1) ** 2 * Math.max(0, 1 - d / c.fade) ** 1.4; }
  return s.F.at(u + Math.sign(u) * c.push * s.k * q, steep(c, d) + c.lift * q - down, -d + c.push * q);
}
const normal = (s: Slope, c: Curve, u: number, d: number): P3 => {
  const e = 0.05, v = Math.abs(u) > wideAt(s, d + e) - e ? u - Math.sign(u) * 2 * e : u, a = skin(s, c, v - e, d), b = skin(s, c, v + e, d), p = skin(s, c, v, d), q = skin(s, c, v, d + e), x: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], y: P3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], n: P3 = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
};
/** the places along the eave where a slope is cut, denser toward its corners */
const cuts = (s: Slope, c: Curve, d: number, fine: number): number[] => { const h = wideAt(s, d), r = Math.min(c.lift || c.push ? c.reach : 0, h * 0.98), f = r > 0 ? (fine > 1 ? [0, 0.13, 0.28, 0.46, 0.7, 1] : [0, 0.25, 0.6, 1]) : [0], left = f.map((t) => -h + t * r); return [...left, ...left.map((v) => -v).reverse()]; };

/** One slope with its tiles, its edge, and, as far in as `over`, its underside with the rafters. */
export function slope(w: Work, s: Slope, c: Curve, v: Cover, over: number): void {
  const nd = w.fine > 1 ? Math.max(3, Math.min(9, Math.ceil(s.D / 1.1))) : w.fine ? 4 : 2, stops = Array.from({ length: nd + 1 }, (_, i) => s.D * (i / nd) ** 1.15); if (s.stop && s.stop < s.D) { stops.push(s.stop); stops.sort((a, b) => a - b); }
  const rolls = w.fine > 1 && v.row > 0 && v.tile.of === TILE, each = v.row ? Math.max(v.row, s.hw / 110) : 0, flatArc = rolls ? each * 500.06 : undefined;
  w.use({ ...v.tile, size: v.tile.of === TILE ? each || 0.3 : v.tile.size });
  let last: { p: P3[]; n: P3[]; u: number[] } | null = null;
  for (const d of stops) {
    const u = cuts(s, c, d, w.fine), row = { u, p: u.map((q) => skin(s, c, q, d)), n: u.map((q) => normal(s, c, q, d)) };
    if (last) for (let i = 0; i + 1 < u.length; i++) { const a = last, arc = (x: number): number => flatArc ?? x + 1000; if (a.u[i + 1] - a.u[i] < 1e-4) continue; w.soft([a.p[i], a.p[i + 1], row.p[i + 1], row.p[i]], [a.n[i], a.n[i + 1], row.n[i + 1], row.n[i]], [arc(a.u[i]), arc(a.u[i + 1]), arc(u[i + 1]), arc(u[i])]); }
    last = row;
  }
  // the edge and the underside
  const u0 = cuts(s, c, 0, w.fine), in1 = Math.min(s.D, over + 0.25), T = v.thick; w.use(v.edge);
  for (let i = 0; i + 1 < u0.length; i++) w.flat([skin(s, c, u0[i], 0.1, T), skin(s, c, u0[i + 1], 0.1, T), skin(s, c, u0[i + 1], 0), skin(s, c, u0[i], 0)]);
  w.use(v.under);
  { const u1 = cuts(s, c, in1, w.fine); for (let i = 0; i + 1 < u0.length; i++) w.flat([skin(s, c, u1[i], in1, T), skin(s, c, u1[i + 1], in1, T), skin(s, c, u0[i + 1], 0.1, T), skin(s, c, u0[i], 0.1, T)]); }
  const upTo = (u: number, D: number): number => { const e = s.hw - Math.abs(u); return s.k > 0 && e < s.k * Math.min(D, s.stop ?? Infinity) ? e / s.k : D; };
  if (v.each && w.fine) {
    const g = Math.max(v.each, s.hw / 90) * (w.fine > 1 ? 1 : 2), n = Math.floor((s.hw - 0.15) / g), hb = v.beam / 2;
    for (let i = -n; i <= n; i++) {
      const u = i * g, dm = Math.min(in1, upTo(u, in1)); if (dm < 0.5) continue;
      const P = (du: number, d: number, h: number): P3 => { const p = skin(s, c, u + du, d, T + h); return p; }, d0 = 0.14, d1 = dm;
      w.use(v.rafter); w.flat([P(-hb, d1, v.beam), P(hb, d1, v.beam), P(hb, d0, v.beam), P(-hb, d0, v.beam)]); w.flat([P(-hb, d1, 0), P(-hb, d1, v.beam), P(-hb, d0, v.beam), P(-hb, d0, 0)]); w.flat([P(hb, d1, v.beam), P(hb, d1, 0), P(hb, d0, 0), P(hb, d0, v.beam)]);
      w.use(v.tip ?? v.rafter).flat([P(-hb, d0, v.beam), P(hb, d0, v.beam), P(hb, d0, 0), P(-hb, d0, 0)]);
    }
  }
  if (!rolls) return;
  // rows of round tiles, each a half round from the eave to the ridge or the hip
  const n = Math.floor((s.hw - 0.1) / each - 0.5), r = each * 0.31, arc = each * 500.5, disc = v.disc ?? v.tile, sec = [-1, -0.5, 0.5, 1].map((x): P2 => [x * r, x * x > 0.5 ? 0 : r * 0.9]), sn = [-1, -0.5, 0.5, 1].map((x): P2 => [x * 0.86, Math.sqrt(1 - (x * 0.86) ** 2)]);
  for (let i = -n - 1; i <= n; i++) {
    const u = (i + 0.5) * each, dm = upTo(u, s.D); if (dm < 0.2) continue;
    const m = Math.max(1, Math.min(6, Math.ceil(dm / 1.4))); let lp: P3[] | null = null, ln: P3[] = [];
    w.use({ ...v.tile, size: each });
    for (let j = 0; j <= m; j++) {
      const d = dm * (j / m) ** 1.15, p = skin(s, c, u, d), q = normal(s, c, u, d), F = s.F, pts = sec.map(([x, h]): P3 => [p[0] + F.ux * x + q[0] * h, p[1] + q[1] * h, p[2] + F.uz * x + q[2] * h]), nn = sn.map(([x, h]): P3 => [F.ux * x + q[0] * h, q[1] * h, F.uz * x + q[2] * h]);
      if (lp) for (let k = 0; k < 3; k++) w.soft([lp[k], lp[k + 1], pts[k + 1], pts[k]], [ln[k], ln[k + 1], nn[k + 1], nn[k]], [arc, arc, arc, arc]);
      lp = pts; ln = nn;
    }
    { const p = skin(s, c, u, -0.02), q = Array.from({ length: 6 }, (_, k): P3 => { const a = ((k + 0.5) * Math.PI) / 3; return [p[0] + s.F.ux * r * 1.1 * Math.cos(a), p[1] + r * 0.35 + r * 1.1 * Math.sin(a), p[2] + s.F.uz * r * 1.1 * Math.cos(a)]; }); w.use(disc).flat(q); }
  }
}

/** A ridge laid along a line in space: `wide`, `high`, its top rounded a little. */
export function ridge(w: Work, line: readonly P3[], wide: number, high: number, l: Look, caps = true): void {
  const n = line.length; if (n < 2) return; w.use(l);
  const sec: P2[] = w.fine ? [[-0.5, -0.25], [-0.5, 0.62], [-0.62, 0.66], [-0.62, 0.78], [-0.3, 1], [0.3, 1], [0.62, 0.78], [0.62, 0.66], [0.5, 0.62], [0.5, -0.25]] : [[-0.5, -0.25], [-0.5, 1], [0.5, 1], [0.5, -0.25]];
  const rows = line.map((p, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, sx = -(b[2] - a[2]) / L, sz = (b[0] - a[0]) / L; return sec.map(([x, y]): P3 => [p[0] + sx * x * wide, p[1] + y * high, p[2] + sz * x * wide]); });
  for (let i = 0; i + 1 < n; i++) for (let k = 0; k + 1 < sec.length; k++) w.flat([rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]]);
  const e = sec.length - 1; for (let i = 0; i + 1 < n; i++) if (i < 4 || i > n - 6) w.flat([rows[i][e], rows[i][0], rows[i + 1][0], rows[i + 1][e]]); // where it runs out over a corner one sees it from below
  if (caps) { w.cap([...rows[0]].reverse()); w.cap(rows[n - 1]); }
}
/** A figure cut out of a board: its outline (x, y) seen from the front, so thick, standing on a frame. The frame's o is the way it faces. Outline counterclockwise. */
export function slab(w: Work, F: Face, line: readonly P2[], thick: number, u = 0, y = 0, o = 0, k = 1): void {
  let a = 0; for (let i = 0, j = line.length - 1; i < line.length; j = i++) a += line[j][0] * line[i][1] - line[i][0] * line[j][1];
  const q = (a < 0 ? [...line].reverse() : [...line]).map((p): P2 => [u + p[0] * k, y + p[1] * k]), h = thick / 2; w.wall(F, q, [], o + h);
  const B = new Face(F.at(0, 0, o - h)[0], F.at(0, 0, o - h)[2], -F.ux, -F.uz, F.y); w.wall(B, q.map((p): P2 => [-p[0], p[1]]).reverse());
  for (let i = 0; i < q.length; i++) { const A = q[i], C = q[(i + 1) % q.length]; w.flat([F.at(A[0], A[1], o + h), F.at(A[0], A[1], o - h), F.at(C[0], C[1], o - h), F.at(C[0], C[1], o + h)]); }
}

/** What stands on the ends of a ridge. */
export type End = 'none' | 'fish' | 'demon' | 'swallow' | 'dragon' | 'plain';
export const FISH: P2[] = [[-0.45, 0], [0.42, 0], [0.5, 0.28], [0.36, 0.42], [0.42, 0.62], [0.3, 0.86], [0.02, 1.08], [-0.26, 1.02], [-0.36, 0.84], [-0.18, 0.9], [-0.02, 0.8], [-0.06, 0.62], [-0.3, 0.5], [-0.52, 0.36], [-0.6, 0.2]]; // the dragon that bites the ridge: its mouth to the left, its tail curled over
const DEMON: P2[] = [[-0.5, -0.15], [-0.38, 0.1], [-0.42, 0.5], [-0.28, 0.72], [-0.34, 1.0], [-0.16, 0.86], [0, 0.98], [0.16, 0.86], [0.34, 1.0], [0.28, 0.72], [0.42, 0.5], [0.38, 0.1], [0.5, -0.15]];
export interface Dress { ridge: Look; /** main ridge: wide, high */ main: P2; /** hips and gable ridges */ hip: P2; end: End; endSize: number; ornament: Look; /** small beasts sitting on each hip */ beasts: number; /** how far a hip runs out past its corner and curls up */ curl: number; /** how much the main ridge itself bends up at its ends */ bend: number; /** the gable */ board: Look; gable: Look; pendant?: Look; boardHigh: number }
export type Form = 'hip' | 'gablehip' | 'gable' | 'skirt';
export interface Roof { form: Form; /** overhang past the wall below */ over: number; curve: Curve; cover: Cover; dress: Dress; /** a skirt's depth; a gable's place in from the end */ inset: number; verge?: number }

/** the four faces of a box about a middle: front, right, back, left */
export const faces = (C: Face, a: number, b: number, y = 0): Face[] => { const o: P2 = [-C.uz, C.ux], at = (u: number, q: number, x: number, z: number): Face => { const p = C.at(u, y, q); return new Face(p[0], p[2], x, z, p[1]); }; return [at(0, b, C.ux, C.uz), at(a, 0, -o[0], -o[1]), at(0, -b, -C.ux, -C.uz), at(-a, 0, o[0], o[1])]; };

/** A roof over a box with middle C, half length a along the front and half depth b, its eave at height y. Answers the height of its ridge. */
export function cover(w: Work, C: Face, a: number, b: number, y: number, r: Roof): number {
  const fs = faces(C, a, b, y), { form, dress: q } = r, c: Curve = form === 'gable' ? { ...r.curve, lift: 0, push: 0 } : r.curve, stop = form === 'hip' ? Math.min(a, b) : form === 'gable' ? 0 : r.inset, vg = r.verge ?? 0.7, D = b;
  const gab = form === 'gable', S: Slope[] = fs.map((F, i): Slope => { const half = i % 2 ? b : a; return form === 'skirt' ? { F, hw: half, k: 1, D: r.inset } : i % 2 ? { F, hw: half, k: 1, D: form === 'hip' ? Math.min(b, a) : stop + vg } : { F, hw: half, k: gab ? 0 : 1, D, stop: gab ? undefined : stop }; });
  S.forEach((s, i) => { if (!(gab && i % 2)) slope(w, s, c, r.cover, r.over); });
  const top = y + steep(c, form === 'skirt' ? r.inset : D), end = S[0], nh = w.fine > 1 ? 9 : w.fine ? 5 : 3, to = form === 'skirt' ? r.inset : stop;
  // hips, their tips curled up
  if (!gab) for (const s of S) {
    const line: P3[] = []; for (let i = 0; i <= nh; i++) { const d = to * (i / nh) ** 1.3; line.push(skin(s, c, wideAt(s, d), d)); }
    const p = line[0], m = line[1], l = Math.hypot(p[0] - m[0], p[2] - m[2]) || 1, dx = (p[0] - m[0]) / l, dz = (p[2] - m[2]) / l, cu = q.curl;
    const full = cu ? [[p[0] + dx * cu, p[1] + cu * 0.62, p[2] + dz * cu] as P3, [p[0] + dx * cu * 0.62, p[1] + cu * 0.27, p[2] + dz * cu * 0.62] as P3, [p[0] + dx * cu * 0.25, p[1] + cu * 0.06, p[2] + dz * cu * 0.25] as P3, ...line] : line;
    ridge(w, full, q.hip[0], q.hip[1], q.ridge);
    if (q.beasts && w.fine > 1) { const B = w.stamp((v) => { v.use(q.ornament); v.lathe(0, 0, 0, [[0.1, 0], [0.13, 0.1], [0.1, 0.2], [0.06, 0.26], [0.085, 0.33], [0.05, 0.42], [0, 0.44]], 6, { flat: false }); v.block(new Face(0, 0, 1, 0), -0.04, 0.04, 0.26, 0.33, 0.17); }); const len = Math.hypot(line[nh][0] - p[0], line[nh][2] - p[2]), k = q.hip[0] / 0.28; for (let i = 0; i < q.beasts; i++) { const d = (0.35 + i * 0.5 * k) / 1.414; if (d * 1.414 > len * 0.55) break; const e = skin(s, c, wideAt(s, d), d), F = new Face(e[0], e[2], -dz, dx, e[1] + q.hip[1] * 0.95); w.put(B, F, 0, 0, 0, k); } }
  }
  if (form === 'skirt') return top;
  const L = form === 'hip' ? Math.max(0, a - b) : a - stop, z0 = C.move(0, top - C.y, 0);
  // gable ends
  if (form !== 'hip') for (const e of [-1, 1]) {
    const F = e > 0 ? S[1].F : S[3].F, bk = S[2], ds: number[] = []; for (let i = 0; i <= nh; i++) ds.push(stop + ((D - stop) * i) / nh);
    // on this end's own frame: how far along it (its u) and how high the roof is there
    const P: P2[] = [...ds.map((d): P2 => [d - b, steep(c, d)]), ...[...ds].reverse().slice(1).map((d): P2 => [b - d, steep(c, d)])], wallO = gab ? -Math.min(vg + 0.2, a * 0.2) : -(stop + vg), T = r.cover.thick, out = gab ? 0 : -stop, tall = q.boardHigh;
    w.use(q.gable); const tri = P.map(([u, h]): P2 => [u, h - T * 0.6]); if (!gab) w.wall(F, [[tri[0][0], tri[0][1]], [tri[tri.length - 1][0], tri[tri.length - 1][1]], ...tri.slice(1, -1).reverse()], [], wallO); else w.wall(F, [[-b + r.over, -0.2], [b - r.over, -0.2], ...tri.filter(([u]) => Math.abs(u) <= b - r.over).reverse()], [], -r.over);
    const under = (h: number, d: number): P2[] => P.map(([u, g]): P2 => [u, g + h - d]), A = under(0.02, 0), B = under(0.02, tall);
    w.use(r.cover.under); for (let i = 0; i + 1 < P.length; i++) { const o1 = out, o0 = gab ? -r.over : wallO, g = (k: number, o: number): P3 => F.at(P[k][0], P[k][1] - T, o); w.flat([g(i, o0), g(i + 1, o0), g(i + 1, o1), g(i, o1)]); } // (the soffit past the gable)
    w.use(q.board); for (let i = 0; i + 1 < P.length; i++) { const f = (s: P2, o: number): P3 => F.at(s[0], s[1], o); w.flat([f(B[i], out + 0.06), f(B[i + 1], out + 0.06), f(A[i + 1], out + 0.06), f(A[i], out + 0.06)]); w.flat([f(B[i], out - 0.06), f(B[i + 1], out - 0.06), f(B[i + 1], out + 0.06), f(B[i], out + 0.06)]); w.flat([f(B[i + 1], out - 0.06), f(B[i], out - 0.06), f(A[i], out - 0.06), f(A[i + 1], out - 0.06)]); }
    const span = b - stop;
    if (w.fine) { w.use(q.pendant ?? q.board); const k = clamp(span * 0.16, 0.35, 1.5); slab(w, F, [[0, -1.5], [0.18, -1.25], [0.14, -1.05], [0.42, -0.85], [0.5, -0.55], [0.3, -0.35], [0.22, 0], [-0.22, 0], [-0.3, -0.35], [-0.5, -0.55], [-0.42, -0.85], [-0.14, -1.05], [-0.18, -1.25]], 0.1, 0, steep(c, D) - tall * 0.55, out + 0.1, k); }
    if (w.fine && !gab && span > 2.2) { // the frame that shows in the gable: a tie beam, a king post
      w.use(q.board); const h0 = steep(c, stop + span * 0.36); w.block(F, -span * 0.6, span * 0.6, h0 - 0.12, h0 + 0.14, wallO + 0.12, wallO); w.block(F, -0.14, 0.14, h0, steep(c, D) - 0.3, wallO + 0.1, wallO); }
    for (const s of [end, bk]) { const line = ds.map((d) => { const v = skin(s, c, (s === end ? e : -e) * (gab ? a - q.hip[0] * 0.6 : a - stop - q.hip[0] * 0.6), d); return v; }); ridge(w, line, q.hip[0], q.hip[1], q.ridge); }
  }
  // the main ridge, and what sits on its ends
  const nr = 8, bend = q.bend, line = Array.from({ length: nr + 1 }, (_, i): P3 => { const t = (i / nr) * 2 - 1; return z0.at(t * (L + (form === 'hip' ? 0.1 : 0)), bend * t ** 4 - 0.05, 0); });
  if (L > 0.3) {
    ridge(w, line, q.main[0], q.main[1], q.ridge); const k = q.endSize; w.use(q.ornament);
    for (const e of [-1, 1]) { const F = new Face(z0.at(e * L, 0, 0)[0], z0.at(e * L, 0, 0)[2], C.ux, C.uz, top + bend), m = (l: readonly P2[]): P2[] => (e > 0 ? [...l] : l.map((p): P2 => [-p[0], p[1]]));
      if (q.end === 'fish') { slab(w, F, m(FISH), q.main[0] * 1.15, -e * k * 0.3, -0.05, 0, k); if (w.fine > 1) slab(w, F, m([[-0.42, 0.06], [0.34, 0.06], [0.4, 0.3], [0.26, 0.45], [0.3, 0.66], [0.02, 0.62], [-0.3, 0.42]]), q.main[0] * 1.45, -e * k * 0.3, -0.05, 0, k); }
      else if (q.end === 'demon') { const G = e > 0 ? S[1].F : S[3].F, H = new Face(F.x, F.z, G.ux, G.uz, F.y); slab(w, H, DEMON, 0.3, 0, -0.1, 0.05, k); }
      else if (q.end === 'swallow') slab(w, F, m([[-0.7, 0], [0, 0.05], [0.42, 0.3], [0.72, 0.78], [0.3, 0.6], [0, 0.42], [-0.7, 0.3]]), q.main[0] * 0.7, 0, 0, 0, k);
      else if (q.end === 'dragon') slab(w, F, m([[-1.9, 0], [-1.2, 0.2], [-0.8, 0.05], [-0.3, 0.3], [0.1, 0.1], [0.45, 0.35], [0.4, 0.75], [0.75, 1.05], [0.35, 1.0], [0.1, 1.2], [0.05, 0.85], [-0.2, 0.62], [-0.55, 0.72], [-0.9, 0.4], [-1.3, 0.52], [-1.9, 0.2]]), q.main[0] * 0.6, -e * k * 0.2, q.main[1] * 0.7, 0, k);
      else if (q.end === 'plain') w.block(F, e > 0 ? -0.2 : -0.4, e > 0 ? 0.4 : 0.2, -0.1, q.main[1] * 1.25, q.main[0] * 0.65, -q.main[0] * 0.65); }
  }
  return top + bend + q.main[1];
}
/** A roof with n sides over a round or many-sided plan: from half width r (to a side's middle) in as far as `inset`, or to the point. `turn` the way its first side looks. */
export function tent(w: Work, x: number, z: number, y: number, n: number, turn: number, r: number, R: Pick<Roof, 'curve' | 'cover' | 'over' | 'inset'> & { dress: Pick<Dress, 'ridge' | 'hip' | 'curl' | 'ornament' | 'beasts'> }): number {
  const k = Math.tan(Math.PI / n), D = Math.min(R.inset, r), nh = w.fine > 1 ? 7 : 3, q = R.dress, c = R.curve;
  for (let i = 0; i < n; i++) {
    const a = turn - (i * 2 * Math.PI) / n, s: Slope = { F: new Face(x + r * Math.cos(a), z + r * Math.sin(a), Math.sin(a), -Math.cos(a), y), hw: r * k, k, D }; slope(w, s, c, R.cover, R.over);
    const line: P3[] = []; for (let j = 0; j <= nh; j++) { const d = D * (j / nh) ** 1.3; line.push(skin(s, c, wideAt(s, d), d)); }
    const p = line[0], m = line[1], l = Math.hypot(p[0] - m[0], p[2] - m[2]) || 1, dx = (p[0] - m[0]) / l, dz = (p[2] - m[2]) / l, cu = q.curl;
    ridge(w, cu ? [[p[0] + dx * cu, p[1] + cu * 0.7, p[2] + dz * cu], [p[0] + dx * cu * 0.55, p[1] + cu * 0.25, p[2] + dz * cu * 0.55], ...line] : line, q.hip[0], q.hip[1], q.ridge);
  }
  return y + steep(c, D);
}
/** A tile, a rafter and a ridge that fit most roofs; change what differs. */
export const tiled = (tile: string, timber: string, over: Partial<Cover> = {}): Cover => ({ tile: look(TILE, tile, 0.3), row: 0.3, thick: 0.22, edge: look(WOOD, timber), under: look(WOOD, timber), rafter: look(WOOD, timber), each: 0.42, beam: 0.13, ...over });
