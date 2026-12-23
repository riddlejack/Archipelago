// The broadest lake of a world, and where it lies: by its own sheet of water, for what is lower than a lake is not therefore in it.
import type { WorldDoc } from './load';

/** The lake they sail on where there is no sea, as its place among the bodies of water; -1 for none. */
export function broadest(doc: WorldDoc): number {
  if ((doc.water?.sea?.level ?? doc.ocean?.level ?? null) !== null) return -1;
  const all = doc.water?.bodies ?? [];
  return all.reduce((most, b, i) => (b.level !== null && b.ice === undefined && b.area > 4e6 && (most < 0 || b.area > all[most].area) ? i : most), -1);
}

/** Which cells of a chart a sheet of water lies in, by its triangles, x and z of each corner: a valley below a dam is lower than the lake behind it, and dry. */
export function covered(corners: Float32Array, n: number, cell: number, reach: number): Uint8Array {
  const out = new Uint8Array(n * n), to = (v: number): number => (v + reach) / cell - 0.5;
  for (let t = 0; t + 5 < corners.length; t += 6) {
    const [ax, az, bx, bz, cx, cz] = [0, 1, 2, 3, 4, 5].map((k) => to(corners[t + k])), area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (!area) continue;
    for (let j = Math.max(0, Math.ceil(Math.min(az, bz, cz))); j <= Math.min(n - 1, Math.floor(Math.max(az, bz, cz))); j++) for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); i <= Math.min(n - 1, Math.floor(Math.max(ax, bx, cx))); i++) {
      const u = ((bx - i) * (cz - j) - (cx - i) * (bz - j)) / area, v = ((cx - i) * (az - j) - (ax - i) * (cz - j)) / area;
      if (u >= 0 && v >= 0 && u + v <= 1) out[j * n + i] = 1;
    }
  }
  return out;
}
