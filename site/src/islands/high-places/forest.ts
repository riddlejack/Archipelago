// The forest as trees with a trunk, boughs and leaves (Jack, November 5, late night: "they're 2D images that just
// face you all the time ... if I fly into one it lowers in front of me ... upgrade the trees the same way that we
// have in the town square"). The same surveyed crowns as the cards before (trees.ts surveyForest: their places,
// heights, kinds, leaf colours, dawn and the stand's shade, so the forest keeps the colour it was tuned to), each now
// stood as one of eight trees grown as the town square's are (forest-grow.ts: three spruce, two silver fir, three
// beech), turned and scaled to its crown.
//
// Three looks a tree, by its size on the screen, each handing over to the next without a jump:
//   near   every card and every bough, each card fixed in the crown (none turns to the eye);
//   middle the same tree with fewer cards, each larger about its own foot, so the crown keeps its area (a card's
//          share of the screen held about steady: `keep` falls with the square of the tree's size on screen); its
//          stem only, the boughs then being under a pixel;
//   far    once the tree is under HAND px tall: one card turned to the eye showing the tree as drawn from the four
//          nearest of 64 directions (forest-bake.ts, hemi-octahedral), painted from the same tree at load. Between
//          middle and far the two are dissolved pixel by pixel over a band of sizes (each pixel is one or the
//          other), so the far card never pops, and a tree large enough to fly into is always the grown one.
// The near and middle trees are picked on the page's thread from a grid of cells each time the eye moves (cheap:
// the cells out of range or out of view are passed over whole), into one instanced draw for each tree and level;
// the far cards are one static draw of every tree, whose vertex shader folds away those the grown trees have taken.
// The grown trees are left out of the lake's mirror (its layer), where every tree is its far card.
// `?forest3d=0` puts the cards back (trees.ts).
import * as THREE from 'three/webgpu';
import {
  abs, attribute, cameraPosition, clamp, cos, cross, dot, float, floor as nodeFloor, fract, fwidth, length, log2, max, min, mix,
  normalize, positionGeometry, screenCoordinate, sin, smoothstep, step, texture, uniform, uniformArray, varying, vec2, vec3, vec4,
} from 'three/tsl';
import type { IslandContext } from '../types';
import type { Cut } from './cut';
import { growInstances } from '../kit/plants/batch';
import { coverOver, leafCoverage, type Env } from './light';
import { ATLAS_PX, sharedLeafAtlas } from './near-atlas';
import { surveyForest, stoodCrowns, CROWN_TINT, STAND_FLOOR, type ForestTree, type Trees } from './trees';
import { growTree, LEAF_STRIDE, REF, SPECIES, VARIANTS, WOOD_STRIDE, type Grown, type Species } from './forest-grow';
import { frameFrame, frameSize, GRID, TONE_MAX } from './forest-bake';

/** The layer the grown trees are on: the lake's mirror leaves it out (def.ts water.mirror.leaveOut). */
export const FOREST_LAYER = 6;
/** Px of a tree's height (CSS px: device px over the screen's pixel ratio) where its far card takes over: grown
 *  above HAND[1], the card under HAND[0]. (Until November 6 in device px, so his 2x window grew every tree within
 *  700 m: the far cards, fitted to the tree in frames taller than wide, hold up to twice the size they did.) */
const HAND: [number, number] = [195, 230];
/** Device px per metre (of the reference tree) at which every card is kept; under it `keep` falls with the square. */
const FULL_PX = 44;
/** the fewest of a tree's cards kept (as a share), and the most a card is grown (the two go together: the crown keeps
 *  its area). Until November 6 a twentieth of the cards each grown four and a half times: the crowns swelled past
 *  their own outline in long shards, and the far cards beside them were the better trees. */
const KEEP_MIN = 0.25, GROW_MAX = 2;
/** the shares of cards the middle levels draw (each tree goes to the smallest that holds what it keeps) */
const TIERS = [1, 0.66, 0.44, 0.33];
/** device px per metre at which a tree's boughs are drawn (under it, the stem alone): a bough two px across (at 45,
 *  under one, they drew as dotted lines across the stand) */
const BOUGH_PX = 90;
/** and under this its stem is a plain post */
const STEM_PX = 24;
/** share of conifers that are silver fir (the rest spruce; nobody surveyed which) */
const FIR_SHARE = 0.3;
const CELL = 48;
/** metres square of a block of far cards: each block one draw, culled whole outside the view (the lake's mirror
 *  culls by its own), the nearer blocks drawn first */
const FAR_BLOCK = 800;
/** what each grown draw holds from the start (trees), so none grows while the island is shown: well over the most
 *  any view has needed (window.__island ... userData.forest.peaks(), November 6: the hand-over, the benches' views,
 *  low flights over the slopes) */
const RESERVE = { leaf: [96, 192, 256, 512], wood: [192, 384, 1024] };
/** the light kept deepest in a crown (the town square's leaves keep 0.46; the forest is seen from farther, where its
 *  crowns read as the cards' did at about this) */
const INNER = 0.6;
/** FAR TRUNKS (litOnce, the far cards): `?fartrunk=old` the far cards' bark as before (the leaves' light, the sheet's
 *  bark-or-leaf at its middle, the leaves' coverage) */
const FAR_TRUNK_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('fartrunk') === 'old';
/** FAR TRUNKS: the grown stem's mean under its streaks (woodMat: 0.66 to 1.16 over the streak noise) */
const STEM_MEAN = 0.91;
/** and a gain on the leaves: measured beside the cards at the opening, mid and close views, the grown forest's lit
 *  and shaded crowns were 7 to 12 per cent darker (the cards' sheets kept more of a crown open to the sky) */
const GAIN = 1.18;
/** a far card's frames' size (forest-bake.ts frameSize): coarser on a small screen only (a 1080p one, his Dell, has
 *  the fine ones since November 6: the coarse ones were four times magnified there at the hand-over) */
const framePx = () => (typeof window !== 'undefined' && window.innerWidth * window.devicePixelRatio * window.innerHeight * window.devicePixelRatio < 1.2e6 ? 64 : 128);

/** per tree: foot xyz, yaw | scale y, scale across, variant, broadleaf | leaf rgb, above | ground's rise x, z, spacing, dawn (all) | dawn (top), seed, -, - */
const STRIDE = 20;
const ATTRS = ['iFoot', 'iSize', 'iLeaf', 'iGnd', 'iMisc'];

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** The variants in order (spruce, fir, beech), their species and first index. */
const LIST: { species: Species; variant: number }[] = SPECIES.flatMap((s) => Array.from({ length: VARIANTS[s] }, (_, v) => ({ species: s, variant: v })));
const FIRST: Record<Species, number> = { spruce: 0, fir: VARIANTS.spruce, beech: VARIANTS.spruce + VARIANTS.fir };

/** Grow the eight trees (on this thread: about 30 ms) and paint their far frames in workers. */
async function library(frame: number) {
  const grown = LIST.map(({ species, variant }) => growTree(species, variant));
  const atlas = sharedLeafAtlas().image.data as Uint8Array;
  const n = Math.max(2, Math.min(grown.length, (navigator.hardwareConcurrency || 4) - 2));
  const out: { look: Uint8Array; facing: Uint8Array; fits: Float32Array }[] = new Array(grown.length);
  const jobs = grown.map((_, k) => k);
  await Promise.all(Array.from({ length: n }, async () => {
    let w: Worker | null = null;
    try {
      w = new Worker(new URL('./forest-bake.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      w = null;
    }
    if (w) w.postMessage({ atlas, atlasPx: ATLAS_PX, frame });
    for (let k = jobs.shift(); k !== undefined; k = jobs.shift()) {
      if (!w) {
        const { bakeTree } = await import('./forest-bake');
        out[k] = bakeTree(grown[k], atlas, ATLAS_PX, frame);
        continue;
      }
      const ww = w;
      out[k] = await new Promise((done, fail) => {
        ww.onmessage = (ev) => done(ev.data);
        ww.onerror = (ev) => { ev.preventDefault?.(); fail(new Error('forest-bake worker failed')); };
        ww.postMessage({ grown: grown[k] });
      }).catch(async () => (await import('./forest-bake')).bakeTree(grown[k], atlas, ATLAS_PX, frame)) as { look: Uint8Array; facing: Uint8Array; fits: Float32Array };
    }
    w?.terminate();
  }));
  // the frames in one sheet each: the eight trees four across, two down
  const [fw, fh] = frameSize(frame);
  const sideW = GRID * fw, sideH = GRID * fh, cols = 4, rows = Math.ceil(grown.length / cols);
  const W = sideW * cols, H = sideH * rows;
  const sheet = (pick: (k: number) => Uint8Array) => {
    const px = new Uint8Array(W * H * 4);
    grown.forEach((_, k) => {
      const src = pick(k), ox = (k % cols) * sideW, oy = Math.floor(k / cols) * sideH;
      for (let y = 0; y < sideH; y++) px.set(src.subarray(y * sideW * 4, (y + 1) * sideW * 4), ((oy + y) * W + ox) * 4);
    });
    const t = new THREE.DataTexture(px, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 1;
    t.needsUpdate = true;
    return t;
  };
  return { grown, look: sheet((k) => out[k].look), facing: sheet((k) => out[k].facing), fits: out.map((o) => o.fits), cols, rows, fw, fh };
}

/** One draw: a grown tree's foliage or wood at one level, its trees as instances (nearest first). */
class Batch {
  mesh: THREE.Mesh;
  data: Float32Array;
  count = 0;
  /** the most it has held (the lab's readout: window.__island ... userData.forest.peaks()) */
  peak = 0;
  cap: number;
  constructor(private readonly vbuf: THREE.InterleavedBuffer, private readonly attrs: [string, number, number][], private readonly index: THREE.BufferAttribute, private readonly range: number, material: THREE.Material, private readonly from = 0, cap = 64) {
    this.cap = cap;
    this.data = new Float32Array(cap * STRIDE);
    this.mesh = new THREE.Mesh(this.geometry(), material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.layers.set(FOREST_LAYER);
  }
  private geometry(): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    for (const [name, size, offset] of this.attrs) g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.vbuf, size, offset));
    g.setIndex(this.index);
    g.setDrawRange(this.from, this.range);
    const ib = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1);
    ib.setUsage(THREE.DynamicDrawUsage);
    ATTRS.forEach((name, k) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(ib, 4, k * 4)));
    g.instanceCount = 0;
    return g;
  }
  begin() { this.count = 0; }
  push(src: Float32Array, row: number) {
    if (this.count === this.cap) {
      this.cap *= 2;
      const d = new Float32Array(this.cap * STRIDE);
      d.set(this.data);
      this.data = d;
      // a larger instance buffer on the same geometry (the plant kit's GROWTH: a new geometry's dispose freed the
      // shared vertices a render object still held)
      growInstances(this.mesh.geometry as THREE.InstancedBufferGeometry, this.data, STRIDE, ATTRS).setUsage(THREE.DynamicDrawUsage);
    }
    this.data.set(src.subarray(row * STRIDE, row * STRIDE + STRIDE), this.count * STRIDE);
    this.count++;
  }
  end() {
    const g = this.mesh.geometry as THREE.InstancedBufferGeometry;
    g.instanceCount = this.count;
    this.peak = Math.max(this.peak, this.count);
    this.mesh.visible = this.count > 0;
    if (this.count > 0) {
      const buf = (g.getAttribute('iFoot') as THREE.InterleavedBufferAttribute).data;
      buf.clearUpdateRanges();
      buf.addUpdateRange(0, this.count * STRIDE);
      buf.needsUpdate = true;
    }
  }
}

export async function createForest(cut: Cut, env: Env, ctx: IslandContext | null, o: { skipNear?: boolean } = {}): Promise<Trees | null> {
  const frame = framePx();
  const libP = library(frame);
  const survey = await surveyForest(cut, o);
  if (!survey) return null;
  // the trees block by block (FAR_BLOCK), each block's own in the survey's order (nearest the tripod first)
  const bgx = Math.ceil(cut.W / FAR_BLOCK), bgz = Math.ceil(cut.D / FAR_BLOCK);
  const blockOf = (q: ForestTree) => Math.min(bgz - 1, Math.max(0, Math.floor((q.z + cut.D / 2) / FAR_BLOCK))) * bgx + Math.min(bgx - 1, Math.max(0, Math.floor((q.x + cut.W / 2) / FAR_BLOCK)));
  const list = survey.list.map((q, k) => ({ q, k, b: blockOf(q) })).sort((a, b) => a.b - b.b || a.k - b.k).map((e) => e.q);
  const n = list.length;
  const { foot, dims, leaf, gnd } = survey.attrsOf(list);

  // ---- every tree's row (STRIDE floats), which the far cards read as they are and the grown draws copy
  const rows = new Float32Array(n * STRIDE);
  const species = new Uint8Array(n);
  /** world centre of the crown (x, y, z) and height, for the picking */
  const at = new Float32Array(n * 4);
  const crowns = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) {
    const q = list[k];
    const conifer = q.conifer;
    const sp: Species = conifer ? (hash(q.id * 0.913 + 0.27) < FIR_SHARE ? 'fir' : 'spruce') : 'beech';
    const vi = FIRST[sp] + Math.min(VARIANTS[sp] - 1, Math.floor(hash(q.id * 1.731 + 0.61) * VARIANTS[sp]));
    const h = dims[k * 4 + 1] / 1.03; // (trees.ts stood the card 1.03 of the tree's height)
    const sy = h / REF[sp].h;
    // the crown's breadth as the cards had it (their width over the share of it the drawing fills), kept within a
    // third of the grown tree's own proportions
    const wide = dims[k * 4] * 2 * (conifer ? 0.34 : 0.44) / 0.5;
    const sxz = Math.min(1.35 * sy, Math.max(0.75 * sy, wide / 2 / REF[sp].r));
    crowns[k * 3] = q.x; crowns[k * 3 + 1] = q.z; crowns[k * 3 + 2] = sxz * REF[sp].r;
    const o2 = k * STRIDE;
    rows[o2] = foot[k * 4]; rows[o2 + 1] = foot[k * 4 + 1]; rows[o2 + 2] = foot[k * 4 + 2]; rows[o2 + 3] = hash(q.id * 0.37 + 0.11) * Math.PI * 2;
    rows[o2 + 4] = sy; rows[o2 + 5] = sxz; rows[o2 + 6] = vi; rows[o2 + 7] = conifer ? 0 : 1;
    rows.set(leaf.subarray(k * 4, k * 4 + 4), o2 + 8);
    rows[o2 + 12] = gnd[k * 4]; rows[o2 + 13] = gnd[k * 4 + 1]; rows[o2 + 14] = gnd[k * 4 + 2]; rows[o2 + 15] = foot[k * 4 + 3];
    rows[o2 + 16] = dims[k * 4 + 3]; rows[o2 + 17] = hash(q.id * 2.17 + 0.5); rows[o2 + 18] = h; rows[o2 + 19] = 0;
    species[k] = vi;
    at[k * 4] = foot[k * 4]; at[k * 4 + 1] = foot[k * 4 + 1] + h * 0.6; at[k * 4 + 2] = foot[k * 4 + 2]; at[k * 4 + 3] = h;
  }

  stoodCrowns.set(cut, crowns);

  // ---- the grid of cells, each with its trees and its tallest
  const x0 = -cut.W / 2, z0 = -cut.D / 2, gx = Math.ceil(cut.W / CELL), gz = Math.ceil(cut.D / CELL);
  const cellOf = (x: number, z: number) => Math.min(gz - 1, Math.max(0, Math.floor((z - z0) / CELL))) * gx + Math.min(gx - 1, Math.max(0, Math.floor((x - x0) / CELL)));
  const start = new Int32Array(gx * gz + 1), tall = new Float32Array(gx * gz), lowY = new Float32Array(gx * gz).fill(1e9), highY = new Float32Array(gx * gz).fill(-1e9);
  const cellK = new Int32Array(n);
  for (let k = 0; k < n; k++) { const c = cellOf(at[k * 4], at[k * 4 + 2]); cellK[k] = c; start[c + 1]++; }
  for (let c = 0; c < gx * gz; c++) start[c + 1] += start[c];
  const members = new Int32Array(n), fill = start.slice(0, gx * gz);
  for (let k = 0; k < n; k++) {
    const c = cellK[k];
    members[fill[c]++] = k;
    tall[c] = Math.max(tall[c], at[k * 4 + 3]);
    lowY[c] = Math.min(lowY[c], rows[k * STRIDE + 1]);
    highY[c] = Math.max(highY[c], rows[k * STRIDE + 1] + at[k * 4 + 3]);
  }

  const lib = await libP;
  const V = lib.grown.length;
  /** per variant: the frames' centre (x, y, z) and half side, metres in the grown tree's own frame */
  const frames = lib.grown.map((g) => { const f = frameFrame(g.box); return new THREE.Vector4(f.centre[0], f.centre[1], f.centre[2], f.half); });
  /** per variant: the tree's reach round its middle across (metres) and its half height, for the far card's size */
  const reach = lib.grown.map((g, k) => {
    const c = frames[k], b = g.box;
    // (and for a conifer, where its crown is widest, as a share of the card's height from its foot, and how wide the
    // card need be at the top seen level: the card tapers above the crown's foot to the spire)
    const conifer = g.species !== 'beech';
    return new THREE.Vector4(Math.max(b[3] - c.x, c.x - b[0], b[5] - c.z, c.z - b[2]) * 0.96, (b[4] - b[1]) / 2 * 1.01, conifer ? -0.3 : 0.2, conifer ? (g.species === 'fir' ? 0.4 : 0.22) : 0.92);
  });
  const barks = lib.grown.map((g) => { const b = new THREE.Vector4(g.wood[8], g.wood[9], g.wood[10], 0); return b; });

  // ---- shared nodes
  const uPxK = uniform(1000);
  const uMirror = uniform(0).onObjectUpdate(({ camera }) => ((camera as THREE.Camera | null)?.name === 'mirror camera' ? 1 : 0));
  const iFoot = attribute('iFoot', 'vec4'), iSize = attribute('iSize', 'vec4'), iLeaf = attribute('iLeaf', 'vec4');
  const iGnd = attribute('iGnd', 'vec4'), iMisc = attribute('iMisc', 'vec4');
  const hWorld = iMisc.z;
  const yaw = iFoot.w;
  const cy = cos(yaw), sy0 = sin(yaw);
  /** a vector of the grown tree's frame turned to the world's (yaw about y) */
  const turn = (v: any) => vec3(v.x.mul(cy).add(v.z.mul(sy0)), v.y, v.z.mul(cy).sub(v.x.mul(sy0)));
  /** and back */
  const unturn = (v: any) => vec3(v.x.mul(cy).sub(v.z.mul(sy0)), v.y, v.z.mul(cy).add(v.x.mul(sy0)));
  const scale3 = vec3(iSize.y, iSize.x, iSize.y);
  const crownCentre = iFoot.xyz.add(vec3(0, hWorld.mul(0.6), 0));
  // the tree's size on the screen, as the picking reckons it (update, below)
  const sizeOnScreen = () => {
    const d = max(length(cameraPosition.sub(crownCentre)), 1);
    const s = uPxK.div(d);
    return { s, hp: s.mul(hWorld) };
  };
  /** at the governor's floor (weak machines only) the far cards take over at HAND times this (THE FLOOR, governor.ts) */
  const uHandK = uniform(1);
  /** 1 the grown tree, 0 the far card; dissolved between */
  const grownShare = (hp: any) => smoothstep(uHandK.mul(HAND[0]), uHandK.mul(HAND[1]), hp);
  /** a pixel's threshold for the dissolve (interleaved gradient noise: neighbouring pixels far apart in it) */
  const ign = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715)))));
  const isBroad = iSize.w;
  const tintOf = (leafRgb: any) => {
    const out = smoothstep(0.2, 0.6, leafRgb.y.sub(leafRgb.z).div(max(leafRgb.y, 1e-4)));
    const kindTint = mix(vec3(...CROWN_TINT.conifer), vec3(...CROWN_TINT.broadleaf), isBroad);
    return mix(vec3(1, 1, 1), kindTint, out);
  };
  /** What of the forest's light (trees.ts, as the cards had it) is the tree's own, worked out once a vertex: the sun's
   *  reach down the stand (metres from the top), the softness of its edge, and whether the morning's sun has reached
   *  the tree's foot and its top (0..1). */
  const perTree = () => {
    const has = (m: any) => smoothstep(m.sub(1.5), m.add(3.0), env.uMinute as any);
    return vec4(env.sunDepth(iGnd.xy, iGnd.z).add(iLeaf.w), hWorld.mul(0.08).add(2.5), has(iGnd.w), has(iMisc.x));
  };
  /** the light on a leaf or the bark: the stand's shade and the dawn by how high up the tree (`high` 0..1, `t` from
   *  perTree, `h` the tree's height), the island's foliage rule for the rest */
  const lit = (albedo: any, facing: any, high: any, open: any, bark: any, t: any, h: any) => {
    const below = high.oneMinus().mul(h);
    const stand = max(smoothstep(below.sub(t.y), below.add(t.y), t.x), STAND_FLOOR);
    const reached = mix(t.z, t.w, smoothstep(0.3, 0.8, high));
    const sun = reached.mul(stand).mul(mix(0.8, 1.0, open));
    const leafLit = env.foliage(albedo, facing, { ao: mix(0.5, 1.0, open), sun, wrap: 0.6 });
    // (the bark lifted off black: a stem in the stand's shade takes the sky's light round it, as Holy Cities' kit
    // trees needed under the dome: reference-kit-trees-under-env-light)
    // (and less of the sky low on the stem, under the stand's crowns)
    const barkAo = mix(0.3, 0.75, open).mul(mix(0.5, 1.0, high));
    const barkLit = env.foliage(albedo, facing, { ao: barkAo, sun: sun.mul(0.8), wrap: 0.3, sheen: 0 }).add(albedo.mul(env.ambient(vec3(0, 1, 0))).mul(barkAo.mul(0.12)));
    return mix(leafLit, barkLit, bark);
  };
  /** lit, for a far card's pixel: the leaf's and the bark's terms blended first and the island's rule run once (lit
   *  runs it for each and blends the results: twice the cost on every pixel of every far card, for the bark's few) */
  const litOnce = (albedo: any, facing: any, high: any, open: any, bark: any, t: any, h: any) => {
    const below = high.oneMinus().mul(h);
    const stand = max(smoothstep(below.sub(t.y), below.add(t.y), t.x), STAND_FLOOR);
    const reached = mix(t.z, t.w, smoothstep(0.3, 0.8, high));
    const sun = reached.mul(stand).mul(mix(0.8, 1.0, open)).mul(mix(1, 0.8, bark));
    const barkAo = mix(0.3, 0.75, open).mul(mix(0.5, 1.0, high));
    const ao = mix(mix(0.5, 1.0, open), barkAo, bark);
    // FAR TRUNKS (November 7, his M17: far off the trunks "look like they're green and they're kind of blurry or fuzzy",
    // "the color drastically changes. It gets way lighter"): the bark here was lit by the leaves' rule, its wrap of 0.6
    // and the sky's sheen off a leaf (in shade as much as the dark bark's own light: a teal stick), where the grown
    // stem has a wrap of 0.3 and no sheen (lit, barkLit). Now the bark's share takes the stem's terms, in the same one
    // evaluation. `?fartrunk=old` as before.
    if (FAR_TRUNK_OLD) return env.foliage(albedo, facing, { ao, sun, wrap: 0.6 }).add(albedo.mul(env.ambient(vec3(0, 1, 0))).mul(barkAo.mul(0.12).mul(bark)));
    return env.foliage(albedo, facing, { ao, sun, wrap: mix(0.6, 0.3, bark), sheenK: bark.oneMinus() }).add(albedo.mul(env.ambient(vec3(0, 1, 0))).mul(barkAo.mul(0.12).mul(bark)));
  };
  // the wind: a slow lean of the crown, more toward the top (the morning is nearly still)
  const sway = (local: any) => {
    const t = env.uTime as any, ph = iMisc.y.mul(6.28);
    const up = local.y.mul(iSize.x).div(max(hWorld, 1)).clamp(0, 1.2);
    const k = sin(t.mul(0.83).add(ph)).mul(0.6).add(sin(t.mul(1.71).add(ph.mul(1.3))).mul(0.4));
    return vec3(0.9, 0, 0.45).mul(k.mul(up.mul(up)).mul(0.12));
  };

  // ---- the grown trees' foliage. A card's leaf mass has one facing, so its light is the same over it and is worked
  // out at its corners: what is left to each pixel is the atlas's coverage and its light and dark.
  const atlas = sharedLeafAtlas();
  const leafMat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  {
    const tone = attribute('tone', 'float'), rk = attribute('rankOpen', 'vec2'), crown = attribute('crown', 'vec3'), foot = attribute('cardFoot', 'vec3');
    const { s, hp } = sizeOnScreen();
    // the cards kept, and how much larger each is drawn so the crown keeps its area
    const sk = s.mul(iSize.x).div(FULL_PX);
    const keep = clamp(sk.mul(sk), KEEP_MIN, 1);
    const grow = min(keep.inverseSqrt(), GROW_MAX);
    // the last few of those kept shrink away as the share falls, so no card goes at once
    const fade = float(1).sub(smoothstep(keep.mul(0.82), keep, rk.x));
    const local = foot.add(positionGeometry.sub(foot).mul(grow.mul(fade)));
    const world = iFoot.xyz.add(turn(local.mul(scale3).add(sway(local))));
    leafMat.positionNode = world;
    // (how high up the tree: the grown tree's own height is the world's over its scale)
    const high = positionGeometry.y.mul(iSize.x).div(max(hWorld, 1)).clamp(0, 1);
    const facing = normalize(turn(crown));
    const albedo = iLeaf.xyz.mul(tintOf(iLeaf.xyz)).mul(tone).mul(GAIN);
    // (darker deep in the crown, as the town square's leaves are: near-field.ts)
    const vLit = varying(vec4(lit(albedo, facing, high, rk.y, float(0), perTree(), hWorld).mul(mix(INNER, 1.0, rk.y)) as any, grownShare(hp)), 'vForestLit');
    const uvA = attribute('uv', 'vec2') as any;
    const tex = texture(atlas, uvA);
    const lod = max(log2(length(fwidth(uvA)).mul(ATLAS_PX)), 0);
    const cover = leafCoverage(tex.r, lod, { gain: 0.3, lo: 4.0, hi: 5.5 });
    // the dissolve: this pixel is the grown tree's while its share is over the pixel's threshold
    leafMat.opacityNode = cover.mul(step(ign, vLit.w));
    leafMat.alphaToCoverage = true;
    coverOver(leafMat);
    leafMat.colorNode = vLit.xyz.mul(mix(0.6, 1.2, tex.g));
  }
  // ---- the grown trees' wood, lit at its vertices too
  const woodMat = new THREE.MeshBasicNodeMaterial();
  {
    const nrm = attribute('normal', 'vec3'), bark = attribute('bark', 'vec3'), open = attribute('open', 'float');
    const { hp } = sizeOnScreen();
    const local = positionGeometry;
    woodMat.positionNode = iFoot.xyz.add(turn(local.mul(scale3).add(sway(local))));
    const n = normalize(turn(nrm.div(scale3)));
    const high = positionGeometry.y.mul(iSize.x).div(max(hWorld, 1)).clamp(0, 1);
    const vLit = varying(vec4(lit(bark, n, high, open, float(1), perTree(), hWorld) as any, grownShare(hp)), 'vForestLitW');
    const at2 = attribute('uv', 'vec2') as any;
    const streak = env.n(vec2(at2.x.mul(9.0), at2.y.mul(0.8))).r;
    woodMat.colorNode = vLit.xyz.mul(mix(0.66, 1.16, streak));
    woodMat.opacityNode = step(ign, vLit.w);
    woodMat.alphaTest = 0.5;
  }

  // ---- the far cards: every tree, one draw
  const farMat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const uFrames = uniformArray(frames, 'vec4'), uBarks = uniformArray(barks, 'vec4'), uReach = uniformArray(reach, 'vec4');
  /** every frame's fit (forest-bake.ts bakeTree): its middle and half extents across and up, a variant's GRID x GRID in turn */
  const uFits = uniformArray(lib.fits.flatMap((f) => Array.from({ length: GRID * GRID }, (_, k) => new THREE.Vector4(f[k * 4], f[k * 4 + 1], f[k * 4 + 2], f[k * 4 + 3]))), 'vec4');
  const { fw, fh } = lib;
  /** ?farframes=4: each pixel the four nearest frames blended (eight reads); by default one of them, chosen per pixel
   *  by their weights (two reads): the blend is then the eye's over neighbouring pixels */
  const blend4 = typeof location !== 'undefined' && new URLSearchParams(location.search).get('farframes') === '4';
  {
    const vi = iSize.z.toInt();
    const fr = uFrames.element(vi) as any;
    const corner = positionGeometry.xy; // -1..1
    const centreW = iFoot.xyz.add(turn(fr.xyz.mul(scale3)));
    const toEye = cameraPosition.sub(centreW);
    const dist = max(length(toEye), 1e-3);
    const view = toEye.div(dist);
    const right = normalize(cross(vec3(0, 1, 0), view).add(vec3(1e-5, 0, 0)));
    const up = cross(view, right);
    // The card is as wide as the tree's reach and as tall as the tree seen at this height (its height foreshortened,
    // its breadth coming in from above): a spruce's card a third of its frame's square, and few of a stand's cards
    // overlap where nothing is drawn
    const rc = (uReach.element(vi) as any);
    const across = rc.x.mul(iSize.y), tall = rc.y.mul(iSize.x);
    const sinE = abs(view.y), cosE = sinE.mul(sinE).oneMinus().max(0).sqrt();
    const upH = tall.mul(cosE).add(across.mul(sinE));
    const halfW = max(across, upH);
    // six corners: the foot's two, two where the crown is widest (full width), and the top's two (narrowed to the
    // tree's top, the less the more the eye looks down on it)
    const k = corner.y;
    const yc = mix(mix(float(-1), rc.z.mul(cosE), step(0.5, k)), float(1), step(1.5, k));
    const wc = mix(float(1), mix(rc.w, float(1), sinE), step(1.5, k));
    const onCard = centreW.add(right.mul(corner.x.mul(across).mul(wc))).add(up.mul(yc.mul(upH)));
    // drawn a little nearer along each corner's own ray (nothing moves on the screen), so the card clears the slope
    // it stands on; and the trees the grown ones have taken folded away
    const { hp } = sizeOnScreen();
    const share = grownShare(hp).mul(uMirror.oneMinus());
    const ray = cameraPosition.sub(onCard);
    const rayL = max(length(ray), 1e-3);
    const pulled = onCard.add(ray.div(rayL).mul(min(halfW.mul(0.7), rayL.mul(0.5))));
    farMat.positionNode = mix(pulled, centreW, step(0.999, share));
    // which frames: the eye's direction in the grown tree's own frame, onto the hemi-octahedral square
    const dl0 = unturn(toEye).div(scale3);
    const dl = normalize(vec3(dl0.x, max(dl0.y, 0), dl0.z).add(vec3(0, 1e-4, 0)));
    const sum = abs(dl.x).add(abs(dl.y)).add(abs(dl.z));
    const ex = dl.x.add(dl.z).div(sum), ey = dl.x.sub(dl.z).div(sum);
    const g = vec2(ex, ey).mul(0.5).add(0.5).mul(GRID - 1);
    const g0 = clamp(nodeFloor(g), 0, GRID - 2);
    const wf = clamp(g.sub(g0), 0, 1);
    // the card's corner in the grown tree's frame, seen in each frame (its across and up, fitted to the tree as that
    // frame sees it), as uv in the sheet
    const q = unturn(onCard.sub(centreW)).div(scale3);
    const tile = vec2(vi.mod(lib.cols).toFloat().mul(GRID * fw), vi.div(lib.cols).toFloat().mul(GRID * fh));
    const sheet = vec2(GRID * fw * lib.cols, GRID * fh * lib.rows);
    const uvIn = (fi: any) => {
      const fit = uFits.element(vi.mul(GRID * GRID).add(fi.y.toInt().mul(GRID)).add(fi.x.toInt())) as any;
      const e = fi.div(GRID - 1).mul(2).sub(1);
      const tx = e.x.add(e.y).mul(0.5), tz = e.x.sub(e.y).mul(0.5);
      const d = normalize(vec3(tx, float(1).sub(abs(tx)).sub(abs(tz)), tz));
      const r = normalize(vec2(d.z, d.x.negate()));
      const rr = vec3(r.x, 0, r.y);
      const uu = cross(d, rr);
      return vec2(dot(q, rr).sub(fit.x).div(fit.z), dot(q, uu).sub(fit.y).div(fit.w)).mul(0.5).add(0.5);
    };
    const f00 = g0, f10 = g0.add(vec2(1, 0)), f01 = g0.add(vec2(0, 1)), f11 = g0.add(vec2(1, 1));
    const vA = varying(vec4(uvIn(f00), uvIn(f10)), 'vFarA');
    const vB = varying(vec4(uvIn(f01), uvIn(f11)), 'vFarB');
    const vW = varying(vec4(f00.x, f00.y, wf.x, wf.y), 'vFarW');
    // what is the tree's own, once a corner: its leaf colour and height, its bark, the dissolve, its light's terms
    const vAlb = varying(vec4(iLeaf.xyz.mul(tintOf(iLeaf.xyz)).mul(GAIN), hWorld), 'vFarAlb');
    const vBark = varying(vec4((uBarks.element(vi) as any).xyz, share), 'vFarBark');
    const vTree = varying(perTree(), 'vFarTree');
    const inSheet = (fi: any, uv: any) => tile.add(fi.add(clamp(uv, vec2(1.5 / fw, 1.5 / fh), vec2(1 - 1.5 / fw, 1 - 1.5 / fh))).mul(vec2(fw, fh))).div(sheet);
    const b0 = vW.xy;
    const u00 = inSheet(b0, vA.xy), u10 = inSheet(b0.add(vec2(1, 0)), vA.zw), u01 = inSheet(b0.add(vec2(0, 1)), vB.xy), u11 = inSheet(b0.add(vec2(1, 1)), vB.zw);
    // (the frames' texels on the screen, from the first frame's: the same for all four, and smooth where the chosen
    // frame changes from pixel to pixel)
    const lod = max(log2(length(fwidth(vA.xy.mul(vec2(fw, fh))))), 0);
    let look: any, fac: any;
    if (blend4) {
      const w00 = vW.z.oneMinus().mul(vW.w.oneMinus()), w10 = vW.z.mul(vW.w.oneMinus()), w01 = vW.z.oneMinus().mul(vW.w), w11 = vW.z.mul(vW.w);
      const L = (u: any) => texture(lib.look, u).level(lod), N = (u: any) => texture(lib.facing, u).level(lod);
      look = L(u00).mul(w00).add(L(u10).mul(w10)).add(L(u01).mul(w01)).add(L(u11).mul(w11));
      fac = N(u00).mul(w00).add(N(u10).mul(w10)).add(N(u01).mul(w01)).add(N(u11).mul(w11));
    } else {
      // a second threshold, independent of the dissolve's: across, then up, by the weights
      const pick2 = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy.add(vec2(23.0, 61.0)), vec2(0.00583715, 0.06711056)))));
      const pick3 = fract(pick2.mul(7.31).add(ign.mul(3.17)));
      const ax = step(vW.z.oneMinus(), pick2), ay = step(vW.w.oneMinus(), pick3);
      const uv = mix(mix(u00, u10, ax), mix(u01, u11, ax), ay);
      look = texture(lib.look, uv).level(lod);
      fac = texture(lib.facing, uv).level(lod);
    }
    const cover = leafCoverage(look.a, lod, { gain: 0.35, lo: 1.0, hi: 2.5 });
    farMat.opacityNode = cover.mul(step(vBark.w, ign));
    farMat.alphaToCoverage = true;
    coverOver(farMat);
    const facing = normalize(turn(fac.xyz.mul(2).sub(1)));
    // (FAR TRUNKS: a texel a stem shares with the leaves beside it, as the sheet's mips have it, is the stem's: a stem two
    // texels wide went half to leaf green at the middle threshold; and the bark at the stem's mean)
    const bark = FAR_TRUNK_OLD ? smoothstep(0.4, 0.6, look.g) : smoothstep(0.22, 0.45, look.g);
    const albedo = mix(vAlb.xyz, vBark.xyz.mul(FAR_TRUNK_OLD ? 1 : STEM_MEAN), bark).mul(look.r.mul(TONE_MAX));
    farMat.colorNode = litOnce(albedo, facing, look.b, fac.w, bark, vTree, vAlb.w).mul(mix(mix(INNER, 1.0, fac.w), 1, bark));
  }
  // (x: -1 or 1 across; y: which row, 0 the foot, 1 the crown's widest, 2 the top)
  const corners = new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0, -1, 2, 0, 1, 2, 0]), 3);
  const cornerIndex = new THREE.BufferAttribute(new Uint16Array([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4]), 1);
  /** the far cards, a draw a block (the trees are in block order): each bounded, so the view (and the mirror's) culls
   *  it whole, and drawn after the grown trees (nearest first: a far card's pixels behind a grown tree are turned away
   *  by the depth test before they are shaded) and the nearer blocks before the farther (pick, below) */
  const farBlocks: { mesh: THREE.Mesh; centre: THREE.Vector3 }[] = [];
  for (let s0 = 0; s0 < n;) {
    const b = blockOf(list[s0]);
    let s1 = s0;
    while (s1 < n && blockOf(list[s1]) === b) s1++;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', corners);
    g.setIndex(cornerIndex);
    const ib = new THREE.InstancedInterleavedBuffer(rows.subarray(s0 * STRIDE, s1 * STRIDE), STRIDE, 1);
    ATTRS.forEach((name, k) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(ib, 4, k * 4)));
    g.instanceCount = s1 - s0;
    // the block's trees and their cards (a card reaches its tree's height from the crown's middle)
    const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    let tallest = 0;
    for (let k = s0; k < s1; k++) {
      const o = k * STRIDE;
      lo.set(Math.min(lo.x, rows[o]), Math.min(lo.y, rows[o + 1]), Math.min(lo.z, rows[o + 2]));
      hi.set(Math.max(hi.x, rows[o]), Math.max(hi.y, rows[o + 1] + rows[o + 18]), Math.max(hi.z, rows[o + 2]));
      tallest = Math.max(tallest, rows[o + 18]);
    }
    const centre = lo.clone().add(hi).multiplyScalar(0.5);
    g.boundingSphere = new THREE.Sphere(centre, lo.distanceTo(hi) / 2 + tallest * 1.2);
    const mesh = new THREE.Mesh(g, farMat);
    mesh.name = 'forest far';
    mesh.renderOrder = 1;
    farBlocks.push({ mesh, centre });
    s0 = s1;
  }

  // ---- the grown draws: per tree, each level of its foliage, and its wood with and without boughs
  const leafBatches: Batch[][] = [], woodBatches: Batch[][] = [];
  const group = new THREE.Group();
  group.name = 'trees';
  for (const b of farBlocks) group.add(b.mesh);
  lib.grown.forEach((g: Grown, v) => {
    const lb = new THREE.InterleavedBuffer(g.leaf, LEAF_STRIDE);
    const li = new THREE.BufferAttribute(g.leafIndex, 1);
    const la: [string, number, number][] = [['position', 3, 0], ['tone', 1, 3], ['uv', 2, 4], ['rankOpen', 2, 6], ['crown', 3, 8], ['cardFoot', 3, 11]];
    leafBatches.push(TIERS.map((t, ti) => {
      const b = new Batch(lb, la, li, Math.max(6, Math.ceil(g.cards * t) * 6), leafMat, 0, RESERVE.leaf[ti]);
      b.mesh.name = `forest ${g.species} ${g.variant} leaves ${t}`;
      group.add(b.mesh);
      return b;
    }));
    const wb = new THREE.InterleavedBuffer(g.wood, WOOD_STRIDE);
    const wi = new THREE.BufferAttribute(g.woodIndex, 1);
    const wa: [string, number, number][] = [['position', 3, 0], ['normal', 3, 3], ['uv', 2, 6], ['bark', 3, 8], ['open', 1, 11]];
    woodBatches.push(([[0, g.full], [0, g.stem], [g.full, g.lite]] as const).map(([from, range], k) => {
      const b = new Batch(wb, wa, wi, range, woodMat, from, RESERVE.wood[k]);
      b.mesh.name = `forest ${g.species} ${g.variant} wood ${['boughs', 'stem', 'post'][k]}`;
      group.add(b.mesh);
      return b;
    }));
  });
  const all = [...leafBatches.flat(), ...woodBatches.flat()];
  // lab, for weighing the parts: ?forestfar=0 no far cards, ?forestnear=0 no grown trees
  const lab = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
  if (lab.get('forestfar') === '0') for (const b of farBlocks) b.mesh.visible = false;
  const nearOff = lab.get('forestnear') === '0';

  // ---- the picking
  const camPos = new THREE.Vector3(), lastPos = new THREE.Vector3(1e9, 0, 0), lastDir = new THREE.Vector3(), dir = new THREE.Vector3();
  const PV = new THREE.Matrix4(), viewInv = new THREE.Matrix4();
  const planes = new Float32Array(16);
  let lastK = 0, lastSize = 0, picked = 0;
  /** the governor's floor's share of the hand-over (THE FLOOR: half again, fewer grown trees) */
  let floorK = 1;
  const order = farBlocks.map((_, k) => k), blockD = new Float32Array(farBlocks.length);
  const cellsNear: number[] = [];
  const cellD = new Float32Array(gx * gz);
  const size = new THREE.Vector2();
  const pick = (camera: THREE.Camera, force = false) => {
    const cam = camera as THREE.PerspectiveCamera;
    const renderer = ctx?.renderer as THREE.WebGPURenderer | undefined;
    const hPx = renderer ? renderer.getDrawingBufferSize(size).y * (ctx?.governor.spec.scale ?? 1) : (typeof window !== 'undefined' ? window.innerHeight * window.devicePixelRatio : 1200);
    const pxK = 0.5 * hPx * Math.abs(cam.projectionMatrix.elements[5]);
    uPxK.value = pxK;
    // the hand-over in CSS px: the device's px over the screen's pixel ratio (a window moved to another screen too)
    const handK = floorK * (typeof window !== 'undefined' ? Math.min(2, Math.max(1, window.devicePixelRatio || 1)) : 1);
    if (uHandK.value !== handK) { uHandK.value = handK; force = true; }
    cam.getWorldPosition(camPos);
    cam.getWorldDirection(dir);
    if (!force && camPos.distanceTo(lastPos) < 1.5 && dir.dot(lastDir) > 0.9995 && Math.abs(pxK - lastK) < 1 && hPx === lastSize) return;
    lastPos.copy(camPos); lastDir.copy(dir); lastK = pxK; lastSize = hPx;
    // the far blocks nearest first
    for (let k = 0; k < farBlocks.length; k++) blockD[k] = farBlocks[k].centre.distanceToSquared(camPos);
    order.sort((a, b) => blockD[a] - blockD[b]);
    order.forEach((k, r) => { farBlocks[k].mesh.renderOrder = 1 + r / 1000; });
    // the view's side planes, widened by a cell, so a small turn needs no new pick
    cam.updateMatrixWorld();
    PV.multiplyMatrices(cam.projectionMatrix, viewInv.copy(cam.matrixWorld).invert());
    const e = PV.elements;
    for (let k = 0; k < 4; k++) {
      const sg = k & 1 ? -1 : 1, r = k >> 1;
      const a = e[3] + sg * e[r], b = e[7] + sg * e[4 + r], c = e[11] + sg * e[8 + r], d = e[15] + sg * e[12 + r], l = Math.hypot(a, b, c) || 1;
      planes[k * 4] = a / l; planes[k * 4 + 1] = b / l; planes[k * 4 + 2] = c / l; planes[k * 4 + 3] = d / l;
    }
    for (const bs of all) bs.begin();
    // the cells that can hold a grown tree: the tallest in it over HAND[0] (a margin under it) at the cell's nearest
    cellsNear.length = 0;
    const handLo = HAND[0] * 0.88 * (uHandK.value as number);
    for (let c = 0; c < gx * gz; c++) {
      if (start[c + 1] === start[c]) continue;
      const cx = x0 + ((c % gx) + 0.5) * CELL, cz = z0 + (Math.floor(c / gx) + 0.5) * CELL;
      const dx = Math.max(0, Math.abs(camPos.x - cx) - CELL / 2), dz = Math.max(0, Math.abs(camPos.z - cz) - CELL / 2);
      const dy = Math.max(0, lowY[c] - camPos.y, camPos.y - highY[c]);
      const d = Math.hypot(dx, dy, dz);
      if ((tall[c] * pxK) / Math.max(d, 1) < handLo) continue;
      const my = (lowY[c] + highY[c]) / 2, rad = Math.hypot(CELL * 0.71, (highY[c] - lowY[c]) / 2) + CELL;
      let out = false;
      for (let k = 0; k < 4 && !out; k++) out = planes[k * 4] * cx + planes[k * 4 + 1] * my + planes[k * 4 + 2] * cz + planes[k * 4 + 3] < -rad;
      if (out) continue;
      cellD[c] = d;
      cellsNear.push(c);
    }
    cellsNear.sort((a, b) => cellD[a] - cellD[b]);
    picked = 0;
    for (const c of cellsNear) {
      for (let m = start[c]; m < start[c + 1]; m++) {
        const k = members[m];
        const d = Math.max(1, Math.hypot(at[k * 4] - camPos.x, at[k * 4 + 1] - camPos.y, at[k * 4 + 2] - camPos.z));
        const s = pxK / d;
        if (s * at[k * 4 + 3] < handLo) continue;
        const v = species[k], sY = rows[k * STRIDE + 4];
        const sk = (s * sY) / FULL_PX;
        // (the share it keeps a little before it needs it, so a step nearer needs no new pick)
        const keep = Math.min(1, Math.max(KEEP_MIN, sk * sk) * 1.3);
        let t = TIERS.length - 1;
        while (t > 0 && TIERS[t] < keep) t--;
        leafBatches[v][t].push(rows, k);
        woodBatches[v][s * sY > BOUGH_PX ? 0 : s * sY > STEM_PX ? 1 : 2].push(rows, k);
        picked++;
      }
    }
    for (const bs of all) bs.end();
    if (nearOff) for (const bs of all) bs.mesh.visible = false;
  };

  // the floor's shed: fewer grown trees (no part hidden, so nothing for the reveal's compile to make)
  if (ctx) {
    const shed = (on: boolean) => { floorK = on ? 1.5 : 1; lastK = 0; };
    ctx.onDispose(ctx.governor.onFloor(shed));
    shed(ctx.governor.floor);
  }
  // what the reveal compiles: every grown draw with one tree in it, so a tree that comes near later makes nothing
  ctx?.forCompile(() => {
    const was = all.map((b) => b.mesh.visible);
    for (const b of all) {
      if (b.count === 0) { b.begin(); b.push(rows, 0); b.end(); b.count = 0; }
      b.mesh.visible = true;
    }
    return () => all.forEach((b, k) => {
      b.mesh.visible = was[k];
      if (!was[k]) (b.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = 0;
    });
  });

  // (`crowns`: each tree's crown middle x, y, z and its height, metres, world; `kind(k)` its species: for whatever
  // places things by the trees, the islands' positional sound among them)
  group.userData.forest = {
    trees: n, variants: V, frame, cards: lib.grown.map((g) => g.cards), crowns: at, kind: (k: number) => LIST[species[k]].species,
    picked: () => picked, peaks: () => all.map((b) => [b.mesh.name, b.peak, b.cap]),
  };
  return {
    object: group,
    count: n,
    follow(camera: THREE.Camera) {
      camera.layers.enable(FOREST_LAYER);
      pick(camera);
    },
    stand() {},
  };
}
