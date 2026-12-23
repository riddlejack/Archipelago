// How falling water comes apart, worked out once (tools/weave.py) and used by every fall there is.
//
// A handful of water let go together keeps together, so whoever fell beside it would see it hardly move. The pattern is kept
// by when it was let go and where along the lip, one picture for each age: ropes at the lip, then clumps with sharp fronts and
// veils behind them, then fingers and spray. A fall anywhere reads it at the ages its own height and rock give each point.
import * as THREE from 'three/webgpu';
import { floor, max, mix, texture, vec2 } from './nodes';
import type { Source } from './load';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

// the same numbers as in tools/weave.py, but for the breadth: a big fall's clumps are as broad as a person is tall
const W = 256, H = 320, AGES = 16, OLDEST = 4.4, EASE = 0.62, ACROSS = 24, SPAN = 2.8;

export class Weave {
  private constructor(private readonly t: THREE.DataArrayTexture) {}

  static async load(own: Source): Promise<Weave> {
    const m = await own.bitmap('falls.webp'), c = new OffscreenCanvas(m.width, m.height), g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(m, 0, 0);
    const px = g.getImageData(0, 0, m.width, m.height).data, out = new Uint8Array(W * H * AGES * 4);
    for (let k = 0; k < 4; k++) for (let y = 0; y < H * AGES; y++) for (let x = 0, i = (y * W * 4 + k * W) * 4, o = y * W * 4 + k; x < W; x++, i += 4, o += 4) out[o] = px[i];
    const t = new THREE.DataArrayTexture(out, W, H, AGES);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return new Weave(t);
  }

  /** Water `age` seconds out, `u` metres along the lip, let go at `when`. x: how much of the light its ropes and clumps stop, y: its spray, zw: how the
   *  clumps lean, across and up. `size` lays the pattern smaller, and as much quicker; `brief` makes it
   *  quicker still, so that what falls fast is not drawn out to threads. */
  at(u: N, when: N, age: N, size = 1, brief = 1): N {
    const s = max(age, 0).div(OLDEST).min(1).pow(EASE).mul(AGES - 1).toVar(), a = floor(s).toVar(), uv = vec2(u.div(ACROSS * size), when.div(SPAN * size * brief)).toVar();
    const n = mix(texture(this.t, uv).depth(a.toInt()), texture(this.t, uv).depth(a.add(1).min(AGES - 1).toInt()), s.sub(a)).toVar();
    n.zw.assign(n.zw.sub(0.5));
    return n;
  }
}
