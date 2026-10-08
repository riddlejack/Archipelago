// Small TSL helpers for island materials (the manual, ROUND TWO).
//
// filteredStep(edge, x)     step(edge, x) whose edge is spread over the pixel's footprint: where the pattern
//                           behind x changes by less than a pixel, the edge is sharp; where it is finer than a
//                           pixel, the result runs to its mean (a half) instead of flipping between 0 and 1 as the
//                           camera moves (the "static" on High places' roofs, October 8).
// filteredPulse(a, b, x)    1 between a and b, 0 outside, with both edges filtered the same way.
//
// fwidth is a derivative: build these outside any If() block (types.ts, the black-pixel hazard), and give them
// a value that is continuous across the pixel (a coordinate, not the result of a floor).
import { float, fwidth, max, smoothstep } from 'three/tsl';
import type { TslNode } from './types';

/** A step whose edge is as wide as the pixel's footprint of x (at least `least`, in x's own units). */
export function filteredStep(edge: TslNode | number, x: TslNode, least = 1e-5): TslNode {
  const w = max(fwidth(x), float(least)).mul(0.5);
  const e = typeof edge === 'number' ? float(edge) : edge;
  return smoothstep(e.sub(w), e.add(w), x);
}

/** 1 for a <= x <= b, filtered at both edges. */
export function filteredPulse(a: TslNode | number, b: TslNode | number, x: TslNode, least = 1e-5): TslNode {
  return filteredStep(a, x, least).sub(filteredStep(b, x, least));
}
