// The aurora over the island, on the Abisko magnetometer record: curtains hanging over and around the slab
// (aurora-curtains.ts), their light added up and put on the frame above the line of the island's far rim and
// nowhere else (aurora-compose.ts, aurora-rule.ts), the stars that stood over Abisko at the record's minute
// (aurora-stars.ts), and the light the sky throws on the ground. Here: where the curtains stand, how the
// record lights them, and the key light's direction and colour, worked out on the CPU from the same folds the
// GPU draws.
//
// What reads the record: how bright the curtains are (intensity) and how many are lit (activity); how sharp
// the rays are and how fast the ripple runs along them (restlessness); the pink lower border and the red tops
// (activity past 0.45). There is a sky at every minute: every ring, the first band and most of the veils have
// a light they never go below. The folds' shapes read the replayed minute and nothing else, so a minute always
// has the same sky. Every light is eased over seconds; with the record held, only the ripple moves.
import * as THREE from 'three/webgpu';
import { createCompose } from './aurora-compose';
import { createCurtains, footAt, richOf, weightAt, type CurtainDef } from './aurora-curtains';
import { beforeAces } from './aurora-maths';
import { RIM_TOP_M, type SkyFrame } from './aurora-rule';
import { createStars } from './aurora-stars';
import shoreDoc from './data/shore.json';
import { PALETTE, type Env } from './env';
import { moment, NIGHT_MIN, NIGHTS, SPAN_MIN } from './record';

export interface Aurora {
  object: THREE.Object3D;
  update(dt: number, t: number): void;
  /** unit vector from the slab's centre toward the brightest part of the sky (a grown cut's: the inset's, unchanged
   *  by the scaling, which keeps every direction) */
  keyDir: THREE.Vector3;
  /** the light the sky throws on the ground this frame: linear colour times strength */
  light: THREE.Color;
  /** frees what the aurora holds outside the island's world (the target its light is added up in) */
  dispose(): void;
  /** What steps by dt (the ripple's clock, each curtain's light, the key's direction), for the island to keep with its
   *  clock (ctx.keepWithClock, def.ts): an intro film's last frame and the live island it hands over to then agree. */
  kept(): AuroraKept;
  /** Takes up a kept state (a curtain the record has and this tier draws: its light; others as they were). */
  keep(v: AuroraKept): void;
}

/** The aurora's kept state: `lit` by the curtain's index in CURTAINS (a thin tier draws only those kept). */
export interface AuroraKept {
  rayT: number;
  key: [number, number, number];
  lit: Record<number, number>;
}

type Hung = CurtainDef & { keep?: boolean };

/**
 * A grown cut's sky (GROWTH.md C.6): the inset's aurora (`size` is the inset's width) scaled about where he stood
 * for the cover, by the larger slab's width over the inset's (700/66: with the inset's own 66/60, 700/60 of the
 * 60 m slab's), so the cover's sky keeps every angle; the rim's height is not scaled. `slab` is the larger slab's
 * width, `at` where the inset's centre lies on it, and `eye` the cover's eye, world metres.
 */
export interface AuroraPlace {
  slab: number;
  at: [number, number];
  eye: [number, number, number];
}

/**
 * A ring of curtain round the slab, for the orbit's camera: centre and radius in slab metres, and the bearing
 * (degrees from +x toward +z) of its gap, where its two ends fall away. From any side of the orbit the far
 * half of each ring stands behind the island at its own depth; the near half is dark (its feet would hang in
 * front of the island).
 */
const ring = (o: { ox: number; oz: number; r: number; gap: number } & Omit<Hung, 'x' | 'z' | 'dir' | 'len' | 'bend' | 'curl' | 'for'>): Hung => {
  const { ox, oz, r, gap, ...rest } = o;
  const mid = ((gap + 180) * Math.PI) / 180;
  return { ...rest, x: ox + r * Math.cos(mid), z: oz + r * Math.sin(mid), dir: gap + 270, len: 2 * Math.PI * r, bend: 0, curl: 1 / r, for: 'out' };
};

// The curtains, for a 60 m slab (x right, z toward the default camera; the pine stands at 7, -6). `keep` marks
// the half that stays at tier 3.
const CURTAINS: Hung[] = [
  // the bands: a glowing lower border and tall rays, over the slab. The first is the band of the photograph:
  // seen from the pine it comes up from the skyline ahead on the left and passes overhead
  { x: -4, z: -8, dir: 86, len: 280, bend: 9, fold: 11, foot: 19, height: 27, kind: 0, seed: 1.37, thr: 0.2, floor: 0.6, weight: 1, keep: true },
  { x: 12, z: -14, dir: 14, len: 220, bend: -8, fold: 9, foot: 22, height: 25, kind: 0.08, seed: 4.21, thr: 0.34, floor: 0, weight: 0.85, keep: true },
  { x: 24, z: -14, dir: 102, len: 220, bend: -8, fold: 10, foot: 21, height: 30, kind: 0.12, seed: 9.4, thr: 0.66, floor: 0, weight: 0.8 },
  // the veils: soft and tall, behind and around the bands for an eye on the slab
  { x: 4, z: -32, dir: 8, len: 190, bend: -10, fold: 8, foot: 24, height: 34, kind: 0.85, seed: 7.9, thr: 0.12, floor: 0.35, weight: 0.42, for: 'in', keep: true },
  { x: -16, z: 34, dir: -16, len: 180, bend: 10, fold: 8, foot: 26, height: 32, kind: 0.85, seed: 2.6, thr: 0.45, floor: 0, weight: 0.28, for: 'in' },
  { x: -10, z: -72, dir: -4, len: 240, bend: 18, fold: 10, foot: 15, height: 46, kind: 0.9, seed: 8.3, thr: 0.18, floor: 0.3, weight: 0.36, for: 'in' },
  { x: 0, z: -125, dir: 4, len: 320, bend: -30, fold: 14, foot: 4, height: 64, kind: 1, seed: 3.3, thr: 0.1, floor: 0.45, weight: 0.36, for: 'in', keep: true },
  { x: 118, z: -40, dir: 82, len: 280, bend: 26, fold: 14, foot: 4, height: 64, kind: 1, seed: 6.6, thr: 0.25, floor: 0.25, weight: 0.32, for: 'in' },
  // the rings: the sky behind the island for the orbit's camera, at four depths, lower and softer the further
  // out, so the dome comes down round the island. Their gaps lie on four different sides
  ring({ ox: 4, oz: -3, r: 58, gap: 105, fold: 9, foot: 14, height: 17, kind: 0.05, seed: 11.3, thr: 0.14, floor: 0.6, weight: 0.85, taper: 0.9, step: 0.8, keep: true }),
  ring({ ox: -8, oz: 6, r: 105, gap: 17, fold: 12, foot: 12, height: 22, kind: 0.3, seed: 14.7, thr: 0.28, floor: 0.5, weight: 0.6, taper: 0.92, step: 1.2, rays: 1.4, keep: true }),
  ring({ ox: 6, oz: -10, r: 165, gap: 197, fold: 14, foot: 10, height: 30, kind: 0.65, seed: 17.2, thr: 0.46, floor: 0.4, weight: 0.45, taper: 0.93, step: 1.6, rays: 2 }),
  ring({ ox: 0, oz: 0, r: 235, gap: 287, fold: 16, foot: 8, height: 40, kind: 1, seed: 19.9, thr: 0.3, floor: 0.45, weight: 0.35, taper: 0.94, step: 2, rays: 2.8, keep: true }),
];

/** Abisko's field in 2025, roughly: it dips about 77.5 degrees and points about 8.5 degrees east of north. */
const INCLINATION_DEG = 77.5;
const DECLINATION_DEG = 8.5;

const LIGHT_TAU_S = 2.2;
const LIGHT_RATE = 0.45; // a curtain takes at least 2.2 s to light or go
const KEY_TAU_S = 4.5;
const MIN_KEY_ELEVATION = (35 * Math.PI) / 180;
/** what near-white snow lying flat sends back of the key light: albedo 0.9 over pi */
const SNOW_BRDF = 0.9 / Math.PI;

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hue = (c: THREE.Color) => {
  const m = Math.max(c.r, c.g, c.b);
  return [c.r / m, c.g / m, c.b / m];
};

export function createAurora(env: Env, size: number, place?: AuroraPlace): Aurora {
  const s = size / 60;
  // (a grown cut's frame: the inset's point p lies at p k + t in the world, and the cover's eye is where it is)
  let frame: SkyFrame | undefined;
  if (place) {
    const k = place.slab / size;
    const [ex, ey, ez] = place.eye;
    const local = [ex - place.at[0], ey, ez - place.at[1]];
    frame = { slab: place.slab / 60, rimTop: RIM_TOP_M * s, k, t: [ex - k * local[0], ey - k * local[1], ez - k * local[2]] };
  }
  const thin = env.tier >= 3;
  // (each drawn curtain's index in CURTAINS, for the kept state)
  const ids = CURTAINS.flatMap((c, i) => (!thin || c.keep ? [i] : []));
  const defs: CurtainDef[] = CURTAINS.filter((c) => !thin || c.keep).map((c) => ({
    ...c, x: c.x * s, z: c.z * s, len: c.len * s, bend: c.bend * s, fold: c.fold * s, foot: c.foot * s, height: c.height * s,
    curl: (c.curl ?? 0) / s, step: (c.step ?? 0.7) * s,
  }));

  // up the field line, in the slab's frame: the rays lean toward magnetic south as they rise
  const deg = Math.PI / 180;
  const south = (DECLINATION_DEG + 180 - (shoreDoc.back_deg + 90)) * deg;
  const ci = Math.cos(INCLINATION_DEG * deg);
  const ray = new THREE.Vector3(Math.cos(south) * ci, Math.sin(INCLINATION_DEG * deg), Math.sin(south) * ci);

  const curtains = createCurtains(defs, env, ray, size, frame);
  // the curtains' light is added up apart and put on the frame as one layer
  const compose = createCompose(s, frame, env);
  compose.store.add(curtains.object);
  const nightStart = NIGHTS.map((_, k) => moment(k * NIGHT_MIN).ms);
  const stars = createStars(shoreDoc.back_deg, moment(SPAN_MIN / 2).ms, thin ? 6.2 : 7, s, frame);
  const object = new THREE.Group();
  object.name = 'aurora';
  object.add(stars.object, compose.object);
  // TEMP (checks): the layer, to switch it off and on
  (globalThis as unknown as { __auroraLayer?: THREE.Object3D }).__auroraLayer = compose.object;

  const keyDir = new THREE.Vector3(-0.25, 0.9, -0.2).normalize();
  const light = new THREE.Color(0, 0, 0);
  const want = new THREE.Vector3();
  const pt = { x: 0, z: 0 };
  const shown = [0, 0, 0];
  const scene = [0, 0, 0];
  const SNOW = hue(PALETTE.snow);
  const BODY = hue(PALETTE.auroraBody);
  let started = false;
  let rayT = 0;

  function update(dt: number): void {
    const g = env.uMinute.value as number;
    const intensity = env.uIntensity.value as number;
    const restless = env.uRestless.value as number;
    const activity = env.uActivity.value as number;
    // a still (tier 4) and the first frame take the record's state at once
    const jump = !started || env.tier >= 4;
    started = true;
    const h = Math.min(0.25, Math.max(0, dt));

    // the ripple's clock runs faster when the field is restless
    // TEMP (checks): globalThis.__auroraHold stops the ripple's clock, for difference images frame against frame
    if (!(globalThis as unknown as { __auroraHold?: boolean }).__auroraHold) rayT += h * (0.35 + 1.5 * (0.15 + 0.85 * restless));
    curtains.uRayT.value = rayT;

    // each curtain's light: it comes up as the activity passes its threshold, eased, and rate-limited
    for (let k = 0; k < defs.length; k++) {
      const c = defs[k];
      const target = c.floor + (1 - c.floor) * smooth(c.thr - 0.12, c.thr + 0.12, activity);
      if (jump) { curtains.lit[k] = target; continue; }
      const cur = curtains.lit[k];
      const step = (target - cur) * (1 - Math.exp(-h / LIGHT_TAU_S));
      curtains.lit[k] = cur + Math.max(-LIGHT_RATE * h, Math.min(LIGHT_RATE * h, step));
    }

    // the stars for this minute; they come out over the first minutes of a night and go before its end, so
    // the cut from one night's morning to the next evening is never seen in them
    const w = ((g % SPAN_MIN) + SPAN_MIN) % SPAN_MIN;
    const night = Math.min(NIGHTS.length - 1, Math.floor(w / NIGHT_MIN));
    const into = w - night * NIGHT_MIN;
    stars.set(nightStart[night] + into * 60000, smooth(0, 25, into) * smooth(0, 8, NIGHT_MIN - into));

    // the key light stands where the curtains' light is: the centre of the brightest stretches of the bands,
    // a little over their lower borders, never lower than 35 degrees
    let sw = 0;
    want.set(0, 0, 0);
    for (let k = 0; k < defs.length; k++) {
      const c = defs[k];
      if (c.for || curtains.lit[k] < 0.01) continue;
      for (let j = 0; j < 9; j++) {
        const u = c.len * (j / 8 - 0.5) * 0.9;
        footAt(c, u, g, activity, pt);
        // cubed, so the brightest stretch leads and the light has a side to come from
        const wt = (curtains.lit[k] * c.weight * (1 - 0.5 * c.kind) * weightAt(c, u, g, activity, pt.x, pt.z, s)) ** 3;
        want.x += pt.x * wt;
        want.y += (c.foot + 0.15 * c.height) * wt;
        want.z += pt.z * wt;
        sw += wt;
      }
    }
    if (sw > 1e-9) {
      want.multiplyScalar(1 / sw);
      const flat = Math.hypot(want.x, want.z);
      want.y = Math.max(want.y, flat * Math.tan(MIN_KEY_ELEVATION));
      want.normalize();
      if (jump) keyDir.copy(want);
      else keyDir.lerp(want, 1 - Math.exp(-h / KEY_TAU_S)).normalize();
    }

    // the light on the snow, set by what it should look like: snow lying open, as the photograph's
    // foreground at a bright minute and a dim teal at the quietest, a little greener as the curtains
    // brighten and a little pink under a storm. Found through the tone curve, for where the key stands.
    const rich = richOf(activity);
    const level = 0.03 + 0.135 * Math.pow(0.7 * intensity + 0.3 * activity, 0.85);
    const toGreen = 0.2 * intensity;
    for (let i = 0; i < 3; i++) shown[i] = level * (SNOW[i] + (BODY[i] - SNOW[i]) * toGreen);
    shown[0] += level * 0.06 * rich * PALETTE.pink.r;
    shown[2] += level * 0.03 * rich * PALETTE.pink.b;
    beforeAces(shown, scene);
    const k = 1 / (SNOW_BRDF * (keyDir.y + 0.05));
    light.setRGB(Math.max(0, scene[0]) * k, Math.max(0, scene[1]) * k, Math.max(0, scene[2]) * k);
  }

  const kept = (): AuroraKept => ({
    rayT,
    key: [keyDir.x, keyDir.y, keyDir.z],
    lit: Object.fromEntries(ids.map((i, k) => [i, curtains.lit[k]])),
  });
  const keep = (v: AuroraKept): void => {
    if (!v || !Number.isFinite(v.rayT)) return;
    rayT = v.rayT;
    if (v.key?.every(Number.isFinite)) keyDir.set(v.key[0], v.key[1], v.key[2]).normalize();
    for (let k = 0; k < ids.length; k++) {
      const l = v.lit?.[ids[k]];
      if (Number.isFinite(l)) curtains.lit[k] = l;
    }
    curtains.uRayT.value = rayT;
    // (the first frame's jump to the record's state would overwrite what was taken up)
    started = true;
  };

  return { object, update, keyDir, light, dispose: () => compose.dispose(), kept, keep };
}
