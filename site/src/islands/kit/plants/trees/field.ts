// Where the trees stand. No three.js here.
//
// One seeded field over east/north metres: the same point always gets the same tree, whoever asks and in whatever
// order, worked out a cell at a time (CELL metres square) and only for cells a camera has looked at. Every tree is a
// candidate on a jittered grid, fixed by a hash of its grid square alone; whether it stands is the caller's
// density(east, north) met with the field's own clumping (two scales of noise): where the density is 1 the stand is
// closed, at a half it is cores with ragged edges and gaps, near nothing it is outliers and the odd small clump.
// Trees in the cores are the tall ones and are marked crowded (their skirts are shaded by their neighbours); the
// edges and the outliers are younger.
import { hash2, smooth, valueNoise } from './rng';
import type { Kind } from './grow';
import type { TreeInfo } from './library';
import { lin, type RGB } from './species';

export const CELL = 32;
/**
 * A placed broadleaf tree's crown is drawn this much wider than the lidar's radius (round three). The radius is
 * sqrt(area / pi) of the crown's watershed basin trimmed to cells over a quarter of its top, and a cottonwood's
 * crown fills its reach thinly: seen straight down over the creek cut, the crowns drawn at the lidar's radius
 * covered 0.41 of what the height model covers at 2 m (2.8% of the slab against 6.8%), and from the ground they
 * read as narrow lollipops where his (007) are full. At 1.55 (the stretch now allowed to 1.5) they cover 0.53 to
 * 0.62 of it in every 20 m cell from 5% to 60% cover (cells' correlation 0.76), so the dense ground stays the
 * denser. (Conifers keep the lidar's radius: a spruce fills its cone.)
 */
export const BROAD_CROWN = 1.55;
/** metres between candidates */
const PITCH = 3.3;

export interface Placement {
  /** a placed tree's kind ('spruce' is the conifer of the grove's library). With `class` it may be left out. */
  east: number; north: number; kind?: Kind | 'spruce';
  /**
   * The lidar's class instead of a kind (pipeline/wyoming_creek.py trees.bin: 0 conifer, 1 deciduous, 2 willow,
   * 3 shrub; or those names): a conifer is a spruce, a deciduous tree a narrowleaf cottonwood (a willow clump under
   * 4.5 m), a willow or a shrub a willow clump.
   */
  class?: number | string;
  /** metres; absent: as the field would have it */ height?: number;
  /** the crown's radius, metres (the lidar's): the library tree nearest in height and in crown is taken, and its crown stretched to it (0.75 to 1.35) */
  radius?: number;
  /** the ground under it, metres up; absent: heightAt there */
  up?: number;
  /** 0..1: how closed in by neighbours it stands (its lower crown shaded, its ground shade weakened); absent: 0 */
  crowd?: number;
  /** a library index, to ask for one tree */ tree?: number; yawDeg?: number;
  /**
   * A species by name ('aleppo'): the library tree of that species nearest in height, crown and lean is taken
   * (placeSpecies), its crown stretched to `radius` (0.75 to 1.35). Overrides kind and class.
   */
  species?: string;
  /**
   * The crown top's offset from the foot, metres, in the placement's own frame: [east, north] (the trees' object
   * has x east and z SOUTH). The tree nearest in lean share (lean over height) is taken and turned so its lean
   * points this way. Absent: the species' own lean, any bearing.
   * Sand to sea's crowns (public/_islands/sand-to-sea/t/cape-trees.json, after the re-bake: fields 9 and 10, 1-based)
   * give the lean as (dx, dz) in SLAB metres, and slab z is not south: the slab's x runs along bearing 45 and its z
   * along bearing 315, across from the front edge (pipeline/island_sand_to_sea.py Frame). The island's world is the
   * slab laid flat (sand-to-sea/ground.ts slabToWorld): layout 'a' (T, A) world x = xs - L/2, z = W/2 - zs; layout
   * 'b' world x = W/2 - zs, z = L/2 - xs. Placed in the world's frame (east = world x, north = -world z), a slab lean
   * is [dx, dz] as it stands under layout 'a' and [-dz, dx] under 'b' (sand-to-sea/cape-trees/species.ts capeLean).
   */
  lean?: [number, number];
  /**
   * The survey's colour at the crown (sRGB 0-255, the orthophoto's): the tree is drawn lighter or darker, yellower
   * or bluer by as much as it differs from its species' mean (tintFrom), so a crown the survey sees darker is darker.
   */
  colour?: [number, number, number];
}

/**
 * A crown's survey colour as an instance's hue and value, against its species' mean (species.survey, else the mean
 * of the records of it being placed). Value: the ratio of linear luminance, a tenth to the step (the materials draw
 * value * (1 + 0.1 * iTint.y)), clamped to +-2.5, a quarter lighter or darker. Hue: the ratio of yellow ((R + G) / 2)
 * to blue, ln(ratio) / 0.26 to the step (the materials tint R by 1 + 0.07 hue and B by 1 - 0.2 hue, which moves that
 * ratio by about e^0.26 a step), clamped to +-1.2. (Clamped, as the orthophoto is one flight's haze and a crown's
 * few pixels: a bad pixel can tint a tree, not make it another colour.)
 */
export function tintFrom(c: RGB, mean: RGB): [number, number] {
  const a = lin(c), m = lin(mean);
  const Y = (v: number[]) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2], yb = (v: number[]) => (v[0] + v[1]) / 2 / Math.max(v[2], 1e-4);
  const value = Math.min(2.5, Math.max(-2.5, (Y(a) / Math.max(Y(m), 1e-5) - 1) / 0.1));
  const hue = Math.min(1.2, Math.max(-1.2, Math.log(yb(a) / yb(m)) / 0.26));
  return [hue, value];
}

/** A placement's kind: from its class where it has one, else its kind ('spruce' a conifer; in the grove's library an aspen a cottonwood or a willow clump). */
export function kindFor(t: Placement, grove: boolean): Kind {
  const c = t.class;
  const tall = (t.height ?? 12) >= 4.5;
  if (c !== undefined) {
    const name = typeof c === 'number' ? ['conifer', 'deciduous', 'willow', 'shrub'][c] : c;
    if (name === 'conifer') return 'conifer';
    if (name === 'deciduous') return tall ? 'cottonwood' : 'willow';
    return 'willow';
  }
  const k = t.kind ?? 'conifer';
  if (k === 'spruce') return 'conifer';
  if (k === 'aspen' && grove) return tall ? 'cottonwood' : 'willow';
  return k;
}

/** How closed in each tree stands: the share of its ring (its radius plus 3 m) that taller-than-half neighbours take, 0..1. */
export function crowding(list: { east: number; north: number; height: number; radius: number }[]): number[] {
  const cell = 12, grid = new Map<number, number[]>();
  const key = (i: number, j: number) => i * 92821 + j;
  list.forEach((t, k) => { const g = key(Math.floor(t.east / cell), Math.floor(t.north / cell)); const a = grid.get(g); if (a) a.push(k); else grid.set(g, [k]); });
  return list.map((t) => {
    const reach = t.radius + 3;
    let cover = 0;
    const i0 = Math.floor((t.east - reach - 8) / cell), i1 = Math.floor((t.east + reach + 8) / cell), j0 = Math.floor((t.north - reach - 8) / cell), j1 = Math.floor((t.north + reach + 8) / cell);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const k of grid.get(key(i, j)) ?? []) {
      const o = list[k];
      if (o === t || o.height < t.height * 0.5) continue;
      const d = Math.hypot(o.east - t.east, o.north - t.north);
      if (d < reach + o.radius) cover += Math.min(1, (reach + o.radius - d) / (2 * o.radius + 1e-3)) * Math.min(1, o.radius / reach);
    }
    return Math.min(1, Math.max(0, (cover - 0.4) / 1.6));
  });
}

export interface FieldOptions {
  seed: number;
  heightAt: (east: number, north: number) => number;
  density?: (east: number, north: number) => number;
  /** 0 conifers .. 1 aspen: the chance a tree here is an aspen */
  kind?: (east: number, north: number) => number;
  bounds?: [number, number, number, number];
  /** a placed broadleaf crown is drawn this much wider than its given radius (BROAD_CROWN for the creek; 1 keeps round two's) */
  broadCrown?: number;
}

/** floats per placed tree, and the offsets into its record */
export const PLACED = 12;
export const P_E = 0, P_N = 1, P_UP = 2, P_YAW = 3, P_SCALE = 4, P_TREE = 5, P_HUE = 6, P_VAL = 7, P_CROWD = 8, P_RADIUS = 9, P_TALL = 10, P_STRETCH = 11;

export interface Cell {
  trees: Float32Array;
  count: number;
  /** ground heights along each tree's shadow (index.ts fills it for the sun it was last asked about) */
  shade: Float32Array | null;
  shadeKey: number;
}

export class Field {
  private cells = new Map<number, Cell>();
  constructor(private readonly lib: TreeInfo[], private readonly lists: Record<Kind, number[]>, private readonly o: FieldOptions, private readonly names: Map<string, number[]> = new Map()) {}

  has(ci: number, cj: number): boolean { return this.cells.has(ci * 73856093 + cj * 19349663); }
  all(): Iterable<Cell> { return this.cells.values(); }

  /** the library tree nearest a wanted height (one of the three nearest, by `pickRand`), and the scale that makes it so */
  /** the library tree nearest a height and a crown's radius (one of the two nearest, by `pickRand`), its scale and its crown's stretch */
  private chooseFor(kind: Kind, want: number, radius: number, pickRand: number): { tree: number; scale: number; stretch: number } {
    const list = this.lists[kind].length ? this.lists[kind] : this.lists.conifer;
    const cost = (i: number) => { const p = this.lib[i]; return Math.abs(Math.log(want / p.params.height)) + 0.7 * Math.abs(Math.log((radius / want) / (0.82 * p.radius / p.top))); };
    const order = list.slice().sort((a, b) => cost(a) - cost(b));
    const tree = order[pickRand < 0.6 || order.length < 2 ? 0 : 1];
    const p = this.lib[tree], scale = Math.min(1.5, Math.max(0.55, want / p.params.height));
    return { tree, scale, stretch: Math.min(1.5, Math.max(0.75, radius / (0.82 * p.radius * scale))) };
  }

  private choose(aspen: boolean, want: number, pickRand: number): { tree: number; scale: number } {
    const list = aspen ? this.lists.aspen : this.lists.conifer;
    let best = 0;
    for (let i = 1; i < list.length; i++) if (Math.abs(this.lib[list[i]].params.height - want) < Math.abs(this.lib[list[best]].params.height - want)) best = i;
    const k = Math.min(list.length - 1, Math.max(0, best + Math.floor(pickRand * 5) - 2));
    const tree = list[k];
    return { tree, scale: Math.min(1.22, Math.max(0.5, want / this.lib[tree].params.height)) };
  }

  /**
   * A record of a species: the library tree of it nearest in height, in crown (the record's radius over its height
   * against the tree's crown about its own middle over its top) and in lean share (the record's lean over its height
   * against the tree's), one of the two nearest by `pickRand`; its scale; its crown's stretch; its yaw (the tree's
   * lean turned onto the record's).
   */
  private placeSpecies(t: Placement, list: number[], pickRand: number): { tree: number; scale: number; stretch: number; yaw?: number } {
    const lib = this.lib, want = t.height ?? lib[list[list.length >> 1]].params.height;
    const leanM = t.lean ? Math.hypot(t.lean[0], t.lean[1]) : undefined;
    const cost = (i: number) => {
      const p = lib[i];
      return Math.abs(Math.log(want / p.params.height)) + (t.radius !== undefined ? 0.7 * Math.abs(Math.log(t.radius / want / (p.crown / p.top))) : 0)
        + (leanM !== undefined ? 3 * Math.abs(leanM / want - Math.hypot(p.lean[0], p.lean[1]) / p.top) : 0);
    };
    const order = list.slice().sort((a, b) => cost(a) - cost(b));
    const tree = order[pickRand < 0.6 || order.length < 2 ? 0 : 1];
    const p = lib[tree], scale = Math.min(1.5, Math.max(0.55, want / p.params.height));
    const stretch = t.radius !== undefined ? Math.min(1.35, Math.max(0.75, t.radius / (p.crown * scale))) : 1;
    // (the tree's lean in its own frame is (x, z), z south: its bearing east of north-ward is atan2(-z, x); a yaw turns it by yaw)
    const yaw = t.lean && leanM! > 0.05 && Math.hypot(p.lean[0], p.lean[1]) > 0.02 ? Math.atan2(t.lean[1], t.lean[0]) - Math.atan2(-p.lean[1], p.lean[0]) : undefined;
    return { tree, scale, stretch, yaw };
  }

  private put(T: Float32Array, n: number, e: number, north: number, aspen: boolean, want: number, crowd: number, h: (k: number) => number, tree?: number, yaw?: number, chosen?: { tree: number; scale: number; stretch: number }, up?: number, tint?: [number, number]) {
    const c = chosen ?? (tree !== undefined ? { tree, scale: want > 0 ? want / this.lib[tree].params.height : 1, stretch: 1 } : { ...this.choose(aspen, want, h(11)), stretch: 1 });
    const p = this.lib[c.tree], q = n * PLACED;
    T[q + P_E] = e; T[q + P_N] = north; T[q + P_UP] = (up ?? this.o.heightAt(e, north)) - 0.04; T[q + P_YAW] = yaw ?? h(12) * 6.2832;
    T[q + P_SCALE] = c.scale; T[q + P_TREE] = c.tree; T[q + P_STRETCH] = c.stretch;
    // hue and value drift over tens of metres (a stand is of a kind) with each tree's own on top
    T[q + P_HUE] = tint ? tint[0] : (valueNoise(e / 60, north / 60, this.o.seed + 31) - 0.5) * 1.2 + (h(13) - 0.5) * 1.1;
    T[q + P_VAL] = tint ? tint[1] : (valueNoise(e / 45, north / 45, this.o.seed + 32) - 0.5) * 0.8 + (h(14) - 0.5) * 1.2;
    T[q + P_CROWD] = crowd; T[q + P_RADIUS] = p.radius * c.scale * c.stretch; T[q + P_TALL] = p.top * c.scale;
  }

  /** explicit trees (a study page; the single trees of a photograph; the lidar's crowns) as one cell of their own */
  placed(list: Placement[]): Cell {
    // In the grove's library (no aspens in it) a placed aspen is what the valley's broadleaf trees are: a narrowleaf
    // cottonwood, or a willow clump under 4.5 m; and a stand's trees are crowded by the list itself where not told.
    const grove = this.lists.aspen.length === 0 && this.lists.cottonwood.length > 0;
    const kinds = list.map((t) => kindFor(t, grove));
    const reachOf = (t: Placement, k: Kind) => (t.radius !== undefined && grove && (k === 'cottonwood' || k === 'willow') ? t.radius * (this.o.broadCrown ?? 1) : t.radius);
    const crowd = crowding(list.map((t) => ({ east: t.east, north: t.north, height: t.height ?? 12, radius: t.radius ?? (t.height ?? 12) * 0.22 })));
    const T = new Float32Array(list.length * PLACED);
    // each species' mean colour: its survey colour, else the mean of the records of it with a colour
    const means = new Map<string, RGB>();
    for (const [name, ix] of this.names) {
      const own = ix.length ? this.lib[ix[0]].params.species.survey : undefined;
      const cs = list.filter((t) => t.species === name && t.colour).map((t) => t.colour!);
      if (own) means.set(name, own);
      else if (cs.length) means.set(name, [0, 1, 2].map((k) => cs.reduce((s, c) => s + c[k], 0) / cs.length) as unknown as RGB);
    }
    list.forEach((t, i) => {
      const h = (k: number) => hash2(i, k, this.o.seed + 77);
      const named = t.species !== undefined ? this.names.get(t.species) : undefined;
      if (named?.length) {
        const c = this.placeSpecies(t, named, h(11)), mean = means.get(t.species!);
        const yaw = t.yawDeg !== undefined ? (t.yawDeg * Math.PI) / 180 : c.yaw;
        this.put(T, i, t.east, t.north, false, t.height ?? 0, t.crowd ?? crowd[i], h, undefined, yaw, c, t.up, t.colour && mean ? tintFrom(t.colour, mean) : undefined);
        return;
      }
      const kind = kinds[i];
      const want = t.height ?? (t.tree !== undefined ? 0 : kind === 'aspen' ? 9 : 14);
      const rad = reachOf(t, kind);
      const chosen = t.tree === undefined && (rad !== undefined || grove || kind === 'cottonwood' || kind === 'willow') ? this.chooseFor(kind, want, rad ?? want * (kind === 'conifer' ? 0.16 : 0.24), h(11)) : undefined;
      this.put(T, i, t.east, t.north, kind === 'aspen', want, t.crowd ?? crowd[i], h, t.tree, t.yawDeg !== undefined ? (t.yawDeg * Math.PI) / 180 : undefined, chosen, t.up);
    });
    return { trees: T, count: list.length, shade: null, shadeKey: -1 };
  }

  cell(ci: number, cj: number): Cell {
    const key = ci * 73856093 + cj * 19349663;
    const got = this.cells.get(key);
    if (got) return got;
    const { seed, density, kind, bounds } = this.o;
    // (the seeded field deals conifers and aspens: a library with neither, the cape's pines, stands only where records put it)
    if (!this.lists.conifer.length && !this.lists.aspen.length) {
      const empty: Cell = { trees: new Float32Array(0), count: 0, shade: null, shadeKey: -1 };
      this.cells.set(key, empty);
      return empty;
    }
    const g0 = Math.ceil((ci * CELL) / PITCH), g1 = Math.ceil(((ci + 1) * CELL) / PITCH), k0 = Math.ceil((cj * CELL) / PITCH), k1 = Math.ceil(((cj + 1) * CELL) / PITCH);
    const T = new Float32Array((g1 - g0) * (k1 - k0) * PLACED);
    let n = 0;
    for (let gj = k0; gj < k1; gj++) for (let gi = g0; gi < g1; gi++) {
      const h = (k: number) => hash2(gi * 16 + k, gj, seed);
      // (the jitter keeps a candidate inside its own square, so a cell owns its candidates whole)
      const e = (gi + 0.08 + h(0) * 0.84) * PITCH, north = (gj + 0.08 + h(1) * 0.84) * PITCH;
      if (bounds && (e < bounds[0] || e > bounds[2] || north < bounds[1] || north > bounds[3])) continue;
      const d = density ? Math.min(1, Math.max(0, density(e, north))) : 1;
      if (d <= 0) continue;
      const c = valueNoise(e / 41, north / 41, seed + 1) * 0.62 + valueNoise(e / 13, north / 13, seed + 2) * 0.38;
      const core = c + (d - 0.5) * 0.8;
      const p = Math.max(smooth(0.4, 0.6, core) * 0.9, 0.03 * smooth(0, 0.12, d));
      if (h(2) >= p) continue;
      const aspen = h(3) < (kind ? kind(e, north) : 0);
      const deep = smooth(0.45, 0.85, core);
      const u = Math.min(1, Math.max(0, deep * 0.6 + h(4) * 0.62 - 0.12));
      // a few of the candidates anywhere are saplings
      const want = aspen ? 4.5 + 9.5 * u : h(5) < 0.12 ? 3.2 + 3 * h(6) : 6.5 + 15.5 * u;
      this.put(T, n++, e, north, aspen, want, deep * (0.55 + 0.45 * h(7)), h);
    }
    const cell: Cell = { trees: T.slice(0, n * PLACED), count: n, shade: null, shadeKey: -1 };
    this.cells.set(key, cell);
    return cell;
  }
}
