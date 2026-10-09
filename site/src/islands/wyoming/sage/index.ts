// The Wyoming sage: big sagebrush, rabbitbrush and bunchgrass as geometry (leaves on grown wood, no photograph in
// it), for the island's orbit and for the room's straight-down sheet alike.
//
//   const sage = createSage({ heightAt, density, trail, look: 'a', wind: { speed: 2.93, fromDeg: 316 }, sun: [e, n, u] });
//   world.add(sage.object);                     // the object's frame: x east, y up, z SOUTH (so north is -z), metres
//   each frame: sage.update(dt, t, camera);     // t: the island's clock, seconds
//
// How it is made (each file says more):
//   grow.ts      one plant from a seed: lobes, sprays, wood, the sky each spray sees, every leaf its own blade
//   library.ts   56 plants grown once at load, in slices, packed into textures the vertex shaders read
//   field.ts     where plants stand: seeded, the same at a point whoever asks, a cell at a time
//   lod.ts       how many of a plant's blades a view keeps, and the triangle budget
//   materials.ts leaves, wood and the shade on the ground, in TSL
//   far.ts       the far level: a shrub smaller on screen than its own pictures (about 20 device px per metre for an
//                old mound, 50 for a cushion) is one card painted from pictures of its library plant taken at load,
//                in static blocks the script never touches again; the two levels share a band pixel by pixel.
//                Where the sight line to a card grazes the ground its cut rises (materials.ts grazeCut) and the
//                ground's own stand paint is the stand: from eye level a field of few-pixel cards was a cobbled wall
// Nothing here knows the islands engine. An island mounted with another frame turns `object`; a point's size on
// screen is taken through the object's own world matrix, so a turned or scaled mount needs nothing else.
import * as THREE from 'three/webgpu';
import { CELL, Field, PLACED, P_E, P_HUE, P_N, P_PLANT, P_RADIUS, P_SCALE, P_SLOPE_E, P_SLOPE_N, P_STALKS, P_UP, P_VAL, P_YAW, type Cell, type Look, type Trail } from './field';
import { MAX_BLADES, MAX_WOOD } from './grow';
import { buildLibrary, type Library } from './library';
import { FEWEST, FULL, GRASS_CUT, SHRUB_CUT, packLod, solve, tierOf, tierSizes } from './lod';
import { FAR_K0, bakedPx, leafMaterial, packYaw, makeUniforms, shadeMaterial, woodMaterial, type SageUniforms } from './materials';
import { CHUNK, FarChunks, bakeFar, farMaterial, type FarAtlas } from './far';
import { Batch, NAMES } from './batch';

export type { Look, Trail } from './field';
export { placeFromField, sampler, type FieldRasters, type Placement, type Raster } from './place';
import type { Placement } from './place';
import type { PreparedCells, PreparedSage } from './prepare';
export { prepareSage, warmSage, type PreparedSage, type PrepareOptions } from './prepare';
export type { SageUniforms } from './materials';
export { PALETTE, SOURCES } from './palette';

export interface SageOptions {
  /** ground height, metres up, at (east, north) */
  heightAt: (east: number, north: number) => number;
  /** 0..1 at (east, north): how much of the full stand grows there (land cover, slope). Absent: 1 everywhere. */
  density?: (east: number, north: number) => number;
  /** bare trails: lines of (east, north) points with a width, metres */
  trail?: Trail | Trail[];
  /** a: the closed flat of "Pointing the way through the sage". b: the open brush of the family frame. */
  look?: Look;
  /** the wind: metres a second, and the compass bearing it blows FROM in degrees */
  wind?: { speed: number; fromDeg: number };
  /** unit vector towards the sun: east, north, up */
  sun?: [number, number, number];
  seed?: number;
  /** nothing stands outside [east0, north0, east1, north1] */
  bounds?: [number, number, number, number];
  /** device pixels per metre under which a shrub is not drawn (default 40, lod.ts SHRUB_CUT); a tuft of grass at twice it */
  minPx?: number;
  /** the same for a tuft of grass, where twice the shrub's is not wanted (an orbit that keeps its shrubs to a few pixels has no use for tufts that small) */
  grassPx?: number;
  /** the most triangles the sage submits in a frame, leaves, wood and ground shade together (default 1,150,000) */
  triangles?: number;
  /** put the plants into the sun's shadow map and let them take it. Only where the map is finer than a few centimetres a texel. */
  shadowMap?: boolean;
  /** draw each plant's shade on the ground (default true; turn off where a fine shadow map already does it) */
  groundShade?: boolean;
  /** the plants already placed from mapped fields (placeFromField): density, trail and look's layers are then not used */
  placement?: Placement;
  /** draw the shrubs under about 20 device px per metre as the far level's cards (far.ts; default true). minPx is then the cards' own cut. */
  far?: boolean;
  /** the library, cells and far blocks made ready in workers (prepare.ts prepareSage, with this placement, these bounds and sun) */
  prepared?: PreparedSage;
}

export interface SageStats {
  ready: boolean;
  /** plants drawn this frame, and of them how many are grass */
  plants: number;
  grass: number;
  triangles: { leaves: number; wood: number; shade: number; total: number };
  draws: number;
  /** the budget's factor on every blade count this frame (1: the view is within budget as it is) */
  g: number;
  /** the selection by size on screen (lo: device px a metre at the foot, the band's lower edge): shrubs, tufts, blades wanted at g = 1 and kept */
  bands?: { lo: number; shrubs: number; grass: number; want: number; kept: number }[];
  /** cells looked at this frame, and cells in view not yet worked out */
  cells: number;
  pending: number;
  /** milliseconds the last update took on the CPU; the most any one took after the first selection (a tool may set it to 0) */
  updateMs: number;
  worstMs: number;
  /** milliseconds of script the last selection took in all, and the calls it was made in */
  selectMs?: number;
  selectCalls?: number;
  /** selections committed so far (each one becomes the drawn one whole) */
  commits?: number;
  /** HELD: the reach about the eye (metres), the plants held there, how many of them the view holds, their triangles (all, and in the view), their factor g */
  held?: { radius: number; plants: number; inView: number; triangles: number; inViewTriangles: number; g: number };
  /** the far level: its pictures' bake (ms of script), its cards built, and the triangles of the blocks in the last selection's view */
  far: { ready: boolean; bakeMs: number; cards: number; triangles: number; atlas: [number, number] } | null;
  library: { plants: number; blades: number; wood: number; growMs: number; wallMs: number; bytes: number; where: string } | null;
  /** the work made ready in workers (prepare.ts): the slowest strip's ms placing and working out cells, cells and far blocks laid */
  prepared: { placeMs: number; cellsMs: number; cells: number; blocks: number; at: Record<string, number> } | null;
}

export interface SageDebug {
  detail: number;
  atlas?: FarAtlas;
  /** HELD: device pixels per metre down to which a plant near the eye stays selected whichever way the eye looks (0: none, the view alone chooses) */
  reach: number;
  /** HELD: the held plants' own triangle budget, a share of the sage's */
  heldShare: number;
  /** HELD: the most of the sage's budget the held plants in the view take from the view's own plants (a share) */
  heldInMost: number;
  /** HELD: the held plants' factor g where their budget allows (0: as much as it allows) */
  heldG: number;
  /** HELD: the most triangles the held plants take, a share of the sage's budget */
  heldCap: number;
  /** the reload check: keep a record of the drawn near level's plants within TRACE_R of the eye at each commit */
  trace: boolean;
  /** the plants within r metres of this camera's eye whose ball is inside its view, by key, with what the drawn near
   *  level holds for each (-1: not drawn; else blades kept * 4096 + wood segments kept). Needs trace. */
  audit(camera: THREE.Camera, r: number): { keys: number[]; codes: number[] };
}

export interface Sage {
  object: THREE.Group;
  /** resolves when the library is grown and the first plants can be drawn */
  ready: Promise<void>;
  /** dt, t in seconds on the island's clock; viewportHeightPx is the drawing buffer's height (found from the renderer if absent) */
  update(dt: number, t: number, camera: THREE.Camera, viewportHeightPx?: number): void;
  setWind(speed: number, fromDeg: number): void;
  /** unit vector towards the sun: east, north, up */
  setSun(east: number, north: number, up: number): void;
  uniforms: SageUniforms;
  stats(): SageStats;
  /** for the study page: a factor on every plant's size on screen as the level of detail sees it (1: as it is); the far level's pictures once taken;
   *  trace and audit for the reload check (what the drawn near level holds about an eye, plant by plant) */
  debug: SageDebug;
  /** the triangle budget (SageOptions.triangles), which a mount may change between updates: an orbit that comes in close has more plants large on screen than its first view */
  budget: { triangles: number };
  /** the cuts (SageOptions.minPx, grassPx), which a mount may change between updates: with the far level a shrub is a card from its own size down to minPx, so an orbit that goes far can lower it (1.5 holds a bush to 2 px) at the cost of the cards only */
  cuts: { minPx: number; grassPx: number };
  /**
   * ONE FRAME (round three, builder L). After `ready`: take the far level's pictures now with this renderer and lay
   * every far block (not on the first frames drawn), so that a mount that holds its reveal on the sage shows it whole.
   */
  prime(renderer: THREE.WebGPURenderer): void;
  /** Every draw of the near level shown (empty ones draw nothing) until the next frame is drawn, so that a mount's
   *  compile makes their pipelines now and a zoom never makes one on sight. */
  forCompile(): void;
  dispose(): void;
}

/** HELD (createSage, SLICED): a plant larger on screen than REACH_PX device pixels to the metre at its distance from
 *  the eye (about 30 m in a 2400 px tall window) stays selected whichever way the eye looks; never past REACH_MOST metres */
const REACH_PX = 140, REACH_MOST = 50;
/** the held plants' triangle budget, a share of the sage's own */
const HELD_SHARE = 0, HELD_IN_MOST = 0.6, HELD_G = 0.03, HELD_CAP = 4.4;

/** The near level's draw order: before anything at 0, its fullest tier first (createSage, DRAW ORDER). */
const ORDER_NEAR = -20;

export function createSage(o: SageOptions): Sage {
  const object = new THREE.Group();
  object.name = 'sage';
  const U = makeUniforms();
  const allowed = { triangles: o.triangles ?? 1_150_000 };
  const farWanted = o.far !== false;
  const cuts = { minPx: o.minPx ?? SHRUB_CUT, grassPx: o.grassPx ?? (o.minPx !== undefined ? o.minPx * 2 : GRASS_CUT) };
  const debug: SageDebug = { detail: 1, reach: REACH_PX, heldShare: HELD_SHARE, heldInMost: HELD_IN_MOST, heldG: HELD_G, heldCap: HELD_CAP, trace: false, audit: () => ({ keys: [], codes: [] }) };
  let lib: Library | null = null;
  /** 1 for a library plant that is a grass tuft */
  let isGrass = new Uint8Array(0);
  let field: Field | null = null;
  let disposed = false;

  const setWind = (speed: number, fromDeg: number) => {
    const a = (fromDeg * Math.PI) / 180;
    // blowing FROM a bearing: towards (-sin, -cos) in (east, north); south is +z here
    U.wind.value.set(-Math.sin(a), Math.cos(a), speed);
  };
  const setSun = (east: number, north: number, up: number) => {
    const l = Math.hypot(east, north, up) || 1;
    U.sun.value.set(east / l, up / l, -north / l);
  };
  setWind(o.wind?.speed ?? 2.93, o.wind?.fromDeg ?? 316);
  if (o.sun) setSun(o.sun[0], o.sun[1], o.sun[2]);

  // ---- the shared base geometries: blade numbers and corners, nothing else
  const leafBase = new THREE.BufferGeometry();
  {
    const p = new Float32Array(MAX_BLADES * 9);
    for (let i = 0; i < MAX_BLADES; i++) for (let c = 0; c < 3; c++) { p[(i * 3 + c) * 3] = i; p[(i * 3 + c) * 3 + 1] = c; }
    leafBase.setAttribute('position', new THREE.BufferAttribute(p, 3));
  }
  const woodBase = new THREE.BufferGeometry();
  {
    const p = new Float32Array(MAX_WOOD * 12), ix = new Uint16Array(MAX_WOOD * 6);
    for (let i = 0; i < MAX_WOOD; i++) {
      [[-1, 0], [1, 0], [-1, 1], [1, 1]].forEach(([u, v], c) => { p[(i * 4 + c) * 3] = i; p[(i * 4 + c) * 3 + 1] = u; p[(i * 4 + c) * 3 + 2] = v; });
      ix.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6);
    }
    woodBase.setAttribute('position', new THREE.BufferAttribute(p, 3));
    woodBase.setIndex(new THREE.BufferAttribute(ix, 1));
  }
  const shadeBase = new THREE.BufferGeometry();
  shadeBase.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, -1, 0, 1, 1, 0, 1]), 3));
  shadeBase.setIndex(new THREE.BufferAttribute(new Uint16Array([0, 2, 1, 1, 2, 3]), 1));

  const leafSizes = tierSizes(12, MAX_BLADES), woodSizes = tierSizes(8, MAX_WOOD);
  let leaves: Batch[] = [], wood: Batch[] = [], shade: Batch | null = null;
  const materials: THREE.Material[] = [];
  let viewportPx = 0;
  const size = new THREE.Vector2();
  let renderer: THREE.WebGPURenderer | null = null;
  const probe = (r: unknown) => {
    renderer = r as THREE.WebGPURenderer; viewportPx = renderer.getDrawingBufferSize(size).y;
    if (showing) {
      showing = false;
      for (const b of [...leaves, ...wood]) b.mesh.visible = b.count > 0;
      if (shade) shade.mesh.visible = shade.count > 0;
    }
  };
  // a point drawn every frame, for the renderer (the far level's pictures are taken with it) and the buffer's height
  const tap = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)), new THREE.MeshBasicNodeMaterial({ colorWrite: false, depthWrite: false }));
  tap.frustumCulled = false;
  tap.onBeforeRender = probe;
  object.add(tap);
  let atlas: FarAtlas | null = null, far: FarChunks | null = null, farRho = 1;
  /** a placed plant's yaw packed with its far pictures' ball (materials.ts packYaw) */
  const yawW = (P: Float32Array, q: number): number => packYaw(P[q + P_YAW], atlas ? atlas.rho[P[q + P_PLANT]] * P[q + P_SCALE] : 0);

  // the work made ready in workers, where it was made for this sage (the same seed, bounds, sun and far level)
  const P = o.prepared;
  const B0 = o.bounds;
  const fits = !!P && !!o.placement && P.seed === (o.seed ?? 811) && P.far === farWanted && !!B0 && P.bounds.every((v, i) => v === B0[i]) &&
    Math.abs(P.sun[0] - U.sun.value.x) < 1e-12 && Math.abs(P.sun[1] - U.sun.value.y) < 1e-12 && Math.abs(P.sun[2] - U.sun.value.z) < 1e-12;
  if (P && !fits) console.warn('sage: the prepared cells were made for another sage; working them out here instead');
  let blocks: PreparedCells['blocks'] | null = null;
  const ready = Promise.all([P && P.seed === (o.seed ?? 811) ? P.library : buildLibrary(o.seed ?? 811), fits ? P!.cells.catch((e) => { console.warn('sage: the prepared cells failed', e); return null; }) : Promise.resolve(null)]).then(([l, pc]) => {
    if (disposed) { l.dispose(); return; }
    lib = l;
    isGrass = Uint8Array.from(l.plants, (p) => (p.params.species === 'grass' ? 1 : 0));
    field = new Field(l.plants, { sage: l.sage, rabbitbrush: l.rabbitbrush, grass: l.grass }, {
      seed: o.seed ?? 811, look: o.look ?? 'a', heightAt: o.heightAt, density: o.density, trails: o.trail ? (Array.isArray(o.trail) ? o.trail : [o.trail]) : [], bounds: o.bounds, placement: o.placement,
    });
    if (pc) {
      field.adopt(pc.cells);
      blocks = pc.blocks;
      stat.prepared = { placeMs: pc.placeMs, cellsMs: pc.cellsMs, cells: pc.cells.size, blocks: pc.blocks.length, at: P!.timings };
    }
    const leaf = leafMaterial(l, U), bark = woodMaterial(l, U), under = shadeMaterial(l, U, 0.03);
    materials.push(leaf, bark, under);
    leaves = leafSizes.map((n) => new Batch(leafBase, n * 3, leaf, NAMES));
    wood = woodSizes.map((n) => new Batch(woodBase, n * 6, bark, NAMES));
    for (const b of [...leaves, ...wood]) {
      b.mesh.castShadow = b.mesh.receiveShadow = o.shadowMap === true;
      b.mesh.onBeforeRender = probe;
      object.add(b.mesh);
    }
    // DRAW ORDER (builder P, round three). Leaves and wood are cut out by alpha to coverage, so a pixel of them is
    // shaded before its depth is known and nothing drawn earlier can be spared by it: only what is drawn LATER, behind
    // it, fails the depth test unshaded. So the near level goes down before anything opaque at order 0 (the ground,
    // the trees, the far cards), its tiers with the most blades (the plants largest on screen, the nearest) first,
    // the wood after the leaves that hide most of it; within a batch the plants are written nearest first (update).
    leaves.forEach((b, i) => { b.mesh.renderOrder = ORDER_NEAR - i; b.mesh.name = 'sage leaves ' + i; });
    wood.forEach((b, i) => { b.mesh.renderOrder = ORDER_NEAR + 1; b.mesh.name = 'sage wood ' + i; });
    if (o.groundShade !== false) {
      shade = new Batch(shadeBase, 6, under, ['iPos', 'iFoot', 'iSlope'], 256);
      shade.mesh.renderOrder = -10; // before any other transparent thing: it darkens the ground and nothing else
      shade.mesh.name = 'sage shade';
      object.add(shade.mesh);
    }
  });

  /** the far level: its pictures taken with the renderer, its cards' blocks (those made ready in workers laid at once) */
  const makeFar = (r: THREE.WebGPURenderer): void => {
    if (!lib || !field || atlas || !farWanted) return;
    atlas = bakeFar(r, lib, U, { leaf: leafBase, wood: woodBase, leafSizes, woodSizes });
    const sunUp0 = Math.max(0.26, U.sun.value.y);
    far = new FarChunks(field, lib, atlas, farMaterial(atlas, U), o.groundShade !== false ? shadeMaterial(lib, U, 0.03, true) : null, shadeBase, () => Math.hypot(U.sun.value.x, U.sun.value.z) / sunUp0);
    object.add(far.group);
    farRho = 0;
    for (let i = 0; i < atlas.rho.length; i++) if (atlas.tile[i] >= 0) farRho = Math.max(farRho, atlas.rho[i] * 1.18);
    U.farOn.value = 1;
    debug.atlas = atlas;
    lastKey = '';
    stat.far = { ready: true, bakeMs: Math.round(atlas.ms), cards: 0, triangles: 0, atlas: [atlas.width, atlas.height] };
    if (blocks) {
      for (const b of blocks) far.adopt(b.ci, b.cj, b.count, b.box, b.cards, b.shade);
      blocks = null;
      stat.far.cards = far.instances;
    }
  };
  /** forCompile: the empty draws shown until the next frame is drawn */
  let showing = false;

  // ---- per frame
  // SLICED (builder S, round three). A selection is worked out over as many frames as it takes, SLICE_MS of script a
  // call, while the last one stays drawn: its instances go into each batch's staging and become the drawn ones at
  // once when it is whole (Batch.commit), with the split between the levels (selRow, selPxK) the shaders read. So an
  // orbit or Enter never carries a whole selection (10 to 15 ms at the bend's first view) in one frame. The first
  // selection is made whole in its own call (a mount that holds its reveal shows it whole). A selection is made for
  // the view it began with; if the camera has moved on by the time it is whole, another follows once the camera
  // rests (the same view two calls running) or 400 ms on, as the mount's own schedule would have asked.
  const SLICE_MS = 2;
  const PV = new THREE.Matrix4(), inv = new THREE.Matrix4(), view = new THREE.Matrix4();
  const corner = new THREE.Vector4();
  let lastKey = '';
  let vCell: Cell[] = [], vOff = new Int32Array(1024), vS = new Float32Array(1024), want = new Float32Array(1024), all = new Float32Array(1024);
  /** (the reload check) each listed plant's key (its cell and place in it) and wood segments kept, while tracing */
  /** each listed plant: 0 chosen by the view, 1 held and in the view, 2 held outside it (HELD) */
  let vHeld = new Uint8Array(1024);
  let vKey = new Float64Array(1024), vWood = new Float32Array(1024), vKeep = new Float32Array(1024);
  let traced = new Map<number, number>();
  const TRACE_R = 60;
  const keyOf = (ci: number, cj: number, i: number): number => ((ci + 4096) * 8192 + (cj + 4096)) * 65536 + i;
  /** the plants of this selection nearest first: a key (size on screen, then the plant's number) sorted natively */
  let near1st = new Float64Array(1024);
  const centreUp = new Map<number, number>();
  const stat: SageStats = { ready: false, plants: 0, grass: 0, triangles: { leaves: 0, wood: 0, shade: 0, total: 0 }, draws: 0, g: 1, cells: 0, pending: 0, updateMs: 0, worstMs: 0, library: null, far: null, prepared: null };
  let job: Generator<void, void, void> | null = null;
  let jobKey = '', jobAt = 0, prevKey = '', chase = false, committed = 0, cellsPending = 0;
  let sliceAt = 0, slicing = false, jobCpu = 0, jobCalls = 0;
  /** past the slice's time: a selection made in slices yields here */
  const over = (): boolean => slicing && performance.now() - sliceAt > SLICE_MS;

  /** one selection for the view in `e` (PV's elements, copied): plants, wood, shade and leaves staged, then committed */
  function* select(e: Float64Array, camera: THREE.Camera, hPx: number, budget: number, shrubCut: number, grassCut: number, detail: number): Generator<void, void, void> {
    const L = lib!, F = field!;
    const nearCut = far ? Math.max(shrubCut, bakedPx(farRho) * FAR_K0) : shrubCut;
    // a metre of the sage's frame at a point, in device pixels: P[1][1] / w of half the viewport's height
    const worldScale = Math.hypot(object.matrixWorld.elements[0], object.matrixWorld.elements[1], object.matrixWorld.elements[2]);
    const pxK = 0.5 * hPx * Math.abs(camera.projectionMatrix.elements[5]) * worldScale * detail;
    const ortho = camera.projectionMatrix.elements[15] === 1;
    // the four side planes of the view in the sage's frame (rows of PV: w +- x, w +- y), normalised
    const planes = new Float32Array(16);
    for (let k = 0; k < 4; k++) {
      const s = k & 1 ? -1 : 1, r = k >> 1;
      const a = e[3] + s * e[r], b = e[7] + s * e[4 + r], c = e[11] + s * e[8 + r], d = e[15] + s * e[12 + r], l = Math.hypot(a, b, c) || 1;
      planes[k * 4] = a / l; planes[k * 4 + 1] = b / l; planes[k * 4 + 2] = c / l; planes[k * 4 + 3] = d / l;
    }
    // the ground the view can hold: the view volume's corners, and for a perspective camera no farther than where a metre falls under the cut
    inv.fromArray(e).invert();
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, finite = true;
    for (const z of [-1, 0, 1]) for (const y of [-1, 1]) for (const x of [-1, 1]) {
      corner.set(x, y, z, 1).applyMatrix4(inv);
      const px = corner.x / corner.w, pz = corner.z / corner.w;
      if (!Number.isFinite(px) || !Number.isFinite(pz)) { finite = false; continue; }
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); z0 = Math.min(z0, pz); z1 = Math.max(z1, pz);
    }
    inv.copy(object.matrixWorld).invert();
    corner.set(camera.matrixWorld.elements[12], camera.matrixWorld.elements[13], camera.matrixWorld.elements[14], 1).applyMatrix4(inv);
    const camX = corner.x, camY = corner.y, camZ = corner.z;
    if (!ortho) {
      const reachM = pxK / shrubCut;
      if (!finite) { x0 = camX - reachM; x1 = camX + reachM; z0 = camZ - reachM; z1 = camZ + reachM; }
      x0 = Math.max(x0, camX - reachM); x1 = Math.min(x1, camX + reachM); z0 = Math.max(z0, camZ - reachM); z1 = Math.min(z1, camZ + reachM);
    }
    // HELD (w-reload): the plants within `held` metres of the eye, whatever the view's direction (REACH, above)
    const held = !ortho && debug.reach > 0 ? Math.min(pxK / debug.reach, REACH_MOST) : 0;
    if (held > 0) { x0 = Math.min(x0, camX - held); x1 = Math.max(x1, camX + held); z0 = Math.min(z0, camZ - held); z1 = Math.max(z1, camZ + held); }
    if (o.bounds) { x0 = Math.max(x0, o.bounds[0]); x1 = Math.min(x1, o.bounds[2]); z0 = Math.max(z0, -o.bounds[3]); z1 = Math.min(z1, -o.bounds[1]); }
    const visibleAtAll = ortho ? pxK >= shrubCut : true;

    // ---- which plants, and how large each is on screen (the size first: most plants a cell holds are under their cut)
    let n = 0, cells = 0, pending = 0, grassCount = 0, cellWork = 0;
    vCell = [];
    const tracing = debug.trace;
    if (tracing && vKey.length < vS.length) { vKey = new Float64Array(vS.length); vWood = new Float32Array(vS.length); vKeep = new Float32Array(vS.length); }
    const cutK = Math.min(nearCut, grassCut);
    if (visibleAtAll && x1 > x0 && z1 > z0) {
      const ci0 = Math.floor((x0 - 1.3) / CELL), ci1 = Math.floor((x1 + 1.3) / CELL), cj0 = Math.floor((-z1 - 1.3) / CELL), cj1 = Math.floor((-z0 - 1.3) / CELL) + 1;
      const half = CELL / 2 + 1.3, reach = Math.hypot(half, half);
      for (let cj = cj0; cj <= cj1; cj++) for (let ci = ci0; ci <= ci1; ci++) {
        const cx = (ci + 0.5) * CELL, cn = (cj + 0.5) * CELL, ck = ci * 73856093 + cj * 19349663;
        let cyUp = centreUp.get(ck);
        if (cyUp === undefined) { cyUp = o.heightAt(cx, cn); centreUp.set(ck, cyUp); }
        // the cell as a ball about its middle (the ground within it taken to lie within 6 m of its middle's height)
        const near = held > 0 && Math.hypot(cx - camX, cyUp - camY, -cn - camZ) < held + reach + 6;
        let out = false;
        for (let k = 0; k < 4 && !out; k++) out = planes[k * 4] * cx + planes[k * 4 + 1] * (cyUp + 0.6) + planes[k * 4 + 2] * -cn + planes[k * 4 + 3] < -(reach + 6);
        if (out && !near) continue;
        if (!ortho && !near) {
          const w = e[3] * cx + e[7] * cyUp + e[11] * -cn + e[15];
          if (w < -(reach + 6) || pxK / Math.max(w - reach, 0.01) < cutK * 0.9 && w > reach) continue;
        }
        // cells not yet worked out (none where they were made ready in workers): within 4 ms of a selection, the rest the next
        if (!F.has(ci, cj)) {
          if (cellWork > 4) { pending++; continue; }
          if (over()) yield;
          const tc = performance.now();
          F.cell(ci, cj);
          cellWork += performance.now() - tc;
        }
        const cell = F.cell(ci, cj);
        cells++;
        const P = cell.plants;
        for (let i = 0; i < cell.count; i++) {
          const q = i * PLACED, x = P[q + P_E], y = P[q + P_UP], z = -P[q + P_N], rad = P[q + P_RADIUS];
          // a held plant's size is its distance's, the same whichever way the eye looks
          const d = near ? Math.hypot(x - camX, y + rad * 0.5 - camY, z - camZ) : Infinity;
          const keepHeld = d < held;
          let s: number;
          if (keepHeld) s = pxK / Math.max(d, 0.05);
          else {
            const w = ortho ? 1 : e[3] * x + e[7] * y + e[11] * z + e[15];
            if (w < 0.05) continue;
            s = pxK / w;
          }
          if (s < cutK) continue;
          const pi = P[q + P_PLANT];
          const grass = isGrass[pi] === 1;
          if (s < (grass ? grassCut : nearCut)) continue;
          if (far && !grass && s < bakedPx(Math.round(atlas!.rho[pi] * P[q + P_SCALE] * 512) / 512) * FAR_K0) continue;
          let gone = false;
          for (let k = 0; k < 4 && !gone; k++) gone = planes[k * 4] * x + planes[k * 4 + 1] * (y + rad * 0.5) + planes[k * 4 + 2] * z + planes[k * 4 + 3] < -(rad + 0.35);
          if (gone && !keepHeld) continue;
          if (n === vS.length) {
            const grown = <T extends Float32Array | Int32Array | Float64Array | Uint8Array>(a: T): T => { const b = new (a.constructor as new (n: number) => T)(a.length * 2); b.set(a); return b; };
            vOff = grown(vOff); vS = grown(vS); want = grown(want); all = grown(all); vHeld = grown(vHeld);
            if (tracing) { vKey = grown(vKey); vWood = grown(vWood); vKeep = grown(vKeep); }
          }
          const p = L.plants[pi];
          vCell.push(cell); vOff[n] = q; vS[n] = s;
          vHeld[n] = keepHeld ? (gone ? 2 : 1) : 0;
          if (tracing) vKey[n] = keyOf(ci, cj, i);
          const sc = s * P[q + P_SCALE];
          // not capped at the plant's own count here: when the view is over budget the factor g falls on this, so the
          // plants that stand largest on screen keep every blade they have and the thinning is taken from the far ones,
          // and a blade is then about the same size in pixels wherever it stands (lod.ts)
          all[n] = p.bladeCount; want[n] = p.bladeCount * (sc / FULL) ** 2;
          if (grass) grassCount++;
          n++;
        }
        if (over()) yield;
      }
    }

    // ---- the order the plants are written in: nearest first (DRAW ORDER), the plant's number under the size's key
    if (near1st.length < n) near1st = new Float64Array(vS.length);
    for (let i = 0; i < n; i++) near1st[i] = Math.floor(-Math.log2(Math.max(vS[i], 1e-3)) * 4096) * 16777216 + i;
    const order = near1st.subarray(0, n).sort();
    const at = (k: number): number => { const v = order[k]; return v - Math.floor(v / 16777216) * 16777216; };
    if (over()) yield;
    // ---- wood first (what is thick enough to see, within a seventh of the budget: a closed crown hides its twigs), then the leaves within what is left
    for (const b of leaves) b.stage();
    for (const b of wood) b.stage();
    if (tracing) vWood.fill(0, 0, n);
    if (shade) shade.stage();
    let woodTris = 0, shadeTris = 0, woodHeld = 0, shadeHeld = 0;
    const sunUp = Math.max(0.26, U.sun.value.y), sunReach = Math.hypot(U.sun.value.x, U.sun.value.z) / sunUp;
    // A plant draws the segments whose half-width is at least `px` of a pixel: the list is thickest first, so that is
    // a prefix. px is 0.42 where the view can afford it; a view full of near plants (the saddle) raises it until the
    // wood fits its share, which takes the hair-thin twigs under the leaves of the middle distance and nothing thick.
    const woodKept = (i: number, px: number): number => {
      const P = vCell[i].plants, q = vOff[i];
      const p = L.plants[P[q + P_PLANT]];
      if (p.woodCount === 0) return 0;
      const thin = px / (vS[i] * P[q + P_SCALE]);
      let lo = 0, hi = p.woodCount;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (p.woodRadii[mid] >= thin) lo = mid + 1; else hi = mid; }
      return lo >= 4 ? lo : 0;
    };
    // (each by its group: the held plants' among themselves, so a held plant keeps what it keeps whichever way the eye looks)
    const woodTotal = (px: number, h: number, inView = false): number => {
      let t = 0;
      for (let i = 0; i < n; i++) { if ((vHeld[i] > 0 ? 1 : 0) !== h || (inView && vHeld[i] === 2)) continue; const k = woodKept(i, px); if (k) t += woodSizes[tierOf(woodSizes, k)] * 2; }
      return t;
    };
    function* fitWood(h: number, most: number): Generator<void, number, void> {
      let px = 0.42;
      if (woodTotal(px, h) > most) {
        let lo = px, hi = 6;
        for (let k = 0; k < 10; k++) { const mid = Math.sqrt(lo * hi); if (woodTotal(mid, h) > most) lo = mid; else hi = mid; if (over()) yield; }
        px = hi;
      }
      return px;
    }
    // the factor g for a group (lod.ts solve, the same search, a slice at a time)
    const total = (gg: number, h: number, inView = false): number => {
      let t = 0;
      for (let i = 0; i < n; i++) if ((vHeld[i] > 0 ? 1 : 0) === h && !(inView && vHeld[i] === 2)) t += leafSizes[tierOf(leafSizes, Math.max(FEWEST, Math.min(all[i], want[i] * gg)))];
      return t;
    };
    function* fitLeaves(h: number, most: number, top = 1): Generator<void, number, void> {
      if (total(top, h) <= most) return top;
      let lo = 1e-4, hi = top;
      for (let k = 0; k < 14; k++) { const mid = Math.sqrt(lo * hi); if (total(mid, h) <= most) lo = mid; else hi = mid; if (over()) yield; }
      return lo;
    }
    // HELD first, within their own budget; what of them the view holds is taken from the view's
    let heldCount = 0, heldIn = 0;
    for (let i = 0; i < n; i++) if (vHeld[i]) { heldCount++; if (vHeld[i] === 1) heldIn++; }
    const heldBudget = budget * debug.heldShare;
    let woodPxH = 0.42, gH = 1, heldTris = 0, heldInTris = 0;
    if (heldCount) {
      woodPxH = yield* fitWood(1, heldBudget * 0.15);
      const fixed = woodTotal(woodPxH, 1) + heldCount * 2 * (shade ? 1 : 0);
      const gS = debug.heldShare > 0 ? yield* fitLeaves(1, Math.max(25_000, heldBudget - fixed)) : 0;
      gH = yield* fitLeaves(1, Math.max(25_000, budget * debug.heldCap - fixed), Math.max(debug.heldG, gS) || 1);
      heldTris = total(gH, 1) + woodTotal(woodPxH, 1) + (shade ? heldCount * 2 : 0);
      heldInTris = total(gH, 1, true) + woodTotal(woodPxH, 1, true) + (shade ? heldIn * 2 : 0);
    }
    const woodPx = yield* fitWood(0, Math.max(budget * 0.03, budget * 0.15 - (heldCount ? woodTotal(woodPxH, 1, true) : 0)));
    for (let k = 0; k < n; k++) {
      const i = at(k);
      const P = vCell[i].plants, q = vOff[i];
      const p = L.plants[P[q + P_PLANT]];
      if (p.woodCount === 0) continue;
      const scale = P[q + P_SCALE];
      const isHeld = vHeld[i] > 0;
      const lo = woodKept(i, isHeld ? woodPxH : woodPx);
      if (tracing) vWood[i] = lo;
      if (lo) {
        const tier = tierOf(woodSizes, lo), b = wood[tier], w = b.put(), d = b.staged;
        d[w] = P[q + P_E]; d[w + 1] = P[q + P_UP]; d[w + 2] = -P[q + P_N]; d[w + 3] = yawW(P, q);
        d[w + 4] = p.woodRow; d[w + 5] = lo; d[w + 6] = 1; d[w + 7] = scale;
        d[w + 8] = P[q + P_HUE]; d[w + 9] = P[q + P_VAL]; d[w + 10] = 0; d[w + 11] = p.params.height * scale;
        if (isHeld) woodHeld += woodSizes[tier] * 2; else woodTris += woodSizes[tier] * 2;
      }
      if (shade) {
        const w = shade.put(), d = shade.staged, tall = p.params.height * scale, footHalf = p.footHalf * scale;
        d[w] = P[q + P_E]; d[w + 1] = P[q + P_UP]; d[w + 2] = -P[q + P_N]; d[w + 3] = yawW(P, q);
        d[w + 4] = p.tile; d[w + 5] = footHalf; d[w + 6] = tall; d[w + 7] = footHalf * 1.42 + tall * sunReach + 0.1;
        d[w + 8] = P[q + P_SLOPE_E]; d[w + 9] = -P[q + P_SLOPE_N]; d[w + 10] = 0; d[w + 11] = 0;
        if (isHeld) shadeHeld += 2; else shadeTris += 2;
      }
      if ((k & 511) === 511 && over()) yield;
    }
    // ---- the view's own plants: the factor g within what is left of the budget
    const leafBudget = Math.max(50_000, budget - woodTris - shadeTris - Math.min(heldInTris, budget * debug.heldInMost));
    const g = yield* fitLeaves(0, leafBudget);
    let leafTris = 0;
    // where the budget goes, by size on screen (device px per metre at the foot): plants, blades wanted at g = 1, kept
    const edges = [300, 150, 100, 60, 40, 20, 0];
    const bands = edges.map((lo) => ({ lo, shrubs: 0, grass: 0, want: 0, kept: 0 }));
    for (let k = 0; k < n; k++) {
      const i = at(k);
      const P = vCell[i].plants, q = vOff[i], s = vS[i];
      const p = L.plants[P[q + P_PLANT]];
      const keep = Math.max(FEWEST, Math.min(all[i], want[i] * (vHeld[i] ? gH : g)));
      const tier = tierOf(leafSizes, keep), b = leaves[tier], w = b.put(), d = b.staged;
      if (tracing) vKeep[i] = Math.round(keep);
      // near the cut a plant sinks away rather than vanishing
      // (with the far level, a shrub's leaving is the dissolve into its card instead)
      const grassy = isGrass[P[q + P_PLANT]] === 1;
      const cut = grassy ? grassCut : shrubCut;
      const fade = far && !grassy ? 1 : Math.min(1, Math.max(0, (s / cut - 1) / 0.25));
      const scale = P[q + P_SCALE] * (0.25 + 0.75 * fade * fade * (3 - 2 * fade));
      d[w] = P[q + P_E]; d[w + 1] = P[q + P_UP]; d[w + 2] = -P[q + P_N]; d[w + 3] = yawW(P, q);
      // the last 15% of the kept blades are shrinking away, so the kept area is that of about 0.925 of them
      d[w + 4] = p.row; d[w + 5] = keep; d[w + 6] = packLod(all[i], keep, s * P[q + P_SCALE]); d[w + 7] = scale;
      d[w + 8] = P[q + P_HUE]; d[w + 9] = P[q + P_VAL]; d[w + 10] = P[q + P_STALKS]; d[w + 11] = p.params.height * scale;
      leafTris += leafSizes[tier];
      const bd = bands[s >= 300 ? 0 : s >= 150 ? 1 : s >= 100 ? 2 : s >= 60 ? 3 : s >= 40 ? 4 : s >= 20 ? 5 : 6];
      if (grassy) bd.grass++; else bd.shrubs++;
      bd.want += Math.min(all[i], want[i]); bd.kept += keep;
      if ((k & 511) === 511 && over()) yield;
    }

    // ---- whole: the drawn selection becomes this one, with the split between the levels the shaders read
    let draws = 0;
    for (const b of leaves) { b.commit(); if (b.count) draws++; }
    for (const b of wood) { b.commit(); if (b.count) draws++; }
    if (shade) { shade.commit(); if (shade.count) draws++; }
    U.selRow.value.set(e[3], e[7], e[11], e[15]);
    U.selPxK.value = pxK;
    if (tracing) {
      traced = new Map();
      for (let i = 0; i < n; i++) {
        const P = vCell[i].plants, q = vOff[i];
        if (Math.hypot(P[q + P_E] - camX, P[q + P_UP] - camY, -P[q + P_N] - camZ) < TRACE_R) traced.set(vKey[i], vKeep[i] * 4096 + vWood[i]);
      }
    } else if (traced.size) traced = new Map();
    // the far level's blocks: with bounds of a slab's size, every block in them, nearest the camera first, a few
    // milliseconds a call from load (so an orbit never waits on one); otherwise the blocks over the ground the view holds
    if (far) {
      const span = CELL * CHUNK, B = o.bounds;
      const whole = B && (B[2] - B[0]) * (B[3] - B[1]) <= 1.5e6;
      const miss = whole ? far.missing(B[0], B[2], B[1], B[3]) : x1 > x0 && z1 > z0 ? far.missing(x0, x1, -z1, -z0) : [];
      if (miss.length) {
        miss.sort((a, b) => Math.hypot((a[0] + 0.5) * span - camX, (a[1] + 0.5) * span + camZ) - Math.hypot((b[0] + 0.5) * span - camX, (b[1] + 0.5) * span + camZ));
        const tf = performance.now();
        let built = 0;
        for (const [ci, cj] of miss) {
          if (built > 0 && performance.now() - tf > (slicing ? 1.5 : 3)) { pending++; continue; }
          far.build(ci, cj);
          built++;
        }
      }
      stat.far!.cards = far.instances;
    }
    stat.bands = bands.map((b) => ({ ...b, want: Math.round(b.want), kept: Math.round(b.kept) }));
    cellsPending = pending;
    stat.plants = n; stat.grass = grassCount; stat.g = g; stat.cells = cells; stat.draws = draws;
    stat.triangles = { leaves: leafTris, wood: woodTris + woodHeld, shade: shadeTris + shadeHeld, total: leafTris + woodTris + woodHeld + shadeTris + shadeHeld };
    stat.held = { radius: held, plants: heldCount, inView: heldIn, triangles: heldTris, inViewTriangles: heldInTris, g: gH };
    committed++;
    stat.commits = committed;
  }

  const update = (_dt: number, t: number, camera: THREE.Camera, viewportHeightPx?: number) => {
    U.time.value = t;
    if (!lib || !field) return;
    const t0 = performance.now();
    const shrubCut = cuts.minPx, grassCut = cuts.grassPx;
    U.farCut.value = shrubCut;
    if (farWanted && !atlas && renderer) makeFar(renderer);
    const hPx = viewportHeightPx ?? (viewportPx || (typeof window !== 'undefined' ? window.innerHeight * window.devicePixelRatio : 1200));
    const budget = allowed.triangles;
    object.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    view.copy(camera.matrixWorld).invert();
    PV.multiplyMatrices(camera.projectionMatrix, view).multiply(object.matrixWorld);
    const e = PV.elements;
    let key = hPx + '|' + debug.detail + '|' + budget + '|' + shrubCut + '|' + grassCut;
    for (let i = 0; i < 16; i++) key += '|' + e[i].toPrecision(9);
    const moving = key !== prevKey;
    prevKey = key;
    if (!job) {
      const due = key !== lastKey || cellsPending > 0;
      // (a selection this module owes itself, the camera having moved on while the last was made: once it rests, or 400 ms on)
      const wait = chase && moving && performance.now() - jobAt < 400;
      if (!due) chase = false;
      else if (!wait) {
        chase = false;
        jobKey = key; jobAt = performance.now();
        job = select(Float64Array.from(e), camera, hPx, budget, shrubCut, grassCut, debug.detail);
        lastKey = key;
      }
    }
    if (job) {
      // the first selection whole in this call; after it, a slice a call
      slicing = committed > 0;
      sliceAt = performance.now();
      const done = job.next().done;
      jobCpu += performance.now() - sliceAt;
      if (done) {
        job = null;
        stat.selectMs = jobCpu; stat.selectCalls = jobCalls + 1;
        jobCpu = 0; jobCalls = 0;
        if (key !== jobKey) chase = true;
      } else jobCalls++;
      slicing = false;
    }
    stat.pending = cellsPending + (farWanted && !atlas ? 1 : 0) + (job || chase ? 1 : 0);
    stat.updateMs = performance.now() - t0;
    if (committed > 1 && stat.updateMs > stat.worstMs) stat.worstMs = stat.updateMs;
  };

  // (the reload check: every plant within r of the eye that the camera's view holds, and what the drawn near level holds for it)
  debug.audit = (camera: THREE.Camera, r: number) => {
    const keys: number[] = [], codes: number[] = [];
    if (!field) return { keys, codes };
    object.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    const A = new THREE.Matrix4().copy(camera.matrixWorld).invert();
    A.premultiply(camera.projectionMatrix).multiply(object.matrixWorld);
    const e = A.elements, pl = new Float64Array(16);
    for (let k = 0; k < 4; k++) {
      const s = k & 1 ? -1 : 1, rr = k >> 1;
      const a = e[3] + s * e[rr], b = e[7] + s * e[4 + rr], c = e[11] + s * e[8 + rr], d = e[15] + s * e[12 + rr], l = Math.hypot(a, b, c) || 1;
      pl[k * 4] = a / l; pl[k * 4 + 1] = b / l; pl[k * 4 + 2] = c / l; pl[k * 4 + 3] = d / l;
    }
    const eye = new THREE.Vector4(camera.matrixWorld.elements[12], camera.matrixWorld.elements[13], camera.matrixWorld.elements[14], 1).applyMatrix4(new THREE.Matrix4().copy(object.matrixWorld).invert());
    const ci0 = Math.floor((eye.x - r) / CELL), ci1 = Math.floor((eye.x + r) / CELL), cj0 = Math.floor((-eye.z - r) / CELL), cj1 = Math.floor((-eye.z + r) / CELL);
    for (let cj = cj0; cj <= cj1; cj++) for (let ci = ci0; ci <= ci1; ci++) {
      if (o.bounds && ((ci + 1) * CELL < o.bounds[0] || ci * CELL > o.bounds[2] || (cj + 1) * CELL < o.bounds[1] || cj * CELL > o.bounds[3])) continue;
      const cell = field.cell(ci, cj), P = cell.plants;
      for (let i = 0; i < cell.count; i++) {
        const q = i * PLACED, x = P[q + P_E], rad = P[q + P_RADIUS], y = P[q + P_UP] + rad * 0.5, z = -P[q + P_N];
        if (Math.hypot(x - eye.x, y - eye.y, z - eye.z) > r) continue;
        let inside = true;
        for (let k = 0; k < 4 && inside; k++) inside = pl[k * 4] * x + pl[k * 4 + 1] * y + pl[k * 4 + 2] * z + pl[k * 4 + 3] > -rad;
        if (!inside || e[3] * x + e[7] * y + e[11] * z + e[15] < -rad) continue;
        const key = keyOf(ci, cj, i);
        keys.push(key);
        codes.push(traced.get(key) ?? -1);
      }
    }
    return { keys, codes };
  };

  return {
    object, ready, update, setWind, setSun, uniforms: U, debug, budget: allowed, cuts,
    prime(r: THREE.WebGPURenderer) {
      renderer = r;
      makeFar(r);
    },
    forCompile() {
      for (const b of [...leaves, ...wood]) { b.reserve(Math.max(64, b.count * 2)); b.mesh.visible = true; }
      if (shade) { shade.reserve(shade.count * 2); shade.mesh.visible = true; }
      showing = true;
    },
    stats() {
      stat.ready = lib !== null;
      if (lib && !stat.library) {
        let blades = 0, w = 0;
        for (const p of lib.plants) { blades += p.bladeCount; w += p.woodCount; }
        stat.library = { plants: lib.plants.length, blades, wood: w, growMs: Math.round(lib.growMs), wallMs: Math.round(lib.wallMs), bytes: lib.bytes, where: lib.where };
      }
      return stat;
    },
    dispose() {
      disposed = true;
      for (const b of [...leaves, ...wood, ...(shade ? [shade] : [])]) { object.remove(b.mesh); b.dispose(); }
      for (const m of materials) m.dispose();
      if (far) { object.remove(far.group); far.dispose(); }
      atlas?.dispose();
      object.remove(tap); tap.geometry.dispose(); (tap.material as THREE.Material).dispose();
      leafBase.dispose(); woodBase.dispose(); shadeBase.dispose();
      lib?.dispose();
    },
  };
}
