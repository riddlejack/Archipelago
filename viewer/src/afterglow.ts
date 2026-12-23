// Whether the last light gets in.
//
// Cloud burns red at dusk only when its sun can reach it, and that sun is low: on its way the light has skimmed the ground some two
// hundred kilometres off and come up again under the cloud. Whatever cloud hangs along those hundreds of kilometres takes its share,
// and under a closed deck nothing is left. So the way is followed back through the layers, with the weather record's word for how much
// of each there was; where nobody recorded it, the cloud overhead is taken to go on a while and thin out.
import type { TowardSun } from './load';

/** Metres: where each layer of cloud lies, and what a kilometre of it takes when it covers the whole sky. Ice takes less than water. */
const LAYERS: [number, number, number][] = [[500, 2500, 0.020], [2500, 6500, 0.020], [6500, 11500, 0.014]];
const EARTH = 6371e3, STEP = 10;

/** The cover of the low, middle and high cloud so many kilometres toward the sun. */
export type Way = (km: number) => [number, number, number];

export function recorded(t: TowardSun): Way {
  return (km) => {
    let i = 1;
    while (i < t.km.length - 1 && t.km[i] < km) i++;
    const f = Math.min(1, Math.max(0, (km - t.km[i - 1]) / (t.km[i] - t.km[i - 1])));
    return [t.low, t.mid, t.high].map((v) => v[i - 1] + (v[i] - v[i - 1]) * f) as [number, number, number];
  };
}

export function supposed(low: number, mid: number, high: number): Way {
  return (km) => { const k = Math.exp(-km / 250); return [low * k, mid * k, high * k]; };
}

/** The share of the sun's light, 0..1, that reaches cloud `h` metres up when the sun stands at the slope `up` (below 0 after sunset). */
export function reaches(h: number, up: number, way: Way): number {
  let lost = 0;
  // cloud too low for a straight ray to clear the ground has its light at second hand, from what does clear it
  if (up < 0) h = Math.max(h, (EARTH * up * up) / 2 + 500);
  for (let km = STEP / 2; km < 800; km += STEP) {
    const x = km * 1000, z = h + x * up + (x * x) / (2 * EARTH);
    if (z > LAYERS[2][1]) break;
    const c = way(km);
    // broken cloud leaves gaps to slip through, so it takes less than its share
    LAYERS.forEach(([a, b, k], i) => { if (z >= a && z < b) lost += k * STEP * Math.max(0, c[i]) ** 1.5; });
  }
  return Math.exp(-lost);
}
