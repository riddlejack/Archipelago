// The light thrown back onto a face by the ground and the sea in front of it (round two, item 3: how the rocks are lit). At his minute (14:21:33, the sun at 341.6 degrees and 51.3 high) the cliff's face, which looks
// south-south-west, is in its own shade; what makes it gold in his photograph is the sunlit beach below it and the
// bright sky, and its shadow lies seaward across the beach, so the face sees shaded sand near its foot and sunlit
// sand beyond. Exported for the stacks (stacks.ts has groundBounce, the same irradiance with the sea all round and a
// fall-off with height; this is it with the shadow's footprint and the shore's two albedos, and reduces to it with
// `near` and `far` 0 and no fall-off).
//
// A face element at height h over the ground, its normal at angle a above the horizontal in the profile plane (the
// vertical plane through the ground's seaward direction), sees the ground point d metres out at the angle
// phi = atan(h / d) below the horizontal. The share of its view a strip of ground from d1 to d2 takes (the 2D
// configuration factor of an infinite strip: Hottel's crossed strings, as in Modest, Radiative Heat Transfer,
// chapter 4) is F = (sin b2 - sin b1) / 2, b = -phi - a the strip's edge's angle from the normal, each clamped to
// the element's own half of the world. The light it receives from a Lambertian ground of albedo r lit by the sun's
// irradiance E on the level is r E F; in three's units (a light's intensity I gives radiance albedo I cos / pi)
// the face's own radiance is albedo / pi times that, which is what is returned (times the face's albedo outside).
//   E_back = E_sun_level x (r_sand x F(near, far) + r_sea x F(far, infinity))
// near: where sunlit ground begins (the cast shadow's edge, or past the talus that hides the beach's near part);
// far: where the dry beach gives way to wet sand and the sea.
import { Color, type Vector3 } from 'three/webgpu';
import { max, normalize, select, sign, sqrt, uniform, vec2, vec3 } from 'three/tsl';
import type { IslandContext, TslNode } from '../../types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface StripBounce {
  /** World normal of the face (a vec3 node). */
  normal: TslNode;
  /** The ground's seaward direction in front of the face, world (x, z) (a vec2 node). */
  seaward: TslNode;
  /** Metres over the ground in front (a float node, at least a few centimetres). */
  height: TslNode;
  /** Metres out (along `seaward`) where the sunlit ground begins and where it ends and the sea begins. */
  near: TslNode;
  far: TslNode;
  /** Linear albedos: the sunlit ground (dry sand), and the sea beyond it. */
  ground: Color | TslNode;
  sea: Color | TslNode;
}

const node = (c: Color | TslNode): N => (c instanceof Color ? vec3(c.r, c.g, c.b) : c);

/** The irradiance the sunlit ground and sea throw back onto a face, over pi (multiply by the face's albedo and add
 *  as emission). Reads the sun from ctx every frame. */
export function stripBounce(ctx: IslandContext, o: StripBounce): TslNode {
  const sun = uniform(new Color(1, 1, 1));
  const update = (): void => {
    const lift = Math.max(0, (ctx.sunDirection as Vector3).y);
    sun.value.copy(ctx.sun.color).multiplyScalar((ctx.sun.intensity * lift) / Math.PI);
  };
  update();
  ctx.onFrame(update);
  const n: N = normalize(o.normal);
  const sea2: N = normalize(o.seaward.add(vec2(1e-5, 0)));
  // the normal in the profile plane: its seaward and its upward parts, and how much of it lies in that plane
  const nh: N = n.x.mul(sea2.x).add(n.z.mul(sea2.y));
  const ny: N = n.y;
  const inPlane: N = sqrt(nh.mul(nh).add(ny.mul(ny))).max(1e-4);
  const ca: N = nh.div(inPlane);
  const sa: N = ny.div(inPlane);
  const h: N = max(o.height, 0.05);
  /** sin of the clamped angle from the normal to the ground d metres out. */
  const sinB = (d: N): N => {
    const r: N = sqrt(h.mul(h).add(d.mul(d)));
    const sp: N = h.div(r); // sin phi
    const cp: N = d.div(r); // cos phi
    // phi + a: its sine and cosine
    const s2: N = sp.mul(ca).add(cp.mul(sa));
    const c2: N = cp.mul(ca).sub(sp.mul(sa));
    // b = -(phi + a); clamped to the element's half: past it the ground is behind the element
    return select(c2.lessThan(0), sign(s2).negate(), s2.negate());
  };
  // F(d, infinity): the far end is the horizon, b = -a
  const sinInf: N = sa.negate();
  const near: N = max(o.near, 0);
  const far: N = max(o.far, near);
  const Fsand: N = max(sinB(far).sub(sinB(near)), 0).mul(0.5).mul(inPlane);
  const Fsea: N = max(sinInf.sub(sinB(far)), 0).mul(0.5).mul(inPlane);
  return (sun as N).mul(node(o.ground).mul(Fsand).add(node(o.sea).mul(Fsea)));
}
