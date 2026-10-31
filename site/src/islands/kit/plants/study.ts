// The plant kit's study page (/lab/plants/): a small island on the islands engine where one species, or a mix, is
// tuned without its island's cliffs and sea. A plain 200 m square of ground made here in code (a warm soil with a
// little noise, gently rolling), the drawn sky, one sun; a stand of the kit's plants over the middle 120 m, placed
// from records (placeFromRecords) so the record path every island uses is the one exercised; and one plant alone
// at the centre (x 0, z 0) with nothing else within 4 m, so a ladder there shows one plant on bare ground with the
// stand behind it. The engine's capture tools work on it as on any island (window.__island is the engine's own).
//
// THE ADDRESS
//   ?species=<name>          one species of the registry below (default: the first, sagebrush)
//   ?mix=a:0.7,b:0.3         a mix, by share of the stand's plants (the lone plant is the first named)
//   ?cover=<0..1>            how closed the stand is: the crowns' summed area over the ground's (default 0.6;
//                            overlaps count twice, so 0.6 leaves a little more than 40% bare)
//   ?wind=<m/s>,<fromDeg>    the wind (default the kit's: 2.93 m/s from 316); a sheared species stands downwind
//   ?sun=<az>,<el>           the sun's compass bearing and height in degrees (default 225,45: from the south-west,
//                            45 degrees up); ?sun=island: the look's own island's sun (Wyoming's bend, 8 August
//                            2025 16:08 MDT: 46 degrees up from 243; Australia's cover, 17 March 2026: 51 from 342)
//   ?look=wyoming|australia  the light a species' albedos were measured under (default the species' own, below):
//                            wyoming: ACES at exposure 1, a key of 3.6 (0xfffaf0), the fill at 1.25 under the
//                            valley's drawn sky (wyoming/bend.ts, valley.ts VALLEY_STOPS); australia: Khronos neutral
//                            at exposure 1.5, the sun's colour and strength from the air, the sky map of his frames
//                            and its ground bounce (australia/def.ts). Values copied here, not imported, so the page
//                            loads no island's modules.
//   ?look=sand-to-sea        the cape's day (sand-to-sea/def.ts, under its dome): ACES at exposure 0.85, the sun
//                            (1, 0.94, 0.84) at 2.85, the fill at 1.2 (sky 0.8,0.82,0.86, ground 0.62,0.5,0.36), the
//                            dome its sky.png (sun glow 0.5) as the environment at 0.12 with the sand's bounce
//                            (0.2,0.13,0.07) below, air 60 km; ?sun=island: the dunes' minute, 3 April 2025 16:43 GMT
//                            at 30.24 N 5.6 W, 24.9 degrees up from 261.6
//   ?single=<m>              the lone plant's width (default the middle of its species' sizes); ?plant=<i> names a
//                            library plant outright (its index in the library, entries in order)
//   ?roll=<m>                how far the ground rolls up and down (default 0.5; 0 is flat)
//   ?soil=r,g,b              the ground's albedo as sRGB 0..255 (default 116,90,62: a warm dry soil, which comes out
//                            near 140,120,95 under Wyoming's light)
//   ?seed=<n>                the stand's placement (default 811); the library's seed stays the sage's
//   ?minPx= &grassPx= &tris= the kit's cuts and triangle budget (default 1.5, 60, 1,150,000: Wyoming's bend posed)
//   ?tree=<species>          one of the kit's trees alone at the centre, in the lone plant's place (the stand stays
//                            round it for the ground's scale): aleppo, aleppo-scrub (the cape's library, seed 9), fir,
//                            spruce, lodgepole, aspen (a library of four of that species, Wyoming's seed 4127);
//                            Holy Cities' stone-pine, plane, holm-oak, olive, young-olive, box-ball, olive-heap (its library)
//   ?treeH=<m>               its height (default the middle of its species' heights: aleppo 6.25, scrub 2, Wyoming's
//                            conifers 14, aspen 9.5); ?lean=<east>,<north> the crown top's offset from the foot, metres
// The engine's own switches work too (?aa=msaa, ?tier=, ?webgl, ...). window.__plantsStudy.info() says what stands.
//
// THE REGISTRY. A species joins the page with one line in STUDY below (and its import): the species, how many
// library plants to grow of it, and the look its colours were measured under. Wyoming's three keep the sage's
// seeds, so ?species=sagebrush grows the very 44 bushes of Wyoming's library (the first entry of one random stream).
import { MeshStandardNodeMaterial, PerspectiveCamera, Matrix4, Vector2, Vector3, Color } from 'three/webgpu';
import { cameraPosition, float, mix, mx_noise_float, positionWorld, smoothstep, uniform, vec3 } from 'three/tsl';
import { sceneSize } from '../../renderer';
import { sunPosition } from '../../sun';
import type { HeightsMeta, IslandContext, IslandDef, IslandSky } from '../../types';
import { BUNCHGRASS, RABBITBRUSH, SAGEBRUSH, createPlants, leeYaw, placeFromRecords, type LibraryEntry, type LibrarySpec, type PlantRecord, type Plants, type Species } from './index';
import { mulberry32, valueNoise } from './rng';
import { BEARD_HEATH, CUSHION_BUSH, DAISY_BUSH, DEAD_SHRUB, EVERLASTING, MANUKA, POA } from '../../australia/heath/species';
import { ASPEN, FIR, LODGEPOLE, SPRUCE, createTrees, type Placement, type TreeLibrarySpec, type TreeSpecies } from './trees';
import { ALEPPO_PINE, ALEPPO_SCRUB, capeTreeLibrary } from '../../sand-to-sea/cape-trees/species';
import { BOX_BALL, HOLM_OAK, OLIVE, OLIVE_HEAP, PLANE, STONE_PINE, YOUNG_OLIVE, romeTreeLibrary } from '../../holy-cities/plant-species';

export type StudyLook = 'wyoming' | 'australia' | 'sand-to-sea';

export interface StudyEntry {
  species: Species;
  /** library plants grown of it */
  count: number;
  /** each library plant's seed numbers (species.ts LibraryEntry.seeds); absent: the kit's by entry */
  seeds?: readonly [number, number, number];
  role?: LibraryEntry['role'];
  /** the light its colours were measured under: the page opens in it unless ?look= says otherwise */
  look: StudyLook;
}

/** The registry: one line a species. */
export const STUDY: StudyEntry[] = [
  { species: SAGEBRUSH, count: 44, seeds: [7919, 104729, 13], role: 'shrub', look: 'wyoming' },
  { species: RABBITBRUSH, count: 6, seeds: [6007, 7727, 5], role: 'second', look: 'wyoming' },
  { species: BUNCHGRASS, count: 8, seeds: [4513, 9173, 3], role: 'tuft', look: 'wyoming' },
  // Australia's clifftop heath (australia/heath/species.ts), the counts its library grows
  { species: BEARD_HEATH, count: 10, look: 'australia' },
  { species: DAISY_BUSH, count: 7, look: 'australia' },
  { species: MANUKA, count: 7, look: 'australia' },
  { species: DEAD_SHRUB, count: 7, look: 'australia' },
  { species: EVERLASTING, count: 6, look: 'australia' },
  { species: CUSHION_BUSH, count: 5, look: 'australia' },
  { species: POA, count: 8, role: 'tuft', look: 'australia' },
];

/** The slab: 200 m square at 1 m samples; the stand over the middle 120 m; the lone plant's clear ring. */
const SIZE = 200, N = 201, STAND = 60, CLEAR = 4;
/** The library's seed: the sage's, so Wyoming's species grow Wyoming's plants. */
const LIBRARY_SEED = 811;

// ---- the light, copied from the islands (values, not imports)

/** Wyoming's valley under the range (wyoming/valley.ts VALLEY_STOPS: zenith, horizon, the valley's foot, its near
 *  ground, by bearing; sRGB as shown), the bend's dome (bend.ts: `sky: { stops: valleyStops() }`). */
const VALLEY: { bearing: number; foot: number[]; near: number[]; zenith: number[]; horizon: number[] }[] = [
  { bearing: 0, foot: [92, 108, 118], near: [64, 74, 58], zenith: [112, 152, 204], horizon: [170, 194, 218] },
  { bearing: 70, foot: [80, 110, 124], near: [80, 100, 72], zenith: [118, 158, 206], horizon: [174, 199, 222] },
  { bearing: 160, foot: [104, 114, 118], near: [98, 96, 70], zenith: [115, 155, 205], horizon: [174, 197, 220] },
  { bearing: 220, foot: [106, 116, 120], near: [92, 92, 66], zenith: [114, 154, 205], horizon: [172, 195, 218] },
  { bearing: 280, foot: [96, 110, 120], near: [68, 74, 56], zenith: [112, 152, 204], horizon: [166, 190, 214] },
];
const shown = (c: number[]): Color => new Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, 'srgb');

/** Each look's part of the def, and its island's own sun (?sun=island). */
const LOOKS: Record<StudyLook, { def: () => Partial<IslandDef>; sun: { color?: number | Color; intensity?: number }; env?: number; island: { utc: string; lat: number; lon: number } }> = {
  // wyoming/bend.ts: the dome of the valley's stops, the fill at 1.25, the air clear (1e7 m), ACES at exposure 1;
  // the key 0xfffaf0 at the engine's 3.6 (wyoming/sage/palette.ts: the albedos were measured under these)
  wyoming: {
    def: () => ({
      sky: { stops: VALLEY.map((s) => ({ bearing: s.bearing, zenith: shown(s.zenith), horizon: shown(s.horizon), below: shown(s.foot), nadir: shown(s.near) })) } as IslandSky,
      light: { fill: { intensity: 1.25 } },
      air: { visibility: 1e7 },
    }),
    sun: { color: 0xfffaf0, intensity: 3.6 },
    // the bend's instant (bend.ts WORLD_UTC) at the gate (wyoming/data/record.json); the bend is a few km off it
    island: { utc: '2025-08-08T22:08:21Z', lat: 43.7875722222, lon: -110.5403361111 },
  },
  // australia/def.ts: the sky map of his frames, its air (25 km), Khronos neutral at exposure 1.5 with the sky's
  // bounce off his sand; no colour or strength given for the sun, so the engine takes both from the air
  australia: {
    def: () => ({
      sky: { map: '/_islands/_sky/australia.png' },
      air: { visibility: 25000 },
      light: { tone: 'neutral', exposure: 1.5, sky: { ground: 0xad947b, intensity: 1 } },
    }),
    sun: {},
    island: { utc: '2026-03-17T03:21:33Z', lat: -38.66267, lon: 143.09965 },
  },
  // sand-to-sea/def.ts under its dome (its default): the engine's ACES at exposure 0.85; the sun (1, 0.94, 0.84) linear
  // at DAY.sun 2.85; the fill at DAY.fill 1.2, near neutral from above and the sand's warm bounce from below; the dome
  // its sky.png, glow 0.5, as the environment at DAY.env 0.12 (env, set in build), whose lower half is the sand's
  // bounce DAY.bounce given at the dome's own level (so over 0.12); air 60 km. Its island sun is the dunes' minute
  // (DUNES_UTC at the bake's centre, meta.json sun.dunes: 24.93 degrees up from 261.59).
  'sand-to-sea': {
    def: () => ({
      sky: { map: '/_islands/sand-to-sea/sky.png', sunGlow: 0.5 },
      air: { visibility: 60000 },
      light: {
        exposure: 0.85,
        fill: { sky: new Color().setRGB(0.8, 0.82, 0.86), ground: new Color().setRGB(0.62, 0.5, 0.36), intensity: 1.2 },
        sky: { ground: new Color().setRGB(0.2 / 0.12, 0.13 / 0.12, 0.07 / 0.12) },
      },
    }),
    sun: { color: new Color().setRGB(1.0, 0.94, 0.84), intensity: 2.85 },
    env: 0.12,
    island: { utc: '2025-04-03T16:43:00Z', lat: 30.24, lon: -5.6 },
  },
};

// ---- the sun: the engine places it from an instant and a place, so the wanted bearing and height are turned into one

/** A UTC instant and a place where the sun stands at compass bearing `az` and height `el` (degrees). On an equinox
 *  the sun is on the celestial equator, so the latitude follows from (az, el) and the longitude from the hour; a few
 *  Gauss-Newton steps against sun.ts then take up the day's small declination. */
export function placeForSun(az: number, el: number): { utc: string; lat: number; lon: number; error: number } {
  const RAD = Math.PI / 180;
  const utc = '2026-03-20T12:00:00Z';
  const want = [Math.sin(az * RAD) * Math.cos(el * RAD), Math.cos(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD)];
  const at = (lat: number, lon: number): number[] => {
    const s = sunPosition(utc, lat, lon);
    const a = s.azimuth * RAD, h = s.altitude * RAD;
    return [Math.sin(a) * Math.cos(h), Math.cos(a) * Math.cos(h), Math.sin(h)];
  };
  const miss = (v: number[]): number[] => [v[0] - want[0], v[1] - want[1], v[2] - want[2]];
  const norm = (r: number[]): number => Math.hypot(r[0], r[1], r[2]);
  let lat = Math.atan2(-Math.cos(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD)) / RAD;
  let lon = 0, best = Infinity;
  for (let l = -180; l < 180; l += 2) {
    const e = norm(miss(at(lat, l)));
    if (e < best) { best = e; lon = l; }
  }
  for (let k = 0; k < 12; k++) {
    const r = miss(at(lat, lon)), d = 1e-3;
    const ja = miss(at(lat + d, lon)).map((v, i) => (v - r[i]) / d), jo = miss(at(lat, lon + d)).map((v, i) => (v - r[i]) / d);
    // the 2 x 2 normal equations
    const aa = ja[0] * ja[0] + ja[1] * ja[1] + ja[2] * ja[2], ao = ja[0] * jo[0] + ja[1] * jo[1] + ja[2] * jo[2], oo = jo[0] * jo[0] + jo[1] * jo[1] + jo[2] * jo[2];
    const ba = -(ja[0] * r[0] + ja[1] * r[1] + ja[2] * r[2]), bo = -(jo[0] * r[0] + jo[1] * r[1] + jo[2] * r[2]);
    const det = aa * oo - ao * ao;
    if (Math.abs(det) < 1e-12) break;
    lat = Math.max(-89.5, Math.min(89.5, lat + (ba * oo - bo * ao) / det));
    lon = ((lon + (aa * bo - ao * ba) / det + 540) % 360) - 180;
  }
  const error = (2 * Math.asin(Math.min(1, norm(miss(at(lat, lon))) / 2))) / RAD;
  return { utc, lat, lon, error };
}

// ---- the stand

/** The widths a library entry's plants span (types.ts Sizes.width), jitter included. */
function widthRange(E: StudyEntry): [number, number] {
  const w = E.species.sizes.width;
  if (w.law === 'geometric') return [w.from * w.jitter[0], w.from * w.ratio * w.jitter[1]];
  if (w.law === 'step') return [w.from + w.jitter[0], w.from + (E.count - 1) * w.step + w.jitter[1]];
  return [w.from + w.jitter[0], w.from + w.span + w.jitter[1]];
}

/** A record's width: log-uniform over a geometric entry's span (as its library is), uniform over the others'. */
function drawWidth(E: StudyEntry, r: () => number): number {
  const [a, b] = widthRange(E);
  return E.species.sizes.width.law === 'geometric' ? a * (b / a) ** r() : a + (b - a) * r();
}

/** The mean crown area of a record of this entry, m2 (the expectation of pi w^2 / 4 under drawWidth). */
function meanArea(E: StudyEntry): number {
  const [a, b] = widthRange(E);
  const w2 = E.species.sizes.width.law === 'geometric' ? (b * b - a * a) / (2 * Math.log(b / a)) : (a * a + a * b + b * b) / 3;
  return (Math.PI / 4) * w2;
}

/**
 * The stand as records: a jittered square lattice over the middle 120 m whose spacing gives `cover` (the crowns'
 * summed area over the ground's), each place's species drawn by the shares and its width by drawWidth; a sheared
 * species turned downwind (leeYaw) with a little play; nothing within the lone plant's clear ring.
 */
export function standRecords(mixed: { entry: StudyEntry; share: number }[], cover: number, wind: { speed: number; fromDeg: number }, seed: number): PlantRecord[] {
  const r = mulberry32(seed ^ 0x51d7);
  const total = mixed.reduce((s, m) => s + m.share, 0) || 1;
  const area = mixed.reduce((s, m) => s + (m.share / total) * meanArea(m.entry), 0);
  const step = Math.sqrt(area / Math.max(0.01, Math.min(1, cover)));
  const out: PlantRecord[] = [];
  for (let n = -STAND + step / 2; n < STAND; n += step) {
    for (let e = -STAND + step / 2; e < STAND; e += step) {
      const east = e + (r() - 0.5) * step * 0.9, north = n + (r() - 0.5) * step * 0.9;
      let pick = r() * total, m = mixed[0];
      for (const c of mixed) {
        if ((pick -= c.share) <= 0) { m = c; break; }
      }
      const width = drawWidth(m.entry, r);
      const play = (r() - 0.5) * 0.5;
      if (Math.hypot(east, north) < CLEAR + width / 2) continue;
      const rec: PlantRecord = { east, north, species: m.entry.species.name, width };
      if ((m.entry.species.shrub?.shear ?? 0) > 0) rec.yaw = leeYaw(wind.fromDeg, play);
      out.push(rec);
    }
  }
  return out;
}

// ---- the ground: a gentle roll of value noise, made here and handed to the engine as its heights file

function makeHeights(roll: number): { bin: string; meta: HeightsMeta; dispose: () => void } {
  const y = new Float32Array(N * N);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = (i / (N - 1) - 0.5) * SIZE, z = (j / (N - 1) - 0.5) * SIZE;
      // two scales of swell, 70 m and 23 m, the second a third as high
      const v = (valueNoise(x / 70 + 3.1, z / 70 + 7.7, 29) - 0.5) * 2 + (valueNoise(x / 23 + 1.3, z / 23 + 5.2, 31) - 0.5) * 0.66;
      y[j * N + i] = roll * v;
      lo = Math.min(lo, y[j * N + i]);
      hi = Math.max(hi, y[j * N + i]);
    }
  }
  if (!(hi > lo)) { lo = -0.5; hi = 0.5; }
  const u16 = new Uint16Array(N * N);
  for (let k = 0; k < u16.length; k++) u16[k] = Math.round(((y[k] - lo) / (hi - lo)) * 65535);
  // little-endian, as the engine reads it (every machine this runs on is)
  const bin = URL.createObjectURL(new Blob([u16.buffer], { type: 'application/octet-stream' }));
  const meta: HeightsMeta = { width: N, height: N, size_m: [SIZE, SIZE], min_m: lo, max_m: hi, sea_level_m: 0, up_bearing_deg: 0 };
  return { bin, meta, dispose: () => URL.revokeObjectURL(bin) };
}

/** The ground's material: a warm dry soil, its value and a little of its hue drifting at 9 m and 1.3 m, a grain at
 *  0.2 m near the eye (gone by 40 m, where it would only crawl), matte. */
function soilMaterial(rgb: number[]): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  const c = new Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, 'srgb');
  const base = uniform(new Vector3(c.r, c.g, c.b));
  const xz = positionWorld.xz;
  const broad = mx_noise_float(xz.div(9)), fine = mx_noise_float(xz.div(1.3).add(17.3));
  const grain = mx_noise_float(xz.div(0.2).add(41.7)).mul(float(1).sub(smoothstep(15, 40, positionWorld.distance(cameraPosition))));
  const value = float(1).add(broad.mul(0.1)).add(fine.mul(0.06)).add(grain.mul(0.05));
  // where the soil is darker it is a little redder (damper, more humus), where lighter a little greyer (dust)
  const hue = mix(vec3(1.03, 0.99, 0.95), vec3(0.98, 1, 1.03), broad.mul(0.5).add(0.5));
  m.colorNode = base.mul(value).mul(hue);
  m.name = 'plant study soil';
  return m;
}

// ---- the plants' selection off the frame (wyoming/creek.ts driveSage, copied: asked when the camera rests or has
// moved 4 degrees or 5% of its distance, at most every 400 ms; chosen through a lens a quarter wider)

function drivePlants(plants: Plants, camera: PerspectiveCamera): { frame: (dt: number, t: number) => void; stats: () => { selections: number; lastMs: number; worstMs: number } } {
  const WIDE = 1.25, RAD = Math.PI / 180;
  const lens = new PerspectiveCamera();
  const seen = new Matrix4().set(NaN, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  const at = new Vector3(), atC = new Vector3(NaN, NaN, NaN), fwd = new Vector3(), fwdC = new Vector3();
  let fovC = 0, aspC = 0, moved = 0, chosen = -1e9, stale = true, selections = 0, lastMs = 0, worstMs = 0;
  const frame = (dt: number, t: number): void => {
    plants.uniforms.time.value = t;
    const now = performance.now();
    if (!camera.matrixWorld.equals(seen)) {
      seen.copy(camera.matrixWorld);
      moved = now;
      stale = true;
    }
    if (camera.fov !== fovC || camera.aspect !== aspC) stale = true;
    const st = plants.stats();
    if (!st.ready) return;
    const filling = st.pending > 0 || selections === 0;
    let due = filling;
    if (!due && stale) {
      at.setFromMatrixPosition(camera.matrixWorld);
      const e = camera.matrixWorld.elements;
      fwd.set(-e[8], -e[9], -e[10]);
      const far = at.distanceTo(atC) > 0.05 * Math.max(20, at.length()) || fwd.dot(fwdC) < Math.cos(4 * RAD) || camera.fov !== fovC || camera.aspect !== aspC;
      due = now - moved > 160 || (far && now - chosen > 400);
    }
    if (!due) return;
    lens.projectionMatrix.copy(camera.projectionMatrix);
    lens.projectionMatrix.elements[0] /= WIDE;
    lens.projectionMatrix.elements[5] /= WIDE;
    lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();
    lens.matrixAutoUpdate = false;
    lens.matrix.copy(camera.matrixWorld);
    lens.matrixWorld.copy(camera.matrixWorld);
    plants.debug.detail = WIDE;
    const t0 = performance.now();
    plants.update(dt, t, lens);
    lastMs = performance.now() - t0;
    if (!filling && lastMs > worstMs) worstMs = lastMs;
    selections++;
    chosen = now;
    atC.setFromMatrixPosition(camera.matrixWorld);
    const e = camera.matrixWorld.elements;
    fwdC.set(-e[8], -e[9], -e[10]);
    fovC = camera.fov;
    aspC = camera.aspect;
    stale = false;
  };
  return { frame, stats: () => ({ selections, lastMs, worstMs }) };
}

// ---- the tree stand (?tree=)

/** The trees the page can stand alone at the centre (?tree=), each with the library it is grown in: the cape's own
 *  (both sizes of the pine, one stream: the trees the island will have), or four of one of Wyoming's species. */
const wyomingFour = (S: TreeSpecies) => (): TreeLibrarySpec => ({ seed: 4127, entries: [{ species: S, count: 4 }] });
const TREES: Record<string, { species: TreeSpecies; library: () => TreeLibrarySpec }> = {
  aleppo: { species: ALEPPO_PINE, library: () => capeTreeLibrary(9) },
  'aleppo-scrub': { species: ALEPPO_SCRUB, library: () => capeTreeLibrary(9) },
  fir: { species: FIR, library: wyomingFour(FIR) },
  spruce: { species: SPRUCE, library: wyomingFour(SPRUCE) },
  lodgepole: { species: LODGEPOLE, library: wyomingFour(LODGEPOLE) },
  aspen: { species: ASPEN, library: wyomingFour(ASPEN) },
  'stone-pine': { species: STONE_PINE, library: () => romeTreeLibrary() },
  'plane': { species: PLANE, library: () => romeTreeLibrary() },
  'holm-oak': { species: HOLM_OAK, library: () => romeTreeLibrary() },
  'olive': { species: OLIVE, library: () => romeTreeLibrary() },
  'young-olive': { species: YOUNG_OLIVE, library: () => romeTreeLibrary() },
  'box-ball': { species: BOX_BALL, library: () => romeTreeLibrary() },
  'olive-heap': { species: OLIVE_HEAP, library: () => romeTreeLibrary() },
};

// ---- the island

export default function makeStudyDef(search: string = typeof location !== 'undefined' ? location.search : ''): IslandDef {
  const q = new URLSearchParams(search);
  const nums = (k: string): number[] | null => {
    const v = q.get(k);
    if (v === null || v === '') return null;
    const xs = v.split(',').map(Number);
    return xs.every(Number.isFinite) ? xs : null;
  };
  const num = (k: string, d: number): number => nums(k)?.[0] ?? d;
  const named = new Map(STUDY.map((E) => [E.species.name, E]));
  const entryOf = (name: string): StudyEntry => {
    const E = named.get(name);
    if (!E) throw new Error(`plant study: no species '${name}' (the registry has ${[...named.keys()].join(', ')})`);
    return E;
  };

  // what stands: one species, or a mix by share
  const mixArg = q.get('mix');
  const mixed = mixArg
    ? mixArg.split(',').map((part) => {
        const [name, share] = part.split(':');
        return { entry: entryOf(name.trim()), share: share === undefined ? 1 : Math.max(0, Number(share) || 0) };
      })
    : [{ entry: entryOf(q.get('species') ?? STUDY[0].species.name), share: 1 }];
  const lone = mixed[0].entry;
  const lookArg = q.get('look');
  const look: StudyLook = lookArg !== null && lookArg in LOOKS ? (lookArg as StudyLook) : lone.look;
  const L = LOOKS[look];
  const kitWind = nums('wind');
  const wind = { speed: kitWind?.[0] ?? 2.93, fromDeg: kitWind?.[1] ?? 316 };
  const cover = num('cover', 0.6);
  const seed = Math.round(num('seed', 811));

  // the library: each species once, in the order named, with the registry's counts and seeds
  const library: LibrarySpec = {
    seed: LIBRARY_SEED,
    entries: mixed.map(({ entry: E }) => ({ species: E.species, count: E.count, ...(E.seeds ? { seeds: E.seeds } : {}), ...(E.role ? { role: E.role } : {}) })),
  };

  // the records: the stand, and the lone plant at the centre
  const records = standRecords(mixed, cover, wind, seed);
  const [w0, w1] = widthRange(lone);
  const single: PlantRecord = { east: 0, north: 0, species: lone.species.name, width: num('single', Math.sqrt(w0 * w1)) };
  if (q.has('plant')) single.plant = Math.round(num('plant', 0));
  if ((lone.species.shrub?.shear ?? 0) > 0) single.yaw = leeYaw(wind.fromDeg);
  records.push(single);
  // the tree stand (?tree=): one of the kit's trees at the centre, in the lone plant's place
  const treeArg = q.get('tree');
  const stand = treeArg === null ? null : TREES[treeArg];
  if (treeArg !== null && !stand) throw new Error(`plant study: no tree '${treeArg}' (the page has ${Object.keys(TREES).join(', ')})`);
  let treeRecord: Placement | null = null;
  if (stand) {
    records.splice(records.indexOf(single), 1);
    const h = stand.species.sizes.height;
    treeRecord = { east: 0, north: 0, species: stand.species.name, height: num('treeH', h.from + h.span / 2) };
    const lean = nums('lean');
    if (lean && lean.length >= 2) treeRecord.lean = [lean[0], lean[1]];
  }
  const bounds: [number, number, number, number] = [-STAND - 1, -STAND - 1, STAND + 1, STAND + 1];
  const placement = placeFromRecords(records, library, bounds, seed);

  // the sun: the wanted bearing and height as an instant and a place for the engine
  const sunArg = q.get('sun');
  const want = nums('sun') ?? [225, 45];
  const place = sunArg === 'island' ? { ...L.island, error: 0 } : placeForSun(want[0], want[1]);

  const heights = makeHeights(Math.max(0, num('roll', 0.5)));
  const soil = nums('soil') ?? [116, 90, 62];
  const timings: Record<string, number> = {};

  const def: IslandDef = {
    id: 'plants',
    heights: { bin: heights.bin, meta: { ...heights.meta, centre: { lat: place.lat, lon: place.lon } } },
    datum: 0,
    sun: { utc: place.utc, ...L.sun },
    ...L.def(),
    // Wyoming's: its sage's alpha-to-coverage edges hold at 1:1 under SMAA (wyoming/def.ts), and the bar was taken so
    antialias: 'smaa',
    camera: {
      fov: 32,
      azimuth: 30,
      elevation: 16,
      distance: 12,
      target: [0, 0.5, 0],
      minDistance: 1.2,
      maxDistance: 420,
      minElevation: 1,
      maxElevation: 90,
      close: { distance: 40, minElevation: 1 },
      clearance: 0.25,
      driftPeriod: 0,
      near: 0.3,
      far: 6000,
    },
    slab: { headroom: 2.5 },
    groundMaterial: () => soilMaterial(soil),

    build: async (ctx: IslandContext) => {
      ctx.onDispose(heights.dispose);
      const t0 = performance.now();
      // the kit's frame is x east, y up, z south: this island's world (up bearing 0) as it stands
      const d = ctx.sunDirection;
      const p = createPlants({
        library,
        placement,
        heightAt: (east, north) => ctx.heightAt(east, -north),
        bounds,
        wind,
        sun: [d.x, -d.z, d.y],
        minPx: num('minPx', 1.5),
        grassPx: num('grassPx', 60),
        triangles: num('tris', 1_150_000),
        groundShade: true,
      });
      p.object.name = 'plant study stand';
      ctx.world.add(p.object);
      ctx.onDispose(() => {
        ctx.world.remove(p.object);
        p.dispose();
      });
      const dr = drivePlants(p, ctx.camera);
      ctx.onFrame((dt, t) => dr.frame(dt, t));
      // the tree stand: its library grown beside the plants', driven each frame as the bend drives its trees, its
      // ground shade's sun share the bend's (the key against key and fill, at most a half)
      let trees: ReturnType<typeof createTrees> | null = null;
      if (stand && treeRecord) {
        const T = createTrees({ library: stand.library(), heightAt: (east, north) => ctx.heightAt(east, -north), density: () => 0, wind, sun: [d.x, -d.z, d.y], bounds, place: [treeRecord], groundShade: true });
        const key = ctx.sun.color.clone().multiplyScalar(ctx.sun.intensity * Math.max(0.05, d.y));
        const fill = ctx.fill.color.clone().multiplyScalar(ctx.fill.intensity);
        const share = (k: 'r' | 'g' | 'b'): number => Math.min(0.5, key[k] / Math.max(1e-6, key[k] + fill[k]));
        T.uniforms.sunShare.value.set(share('r'), share('g'), share('b'));
        T.uniforms.underCrown.value = 0.78;
        T.object.name = 'plant study tree';
        ctx.world.add(T.object);
        ctx.onDispose(() => {
          ctx.world.remove(T.object);
          T.dispose();
        });
        // the picture's height, not the canvas's: the governor's render scale is the scene pass's alone (renderer.ts)
        const drawn = new Vector2();
        ctx.onFrame((dt, t) => T.update(dt, t, ctx.camera, sceneSize(ctx.renderer, drawn).y));
        trees = T;
      }
      // shown once, whole (types.ts MOUNTING): the library grown, the far level's pictures taken, every near draw
      // shown once so the engine's compile makes its pipelines
      await p.ready;
      timings['library ms'] = Math.round(performance.now() - t0);
      p.prime(ctx.renderer as unknown as Parameters<Plants['prime']>[0]);
      p.forCompile();
      if (trees) {
        // (as the bend holds its trees: dressed, the opening view's cells worked out, every draw shown for the compile)
        await trees.ready;
        ctx.rig.update(0);
        ctx.camera.updateMatrixWorld();
        const px = Math.round(window.innerHeight * Math.min(window.devicePixelRatio || 1, 2));
        for (let i = 0; i < 400; i++) {
          trees.update(0, 0, ctx.camera, px);
          if (trees.stats().pending === 0) break;
          await new Promise((r) => setTimeout(r, 0));
        }
        trees.forCompile();
        timings['tree ms'] = Math.round(performance.now() - t0);
      }
      if (L.env !== undefined) {
        // (the look's environment strength: sand to sea scales its dome's light on everything so, in build)
        ctx.scene.environmentIntensity = L.env;
        ctx.onDispose(() => { ctx.scene.environmentIntensity = 1; });
      }
      timings['build ms'] = Math.round(performance.now() - t0);

      (window as unknown as { __plantsStudy?: unknown }).__plantsStudy = {
        plants: p,
        records,
        info: () => {
          const s = ctx.sunDirection;
          const sunAt = { az: ((Math.atan2(s.x, -s.z) * 180) / Math.PI + 360) % 360, el: (Math.asin(Math.min(1, s.y)) * 180) / Math.PI };
          return {
            look,
            species: mixed.map((m) => `${m.entry.species.name}:${m.share}`),
            library: library.entries.map((E) => `${E.species.name} x${E.count}`),
            records: records.length,
            placed: placement.count,
            cover,
            wind,
            single,
            tree: treeRecord ? { record: treeRecord, stats: trees?.stats() } : null,
            sun: { asked: sunArg === 'island' ? 'island' : want, at: sunAt, utc: place.utc, lat: place.lat, lon: place.lon, solveErrorDeg: place.error, colour: ctx.sun.color.toArray(), intensity: ctx.sun.intensity, fill: ctx.fill.intensity },
            exposure: ctx.exposure,
            ground: { roll: num('roll', 0.5), soil, at0: ctx.heightAt(0, 0) },
            plants: { ...p.stats(), library: undefined, libraryStats: p.stats().library },
            selection: dr.stats(),
            timings,
          };
        },
      };
      ctx.onDispose(() => {
        delete (window as unknown as { __plantsStudy?: unknown }).__plantsStudy;
      });
    },
  };
  return def;
}
