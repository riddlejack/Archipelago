// What grows on rock: moss where it rains most days, on ledges and in seams first, thinning out over the open face. photocopy/stones.py says how much;
// the moss itself is a surface of the library like any stone (library/make/growth.py).
import { If, abs, dot, float, max, mix, smoothstep, texture, vec2, vec3 } from './nodes';
import type { Grain, Spot } from './grain';
import { noiseTexture } from './noise';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface CoatDoc {
  /** what it is, among the world's `materials` */
  kind: string;
  /** 0 bare to 1, half of a wall under it */
  much: number;
  /** two colours it runs between, linear: where it is wet and where it dries */
  colours: [[number, number, number], [number, number, number]];
}

export interface Coat { on: N; colour: N; grad: N; open: N }

/** The coat at `p` on a face that looks towards `n` once all its relief is in it, `face` being the wall as a whole, where the stone lies as `open` as this,
 *  and `moved` where its relief has put it (grain.ts).
 *  `foot` is the metres a pixel covers, `dx` and `dy` the steps to the next pixels. */
export function coat(d: CoatDoc, G: Grain, p: N, n: N, face: N, moved: Pick<Spot, 'p2' | 'n2' | 's2' | 'd2'>, open: N, dx: N, dy: N, foot: N): Coat {
  // where it grows is read along the wall and up it, or from above, whichever it is
  const flat = smoothstep(0.55, 0.8, abs(face.y)), side = max(abs(face.x), abs(face.z)), uv = mix(vec2(mix(p.z, p.x, smoothstep(0.35, 0.65, abs(face.z).div(max(side.add(0.001).mul(1.4), 0.1)))), p.y), p.xz, flat).toVar();
  const at = (m: number, s = 0) => texture(noiseTexture(), uv.div(m).add(s));
  const field = at(83), mid = at(17, 0.31), low = at(3.1, 0.67), fine = at(0.43, 0.13);
  const sits = n.y.sub(face.y).mul(0.75).add(face.y.mul(0.8)).toVar(), seam = smoothstep(0.75, 0.25, open).mul(0.14);
  const s = float(d.much).mul(0.53).sub(0.07).add(sits.mul(0.6)).add(seam).add(field.r.sub(0.5).mul(0.6)).add(mid.g.sub(0.5).mul(0.45)).add(low.r.sub(0.5).mul(0.4)).add(fine.g.sub(0.5).mul(0.22));
  const soft = max(foot.mul(0.25), 0.03).min(0.2).toVar(), on = smoothstep(float(0.5).sub(soft), float(0.5).add(soft), s).mul(smoothstep(-0.55, -0.15, n.y)).toVar();
  const dry = smoothstep(0.32, 0.82, field.g.mul(0.5).add(mid.r.mul(0.5)).add(sits.mul(0.25)));
  const colour = mix(vec3(...d.colours[0]), vec3(...d.colours[1]), dry).mul(low.g.mul(0.5).add(0.75)).mul(at(9.7, 0.53).b.mul(0.7).add(0.65)).toVar(), grad = vec3(0).toVar(), lies = float(1).toVar();
  If(on.greaterThan(0.01), () => {
    const m = G.lay({ p, n: face, loose: true, ...moved }, dx, dy, foot, float(0), null);
    colour.mulAssign(m.tint);
    grad.assign(m.grad.sub(face.mul(dot(m.grad, face))));
    lies.assign(m.open);
  });
  return { on, colour, grad, open: lies };
}
