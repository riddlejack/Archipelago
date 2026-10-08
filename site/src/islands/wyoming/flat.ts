// Wyoming island, the flat cut (?cut=flat): the museum diorama.
//
// A FLAT SLAB of the valley's sage flat at the ranch gate, at true scale: 90 m across (north to south) and 120 m
// deep (east to west), the gate photograph's eye (the phone's GPS fix, on the ranch road) at its centre. On it:
// the highway the map gives (WorldCover's built strip, 50 m east of the gate: it crosses the slab's near corner),
// the ranch road and the log gate his frame gives (wyoming-20250808-002: placed from that frame's solved lens, see
// GATE below), the sage as the built leaf geometry (sage/), dry grass between. Its cut faces are soil over the
// valley's outwash gravel.
// CUT TIGHT (ISLANDS.md section 9: size the slab so its signature is large): the sage is a metre tall, and a slab
// seen whole in a window 4000 px wide gives a bush 30 px on 120 m and 18 px on 200 m. The wider cut is a second
// address, ?cut=flat&slab=wide (150 x 200 m: the highway then lies right across it); any other by &west= &east=
// &south= &north=. The backdrop's proportions and the first view follow the slab's size.
//
// THE BACKDROP. At the slab's far (west) edge the Teton range stands as a relief wall, as a natural-history diorama
// has it. Built on the CPU at load from the same sheets the other cuts draw: for each of `cols` bearings from the
// eye a ray is marched out over the real ground (10 m on the range) and the apparent elevation angle of every
// sample kept, refraction's lift included as the ground's own vertex stage has it; `rows` vertices are then laid
// from the wall's foot to that bearing's skyline, each where its own elevation angle first meets ground. A vertex
// is drawn ON ITS OWN LINE OF SIGHT from the eye, pulled in to the wall: so from the eye every direction is true
// (the skyline at its true elevation angle: 5.5 degrees at the Grand, which is 5.7 m of wall 60 m off), and from
// anywhere else it is plainly a backdrop. Depth is what is compressed: the wall's face stands `depth` metres
// proud of its back for ground nearer than the range's foot (real east `front`) and falls back to nothing by the
// far side of the crest (`back`), so nearer peaks stand in front of farther ones (a relief, 3 m deep on the
// 120 m slab); the wall is `base` thick behind that at its middle and `curve` thicker at its ends (shallowly
// curved toward the eye). Its back is a plain panel flush with the slab's back face, its top a chamfer that falls away behind the
// skyline (never seen from in front below 45 degrees), its two ends cut along the line of sight.
// Each vertex carries the REAL place it shows, and the face is painted by the ground's own fragment stage
// (ground.ts surfaceColour) at that place: the snow, the glaciers, the rock, the baked shadow of 3:44 pm and the
// hour's cloud, through the air as the eye at the gate sees it (the camera in real space is held at the eye).
//
// No apron, no bowl: nothing between the slab's sage and the wall. The valley floor between the gate and the
// range's foot is the wall's lowest metre and a half (it is seen edge on).
//
// FRAME TIME. The ground is one mesh of 11,000 vertices. The backdrop's lattice is made once; in the orbit its paint
// is BAKED: the ground's fragment stage (forty lookups, the air, ten shafts) is run over the lattice's own
// (column, row) plane into a 4096 x 512 picture, at mount and again every ten seconds of island time (the hour's
// cloud drifts 30 m in that: a hundredth of a pixel of the wall), and the wall's face reads that picture. Drawn
// directly, its triangles (smaller than a pixel from the first view) cost 7.6 ms of an 11 ms frame. A posed camera
// (?view=gate) stands at the eye with the wall across its whole window and is the skyline's check: there the face
// is painted directly on a finer lattice. The sage's selection (sage/index.ts update: which plants, how many
// blades each) is NOT run every frame: see `driveSage`.
//
// ?world=ring (a PROBE, world.ts): the backdrop off, and the real ground round the slab at true scale and true
// place in its frame, the range 18 to 22 km off; &floor=haze|valley|sunk; a lens rule that holds the range in the
// window from the orbit. The head of world.ts has its switches.
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  DataTexture,
  DataUtils,
  DoubleSide,
  Group,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  NoColorSpace,
  OrthographicCamera,
  PerspectiveCamera,
  RedFormat,
  RenderTarget,
  Scene,
  SphereGeometry,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { IslandContext, IslandDef } from '../types';
import record from './data/record.json';
import { AIR, AIR_RAYS, makeAir, type AirParams } from './air';
import { CLOUDS, beamOfSun, makeClouds, type Clouds } from './clouds';
import { nearEarth } from './earth';
import { PALETTE, makeTextures, makeUniforms, surfaceColour, type GroundTextures, type GroundUniforms } from './ground';
import { DATA, HILL_BACK, RANGE, REFRACTION, trueCut, type Rect } from './remap';
import { createSage, type Sage, type Trail } from './sage';
import { mountGrove, type Grove } from './trees/grove';
import groveTest from './trees/grove-test.json';
import { BLEND, Terrain, loadSheets } from './sheets';
import { makeHour, type Hour } from './sky';
import { GATE_FALLBACK, axes, downVantage, poseFor, poseVantage, readPoses, type Pose, type Vantage } from './views';
import { makeLens, makeRing, readWorld, type WorldRing } from './world';

// TSL's published types are narrower than its nodes: the graph is checked by running it on both backends.
/* eslint-disable @typescript-eslint/no-explicit-any */
const { abs, attribute, clamp, dFdx, dFdy, dot, float, floor, fract, length, max, min, mix, normalize, positionLocal, smoothstep, step, texture, uv, vec2, vec3 } = TSL as any;
type N = any;

/** The round-two instant (far.ts, world.ts): 11 August 2025, 16:41 MDT. */
const WORLD_UTC = '2025-08-11T22:41:00Z';

/** The slab, metres from the gate: 90 across, 120 deep, the gate photograph's eye at its centre; and the wider cut (?slab=wide). */
export const FLAT_SLAB: Rect = { west: -60, east: 60, south: -45, north: 45 };
export const FLAT_WIDE: Rect = { west: -100, east: 100, south: -75, north: 75 };

/** The backdrop (the head of this file). */
export interface BackdropSpec {
  cols: number;
  rows: number;
  /** Metres the relief stands proud of the wall's own body, at most (as given here: on the wide cut; they follow the slab's size). */
  depth: number;
  /** The wall's body behind the relief: metres at its middle, and how much more at its ends (likewise). */
  base: number;
  curve: number;
  /** Real east where the relief starts to fall back (the range's foot) and where it has fallen back whole (behind the crest). */
  front: number;
  back: number;
  /**
   * Metres the valley's trees stand over the ground (0: bare ground, as the sheets have it). The sheets are bare
   * earth; WorldCover says where trees are. Within 9 km of the eye a tree cell is marched as ground this much
   * higher (uneven at the size of a crown), so the cottonwoods of his gate frame stand as a dark band along the
   * range's foot, in the forest's paint. MODELLED: their height is not measured. OFF (0) by default: a face of
   * the raised ground shows one real place from top to bottom, so the band comes out a flat-topped hedge with the
   * ground's colours drawn up it in streaks (seen at the gate camera, 15 m); trees want their own paint by height.
   */
  canopy: number;
}
export const BACKDROP: BackdropSpec = { cols: 2560, rows: 112, depth: 5, base: 0.8, curve: 3.2, front: -14000, back: -24000, canopy: 0 };

/**
 * THE GATE, from his frame (wyoming-20250808-002, the solved lens of data/poses.json: heading 276.16, pitch 5.09,
 * 1549.5 px to the focal length at 2200 wide). The posts' feet stand 4.2 degrees under the horizon of an eye
 * about 1.45 m over the road (a phone at a windscreen): 20 m off. Three posts across the view (13.3 degrees left
 * of the axis, 10.7 and 29.7 right), their tops 18 to 21 degrees up (8.2 to 9.2 m), the beam 16 degrees up
 * (7.2 m), the road through the left bay, a pole gate across the right one, braces as the frame has them.
 * READ FROM ONE PHOTOGRAPH, not surveyed: good to a metre or two in distance and half a metre in height.
 */
const GATE = { ahead: 20, heading: 276.16, left: -4.74, mid: 3.78, right: 11.4, tall: [8.2, 9.2, 8.6] as const, beam: 7.2 };

/** The ranch road's middle line (east, north), drawn from his frame: from the highway through the eye and the gate's left bay, bending a little north beyond. */
const ROAD: [number, number][] = [
  [52, -4],
  [0, 0],
  [-20.1, 1.7],
  [-58, 3.2],
  [-104, 9],
];
const ROAD_HALF = 2.3;
/** The highway, from the map (WorldCover's built strip): a line through (50, 0) leaning north-north-east; 11 m of asphalt. */
const HIGHWAY: [[number, number], [number, number]] = [
  [9, -125],
  [91, 125],
];
const HWY_HALF = 5.5;

/** Linear albedo. Gravel: the road in his gate frame is about the family frame's trail earth (PALETTE.bare) and a little paler. */
const TONE = {
  gravel: [0.33, 0.305, 0.265],
  asphalt: [0.095, 0.094, 0.098],
  yellow: [0.5, 0.36, 0.05],
  white: [0.55, 0.55, 0.53],
  // (his gate frame: the posts are weathered grey, about sRGB 97, 105, 100 with the early afternoon sun across them)
  log: [0.17, 0.13, 0.1],
  logGrey: [0.27, 0.255, 0.235],
  // dry August grass between the brush: his gate frame's verge, about sRGB 153, 159, 123
  grass: [0.2, 0.2, 0.115],
  board: [0.05, 0.046, 0.042],
  topsoil: [0.06, 0.046, 0.034],
  silt: [0.2, 0.165, 0.13],
  matrix: [0.2, 0.175, 0.145],
  // quartzite, grey and tan, the odd dark volcanic and pink granite: the Snake's outwash
  cobble: [
    [0.29, 0.28, 0.27],
    [0.27, 0.23, 0.185],
    [0.12, 0.115, 0.112],
    [0.29, 0.24, 0.215],
  ],
} as const;

const c3 = (c: readonly number[]): N => vec3(c[0], c[1], c[2]);
const smooth01 = (t: number): number => {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
};
/** Metres from (e, n) to the segment a-b. */
const segDistance = (e: number, n: number, a: readonly number[], b: readonly number[]): number => {
  const bx = b[0] - a[0];
  const by = b[1] - a[1];
  const h = Math.min(1, Math.max(0, ((e - a[0]) * bx + (n - a[1]) * by) / Math.max(1e-6, bx * bx + by * by)));
  return Math.hypot(e - a[0] - bx * h, n - a[1] - by * h);
};
const roadDistance = (e: number, n: number): number => {
  let d = Infinity;
  for (let k = 1; k < ROAD.length; k++) d = Math.min(d, segDistance(e, n, ROAD[k - 1], ROAD[k]));
  return d;
};
/** The same, as a node: `p` a vec2 (east, north). */
const segNode = (p: N, a: readonly number[], b: readonly number[]): N => {
  const pa = p.sub(vec2(a[0], a[1]));
  const ba = vec2(b[0] - a[0], b[1] - a[1]);
  const h = clamp(dot(pa, ba).div(Math.max(1e-6, (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2)), 0, 1);
  return length(pa.sub(ba.mul(h)));
};
/** Two numbers 0..1 for a lattice cell (earth.ts's hash). */
const hash = (cell: N, ox: number, oy: number): N => {
  const p = cell.sub(floor(cell.div(1024)).mul(1024)).add(vec2(ox, oy));
  const p3 = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973)));
  const q = p3.add(dot(p3, vec3(p3.y, p3.z, p3.x).add(33.33)));
  return fract(vec2(q.x.add(q.y), q.x.add(q.z)).mul(vec2(q.z, q.y)));
};

// ---------------------------------------------------------------------------------------------------------
// the backdrop

export interface Backdrop {
  face: BufferGeometry;
  shell: BufferGeometry;
  /** Real east of the wall's front foot at a north: nothing grows behind it. */
  footEast: (north: number) => number;
  /** The wall's top against north (world y; CREST values from the slab's south edge to its north), and the real east it stands at, for its shadow. */
  crest: Float32Array;
  crestEast: number;
  /** The highest the wall stands (world y), and the skyline's highest elevation angle from the eye, degrees. */
  top: number;
  skylineDeg: number;
  triangles: number;
  ms: number;
}
const CREST = 1024;

export async function buildBackdrop(terrain: Terrain, rect: Rect, eye: [number, number, number], o: BackdropSpec): Promise<Backdrop> {
  const t0 = performance.now();
  const { cols, rows } = o;
  // the range's own sheet read directly where it is the whole ground (most of the march), the one ground elsewhere
  const rs = terrain.sheets.range;
  const lo = RANGE.west + BLEND;
  const hi = RANGE.east - BLEND;
  const H = (e: number, n: number): number => {
    if (e > hi || e < lo) return terrain.heightAt(e, n);
    let fi = (e - rs.west) / rs.cell - 0.5;
    let fj = (rs.north - n) / rs.cell - 0.5;
    fi = fi < 0 ? 0 : fi > rs.w - 1 ? rs.w - 1 : fi;
    fj = fj < 0 ? 0 : fj > rs.h - 1 ? rs.h - 1 : fj;
    const i = Math.min(rs.w - 2, Math.floor(fi));
    const j = Math.min(rs.h - 2, Math.floor(fj));
    const a = fi - i;
    const b = fj - j;
    const k = j * rs.w + i;
    const d = rs.data;
    const top = d[k] + (d[k + 1] - d[k]) * a;
    const bot = d[k + rs.w] + (d[k + rs.w + 1] - d[k + rs.w]) * a;
    return top + (bot - top) * b;
  };
  // the trees' tops (BackdropSpec.canopy): the cover's tree cells eased across their 10 m, a crown's lumps on top
  const cg = terrain.sheets.coverGrid;
  const cover = terrain.sheets.cover;
  const tree = (i: number, j: number): number => (cover[Math.min(cg.h - 1, Math.max(0, j)) * cg.w + Math.min(cg.w - 1, Math.max(0, i))] === 10 ? 1 : 0);
  const lump = (x: number, y: number): number => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const h = (a: number, b: number): number => {
      let v = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0;
      v = Math.imul(v ^ (v >>> 13), 1274126177);
      return ((v ^ (v >>> 16)) >>> 0) / 4294967295;
    };
    const fx = smooth01(x - i);
    const fy = smooth01(y - j);
    const a = h(i, j) + (h(i + 1, j) - h(i, j)) * fx;
    const b = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * fx;
    return a + (b - a) * fy;
  };
  const canopy = (e: number, n: number): number => {
    const fi = (e - cg.west) / cg.cell - 0.5;
    const fj = (cg.north - n) / cg.cell - 0.5;
    const i = Math.floor(fi);
    const j = Math.floor(fj);
    const a = fi - i;
    const b = fj - j;
    const m = (tree(i, j) * (1 - a) + tree(i + 1, j) * a) * (1 - b) + (tree(i, j + 1) * (1 - a) + tree(i + 1, j + 1) * a) * b;
    if (m <= 0.3) return 0;
    return smooth01((m - 0.3) / 0.45) * o.canopy * (0.5 + 0.35 * lump(e / 6.5, n / 6.5) + 0.3 * lump(e / 19 + 7, n / 19 + 3));
  };
  const K = REFRACTION.k / (2 * REFRACTION.R);
  const eb = rect.west;
  const W = rect.north - rect.south;
  const tanA = Math.max(rect.north - eye[1], eye[1] - rect.south) / (eye[0] - eb);
  // where there is ground to march over: to the line behind the crest the hill cut's rim stands on, inside the sheets' other edges
  const endE = Math.max(HILL_BACK, DATA.west + 60) + 10;
  const endS = DATA.south + 60;
  const endN = DATA.north - 60;

  const pos = new Float32Array(cols * rows * 3);
  const real = new Float32Array(cols * rows * 3);
  const MAXS = 16384;
  const R = new Float64Array(MAXS);
  const T = new Float64Array(MAXS);
  // per column, for the shell and the shadow
  const backN = new Float64Array(cols);
  const thickTop = new Float64Array(cols);
  let top = -Infinity;
  let skyTan = -Infinity;
  const crest = new Float32Array(CREST).fill(-1e3);
  let crestEastSum = 0;

  for (let i = 0; i < cols; i++) {
    if (i % 192 === 191) await new Promise((r) => setTimeout(r, 0));
    const nb = rect.south + (W * i) / (cols - 1);
    backN[i] = nb;
    const de = eb - eye[0];
    const dn = nb - eye[1];
    const rb = Math.hypot(de, dn);
    const ue = de / rb;
    const un = dn / rb;
    const body = o.base + o.curve * (dn / -de / tanA) ** 2;
    const thick0 = body + o.depth;
    const r0 = (eb + thick0 - eye[0]) / ue;
    // ---- the march: every sample's apparent elevation (its tangent) from the eye
    let m = 0;
    let r = r0;
    let best = -Infinity;
    while (m < MAXS) {
      const e = eye[0] + ue * r;
      const n = eye[1] + un * r;
      if (e < endE || n < endS || n > endN) break;
      const t = (H(e, n) + (o.canopy > 0 && r < 9000 ? canopy(e, n) : 0) + K * r * r - eye[2]) / r;
      R[m] = r;
      T[m] = t;
      if (t > best) best = t;
      m++;
      r += r < 600 ? 1.5 : r < 3600 ? r * 0.0025 : 9;
    }
    // ---- the skyline to a metre of ground: wherever a sample came within 12 m of the highest, the stretch round it again, finely
    let sky = best;
    let skyR = R[0];
    for (let k = 0; k < m; k++) {
      if (T[k] === best) skyR = R[k];
      if (T[k] < best - 0.0006 || R[k] < 3600) continue;
      const a = R[Math.max(0, k - 1)];
      const b = R[Math.min(m - 1, k + 1)];
      for (let rr = a; rr <= b; rr += 1) {
        const t = (H(eye[0] + ue * rr, eye[1] + un * rr) + K * rr * rr - eye[2]) / rr;
        if (t > sky) {
          sky = t;
          skyR = rr;
        }
      }
    }
    if (sky > skyTan) skyTan = sky;
    // ---- the rows: from just under the ground at the wall's foot to the skyline, each where its angle first meets ground
    const bot = T[0] - 0.6 / r0;
    let k = 0;
    for (let j = 0; j < rows; j++) {
      const tau = j === rows - 1 ? sky : bot + ((sky - bot) * j) / (rows - 1);
      while (k < m && T[k] < tau) k++;
      const hit = k === 0 ? R[0] : k === m ? skyR : R[k - 1] + ((R[k] - R[k - 1]) * (tau - T[k - 1])) / (T[k] - T[k - 1]);
      const e = eye[0] + ue * hit;
      const n = eye[1] + un * hit;
      const g = Math.min(1, Math.max(0, (o.front - e) / (o.front - o.back)));
      const thick = body + o.depth * (1 - g);
      const rho = (eb + thick - eye[0]) / ue;
      const q = (i * rows + j) * 3;
      // world: x north, y up, z east (the slab is centred on the eye's east and north: flatCut)
      pos[q] = eye[1] + un * rho - (rect.south + rect.north) / 2;
      pos[q + 1] = eye[2] + tau * rho;
      pos[q + 2] = eb + thick - (rect.west + rect.east) / 2;
      real[q] = e;
      real[q + 1] = n;
      real[q + 2] = H(e, n);
      if (j === rows - 1) {
        thickTop[i] = thick;
        if (pos[q + 1] > top) top = pos[q + 1];
        const bin = Math.round(((eye[1] + un * rho - rect.south) / W) * (CREST - 1));
        if (bin >= 0 && bin < CREST && pos[q + 1] > crest[bin]) crest[bin] = pos[q + 1];
        crestEastSum += eb + thick;
      }
    }
  }
  // bins no column fell in take their neighbour's
  for (let b = 1; b < CREST; b++) if (crest[b] < -999 && crest[b - 1] > -999 && b < CREST - 1 && crest[b + 1] > -999) crest[b] = (crest[b - 1] + crest[b + 1]) / 2;

  const face = new BufferGeometry();
  face.setAttribute('position', new BufferAttribute(pos, 3));
  face.setAttribute('real', new BufferAttribute(real, 3));
  // where a vertex is on the lattice's own plane: column and row, 0..1 (the baked picture's coordinates)
  const lat = new Float32Array(cols * rows * 2);
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      lat[(i * rows + j) * 2] = i / (cols - 1);
      lat[(i * rows + j) * 2 + 1] = j / (rows - 1);
    }
  }
  face.setAttribute('lat', new BufferAttribute(lat, 2));
  const ix = new Uint32Array((cols - 1) * (rows - 1) * 6);
  let w = 0;
  for (let i = 0; i < cols - 1; i++) {
    for (let j = 0; j < rows - 1; j++) {
      const a = i * rows + j;
      const b = a + rows;
      // counter-clockwise seen from the east (the eye's side)
      ix[w++] = a;
      ix[w++] = b;
      ix[w++] = a + 1;
      ix[w++] = b;
      ix[w++] = b + 1;
      ix[w++] = a + 1;
    }
  }
  face.setIndex(new BufferAttribute(ix, 1));

  // ---- the shell: the chamfer behind the skyline, the back panel, the two cut ends (plain; `nrm` is real space: east, north, up)
  const sp: number[] = [];
  const sn: number[] = [];
  const si: number[] = [];
  const cz = eb - (rect.west + rect.east) / 2;
  const cx0 = (rect.south + rect.north) / 2;
  const push = (x: number, y: number, z: number, ne: number, nn: number, nu: number): number => {
    sp.push(x, y, z);
    sn.push(ne, nn, nu);
    return sp.length / 3 - 1;
  };
  const backTop = new Float64Array(cols);
  const backFoot = new Float64Array(cols);
  for (let i = 0; i < cols; i++) {
    const q = (i * rows + rows - 1) * 3;
    backFoot[i] = terrain.heightAt(eb, backN[i]);
    backTop[i] = Math.max(backFoot[i] + 0.4, pos[q + 1] - thickTop[i]);
  }
  // the chamfer: from the skyline's own vertices down and back to the panel's top
  for (let i = 0; i < cols; i++) {
    const q = (i * rows + rows - 1) * 3;
    const a = push(pos[q], pos[q + 1], pos[q + 2], -0.707, 0, 0.707);
    const b = push(backN[i] - cx0, backTop[i], cz - 0.02, -0.707, 0, 0.707);
    if (i > 0) si.push(a - 2, a, b - 2, b - 2, a, b);
  }
  // the back panel, a hair outside the slab's back face and overlapping its top
  for (let i = 0; i < cols; i++) {
    const a = push(backN[i] - cx0, backTop[i], cz - 0.02, -1, 0, 0);
    const b = push(backN[i] - cx0, backFoot[i] - 0.3, cz - 0.02, -1, 0, 0);
    if (i > 0) si.push(a - 2, b - 2, a, a, b - 2, b);
  }
  // the ends: a fan from the panel's foot over the face's own profile
  for (const i of [0, cols - 1]) {
    const sgn = i === 0 ? -1 : 1;
    const c = push(backN[i] - cx0, backFoot[i] - 0.3, cz - 0.02, 0, sgn, 0);
    let prev = -1;
    for (let j = 0; j < rows; j++) {
      const q = (i * rows + j) * 3;
      const v = push(pos[q], pos[q + 1], pos[q + 2], 0, sgn, 0);
      if (prev >= 0) si.push(c, prev, v);
      prev = v;
    }
    const t = push(backN[i] - cx0, backTop[i], cz - 0.02, 0, sgn, 0);
    si.push(c, prev, t);
  }
  const shell = new BufferGeometry();
  shell.setAttribute('position', new BufferAttribute(new Float32Array(sp), 3));
  shell.setAttribute('nrm', new BufferAttribute(new Float32Array(sn), 3));
  shell.setIndex(new BufferAttribute(new Uint32Array(si), 1));

  const footEast = (north: number): number => {
    const tp = (north - eye[1]) / (eye[0] - eb - o.base - o.depth) / tanA;
    return eb + o.base + o.curve * tp * tp + o.depth;
  };
  return { face, shell, footEast, crest, crestEast: crestEastSum / cols, top, skylineDeg: (Math.atan(skyTan) * 180) / Math.PI, triangles: ix.length / 3 + si.length / 3, ms: performance.now() - t0 };
}

/** No backdrop (?world=): nothing at the far edge, no shadow from it, the sage to the slab's edge. */
function noBackdrop(rect: Rect): Backdrop {
  return { face: new BufferGeometry(), shell: new BufferGeometry(), footEast: () => -Infinity, crest: new Float32Array(CREST).fill(-100), crestEast: rect.west - 1, top: 0, skylineDeg: 0, triangles: 0, ms: 0 };
}

// ---------------------------------------------------------------------------------------------------------
// materials

/** What every plain thing on the slab is lit by: the engine's sun and fill as the ground has them (ground.ts), the hour's veil over the sun. */
interface Light {
  U: GroundUniforms;
  /** The sun's share through the hour's veil, what is left of the blue fill, the overcast's light from above. */
  sunShare: N;
  fill: N;
  overcast: N;
}
/** Lambert on a real-space unit normal: irradiance over pi, `lit` the sun's share that reaches the point. */
const lightOn = (L: Light, nReal: N, lit: N): N => {
  const { U } = L;
  const nl = max(dot(nReal, U.sun), 0);
  const lean = normalize(vec3(U.sun.xy.mul(-0.45), 1));
  const hemi = mix(U.groundE, U.skyE, dot(nReal, lean).mul(0.5).add(0.5));
  return U.sunE
    .mul(nl.mul(lit).mul(L.sunShare))
    .add(hemi.mul(L.fill).add(L.overcast.mul(nReal.z.mul(0.5).add(0.5))))
    .mul(1 / Math.PI);
};

/** A log that throws a shadow on the ground: its two ends (east, north, up) and its radius. */
interface Caster {
  a: [number, number, number];
  b: [number, number, number];
  r: number;
}

interface SlabOptions {
  e0: number;
  n0: number;
  rect: Rect;
  /** Toward the sun, real space, as the engine has it at mount. */
  sun: [number, number, number];
  casters: Caster[];
  crest: DataTexture;
  crestEast: number;
  /** How much of the full stand the plants are (the paint that stands in for them at small sizes follows it). */
  stand: number;
  /**
   * The orbit's ground: its plants stand as geometry at every size the orbit allows and its camera never comes
   * within 100 m, so earth.ts's painted crowns, its straws and its finest stones are left out of the graph.
   */
  far: boolean;
}

/** The slab's ground: earth.ts's near earth (silt, stones, straws, dry grass; the sage as paint only where the plants have stopped), the road, the highway. */
function slabMaterial(tex: GroundTextures, L: Light, o: SlabOptions): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.name = 'wyoming flat ground';
  const { U } = L;
  const P = vec3(positionLocal.z.add(o.e0), positionLocal.x.add(o.n0), positionLocal.y).toVarying('wyFlatP');
  const p = P.xy;
  const noise = tex.noise;
  const n0 = texture(noise, p.div(3.1).add(vec2(0.53, 0.29)));
  const n1 = texture(noise, vec2(p.x.mul(0.857).sub(p.y.mul(0.515)), p.x.mul(0.515).add(p.y.mul(0.857))).div(47));
  const n2 = texture(noise, vec2(p.x.mul(0.391).add(p.y.mul(0.921)), p.y.mul(0.391).sub(p.x.mul(0.921))).div(331).add(vec2(0.37, 0.11)));
  // metres of ground to a device pixel
  const fw = max(length(dFdx(p)), length(dFdy(p)));

  // ---- where the roads are
  let dRoad: N = float(1e3);
  for (let k = 1; k < ROAD.length; k++) dRoad = min(dRoad, segNode(p, ROAD[k - 1], ROAD[k]));
  const dHwy = segNode(p, HIGHWAY[0], HIGHWAY[1]);
  const wob = n0.r.sub(0.5).mul(0.7).add(n1.g.sub(0.5).mul(0.5));
  const hwy = float(1).sub(smoothstep(HWY_HALF - 0.03, HWY_HALF + 0.03, dHwy.add(n0.g.sub(0.5).mul(0.08))));
  const shoulder = float(1).sub(smoothstep(HWY_HALF + 1.3, HWY_HALF + 2.5, dHwy.add(wob))).mul(float(1).sub(hwy));
  const road = float(1).sub(smoothstep(ROAD_HALF - 0.35, ROAD_HALF + 0.3, dRoad.add(wob.mul(0.8)))).mul(float(1).sub(hwy));
  const paved = max(max(road, hwy), shoulder);
  // the verge: a few metres of grass and little sage beside either
  const verge = float(1).sub(smoothstep(0.2, 4, min(dRoad.sub(ROAD_HALF), dHwy.sub(HWY_HALF + 2)).add(wob)));

  // ---- the earth, and dry grass on it in drifts
  const grass = clamp(float(0.5).add(n2.g.sub(0.5).mul(1.2)).add(n1.r.sub(0.5).mul(0.5)).add(verge.mul(0.4)), 0.1, 0.95).mul(float(1).sub(paved));
  const grow = float(1).sub(paved).mul(float(1).sub(verge.mul(0.85))).mul(o.stand);
  const near = nearEarth(P, noise, U, grow, grass, o.far ? { crowns: false, litter: false } : {});
  const far = mix(c3(PALETTE.sage), c3(PALETTE.grass), 0.55).mul(float(0.86).add(n2.r.mul(0.28)));
  let albedo: N = mix(far, near.albedo, near.weight);
  let slope: N = near.slope.mul(near.weight);
  // (earth.ts's grass is single tufts, a hand across: from the orbit they are under a pixel, so the drifts are also laid as their mean colour)
  const drift = smoothstep(0.34, 0.66, n1.g.mul(0.55).add(n2.r.mul(0.3)).add(n0.r.mul(0.15)).add(verge.mul(0.25)));
  const tuftless = smoothstep(0.012, 0.05, fw);
  albedo = mix(albedo, c3(TONE.grass).mul(float(0.78).add(n0.g.mul(0.3)).add(n1.r.mul(0.2))), drift.mul(0.62).mul(tuftless).mul(float(1).sub(paved)));

  // ---- gravel: the ranch road (two wheel lines packed a little darker, loose stone between and beside), the highway's shoulders
  const g0 = texture(noise, p.div(0.37).add(vec2(0.19, 0.71)));
  const g1 = texture(noise, p.div(2.3).add(vec2(0.63, 0.27)));
  const fine = float(1).sub(smoothstep(0.02, 0.09, fw));
  const pebble = smoothstep(0.62, 0.74, g0.g).sub(float(1).sub(smoothstep(0.26, 0.38, g0.r)).mul(0.8)).mul(fine);
  const wheel = float(1).sub(smoothstep(0.28, 0.62, abs(dRoad.sub(0.86))));
  const gravel = c3(TONE.gravel).mul(float(0.88).add(g1.r.sub(0.5).mul(0.3)).add(n1.r.sub(0.5).mul(0.16)).add(pebble.mul(0.2)).sub(wheel.mul(road).mul(0.1)));
  albedo = mix(albedo, gravel, max(road, shoulder.mul(0.9)));
  // ---- asphalt, its paint: a double yellow middle line, a white line each side 3.6 m out
  const line = (at: number, half: number): N => float(1).sub(smoothstep(half, fw.mul(0.7).add(half), abs(dHwy.sub(at)))).mul(min(float(half * 2).div(max(fw, 1e-3)), 1));
  const tar = c3(TONE.asphalt).mul(float(0.84).add(g1.g.sub(0.5).mul(0.24)).add(g0.r.sub(0.5).mul(0.2).mul(fine)).add(n1.g.sub(0.5).mul(0.14)));
  const painted = mix(mix(tar, c3(TONE.yellow), line(0.16, 0.055).mul(0.85)), c3(TONE.white), line(3.6, 0.06).mul(0.8));
  albedo = mix(albedo, painted, hwy);
  slope = mix(slope, g0.ba.sub(0.5).mul(0.5).mul(fine), max(road, shoulder)).mul(float(1).sub(hwy.mul(0.9)));

  // ---- light: the gate's logs throw their shadows (each a log laid along the sun's line on the ground), and the wall its own
  const s = o.sun;
  let lit: N = float(1);
  if (s[2] > 0.05) {
    for (const c of o.casters) {
      const a = [c.a[0] - (s[0] / s[2]) * c.a[2], c.a[1] - (s[1] / s[2]) * c.a[2]];
      const b = [c.b[0] - (s[0] / s[2]) * c.b[2], c.b[1] - (s[1] / s[2]) * c.b[2]];
      // (heights are over the gate's ground: P.z is taken off below by moving the point, not the log)
      const q = p.add(vec2(s[0] / s[2], s[1] / s[2]).mul(P.z));
      lit = lit.mul(float(1).sub(float(1).sub(smoothstep(c.r * 0.55, c.r * 1.2 + 0.14, segNode(q, a, b))).mul(0.85)));
    }
    if (s[0] < -0.05) {
      const lam = float(o.crestEast).sub(P.x).div(s[0]);
      const north = P.y.add(lam.mul(s[1]));
      const up = P.z.add(lam.mul(s[2]));
      const wall = texture(o.crest, vec2(north.sub(o.rect.south).div(o.rect.north - o.rect.south), 0.5)).r;
      lit = lit.mul(mix(float(1), smoothstep(-0.12, 0.3, up.sub(wall)), step(0, lam)));
    }
  }
  const nReal = normalize(vec3(slope.x.negate(), slope.y.negate(), 1));
  m.colorNode = albedo.mul(lightOn(L, nReal, lit));
  return m;
}

/** The cut faces: topsoil, silt, and under them the valley's outwash: cobbles in sandy beds. */
function cutMaterial(tex: GroundTextures, L: Light): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.name = 'wyoming flat cut';
  const noise = tex.noise;
  const depth = attribute('depth', 'float');
  const q = vec2(uv().x, depth);
  const a = texture(noise, q.div(vec2(11.3, 2.9)));
  const b = texture(noise, q.div(1.7).add(vec2(0.37, 0.61)));
  const c = texture(noise, q.div(0.33).add(vec2(0.71, 0.13)));
  const wav = a.r.sub(0.5).mul(0.6).add(b.g.sub(0.5).mul(0.14));
  // beds a hand to a metre thick that wander, coarser and finer
  const bed = texture(noise, vec2(q.x.div(37), q.y.add(a.g.mul(1.4)).div(1.9)));
  const coarse = smoothstep(0.35, 0.65, bed.r);
  let col: N = c3(TONE.matrix).mul(float(0.8).add(bed.g.mul(0.3)).add(c.r.sub(0.5).mul(0.3)).add(b.r.sub(0.5).mul(0.2)));
  // metres of face to a device pixel: a stone's edge is no sharper than that
  const fw = max(length(dFdx(q)), length(dFdy(q)));
  const cobbles = (cell: number, r0: number, r1: number, share: N, ox: number, oy: number): void => {
    // lying flat: a stone's long axis along the bed, the lattice's rows sheared so they do not line up
    const qs = q.add(vec2(ox, oy));
    const qq = vec2(qs.x.add(qs.y.mul(0.37)).div(cell * 1.5), qs.y.div(cell));
    const id = floor(qq);
    const h1 = hash(id, 0, 0);
    const h2 = hash(id, 37.2, 91.7);
    const r = mix(float(r0), float(r1), h2.x.mul(h2.x)).div(cell);
    const centre = h1.sub(0.5).mul(float(1).sub(r.mul(2.1))).add(0.5);
    const d0 = fract(qq).sub(centre).mul(vec2(1.5, 1));
    // not round: squeezed along its own axis, its edge lumpy
    const ang = h1.x.mul(6.283);
    const ax = vec2(ang.cos(), ang.sin().mul(0.45));
    const d = d0.add(ax.mul(dot(d0, ax)).mul(h2.y.mul(1.3)));
    const t = length(d).div(r).add(c.g.sub(0.5).mul(0.42)).add(b.g.sub(0.5).mul(0.2));
    const there = step(h1.y, share);
    const aa = clamp(fw.div(max(r.mul(cell), 1e-3)), 0.05, 0.6);
    const mk = float(1).sub(smoothstep(float(0.95).sub(aa), float(0.95).add(aa), t)).mul(there);
    const kind = mix(mix(c3(TONE.cobble[0]), c3(TONE.cobble[1]), smoothstep(0.25, 0.75, h2.y)), mix(c3(TONE.cobble[2]), c3(TONE.cobble[3]), step(0.5, h1.x)), step(0.8, h2.x.add(h1.x).mul(0.5)));
    // a broken or rounded face: lighter above, darker under, its own mottle; and its shade on the matrix beneath it
    const round = float(1).sub(d0.y.div(max(r, 1e-3)).mul(0.22)).mul(float(0.78).add(h1.x.mul(0.3)).add(c.r.sub(0.5).mul(0.3)));
    const under = float(1).sub(smoothstep(0.85, 1.4, length(d.sub(vec2(0, r.mul(0.28)))).div(r))).mul(there).mul(float(1).sub(mk));
    col = mix(col.mul(float(1).sub(under.mul(0.3))), kind.mul(round), mk);
  };
  // (the smallest first: a cobble lies over the gravel round it, not under it)
  cobbles(0.09, 0.016, 0.042, float(0.75), 0.37, 2.9);
  cobbles(0.21, 0.035, 0.1, mix(float(0.5), float(0.9), coarse), 11.7, 5.3);
  cobbles(0.47, 0.08, 0.225, mix(float(0.3), float(0.8), coarse), 3.1, 0.7);
  cobbles(1.3, 0.22, 0.5, mix(float(0.04), float(0.3), coarse), 7.9, 1.3);
  // the soil over it
  const silt = float(1).sub(smoothstep(0.75, 1.25, depth.add(wav.mul(1.5))));
  const soil = float(1).sub(smoothstep(0.2, 0.36, depth.add(wav.mul(0.35))));
  col = mix(col, c3(TONE.silt).mul(float(0.82).add(b.r.mul(0.3)).add(c.r.sub(0.5).mul(0.16))), silt);
  col = mix(col, c3(TONE.topsoil).mul(float(0.7).add(c.g.mul(0.6))), soil);
  // damp and darker downward
  col = col.mul(mix(float(1), float(0.74), smoothstep(1.5, 12, depth)));
  const nw = attribute('normal', 'vec3');
  m.colorNode = col.mul(lightOn(L, normalize(vec3(nw.z, nw.x, nw.y)), float(1)));
  return m;
}

/** Peeled, weathered logs: `grain` is (metres along, 0..1 round), `tone` the log's own. */
function logMaterial(tex: GroundTextures, L: Light): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ side: DoubleSide });
  m.name = 'wyoming flat logs';
  const k = attribute('grain', 'vec2').toVarying('wyLogGrain');
  const tone = attribute('tone', 'float').toVarying('wyLogTone');
  const s = texture(tex.noise, vec2(k.y.mul(0.9).add(tone.mul(7.3)), k.x.div(3.7)));
  const f = texture(tex.noise, vec2(k.y.mul(3.1).add(tone.mul(3.1)), k.x.div(0.9)));
  const col = mix(c3(TONE.log), c3(TONE.logGrey), smoothstep(0.35, 0.75, s.g.add(tone.sub(0.5).mul(0.5)))).mul(float(0.66).add(s.r.mul(0.5)).add(f.r.sub(0.5).mul(0.3)));
  m.colorNode = col.mul(lightOn(L, normalize(attribute('nrm', 'vec3').toVarying('wyLogN')), float(1)));
  return m;
}

/** The backdrop's own board: its back, its chamfer, its cut ends. */
function boardMaterial(L: Light): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ side: DoubleSide });
  m.name = 'wyoming flat backdrop board';
  m.colorNode = c3(TONE.board).mul(lightOn(L, normalize(attribute('nrm', 'vec3').toVarying('wyBoardN')), float(1)));
  return m;
}

/**
 * The backdrop's paint as a picture: `paint` (a colour node over the face's `real` attribute) drawn over the
 * lattice's own plane, column across and row up, into a half-float target with mipmaps. Linear light, before the
 * engine's tone curve: the face that reads it goes through the same output as everything else.
 */
class Bake {
  readonly target: RenderTarget;
  private scene = new Scene();
  private camera = new OrthographicCamera(0, 1, 1, 0, -1, 1);
  private geometry = new BufferGeometry();
  private material = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, side: DoubleSide });
  constructor(face: BufferGeometry, paint: N, width: number, height: number) {
    this.target = new RenderTarget(width, height, { type: HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
    this.target.texture.name = 'wyoming flat backdrop paint';
    this.target.texture.wrapS = this.target.texture.wrapT = ClampToEdgeWrapping;
    this.target.texture.anisotropy = 4;
    const lat = face.getAttribute('lat');
    const flat = new Float32Array(lat.count * 3);
    for (let k = 0; k < lat.count; k++) {
      flat[k * 3] = lat.getX(k);
      flat[k * 3 + 1] = lat.getY(k);
    }
    this.geometry.setAttribute('position', new BufferAttribute(flat, 3));
    this.geometry.setAttribute('real', face.getAttribute('real'));
    this.geometry.setAttribute('lat', lat);
    this.geometry.setIndex(face.getIndex());
    this.material.name = 'wyoming flat backdrop bake';
    this.material.colorNode = paint;
    this.material.toneMapped = false;
    const mesh = new Mesh(this.geometry, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }
  render(renderer: WebGPURenderer): void {
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(before);
  }
  dispose(): void {
    this.target.dispose();
    // (the `real` and `lat` attributes and the index are the face's own: the engine's sweep takes them with the face)
    this.geometry.deleteAttribute('real');
    this.geometry.deleteAttribute('lat');
    this.geometry.setIndex(null);
    this.geometry.dispose();
    this.material.dispose();
  }
}

// ---------------------------------------------------------------------------------------------------------
// the gate

/** Logs as one geometry: round, tapering, capped; `grain`, `tone` and a real-space normal on every vertex. World: x north, y up, z east. */
class Logs {
  private p: number[] = [];
  private n: number[] = [];
  private g: number[] = [];
  private t: number[] = [];
  private ix: number[] = [];
  casters: Caster[] = [];
  private count = 0;
  /** From a to b (east, north, up over `ground`), radii at a and b; `cast` puts its shadow on the ground. */
  add(a: [number, number, number], b: [number, number, number], ra: number, rb: number, cast = true, sides = 10): void {
    const A = new Vector3(a[1], a[2], a[0]);
    const B = new Vector3(b[1], b[2], b[0]);
    const axis = B.clone().sub(A);
    const len = axis.length();
    axis.normalize();
    const u = new Vector3(0, 1, 0).cross(axis);
    if (u.lengthSq() < 1e-6) u.set(1, 0, 0);
    u.normalize();
    const v = axis.clone().cross(u);
    const base = this.p.length / 3;
    const tone = ((this.count++ * 0.618034) % 1) * 0.8 + 0.1;
    for (let k = 0; k <= sides; k++) {
      const ang = (k / sides) * Math.PI * 2;
      const d = u.clone().multiplyScalar(Math.cos(ang)).addScaledVector(v, Math.sin(ang));
      for (const [at, r, along] of [[A, ra, 0], [B, rb, len]] as [Vector3, number, number][]) {
        this.p.push(at.x + d.x * r, at.y + d.y * r, at.z + d.z * r);
        // real space: east is world z, north world x, up world y
        this.n.push(d.z, d.x, d.y);
        this.g.push(along, k / sides);
        this.t.push(tone);
      }
      if (k < sides) this.ix.push(base + k * 2, base + k * 2 + 2, base + k * 2 + 1, base + k * 2 + 1, base + k * 2 + 2, base + k * 2 + 3);
    }
    // the far end's cap (a post's top, a beam's end)
    for (const [at, r, dir, along] of [[B, rb, 1, len], [A, ra, -1, 0]] as [Vector3, number, number, number][]) {
      const c = this.p.length / 3;
      this.p.push(at.x, at.y, at.z);
      this.n.push(axis.z * dir, axis.x * dir, axis.y * dir);
      this.g.push(along, 0.5);
      this.t.push(tone);
      for (let k = 0; k <= sides; k++) {
        const ang = (k / sides) * Math.PI * 2;
        const d = u.clone().multiplyScalar(Math.cos(ang)).addScaledVector(v, Math.sin(ang));
        this.p.push(at.x + d.x * r, at.y + d.y * r, at.z + d.z * r);
        this.n.push(axis.z * dir, axis.x * dir, axis.y * dir);
        this.g.push(along + r, k / sides);
        this.t.push(tone);
        if (k < sides) this.ix.push(c, dir > 0 ? c + 1 + k : c + 2 + k, dir > 0 ? c + 2 + k : c + 1 + k);
      }
    }
    if (cast) this.casters.push({ a, b, r: Math.max(ra, rb) });
  }
  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('nrm', new BufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute('grain', new BufferAttribute(new Float32Array(this.g), 2));
    g.setAttribute('tone', new BufferAttribute(new Float32Array(this.t), 1));
    g.setIndex(new BufferAttribute(new Uint32Array(this.ix), 1));
    return g;
  }
}

/** The gate and the fence along its line, on this ground. Heights in the list are over the ground at each foot. */
function buildGate(groundAt: (e: number, n: number) => number, rect: Rect, eye: [number, number]): Logs {
  const L = new Logs();
  const h = (GATE.heading * Math.PI) / 180;
  const fwd = [Math.sin(h), Math.cos(h)];
  // the gate's own line, to the right of the view (bearing heading + 90)
  const along = [Math.cos(h), -Math.sin(h)];
  const at = (s: number, off = 0): [number, number] => [eye[0] + fwd[0] * (GATE.ahead + off) + along[0] * s, eye[1] + fwd[1] * (GATE.ahead + off) + along[1] * s];
  const up = (en: [number, number], y: number): [number, number, number] => [en[0], en[1], groundAt(en[0], en[1]) + y];
  const posts = [at(GATE.left), at(GATE.mid), at(GATE.right)];
  posts.forEach((q, k) => L.add(up(q, -0.4), up(q, GATE.tall[k]), 0.24, 0.19));
  // the beam, a little past the outer posts, on the view's side of them
  L.add(up(at(GATE.left - 0.9, -0.3), GATE.beam), up(at(GATE.right + 0.9, -0.3), GATE.beam + 0.15), 0.17, 0.15);
  // braces, as the frame has them: the left post's to the ground on its left, the long one across the right bay, the right post's outward
  L.add(up(at(GATE.left - 3.4, -0.4), -0.2), up(at(GATE.left, -0.25), 3.3), 0.09, 0.08);
  L.add(up(at(GATE.mid + 1.4, -0.4), -0.2), up(at(GATE.right, -0.3), 5.6), 0.1, 0.08);
  L.add(up(at(GATE.right + 3.2, -0.4), -0.2), up(at(GATE.right, -0.25), 4.2), 0.09, 0.08);
  // the pole gate across the right bay
  for (const y of [0.35, 0.7, 1.05, 1.4]) L.add(up(at(GATE.mid + 0.35, 0.05), y), up(at(GATE.right - 0.3, 0.05), y), 0.05, 0.045, false, 6);
  for (const s of [GATE.mid + 0.5, (GATE.mid + GATE.right) / 2, GATE.right - 0.45]) L.add(up(at(s, 0.12), 0.1), up(at(s, 0.12), 1.55), 0.055, 0.05, false, 6);
  // the fence along the gate's line to the slab's edges: posts every 4 m, three rails
  const run = (s0: number, dir: number): void => {
    let s = s0;
    let prev: [number, number] | null = null;
    for (let k = 0; k < 60; k++) {
      const q = at(s);
      if (q[0] < rect.west + 12 || q[0] > rect.east - 1 || q[1] < rect.south + 0.6 || q[1] > rect.north - 0.6) break;
      L.add(up(q, -0.2), up(q, 1.35), 0.07, 0.06, false, 6);
      if (prev) for (const y of [0.4, 0.8, 1.2]) L.add(up(prev, y), up(q, y + 0.02), 0.045, 0.04, false, 5);
      prev = q;
      s += dir * 4;
    }
  };
  run(GATE.left - 3.9, -1);
  run(GATE.right + 3.7, 1);
  return L;
}

// ---------------------------------------------------------------------------------------------------------
// the sage's selection, off the frame

/**
 * The sage module chooses its plants and each one's blade count whenever the camera's matrix changes (7 to 20 ms
 * of script), and the island's idle drift changes it every frame. Here it is asked only:
 *   while it is still working out its cells (the first seconds: it spends 6 ms a call at most);
 *   once the camera has come to rest (160 ms without a change);
 *   and, while the camera keeps moving, when it has gone far enough since the last choice to matter (4 degrees
 *   of turn or 5% of its distance: a plant's size has then changed by a twentieth), no more often than every 400 ms.
 * Between those only the clock moves (the sway is in the vertex shader). So that nothing is missing at the
 * window's edge while the last choice stands, the choice is made through a lens a quarter wider than the camera's,
 * with the module's own size measure corrected back.
 */
function driveSage(sage: Sage, camera: PerspectiveCamera, budgetFor: ((camera: PerspectiveCamera) => number) | null): { frame: (dt: number, t: number) => void; stats: () => { selections: number; lastMs: number; worstMs: number } } {
  const WIDE = 1.25;
  const lens = new PerspectiveCamera();
  const seen = new Matrix4().set(NaN, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  const chosenAt = new Vector3(NaN, NaN, NaN);
  const chosenFwd = new Vector3();
  const at = new Vector3();
  const fwd = new Vector3();
  let chosenFov = 0;
  let chosenAspect = 0;
  let movedAt = 0;
  let chosen = -1e9;
  let stale = true;
  let selections = 0;
  let lastMs = 0;
  let worstMs = 0;
  const frame = (dt: number, t: number): void => {
    sage.uniforms.time.value = t;
    const now = performance.now();
    if (!camera.matrixWorld.equals(seen)) {
      seen.copy(camera.matrixWorld);
      movedAt = now;
      stale = true;
    }
    if (camera.fov !== chosenFov || camera.aspect !== chosenAspect) stale = true;
    const st = sage.stats();
    // (its library is still growing: nothing to choose from yet)
    if (!st.ready) return;
    const filling = st.pending > 0 || selections === 0;
    let due = filling;
    if (!due && stale) {
      at.setFromMatrixPosition(camera.matrixWorld);
      const e = camera.matrixWorld.elements;
      fwd.set(-e[8], -e[9], -e[10]);
      const far = at.distanceTo(chosenAt) > 0.05 * Math.max(20, at.length()) || fwd.dot(chosenFwd) < Math.cos((4 * Math.PI) / 180) || camera.fov !== chosenFov || camera.aspect !== chosenAspect;
      due = now - movedAt > 160 || (far && now - chosen > 400);
    }
    if (!due) return;
    // the camera's own projection (the engine's depth scheme and all), its x and y scales divided by WIDE; its place in the world as it stands
    lens.projectionMatrix.copy(camera.projectionMatrix);
    lens.projectionMatrix.elements[0] /= WIDE;
    lens.projectionMatrix.elements[5] /= WIDE;
    lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();
    lens.matrixAutoUpdate = false;
    lens.matrix.copy(camera.matrixWorld);
    lens.matrixWorld.copy(camera.matrixWorld);
    sage.debug.detail = WIDE;
    if (budgetFor) sage.budget.triangles = budgetFor(camera);
    const t0 = performance.now();
    sage.update(dt, t, lens);
    lastMs = performance.now() - t0;
    if (!filling && lastMs > worstMs) worstMs = lastMs;
    selections++;
    chosen = now;
    chosenAt.setFromMatrixPosition(camera.matrixWorld);
    const e = camera.matrixWorld.elements;
    chosenFwd.set(-e[8], -e[9], -e[10]);
    chosenFov = camera.fov;
    chosenAspect = camera.aspect;
    stale = false;
  };
  return { frame, stats: () => ({ selections, lastMs, worstMs }) };
}

// ---------------------------------------------------------------------------------------------------------
// the island

/**
 * The first view and the orbit's limits (degrees, metres; the target in world metres: north, up, east of the slab's
 * centre), the distances as on the wide cut. A long lens (22 degrees): the far edge and the range on it are then
 * seven tenths the near edge's size, not half. Nearer than `minDistance` the middle distance's brush thins to
 * spikes inside its triangle budget; lower than 4 degrees the camera is under the sage's tops.
 */
const VIEW = { fov: 22, azimuth: -22, elevation: 7, distance: 415, minElevation: 4, maxElevation: 60, minDistance: 230, maxDistance: 760, target: [22, 1, -4] as [number, number, number], sagePx: 1.5, grassPx: 16, sageTris: 400_000 };

export interface FlatDeps {
  poses: unknown;
  sheetsBase: string;
}

export function makeFlatDef(search: string, deps: FlatDeps): IslandDef {
  const q = new URLSearchParams(search);
  const num = (k: string, d: number): number => {
    const v = q.get(k);
    return v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d;
  };
  const debug = q.get('debug');
  const view = q.get('view') ?? 'orbit';
  const frozen = q.has('t') ? num('t', 0) : null;
  const sunArg = q.get('sun');
  const SUN_UTC = record.sun.rays_photograph.utc;
  // THE INSTANT. With ?world= the island's round-two hour: 11 August 2025, 4:41 pm (his frames 007 to 023 from the
  // sage flat; the sun at azimuth 250.4, altitude 39.9, nearly behind the Grand); &sun=rays for the rays frame's 3:44
  const utc = !sunArg ? (q.get('world') && q.get('world') !== '0' ? WORLD_UTC : SUN_UTC) : sunArg === 'rays' ? SUN_UTC : sunArg === 'gate' ? (GATE_FALLBACK.utc as string) : sunArg;
  const poses = deps.poses ? readPoses(deps.poses) : {};
  const gate: Pose = poseFor('gate', poses) ?? GATE_FALLBACK;

  const slab0 = q.get('slab') === 'wide' ? FLAT_WIDE : FLAT_SLAB;
  const rect: Rect = { west: num('west', slab0.west), east: num('east', slab0.east), south: num('south', slab0.south), north: num('north', slab0.north) };
  // the eye the backdrop is true from: the gate photograph's, which is also the slab's centre unless the address moves an edge
  const eye: [number, number, number] = [gate.east, gate.north, (gate.up ?? gate.eye) as number];
  const cut = trueCut(rect, eye);
  const posed = view !== 'orbit' && view !== 'down';
  // (the first view's distances and the backdrop's own depths are given for the wide cut, 150 x 200 m: a slab of another size keeps their proportions)
  const size = Math.max(cut.width / (FLAT_WIDE.north - FLAT_WIDE.south), cut.depth / (FLAT_WIDE.east - FLAT_WIDE.west));
  const spec: BackdropSpec = {
    ...BACKDROP,
    cols: num('cols', posed ? 5120 : BACKDROP.cols),
    rows: num('rows', posed ? 224 : BACKDROP.rows),
    canopy: num('canopy', BACKDROP.canopy),
    depth: num('relief', BACKDROP.depth * size),
    base: num('wall', BACKDROP.base * size),
    curve: num('curve', BACKDROP.curve * size),
  };
  const rays = q.get('deck') !== 'plain' && !debug;
  const AIR0 = rays ? AIR_RAYS : AIR;
  const air: AirParams = { ...AIR0, H: num('H', AIR0.H), mie: AIR0.mie * num('haze', 1), gain: AIR0.gain * num('gain', 1) };
  const baseDepth = num('thick', Math.max(4, 9 * size));
  // ?world= (world.ts): the real ground round the slab in place of the backdrop
  const worldSpec = readWorld(q);
  let ring: WorldRing | null = null;

  let terrain: Terrain | null = null;
  let tex: GroundTextures | null = null;
  let Ub: GroundUniforms | null = null;
  let Us: GroundUniforms | null = null;
  let light: Light | null = null;
  let hour: Hour | null = null;
  let clouds: Clouds | null = null;
  let backdrop: Backdrop | null = null;
  let bake: Bake | null = null;
  let logs: Logs | null = null;
  let islandTime = 0;
  const timings: Record<string, number> = {};

  const def: IslandDef = {
    id: 'wyoming',
    extent: { size: [cut.width, cut.depth], min: -4, max: 3, lat: record.gate.lat, lon: record.gate.lon, upBearingDeg: 270 },
    datum: 0,
    sun: { utc, color: 0xfffaf0 },
    camera: {
      // THE FIRST VIEW: from the south-east and low: the whole slab on its plinth, the sage and the highway's turn-off
      // in front, the gate in the middle, the range standing along the far edge. The orbit is free to show the
      // cut faces and the backdrop's own back and ends.
      fov: num('fov', VIEW.fov),
      azimuth: num('az', VIEW.azimuth),
      elevation: num('el', VIEW.elevation),
      distance: num('dist', VIEW.distance * size),
      minElevation: VIEW.minElevation,
      maxElevation: VIEW.maxElevation,
      minDistance: VIEW.minDistance * size,
      maxDistance: VIEW.maxDistance * size,
      driftPeriod: frozen === null ? 300 : 0,
      near: 0.3,
      // (a little north-east of the slab's middle: from the south-east the near corner stands larger than the far one, and the whole slab then sits in the window)
      target: [num('tn', VIEW.target[0] * size), num('tu', VIEW.target[1]), num('te', VIEW.target[2] * size)],
      // (?world=: the range stands 18 to 22 km off and the world reaches 31 km)
      ...(worldSpec ? { far: worldSpec.farPlane } : {}),
    },
    // (the gate's posts and the wall stand up to 12 m over the ground: the shadow map takes them in)
    slab: {
      baseDepth,
      headroom: 14,
      cutMaterial: () => {
        if (!tex || !light) throw new Error('wyoming flat: cut faces before ground');
        return cutMaterial(tex, light);
      },
    },

    ground: async (ctx: IslandContext) => {
      let t0 = performance.now();
      const lap = (k: string): void => {
        const t1 = performance.now();
        timings[k] = Math.round(t1 - t0);
        t0 = t1;
      };
      const sheets = await loadSheets(deps.sheetsBase);
      lap('fetch and decode ms');
      const T = (terrain = new Terrain(sheets));
      eye[2] = Math.max(T.heightAt(eye[0], eye[1]) + 0.8, gate.up ?? T.heightAt(eye[0], eye[1]) + gate.eye);
      cut.saddle[2] = eye[2];
      const sd = ctx.sunDirection;
      const sun: [number, number, number] = [sd.z, sd.x, sd.y];
      const derived = T.derive(sun);
      lap('slopes, shadow, openness ms');
      // ?world=: the world's ground is made first (its cloud field with it), and the slab shares its textures
      if (worldSpec && rays) clouds = makeClouds({ ...CLOUDS, beam: q.get('beam') === 'sun' ? beamOfSun() : CLOUDS.beam });
      const R = (ring = worldSpec ? makeRing({ terrain: T, derived, flat: cut, spec: worldSpec, air, clouds, debug, ctx }) : null);
      const textures = (tex = R ? R.textures : makeTextures(sheets, derived));
      ctx.onDispose(() => {
        if (R) R.dispose();
        else for (const t of textures.all) t.dispose();
      });
      if (R) lap('world ms');
      // two sets of the ground's uniforms: the backdrop's (its camera in real space is the eye, always) and the slab's (the orbit's own camera)
      Ub = makeUniforms(cut);
      Us = makeUniforms(cut);
      Ub.camReal.value.set(eye[0], eye[1], eye[2]);
      Ub.nearOn.value = 0;
      const theAir = makeAir(Ub, air);
      if (rays) {
        const field = (clouds = clouds ?? makeClouds({ ...CLOUDS, beam: q.get('beam') === 'sun' ? beamOfSun() : CLOUDS.beam }));
        hour = makeHour(field, Ub, theAir);
        theAir.deck = hour.deck;
        theAir.fill = hour.fill;
        theAir.shafts = hour.shafts;
        theAir.sky = hour.soft;
        ctx.onDispose(() => field.dispose());
      }
      const sunLum = dot(Us.sunE, vec3(0.2126, 0.7152, 0.0722));
      light = { U: Us, sunShare: hour ? hour.veilSun : float(1), fill: theAir.fill, overcast: hour ? hour.overcast.mul(sunLum) : vec3(0, 0, 0) };
      lap('textures ms');

      const B = (backdrop = worldSpec ? noBackdrop(rect) : await buildBackdrop(T, rect, eye, spec));
      lap('backdrop ms');
      const crestData = new Uint16Array(CREST);
      for (let k = 0; k < CREST; k++) crestData[k] = DataUtils.toHalfFloat(Math.max(-100, B.crest[k]));
      const crest = new DataTexture(crestData, CREST, 1, RedFormat, HalfFloatType);
      crest.colorSpace = NoColorSpace;
      crest.wrapS = crest.wrapT = ClampToEdgeWrapping;
      crest.magFilter = crest.minFilter = LinearFilter;
      crest.generateMipmaps = false;
      crest.needsUpdate = true;
      ctx.onDispose(() => crest.dispose());

      const groundAt = (e: number, n: number): number => T.heightAt(e, n);
      logs = q.get('gate') === '0' ? new Logs() : buildGate(groundAt, rect, [eye[0], eye[1]]);

      const group = new Group();
      group.name = 'wyoming flat';
      // ---- the slab's ground: a metre lattice on the one ground
      const nx = Math.round(cut.width) + 1;
      const nz = Math.round(cut.depth) + 1;
      const gp = new Float32Array(nx * nz * 3);
      for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
          const x = -cut.width / 2 + (cut.width * i) / (nx - 1);
          const z = -cut.depth / 2 + (cut.depth * j) / (nz - 1);
          const k = (j * nx + i) * 3;
          gp[k] = x;
          gp[k + 1] = T.heightAt(z + cut.e0, x + cut.n0);
          gp[k + 2] = z;
        }
      }
      const gi = new Uint32Array((nx - 1) * (nz - 1) * 6);
      let w = 0;
      for (let j = 0; j < nz - 1; j++) {
        for (let i = 0; i < nx - 1; i++) {
          const a = j * nx + i;
          gi[w++] = a;
          gi[w++] = a + nx;
          gi[w++] = a + 1;
          gi[w++] = a + 1;
          gi[w++] = a + nx;
          gi[w++] = a + nx + 1;
        }
      }
      const gg = new BufferGeometry();
      gg.setAttribute('position', new BufferAttribute(gp, 3));
      gg.setIndex(new BufferAttribute(gi, 1));
      const slab = new Mesh(gg, slabMaterial(textures, light, { e0: cut.e0, n0: cut.n0, rect, sun, casters: logs.casters, crest, crestEast: B.crestEast, stand: num('dens', 1), far: q.has('earth') ? q.get('earth') === 'far' : !posed && view !== 'down' }));
      slab.name = 'wyoming flat ground';
      const parts: Mesh[] = [slab];
      // (?world=: no backdrop, the world's ground stands round the slab instead: world.ts)
      if (!worldSpec) {
        // ---- the backdrop's face, painted by the ground's own fragment stage at each vertex's real place
        const faceM = new MeshBasicNodeMaterial();
        faceM.name = 'wyoming flat backdrop';
        const realP = attribute('real', 'vec3').toVarying('wyReal');
        let paint: N = surfaceColour(textures, Ub, theAir, debug, realP);
        const latP = attribute('lat', 'vec2').toVarying('wyLat');
        if (q.get('brush') !== '0' && !debug) {
          // THE BRUSH AT THE WALL'S FOOT, PAINTED. The wall's lowest metre and a half is the valley floor beyond the
          // slab seen edge on: the sheets' paint there is one flat tone, where the eye sees the flat's own brush
          // standing row behind row. So the ground within half a kilometre of the eye is broken into crowns and the
          // dark between them, laid in the wall's own plane (a crown well under a metre across and a third of one high
          // on the wall): a backdrop painter's brush, DRAWN, where the slab's sage meets the wall.
          const near = float(1).sub(smoothstep(110, 520, length(realP.xy.sub(vec2(eye[0], eye[1])))));
          const at = vec2(latP.x.mul(cut.width / 7.5), latP.y.mul(Math.max(3, B.top) / 2.6));
          const crowns = smoothstep(0.43, 0.57, texture(textures.noise, at).r.mul(0.55).add(texture(textures.noise, at.mul(2.3).add(vec2(0.37, 0.61))).g.mul(0.45)));
          paint = paint.mul(mix(vec3(1, 1, 1), mix(vec3(0.5, 0.51, 0.49), vec3(1.1, 1.12, 0.98), crowns), near));
        }
        // (the head of this file, FRAME TIME: baked in the orbit, direct behind a posed camera; ?bake=0|1 says otherwise)
        if (q.has('bake') ? q.get('bake') !== '0' : !posed) {
          const made = (bake = new Bake(B.face, paint, num('bakeW', 4096), num('bakeH', 512)));
          ctx.onDispose(() => made.dispose());
          // (a picture drawn into a target is read back top row first, on both backends: seen, WebGPU and WebGL2)
          faceM.colorNode = texture(made.target.texture, vec2(latP.x, float(1).sub(latP.y))).rgb;
        } else faceM.colorNode = paint;
        const face = new Mesh(B.face, faceM);
        face.name = 'wyoming flat backdrop';
        const shell = new Mesh(B.shell, boardMaterial(light));
        shell.name = 'wyoming flat backdrop board';
        parts.push(face, shell);
        if (q.get('back') === '0') face.visible = shell.visible = false;
      }
      if (logs.casters.length) {
        const gateMesh = new Mesh(logs.geometry(), logMaterial(textures, light));
        gateMesh.name = 'wyoming flat gate';
        parts.push(gateMesh);
      }
      for (const mesh of parts) {
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.matrixAutoUpdate = false;
        mesh.renderOrder = ctx.order.ground;
        group.add(mesh);
      }
      lap('meshes ms');
      return group;
    },

    borderHeight: (x: number, z: number) => (terrain ? terrain.heightAt(z + cut.e0, x + cut.n0) : 0),

    build: (ctx: IslandContext) => {
      const T = terrain;
      const B = backdrop;
      if (!T || !B || !Ub || !Us || !logs) throw new Error('wyoming flat: build before ground');
      const ub = Ub;
      const us = Us;
      const camera = ctx.camera;
      const groundAt = (e: number, n: number): number => T.heightAt(e, n);

      // ---- ?world= (world.ts): the world's ground round the slab, and the lens rule as the first frame hook (it
      // runs after the rig has placed the camera and before anything below reads its projection)
      const wr = ring;
      let lens: ReturnType<typeof makeLens> | null = null;
      if (wr) {
        ctx.world.add(wr.object);
        for (const m of wr.ground.object.children) m.renderOrder = ctx.order.ground;
        if (worldSpec?.lens) {
          const t0 = new Vector3(...(def.camera?.target ?? [0, 0, 0]));
          // the slab's farthest corner from the orbit's centre (the plinth's margin with it), and the plinth's foot under it
          const margin = cut.width * 0.022;
          let reach = 0;
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) reach = Math.max(reach, Math.hypot(sx * (cut.width / 2 + margin) - t0.x, sz * (cut.depth / 2 + margin) - t0.z));
          const made = (lens = makeLens(ctx, { spec: worldSpec.lens, fov0: def.camera?.fov ?? VIEW.fov, target: t0, reach, under: t0.y + baseDepth + cut.width * 0.012, drop: worldSpec.drop, e0: cut.e0, n0: cut.n0 }));
          ctx.onFrame(() => made.frame());
        }
      }

      // ---- the hour's sky behind a posed camera (it stands in the island's air); the orbit keeps the void
      const sky = new Mesh(new SphereGeometry(1, 48, 24), new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false }));
      const dir = normalize(positionLocal);
      const theSky = hour ? hour.dome(vec3(dir.z, dir.x, dir.y)) : makeAir(ub, air).sky(vec3(dir.z, dir.x, dir.y));
      (sky.material as MeshBasicNodeMaterial).colorNode = theSky;
      sky.name = 'wyoming sky';
      sky.frustumCulled = false;
      sky.renderOrder = -1;
      sky.visible = false;
      ctx.world.add(sky);
      const wantSky = q.get('deck') !== '0' && !debug;

      // ---- the posed camera
      let pose: Pose | null = null;
      let vantage: Vantage | null = null;
      let rolled = false;
      const css = (): [number, number] => [Math.max(1, window.innerWidth), Math.max(1, window.innerHeight)];
      const stand = (): void => {
        const [cw, ch] = css();
        if (view === 'down') {
          const ppm = num('ppm', 8);
          vantage = downVantage(num('e', eye[0]), num('n', eye[1]), ppm, cut, groundAt, ch, Math.max(300, (ch / ppm / 2) * 12));
        } else {
          pose = poseFor(view, poses);
          vantage = pose ? poseVantage(pose, cut, groundAt, cw, ch) : null;
        }
        if (!vantage) return;
        camera.up.set(...vantage.up);
        rolled = true;
        // (?world=: a posed camera at his lens, not the photograph's)
        ctx.rig.setFree(vantage.position, vantage.target, worldSpec && view !== 'down' ? worldSpec.posedFov : vantage.fov);
      };
      if (view !== 'orbit') stand();
      const onResize = (): void => {
        if (rolled && ctx.rig.isFree) stand();
      };
      window.addEventListener('resize', onResize);
      ctx.onDispose(() => window.removeEventListener('resize', onResize));

      // ---- the sage: the open brush, kept off the roads, thinner on their verges, nothing behind the wall's foot
      // (the orbit: every shrub as geometry down to 1.5 device px to the metre, under a window 1000 px wide at tier 2
      // and the farthest zoom (2.0), so the ground needs no painted stand; tufts of grass only from 16, the near ground of a close orbit)
      const sagePx = num('sagePx', posed ? 40 : VIEW.sagePx);
      const sageArg = q.get('sage') ?? 'b';
      const dens = num('dens', 1);
      const posts = logs.casters.slice(0, 3).map((c) => [c.a[0], c.a[1]]);
      const density = (e: number, n: number): number => {
        if (e < B.footEast(n) + 0.7) return 0;
        const dr = roadDistance(e, n) - ROAD_HALF;
        const dh = segDistance(e, n, HIGHWAY[0], HIGHWAY[1]) - (HWY_HALF + 2);
        const d = Math.min(dr, dh);
        if (d < 0.9) return 0;
        for (const p of posts) if (Math.hypot(e - p[0], n - p[1]) < 0.9) return 0;
        return dens * (0.25 + 0.75 * smooth01((d - 0.9) / 3.5));
      };
      const trails: Trail[] = [
        { points: ROAD, width: ROAD_HALF * 2 + 1 },
        { points: HIGHWAY, width: (HWY_HALF + 2.2) * 2 },
      ];
      let sage: Sage | null = null;
      let drive: ReturnType<typeof driveSage> | null = null;
      if (sageArg !== '0' && !debug) {
        const sd = ctx.sunDirection;
        const toSun = (utc === SUN_UTC ? record.sun.rays_photograph.toward_sun_enu : [sd.z, sd.x, sd.y]) as [number, number, number];
        const wind = record.wind.at_1545;
        sage = createSage({
          heightAt: groundAt,
          density,
          trail: trails,
          look: sageArg === 'a' ? 'a' : 'b',
          wind: { speed: wind.speed_ms, fromDeg: wind.from_deg },
          sun: toSun,
          bounds: [rect.west + 1, rect.south + 0.8, rect.east - 0.8, rect.north - 0.8],
          minPx: sagePx,
          grassPx: posed || q.has('sagePx') ? undefined : VIEW.grassPx,
          // (a leaf triangle costs the first view about 1.2 ms a hundred thousand; under about 300,000 the bushes thin to spikes)
          triangles: num('sageTris', posed ? 1_150_000 : VIEW.sageTris),
          groundShade: q.get('shade') !== '0',
        });
        // the module's x east, y up, z south onto the world's x north, y up, z east (plants.ts mountSage)
        sage.object.rotation.y = -Math.PI / 2;
        sage.object.position.set(-cut.n0, 0, -cut.e0);
        sage.object.updateMatrixWorld(true);
        sage.object.name = 'wyoming sage';
        ctx.world.add(sage.object);
        // the first view's budget out to the farthest zoom; a camera that comes in has more plants large in its window, and is
        // given up to 1.6 times it by the nearest distance (the middle distance thins to spikes otherwise; the frame then costs more than the first view's)
        const tris = num('sageTris', posed ? 1_150_000 : VIEW.sageTris);
        const about = new Vector3(VIEW.target[0] * size, VIEW.target[1], VIEW.target[2] * size);
        const eyeAt = new Vector3();
        const budgetFor = posed || q.has('sageTris') ? null : (c: PerspectiveCamera): number => tris * (1 + 0.6 * smooth01((VIEW.distance * size - eyeAt.setFromMatrixPosition(c.matrixWorld).distanceTo(about)) / ((VIEW.distance - VIEW.minDistance) * size)));
        drive = driveSage(sage, camera, budgetFor);
        const s = sage;
        ctx.onDispose(() => {
          ctx.world.remove(s.object);
          s.dispose();
        });
      }
      // ---- ?grove=1 (a test mount for the trees, E5): the lidar's crowns of a 200 x 150 m patch of the grove by
      // Spread Creek (trees/grove-test.json, a stand-in for the creek's trees.bin) moved onto this slab, centre on
      // centre (on &slab=wide it fills it), each stood on this ground; the trees module's grove (trees/grove.ts)
      let grove: Grove | null = null;
      if (q.get('grove') === '1' && !debug) {
        const G = groveTest as unknown as { centre: [number, number]; trees: number[][] };
        const ce = (rect.west + rect.east) / 2, cn = (rect.south + rect.north) / 2, kinds = ['conifer', 'deciduous', 'willow'];
        const list = G.trees
          .map(([e, n, h, r, c]) => ({ east: e - G.centre[0] + ce, north: n - G.centre[1] + cn, height: h, radius: r, class: kinds[c] }))
          .filter((t) => t.east > rect.west + 1 && t.east < rect.east - 1 && t.north > rect.south + 1 && t.north < rect.north - 1);
        // (the record's wind nearest the round-two hour, 4:41 pm: 3.0 m/s from 317 degrees at 4 pm)
        const sd = ctx.sunDirection, wind = record.wind.at_1600;
        const g = (grove = mountGrove({ trees: list, heightAt: groundAt, wind: { speed: wind.speed_ms, fromDeg: wind.from_deg }, sun: [sd.z, sd.x, sd.y], groundShade: q.get('shade') !== '0', triangles: num('treeTris', 1_000_000) }));
        g.object.rotation.y = -Math.PI / 2;
        g.object.position.set(-cut.n0, 0, -cut.e0);
        g.object.updateMatrixWorld(true);
        g.object.name = 'wyoming grove';
        ctx.world.add(g.object);
        ctx.onDispose(() => {
          ctx.world.remove(g.object);
          g.dispose();
        });
      }
      us.sageOn.value = sage ? 1 : 0;
      us.sageCut.value = sagePx;
      us.stand.value = sageArg === 'a' ? 1 : 0.55;
      us.nearOn.value = q.get('near') === '0' ? 0 : 1;

      // ---- every frame: the light's numbers into both sets, the slab's camera, the clock
      const camWorld = new Vector3();
      const target = new Vector3(...(def.camera?.target ?? [0, 0, 0]));
      let bakedAt: number | null = null;
      let bakes = 0;
      ctx.onFrame((dt, t) => {
        islandTime = t;
        if (clouds) clouds.update(frozen ?? t);
        if (rolled && !ctx.rig.isFree) {
          rolled = false;
          camera.up.set(0, 1, 0);
          camera.lookAt(target);
          camera.updateMatrixWorld();
        }
        const s = ctx.sunDirection;
        for (const U of [ub, us]) {
          U.sun.value.set(s.z, s.x, s.y);
          U.sunE.value.set(ctx.sun.color.r, ctx.sun.color.g, ctx.sun.color.b).multiplyScalar(ctx.sun.intensity);
          U.skyE.value.set(ctx.fill.color.r, ctx.fill.color.g, ctx.fill.color.b).multiplyScalar(ctx.fill.intensity);
          U.groundE.value.set(ctx.fill.groundColor.r, ctx.fill.groundColor.g, ctx.fill.groundColor.b).multiplyScalar(ctx.fill.intensity);
        }
        camWorld.setFromMatrixPosition(camera.matrixWorld);
        us.camReal.value.set(camWorld.z + cut.e0, camWorld.x + cut.n0, camWorld.y);
        const heightPx = ctx.renderer.domElement.height;
        us.pxPerRad.value = heightPx / 2 / Math.tan((camera.fov * Math.PI) / 360);
        const cm = camera.matrixWorld.elements;
        us.camFwd.value.set(-cm[10], -cm[8], -cm[9]).normalize();
        if (wr) wr.update(ctx, camera);
        if (drive) drive.frame(dt, frozen ?? t);
        if (grove) {
          grove.setSun(s.z, s.x, s.y);
          grove.setLight(ctx.sun.color.r * ctx.sun.intensity * 0.2, ctx.sun.color.g * ctx.sun.intensity * 0.2, ctx.sun.color.b * ctx.sun.intensity * 0.2);
          grove.frame(dt, frozen ?? t, camera);
        }
        if (bake && (bakedAt === null || (frozen === null && t - bakedAt > 10))) {
          bake.render(ctx.renderer as unknown as WebGPURenderer);
          bakedAt = t;
          bakes++;
        }
        // &orbitSky=1 (a plan probe): the hour's sky behind the orbit too, standing in for the core's coloured sky
        // (?world=: the hour's sky stands behind the world unless the core draws its own dome)
        sky.visible = wantSky && ((posed && ctx.rig.isFree) || q.get('orbitSky') === '1' || (!!wr && !(ctx.sky && ctx.sky.shown) && q.get('orbitSky') !== '0'));
        if (sky.visible) {
          sky.position.copy(camWorld);
          sky.scale.setScalar(camera.far * 0.5);
          sky.updateMatrixWorld();
        }
      });

      // ---- checks
      const a = axes(gate.heading, gate.pitch, gate.roll);
      ctx.onDispose(() => {
        delete (window as unknown as { __wyoming?: unknown }).__wyoming;
      });
      (window as unknown as { __wyoming?: unknown }).__wyoming = {
        sage,
        grove,
        camera,
        timings,
        info: () => ({
          cut: { flat: true, rect, eye, width: cut.width, depth: cut.depth },
          backdrop: worldSpec ? null : { ...spec, top: B.top, skylineDeg: B.skylineDeg, triangles: B.triangles, ms: Math.round(B.ms), baked: bake ? [bake.target.width, bake.target.height, bakes] : null },
          world: wr ? { floor: wr.spec.floor, drop: wr.spec.drop, near: wr.spec.near, far: wr.spec.far, lod: wr.ground.stats, lens: lens ? { ...lens.state } : null, cameraFov: camera.fov, cameraFar: camera.far } : null,
          sun: { utc, engineTowardSunENU: [ctx.sunDirection.z, ctx.sunDirection.x, ctx.sunDirection.y] },
          view,
          pose,
          vantage,
          gateAxis: a.fwd,
          fov: camera.fov,
          sage: sage ? { ...sage.stats(), library: undefined } : null,
          grove: grove ? grove.stats() : null,
          selection: drive ? drive.stats() : null,
          timings,
          time: frozen ?? islandTime,
        }),
        heightAt: groundAt,
        clouds: () => clouds,
        // (?world=: the skyline marched from the sheets for the camera as it stands, device rows per column)
        skyline: (stride = 4) => (wr ? Array.from(wr.skyline(camera, ctx.renderer.domElement.width, ctx.renderer.domElement.height, stride)).map((v) => (Number.isNaN(v) ? -1 : Math.round(v * 100) / 100)) : null),
      };
    },
  };
  return def;
}
