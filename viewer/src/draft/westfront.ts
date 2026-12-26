// THE WEST FRONT OF A CATHEDRAL, composed as one thing. The map draws it as a dozen blocks, and its middle axis runs over a joint between two of them: Cologne had a pier through
// two half arches where its great door is, and Strasbourg had no door at all. So the front is laid before the blocks: three portals, the middle one the largest, each under a steep
// gable; over the middle one a single rose or a single great window, a gallery of figures, and a pair of windows up to the platform. Nothing stands across an opening.
import { ACCENT, BLANK, TRIM, type Mesh, type Pt } from './houses-mesh';
import { lancet, pinnacle } from './belfries';
import { cross, top, traceried, wheel } from './cathedral';
import { ringed } from './twins';
import { fronts } from './harmonic';
import type { House } from './houses-raise';

/** Where it stands: a point of its axis on the ground, the way along it (left to right as one looks at it), and how far out from that point each part of it lies. */
export interface West {
  x: number; z: number; dx: number; dz: number; ground: number; fine: boolean;
  /** what fills the gap between the towers: half as wide, how far out, how high; a rose or a window */
  gap: { half: number; out: number; y1: number; rose: number; /** the gable over it, where the roof of the nave shows between the towers */ gable: number } | null;
  /** each: where along the front, how far out, half its opening, how high its gable ends */
  doors: { u: number; out: number; half: number; peak: number }[];
}

/** Finds the front of the church among its pieces, and gives it to the largest of them to be raised. False if the map tells of no pair of towers. */
export function westfront(all: House[], mine: House[], great: House[], roses: boolean, told: ReturnType<typeof fronts>, turned = false): boolean {
  const long = (h: House): number => h.area * (h.roof === 'gabled' ? 3 : 1) * (top(h) + h.rise - h.base) ** 1.5, nave = mine.filter((h) => h.gothic && h.area > 250 && h.edges.length >= 4).sort((p, q) => long(q) - long(p))[0];
  if (!nave) return false;
  const e = nave.edges.reduce((a, b) => (b.L > a.L ? b : a)), s = (e.dx > 0.25 || (Math.abs(e.dx) <= 0.25 && e.dz < 0) ? -1 : 1) * (turned ? -1 : 1), ax = e.dx * s, az = e.dz * s, dx = az, dz = -ax; // (out of the front, and along it)
  const far = (x: number, z: number): number => (x - nave.x) * ax + (z - nave.z) * az, side = (x: number, z: number): number => (x - nave.x) * dx + (z - nave.z) * dz;
  // the two towers that flank it: alike in height, one on each side, and nothing further west
  // (where only its spire was found, the tower is what bears that: Burgos)
  const bears = (t: House): House => (t.hung ? all.filter((o) => !o.hung && o.use === 'church' && o.area > 45 && o.area < 500 && Math.hypot(o.x - t.x, o.z - t.z) < 3.5 && top(o) > t.foot - 3).sort((p, q) => top(q) - top(p))[0] ?? t : t);
  const own = [...new Set(great.map(bears))].filter((t) => !t.hung && t.area > 45 && Math.hypot(t.x - nave.x, t.z - nave.z) < 105 && far(t.x, t.z) > 8);
  let pair: [House, House] | null = null, best = 0;
  for (const a of own) for (const b of own) {
    const u = side(a.x, a.z), v = side(b.x, b.z);
    if (u > -4 || v < 4 || Math.abs(u + v) > 9 || Math.abs(far(a.x, a.z) - far(b.x, b.z)) > 5 || Math.min(a.area, b.area) < 0.5 * Math.max(a.area, b.area)) continue;
    const w = Math.min(a.area, b.area) * (1 + far(a.x, a.z) / 40);
    if (w > best) { best = w; pair = [a, b]; }
  }
  const span = (h: House, f: (x: number, z: number) => number): [number, number] => { let a = 1e9, b = -1e9; for (let i = 0, r = h.rings[0]; i < r.length; i += 2) { const v = f(r[i], r[i + 1]); a = Math.min(a, v); b = Math.max(b, v); } return [a, b]; };
  let mid: number, at: number, half: number, inner: number, outer: number, base: number, low: number, flank: number[], front: House;
  if (pair) {
    const [A, B] = pair, a = span(A, side), b = span(B, side);
    mid = (side(A.x, A.z) + side(B.x, B.z)) / 2; at = (far(A.x, A.z) + far(B.x, B.z)) / 2; half = Math.sqrt(Math.max(A.area, B.area)) / 2; inner = Math.min(mid - a[1], b[0] - mid); outer = Math.max(mid - a[0], b[1] - mid);
    base = Math.min(A.base, B.base); low = Math.min(...[A, B].map((t) => Math.max(...great.filter((o) => Math.hypot(o.x - t.x, o.z - t.z) < 5).map(top)))); flank = [side(A.x, A.z) - mid, side(B.x, B.z) - mid]; front = A;
  } else { // the towers and what is between them drawn as one block across the end of the nave (Strasbourg)
    const block = mine.filter((h) => h.area > 300 && h.far < 2 && far(h.x, h.z) > 8).map((h) => ({ h, a: span(h, side), b: span(h, far) })).filter(({ a, b }) => a[0] < -11 && a[1] > 11 && Math.abs(a[0] + a[1]) < 9 && a[1] - a[0] > 1.7 * (b[1] - b[0])).sort((p, q) => q.b[1] - p.b[1] || q.h.area - p.h.area);
    if (!block.length || turned) return !turned && Math.abs(ax) < 0.7 && westfront(all, mine, great, roses, told, true); // (a church that lies north and south may have its towers at either end)
    const over = (k: number): number => Math.max(0, ...great.filter((t) => side(t.x, t.z) * k > 4 && Math.abs(side(t.x, t.z)) < 32 && far(t.x, t.z) > block[0].b[0] - 4).map(top)); // (how high the towers go that stand on it)
    const { h, a, b } = block[0], same = block.filter((o) => Math.abs(o.b[1] - b[1]) < 4);
    mid = (a[0] + a[1]) / 2; outer = (a[1] - a[0]) / 2; half = outer / 3; inner = half * 0.94; at = b[1] - half; base = Math.min(...same.map((o) => o.h.base)); low = over(1) && over(-1) ? Math.min(over(1), over(-1)) : Math.max(...same.map((o) => top(o.h))) + 1; flank = [-outer * 0.66, outer * 0.66]; front = h;
  }
  /** How far out anything of the church stands before a strip of the front, from the ground up to `y`. */
  const out = (u0: number, u1: number, y: number): number => {
    let v = -1e9;
    for (const h of all) if (h.use === 'church' && h.foot < y && Math.hypot(h.x - front.x, h.z - front.z) < 70 && top(h) > nave.base + 5) for (let i = 0, r = h.rings[0], n = r.length; i < n; i += 2) {
      const [x, z, X, Z] = [r[i], r[i + 1], r[(i + 2) % n], r[(i + 3) % n]], p = side(x, z) - mid, q = side(X, Z) - mid, f = far(x, z), g = far(X, Z);
      if (Math.max(p, q) < u0 || Math.min(p, q) > u1) continue;
      for (const c of [u0, u1]) if (Math.min(p, q) <= c && Math.max(p, q) >= c && Math.abs(q - p) > 1e-3) v = Math.max(v, f + ((g - f) * (c - p)) / (q - p));
      if (p >= u0 && p <= u1) v = Math.max(v, f);
      if (q >= u0 && q <= u1) v = Math.max(v, g);
    }
    return v;
  };
  const w = Math.max(3, inner), face = out(-w * 0.8, w * 0.8, base + 9);
  if (face < at - half - 6 || w > 16) return false;
  // the wall between the towers goes up to where the roof behind it begins, or to the platform that joins them
  let y1 = 0;
  for (const h of mine) if (!pair?.includes(h) && Math.abs(side(h.x, h.z) - mid) < 4 && h.area > 60) for (let i = 0, r = h.rings[0]; i < r.length; i += 2) if (far(r[i], r[i + 1]) > at - half * 1.6 && Math.abs(side(r[i], r[i + 1]) - mid) < w + 5) y1 = Math.max(y1, top(h));
  const roof = top(nave); y1 = Math.min(Math.max(y1, roof), low - 1);
  const tall = y1 - base;
  if (tall < 14) return false;
  const door = Math.min(w * 0.62, outer * 0.13), gable = Math.min(tall * 0.42, door * 6.4), R = Math.min(outer * 0.29, w * 0.86, tall * 0.24);
  const west: West = { x: nave.x + dx * mid, z: nave.z + dz * mid, dx, dz, ground: base, fine: front.far === 0, gap: { half: w + 0.5, out: face + 0.12, y1, rose: roses && tall > 20 ? R : 0, gable: y1 < roof + 1.5 && nave.roof === 'gabled' ? Math.min(nave.rise, w * 1.9) : 0 }, doors: [{ u: 0, out: face + 0.2, half: door, peak: gable }] };
  for (const u of flank) { const r = Math.min(door * 0.72, half * 0.42); west.doors.push({ u, out: out(u - r * 1.6, u + r * 1.6, base + 9) + 0.15, half: r, peak: gable * 0.8 }); }
  for (const h of mine) if (h.gothic && Math.hypot(h.x - front.x, h.z - front.z) < 70) h.gothic.shun = west.doors.map((d) => ({ x: west.x + dx * d.u + ax * d.out, z: west.z + dz * d.u + az * d.out, dx, dz, r: d.half * 1.6 + 0.8 }));
  [nave.facts[16], nave.facts[17], nave.facts[18]] = [0.026, 0.017, 0.01]; // (doors of old oak)
  const known = told.find((o) => Math.hypot(o.x - west.x - ax * at, o.z - west.z - az * at) < 40), gone0 = new Set<House>();
  if (pair && known) { // the whole front is one drawing, with its towers
    const [A, B] = pair, off = Math.abs(side(A.x, A.z) - side(B.x, B.z)) / 2, wide = off + half + 0.4;
    for (const h of all) if (h !== A && h !== nave && h.use === 'church' && h.area < 900 && Math.abs(side(h.x, h.z) - mid) < wide && Math.abs(far(h.x, h.z) - at) < half * 1.4) gone0.add(h);
    let needle = known.needle; // (where the map has it, that is where it stands)
    if (needle) for (const h of all) if (h !== nave && h !== A && h !== B && h.area < 120 && Math.abs(side(h.x, h.z) - mid) < 7 && Math.abs(far(h.x, h.z) - at - half + needle[0]) < 16 && top(h) + h.rise > base + 48) { gone0.add(h); needle = [at + half - far(h.x, h.z), needle[1], needle[2]]; }
    A.front = { x: west.x + ax * (at + half), z: west.z + az * (at + half), ax, az, off, half, base, tip: Math.max(top(A), top(B)), rows: known.rows, needle }; A.gothic = undefined; A.belfry = undefined;
    all.splice(0, all.length, ...all.filter((h) => !gone0.has(h)));
    return true;
  }
  // two towers that end in open spires are raised from one drawing, and whatever the map cut them into goes
  const spired = [-1, 1].map((k) => great.filter((o) => o.belfry?.open === 'stone' && (side(o.x, o.z) - mid) * k > 4 && Math.abs(side(o.x, o.z) - mid) < 32 && Math.abs(far(o.x, o.z) - at) < 30)[0]);
  if (spired[0] && spired[1]) {
    const off = Math.abs(side(spired[0].x, spired[0].z) - side(spired[1].x, spired[1].z)) / 2, deep = (far(spired[0].x, spired[0].z) + far(spired[1].x, spired[1].z)) / 2, wide = Math.min(Math.sqrt(Math.max(...spired.flatMap((t) => all.filter((h) => h.use === 'church' && h.area < 900 && Math.hypot(h.x - t.x, h.z - t.z) < 4).map((h) => h.area)))) / 1.68, off - 3), tip = Math.max(...spired.map((t) => top(t) + t.rise)), gone = new Set<House>();
    spired.forEach((t, i) => {
      const k = (i ? 1 : -1) * off, x = west.x + dx * k + ax * deep, z = west.z + dz * k + az * deep;
      for (const h of all) if (h !== t && h !== nave && Math.abs(side(h.x, h.z) - mid - k) < wide * 1.12 && Math.abs(far(h.x, h.z) - deep) < wide * 1.12 && h.area < 5 * wide * wide) gone.add(h);
      t.twin = { x, z, ax, az, half: wide, base, tip, inner: i ? -1 : 1 }; t.gothic = undefined;
    });
    west.doors.forEach((d) => { if (d.u) { d.out = deep + wide * 0.84 + 0.15; d.u = Math.sign(d.u) * (off - wide * 0.34); d.half = Math.min(d.half, wide * 0.235); } });
    west.gap!.out = Math.max(west.gap!.out, deep + wide * 0.84 - 1.5); if (front !== nave) gone.add(front);
    for (const h of all) if (h.use === 'church' && !h.twin && h !== nave && top(h) < base + 30 && Math.abs(side(h.x, h.z) - mid) < off + wide && Math.abs(far(h.x, h.z) - deep) < 60 && span(h, far)[1] > deep + wide * 0.4) gone.add(h); // (porches and buttresses drawn in one piece round both)
    all.splice(0, all.length, ...all.filter((h) => !gone.has(h)));
  }
  nave.west = west;
  return true;
}

type P = (u: number, o: number) => Pt;
const curve = (w: number, s: number): number => Math.sqrt(Math.max(0, 4 * w * w - (w + Math.abs(s)) ** 2)); // a pointed arch over an opening 2w wide

/** The coping of a gable's edge from one point of a front to another, `u` growing: its face, its top, its underside, and leaves that curl up along it. */
export function coping(M: Mesh, p: P, u0: number, y0: number, u1: number, y1: number, o: number, thick: number, leaves: number, deep = 0.6): void {
  const [a, b] = [p(0, 0), p(1, 0)], ux = b[0] - a[0], uz = b[1] - a[1], l = Math.hypot(u1 - u0, y1 - y0) || 1, sx = -(y1 - y0) / l, sy = (u1 - u0) / l, g = (u: number, y: number, d: number): [number, number, number] => { const c = p(u, d); return [c[0], y, c[1]]; };
  const lo = -thick * 0.7, hi = thick * 0.5;
  M.flat4([g(u0, y0 + lo, o), g(u1, y1 + lo, o), g(u1, y1 + hi, o), g(u0, y0 + hi, o)], -uz, 0, ux, TRIM);
  M.flat4([g(u0, y0 + hi, o), g(u1, y1 + hi, o), g(u1, y1 + hi, o - deep), g(u0, y0 + hi, o - deep)], ux * sx, sy, uz * sx, TRIM);
  M.flat4([g(u0, y0 + lo, o - deep), g(u1, y1 + lo, o - deep), g(u1, y1 + lo, o), g(u0, y0 + lo, o)], -ux * sx, -sy, -uz * sx, TRIM);
  for (let i = 0; i < leaves; i++) { const k = (i + 0.5) / leaves, y = y0 + (y1 - y0) * k + hi - 0.05, c = p(u0 + (u1 - u0) * k + sx * 0.12, o - 0.25); M.turned(c[0], c[1], [[0.1, y], [0.24, y + 0.3], [0.17, y + 0.5], [0, y + 0.56]], 5, TRIM); }
}

/** A deep portal: orders that step back one behind the other, a carved field over a pair of doors, a steep gable before it. */
export function portal(M: Mesh, p: P, u: number, half: number, ground: number, peak: number, fine: boolean, level = 0): void {
  const orders = 4, each = half * 0.15, inner = half, whole = level || half + orders * each + 0.45, spring = ground + half * 2.5, deep = Math.min(3, half * 1.3), n = fine ? 10 : 6, [a, b] = [p(0, 0), p(1, 0)], ux = b[0] - a[0], uz = b[1] - a[1];
  const strip = (s0: number, s1: number, y0: [number, number], y1: [number, number], o: number, kind: number): void => { const A = p(u + s0, o), B = p(u + s1, o); M.upright(A[0], A[1], B[0], B[1], y0[0], y1[0], y1[1], kind, 0, 0, y0[1]); };
  const crown = (s: number): number => level ? peak : peak - ((peak - spring - half * 1.1) * Math.abs(s)) / whole; // the gable's two edges
  // its face, cut by the outermost arch
  const W = inner + orders * each;
  for (let i = 0; i < 2 * n; i++) { const s = -whole + (whole * i) / n, t = s + whole / n, foot = (v: number): number => (Math.abs(v) < W ? spring + curve(W, v) : ground); if (Math.abs((s + t) / 2) > W) strip(s, t, [ground - 0.6, ground - 0.6], [crown(s), crown(t)], deep, BLANK); else strip(s, t, [foot(s), foot(t)], [Math.max(crown(s), foot(s)), Math.max(crown(t), foot(t))], deep, BLANK); }
  for (const k of [-1, 1]) { const A = p(u + k * whole, k < 0 ? 0 : deep), B = p(u + k * whole, k < 0 ? deep : 0); M.upright(A[0], A[1], B[0], B[1], ground - 0.6, crown(whole), crown(whole), BLANK); }
  // the orders
  for (let q = 0; q < orders; q++) {
    const w1 = W - q * each, w0 = w1 - each, o = deep - (deep * (q + 1)) / (orders + 1), was = deep - (deep * q) / (orders + 1);
    const arc = (w: number, i: number): [number, number] => { const s = -w + (2 * w * i) / n; return [s, spring + curve(w, s)]; };
    for (let i = 0; i < n; i++) {
      const [s0, y0] = arc(w1, i), [s1, y1] = arc(w1, i + 1), [t0, v0] = arc(w0, i), [t1, v1] = arc(w0, i + 1), g = (s: number, y: number, d: number): [number, number, number] => { const c = p(u + s, d); return [c[0], y, c[1]]; };
      M.flat4([g(t0, v0, o), g(t1, v1, o), g(s1, y1, o), g(s0, y0, o)], -uz, 0, ux, q % 2 ? BLANK : TRIM); // the front of the order
      const l = Math.hypot(s1 - s0, y1 - y0) || 1, sx = (y1 - y0) / l, sy = -(s1 - s0) / l; M.flat4([g(s0, y0, was), g(s0, y0, o), g(s1, y1, o), g(s1, y1, was)], ux * sx, sy, uz * sx, BLANK); // and the way in to it
    }
    for (const k of [-1, 1]) {
      const c = [w0, w1].map((w) => k * w).sort((x, y) => x - y); strip(c[0], c[1], [ground - 0.4, ground - 0.4], [spring, spring], o, BLANK);
      const A = p(u + k * w1, k < 0 ? was : o), B = p(u + k * w1, k < 0 ? o : was); M.upright(A[0], A[1], B[0], B[1], ground - 0.4, spring, spring, BLANK);
      const m = p(u + k * (w0 + each / 2), o + each * 0.5), r = each * 0.24; M.turned(m[0], m[1], [[r * 1.7, ground], [r * 1.7, ground + 0.5], [r, ground + 0.6], [r, spring - 0.5], [r * 1.9, spring - 0.05], [0, spring]], 6, TRIM);
      if (fine) { const y = ground + half * 1.05, f = each * 0.42; M.turned(m[0], m[1], [[f, y], [f * 1.25, y + half * 0.1], [f * 0.8, y + half * 0.62], [f * 1.05, y + half * 0.82], [f * 0.45, y + half * 0.92], [f * 0.6, y + half * 1.04], [0, y + half * 1.16]], 6, TRIM); } // a saint before each shaft
    }
  }
  // the carved field, and the doors under it with a post between them
  const o = 0.06, head = ground + half * 1.95;
  for (let i = 0; i < n; i++) { const s = -half + (2 * half * i) / n, t = s + (2 * half) / n; strip(s, t, [head, head], [spring + curve(half, s), spring + curve(half, t)], o, BLANK); }
  for (const [y, k] of [[head, 0.3], [spring, 0.16], [spring + half * 0.72, 0.13]] as const) { const w = y > spring ? half * 0.72 : half, c = p(u, o + 0.12); M.box(c[0], c[1], ux, uz, w, 0.14, y - k, y + k, TRIM); }
  if (fine) for (const [y, m, w] of [[head + 0.3, 9, half * 0.92], [spring + 0.16, 7, half * 0.66]] as const) for (let i = 0; i < m; i++) { const c = p(u - w + (2 * w * (i + 0.5)) / m, o + 0.12), f = (w / m) * 0.7, h = y > spring ? half * 0.6 : spring - head - 0.45; M.turned(c[0], c[1], [[f, y], [f * 0.8, y + h * 0.6], [f, y + h * 0.7], [f * 0.5, y + h * 0.78], [f * 0.55, y + h * 0.92], [0, y + h]], 5, TRIM); } // rows of figures
  for (const k of [-1, 1]) { strip(k < 0 ? -half : 0.12, k < 0 ? -0.12 : half, [ground - 0.2, ground - 0.2], [head, head], o + 0.02, ACCENT); for (const [y, h] of [[0.3, 0.05], [0.62, 0.05]] as const) { const c = p(u + (k * half) / 2, o + 0.06); M.box(c[0], c[1], ux, uz, half * 0.46, 0.05, ground + (head - ground) * y, ground + (head - ground) * y + h * 2, TRIM); } }
  const c = p(u, o + 0.2); M.box(c[0], c[1], ux, uz, 0.16, 0.2, ground - 0.2, head, TRIM);
  // steps before it
  for (let i = 0; i < 3; i++) { const c = p(u, deep / 2 + 0.3 + i * 0.18); M.box(c[0], c[1], ux, uz, whole * 0.94 - i * 0.1, deep / 2 + 0.75 - i * 0.36, ground - 1, ground - 0.42 + i * 0.16, TRIM); }
  if (level) return; // (set into a front that goes straight up over it: Notre-Dame)
  // the gable: its coping, leaves up its edges, a wheel in it, a cross on it, a pinnacle at each end
  const leaves = fine ? Math.max(4, Math.round((peak - crown(whole)) / 1.3)) : 0;
  coping(M, p, u - whole, crown(whole), u, peak, deep + 0.12, 0.5, leaves); coping(M, p, u, peak, u + whole, crown(whole), deep + 0.12, 0.5, leaves);
  const eye = spring + curve(W, 0) + (peak - spring - curve(W, 0)) * 0.36, r = Math.min(half * 0.42, (peak - eye) * 0.36);
  if (r > 0.35) wheel(M, (x, d) => p(x, d + deep), u, eye, r, false);
  if (fine && half > 1.4) { const f = crown(whole), g = (peak - f) * 0.86; coping(M, p, u - whole * 0.8, f + (peak - f) * 0.06, u, f + g, deep + 0.05, 0.2, 0, 0.1); coping(M, p, u, f + g, u + whole * 0.8, f + (peak - f) * 0.06, deep + 0.05, 0.2, 0, 0.1); }
  const t = p(u, deep - 0.2); cross(M, t[0], t[1], ux, uz, peak, Math.min(1.3, half * 0.34));
  for (const k of [-1, 1]) { const q = p(u + k * whole, deep - 0.35); M.box(q[0], q[1], ux, uz, 0.42, 0.42, ground - 0.5, spring + half * 0.7, BLANK, TRIM); pinnacle(M, q[0], q[1], ux, uz, 0.36, spring + half * 0.7, half * 1.5); }
}

/** Raises it. */
export function raiseWest(M: Mesh, w: West): void {
  const axis = (o0: number): P => (u, o) => [w.x + w.dx * u - w.dz * (o + o0), w.z + w.dz * u + w.dx * (o + o0)];
  for (const d of w.doors) portal(M, axis(d.out), d.u, d.half, w.ground, w.ground + d.peak, w.fine);
  if (!w.gap) return;
  const { half, out, y1, rose } = w.gap, p = axis(out), q: P = (u, o) => p(u - half, o), L = half * 2, [a, b] = [p(-half, 0), p(half, 0)], y0 = w.ground + w.doors[0].peak * 0.8;
  M.upright(a[0], a[1], b[0], b[1], w.ground - 0.5, y1, y1, BLANK);
  M.level([[...p(-half, 0), ...p(half, 0), ...p(half, -1.8), ...p(-half, -1.8)]], y1, TRIM);
  const tall = y1 - w.ground, ledge = (y: number): void => M.ledge(a, b, y - 0.4, y, 0.3), arcade = (v0: number, v1: number): void => { const n = Math.max(4, Math.round(L / 1.5)), W = L / n; for (let i = 0; i < n; i++) { lancet(M, q, W * (i + 0.5), W * 0.32, v0 + 0.5, v1 - 0.2, false, false); if (w.fine) { const s = q(W * (i + 0.5), 0.22), f = W * 0.17, H = v1 - v0 - 1.4; M.turned(s[0], s[1], [[f, v0 + 0.5], [f * 1.2, v0 + 0.5 + H * 0.12], [f * 0.75, v0 + 0.5 + H * 0.6], [f * 0.45, v0 + 0.5 + H * 0.7], [f * 0.55, v0 + 0.5 + H * 0.82], [0, v0 + 0.5 + H * 0.92]], 5, TRIM); } } };
  let y = y0;
  if (rose) {
    const at = Math.max(w.ground + tall * 0.46, w.ground + w.doors[0].peak + rose * 0.95), v = at + rose * 1.16;
    wheel(M, q, half, at, rose, w.fine);
    const [ux, uz] = [w.dx, w.dz];
    for (const s of [-1, 1]) { const e = p(s * rose * 1.14, 0.12); M.box(e[0], e[1], ux, uz, 0.17, 0.16, at - rose * 1.14, v, TRIM); }
    ledge(v + 0.2);
    y = v + 0.3;
    const g = Math.min(5.5, (y1 - y) * 0.4);
    if (g > 2.6) { arcade(y, y + g); ledge(y + g + 0.2); y += g + 0.4; }
    if (y1 - y > 6) for (const s of [0.27, 0.73]) traceried(M, q, L * s, Math.min(L * 0.15, (y1 - y) * 0.2), y + 0.8, y1 - 1.3, w.fine);
    else if (y1 - y > 3) arcade(y, y1 - 0.4);
  } else { const r = Math.min(half * 0.66, (y1 - y) * 0.24); traceried(M, q, half, r, Math.max(y + 0.5, w.ground + w.doors[0].peak * 0.9), y1 - 1.6, w.fine); }
  ledge(y1);
  if (w.gap.gable < 2) return;
  const t = w.gap.gable, m = p(0, 0), n = Math.max(6, Math.round(t / 1.1));
  M.upright(a[0], a[1], m[0], m[1], y1, y1, y1 + t, BLANK); M.upright(m[0], m[1], b[0], b[1], y1, y1 + t, y1, BLANK);
  coping(M, p, -half, y1, 0, y1 + t, 0.22, 0.6, w.fine ? n : 0); coping(M, p, 0, y1 + t, half, y1, 0.22, 0.6, w.fine ? n : 0);
  if (w.fine) { // blind tracery all over it: a smaller gable within the gable, circles, slender shafts at its foot
    coping(M, p, -half * 0.72, y1 + 0.5, 0, y1 + t * 0.76, 0.1, 0.3, 0, 0.1); coping(M, p, 0, y1 + t * 0.76, half * 0.72, y1 + 0.5, 0.1, 0.3, 0, 0.1);
    for (const [u, v, R] of [[0, 0.47, 0.14], [-0.3, 0.2, 0.1], [0.3, 0.2, 0.1]] as const) ringed(M, p, half * u, y1 + t * v, half * 1.4 * R, 0.12);
  }
  wheel(M, q, half, y1 + t * 0.2, Math.min(half * 0.2, t * 0.15), false);
  cross(M, p(0, -0.1)[0], p(0, -0.1)[1], w.dx, w.dz, y1 + t, 1.4);
}
