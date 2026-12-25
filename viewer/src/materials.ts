// Surfaces out of the library (photocopy/library/<kind>/, docs/photocopy/MATERIALS.md): each a few squares that repeat, one for every size of
// thing in them. All that a world uses lie in two array textures, colour and relief, so a shader binds two however many there are.
import * as THREE from 'three/webgpu';
import { Break, If, Loop, float, int, max, min, smoothstep, texture, uniform, uniformArray, vec2 } from './nodes';
import type { Source } from './load';
import { chance, dice } from './pick';
import { aside, before, later, once } from './aside';
import { SIDE } from './surface-sums';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

interface Pictures { colour: string; relief: string }
/** A layer: one known beforehand, or two that are alike in all but their pictures, the second number being the one to show. */
export type Layer = N | readonly [number, N];
/** The number of a layer as the shader is told it, not as it is written there: it is another one in each place, and a shader that differs by one numeral has to be made anew
 *  (lets.ts `counted`). Without it a town that nobody made ahead (ahead.ts) had to wait for its largest shaders. */
const layers = new Map<number, N>(), numbered = (i: number): N => { let n = layers.get(i); if (!n) layers.set(i, (n = uniform(i, 'int'))); return n; };
const shown = (l: Layer): N => (Array.isArray(l) ? l[1].add(0.5).toInt() : typeof l === 'number' ? numbered(l) : int(l));

export interface Surface {
  id: string;
  /** usual colour, linear; the pictures hold shares of it */
  colour: [number, number, number];
  rough: number;
  /** how far its colour wanders from place to place, one way and the other: a logarithm for each of red, green and blue */
  stain?: [number, number, number];
  /** looks the same whichever way up it lies: no beds, no grain that runs level */
  turns?: boolean;
  /** loose ground: whether its stones have the colour of the rock near by */
  follows?: 'rock' | 'own';
  /** coarsest first. `depth` is metres from the lowest to the highest point, `level` where between them the face itself lies */
  /** `other` is a second square as wide and as deep, for a wall not to be made of one */
  sizes: { metres: number; depth: number; level?: number; files: Pictures; other?: Pictures }[];
}


const called = (f: Pictures, tall: number): string => `surface ${f.colour} ${f.relief} ${tall}`;
async function square(src: Source, f: Pictures, tall: number, soon = false): Promise<{ colour: ArrayLike<number>; relief: ArrayLike<number> }> {
  const [colour, relief] = await Promise.all([src.sealed(f.colour), src.sealed(f.relief)]);
  return aside('surface', { colour, relief, tall }, [], soon ? 0 : undefined);
}
/** Open these before the world that uses them is there. */
export function squaresAhead(src: Source, list: Surface[]): void {
  for (const { sizes } of list) for (const z of sizes) for (const f of [z.files, z.other]) if (f) before(called(f, z.depth / z.metres), () => square(src, f, z.depth / z.metres));
}

/** The two arrays, and what each layer is. A layer is one size of one surface; `at(surface)` says which is its first. */
let made = 0;
export class Surfaces {
  readonly id = ++made;
  colour!: THREE.DataArrayTexture;
  /** red and green the slope along and up the picture, blue the height, alpha how much lower or higher than what is round it */
  relief!: THREE.DataArrayTexture;
  /** once its pictures are in */
  there: Promise<void> = Promise.resolve();
  /** each layer's relief on the page, as soon as that one is in: a wall is given its shape by the broadest of them, long before the rest are open */
  private shapes: Promise<Uint8Array>[] = [];
  shape(layer: number): Promise<Uint8Array> { return this.shapes[layer]; }
  /** which of them the feet of houses on a slope are built of */
  footing?: string;
  readonly metres: number[] = [];
  readonly depth: number[] = [];
  readonly level: number[] = [];
  readonly rough: number[] = [];
  /** for a layer that has a second, which that is */
  readonly second = new Map<number, number>();
  private readonly first = new Map<string, number>();

  /** `steep` is the slope that the full swing of a tilt stands for. */
  constructor(readonly list: Surface[], readonly steep = 2) {}

  at(id: string): number { return this.first.get(id) ?? -1; }

  /** The same for a shader that asks for a surface whether it is here or not: which layer is its first (-9: none) and how many it has, told and not written (`numbered`). */
  asked(id: string): { one: N; many: N } {
    const known = this.told.get(id);
    if (known) return known;
    const one = this.at(id), it = { one: uniform(one < 0 ? -9 : one, 'int'), many: uniform(this.list.find((q) => q.id === id)?.sizes.length ?? 0, 'int') };
    this.told.set(id, it);
    return it;
  }
  private readonly told = new Map<string, { one: N; many: N }>();
  private readonly facts = new Map<number[], Map<number, N>>();

  /** At once, for shaders to be written with. Until its pictures are in, each is one texel of the usual colour that lies flat, which is what they all are from high above
   *  (aside.ts `later`): there is a world to see seconds before a town's thirty are open. `soon`: the one whose broadest squares are waited for (`shape`). */
  static load(src: Source, list: Surface[], steep = 2, soon?: string): Surfaces {
    const s = new Surfaces(list, steep), all = list.flatMap((q) => { s.first.set(q.id, s.metres.length); return q.sizes.map((z) => { s.metres.push(z.metres); s.depth.push(z.depth); s.level.push(z.level ?? 0.5); s.rough.push(q.rough); return z.files; }); });
    // the seconds come last: other parts of a world count the layers by the list
    list.flatMap((q) => q.sizes).forEach((z, i) => { if (!z.other) return; s.second.set(i, all.length); all.push(z.other); for (const of of [s.metres, s.depth, s.level, s.rough]) of.push(of[i]); });
    const n = all.length, C = new Uint8Array(SIDE * SIDE * 4 * n), R = new Uint8Array(SIDE * SIDE * 4 * n);
    s.colour = array(new Uint8Array(4 * n).fill(128), n, 1);
    s.relief = array(Uint8Array.from({ length: 4 * n }, (_, i) => (i % 4 === 2 ? Math.round(s.level[i >> 2] * 255) : 128)), n, 1);
    const early = soon === undefined ? -1 : s.at(soon);
    s.shapes = all.map(async (f, i) => {
      const tall = s.depth[i] / s.metres[i], got = await once(called(f, tall), () => square(src, f, tall, i === early || (early >= 0 && i === s.second.get(early)))), o = i * SIDE * SIDE * 4;
      C.set(got.colour, o);
      R.set(got.relief, o);
      return R.subarray(o, o + SIDE * SIDE * 4);
    });
    s.there = Promise.all(s.shapes).then(() => { fill(s.colour, C, n); fill(s.relief, R, n); });
    later(s.there, true);
    return s;
  }

  /** Colour as a share of the usual one, slope along and up the picture, height in metres off the face and how open it lies. `uv` in tiles. */
  read(layer: Layer, uv: N, gx: N, gy: N): { tint: N; slope: N; height: N; open: N } {
    const l = shown(layer), a = texture(this.colour, uv).depth(l).grad(gx, gy).rgb.toVar(), r = texture(this.relief, uv).depth(l).grad(gx, gy).toVar();
    return { tint: a.mul(a).mul(4), slope: r.xy.sub(0.502).mul(2 * this.steep), height: this.lift(layer, r.z), open: r.w };
  }

  /** The same at one fineness: how it is on the whole. */
  broad(layer: Layer, uv: N, level: N): { tint: N; slope: N } {
    const l = shown(layer), a = texture(this.colour, uv).depth(l).level(level).rgb.toVar();
    return { tint: a.mul(a).mul(4), slope: texture(this.relief, uv).depth(l).level(level).xy.sub(0.502).mul(2 * this.steep) };
  }

  height(layer: Layer, uv: N, level: N): N {
    return this.lift(layer, texture(this.relief, uv).depth(shown(layer)).level(level).z);
  }

  /** A number of a layer. One known beforehand is a uniform by itself: every array of them takes one of WebGL's fourteen places. */
  fact(of: number[], layer: Layer): N {
    const i = Array.isArray(layer) ? layer[0] : layer;
    if (typeof i !== 'number') return (uniformArray(of, 'float') as N).element(int(i));
    const known = this.facts.get(of) ?? new Map<number, N>();
    this.facts.set(of, known);
    if (!known.has(i)) known.set(i, uniform(of[i]));
    return known.get(i);
  }

  private lift(layer: Layer, z: N): N {
    return z.sub(this.fact(this.level, layer)).mul(this.fact(this.depth, layer));
  }

  /** How much of the sun a point keeps for all that its neighbours stand in the way: `sun` is toward it along the picture, up the picture and out
   *  of the face. Costs up to eight reads: ask only where a pixel covers a few millimetres. */
  shadow(layer: Layer, uv: N, sun: N, level: N, size: N): N {
    const lit = float(1).toVar(), out = max(sun.z, 0.12).toVar(), h0 = this.height(layer, uv, level).toVar();
    const deep = this.fact(this.depth, layer);
    // as far as the tallest thing about could throw its shade
    const far = min(deep.mul(0.5).div(out), size.mul(0.12)).toVar(), way = vec2(sun.x, sun.y.negate()).div(size).toVar();
    const few = chance.on, n = few ? 3 : 7, from = few ? dice(1) : float(1);
    Loop(n, ({ i }: { i: N }) => {
      const t = float(i).add(from).div(n).pow(2).mul(far).toVar();
      const over = this.height(layer, uv.add(way.mul(t)), level).sub(h0).sub(t.mul(out)).toVar();
      lit.assign(min(lit, smoothstep(float(0), t.mul(0.10).add(deep.mul(0.012)), over).oneMinus()));
      If(lit.lessThan(0.02), () => { Break(); });
    });
    return lit;
  }
}

/** Larger pictures in the place of those that were there. */
function fill(t: THREE.DataArrayTexture, data: Uint8Array, layers: number): void {
  t.dispose(); // (the card's own is as large as it was made)
  t.image = { data: data as Uint8Array<ArrayBuffer>, width: SIDE, height: SIDE, depth: layers };
  t.needsUpdate = true;
}

function array(data: Uint8Array, layers: number, side: number): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(data as Uint8Array<ArrayBuffer>, side, side, layers);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
