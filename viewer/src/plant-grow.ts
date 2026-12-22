// Brush, ferns, flowers and reeds, each grown from a seed in units of its own height. Every spray knows how early it may be
// dropped, so one plant's first few pieces, however few, are the whole plant drawn more simply.
import * as THREE from 'three/webgpu';
import { mulberry } from './noise';
import { stone } from './plant-sward';

type R = () => number;
type C3 = readonly [number, number, number];
const V = THREE.Vector3, UP = new V(0, 1, 0), GOLDEN = Math.PI * (3 - Math.sqrt(5));
const SAGE = 0, SMALL = 1, BROAD = 2, HEATH = 3, FROND = 4, STALK = 5, SOLID = 6, LITTER = 7, BODY = 8, NET = 9, TWIG = 10, BLOT = 11, COLS = 4, ROWS = 3, CELL = 256;
const SU = 0.625, SV = 1.5 / ROWS; // the middle of the plain cell
/** pieces of a bush's shade and body, and with the leaves over them; these take over from its sprays far off, starting when so much of it is still drawn */
export const CORE = 15, SHELL = 29, SHELL_IN = 0.09;

/** Pictures of sprays, foot at the bottom: rgb = light and hue over the leaf's own colour (half is 1), a = leaf. */
export function sprays(): THREE.DataTexture {
  const cv = document.createElement('canvas');
  cv.width = CELL * COLS;
  cv.height = CELL * ROWS;
  const g = cv.getContext('2d', { willReadFrequently: true })!, r = mulberry(21);
  g.lineCap = 'round';
  const grey = (v: number, warm = 0) => `rgb(${v * (1 + warm)},${v},${v * (1 - warm)})`;
  const twig = (x: number, y: number, a: number, len: number, w: number, v = 62) => {
    g.strokeStyle = grey(v, 0.14);
    g.lineWidth = w;
    g.beginPath(); g.moveTo(x, y);
    const ex = x + Math.sin(a) * len, ey = y - Math.cos(a) * len;
    g.quadraticCurveTo(x + Math.sin(a * 0.5) * len * 0.5, y - Math.cos(a * 0.5) * len * 0.5, ex, ey); g.stroke();
    return [ex, ey];
  };
  const leaf = (x: number, y: number, a: number, len: number, wid: number, v: number, warm: number, blunt = 0.6) => {
    g.save();
    g.translate(x, y); g.rotate(a);
    const q = g.createLinearGradient(-wid, 0, wid, 0);
    q.addColorStop(0, grey(v * 1.10, warm)); q.addColorStop(0.48, grey(v * 0.96, warm)); q.addColorStop(0.52, grey(v * 0.74, warm)); q.addColorStop(1, grey(v * 0.88, warm));
    g.fillStyle = q;
    g.beginPath(); g.moveTo(0, 0);
    g.bezierCurveTo(-wid * 0.9, -len * 0.3, -wid, -len * blunt, 0, -len);
    g.bezierCurveTo(wid, -len * blunt, wid * 0.9, -len * 0.3, 0, 0); g.fill();
    g.restore();
  };
  const cell = (i: number, draw: () => void) => {
    g.save();
    g.beginPath(); g.rect((i % COLS) * CELL + 2, Math.floor(i / COLS) * CELL + 2, CELL - 4, CELL - 4); g.clip();
    g.translate((i % COLS) * CELL + CELL / 2, Math.floor(i / COLS) * CELL + CELL - 4);
    draw();
    g.restore();
  };
  // sagebrush: an upright shoot and its side shoots, crowded with narrow felted leaves that broaden to a blunt tip
  cell(SAGE, () => {
    const ends = [[0, 0, 0.03, 206], [1, -26, -0.44, 150], [1, -40, 0.42, 150], [3, -84, -0.32, 120], [3, -92, 0.34, 116]];
    for (const [x, y, a, L] of ends) twig(x, y, a, L, 2.4, 92);
    const all: [number, number, number, number, number][] = [];
    for (const [x, y, a, L] of ends) for (let t = 0.14; t < 1.02; t += 0.062) for (const s of [-1, 1]) {
      all.push([x + Math.sin(a) * L * t, y - Math.cos(a) * L * t, a + s * (0.95 - t * 0.62) * (0.55 + r() * 0.75), r(), t]);
    }
    all.sort((p, q) => p[3] - q[3]);
    all.forEach(([x, y, a, v, t], i) => leaf(x, y, a, 26 + v * 20 - t * 5, 3.1 + r() * 1.5, 66 + (i / all.length) * 82 + t * 42 + r() * 30, 0.02 + r() * 0.05, 0.98));
  });
  const leafy = (n: number, len: number, wid: number, spread: number, lo: number, hi: number) => () => {
    const arms = [[0, 0, 0, 200], [0, -45, -0.75, 135], [0, -60, 0.72, 135], [0, -115, -0.5, 100], [0, -120, 0.5, 100]];
    for (const [x, y, a, L] of arms) twig(x, y, a, L, 3.6);
    for (let k = 0; k < n; k++) {
      const [x, y, a, L] = arms[k % arms.length], t = 0.12 + ((k * 0.618) % 1) * 0.9, s = k & 1 ? 1 : -1;
      leaf(x + Math.sin(a) * L * t, y - Math.cos(a) * L * t, a + s * (spread + (r() - 0.5) * 0.7), len * (0.7 + r() * 0.5), wid * (0.75 + r() * 0.5), lo + (hi - lo) * (k / n) * (0.6 + r() * 0.5), (r() - 0.4) * 0.12);
    }
  };
  cell(SMALL, leafy(105, 34, 6.6, 0.9, 40, 185));
  cell(BROAD, leafy(62, 46, 11, 1.0, 44, 180));
  cell(HEATH, () => {
    for (let q = 0; q < 11; q++) {
      const a = (q / 10 - 0.5) * 1.15, L = 150 + r() * 80, [ex, ey] = twig((r() - 0.5) * 14, 0, a, L, 2);
      for (let t = 0.12; t < 1; t += 0.02) for (const s of [-1, 1]) leaf(ex * t, ey * t, a + s * (0.55 + r() * 0.4), 12 + r() * 6, 2.3, 74 + r() * 80 + t * 18, 0, 0.8);
    }
  });
  cell(FROND, () => { // foot at the bottom, tip at the top: leaflets either side with air between them, each cut to its rib
    twig(0, 0, 0, 246, 4, 80);
    for (let t = 0.09; t < 0.99; t += 0.05) for (const s of [-1, 1]) {
      const L = 116 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.78)) ** 0.8, y = -t * 246, v = 96 + r() * 50, a = s * 1.22;
      leaf(0, y, a, L, Math.min(4.6, L * 0.10), v, -0.02, 0.35);
      for (let q = 0.1; q < 0.95; q += 0.1) for (const w of [-1, 1]) leaf(Math.sin(a) * L * q, y - Math.cos(a) * L * q, a + w * 0.9, 7.5 * (1.1 - q * 0.8) + 2, 3.6, v * (0.85 + r() * 0.3), -0.02, 0.6);
    }
  });
  cell(STALK, () => { // a seeding or flowering stem
    for (const a of [-0.12, 0.02, 0.15]) {
      twig(0, 0, a, 235, 3, 120);
      for (let t = 0.35; t < 1; t += 0.03) leaf(Math.sin(a) * 235 * t, -Math.cos(a) * 235 * t, a + (r() - 0.5) * 1.8, 15, 3.4, 90 + r() * 80, 0.05, 0.6);
    }
  });
  cell(LITTER, () => { // what lies under trees: dead leaves every way up, needles and bits of twig
    for (let k = 0; k < 90; k++) twig((r() - 0.5) * 236, -8 - r() * 236, r() * 6.283, 14 + r() * 34, 1.8 + r() * 1.6, 60 + r() * 80);
    for (let k = 0; k < 75; k++) { const a = r() * 6.283, q = Math.sqrt(r()) * 104; leaf(Math.cos(a) * q, -126 + Math.sin(a) * q, r() * 6.283, 26 + r() * 24, 6 + r() * 6, 60 + r() * 130, 0.02 + r() * 0.16, 0.55); }
  });
  // the skin of a bush seen from too far to part its leaves: all leaf, no gaps, and the ragged outermost of them to lay over it
  for (const i of [BODY, NET]) cell(i, () => {
    if (i === BODY) { g.fillStyle = grey(34); g.fillRect(-CELL / 2, -CELL, CELL, CELL * 1.1); }
    // in clumps, lit on top and dark between, which is what is left of it from afar
    const clump = Array.from({ length: 30 }, () => [(r() - 0.5) * 262, -r() * 262 + 6, 20 + r() * 18]);
    for (let k = 0; k < 760; k++) {
      const x = (r() - 0.5) * 262, y = -r() * 262 + 14, lit = clump.reduce((s, [a, b, q]) => Math.max(s, Math.max(0, 1 - ((x - a) ** 2 + (y - b) ** 2) / q ** 2) * (0.62 - ((y - b) / q) * 0.5)), 0);
      if (i === NET && (lit < 0.12 || k % 3)) continue;
      const big = i === NET ? 1.4 : 1.15;
      leaf(x, y, (r() - 0.5) * 2.2, (22 + r() * 20) * big, (6 + r() * 5) * big, 24 + (k / 760) * 26 + r() * 44 + lit * 190, (r() - 0.4) * 0.10, 0.6);
    }
  });
  cell(TWIG, () => { // a bare spray of dwarf birch, forking, buds at its joints
    const fork = (x: number, y: number, a: number, len: number, w: number, n: number) => {
      const [ex, ey] = twig(x, y, a, len, w, 96);
      if (n) for (const s of [-1, 0.25, 1]) if (s !== 0.25 || r() < 0.7) fork(x + (ex - x) * (0.55 + r() * 0.45), y + (ey - y) * (0.55 + r() * 0.45), a + s * (0.35 + r() * 0.3), len * (0.6 + r() * 0.2), Math.max(1.9, w * 0.72), n - 1);
    };
    fork(0, 0, 0.05, 96, 4.4, 3); fork(0, 0, -0.45, 84, 3.4, 2);
  });
  cell(BLOT, () => { // shade on the ground, breaking up toward its edge
    for (let k = 0; k < 900; k++) {
      const a = r() * 6.283, q = r() ** 0.75 * 118;
      g.fillStyle = grey(118 + r() * 20);
      g.beginPath(); g.ellipse(Math.cos(a) * q, -126 + Math.sin(a) * q, 13 - q * 0.075, 8 - q * 0.04, r() * 6.283, 0, 6.283); g.fill();
    }
  });
  g.fillStyle = 'rgb(128,128,128)';
  g.fillRect((SOLID % COLS) * CELL, CELL, CELL, CELL);
  const im = g.getImageData(0, 0, cv.width, cv.height), d = im.data;
  // give the gaps the leaves' colour, so that small copies don't darken at the edges
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 200) { const k = d[i + 3] / 200; for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * k + 104 * (1 - k); }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer), cv.width, cv.height);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

const mixed = (a: C3, b: C3, t: number): C3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Triangles in groups; a group has a middle to shrink to and a rank, and the lowest ranks are kept longest. */
export class Plant {
  p: number[] = []; n: number[] = []; u: number[] = []; hub: number[] = []; tint: number[] = [];
  solid = false;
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
   * `lobes` are its masses; the shell is drawn through their outline. Ranks below 0 come in as the rest thins out (plants.ts). */
  shell(lobes: { c: THREE.Vector3; r: THREE.Vector3 }[], leaf: C3, r: R, top: C3 = leaf): void {
    this.solid = true;
    const hub = new V(0, 0.12, 0), K = 6, a0 = r() * 6.283, full = (x: number, y: number, z: number) => lobes.some((l) => ((x - l.c.x) / l.r.x) ** 2 + ((y - l.c.y) / l.r.y) ** 2 + ((z - l.c.z) / l.r.z) ** 2 < 1);
    const wide = Math.max(...lobes.map((l) => Math.hypot(l.c.x, l.c.z) + Math.max(l.r.x, l.r.z)));
    let spread = 0;
    const tall = Math.min(1.05, 0.5 / wide); // leaves as long as they are broad, on a low bush too
    for (const net of [false, true]) {
      const rings: number[][] = [], out = net ? 1.18 : 0.80;
      this.group(net ? -1 : -1.2, hub);
      for (const [y, at, up, occ, k] of [[-0.10, 0.22, 0.35, 0.12, 0.72], [0.42, 0.42, 0.9, 0.52, 0.94], [0.80, 0.74, 2.2, 1, 0.90]]) rings.push(Array.from({ length: K }, (_, i) => {
        const a = a0 + ((i + (y > 0.6 ? 0.5 : 0)) / K) * 6.283 + (r() - 0.5) * 0.45, x = Math.cos(a), z = Math.sin(a), f = 0.72 + r() * 0.40;
        let q = wide;
        while (q > 0.14 && !full(x * q, at, z * q)) q -= 0.03;
        if (y < 0.6 && !net) spread += q;
        const hue = y > 0.3 ? mixed(leaf, top, y > 0.6 ? 0.8 : 0.4) : leaf;
        return this.vert(x * q * k * out, y * (y > 0.6 ? 0.82 + r() * 0.3 : 1) * (net ? 1.12 : 0.88), z * q * k * out, new V(x + (r() - 0.5) * 0.5, up, z + (r() - 0.5) * 0.5).normalize(), ((net ? NET : BODY) % COLS) / COLS + 0.03 + (((i + (y > 0.6 ? 0.5 : 0)) % 2) * 0.13), (2 + 0.96 - Math.max(0, y) * tall) / ROWS, [hue[0] * f, hue[1] * f, hue[2] * f], -occ);
      }));
      for (const [lo, hi] of [[rings[0], rings[1]], [rings[1], rings[2]]]) for (let i = 0; i < K; i++) { const e = (i + 1) % K; this.tri(lo[i], lo[e], hi[e], lo[i], hi[e], hi[i]); }
      const t = rings[2];
      this.tri(t[0], t[1], t[2], t[0], t[2], t[3], t[0], t[3], t[4], t[0], t[4], t[5]);
    }
    this.group(-2, hub);
    const u = (BLOT % COLS) / COLS, w = Math.min(wide, spread / (K * 2)) * 1.05, o = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => this.vert(x * w, 0, z * w, UP, u + 0.125 + x * 0.118, (2.5 + z * 0.482) / ROWS, [1, 1, 1], -1));
    this.tri(o[0], o[1], o[2], o[0], o[2], o[3]);
  }

  /** A spray: its foot, the way it points, the way its width runs, and how the crown faces there. */
  card(foot: THREE.Vector3, axis: THREE.Vector3, wide: THREE.Vector3, cell: number, n: THREE.Vector3, c: C3, occ: number, tip: C3 = c): void {
    const u0 = (cell % COLS) / COLS, v0 = Math.floor(cell / COLS) / ROWS, o: number[] = [];
    for (const [s, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      o.push(this.vert(foot.x + axis.x * t + wide.x * s, foot.y + axis.y * t + wide.y * s, foot.z + axis.z * t + wide.z * s, n,
        u0 + ((s + 1) / 2) * 0.236 + 0.007, v0 + ((1 - t) * 0.964 + 0.018) / ROWS, t ? tip : c, occ * (0.5 + 0.5 * t)));
    }
    this.tri(o[0], o[1], o[2], o[0], o[2], o[3]);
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
        row.push(this.vert(q.x + n.x * l, q.y + n.y * l, q.z + n.z * l, n, SU, SV, streak ? [c[0] * k, c[1] * k, c[2] * k] : c, occ));
      }
      base.push(row);
    });
    for (let i = 0; i < path.length - 1; i++) for (let s = 0; s < sides; s++) {
      const e = (s + 1) % sides;
      this.tri(base[i][s], base[i][e], base[i + 1][s], base[i][e], base[i + 1][e], base[i + 1][s]);
    }
  }

  /** A strap along a path, tapering; cell < 0 is plain. */
  strap(path: THREE.Vector3[], half: (t: number) => number, wide: THREE.Vector3, c: (t: number) => C3, occ: (t: number) => number, cell = -1): void {
    let last: number[] | null = null;
    const t = new V(), n = new V(), m = path.length - 1, u0 = (cell % COLS) / COLS, v0 = Math.floor(cell / COLS) / ROWS;
    path.forEach((q, i) => {
      t.subVectors(path[Math.min(i + 1, m)], path[Math.max(i - 1, 0)]).normalize();
      n.crossVectors(wide, t).normalize();
      if (n.y < 0) n.negate();
      const f = i / m, w = half(f), row = [-1, 1].map((s) => this.vert(q.x + wide.x * w * s, q.y + wide.y * w * s, q.z + wide.z * w * s, n.clone().addScaledVector(wide, s * 0.4).normalize(),
        cell < 0 ? SU : u0 + ((s + 1) / 2) * 0.236 + 0.007, cell < 0 ? SV : v0 + ((1 - f) * 0.964 + 0.018) / ROWS, c(f), occ(f)));
      if (last) this.tri(last[0], last[1], row[0], last[1], row[1], row[0]);
      last = row;
    });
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
      o.set([this.p[v * 3], this.p[v * 3 + 1], this.p[v * 3 + 2], way, hue, byte(this.u[v * 2], 4095) + byte(this.u[v * 2 + 1], 4095) * 4096, c[k + 3], this.hub[k + 3], this.hub[k], this.hub[k + 1], this.hub[k + 2], this.solid ? 1 : 0], i * 12);
    });
    return { corners: o, ranks: Float32Array.from(ranks) };
  }
}

/** Every plant of a place in one picture of numbers, so that one draw can hold them all. Three texels a corner, 1024 corners to three rows. */
export class Herbarium {
  readonly plants: { first: number; ranks: Float32Array; radius: number; solid: boolean }[] = [];
  private readonly parts: Float32Array[] = [];
  private n = 0;

  /** radius: how far it spreads, in its own heights */
  add(p: Plant, radius: number): number {
    const { corners, ranks } = p.quads(), whole = Math.ceil(ranks.length / PIECES) * PIECES, d = new Float32Array(whole * 48);
    d.set(corners);
    this.parts.push(d);
    this.plants.push({ first: this.n, ranks, radius, solid: p.solid });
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

const dirOn = (r: R, out = new V()): THREE.Vector3 => {
  const z = r() * 2 - 1, a = r() * 6.283, q = Math.sqrt(1 - z * z);
  return out.set(q * Math.cos(a), z, q * Math.sin(a));
};
const scale = (c: C3, k: number, warm = 0): C3 => [c[0] * k * (1 + warm), c[1] * k, c[2] * k * (1 - warm)];
const bend = (r: R, a: THREE.Vector3, b: THREE.Vector3, n: number, kink: number): THREE.Vector3[] => Array.from({ length: n + 1 }, (_, i) => {
  const f = i / n, e = i && i < n ? kink : 0, q = a.clone().lerp(b, f);
  q.y += Math.sin(f * Math.PI) * 0.06 * (b.y - a.y);
  return q.add(new V((r() - 0.5) * e, (r() - 0.5) * e * 0.6, (r() - 0.5) * e));
});

interface Mound { cards: number; size: number; lobes: number; wide: number; under: number; up: number; bare: number; stems: number; kink: number; cells: number[]; stalks: number; wood: C3; aspect: number }
const MOUNDS: Record<string, Mound> = {
  shrub: { cards: 1700, size: 0.112, lobes: 11, wide: 0.66, under: 0.03, up: 0.45, bare: 0.17, stems: 13, kink: 0.05, cells: [SMALL, BROAD, SMALL], stalks: 0, wood: [.085, .068, .050], aspect: 0.48 },
  cushion: { cards: 1700, size: 0.16, lobes: 6, wide: 0.98, under: 0.02, up: 0.8, bare: 0.10, stems: 6, kink: 0.08, cells: [HEATH, SMALL, HEATH], stalks: 0, wood: [.070, .055, .042], aspect: 0.45 },
};

/** A bush: lobes of different heights, sprays on their faces, dark crooked stems from one foot. */
function mound(kind: string, seed: number, leaf: C3, bloom: C3 | null): Plant {
  const o = MOUNDS[kind], r = mulberry(seed), g = new Plant(), L: { c: THREE.Vector3; r: THREE.Vector3 }[] = [];
  const a0 = r() * 6.283;
  for (let i = 0; i < o.lobes; i++) {
    const mid = i === 0, a = a0 + (i / (o.lobes - 1)) * 6.283 + (r() - 0.5) * 0.9, off = mid ? 0 : o.wide * (0.34 + r() * 0.26);
    const top = mid ? 0.94 : 0.52 + r() * 0.42, low = o.under * (0.4 + r() * 1.3), w = o.wide * (0.34 + r() * 0.16);
    L.push({ c: new V(Math.cos(a) * off, (top + low) / 2, Math.sin(a) * off), r: new V(w, (top - low) / 2, w * (0.85 + r() * 0.3)) });
  }
  const inside = (p: THREE.Vector3, k: number, skip = -1) => L.some((l, i) => i !== skip && ((p.x - l.c.x) / l.r.x) ** 2 + ((p.y - l.c.y) / l.r.y) ** 2 + ((p.z - l.c.z) / l.r.z) ** 2 < k);
  // light that finds its way down to a point: five ways out of the crown
  const ways = [new V(0, 1, 0), new V(0.65, 0.76, 0), new V(-0.65, 0.76, 0), new V(0, 0.76, 0.65), new V(0, 0.76, -0.65)], q = new V();
  const sky = (p: THREE.Vector3) => ways.reduce((s, w) => {
    let deep = 0;
    for (let k = 1; k <= 7; k++) if (inside(q.copy(p).addScaledVector(w, k * 0.075), 0.92)) deep++;
    return s + Math.exp(-deep * 0.42);
  }, 0) / 5;
  g.shell(L, scale(leaf, 0.85), r, bloom ? mixed(leaf, bloom, bloom[1] > 0.3 ? 0.2 : 0.7) : undefined);
  const area = L.reduce((s, l) => s + l.r.x * l.r.y, 0), f = new V(), n = new V(), ax = new V(), wd = new V(), feet: THREE.Vector3[] = [];
  L.forEach((l, li) => {
    const m = Math.round((o.cards * 1.7 * l.r.x * l.r.y) / area), ph = r() * 6.283;
    for (let i = 0; i < m; i++) {
      const v = 1 - (2 * (i + 0.5)) / m, s = Math.sqrt(1 - v * v), th = i * GOLDEN + ph, deep = r() < 0.24 ? 0.55 + r() * 0.25 : 0.86 + r() * 0.2;
      f.set(l.c.x + s * Math.cos(th) * l.r.x * deep, l.c.y + v * l.r.y * deep, l.c.z + s * Math.sin(th) * l.r.z * deep);
      n.set((s * Math.cos(th)) / l.r.x, v / l.r.y, (s * Math.sin(th)) / l.r.z).normalize();
      if (f.y < 0.03 || (n.y < -0.45 && r() < 0.8) || inside(f, 0.74, li)) continue;
      const lump = Math.sin(f.x * 13 + seed) * Math.sin(f.y * 11 + 2) * Math.sin(f.z * 12 + 1);
      if (lump * 0.5 + 0.5 < o.bare * (0.75 + r() * 0.5) && deep > 0.85) continue;
      const len = o.size * (0.7 + r() * 0.65), b = r() * 6.283;
      ax.copy(n).multiplyScalar(1 - o.up * 0.6).addScaledVector(UP, o.up).add(dirOn(r).multiplyScalar(0.42)).normalize();
      wd.set(Math.cos(b), 0, Math.sin(b)).cross(ax).normalize().multiplyScalar(len * o.aspect);
      const occ = Math.min(1, sky(f) * (deep > 0.8 ? 1 : 0.55)), top = f.y > 0.45 && n.y > 0.1;
      const c = scale(leaf, 0.85 * (0.78 + r() * 0.44), (r() - 0.45) * 0.14), tip = bloom && top && r() < (bloom[1] > 0.3 ? 0.22 : 0.7) ? scale(bloom, 0.7 + r() * 0.6) : c;
      f.addScaledVector(ax, -len * 0.45);
      if (i % 9 === 0) feet.push(f.clone());
      g.group(r(), f);
      g.card(f, ax.multiplyScalar(len), wd, o.cells[Math.floor(r() * o.cells.length)], n.clone().multiplyScalar(0.8).add(dirOn(r).multiplyScalar(0.35)).addScaledVector(UP, 0.35).normalize(), c, 0.16 + 0.84 * occ, tip);
    }
  });
  for (let i = 0; i < o.stems; i++) {
    const l = L[i % L.length], a = (i / o.stems) * 6.283 + r(), e = l.c.clone().add(new V((r() - 0.5) * l.r.x, l.r.y * 0.35, (r() - 0.5) * l.r.z));
    const path = bend(r, new V(Math.cos(a) * 0.05, -0.05, Math.sin(a) * 0.05), e, 5, o.kink), thick = 0.020 + r() * 0.016;
    g.group(i < 2 ? 0.09 : 0.06 + r() * 0.5, e.clone().multiplyScalar(0.5));
    g.tube(path, thick, thick * 0.35, 5, scale(o.wood, 0.7 + r() * 0.7), -0.55);
    for (let k = 0; k < 3; k++) {
      const s = path[2 + Math.floor(r() * 3)], to = feet.length ? feet[Math.floor(r() * feet.length)] : e;
      if (s.distanceTo(to) > 0.5) continue;
      g.group(0.3 + r() * 0.6, s);
      g.tube(bend(r, s, to, 3, o.kink * 0.6), thick * 0.5, 0.003, 3, scale(o.wood, 0.9 + r()), -0.6);
    }
  }
  for (let i = 0; i < o.stalks; i++) {
    const l = L[Math.floor(r() * L.length)], a = r() * 6.283, d = Math.sqrt(r()) * 0.7, s = new V(l.c.x + Math.cos(a) * d * l.r.x, l.c.y + l.r.y * Math.sqrt(1 - d * d) - 0.04, l.c.z + Math.sin(a) * d * l.r.z);
    if (inside(s, 0.6)) continue;
    const len = 0.12 + r() * 0.14, ax2 = dirOn(r).multiplyScalar(0.22).add(UP).normalize().multiplyScalar(len), b = r() * 6.283;
    g.group(0.25 + r() * 0.75, s);
    g.card(s, ax2, new V(Math.cos(b), 0, Math.sin(b)).multiplyScalar(len * 0.16), STALK, UP, scale([.19, .168, .105], 0.8 + r() * 0.4), 0.95);
  }
  return g;
}

/**
 * Big sagebrush, after the plants of the wyoming island: several lobes of different heights, never a dome; a shaggy skin of
 * upright sprays, long and short, over dark crooked wood that shows where the crown is open; dry flower stalks above it.
 * H: how tall it is meant to stand, metres; R: how far it spreads, in its own heights.
 */
function sagebrush(seed: number, leaf: C3, H: number, R: number): Plant {
  const r = mulberry(seed), g = new Plant(), m = 1 / H, L: { c: THREE.Vector3; r: THREE.Vector3 }[] = [], gauss = () => (r() + r() + r() - 1.5) * 1.15;
  const K = Math.round(4 + R * H * 3.2), a0 = r() * 6.283, shy = r() * 6.283;
  for (let k = 0; k < K; k++) {
    const mid = k === 0, a = a0 + (k / (K - 1)) * 6.283 + (r() - 0.5) * 0.9, thin = Math.cos(a - shy) > 0.6 ? 0.75 : 1;
    const off = mid ? R * 0.08 : R * (0.42 + r() * 0.26) * thin, w = mid ? R * 0.52 : (R - off) * (0.86 + r() * 0.3), top = mid ? 0.95 : 0.50 + r() * 0.44, low = top * (0.03 + r() * 0.17);
    L.push({ c: new V(Math.cos(a) * off, (top + low) / 2, Math.sin(a) * off), r: new V(w * (0.85 + r() * 0.3), (top - low) / 2, w * (0.85 + r() * 0.3)) });
  }
  const inside = (p: THREE.Vector3, k: number, skip = -1) => L.some((l, i) => i !== skip && ((p.x - l.c.x) / l.r.x) ** 2 + ((p.y - l.c.y) / l.r.y) ** 2 + ((p.z - l.c.z) / l.r.z) ** 2 < k);
  const ways = [new V(0, 1, 0), new V(0.65, 0.76, 0), new V(-0.65, 0.76, 0), new V(0, 0.76, 0.65), new V(0, 0.76, -0.65)], q = new V();
  const sky = (p: THREE.Vector3) => ways.reduce((s, w, i) => {
    let deep = 0;
    for (let k = 0; k < 6; k++) if (inside(q.copy(p).addScaledVector(w, (0.02 + k * 0.09) * m), 0.90)) deep++;
    return s + Math.exp(-deep * 0.62) * (i ? 1 : 2);
  }, 0) / 6;
  g.shell(L, scale(leaf, 0.98), mulberry(seed + 1));
  const lumps = (p: THREE.Vector3, f: number, o: number) => Math.sin(p.x * H * f + o + Math.sin(p.z * H * f * 0.7 + o)) * Math.sin(p.y * H * f * 1.1 + o * 2.3) * Math.sin(p.z * H * f + o * 1.7 + Math.sin(p.x * H * f * 0.6));
  const f = new V(), n = new V(), ax = new V(), wd = new V(), feet: THREE.Vector3[] = [], gap = 0.050 * m * Math.min(1.35, Math.max(1, Math.sqrt(R * H))), tone = 0.92 + r() * 0.16;
  L.forEach((l, li) => {
    const area = 4 * Math.PI * (((l.r.x * l.r.y) ** 1.6 * 2 + (l.r.x * l.r.z) ** 1.6) / 3) ** (1 / 1.6), N = Math.ceil((area / gap ** 2) * 1.35), ph = r() * 6.283;
    for (let i = 0; i < N; i++) {
      const v = 1 - (2 * (i + 0.5)) / N, s = Math.sqrt(1 - v * v), th = i * GOLDEN + ph, body = r() < 0.26, deep = body ? 0.62 + r() * 0.2 : 1;
      f.set(l.c.x + s * Math.cos(th) * l.r.x * deep, l.c.y + v * l.r.y * deep, l.c.z + s * Math.sin(th) * l.r.z * deep);
      n.set((s * Math.cos(th)) / l.r.x, v / l.r.y, (s * Math.sin(th)) / l.r.z).normalize();
      if (n.y < -0.42 || (n.y < -0.1 && r() < 0.5)) continue;
      const rough = lumps(f, 4.2, seed) * 0.085 + lumps(f, 11, seed + 3) * 0.035;
      if (!body && lumps(f, 3.1, seed + 9) > 0.46 + r() * 0.12) continue; // open here: the wood shows through
      f.addScaledVector(n, rough * m);
      if (f.y < 0.035 || inside(f, 0.80, li)) continue;
      const len = 0.142 * m * (0.55 + r() * 0.95) * (body ? 1.1 : 1), lean = 0.52 * (1 - 0.45 * Math.max(0, n.y)), b = r() * 6.283;
      ax.set(n.x * lean + gauss() * 0.2, 1 + Math.min(0, n.y) * 0.5, n.z * lean + gauss() * 0.2).normalize();
      wd.set(Math.cos(b), 0, Math.sin(b)).cross(ax).normalize().multiplyScalar(len * 0.46);
      const light = Math.min(1, sky(f) * (body ? 0.6 : 1.1)), k = tone * (0.84 + r() * 0.36), old = r() < 0.08;
      const foot = old ? scale([.150, .120, .082], k * 0.8) : scale(leaf, k * 0.62, 0.05), tip = old ? scale([.24, .20, .135], k) : scale(leaf, k * 1.16, (r() - 0.5) * 0.10);
      f.addScaledVector(ax, -len * 0.62);
      if (i % 11 === 0) feet.push(f.clone().addScaledVector(ax, len * 0.2));
      g.group(body ? 0.25 + r() * 0.75 : r() ** 1.15, f);
      g.card(f, ax.multiplyScalar(len), wd, SAGE, n.clone().multiplyScalar(0.75).add(dirOn(r).multiplyScalar(0.4)).addScaledVector(UP, 0.4).normalize(), foot, 0.10 + 0.90 * light, tip);
    }
  });
  // wood: several stems from their own feet, each forking in angles to the lobes and on to the sprays
  const wood = (k: number): C3 => scale(r() < 0.2 ? [.20, .18, .155] : [.082, .070, .058], k);
  for (let i = 0; i < K + 4; i++) {
    const l = L[i % K], a = Math.atan2(l.c.z, l.c.x) + gauss() * 0.4, fr = R * (0.04 + r() * 0.07), e = l.c.clone().add(new V(gauss() * l.r.x * 0.5, l.r.y * (0.1 + r() * 0.4), gauss() * l.r.z * 0.5));
    const path = bend(r, new V(Math.cos(a) * fr, -0.05, Math.sin(a) * fr), e, 6, 0.10), thick = (0.014 + r() * 0.012) * m * Math.min(1.3, R * H + 0.4);
    g.group(i < 2 ? 0.03 : 0.06 + r() * 0.5, e.clone().multiplyScalar(0.5));
    g.tube(path, thick, thick * 0.45, 5, wood(0.8 + r() * 0.5), -0.62);
    const close = feet.filter((v) => v.distanceTo(e) < R * 0.55);
    for (let k = 0; k < 9 && close.length; k++) {
      const s = path[2 + Math.floor(r() * 5)], to = close[Math.floor(r() * close.length)];
      g.group(0.15 + r() * 0.7, s);
      g.tube(bend(r, s, to, 3, 0.05), thick * 0.42, 0.0022 * m, 3, wood(0.9 + r() * 0.7), -0.7);
    }
  }
  // stalks of this year and last, on the parts of the crown that flower, leaning the way the plant leans
  const way = new V(gauss() * 0.16, 1, gauss() * 0.16);
  for (let i = 0; i < 70 * R * H; i++) {
    const l = L[Math.floor(r() * K)], a = r() * 6.283, d = Math.sqrt(r()) * 0.8, s = new V(l.c.x + Math.cos(a) * d * l.r.x, l.c.y + l.r.y * Math.sqrt(1 - d * d), l.c.z + Math.sin(a) * d * l.r.z);
    if (inside(s, 0.7) || lumps(s, 2.2, seed + 5) < -0.05) continue;
    const len = (0.12 + 0.24 * r() ** 1.3) * m, b = r() * 6.283;
    s.y -= len * 0.12;
    g.group(0.2 + r() * 0.8, s);
    g.card(s, way.clone().add(dirOn(r).multiplyScalar(0.2)).normalize().multiplyScalar(len), new V(Math.cos(b), 0, Math.sin(b)).multiplyScalar(len * 0.17), STALK, UP, scale(r() < 0.25 ? [.17, .155, .13] : [.29, .25, .155], 0.8 + r() * 0.4), 0.95);
  }
  return g;
}

/** A knee-high clump of thin stems from one root, leaning apart: young willow; or, with no leaf, dwarf birch in winter. */
function wands(seed: number, leaf: C3, bare: boolean): Plant {
  const r = mulberry(seed), g = new Plant(), n = bare ? 9 : 13, L: { c: THREE.Vector3; r: THREE.Vector3 }[] = [];
  for (let i = 0; i < n; i++) {
    const a = i * GOLDEN + r() * 0.6, q = Math.sqrt((i + 0.5) / n), foot = new V(Math.cos(a) * q * 0.14, -0.04, Math.sin(a) * q * 0.14), h = (1 - q * q * 0.4) * (0.75 + r() * 0.3), out = q * (0.22 + r() * 0.26) * (bare ? 1.9 : 1), top = new V(foot.x + Math.cos(a) * out, h, foot.z + Math.sin(a) * out), path = bend(r, foot, top, 4, 0.03), rank = (i / n) * 0.5;
    if (i % 4 === 0) L.push({ c: new V(top.x * 0.8, h * 0.56, top.z * 0.8), r: new V(0.26, h * 0.44, 0.26) });
    g.group(rank, foot);
    g.tube(path, bare ? 0.0065 : 0.008, bare ? 0.0025 : 0.003, 3, bare ? scale(leaf, 0.8 + r() * 0.5) : scale([.115, .075, .045], 0.8 + r() * 0.5), -0.75);
    for (let k = 0; k < (bare ? 2 : 11); k++) {
      const t = bare ? 0.3 + k * 0.4 : 0.2 + (k / 11) * 0.8, m = Math.min(3, Math.floor(t * 4)), s = path[m].clone().lerp(path[m + 1], t * 4 - m), b = r() * 6.283, len = bare ? 0.46 + r() * 0.3 : 0.17 + r() * 0.12;
      const ax = path[m + 1].clone().sub(path[m]).normalize().addScaledVector(new V(Math.cos(b), 0.2, Math.sin(b)), bare ? 0.45 : 0.75).normalize(), wd = new V(Math.cos(b + 1.3), 0, Math.sin(b + 1.3)).cross(ax).normalize().multiplyScalar(len * (bare ? 0.5 : 0.36));
      g.group(rank + r() * (1 - rank), s);
      g.card(s, ax.clone().multiplyScalar(len), wd, bare ? TWIG : r() < 0.3 ? BROAD : SMALL, new V(Math.cos(a) * 0.5, 0.8, Math.sin(a) * 0.5).normalize(), scale(leaf, bare ? 0.7 + r() * 0.6 : (0.72 + r() * 0.5) * (0.7 + t * 0.4), (r() - 0.45) * 0.12), bare ? -0.95 : 0.45 + t * 0.55);
    }
  }
  if (!bare) g.shell(L, scale(leaf, 0.9), r);
  return g;
}

/** A young tree: one thin stem and a few open tiers. */
function sapling(seed: number, leaf: C3): Plant {
  const r = mulberry(seed), g = new Plant(), top = new V((r() - 0.5) * 0.16, 1, (r() - 0.5) * 0.16), path = bend(r, new V(0, -0.03, 0), top, 5, 0.02);
  g.group(0, new V());
  g.tube(path, 0.009, 0.003, 5, [.075, .062, .046], -0.7);
  for (let i = 0; i < 15; i++) {
    const t = 0.24 + (i / 15) * 0.72, a = i * GOLDEN + r() * 0.5, from = path[Math.floor(t * 5)].clone().lerp(path[Math.floor(t * 5) + 1] ?? top, (t * 5) % 1), out = (0.34 - 0.26 * t) * (0.8 + r() * 0.4), end = from.clone().add(new V(Math.cos(a) * out, out * (0.35 + r() * 0.3), Math.sin(a) * out));
    g.group(0.05 + r() * 0.3, from);
    g.tube([from, end], 0.0032, 0.0014, 3, [.07, .058, .042], -0.7);
    for (let k = 0; k < 6; k++) {
      const s = from.clone().lerp(end, 0.35 + (k / 6) * 0.65), len = 0.085 + r() * 0.05, ax = new V(Math.cos(a), 0.25, Math.sin(a)).add(dirOn(r).multiplyScalar(0.8)).normalize(), wd = new V(-ax.z, (r() - 0.5) * 0.6, ax.x).normalize().multiplyScalar(len * 0.5);
      g.group(r(), s);
      g.card(s, ax.multiplyScalar(len), wd, r() < 0.5 ? BROAD : SMALL, new V(ax.x * 0.3, 1, ax.z * 0.3).normalize(), scale(leaf, 0.8 + r() * 0.5, (r() - 0.4) * 0.12), 0.7 + 0.3 * t);
    }
  }
  return g;
}

/** What has fallen, a square pace of it: dead leaves in patches, twigs lying across each other, now and then a longer branch. */
function litter(seed: number): Plant {
  const r = mulberry(seed), g = new Plant(), lie = (d: number) => { const a = r() * 6.283, q = Math.sqrt(r()) * d; return new V(Math.cos(a) * q, 0, Math.sin(a) * q); };
  for (let i = 0; i < 10; i++) {
    const at = lie(0.55), a = r() * 6.283, l = 0.30 + r() * 0.22, ax = new V(Math.cos(a) * l, 0, Math.sin(a) * l), w = new V(-Math.sin(a) * l * 0.5, 0.01, Math.cos(a) * l * 0.5);
    at.y = 0.012 + i * 0.002;
    g.group(0.2 + r() * 0.8, at);
    g.card(at, ax, w, LITTER, UP, scale([.098, .074, .046], 0.6 + r() * 0.8, (r() - 0.5) * 0.2), 1);
  }
  for (let i = 0; i < 16; i++) {
    const at = lie(0.6), a = r() * 6.283, l = i < 2 ? 0.5 + r() * 0.5 : 0.12 + r() * 0.3, th = i < 2 ? 0.009 : 0.003 + r() * 0.003, e = at.clone().add(new V(Math.cos(a) * l, 0, Math.sin(a) * l)), c = scale([.105, .082, .060], 0.6 + r() * 0.9);
    at.y = th * 0.6; e.y = th * 0.6 + r() * 0.05;
    const p = bend(r, at, e, 4, 0.05);
    g.group(i < 2 ? 0.02 : r() * 0.6, at);
    g.tube(p, th, th * 0.5, 4, c, -0.9);
    if (l > 0.25) for (let k = 0; k < 2; k++) { const s = p[1 + k], b = a + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.5); g.tube([s, s.clone().add(new V(Math.cos(b) * l * 0.35, 0.015, Math.sin(b) * l * 0.35))], th * 0.6, th * 0.25, 3, c, -0.9); }
  }
  return g;
}

/** A log a flood left: barkless and grey, broken limbs, its root end flared. Its length is one. */
function driftwood(seed: number): Plant {
  const r = mulberry(seed), g = new Plant(), c = scale([.30, .275, .240], 0.85 + r() * 0.3), th = 0.030 + r() * 0.022, a = new V(-0.5, th * 0.75, 0), b = new V(0.5, th * 0.6 + r() * 0.05, (r() - 0.5) * 0.16), path = bend(r, a, b, 14, 0.030);
  path.forEach((q, i) => { if (i && i < 14) q.y = Math.max(th * 0.45, q.y - 0.01); });
  g.group(0, new V());
  g.tube(path, th, th * 0.45, 13, c, -0.95, r);
  g.tube([b, b.clone().add(new V(0.006, 0, 0))], th * 0.45, 0.001, 13, scale(c, 0.6), -0.8);
  for (let i = 0; i < 7; i++) { // roots
    const w = (i / 7) * 6.283 + r(), l = 0.06 + r() * 0.09, e = a.clone().add(new V(-0.03 - r() * 0.05, Math.max(0.0, Math.sin(w) * l + a.y), Math.cos(w) * l));
    g.group(0.05 + r() * 0.3, a);
    g.tube(bend(r, a.clone().add(new V(0.02, 0, 0)), e, 3, 0.02), th * 0.55, th * 0.12, 4, scale(c, 0.7 + r() * 0.4), -0.8);
  }
  for (let i = 0; i < 6; i++) {
    const s = path[4 + Math.floor(r() * 10)], w = r() * 3.1416, l = 0.05 + r() * 0.16, e = s.clone().add(new V(l * 0.7, Math.sin(w) * l * 0.8, Math.cos(w) * l));
    g.group(0.1 + r() * 0.5, s);
    g.tube(bend(r, s, e, 3, 0.02), th * 0.32, th * 0.12, 4, scale(c, 0.8 + r() * 0.4), -0.9);
  }
  return g;
}

function fern(seed: number, leaf: C3): Plant {
  const r = mulberry(seed), g = new Plant(), n = 15;
  for (let i = 0; i < n; i++) {
    const a = i * GOLDEN + r() * 0.4, out = 0.55 + r() * 0.55, up = 0.72 + r() * 0.3 - out * 0.12, d = new V(Math.cos(a), 0, Math.sin(a)), w = new V(-d.z, (r() - 0.5) * 0.3, d.x).normalize(), k = 0.75 + r() * 0.5;
    const path = [0, 0.22, 0.45, 0.7, 1].map((t) => new V(d.x * out * t, (1.85 * t - 1.22 * t * t) * up * 1.05, d.z * out * t));
    g.group((i + 0.2) / n * 0.95, new V());
    g.strap(path, () => 0.15, w, (t) => scale(leaf, k * (0.55 + 0.42 * t)), (t) => 0.3 + 0.7 * t, FROND);
  }
  return g;
}

/** Straps from one foot: sedge, or reeds with their brown heads. */
function tuft(seed: number, leaf: C3, reed: boolean): Plant {
  const r = mulberry(seed), g = new Plant(), n = reed ? 46 : 90;
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, s = Math.sqrt(r()) * (reed ? 0.26 : 0.16), foot = new V(Math.cos(a) * s, -0.03, Math.sin(a) * s), b = a + (r() - 0.5) * 1.6, out = (reed ? 0.10 : 0.30) + r() * (reed ? 0.18 : 0.42), h = (0.55 + r() * 0.42) * (reed ? 1 : 0.95), k = 0.7 + r() * 0.6;
    const path = [0, 0.35, 0.65, 0.85, 1].map((t) => new V(foot.x + Math.cos(b) * out * t * t, foot.y + h * (t - 0.24 * t * t * (out > 0.3 ? 1.35 : 0.5)), foot.z + Math.sin(b) * out * t * t)), w = r() * 6.283, half = reed ? 0.0062 : 0.0068;
    const dry = r() < 0.16;
    g.group(r(), foot);
    g.strap(path, (t) => half * (1 - t ** 3), new V(Math.cos(w), 0, Math.sin(w)), (t) => (dry ? scale([.24, .19, .10], k * (0.6 + t * 0.6)) : scale(leaf, k * (0.5 + 0.8 * t), t * 0.12)), (t) => 0.3 + 0.7 * t);
  }
  if (reed) for (let i = 0; i < 6; i++) {
    const a = r() * 6.283, s = Math.sqrt(r()) * 0.2, h = 0.82 + r() * 0.18, foot = new V(Math.cos(a) * s, 0, Math.sin(a) * s), top = foot.clone().add(new V((r() - 0.5) * 0.08, h, (r() - 0.5) * 0.08));
    g.group(i * 0.09, foot);
    g.tube([foot, top], 0.0035, 0.0028, 3, scale(leaf, 1.1), 0.8);
    const lo = foot.clone().lerp(top, 0.83), hi = foot.clone().lerp(top, 0.94);
    g.tube([lo, lo.clone().lerp(hi, 0.06), lo.clone().lerp(hi, 0.94), hi], 0.0125, 0.0115, 6, [.058, .034, .019], -0.9);
  }
  return g;
}

/** Great paddle leaves from one root, as gingers, heliconias and young bananas have them: folded along the rib, torn at the edge, drooping at the tip. */
function broad(seed: number, leaf: C3): Plant {
  const r = mulberry(seed), g = new Plant(), n = 11;
  for (let i = 0; i < n; i++) {
    const a = i * GOLDEN + r() * 0.5, d = new V(Math.cos(a), 0, Math.sin(a)), s = new V(-d.z, 0, d.x), young = i / n, up = 0.62 + r() * 0.36, out = 0.16 + (1 - young) * 0.42 + r() * 0.1, k = 0.72 + r() * 0.5, old = r() < 0.12;
    const at = (t: number) => new V(d.x * (0.03 + out * t * t), up * (1.5 * t - 0.5 * t ** 3 - (out > 0.4 ? 0.28 : 0.1) * t ** 4), d.z * (0.03 + out * t * t)), from = 0.42, wide = 0.085 + r() * 0.04;
    g.group(i / n * 0.10, new V());
    g.tube([at(0), at(0.2), at(from)], 0.011, 0.007, 4, scale(leaf, 1.1), 0.5);
    const rows = 7, last: number[][] = [];
    for (let q = 0; q <= rows; q++) {
      const f = q / rows, p = at(from + (1 - from) * f), w = wide * Math.sin(Math.PI * Math.min(1, 0.06 + f * 0.94)) ** 0.55 * (1 - f * 0.15), lift = 0.42 - f * 0.35;
      const row = [-1, 0, 1].map((e) => {
        const o = p.clone().addScaledVector(s, e * w).add(new V(0, e ? w * lift + (r() - 0.5) * 0.02 : 0, 0)), c = old ? scale([.20, .17, .06], k) : scale(leaf, k * (e ? 0.86 + (q % 2) * 0.22 : 1.25) * (0.75 + 0.35 * f));
        return g.vert(o.x, o.y, o.z, new V(-d.x * 0.25 - s.x * e * 0.5, 0.9, -d.z * 0.25 - s.z * e * 0.5).normalize(), SU, SV, c, 0.45 + 0.5 * f + (1 - f) * young * 0.2);
      });
      last.push(row);
      if (q) for (const e of [0, 1]) { const b = last[q - 1]; g.tri(b[e], b[e + 1], row[e + 1], b[e], row[e + 1], row[e]); }
    }
  }
  return g;
}

/** A few dead stalks and leaves of last year's grass, as they stand out of snow. */
function stems(seed: number, leaf: C3): Plant {
  const r = mulberry(seed), g = new Plant(), n = 17;
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, s = Math.sqrt(r()) * 0.16, b = a + (r() - 0.5) * 1.2, h = 0.35 + r() ** 1.5 * 0.65, out = (0.08 + r() * 0.42) * h, broke = r() < 0.3, w = r() * 6.283, k = 0.7 + r() * 0.6;
    const path = [0, 0.4, 0.75, 1].map((t) => new V(Math.cos(a) * s + Math.cos(b) * out * t * t, -0.04 + h * (broke && t > 0.7 ? 0.85 - (t - 0.7) * 1.1 : t - 0.18 * t * t), Math.sin(a) * s + Math.sin(b) * out * t * t));
    g.group(i < 5 ? 0 : r(), path[0]);
    g.strap(path, (t) => 0.0075 * (1.1 - t), new V(Math.cos(w), 0, Math.sin(w)), (t) => scale(leaf, k * (0.75 + t * 0.4), (r() - 0.5) * 0.08), () => -0.9);
    if (i % 6 === 0) g.card(path[2], path[3].clone().sub(path[2]).multiplyScalar(1.6), new V(Math.cos(w), 0, Math.sin(w)).multiplyScalar(0.035), STALK, UP, scale(leaf, k), -0.9);
  }
  return g;
}

export interface Bloom { form: string; colour: C3; eye: C3; size: number; h: readonly [number, number] }

/** Flowers in a small stand, sizes in metres over the plant's mean height. */
function bloom(b0: Bloom, seed: number): Plant {
  // a petal lit through and through comes out paler than it is
  const deep = Math.max(...b0.colour) - Math.min(...b0.colour) > 0.25 ? 0.55 : 0.8, b = { ...b0, colour: b0.colour.map((v) => v * deep) as unknown as C3 };
  const r = mulberry(seed), g = new Plant(), H = (b.h[0] + b.h[1]) / 2, S = b.size / H, stem: C3 = b.form === 'thistle' ? [.105, .110, .062] : [.075, .115, .036], N = b.form === 'thistle' ? 1 : b.form === 'umbel' ? 2 : b.form === 'spike' ? 4 : 5;
  const face = (c: THREE.Vector3, up: THREE.Vector3): [THREE.Vector3, THREE.Vector3] => { const x = new V(1, 0, 0).addScaledVector(up, -up.x).normalize(); return [x, up.clone().cross(x)]; };
  const petals = (c: THREE.Vector3, up: THREE.Vector3, n: number, rad: number, wide: number, cup: number, inner: number) => {
    const [x, z] = face(c, up);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + r() * 0.2, d = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a)), s = up.clone().cross(d), k = 0.85 + r() * 0.3, len = rad * (0.88 + r() * 0.2);
      const pt = (t: number, y: number, w: number) => c.clone().addScaledVector(d, len * t).addScaledVector(up, len * y).addScaledVector(s, len * w);
      const nn = up.clone().addScaledVector(d, -cup).normalize(), v = (q: THREE.Vector3, m: number) => g.vert(q.x, q.y, q.z, nn, SU, SV, scale(b.colour, k * m), 1);
      const p = [v(pt(inner, 0, 0), 0.75), v(pt(0.62, cup * 0.5, -wide), 1), v(pt(0.62, cup * 0.5, wide), 1), v(pt(1, cup, -wide * 0.45), 1.05), v(pt(1, cup, wide * 0.45), 1.05)];
      g.tri(p[0], p[1], p[2], p[1], p[3], p[2], p[2], p[3], p[4]);
    }
  };
  const ball = (c: THREE.Vector3, rad: number, col: C3, tall: number, detail: number, occ = -0.9) => {
    const s = stone(detail, r, 0.05, 1), o = g.p.length / 3;
    for (let i = 0; i < s.p.length / 3; i++) {
      const n = new V(s.n[i * 3], s.n[i * 3 + 1], s.n[i * 3 + 2]);
      g.vert(c.x + s.p[i * 3] * rad, c.y + s.p[i * 3 + 1] * rad * tall, c.z + s.p[i * 3 + 2] * rad, n, SU, SV, scale(col, 0.75 + 0.5 * r()), occ);
    }
    g.tri(...s.idx.map((i) => i + o));
  };
  const leaves = (path: THREE.Vector3[], n: number, len: number, wide: number, rank: number, c = stem) => {
    for (let i = 0; i < n; i++) {
      const t = 0.04 + (i / n) * 0.7, k = t * (path.length - 1), q = path[Math.floor(k)].clone().lerp(path[Math.min(path.length - 1, Math.floor(k) + 1)], k % 1), a = i * GOLDEN + r(), d = new V(Math.cos(a), 0, Math.sin(a)), l = len * (1.15 - t * 0.9) * (0.75 + r() * 0.5);
      g.group(rank + r() * 0.3, q);
      g.strap([0, 0.45, 1].map((s) => q.clone().add(new V(d.x * l * s, l * (0.55 * s - 0.42 * s * s), d.z * l * s))), (s) => l * wide * (s < 0.1 ? 0.35 : 1 - s ** 2), new V(-d.z, 0, d.x), (s) => scale(c, 0.75 + 0.4 * s + r() * 0.15), () => 0.8);
    }
  };
  const thistleHead = (c: THREE.Vector3, up: THREE.Vector3, k: number, open: number, rank: number) => {
    const R0 = S * k, dry = open < 0.35, [x, z] = face(c, up), at = c.clone().addScaledVector(up, R0 * 0.75);
    g.group(rank, c);
    ball(at, R0 * 0.62, dry ? [.20, .145, .085] : [.105, .092, .055], 1.05, 1);
    // bracts stand off the bulb; above it the brush, purple while it is open, brown when it is done
    for (let i = 0; i < 46; i++) {
      const brush = i >= 18, a = i * GOLDEN, q = brush ? Math.sqrt((i - 18) / 28) : 0, lat = brush ? 0 : -0.35 + (i / 18) * 1.1;
      const out = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a)), s = up.clone().cross(out).normalize();
      const from = brush ? at.clone().addScaledVector(up, R0 * 0.45).addScaledVector(out, R0 * 0.36 * q) : at.clone().addScaledVector(out, R0 * 0.6 * Math.cos(lat)).addScaledVector(up, R0 * 0.62 * Math.sin(lat));
      const way = brush ? up.clone().addScaledVector(out, q * (0.35 + open * 0.9)).normalize() : out.clone().addScaledVector(up, 0.45 + lat * 0.5).normalize(), len = R0 * (brush ? 0.5 + open * 0.55 : 0.42), w = R0 * (brush ? 0.10 : 0.075);
      const col = brush ? (dry ? scale([.34, .24, .15], 0.7 + r() * 0.6) : scale(b.colour, 0.65 + r() * 0.8)) : scale(dry ? [.26, .19, .11] : [.15, .14, .075], 0.8 + r() * 0.5), n = way.clone().add(out).normalize();
      const A = from.clone().addScaledVector(s, -w), B = from.clone().addScaledVector(s, w), T = from.clone().addScaledVector(way, len * (0.85 + r() * 0.3));
      g.tri(g.vert(A.x, A.y, A.z, n, SU, SV, scale(col, 0.7), 0.7), g.vert(B.x, B.y, B.z, n, SU, SV, scale(col, 0.7), 0.7), g.vert(T.x, T.y, T.z, n, SU, SV, scale(col, 1.2), 1));
    }
  };
  for (let i = 0; i < N; i++) {
    const a = r() * 6.283, s = N > 1 ? (0.06 + Math.sqrt(r()) * 0.34) / Math.max(H, 0.35) * 0.55 : 0, h = N > 1 ? 0.68 + r() * 0.32 : 0.8, foot = new V(Math.cos(a) * s, -0.03, Math.sin(a) * s), top = foot.clone().add(new V((r() - 0.5) * 0.22, h, (r() - 0.5) * 0.22)), path = bend(r, foot, top, 4, 0.025), rk = i / N * 0.5, thick = b.form === 'thistle' ? 0.0075 : 0.0024 / H + 0.0012, up = top.clone().sub(path[2]).normalize();
    g.group(rk, foot);
    g.tube(path, thick, thick * 0.6, 4, stem, 0.7);
    if (b.form === 'thistle') {
      leaves(path, 13, 0.22, 0.13, 0.25);
      thistleHead(top, up, 1, 0.8, 0.02);
      for (let k = 0; k < 9; k++) { // branches lift their heads to about the same height, lower ones shorter of it
        const from = path[1 + (k % 3)].clone().lerp(path[2 + (k % 3)], r()), b2 = k * GOLDEN + 1, out = 0.10 + r() * 0.17, end = new V(from.x + Math.cos(b2) * out, Math.min(1, from.y + 0.24 + r() * 0.34), from.z + Math.sin(b2) * out), arm = bend(r, from, end, 3, 0.02);
        g.group(0.03 + k * 0.05, from);
        g.tube(arm, thick * 0.6, thick * 0.42, 3, stem, 0.7);
        leaves(arm, 3, 0.10, 0.12, 0.45);
        thistleHead(end, end.clone().sub(arm[2]).normalize(), 0.6 + r() * 0.45, r(), 0.04 + k * 0.05);
      }
    } else if (b.form === 'spike') {
      leaves(path, 7, 0.26, 0.10, 0.4);
      const m = 44, tip = top.clone();
      for (let k = 0; k < m; k++) {
        const t = k / m, w = k * GOLDEN, y = 1 - 0.42 * (1 - t), rad = S * (1.25 - t * 0.95), q = foot.clone().lerp(tip, y), d = new V(Math.cos(w), 0.25 + t * 0.7, Math.sin(w)).normalize(), side = d.clone().cross(UP).normalize(), c = scale(b.colour, 0.7 + r() * 0.7, (r() - 0.5) * 0.3), c2 = scale(c, 1.5);
        if (k % 11 === 0) g.group(rk + 0.02 + (k / m) * 0.1, q);
        const e = q.clone().addScaledVector(d, rad), v = (p: THREE.Vector3, col: C3) => g.vert(p.x, p.y, p.z, d, SU, SV, col, 0.95);
        const p = [v(q, c), v(e.clone().addScaledVector(side, rad * 0.42).addScaledVector(d, -rad * 0.3), c), v(e.clone().addScaledVector(side, -rad * 0.42).addScaledVector(d, -rad * 0.3), c), v(e.addScaledVector(UP, rad * 0.35), c2)];
        g.tri(p[0], p[1], p[3], p[0], p[3], p[2]);
      }
    } else if (b.form === 'umbel') {
      leaves(path, 6, 0.24, 0.20, 0.4);
      for (let k = 0; k < 13; k++) {
        const q = Math.sqrt(k / 13), w = k * GOLDEN, c = top.clone().add(new V(Math.cos(w) * q * S, (0.35 - q * q * 0.22) * S, Math.sin(w) * q * S));
        g.group(rk + (k / 13) * 0.3, top);
        g.tube([top.clone().addScaledVector(up, -S * 0.25), c], 0.0012, 0.001, 3, stem, 0.8);
        for (let j = 0; j < 9; j++) {
          const w2 = j * GOLDEN, d = c.clone().add(new V(Math.cos(w2), 0, Math.sin(w2)).multiplyScalar(Math.sqrt(j / 9) * S * 0.2)), e = S * 0.062, v = (x: number, z: number) => g.vert(d.x + x * e, d.y + r() * e, d.z + z * e, UP, SU, SV, scale(b.colour, 0.75 + r() * 0.35), 1);
          const p = [v(-1, -1), v(1, -1), v(1, 1), v(-1, 1)];
          g.tri(p[0], p[1], p[2], p[0], p[2], p[3]);
        }
      }
    } else {
      const poppy = b.form === 'poppy', tilt = up.clone().add(dirOn(r).multiplyScalar(0.55)).normalize(), k = 0.8 + r() * 0.35;
      leaves(path, 5, 0.26, 0.14, 0.4);
      g.group(rk + 0.02, top);
      petals(top, tilt, poppy ? 5 : 13, S * 0.5 * k, poppy ? 0.55 : 0.17, poppy ? 0.42 : 0.10, poppy ? 0.02 : 0.2);
      ball(top.clone().addScaledVector(tilt, S * 0.03), S * (poppy ? 0.09 : 0.15) * k, poppy ? [.02, .02, .015] : b.eye, 0.55, 0);
    }
  }
  return g;
}

function boulder(seed: number): Plant {
  const r = mulberry(seed), g = new Plant(), s = stone(2, r, 0.24, 0.72), n = new V();
  g.group(0, new V());
  for (let i = 0; i < s.p.length / 3; i++) {
    n.fromArray(s.n, i * 3);
    g.vert(s.p[i * 3] * 0.62, s.p[i * 3 + 1] * 0.62 + 0.28, s.p[i * 3 + 2] * 0.62, n, SU, SV, [1, 1, 1], -Math.min(1, Math.max(0.3, 0.62 + s.p[i * 3 + 1])));
  }
  g.tri(...s.idx);
  return g;
}

/** One form, grown `seed` ways where it is worth it; radius is how far it spreads in its own heights. */
export function growPlants(form: string, seed: number, leaf: C3, extra: C3 | null, b?: Bloom): { plant: Plant; radius: number }[] {
  if (form === 'sage') return [[0.55, 0.78], [0.9, 0.98], [1.0, 0.8], [1.25, 1.28]].map(([H, R], i) => ({ plant: sagebrush(seed + i * 7, leaf, H, R), radius: R }));
  if (form in MOUNDS) return [0, 1].map((i) => ({ plant: mound(form, seed + i * 7, leaf, extra), radius: MOUNDS[form].wide }));
  if (form === 'fern') return [0, 1].map((i) => ({ plant: fern(seed + i * 7, leaf), radius: 0.8 }));
  if (form === 'reed' || form === 'sedge') return [{ plant: tuft(seed, leaf, form === 'reed'), radius: 0.4 }];
  if (form === 'boulder') return [0, 1, 2].map((i) => ({ plant: boulder(seed + i * 7), radius: 0.7 }));
  if (form === 'wand' || form === 'twigs') return [0, 1, 2].map((i) => ({ plant: wands(seed + i * 7, leaf, form === 'twigs'), radius: 0.45 }));
  if (form === 'broad') return [0, 1].map((i) => ({ plant: broad(seed + i * 7, leaf), radius: 0.6 }));
  if (form === 'stems') return [0, 1].map((i) => ({ plant: stems(seed + i * 7, leaf), radius: 0.4 }));
  if (form === 'sapling') return [0, 1, 2].map((i) => ({ plant: sapling(seed + i * 7, leaf), radius: 0.4 }));
  if (form === 'litter') return [0, 1, 2].map((i) => ({ plant: litter(seed + i * 7), radius: 0.7 }));
  if (form === 'driftwood') return [0, 1, 2].map((i) => ({ plant: driftwood(seed + i * 7), radius: 0.5 }));
  return [{ plant: bloom(b!, seed), radius: 0.4 }];
}
