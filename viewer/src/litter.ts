// What people drop in a street, and the wind and the water carry to the kerb: cups, cans, napkins, wrappers, a torn piece of a
// carton. Each is a small thing with folds of its own, for one looks right down at it. How much of it lies here is the city's doing
// (`litter` in photocopy/road_tables.py).
import * as THREE from 'three/webgpu';
import { GLOW, Kit, type V3 } from './props';
import { mulberry } from './random';

class Scraps extends Kit {
  /** Thin stuff, crumpled: a sheet of it `w` by `h`, folded along lines that cross it anyhow, `high` where it stands highest. What lies
   *  between two shares of its length bears a print, and is painted as `print` says. */
  sheet(w: number, h: number, high: number, rnd: () => number, n = 7, band: [number, number] = [2, 2], print: () => void = () => undefined): this {
    const folds = Array.from({ length: 5 }, () => [rnd() * 6.283, rnd() - 0.5, 0.25 + rnd() * 0.5, 0.3 + rnd()]), at: V3[] = [], cut: [number[], number[]] = [[], []];
    const up = (u: number, v: number): number => folds.reduce((t, [a, o, wide, much]) => t + much * Math.max(0, 1 - Math.abs(u * Math.cos(a) + v * Math.sin(a) - o) / wide), 0) / 2.6;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      const u = i / n - 0.5, v = j / n - 0.5, y = up(u, v), draw = 1 - 0.35 * y, torn = i % n && j % n ? 0 : (rnd() - 0.5) * 0.05;
      at.push([(u + torn) * w * draw, 0.003 + y * high * (0.75 + rnd() * 0.5), (v + torn) * h * draw]);
      if (i && j) { const a = (i - 1) * (n + 1) + j - 1, b = i * (n + 1) + j - 1, k = (j - 0.5) / n; cut[k > band[0] && k < band[1] ? 1 : 0].push(a, a + 1, b, b, a + 1, b + 1); }
    }
    cut.forEach((ix, k) => {
      if (!ix.length) return;
      if (k) print();
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(ix.flatMap((i) => at[i]), 3)); g.computeVertexNormals(); // it is all creases
      this.both(g);
    });
    return this;
  }
  /** Thin stuff is seen from behind as well. Its triangles share no corners. */
  private both(g: THREE.BufferGeometry): this {
    const back = g.clone(), N = back.attributes.normal;
    for (let i = 0; i < N.count; i++) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i));
    back.setIndex(Array.from({ length: N.count }, (_, i) => (i % 3 ? (i % 3 === 1 ? i + 1 : i - 1) : i)));
    return this.put(g, new THREE.Matrix4()).put(back, new THREE.Matrix4());
  }
  /** Pressed into a ball in the hand. */
  wad(r: number, rnd: () => number): this {
    const g = new THREE.IcosahedronGeometry(r, 2), P = g.attributes.position, v = new THREE.Vector3(), ways = Array.from({ length: 9 }, () => [new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), 0.55 + rnd() * 0.4] as const);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).normalize();
      let k = 1; for (const [w, cut] of ways) { const d = v.dot(w); if (d > cut) k = Math.min(k, cut / d); } // as if cut by planes
      v.multiplyScalar(r * k); P.setXYZ(i, v.x, Math.max(0.002, v.y * 0.8 + r * 0.62), v.z);
    }
    g.computeVertexNormals();
    return this.put(g, new THREE.Matrix4());
  }
  /** A turned thing on its side, trodden on: `flat` 1 as it was, 0.3 pressed nearly shut, with a kink across it. First how
   *  wide and long the whole of it is, for it comes in parts. */
  fallen([wide, l]: [number, number], profile: [number, number][], flat: number, kink: number, seg = 12): this {
    const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), pinch = flat * (1 - kink * Math.exp(-(((y / l - 0.55) / 0.16) ** 2)));
      P.setXYZ(i, x * (1 + (1 - pinch) * 0.4), Math.max(0.001, z * pinch + wide * flat), y - l / 2);
    }
    g.computeVertexNormals();
    return this.both(g.toNonIndexed());
  }
}

interface Scrap { make: () => THREE.BufferGeometry; share: number; tints: number[] }
const T = GLOW.tint, PAPER = [0xcfccc4, 0xbfbab0, 0xd9d7d1, 0xaaa294], LOUD = [0x93352c, 0x3a5480, 0xb08f3e, 0x476650, 0xb9b9b6, 0x5d4a3e, 0x6f7d8c] /* and trodden dull */;
/** Shapes of each, three to a kind, so that no two alike lie side by side. */
const SCRAPS: Scrap[] = [0, 1, 2].flatMap((i) => {
  const rnd = (): (() => number) => mulberry(9100 + i * 37);
  return [
    { share: 0.26, tints: PAPER, make: () => new Scraps().paint(0xffffff, 0.95, 0, T).wad(0.026 + i * 0.006, rnd()).done() },
    { share: 0.24, tints: PAPER, make: () => { const k = new Scraps().paint(0xffffff, 0.9, 0, T); return k.sheet(0.10 + i * 0.05, 0.13 + i * 0.04, 0.03, rnd(), 8, [0.12, i ? 0.62 : 0.3], () => k.paint(i === 1 ? 0x8d8a84 : 0xa09a90, 0.92)).done(); } },
    { share: 0.20, tints: LOUD, make: () => { const k = new Scraps().paint(0xffffff, 0.38, 0, T); return k.sheet(0.07 + i * 0.03, 0.15, 0.026, rnd(), 8, [0.3, 0.3 + 0.13 * (i + 1)], () => k.paint(0xc4c1b8, 0.4)).done(); } },
    { share: 0.14, tints: [0xd2cec5, 0xc9c5bb, 0x9a7f60, 0x2f4238], make: () => new Scraps(12).paint(0xffffff, 0.7, 0, T).fallen([0.043, 0.113], [[0.001, 0], [0.028, 0], [0.028, 0.002], [0.040, 0.10], [0.0415, 0.102]], [0.95, 0.6, 0.32][i], [0.1, 0.4, 0.2][i]).paint(i ? 0xe8e6e0 : 0x1c1a19, 0.5).fallen([0.043, 0.113], [[0.043, 0.098], [0.043, 0.108], [0.036, 0.113], [0.001, 0.113]], [0.95, 0.6, 0.32][i], 0).done() },
    { share: 0.09, tints: LOUD, make: () => new Scraps(12).paint(0xb9bcbf, 0.35, 0.8).fallen([0.033, 0.122], [[0.001, 0.004], [0.022, 0.001], [0.027, 0.004], [0.032, 0.012]], [0.9, 0.5, 0.28][i], 0).paint(0xffffff, 0.35, 0.3, T).fallen([0.033, 0.122], [[0.032, 0.012], [0.033, 0.03], [0.033, 0.06], [0.033, 0.09], [0.032, 0.108]], [0.9, 0.5, 0.28][i], [0.15, 0.5, 0.1][i]).paint(0xb9bcbf, 0.35, 0.8).fallen([0.033, 0.122], [[0.032, 0.108], [0.026, 0.118], [0.026, 0.122], [0.024, 0.118], [0.001, 0.118]], [0.9, 0.5, 0.28][i], 0).done() },
    { share: 0.07, tints: [0x8f7a60, 0x806b52, 0x9c8a72], make: () => new Scraps().paint(0xffffff, 0.92, 0, T).sheet(0.16 + i * 0.05, 0.22, 0.018, rnd(), 4).done() },
  ];
}).map((s) => ({ ...s, share: s.share / 3 }));

const scrap = (u: number): number => { for (let i = 0; i < SCRAPS.length; i++) if ((u -= SCRAPS[i].share) < 0) return i; return 0; };

const REACH = 32, STEP = 6, MOST = 48000; // corners

/** All of it that is near enough to see, in one mesh that is filled anew every few metres. */
export class Litter {
  private readonly all: number[] = [];
  private readonly shapes = SCRAPS.map((s) => s.make());
  private mesh: THREE.Mesh | null = null;
  private last = new THREE.Vector3(1e9, 0, 0);
  get count(): number { return this.all.length / 6; }

  /** `u` says what it is, and `v` its colour, 0 to 1. */
  add(x: number, y: number, z: number, yaw: number, u: number, v: number): void {
    const k = scrap(u), t = SCRAPS[k].tints;
    this.all.push(x, y, z, yaw, k, t[Math.floor(v * t.length)]);
  }
  build(mat: THREE.Material, into: THREE.Group): void {
    if (!this.all.length) return;
    const g = new THREE.BufferGeometry();
    for (const [k, n] of [['position', 3], ['normal', 3], ['paint', 3], ['stuff', 3], ['at', 4], ['more', 4]] as const) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(MOST * n), n).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(MOST * 3), 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false; this.mesh.visible = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    into.add(this.mesh);
  }
  update(e: THREE.Vector3): void {
    if (!this.mesh || e.distanceToSquared(this.last) < STEP * STEP) return;
    this.last.copy(e);
    const g = this.mesh.geometry, A = g.attributes, at = A.at.array, more = A.more.array, ix = g.index!, near: [number, number][] = [];
    for (let i = 0; i < this.all.length; i += 6) { const d = Math.hypot(this.all[i] - e.x, this.all[i + 1] - e.y, this.all[i + 2] - e.z); if (d < REACH + STEP) near.push([d, i]); }
    near.sort((a, b) => a[0] - b[0]); // if there is too much of it, what is far away stays out
    let n = 0, m = 0;
    for (const [, i] of near) {
      const s = this.shapes[this.all[i + 4]], c = s.attributes.position.count, I = s.index!;
      if (n + c > MOST || m + I.count > ix.count) break;
      for (const k of ['position', 'normal', 'paint', 'stuff']) A[k].array.set(s.attributes[k].array, n * 3);
      for (let k = n; k < n + c; k++) { for (let q = 0; q < 4; q++) at[k * 4 + q] = this.all[i + q]; more[k * 4] = 0; more[k * 4 + 1] = 1; more[k * 4 + 2] = this.all[i + 5]; more[k * 4 + 3] = 0; }
      for (let k = 0; k < I.count; k++) ix.array[m + k] = I.getX(k) + n;
      n += c; m += I.count;
    }
    this.mesh.visible = m > 0;
    g.setDrawRange(0, m);
    for (const b of [...Object.values(A) as THREE.BufferAttribute[], ix]) { b.clearUpdateRanges(); b.addUpdateRange(0, (b === ix ? m : n * b.itemSize)); b.needsUpdate = m > 0; }
  }
}
