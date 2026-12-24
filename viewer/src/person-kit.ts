// The heads, hands and bare feet of people: what viewer/tools/people.py baked from MakeHuman's base mesh, fetched once and
// unpacked. A head is the middle one plus some of each of 28 shapes that heads differ by; which, and how much, follows from
// who somebody is (`faceOf`) and stands in their row, and the vertex shader adds it up. All heads share one mesh.
import * as THREE from 'three/webgpu';
import { packed } from './load';
import { mulberry } from './noise';
import { HEAD_Z, along, clamp, lerp, scalp, smooth } from './person-form';
import { loadFigure, type Frame } from './person-figure';

type Kind = 'f4' | 'i2' | 'u2' | 'i1' | 'u1' | 'webp';
interface Doc {
  parts: Record<string, [at: number, kind: Kind, shape: number[]]>;
  head: number; eye: number; lash: number; glass: number; points: number; ways: number; metre: number;
  corners: string[][]; luck: [name: string, usual: number][]; poses: string[]; near: number[];
}
/** Points of a part, x y z one after another, which way they face, how open to the sky, and three or four numbers more. */
export interface Points { at: Float32Array; facing: Float32Array; sky: Float32Array; uv: Float32Array; n: number }
export interface Kit {
  /** Every point of the head: TEXELS texels each. First where it is and faces and what is there, then how each shape moves it and turns it. */
  heads: THREE.DataTexture;
  /** triangles of the near, middle and far head, and which of the numbered points are eyes, lashes and teeth, glasses and ear-rings, and the strips of a beard */
  index: Uint32Array[]; eye: number; lash: number; glass: number; bristle: number; half: number;
  /** how far each shape goes at most: metres, and of a normal */
  far: Float32Array; tilt: Float32Array;
  hands: Points[]; handNear: Uint16Array; handMid: Uint16Array; handSecond: Uint16Array; foot: Points; footNear: Uint16Array; footSecond: Uint16Array;
  /** four half faces side by side: what differs from plain skin, young man, young woman, old man, old woman; then brows, lips and beard (hairs by rank: the more somebody has, the lower those that show) beside eight locks of hair */
  skin: THREE.Texture; marks: THREE.Texture;
}

export const HEAD_TEXELS = 17, HEAD_W = HEAD_TEXELS * 120, SHAPES = 32, WAYS = 28;
/** strips of beard on half a face */
const BRISTLES = 150;
let kit: Kit | null = null, doc: Doc, who: Float32Array, coming: Promise<Kit> | null = null;
export const theKit = (): Kit | null => kit;

/** Where hair begins, all round the head. */
export const hairline = (a: number, back = 0): number => {
  const d = (Math.abs(a) * 180) / Math.PI;
  return along([[0, 1.7135], [-14, 1.7135], [-28, 1.7130], [-40, 1.7105], [-49, 1.703], [-54, 1.688], [-57, 1.668], [-61, 1.653], [-67, 1.644], [-73, 1.630], [-78, 1.612], [-86, 1.612], [-92, 1.642], [-99, 1.640], [-106, 1.618], [-116, 1.588], [-130, 1.564], [-150, 1.552], [-180, 1.548]], -d)[1] + back * smooth(75, 30, d);
};

const _s = new THREE.Vector3();
/** How far the skin of a neck is from the trunk's middle: people.py made all necks alike but for how thick they are. */
const neck = (f: Frame, heavy: number, a: number, y: number): number => {
  const thick = (f === 'm' ? 0.98 : f === 'f' ? 0.83 : 0.72) * (heavy ? 1.10 : 1), at = (q: number): number => { scalp(q, y, _s); _s.x *= thick; _s.z = HEAD_Z + (_s.z - HEAD_Z) * thick; return Math.atan2(_s.x, _s.z); };
  let q = a;
  for (let i = 0; i < 6; i++) q = clamp(q + a - at(q), 0, Math.PI);
  at(q);
  return Math.hypot(_s.x, _s.z);
};

/** Fetches it, the first time it is asked for. */
export function loadKit(): Promise<Kit> {
  return (coming ??= (async () => {
    const figure = loadFigure(neck), r = await fetch(packed['people/people.bin'] ?? 'people/people.bin');
    if (!r.ok) throw new Error(`people.bin: ${r.status}`);
    const raw = await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const k = await unpack(raw);
    await figure;
    return (kit = k);
  })().catch((e) => { coming = null; throw e; }));
}

async function unpack(raw: ArrayBuffer): Promise<Kit> {
  const from = 4 + new DataView(raw).getUint32(0, true);
  doc = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, from - 4))) as Doc;
  const Types = { f4: Float32Array, i2: Int16Array, u2: Uint16Array, i1: Int8Array, u1: Uint8Array };
  const part = <T extends Float32Array | Int16Array | Uint16Array | Int8Array | Uint8Array>(n: string): T => { const [at, k, shape] = doc.parts[n]; return new Types[k as 'f4'](raw, from + at, shape.reduce((a, b) => a * b, 1)) as unknown as T; };
  /** the same, kept as steps from one point to the next, `n` to a run */
  const run = <T extends Int16Array | Uint16Array | Int8Array>(name: string, n: number): T => { const a = part<T>(name); for (let i = 0; i < a.length; i++) if (i % n) a[i] += a[i - 1]; return a; };
  // a pack kept by a browser from before there were these
  const lighter = (n: string, whole: () => Uint16Array): Uint16Array => (doc.parts[n] ? part<Uint16Array>(n) : whole());
  const picture = async (n: string): Promise<THREE.Texture> => {
    const [at, , [size]] = doc.parts[n], t = new THREE.Texture(await createImageBitmap(new Blob([new Uint8Array(raw, from + at, size)], { type: 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
    t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
    return t;
  };

  const n = doc.points, at = run<Int16Array>('at', n), facing = run<Int16Array>('facing', n), uv = run<Uint16Array>('uv', n), sky = part<Uint8Array>('sky'), tag = part<Uint8Array>('tag'), line = part<Uint8Array>('line'), beard = part<Uint8Array>('beard'), one = part<Uint16Array>('one'), size = part<Float32Array>('size'), ways = run<Int8Array>('ways', n), near = part<Uint16Array>('near');
  who = part<Float32Array>('who');
  const P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { P[i * 3] = at[i] / doc.metre; P[i * 3 + 1] = at[n + i] / doc.metre + 1.5; P[i * 3 + 2] = at[2 * n + i] / doc.metre; }

  // how each shape turns what it moves: worked out on the mesh itself, points that lie on one another as one
  const skin = near.subarray(0, doc.near[0]), Q = new Float32Array(n * 3), N0 = new Float32Array(n * 3), N1 = new Float32Array(n * 3), turn = new Float32Array(SHAPES * n * 3), tilt = new Float32Array(SHAPES);
  const normals = (p: Float32Array, o: Float32Array): void => {
    o.fill(0);
    for (let i = 0; i < skin.length; i += 3) {
      const a = skin[i] * 3, b = skin[i + 1] * 3, c = skin[i + 2] * 3, x1 = p[b] - p[a], y1 = p[b + 1] - p[a + 1], z1 = p[b + 2] - p[a + 2], x2 = p[c] - p[a], y2 = p[c + 1] - p[a + 1], z2 = p[c + 2] - p[a + 2], x = y1 * z2 - z1 * y2, y = z1 * x2 - x1 * z2, z = x1 * y2 - y1 * x2;
      for (const v of [a, b, c]) { const k = one[v / 3] * 3; o[k] += x; o[k + 1] += y; o[k + 2] += z; }
    }
    for (let i = 0; i < doc.head; i++) {
      const k = one[i] * 3;
      if (k !== i * 3) { o[i * 3] = o[k]; o[i * 3 + 1] = o[k + 1]; o[i * 3 + 2] = o[k + 2]; continue; }
      if (Math.abs(P[k]) < 1e-5) o[k] = 0; // its other half is in the mirror
      const l = Math.hypot(o[k], o[k + 1], o[k + 2]) || 1;
      o[k] /= l; o[k + 1] /= l; o[k + 2] /= l;
    }
  };
  // what lies next to what, to take the steps of so few whole numbers out of how a shape turns the skin
  const beside: [number, number][] = [], count = new Float32Array(n), sum = new Float32Array(n * 3);
  for (let i = 0; i < skin.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const u = one[skin[i + a]], v = one[skin[i + b]]; beside.push([u, v]); count[u]++; count[v]++; }
  const eased = (d: Float32Array): void => {
    sum.fill(0);
    for (const [u, v] of beside) for (let c = 0; c < 3; c++) { sum[u * 3 + c] += d[v * 3 + c]; sum[v * 3 + c] += d[u * 3 + c]; }
    for (let i = 0; i < doc.head; i++) { const k = one[i]; if (k === i) for (let c = 0; c < 3; c++) d[i * 3 + c] = d[i * 3 + c] * 0.45 + (sum[i * 3 + c] / Math.max(count[i], 1)) * 0.55; }
    for (let i = 0; i < doc.head; i++) { const k = one[i]; if (k !== i) for (let c = 0; c < 3; c++) d[i * 3 + c] = d[k * 3 + c]; else if (Math.abs(P[i * 3]) < 1e-5) d[i * 3] = 0; }
  };
  normals(P, N0);
  for (let s = 0; s < SHAPES; s++) {
    const w = size[s] / 127, o = s * n * 3;
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) Q[i * 3 + c] = P[i * 3 + c] + ways[o + c * n + i] * w * 0.5;
    normals(Q, N1);
    let m = 1e-4;
    for (let i = 0; i < doc.head * 3; i++) N1[i] -= N0[i];
    eased(N1);
    for (let i = 0; i < doc.head * 3; i++) { const d = N1[i] * 2; turn[o + i] = d; if (Math.abs(d) > m) m = Math.abs(d); }
    tilt[s] = Math.min(m, 1.5);
  }

  // into one texture of whole numbers, both halves
  // a beard: short strips of hairs, each rooted somewhere on the jaw and moved as the skin there is
  const roots: number[] = [], weigh: number[] = [], chance = mulberry(5), third: [number, number, number, number, number, number][] = [];
  let all = 0;
  for (let i = 0; i < skin.length; i += 3) {
    const [a, b, c] = [skin[i], skin[i + 1], skin[i + 2]], w = (beard[a] + beard[b] + beard[c]) / 765;
    if (w < 0.28 || tag[a] || tag[b] || tag[c]) continue;
    const e = (k: number) => P[b * 3 + k] - P[a * 3 + k], f = (k: number) => P[c * 3 + k] - P[a * 3 + k];
    roots.push(i); weigh.push((all += Math.hypot(e(1) * f(2) - e(2) * f(1), e(2) * f(0) - e(0) * f(2), e(0) * f(1) - e(1) * f(0)) * (0.4 + w)));
  }
  for (let k = 0; k < BRISTLES; k++) {
    const u = ((k + chance()) / BRISTLES) * all, i = roots[Math.max(0, weigh.findIndex((w) => w >= u))], s = Math.sqrt(chance()), t = chance();
    third.push([skin[i], skin[i + 1], skin[i + 2], 1 - s, s * (1 - t), s * t]);
  }
  const half = n + BRISTLES * 4, bristles: number[] = [];
  for (let k = 0; k < BRISTLES; k++) { const v = n + k * 4; bristles.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }

  const H = Math.ceil((half * 2) / 120), data = new Uint32Array(HEAD_W * H * 4), u16 = (v: number) => Math.round(clamp(v) * 65535), u10 = (v: number) => Math.round(clamp(v * 0.5 + 0.5) * 1022), three = (x: number, y: number, z: number) => (u10(x) | (u10(y) << 10) | (u10(z) << 20)) >>> 0;
  for (let side = 0; side < 2; side++) for (let i = 0; i < n; i++) {
    const o = ((side * half + i) * HEAD_TEXELS) * 4, m = side ? -1 : 1, x = P[i * 3] * m, y = P[i * 3 + 1], z = P[i * 3 + 2], isEye = i >= doc.eye && i < doc.lash;
    const open = Math.max(sky[i], 240 * smooth(1.530, 1.495, y)), v = uv[n + i] / 65535, crease = y - hairline(Math.atan2(x, z - HEAD_Z));
    data[o] = (u16(x / 0.4 + 0.5) | (u16((y - 1.4) / 0.4) << 16)) >>> 0;
    data[o + 1] = (u16(z / 0.4 + 0.5) | (open << 16) | (((line[i] >> 4) | (beard[i] & 240)) << 24)) >>> 0;
    data[o + 2] = (three((facing[i] / 8000) * m, facing[n + i] / 8000, facing[2 * n + i] / 8000) | (tag[i] << 30)) >>> 0;
    // both cheeks have the one picture; an eye is round
    data[o + 3] = (Math.round((side && isEye ? 1 - uv[i] / 65535 : uv[i] / 65535) * 4095) | (Math.round(v * 4095) << 12) | (Math.round(clamp(crease / 0.12 + 0.5) * 255) << 24)) >>> 0;
    for (let s = 0; s < SHAPES; s++) {
      const q = s * n * 3, r = tilt[s];
      data[o + 4 + s] = three((ways[q + i] / 127) * m, ways[q + n + i] / 127, ways[q + 2 * n + i] / 127);
      data[o + 4 + SHAPES + s] = three((turn[q + i * 3] / r) * m, turn[q + i * 3 + 1] / r, turn[q + i * 3 + 2] / r);
    }
  }
  for (let side = 0; side < 2; side++) for (let k = 0; k < BRISTLES; k++) {
    const [a, b, c, wa, wb, wc] = third[k], at0 = (i: number) => (side * half + i) * HEAD_TEXELS * 4, A = at0(a), B = at0(b), C = at0(c), much = Math.round((beard[a] * wa + beard[b] * wb + beard[c] * wc) / 17), long = Math.floor(chance() * 16);
    const mix16 = (i: number, s: number) => Math.round(((data[A + i] >>> s) & 65535) * wa + ((data[B + i] >>> s) & 65535) * wb + ((data[C + i] >>> s) & 65535) * wc), mix10 = (i: number) => { let v = 0; for (const s of [0, 10, 20]) v |= Math.round(((data[A + i] >>> s) & 1023) * wa + ((data[B + i] >>> s) & 1023) * wb + ((data[C + i] >>> s) & 1023) * wc) << s; return v >>> 0; };
    for (let v = 0; v < 4; v++) {
      const o = at0(n + k * 4 + v);
      data[o] = (mix16(0, 0) | (mix16(0, 16) << 16)) >>> 0; data[o + 1] = (mix16(1, 0) | (230 << 16) | ((long | (much << 4)) << 24)) >>> 0; data[o + 2] = (mix10(2) | ((k & 3) << 30)) >>> 0; data[o + 3] = ((v & 1 ? 4095 : 0) | ((v > 1 ? 4095 : 0) << 12) | (128 << 24)) >>> 0;
      for (let s = 4; s < HEAD_TEXELS * 4; s++) data[o + s] = mix10(s);
    }
  }
  const heads = new THREE.DataTexture(data, HEAD_W, H, THREE.RGBAIntegerFormat, THREE.UnsignedIntType);

  heads.needsUpdate = true;

  const both = (t: ArrayLike<number>): Uint32Array => { const o = new Uint32Array(t.length * 2), n = half; for (let i = 0; i < t.length; i += 3) { o[i] = t[i]; o[i + 1] = t[i + 1]; o[i + 2] = t[i + 2]; o[t.length + i] = t[i] + n; o[t.length + i + 1] = t[i + 2] + n; o[t.length + i + 2] = t[i + 1] + n; } return o; };
  // eyes a few points wide for the middle one; from afar they are only dark
  const eyes: number[] = []; for (let i = 0; i < 14; i += 2) eyes.push(doc.eye, doc.eye + 29 + i, doc.eye + 29 + ((i + 2) % 14));
  const points = (name: string, count: number, k: number, m: number): Points => {
    const a = run<Int16Array>(`${name}At`, count), f = run<Int8Array>(`${name}Facing`, count), s = part<Uint8Array>(`${name}Sky`), u = part<Int16Array>(`${name}Uv`), q: Points = { at: new Float32Array(count * 3), facing: new Float32Array(count * 3), sky: new Float32Array(count), uv: new Float32Array(count * m), n: count };
    for (let i = 0; i < count; i++) {
      for (let c = 0; c < 3; c++) { q.at[i * 3 + c] = a[(k * 3 + c) * count + i] / doc.metre; q.facing[i * 3 + c] = f[(k * 3 + c) * count + i] / 127; }
      q.sky[i] = s[k * count + i] / 255;
      for (let c = 0; c < m; c++) q.uv[i * m + c] = u[c * count + i] / 32000;
    }
    return q;
  };
  const nh = doc.parts.handSky[2][1], first = points('hand', nh, 0, 4), whole = part<Int16Array>('handAt'), face = part<Int8Array>('handFacing');
  const hands = doc.poses.map((_, k): Points => { const q: Points = { at: new Float32Array(nh * 3), facing: new Float32Array(nh * 3), sky: Float32Array.from(part<Uint8Array>('handSky').subarray(k * nh, (k + 1) * nh), (v) => v / 255), uv: first.uv, n: nh }; for (let i = 0; i < nh; i++) for (let c = 0; c < 3; c++) { q.at[i * 3 + c] = whole[(k * 3 + c) * nh + i] / doc.metre; q.facing[i * 3 + c] = face[(k * 3 + c) * nh + i] / 127; } return q; });
  const [skinMap, marks] = await Promise.all([picture('skin'), picture('marks')]);
  return {
    heads, index: [both([...near, ...bristles]), both([...part<Uint16Array>('mid'), ...eyes]), both(part<Uint16Array>('far')), both([...lighter('second', () => near.subarray(0, doc.near[0])), ...near.subarray(doc.near[0], doc.near[0] + doc.near[1]), ...near.subarray(doc.near[0] + doc.near[1] + doc.near[2])])], eye: doc.eye, lash: doc.lash, glass: doc.glass, bristle: n, half, far: size, tilt,
    hands, handNear: part<Uint16Array>('handNear'), handMid: part<Uint16Array>('handMid'), handSecond: lighter('handSecond', () => part('handNear')), foot: points('foot', doc.parts.footSky[2][0], 0, 2), footNear: part<Uint16Array>('footNear'), footSecond: lighter('footSecond', () => part('footNear')), skin: skinMap, marks,
  };
}

/** What a face follows from. `build` is how African, East Asian and West Eurasian it is; `heavy` as in person-dress.ts; `luck` a bell-shaped number for each thing people differ by. */
export interface FaceOf { build: readonly number[]; female: boolean; years: number; heavy: number; luck: () => number }

const line = (x: number, ...k: [number, number][]): number => { if (x <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (x < k[i][0]) return lerp(k[i - 1][1], k[i][1], (x - k[i - 1][0]) / (k[i][0] - k[i - 1][0])); return k[k.length - 1][1]; };

/** How much of each shape somebody's head has, two to a number for the shaders: 14 numbers. The same sums as `share` in people.py. */
export function faceOf(f: FaceOf): number[] {
  if (!kit) return new Array(WAYS / 2).fill(0);
  const w = new Float32Array(WAYS), y = clamp(f.years, 1, 90);
  // a face can be full on a thin body and the other way round
  const full = f.heavy + f.luck() * 0.16, lo = clamp((0.2 - full) / 0.4), hi = clamp((full - 0.2) / 0.65);
  // nobody is the picture of a man or a woman
  const male = f.female ? 0.02 + 0.13 * Math.abs(f.luck()) * 0.6 : 0.97 - 0.13 * Math.abs(f.luck()) * 0.6, age = [line(y, [1, 1], [10, 0]), line(y, [1, 0], [10, 1], [25, 0]), line(y, [10, 0], [25, 1], [62, 0.34], [84, 0]), line(y, [25, 0], [62, 0.66], [84, 1])], thick = [lo, 1 - lo - hi, hi];
  let row = 0;
  const add = (k: number): void => { if (k) for (let i = 0; i < WAYS; i++) w[i] += who[row * WAYS + i] * k; row++; };
  for (let r = 0; r < 3; r++) for (let g = 0; g < 2; g++) for (let a = 0; a < 4; a++) for (let b = 0; b < 3; b++) add(f.build[r] * (g ? 1 - male : male) * age[a] * thick[b]);
  // a mouth keeps its distance from the nose: one low under a short nose is what makes a mask of a face
  let nose = 0;
  for (const [name, usual] of doc.luck) {
    let k = clamp(f.luck(), -2, 2);
    if (name === 'noseLong') nose = k; else if (name === 'mouthLow') k = 0.35 * k + 0.4 * nose - 0.15;
    // each of these is a likely nose; three of them at once are a blade
    if (/^nose(Wide|TipWide|Full)$|^nostrils$/.test(name)) k = Math.max(k * 0.8, -0.45) + 0.12;
    else if (/^nose/.test(name)) k = clamp(k, -1.5, 1.0) * 0.75;
    // everybody has lips, and nobody scowls all day
    else if (/^lip|^bow$/.test(name)) k = Math.max(k, -0.7) + 0.15;
    else if (name === 'browTilt') k *= 0.5;
    // drawn back, a brow leaves a hollow across the forehead, dark in any sun from above
    else if (name === 'browOut' && k < 0) k *= 0.25;
    add(clamp(k * usual * 1.25, -1, 1));
  }
  const q = (i: number) => Math.round(clamp(w[i] * 0.5 + 0.5) * 4094);
  return Array.from({ length: WAYS / 2 }, (_, i) => q(i * 2) + q(i * 2 + 1) * 4096);
}
