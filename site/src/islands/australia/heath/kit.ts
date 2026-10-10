// The clifftop heath grown by the plant kit (round four, heath-kit): every shrub, cushion and tussock that field.ts
// places, drawn as the kit draws Wyoming's sage (kit/plants): every leaf a triangle on grown wood, thinned by device
// pixels per metre, far off a card painted from the same library plant, and each plant's own shade on the ground.
// heath.ts mounts it behind ?heath=kit; the species are heath/species.ts.
//
// THE FRAME. The kit's frame is x east, y up, z south. The plants are mounted unturned, with the kit's "east" the
// slab's +x and its "north" the slab's -z (the up bearing, 40 degrees on the lookout cut), so a world point and a
// kit point are the same numbers (x, y, z) and the canopy can read the kit's level split per pixel. The wind's and
// the sun's bearings are given in that frame: compass bearings less the up bearing.
//
// WHERE THEY STAND. field.ts grow() as today: every addShrub call and every cushion is one record (Plants.shrubs),
// every tussock one tuft record. The record's kind names the species; its crown radius and height pick the library
// plant (place.ts placeFromRecords: nearest in reach, then nearest in height); the yaw is downwind (leeYaw) with a
// little of its own.
import { Vector3, type PerspectiveCamera, type Camera } from 'three/webgpu';
import { createPlants, leeYaw, placeFromRecords, warmLibrary, type LibrarySpec, type PlantRecord, type Plants as KitPlants } from '../../kit/plants';
import type { IslandContext } from '../../types';
import { KIND, PLANT, TUFT, ramp, type Plants } from './field';
import { HEATH_LIBRARY, TALL, speciesAt } from './species';

export interface HeathKit {
  plants: KitPlants;
  /** every plant the kit grows (east = x, north = -z, width, height): what the ground's stand seen low is made from (heath.ts standCover) */
  records: readonly PlantRecord[];
  /** resolves when the library is grown, the far pictures taken and every near draw shown for the compile */
  ready: Promise<void>;
  frame(dt: number, t: number): void;
  stats(): { records: number; shrubs: number; split: number; tufts: number; holdMs: number; selections: number; lastMs: number; worstMs: number };
}

/**
 * The kit's cuts and budget for the heath (device px per metre; triangles a frame), and how many times shrubPx a far
 * card's cut rises to where the sight line grazes the ground (the kit's grazeCut, 8 by default: Wyoming's creek
 * ground paints the stand there). Round five (stand): his review 5 found the plants vanished when seen from the clifftop's height: at 8 the far clifftop seen low (350 to 550 m off, 7 to 11 device px a metre) lost
 * every card and showed the bare soil. Here the cards hold to shrubPx at every angle (?kitGraze= to compare).
 */
export const KIT = { shrubPx: 1.5, grassPx: 40, triangles: 900_000, graze: 1 };

/** The heath's library as this page asks for it (lab: ?kitFarTufts=0 grows the tufts without their far cards and shade). */
export function kitLibrary(q: URLSearchParams): LibrarySpec {
  if (q.get('kitFarTufts') !== '0') return HEATH_LIBRARY;
  return { ...HEATH_LIBRARY, entries: HEATH_LIBRARY.entries.map((e) => (e.species.tuft?.far ? { ...e, species: { ...e.species, tuft: { ...e.species.tuft, far: false } } } : e)) };
}

/**
 * Begin growing the heath's library now, in its workers (heath.ts calls it first thing in build, before the field's
 * long task, and yields once so the workers can start): mountKit's createPlants then takes it already growing.
 */
export function warmKit(q: URLSearchParams): void {
  warmLibrary(kitLibrary(q));
}

export function mountKit(ctx: IslandContext, field: Plants, parent: { add(o: unknown): void }, opts: { windFrom: number; windSpeed: number; upDeg: number }): HeathKit {
  const hf = ctx.heightfield!;
  const q = ctx.query;
  const num = (k: string, d: number) => { const v = Number(q.get(k)); return q.has(k) && Number.isFinite(v) ? v : d; };
  const from = opts.windFrom - opts.upDeg;
  const records: PlantRecord[] = [];
  // a plant's own number, the same wherever it is asked for
  const own = (x: number, z: number, s: number) => { const v = Math.sin(x * 12.9898 + z * 78.233 + s * 37.719) * 43758.5453; return v - Math.floor(v); };
  const S = field.shrubs;
  // A shrub of field.ts is a wedge of lobes up to 5 m across: a clump, where his heath is plants 1 to 3 m across
  // merging into a canopy. One wider than SPLIT is grown as several plants spread over its footprint (along the wind
  // 1.25 of R, across 0.85), each its own species from speciesAt, so a drift is the file's mosaic of plants.
  // Heights are the file's: 0.3 to 0.6 m on the lip, 1 to 1.5 m in the drifts inland, beard-heath to 2.4 m in a lee.
  const SPLIT = 2.6;
  const windYaw = leeYaw(from, 0);
  const ca = Math.cos(windYaw), sa = Math.sin(windYaw);
  let split = 0;
  for (let i = 0; i < S.count; i++) {
    const o = i * PLANT;
    const x = S.data[o], z = S.data[o + 1], R = S.data[o + 2], kind = S.data[o + 4], tint = S.data[o + 5], d = S.data[o + 6], steep = S.data[o + 7];
    if (kind === KIND.CUSHION) {
      records.push({ east: x, north: -z, species: 'cushion', width: Math.max(0.5, 2 * R), height: Math.min(0.42, Math.max(0.2, S.data[o + 3])), yaw: leeYaw(from, (own(x, z, 1) - 0.5) * 0.9), hue: tint * 2 - 1 });
      continue;
    }
    // the lobes' reach is about 1.15 of R (field.ts addShrub: lobes to 0.58 R out, each 0.5 to 0.7 R across)
    const W = 2 * R * 1.15;
    const n = W > SPLIT ? Math.ceil((W / 2.1) ** 2 * 0.75) : 1;
    if (n > 1) split++;
    const w = n > 1 ? Math.min(2.8, Math.max(0.8, (W / Math.sqrt(n)) * 1.25)) : W;
    for (let k = 0; k < n; k++) {
      // (a drift's rim is ragged, not cut (heath-look-3): its outer plants stand a little out from the footprint,
      // each its own size, smaller and lower towards the rim as the wind shears a drift's edge down; inside, crowns
      // of 0.7 to 1.25 of the share, so the canopy is lumps of several sizes rather than one even pile)
      const edge = n === 1 ? 0 : Math.sqrt((k + own(x, z, 13 + k)) / n);
      const out = edge > 0.72 ? 1 + 0.32 * own(x, z, 17 + k) : 1;
      const a = own(x, z, 7 + k) * Math.PI * 2, r = R * 0.6 * edge * out;
      const along = Math.cos(a) * r * 1.25, across = Math.sin(a) * r * 0.85;
      // (yaw a turns +x to east cos a + north sin a: along the wind is (ca, sa) in (east, north))
      const e = x + along * ca - across * sa, nn = -z + along * sa + across * ca;
      const sp = speciesAt(e, -nn, d, kind);
      const rim = n === 1 ? 0 : Math.max(0, (edge * out - 0.6) / 0.6);
      const wk = n === 1 ? w : Math.max(0.6, w * (0.7 + 0.55 * own(e, nn, 9)) * (1 - 0.3 * rim));
      const lee = sp === 'beard-heath' && d > 50 && own(e, nn, 3) < 0.08 ? 1.7 : 1;
      const h = (0.42 + 0.9 * ramp(12, 70, d)) * (0.78 + 0.44 * own(e, nn, 5)) * TALL[sp] * (1 - 0.25 * steep) * lee * (1 - 0.35 * rim);
      records.push({ east: e, north: nn, species: sp, width: wk, height: Math.min(2.4, Math.max(0.3, Math.min(h, wk * 0.95))), yaw: leeYaw(from, (own(e, nn, 1) - 0.5) * 0.9), hue: tint * 2 - 1 });
    }
  }
  const T = field.tufts;
  for (let i = 0; i < T.count; i++) {
    const o = i * TUFT;
    const x = T.data[o], z = T.data[o + 2], h = T.data[o + 4], spread = T.data[o + 5];
    records.push({ east: x, north: -z, species: 'poa', width: 2 * spread, height: h });
  }
  const [bx0, bz0, bx1, bz1] = field.ground.bounds;
  const bounds: [number, number, number, number] = [bx0 - 1, -bz1 - 1, bx1 + 1, -bz0 + 1];
  const library = kitLibrary(q);
  const placement = placeFromRecords(records, library, bounds);
  const sd = ctx.sunDirection;
  const plants = createPlants({
    library,
    placement,
    heightAt: (e, n) => hf.heightAt(e, -n),
    bounds,
    wind: { speed: opts.windSpeed, fromDeg: from },
    sun: [sd.x, -sd.z, sd.y],
    minPx: num('kitPx', KIT.shrubPx),
    grazeCut: num('kitGraze', KIT.graze),
    grassPx: num('kitGrassPx', KIT.grassPx),
    triangles: num('kitTris', KIT.triangles),
    groundShade: true,
  });
  plants.object.name = 'australia heath (kit)';
  parent.add(plants.object);
  ctx.onDispose(() => plants.dispose());

  const camera = ctx.camera as PerspectiveCamera;
  const drive = driver(plants, camera);
  // ONE FRAME (as the bend holds the sage): the library grown (in a worker), the far pictures taken now, and the
  // cells and far blocks of the whole clifftop laid before the reveal: a records placement is worked out on the main
  // thread (the kit's workers take rasters only), a few milliseconds a selection, so the selections are run here,
  // yielding between, until nothing is pending; then every near draw is shown once so the compile makes its pipeline.
  let holdMs = 0;
  const ready = plants.ready.then(async () => {
    const t0 = performance.now();
    plants.prime(ctx.renderer as unknown as Parameters<KitPlants['prime']>[0]);
    ctx.rig.frameTop = ctx.frame.top;
    ctx.rig.update(0);
    camera.updateMatrixWorld();
    const px = Math.round(window.innerHeight * Math.min(window.devicePixelRatio || 1, 2));
    for (let i = 0; i < 600; i++) {
      plants.update(0, 0, camera, px);
      if (plants.stats().pending === 0) break;
      await new Promise((r) => setTimeout(r, 0));
    }
    plants.forCompile();
    holdMs = performance.now() - t0;
  });
  ctx.hold(ready);
  const sun = new Vector3();
  return {
    plants,
    records,
    ready,
    frame(dt, t) {
      if (!sun.equals(ctx.sunDirection)) { sun.copy(ctx.sunDirection); plants.setSun(sun.x, -sun.z, sun.y); }
      drive.frame(dt, t);
      // (the selection is made for a lens 1.25 wider: the draws keep the plants in the camera's own view)
      plants.cull(camera);
    },
    stats: () => ({ records: records.length, shrubs: S.count, split, tufts: T.count, holdMs, ...drive.stats() }),
  };
}

/**
 * When to ask the kit for a new selection (as the bend's driveSage, wyoming/creek.ts): while it fills, once the
 * camera has rested 160 ms, or every 400 ms while it travels far; each selection made for a view a quarter wider
 * than the camera's, so a turn shows plants already chosen.
 */
function driver(plants: KitPlants, camera: PerspectiveCamera): { frame: (dt: number, t: number) => void; stats: () => { selections: number; lastMs: number; worstMs: number } } {
  const WIDE = 1.25;
  const lens = new (camera.constructor as new () => PerspectiveCamera)();
  let seen: number[] = [];
  const at = new Vector3(), atC = new Vector3(NaN, NaN, NaN), fwd = new Vector3(), fwdC = new Vector3();
  let fovC = 0, aspC = 0, moved = 0, chosen = -1e9, stale = true, selections = 0, lastMs = 0, worstMs = 0;
  const RAD = Math.PI / 180;
  const frame = (dt: number, t: number): void => {
    plants.uniforms.time.value = t;
    const now = performance.now();
    const m = camera.matrixWorld.elements;
    if (seen.length !== 16 || m.some((v, i) => v !== seen[i])) { seen = Array.from(m); moved = now; stale = true; }
    if (camera.fov !== fovC || camera.aspect !== aspC) stale = true;
    const st = plants.stats();
    if (!st.ready) return;
    const filling = st.pending > 0 || selections === 0;
    let due = filling;
    if (!due && stale) {
      at.setFromMatrixPosition(camera.matrixWorld);
      fwd.set(-m[8], -m[9], -m[10]);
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
    plants.update(dt, t, lens as Camera);
    lastMs = performance.now() - t0;
    if (!filling && lastMs > worstMs) worstMs = lastMs;
    selections++;
    chosen = now;
    atC.setFromMatrixPosition(camera.matrixWorld);
    fwdC.set(-m[8], -m[9], -m[10]);
    fovC = camera.fov;
    aspC = camera.aspect;
    stale = false;
  };
  return { frame, stats: () => ({ selections, lastMs, worstMs }) };
}
