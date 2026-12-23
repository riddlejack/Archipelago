// Trees. A few specimens of each species that lives here are grown when the world opens (tree-grow.ts), and every tree is
// one of them, turned, stretched and tinted its own way. How a tree is drawn follows how large it looks:
//
//   near and middle   branches and sprays of leaf, looked up in one texture by the vertex shader, so all species at one
//                     level are one draw call. Sprays are in shuffled order: with distance the last ones shrink away while
//                     the rest grow to cover for them, smoothly, so nothing jumps from one level to the next. A twig from the
//                     library has thirteen pictures, one from each side, and wears the one that faces the eye best, on a card
//                     that stands where that picture was taken: so none is ever seen edge on. Those within reach of a hand are
//                     drawn leaf by leaf.
//   far               a card that holds the same tree's colour, openness and the way its leaves face, photographed from
//                     twelve sides when the world opens. It is lit by the same light as the near ones, and takes over from
//                     them through a short dissolve.
//
// Shadows are cast by a thinner copy of the near trees, and by the cards of the far ones turned to face the sun.
import * as THREE from 'three/webgpu';
import { solid } from './casters';
import { alsoSeen, type Also } from './mirror';
import {
  Fn, If, abs, atan, attribute, clamp, cos, cross, dFdx, dFdy, dot, exp, exp2, float, floor, fract, fwidth, int, ivec2, length, log2, max, min, mix, mod,
  normalize, oneMinus, positionGeometry, positionView, positionWorld, pow, renderGroup, screenCoordinate, select, sign, sin, smoothstep, sqrt, step, texture, textureLoad,
  time, transformNormalToView, uniform, uv, varying, vec2, vec3, vec4,
} from './nodes';
import type { Source, WorldDoc } from './load';
import { mulberry, noiseReady, noiseTexture } from './noise';
import { finished } from './slim';
import type { Sky } from './sky';
import { lampLight } from './lamplight';
import { CrownLight, shaded, through as seen } from './leaf-light';
import { CARDS, CELL, CARD_TEXELS, KINDS, LIMBS, LIMB_AT, LRINGS, RINGS, RING_TEXELS, SPECIES, TEXELS, TRUNK_AT, bared, flowering, season, stand, turning, type Species } from './tree-grow';
import { Horizon } from './horizon';
import { aside } from './aside';
import { ROWS, VARS } from './tree-sums';
import { BANK, LEAVES, MIRROR, SIDES_AT, SLICE, WIDE_AT, flowers, kindOf, leafTable, openBank, openBarks, sheetOf, type Pack, type Sheet } from './tree-bank';
import { FOR_FIRST, FOR_SECOND, FOR_THIRD, SunMaps } from './sun-maps';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const WIDE = 1024, FACTS = 10, MANY = 80, HEAD = FACTS * MANY; // the texture of grown wood: a row of facts per species, then the specimens
/** how the texture of grown wood is laid out, for whoever takes it out of here (take.ts, photocopy/grove.py) */
export const GROWN = { cards: CARDS, rings: RINGS, limbs: LIMBS, along: LRINGS, facts: FACTS, head: HEAD, rows: ROWS };
const TILE = 160; // metres of ground looked over at once
const MOST = 330_000; // trees, once the far records are parted
const PER = 1023; // trees along a row of the texture of trees, three texels each
/** sprays, limbs, trunk sides and ring step of each level; then of the two that only cast shadows. The first is for a tree one stands under. */
const LEVELS = [
  { cards: CARDS, limbs: LIMBS, sides: 40, skip: 1, thick: 5 },
  { cards: CARDS, limbs: 170, sides: 16, skip: 2, thick: 4 }, { cards: 2100, limbs: 90, sides: 10, skip: 2, thick: 3 }, { cards: 1500, limbs: 54, sides: 8, skip: 2, thick: 3 }, { cards: 800, limbs: 34, sides: 6, skip: 3, thick: 3 },
  { cards: 440, limbs: 16, sides: 5, skip: 3, thick: 3 }, { cards: 230, limbs: 8, sides: 4, skip: 4, thick: 3 }, { cards: 100, limbs: 6, sides: 4, skip: 4, thick: 3 },
];
/** trees at most at each level, and how much nearer than where it has all its sprays a tree gets the first */
const HOLD = [14, 600, 900, 1500, 3000, 6000, 12000, 24000], UNDER = 3.2;
const CASTS = [{ cards: 460, limbs: 30, sides: 5, skip: 4, thick: 3 }, { cards: 100, limbs: 4, sides: 3, skip: 6, thick: 3 }];
const CAST_SHARE = 0.24;
const FALL = 1.15; // how fast sprays are let go with distance
const BUDGET = 210_000; // sprays drawn near and in the middle, all trees together
const CAST_FAR = 720; // past here the sun's maps hold nothing
const BEHIND = 300; // so far off, a tree behind a ridge throws no shadow over it that one would miss
/** twigs this near (metres, at a usual zoom), and at most this many of them, have every leaf drawn by itself */
const CLOSE = 8, CLOSE_MOST = 750;
/** of the leaves drawn one by one, how many twigs (the nearest) have theirs folded along the midrib: further off a flat leaf, lit as if folded, looks the same */
const FOLDED = 250;
/** the first level's limbs that are as round and as smoothly bent as can be: the stoutest. The rest, no thicker than a finger, are three-sided. */
const STOUT = 170;
/** a recipe's green is a leaf as a photo shows it, held to the light; measured, a leaf gives back about a tenth of green light and less of the rest */
const LEAF = 0.58;
/** the far pictures: eight from the side, four from above, and one's size */
const PHONE = matchMedia('(pointer: coarse)').matches, ROUND = 8, ABOVE = 4, COLS = ROUND + ABOVE, CW = PHONE ? 72 : 144, TALL = PHONE ? 160 : 320, SHORT = PHONE ? 24 : 48, SHEET = PHONE ? 2048 : 8192, TILT = 0.72, SS = 2;

const unpack3 = (v: N): N => { const a = floor(v.div(65536)), r = v.sub(a.mul(65536)), b = floor(r.div(256)); return vec3(a, b, r.sub(b.mul(256))).div(255); };
/** A direction that points up, or level, as two numbers, and back. */
const folded = (n: N): N => { const y = max(n.y, 0); return n.xz.div(abs(n.x).add(abs(n.z)).add(y).max(1e-4)); };
const unfolded = (q: N): N => normalize(vec3(q.x, max(oneMinus(abs(q.x)).sub(abs(q.y)), 0), q.y));
const unpackDir = (v: N): N => unpack3(v).mul(2).sub(1);
/** a turn more than any tree is given says that snow lies under it */
const SNOWED = Math.PI * 2;
/** How much of a part is under snow: what faces up and has the sky over it. */
const snowed = (spin: N, up: N, open: N): N => step(6.2831, spin).mul(smoothstep(0.05, 0.75, up.add(open.sub(0.45).mul(0.9)))).mul(0.92);
const SNOW = vec3(0.74, 0.77, 0.82);
/** What the sun, against the blue of the sky, does to the green of a leaf. */
const SUNNY = vec3(1.16, 1.05, 0.72);
const hue = (tone: N): N => mix(vec3(1.20, 1.04, 0.70), vec3(0.86, 0.98, 1.0), tone);

/** How much of the sky a leaf keeps, by how far out along its twig it is, 0 to 1: a twig's foot is inside the crown, among its neighbours. */
const sheltered = (out: N): N => smoothstep(-0.1, 0.85, out).mul(0.66).add(0.42);

/** Every kind this world knows by number: the shapes of tree-grow.ts, and from BANK on what it has out of the library. */
const kinds: Species[] = [...SPECIES];

interface Batch { mesh: THREE.Mesh[]; ids: THREE.InstancedBufferAttribute; n: number }

export class Trees {
  readonly group = new THREE.Group();
  count = 0;
  /** how many times it has been settled which are drawn, and how */
  chosen = 0;
  /** how many of those times not only because the eye had gone on: it had turned, or it was asked for */
  turns = 0;
  /** milliseconds spent planting, drawing leaves, photographing and standing, for checking */
  took: number[] = [];
  /** how far a middling tree keeps all its leaves, and how far it stays a tree and not a picture of one, metres */
  reach: [number, number] = [48, 100];
  /** 1 for a moving picture. More for a still, which may take its time: that many times the leaves, and trees stay trees further off */
  patience = 1;
  data!: Float32Array; // x y z h  crown(-mirrored) slot seed spin  r g b crowd
  private facing!: Float32Array; // per tree: its species' spray count, its size, how far it stays a tree
  private tiles!: Float32Array; // per square of ground: first tree, end, middle, radius
  private bounds!: Float32Array; // and from where to where it reaches: x, z, x, z, and its highest top
  private tex!: THREE.DataTexture;
  private wood!: THREE.DataTexture;
  private close?: { mesh: THREE.Mesh; ids: THREE.InstancedBufferAttribute }[];
  private can: boolean[] = [];
  /** `?finetrees=all`: every limb round and every leaf in reach folded, for comparing */
  private readonly whole = new URLSearchParams(globalThis.location?.search ?? '').get('finetrees') === 'all';
  /** where the close twigs were last picked from, and how near they had to be */
  private readonly picked = uniform(new THREE.Vector4(0, 0, 0, 0)).setGroup(renderGroup);
  private rooms: { at: number; tall: number }[] = []; // by kind: the first row of texels its far pictures have on their sheet, and how many from foot to top
  private high = 0; // texels of that sheet, foot to top
  private sheet!: Sheet;
  private leaves!: THREE.DataTexture;
  private packs: Pack[] = [];
  private barks!: ReturnType<typeof openBarks>;
  private atlas!: THREE.RenderTarget;
  private present: number[] = [];
  /** the species as they stand this month */
  private sorts: Species[] = kinds;
  /** the season at every 40 m of height, from 4 km under the origin: spring climbs a mountain, and autumn comes down it */
  private when: ReturnType<typeof season>[] = [];
  private readonly levels: Batch[] = [];
  /** how many more twigs each kind has in leaf than it shows now: bare, it is drawn with the limbs it would have in leaf */
  private readonly woody: number[] = [];
  /** thin copies that only throw shadows: of those that reach the sun's first map, its second, and neither (sun-maps.ts) */
  private readonly casts: Batch[][] = [[], [], []];
  private maps: SunMaps | null = null;
  private shape = -1;
  private far!: Batch; // close enough to throw a shadow that shows
  private farther!: Batch;
  private last = new THREE.Vector3(1e9, 0, 0);
  private lastDir = new THREE.Vector3();
  private readonly turnDir = new THREE.Vector3();
  private lastFov = 0;
  private readonly eye = uniform(new THREE.Vector3()).setGroup(renderGroup);
  /** full detail's distance, the picture's distance: today's, after zoom and budget */
  private readonly now = uniform(new THREE.Vector2(24, 150)).setGroup(renderGroup);

  static async load(src: Source, doc: WorldDoc, sky: Sky, renderer: THREE.WebGPURenderer): Promise<Trees> {
    const t = new Trees(), row = new URLSearchParams(globalThis.location?.search ?? '').get('treerow');
    if (!doc.trees && row === null) return t;
    const when = new Date(doc.time.utc);
    t.packs = await openBank(src, doc.trees?.library ?? []);
    t.barks = openBarks(src, doc.trees?.library ?? []);
    kinds.length = KINDS;
    t.packs.forEach((p, i) => (kinds[BANK + i] = kindOf(p.doc, i, flowers(p.doc, 1 + when.getUTCMonth() + when.getUTCDate() / 31, doc.anchor.lat))));
    const rec = row !== null ? specimens(row) : part(read(await src.bin(doc.trees!.file), doc.trees!.count), MOST);
    t.month(doc);
    const at = [performance.now()], lap = () => at.push(performance.now());
    await t.plant(rec); lap();
    await Promise.all([noiseReady(), t.barks.there]); // bark is drawn with both
    t.shoot(renderer); lap();
    t.stand(sky); lap();
    t.took = at.slice(1).map((v, i) => Math.round(v - at[i]));
    if (row !== null) { t.group.add(platform()); t.ground = () => {}; } // they stand on their own floor
    return t;
  }

  // -------------------------------------------------------------------------------------------- the numbers

  /** Leaves by the time of year here. */
  private month(doc: WorldDoc): void {
    const t = new Date(doc.time.utc), day = (t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5, s = season(doc.anchor.lat, doc.anchor.elevation, day);
    this.when = Array.from({ length: 200 }, (_, i) => season(doc.anchor.lat, doc.anchor.elevation + (i - 100) * 40, day));
    if (s.bare > 0.5) this.sorts = kinds.map((sp) => (sp.turns && !sp.bloom ? bared(sp) : sp));
    this.sorts = this.sorts.map((sp) => (sp.id < BANK && flowering(sp.id, doc.anchor.lat, doc.anchor.elevation, day)) || sp); // those of the library carry their own flowers
  }

  /** Set every tree on the ground as it is drawn: what is copied out of the survey's trees was put on a guess at the slope, and hangs over a steep one. */
  ground(height: (x: number, z: number) => number): void {
    const d = this.data, T = this.tiles;
    if (!d || !this.tex) return;
    for (let q = 0; q * 6 < T.length; q++) {
      let most = 0, up = 0;
      for (let i = T[q * 6]; i < T[q * 6 + 1]; i++) {
        const k = i * 12, x = d[k], z = d[k + 2], a = Math.min(0.5, d[k + 3] * 0.012), y = Math.min(height(x - a, z - a), height(x + a, z - a), height(x - a, z + a), height(x + a, z + a)), by = y - d[k + 1];
        if (!Number.isFinite(by)) continue;
        d[k + 1] = y; most = Math.max(most, Math.abs(by)); up = Math.max(up, by);
      }
      T[q * 6 + 5] += most; this.bounds[q * 5 + 4] += up;
    }
    this.tex.needsUpdate = true;
  }

  private async plant(rec: Records): Promise<void> {
    const n = (this.count = rec.n), rows = Math.ceil(n / PER), d = (this.data = new Float32Array(PER * 3 * rows * 4)), f = (this.facing = new Float32Array(n * 3));
    const seen = new Uint8Array(256);
    for (let i = 0; i < n; i++) seen[rec.kind[i]] = 1;
    this.present = kinds.filter((s) => seen[s.id]).map((s) => s.id);
    const slot = new Int32Array(256).fill(0);
    this.present.forEach((k, i) => (slot[k] = i));
    const crowd = crowding(rec), rnd = mulberry(5), usual = [0.050, 0.072, 0.024];
    const { order, starts } = tiles(rec);
    for (let j = 0; j < n; j++) {
      const i = order[j], k = j * 12, sp = this.sorts[rec.kind[i]], s = rec.seed[i], light = 0.76 + 0.52 * rnd(), warm = (rnd() - 0.36) * 0.28, h = rec.h[i] * (0.97 + 0.06 * rnd()), r = rec.r[i], now = this.when[Math.min(199, Math.max(0, Math.round(rec.xyz[i * 3 + 1] / 40) + 100))];
      d[k] = rec.xyz[i * 3]; d[k + 1] = rec.xyz[i * 3 + 1]; d[k + 2] = rec.xyz[i * 3 + 2]; d[k + 3] = h;
      d[k + 4] = rnd() < 0.5 ? -r : r; d[k + 5] = slot[sp.id] * ROWS + (rec.grove[i] ? VARS : 0) + (rec.grove[i] ? 0 : 1) * Math.min(VARS - 1, Math.max(0, Math.floor((crowd[i] * 1.5 + ((s / 255) - 0.5) * 1.1) * VARS))); d[k + 6] = rnd(); d[k + 7] = rnd() * 6.283 + (rec.snow[i] ? SNOWED : 0);
      // half its kind's own green, half what the satellite saw there
      const grey = (sp.leaf[0] + sp.leaf[1] * 2 + sp.leaf[2]) / 4;
      const bare = sp !== kinds[sp.id], gold = now.autumn > 0 && !bare ? turning(kinds[sp.id], rnd()) : null, far = gold ? Math.min(1, now.autumn * (0.5 + 0.9 * rnd())) : 0;
      for (let c = 0; c < 3; c++) d[k + 8 + c] = bare ? sp.leaf[c] * (0.8 + 0.4 * light) * 0.80 : (sp.leaf[c] * 0.80 + grey * 0.20) * LEAF * Math.min(1.5, Math.max(0.65, rec.rgb[i * 3 + c] / usual[c])) ** 0.5 * light * (1 + warm * [1, 0.15, -0.6][c]);
      if (gold) for (let c = 0; c < 3; c++) d[k + 8 + c] += (gold[c] * light * 0.72 - d[k + 8 + c]) * far;
      // up the hill the leaves are down, or not out yet, while they hang here: only the colour says so
      const early = !bare && sp.turns ? now.bare ** 1.5 * (0.5 + 0.5 * rnd()) : 0;
      if (early) for (let c = 0; c < 3; c++) d[k + 8 + c] += ([0.108, 0.096, 0.056][c] * light - d[k + 8 + c]) * early;
      // new leaves are thin and yellow, and no two trees are as far along
      const young = !bare && now.fresh > 0 && sp.turns ? now.fresh * (0.35 + 0.65 * rnd()) : 0;
      if (young) for (let c = 0; c < 3; c++) d[k + 8 + c] *= 1 + young * [1.8, 1.25, 0.1][c];
      d[k + 11] = rec.grove[i] ? 0.8 : crowd[i];
      f[j * 3] = sp.cards; f[j * 3 + 1] = size(h, r); f[j * 3 + 2] = stays(h);
    }
    starts.push(n);
    this.tiles = new Float32Array((starts.length - 1) * 6);
    this.bounds = new Float32Array((starts.length - 1) * 5);
    for (let q = 0; q + 1 < starts.length; q++) {
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let i = starts[q]; i < starts[q + 1]; i++) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], d[i * 12 + c]); hi[c] = Math.max(hi[c], d[i * 12 + c] + (c === 1 ? d[i * 12 + 3] : 0)); }
      this.tiles.set([starts[q], starts[q + 1], (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 8], q * 6);
      this.bounds.set([lo[0] - 8, lo[2] - 8, hi[0] + 8, hi[2] + 8, hi[1] + 1], q * 5);
    }
    this.tex = new THREE.DataTexture(d, PER * 3, rows, THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true;

    this.rooms = this.share();
    this.high = this.rooms.reduce((s, r) => s + r.tall * ROWS, 0);
    const total = HEAD + this.present.length * ROWS * TEXELS, w = new Float32Array(WIDE * Math.ceil(total / WIDE) * 4);
    const drawn = new Set<number>(), packs = this.present.filter((id) => id >= BANK).map((id) => this.packs[id - BANK]);
    for (const id of this.present) if (id < BANK || this.sorts[id] !== kinds[id]) drawn.add(this.sorts[id].cell);
    const { sheet, painted } = sheetOf([...drawn], packs, packs.map((p) => !!this.sorts[BANK + this.packs.indexOf(p)].bloom));
    this.sheet = sheet;
    this.leaves = leafTable(this.sheet);
    await Promise.all(this.present.map(async (id, i) => {
      const sp = this.sorts[id], bare = sp.cell === CELL.bare, pack = id < BANK ? null : this.packs[id - BANK], twig = this.sheet.drawn.get(sp.cell) ?? 0, tile = pack?.doc.tile;
      this.woody[i] = kinds[id].cards / sp.cards;
      w.set([sp.r, sp.h, sp.cards, sp.form === 'palm' ? 1 : 0, ...sp.bark[0], sp.skin, ...sp.bark[1], sp.through, sp.gloss, sp.base, bare ? 1 : 0, stand(sp).wide, ...(sp.bloom ?? sp.twig ?? [0.070, 0.052, 0.036]), 1.1, ...(sp.twig ?? [0.070, 0.052, 0.036]), pack?.units[0]?.n && !bare ? 1 : 0,
        tile ? this.barks.layer.get(tile.file)! : -1, tile ? tile.metres[1] / tile.metres[0] : 1, tile?.depth ?? 0, tile ? pack.doc.flute ?? 0.03 : 0, pack && !bare ? 1 : 0, 0, this.rooms[i].at / this.high, this.rooms[i].tall / this.high,
        ...(pack?.doc.upper ?? [0, 0, 0, 0]), ...(pack?.doc.under ?? [1.18, 1.12, 1.35]), pack?.doc.slim ?? 0.024], i * FACTS * 4);
      const wood = await aside('treeWood', { sp, pack: pack && { doc: pack.doc, raw: pack.raw, at: pack.at }, wear: pack ? this.sheet.packs[packs.indexOf(pack)] : [0, 0], twig, bare, grove: groves(sp) });
      w.set(wood.w, (HEAD + i * ROWS * TEXELS) * 4);
      w[(i * FACTS + 7) * 4 + 1] = wood.girth; // how stout the trunk is, for its folds
      if (wood.out) w[(i * FACTS + 4) * 4 + 3] = wood.out;
    }));
    await painted;
    this.wood = new THREE.DataTexture(w, WIDE, w.length / WIDE / 4, THREE.RGBAFormat, THREE.FloatType);
    this.wood.needsUpdate = true;
  }

  private at(i: N): N { return textureLoad(this.wood, ivec2(i.mod(WIDE), i.div(WIDE)), int(0)); }

  private facts(): { a: N; b: N; c: N } {
    const i = int(attribute('tree', 'float').add(0.5)), col = i.mod(PER).mul(3), row = i.div(PER);
    const at = (k: number) => textureLoad(this.tex, ivec2(col.add(k), row), int(0)).toVar();
    return { a: at(0), b: at(1), c: at(2) };
  }

  // -------------------------------------------------------------------------------------------- parts of a tree

  /** Spray number `num` in its tree's own frame (metres, foot at 0): its middle, half its breadth, half its length and half its depth (the side it has to the light), and what it is like. */
  private spray(slot: N, R: N, H: N, num: N, want: N, there: N): { c: N; u: N; v: N; w: N; n: N; wears: N; slice: N; occ: N; tone: N; sway: N } {
    const o = slot.mul(TEXELS).add(HEAD).add(int(num.add(0.5)).mul(CARD_TEXELS));
    const t0 = this.at(o).toVar(), t1 = this.at(o.add(1)).toVar(), t2 = this.at(o.add(2)).toVar(), scale = pow(H.mul(R).mul(R), 1 / 3);
    const all = this.at(slot.div(ROWS).mul(FACTS)).z;
    const keep = clamp(want.mul(1.06).sub(num).div(want.mul(0.12)), 0, 1), bigger = pow(all.div(min(want, all)), 0.44).mul(keep).mul(scale).mul(clamp(there.mul(1.2).sub(fract(num.mul(0.618034))).mul(5), 0, 1));
    const other = step(MIRROR - 0.5, t1.w), code = t1.w.sub(other.mul(MIRROR)), slice = floor(code.div(SLICE)), k = unpack3(t0.w);
    const face = cross(normalize(t1.xyz.add(vec3(1e-7, 0, 0))), normalize(t2.xyz.add(vec3(0, 1e-7, 0)))), open = unpackDir(t2.w), v = t2.xyz.mul(bigger);
    return { c: vec3(t0.x.mul(R), t0.y.mul(H), t0.z.mul(R)), u: t1.xyz.mul(bigger), v, w: face.mul(length(v)).mul(oneMinus(other.mul(2))), n: normalize(open.add(face.mul(sign(dot(face, open))).mul(0.24))), wears: code.sub(slice.mul(SLICE)), slice, occ: this.airy(slot, k.x), tone: k.y, sway: k.z };
  }

  /** Where on the sheet a point of a picture is: `x` from -1 to 1, `y` from its foot, 0, to 1. `at`: the picture's column and row on the twig's own sheet, `span` its size there. */
  private onSheet(wears: N, at: N, span: N, x: N, y: N): N {
    const { cols, rows } = this.sheet, own = floor(wears.div(4)), wide = cols / 4, home = vec2(own.mod(wide), floor(own.div(wide))).mul(4);
    return home.add(at).add(vec2(x.mul(0.494).add(0.5), oneMinus(y.mul(0.988).add(0.006))).mul(span)).div(vec2(cols, rows));
  }

  /**
   * A corner of a spray, and what the leaf there is like. `to` says which way the eye is (or the sun, or the camera that photographs the
   * tree) from a point in the tree's own frame. A twig has thirteen pictures, each on its own card through the twig's middle:
   * six that hold its stem, turned about it; six that look at it aslant from before; one end on. The one that faces the eye is
   * drawn, from whichever side.
   */
  private leafAt(slot: N, R: N, H: N, want: N, there: N, to: (c: N) => N): { p: N; n: N; u: N; v: N; uv: N; occ: N; tone: N; sway: N; c: N; round: N } {
    const g = positionGeometry, S = this.spray(slot, R, H, g.x, want, there), sided = this.at(slot.div(ROWS).mul(FACTS).add(7)).x.toVar(); // sums, not branches: what a branch works out first is lost to the other
    const along = g.z.mul(0.5).add(0.5), y = mix(along, S.slice.sub(1).add(along).div(5), step(0.5, S.slice)), q4 = S.wears.mod(4);
    const flat = this.onSheet(S.wears, vec2(q4.mod(2), floor(q4.div(2))).mul(2), float(2), g.y, y);
    const U = normalize(S.u.add(vec3(1e-7, 0, 0))), V = normalize(S.v.add(vec3(0, 1e-7, 0))), W = normalize(S.w.add(vec3(0, 0, 1e-7)));
    const d = to(S.c), e0 = vec3(dot(d, U), dot(d, V), dot(d, W)), e = normalize(e0.mul(select(e0.y.lessThan(0), -1, 1))).toVar(), turn = atan(e.x, e.z);
    const end = step(0.924, e.y).toVar(), aslant = step(0.383, e.y).toVar(), a6 = Math.PI / 3, k = floor(turn.div(mix(float(a6 / 2), float(a6), aslant)).add(12.5)).mod(6).toVar();
    const side = mix(k.add(aslant.mul(6)), float(12), end).toVar(), a = k.mul(mix(float(a6 / 2), float(a6), aslant)).toVar(), sn = sin(a).toVar(), cs = cos(a).toVar(), h = aslant.mul(Math.SQRT1_2);
    const right = mix(vec3(cs, 0, sn.negate()), vec3(-1, 0, 0), end).toVar(), up = mix(vec3(sn.mul(h).negate(), mix(float(1), float(Math.SQRT1_2), aslant), cs.mul(h).negate()), vec3(0, 0, 1), end).toVar();
    const row = int(floor(S.wears.div(4)).add(0.5)), box = textureLoad(this.leaves, ivec2(int(side.add(0.5)).add(SIDES_AT), row), int(0)).toVar(), lift = textureLoad(this.leaves, ivec2(WIDE_AT, row), int(0)).x;
    const q = right.mul(box.x.add(g.y.mul(box.z))).add(up.mul(box.y.add(g.z.mul(box.w)))).add(vec3(0, 0, lift));
    const own = this.onSheet(S.wears, vec2(side.mod(4), floor(side.div(4))), float(1), g.y, along);
    const map = (p: N) => S.u.mul(p.x).add(S.v.mul(p.y)).add(S.w.mul(p.z)), way = (p: N) => U.mul(p.x).add(V.mul(p.y)).add(W.mul(p.z));
    return { p: S.c.add(mix(S.u.mul(g.y).add(S.v.mul(g.z)), map(q).mul(2), sided)), n: S.n, u: mix(U, way(right), sided), v: mix(V, way(up), sided), uv: mix(flat, own, sided), occ: S.occ.mul(sheltered(mix(y, q.y.add(0.5), sided))), tone: S.tone, sway: S.sway, c: S.c, round: length(S.v).mul(sided) };
  }

  /**
   * A corner of one leaf of a twig close by, folded along its midrib. The twig's pictures were taken of these very leaves, but each hangs
   * a little its own way here, of its own size and age, so that no two twigs in reach are the same.
   */
  private leafletAt(slot: N, R: N, H: N, num: N, want: N, there: N, seed: N, to: (c: N) => N): ReturnType<Trees['leafAt']> & { light: N; bloom: N } {
    const g = positionGeometry, S = this.spray(slot, R, H, num, want, there), row = int(floor(S.wears.div(4)).add(0.5));
    const t = (k: number) => textureLoad(this.leaves, ivec2(int(g.x.add(0.5)).mul(3).add(k), row), int(0)).toVar(), a = t(0), b = t(1), c = t(2), here = a.w.greaterThan(0).select(1, 0);
    const own = fract(sin(vec4(1, 2, 3, 4).mul(g.x.mul(12.9898).add(num.mul(4.1414)).add(seed.mul(311.7)).add(1.7))).mul(43758.5453)).toVar(), odd = fract(own.mul(91.7)).sub(0.5).toVar();
    const map = (p: N) => S.u.mul(p.x).add(S.v.mul(p.y)).add(S.w.mul(p.z)).mul(2), foot = S.c.sub(S.v).add(map(a.xyz)), grow_ = own.x.mul(0.55).add(0.74).mul(here);
    const x0 = map(b.xyz).toVar(), L = length(x0).add(1e-6).toVar(), x = normalize(x0.div(L).add(odd.xyz.mul(0.55)).sub(vec3(0, 0.10, 0))).toVar(), y0 = map(c.xyz).toVar(), broad = length(y0).add(1e-6).toVar();
    const z0 = normalize(cross(x, y0)).toVar(), z1 = z0.mul(sign(dot(z0, S.w).add(1e-9))).toVar(), bloom = step(0.5, c.w),
      // a leaf turns on its stalk until its face is to the light: up, and out of the crown; a flower or a fruit has no flat side, and is turned to the eye
      over = z1.mul(select(dot(z1, S.n.mul(0.4).add(vec3(S.c.x, 0, S.c.z).div(max(length(S.c.xz), 0.05)).mul(0.75)).add(vec3(0, 0.5, 0))).lessThan(-0.03).and(fract(own.w.mul(7.3)).lessThan(0.93)), -1, 1)), z = normalize(mix(over, to(foot), bloom)).toVar(), y = normalize(cross(z, x).add(z.mul(odd.w.mul(0.7)))).toVar(), up = normalize(cross(x, y)).toVar();
    const l = L.mul(grow_), wide = broad.mul(grow_), flat = oneMinus(bloom), fold = own.y.mul(0.16).add(0.06).mul(flat), curl = own.z.mul(0.16).mul(flat), e = g.y, tip = g.z;
    const p = foot.add(y.mul(wide.mul(e).mul(0.5))).add(x.mul(l.mul(tip))).add(up.mul(wide.mul(fold).mul(abs(e)).sub(l.mul(curl).mul(tip))));
    const n = normalize(up.sub(y.mul(e.mul(fold).mul(2))).add(x.mul(tip.mul(0.2))).add(S.n.mul(0.35)).add(y.mul(e).add(x.mul(tip.mul(2).sub(1))).mul(bloom.mul(0.9)))); // what blooms or is a fruit is round
    const uv_ = this.onSheet(S.wears, vec2(b.w.add(1), 3), float(1), e.mul(select(own.w.greaterThan(0.5), 1, -1)), tip);
    return { p, n, u: y, v: x, uv: uv_, occ: S.occ.mul(sheltered(a.y)), tone: clamp(S.tone.add(odd.x.mul(0.8)), 0, 1), sway: S.sway, c: S.c, round: float(0), light: a.w, bloom };
  }

  /** How open the sky is there. With the leaves down most of it comes in. */
  private airy(slot: N, occ: N): N { return mix(occ, occ.mul(0.4).add(0.6), this.at(slot.div(ROWS).mul(FACTS).add(3)).z); }

  /** 1 where a twig is drawn leaf by leaf. */
  private isClose(slot: N, world: N): N {
    return step(length(world.sub(this.picked.xyz)), this.picked.w).mul(this.at(slot.div(ROWS).mul(FACTS).add(5)).w);
  }

  /** A point on the skin of the trunk or a limb. The trunk is folded, and spreads into its roots at the foot. */
  private barkAt(slot: N, R: N, H: N, there: N = float(1)): { p: N; n: N; way: N; run: N; occ: N; sway: N } {
    const g = positionGeometry, o = slot.mul(TEXELS).add(HEAD).add(int(g.x.add(0.5))), head = slot.div(ROWS).mul(FACTS), look = this.at(head.add(6)).toVar();
    const t0 = this.at(o).toVar(), t1 = this.at(o.add(1)).toVar(), scale = pow(H.mul(R).mul(R), 1 / 3), trunk = step(g.x, LIMB_AT - 0.5).toVar();
    const t = unpackDir(t1.x).toVar(), a = normalize(unpackDir(t1.w)), b = cross(t, a), n = normalize(a.mul(g.y).add(b.mul(g.z))), k = unpack3(t1.y);
    const foot = max(this.at(head.add(7)).y.mul(scale), 0.05), y = max(t0.y.mul(H), 0), q = uv().x.mul(Math.PI * 2), root = exp(y.div(foot.mul(1.8)).negate()), flute = fract(look.w), deep = trunk.mul(flute.mul(root.mul(0.4).add(0.6)).add(root.mul(step(1e-4, look.w)).mul(0.22)));
    let sum: N = float(0), slope: N = float(0);
    for (const [m, w, p, f] of [[0.5, 3, 1.1, 0.10], [0.7, 5, 0.4, -0.07], [0.6, 7, 2.0, 0.05], [0.4, 11, 5.0, 0.06]]) { const c = q.mul(w).add(p).add(y.mul(f).div(foot)); sum = sum.add(cos(c).mul(m)); slope = slope.sub(sin(c).mul(m * w)); }
    // great roots that stand out as plates, as a kapok's: the whole part of the flute, in tenths of the trunk
    const plate = trunk.mul(floor(look.w)).mul(foot).mul(0.1).mul(exp(y.div(foot.mul(2.4)).negate())).div(max(t0.w.mul(scale), 0.01)).toVar(), pq = q.mul(5).add(0.4).add(sin(q.mul(2)).mul(0.5)), pc = max(cos(pq), 0).toVar();
    slope = slope.mul(deep).sub(pow(pc, 5).mul(sin(pq)).mul(cos(q.mul(2)).add(5)).mul(6).mul(plate));
    const swell = sum.mul(deep).add(1).add(pow(pc, 6).mul(plate)), r = t0.w.mul(scale).mul(there), turned = normalize(n.sub(cross(t, n).mul(slope.div(max(swell, 0.4)))));
    return { p: vec3(t0.x.mul(R), t0.y.mul(H).sub(step(g.x, 0.5).mul(foot.mul(1.5))), t0.z.mul(R)).add(n.mul(r.mul(swell))), n: turned, way: t, run: vec3(t1.z.mul(scale), t0.w.mul(scale), mix(trunk.add(1), k.y.mul(255 / 16), step(-0.5, look.x))), occ: this.airy(slot, k.x), sway: k.z };
  }

  /**
   * Bark: rgb its colour, a how far it stands out. `run`: how far along, radius, times the pattern goes round; `y`: share of the tree's height; `round`: where round it, if not by its own corners.
   * A tree from the library wears a photograph of bark; one grown here has its bark made up.
   */
  private barkSkin(slot: N, run: N, y: N, round?: N): N {
    const s = int(slot.add(0.5)).div(ROWS).mul(FACTS), at_ = (k: number) => (round === undefined ? varying(this.at(s.add(k))) : this.at(s.add(k))), upper = at_(8), light = at_(1), dark = at_(2), layer = at_(6).x, twig = at_(5).xyz, slim = at_(9).w;
    const skin = light.w, ang = (round ?? uv().x).mul(run.z), up = run.x, at = vec2(ang, up), gx = dFdx(at), gy = dFdy(at), look = (u: number, v: number) => texture(noiseTexture(), at.mul(vec2(u, v))).grad(gx.mul(vec2(u, v)), gy.mul(vec2(u, v)));
    return Fn(() => {
      const out = vec4(0).toVar();
      If(layer.greaterThan(-0.5), () => {
        // a young limb's bark has not cracked yet
        const c = mix(vec4(0.73, 0.73, 0.73, 0.6), this.tile(at, layer, gx, gy), smoothstep(0.02, 0.11, run.y).mul(0.65).add(0.35)).toVar(), k = pow(clamp(c.a.mul(1.25).sub(0.05), 0, 1), 0.8);
        // broad stains, so that no tile is seen to come again up a trunk
        const stain = look(0.41, 0.13).g.mul(0.55).add(0.72);
        out.assign(vec4(pow(c.rgb, vec3(2.2)).mul(2).mul(this.higher(upper, y, look(0.5, 0.4).g.sub(0.5).mul(0.16), mix(dark.rgb, light.rgb, k.mul(0.65).add(0.35)), k)).mul(stain), c.a));
      }).Else(() => {
        // furrows run up the trunk, broken here and there; plates are as wide as tall; smooth bark is scarred across
        const furrow = look(1, 0.20).g.mul(0.66).add(look(1, 0.42).b.mul(0.34)), plate = look(0.5, 0.5).g.mul(0.6).add(look(1.0, 1.1).b.mul(0.4));
        const rough = smoothstep(0.30, 0.72, mix(furrow, plate, clamp(skin.sub(1), 0, 1)));
        const scar = smoothstep(0.58, 0.70, look(0.25, 1.3).b), foot = smoothstep(0.20, 0.03, y).mul(oneMinus(rough));
        const smooth_ = oneMinus(max(scar, foot.mul(0.8))).mul(look(0.5, 0.3).r.mul(0.35).add(0.80));
        const rings = sin(up.mul(46).add(look(0.5, 0.2).r.mul(3))).mul(0.28).add(0.55).add(look(1, 1).b.sub(0.5).mul(0.7));
        // peeling bark (eucalyptus, big tropical trees): long pale and dark patches, no scars
        const peel = smoothstep(0.34, 0.62, look(0.5, 0.09).g.mul(0.7).add(look(1, 0.3).b.mul(0.3))).mul(0.62).add(0.38).mul(oneMinus(foot.mul(0.5)));
        const k = clamp(select(skin.greaterThan(3.5), peel, select(skin.greaterThan(2.5), rings, select(abs(skin.sub(1)).lessThan(0.5), smooth_, rough.mul(mix(float(0.72), float(1), smoothstep(0.05, 0.35, y)))))), 0, 1);
        out.assign(vec4(mix(dark.rgb, light.rgb, k), k));
      });
      // a branch no thicker than a finger still has a twig's skin
      out.rgb.mulAssign(oneMinus(smoothstep(0.06, 0.17, run.y).oneMinus().mul(0.36).mul(step(abs(upper.w), 1e-4)))); // limbs are darker than the trunk, but where a kind's upper bark is known
      out.rgb.assign(mix(out.rgb, twig.mul(out.a.mul(0.3).add(0.75)), oneMinus(smoothstep(slim.mul(0.3), slim, run.y))));
      return out;
    })();
  }
  /** Another bark's colour from some height up: a birch white over its black foot, a pine orange, the green neck of a royal palm. */
  private higher(upper: N, y: N, wavers: N, col: N, k: N): N { // a height below nought: the edge is level and sharp, as under a royal palm's crown
    const from = abs(upper.w), soft = step(0, upper.w), wide = mix(float(0.0015), float(0.12), soft);
    return mix(col, upper.rgb.mul(k.mul(0.35).add(0.65)), step(1e-4, from).mul(smoothstep(wide.negate(), wide, y.add(wavers.mul(soft)).div(max(from, 1e-4)).sub(1))));
  }
  private tile(at: N, layer: N, gx: N, gy: N, size = 1): N { return texture(this.barks.texture, at.mul(size)).depth(int(layer.add(0.5))).grad(gx.mul(size), gy.mul(size)); }

  /** How a photographed bark leans, near by: how fast it rises round the trunk and up it (metres a metre), and how dark its finest cracks are. */
  private barkLean(slot: N, run: N, near: N): N {
    const s = int(slot.add(0.5)).div(ROWS).mul(FACTS), look = varying(this.at(s.add(6))), at = vec2(uv().x.mul(run.z), run.x), gx = dFdx(at), gy = dFdy(at);
    return Fn(() => {
      const out = vec3(0, 0, 1).toVar();
      If(look.x.greaterThan(-0.5).and(near.greaterThan(0.01)), () => {
        // metres to a tile, and a step a little wider than a texel
        const m = run.y.mul(Math.PI * 2).div(max(run.z, 0.05)), e = 1 / 700, h0 = this.tile(at, look.x, gx, gy).a, rise = look.z.div(m.mul(e));
        out.x.assign(this.tile(at.add(vec2(e, 0)), look.x, gx, gy).a.sub(h0).mul(rise));
        out.y.assign(this.tile(at.add(vec2(0, e)), look.x, gx, gy).a.sub(h0).mul(rise).div(look.y));
        out.assign(vec3(clamp(out.xy, -2.2, 2.2).mul(near).mul(smoothstep(0.02, 0.11, run.y).mul(0.75).add(0.25)), 1));
        // in reach of a hand the same bark again, seven times finer, for its grain
        out.z.assign(mix(float(1), this.tile(at.yx.mul(vec2(1, 1)), look.x, gx.yx, gy.yx, 7).g.mul(1.1).add(0.45).clamp(0.6, 1.35), smoothstep(0.75, 1, near).mul(0.55)));
      });
      return out;
    })();
  }

  /** A normal tipped by how fast `h` (metres) changes across the screen. */
  private rough(n: N, h: N): N {
    const px = dFdx(positionView), py = dFdy(positionView), a = cross(py, n), b = cross(n, px), det = dot(px, a);
    return normalize(n.mul(abs(det)).sub(a.mul(dFdx(h)).add(b.mul(dFdy(h))).mul(sign(det))));
  }

  // -------------------------------------------------------------------------------------------- the near ones

  /** How many sprays a tree shows at this distance. The same sum as `wants`. */
  private want(all: N, H: N, R: N, d: N): N {
    const s = pow(pow(H.mul(R).mul(R), 1 / 3).div(6), 0.85);
    return all.mul(min(float(1.2), pow(this.now.x.mul(s).div(max(d, 0.1)), FALL).mul(1.2)));
  }

  private place(sky: Sky, a: N, b: N, q: N, sway: N): N {
    const cs = cos(b.w), sn = sin(b.w), m = sign(b.x), x = q.x.mul(m);
    const w = vec3(x.mul(cs).sub(q.z.mul(sn)), q.y, x.mul(sn).add(q.z.mul(cs))).add(a.xyz).toVar();
    const ph = time.mul(1.1).add(a.x.mul(0.13)).add(a.z.mul(0.17)), gust = sin(ph).mul(0.6).add(sin(ph.mul(2.3).add(w.y)).mul(0.3)).add(sin(ph.mul(5.7).add(w.x.mul(2))).mul(0.12));
    const push = sky.wind.mul(0.012).mul(sway).mul(gust.add(0.5)).mul(q.y.mul(0.09).add(0.2));
    return w.add(vec3(push.x, gust.mul(0.012).mul(sway), push.y));
  }
  private turn(b: N, v: N): N {
    const cs = cos(b.w), sn = sin(b.w), x = v.x.mul(sign(b.x));
    return vec3(x.mul(cs).sub(v.z.mul(sn)), v.y, x.mul(sn).add(v.z.mul(cs)));
  }
  private unturn(b: N, v: N): N {
    const cs = cos(b.w), sn = sin(b.w);
    return vec3(v.x.mul(cs).add(v.z.mul(sn)).mul(sign(b.x)), v.y, v.z.mul(cs).sub(v.x.mul(sn)));
  }
  /** Sky lost to the trees standing round, less toward the top. */
  private crowded(crowd: N, y: N): N { return oneMinus(crowd.mul(oneMinus(smoothstep(0.05, 0.95, y))).mul(0.58)); }

  /** Leaf colour, shine and see-through, the same for near trees and pictures. */
  private dress(m: THREE.MeshStandardNodeMaterial, sky: Sky, col: N, leaf: N, occ: N, gloss: N, through: N, up: N, front: N = float(1), back: N = float(1)): void {
    m.colorNode = vec4(col, 1);
    m.metalnessNode = float(0);
    m.roughnessNode = mix(float(0.92), float(0.58), gloss.mul(leaf)); // the sky in the leaves' wax
    m.aoNode = shaded(mix(occ, pow(occ.max(0.001), 1.25), leaf), leaf, 0.12); // among leaves the shade is several times darker than the sun, but never black: light comes through every leaf and off the ground
    m.emissiveNode = col.mul(occ).mul(lampLight(positionWorld, up.mul(14))); // `up`: 0 at the foot, 1 at the top, of a tree of usual height
    const glow = seen(col).mul(through).mul(leaf);
    m.setupLightingModel = () => new CrownLight(sky, mix(col, col.mul(SUNNY), leaf), glow, gloss.mul(leaf), front, back.mul(smoothstep(0, 0.42, occ))) as never;
  }

  /** Dissolve into the picture over the last tenth of a tree's reach. */
  private dissolve(a: N, b: N): N {
    const d = length(this.eye.sub(vec3(a.x, a.y.add(a.w.mul(0.5)), a.z))), e = this.now.y.mul(this.staysNode(a.w));
    void b;
    return clamp(e.sub(d).div(e.mul(0.10)), 0, 1);
  }
  /**
   * 1, or less where the crown would hold the eye or crowd it. Below the lowest boughs the gap to them counts for more, so a
   * tree somebody stands under keeps its crown. Shrubs may be stood nearer to than trees.
   */
  private clear(a: N, b: N): N {
    const H = a.w, R = abs(b.x), low = this.at(int(b.y.add(0.5)).div(ROWS).mul(FACTS).add(3)).y.toVar(), base = H.mul(low).mul(0.85), half = H.sub(base).mul(0.5), q = this.eye.sub(vec3(a.x, a.y.add(base).add(half), a.z));
    const k = max(length(q.div(vec3(R, half, R))), 1e-3), gap = k.sub(1).mul(length(q)).div(k).add(max(q.y.negate().sub(half).add(H.mul(0.14).mul(smoothstep(0.08, 0.16, low))), 0).mul(3));
    const room = min(float(3.2), H.mul(0.34));
    return smoothstep(room.mul(0.30), room, gap);
  }
  /** Numbers from 0 to 1, one for every pixel or so, that belong to the picture `st` and not to the screen: they hold still in the world. */
  private grain(st: N): N {
    const px = max(max(length(dFdx(st)), length(dFdy(st))), 1e-6), cell = floor(st.div(exp2(floor(log2(px)))));
    return fract(sin(dot(cell, vec2(12.9898, 78.233))).mul(43758.547));
  }
  private staysNode(h: N): N { return clamp(pow(h.div(18), 0.75), 0.30, 1.5); }

  /** `share`: of the sprays; under 1 only shadows are cast. `near`: the leaves of twigs close by, one by one. */
  private leafMaterial(sky: Sky, share: number, near = false): THREE.MeshStandardNodeMaterial {
    const m = solid(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }));
    const { a, b, c } = this.facts(), slot = int(b.y.add(0.5)), R = abs(b.x), H = a.w;
    const d = length(this.eye.sub(vec3(a.x, a.y.add(H.mul(0.5)), a.z))), all = this.at(slot.div(ROWS).mul(FACTS)).toVar();
    const want = mix(this.want(all.z, H, R, d).mul(share), all.z.mul(1.2), all.w), there = share < 1 ? this.clear(a, b) : this.clear(a, b).mul(this.dissolve(a, b));
    const sun = this.unturn(b, vec3(sky.sunDir)), to = share < 1 ? () => sun : (c: N) => this.unturn(b, this.eye.sub(a.xyz)).sub(c);
    const one = near ? this.leafletAt(slot, R, H, attribute('spray', 'float'), want, there, b.z, to) : null, L = one ?? this.leafAt(slot, R, H, want, there, to);
    m.positionNode = this.place(sky, a, b, L.p, L.sway);
    // third and fourth: a twig whose leaves are drawn one by one keeps only its wood here; how light a single leaf is, less 2 for a flower
    const st4 = varying(vec4(L.uv, share < 1 || near ? 0 : this.isClose(slot, this.turn(b, L.c).add(a.xyz)), one ? one.light.sub(one.bloom.mul(4)) : 1)), st = st4.xy, s = texture(this.sheet.colour, st).bias(-0.8);
    if (share < 1) {
      m.colorNode = vec4(0, 0, 0, 1);
      m.maskShadowNode = s.a.greaterThan(0.5);
      m.shadowSide = THREE.DoubleSide;
      return m;
    }
    // an edge a pixel wide is let through in proportion, by grains that belong to the leaf; and where leaves are smaller than
    // a pixel the whole spray is, so that it looks like many small leaves and never like one large one
    const at = st.mul(vec2(this.sheet.cols, this.sheet.rows)).mul(192), grain = this.grain(at).toVar(), tiny = smoothstep(1.2, 3.4, max(length(dFdx(at)), length(dFdy(at)))).toVar();
    const f = texture(this.sheet.facts, st).bias(-0.5), petal = step(st4.w, -0.5), lit = near ? st4.w.add(petal.mul(4)) : float(1);
    m.maskNode = s.a.greaterThan(grain.sub(0.5).mul(max(min(fwidth(s.a), 0.8).mul(0.8), tiny.mul(0.86))).add(0.5)).and(st4.z.lessThan(0.5).or(f.z.lessThan(0.48)));
    const y = L.p.y.div(H), k = varying(vec4(L.occ, L.tone, this.crowded(c.w, y), y));
    // WebGPU carries sixteen things from corner to pixel, so odd numbers ride along in the fourth place
    const nM = varying(vec4(this.turn(b, L.n), this.at(slot.div(ROWS).mul(FACTS).add(3)).x)), uM = varying(vec4(this.turn(b, L.u), this.at(slot.div(ROWS).mul(FACTS).add(2)).w)), vM = varying(vec4(this.turn(b, L.v), b.w)), own = varying(vec4(c.rgb, all.w));
    const nW = nM.xyz, uW = uM.xyz, vW = vM.xyz, more = nM.w, thr = uM.w;
    // which way the leaf there faces, as its picture has it, and which way out of the crown is, half and half: leaves for the grain of the light, the crown for its round
    const nm = f.xy.mul(2).sub(1.004), card = normalize(cross(uW, vW)), toEye = this.eye.sub(positionWorld), front = card.mul(sign(dot(card, toEye)));
    const n = near ? normalize(normalize(nW).add(uW.mul(nm.x).mul(0.4)).add(vW.mul(nm.y).mul(0.4))) : normalize(normalize(nW).mul(0.60).add(uW.mul(nm.x)).add(vW.mul(nm.y)).add(front.mul(sqrt(max(oneMinus(dot(nm, nm)), 0)).mul(0.35))));
    m.normalNode = transformNormalToView(n);
    const soft = smoothstep(0.40, 0.54, f.z), bloom = near ? petal : smoothstep(0.78, 0.92, f.z), leaf = soft.mul(oneMinus(bloom)), paint = pow(s.rgb.mul(1.3704), vec3(3.4)).mul(lit), head = slot.div(ROWS).mul(FACTS), bits = varying(this.at(head.add(5))).rgb, petals = varying(this.at(head.add(4))).rgb; // flowers let light through as leaves do
    // a single leaf shows its back to whoever stands under it; the pictures of twigs have theirs in them
    const back = near ? mix(vec3(1), varying(this.at(head.add(9))).rgb, step(dot(cross(vW, uW), toEye), 0)) : vec3(1);
    const col = mix(paint.mul(mix(bits, petals, bloom)), own.rgb.mul(hue(k.y)).mul(paint).mul(k.y.mul(0.40).add(0.80)).mul(mix(float(1), grain.mul(0.9).add(0.55), tiny.mul(0.7))).mul(back), leaf);
    const snow = snowed(vM.w, normalize(nW).y.add(k.y.mul(0.5)).sub(0.35).sub(own.w.mul(0.35)), k.x).toVar();
    // the card the sun sees is not the card the eye sees: a twig asks for its shade from a little sunward of itself
    m.receivedShadowPositionNode = positionWorld.add(vec3(sky.sunDir).mul(near ? float(0.3) : varying(L.round).mul(0.9)));
    this.dress(m, sky, mix(col, SNOW, snow), soft, k.x.mul(k.z), more, thr.mul(oneMinus(snow)), k.w);
    return m;
  }

  private barkMaterial(sky: Sky, caster: boolean): THREE.MeshStandardNodeMaterial {
    const m = solid(new THREE.MeshStandardNodeMaterial({ side: caster ? THREE.DoubleSide : THREE.DoubleSide }));
    const { a, b, c } = this.facts(), slot = int(b.y.add(0.5)), B = this.barkAt(slot, abs(b.x), a.w, smoothstep(0.10, 0.22, caster ? this.clear(a, b) : min(this.clear(a, b), this.dissolve(a, b))));
    m.positionNode = this.place(sky, a, b, B.p, B.sway);
    if (caster) { m.colorNode = vec4(0, 0, 0, 1); return m; }
    const y = B.p.y.div(a.w), k = varying(vec3(B.occ, this.crowded(c.w, y), y));
    const face = varying(vec4(this.turn(b, B.n), b.w)), way = varying(vec4(this.turn(b, B.way), sign(b.x))), run = varying(B.run), which = varying(b.y), skin = this.barkSkin(which, run, k.z).toVar();
    const near = smoothstep(26, 2, length(this.eye.sub(positionWorld))).toVar(), lean = this.barkLean(which, run, near).toVar(), n = normalize(face.xyz), along = normalize(way.xyz), scanned = varying(this.at(slot.div(ROWS).mul(FACTS).add(6)).x).greaterThan(-0.5);
    const leant = normalize(n.sub(cross(along, n).mul(way.w).mul(lean.x)).sub(along.mul(lean.y)));
    m.normalNode = select(scanned, transformNormalToView(leant), this.rough(transformNormalToView(n), skin.a.mul(min(run.y.mul(0.07), 0.012))));
    m.colorNode = vec4(mix(skin.rgb.mul(lean.z), SNOW, snowed(face.w, normalize(face.xyz).y.mul(1.6).sub(0.5), float(0.45))), 1);
    m.roughnessNode = float(0.93);
    m.metalnessNode = float(0);
    m.aoNode = shaded(k.x.mul(k.y), float(0));
    // the trunk the sun sees has fewer sides than this one: its lit side asks from a little sunward, clear of that one's flats
    m.receivedShadowPositionNode = positionWorld.add(vec3(sky.sunDir).mul(min(run.y.mul(0.7), 1.6).add(0.04)));
    return m;
  }

  // -------------------------------------------------------------------------------------------- pictures of the far ones

  /** How much of the far pictures' sheet each kind has: a wood's own trees large, the few that stand here and there small. */
  private share(): { at: number; tall: number }[] {
    const many = new Float64Array(this.present.length), d = this.data;
    for (let i = 0; i < d.length; i += 12) many[Math.floor(d[i + 5] / ROWS)] += 1 / (1 + (Math.hypot(d[i], d[i + 2]) / 220) ** 2);
    const size = (k: number) => Array.from(many, (n) => Math.max(SHORT, Math.min(TALL, Math.floor((k * Math.sqrt(n)) / 4) * 4)));
    let lo = 0, hi = 1e4;
    for (let j = 0; j < 40; j++) { const k = (lo + hi) / 2; if (size(k).reduce((a, b) => a + b, 0) * ROWS > SHEET) hi = k; else lo = k; }
    let at = 0;
    return size(lo).map((tall) => { const r = { at, tall }; at += tall * ROWS; return r; });
  }

  /** Photograph every specimen into one sheet: on its left half how light, how leafy and how open; on its right the way it faces. */
  private shoot(renderer: THREE.WebGPURenderer): void {
    const kinds = this.present.length, W = COLS * CW * 2, H = this.high, CH = Math.max(...this.rooms.map((r) => r.tall)), big = { w: W * SS, h: ROWS * CH * SS };
    this.atlas = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.atlas.texture.colorSpace = THREE.NoColorSpace;
    this.atlas.texture.anisotropy = 2;
    const raw = new THREE.RenderTarget(big.w, big.h, { type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    raw.texture.colorSpace = THREE.NoColorSpace;
    const first = uniform(0), share = uniform(1), fine = uniform(1), shots: number[] = [];
    for (let v = 0; v < ROWS; v++) for (let c = 0; c < COLS; c++) for (const side of [0, 1]) shots.push(v, c, side);
    const shotAttr = new THREE.InstancedBufferAttribute(new Float32Array(shots), 3);

    const broad = (slot: N): N => { const h = this.at(slot.div(ROWS).mul(FACTS)).toVar(); return vec4(h.x.mul(select(slot.mod(ROWS).equal(VARS), this.at(slot.div(ROWS).mul(FACTS).add(3)).w, 1)), h.yzw); };
    const stage = (p: N, slot: N, sh: N): { pos: N; q: N } => { // `q`: where on the picture, and how far toward the camera
      const h = broad(slot), pad = this.at(slot.div(ROWS).mul(FACTS).add(4)).w, above = step(ROUND - 0.5, sh.y), az = mix(sh.y.div(ROUND), sh.y.sub(ROUND).div(ABOVE), above).mul(6.283185), el = above.mul(TILT);
      const fx = sin(az), fz = cos(az), q = p.sub(vec3(0, h.y.mul(0.5), 0));
      const x = q.x.mul(fz).sub(q.z.mul(fx)), f = q.x.mul(fx).add(q.z.mul(fz)), up = q.y.mul(cos(el)).sub(f.mul(sin(el))), out = f.mul(cos(el)).add(q.y.mul(sin(el)));
      const tall = h.y.mul(0.5).mul(cos(el)).add(h.x.mul(sin(el))).mul(1.05), u = x.div(h.x.mul(pad)), w = up.div(tall);
      const cx = sh.y.add(sh.z.mul(COLS)).add(u.mul(0.47).add(0.5)), cy = sh.x.add(w.mul(0.48).add(0.5));
      return { pos: vec3(cx.mul(CW * SS), cy.mul(CH * SS).mul(share), out), q: vec3(u, w, out.div(this.deep(h.x, h.y, el)).mul(0.5).add(0.5)) };
    };
    const film = (leafy: boolean): THREE.Mesh => {
      const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false, toneMapped: false });
      const sh = attribute('shot', 'vec3'), slot = int(first.add(sh.x).add(0.5)), h = broad(slot).toVar(), side = varying(sh.z);
      let n: N, k: N, tone: N, leaf: N, mask: N, out: N, bloom: N = float(0);
      if (leafy) {
        const az = mix(sh.y.div(ROUND), sh.y.sub(ROUND).div(ABOVE), step(ROUND - 0.5, sh.y)).mul(6.283185), el = step(ROUND - 0.5, sh.y).mul(TILT);
        const L = this.leafAt(slot, h.x, h.y, h.z.mul(1.2), float(1), () => vec3(sin(az).mul(cos(el)), sin(el), cos(az).mul(cos(el)))), st = varying(L.uv), s = texture(this.sheet.colour, st).bias(-0.5), f = texture(this.sheet.facts, st), c = stage(L.p, slot, sh), nm = f.xy.mul(2).sub(1.004), q = varying(c.q);
        m.positionNode = c.pos;
        out = q.z;
        n = normalize(normalize(varying(L.n)).add(varying(L.u).mul(nm.x).mul(0.75)).add(varying(L.v).mul(nm.y).mul(0.75)));
        k = varying(vec2(L.occ, L.tone));
        bloom = smoothstep(0.78, 0.92, f.z);
        leaf = smoothstep(0.40, 0.54, f.z).mul(oneMinus(bloom));
        tone = mix(float(0.3), dot(pow(s.rgb, vec3(2.2)), vec3(0.3, 0.55, 0.15)).mul(k.y.mul(0.40).add(0.80)), max(leaf, bloom));
        mask = s.a.greaterThan(fract(dot(screenCoordinate.xy, vec2(0.754878, 0.569840)).add(varying(positionGeometry.x).mul(0.618034))).mul(0.8).add(0.1)).and(abs(q.x).lessThan(1.05)).and(abs(q.y).lessThan(1.03));
      } else {
        const B = this.barkAt(slot, h.x, h.y), c = stage(B.p, slot, sh), q = varying(c.q);
        m.positionNode = c.pos;
        out = q.z;
        n = normalize(varying(B.n));
        k = varying(vec2(B.occ, 0));
        leaf = float(0);
        const col = this.barkSkin(varying(first.add(sh.x)), varying(B.run), varying(B.p.y.div(h.y))).rgb, light = varying(this.at(slot.div(ROWS).mul(FACTS).add(1)));
        tone = dot(col, vec3(1)).div(max(dot(light.rgb, vec3(1)), 0.01)).clamp(0, 1);
        mask = abs(q.x).lessThan(1.05).and(abs(q.y).lessThan(1.03));
      }
      m.colorNode = mix(vec4(tone, leaf, k.x, 1), vec4(folded(n).mul(0.5).add(0.5), out, bloom), step(0.5, side));
      m.blending = THREE.NoBlending; // or three would write 1 over how much of it is flower
      m.maskNode = mask;
      const g = new THREE.InstancedBufferGeometry(), src = leafy ? cardGeometry(CARDS) : barkGeometry(LEVELS[3]);
      g.index = src.index;
      g.setAttribute('position', src.getAttribute('position'));
      g.setAttribute('uv', src.getAttribute('uv'));
      g.setAttribute('shot', shotAttr);
      g.instanceCount = shots.length / 3;
      const mesh = new THREE.Mesh(g, m);
      mesh.frustumCulled = false;
      return mesh;
    };
    const set = new THREE.Scene(), cam = new THREE.OrthographicCamera(0, big.w, big.h, 0, -100, 100);
    set.add(film(true), film(false));
    // four neighbours into one, colour weighted by what is there
    const print = new THREE.Scene(), flat = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1), m2 = new THREE.MeshBasicNodeMaterial({ fog: false, toneMapped: false, depthTest: false, depthWrite: false, blending: THREE.NoBlending, transparent: true });
    const film0 = (p: N) => texture(raw.texture, p).level(0), at = vec2(uv().x, uv().y.mul(share)).flipY(), half = vec2(0.5, 0), shot = film0(at).toVar();
    // what lies deeper than the crown about it is a hollow between two boughs, and dark
    let sum: N = vec2(0, 1e-3);
    for (let i = 0; i < 14; i++) {
      const p = at.add(vec2(Math.cos(i * 2.4) / big.w, Math.sin(i * 2.4) / big.h).mul(fine.mul(5 + i * 1.3)));
      sum = sum.add(vec2(film0(p.add(half)).z, film0(p).a));
    }
    const hollow = smoothstep(-0.07, 0.035, film0(at.add(half)).z.div(shot.a.max(0.02)).sub(sum.x.div(sum.y)));
    m2.colorNode = vec4(shot.rg, shot.b.mul(mix(mix(float(0.26), float(0.8), hollow), float(1), step(0.5, at.x))), shot.a);
    const page = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m2);
    page.frustumCulled = false;
    print.add(page);

    const old = renderer.getRenderTarget(), cc = new THREE.Color(), ca = renderer.getClearAlpha(), tm = renderer.toneMapping, auto = renderer.autoClear;
    renderer.getClearColor(cc as never);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = false;
    const gen = this.atlas.texture;
    renderer.initRenderTarget(this.atlas); // with room for its smaller copies, though they are not made yet
    gen.generateMipmaps = false;
    renderer.setRenderTarget(this.atlas);
    renderer.clear();
    for (let i = 0; i < kinds; i++) {
      const { at: low, tall } = this.rooms[i];
      first.value = i * ROWS;
      share.value = tall / CH;
      fine.value = Math.max(0.35, tall / 168); // hollows are as wide as boughs, whatever the picture's size
      renderer.setRenderTarget(raw);
      renderer.clear();
      renderer.render(set, cam);
      page.position.set(0.5, (low + (tall * ROWS) / 2) / H, 0);
      page.scale.y = (tall * ROWS) / H;
      if (i === kinds - 1) gen.generateMipmaps = true; // once, when the last is in
      renderer.setRenderTarget(this.atlas);
      renderer.render(print, flat);
    }
    renderer.setRenderTarget(old);
    renderer.setClearColor(cc, ca);
    renderer.toneMapping = tm;
    renderer.autoClear = auto;
    finished(gen);
    raw.dispose();
    for (const o of [...set.children, page] as THREE.Mesh[]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
  }

  /** Half the depth of what a far picture holds, metres, seen from `el` above. */
  private deep(R: N, H: N, el: N): N { return R.mul(cos(el)).add(H.mul(0.5).mul(sin(el))).mul(1.2); }

  /** The card for a tree looked at along `to` (unit, from the tree to whoever looks): where a corner goes and where it is on the sheet. */
  private card(a: N, b: N, to: N, sun: N = to): { p: N; st: N; way: N; room: N; lean: N } {
    const g = positionGeometry, R = abs(b.x), l = max(length(to.xz), 1e-4), f = to.xz.div(l), high = atan(to.y, l);
    const above = step(b.z.mul(0.16).add(0.30), high), el = above.mul(TILT), cs = cos(el), sn = sin(el);
    const right = vec3(f.y, 0, f.x.negate()), up = vec3(f.x.mul(sn).negate(), cs, f.y.mul(sn).negate());
    const tall = a.w.mul(0.5).mul(cs).add(R.mul(sn)).mul(1.05);
    const pad = this.at(int(b.y.add(0.5)).div(ROWS).mul(FACTS).add(4)).w.toVar();
    const p = vec3(a.x, a.y.add(a.w.mul(0.5)), a.z).add(right.mul(g.x.mul(R).mul(pad))).add(up.mul(g.y.mul(tall)));
    // which side of the specimen is seen, once its turn and its mirroring are undone
    const c2 = cos(b.w), s2 = sin(b.w), m = sign(b.x), tx = f.x.mul(c2).add(f.y.mul(s2)).mul(m), tz = f.y.mul(c2).sub(f.x.mul(s2));
    const turn = atan(tx, tz).div(6.283185).add(1), n = mix(float(ROUND), float(ABOVE), above), view = mod(floor(turn.mul(n).add(0.5)), n).add(above.mul(ROUND));
    const slot = floor(b.y.add(0.5)), room = this.at(int(slot).div(ROWS).mul(FACTS).add(7)).zw.toVar();
    const st = vec2(view.add(g.x.mul(m).mul(0.47).add(0.5)).div(COLS * 2), room.x.add(slot.mod(ROWS).add(g.y.mul(0.48).add(0.5)).mul(room.y)));
    // a step of one crown's breadth toward the sun, on the picture and in its depth
    const way = vec3(dot(sun, right).div(pad).mul(m).mul(0.47 / (COLS * 2)), dot(sun, up).mul(R).div(tall).mul(0.48).mul(room.y), dot(sun, vec3(f.x.mul(cs), sn, f.y.mul(cs))).mul(R).div(this.deep(R, a.w, el)).mul(0.5));
    // The picture was taken a little to one side of where the eye is, and lower or higher. How far to go on it for what stands half its depth in front.
    const aside = turn.mul(n).add(0.5).fract().sub(0.5).div(n).mul(6.283185), over = clamp(high.sub(el), -0.6, 0.6), thick = this.deep(R, a.w, el);
    const lean = vec2(sin(aside).mul(thick).div(R.mul(pad)).mul(0.47 / (COLS * 2)), sin(over).mul(thick).div(tall).mul(0.48).mul(room.y));
    return { p, st, way, room, lean };
  }

  private farMaterial(sky: Sky): THREE.MeshStandardNodeMaterial {
    const m = solid(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }));
    const { a, b, c } = this.facts(), slot = int(b.y.add(0.5)), head = slot.div(ROWS).mul(FACTS), mid = vec3(a.x, a.y.add(a.w.mul(0.5)), a.z);
    const see = this.card(a, b, normalize(this.eye.sub(mid)), vec3(sky.sunDir)), cast = this.card(a, b, normalize(vec3(sky.sunDir)));
    m.positionNode = see.p;
    m.castShadowPositionNode = cast.p;
    const page = (st: N) => texture(this.atlas.texture, st.flipY());
    m.maskShadowNode = page(varying(cast.st)).a.greaterThan(0.45);
    // Each part of the crown stands as near as the picture says, so it moves against what is behind it as one walks past.
    const st0 = varying(see.st), room = varying(see.room), lean = varying(see.lean), gx = dFdx(st0), gy = dFdy(st0), sheet = vec2(COLS * 2 * CW, this.high);
    const cell = (p: N) => floor(vec2(p.x.mul(COLS * 2), p.y.sub(room.x).div(room.y))), here = cell(st0).toVar(), still = (p: N) => texture(this.atlas.texture, p.flipY()).grad(gx.mul(0.6), gy.mul(0.6));
    const wide = max(max(length(gx.mul(sheet)), length(gy.mul(sheet))).mul(2), 16), broadly = (p: N) => texture(this.atlas.texture, p.flipY()).level(log2(wide)); // the lie of its boughs and not of every leaf
    const st = Fn(() => {
      const at = st0.toVar();
      If(max(fwidth(st0.x).mul(sheet.x), fwidth(st0.y).mul(sheet.y)).lessThan(2.5), () => {
        for (let i = 0; i < 2; i++) {
          const q = broadly(at), d = broadly(at.add(vec2(0.5, 0))).z.div(max(q.a, 0.02)).sub(0.5).mul(2).mul(smoothstep(0.1, 0.5, q.a));
          at.assign(st0.add(lean.mul(clamp(d, -1, 1)).mul(0.3)));
        }
      });
      return at;
    })().toVar();
    const s = still(st).toVar(), n4 = still(st.add(vec2(0.5, 0))).toVar(), al = max(s.a, 0.02);
    // small copies average leaf with sky: ask less of them, so far crowns keep their fill
    const px = fwidth(st0).mul(sheet), lod = clamp(log2(max(px.x, px.y)), 0, 5);
    const odd = varying(vec4(oneMinus(this.dissolve(a, b)), this.at(head.add(3)).z, positionGeometry.y.mul(0.5).add(0.5), this.at(head.add(3)).x)), fade = odd.x, grain = this.grain(st.mul(sheet));
    // bare twigs are thinner than a texel: as many grains as there is twig
    const thin = odd.y;
    m.maskNode = cell(st).equal(here).all().and(s.a.greaterThan(mix(float(0.45).add(grain.sub(0.5).mul(min(fwidth(s.a), 0.6)).mul(0.8)), grain.mul(0.85).add(0.08), max(thin, clamp(lod.add(0.5), 0, 1).mul(1))))).and(fade.greaterThan(grain.mul(0.98)));
    const rgb = s.rgb.div(al), leaf = rgb.g, y = odd.z;
    const light = varying(this.at(head.add(1))), dark = varying(this.at(head.add(2)).w), more = odd.w, own = varying(vec4(c));
    const bloom = clamp(n4.a.div(al), 0, 1), petals = varying(this.at(head.add(4))).rgb;
    const col = mix(mix(light.rgb.mul(rgb.r), own.rgb.mul(rgb.r.mul(2)), leaf), petals.mul(rgb.r.mul(2)), bloom);
    const way = varying(see.way), deep = n4.z.div(al);
    // and where a leaf is smaller than what the picture holds, light and shade still go from leaf to leaf
    const speck = mix(float(1), grain.mul(0.9).add(0.55), leaf.mul(oneMinus(lod.div(2).min(1))).mul(0.8));
    const crowd = this.crowded(own.w, y), occ = pow(rgb.b, 0.8).mul(mix(float(1), speck, 0.7)).toVar();
    const spin = varying(vec4(cos(b.w), sin(b.w), sign(b.x), b.w)), nt = unfolded(n4.xy.div(al).mul(2).sub(1)), nx = nt.x.mul(spin.z);
    const nw = normalize(vec3(nx.mul(spin.x).sub(nt.z.mul(spin.y)), nt.y, nx.mul(spin.y).add(nt.z.mul(spin.x))));
    m.normalNode = transformNormalToView(nw);
    const dense = mix(float(1), crowd, 0.5).mul(mix(float(0.50), float(0.84), smoothstep(0.2, 0.55, dark))); // needles shade each other more than broad leaves do
    // the picture knows how near each part of it is, so it can shade itself: from each point two steps toward the sun, and is there crown in the way?
    let open: N = float(1);
    for (const [t, hides] of [[0.07, 0.5], [0.2, 0.65], [0.55, 0.85]] as const) {
      const p = st.add(way.xy.mul(t)), q = still(p), there = q.a.mul(select(cell(p).equal(here).all(), 1, 0));
      const front = still(p.add(vec2(0.5, 0))).z.div(max(q.a, 0.02)).sub(deep.add(way.z.mul(t)));
      open = open.mul(oneMinus(smoothstep(0.25, 0.75, there).mul(smoothstep(0.02, 0.12, front)).mul(hides)));
    }
    const self = smoothstep(-0.05, 0.25, occ).mul(open.mul(0.9).add(0.1)).mul(mix(float(0.45), float(1), max(leaf, bloom))).mul(dense);
    const snow = snowed(spin.w, nw.y.add(rgb.r.mul(0.5)).sub(0.35).sub(thin.mul(0.35)), occ).toVar();
    this.dress(m, sky, mix(col, SNOW, snow), max(leaf, bloom), occ.mul(crowd).mul(0.85), more.mul(0.5), dark.mul(oneMinus(snow)), y, self, dense.mul(1.5).mul(open.mul(0.8).add(0.2)));
    // shade from elsewhere falls on the boughs where they stand, in front of this flat card or behind it
    const near = this.eye.sub(positionWorld), thick = varying(this.deep(abs(b.x), a.w, float(0)));
    m.receivedShadowPositionNode = positionWorld.add(normalize(near).mul(deep.sub(0.5).mul(2).mul(thick))).add(vec3(sky.sunDir).mul(varying(abs(b.x)).mul(0.3)));
    m.shadowSide = THREE.DoubleSide;
    return m;
  }

  // -------------------------------------------------------------------------------------------- standing them up

  private stand(sky: Sky): void {
    const n = this.count;
    const batch = (geos: THREE.BufferGeometry[], mats: THREE.Material[], cap: number, layers: readonly number[] = []): Batch => {
      const ids = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
      ids.setUsage(THREE.DynamicDrawUsage);
      const mesh = geos.map((src, i) => {
        const g = new THREE.InstancedBufferGeometry();
        g.index = src.index;
        g.setAttribute('position', src.getAttribute('position'));
        g.setAttribute('uv', src.getAttribute('uv'));
        g.setAttribute('tree', ids);
        g.instanceCount = 0;
        const o = new THREE.Mesh(g, mats[i]);
        o.frustumCulled = o.visible = false;
        o.castShadow = layers.length > 0;
        o.receiveShadow = true;
        layers.forEach((l, k) => (k ? o.layers.enable(l) : o.layers.set(l)));
        this.group.add(o);
        return o;
      });
      return { mesh, ids, n: 0 };
    };
    const leaf = this.leafMaterial(sky, 1), bark = this.barkMaterial(sky, false), leafCast = this.leafMaterial(sky, CAST_SHARE), barkCast = this.barkMaterial(sky, true);
    LEVELS.forEach((l, i) => this.levels.push(batch([cardGeometry(l.cards), barkGeometry(l, i || this.whole ? l.limbs : STOUT)], [leaf, bark], Math.min(n, HOLD[i]))));
    [[FOR_FIRST, FOR_SECOND, FOR_THIRD], [FOR_SECOND, FOR_THIRD], [FOR_THIRD]].forEach((at, k) => CASTS.forEach((l, i) => this.casts[k].push(batch([cardGeometry(l.cards), barkGeometry(l)], [leafCast, barkCast], Math.min(n, [3000, 30000][i]), at))));
    const can = this.present.map((id) => id >= BANK && this.sorts[id] === kinds[id] && (this.packs[id - BANK].units[0]?.n ?? 0) > 0);
    if (can.some(Boolean)) {
      const look = this.leafMaterial(sky, 1, true);
      this.can = can;
      this.close = [[true, this.whole ? CLOSE_MOST : FOLDED] as const, [false, CLOSE_MOST - FOLDED] as const].map(([folded, most]) => {
        const b = batch([leafGeometry(LEAVES, folded)], [look], most), ids = new THREE.InstancedBufferAttribute(new Float32Array(most), 1);
        ids.setUsage(THREE.DynamicDrawUsage);
        b.mesh[0].geometry.setAttribute('spray', ids);
        return { mesh: b.mesh[0], ids };
      });
    }
    const card = this.farMaterial(sky);
    this.far = batch([squareGeometry()], [card], n);
    this.farther = batch([squareGeometry()], [card], n);
    this.far.mesh[0].castShadow = true;
    // (all of the sun's maps draw the cards; the last draws nothing else)
    const maps = sky.sun.shadow as unknown;
    this.maps = maps instanceof SunMaps ? maps : null;
  }

  /** Which twigs are close enough to be drawn leaf by leaf: the nearest that are in view. */
  private pick(e: THREE.Vector3, dir: THREE.Vector3, camera: THREE.PerspectiveCamera, force: boolean): void {
    const C = this.close;
    if (!C) return;
    const key = this.pickedAt;
    if (!force && key.e.distanceTo(e) < 0.5 && key.dir.dot(dir) > 0.985 && Math.abs(key.fov - camera.fov) < 1) return;
    key.e.copy(e); key.dir.copy(dir); key.fov = camera.fov;
    const zoom = Math.min(3, Math.tan((25 * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360)), far = CLOSE * zoom, d = this.data, w = this.wood.image.data as Float32Array, T = this.tiles, found: number[][] = [];
    const cosH = Math.cos(Math.min(Math.atan(Math.tan((camera.fov * Math.PI) / 360) * Math.hypot(1, camera.aspect)) + 0.24, Math.PI));
    for (let q = 0; q < T.length; q += 6) {
      if (Math.hypot(T[q + 2] - e.x, T[q + 3] - e.y, T[q + 4] - e.z) > T[q + 5] + far) continue;
      for (let i = T[q]; i < T[q + 1]; i++) {
        const o = i * 12, slot = d[o + 5], H = d[o + 3], R = Math.abs(d[o + 4]), dx = d[o] - e.x, dz = d[o + 2] - e.z;
        if (!this.can[Math.floor(slot / ROWS)] || slot % ROWS === VARS || Math.hypot(dx, dz) > R * 1.3 + far || d[o + 1] - e.y > far || d[o + 1] + H * 1.1 < e.y - far) continue;
        const cs = Math.cos(d[o + 7]), sn = Math.sin(d[o + 7]), m = Math.sign(d[o + 4]), at = (HEAD + slot * TEXELS) * 4, n = this.facing[i * 3];
        for (let c = 0; c < n; c++) {
          const k = at + c * CARD_TEXELS * 4, x = w[k] * R * m, z = w[k + 2] * R, px = dx + x * cs - z * sn, py = d[o + 1] - e.y + w[k + 1] * H, pz = dz + x * sn + z * cs, L = Math.hypot(px, py, pz);
          if (L < far && (L < 1.5 || px * dir.x + py * dir.y + pz * dir.z > cosH * L - 0.6)) found.push([L, i, c]);
        }
      }
    }
    found.sort((a, b) => a[0] - b[0]);
    const n = Math.min(CLOSE_MOST, found.length);
    this.picked.value.set(e.x, e.y, e.z, found.length > n ? found[n][0] - 1e-4 : far);
    let from = 0;
    for (const { mesh, ids } of C) {
      const g = mesh.geometry as THREE.InstancedBufferGeometry, trees = g.getAttribute('tree') as THREE.InstancedBufferAttribute, many = Math.min(ids.count, n - from);
      for (let j = 0; j < many; j++) { trees.array[j] = found[from + j][1]; ids.array[j] = found[from + j][2]; }
      trees.needsUpdate = ids.needsUpdate = true;
      g.instanceCount = many;
      mesh.visible = many > 0;
      from += many;
    }
  }

  /** Before and after the water's mirror is drawn: in it, twigs in reach are cards like the rest, and thin limbs are left out. */
  mirror(on: boolean): void {
    const bark = this.levels[0]?.mesh[1].geometry, L = LEVELS[0];
    if (bark) bark.setDrawRange(0, on ? (Math.ceil((RINGS - 1) / L.skip) * L.sides + (LRINGS - 1) * L.thick * LEVELS[1].limbs) * 6 : Infinity);
    if (!this.close) return;
    if (on) this.reachOf = this.picked.value.w;
    this.picked.value.w = on ? 0 : this.reachOf;
    for (const { mesh } of this.close) mesh.visible = !on && (mesh.geometry as THREE.InstancedBufferGeometry).instanceCount > 0;
  }
  private reachOf = 0;
  private readonly pickedAt = { e: new THREE.Vector3(1e9, 0, 0), dir: new THREE.Vector3(), fov: 0 };

  /** what the land hides of them: they are chosen anew every six metres at most, so it is looked at for that */
  private readonly land = new Horizon(6);
  /** The ground they stand on, once it is there; without it none are hidden. */
  height: ((x: number, z: number) => number) | null = null;

  update(camera: THREE.PerspectiveCamera, force = false): void {
    if (!this.count) return;
    const e = camera.getWorldPosition(new THREE.Vector3()), dir = camera.getWorldDirection(new THREE.Vector3());
    this.eye.value.copy(e);
    this.pick(e, dir, camera, force);
    const step_ = Math.max(1.5, Math.min(6, this.reach[0] * 0.12));
    if (!force && this.last.distanceTo(e) < step_ && this.lastDir.dot(dir) > 0.985 && this.turnDir.dot(dir) > 0.985 && Math.abs(this.lastFov - camera.fov) < 1 && this.shape === (this.maps?.shape ?? -1)) return;
    this.shape = this.maps?.shape ?? -1;
    if (force || this.turnDir.dot(dir) <= 0.985 || Math.abs(this.lastFov - camera.fov) >= 1) { this.turns++; this.turnDir.copy(dir); }
    this.last.copy(e);
    this.lastDir.copy(dir);
    this.lastFov = camera.fov;
    this.chosen++;
    if (this.height) this.land.look(camera, this.height, 0.24);
    const d = this.data, f = this.facing, also = camera.userData.also as Also | undefined;
    const zoom = Math.min(4, Math.tan((25 * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360));
    // what lies outside the view is left out, except that what is near enough to throw a shadow into it still does
    const half = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * Math.hypot(1, camera.aspect)) + 0.24, cosH = Math.cos(Math.min(half, Math.PI));
    const most = this.reach[1] * zoom * this.patience ** 0.5, budget = BUDGET * this.patience, near: number[] = [], how: number[] = [], out = this.far.ids.array as Float32Array, out2 = this.farther.ids.array as Float32Array, T = this.tiles;
    let m = 0, m2 = 0;
    const B = this.bounds;
    for (let q = 0, b = 0; q < T.length; q += 6, b += 5) {
      const tx = T[q + 2] - e.x, ty = T[q + 3] - e.y, tz = T[q + 4] - e.z, tr = T[q + 5], D = Math.sqrt(tx * tx + ty * ty + tz * tz);
      if (D > tr + 110 && tx * dir.x + ty * dir.y + tz * dir.z < cosH * D - tr * 1.5 && !alsoSeen(also, tx, ty, tz, D, tr * 1.5)) continue;
      // nor what the land hides, further off than its shadow would come over the ridge
      if (D > tr + BEHIND && this.land.hides(B[b], B[b + 1], B[b + 2], B[b + 3], B[b + 4])) continue;
      if (D - tr > Math.max(CAST_FAR, most * 1.5 + step_)) { for (let i = T[q]; i < T[q + 1]; i++) out2[m2++] = i; continue; }
      for (let i = T[q]; i < T[q + 1]; i++) {
        const o = i * 12, h = d[o + 3], dx = d[o] - e.x, dy = d[o + 1] + h * 0.5 - e.y, dz = d[o + 2] - e.z, L = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const seen = dx * dir.x + dy * dir.y + dz * dir.z > cosH * L - h || alsoSeen(also, dx, dy, dz, L, h), lim = most * f[i * 3 + 2];
        if (L < lim + step_ && (seen || L < 110)) { near.push(i); how.push(seen ? L : -L); }
        if (seen && L > lim * 0.90 - step_) { if (L < CAST_FAR) out[m++] = i; else out2[m2++] = i; }
      }
    }
    // too much leaf for one frame: the pictures come nearer, and then every tree gives some leaf up
    let full = this.reach[0] * zoom * this.patience ** 0.35, reach = most, sum = 0;
    const count = () => { sum = 0; for (let j = 0; j < near.length; j++) if (how[j] > 0 && how[j] < reach * f[near[j] * 3 + 2]) sum += wants(f[near[j] * 3], f[near[j] * 3 + 1], how[j], full) + 40; };
    count();
    if (sum > budget) { reach *= Math.max(0.5, budget / sum); count(); }
    if (sum > budget) full *= (budget / sum) ** (1 / FALL);
    this.now.value.set(full, reach);
    for (const b of [...this.levels, ...this.casts.flat()]) b.n = 0;
    const put = (set: Batch[], sizes: { cards: number }[], w: number, i: number, under = false) => {
      let l = under && set[0].n < set[0].ids.count ? 0 : sizes.length - 1;
      while (l > (set === this.levels ? 1 : 0) && (sizes[l].cards < w || set[l].n >= set[l].ids.count)) l--;
      for (; l < set.length; l++) if (set[l].n < set[l].ids.count) { (set[l].ids.array as Float32Array)[set[l].n++] = i; return; }
    };
    for (let j = 0; j < near.length; j++) {
      const i = near[j], L = Math.abs(how[j]), all = f[i * 3], lim = reach * f[i * 3 + 2];
      if (how[j] > 0 && L > lim * 0.90 - step_ && L <= most * f[i * 3 + 2] * 0.90 - step_) out[m++] = i;
      if (L > lim + step_) continue;
      const w = wants(all, f[i * 3 + 1], Math.max(0.1, L - step_), full) * 1.07;
      if (how[j] > 0) put(this.levels, LEVELS, Math.min(all, w) * this.woody[Math.floor(d[i * 12 + 5] / ROWS)], i, L < (full * f[i * 3 + 1]) / UNDER);
      if (L < lim * 0.95 && (how[j] > 0 || L < 15 + 3.5 * d[i * 12 + 3])) {
        const o = i * 12, h = d[o + 3], on = this.maps ? this.maps.touches(d[o], d[o + 1] + h / 2, d[o + 2], Math.hypot(h / 2, d[o + 4]), step_, 0.18) : 1;
        put(this.casts[on & 1 ? 0 : on & 2 ? 1 : 2], CASTS, Math.min(all, w * CAST_SHARE), i);
      }
    }
    this.far.n = m;
    this.farther.n = m2;
    for (const b of [...this.levels, ...this.casts.flat(), this.far, this.farther]) {
      for (const o of b.mesh) { o.visible = b.n > 0; (o.geometry as THREE.InstancedBufferGeometry).instanceCount = b.n; }
      if (b.n) b.ids.needsUpdate = true;
    }
  }

  /** Trees, draws and triangles at each level as the last update left them, for checking. */
  get stats(): Record<string, number[]> {
    const say = (b: Batch) => [b.n, b.mesh.reduce((s, o) => s + (b.n * (o.geometry.index!.count / 3)), 0)];
    return { ...Object.fromEntries(this.levels.map((b, i) => [`level${i}`, say(b)])), ...Object.fromEntries(this.casts.flat().map((b, i) => [`cast${i}`, say(b)])), close: (this.close ?? []).map(({ mesh }) => (mesh.visible ? (mesh.geometry as THREE.InstancedBufferGeometry).instanceCount : 0)), far: say(this.far), farther: say(this.farther), reach: [this.now.value.x, this.now.value.y] };
  }
}

// ------------------------------------------------------------------------------------------------ sums and shapes

const size = (h: number, r: number) => (Math.cbrt(h * r * r) / 6) ** 0.85;
const stays = (h: number) => Math.min(1.5, Math.max(0.30, (h / 18) ** 0.75));
const wants = (all: number, s: number, d: number, full: number) => all * Math.min(1.2, ((full * s) / d) ** FALL * 1.2);

const groves = (sp: Species) => kinds[sp.id].cards >= 1200; // small things need none

type Records = { grove: Uint8Array; apart: Uint8Array; snow: Uint8Array; n: number; xyz: Float32Array; h: Float32Array; r: Float32Array; kind: Uint8Array; seed: Uint8Array; rgb: Float32Array };
const blank = (n: number): Records => ({ n, grove: new Uint8Array(n), apart: new Uint8Array(n), snow: new Uint8Array(n), xyz: new Float32Array(n * 3), h: new Float32Array(n), r: new Float32Array(n), kind: new Uint8Array(n), seed: new Uint8Array(n), rgb: new Float32Array(n * 3) });

function read(raw: ArrayBuffer, n: number): Records {
  const f = new Float32Array(raw), b = new Uint8Array(raw), t = blank(n);
  const lin = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  for (let i = 0; i < n; i++) {
    const o = i * 20;
    for (let c = 0; c < 3; c++) { t.xyz[i * 3 + c] = f[i * 5 + c]; t.rgb[i * 3 + c] = lin(b[o + 16 + c]); }
    t.h[i] = b[o + 12] / 3;
    t.r[i] = b[o + 13] / 20;
    t.kind[i] = kinds[b[o + 14]] ? b[o + 14] : 0;
    t.seed[i] = b[o + 15];
    t.apart[i] = b[o + 19] & 127;
    t.snow[i] = b[o + 19] >> 7;
  }
  return t;
}

/** Squares of ground by number, for finding what stands near what. Two far-apart squares may share a number; it hardly shows. */
const BINS = 1 << 18;
const bin = (x: number, z: number, s: number) => ((Math.imul(Math.floor(x / s), 73856093) ^ Math.imul(Math.floor(z / s), 19349663)) >>> 0) % BINS;

/**
 * Far from where the photo was taken one record stands for a patch of canopy, and says how far it is to the next. The patch
 * is drawn as one tree while one fills it, then as a few on the slope its neighbours stand on, some of them of the
 * neighbours' kinds, and from there on as one picture of a whole grove, as broad as the patch and a little over.
 */
function part(t: Records, most: number): Records {
  const S = 45, crown = (i: number) => t.h[i] * (kinds[t.kind[i]].r / kinds[t.kind[i]].h);
  const patch = (i: number) => t.apart[i] || (t.r[i] > 2.2 * crown(i) ? t.r[i] * 1.77 : 0); // a world made before records said so
  let few = 5, sum = 0;
  const inGroves = (i: number, p: number) => groves(kinds[t.kind[i]]) && p * 0.72 > crown(i) * stand(kinds[t.kind[i]]).wide * 0.72;
  const share = (i: number) => {
    const p = patch(i);
    if (!p) return 1;
    if (inGroves(i, p)) return Math.max(1, Math.min(few - 1, Math.round((p * 0.72 / (crown(i) * stand(kinds[t.kind[i]]).wide * 1.6)) ** 2)));
    return Math.max(1, Math.min(few, Math.round((p / (2.3 * crown(i))) ** 2)));
  };
  for (; ; few--) { sum = 0; for (let i = 0; i < t.n; i++) sum += share(i); if (sum <= most || few < 2) break; }
  const head = new Int32Array(BINS).fill(-1), next = new Int32Array(t.n), out = blank(sum), r = mulberry(21);
  for (let i = 0; i < t.n; i++) { const b = bin(t.xyz[i * 3], t.xyz[i * 3 + 2], S); next[i] = head[b]; head[b] = i; }
  let o = 0;
  const put = (x: number, y: number, z: number, h: number, rr: number, kind: number, seed: number, from: number, grove = 0) => {
    out.xyz[o * 3] = x; out.xyz[o * 3 + 1] = y; out.xyz[o * 3 + 2] = z; out.h[o] = h; out.r[o] = rr; out.kind[o] = kind; out.seed[o] = seed; out.grove[o] = grove; out.snow[o] = t.snow[from];
    for (let c = 0; c < 3; c++) out.rgb[o * 3 + c] = t.rgb[from * 3 + c];
    o++;
  };
  for (let i = 0; i < t.n; i++) {
    const p = patch(i), k = share(i), x = t.xyz[i * 3], y = t.xyz[i * 3 + 1], z = t.xyz[i * 3 + 2], c0 = crown(i);
    if (!p) { put(x, y, z, t.h[i], t.r[i], t.kind[i], t.seed[i], i); continue; }
    const g = inGroves(i, p), each = p / Math.sqrt(k);
    if (k < 2) { put(x, y, z, t.h[i], g ? each * 0.72 : Math.min(c0 * 1.35, Math.max(c0 * 0.85, each * 0.62)), t.kind[i], t.seed[i], i, g ? 1 : 0); continue; }
    // the lie of the land, from the feet of the trees around
    let xx = 60, zz = 60, xz = 0, xy = 0, zy = 0, seen = 0, low = y, high = y;
    const near: number[] = [i];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let j = head[bin(x + a * S, z + b * S, S)]; j >= 0 && seen < 24; j = next[j]) {
      const dx = t.xyz[j * 3] - x, dz = t.xyz[j * 3 + 2] - z, dy = t.xyz[j * 3 + 1] - y, q = dx * dx + dz * dz;
      if (j === i || q > 4 * S * S) continue;
      const w = 1 / (1 + q / 400);
      xx += w * dx * dx; zz += w * dz * dz; xz += w * dx * dz; xy += w * dx * dy; zy += w * dz * dy;
      near.push(j); seen++; low = Math.min(low, y + dy); high = Math.max(high, y + dy);
    }
    const det = xx * zz - xz * xz, gx = (xy * zz - zy * xz) / det, gz = (zy * xx - xy * xz) / det, turn = r() * 6.28;
    for (let c = 0; c < k; c++) {
      const a = turn + c * 2.39996, q = p * 0.56 * Math.sqrt((c + 0.3 + r() * 0.6) / k), dx = Math.cos(a) * q, dz = Math.sin(a) * q;
      const from = c && r() < 0.35 ? near[Math.floor(r() * near.length)] : i, sp = kinds[t.kind[from]], h = (from === i ? t.h[i] : Math.min(t.h[from], t.h[i] * 1.15)) * (0.78 + 0.30 * r());
      const own = h * (sp.r / sp.h), grove = g && groves(sp), rr = (grove ? each * 0.72 : Math.min(own * 1.35, Math.max(own * 0.85, each * 0.62))) * (0.86 + 0.28 * r());
      put(x + dx, Math.min(high, Math.max(low, y + gx * dx + gz * dz)), z + dz, h, rr, t.kind[from], Math.floor(r() * 256), i, grove ? 1 : 0);
    }
  }
  return out;
}

/** How closed the wood is over each tree, 0 to 1: the crowns standing round it that reach as high. */
function crowding(t: Records): Float32Array {
  const S = 7, tall = [0, 5, 10, 16, 24], Q = tall.length, sum = new Float32Array(BINS * Q), out = new Float32Array(t.n);
  for (let i = 0; i < t.n; i++) {
    const b = bin(t.xyz[i * 3], t.xyz[i * 3 + 2], S) * Q, a = Math.PI * t.r[i] ** 2;
    for (let q = 0; q < Q && tall[q] < t.h[i]; q++) sum[b + q] += a;
  }
  for (let i = 0; i < t.n; i++) {
    let q = 0, s = 0;
    while (q + 1 < Q && tall[q + 1] < t.h[i] * 0.85) q++;
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) s += sum[bin(t.xyz[i * 3] + x * S, t.xyz[i * 3 + 2] + z * S, S) * Q + q] * (x || z ? 0.75 : 1);
    out[i] = Math.min(1, Math.max(0, (s - Math.PI * t.r[i] ** 2) / (S * S * 7) / 0.75));
  }
  return out;
}

/** The order that puts neighbours together, and where each square of ground begins in it. */
function tiles(t: Records): { order: Uint32Array; starts: number[] } {
  const of = new Int32Array(t.n), names = new Map<number, number>(), many: number[] = [];
  for (let i = 0; i < t.n; i++) {
    const k = (Math.floor(t.xyz[i * 3] / TILE) + 5000) * 10000 + Math.floor(t.xyz[i * 3 + 2] / TILE) + 5000;
    let q = names.get(k);
    if (q === undefined) { names.set(k, (q = many.length)); many.push(0); }
    many[(of[i] = q)]++;
  }
  const order = new Uint32Array(t.n), starts: number[] = [], at: number[] = [];
  let sum = 0;
  for (const m of many) { starts.push(sum); at.push(sum); sum += m; }
  for (let i = 0; i < t.n; i++) order[at[of[i]]++] = i;
  return { order, starts };
}

function cardGeometry(n: number): THREE.BufferGeometry {
  const p = new Float32Array(n * 12), ix = new Uint16Array(n * 6), g = new THREE.BufferGeometry();
  for (let i = 0; i < n; i++) {
    p.set([i, -1, -1, i, 1, -1, i, 1, 1, i, -1, 1], i * 12);
    ix.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 8), 2));
  g.setIndex(new THREE.BufferAttribute(ix, 1));
  return g;
}

/** Leaves, folded along the midrib or flat: which leaf a corner is of, how far across it (-1 to 1) and how far along. */
function leafGeometry(n: number, folded: boolean): THREE.BufferGeometry {
  const across = folded ? [-1, 0, 1] : [-1, 1], k = across.length, p: number[] = [], ix: number[] = [], g = new THREE.BufferGeometry();
  for (let i = 0; i < n; i++) {
    for (const along of [0, 1]) for (const x of across) p.push(i, x, along);
    for (let j = 0; j < k - 1; j++) { const o = i * k * 2 + j; ix.push(o, o + 1, o + 1 + k, o, o + 1 + k, o + k); }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((p.length / 3) * 2), 2));
  g.setIndex(ix);
  return g;
}

/** Tubes: which ring of the specimen a corner is on, and which way round. */
function barkGeometry(l: { limbs: number; sides: number; skip: number; thick: number }, round = l.limbs): THREE.BufferGeometry {
  const p: number[] = [], t: number[] = [], ix: number[] = [], g = new THREE.BufferGeometry();
  const tube = (at: number, rings: number[], sides: number) => {
    const base = p.length / 3;
    for (const k of rings) for (let s = 0; s <= sides; s++) { const a = (s / sides) * Math.PI * 2; p.push(at + k * RING_TEXELS, Math.cos(a), Math.sin(a)); t.push(s / sides, 0); }
    for (let i = 0; i < rings.length - 1; i++) for (let s = 0; s < sides; s++) { const o = base + i * (sides + 1) + s; ix.push(o, o + sides + 1, o + 1, o + 1, o + sides + 1, o + sides + 2); }
  };
  const ring = (n: number, skip: number) => { const o: number[] = []; for (let i = 0; i < n - 1; i += skip) o.push(i); o.push(n - 1); return o; };
  tube(TRUNK_AT, ring(RINGS, l.skip), l.sides);
  for (let i = 0; i < l.limbs; i++) tube(LIMB_AT + i * LRINGS * RING_TEXELS, ring(LRINGS, i < round ? l.skip : 2), i < round ? l.thick : 3);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2));
  g.setIndex(ix);
  return g;
}

function squareGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

// ------------------------------------------------------------------------------------------------ ?treerow, for looking at them

const DECK = 400;
/** Every kind in a row along x, 400 m up on a plain floor, two of each; ?treerow=5 is a wood of one of them, ?treerow=0,64 a row of some. */
function specimens(row: string): Records {
  const some = row.split(',').map(Number), one = row === '' || some.length > 1 ? -1 : some[0], all = some.length > 1 ? some.map((k) => kinds[k]) : Object.values(kinds), n = one < 0 ? all.length * 2 : 400, t = blank(n), r = mulberry(9);
  let x = 0;
  for (let i = 0; i < n; i++) {
    const sp = one < 0 ? all[i >> 1] : kinds[one], k = one < 0 ? 1 : 0.75 + r() * 0.5;
    x += i % 2 ? sp.r * 2.2 : sp.r + (i ? all[(i >> 1) - 1]?.r ?? 0 : 0) + 3;
    t.xyz.set(one < 0 ? [x, DECK, -0.0] : [(r() - 0.5) * sp.r * 45, DECK, -r() * sp.r * 45], i * 3);
    t.h[i] = sp.h * k; t.r[i] = sp.r * (one < 0 ? 1 : 0.8 + r() * 0.4); t.kind[i] = sp.id; t.seed[i] = i;
    t.rgb.set([0.050, 0.072, 0.024], i * 3);
  }
  return t;
}
function platform(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CircleGeometry(600, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: new THREE.Color(0.16, 0.17, 0.07), roughness: 1 }));
  m.position.y = DECK;
  m.receiveShadow = true;
  return m;
}
