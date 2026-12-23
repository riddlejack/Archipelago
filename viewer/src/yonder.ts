// Woods and towns too far off for trees and houses of their own. The ring they lie in is drawn at the height of crowns and roofs, so that
// woods hide what lies behind them, and behind every pixel of it the line of sight is followed on down between them, over a few squares of ground: to the next crown, a ball, or the next
// house, a box on a plot of its street. So they have edges, sunny and shaded sides and dark between them for the price of a few sums, however many there are.
import { If, abs, dot, floor, float, fract, max, min, mix, normalize, select, sin, smoothstep, sqrt, step, texture, vec2, vec3, vec4 } from './nodes';
import type { Ring } from './load';
import { noiseTexture } from './noise';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** metres over the ground at which the ring is drawn */
const CROWNS = 11, ROOFS = 8;
const FOREST = 2, PAVING = 4; // ground.ts
const TREE = 8.4, PLOT = [11, 25] as const; // a tree's square; a house's plot along its street, and from one street to the next
const hash = (c: N) => fract(sin(vec4(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)), dot(c, vec2(419.2, 371.9)), dot(c, vec2(57.3, 213.1)))).mul(43758.5));

/** The ground `h` of a ring as it is drawn: where woods and houses stand it is their crowns and roofs, rising from where the nearer ring `inner` ends. */
export function roofed(h: Float32Array, classes: Uint8Array, ring: Ring, inner: { cx: number; cz: number; half: number } | undefined): Float32Array {
  const n = ring.height.n, m = ring.classes.n, k = m / n, out = h.slice();
  const over = (i: number, j: number): number => {
    const c = classes[Math.min(m - 1, Math.max(0, Math.floor((j + 0.5) * k))) * m + Math.min(m - 1, Math.max(0, Math.floor((i + 0.5) * k)))];
    return c === FOREST ? CROWNS : c === PAVING ? ROOFS : 0;
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const up = over(i, j);
    if (!up) continue;
    const x = (i + 0.5) * ring.cell - ring.half + ring.cx, z = (j + 0.5) * ring.cell - ring.half + ring.cz;
    const from = inner ? Math.max(Math.abs(x - inner.cx), Math.abs(z - inner.cz)) - inner.half : 200;
    out[j * n + i] += up * Math.min(1, Math.max(0, from / 200));
  }
  return out;
}

/** What is seen at `p` of the ring's surface, whose normal is `n`, from `eye`: `wood` and `town` say how much of either stands there, `base` is the colour
 *  seen from above, `foot` how wide a pixel is there. Gives a colour, a normal and how much of the two is meant. */
export function yonder(p: N, n: N, eye: N, sun: N, foot: N, wood: N, town: N, base: N): { col: N; n: N; on: N; open: N } {
  const col = vec3(base).toVar(), out = vec3(n).toVar(), on = float(0).toVar(), open = float(1).toVar();
  If(max(wood, town).greaterThan(0.5), () => {
    const s = normalize(p.sub(eye)).toVar(), lean = n.xz.div(max(n.y, 0.35)).negate().toVar(); // how much the ground rises to x and to z
    const flat = max(s.xz.length(), 1e-3).toVar(), way = s.xz.div(flat).toVar();
    const fall = s.y.sub(dot(s.xz, lean)).min(-0.02).toVar(); // how fast the line of sight goes down between them, for each metre of it
    const found = float(0).toVar();
    on.assign(smoothstep(16, 7, foot));
    If(town.greaterThan(0.5), () => {
      // streets keep their direction for half a mile
      const q0 = floor(p.xz.div(730).add(texture(noiseTexture(), p.xz.div(2900)).rg.mul(0.6))), turn = hash(q0).x.mul(1.57).toVar(), c = turn.cos().toVar(), k = turn.sin().toVar();
      const spin = (v: N) => vec2(v.x.mul(c).add(v.y.mul(k)), v.y.mul(c).sub(v.x.mul(k)));
      const o = spin(p.xz).toVar(), d = spin(s.xz).toVar(), plot = vec2(...PLOT);
      const inv = vec2(1).div(select(abs(d).lessThan(1e-4), vec2(1e-4), d)).toVar();
      const at = floor(o.div(plot)).toVar(), t = float(0).toVar();
      col.assign(base.mul(0.62));
      open.assign(0.55);
      for (let i = 0; i < 4; i++) {
        If(found.lessThan(0.5), () => {
          const h = hash(at).toVar(), mid = at.add(0.5).mul(plot).toVar(), half = vec2(h.x.mul(0.9).add(4.4), h.y.mul(2).add(6)).toVar();
          const tall = h.z.mul(0.5).add(0.5).mul(ROOFS).toVar(), there = step(0.1, h.w);
          const a = mid.sub(half).sub(o).mul(inv).toVar(), b = mid.add(half).sub(o).mul(inv).toVar(), lo = min(a, b).toVar(), hi = max(a, b).toVar();
          const roof = float(ROOFS).sub(tall).div(fall.negate()).toVar(); // when it comes down to the height of this one's roof
          const enter = max(max(lo.x, lo.y), 0).toVar(), leave = min(hi.x, hi.y).toVar();
          const deep = max(enter, roof).toVar(); // over the roof, or into a wall
          If(leave.greaterThan(deep).and(there.greaterThan(0.5)).and(deep.mul(fall).greaterThan(-ROOFS)), () => {
            found.assign(1);
            const wall = step(roof, enter).toVar(), x = step(lo.y, lo.x).toVar();
            const f = mix(vec2(0, d.y.sign().negate()), vec2(d.x.sign().negate(), 0), x).toVar(); // which way that wall looks
            const face = vec3(f.x.mul(c).sub(f.y.mul(k)), 0, f.x.mul(k).add(f.y.mul(c)));
            out.assign(normalize(mix(vec3(0, 1, 0), face, wall)));
            // plaster and boards, pale more often than not; windows are too small to see and darken it all
            const paint = mix(vec3(0.50, 0.47, 0.42), mix(vec3(0.44, 0.36, 0.27), vec3(0.36, 0.38, 0.40), step(0.5, h.y)), smoothstep(0.55, 0.8, h.x)).mul(h.w.mul(0.5).add(0.62));
            const under = deep.mul(fall).add(float(ROOFS)).div(3).toVar(), pane = smoothstep(0.25, 0.4, fract(under)).mul(smoothstep(0.85, 0.7, fract(under))).mul(0.3).mul(smoothstep(3, 1, foot));
            col.assign(mix(mix(base, vec3(dot(base, vec3(0.3, 0.6, 0.1))), 0.4).mul(h.y.mul(0.9).add(0.6)), paint.mul(pane.oneMinus()), wall));
            open.assign(mix(float(1), under.mul(0.2).add(0.6).min(1), wall));
          });
          t.assign(leave.add(0.01));
          // the next plot along the line of sight
          const e0 = at.add(step(0, d)).mul(plot).sub(o).mul(inv).toVar();
          at.addAssign(select(e0.x.lessThan(e0.y), vec2(d.x.sign(), 0), vec2(0, d.y.sign())));
        });
      }
      // gardens and street trees between the houses
      const g = texture(noiseTexture(), p.xz.div(41)).g;
      col.assign(mix(col, vec3(0.05, 0.075, 0.03), found.oneMinus().mul(smoothstep(0.45, 0.6, g)).mul(0.8)));
    }).Else(() => {
      const at = floor(p.xz.div(TREE)).toVar(), lift = texture(noiseTexture(), p.xz.div(170)).r.sub(0.5).mul(7).min(1.5).toVar(); // stands of older trees over younger ones
      // boughs, so that no crown is a ball: they push its edge about and turn its face
      const bough = texture(noiseTexture(), vec2(p.x.add(p.z.mul(0.6)), p.z.sub(p.x.mul(0.6)).add(p.y.mul(2))).div(13)).rgb.sub(0.5).toVar();
      col.assign(base.mul(0.4));
      open.assign(0.5);
      for (let i = 0; i < 3; i++) {
        If(found.lessThan(0.5), () => {
          const h = hash(at).toVar(), r = h.x.mul(h.x).mul(2.6).add(3.3).toVar(), xz = at.add(0.5).add(h.yz.sub(0.5).mul(0.7)).mul(TREE).sub(p.xz).toVar();
          const m = vec3(xz.x, dot(xz, lean).sub(r.mul(h.w.mul(1.3).add(0.1))).add(lift), xz.y).toVar(); // its middle: some stand over the others
          const along = dot(m, s).toVar(), off = m.sub(s.mul(along)).toVar(), miss = dot(off, off).mul(bough.x.mul(1.5).add(1)).toVar();
          If(miss.lessThan(r.mul(r)).and(along.greaterThan(r.negate())), () => {
            found.assign(1);
            const hit = s.mul(along.sub(sqrt(r.mul(r).sub(miss)))).sub(m).div(r).toVar();
            out.assign(normalize(hit.add(vec3(0, 0.25, 0)).add(bough.mul(1.5))));
            col.assign(base.mul(mix(vec3(0.95, 1, 0.9), vec3(1.4, 1.3, 1.15), h.y.mul(h.y))).mul(h.z.mul(0.5).add(0.85)).mul(bough.y.mul(1.1).add(1)));
            open.assign(hit.y.mul(0.35).add(0.7).clamp(0.4, 1));
          });
          at.addAssign(floor(p.xz.add(way.mul(TREE * (i + 1))).div(TREE)).sub(floor(p.xz.add(way.mul(TREE * i)).div(TREE))));
        });
      }
    });
    col.assign(mix(base, col, on));
    out.assign(normalize(mix(n, out, on)));
    open.assign(mix(float(1), open, on));
  });
  return { col, n: out, on, open };
}
