// Beside the open road: posts that show where it goes, boards in its bends, stones that count the kilometres, and rails
// where the ground falls away.
import * as THREE from 'three/webgpu';
import { along, hash, type At, type Road } from './roads';
import { marker, stone, stud } from './roadside-shapes';
import type { Furniture } from './furniture';

/** countries whose stones have a coloured head; anywhere else they are left out */
const STONES: Record<string, number> = { FR: 0xd9a81c, TH: 0xd8d5c8, VN: 0xb02a22, IN: 0xd9a81c, PK: 0xd9a81c, BD: 0xd9a81c, LK: 0xd8d5c8, ES: 0xb02a22, MA: 0xd9a81c, TN: 0xb02a22, DZ: 0xd9a81c, KH: 0xb02a22, LA: 0xb02a22 };
/** what stands along highways alone */
const HIGHWAY = new Set(['concrete', 'thrie']);
const p: At = { x: 0, z: 0, dx: 0, dz: 0 }, q: At = { x: 0, z: 0, dx: 0, dz: 0 };

/** One over the radius of a road's bend here: more than nothing where it bends to the right of its line. */
export function turning(r: Road, s: number, reach = 12): number {
  const a = Math.max(0, s - reach), b = Math.min(r.line.len, s + reach);
  along(r.line, a, p); along(r.line, b, q);
  return Math.atan2(p.dx * q.dz - p.dz * q.dx, p.dx * q.dx + p.dz * q.dz) / Math.max(1, b - a);
}

export function openRoad(f: Furniture): void {
  const { side, roads, ground, built } = f, beam = new Beam(side.rail);
  const eyes = f.doc.paving?.studs;
  if (eyes) for (const [x, z, yaw, yellow] of eyes.at) f.stock(yellow ? 'yellow stud' : 'stud', () => stud(eyes.kind === 'iron', !!yellow)).add(x, ground.height(x, z), z, yaw);
  const post = side.posts.find((q2) => q2.spacing >= 3 && q2.height < 2.4), tall = side.posts.find((q2) => q2.height >= 2.4);
  for (const r of roads.roads) {
    if (r.rank < 2 || r.deck || r.line.len < 20) continue;
    const m = along(r.line, r.line.len / 2, p);
    if (built.density(m.x, m.z) > 0.03) continue;
    const [s0, s1] = f.span(r, 2), out = r.rank >= 5 ? 0.75 : 0.45, slow = r.limit ? r.limit <= 50 : r.rank < 4 && !r.open, big = r.rank >= 3 && !(slow && HIGHWAY.has(side.rail));
    const rail = slow && HIGHWAY.has(side.rail) ? 'wood' : side.rail; // no road where one drives at 30 has a highway's barrier: a rail of timber, and only where one would fall
    // rails first: posts and boards keep clear of them
    const railed: [boolean[], boolean[]] = [[], []];
    if (side.rail !== 'none') for (const e of [0, 1] as const) {
      const d = e ? 1 : -1, n = Math.floor((s1 - s0) / 4), need = railed[e];
      for (let i = 0; i <= n; i++) {
        const s = s0 + i * 4, k = -turning(r, s) * d; // more than nothing: this is the outside of the bend
        along(r.line, s, p);
        const h = (o: number): number => f.low(p.x - p.dz * o * d, p.z + p.dx * o * d), edge = r.w / 2 + out, y = h(r.w / 2), fall = y - Math.min(h(edge + 2.5), h(edge + 5)), clear = !built.solid(p.x - p.dz * edge * d, p.z + p.dx * edge * d);
        need.push(clear && (fall > (big ? 1.5 : 2.4) || (k > 1 / 90 && fall > 0.5 && big)));
      }
      for (const g of [need.slice()]) for (let i = 0; i < g.length; i++) if (!g[i] && (g[i - 1] || g[i + 1] || (g[i - 2] && g[i + 2]))) need[i] = true;
      for (let i = 0; i < need.length;) {
        let j = i;
        while (j < need.length && need[j]) j++;
        if (j - i > 3) beam.run(f, r, s0 + i * 4, s0 + (j - 1) * 4, d, r.w / 2 + out, rail); else for (let t = i; t < j; t++) need[t] = false;
        i = j + 1;
      }
    }
    const behind = (s: number, d: number): boolean => railed[d > 0 ? 1 : 0][Math.round((s - s0) / 4)] ?? false;
    // posts at their spacing, closer in bends, both sides or none
    for (const kind of [post, tall]) if (kind && hash(r.id, 440) < Math.min(1, kind.share * (big ? 1.5 : 0.6))) {
      for (const d of [1, -1]) for (let s = s0 + 4; s < s1;) {
        const k = Math.abs(turning(r, s)), step = Math.max(6, Math.min(kind.spacing || 100, k > 1 / 300 ? 0.12 / k + 6 : 1e9)), i = Math.round(s * 3);
        const at = f.kerb(r, s, d, behind(s, d) ? out + 0.5 : out + 0.05);
        s += step;
        if (!f.open(at.x, at.z, r) || !f.clear(at.x, at.z, 0.2) || hash(r.id * 31 + i, 441) < 0.04) continue;
        // it faces those who drive on its side of the road
        const c = r.oneway || d * f.keep, along0 = along(r.line, s - step, p), yaw = Math.atan2(-along0.dx * c, -along0.dz * c) + (hash(r.id * 31 + i, 442) - 0.5) * 0.14;
        f.stock(kind === post ? 'marker' : 'tall marker', () => marker(kind)).add(at.x, f.low(at.x, at.z), at.z, yaw);
        f.count.markers++;
        f.take(at.x, at.z, 0.12);
      }
    }
    bends(f, r, s0, s1, out);
    if (STONES[side.cc] !== undefined && big) for (let s = s0 + 40 + hash(r.id, 443) * 300; s < s1; s += 1000) {
      const at = f.kerb(r, s, f.keep, out + 0.5);
      if (f.open(at.x, at.z, r) && f.clear(at.x, at.z, 0.3)) f.stock('stone', () => stone(STONES[side.cc])).add(at.x, f.low(at.x, at.z), at.z, at.yaw + Math.PI / 2);
    }
  }
  beam.build(f);
}

/** Arrows round the outside of a sharp bend, and a warning before it. */
function bends(f: Furniture, r: Road, s0: number, s1: number, out: number): void {
  if (r.rank < 2) return;
  for (let s = s0; s < s1; s += 4) {
    if (Math.abs(turning(r, s, 9)) < 1 / 75) continue;
    let e = s, sum = 0;
    while (e < s1 && Math.abs(turning(r, e, 9)) > 1 / 110) { sum += turning(r, e, 9) * 4; e += 4; }
    const from = s;
    s = e;
    if (Math.abs(sum) < 0.55 || hash(r.id * 7 + Math.round(from), 445) > 0.35 + r.rank * 0.12) continue;
    const right = sum > 0, d = right ? -1 : 1, n = Math.max(3, Math.min(7, Math.round((e - from) / 9)));
    for (let i = 0; i < n; i++) {
      const at = f.kerb(r, from + ((i + 0.5) / n) * (e - from), d, out + 0.9);
      if (!f.open(at.x, at.z, r) || !f.clear(at.x, at.z, 0.3)) continue;
      // a board each way, back to back on one post, turned as near as can be to whoever is still coming
      const m = from + ((i + 0.5) / n) * (e - from), i0 = along(r.line, Math.max(0, m - 16), { ...p }), j0 = along(r.line, Math.min(r.line.len, m + 16), { ...p }), ux = i0.x - at.x, uz = i0.z - at.z, vx = j0.x - at.x, vz = j0.z - at.z, ul = Math.hypot(ux, uz) || 1, vl = Math.hypot(vx, vz) || 1;
      const nx = r.oneway ? ux / ul : ux / ul - vx / vl, nz = r.oneway ? uz / ul : uz / ul - vz / vl;
      f.signs.stand(at, nx, nz, [`chevron:${right ? 'R' : 'L'}`], 0.95, null, 1, r.oneway ? '' : `chevron:${right ? 'L' : 'R'}`);
    }
    for (const c of r.oneway ? [r.oneway] : [1, -1]) { // a hundred metres before it, from either end
      const at = f.kerb(r, c > 0 ? from - 70 : e + 70, c * f.keep, out + 0.6);
      if (c > 0 ? from - 70 < s0 : e + 70 > s1) continue;
      if (!f.open(at.x, at.z, r) || !f.clear(at.x, at.z, 0.4)) continue;
      along(r.line, c > 0 ? from - 70 : e + 70, p);
      f.signs.stand(at, -p.dx * c, -p.dz * c, [`warn:${Math.abs(sum) > 1.3 ? 'turn' : 'bend'} ${right === c > 0 ? 'R' : 'L'}`], 1.6);
    }
  }
}

/** Steel, timber or concrete that runs along a road, bent to it and to the ground: one mesh for all of it. */
class Beam {
  private readonly p: number[] = []; private readonly n: number[] = []; private readonly c: number[] = []; private readonly m: number[] = []; private readonly i: number[] = [];
  private readonly lin = new THREE.Color();
  constructor(private readonly kind: string) {}

  private put(x: number, y: number, z: number, nx: number, ny: number, nz: number, rough: number, metal: number): number {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(this.lin.r, this.lin.g, this.lin.b); this.m.push(rough, metal, 0);
    return this.p.length / 3 - 1;
  }
  /** A box standing at x, z, its faces along and across the road. */
  private block(x: number, y0: number, y1: number, z: number, dx: number, dz: number, l: number, w: number, rough: number, metal: number): void {
    for (const [nx, nz, a, b] of [[dx, dz, w, l], [-dx, -dz, w, l], [-dz, dx, l, w], [dz, -dx, l, w]]) {
      const cx = x + nx * b, cz = z + nz * b, tx = -nz, tz = nx, v = [[-1, y0], [1, y0], [1, y1], [-1, y1]].map(([s, y]) => this.put(cx - tx * s * a, y, cz - tz * s * a, nx, 0, nz, rough, metal));
      this.i.push(v[0], v[1], v[2], v[0], v[2], v[3]);
    }
    const t = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, u]) => this.put(x + dx * s * l - dz * u * w, y1, z + dz * s * l + dx * u * w, 0, 1, 0, rough, metal));
    this.i.push(t[0], t[3], t[2], t[0], t[2], t[1]);
  }

  /** From s0 to s1 along a road, on side d, its face `off` from the middle. */
  run(f: Furniture, r: Road, s0: number, s1: number, d: number, off: number, kind = this.kind): void {
    const solid = kind === 'concrete' || kind === 'stone';
    // the outline of what runs along: metres back from the face, and up; and whether it goes round
    const W: [number, number][] = [[0.045, 0.31], [0.0, 0.345], [0.0, 0.385], [0.07, 0.435], [0.07, 0.475], [0.0, 0.525], [0.0, 0.565], [0.045, 0.60]];
    const out: [number, number][] = kind === 'thrie' ? [...W.map(([a, y]): [number, number] => [a, y - 0.05]), [0.07, 0.61], [0, 0.66], [0, 0.70], [0.045, 0.74]] : kind === 'box' ? [[0, 0.45], [0, 0.6], [0.15, 0.6], [0.15, 0.45], [0, 0.45]] : kind === 'tube' ? Array.from({ length: 9 }, (_, i): [number, number] => [0.05 - Math.cos(i * Math.PI / 4) * 0.05, 0.6 + Math.sin(i * Math.PI / 4) * 0.05])
      : kind === 'concrete' ? [[0, -0.2], [0, 0.08], [0.13, 0.26], [0.2, 0.81], [0.36, 0.81], [0.43, 0.26], [0.56, 0.08], [0.56, -0.2]] : kind === 'stone' ? [[0, -0.3], [0.03, 0.62], [0.42, 0.62], [0.45, -0.3]] : kind === 'wood' ? [[0, 0.4], [0, 0.62], [0.09, 0.62], [0.09, 0.4], [0, 0.4]] : W;
    const hue = kind === 'concrete' ? 0xaeaa9f : kind === 'stone' ? 0x8d877b : kind === 'wood' ? 0x7d6b55 : 0xa3a8aa, rough = solid || kind === 'wood' ? 0.92 : 0.42, metal = solid || kind === 'wood' ? 0 : 0.65;
    const n = Math.max(2, Math.round((s1 - s0) / 2));
    let last: number[] = [];
    f.count.rails += s1 - s0;
    for (let i = 0; i <= n; i++) {
      const s = s0 + ((s1 - s0) * i) / n;
      along(r.line, s, p);
      const { x, z, dx, dz } = p, ox = -dz * d, oz = dx * d, y = f.low(x + ox * off, z + oz * off);
      // it comes out of the ground at its ends
      const end = solid ? 0 : Math.max(0, 1 - Math.min(s - s0, s1 - s) / 5) ** 1.5 * 0.62;
      this.lin.set(hue);
      const row: number[] = [];
      for (let k = 0; k < out.length - 1; k++) { // each facet its own normal: the folds in the steel are sharp
        const [a, u] = out[k], [b, v] = out[k + 1], l = Math.hypot(b - a, v - u), na = -(v - u) / l, ny = (b - a) / l;
        for (const [o, h] of [out[k], out[k + 1]]) row.push(this.put(x + ox * (off + o), y + h - end, z + oz * (off + o), ox * na, ny, oz * na, rough, metal));
      }
      if (last.length) for (let k = 0; k < row.length; k += 2) {
        const q4 = [last[k], last[k + 1], row[k], row[k + 1]], lay = ([a, b, c, e]: number[], flip: boolean): void => { if (flip) this.i.push(a, b, c, c, b, e); else this.i.push(a, c, b, c, e, b); };
        lay(q4, d > 0);
        if (!solid && kind !== 'box' && kind !== 'wood') lay(q4.map((j) => { const t = j * 3; return this.put(this.p[t], this.p[t + 1], this.p[t + 2], -this.n[t], -this.n[t + 1], -this.n[t + 2], rough, metal); }), d < 0); // thin steel, seen from behind too
      }
      last = row;
      if (solid || end > 0.45) continue;
      const w = kind === 'w_wood_post' || kind === 'wood', back = off + (kind === 'wood' ? 0.15 : 0.17);
      this.lin.set(w ? 0x6d6152 : 0x969b9d);
      this.block(x + ox * back, y - 0.35, y + 0.64 - end, z + oz * back, dx, dz, w ? 0.075 : 0.05, w ? 0.09 : 0.06, w ? 0.92 : 0.5, w ? 0 : 0.6);
      f.take(x + ox * back, z + oz * back, 0.15);
    }
  }

  build(f: Furniture): void {
    if (!this.i.length) return;
    const g = new THREE.InstancedBufferGeometry();
    for (const [k, v] of [['position', this.p], ['normal', this.n], ['paint', this.c], ['stuff', this.m]] as [string, number[]][]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, 3));
    g.setIndex(this.i);
    g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(4), 4)); g.setAttribute('more', new THREE.InstancedBufferAttribute(new Float32Array([0, 1, 0xffffff, 0]), 4));
    g.instanceCount = 1;
    f.whole.push(g);
  }
}
