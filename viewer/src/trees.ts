// Trees. A few specimens of each species that lives here are grown when the world opens (tree-grow.ts), and every tree is
// one of them, turned, stretched and tinted its own way. How a tree is drawn follows how large it looks:
//
//   near and middle   branches and sprays of leaf, looked up in one texture by the vertex shader, so all species at one
//                     level are one draw call. Sprays are in shuffled order: with distance the last ones shrink away while
//                     the rest grow to cover for them, smoothly, so nothing jumps from one level to the next.
//   far               a card that holds the same tree's colour, openness and the way its leaves face, photographed from
//                     twelve sides when the world opens. It is lit by the same light as the near ones, and takes over from
//                     them through a short dissolve.
//
// Shadows are cast by a thinner copy of the near trees, and by the cards of the far ones turned to face the sun.
import * as THREE from 'three/webgpu';
import {
  abs, atan, attribute, clamp, cos, cross, dFdx, dFdy, dot, exp2, float, floor, fract, fwidth, int, ivec2, length, log2, max, min, mix, mod, normalView,
  normalize, oneMinus, positionGeometry, positionView, positionViewDirection, positionWorld, pow, renderGroup, select, sign, sin, smoothstep, step, texture, textureLoad,
  time, transformNormalToView, uniform, uv, varying, vec2, vec3, vec4,
} from './nodes';
import type { Source, WorldDoc } from './load';
import { mulberry, noiseTexture } from './noise';
import type { Sky } from './sky';
import { lampLight } from './lamplight';
import { CARDS, CARD_TEXELS, KINDS, LIMBS, LIMB_AT, LRINGS, RINGS, RING_TEXELS, SPECIES, TEXELS, TRUNK_AT, bared, grove, grow, season, stand, turning, type Species } from './tree-grow';
import { SHEET, leafSheet } from './tree-sheet';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const VARS = 3; // specimens of each species
const ROWS = VARS + 1; // and a grove of them, which stands for a piece of far wood
const WIDE = 1024, HEAD = 4 * KINDS; // the texture of grown wood: a row of facts per species, then the specimens
const TILE = 160; // metres of ground looked over at once
const MOST = 330_000; // trees, once the far records are parted
const PER = 1023; // trees along a row of the texture of trees, three texels each
/** sprays, limbs, trunk sides and ring step of each level; then of the two that only cast shadows */
const LEVELS = [
  { cards: CARDS, limbs: LIMBS, sides: 9, skip: 1, thick: 4 }, { cards: 2100, limbs: 46, sides: 8, skip: 1, thick: 3 }, { cards: 1500, limbs: 34, sides: 7, skip: 1, thick: 3 }, { cards: 800, limbs: 22, sides: 6, skip: 2, thick: 3 },
  { cards: 440, limbs: 12, sides: 5, skip: 2, thick: 3 }, { cards: 230, limbs: 6, sides: 4, skip: 3, thick: 3 }, { cards: 100, limbs: 6, sides: 4, skip: 3, thick: 3 },
];
const CASTS = [{ cards: 460, limbs: 14, sides: 4, skip: 3, thick: 3 }, { cards: 100, limbs: 3, sides: 3, skip: 4, thick: 3 }];
const CAST_SHARE = 0.24;
const FALL = 1.15; // how fast sprays are let go with distance
const BUDGET = 210_000; // sprays drawn near and in the middle, all trees together
const CAST_FAR = 720; // past here the sun's maps hold nothing
const NEAR_CAST = 6, FAR_CAST = 7; // layers only the sun's cameras see
/** the far pictures: eight from the side, four from above, and one's size */
const ROUND = 8, ABOVE = 4, COLS = ROUND + ABOVE, CW = 112, TALL = 168, TILT = 0.72, SS = 2, PAD = 1.10;

/** Leaves hang every way at once, so a crown in the sun is darker than a wall of its leaves; and light goes round inside it, so its shade is lighter. */
const SUNLIT = 0.80, SHADE = 1.85;

/** The light a leaf lets through, on top of what it sends back. */
class LeafLight extends THREE.PhysicalLightingModel {
  constructor(private readonly own: N, private readonly glow: N, private readonly gloss: N) { super(); }
  override direct(data: N, builder: N): void {
    void builder;
    const { lightDirection, lightColor, reflectedLight } = data;
    reflectedLight.directDiffuse.addAssign(lightColor.mul(clamp(dot(normalView, lightDirection), 0, 1)).mul(this.own).mul(SUNLIT / Math.PI));
    // a leaf's wax, held low: these normals are the crown's more than the leaf's
    const half = normalize(lightDirection.add(positionViewDirection)), shine = pow(clamp(dot(normalView, half), 0, 1), 18).mul(this.gloss).mul(0.030);
    reflectedLight.directSpecular.addAssign(lightColor.mul(shine).mul(clamp(dot(normalView, lightDirection).mul(3), 0, 1)));
    const from = dot(normalView, lightDirection), toward = clamp(dot(positionViewDirection, lightDirection.negate()), 0, 1);
    const behind = clamp(from.mul(-0.6).add(0.3), 0, 1).mul(0.70).add(pow(toward, 5).mul(0.8));
    reflectedLight.directDiffuse.addAssign(lightColor.mul(this.glow).mul(behind).mul(SUNLIT / Math.PI));
  }
}

const unpack3 = (v: N): N => { const a = floor(v.div(65536)), r = v.sub(a.mul(65536)), b = floor(r.div(256)); return vec3(a, b, r.sub(b.mul(256))).div(255); };
const unpackDir = (v: N): N => unpack3(v).mul(2).sub(1);
/** a turn more than any tree is given says that snow lies under it */
const SNOWED = Math.PI * 2;
/** How much of a part is under snow: what faces up and has the sky over it. */
const snowed = (spin: N, up: N, open: N): N => step(6.2831, spin).mul(smoothstep(0.05, 0.75, up.add(open.sub(0.45).mul(0.9)))).mul(0.92);
const SNOW = vec3(0.74, 0.77, 0.82);
const hue = (tone: N): N => mix(vec3(1.10, 1.02, 0.80), vec3(0.94, 1.0, 0.94), tone);

interface Batch { mesh: THREE.Mesh[]; ids: THREE.InstancedBufferAttribute; n: number }

export class Trees {
  readonly group = new THREE.Group();
  count = 0;
  /** milliseconds spent planting, drawing leaves, photographing and standing, for checking */
  took: number[] = [];
  /** how far a middling tree keeps all its leaves, and how far it stays a tree and not a picture of one, metres */
  reach: [number, number] = [48, 140];
  data!: Float32Array; // x y z h  crown(-mirrored) slot seed spin  r g b crowd
  private facing!: Float32Array; // per tree: its species' spray count, its size, how far it stays a tree
  private tiles!: Float32Array; // per square of ground: first tree, end, middle, radius
  private tex!: THREE.DataTexture;
  private wood!: THREE.DataTexture;
  private tall = TALL; // texels of one far picture, foot to top
  private sheet!: THREE.DataTexture;
  private atlas!: THREE.RenderTarget;
  private present: number[] = [];
  /** the species as they stand this month */
  private sorts: Species[] = SPECIES;
  /** the season at every 40 m of height, from 4 km under the origin: spring climbs a mountain, and autumn comes down it */
  private when: ReturnType<typeof season>[] = [];
  private readonly levels: Batch[] = [];
  private readonly casts: Batch[] = [];
  private far!: Batch; // close enough to throw a shadow that shows
  private farther!: Batch;
  private last = new THREE.Vector3(1e9, 0, 0);
  private lastDir = new THREE.Vector3();
  private lastFov = 0;
  private readonly eye = uniform(new THREE.Vector3()).setGroup(renderGroup);
  /** full detail's distance, the picture's distance: today's, after zoom and budget */
  private readonly now = uniform(new THREE.Vector2(24, 150)).setGroup(renderGroup);

  static async load(src: Source, doc: WorldDoc, sky: Sky, renderer: THREE.WebGPURenderer): Promise<Trees> {
    const t = new Trees(), row = new URLSearchParams(globalThis.location?.search ?? '').get('treerow');
    if (!doc.trees && row === null) return t;
    const rec = row !== null ? specimens(row) : part(read(await src.bin(doc.trees!.file), doc.trees!.count), MOST);
    t.month(doc);
    const at = [performance.now()], lap = () => at.push(performance.now());
    t.plant(rec); lap();
    t.sheet = leafSheet(); lap();
    t.shoot(renderer); lap();
    t.stand(sky); lap();
    t.took = at.slice(1).map((v, i) => Math.round(v - at[i]));
    if (row !== null) t.group.add(platform());
    return t;
  }

  // -------------------------------------------------------------------------------------------- the numbers

  /** Leaves by the time of year here. */
  private month(doc: WorldDoc): void {
    const t = new Date(doc.time.utc), day = (t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5, s = season(doc.anchor.lat, doc.anchor.elevation, day);
    this.when = Array.from({ length: 200 }, (_, i) => season(doc.anchor.lat, doc.anchor.elevation + (i - 100) * 40, day));
    if (s.bare > 0.5) this.sorts = SPECIES.map((sp) => (turning(sp.id, 0) ? bared(sp) : sp));
  }

  private plant(rec: Records): void {
    const n = (this.count = rec.n), rows = Math.ceil(n / PER), d = (this.data = new Float32Array(PER * 3 * rows * 4)), f = (this.facing = new Float32Array(n * 3));
    const seen = new Uint8Array(KINDS);
    for (let i = 0; i < n; i++) seen[rec.kind[i]] = 1;
    this.present = SPECIES.filter((s) => seen[s.id]).map((s) => s.id);
    const slot = new Int32Array(KINDS).fill(0);
    this.present.forEach((k, i) => (slot[k] = i));
    const crowd = crowding(rec), rnd = mulberry(5), usual = [0.050, 0.072, 0.024];
    const { order, starts } = tiles(rec);
    for (let j = 0; j < n; j++) {
      const i = order[j], k = j * 12, sp = this.sorts[rec.kind[i]], s = rec.seed[i], light = 0.76 + 0.52 * rnd(), warm = (rnd() - 0.36) * 0.28, h = rec.h[i] * (0.97 + 0.06 * rnd()), r = rec.r[i], now = this.when[Math.min(199, Math.max(0, Math.round(rec.xyz[i * 3 + 1] / 40) + 100))];
      d[k] = rec.xyz[i * 3]; d[k + 1] = rec.xyz[i * 3 + 1]; d[k + 2] = rec.xyz[i * 3 + 2]; d[k + 3] = h;
      d[k + 4] = rnd() < 0.5 ? -r : r; d[k + 5] = slot[sp.id] * ROWS + (rec.grove[i] ? VARS : 0) + (rec.grove[i] ? 0 : 1) * Math.min(VARS - 1, Math.max(0, Math.floor((crowd[i] * 1.5 + ((s / 255) - 0.5) * 1.1) * VARS))); d[k + 6] = rnd(); d[k + 7] = rnd() * 6.283 + (rec.snow[i] ? SNOWED : 0);
      // half its kind's own green, half what the satellite saw there
      const grey = (sp.leaf[0] + sp.leaf[1] * 2 + sp.leaf[2]) / 4;
      const bare = sp !== SPECIES[sp.id], gold = now.autumn > 0 && !bare ? turning(sp.id, rnd()) : null, far = gold ? Math.min(1, now.autumn * (0.5 + 0.9 * rnd())) : 0;
      for (let c = 0; c < 3; c++) d[k + 8 + c] = bare ? sp.leaf[c] * (0.8 + 0.4 * light) * 0.80 : (sp.leaf[c] * 0.88 + grey * 0.12) * 0.80 * Math.min(1.5, Math.max(0.65, rec.rgb[i * 3 + c] / usual[c])) ** 0.5 * light * (1 + warm * [1, 0.15, -0.6][c]);
      if (gold) for (let c = 0; c < 3; c++) d[k + 8 + c] += (gold[c] * light * 0.72 - d[k + 8 + c]) * far;
      // up the hill the leaves are down, or not out yet, while they hang here: only the colour says so
      const early = !bare && turning(sp.id, 0) ? now.bare ** 1.5 * (0.5 + 0.5 * rnd()) : 0;
      if (early) for (let c = 0; c < 3; c++) d[k + 8 + c] += ([0.108, 0.096, 0.056][c] * light - d[k + 8 + c]) * early;
      // new leaves are thin and yellow, and no two trees are as far along
      const young = !bare && now.fresh > 0 && turning(sp.id, 0) ? now.fresh * (0.35 + 0.65 * rnd()) : 0;
      if (young) for (let c = 0; c < 3; c++) d[k + 8 + c] *= 1 + young * [1.8, 1.25, 0.1][c];
      d[k + 11] = rec.grove[i] ? 0.8 : crowd[i];
      f[j * 3] = sp.cards; f[j * 3 + 1] = size(h, r); f[j * 3 + 2] = stays(h);
    }
    starts.push(n);
    this.tiles = new Float32Array((starts.length - 1) * 6);
    for (let q = 0; q + 1 < starts.length; q++) {
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let i = starts[q]; i < starts[q + 1]; i++) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], d[i * 12 + c]); hi[c] = Math.max(hi[c], d[i * 12 + c] + (c === 1 ? d[i * 12 + 3] : 0)); }
      this.tiles.set([starts[q], starts[q + 1], (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 8], q * 6);
    }
    this.tex = new THREE.DataTexture(d, PER * 3, rows, THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true;

    const total = HEAD + this.present.length * ROWS * TEXELS, w = new Float32Array(WIDE * Math.ceil(total / WIDE) * 4);
    this.present.forEach((id, i) => {
      const sp = this.sorts[id];
      w.set([sp.r, sp.h, sp.cards, sp.form === 'palm' ? 1 : 0, ...sp.bark[0], sp.skin, ...sp.bark[1], sp.through, sp.gloss, sp.base, sp === SPECIES[id] ? 0 : 1, stand(sp).wide], i * 16);
      for (let v = 0; v < VARS; v++) grow(sp, v, w, HEAD + (i * ROWS + v) * TEXELS);
      if (groves(sp)) grove(sp, [0, 1, 2].map((v) => HEAD + (i * ROWS + v) * TEXELS), w, HEAD + (i * ROWS + VARS) * TEXELS);
    });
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

  /** A corner of a spray in its tree's own frame (metres, foot at 0), and what the leaf there is like. */
  private leafAt(slot: N, R: N, H: N, want: N, there: N = float(1)): { p: N; n: N; u: N; v: N; uv: N; occ: N; tone: N; sway: N } {
    const g = positionGeometry, card = int(g.x.add(0.5)), o = slot.mul(TEXELS).add(HEAD).add(card.mul(CARD_TEXELS));
    const t0 = this.at(o).toVar(), t1 = this.at(o.add(1)).toVar(), t2 = this.at(o.add(2)).toVar(), scale = pow(H.mul(R).mul(R), 1 / 3);
    const all = this.at(slot.div(ROWS).mul(4)).z;
    const keep = clamp(want.mul(1.06).sub(g.x).div(want.mul(0.12)), 0, 1), bigger = pow(all.div(min(want, all)), 0.44).mul(keep).mul(scale).mul(clamp(there.mul(1.2).sub(fract(g.x.mul(0.618034))).mul(5), 0, 1));
    const p = vec3(t0.x.mul(R), t0.y.mul(H), t0.z.mul(R)).add(t1.xyz.mul(g.y).add(t2.xyz.mul(g.z)).mul(bigger));
    const u = normalize(t1.xyz), v = normalize(t2.xyz), face = cross(u, v), open = unpackDir(t2.w);
    const n = normalize(open.add(face.mul(sign(dot(face, open))).mul(0.24)));
    const slice = floor(t1.w.div(16)), cell = t1.w.sub(slice.mul(16)), k = unpack3(t0.w);
    const along = g.z.mul(0.5).add(0.5), y = select(slice.greaterThan(0.5), slice.sub(1).add(along).div(5), along);
    const pad = 0.006, st = vec2(g.y.mul(0.5 - pad).add(0.5).add(cell.mod(SHEET)), oneMinus(y.mul(1 - 2 * pad).add(pad)).add(floor(cell.div(SHEET)))).div(SHEET);
    return { p, n, u, v, uv: st, occ: k.x, tone: k.y, sway: k.z };
  }

  /** A point on the skin of the trunk or a limb. */
  private barkAt(slot: N, R: N, H: N, there: N = float(1)): { p: N; n: N; run: N; occ: N; sway: N } {
    const g = positionGeometry, o = slot.mul(TEXELS).add(HEAD).add(int(g.x.add(0.5)));
    const t0 = this.at(o).toVar(), t1 = this.at(o.add(1)).toVar(), scale = pow(H.mul(R).mul(R), 1 / 3);
    const t = unpackDir(t1.x), a = normalize(unpackDir(t1.w)), b = cross(t, a), n = normalize(a.mul(g.y).add(b.mul(g.z))), k = unpack3(t1.y);
    return { p: vec3(t0.x.mul(R), t0.y.mul(H), t0.z.mul(R)).add(n.mul(t0.w.mul(scale).mul(there))), n, run: vec3(t1.z.mul(scale), t0.w.mul(scale), select(g.x.lessThan(LIMB_AT - 0.5), 2, 1)), occ: k.x, sway: k.z };
  }

  /** Bark: rgb its colour, a how far it stands out. `run`: metres along, radius, times the pattern goes round; `y`: share of the tree's height. */
  private barkSkin(slot: N, run: N, y: N): N {
    const s = int(slot.add(0.5)).div(ROWS).mul(4), light = varying(this.at(s.add(1))), dark = varying(this.at(s.add(2)));
    const skin = light.w, ang = uv().x.mul(run.z), up = run.x, look = (u: number, v: number) => texture(noiseTexture(), vec2(ang.mul(u), up.mul(v)));
    // furrows run up the trunk, broken here and there; plates are as wide as tall; smooth bark is scarred across
    const furrow = look(1, 0.20).g.mul(0.66).add(look(1, 0.42).b.mul(0.34)), plate = look(0.5, 0.5).g.mul(0.6).add(look(1.0, 1.1).b.mul(0.4));
    const rough = smoothstep(0.30, 0.72, mix(furrow, plate, clamp(skin.sub(1), 0, 1)));
    const scar = smoothstep(0.58, 0.70, look(0.25, 1.3).b), foot = smoothstep(0.20, 0.03, y).mul(oneMinus(rough));
    const smooth_ = oneMinus(max(scar, foot.mul(0.8))).mul(look(0.5, 0.3).r.mul(0.35).add(0.80));
    const rings = sin(up.mul(46).add(look(0.5, 0.2).r.mul(3))).mul(0.28).add(0.55).add(look(1, 1).b.sub(0.5).mul(0.7));
    // peeling bark (eucalyptus, big tropical trees): long pale and dark patches, no scars
    const peel = smoothstep(0.34, 0.62, look(0.5, 0.09).g.mul(0.7).add(look(1, 0.3).b.mul(0.3))).mul(0.62).add(0.38).mul(oneMinus(foot.mul(0.5)));
    const k = clamp(select(skin.greaterThan(3.5), peel, select(skin.greaterThan(2.5), rings, select(abs(skin.sub(1)).lessThan(0.5), smooth_, rough.mul(mix(float(0.72), float(1), smoothstep(0.05, 0.35, y)))))), 0, 1);
    return vec4(mix(dark.rgb, light.rgb, k), k);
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
  /** Sky lost to the trees standing round, less toward the top. */
  private crowded(crowd: N, y: N): N { return oneMinus(crowd.mul(oneMinus(smoothstep(0.05, 0.95, y))).mul(0.58)); }

  /** Leaf colour, shine and see-through, the same for near trees and pictures. */
  private dress(m: THREE.MeshStandardNodeMaterial, col: N, leaf: N, occ: N, gloss: N, through: N, up: N): void {
    // light that has been from leaf to leaf is greener than the sky it came from
    m.colorNode = vec4(col.mul(mix(vec3(1.22, 1.20, 0.72), vec3(1), smoothstep(0.05, 0.60, occ).max(oneMinus(leaf)))), 1);
    m.metalnessNode = float(0);
    m.roughnessNode = mix(float(0.92), float(0.58), gloss.mul(leaf)); // the sky in the leaves' wax
    m.aoNode = mix(pow(occ.clamp(0, 1), 0.46).mul(SHADE), pow(occ.clamp(0, 1), 0.72), oneMinus(leaf));
    m.emissiveNode = col.mul(occ).mul(lampLight(positionWorld, up.mul(14))); // `up`: 0 at the foot, 1 at the top, of a tree of usual height
    const glow = col.mul(vec3(1.35, 1.40, 0.45)).mul(through).mul(leaf).mul(smoothstep(0.12, 0.75, occ));
    m.setupLightingModel = () => new LeafLight(col, glow, gloss.mul(leaf)) as never;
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
    const H = a.w, R = abs(b.x), low = this.at(int(b.y.add(0.5)).div(ROWS).mul(4).add(3)).y.toVar(), base = H.mul(low).mul(0.85), half = H.sub(base).mul(0.5), q = this.eye.sub(vec3(a.x, a.y.add(base).add(half), a.z));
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

  private leafMaterial(sky: Sky, share: number): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
    const { a, b, c } = this.facts(), slot = int(b.y.add(0.5)), R = abs(b.x), H = a.w;
    const d = length(this.eye.sub(vec3(a.x, a.y.add(H.mul(0.5)), a.z))), all = this.at(slot.div(ROWS).mul(4)).toVar();
    const want = mix(this.want(all.z, H, R, d).mul(share), all.z.mul(1.2), all.w), L = this.leafAt(slot, R, H, want, share < 1 ? this.clear(a, b) : this.clear(a, b).mul(this.dissolve(a, b)));
    m.positionNode = this.place(sky, a, b, L.p, L.sway);
    const st = varying(L.uv), s = texture(this.sheet, st).bias(-0.8);
    if (share < 1) {
      m.colorNode = vec4(0, 0, 0, 1);
      m.maskShadowNode = s.a.greaterThan(0.5);
      m.shadowSide = THREE.DoubleSide;
      return m;
    }
    // an edge a pixel wide is let through in proportion, by grains that belong to the leaf; and where leaves are smaller than
    // a pixel the whole spray is, so that it looks like many small leaves and never like one large one
    const at = st.mul(384 * SHEET), grain = this.grain(at).toVar(), tiny = smoothstep(1.2, 3.4, max(length(dFdx(at)), length(dFdy(at)))).toVar();
    m.maskNode = s.a.greaterThan(grain.sub(0.5).mul(max(min(fwidth(s.a), 0.8).mul(0.8), tiny.mul(0.86))).add(0.5));
    const y = L.p.y.div(H), k = varying(vec4(L.occ, L.tone, this.crowded(c.w, y), y));
    // WebGPU carries sixteen things from corner to pixel, so odd numbers ride along in the fourth place
    const nM = varying(vec4(this.turn(b, L.n), this.at(slot.div(ROWS).mul(4).add(3)).x)), uM = varying(vec4(this.turn(b, L.u), this.at(slot.div(ROWS).mul(4).add(2)).w)), vM = varying(vec4(this.turn(b, L.v), b.w)), own = varying(vec4(c.rgb, all.w));
    const nW = nM.xyz, uW = uM.xyz, vW = vM.xyz, more = nM.w, thr = uM.w;
    const nm = s.gb.mul(2).sub(1.004), n = normalize(normalize(nW).add(uW.mul(nm.x).mul(0.75)).add(vW.mul(nm.y).mul(0.75)));
    m.normalNode = transformNormalToView(n);
    const leaf = smoothstep(0.17, 0.30, s.r);
    const col = mix(vec3(0.070, 0.052, 0.036), own.rgb.mul(hue(k.y)).mul(s.r.mul(1.25).add(0.22)).mul(k.y.mul(0.40).add(0.80)).mul(mix(float(1), grain.mul(0.9).add(0.55), tiny.mul(0.7))), leaf);
    const snow = snowed(vM.w, normalize(nW).y.add(k.y.mul(0.5)).sub(0.35).sub(own.w.mul(0.35)), k.x).toVar();
    this.dress(m, mix(col, SNOW, snow), leaf, k.x.mul(k.z), more, thr.mul(oneMinus(snow)), k.w);
    return m;
  }

  private barkMaterial(sky: Sky, caster: boolean): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshStandardNodeMaterial({ side: caster ? THREE.DoubleSide : THREE.DoubleSide });
    const { a, b, c } = this.facts(), slot = int(b.y.add(0.5)), B = this.barkAt(slot, abs(b.x), a.w, smoothstep(0.10, 0.22, caster ? this.clear(a, b) : min(this.clear(a, b), this.dissolve(a, b))));
    m.positionNode = this.place(sky, a, b, B.p, B.sway);
    if (caster) { m.colorNode = vec4(0, 0, 0, 1); return m; }
    const y = B.p.y.div(a.w), k = varying(vec3(B.occ, this.crowded(c.w, y), y));
    const face = varying(vec4(this.turn(b, B.n), b.w)), run = varying(B.run), skin = this.barkSkin(varying(b.y), run, k.z).toVar();
    m.normalNode = this.rough(transformNormalToView(normalize(face.xyz)), skin.a.mul(min(run.y.mul(0.07), 0.012)));
    m.colorNode = vec4(mix(skin.rgb, SNOW, snowed(face.w, normalize(face.xyz).y.mul(1.6).sub(0.5), float(0.45))), 1);
    m.roughnessNode = float(0.93);
    m.metalnessNode = float(0);
    m.aoNode = k.x.mul(k.y);
    return m;
  }

  // -------------------------------------------------------------------------------------------- pictures of the far ones

  /** Photograph every specimen into one sheet: on its left half how light, how leafy and how open; on its right the way it faces. */
  private shoot(renderer: THREE.WebGPURenderer): void {
    const kinds = this.present.length, W = COLS * CW * 2, CH = (this.tall = Math.min(TALL, Math.floor(8192 / (kinds * ROWS)))), H = kinds * ROWS * CH, big = { w: W * SS, h: ROWS * CH * SS };
    this.atlas = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.atlas.texture.colorSpace = THREE.NoColorSpace;
    this.atlas.texture.anisotropy = 2;
    const raw = new THREE.RenderTarget(big.w, big.h, { type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    raw.texture.colorSpace = THREE.NoColorSpace;
    const first = uniform(0), shots: number[] = [];
    for (let v = 0; v < ROWS; v++) for (let c = 0; c < COLS; c++) for (const side of [0, 1]) shots.push(v, c, side);
    const shotAttr = new THREE.InstancedBufferAttribute(new Float32Array(shots), 3);

    const broad = (slot: N): N => { const h = this.at(slot.div(ROWS).mul(4)).toVar(); return vec4(h.x.mul(select(slot.mod(ROWS).equal(VARS), this.at(slot.div(ROWS).mul(4).add(3)).w, 1)), h.yzw); };
    const stage = (p: N, slot: N, sh: N): { pos: N; q: N } => {
      const h = broad(slot), above = step(ROUND - 0.5, sh.y), az = mix(sh.y.div(ROUND), sh.y.sub(ROUND).div(ABOVE), above).mul(6.283185), el = above.mul(TILT);
      const fx = sin(az), fz = cos(az), q = p.sub(vec3(0, h.y.mul(0.5), 0));
      const x = q.x.mul(fz).sub(q.z.mul(fx)), f = q.x.mul(fx).add(q.z.mul(fz)), up = q.y.mul(cos(el)).sub(f.mul(sin(el))), out = f.mul(cos(el)).add(q.y.mul(sin(el)));
      const tall = h.y.mul(0.5).mul(cos(el)).add(h.x.mul(sin(el))).mul(1.05), u = x.div(h.x.mul(PAD)), w = up.div(tall);
      const cx = sh.y.add(sh.z.mul(COLS)).add(u.mul(0.47).add(0.5)), cy = sh.x.add(w.mul(0.48).add(0.5));
      return { pos: vec3(cx.mul(CW * SS), cy.mul(CH * SS), out), q: vec2(u, w) };
    };
    const film = (leafy: boolean): THREE.Mesh => {
      const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false, toneMapped: false });
      const sh = attribute('shot', 'vec3'), slot = int(first.add(sh.x).add(0.5)), h = broad(slot).toVar(), side = varying(sh.z);
      let n: N, k: N, tone: N, leaf: N, mask: N;
      if (leafy) {
        const L = this.leafAt(slot, h.x, h.y, h.z.mul(1.2)), s = texture(this.sheet, varying(L.uv)).bias(-0.5), c = stage(L.p, slot, sh), nm = s.gb.mul(2).sub(1.004), q = varying(c.q);
        m.positionNode = c.pos;
        n = normalize(normalize(varying(L.n)).add(varying(L.u).mul(nm.x).mul(0.75)).add(varying(L.v).mul(nm.y).mul(0.75)));
        k = varying(vec2(L.occ, L.tone));
        leaf = smoothstep(0.17, 0.30, s.r);
        tone = s.r.mul(1.25).add(0.22).mul(k.y.mul(0.40).add(0.80)).mul(0.5);
        tone = mix(float(0.3), tone, leaf);
        mask = s.a.greaterThan(0.5).and(abs(q.x).lessThan(1.05)).and(abs(q.y).lessThan(1.03));
      } else {
        const B = this.barkAt(slot, h.x, h.y), c = stage(B.p, slot, sh), q = varying(c.q);
        m.positionNode = c.pos;
        n = normalize(varying(B.n));
        k = varying(vec2(B.occ, 0));
        leaf = float(0);
        const col = this.barkSkin(varying(first.add(sh.x)), varying(B.run), varying(B.p.y.div(h.y))).rgb, light = varying(this.at(slot.div(ROWS).mul(4).add(1)));
        tone = dot(col, vec3(1)).div(max(dot(light.rgb, vec3(1)), 0.01)).clamp(0, 1);
        mask = abs(q.x).lessThan(1.05).and(abs(q.y).lessThan(1.03));
      }
      m.colorNode = vec4(mix(vec3(tone, leaf, k.x), n.mul(0.5).add(0.5), step(0.5, side)), 1);
      m.maskNode = mask;
      const g = new THREE.InstancedBufferGeometry(), src = leafy ? cardGeometry(CARDS) : barkGeometry(LEVELS[2]);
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
    m2.colorNode = texture(raw.texture, uv().flipY()).level(0);
    const page = new THREE.Mesh(new THREE.PlaneGeometry(1, 1 / kinds), m2);
    page.frustumCulled = false;
    print.add(page);

    const old = renderer.getRenderTarget(), cc = new THREE.Color(), ca = renderer.getClearAlpha(), tm = renderer.toneMapping, auto = renderer.autoClear;
    renderer.getClearColor(cc as never);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = false;
    const gen = this.atlas.texture;
    gen.generateMipmaps = false;
    renderer.setRenderTarget(this.atlas);
    renderer.clear();
    for (let i = 0; i < kinds; i++) {
      first.value = i * ROWS;
      renderer.setRenderTarget(raw);
      renderer.clear();
      renderer.render(set, cam);
      page.position.set(0.5, (i + 0.5) / kinds, 0);
      if (i === kinds - 1) gen.generateMipmaps = true; // once, when the last is in
      renderer.setRenderTarget(this.atlas);
      renderer.render(print, flat);
    }
    renderer.setRenderTarget(old);
    renderer.setClearColor(cc, ca);
    renderer.toneMapping = tm;
    renderer.autoClear = auto;
    raw.dispose();
    for (const o of [...set.children, page] as THREE.Mesh[]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
  }

  /** The card for a tree looked at along `to` (unit, from the tree to whoever looks): where a corner goes and where it is on the sheet. */
  private card(a: N, b: N, to: N): { p: N; st: N; f: N; right: N } {
    const g = positionGeometry, R = abs(b.x), l = max(length(to.xz), 1e-4), f = to.xz.div(l), high = atan(to.y, l);
    const above = step(b.z.mul(0.16).add(0.30), high), el = above.mul(TILT), cs = cos(el), sn = sin(el);
    const right = vec3(f.y, 0, f.x.negate()), up = vec3(f.x.mul(sn).negate(), cs, f.y.mul(sn).negate());
    const tall = a.w.mul(0.5).mul(cs).add(R.mul(sn)).mul(1.05);
    const p = vec3(a.x, a.y.add(a.w.mul(0.5)), a.z).add(right.mul(g.x.mul(R).mul(PAD))).add(up.mul(g.y.mul(tall)));
    // which side of the specimen is seen, once its turn and its mirroring are undone
    const c2 = cos(b.w), s2 = sin(b.w), m = sign(b.x), tx = f.x.mul(c2).add(f.y.mul(s2)).mul(m), tz = f.y.mul(c2).sub(f.x.mul(s2));
    const turn = atan(tx, tz).div(6.283185).add(1), n = mix(float(ROUND), float(ABOVE), above), view = mod(floor(turn.mul(n).add(0.5)), n).add(above.mul(ROUND));
    const st = vec2(view.add(g.x.mul(m).mul(0.47).add(0.5)).div(COLS * 2), b.y.add(g.y.mul(0.48).add(0.5)).div(this.present.length * ROWS));
    return { p, st, f, right };
  }

  private farMaterial(sky: Sky): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
    const { a, b, c } = this.facts(), slot = int(b.y.add(0.5)), head = slot.div(ROWS).mul(4), mid = vec3(a.x, a.y.add(a.w.mul(0.5)), a.z);
    const see = this.card(a, b, normalize(this.eye.sub(mid))), cast = this.card(a, b, normalize(vec3(sky.sunDir)));
    m.positionNode = see.p;
    m.castShadowPositionNode = cast.p;
    const page = (st: N) => texture(this.atlas.texture, st.flipY());
    m.maskShadowNode = page(varying(cast.st)).a.greaterThan(0.45);
    const st = varying(see.st), s = page(st).toVar(), n4 = page(st.add(vec2(0.5, 0))), al = max(s.a, 0.02);
    // small copies average leaf with sky: ask less of them, so far crowns keep their fill
    const px = fwidth(st).mul(vec2(COLS * 2 * CW, this.present.length * ROWS * this.tall)), lod = clamp(log2(max(px.x, px.y)), 0, 5);
    const odd = varying(vec4(oneMinus(this.dissolve(a, b)), this.at(head.add(3)).z, positionGeometry.y.mul(0.5).add(0.5), this.at(head.add(3)).x)), fade = odd.x, grain = this.grain(st.mul(vec2(COLS * 2 * CW, this.present.length * ROWS * this.tall)));
    // bare twigs are thinner than a texel: as many grains as there is twig
    const thin = odd.y;
    m.maskNode = s.a.greaterThan(mix(mix(float(0.45), float(0.30), lod.div(4).min(1)).add(grain.sub(0.5).mul(min(fwidth(s.a), 0.6)).mul(0.8)), grain.mul(0.85).add(0.08), thin)).and(fade.greaterThan(grain.mul(0.98)));
    const rgb = s.rgb.div(al), leaf = rgb.g, y = odd.z;
    const light = varying(this.at(head.add(1))), dark = varying(this.at(head.add(2)).w), more = odd.w, own = varying(vec4(c));
    const col = mix(light.rgb.mul(rgb.r), own.rgb.mul(rgb.r.mul(2)), leaf);
    const crowd = this.crowded(own.w, y), occ = rgb.b;
    const spin = varying(vec4(cos(b.w), sin(b.w), sign(b.x), b.w)), nt = n4.rgb.div(max(n4.a, 0.02)).mul(2).sub(1), nx = nt.x.mul(spin.z);
    const nw = normalize(vec3(nx.mul(spin.x).sub(nt.z.mul(spin.y)), nt.y, nx.mul(spin.y).add(nt.z.mul(spin.x))));
    m.normalNode = transformNormalToView(nw);
    const snow = snowed(spin.w, nw.y.add(rgb.r.mul(0.5)).sub(0.35).sub(thin.mul(0.35)), occ).toVar();
    this.dress(m, mix(col, SNOW, snow), leaf, occ.mul(crowd), more.mul(0.5), dark.mul(oneMinus(snow)), y);
    // a flat picture can't shade itself: sprays that see little sky see little sun, more so on the side turned from it
    const self = smoothstep(0.15, 0.68, occ.add(dot(nw, vec3(sky.sunDir)).mul(0.30))).mul(mix(float(0.45), float(1), leaf)).mul(mix(float(1), crowd, 0.5)).mul(mix(float(0.50), float(0.84), smoothstep(0.2, 0.55, dark))); // needles shade each other more than broad leaves do
    const thinly = dark.mul(0.42).mul(smoothstep(0.20, 0.60, occ)); // some sun comes through broad leaves all the same
    m.receivedShadowNode = ((shade: N) => shade.mul(max(self, thinly))) as never;
    m.receivedShadowPositionNode = positionWorld.add(vec3(sky.sunDir).mul(varying(abs(b.x)).mul(1.3)));
    m.shadowSide = THREE.DoubleSide;
    return m;
  }

  // -------------------------------------------------------------------------------------------- standing them up

  private stand(sky: Sky): void {
    const n = this.count;
    const batch = (geos: THREE.BufferGeometry[], mats: THREE.Material[], cap: number, layer?: number): Batch => {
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
        o.castShadow = layer !== undefined;
        o.receiveShadow = true;
        if (layer !== undefined) o.layers.set(layer);
        this.group.add(o);
        return o;
      });
      return { mesh, ids, n: 0 };
    };
    const leaf = this.leafMaterial(sky, 1), bark = this.barkMaterial(sky, false), leafCast = this.leafMaterial(sky, CAST_SHARE), barkCast = this.barkMaterial(sky, true);
    LEVELS.forEach((l, i) => this.levels.push(batch([cardGeometry(l.cards), barkGeometry(l)], [leaf, bark], Math.min(n, [600, 900, 1500, 3000, 6000, 12000, 24000][i]))));
    CASTS.forEach((l, i) => this.casts.push(batch([cardGeometry(l.cards), barkGeometry(l)], [leafCast, barkCast], Math.min(n, [3000, 30000][i]), NEAR_CAST)));
    const card = this.farMaterial(sky);
    this.far = batch([squareGeometry()], [card], n);
    this.farther = batch([squareGeometry()], [card], n);
    this.far.mesh[0].castShadow = true;
    this.far.mesh[0].layers.enable(FAR_CAST);
    // the sun's near map draws the thin copies; both of its maps draw the cards
    const cams = sky.sun.shadow as unknown as { getCamera(i: number): THREE.Camera };
    cams.getCamera(0).layers.enable(NEAR_CAST);
  }

  update(camera: THREE.PerspectiveCamera, force = false): void {
    if (!this.count) return;
    const e = camera.getWorldPosition(new THREE.Vector3()), dir = camera.getWorldDirection(new THREE.Vector3());
    this.eye.value.copy(e);
    const step_ = Math.max(1.5, Math.min(6, this.reach[0] * 0.12));
    if (!force && this.last.distanceTo(e) < step_ && this.lastDir.dot(dir) > 0.985 && Math.abs(this.lastFov - camera.fov) < 1) return;
    this.last.copy(e);
    this.lastDir.copy(dir);
    this.lastFov = camera.fov;
    const d = this.data, f = this.facing;
    const zoom = Math.min(4, Math.tan((25 * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360));
    // what lies outside the view is left out, except that what is near enough to throw a shadow into it still does
    const half = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * Math.hypot(1, camera.aspect)) + 0.24, cosH = Math.cos(Math.min(half, Math.PI));
    const most = this.reach[1] * zoom, near: number[] = [], how: number[] = [], out = this.far.ids.array as Float32Array, out2 = this.farther.ids.array as Float32Array, T = this.tiles;
    let m = 0, m2 = 0;
    for (let q = 0; q < T.length; q += 6) {
      const tx = T[q + 2] - e.x, ty = T[q + 3] - e.y, tz = T[q + 4] - e.z, tr = T[q + 5], D = Math.sqrt(tx * tx + ty * ty + tz * tz);
      if (D > tr + 110 && tx * dir.x + ty * dir.y + tz * dir.z < cosH * D - tr * 1.5) continue;
      if (D - tr > Math.max(CAST_FAR, most * 1.5 + step_)) { for (let i = T[q]; i < T[q + 1]; i++) out2[m2++] = i; continue; }
      for (let i = T[q]; i < T[q + 1]; i++) {
        const o = i * 12, h = d[o + 3], dx = d[o] - e.x, dy = d[o + 1] + h * 0.5 - e.y, dz = d[o + 2] - e.z, L = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const seen = dx * dir.x + dy * dir.y + dz * dir.z > cosH * L - h, lim = most * f[i * 3 + 2];
        if (L < lim + step_ && (seen || L < 110)) { near.push(i); how.push(seen ? L : -L); }
        if (seen && L > lim * 0.90 - step_) { if (L < CAST_FAR) out[m++] = i; else out2[m2++] = i; }
      }
    }
    // too much leaf for one frame: the pictures come nearer, and then every tree gives some leaf up
    let full = this.reach[0] * zoom, reach = most, sum = 0;
    const count = () => { sum = 0; for (let j = 0; j < near.length; j++) if (how[j] > 0 && how[j] < reach * f[near[j] * 3 + 2]) sum += wants(f[near[j] * 3], f[near[j] * 3 + 1], how[j], full) + 40; };
    count();
    if (sum > BUDGET) { reach *= Math.max(0.5, BUDGET / sum); count(); }
    if (sum > BUDGET) full *= (BUDGET / sum) ** (1 / FALL);
    this.now.value.set(full, reach);
    for (const b of [...this.levels, ...this.casts]) b.n = 0;
    const put = (set: Batch[], sizes: { cards: number }[], w: number, i: number) => {
      let l = sizes.length - 1;
      while (l > 0 && (sizes[l].cards < w || set[l].n >= set[l].ids.count)) l--;
      for (; l < set.length; l++) if (set[l].n < set[l].ids.count) { (set[l].ids.array as Float32Array)[set[l].n++] = i; return; }
    };
    for (let j = 0; j < near.length; j++) {
      const i = near[j], L = Math.abs(how[j]), all = f[i * 3], lim = reach * f[i * 3 + 2];
      if (how[j] > 0 && L > lim * 0.90 - step_ && L <= most * f[i * 3 + 2] * 0.90 - step_) out[m++] = i;
      if (L > lim + step_) continue;
      const w = wants(all, f[i * 3 + 1], Math.max(0.1, L - step_), full) * 1.07;
      if (how[j] > 0) put(this.levels, LEVELS, Math.min(all, w), i);
      if (L < lim * 0.95 && (how[j] > 0 || L < 15 + 3.5 * d[i * 12 + 3])) put(this.casts, CASTS, Math.min(all, w * CAST_SHARE), i);
    }
    this.far.n = m;
    this.farther.n = m2;
    for (const b of [...this.levels, ...this.casts, this.far, this.farther]) {
      for (const o of b.mesh) { o.visible = b.n > 0; (o.geometry as THREE.InstancedBufferGeometry).instanceCount = b.n; }
      if (b.n) b.ids.needsUpdate = true;
    }
  }

  /** Trees, draws and triangles at each level as the last update left them, for checking. */
  get stats(): Record<string, number[]> {
    const say = (b: Batch) => [b.n, b.mesh.reduce((s, o) => s + (b.n * (o.geometry.index!.count / 3)), 0)];
    return { ...Object.fromEntries(this.levels.map((b, i) => [`level${i}`, say(b)])), ...Object.fromEntries(this.casts.map((b, i) => [`cast${i}`, say(b)])), far: say(this.far), farther: say(this.farther), reach: [this.now.value.x, this.now.value.y] };
  }
}

// ------------------------------------------------------------------------------------------------ sums and shapes

const size = (h: number, r: number) => (Math.cbrt(h * r * r) / 6) ** 0.85;
const stays = (h: number) => Math.min(1.5, Math.max(0.30, (h / 18) ** 0.75));
const wants = (all: number, s: number, d: number, full: number) => all * Math.min(1.2, ((full * s) / d) ** FALL * 1.2);

const groves = (sp: Species) => SPECIES[sp.id].cards >= 1200; // small things need none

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
    t.kind[i] = Math.min(b[o + 14], KINDS - 1);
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
  const S = 45, crown = (i: number) => t.h[i] * (SPECIES[t.kind[i]].r / SPECIES[t.kind[i]].h);
  const patch = (i: number) => t.apart[i] || (t.r[i] > 2.2 * crown(i) ? t.r[i] * 1.77 : 0); // a world made before records said so
  let few = 5, sum = 0;
  const inGroves = (i: number, p: number) => groves(SPECIES[t.kind[i]]) && p * 0.72 > crown(i) * stand(SPECIES[t.kind[i]]).wide * 0.72;
  const share = (i: number) => {
    const p = patch(i);
    if (!p) return 1;
    if (inGroves(i, p)) return Math.max(1, Math.min(few - 1, Math.round((p * 0.72 / (crown(i) * stand(SPECIES[t.kind[i]]).wide * 1.6)) ** 2)));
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
      const from = c && r() < 0.35 ? near[Math.floor(r() * near.length)] : i, sp = SPECIES[t.kind[from]], h = (from === i ? t.h[i] : Math.min(t.h[from], t.h[i] * 1.15)) * (0.78 + 0.30 * r());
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

/** Tubes: which ring of the specimen a corner is on, and which way round. */
function barkGeometry(l: { limbs: number; sides: number; skip: number; thick: number }): THREE.BufferGeometry {
  const p: number[] = [], t: number[] = [], ix: number[] = [], g = new THREE.BufferGeometry();
  const tube = (at: number, rings: number[], sides: number) => {
    const base = p.length / 3;
    for (const k of rings) for (let s = 0; s <= sides; s++) { const a = (s / sides) * Math.PI * 2; p.push(at + k * RING_TEXELS, Math.cos(a), Math.sin(a)); t.push(s / sides, 0); }
    for (let i = 0; i < rings.length - 1; i++) for (let s = 0; s < sides; s++) { const o = base + i * (sides + 1) + s; ix.push(o, o + sides + 1, o + 1, o + 1, o + sides + 1, o + sides + 2); }
  };
  const ring = (n: number, skip: number) => { const o: number[] = []; for (let i = 0; i < n - 1; i += skip) o.push(i); o.push(n - 1); return o; };
  tube(TRUNK_AT, ring(RINGS, l.skip), l.sides);
  for (let i = 0; i < l.limbs; i++) tube(LIMB_AT + i * LRINGS * RING_TEXELS, ring(LRINGS, Math.min(l.skip, 2)), l.thick);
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
/** Every species in a row along x, 400 m up on a plain floor, two of each; ?treerow=5 is a wood of one species. */
function specimens(row: string): Records {
  const one = row === '' ? -1 : Number(row), n = one < 0 ? KINDS * 2 : 400, t = blank(n), r = mulberry(9);
  let x = 0;
  for (let i = 0; i < n; i++) {
    const sp = SPECIES[one < 0 ? i >> 1 : one], k = one < 0 ? 1 : 0.75 + r() * 0.5;
    x += i % 2 ? sp.r * 2.2 : sp.r + (i ? SPECIES[(i >> 1) - 1]?.r ?? 0 : 0) + 3;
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
