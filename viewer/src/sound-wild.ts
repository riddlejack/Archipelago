// Wind, leaves, rain, water, and what chirps in the grass: sounds without a throat.
import { Band, TAU, between, pink, puff, ring, seconds, sing, strike, type Rand } from './sound-sums';

/** Air going by: what is under it is the ear's own, what is over it the edges of things. How loud and how bright is for whoever plays it. */
const wind = (rate: number, r: Rand): Float32Array => ring(11, rate, (o) => { const n = pink(r), a = new Band(rate, 60, 0.6); for (let i = 0; i < o.length; i++) o[i] = a.put(n()).high; }, 1);
/** Leaves: a great many small dry touches, in flurries. */
const leaves = (rate: number, r: Rand): Float32Array => {
  const o = ring(9, rate, (q) => { const a = new Band(rate, 3600, 0.55), b = new Band(rate, 1500, 0.6); let g = 0.5, to = 0.5; for (let i = 0; i < q.length; i++) { if (i % 2400 === 0) to = 0.25 + r() ** 1.5 * 1.1; g += (to - g) * 0.0003; const w = r() * 2 - 1; q[i] = (a.put(w).mid + b.put(w).mid * 0.35) * g * 0.55; } }, 1);
  for (let k = 0; k < 5200; k++) { const t = r() * 9; puff(o, rate, r, t, between(r, 0.003, 0.014), between(r, 2200, 7800), 1.3, r() ** 3 * 0.9 * (0.4 + Math.sin(t * TAU * 0.333) ** 2), true, 0.2); }
  return o;
};
/** Rain on a street and on leaves: a hiss of drops too many to tell apart, and those near enough to hear one by one, some of which take air down with them and ring. */
const rain = (rate: number, r: Rand): Float32Array => {
  const o = ring(7, rate, (q) => { const a = new Band(rate, 4800, 0.4), b = new Band(rate, 900, 0.5); for (let i = 0; i < q.length; i++) { const w = r() * 2 - 1; q[i] = a.put(w).mid * 0.3 + b.put(w).mid * 0.06; } });
  for (let k = 0; k < 2600; k++) puff(o, rate, r, r() * 7, between(r, 0.001, 0.005), between(r, 1800, 8500), 1.2, r() ** 4 * 2.6, true, 0.1);
  for (let k = 0; k < 190; k++) strike(o, rate, r() * 7, [[between(r, 1100, 4200), r() ** 2 * 0.5, between(r, 0.008, 0.03)]], 1, true, r);
  return o;
};
/** A brook: bubbles, each a note that rises a little as it comes up, by the hundred. (A bubble of a millimetre rings at three thousand Hz.) */
const babble = (rate: number, r: Rand): Float32Array => {
  const o = ring(8, rate, (q) => { const a = new Band(rate, 520, 0.5), b = new Band(rate, 1900, 0.5); let g = 0.6; for (let i = 0; i < q.length; i++) { if (i % 1200 === 0) g += (0.35 + r() * 0.6 - g) * 0.4; const w = r() * 2 - 1; q[i] = (a.put(w).mid * 0.22 + b.put(w).mid * 0.1) * g; } }, 1);
  for (let k = 0; k < 1500; k++) {
    const hz = 330 * 2 ** (r() * r() * 3.4 + r() * 0.6), d = between(r, 0.02, 0.085) * Math.min(1.5, 700 / hz + 0.4), from = Math.floor(r() * o.length), n = Math.floor(d * rate), g = r() ** 2 * 0.75 * Math.sqrt(500 / hz), up = between(r, 0.02, 0.28);
    let ph = 0;
    for (let i = 0; i < n; i++) { const u = i / n; ph += (hz * (1 + up * u)) / rate; o[(from + i) % o.length] += Math.sin(TAU * ph) * g * Math.min(1, u * 12) * Math.exp(-u * 4.2) * (1 - u); }
  }
  return o;
};
/** Water that falls far: all pitches at once, the low ones from the pool. */
const falls = (rate: number, r: Rand): Float32Array => ring(9, rate, (o) => { const n = pink(r), a = new Band(rate, 140, 0.6), b = new Band(rate, 2600, 0.35); let g = 1; for (let i = 0; i < o.length; i++) { if (i % 900 === 0) g += (0.8 + r() * 0.45 - g) * 0.25; const w = n(); o[i] = w * 0.5 + a.put(w).low * 1.1 * g + b.put(w).mid * 0.3; } }, 1);
/** The sea from where its waves can't be told apart. */
const sea = (rate: number, r: Rand): Float32Array => ring(16, rate, (o) => { const n = pink(r), a = new Band(rate, 330, 0.5), at = Array.from({ length: 11 }, () => [r() * 17, between(r, 1, 2.6), between(r, 0.3, 1)]); let g = 0; for (let i = 0; i < o.length; i++) { if (i % 256 === 0) { g = 0.45; const t = i / rate; for (const [c, w, k] of at) { const u = (t - c) / w; g += k * Math.exp(-((u < 0 ? u * 2.2 : u * 0.8) ** 2)); } } const w = n(); a.put(w); o[i] = (a.low * 1.6 + w * 0.2) * g; } }, 2);

/** One wave: it stands up with a rumble, goes over in a crash that is brightest just after, and runs up the sand hissing and back with a rattle. */
function wave(rate: number, r: Rand): Float32Array[] {
  const s = between(r, 7.5, 9), top = between(r, 1.0, 1.4), n = pink(r), side = between(r, -0.5, 0.5), out = [seconds(s, rate), seconds(s, rate)];
  // it does not break all along at once: several stretches of it, one after another, from one side to the other
  const parts = Array.from({ length: 5 }, (_, k) => ({ t: top + k * between(r, 0.1, 0.36), p: 0.5 + side * (k / 2.5 - 1), g: between(r, 0.5, 1), low: new Band(rate, 180, 0.7), mid: new Band(rate, 900, 0.5), fizz: new Band(rate, 4200, 0.45) }));
  for (const q of parts) {
    const l = Math.cos((q.p * Math.PI) / 2), m = Math.sin((q.p * Math.PI) / 2);
    let body = 0, foam = 0, boom = 0;
    for (let i = 0; i < out[0].length; i++) {
      if (i % 64 === 0) {
        const t = i / rate - q.t;
        boom = t < 0 ? Math.exp(t * 2.2) * 0.55 : Math.exp(-t * 1.5);
        body = t < 0 ? Math.exp(t * 3.4) * 0.42 : t < 0.36 ? 0.42 + 0.58 * Math.sin((Math.PI / 2) * (t / 0.36)) : Math.exp(-(t - 0.36) * 1.15);
        foam = t < 0 ? 0 : Math.min(1, t * 2.4) * Math.exp(-Math.max(0, t - 0.4) * 0.62) + 0.22 * Math.exp(-(((t - 3.9) / 0.9) ** 2));
        q.mid.to(500 + 900 * Math.min(1, Math.max(0, t * 5)) * Math.exp(-Math.max(0, t) * 0.5));
      }
      const w = n(), v = (q.low.put(w).low * boom * 1.5 + q.mid.put(w).mid * body * 1.1 + q.fizz.put(w).mid * foam * 0.5) * q.g;
      out[0][i] += v * l; out[1][i] += v * m;
    }
  }
  const N = out[0].length, fade = rate, up = rate * 0.3;
  for (const c of out) for (let i = 0; i < N; i++) c[i] *= Math.min(1, i / up) * Math.min(1, (N - i) / fade);
  return out;
}
/** Still water against a wall or a boat. */
function lap(rate: number, r: Rand): Float32Array {
  const o = seconds(1.5, rate);
  for (let k = 0, t = 0.05; k < 3; k++, t += between(r, 0.2, 0.45)) { const f = between(r, 260, 620); sing(o, rate, [{ t, d: 0.16, f: [f, f * 1.5, f * 1.9], h: [1, 0.15], g: between(r, 0.15, 0.4), a: 0.02, r: 0.1 }], r); puff(o, rate, r, t, 0.4, between(r, 700, 1500), 0.6, 0.5, false, 0.3); }
  return o;
}

// ---------------------------------------------------------------- insects and frogs, several of each, all round

interface Bug { hz: number; /** pulses in a chirp, how long each lasts, and from one to the next */ n: number; d: number; every: number; /** from one chirp to the next */ rest: number; loose: number }
/** So many of them, each at its own place, pitch and pace. */
function choir(many: number, s: number, rate: number, r: Rand, b: Bug, h: readonly number[] = [1, 0.08]): Float32Array[] {
  const out = [seconds(s, rate), seconds(s, rate)];
  for (let k = 0; k < many; k++) {
    const hz = b.hz * between(r, 0.94, 1.06), p = r(), far = 1 / (1 + k * 0.7), whole = Math.max(1, Math.round(s / (b.rest * between(r, 0.88, 1.14)))), rest = s / whole, off = r() * s, l = Math.cos((p * Math.PI) / 2) * far, m = Math.sin((p * Math.PI) / 2) * far, len = Math.floor(b.d * rate);
    for (let c = 0; c < whole; c++) {
      if (r() < b.loose * 0.3) continue;
      const t0 = off + c * rest + (r() - 0.5) * b.loose * rest;
      for (let i = 0; i < b.n; i++) {
        const at = Math.floor((t0 + i * b.every) * rate) + 4 * out[0].length, g = 0.55 + 0.45 * Math.min(1, (i + 1) / Math.max(1, b.n * 0.6));
        for (let j = 0; j < len; j++) { const u = j / len, e = Math.sin(Math.PI * u) ** 0.8 * g, a = (TAU * hz * (1 - 0.018 * u) * j) / rate; let v = 0; for (let q = 0; q < h.length; q++) if (hz * (q + 1) < rate * 0.45) v += h[q] * Math.sin(a * (q + 1)); const x = (at + j) % out[0].length; out[0][x] += v * e * l; out[1][x] += v * e * m; }
      }
    }
  }
  return out;
}
/** A cicada: a drum skin buckled some hundreds of times a second, each time ringing; the whole of it swelling and sinking. */
function cicadas(kind: string, rate: number, r: Rand): Float32Array[] {
  const s = 10, out = [seconds(s, rate), seconds(s, rate)], [hz, click, beat, deep, many] = ({ med: [5600, 190, 2.0, 0.75, 7], east: [4300, 150, 0.55, 0.6, 5], south: [4900, 230, 0.2, 0.35, 8], dry: [7400, 260, 0.5, 0.5, 5] } as Record<string, number[]>)[kind];
  for (let k = 0; k < many; k++) {
    const f = hz * between(r, 0.93, 1.08), a = new Band(rate, f, 6), b = new Band(rate, f * 1.45, 3), c = new Band(rate, f * 0.7, 0.9), p = r(), g = 1 / (1 + k * 0.5), l = Math.cos((p * Math.PI) / 2) * g, m = Math.sin((p * Math.PI) / 2) * g, turns = Math.round(beat * s * between(r, 0.8, 1.2)), off = r();
    let ph = r(), env = 0;
    const one = ring(s, rate, (o) => { for (let i = 0; i < o.length; i++) { if (i % 64 === 0) { const u = (turns * i) / (s * rate) + off, q = 0.5 - 0.5 * Math.cos(TAU * u); env = 1 - deep + deep * q ** 1.6; } ph += (click * (0.985 + r() * 0.03)) / rate; let v = 0; if (ph > 1) { ph--; v = 9; } v += (r() - 0.5) * 0.7; a.put(v * env); o[i] = c.put(a.mid + b.put(v * env).mid * 0.5).high; } });
    for (let i = 0; i < one.length; i++) { out[0][i] += one[i] * l; out[1][i] += one[i] * m; }
  }
  return out;
}
/** Frogs: `tree` says krek-ek, `peep` peeps, `pool` croaks and cackles. */
function frogs(kind: string, rate: number, r: Rand): Float32Array[] {
  if (kind === 'peep') return choir(12, 9, rate, r, { hz: 2900, n: 1, d: 0.11, every: 1, rest: 1.05, loose: 0.3 }, [1, 0.04]);
  const s = 10, out = [seconds(s, rate), seconds(s, rate)], tmp = seconds(1.2, rate);
  for (let k = 0; k < 9; k++) {
    const p = r(), g = 1 / (1 + k * 0.45), l = Math.cos((p * Math.PI) / 2) * g, m = Math.sin((p * Math.PI) / 2) * g, f = between(r, 0.9, 1.12);
    for (let t = r() * 1.5; t < s; t += kind === 'tree' ? between(r, 0.75, 1.3) : between(r, 1.3, 3.5)) {
      tmp.fill(0);
      if (kind === 'tree') sing(tmp, rate, [{ t: 0, d: 0.12, f: [170 * f, 185 * f], h: 18, body: [[1050 * f, 0.35, 0.7], [2250 * f, 0.4, 1]], bare: 0.02, rough: [92, 0.6], a: 0.01, r: 0.02 }, { t: 0.15, d: 0.17, f: [190 * f, 235 * f], h: 16, body: [[1150 * f, 0.35, 0.7], [2450 * f, 0.4, 1]], bare: 0.02, rough: [105, 0.6], a: 0.01, r: 0.03 }], r);
      else sing(tmp, rate, [{ t: 0, d: between(r, 0.5, 1.05), f: [105 * f, 118 * f, 108 * f], h: 22, body: [[780 * f, 0.4, 1], [1750 * f, 0.45, 0.7]], bare: 0.02, rough: [21 * f, 0.95], hiss: 0.1, a: 0.05, r: 0.12 }], r);
      const at = Math.floor(t * rate);
      for (let i = 0; i < tmp.length; i++) { const x = (at + i) % out[0].length; out[0][x] += tmp[i] * l; out[1][x] += tmp[i] * m; }
    }
  }
  return out;
}

const two = (f: (rate: number, r: Rand) => Float32Array) => (rate: number, r: Rand): Float32Array[] => [f(rate, r), f(rate, r)];
export const WILD: Record<string, [(rate: number, r: Rand) => Float32Array[], boolean]> = {
  wind: [two(wind), true], leaves: [two(leaves), true], rain: [two(rain), true], babble: [two(babble), true], falls: [two(falls), true], sea: [two(sea), true],
  wave: [wave, false], lap: [(rate, r) => [lap(rate, r)], false],
  // the field cricket: three pulses and a rest; the snowy tree cricket, all in time with one another; what trills without end
  'crickets-field': [(rate, r) => choir(7, 9, rate, r, { hz: 4700, n: 4, d: 0.016, every: 0.036, rest: 0.42, loose: 0.35 }), true],
  'crickets-tree': [(rate, r) => choir(8, 9, rate, r, { hz: 2850, n: 6, d: 0.017, every: 0.024, rest: 0.5, loose: 0.1 }), true],
  'crickets-trill': [(rate, r) => choir(5, 9, rate, r, { hz: 3300, n: 60, d: 0.014, every: 0.0215, rest: 1.6, loose: 0.5 }), true],
  hoppers: [(rate, r) => choir(5, 9, rate, r, { hz: 8200, n: 14, d: 0.02, every: 0.045, rest: 2.4, loose: 0.7 }, [1]), true],
  ...Object.fromEntries(['med', 'east', 'south', 'dry'].map((k) => [`cicadas-${k}`, [(rate: number, r: Rand) => cicadas(k, rate, r), true]])),
  ...Object.fromEntries(['tree', 'peep', 'pool'].map((k) => [`frogs-${k}`, [(rate: number, r: Rand) => frogs(k, rate, r), true]])),
};
