// THE TOWERS OF A TOWN'S OLD WALL. A map tells how high they are, seldom more, and they stood in Rothenburg as so many cathedral towers, with buttresses, pinnacles and no roof.
// A gate's tower is a square shaft of rough stone or plaster with corners of hewn blocks, slits for the watch, a room with small windows under the eaves, a steep roof of the
// town's own tiles with a little house for the bell on it, and the street goes through its foot. South of the Alps it ends in battlements.
import { BLANK, GILT, IRON, LEVEL, LOUVRE, PITCHED, TIMBER, TRIM, type Mesh, type Pt } from './houses-mesh';
import { clock } from './helms';
import { arch } from './venice';
import type { House } from './houses-raise';

/** `way`: how the street runs that goes through it, and how wide */
export interface Ward { way: Pt | null; toothed: boolean; high: number; /** the wall itself, not a tower */ wall?: boolean; }
const FLAT = /^(IT|ES|PT|MT|HR|GR|CY|FR|GB|IE|UA)$/;

/** Is this lone tower of a church, or of the town's wall? `churches`: middles and breadths of all that are churches. */
export const warded = (x: number, z: number, area: number, churches: readonly (readonly [number, number, number])[]): boolean => area > 22 && !churches.some(([a, b, q]) => Math.hypot(a - x, b - z) < q * 0.75 + 14);
/** The street under it: the piece of a road that crosses its middle. */
export function ward(x: number, z: number, area: number, cc: string, high: number, lat: number, lines: Iterable<{ ax: number; az: number; bx: number; bz: number }>): Ward {
  const q = Math.sqrt(area) * 0.34; let way: Pt | null = null;
  for (const l of lines) {
    const dx = l.bx - l.ax, dz = l.bz - l.az, L = Math.hypot(dx, dz) || 1, t = Math.max(0, Math.min(1, ((x - l.ax) * dx + (z - l.az) * dz) / (L * L)));
    if (Math.hypot(l.ax + dx * t - x, l.az + dz * t - z) < q) { way = [dx / L, dz / L]; break; }
  }
  return { way, toothed: FLAT.test(cc) && !(cc === 'FR' && lat > 47), high };
}
/** Of what they are: the rough stone or the plaster of old walls, and the tiles of the houses about them. */
export function walled(all: House[]): void {
  for (const h of all) if (h.ward) {
    let best: House | null = null, d = 90; for (const o of all) if (!o.ward && o.use !== 'church' && o.roof !== 'flat' && o.area > 40) { const e = Math.hypot(o.x - h.x, o.z - h.z); if (e < d) { d = e; best = o; } }
    const f = h.facts; if (best) for (let i = 4; i < 8; i++) f[i] = best.facts[i];
    const v = 0.88 + (h.seed % 7) * 0.035; f[0] = 0.4 * v; f[1] = 0.345 * v; f[2] = 0.265 * v; f[3] = 24; f[8] = 0.5; f[9] = 0.445; f[10] = 0.35; for (let i = 0; i < 3; i++) f[44 + i] = f[i]; if (f[48] < 0.102) f[48] = 0.3;
  }
}

export function wardtower(M: Mesh, h: House, w: Ward, luck: (n: number) => number): number {
  const ring = h.rings[0], n = ring.length / 2, fine = h.far === 0, near = h.far < 2; let long = 0, dx = 1, dz = 0;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, ax = ring[j * 2] - ring[i * 2], az = ring[j * 2 + 1] - ring[i * 2 + 1], L = Math.hypot(ax, az); if (L > long) { long = L; dx = ax / L; dz = az / L; } }
  let lu = 1e9, hu = -1e9, lv = 1e9, hv = -1e9; for (let i = 0; i < n; i++) { const u = ring[i * 2] * dx + ring[i * 2 + 1] * dz, v = -ring[i * 2] * dz + ring[i * 2 + 1] * dx; lu = Math.min(lu, u); hu = Math.max(hu, u); lv = Math.min(lv, v); hv = Math.max(hv, v); }
  const round = n > 7 && h.area / ((hu - lu) * (hv - lv)) < 0.86, cu = (lu + hu) / 2, cv = (lv + hv) / 2, x = cu * dx - cv * dz, z = cu * dz + cv * dx, a = (hu - lu) / 2, b = (hv - lv) / 2, q = Math.min(a, b), g = h.ground, tip = g + w.high;
  const kind = luck(61), up = w.toothed ? 1.5 : Math.min(w.high * 0.34, 2 * q * (kind < 0.45 ? 1.25 : 1.05)), lantern = !w.toothed && kind > 0.4 && q > 1.9, y = tip - up - (lantern ? q * 0.55 : 0), room = y - Math.min(3.1, w.high * 0.14);
  // its four walls: how far along, how far out
  const walls = ([[dx, dz, a, b], [-dx, -dz, a, b], [-dz, dx, b, a], [dz, -dx, b, a]] as const).map(([ux, uz, half, far]) => ({ ux, uz, half, p: (u: number, o: number): Pt => [x + uz * (far + o) + ux * u, z - ux * (far + o) + uz * u] }));
  if (round) {
    const r = Math.sqrt(h.area / Math.PI); M.turned(x, z, [[r + 0.12, h.foot], [r, g + 1.4], [r, y]], near ? 20 : 10, BLANK);
    if (near) for (let i = 0; i < 6; i++) { const t = (i * Math.PI) / 3 + 0.3, c = Math.cos(t), s = Math.sin(t); for (const [v, tall] of [[y - 2, 1], [g + (y - g) * (i % 2 ? 0.36 : 0.6), 0.9]]) M.box(x + c * (r + 0.01), z + s * (r + 0.01), -s, c, 0.22, 0.05, v, v + tall, LOUVRE); }
    M.turned(x, z, [[r, y - 0.3], [r + 0.22, y - 0.1], [r + 0.22, y + 0.08], [r, y + 0.1]], near ? 20 : 10, TRIM);
    if (w.toothed) crest(M, x, z, 1, 0, r, r, y, true); else { M.turned(x, z, [[r + 0.5, y], [r * 0.8, y + up * 0.3], [0.02, y + up]], near ? 20 : 10, PITCHED); vane(M, x, z, dx, dz, y + up); }
    return tip;
  }
  const gate = w.way && q > 1.9 && near, along = w.way ? Math.abs(w.way[0] * dx + w.way[1] * dz) > 0.7 : false; // (does the street run the way of its first two walls?)
  const r = gate ? Math.min(q * 0.52, 2.1) : 0, spring = g + (gate ? Math.max(1.9, Math.min(3, w.high * 0.13)) : 0), crown = spring + r + 0.9;
  if (gate) {
    // ---- the passage: an arch front and back, two walls and a vault between them
    for (const k of walls) if ((Math.abs(k.ux * dx + k.uz * dz) > 0.7) !== along) {
      const deep = (along ? a : b), p = (u: number, o: number): Pt => k.p(u, o); arch(M, p, -k.half, k.half, 0, r, h.foot, spring, crown, 0, deep, BLANK, fine, fine ? 10 : 6);
    } else { const c = k.p(-k.half, 0), e = k.p(k.half, 0); M.upright(c[0], c[1], e[0], e[1], h.foot, crown, crown, BLANK); }
  }
  M.box(x, z, dx, dz, a, b, gate ? crown : h.foot, y, BLANK, LEVEL, true);
  if (near) {
    for (const k of walls) {
      const slit = (u: number, v: number, wide: number, tall: number, shut = false): void => { const c = k.p(u - wide, 0.02), e = k.p(u + wide, 0.02); M.upright(c[0], c[1], e[0], e[1], v, v + tall, v + tall, LOUVRE); if (!fine) return; for (const s of [-1, 1]) { const o = k.p(u + s * (wide + 0.08), 0.03); M.box(o[0], o[1], k.ux, k.uz, 0.08, 0.05, v - 0.08, v + tall + 0.1, TRIM); } for (const v1 of [v - 0.16, v + tall]) { const o = k.p(u, 0.04); M.box(o[0], o[1], k.ux, k.uz, wide + 0.18, 0.06, v1, v1 + 0.14, TRIM); } if (shut) for (const s of [-1, 1]) { const o = k.p(u + s * (wide * 1.6 + 0.1), 0.05); M.box(o[0], o[1], k.ux, k.uz, wide * 0.55, 0.03, v, v + tall, IRON); } };
      const m = k.half > 2.6 ? 3 : 2; for (let i = 0; i < m; i++) slit(((i + 0.5) / m - 0.5) * 2 * k.half * 0.82, room + (y - room) * 0.3, 0.3, 1.05); // (the watchman's room)
      for (let v = Math.max(crown, g + 6), i = 0; v < room - 3.4; v += 4.6, i++) slit((i % 2 ? 0.28 : -0.12) * k.half, v, i % 3 ? 0.11 : 0.24, i % 3 ? 1 : 0.9);
      const c = k.p(-k.half, 0), e = k.p(k.half, 0); M.ledge(c, e, room - 0.24, room, 0.16); M.ledge(c, e, y - 0.3, y, 0.22);
      if (gate && (Math.abs(k.ux * dx + k.uz * dz) > 0.7) !== along && w.high > 22 && room - crown > 6) clock(M, k.p, 0, room - q * 0.62, Math.min(1.35, q * 0.42));
    }
    if (fine) for (const s of [-1, 1]) for (const t of [-1, 1]) for (let v = g + 0.2, i = 0; v < room - 0.7; v += 0.62, i++) { // hewn blocks at the corners, long and short by turns
      const e = i % 2 ? 0.44 : 0.26, f = i % 2 ? 0.26 : 0.44; M.box(x + dx * s * (a - e + 0.035) - dz * t * (b - f + 0.035), z + dz * s * (a - e + 0.035) + dx * t * (b - f + 0.035), dx, dz, e, f, v, v + 0.56, TRIM); }
  }
  if (w.toothed) { crest(M, x, z, dx, dz, a, b, y, false); return tip; }
  // ---- the roof: a tent of four sides, broken at the foot, or cut off for the bell's house
  const eave = 0.42, t = Math.atan2(dz, dx) + Math.PI / 4, hip = (y0: number, a0: number, b0: number, y1: number, a1: number, b1: number): void => { // (a tapered block's four slopes)
    const at = (s: number, k: number, aa: number, bb: number, v: number): [number, number, number] => [x + dx * s * aa - dz * k * bb, v, z + dz * s * aa + dx * k * bb], c = [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
    for (let i = 0; i < 4; i++) { const [s0, k0] = c[i], [s1, k1] = c[(i + 1) % 4], ox = i % 2 === 0 ? -k0 * dz : s0 * dx, oz = i % 2 === 0 ? k0 * dx : s0 * dz, rise = y1 - y0, run = Math.max(0.05, i % 2 ? a0 - a1 : b0 - b1), L = Math.hypot(rise, run); M.flat4([at(s0, k0, a0, b0, y0), at(s0, k0, a1, b1, y1), at(s1, k1, a1, b1, y1), at(s1, k1, a0, b0, y0)], ox * (rise / L), run / L, oz * (rise / L), PITCHED); }
  };
  M.box(x, z, dx, dz, a + eave, b + eave, y - 0.02, y + 0.1, TRIM, LEVEL);
  const cut = lantern ? 0.24 : 0.02, ka = a - q, kb = b - q, s1 = q * 0.8, y1 = y + 0.08 + up * 0.24, y2 = y + 0.08 + up * (lantern ? 0.86 : 1);
  hip(y + 0.08, a + eave, b + eave, y1, ka + s1, kb + s1); hip(y1, ka + s1, kb + s1, y2, ka * (lantern ? 0 : 1) + q * cut, kb * (lantern ? 0 : 1) + q * cut);
  if (!lantern) { vane(M, x, z, dx, dz, y2); return tip; }
  const l = q * cut, y3 = y2 + l * 2; for (const s of [-1, 1]) for (const k of [-1, 1]) M.box(x + (dx * s - dz * k) * l * 0.86, z + (dz * s + dx * k) * l * 0.86, dx, dz, l * 0.14, l * 0.14, y2 - 0.1, y3, TRIM);
  M.box(x, z, dx, dz, l, l, y2 - 0.15, y2 + l * 0.5, TRIM, TRIM); M.turned(x, z, [[l * 0.42, y2 + l * 0.9], [l * 0.26, y2 + l * 1.3], [0, y2 + l * 1.6]], 6, IRON); M.box(x, z, dx, dz, l * 1.05, l * 1.05, y3, y3 + 0.08, TRIM, LEVEL, true);
  M.turned(x, z, [[l * 1.35 * Math.SQRT2, y3 + 0.05], [l * 0.6 * Math.SQRT2, y3 + l * 0.9], [0.02, y3 + l * 2.6]], 4, PITCHED, t); vane(M, x, z, dx, dz, y3 + l * 2.6);
  return y3 + l * 2.6;
}
/** Battlements round a flat top. */
function crest(M: Mesh, x: number, z: number, dx: number, dz: number, a: number, b: number, y: number, round: boolean): void {
  if (round) { const n = Math.max(8, Math.round((2 * Math.PI * a) / 1.7)); M.turned(x, z, [[a + 0.02, y], [a + 0.02, y + 0.7], [a - 0.4, y + 0.7], [a - 0.4, y]], n * 2, BLANK); for (let i = 0; i < n; i++) { const t = (i * 2 * Math.PI) / n; M.box(x + Math.cos(t) * (a - 0.19), z + Math.sin(t) * (a - 0.19), -Math.sin(t), Math.cos(t), 0.45, 0.21, y + 0.6, y + 1.5, BLANK, TRIM); } return; }
  for (const [ux, uz, half, far] of [[dx, dz, a, b], [-dx, -dz, a, b], [-dz, dx, b, a], [dz, -dx, b, a]] as const) {
    const at = (u: number): Pt => [x + uz * (far - 0.2) + ux * u, z - ux * (far - 0.2) + uz * u], c = at(0), n = Math.max(2, Math.round((2 * half) / 1.7)); M.box(c[0], c[1], ux, uz, half, 0.21, y, y + 0.7, BLANK, TRIM);
    for (let i = 0; i <= n; i++) { const e = at(-half + 0.4 + ((2 * half - 0.8) * i) / n); M.box(e[0], e[1], ux, uz, 0.42, 0.21, y + 0.6, y + 1.5, BLANK, TRIM); }
  }
}
const vane = (M: Mesh, x: number, z: number, dx: number, dz: number, y: number): void => { M.box(x, z, dx, dz, 0.035, 0.035, y - 0.2, y + 1.5, IRON); M.turned(x, z, [[0, y + 0.1], [0.15, y + 0.26], [0, y + 0.42]], 6, GILT); M.box(x + dx * 0.25, z + dz * 0.25, dx, dz, 0.27, 0.02, y + 1.05, y + 1.35, GILT); };
/** The wall between the towers: loopholes on the field's side, and on the town's the walk of the watch, posts and a rail before its shade. */
export function rampart(M: Mesh, h: House): void {
  if (h.far > 1) return;
  const e_ = h.edges.filter((e) => e.L > 2.4); if (!e_.length) return;
  for (const e of e_) {
    const inward = (e.z + e.dz * e.L * 0.5) * e.dx - (e.x + e.dx * e.L * 0.5) * e.dz < 0; // (the town lies in the middle of its wall, as a rough copy does round its town)
    const p = (u: number, o: number): Pt => [e.x + e.dx * u - e.dz * o, e.z + e.dz * u + e.dx * o], top = h.ground + h.eave;
    if (inward && h.eave > 4.6) {
      const y = top - 2.15, a = p(0.15, 0.03), b = p(e.L - 0.15, 0.03), n = Math.max(1, Math.round(e.L / 2.6)); M.upright(a[0], a[1], b[0], b[1], y, top - 0.12, top - 0.12, IRON);
      const c = p(e.L / 2, 0.3); M.box(c[0], c[1], e.dx, e.dz, e.L / 2, 0.32, y - 0.16, y, TIMBER, TIMBER, true); M.box(c[0] - e.dz * 0.24, c[1] + e.dx * 0.24, e.dx, e.dz, e.L / 2, 0.05, y + 0.92, y + 1.04, TIMBER, TIMBER, true);
      for (let i = 0; i <= n; i++) { const q = p(0.1 + ((e.L - 0.2) * i) / n, 0.52); M.box(q[0], q[1], e.dx, e.dz, 0.08, 0.08, y, top, TIMBER); }
    } else for (let u = 2.2; u < e.L - 1; u += 4.4) { const a = p(u - 0.07, 0.02), b = p(u + 0.07, 0.02); M.upright(a[0], a[1], b[0], b[1], top - 1.9, top - 0.95, top - 0.95, LOUVRE); }
  }
}
