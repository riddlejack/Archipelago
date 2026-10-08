// Shelter: how much of the open sky each point of the stone cannot see, reckoned once when the model is built and
// kept as one number per vertex (Part.soot, types.ts). The travertine reads it twice (materials.ts): as ambient
// occlusion, so that the sky's light falls off where masses meet (a pilaster against its wall, a balcony over a
// window, the wall at the ground), and as where the rain does not reach, which is where travertine goes black.
//
// HOW. Everything that can stand in the way is set into a grid of cells 0.4 m across (a bit each). From each
// vertex twelve rays go out over its surface, four steep and eight shallow, and are walked a few metres through the
// grid; a ray that meets stone counts, the more the nearer. It is geometry only, not light: there is no sun in it.
// Pieces set down many times (a pilaster, a column, a figure) are reckoned once on their own, in a finer grid, with
// the wall they stand against given as a rule.
//
// It is a vertex's number, so it is only as fine as the mesh: the walls are cut to cells of about 2.4 by 1.7 m for
// it (basilica-kit.ts ribbon), and a moulding carries it on its profile. NOT COVERED: the dome and the colonnade
// (their size; the material darkens their soffits by their facing alone).

import type { Part } from './types';

/** A grid of bits over a box. */
class Cells {
  readonly n: [number, number, number];
  readonly bits: Uint8Array;
  constructor(readonly min: [number, number, number], max: [number, number, number], readonly cell: number) {
    this.n = [0, 1, 2].map((k) => Math.max(1, Math.ceil((max[k] - min[k]) / cell))) as [number, number, number];
    this.bits = new Uint8Array(Math.ceil((this.n[0] * this.n[1] * this.n[2]) / 8));
  }
  private at(x: number, y: number, z: number): number {
    const i = Math.floor((x - this.min[0]) / this.cell), j = Math.floor((y - this.min[1]) / this.cell), k = Math.floor((z - this.min[2]) / this.cell);
    if (i < 0 || j < 0 || k < 0 || i >= this.n[0] || j >= this.n[1] || k >= this.n[2]) return -1;
    return (j * this.n[2] + k) * this.n[0] + i;
  }
  set(x: number, y: number, z: number): void {
    const q = this.at(x, y, z);
    if (q >= 0) this.bits[q >> 3] |= 1 << (q & 7);
  }
  has = (x: number, y: number, z: number): boolean => {
    const q = this.at(x, y, z);
    return q >= 0 && (this.bits[q >> 3] & (1 << (q & 7))) !== 0;
  };
  /** Every triangle of a mesh, through a 4x4 matrix when one is given (sixteen numbers from `at` in `m`). */
  add(p: Float32Array, idx: Uint32Array, m?: ArrayLike<number>, at = 0): void {
    const step = this.cell * 0.7;
    const P = (v: number): [number, number, number] => {
      const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
      return m ? [m[at] * x + m[at + 4] * y + m[at + 8] * z + m[at + 12], m[at + 1] * x + m[at + 5] * y + m[at + 9] * z + m[at + 13], m[at + 2] * x + m[at + 6] * y + m[at + 10] * z + m[at + 14]] : [x, y, z];
    };
    for (let t = 0; t < idx.length; t += 3) {
      const a = P(idx[t]), b = P(idx[t + 1]), c = P(idx[t + 2]);
      const e = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]), Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]));
      const n = Math.max(1, Math.ceil(e / step));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        const u = i / n, w = j / n;
        this.set(a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * w, a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * w, a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * w);
      }
    }
  }
}

/** Twelve ways out over a surface whose normal is z: x, y, z and the weight (the cosine). */
const WAYS: [number, number, number, number][] = [];
for (let k = 0; k < 4; k++) WAYS.push([Math.cos((k + 0.5) * 1.5708) * 0.5, Math.sin((k + 0.5) * 1.5708) * 0.5, 0.866, 0.866]);
for (let k = 0; k < 8; k++) WAYS.push([Math.cos(k * 0.7854) * 0.906, Math.sin(k * 0.7854) * 0.906, 0.423, 0.423]);
const WEIGHT = WAYS.reduce((s, w) => s + w[3], 0);

type Solid = (x: number, y: number, z: number) => boolean;

/** The shelter of each vertex: 0 open to the sky all round, 1 shut in. */
function shelterOf(p: Float32Array, nrm: Float32Array, solid: Solid, cell: number, reach: number): Float32Array {
  const out = new Float32Array(p.length / 3);
  for (let v = 0; v < out.length; v++) {
    const nx = nrm[v * 3], ny = nrm[v * 3 + 1], nz = nrm[v * 3 + 2];
    // two directions along the surface
    let ax = 0, ay = 1, az = 0;
    if (Math.abs(ny) > 0.9) { ax = 1; ay = 0; }
    let sx = ny * az - nz * ay, sy = nz * ax - nx * az, sz = nx * ay - ny * ax;
    const sl = Math.hypot(sx, sy, sz) || 1;
    sx /= sl; sy /= sl; sz /= sl;
    const tx = ny * sz - nz * sy, ty = nz * sx - nx * sz, tz = nx * sy - ny * sx;
    const ox = p[v * 3] + nx * cell * 0.75, oy = p[v * 3 + 1] + ny * cell * 0.75, oz = p[v * 3 + 2] + nz * cell * 0.75;
    let shut = 0;
    for (const [dx, dy, dz, w] of WAYS) {
      const rx = sx * dx + tx * dy + nx * dz, ry = sy * dx + ty * dy + ny * dz, rz = sz * dx + tz * dy + nz * dz;
      for (let t = cell * 1.25; t <= reach; t += cell) {
        if (solid(ox + rx * t, oy + ry * t, oz + rz * t)) { shut += w * (1 - (t - cell) / reach); break; }
      }
    }
    out[v] = Math.min(1, (shut / WEIGHT) * 1.35);
  }
  return out;
}

function bounds(ps: Float32Array[], pad: number): { min: [number, number, number]; max: [number, number, number] } {
  const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const p of ps) for (let q = 0; q < p.length; q++) { const k = q % 3; if (p[q] < min[k]) min[k] = p[q]; if (p[q] > max[k]) max[k] = p[q]; }
  return { min: [min[0] - pad, min[1] - pad, min[2] - pad], max: [max[0] + pad, max[1] + pad, max[2] + pad] };
}

/** What a piece that is set down many times stands against, in its own frame (true where there is stone). */
export type Against = (x: number, y: number, z: number) => boolean;

/** Reckons the shelter of a group of parts that stand together (a building), in the island's frame, and writes it
 *  into each travertine part's `soot`. The parts set down many times are reckoned on their own (`against` gives,
 *  by a part's name, what stands behind or under it); they still stand in the others' way. `ground` is the level
 *  of the ground at (x, z): everything under it is solid. */
export function bakeShelter(parts: Part[], ground: (x: number, z: number) => number, against: (name: string) => Against | undefined): void {
  const fixed = parts.filter((q) => !q.instances), stone = (q: Part) => q.material === 'travertine';
  const receivers = fixed.filter(stone);
  if (receivers.length) {
    const cell = 0.4, reach = 3.4;
    const b = bounds(receivers.map((q) => q.positions), reach + 1);
    const cells = new Cells(b.min, b.max, cell);
    // (the roofs' great flat sheets are left out: nothing of stone looks up at them from near)
    for (const q of fixed) if (q.material === 'travertine' || q.material === 'opening') cells.add(q.positions, q.indices);
    for (const q of parts) if (q.instances && stone(q) && q.indices.length < 9000) for (let k = 0; k < q.instances.length; k += 16) cells.add(q.positions, q.indices, q.instances, k);
    const low = b.min[1] + 30;
    const solid: Solid = (x, y, z) => cells.has(x, y, z) || (y < low && y < ground(x, z) - 0.05);
    for (const q of receivers) q.soot = shelterOf(q.positions, q.normals, solid, cell, reach);
  }
  for (const q of parts) if (q.instances && stone(q)) bakeAlone(q, against(q.name));
}

/** The shelter of one piece on its own, in its own frame, at the size it is set down (its first instance's). */
export function bakeAlone(part: Part, against?: Against): void {
  const m = part.instances, scale = m ? Math.hypot(m[0], m[1], m[2]) || 1 : 1;
  const cell = 0.12 / scale, reach = 1.3 / scale;
  const b = bounds([part.positions], reach + cell);
  const cells = new Cells(b.min, b.max, cell);
  cells.add(part.positions, part.indices);
  const solid: Solid = against ? (x, y, z) => cells.has(x, y, z) || against(x, y, z) : cells.has;
  part.soot = shelterOf(part.positions, part.normals, solid, cell, reach);
}
