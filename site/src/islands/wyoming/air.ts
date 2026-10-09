// Wyoming island: the air between the camera and the ground, and the sky behind a camera that stands in it.
//
// The air thins with height: its density is exp(-up / H) of what it is at the gate. Along a straight ray from the
// camera C to a point P the amount of air passed has a closed form, with a = C.up / H, b = P.up / H, L = |P - C|:
//     column = L * (exp(-a) - exp(-b)) / (b - a)          (L * exp(-a) where the ray is level)
// Two things scatter: molecules (Rayleigh: blue far more than red) and haze (Mie: grey, thrown forward). With
// tau = (betaR + betaM) * column per channel, what reaches the camera is
//     seen = ground * exp(-tau) + airlight * (1 - exp(-tau))
// where airlight is the sun scattered toward the camera (each scatterer's phase function for the angle between
// the view and the sun) plus what the sky lends. Everything is in real space (remap.ts), so the diorama cut
// has the true cut's air from its saddle.
//
// H is the island's own, not the Earth's 8 km: the slab is a piece of the valley with the valley's air lying
// on it. From the valley floor a ray to the range runs 20 km through it and the range goes blue; from the orbit
// the camera looks down through 1.5 km of it and the slab stays clear (at 27 degrees the valley floor is seen
// through an optical depth of 0.05 in red, 0.07 in green, 0.14 in blue). The same formula serves a camera
// looking straight down (b - a is then large and the column is H * exp(-b) / sin(elevation)).
//
// The numbers. A fit to the gate photograph (wyoming-20250808-002, the phone, 8 August 13:26) on the five range
// patches of views.ts with that hour's sun, the scattering held to what real air does, lands at a mean CIE76
// difference of 7.8 and a bright, milky range: the phone lifts and cyans its far ground more than air can. His
// D7500 frames of the same range (riders: Mount Moran from 18 km) show a darker, bluer mass whose relief reads.
// The air here keeps the fit's Rayleigh (the air's own at 2,100 m), takes less haze and less airlight than the
// fit, and keeps only part of the airlight's swing toward the sun, so that at the island's own hour (15:44, the
// east faces in shade) the range is a blue-grey mass with its relief, not a pale cut-out. checks: patches.py.
import { Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';

// TSL's published types are narrower than its nodes (a number where a node is asked, a vec2 into a vec3):
// the graph is checked by running it on both backends, not by the compiler.
/* eslint-disable @typescript-eslint/no-explicit-any */
const { abs, dot, exp, float, length, max, mix, pow, select, sqrt, uniform, vec3, vec4 } = TSL as any;

/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;

export interface AirParams {
  /** Scale height of the island's air, metres. */
  H: number;
  /** Rayleigh scattering per metre at the gate's height: red, green, blue. */
  rayleigh: [number, number, number];
  /** Haze scattering per metre at the gate's height. */
  mie: number;
  /** Haze's forward throw (Henyey-Greenstein g). */
  g: number;
  /** The sun's light scattered into the view, per unit of the sun's luminance. */
  gain: number;
  /**
   * How much of the scatterers' own phase functions the airlight keeps (0: the same in every direction; 1: single
   * scattering, half as bright again toward an afternoon sun). Many scatterings flatten it.
   */
  anisotropy: number;
  /** What the sky lends the airlight, as a share of the fill's sky colour. */
  ambient: number;
  /** The sky straight up, per unit of the sun's luminance: red, green, blue. */
  zenith: [number, number, number];
  /**
   * The colour of sunlight once the air has scattered it, per unit of the sun's luminance. The engine's key light
   * is warm (it is the sun as it falls on the ground); air lit by many scatterings is not.
   */
  tint: [number, number, number];
  /**
   * A camera that has left the island's air sees less of it than the column says: above `top` metres the column
   * is thinned, over `fade` metres, toward `clear` of itself. (The closed form alone leaves the orbit an optical
   * depth of 0.14 in blue, which lies on the dark forests as a blue cast; 1 puts it back.)
   */
  clear: number;
  top: number;
  fade: number;
}

export const AIR: AirParams = {
  H: 1500,
  rayleigh: [5.2e-6, 12.1e-6, 29.7e-6],
  mie: 4.0e-6,
  g: 0.6,
  gain: 0.19,
  anisotropy: 0.3,
  ambient: 0.02,
  zenith: [0.012, 0.045, 0.15],
  tint: [0.55, 1.0, 1.14],
  clear: 0.25,
  top: 2500,
  fade: 4000,
};

/**
 * The air of the rays photograph's minute, under its cloud (sky.ts): what stands between the hill and the range in
 * his frame is a pale blue haze the range's relief still reads through. Set on five patches of that frame from
 * its own camera (def.ts ?view=rays; the numbers are with the task's report).
 */
export const AIR_RAYS: AirParams = {
  ...AIR,
  rayleigh: [4.2e-6, 23.1e-6, 71.6e-6],
  mie: 13.3e-6,
  gain: 0.2,
  anisotropy: 0.1,
  tint: [0.363, 0.881, 1.49],
  clear: 0.1,
};

export interface AirUniforms {
  camReal: N;
  sun: N;
  /** The sun's colour times its intensity, and the fill's sky colour times its intensity. */
  sunE: N;
  skyE: N;
}

export interface Air {
  params: AirParams;
  betaR: N;
  betaM: N;
  H: N;
  gain: N;
  ambient: N;
  zenith: N;
  tint: N;
  anisotropy: N;
  clear: N;
  /** The airlight for a unit view direction (real space, from the camera). */
  airlight: (view: N) => N;
  /** What the camera sees of `rgb` at the real point P (east, north, up). */
  apply: (rgb: N, P: N) => N;
  /** The sky in a unit direction (real space). */
  sky: (dir: N) => N;
  /**
   * The hour's cloud, where there is one (sky.ts; def.ts sets these before the ground's material is built).
   * deck(P): rgb the overcast's light from above on a level face, a the sun's share that reaches the real point P
   * (clear: 0 and 1). fill: what is left of the engine's blue fill. shafts(view, reach): the lit air under the
   * deck's holes along a ray from the camera, as radiance; `apply` adds it in front of what it is given.
   */
  deck: (P: N) => N;
  fill: N;
  shafts: ((view: N, reach: N) => N) | null;
}

export function makeAir(U: AirUniforms, p: AirParams = AIR): Air {
  const betaR = uniform(new Vector3(...p.rayleigh));
  const betaM = uniform(p.mie);
  const H = uniform(p.H);
  const gain = uniform(p.gain);
  const ambient = uniform(p.ambient);
  const zenith = uniform(new Vector3(...p.zenith));
  const tint = uniform(new Vector3(...p.tint));
  const g = p.g;
  // the sun's strength without its colour
  const sunLum = dot(U.sunE, vec3(0.2126, 0.7152, 0.0722));

  const anisotropy = uniform(p.anisotropy);
  const airlight = (view: N): N => {
    const c = dot(view, U.sun);
    const pr = c.mul(c).add(1).mul(0.75);
    const pm = float(1 - g * g).div(pow(max(float(1 + g * g).sub(c.mul(2 * g)), 1e-4), 1.5));
    const phase = betaR.mul(pr).add(vec3(betaM).mul(pm)).div(betaR.add(betaM));
    return tint.mul(sunLum).mul(gain).mul(mix(vec3(1), phase, anisotropy)).add(U.skyE.mul(ambient));
  };

  const clear = uniform(p.clear);
  const apply = (rgb: N, P: N): N => {
    const d = P.sub(U.camReal);
    const L = length(d);
    const view = d.div(max(L, 1e-3));
    const a = U.camReal.z.div(H);
    const b = P.z.div(H);
    const x = b.sub(a);
    const ea = exp(a.negate().min(40));
    const column = L.mul(select(abs(x).lessThan(1e-3), ea, ea.sub(exp(b.negate().min(40))).div(x)));
    const low = exp(max(U.camReal.z.sub(p.top), 0).div(-p.fade));
    const left = mix(clear, float(1), low);
    const T = exp(betaR.add(betaM).mul(column.mul(left)).negate());
    const seen = mix(airlight(view), rgb, T);
    // a shaft stands somewhere along the ray: its light loses half of what the ground behind it does
    // (and from above the island's air, as the air itself, it is seen fainter: a standing column, not a stripe)
    return self.shafts ? seen.add(self.shafts(view, L).mul(sqrt(T)).mul(mix(float(0.4), float(1), low))) : seen;
  };

  const sky = (dir: N): N => {
    // the airlight where the view runs level, falling to the zenith's blue above; a little of the haze's glow
    // about the horizon is already in the airlight
    const up = max(dir.z, 0);
    const k = pow(float(1).sub(up), 6);
    return mix(zenith.mul(sunLum), airlight(dir), k);
  };

  const self: Air = { params: p, betaR, betaM, H, gain, ambient, zenith, tint, anisotropy, clear, airlight, apply, sky, deck: () => vec4(0, 0, 0, 1), fill: uniform(1), shafts: null };
  return self;
}

/**
 * The air the far world is seen through at 4:41 pm (far.ts): the range from the sage flat as his frames 010 and 011
 * show it, grey-blue rock in haze, not cyan. Set on five patches of each from their solved eyes at their own focal
 * (the numbers are in the log, October 8, E2).
 */
// 010 mean CIE76 11.7 as shot, 5.8 with the photograph at one exposure (x0.69: 010 is 0.65 EV brighter than 011 on
// the same faces); 011 5.7 as shot, 5.6 at one exposure. The probe's air (AIR_RAYS): 12.0 and 7.8, cyan.
export const AIR_FAR: AirParams = { ...AIR_RAYS, rayleigh: [3.0e-6, 13.0e-6, 40.0e-6], mie: 8.0e-6, gain: 0.25, tint: [0.65, 0.95, 1.5] };

/**
 * The air the range is seen through from the bend at 4:08 pm on 8 August 2025 (bend.ts): a clearer afternoon than the
 * 11 August hilltop's, the range slate grey-blue with its rock and snow legible in his cover (wyoming-20250808-001).
 * Fitted on four faces of the range at his pose (&ftint= &fray= &fmie= &fgain= to compare; October 9, 02:15): his
 * faces 90-101, 116-124, 156-162 (sRGB medians); with AIR_FAR they were 100-117, 143-160, 206-216 (32 levels off,
 * pale cyan), with these 82-96, 109-124, 152-166 (7.4 off): less blue scattering, a little more haze, half the light.
 */
export const AIR_BEND: AirParams = { ...AIR_FAR, rayleigh: [3.0e-6, 10.0e-6, 28.0e-6], mie: 10.0e-6, gain: 0.15, tint: [0.8, 0.95, 1.15] };
