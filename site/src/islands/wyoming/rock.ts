// Wyoming island: the range's rock. The Tetons' gneiss and granite seen from the valley is ribbed down the fall
// line: buttresses and gullies at 20 to 200 m, fractures at 3 to 40 m, walls darker than the talus under them.
// The 10 m heights hold the largest of that (ground.ts lights their slopes); the rest is drawn here from the
// breakup tile, read in coordinates that follow the fall line: one horizontal axis across the face and the
// height down it, the axis chosen by which way the face looks (a face looking east or west is read across
// north; one looking north or south, across east). Each size leaves by the tile's mipmaps as it shrinks under a
// pixel, and every transfer below is even about the tile's mean, so the rock's tone does not change with distance.
import type { Texture } from 'three/webgpu';
import * as TSL from 'three/tsl';

/* eslint-disable @typescript-eslint/no-explicit-any */
const { float, mix, smoothstep, texture, vec2, vec3 } = TSL as any;
type N = any;

/**
 * Linear albedo. The riders frame (wyoming-20250809-003, Mount Moran's east face in the morning sun) is what
 * they were set against: five patches, 36 px square in its 3600 px rendition, centred at 1971,296 (the upper
 * face left of the dike), 2070,413 (the buttress between the Falling Ice and Skillet glaciers), 2250,323 (the
 * upper right face), 2367,440 (the right flank) and 1800,413 (the left shoulder). Seen through 27 km of the
 * island's air under that frame's sun the drawn rock comes to those patches (checks: mean dE76).
 */
export const ROCK = {
  face: [0.222, 0.216, 0.232],
  wall: [0.133, 0.13, 0.146],
  talus: [0.28, 0.274, 0.28],
} as const;

/** What the sky's fill is worth on the range's rock against the valley's: high, dry air scatters less (ground.ts). */
export const SKY_ON_RANGE = 0.72;

export interface RockIn {
  /** Real (east, north, up), the sheets' slope there [dE, dN], and ground.ts's own terms. */
  P: N;
  slope: N;
  steep: N;
  wall: N;
  apron: N;
  noise: Texture;
  n1: N;
  n2: N;
  n3: N;
}

export interface RockOut {
  albedo: N;
  /** Added to the ground's slope [dE, dN]. */
  tilt: N;
  /** What a rib's own gullies and the rock's fractures leave of the sun and of the sky. */
  sun: N;
  sky: N;
}

export function rangeRock(i: RockIn): RockOut {
  const c3 = (c: readonly number[]): N => vec3(c[0], c[1], c[2]);
  const g2 = i.slope.mul(i.slope);
  // 1: the face looks east or west, and its fall line holds north still
  const wE = smoothstep(0.3, 0.7, g2.x.div(g2.x.add(g2.y).add(1e-4)));
  // ribs (5 to 90 m across, twice that down the face) and fractures (1.5 to 24 m across)
  const aE = texture(i.noise, vec2(i.P.y.div(701), i.P.z.div(1500)).add(vec2(0.21, 0.57)));
  const aN = texture(i.noise, vec2(i.P.x.div(733), i.P.z.div(1610)).add(vec2(0.37, 0.71)));
  const bE = texture(i.noise, vec2(i.P.y.div(191), i.P.z.div(410)).add(vec2(0.11, 0.43)));
  const bN = texture(i.noise, vec2(i.P.x.div(199), i.P.z.div(431)).add(vec2(0.67, 0.19)));
  const a = mix(aN, aE, wE);
  const b = mix(bN, bE, wE);
  // the tile's B is its slope along its first axis: the axis across the face
  const across = (n: N, e: N): N => mix(vec2(n.b.sub(0.5), 0), vec2(0, e.b.sub(0.5)), wE);
  const stand = i.steep.mul(0.7).add(0.3);
  const tilt = across(aN, aE).mul(2.4).add(across(bN, bE).mul(3.2)).mul(stand);
  const relief = a.r.mul(0.4).add(b.r.mul(0.6));
  const gully = float(1).sub(smoothstep(0.42, 0.58, relief)).mul(stand);
  const crack = float(1).sub(smoothstep(0.44, 0.56, b.g.mul(0.45).add(i.n2.r.mul(0.55))));
  const sun = float(1).sub(gully.mul(0.45)).mul(float(1).sub(crack.mul(0.6)));
  const sky = float(1).sub(gully.mul(0.3)).mul(float(1).sub(crack.mul(0.4)));
  const tone = float(0.6).add(relief.mul(0.8)).mul(float(1.15).sub(crack.mul(0.3))).mul(float(0.84).add(i.n2.g.mul(0.32))).mul(float(0.93).add(i.n3.r.mul(0.14)));
  const face = mix(c3(ROCK.face), c3(ROCK.wall), i.wall.mul(0.7)).mul(tone);
  const talus = c3(ROCK.talus).mul(float(0.84).add(b.r.mul(0.2)).add(i.n1.r.mul(0.12)));
  return { albedo: mix(face, talus, i.apron.mul(0.85)), tilt, sun, sky };
}
