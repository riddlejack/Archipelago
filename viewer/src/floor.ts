// The living ground near the eye: scanned squares of soil, fallen leaves, moss and turf (photocopy/floor.py says which lie where),
// laid in patches, never twice the same way side by side, with depth between the leaves once a pixel is finer than they are.
import * as THREE from 'three/webgpu';
import { If, abs, clamp, dot, float, floor, fract, int, log2, max, min, mix, oneMinus, select, sin, smoothstep, step, texture, uniformArray, vec2, vec3 } from './nodes';
import type { MaterialDoc, Source, WorldDoc } from './load';
import { noiseTexture } from './noise';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const N1 = 1024, STEPS = 8;

/** What a spot looks like: its colour as a share of the usual one, its tilt across and along, how rough, how high (0 to 1), and the square's own usual colour with the say it has. */
export interface Lie { tint: N; tilt: N; rough: N; high: N; own: N }

export class Floor {
  private readonly rows: N;
  private readonly facts: N;
  private readonly usual: N;

  constructor(private readonly colour: THREE.DataArrayTexture, private readonly relief: THREE.DataArrayTexture, list: MaterialDoc[], of: Record<string, [string, string, number, number]>) {
    const at = (id: string) => list.findIndex((m) => m.id === id);
    this.rows = uniformArray(Array.from({ length: 16 }, (_, c) => { const r = of[c]; return r ? new THREE.Vector4(at(r[0]), at(r[1]), r[2], r[3]) : new THREE.Vector4(-1, -1, 0, 0); }), 'vec4');
    this.facts = uniformArray(list.map((m) => new THREE.Vector4(m.metres, m.depth, m.rough, 0)), 'vec4');
    this.usual = uniformArray(list.map((m) => new THREE.Vector3(...m.colour)), 'vec3');
  }

  static async load(src: Source, doc: WorldDoc): Promise<Floor | null> {
    const list = (doc.materials ?? []).filter((m) => m.kind === 'ground');
    if (!list.length || !doc.floor) return null;
    const colour = new Uint8Array(N1 * N1 * 4 * list.length), relief = new Uint8Array(colour.length);
    await Promise.all(list.map(async (m, i) => {
      const [c, r] = await Promise.all([src.bitmap(m.files.colour), src.bitmap(m.files.relief)]);
      const read = (b: ImageBitmap) => {
        const g = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true })!;
        g.drawImage(b, 0, 0);
        return g.getImageData(0, 0, b.width, b.height).data;
      };
      colour.set(read(c), i * N1 * N1 * 4);
      const d = read(r), o = i * N1 * N1 * 4, n = N1 * N1 * 4; // three squares one above another: tilt across, tilt down, height
      for (let k = 0; k < n; k += 4) { relief[o + k] = d[k]; relief[o + k + 1] = d[n + k]; relief[o + k + 2] = d[2 * n + k]; relief[o + k + 3] = 255; }
    }));
    const make = (d: Uint8Array) => {
      const t = new THREE.DataArrayTexture(d as Uint8Array<ArrayBuffer>, N1, N1, list.length);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 8;
      t.needsUpdate = true;
      return t;
    };
    return new Floor(make(colour), make(relief), list, doc.floor);
  }

  /** 1 where this kind of ground (surface.py's number) is laid with these squares. */
  lies(cls: N): N { return step(0, this.rows.element(int(cls)).x); }

  /**
   * The ground at `xz`. `gx`, `gy`: how it changes from pixel to pixel; `ray`: from the eye, a unit long.
   * Call it inside the If of whoever wants it; what it gives back are variables of that block.
   */
  read(cls: N, xz: N, gx: N, gy: N, ray: N): Lie {
    const row = this.rows.element(int(cls)).toVar(), near = min(dot(gx, gx), dot(gy, gy)).max(1e-9).sqrt().toVar(); // metres a pixel covers, across the view
    // which of the two squares: patches a metre or three wide with crumbled edges
    const n1 = texture(noiseTexture(), xz.div(6.7)).level(0).toVar(), n2 = texture(noiseTexture(), xz.div(1.3).add(0.37)).level(0).toVar();
    const which = step(n1.g.mul(0.62).add(n2.b.mul(0.38)), row.z.sub(0.5).mul(0.62).add(0.5));
    const id = int(select(which.greaterThan(0.5), row.y, row.x)).toVar(), F = this.facts.element(id).toVar();
    // the square starts somewhere else in every patch, and between two of them the higher lies on top
    const k = n1.r.mul(9).add(n2.r.mul(0.5)).toVar(), k0 = floor(k).toVar(), kf = fract(k).toVar();
    const start = (q: N) => fract(sin(vec2(q.mul(12.9898), q.mul(78.233))).mul(43.7)).toVar();
    const uv = xz.div(F.x).toVar(), ux = gx.div(F.x).toVar(), uy = gy.div(F.x).toVar();
    const other = smoothstep(0.42, 0.58, kf).toVar(), o0 = start(k0), o1 = start(k0.add(1));
    const off = select(other.greaterThan(0.5), o1, o0).toVar();
    const texel = F.x.div(N1), lod = log2(near.div(texel)).max(0).toVar();
    const high = (at: N) => texture(this.relief, at).depth(id).level(lod).b;

    // down into it along the ray, until the ground is met
    If(near.lessThan(0.0045), () => {
      const deep = F.y.mul(smoothstep(0.0045, 0.002, near)), go = ray.xz.div(max(ray.y.negate(), 0.22)).mul(deep).div(F.x).toVar();
      const hit = float(0).toVar(), at = float(0).toVar(), was = float(1).toVar();
      for (let s = 0; s <= STEPS; s++) {
        const z = s / STEPS, over = oneMinus(high(uv.add(off).add(go.mul(z)))).sub(z).toVar(); // how far the ray is still above the ground
        If(hit.lessThan(0.5).and(over.lessThanEqual(0)), () => {
          hit.assign(1);
          at.assign(s ? float(z).sub(over.negate().div(max(was.sub(over), 1e-4)).div(STEPS)) : float(0));
        });
        was.assign(over);
      }
      uv.addAssign(go.mul(at));
    });

    const read = (t: THREE.DataArrayTexture, o: N) => texture(t, uv.add(o)).depth(id).grad(ux, uy).rgb;
    const c = read(this.colour, off).toVar(), r = read(this.relief, off).toVar();
    If(abs(other.sub(0.5)).lessThan(0.49), () => {
      const o = select(other.greaterThan(0.5), o0, o1).toVar(), c2 = read(this.colour, o).toVar(), r2 = read(this.relief, o).toVar();
      const w = clamp(abs(other.sub(0.5)).add(0.5).add(r.z.sub(r2.z).mul(0.9).mul(oneMinus(abs(other.sub(0.5)).mul(2)))).sub(0.5).mul(5).add(0.5), 0, 1);
      c.assign(mix(c2, c, w));
      r.assign(mix(r2, r, w));
    });
    const tint = c.mul(c).mul(4).toVar(), tilt = r.xy.mul(2).sub(1).toVar();
    // nearer than the scan was fine, its own grain again, smaller
    If(near.lessThan(0.0011), () => {
      const f = texture(this.relief, uv.mul(6.3).add(0.21)).depth(id).grad(ux.mul(6.3), uy.mul(6.3)).rgb.toVar(), much = smoothstep(0.0011, 0.0004, near);
      tilt.addAssign(f.xy.mul(2).sub(1).mul(much.mul(0.45)));
      tint.mulAssign(mix(float(1), f.z.mul(0.7).add(0.65), much.mul(0.6)));
    });
    return { tint, tilt, rough: F.z, high: r.z, own: vec3(this.usual.element(id)).toVar() };
  }

  /** How much of its own colour a kind of ground wears where the eye is near. */
  say(cls: N): N { return this.rows.element(int(cls)).w; }
}
