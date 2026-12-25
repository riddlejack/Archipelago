// What years outdoors do to things people make: a post box, a hydrant, a barrow, a shelter. A thing of one even color with a clean edge is a toy, however well it is
// shaped. Paint goes pale where the sun stands on it, dust lies on what faces up, the street splashes the foot, rain draws its runs down the sides, thick paint on
// cast iron is lumpy and lets go in chips with rust under them; boards have a grain, gray where they are bare. Worked out in the shader from the shared noise, by where
// on the thing one looks, for whatever is near enough to see it, so it costs nothing to load and next to nothing in the street.
import { If, abs, clamp, dot, float, fract, max, mix, normalize, oneMinus, select, smoothstep, step, texture, vec2, vec3 } from './nodes';
import { noiseTexture } from './noise';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** What a thing's piece is of, beside its color: told in the whole part of its metalness (props.ts `Kit`). */
export const SKIN = { /** nothing told: painted metal in the street, and clean in somebody's hand */ plain: 0, /** painted cast iron */ iron: 1, /** boards, their grain along x, y or z */ boardX: 2, boardY: 3, boardZ: 4, cloth: 5, /** not to be touched: glass, lamps, fruit */ clean: 6, paint: 7, /** a vehicle that somebody keeps: sprayed smooth, and washed now and then */ coach: 8 };

/** Beyond this many metres nobody sees any of it. */
const SEEN = 34;

/** `p` and `n` as the thing itself has them, metres from its foot; `own` tells one from the next; `skin` one of SKIN. Changes `col` and `rough`, and returns the lie of the surface. */
export function worn(p: N, n: N, own: N, skin: N, dist: N, col: N, rough: N): N {
  const out = vec3(n).toVar();
  If(dist.lessThan(SEEN).and(abs(skin.sub(6)).greaterThan(0.5)), () => {
    const washed = step(7.5, skin).toVar(), near = smoothstep(SEEN, SEEN * 0.55, dist).mul(mix(float(1), float(0.16), washed)).toVar(), a = abs(n).toVar(), top = step(0.7, a.y).toVar(), side = step(a.z, a.x).mul(oneMinus(top)).toVar();
    const U = mix(vec3(1, 0, 0), vec3(0, 0, 1), side).toVar(), V = mix(vec3(0, 1, 0), vec3(0, 0, 1), top).toVar(), at = vec2(dot(p, U), dot(p, V)).add(side.mul(3.7)).toVar(), o = own.mul(0.137).toVar();
    const is = (k: number): N => step(abs(skin.sub(k)), 0.5), iron = is(SKIN.iron).toVar(), cloth = is(SKIN.cloth).toVar(), board = step(1.5, skin).mul(step(skin, 4.5)).toVar();
    const slow = texture(noiseTexture(), at.div(1.9).add(o)).rgb.toVar(), mid = texture(noiseTexture(), at.div(0.37).add(o.mul(3))).rgb.toVar(), fine = texture(noiseTexture(), at.div(0.060).add(o.mul(7))).rgb.toVar();
    const run = texture(noiseTexture(), vec2(at.x.add(slow.r.mul(0.06)).div(0.47), at.y.div(5.1)).add(o.mul(5))).g.mul(oneMinus(top)).toVar(), low = smoothstep(0.75, 0.0, p.y).toVar(), up = smoothstep(0.35, 0.95, n.y).toVar();
    // boards: a grain drawn out along them, cracks that follow it, and the gray of bare wood in the weather
    const g = normalize(vec3(is(SKIN.boardX).add(1e-4), is(SKIN.boardY), is(SKIN.boardZ))).toVar(), along = dot(p, g), over = dot(p, vec3(1, 1, 1).sub(g)).toVar();
    const grain = texture(noiseTexture(), vec2(along.div(2.3), over.div(0.075)).add(o)).r.toVar(), fibre = texture(noiseTexture(), vec2(along.div(0.60), over.div(0.018)).add(o)).g.toVar(), crack = smoothstep(0.70, 0.80, texture(noiseTexture(), vec2(along.div(1.4), over.div(0.030)).add(o.mul(9))).b).toVar();
    const wood = vec3(grain.mul(0.55).add(fibre.mul(0.40)).add(0.53)).mul(oneMinus(crack.mul(0.45))), gray = dot(col, vec3(0.30, 0.59, 0.11));
    const said = mix(col, mix(col, vec3(1.02, 1.0, 0.95).mul(gray), slow.g.mul(0.55).add(up.mul(0.25))).mul(wood), board.mul(near)).toVar();
    // paint and cloth: paler here than there
    said.mulAssign(mix(float(1), slow.r.sub(0.5).mul(0.42).add(mid.g.sub(0.5).mul(0.20)).add(1), near));
    said.assign(mix(said, vec3(dot(said, vec3(0.30, 0.59, 0.11))).mul(1.25).add(0.012), slow.b.mul(0.16).add(up.mul(0.10)).mul(near)));
    said.mulAssign(mix(float(1), float(0.74), smoothstep(0.52, 0.90, run.mul(slow.b.mul(0.6).add(0.66))).mul(near).mul(oneMinus(cloth.mul(0.6)))));
    said.assign(mix(said, said.mul(0.34).add(vec3(0.026, 0.022, 0.017)), low.mul(mid.r.mul(0.7).add(slow.g.mul(0.5)).add(0.05)).clamp(0, 1).mul(0.72).mul(near).mul(oneMinus(cloth.mul(0.6)))));
    const dust = up.mul(mid.g.mul(0.6).add(slow.g.mul(0.5)).add(0.1)).mul(0.36).mul(near).toVar();
    said.assign(mix(said, vec3(0.215, 0.20, 0.175), dust));
    // cast iron under many coats of paint: chips down to the coat below, and in the oldest of them rust, which runs
    const kept = fract(own.mul(7.13)).mul(0.075).add(0.752).toVar(); // (some were painted this spring)
    const loose = mid.b.mul(0.50).add(fine.r.mul(0.27)).add(slow.g.mul(0.23)).add(low.mul(0.055)).toVar(), chip = smoothstep(kept, kept.add(0.018), loose).mul(iron).mul(near).toVar(), rust = smoothstep(kept.add(0.02), kept.add(0.05), loose).mul(chip).toVar();
    said.assign(mix(said, mix(said.mul(0.42).add(vec3(0.05, 0.045, 0.04)), mix(vec3(0.055, 0.022, 0.011), vec3(0.17, 0.066, 0.024), fine.g), rust), chip.mul(0.9)));
    said.assign(mix(said, vec3(0.13, 0.055, 0.024), smoothstep(0.66, 0.92, run.mul(0.45).add(loose.mul(0.55))).mul(iron).mul(0.26).mul(near)));
    col.assign(said);
    rough.assign(clamp(rough.add(mid.g.sub(0.5).mul(0.22).mul(near)).add(dust.mul(1.1)).add(chip.mul(0.35)).add(low.mul(0.2).mul(near)).add(board.mul(0.12)), 0.08, 1));
    // the lie of it: lumps of paint, the ridges of a grain, a weave
    const e = 0.0035, lump = (d: N): N => texture(noiseTexture(), at.add(d).div(0.060).add(o.mul(7))).r, close = smoothstep(9, 3, dist).toVar();
    const slope = vec2(lump(vec2(e, 0)).sub(fine.r), lump(vec2(0, e)).sub(fine.r)).mul(max(iron.mul(0.34), max(cloth.mul(0.55), board.mul(0.45)).add(0.12))).mul(close).mul(oneMinus(washed)).toVar();
    out.assign(normalize(n.sub(U.mul(slope.x)).sub(V.mul(slope.y))));
  });
  return select(dist.lessThan(SEEN), out, n);
}
