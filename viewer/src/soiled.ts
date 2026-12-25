// What rain and smoke have drawn on old stone. photocopy/soot.py tells every place on a great church or a castle how many metres it lies below the next ledge.
// Black stands under every string course and sill where no rain comes, in tongues that run down and give out, no two as long; what stands free is washed pale;
// lichen grays what faces the sky; and a mason's patch of new stone is still clean.
import { float, max, mix, oneMinus, smoothstep, texture, vec2, vec3 } from './nodes';
import { noiseTexture } from './noise';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** `u` along the wall and `v` up it, metres; `below` the ledge; `up` how far the face looks at the sky; `fresh` 1 on new stone; `much` how black it gets. */
export function soiled(u: N, v: N, below: N, up: N, fresh: N, much: N = float(1)): { tint: N; crust: N } {
  const lying = smoothstep(0.25, 0.7, up).toVar(), wide = texture(noiseTexture(), vec2(u.div(7.3), v.div(47)).add(0.31)).toVar(), thin = texture(noiseTexture(), vec2(u.div(1.37).add(wide.r.mul(0.35)), v.div(29)).add(0.57)).toVar();
  const rag = texture(noiseTexture(), vec2(u.div(0.61), v.div(1.7)).add(0.19)).r.toVar();
  const long = smoothstep(0.34, 0.80, wide.g.mul(0.55).add(thin.b.mul(0.45))).mul(6.5).add(thin.r.mul(1.1)).add(0.25).toVar();
  const crust = max(smoothstep(1, 0.12, below.add(rag.sub(0.5).mul(0.5)).div(long)).mul(thin.g.mul(0.75).add(0.42)).min(0.92), below.mul(-3.2).exp().mul(0.85)).mul(oneMinus(lying)).mul(much).toVar();
  const tint = vec3(mix(float(0.90), float(1.13), smoothstep(2.5, 11, below.add(wide.b.mul(5))))).mul(mix(vec3(1), vec3(1.15, 1.15, 1.14), fresh))
    .mul(mix(vec3(1), vec3(0.30, 0.285, 0.27), crust.mul(oneMinus(fresh.mul(0.45))))).mul(mix(vec3(1), vec3(0.58, 0.585, 0.53), lying.mul(rag.mul(0.5).add(0.5)))).toVar();
  return { tint, crust };
}

