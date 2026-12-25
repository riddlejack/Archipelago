// Turf and stones for a visitor who has left the near ring. A square of ground five hundred metres wide goes along with them,
// laid out metre by metre from the coarser survey, and answers in the shaders what the near ring answers at home (plant-ground.ts).
import * as THREE from 'three/webgpu';
import { clamp, float, floor, fract, int, ivec2, mix, normalize, renderGroup, select, texture, textureLoad, uniform, vec3 } from './nodes';
import { GRASS, MOWN, type PlantGround } from './plant-ground';
import type { Afield } from './plant-afield';
import { drifts } from './drifts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** What a sward asks of its ground (plant-sward.ts). */
export interface Turf {
  readonly half: number; x0: number; z0: number; readonly gravelly: boolean;
  /** from what height to what height grass comes up on the bare shores of the sea, if there is one: the tide keeps what is lower */
  readonly tide: [number, number] | null;
  height(x: number, z: number): number; classAt(x: number, z: number): number; nearWater(x: number, z: number): number; bar(x: number, z: number): boolean;
  classNode(xz: N): N; frayed(xz: N, by: N): N; siteNode(xz: N): { water: N; free: N; feed: N }; colourNode(xz: N): N; groundNode(xz: N): { y: N; up: N };
}

/** metres along it, which are its cells too; how it is moved, and how near its rim the eye may come (the furthest grass stands 230 m off) */
const SIDE = 640, STEP = 64, RIM = 256;
const laid = (c: number): boolean => c === 3 || c === 4 || (c >= 11 && c <= 15);
/** rows laid out in one frame */
const ROWS_A_FRAME = 40;

export class Wander implements Turf {
  readonly half = SIDE / 2;
  readonly gravelly = false;
  get tide(): [number, number] | null { return this.near.tide; }
  x0 = 1e7;
  z0 = 1e7;
  /** counts up when it has been laid out anew */
  laid = 0;
  private readonly at0 = uniform(new THREE.Vector2(1e7, 1e7)).setGroup(renderGroup);
  private readonly high: THREE.DataTexture;
  private readonly sort: THREE.DataTexture;
  private readonly hue: THREE.DataTexture;
  private classes: Uint8Array = new Uint8Array(SIDE * SIDE);
  private next: { x0: number; z0: number; row: number; h: Float32Array; c: Uint8Array; px: Uint8Array } | null = null;

  /** in a town all grass is cut, and it is no other beyond the ring */
  private readonly mown: boolean;

  constructor(private readonly near: PlantGround, private readonly afield: Afield) {
    let cut = 0, grass = 0;
    for (let z = near.z0 + 4; z < near.z0 + near.half * 2; z += 9) for (let x = near.x0 + 4; x < near.x0 + near.half * 2; x += 9) { const c = near.classAt(x, z); if (c === MOWN) cut++; else if (c === GRASS) grass++; }
    this.mown = cut > grass;
    const tex = (d: Float32Array | Uint8Array, form: THREE.PixelFormat, type: THREE.TextureDataType) => { const t = new THREE.DataTexture(d as Uint8Array<ArrayBuffer>, SIDE, SIDE, form, type); t.needsUpdate = true; return t; };
    this.high = tex(new Float32Array(SIDE * SIDE), THREE.RedFormat, THREE.FloatType);
    this.sort = tex(this.classes, THREE.RedFormat, THREE.UnsignedByteType);
    this.hue = tex(new Uint8Array(SIDE * SIDE * 4), THREE.RGBAFormat, THREE.UnsignedByteType);
    this.hue.colorSpace = THREE.SRGBColorSpace;
    this.hue.magFilter = this.hue.minFilter = THREE.LinearFilter;
  }

  /** Has the eye come so near the rim of what is known by the metre that grass from beyond it would show? */
  private wanted(e: THREE.Vector3): boolean {
    const n = this.near, far = Math.max(Math.abs(e.x - n.x0 - n.half), Math.abs(e.z - n.z0 - n.half));
    return far > n.half - 230;
  }

  /** Go along with the eye. `whole`: at once, for a still. */
  follow(e: THREE.Vector3, whole: boolean): boolean {
    if (!this.afield.ready || !this.wanted(e) || e.y - this.afield.height(e.x, e.z) > 260) return false;
    const off = Math.max(Math.abs(e.x - this.x0 - this.half), Math.abs(e.z - this.z0 - this.half));
    if (!this.next && off > (this.x0 > 1e6 ? -1 : this.half - RIM)) {
      const to = (v: number) => Math.round((v - this.half) / STEP) * STEP;
      this.next = { x0: to(e.x), z0: to(e.z), row: 0, h: new Float32Array(SIDE * SIDE), c: new Uint8Array(SIDE * SIDE), px: new Uint8Array(SIDE * SIDE * 4) };
    }
    if (this.next) { this.lay(whole ? SIDE : ROWS_A_FRAME); if (whole && !this.next) this.follow(e, true); }
    return true;
  }

  private lay(rows: number): void {
    const q = this.next!, { near, afield } = this;
    for (const end = Math.min(SIDE, q.row + rows); q.row < end; q.row++) for (let i = 0; i < SIDE; i++) {
      const x = q.x0 + i + 0.5, z = q.z0 + q.row + 0.5, k = q.row * SIDE + i;
      q.h[k] = afield.height(x, z);
      if (near.holds(x, z)) { q.c[k] = 255; continue; } // that is the near ring's own
      // a square of the map is eight metres wide: its edge wanders, as the ground under it does
      // (but not that of what is laid by hand)
      const n = drifts(x / 5.3, z / 5.3, 71) - 0.5, m = drifts(x / 5.3, z / 5.3, 72) - 0.5, own = afield.classAt(x, z), by = laid(own) ? own : afield.classAt(x + n * 14, z + m * 14), c = laid(by) ? own : by;
      q.c[k] = c < 0 ? 255 : c === GRASS && this.mown ? MOWN : c;
      afield.hue(x, z, q.px, k * 4);
      q.px[k * 4 + 3] = 255;
    }
    if (q.row < SIDE) return;
    this.next = null;
    this.x0 = q.x0; this.z0 = q.z0; this.classes = q.c;
    this.at0.value.set(q.x0, q.z0);
    for (const [t, d] of [[this.high, q.h], [this.sort, q.c], [this.hue, q.px]] as const) { (t.image as { data: unknown }).data = d; t.needsUpdate = true; }
    this.laid++;
  }

  height(x: number, z: number): number { return this.afield.height(x, z); }
  classAt(x: number, z: number): number {
    const i = Math.floor(x - this.x0), j = Math.floor(z - this.z0);
    if (i < 0 || j < 0 || i >= SIDE || j >= SIDE) return -1;
    const c = this.classes[j * SIDE + i];
    return c === 255 ? -1 : c;
  }
  nearWater(x: number, z: number): number { return this.afield.nearWater(x, z); }
  bar(): boolean { return false; }

  // ---- the same, in a vertex shader

  classNode(xz: N): N {
    const c = floor(textureLoad(this.sort, ivec2(floor(xz.sub(this.at0))).clamp(ivec2(0), ivec2(SIDE - 1)), int(0)).r.mul(255).add(0.5)).toVar();
    return select(c.greaterThan(16), float(4), c); // (4: laid with stone, where nothing grows)
  }
  frayed(xz: N, by: N): N { return xz.add(by.mul(0.9)).toVar(); }
  siteNode(_: N): { water: N; free: N; feed: N } { return { water: float(32), free: float(1), feed: float(0) }; }
  colourNode(xz: N): N { return texture(this.hue, xz.sub(this.at0).div(SIDE)).level(0).rgb; }
  groundNode(xz: N): { y: N; up: N } {
    const f = clamp(xz.sub(this.at0).sub(0.5), 0, SIDE - 1.001).toVar(), i = ivec2(floor(f)).toVar(), t = fract(f).toVar();
    const at = (a: number, b: number) => textureLoad(this.high, i.add(ivec2(a, b)), int(0)).r.toVar(), p = at(0, 0), q = at(1, 0), r = at(0, 1), s = at(1, 1);
    return { y: mix(mix(p, q, t.x), mix(r, s, t.x), t.y).toVar(), up: normalize(vec3(mix(p.sub(q), r.sub(s), t.y), 1, mix(p.sub(r), q.sub(s), t.x))).toVar() };
  }
}
