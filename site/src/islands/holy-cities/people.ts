// The Palm Sunday crowd's people: MakeHuman figures (pipeline/holy_cities_people.py, which says how they are made and
// why they are CC0) read from one binary, the palm frond each may hold at its true size, and the crowd's colours.
//
// THE FIGURES. Eight bodies, adults of about 22 to 72 (BODIES; men and women, slim to heavy, long hair, hair to the
// shoulder, a bob, curls, the men's short hair or a bald head), in six poses (POSES): `rest` standing on one leg with a
// sprig low in the right hand, `olive` a sprig at the chest, `palm` a frond held up, `phone` a phone held up to film
// (his frame -009) with a sprig in the other hand, `seated` on a chair with a sprig in the lap, `fold` seated folding a
// palm (his frame -002; two bodies). Four levels: near about 1,500 triangles, mid 400, low 150, and far, one shape a
// pose of tens. A vertex carries `pa` (its garment, PART below, and its own occlusion) and three motions' offsets
// (`mR` the branch, phone or hand raised overhead, `mT` the head turned 0.5 rad, `mS` the weight shifted), which the
// crowd plays per person (probe-crowd.ts moves). Faces have no features at any level: the voxel skin they are made
// through is 8 mm, and the eyes are a band that is either skin or sunglasses.
//
// THE FROND. His frame -006 (10:12, among the standing crowd) shows how a held frond reads: not by its width but by
// its two sides, the upper face of the leaflets a dark grey-green and their folded undersides pale, almost silver
// against the coats, with the rachis and the frond's end yellowed. So the frond here is at the size frame -005 gives
// (about 1.2 m, leaflets to about 0.3 m) and each leaflet is folded along its midrib (a V, as a date palm's are), so
// both faces show from any side; the far level is a sawtooth through the leaflets' points drawn in the mean of the
// two faces, which is pale enough to read against dark clothes.
import { BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute } from 'three/webgpu';

/** What a vertex's `part` means (the pipeline's PARTS). */
export const PART = { skin: 0, hair: 1, top: 2, legs: 3, shoes: 4, shirt: 5, hem: 6, eyes: 7, phone: 8 } as const;
export const BODIES = ['m22', 'm40', 'm60', 'm72', 'w22', 'w35', 'w55', 'w70'] as const;
export const POSES = ['rest', 'olive', 'palm', 'phone', 'seated', 'fold'] as const;
export type Body = (typeof BODIES)[number];
export type Pose = (typeof POSES)[number];
type V3 = [number, number, number];

export interface Figure {
  name: string;
  body: Body;
  pose: Pose;
  /** the figure's top, metres */
  top: number;
  near: BufferGeometry;
  mid: BufferGeometry;
  low: BufferGeometry;
  /** the hand that holds (its point) and the way what it holds leaves it, at rest and raised, in the figure's frame */
  hand?: V3;
  dir?: V3;
  dirUp?: V3;
  /** the top of the head, and the head's up and forward (a hat or a hood sits there) */
  crown: V3;
  up: V3;
  fwd: V3;
  /** between the shoulder blades (a backpack), the left hip (a bag), and the torso's up and forward */
  back: V3;
  hip: V3;
  tup: V3;
  tfwd: V3;
  /** each anchor's offsets under the three motions (raise, turn, shift: nine numbers) */
  moves: Record<'hand' | 'crown' | 'back' | 'hip', number[]>;
}
export interface People {
  figures: Figure[];
  far: Record<Pose, BufferGeometry>;
  bytes: number;
}

export const PEOPLE_URL = '/_islands/holy-cities/people.bin';

/** Reads people.bin (the pipeline's header says the layout: HCP2, quantized, unpacked here to floats). */
export async function loadPeople(url = PEOPLE_URL): Promise<People> {
  const buf = await (await fetch(url)).arrayBuffer();
  const dv = new DataView(buf);
  if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== 'HCP2') throw new Error('people.bin: not HCP2');
  const n = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
  const base = 8 + n;
  const q = 1 / head.qpos;
  type Rec = { vertices: number; triangles: number; position: number; normal: number; part: number; ao: number; morph: number; index: number };
  const geometry = (r: Rec): BufferGeometry => {
    const g = new BufferGeometry();
    const nv = r.vertices;
    const P = new Int16Array(buf, base + r.position, nv * 3), N = new Int8Array(buf, base + r.normal, nv * 3);
    const T = new Uint8Array(buf, base + r.part, nv), A = new Uint8Array(buf, base + r.ao, nv), M = new Int16Array(buf, base + r.morph, nv * 9);
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), pa = new Float32Array(nv * 2), mv = new Float32Array(nv * 9);
    for (let i = 0; i < nv * 3; i++) pos[i] = P[i] * q;
    for (let i = 0; i < nv; i++) {
      const x = N[3 * i] / 127, y = N[3 * i + 1] / 127, z = N[3 * i + 2] / 127, l = Math.hypot(x, y, z) || 1;
      nor[3 * i] = x / l;
      nor[3 * i + 1] = y / l;
      nor[3 * i + 2] = z / l;
      pa[2 * i] = T[i];
      pa[2 * i + 1] = A[i] / 255;
    }
    for (let i = 0; i < nv * 9; i++) mv[i] = M[i] * q;
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('normal', new BufferAttribute(nor, 3));
    // part and occlusion in one attribute (`pa`), the three motions in one buffer: a draw has eight vertex buffers
    g.setAttribute('pa', new BufferAttribute(pa, 2));
    const ib = new InterleavedBuffer(mv, 9);
    g.setAttribute('mR', new InterleavedBufferAttribute(ib, 3, 0));
    g.setAttribute('mT', new InterleavedBufferAttribute(ib, 3, 3));
    g.setAttribute('mS', new InterleavedBufferAttribute(ib, 3, 6));
    // three's WebGPU backend wants 4-byte index buffers here (the other meshes of the crowd use Uint32 as well)
    g.setIndex(new BufferAttribute(Uint32Array.from(new Uint16Array(buf, base + r.index, r.triangles * 3)), 1));
    g.computeBoundingSphere();
    return g;
  };
  type A = Record<string, number[]>;
  const figures: Figure[] = head.figures.map((f: { name: string; body: Body; pose: Pose; top: number; anchors: A; levels: Record<'near' | 'mid' | 'low', Rec> }) => ({
    name: f.name,
    body: f.body,
    pose: f.pose,
    top: f.top,
    near: geometry(f.levels.near),
    mid: geometry(f.levels.mid),
    low: geometry(f.levels.low),
    hand: f.anchors.hand as V3 | undefined,
    dir: f.anchors.dir as V3 | undefined,
    dirUp: f.anchors.dirUp as V3 | undefined,
    crown: f.anchors.crown as V3,
    up: f.anchors.up as V3,
    fwd: f.anchors.fwd as V3,
    back: f.anchors.back as V3,
    hip: f.anchors.hip as V3,
    tup: f.anchors.tup as V3,
    tfwd: f.anchors.tfwd as V3,
    moves: { hand: f.anchors.handMoves ?? new Array(9).fill(0), crown: f.anchors.crownMoves, back: f.anchors.backMoves, hip: f.anchors.hipMoves },
  }));
  const far = Object.fromEntries(Object.entries(head.far as Record<Pose, Rec>).map(([k, r]) => [k, geometry(r)])) as Record<Pose, BufferGeometry>;
  return { figures, far, bytes: buf.byteLength };
}

/** The distant level (beyond about 260 m, where a person is a few pixels tall): four-sided bands for the legs and the
 *  coat and a three-sided head, 24 triangles, with the attributes of the file's figures (no motions: none shows there).
 *  Standing, or seated on a chair (its seat 0.455 m high at the origin, the shins forward). */
export function distantFigure(seated: boolean): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], pa: number[] = [], idx: number[] = [];
  const ring = (y: number, rx: number, rz: number, z = 0) => [0, 1, 2, 3].map((k) => [Math.cos((k * Math.PI) / 2 + Math.PI / 4) * rx, y, Math.sin((k * Math.PI) / 2 + Math.PI / 4) * rz + z] as V3);
  const quad = (a: V3, b: V3, c: V3, d: V3, part: number, ao: number) => {
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v: V3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    n = [n[0] / l, n[1] / l, n[2] / l];
    const i = pos.length / 3;
    for (const p of [a, b, c, d]) pos.push(...p), nor.push(...n), pa.push(part, ao);
    idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
  };
  const band = (lo: V3[], hi: V3[], part: number, ao: number) => {
    for (let k = 0; k < 4; k++) quad(lo[k], lo[(k + 1) % 4], hi[(k + 1) % 4], hi[k], part, ao);
  };
  const rings = seated
    ? [ring(0.02, 0.13, 0.08, 0.42), ring(0.5, 0.17, 0.12, 0.3), ring(0.5, 0.18, 0.13, -0.02), ring(1.13, 0.22, 0.12, -0.04)]
    : [ring(0.02, 0.13, 0.09), ring(0.86, 0.18, 0.12), ring(0.86, 0.18, 0.12), ring(1.42, 0.22, 0.12)];
  band(rings[0], rings[1], 3, 0.6);
  band(rings[2], rings[3], 2, 0.9);
  const top = rings[3], cy = top[0][1] + 0.18, cz = seated ? -0.03 : 0.0;
  quad(top[0], top[1], top[2], top[3], 2, 1);
  // the head: three sides up to the crown and down to the chin
  const hr = [0, 1, 2].map((k) => [Math.cos((k * 2 * Math.PI) / 3 + Math.PI / 2) * 0.1, cy, Math.sin((k * 2 * Math.PI) / 3 + Math.PI / 2) * 0.1 + cz] as V3);
  const crown: V3 = [0, cy + 0.13, cz], chin: V3 = [0, cy - 0.13, cz];
  for (let k = 0; k < 3; k++) {
    const a = hr[k], b = hr[(k + 1) % 3];
    for (const [tip, part, flip] of [[crown, 1, false], [chin, 0, true]] as [V3, number, boolean][]) {
      const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v: V3 = [tip[0] - a[0], tip[1] - a[1], tip[2] - a[2]];
      let n: V3 = flip ? [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]] : [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(...n) || 1;
      n = [n[0] / l, n[1] / l, n[2] / l];
      const i = pos.length / 3;
      for (const p of [a, b, tip]) pos.push(...p), nor.push(...n), pa.push(part, 1);
      idx.push(...(flip ? [i, i + 2, i + 1] : [i, i + 1, i + 2]));
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('pa', new BufferAttribute(new Float32Array(pa), 2));
  const ib = new InterleavedBuffer(new Float32Array((pos.length / 3) * 9), 9);
  g.setAttribute('mR', new InterleavedBufferAttribute(ib, 3, 0));
  g.setAttribute('mT', new InterleavedBufferAttribute(ib, 3, 3));
  g.setAttribute('mS', new InterleavedBufferAttribute(ib, 3, 6));
  g.setIndex(new BufferAttribute(new Uint32Array(idx), 1));
  g.computeBoundingSphere();
  return g;
}

// --- the crowd's colours (sRGB), from his frames ------------------------------------------------------------------------
// By area (work of wave A's second pass, October 8): every pixel of the people in rome-first-20250413-009 (11:51, the
// square full; at 1100 px, rows 47 to 62 percent of the frame weighted 0.35, rows 62 to 100 percent, mostly torsos,
// weighted 1) and -006 (10:12; at 700 px, the people below 30 percent, the left 80 percent), with skin taken out by
// its hue (10 percent of the pixels), clustered in Lab (22 clusters) and each cluster weighted by its share of the
// pixels, not by being a centre. The weights below are those shares (percent), the darkest cluster cut from 15 to 9:
// the rest of it is hair and the gaps between people, which the figures have of their own. Named where a garment of
// the frames is the cluster: the white down jacket, the beige trench at the right of -009, the light blue shirts, the
// pink down jacket front centre, the denim, the orange-red jacket at the back right. Measured value of the same
// pixels, skin out: L* mean 38, sd 28 (41 percent under L* 25, 21 percent over 65).
export const COATS = [
  [0x111215, 9], [0x1f1c18, 5], [0x1c2029, 5.5], [0x343e53, 3], [0x2f2d2f, 6], [0x4a4544, 6], [0x6e6967, 6.5], [0x938f90, 6.4],
  [0xb6b4b2, 6.2], [0xebebed, 8], [0xdcd9d2, 3], [0xc8bca4, 3.5], [0xa89a83, 2], [0x4e3028, 3.5], [0x6b4a3a, 2], [0x835954, 2.4],
  [0xb7bfd2, 4.5], [0x9fb3d6, 2], [0x7a93d0, 1.2], [0x3e598e, 2], [0x5d7398, 2], [0xe754a0, 0.9], [0xb03a78, 0.4], [0xd3a19a, 1.2],
  [0xa02f2e, 0.8], [0xe0703a, 0.5],
] as const;
/** Under an open jacket: shirts, jumpers and scarves (the V at the throat). Zipped, it is the coat's own colour. */
export const SHIRTS = [[0xf2f0ef, 4], [0xccd6ea, 3], [0x9fb3d6, 2], [0x8d8d8d, 2], [0x1b1a1d, 2], [0xa0887d, 1.5], [0xd8c8b0, 2], [0x87494f, 1]] as const;
/** Trousers: black and charcoal, jeans from -009 between the front rows, greys, stone and a few cream. */
export const LEGS = [[0x161618, 24], [0x26272b, 14], [0x3a4459, 14], [0x56637e, 12], [0x7c8aa6, 5], [0x55504a, 6], [0x8a8278, 5], [0xb9b2a4, 4], [0xd8d2c4, 2]] as const;
/** Hats: the straw sun hat with its black band (-009, front centre), the white and the black caps, a navy cap. */
export const HATS = { sun: [[0xd9c9a2, 3], [0xc8b88f, 2], [0xe8dcc0, 1]], cap: [[0xf2f2ee, 2], [0x1c1c1e, 3], [0x2c3e5a, 2], [0xb9b2a4, 1]] } as const;
/** Backpacks and shoulder bags (-009: the grey backpack at the right, the black ones; brown and tan leather). */
export const BAGS = [[0x18191b, 6], [0x2b2f38, 3], [0x5a5c60, 2], [0x3b2a20, 2], [0x8a6a4a, 1.5], [0x2c3e5a, 1.5], [0x6b2a2a, 0.6]] as const;

// --- the held frond ---------------------------------------------------------------------------------------------------
/** The frond's length as built (instances scale it to 1.0 to 1.6 m). */
export const FROND_LENGTH = 1.3;

interface Sheet {
  pos: number[];
  nor: number[];
  leaf: number[];
  span: number[];
  idx: number[];
}
const sheet = (): Sheet => ({ pos: [], nor: [], leaf: [], span: [], idx: [] });
type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const crs = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
function tri(s: Sheet, a: V, b: V, c: V, la: V, lb: V, lc: V, span: number) {
  let n = unit(crs(sub(b, a), sub(c, a)));
  // the leaflets' upper faces look to +z (the frond's face); the material draws both sides
  if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
  const i = s.pos.length / 3;
  for (const [p, l] of [[a, la], [b, lb], [c, lc]] as [V, V][]) {
    s.pos.push(...p);
    s.nor.push(...n);
    s.leaf.push(...l);
    s.span.push(span);
  }
  s.idx.push(i, i + 1, i + 2);
}
function geometryOfSheet(s: Sheet): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(s.pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(s.nor), 3));
  g.setAttribute('leaf', new BufferAttribute(new Float32Array(s.leaf), 3));
  g.setAttribute('span', new BufferAttribute(new Float32Array(s.span), 1));
  g.setIndex(new BufferAttribute(new Uint32Array(s.idx), 1));
  g.computeBoundingSphere();
  return g;
}

/** A held date-palm frond, foot at the origin, the rachis up +y and bowing back a little toward -z, its face +z.
 *  `leaf`: x along the leaflet (0 at its base, 1 at its point: the shiver's weight), y the leaflet's own phase,
 *  z across it (-1 and 1 at its edges, 0 on the midrib's fold; 2 on the rachis). `span`: 0 at the foot, 1 at the tip. */
export function heldFrond(): { near: BufferGeometry; mid: BufferGeometry; far: BufferGeometry; length: number } {
  const L = FROND_LENGTH, U0 = 0.2;
  let seed = 9001;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const spine = (u: number): V => [0, L * u, -0.09 * L * u * u];
  /** the leaflet's length where it leaves the rachis: longest a little below the middle (frame -005: about 0.3 m) */
  const leafLen = (u: number) => {
    const t = (u - U0) / (1 - U0);
    return 0.035 + 0.27 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t * 0.92 + 0.04))), 0.75) * (1 - 0.35 * t);
  };
  const near = sheet(), mid = sheet(), far = sheet();
  // the rachis: a strip, both sides drawn
  for (const [s, n] of [[near, 10], [mid, 4], [far, 2]] as [Sheet, number][]) {
    for (let k = 0; k < n; k++) {
      const u0 = k / n, u1 = (k + 1) / n;
      const w0 = 0.013 * (1 - 0.7 * u0), w1 = 0.013 * (1 - 0.7 * u1);
      const a = spine(u0), b = spine(u1);
      const R: V = [0, 0, 2];
      tri(s, add(a, [-w0, 0, 0]), add(a, [w0, 0, 0]), add(b, [w1, 0, 0]), R, R, R, u0);
      tri(s, add(a, [-w0, 0, 0]), add(b, [w1, 0, 0]), add(b, [-w1, 0, 0]), R, R, R, u1);
    }
  }
  /** a leaflet leaving the rachis at u on `side` (+1 or -1 in x): base, the direction it runs, the fold's two edges */
  const leaflet = (u: number, side: number, jitter: number) => {
    const base = spine(u);
    const t = (u - U0) / (1 - U0);
    // the angle to the rachis narrows toward the tip; the two rows lift toward the face (the frond's V)
    const ang = (48 - 22 * t + jitter * 6) * (Math.PI / 180), lift = (24 + jitter * 8) * (Math.PI / 180);
    const dir = unit([side * Math.sin(ang) * Math.cos(lift), Math.cos(ang), Math.sin(ang) * Math.sin(lift)]);
    const across = unit(crs(dir, [0, 0, 1]));
    const fold = unit(crs(across, dir));
    return { base, dir, across, fold, len: leafLen(u) * (0.9 + 0.2 * rnd()) };
  };
  // near: each leaflet two halves folded along its midrib (a V of about 70 degrees), a quad and a point each
  const N = 30;
  for (const side of [-1, 1]) {
    for (let j = 0; j < N; j++) {
      const u = U0 + (1 - U0) * ((j + 0.5 + (side > 0 ? 0.25 : -0.25)) / N);
      const f = leaflet(u, side, rnd() - 0.5);
      const ph = rnd();
      const W = Math.min(0.022, 0.006 + 0.06 * f.len);
      const m0 = f.base, m1 = add(f.base, f.dir, f.len * 0.5), tip = add(f.base, f.dir, f.len);
      for (const h of [-1, 1]) {
        // a half: out from the midrib at 35 degrees from the leaflet's plane, toward the face
        const out = unit(add(f.across.map((x) => x * h * Math.cos(0.61)) as V, f.fold, Math.sin(0.61)));
        const e0 = add(m0, out, W * 0.55), e1 = add(m1, out, W);
        tri(near, m0, e0, e1, [0, ph, 0], [0, ph, h], [0.5, ph, h], u);
        tri(near, m0, e1, m1, [0, ph, 0], [0.5, ph, h], [0.5, ph, 0], u);
        tri(near, m1, e1, tip, [0.5, ph, 0], [0.5, ph, h], [1, ph, 0], u);
      }
    }
  }
  // mid: fourteen flat leaflets a side, each a narrow kite
  for (const side of [-1, 1]) {
    for (let j = 0; j < 14; j++) {
      const u = U0 + (1 - U0) * ((j + 0.5) / 14);
      const f = leaflet(u, side, 0);
      const ph = (j * 0.37) % 1;
      const W = Math.min(0.03, 0.01 + 0.08 * f.len);
      const m1 = add(f.base, f.dir, f.len * 0.45), tip = add(f.base, f.dir, f.len);
      tri(mid, f.base, add(m1, f.across, W), tip, [0, ph, 0], [0.45, ph, 1], [1, ph, 0], u);
      tri(mid, f.base, tip, add(m1, f.across, -W), [0, ph, 0], [1, ph, 0], [0.45, ph, -1], u);
    }
  }
  // far: a sawtooth a side through the leaflets' points, five teeth
  for (const side of [-1, 1]) {
    const T = 5;
    for (let k = 0; k < T; k++) {
      const ua = U0 + ((1 - U0) * k) / T, ub = U0 + ((1 - U0) * (k + 1)) / T, um = (ua + ub) / 2;
      const f = leaflet(um, side, 0);
      const tip = add(f.base, f.dir, f.len);
      tri(far, spine(ua), tip, spine(ub), [0, 0.5, 0.5], [1, 0.5, 0.5], [0, 0.5, 0.5], um);
    }
  }
  return { near: geometryOfSheet(near), mid: geometryOfSheet(mid), far: geometryOfSheet(far), length: L };
}
