// Rock seen from further than anybody can touch it. A map of the ground has next to nothing to say of a wall: a hundred metres of it lie in two or three
// of its cells. What stands there is worked out for every pixel by its height. In layered land that is the pile of beds, read off the survey
// (photocopy/column.py). And rock is cut up alike at every size, so the walls of the library's stone, drawn many times larger, are the cracks and
// corners of a mountainside: always as large as fills a few hundred pixels.
import * as THREE from 'three/webgpu';
import { If, abs, asin, atan, cameraPosition, cos, dot, exp, exp2, float, floor, fract, int, length, log2, max, min, mix, normalize, pow, select, sin, smoothstep, step, texture, uniform, vec2, vec3, vec4 } from './nodes';
import type { PlantsDoc, Source } from './load';
import type { Surfaces } from './materials';
import { noiseTexture, smoothNoise } from './noise';
import { chance, dice } from './pick';
import { layOf, reachOf } from './ground-sums';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface ColumnDoc {
  /** the pile of beds from `low` to `high`: colour beside what is about it and how steep it stands, for bare rock and for slopes */
  beds: string; low: number; high: number;
  /** how many lines there are: bare rock, slopes, and what tells the first from the second */
  lines?: number;
  /** metres to add to a point's height for each metre east and south, and by place */
  dip: [number, number];
  lay: { n: number; half: number; cx: number; cz: number; metres: number[] };
}

export interface SnowDoc {
  /** the height from which snow lies, the colour of the ground it lies on, its own, and how bright a cell was seen that was all snow */
  low: number; bare: [number, number, number]; white: [number, number, number]; full: number;
  /** how many times as red as blue the rock is, where it is warm enough for its hue to tell it from snow */
  warm?: number;
}

const LEAST = 40; // metres a square of the stone covers at the least: smaller is for whoever stands closer (grain.ts)
const PIXELS = 330; // that it is wide on the screen

export class Afar {
  /** Whether woods stand on walls here (photocopy/steepwood.py). */
  clings = false;
  private constructor(private readonly stone: Surfaces | null, private readonly layer: number, private readonly beds: THREE.Texture | null, readonly column: ColumnDoc | null, readonly climate: string, readonly brush: Brush, readonly sun: N, readonly snow: SnowDoc | null, readonly massive: boolean, readonly whole = false) {}

  /** Another town of its region has other bushes between its houses: the same shader, with their numbers. */
  grown(bushes: PlantsDoc['bushes'] | undefined): this { live(this.brush, brushOf(this.climate, bushes)); return this; }

  static async load(src: Source, column: ColumnDoc | null | undefined, stone: Surfaces | null, kind: string | undefined, climate: string, bushes: PlantsDoc['bushes'] | undefined, sun: N, snow?: SnowDoc | null, bedded = 1, whole = false): Promise<Afar> {
    const layer = stone && kind ? stone.at(kind) : -1;
    let t: THREE.DataArrayTexture | null = null;
    if (column) {
      const b = new Uint8Array(await src.bin(column.beds));
      t = new THREE.DataArrayTexture(b, b.length / 4 / (column.lines ?? 2), 1, column.lines ?? 2); // layers, since two lines of one picture would run into one another further off
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 8;
      t.needsUpdate = true;
    }
    return new Afar(layer < 0 ? null : stone, layer, t, column ?? null, climate, { ...living(brushOf(climate, bushes)), bare: whole && climate === 'desert' }, sun, snow ?? null, !column && bedded < 0.5, whole);
  }

  /** What a full byte of `lay` is, in metres (ground-sums.ts). */
  get reach(): number {
    return this.column ? reachOf(this.column) : 63.5;
  }

  /** What to add to the height of a point at xz to have its height in the pile. */
  lay(x: number, z: number): number {
    if (!this.column) return 0;
    return layOf(this.column, x, z);
  }

  /** Where rock without beds is broken small, high, and where it stands in whole slabs, low. */
  private shattered(p: N): N {
    if (this.whole) return float(0);
    return texture(noiseTexture(), p.xz.add(p.y.mul(vec2(0.6, -0.8))).div(420)).r.mul(0.65).add(texture(noiseTexture(), p.xz.mul(vec2(1, -1)).add(p.y.mul(0.9)).div(131)).b.mul(0.35)).toVar();
  }

  /** A wall of level beds is a stair: every course stands out before the one over it or hangs over the one below, and is broken into blocks that do the same. No mesh is so fine from far off, and no
   *  shadow map; but it is all level or upright, so where a block throws its shade on the next, and where its top shows, is a sum of a line or two. In three sizes, each for as long as it is wider than a pixel or
   *  two. `s` is the height in the pile, `mass` how much it is one great wall, which hardly steps. */
  private steps(p: N, n: N, s: N, foot: N, w: N, mass: N, grad: N, open: N, tint: N): void {
    const chaos = (q: N) => fract(sin(q.mul(12.9898)).mul(43758.5453));
    const cut = (x: N, size: number, salt: N) => { // which piece of a line, and metres to either end of it
      const u = x.div(size).toVar(), i = floor(u).toVar(), end = (i: N) => i.add(chaos(i.add(salt)).sub(0.5).mul(0.7)).toVar(), at = i.add(step(end(i.add(1)), u)).sub(step(u, end(i))).toVar();
      return { at, below: u.sub(end(at)).mul(size).toVar(), above: end(at.add(1)).sub(u).mul(size).toVar() };
    };
    const out = normalize(vec2(n.x, n.z).add(vec2(1e-4, 0))).toVar(), sight = normalize(p.sub(cameraPosition)).toVar();
    // along the wall, by whichever of two lines it follows more nearly
    const ax = vec2(0.83, 0.56), bx = vec2(-0.56, 0.83), way = select(abs(dot(out, ax)).lessThan(abs(dot(out, bx))), ax, bx).toVar(), x = dot(p.xz, way).toVar();
    const facing = dot(out, this.sun.xz).toVar(), lit = smoothstep(0.02, 0.2, facing).toVar(), drop = this.sun.y.div(facing.max(0.12)).clamp(0.1, 3).toVar(), aside = dot(way, this.sun.xz).div(facing.max(0.12)).clamp(-2.5, 2.5).toVar();
    const over = sight.y.negate().max(0).div(dot(sight.xz, out).negate().max(0.2)).min(2.5).toVar(), soft = foot.mul(0.6).add(0.02).toVar();
    // (a cliff has bays that are all steps, and others that broke off in one smooth face)
    const rough = smoothstep(0.34, 0.62, texture(noiseTexture(), p.xz.add(p.y.mul(vec2(-0.5, 0.8))).div(97).add(0.23)).g.mul(0.7).add(texture(noiseTexture(), p.xz.add(p.y.mul(0.8)).div(41)).r.mul(0.3))).mul(0.6).add(0.4).toVar();
    for (const [tall, wide, deep, salt] of [[11.5, 31, 5.2, 5.9], [4.1, 10, 2.2, 3.1], [1.35, 4.2, 0.75, 8.7]] as const) {
      const shown = w.mul(smoothstep(tall * 0.32, tall * 0.12, foot)).mul(mass.mul(-0.88).add(1)).toVar();
      If(shown.greaterThan(0.02), () => {
        const c = cut(s, tall, float(salt)), row = (i: N) => cut(x.add(i.mul(3.7)), wide, i.mul(5.3).add(salt)), me = row(c.at), up = row(c.at.add(1)), down = row(c.at.sub(1));
        const holds = (i: N) => smoothstep(0.25, 0.75, chaos(i.mul(1.91).add(salt))).toVar(), stands = (i: N, k: N) => holds(i).mul(0.6).add(chaos(k.mul(2.33).add(i.mul(7.13)).add(salt)).mul(0.4)).mul(rough).mul(deep).toVar();
        const own = stands(c.at, me.at), above = stands(c.at.add(1), up.at).sub(own).toVar(), below = stands(c.at.sub(1), down.at).sub(own).toVar(), third = stands(c.at.add(2), up.at.add(1)).sub(own).toVar();
        const beside = stands(c.at, me.at.add(select(aside.greaterThan(0), float(1), float(-1)))).sub(own).toVar(), off = select(aside.greaterThan(0), me.above, me.below).toVar();
        const by = (d: N) => smoothstep(soft.negate(), soft, d);
        const cast = max(max(by(above.mul(drop).sub(c.above)).mul(step(0.02, above)), by(third.mul(drop).sub(c.above).sub(tall)).mul(step(0.02, third))), by(beside.mul(abs(aside)).sub(off)).mul(step(0.02, beside)).mul(0.9)).toVar();
        const roof = exp(c.above.div(above.max(0.05)).negate()).mul(smoothstep(0.05, 0.4, above)).toVar(), top = by(below.mul(over).sub(c.below)).mul(step(0.05, below)).toVar();
        const dark = max(cast.mul(lit).mul(0.74), roof.mul(0.5)).mul(top.oneMinus()).mul(shown).toVar();
        tint.mulAssign(dark.oneMinus());
        open.mulAssign(roof.mul(0.4).mul(shown).oneMinus());
        // (the top of a step is lit from above and holds the dust of all that lies over it,
        grad.addAssign(n.sub(vec3(0, 1, 0)).mul(top.mul(shown).mul(0.8)));
        // and brush stands there, a dark dot here and there)
        const dots = smoothstep(0.62, 0.7, texture(noiseTexture(), vec2(x, s).div(9.3).add(salt)).b).mul(smoothstep(0.7, 0.25, foot));
        tint.mulAssign(mix(vec3(1), mix(vec3(1.16, 1.42, 1.55), vec3(0.42, 0.72, 0.66), dots), top.mul(shown).mul(0.85)));
        // the brink of a step that stands out catches the light
        tint.mulAssign(exp(c.above.div(soft.mul(1.5).add(0.12)).negate()).mul(smoothstep(-0.1, -0.7, above)).mul(shown).mul(0.16).add(1));
        // what stands back is damp and stained, what stands out is washed by every rain
        tint.mulAssign(own.div(deep).sub(0.45).mul(0.26).add(chaos(me.at.mul(4.1).add(c.at.mul(9.7))).sub(0.5).mul(0.14)).mul(shown).add(1));
      });
    }
  }

  /** Long joints that run through a whole wall, for `read`: of planes across `across`, about `size` metres apart, each as `wide` or half or twice that and `deep` as
   *  a hollow is dark, which `open` is multiplied by. Gives a number for the slab the point is in, 0 to 1. */
  private joints(p: N, n: N, foot: N, w: N, open: N, tint: N): (across: THREE.Vector3, along: THREE.Vector3, size: number, wide: number, deep: N, salt: number, on?: { by?: N; lip?: N; much?: number; sway?: number }) => N {
    // (beds break straight down from one to the next; what has none is bent every way)
    const bend = texture(noiseTexture(), this.massive ? p.xz.add(p.y.mul(vec2(0.5, -0.7))).div(510) : p.xz.div(900)).rg.sub(0.5).mul(this.massive ? 1 : 0.4).toVar(), rag = texture(noiseTexture(), p.xz.add(p.y).div(83)).g.add(0.35).toVar();
    const chaos = (q: N) => fract(sin(q.mul(12.9898)).mul(43758.5453));
    return (across, along, size, wide, deep, salt, { by, lip, much = 0.66, sway = 0.6 } = {}) => {
      // it does not swing from side to side like a river, but goes straight on, and then straight on another way
      const crook = (step_: number, by: number) => { const r = dot(p, vec3(along)).add(dot(p, vec3(across)).mul(0.31)).div(step_).toVar(), k = floor(r), at = (k: N) => chaos(k.mul(4.7).add(salt + by)).sub(0.5); return mix(at(k), at(k.add(1)), fract(r)); };
      const x = dot(p, vec3(across)).add(bend.x.mul(Math.min(size * 0.55, 60) * (this.massive ? 0.35 * sway : 1))).add(this.massive ? crook(size * 0.42, 1.1).mul(size * 0.16 * sway).add(crook(size * 0.13, 2.9).mul(size * 0.055 * sway)) : 0).add(by ? by.mul(size) : 0).toVar(), u = x.div(size).toVar(), i = floor(u).toVar();
      const torn = texture(noiseTexture(), p.xz.add(p.y.mul(vec2(0.8, -0.6))).div(Math.max(37, wide * 16))).level(4).b.sub(0.5).toVar(); // (a wide cleft narrows and widens slowly: every few metres, and its brink was a comb)
      const end = (i: N) => i.add(chaos(i.add(salt)).sub(0.5).mul(0.76)).toVar(), a = end(i), b = end(i.add(1));
      const at = i.add(step(b, u)).sub(step(u, a)).toVar(), lo = abs(u.sub(a)), hi = abs(u.sub(b)), which = i.add(step(hi, lo)).toVar();
      const cuts = (this.massive ? smoothstep(0.9, 0.7, abs(dot(n, vec3(across)))) : smoothstep(0.76, 0.56, abs(dot(n, vec3(across))))); // (one that lies along the face is no line on it, but a smear)
      // none runs on for ever, and not all of them are open
      const run = dot(p, vec3(along)).div(size * 3.1).add(chaos(which.mul(1.7).add(salt)).mul(7)).toVar(), part = floor(run), t = fract(run);
      const holds = step(1 - much, chaos(which.mul(3.3).add(part.mul(5.9)).add(salt))).mul(smoothstep(0, 0.12, t)).mul(smoothstep(1, 0.8, t)).toVar();
      // (what falls into a wide one jams in it, and it closes to a crack there: dark from end to end it was a stripe of paint, and blotted out at once a row of black slashes)
      const full = this.massive && wide > 3 ? smoothstep(0.38, 0.54, texture(noiseTexture(), vec2(dot(p, vec3(along)).div(wide * 34), which.mul(0.37).add(salt))).level(3).g).mul(0.75).add(0.25) : 1;
      const gape = chaos(which.mul(9.1).add(salt)).mul(1.1).add(0.45).mul(wide).mul(rag).mul(this.massive ? torn.mul(2.6).add(1).mul(t.mul(t.oneMinus()).mul(4).sqrt()).clamp(0.3, 1.5).mul(full) : 1).toVar(), seen = max(foot.mul(0.75), gape).toVar();
      // (it narrows to nothing at both ends, its brinks are torn, and on one side, always the same, what has fallen in lies up against the wall: evenly wide and dark it was a worm)
      const off = min(lo, hi).mul(size).toVar(), heap = this.massive ? select(hi.lessThan(lo), exp(off.div(seen.mul(1.3)).negate()).mul(0.55), exp(off.div(seen).pow(4).negate())) : exp(off.div(seen).pow(6).negate());
      // (a crack that is a pixel or two wide over half a mountain is a line drawn with a pen: only a cleft one can look into is seen from miles off)
      const dark = heap.mul(gape.div(seen)).mul(this.massive ? smoothstep(1.3, 4, gape.div(max(foot, 0.01))) : 1).mul(holds).mul(deep).mul(this.massive ? smoothstep(4, 16, gape).mul(-0.55).add(1) : 1).mul(w).mul(cuts).toVar(); // (and one as wide as a street has the sky in it)
      open.mulAssign(dark.oneMinus());
      tint.mulAssign(dark.mul(0.75).oneMinus()); // (no sun gets down there either)
      if (lip) { // it lies at the bottom of a notch, one side of which has the sun and the other has not
        const far = min(lo, hi).mul(size).toVar(), broad = max(gape.mul(3.5), foot.mul(1.5)).toVar();
        lip.subAssign(vec3(across).mul(select(hi.lessThan(lo), float(1), float(-1))).mul(exp(far.div(broad).pow(2).negate())).mul(gape.mul(3.5).div(broad)).mul(holds).mul(cuts).mul(w).mul(0.9));
      }
      return chaos(at.mul(7.7).add(salt));
    };
  }

  /** Rock at `p` that looks toward `n`: the share of its colour that is its own, how much its face turns from `n`, and how open it lies. `lay` as above,
   *  `dx` and `dy` its steps to the next pixels, `bare` how much of it is painted as rock and not as slope, `on` how much of all this is wanted,
   *  (`mass`: how much of one great wall of one stone it is.) `meshed` on a wall's own mesh, where what is painted as rock is rock, `scanned` whether its great clefts would have been seen. */
  read(p: N, n: N, lay: N, dx: N, dy: N, bare: N, on: N, meshed = false, scanned = false): { tint: N; grad: N; open: N; mass: N } {
    const tint = vec3(1).toVar(), grad = vec3(0).toVar(), open = float(1).toVar(), face = float(bare).toVar();
    const wide = (q: N) => dot(q, q).sqrt(), a = wide(dx).toVar(), b = wide(dy).toVar(), foot = max(a, b).mul(0.5).add(a.min(b).mul(0.5)).toVar();
    const s = this.column ? p.y.add(dot(p.xz, vec2(...this.column.dip))).add(lay).toVar() : p.y;
    // from miles off a layered land is its bands: they run on for as far as one can see, and no joint is as long as a bed
    const away = smoothstep(0.7, 3, foot).toVar(), old = float(0).toVar(), mass = float(0).toVar(); // (`old`: rock without beds, under the lowest of them; `mass`: beds that stand as one great wall of one stone)
    const chaos = (q: N) => fract(sin(q.mul(12.9898)).mul(43758.5453));
    let blocks: { course: Record<string, N>; a: Record<string, N>; b: Record<string, N>; block: N } | null = null;
    If(on.greaterThan(0.01), () => {
      if (this.beds) {
        // beds break along upright joints, so a wall of them is made of blocks: the ones that photocopy/blocks.py cuts, too many for a mesh that is seen from a mile off.
        // Which piece of a line, none as long as the next, and metres to its nearer end
        const cut = (x: N, size: number, salt: N) => {
          const u = x.div(size).toVar(), i = floor(u).toVar(), end = (i: N) => i.add(chaos(i.add(salt)).sub(0.5).mul(0.76)).toVar(), a = end(i), b = end(i.add(1));
          return { at: i.add(step(b, u)).sub(step(u, a)).toVar(), edge: min(abs(u.sub(a)), abs(u.sub(b))).mul(size).toVar(), below: u.sub(a).mul(size).toVar() };
        };
        const stray = texture(noiseTexture(), p.xz.div(211)).rg.sub(0.5).mul(5).toVar(), course = cut(s.add(stray.x), 8, float(0.37)), its = course.at.mul(7.13).toVar();
        const left = cut(dot(p.xz, vec2(0.83, 0.56)).add(stray.y), 20, its), right = cut(dot(p.xz, vec2(-0.56, 0.83)).add(stray.x), 20, its.add(3.7));
        blocks = { course, a: left, b: right, block: chaos(left.at.mul(3.17).add(right.at.mul(5.71)).add(its)).toVar() };
        const { low, high } = this.column!, u = s.sub(low).div(high - low).toVar(), tall = max(abs(dx.y), abs(dy.y)).div(high - low).toVar();
        // (a pile of a mile is a line of four thousand: a hand's breadth of rock is not in it, and close by it is let go)
        const line = (k: number) => (texture(this.beds!, vec2(u, 0.5)) as N).depth(int(k)).grad(vec2(tall, 0), vec2(0, 0)), rock = line(0).toVar(), lean = rock.a.sub(0.502).mul(2).toVar(), differ = this.column!.lines === 3 ? line(2).toVar() : null;
        if (differ) {
          old.assign(differ.a.sub(0.502).mul(2).clamp(0, 1));
          mass.assign(differ.a.sub(0.498).mul(-2).clamp(0, 1));
        }
        // a map of the ground rounds off its ledges: a hard bed stands bare where the slope as a whole does not, and a soft one lies back under rubble
        const own = this.column!.lines === 3 ? smoothstep(mix(float(0.90), float(0.84), away), mix(float(0.70), float(0.72), away), n.y.sub(lean.mul(away.mul(0.2).add(0.2)))).toVar() : bare;
        if (meshed && this.column!.lines === 3) own.assign(max(own, bare));
        if (this.column!.lines === 3) {
          // the thin beds show only where they stick out: each block has more or less of them, and a little higher or lower, or a wall is grained like wood from end to end
          const block = blocks!.block, wall = smoothstep(0.78, 0.6, n.y).mul(smoothstep(0.05, 0.16, foot)).mul(smoothstep(5, 2, foot)).mul(old.oneMinus()).toVar();
          const thin = (texture(this.beds!, vec2(u.add(block.sub(0.5).mul(2.6 / (high - low))), 0.5)) as N).depth(int(0)).grad(vec2(tall, 0), vec2(0, 0)), thick = (texture(this.beds!, vec2(u, 0.5)) as N).depth(int(0)).grad(vec2(max(tall, float(7 / (high - low))), 0), vec2(0, 0));
          rock.assign(mix(rock, mix(thick, thin, chaos(block.mul(17.3)).pow(1.6).mul(0.95).add(0.1).mul(mass.mul(-0.75).add(1))), wall));
        }
        const q = mix(line(1), rock, own).toVar(), w = on.mul(smoothstep(0.03, 0.12, foot).mul(0.7).add(0.3)).toVar();
        tint.mulAssign(mix(vec3(1), pow(max(q.rgb.mul(255 / 128), 0.05), vec3(away.mul(0.55).add(1))), w));
        if (this.column!.lines === 3) {
          tint.mulAssign(pow(max(differ!.rgb.mul(255 / 128), 0.05), vec3(own.sub(bare).mul(w))));
          open.mulAssign(own.sub(bare).max(0).mul(w).mul(-0.12).add(1));
          face.assign(own);
        }
        grad.y.addAssign(q.a.sub(0.502).mul(this.column!.lines === 3 ? 3.4 : 2.4).mul(away.mul(0.45).add(1)).mul(w));
      }
      if (this.stone) {
        const w = on.mul(face).mul(smoothstep(0.12, 0.4, foot)).toVar();
        // (a wall is not cracked as closely from end to end: that is wickerwork. Here it is shattered, and there one smooth slab)
        if (this.beds) w.mulAssign(smoothstep(0.36, 0.62, texture(noiseTexture(), p.xz.add(p.y.mul(vec2(0.9, -0.7))).div(173)).g.mul(0.6).add(texture(noiseTexture(), p.xz.sub(p.y.mul(vec2(0.8, -1.1))).div(47)).r.mul(0.4))).mul(0.95).add(0.2).mul(mass.mul(-0.2).add(1)));
        If(w.greaterThan(0.01), () => {
          const S = this.stone!, rag = texture(noiseTexture(), p.xz.add(p.y.mul(0.7)).div(37)).b.sub(0.5), east = step(abs(n.z).add(rag.mul(0.2)), abs(n.x)).toVar();
          const T = mix(vec3(1, 0, 0), vec3(0, 0, 1), east).toVar(), flat = (d: N, y: N) => vec2(dot(d, T), y.negate());
          const size = max(log2(foot.mul(PIXELS / LEAST)).div(2), 0).toVar(), k = floor(size), t = smoothstep(0.3, 0.7, fract(size)).toVar();
          const lay_ = (k: N, w: N) => {
            const m = exp2(k.mul(2)).mul(LEAST).toVar();
            // rock without beds is jointed every which way: its square stands askew, and otherwise at every other size
            const lean = this.massive ? mix(float(0.62), float(-0.85), k.mod(2)).toVar() : this.beds ? step(0.5, old).mul(mix(float(1.2), float(1.75), k.mod(2))).toVar() : null, co = lean ? cos(lean).toVar() : null, si = lean ? sin(lean).toVar() : null;
            const turn = (q: N): N => (co ? vec2(q.x.mul(co).sub(q.y.mul(si)), q.x.mul(si).add(q.y.mul(co))) : q); // (for its slopes, which are told upward and not down, the way there is the way back)
            const uv = turn(flat(p, s)).div(m).toVar();
            // no two bays of a wall are alike: every so often the square is laid from somewhere else
            const q = texture(noiseTexture(), uv.div(4.3).add(k.mul(0.37))).level(0).r.mul(9).toVar(), bay = floor(q.add(chance.on ? dice(3).sub(0.5).mul(0.3) : 0));
            const r = S.read(this.layer, uv.add(vec2(fract(sin(bay.add(k.mul(3.1)).mul(127.1)).mul(43758.5)), 0)), turn(flat(dx, dx.y)).div(m), turn(flat(dy, dy.y)).div(m)), slope = turn(r.slope).toVar();
            grad.addAssign(T.mul(slope.x).add(vec3(0, slope.y, 0)).mul(this.beds ? w.mul(away.mul(-0.5).add(0.9)) : w.mul(1.1)));
            // (in a great wall of one stone the darkest cracks of the square stood alone, like a word written on it)
            open.addAssign(max(r.open.sub(0.5).min(0.2), mass.mul(0.26).sub(0.4)).mul(w.mul(1.1)));
            tint.mulAssign(mix(float(1), max(r.tint.g.min(1.5), mass.mul(0.38).add(0.4)), this.beds ? w.mul(away.mul(-0.3).add(0.55)) : w.mul(0.8)));
          };
          if (this.massive) {
            // the finest marks one can see are as large on the screen everywhere, and a mountain of them is crumpled paper. It is whole slabs that hardly break,
            // and here and there a shattered stretch
            const fine = w.mul(smoothstep(0.52, 0.70, this.shattered(p)).mul(0.65).add(0.03)).toVar(), far = w.mul(smoothstep(0.12, 0.5, foot)).mul(0.3).toVar();
            if (chance.on) {
              const its = k.add(step(dice(2), t)).toVar();
              lay_(its, fine);
              lay_(its.add(1), far);
            } else {
              lay_(k, fine.mul(t.oneMinus()));
              lay_(k.add(1), fine.mul(t).add(far.mul(t.oneMinus())));
            }
          } else if (chance.on) lay_(k.add(step(dice(2), t)), w);
          else { lay_(k, w.mul(t.oneMinus())); lay_(k.add(1), w.mul(t)); }
        });
      }
      if (this.beds) {
        // each block has one flat face, each course in its own way; a survey rounds that off
        const w = on.mul(face).mul(smoothstep(0.74, 0.54, n.y)).mul(smoothstep(0.05, 0.16, foot)).mul(smoothstep(5, 2, foot)).toVar();
        If(w.greaterThan(0.01), () => {
          const { course, a, b, block } = blocks!, SIDE = 0.34; // (turned further than a fifth of a right angle, a low sun lit one and left the next in the dark, like a chessboard)
          const to = floor(atan(n.z, n.x).div(SIDE).add(block)).add(0.5).sub(block).mul(SIDE).add(block.sub(0.5).mul(0.12)).toVar(), flat = vec2(cos(to), sin(to)).mul(length(n.xz));
          // (along a wall that the sun only brushes, a face turned by a few degrees is lit or black: that is a coat of camouflage, and the wall's own stains and corners tell more)
          const calm = smoothstep(0.1, 0.45, abs(dot(n, this.sun))).mul(0.85).add(0.15).toVar();
          // (nor has a great wall of one stone such blocks: there they were square stains)
          const loose = mass.mul(-0.9).add(1).toVar();
          grad.addAssign(vec3(n.x.sub(flat.x), 0, n.z.sub(flat.y)).mul(w).mul(calm).mul(loose));
          // the joints between them stand open, and a course that holds throws its shade on the weaker one under it
          const wide = max(foot.mul(0.8), 0.45), gap = (d: N) => exp(d.div(wide).pow(2).negate()), thin = float(0.45).div(wide);
          const hard = chaos(course.at.add(1).mul(1.91)), roof = float(8).sub(course.below).max(0).div(1.6).negate();
          const slit = max(gap(a.edge), gap(b.edge)).mul(thin).mul(chaos(block.mul(11.9)).mul(0.8).add(0.2)).mul(w).mul(loose).toVar();
          open.mulAssign(slit.mul(0.75).oneMinus());
          tint.mulAssign(slit.mul(0.6).oneMinus()); // (no sun gets down there, and a wall that has it full in its face shows no other shade)
          const under = exp(roof).mul(hard).mul(smoothstep(0.15, 0.6, chaos(block.mul(23.3)))).mul(loose).mul(w).mul(old.oneMinus()).toVar();
          open.mulAssign(under.mul(0.65).oneMinus());
          tint.mulAssign(under.mul(0.35).oneMinus());
          // here and there a block has fallen out, and left a hollow with a roof; and no two of them have weathered alike
          const gone = step(0.88, chaos(block.mul(31.7))).mul(old.oneMinus()).mul(w).toVar();
          // (its sides run out, as broken rock does: as wide and as high as its block it was a dark tile stuck on the wall)
          const torn = texture(noiseTexture(), p.xz.add(p.y.mul(vec2(0.7, -0.6))).div(23)).g.sub(0.5).mul(7), brow = float(8).sub(course.below).max(0).toVar();
          const cave = gone.mul(exp(brow.div(2.6).negate())).mul(smoothstep(1, 6.5, min(a.edge, b.edge).add(torn).sub(brow.mul(0.5)))).toVar();
          open.mulAssign(cave.mul(0.7).oneMinus());
          tint.mulAssign(cave.mul(0.5).oneMinus());
          tint.mulAssign(chaos(block.mul(53.1)).sub(0.5).mul(0.2).mul(w).mul(old.oneMinus()).mul(loose).add(1));
          // and a few run through bed after bed, from the brink to the foot (close by cracks.ts has them, finer)
          const set = this.joints(p, n, foot, w.mul(smoothstep(0.3, 0.8, foot)).mul(mass.mul(-0.85).add(1)), open, tint), up = new THREE.Vector3(0, 1, 0);
          const by = chaos(course.at.mul(3.7)).sub(0.5).mul(0.045).toVar(); // (and jog a little at each)
          const one = set(new THREE.Vector3(0.83, 0, 0.56), up, 72, 1.3, float(0.95), 2.3, { by, much: 0.3 }).toVar(), two = set(new THREE.Vector3(-0.56, 0, 0.83), up, 95, 1.1, float(0.9), 8.9, { by, much: 0.3 }).toVar();
          grad.addAssign(vec3(one.sub(0.5), 0, two.sub(0.5)).mul(0.5).mul(w).mul(calm));
          tint.mulAssign(one.add(two).sub(1).mul(0.16).mul(w).add(1));
          this.steps(p, n, s, foot, w.mul(old.oneMinus()), mass, grad, open, tint);
        });
      }
      if (this.beds) {
        // (what ran down a great wall of one stone is in its colour: photocopy/weathered.py)
        const w = on.mul(face).mul(mass).mul(smoothstep(0.8, 0.6, n.y)).mul(smoothstep(20, 8, foot)).toVar();
        If(w.greaterThan(0.01), () => {
          const hem = texture(noiseTexture(), p.xz.add(p.y).div(29)).rg.sub(0.5).toVar();
          // (by whichever of two lines the wall follows more nearly, going over from one to the other)
          const east = smoothstep(0.35, 0.65, abs(dot(normalize(vec2(n.x, n.z).add(vec2(1e-4, 0))), vec2(0.83, 0.56)))).toVar(), a = dot(p.xz, vec2(0.83, 0.56)).toVar(), b = dot(p.xz, vec2(-0.56, 0.83)).toVar();
          // Here and there a shell of it has come away from below, up to an arch: a shallow alcove, fresh inside, with its own roof's shade
          const chaos = (q: N) => fract(sin(q.mul(12.9898)).mul(43758.5453)), x = select(east.greaterThan(0.5), b, a).toVar(), at = vec2(x.div(74), s.div(58).add(floor(x.div(74)).mul(0.37))).toVar(), i = floor(at).toVar();
          const h = chaos(i.x.mul(3.17).add(i.y.mul(7.71)).add(step(0.5, east).mul(1.9))).toVar(), half = chaos(h.mul(5.3)).mul(17).add(8).toVar(), tall = half.mul(chaos(h.mul(9.1)).mul(0.9).add(0.8)).min(44).toVar();
          const u = fract(at.x).sub(0.5).mul(74).add(chaos(h.mul(13.7)).sub(0.5).mul(22)).add(hem.y.mul(7)).div(half).toVar(), v = fract(at.y).mul(58).sub(6).add(hem.x.mul(6)).div(tall).toVar();
          const roof = u.mul(u).oneMinus().max(0).sqrt().sub(v).mul(tall).toVar(), deep = half.mul(0.17).mul(v.clamp(0, 1)).toVar(), edge = foot.add(0.3).toVar();
          const in_ = step(h, 0.42).mul(smoothstep(edge.negate(), edge, roof)).mul(smoothstep(1, 0.96, abs(u))).mul(smoothstep(0, 0.3, v)).mul(w).toVar();
          const facing = dot(normalize(vec2(n.x, n.z).add(vec2(1e-4, 0))), this.sun.xz).toVar(), cast = smoothstep(edge, edge.negate(), roof.sub(deep.mul(this.sun.y.div(facing.max(0.15)).clamp(0.15, 3)))).mul(smoothstep(0.02, 0.2, facing)).toVar();
          tint.mulAssign(mix(vec3(1), mix(vec3(1.13, 1.08, 1.05), vec3(0.34, 0.36, 0.44), cast), in_));
          open.mulAssign(exp(roof.max(0).div(deep.add(0.5)).negate()).mul(in_).mul(0.5).oneMinus());
        });
      }
      if (this.massive) {
        // what does break it is long: few steep joints run through it from shoulder to foot, open and black, with slabs between that lean and weather each a little
        // in its own way; and smaller ones across them where it is shattered
        const w = on.mul(face).mul(smoothstep(0.12, 0.4, foot)).toVar();
        If(w.greaterThan(0.01), () => {
          const broken = smoothstep(0.42, 0.68, this.shattered(p)).toVar(), set = this.joints(p, n, foot, this.whole ? w.mul(0.2) : w, open, tint);
          // one or two clefts from the shoulder to the foot, where it is a wall: down a slope that one can walk up they are gullies, and those the survey has
          const wall = smoothstep(0.72, 0.54, n.y).toVar();
          // (half of the light at most: beside the shade it lies in, more was ink; each going its own way, or they were strokes of one brush; and no wider than a chimney one climbs in: eleven meters of black were slashes of ink on every great wall from a kilometer off)
          set(new THREE.Vector3(0.74, 0.12, 0.66), new THREE.Vector3(-0.1, 0.99, -0.07), 230, 6, wall.mul(0.55), 5.3, { lip: grad, much: scanned ? 0 : 0.7, sway: 1 });
          const one = set(new THREE.Vector3(0.80, 0.22, 0.56), new THREE.Vector3(-0.18, 0.97, -0.13), 88, 3.4, wall.mul(0.55), 1.3, { lip: grad, much: scanned ? 0 : 0.36, sway: 1.1 }).toVar();
          const two = set(new THREE.Vector3(-0.55, 0.30, 0.78), new THREE.Vector3(0.17, 0.95, -0.25), 120, 3.6, wall.mul(0.55), 7.9, { lip: grad, much: scanned ? 0 : 0.45, sway: 1 }).toVar();
          const big = smoothstep(26, 9, foot.mul(12)).toVar(); // (what is under a dozen pixels wide fades into the slab)
          // (those that run across end at the steep ones, and go on a little higher or lower beyond: drawn through they were wires hung over the mountain)
          const slab = one.mul(5.3).add(two.mul(3.1)).toVar(), three = set(new THREE.Vector3(0.30, 0.93, -0.20), new THREE.Vector3(0.9, -0.25, 0.35), 34, 1.1, broken.mul(0.75).mul(big), 4.1, { by: slab }).toVar();
          grad.addAssign(vec3(one.sub(0.5), three.sub(0.5).mul(0.5).mul(broken).mul(big), two.sub(0.5)).mul(0.34).mul(w));
          tint.mulAssign(one.mul(0.55).add(two.mul(0.45)).sub(0.5).mul(0.42).mul(w).add(1));
          // it breaks along planes. A survey from the air rounds them off into folds: here each piece has one flat face again, and meets the next at an edge
          const chaos = (q: N) => fract(sin(q.mul(12.9898)).mul(43758.5453)), own = chaos(slab.mul(9.7).add(floor(dot(p, vec3(0.30, 0.93, -0.20)).div(70).add(slab)).mul(3.3))).toVar(), SIDE = 0.42;
          const lies = (a: N, by: N) => floor(a.div(SIDE).add(by)).add(0.5).sub(by).mul(SIDE), turn = lies(atan(n.z, n.x), own).toVar(), rise = lies(asin(n.y.clamp(-0.99, 0.99)), fract(own.mul(7.3))).toVar();
          const face_ = vec3(cos(turn).mul(cos(rise)), sin(rise), sin(turn).mul(cos(rise)));
          grad.addAssign(n.sub(face_).mul(smoothstep(0.93, 0.8, n.y)).mul(0.85).mul(w));
        });
        // and it weathers in patches, from as large as a house to a quarter of the wall: gray where it has stood in the rain since the ice left, pale where a sheet has come off since. Each has an edge.
        // (In photographs of Yosemite the old skin is a quarter to a third darker, and holds rather more than half of a wall; drawn in one tone the walls were plaster)
        // (on a slope that leans back the picture from above has them, where they truly are)
        const skin = on.mul(face).mul(smoothstep(0.62, 0.38, n.y)).toVar();
        If(skin.greaterThan(0.01), () => {
          const east = smoothstep(0.35, 0.65, abs(dot(normalize(vec2(n.x, n.z).add(vec2(1e-4, 0))), vec2(0.83, 0.56)))).toVar(), a = dot(p.xz, vec2(0.83, 0.56)).toVar(), b = dot(p.xz, vec2(-0.56, 0.83)).toVar();
          const lies = (size: number, k: number) => mix(smoothNoise(vec2(a.div(size), p.y.div(size * 1.7)).add(k)), smoothNoise(vec2(b.div(size), p.y.div(size * 1.7)).add(k + 0.43)), east);
          const at = lies(1150, 0.21).r.mul(0.6).add(lies(330, 0.67).g.mul(0.3)).add(lies(71, 0.09).b.mul(0.1)).toVar(), edge = foot.mul(0.002).add(0.012).toVar();
          const old = smoothstep(edge.negate(), edge, at.sub(0.475)).toVar(), lost = smoothstep(edge.negate(), edge, at.sub(0.40).negate()).toVar();
          tint.mulAssign(mix(vec3(1), mix(vec3(1.03), vec3(0.72, 0.73, 0.76), old).mul(mix(vec3(1), vec3(1.13, 1.09, 1.03), lost)), skin));
        });
      }
      // what runs along its own normal turns nothing, and what has turned a lot is not turned as much again
      grad.subAssign(n.mul(dot(grad, n)));
      grad.divAssign(max(dot(grad, grad).mul(0.12).add(1), 1));
    });
    return { tint, grad, open: open.clamp(0.12, 1), mass };
  }
}

/** The noise laid the way the ground falls and drawn out along it, as slides, gullies and what grows between them are: a look `size` metres wide and four times as long. `n`: how the slope faces, on the whole. */
export function downhill(xz: N, n: N): (size: number, by: number) => N {
  // one of eight even or eight odd directions, each changed only while it does not show, as in terrain.ts `crags`
  const S = 16, turn = atan(n.z, n.x).div(Math.PI * 2).mul(S).toVar(), even = floor(turn.mul(0.5).add(0.5)).mul(2).toVar(), odd = floor(turn.mul(0.5)).mul(2).add(1).toVar(), w = smoothstep(0.2, 0.8, abs(turn.sub(even))).toVar();
  const way = (k: N) => { const a = k.mul((Math.PI * 2) / S), c = cos(a), q = sin(a); return vec2(dot(xz, vec2(q, c.negate())), dot(xz, vec2(c, q)).mul(0.25)).toVar(); };
  const a = way(even), b = way(odd);
  return (size, by) => mix(texture(noiseTexture(), a.div(size).add(even.mul(0.37).add(by))), texture(noiseTexture(), b.div(size).add(odd.mul(0.37).add(by))), w);
}

/** Snow in patches. A satellite's cell that is half snow comes out grey, and a mountainside of them wears a film of milk. But snow lies or it does not:
 *  the same share of the ground is given to it here, in the gullies and on the ledges first, with an edge. `seen` is the cell's colour, `steep` how much
 *  steeper this very spot is than the slope, `stands` which way it faces, 1 for level, `gully` how far it lies in a hollow. Gives how much of the pixel is snow, and the ground without any. */
export function patches(doc: SnowDoc, p: N, seen: N, steep: N, stands: N, gully: N, foot: N, on: N, down?: (size: number, by: number) => N): { snow: N; bare: N } {
  const grey = vec3(...doc.bare), dark = grey.dot(vec3(0.3, 0.6, 0.1)), light = seen.dot(vec3(0.3, 0.6, 0.1)).toVar();
  // (what is bright and has a hue is pale rock or straw)
  const hue = max(max(seen.r, seen.g), seen.b).sub(min(min(seen.r, seen.g), seen.b)).div(max(light, 0.01)), here = on.mul(smoothstep(doc.low, doc.low + 160, p.y)).mul(smoothstep(0.42, 0.22, hue)).toVar();
  // a face with snow in it is bluer than its rock by as much as there is snow, and one that is merely pale is not
  if (doc.warm) here.mulAssign(smoothstep(0.015, 0.075, seen.b.mul(doc.warm).sub(seen.r).div(doc.white[2] * doc.warm - doc.white[0])));
  const snow = float(0).toVar(), bare = vec3(seen).toVar();
  If(here.greaterThan(0.004), () => { // (most of what one sees lies under the snow line or has a hue)
    // (on a wall over some 55 degrees none stays but in the gullies and on the ledges, half of it at the most, however white the cells there run together)
    const sheer = smoothstep(0.68, 0.52, stands).toVar(), share = light.sub(dark).div(float(doc.full).sub(dark)).clamp(0, 1).mul(here).mul(sheer.mul(-0.45).add(1)).toVar();
    const n = (size: number, by: number) => (texture(noiseTexture(), p.xz.add(p.y.mul(0.6)).div(size).add(by)) as N);
    const at = n(410, 0.13).r.sub(0.5).mul(down ? 0.4 : 0.7).add((down ?? n)(97, 0.41).g.sub(0.5).mul(0.6)).add(n(23, 0.77).b.sub(0.5).mul(0.3)).add(steep.mul(1.3)).add(smoothstep(0.7, 0.42, stands)).sub(sheer.mul(0.5)).sub(gully.mul(1.2)).add(0.46).clamp(0.04, 0.96).toVar();
    const soft = smoothstep(8, 60, foot).mul(0.16).add(0.03);
    snow.assign(smoothstep(soft.negate(), soft, share.sub(at)).mul(step(0.01, share)));
    bare.assign(mix(seen, grey.mul(texture(noiseTexture(), p.xz.add(p.y.mul(vec2(0.8, -0.6))).div(173)).g.mul(0.5).add(0.75)), smoothstep(0, 0.35, share)));
  });
  return { snow, bare };
}

/** Grass and heath on a mountain wall. A satellite's cell that is half of each comes out a greyish green, and its cells run into one another like wet paint. But a
 *  spot is rock or it is green: the green is given to the ledges, the gullies and what leans back, with an edge, and the rock beside it gets its own grey again. `steep`, `stands`, `gully` and
 *  `foot` as in `patches`. */
export function turf(p: N, seen: N, steep: N, stands: N, gully: N, foot: N, on: N, down?: (size: number, by: number) => N): N {
  const light = seen.dot(vec3(0.3, 0.6, 0.1)).max(1e-3).toVar(), share = smoothstep(-0.04, 0.34, seen.g.sub(seen.r.mul(0.45).add(seen.b.mul(0.55))).div(light)).toVar();
  const n = (size: number, by: number) => (texture(noiseTexture(), p.xz.add(p.y.mul(vec2(0.55, -0.6))).div(size).add(by)) as N);
  const much = smoothstep(0.02, 0.2, share).mul(smoothstep(1.0, 0.9, share.mul(0.9))).mul(on).toVar(), out = vec3(seen).toVar();
  If(much.greaterThan(0.004), () => {
    // (a hillside seen as green all over has no bare spots strewn over it, all as large and as far apart as the peaks of a noise: there the rock looks out where it is too steep for turf, in long
    // streaks down the wall, many here and few there)
    const full = smoothstep(0.72, 0.92, share).toVar(), fine = n(17, 0.59).b.sub(0.5).mul(0.26).add(n(5.3, 0.83).g.sub(0.5).mul(0.16)).toVar();
    const spots = n(173, 0.31).g.sub(0.5).mul(0.85).add(n(57, 0.17).r.sub(0.5).mul(0.8)).add(smoothstep(0.72, 0.45, stands).mul(0.45));
    const run = down ?? n, streaks = run(130, 0.31).g.sub(0.5).mul(0.9).add(run(37, 0.17).r.sub(0.5).mul(0.6)).add(n(390, 0.71).b.sub(0.5).mul(0.6)).add(smoothstep(0.74, 0.40, stands).mul(1.05)).sub(0.06);
    const at = mix(spots, streaks, full).add(fine).add(steep.mul(1.5)).sub(gully.mul(0.8)).add(0.36).clamp(0.05, 0.95).toVar();
    const soft = smoothstep(1, 24, foot).mul(0.15).add(0.03), grows = smoothstep(soft.negate(), soft, share.sub(at)).toVar();
    // both keep the light the cell had, and together its hue
    const rock = vec3(1.07, 1.0, 0.93).mul(max(light, full.mul(0.085))), dry = smoothstep(0.86, 1.0, seen.r.div(seen.g.max(1e-3))), grass = mix(seen, seen.mul(mix(vec3(0.91, 1.06, 0.68), vec3(0.88, 0.95, 0.98), dry)), 0.7).mul(0.74); // (withered heath is brown, and not a yellower green)
    out.assign(mix(seen, mix(mix(seen, rock, 0.75).mul(1.06), grass, grows), much));
  });
  return out;
}

/** Glades in a mountain wood, and the trees that stand about in the open ground beside it. From above, a cell that is half spruce and half scree comes out as something between them, and a
 *  mountain's foot of such cells is one dull cloth, which the air before it makes one blue. But a spot has trees or it has none: as much of a cell is given to meadow and scree as its
 *  light tells, down the gullies first, where avalanches keep trees from standing, and the rest is as dark as spruces are. Both together keep the light the cell had.
 *  `where` says how far all this holds, `was` is the cell as it was seen, `among` 1 where it was taken for open ground among woods and 0 for wood, `gully` and `foot` as in `patches`. Gives how much of the pixel is open,
 *  how much of that still has its snow, the open ground's colour and the wood's. */
export function glades(p: N, seen: N, was: N, among: N, gully: N, foot: N, where: N, down: (size: number, by: number) => N, snow: SnowDoc | null): { opens: N; snow: N; ground: N; wood: N } {
  const light = seen.dot(vec3(0.3, 0.6, 0.1)).max(1e-3).toVar(), on = where.mul(smoothstep(0.24, 0.17, light)).toVar(), // (what is lighter is snow already)
     green = was.g.div(max(was.r, 0.002)).toVar();
  const wide = float(among).toVar(), white = float(0).toVar(), floor_ = vec3(seen).toVar(), trees = vec3(seen).toVar();
  If(on.greaterThan(0.004), () => {
    // (leaves are lighter than needles, and greener: a closed beechwood is no wood with holes. And a green pasture is darker than dry grass and stones, and no less open)
    const closed = smoothstep(1.3, 1.6, green).mul(0.010).add(0.016).min(light).toVar(), lush = smoothstep(1.1, 1.3, green).mul(among).toVar(), full = mix(float(0.127), max(light, 0.05), lush).toVar();
    const share = light.sub(closed).div(full.sub(closed).max(0.01)).clamp(0, 1).toVar();
    const n = (size: number, by: number) => (texture(noiseTexture(), p.xz.add(p.y.mul(vec2(0.55, -0.6))).div(size).add(by)) as N);
    const kind = n(390, 0.71).toVar(), at = n(730, 0.23).r.sub(0.5).mul(0.4).add(down(170, 0.57).g.sub(0.5).mul(0.7)).add(down(47, 0.11).b.sub(0.5).mul(0.3)).sub(gully).toVar();
    // (evened out, so that a tenth of the wood is open where a tenth should be; and a wood thins out toward its edge)
    const even = smoothstep(-0.4, 0.4, at).clamp(0.01, 0.98), soft = smoothstep(4, 60, foot).mul(0.2).add(0.11), opens = smoothstep(soft.negate(), soft, share.sub(even)).mul(smoothstep(0, 0.05, share)).toVar();
    const ground = mix(mix(vec3(0.70, 0.76, 0.46), vec3(0.93, 0.93, 0.87), smoothstep(0.35, 0.65, kind.g)).mul(kind.b.mul(0.5).add(0.75)).mul(0.127), seen, lush);
    const lies = snow ? smoothstep(snow.low, snow.low + 700, p.y).mul(smoothstep(0.1, 0.35, gully.add(kind.r.sub(0.5).mul(0.5)))) : float(0);
    const wood = mix(seen, was.mul(vec3(0.9, 1.05, 0.9)), among).toVar();
    wide.assign(mix(among, opens, on));
    white.assign(lies.mul(on));
    floor_.assign(mix(seen, ground, on));
    trees.assign(mix(seen, wood.mul(closed.div(wood.dot(vec3(0.3, 0.6, 0.1)).max(1e-3))), on));
  });
  return { opens: wide, snow: white, ground: floor_, wood: trees };
}

/** How much scrub stands on open ground too far off for plants of their own, in shares of the squares below that have a bush: on scrub, on soil and
 *  gravel, on rock, on grass. */
const SCRUBBY: Record<string, readonly [number, number, number, number]> = {
  desert: [0.95, 0.75, 0.75, 0.6], mediterranean: [0.95, 0.45, 0.4, 0.2], steppe: [0.95, 0.2, 0.2, 0.25], alpine: [0.6, 0.12, 0.12, 0.05], heath: [0.7, 0.15, 0.1, 0.05], boreal: [0.7, 0.2, 0.15, 0.08],
  temperate: [0.8, 0.2, 0.15, 0.05], tropic: [0.9, 0.4, 0.3, 0.1],
};
/** a square's side in metres, what of 5.2 m of a bush's breadth it has, its colour, and the share of the ground they cover where every square has one */
const STANDS: Record<string, readonly [number, number, readonly [number, number, number], number]> = { steppe: [1.8, 0.56, [0.128, 0.137, 0.103], 0.26] };
const LOOSE = [5.2, 1, [0.052, 0.062, 0.030], 0.075] as const;

/** The brush of a place as it looks from far off: as broad, as close and of the colour its own kinds are (photocopy/flora.py), so that a plain of sagebrush stays one to the horizon. */
interface Looks { /** the share of the bushes grass has elsewhere that this place's grass has: next to none where it is grazed or cut */ grazed?: number; square: number; broad: number; colour: readonly [number, number, number]; cover: number }
/** `now`: the same as numbers a shader reads, which may still change. */
export interface Brush extends Looks { bare?: boolean; now: Record<'square' | 'broad' | 'cover' | 'grazed', { value: number } & N> & { colour: N } }
function living(b: Looks): Brush {
  const now = { square: uniform(0), broad: uniform(0), cover: uniform(0), grazed: uniform(0), colour: uniform(new THREE.Vector3()) };
  return live({ ...b, now }, b);
}
function live(b: Brush, { square, broad, cover, grazed = 1, colour }: Looks): Brush {
  Object.assign(b, { square, broad, cover, grazed, colour });
  for (const [k, v] of Object.entries({ square, broad, cover, grazed })) b.now[k as 'square'].value = v;
  b.now.colour.value.set(...colour);
  return b;
}
export function brushOf(climate: string, bushes: PlantsDoc['bushes'] = []): Looks {
  const [square, broad, colour, cover] = STANDS[climate] ?? LOOSE, sum = [0, 0, 0];
  let all = 0, wide = 0, much = 0, meadow = 0, rough = 0;
  for (const b of bushes) {
    if (b.h[1] < 0.45 || b.wet) continue;
    const r = 0.225 * (b.h[0] + b.h[1]) * (b.wide ?? 1), per = Math.max(b.per[10] ?? 0, b.per[0] ?? 0), w = per * r * r;
    meadow += (b.per[1] ?? 0) * r * r; rough += (b.per[10] ?? 0) * r * r;
    all += w; wide += w * r; much += w * 1.9; b.leaf.forEach((v, i) => { sum[i] += w * v; });
  }
  const grazed = rough > 0 ? Math.min(1, (8 * meadow) / rough) : 1;
  if (all < 1e-3) return { square, broad, colour, cover };
  // (between its leaves a bush is dark: it is less bright than they are; the open, gray ones of dry country least)
  const dry = climate === 'desert' || climate === 'steppe', own = sum.map((v, i) => (v / all) * (dry ? [0.96, 0.88, 0.90][i] : 0.72)), open = ['desert', 'steppe', 'mediterranean', 'tropic'].includes(climate);
  if (!open) return { square, broad, colour: colour.map((v, i) => (v + own[i]) / 2) as unknown as Brush['colour'], cover, grazed };
  const size = Math.min(1.1, Math.max(0.42, (wide / all) * 1.35)), full = Math.min(0.28, Math.max(0.14, much));
  return { square: size * Math.sqrt(2.6 / full), broad: size, colour: own as unknown as Brush['colour'], cover: full, grazed };
}

/** Bushes on a far hillside, thousands of them: one to a square of ground, or none. Each is a ball, met by the line of sight and by the sun's, so they
 *  stand up from the slope and throw shade on it for the price of a few sums; what is large enough to be seen as a ball is ragged with tufts and gaps. `kind` is the ground's (photocopy/surface.py), `green` how green it was seen.
 *  Gives the colour to multiply the ground's by, a normal, how much of a pixel is bush, and how light or dark a part of it this is. */
export function scrub(climate: string, brush: Brush, sun: N, p: N, n: N, eye: N, foot: N, kind: N, green: N, much: N): { tint: N; n: N; on: N; lit: N } {
  // (told, not written into the shader, which would be another one in each place: lets.ts `counted`)
  const [bush, soil, rock, grass] = (SCRUBBY[climate] ?? SCRUBBY.temperate).map((v) => uniform(v) as N), { square: SQUARE, broad, cover, grazed } = brush.now, bare = brush.bare, is = (k: number) => step(abs(kind.sub(k)), 0.5);
  const dry = climate === 'desert'; // there a slope of broken rock keeps water that a bare flat loses, and is the greener of the two
  const tint = vec3(1).toVar(), out = vec3(n).toVar(), on = float(0).toVar(), lit = float(1).toVar();
  // (level gravel is a river's bar or a beach: every flood clears it)
  const flushed = smoothstep(0.97, 0.90, n.y).mul(0.85).add(0.15);
  const share = is(10).mul(bush).add(is(0).add(is(7).mul(flushed)).mul(soil)).add(is(6).mul(bare ? 0.03 : rock)).add(is(1).mul(grass).mul(mix(max(grazed, 0.4), grazed, smoothstep(0.86, 0.95, n.y)))).mul(smoothstep(0.25, 0.6, n.y)).mul(mix(float(0.55), float(1.25), green)).mul(dry ? smoothstep(0.97, 0.84, n.y).mul(0.75).add(0.65) : 1).mul(much).toVar();
  // (and its bushes are darker: cliffrose and oak among the boulders, where the flat has saltbush)
  const broken = dry ? smoothstep(0.97, 0.84, n.y).toVar() : float(0);
  If(share.greaterThan(0.01), () => {
    const sight = normalize(p.sub(eye)).toVar(), lean = n.xz.div(max(n.y, 0.2)).negate().toVar(); // how much the ground rises to x and to z
    // what stands before this point stands nearer the eye
    const q = p.xz.sub(normalize(sight.xz.add(1e-5)).mul(SQUARE.mul(0.3))).div(SQUARE).sub(0.5).toVar(), i0 = floor(q).toVar();
    const down = dot(sight, n).negate().clamp(0.02, 1).toVar();
    // Looked at along the ground a bush would stand before squares farther behind it than are asked here, and lose its head: a flat dark
    // patch would be left. There they are drawn as a crowd only.
    const whole = smoothstep(0.13, 0.28, down).toVar();
    const best = float(0).toVar(), shade = float(0).toVar(), of = vec4(0, 0, 0, 1).toVar(), across = normalize(vec3(sight.z.negate(), 0, sight.x)).toVar();
    // they gather in some places and leave others bare, in clumps and in drifts: that is what is left of them from miles off
    const drift = texture(noiseTexture(), p.xz.div(61)).r.mul(0.45).add(texture(noiseTexture(), p.xz.div(19).add(0.31)).g.mul(0.3)).add(texture(noiseTexture(), p.xz.div(370).add(0.67)).b.mul(0.35)).toVar();
    const thick = share.mul(dry ? smoothstep(0.38, 0.68, drift).mul(2.1).add(0.05) : smoothstep(0.32, 0.76, drift).mul(1.75).add(0.08)).clamp(0, 1).toVar();
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const c = i0.add(vec2(a, b)).toVar(), h = fract(sin(vec4(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)), dot(c, vec2(419.2, 371.9)), dot(c, vec2(57.3, 213.1)))).mul(43758.5)).toVar();
      // (some stand together, large ones among small, and between such groups are a few small ones or none: evenly strewn they were a printed cloth)
      const group = sin(c.x.mul(0.93).add(sin(c.y.mul(0.53)).mul(2.1))).mul(sin(c.y.mul(0.79).add(sin(c.x.mul(0.41)).mul(1.9)))).mul(0.5).add(0.5).toVar();
      const r = h.w.pow(3).mul(1.7).add(dry ? 0.32 : 0.42).mul(group.mul(0.9).add(0.6)).mul(broad).min(SQUARE.mul(0.62)).toVar(), at = c.add(0.5).add(h.xy.sub(0.5).mul(0.9)).mul(SQUARE).sub(p.xz).toVar();
      const m = vec3(at.x, dot(at, lean).add(r.mul(0.6)), at.y).toVar(), here = step(h.z, thick.mul(group.mul(1.7).add(0.12))).toVar();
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
      best.mulAssign(mix(float(1), smoothstep(0.0, 0.10, length(at).oneMinus().sub(tufts.g.sub(0.28).mul(0.7)).add(0.12)), fine));
      lit.assign(mix(float(1), tufts.r.sub(0.5).mul(2.2).add(tufts.b.sub(0.5).mul(1.2)).add(at.y.mul(0.35)).add(1).clamp(0.25, 1.9), fine));
    });
    if (dry) lit.mulAssign(broken.mul(-0.2).add(1));
    best.mulAssign(whole);
    shade.mulAssign(whole);
    // from low down they stand one behind another, and hide the ground between them long before each can be told from the next
    const crowd = exp(thick.mul(cover).mul(down.mul(down).oneMinus().sqrt().div(down).mul(0.6).add(1)).negate()).oneMinus();
    const many = crowd.mul(max(smoothstep(0.3, 1.2, foot.div(SQUARE)), whole.oneMinus().mul(texture(noiseTexture(), p.xz.div(17)).g.mul(0.9).add(0.05)))).toVar();
    on.assign(max(best, many));
    // of a crowd one sees the lit tops as much as the sides turned this way
    out.assign(normalize(mix(out, n.sub(sight.mul(0.25)), many.div(max(on, 1e-3)).mul(0.8))));
    // the ground was seen from above with its bushes on it: without them it is as much lighter
    const covered = thick.mul(cover).toVar();
    tint.assign(vec3(float(1).add(covered.mul(0.8))).mul(shade.mul(0.45).oneMinus()));
  });
  return { tint, n: out, on, lit };
}

/** The blocks of a slope of fallen rock (photocopy/talus.py), too far off to be stones of their own (rocks.ts): one to a square of ground, of two sizes, met by
 *  the line of sight and by the sun's as the bushes are, but with flat faces. `much` is how much of the ground is such rock. */
export function scree(sun: N, p: N, n: N, eye: N, foot: N, much: N): { tint: N; n: N; on: N } {
  const tint = vec3(1).toVar(), out = vec3(n).toVar(), on = float(0).toVar();
  If(much.greaterThan(0.02), () => {
    const sight = normalize(p.sub(eye)).toVar(), lean = n.xz.div(max(n.y, 0.3)).negate().toVar(), shade = float(0).toVar(), tone = float(1).toVar();
    // the small ones lie in heaps with grit and earth between; the great ones are few, in trains below where they broke off
    const heaped = smoothstep(0.38, 0.62, texture(noiseTexture(), p.xz.div(47)).r.mul(0.65).add(texture(noiseTexture(), p.zx.div(13)).g.mul(0.35))).mul(0.95).add(0.12).toVar();
    for (const [side, share, salt] of [[2.3, 0.86, 0], [7.4, 0.42, 17]] as const) {
      const clear = smoothstep(side * 0.55, side * 0.22, foot).toVar();
      If(clear.greaterThan(0.01), () => {
        const q = p.xz.sub(normalize(sight.xz.add(1e-5)).mul(side * 0.28)).div(side).sub(0.5).toVar(), i0 = floor(q).toVar();
        const thick = much.mul(share).mul(salt ? texture(noiseTexture(), p.xz.div(83)).g.mul(1.7) : heaped).clamp(0, 1).toVar();
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const c = i0.add(vec2(a + salt, b)).toVar(), h = fract(sin(vec4(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)), dot(c, vec2(419.2, 371.9)), dot(c, vec2(57.3, 213.1)))).mul(43758.5)).toVar();
          const r = h.w.mul(h.w).mul(0.34).add(0.2).mul(side).toVar(), at = c.sub(vec2(salt, 0)).add(0.5).add(h.xy.sub(0.5).mul(0.62)).mul(side).sub(p.xz).toVar();
          const m = vec3(at.x, dot(at, lean).add(r.mul(0.35)), at.y).toVar(), here = step(h.z, thick).toVar(), near = m.sub(sight.mul(dot(m, sight))).toVar();
          // no two of them have the same corners
          const turn = h.x.mul(6.283), bent = sin(near.x.sub(near.z).add(near.y.mul(1.7)).div(r).mul(2.3).add(turn)).mul(0.16).add(0.92);
          const seen = smoothstep(r.add(foot.mul(0.5)), max(r.sub(foot.mul(0.5)), 0), length(near).div(bent)).mul(here).mul(clear).toVar();
          If(seen.greaterThan(on), () => {
            on.assign(seen);
            tone.assign(h.y.mul(0.5).add(0.86));
            const f = near.negate().div(r).sub(sight.mul(0.6)).add(vec3(0, 0.3, 0)).add(h.xyz.sub(0.5).mul(0.5)).toVar();
            out.assign(normalize(floor(f.mul(1.7).add(h.yzx)).add(0.5).sub(h.yzx).add(f.mul(0.5))));
          });
          shade.assign(max(shade, smoothstep(r.add(foot.mul(0.5)), max(r.mul(0.8).sub(foot.mul(0.5)), 0), length(m.sub(sun.mul(dot(m, sun))))).mul(here).mul(clear).mul(step(r.mul(0.25), dot(m, sun)))));
        }
      });
    }
    // the cracks between them are dark, and what is seen from above is both
    tint.assign(vec3(mix(float(1.1).sub(shade.mul(0.62)), tone, on)));
  });
  return { tint, n: out, on };
}

/** Bare rock that lies level enough to walk on, seen from too far for its own texture: averaged, that is a beach. What says rock from there are the edges its beds end in, one over the next up the slope, the two
 *  ways it is parted, open here and healed there, and the grey it weathers to, which rain and feet take off again. `foot` is a pixel on the ground, `tilt` which way the ground falls. All of it comes to 1 on the whole. */
export function slabs(p: N, n: N, foot: N, on: N): { tint: N; tilt: N; open: N } {
  const tint = vec3(1).toVar(), tilt = vec3(0).toVar(), open = float(1).toVar();
  If(on.greaterThan(0.01), () => {
    const a = texture(noiseTexture(), p.xz.div(23)).rgb.toVar(), b = texture(noiseTexture(), p.xz.div(5.3).add(0.41)).rgb.toVar(), c = texture(noiseTexture(), p.zx.div(71).add(0.17)).rgb.toVar();
    const shade = float(0).toVar(), fall = n.xz.div(max(n.y, 0.3)).toVar(), steep = length(fall).toVar();
    // the beds: one ends some way up the slope, and there is a step down to the next
    for (const [thick, wander, much] of [[0.55, 1.5, 1], [2.1, 2.6, 0.8]] as const) {
      const at = p.y.add(a.r.sub(0.5).mul(wander)).add(b.r.sub(0.5).mul(wander * 0.3)).div(thick).toVar(), wide = foot.mul(steep.add(0.04)).div(thick).toVar();
      const f = fract(at).toVar(), clear = smoothstep(0.5, 0.12, wide).mul(smoothstep(0.03, 0.12, steep)).mul(much).mul(smoothstep(0.34, 0.52, mix(a.b, b.b, thick > 1 ? 0.2 : 0.6))).toVar();
      const riser = smoothstep(0.26, 0.12, f).mul(smoothstep(0, wide.add(0.04), f)).mul(clear).toVar(); // (its foot is in the shade of what lies on it)
      shade.addAssign(riser.mul(0.42).sub(clear.mul(0.42 * 0.17)));
      tilt.addAssign(vec3(fall.x, 0, fall.y).div(max(steep, 0.05)).mul(riser.mul(0.75)));
    }
    // the joints: two sets, each running its own way right across the beds
    for (const [x, z, apart, far] of [[0.87, 0.49, 2.9, 0], [-0.42, 0.91, 4.3, 0.37]] as const) {
      const q = p.x.mul(x).add(p.z.mul(z)).add(a.g.sub(0.5).mul(3.4)).add(b.g.sub(0.5).mul(0.9)).div(apart).add(far).toVar(), line = floor(q), off = abs(fract(q).sub(0.5)).mul(apart).toVar();
      const gape = fract(sin(line.mul(91.7).add(far * 50)).mul(4375.5)).mul(0.16).add(0.05).mul(smoothstep(0.36, 0.6, texture(noiseTexture(), p.zx.div(13).add(line.mul(0.37))).b)).toVar();
      shade.addAssign(smoothstep(gape.add(foot.mul(0.7)), gape.mul(0.4), off).mul(gape.div(gape.add(foot.mul(0.7)).add(0.01))).mul(0.55)); // (one thinner than a pixel is as much fainter)
    }
    // old faces are grey with lichen, and pale where something came off or water runs
    const old = smoothstep(0.38, 0.58, a.b.mul(0.45).add(b.b.mul(0.3)).add(c.b.mul(0.25))).toVar();
    tint.assign(mix(vec3(1), mix(vec3(1.16, 1.13, 1.09), vec3(0.80, 0.82, 0.84), old).mul(b.g.sub(0.5).mul(0.3).add(1)).mul(float(1).sub(shade.clamp(-0.1, 0.72))), on));
    tilt.mulAssign(on);
    open.assign(mix(float(1), float(1).sub(shade.clamp(0, 0.6)), on));
  });
  return { tint, tilt, open };
}
