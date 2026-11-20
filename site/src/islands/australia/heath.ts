// Australia's green (round two, item 4 of australia-log.md's plan): the clifftop heath, the plants trailing over its
// edge, and the slump of dark shrubs at the cliff's foot. Called from def.ts's build.
//
// What grows where and why: heath/field.ts. How it is drawn, nearest first:
//   within about 26 m   every plant whole: shrubs as shells of leaf sprigs over their dense dark inside (lobes.ts),
//                       tussocks as every blade (tussock.ts);
//   to about 210 m      shrubs as lumpy rounded lobes, tussocks as a few broad blades (to about 115 m);
//   beyond              one sheet over the clifftop carrying every plant as its own rounded mass (canopy.ts).
// Each hands over through a band in which every plant, card and blade changes at its own distance (a dissolve, no
// pixel dither; heath/common.ts), so there is no pop as the camera moves in. The sheet,
// lowered a little, is also every plant's shadow in the island's one shadow map. Drapes over the brink and the slump
// are never canopy. Everything moves in the record's breeze (2.96 m/s from 199 degrees at 2:21 pm: a light breeze),
// and the shrubs are built leaning away from it.
//
// Lab switches: ?heath=0 leaves it all out (the ground's own heath layer only), ?heath=canopy draws only the sheet,
// ?heath=near draws the plants whole at every distance in reach (for looking, not for timing). ?heath=old is today's.
//
// ?heath=kit (round four, heath-kit): the shrubs, cushions and tussocks grown by the plant kit (heath/kit.ts, the
// species in heath/species.ts) from the same field; the mats, the drapes and the slump stay as above.
//
// The closed heath (November 6; heath/field.ts THE CLOSED HEATH): the kit's field with the drifts closed over nine
// tenths of the clifftop, the default. ?heath=half is the field half way between (the drifts' threshold, their
// shrubs, the open's grass and the dead each half way), on the same floor. ?heath=open is the kit on round three's
// drifts, half the clifftop soil between them (as before November 6); ?heath=old keeps round three's field too.
//
// For the cliff's and the stacks' builders: `plantClump(ctx, position, size, kind)` puts a clump on their own
// meshes (a ledge, a stack's top), drawn with the cliff's lobes (never canopy).
import { ClippingGroup, Vector3 } from 'three/webgpu';
import type { IslandContext } from '../types';
import { makeUniforms, releaseNoise } from './heath/common';
import { loadAtlas } from './heath/atlas';
import { buildCanopy } from './heath/canopy';
import { APRON_SHADE, APRON_STRIDE, KIND, hash2, LOBE, PLANT, Records, SLUMP_SITES, TUFT, addShrub, grow, growApron, plantColour, siteToWorld, type Clearing, type Lobes, type SlumpSite } from './heath/field';
import { simpleLobes, sprigLobes } from './heath/lobes';
import { Cells, Watch, gather } from './heath/stream';
import { tuftLayer } from './heath/tussock';
import { mountKit, warmKit, type HeathKit } from './heath/kit';
import { keepOff as lookoutKeepOff } from './lookout';
import { FOREGROUND, shoulderOf } from './cliff/bank';
import { WALLSHAPE_HEIGHTS } from './wallshape';
import { loadSheet, type Sheet } from './heath/sheet';
import sheetUrl from './heath/sheet-shape2.json?url';

export { KIND } from './heath/field';

// (?heath=kit, round four, heath-cost: the kit's library, about a second of growing in its workers, begins as this
// module loads, with the page's script, so it is grown by the time the build asks for it; build() warms it again,
// which does nothing when it is already growing. When the kit is the default this belongs in the island's def.)
/** ?heath= values the kit grows: the closed heath (kit, the default), half closed (half) and round three's drifts (open) */
function isKit(v: string): boolean {
  return v === 'kit' || v === 'half' || v === 'open';
}
if (typeof location !== 'undefined') {
  const q = new URLSearchParams(location.search);
  if (isKit(q.get('heath') ?? 'kit')) warmKit(q);   // the kit is the default (his review 5); ?heath=old the old heath
  // (?wallshape=1: the reshaped sheet's table, heath/sheet.ts, fetched beside the page's script)
  if (WALLSHAPE_HEIGHTS) void loadSheet(sheetUrl);
}

/** THE DETAIL RUNGS (governor.ts): the lobes' near and far distances times these at rung 0, 1 and 2 (build, below),
 *  eased to a new rung over LOBE_EASE_S a unit. */
const LOBE_RUNGS = [1, 1.5, 2];
const LOBE_EASE_S = 1;

/**
 * THE STAND SEEN LOW (round five, builder stand; his review 5: the plants vanished when seen from the clifftop's height). Where the sight line grazes the clifftop, a real heath closes its gaps: each metre of
 * shrubs hides the soil behind it, so of the soil in a gap only exp(-cover x height / tan(graze)) is seen. The drawn
 * field shows every gap. The ground paints what the drawn plants leave out (def.ts, the ground's albedo hook), from
 * this raster: metres of crown over each sample of the heightfield (each plant's crown disc times its height,
 * summed, then blurred over about 2 m), the plants as drawn (the kit's records; the field's for ?heath=old).
 */
const covers = new WeakMap<IslandContext, Float32Array>();
/** The stand's raster for this context, once the heath is built (nx x nz of the heightfield, row 0 at -z), or null. */
export function standCover(ctx: IslandContext): Float32Array | null {
  return covers.get(ctx) ?? null;
}
/**
 * THE GREEN'S FLOOR (?apron=1, round two). Under his back-beach sward the sand does not show between the tussocks:
 * it is thatch, the grass's own dead blades, and in the scrub leaf litter. growApron's plants as drawn, rastered as
 * the stand is (their crown discs, not times their height: the share of the ground they cover, blurred over about
 * 1.5 m), give the ground hook (def.ts THE GREEN'S FLOOR) how much floor and how much of it is litter: the shrubs'
 * share and the shaded plants' share of that cover.
 */
const apronFloors = new WeakMap<IslandContext, { cover: Float32Array; litter: Float32Array }>();
/** The green's floor for this context (nx x nz of the heightfield): the cover, 0 to about 1, and the litter's share
 *  of it, 0 to 1; null without ?apron=1 or before the heath is built. */
export function apronFloor(ctx: IslandContext): { cover: Float32Array; litter: Float32Array } | null {
  return apronFloors.get(ctx) ?? null;
}
function floorOf(hf: NonNullable<IslandContext["heightfield"]>, data: Float32Array, count: number, stride: number): { cover: Float32Array; litter: Float32Array } {
  const all = new Float32Array(count * 4), dark = new Float32Array(count * 4);
  let na = 0, nd = 0;
  for (let k = 0; k < count; k++) {
    const x = data[k * stride], z = data[k * stride + 1], r = data[k * stride + 2] / 2, sp = data[k * stride + 4];
    all.set([x, z, r, 1], 4 * na++);
    // (litter: under the shrubs, lit or shaded, and under shaded grass; the lit grass's floor is thatch)
    if (sp !== 0) dark.set([x, z, r, 1], 4 * nd++);
  }
  const cover = coverRaster(hf, all, na, 0.75);
  const d = coverRaster(hf, dark, nd, 0.75);
  const litter = new Float32Array(cover.length);
  for (let k = 0; k < cover.length; k++) litter[k] = cover[k] > 1e-4 ? Math.min(1, d[k] / cover[k]) : 0;
  return { cover, litter };
}

/**
 * THE GREEN'S DRAWN SHARE (?apron=1, a lab knob from round two's cost). The floor is rastered from every plant grown
 * (apronFloor, above); the kit can be handed only a share of the tussocks inside, by a hash of each one's place, and all
 * the shrubs and the edge's spill. Benched at his spot (November 20, quiet rounds): half the tussocks cost the same as
 * all of them (+0.7 ms serial, +0.5 pipelined over the switch off), and close up the sward thins, so all are drawn.
 * Lab: ?apronDrawn=0..1.
 */
export const APRON_DRAWN = 1;
function drawnShare(a: { data: Float32Array; count: number }, share: number): { data: Float32Array; count: number } {
  if (share >= 1) return a;
  const out = new Float32Array(a.data.length);
  let n = 0;
  for (let k = 0; k < a.count; k++) {
    const o = k * APRON_STRIDE;
    const tuft = a.data[o + 4] % APRON_SHADE === 0, spill = a.data[o + 7] < 0;
    if (tuft && !spill && hash2(Math.round(a.data[o] * 8), Math.round(a.data[o + 1] * 8), 1931) > share) continue;
    out.set(a.data.subarray(o, o + APRON_STRIDE), n * APRON_STRIDE);
    n++;
  }
  return { data: out.subarray(0, n * APRON_STRIDE), count: n };
}

/** plants as [x, z, crown radius, height] runs of four; the blur's box half-width, metres (two passes) */
function coverRaster(hf: NonNullable<IslandContext['heightfield']>, plants: Float32Array, count: number, blurM = 1.25): Float32Array {
  const { nx, nz, width, depth } = hf;
  const sx = (nx - 1) / width, sz = (nz - 1) / depth;
  const cellA = 1 / (sx * sz);
  const a = new Float32Array(nx * nz);
  let i0 = nx, i1 = 0, j0 = nz, j1 = 0;
  for (let k = 0; k < count; k++) {
    const x = plants[k * 4], z = plants[k * 4 + 1], r = plants[k * 4 + 2], h = plants[k * 4 + 3];
    const u = (x + width / 2) * sx, v = (z + depth / 2) * sz;
    const ru = r * sx, rv = r * sz;
    const ia = Math.max(0, Math.ceil(u - ru)), ib = Math.min(nx - 1, Math.floor(u + ru));
    const ja = Math.max(0, Math.ceil(v - rv)), jb = Math.min(nz - 1, Math.floor(v + rv));
    // the crown's area times its height, shared among the samples under its disc (a crown smaller than a sample
    // goes to the nearest one)
    let n = 0;
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) if (((i - u) / ru) ** 2 + ((j - v) / rv) ** 2 <= 1) n++;
    const vol = Math.PI * r * r * h;
    if (n === 0) {
      const i = Math.min(nx - 1, Math.max(0, Math.round(u))), j = Math.min(nz - 1, Math.max(0, Math.round(v)));
      a[j * nx + i] += vol / cellA;
      i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
      continue;
    }
    const each = vol / (n * cellA);
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) if (((i - u) / ru) ** 2 + ((j - v) / rv) ** 2 <= 1) a[j * nx + i] += each;
    i0 = Math.min(i0, ia); i1 = Math.max(i1, ib); j0 = Math.min(j0, ja); j1 = Math.max(j1, jb);
  }
  if (i1 < i0) return a;
  // two passes of a box each way (about a Gaussian of 0.7 of blurM), over the plants' extent and the blur's reach
  const bu = Math.max(1, Math.round(blurM * sx)), bv = Math.max(1, Math.round(blurM * sz));
  i0 = Math.max(0, i0 - 2 * bu); i1 = Math.min(nx - 1, i1 + 2 * bu); j0 = Math.max(0, j0 - 2 * bv); j1 = Math.min(nz - 1, j1 + 2 * bv);
  const line = new Float32Array(Math.max(nx, nz));
  for (let pass = 0; pass < 2; pass++) {
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) line[i] = a[j * nx + i];
      let sum = 0;
      for (let i = i0 - bu; i <= i0 + bu - 1; i++) if (i >= i0 && i <= i1) sum += line[i];
      for (let i = i0; i <= i1; i++) {
        if (i + bu <= i1) sum += line[i + bu];
        if (i - bu - 1 >= i0) sum -= line[i - bu - 1];
        a[j * nx + i] = sum / (2 * bu + 1);
      }
    }
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) line[j] = a[j * nx + i];
      let sum = 0;
      for (let j = j0 - bv; j <= j0 + bv - 1; j++) if (j >= j0 && j <= j1) sum += line[j];
      for (let j = j0; j <= j1; j++) {
        if (j + bv <= j1) sum += line[j + bv];
        if (j - bv - 1 >= j0) sum -= line[j - bv - 1];
        a[j * nx + i] = sum / (2 * bv + 1);
      }
    }
  }
  return a;
}

/** The record's wind at his minute: 2.96 m/s from 199 degrees (Open-Meteo, 17 March 2026, 14:00 local). */
const WIND_FROM = 199;
const WIND_SPEED = 2.96;

type ClumpKind = 'shrub' | 'dark' | 'cushion' | 'mat' | 'tussock' | number;

interface Store {
  /** clumps' lobes: cushions, mats, the slump's dark shrubs (the stacks' tops and ledges, the cliff's ledges and talus) */
  lobes: Records;
  /** the lobes of the 'shrub' clumps, the clifftop's kinds (the cliff's bank over the cap: cliff.ts plants) */
  bank: Records;
  tufts: Records;
  /** every 'shrub' and 'tussock' clump as asked for (x, y, z, size, kind: 0 tussock, else the KIND of shrub drawn), for the kit */
  asked: number[];
  refresh: (() => void) | null;
  seed: number;
}
const stores = new WeakMap<IslandContext, Store>();
function storeOf(ctx: IslandContext): Store {
  let s = stores.get(ctx);
  if (!s) {
    s = { lobes: new Records(LOBE, 256), bank: new Records(LOBE, 256), tufts: new Records(TUFT, 256), asked: [], refresh: null, seed: 911 };
    stores.set(ctx, s);
  }
  return s;
}

/** The unit vector (world x, z) a compass bearing points along on this slab. */
function bearing(ctx: IslandContext, deg: number): [number, number] {
  const up = ctx.def.heights?.meta.up_bearing_deg ?? ctx.def.extent?.upBearingDeg ?? 0;
  const a = ((deg - up) * Math.PI) / 180;
  return [Math.sin(a), -Math.cos(a)];
}

/**
 * A clump of the heath's plants at a world position on someone else's mesh (a cliff ledge, a stack's top). `size` is
 * the clump's radius in metres; `kind` is 'shrub' (a wind-shorn shrub of the clifftop's kinds), 'dark' (the slump's
 * dark green), 'cushion', 'mat' (pigface and bower spinach, flat), 'tussock', or a KIND number. The position is the
 * ground under the clump's middle; the clump is built on that height (it does not read the heightfield), so call it
 * with points on your own surface. Safe to call before or after the heath's own build. Returns the records added.
 */
export function plantClump(ctx: IslandContext, position: [number, number, number] | Vector3, size: number, kind: ClumpKind = 'shrub', ownSeed?: number): number {
  const s = storeOf(ctx);
  const [x, y, z] = position instanceof Vector3 ? [position.x, position.y, position.z] : position;
  // (`ownSeed`: the clump's own, and the store's sequence left where it was, so the clumps asked for after it are the
  // ones they were; cliff.ts's bank under the closed heath, November 6)
  let seed = ownSeed !== undefined ? ownSeed >>> 0 : (s.seed = (s.seed * 1103515245 + 12345) >>> 0);
  const rand = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const [wx, wz] = bearing(ctx, WIND_FROM + 180);
  const windYaw = Math.atan2(wz, wx);
  const flat = () => y;
  const before = s.lobes.count + s.bank.count + s.tufts.count;
  const k = typeof kind === 'number' ? kind : kind === 'dark' ? KIND.SLUMP : kind === 'cushion' ? KIND.CUSHION : kind === 'mat' ? KIND.MAT : kind === 'tussock' ? KIND.TUSSOCK : -1;
  if (k === KIND.TUSSOCK) {
    s.asked.push(x, y, z, size, 0);
    const n = Math.max(1, Math.round((size * size) / 0.12));
    for (let q = 0; q < n; q++) {
      const a = rand() * 6.283;
      const r = q === 0 ? 0 : size * Math.sqrt(rand());
      const h = 0.35 + 0.4 * rand();
      s.tufts.push(x + Math.cos(a) * r, y, z + Math.sin(a) * r, rand() * 6.283 + 8 * Math.floor(rand() * 4), h, h * 0.7, 0.12, plantColour(KIND.TUSSOCK, rand() * 0.6, rand() * 2 - 1));
    }
  } else if (k === KIND.CUSHION) {
    const rv = size * 0.75;
    s.lobes.push(x, y + rv * 0.1, z, rand() * 6.283 + 8 * KIND.CUSHION, size, size * 0.95, rv, plantColour(KIND.CUSHION, rand(), rand() * 2 - 1));
  } else if (k === KIND.MAT) {
    const n = 1 + Math.floor(rand() * 2.5);
    for (let q = 0; q < n; q++) {
      const rv = 0.08 + 0.08 * rand();
      s.lobes.push(x + (rand() - 0.5) * size, y - rv * 0.25, z + (rand() - 0.5) * size, rand() * 6.283 + 8 * KIND.MAT, size * 0.8, size * 0.6, rv, plantColour(KIND.MAT, rand(), rand() * 2 - 1));
    }
  } else {
    const kk = k >= 0 ? k : [KIND.OLEARIA, KIND.RHAGODIA, KIND.ALYXIA, KIND.LEUCOPOGON][Math.floor(rand() * 4)];
    // (a 'shrub': the clifftop's kinds, the bank's (cliff.ts); 'dark', the slump's, stays a lobe clump)
    if (k < 0) s.asked.push(x, y, z, size, kk);
    addShrub(k < 0 ? s.bank : s.lobes, x, z, size, size * (0.6 + 0.4 * rand()), kk, windYaw, flat, rand);
  }
  s.refresh?.();
  return s.lobes.count + s.bank.count + s.tufts.count - before;
}

export async function build(ctx: IslandContext): Promise<void> {
  const asked = ctx.query.get('heath') ?? 'kit';   // the kit by default (his review 5, October 9); ?heath=old the old heath
  // (?heath=open: the kit on round three's drifts; ?heath=half the field half way between, with the closed heath's
  // floor; the closed heath otherwise, heath/field.ts)
  const closed = asked === 'open' || asked === 'old' ? 0 : asked === 'half' ? 0.5 : 1;
  const mode = isKit(asked) ? 'kit' : asked;
  if (!ctx.heightfield || mode === '0') return;
  // (kit: its library begins growing in its workers now, beside the field's long task below; the yield lets the
  // workers start, which they cannot while the main thread is held)
  if (mode === 'kit') {
    warmKit(ctx.query);
    await new Promise((r) => setTimeout(r, 0));
  }
  const hf = ctx.heightfield;
  const t0 = performance.now();
  let coverMs = 0;
  // the leaves' maps load (and decode off the main thread) while the field grows
  const atlasP = loadAtlas();
  const windTo = bearing(ctx, WIND_FROM + 180);
  // where he stood: nothing tall within 2.5 m, and only grass in front of him to the brink (his cover's foreground
  // is a tuft of grass and a green mat)
  const clearings: Clearing[] = [];
  const door = ctx.def.descent;
  if (door) {
    const [px, , pz] = door.position;
    const fx = door.target[0] - px;
    const fz = door.target[2] - pz;
    const fl = Math.hypot(fx, fz) || 1;
    clearings.push({ x: px, z: pz, radius: 2.5, facing: [fx / fl, fz / fl], reach: 16, half: 0.55 });
  }
  const meta = ctx.def.heights?.meta;
  const sites: SlumpSite[] = meta?.centre
    ? SLUMP_SITES.map((s) => {
        const [x, z] = siteToWorld(meta.centre!, meta.up_bearing_deg ?? 0, s.lat, s.lon);
        return { x, z, radius: s.radius };
      })
    : [];
  // (and nothing on the lookout's boardwalk, its steps or the clifftop's paths: lookout.ts)
  const keepOff = lookoutKeepOff(ctx);
  // (November 6, the shoulder: cliff/bank.ts; heath/field.ts THE LIP) the closed heath runs to the brink, closing
  // toward it, unless ?shoulder=open
  const lip = closed > 0 && shoulderOf(ctx.query) !== 'open' ? 1 : 0;
  // (and his frame's lower left, where the lip's closer heath stood into the corner of his cover: grass; cliff/bank.ts)
  if (lip && ctx.query.get('cut') !== 'near') clearings.push(FOREGROUND);
  const plants = grow(hf, { to: windTo, speed: WIND_SPEED }, ctx.water?.level ?? 0, clearings, sites, keepOff, closed, lip);
  // (?wallshape=1, heath/sheet.ts: the alcove's thicket grown on the reshaped sheet, the lobes its rock covers left
  // out, and the bank's heath run down to the cap; ?thicket=0 keeps the slump as it was, for comparing)
  const sheet: Sheet | null = WALLSHAPE_HEIGHTS ? await loadSheet(sheetUrl) : null;
  const thicketOn = !!sheet && ctx.query.get('thicket') !== '0';
  const thicket = new Records(LOBE, 4096);
  if (sheet && thicketOn) {
    let seed = 20261120;
    const rnd = (): number => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    // (each lobe's top marched toward the sun over the ground, as growApron's plants: in the cliff's shade it takes the
    // shade's albedo, in the sun the sun's; sheet.ts THICKET_RGB)
    const sd = ctx.sunDirection, sl = Math.hypot(sd.x, sd.y, sd.z) || 1;
    const sx = sd.x / sl, sy = sd.y / sl, sz = sd.z / sl;
    const shade = (x: number, y: number, z: number): boolean => {
      if (sy <= 0.01) return true;
      for (let t = 0.6; t < 400; t += Math.max(0.5, t * 0.012)) {
        const py = y + sy * t, h = hf.heightAt(x + sx * t, z + sz * t);
        if (Number.isFinite(h) && h > py) return true;
        if (py > 80) return false;
      }
      return false;
    };
    sheet.thicket(thicket, rnd, keepOff, ctx.query.get('thicketSun') === '0' ? undefined : shade);
  }
  /** (?wallshape=1) a slump lobe the sheet's rock covers, or (with the thicket) one in the thicket's mouth */
  const shapeDrop = (d: Float32Array, k: number): boolean => {
    if (!sheet || Math.floor(d[k + 3] / 8) !== KIND.SLUMP) return false;
    return sheet.buried(d[k], d[k + 1], d[k + 2], d[k + 6]) || (thicketOn && sheet.inMouth(d[k], d[k + 1], d[k + 2]));
  };
  const dropShape = (src: Float32Array, count: number): Float32Array => {
    if (!sheet) return src.subarray(0, count * LOBE);
    const out = new Float32Array(count * LOBE);
    let n = 0;
    for (let i = 0; i < count; i++) {
      if (shapeDrop(src, i * LOBE)) continue;
      out.set(src.subarray(i * LOBE, i * LOBE + LOBE), n * LOBE);
      n++;
    }
    return out.subarray(0, n * LOBE);
  };
  const kitMode = mode === 'kit';
  const U = makeUniforms(windTo, WIND_SPEED);
  const sunNow = () => {
    U.sunDir.value.copy(ctx.sunDirection).normalize();
    U.sunLight.value.set(ctx.sun.color.r, ctx.sun.color.g, ctx.sun.color.b).multiplyScalar(ctx.sun.intensity);
  };
  sunNow();
  const glowQ = Number(ctx.query.get('heathGlow'));
  if (ctx.query.has('heathGlow') && Number.isFinite(glowQ)) U.glow.value = glowQ;
  const t1 = performance.now();
  const canopy = buildCanopy(ctx, plants, U, windTo);
  const t2 = performance.now();

  const group = new ClippingGroup();
  group.name = 'australia heath';
  group.clippingPlanes = ctx.cutPlanes;
  ctx.world.add(group);
  ctx.onDispose(() => releaseNoise());
  if (!kitMode) group.add(canopy.shadow);
  if (mode !== 'near' && !kitMode) group.add(canopy.mesh);

  // (kit: the kit grows the shrubs, cushions and tussocks; today's lobes keep only the mats)
  let kit: HeathKit | null = null;
  let apron: ReturnType<typeof growApron> | null = null;
  let heathLobes: Lobes = plants.heath;
  let tuftRecords: Lobes = plants.tufts;
  // (round five, edge: the cliff's bank, its shrub and tussock clumps asked for before now (cliff.ts builds first),
  // grown by the kit as the clifftop's plants are (heath/kit.ts, the bank); their lobes and tufts are not drawn. A
  // clump asked for later is drawn with the cliff's lobes as before. Lab: ?bank=lobes keeps the old lobes.)
  const store0 = storeOf(ctx);
  const bankByKit = kitMode && ctx.query.get('bank') !== 'lobes';
  const bankTaken = { lobes: bankByKit ? store0.bank.count : 0, tufts: bankByKit ? store0.tufts.count : 0 };
  if (kitMode) {
    const up = ctx.def.heights?.meta.up_bearing_deg ?? ctx.def.extent?.upBearingDeg ?? 0;
    // (?apron=1, November 19: the back-beach scrub in his cover's lower right, heath/field.ts growApron; off by
    // default until Jack has picked)
    apron = ctx.query.get('apron') === '1' ? growApron(plants.ground, ctx.water?.level ?? 0, keepOff, { keep: ctx.query.has('apronKeep') ? Number(ctx.query.get('apronKeep')) : undefined, sun: (({ x, y, z }) => { const n = Math.hypot(x, y, z) || 1; return [x / n, y / n, z / n] as [number, number, number]; })(ctx.sunDirection) }) : null;
    kit = mountKit(ctx, plants, group, { windFrom: WIND_FROM, windSpeed: WIND_SPEED, upDeg: up, keepOff, closed }, bankByKit ? { asked: store0.asked.slice(), capAt: sheet ? (x, z) => sheet.capAt(x, z) : undefined } : undefined, apron && drawnShare(apron, ctx.query.has('apronDrawn') ? Math.min(1, Math.max(0, Number(ctx.query.get('apronDrawn')) || 0)) : APRON_DRAWN));
    if (apron) apronFloors.set(ctx, floorOf(ctx.heightfield!, apron.data, apron.count, APRON_STRIDE));
    const H = plants.heath, keep: number[] = [];
    for (let i = 0; i < H.count; i++) if (Math.floor(H.data[i * LOBE + 3] / 8) === KIND.MAT) keep.push(i);
    const data = new Float32Array(keep.length * LOBE);
    keep.forEach((i, k) => data.set(H.data.subarray(i * LOBE, i * LOBE + LOBE), k * LOBE));
    heathLobes = { data, count: keep.length };
    tuftRecords = { data: new Float32Array(0), count: 0 };
  }

  // the stand seen low: the plants as drawn, crown by crown (the kit's records, or the field's shrubs and tussocks)
  {
    const tc = performance.now();
    let runs: Float32Array, n = 0;
    if (kit) {
      const R = kit.records;
      runs = new Float32Array(R.length * 4);
      for (const r of R) runs.set([r.east, -r.north, r.width / 2, r.height ?? r.width * 0.6], 4 * n++);
    } else {
      const S = plants.shrubs, T = plants.tufts;
      runs = new Float32Array((S.count + T.count) * 4);
      for (let i = 0; i < S.count; i++) runs.set([S.data[i * PLANT], S.data[i * PLANT + 1], S.data[i * PLANT + 2], S.data[i * PLANT + 3]], 4 * n++);
      for (let i = 0; i < T.count; i++) runs.set([T.data[i * TUFT], T.data[i * TUFT + 2], T.data[i * TUFT + 5], T.data[i * TUFT + 4]], 4 * n++);
    }
    // (the clifftop's heath only: tussocks below the brink stand on sand or rock, not over the heath's soil)
    const cover = coverRaster(hf, runs, n);
    const top = plants.ground.top;
    if (top.length === cover.length) for (let k = 0; k < cover.length; k++) if (!top[k]) cover[k] = 0;
    covers.set(ctx, cover);
    coverMs = performance.now() - tc;
  }

  // the clifftop's plants, streamed by cell
  const bounds = plants.ground.bounds;
  const matCells = new Cells(heathLobes, LOBE, 12, bounds);
  const noCells = new Cells({ data: new Float32Array(0), count: 0 }, LOBE, 12, bounds);
  let heathCells = matCells;
  const tuftCells = new Cells(tuftRecords, TUFT, 12, bounds);
  const atlas = await atlasP;
  ctx.onDispose(() => atlas.dispose());
  // the clifftop's plants take the sun's shade from the canopy's own bake (canopy.ts), not from the shadow map
  const lit = canopy.sunLit;
  const heathSimple = simpleLobes(U, atlas, 8192, mode !== 'near', 'australia heath lobes', false, lit);
  const heathSprigs = sprigLobes(U, atlas, 2048, 'australia heath sprigs', false, lit);
  const tuftLite = tuftLayer(U, 8192, true, 'australia heath tussocks (few blades)', false, lit);
  const tuftFull = tuftLayer(U, 2048, false, 'australia heath tussocks', false, lit);
  // the cliff's: drapes, the slump and its curtain, and anyone's clumps: simple at every distance, sprigs near
  // (these take the island's shadow: the slump stands in the cliff's shade at his minute)
  const cliffSimple = simpleLobes(U, atlas, 1024, false, 'australia heath cliff lobes', true);
  const cliffSprigs = sprigLobes(U, atlas, 1024, 'australia heath cliff sprigs', true);
  const cliffTuftLite = tuftLayer(U, 256, true, 'australia heath cliff tussocks (few blades)', true);
  const cliffTuftFull = tuftLayer(U, 256, false, 'australia heath cliff tussocks', true);
  for (const mesh of [heathSimple, heathSprigs, cliffSimple, cliffSprigs].flatMap((l) => l.meshes).concat([tuftLite, tuftFull, cliffTuftLite, cliffTuftFull].map((l) => l.mesh))) {
    mesh.renderOrder = ctx.order.ground;
    group.add(mesh);
  }
  // (lab: ?heathOff=cores,clusters,sprigs,lite,tufts,canopy,cliff hides those draws, for finding what costs what)
  const off = new Set((ctx.query.get('heathOff') ?? '').split(',').filter(Boolean));
  const hide = (meshes: { visible: boolean; onBeforeRender?: unknown }[], key: string) => {
    if (!off.has(key)) return;
    for (const m of meshes) Object.defineProperty(m, 'visible', { get: () => false, set: () => {} });
  };
  hide([heathSimple.meshes[0]], 'cores');
  hide([heathSimple.meshes[1]], 'clusters');
  hide(heathSprigs.meshes, 'sprigs');
  hide([tuftLite.mesh], 'lite');
  hide([tuftFull.mesh], 'tufts');
  hide([canopy.mesh], 'canopy');
  hide([...cliffSimple.meshes, ...cliffSprigs.meshes, cliffTuftLite.mesh, cliffTuftFull.mesh], 'cliff');
  // the layers hidden until they hold instances are drawn once in the reveal's compile (the manual, MOUNTING), so
  // their pipelines and the canopy's 13.6 MB height texture go up at load, not in the first flight
  ctx.forCompile(() => {
    const hid = group.children.filter((m) => !m.visible);
    for (const m of hid) m.visible = true;
    return () => {
      for (const m of hid) m.visible = false;
    };
  });
  const store = storeOf(ctx);
  // (lab, round five edge: ?edgeOff=drapes,slump,clumps,bank,banktufts,mats,kit leaves those out, and
  // __heath.off('...') does it live, for finding what draws the brink: drapes the mats hung over the brink, slump the
  // thicket at the foot and its curtain, clumps the cushions, mats and dark shrubs others plant (stacks, the cliff's
  // ledges and talus), bank the shrub clumps over the cliff's bank (cliff.ts), banktufts its tussocks, mats the
  // clifftop's mats, kit the kit's plants)
  let edgeOff = new Set((ctx.query.get('edgeOff') ?? '').split(',').filter(Boolean));
  const keepLobes = (src: Float32Array, count: number, drop: (kind: number) => boolean): Float32Array => {
    const out = new Float32Array(count * LOBE);
    let n = 0;
    for (let i = 0; i < count; i++) {
      if (drop(Math.floor(src[i * LOBE + 3] / 8)) || shapeDrop(src, i * LOBE)) continue;
      out.set(src.subarray(i * LOBE, i * LOBE + LOBE), n * LOBE);
      n++;
    }
    return out.subarray(0, n * LOBE);
  };
  let cliffCells: Cells;
  let cliffTuftCells: Cells;
  const refresh = () => {
    const parts = [
      keepLobes(plants.edge.data, plants.edge.count, (k) => (k === KIND.MAT && edgeOff.has('drapes')) || (k === KIND.SLUMP && edgeOff.has('slump'))),
      edgeOff.has('slump') ? new Float32Array(0) : dropShape(plants.slump.data, plants.slump.count),
      edgeOff.has('slump') ? new Float32Array(0) : thicket.data.subarray(0, thicket.count * LOBE),
      edgeOff.has('clumps') ? new Float32Array(0) : dropShape(store.lobes.data, store.lobes.count),
      edgeOff.has('bank') ? new Float32Array(0) : store.bank.data.subarray(bankTaken.lobes * LOBE, store.bank.count * LOBE),
    ];
    const all = new Float32Array(parts.reduce((a, p) => a + p.length, 0));
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    const lobes: Lobes = { data: all, count: all.length / LOBE };
    cliffSimple.grow(lobes.count + 16);
    cliffSimple.data.set(all);
    cliffSimple.set(lobes.count);
    const slab: [number, number, number, number] = [-hf.width / 2, -hf.depth / 2, hf.width / 2, hf.depth / 2];
    cliffCells = new Cells(lobes, LOBE, 12, slab);
    const t0 = bankTaken.tufts, tn = edgeOff.has('banktufts') ? t0 : store.tufts.count;
    const tl: Lobes = { data: store.tufts.data.subarray(t0 * TUFT, tn * TUFT), count: tn - t0 };
    cliffTuftLite.grow(tl.count + 16);
    cliffTuftLite.data.set(tl.data);
    cliffTuftLite.set(tl.count);
    cliffTuftCells = new Cells(tl, TUFT, 12, slab);
    heathCells = edgeOff.has('mats') ? noCells : matCells;
    if (kit) kit.plants.object.visible = !edgeOff.has('kit');
    watch.force = true;
    ctx.requestFrame();
  };
  const watch = new Watch();
  refresh();
  store.refresh = refresh;
  ctx.onDispose(() => {
    store.refresh = null;
    stores.delete(ctx);
  });

  const eye = new Vector3();
  let gathered = { simple: 0, sprigs: 0, lite: 0, full: 0, cliffSprigs: 0, cliffFull: 0 };
  const big = 1e6;
  // MAX DETAIL (detail.ts): the plants whole within ?heath=near's 400 m and every one drawn as far as the slab
  // reaches (the kit grows the clifftop's shrubs and tussocks by default: these are the mats, the drapes, the slump
  // and the clumps planted on the cliff and the stacks), whichever heath ?heath= picks but the sheet alone
  const maxNear = ctx.detailMax && mode !== 'near' && mode !== 'canopy';
  const maxFar = Math.max(800, Math.ceil(Math.hypot(ctx.slab.width, ctx.slab.depth)) + 100);
  if (maxNear) ctx.lifted(`australia heath lobes and tussocks: whole within 400 m and drawn to ${maxFar} m, as ?heath=near (was whole within 19 m, simple to 180 m, the few-bladed tussocks to 99 m)`);
  ctx.onFrame((_dt, t) => {
    U.time.value = t;
    sunNow();
    kit?.frame(_dt, t);
    if (lobeNow !== lobeK) {
      // (THE DETAIL RUNGS, below: the lobes' distances eased to the rung's, so the hand-over bands sweep through the
      // plants as they do when the camera moves, rather than every plant in them changing in one frame)
      const step = Math.max(_dt, 1 / 120) / LOBE_EASE_S;
      lobeNow = lobeK > lobeNow ? Math.min(lobeK, lobeNow + step) : Math.max(lobeK, lobeNow - step);
      distances();
      ctx.requestFrame();
    }
    if (!watch.check(ctx.camera)) return;
    eye.copy(ctx.camera.position);
    const near = U.near.value + 1;
    const far = mode === 'near' || maxNear ? big : U.far.value + 1;
    const farT = mode === 'near' || maxNear ? big : U.far.value * 0.55 + 1;
    gathered = {
      simple: mode === 'canopy' ? (heathSimple.set(0), 0) : gather(heathCells, watch.cone, far, heathSimple),
      sprigs: mode === 'canopy' ? (heathSprigs.set(0), 0) : gather(heathCells, watch.cone, near, heathSprigs),
      lite: mode === 'canopy' ? (tuftLite.set(0), 0) : gather(tuftCells, watch.cone, farT, tuftLite),
      full: mode === 'canopy' ? (tuftFull.set(0), 0) : gather(tuftCells, watch.cone, near, tuftFull),
      cliffSprigs: gather(cliffCells, watch.cone, near, cliffSprigs),
      cliffFull: gather(cliffTuftCells, watch.cone, near, cliffTuftFull),
    };
  });
  if (mode === 'near') {
    U.near.value = 400;
    U.far.value = 800;
  }
  // a weaker machine draws the whole plants less far; the still tier holds them still
  let tierK = 1;
  // THE DETAIL RUNGS (governor.ts): the lobes' two distances times LOBE_RUNGS (the mats, the drapes, the slump and the
  // clumps the cliff and the stacks plant: the kit's plants take the kit's budget, heath/kit.ts). At 1 the whole plants
  // to 28.5 m and the simple ones to 270 m, at 2 to 38 and 360 m; was 19 and 180 m (and at 0). Past 180 m the
  // clifftop's mats were gone (no sheet under the kit); the slump and the ledges' clumps whole from farther along the
  // beach. Not with ?heath=near or under max detail (both draw them whole everywhere).
  let lobeK = 1;
  let lobeNow = 1;
  const distances = (): void => {
    if (maxNear) {
      U.near.value = 400;
      U.far.value = maxFar;
    } else if (mode !== 'near') {
      U.near.value = 19 * tierK * lobeNow;
      U.far.value = 180 * tierK * lobeNow;
    }
    watch.force = true;
  };
  const tierHook = (tier: number) => {
    tierK = tier >= 3 ? 0.5 : tier >= 2 ? 0.7 : 1;
    distances();
    U.sway.value = tier >= 4 ? 0 : 1;
  };
  tierHook(ctx.governor.tier);
  ctx.onDispose(ctx.governor.onChange((tier) => tierHook(tier)));
  const gov = ctx.governor;
  if (!maxNear && mode !== 'near' && typeof gov.onDetail === 'function') {
    const rung = (level: number): number => LOBE_RUNGS[Math.min(LOBE_RUNGS.length - 1, Math.max(0, level))];
    // (a rung held from the mount is there from the first frame)
    lobeK = lobeNow = rung(gov.detail);
    distances();
    ctx.onDispose(
      gov.onDetail((level) => {
        lobeK = rung(level);
        ctx.requestFrame();
      }),
    );
  }
  ctx.shadows.invalidate();
  const tEnd = performance.now();

  if (typeof window !== 'undefined') {
    (window as unknown as { __heath: unknown }).__heath = {
      counts: plants.counts,
      records: { heathLobes: plants.heath.count, tussocks: plants.tufts.count, edgeLobes: plants.edge.count, slumpLobes: plants.slump.count, clumps: store.lobes.count + store.tufts.count, bankLobes: store.bank.count, thicketLobes: thicket.count },
      /** lab (round five, edge): the clumps' feet against the heightfield (their y less the ground's): quantiles */
      asked: () => store.asked.slice(),
      feet: () => {
        const A = store.asked, d: number[] = [];
        for (let i = 0; i < A.length; i += 5) d.push(A[i + 1] - hf.heightAt(A[i], A[i + 2]));
        d.sort((a, b) => a - b);
        const q = (t: number) => +d[Math.min(d.length - 1, Math.floor(t * d.length))]?.toFixed(2);
        return { n: d.length, q05: q(0.05), q25: q(0.25), q50: q(0.5), q75: q(0.75), q95: q(0.95) };
      },
      /** lab (round five, edge): leave out what draws the brink, live (the names of ?edgeOff=); '' brings all back */
      off: (list: string) => { edgeOff = new Set(list.split(',').filter(Boolean)); refresh(); return [...edgeOff]; },
      /** ?apron=1: the back-beach scrub's records (shrubs, tussocks) and the main thread's milliseconds growing them */
      apron: apron ? { shrubs: apron.shrubs, tufts: apron.tufts, shaded: apron.shaded, ms: Math.round(apron.ms), kit: kit ? { shrubs: kit.apron.shrubs, tufts: kit.apron.tufts } : null, plants: () => kit?.apron.stats() ?? null, records: () => Array.from(apron!.data) } : null,
      growMs: Math.round(plants.ms),
      /** main-thread milliseconds of the heath's mount: the field, the canopy's bake, the rest (cells, materials) */
      mountMs: { field: Math.round(t1 - t0), canopy: Math.round(t2 - t1), rest: Math.round(tEnd - t2), cover: Math.round(coverMs) },
      canopy: { triangles: canopy.triangles, megabytes: canopy.megabytes, raster: [canopy.nx, canopy.nz] },
      drawn: () => ({ ...gathered, cliffSimple: cliffSimple.count }),
      /** ?heath=kit: the kit's records, selections and stats */
      kit: kit ? () => ({ ...kit!.stats(), plants: { ...kit!.plants.stats(), bands: undefined } }) : null,
      /** the kit's plants on the cliff's bank (round five, edge) */
      bank: kit ? kit.bank : null,
      bankCheck: kit ? () => kit!.bankCheck() : null,
      /** ?heath=kit, for checks: the kit's Plants (its uniforms, cuts, budget, debug switches) */
      kitPlants: kit ? () => kit!.plants : null,
      /** lab (the closed heath, November 6): the share of the clifftop's top within [x0, z0, x1, z1] under the kit's
       *  crowns (each a disc of `crown` of its width, 0.85 by default) at 0.25 m, by species, and the soil left */
      coverIn: kit ? (x0: number, z0: number, x1: number, z1: number, crown = 0.85) => {
        const res = 0.25, nx = Math.ceil((x1 - x0) / res), nz = Math.ceil((z1 - z0) / res);
        const code = new Int8Array(nx * nz).fill(-1), top = new Float32Array(nx * nz), names: string[] = [];
        for (const r of kit!.records) {
          const x = r.east, z = -r.north, rad = (r.width / 2) * crown;
          if (x + rad < x0 || x - rad > x1 || z + rad < z0 || z - rad > z1) continue;
          const sp = r.species ?? '?';
          let c = names.indexOf(sp);
          if (c < 0) c = names.push(sp) - 1;
          const h = r.height ?? r.width * 0.6;
          for (let j = Math.max(0, Math.floor((z - rad - z0) / res)); j <= Math.min(nz - 1, Math.ceil((z + rad - z0) / res)); j++)
            for (let i = Math.max(0, Math.floor((x - rad - x0) / res)); i <= Math.min(nx - 1, Math.ceil((x + rad - x0) / res)); i++) {
              const dx = x0 + i * res - x, dz = z0 + j * res - z;
              if (dx * dx + dz * dz <= rad * rad && h > top[j * nx + i]) { top[j * nx + i] = h; code[j * nx + i] = c; }
            }
        }
        const T = plants.ground.top, hx = (hf.nx - 1) / hf.width, hz = (hf.nz - 1) / hf.depth;
        const n = new Array(names.length + 1).fill(0);
        let all = 0;
        for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
          const x = x0 + i * res, z = z0 + j * res;
          if (!T[Math.round((z + hf.depth / 2) * hz) * hf.nx + Math.round((x + hf.width / 2) * hx)]) continue;
          if (keepOff?.(x, z, 0.01, false)) continue;
          all++; n[code[j * nx + i] + 1]++;
        }
        const out: Record<string, number> = { m2: Math.round(all * res * res), soil: +(n[0] / all).toFixed(3) };
        names.forEach((s, k) => (out[s] = +(n[k + 1] / all).toFixed(3)));
        return out;
      } : null,
      uniforms: { near: () => U.near.value, far: () => U.far.value },
      /** lab: the stand seen low's raster at a world point (metres of crown over the ground, the sample's height), and its mean and share over 0.1 m on the clifftop's top */
      stand: (x: number, z: number) => {
        const c = covers.get(ctx);
        if (!c) return null;
        const i = Math.round((x + hf.width / 2) * ((hf.nx - 1) / hf.width)), j = Math.round((z + hf.depth / 2) * ((hf.nz - 1) / hf.depth));
        let sum = 0, n = 0, over = 0;
        for (let k = 0; k < c.length; k++) if (plants.ground.top[k]) { sum += c[k]; n++; if (c[k] > 0.1) over++; }
        return { at: +c[j * hf.nx + i].toFixed(3), y: +hf.y[j * hf.nx + i].toFixed(2), topMean: +(sum / n).toFixed(3), topOver01: +(over / n).toFixed(3) };
      },
      /** lab: plantClump at a world point, as the cliff's and stacks' builders call it */
      clump: (p: [number, number, number], size: number, kind: ClumpKind) => plantClump(ctx, p, size, kind),
    };
  }
}
