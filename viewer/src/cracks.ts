// Where blocks of rock part. hew.ts sets a wall out in blocks and moves each a little before or behind the next, but its mesh has a corner every hand or two at best,
// and a joint that is no more than a soft step looks like cloth over a chair. Here the same blocks are asked for each pixel: how far it is to the next one, and
// there lies a crack as wide as a finger or a hand, black inside, with a worn lip on both sides. Which block is which comes from whole numbers alone, so it is the same
// here, in hew.ts and in photocopy/blocks.py.
import { If, abs, dot, exp, float, floor, int, max, min, mix, select, sign, smoothstep, step, texture, uint, vec2, vec3 } from './nodes';
import { layOut } from './hew';
import { noiseTexture } from './noise';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** A number from 0 to 1 for two whole ones: `chaos` in hew.ts. */
export function chaos(i: N, j: N): N {
  const h = uint(i).bitXor(uint(0x5bf03635)).mul(uint(0x27d4eb2d)).bitXor(uint(j).add(uint(0x165667b1)).mul(uint(0x9e3779b1))).toVar();
  const k = h.bitXor(h.shiftRight(uint(15))).mul(uint(0x2c1b3c6d)).toVar();
  return float(k.bitXor(k.shiftRight(uint(13)))).div(4294967296);
}

/** Smooth random numbers in space, about -1 to 1: `wave` there. */
function wave(p: N): N {
  const i = floor(p).toVar(), f = p.sub(i).toVar(), t = f.mul(f).mul(f.mul(-2).add(3)).toVar(), on = (v: N, e: number) => int(v).add(int(e)).bitAnd(int(31));
  const at = (a: number, b: number, c: number) => chaos(on(i.x, a).mul(int(1024)).add(on(i.y, b).mul(int(32))).add(on(i.z, c)), int(77));
  const line = (b: number, c: number) => mix(at(0, b, c), at(1, b, c), t.x), flat = (c: number) => mix(line(0, c), line(1, c), t.y);
  return mix(flat(0), flat(1), t.z).mul(2).sub(1);
}

/** Which piece of a line a place is in, metres to its nearer end, that end's number, and to which side of it the place lies: `cutUp` there. */
export function cutUp(x: N, size: number, salt: N): { at: N; d: N; which: N; side: N } {
  const u = x.div(size).toVar(), i = int(floor(u)).toVar(), end = (i: N) => float(i).add(chaos(i, salt).mul(0.76).sub(0.38)).toVar(), a = end(i), b = end(i.add(int(1)));
  const lo = u.sub(a).toVar(), hi = b.sub(u).toVar(), left = abs(lo).lessThan(abs(hi)).toVar();
  return { at: i.sub(select(lo.lessThan(0), int(1), int(0))).add(select(hi.lessThanEqual(0), int(1), int(0))).toVar(), d: min(abs(lo), abs(hi)).mul(size).toVar(), which: select(left, i, i.add(int(1))).toVar(), side: select(left, sign(lo), sign(hi).negate()).toVar() };
}

/** How far a joint strays to one side at `t` metres along it, -0.5 to 0.5: hard rock parts in straight runs of about `size` metres that meet at corners, and here and there
 *  it jumps to the next plane beside it. Smooth noise would make it a furrow in clay. */
export function jag(t: N, size: number, salt: N): N {
  const u = t.div(size).toVar(), end = (i: N) => float(i).add(chaos(i, salt).mul(0.76).sub(0.38)), at = (i: N) => chaos(i.add(int(907)), salt);
  const j = int(floor(u)).toVar(), i = j.sub(select(u.lessThan(end(j)), int(1), int(0))).add(select(u.greaterThanEqual(end(j.add(int(1)))), int(1), int(0))).toVar();
  const a = end(i).toVar(), t1 = u.sub(a).div(end(i.add(int(1))).sub(a)).toVar();
  return mix(at(i), at(i.add(int(1))), t1).mul(0.72).add(chaos(i.add(int(433)), salt).mul(0.28)).sub(0.5);
}

/** The cracks at `p` on rock that looks toward `n`: what to multiply its colour by, how much its face turns, and how open it lies. `foot` is the metres of a pixel, `dx` and
 *  `dy` the steps to the next ones, `on` how much of it is wanted, `lie` which way its beds look where they stand on end. */
export function cracks(p: N, n: N, foot: N, dx: N, dy: N, on: N, lie?: readonly number[]): { tint: N; lean: N; open: N } {
  const tint = float(1).toVar(), lean = vec3(0).toVar(), open = float(1).toVar(), w = on.mul(smoothstep(0.4, 0.12, foot)).toVar();
  const { axes, size } = layOut(lie), steep = !!lie && lie[1] ** 2 < 0.3; // (beds on end part along joints that run straight up a bared slab, as high as it stands)
  If(w.greaterThan(0.01), () => {
    const across = axes.map((v) => vec3(...(v as [number, number, number]))), square = across.map((v) => abs(dot(n, v)).toVar());
    // the noise lies flat on whichever side of a block the wall is there: on any other plane it is drawn out into hair
    const flat = (q: N) => { const [a, u, b] = across.map((v) => dot(q, v)); return select(square[2].greaterThan(max(square[0], square[1])), vec2(a, u), select(square[0].greaterThan(square[1]), vec2(u, b), vec2(a, b))); };
    const at = flat(p).toVar(), ax = flat(dx).toVar(), ay = flat(dy).toVar(), read = (m: number, over: number) => texture(noiseTexture(), at.div(m).add(over)).grad(ax.div(m), ay.div(m));
    const coarse = read(3.7, 0).toVar(), fine = read(0.53, 0.37).toVar(), broad = read(23, 0.71).toVar(), sway = wave(p.div(23)).mul(0.35).toVar();
    // no crack is a ruled line. Where the wall lies nearly in the plane of a crack, the same stray would move it many times as far
    const lies = square.map((q) => max(q.mul(q).oneMinus(), 0.09).sqrt().toVar());
    const chip = coarse.rgb.sub(0.5).mul(0.05).add(fine.rgb.sub(0.5).mul(0.05)).toVar(), plain = across.map((v, e) => dot(p, v).add(sway.mul(e === 2 ? 1 : 2)).toVar());
    const [A, U, B] = plain.map((q, e) => {
      const which = cutUp(q, size[e], int(e * 57 + 7)).which, along = plain[e ? 0 : 1].add(plain[e === 2 ? 1 : 2].mul(0.77)); // (it runs along whichever of the two the wall has)
      return q.add(jag(along, steep && !e ? 5.5 : 1.9, which.mul(int(13)).add(int(e * 101 + 19))).mul(steep && !e ? 0.5 : 0.62).add([chip.x, chip.y, chip.z][e]).mul(lies[e])).toVar();
    });
    const by = float(0).toVar(); // how near one of the great ones is
    const lay = (part: number, w: N) => {
      const small = part > 1, k = cutUp(B.mul(part), size[2], int(11)), i = cutUp(A.mul(part), size[0], k.at.mul(int(5)).add(int(1))), j = cutUp(U.mul(part), size[1], k.at.mul(int(5)).add(int(2)).add(i.at.mul(int(131))));
      // each block has weathered in its own way
      const own = chaos(i.at.mul(int(31)).add(j.at), k.at.add(int(small ? 91 : 17))).sub(0.5);
      tint.mulAssign(own.mul(small ? 0.10 : 0.17).mul(w).mul(small ? broad.g.mul(1.4).add(0.3) : 1).add(1));
      [i, j, k].forEach((q, e) => {
        const its = chaos(q.which.mul(int(7)).add(int(e * 1009 + part)), e === 2 ? int(3) : k.at).toVar(), far = q.d.div(lies[e].mul(part)).toVar();
        // some stand open, more of them in one stretch of the wall than in the next, and none all the way
        // (the small ones come in nests, along the great ones and where the rock is crushed, and there each ends at the next: one by one they were ticks of a pen)
        const nest = small ? smoothstep(0.3, 0.8, by.add(smoothstep(0.56, 0.70, broad.r).mul(0.75))).toVar() : null;
        const holds = (nest ? smoothstep(0, 0.2, nest) : smoothstep(0, 0.12, its.sub(0.24).add(broad.r.sub(0.5).mul(0.9))).mul(smoothstep(steep && !e ? 0.16 : 0.26, steep && !e ? 0.32 : 0.44, coarse.a.mul(0.35).add(broad.b.mul(0.65)).add(its.mul(0.12))))).mul(smoothstep(0.85, 0.65, square[e])).mul(w).toVar();
        const gape = its.mul(its).mul(small ? 0.035 : 0.09).add(small ? 0.004 : 0.018).mul(fine.g.mul(1.3).add(0.35)).mul(nest ?? 1).add(small ? 1e-4 : 0).toVar(), wide = max(foot.mul(0.7), gape).toVar();
        const line = exp(far.div(wide).pow(2).negate()).mul(gape.div(wide)).mul(holds).toVar();
        if (!small) by.assign(max(by, exp(far.negate()).mul(smoothstep(0.03, 0.08, gape)).mul(holds)));
        tint.mulAssign(line.mul(0.72).oneMinus());
        open.mulAssign(line.mul(0.93).oneMinus().mul(exp(far.div(gape.mul(3.2).add(0.03)).negate()).mul(holds).mul(0.32).oneMinus()));
        const lip = max(gape.mul(2.6), foot.mul(1.2)).toVar();
        lean.subAssign(across[e].mul(q.side).mul(exp(far.div(lip).pow(2).negate())).mul(holds).mul(gape.mul(2.6).div(lip)).mul(0.6));
      });
    };
    lay(1, w);
    // the small ones are thinner than a pixel a little further off
    const near = w.mul(smoothstep(0.14, 0.07, foot)).toVar();
    If(near.greaterThan(0.01), () => lay(4, near));
    // Such rock also comes off in shells, some of them as thick as a hand and some as a chair is high, that break along the joints: what is left of each lies in
    // steps with square corners, and where one has gone the stone is fresher.
    const lid = square[2].greaterThan(max(square[0], square[1])).toVar(), end = square[0].greaterThan(square[1]).toVar();
    const first = select(lid, across[0], select(end, across[1], across[0])).toVar(), second = select(lid, across[1], across[2]).toVar();
    const wideX = 4.3, wideY = 3.1, X0 = dot(p, first).add(sway).toVar(), Y0 = dot(p, second).add(sway).toVar();
    const long = steep ? select(lid, float(4.5), float(1)).toVar() : float(1); // a slab's pieces are as much taller than they are wide
    const X = X0.add(jag(Y0.div(long), 1.5, cutUp(X0, wideX, int(71)).which.mul(int(11)).add(int(301)))).add(chip.x.mul(1.3)).toVar(), Y = Y0.add(jag(X0, 1.2, cutUp(X0, wideX, int(71)).which.mul(int(3)).add(int(507))).mul(0.8)).add(chip.y.mul(1.3)).div(long).toVar();
    const row = cutUp(X, wideX, int(71)), next = row.which.sub(select(row.at.equal(row.which), int(1), int(0))).toVar();
    const piece = (i: N) => cutUp(Y, wideY, i.mul(int(5)).add(int(73)));
    /** how many shells have gone from a piece: more of them in one stretch than in the next */
    const gone = (i: N, j: N) => floor(texture(noiseTexture(), vec2(float(i).mul(wideX), float(j).mul(wideY)).div(41)).level(1).b.sub(0.5).mul(3.4).add(chaos(i.mul(int(17)).add(int(5)), j).mul(1.1)).add(0.9).clamp(0, 2.9));
    const mine = piece(row.at), beside = piece(next), here = gone(row.at, mine.at).toVar();
    const step = (there: N, d: N, side: N, way: N, salt: N, t: N) => {
      const high = there.sub(here).toVar(), thick = chaos(salt, int(79)).mul(0.34).add(0.12).mul(min(abs(high), 1.5)).mul(jag(t, 3.3, salt.add(int(611))).mul(2.4).add(0.95).max(0.06)).toVar(), up = high.greaterThan(0).toVar(); // the piece here stands above the next
      const soft = max(thick.mul(0.12), foot.mul(0.9)).toVar(), some = min(thick.div(soft), 1).mul(w).toVar(), face = exp(d.div(soft).pow(2).negate()).mul(some).toVar();
      // (its height runs from nothing to twice as much along one edge)
      // the edge above turns out over the drop; below it lies a dark seam, and light is kept out as far as the step is high
      lean.addAssign(way.mul(side).mul(face).mul(select(up, float(-1.1), float(0.6))));
      open.mulAssign(select(high.lessThan(0), exp(d.div(thick.mul(0.8).add(0.01)).negate()).mul(0.6).mul(some).oneMinus(), float(1)));
      tint.mulAssign(select(up, face.mul(0.12).add(1), exp(d.div(thick.mul(0.35).add(0.01)).pow(2).negate()).mul(some).mul(0.6).oneMinus()));
    };
    step(gone(next, beside.at), row.d, row.side, first, row.which, Y0);
    step(gone(row.at, mine.which.sub(select(mine.at.equal(mine.which), int(1), int(0)))), mine.d.mul(long), mine.side, second, mine.which.add(row.at.mul(int(13))), X0);
    tint.mulAssign(here.sub(0.8).mul(0.11).mul(w).add(1));
    lean.subAssign(n.mul(dot(lean, n)));
  });
  return { tint, lean, open };
}

/** The same for rock in level beds, whose courses stone.ts and hew.ts draw: few joints, but they run down through all the beds, some metres to a dozen or two apart, open and
 *  black. Each bed breaks a little to one side of the one above it, and what stands between two of them leans and has weathered as one. `dip` is how the beds fall to x and z,
 *  `wall` how the wall stands as a whole: by the side of one ledge or another a joint would come and go in dashes. `lit` is how open to the sky the
 *  stone lies already: under a lip the ledge's own shade covers the joint. `bound`: in a land of ledges nine joints in ten end where their bed does, and the next bed has its own elsewhere. `great`: how much it is one
 *  great wall of one stone there, which no bed interrupts: its joints run from top to foot with bare faces between them, and short ones would make bricks of it. */
export function clefts(p: N, n: N, foot: N, dx: N, dy: N, on: N, dip: readonly number[], wall: N = n, lit: N = float(1), bound = false, great: N = float(0)): { tint: N; lean: N; open: N } {
  const tint = float(1).toVar(), lean = vec3(0).toVar(), open = float(1).toVar(), w = on.mul(smoothstep(0.8, 0.25, foot)).mul(smoothstep(0.75, 0.5, abs(n.y))).toVar();
  const { axes } = layOut(undefined, dip);
  If(w.greaterThan(0.01), () => {
    const up = p.y.add(dot(p.xz, vec2(...(dip as [number, number])))).toVar(), east = step(abs(n.z), abs(n.x)).toVar(), flat = (q: N) => vec2(mix(q.x, q.z, east), q.y);
    const at = flat(p).toVar(), ax = flat(dx).toVar(), ay = flat(dy).toVar(), read = (m: number, over: number) => texture(noiseTexture(), at.div(m).add(over)).grad(ax.div(m), ay.div(m));
    const fine = read(0.61, 0.37).toVar(), rag = read(4.3, 0.13).toVar(), broad = read(37, 0.71).toVar(), course = cutUp(up, 2.6, int(29)).at.toVar(), chip = cutUp(up.add(fine.b.mul(0.3)), 0.37, int(37)).at.toVar();
    const jog = chaos(course, int(31)).sub(0.5).mul(0.34).add(rag.r.sub(0.5).mul(0.16)).add(chaos(chip, int(59)).sub(0.5).mul(0.05)).add(fine.r.sub(0.5).mul(0.025)).add(read(0.13, 0.59).g.sub(0.5).mul(0.007)).toVar(); // (it breaks in steps and corners: noise alone made a stain with a furry edge)
    // From near (a pixel under some 3 cm) a joint is no black line: most are narrow, they close for some metres, and lie half full of rubble, here more and there less. But it runs on: shut and black by turns it was a chain of ink blots
    const near = smoothstep(0.045, 0.02, foot).toVar(), shut = mix(float(1), smoothstep(0.36, 0.56, read(11, 0.23).g).mul(0.6).add(0.4), near).toVar();
    const deep = mix(float(1), smoothstep(0.36, 0.62, read(1.7, 0.47).b).mul(0.4).add(0.6).mul(smoothstep(0.3, 0.75, lit)), near).toVar();
    const bed = bound ? cutUp(up.add(rag.b.sub(0.5).mul(0.5)), 3.6, int(61)).at.toVar() : null;
    (bed ? [axes[0], axes[1], axes[0], axes[1]] : [axes[0], axes[1]]).forEach((v, k) => {
      const e = k & 1, own = k > 1, across = vec3(...(v as [number, number, number])), square = abs(dot(wall, across)).toVar(), lies = max(square.mul(square).oneMinus(), 0.09).sqrt().toVar();
      const seen = smoothstep(0.74, 0.56, square).mul(w).toVar(), q = cutUp(dot(p, across).add(wave(vec3(p.x, float(3 + e), p.z).div(61)).mul(2.5)).add(jog.mul(lies)).add(own ? chaos(bed!, int(63 + e)).mul(37) : 0), own ? (e ? 9 : 7) : e ? 17 : 13, own ? bed!.mul(int(5)).add(int(67 + e)) : int(41 + e));
      const its = chaos(q.which, int(43 + e)).toVar(), far = q.d.div(lies).toVar(), bay = chaos(q.at, int(47 + e)).sub(0.5).toVar();
      // a few stop short, and each is wide in one bed and nearly shut in the next
      const holds = smoothstep(0.30, 0.42, its.mul(0.55).add(broad.b.mul(0.6))).mul(seen).mul(!bed ? 1 : own ? great.oneMinus() : smoothstep(mix(float(0.80), float(0.44), great), mix(float(0.88), float(0.56), great), its)).toVar();
      const gape = its.mul(its).mul(0.1).add(0.02).mul(chaos(course.mul(int(3)).add(q.which), int(53)).mul(0.6).add(0.7)).mul(rag.g.add(0.55)).mul(holds).mul(shut).mul(mix(float(1), smoothstep(0.7, 0.85, its).mul(1.2).add(0.7), near)).toVar(), wide = max(foot.mul(0.7), gape).toVar();
      const line = exp(far.div(wide).pow(6).negate()).mul(gape.div(wide)).toVar(); // (its edge is an edge, and where it ends it closes and does not pale)
      // black in the middle; the one of its two sides that is turned to us shows for a hand's breadth, and from near one looks into it: one of its walls has light on it, the other ends at a sharp edge. As a black line it was drawn with ink
      // (and light falls some way into whatever is wide enough to look into: its walls are rock, a third as bright as the face. Dark in its color, shut off from the sky and black with damp all at once, it was ink again at a dozen paces)
      const out = far.div(wide).toVar(), turned = q.side.greaterThan(0);
      const side = mix(smoothstep(0.35, 0.95, out).mul(select(turned, float(0.45), float(0.14))), select(turned, smoothstep(0.02, 0.75, out).mul(0.8), smoothstep(0.75, 1, out).mul(0.4)), near).toVar();
      tint.mulAssign(line.mul(side.negate().add(mix(float(0.96), float(0.66), near))).mul(deep).oneMinus().mul(bay.mul(0.15).mul(seen).add(1)));
      open.mulAssign(line.mul(deep).mul(mix(float(0.97), side.oneMinus().mul(0.8), near)).oneMinus().mul(exp(far.div(gape.mul(1.6).add(0.03)).negate()).mul(holds).mul(0.3).oneMinus()));
      const lip = max(gape.mul(2.2), foot.mul(1.2)).toVar();
      lean.addAssign(across.mul(bay.mul(0.22).mul(seen).sub(q.side.mul(exp(far.div(lip).pow(2).negate())).mul(holds).mul(gape.mul(2.2).div(lip)))));
    });
    lean.subAssign(n.mul(dot(lean, n)));
  });
  return { tint, lean, open };
}
