// WHAT A VISITOR SEES FIRST: whether a place to stand gives a picture, once everything round it is known. One wall over a fifth of what one sees, a shed's
// long side or a church's, a garden wall before one's nose: each has cost a town its first impression though the street ran on past it for miles.
import type { ViewDoc } from '../load';
import type { Plot } from './plot';
import { Files as Filed } from './roads-net';

/** x, z of one end and the other, how high over the ground, whose it is, and how much of the picture it may fill before it is too much */
type Face = [number, number, number, number, number, string, number];
const HOLY = /church|cathedral|chapel|mosque|temple|religious/, DULL = /religious|church|cathedral|chapel|mosque|temple|industrial|warehouse|shed|garage|hangar|parking|storage|utility|barn|service|factory|manufacture|supermarket|roof|carport|stadium/;
const HALF = Math.tan((27.5 * Math.PI) / 180), WIDE = HALF * (16 / 9), COLS = 64;

/** How badly the walls near by spoil a view: 0 where they don't, 1 where one of them is most of it. `screens`: the walls and hedges of gardens, each a line and its height. */
export function framing(plot: Plot, screens: [number[][], number][]): (v: Pick<ViewDoc, 'x' | 'z' | 'yaw' | 'pitch'>) => number {
  const faces = new Filed<Face>(16), doors = new Filed<[number, number]>(16), put = (f: Face): void => faces.put(f, Math.min(f[0], f[2]), Math.min(f[1], f[3]), Math.max(f[0], f[2]), Math.max(f[1], f[3]));
  for (const q of plot.map.place ?? []) if (q.p[0]) doors.put([q.p[0][0], q.p[0][1]], q.p[0][0], q.p[0][1]);
  for (const b of plot.map.building ?? []) {
    const r = b.p[0];
    if (b.kind !== 3 || !r || Math.hypot(r[0], r[1]) > 480) continue;
    let a = 0;
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1];
    const what = `${String(b.props.class ?? '')} ${String(b.props.subtype ?? '')}`, area = Math.abs(a) / 2, h = Number(b.props.height ?? 0) || Number(b.props.num_floors ?? 0) * 3.2 || (HOLY.test(what) ? Math.min(18, 5 + 0.4 * Math.sqrt(area)) : 7), dull = DULL.test(what) || (area > 900 && h < 9);
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const L = Math.hypot(r[i] - r[j], r[i + 1] - r[j + 1]) || 1;
      // (a wall with shops in it is what one came for)
      let shops = 0;
      for (const [x, z] of doors.near((r[i] + r[j]) / 2, (r[i + 1] + r[j + 1]) / 2, L / 2 + 6)) { const t = ((x - r[j]) * (r[i] - r[j]) + (z - r[j + 1]) * (r[i + 1] - r[j + 1])) / L; if (t > -2 && t < L + 2 && Math.abs((x - r[j]) * (r[i + 1] - r[j + 1]) - (z - r[j + 1]) * (r[i] - r[j])) / L < 7) shops++; }
      put([r[j], r[j + 1], r[i], r[i + 1], h, b.id, shops && !dull ? 0.4 : dull ? 0.12 : 0.24]);
    }
  }
  for (const [n, [p, h]] of screens.entries()) for (let i = 1; i < p.length; i++) put([p[i - 1][0], p[i - 1][1], p[i][0], p[i][1], h, `wall ${n}`, 0.07]);

  return (v) => {
    const a = (v.yaw * Math.PI) / 180, ux = Math.sin(a), uz = -Math.cos(a), tilt = (v.pitch * Math.PI) / 180, sum = new Map<string, [number, number]>(), eye = plot.ground(v.x, v.z) + 1.62;
    const near = [...faces.near(v.x + ux * 38, v.z + uz * 38, 46)];
    for (let k = 0; k < COLS; k++) {
      const t = (((k + 0.5) / COLS) * 2 - 1) * WIDE, dx = ux - uz * t, dz = uz + ux * t; // (one step along this is one metre deep into the picture)
      const met: [number, Face][] = [];
      for (const f of near) {
        const ex = f[2] - f[0], ez = f[3] - f[1], det = dx * ez - dz * ex;
        if (Math.abs(det) < 1e-9) continue;
        const u = ((f[0] - v.x) * ez - (f[1] - v.z) * ex) / det, w = ((f[0] - v.x) * dz - (f[1] - v.z) * dx) / det;
        if (u > 0.25 && u < 85 && w >= 0 && w <= 1) met.push([u, f]);
      }
      // from near to far: each covers what is still open above the one before it
      let low = -HALF;
      for (const [u, f] of met.sort((p, q) => p[0] - q[0]).slice(0, 5)) {
        const g = plot.ground(v.x + dx * u, v.z + dz * u) - eye, at = (y: number): number => Math.max(-HALF, Math.min(HALF, Math.tan(Math.atan(y / u) - tilt))), foot = Math.max(low, at(g)), top = at(g + f[4]);
        if (top <= foot) continue;
        const s = sum.get(f[5]) ?? [0, f[6]];
        s[1] = Math.max(s[1], f[6]);
        s[0] += (top - foot) / (2 * HALF * COLS);
        sum.set(f[5], s); low = top;
      }
    }
    let bad = 0, sheds = 0;
    for (const [share, may] of sum.values()) { bad += Math.max(0, share - may); if (may > 0.07 && may < 0.13) sheds += Math.min(share, may); }
    return bad + Math.max(0, sheds - 0.14); // (nor one shed beside another)
  };
}
