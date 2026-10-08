// Sand to sea island: the ground that is not dune sand, as nodes. Two stones and what grows on them:
//  - the cape's limestone: pale warm grey, in beds a few metres thick that show as ledges on anything steep, broken
//    into blocks, streaked down the cliffs; the tops weathered greyer (colours read off Jack's tripod frame and the
//    long exposure from the hill);
//  - the foothills' ground across the middle: ochre stone and gravel, the same making in a redder key;
//  - scrub in mats (the macchia on the cape, the first green in the foothills), which thickens with the mask.
// The stone's fracture and pitting come from one grown tile (rock.png, pipeline/island_sand_to_sea_rock.py; no
// photograph is read), laid on the ground from three sides (so a cliff is not a smear) and at three sizes that hand
// over to one another with distance; beds, streaks, tone and scrub are a few noises of the world position, read from
// the grown noise tile the sand reads (noise.png; sand.ts has the taps). (A first version computed everything per
// pixel from noise: it took the GPU minutes to compile. A second computed only these few, and they were still a
// third of the frame.)
//
// A tile is read only where it will be seen (sand.ts, tapWhere): not from a side the ground does not face, not at a
// size too fine for the distance, not under sand. Read everywhere, those taps were most of what the stone cost.
import {
  abs, dFdx, dFdy, float, floor, fract, length, max, mix, normalWorld, normalize, positionWorld, pow, saturate, sin,
  smoothstep, vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { noiseTaps, tapWhere } from './sand';

export interface RockOptions {
  /** rock.png: RGB tangent normal, A height */
  tile: THREE.Texture;
  /** rock-tone.png: a multiplier round mid grey */
  tone: THREE.Texture;
  /** noise.png: four independent noises (sand.ts, noiseTaps) */
  noise: THREE.Texture;
  /** world-space unit normal of the ground (a baked sheet, or the mesh's own) */
  macroNormal?: any;
  /** 0 the foothills' ochre ground, 1 the cape's limestone */
  limestone: any;
  /** 0..1 how much scrub this ground carries */
  vegetation: any;
  /** 0..1 how much of this ground is stone to the eye (left out: all of it); where it is 0 the tiles are not read */
  shows?: any;
}

/** Metres of ground one tile covers at each of the three sizes. */
export const ROCK_SCALES: [number, number, number] = [4.2, 19, 88];

function prepare(t: THREE.Texture) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  // both are data: the tone is a multiplier round 128, and the normal's y runs down the image's rows, so the image
  // must not be flipped on the way in
  t.colorSpace = THREE.NoColorSpace;
  t.flipY = false;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
}

export function rockSurface(o: RockOptions) {
  prepare(o.tile);
  prepare(o.tone);
  const noise = noiseTaps(o.noise);
  const p = positionWorld;
  const N = normalize(o.macroNormal ?? normalWorld);
  const shows = o.shows ?? float(1);
  // the pixel's reach on the ground, across and down (taken once, here: the taps below sit behind branches)
  const reachX = dFdx(p), reachY = dFdy(p);
  const footprint = max(length(reachX), length(reachY)).max(1e-4);
  const cliff = smoothstep(0.80, 0.52, N.y); // from about 37 degrees to about 59
  // a size shows while its blocks (about a tenth of a tile) are wider than a few pixels, and gives way to the next
  const seen = (size: number) => smoothstep(1.0, 3.0, float(size * 0.1).div(footprint));
  const [s0, s1, s2] = ROCK_SCALES;
  const k0 = seen(s0), k1 = seen(s1);

  // from three sides: each face of the ground takes the tile from the axis it most faces. A side that would carry
  // under a hundredth of the blend carries none, so that it need not be read: ground gentler than about 22 degrees
  // takes the tile from above alone, and only a corner of a cliff takes all three.
  const w0 = pow(abs(N), vec3(5));
  const w1 = w0.div(w0.x.add(w0.y).add(w0.z)).sub(0.01).max(0);
  const w = w1.div(w1.x.add(w1.y).add(w1.z));
  /** the tile at one size: the slope it adds in world axes, its height, and its tone. `counts` and `toneCounts`:
   * nodes that are 0 where this size's relief and its tone will not be used (null: no tone at this size). */
  const layer = (size: number, offset: number, counts: any, toneCounts: any) => {
    // (x-projection: u runs along z and v along y; y-projection: u along x, v along z; z-projection: u along x, v along y)
    const side = (axes: 'zy' | 'xz' | 'xy', k: number, weight: any) => {
      const uv = p[axes].div(size).add(offset * k), dx = reachX[axes].div(size), dy = reachY[axes].div(size);
      return {
        tile: tapWhere(o.tile, uv, dx, dy, weight.mul(counts), [0.5, 0.5, 1, 0.5]),
        tone: toneCounts ? tapWhere(o.tone, uv, dx, dy, weight.mul(toneCounts), [0.5, 0.5, 0.5, 1]).rgb : null,
      };
    };
    const x = side('zy', 1, w.x), y = side('xz', 1.7, w.y), z = side('xy', 2.3, w.z);
    const nx = x.tile.xyz.mul(2).sub(1), ny = y.tile.xyz.mul(2).sub(1), nz = z.tile.xyz.mul(2).sub(1);
    const slope = vec3(0, nx.y, nx.x).mul(w.x)
      .add(vec3(ny.x, 0, ny.y).mul(w.y))
      .add(vec3(nz.x, nz.y, 0).mul(w.z));
    const height = x.tile.a.mul(w.x).add(y.tile.a.mul(w.y)).add(z.tile.a.mul(w.z));
    const tone = toneCounts ? x.tone.mul(w.x).add(y.tone.mul(w.y)).add(z.tone.mul(w.z)).mul(2) : vec3(1);
    return { slope, height, tone };
  };
  // (the finest size is used only through k0 and the middle size's tone only through k1; the middle size's height
  // also shapes the scrub, at any distance)
  const a = layer(s0, 0.0, shows.mul(k0), null), b = layer(s1, 0.37, shows, shows.mul(k1)), c = layer(s2, 0.71, shows, shows);
  // (the tile's own relief is strong, RMS slope over 1: from a metre away at full strength it is crumpled paper)
  const slope = a.slope.mul(k0).mul(0.32).add(b.slope.mul(k1).mul(0.6)).add(c.slope.mul(0.75));

  // beds: the stone lies in layers that dip a few degrees along the cape; each has its own tone, and on a steep
  // face an open joint is a dark line with a lit lip under it
  const dip = p.y.add(p.x.mul(0.05)).add(p.z.mul(0.02)).add(noise.solid(p, 1 / 0.011, 1 / 0.011, 0.19, 0.71).mul(3.5));
  // (a bed's thickness is a noise of the dip alone: a straight walk across the tile. The joints' noise below is the
  // map's, and each bed has its own stretch of the tile.)
  const bedCoord = dip.div(3.4).add(noise.at(dip.mul(0.31 * 0.8), dip.mul(0.31 * 0.6), 0.29, 0.61).y.mul(0.9));
  const bedId = floor(bedCoord);
  const bedAt = fract(bedCoord);
  const bedTone = fract(sin(bedId.mul(12.9898)).mul(43758.5453)).sub(0.5);
  const open = smoothstep(-0.15, 0.45, noise.at(p.x.mul(0.06).add(bedId.mul(17.31)), p.z.mul(0.06).add(bedId.mul(29.77))).z);
  const jointSeen = smoothstep(1.0, 3.0, float(0.9).div(footprint));
  const joint = float(1).sub(smoothstep(0.0, 0.09, bedAt).mul(smoothstep(1.0, 0.88, bedAt))).mul(open).mul(cliff).mul(jointSeen);
  const ledge = smoothstep(0.09, 0.2, bedAt).mul(smoothstep(0.34, 0.2, bedAt)).mul(open).mul(cliff).mul(jointSeen); // the lip
  const n = normalize(N.add(slope.mul(0.85)).add(vec3(0, ledge.mul(0.5), 0)));

  // colour
  const slow = noise.solid(p, 38, 38, 0.57, 0.09).mul(0.5).add(0.5);
  const lime = mix(vec3(0.44, 0.41, 0.36), vec3(0.58, 0.535, 0.455), slow); // the faces
  const limeTop = vec3(0.40, 0.40, 0.385); // weathered tops and gentle ground: greyer
  const limeCliff = mix(vec3(0.62, 0.54, 0.40), vec3(0.70, 0.66, 0.57), slow); // fresh faces: paler, warmer
  const ochre = mix(vec3(0.42, 0.27, 0.15), vec3(0.56, 0.40, 0.24), slow);
  const ochreCliff = mix(vec3(0.46, 0.26, 0.13), vec3(0.60, 0.42, 0.25), slow);
  const flat = smoothstep(0.86, 0.97, N.y);
  const stone = mix(
    mix(ochre, ochreCliff, cliff),
    mix(mix(lime, limeTop, flat.mul(0.7)), limeCliff, cliff),
    o.limestone,
  );
  const streak = smoothstep(0.1, 0.7, noise.solid(p, 1 / 0.22, 1 / 0.018, 0.83, 0.37)).mul(cliff);
  const tone = mix(vec3(1), b.tone, k1.mul(0.85)).mul(mix(vec3(1), c.tone, 0.7));
  // (the tile's height is the stone's true height, blocks and all, so it is not used to darken hollows: the tone
  // sheet already carries the joints and pits)
  const hollow = float(0);
  const rockColor = stone.mul(tone)
    .mul(float(1).add(bedTone.mul(0.13)))
    .mul(float(1).sub(saturate(joint.mul(0.5).add(streak.mul(0.2)).add(hollow))));

  // scrub: irregular mats that merge and break (slow noise broken by the tile's own relief), cut at a level the
  // cover sets; none on a cliff. The slow noise is three sizes summed, each 2.3 times finer and 0.55 as strong as the
  // last, flattened to 0.35 in height.
  const mats = (i: number, ou: number, ov: number) => noise.solid(p, 7.5 / 2.3 ** i, 7.5 / 2.3 ** i / 0.35, ou, ov);
  const fractal = mats(0, 0.07, 0.39).add(mats(1, 0.45, 0.85).mul(0.55)).add(mats(2, 0.91, 0.21).mul(0.55 * 0.55));
  const field = fractal.mul(0.5).add(0.5).add(b.height.sub(0.5).mul(0.22));
  const patch = noise.solid(p, 31, 31, 0.35, 0.65).mul(0.5).add(0.5);
  const cover = saturate(o.vegetation.mul(1.35).mul(patch.mul(0.9).add(0.4)));
  const level = float(1).sub(cover.mul(0.72));
  const bush = smoothstep(level, level.add(0.07), field).mul(float(1).sub(cliff)).mul(smoothstep(0.02, 0.1, cover));
  const green = mix(vec3(0.028, 0.042, 0.02), vec3(0.085, 0.105, 0.045), saturate(a.height.mul(k0).add(b.height.mul(0.6)).add(slow.mul(0.25))));
  const mound = smoothstep(level, level.add(0.3), field);
  const bushN = normalize(N.add(a.slope.mul(k0).mul(1.2)).add(vec3(0, mound.mul(0.7), 0)));
  const foot = float(1).sub(smoothstep(level.sub(0.08), level, field).mul(0.22).mul(smoothstep(0.02, 0.1, cover)));

  return {
    color: mix(rockColor.mul(foot), green, bush),
    normal: normalize(mix(n, bushN, bush)),
    roughness: mix(float(0.88), float(0.97), bush),
    bush,
  };
}
