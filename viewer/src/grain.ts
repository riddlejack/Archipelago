// Rock from a mile off to touching it. What was measured of a wall ends at some size, its own pixel: from there on this is the kind of rock
// that the geology of the place says, out of the library (library/make/stone.py): some metres of wall, drawn larger than life from afar; a block, a
// metre or two of it; and the skin, half a millimetre a pixel. Each comes in once a fair part of it can be made out.
import {
  If, abs, atan, clamp, cos, cross, dFdx, dFdy, dot, exp, float, floor, fract, length, log2, max, min, mix, mod, normalize, select, sign, sin, smoothstep, step, texture, uniform, vec2, vec3, vec4,
} from './nodes';
import { Vector3 } from 'three/webgpu';
import { noiseTexture } from './noise';
import type { Nature } from './body';
import { chance, dice } from './pick';
import { PATCH, PIECE, SWAY, type Broad } from './bulge';
import type { Layer, Surfaces } from './materials';
import { SIDE } from './surface-sums';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Metres from the eye at which the true relief of a wall is gone, and to which it is whole (near-face.ts). */
export const REACH = 26, WHOLE = 9;

/** So much of the sun comes round into the shade of a crack from the rock about it. */
const THROWN = 0.15;

/** A picture laid on a face that looks further aside than this (a cosine) is pulled out long: that face is dressed by itself. */
const SQUARE = 0.87;
/** How much of the true relief of its cliff-sized forms a photographed wall has. */
const PLAIN = 0.4;

/** A photo shows the colour of a wall to the width of a hand, but says little of its shape: so much of the ledges of such rock is shown on what only photos measured (as light and shade: pushed out as well, they fold over the wall's own and stand there as shards). */
const LEDGES = 0.6;

/** Three numbers from 0 to 1 for a pair of whole ones, the same on every machine (bulge.ts does it too): a sine is not. */
const chaos = (k: N): N => {
  const p = fract(vec3(k.x, k.y, k.x).mul(vec3(0.1031, 0.103, 0.0973))).toVar();
  p.addAssign(dot(p, p.yxz.add(33.33)));
  return fract(p.xxy.add(p.yzz).mul(p.zyx));
};

/** Directions a wall can be read along, over half a turn. */
const WAYS = 8;
const GREAT = 5.3, FAR = 70; // from afar the greatest square is drawn so many times too large, or till it covers so many metres

/** Where a point is and which way it looks, on the wall as it was measured, which way the mesh faces there (`g`, else `n`; `b` with its big forms in it), and where it is and looks once
 *  the greater relief has moved it (`p2`, `n2`). */
export interface Spot { p: N; n: N; g?: N; b?: N; p2?: N; n2?: N; /** which way the moved mesh truly stands, all its relief in it and smooth from corner to corner */ s2?: N; /** steps of `p2` to the next pixels, which cannot be asked for inside a branch */ d2?: [N, N];
  /** where it was before its big forms moved it (bulge.ts), which way it faced, and the steps to the next pixels there: the broadest size is read from
   *  there, the forms being its own. All that is finer lies on the wall as it now stands, or it would be pulled out long on their flanks */ was?: { p: N; g: N; dx: N; dy: N; /** how much of it still holds here */ held?: N | null };
  /** it lies on the wall and is no part of it: every size goes by how the face truly stands */ loose?: boolean;
  /** what is known of it is known from photos (`LEDGES`) */ photo?: boolean;
  /** open ground, at any slant: dressed from a side that leans back with it, or the great sizes are combed out downhill */ ground?: boolean;
  /** how far its beds and joints are drawn already (body.ts), 0 to 1: then only what is finer is wanted, the same whichever way it lies */ built?: N }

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

/** How long a piece of a course is in the small sizes, in squares. Those have one square each, and joints cut what is in it off after a step or two: every piece starts at a height of
 *  its own, or the same block comes round at the same level again and again. */
const SHORT = 0.72;

/** Whichever of a wall's three square ways `v` is nearest to: out of it, along it, or up and down. A step in the true relief is a row of thin triangles that each lean a little their own
 *  way, and each dressed from its own side they were a strip of upright fibres. */
function squared(face: N, v: N): N {
  const U = normalize(select(abs(face.y).lessThan(0.9), vec3(face.z, 0, face.x.negate()), vec3(1, 0, 0))).toVar(), W = cross(face, U).toVar();
  const a = dot(v, face).toVar(), b = dot(v, U).toVar(), c = dot(v, W).toVar(), A = abs(a), B = abs(b).toVar(), C = abs(c).toVar();
  // (what leans no more than halfway is laid on from in front, for that is where it is looked at from)
  return select(A.mul(1.7).greaterThan(max(B, C)), face.mul(sign(a)), select(B.greaterThan(C), U.mul(sign(b)), W.mul(sign(c))));
}

export class Grain {
  /** the sizes it is laid in, coarse to fine: which layer, and the metres a square covers */
  private readonly steps: { layer: number; other?: number; metres: number; depth: number }[];
  private readonly turns: boolean;
  private readonly stain?: readonly [number, number, number];
  /** what it is made of shows close by: bands and pale veins that run on through the rock (gneiss has both, granite the veins), and crusts of lichen */
  private readonly bands: number;
  private readonly veins: boolean;

  /** `lie` is which way the top of a bed looks, where they don't lie level. */
  constructor(readonly set: Surfaces, id: string, private readonly lie?: readonly [number, number, number], /** what this rock is like inside, where that is known (body.ts) */ readonly nature?: Nature, /** toward the sun, for the shade its beds throw */ readonly sun: N | null = null) {
    const k = set.at(id), it = set.list.find((q) => q.id === id)!, by = Math.min(GREAT, FAR / set.metres[k]);
    this.turns = !!it.turns;
    this.stain = it.stain;
    this.bands = id === 'gneiss' ? 1 : 0;
    this.veins = id === 'gneiss' || id === 'granite';
    this.steps = it.sizes.map((_, i) => ({ layer: k + i, other: set.second.get(k + i), metres: set.metres[k + i], depth: set.depth[k + i] }));
    this.steps.unshift({ layer: k, other: set.second.get(k), metres: this.steps[0].metres * by, depth: this.steps[0].depth * by });
    this.rough = set.rough[k];
  }
  readonly rough: number;
  /** where it is looked at from, once there are walls that stand out near it */
  readonly eye = uniform(new Vector3(0, -1e6, 0));
  /** how much of its cracks and blocks a bed has: photographed walls have smooth beds beside rough ones (stone.ts `rough`) */
  beds: ((p: N) => N) | null = null;
  /** How far water has rubbed the wall smooth at a point (cliffs.ts), if it has anywhere. */
  worn: ((p: N) => N) | null = null;
  /** metres within which all rock in view is drawn again so finely that its relief is true (near-face.ts) */
  readonly reach = uniform(REACH);
  /** how much of the true relief there is at `p` */
  near(p: N): N { return smoothstep(this.reach, this.reach.mul(WHOLE / REACH), length(p.sub(this.eye))); }

  /** How much each size shows where a pixel covers `foot` metres: it comes in once a fair part of it can be made out, and the one
   *  drawn larger than life stays as its broad forms alone, those that are wider than what the wall itself has. */
  private shows(foot: N): N[] {
    // (each stays in till its marks are a pixel's breadth: let go while they were ten, the wall lay bare of all that is as large as a hand, and looked painted. The greatest gives way
    //  sooner, being larger than life)
    const [a, ...rest] = this.steps.map((s, i) => (i === 0 ? smoothstep(s.metres / 110, s.metres / 420, foot) : i === 1 ? smoothstep(s.metres / 28, s.metres / 160, foot) : smoothstep(s.metres / 36, s.metres / 150, foot)));
    return [a, ...rest];
  }

  /** Where on a sheet of noise `p` lies, for the ragged line between two pictures: seen from the one of three directions that a face looking towards `n` meets most squarely.
   *  Seen from a single slanting one, a slope that ran along it had fingers of one picture in the other, metres long and all aslant. (Layered rock keeps the one: its walls stand upright, and there it does no harm.) */
  frayed(p: N, n: N, one: N): N {
    if (!this.turns) return one;
    const A = vec3(2, -1, 2).div(3), B = vec3(2, 2, -1).div(3), C = vec3(-1, 2, 2).div(3), a = abs(dot(n, A)).toVar(), b = abs(dot(n, B)).toVar(), c = abs(dot(n, C)).toVar(), q = vec3(dot(p, A), dot(p, B), dot(p, C)).toVar();
    return select(a.greaterThanEqual(max(b, c)), q.yz, select(b.greaterThanEqual(c), q.zx, q.xy)).toVar();
  }

  /** From which sides point `p` of a face that looks towards `n` is dressed: two directions along a wall and one from above, with how much of each.
   *  With `roofs` what looks down at all is dressed from below: the little facets under a ledge look every way, and each dressed from its own side they were a row of splinters. With `slopes` the two along the wall lean back or over halfway where it does: from upright or level alone, grass and grit on a slope are combed out.
   *  `gently`: the two go over into one another that much more slowly. A picture may change along a line, but heights that did stood there as a slanting step of half a metre, torn and bare. */
  private sides(p: N, n: N, slopes: boolean | N = false, roofs = false, gently = 0): Side[] {
    const rag = texture(noiseTexture(), this.frayed(p, n, vec2(p.x.add(p.y.mul(0.6)), p.z.sub(p.y.mul(0.8)))).div(7.3)).level(1).b.sub(0.5).toVar();
    const level = (roofs ? abs(n.y).add(step(n.y, -0.3).mul(0.5)) : abs(n.y)).toVar();
    const flat = smoothstep(0.66, 0.72, level.add(rag.mul(0.25))), apart = smoothstep(0.9, 0.94, level.add(rag.mul(0.1))), some = typeof slopes !== 'boolean';
    const top = (some ? mix(flat, apart, slopes) : slopes ? apart : flat).toVar();
    const leans = slopes ? step(0.38, abs(n.y).add(rag.mul(0.25))).mul(sign(n.y)).mul(some ? slopes : 1).toVar() : null;
    const f = fract(atan(n.z, n.x.add(1e-5)).div(Math.PI).add(1.5)).mul(WAYS).add(rag.mul(0.5)).toVar(), k = floor(f), t = smoothstep(0.46 - gently, 0.54 + gently, fract(f)).toVar();
    const walls = [0, 1].map((i) => {
      const m = mod(k.add(i), WAYS).toVar(), a = m.mul(Math.PI / WAYS), T = vec3(cos(a), 0, sin(a)).toVar();
      const B = leans ? normalize(vec3(0, 1, 0).sub(vec3(T.z.negate(), 0, T.x).mul(step(0, dot(n.xz, vec2(T.z.negate(), T.x))).mul(2).sub(1)).mul(leans))).toVar() : vec3(0, 1, 0), q = this.along(T, B, leans);
      return { ...q, w: (i ? t : float(1).sub(t)).mul(float(1).sub(top)).toVar(), uv: vec2(dot(p, q.T).add(m.mul(17.3)), dot(p, q.B).negate()).toVar() };
    });
    let q = this.along(vec3(1, 0, 0), vec3(0, 0, -1));
    if (roofs && !this.lie && !this.turns) {
      // (the underside of a ledge is a bed laid bare: it has broken off in pieces that each have a grain of their own. Laid on in one sweep, the lines of beds in the square ran across it as in planed wood)
      const at = p.xz.add(vec2(rag, texture(noiseTexture(), p.xz.div(5.1)).level(0).g.sub(0.5)).mul(0.7)).div(0.62).toVar(), cell = floor(at.add(vec2(floor(at.y).mul(0.5), 0))).toVar();
      const turn = fract(sin(dot(cell, vec2(12.9898, 78.233))).mul(43758.5453)).mul(Math.PI * 2).toVar();
      q = { T: vec3(cos(turn), 0, sin(turn)).toVar(), B: vec3(sin(turn), 0, cos(turn).negate()).toVar() };
    }
    return [...walls, { ...q, w: top, uv: vec2(dot(p, q.T), dot(p, q.B).negate()).toVar() }];
  }

  /** The two ways of a plane turned so that `B` runs from bed to bed, as they come out in it. */
  private along(T: N, B: N, leans: N | null = null): { T: N; B: N } {
    if (!this.lie || this.turns) return { T, B };
    const b = vec3(...this.lie), q = vec2(dot(b, T), dot(b, B)).toVar(), u = q.div(max(length(q), 0.02)).toVar();
    // A plane that is itself a bed shows no edges of others. Where beds stand on end such a wall is a bare slab, and what marks it runs down it, a little aslant: cracks, runs of water and
    // the edges of what has slid off. Drawn by how the beds happen to cross it, level stripes went over it.
    const steep = this.lie[1] ** 2 < 0.3, slab = steep ? normalize(vec2(1, 0.22)) : vec2(0, 1);
    // (on a slope that turns this way and that they would run another way every few metres, like the rings in a knot of wood: there it all goes down the hill)
    const more = steep && leans ? abs(leans).mul(0.45) : float(0);
    u.assign(normalize(mix(slab.mul(step(0, dot(u, slab)).mul(2).sub(1)), u, smoothstep(more.add(steep ? 0.26 : 0.02), more.add(steep ? 0.46 : 0.08), length(q)))));
    return { T: T.mul(u.y).sub(B.mul(u.x)).toVar(), B: T.mul(u.x).add(B.mul(u.y)).toVar() };
  }

  /** No two bays of a wall are alike: each is laid from somewhere else in the square, and one without beds half the time upside down (`zw` are then -1); never as in a mirror, which an eye finds at once. A rock in
   *  beds has ragged bands, each less than a square high, that lie as the beds do, in pieces. Any other has patches with no order in them: bands would run along
   *  some slant of the square sooner or later, and show the same crack every few steps. Both places, and how far over to the second. A whole square
   *  more along it (`x` from 1 on) says that it is the kind's other one that is laid there (`which`). */
  private bays(uv: N, metres: number, small = false): { a: N; b: N; t: N } {
    const piece = small ? SHORT : PIECE;
    const wave = texture(noiseTexture(), uv.div(vec2(metres * (this.turns ? 5.2 : 9), metres * 5.2))).level(0);
    if (this.turns) {
      // (a square of the smaller sizes is not to be seen whole: its longest slab stood five times in a row)
      const q = uv.div(metres * (small ? 0.55 : PATCH)).add(wave.rg.sub(0.5).mul(1.6)).toVar(), c = floor(q).toVar(), near = vec3(9, 0, 0).toVar(), next = vec3(9, 0, 0).toVar();
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
        const k = c.add(vec2(x, y)).toVar(), h = chaos(k).toVar(), d = length(k.add(h.xy.mul(0.7).add(0.15)).sub(q)).toVar();
        If(d.lessThan(near.x), () => { next.assign(near); near.assign(vec3(d, k)); }).ElseIf(d.lessThan(next.x), () => { next.assign(vec3(d, k)); });
      }
      const at = (k: N) => { const h = chaos(k.add(71.5)).toVar(); return vec4(h.x.add(step(0.5, fract(h.z.mul(7)))), h.y, vec2(step(0.5, h.z).mul(2).sub(1))); };
      return { a: at(near.yz).toVar(), b: at(next.yz).toVar(), t: float(1).sub(smoothstep(0, small ? 0.2 : 0.09, next.x.sub(near.x))).mul(0.5).toVar() }; // (wide enough for a whole pebble, so that one of the two covers the other and neither is cut: `joined`)
    }
    // a band is cut across as well, and its pieces shoved along it: the beds run on from one to the next
    // (its edges lie nearly as level as the beds and its ends stand nearly upright, like joints: aslant, ledges of two pieces ran into one another in shreds)
    const q = uv.y.div(metres * 0.83).add(wave.r.mul(SWAY[0])).toVar(), i = floor(q).toVar(), f = q.sub(i).toVar();
    const r = (k: N) => uv.x.div(metres * piece).add(wave.g.mul(SWAY[1])).add(k.mul(0.381966));
    const x = r(i).toVar(), j = floor(x).toVar(), g = x.sub(j).toVar(), up = min(f, f.oneMinus()).mul(0.83).toVar(), over = min(g, g.oneMinus()).mul(piece).toVar();
    const at = (k: N, l: N) => { const h = chaos(vec2(k, l)).toVar(); return vec4(h.x.add(mod(l.add(step(0.5, chaos(vec2(k, 7.5)).z)), 2)), fract(k.mul(0.56984).add(small ? h.y : 0)), 1, 1); }; // (next to each other never from the same square)
    const k = i.add(step(0.5, f).mul(2).sub(1)).toVar(), beside = up.greaterThan(over).toVar();
    const b = at(select(beside, i, k), select(beside, j.add(step(0.5, g).mul(2).sub(1)), floor(r(k)))).toVar();
    return { a: at(i, j).toVar(), b, t: float(1).sub(smoothstep(0, small ? 0.13 : 0.05, min(up, over))).mul(0.5).toVar() };
  }

  /** Where two pieces meet the one that stands higher there covers the other, over a hand's width: height, colour and tilt go over together along one line that bends with their broad
   *  shapes. Told by every grain it would be a saw's edge, and told by nothing a ruled line. `foot` as a share of the square. */
  private joined(bay: { a: N; b: N; t: N }, s: { layer: number; other?: number }, uv: N, foot: N): void {
    If(bay.t.greaterThan(0), () => {
      const level = clamp(log2(max(foot.mul(1024), 1)), 5, 7).toVar(), at = (q: N) => this.set.height(this.which(s, q), uv.mul(q.zw).add(q.xy), level).div(this.set.fact(this.set.depth, this.which(s, q)));
      bay.t.assign(smoothstep(0.36, 0.64, bay.t.add(at(bay.b).sub(at(bay.a)).mul(1.1).clamp(-0.3, 0.3))));
    });
  }

  /** Crusts of lichen and paler, cleaner stone on a wall without beds, some hands to some metres wide. (Where water has blackened it is known from the shape of the whole wall, and comes with its colour:
   *  photocopy/weathered.py. Streaks made up here, with no brink to come from, stood side by side at even spaces down all of Half Dome.) */
  private weathered(now: Side[], dx: N, dy: N): N {
    const crust = float(0).toVar();
    for (const q of now) If(q.w.greaterThan(0.02), () => {
      const cloud = (wide: number, tall: number, over: number, up: number) => { const at = (v: N) => vec2(v.x.div(wide), v.y.div(tall).add(v.x.mul(up / wide))); return texture(noiseTexture(), at(q.uv).add(over)).grad(at(along(q, dx)), at(along(q, dy))); };
      crust.addAssign(cloud(7.3, 8.9, 0.71, -0.382).g.sub(0.5).add(cloud(1.9, 2.3, 0.29, 0.44).r.sub(0.5).mul(0.6)).mul(q.w));
    });
    return exp(crust.mul(0.55));
  }

  /** What crystalline rock shows from some metres off. Its bands and veins are flat sheets through the whole of it, so they are reckoned in space, not on the wall: they run on round every
   *  corner and bend where the wall does. Lichens are round, a hand wide, and stand in companies. */
  private grown(now: Side[], p: N, dx: N, dy: N, foot: N): N {
    const all = vec3(1).toVar(), sees = smoothstep(0.03, 0.010, foot).toVar();
    If(sees.greaterThan(0.01), () => {
      const cloud = (m: number, over: number) => texture(noiseTexture(), p.xz.add(p.yx.mul(vec2(0.37, 0.41))).div(m).add(over)).level(1).toVar(), wide = cloud(9.7, 0.31), low = cloud(3.1, 0.77);
      if (this.bands) {
        const lies = dot(p, vec3(0.34, 0.83, 0.44)).add(wide.r.sub(0.5).mul(1.9)).add(low.g.sub(0.5).mul(0.22)).toVar(), level = (m: number) => max(log2(foot.div(m / 512)), 0);
        const band = (m: number, over: number) => texture(noiseTexture(), vec2(lies.div(m), over)).level(level(m)).r.sub(0.5);
        all.mulAssign(exp(band(5.1, 0.19).mul(1.0).add(band(1.3, 0.63).mul(1.1)).mul(smoothstep(0.35, 0.65, wide.g).mul(0.8).add(0.2)).mul(sees)));
      }
      const vein = (way: N, apart: number, thick: number, sway: N, where: N) => {
        const at = dot(p, way).add(sway).div(apart).toVar(), off = abs(fract(at).sub(0.5)).mul(apart), half = fract(sin(floor(at).mul(91.7)).mul(4375.5)).mul(thick).add(thick * 0.3).toVar();
        return smoothstep(max(foot, half.mul(0.35)), 0, off.sub(half)).mul(min(half.div(foot).mul(1.2), 1)).mul(where);
      };
      if (this.veins) {
        const v = max(vein(vec3(0.71, 0.32, -0.63), 5.3, 0.035, low.r.sub(0.5).mul(0.7).add(wide.b.sub(0.5).mul(2.4)), smoothstep(0.45, 0.53, wide.r)), vein(vec3(-0.44, 0.52, 0.73), 8.9, 0.05, low.b.sub(0.5).mul(0.6), smoothstep(0.47, 0.55, wide.g))).toVar();
        all.mulAssign(mix(vec3(1), vec3(1.42, 1.38, 1.30), v.mul(sees)));
      }
      // lichens: gray-white ones, black ones, and few of the yellow-green of maps
      const crust = vec3(1).toVar();
      for (const q of now) If(q.w.greaterThan(0.5), () => {
        const n = texture(noiseTexture(), q.uv.div(0.83)).grad(along(q, dx).div(0.83), along(q, dy).div(0.83)).toVar(), many = smoothstep(0.42, 0.62, low.r).toVar();
        for (const [m, over] of [[0.31, 0], [0.13, 37.4]]) {
          const g = q.uv.div(m).add(over).add(n.rg.sub(0.5).mul(0.5)).toVar(), c = mod(floor(g), 289).toVar(), h = fract(sin(vec3(dot(c, vec2(12.99, 78.23)), dot(c, vec2(39.35, 11.14)), dot(c, vec2(73.16, 52.24)))).mul(43758.55)).toVar();
          const r = h.z.mul(0.2).add(0.12).toVar(), away = length(fract(g).sub(0.5).sub(h.xy.sub(0.5).mul(0.35))), soft = max(foot.div(m), 0.05);
          const is = smoothstep(r.add(soft), r.sub(soft), away.add(n.b.sub(0.5).mul(0.22))).mul(step(fract(h.x.mul(7.7).add(h.y)), many.mul(0.55))).toVar();
          const kind = fract(h.z.mul(13.1).add(h.x)).toVar();
          crust.mulAssign(mix(vec3(1), select(kind.lessThan(0.55), vec3(1.26, 1.28, 1.22), select(kind.lessThan(0.88), vec3(0.62, 0.61, 0.60), vec3(1.02, 1.08, 0.66))), is.mul(0.8).mul(sees)));
        }
      });
      all.mulAssign(crust);
    });
    return all;
  }

  /** How broken rock without beds is, as `beds` says it of a layer: here it stands whole for some metres, and there it has come away in pieces. */
  private whole(p: N): N { return smoothstep(0.40, 0.60, texture(noiseTexture(), p.xz.add(p.y.mul(vec2(0.6, -0.8))).div(23)).level(1).r).mul(0.8).add(0.35).toVar(); }

  private which(s: { layer: number; other?: number }, at: N): Layer { return s.other === undefined ? s.layer : [s.layer, mix(uniform(s.layer), uniform(s.other), step(1, at.x)).toVar()]; }

  /** The rock at a point of the mesh. `dx`, `dy` are its steps to the next pixels, `known` the metres of the finest thing that was measured there (0 where
   *  nothing was), `sun` is toward the sun: the shade of its own cracks comes back in `lit`. */
  lay(at: Spot, dx: N, dy: N, foot: N, known: N, sun: N | null): Laid & { lit: N } {
    const tint = vec3(1).toVar(), grad = vec3(0).toVar(), open = float(1).toVar(), lit = float(1).toVar(), S = this.set;
    const spot = at;
    // (a ledge in a wall keeps half of what the wall about it shows some metres wide: without any it was a smear of mud on the stone)
    const show = this.shows(foot).map((q, i, all) => (at.built && i < all.length - 2 ? q.mul(at.built.mul(at.photo && i === 1 ? 0.45 : 1).oneMinus()) : q).toVar()), pick = (q: Side[]) => (chance.on ? one(q) : q);
    const even = this.beds && at.photo && !at.loose ? this.beds(at.p).toVar() : this.turns && !at.loose && !at.ground ? this.whole(at.p) : float(1);
    // the speckle of its crystals is bold on fresh rock and all but gone where years of rain and lichen have closed it: some paces of the one beside some of the other
    const rubbed = this.worn && !at.loose ? this.worn(at.p).toVar() : null;
    const calm = this.veins && !at.loose ? smoothstep(0.38, 0.60, texture(noiseTexture(), at.p.zx.add(at.p.yy.mul(vec2(0.43, -0.29))).div(6.1)).level(1).b).mul(0.65).add(0.32).toVar() : null;
    let p = at.p, face = at.g ?? at.n, ledge: N = float(0), stands = at.b ?? face;
    const aside = float(0).toVar(), dressed = vec3(face).toVar();
    if (at.p2) {
      // where its own relief has turned it right round, on a ledge or in a crack, it is dressed as it stands now: drawn on from the wall as it was, it would
      // be a few pixels pulled out long
      p = at.p2;
      [dx, dy] = at.d2 ?? [dFdx(p).toVar(), dFdy(p).toVar()];
      stands = at.s2 ?? at.n2;
      // (in the sides of a deep pit a facet can stand far from what its corners say, and is dressed by itself: a chip shows less than a smear)
      const flat = normalize(cross(dx, dy)).toVar(), turn = dot(flat, stands).toVar();
      const own = flat.mul(select(turn.lessThan(0), float(-1), float(1))).toVar();
      aside.assign(select(min(abs(turn), dot(stands, face)).lessThan(SQUARE), float(1), float(0)));
      dressed.assign(squared(face, normalize(own.add(stands.mul(3)))));
      // (never so far from how it truly lies that the stone is drawn out to twice its length)
      dressed.assign(select(abs(dot(dressed, own)).lessThan(0.45), squared(face, own), dressed));
      stands = mix(select(abs(turn).lessThan(SQUARE), own, stands), dressed, aside).toVar();
      ledge = smoothstep(0.78, 0.6, abs(dot(stands, face))).toVar();
      // (between two corners of the net a ledge is one long strip, and each strip leans a little its own way: lit by that, the underside of a bed was a row of fibres. It faces up or down as a whole)
      const steady = this.lie ? at.n2 : normalize(mix(at.n2, vec3(0, sign(stands.y), 0), smoothstep(0.45, 0.7, abs(stands.y)).mul(0.8))).toVar();
      grad.assign(at.n.sub(steady).mul(ledge));
    }
    // The great sizes go by how it stands from corner to corner, not by each triangle of it, or they lie in shards: where that is far from how the wall was, the
    // picture is laid its way, up to a ragged edge. But in a crease the corners look one way and the triangle between them another, and has the say
    const round = at.s2 ?? at.b, leant = float(at.ground ? 1 : 0).toVar(), turned = vec3(face).toVar();
    if (!at.loose && round) {
      const rag = texture(noiseTexture(), this.frayed(p, face, vec2(p.x.add(p.y.mul(0.7)), p.z.sub(p.y))).div(1.9)).level(0).b.sub(0.5).mul(0.24).toVar();
      If(abs(dot(round, face)).add(rag).lessThan(0.72), () => {
        const flat = normalize(cross(dx, dy)).toVar();
        If(abs(dot(flat, round)).greaterThan(0.5), () => { leant.assign(1); turned.assign(round); });
      });
    }
    // and never so far aslant that it is combed out into fur. Close by, a steep little facet between two corners goes by the wall about it, and the further it
    // stands aside from that the less it shows of the great sizes: dressed by itself, it was a chip cut out of another place
    // (`odd` where it is)
    const fit = float(1).toVar(), odd = float(0).toVar(), finer = show[Math.min(2, show.length - 1)];
    if (!at.loose) {
      const flat = normalize(cross(dx, dy)).toVar(), turn = dot(flat, turned).toVar();
      If(abs(turn).lessThan(SQUARE), () => {
        leant.assign(1);
        const own = () => { if (at.p2) odd.assign(1); turned.assign(mix(flat.mul(select(turn.lessThan(0), float(-1), float(1))), dressed, aside)); };
        // (only where the finer stone is there to take its place: further off the facet would be bare)
        if (at.p2 && round) If(finer.greaterThan(0.5), () => {
          If(abs(dot(flat, round)).greaterThan(abs(turn)), () => { turned.assign(round); });
          fit.assign(smoothstep(0.55, SQUARE, abs(dot(flat, turned))));
          // (rock comes away in pieces a chair or a table wide, and what stands square to the wall there is no chip but a face of the rock: laid on from the wall it was a dent, or under a thick bed a row of wood fibres)
          If(abs(dot(flat, turned)).lessThan(0.7).or(aside.greaterThan(0.5)), () => { own(); fit.assign(1); });
        }).Else(own);
        else own();
      });
    }
    face = turned;
    const cut = at.photo ? 1 - LEDGES : 1, last = this.steps.length - 1, fine = pick(this.sides(p, stands, true, !!at.p2)), sided = at.loose ? fine : this.sides(p, face, leant, !!at.p2), now = at.loose ? fine : pick(sided), here = [dx, dy];
    // A facet that turns aside has a grain of its own, but what is metres wide, its stains and its crust, runs on over it as over the wall about it: dressed in that as well from wherever it
    // happened to look, each was a scrap of another shade, and the wall was crumpled paper
    const spread = at.p2 && !at.loose ? pick(this.sides(p, at.g ?? at.n).map((q, k) => ({ w: select(odd.greaterThan(0.5), q.w, sided[k].w).toVar(), T: select(odd.greaterThan(0.5), q.T, sided[k].T).toVar(), B: select(odd.greaterThan(0.5), q.B, sided[k].B).toVar(), uv: select(odd.greaterThan(0.5), q.uv, sided[k].uv).toVar() }))) : now;
    // (what is itself a bed shows no edges of beds: laid on the underside of a ledge they ran across it like fibres in split wood)
    const bare = this.turns || this.lie || at.loose ? null : smoothstep(0.6, 0.8, abs(stands.y).add(at.p2 ? step(stands.y, -0.3).mul(0.5) : 0)).toVar();
    // (no step ends in a plane sawn square: its edge has worn round, and what light falls on its side goes over into that of the wall. Lit as one flat facet it was a bright tape laid round each step)
    // The underside of an overhang bends from facet to facet, so that three in a row were dressed from three places of the great squares, brown, gray and bare: torn paper on a belly. No rain
    // has stained it, and its beds are drawn from the rock's inside (body.ts), so it takes next to none of their colour
    const under = at.p2 && !at.loose && at.g ? smoothstep(0.3, 0.6, at.g.y.mul(0.5).add((at.b ?? at.g).y.mul(0.5)).negate()).mul(0.85).toVar() : null;
    if (at.p2 && at.b && !at.loose) grad.addAssign(at.n.sub(at.b).mul(odd.mul(0.55)).mul(bare ? bare.oneMinus() : 1));
    const spread_ = length(cross(dx, dy)).max(1e-12).toVar(); // the ground a pixel covers
    this.steps.forEach((s, i) => If(show[i].greaterThan(0.01), () => {
      const was = i === 0 ? at.was : undefined, sides = was ? pick(this.sides(was.p, was.g)) : i === last ? fine : i === 1 ? spread : now, n = at.n2 ?? at.n, [dx, dy] = was ? [was.dx, was.dy] : here;
      const c = vec3(0).toVar(), g = vec3(0).toVar(), o = float(0).toVar(), lies = float(0).toVar();
      // what is coarser than this was measured, and is taken out of it again: nothing but its mean shade, where the whole square is finer
      const level = min(log2(max(known.mul(2.5).div(s.metres / 1024), 1)), 10).toVar();
      // The side of a step, square to the wall, shows none of the wall's cracks. But it stands in the same stain as the wall about it: with neither it was a pale ribbon round every step, ragged
      // where one triangle still had them and the next had not. So its colour and its shade go on there, a hand's width blurred
      const flank = spot.p2 && !at.loose && i < 2 ? (was ? (was.held ?? float(1)).oneMinus() : max(odd, bare ?? 0, fit.oneMinus())).toVar() : null;
      // (and so with the hand-wide ones: the facet's own grain, in the shade that its neighbours have there)
      const about = spot.p2 && !at.loose && i > 1 && i < last ? vec3(0).toVar() : null;
      if (about) If(odd.greaterThan(0.5), () => {
        const all = float(0.001).toVar();
        for (const q of spread) If(q.w.greaterThan(0.02), () => {
          const uv = q.uv.div(s.metres).toVar(), bay = this.bays(q.uv, s.metres, true);
          this.joined(bay, s, uv, foot.div(s.metres));
          const of = select(bay.t.lessThan(0.5), bay.a, bay.b).toVar();
          about.addAssign(S.broad(this.which(s, of), uv.mul(of.zw).add(of.xy), float(6.5)).tint.mul(q.w));
          all.addAssign(q.w);
        });
        about.divAssign(all);
      });
      for (const q of sides) If(q.w.greaterThan(0.02), () => {
        const uv = q.uv.div(s.metres).toVar(), gx = along(q, dx).div(s.metres).toVar(), gy = along(q, dy).div(s.metres).toVar(), bay = this.bays(q.uv, s.metres, i > 1);
        // (how much of the picture a pixel takes, to the ground it covers: where that is next to nothing the picture is drawn out into a comb, and rather none of it is laid there)
        if (spot.p2 && !at.loose) { const u = along(q, dx), v = along(q, dy); lies.addAssign(q.w.mul(smoothstep(0.12, 0.35, abs(u.x.mul(v.y).sub(u.y.mul(v.x))).div(spread_)))); }
        if (bare && (i === 2 || i === last) && s.other !== undefined) for (const k of [bay.a, bay.b]) k.x.assign(select(bare.greaterThan(0.5), fract(k.x).add(1), i === last ? fract(k.x) : k.x)); // (its second square has no beds in it: neither its ledges nor, in the finest size, hairlines, which there were the grain of planed wood)
        // two sets of cracks, one of them larger than life, are a net: beside the true ones only its broad shape is left (Hard rock breaks in flat steps at every size, whose edges stay sharp: blurred they were chalk lines)
        if (i === 0) { const soft = max(show[1].mul(s.metres / (this.turns ? 200 : 40)).div(foot), 1).toVar(); gx.mulAssign(soft); gy.mulAssign(soft); }
        if (i > 1) this.joined(bay, s, uv, foot.div(s.metres));
        // seen from so far that its cracks are a few pixels long, only what runs along the beds is made out: hand-long scratches at every slant are crumpled paper
        if (i === 2 && !this.turns) { const long = smoothstep(s.metres / 420, s.metres / 150, foot).mul(4).mul(at.built ? at.built.oneMinus() : 1).add(1).toVar(); gx.mulAssign(vec2(long, 1)); gy.mulAssign(vec2(long, 1)); }
        if (flank) { const skew = i ? max(flank, smoothstep(0.35, 0.12, abs(along(q, dx).x.mul(along(q, dy).y).sub(along(q, dx).y.mul(along(q, dy).x))).div(spread_))) : flank, soft = skew.mul(0.015); gx.assign(mix(gx, vec2(soft, 0), skew)); gy.assign(mix(gy, vec2(0, soft), skew)); } // (it is drawn out over the facet)
        if (chance.on) bay.t.assign(step(dice(3), bay.t));
        const lay = (at: N, w: N) => If(w.greaterThan(0.02), () => {
          const over = at.zw, to = uv.mul(over).add(at.xy).toVar(), r = S.read(this.which(s, at), to, gx.mul(over), gy.mul(over)), slope = r.slope.mul(over).toVar(), col = r.tint.toVar(), op = r.open.toVar();
          If(known.greaterThan(0), () => {
            const b = S.broad(this.which(s, at), to, level);
            col.assign(col.div(max(b.tint, 0.05)));
            slope.subAssign(b.slope.mul(over).mul(cut));
          });
          // (a wall that water has hollowed turns so often that hardly two paces of it are dressed from one side: each brought the stain, the tilt and the shade of its own corner of the square, and lay there as a chip of another rock)
          if (rubbed && i < last) If(rubbed.greaterThan(0.01), () => {
            const b = S.broad(this.which(s, at), to, float(7)); // (an eighth of the square: at a thirty-second its ledges went as well, and the wall was clay)
            col.assign(mix(col, col.div(max(b.tint, 0.05)), rubbed));
            slope.subAssign(b.slope.mul(over).mul(rubbed));
            op.assign(mix(op, 1, rubbed.mul(i > 1 ? 0.1 : 0.35)));
          });
          if (spot.p2 && i > 1 && i < last) If(odd.greaterThan(0.5), () => { col.assign(col.div(max(S.broad(this.which(s, at), to, float(5)).tint, 0.05)).mul(about!)); });
          if (spot.p2 && i === 1) slope.mulAssign(odd.oneMinus());
          c.addAssign(col.mul(w));
          g.addAssign(q.T.mul(slope.x).add(q.B.mul(slope.y)).mul(w));
          o.addAssign(op.mul(w));
        });
        lay(bay.a, q.w.mul(float(1).sub(bay.t)));
        lay(bay.b, q.w.mul(bay.t));
        if (sun && i > 0) If(q.w.greaterThan(0.5).and(foot.lessThan(s.metres / 260)).and(foot.greaterThan(i < last ? s.metres / 2600 : 0)), () => {
          const L = vec3(dot(sun, q.T), dot(sun, q.B), dot(sun, n));
          If(L.z.greaterThan(0), () => {
            const level = max(log2(max(foot.div(s.metres / 1024), 1)), 0.5);
            const at = select(bay.t.lessThan(0.5), bay.a, bay.b).toVar(), over = at.zw;
            const shade = S.shadow(this.which(s, at), uv.mul(over).add(at.xy), vec3(L.xy.mul(at.zw), L.z), level, float(s.metres));
            // (close by the great steps are true ones, near-face.ts: with a shade drawn on them besides, a small picture had black windows in its wall that a large one had not)
            const drawn = i < last && spot.p2 ? this.near(spot.p).mul(0.85).oneMinus() : float(1);
            lit.mulAssign(mix(float(1), shade, show[i].mul(smoothstep(s.metres / 260, s.metres / 420, foot)).mul(drawn)));
          });
        });
      });
      // once its own pixels are palms wide it is a blur, and only a hint of it stays under what is finer
      // (in hard rock its steps have sharp edges, and those are lines of chalk as soon as a few pixels lie between two of its own. Where the wall was scanned its great steps are the scan's, and these go sooner)
      const least = select(known.greaterThan(0), float(0.05), float(0.3)), most = select(known.greaterThan(0), float(0.45), float(1)), near = select(known.greaterThan(0), float(2.6), float(1));
      const all = show[i].mul(i === 0 ? 0.8 : i === 1 ? even.min(1) : 1).mul(i > 0 && i < last ? (this.turns && i === 1 ? mix(least, most, smoothstep(s.metres / 2600, s.metres / 800, foot.div(near))) : smoothstep(s.metres / 9000, s.metres / 2400, foot).mul(0.7).add(0.3)) : 1).mul(!was && i === 1 ? even : 1).toVar(), w = all.mul(was ? mix(float(1), was.held ?? float(1), finer) : i < last ? mix(float(1), fit, show[i + 1]).mul(i === 1 ? 1 : mix(even.mul(0.35).add(0.65), smoothstep(0.5, 1.15, even).mul(0.55).add(0.45), smoothstep(s.metres / 420, s.metres / 150, foot))) : 1).mul(bare ? bare.mul(i < 2 ? 0.92 : i === last ? 0.4 : s.other === undefined ? 0.6 : 0).oneMinus() : 1).mul(calm && i === last ? calm : 1).mul(spot.p2 && !at.loose ? lies : 1).toVar(); // (a smooth bed has few great cracks, but close by one sees that it broke in the same facets; from some steps off it is a quiet band between rough ones)
      // a scan's cracks are dark in its colour as well as deep in its relief: here only the relief darkens them
      if (under && i < 2) c.assign(mix(c, vec3(1), under));
      const deep = smoothstep(0.36, 0.14, o).mul(i < last ? 0.4 : 0.25);
      tint.mulAssign(mix(vec3(1), mix(c, max(c, 0.85), deep), flank ? all : w));
      grad.addAssign(g.mul(w).mul(i < last - 1 ? ledge.oneMinus() : 1));
      // a crack inside a crack is not darker for each size it is drawn in
      // (what lies level among the bumps sees a little less of the sky than their tops do: on a day without sun that is all there is to show them)
      open.assign(min(open, mix(float(1), min(smoothstep(0.18, 0.66, o).mul(0.94).add(0.2), 1), flank ? all : w)));
    }));
    // the stains of a wall, which in a square would come back with it: drawn out along the beds, and nowhere twice
    if (this.stain && !at.loose) {
      const long = this.turns ? 1.3 : 4.5, spots = float(0).toVar();
      for (const q of now) If(q.w.greaterThan(0.02), () => {
        const cloud = (m: number, over: number) => texture(noiseTexture(), q.uv.div(vec2(m * long, m)).add(over)).grad(along(q, dx).div(vec2(m * long, m)), along(q, dy).div(vec2(m * long, m)));
        spots.addAssign(cloud(11.3, 0.21).r.sub(0.5).mul(2.6).add(cloud(2.9, 0.57).r.sub(0.5).mul(2.6)).add(cloud(0.83, 0.83).g.sub(0.5).mul(1.6)).mul(q.w));
      });
      tint.mulAssign(exp((uniform(new Vector3(...this.stain)) as N).mul(spots).mul(select(known.greaterThan(0), float(0), float(1)))));
      if (this.turns) tint.mulAssign(mix(vec3(1), this.weathered(now, dx, dy), select(known.greaterThan(0), float(0), float(1))));
      if (this.veins) tint.mulAssign(this.grown(now, at.p, dx, dy, foot));
    }
    // a face that has already turned from the survey's by a lot is not turned as much again
    grad.divAssign(max(dot(grad, grad).mul(0.12).add(1), 1));
    // the sunny rock beside a crack throws light into it, so what lies in its shade is not dark for being a hollow as well
    open.assign(mix(max(open, 0.6), open, lit));
    return { tint, grad, open, rough: float(this.rough).sub(smoothstep(1, 1.6, tint.g).mul(0.05)), lit: lit.mul(1 - THROWN).add(THROWN) };
  }

  /** Where a corner of a mesh that faces `face` goes, its neighbours being `gap` metres off: moved along `way` by the ledges and blocks alone, which way the face looks there, softly
   *  (`n2`) and as it truly stands (`s2`), and how far the skin lifts it from that. Nothing that is coarser than what was measured (`known`), and `much` of it all. */
  lift(p: N, n: N, face: N, way: N, slopes: N, foot: N, gap: N, known: N, much: N): { p2: N; n2: N; s2: N; skin: N } {
    const show = this.shows(foot).map((q) => q.toVar()), p2 = vec3(p).toVar(), n2 = vec3(n).toVar(), skin = float(0).toVar(), all = vec3(0).toVar();
    const even = this.beds ? this.beds(p).toVar() : this.turns ? this.whole(p) : float(1);
    const last = this.steps.length - 1, U = normalize(select(abs(face.y).lessThan(0.9), vec3(face.z, 0, face.x.negate()), vec3(1, 0, 0))).toVar(), W = cross(face, U).toVar();
    const wall = [vec3(0), U, W].map((q, i) => this.sides(i ? p.add(q.mul(gap)) : p, face, slopes, false, 0.34));
    // (The largest square rises to its height within a few centimetres and no sooner: an edge in it that leaps up between two corners of this net was a kerb, whose side no photograph
    //  shows. In a wall of pebbles they wound over it as pale ribbons, sawn at the edges. What is sharper than that the next square brings)
    this.steps.forEach((s, i) => i > 0 && If(show[i].greaterThan(0.01), () => {
      const g = vec3(0).toVar(), level = max(log2(max(gap.div(s.metres / 1024), 1)), i === 1 ? (this.turns ? 4 : 3) : 0).toVar(), coarse = log2(max(known.mul(2.5).div(s.metres / 1024), 1)).toVar();
      // how high it stands, dressed from these sides; `lean` asks for its slope as well
      const high = (sides: Side[], lean: boolean) => {
        const h = float(0).toVar();
        for (const q of sides) If(q.w.greaterThan(0.02), () => {
          const uv = q.uv.div(s.metres).toVar(), bay = this.bays(q.uv, s.metres, i > 1);
          if (i > 1) this.joined(bay, s, uv, foot.div(s.metres));
          const one = (at: N, w: N) => If(w.greaterThan(0.02), () => {
            const over = at.zw, to = uv.mul(over).add(at.xy).toVar(), z = this.set.height(this.which(s, at), to, level).toVar();
            If(known.greaterThan(0), () => { z.subAssign(this.set.height(this.which(s, at), to, max(coarse, level))); });
            h.addAssign(z.mul(w));
            if (lean) { const b = this.set.broad(this.which(s, at), to, max(level, 3)).slope.mul(over); g.addAssign(q.T.mul(b.x).add(q.B.mul(b.y)).mul(w)); }
          });
          one(bay.a, q.w.mul(float(1).sub(bay.t)));
          one(bay.b, q.w.mul(bay.t));
        });
        return h;
      };
      // (steps as deep as a hand would have been in the photographs: where there are any, what they did not show stands out less, or the wall is all odd little corners)
      const by = show[i].mul(much).mul(i === 1 ? even : i < last ? (this.turns ? even.mul(0.6).add(0.4) : even.mul(0.35).add(0.65)) : 1).mul(i === 1 ? select(known.greaterThan(0), float(PLAIN), float(1)) : 1).toVar();
      if (i < last) {
        const h = high(wall[0], true);
        // as steep as corners so far apart can stand, where one bay goes over to the next as well as within it
        all.addAssign(U.mul(high(wall[1], false).sub(h)).add(W.mul(high(wall[2], false).sub(h))).div(gap).mul(by));
        p2.addAssign(way.mul(h.mul(by)));
        n2.assign(normalize(n2.sub(g.sub(n.mul(dot(g, n))).mul(by).mul(select(known.greaterThan(0), float(0.3), float(1))))));
      } else skin.assign(high(this.sides(p2, n2, true), false).mul(by));
    }));
    return { p2, n2, s2: normalize(face.sub(all)), skin };
  }

  /** Its broadest step as numbers, for the wall's own shape (bulge.ts). */
  async broad(): Promise<Broad> {
    const s = this.steps[0], side = SIDE / 8;
    const read = async (layer: number) => {
      const from = await this.set.shape(layer), out = new Float32Array(side * side);
      for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) out[(j >> 3) * side + (i >> 3)] += from[(j * SIDE + i) * 4 + 2] / (64 * 255);
      return out;
    };
    const [heights, other] = await Promise.all([read(s.layer), s.other === undefined ? null : read(s.other)]);
    return { heights, other: other ?? heights, side, metres: s.metres, depth: s.depth, turns: this.turns, ways: WAYS, lie: this.lie };
  }

  /** The deepest and highest it may stand, metres. */
  get most(): number { return this.steps.slice(1).reduce((s, q) => s + q.depth, 0) * 0.7; }
}
