// Wyoming island: THE VALLEY'S AIR under the horizon, and the sky over it, by compass bearing, from his frames.
//
// The haze floor (far.ts) dissolves the ground near the slab into what lies behind it; on the core's dome that was
// the dome's own muted air under the horizon, near-white, so the slab floated in a white studio sweep and the range
// stood on a hard band over a white gap. In his frames the ground under the range is the valley: green-gold flats
// and dark tree lines a few kilometres off, fading into blue air at the range's foot. So under the horizon the air
// here takes the valley's colours by bearing: at the horizon the blue-grey of the far valley at the range's foot,
// darkening and warming with depression to the valley as it lies one to five kilometres off (tree lines and sage
// through a little air), reached about 4 degrees down; toward the nadir every bearing eases to one colour (no fan,
// no pinch). A function of the view direction only: no floor is modelled, nothing is textured, so it reads as air
// over a valley, not as fog and not as a map.
//
// ROUND THREE (Jack, October 8: remove all but the distant Tetons and let the slab float free; to him the olive under the horizon was wasted space). By default (`below: 'air'`) nothing under
// the horizon is valley: the far valley's blue-grey haze at the horizon by bearing (the band the range's foot
// dissolves into, far.ts `tetons`, so the range stands on it and does not float), giving way within a few degrees
// to open air in the sky's own colours (its horizon colour, deepening toward its zenith colour at the nadir), so the
// slab floats in the sky. `below: 'valley'` (&below=valley) is the round-two valley, to compare.
//
//   lower(dir)   under the horizon (scene-linear), real-space unit direction (east, north, up)
//   behind(dir)  what is drawn behind the world in that direction: over the horizon the core's dome with the hour's
//                deck over it (sky.ts layer, without its shafts), under it lower(dir). The far world's floor and its
//                edges dissolve into exactly this, and the sky layer (creek.ts) draws exactly this where nothing
//                else is drawn, so the floor and the dome meet without a seam.
//   stops()      the same colours as the core's sky stops (def.sky.stops): the dome's sky by bearing, and under its
//                horizon the valley (what the environment's light takes from below).
//
// THE NUMBERS, as shown (sRGB), measured on his frames of 11 August (the 960 px renditions; medians of row bands,
// the sky the darker 30 per cent of a band, 010 brought to 011's exposure, x 0.69 in light):
//   west (range)  010 the far valley under the range 96,112,119; the tree line 65,72,63; 011 the foot 52,72,87, the
//                 trees and brush 40,49,51 to 65,76,48; 007 the tree line 34,39,42, the flat in shade 57,62,42.
//                 Sky: 011's top 124,166,204, over the range 130,167,209; 010's (scaled) 139,171,215 and 171,192,215.
//   east (Leidy)  004 (the cover hill, 3:52 pm): far forested hills in haze 57,120,161 to 69,114,133, the valley's
//                 forest and meadow 73,111,101 to 120,141,98. Sky 171,198,222 at its top, 152,188,219 lower.
//   south         019 from the hill: the valley floor 96,102,82 to 102,106,89 (the far valley toward the south and
//                 the Gros Ventre are unphotographed: between the two, warmer for the sage flats).
// The foot is the far valley's colour with a little more air; the near colours the bands' darker mean (tree lines
// and sage together), so the floor round the slab reads as the valley's depth, not its sunlit flat.
import { Color, DataTexture, HalfFloatType, LinearFilter, ClampToEdgeWrapping, DataUtils, RGBAFormat, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { IslandSky } from '../types';
import { beforeToneMapping } from '../renderer';
import type { Hour } from './sky';

/* eslint-disable @typescript-eslint/no-explicit-any */
const { asin, atan, cos, exp, float, max, mix, smoothstep, texture, uniform, vec2, vec3 } = TSL as any;
type N = any;
type RGB = [number, number, number];

export interface ValleyStop {
  /** Compass bearing, degrees. */
  bearing: number;
  /** As shown, sRGB 0..255: the air at the range's foot (the horizon), the valley a few km off (4 degrees down). */
  foot: RGB;
  near: RGB;
  /** The dome's sky in this bearing (the core's stops): straight up, and over the horizon. */
  zenith: RGB;
  horizon: RGB;
}

export const VALLEY_STOPS: ValleyStop[] = [
  { bearing: 0, foot: [92, 108, 118], near: [64, 74, 58], zenith: [112, 152, 204], horizon: [170, 194, 218] },
  { bearing: 70, foot: [80, 110, 124], near: [80, 100, 72], zenith: [118, 158, 206], horizon: [174, 199, 222] },
  { bearing: 160, foot: [104, 114, 118], near: [98, 96, 70], zenith: [115, 155, 205], horizon: [174, 197, 220] },
  { bearing: 220, foot: [106, 116, 120], near: [92, 92, 66], zenith: [114, 154, 205], horizon: [172, 195, 218] },
  { bearing: 280, foot: [96, 110, 120], near: [68, 74, 56], zenith: [112, 152, 204], horizon: [166, 190, 214] },
];

export const VALLEY = {
  /** Degrees of depression over which the foot gives way to the near valley (the foot holds to `hold`). */
  hold: 0.12,
  nearAt: 4.0,
  /** Toward the nadir every bearing eases to their mean, from `nadirFrom` to `nadirAt` degrees down, `nadirDark` darker. */
  nadirFrom: 35,
  nadirAt: 85,
  nadirDark: 0.85,
  /** The air under the horizon (below: 'air'): the haze band holds to `hold`, gives way to the sky's horizon colour
   *  by `airAt` degrees down, and deepens toward the sky's zenith colour (times `airDeep`) from `airFrom` to `nadirAt`. */
  airAt: 2.5,
  /** How far the haze band at the horizon is lifted from the far valley's colour toward the sky's horizon colour. */
  airHaze: 0.55,
  airFrom: 12,
  airDeep: 0.92,
  /** How sharply the bearings blend (a von Mises weight, exp(kappa cos(bearing - stop))): about 35 degrees across. */
  kappa: 3.0,
};

const shown = (c: RGB): Color => new Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, SRGBColorSpace);

/** The core's sky stops (def.sky.stops) from the same bearings. */
export function valleyStops(stops: ValleyStop[] = VALLEY_STOPS): NonNullable<IslandSky['stops']> {
  return stops.map((s) => ({ bearing: s.bearing, zenith: shown(s.zenith), horizon: shown(s.horizon), below: shown(s.foot), nadir: shown(s.near) }));
}

export interface Valley {
  lower: (dir: N) => N;
  behind: (dir: N) => N;
}

/**
 * `dome(dirWorld)`: the core's ctx.sky.at (a world direction: x north, y up, z east), or null for the island's own
 * sky (hour.behind, or `fallback`); `hour`: the deck laid over the dome.
 */
export function makeValley(dome: ((dirWorld: N) => N) | null, hour: Hour | null, fallback: ((dir: N) => N) | null, stops: ValleyStop[] = VALLEY_STOPS, p = VALLEY, below: 'air' | 'valley' = 'air'): Valley {
  const lin = (c: RGB): N => uniform(new Vector3(...beforeToneMapping(c, 1)));
  const S = stops.map((s) => ({ b: (s.bearing * Math.PI) / 180, foot: lin(s.foot), near: lin(s.near), sky: lin(s.horizon), deep: lin(s.zenith.map((v) => v * p.airDeep) as RGB) }));
  const mean = (k: 'near'): N => {
    const acc = [0, 0, 0];
    for (const s of stops) {
      const c = beforeToneMapping(s[k], 1);
      for (let i = 0; i < 3; i++) acc[i] += c[i] / stops.length;
    }
    return uniform(new Vector3(acc[0] * p.nadirDark, acc[1] * p.nadirDark, acc[2] * p.nadirDark));
  };
  const nadir = mean('near');
  const lower = (dir: N): N => {
    const b = atan(dir.x, dir.y);
    let wSum: N = float(0);
    let foot: N = vec3(0, 0, 0);
    let near: N = vec3(0, 0, 0);
    let sky: N = vec3(0, 0, 0);
    let deep: N = vec3(0, 0, 0);
    for (const s of S) {
      const w = exp(cos(b.sub(s.b)).sub(1).mul(p.kappa));
      wSum = wSum.add(w);
      foot = foot.add(s.foot.mul(w));
      near = near.add(s.near.mul(w));
      sky = sky.add(s.sky.mul(w));
      deep = deep.add(s.deep.mul(w));
    }
    const down = asin(max(dir.z.negate(), 0).min(1)).mul(180 / Math.PI);
    if (below === 'air') {
      const air = mix(mix(foot, sky, p.airHaze), sky, smoothstep(p.hold, p.airAt, down));
      return mix(air, deep, smoothstep(p.airFrom, p.nadirAt, down)).div(wSum);
    }
    const t = smoothstep(p.hold, p.nearAt, down);
    const c = mix(foot, near, t).div(wSum);
    return mix(c, nadir, smoothstep(p.nadirFrom, p.nadirAt, down));
  };
  const upper = (dir: N): N => {
    if (dome) {
      const base = dome(vec3(dir.y, dir.z, dir.x));
      if (!hour) return base;
      const l = hour.layer(dir, false);
      return base.mul(float(1).sub(l.a)).add(l.rgb);
    }
    return hour ? hour.behind(dir) : fallback ? fallback(dir) : vec3(0, 0, 0);
  };
  // the horizon a line (the dome's is one): a hundredth of a degree either side
  const behind = (dir: N): N => mix(lower(dir), upper(dir), smoothstep(-0.00017, 0.00017, dir.z));
  return { lower, behind };
}

// ---------------------------------------------------------------------------------------------------------------
// THE RIVER BEND'S CLEAR SKY (?cut=bend), between its cumulus (cumulus.ts): measured on his cover, "The river bend
// under the range" (the 3200 px rendition through bend.json's pose: each pixel's bearing and elevation; the clear
// sky is the pixels with blue over red by 45 and saturation over 0.32, the clouds excluded; medians of 2 degree
// bands, as shown, sRGB). His frame spans bearings 234 to 304 and elevations to 22 degrees: 5 deg 131,165,205;
// 9 deg 112,145,189; 13 deg 97,127,173; 17 deg 86,115,161; 21 deg 82,109,155. Across his bearings it changes by
// a few levels (brighter toward the sun's side: at 13 deg, 240 gives 99,127,171 and 290 gives 92,122,170).
//
// Why not the core's dome stops: the dome runs horizon to zenith as sqrt(sin elevation), and his sky darkens much
// faster than that over its first 20 degrees; the best fit with a zenith that is still blue misses his bands by
// 12 levels (the free fit wants a zenith below black). So the bend draws its own clear sky (bend.ts, the sky mesh,
// opaque over the horizon) from this profile, and the dome's stops stay the creek's (they give the environment's
// light, which nothing here changes).
//
// Under 4 degrees (the range hides it in his frame) the profile eases to a pale horizon; over 22 (never in his
// frame, rarely in the orbit's window) it deepens to a zenith extrapolated from his bands. By bearing, the sky away
// from his frame takes the clear sky's own brightening toward the sun: the Perez circumsolar term for a clear sky
// (turbidity 2.5: C 5.27, D -2.28, E 0.20, as in the core's glow), relative to the same elevation on his heading
// (269 degrees), to the power 0.25 (the power that gives his frame's own few levels across its bearings).
export const BEND_SKY: [number, RGB][] = [
  [0, [158, 186, 214]],
  [1, [152, 182, 213]],
  [3, [140, 174, 210]],
  [5, [131, 165, 205]],
  [7, [122, 155, 199]],
  [9, [112, 145, 189]],
  [11, [104, 136, 181]],
  [13, [97, 127, 173]],
  [15, [91, 121, 166]],
  [17, [86, 115, 161]],
  [19, [85, 113, 158]],
  [21, [82, 109, 155]],
  [26, [76, 103, 150]],
  [35, [68, 95, 144]],
  [50, [61, 88, 139]],
  [90, [56, 83, 135]],
];
const BEND_HEADING = 269.125;

/** The bend's clear sky in a real-space unit direction (east, north, up), scene-linear; `sun` toward the sun (real). */
export function makeBendSky(sun: [number, number, number], profile: [number, RGB][] = BEND_SKY): (dir: N) => N {
  const W = 256;
  const H = 128;
  const data = new Uint16Array(W * H * 4);
  const lin = profile.map(([e, c]) => [e, beforeToneMapping(c, 1)] as [number, [number, number, number]]);
  const at = (e: number): [number, number, number] => {
    let k = 0;
    while (k < lin.length - 2 && lin[k + 1][0] < e) k++;
    const [e0, c0] = lin[k];
    const [e1, c1] = lin[k + 1];
    const t = Math.min(1, Math.max(0, (e - e0) / (e1 - e0)));
    return [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t];
  };
  const sl = Math.hypot(sun[0], sun[1], sun[2]) || 1;
  const S = [sun[0] / sl, sun[1] / sl, sun[2] / sl];
  const perez = (dx: number, dy: number, dz: number): number => {
    const g = Math.acos(Math.min(1, Math.max(-1, dx * S[0] + dy * S[1] + dz * S[2])));
    const c = Math.cos(g);
    return 1 + 5.27 * Math.exp(-2.28 * g) + 0.2 * c * c;
  };
  const RAD = Math.PI / 180;
  const dirOf = (b: number, e: number): [number, number, number] => [Math.cos(e * RAD) * Math.sin(b * RAD), Math.cos(e * RAD) * Math.cos(b * RAD), Math.sin(e * RAD)];
  for (let j = 0; j < H; j++) {
    const e = ((j + 0.5) / H) * 90;
    const c = at(e);
    const ref = perez(...dirOf(BEND_HEADING, e));
    for (let i = 0; i < W; i++) {
      const b = ((i + 0.5) / W) * 360;
      const f = Math.pow(perez(...dirOf(b, e)) / ref, 0.25);
      const q = (j * W + i) * 4;
      data[q] = DataUtils.toHalfFloat(c[0] * f);
      data[q + 1] = DataUtils.toHalfFloat(c[1] * f);
      data[q + 2] = DataUtils.toHalfFloat(c[2] * f);
      data[q + 3] = DataUtils.toHalfFloat(1);
    }
  }
  const tex = new DataTexture(data, W, H, RGBAFormat, HalfFloatType);
  tex.name = 'wyoming bend clear sky';
  tex.wrapS = RepeatWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return (dir: N): N => {
    const b = atan(dir.x, dir.y).mul(1 / (2 * Math.PI));
    const e = asin(max(dir.z, 0).min(1)).mul(2 / Math.PI);
    return texture(tex, vec2(b, e)).rgb;
  };
}
