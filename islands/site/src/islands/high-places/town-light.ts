// THE TOWN'S SKY (Jack, November 23, on the photography film: "There's no visible or visual difference between this
// side of the church and the other ... the lighting is just flat across everything. We have no light physics here.").
//
// At 07:03 the whole village is in the Sarstein's shadow (the sun, 10.4 degrees up at bearing 80, is behind a ridge
// 16 to 20 degrees high from the church; light.png gives the church its first sun at 07:29). So what models a wall in
// his photograph is the light from everything else it faces: the sky over the Sarstein, bright and warm where the sun
// is just behind it; the lake; and the mountain wall behind the town, 36 to 40 degrees high, lit above and dark at its
// foot. In the stack the tower's face turned to the lake and the sun's side of the sky (east) is brighter and whiter
// than its face turned to the camera (north): 212,216,219 against 168,193,195. The island lit every wall with the
// same sky from every bearing (the dome's band holds his phone's dawn blue at every bearing, light.ts), so both faces
// came out 119,152,166 and 122,156,169.
//
// Here: what the village sees in every direction (town-sky.json, tools/town-sky-bake.mjs: open sky, the valley's
// ground with its facing, cover and the minute the sun reaches it, or the lake), lit as the island lights everything
// else at that minute, summed into the light a surface facing any way receives (spherical harmonics to second order,
// Ramamoorthi and Hanrahan 2001: nine colours, a handful of multiply-adds a pixel). The sky's radiance is the dome's
// (his band, at the island's level) shaped by the CIE standard clear sky (ISO 15469, type 12): brighter round the sun
// (its indicatrix, kept to the band's mean at each height, so the band he measured is unchanged on average) and darker
// toward the zenith (its gradation). The ground's is its albedo under the island's own sun (when the sun has reached it)
// and sky. The lake's is the mirror's (Fresnel for water) over a dark body.
import * as THREE from 'three/webgpu';

export interface TownSky {
  eye: [number, number, number];
  az: number;
  el: number;
  el_from_deg: number;
  el_step_deg: number;
  stride: number;
  data: string;
}
export interface TownTable {
  doc: TownSky;
  bytes: Uint8Array;
  /** per direction: unit vector (slab frame: x north, y up, z east), solid angle */
  dirs: Float32Array;
  omega: Float32Array;
}

export function townTable(doc: TownSky): TownTable {
  const bin = atob(doc.data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const n = doc.az * doc.el;
  const dirs = new Float32Array(n * 3);
  const omega = new Float32Array(n);
  const dAz = (2 * Math.PI) / doc.az, dEl = (doc.el_step_deg * Math.PI) / 180;
  for (let a = 0; a < doc.az; a++) {
    const b = ((a + 0.5) / doc.az) * 2 * Math.PI;
    for (let e = 0; e < doc.el; e++) {
      const el = ((doc.el_from_deg + e * doc.el_step_deg) * Math.PI) / 180;
      const i = a * doc.el + e;
      dirs[i * 3] = Math.cos(b) * Math.cos(el);
      dirs[i * 3 + 1] = Math.sin(el);
      dirs[i * 3 + 2] = Math.sin(b) * Math.cos(el);
      // the bin's solid angle: (sin(top) - sin(bottom)) * dAz
      const lo = Math.max(-Math.PI / 2, el - dEl / 2), hi = Math.min(Math.PI / 2, el + dEl / 2);
      omega[i] = (Math.sin(hi) - Math.sin(lo)) * dAz;
    }
  }
  return { doc, bytes, dirs, omega };
}

/** The nine real spherical harmonics to second order at a unit direction (any orthonormal axes: the same on the GPU). */
export function shBasis(x: number, y: number, z: number, out: number[] = new Array(9)): number[] {
  out[0] = 0.282095;
  out[1] = 0.488603 * y;
  out[2] = 0.488603 * z;
  out[3] = 0.488603 * x;
  out[4] = 1.092548 * x * y;
  out[5] = 1.092548 * y * z;
  out[6] = 0.315392 * (3 * z * z - 1);
  out[7] = 1.092548 * x * z;
  out[8] = 0.546274 * (x * x - y * y);
  return out;
}
/** the cosine lobe's convolution per band (A0 = pi, A1 = 2 pi / 3, A2 = pi / 4), over pi: ambient = E / pi, as Env's */
const BAND = [1, 2 / 3, 2 / 3, 2 / 3, 1 / 4, 1 / 4, 1 / 4, 1 / 4, 1 / 4];

/** The CIE standard clear sky, type 12 (ISO 15469 / CIE S 011): the indicatrix f(gamma) at an angle from the sun, and
 *  the gradation phi(Z) at a zenith angle. f(90 degrees) = 1. */
const CIE = { a: -1, b: -0.32, c: 10, d: -3, e: 0.45 };
const indicatrix = (g: number) => 1 + CIE.c * (Math.exp(CIE.d * g) - Math.exp((CIE.d * Math.PI) / 2)) + CIE.e * Math.cos(g) ** 2;
const gradation = (sinEl: number) => 1 + CIE.a * Math.exp(CIE.b / Math.max(0.035, sinEl));

export interface TownLightIn {
  /** unit, toward the sun (slab frame) */
  sun: THREE.Vector3;
  /** the sun's light on a face square to it (Env.uSunColor) */
  sunColor: THREE.Color;
  /** the sky on a face turned up, E / pi (Env.uSky) */
  sky: THREE.Color;
  /** the dome's radiance in a direction at the island's level (linear), or null: the island's sky colour */
  dome: ((d: readonly number[]) => [number, number, number]) | null;
  /** minutes after 06:00 */
  minute: number;
  /** the leaves', meadows' and rock's albedo (linear) */
  albedo: { forest: readonly number[]; meadow: readonly number[]; bare: readonly number[] };
  /** how much of the clear sky's brightening round the sun to keep (1: the CIE sky) */
  circum: number;
  /** the dome's height his band holds (its hue above this is taken from it) */
  bandTop: number;
  /** the direction his band's sky was photographed in (unit, slab frame) */
  ref: THREE.Vector3;
  /** the sky's level: 'total' keeps the island's sky light on a face turned up (the shape only spreads it), 'ref' the
   *  band's level the way he photographed (THE SKY'S LEVEL, below) */
  norm: 'total' | 'ref';
}

/** The town's ambient light as nine colours (27 floats): ambient(n) = sum c_k Y_k(n), E / pi. */
export function townSH(t: TownTable, p: TownLightIn): Float32Array {
  const { doc, bytes, dirs, omega } = t;
  const n = doc.az * doc.el;
  const rad = new Float32Array(n * 3);
  const s = p.sun;
  const sunLum = 0.2126 * p.sunColor.r + 0.7152 * p.sunColor.g + 0.0722 * p.sunColor.b;
  const tint = [p.sunColor.r / sunLum, p.sunColor.g / sunLum, p.sunColor.b / sunLum];
  // The dome's band is his phone's sky as it looked the way he photographed (light.ts: 0428-002, toward the town,
  // away from the sun), so the indicatrix is taken relative to that direction (`ref`): there the sky keeps the colour
  // he measured, toward the sun it brightens, away from it it dims, as a clear sky does.
  const fRef = indicatrix(Math.acos(Math.min(1, Math.max(-1, p.ref.x * s.x + p.ref.y * s.y + p.ref.z * s.z))));
  const bandSin = Math.sin(p.bandTop);
  const sky = (i: number, _e: number, out: number[]) => {
    const dx = dirs[i * 3], dy = Math.max(0.035, dirs[i * 3 + 1]), dz = dirs[i * 3 + 2];
    // the dome's hue from his band (at most bandTop up), its level by the clear sky's gradation from the band's
    let base: number[];
    if (p.dome) {
      const yb = Math.min(dy, bandSin), hb = Math.sqrt(1 - yb * yb), hd = Math.hypot(dx, dz) || 1;
      base = p.dome([(dx / hd) * hb, yb, (dz / hd) * hb]);
    } else base = [p.sky.r, p.sky.g, p.sky.b];
    const g = dy > bandSin ? gradation(dy) / gradation(bandSin) : 1;
    const cg = dx * s.x + dirs[i * 3 + 1] * s.y + dz * s.z;
    const r = 1 + p.circum * (indicatrix(Math.acos(Math.min(1, Math.max(-1, cg)))) / fRef - 1);
    const lum = 0.2126 * base[0] + 0.7152 * base[1] + 0.0722 * base[2];
    for (let c = 0; c < 3; c++) out[c] = g * (r <= 1 ? base[c] * r : base[c] + (r - 1) * lum * tint[c]);
  };
  // THE SKY'S LEVEL. The island's sky light is calibrated as a whole (Env.uSky: the light on a face turned up, from
  // the whole sky, matched against his leaves and meadows). The clear sky's shape round the sun spreads that light
  // unevenly over the sky; it does not add to it. So (norm 'total') the shaped sky is scaled until, unblocked by the
  // valley, it would give a face turned up exactly uSky: then the valley's walls take their share of it away. ('ref'
  // keeps the band's measured level in the direction he photographed, and lets the glow round the sun add to it: it
  // washed the roofs out once the sun had cleared the Sarstein.)
  let kSky = 1;
  if (p.norm === 'total') {
    let acc = 0;
    const tmpS = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const dy = dirs[i * 3 + 1];
      if (dy <= 0) continue;
      sky(i, 0, tmpS);
      acc += (0.2126 * tmpS[0] + 0.7152 * tmpS[1] + 0.0722 * tmpS[2]) * dy * omega[i] / Math.PI;
    }
    const want = 0.2126 * p.sky.r + 0.7152 * p.sky.g + 0.0722 * p.sky.b;
    kSky = acc > 1e-6 ? want / acc : 1;
  }
  const sunCode = (p.minute * 254) / 150;
  const ground = (o: number, out: number[]) => {
    const nx = bytes[o + 2] / 127.5 - 1, ny = bytes[o + 3] / 127.5 - 1, nz = bytes[o + 4] / 127.5 - 1;
    const f = bytes[o + 5] / 255, m = bytes[o + 6] / 255, b = bytes[o + 7] / 255;
    const code = bytes[o + 1];
    // the sun's disc takes about three minutes to clear a ridge (Env.sunlit)
    const lit = code >= 255 ? 0 : Math.min(1, Math.max(0, (sunCode - (code - 2.5)) / 5));
    const nl = Math.max(0, nx * s.x + ny * s.y + nz * s.z) * lit;
    const up = (1 + ny) / 2;
    for (let c = 0; c < 3; c++) {
      const alb = f * p.albedo.forest[c] + m * p.albedo.meadow[c] + b * p.albedo.bare[c];
      const sc = c === 0 ? p.sunColor.r : c === 1 ? p.sunColor.g : p.sunColor.b;
      const kc = c === 0 ? p.sky.r : c === 1 ? p.sky.g : p.sky.b;
      out[c] = alb * (sc * nl + kc * up);
    }
  };
  const tmp = [0, 0, 0];
  // the sky and the ground first, then the lake, which mirrors them
  for (let a = 0; a < doc.az; a++) {
    for (let e = 0; e < doc.el; e++) {
      const i = a * doc.el + e, o = i * doc.stride;
      const kind = bytes[o];
      if (kind === 0) { sky(i, e, tmp); tmp[0] *= kSky; tmp[1] *= kSky; tmp[2] *= kSky; }
      else if (kind === 1) ground(o, tmp);
      else continue;
      rad[i * 3] = tmp[0]; rad[i * 3 + 1] = tmp[1]; rad[i * 3 + 2] = tmp[2];
    }
  }
  // the lake: the mirror's direction is the same bearing at the opposite height (the bins are symmetric about level)
  for (let a = 0; a < doc.az; a++) {
    for (let e = 0; e < doc.el; e++) {
      const i = a * doc.el + e, o = i * doc.stride;
      if (bytes[o] !== 2) continue;
      const m = a * doc.el + (doc.el - 1 - e);
      const mirrored = bytes[m * doc.stride] === 2 ? [0, 0, 0] : [rad[m * 3], rad[m * 3 + 1], rad[m * 3 + 2]];
      const cos = Math.abs(dirs[i * 3 + 1]);
      const F = 0.02 + 0.98 * Math.pow(1 - cos, 5);
      // the water's own body: deep, a little green-blue, lit by the sky
      const body = [0.02 * p.sky.r, 0.03 * p.sky.g, 0.03 * p.sky.b];
      for (let c = 0; c < 3; c++) rad[i * 3 + c] = F * mirrored[c] + (1 - F) * body[c];
    }
  }
  const out = new Float32Array(27);
  const Y: number[] = new Array(9);
  for (let i = 0; i < n; i++) {
    shBasis(dirs[i * 3], dirs[i * 3 + 1], dirs[i * 3 + 2], Y);
    const w = omega[i]; // (L_lm = sum L Y dOmega; BAND carries A_l / pi)
    for (let k = 0; k < 9; k++) {
      const yk = Y[k] * w * BAND[k];
      out[k * 3] += rad[i * 3] * yk;
      out[k * 3 + 1] += rad[i * 3 + 1] * yk;
      out[k * 3 + 2] += rad[i * 3 + 2] * yk;
    }
  }
  return out;
}


/** ambient(n) on the CPU from townSH's colours (for checks) */
export function townAmbientAt(sh: Float32Array, x: number, y: number, z: number): [number, number, number] {
  const Y = shBasis(x, y, z);
  const o: [number, number, number] = [0, 0, 0];
  for (let k = 0; k < 9; k++) for (let c = 0; c < 3; c++) o[c] += sh[k * 3 + c] * Y[k];
  return [Math.max(0, o[0]), Math.max(0, o[1]), Math.max(0, o[2])];
}
