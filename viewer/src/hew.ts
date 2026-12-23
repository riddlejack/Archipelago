// Ledges, overhangs and corners for a wall that the eye comes near. A world keeps its cliffs in steps of two to five metres, all that a survey from
// the air can vouch for and all that is seen from across a valley. As the eye comes closer the squares of that mesh are cut finer here, and the wall is
// given what such rock is like and no survey sees, since it lies under the brinks: beds that hold stand out, the weak ones between them are eaten
// back, the last hard bed makes a cap, and joints cut it all into bays. It is worked out from the place alone, so the same wall is the same every time.
import * as THREE from 'three/webgpu';

export interface HewDoc {
  /** 0 one mass of rock, 1 flat beds; metres of beds before they come round again, and how they dip */
  bedded: number; kind?: string; pile: number; dip: [number, number];
  /** how beds that do not lie nearly flat lie: no ledges and no hollows in those */
  lie?: number[];
  /** the packs of beds that weather eats into: from, to, and how weak (0 to 1) */
  weak?: number[][];
  /** each bed's top, and how hard it is (0 to 1) */
  layers?: number[][];
}

/** metres from the eye within which a square is at most so wide */
const RINGS: readonly [number, number][] = [[70, 0.65], [150, 1.3], [330, 2.6]];
const CUTS = 8;
/** how much of a wall of each kind stands in courses (photocopy/cliffs.py) */
const COURSES: Record<string, number> = { basalt: 0.55, sandstone: 0.55, limestone: 0.5, karst: 0.3, tuff: 0.4, conglomerate: 0.35, chalk: 0.3 };
const TRIANGLES = 700_000;

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const chaos = (i: number, j: number) => { const h = Math.imul(i ^ 0x5bf03635, 0x27d4eb2d) ^ Math.imul(j + 0x165667b1, 0x9e3779b1), k = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return ((k ^ (k >>> 13)) >>> 0) / 4294967296; };

const SIDE = 32;
let lattice: Float32Array | null = null;
/** Smooth random numbers in space, about -1 to 1. */
function wave(x: number, y: number, z: number): number {
  if (!lattice) { lattice = new Float32Array(SIDE ** 3); for (let i = 0; i < lattice.length; i++) lattice[i] = chaos(i, 77) * 2 - 1; }
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t: number) => t * t * (3 - 2 * t), a = f(x - i), b = f(y - j), c = f(z - k), m = SIDE - 1;
  const at = (i: number, j: number, k: number) => lattice![((i & m) * SIDE + (j & m)) * SIDE + (k & m)];
  const line = (j: number, k: number) => { const p = at(i, j, k); return p + (at(i + 1, j, k) - p) * a; };
  const flat = (k: number) => { const p = line(j, k); return p + (line(j + 1, k) - p) * b; };
  const p = flat(k);
  return p + (flat(k + 1) - p) * c;
}

/** Bays between joints that go straight down: a number for the one a place is in, and metres to its edge. */
function bay(x: number, z: number, size: number, salt: number): [number, number] {
  const X = x / size, Z = z / size, I = Math.floor(X), J = Math.floor(Z);
  let d1 = 9, d2 = 9, who = 0;
  for (let j = J - 1; j <= J + 1; j++) for (let i = I - 1; i <= I + 1; i++) {
    const r = chaos(i + salt, j), s = chaos(j - salt, i), d = Math.max(Math.abs(i + 0.15 + 0.7 * r - X), Math.abs(j + 0.15 + 0.7 * s - Z));
    if (d < d1) { d2 = d1; d1 = d; who = (r * 7.13 + s * 3.7) % 1; } else if (d < d2) d2 = d;
  }
  return [who, (d2 - d1) * size * 0.5];
}

/** Metres that the rock stands out of the mesh at a place, less than nothing where it is eaten back; and how deep in a hollow the place is. */
export function carver(doc: HewDoc): (x: number, y: number, z: number, under: number, sheer: number, cell: number) => [number, number] {
  const B = doc.lie ? 0.1 : Math.max(doc.bedded, COURSES[doc.kind ?? ''] ?? 0), W = doc.weak ?? [], L = doc.layers ?? [], P = doc.pile;
  const find = (q: number[][], k: number, s: number) => { let a = 0, b = q.length - 1; while (a < b) { const m = (a + b) >> 1; if (q[m][k] < s) a = m + 1; else b = m; } return a; };
  // deepest right under the roof, and running out to nothing over what has fallen from it
  const hollow = (t: number, roof: number) => Math.min(1, t / 0.75) ** 1.3 * clamp((1 - t) / roof);
  return (x, y, z, under, sheer, cell) => {
    const sway = 0.9 * wave(x / 37, y / 60, z / 37) + 0.12 * wave(x / 4 + 9, y / 9, z / 4), [who, edge] = bay(x + 1.5 * wave(x / 9, y / 14, z / 9), z + 1.5 * wave(x / 9 + 5, y / 14, z / 9), 7.5, 31);
    // (each bay breaks off at a height of its own)
    const lies = y + doc.dip[0] * x + doc.dip[1] * z + sway, s = ((lies % P) + P) % P, weak = (((lies + 2.4 * (who - 0.5)) % P) + P) % P;
    let out = 0, deep = 0;
    if (B > 0.1 && W.length) {
      const [a, b, much] = W[find(W, 1, weak)], tall = b - a, here = clamp(wave(x / 41, y / 23, z / 41) * 2.6 + 0.8 * B - 0.25);
      if (weak > a) deep = hollow((weak - a) / tall, 0.05 + (0.3 * cell) / tall) * much * Math.min(1.2 + 0.45 * tall, 3.6) * here * (0.55 + 0.75 * who);
      // the last hard bed is a cap with the deepest hollow under it
      const cap = 1.4 + 2.6 * clamp(wave(x / 53 + 3, 0.5, z / 53) + 0.4) + 0.8 * who, low = 2.4 + 3 * clamp(wave(x / 29 + 7, 0.5, z / 29) + 0.5);
      if (under > cap) deep = Math.max(deep, hollow(1 - clamp((under - cap) / low), 0.05 + (0.3 * cell) / low) * 2.8 * clamp(wave(x / 33 + 1, 0.5, z / 33) * 1.8 + 0.7) * (0.5 + 0.8 * who));
      if (L.length) {
        // and bed by bed: the harder the further out, with a sharp lower edge
        const i = find(L, 0, s), lo = i ? L[i - 1][0] : 0, thick = L[i][0] - lo, fine = clamp((thick / cell - 0.8) / 1.4), t = (s - lo) / thick;
        out += fine * ((L[i][1] - 0.5) * 1.9 - 0.45 * smooth(0.55, 1, t) - 0.3 * Math.exp(-(((s - lo) / Math.max(0.16, cell * 0.4)) ** 2)));
      }
      const k = clamp((B - 0.1) / 0.4);
      deep *= k * sheer;
      out *= k;
    }
    // each bay stands a little before or behind its neighbours, and the joint between them is open here and there
    const slab = chaos(Math.floor(who * 65536), Math.floor((y + sway * 4 + who * 40) / (11 + 9 * (1 - B))));
    out += (slab - 0.5) * (1.5 - 0.5 * B);
    const crack = Math.exp(-((edge / Math.max(0.22, cell * 0.45)) ** 2)) * clamp(wave(x / 13 + 2, y / 21, z / 13) * 1.8 + 0.4);
    out -= crack * 0.55;
    out += 0.35 * wave(x / 3.1, y / (3.1 - 1.4 * B), z / 3.1) * clamp(2.2 - cell);
    return [(out + 0.35) * (0.35 + 0.65 * sheer) + 0.9 * sheer * clamp((B - 0.1) / 0.4) - deep, clamp(deep / 4 + crack * 0.3)];
  };
}

interface Tile {
  mesh: THREE.Mesh;
  /** the mesh as it came, how wide its squares are, and into how many each is cut now */
  plain: THREE.BufferGeometry; cell: number; cuts: number;
  /** metres from each corner to where the rock ends */
  far: Float32Array;
  /** edges that a neighbour may share: by place, their two ends */
  rim?: Map<string, [number, number]>;
}

const near = (q: number) => { const r = q * 8, i = Math.round(r), d = r - i; return Math.abs(d) > 0.4 ? [i, i + Math.sign(d)] : [i]; };

export class Hew {
  private readonly tiles: Tile[] = [];
  private readonly brink = new Map<number, number>();
  private readonly carve: ReturnType<typeof carver>;
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private todo: Tile[] = [];
  /** triangles that have been added */
  triangles = 0;

  /** `free` is how far out a wall may stand at a place, and `changed` is told of every tile that gets another mesh. */
  constructor(doc: HewDoc, private readonly free: (x: number, y: number, z: number) => number, private readonly changed: (from: THREE.BufferGeometry, to: THREE.BufferGeometry) => void) { this.carve = carver(doc); }

  private static key(x: number, z: number): number { return Math.round(x / 6) * 65536 + Math.round(z / 6); }

  add(mesh: THREE.Mesh, far: Float32Array): void {
    const g = mesh.geometry, P = g.getAttribute('position').array as Float32Array, I = g.index!.array as Uint32Array, m = Math.min(I.length / 6, 300), by = Math.floor(I.length / 6 / m) * 6;
    let cell = 0;
    for (let i = 0; i < m; i++) { const p = I[i * by] * 3, q = I[i * by + 1] * 3; cell += Math.hypot(P[p] - P[q], P[p + 1] - P[q + 1], P[p + 2] - P[q + 2]) / m; }
    this.tiles.push({ mesh, plain: g, cell, cuts: 1, far });
    for (let k = 0; k < P.length; k += 3) { const id = Hew.key(P[k], P[k + 2]), y = this.brink.get(id); if (y === undefined || y < P[k + 1]) this.brink.set(id, P[k + 1]); }
  }

  /** The highest rock within a dozen metres. */
  private top(x: number, z: number): number {
    let y = -1e9;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) y = Math.max(y, this.brink.get(Hew.key(x + a * 6, z + b * 6)) ?? -1e9);
    return y;
  }

  /** Cuts what the eye has come near. One tile a frame, or all of them at once where it has jumped. */
  update(eye: THREE.Vector3): void {
    const step = this.last.distanceTo(eye), jump = step > 40;
    if (step > 6) {
      this.last.copy(eye);
      let sum = 0;
      const want = this.tiles.map((t) => ({ t, d: Math.max(0, t.plain.boundingBox!.distanceToPoint(eye)) })).sort((a, b) => a.d - b.d).map(({ t, d }) => {
        // (what has been cut stays so a little longer than it takes to be cut)
        const ring = RINGS.find(([r]) => d < r * (t.cuts > 1 ? 1.15 : 1));
        let cuts = 1;
        while (ring && cuts < CUTS && t.cell / cuts > ring[1] * 1.4) cuts *= 2;
        const n = (t.plain.index!.count / 3) * cuts * cuts;
        if (cuts > 1 && sum + n > TRIANGLES) cuts = 1; else if (cuts > 1) sum += n;
        return { t, cuts };
      });
      this.triangles = sum;
      const turned = new Set(want.filter(({ t, cuts }) => t.cuts !== cuts).map(({ t }) => t));
      if (turned.size) {
        for (const { t, cuts } of want) t.cuts = cuts;
        // whoever meets one of them has to meet its new edge
        const again = want.filter(({ t }) => turned.has(t) || (t.cuts > 1 && [...turned].some((q) => q.plain.boundingBox!.intersectsBox(t.plain.boundingBox!)))).map(({ t }) => t);
        this.todo = [...again, ...this.todo.filter((t) => !again.includes(t))];
      }
    }
    do {
      const t = this.todo.shift();
      if (!t) return;
      this.cut(t);
    } while (jump);
  }

  private rim(t: Tile): Map<string, [number, number]> {
    if (t.rim) return t.rim;
    const P = t.plain.getAttribute('position').array as Float32Array, I = t.plain.index!.array as Uint32Array, n = P.length / 3, uses = new Map<number, number>();
    for (let i = 0; i < I.length; i += 6) { const v = [I[i], I[i + 1], I[i + 2], I[i + 5]]; for (let e = 0; e < 4; e++) { const a = v[e], b = v[(e + 1) % 4], k = Math.min(a, b) * n + Math.max(a, b); uses.set(k, (uses.get(k) ?? 0) + 1); } }
    t.rim = new Map();
    for (const [k, u] of uses) if (u === 1) { const a = Math.floor(k / n), b = k % n; t.rim.set([0, 1, 2].map((e) => Math.round((P[a * 3 + e] + P[b * 3 + e]) * 4)).join(','), [a, b]); }
    return t.rim;
  }

  private cut(t: Tile): void {
    const was = t.mesh.geometry, g = t.cuts === 1 ? t.plain : this.finer(t);
    if (was === g) return;
    t.mesh.geometry = g;
    this.changed(was, g);
    if (was !== t.plain) was.dispose();
  }

  private finer(t: Tile): THREE.BufferGeometry {
    const c = t.cuts, src = t.plain, I = src.index!.array as Uint32Array, quads = I.length / 6;
    const P = src.getAttribute('position').array as Float32Array, G = src.getAttribute('gk').array as Int8Array, n = P.length / 3;
    const rest = ['nk', 'paint', 'way', 'who', 'big'].map((name) => ({ name, a: src.getAttribute(name) as THREE.BufferAttribute | undefined })).filter((q) => q.a).map((q) => ({ name: q.name, a: q.a!.array as Float32Array, w: q.a!.itemSize, norm: q.a!.normalized }));
    // how finely each edge on the rim may be cut: as finely as whoever is on its other side
    const mates = this.tiles.filter((q) => q !== t && q.plain.boundingBox!.intersectsBox(src.boundingBox!)), edgeCuts = new Map<number, number>();
    for (const [, [a, b]] of this.rim(t)) {
      const at = [0, 1, 2].map((e) => near((P[a * 3 + e] + P[b * 3 + e]) / 2));
      let k = 0;
      for (const q of mates) { const r = this.rim(q); if (at[0].some((x) => at[1].some((y) => at[2].some((z) => r.has(`${x},${y},${z}`))))) { k = q.cuts; break; } }
      edgeCuts.set(Math.min(a, b) * n + Math.max(a, b), Math.min(k, c)); // (0: nobody is, and the rock ends)
    }
    const inner = c - 1, most = n + quads * (inner * inner + 4 * inner), xyz = new Float32Array(most * 3), base = new Float32Array(most * 3), dir = new Float32Array(most * 3), push = new Float32Array(most), dark = new Float32Array(most), deeps = new Float32Array(most);
    const out = rest.map((q) => new (q.a.constructor as { new(n: number): Float32Array })(most * q.w));
    let count = n;
    const face = (k: number) => { const x = G[k * 4], y = G[k * 4 + 1], z = G[k * 4 + 2], l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
    const W = rest.find((q) => q.name === 'way')?.a, V = this.carve, cell = t.cell / c;
    /** A corner of the new mesh, `f` of the way between four of the old. */
    const lay = (id: number, v: number[], f: number[], still: boolean): number => {
      const o = id * 3, p = [0, 0, 0], N = [0, 0, 0];
      let far = 0, seen = 0;
      const F = v.map(face);
      v.forEach((k, i) => { for (let e = 0; e < 3; e++) { p[e] += P[k * 3 + e] * f[i]; N[e] += F[i][e] * f[i]; } far += t.far[k] * f[i]; if (W) seen += Math.max(0, W[k * 4 + 2] / 127) * f[i]; });
      // rounded as its normals say, or the old squares would show
      const r = [0, 0, 0];
      v.forEach((k, i) => { const d = F[i][0] * (p[0] - P[k * 3]) + F[i][1] * (p[1] - P[k * 3 + 1]) + F[i][2] * (p[2] - P[k * 3 + 2]); for (let e = 0; e < 3; e++) r[e] += F[i][e] * d * f[i]; });
      const l = Math.hypot(N[0], N[1], N[2]) || 1;
      for (let e = 0; e < 3; e++) { N[e] /= l; base[o + e] = p[e] - 0.6 * r[e]; }
      deeps[id] = v.reduce((s, k, i) => s + G[k * 4 + 3] * f[i], 0);
      rest.forEach((q, m) => { for (let e = 0; e < q.w; e++) { let s = 0; if (q.name === 'who') s = q.a[v[0] * q.w + e]; else v.forEach((k, i) => { s += q.a[k * q.w + e] * f[i]; }); out[m][id * q.w + e] = s; } });
      // things stand on ledges, so those stay; the rest moves level, for beds lie level
      const flat = Math.hypot(N[0], N[2]) || 1, much = smooth(0.8, 0.5, N[1]) * (1 - seen);
      dir[o] = N[0] / flat; dir[o + 1] = 0; dir[o + 2] = N[2] / flat;
      if (!still && much > 0) {
        const [x, y, z] = [base[o], base[o + 1], base[o + 2]], [d, h] = V(x, y, z, this.top(x, z) - y, smooth(0.62, 0.3, N[1]), cell), room = Math.min(far * 0.45, this.free(x, y, z));
        push[id] = clamp(d, -Math.min(2, room), Math.min(2.6, room)) * much;
        dark[id] = h * Math.min(1, room) * much;
      }
      return id;
    };
    const still = new Set<number>(), mids: [number, number, number, number][] = [];
    for (const [k, m] of edgeCuts) if (m < 2) { still.add(Math.floor(k / n)); still.add(k % n); }
    const used = new Uint8Array(n);
    const idx = new Uint32Array(quads * c * c * 6), edges = new Map<number, Uint32Array>(), grid = new Uint32Array((c + 1) ** 2);
    let w = 0;
    for (let q = 0; q < quads; q++) {
      const v = [I[q * 6], I[q * 6 + 1], I[q * 6 + 2], I[q * 6 + 5]];
      for (const k of v) if (!used[k]) { used[k] = 1; lay(k, [k], [1], still.has(k)); }
      const line = (a: number, b: number): Uint32Array => { // from a to b, both ends with it
        const lo = Math.min(a, b), hi = Math.max(a, b), key = lo * n + hi;
        let e = edges.get(key);
        if (!e) {
          e = new Uint32Array(c + 1);
          e[0] = lo; e[c] = hi;
          const m = edgeCuts.get(key) ?? c;
          for (let i = 1; i < c; i++) e[i] = lay(count++, [lo, hi], [1 - i / c, i / c], m < 2);
          if (m > 1 && m < c) for (let i = 1; i < c; i++) { // straight between the corners that the other side has
            const s = c / m, a0 = Math.floor(i / s) * s, f = (i - a0) / s;
            if (f) { push[e[i]] = NaN; const A = e[a0], C = e[a0 + s]; mids.push([e[i], A, C, f]); }
          }
          edges.set(key, e);
        }
        return a < b ? e : e.slice().reverse();
      };
      const [A, B, C, D] = [line(v[0], v[1]), line(v[1], v[2]), line(v[3], v[2]), line(v[0], v[3])], m = c + 1;
      for (let i = 0; i <= c; i++) { grid[i] = A[i]; grid[c * m + i] = C[i]; grid[i * m] = D[i]; grid[i * m + c] = B[i]; }
      for (let j = 1; j < c; j++) for (let i = 1; i < c; i++) { const x = i / c, y = j / c; grid[j * m + i] = lay(count++, v, [(1 - x) * (1 - y), x * (1 - y), x * y, (1 - x) * y], false); }
      for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) { const a = grid[j * m + i], b = grid[j * m + i + 1], d = grid[(j + 1) * m + i], e = grid[(j + 1) * m + i + 1]; idx.set([a, b, e, a, e, d], w); w += 6; }
    }
    for (let k = 0; k < count; k++) if (push[k] === push[k]) for (let e = 0; e < 3; e++) xyz[k * 3 + e] = base[k * 3 + e] + dir[k * 3 + e] * push[k];
    for (const [k, a, b, f] of mids) for (let e = 0; e < 3; e++) xyz[k * 3 + e] = xyz[a * 3 + e] * (1 - f) + xyz[b * 3 + e] * f;
    // which way it faces now; and the light falls as the survey said, turned by as much
    const sum = new Float32Array(count * 3), gk = new Int8Array(count * 4), nk = out[rest.findIndex((q) => q.name === 'nk')], paint = out[rest.findIndex((q) => q.name === 'paint')];
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, d = idx[i + 2] * 3, ux = xyz[b] - xyz[a], uy = xyz[b + 1] - xyz[a + 1], uz = xyz[b + 2] - xyz[a + 2], vx = xyz[d] - xyz[a], vy = xyz[d + 1] - xyz[a + 1], vz = xyz[d + 2] - xyz[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      for (const k of [a, b, d]) { sum[k] += x; sum[k + 1] += y; sum[k + 2] += z; }
    }
    const rim = new Set<number>();
    for (const [key] of edgeCuts) for (const k of edges.get(key) ?? []) rim.add(k);
    for (let k = 0; k < count; k++) {
      const o = k * 3, l = Math.hypot(sum[o], sum[o + 1], sum[o + 2]) || 1;
      let N = [sum[o] / l, sum[o + 1] / l, sum[o + 2] / l];
      if (rim.has(k) && push[k] === push[k]) N = this.leans(base, dir, k, cell, N);
      const q = k * 4, much = Math.min(1, Math.abs(push[k] || 0) * 4 + 0.6), M = [nk[q], nk[q + 1], nk[q + 2]].map((v, e) => (v / 127) * (1 - much) + N[e] * much), s = Math.hypot(M[0], M[1], M[2]) || 1;
      for (let e = 0; e < 3; e++) { gk[q + e] = Math.round(N[e] * 127); nk[q + e] = Math.round((M[e] / s) * 127); }
      gk[q + 3] = Math.round(deeps[k]); // (how the beds are laid there, afar.ts)
      paint[q + 3] *= 1 - 0.6 * Math.min(1, dark[k]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(xyz.slice(0, count * 3), 3));
    rest.forEach((q, m) => g.setAttribute(q.name, new THREE.BufferAttribute(out[m].slice(0, count * q.w), q.w, q.norm)));
    g.setAttribute('gk', new THREE.BufferAttribute(gk, 4, true));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }

  /** The normal of a corner on the rim, where only half of what is about it is in this tile: from the wall's own and how the carving changes there. */
  private leans(base: Float32Array, dir: Float32Array, k: number, cell: number, N: number[]): number[] {
    const o = k * 3, x = base[o], y = base[o + 1], z = base[o + 2], T = [-dir[o + 2], dir[o]], top = this.top(x, z), at = (a: number, b: number) => this.carve(x + T[0] * a, y + b, z + T[1] * a, top - y - b, 1, cell)[0];
    const e = cell * 0.8, along = (at(e, 0) - at(-e, 0)) / (2 * e), up = (at(0, e) - at(0, -e)) / (2 * e), h = Math.hypot(N[0], N[2]);
    const q = [dir[o] * h - T[0] * along, clamp(N[1], -0.5, 0.9) * 0.5 - up, dir[o + 2] * h - T[1] * along], l = Math.hypot(q[0], q[1], q[2]) || 1;
    return h < 0.3 ? N : q.map((v) => v / l);
  }
}
