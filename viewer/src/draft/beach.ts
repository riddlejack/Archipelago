// A BEACH LIES NEARLY FLAT. A survey of thirty metres a step sees a strip of sand under a cliff town as the foot of the cliff, and lays it as a ramp: at Positano it
// climbed eleven metres to the houses. Where the map draws a beach by the sea, no sand lies higher than waves have ever laid it.
import type { Plot } from './plot';
import { distance } from './raster';
import { fill } from './roads-field';

/** how much a beach climbs for each metre from the water, how high its foot is over the sea, and over how many metres the ground behind it comes down to it */
const CLIMB = 0.07, FOOT = 0.25, BEHIND = 5;

export function beaches(plot: Plot): number {
  const S = plot.shore, land = plot.lands[0], { h, n, half, cell } = land;
  const sands = (plot.map.land ?? []).filter((s) => s.kind === 3 && s.props.class === 'beach');
  if (!S || !sands.length || S.wet.length !== n * n) return 0;
  const sand = new Uint8Array(n * n);
  for (const s of sands) fill(s.p, half, n, (j, a, b) => { if (j >= 0 && j < n) sand.fill(1, j * n + Math.max(0, a), j * n + Math.min(n - 1, b) + 1); });
  if (!sand.some((v) => v)) return 0;
  const sea = (o: number): boolean => S.wet[o] === 1 && Math.abs(S.level[o] - plot.sea) < 1.2;
  const off = distance(sea, n, cell, 160), near = distance((o) => sand[o] === 1, n, cell, BEHIND + 1);
  let cut = 0;
  for (let o = 0; o < n * n; o++) {
    if (S.wet[o] || near[o] >= BEHIND || off[o] >= 159) continue;
    const most = plot.sea + FOOT + CLIMB * off[o];
    if (h[o] <= most) continue;
    // (a few steps behind the sand the ground is back where it was: a sea wall's height, or the foot of the rock)
    const t = near[o] / BEHIND;
    h[o] -= (h[o] - most) * (1 - t * t * (3 - 2 * t));
    cut++;
  }
  return cut;
}
