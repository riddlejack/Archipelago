// Rock seen from further than anybody can touch it. A map of the ground has next to nothing to say of a wall: a hundred metres of it lie in two or three
// of its cells. What stands there is worked out for every pixel by its height. In layered land that is the pile of beds, read off the survey
// (photocopy/column.py). And rock is cut up alike at every size, so the walls of the library's stone, drawn many times larger, are the cracks and
// corners of a mountainside: always as large as fills a few hundred pixels.
import * as THREE from 'three/webgpu';
import { If, abs, dot, exp, exp2, float, floor, fract, int, length, log2, max, mix, normalize, sin, smoothstep, step, texture, vec2, vec3, vec4 } from './nodes';
import type { Source } from './load';
import type { Surfaces } from './materials';
import { noiseTexture } from './noise';
import { chance, dice } from './pick';
import { layOf } from './ground-sums';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface ColumnDoc {
  /** the pile of beds from `low` to `high`: colour beside what is about it and how steep it stands, for bare rock and for slopes */
  beds: string; low: number; high: number;
  /** metres to add to a point's height for each metre east and south, and by place */
  dip: [number, number];
  lay: { n: number; half: number; cx: number; cz: number; metres: number[] };
}

const LEAST = 40; // metres a square of the stone covers at the least: smaller is for whoever stands closer (grain.ts)
const PIXELS = 330; // that it is wide on the screen

export class Afar {
  private constructor(private readonly stone: Surfaces | null, private readonly layer: number, private readonly beds: THREE.Texture | null, readonly column: ColumnDoc | null, readonly climate: string, readonly sun: N) {}

  static async load(src: Source, column: ColumnDoc | null | undefined, stone: Surfaces | null, kind: string | undefined, climate: string, sun: N): Promise<Afar> {
    const layer = stone && kind ? stone.at(kind) : -1;
    let t: THREE.DataArrayTexture | null = null;
    if (column) {
      const b = new Uint8Array(await src.bin(column.beds));
      t = new THREE.DataArrayTexture(b, b.length / 8, 1, 2); // layers, since two lines of one picture would run into one another further off
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 8;
      t.needsUpdate = true;
    }
    return new Afar(layer < 0 ? null : stone, layer, t, column ?? null, climate, sun);
  }

  /** What to add to the height of a point at xz to have its height in the pile. */
  lay(x: number, z: number): number {
    if (!this.column) return 0;
    return layOf(this.column, x, z);
  }

  /** Rock at `p` that looks toward `n`: the share of its colour that is its own, how much its face turns from `n`, and how open it lies. `lay` as above,
   *  `dx` and `dy` its steps to the next pixels, `bare` how much of it is rock and no slope, `on` how much of all this is wanted. */
  read(p: N, n: N, lay: N, dx: N, dy: N, bare: N, on: N): { tint: N; grad: N; open: N } {
    const tint = vec3(1).toVar(), grad = vec3(0).toVar(), open = float(1).toVar();
    const wide = (q: N) => dot(q, q).sqrt(), a = wide(dx).toVar(), b = wide(dy).toVar(), foot = max(a, b).mul(0.5).add(a.min(b).mul(0.5)).toVar();
    const s = this.column ? p.y.add(dot(p.xz, vec2(...this.column.dip))).add(lay).toVar() : p.y;
    If(on.greaterThan(0.01), () => {
      if (this.beds) {
        const { low, high } = this.column!, u = s.sub(low).div(high - low).toVar(), tall = max(abs(dx.y), abs(dy.y)).div(high - low).toVar();
        // (a pile of a mile is a line of four thousand: a hand's breadth of rock is not in it, and close by it is let go)
        const line = (k: number) => (texture(this.beds!, vec2(u, 0.5)) as N).depth(int(k)).grad(vec2(tall, 0), vec2(0, 0)), q = mix(line(1), line(0), bare).toVar(), w = on.mul(smoothstep(0.03, 0.12, foot).mul(0.7).add(0.3)).toVar();
        tint.mulAssign(mix(vec3(1), q.rgb.mul(255 / 128), w));
        grad.y.addAssign(q.a.sub(0.502).mul(2.4).mul(w));
      }
      if (this.stone) {
        const w = on.mul(bare).mul(smoothstep(0.12, 0.4, foot)).toVar();
        If(w.greaterThan(0.01), () => {
          const S = this.stone!, rag = texture(noiseTexture(), p.xz.add(p.y.mul(0.7)).div(37)).b.sub(0.5), east = step(abs(n.z).add(rag.mul(0.2)), abs(n.x)).toVar();
          const T = mix(vec3(1, 0, 0), vec3(0, 0, 1), east).toVar(), flat = (d: N, y: N) => vec2(dot(d, T), y.negate());
          const size = max(log2(foot.mul(PIXELS / LEAST)).div(2), 0).toVar(), k = floor(size), t = smoothstep(0.3, 0.7, fract(size)).toVar();
          const lay_ = (k: N, w: N) => {
            const m = exp2(k.mul(2)).mul(LEAST).toVar(), uv = flat(p, s).div(m).toVar();
            // no two bays of a wall are alike: every so often the square is laid from somewhere else
            const q = texture(noiseTexture(), uv.div(4.3).add(k.mul(0.37))).level(0).r.mul(9).toVar(), bay = floor(q.add(chance.on ? dice(3).sub(0.5).mul(0.3) : 0));
            const r = S.read(this.layer, uv.add(vec2(fract(sin(bay.add(k.mul(3.1)).mul(127.1)).mul(43758.5)), 0)), flat(dx, dx.y).div(m), flat(dy, dy.y).div(m));
            grad.addAssign(T.mul(r.slope.x).add(vec3(0, r.slope.y, 0)).mul(w.mul(0.9)));
            open.addAssign(r.open.sub(0.5).clamp(-0.4, 0.2).mul(w.mul(1.1)));
            tint.mulAssign(mix(float(1), r.tint.g.clamp(0.4, 1.5), w.mul(0.55)));
          };
          if (chance.on) lay_(k.add(step(dice(2), t)), w);
          else { lay_(k, w.mul(t.oneMinus())); lay_(k.add(1), w.mul(t)); }
        });
      }
      // what runs along its own normal turns nothing, and what has turned a lot is not turned as much again
      grad.subAssign(n.mul(dot(grad, n)));
      grad.divAssign(max(dot(grad, grad).mul(0.12).add(1), 1));
    });
    return { tint, grad, open: open.clamp(0.3, 1) };
  }
}

/** How much scrub stands on open ground too far off for plants of their own, in shares of the squares below that have a bush: on scrub, on soil and
 *  gravel, on rock, on grass. */
const SCRUBBY: Record<string, readonly [number, number, number, number]> = {
  desert: [0.75, 0.55, 0.5, 0.35], mediterranean: [0.95, 0.45, 0.4, 0.2], steppe: [0.95, 0.2, 0.2, 0.25], alpine: [0.6, 0.12, 0.12, 0.05], heath: [0.7, 0.15, 0.1, 0.05], boreal: [0.7, 0.2, 0.15, 0.08],
  temperate: [0.8, 0.2, 0.15, 0.05], tropic: [0.9, 0.4, 0.3, 0.1],
};
/** a square's side in metres, what of 5.2 m of a bush's breadth it has, its colour, and the share of the ground they cover where every square has one */
const STANDS: Record<string, readonly [number, number, readonly [number, number, number], number]> = { steppe: [1.8, 0.56, [0.128, 0.137, 0.103], 0.26] };
const LOOSE = [5.2, 1, [0.052, 0.062, 0.030], 0.075] as const;

/** The colour of one of them. */
export const bushy = (climate: string): N => vec3(...(STANDS[climate] ?? LOOSE)[2]);

/** Bushes on a far hillside, thousands of them: one to a square of ground, or none. Each is a ball, met by the line of sight and by the sun's, so they
 *  stand up from the slope and throw shade on it for the price of a few sums; what is large enough to be seen as a ball is ragged with tufts and gaps. `kind` is the ground's (photocopy/surface.py), `green` how green it was seen.
 *  Gives the colour to multiply the ground's by, a normal, how much of a pixel is bush, and how light or dark a part of it this is. */
export function scrub(climate: string, sun: N, p: N, n: N, eye: N, foot: N, kind: N, green: N, much: N): { tint: N; n: N; on: N; lit: N } {
  const [bush, soil, rock, grass] = SCRUBBY[climate] ?? SCRUBBY.temperate, is = (k: number) => step(abs(kind.sub(k)), 0.5);
  const [SQUARE, broad, , cover] = STANDS[climate] ?? LOOSE;
  const tint = vec3(1).toVar(), out = vec3(n).toVar(), on = float(0).toVar(), lit = float(1).toVar();
  const share = is(10).mul(bush).add(is(0).add(is(7)).mul(soil)).add(is(6).mul(rock)).add(is(1).mul(grass)).mul(smoothstep(0.25, 0.6, n.y)).mul(mix(float(0.55), float(1.25), green)).mul(much).toVar();
  If(share.greaterThan(0.01), () => {
    const sight = normalize(p.sub(eye)).toVar(), lean = n.xz.div(max(n.y, 0.2)).negate().toVar(); // how much the ground rises to x and to z
    // what stands before this point stands nearer the eye
    const q = p.xz.sub(normalize(sight.xz.add(1e-5)).mul(SQUARE * 0.3)).div(SQUARE).sub(0.5).toVar(), i0 = floor(q).toVar();
    const best = float(0).toVar(), shade = float(0).toVar(), of = vec4(0, 0, 0, 1).toVar(), across = normalize(vec3(sight.z.negate(), 0, sight.x)).toVar();
    // they gather in some places and leave others bare
    const thick = share.mul(texture(noiseTexture(), p.xz.div(61)).r.mul(1.6).add(0.2)).clamp(0, 1).toVar();
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const c = i0.add(vec2(a, b)).toVar(), h = fract(sin(vec4(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)), dot(c, vec2(419.2, 371.9)), dot(c, vec2(57.3, 213.1)))).mul(43758.5)).toVar();
      const r = h.w.mul(h.w).mul(1.05).add(0.5).mul(broad).toVar(), at = c.add(0.5).add(h.xy.sub(0.5).mul(0.7)).mul(SQUARE).sub(p.xz).toVar();
      const m = vec3(at.x, dot(at, lean).add(r.mul(0.6)), at.y).toVar(), here = step(h.z, thick).toVar();
      const near = m.sub(sight.mul(dot(m, sight))).toVar(), seen = smoothstep(r.add(foot.mul(0.6)), max(r.sub(foot.mul(0.6)), 0), length(near)).mul(here).mul(r.div(r.add(foot.mul(0.35))).pow(2)).toVar();
      If(seen.greaterThan(best), () => {
        best.assign(seen);
        of.assign(vec4(dot(near, across).negate(), near.y.negate(), h.x, r));
        out.assign(normalize(near.negate().div(r).sub(sight.mul(0.7)).add(vec3(0, 0.35, 0)).add(sun.mul(0.5)))); // light comes through its leaves
      });
      shade.assign(max(shade, smoothstep(r.add(foot.mul(0.6)), max(r.mul(0.8).sub(foot.mul(0.6)), 0), length(m.sub(sun.mul(dot(m, sun))))).mul(here).mul(step(0, dot(m, sun)))));
    }
    const fine = smoothstep(0.5, 0.12, foot.div(of.w)).mul(step(1e-3, best)).toVar();
    If(fine.greaterThan(0.01), () => {
      const at = of.xy.div(of.w).toVar(), tufts = texture(noiseTexture(), at.mul(vec2(0.42, 0.34)).add(of.z.mul(vec2(7.3, 3.1)))).toVar();
      best.mulAssign(mix(float(1), smoothstep(0.0, 0.10, length(at).oneMinus().sub(tufts.g.sub(0.28).mul(0.9)).add(0.06)), fine));
      lit.assign(mix(float(1), tufts.r.sub(0.5).mul(2.2).add(tufts.b.sub(0.5).mul(1.2)).add(at.y.mul(0.35)).add(1).clamp(0.25, 1.9), fine));
    });
    // from low down they stand one behind another, and hide the ground between them long before each can be told from the next
    const down = dot(sight, n).negate().clamp(0.02, 1).toVar(), crowd = exp(thick.mul(cover).mul(down.mul(down).oneMinus().sqrt().div(down).mul(0.6).add(1)).negate()).oneMinus();
    const many = crowd.mul(smoothstep(0.3, 1.2, foot.div(SQUARE))).toVar();
    on.assign(max(best, many));
    // of a crowd one sees the lit tops as much as the sides turned this way
    out.assign(normalize(mix(out, n.sub(sight.mul(0.25)), many.div(max(on, 1e-3)).mul(0.8))));
    // the ground was seen from above with its bushes on it: without them it is as much lighter
    const covered = thick.mul(cover).toVar();
    tint.assign(vec3(float(1).add(covered.mul(0.8))).mul(shade.mul(0.45).oneMinus()));
  });
  return { tint, n: out, on, lit };
}
