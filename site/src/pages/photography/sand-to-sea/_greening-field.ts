// The greening passage's ground under the rail, as one colour per height: what the room's ground (_ground.ts) holds
// through the greening slot. The drawn passage (lab/_sand-to-sea-greening*.ts, mounted by _greening.ts) covers it down
// to its beach, and the sea's canvas (_sea.ts, which begins on that beach: _sea-field.ts) covers it from there; at the top the passage's first sand is this field's first colour (the Atlas section's sand).
// In between the field follows what the passage paints behind the rail's words (sand in the cloud's shade, then wet
// sand from one drawn edge, the darker grass, the shore, deep water), so the inks computed from it (_ground.ts) are
// the inks for the painted ground; it is also what shows if WebGL is missing. No DOM here.
import { FRONT } from '../../lab/_sand-to-sea-greening-glsl';

export type Lab = [number, number, number];

/** the passage's length in screens, its shore, and the wet ground's edge under the rail (the passage's own values) */
export const SCREENS = 4.5;
export const WET_U = FRONT.u;
export const WET_REACH = FRONT.a1 + FRONT.a2;

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** sRGB hex to OKLab */
export function hexLab(hex: string): Lab {
  const n = parseInt(hex.slice(1), 16);
  const r = lin(((n >> 16) & 255) / 255), g = lin(((n >> 8) & 255) / 255), b = lin((n & 255) / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

// The ground under the rail, measured on the drawn passage and, below its beach, on the sea's canvas (the mean of the
// painted pixels behind the rail's blocks, x 20 to 300, at 2000 x 1200, per twentieth of a screen; October 5, 2026,
// after the cloud shadows were made shallower and the shore became the sea's): the sand in the cloud's shade, then
// from the wet edge down the wet sand, the first grass, sand again, the darker grass, the beach's sand, the shallows
// (held down behind the rail's words by the sea's shader) and the deep water.
const SAND = hexLab('#b78a55');
const BELOW: [number, Lab][] = ([
  [0.9, '#6c4e2f'], [2.15, '#6c4f2f'], [2.35, '#575628'], [2.5, '#5b582a'], [2.67, '#674f31'], [2.8, '#62552e'], [3.0, '#556523'],
  [3.3, '#516521'], [3.45, '#47591e'], [3.52, '#52482a'], [3.57, '#5e452c'], [3.67, '#73512d'], [3.75, '#625845'], [3.8, '#336b77'],
  [3.85, '#11597f'], [3.9, '#074275'], [3.97, '#063971'],
] as [number, string][]).map(([u, h]) => [u, hexLab(h)]);
const mix = (a: Lab, b: Lab, t: number): Lab => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The ground under the rail at u screens down the passage, between the Atlas's sand (from) and Mallorca's sea (to). */
export function greeningLab(u: number, from: Lab, to: Lab): Lab {
  if (u < WET_U) return mix(from, SAND, ss(0.1, 0.58, u));
  let k = 0;
  while (k < BELOW.length - 2 && u > BELOW[k + 1][0]) k++;
  const [u0, c0] = BELOW[k], [u1, c1] = BELOW[k + 1];
  const c = mix(c0, c1, Math.min(1, Math.max(0, (u - u0) / (u1 - u0))));
  // (the open sea below the shallows is the sea's own ground: the same water goes on under the passage's foot)
  return mix(c, to, ss(4.0, SCREENS - 0.04, u));
}
/** the wet ground's edge under the rail: screens down the passage, at x px from the window's left */
export const wetEdgeU = (x: number) => FRONT.u + FRONT.a1 * Math.sin(x / FRONT.k1 + FRONT.p1) + FRONT.a2 * Math.sin(x / FRONT.k2 + FRONT.p2);
