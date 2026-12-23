// Rock from a mile off to touching it. What was measured of a wall ends at some size, its own pixel: from there on this is the kind of rock
// that the geology of the place says, out of the library (library/make/stone.py): some metres of wall, drawn larger than life from afar; a block, a
// metre or two of it; and the skin, half a millimetre a pixel. Each comes in once a fair part of it can be made out.
import {
  If, abs, atan, cos, cross, dFdx, dFdy, dot, float, floor, fract, length, log2, max, mix, mod, normalize, select, sign, sin, smoothstep, step, texture, vec2, vec3,
} from './nodes';
import { noiseTexture } from './noise';
import { chance, dice } from './pick';
import type { Surfaces } from './materials';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Directions a wall can be read along, over half a turn. */
const WAYS = 8;
const GREAT = 5.3, FAR = 70; // from afar the greatest square is drawn so many times too large, or till it covers so many metres

/** Where a point is and which way it looks, on the wall as it was measured, which way the mesh faces there (`g`, else `n`), and where it is and looks once
 *  the greater relief has moved it (`p2`, `n2`). */
export interface Spot { p: N; n: N; g?: N; p2?: N; n2?: N }

/** One way of looking at a wall: `T` runs along the picture, `B` up it. */
interface Side { w: N; T: N; B: N; uv: N }
const along = (q: Side, d: N) => vec2(dot(d, q.T), dot(d, q.B).negate());
/** One of them for this pixel in this frame, by their weights (pick.ts). */
function one(sides: Side[]): Side[] {
  const r = dice(2), x = r.lessThan(sides[0].w).toVar(), y = r.lessThan(sides[0].w.add(sides[1].w)).toVar();
  const of = (f: (q: Side) => N) => select(x, f(sides[0]), select(y, f(sides[1]), f(sides[2]))).toVar();
  return [{ w: float(1), T: of((q) => q.T), B: of((q) => q.B), uv: of((q) => q.uv) }];
}

export interface Laid { tint: N; /** slope of the face in the world's axes, to be taken from its normal */ grad: N; open: N; rough: N }

export class Grain {
  /** the sizes it is laid in, coarse to fine: which layer, and the metres a square covers */
  private readonly steps: { layer: number; metres: number; depth: number }[];
  private readonly turns: boolean;

  constructor(readonly set: Surfaces, id: string) {
    const k = set.at(id), it = set.list.find((q) => q.id === id)!, by = Math.min(GREAT, FAR / set.metres[k]);
    this.turns = !!it.turns;
    this.steps = it.sizes.map((_, i) => ({ layer: k + i, metres: set.metres[k + i], depth: set.depth[k + i] }));
    this.steps.unshift({ layer: k, metres: this.steps[0].metres * by, depth: this.steps[0].depth * by });
    this.rough = set.rough[k];
  }
  readonly rough: number;

  /** How much each size shows where a pixel covers `foot` metres: it comes in once a fair part of it can be made out, and the one
   *  drawn larger than life goes again as the wall itself comes. */
  private shows(foot: N): N[] {
    const [a, ...rest] = this.steps.map((s) => smoothstep(s.metres / 110, s.metres / 420, foot)), next = this.steps[1].metres;
    return [a.mul(smoothstep(next / 700, next / 160, foot)), ...rest];
  }

  /** From which sides point `p` of a face that looks towards `n` is dressed: two directions along a wall and one from above, with how much of each. */
  private sides(p: N, n: N): Side[] {
    const rag = texture(noiseTexture(), vec2(p.x.add(p.y.mul(0.6)), p.z.sub(p.y.mul(0.8))).div(7.3)).level(1).b.sub(0.5).toVar();
    const top = smoothstep(0.62, 0.76, abs(n.y).add(rag.mul(0.25))).toVar();
    const f = fract(atan(n.z, n.x.add(1e-5)).div(Math.PI).add(1.5)).mul(WAYS).add(rag.mul(0.5)).toVar(), k = floor(f), t = smoothstep(0.42, 0.58, fract(f)).toVar();
    const walls = [0, 1].map((i) => {
      const m = mod(k.add(i), WAYS).toVar(), a = m.mul(Math.PI / WAYS), T = vec3(cos(a), 0, sin(a)).toVar();
      return { w: (i ? t : float(1).sub(t)).mul(float(1).sub(top)).toVar(), T, B: vec3(0, 1, 0), uv: vec2(dot(p, T).add(m.mul(17.3)), p.y.negate()).toVar() };
    });
    return [...walls, { w: top, T: vec3(1, 0, 0), B: vec3(0, 0, -1), uv: p.xz.toVar() }];
  }

  /** No two bays of a wall are alike: every few metres the square is laid from somewhere else. Both places, and how far over to the second. */
  private bays(uv: N, metres: number): { a: N; b: N; t: N } {
    const q = texture(noiseTexture(), uv.div(metres * 5.2)).level(0).r.mul(9).toVar(), i = floor(q), t = smoothstep(0.36, 0.64, fract(q)).toVar();
    const at = (k: N) => { const h = fract(sin(k.mul(vec2(127.1, 311.7))).mul(43.7585)); return this.turns ? h : vec2(h.x, 0); };
    return { a: at(i).toVar(), b: at(i.add(1)).toVar(), t };
  }

  /** The rock at a point of the mesh. `dx`, `dy` are its steps to the next pixels, `known` the metres of the finest thing that was measured there (0 where
   *  nothing was), `sun` is toward the sun: the shade of its own cracks comes back in `lit`. */
  lay(at: Spot, dx: N, dy: N, foot: N, known: N, sun: N | null): Laid & { lit: N } {
    const tint = vec3(1).toVar(), grad = vec3(0).toVar(), open = float(1).toVar(), lit = float(1).toVar();
    const show = this.shows(foot).map((q) => q.toVar()), S = this.set;
    const pick = (q: Side[]) => (chance.on ? one(q) : q), wall = pick(this.sides(at.p, at.g ?? at.n));
    this.steps.forEach((s, i) => If(show[i].greaterThan(0.01), () => {
      // the skin lies on the ledges and in the cracks, and not on the wall as it was before it had any
      const skin = i === this.steps.length - 1 && at.p2, n = skin ? at.n2 : at.n;
      let sides = wall;
      if (skin) {
        dx = dFdx(at.p2).toVar();
        dy = dFdy(at.p2).toVar();
        // which side it is dressed from goes by how the ledge truly stands: by its smoothed normal alone the skin is drawn out on steep flanks
        const g = cross(dx, dy).toVar(), own = g.div(max(length(g), 1e-12)).toVar();
        sides = pick(this.sides(at.p2, normalize(at.n2.mul(0.35).add(own.mul(sign(dot(own, at.n2)))).add(1e-5))));
      }
      const c = vec3(0).toVar(), g = vec3(0).toVar(), o = float(0).toVar();
      // what is coarser than this was measured, and is taken out of it again
      const level = log2(max(known.mul(2.5).div(s.metres / 1024), 1)).toVar(), much = select(level.greaterThan(8.5), float(0), float(1)).toVar();
      If(much.greaterThan(0), () => {
        for (const q of sides) If(q.w.greaterThan(0.02), () => {
          const uv = q.uv.div(s.metres).toVar(), gx = along(q, dx).div(s.metres).toVar(), gy = along(q, dy).div(s.metres).toVar(), bay = this.bays(q.uv, s.metres);
          if (chance.on) bay.t.assign(step(dice(3), bay.t));
          const lay = (at: N, w: N) => If(w.greaterThan(0.02), () => {
            const r = S.read(s.layer, uv.add(at), gx, gy), slope = r.slope.toVar(), col = r.tint.toVar(), op = r.open.toVar();
            If(known.greaterThan(0), () => {
              const b = S.broad(s.layer, uv.add(at), level);
              col.assign(col.div(max(b.tint, 0.05)));
              slope.subAssign(b.slope);
            });
            c.addAssign(col.mul(w));
            g.addAssign(q.T.mul(slope.x).add(q.B.mul(slope.y)).mul(w));
            o.addAssign(op.mul(w));
          });
          lay(bay.a, q.w.mul(float(1).sub(bay.t)));
          lay(bay.b, q.w.mul(bay.t));
          if (sun && i > 0) If(q.w.greaterThan(0.5).and(foot.lessThan(s.metres / 260)).and(foot.greaterThan(i < this.steps.length - 1 ? s.metres / 2600 : 0)), () => {
            const L = vec3(dot(sun, q.T), dot(sun, q.B), dot(sun, n));
            If(L.z.greaterThan(0), () => {
              const fine = max(log2(max(foot.div(s.metres / 1024), 1)), 0.5);
              const shade = S.shadow(s.layer, uv.add(select(bay.t.lessThan(0.5), bay.a, bay.b)), L, fine, float(s.metres));
              lit.mulAssign(mix(float(1), shade, show[i].mul(smoothstep(s.metres / 260, s.metres / 420, foot))));
            });
          });
        });
        // once its own pixels are palms wide it is a blur, and only a hint of it stays under what is finer
        const w = show[i].mul(i === 0 ? 0.8 : 1).mul(i < this.steps.length - 1 ? smoothstep(s.metres / 9000, s.metres / 2400, foot).mul(0.7).add(0.3) : 1).toVar();
        tint.mulAssign(mix(vec3(1), c, w));
        grad.addAssign(g.mul(w));
        open.mulAssign(mix(float(1), smoothstep(0.02, 0.62, o).mul(0.75).add(0.25), w));
      });
    }));
    // a face that has already turned from the survey's by a lot is not turned as much again
    grad.divAssign(max(dot(grad, grad).mul(0.12).add(1), 1));
    return { tint, grad, open, rough: float(this.rough).sub(smoothstep(1, 1.6, tint.g).mul(0.05)), lit };
  }

  /** Where a corner of a mesh that faces `face` goes, its neighbours being `gap` metres off: moved by the ledges and blocks alone, which way the face looks there, and
   *  how far the skin lifts it from that. Nothing that is coarser than what was measured (`known`), and `much` of it all. */
  lift(p: N, n: N, face: N, foot: N, gap: N, known: N, much: N): { p2: N; n2: N; skin: N } {
    const show = this.shows(foot).map((q) => q.toVar()), p2 = vec3(p).toVar(), n2 = vec3(n).toVar(), skin = float(0).toVar();
    const last = this.steps.length - 1, wall = this.sides(p, face);
    this.steps.forEach((s, i) => i > 0 && If(show[i].greaterThan(0.01), () => {
      const sides = i < last ? wall : this.sides(p2, n2), h = float(0).toVar(), g = vec3(0).toVar();
      const level = max(log2(max(gap.div(s.metres / 1024), 1)), 0).toVar(), coarse = log2(max(known.mul(2.5).div(s.metres / 1024), 1)).toVar();
      for (const q of sides) If(q.w.greaterThan(0.02), () => {
        const uv = q.uv.div(s.metres).toVar(), bay = this.bays(q.uv, s.metres);
        const one = (at: N, w: N) => If(w.greaterThan(0.02), () => {
          const z = this.set.height(s.layer, uv.add(at), level).toVar();
          If(known.greaterThan(0), () => { z.subAssign(this.set.height(s.layer, uv.add(at), max(coarse, level))); });
          h.addAssign(z.mul(w));
          if (i < last) {
            const b = this.set.broad(s.layer, uv.add(at), max(level, 3)).slope;
            g.addAssign(q.T.mul(b.x).add(q.B.mul(b.y)).mul(w));
          }
        });
        one(bay.a, q.w.mul(float(1).sub(bay.t)));
        one(bay.b, q.w.mul(bay.t));
      });
      if (i < last) {
        const by = show[i].mul(much).mul(select(known.greaterThan(0), float(0.3), float(1))).toVar();
        p2.addAssign(n.mul(h.mul(show[i]).mul(much)));
        n2.assign(normalize(n2.sub(g.sub(n.mul(dot(g, n))).mul(by))));
      } else skin.assign(h.mul(show[i]).mul(much));
    }));
    return { p2, n2, skin };
  }

  /** The deepest and highest it may stand, metres. */
  get most(): number { return this.steps.slice(1).reduce((s, q) => s + q.depth, 0) * 0.7; }
}
