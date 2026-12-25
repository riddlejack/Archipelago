// What houses are laid in, up close: the brick, stone, plaster, boards and tiles that the library lends a world (photocopy/facing.py). One read of
// colour and one of relief at any distance; within some metres the shade that one brick throws on the next, and at arm's length the grit.
import { Break, If, Loop, abs, dFdx, dFdy, dot, float, floor, fract, int, length, log2, max, min, mix, select, sin, smoothstep, step, texture, vec2, vec3 } from './nodes';
import type { Surfaces } from './materials';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** What a building's facts say of a wall or roof: `layer` (from 1, 0 none, its fraction how rough), metres a tile, depth, level, and its grit. */
export interface Skin { layer: N; metres: N; depth: N; level: N; grit: N; gritMetres: N }

export interface Face { tint: N; /** slope along the wall and up it */ slope: N; rough: N; /** how much of the sun its own relief lets through */ lit: N; open: N }

/** Where in a tile, from its top, a stone's courses lie on one another; the first at 0. Every course of a wall is slid along by a length of its own, so that no
 *  patch of masonry comes twice: the wall of a town showed the same thirty stones every two metres. (Not dressed stone, whose joints were set out by rule.) */
const BEDS: Record<string, number[]> = {
  'rubble-coursed': [0.065, 0.118, 0.199, 0.257, 0.332, 0.38, 0.452, 0.538, 0.602, 0.655, 0.732, 0.785, 0.856, 0.938],
  'stone-golden': [0.111, 0.203, 0.333, 0.435, 0.555, 0.643, 0.759, 0.896],
  'stone-sandstone': [0.14, 0.305, 0.429, 0.579, 0.715, 0.869],
};

/** Roofs, whose courses are all of one height: how many the picture holds, and how many tiles there are to a course (0: of any breadth). Each course is slid
 *  along by whole tiles, so that the bond stays and nobody finds the same green slate every two metres up a roof. */
const ROWS: Record<string, [number, number]> = { 'roof-plain-tile': [16, 10], 'roof-slate': [10, 8], 'roof-wood-shingle': [12, 0], 'roof-asphalt-shingle': [10, 0] };

/** Stones laid as they came, with no course to slide: such a wall is of patches some three metres wide, each from another part of the picture. Where two
 *  meet, the stone that stands farther out covers the other, so that the seam runs along the joints. */
const PATCHED = ['rubble', 'dry-stone', 'rubble-dry'];

/** `at`: metres along the wall and down it. `sun`: toward it, along the wall, up it and out of it. */
export function face(S: Surfaces, k: Skin, at: N, sun: N): Face {
  const tint = vec3(1).toVar(), slope = vec2(0).toVar(), rough = float(0.88).toVar(), lit = float(1).toVar(), open = float(1).toVar();
  const dx = dFdx(at).toVar(), dy = dFdy(at).toVar(), foot = max(min(length(dx), length(dy)), max(length(dx), length(dy)).mul(0.25)).toVar();
  const m = max(k.metres, 0.05).toVar(), uv = at.div(m).toVar(), layer = int(floor(k.layer).sub(1)).toVar();
  for (const [id, beds] of Object.entries(BEDS)) {
    const one = S.at(id), many = S.list.find((q) => q.id === id)?.sizes.length ?? 0;
    if (one < 0) continue;
    If(layer.greaterThanEqual(one).and(layer.lessThan(one + many)), () => {
      const v = fract(uv.y).toVar(), course = beds.reduce((sum: N, b) => sum.add(step(b, v)), floor(uv.y).mul(beds.length + 1)).toVar();
      uv.x.addAssign(fract(sin(course.mul(78.233)).mul(437.58)));
    });
  }
  for (const [id, [rows, tiles]] of Object.entries(ROWS)) {
    const one = S.at(id);
    if (one >= 0) If(layer.equal(one), () => {
      const by = fract(sin(floor(uv.y.mul(rows)).mul(78.233)).mul(437.58)).toVar();
      uv.x.addAssign(tiles ? floor(by.mul(tiles)).div(tiles) : by);
    });
  }
  const wild = PATCHED.map((id) => S.at(id)).filter((i) => i >= 0);
  if (wild.length) If(wild.map((i) => layer.equal(i)).reduce((a: N, b: N) => a.or(b)), () => {
    const wide = vec2(3.7, 2.9), any1 = (c: N): N => fract(sin(vec2(dot(c, vec2(12.99, 78.23)), dot(c, vec2(39.35, 11.14)))).mul(4375.85)), aside = (row: N): N => fract(row.mul(0.618)).mul(7);
    const g = vec2(at.x.add(sin(at.y.mul(2.1)).mul(0.24)).add(sin(at.y.mul(5.3)).mul(0.09)), at.y.add(sin(at.x.mul(1.7)).mul(0.21)).add(sin(at.x.mul(4.7)).mul(0.08))).div(wide).toVar();
    const row = floor(g.y).toVar(), x = g.x.add(aside(row)).toVar(), col = floor(x).toVar(), l = x.sub(col).toVar(), v = g.y.sub(row).toVar();
    const ex = min(l, l.oneMinus()).mul(wide.x).toVar(), ey = min(v, v.oneMinus()).mul(wide.y).toVar(), next = row.add(select(v.lessThan(0.5), float(-1), float(1))).toVar();
    const own = uv.add(any1(vec2(col, row))).toVar(), other = uv.add(any1(select(ex.lessThan(ey), vec2(col.add(select(l.lessThan(0.5), float(-1), float(1))), row), vec2(floor(g.x.add(aside(next))), next)))).toVar();
    const near = min(ex, ey).toVar(), out = (q: N): N => texture(S.relief, q).depth(layer).grad(dx.div(m), dy.div(m)).z;
    If(near.lessThan(0.3), () => { own.assign(select(out(other).sub(out(own)).greaterThan(near.mul(2.6)), other, own)); });
    uv.assign(own);
  });
  rough.assign(fract(k.layer).div(0.9));
  If(foot.lessThan(m.mul(0.6)), () => {
    const c = texture(S.colour, uv).depth(layer).grad(dx.div(m), dy.div(m)).rgb.toVar(), r = texture(S.relief, uv).depth(layer).grad(dx.div(m), dy.div(m)).toVar();
    tint.assign(c.mul(c).mul(4));
    slope.assign(r.xy.sub(0.502).mul(2 * S.steep));
    open.assign(smoothstep(0.02, 0.62, r.w).mul(0.7).add(0.3));
    If(foot.lessThan(m.div(300)).and(sun.z.greaterThan(0.02)), () => {
      const level = max(log2(foot.div(m.div(1024))), 0).toVar(), h = (q: N): N => texture(S.relief, q).depth(layer).level(level).z.mul(k.depth);
      const out = max(sun.z, 0.12).toVar(), h0 = r.z.mul(k.depth).toVar(), far = min(k.depth.mul(0.7).div(out), m.mul(0.12)).toVar(), way = vec2(sun.x, sun.y.negate()).div(m).toVar(), one = float(1).toVar();
      Loop(6, ({ i }: { i: N }) => {
        const t = float(i).add(1).div(6).pow(2).mul(far).toVar(), over = h(uv.add(way.mul(t))).sub(h0).sub(t.mul(out)).toVar();
        one.assign(min(one, smoothstep(float(0), t.mul(0.10).add(k.depth.mul(0.02)), over).oneMinus()));
        If(one.lessThan(0.02), () => { Break(); });
      });
      lit.assign(mix(float(1), one, smoothstep(m.div(300), m.div(520), foot)));
    });
    const gm = abs(k.gritMetres).max(0.05).toVar();
    If(k.grit.greaterThan(0.5).and(foot.lessThan(gm.div(170))), () => {
      const turned = k.gritMetres.lessThan(0).toVar(), g = int(floor(k.grit).sub(1)).toVar(), turn = (v: N): N => select(turned, v.yx, v);
      const q = turn(at).div(gm).add(r.z.mul(0.37)).toVar(), gx = turn(dx).div(gm), gy = turn(dy).div(gm), w = smoothstep(gm.div(170), gm.div(420), foot).toVar();
      const gc = texture(S.colour, q).depth(g).grad(gx, gy).rgb.toVar(), gr = texture(S.relief, q).depth(g).grad(gx, gy).xy.sub(0.502).mul(2 * S.steep).toVar();
      tint.mulAssign(mix(vec3(1), gc.mul(gc).mul(4), w.mul(0.85)));
      slope.addAssign(select(turned, vec2(gr.y.negate(), gr.x.negate()), gr).mul(w));
    });
  });
  return { tint, slope, rough, lit, open };
}

/** Which way "along" and "down" run in the world at a point `p` of a face that looks to `n`, whose place on it is `at` (metres). */
export function ways(p: N, n: N, at: N): { along: N; down: N } {
  const px = dFdx(p).toVar(), py = dFdy(p).toVar(), ax = dFdx(at).toVar(), ay = dFdy(at).toVar();
  const a = py.cross(n).toVar(), b = n.cross(px).toVar(), det = dot(px, a).toVar(), by = select(abs(det).lessThan(1e-14), float(0), float(1).div(select(abs(det).lessThan(1e-14), float(1), det)));
  return { along: a.mul(ax.x).add(b.mul(ay.x)).mul(by).toVar(), down: a.mul(ax.y).add(b.mul(ay.y)).mul(by).toVar() };
}
