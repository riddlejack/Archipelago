// Small TSL helpers for island materials (the manual, ROUND TWO).
//
// filteredStep(edge, x)               step(edge, x) whose edge is spread over the pixel's footprint of x, so a
//                                     pattern finer than a pixel runs to its mean instead of flipping between 0
//                                     and 1 as the camera moves (the "static" on High places' roofs, October 8).
// filteredPulse(a, b, x)              1 for a <= x <= b, box-filtered over the pixel's footprint (exactly: the
//                                     share of the footprint the band covers), so a band thinner than a pixel
//                                     fades to that share, not to nothing.
// filteredPulsePeriodic(a, b, u, p)   the same band repeated every p along a continuous coordinate u (windows by
//                                     the bay, boards, courses, tiles: a <= u mod p <= b), box-filtered by the
//                                     integral of the pulse train, so it runs to the band's share (b - a) / p of
//                                     the period as the period falls under a pixel, with no seam at the wraps.
//                                     Give it u itself, never fract(u): fwidth of fract jumps at every wrap.
//                                     (High places' thread, October 8: a difference of two smoothsteps on a
//                                     periodic coordinate fades the band out of the wall and leaves a seam.)
//
// fwidth is a derivative: build these outside any If() block (types.ts, the black-pixel hazard), on a value
// that is continuous across the pixel.
import { clamp, float, floor, fwidth, max, smoothstep } from 'three/tsl';
import type { TslNode } from './types';

const node = (v: TslNode | number): TslNode => (typeof v === 'number' ? float(v) : v);

/** A step whose edge is as wide as the pixel's footprint of x (at least `least`, in x's own units). */
export function filteredStep(edge: TslNode | number, x: TslNode, least = 1e-5): TslNode {
  const w = max(fwidth(x), float(least)).mul(0.5);
  const e = node(edge);
  return smoothstep(e.sub(w), e.add(w), x);
}

/** 1 for a <= x <= b, box-filtered over the pixel's footprint of x. */
export function filteredPulse(a: TslNode | number, b: TslNode | number, x: TslNode, least = 1e-5): TslNode {
  const h = max(fwidth(x), float(least)).mul(0.5);
  const lo = node(a);
  const hi = node(b);
  return clamp(x.add(h), lo, hi).sub(clamp(x.sub(h), lo, hi)).div(h.mul(2));
}

/** 1 where a <= (u mod period) <= b (0 <= a < b <= period), box-filtered over the pixel's footprint of u. */
export function filteredPulsePeriodic(a: TslNode | number, b: TslNode | number, u: TslNode, period: TslNode | number, least = 1e-5): TslNode {
  const p = node(period);
  const lo = node(a);
  const hi = node(b);
  const h = max(fwidth(u), float(least)).mul(0.5);
  // the integral of the pulse train from 0 to x: whole periods times the band, plus the part of this one
  const integral = (x: TslNode): TslNode => {
    const k = floor(x.div(p));
    return k.mul(hi.sub(lo)).add(clamp(x.sub(k.mul(p)), lo, hi)).sub(lo);
  };
  return integral(u.add(h)).sub(integral(u.sub(h))).div(h.mul(2));
}
