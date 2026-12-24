// Adapted from slop-newyork (https://github.com/mrdoob/slop-newyork), MIT License, Copyright (c) 2026 Mr.doob
// How what people wear is painted: the cut of a garment (its seams, openings, buttons), the cloth it is cut from (stripes,
// wax prints, tartans, borders), hats, shoes and bags. person-look.ts calls one of these for each part of the body.
import { Fn, If, abs, atan, clamp, cos, dot, float, floor, fract, fwidth, length, max, min, mix, oneMinus, select, sin, smoothstep, step, texture, vec2, vec3 } from './nodes';
import { Part } from './person-form';
import { noiseTexture } from './noise';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** How a top is cut. */
export const enum Cut { TEE, SHIRT, KNIT, SUIT, COAT, ZIP, DRESS, SWIM, JERSEY, KURTA, ROBE, ABAYA, CROSSED, DJELLABA, HIVIS, DRAPED, CASSOCK, PLAIN }
/** How what is worn below is cut. */
export const enum Low { CHINO, JEANS, SHORTS, TIGHT, SKIRT, BRIEF, SPORT, CARGO, HIVIS, PLAIN }
/** What it is cut from. A half added on gives it a border in the second colour. */
export const enum Weave { NONE, STRIPES, PRINT, CHECK, FLOWERS, OPEN, TIE, PIN, WAX, SHUKA, IKAT, BANDS, DOTS, BUTI, KUFIYA, BROCADE, LEAVES }
export const enum Swim { NONE, BIKINI, ONE, BRA }
/** Hats and shoes the paint has to know from one another. */
export const enum HatPaint { PLAIN, KNIT, CAP, STRAW, FELT, HARD, WOUND, VEIL, AGAL, FUR, CHULLO, EMBROIDERED, SKI, BIKE, HABIT, MITRE }
export const enum ShoePaint { SNEAKER, LEATHER, BOOT, FLAT, BARE, SANDAL, FLIPFLOP, SLIPPER, SNOW, SKI }

/** What a painter is handed. */
export interface Paint {
  /** fetches a texel of the person's row */ l: (k: number) => N; unpack: (f: N) => N;
  c: N; flesh: N; rough: N; slope: N; uv: N; q: N; ax: N; y: N; w: N; front: N; seed: N; fuzz: N; fine: N; near: boolean; facing: N;
  is: (k: number) => N; edge: (d: N, soft?: N | number) => N; line: (d: N, half: number) => N;
  /** 1 on skin that a garment leaves bare */ bared: N; /** how near the hole for the arm a place on a trunk is: 1 at its edge */ hole: N;
  /** whether it is a robe that was laid on them as cloth */ laid: N;
}

const rand = (v: N): N => fract(sin(dot(v, vec2(127.1, 311.7))).mul(43758.5453));
const tri = (v: N): N => abs(fract(v).sub(0.5)).mul(2);

/** Cloth of a kind in three colours, at a place on it in metres. `rim` is how far that is from its border. */
const weave = Fn(([kind, s, A, B, C, seed, rim]: N[]) => {
  const c = vec3(A).toVar(), k = floor(kind).toVar(), P = vec2(s).toVar(), f = max(fwidth(P.x), fwidth(P.y)).max(1e-5).toVar(), sd = float(seed).toVar(), R = float(rim).toVar(), fr = fwidth(R).max(1e-5).toVar();
  const seen = (size: number): N => smoothstep(size * 0.42, size * 0.16, f), soft = (d: N, scale: number): N => smoothstep(f.mul(scale), f.mul(scale).negate(), d);
  If(k.equal(Weave.STRIPES), () => { 
      // fine, middling or broad; narrow on a wide ground, even, or two by two
      const own = (n: number) => fract(sd.mul(n)), pick = own(3.7), size = mix(mix(float(15), float(23), own(5.3)), mix(mix(float(34), float(52), own(5.3)), mix(float(6), float(10), own(5.3)), step(0.82, pick)), step(0.58, pick)), thick = mix(0.24, 0.52, own(7.9)), g = tri(P.y.mul(size));
      const e = f.mul(size).mul(2), line = smoothstep(e, e.negate(), g.sub(thick)).mul(float(1).sub(smoothstep(e, e.negate(), g.sub(thick.mul(0.36))).mul(step(0.80, own(11.3)))));
      c.assign(mix(mix(A, B, thick.mul(0.8)), mix(A, B, line), smoothstep(float(0.42).div(size), float(0.16).div(size), f)));
    })
    .ElseIf(k.equal(Weave.PIN), () => { c.assign(mix(A, B, soft(tri(P.x.mul(62)).sub(0.30), 124).mul(0.45).mul(seen(0.016)))); })
    .ElseIf(k.equal(Weave.CHECK), () => {
      // bands that cross, darker where they meet; fine or broad, faint or strong, with or without the thin line between
      const own = (n: number) => fract(sd.mul(n)), size = mix(mix(float(7), float(14), own(5.3)), mix(float(18), float(34), own(5.3)), step(0.45, own(3.7))), broad = mix(0.26, 0.62, own(7.9)), g = tri(P.mul(vec2(size, size.mul(mix(0.72, 1, own(11.3)))))), a = soft(g.x.sub(broad), 52), b = soft(g.y.sub(broad), 52), t = soft(abs(tri(P.x.mul(size)).sub(0.86)).sub(0.05), 52).max(soft(abs(tri(P.y.mul(size)).sub(0.86)).sub(0.05), 52));
      const near = mix(mix(A, B, a.add(b).mul(mix(0.26, 0.48, own(13.1)))), C, t.mul(own(17.7).mul(0.75)));
      c.assign(mix(mix(A, B, 0.42), near, smoothstep(float(0.42).div(size), float(0.16).div(size), f)));
    }).ElseIf(k.equal(Weave.FLOWERS), () => {
      const S = float(34), g = P.mul(S).add(sd), i = floor(g), r1 = rand(i), r2 = fract(r1.mul(91.7)), v = fract(g).sub(0.5).sub(vec2(r1, r2).sub(0.5).mul(0.4)), a = atan(v.y, v.x).add(r1.mul(6)), d = length(v), sm = f.mul(S);
      const flower = smoothstep(sm, sm.negate(), d.sub(cos(a.mul(5)).mul(0.07).add(0.25))).mul(step(0.30, r2)), blades = smoothstep(sm, sm.negate(), d.sub(abs(cos(a.mul(2))).mul(0.30).add(0.10))).mul(step(r2, 0.55));
      c.assign(mix(mix(A, B, 0.22), mix(mix(A, C, blades.mul(0.75)), mix(B, vec3(0.9, 0.85, 0.78), smoothstep(0.12, 0.06, d).mul(0.6)), flower), smoothstep(0.42, 0.18, sm)));
    }).ElseIf(k.equal(Weave.LEAVES), () => {
      // big open flowers over pairs of long leaves
      const S = 8.5, sm = f.mul(S), g = P.mul(S).add(sd), near = vec3(A).toVar();
      for (const o of [0, 0.5]) {
        const h = g.add(vec2(o, o * 1.6)), i = floor(h), r = rand(i.add(o * 7)), t = r.mul(6.28318), v = fract(h).sub(0.5), u = vec2(v.x.mul(cos(t)).add(v.y.mul(sin(t))), v.y.mul(cos(t)).sub(v.x.mul(sin(t)))), body = abs(u.y).sub(oneMinus(u.x.div(0.47).pow(2)).mul(0.13)), rib = abs(u.y).sub(0.008);
        near.assign(mix(near, mix(C, mix(C, A, 0.5), smoothstep(sm, sm.negate(), rib)), smoothstep(sm, sm.negate(), body).mul(o ? 0.55 : 0.9)));
      }
      const h = g.add(vec2(0.31, 0.77)), i = floor(h), r = rand(i.add(3.1)), v = fract(h).sub(0.5).sub(vec2(r, fract(r.mul(37))).sub(0.5).mul(0.24)), a = atan(v.y, v.x).add(r.mul(6)), d = length(v), lobes = abs(cos(a.mul(2.5))).pow(0.45), petal = d.sub(lobes.mul(0.115).add(0.205)), on = smoothstep(sm, sm.negate(), petal).mul(step(0.38, fract(r.mul(91.7))));
      near.assign(mix(near, mix(mix(B, C, smoothstep(0.10, 0.03, d).mul(0.75)), mix(B, A, 0.35), smoothstep(0.55, 0.30, lobes).mul(smoothstep(0.03, 0.12, d)).mul(0.8)), on));
      c.assign(mix(mix(mix(A, B, 0.26), C, 0.18), near, smoothstep(0.42, 0.16, sm)));
    }).ElseIf(k.equal(Weave.WAX), () => {
      // roundels in a half-dropped repeat, rings and rays, with a ground that is itself patterned
      const S = 5.2, g = P.mul(S).add(sd.mul(0.37)), col = floor(g.x), h = vec2(fract(g.x), fract(g.y.add(col.mul(0.5)))).sub(0.5), d = length(h), a = atan(h.y, h.x), sm = f.mul(S);
      const ring = (r: number, t: number): N => smoothstep(sm.add(t), float(t).sub(sm).max(0), abs(d.sub(r))), ray = tri(a.mul(1.909859)), petal = smoothstep(sm, sm.negate(), d.sub(ray.mul(0.10).add(0.24)));
      const ground = smoothstep(sm.mul(6), sm.mul(6).negate(), tri(g.x.mul(5).add(g.y.mul(2.5))).add(tri(g.y.mul(5).sub(g.x.mul(2.5)))).sub(0.62)).mul(smoothstep(0.09, 0.05, sm));
      const near = mix(A, C, ground.mul(0.7)).toVar();
      near.assign(mix(near, B, petal)); near.assign(mix(near, A, ring(0.17, 0.02))); near.assign(mix(near, C, smoothstep(sm, sm.negate(), d.sub(0.09)))); near.assign(mix(near, C, ring(0.40, 0.014)));
      near.mulAssign(oneMinus(smoothstep(0.93, 1, texture(noiseTexture(), P.mul(3.1)).b.add(0.25)).mul(0.25)));
      c.assign(mix(mix(mix(A, B, 0.36), C, 0.16), near, smoothstep(0.40, 0.16, sm)));
    }).ElseIf(k.equal(Weave.SHUKA), () => {
      // a red check: bars of dark blue, thinner ones between, brightest where only the red runs
      const g = P.mul(7.5), bar = (v: N): N => smoothstep(0.30, 0.22, tri(v)).add(smoothstep(0.10, 0.05, abs(tri(v).sub(0.72))).mul(0.6)), sm = f.mul(7.5), k2 = smoothstep(0.40, 0.14, sm), x = mix(float(0.42), bar(g.x), k2), z = mix(float(0.42), bar(g.y), k2);
      c.assign(mix(A, B, x.mul(0.62).add(z.mul(0.62)).min(1))); c.assign(mix(c, C, smoothstep(0.93, 0.97, tri(g.x.add(0.5))).max(smoothstep(0.93, 0.97, tri(g.y.add(0.5)))).mul(k2).mul(0.45)));
    }).ElseIf(k.equal(Weave.IKAT), () => {
      // lozenges with feathered edges, in columns
      const S = 8, g = vec2(P.x.mul(S), P.y.mul(S * 0.55)), jag = texture(noiseTexture(), vec2(P.x.mul(22), P.y.mul(1.2)).add(sd)).b.sub(0.5).mul(0.22), d = tri(g.x).add(tri(g.y.add(floor(g.x).mul(0.5)).add(jag))), sm = f.mul(S * 2);
      const near = mix(mix(A, B, smoothstep(0.86, 0.80, d)), C, smoothstep(0.42, 0.36, d)).toVar(); near.assign(mix(near, vec3(0.8, 0.76, 0.68), smoothstep(0.06, 0.02, abs(d.sub(1.02))).mul(0.7)));
      c.assign(mix(mix(mix(A, B, 0.35), C, 0.15), near, smoothstep(0.6, 0.2, sm)));
    }).ElseIf(k.equal(Weave.BANDS), () => {
      // woven stripes of many widths, some with small figures in them
      const v = P.y.mul(9).add(sd), i = floor(v), r = rand(vec2(i, 3.7)), g = fract(v), hue = select(r.lessThan(0.34), vec3(A), select(r.lessThan(0.58), vec3(B), select(r.lessThan(0.78), vec3(C), mix(vec3(B), vec3(C).mul(1.4), 0.5))));
      const thin = smoothstep(0.02, 0.0, abs(g.sub(0.12)).sub(0.05)).max(smoothstep(0.02, 0.0, abs(g.sub(0.88)).sub(0.05))), fig = step(tri(P.x.mul(34)).add(tri(v.mul(1)).mul(0.9)), 0.9).mul(step(0.55, fract(r.mul(17.3)))).mul(smoothstep(0.30, 0.36, g)).mul(smoothstep(0.70, 0.64, g)), sm = f.mul(9);
      c.assign(mix(mix(mix(A, B, 0.33), C, 0.25), mix(mix(hue, vec3(0.75, 0.70, 0.62), thin.mul(0.55)), vec3(0.72, 0.62, 0.40), fig.mul(0.75)), smoothstep(0.5, 0.2, sm)));
    }).ElseIf(k.equal(Weave.DOTS), () => { const g = P.mul(42), i = floor(g), v = fract(g.add(vec2(i.y.mul(0.5), 0))).sub(0.5); c.assign(mix(mix(A, B, 0.10), mix(A, B, smoothstep(0.24, 0.18, length(v))), seen(0.024))); })
    .ElseIf(k.equal(Weave.BUTI), () => {
      // small drops, each in its place
      const g = P.mul(vec2(15, 13)), i = floor(g.y), v = fract(vec2(g.x.add(i.mul(0.5)), g.y)).sub(0.5), p = v.sub(vec2(0, -0.04)), drop = length(vec2(p.x.add(p.y.mul(p.y).mul(1.2)), p.y.mul(0.72))).sub(p.y.mul(-0.22).add(0.13)), sm = f.mul(15), on = smoothstep(sm, sm.negate(), drop), eye = smoothstep(sm, sm.negate(), length(p.add(vec2(0, 0.05))).sub(0.06));
      c.assign(mix(mix(A, B, 0.12), mix(mix(A, B, on.mul(0.85)), C, eye.mul(0.8)), smoothstep(0.42, 0.16, sm)));
    }).ElseIf(k.equal(Weave.KUFIYA), () => {
      // a net of hooked checks, and heavier bars along the edge
      const g = P.mul(68), v = fract(g).sub(0.5), i = floor(g), net = step(abs(abs(v.x).add(abs(v.y)).sub(0.34)), 0.13).max(step(max(abs(v.x), abs(v.y)), 0.09)), hook = step(0.5, fract(i.x.add(i.y).mul(0.5))), sm = f.mul(68);
      const near = mix(A, B, net.mul(mix(float(0.9), float(0.75), hook)));
      c.assign(mix(mix(A, B, 0.46), near, smoothstep(0.55, 0.22, sm)));
      c.assign(mix(c, B, smoothstep(fr, fr.negate(), abs(R.sub(0.045)).sub(0.009)).max(smoothstep(fr, fr.negate(), abs(R.sub(0.075)).sub(0.006))).mul(0.85)));
    }).ElseIf(k.equal(Weave.BROCADE), () => { const g = P.mul(14), i = floor(g.y), v = fract(vec2(g.x.add(i.mul(0.5)), g.y)).sub(0.5), d = length(v), a = atan(v.y, v.x), sm = f.mul(14), on = smoothstep(sm, sm.negate(), abs(d.sub(0.32)).sub(0.035)).max(smoothstep(sm, sm.negate(), d.sub(cos(a.mul(4)).mul(0.06).add(0.17)))); c.assign(mix(mix(A, B, 0.14), mix(A, B, on.mul(0.32)), smoothstep(0.4, 0.16, sm))); });
  // a woven border: a broad band with lines and a row of small points
  const broad = smoothstep(fr, fr.negate(), R.sub(0.058)), thin = smoothstep(fr, fr.negate(), abs(R.sub(0.070)).sub(0.0035)), teeth = step(tri(P.x.mul(26)), clamp(R.sub(0.058).div(0.022), 0, 1).oneMinus().mul(0.8)).mul(step(0.058, R)).mul(step(R, 0.08)).mul(smoothstep(0.02, 0.008, f)), rows = smoothstep(fr, fr.negate(), abs(R.sub(0.030)).sub(0.010));
  const lined = mix(mix(c, B, broad.max(thin).max(teeth.mul(0.8))), C, rows.mul(broad).mul(0.65));
  return select(fract(kind).greaterThan(0.25), lined, c);
});

// ------------------------------------------------------------------------------------------------ tops

/** Skin over the chest and the back, where nothing is worn: what makes a body of a shape. */
function torso(K: Paint): N {
  const { ax, y, q, front, flesh, l } = K, c = vec3(flesh).toVar(), man = oneMinus(l(6).w), chest = smoothstep(0.018, 0.006, length(vec2(ax.sub(0.098), y.sub(1.328)))).mul(front).mul(man), navel = smoothstep(0.011, 0.003, length(vec2(q.x, y.sub(1.075).mul(0.7)))).mul(front);
  c.mulAssign(mix(vec3(1), vec3(0.66, 0.50, 0.46), chest.mul(0.75)));
  c.mulAssign(oneMinus(navel.mul(0.45)));
  // under the breast, down the middle, over the collar bones
  c.mulAssign(oneMinus(smoothstep(0.016, 0, abs(y.sub(1.290).add(ax.sub(0.09).pow(2).mul(-2.2)))).mul(front).mul(smoothstep(0.17, 0.12, ax)).mul(man).mul(0.13)));
  c.mulAssign(oneMinus(smoothstep(0.014, 0, ax).mul(smoothstep(1.02, 1.12, y)).mul(smoothstep(1.44, 1.38, y)).mul(0.10)));
  c.mulAssign(smoothstep(0.010, 0, abs(y.sub(1.462).sub(ax.mul(0.09)))).mul(smoothstep(0.015, 0.04, ax)).mul(front).mul(0.10).add(1));
  return c;
}

export function paintTop(K: Paint): void {
  const { c, l, unpack, q, ax, y, uv, w, front, seed, fine, edge, line, is, rough, slope, bared, flesh, near, fuzz, hole } = K;
  const lC = l(2).toVar(), lD = l(3).toVar(), lF = l(5).toVar(), lG = l(6).toVar(), lH = l(7).toVar(), nk = l(10).toVar(), lX = l(11).toVar(), lZ = l(12).toVar();
  const cut = lF.x, cloth = lF.z.toVar(), hem = lH.x, cutIs = (k: number): N => cut.equal(k), body = is(Part.TOP), sleeve = is(Part.SLEEVE), collar = is(Part.COLLAR);
  const A = unpack(lC.z).toVar(), inner = unpack(lC.w).toVar(), B = unpack(lD.y).toVar(), C = unpack(lZ.w).toVar(), under = uv.x.greaterThan(0.9).toVar();
  // straight on a front and a back sewn together at the sides; round the arm on a sleeve
  const panel = q.x.mul(ax.div(0.18).pow(4).mul(0.35).add(1)).add(step(q.z, 0).mul(0.37)), at = select(sleeve, vec2(uv.x, uv.y.negate().add(1.43)), vec2(panel, y)), end = select(sleeve, l(11).x.abs().sub(uv.y), y.sub(hem));
  c.assign(weave(cloth, at, A, B, C, seed, end));
  // the turned-down edge of a collar is stitched, and what is under it lies in its shadow
  c.mulAssign(oneMinus(line(uv.y.sub(0.0375), 0.0008).mul(collar.and(cutIs(Cut.SHIRT).or(cutIs(Cut.ROBE)).or(cutIs(Cut.TEE))).select(0.35, 0))));
  // what lies under an open front: a shirt, or whatever else is worn there
  const open = body.and(under).toVar(), tie = cloth.equal(Weave.TIE);
  const half = select(cutIs(Cut.SUIT), y.sub(1.165).mul(0.30).clamp(0, 0.075), select(cutIs(Cut.COAT), y.sub(1.20).mul(0.34).clamp(0, 0.09), float(0.045))).toVar();

  If(open, () => {
    const shirt = inner.mul(mix(float(0.70), float(1), smoothstep(0.0, 0.03, half.sub(ax)))).toVar();
    // without a tie, a jacket goes over a shirt open at the neck or over a plain round one
    const suit = cutIs(Cut.SUIT), round = suit.not().or(fract(seed.mul(5.37)).lessThan(0.38)).and(tie.not()).toVar(), loose = suit.and(tie.not()).and(round.not()).toVar(), vee = y.sub(1.408).sub(ax.mul(1.30)).toVar();
    shirt.mulAssign(oneMinus(line(q.x, 0.0012).mul(select(suit.and(round.not()), 0.18, 0))));
    const fall = vee.add(0.064).toVar(), turnedDown = edge(fall.negate()).mul(edge(float(1.398).add(ax.mul(0.10)).sub(y))).mul(loose.select(1, 0)).toVar();
    shirt.mulAssign(turnedDown.mul(0.05).add(1).mul(oneMinus(smoothstep(-0.012, 0.0, fall).mul(step(fall, 0)).mul(step(1.392, y)).mul(loose.select(0.26, 0)))));
    // the shirt's collar under the jacket's, the knot between its points
    const wing = y.sub(1.480).add(ax.mul(0.95)), flap = smoothstep(-0.012, 0.0, wing.negate()).mul(step(ax, 0.050)).mul(step(1.415, y)), points = tie.select(1, 0);
    shirt.mulAssign(oneMinus(line(wing, 0.0012).mul(step(ax, 0.050)).mul(points).mul(0.22)).mul(oneMinus(smoothstep(0.010, 0.0, wing.negate()).mul(step(wing, 0)).mul(flap).mul(points).mul(0.12))));
    const knot = step(1.430, y).mul(step(y, 1.474)), width = select(knot.greaterThan(0.5), mix(float(0.0115), float(0.019), smoothstep(1.430, 1.466, y)), mix(float(0.034), float(0.0125), smoothstep(1.16, 1.43, y))), t = edge(ax.sub(width)).mul(step(y, 1.474)).mul(edge(wing.sub(0.006)));
    shirt.assign(mix(shirt, B.mul(oneMinus(line(y.sub(1.430), 0.0025).mul(0.5))).mul(mix(float(0.75), float(1), step(0.5, fract(q.x.add(y).mul(60))).mul(fine).add(oneMinus(fine).mul(0.5)))), t.mul(tie.select(1, 0))));
    // below the shirt, a belt and the trousers' waist
    c.assign(mix(unpack(lD.x), shirt, smoothstep(0.985, 0.99, y)));
    bared.assign(edge(float(1.452).add(ax.div(0.075).pow(2).mul(0.05)).sub(y)).mul(round.select(1, 0)).max(edge(vee.negate()).mul(loose.select(1, 0))));
    If(uv.x.greaterThan(19), () => { c.assign(A.mul(0.45)); bared.assign(0); });
  }).ElseIf(cutIs(Cut.SUIT), () => {
    // lapels turned back either side, a button below, pockets
    const d = ax.sub(half), lapel = edge(d.sub(0.034).add(smoothstep(1.41, 1.37, y).mul(smoothstep(1.24, 1.30, y).oneMinus()).mul(0.02))).mul(front).mul(step(1.18, y)).mul(step(y, 1.455)), notch = line(y.sub(1.405).add(d.mul(0.5)), 0.0014).mul(lapel);
    // it lies on the chest: a soft shadow beyond its edge, light along it
    const out = d.sub(0.034), on = step(1.18, y).mul(step(y, 1.465)).mul(front);
    c.mulAssign(oneMinus(smoothstep(0.016, 0.0, out).mul(step(0, out)).mul(on).mul(0.26)).mul(lapel.mul(0.06).add(1)).mul(oneMinus(notch.mul(0.45))));
    slope.x.subAssign(smoothstep(0.006, 0.0, abs(out.add(0.003))).mul(on).mul(q.x.sign()).mul(0.5));
    c.mulAssign(oneMinus(edge(length(vec2(q.x.sub(0.012), y.sub(1.135))).sub(0.008)).mul(front).mul(0.55)).mul(oneMinus(edge(length(vec2(q.x.sub(0.014), y.sub(1.045))).sub(0.008)).mul(front).mul(0.45))));
    c.mulAssign(oneMinus(line(y.sub(0.985).sub(ax.mul(0.12)), 0.0016).mul(edge(abs(ax.sub(0.105)).sub(0.045))).mul(front).mul(body.select(0.5, 0))));
    c.assign(mix(c, inner, smoothstep(0.540, 0.542, uv.y).mul(sleeve.select(1, 0)).mul(tie.select(1, 0))));
  }).ElseIf(cutIs(Cut.COAT).or(cutIs(Cut.ZIP)), () => {
    const gap = lX.w.greaterThan(9.5), coat = cutIs(Cut.COAT), seamX = coat.select(half.add(0.03), float(0.0)), quilt = abs(lH.y.sub(2.5)).lessThan(1);
    c.mulAssign(oneMinus(line(ax.sub(half).sub(0.034), 0.0018).mul(step(1.18, y)).mul(step(y, 1.45)).mul(front).mul(body.and(coat).and(gap.not()).select(0.45, 0))));
    // worn open, its lapels follow the edge, with a notch and a soft shadow; a zip's teeth run down one that has them
    const lip = ax.sub(coat.select(mix(float(0.044), float(0.066), smoothstep(1.24, 1.44, y)), y.sub(1.30).mul(y.greaterThan(1.30).select(-0.025, -0.042)).add(0.045))).toVar(), wide = smoothstep(1.16, 1.36, y).mul(0.050).sub(smoothstep(1.385, 1.375, y).mul(smoothstep(1.30, 1.375, y)).mul(0.012)).toVar(), on = body.and(gap).select(front, 0).toVar(), turned = on.mul(coat.select(1, 0)).mul(step(1.18, y)).mul(step(y, 1.47)).toVar(), beyond = lip.sub(wide).toVar();
    c.mulAssign(oneMinus(smoothstep(0.018, 0.0, beyond).mul(step(0, beyond)).mul(turned).mul(0.34)).mul(edge(beyond).mul(turned).mul(0.08).add(1)).mul(oneMinus(line(y.sub(1.382).add(lip.mul(0.35)), 0.0014).mul(edge(beyond)).mul(turned).mul(0.5))));
    slope.x.subAssign(smoothstep(0.006, 0.0, abs(beyond.add(0.003))).mul(turned).mul(q.x.sign()).mul(0.5));
    c.assign(mix(c, vec3(0.30, 0.29, 0.28), edge(lip.sub(0.007)).mul(on).mul(coat.select(0, 0.55))));
    // buttons on a coat, a zip on anything else; slanted pockets on both
    const side = coat.select(q.x.sub(0.045), q.x), b = length(vec2(ax.sub(0.030), fract(y.sub(0.02).div(0.135)).sub(0.5).mul(0.135))).sub(0.0105), shut = body.and(gap.not()).select(front, 0);
    c.mulAssign(oneMinus(line(side, 0.0022).mul(step(y, coat.select(float(1.2), float(1.6)))).mul(shut).mul(0.55)).mul(oneMinus(edge(b).mul(step(y, 1.22)).mul(shut).mul(coat.select(0.55, 0)))));
    c.assign(mix(c, vec3(0.30, 0.29, 0.28), line(q.x, 0.0026).mul(shut).mul(coat.select(0, 0.5)).mul(seamX.add(1).min(1))));
    const pk = line(ax.sub(0.115).add(y.sub(1.0).mul(0.28)), 0.0022).mul(edge(abs(y.sub(1.0)).sub(0.075))).mul(front).mul(body.select(1, 0));
    c.mulAssign(oneMinus(pk.mul(0.55)));
    // down in rows, each a roll of its own between two lines of stitching that pucker it
    If(quilt, () => {
      const s = select(sleeve, uv.y.div(0.066), y.sub(abs(q.z).div(length(q.xz).max(0.05)).mul(0.03)).div(0.075)).toVar(), k = fract(s).mul(2).sub(1).negate().toVar(), far = smoothstep(0.45, 0.15, fwidth(s)).toVar(), sewn = abs(k).pow(6).toVar();
      const wave = texture(noiseTexture(), vec2(select(sleeve, uv.x.mul(2.2), atan(q.x, q.z).mul(0.42)).add(s.mul(0.02)), s.mul(0.09).add(floor(s.add(0.5)).mul(0.37)))).b.sub(0.5);
      slope.y.addAssign(k.mul(0.42).add(k.mul(sewn).mul(0.75)).mul(sleeve.select(-1, 1)).mul(far)); slope.x.addAssign(wave.mul(sewn.mul(0.9).add(0.22)).mul(1.7).mul(far));
      c.mulAssign(oneMinus(sewn.mul(0.42).add(edge(oneMinus(abs(k)).mul(0.0375).sub(0.0012)).mul(0.35)).mul(far)));
    });
    // two colours across the chest, on some
    c.assign(mix(c, B, step(1.31, y).mul(sleeve.select(step(uv.y, 0.10), 1)).mul(lX.w.mod(10).equal(3).select(1, 0))));
  }).ElseIf(cutIs(Cut.KNIT), () => {
    const e = select(sleeve, float(0.507).sub(uv.y), y.sub(hem).sub(0.048)), rib = smoothstep(0.002, -0.002, e), ribs = tri(select(sleeve, uv.x.mul(330), atan(q.x, q.z).mul(26))), on = collar.select(0, 1);
    c.mulAssign(oneMinus(rib.mul(on).mul(mix(float(0.10), ribs.mul(0.30), fine))).mul(oneMinus(line(e, 0.0016).mul(on).mul(0.3))));
    If(lH.y.equal(1).and(body), () => {
      // a pouch in front and two cords
      const pouch = max(ax.sub(mix(float(0.125), float(0.075), smoothstep(1.02, 1.12, y))), abs(y.sub(1.045)).sub(0.080));
      c.mulAssign(oneMinus(line(pouch, 0.0016).mul(front).mul(0.42)));
      const cord = edge(abs(ax.sub(0.034).add(sin(y.mul(30)).mul(0.002))).sub(0.0026)).mul(step(1.30, y)).mul(step(y, 1.455)).mul(front);
      c.assign(mix(c, B.mul(0.8), cord.mul(0.8)));
    });
  }).ElseIf(cutIs(Cut.SHIRT).or(cutIs(Cut.KURTA)).or(cutIs(Cut.ROBE)), () => {
    // a placket, buttons, a pocket: as far down as each has them
    const to = select(cutIs(Cut.SHIRT), float(0), select(cutIs(Cut.ROBE), float(1.13), float(1.17))), on = front.mul(step(to, y)).mul(body.select(1, 0)), plk = line(abs(q.x).sub(0.014), 0.0011), btn = edge(length(vec2(q.x, fract(y.div(0.088)).sub(0.5).mul(0.088))).sub(0.0050));
    slope.x.subAssign(smoothstep(0.003, 0.0, abs(abs(q.x).sub(0.0145))).mul(q.x.sign()).mul(on).mul(0.45));
    c.assign(mix(c, mix(c, vec3(0.55), 0.35), btn.mul(on)));
    c.mulAssign(oneMinus(plk.mul(on).mul(0.14)).mul(oneMinus(line(length(vec2(q.x, fract(y.div(0.088)).sub(0.5).mul(0.088))).sub(0.0054), 0.0006).mul(on).mul(0.5))).mul(oneMinus(line(y.sub(to), 0.0012).mul(edge(ax.sub(0.014))).mul(front).mul(body.select(0.3, 0)))));
    const pocket = max(abs(q.x.sub(0.082)).sub(0.048), abs(y.sub(1.315)).sub(0.055));
    c.mulAssign(oneMinus(line(pocket, 0.0011).mul(front).mul(body.select(0.13, 0)).mul(cutIs(Cut.KURTA).or(lG.w.greaterThan(0.5)).select(0, 1))));
    c.mulAssign(oneMinus(line(uv.y.sub(0.488), 0.0011).mul(sleeve.select(0.3, 0)).mul(cutIs(Cut.SHIRT).select(1, 0))));
    // open at the sides from the hip
    const slit = line(abs(atan(q.x, q.z)).sub(1.5708).mul(0.17), 0.003).mul(step(y, 0.80)).mul(body.select(1, 0)).mul(cutIs(Cut.KURTA).select(0.75, 0));
    c.mulAssign(oneMinus(slit));
    // worked in thread round the neck and down the placket, on some
    const trim = edge(ax.sub(0.030)).mul(on).max(collar.select(1, 0)).mul(cutIs(Cut.KURTA).and(fract(cloth).greaterThan(0.25)).select(0.8, 0));
    c.assign(mix(c, mix(B, A, tri(y.mul(70)).mul(tri(q.x.mul(70))).mul(fine)), trim));
  }).ElseIf(cutIs(Cut.TEE).or(cutIs(Cut.DRESS)).or(cutIs(Cut.PLAIN)), () => {
    const hems = line(y.sub(hem).sub(0.018), 0.0011).mul(body.select(0.28, 0)).add(line(uv.y.sub(lX.x.abs().sub(0.016)), 0.0011).mul(sleeve.select(0.28, 0)));
    c.mulAssign(oneMinus(hems).mul(oneMinus(line(y.sub(1.115), 0.003).mul(body.and(cutIs(Cut.DRESS)).select(0.35, 0)))));
    // a mark on the chest: a ring, a small one over the heart, or a line of something like words
    const kind = fract(seed.mul(5.7)), ring = abs(length(vec2(q.x, y.sub(1.315))).sub(0.040)).sub(0.010), cell = floor(vec2(q.x.mul(62), 0).add(seed)), tall = fract(sin(cell.x.mul(12.99)).mul(43758.5));
    const word = max(ax.sub(0.075), abs(y.sub(1.325)).sub(tall.mul(0.006).add(0.007))), gaps = step(0.22, fract(q.x.mul(62).add(seed))).mul(step(0.12, tall)), small = length(vec2(q.x.sub(0.085), y.sub(1.36))).sub(0.014);
    const ink = select(kind.lessThan(0.25), edge(ring), select(kind.lessThan(0.65), edge(small), edge(word).mul(mix(float(0.7), gaps, fine))));
    c.assign(mix(c, B, ink.mul(front).mul(body.and(cloth.equal(Weave.PRINT)).select(0.85, 0))));
  }).ElseIf(cutIs(Cut.JERSEY), () => {
    // a side's shirt: its number behind, small in front, and a stripe down the arm
    const n = l(15).x.max(1), back = step(q.z, 0), digit = (v: N, p: N, s: N): N => {
      const u = p.div(s).toVar(), X = abs(u.x), Y = u.y, bar = (d: N): N => step(d, 0.13), seg = (i: number): N => stroke(v, i);
      const top = bar(abs(Y.sub(0.87))).mul(step(X, 0.5)), midd = bar(abs(Y)).mul(step(X, 0.5)), bot = bar(abs(Y.add(0.87))).mul(step(X, 0.5)), L = bar(abs(u.x.add(0.45))), Rr = bar(abs(u.x.sub(0.45))), hi = step(0, Y).mul(step(Y, 1)), lo = step(Y, 0).mul(step(-1, Y));
      return max(max(max(top.mul(seg(0)), midd.mul(seg(3))), max(bot.mul(seg(6)), L.mul(hi).mul(seg(1)))), max(max(Rr.mul(hi).mul(seg(2)), L.mul(lo).mul(seg(4))), Rr.mul(lo).mul(seg(5))));
    };
    const tens = floor(n.div(10)), ones = n.sub(tens.mul(10)), two = step(1, tens), put = (p: N, s: number): N => max(digit(ones, p.sub(vec2(two.mul(s * 0.72).sub(n.equal(1).select(s * 0.45, 0)), 0)), float(s)), digit(tens, p.add(vec2(s * 0.72, 0)), float(s)).mul(two));
    const num = put(vec2(q.x.negate(), y.sub(1.27)), 0.085).mul(back).max(put(vec2(q.x.sub(0.08), y.sub(1.335)), 0.028).mul(front)).mul(body.select(1, 0));
    c.assign(mix(c, B, num));
    c.assign(mix(c, B, sleeve.select(edge(abs(fract(uv.x.div(0.35).add(0.5)).sub(0.5)).mul(0.35).sub(0.012)).max(edge(abs(uv.y.sub(lX.x.abs()).add(0.012)).sub(0.007))), collar.select(1, 0))));
    rough.assign(0.7);
  }).ElseIf(cutIs(Cut.HIVIS), () => {
    // fluorescent, with two bands round the body, one up over each shoulder and two round the arm
    const bands = edge(abs(y.sub(1.09)).sub(0.025)).max(edge(abs(y.sub(0.98)).sub(0.025))).max(edge(abs(ax.sub(0.095)).sub(0.025)).mul(step(1.10, y))), arms = edge(abs(uv.y.sub(0.33)).sub(0.025)).max(edge(abs(uv.y.sub(0.43)).sub(0.025))), on = select(body, bands, sleeve.select(arms, 0));
    c.assign(mix(c, vec3(0.62, 0.64, 0.65), on)); c.mulAssign(oneMinus(line(q.x, 0.002).mul(front).mul(body.select(0.5, 0))));
    rough.assign(mix(float(0.75), float(0.35), on));
  }).ElseIf(cutIs(Cut.ABAYA).or(cutIs(Cut.DJELLABA)), () => {
    // one seam down the front; braid along it, round the sleeves' ends and the hem
    const dj = cutIs(Cut.DJELLABA), braid = line(ax.sub(0.011), 0.0016).mul(front).mul(body.select(1, 0)), knots = edge(length(vec2(q.x, fract(y.div(0.034)).sub(0.5).mul(0.034))).sub(0.0065)).mul(front).mul(step(1.12, y)).mul(body.select(1, 0)), cuffs = edge(end.sub(0.022)).mul(collar.select(0, 1)), trimmed = fract(cloth).greaterThan(0.25);
    c.mulAssign(oneMinus(line(q.x, 0.0016).mul(front).mul(body.select(0.45, 0)).mul(step(y, 1.42))));
    c.assign(mix(c, mix(A, B, 0.7), braid.max(knots).mul(dj.select(0.75, 0)))); c.assign(mix(c, B, cuffs.mul(trimmed.select(0, 0.0))));
    rough.assign(dj.select(float(0.9), float(0.78)));
  }).ElseIf(cutIs(Cut.CROSSED), () => {
    // the left side laid over the right: an edge from the neck to under the right arm or to the sash, with a band along it
    const steep = nk.w.lessThan(1.3), kim = steep.select(1, 0), on = front.mul(body.select(1, 0)).toVar();
    // a kimono's collar comes from both sides of the neck and crosses at the breast
    const leftEdge = q.x.sub(y.sub(1.330).mul(0.46)), rightEdge = q.x.negate().sub(y.sub(1.330).mul(0.46)), bandL = edge(abs(leftEdge.sub(0.026)).sub(0.022)), bandR = edge(abs(rightEdge.sub(0.026)).sub(0.022)).mul(step(1.34, y)).mul(step(leftEdge, 0.004)), low = step(0.98, y);
    c.assign(mix(c, B, bandL.max(bandR).mul(on).mul(kim).mul(low).mul(step(y, 1.5))));
    c.mulAssign(oneMinus(line(leftEdge.sub(0.004), 0.0022).mul(on).mul(kim).mul(0.45)));
    // a deel closes on the right shoulder and down the side
    const curve = select(q.x.greaterThan(-0.03), y.sub(1.47), y.sub(1.47).sub(q.x.add(0.03).mul(1.15))), trim = edge(abs(curve).sub(0.010)).mul(step(-0.155, q.x)).mul(step(q.x, 0.05)).mul(on).mul(oneMinus(kim));
    c.assign(mix(c, B, trim));
    // the sash
    const sash = lX.w.mod(10).mul(0.012), belt = edge(abs(y.sub(lX.y)).sub(sash.max(0.0001))).mul(step(0.5, lX.y)).mul(body.select(1, 0));
    c.assign(mix(c, C.mul(mix(float(0.72), float(1.05), tri(y.mul(38).add(q.x.mul(3))).mul(fine).add(oneMinus(fine).mul(0.5)))), belt));
    c.assign(mix(c, B, edge(end.sub(0.03)).mul(sleeve.select(1, 0)).mul(fract(cloth).greaterThan(0.25).select(0.9, 0))));
  }).ElseIf(cutIs(Cut.DRAPED), () => { rough.assign(0.85); })
    .ElseIf(cutIs(Cut.CASSOCK), () => {
      const btn = edge(length(vec2(q.x, fract(y.div(0.045)).sub(0.5).mul(0.045))).sub(0.0055)).mul(front).mul(body.select(1, 0));
      c.mulAssign(oneMinus(line(q.x.sub(0.012), 0.0013).mul(front).mul(body.select(0.35, 0)))); c.assign(mix(c, C, btn)); c.assign(mix(c, C, edge(abs(y.sub(1.11)).sub(0.045)).mul(body.select(1, 0)).mul(step(0.02, length(C.sub(A))))));
      c.assign(mix(c, vec3(0.86), collar.select(edge(ax.sub(0.022)).mul(front), 0)));
    });

  // ---- where the pieces are sewn together: round the arm hole, down the sides, across the shoulders of a shirt
  if (near) {
    const sewn = cutIs(Cut.DRAPED).or(cutIs(Cut.CASSOCK)).or(cutIs(Cut.JERSEY)).select(0, 1), turn = atan(q.x, q.z), flank = abs(turn).sub(1.5708).mul(0.17);
    const round_ = select(sleeve, uv.y.sub(0.014), select(body.and(y.greaterThan(1.16)).and(hole.greaterThan(0.5)), hole.sub(1.10).mul(0.12), float(1))), yoke = select(cutIs(Cut.SHIRT).and(body), y.sub(select(front.greaterThan(0.5), float(1.425), float(1.385))), float(1));
    const seam = line(round_, 0.0011).max(line(flank, 0.0010).mul(select(body, step(y, 1.24), 0))).max(line(yoke, 0.0010)).mul(sewn).toVar();
    // the thread draws the cloth together: it puckers beside the seam, and lies a little higher on one side
    const by = smoothstep(0.016, 0.002, abs(round_)).mul(sewn), pucker = sin(select(sleeve, uv.x.mul(190), atan(q.z, y.sub(1.36)).mul(26)).add(seed.mul(40)));
    c.mulAssign(oneMinus(seam.mul(0.34))); slope.y.addAssign(by.mul(pucker).mul(0.16)); slope.x.addAssign(smoothstep(0.005, 0.0, abs(round_)).mul(sewn).mul(0.32));
    // and it pulls from the armpit across chest and back
    const pit = vec2(ax.sub(0.165), y.sub(1.315)), away = length(pit), ray = atan(pit.y, pit.x);
    slope.addAssign(vec2(q.x.sign().mul(-0.4), 1).mul(sin(ray.mul(11).add(seed.mul(9)).add(away.mul(14)))).mul(smoothstep(0.15, 0.03, away)).mul(select(body, sewn, 0)).mul(0.20));
  }

  // a blouse shows its sleeves and collar out of a pinafore
  If(l(16).y.greaterThan(0.5).and(sleeve.or(body.and(hole.lessThan(1.15)).and(y.greaterThan(1.26)))), () => { c.assign(inner); });

  // ---- what is left bare: above the neck's edge, outside the straps, off one shoulder, or nearly everything
  const f0 = q.z.greaterThan(0), foot = select(f0, nk.x, nk.y), slope_ = ax.div(nk.z).pow(nk.w.min(6)), rim = foot.add(float(1.506).sub(foot).mul(slope_.min(3))), run = float(1.506).sub(foot).mul(nk.w.min(6)).div(nk.z).mul(slope_.div(ax.div(nk.z).max(0.05))).min(8);
  const above = y.sub(rim).div(run.mul(run).add(1).sqrt()).toVar(), straps = lX.x.negate().toVar(), aa = w.max(fwidth(ax)).toVar();
  If(body.and(open.not()), () => {
    const off = smoothstep(aa.negate(), aa, above).toVar();
    // a strap is this wide on the shoulder and runs out under the arm
    If(straps.greaterThan(0), () => { const out = mix(nk.z.add(straps), float(0.215), smoothstep(1.45, 1.325, y).pow(1.6)), d = ax.sub(out); off.assign(max(off, smoothstep(aa.negate(), aa, d).mul(step(1.30, y)), smoothstep(fwidth(hole).add(0.01), fwidth(hole).negate(), hole.sub(1.16)).mul(step(1.28, y)).mul(step(nk.z.add(straps).min(0.088), ax)))); });
    If(nk.w.greaterThan(8), () => { const d = y.sub(1.495).add(q.x.sub(0.055).mul(-0.95)); off.assign(smoothstep(aa.mul(1.4).negate(), aa.mul(1.4), d)); });
    If(cutIs(Cut.SWIM), () => {
      const kind = lX.y, z = f0.select(1, 0), cup = length(vec2(ax.sub(0.076).div(0.072), y.sub(1.318).div(0.056))).sub(1).mul(0.055), band = abs(y.sub(1.276)).sub(0.010), rise = mix(float(0.090), mix(float(0.074), float(0.088), smoothstep(1.45, 1.50, y)), z), foot_ = mix(float(1.28), float(1.33), z), st = abs(ax.sub(rise)).sub(0.0065).max(foot_.sub(y));
      const biki = min(min(mix(float(0.3), cup, z), band), st), bra = min(max(y.sub(mix(float(1.352), float(1.37), z)).sub(smoothstep(0.02, 0.10, ax).mul(0.05)), float(1.235).sub(y)), max(abs(ax.sub(0.088)).sub(0.020), float(1.33).sub(y)));
      const low = mix(float(1.24), float(1.365), z), one = min(max(y.sub(low).sub(ax.div(0.11).pow(3).mul(0.10)), ax.sub(mix(float(0.215), float(0.087), smoothstep(1.30, 1.42, y)))), max(abs(ax.sub(rise)).sub(0.013), foot_.sub(y)));
      const d = select(kind.equal(Swim.BIKINI), biki, select(kind.equal(Swim.ONE), one, select(kind.equal(Swim.BRA), bra, float(1))));
      off.assign(max(smoothstep(aa.negate(), aa, d), smoothstep(fwidth(hole).add(0.01), fwidth(hole).negate(), hole.sub(1.16)).mul(step(1.28, y)).mul(step(0.014, abs(ax.sub(rise)))))); rough.assign(0.62);
    });
    // the edge is folded over and sewn
    c.mulAssign(oneMinus(line(above.add(0.012), 0.0012).mul(0.25)));
    // cloth that ends above the waist
    off.assign(max(off, smoothstep(aa, aa.negate(), y.sub(hem.sub(0.02))).mul(cutIs(Cut.SWIM).select(0, 1))));
    // a buttoned coat has a jumper in its opening, not skin
    If(cutIs(Cut.COAT), () => { const up = smoothstep(aa.negate(), aa, y.sub(ax.div(0.082).pow(2.2).mul(0.045).add(1.452))); c.assign(mix(c, inner.mul(mix(float(0.62), float(1), smoothstep(0.0, 0.02, y.sub(rim)))), off.mul(oneMinus(up)))); off.mulAssign(up); });
    bared.assign(off);
  }).ElseIf(sleeve, () => { bared.assign(step(lX.x, 0.0001)); });
  If(bared.greaterThan(0.002), () => {
    const skin = select(body, torso(K), vec3(flesh)).mul(oneMinus(smoothstep(0.010, 0.0, above).mul(step(0, above)).mul(body.and(cutIs(Cut.SWIM).not()).select(0.16, 0))));
    c.assign(mix(c, skin, bared)); rough.assign(mix(rough, float(0.60), bared));
  });
  If(cutIs(Cut.ZIP), () => { rough.assign(mix(select(abs(lH.y.sub(2.5)).lessThan(1), float(0.50), float(0.68)), float(0.6), bared)); });
  if (near) slope.addAssign(vec2(fuzz.sub(0.5), 0).mul(oneMinus(bared)).mul(cutIs(Cut.KNIT).select(0.25, 0)));
}
/** Which of seven strokes a digit has. */
const stroke = (v: N, i: number): N => { let r: N = float(0); [119, 36, 93, 109, 46, 107, 123, 37, 127, 111].forEach((m, d) => { if ((m >> i) & 1) r = r.add(step(abs(v.sub(d)), 0.5)); }); return r; };

// ------------------------------------------------------------------------------------------------ trousers and skirts

export function paintBottom(K: Paint): void {
  const { c, l, unpack, q, ax, y, uv, front, seed, fine, edge, line, is, rough, slope, bared, w, flesh } = K;
  const lD = l(3).toVar(), low = l(5).y, lZ = l(12).toVar(), l9 = l(9).toVar(), A = unpack(lD.x).toVar(), B = unpack(lZ.x).toVar(), C = unpack(lZ.y).toVar(), skirt = is(Part.SKIRT), lowIs = (k: number): N => low.equal(k);
  const gx = ax.sub(0.09), f = smoothstep(-0.01, 0.045, q.z), hem = l(11).z.sub(floor(l(11).z)).mul(2).toVar();
  c.assign(weave(lZ.z, vec2(uv.x, y), A, B, C, seed, y.sub(hem)));
  If(skirt, () => {
    // pressed or gathered pleats, finer than the shape
    const n = l9.z, v = atan(q.x, q.z).div(6.28318).mul(n), fold = fract(v), see = smoothstep(0.45, 0.15, fwidth(v)).mul(step(0.5, n)).mul(smoothstep(1.02, 0.96, y));
    slope.x.addAssign(fold.sub(0.5).mul(1.1).mul(see)); c.mulAssign(oneMinus(smoothstep(0.16, 0.0, fold).mul(0.42).mul(see)));
    c.mulAssign(oneMinus(line(y.sub(0.985), 0.0016).mul(0.4)));
    // bands sewn round a wide skirt
  }).ElseIf(lowIs(Low.JEANS), () => {
    // worn pale down the thighs and at the knees, stitched, a little blue left in the seams
    const worn = f.mul(smoothstep(0.50, 0.66, y).mul(smoothstep(0.95, 0.76, y)).mul(smoothstep(0.075, 0.0, abs(gx))).add(smoothstep(0.075, 0.0, abs(y.sub(0.485))).mul(0.55))).add(smoothstep(-0.05, -0.1, q.z).mul(smoothstep(0.08, 0, abs(y.sub(0.90)))).mul(0.5)).mul(fract(seed.mul(2.3)).mul(0.9).add(0.25));
    c.mulAssign(worn.mul(0.75).add(0.86));
    c.addAssign(worn.mul(vec3(0.020, 0.024, 0.028)));
    c.mulAssign(oneMinus(line(q.z.sub(0.004), 0.0014).mul(step(0, gx)).mul(step(y, 0.93)).mul(0.35)));
    const pocket = max(abs(ax.sub(0.080)).sub(0.052), abs(y.sub(0.918)).sub(0.052));
    c.assign(mix(c, vec3(0.42, 0.27, 0.12), line(pocket, 0.0008).mul(step(q.z, -0.03)).mul(0.4).mul(fine)));
    c.mulAssign(oneMinus(line(pocket, 0.0018).mul(step(q.z, -0.03)).mul(0.3)));
  }).ElseIf(lowIs(Low.CHINO), () => { c.mulAssign(oneMinus(line(gx, 0.0014).mul(f).mul(step(y, 0.80)).mul(0.16))); })
    .ElseIf(lowIs(Low.SPORT), () => { c.assign(mix(c, B, edge(abs(q.z.sub(0.004)).sub(0.010)).mul(step(0.02, gx)).mul(step(y, 0.98)))); })
    .ElseIf(lowIs(Low.CARGO), () => { const p = max(abs(q.z.add(0.01)).sub(0.065), abs(y.sub(0.66)).sub(0.085)); c.mulAssign(oneMinus(line(p, 0.0018).max(line(y.sub(0.715), 0.0018).mul(edge(p))).mul(step(0.03, gx)).mul(0.45)).mul(edge(p).mul(step(0.03, gx)).mul(0.05).add(1))); })
    .ElseIf(lowIs(Low.HIVIS), () => { const b = edge(abs(y.sub(0.40)).sub(0.025)).max(edge(abs(y.sub(0.30)).sub(0.025))); c.assign(mix(c, vec3(0.62, 0.64, 0.65), b)); });
  If(is(Part.PANTS).and(lowIs(Low.BRIEF).not()), () => {
    const slant = line(ax.sub(0.115).sub(y.sub(0.95).mul(-0.55)), 0.0015).mul(edge(abs(y.sub(0.95)).sub(0.05))).mul(f), fly = line(q.x.sub(0.006), 0.0014).mul(f).mul(step(0.86, y)), made = low.lessThan(2.5).or(lowIs(Low.CARGO));
    c.mulAssign(oneMinus(slant.mul(0.4).add(fly.mul(0.35)).mul(made.select(1, 0))));
    c.mulAssign(oneMinus(line(y.sub(hem).sub(0.022), 0.001).mul(0.2)));
    // a belt, where the shirt is short enough to show one
    const belt = edge(abs(y.sub(0.992)).sub(0.016)), buckle = edge(max(ax.sub(0.020), abs(y.sub(0.992)).sub(0.015))).mul(front);
    c.assign(mix(c, mix(unpack(lD.z).mul(0.8), vec3(0.42, 0.40, 0.36), buckle), belt.mul(low.lessThan(1.5).select(1, 0))));
  });
  If(lowIs(Low.BRIEF), () => {
    const aa = w.max(fwidth(ax)), leg = mix(ax.sub(0.045).max(0).mul(0.42), ax.sub(0.035).max(0).mul(0.80), smoothstep(-0.03, 0.03, q.z)), d = max(float(0.838).add(leg).sub(y), y.sub(select(l(11).y.equal(Swim.BIKINI), float(0.955), float(1.2))));
    bared.assign(smoothstep(aa.negate(), aa, d));
    c.mulAssign(oneMinus(line(d.add(0.006), 0.001).mul(0.25)));
    c.assign(mix(c, vec3(flesh), bared));
  });
  rough.assign(mix(select(lowIs(Low.TIGHT).or(lowIs(Low.BRIEF)), float(0.66), float(0.88)), float(0.60), bared));
}

// ------------------------------------------------------------------------------------------------ what is laid over, hats, shoes, bags

export function paintDrape(K: Paint): void {
  const { c, l, unpack, q, ax, y, uv, front, seed, edge, line, rough } = K, lV = l(13).toVar(), A = unpack(lV.x).toVar(), B = unpack(lV.y).toVar(), C = unpack(lV.z).toVar(), kind = l(14).w.toVar(), strip = kind.lessThan(0.2);
  // a strip has two long edges and two ends; anything else a hem
  c.assign(weave(lV.w, select(strip, vec2(uv.x.sub(0.25), uv.y), vec2(uv.x, y)), A, B, C, seed, select(strip, min(uv.x, float(0.5).sub(uv.x)), abs(uv.x.sub(0.066)).mul(front).add(0.08))));
  rough.assign(0.86);
  If(abs(kind.sub(0.3)).lessThan(0.05), () => {
    // thread worked round the neck and down over the breast in a square, curls within it
    const r = length(vec2(ax, y.sub(1.50))), panel = max(abs(q.x.sub(0.045)).sub(0.105), abs(y.sub(1.24)).sub(0.105)), v = vec2(q.x.sub(0.045), y.sub(1.24)).mul(24), t = abs(fract(v).sub(0.5)), curls = abs(length(t).sub(0.30)).sub(0.075), on = edge(panel).mul(edge(curls.mul(0.04)).max(line(panel.add(0.006), 0.003)).max(line(panel.add(0.016), 0.0015)));
    const neck = edge(r.sub(0.135)).mul(edge(r.sub(0.115)).oneMinus().max(edge(abs(fract(r.mul(55)).sub(0.5)).sub(0.24).mul(0.018)).mul(0.8)));
    c.assign(mix(c, B, on.max(neck).mul(front).mul(0.85)));
  });
  If(abs(kind.sub(0.5)).lessThan(0.05), () => {
    // a woven band down the middle before and behind, on some with two arms up to the shoulders, on some with none; a narrow one at the neck and along the hem
    const sort = fract(seed.mul(3.77)), arms = ax.sub(y.sub(1.22).mul(0.62)).mul(0.85), wide = fract(seed.mul(9.13)).mul(0.020).add(0.024), stem = abs(q.x).sub(wide), fork = select(y.greaterThan(1.22), abs(arms).sub(wide), stem), d = select(sort.lessThan(0.46), stem, select(sort.lessThan(0.84), min(fork, stem.max(y.sub(1.22))), float(1))).toVar();
    const inside = edge(d), rim = line(d.add(0.004), 0.0028), v = fract(vec2(q.x.div(0.064).add(0.5), y.div(0.064))).sub(0.5), cross = edge(min(abs(v.x), abs(v.y)).sub(0.05).max(max(abs(v.x), abs(v.y)).sub(0.30)).mul(0.064)), fall = float(1.50).sub(y).max(0), atSide = ax.div(0.108).pow(2), before = fall.div(0.016).pow(2), neck = edge(atSide.add(before).sqrt().sub(1).mul(atSide.mul(0.108).add(before.mul(0.016)).div(atSide.add(before).max(1e-4)))); // (all the way round the hole for the head)
    c.assign(mix(c, mix(c, B, 0.42), inside)); c.assign(mix(c, B, rim.max(cross.mul(inside).mul(0.8)).max(neck).mul(0.9)));
    rough.assign(mix(float(0.80), float(0.55), inside));
  });
  If(kind.greaterThan(1.5), () => {
    // a work vest: bands that throw light back
    const b = edge(abs(y.sub(1.09)).sub(0.025)).max(edge(abs(y.sub(0.96)).sub(0.025))).max(edge(abs(ax.sub(0.10)).sub(0.025)).mul(step(1.10, y)));
    c.assign(mix(c, vec3(0.62, 0.64, 0.65), b.mul(kind.greaterThan(2.5).select(0, 1)))); rough.assign(mix(float(0.75), float(0.35), b));
  }).ElseIf(kind.greaterThan(0.5), () => {
    const btn = edge(length(vec2(q.x.sub(0.012), fract(y.div(0.075)).sub(0.5).mul(0.075))).sub(0.007)).mul(front).mul(step(y, 1.23));
    c.mulAssign(oneMinus(btn.mul(0.5)).mul(oneMinus(line(y.sub(1.05).sub(ax.mul(0.1)), 0.0018).mul(edge(abs(ax.sub(0.10)).sub(0.04))).mul(front).mul(0.45))));
  });
  // what is laid as cloth has a hem two fingers wide, sewn down. How far it is to the edge, from where a point lies on the cloth when that is flat (`laid` in person-cloth.ts)
  If(K.laid, () => {
    const co = q.z.mul(5).clamp(-1, 1).toVar(), si = co.mul(co).oneMinus().max(0).sqrt().toVar(), long = kind.sub(0.5).abs().lessThan(0.05).select(vec2(1.24, 0.60), vec2(0.92, 0.34)).toVar();
    const far = ax.sub(si.mul(0.092)).mul(si).add(float(1.50).sub(y).mul(co.abs())), left = long.x.sub(long.y.mul(smoothstep(0.12, 0.92, si))).sub(far).toVar();
    c.mulAssign(oneMinus(line(left.sub(0.026), 0.0013).mul(0.34)).mul(smoothstep(0.0, 0.005, left).mul(0.25).add(0.75)));
  });
}

export function paintHat(K: Paint): void {
  const { c, l, unpack, q, y, uv, fine, edge, line, rough, seed, slope, front, is } = K, l4 = l(4).toVar(), lK = l(14).toVar(), code = l(9).w.toVar(), codeIs = (k: number): N => code.equal(k), A = unpack(l4.y).toVar(), B = unpack(lK.x).toVar(), C = unpack(lK.y).toVar(), ang = atan(q.x, q.z.add(0.012)).toVar();
  rough.assign(0.88);
  If(is(Part.VEIL), () => {
    c.assign(weave(lK.z, uv, A, B, C, seed, float(0.62).sub(uv.y).abs().add(0.0)));
    // a nun's is white round the face
    c.assign(mix(c, vec3(0.80, 0.79, 0.76), codeIs(HatPaint.HABIT).select(edge(uv.y.sub(0.030)), 0)));
  }).Else(() => {
    c.assign(weave(lK.z, vec2(uv.x, y), A, B, C, seed, y.sub(1.70)));
    If(codeIs(HatPaint.KNIT).or(codeIs(HatPaint.CHULLO)), () => {
      c.mulAssign(mix(float(1), tri(uv.x.mul(230)).mul(0.6).add(0.7), fine)); c.mulAssign(oneMinus(line(y.sub(1.716).add(q.z.mul(-0.12)), 0.002).mul(codeIs(HatPaint.KNIT).select(0.35, 0))));
      If(codeIs(HatPaint.CHULLO), () => { const v = y.mul(42), i = floor(v), z = step(tri(uv.x.mul(30).add(i.mul(0.5))), fract(v)); c.assign(mix(c, select(i.mod(4).lessThan(1), B, select(i.mod(4).lessThan(2), C, A)), select(i.mod(2).lessThan(1), z, float(1)).mul(0.9))); });
    }).ElseIf(codeIs(HatPaint.CAP), () => {
      const seam = line(sin(ang.mul(3)).mul(0.06), 0.0010); c.mulAssign(oneMinus(seam.mul(step(1.70, y)).mul(0.30)).mul(oneMinus(line(y.sub(1.694), 0.0016).mul(front).mul(0.4))));
      c.assign(mix(c, B, edge(length(vec2(q.x, y.sub(1.728))).sub(0.017)).mul(step(0.03, q.z)).mul(0.9)));
    }).ElseIf(codeIs(HatPaint.STRAW), () => {
      // plaited round and round, with a ribbon
      const r = length(q.xz), rows = sin(select(y.lessThan(1.70), r.mul(700), y.mul(700)).add(sin(ang.mul(60)).mul(0.8))); c.mulAssign(rows.mul(0.10).mul(fine).add(0.95)); slope.y.addAssign(rows.mul(0.25).mul(fine));
      c.assign(mix(c, B, edge(abs(y.sub(1.708)).sub(0.012)).mul(step(r, 0.125)).mul(l(15).z.equal(0).select(1, 0)))); rough.assign(0.75);
    }).ElseIf(codeIs(HatPaint.FELT), () => { c.assign(mix(c, B, edge(abs(y.sub(1.708)).sub(0.014)).mul(step(length(q.xz), 0.122)))); rough.assign(0.92); })
      .ElseIf(codeIs(HatPaint.HARD), () => { rough.assign(0.28); c.mulAssign(oneMinus(line(abs(q.x).sub(0.022), 0.003).mul(step(1.71, y)).mul(0.2))); })
      .ElseIf(codeIs(HatPaint.SKI), () => {
        // a hard shell, goggles pushed up on it or a band that holds them
        rough.assign(0.30); const strap = edge(abs(y.sub(1.716)).sub(0.012)), lens = edge(length(max(vec2(abs(q.x).sub(0.055), abs(y.sub(1.718)).sub(0.014)), 0)).sub(0.014)).mul(step(0.03, q.z)), glass = edge(length(max(vec2(abs(q.x).sub(0.050), abs(y.sub(1.718)).sub(0.010)), 0)).sub(0.010)).mul(step(0.03, q.z));
        c.assign(mix(c, vec3(0.03), strap.max(lens))); c.assign(mix(c, mix(B, vec3(0.05, 0.04, 0.10), smoothstep(1.70, 1.735, y).mul(0.7)), glass)); rough.assign(mix(rough, float(0.08), glass));
      }).ElseIf(codeIs(HatPaint.BIKE), () => { const v = abs(sin(ang.mul(1).add(0)).mul(q.xz.length())), slot = step(0.55, tri(v.mul(24))).mul(step(1.715, y)).mul(step(tri(q.z.mul(7).add(0.2)), 0.78)); c.mulAssign(oneMinus(slot.mul(0.92))); rough.assign(0.35); })
      .ElseIf(codeIs(HatPaint.WOUND), () => {
        // layers that cross over the brow, each laid a little lower than the last
        const v = y.mul(1).sub(abs(ang).mul(0.030)).add(abs(q.x).mul(0.16)).mul(68), k = fract(v), shade = smoothstep(0.0, 0.16, k); c.mulAssign(shade.mul(0.34).add(0.68).add(k.mul(0.04))); slope.y.addAssign(k.sub(0.5).mul(-0.7).mul(smoothstep(0.4, 0.15, fwidth(v))));
      }).ElseIf(codeIs(HatPaint.MITRE), () => {
        // two stiff shields of silk, plain white with a seam on those who say Mass with others; on the rest a woven band round the brow and one up the middle, a corded edge, and the silk gives a little between them
        const across = abs(q.x), band = edge(abs(y.sub(1.712)).sub(0.0145)).max(edge(across.sub(0.0145)).mul(step(1.70, y))), cord = line(abs(y.sub(1.712)).sub(0.0145), 0.0016).mul(step(0.0130, across)).max(line(across.sub(0.0145), 0.0016).mul(step(1.7265, y))), v = select(across.lessThan(0.0145).and(y.greaterThan(1.7265)), vec2(q.x, y), vec2(ang.mul(0.09), y.sub(1.712))).mul(115).toVar(), knot = tri(v.x).add(tri(v.y)), pattern = step(abs(knot.sub(0.95)), 0.20).max(step(knot, 0.26)), n = texture(noiseTexture(), vec2(q.x.mul(3.1).add(seed), y.mul(2.2))).toVar();
        c.mulAssign(n.b.mul(0.08).add(0.94)); slope.addAssign(n.rg.sub(0.5).mul(0.16));
        const thread = mix(B, B.mul(0.42), mix(float(0.45), pattern, fine)); c.assign(mix(c, thread, band.mul(l(15).z.equal(0).select(1, 0)))); c.assign(mix(c, select(l(15).z.equal(0), B.mul(0.55), c.mul(0.72)), cord.mul(0.8))); rough.assign(mix(float(0.72), float(0.50), band));
      }).ElseIf(codeIs(HatPaint.AGAL), () => { c.assign(vec3(0.012)); rough.assign(0.7); })
      .ElseIf(codeIs(HatPaint.FUR), () => { const n = texture(noiseTexture(), vec2(uv.x.mul(11), y.mul(9))); c.mulAssign(n.b.mul(1.3).add(0.35)); slope.assign(n.rg.sub(0.5).mul(1.8)); rough.assign(0.95); })
      .ElseIf(codeIs(HatPaint.EMBROIDERED), () => { const v = vec2(uv.x.mul(46), y.mul(62)), d = tri(v.x).add(tri(v.y)), on = step(abs(d.sub(0.9)), 0.22).max(step(d, 0.30)); c.assign(mix(c, B, mix(float(0.42), on, fine).mul(0.8))); });
  });
}

/** `bare` paints the modelled foot, near by. */
export function paintShoe(K: Paint, bare?: (skin: N) => void): void {
  const { c, l, unpack, q, y, uv, seed, edge, line, rough, flesh } = K, z = q.z, code = floor(l(11).z), codeIs = (k: number): N => code.equal(k), lD = l(3).toVar(), canvas = codeIs(ShoePaint.SNEAKER), foot = codeIs(ShoePaint.BARE).or(codeIs(ShoePaint.SANDAL)).or(codeIs(ShoePaint.FLIPFLOP));
  const thick = codeIs(ShoePaint.SNOW).or(codeIs(ShoePaint.SKI)), sole = canvas.select(float(0.030).sub(smoothstep(0.05, 0.12, z).mul(0.006)), foot.select(codeIs(ShoePaint.BARE).select(float(-1), float(0.0155)), thick.select(float(0.034), float(0.013).add(step(z, -0.028).mul(codeIs(ShoePaint.SLIPPER).select(0.0, 0.010))))));
  const lace = smoothstep(0.3, 0.5, tri(z.mul(95))).mul(edge(abs(uv.x).sub(0.017))).mul(step(0.018, z)).mul(step(z, 0.098)).mul(step(0.05, y));
  c.assign(unpack(lD.z));
  If(foot, () => {
    const hide = unpack(lD.z).toVar(), skin = vec3(flesh).toVar();
    if (bare) bare(skin);
    skin.mulAssign(mix(vec3(1), vec3(1.05, 0.90, 0.86), smoothstep(0.02, 0.0, y).max(smoothstep(0.12, 0.15, z).mul(0.5))));
    // two bars and a strap round the heel; or one thong from between the toes
    const bars = min(min(abs(z.sub(0.105).add(abs(uv.x).mul(0.25))).sub(0.013), abs(z.sub(0.045)).sub(0.012)), abs(y.sub(0.072)).sub(0.007).add(step(0.045, z))), thong = abs(abs(uv.x.add(0.012)).sub(float(0.128).sub(z).mul(0.42))).sub(0.0045).add(step(0.132, z)).add(step(z, 0.045)).add(step(y, 0.016));
    const band = select(codeIs(ShoePaint.SANDAL), bars, codeIs(ShoePaint.FLIPFLOP).select(thong, 1)).toVar(), strap = edge(band);
    // it has a thickness: a dark line under its edge, a worn one along it
    skin.mulAssign(smoothstep(-0.001, 0.004, band).mul(0.45).add(0.55)); hide.mulAssign(smoothstep(-0.0005, -0.003, band).mul(0.4).add(0.6));
    c.assign(mix(skin, hide, strap)); rough.assign(mix(float(0.60), float(0.55), strap));
  }).ElseIf(canvas, () => {
    c.mulAssign(oneMinus(line(z.sub(0.122).add(uv.x.mul(uv.x).mul(14)), 0.0012).mul(0.3)));
    // the panel the laces run through, a seam round the heel and one over the toes
    const panel = max(abs(uv.x).sub(0.027), max(float(0.012).sub(z), z.sub(0.105))), heel = line(z.add(0.030).sub(y.sub(0.05).mul(0.5)), 0.0012);
    c.mulAssign(oneMinus(line(panel, 0.0013).mul(step(0.05, y)).mul(0.42)).mul(oneMinus(heel.mul(0.35))).mul(oneMinus(edge(panel).mul(step(0.05, y)).mul(0.12))));
    c.assign(mix(c, unpack(lD.w).mul(0.8), lace.mul(0.75)));
    c.mulAssign(oneMinus(smoothstep(0.35, 0.05, tri(z.mul(95))).mul(edge(abs(uv.x).sub(0.017))).mul(step(0.018, z)).mul(step(z, 0.098)).mul(step(0.05, y)).mul(0.5)));
    // a mark on the side
    c.assign(mix(c, unpack(lD.w), edge(abs(z.sub(0.015).add(y.sub(0.05).mul(0.8))).sub(0.009)).mul(step(0.026, abs(uv.x))).mul(step(y, 0.082)).mul(0.6).mul(step(0.5, fract(seed.mul(1.7))))));
  }).ElseIf(codeIs(ShoePaint.BOOT).or(thick), () => { c.assign(mix(c, unpack(lD.w).mul(1.5).add(0.02), lace.mul(0.6).mul(codeIs(ShoePaint.SKI).select(0, 1)))); c.mulAssign(oneMinus(codeIs(ShoePaint.SKI).select(line(fract(y.mul(16)).sub(0.5).mul(0.06), 0.004).mul(step(0.05, z)).mul(0.7), 0))); })
    .Else(() => { c.mulAssign(oneMinus(line(z.sub(0.115).add(uv.x.mul(uv.x).mul(10)), 0.0012).mul(codeIs(ShoePaint.LEATHER).select(0.35, 0)))); });
  c.assign(mix(c, unpack(lD.w).mul(0.85), edge(y.sub(sole))));
  c.mulAssign(oneMinus(line(y.sub(sole), 0.0014).mul(foot.select(0.25, 0.5))));
  If(foot.not(), () => { rough.assign(canvas.select(float(0.80), thick.select(float(0.55), float(0.36)))); });
}

export function paintBag(K: Paint): void {
  const { c, l, unpack, q, uv, seed, edge, line, rough, is } = K, said = l(15).y.toVar(), code = floor(said).mod(10).toVar(), sort = floor(said.div(10)).toVar();
  c.assign(unpack(l(4).x));
  rough.assign(0.62);
  If(is(Part.BAG), () => {
    If(code.equal(4), () => {
      // paper, brown or white, with a shop's mark on it
      const paper = select(fract(seed.mul(3.3)).lessThan(0.55), vec3(0.40, 0.27, 0.16), vec3(0.66, 0.65, 0.62));
      c.assign(mix(paper, c, edge(max(abs(q.z.add(0.03)).sub(0.045), abs(uv.y).sub(0.022))).mul(0.8)));
    }).ElseIf(code.equal(7), () => {
      // an umbrella: a seam along each rib; or every other panel white
      const rib = line(fract(uv.x).sub(0.5).abs().sub(0.5).mul(0.2), 0.002);
      c.assign(mix(c, vec3(0.70, 0.69, 0.66), sort.equal(2).select(step(0.5, fract(floor(uv.x).mul(0.5))), 0)));
      c.mulAssign(oneMinus(rib.mul(0.35))); rough.assign(0.42);
    })
      .Else(() => { c.mulAssign(oneMinus(line(uv.y.sub(0.02), 0.002).mul(0.45)).mul(oneMinus(line(uv.y.add(0.075), 0.0016).mul(0.35)))); });
  }).Else(() => { c.mulAssign(0.82); If(code.equal(7), () => { c.assign(vec3(0.03)); }); });
}
