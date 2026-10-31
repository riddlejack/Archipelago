// Wyoming island: the hour's sky and its light, read from the one cloud field (clouds.ts).
//
//   dome(dir)   the deck seen from below by a camera that stands in the island's air: through a gap the high veil,
//               bright; a mass's thin edge bright too (the sun comes through it); its middle a grey belly. A ray
//               that leaves low meets the deck far off and aslant, where a thin edge is already opaque and the
//               whole fades into the horizon's haze. The shafts between the camera and the deck are added.
//   deck(P)     what the same field does to the ground at a real point P: the sun's share that reaches it (down
//               the beam through the deck, and through the veil), and the overcast's own light from above.
//   shafts      the lit air under the holes (shafts.ts), as radiance.
//
// The river bend's sky is not this deck: its cumulus of 8 August (cumulus.ts) makes its own Hour, and makeHour
// hands it over (far.ts and the cuts call makeHour alike, so the range's light reads the same clouds).
//
// The sky's colours are given as they should show (sRGB, read off his rays photograph) and turned into the
// renderer's scene-linear by the engine's own inverse of its tone curve.
import { Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { beforeToneMapping } from '../renderer';
import type { Air, AirUniforms } from './air';
import type { Clouds, DeckClouds } from './clouds';
import { makeShafts } from './shafts';

/* eslint-disable @typescript-eslint/no-explicit-any */
const { dot, exp, float, max, min, mix, smoothstep, uniform, vec3, vec4 } = TSL as any;
type N = any;

export interface HourParams {
  /** What the high veil leaves of the sun in a gap of the deck, and what a belly still lets through. */
  veilSun: number;
  under: number;
  /** The overcast's light from above on a level face, per unit of the sun's luminance. */
  overcast: [number, number, number];
  /** What is left of the engine's blue fill under this sky. */
  fill: number;
  /** As shown, sRGB 0..255: the veil through a gap (its dimmer and its brighter streaks), a mass's bright edge, its belly, the horizon. */
  veil: [[number, number, number], [number, number, number]];
  bright: [number, number, number];
  belly: [number, number, number];
  horizon: [number, number, number];
  /** How opaque the deck is, seen straight up through its full thickness (an optical depth). */
  opacity: number;
  /** The slant distance over which the deck fades into the horizon's haze, metres. */
  vis: number;
  /** The lit air of a shaft: its colour, and its radiance per metre of lit air per unit of the sun's luminance. */
  shaftTint: [number, number, number];
  shaft: number;
}

export const HOUR: HourParams = {
  veilSun: 0.8,
  under: 0.05,
  overcast: [0.38, 0.39, 0.41],
  fill: 0.6,
  veil: [
    [198, 208, 222],
    [238, 241, 245],
  ],
  bright: [233, 236, 241],
  belly: [100, 110, 127],
  horizon: [238, 241, 245],
  opacity: 3.2,
  vis: 150000,
  shaftTint: [0.92, 1.0, 1.1],
  shaft: 1e-4,
};

export interface Hour {
  params: HourParams;
  dome: (dir: N) => N;
  behind: (dir: N) => N;
  /** The same sky without the field: what still water mirrors. */
  soft: (dir: N) => N;
  deck: (P: N) => N;
  shafts: (view: N, reach: N) => N;
  /**
   * The deck as a LAYER over the core's dome (valley.ts): premultiplied rgb (the cloud, and with `lit` its shafts)
   * and its cover, in a real-space unit direction. Its gaps are the dome's own sky (no veil of its own); it thins
   * into the dome's horizon over the same slant distance the old sky faded it into its haze; none under the horizon.
   */
  layer: (dir: N, lit?: boolean) => N;
  /** The cumulus only: its own pass at this pixel (premultiplied rgb, cover), for the sky drawn behind the world;
   *  and the clear sky between the clouds in a real-space unit direction. */
  screen?: N;
  clear?: (dir: N) => N;
  fill: N;
  shaft: N;
  veilSun: N;
  overcast: N;
}

export function makeHour(sky: Clouds, U: AirUniforms, air: Air, p: HourParams = HOUR): Hour {
  if (sky.kind === 'cumulus') return sky.hour(U, air);
  const clouds: DeckClouds = sky;
  const lin = (c: [number, number, number]): N => uniform(new Vector3(...beforeToneMapping(c, 1)));
  const veilLo = lin(p.veil[0]);
  const veilHi = lin(p.veil[1]);
  const bright = lin(p.bright);
  const belly = lin(p.belly);
  const horizon = lin(p.horizon);
  const sunLum = dot(U.sunE, vec3(0.2126, 0.7152, 0.0722));
  const fill = uniform(p.fill);
  const shaft = uniform(p.shaft);
  const veilSun = uniform(p.veilSun);
  const overcast = uniform(new Vector3(...p.overcast));
  const C = U.camReal;
  const lit = makeShafts(clouds, C, air.H);
  // SHAFTS ONLY IN THE AIR ABOVE THE HORIZON (his rays frame: columns standing in front of the range, none crossing
  // the ground or the haze below the horizon; the probe drew them falling through the white floor under the slab)
  const above = (view: N): N => smoothstep(-0.002, 0.012, view.z);
  const shafts = (view: N, reach: N): N => vec3(...p.shaftTint).mul(sunLum).mul(shaft).mul(lit(view, reach)).mul(above(view));

  /** The dome without its shafts: what the far world's floor dissolves into (far.ts), and the dome below the horizon. */
  const behind = (dir: N): N => {
    const m = float(1).div(max(dir.z, 0.012));
    const far = m.mul(float(clouds.params.deck).sub(C.z));
    const f = clouds.at(C.xy.add(dir.xy.mul(far)));
    const cover = float(1).sub(exp(f.g.mul(min(m, 7)).mul(-p.opacity)));
    // deep inside a mass the belly is grey, and its own lumps show in it
    const cloud = mix(bright, belly, smoothstep(0.12, 0.6, f.a).mul(smoothstep(0.3, 0.9, f.g).mul(0.5).add(0.5)));
    const v = clouds.at(C.xy.add(dir.xy.mul(m.mul(float(clouds.params.veil).sub(C.z)))).mul(0.37)).b;
    const seen = mix(mix(veilLo, veilHi, smoothstep(0.3, 0.7, v)), cloud, cover);
    // (under the horizon a ray meets no deck: there the dome is the horizon's haze, evenly)
    return mix(horizon, mix(horizon, seen, exp(far.div(-p.vis))), smoothstep(0.004, 0.024, dir.z));
  };
  const dome = (dir: N): N => behind(dir).add(shafts(dir, min(float(1).div(max(dir.z, 0.012)).mul(float(clouds.params.deck).sub(C.z)), 60000)));
  const layer = (dir: N, lit = true): N => {
    const m = float(1).div(max(dir.z, 0.012));
    const far = m.mul(float(clouds.params.deck).sub(C.z));
    const f = clouds.at(C.xy.add(dir.xy.mul(far)));
    // (the deck goes into the horizon's haze over its lowest degree: under 0.012 the ray's reach is held, so every
    // elevation there reads the same cloud and a far cloud stood as a vertical tick along the horizon; round two's
    // far land hid them, round three has none)
    const cover = float(1).sub(exp(f.g.mul(min(m, 7)).mul(-p.opacity))).mul(exp(far.div(-p.vis))).mul(smoothstep(0.004, 0.024, dir.z));
    const cloud = mix(bright, belly, smoothstep(0.12, 0.6, f.a).mul(smoothstep(0.3, 0.9, f.g).mul(0.5).add(0.5)));
    const rgb = cloud.mul(cover);
    return vec4(lit ? rgb.add(shafts(dir, min(m.mul(float(clouds.params.deck).sub(C.z)), 60000))) : rgb, cover);
  };
  const soft = (dir: N): N => mix(horizon, mix(veilLo, veilHi, 0.5), smoothstep(0, 0.5, dir.z));
  const deck = (P: N): N => vec4(overcast.mul(sunLum), veilSun.mul(mix(float(p.under), float(1), clouds.at(clouds.over(P)).r)));

  return { params: p, dome, behind, soft, deck, shafts: (view, reach) => shafts(view, reach), layer, fill, shaft, veilSun, overcast };
}
