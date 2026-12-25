// Rock as a body with an inside. A picture of a wall is right on that wall alone: laid on a hillside, a boulder or the edge of a cliff it is stretched, turned, or lies across beds that ought to run on. But rock is
// built the same all through: beds, thick and thin, hard and soft by turns, lie one on another, and two or three families of joints part them into blocks. So here a surface cuts through that, whichever way it
// happens to lie, and what shows is what would be there: a wall across the beds is a stack of courses, a gentle slope is a stair whose treads are the tops of beds, as broad as the slope is slack, and a level
// place is one bed's top with a net of joints in it. It all comes from numbers (`Nature`, photocopy/stones.py), so a kind of rock nobody has a picture of is a row in a table.
import { If, abs, dot, exp, float, int, max, min, mix, normalize, select, smoothstep, step, texture, vec2, vec3 } from './nodes';
import { chaos, cutUp, jag } from './cracks';
import { noiseTexture } from './noise';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface Nature {
  /** metres a bed is thick on the whole */ bed: number;
  /** how unlike the beds are, 0 to 1: a hard one stands out and a soft one lies back */ turns: number;
  /** how many times as far apart as the beds are thick the joints are */ apart: number;
  /** how wide the joints gape, 0 to 1 */ gapes: number;
  /** how round its edges have worn, 0 to 1 */ worn: number;
  /** which way the top of a bed looks */ pole: readonly [number, number, number];
  /** how far it has no beds at all but splits in shells along its own surface, as granite does */ sheets?: number;
}

/** Whether a kind is one that beds build. */
export const bedded = (B?: Nature): B is Nature => !!B && !((B.sheets ?? 0) > 0.5);

const PLUMB = 5; // a riser stands so many metres up for one across

export interface Body { n: N; tint: N; open: N; lit: N; /** 1 on the side of a step, 0 on its tread */ riser: N }

/** The rock at `p` on ground that looks toward `n`. `foot` is the metres of a pixel, `sun` is toward the sun, `on` how much of it is wanted. */
export function body(p: N, n: N, foot: N, B: Nature, sun: N, on: N = float(1)): Body {
  const out = vec3(n).toVar(), tint = vec3(1).toVar(), open = float(1).toVar(), lit = float(1).toVar(), risen = float(0).toVar();
  If(on.greaterThan(0.01), () => {
    const b = vec3(...normal(B.pole)), [e1, e2] = across(B.pole).map((v) => vec3(...v));
    const x = dot(p, e1).toVar(), y = dot(p, e2).toVar(), plan = vec2(x, y).toVar();
    const broad = texture(noiseTexture(), plan.div(47)).toVar(), fine = texture(noiseTexture(), plan.div(1.07).add(0.71)).toVar();
    // (what a bed's edge has crumbled by: no finer than a hand, or the edge would run back over itself in curls)
    const soft_ = (texture(noiseTexture(), plan.div(1.07).add(0.71)) as N).level(2.5).r.sub(0.5).mul(0.045).add((texture(noiseTexture(), plan.div(6.1).add(0.37)) as N).level(2).r.sub(0.5).mul(0.22)).toVar();
    // no bed lies quite flat
    const s = dot(p, b).add(broad.r.sub(0.5).mul(B.bed * 1.6)).toVar(), size = float(1).toVar(), calm = float(1).toVar(); // (`size`: how many metres of the pile a metre is; `calm`: how little a crumb broken off moves the beds inside a riser, where all of them lie within a hand's breadth)
    const facing = vec3(n).toVar();
    ([[3.7, 0.9], [1, 1], [0.27, 0.85]] as const).forEach(([by, much], k) => {
      const T = B.bed * by, J = T * B.apart, c = dot(facing, b).toVar(), u = facing.sub(b.mul(c)).toVar(), sin = max(dot(u, u).sqrt(), 1e-3).toVar(), tan = sin.div(max(abs(c), 0.05)).toVar();
      u.divAssign(sin);
      const w = smoothstep(2.2, 6, float(T).div(max(foot, 1e-4))).mul(much).mul(on).toVar();
      If(w.greaterThan(0.01), () => {
        // each block between two joints has broken off a little further in or out than the next, so that the edge of a bed is all corners
        const stray = (by_: N, salt: number) => jag(by_, J * 0.8, int(salt + k)).mul(J * 0.22).add(fine.b.sub(0.5).mul(Math.min(J, 1) * 0.08)), i = cutUp(x.add(stray(y, 151)), J, int(11 + k)), j = cutUp(y.add(stray(x, 171)), J * 1.35, i.at.mul(int(7)).add(int(23 + k)));
        const block = chaos(i.at.mul(int(31)).add(j.at), int(41 + k)).toVar(), crumb = soft_.mul(Math.min(1, T * 4)).toVar();
        const rides = min(tan, 1.1).mul(smoothstep(0.02, 0.12, tan)).mul(smoothstep(4.5, 1.3, tan).mul(0.94).add(0.06)).mul(calm).toVar(), at = s.add(block.sub(0.5).mul(J * 0.8).add(crumb).mul(rides)).toVar(), bed = cutUp(at, T, int(61 + k));
        // metres above the foot of its bed, and how thick that is
        const lo = float(bed.at).add(chaos(bed.at, int(61 + k)).mul(0.76).sub(0.38)), hi = float(bed.at.add(int(1))).add(chaos(bed.at.add(int(1)), int(61 + k)).mul(0.76).sub(0.38)), thick = hi.sub(lo).mul(T).toVar(), f = at.div(T).sub(lo).mul(T).div(thick).clamp(0, 1).toVar();
        const hard = chaos(bed.at, int(83 + k)).toVar(), soft = hard.lessThan(0.45).select(float(B.turns), float(0)).toVar();
        // (on a wall a block further out than the next shows the same beds at the same height, so nothing jogs there)
        // How much of the slope is the riser: all of the climb is done there. A soft bed has worn back to a slope of its own
        const plumb = mix(float(PLUMB), float(1.6), soft), r = tan.div(plumb).mul(1.05).add(0.02).clamp(0.02, 1).toVar();
        // where ground is cut right across its beds, as on a shore of upended slate, one rib in a few stands proud, most are planed nearly level with their neighbours, and in some places all of them are.
        // And a hillside is no stair from top to bottom: rubble and sand lie over most of its steps, and the hard ones come out of that, here many and there none. (All of them drawn alike were corduroy)
        const tall_ = chaos(bed.at, int(89 + k)).toVar(), ribs = tall_.mul(tall_).mul(1.1).add(0.08).mul(smoothstep(0.36, 0.6, broad.b).mul(0.8).add(0.2)), out_ = smoothstep(0, 0.28, tall_.mul(0.5).add(broad.b.sub(0.5).mul(1.7)).add(block.sub(0.5).mul(0.3)).add(0.05)).mul(0.92).add(0.08);
        const stout = mix(float(1), mix(out_, ribs, smoothstep(0.5, 1.4, tan)), smoothstep(0.35, 0.6, abs(n.y))).toVar(), seen = w.mul(stout).toVar();
        const px = foot.mul(sin).mul(size).div(thick).max(0.004).toVar(), blur = max(px, r.mul(B.worn * 0.35)).toVar();
        const riser = smoothstep(r.add(blur.mul(0.5)), r.sub(blur.mul(0.5)), f).mul(smoothstep(0, px, f)).toVar();
        const side = normalize(u.mul(plumb).add(b.mul(select(c.lessThan(0), float(-1), float(1))))).toVar(), lean = chaos(i.at.add(j.at.mul(int(5))), int(97 + k)).sub(0.5).mul(0.12), top = normalize(b.add(u.mul(0.07)).add(e1.mul(lean)).add(e2.mul(block.sub(0.5).mul(0.12)))).toVar();
        const stands = normalize(mix(top, side, riser)).toVar(), flat = smoothstep(0.985, 0.9, abs(c)); // (what is a bed's own top already has only its tilt)
        facing.assign(normalize(mix(facing, stands, seen.mul(mix(float(0.55), float(0.9), flat)).mul(smoothstep(4.5, 2.5, tan).mul(0.75).add(0.25)))));
        // the foot of a step lies in its corner, dark; and when the sun stands behind the step it throws its shade out over the tread below
        const run = f.oneMinus().mul(thick).div(max(sin, 0.05)).toVar(), tall = thick.mul(smoothstep(0.02, 0.3, tan)).toVar(), corner = exp(run.div(tall.mul(0.3).add(0.004)).negate()).mul(riser.oneMinus()).toVar();
        open.mulAssign(max(corner, exp(f.mul(thick).div(tall.mul(0.12).add(0.004)).negate()).mul(riser)).mul(0.62).mul(seen).mul(smoothstep(0.03, 0.2, tan)).oneMinus());
        const behind = dot(u, sun).negate().toVar(), over = max(dot(b, sun), 0.12), reach = tall.min(1.1).mul(behind).div(over).min(2.5).toVar(); // (a step taller than a man would be in the ground itself, and its shade with it: thrown from none, that was a patch of camouflage)
        lit.mulAssign(smoothstep(reach.add(foot), reach.sub(foot).min(reach.mul(0.8)), run).mul(step(0.02, behind)).mul(riser.oneMinus()).mul(seen).oneMinus());
        // on a wall the beds are told by the gaps between them, and by the soft ones that lie back in the shade
        const wall = smoothstep(1.5, 3.5, tan).toVar(), gap = f.mul(thick).toVar(), gape = chaos(bed.at, int(101 + k)).mul(T * 0.05).add(0.003).toVar(), wide = max(foot.mul(0.8), gape).toVar();
        const line = exp(gap.div(wide).pow(2).negate()).mul(gape.div(wide)).mul(wall).mul(w).toVar();
        open.mulAssign(line.mul(0.8).oneMinus().mul(soft.mul(wall).mul(0.3).mul(w).oneMinus()));
        tint.mulAssign(line.mul(0.45).oneMinus());
        // each bed has its own shade, and so, less, has each block (but the tops of two beds have weathered alike: on level rock their outlines were the patches of a camouflage net)
        tint.mulAssign(hard.sub(0.5).mul(B.turns * 0.45 + 0.08).mul(smoothstep(1.2, 3.5, tan).mul(0.5).oneMinus()).mul(smoothstep(0.1, 0.7, tan).mul(0.7).add(0.3)).add(block.sub(0.5).mul(0.14)).mul(k === 2 ? 0.4 : 1).mul(stout.mul(0.6).add(0.4)).mul(w).add(1));
        // the joints, open on a bed's top where water has stood in them, and no more than a crack in its side
        for (const [q, e, J_, along, many] of [[i, e1, J, y, k === 1 ? 0.62 : 0.4], [j, e2, J * 1.35, x, k === 1 ? 0.5 : 0.3]] as const) {
          // (none runs for ever: it is open for some blocks' length, and healed or never broken for as many. The great ones go through bed after bed, the others end at them)
          const part = float(along).div(J * 4.3).add(chaos(q.which, int(113 + k)).mul(7)).toVar(), run_ = int(part.floor()).toVar(), t = part.fract().toVar();
          const its = chaos(q.which.mul(int(13)).add(run_.mul(int(29))).add(k ? bed.at.mul(int(3)) : int(0)), int(107 + k)).toVar(), holds = smoothstep(1 - many, 1.12 - many, its).mul(smoothstep(0, 0.1, t)).mul(smoothstep(1, 0.9, t)).toVar();
          const had = its.sub(1 - many).div(many).clamp(0, 1).toVar(), wide0 = had.mul(had).mul(had).mul(B.gapes).mul(Math.min(J_ * 0.09, 0.22)).add(0.004).mul(fine.g.add(0.5)).toVar(), wide1 = max(foot.mul(0.75), wide0).toVar();
          const cut = exp(q.d.div(wide1).pow(4).negate()).mul(wide0.div(wide1)).mul(holds).mul(smoothstep(0.85, 0.6, abs(dot(facing, e)))).mul(w).toVar(), lip = max(wide0.mul(2.2).add(B.worn * T * 0.06), foot).toVar();
          open.mulAssign(cut.mul(0.85).oneMinus());
          tint.mulAssign(cut.mul(0.5).oneMinus());
          facing.assign(normalize(facing.sub(e.mul(q.side).mul(exp(q.d.div(lip).pow(2).negate())).mul(wide0.mul(2.2).add(B.worn * T * 0.06).div(lip)).mul(0.4).mul(holds).mul(w))));
        }
        // the finer beds inside this one are all seen in its riser, pressed together there as much as the slope is slacker than it
        s.assign(mix(s, at.sub(f.mul(thick)).add(f.div(r).min(1).mul(thick)), w));
        size.divAssign(mix(float(1), r, w.mul(riser)));
        calm.mulAssign(mix(float(1), r.mul(0.6), w.mul(riser)));
        risen.assign(max(risen, riser.mul(w)));
      });
    });
    // Years of rain, dust and lichen lie over all of that: hollows a stride to a hand wide where it stays dark, and rubbed swells between them. Without it whatever lies between the width of a bed and the crystals of the stone was plaster
    const over_ = plan.add(vec2(0.62, -0.78).mul(dot(p, b))).toVar(), old = float(0).toVar(), dented = vec2(0).toVar();
    for (const [m, shade, tilt] of [[9.7, 0.55, 0.14], [2.3, 0.5, 0.34], [0.61, 0.42, 0.45]]) {
      const q = texture(noiseTexture(), vec2(over_.x.mul(0.8).sub(over_.y.mul(0.6)), over_.x.mul(0.6).add(over_.y.mul(0.8))).div(m)).toVar();
      old.addAssign(q.r.sub(0.5).mul(shade)); dented.addAssign(q.rb.sub(0.5).mul(tilt)); over_.assign(over_.yx.mul(vec2(1, -1)).add(m));
    }
    const skin = on.mul(B.worn * 0.4 + 0.6).toVar(), dirt = old.add(0.02).negate().max(0).toVar();
    tint.mulAssign(vec3(1).add(vec3(old).mul(skin)).mul(vec3(1).sub(vec3(0.25, 0.32, 0.45).mul(dirt.mul(skin)))));
    facing.assign(normalize(facing.add(e1.mul(dented.x).add(e2.mul(dented.y)).mul(skin))));
    out.assign(facing);
    // (three sizes of step each darken their own corners, and a crack in a corner in a step was a hole: light finds its way into all of them. And before a small step that looks away from the sun lies bright ground: at less than this the ledges of Castlepoint were combs of black)
    open.assign(open.mul(0.38).add(0.62)); tint.assign(max(tint, vec3(0.6)));
  });
  return { n: out, tint, open, lit, riser: risen };
}

const normal = (v: readonly number[]): [number, number, number] => { const l = Math.hypot(...(v as [number, number, number])); return [v[0] / l, v[1] / l, v[2] / l]; };

/** Two ways along the beds, square to one another: those their joints look. */
function across(pole: readonly number[]): [number, number, number][] {
  const b = normal(pole), a = Math.abs(b[1]) > 0.5 ? [0.83, 0, 0.56] : [0, 1, 0], d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2], e = normal([a[0] - b[0] * d, a[1] - b[1] * d, a[2] - b[2] * d]);
  return [e, [b[1] * e[2] - b[2] * e[1], b[2] * e[0] - b[0] * e[2], b[0] * e[1] - b[1] * e[0]]];
}
