// The small shapes on water, baked once into tiles: wind ripples with their spread kept through the mip levels, so waves
// too small to see still roughen what the water mirrors; foam lace; and the net of light on a shallow bed.
import * as THREE from 'three/webgpu';
import { filled } from './noise';

const N = 256, half = THREE.DataUtils.toHalfFloat;

function tile(job: 'ripplePixels' | 'lacePixels'): THREE.DataTexture {
  const d = new Uint16Array(N * N * 4), t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  void filled(t, d, job);
  return t;
}

/** How high the ripple tile's waves usually stand (rms), where their slope is usually 1. */
export const RIPPLE_HEIGHT = 0.0952;

/** r, g: slope; b: slope squared, whose mean over a mip less the mean slope squared is what the pixel cannot show; a: height. */
export const rippleTile = (): THREE.DataTexture => tile('ripplePixels');

/** r: light gathered under rippled water (mean 1); g: foam cells, 0 in a hole to 1 on a thread; b: broken streaks; a: speckle. */
export const laceTile = (): THREE.DataTexture => tile('lacePixels');

const from = THREE.DataUtils.fromHalfFloat;
const AZ = 256, EL = 64; // the far land's panorama: round the compass, and up as the square root of the height

/** metres after which it can't wait */
const JUMP = 30, WHOLE = new URLSearchParams(globalThis.location?.search ?? '').get('shore') === 'whole';

interface Far { h: Float32Array; c: Float32Array; n: number; cx: number; cz: number; half: number; cell: number }

/** What stands round the water, as its mirror sees it: far ground drawn small on a panorama from the eye's own image under
 * the surface, by walking outwards over the survey. It fills in what the frame cannot show, such as peaks above its top. */
export class FarShore {
  readonly texture: THREE.DataTexture;
  private readonly rings: Far[] = [];
  private readonly at = new THREE.Vector3(1e9, 0, 0);
  private readonly sun = new THREE.Vector3();
  private when = -1e9;
  /** how high the land stands over the water, metres, by what makes the skyline that way: round the compass from the east, in 64 parts */
  readonly tops: THREE.Vector4[] = Array.from({ length: 16 }, () => new THREE.Vector4());

  constructor() {
    const t = (this.texture = new THREE.DataTexture(new Uint16Array(AZ * EL * 4), AZ, EL, THREE.RGBAFormat, THREE.HalfFloatType));
    t.wrapS = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
  }

  /** A ring of the survey, thinned to 512 a side; rings go in from near to far. */
  add(h: Float32Array, picture: ImageBitmap, r: { half: number; cx: number; cz: number; height: { n: number } }): void {
    const n = 512, k = r.height.n / n, H = new Float32Array(n * n), C = new Float32Array(n * n * 3);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let v = 0;
      for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) v += h[(j * k + b) * r.height.n + i * k + a];
      H[j * n + i] = v / (k * k);
    }
    const g = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true })!;
    g.drawImage(picture, 0, 0, n, n);
    const px = g.getImageData(0, 0, n, n).data;
    for (let i = 0; i < n * n; i++) for (let c = 0; c < 3; c++) C[i * 3 + c] = (px[i * 4 + c] / 255) ** 2.2;
    this.rings.push({ h: H, c: C, n, cx: r.cx, cz: r.cz, half: r.half, cell: (2 * r.half) / n });
  }

  /** Draw it again if the eye or the sun has moved enough to show: a millisecond of it in each frame, eight in all, and shown once it is whole; at once
   *  where the eye has jumped (`?shore=whole` always). `sky` gives the light: sun, its direction, the air's take and the sky's table. */
  update(eye: THREE.Vector3, level: number, now: number, sky: { key: THREE.Vector3; dir: THREE.Vector3; ext: THREE.Vector3; table: { data: Uint16Array; w: number; h: number } }): void {
    if (this.under) { if (this.on(this.at.distanceTo(eye) > JUMP ? Infinity : 1)) return; }
    if (!this.rings.length || now - this.when < (this.at.distanceTo(eye) > JUMP ? 0.1 : 0.4)) return;
    if (this.at.distanceTo(eye) < Math.max(1.5, Math.abs(eye.y - level) * 0.05, WHOLE ? 0 : Math.min(10, this.first * 0.02)) && this.sun.distanceToSquared(sky.dir) < (WHOLE ? 1e-6 : 1e-5)) return;
    const whole = WHOLE || this.at.distanceTo(eye) > JUMP;
    this.at.copy(eye); this.sun.copy(sky.dir); this.when = now;
    this.under = this.walk(this.at, level, { key: sky.key.clone(), dir: this.sun, ext: sky.ext.clone(), table: sky.table });
    this.on(whole ? Infinity : 1);
  }
  private under: Generator<undefined, void> | null = null;
  /** metres to the first shore in it: a column of the panorama is a fortieth of that wide there, and until the eye has gone most of one nothing in it has moved */
  private first = 0;

  /** Goes on with what is under way for so many milliseconds. Whether some is left. */
  private on(ms: number): boolean {
    for (const t = performance.now(); this.under; ) {
      if (this.under.next().done) this.under = null;
      else if (performance.now() - t > ms) return true;
    }
    return false;
  }

  private *walk(eye: THREE.Vector3, level: number, sky: Parameters<FarShore['update']>[3]): Generator<undefined, void> {
    const d = this.next, y0 = 2 * level - eye.y, T = sky.table, one = half(1), lit = [0, 0, 0];
    d.fill(0);
    const tops = new Float32Array(64);
    let first = 9e4;
    const key = [sky.key.x, sky.key.y, sky.key.z], ext = [sky.ext.x, sky.ext.y, sky.ext.z];
    // the table runs from the sun round to its far side, and up as the cube root
    const seen = (az: number, up: number, c: number) => 20 * from(T.data[(Math.min(T.h - 1, Math.floor((Math.cbrt(up) * 0.5 + 0.5) * T.h)) * T.w + Math.min(T.w - 1, Math.floor(az * T.w))) * 4 + c]);
    const above = [0, 1, 2].map((c) => seen(0.5, 0.95, c) * 2.4), sunAz = Math.atan2(sky.dir.z, sky.dir.x);
    for (let a = 0; a < AZ; a++) {
      if (a && !(a & 7)) yield;
      const t0 = ((a + 0.5) / AZ) * Math.PI * 2, dx = Math.cos(t0), dz = Math.sin(t0), off = Math.abs(((t0 - sunAz + Math.PI * 5) % (Math.PI * 2)) - Math.PI) / Math.PI;
      const haze = [0, 1, 2].map((c) => seen(off ** (1 / 1.5), 0.012, c));
      let steepest = 0, near = 0, crown = 0;
      let wet = false; // only what lies across the water
      for (let t = 25; t < 90000; t *= 1.045) {
        const x = eye.x + dx * t, z = eye.z + dz * t;
        let r: Far | null = null;
        for (const q of this.rings) if (Math.abs(x - q.cx) < q.half - q.cell * 2 && Math.abs(z - q.cz) < q.half - q.cell * 2) { r = q; break; }
        if (!r) break;
        const u = (x - r.cx + r.half) / r.cell - 0.5, v = (z - r.cz + r.half) / r.cell - 0.5, i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j, k = j * r.n + i, h = r.h;
        const y = (h[k] * (1 - p) + h[k + 1] * p) * (1 - q) + (h[k + r.n] * (1 - p) + h[k + r.n + 1] * p) * q;
        // (the survey is thinned to a cell of many metres here, and a cliff in it is a slope: its height is what that slope climbs to)
        if ((y - level) / t > steepest) { steepest = (y - level) / t; near = t; crown = y - level; } else if (t < near * 5 && (y - level) / t > steepest * 0.5) crown = Math.max(crown, y - level);
        if (y < level + 0.5) { wet ||= y < level; continue; }
        if (!wet) continue;
        // it stands from the water up: under its foot the mirror shows water again, and then whatever is farther out
        const row = (up: number) => Math.sqrt(Math.max(0, Math.atan2(up - y0, t)) / (Math.PI / 2)) * EL, foot = row(level), top = row(y);
        let open = false;
        for (let e = Math.floor(foot); e < Math.min(EL, top) && !open; e++) open = !(from(d[(e * AZ + a) * 4 + 3]) >= 1);
        if (!open) continue;
        if (t < first) first = t;
        const gx = (h[k + 1] - h[k - 1]) / (2 * r.cell), gz = (h[k + r.n] - h[k - r.n]) / (2 * r.cell), l = 1 / Math.hypot(gx, 1, gz);
        const sun = Math.max(0, (sky.dir.y - gx * sky.dir.x - gz * sky.dir.z) * l), air = Math.exp(-Math.max(0, (y + level) / 2) / 1500);
        for (let c = 0; c < 3; c++) {
          const through = Math.exp(-ext[c] * t * air);
          lit[c] = (r.c[k * 3 + c] * (key[c] * sun + above[c])) / Math.PI * through + haze[c] * (1 - through);
        }
        const last = Math.min(EL, Math.ceil(top));
        for (let e = Math.floor(foot); e < last; e++) {
          // the rows of its ridge and of its foot are only partly covered
          const f = Math.min(1, top - e) - Math.max(0, foot - e), o = (e * AZ + a) * 4, was = d[o + 3] ? from(d[o + 3]) : 0, m = Math.max(0, f - was);
          for (let c = 0; c < 3; c++) d[o + c] = half(from(d[o + c]) + lit[c] * m);
          d[o + 3] = f >= 1 ? one : half(Math.max(was, f));
        }
      }
      tops[a >> 2] += crown / 4;
    }
    this.tops.forEach((v, i) => v.fromArray(tops, i * 4));
    this.first = first;
    (this.texture.image.data as unknown as Uint16Array).set(d);
    this.texture.needsUpdate = true;
  }
  private readonly next = new Uint16Array(AZ * EL * 4);
}
