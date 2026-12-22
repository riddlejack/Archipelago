// The lake's ice: the black ice of the top (recoloured from the room's ice-crack photograph), its cracks as
// planes through the ice, how it answers the light (the aurora's sheen in it, the sky in its surface), the slot a
// click's crack is drawn into, and the ice as the cut faces show it. ground.ts lays the ice and the snow on the
// one top mesh and mixes them by the snow's cover; this file is the ice's own half, so the ice can be worked on
// without touching the snow.
//
// The cracks are drawn as they are in his photographs (abisko-20250322-004, and -007, his regrade): a narrow
// white trace where a crack reaches the surface, frost in it, and below it the crack's plane going down through
// the clear ice at a slant, a broad milky sheet seen through the black. Each crack is a plane with its own dip
// and depth (ground-tex.ts crackNet). The view ray is followed down through the 0.8 m of ice, cell by cell of the
// cracks' index (each cell lists the few planes that pass near it), and where it crosses a plane the milk of that
// plane is gathered, so the sheets lie at their depths and slide against the surface as the camera turns. Every
// edge is box-filtered over the pixel's footprint, worked out exactly; where a pixel is wider than the index's
// margin the ice reads the cracks' distance field instead (the far view), as night one did.
//
// The snow lying on the ice is the tile's specks (ground.ts t1, t2, thresholded), which go to their mip's mean a few
// metres out: low over the lake, past about 15 m the ice was an even dark plate (October 10, his start view: "the
// ice's detail falls off with distance"). grains() carries the snow on: clumps in three octaves, world-fixed, each
// drawn through the pixel's footprint, so the far ice keeps the near ice's flecks without crawling (?icefar=old: as
// it was).
//
// Nothing here reads a light by name. iceSurface() is called inside the top material's surface function, with
// the fields the ground has already sampled there; it returns the ice's colour and normal and the two halves of
// its light, which ground-light.ts TopLight calls from direct() and indirect().
import * as THREE from 'three/webgpu';
import {
  Break, Fn, If, Loop, abs, clamp, dot, exp, float, floor, fract, inversesqrt, ivec2, length, log2, luminance, max, min, mix, mx_noise_float,
  fwidth, normalize, pow, select, smoothstep, sqrt, step, texture, textureLoad, uint, uniform, uniformArray, vec2, vec3, vec4,
} from 'three/tsl';
import { KEY_REF, STAR_SHARE, SKY, beforeTone, hueOf, lumOf } from './ground-light';
import { ICE_M, SEG, bakedOr, crackNet, jagTile, type CrackNet } from './ground-tex';
import { COV_R, GROW, TEX_W, allLake, grownKey, grownNetLive, grownSpecFor, type GrownNet, type ShoreFn } from './net-grow';
import type { Terrain } from './terrain';
import type { Env } from './env';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** an sRGB colour (0..255) as the scene colour that reaches the screen as it, through the tone mapping */
export const shown = (r: number, g: number, b: number): number[] =>
  beforeTone([r, g, b].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)));
export const v3 = (c: number[]) => vec3(c[0], c[1], c[2]);

/** a colour ramp: stops as [position, r, g, b], linear between them */
export function ramp(t: N, stops: number[][]): N {
  let c: N = vec3(stops[0][1], stops[0][2], stops[0][3]);
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1][0];
    const b = stops[i][0];
    c = mix(c, vec3(stops[i][1], stops[i][2], stops[i][3]), clamp(t.sub(a).div(b - a), 0, 1));
  }
  return c;
}

// The black ice's colours, sampled from the room's ice-crack photograph (ref crack-full.png; sRGB as it shows):
// its ice by lightness from the darkest plate to clear teal (the 2nd, 10th, 25th, 40th, 60th percentile of its
// ice), and its clear ice by distance from a snow-filled crack, far to near (the median at each distance): the
// milk of a crack's plane runs up this ramp as it thickens.
const ICE_BODY = [[0, 3, 6, 7], [0.25, 4, 8, 9], [0.5, 6, 13, 14], [0.75, 10, 22, 25], [1, 21, 52, 58]]
  .map(([p, r, g, b]) => [p, ...shown(r, g, b)]);
const ICE_SNOW = shown(214, 221, 224);
// A crack's sheet as his regrade shows it (abisko-20250322-007, sampled): through the black, a teal that goes
// grey-cyan as the milk thickens, to near white where it is thickest and nearest the surface.
const SHEET = [
  [0, 5, 12, 14], [0.12, 9, 38, 44], [0.28, 15, 68, 78], [0.45, 42, 100, 112], [0.62, 95, 142, 154],
  [0.8, 142, 178, 188], [0.92, 178, 202, 210], [1, 212, 226, 231],
].map(([p, r, g, b]) => [p, ...shown(r, g, b)]);
// the crushed snow at a centre: whiter than the packed snow in a trace, a little blue in its shadows
const CRUSH = shown(232, 238, 240);

/** a hash: four numbers 0..1 for an integer cell and a salt (the ground's cellRand) */
function hash4(id: N, salt: number): N {
  const x = id.x.add(65536).toUint();
  const y = id.y.add(65536).toUint();
  const st = x.mul(uint(0x9e3779b1)).bitXor(y.mul(uint(0x85ebca6b))).add(uint((salt * 0x2545f491) >>> 0));
  const s2 = st.mul(uint(747796405)).add(uint(2891336453));
  const word = s2.shiftRight(s2.shiftRight(uint(28)).add(uint(4))).bitXor(s2).mul(uint(277803737));
  const r = word.shiftRight(uint(22)).bitXor(word);
  return vec4(
    r.bitAnd(uint(255)).toFloat(),
    r.shiftRight(uint(8)).bitAnd(uint(255)).toFloat(),
    r.shiftRight(uint(16)).bitAnd(uint(255)).toFloat(),
    r.shiftRight(uint(24)).toFloat(),
  ).div(255);
}

// ---- the slot for a click's crack ----

const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
// (linear, as whatever is handed to the slot will be: the slot is compiled once, for this texture's filtering)
blank.magFilter = blank.minFilter = THREE.LinearFilter;
blank.needsUpdate = true;
const slot = texture(blank);
/** the ground's top materials alive now, which the slot marks when its texture changes (iceCracks.touch) */
export const liveTops = new Set<THREE.MeshBasicNodeMaterial>();
/**
 * The slot for cracks made while the island is watched (the click that cracks the ice): one texture over the
 * whole slab, read by the ice with one tap at uv = (x / size + 0.5, z / size + 0.5), the rasters' own frame
 * (u across x, v along z, row 0 at z = -size / 2). To draw into the ice, hand it a texture of any size:
 *
 *     iceCracks.texture = myTexture;   // RGBA8, linear filter, clamp to edge, not flipped; redraw it and set
 *                                      // myTexture.needsUpdate = true as the crack grows
 *
 * R  a fresh crack's snow-filled core, 0 to 1: drawn as the lake's own cracks' cores are (the photograph's white),
 *    only where the ice's own traces give out (the far view); nearer, a click's traces are its planes' (iceClick)
 * G  the clear ice lifted beside it, 0 to 1, already blurred by whoever draws it: the same teal-to-cyan ramp
 * B  black ice opened round the click, 0 to 1: the snow lying on the ice is cleared by that much
 * On land the slot does nothing. The default is one black texel: the picture is as it was.
 *
 * The texture may cover only part of the slab: iceCracks.window(u0, v0, su, sv) names the rectangle it covers in
 * that uv (its corner and its size), and the tap reads (uv - corner) / size; keep its border texels black, so the
 * clamp to edge reads nothing outside it. The default window is the whole slab. Set it before the texture.
 *
 * After redrawing the texture call iceCracks.touch() (setting .texture calls it for you). three only looks at
 * a material's textures again on a frame where it has seen something of the mesh, its material or its lights
 * change, and the ground's top keeps its nodes inside its lighting model, where three does not look: on a held
 * minute, a paused island or a still tier nothing changes, and the new texels would wait. touch() changes a
 * number three does watch on each live top material and the ground never reads (aoMapIntensity: there is no
 * aoMap), so the next frame drawn refreshes that material's bindings once: the swapped texture is bound, the
 * redrawn one uploaded. It compiles nothing and draws nothing itself.
 */
export const iceCracks = {
  get texture(): THREE.Texture { return slot.value; },
  set texture(t: THREE.Texture) { slot.value = t; iceCracks.touch(); },
  touch(): void { for (const m of liveTops) m.aoMapIntensity += 1; },
  window(u0: number, v0: number, su: number, sv: number): void { slotWin.value.set(u0, v0, 1 / su, 1 / sv); },
};
/** the slot's window in island uv: its corner, and one over its size */
const slotWin = uniform(new THREE.Vector4(0, 0, 1, 1));
/**
 * Round seven (A1). crack.ts draws a fracture that is growing or healing into a small canvas of its own (a window over
 * a square of the slot: the whole picture there, the other fractures included), so a frame of growth takes that small
 * canvas to the GPU, not the slot's whole one, and copies it on the GPU into the slot's texture level by level (the
 * ice reads nothing new). With ?clickwin=read, and only where a shader may sample four more textures than the ground's
 * sixteen and the near shadows' two (WebGPU with the adapter's limit; never WebGL2, whose 16 the ground already uses),
 * the ice reads up to two such windows itself in place of the slot (window 0 over window 1 over the slot) and the
 * copy waits until the window stops changing. iceClickWin.set(k, texture, u0, v0, su, sv) puts a texture over that
 * rectangle of island uv (as iceCracks.window); iceClickWin.set(k, null) takes it off. Both touch the live tops, as
 * setting .texture does. iceClickWin.read is true once a top has been built reading them.
 */
const WIN_READ = typeof location !== 'undefined' && new URLSearchParams(location.search).get('clickwin') === 'read';
const winBlank = (): THREE.DataTexture => {
  // (a black texel of its own for each window: three binds one texture once, so a slot holding the slot's own
  // black texel was bound as that slot and never read the window's canvas)
  const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
};
const winBlanks = WIN_READ ? [winBlank(), winBlank()] : [];
const winSlots = winBlanks.map((t) => texture(t));
const winRects = winBlanks.map(() => uniform(new THREE.Vector4(0, 0, 1, 1)));
const winOn = winBlanks.map(() => uniform(0));
export const iceClickWin = {
  read: false,
  set(k: number, t: THREE.Texture | null, u0 = 0, v0 = 0, su = 1, sv = 1): void {
    if (!winSlots[k]) return;
    winSlots[k].value = t ?? winBlanks[k];
    winRects[k].value.set(u0, v0, 1 / su, 1 / sv);
    winOn[k].value = t ? 1 : 0;
    iceCracks.touch();
  },
};
/** the windows over what the slot gave (only where they may be sampled, see above) */
const winTaps = Fn(([c0, uvI]: N[], builder: N) => {
  const device = builder.renderer?.backend?.device as { limits: { maxSampledTexturesPerShaderStage: number } } | undefined;
  if (!WIN_READ || !device || device.limits.maxSampledTexturesPerShaderStage < 16 + 2 + 4) return c0;
  iceClickWin.read = true;
  let c: N = c0;
  for (const k of [1, 0]) {
    const q = uvI.sub(winRects[k].xy).mul(winRects[k].zw);
    const inside = step(0, q.x).mul(step(q.x, 1)).mul(step(0, q.y)).mul(step(q.y, 1)).mul(winOn[k]);
    c = mix(c, winSlots[k].sample(q).xyz, inside);
  }
  return c;
});
/** the slot at an island uv: R core, G lift, B black ice opened */
export const clickAt = (uvI: N): N => {
  const c: N = slot.sample(uvI.sub(slotWin.xy).mul(slotWin.zw)).xyz;
  return WIN_READ ? winTaps(c, uvI) : c;
};

// ---- the cracks: the network as planes (ground-tex.ts crackNet), on the GPU ----

/** segments a row of the segment texture (two texels each) */
const SEG_ROW = 256;
/** how many of the index's cells a ray is followed through at most (0.8 m of ice at the most glancing refraction
 *  is under a metre sideways: four cells of half a metre, and one to spare) */
const WALK = 5;
/** the ice's index of refraction */
const ICE_N = 1.31;

// ---- a click's cracks in depth ----
/** segments a row of the click's texture (three texels each), and its rows: 4096 at most */
const CLICK_ROW = SEG_ROW;
const CLICK_ROWS = 16;
export const CLICK_SEG = 12;
export const CLICK_MAX = CLICK_ROW * CLICK_ROWS;
export const CLICK_K = 8;
/** fractures alive at once at most (crack.ts: four, and two healing) */
export const CLICK_SLOTS = 6;
/** how long a crack takes to go down to its depth after its tip has passed, seconds */
const CLICK_GROW_S = 0.9;
const clickClock = uniform(0);
const clickLive = uniform(0);
/** per slot: the clock at the hit, at the start of its heal (1e9 before), the heal's length */
const clickFx = uniformArray(Array.from({ length: CLICK_SLOTS }, () => new THREE.Vector4(-1e9, 1e9, 1, 0)), 'vec4');
/**
 * The click's cracks as planes, for crack.ts: it lays a fracture's cracks as segments (ground-tex.ts laySheets, and
 * then born a, born b, slot, rank) and their index once at the hit, and from then on only moves the clock: each
 * crack goes down from its trace after its tip has passed, and comes up again as it heals (hairlines first).
 */
export const iceClick = {
  /** seconds, as crack.ts counts them (its own clamped steps) */
  get clock(): number { return clickClock.value as number; },
  set clock(v: number) { clickClock.value = v; },
  slot(i: number, hitAt: number, healAt: number, healFor: number): void {
    (clickFx.array[i] as THREE.Vector4).set(hitAt, healAt, Math.max(healFor, 1e-3), 0);
  },
  /** the segments (CLICK_SEG floats each) and every cell's ids (-1 ends a list); count 0 clears */
  set(terrain: Terrain, seg: Float32Array, count: number, ids: Float32Array): void {
    const F = iceFields(terrain);
    const sd = F.clickSegs.image.data as Float32Array;
    sd.fill(0);
    sd.set(seg.subarray(0, Math.min(count, CLICK_MAX) * CLICK_SEG));
    (F.clickCells.image.data as Float32Array).set(ids);
    F.clickSegs.needsUpdate = true;
    F.clickCells.needsUpdate = true;
    clickLive.value = count > 0 ? 1 : 0;
  },
  grid(terrain: Terrain): { G: number; cell: number; size: number } {
    const F = iceFields(terrain);
    return { G: F.click.G, cell: F.click.cell, size: F.size };
  },
};

/** 1 where a click's crack has been reached by its tip (and is not healed), at t along a segment */
function clickTraced(S: N, t: N): N {
  const fx: N = clickFx.element(S.t2.z.add(0.5).toInt());
  const h = clamp(clickClock.sub(fx.y).div(fx.z), 0, 1);
  const r = S.t2.w;
  const gone = select(r.lessThan(0.5), smoothstep(0.34, 0.8, h), select(r.lessThan(1.5), smoothstep(0.14, 0.55, h), smoothstep(0, 0.3, h)));
  return step(mix(S.t2.x, S.t2.y, t), clickClock.sub(fx.x)).mul(step(gone, 0.5));
}

/** A click's segment as the network's, with its depth now: grown down behind its tip, shrunk as it heals. */
function clickNow(S: N, t: N): N {
  const fx: N = clickFx.element(S.t2.z.add(0.5).toInt());
  const age = clickClock.sub(fx.x);
  const born = mix(S.t2.x, S.t2.y, t);
  const gr = clamp(age.sub(born).div(CLICK_GROW_S), 0, 1);
  const grown = float(1).sub(pow(float(1).sub(gr), 3));
  const h = clamp(clickClock.sub(fx.y).div(fx.z), 0, 1);
  const r = S.t2.w;
  const level = select(r.lessThan(0.5), float(1).sub(smoothstep(0.34, 0.8, h)),
    select(r.lessThan(1.5), float(1).sub(smoothstep(0.14, 0.55, h)), float(1).sub(smoothstep(0, 0.3, h))));
  return mix(S.da, S.db, t).mul(grown).mul(level.mul(0.85).add(0.15)).mul(step(0.001, level));
}
/** 1 draws the cracks in depth, 0 only from the far view's field (for the lab's benches: window.__abiskoIce) */
export const iceDepth = uniform(1);
/** 1 draws the far grains (grains()), 0 leaves them out: the ice as it was before October 10 (?icefar=old; for the lab's
 *  before and after on one page: window.__abiskoIce.far) */
const FAR_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('icefar') === 'old';
export const iceFar = uniform(FAR_OLD ? 0 : 1);
/** (for measuring, round seven A2) ?gab=ice,bubbles,hair,slot,jag,warp,facecracks,detail,lens,holes: parts of the top's shader left
 *  out, so each part's cost is timed at a view (one fresh page per address); never on a visitor's address */
export const GAB: ReadonlySet<string> = new Set(typeof location === 'undefined' ? [] : (new URLSearchParams(location.search).get('gab') ?? '').split(','));
if (typeof window !== 'undefined') {
  // (touch(): after setting depth or far on a paused island, so the top's bindings are refreshed: iceCracks.touch)
  (window as unknown as { __abiskoIce: object }).__abiskoIce = { depth: iceDepth, far: iceFar, touch: () => { for (const m of liveTops) m.aoMapIntensity += 1; } };
}

function floatTex(data: Float32Array, w: number, h: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

/** The cracks as the shader reads them: the segments, the index, and the traces' distance field for the far view. */
export interface IceFields {
  net: CrackNet;
  size: number;
  /** RGBA32F, SEG_ROW * 2 wide: texel 2i is (ax, az, bx, bz), 2i + 1 is (k, da, db, w packed) */
  segs: THREE.DataTexture;
  /** RGBA32F, G * K / 4 wide, G high: cell (i, j) lists its K ids in texels (i * K / 4 ..), -1 ends the list */
  cells: THREE.DataTexture;
  /** the far view's: RG the vector to the nearest trace, B the distance, A its weight (RGBA8, linear); not on the
   *  grown network, whose far view is its coverage */
  cracks?: THREE.DataTexture;
  /** the warp that makes every crack jagged (ground-tex.ts jagTile): RGBA8, wrapping, its own mips */
  jag: THREE.DataTexture;
  /** a click's cracks as planes (crack.ts lays them; iceClick): CLICK_SEG floats a segment in three texels, the
   *  network's two and (born at a, born at b (seconds after the hit), the fracture's slot, its rank); and their
   *  index, the network's cells with CLICK_K ids each */
  clickSegs: THREE.DataTexture;
  clickCells: THREE.DataTexture;
  /** the click's index grid: the slab's own, 0.5 m cells from -size / 2 (crack.ts lays a click's cells on it) */
  click: { G: number; cell: number };
  /** the grown network (net-grow.ts), on the grown cut or with ?net=grow: its index and coverage, where the world
   *  point lies in the network's frame (net = world + origin), and the index's corner in world metres */
  grown?: { net: GrownNet; csr: THREE.DataTexture; cov: THREE.DataTexture; origin: [number, number]; lo: [number, number]; hairSize: number };
}
/** a cell grid that walkCells follows: G x G cells of `cell` metres from -half (or from lo, world metres); csr: read
 *  its lists from the grown network's sparse index instead of K fixed slots a cell */
interface Grid { G: number; cell: number; half: number; csr?: THREE.DataTexture; lo?: [number, number] }
/** ?netfar=<k>: the lab's check of the grown ice's far view on a slab too small to reach it: the coverage takes
 *  over at a footprint k times smaller */
const NET_FAR = typeof location === 'undefined' ? 1 : Number(new URLSearchParams(location.search).get('netfar') ?? 1) || 1;
const cache = new WeakMap<Terrain, IceFields>();
export function iceFields(terrain: Terrain): IceFields {
  let f = cache.get(terrain);
  const spec = grownSpecFor(terrain.doc as unknown as { size_m: number; inset?: { x: number; z: number; size: number } });
  if (!f && spec) {
    f = grownFields(terrain, spec);
    cache.set(terrain, f);
  }
  if (f && TEST) lastFields = f;
  if (!f) {
    // (the far view's distance field at the 60 m cut's 5.9 cm a cell, whatever the slab's size)
    const net = crackNet(terrain.size, Math.round((1024 * terrain.size) / 60));
    const rows = Math.max(1, Math.ceil((net.count + net.nCentres) / SEG_ROW));
    const sd = new Float32Array(SEG_ROW * 2 * rows * 4);
    sd.set(net.seg);
    // (the crushed centres after the segments: (x, z, radius, size), then nothing)
    for (let j = 0; j < net.nCentres; j++) sd.set(net.centres.subarray(j * 4, j * 4 + 4), (net.count + j) * SEG);
    const segs = floatTex(sd, SEG_ROW * 2, rows);
    const cells = floatTex(net.ids, (net.G * net.K) / 4, net.G);
    const C = net.field;
    const t = new THREE.DataTexture(C.data, C.n, C.n, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    const J = jagTile();
    const jag = new THREE.DataTexture(J.levels[0], J.n, J.n, THREE.RGBAFormat, THREE.UnsignedByteType);
    jag.mipmaps = J.levels.map((data, i) => ({ data, width: J.n >> i, height: J.n >> i })) as unknown as typeof jag.mipmaps;
    jag.wrapS = jag.wrapT = THREE.RepeatWrapping;
    jag.magFilter = THREE.LinearFilter;
    jag.minFilter = THREE.LinearMipmapLinearFilter;
    jag.generateMipmaps = false;
    jag.needsUpdate = true;
    const clickSegs = floatTex(new Float32Array(CLICK_ROW * 3 * CLICK_ROWS * 4), CLICK_ROW * 3, CLICK_ROWS);
    const clickCells = floatTex(new Float32Array(net.G * net.G * CLICK_K).fill(-1), (net.G * CLICK_K) / 4, net.G);
    f = { net, size: terrain.size, segs, cells, cracks: t, jag, clickSegs, clickCells, click: { G: net.G, cell: net.cell } };
    cache.set(terrain, f);
    if (TEST) lastFields = f;
  }
  return f;
}
// (the click's test path, ?crack=test: the network's traces near a point, [ax, az, bx, bz, wa, wb] each, for the checks
// that set a shipped crack beside a click's)
const TEST = typeof location !== 'undefined' && location.search.includes('crack=test');
/** ?clickcore=soft: a click's cores from the canvas wherever the pixel is over 3 mm, as before October 10 (bold, blurred) */
const CLICK_SOFT = typeof location !== 'undefined' && new URLSearchParams(location.search).get('clickcore') === 'soft';
let lastFields: IceFields | null = null;
if (TEST && typeof window !== 'undefined') {
  (window as unknown as { __abiskoIce: { near?: unknown } }).__abiskoIce.near = (x: number, z: number, r: number): number[][] => {
    const F = lastFields;
    if (!F) return [];
    const s = F.net.seg;
    const out: number[][] = [];
    for (let i = 0; i < F.net.count; i++) {
      const o = i * SEG;
      const ax = s[o], az = s[o + 1], bx = s[o + 2], bz = s[o + 3];
      const ex = bx - ax, ez = bz - az;
      const t = clamp01(((x - ax) * ex + (z - az) * ez) / Math.max(ex * ex + ez * ez, 1e-12));
      if (Math.hypot(ax + ex * t - x, az + ez * t - z) > r) continue;
      const hi = Math.floor(s[o + 7] / 1024);
      out.push([ax, az, bx, bz, (s[o + 7] - hi * 1024) / 1023, hi / 1023]);
    }
    return out;
  };
}
function clamp01(v: number): number { return Math.min(1, Math.max(0, v)); }
/** the jag's tile as ice.ts reads it (RGBA8, wrapping, its own mips) */
function jagTexture(): THREE.DataTexture {
  const J = jagTile();
  const jag = new THREE.DataTexture(J.levels[0], J.n, J.n, THREE.RGBAFormat, THREE.UnsignedByteType);
  jag.mipmaps = J.levels.map((data, i) => ({ data, width: J.n >> i, height: J.n >> i })) as unknown as typeof jag.mipmaps;
  jag.wrapS = jag.wrapT = THREE.RepeatWrapping;
  jag.magFilter = THREE.LinearFilter;
  jag.minFilter = THREE.LinearMipmapLinearFilter;
  jag.generateMipmaps = false;
  jag.needsUpdate = true;
  return jag;
}

/**
 * The grown network's fields (net-grow.ts): the network the mount handed in (net-grow.ts loadGrownNet, grown in a
 * worker, through useBaked), else grown here over the slab's shore (terrain.shoreAt; with ?net=grow on the 66 m
 * cut, its shore inside it and lake beyond). Textures: the segments, centres and sparse index in one RGBA32F
 * texture (read with textureLoad: no sampler; the worker's array as it is, no copy), the coverage (RG8 with mips),
 * the jag, and the inset's own crack field for the hairlines (ground-tex.ts crackNet at 66 m: today's, read
 * hex-stochastically: hairHex).
 */
function grownFields(terrain: Terrain, spec: typeof GROW): IceFields {
  const own = (terrain.doc as unknown as { inset?: unknown }).inset !== undefined;
  const origin: [number, number] = own ? [0, 0] : [spec.inset.x, spec.inset.z];
  const half = terrain.size / 2;
  const shore: ShoreFn = own
    ? (x, z) => terrain.shoreAt(x, z)
    : (x, z) => (Math.abs(x - origin[0]) < half && Math.abs(z - origin[1]) < half ? terrain.shoreAt(x - origin[0], z - origin[1]) : allLake(x, z));
  const g = bakedOr(grownKey(spec), () => grownNetLive(spec, shore));
  // (in the slab's world metres: the network's frame less the origin; the array is this mount's own)
  if ((origin[0] !== 0 || origin[1] !== 0) && !g.stats.shifted) {
    for (let i = 0; i < g.count; i++) for (let q = 0; q < 4; q++) g.seg[i * SEG + q] -= origin[q & 1];
    for (let j = 0; j < g.nCentres; j++) for (let q = 0; q < 2; q++) g.tex[(g.count + j) * SEG + q] -= origin[q];
    g.stats.shifted = 1;
  }
  const net0 = floatTex(g.tex, TEX_W, g.tex.length / (TEX_W * 4));
  const cov = new THREE.DataTexture(g.cov, g.covN, g.covN, THREE.RGFormat, THREE.UnsignedByteType);
  cov.mipmaps = [{ data: g.cov, width: g.covN, height: g.covN }, ...g.covMips] as unknown as typeof cov.mipmaps;
  cov.wrapS = cov.wrapT = THREE.ClampToEdgeWrapping;
  cov.magFilter = THREE.LinearFilter;
  cov.minFilter = THREE.LinearMipmapLinearFilter;
  cov.generateMipmaps = false;
  cov.needsUpdate = true;
  // (the hairlines' source: the inset's own network's field, as today's 66 m cut draws its hairlines from)
  const H = crackNet(spec.inset.size, Math.round((1024 * spec.inset.size) / 60));
  const hair = new THREE.DataTexture(H.field.data, H.field.n, H.field.n, THREE.RGBAFormat, THREE.UnsignedByteType);
  hair.wrapS = hair.wrapT = THREE.ClampToEdgeWrapping;
  hair.magFilter = hair.minFilter = THREE.LinearFilter;
  hair.generateMipmaps = false;
  hair.needsUpdate = true;
  // (the network as the shared code reads it: its counts and grid; its field is the hairlines' source)
  const net: CrackNet = {
    seg: g.seg, count: g.count, ids: new Float32Array(0), G: g.G, cell: g.cell, K: g.K, margin: g.margin, overflow: g.overflow,
    field: H.field, centres: g.centres, nCentres: g.nCentres,
  };
  // (a click's index on the slab's own grid, in world metres)
  const cG = Math.ceil(terrain.size / 0.5);
  const clickSegs = floatTex(new Float32Array(CLICK_ROW * 3 * CLICK_ROWS * 4), CLICK_ROW * 3, CLICK_ROWS);
  const clickCells = floatTex(new Float32Array(cG * cG * CLICK_K).fill(-1), (cG * CLICK_K) / 4, cG);
  return {
    net, size: terrain.size, segs: net0, cells: net0, cracks: hair, jag: jagTexture(), clickSegs, clickCells, click: { G: cG, cell: 0.5 },
    grown: { net: g, csr: net0, cov, origin, lo: [-spec.size / 2 - origin[0], -spec.size / 2 - origin[1]], hairSize: spec.inset.size },
  };
}

export function releaseIce(terrain: Terrain): void {
  const f = cache.get(terrain);
  if (!f) return;
  f.cracks?.dispose();
  f.grown?.cov.dispose();
  f.segs.dispose();
  f.cells.dispose();
  f.jag.dispose();
  f.clickSegs.dispose();
  f.clickCells.dispose();
  cache.delete(terrain);
}

/** the traces' distance field at an island uv: distance to the nearest trace (m), the unit vector toward it, its weight */
export function crackAt(F: IceFields, uvn: N) {
  const C = F.net.field;
  const c = texture(F.cracks!, uvn.mul((C.n - 1) / C.n).add(0.5 / C.n));
  const v = c.xy.sub(0.5).mul(2 * C.near);
  const dn = length(v);
  const df = c.z.mul(C.far);
  return { d: mix(dn, df, smoothstep(C.near * 0.5, C.near * 0.85, df)).toVar(), dir: v.div(max(dn, 1e-5)), w: c.w.toVar() };
}

/** One segment of the network, read by id: its trace a to b, its unit direction and left normal, its plane's lean
 *  k (metres sideways toward the normal for each metre down), its depth at a and b, its weight at a and b. */
function segment(F: IceFields, id: N, tex: THREE.DataTexture = F.segs, stride = 2) {
  // (SEG_ROW segments a row, or the grown network's texture's TEX_W / 2)
  const per = tex === F.grown?.csr ? TEX_W / 2 : SEG_ROW;
  const row = floor(id.div(per));
  const col = id.sub(row.mul(per)).mul(stride);
  const t0 = textureLoad(tex, ivec2(vec2(col.add(0.25), row.add(0.25))));
  const t1 = textureLoad(tex, ivec2(vec2(col.add(1.25), row.add(0.25))));
  const a = t0.xy;
  const e = t0.zw.sub(t0.xy);
  const len = max(length(e), 1e-5);
  const eh = e.div(len);
  const wHi = floor(t1.w.div(1024));
  // depth in whole millimetres, the mitre in the fraction (ground-tex.ts packDepth); a free end has none
  const ma = fract(t1.y).sub(0.5).mul(4);
  const mb = fract(t1.z).sub(0.5).mul(4);
  const freeA = step(1.9, ma);
  const freeB = step(1.9, mb);
  // (a click's: when it was born at either end, its fracture's slot, its rank)
  const t2 = stride > 2 ? textureLoad(tex, ivec2(vec2(col.add(2.25), row.add(0.25)))) : vec4(0);
  return {
    t2, a, e, len, eh, n: vec2(eh.y.negate(), eh.x), k: t1.x, da: floor(t1.y).div(1000), db: floor(t1.z).div(1000),
    ma: ma.mul(freeA.oneMinus()), mb: mb.mul(freeB.oneMinus()), freeA, freeB,
    wa: t1.w.sub(wHi.mul(1024)).div(1023), wb: wHi.div(1023),
  };
}

/** Where along a segment's sheet a point of it lies (0 at a, 1 at b), given its along coordinate u from a and its
 *  depth z: the sheet's ends lean along the segment by the mitres, so neighbours meet at every depth. */
const sheetT = (S: N, u: N, z: N): N => {
  const kz = S.k.mul(z);
  return u.sub(kz.mul(S.ma)).div(max(S.len.add(kz.mul(S.mb.sub(S.ma))), 1e-4));
};
/** a sheet fades out over a few centimetres at a free end (it stops square there, against another crack or in
 *  the ice), and runs on into its neighbour at a joint */
const endFade = (S: N, t: N): N =>
  mix(float(1), smoothstep(0, 0.04, t.mul(S.len)), S.freeA).mul(mix(float(1), smoothstep(0, 0.04, t.oneMinus().mul(S.len)), S.freeB));

/**
 * Follow a ray's horizontal path through the index's cells, from `from` (world x, z) along `dir` (metres sideways
 * for each unit of the ray's own parameter s) to s = sMax, and call visit for each id the cells list, with the
 * stretch of s the ray spends in that cell ([sIn, sOut)) and whether this is the cell it starts in. A plane is
 * listed in every cell it passes near, so visit counts a crossing only in the cell where it falls.
 */
function walkCells(F: IceFields, from: N, dir: N, sMax: N, visit: (id: N, sIn: N, sOut: N, first: N) => void,
  cells: THREE.DataTexture = F.cells, K: number = F.net.K, grid: Grid = { G: F.net.G, cell: F.net.cell, half: F.size / 2 }): void {
  const { G, cell, half } = grid;
  const g0 = (grid.lo ? from.sub(vec2(grid.lo[0], grid.lo[1])) : from.add(half)).div(cell).toVar();
  const dc = dir.div(cell).toVar();
  const cx = floor(g0.x).toVar();
  const cz = floor(g0.y).toVar();
  const sx = select(dc.x.greaterThanEqual(0), float(1), float(-1)).toVar();
  const sz = select(dc.y.greaterThanEqual(0), float(1), float(-1)).toVar();
  const tdx = float(1).div(max(abs(dc.x), 1e-6)).toVar();
  const tdz = float(1).div(max(abs(dc.y), 1e-6)).toVar();
  const tmx = select(dc.x.greaterThanEqual(0), cx.add(1).sub(g0.x), g0.x.sub(cx)).mul(tdx).toVar();
  const tmz = select(dc.y.greaterThanEqual(0), cz.add(1).sub(g0.y), g0.y.sub(cz)).mul(tdz).toVar();
  const sIn = float(0).toVar();
  const first = float(1).toVar();
  Loop(WALK, () => {
    If(sIn.greaterThanEqual(sMax), () => {
      Break();
    });
    const sOut = min(min(tmx, tmz), sMax).toVar();
    If(cx.greaterThanEqual(0).and(cx.lessThan(G)).and(cz.greaterThanEqual(0)).and(cz.lessThan(G)), () => {
      if (grid.csr) {
        // (the sparse index: the cell's ids run from its offset to the next cell's)
        const ci = cz.mul(G).add(cx).toVar();
        const head = csrAt(F, ci).toVar();
        const end = csrAt(F, ci.add(1)).toVar();
        Loop(K, ({ i }: N) => {
          const at = head.add(float(i));
          If(at.greaterThanEqual(end), () => {
            Break();
          });
          visit(csrAt(F, at).toVar(), sIn, sOut, first);
        });
        return;
      }
      Loop(K, ({ i }: N) => {
        const slot = float(i);
        const tx = floor(slot.mul(0.25));
        const c = slot.sub(tx.mul(4));
        const ids = textureLoad(cells, ivec2(vec2(cx.mul(K / 4).add(tx).add(0.25), cz.add(0.25))));
        const id = select(c.lessThan(0.5), ids.x, select(c.lessThan(1.5), ids.y, select(c.lessThan(2.5), ids.z, ids.w))).toVar();
        If(id.lessThan(0), () => {
          Break();
        });
        visit(id, sIn, sOut, first);
      });
    });
    first.assign(0);
    If(tmx.lessThan(tmz), () => {
      cx.addAssign(sx);
      sIn.assign(tmx);
      tmx.addAssign(tdx);
    }).Else(() => {
      cz.addAssign(sz);
      sIn.assign(tmz);
      tmz.addAssign(tdz);
    });
  });
}

/** the network's grid (the grown one's sparse index, or the fixed slots), and a click's (the slab's own) */
const netGrid = (F: IceFields): Grid | undefined =>
  F.grown ? { G: F.grown.net.G, cell: F.grown.net.cell, half: F.grown.net.spec.size / 2, csr: F.grown.csr, lo: F.grown.lo } : undefined;
const clickGrid = (F: IceFields): Grid => ({ G: F.click.G, cell: F.click.cell, half: F.size / 2 });
/** a float of the grown network's index by its place (from the index's first float, which starts a texel row
 *  after the segments': net-grow.ts csrBase) */
function csrAt(F: IceFields, idx: N): N {
  const G = F.grown!;
  const texel = floor(idx.mul(0.25)).toVar();
  const c = idx.sub(texel.mul(4));
  const row = floor(texel.div(TEX_W));
  const v = textureLoad(G.csr, ivec2(vec2(texel.sub(row.mul(TEX_W)).add(0.25), row.add(G.net.segRows + 0.25))));
  return select(c.lessThan(0.5), v.x, select(c.lessThan(1.5), v.y, select(c.lessThan(2.5), v.z, v.w)));
}
/** The jag's tile at uv (tile units) and a mip. On the grown network, hex-stochastic: three copies of the tile at
 *  the corners of the triangle the point is in (a triangular lattice 0.6 of the tile across), each moved by its own
 *  hashed offset (never turned or mirrored, so the warp keeps its grain), blended so the variance holds
 *  ((sum w (s - 0.5)) / sqrt(sum w^2) + 0.5): no repeat at any distance. Elsewhere the tile as it was. */
function jagTap(F: IceFields, uv: N, lod: N): N {
  if (!F.grown) return texture(F.jag, uv, lod);
  const st = uv.div(0.6);
  const sk = vec2(st.x.sub(st.y.mul(0.57735027)), st.y.mul(1.15470054));
  const base = floor(sk).toVar();
  const f = fract(sk);
  const zz = float(1).sub(f.x).sub(f.y);
  const up = zz.greaterThan(0);
  const w1 = abs(zz);
  const w2 = select(up, f.y, float(1).sub(f.y));
  const w3 = select(up, f.x, float(1).sub(f.x));
  const v1 = base.add(select(up, vec2(0, 0), vec2(1, 1)));
  const v2 = base.add(select(up, vec2(0, 1), vec2(1, 0)));
  const v3 = base.add(select(up, vec2(1, 0), vec2(0, 1)));
  const tap = (v: N, salt: number) => texture(F.jag, uv.add(hash4(v, salt).xy), lod).sub(0.5);
  const sum = tap(v1, 71).mul(w1).add(tap(v2, 71).mul(w2)).add(tap(v3, 71).mul(w3));
  return sum.div(sqrt(w1.mul(w1).add(w2.mul(w2)).add(w3.mul(w3)))).add(0.5);
}

/** What the ground has sampled at the pixel and the ice reads (all already variables). */
export interface IceInputs {
  /** world x, z; the island uv; how much of the drawn detail is shown (1 at true scale); ground to eye */
  xz: N;
  uvI: N;
  near: N;
  view: N;
  /** the island-wide slow field (x and w), and two sizes of the snow's tile (x and w): the ice's mottle and jitter */
  fld: N;
  t1: N;
  t2: N;
  /** the tile's two slopes, a metre: the ice's dimples */
  g1: N;
  g2: N;
  /** the slot here, already zero on land */
  click: N;
  /** the pixel's footprint across the screen, world x, z */
  dX: N;
  dY: N;
  /** where the ice can show (true where it is drawn; the top's land, where it cannot, skips the work): a bool node
   *  built outside any If(). Left out, the ice is worked out at every pixel. */
  gate?: N;
}

/** What the light needs at the pixel from the key (direct) and from the rest (indirect). */
export interface IceKey {
  L: N;
  H: N;
  /** the key's level over the reference, with its shadow and without */
  E: N;
  E0: N;
  /** the key's colour at unit luminance, as the ground's snow takes it */
  keyHue: N;
  lightColor: N;
}

export interface IceSurface {
  /** the ice's normal (dimpled) and the colour of what lies in it at the photograph's exposure */
  nIce: N;
  ice: N;
  direct(k: IceKey): { diffuse: N; specular: N };
  indirect(fill: N, env: Env, view: N): { diffuse: N; specular: N };
}

// The aurora in the ice. It is a band of light across half the sky, not a lamp, so what the black ice returns of
// it is a wide sheen in its own green that rises gently toward the mirror direction, with a small soft core.
// Both are given as they should show under the reference key (sRGB), carried back through the tone mapping,
// and the key's level is held at SHEEN_KEY_MAX, so no minute's key can take the ice to white.
const lin = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const SHEEN_WIDE = beforeTone([26, 94, 80].map(lin));
const SHEEN_PEAK = beforeTone([70, 162, 136].map(lin));
const SHEEN_HUE = hueOf(SHEEN_PEAK);
const SHEEN_WIDE_LUM = lumOf(SHEEN_WIDE);
const SHEEN_CORE_LUM = lumOf(SHEEN_PEAK) - lumOf(SHEEN_WIDE);
const SHEEN_KEY_MAX = 1.2;
/** the two lobes' tightness: the wide one spans the lake from the orbit, the core a few metres of it */
const SHEEN_WIDE_POWER = 130;
const SHEEN_CORE_POWER = 2400;

// ---- the jag: the network is laid straight, and the ice reads it through a warp ----
//
// A fracture is rough at every scale: it wanders over metres, zigzags over centimetres, kinks over millimetres.
// The segments are straight, so every place the ice looks up the network (the traces, the planes at depth, the
// centres, the far view's field) is first moved by one warp of the plane, a fractal of two tiles (ground-tex.ts
// jagTile): a coarse one 5 m across, and a fine one 0.43 m across turned 37 degrees. Every crack goes through the
// same warp, so where two meet they still meet, and a line's mitred joints stay joined. The warp drifts a little
// with depth, so a sheet is rough and not a ruled surface. Each tile is read at the mip of the pixel's footprint,
// so what is finer than a pixel is averaged away and nothing crawls.
const JAG_P1 = 5.0;
const JAG_P2 = 0.43;
/** the largest excursion of each (metres) */
const JAG_A1 = 0.09;
const JAG_A2 = 0.016;
/** a bound on how far the warp can move a plane between two points of the ray (for the walk's early test) */
const JAG_MAX = 2 * (JAG_A1 + JAG_A2);
function warpAt(F: IceFields, xz: N, z: N, a: N): N {
  const n = F.jag.image.width;
  const lod1 = log2(max(a.mul((2 * n) / JAG_P1), 1));
  const c = jagTap(F, xz.add(vec2(z.mul(0.12), z.mul(-0.08))).div(JAG_P1), lod1).xy.sub(0.5);
  const q = vec2(xz.x.mul(0.799).sub(xz.y.mul(0.602)), xz.x.mul(0.602).add(xz.y.mul(0.799))).add(vec2(z.mul(0.55), z.mul(0.21)));
  const lod2 = log2(max(a.mul((2 * n) / JAG_P2), 1));
  const f = jagTap(F, q.div(JAG_P2).add(0.31), lod2).xy.sub(0.5);
  return c.mul(2 * JAG_A1).add(f.mul(2 * JAG_A2));
}

/** What the view ray gathers on its way down through the ice: the planes' milk (already dimmed by the ice over
 *  it), what of the black still comes through, the frost along the planes' tops, the nearest trace, and the
 *  crushed snow of a centre. */
interface Gathered {
  milk: N;
  T: N;
  frost: N;
  /** the nearest trace to the pixel (metres), its weight, and the pixel's footprint across it (half, metres) */
  dTr: N;
  wTr: N;
  aTr: N;
  /** a centre's crushed snow here (0..1), and how near one is (1 at its middle, fading over a few radii) */
  crush: N;
  crushNear: N;
}
const gathered = (): Gathered => ({
  milk: float(0).toVar(), T: float(1).toVar(), frost: float(0).toVar(),
  dTr: float(1e3).toVar(), wTr: float(0).toVar(), aTr: float(1e-3).toVar(),
  crush: float(0).toVar(), crushNear: float(0).toVar(),
});

/**
 * A crushed centre (where main cracks meet, a star's point): the ice there was broken small and snow and frost were
 * pushed into it, so from above it is a white mass, irregular, lobed, with blobs of it lying round about (his
 * photograph: two white ovals off the centre), and the cracks leaving it are packed wide near it. y is the pixel's
 * point through the warp; a its footprint (half, metres).
 */
function centre(F: IceFields, id: N, y: N, a: N, g: Gathered, tex: THREE.DataTexture = F.segs, stride = 2, reveal: N = float(1)): void {
  const per = tex === F.grown?.csr ? TEX_W / 2 : SEG_ROW;
  const row = floor(id.div(per));
  const col = id.sub(row.mul(per)).mul(stride);
  const c = textureLoad(tex, ivec2(vec2(col.add(0.25), row.add(0.25))));
  const r = c.z;
  const rel = y.sub(c.xy);
  const d = length(rel);
  // lobes: the radius pushed in and out by the warp's other two fields, coarse and fine
  const lob = jagTap(F, y.div(0.9).add(c.xy.mul(0.37)), log2(max(a.mul((2 * F.jag.image.width) / 0.9), 1))).zw.sub(0.5);
  const fin = jagTap(F, y.div(0.16).add(0.53), log2(max(a.mul((2 * F.jag.image.width) / 0.16), 1))).zw.sub(0.5);
  const rr = r.mul(lob.x.mul(1.4).add(fin.x.mul(0.9)).add(1));
  const mass = float(1).sub(smoothstep(rr.sub(a), rr.add(a), d)).mul(min(rr.div(a), 1));
  // blobs round it: four, each its own size and place, longer than wide, some missing
  const h = hash4(vec2(floor(c.x.mul(97)), floor(c.y.mul(97))), 41);
  const h2 = hash4(vec2(floor(c.x.mul(53)), floor(c.y.mul(89))), 43);
  let blobs: N = float(0);
  for (let k = 0; k < 4; k++) {
    const ang = h.x.mul(6.283).add(k * 1.7).add((k === 0 ? h2.x : k === 1 ? h2.y : k === 2 ? h2.z : h2.w).mul(0.9));
    const dist = r.mul((k === 0 ? h.y : k === 1 ? h.z : k === 2 ? h.w : h2.x).mul(1.3).add(1.25));
    const br = r.mul((k === 0 ? h2.y : k === 1 ? h2.z : k === 2 ? h2.w : h.y).mul(0.22).add(0.1));
    const dir = vec2(ang.cos(), ang.sin());
    const o = rel.sub(dir.mul(dist));
    const e = length(vec2(dot(o, dir).mul(0.75), dot(o, vec2(dir.y.negate(), dir.x)).mul(1.25)).add(fin.mul(br.mul(0.5))));
    blobs = max(blobs, float(1).sub(smoothstep(br.sub(a), br.add(a), e)).mul(min(br.div(a), 1)).mul(step(0.25, (k === 0 ? h.z : k === 1 ? h.w : k === 2 ? h2.x : h2.y))));
  }
  g.crush.assign(max(g.crush, max(mass, blobs).mul(c.w.mul(0.3).add(0.7)).mul(reveal)));
  g.crushNear.assign(max(g.crushNear, c.w.mul(exp(d.div(r).mul(-0.55))).mul(reveal)));
}

/** What one plane's sheet gives a ray that crosses it at depth f (held to z, its depth D, at t along it). */
function sheetMilk(g: Gathered, S: N, p: N, v: N, vLen: N, f: N, z: N, D: N, t: N, den: N, aS: N): void {
  const af = aS.div(abs(den));
  const cov = clamp(min(f.add(af), D).sub(max(f.sub(af), 0)).div(af.mul(2)), 0, 1);
  const w = mix(S.wa, S.wb, t);
  const h = p.add(v.mul(z)).toVar();
  const relD = z.div(max(D, 0.02));
  // The sheet's milk, as in his photographs: white-cyan, broad, brightest just under the trace and thinning
  // away down it, in clouds and feathers; fibrous, with hackles running down it (fine along the crack, long
  // down the dip) and arrest lines along it (where the fracture paused); each finer texture goes before it
  // is finer than the pixel, and is not worked out where it has gone (h is a variable for that: TSL hazard).
  const fineK = float(1).sub(smoothstep(0.003, 0.015, af)).toVar();
  const midK = float(1).sub(smoothstep(0.012, 0.05, af)).toVar();
  const hackle = float(0).toVar();
  const arrest = float(0).toVar();
  const puff = float(0).toVar();
  If(fineK.greaterThan(0), () => {
    hackle.assign(mx_noise_float(vec3(h.x.mul(30), z.mul(3.2), h.y.mul(30))).mul(fineK.mul(fineK)).mul(0.8));
    arrest.assign(mx_noise_float(vec3(h.x.mul(2.2), z.mul(30), h.y.mul(2.2))).mul(fineK).mul(0.4));
  });
  If(midK.greaterThan(0), () => {
    puff.assign(mx_noise_float(vec3(h.x.mul(5.5), z.mul(7), h.y.mul(5.5)).add(vec3(3.1, 0.4, 8.2))).mul(midK));
  });
  const patch = mx_noise_float(vec3(h.x.mul(1.3), z.mul(2.5), h.y.mul(1.3)).add(vec3(0.37, 5.1, 0.73)));
  // (in clouds, big and small, with clear gaps between them; fibrous through them)
  const cloud = smoothstep(-0.55, 0.45, patch).mul(smoothstep(-0.45, 0.35, puff).mul(0.75).add(0.25));
  const tex = clamp(hackle.add(arrest).add(1), 0.15, 2.2).mul(cloud.mul(0.9).add(0.1));
  // brightest under the trace; it gives out at a depth of its own along the crack, raggedly (feathered)
  const lim = puff.mul(0.18).add(patch.mul(0.22)).add(0.72);
  const prof = exp(z.mul(-1 / 0.3)).mul(0.7).add(0.3).mul(float(1).sub(smoothstep(lim.sub(0.35), lim, relD).mul(0.92)));
  const dens = mix(float(1.5), float(14), w.mul(w)).mul(tex).mul(prof);
  const path = min(vLen.mul(sqrt(S.k.mul(S.k).add(1))).div(abs(den)), 6).mul(0.06).add(0.03);
  const alpha = float(1).sub(exp(dens.mul(path).negate())).mul(cov).mul(endFade(S, t));
  g.milk.addAssign(g.T.mul(alpha).mul(exp(z.mul(-1 / 0.6))));
  g.T.mulAssign(float(1).sub(alpha.mul(0.7)));
  // frost in the plane's top, a few millimetres to a couple of centimetres, more in some stretches than others
  const fz = smoothstep(-0.25, 0.6, mx_noise_float(vec3(h.x.mul(9), 1.7, h.y.mul(9))));
  const fd = w.mul(fz.mul(fz)).mul(0.012).add(0.001);
  const cf = clamp(min(f.add(af), fd).sub(max(f.sub(af), 0)).div(af.mul(2)), 0, 1);
  g.frost.assign(max(g.frost, cf.mul(fz.mul(0.7).add(0.15)).mul(endFade(S, t))));
}

/**
 * Down through the ice from p (world x, z on the ice's top), along v (metres sideways for each metre down), with
 * the pixel's footprint dX, dY (world x, z), through the warp (Vs, the warp at p). For each crack's plane: the
 * depth f at which the ray crosses it (s0 / (k - v.n), where s0 is the warped point's distance from the trace
 * along the plane's normal; once with the warp at the top, again with the warp where that first answer says),
 * held to the plane (0 to its depth there) and counted in the cell where the ray is at that depth; box-filtered
 * over the footprint carried down to that depth. The plane is milkier for a main crack, toward its top, and where
 * the ray goes through it at a slant (seen edge-on a sheet of frost is thick); it thins toward its foot.
 */
function gatherTop(F: IceFields, p: N, v: N, dX: N, dY: N, g: Gathered, Vs: N, aMax: N): void {
  const vLen = sqrt(dot(v, v).add(1)).toVar();
  const y0 = p.sub(Vs).toVar();
  /** one plane: its depth along it now, and whether its trace is there yet (a click's grows) */
  const plane = (S: N, sIn: N, sOut: N, first: N, depthAt: (t: N) => N, traced: (t: N) => N): void => {
    const rel0 = y0.sub(S.a).toVar();
    const s00 = dot(rel0, S.n).toVar();
    const den0 = S.k.sub(dot(v, S.n));
    const den = select(abs(den0).lessThan(1e-4), select(den0.lessThan(0), float(-1e-4), float(1e-4)), den0).toVar();
    // the pixel's footprint across the plane's trace (half)
    const aS = abs(dot(dX, S.n)).add(abs(dot(dY, S.n))).mul(0.5).add(1e-5).toVar();
    // (could the ray cross this plane inside the ice, and in this cell, wherever the warp puts it?)
    const fA = s00.div(den);
    const slack = float(JAG_MAX).div(abs(den));
    If(fA.add(slack).greaterThanEqual(max(sIn, 0)).and(fA.sub(slack).lessThan(min(sOut, ICE_M))), () => {
      const f0 = clamp(fA, 0, ICE_M);
      const V1 = warpAt(F, p.add(v.mul(f0)), f0, aMax);
      const rel = p.sub(V1).sub(S.a).toVar();
      const s0 = dot(rel, S.n);
      const u0 = dot(rel, S.eh);
      const f = s0.div(den).toVar();
      const ve = dot(v, S.eh);
      const fc = clamp(f, 0, ICE_M);
      const D = depthAt(clamp(u0.add(ve.mul(fc)).div(S.len), 0, 1)).toVar();
      const z = min(fc, D).toVar();
      const t = sheetT(S, u0.add(ve.mul(z)), z).toVar();
      If(D.greaterThan(0.002).and(z.greaterThanEqual(sIn)).and(z.lessThan(sOut)).and(t.greaterThanEqual(0)).and(t.lessThan(1)), () => {
        sheetMilk(g, S, p, v, vLen, f, z, D, t, den, aS);
      });
    });
    // the trace, from the cell the ray starts in (through the warp at the top)
    const tt = clamp(dot(rel0, S.eh).div(S.len), 0, 1);
    const dd = length(rel0.sub(S.e.mul(tt)));
    const closer = dd.lessThan(g.dTr).and(first.greaterThan(0.5)).and(traced(tt).greaterThan(0.5));
    g.wTr.assign(select(closer, mix(S.wa, S.wb, tt), g.wTr));
    g.aTr.assign(select(closer, aS, g.aTr));
    g.dTr.assign(select(closer, dd, g.dTr));
  };
  walkCells(F, p, v, float(ICE_M), (id, sIn, sOut, first) => {
    If(id.greaterThanEqual(F.net.count), () => {
      If(first.greaterThan(0.5), () => {
        centre(F, id, y0, aMax, g);
      });
    }).Else(() => {
      const S = segment(F, id);
      plane(S, sIn, sOut, first, (t) => mix(S.da, S.db, t), () => float(1));
    });
  }, F.cells, F.net.K, netGrid(F));
  // a click's cracks, through the same warp: each trace there once its tip has passed, each plane going down
  // behind it; and the crushed ice at the point
  If(clickLive.greaterThan(0.5), () => {
    walkCells(F, p, v, float(ICE_M), (id, sIn, sOut, first) => {
      const S = segment(F, id, F.clickSegs, 3);
      If(S.t2.w.greaterThan(2.5), () => {
        If(first.greaterThan(0.5), () => {
          const fx: N = clickFx.element(S.t2.z.add(0.5).toInt());
          const h = clamp(clickClock.sub(fx.y).div(fx.z), 0, 1);
          centre(F, id, y0, aMax, g, F.clickSegs, 3, smoothstep(0, 0.25, clickClock.sub(fx.x)).mul(float(1).sub(smoothstep(0.34, 0.8, h))));
        });
      }).Else(() => {
        plane(S, sIn, sOut, first, (t) => clickNow(S, t), (t) => clickTraced(S, t));
      });
    }, F.clickCells, CLICK_K, clickGrid(F));
  });
}

/** Bubbles frozen in at depth, in strings (they rise as the ice grows down), at two depths: seen through the ice
 *  they sit where the ray reaches their depth, so they too slide as the camera turns. Faint, and gone before
 *  they are finer than the pixel. */
function bubbles(p: N, v: N, aMax: N): N {
  let sum: N = float(0);
  for (const [zL, salt] of [[0.2, 5], [0.46, 9]]) {
    const cellB = 0.055;
    const h = p.add(v.mul(zL));
    const id = floor(h.div(cellB));
    const r = hash4(id, salt);
    const c = id.add(r.xy.mul(0.6).add(0.2)).mul(cellB);
    // a string from zL down a few centimetres: seen from p it runs from c back toward the eye
    const len = r.z.mul(0.07).add(0.015);
    const sv = v.mul(len.negate());
    const qv = h.sub(c);
    const tq = clamp(dot(qv, sv).div(max(dot(sv, sv), 1e-9)), 0, 1);
    const dq = length(qv.sub(sv.mul(tq)));
    // beads every 5 mm of it (where it is seen end on they lie over one another)
    const bead = smoothstep(0.42, 0.12, abs(fract(tq.mul(len).div(0.005).add(r.w)).sub(0.5)));
    const beads = mix(float(1), bead, smoothstep(0.002, 0.006, length(sv)));
    const rb = r.w.mul(0.0012).add(0.0008);
    const cov = float(1).sub(smoothstep(rb.sub(aMax), rb.add(aMax), dq)).mul(min(rb.div(aMax), 1));
    sum = sum.add(step(0.5, r.x).mul(cov).mul(beads).mul(Math.exp(-zL / 0.6)));
  }
  return sum.mul(float(1).sub(smoothstep(0.0015, 0.005, aMax)));
}

/** The grains' octaves: a jittered grid of clumps of snow each (cell metres, the share of cells with one, the
 *  clumps' radius from and to, metres, as a Gaussian's sigma; the pixel's width, metres, at which it begins and is
 *  whole) */
const GRAINS = [
  { cell: 0.35, share: 0.85, r0: 0.003, r1: 0.007, from: 0.003, full: 0.005, salt: 61 },
  { cell: 0.75, share: 0.85, r0: 0.009, r1: 0.018, from: 0.005, full: 0.008, salt: 67 },
  { cell: 1.6, share: 0.85, r0: 0.022, r1: 0.045, from: 0.009, full: 0.013, salt: 73 },
];
/** the pixel's own filter, a Gaussian this many pixels across (sigma) */
const GRAIN_PX = 0.42;
/**
 * Snow lying on the ice in clumps, coarser than the tile's specks (t1, t2): world-fixed, each clump an elliptical
 * Gaussian, drawn as the pixel sees it (the clump convolved with the pixel's footprint, dX and dY carried into the
 * world: what is finer than the pixel spreads its light over it, so nothing pops and the mean holds). Near, the
 * clumps are a few among the tile's many specks; where the tile's specks have gone to their mip's mean, they are
 * what is left of the snow. Each octave reads the four cells round the point and gives way to nothing once a
 * pixel is a third of its cell deep (the clumps are then far under the pixel).
 */
function grains(xz: N, dX: N, dY: N, thick: N): N {
  if (FAR_OLD) return float(0);
  const sum = float(0).toVar();
  // (worked out only while switched on, and per octave only where it shows: in once a pixel is `from` to `full` wide,
  // where the tile's specks have gone (about 12 m out low over the lake at 2x); out where a pixel is half a cell deep)
  If(iceFar.greaterThan(0.5), () => {
    const s2 = GRAIN_PX * GRAIN_PX;
    // the pixel's filter in the world (sigma^2 J J^T)
    const pxx = dX.x.mul(dX.x).add(dY.x.mul(dY.x)).mul(s2).toVar();
    const pxy = dX.x.mul(dX.y).add(dY.x.mul(dY.y)).mul(s2).toVar();
    const pyy = dX.y.mul(dX.y).add(dY.y.mul(dY.y)).mul(s2).toVar();
    const deep = max(length(dX), length(dY)).toVar();
    const wide = min(length(dX), length(dY)).toVar();
    for (const o of GRAINS) {
      const wo = smoothstep(o.from, o.full, wide).mul(float(1).sub(smoothstep(o.cell / 4, o.cell / 2, deep))).toVar();
      If(wo.greaterThan(0.002), () => {
        const base = floor(xz.div(o.cell).sub(0.5)).toVar();
        let oct: N = float(0);
        for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const id = base.add(vec2(i, j));
          const h = hash4(id, o.salt);
          const d = xz.sub(id.add(h.xy.mul(0.6).add(0.2)).mul(o.cell));
          // its size; round (what shape it has is under the pixel or near it wherever it is drawn)
          const r = mix(float(o.r0), float(o.r1), h.z.mul(h.z));
          const r2 = r.mul(r);
          const sxx = r2.add(pxx);
          const syy = r2.add(pyy);
          const det = max(sxx.mul(syy).sub(pxy.mul(pxy)), 1e-14);
          const q = syy.mul(d.x.mul(d.x)).sub(pxy.mul(d.x.mul(d.y)).mul(2)).add(sxx.mul(d.y.mul(d.y))).div(det);
          // (the clump through the pixel's filter: r^2 / sqrt(det S), its peak, times the Gaussian of the distance;
          // present in a share of the cells, each its own brightness)
          const v = r2.mul(inversesqrt(det)).mul(exp(q.mul(-0.5)));
          oct = oct.add(v.mul(step(h.w, o.share)).mul(h.w.mul(0.4 / o.share).add(0.55)));
        }
        sum.addAssign(oct.mul(wo));
      });
    }
  });
  return sum.mul(thick);
}

/** The nearest trace to y (world x, z) among the planes the grown index lists in y's cell (all within 0.25 m of
 *  it), its weight and the trace's normal; worked out only where `on` (else 1 km away). */
function traceAt(F: IceFields, y: N, on: N): { d: N; dir: N; w: N } {
  const d = float(1e3).toVar();
  const w = float(0).toVar();
  const dir = vec2(1, 0).toVar();
  const G = F.grown!;
  If(on, () => {
    const c: N = floor(y.sub(vec2(G.lo[0], G.lo[1])).div(G.net.cell)).toVar();
    If(c.x.greaterThanEqual(0).and(c.x.lessThan(G.net.G)).and(c.y.greaterThanEqual(0)).and(c.y.lessThan(G.net.G)), () => {
      const ci = c.y.mul(G.net.G).add(c.x).toVar();
      const head = csrAt(F, ci).toVar();
      const end = csrAt(F, ci.add(1)).toVar();
      {
        Loop(G.net.K, ({ i }: N) => {
          const at = head.add(float(i));
          If(at.greaterThanEqual(end), () => {
            Break();
          });
          const id = csrAt(F, at).toVar();
          If(id.lessThan(G.net.count), () => {
            const S = segment(F, id);
            const rel = y.sub(S.a);
            const tt = clamp(dot(rel, S.eh).div(S.len), 0, 1);
            const dd = length(rel.sub(S.e.mul(tt))).toVar();
            If(dd.lessThan(d), () => {
              d.assign(dd);
              w.assign(mix(S.wa, S.wb, tt));
              dir.assign(S.n);
            });
          });
        });
      }
    });
  });
  return { d, dir, w };
}

/** Hairlines on the grown ice: the inset's own (its network's field shrunk 3.3 times and turned 20 degrees, drawn as
 *  the 66 m cut draws them), laid hex-stochastically so that nothing repeats or mirrors at any distance: a
 *  triangular lattice HAIR_L metres across; at each corner of the triangle the point lies in, the field is read
 *  through that corner's own hashed window (moved only, never turned or mirrored, always inside the field), and the
 *  three are drawn and summed by sharpened weights (the mean holds; a line fades out over the edge of its window as
 *  the next one's fade in). y: the point through the warp; rx, ry: the pixel's steps turned into the field's frame. */
const HAIR_L = 5;
function hairHex(F: IceFields, y: N, rx: N, ry: N, jit: N): N {
  const k = 3.3 / F.grown!.hairSize;
  const reach = HAIR_L * k + 0.03;
  const st = y.div(HAIR_L);
  const sk = vec2(st.x.sub(st.y.mul(0.57735027)), st.y.mul(1.15470054));
  const base = floor(sk).toVar();
  const f = fract(sk);
  const zz = float(1).sub(f.x).sub(f.y);
  const up = zz.greaterThan(0);
  const p4 = (x: N): N => x.mul(x).mul(x.mul(x));
  const w1 = p4(abs(zz)).toVar();
  const w2 = p4(select(up, f.y, float(1).sub(f.y))).toVar();
  const w3 = p4(select(up, f.x, float(1).sub(f.x))).toVar();
  const ws = w1.add(w2).add(w3);
  const one = (off: N, w: N): N => {
    const v = base.add(off);
    const corner = vec2(v.x.add(v.y.mul(0.5)), v.y.mul(0.8660254)).mul(HAIR_L);
    const o = hash4(v, 83).xy.mul(1 - 2 * reach).add(reach);
    const q = y.sub(corner);
    const hp = vec2(q.x.mul(0.94).sub(q.y.mul(0.342)), q.x.mul(0.342).add(q.y.mul(0.94))).mul(k).add(o).add(jit);
    const hm = crackAt(F, hp);
    const hd = hm.d.div(3.3);
    const ha = abs(dot(hm.dir, rx)).add(abs(dot(hm.dir, ry))).mul(0.7).add(0.0003);
    const hw = hm.w.mul(0.0016).add(0.0008);
    return float(1).sub(smoothstep(hw.sub(ha), hw.add(ha), hd)).mul(hm.w.mul(0.4).add(0.25)).mul(min(hw.div(ha), 1).mul(0.6).add(0.4)).mul(w);
  };
  return one(select(up, vec2(0, 0), vec2(1, 1)), w1).add(one(select(up, vec2(0, 1), vec2(1, 0)), w2))
    .add(one(select(up, vec2(1, 0), vec2(0, 1)), w3)).div(ws);
}

/** The black ice at a pixel of the top. */
export function iceSurface(terrain: Terrain, F: IceFields, i: IceInputs): IceSurface {
  const { view } = i;
  // what the light reads of the ice, declared before the gate so the light (outside it) reads them (TSL: a node
  // first built inside an If() reads zero after it); on land, where the gate is shut, they are never shown
  const iceV = vec3(0).toVar();
  const nIceV = vec3(0, 1, 0).toVar();
  const work = (): void => {
    const { ice, nIce } = iceAt(terrain, F, i);
    iceV.assign(ice);
    nIceV.assign(nIce);
  };
  if (i.gate) If(i.gate, work);
  else work();
  return iceLight(iceV, nIceV, view);
}

/** The ice's colour and its dimpled normal at the pixel (iceSurface's work, inside its gate). */
function iceAt(terrain: Terrain, F: IceFields, i: IceInputs): { ice: N; nIce: N } {
  const size = terrain.size;
  const { xz, near, view, fld, t1, t2, g1, g2, click, dX, dY } = i;
  const uvI = i.uvI;
  if (GAB.has('ice')) return { ice: v3(ICE_BODY[1].slice(1)), nIce: vec3(0, 1, 0) };
  // the view ray, refracted into the ice: metres sideways (away from the eye) for each metre down
  const sinI = length(view.xz);
  const sinR = sinI.div(ICE_N);
  const tanR = sinR.div(sqrt(max(float(1).sub(sinR.mul(sinR)), 1e-4)));
  const v = view.xz.div(max(sinI, 1e-4)).mul(tanR).negate().toVar();
  // the pixel's footprint (half, metres): the planes are followed exactly while it is inside the index's margin
  const aMax = length(dX).add(length(dY)).mul(0.5).toVar();
  const exact = float(1).sub(smoothstep(F.net.margin * 0.45, F.net.margin * 0.9, aMax)).mul(iceDepth).toVar();
  const g = gathered();
  // the warp at the top (the jag): every look-up of the network below is made through it
  const Vs = (GAB.has('warp') ? vec2(0) : warpAt(F, xz, float(0), aMax)).toVar();
  If(exact.greaterThan(0), () => {
    gatherTop(F, xz, v, dX, dY, g, Vs, aMax);
  });

  // the far view: the traces' distance field, and the sheets as a soft band beside them. On the grown network:
  // the nearest trace from the pixel's cell of the index while a pixel is under about a metre, and the coverage's
  // mips (the mean of what is drawn nearer) from there on; the sheets' band from the coverage
  let m: { d: N; dir: N; w: N };
  let farLift: N;
  let covK: N = null;
  let covWhite: N = null;
  if (F.grown) {
    const G = F.grown;
    const y = xz.sub(Vs).toVar();
    covK = smoothstep(0.3 / NET_FAR, 0.55 / NET_FAR, aMax).toVar();
    m = traceAt(F, y, exact.lessThan(1).and(covK.lessThan(1)));
    const texel = G.net.spec.size / G.net.covN;
    const cv = texture(G.cov, y.sub(vec2(G.lo[0], G.lo[1])).div(G.net.spec.size), log2(max(aMax.mul(2 / texel), 1e-3)));
    farLift = cv.y;
    // (a crack's packed snow from afar: a line about a pixel wide at a quarter, as the line below draws it, so its
    // mean over the pixel is the trace's metres a square metre times 0.0856 the pixel's half footprint)
    covWhite = cv.x.mul(COV_R * 0.0856).mul(aMax);
  } else {
    m = crackAt(F, uvI.sub(Vs.div(size)));
    farLift = m.w.mul(exp(m.d.mul(-1 / 0.16))).mul(0.42);
  }
  const d = mix(m.d, g.dTr, exact);
  const w = mix(m.w, g.wTr, exact);
  const aa = mix(abs(dot(m.dir, dX)).add(abs(dot(m.dir, dY))).mul(0.7), g.aTr, exact).add(0.0004);
  // snow packed in the crack: hair-thin to a finger wide along its length, in blobs
  const swell = smoothstep(0.35, 0.85, fld.x).mul(1.4).add(t1.w.mul(0.7)).add(0.25);
  // and here and there a drift of it over the crack, a hand or two wide
  const blob = smoothstep(0.76, 0.93, fld.x.mul(0.7).add(fld.w.mul(0.45))).mul(smoothstep(0.55, 0.85, w)).mul(t1.w.mul(0.05).add(0.02));
  // (near a crushed centre the cracks are packed wide with what was pushed into them)
  const crushNear = g.crushNear.mul(exact).toVar();
  const pool = GAB.has('jag') ? float(0) : smoothstep(0.35, 0.75, jagTap(F, xz.div(0.23).add(0.17), log2(max(aMax.mul((2 * F.jag.image.width) / 0.23), 1))).z);
  const half = mix(float(0.0004), float(0.0016), w.mul(w)).mul(swell).add(blob).add(crushNear.mul(crushNear).mul(pool.mul(0.03).add(0.004)));
  const core = float(1).sub(smoothstep(half.sub(aa), half.add(aa), d)).mul(min(half.div(aa), 1).mul(0.5).add(0.5));
  // hairlines on the surface only, finer than the network: its own field, turned and mirrored so it has no edge,
  // in some plates and not others (on the grown network: the same field laid hex-stochastically, hairHex)
  let hair: N;
  if (GAB.has('hair')) hair = float(0);
  else if (F.grown) {
    const jit = vec2(fld.x.sub(0.5), fld.w.sub(0.5)).mul((0.3 * 2.2) / F.grown.hairSize);
    const rx = vec2(dX.x.mul(0.94).sub(dX.y.mul(0.342)), dX.x.mul(0.342).add(dX.y.mul(0.94)));
    const ry = vec2(dY.x.mul(0.94).sub(dY.y.mul(0.342)), dY.x.mul(0.342).add(dY.y.mul(0.94)));
    hair = hairHex(F, xz.sub(Vs), rx, ry, jit).mul(smoothstep(0.42, 0.72, fld.w.mul(0.65).add(t1.x.mul(0.5))));
  } else {
    const jit = vec2(fld.x.sub(0.5), fld.w.sub(0.5)).mul(0.3 / size).toVar();
    const y0 = xz.sub(Vs);
    const hp = vec2(y0.x.mul(0.94).sub(y0.y.mul(0.342)), y0.x.mul(0.342).add(y0.y.mul(0.94))).mul(3.3 / size).add(0.5).add(jit.mul(2.2)).toVar();
    const flip = step(0.5, fract(hp.mul(0.5))).mul(2).sub(1); // which way the mirror runs here
    const hm = crackAt(F, abs(fract(hp.mul(0.5)).mul(2).sub(1)));
    const hd = hm.d.div(3.3);
    const hdir = hm.dir.mul(flip);
    const rx = vec2(dX.x.mul(0.94).sub(dX.y.mul(0.342)), dX.x.mul(0.342).add(dX.y.mul(0.94)));
    const ry = vec2(dY.x.mul(0.94).sub(dY.y.mul(0.342)), dY.x.mul(0.342).add(dY.y.mul(0.94)));
    const ha = abs(dot(hdir, rx)).add(abs(dot(hdir, ry))).mul(0.7).add(0.0003);
    const hw = hm.w.mul(0.0016).add(0.0008);
    const plates = smoothstep(0.42, 0.72, fld.w.mul(0.65).add(t1.x.mul(0.5)));
    hair = float(1).sub(smoothstep(hw.sub(ha), hw.add(ha), hd)).mul(hm.w.mul(0.4).add(0.25)).mul(min(hw.div(ha), 1).mul(0.6).add(0.4)).mul(plates);
  }

  // the plates: mottled, darker and lighter by plate-sized fields; the clear ice milky where a crack's sheet is
  const mottle = clamp(fld.w.mul(1.1).add(t1.w.mul(0.6)).add(t2.w.mul(0.35)).sub(0.42), 0, 1);
  const body = ramp(mottle, ICE_BODY);
  // (a click's traces are the shader's, above, drawn as the lake's own are wherever those are (exact); the slot's
  // cores, a canvas's soft strokes several centimetres wide, only where they give out, as the far view's field does
  // for the lake's: blended in from a footprint of 3 mm they were a blurred band about ten times the trace's width,
  // October 10, "blurrier on top". Read through the warp, so the two lie where each other's are.)
  const clickW = GAB.has('slot') ? vec3(0) : clickAt(uvI.sub(Vs.div(size))).mul(step(0.001, click.x.add(click.y).add(click.z)));
  // (round a crushed centre the ice is broken small all through, and milkier)
  // (and over a few hands round it, a cloud of fine fractures: milky in patches)
  const broken = GAB.has('jag') ? float(0) : smoothstep(0.3, 0.7, jagTap(F, xz.div(0.7).add(0.41), log2(max(aMax.mul((2 * F.jag.image.width) / 0.7), 1))).w);
  const milk = mix(farLift, g.milk.mul(1.25).add(crushNear.mul(0.35)).add(pow(crushNear, 0.35).mul(broken.mul(0.22).add(0.06))), exact);
  // (the bubbles are gone past a pixel of 5 mm: not worked out there)
  const bub = float(0).toVar();
  if (!GAB.has('bubbles')) If(aMax.lessThan(0.005), () => {
    bub.assign(bubbles(xz, v, aMax).mul(0.5));
  });
  // (the slot's lift beside a click's cracks is drawn flat; its sheets are the planes now, so it is only a tint)
  const lift = max(clamp(max(milk, max(hair.mul(0.55), bub)), 0, 1).mul(near), clickW.y.mul(0.32));
  const clear = ramp(lift, SHEET);
  // grains of snow lying on the ice, fine and coarse, thick in places and thin in others
  const thickly = smoothstep(0.3, 0.7, fld.x.mul(0.6).add(t1.w.mul(0.5)));
  const specks = smoothstep(0.74, 0.8, t2.w).mul(thickly).mul(0.9).add(smoothstep(0.79, 0.84, t1.w).mul(smoothstep(0.4, 0.7, t2.w)).mul(0.85))
    .add(grains(xz, dX, dY, smoothstep(0.25, 0.75, fld.x).add(0.35)));
  // the packed snow is not one white: thinner toward its edges, grey where the ice shows through it
  let packed: N = core.mul(t2.w.mul(0.35).add(0.68)).mul(smoothstep(-0.4, 0.6, float(1).sub(d.div(max(half, 1e-4)))).mul(0.4).add(0.6));
  if (covK) packed = mix(packed, covWhite, covK);
  const frost = g.frost.mul(exact).mul(t2.w.mul(0.3).add(0.7));
  const white = max(clamp(max(packed, frost).add(specks), 0, 1).mul(near), clickW.x.mul(CLICK_SOFT ? smoothstep(0.003, 0.009, aMax) : exact.oneMinus()));
  const crush = g.crush.mul(exact).mul(near).toVar();
  const ice = mix(mix(max(body, clear), v3(ICE_SNOW), white), v3(CRUSH).mul(t2.w.mul(0.12).add(0.9)), crush).toVar();
  // its surface: all but flat, dimpled
  const dimple = g1.mul(0.001).add(g2.mul(0.00035)).mul(near);
  const nIce = normalize(vec3(dimple.x.negate(), 1, dimple.y.negate())).toVar();
  return { ice, nIce };
}

/** The light on the ice, from its colour and normal (outside the gate: cheap, and the top mixes it by its cover). */
function iceLight(ice: N, nIce: N, view: N): IceSurface {
  return {
    nIce,
    ice,
    direct({ L, H, E, E0, keyHue, lightColor }) {
      // what lies in the ice is seen by the light it scatters back; in the pine's shadow about half
      const nl = clamp(dot(nIce, L), 0, 1).toVar();
      const iceHue = mix(keyHue, vec3(1), 0.93);
      const diffuse = ice.mul(iceHue).mul(E.mul(nl).mul(0.55 / 0.9).add(E0.mul(0.45)).mul(1 - STAR_SHARE));
      // the curtain's sheen (see SHEEN_WIDE). No lamp's highlight: the widest thing in the sky has no point
      // to reflect. The surface's dimples only trouble it a little (half their tilt), so the core is a soft
      // patch and not a scatter of sparks; toward a glancing eye the ice returns more, up to three times.
      const nh = clamp(dot(normalize(mix(vec3(0, 1, 0), nIce, 0.5)), H), 0, 1);
      const fres = pow(clamp(float(1).sub(dot(view, H)), 0, 1), 5).mul(0.98).add(0.02);
      const lobes = pow(nh, SHEEN_WIDE_POWER).mul(SHEEN_WIDE_LUM).add(pow(nh, SHEEN_CORE_POWER).mul(SHEEN_CORE_LUM));
      const sheenHue = mix(SHEEN_HUE, lightColor.div(max(luminance(lightColor), 1e-4)), 0.3);
      const specular = sheenHue.mul(lobes.mul(clamp(E, 0, SHEEN_KEY_MAX)).mul(clamp(fres.mul(1 / 0.02), 1, 3)).mul(nl));
      return { diffuse, specular };
    },
    indirect(fill, env, v) {
      const diffuse = ice.mul(luminance(fill).mul(6).add(STAR_SHARE));
      // the lake carries the sky: the aurora's light in the ice's surface, strongest at a glancing eye
      const nv = clamp(dot(nIce, v), 0, 1);
      const fres = pow(float(1).sub(nv), 5).mul(0.98).add(0.02);
      const sky = env.uSkyLight;
      const specular = mix(sky, vec3(0.3, 1.0, 0.86).mul(luminance(sky)), 0.5).mul(0.03 / KEY_REF).add(SKY.mul(0.004)).mul(fres);
      return { diffuse, specular };
    },
  };
}

// ---- the ice in the cut faces ----

// The section's ice and water, as they should show (the faces carry their own light: ground-light.ts FaceLight):
// white snow-ice on top (snow that flooded and froze), clear black congelation ice under it, dark water.
const SEC = {
  rim: shown(226, 244, 248),
  snowIce: shown(208, 216, 220),
  snowIceLow: shown(184, 195, 201),
  snowIceGrain: shown(240, 244, 245),
  snowIceBubble: shown(150, 164, 170),
  clear: shown(7, 17, 20),
  clearHigh: shown(14, 33, 38),
  bubble: shown(170, 196, 202),
  milk: shown(118, 156, 164),
  sheet: shown(222, 232, 235),
  underside: shown(30, 52, 58),
  water: shown(9, 24, 32),
  waterDeep: shown(4, 11, 17),
};

/** What the cut face gives the ice: the world point on the face and its outward normal, the eye's direction,
 *  metres along the faces (q), a fine field of the face (w3), the height of a pixel (aa). */
export interface SectionInputs {
  p: N;
  nf: N;
  view: N;
  q: N;
  w3: N;
  aa: N;
  /** where the section can show (a bool node built outside any If()), and the metres of the face to a pixel, taken
   *  outside it (the section takes no other derivative, so its gate needs no margin). Left out, it is worked out at
   *  every pixel. */
  gate?: N;
  px?: N;
}

/**
 * The lake's ice and the water under it where a cut face goes through them (the ice's top is world y = 0, its
 * foot ICE_M below). `lake` is the colour; `isWater` 1 below the ice.
 *
 * Each crack's plane that meets the face is drawn where it meets it: a white fractured sheet from the top down to
 * that crack's depth, frosted wide at the top, jagged, splitting into strands toward its foot. Behind the face the
 * clear ice is a window: the view goes on into the slab (refracted) and the planes it crosses there show as milk,
 * fading with the distance in.
 */
export function iceSection(F: IceFields, s: SectionInputs): { lake: N; isWater: N; rim: N } {
  if (!s.gate) return sectionAt(F, s);
  const px = s.px ?? max(max(fwidth(s.q), fwidth(s.p.y)), 1e-5).toVar();
  const lake = vec3(0).toVar();
  const isWater = float(0).toVar();
  If(s.gate, () => {
    const r = sectionAt(F, { ...s, px });
    lake.assign(r.lake);
    isWater.assign(r.isWater);
  });
  return { lake, isWater, rim: v3(SEC.rim) };
}

/** The section at a pixel (iceSection's work, inside its gate when it has one). */
function sectionAt(F: IceFields, s: SectionInputs): { lake: N; isWater: N; rim: N } {
  const { p, nf, view, q, w3, aa } = s;
  const y = p.y;
  const z = y.negate().toVar();
  // metres of the face to a pixel (fwidth before any branch: taken by iceSection when it gates the section)
  const px = (s.px ?? max(max(fwidth(q), fwidth(y)), 1e-5)).toVar();
  const fine = float(1).sub(smoothstep(0.002, 0.012, px)).toVar();
  // --- the snow-ice: snow that flooded and froze, 10 to 17 cm: white, granular, full of small bubbles; its foot
  // uneven, in lobes and fingers into the clear ice under it ---
  const lobes = mx_noise_float(vec2(q.mul(3.3), 1.9));
  const hs = mx_noise_float(vec2(q.mul(0.55), 3.7)).mul(0.025).add(0.13).add(lobes.mul(0.016)).add(w3.mul(0.006))
    .add(max(mx_noise_float(vec2(q.mul(17), 5.3)), 0).mul(0.02).mul(smoothstep(-0.2, 0.5, lobes)))
    .add(mx_noise_float(vec2(q.mul(70), 2.9)).mul(0.003)).toVar();
  // (and under it, in places, a centimetre or two of ice clouded with bubbles before the clear)
  const haze = float(1).sub(smoothstep(0, mx_noise_float(vec2(q.mul(6), 8.1)).mul(0.012).add(0.012), z.sub(hs))).mul(step(hs, z))
    .mul(smoothstep(-0.1, 0.5, mx_noise_float(vec2(q.mul(2.4), 4.6)))).mul(0.5);
  const inSI = max(float(1).sub(smoothstep(hs.sub(aa), hs.add(aa), z)), haze);
  // (granular: grains of a millimetre or two, each its own white; in thin layers where the lake flooded its snow
  // more than once; greyer where the bubbles are thick, and toward its foot)
  // (worked out only down to its foot and its haze, 2.4 cm under it at most: below, inSI is 0 and the mix takes none
  // of it; round seven A2, the cut face at his start view, the same image)
  const snowIce = vec3(0).toVar();
  If(z.lessThan(hs.add(aa).add(0.03)), () => {
  const gc = vec2(q, y).div(0.0018);
  const gh = hash4(floor(gc), 23);
  const grainK = float(1).sub(smoothstep(0.0009, 0.0035, px));
  const gr = gh.z.mul(0.0005).add(0.00035);
  const inGrain = float(1).sub(smoothstep(gr.sub(px), gr.add(px), length(fract(gc).sub(gh.yw.mul(0.4).add(0.3)).mul(0.0018)))).mul(grainK);
  const grain = gh.x.sub(0.5).mul(0.2).mul(inGrain).add(mx_noise_float(vec2(q.mul(40), y.mul(40))).mul(0.06)).add(mx_noise_float(vec2(q.mul(9), y.mul(26))).mul(0.05));
  const layers = smoothstep(0.55, 0.95, abs(mx_noise_float(vec2(q.mul(2.2), z.mul(38).add(mx_noise_float(vec2(q.mul(1.4), 2.2)).mul(1.2)))))).mul(0.07);
  const greyed = smoothstep(0.25, 0.8, mx_noise_float(vec2(q.mul(3.1), z.mul(9)).add(4.4))).mul(0.25);
  let si: N = mix(v3(SEC.snowIce), v3(SEC.snowIceLow), smoothstep(0.35, 1, z.div(hs)).mul(0.7).add(greyed)).mul(grain.sub(layers).add(1));
  si = mix(si, v3(SEC.snowIceGrain), step(0.8, gh.x).mul(inGrain));
  // bubbles: round, a third of a millimetre to a millimetre and a half, a grey disc with a bright edge
  const bc = vec2(q, y).div(0.004);
  const bh2 = hash4(floor(bc), 31);
  const bo = fract(bc).sub(bh2.xy.mul(0.5).add(0.25)).mul(0.004);
  const brad = bh2.z.mul(0.0011).add(0.0003);
  const bd = length(bo);
  const bubK = float(1).sub(smoothstep(0.0005, 0.002, px)).mul(step(0.62, bh2.w));
  const inBub = float(1).sub(smoothstep(brad.sub(px), brad.add(px), bd)).mul(bubK);
  const bubEdge = float(1).sub(smoothstep(0, px.mul(1.5), abs(bd.sub(brad)))).mul(bubK);
  snowIce.assign(mix(mix(si, v3(SEC.snowIceBubble), inBub.mul(0.6)), v3(SEC.snowIceGrain), bubEdge.mul(0.5)));
  });
  // --- the clear ice: black, a little teal where the light comes down into it, in vertical columns ---
  // (worked out only above the ice's foot, ICE_M and at most 1.4 cm more: below it the water is all that shows)
  const clear = vec3(0).toVar();
  If(z.lessThan(float(ICE_M + 0.02).add(aa)), () => {
  const colK = float(1).sub(smoothstep(0.004, 0.02, px));
  const column = mx_noise_float(vec2(q.mul(36), y.mul(1.4))).mul(colK);
  const cl: N = mix(v3(SEC.clear), v3(SEC.clearHigh), exp(z.sub(hs).mul(-1 / 0.22))).mul(column.mul(0.22).add(1));
  // bubble strings: vertical lines of beads, in some columns, over part of the depth
  const cq = floor(q.div(0.016));
  const br = hash4(vec2(cq, 7), 13);
  const bx = cq.add(br.x.mul(0.6).add(0.2)).mul(0.016);
  const z1 = hs.add(0.04).add(br.y.mul(0.4));
  const z2 = z1.add(br.z.mul(0.22).add(0.04));
  // (each bead its own size, place and shape, taller than wide; some missing; the string sways a little)
  const bz = floor(z.div(0.006));
  const bh = hash4(vec2(cq, bz), 17);
  const rb = br.w.mul(0.0005).add(0.0003).mul(bh.x.mul(1.2).add(0.4));
  const dx = abs(q.sub(bx).sub(mx_noise_float(vec2(z.mul(9), cq)).mul(0.0012)));
  const dz = abs(z.sub(bz.add(bh.y.mul(0.5).add(0.25)).mul(0.006))).div(bh.z.mul(0.8).add(1.1));
  const beadK = float(1).sub(smoothstep(rb.sub(px), rb.add(px), length(vec2(dx, dz)))).mul(min(rb.div(px), 1)).mul(step(0.3, bh.w));
  const inString = step(0.72, br.x.mul(0.6).add(br.y.mul(0.4))).mul(smoothstep(z1, z1.add(0.01), z)).mul(float(1).sub(smoothstep(z2.sub(0.01), z2, z)));
  const strings = beadK.mul(inString).mul(float(1).sub(smoothstep(0.0012, 0.004, px)));
  clear.assign(mix(cl, v3(SEC.bubble), strings.mul(0.75)));
  });

  // --- the cracks: where their planes meet the face, and seen through it ---
  const sheet = float(0).toVar();
  const milk = float(0).toVar();
  const T = float(1).toVar();
  // the view refracted in through the face, and the face's own direction along it (horizontal)
  const inc = view.negate();
  const cosi = dot(view, nf);
  const eta = 1 / ICE_N;
  const kk = max(float(1).sub(cosi.mul(cosi).oneMinus().mul(eta * eta)), 0);
  const dIn = inc.mul(eta).add(nf.mul(cosi.mul(eta).sub(sqrt(kk)))).toVar();
  const along = normalize(vec2(nf.z.negate(), nf.x)).toVar();
  // (a hair inside the slab, so the face's own cell is the one the index has)
  const E = vec3(p.x.sub(nf.x.mul(0.002)), y, p.z.sub(nf.z.mul(0.002))).toVar();
  const SIN = 0.45;
  // (the network through the warp, as on the top: the jag)
  const Vf = warpAt(F, E.xz, max(z, 0), px).toVar();
  if (!GAB.has('facecracks')) If(z.greaterThan(-0.01).and(z.lessThan(ICE_M + 0.02)), () => {
    /** one plane where it meets the face (its line, from the cell the face is in) and behind it (its milk) */
    const visit = (S: N, id: N, shift: N, sIn: N, sOut: N, first: N, depthAt: (t: N) => N): void => {
      const rel = E.xz.sub(shift).sub(S.a).toVar();
      const G0 = dot(rel, S.n).add(S.k.mul(E.y)).toVar();
      // where the plane meets the face: its distance across, in the face, and how deep this crack goes here
      If(first.greaterThan(0.5), () => {
        const t = sheetT(S, dot(rel, S.eh), max(z, 0));
        const D = depthAt(clamp(t, 0, 1));
        const w = mix(S.wa, S.wb, clamp(t, 0, 1));
        const relD = z.div(max(D, 0.02));
        const grad = max(sqrt(dot(along, S.n).mul(dot(along, S.n)).add(S.k.mul(S.k))), 0.08);
        const r = hash4(vec2(id, 3), 29);
        // jagged: the fracture wanders a few millimetres either way down the face, and finer than that
        const gd = G0.div(grad).add(mx_noise_float(vec2(z.mul(9), id.mul(1.37))).mul(0.004)).add(mx_noise_float(vec2(z.mul(80), id.mul(2.1))).mul(0.0012));
        // splitting toward its foot into two strands
        const b0 = r.x.mul(0.35).add(0.4);
        const spread = smoothstep(b0, 1, relD).mul(r.y.mul(0.03).add(0.012));
        // (its width comes and goes: a sheet of frost here, a hairline there)
        const swell = smoothstep(-0.5, 0.7, mx_noise_float(vec2(z.mul(14), id.mul(0.53)))).mul(1.3).add(0.25);
        const hw = w.mul(0.0018).add(0.0008).mul(swell).add(exp(z.mul(-1 / 0.025)).mul(0.006)).mul(float(1).sub(smoothstep(b0, 1, relD).mul(0.45)));
        const strand = (o: N) => float(1).sub(smoothstep(hw.sub(px), hw.add(px), abs(gd.sub(o)))).mul(min(hw.div(px), 1).mul(0.6).add(0.4));
        const line = max(strand(spread), strand(spread.negate()));
        // and frost beside it near the top, a soft white a centimetre or two either side
        const halo = exp(abs(gd).mul(-1 / 0.008)).mul(exp(z.mul(-1 / 0.08))).mul(0.35);
        // fractured: whiter in places, greyer in others; it ends a little raggedly at its depth
        const tone = mx_noise_float(vec2(z.mul(26), id.mul(0.73))).mul(0.3).add(0.75);
        const inDepth = float(1).sub(smoothstep(D.sub(0.015), D.add(0.005), z.add(mx_noise_float(vec2(gd.mul(90), id)).mul(0.01))));
        const live = step(0, t).mul(step(t, 1)).mul(step(-0.002, z)).mul(step(0.002, D));
        sheet.assign(max(sheet, max(line.mul(tone), halo).mul(inDepth).mul(live)));
      });
      // the plane behind the face, seen through the clear ice
      const Gd: N = dot(dIn.xz, S.n).add(S.k.mul(dIn.y));
      const sHit = G0.negate().div(select(abs(Gd).lessThan(1e-4), float(1e-4), Gd));
      If(sHit.greaterThanEqual(sIn).and(sHit.lessThan(sOut)).and(sHit.greaterThan(0.004)), () => {
        const P = E.add(dIn.mul(sHit));
        const zh = P.y.negate();
        const t = sheetT(S, dot(P.xz.sub(shift).sub(S.a), S.eh), max(zh, 0));
        const D = depthAt(clamp(t, 0, 1));
        const w = mix(S.wa, S.wb, clamp(t, 0, 1));
        const ok = step(0, t).mul(step(t, 1)).mul(step(0, zh)).mul(float(1).sub(smoothstep(D.mul(0.85), D, zh)));
        const path = min(sqrt(S.k.mul(S.k).add(1)).div(abs(Gd)), 7);
        const dens = mix(float(0.08), float(0.3), w).mul(clamp(mx_noise_float(vec3(P.x.mul(26), zh.mul(2.6), P.z.mul(26))).mul(0.55).add(mx_noise_float(vec3(P.x.mul(2.2), zh.mul(30), P.z.mul(2.2))).mul(0.45)).add(mx_noise_float(vec3(P.x.mul(1.3), zh.mul(2.5), P.z.mul(1.3))).mul(0.75)).add(1), 0.08, 2.2));
        const alpha = float(1).sub(exp(dens.mul(path).negate())).mul(ok).mul(exp(sHit.mul(-1 / 0.2))).mul(float(1).sub(smoothstep(0.15, 0.42, sHit)));
        milk.addAssign(T.mul(alpha));
        T.mulAssign(float(1).sub(alpha));
      });
    };
    walkCells(F, E.xz, dIn.xz, float(SIN), (id, sIn, sOut, first) => {
      If(id.lessThan(F.net.count), () => {
        const S = segment(F, id);
        visit(S, id, Vf, sIn, sOut, first, (t) => mix(S.da, S.db, t));
      });
    }, F.cells, F.net.K, netGrid(F));
    // a click's cracks, to their depth now (through no warp: their traces are the slot's)
    If(clickLive.greaterThan(0.5), () => {
      walkCells(F, E.xz, dIn.xz, float(SIN), (id, sIn, sOut, first) => {
        const S = segment(F, id, F.clickSegs, 3);
        visit(S, id.add(7000), vec2(0), sIn, sOut, first, (t) => clickNow(S, t));
      }, F.clickCells, CLICK_K, clickGrid(F));
    });
  });
  // (the snow-ice is white through: what lies behind it does not show)
  let ice: N = mix(mix(clear, v3(SEC.milk), clamp(milk.mul(1.4), 0, 1)), snowIce, inSI);
  ice = mix(ice, v3(SEC.sheet), sheet.mul(mix(float(1), float(0.55), inSI)));
  // --- the ice's underside: rough, a thin paler skin; then the water, darkening with depth ---
  const foot = float(ICE_M).add(w3.mul(0.008)).add(mx_noise_float(vec2(q.mul(9), 1.3)).mul(0.006));
  const skin = float(1).sub(smoothstep(0.0, 0.012, abs(z.sub(foot)))).mul(0.5);
  ice = mix(ice, v3(SEC.underside), skin);
  const dw = z.sub(foot);
  const water = mix(v3(SEC.waterDeep), v3(SEC.water), exp(max(dw, 0).mul(-1 / 1.2))).mul(w3.mul(0.06).add(1));
  const isWater = smoothstep(aa.negate(), aa, dw);
  return { lake: mix(ice, water, isWater), isWater, rim: v3(SEC.rim) };
}
