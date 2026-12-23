// Surfaces out of the library (photocopy/library/<kind>/, docs/photocopy/MATERIALS.md): each a few squares that repeat, one for every size of
// thing in them. All that a world uses lie in two array textures, colour and relief, so a shader binds two however many there are.
import * as THREE from 'three/webgpu';
import { Break, If, Loop, float, int, max, min, smoothstep, texture, uniformArray, vec2 } from './nodes';
import type { Source } from './load';
import { chance, dice } from './pick';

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

/** pixels along one */
export const SIDE = 1024;

/** The two arrays, and what each layer is. A layer is one size of one surface; `at(surface)` says which is its first. */
export class Surfaces {
  colour!: THREE.DataArrayTexture;
  /** red and green the slope along and up the picture, blue the height, alpha how much lower or higher than what is round it */
  relief!: THREE.DataArrayTexture;
  readonly metres: number[] = [];
  readonly depth: number[] = [];
  readonly level: number[] = [];
  readonly rough: number[] = [];
  private readonly first = new Map<string, number>();

  /** `steep` is the slope that the full swing of a tilt stands for. */
  constructor(readonly list: Surface[], readonly steep = 2) {}

  at(id: string): number { return this.first.get(id) ?? -1; }

  static async load(src: Source, list: Surface[], steep = 2): Promise<Surfaces> {
    const s = new Surfaces(list, steep), all = list.flatMap((q) => { s.first.set(q.id, s.metres.length); return q.sizes.map((z) => { s.metres.push(z.metres); s.depth.push(z.depth); s.level.push(z.level ?? 0.5); s.rough.push(q.rough); return z.files; }); });
    const n = all.length, C = new Uint8Array(SIDE * SIDE * 4 * n), R = new Uint8Array(SIDE * SIDE * 4 * n);
    await Promise.all(all.map(async (f, i) => {
      const [c, r] = await Promise.all([src.bitmap(f.colour), src.bitmap(f.relief)]), o = i * SIDE * SIDE * 4;
      C.set(pixels(c), o);
      const p = pixels(r), out = R.subarray(o, o + SIDE * SIDE * 4);
      if (r.height === 3 * r.width) { // three grey pictures under one another, since a lossy picture is sharp only in its grey
        const k = SIDE * SIDE * 4;
        for (let j = 0; j < k; j += 4) { out[j] = p[j]; out[j + 1] = p[k + j]; out[j + 2] = p[2 * k + j]; }
      } else out.set(p);
      hollows(out, all.length ? s.depth[i] / s.metres[i] : 0);
    }));
    s.colour = array(C, n);
    s.relief = array(R, n);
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

function pixels(b: ImageBitmap): Uint8ClampedArray {
  const tall = Math.round((SIDE * b.height) / b.width), g = new OffscreenCanvas(SIDE, tall).getContext('2d', { willReadFrequently: true })!;
  g.drawImage(b, 0, 0, SIDE, tall);
  return g.getImageData(0, 0, SIDE, tall).data;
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

/** Writes into alpha how a point lies among those round it: half is level, less a hollow, more an edge. `tall` is the height's full swing in tiles. */
function hollows(p: Uint8Array, tall: number): void {
  const M = SIDE / 4, low = new Float32Array(M * M);
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) low[(j >> 2) * M + (i >> 2)] += p[(j * SIDE + i) * 4 + 2] / 16;
  const R = 5; // of 256: a fiftieth of the tile
  let a = low;
  for (const [u, v] of [[1, 0], [0, 1], [1, 0], [0, 1]]) {
    const b = new Float32Array(M * M), wrap = (q: number) => (q + M) & (M - 1);
    for (let j = 0; j < M; j++) {
      let s = 0;
      const at = (k: number) => (u ? a[j * M + wrap(k)] : a[wrap(k) * M + j]);
      for (let k = -R; k <= R; k++) s += at(k);
      for (let i = 0; i < M; i++) {
        if (u) b[j * M + i] = s / (2 * R + 1); else b[i * M + j] = s / (2 * R + 1);
        s += at(i + R + 1) - at(i - R);
      }
    }
    a = v || u ? b : a;
  }
  const much = tall * (M / R) * 0.9; // the drop, in shares of the distance it is measured over
  for (let j = 0; j < SIDE; j++) {
    const y = j / 4 - 0.375, y0 = Math.floor(y), fy = y - y0, r0 = ((y0 + M) & (M - 1)) * M, r1 = ((y0 + 1) & (M - 1)) * M;
    for (let i = 0; i < SIDE; i++) {
      const x = i / 4 - 0.375, x0 = Math.floor(x), fx = x - x0, c0 = (x0 + M) & (M - 1), c1 = (x0 + 1) & (M - 1), k = (j * SIDE + i) * 4;
      const mean = (a[r0 + c0] * (1 - fx) + a[r0 + c1] * fx) * (1 - fy) + (a[r1 + c0] * (1 - fx) + a[r1 + c1] * fx) * fy;
      p[k + 3] = Math.max(0, Math.min(255, 127.5 + (p[k + 2] - mean) * much));
    }
  }
}
