// The Holy Cities island on the shared engine (site/src/islands, manual in types.ts): the Vatican, St Peter's and
// its square, as built geometry on a supplied ground. The model is plain buffers (types.ts, index.ts); this file
// sets them into the engine's world and lights them for the island's hour.
//
// THE SLAB (frame.ts SLAB). 256 m across by 550 m deep: from behind the apse to just past the mouth of the square,
// and a margin outside each arm of the colonnade. The engine's world has the slab centred on the origin with its near
// edge at +z; here the near edge is the square's east end and the far edge the apse, so the first view looks up the
// axis at the façade and the dome, as a visitor walking up Via della Conciliazione has it. World x = metres north
// of the axis, world z = metres east along it, both from the slab's centre (SLAB, in frame.ts's site coordinates).
//
// THE HOUR (the address's ?hour=). The default is Palm Sunday at 10:15 (round two's plan, approved October 8).
//   palm      13 April 2025, 10:15 CEST (08:15 UTC), the procession going up the axis to the altar: the real sun
//             (117.5 degrees, 39.5 up) behind the record's 7/8 mid and high deck (altocumulus and altostratus with
//             cirrostratus over them, nothing below 1,500 m, 15 to 20 km visibility, brief sun: the references file
//             docs/references/2026-10-08-palm-sunday-2025-and-vatican-data.md). So the drawn sky carries most of the
//             light and a soft key from the sun's bearing gives the stone its direction and soft shadows (PALM, below)
//   evening   the afterglow as a weak key from the west-north-west, a deep blue fill, the openings lit from within
//             (night one's default)
//   morning   Palm Sunday, 13 April 2025, 09:30: the real sun's bearing, under the day's full overcast (ERA5 has 99
//             to 100 percent cloud; the room's _palms-wind.json), so a soft key and a high fill (night one's day)
//   noon      14 April 2025, 12:12, the minute of Jack's photograph of the square from the dome, with a clear sun:
//             for checking the model against that frame, not a look
// Also ?only=dome,square,... (which modules are built), ?look=clay (plain stand-in tones in place of the materials)
// and ?look=flat (one dark tone on white: silhouettes).
// ?fronds=0 leaves out the palm fronds at the colonnade's foot and their wind (fronds.ts). ?wind=plain leaves the
// hour's gusts off the paving (they are drawn there faintly as they cross: wind.ts, materials.ts).
// ?screens=dark leaves the giant screens dark (the default, live, has them carry the Mass from the island's own
// cameras: broadcast.ts).
//
// THE CAMERA (the engine's rig: the manual's CAMERA and ROUND TWO). The rig places the camera: a drag orbits, the
// wheel zooms toward the point under the pointer and the orbit's centre travels there, a right-drag pans, and it can
// look straight down. This file sets only what the engine cannot know:
//  - the first view (firstView): the slab is long and the dome stands 140 m over its far half, so the engine's fit
//    (the slab's box) would let the cross leave the window; the distance is fitted here with the dome in the
//    reckoning, about a point on the ground (`distance`, `target`: HOME, firstView);
//  - the nearest by place (NEAREST, nearestAt): 40 m over the square, the straight square, the steps and the sagrato,
//    where the crowd, the procession and the altar are; 120 m over the neighbours (being rebuilt) and over the
//    façade's face (its capitals and windows are plain at 1:1), eased between over NEAREST.band so a pan never jumps.
//    A pointer on the façade puts the centre on the ground behind it, so behind the face the nearest grows with that
//    depth and gives it back toward the dome, which may be seen from 120 m; lower angles within NEAREST.close;
//  - what the camera never enters (colliders): the dome, its drum and its lantern by their own figures, and the
//    rest (the façade and the basilica's body, the steps, the corridors, the colonnade's two arms, the obelisk's base
//    and shaft, the fountains, and every neighbour's mass) read off the model's own parts at build as level boxes.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  type Material,
  type Object3D,
} from 'three/webgpu';
import { bearingToWorld, sunPosition } from '../sun';
import type { CameraCollider, IslandContext, IslandDef } from '../types';
import { WIDEST } from '../widest';
import { AXIS_BEARING, DOME_ALONG, FLOOR_Y, ORIGIN, SLAB, bearing } from './frame';
import { addFronds } from './fronds';
import { buildIsland } from './index';
import { OVAL_HALF, groundY } from './levels';
import { addJackChair } from './jack-chair';
import { PART_VARIANTS, makeMaterials } from './materials';
import { loadStoneTile } from './stone-tile';
import { windTime } from './wind';
import { windAt } from '../../pages/photography/holy-cities/_palms-wind';
import type { CrowdInfo } from './probe-crowd';
import type { DressInfo } from './square-dress';
import type { MaterialId, Part } from './types';
import { addVisit } from '../touches/visit';

export { SLAB };
const WIDTH = SLAB.s1 - SLAB.s0;
const DEPTH = SLAB.a1 - SLAB.a0;
/** The part that is the slab's ground (square.ts). */
const GROUND = 'square.ground';
/** The far edge looks west down the axis. */
const UP_BEARING = (AXIS_BEARING + 180) % 360;
/** How far the slab's flat base lies below the paving at the obelisk's foot. */
const BASE = 26;
const RAD = Math.PI / 180;

/** The orbit: where it starts (from over the square's mouth, north of the axis, looking up it at the façade and the
 *  dome) and its lens. */
const ORBIT = { azimuth: 46, elevation: 21, fov: 32 };
/** The nearest the orbit comes, metres, by where its centre is (THE CAMERA, at the head of this file): over the
 *  square, the straight square, the steps and the sagrato; elsewhere; eased between over `band` metres outside the
 *  square. Within `close.distance` the elevation may go down to `close.minElevation` degrees. */
const NEAREST = { square: 40, beyond: 120, band: 25, close: { distance: 70, minElevation: 3 } };
/** The square as world rectangles (x0, z0, x1, z1) beside the oval: the straight square between the corridors, the
 *  steps and the sagrato up to the façade's face, and the mouth to the slab's near edge. */
const SQUARE_RECTS: [number, number, number, number][] = [
  [-62, 0, 62, 80],
  [-53, -37.3, 53, 0],
  [-62, 220, 62, 290],
];
/** The basilica's footprint behind the façade's face (world x0, z0, x1, z1), and the face's z. */
const BASILICA_RECT: [number, number, number, number] = [-84, -260, 84, -37.3];
const smooth01 = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** The nearest distance where the orbit's centre is (world x, z). */
function nearestAt(x: number, z: number): number {
  // metres outside the square: the oval (its centre on the obelisk, z 150), else the rectangles
  const zo = z + (SLAB.a0 + SLAB.a1) / 2;
  const r = Math.hypot(x / OVAL_HALF.across, zo / OVAL_HALF.along);
  let out = Math.max(0, r - 1) * OVAL_HALF.along;
  for (const [x0, z0, x1, z1] of SQUARE_RECTS) out = Math.min(out, Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)));
  // behind the façade's face the centre lies under the building a pointer touched: the deeper, the nearer the
  // camera would come to the face, so the nearest grows with the depth, and gives it back toward the dome
  const [bx0, , bx1, face] = BASILICA_RECT;
  let beyond = NEAREST.beyond;
  if (x > bx0 && x < bx1 && z < face) {
    const depth = face - z;
    beyond += depth * (1 - smooth01((depth - 70) / 40));
  }
  return NEAREST.square + (beyond - NEAREST.square) * smooth01(out / NEAREST.band);
}

/** The first view for a window of this shape (width over height): the distance at which the whole island, the
 *  slab with its plinth and the dome over it, stays inside the window through a turn at the starting elevation,
 *  turning about HOME. HOME is on the ground (the foot of the steps, a little under it): a zoom that finds no
 *  ground under the pointer (the void, or a ray past the slab's far edge) is about this point, and one under the
 *  ground would bring the camera down onto the paving looking into it. Night one's fit lifted the point so the
 *  island sat centred top to bottom (17.5 m under the ground at 2000 by 1200); on the ground the island sits a
 *  little low and 4 percent farther (798 m against 765). */
const HOME: [number, number, number] = [0, 0, 0];
function firstView(aspect: number): number {
  const hw = WIDTH / 2 + WIDTH * 0.022, hd = DEPTH / 2 + WIDTH * 0.022, zDome = DOME_ALONG - (SLAB.a0 + SLAB.a1) / 2;
  // the plinth's corners and the corners of what stands at the slab's edge; the cross, and the dome's shoulder
  const pts: number[][] = [[0, FLOOR_Y + 132.75, zDome]];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) pts.push([sx * hw, -(BASE + WIDTH * 0.012), sz * hd], [sx * hw, 25, sz * hd]);
  for (let k = 0; k < 8; k++) pts.push([30 * Math.cos(k * 0.7854), FLOOR_Y + 72, zDome + 30 * Math.sin(k * 0.7854)]);
  const t = Math.tan((ORBIT.fov * RAD) / 2), ce = Math.cos(ORBIT.elevation * RAD), se = Math.sin(ORBIT.elevation * RAD);
  const [cx, cy, cz] = HOME;
  /** How far the island reaches in the frame from azimuth a: to the side, down and up, the window's edges at 1. */
  const reach = (a: number, d: number): [number, number, number] => {
    const s = Math.sin(a * RAD), c = Math.cos(a * RAD);
    let side = 0, lo = Infinity, hi = -Infinity;
    for (const [qx, py, qz] of pts) {
      const px = qx - cx, pz = qz - cz;
      const along = px * s + pz * c, depth = d - along * ce - (py - cy) * se;
      const v = ((py - cy) * ce - along * se) / depth / t;
      side = Math.max(side, Math.abs(px * c - pz * s) / depth / t / aspect);
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    return [side, lo, hi];
  };
  let near = 420, far = 20000;
  for (let i = 0; i < 26; i++) {
    const d = (near + far) / 2;
    let inside = true;
    for (let k = 0; k < 24 && inside; k++) {
      const r = reach(ORBIT.azimuth + 15 * k, d);
      inside = r[0] <= 0.94 && -r[1] <= 0.93 && r[2] <= 0.93;
    }
    if (inside) far = d;
    else near = d;
  }
  return far;
}

/** The dome's own colliders (dome.ts's parts, measured in the world October 8): the drum and its base as a cross of
 *  two boxes round its circle (31.5 m), the shell as a sphere through the ribs' feet and the third lucarnes, the
 *  lantern, and the ball and cross. */
function domeColliders(): CameraCollider[] {
  const z = DOME_ALONG - (SLAB.a0 + SLAB.a1) / 2, R = 31.5, k = 22.6;
  return [
    { box: [-R, 50, z - k, R, 88, z + k] },
    { box: [-k, 50, z - R, k, 88, z + R] },
    { sphere: [0, 85.5, z, 28.6] },
    { box: [-8, 113, z - 8, 8, 134.5, z + 8] },
    { box: [-1.5, 134, z - 1.5, 1.5, 143, z + 1.5] },
  ];
}

/** The two fountains (square.fountain, instanced, so not read off the grid): their basins and caps, world boxes. */
const FOUNTAIN_BOXES: [number, number, number, number, number, number][] = [
  [54.8, 0, 144.8, 64.8, 9, 154.6],
  [-64.8, 0, 144.8, -54.8, 9, 154.6],
];

/** Which parts are read as level boxes for the camera (instanced parts are left out: the figures stand inside what
 *  their buildings make), and the grid they are read at, metres. */
const SOLID = /^(basilica\.(body|roof|facade|steps|corridor)|colonnade\.(stylobate|entablature|roof)|square\.obelisk|context\.(wall|roof|front\.stone))/;
const CELL = 4;

/**
 * The rest of what the camera never enters, read off the model's parts: every triangle of a solid part is sampled
 * at half a cell into a grid of the highest point over each 4 m cell (in the world), the heights rounded up to
 * whole cells, and the cells gathered into boxes (runs along x of one height, then runs of the same run along z).
 * A box stands from under the ground to its height, so an arcade, a courtyard's edge or an overhang is solid.
 */
function solidColliders(parts: Part[]): CameraCollider[] {
  const g = new Group();
  setIntoWorld(g);
  g.updateMatrixWorld(true);
  const m = g.matrixWorld.elements;
  const x0 = SLAB.s0 - 16, z0 = (SLAB.a0 - SLAB.a1) / 2 - 16;
  const nx = Math.ceil((SLAB.s1 - SLAB.s0 + 32) / CELL), nz = Math.ceil((SLAB.a1 - SLAB.a0 + 32) / CELL);
  const top = new Float32Array(nx * nz).fill(-Infinity);
  const w = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const p of parts) {
    if (p.instances || !SOLID.test(p.name)) continue;
    const P = p.positions, I = p.indices;
    for (let t = 0; t < I.length; t += 3) {
      for (let c = 0; c < 3; c++) {
        const o = I[t + c] * 3, x = P[o], y = P[o + 1], z = P[o + 2];
        w[c * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
        w[c * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
        w[c * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      }
      const e = Math.max(Math.hypot(w[3] - w[0], w[5] - w[2]), Math.hypot(w[6] - w[0], w[8] - w[2]), Math.hypot(w[6] - w[3], w[8] - w[5]));
      const n = Math.max(1, Math.ceil(e / (CELL / 2)));
      for (let u = 0; u <= n; u++) {
        for (let v = 0; v <= n - u; v++) {
          const a = u / n, b = v / n, c = 1 - a - b;
          const x = c * w[0] + a * w[3] + b * w[6], y = c * w[1] + a * w[4] + b * w[7], z = c * w[2] + a * w[5] + b * w[8];
          const i = Math.floor((x - x0) / CELL), j = Math.floor((z - z0) / CELL);
          if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
          if (y > top[j * nx + i]) top[j * nx + i] = y;
        }
      }
    }
  }
  // heights rounded up to whole cells; anything under 3 m (kerbs, the paving's bands) is left to the ground
  const h = (i: number, j: number): number => {
    const y = top[j * nx + i];
    return y < 3 ? 0 : Math.ceil(y / CELL) * CELL;
  };
  const out: CameraCollider[] = [];
  let open = new Map<string, [number, number, number, number]>();
  for (let j = 0; j <= nz; j++) {
    const next = new Map<string, [number, number, number, number]>();
    if (j < nz) {
      for (let i = 0; i < nx; ) {
        const y = h(i, j);
        let k = i + 1;
        while (k < nx && h(k, j) === y) k++;
        if (y > 0) {
          const key = `${i},${k},${y}`;
          next.set(key, open.get(key) ?? [i, k, y, j]);
          open.delete(key);
        }
        i = k;
      }
    }
    for (const [i, k, y, j0] of open.values()) out.push({ box: [x0 + i * CELL, -30, z0 + j0 * CELL, x0 + k * CELL, y, z0 + j * CELL] });
    open = next;
  }
  return out;
}

export type Hour = 'palm' | 'evening' | 'morning' | 'noon';
export const HOURS: Record<Hour, { utc: string }> = {
  palm: { utc: '2025-04-13T08:15:00Z' },
  evening: { utc: '2025-04-13T17:44:22Z' },
  morning: { utc: '2025-04-13T07:30:00Z' },
  noon: { utc: '2025-04-14T10:12:08Z' },
};

/** The palm hour's light, sky and air (THE HOUR, at the head of this file). Values from Jack's frames, sampled in
 *  their sRGB (each box x, y, w, h in pixels of the 2200 px rendition, a mean in linear light):
 *    the sky   DSC_7086 (-009, 11:51, looking north across the square at the north hemicycle): the top edge
 *              40-2160 x 10-70, 239,248,255; just over the colonnade 1300,200,200,40, 235,245,253. DSC_6834 (-001,
 *              09:12, looking west-north-west at the façade): the top right corner 2140,4,56,56, 229,242,255. Both are
 *              clipped in blue: a bright, cool, nearly white deck, a little darker and bluer away from the sun (west
 *              north-west) than across it (north). Nothing in his frames is a cream sky toward the basilica; the
 *              sun's side (east-south-east, over the Tiber) is the bright one at this hour.
 *    the stone DSC_6834's clean shafts of the lower order 695,300,50,300 and 955,300,45,300: 193,189,186 and
 *              200,197,193 (the façade faces the sun's side, 29 degrees off it). The exposure is set so that the
 *              same shafts come out at that value and hue from 110 m (materials.ts holds the stone's albedo).
 *  The light (October 8, round two, after the core's dome landed; the gate a luminance histogram of the first view,
 *  the slab only, against DSC_7159 from the dome, and the shafts at 1:1 against DSC_6834). Under an overcast the
 *  stone is modelled from above: the deck overhead is several times brighter than near the horizon (the CIE overcast
 *  has its zenith three times its horizon), so what faces up (the paving, the sagrato, the colonnade's walk, the
 *  roofs) is lit well beyond what stands upright, and the city round about gives little back. The dome's stops
 *  carry that: overhead his clipped cool white (in scene light about 3.5 times the horizon's), at the horizon the
 *  pale cool grey his DSC_7086 shows just over the colonnade, a luminous line over a darker, cooler city haze. The
 *  bounce from below (`light.sky.ground`) is the city's: dark and neutral, about a fifth of the horizon sky. The key
 *  is the sun through a thinner part of the deck from its true bearing, a little firmer than night one's, but held
 *  soft: his shafts in DSC_6834 are lit nearly flat across their width (187 to 194 over three quarters of it), which a
 *  strong key would not give, and his frames show no cast shadows. The dome shows his sky; its light on the stone
 *  (`ENV`, the scene's environment intensity) and the exposure are set together so that the shafts come out at his
 *  value from 110 m. First view, the slab's luminance p5/25/50/75/95 (sRGB levels): 97/132/146/158/207 before
 *  (shafts 222,219,213), 88/118/139/151/196 now (shafts 195,193,189; his 194,192,189); DSC_7159 55/106/137/163/204.
 *  The middle half is still narrower than his (33 levels against 57): the light does not give that without a hard
 *  key his frames do not show (at a sun of 3.5 it reaches 50, with p95 at 174 and every shadow crisp); his range is
 *  the materials' (dark setts against white travertine, windows, roofs, the crowd).
 *  (November 29) His November 22 edit of DSC_6834 is about 20 levels brighter than the one this hour was set on (its
 *  shafts 217,213,212, walls 170,150,135; the hand-off into the photograph jumped 20 levels at 2000x1200, 24 at
 *  1920x975) and flatter: each shaft reads 209 to 219 on both sides. The sky's light goes up (0.465 to 0.6) and the key
 *  down a little (1.7 to 1.55); the exposure, and so the sky, the void and the lamps as shown, stays. The rest of the
 *  step is the façade's own colour and shelter (materials.ts FACE). One light for the whole island: nothing ramps on
 *  the way down. docs/photography-run/islands/rome-colour-2026-11-29/LOG.md. */
const PALM = {
  sun: { color: 0xfffaf2, intensity: 1.55 },
  light: { exposure: 0.87, tone: 'neutral', sky: { zenith: 0xf3f5f6, horizon: 0xc4cad0, ground: 0x77756f, intensity: 1, glow: 1.1 } },
  /** the sky's light on the stone against the dome as shown (scene.environmentIntensity) */
  env: 0.6,
  // the void as shown until the core's sky lands: the deck's pearl at the window's middle, its grey at the corners
  void: { centre: 0xe2e7ea, corner: 0xb4bcc3 },
  // the sky by bearing, as shown (sampled again from DSC_7086 and DSC_6834: cool, nearly white, clipped in blue).
  // Overhead the clipped white everywhere; the horizon brightest and a touch warmer on the sun's side (117 degrees,
  // over the Tiber), DSC_7086's pale cool grey to the north, DSC_6834's cooler grey toward the basilica (west).
  // Under the horizon a cool blue-grey haze over the city (the engine's air takes it from about 2 degrees down,
  // cooler and darker toward the nadir), so the horizon reads as a luminous line and looking down reads as air
  sky: {
    stops: [
      { bearing: 0, zenith: 0xf4f9fd, horizon: 0xe4ebf1, below: 0xdee6ee, nadir: 0xa0aab4 },
      { bearing: 117, zenith: 0xf7fafc, horizon: 0xebeeef, below: 0xe3e8ec, nadir: 0xa5abb1 },
      { bearing: 200, zenith: 0xf4f9fd, horizon: 0xe5eaee, below: 0xdde4eb, nadir: 0xa1a9b1 },
      { bearing: 288, zenith: 0xf2f8fd, horizon: 0xdde6ee, below: 0xd5dfea, nadir: 0x9ba6b2 },
    ],
    sunGlow: 0.5,
  },
  // the meteorological range of the morning's synops (Ciampino, 06 and 09 UTC): 15 to 20 km
  air: { visibility: 17500 },
} as const;

/** Plain stand-in tones (?look=clay), for looking at the geometry without the materials. */
const CLAY: Record<MaterialId, { color: number; roughness: number; metalness?: number }> = {
  travertine: { color: 0xd9cfbd, roughness: 0.82 },
  lead: { color: 0x7d8288, roughness: 0.6, metalness: 0.2 },
  tile: { color: 0xb0836a, roughness: 0.9 },
  paving: { color: 0x6f6d6c, roughness: 0.92 },
  granite: { color: 0xb0736a, roughness: 0.7 },
  gilt: { color: 0xd0a040, roughness: 0.35, metalness: 0.9 },
  bronze: { color: 0x4a4038, roughness: 0.55, metalness: 0.6 },
  plaster: { color: 0xd6b98a, roughness: 0.9 },
  opening: { color: 0x14161a, roughness: 0.4 },
  water: { color: 0x6f97a6, roughness: 0.15 },
  strata: { color: 0x5a4c40, roughness: 0.95 },
  garden: { color: 0x3d4a34, roughness: 0.95 },
};

/** The model's frame (x east, z south, the obelisk at the origin) set into the engine's world. */
function setIntoWorld(group: Group): void {
  const [ax, az] = bearing(AXIS_BEARING);
  group.rotation.y = Math.atan2(-ax, az);
  group.position.set((SLAB.s0 + SLAB.s1) / 2, 0, -(SLAB.a0 + SLAB.a1) / 2);
}

function meshOf(part: Part, material: Material): Mesh {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(part.positions, 3));
  g.setAttribute('normal', new BufferAttribute(part.normals, 3));
  if (part.uvs) g.setAttribute('uv', new BufferAttribute(part.uvs, 2));
  if (part.glow) g.setAttribute('glow', new BufferAttribute(part.glow, 1));
  // the travertine reads its shelter (occlusion.ts); a part that was not reckoned is open to the sky
  if (part.material === 'travertine') g.setAttribute('soot', new BufferAttribute(part.soot ?? new Float32Array(part.positions.length / 3), 1));
  g.setIndex(new BufferAttribute(part.indices, 1));
  let mesh: Mesh;
  if (part.instances) {
    const im = new InstancedMesh(g, material, part.instances.length / 16);
    im.instanceMatrix.array.set(part.instances);
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    mesh = im;
  } else {
    g.computeBoundingSphere();
    mesh = new Mesh(g, material);
  }
  mesh.name = part.name;
  mesh.castShadow = part.castShadow !== false;
  mesh.receiveShadow = true;
  return mesh;
}

/** Site coordinates (metres along the axis from the obelisk, east positive; metres south of it) in the engine's world. */
export function siteToWorld(along: number, south: number, y = 0): [number, number, number] {
  return [(SLAB.s0 + SLAB.s1) / 2 - south, y, along - (SLAB.a0 + SLAB.a1) / 2];
}

export interface HolyCitiesStats {
  hour: Hour;
  parts: { name: string; material: MaterialId; triangles: number; instances: number }[];
  triangles: number;
  buildMs: number;
  colliders?: number;
}

/** The hour an address asks for. */
export const hourOf = (search = ''): Hour => (['palm', 'evening', 'morning', 'noon'] as const).find((h) => h === new URLSearchParams(search).get('hour')) ?? 'palm';

/** The island's definition for an address's query (see the head of this file). */
export function holyCities(search = ''): IslandDef {
  const q = new URLSearchParams(search);
  const hour = hourOf(search);
  const only = q.get('only')?.split(',').filter(Boolean);
  const flat = q.get('look') === 'flat';
  const sunAt = sunPosition(HOURS[hour].utc, ORIGIN.lat, ORIGIN.lon);

  const clay = q.get('look') === 'clay';
  // the hour's wind from the record, for the gusts drawn on the stones (?wind=plain leaves them off)
  const blowing = windAt(HOURS[hour].utc);
  const [dx, , dz] = bearingToWorld(blowing.from + 180, 0, UP_BEARING);
  const made = flat || clay ? null : makeMaterials(hour, q.get('wind') === 'plain' ? undefined : { down: [dx, dz], gust: blowing.gust });
  const materials = new Map<MaterialId, Material>();
  const materialFor = (id: MaterialId): Material => {
    let m = materials.get(id);
    if (!m) {
      if (flat) {
        m = new MeshBasicNodeMaterial({ color: 0x1c1c1c });
      } else if (made) {
        m = made.byId[id];
      } else {
        const c = CLAY[id];
        const s = new MeshStandardNodeMaterial({ color: c.color, roughness: c.roughness, metalness: c.metalness ?? 0 });
        if (id === 'opening' && hour === 'evening') {
          s.emissive = new Color(0xffc98a);
          s.emissiveIntensity = 2.2;
        }
        m = s;
      }
      materials.set(id, m);
    }
    return m;
  };

  /** A part's material: its own variant where it has one (materials.ts PART_VARIANTS), else its material's. */
  const materialOf = (p: Part): Material => (made && PART_VARIANTS[p.name] ? made.variants[PART_VARIANTS[p.name]] : materialFor(p.material));

  // the model is built once, for the ground and for the rest
  let built: Part[] | null = null;
  let buildMs = 0;
  const model = (): Part[] => {
    if (!built) {
      const t0 = performance.now();
      built = buildIsland(only);
      buildMs = performance.now() - t0;
    }
    return built;
  };

  // the first view for this window (the engine keeps an island's own distance when the window changes shape); one
  // wider than WIDEST is framed as a WIDEST one, its top and bottom cropped (../widest.ts)
  const first = firstView(typeof window === 'undefined' ? 5 / 3 : Math.min(WIDEST, window.innerWidth / Math.max(1, window.innerHeight)));
  const colliders: CameraCollider[] = [];

  const light: IslandDef['light'] =
    hour === 'palm'
      ? { ...PALM.light, sky: { ...PALM.light.sky } }
      : hour === 'evening'
        ? { exposure: 1.2, fill: { sky: 0x36436c, ground: 0x241c16, intensity: 1.3 } }
        : hour === 'morning'
          ? { exposure: 1, fill: { sky: 0xdfe6ee, ground: 0x8d8780, intensity: 1.5 } }
          : { exposure: 1 };

  return {
    id: 'holy-cities',
    extent: { size: [WIDTH, DEPTH], min: 0, max: 8, lat: ORIGIN.lat, lon: ORIGIN.lon, upBearingDeg: UP_BEARING },
    datum: 0,
    // noon and palm are the real sun (palm's dimmed by the deck); the other two hours drive the key in build()
    ...(hour === 'noon' ? { sun: { utc: HOURS.noon.utc } } : {}),
    ...(hour === 'palm' ? { sun: { utc: HOURS.palm.utc, ...PALM.sun }, void: { ...PALM.void }, sky: { stops: PALM.sky.stops.map((s) => ({ ...s })), sunGlow: PALM.sky.sunGlow }, air: { ...PALM.air } } : {}),
    light,
    // the first view fills the window with the whole island (firstView); the nearest by place, the angles and what
    // the camera never enters are THE CAMERA's, at the head of this file (the colliders are filled in by build).
    // The far plane is long so that a check can look straight down from 20 km through a 1 degree lens (a plan)
    camera: {
      fov: ORBIT.fov,
      azimuth: ORBIT.azimuth,
      elevation: ORBIT.elevation,
      distance: first,
      target: HOME,
      minDistance: NEAREST.square,
      maxDistance: Math.max(1100, first * 1.45),
      minElevation: 11,
      maxElevation: 90,
      limits: (x: number, z: number) => ({ minDistance: nearestAt(x, z) }),
      close: { ...NEAREST.close },
      colliders,
      clearance: 2,
      driftPeriod: 170,
      far: 30000,
    },
    // the door (the manual, DESCENT): where Jack stood for "The façade before Mass" (rome-first-20250413-001,
    // DSC_6834, 09:12, 31 mm on the D7500): along -110.4 from the obelisk, 15.3 m south of the axis, the lens 1.77 m over
    // the paving, looking 13.1 degrees up and 21.2 right of the front's normal. Solved on November 29 (the log,
    // rome-colour-2026-11-29) with the front's columns on their plinths: without them every fit set the lens 2.6 to 2.9 m
    // up and the platform's edge, which hides the portico's steps in his frame, did not. (Before: -110.2, 15.6, 2.8 m; from
    // October -111.5, 25.2 m, 9 m too far south: pipeline/holy_cities_vantage/README.md.) The target is through the photograph's centre, the field of view its vertical
    // one, the roll its own. The hour stays 10:15 (the lead's call): the descent does not change the light.
    // It ends on the core's cut (the manual, THE CUT) to that photograph, named here because the room still opens
    // on its old cover (Jack, October 8, 20:50: the rooms stay as they are for now); the target through the
    // photograph's centre and its vertical field of view are the cut's "fov about the middle".
    descent: {
      position: [-15.308, 5.05, 39.598],
      target: [22.014, 27.669, -50.377],
      fov: 23.708,
      roll: -0.884,
      seconds: 4,
      arrival: 'cut',
      photo: { id: 'rome-first-20250413-001' },
    },
    slab: { baseDepth: BASE, headroom: 150 },
    ground: () => {
      // the square's own ground (square.ts: the whole slab, at levels.ts's heights); a level plane stands in when
      // the square is left out by ?only=
      const group = new Group();
      group.name = 'holy-cities.ground';
      const laid = model().filter((p) => p.name === GROUND);
      if (laid.length) {
        setIntoWorld(group);
        for (const p of laid) group.add(meshOf(p, materialOf(p)));
      } else {
        const plane = new Mesh(new PlaneGeometry(WIDTH, DEPTH), materialFor('paving'));
        plane.rotation.x = -Math.PI / 2;
        plane.receiveShadow = true;
        group.add(plane);
      }
      return group;
    },
    // world x is metres north of the axis, world z metres east along it, from the slab's centre
    borderHeight: (x: number, z: number) => groundY(z + (SLAB.a0 + SLAB.a1) / 2, -x),
    build: (ctx: IslandContext) => {
      const parts = model().filter((p) => p.name !== GROUND);
      const group = new Group();
      group.name = 'holy-cities.model';
      setIntoWorld(group);
      const stats: HolyCitiesStats = { hour, parts: [], triangles: 0, buildMs };
      for (const p of parts) {
        group.add(meshOf(p, materialOf(p)));
        const n = p.instances ? p.instances.length / 16 : 1;
        stats.parts.push({ name: p.name, material: p.material, triangles: p.indices.length / 3, instances: p.instances ? n : 0 });
        stats.triangles += (p.indices.length / 3) * n;
      }
      ctx.world.add(group);
      (globalThis as unknown as { __holyCities?: HolyCitiesStats }).__holyCities = stats;
      // what the camera never enters (THE CAMERA): the engine reads this list once build is done
      colliders.push(...domeColliders(), ...solidColliders(parts), ...FOUNTAIN_BOXES.map((box) => ({ box })));
      stats.colliders = colliders.length;
      // the wind's clock (wind.ts): the stones' gusts and the fronds read it
      ctx.onFrame((_dt, t) => {
        windTime.value = t;
      });
      // the fronds in the wind of the hour, and `gust(worldPoint)` beside the numbers (fronds.ts)
      if (q.get('fronds') !== '0') Object.assign(stats, addFronds(ctx, hour === 'palm' ? 'morning' : hour, HOURS[hour].utc));
      // for the light's checks: set the exposure, the key and the sky's share at once (island.mjs eval:)
      Object.assign(stats, {
        tune: (o: { exposure?: number; sun?: number; env?: number }) => {
          if (o.exposure !== undefined) ctx.exposure = o.exposure;
          if (o.sun !== undefined) ctx.sun.intensity = o.sun;
          if (o.env !== undefined) (ctx.scene as unknown as { environmentIntensity: number }).environmentIntensity = o.env;
          ctx.requestFrame();
        },
      });

      if (hour === 'evening') {
        // the afterglow stands in for the key: low in the west-north-west, where the sun went down
        ctx.sunDirection.fromArray(bearingToWorld(sunAt.azimuth, 11, UP_BEARING));
        ctx.sun.color.set(0xf2b49a);
        ctx.sun.intensity = 0.5;
      } else if (hour === 'morning') {
        // the sun's true bearing behind full cloud: a little direction, no hard shadow to speak of
        ctx.sunDirection.fromArray(bearingToWorld(sunAt.azimuth, Math.max(sunAt.altitude, 30), UP_BEARING));
        ctx.sun.color.set(0xf4f1ea);
        ctx.sun.intensity = 0.9;
      }
      // the sky's light on the stone, set with the exposure on his shafts (PALM)
      if (hour === 'palm') (ctx.scene as unknown as { environmentIntensity: number }).environmentIntensity = PALM.env;
      if (flat) ctx.scene.background = new Color(0xffffff);
      // lab probes, ?probe=a,b (each its own file, loaded only when asked for; any of them together)
      // the crowd and the dressed square are on by default for Jack's review (director, October 8, evening);
      // ?probe=none turns them off
      const probes = (q.get('probe') ?? 'crowd').split(','), probing: Promise<void>[] = [];
      // the façade's travertine, his shafts' stone as a tile (stone-tile.ts): the reveal held for it
      if (made) probing.push(loadStoneTile());
      // a probe, ?probe=crowd (loaded only when asked for): the Palm Sunday crowd and procession (probe-crowd.ts)
      if (probes.includes('crowd')) probing.push(import('./probe-crowd').then((m) => void Object.assign(stats, { crowd: m.addCrowd(ctx, hour, HOURS[hour].utc) })));
      addJackChair(ctx); // ?chair=on: the chair under Jack as November 6 had it (jack-chair.ts); by default none: he stands on the paving
      // with the crowd, the square dressed for the Mass: the altar's canopy, the ambo, the steps' lawns, the olive
      // trees, the hanging, the barriers, the screens, the scaffold, the roof stand (square-dress.ts)
      // trees, with or without the dressing (?probe=none keeps the mapped trees: square-dress.ts addSquareTrees)
      probing.push(import('./square-dress').then((m) => { const dress = probes.includes('crowd') ? m.addSquareDress(ctx) : undefined; Object.assign(stats, { dress, trees: m.addSquareTrees(ctx, dress?.stands, HOURS[hour].utc) }); }));
      // ?probe=fountains: the fountains in the wind (probe-fountains.ts)
      if (probes.includes('fountains')) probing.push(import('./probe-fountains').then((m) => void Object.assign(stats, { fountains: m.addFountains(ctx, HOURS[hour].utc) })));
      addVisit(ctx); // "Where I stood": the label over him, the visit to his eye (touches/visit.ts)
      // with the crowd and the dressing, the giant screens carry the Mass live, filmed from the island's own cameras
      // (broadcast.ts); ?screens=dark leaves them dark, as they were
      return Promise.all(probing).then(() => {
        const { crowd, dress, trees } = stats as HolyCitiesStats & { crowd?: CrowdInfo; dress?: DressInfo; trees?: { object?: Object3D } };
        if (q.get('screens') === 'dark' || !crowd || !dress) return;
        return import('./broadcast').then((m) => void Object.assign(stats, { broadcast: m.addBroadcast(ctx, dress, crowd, trees?.object ?? null) }));
      });
    },
  };
}
