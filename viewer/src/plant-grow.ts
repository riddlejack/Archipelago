// Brush, ferns, flowers and reeds, each grown from a seed in units of its own height. Every spray knows how early it may be
// dropped, so one plant's first few thousand triangles, or its first forty, are the whole plant drawn more simply.
import * as THREE from 'three/webgpu';
import { mulberry } from './noise';
import { stone } from './plant-sward';

type R = () => number;
type C3 = readonly [number, number, number];
const V = THREE.Vector3, UP = new V(0, 1, 0), GOLDEN = Math.PI * (3 - Math.sqrt(5));
const SAGE = 0, SMALL = 1, BROAD = 2, HEATH = 3, FROND = 4, STALK = 5, SOLID = 6, COLS = 4, CELL = 256;

/** Pictures of sprays, foot at the bottom: rgb = light and hue over the leaf's own colour (half is 1), a = leaf. */
export function sprays(): THREE.DataTexture {
  const cv = document.createElement('canvas');
  cv.width = CELL * COLS;
  cv.height = CELL * 2;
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
  // sagebrush: small felted leaves, blunt at the end, in loose bunches up a few twigs, with daylight between them
  cell(SAGE, () => {
    const ends = [[0, 0, 0.05, 190], [2, -34, -0.62, 140], [2, -52, 0.60, 135], [5, -92, -0.38, 100], [5, -98, 0.42, 100]];
    for (const [x, y, a, L] of ends) twig(x, y, a, L, 3, 78);
    const all: [number, number, number, number][] = [];
    for (const [x, y, a, L] of ends) for (let t = 0.22; t < 1.05; t += 0.17) {
      const n = t > 0.95 ? 6 : 3 + Math.floor(r() * 2);
      for (let k = 0; k < n; k++) all.push([x + Math.sin(a) * L * t, y - Math.cos(a) * L * t, a + ((k + 0.5) / n - 0.5) * 2.3 + (r() - 0.5) * 0.5, r()]);
    }
    all.sort((p, q) => p[3] - q[3]);
    all.forEach(([x, y, a, v], i) => leaf(x, y, a, 30 + v * 26, 5 + r() * 2.2, 46 + (i / all.length) * 120 + r() * 40, 0.02 + r() * 0.04, 0.95));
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
    for (let t = 0.10; t < 0.99; t += 0.047) for (const s of [-1, 1]) {
      const L = 116 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.78)) ** 0.8, y = -t * 246, v = 96 + r() * 50;
      for (let q = 0.06; q < 1; q += 0.075) for (const w of [-1, 1]) leaf(s * L * q, y - L * q * 0.36, s * 1.22 + w * 0.8, 8.5 * (1.1 - q * 0.75) + 1.5, 3.3, v * (0.8 + r() * 0.35), -0.02, 0.6);
    }
  });
  cell(STALK, () => { // a seeding or flowering stem
    for (const a of [-0.12, 0.02, 0.15]) {
      twig(0, 0, a, 235, 3, 120);
      for (let t = 0.35; t < 1; t += 0.03) leaf(Math.sin(a) * 235 * t, -Math.cos(a) * 235 * t, a + (r() - 0.5) * 1.8, 15, 3.4, 90 + r() * 80, 0.05, 0.6);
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

/** Triangles in groups; a group has a middle to shrink to and a rank, and the lowest ranks are kept longest. */
export class Plant {
  p: number[] = []; n: number[] = []; u: number[] = []; hub: number[] = []; tint: number[] = [];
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

  /** A spray: its foot, the way it points, the way its width runs, and how the crown faces there. */
  card(foot: THREE.Vector3, axis: THREE.Vector3, wide: THREE.Vector3, cell: number, n: THREE.Vector3, c: C3, occ: number, tip: C3 = c): void {
    const u0 = (cell % COLS) / COLS, v0 = Math.floor(cell / COLS) / 2, o: number[] = [];
    for (const [s, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      o.push(this.vert(foot.x + axis.x * t + wide.x * s, foot.y + axis.y * t + wide.y * s, foot.z + axis.z * t + wide.z * s, n,
        u0 + ((s + 1) / 2) * 0.236 + 0.007, v0 + (1 - t) * 0.482 + 0.009, t ? tip : c, occ * (0.5 + 0.5 * t)));
    }
    this.tri(o[0], o[1], o[2], o[0], o[2], o[3]);
  }

  tube(path: THREE.Vector3[], r0: number, r1: number, sides: number, c: C3, occ: number): void {
    const t = new V(), a = new V(), b = new V(), n = new V(), base: number[][] = [];
    path.forEach((q, i) => {
      t.subVectors(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]).normalize();
      a.set(Math.abs(t.x) > 0.8 ? 0 : 1, 0, Math.abs(t.x) > 0.8 ? 1 : 0);
      b.crossVectors(t, a).normalize(); a.crossVectors(b, t);
      const r = r0 + (r1 - r0) * (i / (path.length - 1)), row: number[] = [];
      for (let s = 0; s < sides; s++) {
        const w = (s / sides) * Math.PI * 2;
        n.copy(a).multiplyScalar(Math.cos(w)).addScaledVector(b, Math.sin(w));
        row.push(this.vert(q.x + n.x * r, q.y + n.y * r, q.z + n.z * r, n, 0.625, 0.75, c, occ));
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
    const t = new V(), n = new V(), m = path.length - 1, u0 = (cell % COLS) / COLS, v0 = Math.floor(cell / COLS) / 2;
    path.forEach((q, i) => {
      t.subVectors(path[Math.min(i + 1, m)], path[Math.max(i - 1, 0)]).normalize();
      n.crossVectors(wide, t).normalize();
      if (n.y < 0) n.negate();
      const f = i / m, w = half(f), row = [-1, 1].map((s) => this.vert(q.x + wide.x * w * s, q.y + wide.y * w * s, q.z + wide.z * w * s, n.clone().addScaledVector(wide, s * 0.4).normalize(),
        cell < 0 ? 0.625 : u0 + ((s + 1) / 2) * 0.236 + 0.007, cell < 0 ? 0.75 : v0 + (1 - f) * 0.482 + 0.009, c(f), occ(f)));
      if (last) this.tri(last[0], last[1], row[0], last[1], row[1], row[0]);
      last = row;
    });
  }

  /** The plant, and how much of its index each share of its ranks takes. */
  build(shares: number[]): { geometry: THREE.BufferGeometry; counts: number[] } {
    this.groups.sort((a, b) => a.rank - b.rank);
    const idx: number[] = [], counts = shares.map(() => 0);
    for (const g of this.groups) {
      idx.push(...g.idx);
      shares.forEach((s, i) => { if (g.rank <= s) counts[i] = idx.length; });
    }
    const g = new THREE.BufferGeometry();
    for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.u, 2], ['hub', this.hub, 4], ['tint', this.tint, 4]] as [string, number[], number][]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    g.setIndex(idx);
    return { geometry: g, counts };
  }
}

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
  sage: { cards: 2500, size: 0.078, lobes: 8, wide: 0.72, under: 0.16, up: 0.85, bare: 0.34, stems: 11, kink: 0.09, cells: [SAGE], stalks: 26, wood: [.075, .062, .052], aspect: 0.5 },
  shrub: { cards: 1700, size: 0.112, lobes: 9, wide: 0.58, under: 0.14, up: 0.45, bare: 0.22, stems: 9, kink: 0.05, cells: [SMALL, BROAD, SMALL], stalks: 0, wood: [.085, .068, .050], aspect: 0.48 },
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
      const c = scale(leaf, (kind === 'sage' ? 0.76 : 0.85) * (0.78 + r() * 0.44), (r() - 0.45) * 0.14), tip = bloom && top && r() < (bloom[1] > 0.3 ? 0.22 : 0.7) ? scale(bloom, 0.7 + r() * 0.6) : c;
      f.addScaledVector(ax, -len * 0.45);
      if (i % 9 === 0) feet.push(f.clone());
      g.group(r(), f);
      g.card(f, ax.multiplyScalar(len), wd, o.cells[Math.floor(r() * o.cells.length)], n.clone().multiplyScalar(0.8).add(dirOn(r).multiplyScalar(0.35)).addScaledVector(UP, 0.35).normalize(), c, 0.16 + 0.84 * occ, tip);
    }
  });
  for (let i = 0; i < o.stems; i++) {
    const l = L[i % L.length], a = (i / o.stems) * 6.283 + r(), e = l.c.clone().add(new V((r() - 0.5) * l.r.x, l.r.y * 0.35, (r() - 0.5) * l.r.z));
    const path = bend(r, new V(Math.cos(a) * 0.05, -0.05, Math.sin(a) * 0.05), e, 5, o.kink), thick = 0.020 + r() * 0.016;
    g.group(0.05 + r() * 0.2, e.clone().multiplyScalar(0.5));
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
      const nn = up.clone().addScaledVector(d, -cup).normalize(), v = (q: THREE.Vector3, m: number) => g.vert(q.x, q.y, q.z, nn, 0.625, 0.75, scale(b.colour, k * m), 1);
      const p = [v(pt(inner, 0, 0), 0.75), v(pt(0.62, cup * 0.5, -wide), 1), v(pt(0.62, cup * 0.5, wide), 1), v(pt(1, cup, -wide * 0.45), 1.05), v(pt(1, cup, wide * 0.45), 1.05)];
      g.tri(p[0], p[1], p[2], p[1], p[3], p[2], p[2], p[3], p[4]);
    }
  };
  const ball = (c: THREE.Vector3, rad: number, col: C3, tall: number, detail: number, occ = -0.9) => {
    const s = stone(detail, r, 0.05, 1), o = g.p.length / 3;
    for (let i = 0; i < s.p.length / 3; i++) {
      const n = new V(s.n[i * 3], s.n[i * 3 + 1], s.n[i * 3 + 2]);
      g.vert(c.x + s.p[i * 3] * rad, c.y + s.p[i * 3 + 1] * rad * tall, c.z + s.p[i * 3 + 2] * rad, n, 0.625, 0.75, scale(col, 0.75 + 0.5 * r()), occ);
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
      g.tri(g.vert(A.x, A.y, A.z, n, 0.625, 0.75, scale(col, 0.7), 0.7), g.vert(B.x, B.y, B.z, n, 0.625, 0.75, scale(col, 0.7), 0.7), g.vert(T.x, T.y, T.z, n, 0.625, 0.75, scale(col, 1.2), 1));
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
        const e = q.clone().addScaledVector(d, rad), v = (p: THREE.Vector3, col: C3) => g.vert(p.x, p.y, p.z, d, 0.625, 0.75, col, 0.95);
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
          const w2 = j * GOLDEN, d = c.clone().add(new V(Math.cos(w2), 0, Math.sin(w2)).multiplyScalar(Math.sqrt(j / 9) * S * 0.2)), e = S * 0.062, v = (x: number, z: number) => g.vert(d.x + x * e, d.y + r() * e, d.z + z * e, UP, 0.625, 0.75, scale(b.colour, 0.75 + r() * 0.35), 1);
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
  const r = mulberry(seed), g = new Plant(), s = stone(3, r, 0.24, 0.72), n = new V();
  g.group(0, new V());
  for (let i = 0; i < s.p.length / 3; i++) {
    n.fromArray(s.n, i * 3);
    g.vert(s.p[i * 3] * 0.62, s.p[i * 3 + 1] * 0.62 + 0.28, s.p[i * 3 + 2] * 0.62, n, 0.625, 0.75, [1, 1, 1], -Math.min(1, Math.max(0.3, 0.62 + s.p[i * 3 + 1])));
  }
  g.tri(...s.idx);
  return g;
}

export function growPlant(form: string, seed: number, leaf: C3, extra: C3 | null, b?: Bloom): Plant {
  if (form in MOUNDS) return mound(form, seed, leaf, extra);
  if (form === 'fern') return fern(seed, leaf);
  if (form === 'reed' || form === 'sedge') return tuft(seed, leaf, form === 'reed');
  if (form === 'boulder') return boulder(seed);
  return bloom(b!, seed);
}
