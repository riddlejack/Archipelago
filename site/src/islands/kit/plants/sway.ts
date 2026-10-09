// The wind: one displacement field over a plant's own frame, shared by leaves and wood, so a crown leans as one body
// and nothing parts from the branch it sits on. A point moves by the square of its height in its plant, so a foot
// never moves; gusts are trains that travel downwind at the wind's own speed, their fronts a little bowed.
// TSL only.
import * as TSL from 'three/tsl';
import type { SageUniforms } from './materials';

/* eslint-disable @typescript-eslint/no-explicit-any */
const { Fn, sin, vec3, vec2, dot, float } = TSL as any;

/**
 * p: the point that moves, in the sage's frame (x east, y up, z south). foot: the plant's foot. tall: the plant's
 * height, metres. flex: how readily this part bends (a leafy crown 1, a flowering stalk or a grass blade more).
 * Returns the offset in metres.
 */
export function swayOffset(U: SageUniforms) {
  return Fn(([p, foot, tall, flex]: any[]) => {
    const dir = U.wind.xy, speed = U.wind.z;
    const h = p.y.sub(foot.y).div(tall).clamp(0, 2.2);
    // the plant's place along the wind and across it
    const along = dot(foot.xz, dir), across = dot(foot.xz, vec2(dir.y.negate(), dir.x));
    // gust trains 14 m and 5.3 m long riding downwind, the fronts bowed across the wind
    const bow = sin(across.mul(0.31)).mul(1.3).add(sin(across.mul(0.83).add(1.7)).mul(0.5));
    const gust = sin(along.sub(U.time.mul(speed)).mul(6.2832 / 14).add(bow)).mul(0.5).add(0.5);
    const second = sin(along.sub(U.time.mul(speed).mul(1.25)).mul(6.2832 / 5.3).add(bow.mul(1.7)).add(foot.x.mul(0.9))).mul(0.3);
    // drag goes with the square of the speed: at 3 m/s a metre of sage moves a couple of centimetres at its top
    const push = speed.mul(speed).mul(0.0026).mul(U.sway);
    const lean = float(0.4).add(gust.mul(0.6)).add(second).mul(push).mul(h.mul(h)).mul(tall).mul(flex);
    return vec3(dir.x.mul(lean), lean.abs().mul(-0.2), dir.y.mul(lean));
  });
}
