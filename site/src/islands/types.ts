// The island engine: one slab of ground floating in the void, lit by one sun, turned by the pointer.
// Six islands stand on it (docs/photography-run/islands/ISLANDS.md, section 3). This comment is its manual.
//
// MOUNTING
//   import { mountIsland } from '../islands';
//   const handle = await mountIsland(host, def, opts?);   // resolves when the first frame is on screen
//   await handle.dispose();                               // frees everything the island allocated
// One island is alive at a time. The engine keeps ONE renderer and one GPU context for the page's life: dispose
// takes the island's geometry, materials, shadow map and render targets and removes the canvas from the host;
// the next mountIsland draws with the same renderer. (A renderer is rebuilt only if the next island asks for a
// different depth scheme; the old one is destroyed first. releaseRenderer() destroys it for good.)
// The canvas is fixed to the window (position: fixed; the page must not scroll) and its backing store is the
// window's CSS size x min(devicePixelRatio, 2) x the governor tier's scale.
//
// WORLD
//   Metres, y up, the slab centred on the origin. +z is the near edge, -z the far edge (it faces the compass
//   bearing `up_bearing_deg`), +x the right edge. y = 0 is the island's datum (`def.datum`, by default the
//   file's sea level): world y = metres in the file - datum.
//   The camera orbits; the world never turns, so the shadow map is drawn once and holds still.
//
// HEIGHTFIELD (what pipeline/island_heights.py writes; any width x height)
//   heights.bin   width x height uint16 little-endian, row-major; row 0 is the far edge (-z), column 0 the left
//                 edge (-x); sample (i, j) is at x = (i / (width - 1) - 0.5) * W, z = (j / (height - 1) - 0.5) * D;
//                 metres = min_m + value / 65535 * (max_m - min_m)
//   heights.json  only these keys are read: width, height, size_m, min_m, max_m, sea_level_m, up_bearing_deg,
//                 centre { lat, lon }
//   In a def:     import bin from './heights.bin?url'; import meta from './heights.json';
//                 heights: { bin, meta }
//
// THE SLAB
//   The engine's ground is one mesh at the file's resolution with smooth normals. From its border, skirt quads
//   drop straight down to a flat base (`slab.baseDepth` below the datum, by default 8% of the slab's width), so
//   each cut face shows the ground's profile; a thin dark plinth, a little wider than the slab, lies under it.
//   An island with its own ground (tiles, LOD, a displaced sheet) gives `ground(ctx)` and returns its object;
//   the engine then builds only the skirts and the plinth, following `borderHeight(x, z)` (world y on the
//   border; called after ground() has resolved, so it may read what ground() loaded). Without a heights file
//   such an island also gives `extent`.
//
// LIGHT
//   One DirectionalLight, `ctx.sun`, with a PCF shadow map fitted to the whole slab (4096 at tier 0). With
//   `def.sun.utc` its direction is the real sun's for that instant at the file's centre (sun.ts). Without
//   `def.sun` nothing is computed and the light is the island's to drive from its frame hook: write
//   `ctx.sunDirection` (a unit vector from the ground toward the light), `ctx.sun.color`, `ctx.sun.intensity`.
//   The engine places the light and refits its shadow from `ctx.sunDirection` whenever it changes.
//   The shadow map is drawn once and again only when the light moves, the tier changes or the island calls
//   `ctx.shadows.invalidate()`; an island with moving casters sets `ctx.shadows.dynamic = true`.
//   `ctx.fill` is a HemisphereLight, the low sky light that keeps faces turned from the sun dark, not black
//   (`def.light.fill`). `def.light.exposure` is the tone-mapping exposure. No environment map is forced.
//   Tone mapping is ACES filmic for every island, output sRGB; the void is drawn so that it comes out the
//   same whatever the exposure: a dark slate, or the island's own two colours (`def.void`: the window's centre
//   and its corners, as shown). Both can be driven from a frame hook: `ctx.exposure = 0.7` and
//   `ctx.void.centre.set(0x05070a)` (two three Colors; write to them, the engine redraws the void when they
//   change). A descent from day to dusk does both.
//   Shadows: materials are FrontSide and three draws their back faces into the shadow map, so closed meshes
//   need no bias. A single-sheet mesh (a card, a leaf) needs `material.shadowSide = DoubleSide`.
//   Meshes that stand above the highest ground (a dome, trees) are taken into the map by `slab.headroom`.
//   Layer 1 is the shadow layer: an object with `layers.set(1)` is drawn into the shadow map and never by the
//   camera (the slab's own shadow body lives there; the cut faces themselves do not cast).
//
// DRAWING ORDER (`ctx.order`, for `object.renderOrder`)
//   ground 0        the slab, island meshes, anything opaque
//   water 100       the water surface and walls (step 3)
//   afterWater 200  an island's transparent, additive, depth-read-only meshes and point sprites: mist, curtains,
//                   stars, spindrift (`transparent: true, depthWrite: false`)
//   Materials are TSL node materials from 'three/webgpu' and 'three/tsl' (r186). No GLSL ShaderMaterial: the
//   same nodes run on the WebGPU backend and on the WebGL2 one.
//
// CAMERA
//   Perspective; `ctx.rig` is a damped orbit about `camera.target`: a drag orbits (azimuth free, elevation
//   between soft limits), wheel and pinch zoom between soft limits, a release keeps a capped part of its speed,
//   and after about three seconds without a hand the azimuth drifts again by itself. Azimuth 0 looks from the
//   near edge (+z) toward the far one; positive azimuth carries the camera toward +x. `camera.near` and
//   `camera.far` are used as given; the defaults come from the slab's size and reach its far corner from the
//   farthest orbit. Depth is reversed-z in a float buffer on both backends (1 m holds at 35 km with a near
//   plane of a few decimetres); where a WebGL2 context lacks EXT_clip_control the engine falls back to a
//   logarithmic buffer if far / near asks for it, else to the ordinary one. `def.depth` forces a scheme.
//   `ctx.rig.setFree(position, target, fov)` puts the camera anywhere (the orbit and the drift rest until
//   setView or the pointer).
//
// FRAMES
//   `ctx.onFrame((dt, t) => ...)` runs before every drawn frame: dt seconds since the last drawn frame (capped
//   at 0.1), t seconds of island time (it stops while the page is hidden or paused). Return value: unsubscribe.
//   `ctx.governor` is the tier governor (governor.ts); `ctx.governor.onChange(fn)` tells an island when to
//   shed its own cost. At tier 4 the island is a still: frame hooks run only while the pointer moves the camera.
//   `ctx.requestFrame()` asks for one drawn frame (hooks included) whatever the tier, and while paused: for an
//   island whose picture changed by something other than the camera (a record's minute, a toy).
//
// PICKS
//   `handle.onPick(fn)`: 'down' on every primary pointer press, 'up' when it is released without having become
//   a drag, 'cancel' when it became one. Each carries the world point under the pointer (on the ground or a cut
//   face; null in the void). The engine does nothing with them.
//
// CHECKS (window.__island, on every page that mounts an island)
//   ready                        a promise: the first frame is drawn
//   info()                       backend, tier, rate lock, display Hz, canvas and CSS size, draw calls, triangles,
//                                depth scheme, samples, shadow size, view, renderer memory counts, contexts made
//   setView({ az, el, dist })    degrees and metres, at once, no easing; any part may be left out
//   setCamera({ position, target, fov })   a free vantage
//   pause() / resume()           stop the loop and the drift (setView and setCamera still draw a frame)
//   bench(n)                     n frames back to back, each awaited to GPU completion; { median, p95, frames }
//   remount()                    dispose and mount the same island again (the leak check); resolves with info()
//   Address: ?webgl (WebGL2 backend), ?tier=0..4, ?rate=60, ?governor, ?orbit=a|b (two drift presets, see
//   camera.ts), ?aa=msaa|fxaa|none (default msaa).

import type {
  Color,
  ColorRepresentation,
  DirectionalLight,
  Group,
  HemisphereLight,
  Object3D,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';
import type { CameraRig } from './camera';
import type { IslandGovernor } from './governor';
import type { Heightfield } from './heightfield';

/** The keys of heights.json the engine reads (pipeline/island_heights.py writes more; they are ignored). */
export interface HeightsMeta {
  width: number;
  height: number;
  /** [W, D] in metres. */
  size_m: number[];
  min_m: number;
  max_m: number;
  sea_level_m?: number;
  up_bearing_deg?: number;
  centre?: { lat: number; lon: number };
}

export type DepthScheme = 'auto' | 'reversed' | 'logarithmic' | 'standard';

export interface IslandDef {
  /** The island's name, as in its folder. */
  id: string;
  /** The engine's heightfield: the url of heights.bin and heights.json parsed. */
  heights?: { bin: string; meta: HeightsMeta };
  /** For an island with its own ground and no heights file: the slab's size and relief, and where it is. */
  extent?: {
    /** [W, D] in metres. */
    size: [number, number];
    /** Lowest and highest ground in file metres (before the datum is taken off). */
    min: number;
    max: number;
    lat?: number;
    lon?: number;
    upBearingDeg?: number;
  };
  /** Metres subtracted from the file's heights so that world y = 0 is the island's reference level. Default: sea_level_m, else 0. */
  datum?: number;
  /** The real sun for an instant. Left out: the island drives `ctx.sun` itself. */
  sun?: { utc: string; color?: ColorRepresentation; intensity?: number };
  light?: {
    /** Tone-mapping exposure. Default 1. */
    exposure?: number;
    /** The sky fill (a HemisphereLight). Defaults are a clear day's. */
    fill?: { sky?: ColorRepresentation; ground?: ColorRepresentation; intensity?: number };
  };
  camera?: {
    /** Vertical field of view, degrees. Default 32. */
    fov?: number;
    /** Where the orbit starts: degrees, and metres from the target. Default distance: the slab fills the window. */
    azimuth?: number;
    elevation?: number;
    distance?: number;
    /** Soft limits. Defaults: elevation 12 to 75 degrees, distance 0.45 to 1.7 of the default. */
    minElevation?: number;
    maxElevation?: number;
    minDistance?: number;
    maxDistance?: number;
    /** Seconds for one turn of the idle drift; 0 for none. Default 150. */
    driftPeriod?: number;
    /** The point the orbit turns about. Default: the slab's centre, a little under its mean top. */
    target?: [number, number, number];
    /** Used as given. Defaults come from the slab's size. */
    near?: number;
    far?: number;
  };
  /** Default 'auto': reversed-z where the backend has it. All islands on a page should agree (one renderer). */
  depth?: DepthScheme;
  /** The void behind the island as shown: the window's centre and its corners. Default: slate, 30,34,40 to 9,11,14. */
  void?: { centre?: ColorRepresentation; corner?: ColorRepresentation };
  slab?: {
    /** How far below the datum the flat base lies, metres. Default: 8% of the slab's width. */
    baseDepth?: number;
    /** The plinth: how far it stands out beyond the slab and how thick it is, metres; false for none. */
    plinth?: { margin?: number; thickness?: number } | false;
    /** How far above the highest ground the island's own meshes reach, metres (a dome, trees), so the shadow map takes them in. Default 0. */
    headroom?: number;
  };
  /** The island's own ground in place of the engine's heightfield mesh. */
  ground?: (ctx: IslandContext) => Object3D | Promise<Object3D>;
  /** World y of the ground on the slab's border, for the skirts, when `ground` is given. Default: the heightfield. */
  borderHeight?: (x: number, z: number) => number;
  /** Where an island adds its own meshes, sky and lights (to `ctx.world`), and its frame hooks. */
  build?: (ctx: IslandContext) => void | Promise<void>;
}

export interface IslandContext {
  def: IslandDef;
  renderer: WebGPURenderer;
  backend: 'webgpu' | 'webgl2';
  scene: Scene;
  /** Everything of the island hangs here; it is emptied and its geometry and materials are freed on dispose. */
  world: Group;
  camera: PerspectiveCamera;
  rig: CameraRig;
  /** The key light. Its position and shadow are the engine's (from `sunDirection`); colour and intensity are free. */
  sun: DirectionalLight;
  /** Unit vector from the ground toward the light. Write it to move the light. */
  sunDirection: Vector3;
  /** The sky fill. */
  fill: HemisphereLight;
  /** The engine's heightfield, or null for an island without a heights file. */
  heightfield: Heightfield | null;
  /** World y of the ground at (x, z): the heightfield, else `borderHeight`, else 0. */
  heightAt: (x: number, z: number) => number;
  /** The slab in world metres: its size, its lowest and highest ground, and its flat base. */
  slab: { width: number; depth: number; minY: number; maxY: number; baseY: number };
  governor: IslandGovernor;
  /** Run before every drawn frame: dt and t in seconds. Returns the way to stop. */
  onFrame: (fn: (dt: number, t: number) => void) => () => void;
  /** Run on dispose, for what an island allocated outside `world` (textures, render targets, listeners). */
  onDispose: (fn: () => void) => void;
  /** renderOrder slots. */
  order: { readonly ground: 0; readonly water: 100; readonly afterWater: 200 };
  shadows: {
    /** Redraw the shadow map every frame (moving casters). Default false. */
    dynamic: boolean;
    /** Redraw the shadow map on the next frame. */
    invalidate: () => void;
  };
  /** Ask for one drawn frame (frame hooks run), whatever the tier and while paused. */
  requestFrame: () => void;
  /** The void's two colours as shown. Write to them (`.set`, `.setRGB`, `.lerp`); the engine redraws the void. */
  void: { centre: Color; corner: Color };
  /** The tone-mapping exposure. Writable from a frame hook. */
  exposure: number;
}

export interface PickEvent {
  /** down: a press; up: released without a drag (a click); cancel: the press became a drag. */
  type: 'down' | 'up' | 'cancel';
  /** The world point under the pointer, or null in the void. */
  point: Vector3 | null;
  /** The pointer in CSS px from the window's top left. */
  client: [number, number];
}

export interface IslandInfo {
  id: string;
  backend: 'webgpu' | 'webgl2';
  tier: number;
  rateLock: string;
  stride: number;
  displayHz: number;
  canvas: [number, number];
  css: [number, number];
  pixelRatio: number;
  drawCalls: number;
  triangles: number;
  depth: Exclude<DepthScheme, 'auto'>;
  antialias: string;
  shadowMap: number;
  toneMapping: string;
  near: number;
  far: number;
  view: { az: number; el: number; dist: number; free: boolean };
  /** three's own counts of what is alive on the GPU. */
  memory: { geometries: number; textures: number; renderTargets: number; programs: number };
  /** How many renderers (GPU contexts) this page has made. 1 is the mark. */
  contexts: number;
  frames: number;
}

export interface BenchResult {
  frames: number;
  median: number;
  p95: number;
  min: number;
  max: number;
}

export interface IslandHandle {
  ctx: IslandContext;
  /** Frees the island; the renderer stays for the next one. */
  dispose: () => Promise<void>;
  onPick: (fn: (e: PickEvent) => void) => () => void;
  info: () => IslandInfo;
  setView: (v: { az?: number; el?: number; dist?: number }) => void;
  setCamera: (c: { position: [number, number, number]; target: [number, number, number]; fov?: number }) => void;
  pause: () => void;
  resume: () => void;
  bench: (n?: number) => Promise<BenchResult>;
}

export interface MountOptions {
  /** The address's query, for the debug switches. Default: location.search. */
  search?: string;
}
