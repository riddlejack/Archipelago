// What grows near the eye. Grass and stones follow the eye in tiles (plant-sward.ts); brush, flowers and reeds stand in
// squares of ground sown once each, always the same way, from the builder's list of what grows here.
import * as THREE from 'three/webgpu';
import {
  Fn, abs, attribute, clamp, cos, cross, dFdx, dFdy, dot, float, floor, fract, int, ivec2, length, mix, mod, normalize, oneMinus, positionWorld, pow, renderGroup, sign, sin, smoothstep, step, texture, textureLoad, time, transformNormalToView, uniform, varyingProperty, vec2, vec3, vec4,
} from './nodes';
import type { PlantsDoc, Source, WorldDoc } from './load';
import { atOnce, breath, inSpells } from './breath';
import { mulberry } from './noise';
import { ASPHALT, BED, COBBLE, DECK, DUG, FOREST, GRAVEL, GRASS, MOWN, OPEN, PAVING, PlantGround, ROCK, SAND, SCRUB, SOIL } from './plant-ground';
import { vineRows } from './vine-rows';
import { Herbarium, CORE, PIECES, SHELL, SHELL_IN } from './plant-body';
import type { BrushDoc, Face } from './plant-bush';
import { FLOWERS } from './plant-bloom';
import { growPlants, type Bloom } from './plant-grow';
import { BESIDE, SHEET_ROWS, anew, shelve, type Held } from './plant-sheet';
import { sprays } from './plant-sprays';
import { BushLight, shaded, through } from './leaf-light';
import { FRONTS, Sward, cutStones, shared, swardTable, thin, type Shared } from './plant-sward';
import type { Turn } from './season-sums';
import { drifts } from './drifts';
import { Afield, type Soil } from './plant-afield';
import { Wander } from './plant-wander';
import { Brink } from './plant-brink';
import { TuftSheet } from './plant-tuft';
import { molten, usualRock } from './rocks';
import type { Sky } from './sky';
import { FOR_KEPT, NEARBY } from './sun-maps';
import type { Layers, Terrain } from './terrain';
import { season, ahead } from './tree-grow';
import type { Water } from './water';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** share of the light that a bush's leaves send back white */
const WAXED = 0.03;
const PLOT = 16, FACTS = 10, BLOCK = 4; // metres along a sown square; numbers a plant: x y z height, spin width tone which, slope across and down
/** How far, in its own heights, before a plant starts to thin, how fast, and the least of it that is ever drawn. */
const WHOLE = 4.2, FALL = 0.95, LEAST = 0.004, NEAR = 2.5; // within NEAR metres nothing thins sooner than that, however crowded the view
const MAT = 2; // what creeps counts as this many times its height, for it is wider than that
const SHORT = 1.5; // a cactus' ribs are gone by the distance that a bush this tall loses its leaves
const TAKEN = new URLSearchParams(location.search).has('take'), BUDGET = TAKEN ? 1600000 : 400000; // triangles all of them may take, shadows and all; past it every plant thins sooner. More where they are taken to another program (take.ts)
const CLEAR = 1.2; // metres left open where the photographer stood
const PAVED = [ASPHALT, PAVING, COBBLE, DECK], AROUND8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
const FEW = 5; // pieces to one instance of the far draw
const TALLEST = 10; // metres over the middle of a square of ground that something on it may reach
const MANY = 14000; // the most of those that brush on the horizon may take

/** How much of a plant is drawn from `far` of its own heights away. One with a shell can let its sprays go sooner. */
const kept = (far: number, solid: boolean) => { const k = Math.min(1, (far / WHOLE) ** -FALL); return Math.max(LEAST, solid ? k * Math.min(1, k / 0.05) : k); };

/** The number of a square of ground; there are such to every side of the near ring. */
const named = (i: number, j: number): number => (j + 16384) * 32768 + i + 16384;

/** Where the thickets of each kind lie is its own affair, whatever else grows in a place: one species more in the tables, or one fewer met by people
 *  there, must not move all the others about. */
const HAUNTS = ['sage', 'hummock', 'bracken', 'rabbitbrush', 'dwarf', 'wand', 'saltbush', 'shrub', 'gorse', 'heather'];
const haunt = (form: string, nth: number): number => {
  const i = HAUNTS.indexOf(form);
  return ((i < 0 ? HAUNTS.length + ([...form].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 971) : i) + nth * 1000) * 101 + 7;
};

interface Kind {
  form: string; leaf: readonly [number, number, number]; plants: number[]; per: Float32Array; most: number; h: readonly [number, number]; wide: number; bush: boolean; salt: readonly [number, number] | null; wet: readonly [number, number] | null; fed: readonly [number, number] | null; slope: number;
  drift: number; reach: number; /** the same for the last few dots of it, on ground with little else to look at */ afar: number; clear: number;
  /** the slowest and quickest water it stands beside, metres a second */
  flow: readonly [number, number];
  /** it is tall enough for the laser to have met it: where a scan flew, it stands only where the scan says */
  seen: boolean; dry: boolean; mat: boolean; closed: boolean; seed: number; drawn: number;
}

/** Metres: plants taller than this throw shadows from further off than `PAST` too, where the sun's far maps begin (or a little before). */
const TALL = 1, PAST = 50;
/** how much further to each side they are chosen than one sees, as a tangent */
const AROUND = 0.25;

/** One draw: many plants, each as many instances as it has pieces to show. */
class Bunch {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly facts: THREE.InstancedBufferAttribute[];
  n = 0;

  /** `shades`: it throws shadows; `only`: and that is all it does, into the sun's far maps */
  constructor(readonly pieces: number, readonly cap: number, mat: THREE.Material, shades: boolean, only = false) {
    const p = new Float32Array(pieces * 12), idx: number[] = [];
    for (let i = 0; i < pieces; i++) { for (let k = 0; k < 4; k++) p[(i * 4 + k) * 3] = i * 4 + k; idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); }
    this.geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.geo.setIndex(idx);
    this.facts = [['stands', 4], ['looks', 4], ['lies', 2]].map(([k, n]) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * (n as number)), n as number);
      a.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(k as string, a);
      return a;
    });
    this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = shades;
    if (shades) this.mesh.layers.set(only ? FOR_KEPT : NEARBY); // the sun's far maps need not know of all that is close
  }

  get triangles(): number { return this.n * this.pieces * 2; }

  /** Plant q of a sown square, h metres tall now, its first `count` pieces. Returns the triangles it takes. */
  add(p: Float32Array, q: number, h: number, first: number, count: number, wide = 1): number {
    const [A, B, C] = this.facts.map((f) => f.array as Float32Array), m = Math.min(Math.ceil(count / this.pieces), this.cap - this.n);
    for (let i = 0; i < m; i++) {
      const n = this.n++;
      A[n * 4] = p[q]; A[n * 4 + 1] = p[q + 1]; A[n * 4 + 2] = p[q + 2]; A[n * 4 + 3] = h;
      B[n * 4] = p[q + 4]; B[n * 4 + 1] = p[q + 5] * wide; B[n * 4 + 2] = first + i * this.pieces; B[n * 4 + 3] = p[q + 6];
      C[n * 2] = p[q + 8]; C[n * 2 + 1] = p[q + 9];
    }
    return m * this.pieces * 2;
  }

  show(): void {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    for (const f of this.facts) { f.clearUpdateRanges(); f.addUpdateRange(0, this.n * f.itemSize); if (this.n) f.needsUpdate = true; }
  }
}

/** Flowers have their fields, thirty paces wide, and are missing from most of the ground between. */
const fields = (x: number, z: number, s: number): number => { const t = Math.min(1, Math.max(0, (drifts(x / 43, z / 43, s + 5) - 0.45) / 0.2)); return 0.08 + 1.1 * t * t; };

/** The feathers over a bed of common reed: purple brown when they open in August, and dull straw all winter. */
const PLUME = [.150, .105, .080] as const;

/** What spreads until it closes: whole fields of it, with bays and clearings of grass, a ragged edge and a few strays beyond. */
const stand = (x: number, z: number, s: number): number => { const d = drifts(x / 43, z / 43, s + 5) + 0.62 * (drifts(x / 11, z / 11, s + 6) - 0.5) + 0.16 * (drifts(x / 2.3, z / 2.3, s + 7) - 0.5), t = Math.min(1, Math.max(0, (d - 0.51) / 0.13)); return 0.006 + t * t * (3 - 2 * t) * 1.1; };

/** scrub of dry ground, that gives way where the picture from above is green */
const DRY = ['sage', 'rabbitbrush', 'saltbush', 'creosote', 'cholla', 'pricklypear', 'ocotillo', 'barrel', 'hedgehog', 'saguaro'];
/** what a laser from the air sees too little of to say where it stands or how tall: loose fronds and blades, single columns and canes. These stand as thick as the catalogue says, at their full height. */
const UNSEEN = ['fern', 'wand', 'twigs', 'stems', 'broad', 'great', 'bracken', 'tussock', 'hummock', 'ocotillo', 'bamboo', 'saguaro', 'barrel', 'hedgehog', 'yucca', 'cholla', 'rosette', 'swords', 'flax', 'treefern', 'rush'];
/** what has leaves of one size from the first year on: brought down to the knee it would be a toy of itself, so it stands elsewhere */
const BULKY = ['flax', 'treefern', 'yucca', 'swords', 'rosette', 'fanpalm', 'bamboo', 'saguaro'];
/** bushes that hold their twigs up side by side */
const FINGERS = ['sage', 'saltbush', 'rabbitbrush', 'lavender', 'broom', 'heather'];
const heldBy = (form = ''): Held => (form === 'fern' || form === 'bracken' ? 'fern' : FINGERS.includes(form) ? 'up' : 'any');
/** low mats, that show from above only as darker ground */
const MATS = ['cushion', 'heather', 'dwarf', 'krummholz', 'lavender', 'hummock', 'pricklypear'];

export class Plants {
  readonly group = new THREE.Group();
  ground!: PlantGround;
  /** the country beyond the near ring */
  private afield!: Afield;
  private shared!: Shared & { ground: PlantGround };
  private sward!: Sward;
  /** the same for whoever has left the near ring, once somebody has */
  private roam: { ground: Wander; sward: Sward; laid: number; shown: number } | null = null;
  private roaming!: () => Sward;
  private wander!: Wander;
  brink!: Brink;
  private scanned = false;
  /** the share of the low bushes that stand where nothing taller was measured */
  private sparse = 1;
  private tops: { x: number; z: number; cell: number; n: number; on: Uint8Array }[] = [];
  private byHand: readonly (readonly number[])[] = [];
  private shown: readonly (readonly [number, number, number, number, number?])[] = [];
  private rushes: readonly (readonly [number, number, number])[] = [];
  private dry = false;
  private stands: NonNullable<WorldDoc['stands']> = [];
  /** what people planted, by the square it stands in: the numbers of its rows in `planted` */
  planted = new Float32Array(0);
  private readonly beds = new Map<number, number[]>();
  private bedKinds: number[] = [];
  private kinds: Kind[] = [];
  private herbs = new Herbarium();
  /** where on the shelf each library shrub's pictures are, by file */
  private readonly cells = new Map<string, number[]>();
  private doc: PlantsDoc | null = null;
  private vines: (NonNullable<PlantsDoc['vines']> & { kind: number; box: number[][] }) | null = null;
  private src!: Source;
  private sky!: Sky;
  private terrain!: Terrain;
  private latitude = 0;
  private longitude = 0;
  private early = 0; // days this autumn is ahead of the usual one
  private elevation = 0;
  private corners!: THREE.DataTexture;
  private close!: Bunch;
  private far!: Bunch;
  /** What is tall enough to throw a shadow that shows from beyond the sun's near maps (sun-maps.ts): without it willows across a river stood pale, and on nothing. */
  private tall!: Bunch;
  /** Brush beyond all else, a few dots each: laid out again only when the eye has gone some way. */
  private yonder!: Bunch;
  private readonly there = { at: new THREE.Vector3(1e9, 0, 0), turn: new THREE.Quaternion(9, 0, 0, 0), fov: 0, high: 0, thin: 1, room: 3 };
  /** counts up when all the ground in view has been sown that a turn or a jump had brought up: kept shadows are out of date */
  settled = 0;
  private behind = false;
  private readonly plots = new Map<number, Float32Array[]>();
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private readonly lastTurn = new THREE.Quaternion(9, 0, 0, 0);
  private lastFov = 0;
  private readonly view = new THREE.Frustum();
  private camera: THREE.Quaternion | null = null;
  private readonly m = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere();
  private reach = 0;
  /** how far off the brush that shows furthest is still drawn */
  private afar = 0;
  private sown = 0;
  private sowing = 0;
  private late = false;
  /** squares beyond the reach of all but the widest brush, with nothing else sown in them; those still to be sown, and for how many frames the picture has waited for them */
  private readonly distant = new Map<number, Float32Array[]>();
  private readonly waiting: number[] = [];
  private waited = 0;
  /** how much sooner than usual plants thin, so that a thicket costs no more than a meadow */
  private readonly strain = uniform(1).setGroup(renderGroup);

  /** Where people stand to look: nothing tall grows before them. */
  seen(doc: WorldDoc): void {
    this.stands = doc.stands ?? [];
    if (this.shared) this.stands.slice(0, FRONTS).forEach(([x, z, , yaw], i) => { const a = ((yaw ?? 0) * Math.PI) / 180; (this.shared.front.array as THREE.Vector4[])[i].set(x, z, yaw === null ? 0 : Math.sin(a), yaw === null ? 0 : -Math.cos(a)); });
  }

  static async load(src: Source, doc: WorldDoc, sky: Sky, terrain: Terrain, layers: Layers, water: Water): Promise<Plants> {
    const p = new Plants(), d = doc.plants;
    p.doc = d ?? null; p.src = src; p.sky = sky; p.terrain = terrain; p.latitude = doc.anchor.lat; p.longitude = doc.anchor.lon; p.early = ahead(doc); p.elevation = doc.anchor.elevation;
    if (!d) return p;
    const held = [...new Set([...[...d.bushes, ...(d.set?.kinds ?? [])].flatMap((b) => (b.brush ? [b.brush.file] : [])), ...(d.garden?.kinds ?? []).flatMap((k) => [k.face?.file ?? [], k.brush?.file ?? []].flat())])];
    const [colour, low, feed, garden, blown, ...twigs] = await Promise.all([src.bitmap(doc.rings[0].colour), d.low ? src.bin(d.low.file) : null, d.feed ? src.bin(d.feed.file) : null, d.garden ? src.bin(d.garden.file) : null, d.blown ? src.bin(d.blown.file) : null, ...held.map((f) => src.bitmap(f))]);
    const forms = new Map([...d.bushes, ...(d.set?.kinds ?? []), ...(d.garden?.kinds ?? [])].flatMap((b) => (b.brush ? [[b.brush.file, b.form] as const] : [])));
    held.forEach((f, i) => p.cells.set(f, shelve(twigs[i], heldBy(forms.get(f))))); // before anything grows, for the sheet is drawn from what was grown
    p.ground = await inSpells(new PlantGround(terrain, doc, low ? new Uint8Array(low) : null, feed ? new Uint8Array(feed) : null, water.near0).found(doc, colour));
    await breath(true);
    p.afield = new Afield(terrain, doc);
    p.wander = new Wander(p.ground, p.afield);
    if (blown) p.ground.wind = { cut: new Uint8Array(blown), n: d.blown!.n, cell: d.blown!.cell, scrub: d.blown!.scrub };
    const stones = cutStones(p.ground);
    p.scanned = d.scanned;
    p.sparse = d.sparse ?? 1;
    p.shown = d.shown ?? [];
    p.rushes = d.reeds ?? [];
    p.tops = (d.ceiling ?? []).map((o) => ({ ...o, on: Uint8Array.from(atob(o.tops), (c) => c.charCodeAt(0)) }));
    p.dry = (d.straw ?? 0) > 0.6;
    p.shared = shared(p.ground, sky, d, usualRock(doc), molten(doc));
    p.seen(doc);
    const tufts = await TuftSheet.load(src, d.tufts ?? []);
    const fell = d.fallen ? new Uint8Array(await src.bin(d.fallen.file)) : null;
    p.strewn = fell && { bytes: fell, n: d.fallen!.n };
    await breath();
    p.sward = await inSpells(Sward.lay(tufts, p.shared, layers, await stones, p.ground, fell && { doc: d.fallen!, bytes: fell }));
    await breath();
    p.roaming = () => atOnce(Sward.lay(tufts, { ...p.shared, ground: p.roam!.ground }, layers, p.sward));
    p.brink = new Brink(p.shared, tufts);
    p.group.add(p.sward.group, p.brink.group);
    await inSpells(p.raise(d));
    if (d.vines && d.vines.kind !== undefined) p.vines = { ...d.vines, kind: d.vines.kind, box: d.vines.parcels.map(({ p: [r] }) => [0, 1].flatMap((a) => { const v = r.filter((_, i) => i % 2 === a); return [Math.min(...v), Math.max(...v)]; })) };
    if (d.garden && garden) {
      const row = d.garden.row ?? 7, all = new Float32Array(garden); // (worlds built before beds had soil of their own have seven to a row)
      p.planted = row === 8 ? all : Float32Array.from({ length: (all.length / row) * 8 }, (_, i) => (i % 8 < row ? all[(i >> 3) * row + (i % 8)] : -1e9));
      const room = d.garden.kinds.map((k) => (k.form === 'vine' || k.form === 'stock' ? 4.5 : k.form === 'trellis' ? 7 : 0)), eyes = (doc.views ?? []).filter((v) => v.y < p.ground.height(v.x, v.z) + 4);
      for (let q = 0; q < p.planted.length; q += 8) {
        if (room[p.planted[q]] && eyes.some((v) => Math.hypot(v.x - p.planted[q + 1], v.z - p.planted[q + 2]) < room[p.planted[q]])) continue; // (one stands between the rows to look, and not up to the chin in leaves)
        const key = named(Math.floor((p.planted[q + 1] - p.ground.x0) / PLOT), Math.floor((p.planted[q + 2] - p.ground.z0) / PLOT)), l = p.beds.get(key);
        if (l) l.push(q); else p.beds.set(key, [q]);
      }
    }
    await breath();
    if (d.vines?.parcels.length) {
      const k = p.vines ? d.garden!.kinds[p.vines.kind] : null, far = k ? { leaf: k.leaf, tall: k.h[1], bare: k.form === 'stock' } : d.vines.far!, near = k ? terrain.rings[0].ring.half : 0;
      p.group.add(await vineRows(d.vines, far.leaf, far.tall, far.bare, { height: (x, z) => terrain.height(x, z), classAt: (x, z) => (p.ground.holds(x, z) ? (p.ground.built(x, z) ? -1 : p.ground.classAt(x, z)) : p.afield.classAt(x, z)) }, near, sky, breath));
    }
    p.corners = p.herbs.texture();
    const leafy = p.material(sky);
    p.close = new Bunch(PIECES, 12000, leafy, true);
    p.far = new Bunch(FEW, TAKEN ? 120000 : 75000, leafy, false);
    p.tall = new Bunch(PIECES, 8000, leafy, true, true);
    p.yonder = new Bunch(FEW, TAKEN ? 60000 : MANY, leafy, false);
    p.group.add(p.close.mesh, p.far.mesh, p.tall.mesh, p.yonder.mesh);
    return p;
  }

  /** Grow every kind that `d` tells of. */
  private *raise(d: PlantsDoc): Generator<void, void> {
    // (two are drawn better here: the library's saltbush twig has its longest leaves alone, and its bracken leaflets stand apart like the teeth of a comb)
    const twigs = (b: { form: string; brush?: BrushDoc }) => (b.brush && b.form !== 'saltbush' && b.form !== 'bracken' ? { doc: b.brush, cells: this.cells.get(b.brush.file)! } : undefined);
    for (const [i, b] of d.bushes.entries()) { yield* this.kind(b.form, 31 + i * 17, b.leaf, b.bloom, { per: b.per, h: b.h, wide: b.wide, latin: b.latin, wet: b.wet, fed: b.fed, salt: b.salt, drift: b.salt ? 0.75 : 0, slope: b.slope, reach: b.form === 'twigs' || b.form === 'stems' || b.form === 'broad' ? 90 : b.form === 'great' ? 160 : b.h[1] > 3 ? 520 : b.h[1] > 0.6 ? 360 : 220, clear: b.form === 'twigs' || b.form === 'stems' ? 0.6 : undefined }, undefined, twigs(b)); yield; }
    for (const [i, f] of d.flowers.entries()) { const closed = f.form === 'lupine' && Math.max(...Object.values(f.per)) >= 0.3; yield* this.kind(f.form, 91 + i * 13, f.colour, null, { per: f.per, h: f.h, drift: 1, reach: closed ? 150 : f.form === 'thistle' ? 50 : Math.min(70, Math.max(32, f.h[1] * 75)), clear: 0.9, closed }, { ...(f as Bloom), closed }); yield; }
    // For each plant of a meadow in flower several stand in leaf only: a tenth or more of what covers it is no grass at all
    const leafy = [GRASS, 2, SCRUB].map((c) => [c, Math.min(0.9, 2.2 * d.flowers.reduce((s, f) => s + (['cotton', 'mossy'].includes(f.form) ? 0 : f.per[c] ?? 0), 0))] as const).filter(([c, v]) => v > 0.05 && d.sward[c][0] > 0.09);
    if (leafy.length && d.straw < 0.5) yield* this.kind('herb', 23, [0.052, 0.098, 0.024], null, { per: Object.fromEntries(leafy), h: [0.12, 0.30].map((v) => v * Math.min(1.7, Math.max(1, (d.sward[GRASS]?.[0] ?? 0) / 0.22))) as unknown as readonly [number, number], drift: 0.6, reach: 26, clear: 0.3 }); // (as high as the grass, or two leaves of it look out and the rest is hidden)
    if (d.edge) {
      const all = (v: number) => Object.fromEntries([GRASS, 0, 2, 6, 10].map((c) => [c, v]));
      // stones keep both to a few: they root where silt has settled
      if (d.edge.sedge) yield* this.kind('sedge', 5, d.edge.leaf, null, { per: { ...all(d.edge.sedge), [GRAVEL]: d.edge.sedge * 0.02 }, h: [0.35, 0.75], wet: [0.3, 5], drift: 0.6, reach: 60, flow: [0, 0.7] });
      if (d.edge.reed || d.reeds) yield* this.kind('reed', 6, d.edge.leaf, d.edge.top === 'plume' ? PLUME : null, { per: { ...all(d.edge.reed), 11: d.edge.reed }, h: d.edge.h, wet: [-1.6, 1.2], drift: 0.8, reach: 100, flow: [0, 0.25] });
      yield* this.kind('driftwood', 11, [1, 1, 1], null, { per: { [GRAVEL]: 0.006 }, h: [0.7, 3.4], wet: [1.2, 30], reach: 160, slope: 24, flow: [0.3, 9] });
    }
    if (this.ground.sheltered && this.ground.wooded) yield* this.kind('driftwood', 13, [1, 1, 1], null, { per: { [SOIL]: 0.02, [GRASS]: 0.012, 5: 0.02, 6: 0.012, [GRAVEL]: 0.03, [SCRUB]: 0.012 }, h: [0.6, 3.6], salt: [0.25, 1.9], reach: 200, slope: 24 }); // (the woods along a fjord end up at its high tide line)
    yield;
    const leaf: readonly [number, number, number] = d.season >= 10 && d.kind !== 'tropic' ? [0.10, 0.095, 0.025] : [0.045, 0.085, 0.022]; // (a young tree's, not some gray bush's)
    yield* this.kind('litter', 12, [1, 1, 1], null, { per: { [FOREST]: 0.55 }, h: [0.75, 1.35], reach: 38, slope: 44, clear: 0.4 });
    yield;
    if (d.garden?.kinds.some((b) => !(b as { box?: unknown }).box)) yield* this.kind('chips', 18, [1, 1, 1], null, { per: { 14: 1e-9 }, h: [0.9, 1.15], reach: 26, slope: 60, clear: 0 });
    if (d.bushes.some((b) => DRY.includes(b.form))) yield* this.kind('duff', 16, [1, 1, 1], null, { per: { 14: 1e-9 }, h: [0.75, 1.35], reach: 15, slope: 44, clear: 0.4 });
    yield* this.kind('sapling', 14, leaf, null, { per: { [FOREST]: 0.035 * Math.max(0, (d.young ?? 1) - 0.25) / 0.75 }, h: [0.6, 2.6], reach: 120, latin: (d.fallen?.lobed ?? [0.5, 0]).reduce((s, v) => s + v, 0) > 0.35 ? 'Acer' : 'Fagus' });
    yield;
    this.byHand = (d.set?.at ?? []).map(([k, ...at]) => [k + this.kinds.length, ...at]);
    for (const [i, b] of (d.set?.kinds ?? []).entries()) yield* this.kind(b.form, 311 + i * 23, b.colour ?? b.leaf, b.bloom ?? null, { per: {}, h: b.h, latin: b.latin, wide: b.colour ? undefined : b.wide, slope: 70, reach: b.form === 'jam' ? 420 : b.form === 'driftwood' ? 200 : 90, clear: 0 }, b.colour ? (b as Bloom) : undefined, twigs(b), true);
    yield;
    this.bedKinds = [];
    for (const [i, b] of (d.garden?.kinds ?? []).entries()) {
      const gone = (b as { gone?: boolean }).gone;
      if (!gone) yield* this.kind(b.form, 211 + i * 19, b.leaf, b.bloom, { per: {}, h: b.h, wide: b.box ? undefined : 1, reach: b.reach ?? (b.box ? 420 : b.h[1] > 0.6 ? 260 : 170), box: b.box, face: b.face && { across: b.face.across, cells: this.cells.get(b.face.file)! } }, FLOWERS.includes(b.form) && b.bloom ? { form: b.form, colour: b.bloom, eye: [0.30, 0.17, 0.02], size: b.form === 'tulip' ? 0.055 : 0.05, h: b.h, leaf: b.leaf } : undefined, b.brush && b.form !== 'twigs' ? { doc: b.brush, cells: this.cells.get(b.brush.file)! } : undefined, true);
      this.bedKinds.push(gone ? -1 : this.kinds.length - 1);
    }
  }

  private turning: Promise<unknown> = Promise.resolve();
  /** what it shows now: which month's plants, and how far its colours have turned */
  private worn: { month: number; by: Turn; lies: number } | null = null;
  private strewn: { bytes: Uint8Array; n: number } | null = null;
  /** Let it be another time of the year. `month`: 1 to 13, 4.5 is the middle of April. Done when everything stands as it should; nothing is half changed meanwhile. */
  season(month: number): Promise<void> {
    const done = this.turning.then(() => this.turn(month));
    this.turning = done.catch(() => undefined);
    return done;
  }

  private async turn(month: number): Promise<void> {
    const d = this.doc, y = d?.year;
    if (!d || !y) return;
    const at = (((month - 1) % 12) + 12) % 12, m = Math.floor(at), now = y.now, before = this.worn ?? { month: now, by: { wild: 0, lawn: 0, autumn: 0, bare: 0 }, lies: y.fallen[now] };
    // a month's number is for its middle
    const on = (v: number[], x: number) => { const a = (((x - 0.5) % 12) + 12) % 12, i = Math.floor(a); return v[i] + (v[(i + 1) % 12] - v[i]) * (a - i); };
    const woods = [now + 0.5, at].map((x) => season(this.latitude, this.elevation, x * 30.44 + this.early, this.longitude));
    const by: Turn = m === now ? { wild: 0, lawn: 0, autumn: 0, bare: 0 } : { wild: on(y.wild, at) - y.wild[now], lawn: on(y.lawn, at) - y.lawn[now], autumn: (woods[1].autumn - woods[0].autumn) * y.leafy, bare: (woods[1].bare - woods[0].bare) * y.leafy };
    const lies = m === now ? y.fallen[now] : on(y.fallen, at), autumn = (at + (this.latitude < 0 ? 6 : 0)) % 12;
    this.shared.lying.value = lies;
    this.shared.stale.value = m === now ? 0 : autumn < 7 ? 1 : Math.min(1, Math.max(0, autumn < 9 ? 8.5 - autumn : (autumn - 10.4) / 1.2)); // by midwinter they are all brown
    const keys = Object.keys(by) as (keyof Turn)[];
    if (keys.some((k) => Math.abs(by[k] - before.by[k]) > 0.03) || Math.abs(lies - before.lies) > 0.05 || (m === now) !== (before.month === now)) this.ground.wear(await this.terrain.turn(by, { cut: this.ground.cut, leaves: this.strewn && { ...this.strewn, was: y.fallen[now], now: lies } }));
    if (m !== before.month) await this.dress(d, y, m);
    this.worn = { month: m, by, lies };
    this.last.set(1e9, 0, 0);
  }

  /** Grow this place's plants again as they stand in month m, and change them for the old ones all at once. */
  private async dress(d: PlantsDoc, y: NonNullable<PlantsDoc['year']>, m: number): Promise<void> {
    const q = y.months[m], cold = this.latitude < 0 ? [5, 6, 7, 8] : [11, 0, 1, 2], here = this.latitude < -12 ? (m + 6) % 12 : m;
    const want = new Map(q.bushes.flatMap((b) => (b?.[3] && y.brushes[b[3]] && !this.cells.has(y.brushes[b[3]].file) ? [[y.brushes[b[3]].file, b[0]] as const] : [])));
    for (const [f, form] of want) this.cells.set(f, shelve(await this.src.bitmap(f), heldBy(form)));
    const as: PlantsDoc = {
      ...d, sward: q.sward ?? d.sward, straw: q.straw, flowers: q.flowers ?? d.flowers, edge: d.edge && { ...d.edge, leaf: q.edge ?? d.edge.leaf },
      bushes: d.bushes.map((b, i) => { const n = q.bushes[i]; return n ? { ...b, form: n[0], leaf: n[1], bloom: n[2], brush: n[3] ? y.brushes[n[3]] : undefined } : b; }),
      garden: d.garden && { ...d.garden, kinds: d.garden.kinds.map((k) => {
        const [a, b] = k.months ?? [1, 12], blooms = a <= b ? here + 1 >= a && here + 1 <= b : here + 1 >= a || here + 1 <= b;
        return { ...k, bloom: blooms ? k.bloom : null, ...(cold.includes(m) && k.winter === 'twigs' ? { form: 'twigs', leaf: [0.07, 0.054, 0.044] as [number, number, number] } : {}), gone: k.winter === 'gone' && !blooms };
      }) },
    };
    const stood = { kinds: this.kinds, herbs: this.herbs, bedKinds: this.bedKinds, byHand: this.byHand, reach: this.reach, afar: this.afar };
    anew();
    Object.assign(this, { kinds: [], herbs: new Herbarium(), reach: 0, afar: 0 });
    atOnce(this.raise(as));
    const grown = { kinds: this.kinds, herbs: this.herbs, bedKinds: this.bedKinds, byHand: this.byHand, reach: this.reach, afar: this.afar, corners: this.herbs.texture(), dry: q.straw > 0.6 };
    const leaves = sprays();
    Object.assign(this, stood); // the old ones stand until the new ones' leaves are painted
    await leaves.ready;
    const old = this.close.mesh.material as THREE.Material, was = this.corners;
    Object.assign(this, grown);
    this.plots.clear(); this.distant.clear(); this.waiting.length = 0;
    const leafy = this.material(this.sky, leaves);
    for (const b of [this.close, this.far, this.tall, this.yonder]) b.mesh.material = leafy;
    this.there.at.x = 1e9;
    old.dispose(); was.dispose();
    const t = this.shared.table;
    (t.image.data as unknown as Float32Array).set(swardTable(as).image.data as unknown as Float32Array);
    t.needsUpdate = true;
    this.terrain.grown(as.sward);
  }

  private *kind(form: string, seed: number, leaf: readonly [number, number, number], extra: readonly [number, number, number] | null,
    o: { per: Record<string, number>; h: readonly [number, number]; wide?: number; wet?: readonly [number, number] | null; fed?: readonly [number, number] | null; salt?: readonly [number, number] | null; slope?: number; drift?: number; reach: number; clear?: number; closed?: boolean; flow?: readonly [number, number]; box?: readonly number[]; face?: Face; latin?: string }, b?: Bloom, own?: { doc: BrushDoc; cells: number[] }, given = false): Generator<void, void> {
    const per = new Float32Array(17);
    for (const k of Object.keys(o.per)) per[+k] = o.per[k];
    if (form === 'bracken') { const k = Math.min(1, 1.05 / Math.max(...per, 1e-6)); per.forEach((v, c) => { per[c] = v * k; }); } // (so many roots to a square metre that one frond can still be told from the next; a third more are a hedge)
    const most = per.reduce((s, v) => Math.max(s, v), 0);
    if (!most && !given) return;
    const open = Math.max(...[SOIL, GRASS, 6, GRAVEL, SCRUB].map((c) => per[c])), mat = MATS.includes(form);
    const afar = !given && o.wide && !o.wet && !o.salt && !mat && o.h[1] >= 0.9 && open > 0.25 * most ? Math.max(o.reach, Math.min(form === 'bracken' ? 480 : 1300, 700 * o.h[1])) : o.reach; // (a sea of fern is all tops from there on, and the ground wears its green)
    const plants = [];
    for (const grow of growPlants(form, seed, leaf, extra, b, o.h, own, o.box, o.face, o.latin)) {
      const v = grow();
      v.plant.clings ||= MATS.includes(form);
      plants.push(this.herbs.add(v.plant, v.radius, v.tall));
      yield;
    }
    this.kinds.push({ form, leaf, afar, plants, per, most, h: o.h, wide: o.wide ?? 1, bush: !!o.wide, wet: o.wet ?? null, fed: o.fed ?? null, salt: o.salt ?? null, slope: Math.tan(((o.slope ?? 38) * Math.PI) / 180),
      drift: o.drift ?? 0, flow: o.flow ?? [0, 99], reach: o.reach, clear: o.clear ?? CLEAR, dry: DRY.includes(form), mat: ['heather', 'dwarf', 'cushion'].includes(form), closed: !!o.closed, seen: !given && !!o.wide && o.h[1] > 0.6 && !UNSEEN.includes(form), seed: haunt(form, this.kinds.filter((k) => k.form === form).length), drawn: 0 });
    this.reach = Math.max(this.reach, o.reach);
    this.afar = Math.max(this.afar, afar);
  }

  /** How tall something may stand here: below the knee for ten metres in front of a viewpoint, or below the line of sight where the ground falls away. */
  private most(x: number, y: number, z: number, half: number): number {
    let most = 1e9;
    for (const [sx, sz, eye, yaw] of this.stands) {
      const dx = x - sx, dz = z - sz, c = Math.hypot(dx, dz), d = Math.max(0, c - half);
      const falls = Math.min(1, Math.max(0, (eye - 1.65 - y) / Math.max(d, 1) / 0.15));
      if (d > 24 + 26 * falls) continue;
      const off = yaw === null || d < 2.5 ? 0 : Math.abs(((((Math.atan2(dx, -dz) * 180) / Math.PI - yaw + 540) % 360) + 360) % 360 - 180);
      if (off < 50) most = Math.min(most, Math.max(eye - Math.max(1.1, 0.42 * c) - y, 0.55 + Math.max(0, d - 10) * (0.5 - 0.4 * falls)));
    }
    return most;
  }

  /** Brush of green country keeps to ground of its own, some fifty paces wide: here the heather, there the bracken, and little of one in the other. As much of each in all. */
  private holds(k: number, x: number, z: number, c: number): number {
    const own = (K: Kind) => (0.12 + drifts(x / 47, z / 47, K.seed + 9) + 0.3 * drifts(x / 11, z / 11, K.seed + 10)) ** 6;
    // (what a laser would have met stands only where it did, so it keeps little ground from the others: that would be left as a lawn)
    let all = 0, n = 0, many = 0;
    for (const K of this.kinds) if (K.bush && !K.dry && !K.wet && !K.fed && !K.salt && K.per[c] > 0.12 * K.most) { const w = this.scanned && K.seen ? 0.2 : 1; all += own(K) * w; n += w; many++; }
    return many < 2 ? 1 : Math.min(2.6, (own(this.kinds[k]) / all) * n);
  }

  /** How tall a bush may be here before it hides what a photo shows behind it, metres. */
  private under(x: number, z: number): number {
    let most = 9;
    for (const o of this.tops) {
      const i = Math.floor((x - o.x) / o.cell), j = Math.floor((z - o.z) / o.cell), v = i < 0 || j < 0 || i >= o.n || j >= o.n ? 255 : o.on[j * o.n + i];
      if (v < 255) most = Math.min(most, v / 20);
    }
    return most;
  }
  /** The vines of the map's vineyards in one sown square, as rows of `planted`: along the rows of their parcel, one or two in thirty died. */
  private vineyard(x0: number, z0: number): number[][] {
    const { kind, apart, along, edge, parcels, box } = this.vines!, g = this.ground, out: number[][] = [];
    parcels.forEach(({ p, way: [a, b], tone }, n) => {
      const [w, e, s, t] = box[n];
      if (x0 > e || x0 + PLOT < w || z0 > t || z0 + PLOT < s) return;
      // (the square's middle in rows and steps along them, and as far round it as its corners are)
      const u0 = (x0 + PLOT / 2) * a + (z0 + PLOT / 2) * b, v0 = (z0 + PLOT / 2) * a - (x0 + PLOT / 2) * b, far = PLOT * 0.71;
      const stands = (x: number, z: number): boolean => {
        let within = false, near = 1e9;
        for (const q of p) for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) {
          const px = q[j], pz = q[j + 1], dx = q[i] - px, dz = q[i + 1] - pz;
          if (pz > z !== q[i + 1] > z && x < px + (dx * (z - pz)) / dz) within = !within;
          const k = Math.min(1, Math.max(0, ((x - px) * dx + (z - pz) * dz) / (dx * dx + dz * dz || 1)));
          near = Math.min(near, Math.hypot(px + dx * k - x, pz + dz * k - z));
        }
        if (!within || near < edge || ![SOIL, GRASS, SCRUB].includes(g.classAt(x, z)) || g.built(x, z) || g.nearWater(x, z) < 0.5 || Math.hypot(g.height(x + 1, z) - g.height(x - 1, z), g.height(x, z + 1) - g.height(x, z - 1)) > 2.2 /* (a terrace's wall) */) return false;
        // (there is a clearing before whoever stands there to look)
        return !this.stands.some(([sx, sz, , yaw]) => { const f = Math.hypot(x - sx, z - sz), y = ((yaw ?? 0) * Math.PI) / 180; return f < 4.5 || (f < 12 && (x - sx) * Math.sin(y) - (z - sz) * Math.cos(y) > 0.75 * f); });
      };
      const here = (x: number, z: number): boolean => x >= x0 && x < x0 + PLOT && z >= z0 && z < z0 + PLOT, [low, high] = this.kinds[this.bedKinds[kind]].h;
      const whole = this.kinds[this.bedKinds[kind]].form === 'trellis' ? along * 0.47 : 0;
      for (let v = Math.ceil((v0 - far) / apart); v * apart < v0 + far; v++) for (let u = Math.ceil((u0 - far) / along); u * along < u0 + far; u++) {
        const r = mulberry(Math.imul(u, 73856093) ^ Math.imul(v, 19349663) ^ Math.imul(n + 1, 83492791)), loose = whole ? 0 : 1; // (a row in one piece stands end to end with the next)
        const c = u * along + (r() - 0.5) * 0.16 * loose, e = v * apart + (r() - 0.5) * 0.08 * loose, x = c * a - e * b, z = c * b + e * a;
        if (!here(x, z) || r() < 0.045 * loose || !stands(x, z) || (whole && !(stands(x - a * whole, z - b * whole) && stands(x + a * whole, z + b * whole)))) continue;
        out.push([kind, x, z, low + (high - low) * r(), Math.atan2(b, a) + (r() < 0.5 ? Math.PI : 0), 0.96 + 0.08 * r(), (0.5 + 0.5 * tone) * (0.93 + 0.14 * r()), -1e9]);
      }
    });
    return out;
  }

  /** Sow one square of ground: a list for each kind, the same whenever it is asked for. `wide`: only those that are seen from beyond the reach of the others. */
  private sow(i: number, j: number, wide = false): Float32Array[] {
    const near = this.within(i, j), g: Soil = near ? this.ground : this.afield, x0 = this.ground.x0 + i * PLOT, z0 = this.ground.z0 + j * PLOT, out: number[][] = this.kinds.map(() => []);
    /** the last step before the ground breaks off: brush grows right up to it and leans over */
    const rim = (x: number, z: number) => {
      const y = g.height(x, z), gx = g.height(x + 0.5, z) - g.height(x - 0.5, z), gz = g.height(x, z + 0.5) - g.height(x, z - 0.5), s = Math.hypot(gx, gz) || 1, up = (d: number) => g.height(x + (gx / s) * d, z + (gz / s) * d) - y;
      return up(0.6) < 0.3 && up(1.4) - up(0.6) < 0.2;
    };
    /** the raw face of a bank that a river has cut: steep, and level ground not far above it. It slides away too often for a bush to take hold */
    const raw = (x: number, z: number) => {
      const gx = g.height(x + 0.5, z) - g.height(x - 0.5, z), gz = g.height(x, z + 0.5) - g.height(x, z - 0.5), s = Math.hypot(gx, gz);
      return s > 0.75 && [3, 6, 9].some((d) => g.slope(x + (gx / s) * d, z + (gz / s) * d) < 0.35);
    };
    /** does the ground break off within a step of here? what has fallen lies flat, and none of it out over the edge of a bank */
    const breaks = (x: number, z: number) => [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].some(([u, v]) => Math.abs(g.height(x + u, z + v) - g.height(x, z)) > 0.35);
    /** broad: how wide it is known to stand, metres; 0 if nobody knows. shown: a photo has it there, so it hides nothing the photo does not */
    const put = (k: number, x: number, z: number, h: number, r: () => number, broad = 0, shown = false) => {
      const K = this.kinds[k], c = g.classAt(x, z), spin = r() * 6.283, turn = r();
      if (K.form === 'litter' && breaks(x, z)) return;
      if (c < 0 || (g.slope(x, z) > (broad ? 2.6 : K.slope) && !(K.bush && rim(x, z)))) return; // what was measured stands there, however steep
      if (K.bush && !shown && raw(x, z) && !rim(x, z)) return;
      if (K.bush && !shown && !K.wet && !K.salt && K.form !== 'mangrove' && g.salted(x, z)) return;
      const gale = shown || broad || K.form === 'litter' ? 0 : g.blown(x, z); // the wind off the sea keeps it low, and it spreads instead
      h *= 1 - (K.bush ? 0.64 : 0.74) * gale;
      const top = shown ? 9 : this.under(x, z);
      if (h > top) { if (top < 0.6 * Math.min(h, K.h[0]) || top < 0.15) return; h = top; }
      // of the ways this form was grown, one that is as broad for its height
      const as = broad / 2 / h, ways = K.plants, wide = (w: number) => this.herbs.plants[w].radius;
      const miss = (v: number, i: number) => (as ? Math.abs(Math.log(wide(v) / as)) : 0) + (this.herbs.plants[v].tall ? 0.8 * Math.abs(Math.log(h / this.herbs.plants[v].tall)) : 0) + ((turn * (i * 7 + 3)) % 1) * (as ? 0.15 : 0.45);
      const mast = (v: number) => this.herbs.plants[v].mast, y = g.height(x, z), low = shown ? 1e9 : this.most(x, y, z, h * 0.5);
      const free = ways.filter((v) => mast(v) < 1.2 || (turn < 0.45 && h * mast(v) < low)); // (few are in flower, and none right in front of the view)
      const w = (free.length ? free : ways).map((v, i) => [miss(v, i), v]).reduce((a, b) => (b[0] < a[0] ? b : a))[1];
      const by = as ? Math.min(1.35, Math.max(0.85, as / wide(w))) : K.wide * (0.88 + r() * 0.3) * (1 + (K.bush ? 0.45 : 0.25) * gale);
      if (Math.hypot(x, z) < K.clear + (h > 0.4 && K.form !== 'thistle' ? h * wide(w) * by * 0.9 : 0)) return;
      // a verge is cut back before it hangs over the road
      if (h > 0.5 && !shown) for (let q = 0; q < 8; q++) { const a = q * 0.785, l = Math.max(0.5, h * wide(w) * by * 0.8); if (g.classAt(x + Math.cos(a) * l, z + Math.sin(a) * l) === ASPHALT) return; }
      if (h > 0.5 && !shown) {
        const most = this.most(x, y, z, h * wide(w) * by);
        if (h > most * (BULKY.includes(K.form) ? 1.3 : 2.4)) return;
        h = Math.min(h, most);
      }
      out[k].push(x, y + (K.form === 'litter' ? 0.035 : K.bush && h > 0.35 ? -Math.min(0.20, 0.04 + 0.11 * h) : -0.02 * h), z, h, spin, by, 0.86 + r() * 0.28, w, g.height(x + 0.5, z) - g.height(x - 0.5, z), g.height(x, z + 0.5) - g.height(x, z - 0.5));
      // what it has dropped lies under it, and trails off to the side that the wind blows to
      const lost = this.kinds.findIndex((q) => q.form === 'duff');
      if (lost < 0 || !K.bush || !K.dry || h < 0.3 || gale > 0.12 || [GRASS, FOREST].includes(c)) return;
      const own = mulberry(Math.round(x * 100) * 7919 + Math.round(z * 100));
      for (let n = 0; n < 2; n++) {
        const L = this.kinds[lost], size = Math.min(1.5, h * wide(w) * by * (1.5 - 0.5 * n)), off = h * wide(w) * by * n * (0.8 + own() * 0.5), a = 0.6 + (own() - 0.5) * 0.9, u = x + Math.cos(a) * off, v = z + Math.sin(a) * off;
        if (breaks(u, v)) continue;
        out[lost].push(u, g.height(u, v) + 0.012, v, size, own() * 6.283, 1, 0.95 + own() * 0.45, L.plants[Math.floor(own() * L.plants.length)], g.height(u + 0.5, v) - g.height(u - 0.5, v), g.height(u, v + 0.5) - g.height(u, v - 0.5));
      }
    };
    const kept = (x: number, z: number) => [[5, 0], [-5, 0], [0, 5], [0, -5], [3.5, 3.5], [-3.5, 3.5], [3.5, -3.5], [-3.5, -3.5]].some(([a, b]) => g.classAt(x + a, z + b) === MOWN);
    const stones = (c: number) => c === GRAVEL || c === BED;
    const stony = (x: number, z: number) => [[4, 0], [-4, 0], [0, 4], [0, -4], [0, 0]].some(([a, b]) => g.classAt(x + a, z + b) === GRAVEL);
    // the strip between a paved walk and the water is the foot of a wall, and what roots there is weeded out
    const walled = (x: number, z: number) => AROUND8.some(([a, b]) => PAVED.includes(g.classAt(x + a * 3, z + b * 3)) || PAVED.includes(g.classAt(x + a * 5.5, z + b * 5.5)));
    this.kinds.forEach((K, k) => {
      if (wide && K.afar <= this.reach) return;
      const r = mulberry((i * 73856093) ^ (j * 19349663) ^ (K.seed * 83492791));
      const known = near && this.scanned && K.seen; // the laser would have met a tall one, so what it has not met is knee high
      if ((known && K.wet) || (K.salt && !near)) return;
      // (what the wind off the sea has cut stands bush against bush, up to the worn edge: the lower, the more of them)
      const heath = near && K.bush && !K.wet && !K.fed && !K.salt && g.wind?.scrub ? 3 : 1, n = K.most * PLOT * PLOT * (K.closed ? 3.4 : K.drift ? 2.4 : 1.6) * heath, m = Math.floor(n) + (r() < n % 1 ? 1 : 0);
      for (let q = 0; q < m; q++) {
        const x = x0 + r() * PLOT, z = z0 + r() * PLOT, a = r(), s = r(), c = g.classAt(x, z);
        const short = known && (this.sparse === 1 || c !== FOREST), cut = heath > 1 ? g.blown(x, z) : 0; // (from space nobody sees under a wood)
        if (short && cut < 0.12 && this.sparse < 1 && ((a * 977) % 1) > this.sparse) continue;
        const gale = K.bush ? g.blown(x, z) : 0, per = c < 0 ? 0 : gale && g.wind!.scrub && (c === GRASS || c === SOIL) ? Math.max(K.per[c], K.per[SCRUB] * Math.min(1, 1.5 * gale)) : K.per[c];
        if (c < 0 || !per || g.built(x, z) || (c === SAND && !K.salt && g.beach(x, z)) || (K.bush && g.mark(x, z) === OPEN) || (short && g.mark(x, z) > 0)) continue;
        if (K.salt) { const up = this.ground.shore(x, z); if (up < K.salt[0] || up > K.salt[1]) continue; }
        const w = K.wet ? g.nearWater(x, z) : 0;
        if (K.form === 'reed' && stony(x, z)) continue; // they need mud
        if ((K.form === 'reed' || K.form === 'sedge') && w < K.wet![1] && walled(x, z)) continue;
        if (K.form === 'reed' && (s * 7.3) % 1 < 0.7 && kept(x, z)) continue; // and where a lawn is mown down to the water most of them are cut with it
        if (K.wet ? w < K.wet[0] || w > K.wet[1] || (K.flow[1] < 99 && (g.runs(x, z) > K.flow[1] || g.runs(x, z) < K.flow[0])) : false) continue;
        const d = drifts(x / (K.drift ? 8 : 13), z / (K.drift ? 8 : 13), K.seed), t = Math.min(1, Math.max(0, (d - 0.5) / 0.22));
        const held = K.bush && !K.dry && !K.wet && !K.fed && !K.salt ? this.holds(k, x, z, c) : 1;
        const like = K.closed ? stand(x, z, K.seed) : K.drift ? (1 - K.drift) * 0.4 + t * t * (3 - 2 * t) * K.drift * fields(x, z, K.seed) : K.form === 'litter' ? 0.5 + d : K.dry ? (0.45 + 1.2 * t) * (0.25 + 1.05 * Math.min(1, Math.max(0, (drifts(x / 34, z / 34, 977) - 0.28) / 0.3))) : 0.10 + 1.5 * (K.form === 'bracken' ? Math.max(t, Math.min(1, Math.max(0, (held - 0.75) / 0.6))) : t); // (bracken spreads by its roots, and is closed wherever it holds the ground; brush of dry country keeps its distance from its like, and is everywhere, but for the bare pans that all its kinds leave open)
        // young willow comes in as the bar settles; brush stands thickest where the picture from above is darkest
        const more = K.fed ? Math.min(1, Math.max(0, (g.feed(x, z) - K.fed[0]) / (K.fed[1] - K.fed[0]))) ** 0.7 * (K.per[c] === K.most ? 1 : 0.6) : c === GRAVEL && K.bush && !K.wet ? Math.min(1, Math.max(0, (g.feed(x, z) - 0.7) * 3)) : K.seen || MATS.includes(K.form) ? g.shade(x, z) : K.form === 'twigs' || K.form === 'stems' ? 0.35 + 1.5 * Math.exp(-w / 12) : 1; // by a shore the wind keeps the snow thin
        // what stands close with its like keeps off the stones a flood turns over, and gets sparser and lower over the last paces before them
        const open = K.closed ? (c === GRAVEL ? 1 : [1.3, 2.8, 4.5].reduce((t, l) => t + AROUND8.reduce((n, [u, v]) => n + (stones(g.classAt(x + u * l, z + v * l)) ? 1 : 0), 0) / 12, 0)) : 0;
        if (a * K.most * heath > per * (like + (1 - like) * Math.min(0.8, cut * 2)) * more * held * Math.max(0, 1 - open) ** 1.6 * (1 + (heath > 1 ? 4.5 : 1.5) * gale) * (K.dry ? 1 - 0.95 * g.green(x, z) : 1)) continue;
        if (!K.wet && g.nearWater(x, z) < 0.6) continue; // (asked last, for it is the dearest question)
        const kin = ['sage', 'rabbitbrush', 'saltbush', 'creosote', 'hedgehog', 'pricklypear'].includes(K.form); // brush of dry country comes up in the lee of its elders: a big one, a few of half its size against it, and then bare ground
        if (kin && ((a * 6151) % 1) < 0.45) continue;
        const colony = K.form === 'fireweed'; // it spreads by its roots: where there is one there are two dozen, and then none for a long way
        if (colony && ((a * 6151) % 1) < 0.94) continue;
        const tall = short ? (K.dry ? 0.32 + 0.48 * s : 0.2 + 0.24 * s) : // (a laser goes through a sagebrush more often than not)
          (K.h[0] + (K.h[1] - K.h[0]) * Math.min(1, s * s * 0.65 + Math.max(0, d - 0.2) * 0.5)) * (K.fed && c === GRAVEL ? 0.16 + 0.6 * more ** 3 : K.closed ? (0.55 + 0.45 * Math.min(1, like)) * (1 - 0.5 * Math.min(1, open)) : 1); // (on bare stones they are this year's seedlings)
        put(k, x, z, tall, r);
        for (let v = colony ? 14 + Math.floor(((s * 7919) % 1) * 20) : 0, wide = 0.55 + v * 0.045; v > 0; v--) {
          const way = r() * 6.283, off = wide * Math.sqrt(r()), u = x + Math.sin(way) * off * 1.4, y = z + Math.cos(way) * off;
          if (g.classAt(u, y) === c && !g.built(u, y) && !g.mark(u, y)) put(k, u, y, tall * (1.08 - 0.45 * (off / wide) ** 2 - 0.15 * r()), r);
        }
        for (let v = kin ? Math.floor(((s * 7919) % 1) ** 1.5 * 4.6) : 0; v > 0; v--) {
          const way = r() * 6.283, off = tall * (0.45 + 0.75 * r()) + 0.12, u = x + Math.sin(way) * off, y = z + Math.cos(way) * off;
          if (g.classAt(u, y) === c && !g.built(u, y) && !g.mark(u, y)) put(k, u, y, Math.max(0.16, tall * (0.22 + 0.48 * r())), r);
        }
      }
    });
    // something in flower a few steps before whoever stands to look, a little off the middle, where such a thing would grow
    const blooms = this.dry ? [] : this.kinds.flatMap((K, k) => (K.drift === 1 && K.form !== 'cushion' ? [k] : [])).sort((a, b) => this.kinds[b].h[1] - this.kinds[a].h[1]);
    this.stands.forEach(([sx, sz, , yaw], n) => {
      const r = mulberry(977 + n * 131);
      for (let q = 0; q < 7 && blooms.length; q++) {
        const way = (((yaw ?? 0) + (q % 2 ? 1 : -1) * (7 + r() * 13)) * Math.PI) / 180, d = 1.9 + r() * 1.5, x = sx + Math.sin(way) * d, z = sz - Math.cos(way) * d, c = g.classAt(x, z), t = r();
        if (Math.floor((x - this.ground.x0) / PLOT) !== i || Math.floor((z - this.ground.z0) / PLOT) !== j || c < 0 || g.built(x, z) || g.nearWater(x, z) < 0.6) continue;
        const k = blooms.find((v) => this.kinds[v].per[c] && !this.kinds[v].wet);
        if (k !== undefined) put(k, x, z, this.kinds[k].h[0] + (this.kinds[k].h[1] - this.kinds[k].h[0]) * (0.4 + 0.5 * t), r);
      }
    });
    /** the species whose height this is, on the ground it likes; `lush`: and that much greener than most here, where a photo has it so */
    const which = (v: number, c: number, x: number, z: number, roll: number, lush?: number): number => {
      const water = g.nearWater(x, z), green = g.green(x, z);
      const much = this.kinds.map((K, k) => !K.seen || K.salt || (c === BED && !K.per[c]) || (K.wet && (water < K.wet[0] || water > K.wet[1] * (2.5 + 5 * green))) ? 0
        : (K.per[c] + 0.004) * (K.wet ? 3 : 1) * (K.dry ? 1 - 0.97 * green : K.wet || K.fed ? 1 : 0.15 + this.holds(k, x, z, c)) * Math.exp(-9 * Math.max(0, v - K.h[1]) ** 2));
      if (lush !== undefined) {
        const own = this.kinds.map((K) => Math.log(K.leaf[1] / Math.sqrt(K.leaf[0] * K.leaf[2]))), most = own[much.indexOf(Math.max(...much))];
        own.forEach((q, k) => { much[k] *= 0.02 + Math.exp(-(((q - most - lush) / 0.12) ** 2)); });
      }
      let s = roll * much.reduce((a, b) => a + b, 0), pick = -1;
      much.forEach((w, k) => { if (pick < 0 && w && (s -= w) <= 0) pick = k; });
      return pick;
    };
    // what people planted stands where they put it
    const plant = ([n, x, z, h, spin, by, light, soil]: ArrayLike<number> & Iterable<number>): void => {
      const told = soil > -1e8, k = this.bedKinds[n];
      if (k < 0) return; // cut down, or not up yet
      const ways = this.kinds[k].plants, tall = (v: number) => Math.abs(Math.log(h / (this.herbs.plants[v].tall || h)));
      const near = Math.min(...ways.map(tall)), fit = ways.filter((v) => tall(v) < near + 0.05);
      const slope = told ? [0, 0] : [g.height(x + 0.5, z) - g.height(x - 0.5, z), g.height(x, z + 0.5) - g.height(x, z - 0.5)]; // the soil of a raised bed is raked level
      out[k].push(x, (told ? soil : g.height(x, z)) - 0.02 * h, z, h, spin, by, light, fit[Math.floor(Math.abs(spin) * 97) % fit.length], slope[0], slope[1]);
    };
    for (const q of this.beds.get(named(i, j)) ?? []) plant(this.planted.subarray(q, q + 8));
    if (this.vines) for (const one of this.vineyard(x0, z0)) plant(one);
    // and between it, wherever a bed is dug, lies chipped wood
    const mulch = near ? this.kinds.findIndex((K) => K.form === 'chips') : -1;
    if (mulch >= 0) {
      const r = mulberry((i * 73856093) ^ (j * 19349663) ^ 1819), K = this.kinds[mulch], n = Math.round(PLOT / 0.56);
      for (let v = 0; v < n * n; v++) {
        const x = x0 + ((v % n) + r()) * (PLOT / n), z = z0 + (Math.floor(v / n) + r()) * (PLOT / n), spin = r() * 6.283, h = K.h[0] + r() * (K.h[1] - K.h[0]), w = K.plants[v % K.plants.length], t = 0.8 + r() * 0.35;
        if (PAVED.includes(g.classAt(x, z)) || g.mark(x, z) !== DUG || !AROUND8.every(([a, b]) => g.mark(x + a * 1.6, z + b * 1.6) === DUG)) continue; // (the mark goes a stride and a half past the bed itself: garden.clear)
        out[mulch].push(x, g.height(x, z) + 0.012, z, h, spin, 1, t, w, g.height(x + 0.5, z) - g.height(x - 0.5, z), g.height(x, z + 0.5) - g.height(x, z - 0.5));
      }
    }
    for (const q of this.shown) {
      const [, , h, broad, lush] = q;
      let [x, z] = q;
      if (Math.floor((x - this.ground.x0) / PLOT) !== i || Math.floor((z - this.ground.z0) / PLOT) !== j) continue;
      // one that hangs over a drop has its foot in the turf behind the edge
      for (let n = 0; n < 5 && g.slope(x, z) > 1.2; n++) {
        const a = g.height(x + 0.3, z) - g.height(x - 0.3, z), b = g.height(x, z + 0.3) - g.height(x, z - 0.3), l = Math.hypot(a, b) || 1;
        x += (a / l) * 0.2; z += (b / l) * 0.2;
      }
      if (g.classAt(x, z) < 0 || g.built(x, z) || g.nearWater(x, z) < 0.2) continue;
      const r = mulberry(Math.round(x * 100) * 7919 + Math.round(z * 100)), k = which(h, g.classAt(x, z), x, z, r(), lush);
      if (k >= 0) put(k, x, z, Math.min(h, this.kinds[k].h[1] * 1.15), r, broad, true);
    }
    const reed = this.rushes.length ? this.kinds.findIndex((K) => K.form === 'reed') : -1;
    if (reed >= 0) for (const [x, z, h] of this.rushes) {
      if (Math.floor((x - this.ground.x0) / PLOT) === i && Math.floor((z - this.ground.z0) / PLOT) === j) put(reed, x, z, h, mulberry(Math.round(x * 100) * 7919 + Math.round(z * 100)), 0, true);
    }
    for (const [k, x, z, h] of this.byHand) {
      if (Math.floor((x - this.ground.x0) / PLOT) === i && Math.floor((z - this.ground.z0) / PLOT) === j) put(k, x, z, h, mulberry(Math.round(x * 100) * 7919 + Math.round(z * 100)), 0, true);
    }
    if (near && this.scanned) {
      // where the laser met something low, stand a bush that tall
      const r = mulberry((i * 73856093) ^ (j * 19349663) ^ 4242);
      for (let b = 0; b < PLOT; b++) for (let a = 0; a < PLOT; a++) {
        const x = x0 + a + 0.5, z = z0 + b + 0.5, v = g.mark(x, z);
        if (v < 28 || v > 250) continue;
        let top = true;
        for (let q = -1; q <= 1 && top; q++) for (let p = -1; p <= 1; p++) if (p || q) { const w = g.mark(x + p, z + q); if (w <= 250 && (w > v || (w === v && (q > 0 || (q === 0 && p > 0))))) { top = false; break; } }
        if (!top) continue;
        // as wide as the ground round it that stands nearly as high
        let near = 0;
        for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) { const w = g.mark(x + p, z + q); if (w <= 250 && w > v * 0.45) near++; }
        const c = g.classAt(x, z);
        if (c < 0 || g.nearWater(x, z) < 0.2 || c === MOWN && v < 60) continue;
        if (c === ROCK && g.slope(x, z) > 0.9) continue; // (a survey from above smears the turf's edge over the bare face under it, and the smear read as bushes: Étretat's chalk had a row of them)
        const pick = which(v / 100, c, x, z, r());
        const u = x + (r() - 0.5) * 0.7, w = z + (r() - 0.5) * 0.7;
        if (pick >= 0 && g.nearWater(u, w) >= 0.2) put(pick, u, w, Math.min((v / 100) * (1 + r() * 0.2), this.kinds[pick].h[1] * (0.95 + r() * 0.2)), r, 0.45 + 1.13 * Math.sqrt(near));
      }
    }
    return out.map((v) => Float32Array.from(v));
  }

  /** what is too low to be made out in water (mirror.ts) */
  get grass(): THREE.Object3D[] { return this.sward ? [this.sward.group, ...(this.roam?.sward ? [this.roam.sward.group] : [])] : []; }

  /** Every bush that could hide an animal, however small, within r metres of a spot: x, z, how high its top stands in the world, half its width, its own height. */
  thickets(x: number, z: number, r: number): [number, number, number, number, number][] {
    const g = this.ground, out: [number, number, number, number, number][] = [], at = (v: number, o: number) => Math.floor((v - o) / PLOT), side = Math.floor((g.half * 2) / PLOT);
    for (let j = Math.max(0, at(z - r, g.z0)); j <= Math.min(side - 1, at(z + r, g.z0)); j++) for (let i = Math.max(0, at(x - r, g.x0)); i <= Math.min(side - 1, at(x + r, g.x0)); i++) {
      const key = named(i, j), plot = this.plots.get(key) ?? this.sow(i, j);
      this.plots.set(key, plot);
      for (const p of plot) for (let k = 0; k < p.length; k += FACTS) if (p[k + 3] > 0.12) out.push([p[k], p[k + 2], p[k + 1] + p[k + 3] * 0.9, p[k + 3] * p[k + 5] * this.herbs.plants[p[k + 7]].radius * 0.85, p[k + 3]]);
    }
    return out;
  }

  /** What the numbers in the picture say of this corner, and where it stands. */
  private place() {
    const at = attribute('stands', 'vec4') as N, look = attribute('looks', 'vec4') as N, lie = attribute('lies', 'vec2') as N, c = cos(look.x), s = sin(look.x);
    const id = look.z.mul(4).add((attribute('position', 'vec3') as N).x).toVar(), row = floor(id.div(1024)), col = int(id.sub(row.mul(1024)));
    const T = (k: number) => textureLoad(this.corners, ivec2(col, int(row.mul(3).add(k))), int(0)).toVar(), A = T(0), B = T(1), C = T(2);
    const three = (v: N) => vec3(mod(v, 256), mod(floor(v.div(256)), 256), floor(v.div(65536))).div(255), hue = three(B.x);
    const solid = mod(C.w, 2).toVar(), stiff = step(1.5, mod(C.w, 4)).toVar(), clings = step(3.5, mod(C.w, 8)), single = step(15.5, mod(C.w, 32)), mat = step(31.5, mod(C.w, 64)), free = step(63.5, mod(C.w, 128));
    const away = length(this.shared.eye.sub(at.xyz)).toVar(), far = away.div(max1(at.w.min(mix(float(1e3), float(SHORT), stiff)).mul(mat.mul(MAT - 1).add(1)))).mul(mix(float(1), this.strain, clamp(away.sub(NEAR).div(NEAR * 4), 0, 1))), k0 = pow(far.div(WHOLE), -FALL).min(1).toVar();
    const keep = mix(k0, k0.mul(k0.div(0.05).min(1)), solid).max(LEAST).toVar();
    // a spray leaves by shrinking, and those that stay grow to cover for it; what ranks 0 is the body of the thing, and keeps its size
    const grown = pow(keep, -0.33).min(mix(mix(float(6), float(1.25), single), mix(float(2.5), float(1.45), single), solid)).toVar(), size = smoothstep(keep, keep.mul(0.82), B.w.mul(0.985)).mul(mix(float(1), grown, step(0.001, B.w).mul(step(0, B.z)))).toVar(); // wood keeps its length
    // the shell swells out from inside the sprays as they thin
    size.assign(mix(size, smoothstep(SHELL_IN, SHELL_IN * 0.6, keep), step(B.w, -0.5)));
    // grown to twice its size, by that or because the whole bush stands taller than it was drawn, it wears the picture of many, one spray after another
    const meant = floor(C.w.div(128)).div(100), over = mix(float(1), at.w.div(max1(meant)), step(0.01, meant));
    const crowd = step(7.5, mod(C.w, 16)).mul(step(fract(floor(id.div(4)).mul(0.618)).mul(0.45).add(1.2), grown.mul(over)));
    const shade = step(B.w, -1.5).toVar();
    // (far off, where the ground wears its grass's colour or a wood's shade, this one's own would lie round the bush as a pale ring: it draws in under it)
    // (a piece of a row or a hedge has its next at both ends: its shade keeps its length, or there was a gap of light at every joint)
    const joins = clings.mul(solid).mul(oneMinus(mat)), draws = mix(float(1), float(0.62), shade.mul(smoothstep(60, 180, away))).toVar();
    const q = C.xyz.add(A.xyz.sub(C.xyz).mul(size).mul(vec3(mix(draws, float(1), joins), draws, draws))).toVar(), k = at.w.mul(vec3(look.y, 1, look.y));
    const turn = (a: N) => vec3(a.x.mul(c).sub(a.z.mul(s)), a.y, a.x.mul(s).add(a.z.mul(c)));
    const p = turn(q.mul(k)).toVar();
    // A spray seen along its own face is a smear: past a few steps it turns a little toward the eye, so that its leaves can be told apart
    const first = floor(id.div(4)).mul(4), corner = (i: number) => { const v = first.add(i), w = floor(v.div(1024)); return textureLoad(this.corners, ivec2(int(v.sub(w.mul(1024))), int(w.mul(3))), int(0)).xyz; };
    const c0 = corner(0).toVar(), across = turn(corner(1).sub(c0)), along = turn(corner(2).sub(c0)), hub = turn(C.xyz.mul(k)).toVar(), eye = normalize(this.shared.eye.sub(at.xyz).sub(hub)).toVar(), flat = normalize(cross(across, along).add(1e-7)).toVar();
    const faces = dot(flat, eye).toVar(), by = float(0.42).sub(faces.abs()).max(0).mul(smoothstep(2.5, 6, away)).mul(step(0, B.z)).mul(faces.sign()).mul(free).toVar(), hinge = normalize(cross(flat, eye).add(1e-7)).toVar(), arm = p.sub(hub).toVar();
    // nearer than that it goes instead, once it is all but edge on, and those behind it are seen
    arm.mulAssign(mix(float(1), smoothstep(0.08, 0.30, faces.abs()).max(smoothstep(2.5, 6, away)), free.mul(step(7.5, mod(C.w, 16)))));
    p.assign(hub.add(arm.mul(cos(by))).add(cross(hinge, arm).mul(sin(by))).add(hinge.mul(dot(hinge, arm)).mul(oneMinus(cos(by)))));
    // its foot follows the ground, however wide it is
    // its shade lies on the ground, longer on the side away from the sun
    const sun = this.shared.sky.sunDir, cast = sun.xz.div(sun.y.max(0.3)).mul(at.w.mul(-0.42)).mul(smoothstep(0.02, 0.12, sun.y)).mul(oneMinus(joins)).mul(oneMinus(smoothstep(0.6, 0.95, this.shared.sky.cover))).toVar(); // (under a gray sky it lies all round)
    p.x.addAssign(cast.x.mul(shade).mul(step(0, dot(p.xz, cast)))); p.z.addAssign(cast.y.mul(shade).mul(step(0, dot(p.xz, cast))));
    // and its crown stands level on a bank as anywhere: only what creeps lies along the slope
    const whole = step(0, B.z).mul(oneMinus(clings)).toVar(), base = mix(q, C.xyz, whole).toVar(); // (a leaf or a flower goes up or down as one, or it is pulled out of shape)
    const rises = mix(float(1), float(0.12), smoothstep(0.02, 0.30, base.y).mul(oneMinus(clings)).mul(oneMinus(shade)));
    p.y.addAssign(dot(lie, mix(p.xz, turn(base.mul(k)).xz, whole)).clamp(at.w.mul(-0.6).sub(shade.mul(3)), at.w.mul(0.6).add(shade.mul(3))).mul(rises).add(shade.mul(away.div(this.shared.px).mul(1.3).add(0.03).min(at.w.mul(0.22)))));
    // sun and shade fall on a spray as a whole, and not on its every leaf: taken where it is held, a little out from the crown
    const n = turn(three(A.w).mul(2).sub(1)).toVar(), leafy = step(0, B.z), held = turn(C.xyz.mul(k)).add(n.mul(at.w.min(1).mul(0.07)));
    // far off its few large sprays shade each other less than the many did that they stand for, and a field of bushes would be one pale sheet: each keeps its dark foot
    const deep = mix(float(1), smoothstep(0.05, 0.85, q.y).mul(0.8).add(0.2), smoothstep(1.15, 2.6, grown).mul(leafy.add(step(B.w, -0.5)).min(1)).mul(oneMinus(shade)).mul(oneMinus(clings)).mul(oneMinus(single.mul(mat).mul(0.7)))); // (a low tussock's needles all stand near its foot, and one after another went black)
    // (and one that stands for many has some of the light of each: a spray from deep inside, left by itself, was a black patch)
    const own = B.z.abs().sub(step(1.5, B.z.abs()).mul(2)).abs().toVar(), stands = smoothstep(1.2, 2.2, grown).mul(leafy).mul(step(0.001, B.w));
    const tint = mix(vec3(1.05, 1.0, 0.93), vec3(0.96, 1.0, 1.05), mod(look.x.mul(5.3), 1)); // no two of a kind are quite one colour
    return { p, n, at, lit: mix(p, vec3(held.x, held.y.add(p.y.sub(turn(q.mul(k)).y)), held.z).mul(0.7).add(p.mul(0.3)), leafy), h: q.y.mul(oneMinus(stiff)), col: hue.mul(hue).mul(look.w).mul(tint).mul(mix(float(1), deep.mul(0.45).add(0.50), step(B.w, -0.5).mul(oneMinus(shade)))), uv: vec2(mod(B.y, 4096), floor(B.y.div(4096))).div(4095).add(vec2(crowd.mul(BESIDE), 0)), occ: own.max(own.mul(0.35).add(0.52).min(0.75).mul(stands)).mul(deep), whole: step(1.5, B.z.abs()), shade, leafy: mix(step(0, B.z), float(0.14), step(B.w, -0.5).mul(oneMinus(shade))) };
  }

  private material(sky: Sky, leaves = sprays()): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide }), S = this.shared, { sheet, lean, rows } = leaves;
    m.userData.snow = 'twigs';
    const vCol = varyingProperty('vec3', 'vPlantCol') as N, vNor = varyingProperty('vec3', 'vPlantNor') as N, vOcc = varyingProperty('vec3', 'vPlantOcc') as N, vUv = varyingProperty('vec2', 'vPlantUv') as N, vLit = varyingProperty('vec3', 'vPlantLit') as N;
    m.positionNode = Fn(() => {
      const { p, n, at, h, col, uv, occ, whole, shade, leafy, lit } = this.place();
      const blow = length(sky.wind).add(0.01), gust = S.gust(at.xz), sway = h.max(0).pow(1.6).mul(at.w).mul(blow.min(12).mul(0.006));
      const w = sky.wind.div(blow).mul(gust.add(0.15)).mul(sway).add(vec2sin(p, at).mul(sway).mul(0.35));
      const lum = dot(S.ground.colourNode(at.xz), vec3(0.3, 0.6, 0.1));
      vCol.assign(mix(col.mul(mix(float(1), clamp(lum.div(0.11), 0.6, 1.5), 0.3)), S.ground.colourNode(at.xz).mul(mix(float(0.52), float(0.26), smoothstep(60, 180, length(S.eye.sub(at.xyz))))), shade));
      vNor.assign(n);
      vOcc.assign(vec3(occ, leafy, whole));
      vUv.assign(uv.mul(vec2(1, SHEET_ROWS / rows)));
      vLit.assign(at.xyz.add(lit));
      return at.xyz.add(p).add(vec3(w.x, 0, w.y));
    })();
    // deep inside and at the foot of a spray it is nearly black: what little light comes there has gone from leaf to leaf, and each keeps nine tenths of it
    const cave = mix(float(1), mix(float(0.55), float(1), smoothstep(0.07, 0.62, vOcc.x)).mul(mix(float(1), smoothstep(0.07, 0.62, vOcc.x).mul(0.82).add(0.18), step(0.01, vOcc.y))), vOcc.z.mul(step(0.01, vOcc.y)).mul(-0.6).add(1)); // (less so on what is drawn as one skin: that has its dark in its drawing)
    const s = texture(sheet, vUv).bias(-0.7), own = texture(lean, vUv);
    // measured beside photos of bracken, bramble and box, a green leaf drawn in its table's colour comes out greyer than it is, with the blue of the sky in it
    const full = vCol.g.sub(vCol.b).div(vCol.g.max(1e-3)), green = smoothstep(0.56, 0.74, full).mul(oneMinus(smoothstep(0.76, 0.92, full).mul(0.8))).mul(step(vCol.r, vCol.g)).mul(step(0.01, vOcc.y));
    // and leaves in the sun are nearer olive than any table of leaf colours has them: nine tenths as red as they are green in photos of gardens and of dry hills, where ours came out at seven
    const olive = vCol.g.mul(0.74).sub(vCol.r).max(0).mul(0.55).mul(smoothstep(0.2, 0.45, full)).mul(step(0.01, vOcc.y));
    const base = vCol.add(vec3(olive, 0, 0)).mul(mix(vec3(1), vec3(0.97, 1.0, 0.55), green)).mul(pow(s.rgb.mul(2).add(1e-4), vec3(step(1e-4, own.z).mul(0.45).add(1)))).mul(mix(float(0.80), float(1.05), vOcc.x)).mul(cave);
    // a leaf of a library picture turns from its card the way it did when it was made
    const l = own, px = dFdx(positionWorld), py = dFdy(positionWorld), ux = dFdx(vUv), uy = dFdy(vUv), side = sign(ux.x.mul(uy.y).sub(uy.x.mul(ux.y)));
    const right = normalize(px.mul(uy.y).sub(py.mul(ux.y)).mul(side).add(1e-9)), up = normalize(px.mul(uy.x).sub(py.mul(ux.x)).mul(side).add(1e-9)), tilt = l.xy.mul(2).sub(1.004);
    const leaning = normalize(normalize(vNor).add(right.mul(tilt.x).add(up.mul(tilt.y)).mul(sign(dot(cross(right, up), vNor))).mul(1.15).mul(step(1e-4, l.z)))).toVar();
    // many leaves to a dot, and each hides the bright sky from the next: only a near one shines
    const shine = l.z.mul(oneMinus(smoothstep(0.6, 2.5, length(ux).mul(2048)))).toVar();
    const f = thin(sky, S.eye, leaning, vec3(0, 1, 0), base, vOcc.y.mul(vOcc.x.mul(0.6).add(0.4)).mul(vOcc.z.mul(-0.6).add(1)), float(0.5), vOcc.y.mul(0.8), 0.45);
    // a spray is flat, and one seen along its edge would stand there as a green stick
    const along = abs(dot(normalize(cross(px, py).add(1e-12)), normalize(S.eye.sub(positionWorld)))), flat = smoothstep(0.16, 0.42, along.add(s.a.mul(0.08))).max(oneMinus(step(0.01, vOcc.y)));
    m.colorNode = vec4(f.col, s.a.mul(1.2).mul(flat).max(vOcc.z));
    m.alphaTest = 0.4;
    m.normalNode = transformNormalToView(f.normal);
    m.roughnessNode = mix(float(0.85), float(0.42), shine);
    m.specularIntensityNode = mix(mix(float(0.25), float(0.12), green), float(0.9), shine).mul(step(0.01, vOcc.y)).mul(cave); // felted and matt: a plain surface this rough turns white against the sun
    m.metalnessNode = float(0);
    // grey felt has its shine in its colour already
    const deep = mix(float(1), smoothstep(0.05, 0.45, s.g), step(1e-4, own.z)); // (a leaf that lies deep between others in its picture mirrors them, and not the sky)
    const kept = mix(float(1), smoothstep(0, 0.35, l.z).mul(0.85).add(0.15), step(1e-4, l.z)); // (nor does a matt one: a library picture knows how glossy its kind is)
    const wax = smoothstep(0.2, 0.55, vCol.g.sub(vCol.b).div(vCol.g.max(1e-3))).mul(vOcc.y.min(1)).mul(vOcc.x.mul(0.8).add(0.2)).mul(deep).mul(kept).mul(oneMinus(smoothstep(0.74, 0.80, full).mul(0.8))).mul(WAXED); // (a leaf of so full a green, a vine's, is matt)
    m.setupLightingModel = () => new BushLight(sky, through(f.col).mul(vOcc.y).mul(vOcc.z.mul(-0.42).add(0.6)), wax) as never;
    m.aoNode = shaded(vOcc.x, vOcc.y);
    m.receivedShadowPositionNode = vLit;
    // a crown is never dark right through: some sun comes on from leaf to leaf, more where it is open
    m.receivedShadowNode = ((shade: N) => mix(vOcc.x.pow(1.5).mul(clamp(vOcc.y.mul(5), 0, 1)).mul(0.26), float(1), shade).mul(f.sun)) as never;
    m.shadowSide = THREE.DoubleSide;
    return m;
  }

  /** How many times its triangles it may take, where a picture has time to be drawn; and how high that picture is, if not as the window. */
  patience = 1;
  high = 0;
  private lastHigh = 0;

  update(camera: THREE.PerspectiveCamera, force = false): void {
    if (!this.ground) return;
    const high = this.high || innerHeight, budget = BUDGET * this.patience;
    const e = camera.position, tan = Math.tan((camera.fov * Math.PI) / 360);
    this.shared.eye.value.copy(e);
    this.shared.px.value = high / (2 * tan);
    if (!force && this.last.distanceToSquared(e) < 0.16 && Math.abs(this.lastTurn.dot(camera.quaternion)) > 0.99996 && this.lastFov === camera.fov && this.lastHigh === high) {
      if (!this.waiting.length) return;
      this.sown = 0; this.late = false;
      this.look(e, false);
      if (this.behind && !this.late) this.settled++;
      this.behind = this.late;
      return;
    }
    this.lastHigh = high;
    this.last.copy(e);
    this.lastTurn.copy(camera.quaternion);
    this.lastFov = camera.fov;
    camera.updateMatrixWorld();
    this.camera = camera.quaternion;
    this.view.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    this.sward.select(e, this.view);
    this.follow(e, force);
    const zoom = Math.min(1, Math.max(0.12, tan / 0.466)); // a long lens sees far plants large
    if (!this.brink.select(e, this.view, zoom, force)) this.last.x = 1e9; // the rest next frame
    for (let i = 0; i < (force ? 6 : 1); i++) {
      this.stand(e, force);
      const n = this.close.triangles * 2 + this.far.triangles;
      const s = this.strain.value, want = Math.min(14, Math.max(zoom, s * (n / budget) ** 0.9));
      // it settles over a few views, and holds still once it is near enough
      if (Math.abs(want / s - 1) < 0.12 || (n < budget && s === zoom)) break;
      this.strain.value = force ? want : s + (want - s) * 0.5;
      if (!force) { this.last.x = 1e9; break; }
    }
  }

  /** Have what is needed to know the ground about the eye, if that is not the near ring alone. */
  async arrive(e: THREE.Vector3): Promise<void> {
    const g = this.ground;
    if (!g || Math.max(Math.abs(e.x - g.x0 - g.half), Math.abs(e.z - g.z0 - g.half)) < g.half - Math.max(this.afar, 230)) return;
    const known = this.afield.ready;
    await this.afield.open(this.src, e.x, e.z);
    if (!known) this.last.x = this.there.at.x = 1e9;
  }

  /** Beyond the near ring turf and stones go along with the eye. */
  private follow(e: THREE.Vector3, force: boolean): void {
    const g = this.ground;
    if (!this.afield.ready) { if (Math.max(Math.abs(e.x - g.x0 - g.half), Math.abs(e.z - g.z0 - g.half)) > g.half - 230) void this.arrive(e); return; }
    const out = this.roam?.ground ?? this.wander, on = out.follow(e, force);
    if (on && !this.roam) { this.roam = { ground: out, sward: null as never, laid: 0, shown: 0 }; this.roam.sward = this.roaming(); this.group.add(this.roam.sward.group); }
    const R = this.roam;
    if (!R) return;
    if (R.laid !== out.laid) { R.laid = out.laid; R.sward.look(); }
    R.sward.group.visible = on && R.laid > 0;
    if (!R.sward.group.visible) return;
    R.sward.select(e, this.view);
    // the card has each of them to make ready the first time it is drawn: one in every few frames, or the ride halts
    const all = R.sward.tiles.length;
    if (R.shown < all) { R.shown = force ? all : R.shown + 0.25; R.sward.tiles.forEach((t, i) => { if (i >= R.shown) t.mesh.visible = false; }); this.last.x = 1e9; }
  }

  /** Is a square of ground in the near ring, whose every metre is known? */
  private within(a: number, b: number): boolean { const n = Math.floor((this.ground.half * 2) / PLOT); return a >= 0 && b >= 0 && a < n && b < n; }

  /** Hand the graphics card the plants in view, each at the level its size on screen asks for. */
  private stand(e: THREE.Vector3, force: boolean): void {
    const g = this.ground, ci = Math.floor((e.x - g.x0) / PLOT), cj = Math.floor((e.z - g.z0) / PLOT), R = Math.ceil(this.reach / PLOT);
    this.close.n = this.far.n = this.tall.n = 0;
    for (const K of this.kinds) K.drawn = 0;
    this.sown = 0; this.late = false; // (three milliseconds of sowing in a frame at most: a square in a mountain forest takes one or two)
    const round = (R: number, each: (i: number, j: number) => void, from = 0) => { for (let r = from; r <= R; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i += Math.abs(j) === r || r === 0 ? 1 : r * 2) each(i, j); };
    round(R, (i, j) => this.lay(ci + i, cj + j, e, force, 0));
    if (this.afar > this.reach) this.look(e, force);
    if (this.plots.size > 9000) { this.plots.clear(); this.there.at.x = 1e9; }
    if (this.distant.size > 30000) { this.distant.clear(); this.there.at.x = 1e9; }
    if (this.behind && !this.late) this.settled++;
    this.behind = this.late;
    for (const b of [this.close, this.far, this.tall]) b.show();
  }

  /** Brush on a bare slope shows from much further off: looked for by the block, for most of them are out of sight. */
  private look(e: THREE.Vector3, force: boolean): void {
    const T = this.there, c = this.camera!, high = this.shared.px.value, g = this.ground, R = this.reach, wide = PLOT * BLOCK;
    const room = (T.room = Math.max(3, Math.min(30, (e.y - this.afield.height(e.x, e.z)) * 0.04)));
    if (!force && T.at.distanceToSquared(e) < room * room && Math.abs(T.turn.dot(c)) > 0.9997 && Math.abs(high / T.high - 1) < 0.02) { // (three metres, or more of them from high up; or three degrees)
      if (!this.waiting.length) return;
      // the squares that were not sown yet: a few in each frame, and all is laid out anew now and then, not for every few of them
      while (this.waiting.length && this.time()) { const b = this.waiting.pop()!, a = this.waiting.pop()!, key = named(a, b); if (!this.plots.has(key) && !this.distant.has(key)) this.distant.set(key, this.sow(a, b, true)); }
      if (this.waiting.length && ++this.waited < 20) { this.late = true; return; }
    }
    this.waiting.length = this.waited = 0;
    const bi = Math.floor((e.x - g.x0) / wide), bj = Math.floor((e.z - g.z0) / wide), N = Math.ceil(this.afar / wide), late = this.late;
    this.late = false;
    for (let go = 0; go < (force ? 4 : 1); go++) {
      this.yonder.n = 0;
      for (let r = Math.max(0, Math.floor(R / wide) - 1); r <= N; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i += Math.abs(j) === r || r === 0 ? 1 : r * 2) {
        const a = (bi + i) * BLOCK, b = (bj + j) * BLOCK, x = g.x0 + (a + BLOCK / 2) * PLOT, z = g.z0 + (b + BLOCK / 2) * PLOT, d = Math.hypot(x - e.x, z - e.z);
        if (d - wide * 0.71 > this.afar) continue;
        this.ball.center.set(x, this.afield.height(x, z), z);
        this.ball.radius = wide + d * 0.055 + room - 3; // (as far as one may turn before it is done again)
        if (this.view.intersectsSphere(this.ball)) for (let q = 0; q < BLOCK; q++) for (let p = 0; p < BLOCK; p++) this.lay(a + p, b + q, e, force, R);
      }
      const full = this.yonder.n / this.yonder.cap, was = T.thin;
      T.thin = Math.min(8, Math.max(1, T.thin * (full > 0.97 ? 1.5 : full / 0.85)));
      if (Math.abs(T.thin / was - 1) < 0.1) break;
    }
    T.at.copy(e); T.turn.copy(c); T.high = high;
    this.late ||= late;
    this.yonder.show();
  }

  /** May one more square be sown in this frame? The first always may. */
  private time(): boolean {
    if (this.sown && performance.now() - this.sowing > 3) return false;
    if (!this.sown++) this.sowing = performance.now();
    return true;
  }

  /** What stands on one square of ground, if it is in sight and further off than `past`. */
  private lay(a: number, b: number, e: THREE.Vector3, force: boolean, past: number): void {
    const near = this.within(a, b), g = this.ground, x = g.x0 + (a + 0.5) * PLOT, z = g.z0 + (b + 0.5) * PLOT, d = Math.hypot(x - e.x, z - e.z) - PLOT * 0.71;
    if (past ? d <= past || d > this.afar : d > this.reach) return;
    if (!near && !this.afield.ready) { void this.arrive(e); return; }
    const G = near ? g : this.afield, y = G.height(x, z), most = past ? this.afar : this.reach, h = PLOT / 2;
    // (from the air the ground right below is out of reach as well, and sowing it held up every frame of a flight; unless a corner of it stands far higher than its middle)
    if (e.y - y - TALLEST > most && e.y - Math.max(G.height(x - h, z - h), G.height(x + h, z - h), G.height(x - h, z + h), G.height(x + h, z + h)) - TALLEST > most) return;
    this.ball.center.set(x, y + 0.5, z);
    this.ball.radius = PLOT * 0.95 + (past ? d * 0.055 + this.there.room - 3 : 0);
    // what is just out of sight still throws its shadow in
    const seen = d <= 6 || this.view.intersectsSphere(this.ball);
    // and the far maps are kept until the eye has turned by ten degrees
    if (!seen) { if (past) return; this.ball.radius += d * AROUND; if (!this.view.intersectsSphere(this.ball)) return; }
    const key = named(a, b);
    let plot = this.plots.get(key) ?? (past ? this.distant.get(key) : undefined);
    if (!plot) {
      if (!force && this.plots.size > 60 && !this.time()) { this.late = true; if (past) this.waiting.push(a, b); else this.last.x = 1e9; return; } // the rest next frame
      plot = this.sow(a, b, past > 0);
      (past ? this.distant : this.plots).set(key, plot);
    }
    for (let k = 0; k < this.kinds.length; k++) {
      const K = this.kinds[k], p = plot[k];
      if (d > K.afar || (!seen && (K.h[1] * 1.8 < TALL || d + PLOT * 1.5 < PAST))) continue;
      for (let q = 0; q < p.length; q += FACTS) {
        const of = this.herbs.plants[p[q + 7]], L = Math.hypot(p[q] - e.x, p[q + 1] - e.y, p[q + 2] - e.z), h = p[q + 3], far = (L / ((of.stiff ? Math.min(h, SHORT) : h) * (of.mat ? MAT : 1))) * (1 + (this.strain.value - 1) * Math.min(1, Math.max(0, (L - NEAR) / (NEAR * 4)))), out = K.afar * Math.min(1, 0.45 + h * 0.6) * (K.afar > K.reach ? 0.7 + 0.3 * ((p[q + 4] * 3.7) % 1) ** 0.5 : 1); // (one bush here and the next there, or the brush would end along a line)
        if (L > out) continue;
        // the pieces the shader keeps at this distance, which come first
        // what is but a few dots across stands for its neighbours too: some go, and those that stay are broader for it; in a crowd they go first, so that what is near can keep its leaves
        const dots = (h / L) * this.shared.px.value, small = 9 * this.strain.value ** 0.5, share = Math.max((K.mat ? 0.12 : 0.25) / Math.max(1, this.strain.value) ** 0.5, Math.min(1, dots / small)), lot = (p[q + 4] * 7.3) % 1, stays = K.bush || K.closed ? Math.min(1, Math.max(0, ((past ? share / this.there.thin : share) * 1.15 - lot) / 0.15)) : 1;
        if (!stays) continue;
        const P = this.herbs.plants[p[q + 7]], R = P.ranks, keep = kept(far, P.solid), skip = P.solid && keep >= SHELL_IN ? SHELL : 0;
        let a = 0, b = R.length;
        while (a < b) { const m = (a + b) >> 1; if (R[m] * 0.985 <= keep) a = m + 1; else b = m; }
        // (of bracken only the upper fronds: one crown hides the underside of the next)
        const count = P.solid && dots < small && keep < SHELL_IN * 0.6 ? (K.form !== 'bracken' || L < 80 ? CORE : FEW) : Math.max(a, Math.min(FEW, R.length)), now = h * Math.min(1, (out - L) / (out * 0.12)) * (K.bush ? stays * (K.mat ? 1 : Math.min(1.6, share ** -0.3)) : 1);
        if (h > TALL && L > PAST && L < K.reach) this.tall.add(p, q, now, P.first + skip, count - skip);
        if (past) K.drawn += this.yonder.add(p, q, now, P.first + skip, dots < 2.5 ? FEW : count - skip);
        else if (seen) K.drawn += (count > (K.bush && L < 24 ? 48 : 120) ? this.close : this.far).add(p, q, now, P.first + skip, count - skip, K.mat ? Math.min(3, share ** -0.5) : 1); // a mat runs into the next one, and gets no taller
      }
    }
  }

  /** What is being drawn, for checking the budget. */
  stats(): { draws: number; triangles: number; by: Record<string, number> } {
    const by: Record<string, number> = {};
    let draws = 0, triangles = 0;
    const add = (name: string, n: number) => { if (n) { by[name] = Math.round(n); draws++; triangles += n; } };
    if (this.ground) {
      this.sward.tiles.forEach((t, i) => add(`tiles${i}`, t.triangles));
      if (this.roam?.sward.group.visible) this.roam.sward.tiles.forEach((t, i) => add(`tiles${i}, away`, t.triangles));
      add('close', this.close.triangles);
      add('close, in shadow', this.close.triangles);
      add('far', this.far.triangles);
      add('yonder', this.yonder.triangles);
      for (const K of this.kinds) if (K.drawn) by[`(${K.form})`] = K.drawn;
    }
    return { draws, triangles: Math.round(triangles), by };
  }
}

const max1 = (v: N): N => v.max(0.01);
/** A small flutter, out of step from plant to plant. */
const vec2sin = (p: N, at: N): N => vec3(sin(time.mul(3.1).add(at.x.mul(1.7)).add(p.y.mul(2))), sin(time.mul(2.3).add(at.z.mul(1.3)).add(p.x)), 0).xy;
