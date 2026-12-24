// Where blocks of rock part. hew.ts sets a wall out in blocks and moves each a little before or behind the next, but its mesh has a corner every hand or two at best,
// and a joint that is no more than a soft step looks like cloth over a chair. Here the same blocks are asked for each pixel: how far it is to the next one, and
// there lies a crack as wide as a finger or a hand, black inside, with a worn lip on both sides. Which block is which comes from whole numbers alone, so it is the same
// here, in hew.ts and in photocopy/blocks.py.
import { If, abs, dot, exp, float, floor, int, max, min, mix, select, sign, smoothstep, texture, uint, vec2, vec3 } from './nodes';
import { layOut } from './hew';
import { noiseTexture } from './noise';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** A number from 0 to 1 for two whole ones: `chaos` in hew.ts. */
function chaos(i: N, j: N): N {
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
function cutUp(x: N, size: number, salt: N): { at: N; d: N; which: N; side: N } {
  const u = x.div(size).toVar(), i = int(floor(u)).toVar(), end = (i: N) => float(i).add(chaos(i, salt).mul(0.76).sub(0.38)).toVar(), a = end(i), b = end(i.add(int(1)));
  const lo = u.sub(a).toVar(), hi = b.sub(u).toVar(), left = abs(lo).lessThan(abs(hi)).toVar();
  return { at: i.sub(select(lo.lessThan(0), int(1), int(0))).add(select(hi.lessThanEqual(0), int(1), int(0))).toVar(), d: min(abs(lo), abs(hi)).mul(size).toVar(), which: select(left, i, i.add(int(1))).toVar(), side: select(left, sign(lo), sign(hi).negate()).toVar() };
}

/** The cracks at `p` on rock that looks toward `n`: what to multiply its colour by, how much its face turns, and how open it lies. `foot` is the metres of a pixel, `dx` and
 *  `dy` the steps to the next ones, `on` how much of it is wanted, `lie` which way its beds look where they stand on end. */
export function cracks(p: N, n: N, foot: N, dx: N, dy: N, on: N, lie?: readonly number[]): { tint: N; lean: N; open: N } {
  const tint = float(1).toVar(), lean = vec3(0).toVar(), open = float(1).toVar(), w = on.mul(smoothstep(0.4, 0.12, foot)).toVar();
  const { axes, size } = layOut(lie);
  If(w.greaterThan(0.01), () => {
    const across = axes.map((v) => vec3(...(v as [number, number, number]))), square = across.map((v) => abs(dot(n, v)).toVar());
    // the noise lies flat on whichever side of a block the wall is there: on any other plane it is drawn out into hair
    const flat = (q: N) => { const [a, u, b] = across.map((v) => dot(q, v)); return select(square[2].greaterThan(max(square[0], square[1])), vec2(a, u), select(square[0].greaterThan(square[1]), vec2(u, b), vec2(a, b))); };
    const at = flat(p).toVar(), ax = flat(dx).toVar(), ay = flat(dy).toVar(), read = (m: number, over: number) => texture(noiseTexture(), at.div(m).add(over)).grad(ax.div(m), ay.div(m));
    const coarse = read(3.7, 0).toVar(), fine = read(0.53, 0.37).toVar(), broad = read(23, 0.71).toVar(), sway = wave(p.div(23)).mul(0.35).toVar();
    // no crack is a ruled line. Where the wall lies nearly in the plane of a crack, the same stray would move it many times as far
    const lies = square.map((q) => max(q.mul(q).oneMinus(), 0.09).sqrt().toVar());
    const stray = texture(noiseTexture(), at.div(3.7)).level(3.2).rgb.sub(0.5).mul(0.34).add(fine.rgb.sub(0.5).mul(0.02)).toVar();
    const [A, U, B] = across.map((v, e) => dot(p, v).add(sway.mul(e === 2 ? 1 : 2)).add([stray.x, stray.y, stray.z][e].mul(lies[e])).toVar());
    const lay = (part: number, w: N) => {
      const small = part > 1, k = cutUp(B.mul(part), size[2], int(11)), i = cutUp(A.mul(part), size[0], k.at.mul(int(5)).add(int(1))), j = cutUp(U.mul(part), size[1], k.at.mul(int(5)).add(int(2)).add(i.at.mul(int(131))));
      // each block has weathered in its own way
      const own = chaos(i.at.mul(int(31)).add(j.at), k.at.add(int(small ? 91 : 17))).sub(0.5);
      tint.mulAssign(own.mul(small ? 0.10 : 0.17).mul(w).mul(small ? broad.g.mul(1.4).add(0.3) : 1).add(1));
      [i, j, k].forEach((q, e) => {
        const its = chaos(q.which.mul(int(7)).add(int(e * 1009 + part)), e === 2 ? int(3) : k.at).toVar(), far = q.d.div(lies[e].mul(part)).toVar();
        // some stand open, more of them in one stretch of the wall than in the next, and none all the way
        const holds = smoothstep(0, 0.12, its.sub(small ? 0.62 : 0.24).add(broad.r.sub(0.5).mul(0.9))).mul(smoothstep(0.26, 0.44, coarse.a.mul(0.35).add(broad.b.mul(0.65)).add(its.mul(0.12)))).mul(smoothstep(0.85, 0.65, square[e])).mul(w).toVar();
        const gape = its.mul(its).mul(small ? 0.035 : 0.09).add(small ? 0.008 : 0.018).mul(fine.g.mul(1.3).add(0.35)).toVar(), wide = max(foot.mul(0.7), gape).toVar();
        const line = exp(far.div(wide).pow(2).negate()).mul(gape.div(wide)).mul(holds).toVar();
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
    lean.subAssign(n.mul(dot(lean, n)));
  });
  return { tint, lean, open };
}
