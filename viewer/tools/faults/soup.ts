// Every solid triangle near the middle of a world, filed by where it lies, for whoever asks what is under a spot or beside it.

/** Whole numbers for a spot in a grid that has no edge. */
const key = (i: number, j: number): number => (i + 32768) * 65536 + (j + 32768);

/** A list of numbers to each cell, put down once: counted first, then filled. */
class Filed {
  private readonly at = new Map<number, number>();
  private start!: Uint32Array;
  private list!: Uint32Array;
  constructor(n: number, cells: (i: number, put: (k: number) => void) => void) {
    const many: number[] = [];
    for (let i = 0; i < n; i++) cells(i, (k) => { let c = this.at.get(k); if (c === undefined) { c = many.length; this.at.set(k, c); many.push(0); } many[c]++; });
    this.start = new Uint32Array(many.length + 1);
    many.forEach((m, i) => { this.start[i + 1] = this.start[i] + m; });
    const next = this.start.slice();
    this.list = new Uint32Array(this.start[many.length]);
    for (let i = 0; i < n; i++) cells(i, (k) => { this.list[next[this.at.get(k)!]++] = i; });
  }
  of(k: number): Uint32Array { const c = this.at.get(k); return c === undefined ? NONE : this.list.subarray(this.start[c], this.start[c + 1]); }
}
const NONE = new Uint32Array(0);

/** The square of the distance from a point to a triangle. */
export function apart(P: ArrayLike<number>, a: number, b: number, c: number, x: number, y: number, z: number): number {
  const ax = P[a], ay = P[a + 1], az = P[a + 2], ux = P[b] - ax, uy = P[b + 1] - ay, uz = P[b + 2] - az, vx = P[c] - ax, vy = P[c + 1] - ay, vz = P[c + 2] - az;
  const wx = x - ax, wy = y - ay, wz = z - az, d1 = ux * wx + uy * wy + uz * wz, d2 = vx * wx + vy * wy + vz * wz;
  let s = 0, t = 0;
  if (d1 > 0 || d2 > 0) {
    const uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz, D = uu * vv - uv * uv;
    s = D > 1e-12 ? (vv * d1 - uv * d2) / D : -1; t = D > 1e-12 ? (uu * d2 - uv * d1) / D : -1;
    if (s < 0 || t < 0 || s + t > 1) {
      // on one of its edges, then: the nearest of the three
      const edge = (px: number, py: number, pz: number, ex: number, ey: number, ez: number): number => { const l = ex * ex + ey * ey + ez * ez, k = l > 0 ? Math.min(1, Math.max(0, (px * ex + py * ey + pz * ez) / l)) : 0; return (px - ex * k) ** 2 + (py - ey * k) ** 2 + (pz - ez * k) ** 2; };
      return Math.min(edge(wx, wy, wz, ux, uy, uz), edge(wx, wy, wz, vx, vy, vz), edge(wx - ux, wy - uy, wz - uz, vx - ux, vy - uy, vz - uz));
    }
  }
  return (wx - ux * s - vx * t) ** 2 + (wy - uy * s - vy * t) ** 2 + (wz - uz * s - vz * t) ** 2;
}

export interface Part { name: 'house' | 'built'; /** which one of them each triangle belongs to */ position: ArrayLike<number>; index: ArrayLike<number>; owner: (corner: number) => number }

export class Soup {
  /** three corners to a triangle */
  P: Float32Array;
  /** whose each triangle is: the number of its house, or -1 - n for the nth thing built of parts */
  whose: Int32Array;
  n = 0;
  private readonly filed: Filed;
  static readonly CELL = 2;

  constructor(parts: Part[], readonly reach: number) {
    const near = (p: Part, t: number): boolean => { for (let c = 0; c < 3; c++) { const v = p.index[t + c] * 3; if (Math.abs(p.position[v]) < reach && Math.abs(p.position[v + 2]) < reach) return true; } return false; };
    let n = 0;
    for (const p of parts) for (let t = 0; t < p.index.length; t += 3) if (near(p, t)) n++;
    this.P = new Float32Array(n * 9); this.whose = new Int32Array(n);
    for (const p of parts) for (let t = 0; t < p.index.length; t += 3) if (near(p, t)) {
      for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) this.P[this.n * 9 + c * 3 + k] = p.position[p.index[t + c] * 3 + k];
      this.whose[this.n++] = p.owner(p.index[t]);
    }
    const P = this.P, C = Soup.CELL, SLACK = 0.3;
    this.filed = new Filed(n, (i, put) => {
      const o = i * 9, x0 = Math.min(P[o], P[o + 3], P[o + 6]) - SLACK, x1 = Math.max(P[o], P[o + 3], P[o + 6]) + SLACK, z0 = Math.min(P[o + 2], P[o + 5], P[o + 8]) - SLACK, z1 = Math.max(P[o + 2], P[o + 5], P[o + 8]) + SLACK;
      if (x1 < -reach || x0 > reach || z1 < -reach || z0 > reach) return;
      // (a sea may be two triangles from one edge of the world to the other: only the part within reach is filed)
      const to = (v: number): number => Math.floor(Math.max(-reach, Math.min(reach, v)) / C);
      for (let a = to(x0); a <= to(x1); a++) for (let b = to(z0); b <= to(z1); b++) put(key(a, b));
    });
  }

  private cell(x: number, z: number): Uint32Array { return this.filed.of(key(Math.floor(x / Soup.CELL), Math.floor(z / Soup.CELL))); }

  /** The first triangle within `r` of a point (up to 0.3 m) that `ok` lets count; -1 if there is none. */
  touching(x: number, y: number, z: number, r: number, ok: (t: number) => boolean = () => true): number {
    const P = this.P;
    for (const t of this.cell(x, z)) {
      const o = t * 9;
      if (Math.min(P[o + 1], P[o + 4], P[o + 7]) > y + r || Math.max(P[o + 1], P[o + 4], P[o + 7]) < y - r || Math.min(P[o], P[o + 3], P[o + 6]) > x + r || Math.max(P[o], P[o + 3], P[o + 6]) < x - r) continue;
      if (ok(t) && apart(P, o, o + 3, o + 6, x, y, z) < r * r) return t;
    }
    return -1;
  }

  /** Every height at which a plumb line through a spot meets something. */
  plumb(x: number, z: number, f: (y: number, t: number) => void): void {
    const P = this.P;
    for (const t of this.cell(x, z)) {
      const o = t * 9, ax = P[o] - x, az = P[o + 2] - z, bx = P[o + 3] - x, bz = P[o + 5] - z, cx = P[o + 6] - x, cz = P[o + 8] - z;
      const u = bx * cz - bz * cx, v = cx * az - cz * ax, w = ax * bz - az * bx, D = u + v + w;
      if (Math.abs(D) < 1e-7) continue;
      const e = -2e-4 * D * D; // (a spot on the seam of two belongs to both)
      if (u * D < e || v * D < e || w * D < e) continue;
      f((P[o + 1] * u + P[o + 4] * v + P[o + 7] * w) / D, t);
    }
  }
}

/** Which lumps the triangles make: those that share a corner, to a few millimetres, are one. */
export function lumps(s: Soup): { of: Int32Array; n: number } {
  const root = new Int32Array(s.n).map((_, i) => i), find = (i: number): number => { while (root[i] !== i) { root[i] = root[root[i]]; i = root[i]; } return i; };
  let size = 1;
  while (size < s.n * 4) size *= 2;
  const table = new Int32Array(size).fill(-1), P = s.P, q = (v: number): number => Math.round(v * 200);
  for (let v = 0; v < s.n * 3; v++) {
    const x = q(P[v * 3]), y = q(P[v * 3 + 1]), z = q(P[v * 3 + 2]);
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0;
    h = (h ^ (h >>> 15)) & (size - 1);
    for (;; h = (h + 1) & (size - 1)) {
      const w = table[h];
      if (w < 0) { table[h] = v; break; }
      if (q(P[w * 3]) === x && q(P[w * 3 + 1]) === y && q(P[w * 3 + 2]) === z) { const a = find((v / 3) | 0), b = find((w / 3) | 0); if (a !== b) root[a] = b; break; }
    }
  }
  const no = new Map<number, number>(), of = new Int32Array(s.n);
  for (let i = 0; i < s.n; i++) { const r = find(i); let k = no.get(r); if (k === undefined) no.set(r, (k = no.size)); of[i] = k; }
  return { of, n: no.size };
}
