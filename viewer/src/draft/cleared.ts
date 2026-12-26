// HOUSES OFF THE STREET. Outlines of houses that a machine read off a picture from space run on over a lane between two roofs, and the street of the map then goes in at
// one wall and out at the other. The street is there, somebody drove it: the house ends at it, and stands on the side where more of it was.
import { type Shape, type Plot, roadClass, told } from './plot';
import { CARRIAGE } from './roads-net';
import { clipped } from './roads-field';
import { inside } from './houses-raise';

/** Metres from the middle of a street to a wall, how much of a street must lie in a house or under its eaves, nearer than what, and what no longer is one. */
const CLEAR = 2.9, WIDE = 4.2, LEAST = 1.5, EAVES = 0.9, NARROW = 1.6, SCRAP = 14, REACH = 520;

const area = (p: number[][]): number => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return Math.abs(a) / 2; };

/** A house that a street may well go through: a gate, a station, a mall, a roof on posts, and whatever somebody took the trouble to name or to draw in parts. */
const passed = (b: Shape): boolean => !!b.props['@name'] || b.props.has_parts === true || /roof|station|gate|bridge|carport|parking|toll|canopy|mall|retail/.test(`${b.props.class ?? ''}`) || Number(b.props.height ?? 0) > 30;

/** Whether a spot lies nearer than that to an outline. */
const beside = (p: number[], x: number, z: number): boolean => {
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const dx = p[i] - p[j], dz = p[i + 1] - p[j + 1], f = Math.max(0, Math.min(1, ((x - p[j]) * dx + (z - p[j + 1]) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(p[j] + dx * f - x, p[j + 1] + dz * f - z) < EAVES) return true;
  }
  return false;
};

/** Cuts them back, and gives how many. */
export function cleared(plot: Plot): number {
  const houses = (plot.map.building ?? []).filter((b) => b.kind === 3 && b.p[0]?.length >= 6 && !passed(b)), cells = new Map<string, number[][]>(), key = (x: number, z: number): string => `${Math.floor(x / 16)},${Math.floor(z / 16)}`;
  let row = 0;
  for (const s of plot.map.segment ?? []) {
    if (s.kind !== 2 || s.props.subtype !== 'road' || !CARRIAGE.has(roadClass(s)) || /service|motorway/.test(roadClass(s))) continue;
    // (through a tunnel, over a bridge or under an arch it goes where it likes)
    if (/is_bridge|is_tunnel|is_covered|is_indoor/.test(JSON.stringify(told(s.props, 'road_flags') ?? '')) || /"value":-?[1-9]/.test(JSON.stringify(told(s.props, 'level_rules') ?? ''))) continue;
    const half = /trunk|primary|secondary|tertiary/.test(roadClass(s)) ? WIDE : CLEAR;
    for (const p of s.p) {
      let at = 0;
      row++;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], n = Math.max(1, Math.ceil(Math.hypot(dx, dz)));
        for (let k = i ? 1 : 0; k <= n; k++, at++) {
          const x = p[i] + (dx * k) / n, z = p[i + 1] + (dz * k) / n;
          if (Math.abs(x) > REACH || Math.abs(z) > REACH) continue;
          const q = cells.get(key(x, z)); if (q) q.push([x, z, row, at, half]); else cells.set(key(x, z), [[x, z, row, at, half]]);
        }
      }
    }
  }
  if (!cells.size) return 0;
  const gone = new Set<Shape>();
  let cut = 0;
  for (const b of houses) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < b.p[0].length; i += 2) { x0 = Math.min(x0, b.p[0][i]); x1 = Math.max(x1, b.p[0][i]); z0 = Math.min(z0, b.p[0][i + 1]); z1 = Math.max(z1, b.p[0][i + 1]); }
    x0 -= EAVES; x1 += EAVES; z0 -= EAVES; z1 += EAVES;
    if (x1 < -REACH || x0 > REACH || z1 < -REACH || z0 > REACH) continue;
    const spots: number[][] = [];
    for (let u = Math.floor(x0 / 16); u <= Math.floor(x1 / 16); u++) for (let v = Math.floor(z0 / 16); v <= Math.floor(z1 / 16); v++) for (const q of cells.get(`${u},${v}`) ?? []) if (q[0] > x0 && q[0] < x1 && q[1] > z0 && q[1] < z1) spots.push(q);
    if (spots.length < 3) continue;
    let p: number[][] = [];
    for (let i = 0; i < b.p[0].length; i += 2) p.push([b.p[0][i], b.p[0][i + 1]]);
    const whole = area(p);
    let done = false;
    spots.sort((a, c) => a[2] - c[2] || a[3] - c[3]);
    for (let i = 0, j = 0; i < spots.length && p.length > 2; i = j) {
      for (j = i + 1; j < spots.length && spots[j][2] === spots[i][2]; j++);
      const flat = p.flat(), run = spots.slice(i, j).filter((q) => inside(flat, q[0], q[1]) || beside(flat, q[0], q[1]));
      if (run.length < 3) continue;
      // (one that only hangs its eaves over a narrow lane stands back a step and no more: the lane stays narrow)
      const half = run.some((q) => inside(flat, q[0], q[1])) ? run[0][4] : NARROW, [ax, az] = run[0], [bx, bz] = run[run.length - 1], l = Math.hypot(bx - ax, bz - az);
      if (l < LEAST) continue;
      const nx = -(bz - az) / l, nz = (bx - ax) / l, off = run.map((q) => (q[0] - ax) * nx + (q[1] - az) * nz), most = Math.max(...off) + half, least = Math.min(...off) - half;
      const side = p.map((q) => (q[0] - ax) * nx + (q[1] - az) * nz), one = clipped(p, side.map((v) => v - most)), two = clipped(p, side.map((v) => least - v));
      p = area(one) > area(two) ? one : two;
      done = true;
    }
    if (!done) continue;
    cut++;
    if (p.length < 3 || area(p) < Math.max(SCRAP, whole * 0.12)) { gone.add(b); continue; }
    const shut = b.p[0][0] === b.p[0][b.p[0].length - 2] && b.p[0][1] === b.p[0][b.p[0].length - 1];
    b.p = [Float64Array.from((shut ? [...p.filter((q, i) => !i || q[0] !== p[i - 1][0] || q[1] !== p[i - 1][1]), p[0]] : p).flat())];
  }
  if (gone.size) plot.map.building = (plot.map.building ?? []).filter((b) => !gone.has(b));
  return cut;
}
