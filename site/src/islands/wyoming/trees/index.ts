// The Wyoming trees: conifers (fir, spruce, lodgepole between them) and aspen as geometry, twigs and leaves on grown
// wood with no photograph in it, for the island's orbit, the hilltop cameras and the room's straight-down sheet alike.
//
//   const trees = createTrees({ heightAt, density, kind, wind: { speed: 2.9, fromDeg: 316 }, sun: [e, n, u] });
//   world.add(trees.object);                    // the object's frame: x east, y up, z SOUTH (north is -z), metres
//   each frame: trees.update(dt, t, camera);    // t: the island's clock, seconds
//
//   grow.ts      one tree from a seed: trunk, whorls, boughs, branchlets, every twig or leaf its own blade
//   library.ts   36 trees grown once at load, in slices, packed into textures the vertex shaders read
//   field.ts     where trees stand: seeded, the same at a point whoever asks, a cell at a time, in stands
//   materials.ts foliage, wood and the shade on the ground, in TSL
// Level of detail (as the sage's): a tree's blades are in an order whose every prefix is the whole crown thinned
// evenly, so a tree keeps the first n and draws each larger by sqrt(all / n). n follows the tree's size on screen
// (device pixels per metre at its foot, from the projection alone, so the rule is the same under a perspective orbit
// and a straight-down orthographic camera): everything at FULL px/m, falling with the 1.6th power of the scale (a
// far tree's blades are smaller on screen than a near one's, not the same size), and one factor on the whole view
// if it would still pass the triangle budget. Counts are rounded up to tiers a factor sqrt(2) apart, one draw each.
// The grove's far level (round three; farLevel 'clumps', the default for a placed grove): as a tree's blades grow they
// turn to face the eye (materials.ts turnedCard: no card is ever seen edge-on or flat), and once a kept blade would be
// drawn as large as a clump of its crown the tree hands over to its clumps (clumps.ts: the crown binned into about
// a hundred cubes, each a card the size of what its twigs cover, turned to the eye), the two areas summing to the
// crown's through the handover, the clumps thinned the same way past it. No spire, no crossed cards: the same tree
// from 25 m to the farthest view and from 3 degrees to straight down (frames/wyoming-trees-2026-10-08-r3-*.jpg).
// The room's grove keeps round two's spire (grove.ts farLevel 'spire').
// Nothing here knows the islands engine.
import * as THREE from 'three/webgpu';
import { growInstances } from '../../kit/plants/batch';
import { BROAD_CROWN, CELL, Field, PLACED, P_CROWD, P_E, P_HUE, P_N, P_RADIUS, P_SCALE, P_STRETCH, P_TALL, P_TREE, P_UP, P_VAL, P_YAW, type Cell, type Placement } from './field';
import { MAX_BLADES, MAX_WOOD, type Kind } from './grow';
import { HAND_FROM, buildLibrary, warmLibrary, type Library, type TreeSet } from './library';
import { TUBE_SIDES, foliageMaterial, makeUniforms, shadeMaterial, spireMaterial, sprayMaterial, tubeMaterial, woodMaterial, type TreeUniforms } from './materials';
import { TREE_GRID, gridIndices, gridTriangles, groundOf, shadeGrid, type GroundSource } from '../../kit/plants/ground-shade';

export type { Placement } from './field';
export type { TreeUniforms } from './materials';
export { PALETTE } from './materials';
export type { TreeSet } from './library';
export type { Kind } from './grow';

/** device pixels per metre at which a tree keeps every blade (a twig is then about 20 px long) */
export const FULL = 130;
/** The trees' draw order: after the sage's near level (order -20 and under), before anything at 0 (DRAW ORDER). */
const ORDER_TREES = -12;
/** a broadleaf tree's sprays keep every blade from this many device pixels per metre (a spray card is then about 39 px long; drawn larger it is cut from a clump tile): its count falls with its size on screen from here */
export const FULL_BROAD = 130;
/** below this many device pixels per metre a tree is not drawn (a 15 m tree is then 24 px tall) */
export const TREE_CUT = 0.6;
/** below this many device pixels per metre a tree is its far form alone (materials.ts, spireMaterial); under SPIRE_UNDER kept blades it has both */
export const FAR_LO = 6;
const FEWEST = 24, SPIRE_UNDER = 400, K_MOST = 1.2;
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
  /** the most triangles submitted in a frame, foliage, wood and shade together (default 880,000) */
  triangles?: number;
  /** put the trees into the sun's shadow map and let them take it */
  shadowMap?: boolean;
  /** draw each tree's shade on the ground (default true) */
  groundShade?: boolean;
  /** the ground the shade is laid on (the kit's ground-shade.ts; the bend passes its slab's own surface), in the
   *  object's frame (x east, z south): each tree's shade laid on it vertex by vertex, never standing in the air.
   *  Absent: the strip on four stations' heights. */
  ground?: GroundSource;
  /**
   * which library: 'hill' (conifers and aspen) or 'grove' (cottonwood, spruce, willow: library.ts). Default: 'grove'
   * for a placed list with no field of kinds (the lidar's trees: creek.ts, grove.ts), 'hill' for a field.
   */
  set?: TreeSet;
  /**
   * The grove's far level: 'clumps' (default; library.ts farClumps: the crown gathered into clumps that face the eye,
   * handed over to from the blades as they grow, and every card turned to the eye as it grows) or 'spire' (the
   * crossed far cards of round two, kept for the Wyoming room's grove until it is looked at again). The hill's set
   * always has the spire.
   */
  farLevel?: 'clumps' | 'spire';
  /**
   * The clumps' handover, as how many times its own size a kept blade is drawn (grow): absent, from HAND_FROM * farAt
   * to farAt, the tree's own (round three: a spruce is clumps from 100 to 230 m at the bend's first view). Given
   * [g0, g1], no earlier than from g0 to g1 (round seven, Wyoming's far trees: a conifer's clumps are a stack of pale
   * blobs with no spire, while its blades, few and grown, still read as a spruce: FAR_HAND).
   */
  handGrow?: [number, number];
  /**
   * Where handGrow holds, by the tree's size on screen (device px a metre at its foot, as the level of detail sees it):
   * the tree's own handover for a tree larger than [0], handGrow's for one smaller than [1], blended between (round
   * seven: the bend's first view's far belt stands 200 to 676 m out, under 21 px a metre, while a low eye in the grove
   * meets its trees within about 120 m, over 35, where the late handover only drew grown blades in place of clumps
   * under the budget's thinning, +0.33 ms GPU for the same triangles). Absent with handGrow: handGrow everywhere.
   */
  handPx?: [number, number];
  /** Where handGrow holds (by handPx), the share of the blades its size asks that a tree keeps, each drawn larger so the
   *  crown's area is the same (round seven: the bend's far belt as blades cost +0.4 ms GPU at the first view). 1 absent. */
  handKeep?: number;
  /**
   * A factor by kind on a tree's size on screen as its level of detail sees it (as debug.detail is for every tree; 1
   * absent): its blades, wood, handover and shade chosen as if it stood that many times nearer. KIND_DETAIL.
   */
  kindDetail?: Partial<Record<Kind, number>>;
  /** THE PASS'S LIFT (TREE_PASS_LIFT): more detail while the scene pass is drawn at (near) full scale, given up as a
   *  governor step shrinks it. Absent: none. */
  passLift?: PassLift;
  /** THE STEM'S FLOOR (site-38d5): every tree drawn keeps at least its `k` thickest segments (its stem up into the
   *  crown) wherever they are at least `px` device pixels in half-width, whatever the wood's budget cut leaves. Absent:
   *  none, as before. TRUNK_FLOOR. */
  trunkFloor?: { px: number; k: number; minPx?: number };
}

/** THE PASS'S LIFT: factors on the trees' level of detail (debug.detail, and handPx with it), their triangle budget and
 *  how much of the way from handKeep to all of the far belt's blades, whole while the scene pass is drawn at `whole` of
 *  the canvas's pixels or more, eased out (smoothstep) to none at `gone`. */
export interface PassLift {
  detail: number;
  triangles: number;
  keep: number;
  whole: number;
  gone: number;
}

/** THE PASS'S LIFT for the bend (E18, November 7; Jack's night review: "trees and brush look low quality ... Measure it
 *  before you blame performance"). Measured at his eye line over the river bend's grove (wyoming 42.26,-13.36,173.65
 *  h19.4 p-10.3 f31.6, his window 2000 x 1200 at 2x, tier 0): the cause was the level of detail, not load. The 600k
 *  budget was spent (foliage 516k of the 517k left), and 362 of the 404 conifers in view drew their needles at 8 times
 *  their size or more (max detail: 4), stacks of blobs, the cottonwoods' far sprays cut from clump tiles (grow 1.7 to
 *  3.4 and over: blotches). The governor's tier 1 (0.75 of the pixels) took a little more (s x 0.75), but tier 0 looked
 *  the same: the budget held it. The detail rungs that would lift it (bend.ts THE DETAIL RUNGS) are taken only with
 *  room under 16.7 ms, which his window never has (25 ms there), so he never saw them. This is rung one's lift (1.4 on
 *  the detail, 1.7 on the budget, all the far belt's blades) as the default while the pass is whole: +1.4 ms at his
 *  window (25.1 to 26.5 ms median, interleaved in one page, eight rounds; the trees 636k to 1.06M triangles), against
 *  rung two's +2.8. Whole down to tier 0's small step (0.8), mostly kept at tier 1 (0.75), gone at its small step
 *  (0.62), as the sage's screen lift (bend.ts THE SCREEN'S LIFT). The rungs multiply on it. ?treelod=old as before. */
/** THE STEM'S FLOOR for the bend (site-38d5, the proxy's walk of Jack's E17 view, November 7: "a cottonwood crown
 *  hangs in the sky with no trunk under it", with ?treelod=old too). The wood is cut by one width on screen for the
 *  whole view (woodPx), raised until the wood fits an eighth of the budget; a view over the grove, its near trees'
 *  twigs filling that eighth, raised it until a far tree kept none of its wood (lo under 4: none at all), so its crown
 *  stood on nothing. Now every tree keeps its 28 thickest segments (a cottonwood's stem through the fork and up its
 *  leaders into the crown, a conifer's trunk) down to 0.12 px half-width, each drawn at least 0.5 px each side
 *  (materials.ts woodMaterial, U.woodMin), so a far trunk is a line at 1x as at 2x. (The proxy's walk of 14 segments
 *  at 0.35 px: the pole stopped 20-40 px under the crown, and on the 1x screen a far trunk was under a pixel.) */
export const TRUNK_FLOOR = { px: 0.12, k: 28, minPx: 0.5 };

/*  (wyoming-ground-3, November 7, the frame-time split: the lift measured +0.8 ms at the first view, +0.45 over the
 *  meadow, +1.15 over the grove, the largest of the night's costs; its far belt's keep cost nothing measurable.) Its
 *  budget is 1.4 now where it was 1.7: the budget is met from the far trees inward, so the grove's near and middle trees
 *  keep the lift's detail and the far belt gives back the rest. Lab ?treelifttris=1.7 as it landed.
 *  (wyoming-ground-4, the confirmation bench, landed main against the main before tonight's Wyoming work, his window
 *  at tier 0, interleaved loads: the first view still +2.4 ms, +11.7%, over the 10% bar; the meadow +0.4, the grove
 *  noisy.) 1.2 now: at the first view the trees 863k to 742k triangles (512k without the lift), over the grove 877k to
 *  757k (636k), the first view -0.5 ms in one page (3 pairs, 0..0.8); the grove's crowns and the first view's far
 *  belt look the same as at 1.4 (scratchpad wyg-trim/look). ?treelifttris=1.4 as this morning. */
export const TREE_PASS_LIFT: PassLift = { detail: 1.4, triangles: 1.2, keep: 1, whole: 0.8, gone: 0.62 };

/** round seven's handover for the bend (TreesOptions.handGrow): a blade drawn 26 to 40 times its size, which at the
 *  bend's first view (2400 device px high) is about 5.6 to 3.6 px a metre, 750 to 1150 m: past the slab's far edge */
export const FAR_HAND: [number, number] = [26, 40];
/** the band of size on screen over which FAR_HAND takes over from a tree's own handover (TreesOptions.handPx): own
 *  over 32 px a metre (nearer than about 130 m at the bend's first view), FAR_HAND under 24 (farther than about 175 m) */
export const FAR_HAND_PX: [number, number] = [32, 24];
/** the share of their blades the far belt's trees keep under FAR_HAND (TreesOptions.handKeep): at 0.7 the first view's
 *  tree triangles are 315k against 309k with the old handover (375k at 1), its spruces still dark pointed spires */
export const FAR_HAND_KEEP = 0.7;
/** the bend's broadleaf trees' factor on their size for their level of detail (TreesOptions.kindDetail). Jack, October 29, of the willows round the elk 190 m out at the first view: from a distance still blotchy, not convincing as brush. At 22 px a metre a willow kept some 40 of its 2,000 to 5,000 sprays, each drawn seven
 *  times its size (the far belt's late handover, FAR_HAND, keeps it blades), round cards cut from one clump tile, and the
 *  cottonwoods behind them the same. The willows taken as max detail takes them (bend.ts MAX_PLANTS: 3), about a quarter
 *  of their sprays, each drawn twice its size, with their stems, a third of the way handed over to their clumps: the
 *  fans of twigs max detail shows; the cottonwoods at 2, crowns of leaves. The first view's trees 180k to 438k triangles (the budget
 *  600k, not reached; no low view tried reaches it that did not already), its frame +0.6 ms at his window (24.3 to 24.9
 *  ms median, serial bench under the timing lock, five rounds interleaved in one page on a loaded Mac: the willows +0.5,
 *  the cottonwoods +0.1). */
export const KIND_DETAIL: Partial<Record<Kind, number>> = { willow: 3, cottonwood: 2 };

export interface TreesStats {
  ready: boolean;
  trees: number;
  triangles: { foliage: number; wood: number; tubes: number; shade: number; total: number };
  draws: number;
  /** the budget's factor on every blade count this frame (1: within budget as it is) */
  g: number;
  /** THE PASS'S LIFT this frame: the scene pass's scale it was read from and how much of the lift is in force (0..1) */
  lift: { scale: number; w: number } | null;
  /** the wood's cut this frame: half-width on screen (device px) under which a segment is let go, and how many trees
   *  kept their stem only by THE STEM'S FLOOR (TreesOptions.trunkFloor), and how many drew foliage with no wood at all */
  wood: { px: number; floored: number; bare: number };
  cells: number;
  pending: number;
  updateMs: number;
  library: { trees: number; conifers: number; aspens: number; cottonwoods: number; willows: number; blades: number; wood: number; growMs: number; wallMs: number; bytes: number } | null;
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
  /** the triangle budget (TreesOptions.triangles), which a mount may change between updates (the bend's detail rungs) */
  budget: { triangles: number };
  /** detail: a factor on every tree's size on screen as the level of detail sees it. nearest: metres from a point to the nearest tree worked out so far. */
  debug: { detail: number; nearest(east: number, north: number): number; bladesK: number; handGrow: [number, number] | null; handPx: [number, number] | null; handKeep: number; kindDetail: Partial<Record<Kind, number>>; passLift: PassLift | null; trunkFloor: { px: number; k: number; minPx?: number } | null; library(): unknown };
  /** Every draw shown (empty ones draw nothing) until the next update, so that a mount's compile makes their pipelines
   *  now and a zoom never makes one on sight (round three, builder L). */
  forCompile(): void;
  dispose(): void;
}

/**
 * Begin growing the library of a createTrees to come, in a worker, now (round three, builder L: the bend's trees grow
 * beside its ground instead of after it). The same seed, sun, set and far level as that createTrees will be given.
 */
export function warmTrees(o: { seed?: number; sun: [number, number, number]; set: TreeSet; farLevel?: 'clumps' | 'spire' }): void {
  // (createTrees' setSun and cot0, to the bit)
  const l = Math.hypot(o.sun[0], o.sun[1], o.sun[2]) || 1;
  const x = o.sun[0] / l, y = o.sun[2] / l, z = -o.sun[1] / l;
  const cot0 = Math.hypot(x, z) / Math.max(0.2, y);
  warmLibrary(o.seed ?? 4127, cot0, o.set, o.set === 'grove' && o.farLevel !== 'spire');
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
      // the same geometry, a larger instance buffer (kit/plants/batch.ts GROWTH: a new geometry's dispose freed the shared base)
      growInstances(this.mesh.geometry as THREE.InstancedBufferGeometry, this.data, this.stride, this.names).setUsage(THREE.DynamicDrawUsage);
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
  object.name = 'wyoming-trees';
  const U = makeUniforms();
  const allowed = { triangles: o.triangles ?? 880_000 };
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
  // the shade: a strip laid on the ground passed (the kit's ground-shade.ts), or on four stations' heights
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
  const spireBase = new THREE.BufferGeometry();
  {
    const p = new Float32Array(27);
    for (let i = 0; i < 9; i++) { p[i * 3] = Math.floor(i / 3); p[i * 3 + 1] = i % 3; }
    spireBase.setAttribute('position', new THREE.BufferAttribute(p, 3));
  }

  const leafSizes = tierSizes(FEWEST, MAX_BLADES, Math.SQRT2), woodSizes = tierSizes(8, MAX_WOOD, 1.6), tubeSizes = tierSizes(4, TUBE_MAX, 1.6);
  let leaves: Batch[] = [], sprays: Batch[] = [], wood: Batch[] = [], tubes: Batch[] = [], shade: Batch | null = null, spire: Batch | null = null;
  const materials: THREE.Material[] = [];
  let viewportPx = 0;
  const size = new THREE.Vector2();
  const probe = (renderer: unknown) => { viewportPx = (renderer as THREE.WebGPURenderer).getDrawingBufferSize(size).y; };

  const cot0 = Math.hypot(U.sun.value.x, U.sun.value.z) / Math.max(0.2, U.sun.value.y);
  const set: TreeSet = o.set ?? (o.place?.length && !o.kind ? 'grove' : 'hill');
  const clumps = set === 'grove' && o.farLevel !== 'spire';
  const ready = buildLibrary(seed, cot0, 8, set, clumps).then((l) => {
    if (disposed) { l.dispose(); return; }
    lib = l;
    field = new Field(l.trees, { conifer: l.conifers, aspen: l.aspens, cottonwood: l.cottonwoods, willow: l.willows }, { seed, heightAt: o.heightAt, density: o.density, kind: o.kind, bounds: o.bounds, broadCrown: clumps ? BROAD_CROWN : 1 });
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
    // (the grove's trees have their own far level, the clumps: no spire)
    if (!clumps) {
      const far = spireMaterial(U);
      materials.push(far);
      spire = new Batch(spireBase, 9, far, ['iPos', 'iShape', 'iTint'], 256);
      spire.mesh.onBeforeRender = probe;
      object.add(spire.mesh);
    }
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
  /** (THE STEM'S FLOOR's check) per tree this frame: 1 where it draws no wood */
  let woodless = new Uint8Array(1024);
  const stat: TreesStats = { ready: false, trees: 0, triangles: { foliage: 0, wood: 0, tubes: 0, shade: 0, total: 0 }, draws: 0, g: 1, lift: null, wood: { px: 0, floored: 0, bare: 0 }, cells: 0, pending: 0, updateMs: 0, library: null };

  /** forCompile: every draw shown until the next update */
  let showing = false;
  const batches = (): Batch[] => [...leaves, ...sprays, ...wood, ...tubes, ...(shade ? [shade] : []), ...(spire ? [spire] : [])];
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
    object.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    view.copy(camera.matrixWorld).invert();
    PV.multiplyMatrices(camera.projectionMatrix, view).multiply(object.matrixWorld);
    const e = PV.elements;
    // THE PASS'S LIFT: read from the scene pass's height over the canvas's (a governor step shrinks the pass, not the
    // canvas: renderer.ts sceneSize); whole where either is not known yet
    const pl = debug.passLift;
    const passScale = viewportHeightPx !== undefined && viewportPx > 0 ? viewportHeightPx / viewportPx : 1;
    const lw = pl ? (() => { const u = Math.min(1, Math.max(0, (passScale - pl.gone) / Math.max(1e-6, pl.whole - pl.gone))); return u * u * (3 - 2 * u); })() : 0;
    const liftD = pl ? Math.pow(pl.detail, lw) : 1;
    stat.lift = pl ? { scale: Math.round(passScale * 1000) / 1000, w: Math.round(lw * 1000) / 1000 } : null;
    const budget = Math.round(allowed.triangles * (pl ? Math.pow(pl.triangles, lw) : 1));
    const detailNow = debug.detail * liftD;
    let key = hPx + '|' + lw + '|' + JSON.stringify(pl) + '|' + debug.detail + '|' + debug.bladesK + '|' + debug.handGrow + '|' + debug.handPx + '|' + debug.handKeep + '|' + JSON.stringify(debug.kindDetail) + '|' + JSON.stringify(debug.trunkFloor) + '|' + sunStamp + '|' + budget;
    for (let i = 0; i < 16; i++) key += '|' + e[i].toPrecision(9);
    if (key === lastKey && stat.pending === 0) { stat.updateMs = performance.now() - t0; return; }
    lastKey = key;

    const worldScale = Math.hypot(object.matrixWorld.elements[0], object.matrixWorld.elements[1], object.matrixWorld.elements[2]);
    const pxK = 0.5 * hPx * Math.abs(camera.projectionMatrix.elements[5]) * worldScale * detailNow;
    U.pxK.value = pxK;
    U.woodMin.value = debug.trunkFloor?.minPx ? debug.trunkFloor.minPx * detailNow : 0;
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
        const s0 = pxK / w;
        if (s0 < TREE_CUT) continue;
        const lt = L.trees[P[q + P_TREE]], count = lt.bladeCount, kd = lt.params.kind, s = s0 * (debug.kindDetail[kd] ?? 1);
        if (n === vS.length) {
          const grown = <T extends Float32Array | Int32Array>(a: T): T => { const b = new (a.constructor as new (n: number) => T)(a.length * 2); b.set(a); return b; };
          vOff = grown(vOff); vS = grown(vS); want = grown(want); all = grown(all); rel = grown(rel);
        }
        vCell.push(cell); vOff[n] = q; vS[n] = s;
        // a kept blade keeps its size in pixels: the count falls with the square of the tree's size on screen (the
        // budget's cut by distance reads its size as it is, kindDetail or not)
        const se = s * P[q + P_SCALE], f = Math.min(1, se / (kd === 'cottonwood' || kd === 'willow' ? FULL_BROAD : FULL));
        all[n] = count; want[n] = count * f * f; rel[n] = s0 * P[q + P_SCALE];
        if (rel[n] > sMost) sMost = rel[n];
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
    // (the budget charges the shade the old strip's six triangles a tree whatever grid it is laid on; the stats count
    // what it draws)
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
    let woodPx = L.cottonwoods.length ? 0.7 : 0.45;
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
    const tf = debug.trunkFloor;
    let floored = 0;
    if (woodless.length < n) woodless = new Uint8Array(vS.length);
    for (let k = 0; k < n; k++) {
      const i = at(k);
      const cell = vCell[i], P = cell.trees, q = vOff[i], s = vS[i];
      const p = L.trees[P[q + P_TREE]], scale = P[q + P_SCALE];
      let lo = woodKept(i, woodPx);
      // THE STEM'S FLOOR: the thickest few segments whatever the cut (woodKept's prefix, so the same segments)
      if (tf && lo < tf.k) {
        const f = Math.min(woodKept(i, tf.px), tf.k);
        if (f > lo) { lo = f; floored++; }
      }
      woodless[i] = lo >= 4 ? 0 : 1;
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
    // and the cut grows with distance (a far tree's cards are larger in pixels, cut into as many needles, and under
    // SPIRE_UNDER of them its far form stands inside them). Only if k = K_MOST is not enough is there one factor g
    // on every count as well.
    if (spire) spire.count = 0;
    const left = Math.max(60_000, budget - woodTris - tubeTris - shadeCharged - n * 3);
    const sTop = Math.max(1, Math.min(FULL, sMost));
    // A grove tree's far level: as its kept blades grow towards a clump's size (grow from HAND_FROM * farAt to farAt)
    // they shrink away while its clumps come in at their own size, the two areas summing to the crown's; past farAt
    // the clumps alone, thinned the same way the blades are (every prefix the whole crown) down to FEW_CLUMPS.
    const farOf = (i: number) => L.trees[vCell[i].trees[vOff[i] + P_TREE]];
    // (the pass's lift moves handPx with the detail, as the rungs do, so the far belt keeps its late handover where it
    // was, and takes the far belt that much of the way to all its blades)
    const hg = debug.handGrow, hp: [number, number] | null = debug.handPx && liftD !== 1 ? [debug.handPx[0] * liftD, debug.handPx[1] * liftD] : debug.handPx;
    const hk = debug.handKeep + (1 - debug.handKeep) * (pl ? pl.keep * lw : 0);
    // where the late handover holds (0..1, by size on screen: TreesOptions.handPx), and the share of its blades kept there
    const lateOf = (i: number): number => {
      if (!hg) return 0;
      if (!hp) return 1;
      const w = Math.min(1, Math.max(0, (hp[0] - vS[i]) / (hp[0] - hp[1])));
      return w * w * (3 - 2 * w);
    };
    const keepOf = (i: number) => 1 - (1 - hk) * lateOf(i);
    const kept = (i: number, k: number, g: number): number => {
      const ft = farOf(i);
      if (rel[i] < FAR_LO && !ft.farCount) return 0;
      if (debug.bladesK > 0) return Math.max(FEWEST, Math.min(all[i], want[i] * debug.bladesK));
      return Math.max(FEWEST, Math.min(all[i], want[i] * g * Math.pow(Math.min(1, rel[i] / sTop), k) * keepOf(i)));
    };
    const growOf = (i: number, keep: number) => Math.sqrt(all[i] / (keep * 0.925));
    const handOf = (i: number, keep: number): number => {
      const ft = farOf(i);
      if (!ft.farCount || !keep || debug.bladesK > 0) return 0;
      const g0 = HAND_FROM * ft.farAt, g1 = ft.farAt, gr = growOf(i, keep);
      const own = (gr - g0) / (g1 - g0);
      if (!hg) return Math.min(1, Math.max(0, own));
      // (the late handover's grow as the blades would be unthinned by handKeep, so it comes at the same distance)
      const late = (gr * Math.sqrt(keepOf(i)) - Math.max(g0, hg[0])) / Math.max(g1 - g0, hg[1] - hg[0]);
      return Math.min(1, Math.max(0, own + (late - own) * lateOf(i)));
    };
    const clumpsOf = (i: number, keep: number): number => {
      const ft = farOf(i), gr = growOf(i, keep);
      // (a late handover meets few blades, and the clumps come in as few: FEW_CLUMPS, each drawn larger)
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
    let bare = 0;
    for (let k = 0; k < n; k++) {
      const i = at(k);
      const P = vCell[i].trees, q = vOff[i], s = vS[i];
      const p = L.trees[P[q + P_TREE]];
      const keep = kept(i, cutK, g);
      const kindOf = p.params.kind, broad = kindOf !== 'conifer';
      const bs = (kindOf === 'cottonwood' || kindOf === 'willow') && sprays.length ? sprays : leaves;
      const x = handOf(i, keep);
      if (keep && woodless[i]) bare++;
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
      if (spire && keep < SPIRE_UNDER) {
        // the far form: whole where there are no blades or few, drawn in as they come; near the cut it sinks away
        const u = Math.min(1, Math.max(0, (keep - 120) / (SPIRE_UNDER - 120))), fade = Math.min(1, Math.max(0, (s / TREE_CUT - 1) / 0.25));
        const sink = 0.25 + 0.75 * fade * fade * (3 - 2 * fade);
        const w = spire.next(), d = spire.data;
        d[w] = P[q + P_E]; d[w + 1] = P[q + P_UP]; d[w + 2] = -P[q + P_N]; d[w + 3] = ((P[q + P_YAW] % 6.2832) + 6.2832) % 6.2832;
        d[w + 4] = P[q + P_TALL] * sink; d[w + 5] = (kindOf === 'aspen' ? p.params.reach : broad ? p.radius * 0.8 : p.radius * 0.9) * P[q + P_SCALE] * (P[q + P_STRETCH] || 1) * sink * (1 - u * u * (3 - 2 * u));
        d[w + 6] = p.params.base * (broad ? 1 : 0.85); d[w + 7] = kindOf === 'aspen' ? 1 : kindOf === 'cottonwood' ? 2 : kindOf === 'willow' ? 3 : 0;
        d[w + 8] = P[q + P_HUE]; d[w + 9] = P[q + P_VAL]; d[w + 10] = P[q + P_CROWD]; d[w + 11] = u;
        leafTris += 3;
      }
    }
    let draws = 0;
    for (const b of [...leaves, ...sprays, ...wood, ...tubes]) { b.done(); if (b.count) draws++; }
    if (shade) { shade.done(); if (shade.count) draws++; }
    if (spire) { spire.done(); if (spire.count) draws++; }
    stat.wood = { px: Math.round(woodPx * 100) / 100, floored, bare };
    stat.trees = n; stat.g = g; stat.cells = cells; stat.pending = pending; stat.draws = draws;
    stat.triangles = { foliage: leafTris, wood: woodTris, tubes: tubeTris, shade: shadeTris, total: leafTris + woodTris + tubeTris + shadeTris };
    stat.updateMs = performance.now() - t0;
  };

  const debug = {
    detail: 1,
    /** (a check, not a level) above 0: no tree hands over to its clumps, and each keeps this many times the blades its size asks */
    bladesK: 0,
    /** the clumps' handover in force (TreesOptions.handGrow; null the tree's own): settable, for a same-page check */
    handGrow: (o.handGrow ?? null) as [number, number] | null,
    /** where the late handover holds by size on screen (TreesOptions.handPx): settable (the bend's detail rungs move it
     *  with debug.detail, so it holds at the same distance) */
    handPx: (o.handPx ?? null) as [number, number] | null,
    /** the share of its blades a tree keeps where the late handover holds (TreesOptions.handKeep): settable, for a check */
    handKeep: o.handKeep ?? 1,
    /** a kind's factor on its size for its level of detail (TreesOptions.kindDetail): settable, for a check */
    kindDetail: { ...(o.kindDetail ?? {}) } as Partial<Record<Kind, number>>,
    /** THE PASS'S LIFT in force (TreesOptions.passLift; null none): settable, for a same-page check */
    passLift: (o.passLift ?? null) as PassLift | null,
    /** THE STEM'S FLOOR in force (TreesOptions.trunkFloor; null none): settable, for a same-page check */
    trunkFloor: (o.trunkFloor ?? null) as { px: number; k: number; minPx?: number } | null,
    /** (a check) each library tree's kind, blade count, clump count and farAt */
    library: () => (lib ? lib.trees.map((t) => [t.params.kind, t.bladeCount, t.farCount, +t.farAt.toFixed(2)]) : null),
    nearest(east: number, north: number): number {
      let best = Infinity;
      const scan = (c: Cell) => { for (let i = 0; i < c.count; i++) best = Math.min(best, Math.hypot(c.trees[i * PLACED + P_E] - east, c.trees[i * PLACED + P_N] - north)); };
      if (field) for (const c of field.all()) scan(c);
      if (extra) scan(extra);
      return best;
    },
  };

  return {
    object, ready, update, setWind, setSun, uniforms: U, budget: allowed, debug,
    forCompile() {
      for (const b of batches()) { b.reserve(Math.max(64, b.count * 4)); b.mesh.visible = true; }
      showing = true;
    },
    stats() {
      stat.ready = lib !== null;
      if (lib && !stat.library) {
        let blades = 0, w = 0;
        for (const p of lib.trees) { blades += p.bladeCount; w += p.woodCount; }
        stat.library = { trees: lib.trees.length, conifers: lib.conifers.length, aspens: lib.aspens.length, cottonwoods: lib.cottonwoods.length, willows: lib.willows.length, blades, wood: w, growMs: Math.round(lib.growMs), wallMs: Math.round(lib.wallMs), bytes: lib.bytes };
      }
      return stat;
    },
    dispose() {
      disposed = true;
      for (const b of [...leaves, ...sprays, ...wood, ...tubes, ...(shade ? [shade] : []), ...(spire ? [spire] : [])]) { object.remove(b.mesh); b.dispose(); }
      for (const m of materials) m.dispose();
      leafBase.dispose(); woodBase.dispose(); tubeBase.dispose(); shadeBase.dispose(); spireBase.dispose();
      lib?.dispose();
    },
  };
}
