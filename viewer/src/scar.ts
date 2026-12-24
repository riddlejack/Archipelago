// The face of a bank that a river eats into (photocopy/scar.py says where the ground breaks off). The survey's ground is one height for each
// spot and can only slope there. Here the lip leans out over the drop, dark with roots; under it the earth has fallen away, clod by
// clod; twigs and roots stick out of it, and what fell lies at its foot. Close by it is built finely, a few metres at a time.
import * as THREE from 'three/webgpu';
import { Fn, If, abs, attribute, cameraPosition, clamp, cross, dFdx, dFdy, float, fract, max, mix, normalize, oneMinus, positionWorld, property, select, smoothstep, step, texture, transformNormalToView, varying, vec2, vec3, vec4 } from './nodes';
import { solid } from './casters';
import type { Floor } from './floor';
import { GroundLight } from './leaf-light';
import { mulberry, noiseTexture } from './noise';
import type { PlantGround } from './plant-ground';
import type { Terrain } from './terrain';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const APART = 0.25; // metres between two points of a line (scar.py)
const PIECE = 5, NEAR = 26, CLOSE = 15; // metres of edge built at once; how near the eye must be for the fine one, and for its roots, grass and crumbs
const EARTH = 0, CLOD = 1, WOOD = 2, BLADE = 3;
const BANK = 16; // the row of the floor's table for a bank's bare face (floor.ts)

const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (i: number, j: number, k: number): number => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function wavy(x: number, y: number, k: number): number {
  const i = Math.floor(x), j = Math.floor(y), a = smooth(0, 1, x - i), b = smooth(0, 1, y - j);
  return (hash(i, j, k) * (1 - a) + hash(i + 1, j, k) * a) * (1 - b) + (hash(i, j + 1, k) * (1 - a) + hash(i + 1, j + 1, k) * a) * b - 0.5;
}
/** Clods: how far each stands out, with a crack round it. */
function clods(x: number, y: number, k: number): number {
  const i = Math.floor(x), j = Math.floor(y);
  let one = 9, two = 9, own = 0;
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
    const d = Math.hypot(i + a + hash(i + a, j + b, k) - x, j + b + hash(i + a, j + b, k + 7) - y);
    if (d < one) { two = one; one = d; own = hash(i + a, j + b, k + 13); } else if (d < two) two = d;
  }
  return (own - 0.5) + 0.7 * (smooth(0, 0.35, two - one) - 0.7);
}

/** One edge: where it runs, which way is out, and how tall the bare earth under it is. */
class Line {
  readonly long: number;
  constructor(private readonly q: number[], private readonly H: (x: number, z: number) => number, readonly id: number) { this.long = (q.length / 3 - 1) * APART; }
  at(s: number): { x: number; z: number; ox: number; oz: number; tall: number } {
    const { q } = this, n = q.length / 3, t = Math.min(n - 1.001, Math.max(0, s / APART)), i = Math.floor(t), a = t - i;
    const v = (k: number, c: number) => q[Math.min(n - 1, Math.max(0, k)) * 3 + c] / 100, tx = v(i + 2, 0) - v(i - 1, 0), tz = v(i + 2, 1) - v(i - 1, 1), l = Math.hypot(tx, tz) || 1;
    return { x: v(i, 0) * (1 - a) + v(i + 1, 0) * a, z: v(i, 1) * (1 - a) + v(i + 1, 1) * a, ox: -tz / l, oz: tx / l, tall: v(i, 2) * (1 - a) + v(i + 1, 2) * a };
  }
  /** How sharply the edge stands out into the air here: 0 where it runs straight or bends in, 1 at a corner of a metre or less. */
  juts(s: number): number { const a = this.at(Math.max(0, s - 0.6)), b = this.at(Math.min(this.long, s + 0.6)); return smooth(0.25, 1.1, (b.x - a.x) * (b.ox - a.ox) + (b.z - a.z) * (b.oz - a.oz)); }
  /** Whether a place is within a metre of the stretch from `a` to `b`. */
  near(x: number, z: number, a: number, b: number): boolean { for (let s = a; s <= b; s += 0.5) { const q = this.at(s); if (Math.hypot(q.x - x, q.z - z) < 1) return true; } return false; }

  /** The face across the line at `s`: out from the line and up from the sea, from the turf behind it to the ground before it, each with how much
   *  daylight gets there, whether it is the top, and how deep under it. */
  cut(s: number, fine: boolean): number[][] {
    const { H, id } = this, p = this.at(s), h = (u: number) => H(p.x + p.ox * u, p.z + p.oz * u), top = h(-0.45), end = smooth(0, 1.4, Math.min(s, this.long - s));
    // how far out the survey's own slope has come at each depth: nothing of the face may lie behind it
    const slope: number[] = []; let most = 0;
    for (let u = -0.45; u <= 2.4; u += 0.075) { most = Math.max(most, top - h(u)); slope.push(most); }
    const own = (v: number) => { let i = 0; while (i < slope.length - 1 && slope[i] < v) i++; const a = i ? slope[i - 1] : 0, b = slope[i]; return -0.45 + 0.075 * (i ? i - 1 + (b > a ? Math.min(1, (v - a) / (b - a)) : 1) : 0); };
    const long = wavy(s / 1.7, id, 1) * 0.6 + wavy(s / 0.6, id, 2) * 0.4;
    const tall = Math.max(0.3, Math.min(p.tall, most)), juts = this.juts(s);
    // no more of it hangs than roots can hold, a hand or two; a corner has nothing to hold it on either side, and goes first
    const lip = own((0.42 - 0.24 * juts) * tall) + (0.07 + 0.13 * long) * end * (1 - juts);
    // (it comes away a clod at a time, and where one has just gone there is a notch)
    const gone = smooth(0.08, 0.30, wavy(s / 0.42, id, 11)) * 0.10 + smooth(0.02, 0.32, wavy(s / 1.15, id, 12)) * 0.20, rag = (wavy(s / 0.17, id, 3) * 0.11 + wavy(s / 0.06, id, 4) * 0.05 - gone) * end, thick = 0.15 + 0.10 * wavy(s / 0.35, id, 5);
    const out: number[][] = [], put = (u: number, y: number, light: number, flat: number, deep: number) => out.push([u, y, light, flat, deep]);
    // the turf, from where it lies on the ground to where it hangs
    for (const t of fine ? [0, 0.25, 0.5, 0.75, 0.92] : [0, 0.6]) {
      const u = -0.6 + (lip + rag + 0.6) * t, sag = 0.045 * t ** 4 + (0.03 * wavy(s / 0.25, u * 4, 6) + (fine ? 0.045 * clods(s / 0.19, u / 0.16, id + 31) : 0)) * t;
      put(u, Math.max(h(u) + 0.012 * smooth(0, 0.2, t), top - sag) - (t ? 0 : 0.03), 1, 1, 0);
    }
    // its edge, torn off and not cut: lumps held by roots, each with its own lean
    for (const t of fine ? [0.12, 0.3, 0.48, 0.66, 0.84, 1] : [0.3, 1]) {
      const lump = fine ? 0.09 * clods(s / 0.13, t * 1.7, id + 33) + 0.05 * wavy(s / 0.045, t * 5, id + 34) : 0;
      put(lip + rag * (1 - 0.4 * t ** 3) + (lump - 0.05 * t * t) * end, top - 0.045 - (0.035 + thick) * t, 0.9 - 0.45 * t, t < 0.2 ? 0.5 : 0, thick * t);
    }
    // the face: hollowed under the roots, broken into clods, and further out below, where it has not yet all come away
    const from = thick + 0.09, to = tall * (1.02 + 0.25 * long), n = fine ? 20 : 4;
    let u = lip, y = top;
    for (let k = 0; k <= n; k++) {
      const v = from + (to - from) * (k / n) ** (fine ? 0.9 : 1), f = v / to;
      const hollow = (0.09 + 0.10 * wavy(s / 0.9, id, 8)) * end * smooth(0, 0.22, f) * (1 - 0.85 * smooth(0.35, 1.02, f));
      const beds = 0.012 * wavy((top - v) * 7, id, 9), rough = fine ? 0.09 * clods(s / 0.26, (top - v) / 0.24, id) + 0.055 * clods(s / 0.10, (top - v) / 0.09, id + 3) : 0;
      const ribs = 0.11 * wavy(s / 0.7 + v * 0.3, v * 0.7, id + 5);
      u = Math.max(own(v) + 0.02 * end - 0.06 * (1 - end), lip - hollow - 0.02 + (beds + ribs + rough) * end * smooth(0, 0.12, f));
      y = top - v;
      put(u, y, 0.30 + 0.62 * smooth(0.02, 0.75, f) + rough * 1.6, 0, v);
    }
    // and what fell: a heap that leans on it and runs out on the slope below
    const w = 0.75 + 0.5 * long, m = fine ? 6 : 2;
    for (let k = 1; k <= m; k++) {
      const t = k / m, a = u + w * t, lumps = fine ? 0.10 * clods((s + 40) / 0.21, a / 0.2, id + 21) + 0.05 * clods(s / 0.08, a / 0.08, id + 22) : 0;
      const heap = (y - h(a)) * (1 - t) ** 2.2 + lumps * (1 - t) + 0.10 * (1 - t) - 0.05 * t * t;
      put(a, h(a) + Math.max(-0.05, heap * end), 0.75 + 0.25 * t, 0.25 * t, to);
    }
    return out;
  }
}

interface Built { p: number[]; n: number[]; w: number[]; idx: number[] }

/** A stretch of the face. */
function stretch(L: Line, a: number, b: number, fine: boolean): Built {
  const o: Built = { p: [], n: [], w: [], idx: [] }, count = Math.max(1, Math.round((b - a) / (fine ? 0.055 : 0.45))), rows: THREE.Vector3[][] = [], say: number[][][] = [];
  for (let i = -1; i <= count + 1; i++) {
    const s = a + ((b - a) * i) / count, q = L.at(s), c = L.cut(Math.min(L.long, Math.max(0, s)), fine);
    rows.push(c.map(([u, y]) => new THREE.Vector3(q.x + q.ox * u, y, q.z + q.oz * u)));
    say.push(c);
  }
  const m = rows[0].length, X = new THREE.Vector3(), Y = new THREE.Vector3();
  for (let i = 1; i <= count + 1; i++) for (let k = 0; k < m; k++) {
    const v = rows[i][k], [, , light, flat, deep] = say[i][k];
    X.subVectors(rows[i + 1][k], rows[i - 1][k]); Y.subVectors(rows[i][Math.min(m - 1, k + 1)], rows[i][Math.max(0, k - 1)]);
    Y.cross(X).normalize(); // (down the face, then along it: out)
    o.p.push(v.x, v.y, v.z); o.n.push(Y.x, Y.y, Y.z);
    o.w.push(EARTH + flat * 0.49, a + ((b - a) * (i - 1)) / count, deep, light);
    if (i > 1 && k) { const e = (i - 1) * m + k; o.idx.push(e, e - m, e - 1, e - 1, e - m, e - m - 1); }
  }
  return o;
}

/** What sticks out of a stretch, grows on its lip and lies at its foot. */
function trimmed(L: Line, a: number, b: number): Built {
  const o: Built = { p: [], n: [], w: [], idx: [] };
  twigs(o, L, a, b); fringe(o, L, a, b); crumbs(o, L, a, b); pebbles(o, L, a, b);
  return o;
}

function twigs(o: Built, L: Line, a: number, b: number): void {
  const r = mulberry(L.id * 7919 + Math.round(a * 13)), v = new THREE.Vector3(), c = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3();
  const rod = (x: number, y: number, z: number, go: number[], long: number, thick: number, steps: number, kink: number, pull: number, depth: number) => {
    v.set(go[0], go[1], go[2]).normalize(); c.set(x, y, z);
    const own = r(), e = o.p.length / 3, forks: [THREE.Vector3, THREE.Vector3, number][] = [];
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, w = thick * (1 - 0.75 * t);
      side.set(-v.z, 0, v.x); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize(); up.crossVectors(side, v);
      for (let j = 0; j < 3; j++) { const g = (j / 3) * 6.283, x1 = Math.cos(g), y1 = Math.sin(g); const nx = side.x * x1 + up.x * y1, ny = side.y * x1 + up.y * y1, nz = side.z * x1 + up.z * y1; o.p.push(c.x + nx * w, c.y + ny * w, c.z + nz * w); o.n.push(nx, ny, nz); o.w.push(WOOD, own, t, 0.45 + 0.55 * t); }
      if (k) for (let j = 0; j < 3; j++) { const q = e + k * 3 + j, q1 = e + k * 3 + ((j + 1) % 3); o.idx.push(q, q - 3, q1, q1, q - 3, q1 - 3); }
      if (depth && k > 0 && k < steps && r() < 0.75) forks.push([c.clone(), v.clone(), w]);
      c.addScaledVector(v, long / steps);
      v.x += (r() - 0.5) * kink; v.y += (r() - 0.5) * kink - pull / steps; v.z += (r() - 0.5) * kink; v.normalize();
    }
    for (const [at, way, w] of forks) rod(at.x, at.y, at.z, [way.x + (r() - 0.5) * 1.5, way.y + (r() - 0.4) * 1.3, way.z + (r() - 0.5) * 1.5], long * (0.3 + 0.35 * r()), w * 0.65, 4, kink * 1.2, pull, depth - 1);
  };
  const each = (many: number, f: (s: number, q: ReturnType<Line['at']>, c: number[][]) => void) => { for (let i = 0, n = Math.round(many * (b - a)); i < n; i++) { const s = a + r() * (b - a); if (Math.min(s, L.long - s) > 0.5) f(s, L.at(s), L.cut(s, true)); } };
  // fine roots, a beard of them under the turf and single ones further down
  each(46, (_, q, c) => {
    const k = 7 + Math.floor(r() ** 2.4 * 14), [u, y] = c[k], turn = (r() - 0.5) * 1.6;
    rod(q.x + q.ox * (u - 0.02), y, q.z + q.oz * (u - 0.02), [q.ox * 0.7 - q.oz * turn, 0.1 - r(), q.oz * 0.7 + q.ox * turn], 0.05 + 0.32 * r() ** 2, 0.0008 + 0.0022 * r() ** 3, 5, 0.6, 1.1, r() < 0.25 ? 1 : 0);
  });
  // dead wood of the brush on top, whose ground has gone
  each(1.5, (_, q, c) => {
    const k = 5 + Math.floor(r() * 7), [u, y] = c[k], turn = (r() - 0.5) * 1.8;
    rod(q.x + q.ox * (u - 0.05), y, q.z + q.oz * (u - 0.05), [q.ox - q.oz * turn, 0.35 - r() * 0.8, q.oz + q.ox * turn], 0.22 + 0.38 * r(), 0.004 + 0.007 * r(), 6, 0.55, 0.1, 2);
  });
}

/** Grass on the lip, in bunches: what stands a step back stands up, and at the edge it leans out and hangs. */
function fringe(o: Built, L: Line, a: number, b: number): void {
  const r = mulberry(L.id * 3571 + Math.round(a * 19)), v = new THREE.Vector3(), c = new THREE.Vector3(), side = new THREE.Vector3(), f = new THREE.Vector3();
  for (let i = 0, n = Math.round(4.2 * (b - a)); i < n; i++) {
    const s = a + r() * (b - a), t = Math.min(s, L.long - s);
    if (t < 0.3 || wavy(s / 1.3, L.id, 17) + 0.5 < r() * 0.75) continue; // (long stretches have none)
    const q = L.at(s), cut = L.cut(s, true), over = r() ** 0.7, e = cut[4], u = e[0] - 0.34 * (1 - over), tall = 0.13 + 0.24 * r() ** 1.5, many = 14 + Math.floor(34 * r()), own = r();
    const x = q.x + q.ox * u, z = q.z + q.oz * u;
    for (let k = 0; k < many; k++) {
      const g = r() * 6.283, out = r() ** 0.5, long = tall * (0.55 + 0.6 * r()), half = 0.0011 + 0.0011 * r(), at = o.p.length / 3, mine = own * 0.7 + r() * 0.3;
      c.set(x + Math.cos(g) * out * 0.035, e[1] - 0.012, z + Math.sin(g) * out * 0.035);
      v.set(Math.cos(g) * out * 0.75 + q.ox * over * 0.75, 1.15 - 0.45 * over, Math.sin(g) * out * 0.75 + q.oz * over * 0.75).normalize();
      side.set(-v.z, 0, v.x).normalize();
      for (let j = 0; j <= 3; j++) {
        const w = half * (1 - (j / 3) ** 1.5) + 0.0003;
        f.crossVectors(side, v);
        for (const d of [-1, 1]) { o.p.push(c.x + side.x * w * d, c.y, c.z + side.z * w * d); o.n.push(f.x * 0.5, 0.8 + f.y * 0.5, f.z * 0.5); o.w.push(BLADE, mine, j / 3, 0.45 + 0.55 * (j / 3)); }
        if (j) { const p = at + j * 2; o.idx.push(p - 2, p - 1, p, p - 1, p + 1, p); }
        c.addScaledVector(v, long / 3);
        v.y -= 0.32 + 0.5 * over * out; v.normalize();
      }
    }
  }
}

const PEBBLES = [1, 2].map((k) => new THREE.IcosahedronGeometry(1, k).getAttribute('position'));
const BALLS = [0, 1].map((k) => new THREE.IcosahedronGeometry(1, k).getAttribute('position'));
function crumbs(o: Built, L: Line, a: number, b: number): void {
  const r = mulberry(L.id * 104729 + Math.round(a * 17)), v = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), turn = new THREE.Matrix4(), e = new THREE.Euler();
  for (let i = 0, n = Math.round(34 * (b - a)); i < n; i++) {
    const s = a + r() * (b - a), q = L.at(s), c = L.cut(s, true), k = c.length - 7 + r() ** 1.3 * 5.9, j = Math.floor(k), u = c[j][0] + (c[j + 1][0] - c[j][0]) * (k - j), y = c[j][1] + (c[j + 1][1] - c[j][1]) * (k - j);
    const size = i % 31 === 7 ? 0.06 + 0.07 * r() : 0.010 + 0.062 * r() ** 3.4, own = Math.floor(r() * 1e6), BALL = BALLS[size > 0.022 ? 1 : 0];
    if (Math.min(s, L.long - s) < 0.6) continue;
    turn.makeRotationFromEuler(e.set(r() * 6.3, r() * 6.3, r() * 6.3));
    const at = o.p.length / 3, wide = [0.8 + 0.5 * r(), 0.55 + 0.4 * r(), 0.8 + 0.5 * r()];
    for (let t = 0; t < BALL.count; t++) {
      v.fromBufferAttribute(BALL, t);
      const m = size * (1.15 - 0.5 * Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) + 0.7 * wavy(v.x * 1.3 + own, v.y * 1.3 + v.z * 1.1, 31)); // (squarish, a corner or two gone)
      v.set(v.x * wide[0], v.y * wide[1], v.z * wide[2]).applyMatrix4(turn).multiplyScalar(m);
      o.p.push(q.x + q.ox * u + v.x, y + size * 0.12 + v.y, q.z + q.oz * u + v.z);
      o.w.push(CLOD, r() * 0.1 + (own % 97), 0.5, 0.95 - 0.5 * smooth(0.2, -0.7, v.y / size));
    }
    for (let t = 0; t < BALL.count; t += 3) { // (broken earth has flat sides)
      const g = (at + t) * 3; A.set(o.p[g + 3] - o.p[g], o.p[g + 4] - o.p[g + 1], o.p[g + 5] - o.p[g + 2]); B.set(o.p[g + 6] - o.p[g], o.p[g + 7] - o.p[g + 1], o.p[g + 8] - o.p[g + 2]);
      A.cross(B).normalize();
      for (let w = 0; w < 3; w++) { o.n.push(A.x, A.y, A.z); o.idx.push(at + t + w); }
    }
  }
}

/** The river's own stones, round from their journey, where it laid them down with the earth: in the face, and on the heap at its foot. */
function pebbles(o: Built, L: Line, a: number, b: number): void {
  const r = mulberry(L.id * 6101 + Math.round(a * 23)), v = new THREE.Vector3(), n = new THREE.Vector3(), turn = new THREE.Matrix4(), e = new THREE.Euler();
  for (let i = 0, many = Math.round(44 * (b - a)); i < many; i++) {
    const s = a + r() * (b - a), q = L.at(s), c = L.cut(s, true), low = r() < 0.4, k = low ? c.length - 7 + r() * 5 : 14 + r() ** 0.6 * 17, j = Math.min(c.length - 2, Math.floor(k));
    if (Math.min(s, L.long - s) < 0.6 || !low && wavy(s / 1.1, c[j][1] * 2.6, L.id + 41) < r() * 0.4 - 0.2) continue; // (in lenses)
    const u = c[j][0] + (c[j + 1][0] - c[j][0]) * (k - j), y = c[j][1] + (c[j + 1][1] - c[j][1]) * (k - j), size = 0.012 + 0.05 * r() ** 3.2, own = r(), bed = own * 90, at = o.p.length / 3, PEBBLE = PEBBLES[size > 0.026 ? 1 : 0];
    turn.makeRotationFromEuler(e.set((r() - 0.5) * 0.9, r() * 6.3, (r() - 0.5) * 0.9));
    const wide = [1, 0.38 + 0.25 * r(), 0.6 + 0.3 * r()], sunk = size * (low ? 0.1 : 0.45 * r());
    for (let t = 0; t < PEBBLE.count; t++) {
      v.fromBufferAttribute(PEBBLE, t);
      const m = size * (1 + 0.5 * wavy(v.x * 1.1 + bed, v.y * 1.1 + v.z * 0.9, 37) - 0.12 * Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)));
      n.set(v.x / wide[0], v.y / wide[1], v.z / wide[2]).normalize().applyMatrix4(turn);
      v.set(v.x * wide[0], v.y * wide[1], v.z * wide[2]).applyMatrix4(turn).multiplyScalar(m);
      o.p.push(q.x + q.ox * (u - sunk) + v.x, y + (low ? size * 0.15 : 0) + v.y, q.z + q.oz * (u - sunk) + v.z);
      o.n.push(n.x, n.y, n.z);
      o.w.push(CLOD, own, 2 + own, 0.95 - 0.45 * smooth(0.3, -0.7, v.y / size));
      o.idx.push(at + t);
    }
  }
}

function geometry(o: Built): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3));
  g.setAttribute('what', new THREE.Float32BufferAttribute(o.w, 4));
  g.setIndex(o.idx);
  g.computeBoundingSphere();
  return g;
}

function skin(ground: PlantGround, lying: Floor | null): THREE.MeshStandardNodeMaterial {
  const m = solid(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }));
  const nor = property('vec3', 'scarN'), rough = property('float', 'scarR'), matt = property('float', 'scarM');
  const what = varying(attribute('what', 'vec4')) as N, face = varying(attribute('normal', 'vec3')) as N;
  m.colorNode = Fn(() => {
    const p = positionWorld, n = normalize(face).toVar(), dx = dFdx(p).toVar(), dy = dFdy(p).toVar(), wood = step(1.5, what.x).toVar(), blade = step(2.5, what.x).toVar(), clod = step(0.75, what.x).mul(oneMinus(wood)).toVar();
    const flat = clamp(what.x.mul(2), 0, 1).mul(oneMinus(clod)).mul(oneMinus(wood)).toVar(), deep = what.z.toVar();
    const broad = texture(noiseTexture(), vec2(what.y, p.y.mul(1.3)).div(1.9)).toVar(), fine = texture(noiseTexture(), vec2(what.y, p.y).mul(1.7)).toVar();
    // the colour of bare earth here is the one it was seen to have a step down the bank; on top, that of the ground behind
    const seen = ground.colourNode(p.xz).toVar();
    const top = step(0.5, flat).mul(step(broad.g.sub(0.5).mul(0.5).add(0.62), n.y)).toVar(), cls = select(top.greaterThan(0.5), float(0), float(BANK)).toVar();
    // (from above, from the south or from the west, whichever it faces, with a crumbled line between them)
    const f = abs(normalize(cross(dx, dy))).add(abs(n)).mul(0.5).add(vec3(broad.r, fine.r, broad.b).sub(0.5).mul(0.25)).toVar(), level = step(max(f.x, f.z), f.y).toVar(), east = step(f.z, f.x).toVar();
    const lay = (q: N) => select(level.greaterThan(0.5), q.xz, vec2(mix(q.x, q.z, east), q.y.negate()));
    const col = seen.toVar(), lean = vec3(0).toVar(), r = float(0.95).toVar();
    if (lying) If(wood.lessThan(0.5), () => {
      const g = lying.read(cls, lay(p.add(what.y.mul(clod))).toVar(), lay(dx).toVar(), lay(dy).toVar(), vec3(0, -1, 0));
      col.assign(mix(seen, g.own, lying.say(cls)).mul(g.tint).mul(mix(vec3(0.42, 0.46, 0.55), vec3(1), g.lit)));
      lean.assign(select(level.greaterThan(0.5), vec3(g.lean.x, 0, g.lean.y), vec3(g.lean.x.mul(oneMinus(east)), g.lean.y.negate(), g.lean.x.mul(east))).mul(mix(float(0.9), float(1), top)));
      r.assign(g.rough);
    });
    // dark with what has rotted in it under the turf, paler and stonier below; where it has dried it is dusty
    const humus = smoothstep(0.62, 0.12, deep.add(broad.g.sub(0.5).mul(0.5))).mul(oneMinus(top)).mul(oneMinus(clod)).toVar();
    col.mulAssign(mix(vec3(1), vec3(0.50, 0.44, 0.40), humus));
    col.mulAssign(mix(float(1), broad.r.mul(0.7).add(fine.b.mul(0.5)).add(0.42), oneMinus(top)));
    col.assign(mix(col, col.mul(vec3(1.5, 1.45, 1.36)), smoothstep(0.55, 0.72, fine.g.mul(0.5).add(broad.b.mul(0.5))).mul(oneMinus(humus)).mul(oneMinus(top)).mul(0.6)));
    // a net of roots in the torn edge
    const net = (k: number, lean_: number) => oneMinus(smoothstep(0, 0.045, abs(texture(noiseTexture(), vec2(what.y.mul(k).add(p.y.mul(lean_)), p.y.mul(k * 0.3))).r.sub(0.5))));
    col.assign(mix(col, vec3(0.17, 0.125, 0.085), net(1.1, 0.4).max(net(2.3, -0.8)).mul(smoothstep(0.42, 0.10, deep)).mul(oneMinus(flat)).mul(oneMinus(clod)).mul(0.55)));
    // a stone keeps to its own colour, with the earth it lay in on it: greys, a few browns, one in ten white
    const stone = step(1.5, deep).mul(clod).toVar(), which = fract(what.y.mul(17.3)).toVar(), dirt = smoothstep(0.35, 0.62, broad.r.mul(0.4).add(fine.g.mul(0.6)));
    const bare = mix(mix(vec3(0.17, 0.167, 0.155), vec3(0.34, 0.32, 0.285), fract(what.y.mul(5.7))), vec3(0.24, 0.175, 0.13), step(0.75, which)).toVar();
    col.assign(mix(col, mix(mix(bare, vec3(0.5, 0.48, 0.44), step(0.92, which)).mul(fine.r.mul(0.5).add(0.75)), col, dirt.mul(0.7)), stone));
    lean.mulAssign(oneMinus(stone.mul(0.85)));
    // roots are brown, dead wood grey
    col.assign(mix(col, mix(vec3(0.085, 0.06, 0.042), vec3(0.23, 0.205, 0.18), smoothstep(0.35, 0.8, what.y)).mul(fine.b.mul(0.5).add(0.75)), wood));
    // grass as green or as withered as what grows behind it
    const alive = smoothstep(0.98, 1.2, seen.g.div(max(seen.r, 0.004))).toVar(), dead = step(alive.mul(0.8), fract(what.y.mul(7.3))), light = fract(what.y.mul(23.1)).mul(0.5).add(0.7);
    col.assign(mix(col, mix(vec3(0.075, 0.115, 0.03), vec3(0.36, 0.28, 0.155), dead).mul(light).mul(what.z.mul(0.5).add(0.5)), blade));
    const v = normalize(n.add(lean)).toVar();
    nor.assign(select(n.dot(cameraPosition.sub(p)).lessThan(0).and(wood.greaterThan(0.5)), v.negate(), v));
    rough.assign(r);
    matt.assign(float(0.3));
    return vec4(col, 1);
  })();
  m.normalNode = transformNormalToView(nor);
  m.roughnessNode = rough;
  m.metalnessNode = float(0);
  m.aoNode = clamp(what.w, 0.12, 1);
  m.setupLightingModel = () => new GroundLight(matt) as never;
  return m;
}
export class Scars {
  readonly group = new THREE.Group();
  private readonly pieces: { line: Line; a: number; b: number; x: number; y: number; z: number; far: THREE.Mesh; near: THREE.Mesh | null; trim: THREE.Mesh | null }[] = [];
  private skin: THREE.Material | null = null;

  static load(lines: number[][] | null | undefined, terrain: Terrain, ground: PlantGround, lying: Floor | null): Scars {
    const S = new Scars();
    if (!lines?.length) return S;
    const H = (x: number, z: number) => terrain.height(x, z);
    S.skin = skin(ground, lying);
    lines.forEach((q, id) => {
      const L = new Line(q, H, id + 1), n = Math.max(1, Math.round(L.long / PIECE));
      for (let i = 0; i < n; i++) {
        const a = (L.long * i) / n, b = (L.long * (i + 1)) / n, m = L.at((a + b) / 2);
        S.pieces.push({ line: L, a, b, x: m.x, y: H(m.x, m.z), z: m.z, far: S.mesh(stretch(L, a, b, false)), near: null, trim: null });
      }
    });
    return S;
  }

  private mesh(o: Built): THREE.Mesh {
    const m = new THREE.Mesh(geometry(o), this.skin!);
    m.castShadow = m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    this.group.add(m);
    return m;
  }

  /** The fine ones where the eye is near, one more a frame, or `all` of them at once. */
  update(e: THREE.Vector3, all = false): void {
    let built = 0;
    for (const p of this.pieces) {
      const d = Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z), on = d < NEAR, whole = d < CLOSE;
      if (on && !p.near && (all || !built)) { p.near = this.mesh(stretch(p.line, p.a, p.b, true)); built++; }
      if (whole && !p.trim && (all || !built)) { p.trim = this.mesh(trimmed(p.line, p.a, p.b)); built++; }
      if (p.near) p.near.visible = on;
      if (p.trim) p.trim.visible = whole;
      p.far.visible = !(on && p.near);
    }
  }

  /** Whether an edge here has its own turf already (plant-brink.ts asks). */
  holds(x: number, z: number): boolean { return this.pieces.some((p) => Math.hypot(p.x - x, p.z - z) < PIECE && p.line.near(x, z, p.a, p.b)); }
}
