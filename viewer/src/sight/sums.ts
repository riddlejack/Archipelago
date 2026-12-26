// The sums of the search for a photo's very camera (finder.ts): photos of the same sight whose own cameras are known lend it points whose place in the world is known,
// and those leave only one spot, direction and lens from which they are seen where this photo has them.
import { same, type Points } from '../street/sums.ts';

/** A photo of a sight: its points, and of each where in the world it is (metres east, north, up of the sight's middle). */
export interface Told extends Points { world: Float64Array }
/** `turn` is right, down, ahead in the world, row by row; `focal` by a long side of 640. */
export interface Camera { turn: Float64Array; at: Float64Array; focal: number }
export interface Shared { /** x, y in turn, from the photo's middle */ xy: Float64Array; world: Float64Array; /** the photo's point of each */ of: Int32Array; n: number }
export interface Found extends Camera { /** points it explains */ points: number; /** the same before it was known where to look */ first: number; /** how much of that another camera explains too, 0 to 1: what is built looks alike from two sides */ rival: number; /** metres it could be off by chance */ loose: number; /** how much of the photo's width and height they span */ span: number }

const NEAR = 5;
export const middleOf = (v: number[]): number => v.sort((a, b) => a - b)[v.length >> 1];

export function shared(mine: Points, w: number, h: number, theirs: Told[], looks: number): Shared {
  const xy: number[] = [], world: number[] = [], of: number[] = [];
  for (const b of theirs) {
    const p = same(mine, b, looks);
    for (let i = 0; i < p.length; i += 2) { const u = p[i], v = p[i + 1]; of.push(u); xy.push(mine.xy[2 * u] - w / 2, mine.xy[2 * u + 1] - h / 2); world.push(b.world[3 * v], b.world[3 * v + 1], b.world[3 * v + 2]); }
  }
  return { xy: Float64Array.from(xy), world: Float64Array.from(world), of: Int32Array.from(of), n: of.length };
}

/** The real roots of a quartic, by the four-at-once way of Durand and Kerner. */
export function quartic(c: number[]): number[] {
  const [a, ...r] = c;
  if (Math.abs(a) < 1e-14) return [];
  const b = r.map((v) => v / a), re = [1, 0.4, -0.65, -0.72], im = [0, 0.9, 0.72, -0.65], size = 1 + Math.max(...b.map(Math.abs));
  for (let i = 0; i < 4; i++) { re[i] *= Math.min(size, 3); im[i] *= Math.min(size, 3); }
  for (let k = 0; k < 60; k++) {
    let most = 0;
    for (let i = 0; i < 4; i++) {
      let x = 1, y = 0;
      for (const v of b) { const t = x * re[i] - y * im[i] + v; y = x * im[i] + y * re[i]; x = t; }
      let p = 1, q = 0;
      for (let j = 0; j < 4; j++) if (j !== i) { const dx = re[i] - re[j], dy = im[i] - im[j], t = p * dx - q * dy; q = p * dy + q * dx; p = t; }
      const d = p * p + q * q || 1e-30, sx = (x * p + y * q) / d, sy = (y * p - x * q) / d;
      re[i] -= sx; im[i] -= sy; most = Math.max(most, Math.abs(sx) + Math.abs(sy));
    }
    if (most < 1e-11) break;
  }
  return re.filter((v, i) => Math.abs(im[i]) < 1e-5 * (1 + Math.abs(v)));
}

/** The cameras that see three points of the world along three rays (Grunert, 1841): at most four. */
export function three(rays: Float64Array, w: Float64Array): Camera[] {
  const dot = (a: Float64Array, i: number, j: number): number => a[i] * a[j] + a[i + 1] * a[j + 1] + a[i + 2] * a[j + 2], far = (i: number, j: number): number => (w[i] - w[j]) ** 2 + (w[i + 1] - w[j + 1]) ** 2 + (w[i + 2] - w[j + 2]) ** 2;
  const a = far(3, 6), b = far(0, 6), c = far(0, 3), A = dot(rays, 3, 6), B = dot(rays, 0, 6), C = dot(rays, 0, 3);
  if (a < 1e-6 || b < 1e-6 || c < 1e-6) return [];
  const k = (a - c) / b, l = (a + c) / b, m = c / b, n = a / b;
  const v4 = (k - 1) ** 2 - 4 * m * A * A, v3 = 4 * (k * (1 - k) * B - (1 - l) * A * C + 2 * m * A * A * B), v2 = 2 * (k * k - 1 + 2 * k * k * B * B + 2 * (1 - m) * A * A - 4 * l * A * B * C + 2 * (1 - n) * C * C), v1 = 4 * (-k * (1 + k) * B + 2 * n * C * C * B - (1 - l) * A * C), v0 = (1 + k) ** 2 - 4 * n * C * C;
  const frame = (p: Float64Array): Float64Array | null => { // three directions square to each other, from three points
    const x = [p[3] - p[0], p[4] - p[1], p[5] - p[2]], y = [p[6] - p[0], p[7] - p[1], p[8] - p[2]], z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], lx = Math.hypot(...x), lz = Math.hypot(...z);
    if (lx < 1e-9 || lz < 1e-9 * lx) return null;
    for (let i = 0; i < 3; i++) { x[i] /= lx; z[i] /= lz; }
    return Float64Array.of(...x, z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0], ...z);
  };
  const world = frame(w), out: Camera[] = [];
  if (!world) return out;
  for (const v of quartic([v4, v3, v2, v1, v0])) {
    const under = 2 * (C - v * A), u = ((k - 1) * v * v - 2 * k * B * v + 1 + k) / under, s = b / (1 + v * v - 2 * v * B);
    if (!(v > 0) || !(u > 0) || !(s > 0) || !Number.isFinite(u)) continue;
    const s1 = Math.sqrt(s), q = Float64Array.from(rays, (r, i) => r * s1 * [1, u, v][Math.floor(i / 3)]), seen = frame(q);
    if (!seen) continue;
    const turn = new Float64Array(9), at = new Float64Array(3);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) turn[3 * i + j] = seen[i] * world[j] + seen[3 + i] * world[3 + j] + seen[6 + i] * world[6 + j];
    for (let j = 0; j < 3; j++) at[j] = w[j] - (turn[j] * q[0] + turn[3 + j] * q[1] + turn[6 + j] * q[2]);
    out.push({ turn, at, focal: 1 });
  }
  return out;
}

/** How far, in pixels squared, a point is seen from where the photo has it. */
function off(c: Camera, s: Shared, i: number): number {
  const { turn: t, at } = c, x = s.world[3 * i] - at[0], y = s.world[3 * i + 1] - at[1], z = s.world[3 * i + 2] - at[2], d = t[6] * x + t[7] * y + t[8] * z;
  if (d < 0.1) return Infinity;
  return ((t[0] * x + t[1] * y + t[2] * z) * c.focal / d - s.xy[2 * i]) ** 2 + ((t[3] * x + t[4] * y + t[5] * z) * c.focal / d - s.xy[2 * i + 1]) ** 2;
}
const count = (s: Shared, c: Camera, near: number, seen: Int32Array, mark: number): number => { let n = 0; for (let i = 0; i < s.n; i++) if (seen[s.of[i]] !== mark && off(c, s, i) < near * near) { seen[s.of[i]] = mark; n++; } return n; };

/** The camera most points agree with, whatever the lens: three of them at a time are asked. */
export function guess(s: Shared, turns = 260): { camera: Camera; points: number } | null {
  if (s.n < 10) return null;
  let seed = 11, best: Camera | null = null, most = 0, mark = 0;
  const some = (): number => Math.floor(((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * s.n), seen = new Int32Array(4096), rays = new Float64Array(9), w = new Float64Array(9);
  const ask = (focal: number, k: number): void => {
    for (let turn = 0; turn < k; turn++) {
      const pick = [some(), some(), some()];
      if (s.of[pick[0]] === s.of[pick[1]] || s.of[pick[0]] === s.of[pick[2]] || s.of[pick[1]] === s.of[pick[2]]) continue;
      pick.forEach((p, i) => { const x = s.xy[2 * p], y = s.xy[2 * p + 1], l = Math.hypot(x, y, focal); rays.set([x / l, y / l, focal / l], 3 * i); w.set(s.world.subarray(3 * p, 3 * p + 3), 3 * i); });
      for (const c of three(rays, w)) { c.focal = focal; const n = count(s, c, NEAR, seen, ++mark); if (n > most) { most = n; best = c; } }
    }
  };
  for (let f = 0.55; f < 5; f *= 1.27) ask(f * 640, turns);
  if (best) { const f = (best as Camera).focal; for (const k of [0.92, 1, 1.08]) ask(f * k, turns); }
  return best && most >= 7 ? { camera: best, points: most } : null;
}

/** Solves A x = b for a few unknowns, A being symmetric; also gives the diagonal of its inverse. */
function solve(A: Float64Array, b: Float64Array, n: number): { x: Float64Array; inverse: Float64Array } | null {
  const w = 2 * n + 1, M = new Float64Array(n * w);
  for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) M[i * w + j] = A[i * n + j]; M[i * w + n + i] = 1; M[i * w + 2 * n] = b[i]; }
  for (let i = 0; i < n; i++) {
    let r = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(M[k * w + i]) > Math.abs(M[r * w + i])) r = k;
    if (Math.abs(M[r * w + i]) < 1e-14) return null;
    if (r !== i) for (let k = 0; k < w; k++) { const v = M[r * w + k]; M[r * w + k] = M[i * w + k]; M[i * w + k] = v; }
    const d = M[i * w + i];
    for (let k = 0; k < w; k++) M[i * w + k] /= d;
    for (let j = 0; j < n; j++) if (j !== i) { const v = M[j * w + i]; if (v) for (let k = 0; k < w; k++) M[j * w + k] -= v * M[i * w + k]; }
  }
  const inverse = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) inverse[i * n + j] = M[i * w + n + j];
  return { x: Float64Array.from({ length: n }, (_, i) => M[i * w + 2 * n]), inverse };
}

/** The camera moved, turned and its lens changed until the points lie as well as they can; those far off count for little. Says how many metres it could be off. */
export function settle(from: Camera, s: Shared, use: number[]): Camera & { loose: number } {
  // about the middle of what is seen, where turning and moving are less tangled
  const mid = [0, 1, 2].map((k) => middleOf(use.map((i) => s.world[3 * i + k])));
  let c: Camera = { turn: Float64Array.from(from.turn), at: Float64Array.from(from.at), focal: from.focal }, damp = 1e-3, loose = Infinity;
  const cost = (q: Camera): number => { let e = 0; for (const i of use) { const d = off(q, s, i); e += Number.isFinite(d) ? 2 * (Math.sqrt(1 + d) - 1) : 1e4; } return e; };
  let now = cost(c);
  for (let round = 0; round < 40; round++) {
    const A = new Float64Array(49), b = new Float64Array(7), { turn: t, at, focal: f } = c, m = [0, 1, 2].map((r) => t[3 * r] * (mid[0] - at[0]) + t[3 * r + 1] * (mid[1] - at[1]) + t[3 * r + 2] * (mid[2] - at[2])), errors: number[] = [];
    for (const i of use) {
      const p = [0, 1, 2].map((r) => t[3 * r] * (s.world[3 * i] - mid[0]) + t[3 * r + 1] * (s.world[3 * i + 1] - mid[1]) + t[3 * r + 2] * (s.world[3 * i + 2] - mid[2])), x = p[0] + m[0], y = p[1] + m[1], z = Math.max(p[2] + m[2], 0.1), ex = (x / z) * f - s.xy[2 * i], ey = (y / z) * f - s.xy[2 * i + 1], g = 1 / Math.sqrt(1 + ex * ex + ey * ey);
      errors.push(Math.hypot(ex, ey));
      // three small turns of the scene about its middle, three moves, the lens
      const jx = [(-f * x * p[1]) / (z * z), (f * (z * p[2] + x * p[0])) / (z * z), (-f * p[1]) / z, f / z, 0, (-f * x) / (z * z), (x / z) * f], jy = [(-f * (z * p[2] + y * p[1])) / (z * z), (f * y * p[0]) / (z * z), (f * p[0]) / z, 0, f / z, (-f * y) / (z * z), (y / z) * f];
      for (let r = 0; r < 7; r++) { b[r] -= g * (jx[r] * ex + jy[r] * ey); for (let k = 0; k < 7; k++) A[7 * r + k] += g * (jx[r] * jx[k] + jy[r] * jy[k]); }
    }
    const firm = solve(A, b, 7);
    if (firm) { // how loose the spot is: moves and turns together
      const noise = Math.max(middleOf(errors) ** 2, 0.25), J = [0, 1, 2].map((k) => { const row = new Float64Array(7); const v = (r: number): number => t[3 * r + k]; row[0] = v(1) * m[2] - v(2) * m[1]; row[1] = v(2) * m[0] - v(0) * m[2]; row[2] = v(0) * m[1] - v(1) * m[0]; for (let r = 0; r < 3; r++) row[3 + r] = -v(r); return row; });
      loose = Math.sqrt(noise * J.reduce((q, row) => { let e = 0; for (let r = 0; r < 7; r++) for (let k = 0; k < 7; k++) e += row[r] * firm.inverse[7 * r + k] * row[k]; return q + Math.max(e, 0); }, 0));
    }
    let better = false;
    for (let k = 0; k < 6 && !better; k++) {
      const D = Float64Array.from(A);
      for (let r = 0; r < 7; r++) D[8 * r] *= 1 + damp;
      const x = solve(D, b, 7)?.x;
      if (!x) { damp *= 10; continue; }
      const a = Math.hypot(x[0], x[1], x[2]), [i, j, l] = a > 1e-12 ? [x[0] / a, x[1] / a, x[2] / a] : [1, 0, 0], co = Math.cos(a), si = Math.sin(a), v = 1 - co;
      const R = [co + i * i * v, i * j * v - l * si, i * l * v + j * si, i * j * v + l * si, co + j * j * v, j * l * v - i * si, i * l * v - j * si, j * l * v + i * si, co + l * l * v], turn = new Float64Array(9), M = [m[0] + x[3], m[1] + x[4], m[2] + x[5]], next = new Float64Array(3);
      for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) turn[3 * r + q] = R[3 * r] * t[q] + R[3 * r + 1] * t[3 + q] + R[3 * r + 2] * t[6 + q];
      for (let q = 0; q < 3; q++) next[q] = mid[q] - (turn[q] * M[0] + turn[3 + q] * M[1] + turn[6 + q] * M[2]);
      const tried: Camera = { turn, at: next, focal: f * Math.exp(Math.max(-0.5, Math.min(0.5, x[6]))) }, then = cost(tried);
      if (then < now) { better = now - then > 1e-6 * now; c = tried; now = then; damp = Math.max(damp / 5, 1e-9); break; }
      damp *= 6;
    }
    if (!better) break;
  }
  return { ...c, loose };
}

/** Now that it is roughly known where everything should be, more points are found by looking there. */
function look(c: Camera, mine: Points, w: number, h: number, theirs: Told[], m: number, near: number, least: number): Shared {
  const by = new Map<number, number[][]>(), { turn: t, at } = c;
  for (const b of theirs) {
    const to = new Int32Array(b.n).fill(-1), how = new Float32Array(b.n).fill(least), back = new Int32Array(mine.n).fill(-1), high = new Float32Array(mine.n).fill(least);
    for (let j = 0; j < b.n; j++) {
      const x = b.world[3 * j] - at[0], y = b.world[3 * j + 1] - at[1], z = b.world[3 * j + 2] - at[2], d = t[6] * x + t[7] * y + t[8] * z;
      if (d < 0.1) continue;
      const u = ((t[0] * x + t[1] * y + t[2] * z) * c.focal) / d + w / 2, v = ((t[3] * x + t[4] * y + t[5] * z) * c.focal) / d + h / 2;
      if (u < -20 || v < -20 || u > w + 20 || v > h + 20) continue;
      for (let i = 0; i < mine.n; i++) {
        if ((mine.xy[2 * i] - u) ** 2 + (mine.xy[2 * i + 1] - v) ** 2 > near * near) continue;
        let s = 0;
        for (let k = 0, p = i * m, q = j * m; k < m; k++) s += mine.looks[p + k] * b.looks[q + k];
        if (s > how[j]) { how[j] = s; to[j] = i; }
        if (s > high[i]) { high[i] = s; back[i] = j; }
      }
    }
    for (let j = 0; j < b.n; j++) if (to[j] >= 0 && back[to[j]] === j) { const l = by.get(to[j]) ?? []; l.push([b.world[3 * j], b.world[3 * j + 1], b.world[3 * j + 2]]); by.set(to[j], l); }
  }
  const of = [...by.keys()], world = of.flatMap((i) => [0, 1, 2].map((k) => middleOf(by.get(i)!.map((p) => p[k]))));
  return { of: Int32Array.from(of), world: Float64Array.from(world), xy: Float64Array.from(of.flatMap((i) => [mine.xy[2 * i] - w / 2, mine.xy[2 * i + 1] - h / 2])), n: of.length };
}

/** From a first guess to the camera: settled, then more points looked up where they should be, and those again. */
function cameraFrom(from: Camera, all: Shared, mine: Points, w: number, h: number, theirs: Told[], looks: number): Found & { use: number[]; worth: number } | null {
  let s = all;
  const within = (c: Camera, near: number): number[] => Array.from({ length: s.n }, (_, i) => i).filter((i) => off(c, s, i) < near * near);
  let c: Camera & { loose: number } = { ...from, loose: Infinity }, use = within(c, NEAR);
  for (let k = 0; k < 3; k++) { c = settle(c, s, use); const n = within(c, 3); if (n.length < 8) return null; use = n; }
  const agreed = use, first = new Set(use.map((i) => s.of[i])).size, start = c, deep = middleOf(use.map((i) => [0, 1, 2].reduce((v, k) => v + c.turn[6 + k] * (s.world[3 * i + k] - c.at[k]), 0)));
  // A long lens from afar and a short one from near show a flat front almost alike, and the points found so far were picked by the lens first guessed. So other lenses get their
  // turn, each from as far off as keeps the size of things, and the one that explains most wins.
  let best: { c: Camera & { loose: number }; s: Shared; use: number[]; worth: number } | null = null;
  for (const k of [1, 0.8, 1.25, 0.64, 1.56]) {
    c = { ...start, at: start.at.map((v, i) => v + start.turn[6 + i] * deep * (1 - k)), focal: start.focal * k };
    for (const [near, least] of [[14, 0.5], [7, 0.45], [4, 0.4]]) {
      s = look(c, mine, w, h, theirs, looks, near, least);
      use = within(c, near + 4);
      for (const tight of [near, 3, 3]) { if (use.length < 8) break; c = settle(c, s, use); use = within(c, tight); }
      if (use.length < 8) break;
    }
    if (use.length < 8) continue;
    const worth = use.reduce((v, i) => v + 1 - off(c, s, i) / 9, 0);
    if (!best || worth > best.worth) best = { c, s, use, worth };
  }
  if (!best) return null;
  ({ c, s, use } = best);
  const span = (k: number, all: number): number => { const v = use.map((i) => s.xy[2 * i + k]).sort((a, b) => a - b); return (v[Math.floor(v.length * 0.95)] - v[Math.floor(v.length * 0.05)]) / all; };
  return { ...c, points: use.length, first, rival: 0, span: Math.min(span(0, w), span(1, h)), use: agreed, worth: best.worth };
}

export function cameraOf(mine: Points, w: number, h: number, theirs: Told[], looks: number): Found | null {
  const s = shared(mine, w, h, theirs, looks), g = guess(s), a = g && cameraFrom(g.camera, s, mine, w, h, theirs, looks);
  if (!a) return null;
  // Much that is built looks the same from two sides. So what the camera leaves unexplained is asked for another one, and if that comes near it, both are worked out.
  const taken = new Set(a.use), left = Array.from({ length: s.n }, (_, i) => i).filter((i) => !taken.has(i) && off(a, s, i) > 400);
  const other = left.length < 12 ? null : guess({ n: left.length, of: Int32Array.from(left.map((i) => s.of[i])), xy: Float64Array.from(left.flatMap((i) => [s.xy[2 * i], s.xy[2 * i + 1]])), world: Float64Array.from(left.flatMap((i) => [0, 1, 2].map((k) => s.world[3 * i + k]))) });
  if (!other || other.points < a.first / 3) return a;
  const b = cameraFrom(other.camera, s, mine, w, h, theirs, looks);
  if (!b || Math.hypot(...[0, 1, 2].map((k) => a.at[k] - b.at[k])) < 3 * Math.max(2, Math.min(a.loose, 10))) return a;
  const [best, less] = b.worth > a.worth ? [b, a] : [a, b];
  return { ...best, rival: less.worth / best.worth };
}
