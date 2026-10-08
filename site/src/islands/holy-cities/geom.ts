// The Holy Cities island: the tools the model's pieces are cut with. Plain arrays in, plain buffers out (types.ts);
// nothing here knows about a renderer or about St Peter's.
//
// The ideas, in the order a piece is usually made:
//  - a profile: a line in two dimensions (out from a wall and up), built from straight runs, quarter rounds and
//    arcs (Path2), as a mason's template is;
//  - a skin: the surface through a grid of points (skin), with smooth normals taken from its own faces and a hard
//    edge wherever two faces meet at more than a given angle, so a moulding's arrises are sharp and its rounds are
//    round without anyone flagging them;
//  - the three ways a profile becomes a grid: turned about the upright axis (lathe), carried along a line on plan
//    with mitred corners (sweepPlan), or carried along any run of frames (sweep);
//  - a moulding carried along a line drawn on a wall (sweepWall), a round bar along any line (tube), a line on plan
//    that breaks forward as an entablature does over a pier (planBreak);
//  - flat pieces: a polygon with any outline (polygon), one with a square opening (withOpening), a prism of it
//    (prism), a box, a face, part of a round wall with openings left out (wall);
//  - setting out: 4x4 matrices, column-major as three.js keeps them (mat*), instances round an axis (ringMatrices),
//    and bend, which wraps something built flat against a wall onto a round wall;
//  - soundness: awayFrom turns a surface to face away from a point behind it, Mesh.backed gives a thin sheet its
//    other side, Mesh.finish makes every triangle wind with its normals.
//
// Conventions. A Mesh's triangles wind counter-clockwise seen from outside, and finish() makes that so by turning any
// triangle that disagrees with its own normals. uvs are metres: u along the first direction of the grid (round the
// lathe, along the sweep), measured on the surface itself and zero at the middle; v along the second (up the
// profile). In a profile (a, b) the outside is on the right of the direction of travel when a is drawn to the right
// and b up: a profile that climbs faces out.

import type { MaterialId, Part } from './types';

export type V3 = [number, number, number];
export type P2 = [number, number];
/** 4x4, column-major, sixteen numbers. */
export type Mat4 = number[];

const RAD = Math.PI / 180;

// --- vectors -----------------------------------------------------------------------------------------------------------

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export function unit(a: V3): V3 {
  const l = len(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
}
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// --- matrices ----------------------------------------------------------------------------------------------------------

export const matIdentity = (): Mat4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export const matTranslate = (x: number, y: number, z: number): Mat4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
export const matScale = (x: number, y = x, z = x): Mat4 => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
/** A turn about +y, as three.js turns: +x goes toward -z (counter-clockwise seen from above). */
export function matRotY(a: number): Mat4 {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
}
/** A turn about +z: +x goes toward +y. */
export function matRotZ(a: number): Mat4 {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}
/** A turn about +x: +y goes toward +z. */
export function matRotX(a: number): Mat4 {
  const c = Math.cos(a), s = Math.sin(a);
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
}
/** a then nothing else: the product a·b (b is applied first). Any number of them, left to right. */
export function matMul(...ms: Mat4[]): Mat4 {
  let a = ms[0];
  for (let k = 1; k < ms.length; k++) {
    const b = ms[k];
    const o = new Array<number>(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    a = o;
  }
  return a;
}
/** A matrix from three axes and an origin: local x, y, z go to ax, ay, az. */
export const matBasis = (ax: V3, ay: V3, az: V3, o: V3 = [0, 0, 0]): Mat4 => [ax[0], ax[1], ax[2], 0, ay[0], ay[1], ay[2], 0, az[0], az[1], az[2], 0, o[0], o[1], o[2], 1];
export const applyPoint = (m: Mat4, p: V3): V3 => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
/** A direction through a matrix made of turns and even scales (not for sheared or unevenly scaled ones). */
export const applyDir = (m: Mat4, p: V3): V3 => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]];

/** The matrices that set one thing down `n` times round the upright axis through (cx, cz): the thing is built with
 *  its outward direction along +x and its width along +z, and copy k faces the compass bearing `bearing0 + k·step`
 *  (degrees clockwise from north, in the island's frame: x east, z south). `y` lifts it. */
export function ringMatrices(n: number, bearing0: number, cx: number, cz: number, y = 0, step = 360 / n): Float32Array {
  const out = new Float32Array(n * 16);
  for (let k = 0; k < n; k++) out.set(matMul(matTranslate(cx, y, cz), matRotY((90 - (bearing0 + k * step)) * RAD)), k * 16);
  return out;
}

// --- a mesh being built --------------------------------------------------------------------------------------------------

export class Mesh {
  p: number[] = [];
  n: number[] = [];
  t: number[] = [];
  i: number[] = [];
  get vertices() { return this.p.length / 3; }
  get triangles() { return this.i.length / 3; }
  vert(p: V3, n: V3, u = 0, v = 0): number {
    this.p.push(p[0], p[1], p[2]);
    this.n.push(n[0], n[1], n[2]);
    this.t.push(u, v);
    return this.p.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) { this.i.push(a, b, c); }
  quad(a: number, b: number, c: number, d: number) { this.i.push(a, b, c, a, c, d); }
  /** Takes another mesh in, through a matrix when one is given (normals go through its cofactors, so an uneven
   *  scale keeps them square to the surface). */
  add(o: Mesh, m?: Mat4): this {
    const base = this.vertices;
    if (!m) {
      for (const v of o.p) this.p.push(v);
      for (const v of o.n) this.n.push(v);
    } else {
      const c = [m[5] * m[10] - m[6] * m[9], m[6] * m[8] - m[4] * m[10], m[4] * m[9] - m[5] * m[8], m[2] * m[9] - m[1] * m[10], m[0] * m[10] - m[2] * m[8], m[1] * m[8] - m[0] * m[9], m[1] * m[6] - m[2] * m[5], m[2] * m[4] - m[0] * m[6], m[0] * m[5] - m[1] * m[4]];
      const det = m[0] * c[0] + m[1] * c[1] + m[2] * c[2], sg = det < 0 ? -1 : 1;
      for (let k = 0; k < o.p.length; k += 3) {
        const q = applyPoint(m, [o.p[k], o.p[k + 1], o.p[k + 2]]);
        const nx = o.n[k], ny = o.n[k + 1], nz = o.n[k + 2];
        const d = unit([sg * (c[0] * nx + c[3] * ny + c[6] * nz), sg * (c[1] * nx + c[4] * ny + c[7] * nz), sg * (c[2] * nx + c[5] * ny + c[8] * nz)]);
        this.p.push(q[0], q[1], q[2]);
        this.n.push(d[0], d[1], d[2]);
      }
    }
    for (const v of o.t) this.t.push(v);
    for (const v of o.i) this.i.push(v + base);
    if (m) this.finish();
    return this;
  }
  /** A copy through a matrix. */
  moved(m: Mat4): Mesh { return new Mesh().add(this, m); }
  /** Mirrors in the plane z = 0 (left for right), in place. */
  mirrorZ(): this {
    for (let k = 2; k < this.p.length; k += 3) { this.p[k] = -this.p[k]; this.n[k] = -this.n[k]; }
    for (let k = 0; k < this.t.length; k += 2) this.t[k] = -this.t[k];
    for (let k = 0; k < this.i.length; k += 3) { const a = this.i[k + 1]; this.i[k + 1] = this.i[k + 2]; this.i[k + 2] = a; }
    return this;
  }
  /** Gives a sheet its other side: every triangle again, `thick` behind its own normals and facing the other way
   *  (a leaf, a ribbon: something thin that is seen from both sides). */
  backed(thick: number): this {
    const nv = this.vertices, ni = this.i.length;
    for (let k = 0; k < nv; k++) {
      const a = k * 3;
      this.p.push(this.p[a] - this.n[a] * thick, this.p[a + 1] - this.n[a + 1] * thick, this.p[a + 2] - this.n[a + 2] * thick);
      this.n.push(-this.n[a], -this.n[a + 1], -this.n[a + 2]);
      this.t.push(this.t[k * 2], this.t[k * 2 + 1]);
    }
    for (let k = 0; k < ni; k += 3) this.i.push(this.i[k] + nv, this.i[k + 2] + nv, this.i[k + 1] + nv);
    return this;
  }
  /** Turns the whole surface inside out. */
  flip(): this {
    for (let k = 0; k < this.n.length; k++) this.n[k] = -this.n[k];
    return this.finish();
  }
  /** Turns every triangle whose winding disagrees with its corners' normals, so front faces are the outside. */
  finish(): this {
    const { p, n, i } = this;
    for (let k = 0; k < i.length; k += 3) {
      const a = i[k] * 3, b = i[k + 1] * 3, c = i[k + 2] * 3;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
      const d = fx * (n[a] + n[b] + n[c]) + fy * (n[a + 1] + n[b + 1] + n[c + 1]) + fz * (n[a + 2] + n[b + 2] + n[c + 2]);
      if (d < 0) { const s = i[k + 1]; i[k + 1] = i[k + 2]; i[k + 2] = s; }
    }
    return this;
  }
}

export function merge(...ms: Mesh[]): Mesh {
  const out = new Mesh();
  for (const m of ms) out.add(m);
  return out;
}

/** A finished Part (types.ts) from a mesh. `glow` 1 marks every vertex as carrying the evening's inner light. */
export function toPart(name: string, material: MaterialId, m: Mesh, o: { instances?: Float32Array; matrix?: Mat4; glow?: number; castShadow?: boolean } = {}): Part {
  const src = o.matrix ? m.moved(o.matrix) : m;
  src.finish();
  const part: Part = {
    name,
    material,
    positions: new Float32Array(src.p),
    normals: new Float32Array(src.n),
    uvs: new Float32Array(src.t),
    indices: new Uint32Array(src.i),
  };
  if (o.instances) part.instances = o.instances;
  if (o.castShadow === false) part.castShadow = false;
  if (o.glow) part.glow = new Float32Array(src.vertices).fill(o.glow);
  return part;
}

// --- profiles ------------------------------------------------------------------------------------------------------------

/** A line in two dimensions, drawn as a pen draws it. Coordinates are whatever the user of the path means by them:
 *  for a lathe or a moulding, (out, up). */
export class Path2 {
  pts: P2[] = [];
  constructor(x: number, y: number) { this.pts.push([x, y]); }
  get end(): P2 { return this.pts[this.pts.length - 1]; }
  private push(x: number, y: number) {
    const e = this.end;
    if (Math.hypot(x - e[0], y - e[1]) > 1e-6) this.pts.push([x, y]);
  }
  to(x: number, y: number): this { this.push(x, y); return this; }
  by(dx: number, dy: number): this { const e = this.end; this.push(e[0] + dx, e[1] + dy); return this; }
  /** A quarter of an ellipse to the point (dx, dy) on. 'h': leaves level and arrives upright (an ovolo under a
   *  cornice, a round nosing); 'v': leaves upright and arrives level (a cavetto, a cove). */
  quarter(dx: number, dy: number, leave: 'h' | 'v', n = 6): this {
    const [x0, y0] = this.end;
    for (let k = 1; k <= n; k++) {
      const t = (k / n) * Math.PI / 2;
      if (leave === 'h') this.push(x0 + dx * Math.sin(t), y0 + dy * (1 - Math.cos(t)));
      else this.push(x0 + dx * (1 - Math.cos(t)), y0 + dy * Math.sin(t));
    }
    return this;
  }
  /** An S: a cyma. 'h' leaves level (the hollow first when it climbs outward), 'v' leaves upright. */
  cyma(dx: number, dy: number, leave: 'h' | 'v', n = 5): this {
    return leave === 'h' ? this.quarter(dx / 2, dy / 2, 'h', n).quarter(dx / 2, dy / 2, 'v', n) : this.quarter(dx / 2, dy / 2, 'v', n).quarter(dx / 2, dy / 2, 'h', n);
  }
  /** A half round standing `out` proud over a height (or a length) of dy: a torus, an astragal. Negative `out`: a
   *  scotia's hollow. */
  round(out: number, dy: number, n = 8): this {
    const [x0, y0] = this.end;
    for (let k = 1; k <= n; k++) {
      const t = (k / n) * Math.PI;
      this.push(x0 + out * Math.sin(t), y0 + (dy / 2) * (1 - Math.cos(t)));
    }
    return this;
  }
  /** A circular arc about (cx, cy) to (x, y), the short way unless `ccw` says which. Steps of at most `step` radians. */
  arc(cx: number, cy: number, x: number, y: number, ccw?: boolean, step = 0.06): this {
    const [x0, y0] = this.end;
    const r0 = Math.hypot(x0 - cx, y0 - cy), r1 = Math.hypot(x - cx, y - cy);
    const a0 = Math.atan2(y0 - cy, x0 - cx);
    let d = Math.atan2(y - cy, x - cx) - a0;
    if (ccw === undefined) { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; }
    else if (ccw) { while (d < 0) d += 2 * Math.PI; }
    else { while (d > 0) d -= 2 * Math.PI; }
    const n = Math.max(2, Math.ceil(Math.abs(d) / step));
    for (let k = 1; k <= n; k++) {
      const t = k / n, a = a0 + d * t, r = lerp(r0, r1, t);
      this.push(cx + r * Math.cos(a), cy + r * Math.sin(a));
    }
    return this;
  }
  /** Joins another run of points on. */
  then(pts: P2[]): this { for (const q of pts) this.push(q[0], q[1]); return this; }
  /** The same line shifted and scaled. */
  mapped(f: (p: P2) => P2): P2[] { return this.pts.map(f); }
}

/** Points along a polyline at even steps of at most `step`, corners kept. */
export function resample(pts: P2[], step: number): P2[] {
  const out: P2[] = [pts[0]];
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let s = 1; s <= n; s++) out.push([lerp(a[0], b[0], s / n), lerp(a[1], b[1], s / n)]);
  }
  return out;
}

// --- the skin ------------------------------------------------------------------------------------------------------------

export interface SkinOpts {
  /** the first and last rows are the same line (a closed sweep, a full turn): their normals are shared */
  joinI?: boolean;
  /** the first and last columns are the same line (a closed profile) */
  joinJ?: boolean;
  /** the first and last rows are there only to give the edge its true normal and are not drawn (a sector of a turn
   *  set down again beside itself must light as one surface) */
  ghostI?: boolean;
  /** two faces meeting at more than this many degrees make a hard edge along the whole row or column (default 30) */
  crease?: number;
  /** turn the surface inside out */
  flip?: boolean;
  /** add to u and v (metres) */
  u0?: number;
  v0?: number;
}

/** The surface through a grid of points g[i][j]. The outside is the side from which i runs to the left and j runs
 *  up (a lathe turning toward +z with a climbing profile faces out). */
export function skin(g: V3[][], o: SkinOpts = {}): Mesh {
  const ni = g.length, nj = g[0].length;
  const ci = ni - 1, cj = nj - 1; // cells
  const cosCrease = Math.cos((o.crease ?? 30) * RAD);
  // face normals, one per cell (the cross of the diagonals: sound for a twisted quad and for one pinched to a triangle)
  const fn: V3[] = new Array(ci * cj);
  const fu: V3[] = new Array(ci * cj);
  for (let i = 0; i < ci; i++) for (let j = 0; j < cj; j++) {
    const d1 = sub(g[i + 1][j + 1], g[i][j]), d2 = sub(g[i][j + 1], g[i + 1][j]);
    let f = cross(d2, d1);
    if (o.flip) f = mul(f, -1);
    fn[i * cj + j] = f;
    fu[i * cj + j] = len(f) > 1e-12 ? unit(f) : [0, 0, 0];
  }
  // which rows and columns are hard edges
  const hardI = new Array<boolean>(ni).fill(false), hardJ = new Array<boolean>(nj).fill(false);
  const sharp = (a: V3, b: V3) => (a[0] || a[1] || a[2]) && (b[0] || b[1] || b[2]) ? dot(a, b) < cosCrease : false;
  for (let i = o.joinI ? 0 : 1; i < ci; i++) {
    const a = i === 0 ? ci - 1 : i - 1;
    for (let j = 0; j < cj && !hardI[i]; j++) if (sharp(fu[a * cj + j], fu[i * cj + j])) hardI[i] = true;
  }
  if (o.joinI) hardI[ci] = hardI[0];
  for (let j = o.joinJ ? 0 : 1; j < cj; j++) {
    const a = j === 0 ? cj - 1 : j - 1;
    for (let i = 0; i < ci && !hardJ[j]; i++) if (sharp(fu[i * cj + a], fu[i * cj + j])) hardJ[j] = true;
  }
  if (o.joinJ) hardJ[cj] = hardJ[0];
  // metres along the surface
  const U: number[][] = [], V: number[][] = [];
  for (let i = 0; i < ni; i++) {
    U.push(new Array(nj));
    V.push(new Array(nj));
    for (let j = 0; j < nj; j++) {
      U[i][j] = i === 0 ? 0 : U[i - 1][j] + len(sub(g[i][j], g[i - 1][j]));
      V[i][j] = j === 0 ? 0 : V[i][j - 1] + len(sub(g[i][j], g[i][j - 1]));
    }
  }
  const um = (ni - 1) / 2, ua = Math.floor(um), ub = Math.ceil(um);
  const mesh = new Mesh();
  const i0 = o.ghostI ? 1 : 0, i1 = o.ghostI ? ci - 1 : ci; // cells drawn
  const ids = new Map<number, number>();
  // the corner of cell (i, j) at grid point (gi, gj): one vertex per smoothing group
  const corner = (i: number, j: number, gi: number, gj: number): number => {
    const sI = hardI[gi] ? (gi === i ? 1 : 0) : 0, sJ = hardJ[gj] ? (gj === j ? 1 : 0) : 0;
    const key = ((gi * nj + gj) * 2 + sI) * 2 + sJ;
    const had = ids.get(key);
    if (had !== undefined) return had;
    // gather the faces round the point that lie in this group
    let n: V3 = [0, 0, 0];
    for (const di of [-1, 0]) for (const dj of [-1, 0]) {
      let a = gi + di, b = gj + dj;
      if (a < 0) { if (o.joinI) a = ci - 1; else continue; }
      if (a >= ci) { if (o.joinI) a = 0; else continue; }
      if (b < 0) { if (o.joinJ) b = cj - 1; else continue; }
      if (b >= cj) { if (o.joinJ) b = 0; else continue; }
      if (hardI[gi] && (di === 0 ? 1 : 0) !== sI) continue;
      if (hardJ[gj] && (dj === 0 ? 1 : 0) !== sJ) continue;
      n = add(n, fn[a * cj + b]);
    }
    const u = U[gi][gj] - (U[ua][gj] + U[ub][gj]) / 2 + (o.u0 ?? 0);
    const id = mesh.vert(g[gi][gj], unit(n), u, V[gi][gj] + (o.v0 ?? 0));
    ids.set(key, id);
    return id;
  };
  for (let i = i0; i < i1; i++) for (let j = 0; j < cj; j++) {
    const f = fn[i * cj + j];
    if (!(f[0] || f[1] || f[2])) continue;
    const a = corner(i, j, i, j), b = corner(i, j, i + 1, j), c = corner(i, j, i + 1, j + 1), d = corner(i, j, i, j + 1);
    if (a !== b && b !== c && a !== c) mesh.tri(a, b, c);
    if (a !== c && c !== d && a !== d) mesh.tri(a, c, d);
  }
  return mesh.finish();
}

// --- turning, sweeping ---------------------------------------------------------------------------------------------------

export interface LatheOpts extends SkinOpts {
  /** the turn, radians from +x toward +z; a full turn when both are left out */
  from?: number;
  to?: number;
  segments: number;
}

/** A profile (radius, height) turned about the upright axis. A part turn carries ghost rows, so that the same piece
 *  set down round the axis lights as one surface. */
export function lathe(profile: P2[], o: LatheOpts): Mesh {
  const full = o.from === undefined || o.to === undefined;
  const a0 = full ? 0 : o.from!, a1 = full ? 2 * Math.PI : o.to!;
  const da = (a1 - a0) / o.segments;
  const g: V3[][] = [];
  for (let k = full ? 0 : -1; k <= (full ? o.segments : o.segments + 1); k++) {
    const a = a0 + da * k, c = Math.cos(a), s = Math.sin(a);
    g.push(profile.map(([r, y]) => [r * c, y, r * s] as V3));
  }
  return skin(g, { ...o, joinI: full, ghostI: !full });
}

export interface Frame {
  /** where the profile's origin is set */
  o: V3;
  /** where the profile's first and second coordinates point (not necessarily unit: a mitre stretches the first) */
  a: V3;
  b: V3;
}

/** A profile carried along a run of frames. */
export function sweep(profile: P2[], frames: Frame[], o: SkinOpts = {}): Mesh {
  return skin(frames.map((f) => profile.map(([a, b]) => [f.o[0] + f.a[0] * a + f.b[0] * b, f.o[1] + f.a[1] * a + f.b[1] * b, f.o[2] + f.a[2] * a + f.b[2] * b] as V3)), o);
}

/** A moulding's profile (out, up) carried along a line on plan (x, z), its corners mitred. Seen from above with x
 *  to the right, z runs down the page, and the outside is on the left of the direction of travel: a line running
 *  round the dome toward +z keeps the outside out. `before` and `after` are the points the line would pass through
 *  next at either end (both or neither): the end faces are mitred to them and take their normals from them, so the
 *  same piece set down beside itself lights as one. `closed` joins the end to the start. */
export function sweepPlan(profile: P2[], line: P2[], o: SkinOpts & { before?: P2; after?: P2; closed?: boolean } = {}): Mesh {
  const ghost = !o.closed && !!o.before && !!o.after;
  const pts = o.closed ? [...line, line[0]] : ghost ? [o.before!, ...line, o.after!] : line;
  const n = pts.length;
  const nrm = (q0: P2, q1: P2): P2 => { const dx = q1[0] - q0[0], dz = q1[1] - q0[1], l = Math.hypot(dx, dz) || 1; return [dz / l, -dx / l]; };
  const g = pts.map((p, k) => {
    const a = o.closed ? pts[(k - 1 + (n - 1)) % (n - 1)] : pts[k - 1], b = o.closed ? pts[(k + 1) % (n - 1)] : pts[k + 1];
    const n0 = a ? nrm(a, p) : nrm(p, b!), n1 = b ? nrm(p, b) : n0;
    const k2 = 1 + n0[0] * n1[0] + n0[1] * n1[1];
    const m: P2 = k2 > 1e-6 ? [(n0[0] + n1[0]) / k2, (n0[1] + n1[1]) / k2] : n0;
    return profile.map(([d, y]) => [p[0] + m[0] * d, y, p[1] + m[1] * d] as V3);
  });
  return skin(g, { ...o, joinI: o.closed, ghostI: ghost });
}

/** Points on plan (x, z) along an arc of radius r about the origin, from angle a0 to a1 (radians from +x toward +z). */
export function planArc(r: number, a0: number, a1: number, n: number): P2[] {
  const out: P2[] = [];
  for (let k = 0; k <= n; k++) { const a = lerp(a0, a1, k / n); out.push([r * Math.cos(a), r * Math.sin(a)]); }
  return out;
}

// --- flat pieces ---------------------------------------------------------------------------------------------------------

/** Triangles for a simple polygon (either winding, hollows allowed in its outline but no holes): ears clipped. */
export function triangulate(poly: P2[]): number[] {
  const n = poly.length;
  let area = 0;
  for (let k = 0; k < n; k++) { const a = poly[k], b = poly[(k + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const idx = [...Array(n).keys()];
  if (area < 0) idx.reverse();
  const out: number[] = [];
  const cr = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = 0;
  while (idx.length > 3 && guard++ < 10000) {
    let cut = false;
    for (let k = 0; k < idx.length; k++) {
      const ia = idx[(k + idx.length - 1) % idx.length], ib = idx[k], ic = idx[(k + 1) % idx.length];
      const a = poly[ia], b = poly[ib], c = poly[ic];
      if (cr(a, b, c) <= 1e-12) continue;
      let inside = false;
      for (const m of idx) {
        if (m === ia || m === ib || m === ic) continue;
        const q = poly[m];
        if (cr(a, b, q) >= 0 && cr(b, c, q) >= 0 && cr(c, a, q) >= 0) { inside = true; break; }
      }
      if (inside) continue;
      out.push(ia, ib, ic);
      idx.splice(k, 1);
      cut = true;
      break;
    }
    if (!cut) idx.splice(0, 1); // a sliver: drop a point and go on
  }
  if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
  return out;
}

/** A flat polygon set in space: its points (a, b) go to o + a·ax + b·ay, and it faces ax × ay (or the other way
 *  when `flip`). */
export function polygon(poly: P2[], o: V3, ax: V3, ay: V3, flip = false): Mesh {
  const m = new Mesh();
  const n = mul(unit(cross(ax, ay)), flip ? -1 : 1);
  for (const [a, b] of poly) m.vert([o[0] + ax[0] * a + ay[0] * b, o[1] + ax[1] * a + ay[1] * b, o[2] + ax[2] * a + ay[2] * b], n, a * len(ax), b * len(ay));
  const t = triangulate(poly);
  for (let k = 0; k < t.length; k += 3) m.tri(t[k], t[k + 1], t[k + 2]);
  return m.finish();
}

/** The part of a polygon on the side of a line where a·x + b·y >= c (Sutherland and Hodgman's cut; sound for an
 *  outline that the line crosses twice). */
export function clipPoly(poly: P2[], a: number, b: number, c: number): P2[] {
  const out: P2[] = [];
  const side = (p: P2) => a * p[0] + b * p[1] - c;
  for (let k = 0; k < poly.length; k++) {
    const p = poly[k], q = poly[(k + 1) % poly.length], sp = side(p), sq = side(q);
    if (sp >= 0) out.push(p);
    if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) { const t = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out;
}
/** A polygon with a square opening in it, as the four pieces round the opening (left, right, above, below). */
export function withOpening(poly: P2[], x0: number, x1: number, y0: number, y1: number): P2[][] {
  const mid = clipPoly(clipPoly(poly, 1, 0, x0), -1, 0, -x1);
  return [clipPoly(poly, -1, 0, -x0), clipPoly(poly, 1, 0, x1), clipPoly(mid, 0, 1, y1), clipPoly(mid, 0, -1, -y0)].filter((q) => q.length >= 3);
}

/** A polygon (a, b) drawn on a face and pushed through: its outline as walls from depth d0 to d1 along `az`, closed
 *  by the face at d1 (and the one at d0 when `back`). The outline's corners sharper than `crease` are hard. */
export function prism(poly: P2[], o: V3, ax: V3, ay: V3, az: V3, d0: number, d1: number, opt: { back?: boolean; front?: boolean; crease?: number } = {}): Mesh {
  const at = (a: number, b: number, d: number): V3 => [o[0] + ax[0] * a + ay[0] * b + az[0] * d, o[1] + ax[1] * a + ay[1] * b + az[1] * d, o[2] + ax[2] * a + ay[2] * b + az[2] * d];
  let area = 0;
  for (let k = 0; k < poly.length; k++) { const p = poly[k], q = poly[(k + 1) % poly.length]; area += p[0] * q[1] - q[0] * p[1]; }
  const sense = Math.sign(area) * Math.sign(dot(cross(ax, ay), az) * (d1 - d0));
  const ring = [...poly, poly[0]];
  const m = skin(ring.map(([a, b]) => [at(a, b, d0), at(a, b, d1)]), { joinI: true, crease: opt.crease ?? 30, flip: sense > 0 });
  const dir = unit(mul(az, Math.sign(d1 - d0) || 1));
  const cap = (d: number, n: V3) => {
    const c = new Mesh();
    for (const [a, b] of poly) c.vert(at(a, b, d), n, a * len(ax), b * len(ay));
    const t = triangulate(poly);
    for (let k = 0; k < t.length; k += 3) c.tri(t[k], t[k + 1], t[k + 2]);
    return c.finish();
  };
  if (opt.front !== false) m.add(cap(d1, dir));
  if (opt.back) m.add(cap(d0, mul(dir, -1)));
  return m;
}

/** A box from corner to corner, all six faces unless some are left off ('x-', 'x+', 'y-', 'y+', 'z-', 'z+'). */
export function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, without: string[] = []): Mesh {
  const m = new Mesh();
  const face = (name: string, o: V3, a: V3, b: V3, n: V3) => {
    if (without.includes(name)) return;
    const la = len(a), lb = len(b);
    const v0 = m.vert(o, n, 0, 0), v1 = m.vert(add(o, a), n, la, 0), v2 = m.vert(add(add(o, a), b), n, la, lb), v3 = m.vert(add(o, b), n, 0, lb);
    m.quad(v0, v1, v2, v3);
  };
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
  face('x+', [x1, y0, z0], [0, 0, dz], [0, dy, 0], [1, 0, 0]);
  face('x-', [x0, y0, z0], [0, 0, dz], [0, dy, 0], [-1, 0, 0]);
  face('z+', [x0, y0, z1], [dx, 0, 0], [0, dy, 0], [0, 0, 1]);
  face('z-', [x0, y0, z0], [dx, 0, 0], [0, dy, 0], [0, 0, -1]);
  face('y+', [x0, y1, z0], [dx, 0, 0], [0, 0, dz], [0, 1, 0]);
  face('y-', [x0, y0, z0], [dx, 0, 0], [0, 0, dz], [0, -1, 0]);
  return m.finish();
}

/** Wraps something built flat against a wall onto a round one: x is how far it stands out from the wall's face, z
 *  is the distance along the wall, and the wall becomes the cylinder of radius R about the upright axis, with z = 0
 *  on the +x side. Straight edges along z must have points often enough to bend. */
export function bend(m: Mesh, R: number): Mesh {
  for (let k = 0; k < m.p.length; k += 3) {
    const a = m.p[k + 2] / R, c = Math.cos(a), s = Math.sin(a), r = R + m.p[k];
    m.p[k] = r * c;
    m.p[k + 2] = r * s;
    const nx = m.n[k], nz = m.n[k + 2];
    m.n[k] = nx * c - nz * s;
    m.n[k + 2] = nx * s + nz * c;
  }
  return m;
}

/** A ball: radius r about (0, cy, 0). */
export function ball(r: number, cy: number, segments: number, rings: number): Mesh {
  const prof: P2[] = [];
  for (let k = 0; k <= rings; k++) { const a = -Math.PI / 2 + (Math.PI * k) / rings; prof.push([Math.max(1e-4, r * Math.cos(a)), cy + r * Math.sin(a)]); }
  return lathe(prof, { segments, crease: 80 });
}

/** Turns a surface inside out if, on the whole, it faces the point `from` (which should be inside or behind it). */
export function awayFrom(m: Mesh, from: V3): Mesh {
  let s = 0;
  const { p, n, i } = m;
  for (let k = 0; k < i.length; k += 3) {
    const a = i[k] * 3, b = i[k + 1] * 3, c = i[k + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    const gx = (p[a] + p[b] + p[c]) / 3 - from[0], gy = (p[a + 1] + p[b + 1] + p[c + 1]) / 3 - from[1], gz = (p[a + 2] + p[b + 2] + p[c + 2]) / 3 - from[2];
    s += area * (gx * (n[a] + n[b] + n[c]) + gy * (n[a + 1] + n[b + 1] + n[c + 1]) + gz * (n[a + 2] + n[b + 2] + n[c + 2]));
  }
  if (s < 0) { for (let k = 0; k < n.length; k++) n[k] = -n[k]; m.finish(); }
  return m;
}

/** Part of an upright round wall, radius R, between two angles (radians from +x toward +z) and two heights, with
 *  rectangular holes left out. Facing out, or in when `inside`. No facet's chord sags more than `sag` metres. */
export function wall(R: number, a0: number, a1: number, y0: number, y1: number, holes: { a0: number; a1: number; y0: number; y1: number }[] = [], o: { inside?: boolean; sag?: number } = {}): Mesh {
  const step = 2 * Math.acos(1 - (o.sag ?? 0.01) / R);
  const cuts = (lo: number, hi: number, at: number[], max: number): number[] => {
    const v = [...new Set([lo, hi, ...at.filter((q) => q > lo + 1e-9 && q < hi - 1e-9)])].sort((p, q) => p - q);
    const out = [v[0]];
    for (let k = 1; k < v.length; k++) {
      const n = Math.max(1, Math.ceil((v[k] - v[k - 1]) / max - 1e-9));
      for (let s = 1; s <= n; s++) out.push(lerp(v[k - 1], v[k], s / n));
    }
    return out;
  };
  const as = cuts(a0, a1, holes.flatMap((h) => [h.a0, h.a1]), step);
  const ys = cuts(y0, y1, holes.flatMap((h) => [h.y0, h.y1]), Infinity);
  const m = new Mesh();
  const sgn = o.inside ? -1 : 1;
  const id = new Map<number, number>();
  const v = (i: number, j: number) => {
    const key = i * ys.length + j;
    let q = id.get(key);
    if (q === undefined) {
      const c = Math.cos(as[i]), s = Math.sin(as[i]);
      q = m.vert([R * c, ys[j], R * s], [sgn * c, 0, sgn * s], as[i] * R, ys[j]);
      id.set(key, q);
    }
    return q;
  };
  for (let i = 0; i + 1 < as.length; i++) for (let j = 0; j + 1 < ys.length; j++) {
    const am = (as[i] + as[i + 1]) / 2, ym = (ys[j] + ys[j + 1]) / 2;
    if (holes.some((h) => am > h.a0 && am < h.a1 && ym > h.y0 && ym < h.y1)) continue;
    m.quad(v(i, j), v(i + 1, j), v(i + 1, j + 1), v(i, j + 1));
  }
  return m.finish();
}

/** A moulding's profile (out from the wall, across) carried along a line drawn on a flat wall (z along it, y up; the
 *  wall faces +x). The profile's second coordinate lies in the wall, to the left of the direction of travel when z
 *  is drawn to the right. Corners are mitred; `cut0` and `cut1` are the directions in the wall along which the two
 *  ends are cut (square when left out); `closed` joins the end to the start. */
export function sweepWall(profile: P2[], line: P2[], o: SkinOpts & { cut0?: P2; cut1?: P2; closed?: boolean; x?: number } = {}): Mesh {
  const n = line.length;
  const pts = o.closed ? [...line, line[0]] : line;
  const nrm = (q0: P2, q1: P2): P2 => { const dz = q1[0] - q0[0], dy = q1[1] - q0[1], l = Math.hypot(dz, dy) || 1; return [-dy / l, dz / l]; };
  const g = pts.map((p, k) => {
    const a = o.closed ? line[(k - 1 + n) % n] : line[k - 1], b = o.closed ? line[(k + 1) % n] : line[k + 1];
    const n0 = a ? nrm(a, p) : nrm(p, b), n1 = b ? nrm(p, b) : n0;
    let m: P2;
    const cut = !a ? o.cut0 : !b ? o.cut1 : undefined;
    if (cut) { const d = cut[0] * n0[0] + cut[1] * n0[1]; m = [cut[0] / d, cut[1] / d]; }
    else { const k2 = 1 + n0[0] * n1[0] + n0[1] * n1[1]; m = k2 > 1e-6 ? [(n0[0] + n1[0]) / k2, (n0[1] + n1[1]) / k2] : n0; }
    return profile.map(([d, h]) => [(o.x ?? 0) + d, p[1] + m[1] * h, p[0] + m[0] * h] as V3);
  });
  return skin(g, { ...o, joinI: o.closed });
}

/** A round bar along a run of points, its radius given at each: a garland, a stem, a rim. `sides` round; `from`..`to`
 *  (radians about the run's own direction, 0 = toward `up`) lets a half-round be made; `loop` joins the run's end
 *  to its start (the points given once round). */
export function tube(line: V3[], radius: (k: number, t: number) => number, sides: number, up: V3 | ((k: number) => V3), o: SkinOpts & { from?: number; to?: number; loop?: boolean } = {}): Mesh {
  const a0 = o.from ?? 0, a1 = o.to ?? 2 * Math.PI;
  const closed = Math.abs(a1 - a0 - 2 * Math.PI) < 1e-6;
  const n = line.length;
  const g: V3[][] = [];
  for (let i = 0; i < (o.loop ? n + 1 : n); i++) {
    const k = i % n, p = line[k];
    const next = o.loop ? line[(k + 1) % n] : line[Math.min(k + 1, n - 1)], prev = o.loop ? line[(k - 1 + n) % n] : line[Math.max(k - 1, 0)];
    const t = unit(sub(next, prev));
    const upK = typeof up === 'function' ? up(k) : up;
    const s = unit(cross(t, upK)), u = cross(s, t);
    const ring: V3[] = [];
    for (let q = 0; q <= sides; q++) {
      const a = lerp(a0, a1, q / sides), r = radius(k, q / sides);
      ring.push([p[0] + (u[0] * Math.cos(a) + s[0] * Math.sin(a)) * r, p[1] + (u[1] * Math.cos(a) + s[1] * Math.sin(a)) * r, p[2] + (u[2] * Math.cos(a) + s[2] * Math.sin(a)) * r]);
    }
    g.push(ring);
  }
  // (round the run from `up` toward the run's direction x up: the skin's outside is the bar's outside)
  return skin(g, { crease: 50, ...o, joinJ: closed, joinI: o.loop });
}

/** A flat four-sided face from a corner and two edges, cut into nu by nv, facing n. */
export function face(o: V3, u: V3, v: V3, n: V3, nu = 1, nv = 1): Mesh {
  const m = new Mesh();
  const lu = len(u), lv = len(v), nn = unit(n);
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const a = i / nu, b = j / nv;
    m.vert([o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, o[2] + u[2] * a + v[2] * b], nn, lu * a, lv * b);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const k = j * (nu + 1) + i;
    m.quad(k, k + 1, k + nu + 2, k + nu + 1);
  }
  return m.finish();
}

/** How many facets an arc of `span` radians at radius R needs for no chord to sag more than `sag` metres. */
export const arcSteps = (R: number, span: number, sag = 0.01) => Math.max(1, Math.ceil(Math.abs(span) / (2 * Math.acos(1 - sag / R)) - 1e-9));

/** A line on plan (x, z) that runs round the axis at radius R from -half to +half (radians) and breaks forward
 *  about the middle: at each step [z, x] the face from there inward stands at x (flat, square to +x). Steps are
 *  given outermost first. With the points just beyond either end, for sweepPlan's mitres. */
export function planBreak(R: number, half: number, steps: [number, number][], sag = 0.01): { line: P2[]; before: P2; after: P2 } {
  const a1 = Math.asin(steps[0][0] / R);
  const n = arcSteps(R, half - a1, sag);
  const left: P2[] = [];
  for (let k = 0; k <= n; k++) { const a = -half + ((half - a1) * k) / n; left.push([R * Math.cos(a), R * Math.sin(a)]); }
  for (let s = 0; s < steps.length; s++) {
    const [z, x] = steps[s];
    left.push([x, -z]);
    if (s + 1 < steps.length) left.push([x, -steps[s + 1][0]]);
  }
  const line = [...left, ...left.slice().reverse().map(([x, z]) => [x, -z] as P2)];
  const d = (half - a1) / n;
  return { line, before: [R * Math.cos(-half - d), R * Math.sin(-half - d)], after: [R * Math.cos(half + d), R * Math.sin(half + d)] };
}
