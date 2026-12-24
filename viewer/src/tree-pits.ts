// The earth in the square that a street tree stands in: the same scanned soil as lies on open ground, trodden and heaped a little against
// the trunk, with single fallen leaves on it.
import { If, abs, cos, dot, float, floor, fract, length, max, min, mix, oneMinus, sin, smoothstep, step, texture, vec2, vec3 } from './nodes';
import type { Floor } from './floor';
import { noiseTexture } from './noise';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const hash = (q: N): N => fract(sin(vec2(dot(q, vec2(127.1, 311.7)), dot(q, vec2(269.5, 183.3)))).mul(vec2(43758.5, 22578.1)));
/** leaves that fell this autumn, and those trodden since the one before */
const FRESH = [0.30, 0.185, 0.060], OLD = [0.135, 0.088, 0.050], PALE = [0.27, 0.215, 0.140];

/**
 * `q`: metres from the trunk, along the square's sides; `xz` the same place in the world, `gx`, `gy` how that changes from pixel to pixel; `ray`: from the eye, a
 * unit long; `grime`: 0 to 1, how much of the soil's red the street's dust has taken. Gives its colour, which way it leans in the world, how rough it is.
 */
export function pitSoil(lying: Floor | null, q: N, xz: N, gx: N, gy: N, ray: N, seed: N, grime = 0.35): { col: N; lean: N; rough: N } {
  const n1 = texture(noiseTexture(), xz.div(0.83)).toVar(), n2 = texture(noiseTexture(), xz.div(3.1).add(seed.mul(3))).toVar(), r = length(q).toVar();
  const col = mix(vec3(0.052, 0.039, 0.027), vec3(0.108, 0.083, 0.058), n1.g.mul(0.45).add(n2.r.mul(0.55))).toVar(), lean = vec2(0).toVar(), rough = float(0.96).toVar();
  const near = min(dot(gx, gx), dot(gy, gy)).max(1e-9).sqrt().toVar(), shows = smoothstep(0.012, 0.003, near).toVar();
  if (lying) If(near.lessThan(0.02).and(lying.lies(float(0)).greaterThan(0.5)), () => {
    const g = lying.read(float(0), xz, gx, gy, ray);
    col.assign(mix(col, vec3(0.088, 0.068, 0.047).mul(n2.r.mul(0.7).add(0.62)).mul(g.tint), smoothstep(0.02, 0.012, near)).mul(mix(vec3(0.42, 0.46, 0.55), vec3(1), g.lit)));
    lean.assign(g.lean.mul(shows));
    rough.assign(g.rough);
  });
  col.assign(mix(col, vec3(col.dot(vec3(0.3, 0.6, 0.1))).mul(vec3(1.10, 1, 0.88)), grime));
  col.mulAssign(mix(float(0.55), float(1), smoothstep(0.12, 0.42, r))); // it is dark and damp about the foot
  If(shows.greaterThan(0.01), () => {
    for (let k = 0; k < 3; k++) {
      const c = 0.082 + 0.017 * k, a = k * 1.1 + 0.4, p = vec2(xz.x.mul(Math.cos(a)).sub(xz.y.mul(Math.sin(a))), xz.x.mul(Math.sin(a)).add(xz.y.mul(Math.cos(a)))).div(c).add(k * 17.3).toVar(), id = floor(p).toVar();
      const h = hash(id).toVar(), w = hash(id.add(31.7)).toVar(), at = fract(p).sub(0.5).sub(h.sub(0.5).mul(0.34)).toVar(), t = w.x.mul(6.283);
      const size = mix(float(0.20), float(0.33), w.y).toVar(), along = at.x.mul(cos(t)).add(at.y.mul(sin(t))).div(size).toVar(), over = at.y.mul(cos(t)).sub(at.x.mul(sin(t))).div(size).add(along.mul(along).mul(h.x.sub(0.5)).mul(0.5)).toVar();
      // more of them lie where the wind has pushed them together
      const there = step(h.y, smoothstep(0.42, 0.66, n2.g).mul(0.34).add(0.09)).toVar(), half = oneMinus(along.mul(along)).max(0).mul(mix(float(0.62), float(0.40), smoothstep(-0.4, 1, along))).toVar();
      const lies = there.mul(smoothstep(0, 0.10, half.sub(abs(over)))).toVar(), under = there.mul(smoothstep(0.42, 0, max(abs(over).sub(half), abs(along).sub(1)))).mul(oneMinus(lies));
      const rib = smoothstep(0.07, 0.02, abs(over)), side = smoothstep(0.35, 0.5, abs(fract(abs(over).sub(along).mul(3.4)).sub(0.5))).mul(0.16);
      const hue = mix(mix(vec3(...(OLD as [number, number, number])), vec3(...(PALE as [number, number, number])), smoothstep(0.45, 0.7, w.x)), vec3(...(FRESH as [number, number, number])), step(0.78, fract(w.y.mul(7.3)))).mul(w.x.mul(0.5).add(0.72));
      col.mulAssign(oneMinus(under.mul(0.45).mul(shows)));
      col.assign(mix(col, hue.mul(oneMinus(side)).mul(rib.mul(0.22).add(1)).mul(oneMinus(smoothstep(0.6, 1, abs(along)).mul(0.2))), lies.mul(shows)));
      const fold = over.sign().mul(w.y.mul(0.5).add(0.12)), way = vec2(sin(t.add(-a)).negate(), cos(t.add(-a)));
      lean.assign(mix(lean, way.mul(fold), lies.mul(shows)));
      rough.assign(mix(rough, float(0.72), lies.mul(shows)));
    }
  });
  return { col, lean, rough };
}
