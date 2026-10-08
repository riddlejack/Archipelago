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
// Nothing here reads a light by name. iceSurface() is called inside the top material's surface function, with
// the fields the ground has already sampled there; it returns the ice's colour and normal and the two halves of
// its light, which ground-light.ts TopLight calls from direct() and indirect().
import * as THREE from 'three/webgpu';
import {
  Break, If, Loop, abs, clamp, dot, exp, float, floor, fract, ivec2, length, luminance, max, min, mix, mx_noise_float,
  fwidth, normalize, pow, select, smoothstep, sqrt, step, texture, textureLoad, uint, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { KEY_REF, STAR_SHARE, SKY, beforeTone, hueOf, lumOf } from './ground-light';
import { ICE_M, SEG, crackNet, type CrackNet } from './ground-tex';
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
const ICE_GLOW = [
  [0, 7, 16, 18], [0.16, 10, 37, 42], [0.32, 16, 60, 67], [0.48, 27, 82, 91], [0.62, 38, 93, 102],
  [0.74, 56, 106, 116], [0.84, 74, 125, 135], [0.92, 101, 145, 154], [1, 131, 161, 168],
].map(([p, r, g, b]) => [p, ...shown(r, g, b)]);
const ICE_SNOW = shown(214, 221, 224);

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
 * R  a fresh crack's snow-filled core, 0 to 1: drawn as the lake's own cracks' cores are (the photograph's white)
 * G  the clear ice lifted beside it, 0 to 1, already blurred by whoever draws it: the same teal-to-cyan ramp
 * B  black ice opened round the click, 0 to 1: the snow lying on the ice is cleared by that much
 * On land the slot does nothing. The default is one black texel: the picture is as it was.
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
};
/** the slot at an island uv: R core, G lift, B black ice opened */
export const clickAt = (uvI: N): N => slot.sample(uvI).xyz;

// ---- the cracks: the network as planes (ground-tex.ts crackNet), on the GPU ----

/** segments a row of the segment texture (two texels each) */
const SEG_ROW = 256;
/** how many of the index's cells a ray is followed through at most (0.8 m of ice at the most glancing refraction
 *  is under a metre sideways: four cells of half a metre, and one to spare) */
const WALK = 5;
/** the ice's index of refraction */
const ICE_N = 1.31;
/** 1 draws the cracks in depth, 0 only from the far view's field (for the lab's benches: window.__abiskoIce) */
export const iceDepth = uniform(1);
if (typeof window !== 'undefined') (window as unknown as { __abiskoIce: object }).__abiskoIce = { depth: iceDepth };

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
  /** the far view's: RG the vector to the nearest trace, B the distance, A its weight (RGBA8, linear) */
  cracks: THREE.DataTexture;
}
const cache = new WeakMap<Terrain, IceFields>();
export function iceFields(terrain: Terrain): IceFields {
  let f = cache.get(terrain);
  if (!f) {
    const net = crackNet(terrain.size);
    const rows = Math.max(1, Math.ceil(net.count / SEG_ROW));
    const sd = new Float32Array(SEG_ROW * 2 * rows * 4);
    sd.set(net.seg);
    const segs = floatTex(sd, SEG_ROW * 2, rows);
    const cells = floatTex(net.ids, (net.G * net.K) / 4, net.G);
    const C = net.field;
    const t = new THREE.DataTexture(C.data, C.n, C.n, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    f = { net, size: terrain.size, segs, cells, cracks: t };
    cache.set(terrain, f);
  }
  return f;
}
export function releaseIce(terrain: Terrain): void {
  const f = cache.get(terrain);
  if (!f) return;
  f.cracks.dispose();
  f.segs.dispose();
  f.cells.dispose();
  cache.delete(terrain);
}

/** the traces' distance field at an island uv: distance to the nearest trace (m), the unit vector toward it, its weight */
export function crackAt(F: IceFields, uvn: N) {
  const C = F.net.field;
  const c = texture(F.cracks, uvn.mul((C.n - 1) / C.n).add(0.5 / C.n));
  const v = c.xy.sub(0.5).mul(2 * C.near);
  const dn = length(v);
  const df = c.z.mul(C.far);
  return { d: mix(dn, df, smoothstep(C.near * 0.5, C.near * 0.85, df)).toVar(), dir: v.div(max(dn, 1e-5)), w: c.w.toVar() };
}

/** One segment of the network, read by id: its trace a to b, its unit direction and left normal, its plane's lean
 *  k (metres sideways toward the normal for each metre down), its depth at a and b, its weight at a and b. */
function segment(F: IceFields, id: N) {
  const row = floor(id.div(SEG_ROW));
  const col = id.sub(row.mul(SEG_ROW)).mul(2);
  const t0 = textureLoad(F.segs, ivec2(vec2(col.add(0.25), row.add(0.25))));
  const t1 = textureLoad(F.segs, ivec2(vec2(col.add(1.25), row.add(0.25))));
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
  return {
    a, e, len, eh, n: vec2(eh.y.negate(), eh.x), k: t1.x, da: floor(t1.y).div(1000), db: floor(t1.z).div(1000),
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
function walkCells(F: IceFields, from: N, dir: N, sMax: N, visit: (id: N, sIn: N, sOut: N, first: N) => void): void {
  const { G, K, cell } = F.net;
  const half = F.size / 2;
  const g0 = from.add(half).div(cell).toVar();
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
      Loop(K, ({ i }: N) => {
        const slot = float(i);
        const tx = floor(slot.mul(0.25));
        const c = slot.sub(tx.mul(4));
        const ids = textureLoad(F.cells, ivec2(vec2(cx.mul(K / 4).add(tx).add(0.25), cz.add(0.25))));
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

/** What the view ray gathers on its way down through the ice: the planes' milk (already dimmed by the ice over
 *  it), what of the black still comes through, the frost along the planes' tops, and the nearest trace. */
interface Gathered {
  milk: N;
  T: N;
  frost: N;
  /** the nearest trace to the pixel (metres), its weight, and the pixel's footprint across it (half, metres) */
  dTr: N;
  wTr: N;
  aTr: N;
}
const gathered = (): Gathered => ({
  milk: float(0).toVar(), T: float(1).toVar(), frost: float(0).toVar(),
  dTr: float(1e3).toVar(), wTr: float(0).toVar(), aTr: float(1e-3).toVar(),
});

/**
 * Down through the ice from p (world x, z on the ice's top), along v (metres sideways for each metre down), with
 * the pixel's footprint dX, dY (world x, z). For each crack's plane: the depth f at which the ray crosses it
 * (s0 / (k - v.n), where s0 is p's distance from the trace along the plane's normal), held to the plane (0 to its
 * depth there) and counted in the cell where the ray is at that depth; box-filtered over the footprint carried
 * down to that depth. The plane is milkier for a main crack, toward its top, and where the ray goes through it at
 * a slant (seen edge-on a sheet of frost is thick); it thins toward its foot.
 */
function gatherTop(F: IceFields, p: N, v: N, dX: N, dY: N, g: Gathered): void {
  const vLen = sqrt(dot(v, v).add(1)).toVar();
  walkCells(F, p, v, float(ICE_M), (id, sIn, sOut, first) => {
    const S = segment(F, id);
    const rel = p.sub(S.a).toVar();
    const s0 = dot(rel, S.n);
    const u0 = dot(rel, S.eh);
    const den0 = S.k.sub(dot(v, S.n));
    const den = select(abs(den0).lessThan(1e-4), select(den0.lessThan(0), float(-1e-4), float(1e-4)), den0).toVar();
    const f = s0.div(den).toVar();
    const ve = dot(v, S.eh);
    const fc = clamp(f, 0, ICE_M);
    const D = mix(S.da, S.db, clamp(u0.add(ve.mul(fc)).div(S.len), 0, 1)).toVar();
    const z = min(fc, D).toVar();
    const t = sheetT(S, u0.add(ve.mul(z)), z).toVar();
    // the pixel's footprint across the plane's trace (half), and that in depth along the ray
    const aS = abs(dot(dX, S.n)).add(abs(dot(dY, S.n))).mul(0.5).add(1e-5).toVar();
    If(z.greaterThanEqual(sIn).and(z.lessThan(sOut)).and(t.greaterThanEqual(0)).and(t.lessThan(1)), () => {
      const af = aS.div(abs(den));
      const cov = clamp(min(f.add(af), D).sub(max(f.sub(af), 0)).div(af.mul(2)), 0, 1);
      const w = mix(S.wa, S.wb, t);
      const h = p.add(v.mul(z));
      const relD = z.div(max(D, 0.02));
      // The sheet's milk, as in his photographs: thickest just under the trace and thinning away down it, in
      // patches; fibrous, with hackles running down it (fine along the crack, long down the dip) and arrest lines
      // along it (where the fracture paused); each finer texture goes before it is finer than the pixel.
      const fineK = float(1).sub(smoothstep(0.003, 0.015, af)).toVar();
      const hackle = mx_noise_float(vec3(h.x.mul(26), z.mul(2.6), h.y.mul(26))).mul(fineK.mul(fineK)).mul(0.55);
      const arrest = mx_noise_float(vec3(h.x.mul(2.2), z.mul(30), h.y.mul(2.2))).mul(fineK).mul(0.45);
      const patch = mx_noise_float(vec3(h.x.mul(1.3), z.mul(2.5), h.y.mul(1.3)).add(vec3(0.37, 5.1, 0.73))).mul(0.75);
      const tex = clamp(hackle.add(arrest).add(patch).add(1), 0.08, 2.2);
      const prof = exp(z.mul(-1 / 0.2)).mul(0.85).add(0.15).mul(float(1).sub(smoothstep(0.45, 1, relD).mul(0.9)));
      const dens = mix(float(0.06), float(0.32), w).mul(tex).mul(prof);
      const path = min(vLen.mul(sqrt(S.k.mul(S.k).add(1))).div(abs(den)), 6);
      const alpha = float(1).sub(exp(dens.mul(path).negate())).mul(cov).mul(endFade(S, t));
      g.milk.addAssign(g.T.mul(alpha).mul(exp(z.mul(-1 / 0.5))));
      g.T.mulAssign(float(1).sub(alpha));
      // frost in the plane's top, a few millimetres to a couple of centimetres, more in some stretches than others
      const fz = smoothstep(-0.25, 0.6, mx_noise_float(vec3(h.x.mul(9), 1.7, h.y.mul(9))));
      const fd = w.mul(fz.mul(fz)).mul(0.01).add(0.001);
      const cf = clamp(min(f.add(af), fd).sub(max(f.sub(af), 0)).div(af.mul(2)), 0, 1);
      g.frost.assign(max(g.frost, cf.mul(fz.mul(0.7).add(0.15)).mul(endFade(S, t))));
    });
    // the trace, from the cell the ray starts in
    const tt = clamp(u0.div(S.len), 0, 1);
    const dd = length(rel.sub(S.e.mul(tt)));
    const closer = dd.lessThan(g.dTr).and(first.greaterThan(0.5));
    g.wTr.assign(select(closer, mix(S.wa, S.wb, tt), g.wTr));
    g.aTr.assign(select(closer, aS, g.aTr));
    g.dTr.assign(select(closer, dd, g.dTr));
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

/** The black ice at a pixel of the top. */
export function iceSurface(terrain: Terrain, F: IceFields, i: IceInputs): IceSurface {
  const size = terrain.size;
  const { xz, near, view, fld, t1, t2, g1, g2, click, dX, dY } = i;
  const uvI = i.uvI;
  // the view ray, refracted into the ice: metres sideways (away from the eye) for each metre down
  const sinI = length(view.xz);
  const sinR = sinI.div(ICE_N);
  const tanR = sinR.div(sqrt(max(float(1).sub(sinR.mul(sinR)), 1e-4)));
  const v = view.xz.div(max(sinI, 1e-4)).mul(tanR).negate().toVar();
  // the pixel's footprint (half, metres): the planes are followed exactly while it is inside the index's margin
  const aMax = length(dX).add(length(dY)).mul(0.5).toVar();
  const exact = float(1).sub(smoothstep(F.net.margin * 0.45, F.net.margin * 0.9, aMax)).mul(iceDepth).toVar();
  const g = gathered();
  If(exact.greaterThan(0), () => {
    gatherTop(F, xz, v, dX, dY, g);
  });

  // the far view: the traces' distance field, and the sheets as a soft band beside them
  const m = crackAt(F, uvI);
  const farLift = m.w.mul(exp(m.d.mul(-1 / 0.16))).mul(0.42);
  const d = mix(m.d, g.dTr, exact);
  const w = mix(m.w, g.wTr, exact);
  const aa = mix(abs(dot(m.dir, dX)).add(abs(dot(m.dir, dY))).mul(0.7), g.aTr, exact).add(0.0004);
  // snow packed in the crack: hair-thin to a finger wide along its length, in blobs
  const swell = smoothstep(0.35, 0.85, fld.x).mul(1.4).add(t1.w.mul(0.7)).add(0.25);
  // and here and there a drift of it over the crack, a hand or two wide
  const blob = smoothstep(0.76, 0.93, fld.x.mul(0.7).add(fld.w.mul(0.45))).mul(smoothstep(0.55, 0.85, w)).mul(t1.w.mul(0.05).add(0.02));
  const half = mix(float(0.0005), float(0.0022), w.mul(w)).mul(swell).add(blob);
  // (jagged: the trace wanders a millimetre either way, close up)
  const jag = mx_noise_float(xz.mul(14)).mul(0.002).add(mx_noise_float(xz.mul(70)).mul(0.0009)).mul(float(1).sub(smoothstep(0.002, 0.008, aa)));
  const core = float(1).sub(smoothstep(half.sub(aa), half.add(aa), d.add(jag))).mul(min(half.div(aa), 1).mul(0.5).add(0.5));
  // hairlines on the surface only, finer than the network: its own field, turned and mirrored so it has no edge,
  // in some plates and not others
  const jit = vec2(fld.x.sub(0.5), fld.w.sub(0.5)).mul(0.3 / size).toVar();
  const hp = vec2(xz.x.mul(0.94).sub(xz.y.mul(0.342)), xz.x.mul(0.342).add(xz.y.mul(0.94))).mul(3.3 / size).add(0.5).add(jit.mul(2.2)).toVar();
  const flip = step(0.5, fract(hp.mul(0.5))).mul(2).sub(1); // which way the mirror runs here
  const hm = crackAt(F, abs(fract(hp.mul(0.5)).mul(2).sub(1)));
  const hd = hm.d.div(3.3);
  const hdir = hm.dir.mul(flip);
  const rx = vec2(dX.x.mul(0.94).sub(dX.y.mul(0.342)), dX.x.mul(0.342).add(dX.y.mul(0.94)));
  const ry = vec2(dY.x.mul(0.94).sub(dY.y.mul(0.342)), dY.x.mul(0.342).add(dY.y.mul(0.94)));
  const ha = abs(dot(hdir, rx)).add(abs(dot(hdir, ry))).mul(0.7).add(0.0003);
  const hw = hm.w.mul(0.0016).add(0.0008);
  const plates = smoothstep(0.42, 0.72, fld.w.mul(0.65).add(t1.x.mul(0.5)));
  const hair = float(1).sub(smoothstep(hw.sub(ha), hw.add(ha), hd)).mul(hm.w.mul(0.4).add(0.25)).mul(min(hw.div(ha), 1).mul(0.6).add(0.4)).mul(plates);

  // the plates: mottled, darker and lighter by plate-sized fields; the clear ice milky where a crack's sheet is
  const mottle = clamp(fld.w.mul(1.1).add(t1.w.mul(0.6)).add(t2.w.mul(0.35)).sub(0.42), 0, 1);
  const body = ramp(mottle, ICE_BODY);
  const milk = mix(farLift, g.milk.mul(1.5), exact);
  const bub = bubbles(xz, v, aMax).mul(0.5);
  const lift = max(clamp(max(milk, max(hair.mul(0.55), bub)), 0, 1).mul(near), click.y);
  const clear = ramp(lift, ICE_GLOW);
  // grains of snow lying on the ice, fine and coarse, thick in places and thin in others
  const thickly = smoothstep(0.3, 0.7, fld.x.mul(0.6).add(t1.w.mul(0.5)));
  const specks = smoothstep(0.74, 0.8, t2.w).mul(thickly).mul(0.9).add(smoothstep(0.79, 0.84, t1.w).mul(smoothstep(0.4, 0.7, t2.w)).mul(0.85));
  // the packed snow is not one white: thinner toward its edges, grey where the ice shows through it
  const packed = core.mul(t2.w.mul(0.35).add(0.68)).mul(smoothstep(-0.4, 0.6, float(1).sub(d.div(max(half, 1e-4)))).mul(0.4).add(0.6));
  const frost = g.frost.mul(exact).mul(t2.w.mul(0.3).add(0.7));
  const white = max(clamp(max(packed, frost).add(specks), 0, 1).mul(near), click.x);
  const ice = mix(max(body, clear), v3(ICE_SNOW), white).toVar();
  // its surface: all but flat, dimpled
  const dimple = g1.mul(0.001).add(g2.mul(0.00035)).mul(near);
  const nIce = normalize(vec3(dimple.x.negate(), 1, dimple.y.negate())).toVar();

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
  snowIce: shown(176, 188, 193),
  snowIceLow: shown(132, 148, 155),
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
  const { p, nf, view, q, w3, aa } = s;
  const y = p.y;
  const z = y.negate().toVar();
  // metres of the face to a pixel (fwidth before any branch)
  const px = max(max(fwidth(q), fwidth(y)), 1e-5).toVar();
  const fine = float(1).sub(smoothstep(0.002, 0.012, px)).toVar();
  // --- the snow-ice: a white layer 10 to 15 cm, granular, its base wavering ---
  const hs = mx_noise_float(vec2(q.mul(0.55), 3.7)).mul(0.025).add(0.125).add(w3.mul(0.006)).toVar();
  const inSI = float(1).sub(smoothstep(hs.sub(aa), hs.add(aa), z));
  // (granular; in thin layers where the lake flooded its snow more than once; grey where the bubbles are thick)
  const grain = mx_noise_float(vec2(q.mul(110), y.mul(110))).mul(fine).mul(0.1).add(mx_noise_float(vec2(q.mul(9), y.mul(26))).mul(0.08));
  const layers = smoothstep(0.55, 0.95, abs(mx_noise_float(vec2(q.mul(2.2), z.mul(38).add(mx_noise_float(vec2(q.mul(1.4), 2.2)).mul(1.2)))))).mul(0.12);
  const greyed = smoothstep(0.15, 0.7, mx_noise_float(vec2(q.mul(3.1), z.mul(9)).add(4.4))).mul(0.18);
  const snowIce = mix(v3(SEC.snowIce), v3(SEC.snowIceLow), smoothstep(0.1, 1, z.div(hs)).mul(0.75).add(greyed)).mul(grain.sub(layers).add(1));
  // --- the clear ice: black, a little teal where the light comes down into it, in vertical columns ---
  const colK = float(1).sub(smoothstep(0.004, 0.02, px));
  const column = mx_noise_float(vec2(q.mul(36), y.mul(1.4))).mul(colK);
  let clear: N = mix(v3(SEC.clear), v3(SEC.clearHigh), exp(z.sub(hs).mul(-1 / 0.22))).mul(column.mul(0.22).add(1));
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
  clear = mix(clear, v3(SEC.bubble), strings.mul(0.75));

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
  If(z.greaterThan(-0.01).and(z.lessThan(ICE_M + 0.02)), () => {
    walkCells(F, E.xz, dIn.xz, float(SIN), (id, sIn, sOut, first) => {
      const S = segment(F, id);
      const rel = E.xz.sub(S.a).toVar();
      const G0 = dot(rel, S.n).add(S.k.mul(E.y)).toVar();
      // where the plane meets the face: its distance across, in the face, and how deep this crack goes here
      If(first.greaterThan(0.5), () => {
        const t = sheetT(S, dot(rel, S.eh), max(z, 0));
        const D = mix(S.da, S.db, clamp(t, 0, 1));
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
        const live = step(0, t).mul(step(t, 1)).mul(step(-0.002, z));
        sheet.assign(max(sheet, max(line.mul(tone), halo).mul(inDepth).mul(live)));
      });
      // the plane behind the face, seen through the clear ice
      const Gd: N = dot(dIn.xz, S.n).add(S.k.mul(dIn.y));
      const sHit = G0.negate().div(select(abs(Gd).lessThan(1e-4), float(1e-4), Gd));
      If(sHit.greaterThanEqual(sIn).and(sHit.lessThan(sOut)).and(sHit.greaterThan(0.004)), () => {
        const P = E.add(dIn.mul(sHit));
        const zh = P.y.negate();
        const t = sheetT(S, dot(P.xz.sub(S.a), S.eh), max(zh, 0));
        const D = mix(S.da, S.db, clamp(t, 0, 1));
        const w = mix(S.wa, S.wb, clamp(t, 0, 1));
        const ok = step(0, t).mul(step(t, 1)).mul(step(0, zh)).mul(float(1).sub(smoothstep(D.mul(0.85), D, zh)));
        const path = min(sqrt(S.k.mul(S.k).add(1)).div(abs(Gd)), 7);
        const dens = mix(float(0.08), float(0.3), w).mul(clamp(mx_noise_float(vec3(P.x.mul(26), zh.mul(2.6), P.z.mul(26))).mul(0.55).add(mx_noise_float(vec3(P.x.mul(2.2), zh.mul(30), P.z.mul(2.2))).mul(0.45)).add(mx_noise_float(vec3(P.x.mul(1.3), zh.mul(2.5), P.z.mul(1.3))).mul(0.75)).add(1), 0.08, 2.2));
        const alpha = float(1).sub(exp(dens.mul(path).negate())).mul(ok).mul(exp(sHit.mul(-1 / 0.2))).mul(float(1).sub(smoothstep(0.15, 0.42, sHit)));
        milk.addAssign(T.mul(alpha));
        T.mulAssign(float(1).sub(alpha));
      });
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
