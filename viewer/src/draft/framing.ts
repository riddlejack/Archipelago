// WHAT A VISITOR SEES FIRST: whether a place to stand gives a picture, once everything round it is known. One wall over a fifth of what one sees, a shed's
// long side or a church's, a garden wall before one's nose: each has cost a town its first impression though the street ran on past it for miles.
import type { ViewDoc } from '../load';
import type { Screen } from './fronts';
import { within, type Plot } from './plot';
import { Files as Filed } from './roads-net';
import { keeping, windowed } from './trade-words';

/** x, z of one end and the other, how high over the ground, whose it is, how much of the picture it may fill before it is too much, and how likely one finds a shop in it, 0 to 1 */
type Face = [number, number, number, number, number, string, number, number];
const HOLY = /church|cathedral|chapel|mosque|temple|religious/, DULL = /religious|church|cathedral|chapel|mosque|temple|industrial|warehouse|shed|garage|hangar|parking|storage|utility|barn|service|factory|manufacture|supermarket|roof|carport|stadium/;
const HALF = Math.tan((27.5 * Math.PI) / 180), WIDE = HALF * (16 / 9), COLS = 64, SHOPPING = 0.4;

type Stand = Pick<ViewDoc, 'x' | 'z' | 'yaw' | 'pitch'> & { name?: string };
export interface Sight { /** how much of the ground before one lies in shade, 0 to 1 */ shade: number; /** how much of the picture houses fill, none of them for more than a tenth */ built: number; /** how much of it shop fronts fill, those in the sun for twice as much */ shops: number; /** how much of the ground before one is bare paving, 0 to 1 */ bare: number; /** how much of the middle half of the picture ends at a shop 15 to 60 metres off */ street: number; /** how much of all of it at a wall without one, within 15 metres */ blank: number; /** the share of the picture that the largest house in it takes */ most: number; /** how much of its middle is houses square to the eye within thirty metres */ square: number; /** metres one sees straight on before a wall, at most 60 */ deep: number }

/** How badly the walls near by spoil a view: 0 where they don't, 1 where one of them is most of it. `screens`: the walls and hedges of gardens, each a line and its height. */
export function framing(plot: Plot, screens: Screen[], sun: { alt: number; az: number }, paved: (x: number, z: number) => boolean): { walls: (v: Stand, lookout?: boolean) => number; sight: (v: Stand) => Sight; light: (v: Stand, sun: { alt: number; az: number }) => number; /** how well houses stand along the poorer side of what lies ahead, 0 to 1 */ flank: (v: Stand) => number; /** a church or a tower over the end of the street, 0 to 2 */ closes: (v: Stand) => number; /** whether a wall stands in the way of one who walks so far on (or back), or at one's elbow there */ stuck: (v: Stand, on: number) => boolean } {
  const among = keeping(plot), faces = new Filed<Face>(16), doors = new Filed<[number, number]>(16), put = (f: Face): void => faces.put(f, Math.min(f[0], f[2]), Math.min(f[1], f[3]), Math.max(f[0], f[2]), Math.max(f[1], f[3]));
  for (const q of plot.map.place ?? []) if (q.p[0] && windowed(q)) doors.put([q.p[0][0], q.p[0][1]], q.p[0][0], q.p[0][1]);
  // (a house keeps its shops on the street; the end wall that it turns to a corner is as blank as any)
  const ways = new Filed<[number, number]>(16);
  for (const w of plot.map.segment ?? []) if (w.kind === 2 && /^(trunk|primary|secondary|tertiary|residential|unclassified|living_street|pedestrian)$/.test(String(w.props.class ?? ''))) for (const p of w.p) for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], n = Math.ceil(Math.hypot(dx, dz) / 5);
    for (let k = 0; k < n && n < 800; k++) { const x = p[i] + (dx * (k + 0.5)) / n, z = p[i + 1] + (dz * (k + 0.5)) / n; if (Math.abs(x) < 500 && Math.abs(z) < 500) ways.put([x, z], x, z); }
  }
  const fronts = (ax: number, az: number, bx: number, bz: number, out: number): boolean => {
    const L = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / L, uz = (bz - az) / L, mx = (ax + bx) / 2, mz = (az + bz) / 2;
    for (const [x, z] of ways.near(mx + uz * out * 9, mz - ux * out * 9, L / 2 + 10)) { const d = ((x - mx) * uz - (z - mz) * ux) * out; if (d > 1 && d < 19 && Math.abs((x - mx) * ux + (z - mz) * uz) < L / 2 + 2) return true; }
    return false;
  };
  for (const b of plot.map.building ?? []) {
    const r = b.p[0];
    if (b.kind !== 3 || !r || Math.hypot(r[0], r[1]) > 480) continue;
    let a = 0;
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1];
    const what = `${String(b.props.class ?? '')} ${String(b.props.subtype ?? '')}`, area = Math.abs(a) / 2, h = Number(b.props.height ?? 0) || Number(b.props.num_floors ?? 0) * 3.2 || (HOLY.test(what) ? Math.min(18, 5 + 0.4 * Math.sqrt(area)) : 7), dull = DULL.test(what) || (area > 900 && h < 9), keeps = among(b);
    const walls: [ax: number, az: number, bx: number, bz: number, L: number, street: boolean, shops: number][] = [], box = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const L = Math.hypot(r[i] - r[j], r[i + 1] - r[j + 1]) || 1;
      walls.push([r[j], r[j + 1], r[i], r[i + 1], L, L > 3 && fronts(r[j], r[j + 1], r[i], r[i + 1], Math.sign(a)), 0]);
      box[0] = Math.min(box[0], r[i]); box[1] = Math.min(box[1], r[i + 1]); box[2] = Math.max(box[2], r[i]); box[3] = Math.max(box[3], r[i + 1]);
    }
    // (a wall with shops in it is what one came for; each shop is in the wall on the street that is nearest to where the map has it, as in houses.ts)
    const open = walls.some((w) => w[5]) ? walls.filter((w) => w[5]) : walls;
    if (!dull) for (const [x, z] of doors.near((box[0] + box[2]) / 2, (box[1] + box[3]) / 2, Math.hypot(box[2] - box[0], box[3] - box[1]) / 2 + 7)) {
      let best = within(b.p, x, z) ? 22 : 7, at: (typeof walls)[0] | null = null;
      for (const w of open) { const t = Math.max(0, Math.min(1, ((x - w[0]) * (w[2] - w[0]) + (z - w[1]) * (w[3] - w[1])) / (w[4] * w[4]))), d = Math.hypot(x - w[0] - (w[2] - w[0]) * t, z - w[1] - (w[3] - w[1]) * t); if (d < best) { best = d; at = w; } }
      if (at) at[6]++;
    }
    for (const [ax, az, bx, bz, , street, shops] of walls) put([ax, az, bx, bz, h, b.id, shops ? SHOPPING : dull ? 0.12 : 0.24, shops ? 1 : dull ? 0 : street ? keeps : 0.1 * keeps]);
  }
  for (const [n, [p, h, may = 0.07, whose = `wall ${n}`]] of screens.entries()) for (let i = 1; i < p.length; i++) put([p[i - 1][0], p[i - 1][1], p[i][0], p[i][1], h, whose, may, 0]);

  /** The columns of the picture that a wall can be in, one or two more to either side: each is then looked at closely. (Every wall for every column was half of what
   *  choosing the first views took, and that is most of a draft's last second.) */
  const span = new Int32Array(2), across = (f: Face, v: Stand, ux: number, uz: number, to: number): boolean => {
    const ax = f[0] - v.x, az = f[1] - v.z, bx = f[2] - v.x, bz = f[3] - v.z, a = ax * ux + az * uz, b = bx * ux + bz * uz;
    if ((a < 0.2 && b < 0.2) || (a > to + 1 && b > to + 1)) return false;
    if (a < 0.01 || b < 0.01) { span[0] = 0; span[1] = COLS - 1; return true; }
    const p = (az * ux - ax * uz) / a, q = (bz * ux - bx * uz) / b, col = COLS / 2 / WIDE;
    span[0] = Math.max(0, Math.floor((Math.min(p, q) + WIDE) * col) - 2); span[1] = Math.min(COLS - 1, Math.ceil((Math.max(p, q) + WIDE) * col) + 1);
    return span[0] <= span[1];
  };
  type Cover = Map<string, [share: number, may: number, front: number, close: number, touch: number]>;
  // (each spot is asked about several times over)
  const covers = new Map<string, Cover>(), sights = new Map<string, Sight>(), name = (v: Stand): string => `${v.x} ${v.z} ${v.yaw} ${v.pitch}`;
  const cover = (v: Stand): Cover => { const k = name(v); let c = covers.get(k); if (!c) covers.set(k, (c = covered(v))); return c; };
  const covered = (v: Stand): Cover => {
    const a = (v.yaw * Math.PI) / 180, ux = Math.sin(a), uz = -Math.cos(a), tilt = (v.pitch * Math.PI) / 180, sum = new Map<string, [number, number, number, number, number]>(), eye = plot.ground(v.x, v.z) + 1.62;
    const cols: [number, Face][][] = Array.from({ length: COLS }, () => []);
    for (const f of faces.near(v.x + ux * 38, v.z + uz * 38, 46)) {
      if (!across(f, v, ux, uz, 85)) continue;
      const ex = f[2] - f[0], ez = f[3] - f[1];
      for (let k = span[0]; k <= span[1]; k++) {
        const t = (((k + 0.5) / COLS) * 2 - 1) * WIDE, dx = ux - uz * t, dz = uz + ux * t, det = dx * ez - dz * ex; // (one step along this is one metre deep into the picture)
        if (Math.abs(det) < 1e-9) continue;
        const u = ((f[0] - v.x) * ez - (f[1] - v.z) * ex) / det, w = ((f[0] - v.x) * dz - (f[1] - v.z) * dx) / det;
        if (u > 0.25 && u < 85 && w >= 0 && w <= 1) cols[k].push([u, f]);
      }
    }
    for (const [k, met] of cols.entries()) {
      const t = (((k + 0.5) / COLS) * 2 - 1) * WIDE, dx = ux - uz * t, dz = uz + ux * t;
      // from near to far: each covers what is still open above the one before it
      let low = -HALF;
      for (const [u, f] of met.sort((p, q) => p[0] - q[0]).slice(0, 5)) {
        const g = plot.ground(v.x + dx * u, v.z + dz * u) - eye, at = (y: number): number => Math.max(-HALF, Math.min(HALF, Math.tan(Math.atan(y / u) - tilt))), foot = Math.max(low, at(g)), top = at(g + f[4]);
        if (top <= foot) continue;
        const s = sum.get(f[5]) ?? [0, f[6], 0, 0, 0], part = (top - foot) / (2 * HALF * COLS);
        s[1] = Math.max(s[1], f[6]);
        s[0] += part;
        if (u < 5) s[3] += part;
        // (nor does one wish to see a garden's hedge or wall at arm's length at the picture's edge)
        if (u < 2.3 || (u < 6 && f[6] < 0.1)) s[4] += part;
        if (f[6] === SHOPPING) s[2] += part * (lit(f, v.x + dx * u, v.z + dz * u, -dx, -dz) ? 1 : 0.5);
        sum.set(f[5], s); low = top;
      }
    }
    return sum;
  };
  /** The wall each column ends at within `most` metres, and how far off. */
  const ends = (v: Stand, ux: number, uz: number, near: Iterable<Face>, most: number): { to: Float64Array; at: (Face | null)[] } => {
    const to = new Float64Array(COLS).fill(most), at: (Face | null)[] = Array(COLS).fill(null);
    for (const f of near) {
      if (!across(f, v, ux, uz, most)) continue;
      const ex = f[2] - f[0], ez = f[3] - f[1];
      for (let k = span[0]; k <= span[1]; k++) {
        const t = (((k + 0.5) / COLS) * 2 - 1) * WIDE, dx = ux - uz * t, dz = uz + ux * t, det = dx * ez - dz * ex;
        if (Math.abs(det) < 1e-9) continue;
        const u = ((f[0] - v.x) * ez - (f[1] - v.z) * ex) / det, w = ((f[0] - v.x) * dz - (f[1] - v.z) * dx) / det;
        if (u > 0.25 && u < to[k] && w >= 0 && w <= 1) { to[k] = u; at[k] = f; }
      }
    }
    return { to, at };
  };
  // where the sun is, and whether a house stands between it and a spot `up` metres over the ground
  let sx = 0, sz = 0, rise = 1;
  const shine = (q: { alt: number; az: number }): void => { const a = (q.az * Math.PI) / 180; sx = Math.sin(a); sz = -Math.cos(a); rise = Math.tan((Math.max(1, q.alt) * Math.PI) / 180); };
  shine(sun);
  const hidden = (x: number, z: number, up: number, but?: Face): boolean => {
    const y = plot.ground(x, z) + up, far = Math.min(70, 40 / rise);
    for (const f of faces.near(x + (sx * far) / 2, z + (sz * far) / 2, far / 2 + 2)) {
      const ex = f[2] - f[0], ez = f[3] - f[1], det = sx * ez - sz * ex;
      if (f === but || Math.abs(det) < 1e-9) continue;
      const u = ((f[0] - x) * ez - (f[1] - z) * ex) / det, w = ((f[0] - x) * sz - (f[1] - z) * sx) / det;
      if (u > 0.05 && u < far && w >= 0 && w <= 1 && plot.ground(x + sx * u, z + sz * u) + f[4] > y + u * rise) return true;
    }
    return false;
  };
  /** a wall seen from the side (dx, dz) is on: does the sun fall on that side, at the height of its shops? */
  const lit = (f: Face, x: number, z: number, dx: number, dz: number): boolean => {
    let nx = -(f[3] - f[1]), nz = f[2] - f[0];
    if (nx * dx + nz * dz < 0) { nx = -nx; nz = -nz; }
    const n = Math.hypot(nx, nz) || 1;
    return (nx * sx + nz * sz) / n > 0.08 && !hidden(x + (nx / n) * 0.4, z + (nz / n) * 0.4, 2.5, f);
  };

  /** How far it is from a spot to the first wall higher than a man that way, or `most`. */
  const wallAt = (x: number, z: number, dx: number, dz: number, most: number): number => {
    let to = most;
    for (const f of faces.near(x + (dx * most) / 2, z + (dz * most) / 2, most / 2 + 1)) {
      const ex = f[2] - f[0], ez = f[3] - f[1], det = dx * ez - dz * ex;
      if (f[4] < 2.6 || Math.abs(det) < 1e-9) continue;
      const u = ((f[0] - x) * ez - (f[1] - z) * ex) / det, w = ((f[0] - x) * dz - (f[1] - z) * dx) / det;
      if (u > 0.05 && u < to && w >= 0 && w <= 1) to = u;
    }
    return to;
  };
  const stuck = (v: Stand, on: number): boolean => {
    const a = (v.yaw * Math.PI) / 180, e = on < 0 ? -1 : 1, ux = Math.sin(a) * e, uz = -Math.cos(a) * e, far = on * e, x = v.x + ux * far, z = v.z + uz * far;
    return wallAt(v.x, v.z, ux, uz, far + 0.8) < far + 0.8 || faces.near(x, z, 1).some((f) => {
      const dx = f[2] - f[0], dz = f[3] - f[1], t = Math.max(0, Math.min(1, ((x - f[0]) * dx + (z - f[1]) * dz) / (dx * dx + dz * dz || 1)));
      return f[4] > 1.2 && Math.hypot(f[0] + dx * t - x, f[1] + dz * t - z) < 0.7;
    });
  };
  // (a church's tower is a part of it with a height of its own: Kraków's is told 80 m, the church nothing)
  const parts = (plot.map.building_part ?? []).flatMap((b) => { const h = Number(b.props.height ?? 0), p = b.p[0]; return b.kind === 3 && p && h > 18 ? [[p[0], p[1], h]] : []; });
  // (a block of twelve floors over the lanes of an old town is what one sees first and what nobody came for: Dijon)
  const blocks = !plot.old ? [] : (plot.map.building ?? []).flatMap((b) => {
    const p = b.p[0], h = Number(b.props.height ?? 0) || Number(b.props.num_floors ?? 0) * 3.2, what = `${String(b.props.class ?? '')} ${String(b.props.subtype ?? '')}`;
    if (b.kind !== 3 || !p || h < 24 || HOLY.test(what) || /tower|gate|monument|castle|palace|civic|government|townhall|entertainment/.test(what) || /"common":\s*\{\s*"/.test(String(b.props.names ?? ''))) return [];
    let x = 0, z = 0; for (let i = 0; i < p.length; i += 2) { x += (2 * p[i]) / p.length; z += (2 * p[i + 1]) / p.length; }
    let wide = 0; for (let i = 0; i < p.length; i += 2) wide = Math.max(wide, Math.hypot(p[i] - x, p[i + 1] - z));
    return [{ x, z, wide, high: h }];
  });
  const marks = (plot.map.building ?? []).flatMap((b) => {
    const p = b.p[0], what = `${String(b.props.class ?? '')} ${String(b.props.subtype ?? '')}`, h = Number(b.props.height ?? 0) || Number(b.props.num_floors ?? 0) * 3.2;
    if (b.kind !== 3 || !p || !(/church|cathedral|mosque|temple/.test(what) || (h > 24 && /tower|gate|monument/.test(what)))) return [];
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
    const wide = Math.min(x1 - x0, z1 - z0);
    if (wide < 7) return [];
    let x = (x0 + x1) / 2, z = (z0 + z1) / 2, high = Math.max(h, Math.min(38, 12 + wide));
    for (const q of parts) if (q[2] > high && q[0] > x0 - 1 && q[0] < x1 + 1 && q[1] > z0 - 1 && q[1] < z1 + 1) { x = q[0]; z = q[1]; high = q[2]; }
    return [{ x, z, wide, high }];
  }), told = new Map<string, number>();

  /** How much of a tower looks over the roofs between: the tangent of its height less that of the steepest of them. */
  const above = (v: Stand, m: { x: number; z: number; wide: number; high: number }): number => {
    const dx = m.x - v.x, dz = m.z - v.z, d = Math.hypot(dx, dz), eye = plot.ground(v.x, v.z) + 1.6;
    const near = d - m.wide * 0.6 - 3, ex = dx / d, ez = dz / d;
    let over = 0; // (as steep as the roofs between hide it)
    for (const f of faces.near(v.x + (dx * near) / d / 2, v.z + (dz * near) / d / 2, near / 2 + 1)) {
      const fx = f[2] - f[0], fz = f[3] - f[1], det = ex * fz - ez * fx;
      if (Math.abs(det) < 1e-9) continue;
      const u = ((f[0] - v.x) * fz - (f[1] - v.z) * fx) / det, w = ((f[0] - v.x) * ez - (f[1] - v.z) * ex) / det;
      if (u > 0.5 && u < near && w >= 0 && w <= 1) over = Math.max(over, (plot.ground(v.x + ex * u, v.z + ez * u) + f[4] + 1.5 - eye) / u);
    }
    return Math.max(0, (plot.ground(m.x, m.z) + m.high - eye) / d - over);
  };
  const towers = (v: Stand): number => {
    const a = (v.yaw * Math.PI) / 180, ux = Math.sin(a), uz = -Math.cos(a);
    let bad = 0;
    for (const b of blocks) { const dx = b.x - v.x, dz = b.z - v.z, d = Math.hypot(dx, dz); if (d < 220 && d > 8 && (dx * ux + dz * uz) / d > 0.86) bad = Math.max(bad, Math.min(0.5, 2.2 * Math.max(0, above(v, b) - 0.05))); }
    return bad;
  };
  return {
    stuck,
    flank: (v) => {
      const a = (v.yaw * Math.PI) / 180, ux = Math.sin(a), uz = -Math.cos(a), k = `f${v.x} ${v.z} ${v.yaw}`, had = told.get(k);
      if (had !== undefined) return had;
      const side = [0, 0], far = /^(US|CA|AU|NZ|ZA)$/.test(plot.kit.cc) ? 44 : 30; // (streets out there are laid out for wagons to turn round in)
      for (const f of [5, 11, 17, 24, 32, 41]) for (const e of [0, 1]) { const s = e ? 1 : -1, d = wallAt(v.x + ux * f, v.z + uz * f, -uz * s, ux * s, far); side[e] += Math.max(0, Math.min(1, (far - d) / 12)) / 6; }
      const out = Math.min(...side);
      told.set(k, out);
      return out;
    },
    closes: (v) => {
      const a = (v.yaw * Math.PI) / 180, ux = Math.sin(a), uz = -Math.cos(a), k = `c${v.x} ${v.z} ${v.yaw}`, had = told.get(k);
      if (had !== undefined) return had;
      let best = 0;
      for (const m of marks) {
        const dx = m.x - v.x, dz = m.z - v.z, d = Math.hypot(dx, dz), aside = Math.abs(dx * uz - dz * ux) / d;
        if (d < 45 || d > 380 || dx * ux + dz * uz < 0 || aside > 0.28) continue;
        best = Math.max(best, Math.min(2, above(v, m) / 0.09) * (1 - 1.5 * aside));
      }
      told.set(k, best);
      return best;
    },
    // how well another hour would light it: the share of its walls, each column of the picture at half its house's height, and of its ground that the sun falls on,
    // and less for a sun one looks into, which leaves the sky white and every front before it gray
    light: (v, other) => {
      const a = (v.yaw * Math.PI) / 180, ux = Math.sin(a), uz = -Math.cos(a), wall = ends(v, ux, uz, faces.near(v.x + ux * 38, v.z + uz * 38, 46).filter((f) => f[4] > 2.4), 85);
      shine(other);
      let on = 0, all = 0, ground = 0, n = 0;
      for (let k = 0; k < COLS; k += 2) {
        const t = (((k + 0.5) / COLS) * 2 - 1) * WIDE, dx = ux - uz * t, dz = uz + ux * t, to = wall.to[k], at = wall.at[k];
        if (!at) continue;
        const big = Math.min(1, at[4] / to / HALF);
        all += big;
        let nx = -(at[3] - at[1]), nz = at[2] - at[0];
        if (nx * dx + nz * dz > 0) { nx = -nx; nz = -nz; }
        const m = Math.hypot(nx, nz) || 1, x = v.x + dx * to + (nx / m) * 0.4, z = v.z + dz * to + (nz / m) * 0.4, c = (nx * sx + nz * sz) / m;
        // (a sun that only grazes a wall lights it little)
        if (c > 0.06) for (const up of [0.3, 0.75]) if (!hidden(x, z, at[4] * up, at)) on += (big / 2) * Math.min(1, 0.45 + c);
      }
      for (const d of [5, 9, 16, 30]) for (let k = -2; k <= 2; k++) { const t = (k / 2.5) * WIDE * d; n++; if (!hidden(v.x + ux * d - uz * t, v.z + uz * d + ux * t, 0.1)) ground++; }
      const into = Math.max(0, ux * sx + uz * sz);
      shine(sun);
      return (all ? on / all : 0.5) + (0.4 * ground) / n - 0.55 * into * into;
    },
    walls: (v, lookout = false) => {
      let bad = 0, sheds = 0, arms = 0;
      // (even a shop window is too much when it stands at one's shoulder, and no one house should be a third of the picture)
      for (const [share, may, , close, touch] of cover(v).values()) { bad += Math.max(0, share - may, 0.8 * (close - 0.15)) + Math.max(0, touch - 0.05) + 1.5 * Math.max(0, share - 0.33); if (may > 0.07 && may < 0.13) sheds += Math.min(share, may); arms += close; }
      // (nor one shed beside another; and who climbs up for the view doesn't have it from a gap between two houses)
      return bad + towers(v) + Math.max(0, sheds - 0.14) + (lookout ? 1.6 * Math.max(0, arms - 0.03) : 0);
    },
    sight: (v) => {
      const had = sights.get(name(v));
      if (had) return had;
      let built = 0, shops = 0, most = 0, shade = 0, bare = 0, n = 0;
      for (const [share, may, front] of cover(v).values()) if (may > 0.07) { most = Math.max(most, share); built += Math.min(0.1, share); shops += Math.min(0.12, front); }
      const a = (v.yaw * Math.PI) / 180, ux = Math.sin(a), uz = -Math.cos(a);
      for (const d of [3.6, 4.6, 6.2, 9, 15, 30]) for (let k = -2; k <= 2; k++) { // (rows and columns of the picture's lower half)
        const t = (k / 2.5) * WIDE * d, x = v.x + ux * d - uz * t, z = v.z + uz * d + ux * t;
        n++;
        if (hidden(x, z, 0.1)) shade++;
        if (paved(x, z)) bare++;
      }
      // which house each column of the picture ends at
      let street = 0, blank = 0;
      const wall = ends(v, ux, uz, faces.near(v.x + ux * 32, v.z + uz * 32, 48).filter((f) => f[4] > 2.4), 60);
      for (let k = 0; k < COLS; k++) {
        const t = (((k + 0.5) / COLS) * 2 - 1) * WIDE, dx = ux - uz * t, dz = uz + ux * t, to = wall.to[k], at = wall.at[k];
        if (!at) continue;
        // (and one that stands square to the eye a little farther off, right where one looks: a barn's end in the middle of a street)
        if (to >= 15 && to < 34 && at[7] < 0.3 && Math.abs(t) < 0.6 * WIDE) { const ex = at[2] - at[0], ez = at[3] - at[1], c = Math.abs(ez * dx - ex * dz) / ((Math.hypot(ex, ez) || 1) * Math.hypot(dx, dz)); if (c > 0.7) blank += (0.8 * (1 - at[7])) / COLS; }
        if (to < 15) blank += (1 - at[7]) / COLS; else if (k >= COLS / 4 && k < (COLS * 3) / 4) street += at[7] / (COLS / 2);
      }
      // (whoever looks straight across a square or a street has a wall before them, not a town: how much of the middle of the picture is houses square to the eye and near)
      let square = 0;
      for (let k = COLS >> 2; k < (COLS * 3) >> 2; k++) { const at = wall.at[k]; if (!at || wall.to[k] > 30) continue; const ex = at[2] - at[0], ez = at[3] - at[1]; if (Math.abs(ez * ux - ex * uz) / (Math.hypot(ex, ez) || 1) > 0.88) square += 2 / COLS; }
      // (and how far one sees straight on: a hut in the bend of a street stood in the middle of all Lagos)
      let deep = 0;
      for (let k = COLS / 2 - 4; k < COLS / 2 + 4; k++) deep += wall.to[k] / 8;
      const got = { shade: shade / n, built, shops, bare: bare / n, street, blank, most, square, deep };
      sights.set(name(v), got);
      return got;
    },
  };
}
