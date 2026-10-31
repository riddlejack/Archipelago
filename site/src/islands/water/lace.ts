// The foam's look, drawn per pixel (round six, after his review 6 of the foam). The solver's foam field (foam.ts, a value every 0.78 m cell) says where the
// white water is and how much; this file draws what he sees there, at the pixel's own scale.
//
// Why not the lace texture (foam.ts laceTexture, ?foam=old). Its four ranked fields are 256 texels a side, laid at 72,
// 32, 11 and 3.6 m a tile: 28, 12.5, 4.3 and 1.4 cm a texel. Wherever a texel spans more than a pixel (from his
// vantage, the two coarse sizes; close up, all four) the hardware's bilinear read is a patchwork of hyperbolic pieces
// with a crease at every texel's edge, and the net cut from it shows the creases as facets: the blocky edges. The
// field itself was read between its four cells (bilinear too), so a whitecap's outline was the cells' creased contour:
// the blobs. Nothing finer than 14 cm was drawn at all, so a sheet close up was flat white.
//
// What is drawn instead, all in closed form at the pixel (no texture, so no texel, at any zoom):
//   the field   read through a cubic B-spline (four filtered reads, surface.ts foamField): smooth to its second
//               derivative, so no contour of it has a crease
//   the net     as before (surface.ts FOAM, whose numbers it keeps): the middle contours of four noise fields at
//               four sizes, joined, and cut at a level that falls as the foam thickens. The fields are gradient noise
//               with a value at every lattice point (so no contour is tied to the lattice), made uniform by a
//               fitted curve (UNIFORM) so that a cut at t leaves the share 1 - t above it, as the ranked texture did:
//               the far foam's mean (`held`, the sizes under the pixel) and the near foam's net agree
//   bubbles     round bubbles in two sizes (SMALL and LARGE, a point a Worley cell, a disc round it of its own size,
//               most of them small, a large one in some cells only, the small ones not drawn inside it), a bright
//               rim inside each; the gaps between a little clear; the net's every edge bent round them, so a
//               sheet's edge, a hole's rim and a thread end in bubbles; and round the lines, where the old veil of
//               bubbles too small to draw lay, the bubbles themselves, scattered into the holes
//   fraying     the net's edges moved by the two finer sizes' own fields (FRAY), so a thin line is ragged along its
//               length, not a smooth contour
//   the cut     every edge is as wide as the pixel, exactly: each field carries its own derivatives across the
//               screen (its gradient times the pixel's footprint on the water, worked out where the pixel's
//               derivatives are defined), and the cut's width is the joined value's change across the pixel
//   distance    a size gives way to its mean as its cells pass under eight pixels and are gone by two (KEEP), so the
//               far foam is its amount, not a moire, and the bubbles go first
// The colour and the light are the foam's as before (surface.ts: the look's `foam`, the sun on the swell, the sky).
//
// Credits. The bubble-film web as ridges of warped noise, Worley cells for the bubbles' rims, and every edge cut by
// its own change across the pixel follow `web` and `foamCov` of "Palm Shore" (a public 2D WebGL artifact Jack pointed
// to, 2026; read, not copied). The gradient noise with its derivatives in closed form is Inigo Quilez's (2017,
// "gradient noise derivatives"); the hash is Dave Hoskins's "Hash without Sine" (MIT, 2014); the exact distance to a
// Worley cells are Steven Worley's (1996, "A cellular texture basis function").
import { Fn, If, atan, clamp, cos, dot, exp, float, floor, fract, length, log2, max, min, mix, mod, pow, select, sin, smoothstep, sqrt, vec2, vec3, vec4 } from 'three/tsl';
import type { TslNode } from '../types';

/** The lattice's integer coordinates are wrapped to this before they are hashed (float32 keeps the hash's bits). */
const WRAP = 1024;
/** How much of a lattice point's value is its own (so the noise's middle contour is not tied to the lattice). */
const VALUE = 0.35;
/** UNIFORM: u = 0.5 + 0.5 tanh(a v + b v^3) takes the noise to an even spread on 0 to 1 (fitted on 1.5 M samples of
 *  this noise: no quantile off by more than 0.001). */
const UNIFORM: [number, number] = [3.1, 4.75];
/** The rms of the noise's gradient, a lattice step (the same samples): sets the warp's reach. */
const GRAD_RMS = 0.84;
/** The noise's lattice step for a size of the old lace's tile (T * this: a hole is about half of two steps, as it was
 *  half a wave of the ranked texture's middle wave). */
const CELL = 0.045;
/** Bubbles, in two sizes laid on their own cells (a point a Worley cell, jittered by JITTER): each octave's cells
 *  (metres), its bubbles' radius (RADIUS cells times lo to hi, by the square of the bubble's own random, so most are
 *  small), the share of cells that hold one, its rim's half-width (of the radius), and the share of the ground its
 *  discs and rims take (400 k samples of this pattern, out-foam/tools/calib4.mjs); the big ones' holes are where the
 *  small ones are not drawn. And how far the net's edges are bent round them. */
const JITTER = 0.85;
const RADIUS = 0.46;
interface Octave { cell: number; lo: number; hi: number; present: number; ring: number; disc: number; rim: number; turn: number; shift: [number, number] }
const SMALL: Octave = { cell: 0.016, lo: 0.5, hi: 1.15, present: 1, ring: 0.15, disc: 0.3403, rim: 0.164, turn: 0.7, shift: [0, 0] };
const LARGE: Octave = { cell: 0.05, lo: 0.6, hi: 1.1, present: 0.45, ring: 0.12, disc: 0.1715, rim: 0.0679, turn: 2.1, shift: [7.3, 3.1] };
/** The two octaves' joined shares (the small drawn where the large are not). */
const DISC_SHARE = LARGE.disc + SMALL.disc * (1 - LARGE.disc);
const RING_SHARE = LARGE.rim + SMALL.rim * (1 - LARGE.disc);
const BEND = 0.14;
/** How much a bubble's rim brightens the sheet (about its mean): 0.22 with one size of bubble left the rims too faint
 *  to read once they were of many sizes. */
const RIM_LIGHT = 0.4;
/** How deep the shade's lumps are at the three finer sizes, and how much a sheet's coverage varies with the two finest
 *  (both even about their means, so the far foam is as it was). */
const LUMP: [number, number, number] = [0.26, 0.26, 0.22];
const PATCHY: [number, number] = [0.08, 0.12];
/** FRAY: how far the net's edges are moved by the second and the third size's fields. */
const FRAY: [number, number] = [0.05, 0.06];
/** KEEP: a size's waves give way to its mean between these many pixels a cell (as powers of two: 8 pixels to 2); the
 *  bubbles from 6 pixels to 2. From 4 pixels to 1 the far sea from the start view shimmered: a 0.003 degree turn
 *  changed 0.52% of its pixels by more than 24 levels, against the old lace's 0.38%; from 8 to 2, 0.26% (from 6.7 to
 *  1.7, 0.37%; a wider cut, SOFT 2.5, only 0.48%; the footprint's long way counted more, 0.50%). */
const KEEP: [number, number] = [-3, -1];
const KEEP_BUBBLE: [number, number] = [-2.6, -1];
/** The cut's width in pixels: a box a pixel wide is exact for a still frame, but its edges step across the pixels as
 *  the eye turns. The far sea from the start view under a 0.003 degree turn, pixels changed by more than 24 levels:
 *  the old lace 0.38%, this at a pixel 0.59%, at a pixel and a half 0.52% (sharper lines change more under a turn). */
const SOFT = 1.5;

const F1: TslNode = float(1);
const F05: TslNode = float(0.5);
const F0: TslNode = float(0);
const F = (x: number): TslNode => float(x);

/** Hoskins's hash32: three values in 0 to 1 from a lattice point. */
const hash32 = (p: TslNode): TslNode => {
  const p3: TslNode = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973))).toVar();
  p3.addAssign(dot(p3, p3.yxz.add(33.33)));
  return fract(p3.xxy.add(p3.yzz).mul(p3.zyx));
};

/** Gradient noise with a value at each lattice point, and its gradient: (v, dv/dx, dv/dy). */
const noised = Fn(([p]: [TslNode]) => {
  const i: TslNode = floor(p).toVar();
  const f: TslNode = p.sub(i).toVar();
  const u: TslNode = f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10)).toVar();
  const du: TslNode = f.mul(f).mul(30).mul(f.mul(f.sub(2)).add(1)).toVar();
  const corner = (dx: number, dy: number): { g: TslNode; v: TslNode } => {
    const h: TslNode = hash32(mod(i.add(vec2(dx, dy)), WRAP)).toVar();
    const g: TslNode = h.xy.mul(2).sub(1).toVar();
    return { g, v: dot(g, f.sub(vec2(dx, dy))).add(h.z.mul(2 * VALUE).sub(VALUE)).toVar() };
  };
  const a = corner(0, 0);
  const b = corner(1, 0);
  const c = corner(0, 1);
  const d = corner(1, 1);
  const k: TslNode = a.v.sub(b.v).sub(c.v).add(d.v).toVar();
  const v: TslNode = a.v.add(u.x.mul(b.v.sub(a.v))).add(u.y.mul(c.v.sub(a.v))).add(u.x.mul(u.y).mul(k));
  const grad: TslNode = a.g
    .add(u.x.mul(b.g.sub(a.g)))
    .add(u.y.mul(c.g.sub(a.g)))
    .add(u.x.mul(u.y).mul(a.g.sub(b.g).sub(c.g).add(d.g)))
    .add(du.mul(vec2(u.y.mul(k).add(b.v).sub(a.v), u.x.mul(k).add(c.v).sub(a.v))));
  return vec3(v, grad);
}).setLayout({ name: 'waterFoamNoise', type: 'vec3', inputs: [{ name: 'p', type: 'vec2' }] });

/** Worley cells: (distance to the nearest point, its gradient, that point's own random), cells. */
const worley = Fn(([p]: [TslNode]) => {
  const i: TslNode = floor(p).toVar();
  const f: TslNode = p.sub(i).toVar();
  const d1: TslNode = float(8).toVar();
  const r1: TslNode = vec2(1, 0).toVar();
  const h1: TslNode = float(0).toVar();
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      const h: TslNode = hash32(mod(i.add(vec2(di, dj)), WRAP)).toVar();
      const r: TslNode = vec2(di + 0.5, dj + 0.5).add(h.xy.sub(0.5).mul(JITTER)).sub(f).toVar();
      const d: TslNode = dot(r, r).toVar();
      const first: TslNode = d.lessThan(d1);
      d1.assign(select(first, d, d1));
      r1.assign(select(first, r, r1));
      h1.assign(select(first, h.z, h1));
    }
  }
  const F: TslNode = sqrt(d1).toVar();
  // (the point fixed, the distance grows away from it: its gradient is -r / |r|)
  return vec4(F, r1.negate().div(max(F, 1e-5)), h1);
}).setLayout({ name: 'waterFoamCells', type: 'vec4', inputs: [{ name: 'p', type: 'vec2' }] });

/** A value and its change across the pixel, one screen step in x and in y: (v, dv/dx, dv/dy). */
type Dual = TslNode;

/** The noise made even on 0 to 1 (UNIFORM), carrying its change across the pixel. */
const even = (n: Dual): Dual => {
  const [a, b] = UNIFORM;
  const v: TslNode = n.x;
  const t: TslNode = clamp(v.mul(a).add(v.mul(v).mul(v).mul(b)), -12, 12);
  const e: TslNode = exp(t.mul(-2));
  const th: TslNode = F1.sub(e).div(F1.add(e)).toVar();
  const slope: TslNode = F05.mul(F1.sub(th.mul(th))).mul(v.mul(v).mul(3 * b).add(a));
  return vec3(th.mul(0.5).add(0.5), n.yz.mul(slope));
};

/** How near an even field is to its middle: 1 on it, 0 at its hills and hollows (and its change across the pixel). */
const ridge = (u: Dual): Dual => {
  const s: TslNode = select(u.x.greaterThan(0.5), float(-2), float(2));
  return vec3(F1.sub(u.x.mul(2).sub(1).abs()), u.yz.mul(s));
};

/** What the pattern is given at the pixel. */
export interface FrothIn {
  /** The foam's amount there (the field through the B-spline), and its change across the pixel (dx, dy). */
  amount: TslNode;
  amountD: TslNode;
  /** The pattern's place: world (x, z) plus the field's offset (where the water came from), and its change across
   *  the pixel in screen x and in screen y (dFdx, dFdy: taken by the caller where they are defined). */
  q: TslNode;
  gx: TslNode;
  gy: TslNode;
  /** The water's own offset (the field's zw), for the axis the net is drawn out along. */
  offset: TslNode;
  /** 0 to 1: where foam can lie at all (on the water, or on sand the water has just left). */
  cover: TslNode;
  /** 1 while the finest size and the bubbles are drawn (tiers shed them). */
  fine: TslNode;
}

/** The look's numbers (surface.ts FOAM), handed over so the two foams are cut the same way. */
export interface FrothLook {
  tiles: [number, number, number];
  warp: number;
  /** The swell's heading as an axis at twice its angle. */
  travel2: [number, number];
  NET: [number, number, number, number];
  CUT: [number, number];
  CUT_AT: [number, number];
  BODY: [number, number];
  SHARE: [number, number];
  VEIL: number;
  FOAM_MAX: number;
  FOAM_SEEN: number;
  DRAW_BINS: number;
  DRAW: number;
  DRAW_REST: number;
  DRAW_WANDER: number;
}

/**
 * The white water at the pixel: (coverage, shade), as surface.ts's old `lace` gives it, so it is laid and lit the
 * same way. Its structure is that one's (the head of this file, and surface.ts FOAM); what changed is how each part is
 * drawn: no texture, every field in closed form with its change across the pixel, the bubbles, the B-spline field.
 */
export function froth(look: FrothLook, inp: FrothIn): TslNode {
  const { NET, CUT, CUT_AT, BODY, SHARE, VEIL, FOAM_MAX, FOAM_SEEN, DRAW_BINS, DRAW, DRAW_REST, DRAW_WANDER } = look;
  const [TA, TB, TC] = look.tiles;
  const T0 = 72;
  const { q, gx, gy } = inp;
  const out: TslNode = vec2(0, 1).toVar();
  // the pattern's metres under a pixel (the short way across it, or an eighth of the long way)
  const lx: TslNode = length(gx);
  const ly: TslNode = length(gy);
  const foot: TslNode = max(min(lx, ly), max(lx, ly).div(8)).toVar();
  If(inp.amount.mul(inp.cover).greaterThan(FOAM_SEEN), () => {
    /** 1 while a size's cells are wider than four pixels, 0 once they are under one. */
    const kept = (cell: number): TslNode => F1.sub(smoothstep(KEEP[0], KEEP[1], log2(max(foot.div(cell), 1e-6))));
    /** A field: the noise at `cell` metres a lattice step, turned by `turn`, moved by `shift`, at a place `at` with
     *  the screen's steps `ax`, `ay` there (the place's own change across the pixel). Even on 0 to 1, as a Dual. */
    const field = (at: TslNode, ax: TslNode, ay: TslNode, cell: number, turn: number, shift: [number, number]): Dual => {
      const c = Math.cos(turn) / cell;
      const s = Math.sin(turn) / cell;
      const r = (v: TslNode): TslNode => vec2(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c)));
      const n: TslNode = noised(r(at).add(vec2(shift[0], shift[1]))).toVar();
      return even(vec3(n.x, dot(n.yz, r(ax)), dot(n.yz, r(ay))));
    };
    // ---- the broad size: how patchy the amount is, and the warp the finer sizes are read through
    const c0 = T0 * CELL;
    const k0: TslNode = kept(c0).toVar();
    const P: TslNode = noised(vec2(q.x.mul(0.92).sub(q.y.mul(0.39)), q.x.mul(0.39).add(q.y.mul(0.92))).div(c0).add(vec2(17.3, 5.1))).toVar();
    const patch: TslNode = even(vec3(P.x, 0, 0)).x.toVar();
    const gain: TslNode = patch.mul(1.1).add(0.45).toVar();
    const cov: TslNode = clamp(inp.amount.mul(gain), 0, FOAM_MAX).toVar();
    const covD: TslNode = inp.amountD.mul(gain);
    // the warp: the broad field's gradient turned a quarter (it circles the patches), its rms the old warp's
    const reach = (look.warp * 0.2) / 0.7 / (GRAD_RMS * Math.SQRT1_2);
    const qw: TslNode = q.add(vec2(P.z.negate(), P.y).mul(reach)).toVar();
    // ---- the axis the net is drawn out along (surface.ts FOAM: the way its water has come, or the swell's heading,
    // wandering with the broad size), read in the two fixed frames either side of it
    const o: TslNode = inp.offset;
    const axis: TslNode = vec2(o.x.mul(o.x).sub(o.y.mul(o.y)), o.x.mul(o.y).mul(2))
      .div(max(length(o), 1e-3))
      .add(vec2(look.travel2[0] * DRAW_REST + 1e-5, look.travel2[1] * DRAW_REST))
      .toVar();
    const bin: TslNode = atan(axis.y, axis.x)
      .mul(DRAW_BINS / (2 * Math.PI))
      .add(DRAW_BINS)
      .add(patch.sub(0.5).mul((2 * DRAW_WANDER * DRAW_BINS) / Math.PI))
      .toVar();
    const b0: TslNode = floor(bin).toVar();
    const wb: TslNode = smoothstep(0.2, 0.8, bin.sub(b0)).toVar();
    const spread: TslNode = sqrt(wb.mul(wb).add(F1.sub(wb).mul(F1.sub(wb)))).toVar();
    const cA = TA * CELL;
    const drawnRaw = (b: TslNode): TslNode => {
      const th: TslNode = mod(b, DRAW_BINS).mul(Math.PI / DRAW_BINS).toVar();
      const c: TslNode = cos(th).toVar();
      const s: TslNode = sin(th).toVar();
      const r = (v: TslNode): TslNode => vec2(v.x.mul(c).add(v.y.mul(s)).div(cA * DRAW), v.y.mul(c).sub(v.x.mul(s)).div(cA));
      const n: TslNode = noised(r(qw).add(vec2(th.mul(0.61), th.mul(0.37)))).toVar();
      return vec3(n.x, dot(n.yz, r(gx)), dot(n.yz, r(gy)));
    };
    // two noises mixed keep their spread once divided by it
    // (a size whose cells are all under the pixel is its mean: its noise is not worked out at all)
    const kA: TslNode = kept(cA).toVar();
    const A: Dual = vec3(0.5, 0, 0).toVar();
    If(kA.greaterThan(0), () => {
      A.assign(even(mix(drawnRaw(b0), drawnRaw(b0.add(1)), wb).div(spread)));
    });
    const cB = TB * CELL;
    const kB: TslNode = kept(cB).toVar();
    const B: Dual = vec3(0.5, 0, 0).toVar();
    If(kB.greaterThan(0), () => {
      B.assign(field(qw, gx, gy, cB, 1.1, [3.7, 9.2]));
    });
    // ---- the finest size and the bubbles (tier 0 only)
    const cC = TC * CELL;
    const C: Dual = vec3(0.5, 0, 0).toVar();
    const kC: TslNode = float(0).toVar();
    const disc: Dual = vec3(DISC_SHARE, 0, 0).toVar();
    const ring: TslNode = float(RING_SHARE).toVar();
    const kb: TslNode = float(0).toVar();
    If(inp.fine.greaterThan(0.5).and(kept(cC).greaterThan(0)), () => {
      C.assign(field(qw, gx, gy, cC, 2.3, [11.1, 2.9]));
      kC.assign(kept(cC));
      const keptB = (cell: number): TslNode => F1.sub(smoothstep(KEEP_BUBBLE[0], KEEP_BUBBLE[1], log2(max(foot.div(cell), 1e-6))));
      const kS: TslNode = keptB(SMALL.cell).toVar();
      const kL: TslNode = keptB(LARGE.cell).toVar();
      kb.assign(max(kS, kL));
      /** One octave at the pixel: its disc (a Dual) and its rim, as wide as the pixel. */
      const octave = (o: Octave): { disc: Dual; rim: TslNode } => {
        const c = Math.cos(o.turn) / o.cell;
        const s = Math.sin(o.turn) / o.cell;
        const r = (v: TslNode): TslNode => vec2(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c)));
        // the bubbles ride the water's own place (not the warped one: they are the smallest thing, and warp nothing)
        const W: TslNode = worley(r(q).add(vec2(o.shift[0], o.shift[1]))).toVar();
        const ex: TslNode = dot(W.yz, r(gx)).toVar();
        const ey: TslNode = dot(W.yz, r(gy)).toVar();
        const width: TslNode = max(ex.abs().add(ey.abs()), 1e-4).toVar();
        const here: TslNode = select(fract(W.w.mul(31.7)).lessThan(o.present), F1, F0).toVar();
        const rad: TslNode = W.w.mul(W.w).mul(o.hi - o.lo).add(o.lo).mul(RADIUS).toVar();
        const on: TslNode = clamp(rad.sub(W.x).div(width).add(0.5), 0, 1).mul(here).toVar();
        const edge: TslNode = select(on.greaterThan(0).and(on.lessThan(1)), F1.negate().div(width), F0);
        const rw: TslNode = rad.mul(o.ring);
        return { disc: vec3(on, ex.mul(edge), ey.mul(edge)), rim: clamp(rw.sub(W.x.sub(rad.sub(rw)).abs()).div(width).add(0.5), 0, 1).mul(here) };
      };
      If(kb.greaterThan(0), () => {
        const dS: Dual = vec3(SMALL.disc, 0, 0).toVar();
        const rS: TslNode = float(SMALL.rim).toVar();
        const dL: Dual = vec3(LARGE.disc, 0, 0).toVar();
        const rL: TslNode = float(LARGE.rim).toVar();
        If(kS.greaterThan(0), () => {
          const b = octave(SMALL);
          dS.assign(mix(vec3(SMALL.disc, 0, 0), b.disc, kS));
          rS.assign(mix(float(SMALL.rim), b.rim, kS));
        });
        If(kL.greaterThan(0), () => {
          const b = octave(LARGE);
          dL.assign(mix(vec3(LARGE.disc, 0, 0), b.disc, kL));
          rL.assign(mix(float(LARGE.rim), b.rim, kL));
        });
        // the small ones where the large are not (each faded to its own mean, so the joined mean holds)
        const notL: TslNode = F1.sub(dL.x);
        disc.assign(vec3(dL.x.add(dS.x.mul(notL)), dL.yz.mul(F1.sub(dS.x)).add(dS.yz.mul(notL))));
        ring.assign(rL.add(rS.mul(notL)));
      });
    });
    // (the lumps a little deeper than the old lace's 0.2, 0.2, 0.16: a sheet drawn crisp has no soft edges left to vary it)
    const lump: TslNode = A.x.sub(0.5).mul(kA).mul(LUMP[0]).add(B.x.sub(0.5).mul(kB).mul(LUMP[1])).add(C.x.sub(0.5).mul(kC).mul(LUMP[2])).toVar();
    // ---- the net (surface.ts FOAM): each size's middle contour, the broad one bent by the drawn-out one and that by
    // the next, each stronger in some places than others
    const s: TslNode = smoothstep(SHARE[0], SHARE[1], cov).toVar();
    const [w0, wA, wB, wC] = NET;
    const U0: Dual = vec3(0.5, 0, 0).toVar();
    If(k0.greaterThan(0), () => {
      U0.assign(field(qw, gx, gy, c0, 0.4, [5.5, 1.7]));
    });
    const bend = (u: Dual, by: Dual, k: number): Dual => vec3(u.x.add(by.x.sub(0.5).mul(k)), u.yz.add(by.yz.mul(k)));
    const r0: Dual = ridge(bend(U0, A, 0.3));
    const rA: Dual = ridge(bend(A, B, 0.25));
    const rB: Dual = ridge(bend(B, C, 0.2));
    const rC: Dual = ridge(C);
    const m0: TslNode = patch.mul(0.36).add(0.82);
    const mA: TslNode = F1.sub(patch).mul(0.36).add(0.82);
    // a size's line strength, as a Dual (its strength's own slow change is left out)
    const line = (r: Dual, k: TslNode, w: TslNode | number): Dual => {
      const up: TslNode = select(r.x.greaterThan(0), F1, F0);
      return vec3(max(r.x, 0), r.yz.mul(up)).mul(k.mul(w));
    };
    const v0: Dual = line(r0, k0, m0.mul(w0)).toVar();
    const vA: Dual = line(rA, kA, mA.mul(wA)).toVar();
    const vB: Dual = line(rB, kB, wB).toVar();
    const vC: Dual = line(rC, kC, wC).toVar();
    // joined as a cube root of summed cubes (a net stays joined however thin; two lines that meet fill their corner)
    const cubes: TslNode = v0.x.mul(v0.x).mul(v0.x).add(vA.x.mul(vA.x).mul(vA.x)).add(vB.x.mul(vB.x).mul(vB.x)).add(vC.x.mul(vC.x).mul(vC.x));
    const net0: TslNode = pow(max(cubes, 1e-6), 1 / 3).toVar();
    const share = (v: Dual): TslNode => v.yz.mul(v.x.mul(v.x));
    const netD0: TslNode = share(v0).add(share(vA)).add(share(vB)).add(share(vC)).div(max(net0.mul(net0), 1e-6));
    // the bubbles bend every edge round them, and the finer sizes fray it
    const bentBy: TslNode = kb.mul(BEND);
    const frayB: TslNode = kB.mul(2 * FRAY[0]);
    const frayC: TslNode = kC.mul(2 * FRAY[1]);
    const net: TslNode = net0.add(disc.x.sub(DISC_SHARE).mul(bentBy)).add(B.x.sub(0.5).mul(frayB)).add(C.x.sub(0.5).mul(frayC)).toVar();
    const netD: TslNode = netD0.add(disc.yz.mul(bentBy)).add(B.yz.mul(frayB)).add(C.yz.mul(frayC));
    // the level the net is cut at falls as the foam thickens (and its own change across the pixel, with the amount's)
    const span = CUT_AT[1] - CUT_AT[0];
    const level: TslNode = mix(float(CUT[0]), float(CUT[1]), clamp(cov.sub(CUT_AT[0]).div(span), 0, 1)).toVar();
    const inSpan: TslNode = select(cov.greaterThan(CUT_AT[0]).and(cov.lessThan(CUT_AT[1])), float((CUT[1] - CUT[0]) / span), float(0));
    const levelD: TslNode = covD.mul(inSpan);
    const across: TslNode = netD.sub(levelD);
    const width: TslNode = max(across.x.abs().add(across.y.abs()).mul(SOFT), 1e-4);
    // the cut, as wide as the pixel (SOFT of it)
    const cut: TslNode = clamp(net.sub(level).div(width).add(0.5), 0, 1);
    // a size whose cells are under the pixel draws no lines: it whitens the share of the ground they held
    const held = (k: TslNode, w: number): TslNode => F1.sub(F1.sub(k).mul(clamp(F1.sub(level.div(w)), 0, 1)));
    const white: TslNode = F1.sub(F1.sub(cut).mul(held(k0, w0)).mul(held(kA, wA)).mul(held(kB, wB)).mul(held(kC, wC))).toVar();
    // round the lines the veil of bubbles: under the pixel a mean, close up the bubbles themselves (the same mean)
    const margin: TslNode = smoothstep(level.mul(0.4), level, net0);
    const onBubbles: TslNode = mix(F1, disc.x.mul(0.85).add(0.15).div(DISC_SHARE * 0.85 + 0.15), kb);
    const veil: TslNode = s.mul(s).mul(VEIL).mul(margin).mul(onBubbles);
    // a sheet close up: the gaps between its bubbles a little clear (the same mean)
    const sheet: TslNode = mix(float(0.8), float(0.98), s)
      .mul(mix(F1, disc.x.mul(0.12).add(0.88).div(DISC_SHARE * 0.12 + 0.88), kb.mul(s)))
      .mul(B.x.sub(0.5).mul(kB.mul(2 * PATCHY[0])).add(1))
      .mul(C.x.sub(0.5).mul(kC.mul(2 * PATCHY[1])).add(1));
    const alpha: TslNode = mix(veil, F1, white.mul(clamp(sheet, 0, 1))).mul(smoothstep(0.02, 0.1, cov)).mul(inp.cover);
    // thin foam is grey with the water under it, a thick sheet the foam's own white; bubbles catch the light, and the
    // rim of a hole is where its bubbles pile up
    const rim: TslNode = F1.sub(smoothstep(0, 0.14, net.sub(level))).mul(cut);
    const shade: TslNode = mix(float(BODY[0]), float(BODY[1]), s)
      .mul(lump.add(1))
      .mul(ring.sub(RING_SHARE).mul(RIM_LIGHT).add(disc.x.sub(DISC_SHARE).mul(0.08)).mul(kb).add(1))
      .mul(rim.mul(0.1).add(1));
    out.assign(vec2(alpha, clamp(shade, 0.3, 1.15)));
  });
  return out;
}
