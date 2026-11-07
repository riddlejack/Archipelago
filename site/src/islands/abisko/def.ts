// The Abisko island on the shared engine (site/src/islands; the manual is the head of types.ts): the shore of
// Torneträsk under the aurora of 20 to 24 March 2025. This is island.ts's assembly and its frame logic with the
// engine's stage in place of the stand-in's.
//
// The island brings its own ground (snow and ice over its own rasters), the material of the cut faces, the
// aurora, the pine at the cut's vantage, the scrub and the spindrift. The engine brings the renderer, the
// camera, the skirts, cap and plinth, the key light with its shadow map, the fill and the tiers.
//
// The key light is the aurora, so the def has no `sun`. Every frame the hook writes the key's colour from the
// light the sky throws; it writes the key's direction only when the sky's brightest part has moved 0.6 degrees
// from where the light was last put, because every move redraws the engine's shadow map.
import { Group, MathUtils, Vector3, type Color, type Material, type Mesh, type Sprite, type Vector2 } from 'three/webgpu';
import type { CameraCollider, IslandContext, IslandDef, IslandDescent, IslandHandle } from '../types';
import { createAurora, type AuroraKept } from './aurora';
import { createBank } from './bank';
import { createCrack, type Crack } from './crack';
import fellsDoc from './data/fells.json';
import shoreDoc from './data/shore.json';
import shore60Doc from './data/shore60.json';
import shore100Doc from './data/shore100.json';
import { createEnv, type Env } from './env';
import { createGround, loadSnowDetail, prefetchSnowDetail, type Ground, type SnowDetail } from './ground';
import { createPine } from './pine';
import { extremes, gOf, label, moment, SPAN_MIN, windAt } from './record';
import { COVER_HEX, createCover, type Cover } from './descent';
import { createDogs, prefetchTeam, type Dogs, type Pace } from './dogs';
import { aroundLight } from './figures';
import { createJackSled, prepareSeat, sledWay, type JackSled } from './jack-sled';
import { photographerOn, spotOf } from '../touches/photographer';
import { createScrub } from './scrub';
import { mountShoreWood } from './shore-wood';
import { createSpindrift } from './spindrift';
import { createTreeFoot } from './stems';
import { createFarFell } from './far-fell';
import { PHOTO, pineAt } from './tree-trace';
import { GROWN, leanFaces, loadGrown, loadTerrain, prefetchCut, type CutDoc, type CutName, type GrownDoc, type Terrain } from './terrain';
import { addVisit } from '../touches/visit';

export interface AbiskoOptions {
  /** the extent: the true-scale shore (66 m; 'shore60' the 60 m one of rounds one and two, 'shore100' the 100 m one of round five), or the shore with the
   *  skyline squeezed onto its rim */
  cut?: CutName;
  /** the snow's look, one of two material sets */
  snow?: 'a' | 'b';
  /** where the record starts: replayed minutes along the four nights, or a named minute; default 20 March 22:40 */
  g?: number | 'brightest' | 'quietest';
  /** hold the record at g instead of playing it */
  hold?: boolean;
  /** start at one of the free views instead of the orbit */
  view?: AbiskoViewName;
  /** the sled team: crosses the ice once on arrival and again on a click on the ice; false leaves it out */
  dogs?: boolean;
  /** how Enter arrives: 'cut', lined up on his cover photograph and cut to it (the engine's `descent.photo`), or
   *  'cloud', the bank of cloud closing over the window (round two). Left out: `?arrival=` in the address, else
   *  ARRIVAL. */
  arrival?: 'cut' | 'cloud';
  /** the team's pace across the ice: 'trot', the working trot a tour team keeps (Jack, October 9, wanted them slower), or 'gallop', the crossing of rounds one to three. Left out: `?pace=` in the address,
   *  else 'trot'. */
  pace?: Pace;
}

/** The arrival by default. Jack, October 8, suggested aligning the camera as closely as possible to where the trees stand, then letting the photograph appear. The engine's cut
 *  (islands-core-3, 4913c83) registers his photograph on the last frame through `descent.photo` and morphs it into
 *  the room's first screen; ?arrival=cloud keeps round two's cloud bank to compare. */
const ARRIVAL: 'cut' | 'cloud' = 'cut';

/** A grown cut's camera (GROWTH.md C.6): far enough for the whole slab from its farthest orbit (far / near stays
 *  under the 2e4 that switches WebGL2 to log depth), and the orbit's farthest at which the 700 m slab fills the window. */
const GROWN_FAR = 3000;
const GROWN_MAX_DISTANCE = 1200;
/** Where a grown cut opens: the orbit's centre out on the lake GROWN_OUT metres before the pine along the cover's
 *  look reversed, and the camera behind the pine and above it, looking out over the ice. */
const GROWN_OUT: [number, number] = [-27, 66];
const grownStart = (d: GrownDoc): { azimuth: number; elevation: number; distance: number; target: [number, number, number] } => {
  const target: [number, number, number] = [d.vantage.x + GROWN_OUT[0], 3, d.vantage.z + GROWN_OUT[1]];
  // (azimuth as the engine turns it: the camera at target + distance (sin az, ., cos az))
  const azimuth = MathUtils.radToDeg(Math.atan2(-GROWN_OUT[0], -GROWN_OUT[1]));
  return { azimuth, elevation: 13, distance: 95, target };
};

/** A free camera, in the shape __island.setCamera takes: metres in the slab's frame, degrees. */
export interface AbiskoView {
  position: [number, number, number];
  target: [number, number, number];
  fov?: number;
}

export type AbiskoViewName = 'vantage' | 'tree' | 'ice' | 'snow';

/** What the lab page and the checks hold of a mounted island (window.__abisko). */
export interface AbiskoChecks {
  /** replayed minutes along the four nights, now */
  g(): number;
  /** the record's minute now, in CET: "21 March, 01:40" */
  label(): string;
  setG(g: number, hold?: boolean): void;
  extremes: { brightest: number; quietest: number };
  /** the free views, or null while the island is not mounted */
  views(): Record<AbiskoViewName, AbiskoView> | null;
  /** put the camera at a free view; the orbit and its drift rest until the pointer or __island.setView */
  view(name: AbiskoViewName): void;
  /** the door's view: standing where the photograph was taken */
  vantage(): void;
  tree(): void;
  /** how many times the key light has been moved since mount (each move redraws the shadow map) */
  lightMoves(): number;
  /** send the sled team across the ice; false if it is crossing, or left out */
  runDogs(): boolean;
  /** Right after a click (click(), below): where the team that click sent stands from the eye, for its voices
   *  (sound/team-start.ts): metres to the middle of the dogs and its side of the view (-1 left .. 1 right); null if the
   *  click did not send it (already under way, left out, or the click missed the ice). */
  teamSent(): { metres: number; pan: number } | null;
  /** a click on the island at a world point (the engine's pick): on the ice it sends the team. True if it
   *  landed on the ice; a click on land or in the void does nothing. */
  click(point: { x: number; y: number; z: number } | null): boolean;
  /** the door, the engine's (handle.descend, as the page's Enter): the camera flies to where he stood, with his
   *  photograph's lens, and the engine cuts to the photograph (or, with arrival 'cloud', the cloud bank of
   *  descent.ts covers the window); resolves at the end and holds there until ascend() */
  descend(): Promise<void>;
  /** the way back, the engine's (handle.ascend): the camera rises to the orbit it left */
  ascend(): Promise<void>;
  /** 0 no cloud ... 1 the window is the even cloud (always 0 with arrival 'cut') */
  covered(): number;
  /** for the checks: the descent's progress as the cloud last had it (ctx.descent) and the cloud's rise, or null
   *  while not mounted or with arrival 'cut' (the path is the engine's: hold it with __island.descentAt(p)) */
  descentState(): { progress: number; cover: number } | null;
  /** how Enter arrives on this mount */
  arrival: 'cut' | 'cloud';
}

export type AbiskoIslandDef = IslandDef & { abisko: AbiskoChecks };

type Doc = CutDoc & { site: { lat: number; lon: number }; bin: string };
// each cut's raster, written by pipeline/island_abisko.py into site/public under the name its JSON gives (too large for
// git; the script reproduces them)
const DOCS = { shore: shoreDoc, shore60: shore60Doc, shore100: shore100Doc, fells: fellsDoc } as unknown as Partial<Record<CutName, Doc>>;
// the grown cuts (GROW-SPEC.md), whichever of data/grow.json, grow640.json and grow800.json the pipeline has written
for (const [path, d] of Object.entries(import.meta.glob('./data/grow*.json', { eager: true, import: 'default' }))) {
  const name = path.replace(/^.*\/(grow\d*)\.json$/, '$1') as CutName;
  if (GROWN.includes(name)) DOCS[name] = d as Doc;
}
const binOf = (d: Doc): string => `/_islands/abisko/${d.bin}`;

/** Replayed minutes per real second: slower where the record is active, as the room plays it. */
const RATE_QUIET = 1.8;
const RATE_ACTIVE = 0.6;
const EASE_S = 2.6;
/** The slab's foot below the lake's ice, metres (the terrain's own default, and the engine's base). */
const BASE_DEPTH = 7;

/**
 * The wind's hollow round the pine's foot and the low drift in its lee (pipeline/island_abisko.py, `well`: baked into
 * the cut at its vantage, the pine's foot under October's lens) moved to where the pine stands under the lens in use
 * (tree-trace.ts THE LENS, pineAt; November 7, M12: the photograph's lens is the default and puts the foot 2.9 m nearer
 * where he stood). Without it the pine stood out of its hollow on the drift's edge and the hollow lay empty behind it.
 * Done here, after the load, on the heights the ground, heightAt and the height texture share (and the ground's own
 * positions and normals), not in terrain.ts: that file is in the bake's key. Nothing moves under ?pine=model.
 */
function moveWell(t: Terrain, cutDoc: CutDoc): void {
  const v = cutDoc.vantage;
  const p = pineAt(v);
  const mx = p.x - v.x, mz = p.z - v.z;
  if (Math.hypot(mx, mz) < 1e-6) return;
  const n = cutDoc.n, half = cutDoc.size_m / 2, cell = cutDoc.size_m / (n - 1);
  if (t.heights.length !== n * n) return;
  const a = (cutDoc.wind_local_deg * Math.PI) / 180;
  const cw = Math.cos(a), sw = Math.sin(a);
  const well = (dx: number, dz: number): number => {
    const lee = dx * cw + dz * sw, cross = -dx * sw + dz * cw;
    return -0.22 * Math.exp(-((Math.hypot(dx, dz) / 1.3) ** 2)) + 0.16 * Math.exp(-(((lee - 3.2) / 2.6) ** 2) - (cross / 1.2) ** 2);
  };
  // (the cells either one reaches: 10 m round both centres)
  const R = 10;
  const lo = (u: number): number => Math.max(0, Math.floor((u + half) / cell));
  const hi = (u: number): number => Math.min(n - 1, Math.ceil((u + half) / cell));
  const c0 = lo(Math.min(v.x, p.x) - R), c1 = hi(Math.max(v.x, p.x) + R);
  const r0 = lo(Math.min(v.z, p.z) - R), r1 = hi(Math.max(v.z, p.z) + R);
  const pos = t.ground.getAttribute('position');
  const P = pos.array as Float32Array;
  for (let r = r0; r <= r1; r++) {
    const z = -half + r * cell;
    for (let c = c0; c <= c1; c++) {
      const x = -half + c * cell;
      const i = r * n + c;
      t.heights[i] += well(x - p.x, z - p.z) - well(x - v.x, z - v.z);
      P[i * 3 + 1] = t.heights[i];
    }
  }
  pos.needsUpdate = true;
  t.heightTex.needsUpdate = true;
  // the normals in the window, as computeVertexNormals makes them (each face's area-weighted normal summed at its
  // corners: the grid's two triangles a cell, a a+n a+1 and a+1 a+n a+n+1), from the faces of the window and a cell round it
  const nrm = t.ground.getAttribute('normal');
  if (!nrm) return;
  const N = nrm.array as Float32Array;
  const fr0 = Math.max(0, r0 - 1), fr1 = Math.min(n - 2, r1), fc0 = Math.max(0, c0 - 1), fc1 = Math.min(n - 2, c1);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const i = (r * n + c) * 3; N[i] = N[i + 1] = N[i + 2] = 0; }
  const add = (i: number, x: number, y: number, z: number): void => {
    const r = Math.floor(i / n), c = i % n;
    if (r < r0 || r > r1 || c < c0 || c > c1) return;
    N[i * 3] += x; N[i * 3 + 1] += y; N[i * 3 + 2] += z;
  };
  const face = (i: number, j: number, k: number): void => {
    const ax = P[j * 3] - P[i * 3], ay = P[j * 3 + 1] - P[i * 3 + 1], az = P[j * 3 + 2] - P[i * 3 + 2];
    const bx = P[k * 3] - P[i * 3], by = P[k * 3 + 1] - P[i * 3 + 1], bz = P[k * 3 + 2] - P[i * 3 + 2];
    // (three's order: (c - b) x (a - b) for the face a b c, the same normal as (b - a) x (c - a))
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
    add(i, x, y, z); add(j, x, y, z); add(k, x, y, z);
  };
  for (let r = fr0; r <= fr1; r++) {
    for (let c = fc0; c <= fc1; c++) {
      const a0 = r * n + c;
      face(a0, a0 + n, a0 + 1);
      face(a0 + 1, a0 + n, a0 + n + 1);
    }
  }
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const i = (r * n + c) * 3;
      const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
      N[i] /= l; N[i + 1] /= l; N[i + 2] /= l;
    }
  }
  nrm.needsUpdate = true;
}
/** The fill is the same sky seen dimly from every side: this share of the key's colour, at this strength. */
const FILL_SHARE = 0.25;
const FILL_INTENSITY = 0.2;
/** The key light follows the sky's brightest part in steps of this many degrees. */
/** The key light's strength over the aurora's own light (three's Lambert divides by pi: open snow should land
 *  near sRGB 95,160,140 at the record's brightest minute, brighter than the photograph's so it reads small). */
const KEY_GAIN = 3.2;
const LIGHT_STEP_DEG = 0.6;
/** The cover photograph's whole width over a 2000 x 1200 window, as the vertical field of view, degrees. */
const PHOTO_FOV = MathUtils.radToDeg(2 * Math.atan(PHOTO.size[0] / (2000 / 1200) / 2 / PHOTO.k));
const COS_LIGHT_STEP = Math.cos(MathUtils.degToRad(LIGHT_STEP_DEG));

interface Live {
  ctx: IslandContext;
  terrain: Terrain;
  env: Env;
  ground: Ground;
  /** the material createGround made for its own cut faces; it goes onto the engine's */
  sides: Material | null;
  /** the close snow's scan, shared by the ground and the bank */
  detail: SnowDetail;
  views: Record<AbiskoViewName, AbiskoView>;
}

const materialsOf = (m: Mesh): Material[] => (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []);

export function abiskoDef(o: AbiskoOptions = {}): AbiskoIslandDef {
  // the visitor's page passes no options: there the 100 m square is the default (round five's, made the default on
  // October 10: he called the room finished), `?cut=shore` the 66 m cut of round three, and a
  // grown cut is reached by ?cut=grow (grow640, grow800) in the address
  const cutAsked = o.cut ?? (typeof location === 'undefined' ? undefined : (new URLSearchParams(location.search).get('cut') as CutName | null) ?? undefined);
  const cut: CutName = cutAsked && DOCS[cutAsked] ? cutAsked : 'shore100';
  const doc = DOCS[cut]!;
  // a grown cut: the 66 m cut is its inset, loaded as itself (terrain.ts loadGrown)
  const grown = GROWN.includes(cut) ? (doc as unknown as GrownDoc) : null;
  const insetDoc = grown ? DOCS[grown.inset.cut]! : null;
  // the orbit's distances were set on the 60 m slab: a larger one is framed from as much further, so it fills the
  // window as the 60 m one did (the default view measured at 2000 x 1200: the 66 m slab at 127.6 m is as wide as the
  // 60 m one at 116, within 0.3 per cent)
  const grow = (grown ? insetDoc!.size_m : doc.size_m) / 60;
  // the 100 m square (round five) opens at the 66 m cut's pose, so the two are seen side by side from one place: the
  // pine as large in the window, more snow and ice round it
  const opens = Math.min(grow, 66 / 60);
  const ends = extremes();
  // what the mount will wait on begins now, while the engine starts the renderer (ISLANDS 12: the island within 2 s):
  // the cut's raster and bake and the workers making its fields (terrain.ts), the snow scan's decode, and the team's
  // 7.7 MB of glTF (build holds the reveal for it)
  if (typeof window !== 'undefined') {
    if (insetDoc) prefetchCut(binOf(insetDoc), insetDoc);
    else prefetchCut(binOf(doc), doc);
    prefetchSnowDetail();
    if (o.dogs !== false) prefetchTeam();
  }

  let g = typeof o.g === 'string' ? ends[o.g] : (o.g ?? gOf(0, '22:40'));
  let hold = !!o.hold;
  // the record's three signals as shown, eased toward the minute's own
  let intensity = 0;
  let restless = 0;
  let activity = 0;
  const snap = (): void => {
    const m = moment(g);
    intensity = m.intensity;
    restless = m.restless;
    activity = m.activity;
  };
  snap();

  let live: Live | null = null;
  let lightMoves = 0;
  let dogs: Dogs | null = null;
  let cracks: Crack | null = null;
  let story: JackSled | null = null;
  let door: Cover | null = null;
  let sentAt = -Infinity;
  const runDogs = (): boolean => {
    const ok = story ? story.click() : dogs ? dogs.run() : false;
    if (ok) {
      askFrame();
      sentAt = performance.now();
    }
    return ok;
  };

  /** The engine draws by itself except while paused and at the still tier; there a change made from outside the loop asks for its frame the way a hand on the camera does. */
  const askFrame = (): void => live?.ctx.rig.onInput?.();

  const show = (name: AbiskoViewName): void => {
    if (!live) throw new Error('abisko: the island is not mounted');
    const v = live.views[name];
    if (!v) throw new Error(`abisko: no view ${name}`);
    live.ctx.rig.setFree(v.position, v.target, v.fov);
    askFrame();
  };

  // The door (the manual in types.ts, DESCENT): where he stood for the cover, with its lens (`PHOTO`, the camera
  // the pine was traced through, so the model lies under his photograph there), laid in ground() where the
  // ground's height is known; the engine reads it after build and fits the photograph to the window by `photo`.
  // With arrival 'cloud' the cloud bank closes over the arrival instead, driven by the engine's progress, and at 1
  // the window is COVER_HEX, which the room opens under.
  const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('arrival');
  const arriveBy: 'cut' | 'cloud' = o.arrival ?? (asked === 'cut' || asked === 'cloud' ? asked : ARRIVAL);
  const paced = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('pace');
  const pace: Pace = o.pace ?? (paced === 'gallop' ? 'gallop' : 'trot');
  const descent: IslandDescent & { photo?: { id: string; size?: [number, number]; k?: number; centre?: [number, number] } } = {
    position: [0, 2, 10],
    target: [0, 2, 0],
    // the photograph's height fitted to a 2000 x 1200 window, for an engine that does not read `photo`
    fov: PHOTO_FOV,
    seconds: 3.5,
    photo: { id: PHOTO.id, size: PHOTO.size, k: PHOTO.k, centre: PHOTO.centre },
    ...(arriveBy === 'cloud' ? { colour: COVER_HEX, cover: (p: number) => door?.cover(p) } : {}),
  };
  /** The engine's handle for this island while it is mounted (the lab's window.__island, which every mount sets). */
  const engine = (): IslandHandle | null => {
    const h = (globalThis as { __island?: { handle?: IslandHandle | null } }).__island?.handle ?? null;
    return h && live && h.ctx === live.ctx ? h : null;
  };

  const abisko: AbiskoChecks = {
    g: () => g,
    label: () => label(g),
    setG(v, h = hold) {
      g = v;
      hold = h;
      snap();
      askFrame();
    },
    extremes: ends,
    views: () => live?.views ?? null,
    view: show,
    vantage: () => show('vantage'),
    tree: () => show('tree'),
    lightMoves: () => lightMoves,
    runDogs,
    teamSent() {
      const huskies = dogs?.object.getObjectByName('abisko-huskies');
      if (!live || !huskies || performance.now() - sentAt > 100) return null;
      const mid = new Vector3(), p = new Vector3();
      let n = 0;
      for (const d of huskies.children) { d.getWorldPosition(p); mid.add(p); n++; }
      if (!n) return null;
      mid.divideScalar(n);
      const cam = live.ctx.camera;
      const metres = cam.position.distanceTo(mid);
      const ndc = mid.clone().project(cam);
      return { metres, pan: Math.max(-1, Math.min(1, ndc.z > 1 ? 0 : ndc.x)) };
    },
    click(point) {
      if (!live || !point) return false;
      if (live.terrain.shoreAt(point.x, point.z) >= -0.5 || point.y <= -0.5) return false;
      // the ice cracks where the click lands (the click's canvas is the inset's: GROWTH.md D 3b), and the team
      // comes across again
      const o = live.terrain.outer;
      if (!o) cracks?.hit(point.x, point.z);
      else if (o.insideInset(point.x, point.z)) cracks?.hit(point.x - o.at[0], point.z - o.at[1]);
      runDogs();
      askFrame();
      return true;
    },
    descend() {
      const h = engine();
      if (!h?.descend) throw new Error('abisko: the island is not mounted');
      return h.descend();
    },
    ascend: () => engine()?.ascend?.() ?? Promise.resolve(),
    covered: () => door?.covered() ?? 0,
    descentState: () => door?.state() ?? null,
    arrival: arriveBy,
  };

  const colliders: CameraCollider[] = [];

  return {
    id: 'abisko',
    abisko,
    descent,
    extent: { size: [doc.size_m, doc.size_m], min: doc.min_m, max: doc.max_m, lat: doc.site.lat, lon: doc.site.lon, upBearingDeg: doc.back_deg },
    // the lake's ice is y = 0
    datum: 0,
    // the pine and the scrub pines stand up to 8 m over the ground: the shadow map must take them in
    // (a grown cut: the plinth of the 66 m cut, in metres, and its faces drawn 16 columns a metre: the engine's
    // proportional ones would be 15 m wide and 8 m thick, and 68 cm a column, GROWTH.md A3, A26)
    slab: { baseDepth: BASE_DEPTH, headroom: 9, ...(grown ? { faceStep: 0.0625, plinth: { margin: 1.5, thickness: 0.8 } } : {}) },
    // night: the fill starts black and takes the aurora's colour in build(), before the first frame
    light: { exposure: 1, fill: { sky: 0x000000, ground: 0x000000, intensity: FILL_INTENSITY } },
    // the island draws its own sky (the aurora and the stars); the engine's dome only carries the cover's night:
    // the zenith above his tree (sRGB 46,51,54) and the green the aurora throws on the sky near the horizon
    sky: 'night',
    night: { zenith: 0x05080a, horizon: 0x0b1c14 },
    // the stand-in's default look: the slab low in the window, its upper half left to the sky. The orbit turns
    // about a point above the snow, and its lowest elevation (less the rig's 5 degrees of give) still holds the
    // camera above that point, so above the ground, at every distance.
    camera: {
      fov: 32,
      // (a grown cut opens on a visitor near the pine looking out over the lake: GROWN_START)
      ...(grown ? grownStart(grown) : { azimuth: 28, elevation: 13, distance: 116 * opens }),
      minElevation: 8,
      // straight down (Jack could not tilt further down)
      maxElevation: 90,
      // the closest view is the closest that holds beside his photographs (ISLANDS section 9). Round two brought
      // the near detail (the snow's grain from the scan, the bank, the dogs, the pine's needles, the cracks in
      // depth), so the camera may come to each thing as close as it holds, by where the orbit's centre is
      minDistance: 2,
      // (a grown cut: the whole slab fits the window at fov 32 from about 1200 m, GROWTH.md C.6)
      maxDistance: grown ? GROWN_MAX_DISTANCE * (grown.size_m / 700) : 190 * grow,
      limits: (x, z) => {
        const t = live?.terrain;
        if (!t) return {};
        const sd = t.shoreAt(x, z);
        const { x: px, z: pz } = pineAt(t.doc.vantage);
        // the bank and the shore: 1 m; the ice and the team on it: 1.5 m; the pine and the open snow: 2 m
        if (Math.abs(sd) < 2) return { minDistance: 1 };
        if (sd < 0) return { minDistance: 1.5 };
        if (Math.hypot(x - px, z - pz) < 6) return { minDistance: 2 };
        return { minDistance: 2 };
      },
      // close in, the camera may come down to the snow's own level and look along it
      close: { distance: 12, minElevation: 2 },
      // the pine's trunk (filled in build, where the ground's height is known)
      colliders,
      // the orbit turns about a point well above the snow, so the island sits in the lower half of the window
      // and the sky above its far rim has the upper half
      ...(grown ? {} : { target: [0, 7.5, 0] as [number, number, number] }),
      far: grown ? GROWN_FAR : 900,
    },

    async ground(ctx) {
      const detailIn = loadSnowDetail();
      const terrain = grown ? await loadGrown(grown, insetDoc!, binOf(insetDoc!), BASE_DEPTH) : await loadTerrain(binOf(doc), doc, BASE_DEPTH);
      // (the pine's hollow under the lens in use: moveWell; a grown cut's heights are its inset's, in the inset's frame)
      moveWell(terrain, grown ? insetDoc! : doc);
      const env = createEnv(ctx.governor.tier, ctx);
      // THE DETAIL RUNGS (governor.ts): the rung the pieces read (env.ts)
      ctx.onDispose(ctx.governor.onDetail((level) => { env.detail = level; }));
      const detail = await detailIn;
      const ground = createGround(terrain, env, o.snow === 'b' ? 'b' : 'a', detail);

      // createGround's object holds the ground, its own cut faces and its own plinth. The engine hangs the
      // skirts, the cap and the plinth, so only what is drawn on terrain.ground goes into the world; the cut
      // faces' material is kept for the engine's skirt (build), and the rest is never drawn.
      const tops: Mesh[] = [];
      const spare: Mesh[] = [];
      let sides: Material | null = null;
      ground.object.traverse((c) => {
        const m = c as Mesh;
        if (!m.isMesh) return;
        if (m.geometry === terrain.ground || m.userData.abiskoTop) tops.push(m);
        else {
          spare.push(m);
          if (m.geometry === terrain.skirt) sides = materialsOf(m)[0] ?? null;
        }
      });
      if (tops.length === 0) throw new Error('abisko: createGround gave no mesh on terrain.ground');
      let top: Mesh | Group;
      if (tops.length === 1) {
        top = tops[0];
        top.removeFromParent();
      } else {
        top = new Group();
        for (const m of tops) top.add(m);
      }
      top.name = 'abisko ground';

      const h = (x: number, z: number): number => terrain.heightAt(x, z);
      // (the pine's foot under the lens, tree-trace.ts THE LENS: the door's eye, its foot plus PHOTO.eye, stays put)
      const { x: vx, z: vz } = pineAt(terrain.doc.vantage);
      const foot = h(vx, vz);
      live = {
        ctx,
        terrain,
        env,
        ground,
        sides,
        detail,
        views: {
          // the seam's view: where he stood, along his photograph's axis (PHOTO, in the pine's frame), at the
          // photograph's height fitted to a 2000 x 1200 window (a free view has no lens shift, so the pine sits a
          // little left of where the photograph has it; the descent's end is exact)
          vantage: {
            position: [vx + PHOTO.eye[0], foot + PHOTO.eye[1], vz + PHOTO.eye[2]],
            target: [vx + PHOTO.eye[0] + PHOTO.axis[0] * 10, foot + PHOTO.eye[1] + PHOTO.axis[1] * 10, vz + PHOTO.eye[2] + PHOTO.axis[2] * 10],
            fov: PHOTO_FOV,
          },
          tree: { position: [vx + 9, foot + 5, vz + 13], target: [vx, foot + 3, vz] },
          // (on the lake by the bank, as on the 60 m cut: placed from the pine, which keeps its ground in every cut)
          ice: { position: [vx - 19, 1.3, vz + 33.6], target: [vx - 25, 0, vz + 18], fov: 50 },
          snow: { position: [vx + 6, h(vx + 6, vz - 6) + 1.3, vz - 6], target: [vx + 14, h(vx + 14, vz - 14), vz - 14], fov: 50 },
        },
      };

      // the door ends at the vantage view
      const v = live.views.vantage;
      descent.position = [...v.position];
      descent.target = [...v.target];
      descent.fov = v.fov;

      ctx.onDispose(() => {
        // what the island holds outside the world: the terrain's rasters, and the stand-in parts never drawn
        terrain.heightTex.dispose();
        terrain.metaTex.dispose();
        terrain.lakeTex.dispose();
        terrain.skirt.dispose();
        for (const m of spare) {
          m.geometry?.dispose();
          for (const mat of materialsOf(m)) if (mat !== sides) mat.dispose();
        }
        live = null;
      });
      return top;
    },

    borderHeight: (x, z) => (live ? live.terrain.heightAt(x, z) : 0),

    build(ctx) {
      if (!live) throw new Error('abisko: build() before ground()');
      const { terrain, env, ground, sides, detail } = live;

      // the engine's cut faces (slab.ts names the mesh) in the island's material
      const skirt = ctx.world.getObjectByName('island skirt') as Mesh | undefined;
      if (skirt?.isMesh && sides) {
        for (const mat of materialsOf(skirt)) mat.dispose();
        skirt.material = sides;
      }
      // and in fewer slivers: the same outline and the same vertices along the ground's edge (terrain.ts
      // leanFaces; it gives null, and the engine's own geometry stays, if that is not laid out as it expects)
      const lean = skirt?.isMesh ? leanFaces(skirt.geometry) : null;
      if (skirt && lean) {
        skirt.geometry.dispose();
        skirt.geometry = lean;
      }

      // A grown cut: what is laid on the 66 m cut's rasters stands on the inset, in its own frame (`local`, placed at
      // `at`). The pieces that read those rasters by world position in their shaders (the bank, the team) are left
      // out there until they are re-anchored (GROWTH.md D: 2a, 3b). The aurora is the 66 m cut's, scaled about where
      // he stood for the cover (aurora.ts AuroraPlace); the spindrift and the falling snow follow the camera there.
      const local = terrain.outer?.inset ?? terrain;
      const at = terrain.outer?.at ?? [0, 0];
      const frameBound = !!terrain.outer;
      const onInset = new Group();
      onInset.name = 'abisko inset';
      onInset.position.set(at[0], 0, at[1]);
      const eye = new Vector3();
      const v0 = pineAt(terrain.doc.vantage);
      const aurora = createAurora(env, local.size, frameBound
        ? { slab: terrain.size, at, eye: [v0.x + PHOTO.eye[0], terrain.heightAt(v0.x, v0.z) + PHOTO.eye[1], v0.z + PHOTO.eye[2]] }
        : undefined);
      // the shore's snowbank over the seam between the land's snow and the lake's ice
      const bank = frameBound ? null : createBank(terrain, env, o.snow === 'b' ? 'b' : 'a', detail);
      const pine = createPine(env);
      // the snow cone at the pine's foot, its well's rim, and the dry stems through the snow round it and before it
      const foot = createTreeFoot(local, env, o.snow === 'b' ? 'b' : 'a', detail);
      const scrub = createScrub(local, env);
      const drift = createSpindrift(terrain, env, () => ctx.view.centre);
      // Jack and the sled (jack-sled.ts): with the photographer here, ?sled=stop (the default) has the team come round
      // and pull up beside his spot on a route of its own; ?sled=swap keeps its line
      const withHim = photographerOn(ctx.query, 'abisko');
      const way = sledWay(typeof location === 'undefined' ? null : new URLSearchParams(location.search));
      const spot = withHim ? spotOf('abisko', descent) : null;
      const team = o.dogs === false ? null : createDogs(terrain, env, pace, spot && way === 'stop' ? { route: { near: [spot.x, spot.z] } } : {});
      // the team appears with the island, never after it (ISLANDS 12: the island arrives whole, at once)
      if (team) ctx.hold(team.loaded);
      // MAX DETAIL (detail.ts): the team owed until it has loaded (the reveal holds for it at most 8 s; a capture's
      // frames wait for it whatever it takes)
      if (team && env.max) {
        let loaded = 0;
        const done = (): void => {
          loaded = 1;
        };
        void team.loaded.then(done, done);
        ctx.onDispose(ctx.pending(() => 1 - loaded));
      }
      dogs = team;
      // the light from all round the people on the snow take (figures.ts), for Jack at his tripod on the shore
      // (touches/photographer.ts): under the overhead aurora he was otherwise a black cutout beside the lit musher
      if (team) ctx.world.userData.aroundLight = aroundLight(team.lamp);
      // HIS SEAT. He is in one place at a time, his camera with him: in the basket, or at his tripod on the shore
      // (touches/photographer.ts, driven by jack-sled.ts). ?sled=stop (the default): the team comes round and pulls up
      // beside his spot, he gets off, sets up the tripod and takes the photograph; a click on the ice is the call to go.
      // ?sled=swap: he changes places only while neither the sled nor his spot is in view. Without the photographer
      // (?photographer=off, the recorders under live=1 or max detail) he rides, as in the intro film.
      const legs = team && withHim ? prepareSeat(ctx.world, terrain.size / 2) : null;
      story = team && legs ? createJackSled(ctx, terrain, team, way, legs) : null;
      ctx.onDispose(() => { story = null; });
      const crack = createCrack(local, env, ctx.renderer);
      cracks = crack;
      const { x: vx, z: vz } = pineAt(terrain.doc.vantage);
      pine.object.position.set(vx, terrain.heightAt(vx, vz), vz);
      const py = terrain.heightAt(vx, vz);
      colliders.length = 0;
      colliders.push({ box: [vx - 0.45, py - 0.5, vz - 0.45, vx + 0.45, py + 3.2, vz + 0.45] });
      onInset.add(...(frameBound ? [] : [aurora.object]), foot.object, scrub.object);
      if (frameBound) ctx.world.add(aurora.object);
      ctx.world.add(onInset, pine.object);
      if (bank) ctx.world.add(bank.object);
      if (drift) ctx.world.add(drift.object);
      // at the governor's floor (weak machines only; his Mac does not reach it) the spindrift stands down: the cheapest
      // loss, 0.8 to 1.2 ms (islands-engine-r7's floor part B, October 12; ?tier=3&floor=on shows it)
      if (drift) {
        ctx.onDispose(ctx.governor.onFloor((on) => { drift.object.visible = !on; }));
        if (ctx.governor.floor) drift.object.visible = false;
      }
      const fell = createFarFell(local); if (fell) onInset.add(fell.object);
      // a grown cut's birch wood along the shore and on the islet, outside the inset (shore-wood.ts)
      if (frameBound) mountShoreWood(ctx, terrain, env);
      if (team) ctx.world.add(team.object);
      // the far fell and the team are hidden at the reveal and shown later: the reveal's compile draws them once,
      // unseen, so neither makes a shader in the first flight (round six, P1: compiles.mjs found the far fell and a
      // dog's shadow passes made after the reveal)
      const showFor = (o3: { visible: boolean }) => ctx.forCompile(() => { const was = o3.visible; o3.visible = true; return () => { o3.visible = was; }; });
      if (fell) showFor(fell.object);
      if (team) showFor(team.object);
      // the falling snow warms in the musher's headlamp
      if (team && drift) drift.snow.lamp(team.lamp.glow);

      const pieces: object[] = [ground, aurora, foot, pine, scrub, crack, ...[bank, drift, team].filter((p) => p !== null)];
      // with ?team=cross the team crosses once on arrival, a few seconds in (never at the still tier, where nothing
      // runs); by default it rests on the ice and a click sends it
      let arrival = team && team.mode === 'cross' && ctx.governor.tier < 4 ? 2.5 : -1;
      ctx.onDispose(() => {
        // three draws every Sprite with one geometry of its own, shared by all sprites on the page. The
        // engine's sweep of the world would dispose it, and the next island's sprites (the stars ride on
        // one) then draw with destroyed buffers. So sprites leave the world first; only their materials go.
        const sprites: Sprite[] = [];
        ctx.world.traverse((c) => {
          if ((c as Sprite).isSprite) sprites.push(c as Sprite);
        });
        for (const s of sprites) {
          s.removeFromParent();
          s.material.dispose();
        }
        // a piece that holds something outside its meshes may free it here
        for (const p of pieces) (p as { dispose?: () => void }).dispose?.();
      });

      // the wind blows one way across this cut; its speed is the record's
      const wl = MathUtils.degToRad(terrain.doc.wind_local_deg);
      (env.uWind.value as Vector2).set(Math.cos(wl), Math.sin(wl));
      let windMinute = NaN;

      // the key light and the fill, from the sky
      const toSky = new Vector3();
      const placed = new Vector3();
      lightMoves = 0;
      const light = (): void => {
        (env.uSkyLight.value as Color).copy(aurora.light);
        ctx.sun.color.copy(aurora.light);
        ctx.sun.intensity = KEY_GAIN;
        ctx.fill.color.copy(aurora.light).multiplyScalar(FILL_SHARE);
        if (toSky.copy(aurora.keyDir).lengthSq() < 1e-12) return;
        toSky.normalize();
        if (lightMoves > 0 && placed.dot(toSky) >= COS_LIGHT_STEP) return;
        placed.copy(toSky);
        ctx.sunDirection.copy(toSky);
        lightMoves++;
      };
      ctx.fill.groundColor.setRGB(0, 0, 0);
      ctx.fill.intensity = FILL_INTENSITY;
      light();

      // the door's cover, with arrival 'cloud': the bank of cloud the engine's descent drives (the engine makes its
      // first call, with 0, after build)
      if (arriveBy === 'cloud') door = createCover(ctx, env);
      ctx.onDispose(() => {
        door = null;
      });

      // (November 6) the replayed minute, the three signals eased toward it and the aurora's own state step by dt, not by
      // the island's clock: kept with it, so an intro film's last frame and the live island it hands over to show the
      // same sky (page/intro.ts; before, the live island's night had run on from its own build, and the curtains, their
      // ripple and the key light jumped at the hand-over)
      ctx.onDispose(ctx.keepWithClock('abisko aurora', () => ({ g, intensity, restless, activity, aurora: aurora.kept() }), (v) => {
        const k = v as { g: number; intensity: number; restless: number; activity: number; aurora: AuroraKept } | null;
        if (!k || !Number.isFinite(k.g) || hold) return;
        g = k.g;
        if ([k.intensity, k.restless, k.activity].every(Number.isFinite)) ({ intensity, restless, activity } = k);
        if (k.aurora) aurora.keep(k.aurora);
      }));
      ctx.onFrame((dt, t) => {
        const now = moment(g);
        if (!hold) g = (g + dt * (RATE_QUIET + (RATE_ACTIVE - RATE_QUIET) * now.activity)) % SPAN_MIN;
        const k = hold ? 1 : 1 - Math.exp(-dt / EASE_S);
        intensity += (now.intensity - intensity) * k;
        restless += (now.restless - restless) * k;
        activity += (now.activity - activity) * k;
        env.uTime.value = t;
        env.uMinute.value = g;
        env.uIntensity.value = intensity;
        env.uRestless.value = restless;
        env.uActivity.value = activity;
        // the modelled wind is hourly: looked up once a replayed minute
        const minute = Math.floor(now.ms / 60000);
        if (minute !== windMinute) {
          windMinute = minute;
          env.uWindSpeed.value = windAt(now.ms).ms;
        }
        aurora.update(dt, t);
        light();
        ground.update(dt, t);
        pine.update(dt, t);
        // (the eye in the inset's frame)
        eye.set(ctx.camera.position.x - at[0], ctx.camera.position.y, ctx.camera.position.z - at[1]);
        foot.update(dt, t, eye);
        scrub.update(dt, t);
        fell?.update(eye);
        drift?.update(dt, t);
        crack.update(dt, t);
        if (team) {
          if (arrival >= 0 && t >= arrival) {
            arrival = -1;
            team.run();
          }
          // (where he is decides the basket before the team is laid out)
          if (story) story.update(dt, t);
          team.update(dt, t);
          // its shadows move with it: only the near maps holding it are redrawn on a frame it moved (light.ts, Movers)
          ctx.shadows.moving = [team.object];
        }
      });

      if (o.view) show(o.view);
      addVisit(ctx); // "Where I stood": the label over him, the visit to his eye (touches/visit.ts)
    },
  };
}
