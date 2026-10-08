// The island's ground as a visitor sees it: snow on the land in one of two looks, the frozen lake (black ice
// recoloured from the room's ice-crack photograph, wind-packed snow lying on it in patches), the far fells where
// the cut squeezes them onto the rim, the four cut faces as drawn cross-sections, and the plinth.
//
// Three draw calls: the top, the faces, the plinth. Every pattern is a function of the place (world x, z, y)
// and of fields made once at mount (ground-tex.ts), so a still camera sees a still surface; only the glints
// answer the eye, and they are fixed to the snow. The two materials are exported for the engine, which hangs
// its own geometry: neither reads anything but the world position, the normal and the terrain's rasters.
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, atan, cameraPosition, clamp, dFdx, dFdy, dot, exp, exp2, float, floor, fract, fwidth, length, log2, luminance, max, min, mix,
  mx_noise_float, mx_noise_vec3, normalWorldGeometry, normalize, positionWorld, select, sin, smoothstep, sqrt, step, texture, uint, vec2, vec3, vec4,
} from 'three/tsl';
import type { Env } from './env';
import { FaceLight, LOOKS, TopLight, beforeTone, type TopSurface } from './ground-light';
import { crackField, crustTile, formField, lyingSnow, snowTile, tillGrain, windField, type Cracks, type Relief } from './ground-tex';
import { farCamera, farGround, type Terrain } from './terrain';

export interface Ground {
  object: THREE.Object3D;
  update(dt: number, t: number): void;
  /** frees the textures, materials and geometry made here (not the terrain's own rasters and geometries) */
  dispose(): void;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** a relief field as a texture: mipmapped, so its fine relief fades with distance by itself */
function reliefTexture(r: Relief, repeat: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(r.data, r.n, r.n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function plainTexture(data: Uint8Array, n: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** metres as a half-float texture: smooth where eight bits would step */
function metreTexture(data: Float32Array, n: number): THREE.DataTexture {
  const half = new Uint16Array(data.length);
  for (let i = 0; i < data.length; i++) half[i] = THREE.DataUtils.toHalfFloat(data[i]);
  const t = new THREE.DataTexture(half, n, n, THREE.RedFormat, THREE.HalfFloatType);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
// (linear, as whatever is handed to the slot will be: the slot is compiled once, for this texture's filtering)
blank.magFilter = blank.minFilter = THREE.LinearFilter;
blank.needsUpdate = true;
const slot = texture(blank);
/** the ground's top materials alive now, which the slot marks when its texture changes (iceCracks.touch) */
const live = new Set<THREE.MeshBasicNodeMaterial>();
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
  touch(): void { for (const m of live) m.aoMapIntensity += 1; },
};

/** a colour ramp: stops as [position, r, g, b], linear between them */
function ramp(t: N, stops: number[][]): N {
  let c: N = vec3(stops[0][1], stops[0][2], stops[0][3]);
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1][0];
    const b = stops[i][0];
    c = mix(c, vec3(stops[i][1], stops[i][2], stops[i][3]), clamp(t.sub(a).div(b - a), 0, 1));
  }
  return c;
}

/** an sRGB colour (0..255) as the scene colour that reaches the screen as it, through the tone mapping */
const shown = (r: number, g: number, b: number): number[] =>
  beforeTone([r, g, b].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)));
const v3 = (c: number[]) => vec3(c[0], c[1], c[2]);

/** four numbers 0..1 for a cell of a grid, the same for that cell for good */
const cellRand = Fn(([id, salt]: N[]) => {
  const x = id.x.add(65536).toUint();
  const y = id.y.add(65536).toUint();
  const st = x.mul(uint(0x9e3779b1)).bitXor(y.mul(uint(0x85ebca6b))).add(salt.toUint().mul(uint(0xc2b2ae35)));
  const s2 = st.mul(uint(747796405)).add(uint(2891336453));
  const word = s2.shiftRight(s2.shiftRight(uint(28)).add(uint(4))).bitXor(s2).mul(uint(277803737));
  const r = word.shiftRight(uint(22)).bitXor(word);
  return vec4(
    r.bitAnd(uint(255)).toFloat(),
    r.shiftRight(uint(8)).bitAnd(uint(255)).toFloat(),
    r.shiftRight(uint(16)).bitAnd(uint(255)).toFloat(),
    r.shiftRight(uint(24)).toFloat(),
  ).div(255);
});

// The black ice's colours, sampled from the room's ice-crack photograph (ref crack-full.png; sRGB as it shows):
// its ice by lightness from the darkest plate to clear teal (the 2nd, 10th, 25th, 40th, 60th percentile of its
// ice), and its clear ice by distance from a snow-filled crack, far to near (the median at each distance).
const ICE_BODY = [[0, 3, 6, 7], [0.25, 4, 8, 9], [0.5, 6, 13, 14], [0.75, 10, 22, 25], [1, 21, 52, 58]]
  .map(([p, r, g, b]) => [p, ...shown(r, g, b)]);
const ICE_GLOW = [
  [0, 7, 16, 18], [0.16, 10, 37, 42], [0.32, 16, 60, 67], [0.48, 27, 82, 91], [0.62, 38, 93, 102],
  [0.74, 56, 106, 116], [0.84, 74, 125, 135], [0.92, 101, 145, 154], [1, 131, 161, 168],
].map(([p, r, g, b]) => [p, ...shown(r, g, b)]);
const ICE_SNOW = shown(214, 221, 224);

interface Fields {
  tile: THREE.DataTexture;
  tileGrad: number;
  wind: THREE.DataTexture;
  windGrad: number;
  windN: number;
  crust: THREE.DataTexture;
  crustGrad: number;
}
interface Shared {
  cracks: THREE.DataTexture;
  crack: Cracks;
  form: THREE.DataTexture;
  lying: THREE.DataTexture;
  /** the till's grain, a tile (ground-tex.ts tillGrain): made when a cut face first asks for it */
  till?: THREE.DataTexture;
  looks: Partial<Record<'a' | 'b', Fields>>;
}

const cache = new WeakMap<Terrain, Shared>();
function release(terrain: Terrain): void {
  const s = cache.get(terrain);
  if (!s) return;
  s.cracks.dispose();
  s.form.dispose();
  s.lying.dispose();
  s.till?.dispose();
  for (const f of Object.values(s.looks)) {
    f?.tile.dispose();
    f?.wind.dispose();
    f?.crust.dispose();
  }
  cache.delete(terrain);
}
function shared(terrain: Terrain): Shared {
  let s = cache.get(terrain);
  if (!s) {
    const crack = crackField(terrain.size);
    s = {
      crack, cracks: plainTexture(crack.data, crack.n),
      form: plainTexture(formField(terrain.heights, terrain.n, terrain.size, terrain.doc.wind_local_deg), terrain.n),
      lying: metreTexture(lyingSnow(terrain.meta, terrain.n), terrain.n),
      looks: {},
    };
    cache.set(terrain, s);
  }
  return s;
}
function fieldsFor(terrain: Terrain, look: 'a' | 'b'): Fields {
  const s = shared(terrain);
  if (!s.looks[look]) {
    const tile = snowTile(look);
    const wind = windField(look, terrain.size, terrain.doc.wind_local_deg);
    const windTex = reliefTexture(wind, false);
    windTex.anisotropy = 2; // slow forms: they do not need the tile's sharpness at a glancing eye
    const crust = crustTile(look);
    s.looks[look] = {
      tile: reliefTexture(tile, true), tileGrad: tile.grad, wind: windTex, windGrad: wind.grad, windN: wind.n,
      crust: reliefTexture(crust, true), crustGrad: crust.grad,
    };
  }
  return s.looks[look]!;
}

/** the terrain's rasters at a world x, z (texel centres on the grid's vertices) */
function rasters(terrain: Terrain, xz: N) {
  const n = terrain.n;
  const uvI: N = clamp(xz.div(terrain.size).add(0.5), 0, 1).toVar(); // (a vec2: clamp's typing says float)
  const uvM = uvI.mul((n - 1) / n).add(0.5 / n).toVar();
  const meta = texture(terrain.metaTex, uvM).toVar();
  return {
    uvI, uvM,
    /** metres to the shore, land positive */
    shore: meta.x.mul(255).sub(128).mul(32 / 127),
    /** slab distance over real distance: 1 at true scale */
    scale: meta.y.mul(meta.y),
    /** metres above the lake, real */
    elev: meta.z.mul(meta.z).mul(1400),
    /** snow depth, metres */
    depth: meta.w,
  };
}

/** the crack field at an island uv: distance to the nearest crack (m), the unit vector toward it, its weight */
function crackAt(S: Shared, uvn: N) {
  const C = S.crack;
  const c = texture(S.cracks, uvn.mul((C.n - 1) / C.n).add(0.5 / C.n));
  const v = c.xy.sub(0.5).mul(2 * C.near);
  const dn = length(v);
  const df = c.z.mul(C.far);
  return { d: mix(dn, df, smoothstep(C.near * 0.5, C.near * 0.85, df)).toVar(), dir: v.div(max(dn, 1e-5)), w: c.w.toVar() };
}

/** The top: snow, ice, far fells. */
export function groundMaterial(terrain: Terrain, env: Env, look: 'a' | 'b'): THREE.Material {
  const S = shared(terrain);
  const F = fieldsFor(terrain, look);
  const size = terrain.size;
  const A = look === 'a';
  // the tile at two sizes (metres a repeat), and the heights of the relief it carries at each
  const T1 = A ? 4.7 : 3.1;
  const T2 = A ? 0.67 : 0.43;
  const H1 = A ? 0.026 : 0.014;
  const H2 = A ? 0.0042 : 0.0022;
  // the powder's grain has no direction, so its second size is turned against the first; the wind-packed tile is
  // combed down the wind at both sizes
  const ROT = A ? 0 : 0.37;
  const cr = Math.cos(ROT);
  const sr = Math.sin(ROT);
  // the near tile (ground-tex.ts crustTile) at two sizes, each turned off the wind and off the other, and the
  // heights of the lumps it carries at each; a crust lump's rise and a scoured hollow's drop
  const K1 = A ? 4.2 : 3.4;
  const K2 = A ? 1.1 : 0.9;
  const KR1 = 0.31;
  const KR2 = -0.74;
  const HK1 = A ? 0.05 : 0.06;
  const HK2 = A ? 0.003 : 0.006;
  const HP = 0.065;
  const HH = 0.012;
  // the fells cut's true-scale ground reaches this far from the pine (null in the shore cut: all of it is)
  const nearM = (terrain.doc as { near_m?: number | null }).near_m ?? null;

  const surface = (): TopSurface => {
    const xz = positionWorld.xz.toVar();
    const R = rasters(terrain, xz);
    // round the pine's foot the wind scours the pack to a bright crust
    const toPine = xz.sub(vec2(terrain.doc.vantage.x, terrain.doc.vantage.z));
    // 1 where the ground is at true scale. In the fells cut the snow field's own look runs on past the true-scale
    // ground and fades by distance, not by the squeeze (which sets in within a metre and would ring the field)
    const atScale = smoothstep(0.2, 0.8, R.scale);
    const near = (nearM === null ? atScale : max(atScale, float(1).sub(smoothstep(nearM, nearM + 6.5, length(toPine))))).toVar();
    const land = smoothstep(-0.3, 0.3, R.shore).toVar();
    const view = normalize(cameraPosition.sub(positionWorld)).toVar();
    const ng = normalWorldGeometry;
    const form = texture(S.form, R.uvM).toVar();
    const scour = exp(dot(toPine, toPine).mul(-1 / 2.0)).mul(near).toVar();

    // the wind's frame, and the tile laid in it at two sizes
    const w = vec2(env.uWind);
    const along = dot(xz, w);
    const across = dot(xz, vec2(w.y.negate(), w.x));
    const uv1 = vec2(along, across).div(T1);
    const uv2 = vec2(along.mul(cr).sub(across.mul(sr)), along.mul(sr).add(across.mul(cr))).div(T2).add(vec2(0.37, 0.11));
    const t1 = texture(F.tile, uv1).toVar();
    const t2 = texture(F.tile, uv2).toVar();
    const toWorld = (g: N) => vec2(g.x.mul(w.x).sub(g.y.mul(w.y)), g.x.mul(w.y).add(g.y.mul(w.x)));
    const g1 = toWorld(t1.yz.sub(0.5).mul((2 * F.tileGrad) / T1)).toVar(); // d(relief 0..1) / d(x, z), a metre
    const q2 = t2.yz.sub(0.5).mul((2 * F.tileGrad) / T2);
    const g2 = toWorld(vec2(q2.x.mul(cr).add(q2.y.mul(sr)), q2.y.mul(cr).sub(q2.x.mul(sr)))).toVar();

    // the island-wide field
    const nu = F.windN;
    const fld = texture(F.wind, R.uvI.mul((nu - 1) / nu).add(0.5 / nu)).toVar();
    const gF = fld.yz.sub(0.5).mul((2 * F.windGrad) / size).toVar();

    // footprint of a pixel on the ground, metres
    const pixMin = min(length(dFdx(xz)), length(dFdy(xz))).toVar();

    // Within a few paces of the eye the snow is drawn from the near tile, which has no grain; beyond, from the
    // wind's tile, whose combing an orbit reads as the wind and a standing eye reads as hatching. No orbit comes
    // within 38 m of the slab, so the orbit's snow is the wind's tile alone.
    const close = float(1).sub(smoothstep(18, 36, length(cameraPosition.sub(positionWorld)))).mul(near).toVar();
    const afield = close.oneMinus().toVar();
    const turned = (ang: number, k: number) => vec2(along.mul(Math.cos(ang)).sub(across.mul(Math.sin(ang))), along.mul(Math.sin(ang)).add(across.mul(Math.cos(ang)))).div(k);
    const k1 = texture(F.crust, turned(KR1, K1)).toVar();
    const k2 = texture(F.crust, turned(KR2, K2).add(vec2(0.23, 0.61))).toVar();
    const slopeOf = (k: N, ang: number, k0: number) => {
      const q = k.yz.sub(0.5).mul((2 * F.crustGrad) / k0);
      return toWorld(vec2(q.x.mul(Math.cos(ang)).add(q.y.mul(Math.sin(ang))), q.y.mul(Math.cos(ang)).sub(q.x.mul(Math.sin(ang))))).toVar();
    };
    const d1 = slopeOf(k1, KR1, K1); // d(relief 0..1) / d(x, z), a metre
    const d2 = slopeOf(k2, KR2, K2);
    const pine12 = exp(dot(toPine, toPine).mul(-1 / 12)).toVar();

    let grad: N;
    let tone: N = float(0);
    let crust: N = float(0);
    let plateN: N = float(0);
    let hollowN: N = float(0);
    if (A) {
      // Where a slope faces the wind the pack is scoured and crust stands in plates: lens-shaped, long down
      // the wind, each a little proud of the snow round it with a sharp edge, cut from the wind field and frayed
      // by the tile. In the lee the snow lies smooth.
      const worn = max(smoothstep(0.44, 0.66, form.z.mul(0.6).add(fld.w.mul(0.5))), smoothstep(0.1, 0.5, scour)).toVar();
      const f = fld.x.add(t1.x.sub(0.5).mul(0.085).add(t2.x.sub(0.5).mul(0.02)).mul(afield)).add(k1.x.sub(0.5).mul(0.07).mul(close)).add(scour.mul(0.3)).toVar();
      const gf = gF.add(g1.mul(0.085).add(g2.mul(0.02)).mul(afield)).add(d1.mul(0.07).mul(close));
      // (close to, a plate's long edge is a soft step: drawn sharp it is a hairline down the wind)
      const e = clamp(fwidth(f).mul(1.2), mix(float(0.012), float(0.08), close), 0.2).toVar();
      const plate = smoothstep(float(0.63).sub(e), float(0.63).add(e), f).toVar();
      // the edge: where the plate's side climbs, 2.5 cm
      const edge = plate.mul(plate.oneMinus()).mul(4).div(e.mul(2)).mul(float(1).sub(smoothstep(0.08, 0.2, e)));
      // a plate's top is polished: the tile's relief lies lower on it
      const rough = float(1).sub(plate.mul(worn).mul(0.55));
      // under the plates the pack itself is ridged down the wind, a hand high: the same field, as relief
      // (the long ridges and the plates' long edges are the wind's own lines: close to, they are half as tall)
      const lines = mix(float(1), float(0.5), close);
      grad = gf.mul(edge.mul(worn).mul(0.03)).add(gF.mul(worn.mul(0.5).add(0.5).mul(0.07))).mul(lines).add(g1.mul(rough.mul(H1)).add(g2.mul(rough.mul(H2))).mul(afield));
      // seen from far the plates are streaks of cleaner snow, no more
      const afar = smoothstep(0.008, 0.03, pixMin);
      tone = plate.mul(worn).mul(mix(float(0.1), float(0.17), afar)).sub(worn.mul(0.03));
      crust = plate.mul(worn).mul(0.8).add(0.2).mul(mix(float(1), float(0.4), afar));

      // Close to: a wind crust, as the cover photograph has it underfoot. The snow is smooth, in low lumps with
      // no grain. Where the near tile stands highest the crust is broken into lumps a finger or two proud:
      // rounded, each its own shape (cut from the tile at two sizes and from the island's slow field, which
      // does not come round again), bright and broken on top, lit on one flank and shaded on the other; more of
      // them on the slopes that face the wind and round the pine. In the tile's lows a few small hollows the
      // wind has scoured: the wall it cut is steep, the far side runs out.
      const pF = k1.x.mul(0.7).add(k2.x.mul(0.1)).add(fld.w.sub(0.5).mul(0.22)).add(k1.w.sub(0.5).mul(0.16)).toVar();
      const pD = d1.mul(0.7).add(d2.mul(0.1));
      const pT = float(0.645).sub(pine12.mul(0.07)).sub(form.z.sub(0.5).mul(0.06));
      const pE = max(fwidth(pF).mul(1.2), 0.06).toVar();
      const pS = smoothstep(pT.sub(pE), pT.add(pE), pF).toVar();
      const pRim = pS.mul(pS.oneMinus()).mul(4).div(pE.mul(2));
      plateN = pS.mul(close).toVar();
      const hF = k1.x.oneMinus().mul(0.5).add(k2.x.mul(0.3)).add(fld.x.sub(0.5).mul(0.2)).add(k2.w.sub(0.5).mul(0.1)).toVar();
      const hD = d2.mul(0.3).sub(d1.mul(0.5)).toVar();
      const lip = smoothstep(-0.2, 0.7, dot(hD.div(max(length(hD), 1e-4)), w));
      const hE = max(fwidth(hF).mul(1.2), mix(float(0.06), float(0.015), lip)).toVar();
      const hS = smoothstep(float(0.63).sub(hE), float(0.63).add(hE), hF).mul(pS.oneMinus()).toVar();
      const cut = hD.mul(hS.mul(hS.oneMinus()).mul(4).div(hE.mul(2)).mul(HH)).toVar();
      hollowN = hS.mul(close).toVar();
      const lumps = d1.mul(pS.mul(-0.4).add(1).mul(HK1)).add(d2.mul(pS.mul(7).add(1).mul(HK2)));
      grad = grad.add(lumps.add(pD.mul(pRim.mul(HP))).sub(cut.mul(min(float(1), float(1.2).div(max(length(cut), 1e-4))))).mul(close));
    } else {
      grad = gF.mul(0.12).add(g1.mul(H1).add(g2.mul(H2)).mul(mix(float(1), float(0.2), close)));
      // Close to: powder. Round pillows from the near tile at two sizes; nothing has an edge.
      grad = grad.add(d1.mul(HK1).add(d2.mul(HK2)).mul(close));
    }
    // Crusted lumps: where the fine relief stands highest its tops are broken crust, a few centimetres proud:
    // ragged flakes drawn out down the wind, each a bright top with a lit and a shaded edge (the cover
    // photograph's foreground has them, thickest round the trunk). Cut from the tile's own relief at its two
    // sizes, so their edges are its edges; how many there are is the island-wide field's and the pine's doing,
    // so they do not come round again with the tile. Gone before they are smaller than a pixel.
    const lumpSeen = float(1).sub(smoothstep(0.012, 0.03, pixMin)).mul(near).mul(land).mul(afield).toVar();
    const capF = t1.x.mul(0.62).add(t2.x.mul(0.38)).toVar();
    const capG = g1.mul(0.62).add(g2.mul(0.38));
    const capT = float(A ? 0.75 : 0.6).sub(pine12.mul(A ? 0.11 : 0.13)).sub(fld.w.sub(0.5).mul(0.1)).sub(form.z.sub(0.5).mul(0.06));
    const capE = clamp(fwidth(capF).mul(1.2), A ? 0.008 : 0.02, 0.2).toVar();
    const lumpH = smoothstep(capT.sub(capE), capT.add(capE), capF).mul(lumpSeen).toVar();
    const capRim = lumpH.mul(lumpH.oneMinus()).mul(4).div(capE.mul(2)).mul(float(1).sub(smoothstep(0.08, 0.2, capE)));
    grad = grad.add(capG.mul(capRim.mul(A ? 0.02 : 0.016)));
    grad = grad.mul(near);
    // the drifts are low: their slopes are told a little louder than they are, so the forms read
    const lean = mix(float(1), float(A ? 2.4 : 2.0), near);
    const nSnow = normalize(vec3(ng.x.div(ng.y).mul(lean).sub(grad.x), 1, ng.z.div(ng.y).mul(lean).sub(grad.y))).toVar();

    // the snow lying on the lake: thick against the shore, thinning to patches with wind-cut edges; far out
    // (the fells cut) the lake is white with long bare leads
    // (the wind draws them out; a slower field with no direction keeps their edges from running ruler-straight)
    const fray = fld.x.sub(0.5).mul(A ? 0.034 : 0.028).add(fld.w.sub(0.5).mul(0.03)).add(t1.x.sub(0.5).mul(A ? 0.012 : 0.008)).add(t1.w.sub(0.5).mul(0.006)).add(t2.x.sub(0.5).mul(0.003));
    const lying = texture(S.lying, R.uvM).x.add(fray.mul(near)).sub(0.004).toVar();
    const patches = smoothstep(0, 0.0025, lying).mul(float(1).sub(exp(max(lying, 0).mul(-1 / 0.0035))));
    const leads = float(1).sub(smoothstep(0.63, 0.7, form.w.add(t1.w.sub(0.5).mul(0.06))).mul(0.92));
    // the slot: a click's crack and the black ice it opens (nothing on land)
    const click = slot.sample(R.uvI).xyz.mul(land.oneMinus()).toVar();
    const cover = mix(mix(leads, patches, near).mul(click.z.oneMinus()), 1, land).toVar();

    // crests stand brighter, hollows hold shade (the sky they see is less), and the wind's long streaks show as a
    // grain whatever the light; the fine relief's cavities darken
    const stand = form.x.sub(0.5).mul(A ? 0.42 : 0.26).add(form.y.sub(0.5).mul(A ? 0.5 : 0.4)).add(form.w.sub(0.5).mul(mix(float(A ? 0.05 : 0.02), float(A ? 0.13 : 0.03), smoothstep(0.006, 0.03, pixMin))).mul(close.mul(-0.6).add(1))).mul(near);
    // (a crust's crests are scoured brightest: the wind-packed look's own, and what tells it from powder at a distance)
    const crest = A ? smoothstep(0.56, 0.8, form.x).mul(0.12).mul(near) : float(0);
    const cavity = t2.x.oneMinus().mul(A ? 0.08 : 0.06).add(t1.x.oneMinus().mul(A ? 0.03 : 0.04)).mul(afield).add(k2.x.oneMinus().mul(0.03).add(k1.x.oneMinus().mul(0.03)).mul(close)).mul(near);
    // a crust lump's top is the brightest snow there is, and not one white; a hollow holds a little shade
    // (the photograph's lumps stand some three times the snow round them; which are the brightest is the slow field's doing)
    const nearTone = smoothstep(0.25, 0.9, plateN).mul(k2.w.mul(0.5).add(0.75)).mul(t2.w.mul(0.5).add(0.75)).mul(k1.w.mul(0.9).add(0.45)).sub(hollowN.mul(0.08));
    const closeTo = mix(float(0.55), float(1), smoothstep(0.006, 0.03, pixMin));
    const scoured = scour.mul(t1.w.mul(0.9).add(0.5)).mul(A ? 0.95 : 0.8);
    const albedo = clamp(float(1.14).add(stand.mul(closeTo).mul(scour.oneMinus())).add(crest).sub(cavity).add(tone.mul(near)).add(scoured).add(lumpH.mul(0.6)).add(nearTone), 0.55, 3.2).toVar();

    // glints: facets fixed to the snow, a few pixels each whatever the distance, gone before they could crawl
    const cell = A ? 0.0042 : 0.0026;
    const lod = log2(max(pixMin.mul(2.3 / cell), 1));
    const l0 = floor(lod);
    const lf = lod.sub(l0);
    const sA = exp2(l0).mul(cell);
    // (close to, the sparkle gathers where the near tile's slow field says: a few patches of it, not a sowing)
    const gather = mix(float(1), smoothstep(0.46, 0.7, k1.w.mul(0.6).add(fld.w.mul(0.5))), close);
    const gone = float(1).sub(smoothstep(0.004, 0.016, pixMin)).mul(near).mul(cover).mul(gather);
    const facet = (sz: N, salt: number) => {
      const cuv = xz.div(sz);
      const id = floor(cuv);
      const r = cellRand(id, float(salt)).toVar();
      const tilt = r.xy.sub(0.5).mul(A ? 2.2 : 1.8);
      const at = r.zw.sub(0.5).mul(0.4).add(0.5);
      const rad = A ? 0.4 : 0.3;
      const spot = float(1).sub(smoothstep(rad * 0.45, rad, length(cuv.sub(id).sub(at))));
      return { n: normalize(nSnow.add(vec3(tilt.x, 0, tilt.y))).toVar(), k: spot };
    };
    const fa = facet(sA, 1);
    const fb = facet(sA.mul(2), 2);

    // ---- the ice ----
    // what lies below a point of the surface is seen shifted toward the eye (refracted), and the cracks' planes lean
    const sinR = sqrt(max(float(1).sub(view.y.mul(view.y)), 0)).div(1.31);
    const tanR = sinR.div(sqrt(float(1).sub(sinR.mul(sinR))));
    const shift = view.xz.div(max(length(view.xz), 1e-4)).mul(tanR).add(vec2(0.3, 0.2)).toVar();

    // no crack runs true: the field is read a little off its place, by the island's slow field and the tile
    const jit = vec2(fld.x.sub(0.5), fld.w.sub(0.5)).mul(0.3 / size).add(vec2(t1.w.sub(0.5), t1.x.sub(0.5)).mul(0.012 / size)).mul(near).toVar();
    const dX = dFdx(xz);
    const dY = dFdy(xz);
    const m = crackAt(S, R.uvI.add(jit));
    // snow packed in the crack: hair-thin to a hand wide along its length, in blobs
    const swell = smoothstep(0.35, 0.85, fld.x).mul(1.5).add(t1.w.mul(0.8)).add(0.2);
    // and here and there a drift of it over the crack, a hand or two wide
    const blob = smoothstep(0.74, 0.92, fld.x.mul(0.7).add(fld.w.mul(0.45))).mul(smoothstep(0.5, 0.8, m.w)).mul(t1.w.mul(0.06).add(0.03));
    const half = mix(float(0.002), float(0.016), m.w.mul(m.w)).mul(swell).add(blob);
    const aa = abs(dot(m.dir, dX)).add(abs(dot(m.dir, dY))).mul(0.7).add(0.0004);
    const core = float(1).sub(smoothstep(half.sub(aa), half.add(aa), m.d));
    // the crack's plane, seen through the ice on the side it leans to: bright at the trace, fading with depth
    const side = dot(shift, m.dir.negate());
    const zSeen = m.d.div(max(side, 0.03));
    const deep = mix(float(0.06), float(0.6), m.w).mul(fld.w.mul(0.9).add(0.55));
    const plane = step(0, side).mul(float(1).sub(smoothstep(deep.mul(0.45), deep, zSeen))).mul(exp(zSeen.div(deep).mul(-1.1))).mul(smoothstep(0.12, 0.5, m.w));
    const sheet = plane.mul(t2.w.mul(0.7).add(t1.w.mul(0.5)).add(0.3));
    // the clear ice lifts beside the heavy cracks, along some stretches and not others, never an even tube
    const lit = smoothstep(0.2, 0.7, fld.w.mul(0.6).add(fld.x.mul(0.5))).mul(0.8).add(0.2);
    const halo = m.w.mul(m.w).mul(exp(m.d.mul(-1 / 0.2))).mul(lit).mul(t1.w.mul(0.7).add(0.62)).add(m.w.mul(exp(m.d.mul(-1 / 0.035))).mul(0.5));
    // a second layer of cracks under the first, half a metre down
    const below = crackAt(S, vec2(R.uvI.y, float(1).sub(R.uvI.x)).add(vec2(shift.y, shift.x.negate()).mul(-0.5 / size)).add(vec2(jit.y, jit.x).mul(1.6)));
    const under = float(1).sub(smoothstep(0.006, 0.06, below.d)).mul(below.w).mul(0.42).add(below.w.mul(exp(below.d.mul(-1 / 0.18))).mul(0.3));
    // hairlines: the same field, finer, turned and mirrored so it has no edge
    const hp = vec2(xz.x.mul(0.94).sub(xz.y.mul(0.342)), xz.x.mul(0.342).add(xz.y.mul(0.94))).mul(3.3 / size).add(0.5).add(jit.mul(2.2)).toVar();
    const flip = step(0.5, fract(hp.mul(0.5))).mul(2).sub(1); // which way the mirror runs here
    const hm = crackAt(S, abs(fract(hp.mul(0.5)).mul(2).sub(1)));
    const hd = hm.d.div(3.3);
    const hdir = hm.dir.mul(flip);
    const rx = vec2(dX.x.mul(0.94).sub(dX.y.mul(0.342)), dX.x.mul(0.342).add(dX.y.mul(0.94)));
    const ry = vec2(dY.x.mul(0.94).sub(dY.y.mul(0.342)), dY.x.mul(0.342).add(dY.y.mul(0.94)));
    const ha = abs(dot(hdir, rx)).add(abs(dot(hdir, ry))).mul(0.7).add(0.0003);
    const hw = hm.w.mul(0.0026).add(0.0012);
    const hair = float(1).sub(smoothstep(hw.sub(ha), hw.add(ha), hd)).mul(hm.w.mul(0.5).add(0.3)).mul(min(hw.div(ha), 1).mul(0.6).add(0.4));
    const hairHalo = hm.w.mul(exp(hd.mul(-1 / 0.035))).mul(0.32);

    // the plates: mottled, darker and lighter by plate-sized fields; the clear ice lifts beside the cracks
    const mottle = clamp(fld.w.mul(1.1).add(t1.w.mul(0.6)).add(t2.w.mul(0.35)).sub(0.42), 0, 1);
    const body = ramp(mottle, ICE_BODY);
    const lift = max(clamp(max(max(halo, sheet.mul(0.95)), max(under, max(hair.mul(0.7), hairHalo))), 0, 1).mul(near), click.y);
    const clear = ramp(lift, ICE_GLOW);
    // bubbles and grains of snow frozen in near the surface, fine and coarse, thick in places and thin in others
    const thickly = smoothstep(0.3, 0.7, fld.x.mul(0.6).add(t1.w.mul(0.5)));
    const specks = smoothstep(0.74, 0.8, t2.w).mul(thickly).mul(0.9).add(smoothstep(0.79, 0.84, t1.w).mul(smoothstep(0.4, 0.7, t2.w)).mul(0.85));
    // the packed snow is not one white: thinner toward its edges, grey where the ice shows through it
    const packed = core.mul(t2.w.mul(0.35).add(0.68)).mul(smoothstep(-0.4, 0.6, float(1).sub(m.d.div(max(half, 1e-4)))).mul(0.4).add(0.6));
    const white = max(clamp(packed.add(specks), 0, 1).mul(near), click.x);
    const ice = mix(max(body, clear), v3(ICE_SNOW), white).toVar();
    // its surface: all but flat, dimpled
    const dimple = g1.mul(0.001).add(g2.mul(0.00035)).mul(near);
    const nIce = normalize(vec3(dimple.x.negate(), 1, dimple.y.negate())).toVar();

    // ---- the far fells (where the cut squeezes the ground): birch low down, scoured rock on the steep faces ----
    const farLand = float(1).sub(smoothstep(0.06, 0.4, R.scale)).mul(land).toVar();
    // Everything here is told by the real ground (its height above the lake, how far off it is, where the DEM's
    // slope is too steep to hold snow: the raster's snow depth is thin there), never by the slab's own slopes,
    // which the squeeze makes steep along every ray from the pine.
    // The fall line of a squeezed fell runs along its ray, so gullies and ribs are streaks in (bearing, height).
    const bearing = atan(toPine.y, toPine.x);
    const gully = mx_noise_float(vec2(bearing.mul(230), R.elev.mul(0.0055))).toVar();
    const rib = mx_noise_float(vec2(bearing.mul(560).add(7.3), R.elev.mul(0.014))).toVar();
    const patch = mx_noise_float(xz.mul(0.42).add(11.0)).toVar();
    // the birch: open snow with a few stands for the first few hundred metres (no dark line round the snow
    // field), woods by a kilometre, thick on the fells' lower slopes, running out up the gullies by about 300 m
    const reach = float(1).sub(smoothstep(0.014, 0.075, R.scale.mul(exp(patch.mul(1.5).add(form.w.sub(0.5).mul(1.2))))));
    const treeline = float(1).sub(smoothstep(190, 330, R.elev.add(gully.mul(36)).add(patch.mul(75)).add(form.w.sub(0.5).mul(90))));
    const lower = smoothstep(18, 110, R.elev).mul(0.5).add(0.5);
    const wood = reach.mul(treeline).mul(lower).mul(smoothstep(0.4, 2.4, R.shore.add(form.w.sub(0.5).mul(1.6))));
    // a wood is a tone with a grain, breaking into single stands only at its edges
    const grain = t2.w.mul(0.55).add(t1.w.mul(0.45)).sub(0.5);
    const forest = smoothstep(0.42, 0.56, wood.add(grain.mul(0.5)).add(rib.mul(0.08))).mul(0.92);
    // scoured rock where the real slope is steep: bands and ribs down the fall line, snow lying in the gullies
    const bare = float(1).sub(smoothstep(0.13, 0.36, R.depth));
    const rock = smoothstep(0.42, 0.62, bare.add(rib.mul(0.3)).add(gully.mul(0.22))).mul(float(1).sub(forest)).mul(0.85);
    // From down on the snow field (where he stood) the fells are what his photograph has: a low dark line under
    // the sky, their snow unlit at that distance. From the orbit, above them, their snow is lit like the field's.
    const fromBelow = float(1).sub(smoothstep(7, 15, cameraPosition.y)).mul(0.88);
    const dark = max(max(forest, rock), fromBelow).mul(farLand).toVar();
    const darkColour = mix(float(0.15).add(grain.mul(0.05)), float(0.3).add(rib.mul(0.06)), rock.mul(float(1).sub(forest))).toVar();
    // the fells' snow: wind-packed and bright above the trees, shaded in the gullies, a little ribbed
    const fellSnow = farLand.mul(smoothstep(150, 520, R.elev).mul(0.16).add(gully.mul(0.1)).add(rib.mul(0.05)));

    return {
      nSnow, albedo: albedo.add(fellSnow), cover, crust: max(crust, plateN.mul(0.8)), nIce, ice, view,
      facetA: fa.n, facetB: fb.n, glintA: fa.k.mul(lf.oneMinus()).mul(gone).toVar(), glintB: fb.k.mul(lf).mul(gone).toVar(),
      dark, darkColour,
    };
  };

  const mat = new THREE.MeshBasicNodeMaterial();
  mat.lights = true;
  mat.side = THREE.FrontSide;
  mat.setupLightingModel = () => new TopLight(surface, LOOKS[look], env);
  live.add(mat);
  mat.addEventListener('dispose', () => live.delete(mat));
  return mat;
}

// The section's colours, as they should show (the faces carry their own light: ground-light.ts FaceLight).
const SEC = {
  snow: shown(176, 200, 210),
  snowDeep: shown(126, 156, 172),
  rim: shown(226, 244, 248),
  iceTop: shown(178, 214, 220),
  iceMid: shown(88, 158, 170),
  iceLow: shown(42, 112, 128),
  water: shown(22, 62, 92),
  waterDeep: shown(9, 28, 52),
  peat: shown(40, 31, 25),
  peatLight: shown(74, 57, 43),
  peatFibre: shown(96, 72, 50),
  silt: shown(62, 64, 62),
  // the till's matrix: grey-brown clay, greyer silt, sand in lenses, damp bands, a little iron at their edges
  clay: shown(106, 94, 81),
  clayGrey: shown(98, 95, 88),
  sand: shown(142, 124, 97),
  damp: shown(63, 54, 46),
  rust: shown(121, 82, 52),
  tillFoot: shown(58, 53, 49),
  // its stones: grey gneiss, pale quartzite, dark amphibolite, a rusty sandstone, a green-grey schist
  gneiss: shown(121, 117, 110),
  quartzite: shown(164, 157, 144),
  amphibolite: shown(60, 61, 64),
  sandstone: shown(131, 100, 76),
  schist: shown(98, 106, 95),
  rock: shown(84, 75, 68),
  rockLight: shown(138, 125, 108),
  rockDark: shown(46, 41, 38),
};

/** The cut faces: a drawn section of what the slab is cut through. Everything from the place and the rasters. */
export function cutFaceMaterial(terrain: Terrain, _env: Env): THREE.Material {
  const S = shared(terrain);
  const size = terrain.size;
  const half = size / 2;
  const foot = terrain.depth;
  // the till's grain: a tile about 5 m across, a whole number of them round the slab (so the last corner joins);
  // laid again finer, and again coarser and turned, each still a whole number round
  if (!S.till) {
    S.till = reliefTexture({ n: 512, data: tillGrain(512), grad: 1 }, true);
    S.till.anisotropy = 2; // (the faces are seen nearly square on or not at all)
  }
  const tillTex = S.till;
  const tiles = Math.round((4 * size) / 5);
  const tileM = (4 * size) / tiles;
  const k2 = Math.round(tiles * 2.625) / tiles;
  const k3 = Math.round(tiles * 0.4167) / tiles;

  const surface = () => {
    const p = positionWorld;
    const nf = normalWorldGeometry;
    const xz = p.xz.toVar();
    const y = p.y.toVar();
    const R = rasters(terrain, xz);
    const top = texture(terrain.heightTex, R.uvM).x.toVar();
    const landK = smoothstep(-0.25, 0.25, R.shore).toVar();
    const farK = float(1).sub(smoothstep(0.1, 0.5, R.scale)).toVar();
    // metres along the faces, continuous round the four corners (back, right, front, left)
    const q = select(nf.z.lessThan(-0.5), p.x.add(half), select(nf.x.greaterThan(0.5), p.z.add(half + size), select(nf.z.greaterThan(0.5), float(half + 2 * size).sub(p.x), float(half + 3 * size).sub(p.z)))).toVar();
    const aa = fwidth(y).mul(0.75).add(0.0015).toVar();

    // slow fields along the face (of the place, so they meet at the corners)
    const w1 = mx_noise_float(xz.mul(0.33).add(3.1)).toVar();
    const w2 = mx_noise_float(xz.mul(1.25).add(17.0)).toVar();
    const w3 = mx_noise_float(vec2(q.mul(4.2), y.mul(4.2))).toVar();

    // the mineral ground: under the land's snowpack; under the lake it falls away from the shore
    const pack = clamp(R.depth, 0.3, 0.7).add(w2.mul(0.05)).mul(mix(float(1), float(0.4), farK));
    const yLand = max(top.sub(pack), 0.0);
    const yBed = max(float(-0.03).add(min(R.shore, 0).mul(0.12)).add(w1.mul(0.24).add(w2.mul(0.08)).mul(smoothstep(0, -4, R.shore))), -(foot - 0.6));
    const yG = mix(yBed, yLand, landK).add(w3.mul(0.012)).toVar();
    const under = yG.sub(y).toVar(); // metres below the ground's surface
    const isGround = float(1).sub(smoothstep(aa.negate(), aa, under.negate())).toVar();
    const down = top.sub(y).toVar(); // metres below the top

    // --- snow: the pack in layers (wind slabs, a crust or two, coarse grey hoar at its base) ---
    const lay = mx_noise_float(vec2(q.mul(0.9), down.mul(34).add(w2.mul(1.5))));
    const thick = max(top.sub(yG), 0.02);
    const rel = down.div(thick);
    const crusts = float(1).sub(smoothstep(0.006, 0.014, abs(rel.sub(0.36).add(w2.mul(0.06))).mul(thick)))
      .add(float(1).sub(smoothstep(0.005, 0.012, abs(rel.sub(0.63).add(w1.mul(0.08))).mul(thick))));
    const hoar = smoothstep(0.78, 0.97, rel);
    let snow = mix(v3(SEC.snow), v3(SEC.snowDeep), clamp(rel.mul(0.8).add(lay.mul(0.22)), 0, 1));
    snow = snow.mul(float(1).sub(crusts.mul(0.2))).mul(float(1).sub(hoar.mul(w3.mul(0.25).add(0.3))));
    // --- ice: milky at the top with fine columns of bubbles, clearer and tealer below; cracks cut through it ---
    const di = y.negate();
    const cols = smoothstep(0.1, 0.55, mx_noise_float(vec2(q.mul(70), y.mul(3.2)))).mul(float(1).sub(smoothstep(0.05, 0.55, di)));
    const milk = float(1).sub(smoothstep(0.0, 0.3, di.add(w3.mul(0.05))));
    let ice = mix(mix(v3(SEC.iceLow), v3(SEC.iceMid), float(1).sub(smoothstep(0.2, 0.75, di))), v3(SEC.iceTop), milk.mul(0.85).add(cols.mul(0.35)));
    const ck = crackAt(S, R.uvI);
    const split = float(1).sub(smoothstep(0.004, 0.02, ck.d)).mul(float(1).sub(smoothstep(ck.w.mul(0.5), ck.w.mul(0.8).add(0.02), di))).mul(smoothstep(0.2, 0.5, ck.w));
    ice = mix(ice, v3(SEC.rim), split.mul(0.8));
    // --- water under the ice ---
    const dw = float(-0.8).sub(y);
    // (a little light comes down through the ice: the water is palest under it, and never black)
    const water = mix(v3(SEC.waterDeep), v3(SEC.water), exp(max(dw, 0).mul(-1 / 1.6))).mul(w3.mul(0.06).add(1));
    const isWater = float(1).sub(smoothstep(aa.negate(), aa, y.add(0.8).add(w3.mul(0.008))));
    // --- the ground: peat and frozen soil over glacial till; bedrock under the far fells ---
    // The till is what the ice left: clay, silt, sand and stones of every size, unsorted. Its matrix and its
    // pockets are fields of the place in three dimensions, so the four corners join; its stones go by the metres
    // along the faces, each from its cell's own numbers; what is finer than a stone comes from the grain tile,
    // mipmapped, so the grit is sharp near and still far.
    const P3 = vec3(p.x, y, p.z).toVar();
    const guv = vec2(q, y).div(tileM).toVar();
    const g1 = texture(tillTex, guv).toVar();
    const g2 = texture(tillTex, guv.mul(k2).add(vec2(0.37, 0.61))).toVar();
    const g3 = texture(tillTex, vec2(guv.y, guv.x).mul(k3).add(vec2(0.23, 0))).toVar();
    // the beds' own height: tilted and wandering, never level
    const dipY = y.add(mx_noise_float(xz.mul(0.085).add(vec2(3.3, 9.1))).mul(1.3)).add(w1.mul(0.35)).toVar();
    // stony pockets and clean patches
    const pocket = mx_noise_float(vec3(p.x.mul(0.17), dipY.mul(0.42), p.z.mul(0.17)).add(vec3(31, 7, 13))).toVar();
    // (two fields from one lattice: the clay's patches, and a second say in where the stones lie)
    const patch = mx_noise_vec3(P3.mul(0.55).add(vec3(5, 19, 44))).toVar();
    const pocket2 = patch.y;
    const m1 = patch.x;
    const mottle = m1.mul(0.5).add(g3.a.sub(0.5).mul(1.3)).add(g1.a.sub(0.5).mul(0.7)).toVar();
    // sand in lenses along the beds; damp bands, darker, broken, with iron at their edges
    // (one field lying along the beds: sand where it runs high, damp where it runs low, so the two never cross)
    const bedF = mx_noise_float(vec3(p.x.mul(0.36), dipY.mul(1.7), p.z.mul(0.36)).add(vec3(21, 0, 5))).toVar();
    const lensK = smoothstep(0.38, 0.54, bedF.add(g1.a.sub(0.5).mul(0.45)).add(g3.a.sub(0.5).mul(0.3)).add(min(pocket2.mul(0.5).sub(m1.mul(0.35)), 0.06))).toVar();
    const dampF = bedF.negate().add(g3.a.sub(0.5).mul(0.7)).add(g1.a.sub(0.5).mul(0.35)).add(m1.mul(0.15)).toVar();
    const dampK = smoothstep(0.3, 0.62, dampF).mul(float(1).sub(lensK)).toVar();
    const rustK = smoothstep(0.14, 0.3, dampF).mul(float(1).sub(smoothstep(0.3, 0.5, dampF))).mul(float(1).sub(lensK));
    let matrix: N = mix(v3(SEC.clayGrey), v3(SEC.clay), smoothstep(-0.3, 0.25, m1.add(pocket2.mul(0.7))));
    matrix = matrix.mul(mottle.mul(0.3).add(1));
    matrix = mix(matrix, v3(SEC.sand).mul(g1.a.mul(0.3).add(0.85)), lensK.mul(0.4));
    matrix = mix(matrix, v3(SEC.rust), rustK.mul(0.3));
    matrix = mix(matrix, v3(SEC.damp).mul(mottle.mul(0.2).add(1)), dampK.mul(0.5));
    // grit and pebbles in it, thick in the pockets, thin in the sand
    const stony = clamp(pocket.mul(2.2).add(0.5), 0.12, 1).mul(float(1).sub(lensK.mul(0.75))).toVar();
    matrix = matrix.mul(g1.r.mul(0.34).add(0.83)).mul(g2.r.mul(0.24).add(0.88))
      .mul(mix(float(1), g1.g.mul(2), stony)).mul(mix(float(1), g2.g.mul(2), stony.mul(0.7).add(0.2))).toVar();

    // Stones: at most one to a cell of a grid along the face, most cells empty outside the pockets. Each is its
    // own shape, a few flats cut round a centre and rounded by its own amount (angular to river-worn), turned and
    // drawn out by its own numbers; it stands a little proud of the face, lit from the upper left (the faces are
    // read from outside, where the metres along them run to the left), with its shadow in the matrix under it.
    const facePx = max(min(fwidth(q), 0.25), fwidth(y)).toVar(); // metres of the face to a pixel
    const stoneLayer = (uv: N, cell: number, salt: number, share: N, flats: number, r0 = 0.08, r1 = 0.2, even = false, cy0 = 0.25, cy1 = 0.75, row: number | null = null, where: N = null) => {
      const wrapN = Math.round((4 * size) / cell);
      const cs = (4 * size) / wrapN;
      const c = uv.div(cs);
      // a stone and its shadow reach at most 0.75 of a cell from its centre, so only the four cells nearest can touch a point
      const id0 = floor(c.sub(0.5)).toVar();
      const f = c.sub(id0).toVar();
      const shareV = float(share).toVar();
      const best4 = float(6561).toVar(); // the fourth power of the distance to the nearest stone, in its radii
      const who = vec4(0).toVar();
      const who2 = vec4(0).toVar();
      const loc = vec2(0).toVar(); // the point in the stone's own frame, in its radii
      const out = vec2(0, 1).toVar(); // which way its side faces here, along the face
      const radB = float(1).toVar();
      const cells = () => {
      for (let dy = 0; dy <= 1; dy++) {
        for (let dx = 0; dx <= 1; dx++) {
          const id = id0.add(vec2(dx, dy)).toVar();
          const r = cellRand(vec2(id.x.sub(floor(id.x.div(wrapN)).mul(wrapN)), id.y), float(salt)).toVar();
          // (four more numbers for the cell, stirred from the first four)
          const r2 = fract(r.wzyx.mul(vec4(17.31, 23.17, 29.53, 31.71)).add(r.yxwz.mul(7.13))).toVar();
          const o = f.sub(vec2(dx, dy)).sub(vec2(r.x.mul(0.5).add(0.25), r.y.mul(cy1 - cy0).add(cy0))).toVar();
          const rad = (even ? r.z : r.z.mul(r.z)).mul(r1).add(r0).toVar(); // of a cell: most small, a few large (or evenly between)
          // most cells hold no stone, and most points are nowhere near their cell's: the stone is only worked out
          // within 2.4 of its radii (its body reaches 2.1 at the most, its shadow is gone by there)
          let near: N = fract(r.z.mul(13.7).add(r2.y)).lessThan(shareV).and(dot(o, o).lessThan(rad.mul(rad).mul(5.76)));
          if (row !== null) near = near.and(abs(id.y.sub(row)).lessThan(0.5));
          If(near, () => {
            // its lie: turned up to 52 degrees either way; drawn out along its own axis, the same area
            const lie: N = normalize(vec2(1, r.w.sub(0.5).mul(2.6)));
            const co: N = lie.x;
            const si: N = lie.y;
            const sx = r2.x.mul(r2.x).mul(0.37).add(1.03);
            const e = vec2(o.x.mul(co).add(o.y.mul(si)).div(sx), o.y.mul(co).sub(o.x.mul(si)).mul(sx)).div(rad).toVar();
            // the flats joined by a 4-norm (worn round) or an 8-norm (angular), by the stone's own number
            let a4: N = float(0);
            let a8: N = float(0);
            let g: N = vec2(0);
            for (let i = 0; i < flats; i++) {
              const hi = fract(r2.y.mul(13.7 + 9.1 * i).add(r2.z.mul(5.3 + 3.9 * i)));
              // (the flats face evenly round the stone's own frame, each turned a little by its own number)
              const a0 = (i * 6.2832) / flats + salt * 0.7;
              const n = vec2(Math.cos(a0), Math.sin(a0)).add(vec2(-Math.sin(a0), Math.cos(a0)).mul(hi.sub(0.5).mul(0.6)));
              const rho = fract(hi.mul(7.7).add(r.x)).mul(0.45).add(0.55);
              const di = max(dot(e, n).div(rho), 0);
              const d2 = di.mul(di);
              const d4 = d2.mul(d2);
              a4 = a4.add(d4);
              a8 = a8.add(d4.mul(d4));
              g = g.add(n.mul(mix(d2, d4.mul(d2), r2.w).mul(di).div(rho)));
            }
            const d = mix(a4, sqrt(a8), r2.w).toVar();
            const gv = g.toVar();
            If(d.lessThan(best4), () => {
              best4.assign(d);
              who.assign(r);
              who2.assign(r2);
              loc.assign(e);
              out.assign(vec2(co.mul(gv.x).div(sx).sub(si.mul(gv.y).mul(sx)), si.mul(gv.x).div(sx).add(co.mul(gv.y).mul(sx))));
              radB.assign(rad);
            });
          });
        }
      }
      };
      // (a layer that only lies in one place is not looked for anywhere else)
      if (where) If(where, cells); else cells();
      const best = sqrt(sqrt(best4)).toVar();
      const edge = min(facePx.mul(1.1).div(radB.mul(cs)), 0.6); // a pixel, in the stone's radii
      const inside = float(1).sub(smoothstep(float(1).sub(edge), 1, best));
      const side = out.div(max(length(out), 1e-5));
      // a flat cut top, rounded shoulders
      const nrm = normalize(vec3(side.mul(smoothstep(0.55, 1, best).mul(1.0)), 1));
      const lit = clamp(dot(nrm, vec3(0.497, 0.745, 0.447)), 0, 1).div(0.447);
      const shade = clamp(lit.mul(0.5).add(0.5), 0.45, 1.4);
      const away = clamp(dot(side, vec2(-0.555, -0.832)).mul(0.5).add(0.5), 0, 1);
      const seat = float(1).sub(exp(max(best.sub(1), 0).mul(-5.5)).mul(away.mul(0.8).add(0.2)).mul(0.52));
      // which rock, its own lightness, its foliation, a vein across a few
      const t = who2.x;
      let rockC: N = mix(v3(SEC.gneiss), v3(SEC.quartzite), step(0.42, t));
      rockC = mix(rockC, v3(SEC.amphibolite), step(0.56, t));
      rockC = mix(rockC, v3(SEC.sandstone), step(0.76, t));
      rockC = mix(rockC, v3(SEC.schist), step(0.9, t));
      const fdir = normalize(who2.yz.sub(0.5).add(0.003));
      const fol = sin(dot(loc, fdir).mul(who2.z.mul(7).add(5)).add(who.y.mul(40))).mul(0.1).mul(float(1).sub(step(0.56, t)));
      const vein = float(1).sub(smoothstep(0.03, 0.1, abs(dot(loc, vec2(fdir.y, fdir.x.negate())).sub(who.x.sub(0.5))))).mul(step(0.72, who2.w));
      // (and a dark crack through a few others; every stone's face mottled and speckled by the grain where it lies)
      const crack = float(1).sub(smoothstep(0.02, 0.07, abs(dot(loc, fdir).sub(who.y.sub(0.5).mul(0.8))))).mul(step(who2.w, 0.3));
      const colour = mix(rockC.mul(who.x.mul(0.36).add(0.82)).mul(fol.add(1)), v3(SEC.quartzite), vein.mul(0.45))
        .mul(shade).mul(g2.r.mul(0.44).add(0.78)).mul(g2.a.mul(0.5).add(0.75)).mul(float(1).sub(crack.mul(0.4)));
      return { inside, seat, colour };
    };
    const wq = vec2(m1, pocket2).mul(0.25); // (the cells pushed about by fields already to hand, so no grid shows)
    const suv = vec2(q, y.add(40)).add(wq).toVar();
    const rich = pocket.add(pocket2.mul(0.4)).toVar();
    // boulders 0.3 to 0.6 m across, few and in the pockets; cobbles 0.09 to 0.3 m; small cobbles 0.04 to 0.13 m
    const big = stoneLayer(suv, 1.25, 3, smoothstep(-0.08, 0.22, rich).mul(0.62).add(0.1), 5, 0.12, 0.12, true);
    const mid = stoneLayer(suv.add(vec2(0, 7.3)), 0.55, 5, smoothstep(-0.2, 0.2, rich).mul(0.85).add(0.09).mul(float(1).sub(lensK.mul(0.6))), 5);
    const small = stoneLayer(suv.add(vec2(0, 3.1)), 0.24, 7, smoothstep(-0.22, 0.18, rich).mul(0.8).add(0.14).mul(float(1).sub(lensK.mul(0.5))), 4);
    // (a stone in a bank carries a film of the matrix)
    const film = (c: N) => mix(c, matrix, 0.14);
    let till: N = mix(matrix.mul(small.seat), film(small.colour), small.inside);
    till = mix(till.mul(mid.seat), film(mid.colour), mid.inside);
    till = mix(till.mul(big.seat), film(big.colour), big.inside);
    till = till.mul(mix(float(0.72), float(1), smoothstep(-foot, -1.2, y.add(w1.mul(0.6)))));
    till = mix(till, v3(SEC.tillFoot), smoothstep(-foot + 2.2, -foot, y).mul(0.4));
    // the lake's bed is the same till, wet: darker and a little colder, with cobbles lying along its top
    const wet = float(1).sub(landK).mul(float(1).sub(farK)).toVar();
    const cob = stoneLayer(vec2(q, under.negate()), 0.45, 9, pocket2.mul(0.7).add(0.78), 5, 0.15, 0.17, false, 0.5, 0.8, -1,
      wet.greaterThan(0.004).and(abs(under.sub(0.2)).lessThan(0.6)));
    till = till.mul(mix(float(1), cob.seat, wet)).mul(mix(vec3(1), vec3(0.9, 0.93, 0.97), wet));

    // peat: dark, fibrous along its lie, humified in patches, with thin lenses of ice; its base ragged
    const peatT = mix(float(0.16), w1.mul(0.24).add(w2.mul(0.16)).add(0.66), landK);
    const fibre = g1.b.mul(0.55).add(g2.b.mul(0.45)).toVar();
    const fibreK = smoothstep(0.4, 0.66, fibre.add(g2.r.sub(0.5).mul(0.2)));
    let peat: N = mix(mix(v3(SEC.silt), v3(SEC.peat), landK), v3(SEC.peatLight), fibreK.mul(0.8));
    peat = mix(peat, v3(SEC.peatFibre), smoothstep(0.62, 0.76, fibre).mul(landK).mul(0.4));
    peat = peat.mul(g3.a.mul(0.5).add(0.7)).mul(g2.r.mul(0.2).add(0.9));
    const frost = smoothstep(0.5, 0.62, mx_noise_float(vec2(q.mul(2.6).add(40), y.mul(27).add(w2.mul(3)).add(w3.mul(1.6)))).add(g1.a.sub(0.5).mul(0.5)));
    peat = mix(peat, v3(SEC.snowDeep), frost.mul(landK).mul(0.28));
    const rag = g1.a.sub(0.5).mul(0.3).add(g3.a.sub(0.5).mul(0.34)).add(w3.mul(0.05)).mul(mix(float(0.3), float(1), landK));
    const grit = mx_noise_float(vec2(q.mul(37), y.mul(37)));
    // bedrock: beds dipping gently, a few paler, jointed across
    const dip = y.add(q.mul(0.16)).add(w1.mul(0.25));
    const strata = mx_noise_float(vec2(q.mul(0.12), dip.mul(3.1))).mul(0.6).add(mx_noise_float(vec2(q.mul(0.4), dip.mul(11))).mul(0.4));
    // joints: steep, straight, unevenly spaced (the zero crossings of a field that only varies across them)
    const across = q.add(y.mul(0.32)).add(w3.mul(0.04));
    const joint = float(1).sub(smoothstep(0.0, 0.016, abs(mx_noise_float(vec2(across.mul(0.55), 3.7))))).mul(smoothstep(-0.2, 0.3, mx_noise_float(vec2(q.mul(0.3), y.mul(0.5).add(9)))));
    // (schist: brown-grey beds, a few pale bands of quartzite, dark partings along the bedding)
    const parting = float(1).sub(smoothstep(0.0, 0.05, abs(mx_noise_float(vec2(q.mul(0.09).add(5), dip.mul(5.2))))));
    const pale = smoothstep(0.34, 0.5, mx_noise_float(vec2(q.mul(0.07).add(21), dip.mul(1.7))));
    let rock = mix(v3(SEC.rock), v3(SEC.rockLight), clamp(smoothstep(0.05, 0.6, strata).mul(0.4).add(pale.mul(0.6)), 0, 1)).mul(grit.mul(0.14).add(1));
    rock = mix(rock, v3(SEC.rockDark), max(parting.mul(0.55), joint.mul(0.5))).mul(mix(float(0.7), float(1), smoothstep(-foot, 0.5, y)));
    const inPeat = float(1).sub(smoothstep(peatT.sub(0.015), peatT.add(0.015), under.add(rag)));
    // The section is the shore's own (snowpack, peat, till with its stones) all the way out. Bedrock comes up
    // under the fells only: the till over it is deeper than the slab under the flats, and thins to under a metre
    // on the fells, with a weathered, uneven top.
    // (told by the ground's own height at the cut, which has no steps: the rock's top dives under the slab's foot
    // where a fell runs down to the flats or the lake, and no line stands where one material gives way to the other)
    // (its top is the ground's own relief, deepened: under a valley in the rim the till is thicker, never a pocket with walls)
    const fellK = smoothstep(2.3, 4.4, top).mul(farK).toVar();
    const mantle = mix(float(foot + 3), w1.mul(0.3).add(w2.mul(0.12)).add(0.8).add(max(float(4.4).sub(top), 0).mul(1.3)), farK);
    const inRock = smoothstep(-0.03, 0.03, under.sub(mantle).add(w3.mul(0.05)));
    const ground = mix(mix(till, rock, inRock), peat, inPeat.mul(float(1).sub(fellK.mul(0.5))));

    // put together: ground under its surface; above it, snow over the lake's level and on the land, ice and water under it
    const aboveLake = smoothstep(aa.negate(), aa, y);
    const lake = mix(ice, water, isWater);
    let colour = mix(mix(lake, snow, aboveLake), ground, isGround);
    // the bright lines: where the snow's top meets the face, and the ice's top
    const snowRim = float(1).sub(smoothstep(0.02, 0.05, down)).mul(float(1).sub(isGround));
    const iceRim = float(1).sub(smoothstep(0.012, 0.03, abs(y.add(0.012)))).mul(float(1).sub(landK)).mul(float(1).sub(isGround));
    colour = mix(colour, v3(SEC.rim), max(snowRim, iceRim.mul(0.8)));
    // the bed's cobbles, wet, some standing a little proud of it into the water
    colour = mix(colour, mix(cob.colour, matrix, 0.14).mul(vec3(0.74, 0.78, 0.84)), cob.inside.mul(wet));
    return { colour: colour.toVar(), normal: nf };
  };

  const mat = new THREE.MeshBasicNodeMaterial();
  mat.lights = true;
  mat.side = THREE.FrontSide;
  mat.setupLightingModel = () => new FaceLight(surface);
  return mat;
}

/** The plinth: matt and near black; its top's outer edge and the head of its sides catch a little of the sky. */
function plinthMaterial(env: Env, halfW: number, yTop: number): THREE.Material {
  const mat = new THREE.MeshBasicNodeMaterial();
  const p = positionWorld;
  const n = normalWorldGeometry;
  const sky = vec3(env.uSkyLight as N); // (a colour uniform is a vec3 in the shader; vec3()'s typing wants it told)
  // the sky's hue, and its strength only loosely (the edge is a line of light, not a measure of it)
  const hue = mix(sky.div(max(luminance(sky), 1e-4)), vec3(0.8, 1, 1.1), 0.6);
  const strength = clamp(luminance(sky).mul(2.2), 0.2, 1);
  const topFace = step(0.5, n.y);
  const edge = float(halfW).sub(max(abs(p.x), abs(p.z)));
  const lip = exp(edge.mul(-1 / 0.07)).mul(topFace);
  const head = exp(float(yTop).sub(p.y).mul(-1 / 0.06)).mul(float(1).sub(topFace));
  const base = vec3(0.0085, 0.0095, 0.0115);
  mat.colorNode = base.mul(topFace.mul(0.5).add(1)).add(hue.mul(strength).mul(lip.mul(0.085).add(head.mul(0.05)).add(topFace.mul(0.004))));
  return mat;
}

export function createGround(terrain: Terrain, env: Env, look: 'a' | 'b'): Ground {
  const object = new THREE.Group();
  const top = new THREE.Mesh(terrain.ground, groundMaterial(terrain, env, look));
  top.receiveShadow = true;
  top.castShadow = false;
  // The far camera's ground (terrain.ts farGround, farCamera): the same vertices, every second one inside, drawn
  // from the orbit at its default distance and beyond. It shares the terrain's draw range, which crack.ts
  // changes to have its canvas uploaded: whichever grid is drawn sees the change.
  const far = farGround(terrain.ground, terrain.n);
  if (far) {
    far.drawRange = terrain.ground.drawRange;
    top.onBeforeRender = (r, _scene, camera) => {
      const want = farCamera(terrain, r as unknown as THREE.WebGPURenderer, camera, top.geometry === far) ? far : terrain.ground;
      if (top.geometry !== want) top.geometry = want;
    };
  }
  const sides = new THREE.Mesh(terrain.skirt, cutFaceMaterial(terrain, env));
  sides.castShadow = true;
  const w = terrain.size * 1.03;
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w, 1.2, w), plinthMaterial(env, w / 2, -terrain.depth));
  plinth.position.y = -terrain.depth - 0.6;
  object.add(top, sides, plinth);
  return {
    object,
    update() {},
    dispose() {
      // the fields are shared by the two materials: both go, with the plinth; the terrain's own stay
      release(terrain);
      // (the engine frees the geometry the top holds: that is the terrain's own again, and the far grid goes here)
      top.geometry = terrain.ground;
      far?.dispose();
      (top.material as THREE.Material).dispose();
      (sides.material as THREE.Material).dispose();
      (plinth.material as THREE.Material).dispose();
      plinth.geometry.dispose();
    },
  };
}
