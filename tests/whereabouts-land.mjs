// Hills made up for whereabouts.mjs and whereabouts-card.mjs: the same everywhere, and a photo's outline drawn from any spot in them.
const wave = (seed) => { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };
/** A country of peaks around a spot, in two squares as whereabouts/terrain.ts lays them. `flat`: nothing over twenty metres. */
export function country(F, lat, lon, radius, seed, flat = false) {
  const next = wave(seed), M = 40075016.686 * Math.cos((lat * Math.PI) / 180), X = F.mercX(lon), Y = F.mercY(lat), wide = radius + 40000;
  const peaks = Array.from({ length: 420 }, () => { const r = 900 + next() * 3800; return [(next() * 2 - 1) * wide, (next() * 2 - 1) * wide, r, (flat ? 0.004 : 0.24) * r * (0.5 + next()), next() * 3]; });
  const square = (z, half) => {
    const round = 512 * 2 ** z, per = M / round, n = Math.ceil((2 * half) / per), x0 = Math.floor(X * round - n / 2), y0 = Math.floor(Y * round - n / 2), up = new Float32Array(n * n).fill(400);
    for (const [px, py, r, h, k] of peaks) {
      const cx = X * round + px / per - x0, cy = Y * round + py / per - y0, R = (3 * r) / per;
      for (let j = Math.max(0, Math.floor(cy - R)); j < Math.min(n, cy + R); j++) for (let i = Math.max(0, Math.floor(cx - R)); i < Math.min(n, cx + R); i++) {
        const a = ((i - cx) * per) / r, b = ((j - cy) * per) / r, d = Math.hypot(a, b);
        if (d < 3) up[j * n + i] += h * Math.exp(-d * 1.4) * (1 + 0.18 * Math.sin(5 * Math.atan2(a, b) + k)) * (1 - d / 3);
      }
    }
    return { round, x0, y0, w: n, h: n, up, margin: half - radius };
  };
  return { lat, lon, reliefs: [square(9, radius + 10000), square(7, radius + 38000)] };
}
/** What a photo from there has for an outline: a little unsteady, held a little crooked, with trees before a tenth of it. */
export function photo(F, g, lat, lon, bearing, focal, seed) {
  const n = 256, px = 1 / 512, next = wave(seed), x = Float32Array.from({ length: n }, (_, i) => ((i + 0.5) / n) * 2 - 1), eye = F.upAt(g.reliefs[0], F.mercX(lon), F.mercY(lat)) + 2;
  const { y } = F.drawn(g, { lat, lon, eye, bearing, focal, level: 0.06, roll: 0.015 }, x);
  for (let i = 0; i < n; i++) y[i] += (next() - 0.5) * 2 * px + (i > 40 && i < 66 ? (6 + 14 * next()) * px : 0);
  return { x, y, w: new Float32Array(n).fill(1), px };
}
