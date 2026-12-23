// Sounds worked out number by number, with no recording behind any of them. This file has the tools: a throat that sings notes,
// noise, resonances, and a way to make a stretch that goes round without a seam. What sings with them is in sound-birds.ts,
// sound-town.ts and sound-wild.ts; all of it runs aside (aside.ts), so nothing here may bring in three.
import { mulberry } from './random';

export type Rand = () => number;
/** A peak in what a throat or a box lets through: Hz, how wide in octaves, how strong. */
export type Peak = readonly [number, number, number];

/** One note, of a bird, a beast, a horn or a bell. */
export interface Note {
  /** when it begins and how long it lasts, seconds */ t: number; d: number;
  /** how its pitch goes, Hz, at even steps from beginning to end */ f: readonly number[];
  /** how strong each harmonic is, the first first; a number: so many of them, each weaker by its order */ h?: readonly number[] | number;
  /** what the body makes of them; without it all pass alike */ body?: readonly Peak[]; /** and how much passes besides the peaks */ bare?: number;
  /** a rasp: the voice let through in pulses, Hz and how deep 0..1 */ rough?: readonly [number, number];
  /** the share of it that is breath and not tone */ hiss?: number;
  /** a tremble of the pitch: Hz and the share of it */ vib?: readonly [number, number];
  /** seconds it takes to come and to go */ a?: number; r?: number;
  /** how loud; and by how it swells at even steps, if not evenly */ g?: number; e?: readonly number[];
}

export const TAU = Math.PI * 2;
export const seconds = (s: number, rate: number): Float32Array => new Float32Array(Math.ceil(s * rate));
export const pick = <T>(r: Rand, a: readonly T[]): T => a[Math.min(a.length - 1, Math.floor(r() * a.length))];
export const between = (r: Rand, a: number, b: number): number => a + (b - a) * r();

/** A value from a few at even steps, eased from one to the next. */
export function bend(p: readonly number[], u: number): number {
  const n = p.length - 1;
  if (n < 1) return p[0];
  const v = Math.max(0, Math.min(0.99999, u)) * n, i = Math.floor(v), k = v - i, at = (j: number): number => p[Math.max(0, Math.min(n, j))];
  // (Catmull and Rom's curve: it goes through all of them and has no corners)
  const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
  return Math.max(Math.min(b, c) * 0.9, Math.min(Math.max(b, c) * 1.1, b + 0.5 * k * (c - a + k * (2 * a - 5 * b + 4 * c - d + k * (3 * (b - c) + d - a)))));
}

/** A resonance that may be moved while it sounds: low, middle and high of what is put in. (Zavalishin's.) */
export class Band {
  low = 0; mid = 0; high = 0;
  private x = 0; private y = 0; private g = 0; private k = 1; private c = 0;
  constructor(private readonly rate: number, hz: number, q = 0.7) { this.to(hz, q); }
  to(hz: number, q = 1 / this.k): this { this.g = Math.tan((Math.PI * Math.min(hz, this.rate * 0.46)) / this.rate); this.k = 1 / q; this.c = 1 / (1 + this.g * (this.g + this.k)); return this; }
  put(v: number): this {
    const h = (v - (this.g + this.k) * this.x - this.y) * this.c, m = this.g * h + this.x, l = this.g * m + this.y;
    this.x = this.g * h + m; this.y = this.g * m + l;
    this.high = h; this.mid = m * this.k; this.low = l;
    return this;
  }
}

/** Noise as strong in every octave (Kellet's filter). */
export function pink(r: Rand): () => number {
  let a = 0, b = 0, c = 0;
  return () => { const w = r() * 2 - 1; a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913; return (a + b + c + w * 0.1848) * 0.2; };
}

/** How far a note is open, k of the way through: up and down along a half cosine, so that it never clicks. */
const swell = (s: number, d: number, a: number, r: number): number => { const u = s < a ? s / a : s > d - r ? (d - s) / r : 1; return u >= 1 ? 1 : u <= 0 ? 0 : 0.5 - 0.5 * Math.cos(Math.PI * u); };

/** Sing the notes into `out`, on top of what is there. */
export function sing(out: Float32Array, rate: number, notes: readonly Note[], r: Rand): Float32Array {
  const STEP = 32, top = rate * 0.42;
  for (const n of notes) {
    const len = Math.floor(n.d * rate), from = Math.floor(n.t * rate), a = Math.min(n.a ?? 0.012, n.d / 2), z = Math.min(n.r ?? 0.03, n.d / 2), g = n.g ?? 1, hiss = n.hiss ?? 0;
    const most = typeof n.h === 'number' ? n.h : n.h?.length ?? 1, H = Array.from({ length: most }, (_, i) => (typeof n.h === 'object' ? n.h[i] : 1 / (i + 1))), now = new Float64Array(most);
    const through = (hz: number): number => (n.body ? n.body.reduce((s, [f, w, k]) => s + k * Math.exp(-((Math.log2(hz / f) / w) ** 2)), n.bare ?? 0.06) : 1);
    const breath = hiss ? (n.body ?? [[bend(n.f, 0.5) * 1.5, 0.5, 1] as Peak]).map(([f, w, k]) => ({ b: new Band(rate, f, Math.max(0.7, 0.9 / w)), k, f })) : [];
    const own = 1 + (r() - 0.5) * 0.03; // (nobody sings a note the same twice)
    let ph = r(), wander = 0, rub = r(), jolt = 0, f = 0, open = 0;
    for (let i = 0; i < len; i++) {
      const s = i / rate, u = i / len;
      if (i % STEP === 0) {
        wander += (r() - 0.5) * 0.004 - wander * 0.06;
        f = bend(n.f, u) * own * (1 + wander) * (n.vib ? 1 + n.vib[1] * Math.sin(TAU * n.vib[0] * s) : 1);
        for (let k = 0; k < most; k++) { const hz = f * (k + 1); now[k] = hz > top ? 0 : H[k] * through(hz) * Math.min(1, (top - hz) / 2000 + 0.02); }
        if (!n.body) for (const q of breath) q.b.to(f * 1.2);
        open = n.e ? bend(n.e, u) : 1;
        jolt = 0.8 + r() * 0.4;
      }
      ph += f / rate;
      if (ph > 1e4) ph -= 1e4;
      let v = 0;
      for (let k = 0; k < most; k++) if (now[k] > 1e-4) v += Math.sin(TAU * ph * (k + 1)) * now[k];
      if (hiss) { const w = r() * 2 - 1; let b = 0; for (const q of breath) b += q.b.put(w).mid * q.k; v = v * (1 - hiss) + b * hiss * 2.6; }
      if (n.rough) { rub += (n.rough[0] * jolt) / rate; const p = 0.5 + 0.5 * Math.cos(TAU * rub); v *= 1 - n.rough[1] * (1 - p * p); }
      const at = from + i;
      if (at >= 0 && at < out.length) out[at] += v * g * open * swell(s, n.d, a, z);
    }
  }
  return out;
}

/** Something struck: tones that die away, each Hz, how strong, and seconds to a thousandth. Goes round the end of `out` if `round`. */
export function strike(out: Float32Array, rate: number, t: number, tones: readonly (readonly [number, number, number])[], g = 1, round = false, r: Rand = () => 0.25): void {
  const from = Math.floor(t * rate);
  for (const [hz, k, ring] of tones) {
    if (hz > rate * 0.45) continue;
    // two numbers turned round each other: no sine is worked out for each sample
    const w = (TAU * hz) / rate, fall = Math.exp(-6.9 / (ring * rate)), c = Math.cos(w) * fall, s = Math.sin(w) * fall, n = Math.min(Math.floor(ring * rate * 1.15), round ? out.length : out.length - from);
    let x = Math.cos(r() * TAU) * k * g, y = Math.sin(r() * TAU) * k * g;
    const soft = Math.max(8, Math.min(n / 4, rate * Math.min(0.0025, 0.5 / hz)));
    for (let i = 0; i < n; i++) { const q = x * c - y * s; y = x * s + y * c; x = q; const j = from + i; out[round ? j % out.length : j] += i < soft ? (y * i) / soft : i > n - 200 ? (y * (n - i)) / 200 : y; }
  }
}

/** A puff of noise: when, how long, through what, how strong. */
export function puff(out: Float32Array, rate: number, r: Rand, t: number, d: number, hz: number, q: number, g: number, round = false, a = 0.15): void {
  const b = new Band(rate, hz, q), n = Math.floor(d * rate), from = Math.floor(t * rate);
  for (let i = 0; i < n; i++) { const u = i / n, e = (u < a ? 0.5 - 0.5 * Math.cos((Math.PI * u) / a) : (1 - (u - a) / (1 - a)) ** 2.2), j = from + i; if (round || j < out.length) out[j % out.length] += b.put(r() * 2 - 1).mid * e * g; }
}

/** Make a stretch go round: `make` is asked for a little more than is wanted, and its end is laid under its beginning. */
export function ring(s: number, rate: number, make: (out: Float32Array) => void, over = 0.5): Float32Array {
  const n = Math.floor(s * rate), x = Math.floor(over * rate), all = new Float32Array(n + x);
  make(all);
  const out = all.slice(0, n);
  for (let i = 0; i < x; i++) { const u = i / x; out[i] = all[i] * Math.sin((u * Math.PI) / 2) + all[n + i] * Math.cos((u * Math.PI) / 2); }
  return out;
}

/** What an ear makes of it, roughly: little of what lies under some hundreds of Hz. The loudest eighth of a second, or all of it. */
export function loudness(chans: readonly Float32Array[], rate: number, whole: boolean): number {
  const k = Math.exp((-TAU * 420) / rate), W = whole ? chans[0].length : Math.min(chans[0].length, Math.floor(rate / 8));
  let top = 0;
  for (const c of chans) {
    let x = 0, y = 0, s = 0, n = 0;
    for (let i = 0; i < c.length; i++) { y = k * (y + c[i] - x); x = c[i]; s += y * y + 0.02 * x * x; if (++n === W) { top = Math.max(top, s / n); s = n = 0; } }
  }
  return Math.sqrt(top);
}

/** Every sound as loud as every other to the ear, so that how loud it is there can be told in decibels (sound-who.ts); nothing lies off the middle, and nothing goes over. */
export function even(chans: Float32Array[], rate: number, whole: boolean, want = 0.12): Float32Array[] {
  for (const c of chans) { const k = Math.exp((-TAU * 22) / rate); let x = 0, y = 0; if (!whole) for (let i = 0; i < c.length; i++) { y = k * (y + c[i] - x); x = c[i]; c[i] = y; } else { let m = 0; for (const v of c) m += v; m /= c.length; for (let i = 0; i < c.length; i++) c[i] -= m; } }
  let peak = 0;
  for (const c of chans) for (const v of c) peak = Math.max(peak, Math.abs(v));
  const g = Math.min(want / (loudness(chans, rate, whole) || 1), 0.98 / (peak || 1));
  for (const c of chans) for (let i = 0; i < c.length; i++) c[i] *= g;
  return chans;
}

export const rand = (seed: number): Rand => { const r = mulberry(seed * 7919 + 101); r(); return r; };
