// CHURCHES FACED WITH MARBLE: white from Carrara, and laid into it in frames or in stripes the dark green of Prato or black stone. Hardly thirty stand in the
// world, all but a few of them between Genoa and Orvieto, and every one of them is the picture its town is known by. No map tells it: Florence's dome
// stood on a drum of bare plaster.
import { ACCENT, BLANK, IRON, TRIM, type Mesh, type Pt } from './houses-mesh';
import { lancet } from './belfries';
import type { Edge, House } from './houses-raise';

/** `framed`: oblongs one beside another over bands; `striped`: a dark course to every light one or two; `plain`: no more than thin lines; `arcaded`:
 *  row over row of small arches on columns, which on anything round stand free before the wall. */
export type Marble = 'framed' | 'striped' | 'plain' | 'arcaded';
const GREEN = [0.055, 0.088, 0.068], BLACK = [0.06, 0.066, 0.064], GRAY = [0.33, 0.345, 0.345];
/** latitude, longitude, how far round it in metres, how it is laid, how high a course is, of what */
export const FACED: readonly (readonly [number, number, number, Marble, number, readonly number[]])[] = [
  [43.7731, 11.2564, 112, 'framed', 0, GREEN], [43.3177, 11.329, 62, 'striped', 0.72, BLACK], [42.717, 12.1133, 60, 'striped', 0.6, BLACK], [43.7232, 10.3955, 165, 'arcaded', 0, GRAY],
  [43.882, 11.0977, 45, 'striped', 1.1, GREEN], [43.9334, 10.9177, 45, 'striped', 0.9, GREEN], [44.4077, 8.9313, 50, 'striped', 0.8, BLACK], [43.8406, 10.5059, 45, 'arcaded', 0, GREEN],
  [43.40187, 10.85934, 8, 'striped', 0.42, BLACK],
];

/** Towers that lean, and are known for it: where, which way (east, south), how far to a metre of height; and how broad it is over its steps. */
const LEANING: readonly (readonly [number, number, number, number, number])[] = [[43.72295, 10.39662, 0.006, 0.069, 15.5]];

/** Tells the churches that are faced so, and lets them be white. */
export function marbled(all: House[], lat: number, lon: number): void {
  const k = 111195 * Math.cos((lat * Math.PI) / 180), gone = new Set<House>();
  for (const [a, b, r, how, course, dark] of FACED) {
    const x = (b - lon) * k, z = (lat - a) * 111195;
    if (Math.abs(x) > 3000 || Math.abs(z) > 3000) continue;
    for (const h of all) {
      const d = Math.hypot(h.x - x, h.z - z);
      // (its front and its tower's storeys are drawn piece by piece, and not every piece says that it is of a church)
      if (d > r || h.far > 1 || gone.has(h) || !(h.use === 'church' || (d < 0.75 * r && (h.hung || (how === 'striped' && h.area < 260))))) continue;
      const round = h.edges.length > 9 && h.area > 60 && h.edges.every((e) => Math.abs(Math.hypot(e.x - h.x, e.z - h.z) / Math.sqrt(h.area / Math.PI) - 1) < 0.14);
      if (how === 'arcaded' && round && !h.hung && h.area > 500 && h.roof !== 'dome' && h.eave > 25) { h.roof = 'dome'; h.rise = Math.sqrt(h.area / Math.PI) * 1.15; h.eave = Math.max(12, h.eave - h.rise * 0.8); } // a baptistery
      else if (how === 'arcaded' && round && h.area < 400) { h.roof = 'flat'; h.rise = 0; }
      if (h.use !== 'church') { h.facts[15] = 3; h.use = 'church'; }
      h.belfry = undefined;
      if (how === 'arcaded' && h.roof !== 'flat') { h.facts[4] = 0.36; h.facts[5] = 0.375; h.facts[6] = 0.37; h.facts[7] = 22; } // (sheets of lead)
      const lean = LEANING.find(([p, q]) => Math.hypot((q - lon) * k - h.x, (lat - p) * 111195 - h.z) < 12);
      if (lean && round) {
        h.lean = [lean[2], lean[3]];
        const q = Math.min(1, lean[4] / 2 / Math.sqrt(h.area / Math.PI)); // (its outline on the map is that of its steps)
        for (const p of h.rings) for (let i = 0; i < p.length; i += 2) { p[i] = h.x + (p[i] - h.x) * q; p[i + 1] = h.z + (p[i + 1] - h.z) * q; }
        for (const e of h.edges) { e.x = h.x + (e.x - h.x) * q; e.z = h.z + (e.z - h.z) * q; e.L *= q; }
        h.area *= q * q; h.leaning = true; h.hung = false; h.foot = h.base - 0.4; h.eave = 55.4;
        for (const o of all) if (o !== h && Math.hypot(o.x - h.x, o.z - h.z) < 9 && o.area < 900) gone.add(o); // (whatever else the map draws there would stand upright within it)
      }
      h.marble = { how, course };
      if (how === 'arcaded' && !lean && !h.hung && h.edges.length > 8 && h.area > 60 && h.area < 180 && h.eave < 22) { h.roof = 'pyramidal'; h.rise = Math.sqrt(h.area) * 0.34; h.facts[4] = 0.36; h.facts[5] = 0.375; h.facts[6] = 0.37; h.facts[7] = 22; } // an apse, under half a cone
      h.towered = true;
      const f = h.facts;
      f[0] = 0.62; f[1] = 0.6; f[2] = 0.545; f[3] = 19; f[8] = 0.66; f[9] = 0.63; f[10] = 0.57; f[16] = dark[0]; f[17] = dark[1]; f[18] = dark[2];
    }
  }
  // of the arms of a cross only the longest shows its end to the west; and what stands out from a wall hides the windows behind it
  const own = all.filter((h) => h.marble?.how === 'arcaded' && !gone.has(h) && !h.hung);
  for (const h of own) {
    h.marble!.arm = own.some((o) => o !== h && o.area > h.area && Math.hypot(o.x - h.x, o.z - h.z) < 0.6 * Math.sqrt(o.area));
    h.marble!.hides = own.filter((o) => o !== h && o.edges.length > 8 && o.area < 400 && !o.lean).map((o) => [o.x, o.z, Math.sqrt(o.area / 2) + 0.6, o.ground + o.eave + o.rise]);
  }
  if (gone.size) all.splice(0, all.length, ...all.filter((h) => !gone.has(h)));
}

/** The tower everybody comes to see: a blind ground storey twice as high as any other, six galleries whose columns stand free before a wall in their shade, and a narrower bell chamber. */
export function campanile(M: Mesh, h: House): number {
  const fine = h.far === 0, R = 7.74, core = 5.5, LOW = 11.2, S = 6.05, g = h.ground, sides = fine ? 30 : 16;
  const on = (r: number, t: number): Pt => [h.x + r * Math.cos(t), h.z + r * Math.sin(t)];
  /** a row of arches on a circle: `free` stands before a wall in the shade, else it lies on one */
  const arcade = (r: number, y0: number, y1: number, n: number, free: boolean, q: number): void => {
    const step = (2 * Math.PI) / n, half = (r * step) / 2, lid = y1 - 0.55, spring = lid - half * 0.86 - 0.15, k = fine ? 6 : 3;
    for (let i = 0; i < n; i++) {
      const t = i * step, c = on(r - 0.12, t), dx = -Math.sin(t), dz = Math.cos(t);
      M.turned(c[0], c[1], [[q * 1.5, y0], [q * 1.5, y0 + 0.18], [q, y0 + 0.3], [q * 0.9, spring - 0.3], [q * 1.6, spring - 0.02]], fine ? 8 : 5, TRIM);
      M.box(c[0], c[1], dx, dz, q * 1.9, q * 1.7, spring - 0.02, spring + 0.16, TRIM);
      for (let j = 0; j < k; j++) { // the wall over the arch, and its underside
        const a = -1 + (2 * j) / k, b = a + 2 / k, y = (u: number): number => spring + 0.14 + Math.sqrt(Math.max(0, 1 - u * u)) * half * 0.86, A = on(r, t + ((a + 1) / 2) * step), B = on(r, t + ((b + 1) / 2) * step), C = on(r - 0.5, t + ((b + 1) / 2) * step), D = on(r - 0.5, t + ((a + 1) / 2) * step);
        M.upright(B[0], B[1], A[0], A[1], y(b), lid, lid, TRIM, 0, 0, y(a));
        if (free && fine) M.flat4([[A[0], y(a), A[1]], [B[0], y(b), B[1]], [C[0], y(b), C[1]], [D[0], y(a), D[1]]], 0, -1, 0, TRIM);
      }
    }
    M.turned(h.x, h.z, [[r, lid], [r + 0.12, lid + 0.08], [r + 0.34, y1 - 0.18], [r + 0.34, y1], [core - 0.1, y1]], sides, TRIM);
  };
  M.turned(h.x, h.z, [[R + 0.55, h.foot], [R + 0.55, g + 0.25], [R + 0.3, g + 0.3], [R + 0.3, g + 0.7], [R - 0.55, g + 0.75], [R - 0.55, g + LOW]], sides, BLANK);
  for (let v = g + 2; v < g + LOW - 2; v += 1.5) M.turned(h.x, h.z, [[R - 0.535, v], [R - 0.535, v + 0.34]], sides, ACCENT); // its gray courses
  arcade(R, g + 0.7, g + LOW, 15, false, 0.3);
  if (fine) for (let i = 0; i < 15; i++) { // (a lozenge of dark marble in the head of each arch)
    const t = ((i + 0.5) * 2 * Math.PI) / 15, c = on(R - 0.52, t), dx = -Math.sin(t), dz = Math.cos(t), y = g + LOW - 2.5, w = 0.52;
    for (const [q, o, kind] of [[w * 1.25, 0, TRIM], [w, 0.03, ACCENT], [w * 0.55, 0.06, TRIM]] as const) { const x = c[0] + Math.cos(t) * o, z = c[1] + Math.sin(t) * o; M.flat4([[x - dx * q, y, z - dz * q], [x, y - q, z], [x + dx * q, y, z + dz * q], [x, y + q, z]], Math.cos(t), 0, Math.sin(t), kind); }
  }
  const d = on(R - 0.52, Math.PI); M.upright(d[0], d[1] - 0.75, d[0], d[1] + 0.75, g + 0.7, g + 4, g + 4, IRON);
  for (let s = 0; s < 6; s++) {
    const y = g + LOW + S * s;
    M.turned(h.x, h.z, [[core, y], [core, y + S]], sides, BLANK);
    M.turned(h.x, h.z, [[core + 0.012, y + S - 2.1], [core + 0.012, y + S - 0.5]], sides, IRON); // (the shade under the next floor)
    for (let i = 0; i < 3; i++) { const t = s * 1.05 + i * 2.1, p = on(core + 0.05, t), dx = -Math.sin(t) * 0.42, dz = Math.cos(t) * 0.42; M.upright(p[0] + dx, p[1] + dz, p[0] - dx, p[1] - dz, y + 0.1, y + 2.3, y + 2.3, IRON); }
    arcade(R - 0.05, y, y + S, 30, true, 0.17);
  }
  const top = g + LOW + S * 6, r = R * 0.74;
  M.turned(h.x, h.z, [[r, top], [r, top + 0.5]], sides, BLANK); M.turned(h.x, h.z, [[r - 0.8, top], [r - 0.8, top + 7.6]], sides, BLANK);
  for (let i = 0; i < 6; i++) { const t = (i * Math.PI) / 3 + 0.3, w = 0.85, p = on(r - 0.77, t), dx = -Math.sin(t), dz = Math.cos(t); for (let j = 0; j < 6; j++) { const a = -1 + j / 3, b = a + 1 / 3, y = (u: number): number => top + 4.3 + Math.sqrt(Math.max(0, 1 - u * u)) * w; M.upright(p[0] + dx * b * w, p[1] + dz * b * w, p[0] + dx * a * w, p[1] + dz * a * w, top + 0.9, y(b), y(a), IRON); } }
  arcade(r, top + 0.5, top + 7.9, 12, false, 0.2);
  M.level([Array.from({ length: sides }, (_, i) => on(r, (-i * 2 * Math.PI) / sides)).flat()], top + 7.9, TRIM);
  for (let i = 0; i < 28; i++) { const t = (i * Math.PI) / 14, c = on(R - 0.35, t); M.box(c[0], c[1], 1, 0, 0.025, 0.025, top, top + 1.1, IRON); } M.turned(h.x, h.z, [[R - 0.33, top + 1.05], [R - 0.33, top + 1.12]], sides, IRON);
  return top + 7.9;
}

/** Bends what was just built of a house over: every point as far to the side as it stands high. */
export function leaned(M: Mesh, h: House, from: number): void { const p = M.P.a, [x, z] = h.lean!; for (let i = from; i < M.P.n; i += 3) { const y = Math.max(0, p[i + 1] - h.ground); p[i] += x * y; p[i + 2] += z * y; } }

/** The heights at which one order of a church of the Pisan kind ends and the next begins, over the ground: the same all round it, whatever pieces the map draws it in. */
const ORDERS = [11.3, 20.6, 26.5, 32.5, 38.5];
/** One wall of such a church: at its foot tall blind arches with lozenges in their heads, over them flat pilasters under a straight beam, over the aisles' roofs a row of small arches; on
 *  the front to the west galleries whose columns stand free. Its windows are narrow, with round heads. */
function arcades(M: Mesh, h: House, e: Edge, y0: number, y1: number, front: boolean): void {
  const L = e.L, fine = h.far === 0, nx = -e.dz, nz = e.dx, at = (u: number, out: number): Pt => [e.x + e.dx * u + nx * out, e.z + e.dz * u + nz * out];
  const strip = (u0: number, u1: number, v0: number, v1: number, kind: number, out: number, t0 = v1, t1 = v1): void => { const a = at(u0, out), b = at(u1, out); M.upright(a[0], a[1], b[0], b[1], v0, t0, t1, kind); };
  const marks = [y0, ...ORDERS.map((v) => h.base + v).filter((v) => v > y0 + 2.6 && v < y1 - 3.4), y1], parts = fine ? 8 : 5;
  /** half a circle over `mid`: what lies between it and the line `lid`, or, with `ring`, a band round it */
  const arch = (mid: number, half: number, spring: number, lid: number, out: number, ring: number): void => {
    for (let j = 0; j < parts; j++) {
      const a = -1 + (2 * j) / parts, b = a + 2 / parts, y = (t: number, w: number): number => spring + Math.sqrt(Math.max(0, w * w - (t * half) ** 2));
      if (ring) { const w = half + ring, c = -w + (2 * w * j) / parts, d = c + (2 * w) / parts, over = (u: number): number => spring + Math.sqrt(Math.max(0, w * w - u * u)), under = (u: number): number => (Math.abs(u) < half ? spring + Math.sqrt(half * half - u * u) : spring), A = at(mid + c, out), B = at(mid + d, out); M.upright(A[0], A[1], B[0], B[1], under(c), over(c), over(d), TRIM, 0, 0, under(d)); } else { const A = at(mid + a * half, out), B = at(mid + b * half, out); M.upright(A[0], A[1], B[0], B[1], y(a, half), lid, lid, TRIM, 0, 0, y(b, half)); }
    }
  };
  const window = (mid: number, half: number, lo: number, hi: number): void => {
    const spring = hi - half, c = at(mid, 1);
    if (h.marble!.hides?.some(([x, z, r, y]) => lo < y + 0.4 && Math.hypot(x - c[0], z - c[1]) < r + half)) return;
    for (let j = 0; j < parts; j++) { const a = -half + (2 * half * j) / parts, b = a + (2 * half) / parts, y = (u: number): number => spring + Math.sqrt(Math.max(0, half * half - u * u)); strip(a + mid, b + mid, lo, 0, IRON, 0.03, y(a), y(b)); }
    arch(mid, half, spring, hi, 0.13, 0.17);
    for (const k of [-1, 1]) { const p = at(mid + k * (half + 0.085), 0.06); M.box(p[0], p[1], e.dx, e.dz, 0.085, 0.07, lo, spring, TRIM); }
    const p = at(mid, 0.1); M.box(p[0], p[1], e.dx, e.dz, half + 0.3, 0.13, lo - 0.18, lo, TRIM);
  };
  for (let s = 0; s + 1 < marks.length; s++) {
    const v0 = marks[s], v1 = marks[s + 1], foot = v0 - h.base < 3, loft = v0 - h.base > 18, open = front && !foot, flat = !foot && !loft && !open;
    const m = Math.max(1, Math.round(L / (foot ? 4.5 : open ? 1.9 : flat ? 3.1 : 2.7))), W = L / m, q = foot ? 0.24 : open ? 0.12 : 0.17, half = W / 2 - q, out = foot ? 0.34 : open ? 0.85 : 0.2;
    const lid = v1 - 0.62, spring = lid - (flat ? 0.1 : Math.min(half, (v1 - v0) * 0.4) + 0.25), sill = v0 + (foot ? 0.55 : 0.12), door = foot && front;
    // gray courses in the white, thin, and closer the higher one looks
    for (let v = v0 + 1.2; v < lid - 0.5; v += 1.45) strip(0, L, v, v + 0.2, ACCENT, 0.012);
    if (L > 0.8) { M.ledge(at(0, 0), at(L, 0), v1 - 0.34, v1 - 0.04, out + 0.22); M.ledge(at(0, 0), at(L, 0), v1 - 0.62, v1 - 0.34, out + 0.04); }
    if (foot && L > 0.8) M.ledge(at(0, 0), at(L, 0), v0 - 0.4, sill - 0.12, 0.42);
    if (open) strip(0, L, sill, lid, ACCENT, 0.01); // (the shade in the walk behind the columns)
    const flank = (u: number): boolean => door && L > 14 && [0.2, 0.5, 0.8].some((k) => Math.abs(u - L * k) < 2.1);
    for (let i = 0; i <= m; i++) {
      if (flank(W * i)) continue;
      const c = at(W * i, out - q * 0.7);
      if (flat || loft) M.box(c[0], c[1], e.dx, e.dz, q, q * 0.7, sill, spring, TRIM); else M.turned(c[0], c[1], [[q * 1.5, sill], [q * 1.5, sill + 0.16], [q, sill + 0.28], [q * 0.88, spring - 0.3], [q * 1.45, spring - 0.04]], fine ? 8 : 5, TRIM);
      M.box(c[0], c[1], e.dx, e.dz, q * 1.6, q * 1.35, spring - 0.05, spring + 0.17, TRIM);
    }
    if (flat) strip(0, L, spring + 0.1, lid, TRIM, out - 0.02);
    else for (let i = 0; i < m; i++) arch(W * (i + 0.5), W / 2, spring + 0.1, lid + 0.02, out, 0);
    if (open) continue;
    for (let i = 0; i < m; i++) {
      const u = W * (i + 0.5);
      if (door && [0.2, 0.5, 0.8].some((k) => Math.abs(u - L * k) < 4)) continue;
      if (foot && fine && half > 1.3) { // the lozenge, set into the arch's head
        const y = spring + 0.25, c = (o: number): Pt => at(u, o);
        for (const [w, o, kind] of [[0.92, 0.03, TRIM], [0.72, 0.05, ACCENT], [0.4, 0.07, TRIM], [0.22, 0.09, ACCENT]] as const) { const [x, z] = c(o); M.flat4([[x - e.dx * w, y, z - e.dz * w], [x, y - w, z], [x + e.dx * w, y, z + e.dz * w], [x, y + w, z]], nx, 0, nz, kind); }
      }
      if (i % 2 === (foot ? 1 : 0)) { const w = Math.min(foot ? 0.42 : 0.5, half * 0.42), tall = spring - sill; const hi = foot ? spring - 1.1 : flat ? spring - tall * 0.2 : spring; if (tall > 1.8) window(u, w, Math.max(sill + tall * 0.2, hi - (foot ? 2.9 : 3.5)), hi); }
    }
  }
}

/** Its inlay on one wall, from `y0` up to `y1`, and higher under a gable (`top`). The windows are cut here too, so that a frame never runs through one. */
export function inlaid(M: Mesh, h: House, e: Edge, y0: number, y1: number, top: (u: number) => number, front: boolean): void {
  const { how, course } = h.marble!, L = e.L, H = y1 - y0, fine = h.far === 0, o = 0.025;
  if (L < 0.5 || H < 0.8 || h.far > 1) return;
  const at = (u: number, out: number): Pt => [e.x + e.dx * u - e.dz * out, e.z + e.dz * u + e.dx * out];
  const strip = (u0: number, u1: number, v0: number, v1: number, kind = ACCENT, out = o): void => { if (u1 - u0 < 0.05 || v1 - v0 < 0.03) return; const a = at(u0, out), b = at(u1, out); M.upright(a[0], a[1], b[0], b[1], v0, v1, v1, kind); };
  const frame = (u0: number, u1: number, v0: number, v1: number, w: number): void => { strip(u0, u1, v0, v0 + w); strip(u0, u1, v1 - w, v1); strip(u0, u0 + w, v0 + w, v1 - w); strip(u1 - w, u1, v0 + w, v1 - w); };
  /** between which two points of the wall there is wall at this height: a gable grows narrower */
  const reach = (v: number): [number, number] => { let a = 0, b = L; if (v > y1) { const n = 40; while (a < L && top(a) < v) a += L / n; while (b > a && top(b) < v) b -= L / n; } return [a, b]; };
  const peak = Math.max(y1, top(L / 2)), dome = h.roof === 'dome', drum = dome && L > 7 && H > 5, R = drum ? Math.min(2.7, H * 0.24, L * 0.17) : 0, eye = y1 - Math.min(H * 0.5, R * 1.32 + 2.6);
  if (how === 'arcaded') {
    if (!dome && h.edges.length <= 8) { arcades(M, h, e, y0, y1, front); return; }
    const free = h.edges.length > 9 && !dome, n = Math.max(1, Math.round(H / (free ? 6.6 : 5.4))), S = H / n, m = Math.max(1, Math.round(L / (free ? 1.75 : 2.3))), W = L / m, half = W / 2 - 0.13, parts = fine ? 6 : 4;
    for (let s = 0; s < n; s++) {
      const v0 = y0 + S * s, v1 = v0 + S, open = free && s > 0, out = open ? 0.62 : 0.14, lid = v1 - 0.5, spring = lid - half - 0.25, sill = v0 + (s ? 0.1 : 0.5);
      if (L > 0.8) M.ledge(at(0, 0), at(L, 0), v1 - 0.42, v1 - 0.06, out + 0.2);
      if (front && s === 0) continue;
      if (open) for (let i = 1; i < m; i += 3) strip(W * i - 0.3, W * i + 0.3, sill, sill + 2.1, IRON, 0.015); // (small doors onto the walk behind them)
      for (let i = 0; i <= m; i++) { const c = at(W * i, out - 0.09); M.box(c[0], c[1], e.dx, e.dz, 0.11, 0.09, sill, spring, TRIM); M.box(c[0], c[1], e.dx, e.dz, 0.17, 0.12, spring - 0.05, spring + 0.16, TRIM); }
      if (!free && !front && spring - sill > 1.6) for (let i = 1; i < m; i += s ? 3 : 4) lancet(M, (u, q) => at(u, q), W * (i + 0.5), Math.min(0.42, half * 0.45), sill + (spring - sill) * 0.3, spring + half * 0.35, false, false); // (a narrow window under every third arch)
      if (!free) for (let v = v0 + 1; v < lid - 0.6; v += 1.35) strip(0, L, v, v + 0.3, ACCENT, 0.012); // (gray courses in the white marble)
      const a = at(0, out), b = at(L, out);
      M.upright(a[0], a[1], b[0], b[1], lid - 0.22, v1 - 0.4, v1 - 0.4, TRIM);
      for (let i = 0; i < m; i++) for (let j = 0; j < parts; j++) {
        const t0 = -1 + (2 * j) / parts, t1 = t0 + 2 / parts, p = at(W * (i + 0.5) + (t0 * W) / 2, out), q = at(W * (i + 0.5) + (t1 * W) / 2, out), y = (t: number): number => spring + Math.sqrt(Math.max(0, 1 - t * t)) * half;
        M.upright(p[0], p[1], q[0], q[1], y(t0), lid - 0.22, lid - 0.22, TRIM, 0, 0, y(t1));
      }
    }
  } else if (how === 'striped') {
    for (let v = y0 + course; v < peak - 0.3; v += course * 2) { const [a, b] = reach(v + course); strip(a, b, v, v + course); }
    const m = Math.floor(L / 5.4) || (L > 2.6 && H > 4 ? 1 : 0), half = Math.min(0.85, L * 0.14, H * 0.11), v1 = y1 - Math.min(1.5, H * 0.12);
    if (!front && !dome && H > 3.5) for (let i = 0; i < m; i++) lancet(M, (u, q) => at(u, q + 0.035), (L * (i + 0.5)) / m, half, Math.max(v1 - half * 8.5, y0 + H * 0.3), v1, false, fine);
  } else {
    // ---- storeys, a moulding and a dark band at each; and in each a row of oblongs
    const n = Math.max(1, Math.round(H / (how === 'framed' ? 6.4 : 5))), S = H / n, m = Math.max(1, Math.round(L / (dome ? 3.3 : 2.9))), W = L / m, w = Math.min(0.24, W * 0.08);
    for (let s = 0; s < n; s++) {
      const v0 = y0 + S * s, v1 = v0 + S;
      strip(0, L, v1 - 0.95, v1 - 0.6);
      if (L > 1.2) M.ledge(at(0, 0), at(L, 0), v1 - 0.5, v1 - 0.12, s + 1 === n ? 0.32 : 0.2);
      if (how === 'plain' || front) continue;
      for (let i = 0; i < m; i++) {
        const u0 = W * i + 0.16, u1 = W * (i + 1) - 0.16, lo = v0 + 0.3, hi = v1 - 1.15;
        if (u1 - u0 < 0.7 || hi - lo < 0.9) continue;
        if (R && Math.abs((u0 + u1) / 2 - L / 2) < R * 1.35 + (u1 - u0) / 2 && hi > eye - R * 1.35 && lo < eye + R * 1.35) continue;
        frame(u0, u1, lo, hi, w);
        if (fine && u1 - u0 > 1.7 && hi - lo > 2.6) frame(u0 + w * 2.4, u1 - w * 2.4, lo + w * 2.4, hi - w * 2.4, w * 0.45);
      }
    }
    if (peak > y1 + 1) for (let v = y1 + 0.8; v < peak - 0.6; v += 2.2) { const [a, b] = reach(v + 0.4); strip(a + 0.3, b - 0.3, v, v + 0.4); }
  }
  // ---- a round window in the drum, else tall pointed ones
  if (R) {
    const n = fine ? 28 : 16, mid = L / 2, ring = (r0: number, r1: number, out: number, kind: number): void => {
      for (let i = 0; i < n; i++) {
        const p = (r: number, k: number): [number, number, number] => { const t = (k * 2 * Math.PI) / n, q = at(mid + r * Math.cos(t), out); return [q[0], eye + r * Math.sin(t), q[1]]; };
        M.flat4([p(r0, i), p(r1, i), p(r1, i + 1), p(r0, i + 1)], -e.dz, 0, e.dx, kind);
      }
    };
    ring(0, R * 0.8, 0.03, IRON); ring(R * 0.8, R * 0.94, 0.17, TRIM); ring(R * 0.94, R * 1.08, 0.06, ACCENT); ring(R * 1.08, R * 1.22, 0.11, TRIM); ring(R * 1.22, R * 1.32, 0.05, ACCENT);
  }
}
