// The Palm Sunday crowd's people: MakeHuman figures (pipeline/holy_cities_people.py, which says how they are made and
// why they are CC0) read from one binary, the palm frond each may hold at its true size, and the crowd's colours.
//
// THE FIGURES. Four bodies (a man of about 35, a heavier man of about 60, a woman of about 30 with long hair, a heavier
// woman of about 60 with a bob) in five poses: `rest` standing with the weight on one leg, `palm` standing with a frond
// held up, `olive` standing with a sprig held at the chest, `seated` on a chair, `fold` seated folding a palm (his frame
// rome-first-20250413-002). Each at about 1,500 triangles (near) and 400 (mid); the far level is one shape per pose of
// tens of triangles. A vertex carries `pa`: its garment (PART below) and its own occlusion (0 to 1); the crowd
// colours the garments per person (probe-crowd.ts figureMaterial). Faces have no features at any level: the voxel
// skin they are made through is 8 mm, and the eyes are a band that is either skin or sunglasses.
//
// THE FROND. His frame -006 (10:12, among the standing crowd) shows how a held frond reads: not by its width but by
// its two sides, the upper face of the leaflets a dark grey-green and their folded undersides pale, almost silver
// against the coats, with the rachis and the frond's end yellowed. So the frond here is at the size frame -005 gives
// (about 1.2 m, leaflets to about 0.3 m) and each leaflet is folded along its midrib (a V, as a date palm's are), so
// both faces show from any side; the far level is a sawtooth through the leaflets' points drawn in the mean of the
// two faces, which is pale enough to read against dark clothes.
import { BufferAttribute, BufferGeometry } from 'three/webgpu';

/** What a vertex's `part` means (the pipeline's PARTS). */
export const PART = { skin: 0, hair: 1, top: 2, legs: 3, shoes: 4, shirt: 5, hem: 6, eyes: 7 } as const;
export const BODIES = ['man', 'man2', 'woman', 'woman2'] as const;
export const POSES = ['rest', 'palm', 'olive', 'seated', 'fold'] as const;
export type Body = (typeof BODIES)[number];
export type Pose = (typeof POSES)[number];

export interface Figure {
  name: string;
  body: Body;
  pose: Pose;
  /** the figure's top, metres */
  top: number;
  near: BufferGeometry;
  mid: BufferGeometry;
  /** the hand that holds (its point) and the way what it holds leaves it, in the figure's frame */
  hand?: [number, number, number];
  dir?: [number, number, number];
  /** the top of the head, and the head's up and forward (a hat sits there) */
  crown: [number, number, number];
  up: [number, number, number];
  fwd: [number, number, number];
}
export interface People {
  figures: Figure[];
  far: Record<Pose, BufferGeometry>;
  bytes: number;
}

export const PEOPLE_URL = '/_islands/holy-cities/people.bin';

/** Reads people.bin (the pipeline's header says the layout). */
export async function loadPeople(url = PEOPLE_URL): Promise<People> {
  const buf = await (await fetch(url)).arrayBuffer();
  const dv = new DataView(buf);
  if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== 'HCP1') throw new Error('people.bin: not HCP1');
  const n = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
  const base = 8 + n;
  type Rec = { vertices: number; triangles: number; position: number; normal: number; attr: number; index: number };
  const geometry = (r: Rec): BufferGeometry => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(buf, base + r.position, r.vertices * 3), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(buf, base + r.normal, r.vertices * 3), 3));
    // part and occlusion in one attribute (`pa`): a draw has eight vertex buffers to spend
    g.setAttribute('pa', new BufferAttribute(new Float32Array(buf, base + r.attr, r.vertices * 2), 2));
    // three's WebGPU backend wants 4-byte index buffers here (the other meshes of the crowd use Uint32 as well)
    g.setIndex(new BufferAttribute(Uint32Array.from(new Uint16Array(buf, base + r.index, r.triangles * 3)), 1));
    g.computeBoundingSphere();
    return g;
  };
  const figures: Figure[] = head.figures.map((f: { name: string; body: Body; pose: Pose; top: number; anchors: Record<string, [number, number, number]>; levels: Record<'near' | 'mid', Rec> }) => ({
    name: f.name,
    body: f.body,
    pose: f.pose,
    top: f.top,
    near: geometry(f.levels.near),
    mid: geometry(f.levels.mid),
    hand: f.anchors.hand,
    dir: f.anchors.dir,
    crown: f.anchors.crown,
    up: f.anchors.up,
    fwd: f.anchors.fwd,
  }));
  const far = Object.fromEntries(Object.entries(head.far as Record<Pose, Rec>).map(([k, r]) => [k, geometry(r)])) as Record<Pose, BufferGeometry>;
  return { figures, far, bytes: buf.byteLength };
}

// --- the crowd's colours (sRGB), from his frames ------------------------------------------------------------------------
// Sampled from rome-first-20250413-009 (11:51, the square full; its 1440 px rendition, the crowd's rows 430 to 960, a
// k-means of 14 and named garments: the pink down jacket front centre, the stone trench at the right, the white down
// jacket, the navy and black jackets, the grey coat, the light blue shirt, the orange-red jacket at the back right, the
// jeans between them) and -006 (10:12; a k-means of 12 over the people, rows 480 to 1300 at 900 px: the red jacket,
// the denim jacket, the beige quilted jacket, the white scarf, the navy coat at the left edge). Weights by eye from the
// same two frames: dark coats are most of the crowd, then greys, beiges and white, then the few colours.
export const COATS = [
  [0x0d0c0f, 13], [0x1b1a1d, 10], [0x121319, 7], [0x0a1119, 4], [0x2e3136, 7], [0x393a41, 6], [0x56555a, 6],
  [0x6f6e75, 5], [0x332725, 5], [0x35271e, 4], [0x5a514c, 3], [0xaca8a4, 4], [0xb1aea9, 3], [0xa7a9b2, 3],
  [0xd5cece, 3], [0xf2f0ef, 4], [0xb4bac8, 2], [0x3d4248, 3], [0x16233b, 2], [0xdd3b8b, 1.2], [0x783f37, 1],
  [0xee665d, 0.8], [0x87494f, 1],
] as const;
/** Under an open jacket: shirts, jumpers and scarves (the V at the throat). Zipped, it is the coat's own colour. */
export const SHIRTS = [[0xf2f0ef, 2.5], [0xccd0d9, 3], [0x717684, 3], [0xd6def1, 1.5], [0x8d8d8d, 3], [0x1b1a1d, 3], [0xa0887d, 1.5], [0x87494f, 1]] as const;
/** Trousers: black and charcoal, jeans from -009 between the front rows, greys and a few stone. */
export const LEGS = [[0x161618, 26], [0x26272b, 16], [0x565f75, 14], [0x3a4459, 12], [0x2b3448, 8], [0x55504a, 7], [0x8a8278, 5], [0xb9b2a4, 4]] as const;
/** Hats: the straw sun hat with its black band (-009, front centre), the white and the black caps, a navy cap. */
export const HATS = { sun: [[0xd9c9a2, 3], [0xc8b88f, 2], [0xe8dcc0, 1]], cap: [[0xf2f2ee, 2], [0x1c1c1e, 3], [0x2c3e5a, 2], [0xb9b2a4, 1]] } as const;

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
