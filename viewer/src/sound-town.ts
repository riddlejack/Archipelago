// What people and their things make: engines, tyres, horns, sirens, bells, steps, talk, a bicycle. Each is a stretch of sound, one
// or two channels of it; those that go on (engines, tyres, a crowd) go round without a seam.
import { Band, TAU, between, pick, pink, puff, ring, seconds, sing, strike, type Note, type Peak, type Rand } from './sound-sums';

const add = (out: Float32Array, i: number, v: number): void => { out[((i % out.length) + out.length) % out.length] += v; };
/** Take what stands in `out` through something, round its end once so that nothing shows where it begins. */
function through(out: Float32Array, f: (v: number, i: number) => number): Float32Array {
  for (let i = out.length - Math.min(out.length, 8192); i < out.length; i++) f(out[i], i);
  for (let i = 0; i < out.length; i++) out[i] = f(out[i], i);
  return out;
}

/** An engine by its firings: how many a second as it is kept here, how uneven its cylinders are, the notes of its pipes and block (Hz,
 *  how strong, seconds), and the knock of a diesel. How fast it turns is for whoever plays it (sound-cars.ts). */
interface Engine { fire: number; pots: number; beat?: readonly number[]; uneven: number; pipes: readonly (readonly [number, number, number])[]; knock: number; at: number; air: number }
export const ENGINES: Record<string, Engine> = {
  petrol: { fire: 60, pots: 4, uneven: 0.14, pipes: [[62, 1, 0.05], [124, 0.8, 0.04], [215, 0.4, 0.025], [390, 0.2, 0.014], [820, 0.07, 0.008]], knock: 0.12, at: 1700, air: 0.1 },
  diesel: { fire: 40, pots: 6, uneven: 0.2, pipes: [[42, 1, 0.09], [83, 0.9, 0.06], [150, 0.6, 0.035], [310, 0.4, 0.02], [640, 0.22, 0.012]], knock: 0.75, at: 1500, air: 0.22 },
  single: { fire: 55, pots: 1, uneven: 0.1, pipes: [[110, 1, 0.03], [230, 0.9, 0.022], [470, 0.7, 0.014], [900, 0.35, 0.008], [1700, 0.12, 0.004]], knock: 0.25, at: 2600, air: 0.12 },
  twin: { fire: 50, pots: 2, beat: [0, 0.86], uneven: 0.22, pipes: [[72, 1, 0.045], [145, 1, 0.035], [290, 0.7, 0.02], [560, 0.45, 0.012], [1150, 0.2, 0.006]], knock: 0.3, at: 1900, air: 0.12 },
};
function engine(kind: string, rate: number, r: Rand): Float32Array {
  const e = ENGINES[kind], s = (e.pots * 24) / e.fire, out = new Float32Array(Math.round(s * rate)), n = Math.round(s * e.fire), pot = Array.from({ length: e.pots }, () => 1 + (r() - 0.5) * 2 * e.uneven);
  for (let j = 0; j < n; j++) {
    const own = j % e.pots, t = (j - own + (e.beat ? (e.beat[own] * e.pots) / 2 : own)) / e.fire + (r() - 0.5) * 0.012 / e.fire, g = pot[own] * (0.93 + r() * 0.14);
    for (const [hz, k, ring1] of e.pipes) {
      const w = TAU * hz * (0.99 + r() * 0.02), m = Math.floor(ring1 * rate * 5), from = Math.floor(t * rate) + out.length;
      for (let i = 0; i < m; i++) { const q = i / rate; add(out, from + i, Math.sin(w * q) * k * g * Math.exp(-q / ring1) * Math.min(1, i / (rate * 0.0012))); }
    }
    if (e.knock) puff(out, rate, r, t, 0.011, e.at * between(r, 0.8, 1.25), 1.6, e.knock * g * between(r, 0.5, 1.2), true, 0.08);
  }
  const hush = pink(r), b = new Band(rate, 420, 0.6);
  const air = ring(out.length / rate, rate, (q) => { for (let i = 0; i < q.length; i++) q[i] = b.put(hush()).low; });
  for (let i = 0; i < out.length; i++) out[i] += air[i] * e.air * 9;
  // the lowest of it is felt more than heard, and no small loudspeaker has it
  const lift = new Band(rate, 130, 0.6);
  return through(out, (v) => lift.put(v).high * 0.72 + v * 0.28);
}

/** A motor's whine: a note, what its teeth and its current add to it, all of it in whole turns. */
function whine(rate: number): Float32Array {
  const out = seconds(1, rate), T: [number, number][] = [[400, 1], [800, 0.45], [1200, 0.22], [2400, 0.16], [2410, 0.12], [3600, 0.05]];
  for (let i = 0; i < out.length; i++) for (const [hz, k] of T) out[i] += k * Math.sin((TAU * hz * i) / rate + 0.05 * Math.sin((TAU * 7 * i) / rate));
  return out;
}

/** Rubber on asphalt: all of it noise, most of it about a thousand Hz, where the tread's blocks and the air between them sing. */
const tyres = (rate: number, r: Rand): Float32Array => ring(4, rate, (o) => {
  const hum = new Band(rate, 950, 0.75), low = new Band(rate, 190, 0.7), top = new Band(rate, 2600, 0.6), soft = pink(r);
  for (let i = 0; i < o.length; i++) { const w = r() * 2 - 1; o[i] = hum.put(w).mid + low.put(soft()).low * 1.4 + top.put(w).low * 0.1; }
});
/** On setts and slabs each joint knocks. */
const setts = (rate: number, r: Rand): Float32Array => { const o = ring(3, rate, (q) => { const b = new Band(rate, 420, 0.6); for (let i = 0; i < q.length; i++) q[i] = b.put(r() * 2 - 1).mid * 0.35; }); for (let t = 0; t < 2.98; t += 0.048 * between(r, 0.8, 1.2)) puff(o, rate, r, t, 0.03, between(r, 170, 520), 1.3, between(r, 0.5, 1.4), true, 0.1); return o; };
/** On earth and gravel it crackles. */
const gravel = (rate: number, r: Rand): Float32Array => { const o = ring(3, rate, (q) => { const b = new Band(rate, 700, 0.5), n = pink(r); for (let i = 0; i < q.length; i++) q[i] = b.put(n()).mid * 0.8; }); for (let k = 0; k < 900; k++) puff(o, rate, r, r() * 3, between(r, 0.003, 0.012), between(r, 900, 5200), 2.2, r() ** 3 * 1.6, true, 0.1); return o; };

let held = 0;
/** The whole town at once from far off: a hum of engines and tyres with the top taken off by the way, coming and going. */
const city = (rate: number, r: Rand): Float32Array => ring(14, rate, (o) => {
  const n = pink(r), low = new Band(rate, 130, 0.6), mid = new Band(rate, 430, 0.5), top = new Band(rate, 900, 0.5), cars = Array.from({ length: 16 }, () => ({ t: r() * 15, d: between(r, 2, 5), k: r() ** 2 }));
  for (let i = 0; i < o.length; i++) { const t = i / rate, w = n(); let g = 0.5; if (i % 64 === 0) { for (const c of cars) g += c.k * Math.exp(-(((t - c.t) / c.d) ** 2)); held = g; } o[i] = low.put(w).low * 1.7 + mid.put(w).mid * held * 0.8 + top.put(w).mid * held * 0.22; }
}, 2);

/** Air let out of a bus's brakes, and the squeak before it. */
const sigh = (rate: number, r: Rand): Float32Array => {
  const o = seconds(1.3, rate), f = between(r, 1700, 2500);
  sing(o, rate, [{ t: 0, d: 0.5, f: [f, f * 0.97, f * 0.9], h: [1, 0.3, 0.2], g: 0.16, rough: [90, 0.3], a: 0.15, r: 0.2 }], r);
  puff(o, rate, r, 0.5, 0.75, 4200, 0.6, 1, false, 0.03); puff(o, rate, r, 0.5, 0.5, 1500, 0.8, 0.5, false, 0.03);
  return o;
};
/** Brakes on two wheels: a scrape, and now and then a squeal. */
const scrape = (rate: number, r: Rand): Float32Array => { const o = ring(2, rate, (q) => { const b = new Band(rate, 3300, 1.4), c = new Band(rate, 900, 0.8); for (let i = 0; i < q.length; i++) { const w = r() * 2 - 1; q[i] = (b.put(w).mid + c.put(w).mid * 0.4) * (0.7 + 0.3 * Math.sin((TAU * 4 * i) / rate)); } }); for (let i = 0; i < o.length; i++) o[i] += 0.12 * Math.sin((TAU * 2350 * i) / rate + 0.6 * Math.sin((TAU * 31 * i) / rate)); return o; };

/** Two discs in one box, a third apart. */
function horn(kind: string, rate: number, r: Rand): Float32Array {
  const big = kind === 'horn-big', p = between(r, 0.93, 1.07), body: Peak[] = big ? [[650, 0.9, 1], [1700, 0.6, 0.6]] : [[1500, 0.8, 1], [3000, 0.5, 0.8]];
  const f = big ? [233, 294, 349] : pick(r, [[410, 510], [350, 440], [420, 500], [390, 490]]), n = kind === 'horn-beep' ? 1 + Math.floor(r() * 2) : 1, d = kind === 'horn-beep' ? 0.11 : big ? between(r, 0.7, 1.4) : between(r, 0.25, 0.9), notes: Note[] = [];
  for (let i = 0; i < n; i++) for (const q of f) notes.push({ t: 0.01 + i * (d + 0.09), d, f: [q * p * 0.985, q * p, q * p, q * p], h: 14, body, bare: 0.25, a: 0.012, r: 0.05 });
  return sing(seconds(n * (d + 0.09) + 0.05, rate), rate, notes, r);
}

/** One round of a siren. The turns of its wave are made whole, so that it goes on and on. */
function siren(kind: string, rate: number): Float32Array {
  const [how, a = 0, b = 0, d = 0] = kind.split(':').slice(1).map((v, i) => (i ? Number(v) : v)) as [string, number, number, number], s = how === 'wail' ? 4.6 : how === 'yelp' ? 2.4 : d * 2, out = seconds(s, rate);
  const f = (t: number): number => how === 'wail' ? (t < 1.5 ? 560 + 920 * Math.sin((Math.PI / 2) * (t / 1.5)) : 560 + 920 * Math.exp(-(t - 1.5) / 1.35) * (1 - (t - 1.5) / 3.1)) : how === 'yelp' ? 640 + 830 * (0.5 - 0.5 * Math.cos(TAU * ((t / 0.3) % 1) ** 0.7)) : t < d ? a : b;
  let turns = 0;
  for (let i = 0; i < out.length; i++) turns += f(i / rate) / rate;
  const fit = Math.round(turns) / turns, body: Peak[] = [[1500, 0.9, 1], [3000, 0.5, 0.5]], now = new Float64Array(9);
  let ph = 0, hz = f(0);
  for (let i = 0; i < out.length; i++) {
    hz += (f(i / rate) - hz) * 0.004; ph += (f(i / rate) * fit) / rate;
    if (i % 32 === 0) for (let k = 0; k < 9; k++) { let g = 0.12; for (const [p, w, q] of body) g += q * Math.exp(-((Math.log2((hz * (k + 1)) / p) / w) ** 2)); now[k] = (g / (k + 1)) * (hz * (k + 1) < rate * 0.4 ? 1 : 0); }
    let v = 0;
    for (let k = 0; k < 9; k++) v += now[k] * Math.sin(TAU * ph * (k + 1));
    out[i] = v;
  }
  return out;
}

/** A church bell by its partials, which are not a string's: the hum an octave under the note one hears, the minor third that makes it sad, and
 *  each of them twice, a hair apart, for no bell is quite round. The note heard is 440 Hz here. */
function bell(rate: number, r: Rand): Float32Array {
  const o = seconds(7.5, rate), P: [number, number, number][] = [[0.5, 0.55, 9], [1, 0.8, 5.5], [1.19, 0.85, 4], [1.5, 0.3, 2.6], [2, 1, 3], [2.51, 0.35, 1.4], [2.66, 0.32, 1.2], [3.01, 0.45, 1.3], [4.1, 0.35, 0.8], [5.4, 0.25, 0.5], [6.8, 0.16, 0.3], [8.2, 0.1, 0.2]];
  strike(o, rate, 0.004, P.flatMap(([k, g, d]) => { const f = 440 * k * between(r, 0.997, 1.003), off = between(r, 0.25, 0.9); return [[f, g * 0.6, d], [f + off, g * 0.4, d * 0.9]] as [number, number, number][]; }), 1, false, r);
  puff(o, rate, r, 0.002, 0.03, 1900, 0.9, 0.5);
  for (let i = 0, n = Math.floor(rate * 1.5); i < n; i++) o[o.length - n + i] *= 0.5 + 0.5 * Math.cos((Math.PI * i) / n);
  return o;
}
/** Smaller ones: a bicycle's (a steel cup, two strokes of the thumb), a tram's gong, a cable car's, a cow's. */
function ting(kind: string, rate: number, r: Rand): Float32Array {
  const s = { 'bell-cycle': 1.7, 'bell-tram': 1.8, 'bell-cable': 3.4, 'bell-cow': 1.2 }[kind] ?? 1, o = seconds(s, rate);
  const hit = (t: number, f: number, P: readonly (readonly [number, number, number])[], g: number): void => { strike(o, rate, t, P.flatMap(([k, a, d]) => [[f * k, a * 0.6, d], [f * k * 1.0013 + 1.7, a * 0.4, d * 0.85]] as [number, number, number][]), g, false, r); puff(o, rate, r, t, 0.006, 5200, 0.8, g * 0.5); };
  if (kind === 'bell-cycle') { const cup = [[1, 1, 1.5], [2.62, 0.55, 0.8], [4.75, 0.3, 0.4], [7.1, 0.12, 0.2]] as const; hit(0.004, 2180, cup, 1); hit(0.15, 2180, cup, 0.85); } else
  if (kind === 'bell-tram') { const gong = [[1, 1, 0.8], [1.52, 0.5, 0.6], [2.4, 0.6, 0.5], [3.6, 0.4, 0.3], [5.2, 0.2, 0.15]] as const; hit(0.004, 720, gong, 1); hit(0.24, 720, gong, 0.9); } else
  // the gripman's own rhythm, which there is a contest in every summer
  if (kind === 'bell-cable') { const brass = [[1, 1, 0.9], [2.03, 0.7, 0.7], [2.98, 0.55, 0.5], [4.2, 0.35, 0.3], [5.9, 0.18, 0.15]] as const; const T = pick(r, [[0, 0.3, 0.6, 0.75, 0.9, 1.2, 1.5, 1.65, 1.8, 2.1], [0, 0.17, 0.34, 0.68, 0.85, 1.02, 1.36, 1.7, 2.04], [0, 0.4, 0.8, 0.95, 1.1, 1.25, 1.6, 2]]); T.forEach((t, i) => hit(0.004 + t * 1.02 + r() * 0.012, 1040, brass, i % 3 ? 0.7 : 1)); } else {
    const tin = [[1, 1, 0.16], [1.41, 0.8, 0.13], [2.27, 0.7, 0.1], [3.12, 0.4, 0.07], [4.4, 0.25, 0.04]] as const, f = between(r, 480, 900);
    for (let t = 0.004; t < 0.85; t += between(r, 0.12, 0.4)) hit(t, f, tin, between(r, 0.35, 1));
  }
  return o;
}

/** One footstep: the heel, and the sole after it. */
function step(on: string, rate: number, r: Rand): Float32Array {
  const o = seconds(0.42, rate), roll = between(r, 0.07, 0.1), P = (t: number, d: number, hz: number, q: number, g: number, a = 0.1): void => puff(o, rate, r, t, d, hz, q, g, false, a);
  const thump = (g: number, f = 95): void => strike(o, rate, 0.002, [[f * between(r, 0.9, 1.1), g, 0.09], [f * 2.1, g * 0.5, 0.05]], 1, false, r);
  if (on === 'stone') { thump(0.45); P(0, 0.018, between(r, 1500, 2300), 2.6, 1.6, 0.05); P(0, 0.05, 480, 1.4, 0.7, 0.05); P(roll, 0.05, 1200, 1, 0.3); P(roll + 0.02, 0.09, 3800, 0.7, 0.09); }
  else if (on === 'asphalt') { thump(0.5); P(0, 0.022, between(r, 900, 1500), 1.6, 1.1, 0.08); P(0, 0.055, 380, 1.2, 0.7, 0.06); P(roll, 0.1, 2300, 0.6, 0.2, 0.3); }
  else if (on === 'wood') { thump(0.7, 120); strike(o, rate, 0.002, [[210, 0.8, 0.12], [385, 0.5, 0.08], [720, 0.25, 0.05]], 1, false, r); P(0, 0.02, 1100, 1.5, 0.5); P(roll, 0.06, 500, 1.2, 0.35); }
  else if (on === 'gravel' || on === 'sand') { const k = on === 'sand' ? 0.35 : 1; thump(0.3); for (let i = 0; i < 70; i++) P(r() ** 1.3 * 0.24, between(r, 0.003, on === 'sand' ? 0.02 : 0.012), between(r, 1100, 5600), 1.6, r() ** 2 * 1.1 * k); P(0, 0.2, 1500, 0.5, 0.4, 0.3); }
  else if (on === 'snow') { for (let i = 0; i < 90; i++) P(0.01 + r() * 0.23, 0.006, between(r, 500, 2400), 2.5, r() ** 2 * 0.8); P(0, 0.26, 900, 0.7, 0.5, 0.4); }
  else if (on === 'water') { P(0, 0.12, 900, 0.7, 0.9, 0.1); for (let i = 0; i < 14; i++) strike(o, rate, r() * 0.25, [[between(r, 500, 2100), 0.3 * r(), 0.03]], 1, false, r); }
  else { thump(0.65, 80); P(0, 0.09, 260, 0.9, 0.9, 0.15); P(0.01, 0.2, 3100, 0.5, on === 'grass' ? 0.42 : 0.16, 0.35); for (let i = 0; i < (on === 'grass' ? 12 : 22); i++) P(r() * 0.22, 0.006, between(r, 1200, 4200), 1.6, r() ** 3 * 0.7); }
  return o;
}

/** The first three resonances of a mouth saying a, e, i, o, u and the one that is none of them. */
const VOWELS = [[760, 1250, 2550], [510, 1850, 2500], [300, 2250, 3000], [480, 880, 2450], [330, 800, 2300], [520, 1450, 2480]];
/** Somebody talking, whom one hears and cannot make out: breath through the cords, a mouth that opens and shuts four or five times a second, the pitch that
 *  falls to the end of what they say. What they say is nothing. */
function talk(out: Float32Array, rate: number, r: Rand, g: number): void {
  const high = r() < 0.5, base = high ? between(r, 175, 235) : between(r, 95, 135), size = high ? 1.16 : 1, F = [0, 1, 2].map((i) => new Band(rate, 500 * (i + 1), [7, 10, 12][i])), s = out.length / rate, slur = new Band(rate, 5200, 1.1);
  for (let t = r() * 2.5; t < s; t += between(r, 0.5, 3)) {
    const n = 3 + Math.floor(r() * 11), pace = between(r, 0.15, 0.22), lift = between(r, 0.12, 0.35);
    let v = pick(r, VOWELS), ph = 0;
    for (let k = 0; k < n && t < s; k++) {
      const next = pick(r, VOWELS), d = pace * between(r, 0.65, 1.4) * (k === n - 1 ? 1.5 : 1), shut = r() < 0.55 ? 0.1 : 0.35, stress = r() < 0.35 ? 1 : 0.55, from = Math.floor(t * rate), m = Math.floor(d * rate), hush = r() < 0.22 ? 0.05 + r() * 0.05 : 0;
      for (let i = 0; i < m; i++) {
        const u = i / m;
        if (i % 48 === 0) for (let q = 0; q < 3; q++) F[q].to((v[q] + (next[q] - v[q]) * Math.max(0, (u - 0.45) / 0.55)) * size);
        const f = base * (1 + lift * (1 - (k + u) / n) + (stress === 1 ? 0.12 * Math.sin(Math.PI * u) : 0));
        ph += f / rate; if (ph > 1) ph--;
        // the cords open slowly and shut at once: what a wave of that shape changes by is what is heard
        const cord = (ph < 0.6 ? Math.sin((Math.PI * ph) / 0.6) * (ph < 0.42 ? 0.35 : -1) : 0) + (r() - 0.5) * 0.08, e = (shut + (1 - shut) * Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 0.8) * stress * Math.min(1, i / 300, (m - i) / 300);
        const w = i / rate < hush ? r() * 2 - 1 : 0, y = (F[0].put(cord).mid + F[1].put(cord).mid * 0.55 + F[2].put(cord).mid * 0.28) * e + slur.put(w).mid * 0.12;
        const at = from + i; out[at % out.length] += y * g;
      }
      v = next; t += d;
    }
  }
}
/** Two channels of so many people about one, near ones and those further off. */
function crowd(many: number, s: number, rate: number, r: Rand): Float32Array[] {
  const L = seconds(s, rate), R = seconds(s, rate), one = seconds(s, rate);
  for (let i = 0; i < many; i++) {
    one.fill(0);
    talk(one, rate, r, 1 / (1 + (i * 3) / many));
    const p = many > 1 ? 0.12 + (0.76 * ((i * 0.618) % 1)) : 0.5, l = Math.cos((p * Math.PI) / 2), q = Math.sin((p * Math.PI) / 2), late = Math.floor((p - 0.5) * 0.0006 * rate), dull = new Band(rate, 5200 - (3600 * i) / many, 0.6);
    through(one, (v) => dull.put(v).low);
    for (let k = 0; k < one.length; k++) { L[k] += one[k] * l; add(R, k + late, one[k] * q); }
  }
  return [L, R];
}

/** The pawls of a freewheel, so many clicks a second; each of the hub's teeth a little unlike the next. */
const ticks = (per: number, rate: number, r: Rand): Float32Array => { const o = seconds(24 / per * 2, rate), tooth = Array.from({ length: 24 }, () => between(r, 0.7, 1)); for (let i = 0; i < 48; i++) { const t = i / per + r() * 0.0004; strike(o, rate, t, [[3150, 0.6 * tooth[i % 24], 0.007], [4700, 0.5, 0.005], [7400, 0.25, 0.003]], 1, true, r); puff(o, rate, r, t, 0.004, 4200, 0.9, 0.6 * tooth[i % 24], true, 0.05); } return o; };
/** A chain running over its teeth, and the legs that push it: louder twice a turn. */
const chain = (rate: number, r: Rand): Float32Array => { const o = seconds(1.5, rate); for (let i = 0; i < 112; i++) { const t = (i / 112) * 1.5, push = 0.45 + 0.55 * Math.abs(Math.sin((TAU * t) / 1.5)); puff(o, rate, r, t + r() * 0.001, 0.009, between(r, 1900, 3600), 2.2, push * between(r, 0.5, 1), true, 0.12); } const b = new Band(rate, 1300, 0.7), w = Array.from(ring(1.5, rate, (q) => { for (let i = 0; i < q.length; i++) q[i] = b.put(r() * 2 - 1).mid; })); for (let i = 0; i < o.length; i++) o[i] += w[i] * 0.07 * (0.4 + 0.6 * Math.abs(Math.sin((TAU * i) / o.length))); return o; };
/** The rope that runs in its slot under the streets where cable cars go, day and night. */
const cable = (rate: number, r: Rand): Float32Array => { const o = ring(4, rate, (q) => { const n = pink(r), a = new Band(rate, 240, 2), b = new Band(rate, 1250, 1.2); for (let i = 0; i < q.length; i++) { const w = n(); q[i] = a.put(w).mid + b.put(w).mid * 0.5; } }); for (let k = 0; k < 44; k++) puff(o, rate, r, k / 11, 0.03, 640, 2.5, 0.35, true, 0.1); return o; };

/** What a street with walls gives back: a few first answers, then a tail that loses its top. */
function street(rate: number, r: Rand): Float32Array[] {
  return [0, 1].map(() => {
    const o = seconds(1.25, rate), dull = new Band(rate, 6000, 0.6);
    for (let i = Math.floor(0.018 * rate); i < o.length; i++) { const t = i / rate; if (i % 64 === 0) dull.to(700 + 5200 * Math.exp(-t * 4.5)); o[i] = dull.put(r() * 2 - 1).low * Math.exp(-t * 5.4) * 0.5 * Math.min(1, (t - 0.018) / 0.02); }
    for (let k = 0; k < 9; k++) { const at = Math.floor(between(r, 0.011, 0.09) * rate); o[at] += (r() < 0.5 ? -1 : 1) * between(r, 0.4, 0.9); o[at + 1] += 0.3 * (r() - 0.5); }
    return o;
  });
}

const one = (f: (rate: number, r: Rand) => Float32Array) => (rate: number, r: Rand): Float32Array[] => [f(rate, r)];
/** name: what it is, and whether it goes round */
export const TOWN: Record<string, [(rate: number, r: Rand) => Float32Array[], boolean]> = {
  ...Object.fromEntries(Object.keys(ENGINES).map((k) => [`engine-${k}`, [one((rate, r) => engine(k, rate, r)), true]])),
  whine: [one(whine), true], tyres: [one(tyres), true], setts: [one(setts), true], gravel: [one(gravel), true], scrape: [one(scrape), true], chain: [one(chain), true], cable: [one(cable), true],
  'ticks-14': [one((rate, r) => ticks(14, rate, r)), true], 'ticks-34': [one((rate, r) => ticks(34, rate, r)), true], 'ticks-80': [one((rate, r) => ticks(80, rate, r)), true],
  city: [(rate, r) => [city(rate, r), city(rate, r)], true],
  sigh: [one(sigh), false], bell: [one(bell), false],
  ...Object.fromEntries(['horn-car', 'horn-big', 'horn-beep'].map((k) => [k, [one((rate, r) => horn(k, rate, r)), false]])),
  ...Object.fromEntries(['bell-cycle', 'bell-tram', 'bell-cable', 'bell-cow'].map((k) => [k, [one((rate, r) => ting(k, rate, r)), false]])),
  ...Object.fromEntries(['asphalt', 'stone', 'earth', 'grass', 'gravel', 'sand', 'snow', 'wood', 'water'].map((k) => [`step-${k}`, [one((rate, r) => step(k, rate, r)), false]])),
  'talk-few': [(rate, r) => crowd(3, 11, rate, r), true], 'talk-many': [(rate, r) => crowd(16, 9, rate, r), true],
  street: [street, false],
};
export const sirens = (what: string, rate: number): Float32Array[] => [siren(what, rate)];
