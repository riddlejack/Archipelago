// Surfaces out of the library (photocopy/library/<kind>/, docs/photocopy/MATERIALS.md): each a few squares that repeat, one for every size of
// thing in them. All that a world uses lie in two array textures, colour and relief, so a shader binds two however many there are.
import * as THREE from 'three/webgpu';
import { Break, If, Loop, float, int, max, min, smoothstep, texture, uniformArray, vec2 } from './nodes';
import type { Source } from './load';
import { chance, dice } from './pick';
import { aside, later } from './aside';
import { SIDE } from './surface-sums';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface Surface {
  id: string;
  /** usual colour, linear; the pictures hold shares of it */
  colour: [number, number, number];
  rough: number;
  /** looks the same whichever way up it lies: no beds, no grain that runs level */
  turns?: boolean;
  /** loose ground: whether its stones have the colour of the rock near by */
  follows?: 'rock' | 'own';
  /** coarsest first. `depth` is metres from the lowest to the highest point, `level` where between them the face itself lies */
  sizes: { metres: number; depth: number; level?: number; files: { colour: string; relief: string } }[];
}


/** The two arrays, and what each layer is. A layer is one size of one surface; `at(surface)` says which is its first. */
export class Surfaces {
  colour!: THREE.DataArrayTexture;
  /** red and green the slope along and up the picture, blue the height, alpha how much lower or higher than what is round it */
  relief!: THREE.DataArrayTexture;
  /** once its pictures are in */
  there: Promise<void> = Promise.resolve();
  readonly metres: number[] = [];
  readonly depth: number[] = [];
  readonly level: number[] = [];
  readonly rough: number[] = [];
  private readonly first = new Map<string, number>();

  /** `steep` is the slope that the full swing of a tilt stands for. */
  constructor(readonly list: Surface[], readonly steep = 2) {}

  at(id: string): number { return this.first.get(id) ?? -1; }

  /** At once, for shaders to be written with; its pictures are there before the first of the world is drawn (aside.ts `later`). */
  static load(src: Source, list: Surface[], steep = 2): Surfaces {
    const s = new Surfaces(list, steep), all = list.flatMap((q) => { s.first.set(q.id, s.metres.length); return q.sizes.map((z) => { s.metres.push(z.metres); s.depth.push(z.depth); s.level.push(z.level ?? 0.5); s.rough.push(q.rough); return z.files; }); });
    const n = all.length, C = new Uint8Array(SIDE * SIDE * 4 * n), R = new Uint8Array(SIDE * SIDE * 4 * n);
    s.colour = array(C, n);
    s.relief = array(R, n);
    s.relief.userData.kept = true; // grain.ts reads its broad shape
    s.there = Promise.all(all.map(async (f, i) => {
      const [c, r] = await Promise.all([src.bitmap(f.colour), src.bitmap(f.relief)]), o = i * SIDE * SIDE * 4;
      const got = await aside('surface', { colour: c, relief: r, tall: s.depth[i] / s.metres[i] }, [c, r]);
      C.set(got.colour, o);
      R.set(got.relief, o);
    })).then(() => { s.colour.needsUpdate = s.relief.needsUpdate = true; });
    later(s.there);
    return s;
  }

  /** Colour as a share of the usual one, slope along and up the picture, height in metres off the face and how open it lies. `uv` in tiles. */
  read(layer: N, uv: N, gx: N, gy: N): { tint: N; slope: N; height: N; open: N } {
    const l = int(layer), a = texture(this.colour, uv).depth(l).grad(gx, gy).rgb.toVar(), r = texture(this.relief, uv).depth(l).grad(gx, gy).toVar();
    return { tint: a.mul(a).mul(4), slope: r.xy.sub(0.502).mul(2 * this.steep), height: this.lift(layer, r.z), open: r.w };
  }

  /** The same at one fineness: how it is on the whole. */
  broad(layer: N, uv: N, level: N): { tint: N; slope: N } {
    const l = int(layer), a = texture(this.colour, uv).depth(l).level(level).rgb.toVar();
    return { tint: a.mul(a).mul(4), slope: texture(this.relief, uv).depth(l).level(level).xy.sub(0.502).mul(2 * this.steep) };
  }

  height(layer: N, uv: N, level: N): N {
    return this.lift(layer, texture(this.relief, uv).depth(int(layer)).level(level).z);
  }

  /** A number of a layer. One known beforehand is written into the shader: every array of uniforms takes one of WebGL's fourteen places. */
  fact(of: number[], layer: N): N {
    return typeof layer === 'number' ? float(of[layer]) : (uniformArray(of, 'float') as N).element(int(layer));
  }

  private lift(layer: N, z: N): N {
    return z.sub(this.fact(this.level, layer)).mul(this.fact(this.depth, layer));
  }

  /** How much of the sun a point keeps for all that its neighbours stand in the way: `sun` is toward it along the picture, up the picture and out
   *  of the face. Costs up to eight reads: ask only where a pixel covers a few millimetres. */
  shadow(layer: N, uv: N, sun: N, level: N, size: N): N {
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

function array(data: Uint8Array, layers: number): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(data as Uint8Array<ArrayBuffer>, SIDE, SIDE, layers);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
