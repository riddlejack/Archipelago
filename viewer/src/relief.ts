// Which way the ground faces, finer than its mesh: pictures made by photocopy/relief.py where the survey knows more than a ring holds.
import * as THREE from 'three/webgpu';
import { abs, dFdx, dFdy, float, length, max, mix, normalize, oneMinus, smoothstep, texture, vec2, vec3 } from './nodes';
import { aside } from './aside';
import { lean } from './lean';
import type { Ring, Source, WorldDoc } from './load';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface ReliefDoc {
  /** the ring it is finer than */
  ring: number;
  half: number; cx: number; cz: number; cell: number;
  /** metres between the survey's own points */
  native: number;
  /** lean to x, lean to z and open sky, one under another */
  lie: string | null;
  colour: string | null;
  /** set where the finer survey is drawn as ground of its own (terrain.ts) */
  height?: Ring['height']; sky?: string;
  /** the same picture as `lie` for the rock faces laid into that ground, whose corners stand further apart (cliffs.ts) */
  ledges?: string;
  /** lean to x over lean to z, twice as fine as `height`: the light on gullies that are narrower than the points of the ground */
  leans?: string;
}

export class Relief {
  private constructor(readonly doc: ReliefDoc, private readonly lie: THREE.Texture | null, private readonly tint: THREE.Texture | null, private readonly beds: boolean, private readonly crisp: THREE.Texture | null = null) {}

  static load(src: Source, doc: WorldDoc): Promise<Relief[]> {
    return Promise.all((doc.reliefs ?? []).map(async (d) => {
      const [bmp, tint, crisp] = await Promise.all([d.lie ?? d.ledges ? src.bitmap((d.lie ?? d.ledges)!) : null, d.colour ? src.texture(d.colour, true) : null, d.leans && !lean() ? src.bitmap(d.leans).then(leant) : null]);
      return new Relief(d, bmp && unfold(bmp), tint, !!doc.column, crisp);
    }));
  }

  private uv(xz: N): N {
    return xz.sub(vec2(this.doc.cx - this.doc.half, this.doc.cz - this.doc.half)).div(this.doc.half * 2);
  }

  /** 1 well inside, 0 at the rim and past it. */
  within(xz: N): N {
    const { cx, cz, half } = this.doc;
    return smoothstep(half * 0.995, half * 0.93, max(abs(xz.x.sub(cx)), abs(xz.y.sub(cz))));
  }

  /** The way the ground faces and the sky it sees, laid over what is known already. (Ground that is itself drawn from the finer survey knows both: `n` is that. `aside`: so many metres away from there to ask.) */
  lay(xz: N, n: N, sky: N, share: N, mesh = false, aside: N | null = null): { n: N; sky: N; ledge: N } {
    const lie = this.crisp ?? (this.doc.lie || mesh ? this.lie : null);
    if (!lie && !this.beds) return { n, sky, ledge: float(0) };
    const at = this.uv(xz), t = lie && (aside ? texture(lie, this.uv(xz.add(aside))).grad(dFdx(at), dFdy(at)) : texture(lie, at)).toVar(), own = vec3(n).toVar(), ledge = float(0).toVar();
    if (t) {
      const x = t.x.mul(2).sub(1), z = t.y.mul(2).sub(1);
      own.assign(vec3(x, max(oneMinus(x.mul(x)).sub(z.mul(z)), 0.02).sqrt(), z));
    }
    if (this.beds) {
      // A bed that holds is a step a few metres tall, one or two points of the survey wide, which straddle it: a soft bend. Where they lean far enough for one it is drawn as what it is, with an edge
      const flat = length(own.xz).max(0.05).toVar();
      ledge.assign(smoothstep(0.70, 0.76, flat).mul(share));
      own.assign(mix(own, normalize(vec3(own.x.div(flat), 0.22, own.z.div(flat))), ledge));
    }
    return { n: normalize(mix(n, own, share)), sky: t && !this.crisp ? mix(sky, t.z, share) : sky, ledge };
  }

  /** Its own colour. A bush or a boulder that is one point of the picture from the air turns to a smear once it is drawn many pixels wide: nearer than that
   *  the picture tells how light and red the ground is as a whole, and what lies on it is drawn as things (rocks.ts, afar.ts). */
  colour(xz: N, was: N): N {
    if (!this.tint) return was;
    const { width } = this.tint.image as { width: number }, at = this.uv(xz), dx = dFdx(at).toVar(), dy = dFdy(at).toVar(), foot = max(length(dx), length(dy)).mul(width).max(1e-4).toVar();
    const near = smoothstep(0.9, 0.2, foot).toVar(), wide = max(near.mul(5).div(foot), 1).toVar();
    const own = mix(texture(this.tint, at).rgb, texture(this.tint, at).grad(dx.mul(wide), dy.mul(wide)).rgb, near.mul(0.75));
    return mix(was, own, this.within(xz));
  }

  get fine(): boolean { return this.lie !== null || !!this.doc.height; }
}

async function leant(image: ImageBitmap): Promise<THREE.DataTexture> {
  const n = image.width, t = new THREE.DataTexture(await aside('leans', { image }, [image]), n, n, THREE.RGFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = t.needsUpdate = true;
  t.anisotropy = 8;
  return t;
}

function unfold(bmp: ImageBitmap): THREE.DataTexture {
  const n = bmp.width, out = new Uint8Array(n * n * 4).fill(255), c = new OffscreenCanvas(n, n), g = c.getContext('2d', { willReadFrequently: true })!;
  for (let k = 0; k < 3; k++) {
    g.drawImage(bmp, 0, -k * n);
    const d = g.getImageData(0, 0, n, n).data;
    for (let i = 0; i < n * n; i++) out[i * 4 + k] = d[i * 4];
  }
  bmp.close();
  const t = new THREE.DataTexture(out, n, n);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = t.needsUpdate = true;
  t.anisotropy = 8;
  return t;
}
