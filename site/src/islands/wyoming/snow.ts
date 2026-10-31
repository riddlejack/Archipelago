// Wyoming island: where August's snow lies on the range, from the ground's own shape. Made once at load from
// range-h (10 m); ground.ts draws it, breaking its edge at 2 to 20 m.
//
// Late snow is what the winter's avalanches and drifts left where the sun cannot finish it: in couloirs and
// gullies (the ground lies under its nearest surroundings), on ledges and in pockets under walls (it lies under
// its wider surroundings), high, on ground that is not too steep to hold it, and more where the midday sun
// strikes at a low angle. Each is measured here and multiplied; ridge crests and walls come out at nothing.
// The mapped glaciers (range-snow at 141 and up) are kept as mapped, their 10 m outline eased.
//
// The amounts (SNOW) are set against his photographs: Mount Moran's east face in the riders frame and the
// Grand in the gate frame (checks: the share of snow pixels on each face).
import { boxMean, type HeightSheet } from './sheets';

export const SNOW = {
  /** up, metres (the frame's zero is the gate, 2,066 m): none below the first, all the ground allows above the second. */
  from: 820,
  full: 1650,
  /** Metres under the mean of a 70 m window that make a couloir; of a 30 m window, a notch; of a 170 m window, a pocket under a wall. */
  gully: 5,
  notch: 2,
  pocket: 20,
  /** tan of the slope: holds below the first, sheds above the second (42 and 61 degrees: a couloir's bed reads steeper than it is at 10 m). */
  holds: 0.9,
  sheds: 1.8,
  /** The cosine of the midday sun on the ground: full shade's worth below the first, none above the second. */
  shade: 0.42,
  sunny: 0.9,
  /** What a hollow in full midday sun keeps of a shaded one's. */
  inSun: 0.16,
  /** Beside mapped ice (within about 40 m) the ground holds this much more: a glacier's couloir is fuller than its mapped outline. */
  byIce: 1.2,
  /** The whole, before the threshold at 1. */
  gain: 1.95,
} as const;

/** Toward the sun at local noon in the second week of August at 43.8 N: due south, 62 degrees up (east, north, up). */
const NOON = [0, -0.469, 0.883];

const smooth01 = (t: number): number => {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
};

export interface Hollows {
  /** Metres under the mean of the 30 m and the 70 m window about each texel (negative: above it). */
  c1: Float32Array;
  c3: Float32Array;
}

export function hollows(s: HeightSheet): Hollows {
  const { w, h, data } = s;
  const c1 = boxMean(data, w, h, 1);
  const c3 = boxMean(data, w, h, 3);
  for (let k = 0; k < data.length; k++) {
    c1[k] -= data[k];
    c3[k] -= data[k];
  }
  return { c1, c3 };
}

/** A 1-2-1 blur both ways, in place: a 10 m mask's contour drawn without its stairs. */
function ease(a: Float32Array, w: number, h: number): void {
  const row = new Float32Array(Math.max(w, h));
  for (let j = 0; j < h; j++) {
    const o = j * w;
    for (let i = 0; i < w; i++) row[i] = a[o + i];
    for (let i = 1; i < w - 1; i++) a[o + i] = (row[i - 1] + row[i] * 2 + row[i + 1]) * 0.25;
  }
  const up = new Float32Array(w);
  const here = new Float32Array(w);
  up.set(a.subarray(0, w));
  for (let j = 1; j < h - 1; j++) {
    const o = j * w;
    here.set(a.subarray(o, o + w));
    for (let i = 0; i < w; i++) a[o + i] = (up[i] + here[i] * 2 + a[o + w + i]) * 0.25;
    up.set(here);
  }
}

/**
 * `ice`: the mapped glaciers, 0..255. `late`: how well each texel holds late snow, 0..255, where 128 is the
 * line it lies above (the shader's threshold, which the breakup moves a little either way).
 */
export function lateSnow(s: HeightSheet, slope: Float32Array, mapped: Uint8Array, hol: Hollows): { ice: Uint8Array; late: Uint8Array } {
  const { w, h, data } = s;
  const n = w * h;
  const wide = boxMean(data, w, h, 8);
  const score = new Float32Array(n);
  const iceF = new Float32Array(n);
  const P = SNOW;
  for (let k = 0; k < n; k++) {
    if (mapped[k] >= 141) iceF[k] = 1;
    const up = data[k];
    if (up <= P.from) continue;
    const dE = slope[k * 2];
    const dN = slope[k * 2 + 1];
    const tan2 = dE * dE + dN * dN;
    const hold = 1 - smooth01((Math.sqrt(tan2) - P.holds) / (P.sheds - P.holds));
    if (hold <= 0) continue;
    const gully = Math.min(1.5, Math.max(0, hol.c3[k] - 1) / P.gully);
    const pocket = Math.min(1, Math.max(0, wide[k] - up) / P.pocket);
    const notch = Math.min(1, Math.max(0, hol.c1[k]) / P.notch);
    const hollow = Math.max(gully, pocket * 0.6) + notch * 0.3;
    if (hollow <= 0) continue;
    const cosSun = (dN * -NOON[1] + NOON[2]) / Math.sqrt(1 + tan2);
    const shade = 1 - smooth01((cosSun - P.shade) / (P.sunny - P.shade));
    const high = smooth01((up - P.from) / (P.full - P.from));
    score[k] = hollow * hold * (P.inSun + (1 - P.inSun) * shade) * high * P.gain;
  }
  ease(iceF, w, h);
  const byIce = boxMean(iceF, w, h, 3);
  for (let k = 0; k < n; k++) if (score[k] > 0 && byIce[k] > 0) score[k] *= 1 + P.byIce * Math.min(1, byIce[k] * 3);
  ease(score, w, h);
  const late = new Uint8Array(n);
  const ice = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    late[k] = Math.round(255 * Math.min(1, score[k] * 0.5));
    ice[k] = Math.round(255 * iceF[k]);
  }
  return { ice, late };
}
