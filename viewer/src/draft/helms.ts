// WHAT A FAMOUS TOWER WEARS. A town that opens on its great tower is known by that tower's crown: over the Old Town Square in Prague two black helms with
// eight small turrets each, over Krakow's market a spire in a ring of turrets with a gilded crown round it, in Bruges the clock and the open arches. The map
// has a pyramid there and its height, and a bare pyramid on a box is no town in particular.
import { BLANK, GILT, IRON, LEVEL, LOUVRE, PITCHED, TRIM, type Mesh, type Pt } from './houses-mesh';
import type { House } from './houses-raise';

/** `turrets`: a steep helm with a turret at each corner, and four more halfway up on a great one (Bohemia, Transylvania); `ring`: a spire within a ring of them; `bulb`: a dark
 *  bulbous dome with a lantern; `cupola`: an octagon of stone with a dome and a lantern (Spain). `on` is the outline it covers and `y` where it begins. */
export interface Helm { form: 'turrets' | 'ring' | 'bulb' | 'cupola'; on: number[]; y: number; tip: number; great: boolean; crown: boolean }
interface Famed { form?: Helm['form']; crown?: boolean; clock?: boolean; airy?: boolean; walls?: readonly number[]; below?: readonly number[] }

const SLATE = 21, BRICK = 16, STONE = 19;
/** latitude, longitude; what the tower there has that no rule would guess */
const FAMED: readonly (readonly [number, number, Famed])[] = [
  [50.06174, 19.93899, { form: 'ring', crown: true, walls: [0.36, 0.15, 0.078, BRICK] }], [50.06158, 19.93898, { form: 'bulb', walls: [0.36, 0.15, 0.078, BRICK] }],
  [40.95022, -4.12608, { form: 'cupola' }],
  [51.20823, 3.22479, { clock: true, airy: true, walls: [0.42, 0.395, 0.34, STONE], below: [0.235, 0.15, 0.095, BRICK] }],
];
/** Where a church's steep roof has a turret at each corner. */
const TURRETS = (cc: string, lat: number, lon: number): boolean => /^(CZ|SK)$/.test(cc) || (cc === 'RO' && lat > 45.3 && lat < 47.4 && lon > 23 && lon < 26.3);
/** Those of them that stand near here, in metres east and south. */
export const near = (list: readonly (readonly [number, number, ...unknown[]])[], lat: number, lon: number): Pt[] => list.map(([a, b]) => [(b - lon) * 111195 * Math.cos((lat * Math.PI) / 180), (lat - a) * 111195] as Pt).filter(([x, z]) => Math.hypot(x, z) < 2500);
export const famed = (lat: number, lon: number): Pt[] => near(FAMED, lat, lon);

const paint = (h: House, w: readonly number[]): void => { for (let i = 0; i < 4; i++) h.facts[i] = w[i]; };
const top = (h: House): number => h.ground + h.eave;
/** Gives the towers their helms. `some` are the pieces that towers are made of. */
export function helmed(towers: House[], some: House[], cc: string, lat: number, lon: number): void {
  const k = 111195 * Math.cos((lat * Math.PI) / 180);
  for (const h of towers) {
    const la = lat - h.z / 111195, lo = lon + h.x / k, across = Math.sqrt(h.area), it = FAMED.find(([a, b]) => Math.hypot((a - la) * 111195, (b - lo) * k) < 5)?.[2];
    const pointed = h.roof === 'pyramidal' && h.rise > 1.3 * across, form = it ? it.form : pointed && across > 4 && top(h) - h.base > 18 && TURRETS(cc, la, lo) ? 'turrets' : undefined;
    if (it?.walls) paint(h, it.walls);
    if (it?.clock && h.edges.length > 5 && h.hung) h.belfry!.clock = true;
    if (it?.airy && h.edges.length > 5 && h.hung) { h.belfry!.airy = true; h.belfry!.struts = some.find((o) => o !== h && o.edges.length === 4 && Math.hypot(o.x - h.x, o.z - h.z) < 3 && Math.abs(top(o) - h.foot) < 4)?.rings[0]; }
    if (it?.below && h.edges.length < 6) paint(h, it.below);
    if (form === 'cupola' && h.roof === 'flat') { // (the map tells its height with all that is on it)
      const tip = top(h); h.eave -= 1.35 * across;
      h.belfry!.helm = { form, on: h.rings[0], y: top(h), tip, great: false, crown: false }; continue;
    }
    if (!form || !pointed) continue;
    // what it stands on: the broadest piece whose walls end near where this one's do; its helm covers that, and not only the thin core the map draws
    let base = h;
    for (const o of some) if (o !== h && o.area > base.area && o.area < 330 && Math.hypot(o.x - h.x, o.z - h.z) < 2.5 && top(o) < top(h) + 1.5 && top(o) > top(h) - Math.max(6, h.rise * 0.65)) base = o;
    const y = base === h ? top(h) : top(base);
    for (const o of some) if (o !== h && Math.hypot(o.x - h.x, o.z - h.z) < 2.5 && o.area < 330 && Math.abs(top(o) - y) < 6) { o.roof = 'flat'; o.rise = 0; (o.belfry ??= { borne: 1, open: '', bell: false }).borne = 1; }
    for (const o of some) if (o !== h && Math.hypot(o.x - h.x, o.z - h.z) < 2.5 && it?.walls) paint(o, it.walls);
    h.belfry!.helm = { form, on: base.rings[0], y, tip: top(h) + h.rise, great: top(h) + h.rise - h.base > 60, crown: !!it?.crown };
    h.belfry!.borne = 1;
    [h.facts[4], h.facts[5], h.facts[6], h.facts[7]] = [0.034, 0.038, 0.047, SLATE];
  }
}

type V3 = [number, number, number];
/** A pole with gilded balls on it, or a star. */
function finial(M: Mesh, x: number, z: number, y: number, s: number): void {
  M.turned(x, z, [[s * 0.1, y - s], [s * 0.07, y + s * 2.4]], 6, IRON);
  M.turned(x, z, [[0, y + s * 0.2], [s * 0.42, y + s * 0.5], [s * 0.42, y + s * 0.72], [0, y + s]], 8, GILT);
  M.turned(x, z, [[0, y + s * 2.2], [s * 0.2, y + s * 2.4], [0, y + s * 2.6]], 6, GILT);
}
/** A small round turret with a steep cap: where, how broad, from where, how high its walls and its cap are. */
function turret(M: Mesh, x: number, z: number, r: number, y: number, wall: number, cap: number, sides: number): void {
  M.turned(x, z, [[r * 0.3, y - r * 1.7], [r, y], [r, y + wall]], sides, PITCHED);
  for (let i = 0; i < sides; i += 2) { const a = ((i + 0.5) * 2 * Math.PI) / sides, q = r * Math.cos(Math.PI / sides) + 0.02, w = r * 0.2, c: Pt = [x + Math.cos(a) * q, z + Math.sin(a) * q]; M.upright(c[0] + Math.sin(a) * w, c[1] - Math.cos(a) * w, c[0] - Math.sin(a) * w, c[1] + Math.cos(a) * w, y + wall * 0.35, y + wall * 0.85, y + wall * 0.85, LOUVRE); }
  M.turned(x, z, [[r * 1.22, y + wall - 0.05], [r * 0.78, y + wall + cap * 0.16], [0, y + wall + cap]], sides, PITCHED);
  finial(M, x, z, y + wall + cap, Math.max(0.3, r * 0.42));
}

/** The helm itself. Returns how high it is. */
export function helm(M: Mesh, h: House, t: Helm): number {
  const p = t.on, m = p.length / 2, H = t.tip - t.y, fine = h.far === 0, sides = fine ? 8 : 6, cx = p.reduce((a, v, i) => a + (i % 2 ? 0 : v), 0) / m, cz = p.reduce((a, v, i) => a + (i % 2 ? v : 0), 0) / m;
  const R = Math.min(...Array.from({ length: m }, (_, i) => { const j = (i + 1) % m, dx = p[j * 2] - p[i * 2], dz = p[j * 2 + 1] - p[i * 2 + 1]; return Math.abs((cx - p[i * 2]) * dz - (cz - p[i * 2 + 1]) * dx) / (Math.hypot(dx, dz) || 1); }));
  const turn = Math.atan2(p[3] - p[1], p[2] - p[0]) + Math.PI / 8, y = t.y;
  /** the corners of its outline, or as many points round it as there are turrets */
  const corner = (i: number, k: number): Pt => [cx + (p[(i % m) * 2] - cx) * k, cz + (p[(i % m) * 2 + 1] - cz) * k];
  // the walk round its foot, behind a wall that stands out on a moulding
  for (let i = 0; i < m; i++) {
    const a = corner(i, 1.03), b = corner(i + 1, 1.03), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.4) continue;
    M.ledge(a, b, y - 0.5, y - 0.15, 0.24); M.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (b[0] - a[0]) / L, (b[1] - a[1]) / L, L / 2, 0.14, y - 0.15, y + 1, BLANK, TRIM);
  }
  M.level([p], y + 0.02, LEVEL);
  if (t.form === 'bulb') {
    const r = R * 1.12, s = (q: readonly Pt[]): Pt[] => q.map(([a, b]) => [a * r, y + b * H] as Pt);
    M.turned(cx, cz, s([[0.86, 0], [0.86, 0.07], [1.02, 0.1], [1.06, 0.16], [1, 0.23], [0.8, 0.31], [0.52, 0.365], [0.4, 0.4], [0.44, 0.42]]), 16, PITCHED);
    for (let i = 0; i < 8; i++) { const a = turn + (i * Math.PI) / 4; M.box(cx + Math.cos(a) * r * 0.32, cz + Math.sin(a) * r * 0.32, Math.cos(a), Math.sin(a), 0.13, 0.13, y + H * 0.41, y + H * 0.56, PITCHED); }
    M.turned(cx, cz, s([[0.2, 0.41], [0.2, 0.56]]), 8, IRON);
    M.turned(cx, cz, s([[0.36, 0.55], [0.46, 0.56], [0.44, 0.6], [0.3, 0.66], [0.13, 0.7], [0.08, 0.76], [0.03, 0.95]]), 12, PITCHED);
    finial(M, cx, cz, y + H * 0.94, 0.7);
    return t.tip + 1;
  }
  if (t.form === 'cupola') {
    const r = R * 0.8, v = (b: number): number => y + b * H, w = r * Math.cos(Math.PI / 8);
    M.turned(cx, cz, [[r, y], [r, v(0.33)]], 8, BLANK, turn); M.turned(cx, cz, [[r * 1.1, v(0.31)], [r * 1.1, v(0.345)], [r * 0.95, v(0.35)]], 8, TRIM, turn);
    for (let i = 0; i < 8; i++) {
      const a = turn + ((i + 0.5) * Math.PI) / 4, dx = -Math.sin(a), dz = Math.cos(a), s = r * 0.17, q: Pt = [cx + Math.cos(a) * (w + 0.03), cz + Math.sin(a) * (w + 0.03)];
      M.upright(q[0] - dx * s, q[1] - dz * s, q[0] + dx * s, q[1] + dz * s, v(0.07), v(0.25), v(0.25), IRON); M.upright(q[0] + dx * s, q[1] + dz * s, q[0] - dx * s, q[1] - dz * s, v(0.07), v(0.25), v(0.25), IRON);
      const c = turn + (i * Math.PI) / 4; M.turned(cx + Math.cos(c) * r, cz + Math.sin(c) * r, [[r * 0.09, v(0.33)], [r * 0.07, v(0.42)], [0, v(0.52)]], 4, TRIM);
    }
    M.turned(cx, cz, Array.from({ length: 9 }, (_, i) => { const a = (i * Math.PI) / 16; return [r * 0.93 * Math.cos(a) + r * 0.14 * Math.sin(a), v(0.345 + 0.33 * Math.sin(a))] as Pt; }), 16, BLANK);
    M.turned(cx, cz, [[r * 0.2, v(0.66)], [r * 0.2, v(0.82)], [r * 0.27, v(0.83)], [r * 0.2, v(0.88)], [r * 0.05, v(0.93)], [r * 0.03, v(1)]], 8, TRIM);
    for (let i = 0; i < m; i++) { const c = corner(i, 0.86); M.turned(c[0], c[1], [[R * 0.13, y], [R * 0.13, v(0.12)], [0, v(0.36)]], 4, TRIM, turn); }
    finial(M, cx, cz, t.tip - 0.4, 0.5);
    return t.tip + 1;
  }
  if (t.form === 'ring') {
    const n = 8, r = R * 0.21, line: Pt[] = [[R * 0.74, y], [R * 0.7, y + H * 0.1], [R * 0.5, y + H * 0.2], [R * 0.44, y + H * 0.36], [0, t.tip]];
    M.turned(cx, cz, line, 8, PITCHED, turn);
    for (let i = 0; i < n; i++) { const a = turn + ((i + 0.0) * 2 * Math.PI) / n, d = R * 0.86; turret(M, cx + Math.cos(a) * d, cz + Math.sin(a) * d, r, y + 0.9, H * 0.13, H * 0.26, sides); }
    if (t.crown) { // a gilded crown, hung round the spire
      const v = y + H * 0.55, q = R * 0.44 * (1 - (0.55 - 0.36) / 0.64) + 0.42;
      M.turned(cx, cz, [[q * 0.86, v - 0.2], [q, v], [q * 1.06, v + 0.55], [q * 0.96, v + 0.6]], 16, GILT);
      for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; M.turned(cx + Math.cos(a) * q, cz + Math.sin(a) * q, [[0.2, v + 0.5], [0.24, v + 0.85], [0, v + 1.45]], 5, GILT); }
    }
    finial(M, cx, cz, t.tip - 0.2, 0.85);
    return t.tip + 2;
  }
  // ---- a steep helm of eight sides, turrets over the corners of the tower, and on a great one four more on its slopes
  const r0 = R * 0.93, rr = R * (t.great ? 0.24 : 0.2), at = (q: number): number => r0 * (1 - q);
  M.turned(cx, cz, [[r0 * 1.04, y + 0.1], [at(0.05), y + H * 0.05], [0, t.tip]], 8, PITCHED, turn);
  if (m < 6) for (let i = 0; i < m; i++) { const c = corner(i, 0.93); turret(M, c[0], c[1], rr, y + 0.7, H * 0.14, H * 0.25, sides); }
  if (t.great) for (let i = 0; i < 4; i++) { const c = corner(i, 1), d = Math.hypot(c[0] - cx, c[1] - cz) || 1, q = at(0.47) + rr * 0.55; turret(M, cx + ((c[0] - cx) / d) * q, cz + ((c[1] - cz) / d) * q, rr * 0.8, y + H * 0.46, H * 0.09, H * 0.21, sides); }
  finial(M, cx, cz, t.tip - 0.2, t.great ? 1 : 0.6);
  return t.tip + 2;
}

/** A clock on a wall: black, its ring, its hours and hands of gold. `p` as in `lancet`. */
export function clock(M: Mesh, p: (u: number, o: number) => Pt, mid: number, y: number, r: number): void {
  const [a, b] = [p(0, 0), p(1, 0)], ux = b[0] - a[0], uz = b[1] - a[1], at = (d: number, t: number, o: number): V3 => { const q = p(mid + d * Math.sin(t), o); return [q[0], y + d * Math.cos(t), q[1]]; };
  const ring = (r0: number, r1: number, o: number, kind: number): void => { for (let i = 0; i < 24; i++) { const s = (i * Math.PI) / 12, t = s + Math.PI / 12; M.flat4([at(r0, s, o), at(r0, t, o), at(r1, t, o), at(r1, s, o)].reverse(), -uz, 0, ux, kind); } };
  const hand = (t: number, d0: number, d1: number, w: number, o: number): void => { const s = Math.PI / 2, q = (d: number, k: number): V3 => { const u = d * Math.sin(t) + k * Math.sin(t + s), v = d * Math.cos(t) + k * Math.cos(t + s), c = p(mid + u, o); return [c[0], y + v, c[1]]; }; M.flat4([q(d0, w), q(d0, -w), q(d1, -w), q(d1, w)].reverse(), -uz, 0, ux, GILT); };
  ring(0, r, 0.1, IRON); ring(r * 0.93, r, 0.14, GILT); ring(r * 0.62, r * 0.66, 0.14, GILT);
  for (let i = 0; i < 12; i++) hand((i * Math.PI) / 6, r * 0.7, r * 0.9, r * 0.035, 0.14);
  hand(0.62 * Math.PI, 0, r * 0.52, r * 0.05, 0.16); hand(0.27 * Math.PI, 0, r * 0.84, r * 0.035, 0.18);
}

/** A flying buttress from a pier to a wall: straight above, hollow below. */
export function flyer(M: Mesh, a: V3, b: V3, half: number, deep: number): void {
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
  if (L < 0.5) return;
  const dx = (b[0] - a[0]) / L, dz = (b[2] - a[2]) / L, n = 5, up = (b[1] - a[1]) / L, q = (t: number, v: number, s: number): V3 => [a[0] + dx * L * t - dz * half * s, v, a[2] + dz * L * t + dx * half * s];
  const over = (t: number): number => a[1] + (b[1] - a[1]) * t, under = (t: number): number => over(t) - deep - (Math.max(0, b[1] - a[1]) * 0.55 + L * 0.16) * (1 - Math.sin((t * Math.PI) / 2)) ;
  for (let i = 0; i < n; i++) {
    const s = i / n, t = (i + 1) / n, l = Math.hypot(1, up);
    for (const w of [1, -1]) { const f = [q(s, under(s), w), q(t, under(t), w), q(t, over(t), w), q(s, over(s), w)]; M.flat4(w > 0 ? f : f.reverse(), -dz * w, 0, dx * w, BLANK); }
    M.flat4([q(s, over(s), 1), q(t, over(t), 1), q(t, over(t), -1), q(s, over(s), -1)], (-dx * up) / l, 1 / l, (-dz * up) / l, TRIM);
    M.flat4([q(s, under(s), -1), q(t, under(t), -1), q(t, under(t), 1), q(s, under(s), 1)], dx * 0.5, -0.86, dz * 0.5, BLANK);
  }
}
