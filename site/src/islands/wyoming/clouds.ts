// Wyoming island: the cloud of 11 August 2025 at 3:44 pm, as one field.
//
// The record's hour (data/record.json, conditions): cloud 0.95 in all, none low, a middle deck of 0.52 and a high
// veil of 0.91, wind 2.9 m/s from 316 degrees. Here that is ONE baked field, laid out in the island's east and
// north metres at the deck's height, 64 km square and repeating, 62.5 m a cell:
//     R  the sun's share that comes through the middle deck (1 in a gap, 0 under a belly)
//     G  the deck's thickness (0 open, 1 solid)
//     B  the high veil's own unevenness (read by the sky at the veil's height)
//     A  the thickness blurred over 1.5 km: how deep inside a mass a place is (the sky's grey bellies)
// The sky from below (sky.ts), the sun on the ground and the overcast's light (air.ts `deck`, one term in
// ground.ts) and the shafts (shafts.ts) all read it, moved by the wind on the island's clock, so a gap in the sky
// stands over its shaft and its shaft on its patch of sun.
//
// The deck is cloud masses with open sky between them (about half and half, as the record has it) and, inside the
// masses, HOLES: small gaps a few hundred metres across, which are what throw a shaft. The holes are placed, not
// found: each is a Gaussian opening pressed into the thickness, and the same list (centre, radius, strength) is
// what shafts.ts draws its columns from. Three of them are placed so that at t = 0 their shafts stand where the
// rays photograph has them, in front of the Grand and to its right from the hill; the rest fall by a seeded draw.
//
// DRAWN, not measured: the field's layout (nobody mapped that deck), its height, and the BEAM. The shafts in his
// frame lean about 20 degrees with their tops to the RIGHT, and the sun of that minute (azimuth 236.2, altitude
// 49.0) is to the frame's left: real shafts from it would lean the other way. The photograph wins: the gaps'
// light comes down along `beam` (the sun's altitude, its azimuth mirrored about the photograph's heading), the
// patches of sun lie at the shafts' feet, and the ground's own shading keeps the true sun. ?beam=sun puts the
// light through the gaps on the true sun instead.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector2, Vector3, Vector4 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Cumulus } from './cumulus';

/* eslint-disable @typescript-eslint/no-explicit-any */
const { texture, uniform, uniformArray, vec2 } = TSL as any;
type N = any;

export interface CloudParams {
  /** The middle deck's height above the gate, metres (the gate is at 2,100 m: a deck at 6,300 m, over the Grand by 2 km). */
  deck: number;
  /** The high veil's height above the gate, metres. */
  veil: number;
  /** The field's side, metres, and its cells a side. */
  tile: number;
  size: number;
  /** The field's middle (east, north): the slab's. */
  centre: [number, number];
  /** Where the wind carries the deck, metres a second (east, north): 2.9 m/s from 316 degrees. */
  wind: [number, number];
  /** Toward where the gaps' light comes from, real space, unit (see the head). */
  beam: [number, number, number];
  seed: number;
}

const RAD = Math.PI / 180;
const toward = (azimuth: number, altitude: number): [number, number, number] => [Math.cos(altitude * RAD) * Math.sin(azimuth * RAD), Math.cos(altitude * RAD) * Math.cos(azimuth * RAD), Math.sin(altitude * RAD)];

/** The rays photograph's heading (data/poses.json) and where it was taken from. */
const RAYS = { east: 1450.9, north: -1600.4, heading: 260.725 };
export const SUN_HOUR = { azimuth: 236.2014, altitude: 48.9872 };

export const CLOUDS: CloudParams = {
  deck: 4200,
  veil: 9000,
  tile: 64000,
  size: 1024,
  centre: [-6250, -500],
  wind: [2.9 * Math.sin((316 + 180) * RAD), 2.9 * Math.cos((316 + 180) * RAD)],
  beam: toward(2 * RAYS.heading - SUN_HOUR.azimuth, SUN_HOUR.altitude),
  seed: 11,
};
export const beamOfSun = (): [number, number, number] => toward(SUN_HOUR.azimuth, SUN_HOUR.altitude);

/** How many holes the deck has over the island (each one a shaft: shafts.ts sums them in every pixel of air). */
const COUNT = 10;

/** A hole in the deck at t = 0: its centre at the deck's height (east, north), its radius (the opening is exp(-d^2 / r^2)), its strength. */
export interface Hole {
  e: number;
  n: number;
  r: number;
  w: number;
}

/** The 11 August deck (this file). */
export interface DeckClouds {
  kind: 'deck';
  params: CloudParams;
  texture: DataTexture;
  holes: Hole[];
  /** How far the wind has carried the deck (east, north), metres: set by `update`. */
  drift: N;
  beam: N;
  /** Each hole's shaft: where its axis meets up = 0 now (east, north), 1 / r^2, strength (0 once it is far off the island). */
  shafts: N;
  count: number;
  /** The field (R, G, B, A as at the head) at a point of the deck's plane, real (east, north). */
  at: (en: N) => N;
  /** The deck point the beam through a real point P passes. */
  over: (P: N) => N;
  /** The sun's share on the CPU at a real point (east, north, up) at island time t. */
  share: (e: number, n: number, up: number, t: number) => number;
  update: (t: number) => void;
  dispose: () => void;
}

// ---- a noise that repeats: value noise on a lattice wrapped at its own frequency
const hash = (i: number, j: number, s: number): number => {
  let x = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1442695041)) | 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967295;
};
const noise = (u: number, v: number, f: number, s: number): number => {
  const x = u * f;
  const y = v * f;
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = x - i;
  const fy = y - j;
  const ax = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const ay = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const i0 = ((i % f) + f) % f;
  const j0 = ((j % f) + f) % f;
  const i1 = (i0 + 1) % f;
  const j1 = (j0 + 1) % f;
  const a = hash(i0, j0, s);
  const b = hash(i1, j0, s);
  const c = hash(i0, j1, s);
  const d = hash(i1, j1, s);
  return a + (b - a) * ax + (c - a) * ay + (a - b - c + d) * ax * ay;
};
const fbm = (u: number, v: number, f: number, octaves: number, s: number): number => {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let k = 0; k < octaves; k++) {
    sum += amp * noise(u, v, f << k, s + k * 17);
    norm += amp;
    amp *= 0.5;
  }
  return sum / norm;
};
const ramp = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A box blur that wraps, twice over (a tent), in place. */
function blur(a: Float32Array, n: number, radius: number): void {
  const tmp = new Float32Array(n);
  const w = 2 * radius + 1;
  const line = (get: (k: number) => number, set: (k: number, v: number) => void): void => {
    for (let pass = 0; pass < 2; pass++) {
      let s = 0;
      for (let k = -radius; k <= radius; k++) s += get((k + n) % n);
      for (let k = 0; k < n; k++) {
        tmp[k] = s / w;
        s += get((k + radius + 1) % n) - get((k - radius + n) % n);
      }
      for (let k = 0; k < n; k++) set(k, tmp[k]);
    }
  };
  for (let j = 0; j < n; j++) line((k) => a[j * n + k], (k, v) => void (a[j * n + k] = v));
  for (let i = 0; i < n; i++) line((k) => a[k * n + i], (k, v) => void (a[k * n + i] = v));
}

/** Bake the field and place the holes. */
/** What a cut's sky is made from: the 11 August deck, or the bend's cumulus of 8 August (cumulus.ts). */
export type Clouds = DeckClouds | Cumulus;

export function makeClouds(p: CloudParams = CLOUDS): DeckClouds {
  const n = p.size;
  const cell = p.tile / n;
  const w0 = p.centre[0] - p.tile / 2;
  const s0 = p.centre[1] - p.tile / 2;
  // from a patch of sun on the ground (up = 0) to the hole over it
  const lean: [number, number] = [(p.beam[0] / p.beam[2]) * p.deck, (p.beam[1] / p.beam[2]) * p.deck];

  // ---- the holes: three where the photograph has its shafts (a bearing and a distance from the hill, on the
  // ground), then a seeded draw over the island
  const holes: Hole[] = [];
  const foot = (bearing: number, dist: number, r: number, w: number): void => {
    holes.push({ e: RAYS.east + dist * Math.sin(bearing * RAD) + lean[0], n: RAYS.north + dist * Math.cos(bearing * RAD) + lean[1], r, w });
  };
  foot(263.3, 18600, 300, 1);
  foot(261.5, 19800, 390, 0.85);
  foot(266.9, 17600, 270, 0.7);
  // the mass they are holes in: a bank over the range's foot and its front; and, as his frame has it, open sky
  // over the valley this side of it (the pale band of sunlit flats under the range)
  const spot = (bearing: number, dist: number, r: number): { e: number; n: number; r: number } => ({ e: RAYS.east + dist * Math.sin(bearing * RAD) + lean[0], n: RAYS.north + dist * Math.cos(bearing * RAD) + lean[1], r });
  const bank = spot(263, 21500, 5200);
  // and over the hill itself, whose sage and straw are in soft sun in his frame
  const opens = [spot(262, 10500, 4600), spot(262, 1500, 3600)];
  const bump = (e: number, nn: number, o: { e: number; n: number; r: number }): number => Math.exp(-((e - o.e) ** 2 + (nn - o.n) ** 2) / (o.r * o.r));
  const lay = (e: number, nn: number): number => 0.3 * bump(e, nn, bank) - 0.3 * Math.min(1, bump(e, nn, opens[0]) + bump(e, nn, opens[1]));

  let rs = p.seed * 2654435761;
  const rnd = (): number => {
    rs = (Math.imul(rs ^ (rs >>> 15), 2246822519) + 0x9e3779b9) | 0;
    return ((rs ^ (rs >>> 13)) >>> 0) / 4294967295;
  };
  const uvOf = (e: number, nn: number): [number, number] => [(e - w0) / p.tile, (nn - s0) / p.tile];
  const massAt = (e: number, nn: number): number => {
    const [u, v] = uvOf(e, nn);
    return ramp(0.47, 0.6, fbm(u + 0.07 * (fbm(u, v, 3, 3, p.seed + 71) - 0.5), v + 0.07 * (fbm(u, v, 3, 3, p.seed + 91) - 0.5), 5, 5, p.seed) + lay(e, nn));
  };
  for (let tries = 0; tries < 4000 && holes.length < COUNT; tries++) {
    const e = p.centre[0] + (rnd() - 0.5) * 44000;
    const nn = p.centre[1] + (rnd() - 0.5) * 38000;
    const r = 230 + rnd() * 170;
    const w = 0.55 + rnd() * 0.45;
    if (massAt(e, nn) < 0.9) continue;
    if (holes.some((h) => Math.hypot(h.e - e, h.n - nn) < 3200)) continue;
    holes.push({ e, n: nn, r, w });
  }

  // ---- the field
  const thick = new Float32Array(n * n);
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    const nn = s0 + (j + 0.5) * cell;
    for (let i = 0; i < n; i++) {
      const e = w0 + (i + 0.5) * cell;
      const [u, v] = uvOf(e, nn);
      const wu = fbm(u, v, 3, 3, p.seed + 71) - 0.5;
      const wv = fbm(u, v, 3, 3, p.seed + 91) - 0.5;
      const mass = ramp(0.47, 0.6, fbm(u + 0.07 * wu, v + 0.07 * wv, 5, 5, p.seed) + lay(e, nn));
      // billows: the deck's own lumps, which also fray a mass's edge
      const bill = fbm(u + 0.02 * wv, v + 0.02 * wu, 24, 4, p.seed + 131);
      let t = mass * (0.25 + 1.1 * bill) * (0.35 + 0.65 * mass);
      // the holes, their rims frayed by the same lumps
      const fe = e + (bill - 0.5) * 260;
      const fn = nn + (wu + wv) * 420;
      for (const h of holes) {
        const dx = fe - h.e;
        const dy = fn - h.n;
        const q = (dx * dx + dy * dy) / (h.r * h.r);
        if (q < 9) t *= 1 - Math.exp(-q);
      }
      t = Math.min(1, Math.max(0, t));
      const k = j * n + i;
      thick[k] = t;
      data[k * 4] = Math.round(255 * (1 - ramp(0.04, 0.4, t)));
      data[k * 4 + 1] = Math.round(255 * t);
      // the veil: long soft streaks along the upper wind
      // (whole multiples of u and v only: the field must repeat without a seam)
      data[k * 4 + 2] = Math.round(255 * fbm(u + v, 4 * v - u, 3, 4, p.seed + 211));
    }
  }
  blur(thick, n, Math.round(750 / cell));
  for (let k = 0; k < n * n; k++) data[k * 4 + 3] = Math.round(255 * Math.min(1, thick[k]));

  const tex = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType);
  tex.name = 'wyoming cloud field';
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.colorSpace = NoColorSpace;
  tex.needsUpdate = true;

  const drift = uniform(new Vector2());
  const beam = uniform(new Vector3(...p.beam));
  const rows = holes.map(() => new Vector4());
  const shafts = uniformArray(rows);
  const at = (en: N): N => texture(tex, en.sub(drift).sub(vec2(w0, s0)).div(p.tile));
  const over = (P: N): N => P.xy.add(beam.xy.mul(P.z.negate().add(p.deck).div(beam.z)));

  const share = (e: number, nn: number, up: number, t: number): number => {
    const k = (p.deck - up) / p.beam[2];
    const x = (e + p.beam[0] * k - p.wind[0] * t - w0) / cell - 0.5;
    const y = (nn + p.beam[1] * k - p.wind[1] * t - s0) / cell - 0.5;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const g = (ii: number, jj: number): number => data[((((jj % n) + n) % n) * n + (((ii % n) + n) % n)) * 4] / 255;
    const fx = x - i;
    const fy = y - j;
    return (g(i, j) * (1 - fx) + g(i + 1, j) * fx) * (1 - fy) + (g(i, j + 1) * (1 - fx) + g(i + 1, j + 1) * fx) * fy;
  };

  const update = (t: number): void => {
    drift.value.set(p.wind[0] * t, p.wind[1] * t);
    const half = p.tile / 2;
    holes.forEach((h, k) => {
      // the hole now, wrapped as the field wraps; its shaft is let go well before the wrap
      const de = ((((h.e + p.wind[0] * t - p.centre[0] + half) % p.tile) + p.tile) % p.tile) - half;
      const dn = ((((h.n + p.wind[1] * t - p.centre[1] + half) % p.tile) + p.tile) % p.tile) - half;
      const far = 1 - ramp(21000, 29000, Math.hypot(de, dn));
      rows[k].set(p.centre[0] + de - lean[0], p.centre[1] + dn - lean[1], 1 / (h.r * h.r), h.w * far);
    });
  };
  update(0);

  return { kind: 'deck', params: p, texture: tex, holes, drift, beam, shafts, count: holes.length, at, over, share, update, dispose: () => tex.dispose() };
}
