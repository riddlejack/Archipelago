// The gust: one displacement field over world position, shared by wood, sprigs and cards, so a crown leans as one
// body and nothing parts from the branch it sits on. Bend grows with the square of height in the bush.
import * as THREE from 'three/webgpu';
import { Fn, sin, uniform, vec3 } from 'three/tsl';

/** 0 still, 1 a steady afternoon gust */
export const swayAmount = uniform(0);
/** seconds; the caller advances it (fixed step), so captures can hold a moment */
export const swayTime = uniform(0);
/** unit x, z the wind blows towards */
export const windTowards = uniform(new THREE.Vector2(0.83, -0.56));

/** unit vector towards the sun in the patch's frame; the leaves lean their shading a little towards it (light through thin leaves) */
export const sunTowards = uniform(new THREE.Vector3(-0.545, 0.755, 0.365));

/** p: the world point that moves. bush: the bush's foot (xyz) and height (w). Returns the offset in metres. */
export const swayOffset = /*@__PURE__*/ Fn(([p, bush]: [any, any]) => {
  const h = p.y.sub(bush.y).div(bush.w).clamp(0, 1.6);
  const travel = bush.x.mul(windTowards.x).add(bush.z.mul(windTowards.y)).mul(0.22);
  const gust = sin(swayTime.mul(0.8).sub(travel)).mul(0.5).add(0.5);
  const second = sin(swayTime.mul(1.9).sub(travel.mul(2.3)).add(bush.x)).mul(0.25);
  const flutter = sin(swayTime.mul(5.3).add(p.x.mul(11)).add(p.z.mul(7))).mul(0.05);
  const lean: any = gust.add(second).add(flutter).mul(swayAmount).mul(h.mul(h)).mul(bush.w).mul(0.075);
  const wind: any = windTowards;
  return vec3(wind.x.mul(lean), lean.abs().mul(-0.22), wind.y.mul(lean));
});
