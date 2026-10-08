// Node materials for the sage drawn in code: leaves (and stalks, and a rabbitbrush's flower heads) and wood.
// Nothing here reads or writes depth, offsets polygons or compares depths, so it is the same under standard and
// reversed-z depth. The wood is closed tubes (open only at their ends), one-sided, and casts from either face.
// TSL only; one sun and a sky fill light them through three's standard model, with the crown's own shape (how deep
// a sprig sits, how high) darkening the inside so the wood reads dark under silver tips.
import * as THREE from 'three/webgpu';
import { attribute, cameraViewMatrix, cross, dot, float, mix, mx_noise_float, normalGeometry, normalize, oneMinus, positionLocal, select, sign, smoothstep, transformDirection, vec2, vec3 } from 'three/tsl';
import { PALETTE } from './palette';
import { sunTowards, swayOffset } from './sway';

const c3 = (c: THREE.Color) => vec3(c.r, c.g, c.b);

/** rotate v by the unit quaternion q */
export const turn = (v: any, q: any) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));

/** the instanced sprig's vertex in the patch's frame, swaying with its bush */
export function sprigPosition() {
  const iBase = attribute('iBase', 'vec4'), iQuat = attribute('iQuat', 'vec4'), iBush = attribute('iBush', 'vec4');
  const world = turn(positionLocal.mul(iBase.w), iQuat).add(iBase.xyz);
  return world.add(swayOffset(world, iBush));
}

/**
 * A sprig's shading normal in view space: its own face turned to the outside, pulled towards the crown's normal
 * (so a crown shades as one rounded body), then leant towards the sun by `through` (thin leaves pass light, so the
 * far side of a crown is not black).
 */
export function sprigNormal(round = 0.6, through = 0.3) {
  const iQuat = attribute('iQuat', 'vec4'), iCanopy = attribute('iCanopy', 'vec4');
  const own = turn(normalGeometry, iQuat);
  const outward = own.mul(sign(dot(own, iCanopy.xyz).add(1e-4)));
  const n = normalize(mix(outward, iCanopy.xyz, round)).add(sunTowards.mul(through));
  return transformDirection(normalize(n).toVarying('vSprigN'), cameraViewMatrix);
}

export function leafMaterial(): THREE.MeshStandardNodeMaterial {
  // blades are single sheets: both faces are drawn, and both go into the shadow map whichever face the engine draws there
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  const iCanopy = attribute('iCanopy', 'vec4'), iTint = attribute('iTint', 'vec4'), leaf = attribute('leaf', 'vec4');
  m.positionNode = sprigPosition();
  m.normalNode = sprigNormal(0.6, 0.3);

  const kind = iTint.x, along = leaf.x, up = leaf.y, shoot = leaf.z;
  const outer = oneMinus(iCanopy.w);
  // sage: dark green at a blade's foot, grey-green along it, silver at the tips of the outer, upper leaves
  const body = mix(c3(PALETTE.leafDeep), c3(PALETTE.leafMid), smoothstep(0, 0.75, along.mul(0.65).add(up.mul(0.45))));
  const silver = smoothstep(0.3, 1, along.mul(0.55).add(up.mul(0.55))).mul(outer);
  const hue = iTint.y;
  const sage = mix(mix(body, c3(PALETTE.leafTip), silver), c3(PALETTE.twig), shoot).mul(vec3(hue.mul(0.06).add(1), 1, hue.mul(-0.15).add(1)));
  const stalk = mix(c3(PALETTE.stalkLow), c3(PALETTE.stalkTip), smoothstep(0, 0.8, along)).mul(vec3(1, hue.mul(0.04).add(1), hue.mul(-0.08).add(1)));
  const rabbitLeaf = mix(mix(c3(PALETTE.rabbitDeep), c3(PALETTE.rabbitLeaf), smoothstep(0, 0.8, along.mul(0.6).add(up.mul(0.5)))), c3(PALETTE.rabbitLeaf), shoot);
  const flower = mix(c3(PALETTE.rabbitLeaf), c3(PALETTE.rabbitFlower), smoothstep(0.05, 0.4, along.add(up.mul(0.4)))).mul(vec3(1, hue.mul(0.06).add(1), 1));
  const base = select(kind.lessThan(0.5), sage, select(kind.lessThan(1.5), stalk, select(kind.lessThan(2.5), rabbitLeaf, flower)));
  const value = iTint.z.mul(0.2).add(leaf.w.sub(0.5).mul(0.22)).add(1);
  // the crown's own shade: deep sprigs and low sprigs see little sky
  const open = mix(0.52, 1, outer.pow(1.4)).mul(mix(0.66, 1, smoothstep(0, 0.55, iTint.w)));
  m.colorNode = base.mul(value).mul(open).toVarying('vLeafColour');
  m.roughnessNode = float(0.72);
  m.metalnessNode = float(0);
  return m;
}

export function woodMaterial(): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  const wood = attribute('wood', 'vec4'), bush = attribute('bush', 'vec4');
  m.positionNode = positionLocal.add(swayOffset(positionLocal, bush));
  // shreddy bark: long streaks along the branch, broken around it
  const streak = mx_noise_float(vec2(wood.y.mul(9), wood.x.mul(38))).mul(0.5).add(0.5);
  const fine = mx_noise_float(vec2(wood.y.mul(31), wood.x.mul(160))).mul(0.5).add(0.5);
  const grain = smoothstep(0.25, 0.8, streak.mul(0.7).add(fine.mul(0.3)));
  const live = mix(c3(PALETTE.barkDark), c3(PALETTE.barkLight), grain);
  const dead = mix(c3(PALETTE.deadDark), c3(PALETTE.deadLight), grain);
  m.colorNode = mix(live, dead, wood.z).mul(wood.w);
  m.roughnessNode = float(0.9);
  m.metalnessNode = float(0);
  return m;
}
