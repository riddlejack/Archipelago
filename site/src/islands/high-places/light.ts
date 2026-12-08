// The dawn of 28 April 2025 over the bowl: where the sun is each minute from 06:00 to 08:30 CEST (the record in
// the cut's heights.json), and the one lighting rule every surface of the island shares. Direct light reaches a
// point only once the baked raster says the sun has cleared the ridges for it (light.png: the first minute of sun
// on the surveyed surface, trees and roofs included), so the light's edge comes down the wall as the clock runs.
import * as THREE from 'three/webgpu';
import { abs, cameraPosition, clamp, dot, exp, float, Fn, fract, fwidth, If, length, max, min, mix, positionWorld, pow, smoothstep, step, texture, uniform, vec2, vec3 } from 'three/tsl';
import type { IslandContext } from '../types';
import type { Cut } from './cut';
import { townSH, type TownTable } from './town-light';
import { HOUSE_CELL, HOUSE_CLEAR, HOUSE_CLEAR_GROUND, HOUSE_TAPS, type HouseHeights } from './town-shadow';

export const SPAN_MIN = 150;
/**
 * The forest's light beside his cover (round three, 8 October; the tripod at 07:03 beside 0428-001 at 1:1, the wall
 * left of the church, the brightest and darkest thirds of each region, sRGB): his lit crowns 251,231,89 and his
 * shade there 135,171,165 (teal, and bright); ours were 198,191,121 and 62,82,73 (khaki, and dark). `fill`: the sky's
 * light on a leaf, raised for the shade's detail (Jack, October 8, would trade realism for seeing the detail); `shadeSheen`: the sky off the leaves in shade, the teal of his shaded crowns.
 * With LEAF's beech and larch (below) the lit crowns came to 216,207,102 and the shade to 91,114,97.
 * Round four (hp4-W, 9 October; the descent's last frame beside 0428-001 at 1:1): the director's note, "one even
 * lemon yellow where his has sunlit yellow-green and deep blue-green shade". His shade is not the sky's blue nor
 * our olive: red falls away in it (the shade of the upper wall 85,159,174, the darkest tenth of the wall 33,133,154;
 * his shaded crowns, HIS.shadeLeaf and shadeConifer, are teal). That is the stack's grade, and the cover is the bar.
 * So out of the sun (as the sheen already was) the sky's fill on a leaf takes `shadeHue` and the sky off its surface
 * `sheenHue`, a little stronger (`shadeSheen` 3.5 to 4); where the sun reaches a leaf nothing changes.
 */
const FOLIAGE = { fill: 1.6, shadeSheen: 4, shadeHue: [0.5, 1, 0.95], sheenHue: [0.1, 0.8, 1] } as const;
/** 07:03, the stack's last frame */
export const COVER_MIN = 63;

// His colours, read from the stack photograph by region (tools/palette in the log): sRGB.
export const HIS = {
  litLeaf: 0xe7d66d, litLeafDeep: 0xc2c236, shadeLeaf: 0x649fa3, shadeConifer: 0x30938f, conifer: 0x21503a,
  rock: 0xb9c1b8, rockWarm: 0xf1ded4, wallCool: 0xb4c8ca, wallWarm: 0xcbc3b9, slate: 0x177890, slateDark: 0x02526d,
  timber: 0x2d4a63, timberWarm: 0x6b4a36, meadow: 0x5fa01a, water: 0x0c700e,
};

/** Four fields of smooth noise in one small tiling texture (32 cells across): a lookup in place of arithmetic.
 *  The island's materials ask for dozens of octaves a pixel; computed, they cost a 4000 px frame its rate. */
let NOISE: ReturnType<typeof noiseTexture> | null = null;
/** The noise texture's lattices (32 x 32 values a channel, the same seed and order), for its twin on the CPU. */
let LATTICE: Float32Array[] | null = null;
function lattices(): Float32Array[] {
  if (LATTICE) return LATTICE;
  let seed = 20250428;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  LATTICE = [];
  for (let ch = 0; ch < 4; ch++) {
    const lat = new Float32Array(32 * 32);
    for (let i = 0; i < lat.length; i++) lat[i] = rnd();
    LATTICE.push(lat);
  }
  return LATTICE;
}
/** `Env.n`'s channel `ch` on the CPU at a point in noise cells: the value the texture holds there (it is drawn at the
 *  texels' corners, sampled at their centres: half a texel, 1/32 of a cell, apart), to within its 8 bits. */
export function noiseAt(ch: number, u: number, v: number): number {
  const lat = lattices()[ch];
  const fx = u - 1 / 32, fy = v - 1 / 32;
  const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const w = (k: number) => ((k % 32) + 32) % 32;
  const a = lat[w(y0) * 32 + w(x0)], b = lat[w(y0) * 32 + w(x0 + 1)], c = lat[w(y0 + 1) * 32 + w(x0)], e = lat[w(y0 + 1) * 32 + w(x0 + 1)];
  return (a + (b - a) * sx) * (1 - sy) + (c + (e - c) * sx) * sy;
}
function noiseTexture() {
  const cells = 32, up = 16, size = cells * up;
  const px = new Uint8Array(size * size * 4);
  for (let ch = 0; ch < 4; ch++) {
    const lat = lattices()[ch];
    for (let y = 0; y < size; y++) {
      const fy = y / up, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < size; x++) {
        const fx = x / up, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
        const a = lat[(y0 % cells) * cells + (x0 % cells)], b = lat[(y0 % cells) * cells + ((x0 + 1) % cells)];
        const c = lat[((y0 + 1) % cells) * cells + (x0 % cells)], e = lat[((y0 + 1) % cells) * cells + ((x0 + 1) % cells)];
        px[(y * size + x) * 4 + ch] = Math.round(((a + (b - a) * sx) * (1 - sy) + (c + (e - c) * sx) * sy) * 255);
      }
    }
  }
  const t = new THREE.DataTexture(px, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export interface Env {
  /** four smooth noises, 0..1, at a point in noise cells (one cell is one unit) */
  n: (uvNode: any) => any;
  uMinute: ReturnType<typeof uniform>;
  uSun: ReturnType<typeof uniform>;
  uSunColor: ReturnType<typeof uniform>;
  uSky: ReturnType<typeof uniform>;
  uBounce: ReturnType<typeof uniform>;
  uTime: ReturnType<typeof uniform>;
  /** world xz to the cut's raster uv */
  slabUv: (xz: any) => any;
  /** 0..1: has the sun arrived at this world point */
  sunlit: (xz: any) => any;
  /** The light from the sky and the ground's bounce on a surface facing `normal` (world, unit), before occlusion:
   *  the sky's irradiance to first order in the normal (the dome's, when one is on: brighter toward the sun's side
   *  of the sky, so a face turned west at dawn takes less than one turned east), plus the bounce from below. With
   *  no dome it is exactly the old mix(uBounce, uSky, up). */
  ambient: (normal: any) => any;
  /** The dome's colour in a world direction (scene-linear), or the island's sky colour when no dome is on. */
  skyAt: (dir: any) => any;
  /** Take the island's sky light from the engine's dome (ctx.sky; nothing happens without one). */
  useSky(ctx: IslandContext): void;
  /** true once the dome lights the island */
  domed(): boolean;
  /** the scale the dome's light was given to keep the island's level */
  skyInfo(): { domeScale: number };
  /** albedo, a unit normal, an occlusion 0..1: the lit colour; `fillMul` scales (and may tint) the sky's light on it */
  shade: (albedo: any, normal: any, ao?: any, xz?: any, fillMul?: any) => any;
  /** The forest's rule: one leaf colour (`albedo`, linear), and the light does the rest. The sun's colour by the
   *  leaf's facing (light comes a little way round a leaf: `wrap`) times `sun`, how much of the direct light gets
   *  there (the sun's arrival, the crown's own shade and its neighbours'); the sky's light by how open the leaf is
   *  (`ao`); and a sheen of the sky off the leaves' surface, strongest seen edge-on, which is what greys a shaded
   *  slope. `sun` defaults to the sun's arrival at this point. */
  foliage: (albedo: any, normal: any, o?: { ao?: any; sun?: any; wrap?: any; sheen?: number; sheenK?: any }) => any;
  /** How far down from a crown's top the low sun gets between the crowns of a closed stand, metres: `spacing`
   *  times (the tangent of the sun's height less the ground's rise toward the sun). `grad`: the ground's rise
   *  per metre along x and z. Negative: the stand's own shade covers the whole crown. */
  sunDepth: (grad: any, spacing: any) => any;
  /** The town's sky (town-light.ts): the light from everything the village sees, by the way a surface faces. Until
   *  useTown is given its table (or with `?townlight=old`) it is `ambient`. */
  townAmbient: (normal: any, roof?: any) => any;
  /** `shade` with the town's sky in place of the island's (the houses, the churches, the boathouses, the ferry) */
  /** `roof`: 1 on a roof's faces, however steep (a mansard's lower slope): they keep the lawn's light (THE FIT) */
  shadeTown: (albedo: any, normal: any, ao?: any, xz?: any, roof?: any, sun?: any) => any;
  /** Take the town's view all round (town-sky.json) and light it from now on. */
  useTown(table: TownTable): void;
  /** 0..1: how much of the sun the houses leave a point that faces it (town-shadow.ts); 1 until useHouses */
  houseLit: (p: any, normal: any, clear?: number) => any;
  /** Take the houses' tops (town-shadow.ts houseHeights): their shadows from now on (`?houseshadow=0`: none) */
  useHouses(h: HouseHeights | null): void;
  /** the town's nine colours as last summed (for checks) */
  townInfo(): Float32Array | null;
  /** the island's own sky light's terms (for checks) */
  oldAmbientInfo(): Record<string, number[]>;
  /** set the clock: minutes after 06:00 */
  setMinute(m: number): void;
  sunDir: THREE.Vector3;
  label(): string;
}

export function createEnv(cut: Cut): Env {
  const uMinute = uniform(COVER_MIN);
  const uSun = uniform(new THREE.Vector3(0, 1, 0));
  const uSunColor = uniform(new THREE.Color(1, 1, 1));
  const uSky = uniform(new THREE.Color(0.3, 0.4, 0.6));
  const uBounce = uniform(new THREE.Color(0.1, 0.1, 0.08));
  const uTime = uniform(0);
  // the sky's irradiance to first order (Ramamoorthi and Hanrahan 2001, bands 0 and 1): E(n)/pi = c0 + c1 . n
  const uC0 = uniform(new THREE.Color(0.15, 0.2, 0.25));
  const uCx = uniform(new THREE.Color(0, 0, 0));
  const uCy = uniform(new THREE.Color(0.15, 0.2, 0.25));
  const uCz = uniform(new THREE.Color(0, 0, 0));
  // the town's sky: nine colours, ambient(n) = sum uT[k] Y_k(n) (town-light.ts); 0 until a table is given, and the
  // switch below keeps `ambient` until then
  const uT = Array.from({ length: 9 }, () => uniform(new THREE.Color(0, 0, 0)));
  const uTownOn = uniform(0);
  const qn = (k: string, d: number) => {
    const a = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get(k);
    const v = a === null ? NaN : Number(a);
    return Number.isFinite(v) && v >= 0 ? v : d;
  };
  const uTownA = uniform(qn('towna', TOWN_FIT.even));
  const uTownB = uniform(qn('townb', TOWN_FIT.shaped));
  const uTownR = uniform(qn('townr', TOWN_FIT.side));
  const uTownW = uniform(qn('townw', TOWN_FIT.wall));
  /** the island's sky light on a wall (its mean over the bearings), warmed by a white render: the side light's colour */
  const uTownSide = uniform(new THREE.Color(0, 0, 0));
  const size = vec2(cut.W, cut.D);
  const nTex = (NOISE ??= noiseTexture()); // one for the page (see ground.ts shared(): nothing disposed a fresh one per mount)
  const n = (uvNode: any) => texture(nTex, uvNode.div(32));
  const slabUv = (xz: any) => xz.div(size).add(0.5);
  const sunlit = (xz: any) => {
    const v = texture(cut.light, slabUv(xz)).r.mul(255);
    const at = v.mul(SPAN_MIN / 254);
    // the sun's disc takes about three minutes to clear a ridge
    return smoothstep(at.sub(1.5), at.add(3.0), uMinute).mul(float(1).sub(step(254.5, v)));
  };
  const ambient = (normal: any) => {
    const up = clamp(normal.y.mul(0.5).add(0.5), 0, 1);
    const sky = (uC0 as any).add((uCx as any).mul(normal.x)).add((uCy as any).mul(normal.y)).add((uCz as any).mul(normal.z)).max(0);
    return sky.add((uBounce as any).mul(float(1).sub(up)));
  };
  const shade = (albedo: any, normal: any, ao: any = float(1), xz: any = positionWorld.xz, fillMul: any = null) => Fn(() => {
    const reach = max(dot(normal, uSun), 0).mul(sunlit(xz)).toVar();
    // (the houses' shadows on the town's ground: THE HOUSES' SHADOWS)
    const direct = (uSunColor as any).mul(reach).mul(housesOn(reach, normal, HOUSE_CLEAR_GROUND));
    const fill = fillMul ? ambient(normal).mul(ao).mul(fillMul) : ambient(normal).mul(ao);
    return albedo.mul(direct.add(fill));
  })();
  const townAmbient = (normal: any, roofPart: any = float(0)) => {
    const x = normal.x, y = normal.y, z = normal.z;
    const T = uT as any[];
    const sh = T[0].mul(0.282095)
      .add(T[1].mul(y.mul(0.488603))).add(T[2].mul(z.mul(0.488603))).add(T[3].mul(x.mul(0.488603)))
      .add(T[4].mul(x.mul(y).mul(1.092548))).add(T[5].mul(y.mul(z).mul(1.092548)))
      .add(T[6].mul(z.mul(z).mul(3).sub(1).mul(0.315392))).add(T[7].mul(x.mul(z).mul(1.092548)))
      .add(T[8].mul(x.mul(x).sub(y.mul(y)).mul(0.546274)))
      .max(0);
    // THE FIT (TOWN_FIT). A wall takes the light of what it faces (the shaped sky, times `wall`) and the light the
    // white town throws sideways between its own walls (`ring`: the island's sky on a wall, a little warmed by the
    // render it comes off, times `side`). A roof (a face turned 60 degrees or less from up, or any face of a roof:
    // `roofPart`) keeps the island's light in its colour (the slates as approved), its level that of a share of the
    // island's even sky and a share of the shaped one, which sum to the same light on a face turned up: a roof keeps
    // the light the lawn beside it has (the lawn and the trees are on the island's even sky, as approved), and a
    // slope turned to the bright east takes a little more than one turned to the mountain.
    const old = ambient(normal);
    const roof = max(smoothstep(0.15, 0.5, abs(y)), roofPart);
    const lum = (c: any) => dot(c, vec3(0.2126, 0.7152, 0.0722));
    const roofLight = old.mul(lum(old.mul(uTownA).add(sh.mul(uTownB))).div(max(lum(old), float(1e-4))));
    const wallLight = sh.mul(uTownW).add((uTownSide as any).mul(uTownR));
    return mix(old, mix(wallLight, roofLight, roof), uTownOn);
  };
  // THE HOUSES' SHADOWS (town-shadow.ts): their tops, laid at load (useHouses) into one texture made here, so every
  // material made before then reads it
  const houseTex = new THREE.DataTexture(new Uint16Array(1), 1, 1, THREE.RedFormat, THREE.HalfFloatType);
  houseTex.needsUpdate = true;
  const uHouse = uniform(new THREE.Vector4(0, 0, 1, 1));
  const uHouseBase = uniform(0);
  const uHouseOn = uniform(0);
  const HOUSE_OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('houseshadow') === '0';
  const houseLit = (p: any, normal: any, clear = HOUSE_CLEAR) => {
    const flat = max(length(vec2(uSun.x, uSun.z)), 1e-3);
    const run = vec2(uSun.x, uSun.z).div(flat);
    const rise = uSun.y.div(flat);
    // (off its own surface along the sun's line: its own eave and roof behind it)
    const q = p.add((uSun as any).mul(min(float(clear).div(max(dot(uSun, normal), 0.15)), 9.5))).toVar();
    let lit: any = float(1);
    for (const [s, k] of HOUSE_TAPS) {
      const above = texture(houseTex, q.xz.add(run.mul(s)).sub((uHouse as any).xy).mul((uHouse as any).zw), float(k)).r;
      // (the edge: the sun's width at that distance, and a coarse level's cell; a cell with no house blocks nothing,
      // however low the point: the lake's bed)
      const w = 0.12 + 0.01 * s + (k ? HOUSE_CELL * (1 << k) * 0.25 : 0);
      lit = min(lit, max(smoothstep(-w, w, q.y.add(rise.mul(s)).sub(above.add(uHouseBase))), step(above, float(0.05))));
    }
    return lit;
  };
  const useHouses = (h: HouseHeights | null) => {
    if (!h || HOUSE_OFF) { uHouseOn.value = 0; return; }
    houseTex.image = h.tex.image;
    houseTex.mipmaps = h.tex.mipmaps;
    houseTex.minFilter = h.tex.minFilter;
    houseTex.magFilter = h.tex.magFilter;
    houseTex.generateMipmaps = false;
    houseTex.needsUpdate = true;
    (uHouse.value as THREE.Vector4).set(h.x0, h.z0, 1 / h.W, 1 / h.D);
    uHouseBase.value = h.base;
    uHouseOn.value = 1;
  };
  /** the houses' shadow on a point that the sun can reach (`reach` over 0), within the houses' raster; 1 elsewhere */
  const housesOn = (reach: any, normal: any, clear: number) => {
    const houses = float(1).toVar();
    if (HOUSE_OFF) return houses;
    const uv = positionWorld.xz.sub((uHouse as any).xy).mul((uHouse as any).zw);
    const inside = step(0, uv.x).mul(step(uv.x, 1)).mul(step(0, uv.y)).mul(step(uv.y, 1));
    If(reach.mul(uHouseOn).mul(inside).greaterThan(1e-3), () => { houses.assign(houseLit(positionWorld, normal, clear)); });
    return houses;
  };
  const shadeTown = (albedo: any, normal: any, ao: any = float(1), xz: any = positionWorld.xz, roof: any = float(0), sun: any = float(1)) => Fn(() => {
    const reach = max(dot(normal, uSun), 0).mul(sunlit(xz)).mul(sun).toVar();
    // (the houses' walk toward the sun only where the sun can reach this point at all)
    const houses = housesOn(reach, normal, HOUSE_CLEAR);
    const direct = (uSunColor as any).mul(reach).mul(houses);
    return albedo.mul(direct.add(townAmbient(normal, roof).mul(ao)));
  })();
  // (`wrap` a number or a node; `sheenK` a node scaling the sheen, as the far cards' bark takes none: forest.ts litOnce)
  const foliage = (albedo: any, normal: any, o: { ao?: any; sun?: any; wrap?: any; sheen?: number; sheenK?: any } = {}) => {
    const wrap = o.wrap ?? 0.25, ao = o.ao ?? float(1), sun = o.sun ?? sunlit(positionWorld.xz);
    const nl = clamp(dot(normal, uSun).add(wrap).div(typeof wrap === 'number' ? 1 + wrap : float(1).add(wrap)), 0, 1);
    const direct = uSunColor.mul(nl).mul(sun);
    const fill = ambient(normal).mul(ao);
    // a leaf's waxy surface gives back a few per cent of the sky, most of it edge-on (Fresnel): in the shade that is
    // a fair part of what a leaf sends back, and it cools and greys a shaded hillside
    const edge = float(1).sub(abs(dot(normal, cameraPosition.sub(positionWorld).normalize())));
    // (only where the sun does not reach the leaf: on a lit crown it greyed the yellow, a blue of 0.05 to 0.1 in a
    // lit beech's 0.16, where his lit wall in 0428-001 has none; his shaded crowns are teal, so in the shade it is
    // FOLIAGE.shadeSheen times what it was)
    const litShare = clamp(nl.mul(sun), 0, 1);
    const offSun = float(1).sub(smoothstep(0.0, 0.5, litShare));
    let sheen = (uSky as any).mul(vec3(...FOLIAGE.sheenHue)).mul(float((o.sheen ?? 0.05) * FOLIAGE.shadeSheen).mul(float(1).add(pow(edge, 3).mul(1.5)))).mul(ao).mul(offSun);
    if (o.sheenK) sheen = sheen.mul(o.sheenK);
    // (and the sky's fill on it out of the sun in his shade's hue: FOLIAGE)
    const hue = mix(vec3(1, 1, 1), vec3(...FOLIAGE.shadeHue), offSun);
    return albedo.mul(direct.add(fill.mul(FOLIAGE.fill).mul(hue))).add(sheen);
  };
  const sunDepth = (grad: any, spacing: any) => {
    const flat = max(length(vec2(uSun.x, uSun.z)), 1e-3);
    const toward = vec2(uSun.x, uSun.z).div(flat);
    return float(spacing).mul(uSun.y.div(flat).sub(dot(grad, toward)));
  };
  let town: TownTable | null = null;
  let townLast: Float32Array | null = null;
  const TOWN_OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('townlight') === 'old';
  /** how much of the clear sky's brightening round the sun the town's light keeps (`?circum=`; 1 the CIE sky) */
  const CIRCUM = (() => {
    const a = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('circum');
    const v = a === null ? NaN : Number(a);
    return Number.isFinite(v) && v >= 0 ? v : 1;
  })();
  // (his phone's dawn sky, the dome's band, was photographed toward the town: the stack's bearing, 16 degrees up)
  const TOWN_REF = (() => {
    const [bx, bz] = cut.bearing(193), e = THREE.MathUtils.degToRad(16);
    return new THREE.Vector3(bx * Math.cos(e), Math.sin(e), bz * Math.cos(e));
  })();
  /** the town sky's level (town-light.ts, THE SKY'S LEVEL): `?townnorm=ref` the band's own level */
  const TOWN_NORM: 'total' | 'ref' = typeof location !== 'undefined' && new URLSearchParams(location.search).get('townnorm') === 'ref' ? 'ref' : 'total';
  const townLight = () => {
    if (!town || TOWN_OFF) return;
    const sh = townSH(town, {
      sun: sunDir, sunColor: uSunColor.value as THREE.Color, sky: uSky.value as THREE.Color,
      dome: dome ? (d) => { const L = dome!(d); return [L[0] * domeScale, L[1] * domeScale, L[2] * domeScale]; } : null,
      minute, albedo: { forest: CANOPY_ALBEDO, meadow: GRASS.spring, bare: ROCK_ALBEDO }, circum: CIRCUM,
      bandTop: (22.5 * Math.PI) / 180, ref: TOWN_REF, norm: TOWN_NORM,
    });
    for (let k = 0; k < 9; k++) (uT[k].value as THREE.Color).setRGB(sh[k * 3], sh[k * 3 + 1], sh[k * 3 + 2]);
    uTownOn.value = 1;
    townLast = sh;
    // (the island's own sky light on a wall, averaged round the bearings: c0 and half the bounce, Env.ambient)
    const c0 = uC0.value as THREE.Color, bo = uBounce.value as THREE.Color;
    (uTownSide.value as THREE.Color).setRGB((c0.r + bo.r / 2) * 1.0, (c0.g + bo.g / 2) * 0.985, (c0.b + bo.b / 2) * 0.95);
  };
  const sunDir = new THREE.Vector3();
  const { alt_deg, az_deg, step_min } = cut.doc.sun;
  let minute = COVER_MIN;
  const setMinute = (m: number) => {
    minute = Math.min(SPAN_MIN, Math.max(0, m));
    const f = minute / step_min;
    const i = Math.min(alt_deg.length - 2, Math.floor(f));
    const a = f - i;
    const alt = alt_deg[i] + (alt_deg[i + 1] - alt_deg[i]) * a;
    const az = az_deg[i] + (az_deg[i + 1] - az_deg[i]) * a;
    const [bx, bz] = cut.bearing(az);
    const ca = Math.cos(THREE.MathUtils.degToRad(alt));
    sunDir.set(bx * ca, Math.sin(THREE.MathUtils.degToRad(alt)), bz * ca).normalize();
    (uSun.value as THREE.Vector3).copy(sunDir);
    uMinute.value = minute;
    // The sun's strength as before (its luminance rising from 2.4 to 3.6 as it climbs); its colour is what the
    // morning's air leaves of it (sunColour). The sky is the light of everything still in shade.
    const k = THREE.MathUtils.smoothstep(alt, 0, 24);
    const lum = 0.2126 * (3.4 + 0.5 * k) + 0.7152 * (2.25 + 1.35 * k) + 0.0722 * (1.05 + 2.2 * k);
    const [cr, cg, cb] = sunColour(alt);
    const cl = 0.2126 * cr + 0.7152 * cg + 0.0722 * cb;
    (uSunColor.value as THREE.Color).setRGB((cr * lum) / cl, (cg * lum) / cl, (cb * lum) / cl);
    if (dome && Math.abs(alt - domeAlt) < 0.25) return;
    if (dome) { domeLight(alt); townLight(); return; }
    const d = THREE.MathUtils.smoothstep(alt, -4, 14);
    (uSky.value as THREE.Color).setRGB(0.2 + 0.36 * d, 0.3 + 0.42 * d, 0.5 + 0.42 * d);
    (uBounce.value as THREE.Color).setRGB(0.07 + 0.1 * d, 0.09 + 0.1 * d, 0.1 + 0.07 * d);
    // (no dome: the sky is uniform over the upper half, c0 = c1y = half of it, so ambient() is mix(uBounce, uSky, up))
    (uC0.value as THREE.Color).copy(uSky.value as THREE.Color).multiplyScalar(0.5);
    (uCy.value as THREE.Color).copy(uSky.value as THREE.Color).multiplyScalar(0.5);
    (uCx.value as THREE.Color).setRGB(0, 0, 0);
    (uCz.value as THREE.Color).setRGB(0, 0, 0);
    townLight();
  };
  // ---- the dome (a sky on): the sky's light is the dome's own, integrated over the upper half of the sphere
  // (24 bearings by 8 heights, the sample's solid angle and the cosine to each axis), read back into scene-linear
  // light from the dome as shown (useSky), redone when the sun
  // has climbed a quarter of a degree, since the glow round it moves with it. The bounce is the valley's: what its
  // ground (forest and meadow, the leaves' mean albedo, LEAF and GRASS) sends back of the dome's light on it and of
  // the sun on the share of it lit at that minute (light.png over the slab).
  let dome: ((d: readonly number[]) => [number, number, number]) | null = null;
  let domeAlt = NaN;
  let litShare: number[] = [];
  let domeScale = 1;
  const GROUND_ALBEDO = groundAlbedo();
  const domeLight = (alt: number) => {
    if (!dome) return;
    domeAlt = alt;
    // The sky the light is summed over is the sky his frames saw: the lowest 22.5 degrees (his phone's clear dawn
    // blue, 11 to 22 degrees up, which the map holds at every bearing). Above it the map is the clear sky's model
    // deepening to the zenith, which is the background's and was never measured; summed with the rest (8 October,
    // round three, once the map's zenith came back from black) it lit the shade a deeper blue and, the level being
    // held on a face turned up, every steep face darker (the shaded forest from the orbit 73,99,65 to 61,87,60, a cut
    // face 87,113,120 to 72,93,96; his shaded conifers in 0428-001 are 48,147,143, brighter and greener). Over that
    // band the island's light is what it was when its leaves, meadows and stone were matched.
    const NA = 24, NE = 8, SEEN = 2;
    const c0 = [0, 0, 0], cx = [0, 0, 0], cy = [0, 0, 0], cz = [0, 0, 0];
    for (let j = 0; j < SEEN; j++) {
      const e0 = (j / NE) * Math.PI / 2, e1 = ((j + 1) / NE) * Math.PI / 2, el = (e0 + e1) / 2;
      const dOmega = ((Math.sin(e1) - Math.sin(e0)) * 2 * Math.PI) / NA;
      for (let i = 0; i < NA; i++) {
        const a = ((i + 0.5) / NA) * 2 * Math.PI;
        const d = [Math.cos(el) * Math.sin(a), Math.sin(el), -Math.cos(el) * Math.cos(a)];
        const L = dome(d);
        for (let k = 0; k < 3; k++) {
          c0[k] += (L[k] * dOmega) / (4 * Math.PI);
          cx[k] += (L[k] * d[0] * dOmega) / (2 * Math.PI);
          cy[k] += (L[k] * d[1] * dOmega) / (2 * Math.PI);
          cz[k] += (L[k] * d[2] * dOmega) / (2 * Math.PI);
        }
      }
    }
    // The dome's level: its map is his frames' sky as shown, which sets its hue and how it is spread round the sky,
    // but not how bright the sky is beside the sun (the phone's dawn sky and the stack were exposed apart). The level
    // stays the island's: the sky on a face turned up keeps the luminance it had beside this sun (about a quarter of
    // the sun's on a face square to it at 07:03, the clear-sky share at that height through a hazy spring air; the
    // leaves were measured under it), and the dome gives its colour and its spread.
    const d = THREE.MathUtils.smoothstep(alt, -4, 14);
    const want = 0.2126 * (0.2 + 0.36 * d) + 0.7152 * (0.3 + 0.42 * d) + 0.0722 * (0.5 + 0.42 * d);
    const have = 0.2126 * (c0[0] + cy[0]) + 0.7152 * (c0[1] + cy[1]) + 0.0722 * (c0[2] + cy[2]);
    const k = have > 1e-6 ? want / have : 1;
    for (const c of [c0, cx, cy, cz]) for (let q = 0; q < 3; q++) c[q] *= k;
    domeScale = k;
    (uC0.value as THREE.Color).setRGB(c0[0], c0[1], c0[2]);
    (uCx.value as THREE.Color).setRGB(cx[0], cx[1], cx[2]);
    (uCy.value as THREE.Color).setRGB(cy[0], cy[1], cy[2]);
    (uCz.value as THREE.Color).setRGB(cz[0], cz[1], cz[2]);
    // the sky on a face turned up: what every other material of the island reads as uSky
    (uSky.value as THREE.Color).setRGB(c0[0] + cy[0], c0[1] + cy[1], c0[2] + cy[2]);
    const sc = uSunColor.value as THREE.Color;
    const lit = litShare.length ? litShare[Math.min(litShare.length - 1, Math.max(0, Math.round(minute)))] : 0.4;
    const onGround = Math.sin(THREE.MathUtils.degToRad(Math.max(0, alt))) * lit;
    const sk = uSky.value as THREE.Color;
    (uBounce.value as THREE.Color).setRGB(
      GROUND_ALBEDO[0] * (sk.r + sc.r * onGround), GROUND_ALBEDO[1] * (sk.g + sc.g * onGround), GROUND_ALBEDO[2] * (sk.b + sc.b * onGround));
  };
  const useSky = (ctx: IslandContext) => {
    const shown = ctx.sky.shown;
    if (!shown) return;
    // (the dome as shown, back to linear light on the display: its colours as he sees them. Not the scene-linear light
    // that comes out as them under the tone curve: undone through ACES's shoulder, the pale dawn blue is a blue of
    // red to blue 1 : 12, and a grey rock lit by it came out a saturated blue; as shown it is 1 : 2.2, a clear sky's)
    const lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    dome = (d) => {
      const c = shown(d, 1);
      return [lin(c[0]), lin(c[1]), lin(c[2])];
    };
    skyAtNode = (dir: any) => ctx.sky.at(dir);
    // the share of the slab's ground in sun, minute by minute (light.png)
    const px = cut.light.image.data as Uint8Array;
    const count = new Float32Array(SPAN_MIN + 1);
    let all = 0;
    for (let q = 0; q < px.length; q += 4 * 7) {
      const v = px[q];
      all++;
      if (v < 255) count[Math.min(SPAN_MIN, Math.ceil((v * SPAN_MIN) / 254))]++;
    }
    litShare = [];
    let run = 0;
    for (let m = 0; m <= SPAN_MIN; m++) { run += count[m]; litShare.push(run / Math.max(1, all)); }
    domeAlt = NaN;
    setMinute(minute);
  };
  let skyAtNode: (dir: any) => any = () => uSky;
  const skyAt = (dir: any) => skyAtNode(dir);
  setMinute(COVER_MIN);
  const label = () => {
    const t = 6 * 60 + Math.round(minute);
    return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  };
  const useTown = (t: TownTable) => { town = t; domeAlt = NaN; setMinute(minute); townLight(); };
  return { n, uMinute, uSun, uSunColor, uSky, uBounce, uTime, slabUv, sunlit, ambient, skyAt, useSky, domed: () => !!dome, skyInfo: () => ({ domeScale }), shade, foliage, sunDepth, townAmbient, shadeTown, useTown, houseLit, useHouses, townInfo: () => townLast, oldAmbientInfo: () => ({ c0: (uC0.value as THREE.Color).toArray(), cx: (uCx.value as THREE.Color).toArray(), cy: (uCy.value as THREE.Color).toArray(), cz: (uCz.value as THREE.Color).toArray(), bounce: (uBounce.value as THREE.Color).toArray() }), setMinute, sunDir, label };
}

/** The sun's colour through the morning's air, normalised to red: what is left of sunlight above the air (in sRGB
 *  about 1 : 0.88 : 0.87) after the path through it to the lake (Beer-Lambert at a wavelength for each of sRGB's
 *  primaries, 612, 549 and 464 nm: Rayleigh at the lake's height, ozone at 300 DU, and aerosol of 0.3 at 550 nm
 *  with an Angstrom exponent of 1.3, a hazy spring morning with the mist bank of his frames; the path's length
 *  from the sun's height by Kasten and Young). At 07:03, 10.5 degrees up, that is 1 : 0.64 : 0.29.
 *  Measured against his photographs: his lit slope at dawn has red to green of 1.13 (frame -003), 1.20 (the
 *  phone's -002) and 1.23 (the stack), and the same forest in daylight 0.86 (-006); a leaf of 0.86 under this sun
 *  and the island's sky comes out at 1.18. */
export function sunColour(altDeg: number): [number, number, number] {
  const a = Math.max(0.5, altDeg);
  const m = 1 / (Math.sin(THREE.MathUtils.degToRad(a)) + 0.50572 * Math.pow(a + 6.07995, -1.6364));
  const tau = [0.0592 + 0.261 + 0.036, 0.0922 + 0.3007 + 0.027, 0.1834 + 0.374 + 0.005];
  const top = [1, 0.88, 0.87];
  const t = tau.map((v, i) => top[i] * Math.exp(-v * m));
  return [1, t[1] / t[0], t[2] / t[0]];
}

/** Leaf colours at the end of April, by species: linear albedo in the island's light (the exposure the island
 *  uses). One colour a leaf; the light makes its sun side and its shade (Env.foliage). Measured on his photographs,
 *  not drawn:
 *  - their hue: the forest of 28 April in daylight, frame -006 from above the lake (crowns lit from above under a
 *    near-white light): fresh beech red to green 0.86 (exp of the mean of the logs over the lit half, blurred to the
 *    crowns' size) and blue to green 0.40 on average, 0.32 for the tenth of crowns with least air before them (the
 *    1.5 km of morning air adds blue; a young beech leaf's measured reflectance gives 0.2 to 0.25): taken as 0.24;
 *    spruce darker and bluer (0.76, 0.42), larch paler (0.88, 0.34);
 *  - their value: spruce about 0.4 of beech (the same frame), larch 0.85; the beech's level set so that a crown in
 *    full sun at 07:03 comes out at about 0.8 of white, where the island's tone curve still holds its colour (the
 *    stack's lit slope is brighter and more saturated than any light on a leaf gives through that curve: its grade);
 *  - crown to crown (`SPREAD`): the standard deviations of those logs between crowns in frames -002, -003 and -006
 *    (red to green 0.05 to 0.08, blue to green 0.17 to 0.19, value 0.10 to 0.15, of which the light's facing
 *    takes part), applied as even spreads of the same deviation.
 *  Beech in bud (`bare`): high up the leaves are not out yet at the end of April. Beech unfolds its leaves at about
 *  500 m in the middle of April in a warm spring (April 2025 was one) and about three days later for every 100 m, so
 *  on the 28th it is in full leaf to about 900 m, unfolding to about 1,100 m, and above that still grey twigs and
 *  brown buds (FLUSH, in metres above the lake at 508 m).
 *  Round three (8 October): beech and larch in leaf now take the cover's hue, not -006's. The cover is the bar
 *  (JACKS-BAR, rule 7), and through the island's ACES curve any blue in a lit leaf shows: his lit wall, 251,231,89,
 *  is red to green 1.6 to 2 and next to no blue in the island's light, which -006's leaf (0.86 and 0.24) cannot
 *  reach under any sun. They were 0.1879, 0.2185, 0.0524 and 0.1614, 0.1834, 0.0624; now red to green 0.96 and
 *  1.10, blue to green 0.04 and 0.03, the level about a quarter up (0.30, 0.27, 0.006 was lemon from the orbit).
 *  Spruce and the buds keep -006's. */
export const LEAF = {
  beech: [0.26, 0.27, 0.01],
  bare: [0.0893, 0.085, 0.0723],
  spruce: [0.067, 0.0882, 0.037],
  larch: [0.27, 0.245, 0.008],
  /** the forest floor under a closed stand: litter, moss and the stems */
  floor: [0.05, 0.056, 0.038],
} as const;
/** The meadows' grass at the end of April: linear albedo in the island's light, as LEAF. One colour a blade; the
 *  light makes its sun side and its shade (Env.foliage, as the forest). Measured on his photographs, not drawn:
 *  - `spring`, the hay meadows and lawns of the valley in new growth: the meadows of the Obertraun valley floor in
 *    frame -006 (28 April, daylight, from above the lake; the smooth green ground between the woods and houses,
 *    3,700 px), taken back through the island's tone curve: red to green 0.77, blue to green 0.59 there, against
 *    0.66 for the forest beside them at the same distance; less the same 2.5 km of air (the forest's own blue to
 *    green being about 0.33: LEAF), blue to green 0.30. Its value, 0.15: there a meadow is 1.17 times as bright
 *    as the forest beside it under the same sun (through that much haze, so if anything more), and on the island
 *    a lit meadow comes out 1.2 times the forest beside it (the village's default view at 07:03);
 *  - `lush` (damp or well-manured fields, a deeper green) and `flush` (dandelion in flower: the meadows of the
 *    valleys at 500 to 900 m are yellow with it at the end of April) as spreads either side of it;
 *  - `straw`, last year's grass, flattened by the snow, where the new growth has not come up yet: a buff brown.
 *  Above about 900 m (390 m over the lake) the grass greens about a week later for every 100 m (GREENUP), so at the
 *  end of April it is new green below that, half green at about 1,100 m and still straw above about 1,300 m. */
export const GRASS = {
  spring: [0.1283, 0.1666, 0.05],
  lush: [0.0904, 0.137, 0.0384],
  flush: [0.1731, 0.1822, 0.0401],
  straw: [0.1403, 0.1252, 0.0776],
} as const;
/** The forest as the town sees it across the valley: its crowns, as the island draws them (LEAF's beech and spruce,
 *  about three to one on the slopes in view; the floor between them is hidden at that distance), not the valley's
 *  mean with its floor (groundAlbedo, the bounce from the ground under a surface). */
export const CANOPY_ALBEDO = [0.21, 0.225, 0.017] as const;
/** THE FIT (town-light.ts, light.ts townAmbient): on a roof, the island's even sky and the shaped one, summing to the
 *  lawn's light on a face turned up; on a wall, the shaped sky's gain and the town's own sideways light, from the
 *  church tower's two faces in his photograph at 07:03. */
export const TOWN_FIT = { even: 0.46, shaped: 0.69, wall: 1.4, side: 1.1 } as const;
/** Bare limestone of the wall (linear albedo in the island's light): pale grey, as HIS.rock in shade. */
export const ROCK_ALBEDO = [0.3, 0.31, 0.29] as const;
/** New grass below, straw above, in metres above the lake (508 m); jittered field by field by `jitter`. */
export const GREENUP = { band: [390, 800], jitter: 140 } as const;
/** half-widths of the even spreads, in natural logs: value, red to green, blue to green (sd times 1.73) */
const SPREAD = [0.16, 0.087, 0.21] as const;
/** Beech in full leaf below (metres above the lake, 508 m), in bud above, jittered crown by crown. Larch is a week
 *  ahead of beech. */
const FLUSH = { beech: [380, 720], larch: [520, 880], jitter: 120 } as const;
const fr = (v: number) => v - Math.floor(v);
const sstep = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * The forest's colour by stand (`?forestTone=`; Jack, 9 October, the review of round three: "it might be cool if
 * there was a little bit more color variation in the trees because they all are the same kind of uniform yellow
 * color. We could make them a little bit darker green ... If some of them had a little bit more of a forest green",
 * and "big chunks of sections ... a little bit of color variation might be nice"; docs/ideation/2026-10-09-islands-
 * review-3c.verbatim.md:27-29). A mountain forest is a patchwork of stands, each of one age and make-up: an old
 * beech stand low and sheltered is a week further into leaf and a deeper green than the young beech of the clearings
 * and the upper slopes, which are still the bright yellow-green of a first flush; a stand with fir and spruce through
 * it reads darker still. So a share of the slopes (`share`, by area) takes `DEEP`'s leaves in patches of about a
 * hundred metres (two of the island's noise fields, 120 m and 43 m cells), its edge ragged crown by crown (`ragged`,
 * by the crown's own seed): the light stays as it is, so the morning still gilds the sunlit faces of both.
 * - `stands` (the default): the patches;
 * - `deep`: every beech `DEEP_EVEN` of the way to DEEP, no patches;
 * - `even`: every crown as it was (LEAF alone), to compare.
 */
export type ForestTone = 'stands' | 'deep' | 'even';
export const FOREST_TONE: ForestTone = (() => {
  const v = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('forestTone');
  return v === 'deep' || v === 'even' ? v : 'stands';
})();
/** A stand's deeper leaves (linear albedo, as LEAF; the forest's cards and grown trees warm a broadleaf that is out
 *  by CROWN_TINT, trees.ts, so this is the colour before that): beech a week on, a forest green; the spruce among it
 *  a step deeper. */
export const DEEP = { beech: [0.048, 0.138, 0.03], spruce: [0.054, 0.08, 0.04] } as const;
const STANDS = { cells: [120, 43], weights: [0.65, 0.35], share: 0.4, edge: 0.06, ragged: 0.22 } as const;
const DEEP_EVEN = 0.75;
/** The stand field's value below which a crown is DEEP's, so that `share` of the slopes is (the two fields' sum,
 *  measured over the lattice). */
let STAND_CUT = NaN;
function standCut(): number {
  if (Number.isFinite(STAND_CUT)) return STAND_CUT;
  const vals: number[] = [];
  for (let i = 0; i < 160; i++) for (let j = 0; j < 160; j++) vals.push(standField(i * 37.3 + 3.1, j * 37.3 + 7.7));
  vals.sort((a, b) => a - b);
  return (STAND_CUT = vals[Math.floor(STANDS.share * vals.length)]);
}
const standField = (x: number, z: number) =>
  STANDS.weights[0] * noiseAt(0, x / STANDS.cells[0], z / STANDS.cells[0]) + STANDS.weights[1] * noiseAt(3, x / STANDS.cells[1], z / STANDS.cells[1]);
/** 0..1: how far a crown at world x, z (its seed 0..1 for the ragged edge) takes its stand's deeper leaves. */
export function deepOf(x: number, z: number, seed: number): number {
  if (FOREST_TONE === 'even') return 0;
  if (FOREST_TONE === 'deep') return DEEP_EVEN;
  const f = standField(x, z) + (fr(seed * 9.13 + 0.07) - 0.5) * STANDS.ragged;
  return 1 - sstep(standCut() - STANDS.edge, standCut() + STANDS.edge, f);
}
/** deepOf as nodes (the island's noise texture, the same fields), for the canopy's sheet and the understory. */
function deepNode(xz: any, seed: any, draws?: any) {
  if (FOREST_TONE === 'even') return float(0);
  if (FOREST_TONE === 'deep') return float(DEEP_EVEN);
  const tex = (NOISE ??= noiseTexture());
  // (the ragged edge: crown by crown from the crown's seed; on ground with no crowns of its own, from `draws`, leafNode)
  const ragged = draws ? smoothstep(0.2, 0.8, draws.g) : fract(seed.mul(9.13).add(0.07));
  const f = texture(tex, xz.div(STANDS.cells[0] * 32)).r.mul(STANDS.weights[0])
    .add(texture(tex, xz.div(STANDS.cells[1] * 32)).a.mul(STANDS.weights[1]))
    .add(ragged.sub(0.5).mul(STANDS.ragged));
  return smoothstep(standCut() - STANDS.edge, standCut() + STANDS.edge, f).oneMinus();
}
/** The leaves' mean over the valley moves with the stands (`share` of the beech, about a quarter of the ground), so
 *  the ground's bounce (Env, GROUND_ALBEDO) follows it. */
export function groundAlbedo(): [number, number, number] {
  const base = [0.115, 0.14, 0.05];
  const k = FOREST_TONE === 'even' ? 0 : 0.25 * (FOREST_TONE === 'deep' ? DEEP_EVEN : STANDS.share);
  return [0, 1, 2].map((c) => base[c] + k * (DEEP.beech[c] - LEAF.beech[c])) as [number, number, number];
}

/** Of the conifers, the share that are larch: a tenth on gentle ground, rising to nearly half on the steep rocky
 *  slopes (larch is the pioneer of steep limestone; the pointed trees lit yellow on the rock behind the church in
 *  the stack and in -003 are larch). `up`: the ground's facing, its y. Drawn, as the kinds are: nobody surveyed it. */
const larchShare = (up: number) => 0.1 + 0.36 * sstep(0.8, 0.55, up);

/** A crown's leaf colour (linear albedo) from its kind, its seed (0..1, the survey's per-crown seed as the canopy's
 *  sheet carries it), its height above the lake and the facing of the ground it stands on (its y). The same rule as
 *  `leafNode`, for the cards and the near field. */
export function leafOf(conifer: boolean, seed: number, y: number, up = 1, xz?: readonly [number, number]): [number, number, number] {
  const L = LEAF;
  const out = [0, 0, 0];
  const larch = conifer && fr(seed * 2.03 + 0.41) < larchShare(up);
  const j = (seed - 0.5) * FLUSH.jitter;
  // (its stand: `xz`, where the crown stands; without it, as LEAF has it)
  const d = xz ? deepOf(xz[0], xz[1], seed) : 0;
  for (let c = 0; c < 3; c++) {
    const inLeaf = L.beech[c] + (DEEP.beech[c] - L.beech[c]) * d;
    const beech = L.bare[c] + (inLeaf - L.bare[c]) * (1 - sstep(FLUSH.beech[0], FLUSH.beech[1], y + j));
    const lar = L.bare[c] + (L.larch[c] - L.bare[c]) * (1 - sstep(FLUSH.larch[0], FLUSH.larch[1], y + j));
    out[c] = conifer ? (larch ? lar : L.spruce[c] + (DEEP.spruce[c] - L.spruce[c]) * d) : beech;
  }
  const dv = (fr(seed * 5.31 + 0.17) * 2 - 1) * SPREAD[0];
  const dr = (fr(seed * 3.17 + 0.61) * 2 - 1) * SPREAD[1];
  const db = (fr(seed * 7.73 + 0.29) * 2 - 1) * SPREAD[2];
  const v = Math.exp(dv);
  return [out[0] * v * Math.exp(dr), out[1] * v, out[2] * v * Math.exp(db)];
}

/** `leafOf` as nodes: `beech` 0..1 (the canopy sheet's kind), `seed` 0..1, `y` metres above the lake, `up` the
 *  ground's facing, its y.
 *  `draws`: for a surface with no crowns of its own (the forest's floor, ground.ts), four smooth fields 0..1 (vec4)
 *  that take the place of the crown-by-crown draws. Those are `fract(seed * k)`, an even spread over crowns while the
 *  seed is a crown's own (one value over the crown); a smooth field put through fract is a stack of contour lines,
 *  and the floor between his trees was drawn in rings of yellow and deep green (Jack, November 6, N59: "it looks
 *  kind of like a Van Gogh painting"). With `draws` each is the field itself, evened out (smoothstep 0.2 to 0.8): the
 *  same spreads in soft patches, no lines. */
export function leafNode(beech: any, seed: any, y: any, up: any = float(1), xz?: any, draws?: any) {
  const v3 = (c: readonly number[]) => vec3(c[0], c[1], c[2]);
  const j = seed.sub(0.5).mul(FLUSH.jitter);
  const d = xz ? deepNode(xz, seed, draws) : float(0);
  const u: any = draws ? smoothstep(0.2, 0.8, draws) : null;
  const inLeaf = FOREST_TONE === 'even' || !xz ? v3(LEAF.beech) : mix(v3(LEAF.beech), v3(DEEP.beech), d);
  const spruce = FOREST_TONE === 'even' || !xz ? v3(LEAF.spruce) : mix(v3(LEAF.spruce), v3(DEEP.spruce), d);
  const bee = mix(v3(LEAF.bare), inLeaf, smoothstep(FLUSH.beech[0], FLUSH.beech[1], y.add(j)).oneMinus());
  const lar = mix(v3(LEAF.bare), v3(LEAF.larch), smoothstep(FLUSH.larch[0], FLUSH.larch[1], y.add(j)).oneMinus());
  const larchK = smoothstep(0.55, 0.8, up).oneMinus().mul(0.36).add(0.1);
  const isLarch = u ? smoothstep(u.a.sub(0.04), u.a.add(0.04), larchK) : step(fract(seed.mul(2.03).add(0.41)), larchK);
  const base = mix(mix(spruce, lar, isLarch), bee, beech);
  const dv = (u ? u.r : fract(seed.mul(5.31).add(0.17))).mul(2).sub(1).mul(SPREAD[0]);
  const dr = (u ? u.g : fract(seed.mul(3.17).add(0.61))).mul(2).sub(1).mul(SPREAD[1]);
  const db = (u ? u.b : fract(seed.mul(7.73).add(0.29))).mul(2).sub(1).mul(SPREAD[2]);
  return base.mul(exp(dv)).mul(vec3(exp(dr), 1, exp(db)));
}

/**
 * A leaf material drawn with alpha to coverage on the engine's see-through canvas: the colour replaces what is under
 * it and the alpha is laid over what is there, never past 1. With ordinary blending the partial alpha is written
 * into the canvas (every rim showed the page's dark) and into the mirror's target, where the water then laid the sky
 * under the leaves (hp4-R: the town's trees came back sky-blue in the lake, 4.59% of its pixels; 0.37% with this).
 * The forest's cards (trees.ts) found it first (hp3-A2).
 */
export function coverOver(mat: THREE.Material): void {
  mat.blending = THREE.CustomBlending;
  mat.blendEquation = mat.blendEquationAlpha = THREE.AddEquation;
  mat.blendSrc = THREE.OneFactor;
  mat.blendDst = THREE.ZeroFactor;
  mat.blendSrcAlpha = THREE.OneFactor;
  mat.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
}

/** How much of a pixel a cut-out leaf covers (or a tree cut out of its sheet), for alpha to coverage under MSAA.
 *  `a`: the texture's coverage as its mips have it (the share of the texel the leaves cover, averaged as the mips
 *  shrink); `lod`: log2 of the texels across a pixel. The leaf's edge is cut at `cut` over `w` of the coverage: while
 *  a leaf is a few pixels across, `w` is the coverage's own change across a pixel (crisp, as it was: the alpha
 *  sharpened by its own fwidth). Once it shrinks toward a pixel that cut flipped whole pixels on and off between
 *  frames as the camera drifted (the town's trees and the forest's rims sparkled in orbit), so from `lo` to `hi`
 *  lods `w` is held at least `soft`: the cut becomes a ramp, and a leaf finer than a pixel resolves to a steady
 *  share of the pixel's samples, as a photograph's blur would have it. Not the bare coverage: alpha to coverage
 *  takes the same samples for the same alpha on every card, so stacked rims never add up and the dark under the
 *  stand showed through every crown's edge as an outline; a ramp of `soft` fills a rim within a pixel or so. The
 *  coverage is raised by `gain` for every lod, as before, because the mips thin a far crown. A blend over the lods,
 *  no switch to dither. Discards what covers nothing. (fwidth: this builds its own Fn; call it outside any If.) */
export function leafCoverage(a: any, lod: any, o: { cut?: number; gain?: number; lo?: number; hi?: number; soft?: number; size?: any } = {}) {
  const cut = o.cut ?? 0.4, gain = o.gain ?? 0.3;
  const boosted = a.mul(lod.mul(gain).add(1));
  // (`size`: the lod a card would have square to the camera, if the caller has it: one seen edge-on has a large
  // footprint at any distance, and near the camera must keep its crisp cut)
  const k = smoothstep(o.lo ?? 1.5, o.hi ?? 3.0, o.size ?? lod);
  const w = max(fwidth(boosted), k.mul(o.soft ?? 0.5).max(1e-4));
  // (up close the ramp starts at the cut, as three's own alpha to coverage has it, so a near crown is as dense as
  // it was; far off it is centred on the cut)
  const ramp = clamp(boosted.sub(cut).div(w).add(k.mul(0.5)), 0, 1);
  return Fn(() => {
    const cover = ramp.toVar();
    cover.lessThanEqual(0.004).discard();
    return cover;
  })();
}

export const srgb = (hex: number) => {
  const c = new THREE.Color(hex);
  return vec3(c.r, c.g, c.b);
};
