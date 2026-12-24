// The figure under the clothes: how far a body's skin is from the middle of its trunk, of a leg and of an arm, by angle and
// height. viewer/tools/bodies.py measured it on MakeHuman's base mesh and put it into bodies.bin, fetched once with the heads.
import * as THREE from 'three/webgpu';
import { packed } from './load';
import { ARM_OUT, HIP_X, clamp, lerp, shoulder, smooth } from './person-rig';

export type Frame = 'm' | 'f' | 'c';
const { PI, sin, cos, floor, hypot, atan2 } = Math;
export const AROUND = 24; // steps from the middle of the front to the middle of the back
const LEG_N = 28, ARM_N = 20, FINE = 0.005;
const at = (f: Frame, heavy: number): number => (f === 'm' ? 0 : f === 'f' ? 2 : 4) + (heavy > 0.5 ? 1 : 0);

interface Table { t: Float32Array; rows: number[]; n: number; where: Float32Array; from: number; way: number }
let trunkT: Table, legT: Table, armT: Table, coming: Promise<void> | null = null;
/** The heights the trunk is kept at, falling. */
export let ROWS: number[] = [];

/** A row and a share of the next for any height, found without looking. */
const table = (t: Float32Array, rows: number[], n: number): Table => {
  const way = rows[1] > rows[0] ? 1 : -1, from = rows[0], N = Math.round(Math.abs(rows[rows.length - 1] - from) / FINE) + 1, where = new Float32Array(N);
  for (let i = 0, k = 0; i < N; i++) { const y = from + way * i * FINE; while (k < rows.length - 2 && (y - rows[k + 1]) * way > 0) k++; where[i] = clamp(k + (y - rows[k]) / (rows[k + 1] - rows[k]), 0, rows.length - 1.0001); }
  return { t, rows, n, where, from, way };
};
export function rowAt(T: Table, y: number): number {
  const q = clamp((y - T.from) * T.way / FINE, 0, T.where.length - 1.001), i = floor(q);
  return lerp(T.where[i], T.where[i + 1], q - i);
}
const ring = (T: Table, body: number, y: number, c: number, wrap: boolean): number => {
  const r = rowAt(T, y), i = floor(r), v = r - i, j = floor(c), u = c - j, b = (body * T.rows.length + i) * T.n, j1 = wrap ? (j + 1) % T.n : Math.min(j + 1, T.n - 1);
  return (T.t[b + j] * (1 - u) + T.t[b + j1] * u) * (1 - v) + (T.t[b + T.n + j] * (1 - u) + T.t[b + T.n + j1] * u) * v;
};
const turn = (a: number, n: number): number => { const q = a / (2 * PI); return Math.min((q - floor(q)) * n, n - 1e-6); };

/** The trunk's skin at angle a (0 ahead, either side alike) and height y; below the crotch what cloth round both legs would touch. */
export const trunk = (f: Frame, heavy: number, a: number, y: number): number => { let q = Math.abs(a) % (2 * PI); if (q > PI) q = 2 * PI - q; return ring(trunkT, at(f, heavy), y, (q / PI) * AROUND, false); };
/** One row of it. */
export const trunkRow = (f: Frame, heavy: number, i: number): Float32Array => { const b = (at(f, heavy) * trunkT.rows.length + i) * trunkT.n; return trunkT.t.subarray(b, b + trunkT.n); };
export const trunkAt = (y: number): number => rowAt(trunkT, y);
/** Where the middle of a leg is: both begin at the crotch as one. */
export const legX = (y: number): number => HIP_X * smooth(0.832, 0.70, y);
/** A leg's skin about that middle, + outward. */
export const leg = (f: Frame, heavy: number, a: number, y: number): number => ring(legT, at(f, heavy), y, turn(a, LEG_N), true);
/** An arm's, d down it from the shoulder. */
export const arm = (f: Frame, heavy: number, d: number, a: number): number => ring(armT, at(f, heavy), d, turn(a, ARM_N), true);

export const ARM_SPREAD = 0.026; // how far a heavy body holds its arms out
/** A ring round the arm, d down it from the shoulder; the angle is 0 ahead and a quarter outward. */
export function armRing(f: Frame, heavy: number, d: number, a: number, more: number, o: THREE.Vector3): void {
  const [sx, sy, sz] = shoulder(f !== 'm'), r = arm(f, heavy, d, a) + more, u = sin(a) * r, n = cos(ARM_OUT), t = sin(ARM_OUT);
  o.set(sx + t * d + n * u + heavy * ARM_SPREAD * smooth(-0.02, 0.2, d), sy - n * d + t * u, sz + cos(a) * r);
}
/** How far down the arm a point is. */
export const shoulderDown = (f: Frame, p: THREE.Vector3): number => { const [sx, sy] = shoulder(f !== 'm'); return sin(ARM_OUT) * (p.x - sx) - cos(ARM_OUT) * (p.y - sy); };
/** Out to the arm's own roundness, for what lies between it and the chest. */
export function overShoulder(f: Frame, heavy: number, more: number, p: THREE.Vector3): void {
  const [sx, sy, sz] = shoulder(f !== 'm'), n = cos(ARM_OUT), t = sin(ARM_OUT), x = p.x - sx, y = p.y - sy, d = t * x - n * y, u = n * x + t * y, w = p.z - sz, r = hypot(u, w);
  if (u < -0.5 * r || r < 0.01) return;
  const k = arm(f, heavy, d, atan2(u, w)) + more;
  if (k > r) { const q = lerp(1, k / r, smooth(-0.5, 0.1, u / r)); p.x += n * u * (q - 1); p.y += t * u * (q - 1); p.z += w * (q - 1); }
}

/** Pictures of how cloth of a kind lies, one layer each: 0 is left for creases that repeat. */
export const enum Fold { NONE, JEANS, KNEE, SLEEVE, ELBOW, TEE, SHIRT, ROBE, COAT, SKIRT, KNIT, VEIL, JACKET, /** not a picture: a skirt's, twice round */ WIDE = 15 }
export const FOLD_W = 256, FOLD_H = 512;
/** Each after the other, four bytes a point, without the first layer. */
export let folds: Uint8Array | null = null;
/** Robes as they fell on somebody who sits, by which and how they sit (viewer/tools/robes.py): of each point where it is on the figure that stands, which way it
 *  faces, how much of it goes with the chest, and how much sky it sees. Columns begin at the seam behind, rows at the neck or the waist. */
type Robe = { rows: number; cols: number; t: Float32Array; out: Float32Array };
const robes = new Map<string, Robe | (() => Robe)>();
/** Each is worked out when somebody first wears it. */
export function robe(name: string): Robe | undefined { let R = robes.get(name); if (typeof R === 'function') robes.set(name, (R = R())); return R; }
let swells: Int8Array | null = null;
const SR = 24, SC = 48;
/** How far the large folds of hanging cloth stand out, metres: at angle a, v from its top (0) to its hem. */
export function swell(kind: Fold, a: number, v: number): number {
  const k = kind === Fold.ROBE ? 0 : kind === Fold.COAT ? 1 : kind === Fold.SKIRT ? 2 : kind === Fold.VEIL ? 3 : -1;
  if (k < 0 || !swells) return 0;
  const q = a / (2 * PI) + 0.5, c = (q - floor(q)) * SC, r = clamp(v) * (SR - 1.001), i = floor(r), j = floor(c) % SC, w = r - i, u = c - floor(c), b = k * SR * SC, at_ = (y: number, x: number) => swells![b + y * SC + (x % SC)];
  return ((at_(i, j) * (1 - u) + at_(i, j + 1) * u) * (1 - w) + (at_(i + 1, j) * (1 - u) + at_(i + 1, j + 1) * u) * w) / 5000;
}

/** A robe as robes.py wrote it: x, y and z of whoever sits, how much of it goes with the chest, and how much sky it sees, each as what it differs from its neighbour
 *  before and above. `pose` is how hips and chest were turned (nine numbers) and moved (three), which is taken back here. */
/** How much further than they are the folds of a laid robe are turned. */
const FOLDED = 1.7;
/** What somebody who sits is made of, as lines from joint to joint: the trunk, and thighs and shins on both sides. */
const SEATED = [[0, 0.56, 0, 0, 1.30, -0.03], ...[-1, 1].flatMap((s) => [[0.09 * s, 0.55, 0.04, 0.12 * s, 0.51, 0.45], [0.12 * s, 0.51, 0.45, 0.12 * s, 0.05, 0.47]])];
/** Which way is off the body from a point near it: from all its lines, the near ones most, so that it changes gently from place to place. */
function off(p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  out.set(0, 0, 0);
  for (const [ax, ay, az, bx, by, bz] of SEATED) {
    const u = bx - ax, v = by - ay, w = bz - az, t = clamp(((p.x - ax) * u + (p.y - ay) * v + (p.z - az) * w) / (u * u + v * v + w * w)), x = p.x - ax - u * t, y = p.y - ay - v * t, z = p.z - az - w * t, k = 1 / (x * x + y * y + z * z + 1e-5) ** 2.5;
    out.x += x * k; out.y += y * k; out.z += z * k;
  }
  return out.normalize();
}
function unfold(raw: ArrayBuffer, start: number, [, rows, cols]: number[], pose: number[][]): { rows: number; cols: number; t: Float32Array; out: Float32Array } {
  const n = rows * cols, d = new Int16Array(raw, start, n * 5), q = new Float32Array(n * 5), t = new Float32Array(n * 8), out = new Float32Array(n * 3), M = new THREE.Matrix3(), I = new THREE.Matrix3(), at = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let k = 0; k < 5; k++) for (let r = 0, o = k * n; r < rows; r++) for (let c = 0; c < cols; c++, o++) q[o] = d[o] + (c ? q[o - 1] : 0) + (r ? q[o - cols] : 0) - (c && r ? q[o - cols - 1] : 0);
  const pt = (r: number, c: number, out: THREE.Vector3): THREE.Vector3 => { const i = r * cols + c; return out.set(q[i], q[n + i], q[2 * n + i]); };
  // where the cloth looks, and how much sky is there, evened out between neighbours: a fold that runs aslant over the grid would go down in steps
  let look = new Float32Array(n * 4);
  for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
    // the first and the last column are one
    pt(r, c < cols - 1 ? c + 1 : 1, a).sub(pt(r, c ? c - 1 : cols - 2, at));
    pt(Math.min(r + 1, rows - 1), c, b).sub(pt(Math.max(r - 1, 0), c, at));
    b.cross(a).normalize().toArray(look, i * 4); look[i * 4 + 3] = q[4 * n + i] / 250;
  }
  const even = (was: Float32Array<ArrayBuffer>, k0: number, times: number): Float32Array<ArrayBuffer> => {
    for (let pass = 0; pass < times; pass++) {
      const now = new Float32Array(n * k0);
      for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) {
        const j = Math.min(Math.max(r + y, 0), rows - 1) * cols + (c + x < 0 ? cols - 2 : c + x > cols - 1 ? 1 : c + x), w = (2 - Math.abs(x)) * (2 - Math.abs(y)) / 16;
        for (let k = 0; k < k0; k++) now[i * k0 + k] += was[j * k0 + k] * w;
      }
      was = now;
    }
    return was;
  };
  look = even(look, 4, 2);
  // Its folds are finer than sun and sky show on so few points: each is turned a little further from what lies round it, and what lies deeper than that is darker.
  const broad = even(look, 4, 5), mid = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) mid[i * 3 + k] = q[k * n + i];
  const round = even(mid, 3, 5);
  for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
    const o = i * 4, inner = r > 1 && r < rows - 3 ? 1 : 0;
    pt(r, c, at); a.fromArray(round, i * 3).sub(at); b.fromArray(broad, o);
    const deep = inner * a.dot(b) / 5000;
    for (let k = 0; k < 3; k++) look[o + k] += FOLDED * inner * (look[o + k] - broad[o + k]);
    look[o + 3] *= 1 - clamp(deep * 75, -0.10, 0.50);
  }
  for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
    b.fromArray(look, i * 4);
    const w = q[3 * n + i] / 250, m = pose[0].map((v, j) => v * (1 - w) + pose[1][j] * w);
    I.copy(M.set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8])).invert();
    pt(r, c, at).divideScalar(5000);
    // Let out for somebody stout it goes away from the body and not the way its own face looks: whatever lies in folds, or is folded over, goes along as it is,
    // and no layer comes out through another.
    off(at, a).applyMatrix3(I).normalize().toArray(out, i * 3);
    at.x -= m[9]; at.y -= m[10]; at.z -= m[11];
    at.applyMatrix3(I).toArray(t, i * 8);
    b.applyMatrix3(I).normalize().toArray(t, i * 8 + 3);
    t[i * 8 + 6] = w; t[i * 8 + 7] = look[i * 4 + 3];
  }
  return { rows, cols, t, out };
}

/** Fetches it. `neck` is how thick the modelled heads' necks are where they end, which the trunk grows into. */
export const loadFigure = (neck: (f: Frame, heavy: number, a: number, y: number) => number): Promise<void> => (coming ??= (async () => {
  const r = await fetch(packed['people/bodies.bin'] ?? 'people/bodies.bin');
  if (!r.ok) throw new Error(`bodies.bin: ${r.status}`);
  const raw = await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), from = 4 + new DataView(raw).getUint32(0, true);
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, from - 4))) as { parts: Record<string, [number, string, number[]]>; metre: number; rows: number[]; legRows: number[]; armRows: number[]; folds?: string[] };
  const pictures = (doc.folds ?? []).map(async (n) => {
    const [start, , [size]] = doc.parts[`fold-${n}`], b = await createImageBitmap(new Blob([new Uint8Array(raw, from + start, size)], { type: 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const c = document.createElement('canvas'); c.width = FOLD_W; c.height = FOLD_H;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(b, 0, 0);
    return g.getImageData(0, 0, FOLD_W, FOLD_H).data;
  });
  if (pictures.length) { folds = new Uint8Array(FOLD_W * FOLD_H * 4 * pictures.length); (await Promise.all(pictures)).forEach((d, i) => folds!.set(d, i * FOLD_W * FOLD_H * 4)); }
  if (doc.parts.swell) swells = new Int8Array(raw, from + doc.parts.swell[0], doc.parts.swell[2][0] * SR * SC);
  const part = (name: string, rows: number[]): Table => {
    const [start, , shape] = doc.parts[name], n = shape[2], a = new Int16Array(raw, from + start, shape[0] * shape[1] * n), t = new Float32Array(a.length);
    for (let i = 0, v = 0; i < a.length; i++) { v = i % n ? v + a[i] : a[i]; t[i] = v / doc.metre; }
    return table(t, rows, n);
  };
  trunkT = part('trunk', (ROWS = doc.rows)); legT = part('leg', doc.legRows); armT = part('arm', doc.armRows);
  for (const f of ['m', 'f', 'c'] as Frame[]) for (const h of [0, 1]) ROWS.forEach((y, i) => {
    if (y < 1.44) return;
    const row = trunkRow(f, h, i);
    // the end of the modelled neck stays inside
    for (let k = 0; k <= AROUND; k++) { const a = (k * PI) / AROUND, fr = smooth(-0.2, 0.8, cos(a)), N = neck(f, h, a, y); row[k] = lerp(Math.max(row[k], N + 0.005), N - 0.009, smooth(lerp(1.476, 1.470, fr), lerp(1.526, 1.508, fr), y)); }
  });
})().catch((e) => { coming = null; throw e; }));

let robing: Promise<void> | null = null;
/** The robes laid on those who sit. Few places have anybody who wears them, so they come on their own. Whoever has none wears the robe of one who stands. */
export const loadRobes = (): Promise<void> => (robing ??= (async () => {
  const r = await fetch(packed['people/robes.bin'] ?? 'people/robes.bin');
  if (!r.ok) throw new Error(`robes.bin: ${r.status}`);
  const raw = await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), from = 4 + new DataView(raw).getUint32(0, true);
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, from - 4))) as { robes: Record<string, [number, number[]]>; poses: Record<string, number[][]> };
  for (const [n, [start, shape]] of Object.entries(doc.robes)) robes.set(n, () => unfold(raw, from + start, shape, doc.poses[n.split('-')[1]]));
})().catch((e) => { robing = null; console.warn('no robes:', e); }));
