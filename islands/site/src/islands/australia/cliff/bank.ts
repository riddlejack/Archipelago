// THE SHOULDER (November 6, builder australia-polish-bank): where the cliff's bank over the cap is heath and where it
// is bare red-brown soil, per station of each wall. cliff.ts plants the bank by it and the material paints it by it.
//
// Before, the bank (make_face.py: the steep soil slope from the cap's top to the clifftop's crest, 50 to 62 degrees,
// a median 8 m tall beyond his frame) carried clumps over about three fifths of it, painted red-brown with a little
// green: from the boardwalk toward the stacks, from the clifftop wide and from the sea it read as a brown shoulder
// along the whole brink (Jack, October 9: "they look like a rock covered with a couple twigs"). His cover reads
// otherwise. Cast through the solved camera (cliff/bank_cover.py, bank-cover.json), the bank in his frame is two
// things: the far stretch of his promontory (stations 383 to 455, the bank 6 to 11 m tall) is a slip, red-brown soil
// over two thirds of it with grey-green shrubs scattered on it and the heath along its crest; the near stretch (338
// to 382, the bank 2 to 4 m) is heath to the brink, soil 6% of it. His far cliffs beyond (1 to 2 km off) show a thin
// dark rim, no shoulder. So the bank is heath, closed to the cap, wherever it has not slipped; it has slipped where
// his cover shows it (measured, his frame) and, beyond his frame, over a share of the wall in stretches tens of metres
// long (modelled: SLIPS).
//
// Lab: ?shoulder=heath (the default: slips over SLIPS.heath of the wall beyond his frame), ?shoulder=slips (over
// SLIPS.slips: a more weathered coast), ?shoulder=open (as before November 6: the bank's clumps over three fifths of
// it, the brown paint, the heath's brink band as the closed heath left it).
import { DataTexture, LinearFilter, RGBAFormat, UnsignedByteType } from 'three/webgpu';
import cover from './bank-cover.json';
import { FIELD, field, type Wall } from './face';

export type Shoulder = 'heath' | 'slips' | 'open';
export const SHOULDERS: readonly Shoulder[] = ['heath', 'slips', 'open'];
export function shoulderOf(q: URLSearchParams): Shoulder {
  const v = q.get('shoulder');
  return (SHOULDERS as readonly string[]).includes(v ?? '') ? (v as Shoulder) : 'heath';
}

/** The share of each wall beyond his frame that has slipped (modelled). His far cliffs show a thin dark rim, no
 *  shoulder; his frame has one slip 72 m long in 120. */
export const SLIPS: Record<Exclude<Shoulder, 'open'>, number> = { heath: 0.16, slips: 0.34 };
/** His cover's soil share on the bank (bank-cover.json) that reads as a slip: 0 at the first, 1 at the second. */
const SOIL_SLIP: [number, number] = [0.12, 0.5];
/** Stations over which his measured stretch hands over to the model at each end, and how far beyond his frame the
 *  model's slips are held off (his vantage sees the wall's next 30 m past the near end of his frame at its edge). */
const HAND = 8;
const HOLD = 30;
/** His eye (arrival.ts VANTAGE), and how near it the model puts no slip: the lookout's headland, where visitors stand
 *  and look down its walls, is heath to its brink as his cover's foreground (his own ledge) is. */
export const EYE: [number, number] = [361.547, -116.763];
const HOLD_EYE: [number, number] = [140, 180];

function ramp(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
function hash1(i: number, seed: number): number {
  let h = (Math.imul(i | 0, 374761393) ^ Math.imul(seed | 0, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth value noise along a line, 0..1. */
function vn1(t: number, seed: number): number {
  const i = Math.floor(t);
  const f = t - i;
  const u = f * f * (3 - 2 * f);
  return hash1(i, seed) * (1 - u) + hash1(i + 1, seed) * u;
}

/**
 * The bank's bare share per station of a wall, 0 (heath to the cap) to 1 (his slip: soil with shrubs scattered on
 * it), on the lookout cut his cover's where it sees the wall. Null with ?shoulder=open.
 */
export function bankBare(w: Wall, mode: Shoulder, cut: 'lookout' | 'near'): Float32Array | null {
  if (mode === 'open') return null;
  const n = w.n;
  // the model: noise along the wall at about 60 and 19 m, held off his eye on the lookout cut, its threshold the
  // quantile that leaves SLIPS of the wall where it may slip
  const v = new Float32Array(n);
  const seed = 20261106 + w.index * 17;
  const lookout = cut === 'lookout';
  const away = (s: number): number => (lookout ? ramp(HOLD_EYE[0], HOLD_EYE[1], Math.hypot(field(w, s, FIELD.x) - EYE[0], field(w, s, FIELD.z) - EYE[1])) : 1);
  const may: number[] = [];
  for (let s = 0; s < n; s++) {
    v[s] = vn1(s / 60, seed) * 0.68 + vn1(s / 19 + 7.3, seed + 1) * 0.32;
    if (away(s) > 0.5 && field(w, s, FIELD.fade) < 0.3) may.push(v[s]);
  }
  may.sort((a, b) => a - b);
  const q = may.length ? may[Math.min(may.length - 1, Math.floor(may.length * (1 - SLIPS[mode])))] : 2;
  const out = new Float32Array(n);
  for (let s = 0; s < n; s++) out[s] = ramp(q - 0.025, q + 0.025, v[s]) * away(s);
  // his frame: measured
  const his = cut === 'lookout' && cover.wall === w.name;
  if (his) {
    const s0 = cover.s0;
    const s1 = s0 + cover.soil.length - 1;
    for (let s = 0; s < n; s++) {
      // the model held off near his frame, then handing over
      const gap = s < s0 ? s0 - s : s > s1 ? s - s1 : 0;
      const keepModel = gap === 0 ? 0 : ramp(HOLD, HOLD + 20, gap);
      const k = Math.min(s1, Math.max(s0, s));
      const meas = ramp(SOIL_SLIP[0], SOIL_SLIP[1], cover.soil[k - s0]) * (1 - ramp(0, HAND, gap));
      out[s] = Math.max(meas, out[s] * keepModel);
    }
  }
  // nothing bare where the face relaxes onto the bake's wall at the cut planes (no plants there either)
  for (let s = 0; s < n; s++) out[s] *= 1 - ramp(0.2, 0.6, field(w, s, FIELD.fade));
  return out;
}

/** His frame's lower left on the lookout cut: the headland's brink 12 to 20 m ahead of him and left of his line of
 *  sight (his cover's lower left is the beach below it; the closer heath there stood into the frame's corner). The
 *  shoulder's own clumps are kept off it, the bank's stream clumps keep the lip's height there (heath/kit.ts), and the
 *  lip's heath is grass there (heath.ts FOREGROUND, a clearing). */
export const FACING: [number, number] = [-0.9555, 0.2949];
/** The same as a heath clearing (field.ts Clearing): from his eye, 20 degrees left of his line of sight, 24 either
 *  side, 26 m out: only grass. */
export const FOREGROUND = { x: EYE[0], z: EYE[1], radius: 0, facing: [-0.797, 0.604] as [number, number], reach: 26, half: 0.42 };
export function hisForeground(x: number, z: number): boolean {
  const dx = x - EYE[0];
  const dz = z - EYE[1];
  const d = Math.hypot(dx, dz);
  if (d > 26 || d < 1) return false;
  const ahead = (dx * FACING[0] + dz * FACING[1]) / d;
  // (left of his line of sight: his right vector is (-fz, fx))
  const right = (dx * -FACING[1] + dz * FACING[0]) / d;
  return ahead > 0.5 && right < 0.1;
}

/** The bare share as a texture for the material: a row per wall, a texel per station (red, 0..255). */
export function bareTexture(walls: Wall[], bare: (Float32Array | null)[]): { texture: DataTexture; width: number; rows: number } | null {
  if (bare.every((b) => !b)) return null;
  const width = Math.max(...walls.map((w) => w.n));
  const data = new Uint8Array(width * walls.length * 4);
  walls.forEach((w, j) => {
    const b = bare[j];
    if (b) for (let s = 0; s < w.n; s++) data[(j * width + s) * 4] = Math.round(b[s] * 255);
  });
  const t = new DataTexture(data, width, walls.length, RGBAFormat, UnsignedByteType);
  t.name = 'australia cliff bank bare';
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return { texture: t, width, rows: walls.length };
}

/** The share of a wall's stations (off the cut planes) at least half bare: for the lab report. */
export function bareShare(w: Wall, b: Float32Array | null): number {
  if (!b) return NaN;
  let k = 0;
  let m = 0;
  for (let s = 0; s < w.n; s++) {
    if (field(w, s, FIELD.fade) > 0.3) continue;
    m++;
    if (b[s] >= 0.5) k++;
  }
  return m ? k / m : 0;
}
