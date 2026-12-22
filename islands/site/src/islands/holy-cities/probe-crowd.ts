// PROBE (behind the address's ?probe=crowd; def.ts mounts it only then). Not the build: a question put to real GPU
// frames, whether the Palm Sunday crowd can be the island's living surface the way the sea is Australia's.
//
// WHAT IT IS
//   The square on Palm Sunday, 13 April 2025, as Jack's frames have it (rome-first-20250413-001 to -010, and the
//   square from the dome the next day, rome-first-20250414-004): sectors of dark grey plastic chairs in the straight
//   square and the oval's western half, rows facing the basilica, aisles between sectors and a clear aisle on the
//   axis; the standing crowd in the oval's eastern half, dense against the seats and thinning toward the mouth; the
//   ring inside the obelisk's bollards kept clear; on the sagrato at 09:12, his -001's own: guests in dark coats on red
//   chairs facing the axis, a row of priests in black with red sashes before the altar, men in dark suits standing
//   (SAGRATO_PEOPLE; ?people= scales the standing crowd to a total). Most hold an olive sprig, a few a palm frond
//   (THE BRANCHES); they move by fronds.ts's wind model in the hour's wind and its gust field, and answer a click's
//   front (wind.ts).
//   The procession and the altar's canopy are probe-procession.ts.
//
// HOW IT IS DRAWN
//   Each kind of thing (a standing figure, a seated figure in its chair, an empty chair, a hat, a palm, an olive) is
//   one instanced mesh per level of detail. The square is cut into CELL-metre cells; on every frame the camera has
//   moved each cell is given a level by its distance from the camera: near inside NEAR, mid inside MID, low inside
//   LOW, far inside DISTANT, distant beyond, or none out of view (UNSEEN). The distant level of the people, and the
//   farthest of the chairs, the palms and the olives (which reach over several levels), are static: the cells split
//   into eight chunks of about 5,000 people (CHUNKS), each a mesh of every instance of its cells that drops
//   (collapses to a point) those of cells at other levels, and left out while none of its cells is in view at its
//   levels. Every other level is refilled from its cells, nearest first, with only the instances whose sphere
//   (CULL_Y, CULL_R) is in view, and sent only when that list changes; the light levels (EXACT_TRIS) are gathered with
//   a slack round the view (SLACK), so a turning camera gathers them every dozen frames, not every frame. So the first
//   view is a few dozen draw calls, and nothing is sent while the camera stands still. The meshes are plain meshes of instanced geometry with the
//   crowd's own instancing (crowdInstance), so they share one build a material; every level is drawn, empty, in the
//   engine's unseen first frame (the island holds its reveal for the people's file), so nothing is built or compiled
//   on first sight; a refilled level's buffer starts at FIRST_SLOTS and grows.
//   THE COST (b1, October 8, round three): three r186 sends a buffer of DynamicDrawUsage whole on every frame, and an
//   instanced mesh of 1,024 instances or fewer as a uniform buffer on every frame; neither is used here. At 40 m over
//   the seats this took the crowd from 6.0 M triangles and 28 MB sent a frame to 1.8 M and about 0.1 MB, with no
//   pixel changed (holy-cities-log.md).
//   THE PEOPLE are MakeHuman figures from people.bin (people.ts; pipeline/holy_cities_people.py): eight bodies, men and
//   women of about 22 to 72, in six poses (at rest with a sprig low, a sprig at the chest, a palm held up, a phone held
//   up to film, seated, seated folding a palm), dressed by garment shells and coloured per person here from his frames
//   -006 and -009 (people.ts, by area); caps, sun hats, hoods, backpacks and shoulder bags are their own meshes on the
//   figure's anchors. Four levels: near (under NEAR) about 1,500 triangles, mid (to MID) 400, low (to LOW) 150, far one
//   shape a pose of tens. Each figure's pose is baked into its geometry (three applies the instance matrix before a
//   material's positionNode), with three motions as offsets per vertex that `moves` plays per person: the head turning
//   and the weight shifting on a slow rhythm of the person's own (rates that share no period, so neighbours never move
//   in step), the branch lifted now and then, and the branch (or phone, or open hand) raised overhead as the
//   procession passes beside them (WAVE): the head of the column read from probe-procession.ts's clock along its route
//   (ROUTE, its constants copied), each person by the place along the route nearest to them, raised from just before
//   the head reaches them until the tail has gone by, and lowered once the column has stood at the altar a while.
//   ?wave=0 keeps everyone's branch down as the column passes (for comparison). The crowd appears when the file has
//   loaded (`ready`).
//   THE BRANCHES (the references file, Part 1): 200,000 olive sprigs were given out and 150 palms, and his frames show
//   few tall palms (a handful in -009, a group near the front in -006). So most people hold an olive sprig (about 0.3
//   to 0.5 m, grey-green above and silver-white below, at the chest, low at the side or raised); palm fronds are a few
//   percent, in groups (PALM_GROUPS).
//   The palm frond is people.ts's, at its true size (frame -005: about 1.2 m, leaflets to about 0.3 m): it reads by its
//   two faces (dark above, pale below, the end yellowed, as in his frame -006), not by being drawn wider. It is held in
//   the figure's own hand at the anchor the pipeline wrote, leaving it the pose's way.
//   Its motion is fronds.ts's vertex-stage model, copied (fronds.ts does not export it): the lean with the square of
//   the local speed between the record's mean and its gust by a noise field carried downwind, each frond's own swing,
//   the leaflets' shiver (scaled to the frond's length), the clicks' fronts. The pivot is the hand, not the ground.
//   SHEEN (?sheen=0 leaves it off): what the gust does to a branch's colour. As it is pushed past its lean in the mean
//   wind its leaves turn and show their paler side: an olive's silver-white undersides leaf by leaf (each its own
//   threshold), a frond's leaflets as a mix toward a pale grey-green, by how far the bend is past that lean.
//
// WHAT IS FROM WHERE
//   The clothes' colours: people.ts (k-means and named garments of his frames -009 and -006, where each is said there). The chairs, the rows facing the basilica and the sectors: -20250414-004 (the square from the
//   dome) and -009. The olive sprigs: -010. Places: levels.ts (groundY), the oval (published.ts OVAL, Serlio's figure
//   as levels.ts draws it), the corridors' inner faces (basilica-front.ts, the map's outlines), the bollards and
//   lamps (square-map.ts), the fountains (square.ts).
// ESTIMATED (all of it a guess unless named above): the chair's proportions; the shares of bodies, poses, phones, hats, hoods, bags,
//   sunglasses and long coats; the standing crowd's spacing (HEX) and density (EAST, WEST); the motions' rates; the seat pitch
//   (0.56 m), the row pitch (0.95 m), sectors of 16 by 12 with 2.4 and 3 m aisles; the share of seats taken (SEAT_TAKEN); who holds what; the frond's length when held (1.0 to 1.6 m) and how it is held;
//   the sheen's colour and strength; the clear ring (inside the bollards, 27.5 m) and the aisles.
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Frustum,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh as ThreeMesh,
  MeshStandardNodeMaterial,
  Quaternion,
  Vector3,
  type Camera,
  type Material,
} from 'three/webgpu';
import {
  abs,
  Fn,
  fract,
  attribute,
  clamp,
  color,
  cos,
  cross,
  dot,
  exp,
  float,
  floor,
  frontFacing,
  int,
  length,
  mat4,
  max,
  min,
  mix,
  mx_noise_float,
  normalLocal,
  positionLocal,
  pow,
  select,
  sin,
  smoothstep,
  step,
  transformNormal,
  uniform,
  uniformArray,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { windAt, type WindNow } from '../../pages/photography/holy-cities/_palms-wind';
import { bearingToWorld } from '../sun';
import type { IslandContext, TslNode } from '../types';
import { AXIS_BEARING, AXIS_S, SLAB, site } from './frame';
import { buildFronds } from './fronds';
import { Mesh, box, lathe, type V3 } from './geom';
import { PLATFORM, groundY, standY } from './levels';
import { ALTAR_A, ALTAR_CAMCORDER, DAIS, DEEP_BLOCKS, GUEST_PITCH, SINGERS, SINGERS_AT, STEPS_CAMERAS, TV_CAMERAS, camcorderPlace, crowdClear, guestSeats, roofSeats } from './square-dress';
import { OVAL } from './published';
import { FOUNTAINS } from './square';
import { MAP_BOLLARDS, MAP_LAMPS } from './square-map';
import { FRONT, GUSTS, windClicks, windTime } from './wind';
import { addProcession, type ProcessionInfo } from './probe-procession';
import { MASS_MEN, addMass, type MassInfo } from './mass';
import { BAGS, BODIES, COATS, HATS, LEGS, POSES, SHIRTS, distantFigure, heldFrond, loadPeople, type Figure, type People, type Pose } from './people';

/** How many people: no fixed number. The seats are taken at SEAT_TAKEN and the standing crowd is as dense as its
 *  places allow (HEX, EAST, WEST); the total lands between the day's two counts (AP and LaPresse: more than 20,000;
 *  Vatican News: about 40,000) and `info.people` says it. ?people= scales the standing crowd to that total. */
const SEAT_TAKEN = 0.9;
/** Levels of detail: metres from the camera to a cell's nearest point. */
const NEAR = 18;
const MID = 50;
const LOW = 110;
/** Beyond this the people are the distant level (people.ts distantFigure), a few pixels tall. */
const DISTANT = 260;
/** THE DETAIL RUNGS (governor.ts): every level's distance above (NEAR, MID, LOW, DISTANT) times this at the governor's
 *  detail rung 0, 1 and 2, eased there at REACH_RATE a second (the levels' chooser picks the cells up as it goes). */
const REACH = [1, 1.5, 2];
const REACH_RATE = 1;
/** The spread of a cell's hand-over distances: each cell's distances are scaled by its own factor in 1 +- HANDOVER
 *  (?handover=0: every cell at the distances above, as before). */
const HANDOVER = 0.25;
/** The culling sphere of an instance on a dynamic level: its centre CULL_Y metres above the instance's origin, its
 *  radius CULL_R (a frond held up reaches about 3.3 m, a figure's raised arm 2.3 m). */
const CULL_Y = 1.2, CULL_R = 2.5;
/** A cell's state when it is out of view: no level draws it. */
const UNSEEN = 5;
/** The slack a gather of the view leaves (b4, round three): cells and instances are kept that would come into view
 *  if the camera turned up to TURN radians or moved up to MOVE metres from where they were gathered, and nothing is
 *  gathered again until it has (or a cell's level by distance changes, or the lens). A drifting or slowly turned
 *  camera then gathers every dozen frames, not every frame (the gather was 1 to 1.5 ms of the CPU a frame at 40 m).
 *  What is drawn in view is what a gather on every frame would draw: the extra are outside the window. */
const SLACK = { turn: (0.75 * Math.PI) / 180, move: 0.3 } as const;
/** A dynamic level whose figure has more triangles than this (the near people) is culled exactly on every frame the
 *  camera moves, as before: its instances are few and near the window's bottom edge, where the slack's extra would cost
 *  the GPU more than the gather costs the CPU. */
const EXACT_TRIS = 1000;
/** The static levels' chunks: the cells halved this many times. */
const CHUNKS = 3;
/** The instances a refilled level's buffer holds at first (it grows by powers of two). */
const FIRST_SLOTS = 256;
/** The fewest instance slots a crowd mesh is given (65536 / 64 + 1; see where it is used). */
const INSTANCED_ATTRIBUTE = 1025;
/** The cells' side, metres (small enough that a cell's nearest point says how near its people are). */
const CELL = 12;
/** fronds.ts LEAN (not exported there): the turn at a frond's tip for a wind speed, and its own swing. */
const LEAN = { max: 0.5, v0: 6, tremble: 0.012 } as const;
/** The gust's paler side: how far toward PALE at full turn. */
const SHEEN = 0.62;
/** The frond's pale side: the highlight of the frond in Jack's frame -002 (k-means, #afbda0), a little lighter. */
const PALE = 0xb8c4a5;
/** An olive leaf's underside, the silver the gust turns up (his frame -010's heaped sprigs, the leaves' backs). */
const SILVER = 0xd3d7ca;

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
  if (a > -2.5 || Math.abs(s - AXIS_S) < AISLE) return false;
  const oval = inOval(a, s, MARGIN) && Math.hypot(a, s) > RING && awayFromFountains(a, s);
  // the straight square from the foot of the steps (levels.ts PLATFORM.east, surveyed) to the oval
  const retta = a <= -79 && a >= PLATFORM.east + 1 && s > northFace(a) + 3 && s < southFace(a) - 3;
  return (oval || retta) && clear(a, s, 0.4) && awayFromJack(a, s);
}
/** The standing crowd: a jittered hexagonal lattice HEX metres apart (about three people a square metre where every
 *  place is kept: shoulder to shoulder, as his -009 has them by the seats and the fountains), each place kept by the
 *  density there. East of the seats (the oval's eastern half) it is full against the seats and the ring and thins
 *  toward the mouth (EAST); west of the obelisk, where the seats leave room, a few stand in the aisles between sectors
 *  and along their edges, more on open ground (WEST); everywhere a noise breaks the edges into stragglers. */
const HEX = 0.57;
const EAST = (a: number) => (a < 22 ? 1 : 0.08 + 0.92 * Math.exp(-(a - 22) / 14));
const WEST = { aisle: 0.08, open: 0.5, apart: 1.6 } as const;
/** How near the oval's edge anyone stands (the colonnade's foot), and the band over which the crowd thins to it. */
const STAND_EDGE = 1.8, STAND_FADE = 3.0;
/** Groups carrying palms (his -006: a group near the front of the standing crowd; -009: a handful), as centres
 *  (metres along the axis, metres south) and radii; inside a group about a third hold a palm, elsewhere one in a
 *  hundred and fifty. */
const PALM_GROUPS: [number, number, number][] = [[4, -14, 5], [9, 22, 4], [2, 41, 4.5], [18, -36, 3.5], [-12, -58, 3], [-40, 30, 3], [-95, -20, 3], [26, 8, 4], [-60, 70, 3.5], [11, -64, 3]];
/** The procession's route as probe-procession.ts lays it (its constants, copied): the column waits on the axis east of
 *  the obelisk back to 64 m, rounds the obelisk 13.5 m out on its north side, and walks up the axis to the altar's foot
 *  at -142.9 m, at 1 m/s on its own clock ((30 + t) mod 200 s), 49 ranks 1.6 m apart behind its head. Metres of its
 *  first file's path: the head starts at ROUTE.head and stops at ROUTE.end. */
const ROUTE = { from: 64, round: 13.5, head: 92.906, end: 222.306, walk: 1.0, column: 49 * 1.6 } as const;
/** Where along the route a person at (a, s) sees the column go by, and how far from it they are. */
function alongRoute(a: number, s: number): [number, number] {
  if (a <= -ROUTE.round) return [ROUTE.head - ROUTE.round - a, Math.abs(s - AXIS_S)];
  if (a >= ROUTE.round) return [ROUTE.from - a, Math.abs(s)];
  if (s < 0) return [ROUTE.from - ROUTE.round + 0.5 + ROUTE.round * Math.atan2(-s, a), Math.abs(Math.hypot(a, s) - ROUTE.round)];
  return [0, 1e4];
}
/** Who answers the procession: those within WAVE.reach metres of its route, nearly all beside the aisle and fewer
 *  further back. */
const WAVE = { reach: 16, near: 3, share: 0.92 } as const;

/** Value noise, -1 to 1, smooth, on a unit lattice. */
function vnoise(x: number, y: number): number {
  const h = (i: number, j: number) => {
    let n = Math.imul(i, 374761393) + Math.imul(j, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1;
  };
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
}

/** The landing before the portico (levels.ts PLATFORM, surveyed in round three): from the top of its flight to the
 *  façade. Heights there are levels.ts standY's. */
export const SAGRATO = { a0: -174.8, a1: -187.3 } as const;
/** Where everyone faces: the altar under its canopy on the sagrato, on the door's axis (square-dress.ts ALTAR_A). */
export const ALTAR: [number, number] = [ALTAR_A, AXIS_S];
/** Where Jack stood for -001 (def.ts descent): his place is kept empty. */
export const JACK: [number, number] = [-110.4, 15.31];
const awayFromJack = (a: number, s: number): boolean => Math.hypot(a - JACK[0], s - JACK[1]) > 1.2;
/** Whether a head `y` (world) at a place between him and the steps would come up into the foot of his frame: its lower
 *  edge looks 1.2 degrees up from a lens 1.8 m over the paving (def.ts descent), and DSC_6834 has nobody in it there. */
const inHisFrame = (a: number, s: number, y: number): boolean => {
  if (a < PLATFORM.east || a > JACK[0]) return false;
  const c = Math.cos(22.53 * (Math.PI / 180)), n = Math.sin(22.53 * (Math.PI / 180));
  const ahead = (JACK[0] - a) * c + (JACK[1] - s) * n, across = (a - JACK[0]) * n - (s - JACK[1]) * c;
  return ahead > 0.4 && Math.abs(across) < 0.4 * ahead + 0.3 && y > 5.05 + 0.0145 * ahead;
};

export interface Who {
  a: number;
  s: number;
  y: number;
  yaw: number;
  scale: number;
  /** 0 standing, 1 seated in a chair, 2 an empty chair */
  pose: 0 | 1 | 2;
  /** the figure's pose (people.ts POSES) */
  stance: Pose;
  coat: number;
  legs: number;
  /** 0 light to 1 dark */
  skin: number;
  /** 0 black, 0.33 brown, 0.66 fair, 1 white; 2 bald */
  hair: number;
  /** 0, or the hat's colour */
  hat: number;
  /** 1 a cap, 2 a sun hat (when `hat`), 3 a hood up (`hat` its colour) */
  hatKind: 0 | 1 | 2 | 3;
  /** BODIES (people.ts), 0 to 7 */
  body: number;
  /** the V at the throat: a shirt, a jumper, a scarf, or the coat zipped */
  shirt: number;
  /** 1 sunglasses, 2 a long coat (its hem over the thighs), 4 a red sash at the waist (a priest's cassock); summed */
  flags: number;
  /** 0 nothing, 1 a backpack, 2 a shoulder bag; `bagColour` */
  bag: 0 | 1 | 2;
  bagColour: number;
  /** 0 nothing, 1 a palm frond, 2 an olive sprig */
  holds: 0 | 1 | 2;
  /** the procession (WAVE): where along its route, how far they raise, the raise they hold by themselves, and the
   *  person's own phase (plus 2 when they hold nothing to lift) */
  wave: [number, number, number, number];
  /** a seat of the stand on the north corridor's roof: square-dress.ts draws the stand's own grey seat, so no chair */
  ownSeat?: boolean;
  /** in the dressing's footprint (square-dress.ts DRESS_CLEAR): left out, its lots drawn (layout) */
  gone?: boolean;
}

/** The bodies' shares (people.ts BODIES: men of about 22, 40, 60, 72, women of about 22, 35, 55, 70). ESTIMATED: a
 *  Palm Sunday crowd with as many over fifty as under. */
const BODY_SHARE = [0.1, 0.15, 0.13, 0.07, 0.1, 0.15, 0.18, 0.12];
const pickIndex = (w: readonly number[], r: number) => {
  let x = r * w.reduce((t, v) => t + v, 0);
  for (let i = 0; i < w.length; i++) if ((x -= w[i]) <= 0) return i;
  return w.length - 1;
};

export function layout(people = 0, seed = 413): { who: Who[]; seats: number; seated: number; standing: number; clergy: number; phones: number } {
  const rand = rng(seed);
  const who: Who[] = [];
  let phones = 0;
  const palmHere = (a: number, s: number) => {
    for (const [ga, gs, r] of PALM_GROUPS) if (Math.hypot(a - ga, s - gs) < r * (0.8 + 0.4 * rand())) return 0.42;
    return 0.016;
  };
  const dress = (w: Pick<Who, 'a' | 's' | 'y' | 'yaw' | 'pose'> & Partial<Who>, white = false): Who => {
    const seated = w.pose !== 0;
    const body = white ? [0, 1, 1, 2, 3][Math.floor(rand() * 5)] : pickIndex(BODY_SHARE, rand());
    const man = body < 4, age = body % 4;
    const coat = white ? ALB : pick(COATS, rand());
    // hair: mostly dark (his -009: dark brown and black, a few fair), greying with age (fewer women: dyed); some of
    // the oldest men bald
    let hair = 0.6 * Math.pow(rand(), 1.7);
    if (age === 2 && rand() < (man ? 0.5 : 0.3)) hair = 0.7 + 0.3 * rand();
    if (age === 3) hair = man ? (rand() < 0.45 ? 2 : 0.7 + 0.3 * rand()) : rand() < 0.6 ? 0.7 + 0.3 * rand() : 0.4 * rand();
    // what they hold: an olive sprig most, a palm in the groups, a phone held up some (standing)
    const palmP = white ? 0 : palmHere(w.a, w.s);
    const r = rand();
    let holds: 0 | 1 | 2 = 0, stance: Pose = seated ? 'seated' : 'rest';
    if (white) holds = 0;
    else if (r < palmP) {
      holds = 1;
      stance = seated ? (rand() < 0.4 ? 'fold' : 'seated') : 'palm';
    } else if (!seated && r < palmP + 0.1) {
      stance = 'phone';
      holds = rand() < 0.6 ? 2 : 0;
      phones++;
    } else if (rand() < 0.8) {
      holds = 2;
      stance = seated ? 'seated' : rand() < 0.55 ? 'olive' : 'rest';
    }
    const hk = rand();
    const hatKind: 0 | 1 | 2 | 3 = white ? 0 : hk < 0.045 ? 1 : hk < 0.065 ? 2 : hk < 0.09 ? 3 : 0;
    const hat = hatKind === 1 ? pick(HATS.cap, rand()) : hatKind === 2 ? pick(HATS.sun, rand()) : hatKind === 3 ? (rand() < 0.6 ? coat : [0x7a7a7e, 0x2b2f38, 0xd8d6d0][Math.floor(rand() * 3)]) : 0;
    const bagR = rand();
    const bag: 0 | 1 | 2 = white || seated ? 0 : bagR < 0.14 ? 1 : bagR < 0.3 ? 2 : 0;
    // the procession: those beside its route raise what they hold as it passes
    const [Lp, dist] = alongRoute(w.a, w.s);
    const answers = !white && dist < WAVE.reach && rand() < WAVE.share * (1 - Math.max(0, Math.min(1, (dist - WAVE.near) / (WAVE.reach - WAVE.near))));
    const base = holds && rand() < 0.045 ? 0.35 + 0.45 * rand() : 0;
    return {
      scale: 0.97 + 0.06 * rand(),
      stance,
      coat,
      legs: white ? ALB : pick(LEGS, rand()),
      skin: Math.pow(rand(), 1.6),
      hair,
      hat,
      hatKind,
      body,
      shirt: white ? ALB : rand() < 0.55 ? coat : pick(SHIRTS, rand()),
      flags: white ? 2 : (rand() < (seated ? 0.16 : 0.24) ? 1 : 0) + (rand() < 0.3 ? 2 : 0),
      bag,
      bagColour: bag ? pick(BAGS, rand()) : 0,
      holds,
      wave: [answers ? Lp : -1e4, answers ? 0.7 + 0.3 * rand() : 0, base, rand() + (holds || stance === 'phone' ? 0 : 2)],
      ...w,
    };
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
            const s = AXIS_S + sg * (s0 + (i + 0.5) * SEAT.pitch);
            if (seatOk(a, s)) seats.push([a, s]);
          }
        }
    }
  }
  let clergy = 0;
  let seated = 0;
  const seatGrid = new Map<number, [number, number][]>();
  for (const [a, s] of seats) {
    const key = Math.floor(a) * 4096 + Math.floor(s + 2048);
    (seatGrid.get(key) ?? seatGrid.set(key, []).get(key)!).push([a, s]);
    const y = groundY(a, s);
    if (rand() < SEAT_TAKEN) {
      who.push(dress({ a, s, y, yaw: Math.PI, pose: 1 }));
      seated++;
    } else who.push(dress({ a, s, y, yaw: Math.PI, pose: 2, holds: 0, hat: 0, hatKind: 0 }));
  }
  /** metres to the nearest seat, up to 3 */
  const seatDist = (a: number, s: number) => {
    let d = 3;
    const ia = Math.floor(a), is = Math.floor(s + 2048);
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) for (const [sa, ss] of seatGrid.get((ia + i) * 4096 + is + j) ?? []) d = Math.min(d, Math.hypot(a - sa, s - ss));
    return d;
  };
  // the standing crowd: the lattice's places, kept by the density there
  const cand: [number, number, number][] = [];
  const rowH = HEX * Math.sqrt(3) / 2;
  for (let row = 0, a = -147.8; a < 80; row++, a += rowH)
    for (let s = -110 + (row % 2) * HEX / 2; s < 110; s += HEX) {
      const ja = a + (rand() - 0.5) * 0.22, js = s + (rand() - 0.5) * 0.22;
      const d = Math.hypot(ja, js);
      const inO = inOval(ja, js, STAND_EDGE);
      // the straight square from the foot of the steps, and the ramps beside the platform (levels.ts)
      const retta = ja <= -79 && ja >= -147.8 && (ja >= PLATFORM.east + 0.8 || Math.abs(js) > PLATFORM.half + 1.5) && js > northFace(ja) + 1.5 && js < southFace(ja) - 1.5;
      if ((!inO && !retta) || d < RING + 0.3 || !awayFromJack(ja, js)) continue;
      if (Math.hypot(ja - FOUNTAINS.maderno[0], js - FOUNTAINS.maderno[1]) < 8.5 || Math.hypot(ja - FOUNTAINS.bernini[0], js - FOUNTAINS.bernini[1]) < 8.5) continue;
      // the procession's aisle: up the axis to the steps, and east of the ring where the column waits
      if (Math.abs(js - (ja < -2.5 ? AXIS_S : 0)) < (ja < -2.5 ? AISLE : 2.4) && ja < 64) continue;
      if (!clear(ja, js, 0.3)) continue;
      let f: number;
      if (ja > -2.5) f = EAST(ja);
      else {
        const sd = seatDist(ja, js);
        if (sd < 0.5) continue;
        f = sd < WEST.apart ? WEST.aisle : WEST.open;
      }
      // thinning to the colonnade's foot, and the noise that breaks every edge
      if (inO && d > 1e-6) f *= Math.min(1, Math.max(0, (ovalEdge(ja / d, js / d) - d - STAND_EDGE) / STAND_FADE));
      f = Math.min(1, Math.max(0, f + 0.42 * vnoise(ja / 6.5, js / 6.5) * (1 - 0.75 * f)));
      if (f > 0.004) cand.push([ja, js, f]);
    }
  const natural = cand.reduce((t, c) => t + c[2], 0);
  const k = people > 0 ? Math.max(0, people - seated - clergy) / Math.max(1, natural) : 1;
  let standing = 0;
  const ax = wx(ALTAR[1]), az = wz(ALTAR[0]);
  for (const [a, s, f] of cand) {
    if (rand() >= Math.min(1, k * f)) continue;
    const x = wx(s), z = wz(a);
    let yaw = Math.atan2(ax - x, az - z) + (rand() - 0.5) * 0.9;
    if (rand() < 0.08) yaw = rand() * 2 * Math.PI;
    who.push(dress({ a, s, y: groundY(a, s), yaw, pose: 0 }));
    standing++;
  }
  // the dressing on the paving, the scaffold, the screens' frames, the olives' planters and the barriers' lines
  // (square-dress.ts DRESS_CLEAR, crowdClear): the seats and the
  // people that fall in it are left out once every lot is drawn (`gone`), not passed over as the lots are drawn, so all
  // the others sit and stand and are dressed as before it (the islands' films hold that crowd: passed over in the draw,
  // the whole square's crowd was dealt again and jumped at the film's hand-over, orchestrator-5's gate, November 6)
  let goneSeats = 0;
  for (const w of who) {
    // (no palm stands up into the foot of his frame from between him and the steps: DSC_6834 has none, and one leaned
    // into the model's last frame; that sitter has a sprig. November 29)
    if (w.holds === 1 && w.a < JACK[0] && Math.hypot(w.a - JACK[0], w.s - JACK[1]) < 30 && Math.abs(Math.atan2(JACK[1] - w.s, JACK[0] - w.a) - 0.399) < 0.4) w.holds = 2;
    if (w.gone || (crowdClear(w.a, w.s, w.pose === 0 ? 0.35 : 0.45) && !(w.pose !== 2 && inHisFrame(w.a, w.s, w.y + (w.pose === 0 ? 1.84 : 1.4) * w.scale + (w.hatKind ? 0.08 : 0))))) continue;
    w.gone = true;
    if (w.pose !== 0) goneSeats++;
    if (w.pose === 1) seated--;
    else if (w.pose === 0) standing--;
  }
  // the guests and the press in the stand on the north corridor's roof (square-dress.ts ROOF_STAND): a sitter in each
  // taken seat, in the stand's own grey seat (square-dress.ts draws every one; no chair of the square's), facing the square (+s is the world's -x: yaw -90 degrees). Last, so the square's crowd
  // draws the same lots as before the stand moved there.
  const roof = roofSeats();
  for (const q of roof) {
    if (!q.taken) continue;
    who.push(dress({ a: q.a, s: q.s, y: q.y, yaw: -Math.PI / 2, pose: 1, ownSeat: true }));
    seated++;
  }
  // a camera operator behind each TV camera (square-dress.ts TV_CAMERAS), facing where it rests aimed: on the scaffold's
  // platform and on the roof's riser (Jack, November 6: "I like the cameraman positions")
  for (const k of TV_CAMERAS) {
    const cx = wx(k.s), cz = wz(k.a), dx = k.rest[0] - cx, dz = k.rest[2] - cz, h = Math.hypot(dx, dz) || 1;
    const px = cx - (dx / h) * 0.62, pz = cz - (dz / h) * 0.62;
    who.push(dress({ a: pz - WORLD_Z0, s: WORLD_X0 - px, y: k.floor, yaw: Math.atan2(dx, dz), pose: 0, stance: 'rest', holds: 0, wave: [-1e4, 0, 0, 2] }));
    standing++;
  }
  // and the camcorder's operator on the dais beyond the altar's north end, filming the chair (his -008: a man in a dark
  // suit; square-dress.ts ALTAR_CAMCORDER draws the camcorder in his hands)
  {
    const C = ALTAR_CAMCORDER, P = camcorderPlace();
    who.push(dress({ a: C.a, s: C.s, y: P.y, yaw: P.yaw, pose: 0, stance: 'phone', holds: 0, body: 1, scale: 1, coat: 0x1d1f24, legs: 0x1d1f24, shirt: 0xe8e8e4, hat: 0, hatKind: 0, flags: 0, bag: 0, bagColour: 0, wave: [-1e4, 0, 0, 2] }));
    standing++;
  }
  // the sagrato's people at 09:12 (SAGRATO_PEOPLE), last, on lots of their own
  const sag = sagratoPeople(seed);
  for (const w of sag.who) who.push(w);
  seated += sag.seated;
  standing += sag.standing;
  clergy += sag.clergy;
  return { who, seats: seats.length - goneSeats + roof.length + sag.seats, seated, standing, clergy, phones };
}

/** THE SAGRATO'S PEOPLE AT 09:12 (November 23, his -001 at 1:1; Jack: "in this photo on the right side, we have people
 *  sitting in chairs, like facing the center"). The camera stands below the sagrato, so every foot there falls on the
 *  steps' edge in his frame and cannot place anyone: each is placed by their height in his frame (his 4096 rendition's
 *  focal length, 5,578 px, a man 1.75 m) along their own ray. ESTIMATED: every depth (about 10 per cent), the faces'
 *  turns, the colours from his frame.
 *  - The guests (square-dress.ts GUEST_BLOCKS, guestSeats): in the seats taken, in dark coats and a few camel, beige
 *    and pale blue ones, older most of them, two bishops in magenta; facing the axis.
 *  - Behind them, and south of the canopy, the rows of square-dress.ts DEEP_BLOCKS (the broadcast, 09:47): guests in dark
 *    coats, and priests in white albs with a red stole at the breast; on the portico's landing the two choirs (SINGERS);
 *    a few men in suits and the cameras' operators at the south seats' front corner. All out of his frame or low behind
 *    its front row of guests.
 *  - Before the altar, a row of ten priests in black cassocks, nine of them with sashes, their backs to him, facing the
 *    altar; and men standing: an usher in tails, men in dark suits and coats, a priest in black; where his frame has
 *    them. Not the crowd's figures but their own (mass.ts, November 29); only counted here. */
const SAGRATO_PEOPLE = {
  coats: [[0x141416, 4], [0x1e2537, 3], [0x2e2f33, 3], [0x5e5f63, 0.8], [0x9a7650, 0.7], [0xc4b394, 0.45], [0x8ea6c4, 0.25]] as const,
  legs: [[0x161618, 5], [0x26272b, 3], [0x3a4459, 2], [0x8a8278, 0.5]] as const,
  /** BODIES' shares among the guests: older, his frame; two bodies only (m60, w55), as each body in each pose is a
   *  draw of its own at every level (November 23: all eight seated and four standing took the frame at his spot from
   *  379 draws to 403, four seated and two standing to 394) */
  bodies: [0, 0, 0.5, 0, 0, 0, 0.5, 0],
  bishop: 0x5c2848,
  stole: 0x9a1420,
} as const;
function sagratoPeople(seed: number): { who: Who[]; seats: number; seated: number; standing: number; clergy: number } {
  const rand = rng(seed + 7), P = SAGRATO_PEOPLE, who: Who[] = [];
  const base = (a: number, s: number): Pick<Who, 'a' | 's' | 'y' | 'hat' | 'hatKind' | 'bag' | 'bagColour' | 'holds' | 'wave'> => ({
    a, s, y: standY(a, s), hat: 0, hatKind: 0, bag: 0, bagColour: 0, holds: 0, wave: [-1e4, 0, 0, rand() + 2],
  });
  // hair: his guests are mixed, dark and brown many of them, some fair women, grey and white, a few bald men
  const greying = (age: number, man: boolean) => {
    const r = rand();
    if (!man) return r < 0.4 ? 0.45 * rand() : r < 0.6 ? 0.5 + 0.16 * rand() : 0.7 + 0.25 * rand();
    if (age >= 2 && r < 0.18) return 2;
    return r < 0.6 ? 0.35 * rand() : 0.7 + 0.3 * rand();
  };
  let seats = 0, seated = 0, standing = 0, clergy = 0;
  for (const q of guestSeats()) {
    seats++;
    if (!q.taken) continue;
    const body = q.bishop ? 2 : pickIndex(P.bodies, rand()), man = body < 4;
    const coat = q.bishop ? P.bishop : pick(P.coats, rand());
    who.push({
      ...base(q.a, q.s), y: q.y, yaw: q.yaw, pose: 1, stance: 'seated', ownSeat: true, scale: 0.97 + 0.06 * rand(), body,
      coat, legs: q.bishop ? P.bishop : pick(P.legs, rand()), shirt: q.bishop ? P.bishop : rand() < 0.5 ? coat : pick(SHIRTS, rand()),
      hair: greying(body % 4, man), skin: 0.3 * Math.pow(rand(), 1.5), flags: (rand() < 0.15 ? 1 : 0) + (q.bishop || rand() < 0.45 ? 2 : 0),
    });
    seated++;
    if (q.bishop) clergy++;
  }
  const sit = (a: number, s: number, y: number, yaw: number, who_: 'guest' | 'priest' | 'singer' | 'surplice', taken: boolean): void => {
    seats++;
    const white = who_ === 'priest' || who_ === 'surplice', body = white ? (rand() < 0.5 ? 1 : 2) : pickIndex(P.bodies, rand());
    const coat = white ? ALB : pick(P.coats, rand());
    who.push({
      ...base(a, s), y, yaw, pose: taken ? 1 : 2, stance: 'seated', scale: 0.97 + 0.06 * rand(), body, coat, legs: white ? ALB : pick(P.legs, rand()),
      shirt: who_ === 'priest' ? P.stole : white ? ALB : rand() < 0.5 ? coat : pick(SHIRTS, rand()), hair: greying(body % 4, body < 4), skin: 0.45 * Math.pow(rand(), 1.5), flags: 2,
    });
    if (taken) seated++;
    if (taken && who_ === 'priest') clergy++;
  };
  const lot = (a: number, s: number): number => { const h = Math.sin(a * 12.9898 + s * 78.233) * 43758.5453; return h - Math.floor(h); };
  for (const B of DEEP_BLOCKS) for (let r = 0; r < B.n; r++) for (const [e, w] of B.runs) for (let a = e; a > w; a -= GUEST_PITCH) {
    const s = B.s0 + B.step * r;
    sit(a, s, standY(a, s), B.side < 0 ? -Math.PI / 2 : Math.PI / 2, B.who, lot(a, s) < B.share);
  }
  // (the man seated behind the white draped table at the left edge of his -001)
  sit(-153.4, 13.6, standY(-153.4, 13.6), 0, 'guest', true);
  for (const G of SINGERS) {
    const A = SINGERS_AT, dir = Math.sign(G.s1 - G.s0), n = Math.floor(Math.abs(G.s1 - G.s0) / A.pitch);
    for (let j = 0; j < A.tiers; j++) for (let i = 0; i < n; i++) {
      const a = A.front - (j + 0.5) * A.tread, s = G.s0 + dir * (i + 0.5) * A.pitch;
      sit(a, s, A.y + A.floor + j * A.rise, 0, G.who, lot(a, s) < G.share);
    }
  }
  // (a man in a surplice beyond the white stand, half behind the canopy's south post: square-dress.ts)
  const stand = (a: number, s: number, yaw: number, o: Partial<Who>): void => {
    who.push({ ...base(a, s), yaw, pose: 0, stance: 'rest', scale: 1, body: 1, coat: 0x15171a, legs: 0x15171a, shirt: 0xe8e8e4, hair: greying(1, true), skin: 0.25 * rand(), flags: 0, ...o });
    standing++;
  };
  stand(-153.9, 4.92, 1.3, { y: DAIS.floor, coat: ALB, shirt: 0x5a1a4a, legs: 0x101012, flags: 2 });
  for (const [a, s, yaw] of [[-139.9, 15.4, 2.4], [-140.4, 16.2, -2.6], [-139.6, 16.9, 3.0], [-139.5, 20.6, 2.8]]) stand(a, s, yaw, {});
  for (const [a, s] of STEPS_CAMERAS) {
    const yaw = Math.atan2(s - AXIS_S, ALTAR_A - a);
    stand(a - 0.62 * Math.cos(yaw), s + 0.62 * Math.sin(yaw), yaw, {});
  }
  // the men of mass.ts: ten priests, and one more among the thirteen standing
  standing += MASS_MEN.priests + MASS_MEN.standing;
  clergy += MASS_MEN.priests + 1;
  return { who, seats, seated, standing, clergy };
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

/** A hood up (origin at the crown, +y the head's up, +z its forward): a shell over the head and down the nape, open
 *  at the face. Part 2 is its colour. */
function hood(lod: 'near' | 'mid'): Mesh {
  const m = new Mesh();
  const nu = lod === 'near' ? 16 : 8, nv = lod === 'near' ? 9 : 5;
  const P = (u: number, v: number): V3 => {
    // u round the head from the back (0) through the sides, v from the top (0) down; the face's opening in front
    const th = Math.PI * 2 * u, ph = Math.PI * 0.62 * v;
    const r = 0.128 + 0.012 * v;
    return [Math.sin(th) * Math.sin(ph) * r, -0.105 + Math.cos(ph) * 0.15 - 0.06 * v * v, -Math.cos(th) * Math.sin(ph) * r * 1.06 - 0.012];
  };
  const vtx = (q: V3) => m.vert(q, vunit([q[0], q[1] + 0.105, q[2] + 0.012]));
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const u0 = i / nu, u1 = (i + 1) / nu, v0 = j / nv, v1 = (j + 1) / nv;
      // leave the face open: in front (u near 0.5) below the brow
      const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
      if (Math.abs(um - 0.5) < 0.17 && vm > 0.32) continue;
      m.quad(vtx(P(u0, v0)), vtx(P(u0, v1)), vtx(P(u1, v1)), vtx(P(u1, v0)));
    }
  return tag(m, 2);
}
/** A backpack on the back (origin between the shoulder blades, +y the torso's up, +z its forward). Part 2. */
function backpack(): Mesh {
  const m = new Mesh();
  m.add(box(-0.15, -0.3, -0.17, 0.15, 0.13, 0.0, []));
  return tag(m, 2);
}
/** A shoulder bag at the left hip (origin there, +y the torso's up, +z its forward). Part 2. */
function shoulderBag(): Mesh {
  const m = new Mesh();
  m.add(box(0.0, -0.13, -0.13, 0.065, 0.11, 0.13, []));
  return tag(m, 2);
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

/** An olive sprig as handed out that morning (frame -010's heaps; the record: 200,000 of them): a twig about 0.42 m
 *  (instances scale it to 0.3 to 0.5) with two side shoots and narrow leaves, 5 to 7 cm, grey-green above and
 *  silver-white below. Near: the twig and 26 leaves; mid: 10 leaves; far: two crossed strips, a soft tuft. Foot at the
 *  origin, +y up. `leaf`: x along the leaf, y its own phase (when it flips silver in a gust), z across it (2: wood). */
const OLIVE_LENGTH = 0.42;
function oliveLevels(): { near: BufferGeometry; mid: BufferGeometry; far: BufferGeometry } {
  const rand = rng(1004);
  const put = (s: Sheet, p: V3, n: V3, l: [number, number, number]) => {
    s.pos.push(...p);
    s.nor.push(...n);
    s.leaf.push(...l);
    return s.pos.length / 3 - 1;
  };
  const stem = (u: number): V3 => [0.025 * u * u, OLIVE_LENGTH * u, 0.04 * u * u];
  const shoots: [V3, V3, number][] = [[stem(0.45), vunit([0.55, 0.8, 0.1]), 0.13], [stem(0.6), vunit([-0.5, 0.82, -0.2]), 0.11]];
  const make = (leaves: number, wood: boolean): Sheet => {
    const sh: Sheet = { pos: [], nor: [], leaf: [], idx: [] };
    if (wood)
      for (let k = 0; k < 3; k++) {
        const p0 = stem(k / 3), p1 = stem((k + 1) / 3), w = 0.005;
        const a = put(sh, [p0[0] - w, p0[1], p0[2]], [0, 0, 1], [0, 0, 2]), b = put(sh, [p0[0] + w, p0[1], p0[2]], [0, 0, 1], [0, 0, 2]);
        const c = put(sh, [p1[0] + w, p1[1], p1[2]], [0, 0, 1], [0, 0, 2]), d = put(sh, [p1[0] - w, p1[1], p1[2]], [0, 0, 1], [0, 0, 2]);
        sh.idx.push(a, b, c, a, c, d);
      }
    for (let j = 0; j < leaves; j++) {
      // along the main twig's upper two thirds, and the two shoots
      const t = (j + 0.5) / leaves;
      let p: V3, up: V3;
      if (j % 3 === 2 && shoots.length) {
        const [s0, sd, sl] = shoots[j % 2];
        const u = 0.3 + 0.7 * rand();
        p = [s0[0] + sd[0] * sl * u, s0[1] + sd[1] * sl * u, s0[2] + sd[2] * sl * u];
        up = sd;
      } else {
        p = stem(0.3 + 0.7 * t);
        up = [0, 1, 0];
      }
      const turn = j * 2.4 + rand() * 0.7;
      const out: V3 = [Math.cos(turn), 0, Math.sin(turn)];
      const dir = vunit([out[0] * 0.7 + up[0] * 0.6, up[1] * 0.6 + 0.1, out[2] * 0.7 + up[2] * 0.6]);
      const side = vunit(vcross(dir, [0, 1, 0.01]));
      const n = vunit(vcross(side, dir));
      const L = 0.05 + 0.022 * rand(), W = wood ? 0.0075 : 0.011;
      const ph = rand();
      const tip: V3 = [p[0] + dir[0] * L, p[1] + dir[1] * L, p[2] + dir[2] * L];
      const mid: V3 = [p[0] + dir[0] * L * 0.45, p[1] + dir[1] * L * 0.45, p[2] + dir[2] * L * 0.45];
      const a = put(sh, p, n, [0, ph, 0]);
      const b = put(sh, [mid[0] + side[0] * W, mid[1] + side[1] * W, mid[2] + side[2] * W], n, [0.5, ph, 1]);
      const c = put(sh, tip, n, [1, ph, 0]);
      const d = put(sh, [mid[0] - side[0] * W, mid[1] - side[1] * W, mid[2] - side[2] * W], n, [0.5, ph, -1]);
      sh.idx.push(a, b, c, a, c, d);
    }
    return sh;
  };
  const far: Sheet = { pos: [], nor: [], leaf: [], idx: [] };
  for (const [ux, uz] of [[1, 0], [0, 1]]) {
    // the leaves' true spread either side of the twig (two leaves of 5 to 7 cm): 10 to 13 cm across
    const p0 = stem(0.25), p1 = stem(1.05), w0 = 0.05, w1 = 0.065;
    const n: V3 = [uz, 0, -ux];
    const a = put(far, [p0[0] - ux * w0, p0[1], p0[2] - uz * w0], n, [0, 0.5, 0]), b = put(far, [p0[0] + ux * w0, p0[1], p0[2] + uz * w0], n, [0, 0.5, 0]);
    const c = put(far, [p1[0] + ux * w1, p1[1], p1[2] + uz * w1], n, [1, 0.5, 0]), d = put(far, [p1[0] - ux * w1, p1[1], p1[2] - uz * w1], n, [1, 0.5, 0]);
    far.idx.push(a, b, c, a, c, d);
  }
  return { near: sheetGeometry(make(26, true)), mid: sheetGeometry(make(10, false)), far: sheetGeometry(far) };
}

// --- materials ---------------------------------------------------------------------------------------------------------
/** Drop an instance (to a point under the slab) whose cell is drawn at another level: shown at states lo to hi. */
function shown(cellState: TslNode, upTo: number, lo = 0): TslNode {
  const st = cellState.element(int(attribute('cell', 'float')));
  return lo > 0 ? st.lessThanEqual(float(upTo + 0.5)).and(st.greaterThan(float(lo - 0.5))) : st.lessThanEqual(float(upTo + 0.5));
}

/** The procession's head along its route (ROUTE: metres of its first file's path) and whether the people still answer
 *  it (1 while it walks; to 0 once it has stood at the altar a few seconds), set every frame from its clock. */
const procHead = uniform(-1e4);
const procOn = uniform(1);

/** A person's motions now (people.ts: the offsets `mR`, `mT`, `mS` are played by these): the head's turn (-1 to 1)
 *  and the weight's shift on rates of their own that share no period (so no two neighbours move in step), now and then
 *  the branch lifted part way, and the raise as the procession passes beside them. `wave` is Who.wave. */
function moves(wave: TslNode): { raise: TslNode; turn: TslNode; shift: TslNode } {
  const t: TslNode = windTime;
  const ph = fract(wave.w);
  const turn = sin(t.mul(ph.mul(0.17).add(0.19)).add(ph.mul(40))).mul(0.62).add(sin(t.mul(fract(ph.mul(7.3)).mul(0.06).add(0.07)).add(ph.mul(91))).mul(0.45));
  const shift = sin(t.mul(fract(ph.mul(13.1)).mul(0.05).add(0.05)).add(ph.mul(57)));
  // the lift: about one person in twelve has their branch part way up at any moment (none without one)
  const lift = smoothstep(0.82, 0.99, sin(t.mul(fract(ph.mul(3.7)).mul(0.03).add(0.035)).add(ph.mul(23)))).mul(0.6).mul(step(wave.w, 1.5));
  // metres the head is past them, less their own lag (up to 2.5 s): up as it nears, down when the tail has gone by
  const past = procHead.sub(wave.x).sub(fract(ph.mul(5.3)).mul(2.5));
  const pass = smoothstep(-7, -1.5, past).mul(float(1).sub(smoothstep(ROUTE.column + 1, ROUTE.column + 7, past))).mul(procOn);
  const raise = min(max(wave.z.add(lift), wave.y.mul(pass)), 1);
  return { raise, turn: clamp(turn, -1, 1), shift };
}
/** An offset in a figure's frame into the world: turned by its yaw and scaled (`spin` is cos and sin of the yaw, times
 *  the scale; three's makeRotationY). */
function spun(d: TslNode, spin: TslNode): TslNode {
  return vec3(d.x.mul(spin.x).add(d.z.mul(spin.y)), d.y.mul(length(spin)), d.z.mul(spin.x).sub(d.x.mul(spin.y)));
}

/** An sRGB colour packed as its hex number (exact in a float) to scene-linear. */
function unpacked(v: TslNode): TslNode {
  const r = floor(v.div(65536)), g = floor(v.sub(r.mul(65536)).div(256)), b = v.sub(r.mul(65536)).sub(g.mul(256));
  return pow(vec3(r, g, b).div(255), vec3(2.2));
}
/** The people's material: each vertex's garment (people.ts PART) coloured from its person's `look0` (the coat's, the
 *  trousers', the V's and the hat's colours, each packed as its hex) and `look1` (the hair's code, the skin, the
 *  flags: 1 sunglasses, 2 a long coat, 4 a red sash; and the crowd's density round them, which shades the lower body the way the
 *  press of people does in frame -009); moved by `moves` (`wave`, `spin`). A draw has sixteen vertex inputs: the
 *  colours are packed so the far level (which adds `cell`) stays inside them. */
function figureMaterial(cellState: TslNode | null, upTo = 0, far = false, lo = 0, still = false): Material {
  const m = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  const pa: TslNode = attribute('pa', 'vec2');
  const part: TslNode = pa.x;
  const look0: TslNode = attribute('look0', 'vec4');
  const look1: TslNode = attribute('look1', 'vec4');
  const coat = { xyz: unpacked(look0.x) }, legs = { xyz: unpacked(look0.y) }, inner = { xyz: unpacked(look0.z), w: look1.z };
  const extra = { xyz: unpacked(look0.w), w: look1.w };
  const skin = mix(color(0xe0bca6), color(0x6b4636), look1.y);
  // hair: black to brown (0 to 0.33), brown to fair (0.4 to 0.66), grey to white (to 1); 2 is a bald head
  const hc: TslNode = look1.x;
  let hair: TslNode = select(hc.lessThan(0.66), mix(mix(color(0x120f0d), color(0x3b2a20), smoothstep(0, 0.33, hc)), color(0x8a6c48), smoothstep(0.4, 0.66, hc)), mix(color(0x6c6965), color(0xb4b0a8), smoothstep(0.66, 1, hc)));
  hair = select(hc.greaterThan(1.5), skin.mul(0.92), hair);
  // far, the hat is the head's top
  if (far) hair = select(look0.w.greaterThan(0.5), extra.xyz, hair);
  const glasses = fract(inner.w.mul(0.5)).greaterThan(0.25), long = fract(inner.w.mul(0.25)).greaterThan(0.375);
  // a priest's red sash (flag 4): the coat's band at the waist, the arms left black (SAGRATO_PEOPLE)
  const local: TslNode = attribute('position', 'vec3');
  const sash = inner.w.greaterThan(3.5).and(local.y.greaterThan(1.0)).and(local.y.lessThan(1.075)).and(abs(local.x).lessThan(0.19));
  const eyes = select(glasses, color(0x0b0b0c), skin.mul(0.8));
  const albedo = select(
    part.lessThan(0.5),
    skin,
    select(part.lessThan(1.5), hair, select(part.lessThan(2.5), select(sash, color(0xa0101c), coat.xyz), select(part.lessThan(3.5), legs.xyz, select(part.lessThan(4.5), color(0x1a1816),
      select(part.lessThan(5.5), inner.xyz, select(part.lessThan(6.5), select(long, coat.xyz, legs.xyz), select(part.lessThan(7.5), eyes, color(0x232327)))))))),
  );
  const press = float(1).sub(extra.w.mul(0.5).mul(float(1).sub(smoothstep(0.25, 1.45, attribute('position', 'vec3').y))));
  const occ = pa.y.mul(0.8).add(0.2).mul(press);
  m.colorNode = albedo.mul(occ.mul(0.35).add(0.65));
  m.aoNode = occ;
  // (the distant level has no motions to play)
  const mv = still ? null : moves(attribute('wave', 'vec4'));
  const moved = mv ? positionLocal.add(spun(attribute('mR', 'vec3').mul(mv.raise).add(attribute('mT', 'vec3').mul(mv.turn)).add(attribute('mS', 'vec3').mul(mv.shift)), attribute('spin', 'vec2'))) : positionLocal;
  m.positionNode = cellState ? select(shown(cellState, upTo, lo), moved, vec3(0, -60, 0)) : moved;
  return m;
}
/** What a person wears on an anchor (a hat, a hood, a backpack, a bag): part 2 its colour (`col`), 4 a dark band or
 *  underside; moved with its anchor (`mr`, `mt`, `ms`: the anchor's offsets in the world) by the person's `moves`. */
function attachedMaterial(): Material {
  const m = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0, side: DoubleSide });
  const pa: TslNode = attribute('pa', 'vec2');
  m.colorNode = select(pa.x.lessThan(3), attribute('col', 'vec4').xyz, color(0x1a1816)).mul(pa.y.mul(0.3).add(0.7));
  const mv = moves(attribute('wave', 'vec4'));
  m.positionNode = positionLocal.add(attribute('mr', 'vec4').xyz.mul(mv.raise)).add(attribute('mt', 'vec4').xyz.mul(mv.turn)).add(attribute('ms', 'vec4').xyz.mul(mv.shift));
  return m;
}
function chairMaterial(cellState: TslNode | null, upTo = 0): Material {
  const m = new MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0, color: CHAIR });
  if (cellState) m.positionNode = select(shown(cellState, upTo), positionLocal, vec3(0, -60, 0));
  return m;
}

/** A turn of `v` about the unit `axis` by `angle` (Rodrigues). */
function rotated(v: TslNode, axis: TslNode, angle: TslNode): TslNode {
  return v.mul(cos(angle)).add(cross(axis, v).mul(sin(angle))).add(axis.mul(dot(axis, v)).mul(float(1).sub(cos(angle))));
}

/** fronds.ts's motion (its addFronds, copied: the same lean, gust field, swing, shiver and clicks' fronts; without the
 *  turn round a column's shaft), pivoting at the hand: the hand moves with the person (`lift` raised, `shiftv` the
 *  weight's shift) and the branch turns from the way it is held to the way it is held up (`tilt`: axis, angle).
 *  Returns where the vertex goes and how far the branch is bent. */
function frondMotion(wind: WindNow, down: [number, number]): { place: TslNode; size: TslNode } {
  const foot: TslNode = attribute('foot', 'vec4');
  const kin: TslNode = attribute('kin', 'vec4');
  const leaf: TslNode = attribute('leaf', 'vec3');
  const tilt: TslNode = attribute('tilt', 'vec4');
  const mv = moves(attribute('wave', 'vec4'));
  const hand = foot.xyz.add(attribute('lift', 'vec4').xyz.mul(mv.raise)).add(attribute('shiftv', 'vec4').xyz.mul(mv.shift));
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
  const rel = rotated(positionLocal.sub(foot.xyz), tilt.xyz, tilt.w.mul(mv.raise));
  const size = length(bend);
  const dir = bend.div(max(size, 1e-5));
  const axis = vec3(dir.y, 0, dir.x.negate());
  const angle = min(size.mul(clamp(length(rel).div(foot.w), 0, 1.2)), 1.3);
  const turned = rotated(rel, axis, angle);
  const shiver = pow(leaf.x, 1.5).mul(speed.mul(0.008).add(size.mul(0.08)));
  const beat = t.mul(leaf.y.mul(2.5).add(3.2).mul(2 * Math.PI)).add(leaf.y.add(kin.x.mul(7)).mul(6.283));
  const place = hand.add(turned).add(axis.mul(sin(beat)).add(vec3(0, 0.6, 0).mul(sin(beat.mul(1.31)))).mul(shiver).mul(foot.w.div(3.6)));
  return { place, size: size.mul(stiff) };
}

function frondMaterial(kind: 'palm' | 'olive', wind: WindNow, down: [number, number], sheen: boolean, cellState: TslNode | null, upTo = 0, far = false): Material {
  const m = new MeshStandardNodeMaterial({ roughness: 0.72, metalness: 0, side: DoubleSide });
  const { place, size } = frondMotion(wind, down);
  m.positionNode = cellState ? select(shown(cellState, upTo), place, vec3(0, -60, 0)) : place;
  const tip = (v: number) => LEAN.max * (1 - Math.exp(-(v * v) / (LEAN.v0 * LEAN.v0)));
  // how far the branch is turned past its lean in the hour's mean wind, 0 to 1 (a click's front is more than a gust)
  const turn = varying(smoothstep(tip(wind.speed) * 1.1, Math.max(tip(wind.gust), tip(wind.speed) * 1.1 + 0.05), size));
  const leaf: TslNode = attribute('leaf', 'vec3');
  const kin: TslNode = attribute('kin', 'vec4');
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
    const own = mix(mix(blade, color(0xc6b56f), smoothstep(0.8, 1.0, span).mul(0.75)), color(0xa59d5f), rachis).mul(kin.y.mul(0.2).add(0.86));
    m.colorNode = sheen ? mix(own, color(PALE), turn.mul(SHEEN)) : own;
  } else {
    // olive: dark grey-green above, silver-white below (frame -010; the record's 200,000 sprigs). In a gust each leaf
    // flips at its own strength and shows its silver back; far, the tuft is the two faces' mean and silvers by the turn.
    const upper = mix(color(0x55604a), color(0x6c7659), kin.x);
    const under = color(0xc3c8b8);
    let own: TslNode = far ? mix(upper, under, 0.35) : select(frontFacing, upper, under);
    own = mix(own, color(0x7a6a50), step(1.5, leaf.z).mul(0.8));
    const flip = far ? turn.mul(0.85) : smoothstep(leaf.y.mul(0.55), leaf.y.mul(0.55).add(0.2), turn).mul(step(leaf.z, 1.5));
    m.colorNode = sheen ? mix(own, color(SILVER), flip) : own;
  }
  return m;
}

/** The crowd's own instancing: each instance's matrix as four columns of its per-instance buffer (`im0` to `im3`),
 *  applied as three applies an InstancedMesh's (Instance.js: the position, then the normal), before the material's
 *  positionNode. Why not InstancedMesh: three keys the program of an instanced mesh by the mesh itself, so each of
 *  the crowd's two hundred meshes built its own (85 builds, 0.8 to 1.4 s, on the first frame at 40 m: his freeze on
 *  zooming in). A plain mesh of an InstancedBufferGeometry shares one build a material. */
const crowdInstance = Fn(() => {
  const m = mat4(attribute('im0', 'vec4'), attribute('im1', 'vec4'), attribute('im2', 'vec4'), attribute('im3', 'vec4'));
  positionLocal.assign(m.mul(vec4(positionLocal, 1)).xyz);
  // (every geometry of the crowd has normals)
  normalLocal.assign(transformNormal(normalLocal, m));
}, 'void');
function ownInstances<T extends Material>(material: T): T {
  const m = material as unknown as { setupPosition: (builder: unknown) => unknown };
  const setup = m.setupPosition.bind(material);
  m.setupPosition = (builder: unknown) => {
    crowdInstance();
    return setup(builder);
  };
  return material;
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
  mesh: ThreeMesh;
  geometry: InstancedBufferGeometry;
  dynamic: boolean;
  buffers: InstancedInterleavedBuffer[];
  /** a dynamic level: the kind's instances it was last sent (`listN` of them) */
  list?: Int32Array;
  /** a dynamic level culled exactly on every moved frame (EXACT_TRIS), not with the slack */
  exact?: boolean;
  listN?: number;
  /** a static chunk: its cells */
  cells?: number[];
  /** instances its buffer holds, and the buffer's layout */
  cap: number;
  layout: { name: string; size: number }[];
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
  phones: number;
  palms: number;
  olives: number;
  hats: number;
  hoods: number;
  backpacks: number;
  bags: number;
  cells: number;
  wind: WindNow;
  sheen: boolean;
  /** triangles of one instance at each level (filled when the people have loaded) */
  triangles: Record<string, number[]>;
  buildMs: number;
  /** ms: the layout, the file's fetch and unpacking, the placing */
  layoutMs?: number;
  loadMs?: number;
  placeMs?: number;
  /** the people's file (people.ts) has loaded and the crowd is placed; rejects if it could not */
  ready: Promise<void>;
  /** bytes of people.bin */
  peopleBytes: number;
  /** the cells at each level now, and instances drawn at each */
  census: () => { distant: number; far: number; low: number; mid: number; near: number; unseen: number; drawn: Record<string, number[]> };
  procession: ProcessionInfo;
  /** the men of the sagrato (mass.ts), once loaded */
  mass?: MassInfo;
  /** the camera as it stands (for holding a view still as a free vantage: the orbit's drift stops) */
  pose: () => { position: number[]; target: number[]; fov: number };
  /** Once placed: run fn (a draw from a camera of the island's own: broadcast.ts) with the crowd as the static levels
   *  draw it for `camera`, or for every cell with null (STATIC VIEW, in place()), its palms and olives left out if
   *  `branches` is false (and everyone with 'none', lab), then everything as it was; nothing is gathered. Before the
   *  people are placed fn runs as the crowd stands. */
  staticView?: (camera: Camera | null, fn: () => void, branches?: boolean | 'none') => void;
}

/** Adds the probe's crowd (and its procession, probe-procession.ts) to the island. The people arrive with their file
 *  (people.ts); `ready` says when. */
export function addCrowd(ctx: IslandContext, hour: string, utc: string): CrowdInfo {
  const t0 = performance.now();
  const q = ctx.query;
  const people = Math.max(0, Math.min(60000, Number(q.get('people') ?? 0) || 0));
  const sheen = q.get('sheen') !== '0';
  const wind = windAt(utc);
  const [dwx, , dwz] = bearingToWorld(wind.from + 180, 0, UP_BEARING);
  const down: [number, number] = [dwx, dwz];
  const plan = layout(people);
  const layoutMs = Math.round(performance.now() - t0);
  const procession = addProcession(ctx, hour);
  const census = { distant: 0, far: 0, low: 0, mid: 0, near: 0, unseen: 0, drawn: {} as Record<string, number[]> };
  const info: CrowdInfo = {
    people: plan.seated + plan.standing + plan.clergy,
    seats: plan.seats,
    seated: plan.seated,
    emptySeats: plan.seats - plan.seated,
    standing: plan.standing,
    clergy: plan.clergy,
    phones: plan.phones,
    palms: 0,
    olives: 0,
    hats: 0,
    hoods: 0,
    backpacks: 0,
    bags: 0,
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
    const t1 = performance.now();
    Object.assign(info, place(ctx, lib, plan, wind, down, sheen, procession));
    Object.assign(info, { layoutMs, loadMs: Math.round(t1 - t0) - layoutMs, placeMs: Math.round(performance.now() - t1) });
    info.peopleBytes = lib.bytes;
    info.buildMs = Math.round(performance.now() - t0);
  });
  info.ready.catch((e) => console.warn('holy-cities crowd: people.bin did not load', e));
  // the men of the sagrato, who are not the crowd's (mass.ts): the island waits for them as for the crowd, and does
  // without them if their file fails
  const mass = addMass(ctx).then((m) => void (info.mass = m));
  mass.catch((e) => console.warn('holy-cities crowd: mass-0912.bin did not load', e));
  // the island is revealed with its crowd (the core's mount, ISLANDS 12: no part pops in after the slab)
  ctx.hold(info.ready);
  ctx.hold(mass.catch(() => undefined));
  // MAX DETAIL (detail.ts): the crowd is owed until its file is in and placed (the reveal holds for it at most 8 s; a
  // capture's frames wait for it whatever it takes)
  if (ctx.detailMax) {
    let placed = 0;
    const done = (): void => {
      placed = 1;
    };
    void info.ready.then(done, done);
    ctx.onDispose(ctx.pending(() => 1 - placed));
  }
  return info;
}

/** The crowd's meshes, from the people's file and the layout; every frame after, each cell's level from the camera. */
function place(ctx: IslandContext, lib: People, plan: ReturnType<typeof layout>, wind: WindNow, down: [number, number], sheen: boolean, procession: ProcessionInfo): Partial<CrowdInfo> {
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

  // ?crowdShadow=0: the crowd takes no shadows (for measuring)
  const shadowed = q.get('crowdShadow') !== '0';
  const rand = rng(77);
  const chairG = { near: geometryOf(chair('near')), far: geometryOf(chair('far')) };
  const hatG = { 1: { near: geometryOf(hat(1, 'near')), mid: geometryOf(hat(1, 'mid')) }, 2: { near: geometryOf(hat(2, 'near')), mid: geometryOf(hat(2, 'mid')) }, 3: { near: geometryOf(hood('near')), mid: geometryOf(hood('mid')) } };
  const packG = geometryOf(backpack()), bagG = geometryOf(shoulderBag());
  const frond = heldFrond();
  const olive = oliveLevels();

  // one value a cell that holds anyone (the cells are made here, before the materials, so the array is no longer than
  // that: three sends it to every static level's draw on every frame)
  for (const w of plan.who) if (!w.gone) cellOf(wx(w.s), w.y, wz(w.a));
  const cellState = uniformArray(new Array(Math.max(1, cellBox.length)).fill(0), 'float');
  const figDistant = ownInstances(figureMaterial(cellState, 0, true, 0, true));
  // the far level is refilled like the nearer ones (it was one static mesh of everyone, whose 2.3 M triangles of
  // dropped instances the vertex stage still turned and moved at every view without a far cell)
  const figFar = ownInstances(figureMaterial(null, 0, true));
  const figDynamic = ownInstances(figureMaterial(null));
  const worn = ownInstances(attachedMaterial());
  const chairStatic = ownInstances(chairMaterial(cellState, 3));
  const chairDynamic = ownInstances(chairMaterial(null));
  const palmStatic = ownInstances(frondMaterial('palm', wind, down, sheen, cellState, 1, true));
  const palmDynamic = ownInstances(frondMaterial('palm', wind, down, sheen, null));
  const oliveStatic = ownInstances(frondMaterial('olive', wind, down, sheen, cellState, 2, true));
  const oliveDynamic = ownInstances(frondMaterial('olive', wind, down, sheen, null));

  const kind = (name: string, levels: Level[], attrs: Record<string, number>, grow = 0): Kind => ({
    name,
    levels,
    matrices: [],
    cells: [],
    attrs: Object.fromEntries(Object.entries(attrs).map(([k, size]) => [k, { size, data: [] as number[] }])),
    grow,
  });
  // cell states: 0 distant (beyond DISTANT), 1 far (beyond LOW), 2 low, 3 mid (inside MID), 4 near (inside NEAR), 5
  // out of view (UNSEEN)
  const FIG = { look0: 4, look1: 4, wave: 4, spin: 2 };
  const WORN = { col: 4, wave: 4, mr: 4, mt: 4, ms: 4 };
  const HELD = { foot: 4, kin: 4, wave: 4, lift: 4, shiftv: 4, tilt: 4 };
  // far: one shape a pose for everyone in it; low, mid and near: each figure its own (capacity: a share of its people)
  const farKinds = Object.fromEntries(POSES.filter((p) => lib.far[p]).map((p) => [p, kind(`far-${p}`, [{ geometry: lib.far[p], states: [1], capacity: -1, material: figFar }], FIG)])) as Record<Pose, Kind>;
  // distant: the far level's own shapes (standing at rest, seated), so where the levels hand over at DISTANT a person
  // keeps their silhouette and colours (the white tops, the hats on the head) and only stops moving (hc-wave, round
  // four: the 24-triangle distantFigure was a thin grey stick from above, and its edge read as a front on a zoom)
  const distantKinds = [false, true].map((seated) => kind(`distant-${seated ? 'seated' : 'standing'}`, [{ geometry: (seated ? lib.far.seated : lib.far.rest) ?? distantFigure(seated), states: [0], capacity: 0, material: figDistant }], FIG));
  const figKinds = lib.figures.map((f) => kind(f.name, [
    { geometry: f.low, states: [2], capacity: -1, material: figDynamic },
    { geometry: f.mid, states: [3], capacity: -0.6, material: figDynamic },
    { geometry: f.near, states: [4], capacity: -0.3, material: figDynamic },
  ], FIG));
  const wornKind = (name: string, mid: BufferGeometry, near: BufferGeometry) => kind(name, [
    { geometry: mid, states: [2, 3], capacity: -1, material: worn },
    { geometry: near, states: [4], capacity: -0.4, material: worn },
  ], WORN);
  const kinds = {
    ...Object.fromEntries(Object.entries(farKinds).map(([p, k]) => [`far-${p}`, k])),
    ...Object.fromEntries(distantKinds.map((k) => [k.name, k])),
    ...Object.fromEntries(figKinds.map((k) => [k.name, k])),
    chairs: kind('chairs', [
      { geometry: chairG.far, states: [0, 1, 2, 3], capacity: 0, material: chairStatic, shadow: true },
      { geometry: chairG.near, states: [4], capacity: -0.4, material: chairDynamic },
    ], {}),
    cap: wornKind('cap', hatG[1].mid, hatG[1].near),
    sunhat: wornKind('sunhat', hatG[2].mid, hatG[2].near),
    hood: wornKind('hood', hatG[3].mid, hatG[3].near),
    backpack: wornKind('backpack', packG, packG),
    bag: wornKind('bag', bagG, bagG),
    palms: kind('palms', [
      { geometry: frond.far, states: [0, 1], capacity: 0, material: palmStatic },
      { geometry: frond.mid, states: [2, 3], capacity: -1, material: palmDynamic },
      { geometry: frond.near, states: [4], capacity: -0.4, material: palmDynamic },
    ], HELD, 2),
    olives: kind('olives', [
      { geometry: olive.far, states: [0, 1, 2], capacity: 0, material: oliveStatic },
      { geometry: olive.mid, states: [3], capacity: -0.6, material: oliveDynamic },
      { geometry: olive.near, states: [4], capacity: -0.3, material: oliveDynamic },
    ], HELD, 1.2),
  };
  const figIndex = new Map(lib.figures.map((f, i) => [`${f.body}-${f.pose}`, i]));

  // how many people stand within a metre of each (the press that shades the lower body)
  const near = new Map<number, number>();
  const key2 = (a: number, s: number) => Math.floor(a) * 4096 + Math.floor(s + 2048);
  for (const w of plan.who) if (w.pose !== 2 && !w.gone) near.set(key2(w.a, w.s), (near.get(key2(w.a, w.s)) ?? 0) + 1);
  const press = (w: Who) => {
    let n = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) n += near.get(key2(w.a + i, w.s + j)) ?? 0;
    return Math.min(1, Math.max(0, (n - 1) / 9));
  };

  const M = new Matrix4(), F = new Matrix4(), R2 = new Matrix4(), P = new Vector3(), S = new Vector3();
  const D = new Vector3(), Du = new Vector3(), Y = new Vector3(0, 1, 0), Qt = new Quaternion(), Xa = new Vector3(), Ya = new Vector3(), Za = new Vector3();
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
  /** an anchor's offsets (figure frame, nine numbers) into the world for one person: three vec4s */
  const movesOf = (mv: number[], c: number, sn: number, sc: number) => [0, 3, 6].map((o) => [(mv[o] * c + mv[o + 2] * sn) * sc, mv[o + 1] * sc, (mv[o + 2] * c - mv[o] * sn) * sc, 0]);
  /** a frame on the figure (origin, up, forward in the figure's frame) into the world */
  const frameAt = (o: number[], up: number[], fw: number[]) => {
    Za.fromArray(fw);
    Ya.fromArray(up);
    Xa.crossVectors(Ya, Za).normalize();
    Za.crossVectors(Xa, Ya);
    return F.copy(M).multiply(R2.makeBasis(Xa, Ya, Za).setPosition(o[0], o[1], o[2]));
  };
  let palms = 0, olives = 0, hats = 0, hoods = 0, packs = 0, bags = 0;
  const figOf = (w: Who) => figIndex.get(`${BODIES[w.body]}-${w.stance}`) ?? figIndex.get(`${w.body < 4 ? 'm60' : 'w55'}-${w.stance}`) ?? figIndex.get(`${BODIES[w.body]}-seated`)!;
  for (const w of plan.who) {
    if (w.gone) {
      // (left out: its frond's or sprig's seven lots drawn all the same, so everyone after holds theirs as before)
      if (w.pose !== 2 && w.holds) {
        const g = lib.figures[figOf(w)];
        if (g.hand && g.dir) for (let k = 0; k < 7; k++) rand();
      }
      continue;
    }
    const x = wx(w.s), z = wz(w.a);
    const cell = cellOf(x, w.y, z);
    M.makeRotationY(w.yaw).scale(S.setScalar(w.scale)).setPosition(x, w.y, z);
    // every seat has its chair, taken or not (the roof stand's seats are its own: square-dress.ts)
    if (w.pose !== 0 && !w.ownSeat) push(kinds.chairs, M, cell, {});
    if (w.pose === 2) continue;
    const fi = figOf(w);
    const f: Figure = lib.figures[fi];
    const c = Math.cos(w.yaw), sn = Math.sin(w.yaw);
    const look = {
      look0: [w.coat, w.legs, w.shirt, w.hat && w.hatKind !== 3 ? w.hat : 0],
      look1: [w.hair, w.skin, w.flags, press(w)],
      wave: w.wave,
      spin: [c * w.scale, sn * w.scale],
    };
    push(figKinds[fi], M, cell, look);
    push(farKinds[f.pose] ?? farKinds[w.pose === 0 ? 'rest' : 'seated'], M, cell, look);
    push(distantKinds[w.pose === 0 ? 0 : 1], M, cell, look);
    const wear = (k: Kind, o: number[], up: number[], fw: number[], mv: number[], colour: number) => {
      const [mr, mt, ms] = movesOf(mv, c, sn, w.scale);
      push(k, frameAt(o, up, fw), cell, { col: [...rgb(colour), 0], wave: w.wave, mr, mt, ms });
    };
    if (w.hat && w.hatKind) {
      wear(w.hatKind === 1 ? kinds.cap : w.hatKind === 2 ? kinds.sunhat : kinds.hood, f.crown, f.up, f.fwd, f.moves.crown, w.hat);
      if (w.hatKind === 3) hoods++;
      else hats++;
    }
    if (w.bag === 1) {
      wear(kinds.backpack, f.back, f.tup, f.tfwd, f.moves.back, w.bagColour);
      packs++;
    } else if (w.bag === 2) {
      wear(kinds.bag, f.hip, f.tup, f.tfwd, f.moves.hip, w.bagColour);
      bags++;
    }
    if (w.holds && f.hand && f.dir) {
      // in the figure's hand (people.ts anchors), leaving it its own way: a frond turned about its rachis at random
      const palm = w.holds === 1;
      const len = palm ? 1.0 + 0.6 * rand() : OLIVE_LENGTH * (0.75 + 0.45 * rand());
      const jit = [rand() - 0.5, rand() - 0.5, rand() - 0.5];
      D.fromArray(f.dir).add(S.set(jit[0], jit[1], jit[2]).multiplyScalar(palm ? 0.35 : 0.5)).normalize();
      Du.fromArray(f.dirUp ?? f.dir).add(S.set(jit[0], jit[1], jit[2]).multiplyScalar(0.25)).normalize();
      Qt.setFromUnitVectors(Y, D);
      F.copy(M).multiply(R2.makeTranslation(f.hand[0], f.hand[1], f.hand[2])).multiply(R2.makeRotationFromQuaternion(Qt)).multiply(R2.makeRotationY((rand() - 0.5) * 2.6));
      F.scale(S.setScalar(len / (palm ? frond.length : OLIVE_LENGTH)));
      P.set(f.hand[0], f.hand[1], f.hand[2]).applyMatrix4(M);
      // the turn from held to held up, in the world: the person's yaw applied to both ways
      D.applyAxisAngle(Y, w.yaw);
      Du.applyAxisAngle(Y, w.yaw);
      const ax = new Vector3().crossVectors(D, Du);
      const angle = Math.acos(Math.min(1, Math.max(-1, D.dot(Du))));
      if (ax.lengthSq() < 1e-10) ax.set(1, 0, 0);
      ax.normalize();
      const [lift, , shiftv] = movesOf(f.moves.hand, c, sn, w.scale);
      push(palm ? kinds.palms : kinds.olives, F, cell, {
        foot: [P.x, P.y, P.z, len],
        kin: [rand(), (0.8 + 0.45 * rand()) * (palm ? 1 : 1.7), 0, 0],
        wave: w.wave,
        lift,
        shiftv,
        tilt: [ax.x, ax.y, ax.z, angle],
      });
      if (palm) palms++;
      else olives++;
    }
  }
  const nCells = cellBox.length;

  // the static levels' chunks: the cells split in two along the longer side at the middle of the people they hold, and
  // again, CHUNKS deep (eight chunks of about 5,000 people), so a chunk with no cell in view at its level's states is
  // left out (one mesh of everyone drew, and the vertex stage turned, every instance at every view)
  const weight = new Float64Array(nCells);
  for (const w of plan.who) if (!w.gone) weight[cellOf(wx(w.s), w.y, wz(w.a))]++;
  const split = (cells: number[], depth: number): number[][] => {
    if (depth === 0 || cells.length < 2) return [cells];
    const cx = (c: number) => cellBox[c].x0, cz = (c: number) => cellBox[c].z0;
    const span = (f: (c: number) => number) => Math.max(...cells.map(f)) - Math.min(...cells.map(f));
    const f = span(cx) > span(cz) ? cx : cz;
    const by = cells.slice().sort((p, q) => f(p) - f(q));
    const half = by.reduce((t, c) => t + weight[c], 0) / 2;
    let acc = 0, cut = 1;
    for (let i = 0; i < by.length - 1; i++) if ((acc += weight[by[i]]) >= half) { cut = i + 1; break; }
    return [...split(by.slice(0, cut), depth - 1), ...split(by.slice(cut), depth - 1)];
  };
  const chunks = split(Array.from({ length: nCells }, (_, c) => c), CHUNKS);
  const chairCaster = chairG.far;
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
    // the per-instance attributes interleaved in one buffer (WebGPU allows eight vertex buffers a draw), the matrix's
    // four columns first (crowdInstance)
    const layoutA = [...[0, 1, 2, 3].map((i) => ({ name: `im${i}`, size: 4 })), ...Object.entries(k.attrs).map(([name, { size }]) => ({ name, size }))];
    const stride = layoutA.reduce((t, a) => t + a.size, 0);
    const packed = new Float32Array(n * stride);
    for (let j = 0; j < n; j++) packed.set(matrices.subarray(j * 16, j * 16 + 16), j * stride);
    let off = 16;
    for (const { size, data } of Object.values(k.attrs)) {
      for (let j = 0; j < n; j++) for (let e = 0; e < size; e++) packed[j * stride + off + e] = data[order[j] * size + e];
      off += size;
    }
    const attrs = [{ name: 'look', size: stride, data: packed }];
    const cellAttr = new Float32Array(n);
    for (let j = 0; j < n; j++) cellAttr[j] = k.cells[order[j]];
    /** One mesh of a level: dynamic (`cells` null), or static over the instances of `cells` (null if it has none). */
    const put = (k: Kind, level: Level, cells: number[] | null): Placed | null => {
      const dynamic = cells === null;
      // which of the kind's (sorted) instances a static chunk holds: its cells' runs
      let idx: Int32Array | null = null;
      if (!dynamic) {
        const runs = cells.filter((c) => len[c] > 0);
        const m = runs.reduce((t, c) => t + len[c], 0);
        if (!m) return null;
        idx = new Int32Array(m);
        let i = 0;
        for (const c of runs) for (let j = start[c]; j < start[c] + len[c]; j++) idx[i++] = j;
      }
      // a refilled level starts small and grows (refill) as a view needs: buffers for every instance of a kind were
      // made, and sent whole, on each level's first sight (about 25 MB on the first frame at 40 m)
      const cap = dynamic ? Math.min(n, FIRST_SLOTS) : idx!.length;
      // every dynamic level can hold all of its kind (the levels' distances, not a cap, bound what it draws)
      if (dynamic) level.capacity = n;
      // a plain mesh of an instanced geometry (crowdInstance says why), sharing the level's vertex buffers
      const g = new InstancedBufferGeometry();
      for (const [name, at] of Object.entries(level.geometry.attributes)) g.setAttribute(name, at);
      g.setIndex(level.geometry.index);
      const mesh = new ThreeMesh(g, level.material);
      mesh.frustumCulled = false;
      const buffers: InstancedInterleavedBuffer[] = [];
      for (const a of attrs) {
        // dynamic levels keep three's default (static) usage: three r186 writes a buffer of DynamicDrawUsage whole on
        // every drawn frame whatever its version (common/Attributes.js), which at 40 m was 28 MB a frame of these
        // buffers sized for every instance of a kind; at the default usage a refill sends only its range, once
        let data: Float32Array;
        if (dynamic) data = new Float32Array(Math.max(1, cap) * a.size);
        else {
          data = new Float32Array(cap * a.size);
          for (let i = 0; i < cap; i++) data.set(a.data.subarray(idx![i] * a.size, (idx![i] + 1) * a.size), i * a.size);
        }
        const b = new InstancedInterleavedBuffer(data, a.size, 1);
        let o = 0;
        for (const l of layoutA) {
          g.setAttribute(l.name, new InterleavedBufferAttribute(b, l.size, o));
          o += l.size;
        }
        buffers.push(b);
      }
      if (dynamic) {
        // drawn with no instance until the first frames have built it (below)
        g.instanceCount = 0;
        mesh.visible = true;
      } else {
        const ca = new Float32Array(cap);
        for (let i = 0; i < cap; i++) ca[i] = cellAttr[idx![i]];
        g.setAttribute('cell', new InstancedBufferAttribute(ca, 1));
        g.instanceCount = cap;
        mesh.visible = true;
      }
      mesh.name = `crowd.${k.name}.${level.states.join('')}`;
      // the chairs' shadow is their caster's (below)
      mesh.castShadow = false;
      mesh.receiveShadow = shadowed;
      // nearest levels first, and all before the slab and the buildings: the depth test then turns away the paving
      // and the people hidden behind the nearer ones before they are shaded (a dense crowd overlaps itself many times)
      mesh.renderOrder = ctx.order.ground - 1 - Math.max(...level.states);
      ctx.world.add(mesh);
      const exact = dynamic && (level.geometry.index ? level.geometry.index.count / 3 : 0) > EXACT_TRIS;
      return { level, mesh, geometry: g, dynamic, exact, buffers, cap, layout: layoutA, list: dynamic ? new Int32Array(Math.max(1, n)) : undefined, listN: -1, cells: cells ?? undefined };
    };
    const placed: Placed[] = k.levels.flatMap((level) => {
      // static (capacity 0): one mesh a chunk of cells (CHUNK), each of every instance of its cells, dropping those
      // of cells at other levels; dynamic: refilled
      const dynamic = level.capacity !== 0;
      if (dynamic) return [put(k, level, null)!];
      // a kind of few instances (the palms) is one mesh
      if (n < 4000) return [put(k, level, Array.from({ length: nCells }, (_, c) => c))!];
      return chunks.map((cells) => put(k, level, cells)).filter((p): p is Placed => p !== null);
    });
    // the chairs' shadow: one caster of every chair on the shadow's layer, whatever the levels or the view when the
    // map is drawn (the drawn chunks of chairs come and go with the view)
    if (k.name === 'chairs' && n) {
      // (three's own instancing: at least INSTANCED_ATTRIBUTE slots, or three sends the matrices as a uniform buffer
      // on every frame; Instance.js)
      const caster = new InstancedMesh(chairCaster, new MeshStandardNodeMaterial(), Math.max(INSTANCED_ATTRIBUTE, n));
      caster.instanceMatrix.array.set(matrices);
      caster.count = n;
      caster.computeBoundingSphere();
      caster.castShadow = true;
      caster.layers.set(1);
      caster.name = 'crowd.chairs.shadow';
      ctx.world.add(caster);
    }
    return { kind: k, n, start, len, matrices, attrs, placed };
  });

  // every frame: each cell's level from the camera, and the nearer levels refilled when any cell's level changes
  // -1: no level yet, so the first pass fills every level
  const state = new Int8Array(nCells).fill(-1);
  const next = new Int8Array(nCells);
  const dist = new Float32Array(nCells);
  const inv = new Matrix4();
  const v = new Vector3();
  const byDistance = Array.from({ length: nCells }, (_, i) => i);
  // MAX DETAIL (detail.ts): every person, chair, hat and branch at the near level at every distance, as ?lod=near,
  // unless the address names the crowd's own ?lod= (near or far; the engine reads ?lod=a,b,c for its ground). Every
  // level shares its one figure's geometry and holds its instances in buffers sized for all of its kind, so it costs
  // no memory: only the triangles (about 1,500 a person, some 30 to 60 M a frame over the whole square).
  const lodAsked = q.get('lod');
  const lodOverride = ctx.detailMax && lodAsked !== 'near' && lodAsked !== 'far' ? 'near' : lodAsked;
  if (ctx.detailMax && lodOverride === 'near' && lodAsked !== 'near') ctx.lifted(`holy cities crowd: everyone at the near level at every distance, as ?lod=near (was near within ${NEAR} m, mid ${MID}, low ${LOW}, far ${DISTANT}, then the distant level)`);
  let refills = 0;
  /** drawn frames since the crowd was placed (the refilled levels are built in the first ones, below) */
  let shownFrames = 0;
  /** A refilled level's buffer made larger: a new mesh of a new geometry, the level's vertex buffers shared, the rows
   *  written by the refill that asked. (A new geometry on the old mesh is not enough: three r186's render object keeps
   *  the old vertex buffers, RenderObject.setGeometry.) The new mesh shares the old one's build (crowdInstance). */
  const grow = (p: Placed, cap: number) => {
    const g = new InstancedBufferGeometry();
    const vertex = p.level.geometry.attributes;
    for (const [name, at] of Object.entries(vertex)) g.setAttribute(name, at);
    g.setIndex(p.level.geometry.index);
    const stride = p.buffers[0].stride;
    const b = new InstancedInterleavedBuffer(new Float32Array(cap * stride), stride, 1);
    let o = 0;
    for (const l of p.layout) {
      g.setAttribute(l.name, new InterleavedBufferAttribute(b, l.size, o));
      o += l.size;
    }
    const old = p.mesh, mesh = new ThreeMesh(g, old.material);
    mesh.name = old.name;
    mesh.renderOrder = old.renderOrder;
    mesh.receiveShadow = old.receiveShadow;
    mesh.castShadow = false;
    mesh.frustumCulled = false;
    mesh.visible = old.visible;
    ctx.world.remove(old);
    ctx.world.add(mesh);
    p.mesh = mesh;
    p.geometry = g;
    p.buffers = [b];
    p.cap = cap;
  };
  /** What a dynamic level draws: the instances of its cells (nearest cells first) whose sphere of CULL_R metres
   *  about a point CULL_Y above their foot is in the camera's view. A cell is a level's unit, but at 40 m about two
   *  thirds of the near level's people stood below the window's bottom edge in cells that reached into it (a million
   *  triangles a frame). Gathered on every frame the camera moves; sent only when the list is not what was sent. */
  const refill = (tanV: number, tanH: number, kV: number, kH: number, all: boolean) => {
    refills++;
    const e = inv.elements;
    // the states any cell has (bits), so a level with none of its states in view is passed over
    let has = 0, hasGathered = 0;
    for (let c = 0; c < nCells; c++) {
      has |= 1 << state[c];
      hasGathered |= 1 << gathered[c];
    }
    for (const s of sorted)
      for (const p of s.placed) {
        if (!p.dynamic || (!all && !p.exact)) continue;
        const M = s.matrices, list = p.list!, prevN = p.listN!;
        const states = p.exact ? state : gathered, slack = p.exact ? 0 : 1;
        const bits = p.level.states.reduce((t, k) => t | (1 << k), 0);
        if (!(bits & (p.exact ? has : hasGathered)) && prevN === 0) continue;
        let n = 0, same = true;
        for (const c of byDistance) {
          if (!((bits >> states[c]) & 1)) continue;
          const end = s.start[c] + s.len[c];
          for (let j = s.start[c]; j < end; j++) {
            const o = j * 16, x = M[o + 12], y = M[o + 13] + CULL_Y, z = M[o + 14];
            const d = -(e[2] * x + e[6] * y + e[10] * z + e[14]);
            const vx = e[0] * x + e[4] * y + e[8] * z + e[12], vy = e[1] * x + e[5] * y + e[9] * z + e[13];
            // the sphere grown by the slack (SLACK): a turn of the camera by up to TURN moves a point at distance l
            // by l * TURN at most, a move by MOVE
            const r = CULL_R + slack * ((Math.sqrt(vx * vx + vy * vy + d * d) + SLACK.move) * SLACK.turn * 1.02 + SLACK.move);
            if (d < -r) continue;
            if (Math.abs(vx) > d * tanH + r * kH) continue;
            if (Math.abs(vy) > d * tanV + r * kV) continue;
            if (same && (n >= prevN || list[n] !== j)) same = false;
            list[n++] = j;
          }
        }
        if (same && n === prevN) continue;
        p.listN = n;
        if (n > p.cap) grow(p, Math.min(s.n, 2 ** Math.ceil(Math.log2(n))));
        s.attrs.forEach((at, k) => {
          const out = p.buffers[k].array as Float32Array, z = at.size, data = at.data;
          for (let i = 0; i < n; i++) {
            const a = list[i] * z, b = i * z;
            for (let q = 0; q < z; q++) out[b + q] = data[a + q];
          }
        });
        p.geometry.instanceCount = n;
        p.mesh.visible = n > 0 || shownFrames < 3;
        p.buffers.forEach((b) => {
          b.clearUpdateRanges();
          b.addUpdateRange(0, Math.max(b.stride, n * b.stride));
          b.needsUpdate = true;
        });
      }
  };
  const last = new Float32Array(18).fill(NaN);
  /** the camera's pose at the last gather (its matrix, the lens), each cell's level by distance then, and the states
   *  the dynamic levels were gathered by (each cell's level if it was in view with the slack, else UNSEEN) */
  const at = new Float64Array(18).fill(NaN);
  const level = new Int8Array(nCells).fill(-1);
  const gathered = new Int8Array(nCells).fill(-1);
  // THE DETAIL RUNGS (governor.ts): at the detail rung 1 every level reaches 1.5 times as far (REACH: the near people
  // to 27 m, the mid to 75, the low to 165, the far to 390), at 2 twice as far (36, 100, 220, 520); at 0 as it was (18,
  // 50, 110, 260). At his window (2400 px tall, the lens 32 degrees) a mid figure at 50 m was some 140 px tall and a low
  // one at 110 m 65. Eased over a second or so (REACH_RATE), the cells handing over in their own scatter (HANDOVER) as in
  // a zoom; ?lod= and max detail pass it by.
  let reach = REACH[ctx.governor.detail] ?? 1, reachTo = reach, reachDrawn = reach;
  ctx.onDispose(ctx.governor.onDetail((l) => void (reachTo = REACH[l] ?? 1)));
  const levelOf = (d: number): number =>
    lodOverride === 'far' ? 0 : lodOverride === 'near' ? 4 : d < NEAR * reach ? 4 : d < MID * reach ? 3 : d < LOW * reach ? 2 : d < DISTANT * reach ? 1 : 0;
  // each cell hands over at its own distances (HANDOVER: every level's distance times 1 +- the spread, the same factor
  // for all of a cell's levels), so a zoom changes the crowd's cells in a scatter across a band, not along one line
  // (hc-wave: the levels changed on a cell's edge at one distance for everyone, a front that crossed the square)
  const spreadRand = rng(4093);
  const handover = Float32Array.from({ length: nCells }, () => 1 + (q.get('handover') === '0' ? 0 : HANDOVER) * (2 * spreadRand() - 1));
  const assign = () => {
    const cam = ctx.camera;
    cam.updateMatrixWorld();
    // nothing to do while the camera stands still (and the levels' reach with it)
    const e = cam.matrixWorld.elements;
    let same = cam.fov === last[16] && cam.aspect === last[17] && reach === reachDrawn;
    for (let i = 0; i < 16 && same; i++) same = Math.fround(e[i]) === last[i];
    if (same) return;
    reachDrawn = reach;
    last.set(e);
    last[16] = cam.fov;
    last[17] = cam.aspect;
    inv.copy(cam.matrixWorld).invert();
    const tanV = Math.tan((cam.fov * Math.PI) / 360), tanH = tanV * cam.aspect;
    const kV = Math.sqrt(1 + tanV * tanV), kH = Math.sqrt(1 + tanH * tanH);
    // every frame the camera has moved: each cell's level by its distance and whether it is in view (the static
    // levels' states); the dynamic levels are gathered again (refill, below) only when a cell's level changes, the
    // camera has turned or moved past the slack of the last gather (SLACK), or the lens has changed
    const p = cam.position;
    let gather = cam.fov !== at[16] || cam.aspect !== at[17] || Number.isNaN(at[0]);
    for (let c = 0; c < nCells; c++) {
      const b = cellBox[c];
      const dx = Math.max(b.x0 - p.x, 0, p.x - b.x1), dy = Math.max(b.y0 - p.y, 0, p.y - b.y1), dz = Math.max(b.z0 - p.z, 0, p.z - b.z1);
      dist[c] = Math.hypot(dx, dy, dz);
      const l = levelOf(dist[c] * handover[c]);
      if (l !== level[c]) gather = true;
      level[c] = l;
      v.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2).applyMatrix4(inv);
      const r = Math.hypot(CELL / 2, CELL / 2, (b.y1 - b.y0) / 2);
      const d = -v.z;
      const seen = d > -r && Math.abs(v.x) <= d * tanH + r * kH && Math.abs(v.y) <= d * tanV + r * kV;
      next[c] = !seen ? UNSEEN : l;
    }
    let changed = false;
    for (let c = 0; c < nCells; c++) {
      if (next[c] !== state[c]) changed = true;
      state[c] = next[c];
      (cellState.array as number[])[c] = state[c];
    }
    if (changed) {
      // a static chunk with no cell in view at its level's states draws nothing: leave it out
      for (const s of sorted) for (const p of s.placed) if (!p.dynamic) p.mesh.visible = p.cells!.some((c) => p.level.states.includes(state[c]));
    }
    byDistance.sort((a, b) => dist[a] - dist[b]);
    if (!gather) {
      // the turn since the gather (the angle of the rotation between the two frames, from its trace) and the move
      const tr = e[0] * at[0] + e[1] * at[1] + e[2] * at[2] + e[4] * at[4] + e[5] * at[5] + e[6] * at[6] + e[8] * at[8] + e[9] * at[9] + e[10] * at[10];
      const turn = Math.acos(Math.min(1, Math.max(-1, (tr - 1) / 2)));
      const move = Math.hypot(e[12] - at[12], e[13] - at[13], e[14] - at[14]);
      if (turn < SLACK.turn && move < SLACK.move) return void refill(tanV, tanH, kV, kH, false);
    }
    at.set(e);
    at[16] = cam.fov;
    at[17] = cam.aspect;
    for (let c = 0; c < nCells; c++) {
      const b = cellBox[c];
      v.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2).applyMatrix4(inv);
      // the cell's sphere grown by the slack, as an instance's is (refill)
      const r = Math.hypot(CELL / 2, CELL / 2, (b.y1 - b.y0) / 2) + (v.length() + SLACK.move) * SLACK.turn * 1.02 + SLACK.move;
      const d = -v.z;
      gathered[c] = d > -r && Math.abs(v.x) <= d * tanH + r * kH && Math.abs(v.y) <= d * tanV + r * kV ? level[c] : UNSEEN;
    }
    refill(tanV, tanH, kV, kH, true);
  };
  assign();
  ctx.onFrame((dt) => {
    // the detail rung's reach, eased (a cell's level changing makes the gather run again, as a zoom does)
    if (reach !== reachTo) reach = reachTo > reach ? Math.min(reachTo, reach + REACH_RATE * dt) : Math.max(reachTo, reach - REACH_RATE * dt);
    assign();
  });
  // the procession's head along its route, from its clock (probe-procession.ts runs its own frame hook first)
  const still = q.get('wave') === '0';
  const follow = () => {
    if (still) return void (procOn.value = 0);
    const c = procession.clock();
    const head = ROUTE.head + ROUTE.walk * c;
    procHead.value = Math.min(head, ROUTE.end);
    const stood = head - ROUTE.end;
    procOn.value = 1 - Math.min(1, Math.max(0, (stood - 4) / 8));
  };
  follow();
  ctx.onFrame(follow);


  // every refilled level is drawn (with no instance) in the engine's first, unseen frame, so its build and pipeline
  // are made before the reveal (the core's mount: ctx.hold, then compileAsync, then that frame): three makes them on a
  // mesh's first draw, and on the first frame at 40 m that was 0.8 to 1.4 s (his freeze on zooming in). The meshes
  // share their builds (crowdInstance), so this is about ten. After two drawn frames the empty ones are left out.
  const offWarm = ctx.onFrame(() => {
    if (++shownFrames < 3) return;
    offWarm();
    for (const s of sorted) for (const p of s.placed) if (p.dynamic) p.mesh.visible = p.geometry.instanceCount > 0;
  });
  // STATIC VIEW (November 6, the screens' broadcast: broadcast.ts). A draw from another camera than the island's must
  // not gather: the refilled levels hold what the island's camera sees (with its slack), so a second camera's gather
  // would refill them twice a frame, and the next frame's gather would find its list changed and send it again. So for
  // such a draw every cell in that camera's view (a box test of the cell, grown by CULL_R) is put at the distant level
  // and every other out of view, in the cell states the static levels read (the distant people, the far chairs, palms
  // and olives: the levels that hold every instance of their chunk), the refilled levels are left out, the static
  // chunks with no cell in that view too, and after the draw the states and every mesh's visibility are put back as
  // the island's camera had them. Nothing is gathered, refilled or sent but the states' one array (the static levels'
  // draws send it on every frame anyway). With a null camera every cell is drawn (the reveal's compile). The palms' and
  // olives' far cards are made to be seen from beyond LOW: under a long lens they stood over the heads as big pale
  // flags, so a draw may leave them out (`branches` false; the broadcast does).
  const viewStates = cellState.array as number[];
  const keptStates = new Float32Array(viewStates.length);
  const viewFrustum = new Frustum(), viewM = new Matrix4(), viewBox = new Box3();
  const allPlaced = (): Placed[] => sorted.flatMap((s) => s.placed);
  const branchKinds = new Set(sorted.filter((s) => s.kind.name === 'palms' || s.kind.name === 'olives').flatMap((s) => s.placed));
  const staticView = (cam: Camera | null, fn: () => void, branches: boolean | 'none' = true): void => {
    const placedNow = allPlaced();
    const shown = placedNow.map((p) => p.mesh.visible);
    for (let c = 0; c < viewStates.length; c++) keptStates[c] = viewStates[c];
    if (cam) {
      cam.updateMatrixWorld();
      viewFrustum.setFromProjectionMatrix(viewM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
    }
    for (let c = 0; c < Math.min(nCells, keptStates.length); c++) {
      const b = cellBox[c];
      viewBox.min.set(b.x0 - CULL_R, b.y0 - CULL_R, b.z0 - CULL_R);
      viewBox.max.set(b.x1 + CULL_R, b.y1 + CULL_R, b.z1 + CULL_R);
      viewStates[c] = branches !== 'none' && (!cam || viewFrustum.intersectsBox(viewBox)) ? 0 : UNSEEN;
    }
    for (const p of placedNow) p.mesh.visible = !p.dynamic && branches !== 'none' && (branches || !branchKinds.has(p)) && p.cells!.some((c) => p.level.states.includes(viewStates[c]));
    try {
      fn();
    } finally {
      for (let c = 0; c < viewStates.length; c++) viewStates[c] = keptStates[c];
      placedNow.forEach((p, k) => (p.mesh.visible = shown[k]));
    }
  };
  // for measuring: ?crowddebug lays the levels and their state on globalThis.__crowdDebug (fronds.ts lays the renderer)
  if (q.has('crowddebug')) (globalThis as unknown as { __crowdDebug?: unknown }).__crowdDebug = { renderer: ctx.renderer, world: ctx.world, scene: ctx.scene, shadows: ctx.shadows, sorted, state, refills: () => refills };
  const tris = (g: BufferGeometry) => (g.index ? g.index.count / 3 : 0);
  return {
    staticView,
    palms,
    olives,
    hats,
    hoods,
    backpacks: packs,
    bags,
    cells: nCells,
    triangles: Object.fromEntries(Object.values(kinds).map((k) => [k.name, k.levels.map((l) => tris(l.geometry))])),
    census: () => {
      const n = [0, 0, 0, 0, 0, 0];
      for (let c = 0; c < nCells; c++) n[state[c]]++;
      return {
        distant: n[0],
        far: n[1],
        low: n[2],
        mid: n[3],
        near: n[4],
        unseen: n[UNSEEN],
        // the instances each level's draws hold (a static chunk's, whole, while it is drawn)
        drawn: Object.fromEntries(sorted.map((s) => [s.kind.name, s.kind.levels.map((l) => s.placed.reduce((t, p) => t + (p.level === l && p.mesh.visible ? p.geometry.instanceCount : 0), 0))])),
      };
    },
  };
}
