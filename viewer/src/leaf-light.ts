// How light falls on leaves. Sand and rock only send light back; a leaf lets nearly as much through. So what stands in the
// shade, or against the sun, is not a cut-out: it takes the sky on both its faces, and the far one comes through greener.
import * as THREE from 'three/webgpu';
import { clamp, dot, float, max, mix, normalize, normalView, normalWorld, oneMinus, positionViewDirection, pow, smoothstep, vec3 } from 'three/tsl';
import type { Sky } from './sky';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** What a leaf does to the light that goes through it: the blue stays behind, and yellow and green come out. */
const THROUGH = vec3(1.35, 1.40, 0.45);
/** The colour that comes through a leaf of the colour `col`. What a pale one sends back it cannot let through as well. */
/** (a white petal has no green in it to keep the blue: it glows white) */
export const through = (col: N): N => col.mul(mix(vec3(1.05), THROUGH, smoothstep(0.02, 0.4, col.g.sub(col.b).div(max(col.g, 1e-3))))).div(col.g.mul(2.5).add(1));
/** Leaves hang every way at once, so a crown in the sun is darker than a wall of its leaves. */
const SUNLIT = 0.80;
/** How much of the light all round reaches a leaf or a bough that sees the share `open` of the sky. Light goes round inside a crown, so its shade is a little lighter than that share alone;
 *  but only a little, for a leaf keeps nine tenths of what falls on it: between the boughs of a tree with the sun behind it, it is nearly black. */
export const shaded = (open: N, leaf: N, least = 0.04): N => pow(open.clamp(least, 1), mix(float(0.50), float(0.68), leaf)).mul(mix(float(1.15), float(1.45), leaf));
/** The share of a flat leaf's shine that a tuft of them keeps: each hides most of the bright sky from the next, and the sun too: with all of it a lawn against the light was white, not green. */
const WAX = 0.35;

/** Anything thin. `glow` is the colour it lets through. The sun falls on it as on any surface; the sky, on both faces. */
export class LeafLight extends THREE.PhysicalLightingModel {
  /** `keeps`: that share, where it is another. */
  constructor(protected readonly sky: Sky, protected readonly glow: N, private readonly keeps = WAX) { super(); }
  override indirectDiffuse(builder: N): void {
    super.indirectDiffuse(builder);
    builder.context.reflectedLight.indirectDiffuse.addAssign(this.sky.around(normalWorld.y.negate()).mul(this.glow));
  }
  override direct(data: N, builder: N): void {
    const { directSpecular } = data.reflectedLight, was = directSpecular.toVar();
    (super.direct as (d: N, b: N) => void)(data, builder);
    directSpecular.assign(mix(was, directSpecular, this.keeps));
  }
  override indirectSpecular(builder: N): void {
    super.indirectSpecular(builder);
    builder.context.reflectedLight.indirectSpecular.mulAssign(this.keeps);
  }
}

/** A bush. Its leaves lie every way at once, so some always hold their wax to the sun and to the sky, and shine white: that makes a bush paler and greyer than its green. `wax` is how much of the light they send back so. */
export class BushLight extends LeafLight {
  constructor(sky: Sky, glow: N, private readonly wax: N) { super(sky, glow); }
  override direct(data: N, builder: N): void {
    (super.direct as (d: N, b: N) => void)(data, builder);
    const { lightDirection, lightColor, reflectedLight } = data, low = oneMinus(clamp(dot(lightDirection, positionViewDirection), 0, 1)); // the more across the light, the more they shine
    reflectedLight.directSpecular.addAssign(lightColor.mul(this.wax).mul(clamp(dot(normalView, lightDirection).mul(0.6).add(0.5), 0, 1)).mul(low.mul(low).mul(0.6).add(0.75)).div(Math.PI));
  }
  override indirectDiffuse(builder: N): void {
    super.indirectDiffuse(builder);
    builder.context.reflectedLight.indirectDiffuse.addAssign(this.sky.around(normalWorld).mul(this.wax).mul(1.4));
  }
}

/** A bird. `glow` is what its open wing lets through: a hawk between the eye and the sun is brown with a bright edge to its feathers, not a hole in the sky. */
export class FeatherLight extends LeafLight {
  override direct(data: N, builder: N): void {
    (super.direct as (d: N, b: N) => void)(data, builder);
    const { lightDirection, lightColor, reflectedLight } = data;
    reflectedLight.directDiffuse.addAssign(lightColor.mul(this.glow).mul(clamp(dot(normalView, lightDirection).negate(), 0, 1)).div(Math.PI));
  }
}

/** The ground. `keeps` is how much of a flat surface's shine it has: blades, litter and crumbs hide the bright low sky from each other, or every field would go grey toward the horizon. */
export class GroundLight extends THREE.PhysicalLightingModel {
  constructor(private readonly keeps: N) { super(); }
  override indirectSpecular(builder: N): void {
    super.indirectSpecular(builder);
    builder.context.reflectedLight.indirectSpecular.mulAssign(this.keeps);
    builder.context.reflectedLight.directSpecular.mulAssign(this.keeps);
  }
}

/** Streets and squares. Dry stone and tar are rough down to the grain, and seen from low down each grain hides the lit side of the next: only what is wet or worn smooth throws a low sun, and the glare of the sky about it, on whole. (As if polished, Rome's squares were white against the sun, five times as light as from the side.) */
export const trodden = (rough: N): GroundLight => new GroundLight(mix(float(1), float(0.3), smoothstep(0.12, 0.4, rough)));

/** A tree's or a bush's crown. `front` and `back` are how much of the sun gets to the side facing it, and through to the other. */
export class CrownLight extends LeafLight {
  constructor(sky: Sky, private readonly own: N, glow: N, private readonly gloss: N, private readonly front: N = float(1), private readonly back: N = float(1)) { super(sky, glow); }
  override direct(data: N, builder: N): void {
    void builder;
    const { lightDirection, lightColor, reflectedLight } = data;
    const from = dot(normalView, lightDirection), toward = clamp(dot(positionViewDirection, lightDirection.negate()), 0, 1);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(clamp(from, 0, 1)).mul(this.front).mul(this.own).mul(SUNLIT / Math.PI));
    // a leaf's wax, held low: these normals are the crown's more than the leaf's
    const half = normalize(lightDirection.add(positionViewDirection)), shine = pow(clamp(dot(normalView, half), 0, 1), 18).mul(this.gloss).mul(0.030);
    reflectedLight.directSpecular.addAssign(lightColor.mul(shine).mul(this.front).mul(clamp(from.mul(3), 0, 1)));
    // through it: from every leaf turned away from the sun, and most toward an eye that looks into it
    const behind = clamp(from.mul(-0.6).add(0.5), 0, 1).add(pow(toward, 4).mul(0.6));
    reflectedLight.directDiffuse.addAssign(lightColor.mul(this.glow).mul(this.back).mul(behind).mul(SUNLIT / Math.PI));
  }
}
