// Wyoming island: the shafts, the sun's light in the air under the deck's holes (clouds.ts).
//
// Each hole lets a column of light down along the beam: round, soft-edged (exp(-d^2 / r^2) of the distance d from
// its axis), from the deck to the ground. What a camera sees of it is the air's own scattering along the view
// ray inside the column, and the air thins with height as exp(-up / H) (air.ts), so the sum along a ray
// C + s * view, s from s0 to s1, of
//     exp(-d(s)^2 / r^2) * exp(-up(s) / H)
// is a Gaussian in s and has a closed form (two error functions). Nothing is marched and nothing is drawn on the
// screen: a column stands in the world where its hole is, drifts with it, ends where the ray meets the ground,
// and is the same from the hill and from the orbit.
import * as TSL from 'three/tsl';
import type { DeckClouds } from './clouds';

/* eslint-disable @typescript-eslint/no-explicit-any */
const { dot, exp, float, max, min, select, sign, sqrt } = TSL as any;
type N = any;

/** erf, to 1e-4 (Winitzki). */
const erf = (x: N): N => {
  const x2 = x.mul(x);
  return sign(x).mul(sqrt(float(1).sub(exp(x2.negate().mul(x2.mul(0.147).add(1.2732)).div(x2.mul(0.147).add(1))))));
};

/**
 * The lit air along a view ray, in metres of air at the gate's density: from the camera C (real space) along the
 * unit `view` as far as `reach` metres (the ground, or the deck for a ray into the sky). H: the air's scale height.
 */
export function makeShafts(clouds: DeckClouds, C: N, H: N): (view: N, reach: N) => N {
  const deck = clouds.params.deck;
  const u = clouds.beam;
  return (view: N, reach: N): N => {
    const du = dot(view, u);
    // a ray along the beam itself stays inside a column for its whole length: held to a finite one
    const A2 = max(float(1).sub(du.mul(du)), 0.03);
    const iz = view.z.div(H);
    // the columns end at the deck: a camera above it sees them from where its ray comes down through it
    const s0 = min(select(C.z.greaterThan(deck), C.z.sub(deck).div(max(view.z.negate(), 1e-4)), float(0)), reach);
    const base = C.z.div(H).negate();
    let sum: N = float(0);
    for (let k = 0; k < clouds.count; k++) {
      const h = clouds.shafts.element(k);
      const w = C.sub(TSL.vec3(h.xy, 0));
      const wu = dot(w, u);
      const B = dot(w, view).sub(wu.mul(du));
      const d2 = max(dot(w, w).sub(wu.mul(wu)).sub(B.mul(B).div(A2)), 0);
      const sa = sqrt(A2.mul(h.z));
      const sc = B.add(iz.div(h.z.mul(2))).div(A2).negate();
      const E = d2.mul(h.z).negate().add(B.mul(iz).add(iz.mul(iz).div(h.z.mul(4))).div(A2)).add(base);
      const part = erf(sa.mul(reach.sub(sc))).sub(erf(sa.mul(s0.sub(sc))));
      sum = sum.add(exp(min(E, 30)).mul(h.w).mul(part).mul(0.8862).div(sa));
    }
    return sum;
  };
}
