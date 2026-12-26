// Peaks stand as high as the map says. A survey made from orbit takes the mean of 30 m and more, and smooths a sharp summit away: Huayna Picchu, which is what Machu Picchu's picture is of,
// was 215 m too low and no higher than the ruins before it. The map tells the height of most summits that people climb.
import type { Land, Shape } from './plot';

const LEAST = 15, MOST = 400;

/** Raises what lies round each told summit: the higher parts of its slopes by the most, its foot and the saddles by nothing. Gives how many it raised. `up`: metres of the spot above the sea. */
export function summits(lands: Land[], from: Shape[], up: number): number {
  const tops = new Map<string, { x: number; z: number; y: number }>();
  for (const s of from) {
    const y = Number(s.props.elevation);
    if (s.kind === 1 && y > 0 && /^(peak|volcano|hill)$/.test(String(s.props.class))) tops.set(`${Math.round(s.p[0][0] / 40)},${Math.round(s.p[0][1] / 40)}`, { x: s.p[0][0], z: s.p[0][1], y: y - up });
  }
  const low = [...tops.values()].flatMap((t) => {
    const l = lands.find((q) => Math.max(Math.abs(t.x), Math.abs(t.z)) < q.half - 2 * q.cell), y = l ? l.h[Math.floor((t.z + l.half) / l.cell) * l.n + Math.floor((t.x + l.half) / l.cell)] : t.y, lack = t.y - y;
    return lack > LEAST && lack < MOST /* (else somebody told it in feet) */ ? [{ ...t, own: y, lack, wide: Math.min(800, Math.max(160, 2.4 * lack)) }] : [];
  });
  if (low.length) lands.slice(0, 3).forEach(({ h, n, cell, half }, k) => {
    const was = h.slice(), inner = k ? lands[k - 1].half - cell : 0, a = (v: number): number => Math.min(n - 1, Math.max(0, Math.floor((v + half) / cell)));
    for (const { x, z, y, own, lack, wide } of low) {
      const foot = own - 0.7 * wide, far = Math.max(Math.abs(x), Math.abs(z));
      if (far + wide < inner || far - wide > half) continue; // (nobody sees this square there)
      for (let j = a(z - wide); j <= a(z + wide); j++) for (let i = a(x - wide), o = j * n + i; i <= a(x + wide); i++, o++) {
        const r = Math.hypot((i + 0.5) * cell - half - x, (j + 0.5) * cell - half - z), v = was[o];
        if (r >= wide || v <= foot) continue;
        h[o] = Math.max(h[o], Math.min(v + lack * (1 - (r / wide) ** 2) ** 2 * Math.min(1, (v - foot) / (own - foot)) ** 1.4, y - 0.55 * r));
      }
    }
  });
  return low.length;
}
