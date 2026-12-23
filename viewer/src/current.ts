// Running water's own shape, worked out once (tools/current.py) and used by every river there is.
//
// A stone on the bed lifts and dips what runs over it, and the waves that makes stand still while the water goes through them.
// So a river is not a moving picture of waves: its big shapes keep their places, and only the small ripples and the foam travel.
// How the waves stand depends on how fast it runs, so there is a sheet for each of eight speeds, all over the same kind of bed.
// They are laid the way the water runs, in patches that melt into one another, since a river turns and a sheet cannot.
import * as THREE from 'three/webgpu';
import { Fn, If, dot, float, floor, fract, length, max, min, mix, oneMinus, sin, smoothstep, texture, vec2, vec4 } from './nodes';
import type { Source } from './load';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

// the same numbers as in tools/current.py
const M = 256, TILE = 14, SPEEDS = [0.45, 0.75, 1.05, 1.4, 1.8, 2.3, 3.0, 4.0], STEEP = 0.9;
/** metres across a patch */
const PATCH = 5.5;

export class Current {
  private constructor(private readonly t: THREE.DataArrayTexture) {}

  static async load(own: Source): Promise<Current> {
    const m = await own.bitmap('current.webp'), c = new OffscreenCanvas(m.width, m.height), g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(m, 0, 0);
    const px = g.getImageData(0, 0, m.width, m.height).data, out = new Uint8Array(M * M * SPEEDS.length * 4);
    for (let k = 0; k < 4; k++) for (let y = 0; y < M * SPEEDS.length; y++) for (let x = 0, i = (y * M * 4 + k * M) * 4, o = y * M * 4 + k; x < M; x++, i += 4, o += 4) out[o] = px[i];
    const t = new THREE.DataArrayTexture(out, M, M, SPEEDS.length);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return new Current(t);
  }

  /** Which sheet a speed belongs to, 0 to 7. */
  private sheet(v: N): N {
    // the speeds climb by about a third each time
    return max(v.div(SPEEDS[0]).log2(), 0).mul((SPEEDS.length - 1) / Math.log2(SPEEDS[SPEEDS.length - 1] / SPEEDS[0])).min(SPEEDS.length - 1);
  }

  /** The surface at p (world x and z), where the water runs as `flow` says at any place (metres a second). xy: slope, z: the spread of slopes a pixel
   *  cannot show, w: foam. `gx`, `gy` are how far p moves from pixel to pixel; `stir` shakes it a little, as eddies do; `own` is how white the water is
   *  of itself, `felt` how far the waves it stands up into break (0 to 1), and `lace` what foam is torn into, which is carried along and drawn out. */
  at(p: N, flow: (at: N) => N, gx: N, gy: N, stir: N, own: N, felt: N, lace: THREE.Texture, clock: N): N {
    return Fn(() => {
      // three patches meet about any place (a triangle of a skewed grid), each weighted by how near its middle is
      const q = p.div(PATCH).toVar(), s = q.add(q.x.add(q.y).mul(0.36602540378)).toVar(), i0 = floor(s).toVar(), x0 = q.sub(i0.sub(i0.x.add(i0.y).mul(0.2113248654))).toVar();
      const lower = x0.x.greaterThan(x0.y).select(vec2(1, 0), vec2(0, 1)).toVar();
      const sum = vec4(0).toVar(), all = vec2(0).toVar();
      for (const corner of [vec2(0, 0), lower, vec2(1, 1)]) {
        const id = i0.add(corner).toVar(), mid = id.sub(id.x.add(id.y).mul(0.2113248654)).toVar(), d = q.sub(mid).toVar(), w = max(float(0.6667).sub(dot(d, d)), 0).toVar();
        w.assign(w.mul(w));
        const v = flow(mid.mul(PATCH)).toVar(), speed = length(v).toVar(), e = v.div(max(speed, 1e-3)).toVar();
        const turn = (a: N) => vec2(dot(a, e), e.x.mul(a.y).sub(e.y.mul(a.x))).div(TILE);
        const h = fract(sin(vec2(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)))).mul(43758.5453)).toVar();
        const at = turn(p.sub(mid.mul(PATCH)).add(stir)).add(h).toVar(), a = turn(gx), b = turn(gy), k = this.sheet(speed).toVar(), k0 = floor(k).toVar();
        const read = (l: N) => texture(this.t, at).depth(l.toInt()).grad(a, b);
        const t = mix(read(k0), read(min(k0.add(1), SPEEDS.length - 1)), k.sub(k0)).toVar();
        const o = t.xy.sub(0.5).mul(2 * STEEP).toVar(), rms = t.w.mul(STEEP);
        // each patch carries its own foam straight on, so none is ever stretched
        const f = max(t.z.mul(felt), own).toVar(), torn = float(0).toVar();
        If(f.greaterThan(0.01), () => {
          const out = speed.mul(0.45).add(1).min(2.6), run = at.mul(TILE).sub(vec2(clock.mul(speed).mul(0.8), 0)).toVar(), ga = a.mul(TILE), gb = b.mul(TILE);
          const shred = (size: number, by: number) => { const k = vec2(float(1).div(out.mul(size)), 1 / size); return texture(lace, run.mul(k).add(by)).grad(ga.mul(k), gb.mul(k)); };
          const L = shred(3.3, 0), S = shred(1.13, 0.37), net = L.g.mul(0.40).add(S.g.mul(0.36)).add(L.b.mul(0.30)).toVar(), cut = oneMinus(f.min(1)).mul(0.88).toVar();
          torn.assign(smoothstep(cut.sub(0.08), cut.add(0.26), net).mul(smoothstep(0.01, 0.12, f)));
        });
        sum.addAssign(vec4(vec2(o.x.mul(e.x).sub(o.y.mul(e.y)), o.x.mul(e.y).add(o.y.mul(e.x))).mul(w), max(rms.mul(rms).mul(1.35).sub(dot(o, o)), 0).mul(w), torn.mul(w)));
        all.addAssign(vec2(w, w.mul(w)));
      }
      // where patches melt together their waves half cancel: give them back their height
      return vec4(sum.xy.div(all.y.sqrt()), sum.zw.div(all.x));
    })();
  }
}
