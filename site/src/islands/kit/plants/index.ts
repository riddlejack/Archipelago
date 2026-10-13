// The plant kit: Wyoming's sage grower made reusable, the species as data. Shrubs, vases and tufts as geometry (leaves
// on grown wood, no photograph in it): every leaf a triangle on real wood, thinned by device pixels per metre (any
// prefix of a plant's blades is the whole plant thinned evenly), far cards baked from the same plants, and each
// plant's own shade on the ground. Grown from wyoming/sage (round four, kit-core), which it leaves as it is.
//
//   const library = { seed: 811, entries: [{ species: HEATH, count: 40 }, { species: TUFT, count: 8 }] }; // species.ts
//   const placement = placeFromRecords(records, library, bounds);   // or placeFromField(rasters, ...) as the sage's
//   const plants = createPlants({ library, placement, heightAt, bounds, wind: { speed: 5, fromDeg: 250 }, sun: [e, n, u] });
//   world.add(plants.object);                     // the object's frame: x east, y up, z SOUTH (so north is -z), metres
//   after ready: plants.prime(renderer); plants.forCompile(); then compile
//   each frame: plants.update(dt, t, camera);     // t: the island's clock, seconds
// Without `library` it is Wyoming's (species.ts wyomingLibrary(seed)): the sage's 58 plants to the bit.
//
// A species (types.ts Species; Wyoming's three in species.ts) is its form (shrub: lobes and sprays; vase: stems
// and heads; tuft: blades and seed stalks; a tree and a palm frond left room for), the form's numbers (crown,
// habit, wind shear, spray spacing and length, the leaf's length, width and tip, the fascicle, the wood, the dead
// share, the stalks), how a library's plants of it are sized, and its colours per kind of blade as sRGB from his
// frames. The library is a list of entries (a species, how many plants, their sizes, a seed); each entry is a row
// of the palette the materials read, found from the instance's first row (materials.ts groupOf).
//
// How it is made (each file says more; the Wyoming file each came from):
//   types.ts     the records, the kinds of blade (forms the material treats differently), the species' type   (sage types.ts)
//   species.ts   species as data, Wyoming's three, a library spec, the palette table              (sage palette.ts, grow.ts specs)
//   grow.ts      one plant from its params and species: every leaf its own blade                  (sage grow.ts)
//   pack.ts      the library grown and packed into half-float rows, free of three's renderer     (sage pack.ts)
//   library.ts   the library at load, in workers, as textures; its entries and roles               (sage library.ts)
//   place.ts     where plants stand: from mapped rasters, or from records                          (sage place.ts)
//   field.ts     a cell at a time: the plant each place gets, its yaw, tint and slope             (sage field.ts)
//   lod.ts       how many of a plant's blades a view keeps, and the triangle budget              (sage lod.ts)
//   materials.ts leaves, wood and the shade on the ground, in TSL; colours from the palette       (sage materials.ts)
//   far.ts       the far level: a shrub smaller on screen than its own pictures is one card painted from pictures
//                of its library plant taken at load, in static blocks; the two levels share a band pixel by pixel;
//                where the sight line grazes the ground the card's cut rises (materials.ts grazeCut)   (sage far.ts)
//   prepare.ts, strip.ts, worker.ts   a mapped cut's placement, cells and far blocks made ready in workers   (the sage's)
//   batch.ts, sway.ts, rng.ts         instance batches, the wind's sway, seeded numbers                        (the sage's)
// The selection that keeps plants on a tilt is the sage's as it was on 9 October (another thread is changing it in
// wyoming/sage; port that here when it lands).
// Nothing here knows the islands engine. An island mounted with another frame turns `object`; a point's size on
// screen is taken through the object's own world matrix, so a turned or scaled mount needs nothing else.
import * as THREE from 'three/webgpu';
import { CELL, Field, PLACED, P_E, P_HUE, P_N, P_PLANT, P_RADIUS, P_SCALE, P_SLOPE_E, P_SLOPE_N, P_STALKS, P_UP, P_VAL, P_YAW, type Cell, type Look, type Trail } from './field';
import { MAX_BLADES, MAX_WOOD } from './grow';
import { buildLibrary, libraryKey, type Library } from './library';
import { wyomingLibrary, type LibrarySpec } from './species';
import { FEWEST, FULL, GRASS_CUT, SHRUB_CUT, packLod, solve, tierOf, tierSizes } from './lod';
import { FAR_K0, GRAZE_CUT, bakedPx, leafMaterial, packYaw, makeUniforms, shadeMaterial, woodMaterial, type SageUniforms } from './materials';
import { CHUNK, FarChunks, bakeFar, farMaterial, type FarAtlas } from './far';
import { Batch, NAMES, STRIDE } from './batch';
import { COARSE_GRID, FINE_PX, FLOOR_KIT, SHRUB_GRID, floorOf, gridIndices, gridTriangles, groundOf, offGround, shadeGrid, type GroundSource } from './ground-shade';

export type { Look, Trail } from './field';
export { leeYaw, placeFromField, placeFromRecords, sampler, type FieldRasters, type Placement, type PlantRecord, type Raster } from './place';
import type { Placement } from './place';
import type { PreparedCells, PreparedPlants } from './prepare';
export { preparePlants, warmPlants, type PreparedPlants, type PrepareOptions } from './prepare';
/** the library alone begun ahead (warmPlants also starts the strips' workers, which a records placement never uses) */
export { warmLibrary } from './library';
export type { SageUniforms as PlantUniforms } from './materials';
export { BUNCHGRASS, RABBITBRUSH, SAGEBRUSH, lin, paletteData, wyomingLibrary, type LibraryEntry, type LibrarySpec } from './species';
export type { Form, Habit, ShrubSpec, Sizes, Species, TuftSpec, VaseSpec } from './types';

export interface PlantsOptions {
  /** the library: its entries of species and a seed (species.ts). Absent: Wyoming's, wyomingLibrary(seed). */
  library?: LibrarySpec;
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
  /** the most triangles the sage submits in a frame, leaves, wood and ground shade together (default 1,150,000; the
   *  shade is charged two a plant, the old square's, whatever grid it is drawn with) */
  triangles?: number;
  /** put the plants into the sun's shadow map and let them take it. Only where the map is finer than a few centimetres a texel. */
  shadowMap?: boolean;
  /** draw each plant's shade on the ground (default true; turn off where a fine shadow map already does it) */
  groundShade?: boolean;
  /** the engine's ground (`ground: ctx`; ground-shade.ts): each plant's shade is laid on it vertex by vertex and never
   *  stands in the air. The object's frame must be the ground's. Absent: the old square on the plane at the foot. */
  ground?: GroundSource;
  /** the plants already placed from mapped fields (placeFromField): density, trail and look's layers are then not used */
  placement?: Placement;
  /** draw the shrubs under about 20 device px per metre as the far level's cards (far.ts; default true). minPx is then the cards' own cut. */
  far?: boolean;
  /** how many times minPx a far card's cut rises to where the sight line grazes the ground (materials.ts grazeCut;
   *  default GRAZE_CUT, 8: where the island's ground paints the stand seen low, as Wyoming's creek ground does, the
   *  cards shrink away into it). 1: the cards hold down to minPx at every angle (Australia's clifftop, round five). */
  grazeCut?: number;
  /** the library, cells and far blocks made ready in workers (prepare.ts preparePlants, with this placement, these bounds and sun) */
  prepared?: PreparedPlants;
}

export interface PlantsStats {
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
  /** the far level: its pictures' bake (ms of script), its cards built, and the triangles of the blocks in the last selection's view */
  far: { ready: boolean; bakeMs: number; cards: number; triangles: number; atlas: [number, number] } | null;
  library: { plants: number; blades: number; wood: number; growMs: number; wallMs: number; bytes: number; where: string } | null;
  /** the work made ready in workers (prepare.ts): the slowest strip's ms placing and working out cells, cells and far blocks laid */
  prepared: { placeMs: number; cellsMs: number; cells: number; blocks: number; at: Record<string, number> } | null;
}

export interface Plants {
  object: THREE.Group;
  /** resolves when the library is grown and the first plants can be drawn */
  ready: Promise<void>;
  /** dt, t in seconds on the island's clock; viewportHeightPx is the drawing buffer's height (found from the renderer if absent) */
  update(dt: number, t: number, camera: THREE.Camera, viewportHeightPx?: number): void;
  setWind(speed: number, fromDeg: number): void;
  /** unit vector towards the sun: east, north, up */
  setSun(east: number, north: number, up: number): void;
  uniforms: SageUniforms;
  stats(): PlantsStats;
  /** for the study page: a factor on every plant's size on screen as the level of detail sees it (1: as it is); the far level's pictures once taken; cull false draws the whole selection (lab) */
  debug: { detail: number; atlas?: FarAtlas; cull?: boolean };
  /** the triangle budget (PlantsOptions.triangles), which a mount may change between updates: an orbit that comes in close has more plants large on screen than its first view */
  budget: { triangles: number };
  /** the cuts (PlantsOptions.minPx, grassPx), which a mount may change between updates: with the far level a shrub is a card from its own size down to minPx, so an orbit that goes far can lower it (1.5 holds a bush to 2 px) at the cost of the cards only */
  cuts: { minPx: number; grassPx: number };
  /**
   * ONE FRAME (round three, builder L). After `ready`: take the far level's pictures now with this renderer and lay
   * every far block (not on the first frames drawn), so that a mount that holds its reveal on the sage shows it whole.
   */
  prime(renderer: THREE.WebGPURenderer): void;
  /** Every draw of the near level shown (empty ones draw nothing) until the next frame is drawn, so that a mount's
   *  compile makes their pipelines now and a zoom never makes one on sight. */
  forCompile(): void;
  /** Each frame, with the camera the frame is drawn with: the draws keep only the plants in its own view (a
   *  selection made for a wider lens draws the rest for nothing). A mount that never calls it draws the whole selection. */
  cull(camera: THREE.Camera): void;
  dispose(): void;
}

/** The near level's draw order: before anything at 0, its fullest tier first (createPlants, DRAW ORDER). */
const ORDER_NEAR = -20;

export function createPlants(o: PlantsOptions): Plants {
  const object = new THREE.Group();
  object.name = 'plants';
  const spec = o.library ?? wyomingLibrary(o.seed ?? 811), key = libraryKey(spec);
  const U = makeUniforms();
  U.grazeK.value = o.grazeCut ?? GRAZE_CUT;
  const allowed = { triangles: o.triangles ?? 1_150_000 };
  const farWanted = o.far !== false;
  const cuts = { minPx: o.minPx ?? SHRUB_CUT, grassPx: o.grassPx ?? (o.minPx !== undefined ? o.minPx * 2 : GRASS_CUT) };
  const debug: { detail: number; atlas?: FarAtlas; cull?: boolean } = { detail: 1 };
  // the island's floor (ground-shade.ts, THE FLOOR): a smaller budget and the far cards nearer while it is on
  const floor = floorOf(o.ground);
  let lib: Library | null = null;
  /** 1 for a library plant that is a grass tuft */
  let isGrass: Uint8Array = new Uint8Array(0);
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
  // the shade: a strip laid on the engine's ground (ground-shade.ts), or the old square
  const ground = groundOf(o.ground);
  // (on the ground, two batches: a shrub whose shade is FINE_PX long on screen or more is laid on SHRUB_GRID, the rest
  // and the far level's on COARSE_GRID; one material, one pipeline)
  let shadeBase: THREE.BufferGeometry, fineBase: THREE.BufferGeometry | null = null, shadeRange = 6, shadeTri = 2;
  const fineRange = gridIndices(SHRUB_GRID), fineTri = gridTriangles(SHRUB_GRID);
  if (ground) {
    shadeBase = shadeGrid(COARSE_GRID);
    fineBase = shadeGrid(SHRUB_GRID);
    shadeRange = gridIndices(COARSE_GRID); shadeTri = gridTriangles(COARSE_GRID);
  } else {
    shadeBase = new THREE.BufferGeometry();
    shadeBase.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, -1, 0, 1, 1, 0, 1]), 3));
    shadeBase.setIndex(new THREE.BufferAttribute(new Uint16Array([0, 2, 1, 1, 2, 3]), 1));
  }

  const leafSizes = tierSizes(12, MAX_BLADES), woodSizes = tierSizes(8, MAX_WOOD);
  let leaves: Batch[] = [], wood: Batch[] = [], shade: Batch | null = null, shadeFine: Batch | null = null;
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
      if (shadeFine) shadeFine.mesh.visible = shadeFine.count > 0;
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
  const fits = !!P && !!o.placement && P.seed === (o.seed ?? 811) && P.libraryKey === key && P.far === farWanted && !!B0 && P.bounds.every((v, i) => v === B0[i]) &&
    Math.abs(P.sun[0] - U.sun.value.x) < 1e-12 && Math.abs(P.sun[1] - U.sun.value.y) < 1e-12 && Math.abs(P.sun[2] - U.sun.value.z) < 1e-12;
  if (P && !fits) console.warn('plants: the prepared cells were made for another mount; working them out here instead');
  let blocks: PreparedCells['blocks'] | null = null;
  const ready = Promise.all([P && P.libraryKey === key ? P.library : buildLibrary(spec), fits ? P!.cells.catch((e) => { console.warn('plants: the prepared cells failed', e); return null; }) : Promise.resolve(null)]).then(([l, pc]) => {
    if (disposed) { l.dispose(); return; }
    lib = l;
    isGrass = l.tuft;
    field = new Field(l.plants, { ...l.roles, byEntry: l.byEntry }, {
      seed: o.seed ?? 811, look: o.look ?? 'a', heightAt: o.heightAt, density: o.density, trails: o.trail ? (Array.isArray(o.trail) ? o.trail : [o.trail]) : [], bounds: o.bounds, placement: o.placement,
    });
    if (pc) {
      field.adopt(pc.cells);
      blocks = pc.blocks;
      stat.prepared = { placeMs: pc.placeMs, cellsMs: pc.cellsMs, cells: pc.cells.size, blocks: pc.blocks.length, at: P!.timings };
    }
    const leaf = leafMaterial(l, U), bark = woodMaterial(l, U), under = shadeMaterial(l, U, 0.03, false, ground);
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
      shade = new Batch(shadeBase, shadeRange, under, ['iPos', 'iFoot', 'iSlope'], 256);
      shade.mesh.renderOrder = -10; // before any other transparent thing: it darkens the ground and nothing else
      shade.mesh.name = 'sage shade';
      object.add(shade.mesh);
      if (fineBase) {
        shadeFine = new Batch(fineBase, fineRange, under, ['iPos', 'iFoot', 'iSlope'], 256);
        shadeFine.mesh.renderOrder = -10;
        shadeFine.mesh.name = 'sage shade (grid)';
        object.add(shadeFine.mesh);
      }
    }
  });

  /** the far level: its pictures taken with the renderer, its cards' blocks (those made ready in workers laid at once) */
  const makeFar = (r: THREE.WebGPURenderer): void => {
    if (!lib || !field || atlas || !farWanted) return;
    atlas = bakeFar(r, lib, U, { leaf: leafBase, wood: woodBase, leafSizes, woodSizes });
    const sunUp0 = Math.max(0.26, U.sun.value.y);
    far = new FarChunks(field, lib, atlas, farMaterial(atlas, U), o.groundShade !== false ? shadeMaterial(lib, U, 0.03, true, ground) : null, shadeBase, () => Math.hypot(U.sun.value.x, U.sun.value.z) / sunUp0, (x, z, y) => offGround(ground, x, z, y));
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
  /** the plants of this selection nearest first: a key (size on screen, then the plant's number) sorted natively */
  let near1st = new Float64Array(1024);
  const centreUp = new Map<number, number>();
  const stat: PlantsStats = { ready: false, plants: 0, grass: 0, triangles: { leaves: 0, wood: 0, shade: 0, total: 0 }, draws: 0, g: 1, cells: 0, pending: 0, updateMs: 0, worstMs: 0, library: null, far: null, prepared: null };
  let job: Generator<void, void, void> | null = null;
  let jobKey = '', jobAt = 0, prevKey = '', chase = false, committed = 0, cellsPending = 0;
  let sliceAt = 0, slicing = false, jobCpu = 0, jobCalls = 0;
  /** past the slice's time: a selection made in slices yields here */
  const over = (): boolean => slicing && performance.now() - sliceAt > SLICE_MS;

  /**
   * THE VIEW'S OWN CUT (round four, heath-cost). A selection is made for a lens wider than the camera's (a mount's
   * driver: a turn shows plants already chosen), so a quarter to a third of what it draws stands outside the window,
   * every blade of it shaded by the vertex stage and then clipped. Each frame (cull) the draws keep only the plants
   * whose ball is within the camera's own four sides, in their committed order; nothing about the selection or its
   * thinning changes. The ball: the plant's reach and top at its scale, its middle half way up, 0.3 m over for the
   * wind, and for a thinned plant the most its enlarged blades (sprays) can stand out of the crown.
   */
  const ball = (b: Batch, w: number, p: { radius: number; top: number }, scale: number, grow: number): void => {
    const k = (w / STRIDE) * 2, half = p.top * scale * 0.5;
    b.stagedBall[k] = half;
    b.stagedBall[k + 1] = Math.hypot(p.radius * scale, half) + 0.3 + 0.04 * grow * scale;
  };
  const cullPlanes = new Float32Array(16), cullM = new THREE.Matrix4();
  let culling = true;
  const cull = (camera: THREE.Camera | null): void => {
    if (showing || !lib) return;
    let planes: Float32Array | null = null;
    if (camera && debug.cull !== false) {
      object.updateWorldMatrix(true, false);
      camera.updateWorldMatrix(true, false);
      cullM.copy(camera.matrixWorld).invert();
      cullM.premultiply(camera.projectionMatrix).multiply(object.matrixWorld);
      const e = cullM.elements;
      for (let k = 0; k < 4; k++) {
        const s = k & 1 ? -1 : 1, r = k >> 1;
        const a = e[3] + s * e[r], b = e[7] + s * e[4 + r], c = e[11] + s * e[8 + r], d = e[15] + s * e[12 + r], l = Math.hypot(a, b, c) || 1;
        cullPlanes[k * 4] = a / l; cullPlanes[k * 4 + 1] = b / l; cullPlanes[k * 4 + 2] = c / l; cullPlanes[k * 4 + 3] = d / l;
      }
      planes = cullPlanes;
    }
    if (!planes && !culling) return;
    culling = !!planes;
    for (const b of leaves) b.cull(planes);
    for (const b of wood) b.cull(planes);
  };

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
    const camX = corner.x, camZ = corner.z;
    if (!ortho) {
      const reachM = pxK / shrubCut;
      if (!finite) { x0 = camX - reachM; x1 = camX + reachM; z0 = camZ - reachM; z1 = camZ + reachM; }
      x0 = Math.max(x0, camX - reachM); x1 = Math.min(x1, camX + reachM); z0 = Math.max(z0, camZ - reachM); z1 = Math.min(z1, camZ + reachM);
    }
    if (o.bounds) { x0 = Math.max(x0, o.bounds[0]); x1 = Math.min(x1, o.bounds[2]); z0 = Math.max(z0, -o.bounds[3]); z1 = Math.min(z1, -o.bounds[1]); }
    const visibleAtAll = ortho ? pxK >= shrubCut : true;

    // ---- which plants, and how large each is on screen (the size first: most plants a cell holds are under their cut)
    let n = 0, cells = 0, pending = 0, grassCount = 0, cellWork = 0;
    vCell = [];
    const cutK = Math.min(nearCut, grassCut);
    if (visibleAtAll && x1 > x0 && z1 > z0) {
      const ci0 = Math.floor((x0 - 1.3) / CELL), ci1 = Math.floor((x1 + 1.3) / CELL), cj0 = Math.floor((-z1 - 1.3) / CELL), cj1 = Math.floor((-z0 - 1.3) / CELL) + 1;
      const half = CELL / 2 + 1.3, reach = Math.hypot(half, half);
      for (let cj = cj0; cj <= cj1; cj++) for (let ci = ci0; ci <= ci1; ci++) {
        const cx = (ci + 0.5) * CELL, cn = (cj + 0.5) * CELL, ck = ci * 73856093 + cj * 19349663;
        let cyUp = centreUp.get(ck);
        if (cyUp === undefined) { cyUp = o.heightAt(cx, cn); centreUp.set(ck, cyUp); }
        // the cell as a ball about its middle (the ground within it taken to lie within 6 m of its middle's height)
        let out = false;
        for (let k = 0; k < 4 && !out; k++) out = planes[k * 4] * cx + planes[k * 4 + 1] * (cyUp + 0.6) + planes[k * 4 + 2] * -cn + planes[k * 4 + 3] < -(reach + 6);
        if (out) continue;
        if (!ortho) {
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
          const q = i * PLACED, x = P[q + P_E], y = P[q + P_UP], z = -P[q + P_N];
          const w = ortho ? 1 : e[3] * x + e[7] * y + e[11] * z + e[15];
          if (w < 0.05) continue;
          const s = pxK / w;
          if (s < cutK) continue;
          const pi = P[q + P_PLANT];
          const grass = isGrass[pi] === 1;
          // (a tuft with a far card, TuftSpec.far, hands over to it as a shrub does: heath-look-2)
          const carded = far !== null && atlas!.tile[pi] >= 0;
          if (s < (grass && !carded ? grassCut : nearCut)) continue;
          if (carded && s < bakedPx(Math.round(atlas!.rho[pi] * P[q + P_SCALE] * 512) / 512) * FAR_K0) continue;
          const rad = P[q + P_RADIUS];
          let gone = false;
          for (let k = 0; k < 4 && !gone; k++) gone = planes[k * 4] * x + planes[k * 4 + 1] * (y + rad * 0.5) + planes[k * 4 + 2] * z + planes[k * 4 + 3] < -(rad + 0.35);
          if (gone) continue;
          if (n === vS.length) {
            const grown = <T extends Float32Array | Int32Array>(a: T): T => { const b = new (a.constructor as new (n: number) => T)(a.length * 2); b.set(a); return b; };
            vOff = grown(vOff); vS = grown(vS); want = grown(want); all = grown(all);
          }
          const p = L.plants[pi];
          vCell.push(cell); vOff[n] = q; vS[n] = s;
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
    if (shade) shade.stage();
    if (shadeFine) shadeFine.stage();
    // (the budget charges the shade the old square's two triangles a plant, so a grid on the ground takes none of
    // the leaves'; the stats count every triangle it draws)
    let woodTris = 0, shadeTris = 0, shadeCharged = 0;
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
    const woodTotal = (px: number): number => { let t = 0; for (let i = 0; i < n; i++) { const k = woodKept(i, px); if (k) t += woodSizes[tierOf(woodSizes, k)] * 2; } return t; };
    let woodPx = 0.42;
    const woodMost = budget * 0.15;
    if (woodTotal(woodPx) > woodMost) {
      let lo = woodPx, hi = 6;
      for (let k = 0; k < 10; k++) { const mid = Math.sqrt(lo * hi); if (woodTotal(mid) > woodMost) lo = mid; else hi = mid; if (over()) yield; }
      woodPx = hi;
    }
    for (let k = 0; k < n; k++) {
      const i = at(k);
      const P = vCell[i].plants, q = vOff[i];
      const p = L.plants[P[q + P_PLANT]];
      const scale = P[q + P_SCALE];
      // (every plant lays its shade, a tuft too, before the wood that a tuft has not: heath-look-2)
      if (shade) {
        const tall = p.params.height * scale, footHalf = p.footHalf * scale;
        const fine = shadeFine !== null && (tall * 0.85 * sunReach + 2 * (footHalf * 1.42 + 0.1)) * vS[i] >= FINE_PX;
        const sb = fine ? shadeFine! : shade;
        const w = sb.put(), d = sb.staged;
        d[w] = P[q + P_E]; d[w + 1] = P[q + P_UP]; d[w + 2] = -P[q + P_N]; d[w + 3] = yawW(P, q);
        d[w + 4] = p.tile; d[w + 5] = footHalf; d[w + 6] = tall; d[w + 7] = footHalf * 1.42 + tall * sunReach + 0.1;
        d[w + 8] = P[q + P_SLOPE_E]; d[w + 9] = -P[q + P_SLOPE_N]; d[w + 10] = offGround(ground, P[q + P_E], -P[q + P_N], P[q + P_UP]); d[w + 11] = 0;
        shadeTris += fine ? fineTri : shadeTri; shadeCharged += 2;
      }
      if (p.woodCount === 0) continue;
      const lo = woodKept(i, woodPx);
      if (lo) {
        const tier = tierOf(woodSizes, lo), b = wood[tier], w = b.put(), d = b.staged;
        d[w] = P[q + P_E]; d[w + 1] = P[q + P_UP]; d[w + 2] = -P[q + P_N]; d[w + 3] = yawW(P, q);
        ball(b, w, p, scale, 1);
        d[w + 4] = p.woodRow; d[w + 5] = lo; d[w + 6] = 1; d[w + 7] = scale;
        d[w + 8] = P[q + P_HUE]; d[w + 9] = P[q + P_VAL]; d[w + 10] = 0; d[w + 11] = p.params.height * scale;
        woodTris += woodSizes[tier] * 2;
      }
      if ((k & 511) === 511 && over()) yield;
    }
    // ---- the factor g (lod.ts solve, the same search, a slice at a time)
    const leafBudget = Math.max(50_000, budget - woodTris - shadeCharged);
    const total = (gg: number): number => {
      let t = 0;
      for (let i = 0; i < n; i++) t += leafSizes[tierOf(leafSizes, Math.max(FEWEST, Math.min(all[i], want[i] * gg)))];
      return t;
    };
    let g = 1;
    if (total(1) > leafBudget) {
      let lo = 1e-4, hi = 1;
      for (let k = 0; k < 14; k++) { const mid = Math.sqrt(lo * hi); if (total(mid) <= leafBudget) lo = mid; else hi = mid; if (over()) yield; }
      g = lo;
    }
    let leafTris = 0;
    // where the budget goes, by size on screen (device px per metre at the foot): plants, blades wanted at g = 1, kept
    const edges = [300, 150, 100, 60, 40, 20, 0];
    const bands = edges.map((lo) => ({ lo, shrubs: 0, grass: 0, want: 0, kept: 0 }));
    for (let k = 0; k < n; k++) {
      const i = at(k);
      const P = vCell[i].plants, q = vOff[i], s = vS[i];
      const p = L.plants[P[q + P_PLANT]];
      const keep = Math.max(FEWEST, Math.min(all[i], want[i] * g));
      const tier = tierOf(leafSizes, keep), b = leaves[tier], w = b.put(), d = b.staged;
      ball(b, w, p, P[q + P_SCALE], Math.min(126, Math.sqrt(all[i] / (keep * 0.925))));
      // near the cut a plant sinks away rather than vanishing
      // (with the far level, a shrub's leaving is the dissolve into its card instead)
      const grassy = isGrass[P[q + P_PLANT]] === 1;
      const cut = grassy ? grassCut : shrubCut;
      const fade = far && atlas!.tile[P[q + P_PLANT]] >= 0 ? 1 : Math.min(1, Math.max(0, (s / cut - 1) / 0.25));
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
    if (shadeFine) { shadeFine.commit(); if (shadeFine.count) draws++; }
    U.selRow.value.set(e[3], e[7], e[11], e[15]);
    U.selPxK.value = pxK;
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
    stat.triangles = { leaves: leafTris, wood: woodTris, shade: shadeTris, total: leafTris + woodTris + shadeTris };
    committed++;
  }

  const update = (_dt: number, t: number, camera: THREE.Camera, viewportHeightPx?: number) => {
    U.time.value = t;
    if (!lib || !field) return;
    const t0 = performance.now();
    const shrubCut = cuts.minPx, grassCut = cuts.grassPx;
    U.farCut.value = shrubCut;
    if (farWanted && !atlas && renderer) makeFar(renderer);
    const hPx = viewportHeightPx ?? (viewportPx || (typeof window !== 'undefined' ? window.innerHeight * window.devicePixelRatio : 1200));
    const budget = floor.on ? Math.round(allowed.triangles * FLOOR_KIT.budget) : allowed.triangles;
    const detail = floor.on ? debug.detail * FLOOR_KIT.detail : debug.detail;
    object.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    view.copy(camera.matrixWorld).invert();
    PV.multiplyMatrices(camera.projectionMatrix, view).multiply(object.matrixWorld);
    const e = PV.elements;
    let key = hPx + '|' + detail + '|' + budget + '|' + shrubCut + '|' + grassCut;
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
        job = select(Float64Array.from(e), camera, hPx, budget, shrubCut, grassCut, detail);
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

  return {
    object, ready, update, setWind, setSun, uniforms: U, debug, budget: allowed, cuts,
    prime(r: THREE.WebGPURenderer) {
      renderer = r;
      makeFar(r);
    },
    cull,
    forCompile() {
      for (const b of [...leaves, ...wood]) { b.reserve(Math.max(64, b.count * 2)); b.mesh.visible = true; }
      for (const b of [shade, shadeFine]) if (b) { b.reserve(Math.max(64, b.count * 2)); b.mesh.visible = true; }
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
      floor.stop();
      for (const b of [...leaves, ...wood, ...(shade ? [shade] : []), ...(shadeFine ? [shadeFine] : [])]) { object.remove(b.mesh); b.dispose(); }
      for (const m of materials) m.dispose();
      if (far) { object.remove(far.group); far.dispose(); }
      atlas?.dispose();
      object.remove(tap); tap.geometry.dispose(); (tap.material as THREE.Material).dispose();
      leafBase.dispose(); woodBase.dispose(); shadeBase.dispose(); fineBase?.dispose();
      lib?.dispose();
    },
  };
}
