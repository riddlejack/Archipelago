// What grows on rock: moss where it rains most days, on ledges and in seams first, thinning out over the open face. photocopy/stones.py says how much;
// the moss itself is a surface of the library like any stone (library/make/growth.py).
import { If, abs, cross, dot, float, floor, fract, length, log2, max, min, mix, mod, normalize, select, sin, smoothstep, texture, vec2, vec3 } from './nodes';
import type { Grain, Spot } from './grain';
import { noiseTexture } from './noise';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface CoatDoc {
  /** what it is, among the world's `materials` */
  kind: string;
  /** 0 bare to 1, half of a wall under it */
  much: number;
  /** two colours it runs between, linear: where it is wet and where it dries */
  colours: [[number, number, number], [number, number, number]];
  /** 1 for rock without beds: its walls have no ledge every few metres to hold green, and where they are sheer they are bare, in long streaks between it */
  sheer?: number;
  /** a mat of dry grass and low scrub, and the wall's own colour says where it lies (photocopy/cliffs.py: matted) */
  painted?: boolean;
}

export interface Coat { on: N; colour: N; grad: N; open: N; /** how far bare rock lies in the shade of a lip that hangs over it */ under: N }

/** The coat at `p` on a face that looks towards `n` once all its relief is in it, `face` being the wall as a whole, where the stone lies as `open` as this,
 *  and `moved` where its relief has put it (grain.ts).
 *  `hill`: how far the turf of the land beside it has come over the wall there, and its colour (`_from_the_hill` in photocopy/cliffs.py).
 *  `foot` is the metres a pixel covers, `dx` and `dy` the steps to the next pixels, and `near` how much of its true relief the wall has there. */
export function coat(d: CoatDoc, G: Grain, p: N, n: N, face: N, moved: Pick<Spot, 'p2' | 'n2' | 's2' | 'd2'>, open: N, dx: N, dy: N, foot: N, near: N | null = null, lies_: N | null = null, hill: { on: N; colour: N } | null = null): Coat {
  // where it grows is read along the wall and up it, or from above: one of the three, never a place between them. Hundreds of metres lie between their numbers,
  // and what turned a little ran through all of them, in rings
  const flat = smoothstep(0.55, 0.8, abs(face.y)), side = max(abs(face.x), abs(face.z)), along = smoothstep(0.35, 0.65, abs(face.z).div(max(side.add(0.001).mul(1.4), 0.1)));
  // (one or the other along a ragged line: by a throw for each pixel the two lay over each other as a fog where a slope is neither)
  const spread = G.frayed(p, face, p.xz.add(vec2(p.y.mul(0.7), p.y.mul(-0.4)))).toVar();
  const rag = (over: number) => { const m = 1.7, q = spread.div(m); return texture(noiseTexture(), q.add(over)).level(max(log2(foot.mul(256 / m)), 0)).r; };
  const top = rag(0.19).lessThan(flat).toVar(), over = rag(0.73).lessThan(along).toVar();
  const laid = (q: N): N => select(top, q.xz, select(over, q.xy, q.zy)).toVar(), uv = laid(p), gx = laid(dx), gy = laid(dy);
  const read = (uv: N, m: number, s = 0): N => texture(noiseTexture(), uv.div(m).add(s)).grad(gx.div(m), gy.div(m)), at = (m: number, s = 0): N => read(uv, m, s);
  const field = at(83), mid = at(17, 0.31), low = at(3.1, 0.67), fine = at(0.43, 0.13);
  // (its edge is frayed as finely as a pixel can show: tufts, not scraps cut out with scissors)
  const fray = at(0.087, 0.41).r.sub(0.5).mul(0.22).toVar(), ragged = 0.22 + 0.33 * Math.min(1, Math.max(0, (d.much - 0.3) / 0.4)) * (1 - (d.sheer ?? 0)), small = (l: N, f: N) => l.sub(0.5).mul(ragged).add(f.sub(0.5).mul(0.16)).add(fray);
  // (close by, the net of the true relief lies over a step in long strips that each lean a little their own way: moss that asked every strip hung there
  // like the teeth of a comb. There the wall as a whole decides, and noise in place of its small steps)
  // (only on those steps: elsewhere the stone's own bumps and cracks say where its edge runs, which without them was a blot punched full of holes)
  const step = near ? smoothstep(0.92, 0.75, abs(dot(normalize(cross(dx, dy)), face)).min(dot(normalize(moved.s2), face))).mul(near).toVar() : null, stands = (step ? mix(n.y, face.y, step) : n.y).toVar();
  // (where most of a wall is green it comes in curtains ten and twenty metres wide beside faces as large that are bare, for it goes by where water runs: asked of every bump, moss and rock lay
  // mixed all over in scraps, and the wall was crumpled cloth)
  const wide = Math.min(1, Math.max(0, (d.much - 0.3) / 0.4)), by = (few: number, many: number) => few + (many - few) * wide;
  const sits = stands.sub(face.y).mul(by(0.75, 0.2)).add(face.y.mul(0.8)).toVar(), seam = (step ? mix(smoothstep(0.75, 0.25, open), float(0.5), step) : smoothstep(0.75, 0.25, open)).mul(0.14); // (and no more by how each lies open)
  // (from half a mile off patches of that one size are a rash of spots: there it is whole flanks and gullies that are green)
  const off = smoothstep(0.12, 0.6, foot).toVar();
  // (where little grows it keeps to the ledges, and leaves a steep face bare; and where much does the steepest are half bare, or a cliff is a green blanket without its steps)
  const s0 = float(Math.min(d.much * 0.4 + 0.28, d.much * 1.3 - 0.27) - 0.12 * d.much).add(sits.mul(0.85 + 0.5 * d.much)).add(seam).add(field.r.sub(0.5).mul(by(0.6, 3.2))).add(by(0, 0.35)).add(mid.g.sub(0.5).mul(by(0.7, 0.25)).mul(off.mul(-0.75).add(1))).add(at(290, 0.47).b.sub(0.5).mul(0.55).mul(off)).toVar();
  // (granite is another wall: it stands sheer from top to bottom, and rain keeps it bare in streaks as long as the wall is high. Green holds on where it leans back, on the few ledges and
  // down the gullies. In round patches with bare ones between them, all of one size, a peak wore stickers)
  const sheer = wide * (d.sheer ?? 0), run = (m: number, s: number): N => { const k = vec2(1, 0.16), q = uv.add(vec2(at(83, 0.21).r.sub(0.5).mul(16), 0)).mul(k).div(m).add(s); return texture(noiseTexture(), q).grad(gx.mul(k).div(m), gy.mul(k).div(m)); };
  const s = (lies_ ? lies_.sub(0.5).mul(0.95).add(0.5).add(stands.sub(face.y).mul(0.35)).add(mid.g.sub(0.5).mul(0.6)).add(low.b.sub(0.5).mul(0.8)).add(seam) : sheer ? mix(s0, float(0.42).add(smoothstep(0.30, 0.62, face.y).sub(0.5).mul(0.62)).add(stands.sub(face.y).mul(0.55)).add(seam).add(run(61, 0.13).r.sub(0.5).mul(0.9)).add(run(19, 0.57).g.sub(0.5).mul(0.55)).add(at(290, 0.47).b.sub(0.5).mul(0.5)), sheer) : s0).add(hill ? hill.on.mul(1.1) : 0).toVar();
  // (moss hangs on under an edge, and dry grass doesn't)
  // (in patches metres wide, as slope and shelter have it: smaller ones alone look like confetti)
  const soft = max(foot.mul(0.25), 0.03).min(0.2).toVar(), [hung, clear] = d.painted ? [-0.14, 0.04] : [-0.42, -0.24], holds = smoothstep(hung, clear, stands.add(fray).add(step ? low.r.sub(0.5).mul(0.3).mul(step) : 0)).toVar(), there = (q: N) => smoothstep(float(0.5).sub(soft), float(0.5).add(soft), q).mul(holds), on = there(s.add(small(low.r, fine.g))).toVar();
  // it is a hand thick and hangs over the rock below: its edge has a lit top and a dark underside
  const reach = max(foot.mul(1.5), 0.05).toVar(), beside = (by: number) => { const up = uv.add(vec2(0, reach.mul(by))); return there(s.add(small(read(up, 3.1, 0.67).r, read(up, 0.43, 0.13).g))); };
  const above = beside(1).toVar(), edge = above.sub(beside(-1)).mul(flat.oneMinus()).mul(smoothstep(0.2, 0.05, foot)).toVar();
  const dry = smoothstep(0.2, 1,  field.g.mul(0.5).add(mid.r.mul(0.5)).add(sits.mul(0.25)));
  // Where it covers a wall it is no lawn: tussocks a hand to an arm wide, each lit on top and dark where it hangs over the next. (On open slabs, where little grows, they were dark smears in rows across the slope: there
  // it is turf without them, a tenth of it in patches of rust and straw)
  // (three sizes, each turned its own way and pushed about by a slower noise, thick in some places and flat in others: two laid straight stood in level rows, and from the river a wall of moss was knitted)
  const pushed = vec2(low.r, low.g).sub(0.5).mul(0.8).toVar(), turn = (v: N, a: number) => vec2(v.x.mul(Math.cos(a)).sub(v.y.mul(Math.sin(a))), v.x.mul(Math.sin(a)).add(v.y.mul(Math.cos(a))));
  const turned = (q: N, m: number, a: number): N => texture(noiseTexture(), turn(q.add(pushed), a).div(m).add(a)).grad(turn(gx, a).div(m), turn(gy, a).div(m));
  const lump = (q: N) => turned(q, 6.1, 0.5).r.mul(0.42).add(turned(q, 2.3, 2.2).g.mul(0.36)).add(turned(q, 0.83, -0.9).b.mul(0.22)), tuft = lump(uv).toVar(), thick = smoothstep(0.36, 0.62, mid.r.mul(0.6).add(low.b.mul(0.4))).mul(0.85).add(0.15).toVar();
  const hangs = tuft.sub(lump(uv.add(vec2(0, max(foot, 0.035))))).div(max(foot, 0.035)).mul(0.035).mul(smoothstep(0.06, 0.02, foot)).mul(thick).toVar();
  // (dry grass stands in pale tussocks between low dark scrub, in patches of a metre to five)
  const which = lies_ ? smoothstep(0.43, 0.57, mid.b.mul(0.3).add(low.g.mul(0.42)).add(tuft.mul(0.28))) : dry;
  const brown = smoothstep(0.53, 0.63, mid.b.mul(0.45).add(low.b.mul(0.30)).add(tuft.mul(0.25)).add(dry.mul(0.06))).mul(0.25 * wide).add(smoothstep(0.60, 0.67, low.b.mul(0.7).add(mid.b.mul(0.3))).mul(0.6 * (1 - wide))).toVar();
  const moss = mix(vec3(...d.colours[0]), vec3(...d.colours[1]), which).mul(vec3(1 + 0.08 * wide * (1 - (d.sheer ?? 0)), 1 + 0.08 * wide * (1 - (d.sheer ?? 0)), 1 - 0.2 * wide * (1 - (d.sheer ?? 0))));
  const colour = (hill ? mix(moss, hill.colour, smoothstep(0.25, 0.75, hill.on.add(low.r.sub(0.5).mul(0.7)).add(fine.g.sub(0.5).mul(0.3)))) : moss).mul(low.g.mul(0.24).add(0.88)).mul(at(9.7, 0.53).b.mul(0.36).add(0.82)).mul(fine.b.mul(0.3).add(0.85)).mul(mix(vec3(1), vec3(1.24, 0.80, 1.05), brown)).mul(hangs.mul(9 * wide).add(1).clamp(0.45, 1.3)).mul(smoothstep(0.32, 0.54, tuft).sub(0.8).mul(thick).mul(0.35 * wide).add(1)).toVar(), grad = vec3(0).toVar(), lies = float(1).toVar();
  const cushion = d.painted ? 0 : wide * (1 - sheer), sunk = float(1).toVar(), domed = vec3(0).toVar();
  If(on.greaterThan(0.01), () => {
    // Where it is thickest it stands in cushions a foot to a pace wide, each a dome that sags over the next and leaves a black hollow under its lip. (As a skin, however well coloured, it was felt drawn over the rock.)
    if (cushion > 0) {
      const swells = smoothstep(0.5, 0.2, foot).mul(mix(thick, thick.mul(0.5).add(0.5), smoothstep(0.02, 0.08, foot))).mul(smoothstep(0.35, 0.75, on)).mul(cushion).toVar();
      If(swells.greaterThan(0.02), () => {
        // (from the river such a cushion is a few pixels, and its hollow is lost among them: there they are read three at a time, as the great swells they stand in)
        const size = vec2(1.45, 0.72).mul(select(foot.mul(low.r.add(0.5)).greaterThan(0.045), float(2.9), float(1))), q = uv.add(vec2(low.b.sub(0.5).mul(1.1), low.r.sub(0.5).mul(1.6))).div(size).toVar(), c0 = floor(q.sub(0.5)).toVar(), d1 = float(9).toVar(), d2 = float(9).toVar(), off1 = vec2(0).toVar();
        for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
          const c = c0.add(vec2(i, j)), k = mod(c, 289), h = fract(sin(vec3(dot(k, vec2(12.99, 78.23)), dot(k, vec2(39.35, 11.14)), dot(k, vec2(73.16, 52.24)))).mul(43758.55)).toVar(), to = q.sub(c.add(0.5).add(h.xy.sub(0.5).mul(0.62))).toVar();
          const dist = length(to).sub(h.z.mul(0.13)).toVar(), first = dist.lessThan(d1).toVar();
          d2.assign(select(first, d1, min(d2, dist)));
          off1.assign(select(first, to, off1));
          d1.assign(min(d1, dist));
        }
        const rim = smoothstep(0.34, 0, d2.sub(d1).add(fine.r.sub(0.5).mul(0.22))).toVar(), roofed = select(top, float(0), smoothstep(-0.10, 0.35, off1.y)).toVar();
        const dark = rim.mul(roofed).mul(swells).mul(smoothstep(0.002, 0.012, foot).mul(0.5).add(0.5)).toVar(), out = off1.mul(vec2(0.75, 1.1)).mul(swells).negate().toVar();
        colour.mulAssign(dark.mul(0.80).oneMinus());
        sunk.assign(dark.mul(0.6).oneMinus());
        domed.assign(select(top, vec3(out.x, 0, out.y), select(over, vec3(out.x, out.y, 0), vec3(0, out.y, out.x))));
      });
    }
    // (and close by the moss itself is laid on by how the wall runs, or every strip of a step wore a piece from elsewhere)
    const m = G.lay(near ? { p, n: face, loose: true } : { p, n: face, loose: true, ...moved }, dx, dy, foot, float(0), null);
    colour.mulAssign(mix(m.tint, m.tint.sqrt(), smoothstep(0.006, 0.03, foot)));
    grad.assign(m.grad.sub(face.mul(dot(m.grad, face))).add(vec3(0, edge.mul(0.9), 0)).add(domed));
    lies.assign(m.open.mul(sunk));
  });
  return { on, colour, grad, open: lies, under: above.mul(on.oneMinus()).mul(flat.oneMinus()).mul(smoothstep(0.3, 0.08, foot)) };
}
