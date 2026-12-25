// What a grown plant is made of: four-cornered pieces with ranks, in metres or in its own heights; its wood, its leaves, its
// far shape; and the one picture of numbers all plants of a place are drawn from.
import * as THREE from 'three/webgpu';
import { BARK, BLOT, BODY, NET, SOLID, crowded, single, onSheet, unbroken } from './plant-sheet';

export type R = () => number;
export type C3 = readonly [number, number, number];
export const V = THREE.Vector3, UP = new V(0, 1, 0), GOLDEN = Math.PI * (3 - Math.sqrt(5));
/** pieces of a bush's shade and body, and with the leaves over them; these take over from its sprays far off, starting when so much of it is still drawn */
export const CORE = 15, SHELL = 29, SHELL_IN = 0.09;

export const mixed = (a: C3, b: C3, t: number): C3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Triangles in groups; a group has a middle to shrink to and a rank, and the lowest ranks are kept longest. */
export class Plant {
  /** corners of a card that hangs by its foot alone: it may turn, where a piece of a strap may not */
  private free = new Set<number>();
  p: number[] = []; n: number[] = []; u: number[] = []; hub: number[] = []; tint: number[] = [];
  solid = false;
  /** wind does not move it */
  stiff = false;
  /** it creeps, and lies along a slope */
  clings = false;
  /** cut to one face, by shears: a piece that stays when others go hardly grows, or it stands out of the face as a shard */
  trim = false;
  /** what it wears are pictures of a whole piece of it, and never of many such pieces side by side: those would be patches without a leaf in them */
  faced = false;
  /** it is far wider than tall, so its width says how large it looks */
  mat = false;
  /** how high its flower stalk goes, in its own heights */
  mast = 1;
  /** how tall it was grown to be, metres; 0 if it is the same at any height */
  meant = 0;
  /** and the height at which its leaves are as large as its kind has them */
  leafed = 1e3;
  private groups: { rank: number; idx: number[] }[] = [];
  private cur!: { rank: number; idx: number[] };
  private at = new V();

  group(rank: number, at: THREE.Vector3): void { this.groups.push((this.cur = { rank, idx: [] })); this.at.copy(at); }

  /** occ: how much sky it sees; below 0 it is wood and lets no light through */
  vert(x: number, y: number, z: number, n: THREE.Vector3, u: number, v: number, c: C3, occ: number): number {
    this.p.push(x, y, z); this.n.push(n.x, n.y, n.z); this.u.push(u, v);
    this.hub.push(this.at.x, this.at.y, this.at.z, this.cur.rank); this.tint.push(c[0], c[1], c[2], occ);
    return this.p.length / 3 - 1;
  }
  tri(...i: number[]): void { this.cur.idx.push(...i); }

  /** The whole of a bush in a few faces, for when its sprays are too few and too far to close, and the shade at its foot.
   * It is drawn through the outline of its `tufts`. Ranks below 0 come in as the rest thins out (plants.ts). */
  shell(tufts: { p: THREE.Vector3; len: number }[], leaf: C3, r: R, top: C3 = leaf, H = 1): void {
    this.solid = true;
    const hub = new V(0, 0.12 * H, 0), K = 6, a0 = r() * 6.283, tall = Math.max(...tufts.map((t) => t.p.y + t.len * 0.3)), wide = Math.max(...tufts.map((t) => Math.hypot(t.p.x, t.p.z)));
    // how far out it reaches that way at that height, and how high it stands there
    const reach = (a: number, lo: number, hi: number) => { let q = 0.10 * wide; for (const t of tufts) if (t.p.y > lo * tall && t.p.y < hi * tall) { const d = Math.hypot(t.p.x, t.p.z), c = (t.p.x * Math.cos(a) + t.p.z * Math.sin(a)) / (d || 1); if (c > 0.80) q = Math.max(q, d * c + t.len * 0.25); } return q; };
    const above = (x: number, z: number) => { let y = 0; for (const t of tufts) if (Math.hypot(t.p.x - x, t.p.z - z) < wide * 0.34) y = Math.max(y, t.p.y + t.len * 0.3); return y || tall * 0.5; };
    const turn = Array.from({ length: K * 2 }, (_, i) => a0 + ((i / 2) / K) * 6.283 + (r() - 0.5) * 0.35), foot = turn.map((a) => reach(a, -1, 0.36)), waist = turn.map((a) => reach(a, 0.25, 0.70)), brow = turn.map((a) => reach(a, 0.62, 2)), spread = foot.reduce((t, v, i) => t + Math.max(v, waist[i] * 0.8), 0) / (K * 2);
    for (const net of [false, true]) {
      const rings: number[][] = [], lid: number[] = [], out = net ? 1.10 : 0.84, up = Array(K).fill(0), was = Array.from({ length: K }, () => [0, 0]);
      this.group(net ? -1.2 : -1, hub); // where there is only enough for one of the two, the leafy one
      for (const k of [0, 1, 2]) rings.push(Array.from({ length: K }, (_, i) => {
        const j = i * 2 + (k === 2 ? 1 : 0), a = turn[j], x = Math.cos(a), z = Math.sin(a), f = 0.72 + r() * 0.40, jag = net ? 0.80 + r() * 0.42 : 1, q = [foot, waist, brow][k][j] * [0.88, 1, 0.74][k] * out * jag, y = k === 0 ? -0.04 * tall : k === 1 ? Math.min(0.46 * tall, above(x * q, z * q) * 0.7) : above(x * q, z * q) * (net ? 0.84 + r() * 0.30 : 0.88), hue = k ? mixed(leaf, top, k * 0.4) : leaf;
        if (k) up[i] += Math.hypot(was[i][0] - q, was[i][1] - y);
        was[i] = [q, y];
        // the drawing lies along the slope, and flat on the top, so that its tufts are as large on a mat as on a ball
        const n = new V(x + (r() - 0.5) * 0.5, [0.35, 0.9, 2.2][k], z + (r() - 0.5) * 0.5).normalize(), c: C3 = [hue[0] * f, hue[1] * f, hue[2] * f], cell = net ? NET : BODY, seen = -[0.40, 0.76, 1][k];
        if (k === 2) lid.push(this.vert(x * q, y, z * q, n, ...onSheet(cell, Math.max(-1, Math.min(1, (x * q) / wide)), Math.max(0, Math.min(1, 0.5 + (z * q) / wide / 2))), c, seen));
        return this.vert(x * q, y, z * q, n, ...onSheet(cell, -0.86 + (j % 4) * 0.57, Math.min(1, (up[i] * 0.55) / wide)), c, seen);
      }));
      for (const [lo, hi] of [[rings[0], rings[1]], [rings[1], rings[2]]]) for (let i = 0; i < K; i++) { const e = (i + 1) % K; this.tri(lo[i], lo[e], hi[e], lo[i], hi[e], hi[i]); }
      const t = lid;
      this.tri(t[0], t[1], t[2], t[0], t[2], t[3], t[0], t[3], t[4], t[0], t[4], t[5]);
    }
    this.group(-2, hub);
    const o = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => this.vert(x * spread * 1.1, 0, z * spread * 1.1, UP, ...onSheet(BLOT, x, 0.5 + z * 0.5), [1, 1, 1], -1));
    this.tri(o[0], o[1], o[2], o[0], o[2], o[3]);
  }

  /** The inside of a close plant: `n` of its own sprays or leaves (`cell`, `len` long, `half` that share of it to a side) set within its tufts, in their shade, and never thinned out.
   *  What is seen between them is its wood and the soil under it. A dark body in there showed as a ball wherever leaves were few. */
  heart(tufts: { p: THREE.Vector3 }[], cell: number, n: number, len: number, half: number, c: C3, r: R, in0 = 0.35, in1 = 0.80): void {
    const top = Math.max(...tufts.map((t) => t.p.y));
    for (let i = 0; i < n; i++) {
      const q = tufts[Math.floor(((i * 0.618 + r() * 0.2) % 1) * tufts.length)].p, k = in0 + (in1 - in0) * r() ** 0.6, l = len * (0.8 + r() * 0.4), foot = new V(q.x * k, Math.max(0.01, q.y * (0.45 + 0.45 * r())), q.z * k), out = new V(q.x, 0, q.z).normalize();
      const way = out.clone().multiplyScalar(0.5 + r() * 0.5).addScaledVector(UP, r() * 1.1 - 0.35).add(dirOn(r).multiplyScalar(0.4)).normalize(), a = r() * 6.283;
      this.group(0.010 + 0.03 * r(), foot);
      this.card(foot, way.clone().multiplyScalar(l), new V(Math.cos(a), 0.3, Math.sin(a)).cross(way).normalize().multiplyScalar(l * half), cell, out.addScaledVector(UP, 0.7).normalize(), scale(c, 0.62 + r() * 0.36, (r() - 0.5) * 0.1), 0.30 + 0.30 * (foot.y / top), undefined, 0.8);
    }
  }

  /** A spray: its foot, the way it points, the way its width runs, and how the crown faces there. */
  card(foot: THREE.Vector3, axis: THREE.Vector3, wide: THREE.Vector3, cell: number, n: THREE.Vector3, c: C3, occ: number, tip: C3 = c, deep = 0.5): void {
    const o = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([s, t]) => this.vert(foot.x + axis.x * t + wide.x * s, foot.y + axis.y * t + wide.y * s, foot.z + axis.z * t + wide.z * s, n, ...onSheet(cell, s, t), t ? tip : c, occ * (deep + (1 - deep) * t)));
    for (const v of o) this.free.add(v);
    this.tri(o[0], o[1], o[2], o[0], o[2], o[3]);
  }

  /** A broad leaf as it grows: folded along its middle rib like a boat (`fold`: how far its edges stand up, share of half its width), and its tip bent down by `curl` of its length.
   *  Each half has its own light, which a flat one never has. `up`: the way its upper face looks. */
  leaf(foot: THREE.Vector3, way: THREE.Vector3, up: THREE.Vector3, len: number, half: number, cell: number, c: C3, occ: number, fold = 0.5, curl = 0.3): void {
    const side = new V().crossVectors(way, up).normalize(), face = new V().crossVectors(side, way).normalize(), q = new V(), n = new V(), w = len * half, rib: number[][] = [];
    const rows: [number, number, number][] = curl > 0.12 ? [[0, 0, 0], [0.5, 0.5, 0.06], [1, 0.95, -curl]] : [[0, 0, 0], [1, 1, -curl]];
    for (const [t, on, lift] of rows) {
      const bend = curl > 0.12 ? (t - 0.35) * 1.5 * curl : curl;
      q.copy(foot).addScaledVector(way, len * on).addScaledVector(face, len * lift);
      rib.push([-1, 0, 0, 1].map((s, i) => { // (the rib twice, once for each half)
        n.copy(face).addScaledVector(side, (i < 2 ? 1 : -1) * fold).addScaledVector(way, bend).normalize();
        return this.vert(q.x + (side.x * s + face.x * fold * Math.abs(s)) * w, q.y + (side.y * s + face.y * fold * Math.abs(s)) * w, q.z + (side.z * s + face.z * fold * Math.abs(s)) * w, n, ...onSheet(cell, s, t), c, occ * (0.8 + 0.2 * t));
      }));
    }
    for (let k = 1; k < rib.length; k++) for (const i of [0, 2]) this.tri(rib[k - 1][i], rib[k - 1][i + 1], rib[k][i + 1], rib[k - 1][i], rib[k][i + 1], rib[k][i]);
  }

  /** A slender head of flowers, solid from every side: the middle of a drawing, `s` of it to each side and from `t0` up, stood three times through its own axis. */
  spike(foot: THREE.Vector3, axis: THREE.Vector3, half: number, cell: number, s: number, t0: number, c: C3, tip: C3, occ: number): void {
    const a = new V(1, 0, 0.01).cross(axis).normalize(), b = axis.clone().normalize().cross(a);
    for (let k = 0; k < 3; k++) {
      const w = a.clone().multiplyScalar(Math.cos(k * 1.047)).addScaledVector(b, Math.sin(k * 1.047)), n = a.clone().multiplyScalar(-Math.sin(k * 1.047)).addScaledVector(b, Math.cos(k * 1.047)).addScaledVector(UP, 1.2).normalize();
      const o = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([u, t]) => this.vert(foot.x + axis.x * t + w.x * u * half, foot.y + axis.y * t + w.y * u * half, foot.z + axis.z * t + w.z * u * half, n, ...onSheet(cell, u * s, t0 + (1 - t0) * t), t ? tip : c, occ * (0.8 + 0.2 * t)));
      this.tri(o[0], o[1], o[2], o[0], o[2], o[3]);
    }
  }

  /** The last `n` corners stay as they are set, and neither fold away nor turn to the eye. */
  fixed(n: number): void { for (let v = this.p.length / 3 - n; v < this.p.length / 3; v++) this.free.delete(v); }

  /** A bundle of stems that ends in flowers: a card whose colour changes from the stems' to the flowers' at `t0` to `t1` of its length. */
  stems(foot: THREE.Vector3, axis: THREE.Vector3, wide: THREE.Vector3, cell: number, n: THREE.Vector3, stem: C3, head: C3, occ: number, t0: number, t1: number): void {
    const rows = [0, t0, t1, 1].map((t, i) => [-1, 1].map((s) => this.vert(foot.x + axis.x * t + wide.x * s, foot.y + axis.y * t + wide.y * s, foot.z + axis.z * t + wide.z * s, n, ...onSheet(cell, s, t), i > 1 ? head : i ? stem : scale(stem, 0.4), occ * (0.2 + 0.8 * t))));
    for (let i = 0; i < 3; i++) { const [a, b] = rows[i], [d, e] = rows[i + 1]; this.tri(a, b, e, a, e, d); }
  }

  tube(path: THREE.Vector3[], r0: number, r1: number, sides: number, c: C3, occ: number, worn?: R): void {
    const t = new V(), a = new V(), b = new V(), n = new V(), base: number[][] = [];
    let streak: number[][] | undefined;
    path.forEach((q, i) => {
      t.subVectors(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]).normalize();
      a.set(Math.abs(t.x) > 0.8 ? 0 : 1, 0, Math.abs(t.x) > 0.8 ? 1 : 0);
      b.crossVectors(t, a).normalize(); a.crossVectors(b, t);
      const r = r0 + (r1 - r0) * (i / (path.length - 1)), row: number[] = [];
      streak ??= worn && Array.from({ length: sides }, () => [0.55 + worn() * 0.8, 0.86 + worn() * 0.26]);
      for (let s = 0; s < sides; s++) {
        const w = (s / sides) * Math.PI * 2;
        n.copy(a).multiplyScalar(Math.cos(w)).addScaledVector(b, Math.sin(w));
        // old wood is fluted, and split and stained along its length
        const [dark, deep] = streak ? streak[s] : [1, 1], k = streak ? dark * (0.8 + worn!() * 0.4) : 1, l = r * deep;
        row.push(this.vert(q.x + n.x * l, q.y + n.y * l, q.z + n.z * l, n, ...onSheet(SOLID, 0, 0.5), streak ? [c[0] * k, c[1] * k, c[2] * k] : c, occ));
      }
      base.push(row);
    });
    for (let i = 0; i < path.length - 1; i++) for (let s = 0; s < sides; s++) {
      const e = (s + 1) % sides;
      this.tri(base[i][s], base[i][e], base[i + 1][s], base[i][e], base[i + 1][e], base[i + 1][s]);
    }
  }

  /** Wood of any thickness along a path, its bark drawn round it; under four sides it is a plain thin thing. */
  limb(path: THREE.Vector3[], thick: number[], sides: number, c: C3, occ: number, cell = BARK, shade: (i: number, s: number) => number = () => 1): void {
    const t = new V(), a = new V(1, 0, 0), b = new V(), n = new V(), m = path.length - 1;
    let last: number[] | null = null;
    path.forEach((q, i) => {
      t.subVectors(path[Math.min(i + 1, m)], path[Math.max(i - 1, 0)]).normalize();
      a.addScaledVector(t, -a.dot(t));
      if (a.lengthSq() < 0.05) a.set(t.y, -t.x, 0.3).addScaledVector(t, -(t.y * t.x - t.x * t.y + 0.3 * t.z));
      a.normalize();
      b.crossVectors(t, a);
      const row = Array.from({ length: sides }, (_, s) => {
        const w = (s / sides) * Math.PI * 2, k = shade(i, s);
        n.copy(a).multiplyScalar(Math.cos(w)).addScaledVector(b, Math.sin(w));
        return this.vert(q.x + n.x * thick[i], q.y + n.y * thick[i], q.z + n.z * thick[i], n, ...onSheet(cell, sides < 4 ? 0 : 1 - Math.abs((2 * s) / sides - 1) * 2, cell === SOLID ? 0.5 : i & 1 ? 0.96 : 0.04), [c[0] * k, c[1] * k, c[2] * k], occ);
      });
      if (last) for (let s = 0; s < sides; s++) { const e = (s + 1) % sides; this.tri(last[s], last[e], row[s], last[e], row[e], row[s]); }
      last = row;
    });
  }

  /** One corner of a petal, at (s, t) of its picture. */
  petalAt(p: THREE.Vector3, n: THREE.Vector3, s: number, t: number, c: C3, occ: number, cell: number): number {
    return this.vert(p.x, p.y, p.z, n, ...onSheet(cell, s, t), c, occ);
  }

  /** A strap along a path, tapering. `fold` lifts its edges into a gutter. */
  strap(path: THREE.Vector3[], half: (t: number) => number, wide: THREE.Vector3, c: (t: number) => C3, occ: (t: number) => number, cell = SOLID, fold = 0): void {
    let last: number[] | null = null;
    const t = new V(), n = new V(), m = path.length - 1, across = fold ? [-1, 0, 1] : [-1, 1];
    path.forEach((q, i) => {
      t.subVectors(path[Math.min(i + 1, m)], path[Math.max(i - 1, 0)]).normalize();
      n.crossVectors(wide, t).normalize();
      if (n.y < 0) n.negate();
      const f = i / m, w = half(f), row = across.map((s) => this.vert(q.x + wide.x * w * s + n.x * fold * w * Math.abs(s), q.y + wide.y * w * s + n.y * fold * w * Math.abs(s), q.z + wide.z * w * s + n.z * fold * w * Math.abs(s), n.clone().addScaledVector(wide, s * (fold ? -fold : 0.4)).normalize(),
        ...onSheet(cell, cell === SOLID ? 0 : s, cell === SOLID ? 0.5 : f), c(f), occ(f)));
      if (last) for (let k = 0; k < across.length - 1; k++) this.tri(last[k], last[k + 1], row[k], last[k + 1], row[k + 1], row[k]);
      last = row;
    });
  }

  /** From metres to its own heights. */
  sized(H: number): this {
    for (let i = 0; i < this.p.length; i++) this.p[i] /= H;
    for (let i = 0; i < this.hub.length; i++) if (i % 4 < 3) this.hub[i] /= H;
    return this;
  }

  /** The plant as four-cornered pieces, those kept longest first: what each corner holds, and each piece's rank. */
  quads(): { corners: Float32Array; ranks: Float32Array } {
    this.groups.sort((a, b) => a.rank - b.rank);
    const at: number[] = [], ranks: number[] = [];
    for (const g of this.groups) for (let i = 0; i < g.idx.length; i += 3) {
      const a = g.idx.slice(i, i + 3), b = g.idx.slice(i + 3, i + 6), lone = a.findIndex((v) => !b.includes(v)), other = b.find((v) => !a.includes(v));
      if (b.length === 3 && lone >= 0 && other !== undefined && a.filter((v) => b.includes(v)).length === 2) { at.push(a[(lone + 2) % 3], a[lone], a[(lone + 1) % 3], other); i += 3; } else at.push(a[0], a[1], a[2], a[2]);
      ranks.push(g.rank);
    }
    const o = new Float32Array(at.length * 12), byte = (v: number, m: number) => Math.round(Math.min(1, Math.max(0, v)) * m);
    at.forEach((v, i) => {
      const c = this.tint, k = v * 4;
      // two and three small numbers to a float: whole numbers up to 2^24 are held exactly
      const way = byte(this.n[v * 3] * 0.5 + 0.5, 255) + byte(this.n[v * 3 + 1] * 0.5 + 0.5, 255) * 256 + byte(this.n[v * 3 + 2] * 0.5 + 0.5, 255) * 65536;
      const hue = byte(Math.sqrt(c[k]), 255) + byte(Math.sqrt(c[k + 1]), 255) * 256 + byte(Math.sqrt(c[k + 2]), 255) * 65536;
      const occ = c[k + 3], seen = unbroken(this.u[v * 2], this.u[v * 2 + 1]) ? occ + (occ < 0 ? -2 : 2) : occ; // past 1 it says that there are no gaps to cut
      o.set([this.p[v * 3], this.p[v * 3 + 1], this.p[v * 3 + 2], way, hue, byte(this.u[v * 2], 4095) + byte(this.u[v * 2 + 1], 4095) * 4096, seen, this.hub[k + 3], this.hub[k], this.hub[k + 1], this.hub[k + 2], (this.solid ? 1 : 0) + (this.stiff ? 2 : 0) + (this.clings ? 4 : 0) + (!this.faced && crowded(this.u[v * 2], this.u[v * 2 + 1]) ? 8 : 0) + (this.trim || single(this.u[v * 2], this.u[v * 2 + 1]) ? 16 : 0) + (this.mat ? 32 : 0) + (this.free.has(v) ? 64 : 0) + Math.round(this.meant * 100) * 128], i * 12);
    });
    return { corners: o, ranks: Float32Array.from(ranks) };
  }
}

/** Every plant of a place in one picture of numbers, so that one draw can hold them all. Three texels a corner, 1024 corners to three rows. */
export class Herbarium {
  readonly plants: { first: number; ranks: Float32Array; radius: number; tall: number; solid: boolean; stiff: boolean; mat: boolean; mast: number }[] = [];
  private readonly parts: Float32Array[] = [];
  private n = 0;

  /** radius: how far it spreads, in its own heights; tall: the height it was grown for, metres, or 0 for any */
  add(p: Plant, radius: number, tall = 0): number {
    p.meant = Math.min(tall, p.leafed);
    const { corners, ranks } = p.quads(), whole = Math.ceil(ranks.length / PIECES) * PIECES, d = new Float32Array(whole * 48);
    d.set(corners);
    this.parts.push(d);
    this.plants.push({ first: this.n, ranks, radius, tall, solid: p.solid, stiff: p.stiff, mat: p.mat, mast: p.mast });
    this.n += whole;
    return this.plants.length - 1;
  }

  texture(): THREE.DataTexture {
    const rows = Math.ceil((this.n * 4) / 1024) * 3, d = new Float32Array(1024 * rows * 4);
    let v = 0;
    for (const p of this.parts) for (let i = 0; i < p.length; i += 12, v++) for (let k = 0; k < 3; k++) for (let c = 0; c < 4; c++) d[((((v >> 10) * 3 + k) << 10) + (v & 1023)) * 4 + c] = p[i + k * 4 + c];
    const t = new THREE.DataTexture(d, 1024, rows, THREE.RGBAFormat, THREE.FloatType);
    t.needsUpdate = true;
    return t;
  }
}
export const PIECES = 32; // four-cornered pieces to one instance of the near draw

export const dirOn = (r: R, out = new V()): THREE.Vector3 => {
  const z = r() * 2 - 1, a = r() * 6.283, q = Math.sqrt(1 - z * z);
  return out.set(q * Math.cos(a), z, q * Math.sin(a));
};
/** A flower's colour as its petals wear it. Lit through and through they come out paler than they are, a deep colour most; and a yellow one too bright under a warm sun turns to peach. */
export const petal = (c: C3): C3 => {
  if (Math.max(...c) - Math.min(...c) <= 0.25) return scale(c, 0.83);
  return c[0] > 0.4 && c[1] > 0.3 && c[2] < 0.15 ? [c[0] * 0.34, c[1] * 0.38, c[2] * 0.34] : scale(c, 0.59);
};
export const gauss = (r: R): number => (r() + r() + r() - 1.5) * 1.15;
export const scale = (c: C3, k: number, warm = 0): C3 => [c[0] * k * (1 + warm), c[1] * k, c[2] * k * (1 - warm)];
export const bend = (r: R, a: THREE.Vector3, b: THREE.Vector3, n: number, kink: number): THREE.Vector3[] => Array.from({ length: n + 1 }, (_, i) => {
  const f = i / n, e = i && i < n ? kink : 0, q = a.clone().lerp(b, f);
  q.y += Math.sin(f * Math.PI) * 0.06 * (b.y - a.y);
  return q.add(new V((r() - 0.5) * e, (r() - 0.5) * e * 0.6, (r() - 0.5) * e));
});

