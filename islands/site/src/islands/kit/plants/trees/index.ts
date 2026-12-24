// The kit's trees (wyoming/trees, with the species as data): trees grown as geometry, twigs and leaves on grown wood
// with no photograph in it, of any species written as a record (species.ts: Wyoming's fir, spruce, lodgepole and
// aspen; the cape's Aleppo pine in sand-to-sea/cape-trees/species.ts).
//
//   const trees = createTrees({ library: capeTreeLibrary(9), place: records, heightAt, sun: [e, n, u] });
//   world.add(trees.object);                    // the object's frame: x east, y up, z SOUTH (north is -z), metres
//   each frame: trees.update(dt, t, camera);    // t: the island's clock, seconds
//
//   species.ts   tree species as data, Wyoming's four, a library spec (TreeLibrarySpec), the palette table
//   grow.ts      one tree from its params: the body plans (conifer, aspen, cottonwood, willow, open), every twig or
//                leaf or needle brush its own blade
//   library.ts   the spec's trees grown once at load in workers, packed into textures the vertex shaders read
//   field.ts     where trees stand: a seeded field of kinds, or records (a species, height, crown, lean, colour)
//   materials.ts foliage, wood and the shade on the ground, in TSL; colours per species from the palette
// With no library given it grows Wyoming's hill (wyomingTreeLibrary(seed)), the same trees to the bit as wyoming/trees.
// Level of detail (as the sage's): a tree's blades are in an order whose every prefix is the whole crown thinned
// evenly, so a tree keeps the first n and draws each larger by sqrt(all / n). n follows the tree's size on screen
// (device pixels per metre at its foot, from the projection alone, so the rule is the same under a perspective orbit
// and a straight-down orthographic camera): everything at FULL px/m, falling with the 1.6th power of the scale (a
// far tree's blades are smaller on screen than a near one's, not the same size), and one factor on the whole view
// if it would still pass the triangle budget. Counts are rounded up to tiers a factor sqrt(2) apart, one draw each.
// The far level is the grove's of round three, for every kit tree: as a tree's blades grow they turn to face the
// eye (materials.ts turnedCard: no card is ever seen edge-on or flat), and once a kept blade would be drawn as large
// as a clump of its crown the tree hands over to its clumps (clumps.ts: the crown binned into about a hundred cubes,
// each a card the size of what its twigs cover, turned to the eye), the two areas summing to the crown's through the
// handover, the clumps thinned the same way past it. No spire, no crossed cards: the same tree from 25 m to the
// farthest view and from 3 degrees to straight down (frames/wyoming-trees-2026-10-08-r3-*.jpg).
// The selection that keeps trees on a turn is wyoming/trees' as of 9 October (a fix is to be ported).
// Nothing here knows the islands engine.
import * as THREE from 'three/webgpu';
import { GROW_OLD, growInstances } from '../batch';
import { BROAD_CROWN, CELL, Field, PLACED, P_CROWD, P_E, P_HUE, P_N, P_RADIUS, P_SCALE, P_STRETCH, P_TALL, P_TREE, P_UP, P_VAL, P_YAW, type Cell, type Placement } from './field';
import { MAX_BLADES, MAX_WOOD } from './grow';
import { HAND_FROM, buildLibrary, warmLibrary, type Library } from './library';
import { TUBE_SIDES, foliageMaterial, makeUniforms, shadeMaterial, sprayMaterial, tubeMaterial, woodMaterial, type TreeUniforms } from './materials';
import { wyomingTreeLibrary, type TreeLibrarySpec } from './species';
import { FLOOR_KIT, TREE_GRID, floorOf, gridIndices, gridTriangles, groundOf, shadeGrid, type GroundSource } from '../ground-shade';

export type { Placement } from './field';
export { tintFrom } from './field';
export type { TreeUniforms } from './materials';
export { PALETTE } from './materials';
export type { Kind } from './grow';
export { MAX_BLADES, MAX_WOOD, grow, type Tree } from './grow';
export { farClumps } from './clumps';
export {
  ASPEN, COTTONWOOD, FIR, LODGEPOLE, SPRUCE, WILLOW, speciesOf, treeParams, wyomingTreeLibrary,
  type BarkKind, type BroadHabit, type FootTip, type Grower, type LeafSpec, type LeafUnit, type OpenHabit, type RGB, type TreeLibraryEntry,
  type TreeLibrarySpec, type TreeParams, type TreeSizes, type TreeSpecies, type WhorledHabit,
} from './species';

/** device pixels per metre at which a tree keeps every blade (a twig is then about 20 px long) */
export const FULL = 130;
/** The trees' draw order: after the sage's near level (order -20 and under), before anything at 0 (DRAW ORDER). */
const ORDER_TREES = -12;
/** a broadleaf tree's sprays keep every blade from this many device pixels per metre (a spray card is then about 39 px long; drawn larger it is cut from a clump tile): its count falls with its size on screen from here */
export const FULL_BROAD = 130;
/** below this many device pixels per metre a tree is not drawn (a 15 m tree is then 24 px tall) */
export const TREE_CUT = 0.6;
/** (wyoming/trees: below this many device pixels per metre a tree was its spire alone; a kit tree with no clumps is not drawn below it) */
export const FAR_LO = 6;
const FEWEST = 24, K_MOST = 1.2;
/** a segment is a tube (tubeMaterial) while its radius is at least this many device pixels, a ribbon below; at most TUBE_MAX of a tree's */
const TUBE_PX = 4, TUBE_MAX = 768;

export interface TreesOptions {
  /** ground height, metres up, at (east, north) */
  heightAt: (east: number, north: number) => number;
  /** 0..1 at (east, north): how much of a closed stand grows there. Absent: 1 everywhere. */
  density?: (east: number, north: number) => number;
  /** 0..1 at (east, north): the chance a tree there is an aspen (0: conifers). Absent: 0. */
  kind?: (east: number, north: number) => number;
  /** the wind: metres a second, and the compass bearing it blows FROM in degrees */
  wind?: { speed: number; fromDeg: number };
  /** unit vector towards the sun: east, north, up */
  sun?: [number, number, number];
  seed?: number;
  /** nothing stands outside [east0, north0, east1, north1] */
  bounds?: [number, number, number, number];
  /** trees stood by hand, besides the field's */
  place?: Placement[];
  /** the library: its species and how many of each (species.ts). Absent: Wyoming's hill, wyomingTreeLibrary(seed). */
  library?: TreeLibrarySpec;
  /** the most triangles submitted in a frame, foliage, wood and shade together (default 880,000) */
  triangles?: number;
  /** put the trees into the sun's shadow map and let them take it */
  shadowMap?: boolean;
  /** draw each tree's shade on the ground (default true) */
  groundShade?: boolean;
  /** the engine's ground (`ground: ctx`; ../ground-shade.ts): each tree's shade is laid on it vertex by vertex and
   *  never stands in the air. The object's frame must be the ground's. Absent: the strip on four stations' heights. */
  ground?: GroundSource;
}

export interface TreesStats {
  ready: boolean;
  trees: number;
  triangles: { foliage: number; wood: number; tubes: number; shade: number; total: number };
  draws: number;
  /** the budget's factor on every blade count this frame (1: within budget as it is) */
  g: number;
  cells: number;
  pending: number;
  updateMs: number;
  library: { trees: number; species: Record<string, number>; blades: number; wood: number; growMs: number; wallMs: number; bytes: number } | null;
}

export interface Trees {
  object: THREE.Group;
  /** resolves once the trees are fully dressed: the library grown, its bark maps decoded, the draws made (a cut may hold its first frame on it) */
  ready: Promise<void>;
  update(dt: number, t: number, camera: THREE.Camera, viewportHeightPx?: number): void;
  setWind(speed: number, fromDeg: number): void;
  setSun(east: number, north: number, up: number): void;
  uniforms: TreeUniforms;
  stats(): TreesStats;
  /** detail: a factor on every tree's size on screen as the level of detail sees it. nearest: metres from a point to the nearest tree worked out so far. */
  debug: { detail: number; nearest(east: number, north: number): number };
  /** the triangle budget (TreesOptions.triangles), which a mount may change between updates (the next update makes a
   *  selection for it), as the plant kit's */
  budget: { triangles: number };
  /** Every draw shown (empty ones draw nothing) until the next update, so that a mount's compile makes their pipelines
   *  now and a zoom never makes one on sight (round three, builder L). */
  forCompile(): void;
  dispose(): void;
}

/**
 * Begin growing the library of a createTrees to come, in a worker, now (round three, builder L: the bend's trees grow
 * beside its ground instead of after it). The same library (or seed) and sun as that createTrees will be given.
 */
export function warmTrees(o: { seed?: number; sun: [number, number, number]; library?: TreeLibrarySpec }): void {
  // (createTrees' setSun and cot0, to the bit)
  const l = Math.hypot(o.sun[0], o.sun[1], o.sun[2]) || 1;
  const x = o.sun[0] / l, y = o.sun[2] / l, z = -o.sun[1] / l;
  const cot0 = Math.hypot(x, z) / Math.max(0.2, y);
  warmLibrary(o.library ?? wyomingTreeLibrary(o.seed ?? 4127), cot0, true);
}

const NAMES = ['iPos', 'iLod', 'iTint'];
/** the foliage's instances carry a fourth: iFade (x: the share of its size a blade or clump is drawn at, as the far level hands over) */
const LEAF_NAMES = ['iPos', 'iLod', 'iTint', 'iFade'];
/** the fewest clumps a far tree keeps (each then drawn larger, so its crown's area holds) */
const FEW_CLUMPS = 40;

function tierSizes(least: number, most: number, factor: number): number[] {
  const out: number[] = [];
  for (let n = least; n < most * 0.99; n *= factor) out.push(Math.round(n));
  out.push(most);
  return out;
}
function tierOf(sizes: number[], n: number): number {
  let lo = 0, hi = sizes.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (sizes[mid] >= n) hi = mid; else lo = mid + 1; }
  return lo;
}

/** One draw: a base geometry, a count of blades (or segments) each instance draws, and the instances. */
class Batch {
  mesh: THREE.Mesh;
  data: Float32Array;
  count = 0;
  readonly stride: number;
  private cap: number;
  constructor(private readonly base: THREE.BufferGeometry, private readonly range: number, material: THREE.Material, private readonly names: string[], cap = 32) {
    this.cap = cap;
    this.stride = names.length * 4;
    this.data = new Float32Array(cap * this.stride);
    this.mesh = new THREE.Mesh(this.geometry(), material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }
  private geometry(): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', this.base.getAttribute('position'));
    if (this.base.index) g.setIndex(this.base.index);
    g.setDrawRange(0, this.range);
    const buffer = new THREE.InstancedInterleavedBuffer(this.data, this.stride, 1);
    buffer.setUsage(THREE.DynamicDrawUsage);
    this.names.forEach((name, k) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, k * 4)));
    g.instanceCount = 0;
    return g;
  }
  /** room for n instances without a new geometry (forCompile: the first frames' selection may differ a little from the held one) */
  reserve(n: number): void {
    if (n <= this.cap) return;
    const count = this.count;
    while (this.cap < n) {
      this.count = this.cap;
      this.next();
    }
    this.count = count;
    this.done();
  }
  next(): number {
    if (this.count === this.cap) {
      this.cap *= 2;
      const d = new Float32Array(this.cap * this.stride);
      d.set(this.data);
      this.data = d;
      if (GROW_OLD) {
        const old = this.mesh.geometry;
        this.mesh.geometry = this.geometry();
        for (const name of this.names) old.deleteAttribute(name);
        old.deleteAttribute('position'); old.setIndex(null);
        old.dispose();
      } else {
        // the same geometry, a larger instance buffer: the shared base stays (batch.ts GROWTH)
        growInstances(this.mesh.geometry as THREE.InstancedBufferGeometry, this.data, this.stride, this.names).setUsage(THREE.DynamicDrawUsage);
      }
    }
    return this.count++ * this.stride;
  }
  done() {
    const g = this.mesh.geometry as THREE.InstancedBufferGeometry;
    g.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count > 0) {
      const buffer = (g.getAttribute(this.names[0]) as THREE.InterleavedBufferAttribute).data;
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(0, this.count * this.stride);
      buffer.needsUpdate = true;
    }
  }
  dispose() {
    const g = this.mesh.geometry;
    g.deleteAttribute('position'); g.setIndex(null);
    g.dispose();
  }
}

export function createTrees(o: TreesOptions): Trees {
  const object = new THREE.Group();
  object.name = 'kit-trees';
  const U = makeUniforms();
  // (a mount may change it between updates, as the plant kit's: the islands' detail rungs, governor.ts)
  const allowed = { triangles: o.triangles ?? 880_000 };
  // the island's floor (../ground-shade.ts, THE FLOOR): a smaller budget and every tree taken smaller on screen while it is on
  const floor = floorOf(o.ground);
  let budget = allowed.triangles;
  const seed = o.seed ?? 4127;
  let lib: Library | null = null, field: Field | null = null, extra: Cell | null = null;
  let disposed = false, sunStamp = 0;

  const setWind = (speed: number, fromDeg: number) => {
    const a = (fromDeg * Math.PI) / 180;
    U.wind.value.set(-Math.sin(a), Math.cos(a), speed); // blowing FROM a bearing: towards (-sin, -cos) in (east, north); south is +z
  };
  const setSun = (east: number, north: number, up: number) => {
    const l = Math.hypot(east, north, up) || 1;
    U.sun.value.set(east / l, up / l, -north / l);
    sunStamp++;
  };
  setWind(o.wind?.speed ?? 2.9, o.wind?.fromDeg ?? 316);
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
  // the shade: a strip laid on the engine's ground (../ground-shade.ts), or on four stations' heights
  const ground = groundOf(o.ground);
  const shadeBase = ground ? shadeGrid(TREE_GRID) : new THREE.BufferGeometry();
  const shadeRange = ground ? gridIndices(TREE_GRID) : 18, shadeTri = ground ? gridTriangles(TREE_GRID) : 6;
  if (!ground) {
    const p: number[] = [], ix: number[] = [];
    for (let k = 0; k < 4; k++) { p.push(-1, 0, k / 3, 1, 0, k / 3); if (k < 3) ix.push(k * 2, k * 2 + 2, k * 2 + 1, k * 2 + 1, k * 2 + 2, k * 2 + 3); }
    shadeBase.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
    shadeBase.setIndex(new THREE.BufferAttribute(new Uint16Array(ix), 1));
  }

  const tubeBase = new THREE.BufferGeometry();
  {
    const ring = TUBE_SIDES + 1, p = new Float32Array(TUBE_MAX * ring * 2 * 3), ix = new Uint32Array(TUBE_MAX * TUBE_SIDES * 6);
    for (let i = 0; i < TUBE_MAX; i++) {
      for (let v = 0; v < 2; v++) for (let k = 0; k < ring; k++) { const o = ((i * 2 + v) * ring + k) * 3; p[o] = i; p[o + 1] = k; p[o + 2] = v; }
      for (let k = 0; k < TUBE_SIDES; k++) {
        const a0 = i * 2 * ring + k, a1 = a0 + 1, b0 = a0 + ring, b1 = b0 + 1;
        ix.set([a0, a1, b0, a1, b1, b0], (i * TUBE_SIDES + k) * 6);
      }
    }
    tubeBase.setAttribute('position', new THREE.BufferAttribute(p, 3));
    tubeBase.setIndex(new THREE.BufferAttribute(ix, 1));
  }

  const leafSizes = tierSizes(FEWEST, MAX_BLADES, Math.SQRT2), woodSizes = tierSizes(8, MAX_WOOD, 1.6), tubeSizes = tierSizes(4, TUBE_MAX, 1.6);
  let leaves: Batch[] = [], sprays: Batch[] = [], wood: Batch[] = [], tubes: Batch[] = [], shade: Batch | null = null;
  const materials: THREE.Material[] = [];
  let viewportPx = 0;
  const size = new THREE.Vector2();
  const probe = (renderer: unknown) => { viewportPx = (renderer as THREE.WebGPURenderer).getDrawingBufferSize(size).y; };

  const cot0 = Math.hypot(U.sun.value.x, U.sun.value.z) / Math.max(0.2, U.sun.value.y);
  const spec = o.library ?? wyomingTreeLibrary(seed);
  const clumps = true;
  const ready = buildLibrary(spec, cot0, 8, clumps).then((l) => {
    if (disposed) { l.dispose(); return; }
    lib = l;
    field = new Field(l.trees, l.byKind, { seed, heightAt: o.heightAt, density: o.density, kind: o.kind, bounds: o.bounds, broadCrown: BROAD_CROWN }, l.byName);
    if (o.place?.length) extra = field.placed(o.place);
    const leaf = foliageMaterial(l, U, clumps), bark = woodMaterial(l, U), under = shadeMaterial(l, U, 0.12, ground), tube = tubeMaterial(l, U);
    materials.push(leaf, bark, under, tube);
    leaves = leafSizes.map((n) => new Batch(leafBase, n * 3, leaf, LEAF_NAMES));
    wood = woodSizes.map((n) => new Batch(woodBase, n * 6, bark, NAMES));
    tubes = tubeSizes.map((n) => new Batch(tubeBase, n * TUBE_SIDES * 6, tube, NAMES));
    if (l.atlas) {
      const sp = sprayMaterial(l, U, clumps);
      materials.push(sp);
      sprays = leafSizes.map((n) => new Batch(leafBase, n * 3, sp, LEAF_NAMES));
    }
    for (const b of [...leaves, ...sprays, ...wood, ...tubes]) {
      b.mesh.castShadow = b.mesh.receiveShadow = o.shadowMap === true;
      b.mesh.onBeforeRender = probe;
      object.add(b.mesh);
    }
    // DRAW ORDER (builder P, round three; the sage's index.ts says why): foliage and wood are cut out by alpha to
    // coverage, so they go down before anything opaque at order 0 (the ground, the far cards) and after the sage's near
    // level, the tiers with the most blades first, the wood after the foliage; within a batch, nearest first (update).
    [leaves, sprays].forEach((set) => set.forEach((b, i) => { b.mesh.renderOrder = ORDER_TREES - i * 0.01; }));
    for (const b of [...wood, ...tubes]) b.mesh.renderOrder = ORDER_TREES + 0.5;
    // (every kit tree has its own far level, the clumps: no spire)
    if (o.groundShade !== false) {
      shade = new Batch(shadeBase, shadeRange, under, ['iPos', 'iFoot', 'iSlope'], 256);
      shade.mesh.renderOrder = -9; // before any other transparent thing but the sage's shade: it darkens the ground and nothing else
      shade.mesh.name = 'tree shade';
      object.add(shade.mesh);
    }
  });

  // ---- per frame
  const PV = new THREE.Matrix4(), inv = new THREE.Matrix4(), view = new THREE.Matrix4();
  const planes = new Float32Array(16);
  const corner = new THREE.Vector4();
  let lastKey = '';
  let vCell: Cell[] = [], vOff = new Int32Array(1024), vS = new Float32Array(1024), want = new Float32Array(1024), all = new Float32Array(1024), rel = new Float32Array(1024);
  /** the trees of this selection nearest first: a key (size on screen, then the tree's number) sorted natively */
  let near1st = new Float64Array(1024);
  const stat: TreesStats = { ready: false, trees: 0, triangles: { foliage: 0, wood: 0, tubes: 0, shade: 0, total: 0 }, draws: 0, g: 1, cells: 0, pending: 0, updateMs: 0, library: null };

  /** forCompile: every draw shown until the next update */
  let showing = false;
  const batches = (): Batch[] => [...leaves, ...sprays, ...wood, ...tubes, ...(shade ? [shade] : [])];
  const update = (_dt: number, t: number, camera: THREE.Camera, viewportHeightPx?: number) => {
    U.time.value = t;
    if (showing) {
      showing = false;
      for (const b of batches()) b.mesh.visible = b.count > 0;
    }
    if (!lib || !field) return;
    const L = lib, F = field;
    const t0 = performance.now();
    const hPx = viewportHeightPx ?? (viewportPx || (typeof window !== 'undefined' ? window.innerHeight * window.devicePixelRatio : 1200));
    budget = floor.on ? Math.round(allowed.triangles * FLOOR_KIT.budget) : allowed.triangles;
    const detail = floor.on ? debug.detail * FLOOR_KIT.detail : debug.detail;
    object.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    view.copy(camera.matrixWorld).invert();
    PV.multiplyMatrices(camera.projectionMatrix, view).multiply(object.matrixWorld);
    const e = PV.elements;
    let key = hPx + '|' + detail + '|' + budget + '|' + sunStamp;
    for (let i = 0; i < 16; i++) key += '|' + e[i].toPrecision(9);
    if (key === lastKey && stat.pending === 0) { stat.updateMs = performance.now() - t0; return; }
    lastKey = key;

    const worldScale = Math.hypot(object.matrixWorld.elements[0], object.matrixWorld.elements[1], object.matrixWorld.elements[2]);
    const pxK = 0.5 * hPx * Math.abs(camera.projectionMatrix.elements[5]) * worldScale * detail;
    U.pxK.value = pxK;
    const ortho = camera.projectionMatrix.elements[15] === 1;
    for (let k = 0; k < 4; k++) {
      const s = k & 1 ? -1 : 1, r = k >> 1;
      const a = e[3] + s * e[r], b = e[7] + s * e[4 + r], c = e[11] + s * e[8 + r], d = e[15] + s * e[12 + r], l = Math.hypot(a, b, c) || 1;
      planes[k * 4] = a / l; planes[k * 4 + 1] = b / l; planes[k * 4 + 2] = c / l; planes[k * 4 + 3] = d / l;
    }
    inv.copy(PV).invert();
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
      const far = pxK / TREE_CUT;
      if (!finite) { x0 = camX - far; x1 = camX + far; z0 = camZ - far; z1 = camZ + far; }
      x0 = Math.max(x0, camX - far); x1 = Math.min(x1, camX + far); z0 = Math.max(z0, camZ - far); z1 = Math.min(z1, camZ + far);
    }
    if (o.bounds) { x0 = Math.max(x0, o.bounds[0]); x1 = Math.min(x1, o.bounds[2]); z0 = Math.max(z0, -o.bounds[3]); z1 = Math.min(z1, -o.bounds[1]); }
    const visibleAtAll = ortho ? pxK >= TREE_CUT : true;

    // ---- which trees, and how large each is on screen
    let n = 0, cells = 0, pending = 0, sMost = 0;
    vCell = [];
    const take = (cell: Cell) => {
      const P = cell.trees;
      for (let i = 0; i < cell.count; i++) {
        const q = i * PLACED, x = P[q + P_E], y = P[q + P_UP], z = -P[q + P_N], tall = P[q + P_TALL], rad = P[q + P_RADIUS];
        // (the ball takes in the shadow, so a tree just out of view still lays its shade into it)
        let gone = false;
        for (let k = 0; k < 4 && !gone; k++) gone = planes[k * 4] * x + planes[k * 4 + 1] * (y + tall * 0.5) + planes[k * 4 + 2] * z + planes[k * 4 + 3] < -(tall * 1.2 + rad);
        if (gone) continue;
        const w = ortho ? 1 : e[3] * x + e[7] * y + e[11] * z + e[15];
        if (w < 0.5) continue;
        const s = pxK / w;
        if (s < TREE_CUT) continue;
        if (n === vS.length) {
          const grown = <T extends Float32Array | Int32Array>(a: T): T => { const b = new (a.constructor as new (n: number) => T)(a.length * 2); b.set(a); return b; };
          vOff = grown(vOff); vS = grown(vS); want = grown(want); all = grown(all); rel = grown(rel);
        }
        vCell.push(cell); vOff[n] = q; vS[n] = s;
        const lt = L.trees[P[q + P_TREE]], count = lt.bladeCount, kd = lt.params.kind;
        // a kept blade keeps its size in pixels: the count falls with the square of the tree's size on screen
        const se = s * P[q + P_SCALE], f = Math.min(1, se / (kd === 'cottonwood' || kd === 'willow' ? FULL_BROAD : FULL));
        all[n] = count; want[n] = count * f * f; rel[n] = se;
        if (se > sMost) sMost = se;
        n++;
      }
    };
    if (visibleAtAll && extra) take(extra);
    if (visibleAtAll && x1 > x0 && z1 > z0) {
      const ci0 = Math.floor((x0 - 6) / CELL), ci1 = Math.floor((x1 + 6) / CELL), cj0 = Math.floor((-z1 - 6) / CELL), cj1 = Math.floor((-z0 + 6) / CELL);
      const reach = Math.hypot(CELL / 2 + 6, CELL / 2 + 6) + 30;
      for (let cj = cj0; cj <= cj1; cj++) for (let ci = ci0; ci <= ci1; ci++) {
        const cx = (ci + 0.5) * CELL, cn = (cj + 0.5) * CELL;
        if (!F.has(ci, cj)) {
          const cyUp = o.heightAt(cx, cn) + 10;
          let out = false;
          for (let k = 0; k < 4 && !out; k++) out = planes[k * 4] * cx + planes[k * 4 + 1] * cyUp + planes[k * 4 + 2] * -cn + planes[k * 4 + 3] < -reach;
          if (out) continue;
          if (!ortho) { const w = e[3] * cx + e[7] * cyUp + e[11] * -cn + e[15]; if (w < -reach || (w > reach && pxK / (w - reach) < TREE_CUT * 0.9)) continue; }
          if (performance.now() - t0 > 8) { pending++; continue; }
        }
        take(F.cell(ci, cj));
        cells++;
      }
    }

    // ---- wood first (what is thick enough to see), then the shade, then the foliage within what is left
    for (const b of [...leaves, ...sprays, ...wood, ...tubes]) b.count = 0;
    if (shade) shade.count = 0;
    // (the budget charges the shade the old strip's six triangles a tree, so a grid on the ground takes none of the
    // foliage's; the stats count every triangle it draws)
    let woodTris = 0, tubeTris = 0, shadeTris = 0, shadeCharged = 0;
    // (an instance's yaw and its crown's stretch in one float: materials.ts yawStretch)
    const yawOf = (P: Float32Array, q: number) => ((P[q + P_YAW] % 6.2832) + 6.2832) % 6.2832 + (P[q + P_STRETCH] && Math.abs(P[q + P_STRETCH] - 1) > 0.004 ? 8 * Math.round(P[q + P_STRETCH] * 256) : 0);
    const sv = U.sun.value, level = Math.hypot(sv.x, sv.z) || 1e-4, awayE = -sv.x / level, awayN = sv.z / level;
    const stretch = level / Math.max(0.2, sv.y) / L.cot;
    // A tree draws the segments whose half-width is at least `px` of a pixel: the list is thickest first, so that is a
    // prefix. px is 0.45 where the view can afford it; a view full of near trees raises it until the wood fits an
    // eighth of the budget, which takes the thin boughs under the needles and nothing thick.
    const woodKept = (i: number, px: number): number => {
      const P = vCell[i].trees, q = vOff[i], p = L.trees[P[q + P_TREE]], thin = px / (vS[i] * P[q + P_SCALE]);
      let lo = 0, hi = p.woodCount;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (p.woodRadii[mid] >= thin) lo = mid + 1; else hi = mid; }
      return lo >= 4 ? lo : 0;
    };
    // the tubes: the first segments whose radius is at least TUBE_PX on screen (never past what is kept)
    const tubeKept = (i: number, lo: number): number => {
      const P = vCell[i].trees, q = vOff[i], p = L.trees[P[q + P_TREE]], thick = TUBE_PX / (vS[i] * P[q + P_SCALE]);
      let a = 0, b = Math.min(lo, TUBE_MAX);
      while (a < b) { const mid = (a + b) >> 1; if (p.woodRadii[mid] >= thick) a = mid + 1; else b = mid; }
      return a;
    };
    const woodTotal = (px: number): number => {
      let s = 0;
      for (let i = 0; i < n; i++) {
        const k = woodKept(i, px);
        if (!k) continue;
        const t = tubeKept(i, k);
        if (t) s += tubeSizes[tierOf(tubeSizes, t)] * TUBE_SIDES * 2;
        if (k - t > 0) s += woodSizes[tierOf(woodSizes, k - t)] * 2;
      }
      return s;
    };
    // (0.45 px where it can be afforded; a broadleaf grove's twigs are a ribbon each and are let go sooner: 0.7)
    let woodPx = L.byKind.cottonwood.length ? 0.7 : 0.45;
    if (woodTotal(woodPx) > budget * 0.125) {
      let lo = woodPx, hi = 8;
      for (let k = 0; k < 10; k++) { const mid = Math.sqrt(lo * hi); if (woodTotal(mid) > budget * 0.125) lo = mid; else hi = mid; }
      woodPx = hi;
    }
    // (nearest first: DRAW ORDER)
    if (near1st.length < n) near1st = new Float64Array(vS.length);
    for (let i = 0; i < n; i++) near1st[i] = Math.floor(-Math.log2(Math.max(vS[i], 1e-3)) * 4096) * 16777216 + i;
    const order = near1st.subarray(0, n).sort();
    const at = (k: number): number => { const v = order[k]; return v - Math.floor(v / 16777216) * 16777216; };
    for (let k = 0; k < n; k++) {
      const i = at(k);
      const cell = vCell[i], P = cell.trees, q = vOff[i], s = vS[i];
      const p = L.trees[P[q + P_TREE]], scale = P[q + P_SCALE];
      const lo = woodKept(i, woodPx);
      if (lo >= 4) {
        const t = tubeKept(i, lo), yw = yawOf(P, q);
        if (t > 0) {
          const tier = tierOf(tubeSizes, t), b = tubes[tier], w = b.next(), d = b.data;
          d[w] = P[q + P_E]; d[w + 1] = P[q + P_UP]; d[w + 2] = -P[q + P_N]; d[w + 3] = yw;
          d[w + 4] = p.woodRow; d[w + 5] = t; d[w + 6] = 0; d[w + 7] = scale;
          d[w + 8] = P[q + P_HUE]; d[w + 9] = P[q + P_VAL]; d[w + 10] = P[q + P_CROWD]; d[w + 11] = P[q + P_TALL];
          tubeTris += tubeSizes[tier] * TUBE_SIDES * 2;
        }
        if (lo - t > 0) {
          // the ribbons start where the tubes stop (iLod.z), and draw lo - t
          const tier = tierOf(woodSizes, lo - t), b = wood[tier], w = b.next(), d = b.data;
          d[w] = P[q + P_E]; d[w + 1] = P[q + P_UP]; d[w + 2] = -P[q + P_N]; d[w + 3] = yw;
          d[w + 4] = p.woodRow; d[w + 5] = lo - t; d[w + 6] = t; d[w + 7] = scale;
          d[w + 8] = P[q + P_HUE]; d[w + 9] = P[q + P_VAL]; d[w + 10] = P[q + P_CROWD]; d[w + 11] = P[q + P_TALL];
          woodTris += woodSizes[tier] * 2;
        }
      }
      if (shade && s * scale * p.shadeHalf > 1.5) {
        const st = P[q + P_STRETCH] || 1, half = p.shadeHalf * scale * st, long = p.shadeLong * scale;
        if (!cell.shade || cell.shadeKey !== sunStamp) { cell.shade = new Float32Array(cell.count * 4).fill(NaN); cell.shadeKey = sunStamp; }
        const hq = (q / PLACED) * 4, H = cell.shade;
        if (Number.isNaN(H[hq])) {
          const E = P[q + P_E], N = P[q + P_N], up = P[q + P_UP] + 0.04;
          for (let k = 1; k <= 3; k++) { const a = ((k / 3) * (long + half) - half) * stretch; H[hq + k - 1] = o.heightAt(E + awayE * a, N + awayN * a) - up; }
          // across: to the right of the shadow's run, a third of the way along it
          const a = ((long + half) / 3 - half) * stretch, cE = E + awayE * a, cN = N + awayN * a;
          H[hq + 3] = (o.heightAt(cE + awayN * half, cN - awayE * half) - o.heightAt(cE - awayN * half, cN + awayE * half)) / (2 * half);
        }
        const w = shade.next(), d = shade.data;
        d[w] = P[q + P_E]; d[w + 1] = P[q + P_UP] + 0.04; d[w + 2] = -P[q + P_N]; d[w + 3] = 1 / (1 + 5 * P[q + P_CROWD]);
        d[w + 4] = p.tile; d[w + 5] = half; d[w + 6] = long; d[w + 7] = P[q + P_RADIUS];
        d[w + 8] = H[hq]; d[w + 9] = H[hq + 1]; d[w + 10] = H[hq + 2]; d[w + 11] = H[hq + 3];
        shadeTris += shadeTri; shadeCharged += 6;
      }
    }
    // The budget is met from the middle and far distance: a tree's count is cut by (its size on screen over the
    // largest tree's) to a power k, found for the view, so the trees that stand nearest keep what their size asks
    // and the cut grows with distance (a far tree's cards are larger in pixels, cut into as many needles, and its
    // clumps take over from them as they grow). Only if k = K_MOST is not enough is there one factor g
    // on every count as well.
    const left = Math.max(60_000, budget - woodTris - tubeTris - shadeCharged - n * 3);
    const sTop = Math.max(1, Math.min(FULL, sMost));
    // A grove tree's far level: as its kept blades grow towards a clump's size (grow from HAND_FROM * farAt to farAt)
    // they shrink away while its clumps come in at their own size, the two areas summing to the crown's; past farAt
    // the clumps alone, thinned the same way the blades are (every prefix the whole crown) down to FEW_CLUMPS.
    const farOf = (i: number) => L.trees[vCell[i].trees[vOff[i] + P_TREE]];
    const kept = (i: number, k: number, g: number): number => {
      const ft = farOf(i);
      if (rel[i] < FAR_LO && !ft.farCount) return 0;
      return Math.max(FEWEST, Math.min(all[i], want[i] * g * Math.pow(Math.min(1, rel[i] / sTop), k)));
    };
    const growOf = (i: number, keep: number) => Math.sqrt(all[i] / (keep * 0.925));
    const handOf = (i: number, keep: number): number => {
      const ft = farOf(i);
      if (!ft.farCount || !keep) return 0;
      const t = (growOf(i, keep) / ft.farAt - HAND_FROM) / (1 - HAND_FROM);
      return Math.min(1, Math.max(0, t));
    };
    const clumpsOf = (i: number, keep: number): number => {
      const ft = farOf(i), gr = growOf(i, keep);
      return Math.max(Math.min(FEW_CLUMPS, ft.farCount), Math.min(ft.farCount, Math.round(ft.farCount * Math.pow(Math.min(1, (2 * ft.farAt) / gr), 2))));
    };
    const total = (k: number, g: number): number => {
      let s = 0;
      for (let i = 0; i < n; i++) {
        const c = kept(i, k, g);
        if (!c) continue;
        const x = handOf(i, c);
        if (x < 1) s += leafSizes[tierOf(leafSizes, c)];
        if (x > 0) s += leafSizes[tierOf(leafSizes, clumpsOf(i, c))];
      }
      return s;
    };
    let g = 1, cutK = 0;
    if (total(0, 1) > left) {
      if (total(K_MOST, 1) > left) {
        cutK = K_MOST;
        let lo = 1e-4, hi = 1;
        for (let k = 0; k < 14; k++) { const mid = Math.sqrt(lo * hi); if (total(cutK, mid) <= left) lo = mid; else hi = mid; }
        g = lo;
      } else {
        let lo = 0, hi = K_MOST;
        for (let k = 0; k < 12; k++) { const mid = (lo + hi) / 2; if (total(mid, 1) <= left) hi = mid; else lo = mid; }
        cutK = hi;
      }
    }
    let leafTris = 0;
    const put = (b: Batch, P: Float32Array, q: number, row: number, count: number, grow: number, fade: number) => {
      const w = b.next(), d = b.data;
      d[w] = P[q + P_E]; d[w + 1] = P[q + P_UP]; d[w + 2] = -P[q + P_N]; d[w + 3] = yawOf(P, q);
      d[w + 4] = row; d[w + 5] = count; d[w + 6] = grow; d[w + 7] = P[q + P_SCALE];
      d[w + 8] = P[q + P_HUE]; d[w + 9] = P[q + P_VAL]; d[w + 10] = P[q + P_CROWD]; d[w + 11] = P[q + P_TALL];
      d[w + 12] = fade; d[w + 13] = 0; d[w + 14] = 0; d[w + 15] = 0;
    };
    for (let k = 0; k < n; k++) {
      const i = at(k);
      const P = vCell[i].trees, q = vOff[i];
      const p = L.trees[P[q + P_TREE]];
      const keep = kept(i, cutK, g);
      const kindOf = p.params.kind;
      const bs = (kindOf === 'cottonwood' || kindOf === 'willow') && sprays.length ? sprays : leaves;
      const x = handOf(i, keep);
      if (keep && x < 1) {
        // the last 15% of the kept blades are shrinking away, so the kept area is that of about 0.925 of them
        const tier = tierOf(leafSizes, keep);
        put(bs[tier], P, q, p.row, keep, growOf(i, keep), Math.sqrt(1 - x));
        leafTris += leafSizes[tier];
      }
      if (keep && x > 0) {
        const kc = clumpsOf(i, keep), tier = tierOf(leafSizes, kc);
        put(bs[tier], P, q, p.farRow, kc, Math.sqrt(p.farCount / (kc * 0.925)), Math.sqrt(x));
        leafTris += leafSizes[tier];
      }
    }
    let draws = 0;
    for (const b of [...leaves, ...sprays, ...wood, ...tubes]) { b.done(); if (b.count) draws++; }
    if (shade) { shade.done(); if (shade.count) draws++; }
    stat.trees = n; stat.g = g; stat.cells = cells; stat.pending = pending; stat.draws = draws;
    stat.triangles = { foliage: leafTris, wood: woodTris, tubes: tubeTris, shade: shadeTris, total: leafTris + woodTris + tubeTris + shadeTris };
    stat.updateMs = performance.now() - t0;
  };

  const debug = {
    detail: 1,
    nearest(east: number, north: number): number {
      let best = Infinity;
      const scan = (c: Cell) => { for (let i = 0; i < c.count; i++) best = Math.min(best, Math.hypot(c.trees[i * PLACED + P_E] - east, c.trees[i * PLACED + P_N] - north)); };
      if (field) for (const c of field.all()) scan(c);
      if (extra) scan(extra);
      return best;
    },
  };

  return {
    object, ready, update, setWind, setSun, uniforms: U, debug, budget: allowed,
    forCompile() {
      for (const b of batches()) { b.reserve(Math.max(64, b.count * 4)); b.mesh.visible = true; }
      showing = true;
    },
    stats() {
      stat.ready = lib !== null;
      if (lib && !stat.library) {
        let blades = 0, w = 0;
        for (const p of lib.trees) { blades += p.bladeCount; w += p.woodCount; }
        stat.library = { trees: lib.trees.length, species: Object.fromEntries([...lib.byName].map(([k, v]) => [k, v.length])), blades, wood: w, growMs: Math.round(lib.growMs), wallMs: Math.round(lib.wallMs), bytes: lib.bytes };
      }
      return stat;
    },
    dispose() {
      disposed = true;
      floor.stop();
      for (const b of batches()) { object.remove(b.mesh); b.dispose(); }
      for (const m of materials) m.dispose();
      leafBase.dispose(); woodBase.dispose(); tubeBase.dispose(); shadeBase.dispose();
      lib?.dispose();
    },
  };
}
