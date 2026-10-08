// The cut faces of High places: what the cut cuts (E5, October 8). A cut face shows what it cuts (ISLANDS.md 9): the
// ground's rind, the loose deposits the map shows and the rock under them, in their colours, lit by the island's sun
// and sky like the ground (light.ts Env), not the engine's earth in level bands.
//
// What a face is made of comes from pipeline/island_high_places_geology.py (geology.png, geology-2.png and
// geology.json beside the cut's heights): GeoSphere Austria's 1:50,000 units (GK50 96 Bad Ischl), its faults, and the
// Dachstein limestone's base off the published section through the town (Profil 8, Mandl 1998), carried along its
// strike, with a drawn 10 degree dip to the east. From the top down:
//   the rind (from the survey: slope and cover): forest soil and roots, turf over loam, scree, the town's made ground
//     and its old walls, the rock's weathered skin, the lake bed's silt;
//   the cover (the map's loose deposits, their thickness drawn): talus, fans, stream gravel, moraine, rockfall, slid
//     ground, the delta, peat, and under the drawn lake bed the lake's laminated fill;
//   the rock (the map's unit under the cover, continued down): the Dachstein limestone in its Lofer cycles (thick pale
//     megalodont banks over thin laminated loferite and a red or green clay parting, about 2.6 m a cycle), cut by
//     joints that stop at beds; where its base rises above the slab's base, the Raibl beds and the Wetterstein
//     dolomite under it; the other units of the Salzberg and the bowl in their own beds.
// Colours: the Dachstein limestone's from his frames of the walls (hallstatt-apr-20250427-006, -007, -008, 27 April
// 2025, daylight; the cliff at the town's south end, 0.5 to 1 km off, rock pixels by tone quartile: pale r/g 1.00
// to 1.05, b/g 0.86 to 0.97; the warmest twentieth, the fresh scars, r/g 1.06 to 1.16, b/g 0.81 to 0.92), set to the
// level of the ground's own rock (ground.ts `stone`) so the face meets the ground at its edge. The others from the
// units' descriptions in the map's legend and the Erläuterungen to sheet 96 (drawn colours, named in SOURCES.md).
//
// Every value along the border is read exactly at the face's own border sample (a row texture by metres round the
// border, the skirt's uv.x), never from the slab's grid by a filtered lookup. Patterns finer than a pixel run to their
// mean (tsl-helpers' filtered steps and pulses); noise is the island's baked lookup (Env.n) and one baked tile of
// clasts made here; no texture repeats at the scales the camera can see: each pattern is laid at two scales turned
// against each other. No If() blocks: every derivative is taken on a continuous value in straight-line code.
import * as THREE from 'three/webgpu';
import { abs, clamp, dot, float, floor, fract, fwidth, hash, int, ivec2, max, min, mix, normalWorld, positionWorld, round, select, smoothstep, step, texture, textureLoad, uniformArray, uv, vec2, vec3 } from 'three/tsl';
import { filteredPulsePeriodic, filteredStep } from '../tsl-helpers';
import { BASE, type Cut } from './cut';
import type { Env } from './light';

/** What the pipeline wrote beside the cut (only the keys read here). */
interface GeologyDoc {
  width: number;
  height: number;
  cell_m: number;
  units: { code: number; key: string; label: string; kind: string }[];
  structure: { north_from_m: number; north_step_m: number; base_m_asl: number[]; east_dip_deg: number; profile_east_m: number; raibl_m: number; lake_level_m_asl: number };
}

export interface Geology {
  doc: GeologyDoc;
  w: number;
  h: number;
  /** RGBA per grid sample (row 0 the far edge): R the unit at the surface, G the rock under the cover, B the cover's
   *  thickness in 0.5 m steps */
  g1: Uint8ClampedArray;
  /** R the rind's kind, G its thickness in 2 cm steps, B metres to the nearest fault in 0.25 m steps */
  g2: Uint8ClampedArray;
  /** The Dachstein limestone's base at a map point, metres above the lake (beds lie parallel to it). */
  base(e: number, n: number): number;
}

const LAKE_ASL = 507.86;
/** Rind kinds (geology-2.png R) and the codes of the units in the table (geology.json `units`). */
export const RIND = { skin: 0, forest: 1, turf: 2, scree: 3, made: 4, silt: 5 } as const;
const RIND_CODE0 = 48; // the rinds' rows in the table
const DACHSTEIN = 20, WETTERSTEIN = 40, RAIBL = 41;
/** The Raibl beds' thickness between the two, metres (the section's thin band; geology.json structure.raibl_m). */
const RAIBL_M = 30;

async function pixels(url: string): Promise<{ data: Uint8ClampedArray; w: number; h: number }> {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' })!;
  g.drawImage(bmp, 0, 0);
  return { data: g.getImageData(0, 0, bmp.width, bmp.height).data, w: bmp.width, h: bmp.height };
}

const GEO = new Map<string, Promise<Geology | null>>();
/** The cut's geology (null if it was never baked: the faces then fall back to plain Dachstein limestone). */
export function loadGeology(cut: Cut): Promise<Geology | null> {
  let g = GEO.get(cut.name);
  if (!g) GEO.set(cut.name, (g = readGeology(cut)));
  return g;
}
async function readGeology(cut: Cut): Promise<Geology | null> {
  try {
    const dir = `${BASE}/${cut.name}`;
    const [doc, a, b] = await Promise.all([
      fetch(`${dir}/geology.json`).then((r) => r.json() as Promise<GeologyDoc>),
      pixels(`${dir}/geology.png`),
      pixels(`${dir}/geology-2.png`),
    ]);
    if (a.w !== cut.w || a.h !== cut.h || b.w !== cut.w || b.h !== cut.h) return null;
    const st = doc.structure;
    const tanE = Math.tan(THREE.MathUtils.degToRad(st.east_dip_deg));
    const base = (e: number, n: number) => {
      const f = (n - st.north_from_m) / st.north_step_m;
      const i = Math.min(st.base_m_asl.length - 2, Math.max(0, Math.floor(f)));
      const t = Math.min(1, Math.max(0, f - i));
      const asl = st.base_m_asl[i] * (1 - t) + st.base_m_asl[i + 1] * t - tanE * (e - st.profile_east_m);
      return asl - st.lake_level_m_asl;
    };
    return { doc, w: a.w, h: a.h, g1: a.data, g2: b.data, base };
  } catch {
    return null;
  }
}

/** Metres the cap planed off the ground on the border samples (0 without a cap): the surface the survey had, from
 *  the bowl's file for `capped` and from the cut's own file under `?cap=`. */
async function planedOff(cut: Cut, cells: Int32Array): Promise<Float32Array> {
  const out = new Float32Array(cells.length);
  if (cut.cap === null) return out;
  const src = cut.name === 'capped' ? 'bowl' : cut.name;
  try {
    const [doc, bin] = await Promise.all([
      fetch(`${BASE}/${src}/heights.json`).then((r) => r.json() as Promise<{ width: number; height: number; min_m: number; max_m: number }>),
      fetch(`${BASE}/${src}/heights.bin`).then((r) => r.arrayBuffer()),
    ]);
    if (doc.width !== cut.w || doc.height !== cut.h) return out;
    const raw = new Uint16Array(bin), k = (doc.max_m - doc.min_m) / 65535;
    for (let q = 0; q < cells.length; q++) out[q] = Math.max(0, doc.min_m + raw[cells[q]] * k - cut.ground[cells[q]]);
  } catch {
    /* no planed depth: the rind shows at the planed edge */
  }
  return out;
}

/**
 * Every border sample in the skirt's order (slab.ts skirtGeometry: the near edge left to right, the right edge near
 * to far, the far edge right to left, the left edge far to near), one a cell, so that uv.x / cell is its index.
 * A float texture of three rows: 0 (read between samples) the ground's height, the rind's thickness, the cover's
 * thickness, metres to a fault; 1 (the nearest sample) the unit at the surface, the rock, the rind's kind;
 * 2 (between samples) the Dachstein limestone's base (metres above the lake), the metres a cap planed off, and the
 * minute the sun first reaches the ground above (smoothed along the border).
 */
async function borderTexture(cut: Cut, geo: Geology | null) {
  const { w, h } = cut;
  const n = 2 * (w - 1) + 2 * (h - 1) + 1;
  const cells = new Int32Array(n);
  let k = 0;
  for (let i = 0; i < w - 1; i++) cells[k++] = (h - 1) * w + i; // near (+z), left to right
  for (let j = h - 1; j > 0; j--) cells[k++] = j * w + (w - 1); // right (+x), near to far
  for (let i = w - 1; i > 0; i--) cells[k++] = i; // far (-z), right to left (row 0)
  for (let j = 0; j < h - 1; j++) cells[k++] = j * w; // left (-x), far to near
  cells[k++] = (h - 1) * w; // back at the start
  const off = await planedOff(cut, cells);
  // the sun's first minute on the ground at the top of each column (light.png: v * 150 / 254 after 06:00; 255 never),
  // smoothed along the border over about 25 m: the arrival raster's cells would light the face in hard-edged columns
  const lit = cut.light.image.data as Uint8Array;
  const raw = new Float32Array(n);
  for (let q = 0; q < n; q++) {
    const v = lit[cells[q] * 4];
    raw[q] = v >= 255 ? 400 : (v * 150) / 254;
  }
  const arrive = new Float32Array(n);
  {
    const sigma = Math.max(1, 25 / (cut.W / (w - 1))), r = Math.ceil(sigma * 2.5);
    const wts: number[] = [];
    for (let k2 = -r; k2 <= r; k2++) wts.push(Math.exp(-(k2 * k2) / (2 * sigma * sigma)));
    for (let q = 0; q < n; q++) {
      let a = 0, b = 0;
      for (let k2 = -r; k2 <= r; k2++) {
        const qq = (((q + k2) % (n - 1)) + (n - 1)) % (n - 1); // round the border: the last sample is the first
        a += raw[qq] * wts[k2 + r];
        b += wts[k2 + r];
      }
      arrive[q] = a / b;
    }
  }
  const px = new Float32Array(n * 3 * 4);
  for (let q = 0; q < n; q++) {
    const c = cells[q];
    const i = c % w, j = Math.floor(c / w);
    const x = (i / (w - 1) - 0.5) * cut.W, z = (j / (h - 1) - 0.5) * cut.D;
    const [e, nn] = cut.toMap(x, z);
    const o0 = q * 4, o1 = (n + q) * 4, o2 = (2 * n + q) * 4;
    px[o0] = cut.ground[c];
    if (geo) {
      px[o0 + 1] = geo.g2[c * 4 + 1] * 0.02;
      px[o0 + 2] = geo.g1[c * 4 + 2] * 0.5;
      px[o0 + 3] = geo.g2[c * 4 + 2] * 0.25;
      px[o1] = geo.g1[c * 4];
      px[o1 + 1] = geo.g1[c * 4 + 1];
      px[o1 + 2] = geo.g2[c * 4];
      px[o2] = geo.base(e, nn);
    } else {
      // never baked: Dachstein limestone under a forest's soil, its base far below
      px[o0 + 1] = 0.6;
      px[o0 + 3] = 64;
      px[o1] = DACHSTEIN;
      px[o1 + 1] = DACHSTEIN;
      px[o1 + 2] = RIND.forest;
      px[o2] = -2000;
    }
    px[o2 + 1] = off[q];
    px[o2 + 2] = arrive[q];
  }
  const t = new THREE.DataTexture(px, n, 3, THREE.RGBAFormat, THREE.FloatType);
  t.colorSpace = THREE.NoColorSpace;
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return { tex: t, n };
}

// ---- the table: one column per code (units 0..45, the rinds from 48), three rows of linear albedo and a parameter --
// row 0: the main colour and the look; row 1: the second colour and the scale (metres: a bed, a lamina, a clast);
// row 2: the accent (a parting, spots, gypsum, roots, mortar) and how much of it.
// Looks: 0 the Dachstein limestone's cycles; 1 massive pale rock in thick banks; 2 thin beds with partings and spots;
// 3 laminated shale; 4 chaotic clay with blocks (Haselgebirge, slid ground); 5 clasts in a matrix; 6 laminated soft
// sediment; 7 soil horizons.
type Row = [number, number, number, number];
const L = (hex: number): [number, number, number] => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
const lin = (r: number, g: number, b: number): [number, number, number] => [r, g, b];
const TABLE: Record<number, [Row, Row, Row]> = {};
const put = (code: number, look: number, a: [number, number, number], scale: number, b: [number, number, number], accent: [number, number, number], amount: number) => {
  TABLE[code] = [[...a, look], [...b, scale], [...accent, amount]];
};
// the Dachstein limestone: pale megalodont banks (member C), the paler laminated loferite (B), the clay parting (A,
// red-brown or green), 2.6 m a cycle; levels at the ground's `stone`, hue from his frames
put(DACHSTEIN, 0, lin(0.47, 0.455, 0.41), 2.6, lin(0.53, 0.515, 0.475), lin(0.3, 0.2, 0.15), 1);
put(WETTERSTEIN, 1, lin(0.55, 0.545, 0.52), 6.0, lin(0.47, 0.465, 0.445), lin(0.36, 0.355, 0.34), 0.6); // sugary, crackled
put(RAIBL, 3, lin(0.16, 0.145, 0.125), 0.12, lin(0.24, 0.215, 0.18), lin(0.3, 0.25, 0.18), 0.4); // dark shale and marl, sandstone
put(21, 2, lin(0.46, 0.29, 0.24), 0.35, lin(0.4, 0.37, 0.35), lin(0.3, 0.16, 0.13), 0.7); // Hallstätter Kalk: red and grey nodular
put(22, 4, lin(0.27, 0.285, 0.255), 1.0, lin(0.4, 0.22, 0.19), lin(0.7, 0.69, 0.66), 0.5); // Haselgebirge: grey-green and red clay, gypsum and salt
put(23, 2, lin(0.31, 0.31, 0.295), 0.3, lin(0.24, 0.24, 0.23), lin(0.17, 0.17, 0.17), 0.8); // Allgäu: Fleckenmergel, grey with dark spots
put(24, 2, lin(0.27, 0.28, 0.27), 0.2, lin(0.2, 0.21, 0.2), lin(0.15, 0.15, 0.15), 0.4); // Allgäu, siliceous
put(25, 3, lin(0.34, 0.22, 0.21), 0.15, lin(0.27, 0.3, 0.26), lin(0.42, 0.38, 0.32), 0.3); // Werfen: violet-red and green-grey shale
put(26, 2, lin(0.3, 0.3, 0.285), 0.25, lin(0.22, 0.22, 0.21), lin(0.2, 0.2, 0.19), 0.2); // Zlambach marl
put(27, 1, lin(0.56, 0.54, 0.49), 8.0, lin(0.5, 0.48, 0.44), lin(0.4, 0.38, 0.35), 0.3); // Plassenkalk
put(28, 5, lin(0.36, 0.24, 0.2), 0.25, lin(0.5, 0.48, 0.43), lin(0.3, 0.2, 0.16), 0.6); // Jurassic breccia of Dachstein limestone
put(29, 2, lin(0.42, 0.24, 0.19), 0.3, lin(0.36, 0.2, 0.17), lin(0.5, 0.42, 0.36), 0.4); // red Jurassic limestones
put(30, 3, lin(0.35, 0.18, 0.15), 0.08, lin(0.22, 0.25, 0.2), lin(0.3, 0.16, 0.13), 0.3); // radiolarite
put(31, 3, lin(0.15, 0.14, 0.13), 0.06, lin(0.2, 0.19, 0.17), lin(0.25, 0.22, 0.18), 0.2); // Reingraben shale
put(32, 2, lin(0.19, 0.19, 0.18), 0.3, lin(0.14, 0.14, 0.135), lin(0.4, 0.4, 0.38), 0.3); // Gutenstein limestone, dark with white veins
put(33, 1, lin(0.24, 0.235, 0.22), 1.0, lin(0.19, 0.185, 0.175), lin(0.35, 0.34, 0.32), 0.4);
put(34, 1, lin(0.52, 0.505, 0.47), 3.0, lin(0.46, 0.45, 0.42), lin(0.38, 0.37, 0.35), 0.3); // Steinalm
put(35, 2, lin(0.35, 0.345, 0.325), 0.25, lin(0.27, 0.265, 0.25), lin(0.2, 0.2, 0.19), 0.4); // Pötschen
put(36, 1, lin(0.42, 0.36, 0.33), 1.5, lin(0.4, 0.4, 0.37), lin(0.3, 0.25, 0.22), 0.4); // Buntdolomit
put(37, 2, lin(0.3, 0.3, 0.285), 0.2, lin(0.23, 0.23, 0.22), lin(0.2, 0.2, 0.19), 0.2);
put(38, 5, lin(0.36, 0.3, 0.24), 0.12, lin(0.5, 0.48, 0.44), lin(0.42, 0.3, 0.24), 0.5); // Gosau conglomerate
put(42, 1, lin(0.45, 0.43, 0.39), 0.8, lin(0.4, 0.385, 0.35), lin(0.33, 0.32, 0.3), 0.5); // Hauptdolomit
put(43, 1, lin(0.54, 0.52, 0.48), 5.0, lin(0.48, 0.46, 0.43), lin(0.4, 0.38, 0.35), 0.3); // Tressenstein
put(44, 2, lin(0.33, 0.33, 0.31), 0.3, lin(0.25, 0.25, 0.24), lin(0.2, 0.2, 0.19), 0.3); // Pedata
put(45, 3, lin(0.3, 0.29, 0.27), 0.2, lin(0.36, 0.33, 0.29), lin(0.25, 0.24, 0.22), 0.2); // Gosau marl
put(39, 2, lin(0.42, 0.41, 0.38), 0.6, lin(0.36, 0.355, 0.33), lin(0.3, 0.3, 0.28), 0.3); // other rock
// the loose deposits: clasts of the walls' limestone in their matrix (scale: the clasts' size, metres)
put(1, 5, lin(0.29, 0.275, 0.25), 0.22, lin(0.5, 0.485, 0.44), lin(0.2, 0.19, 0.17), 0.62); // talus: angular, open-work
put(2, 5, lin(0.3, 0.28, 0.24), 0.14, lin(0.48, 0.465, 0.42), lin(0.22, 0.2, 0.17), 0.5); // fans: crudely bedded
put(3, 5, lin(0.34, 0.32, 0.28), 0.07, lin(0.48, 0.46, 0.42), lin(0.27, 0.25, 0.22), 0.45); // stream gravel: rounded, sandy
put(4, 5, lin(0.25, 0.235, 0.21), 0.09, lin(0.44, 0.43, 0.4), lin(0.2, 0.19, 0.17), 0.3); // till: grey matrix, scattered stones
put(5, 5, lin(0.27, 0.255, 0.23), 0.12, lin(0.46, 0.45, 0.41), lin(0.2, 0.19, 0.17), 0.38);
put(6, 5, lin(0.27, 0.26, 0.235), 0.9, lin(0.5, 0.485, 0.44), lin(0.18, 0.17, 0.155), 0.72); // rockfall: big blocks
put(7, 4, lin(0.26, 0.27, 0.24), 0.6, lin(0.34, 0.25, 0.21), lin(0.48, 0.465, 0.43), 0.35); // slid ground: clay with blocks
put(8, 6, lin(0.36, 0.34, 0.29), 0.12, lin(0.28, 0.27, 0.24), lin(0.45, 0.43, 0.38), 0.4); // delta: sand and gravel in sets
put(9, 6, lin(0.34, 0.32, 0.28), 0.1, lin(0.27, 0.26, 0.23), lin(0.42, 0.4, 0.36), 0.3);
put(10, 6, lin(0.08, 0.06, 0.045), 0.05, lin(0.12, 0.09, 0.06), lin(0.16, 0.13, 0.08), 0.2); // peat
put(11, 6, lin(0.2, 0.21, 0.18), 0.03, lin(0.27, 0.27, 0.235), lin(0.15, 0.155, 0.13), 0.5); // the lake's fill: laminated grey silt and clay
// the rinds
put(RIND_CODE0 + RIND.skin, 5, lin(0.36, 0.35, 0.32), 0.05, lin(0.44, 0.43, 0.39), lin(0.2, 0.2, 0.19), 0.2);
put(RIND_CODE0 + RIND.forest, 7, lin(0.045, 0.036, 0.026), 0.35, lin(0.13, 0.09, 0.055), lin(0.2, 0.15, 0.1), 0.5); // rendzina: black humus, brown below, roots
put(RIND_CODE0 + RIND.turf, 7, lin(0.06, 0.06, 0.03), 0.12, lin(0.17, 0.12, 0.075), lin(0.09, 0.1, 0.04), 0.4); // the sod's mat over loam
put(RIND_CODE0 + RIND.scree, 5, lin(0.33, 0.315, 0.29), 0.09, lin(0.52, 0.5, 0.46), lin(0.25, 0.24, 0.22), 0.7);
put(RIND_CODE0 + RIND.made, 5, lin(0.11, 0.095, 0.08), 0.12, lin(0.42, 0.4, 0.36), lin(0.46, 0.44, 0.39), 0.5); // fill with rubble; old walls (mortar)
put(RIND_CODE0 + RIND.silt, 6, lin(0.17, 0.18, 0.15), 0.02, lin(0.22, 0.225, 0.19), lin(0.14, 0.15, 0.12), 0.4);

// (a uniform array, not a texture: the ground's material, which draws the planed tops with this, is near the 16
// textures a shader stage may sample)
let TABLE_U: any = null;
function tableUniform() {
  if (TABLE_U) return TABLE_U;
  const v: THREE.Vector4[] = [];
  for (let code = 0; code < 64; code++) {
    const rows = TABLE[code] ?? TABLE[39];
    for (let r = 0; r < 3; r++) v.push(new THREE.Vector4(...rows[r]));
  }
  return (TABLE_U = uniformArray(v, 'vec4'));
}

/** One baked tile of clasts (made once for the page): a jittered grid of 22 x 22 cells over 512 texels, nearest
 *  wins, each cell a stone. R the stone's own value, G how far inside it a texel is (0 at its edge, 1 at a cell's
 *  width), B a second value (its shape's lean, a crack), A 255. Laid at two scales turned against each other. */
let CLASTS: THREE.DataTexture | null = null;
function clastTile() {
  if (CLASTS) return CLASTS;
  const size = 512, cells = 22, cs = size / cells;
  let seed = 8150427;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const pts = new Float32Array(cells * cells * 2), val = new Float32Array(cells * cells * 2);
  for (let i = 0; i < cells * cells; i++) {
    pts[i * 2] = 0.1 + 0.8 * rnd();
    pts[i * 2 + 1] = 0.1 + 0.8 * rnd();
    val[i * 2] = rnd();
    val[i * 2 + 1] = rnd();
  }
  const px = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const gy = (y + 0.5) / cs, cy = Math.floor(gy);
    for (let x = 0; x < size; x++) {
      const gx = (x + 0.5) / cs, cx = Math.floor(gx);
      let d1 = 1e9, d2 = 1e9, k = 0;
      for (let dj = -2; dj <= 2; dj++) {
        for (let di = -2; di <= 2; di++) {
          const i = (((cx + di) % cells) + cells) % cells, j = (((cy + dj) % cells) + cells) % cells, q = j * cells + i;
          const dx = cx + di + pts[q * 2] - gx, dy = (cy + dj + pts[q * 2 + 1] - gy) * 1.15;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < d1) { d2 = d1; d1 = d; k = q; } else if (d < d2) d2 = d;
        }
      }
      const o = (y * size + x) * 4;
      px[o] = Math.round(val[k * 2] * 255);
      px[o + 1] = Math.round(Math.min(1, (d2 - d1) * 1.6) * 255);
      px[o + 2] = Math.round(val[k * 2 + 1] * 255);
      px[o + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(px, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return (CLASTS = t);
}

/** The cliff scan's relief of light and dark (Poly Haven cliff_side, CC0; the ground's own close set), divided by its
 *  mean: the colour stays the rock's. Loaded once for the page. */
let RELIEF: Promise<THREE.Texture> | null = null;
export function reliefTexture() {
  return (RELIEF ??= new THREE.TextureLoader().loadAsync('/_islands/_textures/cliff_side/diff.webp').then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }));
}
const RELIEF_MEAN = 0.114;

export interface SectionInputs {
  /** world position of the point (on a face, or on a planed top) */
  p: any;
  /** a coordinate along the section's surface, metres, continuous (the border's uv.x; on a planed top a turned map axis) */
  s: any;
  /** metres below the surface the survey had (so the rind and the cover are where they lay) */
  d: any;
  /** codes: the unit at the surface, the rock, the rind's kind (floats holding integers) */
  surface: any;
  rock: any;
  rindKind: any;
  /** thicknesses, metres: the rind's, the cover's */
  rindT: any;
  coverT: any;
  /** metres to the nearest mapped fault */
  fault: any;
  /** the Dachstein limestone's base here, metres above the lake (world y) */
  base: any;
  /** the section's second axis for its patterns, metres (world y on a face; on a planed top the other map axis) */
  t?: any;
}

/**
 * The section's colour (linear albedo) at a point: rind, cover, rock, from the top down. Shared by the cut faces and,
 * through ground.ts, the planed tops of a capped cut. `relief` is the cliff scan (reliefTexture), or null.
 */
export function sectionAlbedo(env: Env, g: SectionInputs, relief: THREE.Texture | null) {
  const table = tableUniform();
  const clasts = clastTile();
  const rows = (code: any) => {
    const c = int(clamp(code, 0, 63)).mul(3);
    return [table.element(c), table.element(c.add(1)), table.element(c.add(2))];
  };
  const { p, s, d } = g;
  const y = g.t ?? p.y; // the section's second axis, for its patterns (world y on a face)
  const wy = p.y; // metres above the lake, for the beds
  // how many metres a pixel spans here: patterns finer than about a pixel fade to their mean
  const foot = max(max(fwidth(s), fwidth(y)), float(1e-4));
  const nA = env.n(vec2(s.mul(0.31), y.mul(0.37)));
  const nB = env.n(vec2(s.mul(0.047).add(13.1), y.mul(0.06).add(5.3)));
  const blob = env.n(vec2(s.mul(0.9), y.mul(1.3)).add(21.7));
  const blob2 = env.n(vec2(s.mul(0.23).add(4.1), y.mul(0.31).add(2.2)));
  const broad = env.n(vec2(s.mul(0.006).add(1.7), y.mul(0.009)));
  const mid0 = env.n(vec2(s.mul(0.035).add(2.9), y.mul(0.05)));

  // ---- the rind's and the cover's lower edges, uneven (pockets, roots, the rubble's tongues)
  const rindB = g.rindT.mul(nA.r.mul(0.7).add(0.65));
  const coverB = rindB.add(g.coverT.mul(nB.g.mul(0.4).add(0.8)));
  const inRind = float(1).sub(filteredStep(rindB, d, 0.01));
  const inCover = float(1).sub(filteredStep(coverB, d, 0.01)).mul(float(1).sub(inRind));
  const inRock = float(1).sub(inRind).sub(inCover).max(0);

  // ---- clasts: the baked tile at the scale asked, at two scales turned against each other; the nearer stone wins
  const clastAt = (scale: any, seed: number) => {
    const q = vec2(s, y).div(scale);
    const a = texture(clasts, q.mul(0.0454).add(seed * 0.37));
    const b = texture(clasts, vec2(q.x.mul(0.0331).sub(q.y.mul(0.0113)), q.x.mul(0.0113).add(q.y.mul(0.0331))).add(seed * 0.71 + 0.5));
    const pick = smoothstep(-0.05, 0.05, a.g.sub(b.g));
    // (a stone under about two pixels across fades out)
    return { inside: mix(b.g, a.g, pick), value: mix(b.r, a.r, pick), lean: mix(b.b, a.b, pick), seen: float(1).sub(smoothstep(0.25, 0.6, foot.div(scale))) };
  };
  // a layer of clasts in a matrix: `amount` of it stone
  const clastic = (r: any[], c: ReturnType<typeof clastAt>) => {
    const gap = float(1).sub(r[2].w).mul(0.55);
    const stone = smoothstep(gap, gap.add(max(fwidth(c.inside).mul(1.5), float(0.04))), c.inside).mul(c.seen);
    const stoneCol = r[1].xyz.mul(c.value.mul(0.45).add(0.75)).mul(mix(float(1), c.lean.mul(0.25).add(0.82), c.seen));
    const matrix = r[0].xyz.mul(nA.b.mul(0.25).add(0.88)).mul(float(1).sub(smoothstep(gap.sub(0.12), gap, c.inside).mul(c.seen).mul(0.35)));
    const mean = mix(r[0].xyz, r[1].xyz.mul(0.97), r[2].w.mul(0.75));
    return mix(mean, mix(matrix, stoneCol, stone), c.seen);
  };
  // laminated soft sediment: laminae of two colours, in sets that lean (the delta's foresets), filtered
  const laminated = (r: any[]) => {
    const u = y.add(s.mul(nB.r.sub(0.5).mul(0.25))).add(nA.g.mul(0.12));
    const lam = filteredPulsePeriodic(0, r[1].w.mul(0.45), u, r[1].w);
    const sets = filteredPulsePeriodic(0, r[1].w.mul(2.0), u.add(nB.b.mul(3.0)), r[1].w.mul(17.0));
    return mix(mix(r[0].xyz, r[1].xyz, lam), r[2].xyz, sets.mul(r[2].w)).mul(nA.a.mul(0.12).add(0.94));
  };
  // clay with blocks (Haselgebirge, slid ground): grey-green and red clay, white gypsum and salt
  const chaotic = (r: any[]) => {
    const red = smoothstep(0.55, 0.62, blob2.r);
    const gyps = smoothstep(0.66, 0.7, blob.g.mul(0.6).add(blob2.b.mul(0.4))).mul(r[2].w.mul(1.6).min(1));
    return mix(mix(r[0].xyz, r[1].xyz, red), r[2].xyz, gyps).mul(blob.a.mul(0.2).add(0.9));
  };

  // ---- the rind: soil horizons (forest, turf), stones (skin, scree, made ground), or the lake bed's silt
  const rr = rows(g.rindKind.add(RIND_CODE0));
  const rc = clastAt(rr[1].w, 1);
  const rindStones = clastic(rr, rc);
  // soil: the dark top (humus, or the sod's mat), brown below; roots, and stones of the rock in it
  const k = smoothstep(rr[1].w.mul(g.rindT).mul(0.4), rr[1].w.mul(g.rindT).mul(1.6).add(0.02), d.add(nA.b.sub(0.5).mul(0.08)));
  const roots = filteredPulsePeriodic(0, 0.06, s.mul(1.7).add(nA.r.mul(2.4)), 1.0)
    .mul(float(1).sub(smoothstep(g.rindT.mul(0.3), g.rindT.mul(1.1), d))).mul(rr[2].w);
  const soilStone = smoothstep(0.62, 0.7, rc.inside).mul(rc.seen).mul(smoothstep(0.1, 0.6, k)).mul(0.6);
  const rindSoil = mix(mix(mix(rr[0].xyz, rr[1].xyz, k), rr[2].xyz, roots), vec3(0.42, 0.41, 0.38), soilStone);
  const rLook = rr[0].w;
  let rind: any = select(rLook.greaterThan(6.5), rindSoil, select(rLook.greaterThan(5.5), mix(rr[0].xyz, rr[1].xyz, nA.g), rindStones));
  // made ground under the town: old walls in it, limestone rubble laid in courses with pale mortar, in stretches
  const course = filteredPulsePeriodic(0, 0.05, y.add(nA.r.mul(0.04)), 0.34);
  const header = filteredPulsePeriodic(0, 0.06, s.add(floor(y.div(0.34)).mul(0.29)), 0.55);
  const wall = smoothstep(0.55, 0.62, nB.a).mul(float(1).sub(smoothstep(0.08, 0.2, foot)));
  const madeK = float(1).sub(min(abs(g.rindKind.sub(RIND.made)), 1));
  rind = mix(rind, mix(mix(rind, vec3(0.44, 0.43, 0.39), wall.mul(0.85)), rr[2].xyz, max(course, header).mul(wall)), madeK);

  // ---- the cover: stones in a matrix, laminated fill, or clay with blocks
  const cr = rows(g.surface);
  const cLook = cr[0].w;
  const cover = select(cLook.greaterThan(5.5), laminated(cr), select(cLook.greaterThan(4.5), clastic(cr, clastAt(cr[1].w, 2)), chaotic(cr)));

  // ---- the rock: under the Dachstein limestone's base, the Raibl beds and the Wetterstein dolomite
  const below = g.base.sub(wy); // metres under the base (negative: above it)
  const isDach = float(1).sub(min(abs(g.rock.sub(DACHSTEIN)), 1));
  const deepUnit = select(below.greaterThan(RAIBL_M), float(WETTERSTEIN), float(RAIBL));
  const unit = select(isDach.greaterThan(0.5).and(below.greaterThan(0)), deepUnit, g.rock);
  const kr = rows(unit);
  const look = kr[0].w;
  // the beds: parallel to the base, wandering a little (two smooth noises from the island's lookup)
  const warp = broad.a.sub(0.5).mul(3.0).add(nB.a.sub(0.5).mul(0.6));
  const bedY = wy.sub(g.base).add(warp); // metres above the base along the beds
  const thick = kr[1].w;
  const v = bedY.div(thick);
  const vw = fwidth(v);
  const bedSeen = float(1).sub(smoothstep(0.35, 1.2, vw)); // a bed under about two pixels: its own tone fades
  const idx = floor(v);
  const edge = max(vw.mul(1.5), float(0.03));
  const bedTone = mix(hash(idx.add(17)), hash(idx.add(18)), smoothstep(float(1).sub(edge), float(1), fract(v)));
  // the cycle's members (look 0): the clay parting at its foot, the laminated loferite over it, the bank above. A
  // cycle is about 2.6 m: from the orbit (a third to half a metre a pixel) it is six pixels, and drawn there it is
  // pinstripes, so the cycles show only where one spans ten pixels or more; farther off the banks carry the rock.
  const cycK = float(1).sub(smoothstep(0.1, 0.35, vw));
  const partA = filteredPulsePeriodic(0, thick.mul(0.035), bedY, thick).mul(smoothstep(0.35, 0.6, nA.b)); // the clay pinches out
  const partB = filteredPulsePeriodic(thick.mul(0.035), thick.mul(0.22), bedY, thick);
  const lamB = filteredPulsePeriodic(0, 0.02, bedY, 0.06).mul(partB);
  const seam = select(hash(idx.add(91)).greaterThan(0.6), kr[2].xyz, select(hash(idx.add(92)).greaterThan(0.5), vec3(0.2, 0.23, 0.18), kr[0].xyz.mul(0.7)));
  let cyc: any = mix(kr[0].xyz, kr[1].xyz, partB.mul(0.6).mul(cycK)).mul(mix(float(1), bedTone.mul(0.1).add(0.95), cycK));
  cyc = cyc.mul(float(1).sub(lamB.mul(0.12).mul(cycK)));
  cyc = mix(cyc, seam, partA.mul(kr[2].w).mul(cycK));
  // the banks: sets of cycles 10 to 30 m thick (Lofer cycles stack into the walls' thick banks), each its own tone, a
  // recessed parting under each with its shadow; their spacing wanders (the beds' coordinate warped by a smooth noise)
  const bankU = bedY.add(env.n(vec2(bedY.mul(0.011), float(3.7))).r.mul(16.0)).add(nB.r.mul(2.0));
  const bankV = bankU.div(19.0);
  const bankW = fwidth(bankV);
  const bankI = floor(bankV);
  const bankTone = mix(hash(bankI.add(31)), hash(bankI.add(32)), smoothstep(float(1).sub(max(bankW.mul(1.5), float(0.02))), float(1), fract(bankV)));
  const bankGap = filteredPulsePeriodic(0, 0.03, bankV, 1.0).mul(smoothstep(0.45, 0.7, mid0.b.mul(0.7).add(nA.r.mul(0.3))));
  const bankShade = fract(bankV).mul(float(1).sub(smoothstep(0.05, 0.3, bankW))); // a bank darker at its foot, where it is undercut
  cyc = cyc.mul(bankTone.mul(0.14).add(0.93)).mul(float(1).sub(bankGap.mul(0.28))).mul(bankShade.mul(0.05).add(0.975));
  // thin beds with partings and spots or clasts (look 2, and the breccias), laminated shale (3), massive banks (1),
  // each in the same banks as the cycles
  const parting = filteredPulsePeriodic(0, thick.mul(0.18), bedY, thick);
  const spots = smoothstep(0.62, 0.7, blob.r).mul(float(1).sub(smoothstep(0.03, 0.1, foot)));
  const thin = mix(mix(kr[0].xyz, kr[1].xyz, parting), kr[2].xyz, spots.mul(kr[2].w)).mul(mix(float(1), bedTone.mul(0.18).add(0.91), bedSeen))
    .mul(bankTone.mul(0.12).add(0.94));
  const lamCol = mix(kr[0].xyz, kr[1].xyz, filteredPulsePeriodic(0, thick.mul(0.5), bedY.add(nA.g.mul(0.05)), thick)).mul(bankTone.mul(0.12).add(0.94));
  const crackle = smoothstep(0.6, 0.66, texture(clasts, vec2(s, y).mul(0.11)).g.oneMinus()).mul(float(1).sub(smoothstep(0.05, 0.15, foot)));
  const mass = mix(kr[0].xyz, kr[1].xyz, bedTone.mul(bedSeen).mul(0.6)).mul(float(1).sub(crackle.mul(kr[2].w).mul(0.3)))
    .mul(bankTone.mul(0.14).add(0.93)).mul(float(1).sub(bankGap.mul(0.35)));
  let rockCol: any = select(look.lessThan(0.5), cyc, select(look.lessThan(1.5), mass, select(look.lessThan(2.5), thin, select(look.lessThan(3.5), lamCol, select(look.lessThan(4.5), chaotic(kr), thin)))));
  // joints: near-vertical, a few metres apart, stopping at beds (each bed its own offset), seen only near; and the
  // master joints 20 to 40 m apart that run through many banks, each panel between them its own tone (the walls'
  // buttresses in his frames)
  const jointU = s.div(mix(2.4, 5.2, broad.b)).add(hash(idx.add(7)).mul(0.6)).add(nA.g.mul(0.3));
  const joint = filteredPulsePeriodic(0, 0.045, jointU, 1.0).mul(select(hash(idx.add(5)).greaterThan(0.25), float(1), float(0.25))).mul(cycK);
  const masterU = s.div(mix(18.0, 41.0, broad.a)).add(env.n(vec2(y.mul(0.013), s.mul(0.004).add(6.1))).g.mul(1.4)).add(hash(bankI.add(61)).mul(0.22));
  const masterW = fwidth(masterU);
  const master = filteredPulsePeriodic(0, 0.016, masterU, 1.0).mul(smoothstep(0.55, 0.75, env.n(vec2(s.mul(0.03), y.mul(0.03)).add(8.8)).a));
  const panel = mix(hash(floor(masterU).add(51)), hash(floor(masterU).add(52)), smoothstep(float(1).sub(max(masterW.mul(1.5), float(0.02))), float(1), fract(masterU)));
  rockCol = rockCol.mul(float(1).sub(joint.mul(0.35))).mul(float(1).sub(master.mul(0.3))).mul(panel.mul(0.1).add(0.95));
  // weathering: broad tone and a mid one, cream and grey, warm iron-stained scars, the walls' dark water streaks
  // running down from the banks' partings, not the whole wall
  const mid = mid0;
  rockCol = rockCol.mul(broad.r.mul(0.24).add(0.88)).mul(mid.g.mul(0.16).add(0.92));
  rockCol = mix(rockCol, rockCol.mul(vec3(1.05, 1.0, 0.92)), smoothstep(0.4, 0.7, mid.b).mul(0.7));
  rockCol = mix(rockCol, rockCol.mul(vec3(1.1, 0.96, 0.8)), smoothstep(0.68, 0.76, broad.g).mul(0.6));
  const streakN = env.n(vec2(s.mul(0.17), y.mul(0.02).add(9.1)));
  const streak = smoothstep(0.62, 0.82, streakN.b).mul(fract(bankV).oneMinus().mul(0.7).add(0.3)).mul(0.16);
  rockCol = rockCol.mul(float(1).sub(streak));
  const crushed = float(1).sub(smoothstep(1.0, 4.5, g.fault.add(nA.a.mul(1.5))));
  // (the fault's breccia: the same rock crushed, darker and browner, broken in blocks, its edges uneven)
  rockCol = mix(rockCol, rockCol.mul(vec3(0.8, 0.78, 0.74)).mul(blob.a.mul(0.3).add(0.8)), crushed.mul(smoothstep(0.3, 0.6, blob2.g).mul(0.3).add(0.3)));
  // the cliff scan's grain at device pixels, faded where its finest detail would alias
  if (relief) {
    const lum = (q: any) => dot(texture(relief, q).rgb, vec3(0.2126, 0.7152, 0.0722)).div(RELIEF_MEAN);
    const near = float(1).sub(smoothstep(0.012, 0.05, foot));
    const mid = float(1).sub(smoothstep(0.05, 0.25, foot));
    const g1 = lum(vec2(s, y).div(1.83));
    const g2 = lum(vec2(s.mul(0.966).sub(y.mul(0.259)), s.mul(0.259).add(y.mul(0.966))).div(9.7));
    rockCol = rockCol.mul(mix(float(1), g1.clamp(0.4, 1.8), near.mul(0.35))).mul(mix(float(1), g2.clamp(0.5, 1.6), mid.mul(0.4)));
  }

  return { albedo: rind.mul(inRind).add(cover.mul(inCover)).add(rockCol.mul(inRock)), inRind, inCover, inRock, bedY, bankV, bankW, foot };
}

const BORDER = new Map<string, ReturnType<typeof borderTexture>>();

/** The cut faces' material (def.ts `slab.cutMaterial`). */
export async function createCutFaces(cut: Cut, env: Env, ctx: { slab: { baseY: number } }) {
  const [geo, relief] = await Promise.all([loadGeology(cut), reliefTexture().catch(() => null)]);
  // (made once for the page for each cut and cap: a remount reuses it, so nothing is left on the GPU by a remount)
  const key = `${cut.name}:${cut.cap}`;
  let made = BORDER.get(key);
  if (!made) BORDER.set(key, (made = borderTexture(cut, geo)));
  const { tex: border, n } = await made;
  const cell = cut.W / (cut.w - 1);
  const s = uv().x;
  const fi = clamp(s.div(cell), 0, n - 1.001);
  const i0 = floor(fi), t = fi.sub(i0);
  const at = (r: number, o: any) => textureLoad(border, ivec2(int(o), int(r)));
  const lerpRow = (r: number) => mix(at(r, i0), at(r, i0.add(1)), t);
  const r0 = lerpRow(0), r2 = lerpRow(2);
  const r1 = at(1, round(fi));
  const p = positionWorld;
  const top = r0.x;
  const dFace = max(top.sub(p.y), 0.0);
  const d = dFace.add(r2.y);
  const sec = sectionAlbedo(env, { p, s, d, surface: r1.x, rock: r1.y, rindKind: r1.z, rindT: r0.y, coverT: r0.z, fault: r0.w, base: r2.x }, relief);
  // darker toward the base, as the engine's faces are (from the datum down to the base), and a little with depth
  const deep = smoothstep(0, Math.max(1, -ctx.slab.baseY), p.y.negate());
  const albedo = sec.albedo.mul(mix(float(1), float(0.55), deep)).mul(mix(float(1), float(0.82), smoothstep(0.0, 450.0, d)));
  // the banks' ledges: each bank's top stands out a little and catches the sky, its undercut foot is in its own shade
  const face = normalWorld.normalize();
  const ledge = fract(sec.bankV).sub(0.5).mul(float(1).sub(smoothstep(0.05, 0.25, sec.bankW))).mul(sec.inRock).mul(0.22);
  const nrm = face.add(vec3(0, ledge, 0)).normalize();
  // Lit as the ground is (light.ts Env.shade): the sun's colour by the facing where the sun has arrived, the sky and its
  // bounce by how much each faces up. A face takes the sun where the ground above it has it, and lower down later: the
  // shadow's edge of the ridges across the lake comes down the wall at about 0.08 minutes a metre (drawn).
  const arrive = r2.z.add(dFace.mul(0.08));
  const sun = smoothstep(arrive.sub(1.5), arrive.add(3.0), env.uMinute as any).mul(float(1).sub(step(399.0, r2.z)));
  const direct = (env.uSunColor as any).mul(max(dot(nrm, env.uSun as any), 0)).mul(sun);
  const up = clamp(nrm.y.mul(0.5).add(0.5), 0, 1);
  const ao = mix(float(1), float(0.78), smoothstep(0.0, 260.0, dFace));
  const ambient = mix(env.uBounce as any, env.uSky as any, up).mul(ao);
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.name = 'high places cut faces';
  mat.colorNode = albedo.mul(direct.add(ambient));
  // (the engine's own skirt is drawn with the ground; nothing here moves it)
  return mat;
}

/** The cut's geology on its grid as textures (made once for the page): the codes read at the nearest sample, the
 *  thicknesses between samples; and the Dachstein limestone's base by map north. */
const GRID = new Map<string, { n1: THREE.DataTexture; n2: THREE.DataTexture }>();
function gridTextures(cut: Cut, geo: Geology) {
  let t = GRID.get(cut.name);
  if (t) return t;
  const make = (data: Uint8ClampedArray) => {
    const x = new THREE.DataTexture(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), geo.w, geo.h, THREE.RGBAFormat, THREE.UnsignedByteType);
    x.colorSpace = THREE.NoColorSpace;
    x.magFilter = x.minFilter = THREE.NearestFilter;
    x.wrapS = x.wrapT = THREE.ClampToEdgeWrapping;
    x.generateMipmaps = false;
    x.needsUpdate = true;
    return x;
  };
  t = { n1: make(geo.g1), n2: make(geo.g2) };
  GRID.set(cut.name, t);
  return t;
}

/**
 * The planed top of a capped cut as the same section as its faces (ground.ts): the albedo of what lay `d` metres
 * under the surface the survey had, at this point of the slab (positionWorld), from the cut's geology on its grid.
 * Beds are cut by the plane where the structure carries them, so they meet the faces' beds at the slab's edge.
 */
export async function planedSection(cut: Cut, env: Env, d: any) {
  const geo = await loadGeology(cut);
  const relief = null; // (the cliff scan's grain is for the faces; the ground's own sets already sample near the limit)
  const p = positionWorld;
  if (!geo) {
    return sectionAlbedo(env, { p, s: p.x, t: p.z, d, surface: float(DACHSTEIN), rock: float(DACHSTEIN), rindKind: float(RIND.forest), rindT: float(0.6), coverT: float(0), fault: float(64), base: float(-2000) }, relief).albedo;
  }
  const g = gridTextures(cut, geo);
  // a sample's own texel: grid sample i lies at x = (i / (w - 1) - 0.5) W
  const fx = p.x.div(cut.W).add(0.5).mul(cut.w - 1).add(0.5).div(cut.w);
  const fz = p.z.div(cut.D).add(0.5).mul(cut.h - 1).add(0.5).div(cut.h);
  const at = vec2(fx, fz);
  const c1 = round(texture(g.n1, at).mul(255)), c2 = round(texture(g.n2, at).mul(255));
  const t1 = texture(g.n1, at).mul(255), t2 = texture(g.n2, at).mul(255);
  // the base by map north along the section, and the east dip across it (the same as the faces' border texture)
  const st = geo.doc.structure;
  const up = THREE.MathUtils.degToRad(cut.doc.up_bearing_deg);
  const sx = Math.sin(up), sy = Math.cos(up), rx = Math.cos(up), ry = -Math.sin(up);
  const [ce, cn] = cut.doc.centre_map_m;
  const e = p.x.mul(rx).sub(p.z.mul(sx)).add(ce);
  const n = p.x.mul(ry).sub(p.z.mul(sy)).add(cn);
  // (only the stretch of the section the cut spans, as a uniform array)
  const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => cut.toMap((a * cut.W) / 2, (b * cut.D) / 2)[1]);
  const lo = Math.max(0, Math.floor((Math.min(...corners) - st.north_from_m) / st.north_step_m) - 1);
  const hi = Math.min(st.base_m_asl.length - 1, Math.ceil((Math.max(...corners) - st.north_from_m) / st.north_step_m) + 1);
  const span = uniformArray(st.base_m_asl.slice(lo, hi + 1), 'float');
  const fi = clamp(n.sub(st.north_from_m).div(st.north_step_m).sub(lo), 0, hi - lo - 0.001);
  const i0 = floor(fi);
  const f = mix(span.element(int(i0)), span.element(int(i0).add(1)), fi.sub(i0));
  const base = f.sub(e.sub(st.profile_east_m).mul(Math.tan(THREE.MathUtils.degToRad(st.east_dip_deg)))).sub(st.lake_level_m_asl);
  return sectionAlbedo(env, {
    p, s: p.x, t: p.z, d,
    surface: c1.r, rock: c1.g, rindKind: c2.r,
    rindT: t2.g.mul(0.02), coverT: t1.b.mul(0.5), fault: t2.b.mul(0.25), base,
  }, relief).albedo;
}
