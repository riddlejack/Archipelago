// THE MESH THE HOUSES GO INTO: triangles that know what they are made of and which wall they belong to, as photocopy/buildings.py
// writes them and facade.ts reads them. Everything grows in place, so that ten thousand houses take a second and no more.
import { Earcut } from 'three/src/extras/Earcut.js';

/** what a triangle is made of; the numbers are facade.ts's */
export const WALL = 0, PITCHED = 1, LEVEL = 2, BLANK = 3, TRIM = 4, IRON = 5, ACCENT = 6, TIMBER = 7, SHEET = 8, GILT = 9, BRICKS = 12, LOUVRE = 14;
export const ROW = 16;

class Pile<T extends Float32Array | Uint32Array | Uint16Array | Uint8Array | Int8Array> {
  n = 0;
  a: T;
  private readonly make: new (n: number) => T;
  constructor(make: new (n: number) => T, n: number) { this.make = make; this.a = new make(n); }
  room(k: number): void {
    if (this.n + k <= this.a.length) return;
    const b = new this.make(Math.ceil((this.n + k) * 1.7));
    b.set(this.a.subarray(0, this.n) as never);
    this.a = b;
  }
  get all(): T { return this.a.slice(0, this.n) as T; }
}

export type Pt = readonly [number, number];

export class Mesh {
  /** what stands in a church's openings: glass that mirrors the sky, or in stone black with soot plain darkness */
  glass: number = IRON;
  readonly P = new Pile(Float32Array, 3e6);
  readonly U = new Pile(Float32Array, 2e6);
  readonly N = new Pile(Int8Array, 3e6);
  readonly K = new Pile(Uint8Array, 1e6);
  readonly R = new Pile(Uint32Array, 1e6);
  readonly B = new Pile(Uint16Array, 1e6);
  readonly I = new Pile(Uint32Array, 2e6);
  /** the walls' table; row nought is everything that is no wall with openings */
  readonly rows = new Pile(Float32Array, 1e6);
  readonly spans: number[] = [];
  readonly org: number[] = [];
  readonly items: number[] = [];
  readonly facts = new Pile(Float32Array, 6e5);
  count = 0;
  /** a middle and a way for what covers the flat roofs to run */
  lie: [number, number, number, number] = [0, 0, 1, 0];
  private v0 = 0;
  private i0 = 0;

  constructor() { this.rows.n = ROW; }

  corner(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, kind: number, row: number): number {
    const { P, U, N, K, R, B } = this, k = K.n;
    P.room(3); U.room(2); N.room(3); K.room(1); R.room(1); B.room(1);
    const p = P.a, n = N.a, a = k * 3;
    p[a] = x; p[a + 1] = y; p[a + 2] = z;
    n[a] = Math.round(nx * 127); n[a + 1] = Math.round(ny * 127); n[a + 2] = Math.round(nz * 127);
    U.a[k * 2] = u; U.a[k * 2 + 1] = v; K.a[k] = kind; R.a[k] = row; B.a[k] = this.count;
    P.n += 3; U.n += 2; N.n += 3; K.n++; R.n++; B.n++;
    return k;
  }
  tri(a: number, b: number, c: number): void { const I = this.I; I.room(3); I.a[I.n++] = a; I.a[I.n++] = b; I.a[I.n++] = c; }
  quad(o: number): void { this.tri(o, o + 1, o + 2); this.tri(o, o + 2, o + 3); }

  /** A wall from a to b, left to right seen from outside. */
  upright(ax: number, az: number, bx: number, bz: number, y0: number, ya: number, yb: number, kind = BLANK, row = 0, u0 = 0, y0b = y0): void {
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
    if (L < 0.01) return;
    const nx = -dz / L, nz = dx / L, o = this.corner(ax, y0, az, nx, 0, nz, u0, 0, kind, row);
    this.corner(bx, y0b, bz, nx, 0, nz, u0 + L, 0, kind, row);
    this.corner(bx, yb, bz, nx, 0, nz, u0 + L, 1, kind, row);
    this.corner(ax, ya, az, nx, 0, nz, u0, 1, kind, row);
    this.quad(o);
  }
  /** Four corners in a plane, anticlockwise from the side it faces. */
  flat4(q: readonly (readonly [number, number, number])[], nx: number, ny: number, nz: number, kind: number, u = 0, v = 0): void {
    const o = this.K.n;
    for (const p of q) this.corner(p[0], p[1], p[2], nx, ny, nz, u, v, kind, 0);
    this.quad(o);
  }

  /** An outline with holes at one height. Rings as in houses-skeleton.ts. */
  level(rings: number[][], y: number, kind = LEVEL, up = true): void {
    const flat: number[] = [], holes: number[] = [];
    rings.forEach((r, i) => { if (i) holes.push(flat.length / 2); for (const v of r) flat.push(v); });
    const [cx, cz, c, s] = this.lie, o = this.K.n, n = flat.length / 2;
    for (let i = 0; i < n; i++) {
      const x = flat[i * 2] - cx, z = flat[i * 2 + 1] - cz;
      this.corner(flat[i * 2], y, flat[i * 2 + 1], 0, up ? 1 : -1, 0, Math.min(640, Math.max(0, x * c + z * s + 300)), Math.min(640, Math.max(0, z * c - x * s + 300)), kind, 0);
    }
    for (const [a, b, d] of cut(flat, holes, up)) this.tri(o + a, o + b, o + d);
  }

  /** A sloping face: x, z of its corners and the plane y = a x + b z + c; its tiles are laid down the fall. */
  slope(ring: number[], a: number, b: number, c: number, kind = PITCHED): void {
    const s = Math.hypot(a, b), l = Math.sqrt(a * a + b * b + 1);
    if (s < 0.02) { this.level([ring], a * ring[0] + b * ring[1] + c); return; }
    const dx = -a / s, dz = -b / s, n = ring.length / 2, o = this.K.n;
    let u0 = Infinity, v0 = Infinity;
    for (let i = 0; i < n; i++) { const x = ring[i * 2], z = ring[i * 2 + 1]; u0 = Math.min(u0, -x * dz + z * dx); v0 = Math.min(v0, (x * dx + z * dz) * l); }
    u0 = Math.floor(u0 / 8) * 8 - 8; v0 = Math.floor(v0 / 8) * 8 - 8;
    for (let i = 0; i < n; i++) {
      const x = ring[i * 2], z = ring[i * 2 + 1];
      this.corner(x, a * x + b * z + c, z, -a / l, 1 / l, -b / l, Math.min(650, -x * dz + z * dx - u0), Math.min(650, (x * dx + z * dz) * l - v0), kind, 0);
    }
    for (const t of cut(ring, [], true)) this.tri(o + t[0], o + t[1], o + t[2]);
  }

  /** An upright box: its middle, the way its length runs, half its length and half its width. */
  box(cx: number, cz: number, dx: number, dz: number, l: number, w: number, y0: number, y1: number, kind = TRIM, top = kind, under = false): void {
    const q: Pt[] = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([s, t]) => [cx + dx * s * l - dz * t * w, cz + dz * s * l + dx * t * w]);
    for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; this.upright(a[0], a[1], b[0], b[1], y0, y1, y1, kind); }
    this.level([q.flat() as number[]], y1, top);
    if (under) this.level([q.flat() as number[]], y0, kind, false);
  }

  /** A moulding that stands out from the wall a to b. */
  ledge(a: Pt, b: Pt, y0: number, y1: number, out: number, back = 0, kind = TRIM, ends = true): void {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
    if (L < 0.05) return;
    const nx = -dz / L, nz = dx / L, A: Pt = [a[0] + nx * out, a[1] + nz * out], B: Pt = [b[0] + nx * out, b[1] + nz * out], p: Pt = [a[0] - nx * back, a[1] - nz * back], q: Pt = [b[0] - nx * back, b[1] - nz * back];
    this.upright(A[0], A[1], B[0], B[1], y0, y1, y1, kind);
    this.flat4([[A[0], y1, A[1]], [B[0], y1, B[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], 0, 1, 0, kind);
    this.flat4([[p[0], y0, p[1]], [q[0], y0, q[1]], [B[0], y0, B[1]], [A[0], y0, A[1]]], 0, -1, 0, kind);
    if (ends) { this.upright(p[0], p[1], A[0], A[1], y0, y1, y1, kind); this.upright(B[0], B[1], q[0], q[1], y0, y1, y1, kind); }
  }

  /** A round thing, or one with few sides: radius and height from the bottom up. */
  turned(cx: number, cz: number, line: readonly Pt[], sides: number, kind = TRIM, start = 0): void {
    for (let k = 0; k + 1 < line.length; k++) {
      const [r0, y0] = line[k], [r1, y1] = line[k + 1], l = Math.hypot(r1 - r0, y1 - y0);
      if (l < 1e-4) continue;
      const ny = (r0 - r1) / l, nr = (y1 - y0) / l;
      for (let i = 0; i < sides; i++) {
        const a = start + (i * 2 * Math.PI) / sides, b = start + ((i + 1) * 2 * Math.PI) / sides, smooth = sides > 9, n0 = smooth ? a : (a + b) / 2, n1 = smooth ? b : n0, o = this.K.n, u = (t: number, r: number) => (t * r) % 600;
        this.corner(cx + Math.cos(a) * r0, y0, cz + Math.sin(a) * r0, Math.cos(n0) * nr, ny, Math.sin(n0) * nr, u(a, r0), y0 - line[0][1], kind, 0);
        this.corner(cx + Math.cos(a) * r1, y1, cz + Math.sin(a) * r1, Math.cos(n0) * nr, ny, Math.sin(n0) * nr, u(a, r0), y1 - line[0][1], kind, 0);
        this.corner(cx + Math.cos(b) * r1, y1, cz + Math.sin(b) * r1, Math.cos(n1) * nr, ny, Math.sin(n1) * nr, u(b, r0), y1 - line[0][1], kind, 0);
        this.corner(cx + Math.cos(b) * r0, y0, cz + Math.sin(b) * r0, Math.cos(n1) * nr, ny, Math.sin(n1) * nr, u(b, r0), y0 - line[0][1], kind, 0);
        if (r1 > 1e-3) this.quad(o); else this.tri(o, o + 1, o + 3);
      }
    }
  }

  row(L: number, g: { ground: number; first: number; storey: number; floors: number }, bays: number, code: number, door: number, dress: number, mask: number, shop: number, x: number, z: number, dx: number, dz: number): number {
    const R = this.rows;
    R.room(ROW);
    const a = R.a, o = R.n;
    a[o] = this.count; a[o + 1] = L; a[o + 2] = g.ground; a[o + 3] = g.first; a[o + 4] = g.storey; a[o + 5] = g.floors; a[o + 6] = bays; a[o + 7] = code;
    a[o + 8] = door; a[o + 9] = dress; a[o + 10] = mask; a[o + 11] = shop; a[o + 12] = x; a[o + 13] = z; a[o + 14] = dx; a[o + 15] = dz;
    R.n += ROW;
    return R.n / ROW - 1;
  }

  begin(): void { this.v0 = this.K.n; this.i0 = this.I.n; }
  /** The house since `begin` is finished: false if there was nothing of it. */
  end(facts: ArrayLike<number>, base: number, top: number): boolean {
    const { P, I } = this;
    if (I.n === this.i0) { this.unbegin(); return false; }
    const p = P.a;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = this.v0 * 3; i < P.n; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    this.spans.push(this.i0, I.n - this.i0, x0, base, z0, x1, top, z1);
    this.org.push(x0, y0, z0, Math.max(0.002, Math.max(x1 - x0, y1 - y0, z1 - z0) / 65534));
    this.facts.room(facts.length);
    this.facts.a.set(facts, this.facts.n);
    this.facts.n += facts.length;
    this.count++;
    return true;
  }
  private unbegin(): void { const k = this.v0; this.P.n = this.N.n = k * 3; this.U.n = k * 2; this.K.n = this.R.n = this.B.n = k; }

  /** Everything as the files hold it. */
  pack(): Record<string, ArrayBufferView<ArrayBuffer>> {
    const n = this.K.n, q = new Uint16Array(n * 3), uv = new Uint16Array(n * 2), org = Float32Array.from(this.org), p = this.P.a, u = this.U.a, b = this.B.a;
    for (let i = 0; i < n; i++) {
      const o = b[i] * 4, s = 1 / org[o + 3];
      q[i] = (p[i * 3] - org[o]) * s + 0.5; q[n + i] = (p[i * 3 + 1] - org[o + 1]) * s + 0.5; q[2 * n + i] = (p[i * 3 + 2] - org[o + 2]) * s + 0.5;
      uv[i] = Math.min(65535, Math.max(0, u[i * 2] * 100 + 0.5)); uv[n + i] = Math.min(65535, Math.max(0, u[i * 2 + 1] * 100 + 0.5));
    }
    return {
      'b_pos.gzb': q, 'b_org.gzb': org, 'b_nor.gzb': this.N.all, 'b_uv.gzb': uv, 'b_kind.gzb': this.K.all, 'b_idx.gzb': this.I.all, 'b_id.gzb': this.B.all, 'b_row.gzb': this.R.all, 'b_rows.gzb': this.rows.all,
      'b_facts.gzb': this.facts.all, 'b_spans.gzb': Float32Array.from(this.spans),
    } as Record<string, ArrayBufferView<ArrayBuffer>>;
  }
}

const side = (p: ArrayLike<number>, a: number, b: number, c: number, up: boolean): [number, number, number] => {
  const t = (p[b * 2] - p[a * 2]) * (p[c * 2 + 1] - p[a * 2 + 1]) - (p[c * 2] - p[a * 2]) * (p[b * 2 + 1] - p[a * 2 + 1]);
  return t < 0 === up ? [a, b, c] : [a, c, b];
};
/** Triangles over an outline, each turned to face up or down. */
export function cut(flat: number[], holes: number[], up: boolean): [number, number, number][] {
  const n = flat.length / 2;
  if (n === 3) return [side(flat, 0, 1, 2, up)];
  const t: number[] = Earcut.triangulate(flat, holes, 2), out: [number, number, number][] = [];
  for (let i = 0; i < t.length; i += 3) out.push(side(flat, t[i], t[i + 1], t[i + 2], up));
  return out;
}
