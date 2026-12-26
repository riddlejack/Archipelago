// THE WORKSHOP: what a great building is put together with. One mesh whose corners know their stuff and color (../../bridges.ts draws it), and a mason's few moves:
// a wall with real holes in it, the reveal inside a hole, a moulding drawn along a line or round an arch, a turned shaft, a roof. Every wall has a frame of its
// own: u along it from left to right as one sees it from outside, y up, o out of it toward the eye. All is in metres; x east, y up, z south.
import { Earcut } from 'three/src/extras/Earcut.js';

/** ../../bridges.ts's stuffs */
export const ROCK = 0, STONE = 1, CONCRETE = 2, SLATE = 4, METAL = 5, GOLD = 6, PANE = 7, WOOD = 8, BRICK = 9, RUBBLE = 10, PLASTER = 11, TILE = 12, MARBLE = 18, CARVED = 21;
export type Rgb = readonly [number, number, number];
/** What a thing is made of: its stuff, its color as light (linear, 0 to 1), the height of a course where it has courses. */
export interface Look { of: number; c: Rgb; size: number }
export type P2 = readonly [number, number];
export type P3 = readonly [number, number, number];
export const TAU = 2 * Math.PI, clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v)), mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** '#rrggbb' as light. */
export const hex = (s: string): Rgb => { const n = parseInt(s.slice(1), 16), f = (v: number): number => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)]; };
export const look = (of: number, c: string | Rgb, size = 0): Look => ({ of, c: typeof c === 'string' ? hex(c) : c, size });
export const shade = (l: Look, k: number, of = l.of, size = l.size): Look => ({ of, size, c: [Math.min(1, l.c[0] * k), Math.min(1, l.c[1] * k), Math.min(1, l.c[2] * k)] });

/** A wall's own frame. */
export class Face {
  readonly x: number; readonly z: number; readonly ux: number; readonly uz: number; readonly y: number;
  /** from a spot, along (ux, uz) */
  constructor(x: number, z: number, ux: number, uz: number, y = 0) { const l = Math.hypot(ux, uz) || 1; this.x = x; this.z = z; this.ux = ux / l; this.uz = uz / l; this.y = y; }
  /** the wall that runs from a to b, a on the left of whoever looks at it from outside */
  static of(a: P2, b: P2, y = 0): Face { return new Face(a[0], a[1], b[0] - a[0], b[1] - a[1], y); }
  at(u: number, y: number, o: number): P3 { return [this.x + this.ux * u - this.uz * o, this.y + y, this.z + this.uz * u + this.ux * o]; }
  /** the frame moved: so far along, up and out */
  move(u: number, y = 0, o = 0): Face { const p = this.at(u, y, o); return new Face(p[0], p[2], this.ux, this.uz, p[1]); }
  /** turned about its foot, counterclockwise seen from above by so many radians */
  turn(a: number): Face { const c = Math.cos(a), s = Math.sin(a); return new Face(this.x, this.z, this.ux * c + this.uz * s, this.uz * c - this.ux * s, this.y); }
}

class Pile<T extends Float32Array | Uint32Array | Uint8Array | Int8Array> {
  n = 0; a: T;
  private readonly make: new (n: number) => T;
  constructor(make: new (n: number) => T, n: number) { this.make = make; this.a = new make(n); }
  room(k: number): void { if (this.n + k <= this.a.length) return; const b = new this.make(Math.ceil((this.n + k) * 1.7)); b.set(this.a.subarray(0, this.n) as never); this.a = b; }
}
/** A small thing made once and set down many times: a crocket, a baluster, a saint. */
export interface Stamp { p: Float32Array; n: Int8Array; s: Uint8Array; c: Uint8Array; z: Uint8Array; arc: Float32Array; i: Uint32Array }
const NONE = -1e6, DRY = -1e4;

export class Work {
  readonly P: Pile<Float32Array>; readonly N: Pile<Int8Array>; readonly S: Pile<Uint8Array>; readonly C: Pile<Uint8Array>; readonly Z: Pile<Uint8Array>; readonly A: Pile<Float32Array>; readonly I: Pile<Uint32Array>;
  /** how much of the small things is made: 2 all, 1 what is seen from across a square, 0 what is seen from over the roofs */
  fine: 0 | 1 | 2;
  private k = 0; private cr = 200; private cg = 200; private cb = 200; private sz = 0;
  constructor(fine: 0 | 1 | 2 = 2, room = 60000) { this.fine = fine; this.P = new Pile(Float32Array, room * 3); this.N = new Pile(Int8Array, room * 3); this.S = new Pile(Uint8Array, room); this.C = new Pile(Uint8Array, room * 3); this.Z = new Pile(Uint8Array, room); this.A = new Pile(Float32Array, room); this.I = new Pile(Uint32Array, room * 4); }
  get corners(): number { return this.S.n; }
  get triangles(): number { return this.I.n / 3; }
  /** What follows is made of this. */
  use(l: Look): this { this.k = l.of; [this.cr, this.cg, this.cb] = l.c.map((v) => Math.round(Math.sqrt(clamp(v, 0, 1)) * 255)); this.sz = Math.round(clamp(l.size * 50, 0, 255)); return this; }

  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, arc = NONE): number {
    const { P, N, S, C, Z, A } = this, i = S.n;
    P.room(3); N.room(3); C.room(3); S.room(1); Z.room(1); A.room(1);
    const p = P.a, n = N.a, c = C.a, o = i * 3;
    p[o] = x; p[o + 1] = y; p[o + 2] = z; n[o] = Math.round(nx * 127); n[o + 1] = Math.round(ny * 127); n[o + 2] = Math.round(nz * 127); c[o] = this.cr; c[o + 1] = this.cg; c[o + 2] = this.cb;
    S.a[i] = this.k; Z.a[i] = this.sz; A.a[i] = arc;
    P.n += 3; N.n += 3; C.n += 3; S.n++; Z.n++; A.n++;
    return i;
  }
  /** A corner in the middle of two others, of the first one's stuff. */
  halve(a: number, b: number): number {
    const P = this.P.a, N = this.N.a, C = this.C.a, A = this.A.a, p = a * 3, q = b * 3, nx = N[p] + N[q], ny = N[p + 1] + N[q + 1], nz = N[p + 2] + N[q + 2], l = Math.hypot(nx, ny, nz) || 1, r = [C[p], C[p + 1], C[p + 2]], s = [C[q], C[q + 1], C[q + 2]], k = this.S.a[a], z = this.Z.a[a], i = this.v((P[p] + P[q]) / 2, (P[p + 1] + P[q + 1]) / 2, (P[p + 2] + P[q + 2]) / 2, nx / l, ny / l, nz / l, A[a] === NONE || A[b] === NONE ? NONE : (A[a] + A[b]) / 2);
    this.C.a[i * 3] = (r[0] + s[0]) >> 1; this.C.a[i * 3 + 1] = (r[1] + s[1]) >> 1; this.C.a[i * 3 + 2] = (r[2] + s[2]) >> 1; this.S.a[i] = k; this.Z.a[i] = z; return i;
  }
  tri(a: number, b: number, c: number): void { const I = this.I; I.room(3); I.a[I.n++] = a; I.a[I.n++] = b; I.a[I.n++] = c; }
  /** A flat face through corners that run counterclockwise as one sees it. */
  flat(q: readonly P3[], arc?: (p: P3) => number): void {
    if (q.length < 3) return;
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const a = q[j], b = q[i]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
    const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    const o = this.S.n;
    for (const p of q) this.v(p[0], p[1], p[2], nx, ny, nz, arc ? arc(p) : NONE);
    for (let i = 1; i + 1 < q.length; i++) this.tri(o, o + i, o + i + 1);
  }
  /** Four corners, each with a way of its own to face. */
  soft(q: readonly P3[], n: readonly P3[], arc?: readonly number[]): void {
    const o = this.S.n;
    q.forEach((p, i) => this.v(p[0], p[1], p[2], n[i][0], n[i][1], n[i][2], arc ? arc[i] : NONE));
    this.tri(o, o + 1, o + 2); if (q.length > 3) this.tri(o, o + 2, o + 3);
  }

  // ---- on a wall ------------------------------------------------------------------------------------------------------------------------------------
  /** A piece of wall as an outline (u, y) with holes, so far out. */
  wall(F: Face, outer: readonly P2[], holes: readonly (readonly P2[])[] = [], o = 0): void {
    const flat: number[] = [], at: number[] = [], nx = -F.uz, nz = F.ux;
    for (const p of outer) flat.push(p[0], p[1]);
    for (const h of holes) { at.push(flat.length / 2); for (const p of h) flat.push(p[0], p[1]); }
    const base = this.S.n;
    for (let i = 0; i < flat.length; i += 2) { const p = F.at(flat[i], flat[i + 1], o); this.v(p[0], p[1], p[2], nx, 0, nz); }
    const t: number[] = Earcut.triangulate(flat, at, 2);
    for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [t[i], t[i + 1], t[i + 2]], s = (flat[b * 2] - flat[a * 2]) * (flat[c * 2 + 1] - flat[a * 2 + 1]) - (flat[c * 2] - flat[a * 2]) * (flat[b * 2 + 1] - flat[a * 2 + 1]);
      if (s > 0) this.tri(base + a, base + b, base + c); else this.tri(base + a, base + c, base + b);
    }
  }
  /** What one sees of a wall's thickness in a hole: along `line` (u, y; running so that the hole lies on its right hand, as an arch from its left foot over to its right one) from `front` back to `back`; `splay` makes the hole so much narrower behind. */
  reveal(F: Face, line: readonly P2[], front: number, back: number, splay = 0, closed = false): void { this.sweep(F, line, [[0, front], [-splay, back]], closed); }
  /** A moulding drawn along a line on a wall that keeps the hole on its right hand. Its section is [how far from the line, away from the hole; how far out], told from its outer edge in toward the hole. */
  sweep(F: Face, line: readonly P2[], section: readonly P2[], closed = false): void {
    const n = line.length; if (n < 2 || section.length < 2) return;
    const m = closed ? n : n - 1, dir: P2[] = [];
    for (let i = 0; i < m; i++) { const a = line[i], b = line[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; dir.push([(b[0] - a[0]) / l, (b[1] - a[1]) / l]); }
    const off: { x: number; y: number }[] = [], soft: boolean[] = [];
    for (let i = 0; i < n; i++) {
      const a = dir[closed ? (i + m - 1) % m : Math.max(0, i - 1)], b = dir[closed ? i : Math.min(m - 1, i)], c = a[0] * b[0] + a[1] * b[1], k = 1 / Math.max(0.35, (1 + c));
      off.push({ x: -(a[1] + b[1]) * k, y: (a[0] + b[0]) * k }); soft.push(c > 0.8);
    }
    const nx = -F.uz, nz = F.ux;
    for (let s = 0; s + 1 < section.length; s++) {
      const [d0, o0] = section[s], [d1, o1] = section[s + 1], l = Math.hypot(d1 - d0, o1 - o0); if (l < 1e-5) continue;
      const nd = (o1 - o0) / l, no = (d0 - d1) / l;
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % n, A = line[i], B = line[j], a = off[i], b = off[j], d = dir[i];
        const nr = (q: { x: number; y: number }, on: boolean): P3 => { let x = on ? q.x : -d[1], y = on ? q.y : d[0]; const h = Math.hypot(x, y) || 1; x = (x / h) * nd; y = (y / h) * nd; return [F.ux * x + nx * no, y, F.uz * x + nz * no]; };
        const p = (q: P2, w: { x: number; y: number }, e: number, o: number): P3 => F.at(q[0] + w.x * e, q[1] + w.y * e, o), na = nr(a, soft[i]), nb = nr(b, soft[j]);
        this.soft([p(A, a, d0, o0), p(A, a, d1, o1), p(B, b, d1, o1), p(B, b, d0, o0)], [na, na, nb, nb]);
      }
    }
  }
  /** A block on a wall, from u0 to u1, y0 to y1, standing out from `back` to `out`. `top` how much its upper edge falls back in a slope. */
  block(F: Face, u0: number, u1: number, y0: number, y1: number, out: number, back = 0, top = 0, under = true): void {
    const p = (u: number, y: number, o: number): P3 => F.at(u, y, o), y2 = y1 + top;
    this.flat([p(u0, y0, out), p(u1, y0, out), p(u1, y1, out), p(u0, y1, out)]);
    this.flat([p(u0, y0, back), p(u0, y0, out), p(u0, y1, out), p(u0, y2, back)]);
    this.flat([p(u1, y0, out), p(u1, y0, back), p(u1, y2, back), p(u1, y1, out)]);
    this.flat([p(u0, y1, out), p(u1, y1, out), p(u1, y2, back), p(u0, y2, back)]);
    if (under) this.flat([p(u0, y0, back), p(u1, y0, back), p(u1, y0, out), p(u0, y0, out)]);
  }
  /** A moulding that runs level along a wall, by its section [out, up]; ends closed with its own shape. */
  string(F: Face, u0: number, u1: number, y: number, section: readonly P2[], ends = true): void {
    const p = (u: number, q: P2): P3 => F.at(u, y + q[1], q[0]);
    for (let i = 0; i + 1 < section.length; i++) this.flat([p(u0, section[i]), p(u1, section[i]), p(u1, section[i + 1]), p(u0, section[i + 1])]);
    if (ends) { this.cap(section.map((q) => p(u0, q))); this.cap(section.map((q) => p(u1, q)).reverse()); }
  }
  /** Any flat outline in space, hollow corners and all; counterclockwise as seen. */
  cap(q: readonly P3[]): void {
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const a = q[j], b = q[i]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
    const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), two = (p: P3): P2 => (ay >= ax && ay >= az ? [p[0] * Math.sign(ny), -p[2]] : ax >= az ? [-p[2] * Math.sign(nx), p[1]] : [p[0] * Math.sign(nz), p[1]]);
    const f = q.flatMap((p) => [...two(p)]), t: number[] = Earcut.triangulate(f, [], 2), o = this.S.n;
    for (const p of q) this.v(p[0], p[1], p[2], nx, ny, nz);
    for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [t[i], t[i + 1], t[i + 2]], s = (f[b * 2] - f[a * 2]) * (f[c * 2 + 1] - f[a * 2 + 1]) - (f[c * 2] - f[a * 2]) * (f[b * 2 + 1] - f[a * 2 + 1]); if (s > 0) this.tri(o + a, o + b, o + c); else this.tri(o + a, o + c, o + b); }
  }

  // ---- round about ----------------------------------------------------------------------------------------------------------------------------------
  /** A moulding round a building or along some of its walls. `ring` is x, z; seen from outside it runs from left to right; section [out, up from y]. */
  course(ring: readonly P2[], y: number, section: readonly P2[], closed = true): void {
    const n = ring.length, m = closed ? n : n - 1, d: P2[] = [];
    for (let i = 0; i < m; i++) { const a = ring[i], b = ring[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; d.push([(b[0] - a[0]) / l, (b[1] - a[1]) / l]); }
    const w = ring.map((_, i): P2 => { const a = d[closed ? (i + m - 1) % m : Math.max(0, i - 1)], b = d[closed ? i : Math.min(m - 1, i)], k = 1 / Math.max(0.3, 1 + a[0] * b[0] + a[1] * b[1]); return [-(a[1] + b[1]) * k, (a[0] + b[0]) * k]; });
    const p = (i: number, q: P2): P3 => [ring[i][0] + w[i][0] * q[0], y + q[1], ring[i][1] + w[i][1] * q[0]];
    for (let s = 0; s + 1 < section.length; s++) for (let i = 0; i < m; i++) { const j = (i + 1) % n; this.flat([p(i, section[s]), p(j, section[s]), p(j, section[s + 1]), p(i, section[s + 1])]); }
    if (!closed) { this.cap(section.map((q) => p(0, q))); this.cap(section.map((q) => p(n - 1, q)).reverse()); }
  }
  /** Plain walls round an outline (left to right from outside) from y0 to y1, and a lid if wanted. */
  prism(ring: readonly P2[], y0: number, y1: number, lid = true): void {
    for (let i = 0, n = ring.length; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n]; this.flat([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]]); }
    if (lid) this.lid([ring], y1);
  }
  /** A level face over an outline with holes, looking up, or down. */
  lid(rings: readonly (readonly P2[])[], y: number, up = true): void {
    const f: number[] = [], at: number[] = [];
    rings.forEach((r, i) => { if (i) at.push(f.length / 2); for (const p of r) f.push(p[0], p[1]); });
    const o = this.S.n, t: number[] = Earcut.triangulate(f, at, 2);
    for (let i = 0; i < f.length; i += 2) this.v(f[i], y, f[i + 1], 0, up ? 1 : -1, 0);
    for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [t[i], t[i + 1], t[i + 2]], s = (f[b * 2] - f[a * 2]) * (f[c * 2 + 1] - f[a * 2 + 1]) - (f[c * 2] - f[a * 2]) * (f[b * 2 + 1] - f[a * 2 + 1]); if (s < 0 === up) this.tri(o + a, o + b, o + c); else this.tri(o + a, o + c, o + b); }
  }
  /** From an outline up to a point, or to a smaller outline of as many corners. */
  taper(ring: readonly P2[], y0: number, to: readonly P2[] | P2, y1: number, arc = false): void {
    const n = ring.length, many = Array.isArray(to[0]), q = to as readonly P2[], tip = to as P2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = ring[i], b = ring[j], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, run = (p: P3): number => ((p[0] - a[0]) * (b[0] - a[0]) + (p[2] - a[1]) * (b[1] - a[1])) / l + 1000;
      this.flat(many ? [[a[0], y0, a[1]], [b[0], y0, b[1]], [q[j][0], y1, q[j][1]], [q[i][0], y1, q[i][1]]] : [[a[0], y0, a[1]], [b[0], y0, b[1]], [tip[0], y1, tip[1]]], arc ? run : undefined);
    }
  }
  /** A turned thing: radius and height from the bottom up. Few sides give it flats. `from`, `to`: only a part of the round. */
  lathe(x: number, y: number, z: number, line: readonly P2[], sides: number, o: { flat?: boolean; phase?: number; from?: number; to?: number; ribs?: number } = {}): void {
    const flat = o.flat ?? sides < 9, a0 = o.from ?? o.phase ?? 0, whole = o.to === undefined, a1 = whole ? a0 + TAU : o.to!;
    const nr = line.slice(1).map((q, k): P2 => { const [r0, y0] = line[k], l = Math.hypot(q[0] - r0, q[1] - y0) || 1; return [(q[1] - y0) / l, (r0 - q[0]) / l]; });
    for (let k = 0; k + 1 < line.length; k++) {
      const [r0, y0] = line[k], [r1, y1] = line[k + 1]; if (Math.hypot(r1 - r0, y1 - y0) < 1e-5) continue;
      const e = nr[k], lo = k && e[0] * nr[k - 1][0] + e[1] * nr[k - 1][1] > 0.8 ? [e[0] + nr[k - 1][0], e[1] + nr[k - 1][1]] : e, hi = k + 1 < nr.length && e[0] * nr[k + 1][0] + e[1] * nr[k + 1][1] > 0.8 ? [e[0] + nr[k + 1][0], e[1] + nr[k + 1][1]] : e, ll = Math.hypot(lo[0], lo[1]), lh = Math.hypot(hi[0], hi[1]), R = Math.max(r0, r1);
      for (let i = 0; i < sides; i++) {
        const a = a0 + ((a1 - a0) * i) / sides, b = a0 + ((a1 - a0) * (i + 1)) / sides, m = (a + b) / 2, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), na = flat ? [Math.cos(m), Math.sin(m)] : [ca, sa], nb = flat ? na : [cb, sb], ua = flat ? NONE : a * R + 500, ub = flat ? NONE : b * R + 500;
        const n = (q: number[], w: readonly number[], l: number): P3 => [(q[0] * w[0]) / l, w[1] / l, (q[1] * w[0]) / l];
        const p: P3[] = [[x + cb * r0, y + y0, z + sb * r0], [x + ca * r0, y + y0, z + sa * r0], [x + ca * r1, y + y1, z + sa * r1], [x + cb * r1, y + y1, z + sb * r1]], N: P3[] = [n(nb, lo, ll), n(na, lo, ll), n(na, hi, lh), n(nb, hi, lh)];
        if (r1 < 1e-4) this.soft(p.slice(0, 3), N, [ub, ua, ua]); else if (r0 < 1e-4) this.soft([p[1], p[2], p[3]], [N[1], N[2], N[3]], [ua, ua, ub]); else this.soft(p, N, [ub, ua, ua, ub]);
      }
    }
  }
  /** A bar, a rib or a rod along a line in space, round or with few sides. */
  tube(line: readonly P3[], r: number, sides = 6, ends = true): void {
    const ring: P3[][] = [], n = line.length; if (n < 2) return;
    let side: P3 | null = null;
    for (let i = 0; i < n; i++) {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1, d: P3 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l];
      const h: P3 = side ?? (Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]), k = h[0] * d[0] + h[1] * d[1] + h[2] * d[2], s0: P3 = [h[0] - d[0] * k, h[1] - d[1] * k, h[2] - d[2] * k], sl = Math.hypot(...s0) || 1, s: P3 = [s0[0] / sl, s0[1] / sl, s0[2] / sl], t: P3 = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]];
      side = s; ring.push(Array.from({ length: sides }, (_, j): P3 => { const c = Math.cos((TAU * (j + 0.5)) / sides), q = Math.sin((TAU * (j + 0.5)) / sides); return [s[0] * c + t[0] * q, s[1] * c + t[1] * q, s[2] * c + t[2] * q]; }));
    }
    const p = (i: number, j: number): P3 => { const q = ring[i][j]; return [line[i][0] + q[0] * r, line[i][1] + q[1] * r, line[i][2] + q[2] * r]; };
    for (let i = 0; i + 1 < n; i++) for (let j = 0; j < sides; j++) { const k = (j + 1) % sides; if (sides > 5) this.soft([p(i, j), p(i, k), p(i + 1, k), p(i + 1, j)], [ring[i][j], ring[i][k], ring[i + 1][k], ring[i + 1][j]]); else this.flat([p(i, j), p(i, k), p(i + 1, k), p(i + 1, j)]); }
    if (ends) { this.flat(ring[0].map((_, j) => p(0, sides - 1 - j))); this.flat(ring[0].map((_, j) => p(n - 1, j))); }
  }

  // ---- things made once ------------------------------------------------------------------------------------------------------------------------------
  /** Makes a thing about the origin (u, y, o as x, y, z of a frame that looks south) and keeps it to be set down. */
  stamp(make: (w: Work) => void): Stamp {
    const w = new Work(this.fine, 400); make(w);
    return { p: w.P.a.slice(0, w.P.n), n: w.N.a.slice(0, w.N.n), s: w.S.a.slice(0, w.S.n), c: w.C.a.slice(0, w.C.n), z: w.Z.a.slice(0, w.Z.n), arc: w.A.a.slice(0, w.A.n), i: w.I.a.slice(0, w.I.n) };
  }
  /** Sets it down on a wall at u, y, o; `k` times as big, tilted in the wall's plane by `tilt` radians counterclockwise. */
  put(t: Stamp, F: Face, u = 0, y = 0, o = 0, k = 1, tilt = 0, tall = k): void {
    const { P, N, S, C, Z, A, I } = this, m = t.s.length, b = S.n, c = Math.cos(tilt), s = Math.sin(tilt), nx = -F.uz, nz = F.ux;
    P.room(m * 3); N.room(m * 3); C.room(m * 3); S.room(m); Z.room(m); A.room(m); I.room(t.i.length);
    for (let i = 0; i < m; i++) {
      const x0 = t.p[i * 3] * k, y0 = t.p[i * 3 + 1] * tall, a = u + x0 * c - y0 * s, h = y + x0 * s + y0 * c, d = o + t.p[i * 3 + 2] * k, e = (b + i) * 3, n0 = t.n[i * 3], n1 = t.n[i * 3 + 1], n2 = t.n[i * 3 + 2], na = n0 * c - n1 * s;
      P.a[e] = F.x + F.ux * a + nx * d; P.a[e + 1] = F.y + h; P.a[e + 2] = F.z + F.uz * a + nz * d;
      N.a[e] = F.ux * na + nx * n2; N.a[e + 1] = n0 * s + n1 * c; N.a[e + 2] = F.uz * na + nz * n2;
    }
    C.a.set(t.c, C.n); S.a.set(t.s, b); Z.a.set(t.z, b); A.a.set(t.arc, b);
    for (let i = 0; i < t.i.length; i++) I.a[I.n + i] = t.i[i] + b;
    P.n += m * 3; N.n += m * 3; C.n += m * 3; S.n += m; Z.n += m; A.n += m; I.n += t.i.length;
  }
  /** The same in the color and stuff that is now in use. */
  dye(t: Stamp): Stamp { const n = t.s.length, c = new Uint8Array(n * 3); for (let i = 0; i < n; i++) c.set([this.cr, this.cg, this.cb], i * 3); return { ...t, s: new Uint8Array(n).fill(this.k), c, z: new Uint8Array(n).fill(this.sz) }; }

  /** The finished arrays, as made.ts has them. */
  pack(): { position: Float32Array; normal: Int8Array; stuff: Uint8Array; colour: Uint8Array; size: Uint8Array; arc: Float32Array; water: Float32Array; index: Uint32Array } {
    return { position: this.P.a.slice(0, this.P.n), normal: this.N.a.slice(0, this.N.n), stuff: this.S.a.slice(0, this.S.n), colour: this.C.a.slice(0, this.C.n), size: this.Z.a.slice(0, this.Z.n), arc: this.A.a.slice(0, this.A.n), water: new Float32Array(this.S.n).fill(DRY), index: this.I.a.slice(0, this.I.n) };
  }
}
