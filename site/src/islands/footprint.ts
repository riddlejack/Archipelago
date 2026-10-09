// The pixel's footprint on the ground, and the rules that fade detail by it (round four, r4-E2; core-log.md).
//
// pixelFoot(dx, dy)   metres one pixel covers, from the screen derivatives of a position (or of any coordinate):
//                     Wyoming's max(0.25 * long, short) (wyoming/earth.ts), not the long axis. A map read with
//                     explicit gradients and anisotropic filtering carries the long axis itself, so a scale fades by
//                     how far the pixel reaches across the view, not along it; at a grazing view the long axis is
//                     several times the short one (5.8x at 10 degrees down), and every fade taken from it came that
//                     many times too near (quality-gap-diagnosis-2026-10-09.md, cause 3).
// keepCycles(c)       1 while a drawn pattern (sines, noise: nothing the hardware filters) has c cycles a pixel or
//                     fewer along its finest screen direction (c under KEEP_CYCLES[0]: 8 px a cycle), 0 by
//                     KEEP_CYCLES[1] (4 px). Give it
//                     the pattern's own frequency on the screen (the screen derivative of its phase, from the
//                     position's derivatives), which is how a drawn pattern is band-limited: a ripple whose crests
//                     run along the view keeps its detail far out, one across the view fades by the long axis.
// GONE_TEXELS         the shared ground's scans (ground.ts gone()): whole while a pixel holds fewer of a scale's
//                     texels than the first, gone by the second. The scans are mipmapped, so they never alias: the
//                     fade only keeps a 2 m tile's repeat from showing, and the map's own mip carries it till then.
// CLOSE_TEXELS        the same for a layer's close scale (`close`), in its own texels.
// ANISO               the anisotropy of the ground's maps at the top tier.
// FP_OLD              `?fp=old`: round three's long axis, fades and anisotropy, everywhere (read once, at load).
// Lab switches for tuning (read once): `?fpgone=a,b` and `?fpclose=a,b` (texels a pixel), `?fpkeep=a,b` (pixels a
// cycle, whole and gone).
//
// Derivatives: build pixelFoot's inputs outside any If() block (types.ts, the black-pixel hazard).
import { float, length, max, min, smoothstep } from 'three/tsl';
import type { TslNode } from './types';

const query = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
export const FP_OLD = query?.get('fp') === 'old';
/** Two positive numbers from the address (`?name=a,b`), or the fallback. */
const pair = (name: string, fallback: [number, number]): [number, number] => {
  const v = (query?.get(name) ?? '').split(',').map(Number);
  return v.length === 2 && v.every((x) => x > 0 && Number.isFinite(x)) ? [v[0], v[1]] : fallback;
};

/** Metres of ground (or units of the coordinate) one pixel covers: Wyoming's footprint, or the long axis under ?fp=old. */
export function pixelFoot(dx: TslNode, dy: TslNode): TslNode {
  const a = length(dx);
  const b = length(dy);
  return FP_OLD ? max(a, b) : max(max(a, b).mul(0.25), min(a, b));
}

/** Cycles a pixel at which a drawn pattern is whole, and at which it is gone: 8 and 4 pixels a cycle, as before, but
 *  measured along the pattern's own finest direction. Its slope comes from screen derivatives, which the GPU takes over
 *  a 2x2 quad, so the slope is sampled every two pixels: at 6 and 3 (measured October 9 on Australia's beach at 30
 *  degrees down, 60 and 100 m, under a half-pixel turn) the lit ripple faces crawled, a pixel in 50 to 100 changing by
 *  over 4 levels against one in 200 to 700 at 8 and 4. */
const keepPx = FP_OLD ? [8, 4] : pair('fpkeep', [8, 4]);
export const KEEP_CYCLES: [number, number] = [1 / keepPx[0], 1 / keepPx[1]];

/** 1 while a drawn pattern has `cycles` a pixel or fewer under KEEP_CYCLES[0], 0 by KEEP_CYCLES[1]. */
export function keepCycles(cycles: TslNode): TslNode {
  return float(1).sub(smoothstep(KEEP_CYCLES[0], KEEP_CYCLES[1], cycles));
}

/** A scan's texels a pixel at which it is whole, and gone (6 and 24 under ?fp=old). */
export const GONE_TEXELS: [number, number] = FP_OLD ? [6, 24] : pair('fpgone', [12, 48]);
/** A close scale's texels a pixel at which it is whole, and gone (1.5 and 5 under ?fp=old). */
export const CLOSE_TEXELS: [number, number] = FP_OLD ? [1.5, 5] : pair('fpclose', [3, 10]);

/** The ground maps' anisotropy at the top tier (three r186 and WebGPU allow 16). */
export const ANISO = FP_OLD ? 8 : 16;
