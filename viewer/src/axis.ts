// Paving beside the axis of a sight, as along the pool before the Taj Mahal, where the map draws no way though everybody walks there.

export interface Around {
  /** neither house nor water */
  dry: (x: number, z: number) => boolean;
  paved: (x: number, z: number) => boolean;
  /** the nearest spot on a way there is already, no more than r metres off */
  way: (x: number, z: number, r: number) => [x: number, z: number] | null;
}

const STEP = 2, SHORTEST = 24, MOST = 8;

/** One way down the middle of each strip of paving along the line `at` (x, z, x, z), up to r metres to its sides. */
export function strips(at: number[], r: number, { dry, paved, way }: Around): number[][] {
  const [ax, az, bx, bz] = at, len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len, n = Math.floor(len / STEP), out: number[][] = [];
  const spot = (i: number, o: number): [number, number] => [ax + ux * i * STEP - uz * o, az + uz * i * STEP + ux * o];
  // how far one can go at each distance from the middle
  const runs: { o: number; i0: number; i1: number }[] = [];
  for (let o = -Math.floor(r); o <= r; o++) for (let i = 0, i0 = -1; i <= n; i++) {
    const [x, z] = spot(i, o), ok = i < n && paved(x, z) && dry(x, z) && !way(x, z, 2.4);
    if (ok && i0 < 0) i0 = i;
    if (!ok && i0 >= 0) { if ((i - i0) * STEP >= SHORTEST) runs.push({ o, i0, i1: i - 1 }); i0 = -1; }
  }
  const left = new Set(runs);
  while (left.size && out.length < MOST) {
    const top = [...left].reduce((p, q) => (q.i1 - q.i0 > p.i1 - p.i0 ? q : p)), like = [top];
    for (const s of [1, -1]) for (let o = top.o + s; ; o += s) {
      const q = runs.find((v) => v.o === o && Math.min(v.i1, top.i1) - Math.max(v.i0, top.i0) > (top.i1 - top.i0) * 0.8);
      if (!q) break;
      like.push(q);
    }
    like.sort((p, q) => p.o - q.o);
    const m = like[like.length >> 1], line = [...spot(m.i0, m.o), ...spot(m.i1, m.o)];
    for (const q of left) if (Math.abs(q.o - m.o) < 4 && q.i0 <= m.i1 && q.i1 >= m.i0) left.delete(q);
    for (const q of like) left.delete(q);
    // it begins and ends at the nearest way there is
    for (const e of [0, 1]) {
      const x = line[e ? line.length - 2 : 0], z = line[e ? line.length - 1 : 1], w = way(x, z, 16);
      if (w && [0.25, 0.5, 0.75].every((t) => dry(x + (w[0] - x) * t, z + (w[1] - z) * t))) { if (e) line.push(...w); else line.unshift(...w); }
    }
    out.push(line);
  }
  return out;
}
