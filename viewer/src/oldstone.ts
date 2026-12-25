// Stone that nobody cut to a line, or that time has had: boulders set in mortar, brick whose face has fallen, and rock a figure was hewn from where it stands.
//
// The rule behind all of it was measured on photographs. In a real wall of boulders the contrast is greatest from one stone to the next, .2 to .45 of its brightness, and halves with
// every doubling of the size one looks at. Walls that looked like sacking had it the other way about: .03 from stone to stone and the most in blotches metres wide. So the stones come
// first here, at every distance: drawn one by one while they fill a few pixels, and beyond that as grain as fine as the picture can hold (`grains`), which fades only as fast as more of
// them fall together in one pixel. Broad stains come last, and are weak.
import { If, abs, clamp, cross, dot, exp, exp2, float, floor, fract, length, log2, max, min, mix, oneMinus, select, sin, smoothstep, step, texture, vec2, vec3 } from './nodes';
import { noiseTexture } from './noise';

/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
type N = any;

const h1 = (n: N): N => fract(sin(n.mul(127.1)).mul(43758.5453));
const h2 = (a: N, b: N): N => fract(sin(a.mul(127.1).add(b.mul(311.7))).mul(43758.5453));
/** Of its four, g is made of round billows: in a tilt or a shade it draws a leopard's skin, so it only ever says where something is. */
const noise = (q: N): N => texture(noiseTexture(), q);

/** Metres along a sloping face and up it, neither of them stretched: heights alone would draw every mark on a gentle slope out to twice its length. */
export function onFace(p: N, n: N): { u: N; v: N; T: N; B: N } {
  const lie = length(n.xz).toVar(), T = select(lie.greaterThan(0.06), vec3(n.z, 0, n.x.negate()).div(max(lie, 1e-4)), vec3(1, 0, 0)).toVar(), B = cross(n, T).toVar();
  B.mulAssign(select(B.y.lessThan(0), float(-1), float(1)));
  return { u: dot(p, T).toVar(), v: dot(p, B).toVar(), T, B };
}

/** From -1 to 1: one throw of the dice for each stone `size` wide as long as a pixel holds less than one, and beyond that for each heap of them that fills a pixel, weaker by as much. */
export function grains(u: N, v: N, size: N, px: N): N {
  const far = max(log2(px.mul(1.25).div(size)), 0).toVar(), low = floor(far).toVar();
  const at = (k: N): N => { const c = size.mul(exp2(k)).toVar(), row = floor(v.div(c)).toVar(); return h2(floor(u.div(c.mul(1.25)).add(h1(row.mul(0.37)))).add(k.mul(17)), row.add(k.mul(5))).sub(0.5).mul(2).mul(size.div(c)); };
  return mix(at(low), at(low.add(1)), far.sub(low));
}

/** Rounded stones of all sizes that keep out of one another's way, `size` across on the whole. */
export function pebbled(u: N, v: N, size: N): { id: N; edge: N; to: N } {
  const q = vec2(u.div(size.mul(1.18)), v.div(size)).toVar(), g = floor(q).toVar(), f = fract(q).toVar(), near = float(9).toVar(), mine = vec2(0).toVar(), cell = vec2(0).toVar(), gone = float(0).toVar();
  const spot = (i: number, j: number): { r: N; heavy: N } => { const c = g.add(vec2(i, j)), a = h2(c.x, c.y).toVar(), b = h1(a.mul(71.3)).toVar(); return { r: vec2(i, j).add(vec2(a, b).sub(0.5).mul(0.86)).add(0.5).sub(f).toVar(), heavy: h1(b.mul(37.9)).mul(0.42).toVar() }; };
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const { r, heavy } = spot(i, j), d = dot(r, r).sub(heavy).toVar(); // (the heavier push the lighter back, or they would all be of a size)
    If(d.lessThan(near), () => { near.assign(d); mine.assign(r); cell.assign(g.add(vec2(i, j))); });
  }
  // the way to the nearest of its sides, with its corners a little rounded off: near a corner two sides count
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const { r, heavy } = spot(i, j), far = length(r.sub(mine)).toVar();
    gone.addAssign(select(far.greaterThan(1e-3), exp2(dot(r, r).sub(heavy).sub(near).div(max(far, 1e-3).mul(2)).mul(-28)), float(0)));
  }
  return { id: h2(cell.x.mul(0.731).add(3), cell.y.mul(0.517).add(7)).toVar(), edge: log2(max(gone, 1e-6)).div(-28).mul(size).toVar(), to: mine };
}

type Look = { col: N; tilt: N; ao: N; rough: N; sunny: N };

/**
 * Boulders in lime mortar, as they came from the fields: Mexico's pyramids, the hearts of Roman walls, many a castle. `fire` is 1 where the fields are of lava, black, brown and red by turns,
 * and 0 where they are of limestone. On a slope, every second metre or so a long stone was left sticking out to hold what lay over it, and throws a shadow by which one sees that slope from a mile off.
 */
export function boulders(at: { p: N; n: N; px: N; tone: N; size: N; fire: N; studs: N; sun: N }, out: Look): void {
  const { u, v, T, B } = onFace(at.p, at.n), size = at.size, px = at.px, k = px.div(size).toVar(), seen = smoothstep(0.62, 0.22, k).toVar(), close = smoothstep(0.05, 0.012, px).toVar(), touch = smoothstep(0.010, 0.002, px).toVar();
  const light = dot(at.tone, vec3(0.2126, 0.7152, 0.0722)).toVar(), mortar = mix(at.tone, vec3(light).mul(vec3(1.10, 0.99, 0.82)), 0.5).mul(1.42).toVar();
  const lava = (id: N): N => { // black basalt, brown, the red of pumice, and a pale one now and then
    const a = h1(id.mul(41.7)), b = h1(id.mul(87.1)).mul(0.5).add(0.75);
    return select(a.lessThan(0.34), vec3(0.42, 0.41, 0.41), select(a.lessThan(0.70), vec3(0.90, 0.80, 0.70), select(a.lessThan(0.85), vec3(0.92, 0.66, 0.55), vec3(1.40, 1.30, 1.16)))).mul(light).mul(b);
  };
  const lime = (id: N): N => at.tone.mul(h1(id.mul(41.7)).mul(0.62).add(0.60)).mul(mix(vec3(1.05, 1, 0.92), vec3(0.96, 1, 1.05), h1(id.mul(63.1))));
  const body = vec3(0).toVar(), tilt = vec2(0).toVar(), ao = float(1).toVar();
  // (as many of a kind as there are, all of them in one pixel)
  const mean = mix(mix(at.tone.mul(0.91), vec3(light).mul(vec3(0.83, 0.75, 0.70)), at.fire), mortar, 0.24).toVar(), grain = grains(u, v, size, px).toVar();
  body.assign(mean.mul(exp(grain.mul(mix(float(0.55), float(0.85), at.fire)).sub(0.06))));
  If(seen.greaterThan(0.01), () => {
    const warp = noise(vec2(u, v).div(1.9)).rg.sub(0.5).mul(size.mul(0.30)).toVar(), s = pebbled(u.add(warp.x), v.add(warp.y), size), bed = size.mul(noise(vec2(u, v).div(1.13).add(0.3)).b.mul(0.13).add(0.015)).toVar(), soft = max(px.mul(0.7), 0.004).toVar();
    const stone = smoothstep(bed.sub(soft), bed.add(soft), s.edge).toVar(), rub = noise(vec2(u, v).div(0.71).add(s.id.mul(7))).toVar(), pit = noise(vec2(v, u).div(0.23).add(s.id.mul(3))).toVar();
    const own = mix(lime(s.id), lava(s.id), at.fire).mul(rub.r.sub(0.5).mul(0.55).mul(close).add(1)).mul(oneMinus(smoothstep(0.55, 0.80, pit.b).mul(0.45).mul(touch))).toVar();
    // small chips pressed into the mortar while it was wet
    const chip = smoothstep(0.62, 0.70, noise(vec2(u, v).div(0.37).add(0.6)).b).mul(close).toVar(), bedded = mortar.mul(rub.b.sub(0.5).mul(0.35).add(1)).mul(oneMinus(chip.mul(0.35))).toVar();
    // on a slope the rain has washed it out of the joints in whole stretches, and they are dark
    bedded.mulAssign(mix(float(1), float(0.40), smoothstep(0.42, 0.60, noise(vec2(u.div(19), v.div(13)).add(0.57)).r.mul(0.7).add(rub.a.mul(0.3))).mul(at.studs)));
    body.assign(mix(body, mix(bedded, own, stone), seen));
    const round = smoothstep(bed.add(size.mul(0.26)), bed, s.edge).mul(stone).toVar(), way = s.to.negate().div(max(length(s.to), 0.05)).toVar();
    tilt.assign(way.mul(round).mul(at.studs.mul(0.35).add(0.85)).add(vec2(h1(s.id.mul(19.1)), h1(s.id.mul(23.7))).sub(0.5).mul(at.studs.mul(0.5).add(0.5)).mul(stone)).add(vec2(pit.r.sub(0.5), rub.b.sub(0.5)).mul(0.7).mul(close)).mul(seen));
    ao.mulAssign(oneMinus(smoothstep(size.mul(0.10), 0, abs(s.edge.sub(bed))).mul(0.34).mul(seen)));
  });
  // stains: a little, and wide
  const broad = noise(vec2(u.div(31), v.div(23)).add(0.21)).r.sub(0.5).mul(0.34).add(noise(vec2(u.div(7.7), v.div(9.1))).g.sub(0.5).mul(0.20)).toVar();
  body.mulAssign(broad.add(1));
  body.assign(mix(body, vec3(light).mul(vec3(0.98, 0.93, 0.66)), smoothstep(0.60, 0.78, noise(vec2(u.div(3.3), v.div(2.1)).add(0.7)).b).mul(smoothstep(0.4, 0.62, noise(vec2(u, v).div(37)).g)).mul(smoothstep(0.25, 0.6, at.n.y)).mul(0.45))); // dry grass has rooted in the joints
  // the long stones that stick out
  const sunny = float(1).toVar();
  If(at.studs.greaterThan(0.5).and(px.lessThan(0.5)).and(at.n.y.greaterThan(0.12)).and(at.n.y.lessThan(0.9)), () => {
    const each = vec2(1.55, 1.30), q = vec2(u, v).div(each).toVar(), g = floor(q).toVar(), sn = dot(at.sun, at.n).toVar(), run = vec2(dot(at.sun, T), dot(at.sun, B)).negate().div(max(sn, 0.08)).mul(0.32).toVar(), long = length(run).toVar();
    run.mulAssign(min(float(1.35).div(max(long, 1e-3)), 1));
    const shade = float(0).toVar(), head = float(0).toVar(), lit = vec2(0).toVar(), soft = px.mul(0.7).add(0.015).toVar(), long2 = max(dot(run, run), 1e-4).toVar();
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const c = g.add(vec2(i, j)), a = h2(c.x.add(0.3), c.y.add(0.7)).toVar(), b = h1(a.mul(53.3)).toVar(), d = q.sub(c).sub(vec2(a, b).mul(0.8).add(0.1)).mul(each).toVar(), r = h1(b.mul(37.7)).mul(0.08).add(0.12).mul(step(h1(b.mul(91.9)), 0.72)).toVar();
      const t = clamp(dot(d, run).div(long2), 0, 1), l = length(d.sub(run.mul(t))), inn = smoothstep(r.add(soft), r.sub(soft), length(d)).toVar();
      shade.assign(max(shade, smoothstep(r.add(soft), r.sub(soft), l).mul(step(0.05, r)))); If(inn.greaterThan(head), () => { head.assign(inn); lit.assign(d.div(max(r, 0.05))); });
    }
    head.mulAssign(step(0.05, head)); shade.mulAssign(oneMinus(head)).mulAssign(smoothstep(0.0, 0.1, sn));
    sunny.assign(oneMinus(shade.mul(0.92)));
    ao.mulAssign(oneMinus(shade.mul(0.30))); tilt.assign(mix(tilt, lit.mul(0.9), head.mul(smoothstep(0.08, 0.03, px)))); body.mulAssign(head.mul(0.12).add(1));
  });
  out.col.assign(body); out.tilt.assign(tilt); out.ao.mulAssign(ao); out.rough.assign(0.95); out.sunny.mulAssign(sunny);
}

/**
 * Rock that a figure was hewn from where it stood, and that wind and salt have had since: the Sphinx. Its beds are its shape's; what is drawn here is what one sees of them from near:
 * cream and ochre by turns up the face, a crumbling skin pitted from the size of a fist down to that of a pea, paler where it scaled off last. Nothing in it is drawn out along the beds,
 * or it is planed wood. `hard` is 1 for a head of a closer grain, which kept the mason's surface: smoother, and veined with rose and ochre.
 */
export function hewn(at: { p: N; n: N; px: N; tone: N; hard: N }, out: Look): void {
  const { p, n, px, tone, hard } = at, { T, B } = onFace(p, n), w = abs(n).pow(vec3(5)).toVar(); w.divAssign(w.x.add(w.y).add(w.z));
  const all = (q: N, size: number, o: number): N => noise(q.zy.div(size).add(o)).mul(w.x).add(noise(q.xz.div(size).add(o)).mul(w.y)).add(noise(q.xy.div(size).add(o)).mul(w.z));
  const some = smoothstep(0.16, 0.05, px).toVar(), close = smoothstep(0.05, 0.014, px).toVar(), touch = smoothstep(0.012, 0.003, px).toVar();
  const wide = all(p, 13, 0.13).toVar(), mid = all(p, 3.1, 0.37).toVar(), hand = all(p, 2.1, 0.71).toVar(), grit = all(p, 0.61, 0.19).toVar();
  const h = p.y.add(p.x.mul(0.014)).add(mid.r.sub(0.5).mul(0.35)).toVar(), bed = noise(vec2(h.div(5.3), 0.31)).r.sub(0.5).mul(1.1).add(noise(vec2(h.div(1.37), wide.r.mul(0.2))).b.sub(0.5).mul(some)).toVar();
  const col = tone.mul(mix(vec3(0.90, 0.86, 0.79), vec3(1.10, 1.12, 1.13), smoothstep(-0.32, 0.32, bed).mul(0.62).add(wide.g.mul(0.38)))).toVar();
  // rose and ochre veins across the smooth stone, where it was laid down aslant by the sea
  const vein = noise(vec2(p.y.add(p.x.add(p.z).mul(0.13)).div(1.9), wide.b.mul(0.12))).b.toVar();
  col.assign(mix(col, col.mul(mix(vec3(0.95, 0.92, 0.88), vec3(1.12, 1.02, 0.96), smoothstep(0.36, 0.64, vein))), hard.mul(0.75)));
  const rough = mix(float(1), float(0.42), hard).toVar();
  // the smooth stone has parted along its beds in hair lines, broken off and taken up again, and rain has run brown from its brow
  const seam = p.y.add(mid.g.sub(0.5).mul(0.22)).div(0.83).toVar(), nr = floor(seam).toVar(), off = abs(seam.sub(nr).sub(0.5).sub(noise(vec2(nr.mul(0.37), 0.7)).r.sub(0.5).mul(0.7))).mul(0.83).toVar();
  const along = noise(vec2(p.x.add(p.z).div(5.7).add(nr.mul(0.29)), nr.mul(0.173))).r.toVar(), hair = smoothstep(max(px.mul(1.3), 0.022), 0, off).mul(smoothstep(0.47, 0.60, along)).mul(min(float(0.03).div(px), 1)).toVar();
  const ran = noise(vec2(p.x.sub(p.z).div(6.1), p.y.div(23).add(0.2))).g.mul(0.6).add(noise(vec2(p.x.sub(p.z).div(2.3), p.y.div(13))).b.mul(0.4)).toVar();
  col.assign(mix(col, col.mul(vec3(0.74, 0.66, 0.58)), smoothstep(0.52, 0.74, ran).mul(smoothstep(0.42, 0.62, wide.r)).mul(oneMinus(smoothstep(0.1, 0.5, n.y))).mul(hard).mul(0.42)));
  col.mulAssign(oneMinus(hair.mul(hard).mul(0.42)));
  col.mulAssign(mid.b.sub(0.5).mul(0.24).mul(rough).add(1)).mulAssign(hand.r.sub(0.5).mul(0.34).mul(some).mul(rough).add(1)).mulAssign(grit.b.sub(0.5).mul(0.32).mul(close).mul(rough.mul(0.6).add(0.4)).add(1));
  // hollows: many where the bed is soft, next to none on the head
  const hollow = (q: N): N => smoothstep(0.50, 0.30, all(q, 2.9, 0.55).r).mul(0.6).add(smoothstep(0.52, 0.30, all(q, 1.73, 0.83).b).mul(0.4)), here = hollow(p).toVar(), e = max(px.mul(1.5), 0.05).toVar(); // (a shorter step finds only the steps of the picture the noise is kept in, and speckles)
  col.mulAssign(oneMinus(here.mul(some).mul(rough).mul(0.30))); out.ao.mulAssign(oneMinus(here.mul(some).mul(rough).mul(0.34)));
  out.tilt.assign(vec2(hollow(p.add(T.mul(e))).sub(here), hollow(p.add(B.mul(e))).sub(here)).div(e).mul(0.062).clamp(-0.6, 0.6).mul(close).mul(rough));
  out.tilt.addAssign(vec2(grit.r.sub(0.5), grit.b.sub(0.5)).mul(0.55).mul(touch).mul(rough.mul(0.7).add(0.3)).add(vec2(hand.r.sub(0.5), hand.b.sub(0.5)).mul(0.8).mul(some).mul(rough)));
  col.mulAssign(oneMinus(smoothstep(0.60, 0.80, grit.b).mul(touch).mul(0.20)));
  col.assign(mix(col, tone.mul(vec3(1.12, 1.09, 1.02)), smoothstep(0.55, 0.95, n.y).mul(0.55))); // dust and sand on what looks up
  out.col.assign(col); out.rough.assign(0.95);
}

/**
 * Small sawn blocks of pale limestone laid close, by which old rock is held together: the Sphinx's paws and flanks. The joints are hairlines and most can't be seen; what tells it for
 * masonry is that one block is a little paler or browner than the next, and a course or two of another campaign another stone. Contrast from block to block .07 (measured), never a net of black lines.
 */
export function faced(at: { p: N; n: N; px: N; tone: N; high: N }, out: Look): void {
  const { p, n, px, tone, high } = at, top = step(0.72, n.y).toVar(), side = step(abs(n.z), abs(n.x)).toVar();
  // (its courses are level and go round the bends, so they are told by height and by the way the wall runs on the whole: on a rounded face "along it" is another way at every spot)
  const u = select(top.greaterThan(0.5), p.z, select(side.greaterThan(0.5), p.z, p.x)).add(side.mul(31.7)).toVar(), v = select(top.greaterThan(0.5), p.x, p.y).toVar(), row = floor(v.div(high)).toVar(), own = h1(row.mul(0.731).add(3.1)).toVar();
  const deal = noise(vec2(u, v).div(9.7).add(0.23)).toVar(), long = high.mul(own.mul(0.9).add(1.7)).toVar(), x = u.div(long).add(own.mul(7.3)).toVar(), k = floor(x).toVar();
  const shift = (i: N): N => h2(i.mul(0.37), row.mul(0.53)).sub(0.5).mul(0.5), cell = k.sub(step(x, k.add(shift(k)))).add(step(k.add(1).add(shift(k.add(1))), x)).toVar();
  const from = cell.add(shift(cell)).toVar(), to = cell.add(1).add(shift(cell.add(1))).toVar(), id = h2(cell.mul(0.619).add(0.3), row.mul(0.271)).toVar(), id2 = h1(id.mul(91.7)).toVar();
  const ex = min(x.sub(from), to.sub(x)).mul(long).toVar(), low = v.sub(row.mul(high)).toVar(), ey = min(low, high.sub(low)).toVar(), edge = min(ex, ey).toVar();
  const seen = smoothstep(high.mul(1.1), high.mul(0.28), px).toVar(), close = smoothstep(0.05, 0.012, px).toVar(), touch = smoothstep(0.010, 0.003, px).toVar();
  const wide = noise(vec2(u, v).div(5.3)).toVar(), mid = noise(vec2(u, v).div(1.23).add(vec2(id2, id).mul(5))).toVar(), grit = noise(vec2(u, v).div(0.31).add(vec2(id, id2))).toVar();
  const col = tone.mul(mix(vec3(0.95, 0.91, 0.85), vec3(1.07, 1.08, 1.08), deal.r.mul(0.6).add(wide.g.mul(0.4)))).toVar();
  col.mulAssign(id.sub(0.5).mul(0.24).add(own.sub(0.5).mul(0.08)).mul(seen).add(1)); col.mulAssign(mix(vec3(1), mix(vec3(1.03, 0.985, 0.93), vec3(0.99, 1.005, 1.03), id2), seen));
  // here and there one has gone to crumbs, more of them where the wall is old
  const poor = step(oneMinus(smoothstep(0.40, 0.72, deal.b).mul(0.16)), h1(id.mul(57.3))).mul(seen).toVar();
  col.mulAssign(oneMinus(poor.mul(mid.r.mul(0.4).add(0.08))));
  const gap = mix(float(0.004), float(0.012), smoothstep(0.35, 0.7, mid.g)).toVar(), joint = clamp(gap.sub(edge).add(px.mul(0.5)).div(px), 0, 1).mul(min(gap.mul(2.2).div(px), 1)).mul(smoothstep(0.30, 0.62, wide.b).mul(0.7).add(0.3)).toVar();
  col.mulAssign(oneMinus(joint.mul(0.55))); out.ao.mulAssign(oneMinus(joint.mul(0.4)));
  col.mulAssign(mid.b.sub(0.5).mul(0.20).add(1)).mulAssign(grit.r.sub(0.5).mul(0.30).mul(close).add(1));
  out.tilt.assign(vec2(id.sub(0.5), id2.sub(0.5)).mul(0.10).mul(seen).add(vec2(grit.r.sub(0.5), grit.b.sub(0.5)).mul(poor.mul(0.7).add(0.35)).mul(close)).add(vec2(mid.r.sub(0.5), mid.b.sub(0.5)).mul(0.30)));
  const soft = smoothstep(0.03, 0, edge).mul(close).mul(0.5); out.tilt.addAssign(vec2(select(x.sub(from).lessThan(to.sub(x)), float(-1), float(1)).mul(step(ex, ey)), select(low.lessThan(high.mul(0.5)), float(-1), float(1)).mul(step(ey, ex))).mul(soft));
  col.mulAssign(oneMinus(smoothstep(0.62, 0.82, grit.b).mul(touch).mul(0.25)));
  col.assign(mix(col, tone.mul(vec3(1.10, 1.07, 1.0)), smoothstep(0.6, 0.95, n.y).mul(0.6)));
  out.col.assign(col); out.rough.assign(0.93);
}

/**
 * Old brick laid in lime: Rome's, thin and long, or `new`, that of the masons who propped its ruins since. In a photograph the shades of a real wall of it lie .20 to .37 apart at every size of mark,
 * from the brick to the patch metres wide, where a wall that repeats one tidy bond has .05: so there are fired brick by brick shades, courses laid out of another load, the square holes that
 * held the scaffolds, in level rows, washes of old plaster, and patches where the skin has come off whole bricks at a time and the rubble behind it shows. `under` is how far below a ledge a spot lies.
 */
export function oldBrick(at: { p: N; u: N; v: N; px: N; tone: N; fresh: N; under: N; upright: N }, out: Look): void {
  const { u, v, px, tone, fresh, under, upright } = at, high = mix(float(0.056), float(0.066), fresh).toVar(), row = floor(v.div(high)).toVar(), long = mix(float(0.30), float(0.27), fresh).toVar();
  const lay = h1(row.mul(0.619).add(0.7)).toVar(), x = u.div(long).add(mix(lay, row.mod(2).mul(0.5), fresh)).toVar(), k = floor(x).toVar(), id = h2(k.mul(0.37), row.mul(0.53)).toVar(), id2 = h1(id.mul(91.7)).toVar();
  const ex = min(fract(x), oneMinus(fract(x))).mul(long).toVar(), low = v.sub(row.mul(high)).toVar(), ey = min(low, high.sub(low)).toVar(), edge = min(ex, ey).toVar();
  const seen = smoothstep(high.mul(0.85), high.mul(0.25), px).toVar(), close = smoothstep(0.05, 0.012, px).toVar(), old = oneMinus(fresh).toVar();
  const light = dot(tone, vec3(0.2126, 0.7152, 0.0722)).toVar(), wide = noise(vec2(u.div(13), v.div(9)).add(0.17)).toVar(), mid = noise(vec2(u, v).div(3.7).add(0.61)).toVar(), hand = noise(vec2(u, v).div(0.97).add(0.29)).toVar();
  const lime = mix(tone, vec3(light).mul(vec3(1.09, 0.99, 0.84)), 0.62).mul(1.28).toVar();
  // out of the kiln: red, orange, buff, a few burnt dark; and by the load, a stretch of some courses at a time
  const load = noise(vec2(u.div(29), floor(v.div(high.mul(9))).mul(0.137).add(0.4))).r.sub(0.5).toVar(), kiln = h1(id.mul(43.3)).toVar();
  const fired = mix(vec3(0.90, 0.80, 0.74), vec3(1.10, 1.12, 1.10), kiln).mul(oneMinus(smoothstep(0.90, 0.94, id2).mul(0.40))).toVar(), grain = grains(u, v, high.mul(1.6), px).toVar();
  const body = tone.mul(mix(vec3(exp(grain.mul(mix(float(0.46), float(0.24), fresh)))), fired.mul(id.sub(0.5).mul(0.40).add(1)), seen)).toVar();
  body.mulAssign(mix(vec3(1), mix(vec3(0.86, 0.80, 0.78), vec3(1.16, 1.20, 1.20), load.mul(1.5).add(0.5).clamp(0, 1)), old.mul(0.6).add(0.2)));
  const joint = clamp(mix(float(0.0075), float(0.005), fresh).add(hand.g.sub(0.5).mul(0.006)).sub(edge).add(px.mul(0.5)).div(px), 0, 1).mul(smoothstep(high.mul(0.7), high.mul(0.18), px)).toVar(), dug = smoothstep(0.44, 0.66, hand.r.mul(0.5).add(mid.b.mul(0.5))).toVar(); // (mortar pale where it holds, dark where it is washed out)
  body.assign(mix(body, mix(lime.mul(0.92), tone.mul(0.38), dug), joint.mul(0.85)));
  const tilt = vec2(id.sub(0.5), id2.sub(0.5)).mul(0.22).mul(seen).add(vec2(hand.r.sub(0.5), hand.b.sub(0.5)).mul(0.5).mul(close)).toVar(), ao = oneMinus(joint.mul(dug).mul(0.35)).toVar();
  // one course in some two dozen is of great tiles that go right through the wall, and shows as a line from afar
  const lift = high.mul(24).toVar(), step_ = v.div(lift).toVar(), rung = floor(step_).toVar(), through = v.sub(rung.mul(lift)).toVar();
  body.mulAssign(oneMinus(smoothstep(high.mul(1.5).add(px), high.mul(1.1), through).mul(old).mul(min(high.mul(2).div(px), 1)).mul(0.20)));
  // old plaster and lime still cling in thin clouds; rain has taken soot down from every ledge
  const cling = smoothstep(0.54, 0.76, wide.g.mul(0.5).add(mid.r.mul(0.35)).add(hand.b.mul(0.15))).mul(upright).toVar(), streak = noise(vec2(u.div(3.1), v.div(37)).add(0.43)).r.mul(0.6).add(noise(vec2(u.div(1.1), v.div(19))).b.mul(0.4)).toVar();
  body.assign(mix(body, lime.mul(hand.g.mul(0.3).add(0.85)), cling.mul(0.42)));
  body.mulAssign(oneMinus(smoothstep(0.46, 0.66, streak).mul(upright).mul(oneMinus(smoothstep(0.5, 6, under)).mul(0.30).add(0.16)).mul(oneMinus(fresh.mul(0.5)))));
  body.mulAssign(wide.b.sub(0.5).mul(0.40).add(mid.g.sub(0.5).mul(0.26)).add(1));
  // where the skin has fallen: by whole bricks, so its edge goes in steps; the rubble it was laid against lies a hand further in
  const sq = vec2(floor(x).add(0.5).sub(mix(lay, row.mod(2).mul(0.5), fresh)).mul(long), row.add(0.5).mul(high)).toVar(), lost = (q: N): N => noise(q.div(vec2(11.3, 7.9)).add(0.77)).level(4).r.mul(0.72).add(noise(q.div(4.7).add(0.15)).level(3).b.mul(0.28));
  const bare = smoothstep(0.585, 0.600, lost(mix(vec2(u, v), sq, seen))).mul(old).mul(upright).toVar();
  If(bare.greaterThan(0.01), () => {
    const size = float(0.17), s = pebbled(u.add(hand.r.sub(0.5).mul(0.1)), v, size), tuff = h1(s.id.mul(41.7)).toVar(), k2 = smoothstep(0.62, 0.22, px.div(size)).toVar(), set = smoothstep(0.012, 0.026, s.edge).toVar();
    const lump = vec3(light).mul(mix(vec3(0.92, 0.76, 0.58), vec3(1.34, 1.14, 0.90), tuff)), heart = mix(lime.mul(0.80).mul(hand.b.mul(0.5).add(0.75)), lump, set).toVar();
    const over = smoothstep(0.585, 0.600, lost(vec2(u, v.add(0.13)))).oneMinus().mul(close.mul(0.5).add(0.5)).toVar(); // in the shade of the bricks that hang over it
    heart.assign(mix(vec3(light).mul(vec3(1.14, 0.98, 0.78)).mul(exp(grains(u, v, size, px).mul(0.55))), heart, k2)); heart.mulAssign(oneMinus(over.mul(0.30)));
    body.assign(mix(body, heart, bare)); ao.mulAssign(oneMinus(over.mul(0.3).mul(bare)));
    tilt.assign(mix(tilt, s.to.negate().div(max(length(s.to), 0.05)).mul(smoothstep(0.07, 0.02, s.edge)).mul(k2).mul(0.8).add(vec2(hand.r.sub(0.5), hand.g.sub(0.5)).mul(0.9)), bare));
  });
  // the holes that held the scaffolds, one row above each course of tiles
  const apart = float(2.35), pc = u.div(apart).add(h1(rung.mul(0.77)).mul(0.6)).toVar(), pk = floor(pc).toVar(), pd = h2(pk.mul(0.71), rung.mul(0.43)).toVar();
  const hx = abs(fract(pc).sub(pd.mul(0.4).add(0.3))).mul(apart).sub(0.075).toVar(), hy = abs(through.sub(high.mul(3.2))).sub(0.085).toVar(), hole = clamp(max(hx, hy).negate().div(px).add(0.5), 0, 1).mul(min(float(0.16).div(px), 1)).mul(step(h1(pd.mul(37.1)), 0.74)).mul(upright).mul(old).toVar();
  body.assign(mix(body, tone.mul(vec3(0.10, 0.09, 0.08)), hole.mul(0.9))); ao.mulAssign(oneMinus(hole.mul(0.6)));
  out.col.assign(body); out.tilt.assign(tilt); out.ao.mulAssign(ao); out.rough.assign(0.95);
}

/**
 * Cut stone that has stood in rain and heat for a thousand years: the Maya's, and whatever else is told as "weathered". A black skin of small life sits on it stone by stone, one all black
 * beside one that is still pale, most of it where rain lies longest; it is not paint in clouds that pay no heed to the joints. In photographs of Chichen Itza the shades lie .16 to .23 apart at
 * every size of mark. The joints have opened, corners are worn round, here and there a stone is gone. `laid` is 0 for what is one stone by itself.
 */
export function crusted(at: { u: N; v: N; px: N; tone: N; size: N; up: N; laid: N }, out: Look): void {
  const { u, px, tone, up, laid } = at, stair = step(4.9, at.size).mul(laid).toVar(), size = mix(at.size, float(0.34), stair).toVar(), v = at.v.add(sin(at.v.div(size).mul(1.83)).mul(size).mul(0.16)).toVar(), row = floor(v.div(size)).toVar(), own = h1(row.mul(0.731).add(3.1)).toVar();
  const long = size.mul(own.mul(0.7).add(1.15)).toVar(), x = u.div(long).add(own.mul(7.3)).toVar(), k = floor(x).toVar(), shift = (i: N): N => h2(i.mul(0.37), row.mul(0.53)).sub(0.5).mul(0.6);
  const cell = k.sub(step(x, k.add(shift(k)))).add(step(k.add(1).add(shift(k.add(1))), x)).toVar(), from = cell.add(shift(cell)).toVar(), to = cell.add(1).add(shift(cell.add(1))).toVar();
  const id = mix(h1(tone.x.mul(911)), h2(cell.mul(0.619).add(0.3), row.mul(0.271)), laid).toVar(), id2 = h1(id.mul(91.7)).toVar(), id3 = h1(id.mul(37.3)).toVar();
  const low = v.sub(row.mul(size)).toVar(), hand = noise(vec2(u, v).div(1.07).add(vec2(id, id2).mul(7))).toVar(), mid = noise(vec2(u, v).div(3.9).add(0.61)).toVar(), wide = noise(vec2(u.div(17), v.div(13)).add(0.17)).toVar(), grit = noise(vec2(v, u).div(0.67).add(vec2(id, id2).mul(5))).toVar();
  const ex = min(x.sub(from), to.sub(x)).mul(long).toVar(), ey = min(low, size.sub(low)).add(stair).toVar(), worn = smoothstep(0.35, 0.8, hand.g).mul(0.020).add(0.003).toVar(), corner = max(float(0.06).sub(ex), 0).mul(max(float(0.06).sub(ey), 0)).mul(9).toVar(), edge = min(ex, ey).sub(corner).toVar();
  const seen = smoothstep(size.mul(0.95), size.mul(0.26), px).mul(laid).toVar(), close = smoothstep(0.05, 0.012, px).toVar(), touch = smoothstep(0.010, 0.003, px).toVar();
  const light = dot(tone, vec3(0.2126, 0.7152, 0.0722)).toVar(), grain = grains(u, v, size, px).mul(oneMinus(seen)).mul(laid).toVar();
  const pale = mix(tone, vec3(light).mul(vec3(1.05, 1.0, 0.90)), 0.62).mul(1.50).toVar(), stone = pale.mul(mix(vec3(1.06, 0.99, 0.88), vec3(0.97, 1.0, 1.04), id3)).mul(id2.sub(0.5).mul(0.30).mul(seen).add(1)).toVar();
  // how black: by the stretch of wall, by the stone, by what faces the sky, and in blots of a hand or two
  const black = wide.r.sub(0.5).mul(1.0).add(mid.b.sub(0.5).mul(0.7)).add(id.sub(0.5).mul(0.52).mul(seen)).add(hand.r.sub(0.5).mul(0.8)).add(grit.b.sub(0.5).mul(0.55).mul(close)).add(smoothstep(0.15, 0.9, up).mul(0.10)).add(smoothstep(size.mul(0.35), 0, size.sub(low)).mul(0.10).mul(seen)).toVar();
  const crust = smoothstep(-0.16, 0.30, black.add(grain.mul(0.35))).mul(0.80).toVar();
  const body = mix(stone, vec3(light).mul(mix(vec3(0.46, 0.45, 0.42), vec3(0.62, 0.60, 0.52), grit.r)), crust).mul(exp(grain.mul(0.32))).toVar();
  body.assign(mix(body, vec3(light).mul(vec3(1.25, 0.98, 0.52)), smoothstep(0.64, 0.80, mid.g.mul(0.5).add(grit.b.mul(0.5))).mul(0.30).mul(close))); // rings of orange lichen
  const soft = max(px.mul(0.7), 0.002).toVar(), joint = smoothstep(worn.add(soft), worn.sub(soft), edge).mul(seen).mul(min(worn.mul(2.5).div(px), 1)).toVar(), gone = step(0.982, h1(id.mul(57.3))).mul(seen).mul(smoothstep(0.02, 0.05, edge)).toVar();
  body.mulAssign(oneMinus(joint.mul(0.62))); body.assign(mix(body, vec3(light).mul(vec3(0.34, 0.31, 0.26)).mul(hand.b.add(0.5)), gone.mul(0.85)));
  out.ao.mulAssign(oneMinus(max(joint.mul(0.5), gone.mul(0.55))));
  body.mulAssign(grit.a.sub(0.5).mul(0.35).mul(close).add(1)).mulAssign(oneMinus(smoothstep(0.62, 0.82, grit.b).mul(touch).mul(0.35)));
  const rim = smoothstep(0.045, 0.004, edge).mul(seen).mul(0.55).toVar(), across = step(ex, ey).toVar();
  out.tilt.assign(vec2(select(x.sub(from).lessThan(to.sub(x)), float(-1), float(1)).mul(across), select(low.lessThan(size.mul(0.5)), float(-1), float(1)).mul(oneMinus(across))).mul(rim)
    .add(vec2(id.sub(0.5), id2.sub(0.5)).mul(0.34).mul(seen)).add(vec2(hand.r.sub(0.5), hand.b.sub(0.5)).mul(0.8)).add(vec2(grit.r.sub(0.5), grit.b.sub(0.5)).mul(0.9).mul(close)));
  out.col.assign(body); out.rough.assign(0.95);
}
