// PROBE (behind the address's ?probe=crowd; def.ts mounts it only then). Not the build: a question put to real GPU
// frames, whether the Palm Sunday crowd can be the island's living surface the way the sea is Australia's.
//
// WHAT IT IS
//   The square on Palm Sunday, 13 April 2025, as Jack's frames have it (rome-first-20250413-001 to -010, and the
//   square from the dome the next day, rome-first-20250414-004): sectors of dark grey plastic chairs in the straight
//   square and the oval's western half, rows facing the basilica, aisles between sectors and a clear aisle on the
//   axis; the standing crowd in the oval's eastern half, dense against the seats and thinning toward the mouth; the
//   ring inside the obelisk's bollards kept clear; priests in white seated on the sagrato's two wings. PEOPLE in all
//   (?people= overrides it). About half hold a date-palm frond, a quarter an olive sprig; the fronds move by
//   fronds.ts's wind model in the hour's wind and its gust field, and answer a click's front (wind.ts).
//   The procession and the altar's canopy are probe-procession.ts.
//
// HOW IT IS DRAWN
//   Each kind of thing (a standing figure, a seated figure in its chair, an empty chair, a hat, a palm, an olive) is
//   one instanced mesh per level of detail. The square is cut into CELL-metre cells; every frame each cell is given a
//   level by its distance from the camera (and whether it is in view): far beyond MID, mid inside it, near inside
//   NEAR (a palm frond keeps its mid level only inside FROND_MID and is the far strips beyond). The far level of a
//   kind is one static mesh holding every instance, which drops (collapses to a point) the instances of cells drawn
//   nearer; the mid and near levels are meshes whose instance buffers are refilled from the
//   cells at that level when the levels change. So the first view is five draw calls, and nothing is uploaded while
//   the levels stand still.
//   THE PEOPLE (wave A, item 3's gate) are MakeHuman figures from people.bin (people.ts; pipeline/holy_cities_people.py):
//   four bodies, men and women of two ages, in five poses (standing on one leg, a palm held up, an olive sprig at the
//   chest, seated, seated folding a palm), dressed by garment shells and coloured per person here from his frames -006
//   and -009. Near is about 1,500 triangles, mid 400; far is one shape a pose of tens of triangles. Each figure's pose is
//   baked into its geometry (three applies the instance matrix before a material's positionNode). The crowd appears
//   when the file has loaded (`ready`).
//   The palm frond is people.ts's, at its true size (frame -005: about 1.2 m, leaflets to about 0.3 m): it reads by its
//   two faces (dark above, pale below, the end yellowed, as in his frame -006), not by being drawn wider. It is held in
//   the figure's own hand at the anchor the pipeline wrote, leaving it the pose's way.
//   Its motion is fronds.ts's vertex-stage model, copied (fronds.ts does not export it): the lean with the square of
//   the local speed between the record's mean and its gust by a noise field carried downwind, each frond's own swing,
//   the leaflets' shiver (scaled to the frond's length), the clicks' fronts. The pivot is the hand, not the ground.
//   SHEEN (?sheen=0 leaves it off): what the gust does to the frond's colour. As the frond is pushed past its lean in
//   the mean wind its leaflets turn and show their paler side; drawn as a mix toward a pale grey-green by how far the
//   bend is past that lean. A look, and the probe's answer to whether the wind reads from the first view.
//
// WHAT IS FROM WHERE
//   The clothes' colours: people.ts (k-means and named garments of his frames -009 and -006, where each is said there). The chairs, the rows facing the basilica and the sectors: -20250414-004 (the square from the
//   dome) and -009. The olive sprigs: -010. Places: levels.ts (groundY), the oval (published.ts OVAL, Serlio's figure
//   as levels.ts draws it), the corridors' inner faces (basilica-front.ts, the map's outlines), the bollards and
//   lamps (square-map.ts), the fountains (square.ts).
// ESTIMATED (all of it a guess unless named above): the chair's proportions; the shares of bodies, sunglasses, hats and long coats; the seat pitch
//   (0.56 m), the row pitch (0.95 m), sectors of 16 by 12 with 2.4 and 3 m aisles; the share seated (SEATED); how
//   the standing crowd thins (STAND); who holds what; the frond's length when held (1.0 to 1.6 m) and how it is held;
//   the sheen's colour and strength; the clear ring (inside the bollards, 27.5 m) and the aisles.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshStandardNodeMaterial,
  Quaternion,
  Vector3,
  type Material,
} from 'three/webgpu';
import {
  fract,
  attribute,
  clamp,
  color,
  cos,
  cross,
  dot,
  exp,
  float,
  frontFacing,
  int,
  length,
  max,
  min,
  mix,
  mx_noise_float,
  positionLocal,
  pow,
  select,
  sin,
  smoothstep,
  step,
  uniformArray,
  varying,
  vec2,
  vec3,
} from 'three/tsl';
import { windAt, type WindNow } from '../../pages/photography/holy-cities/_palms-wind';
import { bearingToWorld } from '../sun';
import type { IslandContext, TslNode } from '../types';
import { AXIS_BEARING, SLAB, site } from './frame';
import { buildFronds } from './fronds';
import { Mesh, box, lathe, type V3 } from './geom';
import { groundY } from './levels';
import { OVAL } from './published';
import { FOUNTAINS } from './square';
import { MAP_BOLLARDS, MAP_LAMPS } from './square-map';
import { FRONT, GUSTS, windClicks, windTime } from './wind';
import { addProcession, type ProcessionInfo } from './probe-procession';
import { BODIES, COATS, HATS, LEGS, POSES, SHIRTS, heldFrond, loadPeople, type People, type Pose } from './people';

/** How many people are in the square: one number (the official figure will replace it). ?people= overrides. */
export const PEOPLE = 25000;
/** The share of PEOPLE seated (the rest stand, less the priests on the sagrato). ESTIMATED. */
const SEATED = 0.6;
/** Levels of detail: metres from the camera to a cell's nearest point. */
const NEAR = 28;
const MID = 130;
/** Palm fronds keep their mid level only this near; beyond it, out to MID, they are the far strips. */
const FROND_MID = 110;
/** The cells' side, metres. */
const CELL = 24;
/** fronds.ts LEAN (not exported there): the turn at a frond's tip for a wind speed, and its own swing. */
const LEAN = { max: 0.5, v0: 6, tremble: 0.012 } as const;
/** The gust's paler side: how far toward PALE at full turn. */
const SHEEN = 0.62;
/** The frond's pale side: the highlight of the frond in Jack's frame -002 (k-means, #afbda0), a little lighter. */
const PALE = 0xb8c4a5;

const WORLD_Z0 = -(SLAB.a0 + SLAB.a1) / 2;
const WORLD_X0 = (SLAB.s0 + SLAB.s1) / 2;
const UP_BEARING = (AXIS_BEARING + 180) % 360;
/** Site (metres along the axis, metres south of it) to the engine's world x, z (def.ts siteToWorld). */
const wx = (s: number) => WORLD_X0 - s;
const wz = (a: number) => a + WORLD_Z0;

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (table: readonly (readonly [number, number])[], r: number): number => {
  const total = table.reduce((s, [, w]) => s + w, 0);
  let x = r * total;
  for (const [c, w] of table) if ((x -= w) <= 0) return c;
  return table[table.length - 1][0];
};

// --- the palette (sRGB): people.ts (COATS, SHIRTS, LEGS, HATS, sampled from his frames -006 and -009) ----------------
const ALB = 0xece9e2;
const CHAIR = 0x3b3d41;

// --- where: the square's places (site coordinates) --------------------------------------------------------------------
const R = OVAL.radius, C = OVAL.centre, CLOSE = (Math.sqrt(3) / 2) * R;
/** levels.ts's ovalEdge (not exported there): how far the oval's edge is from the obelisk along (ua, us). */
function ovalEdge(ua: number, us: number): number {
  const a = Math.abs(ua), s = Math.abs(us);
  if (s * CLOSE < a * 2 * C) return -CLOSE * a + Math.sqrt(4 * R * R - CLOSE * CLOSE * s * s);
  return C * s + Math.sqrt(R * R - C * C * a * a);
}
const inOval = (a: number, s: number, margin: number) => {
  const d = Math.hypot(a, s);
  return d < 1e-6 || d < ovalEdge(a / d, s / d) - margin;
};
/** The corridors' faces toward the straight square (basilica-front.ts, the map's outlines), as metres south. */
const northFace = (a: number) => -49.55 + (Math.min(a, -87.83) + 87.83) * ((-54.47 + 49.55) / (-196 + 87.83));
const southFace = (a: number) => 50.0 + (Math.min(a, -86.27) + 86.27) * ((61.91 - 50.0) / (-196 + 86.27));
/** The clear ring inside the obelisk's bollards (its 73 posts stand about 26 m out), the clear round each fountain
 *  (its 24 posts), half the central aisle, and how far everyone keeps from the oval's edge (the colonnade's steps and
 *  the sheaves of fronds there). */
const RING = 27.5, FOUNT = 11, AISLE = 3.6, MARGIN = 4.5;

/** The bollards and the lamps in site coordinates, in a 2 m grid for lookups. */
const obstacles = (() => {
  const [ax, az] = site(1, 0), [sx, sz] = site(0, 1);
  const grid = new Map<number, [number, number, number][]>();
  const put = (pts: readonly number[], r: number) => {
    for (let k = 0; k < pts.length; k += 2) {
      const x = pts[k], z = pts[k + 1];
      const a = x * ax + z * az, s = x * sx + z * sz;
      const key = Math.floor(a / 2) * 1000 + Math.floor(s / 2);
      (grid.get(key) ?? grid.set(key, []).get(key)!).push([a, s, r]);
    }
  };
  put(MAP_BOLLARDS, 0.45);
  put(MAP_LAMPS, 1.3);
  return grid;
})();
function clear(a: number, s: number, pad: number): boolean {
  const ia = Math.floor(a / 2), is = Math.floor(s / 2);
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      for (const [oa, os, r] of obstacles.get((ia + i) * 1000 + is + j) ?? []) if (Math.hypot(a - oa, s - os) < r + pad) return false;
  return true;
}
const awayFromFountains = (a: number, s: number) => Math.hypot(a - FOUNTAINS.maderno[0], s - FOUNTAINS.maderno[1]) > FOUNT && Math.hypot(a - FOUNTAINS.bernini[0], s - FOUNTAINS.bernini[1]) > FOUNT;

/** Seats: sectors of SEAT.across by SEAT.rows from the steps' foot east to the obelisk's ring, wherever a seat falls in
 *  the straight square or the oval's western half. */
const SEAT = { pitch: 0.56, row: 0.95, across: 16, rows: 12, aisle: 2.4, cross: 3.0 } as const;
function seatOk(a: number, s: number): boolean {
  if (a > -2.5 || Math.abs(s) < AISLE) return false;
  const oval = inOval(a, s, MARGIN) && Math.hypot(a, s) > RING && awayFromFountains(a, s);
  const retta = a <= -79 && a >= -147.8 && s > northFace(a) + 3 && s < southFace(a) - 3;
  return (oval || retta) && clear(a, s, 0.4);
}
/** The standing crowd's density along the axis, relative: dense against the seats, thin at the mouth. */
const STAND = (a: number) => 0.12 + Math.exp(-(a + 2) / 26);

/** The sagrato (basilica-front.ts: the top step 173.3 m west of the obelisk, the façade 187.3; frame.ts FLOOR_Y). */
export const SAGRATO = { a0: -173.3, a1: -187.3, y: 7.08 } as const;
/** Where everyone faces: the altar, at the top of the steps on the axis. */
export const ALTAR: [number, number] = [-178.5, 0];

export interface Who {
  a: number;
  s: number;
  y: number;
  yaw: number;
  scale: number;
  /** 0 standing, 1 seated in a chair, 2 an empty chair */
  pose: 0 | 1 | 2;
  coat: number;
  legs: number;
  /** 0 light to 1 dark */
  skin: number;
  /** 0 black, 0.5 brown, 1 grey */
  hair: number;
  /** 0, or the hat's colour */
  hat: number;
  /** 1 a cap, 2 a sun hat (when `hat`) */
  hatKind: 0 | 1 | 2;
  /** BODIES (people.ts): 0 a man of about 35, 1 of about 60, 2 a woman of about 30, 3 of about 60 */
  body: number;
  /** the V at the throat: a shirt, a jumper, a scarf, or the coat zipped */
  shirt: number;
  /** 1 sunglasses, 2 a long coat (its hem over the thighs), both 3 */
  flags: number;
  /** seated with a palm: folding it (his frame -002) rather than holding it up */
  fold: boolean;
  /** 0 nothing, 1 a palm frond, 2 an olive sprig */
  holds: 0 | 1 | 2;
}

export function layout(people = PEOPLE, seed = 413): { who: Who[]; seats: number; seated: number; standing: number; clergy: number } {
  const rand = rng(seed);
  const who: Who[] = [];
  const dress = (w: Partial<Who> & Pick<Who, 'a' | 's' | 'y' | 'yaw' | 'pose'>, white = false): Who => {
    const r = rand();
    const old = rand() < 0.32, woman = !white && rand() < 0.5;
    const coat = white ? ALB : pick(COATS, rand());
    const hatOn = !white && rand() < (w.pose === 0 ? 0.06 : 0.04);
    const hatKind: 1 | 2 = rand() < 0.55 ? 1 : 2;
    const p: Who = {
      scale: 0.94 + 0.12 * rand(),
      coat,
      legs: white ? ALB : pick(LEGS, rand()),
      skin: Math.pow(rand(), 1.6),
      hair: old && rand() < 0.6 ? 0.8 + 0.2 * rand() : 0.55 * rand(),
      hat: hatOn ? pick(HATS[hatKind === 1 ? 'cap' : 'sun'], rand()) : 0,
      hatKind: hatOn ? hatKind : 0,
      body: (woman ? 2 : 0) + (old ? 1 : 0),
      shirt: white ? ALB : rand() < 0.6 ? coat : pick(SHIRTS, rand()),
      flags: white ? 2 : (rand() < (w.pose === 0 ? 0.24 : 0.16) ? 1 : 0) + (rand() < 0.35 ? 2 : 0),
      fold: rand() < 0.35,
      holds: r < 0.5 ? 1 : r < 0.75 ? 2 : 0,
      ...w,
    };
    return p;
  };
  // the seats, every one, then which are taken
  const seats: [number, number][] = [];
  for (let k = 0; ; k++) {
    const a0 = -147.6 + k * (SEAT.rows * SEAT.row + SEAT.cross);
    if (a0 > -2.5) break;
    for (let r = 0; r < SEAT.rows; r++) {
      const a = a0 + (r + 0.5) * SEAT.row;
      for (const sg of [-1, 1])
        for (let j = 0; j < 12; j++) {
          const s0 = AISLE + j * (SEAT.across * SEAT.pitch + SEAT.aisle);
          for (let i = 0; i < SEAT.across; i++) {
            const s = sg * (s0 + (i + 0.5) * SEAT.pitch);
            if (seatOk(a, s)) seats.push([a, s]);
          }
        }
    }
  }
  // the priests on the sagrato's two wings, facing the square
  let clergy = 0;
  for (let r = 0; r < 8; r++)
    for (const sg of [-1, 1])
      for (let i = 0; i < 41; i++) {
        const a = -176 - r * SEAT.row, s = sg * (17 + i * SEAT.pitch);
        who.push(dress({ a, s, y: SAGRATO.y, yaw: 0, pose: 1 }, true));
        clergy++;
      }
  const seatedWanted = Math.min(seats.length, Math.round(people * SEATED));
  const take = seatedWanted / Math.max(1, seats.length);
  let seated = 0;
  for (const [a, s] of seats) {
    const y = groundY(a, s);
    if (rand() < take) {
      who.push(dress({ a, s, y, yaw: Math.PI, pose: 1 }));
      seated++;
    } else who.push(dress({ a, s, y, yaw: Math.PI, pose: 2, holds: 0, hat: 0 }));
  }
  // the standing crowd: candidates on a jittered 0.6 m grid, kept with a probability that follows STAND
  const cand: [number, number, number][] = [];
  for (let a = -2.2; a < 76; a += 0.6)
    for (let s = -100; s < 100; s += 0.6) {
      const ja = a + (rand() - 0.5) * 0.24, js = s + (rand() - 0.5) * 0.24;
      if (!inOval(ja, js, MARGIN) || Math.hypot(ja, js) < RING || !awayFromFountains(ja, js)) continue;
      // the procession's column waits in an aisle on the axis east of the ring (probe-procession.ts)
      if (Math.abs(js) < 2.4 && ja < 64) continue;
      if (!clear(ja, js, 0.35)) continue;
      cand.push([ja, js, STAND(ja)]);
    }
  const standWanted = Math.max(0, people - seated - clergy);
  let k = standWanted / Math.max(1e-6, cand.reduce((t, c) => t + c[2], 0));
  for (let it = 0; it < 8; it++) {
    const got = cand.reduce((t, c) => t + Math.min(1, k * c[2]), 0);
    if (got <= 0) break;
    k *= standWanted / got;
  }
  let standing = 0;
  for (const [a, s, f] of cand) {
    if (rand() >= Math.min(1, k * f)) continue;
    const x = wx(s), z = wz(a), ax = wx(ALTAR[1]), az = wz(ALTAR[0]);
    let yaw = Math.atan2(ax - x, az - z) + (rand() - 0.5) * 0.9;
    if (rand() < 0.08) yaw = rand() * 2 * Math.PI;
    who.push(dress({ a, s, y: groundY(a, s), yaw, pose: 0 }));
    standing++;
  }
  return { who, seats: seats.length, seated, standing, clergy };
}

// --- the chairs and the hats (the people themselves are people.ts's) -----------------------------------------------------
function tag(m: Mesh, part: number | ((p: V3) => number)): Mesh {
  m.t = [];
  for (let k = 0; k < m.p.length; k += 3) m.t.push(typeof part === 'number' ? part : part([m.p[k], m.p[k + 1], m.p[k + 2]]), 0);
  return m;
}
type Lod = 'near' | 'mid' | 'far';
/** A dark grey plastic stacking chair (frames -002 and -20250414-004): seat, back, and legs near. */
function chair(lod: Lod): Mesh {
  const m = new Mesh();
  if (lod !== 'mid') m.add(box(-0.22, 0.42, -0.2, 0.22, 0.455, 0.22, lod === 'far' ? ['y-', 'z+', 'z-', 'x+', 'x-'] : ['y-']));
  m.add(box(-0.21, 0.46, -0.245, 0.21, 0.86, -0.215, lod === 'near' ? ['y-'] : ['y-', 'x+', 'x-']));
  if (lod === 'near') for (const [x, z] of [[-0.19, 0.19], [0.19, 0.19], [-0.19, -0.21], [0.19, -0.21]]) m.add(box(x - 0.013, 0, z - 0.013, x + 0.013, 0.42, z + 0.013, ['y-', 'y+']));
  return tag(m, 0);
}
/** A hat on the crown (origin at the top of the hair, +y the head's up, +z its forward): a cap with its peak, or a
 *  sun hat with a black band (frame -009). Part 2 is the hat's colour, 4 the band and the peak's underside. */
function hat(kind: 1 | 2, lod: 'near' | 'mid'): Mesh {
  const seg = lod === 'near' ? 14 : 7;
  const m = new Mesh();
  if (kind === 1) {
    m.add(tag(lathe([[0.104, -0.075], [0.104, -0.05], [0.09, -0.02], [0.055, 0.0], [0.0001, 0.008]], { segments: seg, crease: 50 }), 2));
    m.add(tag(box(-0.075, -0.074, 0.06, 0.075, -0.066, 0.16, lod === 'near' ? [] : ['z-']), (p) => (p[1] < -0.07 ? 4 : 2)));
  } else {
    m.add(tag(lathe([[0.175, -0.082], [0.168, -0.076], [0.11, -0.062], [0.108, -0.06], [0.106, -0.03], [0.098, 0.012], [0.0001, 0.018]], { segments: seg + 4, crease: 50 }), ([, y]) => (y > -0.062 && y < -0.035 ? 4 : 2)));
  }
  return m;
}

function geometryOf(m: Mesh): BufferGeometry {
  m.finish();
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(m.p), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(m.n), 3));
  const part = new Float32Array(m.vertices);
  for (let k = 0; k < part.length; k++) part[k] = m.t[k * 2];
  const pa = new Float32Array(m.vertices * 2).fill(1);
  for (let k = 0; k < part.length; k++) pa[2 * k] = part[k];
  g.setAttribute('pa', new BufferAttribute(pa, 2));
  g.setIndex(new BufferAttribute(new Uint32Array(m.i), 1));
  g.computeBoundingSphere();
  return g;
}

// --- the fronds and the olive sprigs -----------------------------------------------------------------------------------
interface Sheet {
  pos: number[];
  nor: number[];
  leaf: number[];
  idx: number[];
}
function sheetGeometry(s: Sheet): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(s.pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(s.nor), 3));
  g.setAttribute('leaf', new BufferAttribute(new Float32Array(s.leaf), 3));
  g.setIndex(new BufferAttribute(new Uint32Array(s.idx), 1));
  g.computeBoundingSphere();
  return g;
}
const vsub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vcross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vunit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** An olive sprig as handed out that morning (frame -010): a twig about 0.55 m with narrow leaves along its upper
 *  part. Near: the twig and fourteen leaves; far: two crossed strips. Foot at the origin, +y up. */
const OLIVE_LENGTH = 0.55;
function oliveLevels(): { near: BufferGeometry; far: BufferGeometry } {
  const rand = rng(1004);
  const near: Sheet = { pos: [], nor: [], leaf: [], idx: [] };
  const put = (s: Sheet, p: V3, n: V3, l: [number, number, number]) => {
    s.pos.push(...p);
    s.nor.push(...n);
    s.leaf.push(...l);
    return s.pos.length / 3 - 1;
  };
  const stem = (u: number): V3 => [0.03 * u * u, OLIVE_LENGTH * u, 0.05 * u * u];
  // the twig: a flat strip (both sides drawn)
  for (let k = 0; k < 3; k++) {
    const p0 = stem(k / 3), p1 = stem((k + 1) / 3), w = 0.006;
    const a = put(near, [p0[0] - w, p0[1], p0[2]], [0, 0, 1], [0, 0, 2]), b = put(near, [p0[0] + w, p0[1], p0[2]], [0, 0, 1], [0, 0, 2]);
    const c = put(near, [p1[0] + w, p1[1], p1[2]], [0, 0, 1], [0, 0, 2]), d = put(near, [p1[0] - w, p1[1], p1[2]], [0, 0, 1], [0, 0, 2]);
    near.idx.push(a, b, c, a, c, d);
  }
  for (let j = 0; j < 14; j++) {
    const u = 0.28 + 0.7 * (j / 13);
    const p = stem(u);
    const turn = j * 2.4 + rand() * 0.6;
    const out: V3 = [Math.cos(turn), 0, Math.sin(turn)];
    const dir = vunit([out[0] * 0.75, 0.65, out[2] * 0.75]);
    const side = vunit(vcross(dir, [0, 1, 0]));
    const n = vunit(vcross(side, dir));
    const L = 0.055 + 0.02 * rand(), W = 0.008;
    const phase = rand();
    const tip: V3 = [p[0] + dir[0] * L, p[1] + dir[1] * L, p[2] + dir[2] * L];
    const mid: V3 = [p[0] + dir[0] * L * 0.45, p[1] + dir[1] * L * 0.45, p[2] + dir[2] * L * 0.45];
    const a = put(near, p, n, [0, phase, 0]);
    const b = put(near, [mid[0] + side[0] * W, mid[1] + side[1] * W, mid[2] + side[2] * W], n, [0.5, phase, 1]);
    const c = put(near, tip, n, [1, phase, 0]);
    const d = put(near, [mid[0] - side[0] * W, mid[1] - side[1] * W, mid[2] - side[2] * W], n, [0.5, phase, -1]);
    near.idx.push(a, b, c, a, c, d);
  }
  const far: Sheet = { pos: [], nor: [], leaf: [], idx: [] };
  for (const [ux, uz] of [[1, 0], [0, 1]]) {
    const w = 0.045;
    const p0 = stem(0.2), p1 = stem(1);
    const n: V3 = [uz, 0, -ux];
    const a = put(far, [p0[0] - ux * w, p0[1], p0[2] - uz * w], n, [0, 0.5, 0]), b = put(far, [p0[0] + ux * w, p0[1], p0[2] + uz * w], n, [0, 0.5, 0]);
    const c = put(far, [p1[0] + ux * w * 0.5, p1[1], p1[2] + uz * w * 0.5], n, [1, 0.5, 0]), d = put(far, [p1[0] - ux * w * 0.5, p1[1], p1[2] - uz * w * 0.5], n, [1, 0.5, 0]);
    far.idx.push(a, b, c, a, c, d);
  }
  return { near: sheetGeometry(near), far: sheetGeometry(far) };
}

// --- materials ---------------------------------------------------------------------------------------------------------
/** Drop an instance (to a point under the slab) whose cell is drawn at a nearer level. */
function shown(cellState: TslNode, upTo: number): TslNode {
  return cellState.element(int(attribute('cell', 'float'))).lessThanEqual(float(upTo + 0.5));
}

/** The people's material: each vertex's garment (people.ts PART) coloured from its person's `coat` (rgb, hair code),
 *  `legs` (rgb, skin), `inner` (the V's rgb; flags: 1 sunglasses, 2 a long coat) and `extra` (a hat's rgb, the
 *  crowd's density round them, which shades the lower body the way the press of people does in frame -009). */
function figureMaterial(cellState: TslNode | null, upTo = 0, far = false): Material {
  const m = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  const pa: TslNode = attribute('pa', 'vec2');
  const part: TslNode = pa.x;
  const coat: TslNode = attribute('coat', 'vec4');
  const legs: TslNode = attribute('legs', 'vec4');
  const inner: TslNode = attribute('inner', 'vec4');
  const extra: TslNode = attribute('extra', 'vec4');
  const skin = mix(color(0xe0bca6), color(0x6b4636), legs.w);
  let hair: TslNode = mix(mix(color(0x16120f), color(0x5a4232), smoothstep(0, 0.5, coat.w)), color(0xb2aea6), smoothstep(0.6, 1, coat.w));
  // far, the hat is the head's top
  if (far) hair = select(extra.x.add(extra.y).add(extra.z).greaterThan(0.001), extra.xyz, hair);
  const glasses = fract(inner.w.mul(0.5)).greaterThan(0.25), long = inner.w.greaterThan(1.5);
  const eyes = select(glasses, color(0x0b0b0c), skin.mul(0.8));
  const albedo = select(
    part.lessThan(0.5),
    skin,
    select(part.lessThan(1.5), hair, select(part.lessThan(2.5), coat.xyz, select(part.lessThan(3.5), legs.xyz, select(part.lessThan(4.5), color(0x1a1816),
      select(part.lessThan(5.5), inner.xyz, select(part.lessThan(6.5), select(long, coat.xyz, legs.xyz), eyes)))))),
  );
  const press = float(1).sub(extra.w.mul(0.5).mul(float(1).sub(smoothstep(0.25, 1.45, attribute('position', 'vec3').y))));
  const occ = pa.y.mul(0.8).add(0.2).mul(press);
  m.colorNode = albedo.mul(occ.mul(0.35).add(0.65));
  m.aoNode = occ;
  if (cellState) m.positionNode = select(shown(cellState, upTo), positionLocal, vec3(0, -60, 0));
  return m;
}
function chairMaterial(cellState: TslNode | null, upTo = 0): Material {
  const m = new MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0, color: CHAIR });
  if (cellState) m.positionNode = select(shown(cellState, upTo), positionLocal, vec3(0, -60, 0));
  return m;
}

/** fronds.ts's motion (its addFronds, copied: the same lean, gust field, swing, shiver and clicks' fronts; without the
 *  turn round a column's shaft), pivoting at `foot`. Returns where the vertex goes and how far the frond is bent. */
function frondMotion(wind: WindNow, down: [number, number]): { place: TslNode; size: TslNode } {
  const foot: TslNode = attribute('foot', 'vec4');
  const kin: TslNode = attribute('kin', 'vec4');
  const leaf: TslNode = attribute('leaf', 'vec3');
  const t: TslNode = windTime;
  const stiff = kin.y;
  const here = vec2(foot.x, foot.z);
  const dn = vec2(down[0], down[1]);
  const ac = vec2(-down[1], down[0]);
  const carried = dot(here, dn).sub(t.mul(wind.gust * 0.8)).div(GUSTS.along);
  const lull = mx_noise_float(vec2(carried, dot(here, ac).div(GUSTS.across).add(t.mul(0.04))));
  const speed = float(wind.speed).add(smoothstep(-0.1, 0.55, lull).mul(wind.gust - wind.speed));
  const lean = float(1).sub(exp(speed.mul(speed).div(-LEAN.v0 * LEAN.v0))).mul(LEAN.max).div(stiff);
  const pitch = stiff.mul(0.85 * 2 * Math.PI);
  const swing = sin(t.mul(pitch).add(kin.x.mul(6.283)));
  const yawing = sin(t.mul(pitch).mul(0.8).add(kin.x.mul(17)));
  let bend: TslNode = dn.mul(lean.mul(swing.mul(0.25).add(1)).add(swing.mul(LEAN.tremble))).add(ac.mul(lean.mul(yawing).mul(0.22)));
  for (const c of windClicks) {
    const age = t.sub(c.z);
    const from = here.sub(vec2(c.x, c.y));
    const dist = length(from);
    const tau = age.sub(dist.div(FRONT.speed));
    const tp = max(tau, 0);
    const blow = tp.div(0.35).mul(exp(float(1).sub(tp.div(0.35))));
    const spring = sin(tp.mul(0.9 * 2 * Math.PI)).mul(exp(tp.div(-1.4))).mul(smoothstep(0.2, 0.9, tp)).mul(0.35);
    const strength = c.w.mul(exp(age.div(-FRONT.life))).mul(float(1).sub(smoothstep(FRONT.life * 2, FRONT.life * 3, age))).mul(step(0, tau));
    bend = bend.add(from.div(max(dist, 0.5)).mul(blow.sub(spring).mul(strength).mul(FRONT.push).div(stiff)));
  }
  const rel = positionLocal.sub(foot.xyz);
  const size = length(bend);
  const dir = bend.div(max(size, 1e-5));
  const axis = vec3(dir.y, 0, dir.x.negate());
  const angle = min(size.mul(clamp(length(rel).div(foot.w), 0, 1.2)), 1.3);
  const turned = rel
    .mul(cos(angle))
    .add(cross(axis, rel).mul(sin(angle)))
    .add(axis.mul(dot(axis, rel)).mul(float(1).sub(cos(angle))));
  const shiver = pow(leaf.x, 1.5).mul(speed.mul(0.008).add(size.mul(0.08)));
  const beat = t.mul(leaf.y.mul(2.5).add(3.2).mul(2 * Math.PI)).add(leaf.y.add(kin.x.mul(7)).mul(6.283));
  const place = foot.xyz.add(turned).add(axis.mul(sin(beat)).add(vec3(0, 0.6, 0).mul(sin(beat.mul(1.31)))).mul(shiver).mul(foot.w.div(3.6)));
  return { place, size: size.mul(stiff) };
}

function frondMaterial(kind: 'palm' | 'olive', wind: WindNow, down: [number, number], sheen: boolean, cellState: TslNode | null, upTo = 0, far = false): Material {
  const m = new MeshStandardNodeMaterial({ roughness: 0.72, metalness: 0, side: DoubleSide });
  const { place, size } = frondMotion(wind, down);
  m.positionNode = cellState ? select(shown(cellState, upTo), place, vec3(0, -60, 0)) : place;
  const tip = (v: number) => LEAN.max * (1 - Math.exp(-(v * v) / (LEAN.v0 * LEAN.v0)));
  // how far the frond is turned past its lean in the hour's mean wind, 0 to 1 (a click's front is more than a gust)
  const turn = varying(smoothstep(tip(wind.speed) * 1.1, Math.max(tip(wind.gust), tip(wind.speed) * 1.1 + 0.05), size));
  const leaf: TslNode = attribute('leaf', 'vec3');
  const kin: TslNode = attribute('kin', 'vec4');
  let own: TslNode;
  if (kind === 'palm') {
    // his frame -006: the leaflets' upper faces a dark grey-green, their folded undersides pale and nearly silver, the
    // leaflets' points and the frond's end dried yellow, the rachis yellow-green; each frond its own shade. Far, where
    // a frond is a sawtooth, it is the mean of the two faces (both show on a folded leaflet), which is what reads.
    const span: TslNode = attribute('span', 'float');
    const q = leaf.x, c = leaf.z;
    const rachis = step(1.5, c);
    const upper = mix(color(0x33412a), color(0x4b5b39), leaf.y);
    const under = mix(color(0x98a089), color(0xaeb39d), leaf.y);
    let blade: TslNode = far ? mix(upper, under, 0.55) : select(frontFacing, upper, under);
    blade = mix(blade, color(0xb8ae78), smoothstep(0.72, 1.0, q).mul(0.55));
    own = mix(mix(blade, color(0xc6b56f), smoothstep(0.8, 1.0, span).mul(0.75)), color(0xa59d5f), rachis).mul(kin.y.mul(0.2).add(0.86));
  } else {
    // olive: dark grey-green above, silver below (frame -010)
    const upper = mix(color(0x667258), color(0x7d876c), kin.x);
    own = select(frontFacing, upper, color(0xb2b7a5));
    own = mix(own, color(0x8c7a5a), step(1.5, leaf.z).mul(0.7));
  }
  m.colorNode = sheen ? mix(own, color(kind === 'palm' ? PALE : 0xd2d5c8), turn.mul(SHEEN)) : own;
  return m;
}

// --- the levels of detail ----------------------------------------------------------------------------------------------
interface Level {
  geometry: BufferGeometry;
  /** the cell states this level draws (0 far, 1 mid, 2 near) */
  states: number[];
  /** dynamic levels: how many instances it can hold */
  capacity: number;
  material: Material;
  shadow?: boolean;
}
interface Kind {
  name: string;
  levels: Level[];
  /** instances: 4x4 matrices into the world, their cells, and per-instance attributes */
  matrices: number[];
  cells: number[];
  attrs: Record<string, { size: number; data: number[] }>;
  /** metres a moving thing may reach beyond its box at rest (for the static level's bounds) */
  grow?: number;
}
interface Placed {
  level: Level;
  mesh: InstancedMesh;
  dynamic: boolean;
  buffers: InstancedInterleavedBuffer[];
}
interface Sorted {
  kind: Kind;
  n: number;
  start: Int32Array;
  len: Int32Array;
  matrices: Float32Array;
  attrs: { name: string; size: number; data: Float32Array }[];
  placed: Placed[];
}

export interface CrowdInfo {
  people: number;
  seats: number;
  seated: number;
  emptySeats: number;
  standing: number;
  clergy: number;
  palms: number;
  olives: number;
  hats: number;
  cells: number;
  wind: WindNow;
  sheen: boolean;
  /** triangles of one instance at each level (filled when the people have loaded) */
  triangles: Record<string, number[]>;
  buildMs: number;
  /** the people's file (people.ts) has loaded and the crowd is placed; rejects if it could not */
  ready: Promise<void>;
  /** bytes of people.bin */
  peopleBytes: number;
  /** the cells at each level now, and instances drawn at each */
  census: () => { far: number; mid: number; near: number; drawn: Record<string, number[]> };
  procession: ProcessionInfo;
  /** the camera as it stands (for holding a view still as a free vantage: the orbit's drift stops) */
  pose: () => { position: number[]; target: number[]; fov: number };
}

/** Adds the probe's crowd (and its procession, probe-procession.ts) to the island. The people arrive with their file
 *  (people.ts); `ready` says when. */
export function addCrowd(ctx: IslandContext, hour: string, utc: string): CrowdInfo {
  const t0 = performance.now();
  const q = ctx.query;
  const people = Math.max(0, Math.min(60000, Number(q.get('people') ?? PEOPLE) || 0));
  const sheen = q.get('sheen') !== '0';
  const wind = windAt(utc);
  const [dwx, , dwz] = bearingToWorld(wind.from + 180, 0, UP_BEARING);
  const down: [number, number] = [dwx, dwz];
  const plan = layout(people);
  const procession = addProcession(ctx, hour);
  const census = { far: 0, mid: 0, near: 0, drawn: {} as Record<string, number[]> };
  const info: CrowdInfo = {
    people: plan.seated + plan.standing + plan.clergy,
    seats: plan.seats,
    seated: plan.seated,
    emptySeats: plan.seats - plan.seated,
    standing: plan.standing,
    clergy: plan.clergy,
    palms: 0,
    olives: 0,
    hats: 0,
    cells: 0,
    wind,
    sheen,
    triangles: {},
    buildMs: 0,
    ready: Promise.resolve(),
    peopleBytes: 0,
    census: () => census,
    procession,
    pose: () => {
      const c = ctx.camera;
      const d = c.getWorldDirection(new Vector3());
      return { position: c.position.toArray(), target: c.position.clone().addScaledVector(d, 300).toArray(), fov: c.fov };
    },
  };
  info.ready = loadPeople().then((lib) => {
    Object.assign(info, place(ctx, lib, plan, wind, down, sheen));
    info.peopleBytes = lib.bytes;
    info.buildMs = Math.round(performance.now() - t0);
  });
  info.ready.catch((e) => console.warn('holy-cities crowd: people.bin did not load', e));
  return info;
}

/** The crowd's meshes, from the people's file and the layout; every frame after, each cell's level from the camera. */
function place(ctx: IslandContext, lib: People, plan: ReturnType<typeof layout>, wind: WindNow, down: [number, number], sheen: boolean): Partial<CrowdInfo> {
  const q = ctx.query;
  // the cells, from every instance's place
  const NX = Math.ceil((SLAB.s1 - SLAB.s0) / CELL);
  const keyOf = (x: number, z: number) => Math.floor((x + (SLAB.s1 - SLAB.s0) / 2) / CELL) + NX * Math.floor((z + (SLAB.a1 - SLAB.a0) / 2) / CELL);
  const cellIndex = new Map<number, number>();
  const cellBox: { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number }[] = [];
  const cellOf = (x: number, y: number, z: number): number => {
    const key = keyOf(x, z);
    let i = cellIndex.get(key);
    if (i === undefined) {
      i = cellBox.length;
      cellIndex.set(key, i);
      const ix = key % NX, iz = Math.floor(key / NX);
      const x0 = ix * CELL - (SLAB.s1 - SLAB.s0) / 2, z0 = iz * CELL - (SLAB.a1 - SLAB.a0) / 2;
      cellBox.push({ x0, x1: x0 + CELL, z0, z1: z0 + CELL, y0: y, y1: y + 3 });
    }
    const b = cellBox[i];
    b.y0 = Math.min(b.y0, y);
    b.y1 = Math.max(b.y1, y + 3);
    return i;
  };

  const rand = rng(77);
  const chairG = { near: geometryOf(chair('near')), far: geometryOf(chair('far')) };
  const hatG = { 1: { near: geometryOf(hat(1, 'near')), mid: geometryOf(hat(1, 'mid')) }, 2: { near: geometryOf(hat(2, 'near')), mid: geometryOf(hat(2, 'mid')) } };
  const frond = heldFrond();
  const olive = oliveLevels();

  // one value a cell (the slab holds at most 11 by 23 of them)
  const cellState = uniformArray(new Array(Math.ceil((SLAB.s1 - SLAB.s0) / CELL) * Math.ceil((SLAB.a1 - SLAB.a0) / CELL)).fill(0), 'float');
  const figFar = figureMaterial(cellState, 0, true);
  const figDynamic = figureMaterial(null);
  const chairStatic = chairMaterial(cellState, 2);
  const chairDynamic = chairMaterial(null);
  const palmStatic = frondMaterial('palm', wind, down, sheen, cellState, 1, true);
  const palmDynamic = frondMaterial('palm', wind, down, sheen, null);
  const oliveStatic = frondMaterial('olive', wind, down, sheen, cellState, 2);
  const oliveDynamic = frondMaterial('olive', wind, down, sheen, null);

  const kind = (name: string, levels: Level[], attrs: Record<string, number>, grow = 0): Kind => ({
    name,
    levels,
    matrices: [],
    cells: [],
    attrs: Object.fromEntries(Object.entries(attrs).map(([k, size]) => [k, { size, data: [] as number[] }])),
    grow,
  });
  const FIG = { coat: 4, legs: 4, inner: 4, extra: 4 };
  // far: one shape a pose for everyone in it; mid and near: each figure its own (capacity: a share of its people)
  const farKinds = Object.fromEntries(POSES.map((p) => [p, kind(`far-${p}`, [{ geometry: lib.far[p], states: [0], capacity: 0, material: figFar, shadow: true }], FIG)])) as Record<Pose, Kind>;
  const figKinds = lib.figures.map((f) => kind(f.name, [
    { geometry: f.mid, states: [1, 2], capacity: -1, material: figDynamic },
    { geometry: f.near, states: [3], capacity: -0.4, material: figDynamic },
  ], FIG));
  const kinds = {
    ...Object.fromEntries(POSES.map((p) => [`far-${p}`, farKinds[p]])),
    ...Object.fromEntries(figKinds.map((k) => [k.name, k])),
    chairs: kind('chairs', [
      { geometry: chairG.far, states: [0, 1, 2], capacity: 0, material: chairStatic, shadow: true },
      { geometry: chairG.near, states: [3], capacity: -0.4, material: chairDynamic },
    ], {}),
    cap: kind('cap', [
      { geometry: hatG[1].mid, states: [1, 2], capacity: -1, material: figDynamic },
      { geometry: hatG[1].near, states: [3], capacity: -0.5, material: figDynamic },
    ], FIG),
    sunhat: kind('sunhat', [
      { geometry: hatG[2].mid, states: [1, 2], capacity: -1, material: figDynamic },
      { geometry: hatG[2].near, states: [3], capacity: -0.5, material: figDynamic },
    ], FIG),
    palms: kind('palms', [
      { geometry: frond.far, states: [0, 1], capacity: 0, material: palmStatic },
      { geometry: frond.mid, states: [2], capacity: -1, material: palmDynamic },
      { geometry: frond.near, states: [3], capacity: -0.4, material: palmDynamic },
    ], { foot: 4, kin: 4 }, 2),
    olives: kind('olives', [
      { geometry: olive.far, states: [0, 1, 2], capacity: 0, material: oliveStatic },
      { geometry: olive.near, states: [3], capacity: -0.4, material: oliveDynamic },
    ], { foot: 4, kin: 4 }, 1),
  };
  const figIndex = new Map(lib.figures.map((f, i) => [`${f.body}-${f.pose}`, i]));

  // how many people stand within a metre of each (the press that shades the lower body)
  const near = new Map<number, number>();
  const key2 = (a: number, s: number) => Math.floor(a) * 4096 + Math.floor(s + 2048);
  for (const w of plan.who) if (w.pose !== 2) near.set(key2(w.a, w.s), (near.get(key2(w.a, w.s)) ?? 0) + 1);
  const press = (w: Who) => {
    let n = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) n += near.get(key2(w.a + i, w.s + j)) ?? 0;
    return Math.min(1, Math.max(0, (n - 1) / 9));
  };

  const M = new Matrix4(), F = new Matrix4(), R2 = new Matrix4(), P = new Vector3(), S = new Vector3();
  const D = new Vector3(), Y = new Vector3(0, 1, 0), Qt = new Quaternion(), Xa = new Vector3(), Ya = new Vector3(), Za = new Vector3();
  const col = new Color();
  const push = (k: Kind, m: Matrix4, cell: number, attrs: Record<string, number[]>) => {
    k.matrices.push(...m.elements);
    k.cells.push(cell);
    for (const [name, v] of Object.entries(attrs)) k.attrs[name].data.push(...v);
  };
  const rgb = (hex: number): [number, number, number] => {
    col.setHex(hex);
    return [col.r, col.g, col.b];
  };
  let palms = 0, olives = 0, hats = 0;
  for (const w of plan.who) {
    const x = wx(w.s), z = wz(w.a);
    const cell = cellOf(x, w.y, z);
    M.makeRotationY(w.yaw).scale(S.setScalar(w.scale)).setPosition(x, w.y, z);
    // every seat has its chair, taken or not
    if (w.pose !== 0) push(kinds.chairs, M, cell, {});
    if (w.pose === 2) continue;
    const pose: Pose = w.pose === 0 ? (w.holds === 1 ? 'palm' : w.holds === 2 ? 'olive' : 'rest') : w.holds === 1 && w.fold ? 'fold' : 'seated';
    const fi = figIndex.get(`${BODIES[w.body]}-${pose}`) ?? figIndex.get(`man-${pose}`)!;
    const f = lib.figures[fi];
    const look = {
      coat: [...rgb(w.coat), w.hair],
      legs: [...rgb(w.legs), w.skin],
      inner: [...rgb(w.shirt), w.flags],
      extra: [...(w.hat ? rgb(w.hat) : [0, 0, 0]), press(w)],
    };
    push(figKinds[fi], M, cell, look);
    push(farKinds[pose], M, cell, look);
    if (w.hat && w.hatKind) {
      Za.fromArray(f.fwd);
      Ya.fromArray(f.up);
      Xa.crossVectors(Ya, Za).normalize();
      Za.crossVectors(Xa, Ya);
      F.copy(M).multiply(R2.makeBasis(Xa, Ya, Za).setPosition(f.crown[0], f.crown[1], f.crown[2]));
      push(w.hatKind === 1 ? kinds.cap : kinds.sunhat, F, cell, { coat: [...rgb(w.hat), 0], legs: [0, 0, 0, 0], inner: [0, 0, 0, 0], extra: [0, 0, 0, 0] });
      hats++;
    }
    if (w.holds && f.hand && f.dir) {
      // in the figure's hand (people.ts anchors), leaving it its own way: a frond turned about its rachis at random
      const palm = w.holds === 1;
      const len = palm ? 1.0 + 0.6 * rand() : OLIVE_LENGTH * (0.8 + 0.4 * rand());
      D.fromArray(f.dir).add(S.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(palm ? 0.35 : 0.5)).normalize();
      Qt.setFromUnitVectors(Y, D);
      F.copy(M).multiply(R2.makeTranslation(f.hand[0], f.hand[1], f.hand[2])).multiply(R2.makeRotationFromQuaternion(Qt)).multiply(R2.makeRotationY((rand() - 0.5) * 2.6));
      F.scale(S.setScalar(len / (palm ? frond.length : OLIVE_LENGTH)));
      P.set(f.hand[0], f.hand[1], f.hand[2]).applyMatrix4(M);
      push(palm ? kinds.palms : kinds.olives, F, cell, { foot: [P.x, P.y, P.z, len], kin: [rand(), (0.8 + 0.45 * rand()) * (palm ? 1 : 1.6), 0, 0] });
      if (palm) palms++;
      else olives++;
    }
  }
  const nCells = cellBox.length;

  // sort each kind's instances by cell and make its meshes
  const sorted: Sorted[] = Object.values(kinds).map((k) => {
    const n = k.cells.length;
    const len = new Int32Array(nCells), start = new Int32Array(nCells);
    for (const c of k.cells) len[c]++;
    for (let c = 1; c < nCells; c++) start[c] = start[c - 1] + len[c - 1];
    const fill = Int32Array.from(start);
    const order = new Int32Array(n);
    k.cells.forEach((c, i) => (order[fill[c]++] = i));
    const matrices = new Float32Array(n * 16);
    for (let j = 0; j < n; j++) matrices.set(k.matrices.slice(order[j] * 16, order[j] * 16 + 16), j * 16);
    // the per-instance attributes interleaved in one buffer (WebGPU allows eight vertex buffers a draw)
    const layoutA = Object.entries(k.attrs).map(([name, { size }]) => ({ name, size }));
    const stride = layoutA.reduce((t, a) => t + a.size, 0);
    const packed = new Float32Array(n * stride);
    let off = 0;
    for (const { size, data } of Object.values(k.attrs)) {
      for (let j = 0; j < n; j++) for (let e = 0; e < size; e++) packed[j * stride + off + e] = data[order[j] * size + e];
      off += size;
    }
    const attrs = stride ? [{ name: 'look', size: stride, data: packed }] : [];
    const cellAttr = new Float32Array(n);
    for (let j = 0; j < n; j++) cellAttr[j] = k.cells[order[j]];
    const placed: Placed[] = k.levels.map((level) => {
      const dynamic = !level.states.includes(0);
      // a negative capacity is a share of the kind's instances
      if (dynamic && level.capacity < 0) level.capacity = Math.ceil(n * -level.capacity) + 32;
      const cap = dynamic ? level.capacity : n;
      const g = level.geometry.clone();
      const mesh = new InstancedMesh(g, level.material, Math.max(1, cap));
      const buffers: InstancedInterleavedBuffer[] = [];
      for (const a of attrs) {
        const b = new InstancedInterleavedBuffer(dynamic ? new Float32Array(Math.max(1, cap) * a.size) : a.data, a.size, 1);
        if (dynamic) b.setUsage(DynamicDrawUsage);
        let o = 0;
        for (const l of layoutA) {
          g.setAttribute(l.name, new InterleavedBufferAttribute(b, l.size, o));
          o += l.size;
        }
        buffers.push(b);
      }
      if (dynamic) {
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.count = 0;
        mesh.visible = false;
        mesh.frustumCulled = false;
      } else {
        g.setAttribute('cell', new InstancedBufferAttribute(cellAttr, 1));
        mesh.instanceMatrix.array.set(matrices);
        mesh.instanceMatrix.needsUpdate = true;
        mesh.count = n;
        mesh.computeBoundingSphere();
        if (mesh.boundingSphere) mesh.boundingSphere.radius += k.grow ?? 0;
        mesh.visible = n > 0;
      }
      mesh.name = `crowd.${k.name}.${level.states.join('')}`;
      mesh.castShadow = !!level.shadow;
      mesh.receiveShadow = true;
      mesh.renderOrder = ctx.order.ground;
      ctx.world.add(mesh);
      return { level, mesh, dynamic, buffers };
    });
    return { kind: k, n, start, len, matrices, attrs, placed };
  });

  // every frame: each cell's level from the camera, and the nearer levels refilled when any cell's level changes
  const state = new Int8Array(nCells);
  const next = new Int8Array(nCells);
  const dist = new Float32Array(nCells);
  const inv = new Matrix4();
  const v = new Vector3();
  const byDistance = Array.from({ length: nCells }, (_, i) => i);
  const lodOverride = q.get('lod');
  const refill = () => {
    for (const s of sorted)
      for (const p of s.placed) {
        if (!p.dynamic) continue;
        let n = 0;
        const cap = p.level.capacity;
        const arr = p.mesh.instanceMatrix.array as Float32Array;
        for (const c of byDistance) {
          if (!p.level.states.includes(state[c])) continue;
          const len = s.len[c];
          if (!len) continue;
          if (n + len > cap) continue;
          const from = s.start[c];
          arr.set(s.matrices.subarray(from * 16, (from + len) * 16), n * 16);
          s.attrs.forEach((a, k) => (p.buffers[k].array as Float32Array).set(a.data.subarray(from * a.size, (from + len) * a.size), n * a.size));
          n += len;
        }
        p.mesh.count = n;
        p.mesh.visible = n > 0;
        p.mesh.instanceMatrix.clearUpdateRanges();
        p.mesh.instanceMatrix.addUpdateRange(0, Math.max(16, n * 16));
        p.mesh.instanceMatrix.needsUpdate = true;
        p.buffers.forEach((b) => {
          b.clearUpdateRanges();
          b.addUpdateRange(0, Math.max(b.stride, n * b.stride));
          b.needsUpdate = true;
        });
      }
  };
  const assign = () => {
    const cam = ctx.camera;
    cam.updateMatrixWorld();
    inv.copy(cam.matrixWorld).invert();
    const tanV = Math.tan((cam.fov * Math.PI) / 360), tanH = tanV * cam.aspect;
    const kV = Math.sqrt(1 + tanV * tanV), kH = Math.sqrt(1 + tanH * tanH);
    const p = cam.position;
    for (let c = 0; c < nCells; c++) {
      const b = cellBox[c];
      const dx = Math.max(b.x0 - p.x, 0, p.x - b.x1), dy = Math.max(b.y0 - p.y, 0, p.y - b.y1), dz = Math.max(b.z0 - p.z, 0, p.z - b.z1);
      dist[c] = Math.hypot(dx, dy, dz);
      v.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2).applyMatrix4(inv);
      const r = Math.hypot(CELL / 2, CELL / 2, (b.y1 - b.y0) / 2);
      const d = -v.z;
      const seen = d > -r && Math.abs(v.x) <= d * tanH + r * kH && Math.abs(v.y) <= d * tanV + r * kV;
      next[c] = lodOverride === 'far' || !seen ? 0 : lodOverride === 'near' ? 3 : dist[c] < NEAR ? 3 : dist[c] < FROND_MID ? 2 : dist[c] < MID ? 1 : 0;
    }
    byDistance.sort((a, b) => dist[a] - dist[b]);
    // keep each nearer level within its meshes' capacity: what does not fit goes a level out
    const used = sorted.map((s) => s.placed.map(() => 0));
    for (const c of byDistance) {
      for (let lv = next[c]; lv > 0; lv--) {
        let fits = true;
        sorted.forEach((s, i) => s.placed.forEach((p, j) => {
          if (p.dynamic && p.level.states.includes(lv) && used[i][j] + s.len[c] > p.level.capacity) fits = false;
        }));
        if (fits) {
          sorted.forEach((s, i) => s.placed.forEach((p, j) => {
            if (p.dynamic && p.level.states.includes(lv)) used[i][j] += s.len[c];
          }));
          break;
        }
        next[c] = lv - 1;
      }
    }
    let changed = false;
    for (let c = 0; c < nCells; c++) {
      if (next[c] !== state[c]) changed = true;
      state[c] = next[c];
      (cellState.array as number[])[c] = state[c];
    }
    if (changed) refill();
  };
  assign();
  ctx.onFrame(assign);


  const tris = (g: BufferGeometry) => (g.index ? g.index.count / 3 : 0);
  return {
    palms,
    olives,
    hats,
    cells: nCells,
    triangles: Object.fromEntries(Object.values(kinds).map((k) => [k.name, k.levels.map((l) => tris(l.geometry))])),
    census: () => {
      const n = [0, 0, 0, 0];
      for (let c = 0; c < nCells; c++) n[state[c]]++;
      return {
        far: n[0],
        mid: n[1] + n[2],
        near: n[3],
        drawn: Object.fromEntries(sorted.map((s) => [s.kind.name, s.placed.map((p) => (p.dynamic ? p.mesh.count : s.n))])),
      };
    },
  };
}
