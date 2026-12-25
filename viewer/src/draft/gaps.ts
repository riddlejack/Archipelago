// Gaps in a downtown: where a whole house or more is missing between the others and the map says nothing, there is a parking lot, or a lawn if it is green from above.
import { distance } from './raster';
import type { Plot, Shape } from './plot';

const CELL = 1, LEAST = 260, MOST = 4000; // metres a cell; square metres a gap is worth a sheet of tar, and what is no gap but a district the map has not got to
type Box = { ring: number[]; area: number; x: number; z: number };

/** The upright box round a gap's cells, turned to fit it best. */
function box(cells: number[], n: number, half: number, more: number): Box {
  let best: Box | null = null;
  for (let t = 0; t < 90; t += 3) {
    const u = Math.cos((t * Math.PI) / 180), v = Math.sin((t * Math.PI) / 180);
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const o of cells) { const x = ((o % n) + 0.5) * CELL - half, z = (Math.floor(o / n) + 0.5) * CELL - half, a = x * u + z * v, b = z * u - x * v; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    a0 -= more; b0 -= more; a1 += more; b1 += more;
    const area = (a1 - a0) * (b1 - b0), at = (a: number, b: number): number[] => [a * u - b * v, a * v + b * u];
    if (!best || area < best.area) best = { ring: [...at(a0, b0), ...at(a1, b0), ...at(a1, b1), ...at(a0, b1)], area, x: at((a0 + a1) / 2, 0)[0] + at(0, (b0 + b1) / 2)[0], z: at((a0 + a1) / 2, 0)[1] + at(0, (b0 + b1) / 2)[1] };
  }
  return best!;
}

/** `open`: may a car stand on this spot; `green`: how green it is from above, 0 to 1. The gaps that are parking lots, each as the map would have drawn it. */
export function gaps(plot: Plot, half: number, open: (x: number, z: number) => boolean, green: (x: number, z: number) => number): Shape[] {
  const n = Math.round((2 * half) / CELL), out: Shape[] = [], trade = (plot.map.place ?? []).flatMap((p) => (p.p[0] ? [p.p[0]] : [])), REACH = 8;
  const deep = distance((o) => !open(((o % n) + 0.5) * CELL - half, (Math.floor(o / n) + 0.5) * CELL - half), n, CELL, REACH), seen = new Uint8Array(n * n);
  for (let s = 0; s < n * n; s++) {
    if (seen[s] || deep[s] < 5.5) continue;
    const cells = [s];
    seen[s] = 1;
    for (let q = 0; q < cells.length; q++) { const o = cells[q], i = o % n; for (const e of [i ? o - 1 : -1, i < n - 1 ? o + 1 : -1, o - n, o + n]) if (e >= 0 && e < n * n && !seen[e] && deep[e] >= 5.5) { seen[e] = 1; cells.push(e); } }
    if (cells.length > MOST) continue;
    const b = box(cells, n, half, 5.5);
    if (b.area < LEAST || b.area > MOST) continue;
    let shops = 0, leaves = 0;
    for (const p of trade) if (Math.hypot(p[0] - b.x, p[1] - b.z) < 48 + Math.sqrt(b.area) / 2) shops++;
    if (shops < 8) continue;
    for (const o of cells) leaves += green(((o % n) + 0.5) * CELL - half, (Math.floor(o / n) + 0.5) * CELL - half) / cells.length;
    out.push({ layer: 'land_use', kind: 3, id: `gap${s}`, props: { class: leaves > 0.42 ? 'grass' : 'parking' }, p: [Float64Array.from(b.ring)] });
  }
  return out;
}
