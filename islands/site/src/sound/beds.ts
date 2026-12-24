// Beds: the quiet ground of sound under an island or a room section, each running until stopped, every one built
// from noise and filters with its slow movement (gusts, swells, waves) scheduled by the driver so it never loops
// audibly. A bed starts silent and fades to its level; set() moves the level (a section coming into view, a drag's
// speed), stop() fades it out and lets it go. Levels are each bed's own: 1 is its designed loudness, and the room's
// mix (scenes.ts) sets how loud that is in the room.
import { biquad, driver, follow, gainNode, highpass1, loopable, lowpass1, makeBuffer, noiseLoop, rng, wander, gauss } from './synth';

export interface Bed {
  out: GainNode;
  set(level: number, seconds?: number): void;
  stop(seconds?: number): void;
}

/** The shell every bed shares: an output gain that fades in, and the parts to stop when it goes. */
function shell(ctx: BaseAudioContext, dest: AudioNode, level: number, fadeIn: number) {
  const out = gainNode(ctx, 0);
  out.connect(dest);
  const t = ctx.currentTime;
  out.gain.setValueAtTime(0, t);
  out.gain.linearRampToValueAtTime(level, t + Math.max(0.01, fadeIn));
  const parts: { stop(): void }[] = [];
  const sources: AudioScheduledSourceNode[] = [];
  const bed: Bed = {
    out,
    set(v, s = 0.8) {
      const now = ctx.currentTime;
      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(out.gain.value, now);
      out.gain.setTargetAtTime(v, now, Math.max(0.01, s) / 3);
    },
    stop(s = 1.2) {
      bed.set(0, s);
      const end = ctx.currentTime + s + 0.1;
      for (const src of sources) { try { src.stop(end); } catch {} }
      setTimeout(() => { for (const p of parts) p.stop(); out.disconnect(); }, (s + 0.2) * 1000);
    },
  };
  return { out, bed, parts, sources };
}

export interface WindOpts { strength?: number; brightness?: number; whistle?: number; gustiness?: number; speed?: number; seed?: number; level?: number; fadeIn?: number }

/** Wind: a low body (brown noise under a low-pass that opens with each gust), a rush above it, and a thin whistle
 *  that only shows at the top of a gust. `strength` 0..1 is how windy, `gustiness` how much it swings. */
export function wind(ctx: BaseAudioContext, dest: AudioNode, o: WindOpts = {}): Bed {
  const { strength = 0.5, brightness = 0.5, whistle = 0.3, gustiness = 0.6, speed = 1, seed = 1, level = 1, fadeIn = 3 } = o;
  const s = shell(ctx, dest, level, fadeIn);
  const gust = wander(seed, speed), flutter = wander(seed + 9, speed * 5);
  const g = (t: number) => {
    const base = 1 - gustiness + gustiness * gust(t);
    return Math.max(0, Math.min(1, base * (0.88 + 0.24 * flutter(t))));
  };

  // the body under a high-pass too: below 70 Hz is rumble a laptop cannot play and a phone turns to mush
  const bodyLp = biquad(ctx, 'lowpass', 400, 0.5), bodyHp = biquad(ctx, 'highpass', 85, 0.7), bodyHp2 = biquad(ctx, 'highpass', 85, 0.7), bodyG = gainNode(ctx, 0);
  s.sources.push(noiseLoop(ctx, 'brown', bodyLp, { seed: seed + 1 }));
  bodyLp.connect(bodyHp).connect(bodyHp2).connect(bodyG).connect(s.out);

  const rushBp = biquad(ctx, 'bandpass', 1200, 0.6), rushG = gainNode(ctx, 0);
  s.sources.push(noiseLoop(ctx, 'pink', rushBp, { seed: seed + 2 }));
  rushBp.connect(rushG).connect(s.out);

  const whBp = biquad(ctx, 'bandpass', 900, 14), whG = gainNode(ctx, 0);
  s.sources.push(noiseLoop(ctx, 'white', whBp, { seed: seed + 3 }));
  whBp.connect(whG).connect(s.out);
  const whistleTone = wander(seed + 17, speed * 0.6);

  s.parts.push(driver(ctx, 0.25, (t0, t1) => {
    follow(bodyLp.frequency, t0, t1, 0.25, (t) => 160 + (300 + 700 * brightness) * g(t));
    follow(bodyG.gain, t0, t1, 0.25, (t) => strength * (0.35 + 0.65 * g(t)) * 0.9);
    follow(rushBp.frequency, t0, t1, 0.25, (t) => 600 + 2200 * brightness * g(t));
    follow(rushG.gain, t0, t1, 0.25, (t) => strength * 0.32 * g(t) ** 2);
    follow(whBp.frequency, t0, t1, 0.25, (t) => 520 + 700 * whistleTone(t) + 500 * g(t));
    follow(whG.gain, t0, t1, 0.25, (t) => strength * whistle * 0.9 * Math.max(0, g(t) - 0.55) ** 2 * 4);
  }));
  return s.bed;
}

export interface SnowOpts { density?: number; brightness?: number; seed?: number; level?: number; fadeIn?: number; drift?: number }

/** Falling snow: what snow sounds like close to is a fine soft fizz, flakes landing on snow and on a coat, under a
 *  hush. A texture of tiny grains (each a millisecond or two of noise, their loudness spread wide, as flakes are) in
 *  two loops of different lengths, so the pattern never repeats in step, high-passed so it sits above the wind.
 *  `drift` > 0 adds the hiss of snow carried across the crust on a slow swell (spindrift). */
export function snow(ctx: BaseAudioContext, dest: AudioNode, o: SnowOpts = {}): Bed {
  const { density = 1, brightness = 0.5, seed = 2, level = 1, fadeIn = 4, drift = 0 } = o;
  const s = shell(ctx, dest, level, fadeIn);
  const sr = ctx.sampleRate;
  const hp = biquad(ctx, 'highpass', 1800 + 1200 * brightness, 0.6);
  const air = biquad(ctx, 'peaking', 6500, 0.8, 3 * brightness);
  const lp = biquad(ctx, 'lowpass', 9000 + 4000 * brightness, 0.5);
  hp.connect(air).connect(lp).connect(s.out);

  for (const [i, secs] of [[0, 7.3], [1, 9.1]] as const) {
    const r = rng(seed * 13 + i);
    const buf = makeBuffer(ctx, secs, 2, (c, d) => {
      const rate = 260 * density; // grains a second per side and loop
      let t = 0;
      while (true) {
        t += -Math.log(r() + 1e-9) / rate;
        const at = Math.floor(t * sr);
        if (at >= d.length) break;
        const amp = Math.min(0.9, 0.05 * Math.exp(gauss(r) * 0.85));
        const tau = (0.25 + r() * 1.4) * 1e-3 * sr;
        const len = Math.min(d.length - at, Math.ceil(tau * 6));
        for (let k = 0; k < len; k++) d[at + k] += amp * (r() * 2 - 1) * Math.exp(-k / tau);
      }
      // a breath of air under the flakes, very low
      for (let k = 0; k < d.length; k++) d[k] += (r() * 2 - 1) * 0.004;
      // the loop's ends meet without a click: fade both ends in a few ms
      const f = Math.round(0.004 * sr);
      for (let k = 0; k < f; k++) { d[k] *= k / f; d[d.length - 1 - k] *= k / f; }
      void c;
    });
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const g = gainNode(ctx, 1);
    src.connect(g).connect(hp);
    src.start(ctx.currentTime, r() * secs);
    s.sources.push(src);
    // the snowfall thickens and thins on the scale of half a minute
    const w = wander(seed + 40 + i, 0.4);
    s.parts.push(driver(ctx, 0.5, (t0, t1) => follow(g.gain, t0, t1, 0.5, (t) => 0.55 + 0.6 * w(t))));
  }

  if (drift > 0) {
    const bp = biquad(ctx, 'bandpass', 3200, 0.7), g = gainNode(ctx, 0);
    const shelf = biquad(ctx, 'highshelf', 6000, 0.7, 4);
    s.sources.push(noiseLoop(ctx, 'pink', bp, { seed: seed + 5 }));
    bp.connect(shelf).connect(g).connect(s.out);
    const gust = wander(seed + 77, 1.2), fl = wander(seed + 78, 6);
    s.parts.push(driver(ctx, 0.2, (t0, t1) => {
      follow(g.gain, t0, t1, 0.2, (t) => drift * 0.5 * Math.max(0, gust(t) - 0.35) ** 1.5 * (0.7 + 0.6 * fl(t)));
      follow(bp.frequency, t0, t1, 0.2, (t) => 2400 + 2200 * gust(t));
    }));
  }
  return s.bed;
}

export interface WaterOpts { seed?: number; level?: number; fadeIn?: number; calm?: number; every?: number }

/** A lake's edge: small laps against stone or ice every few seconds (a swell of low noise, then a few drops as it
 *  falls back) over a faint ripple of water. `calm` 1 is glass, 0 a breeze on it; `every` the mean seconds between
 *  laps. Built as a texture (two loops of unequal length, laps placed at random), as laps have no slow trend. */
export function lakeEdge(ctx: BaseAudioContext, dest: AudioNode, o: WaterOpts = {}): Bed {
  const { seed = 3, level = 1, fadeIn = 3, calm = 0.6, every = 3.2 } = o;
  const s = shell(ctx, dest, level, fadeIn);
  const sr = ctx.sampleRate;
  const lp = biquad(ctx, 'lowpass', 2600 - 900 * calm, 0.5);
  lp.connect(s.out);
  for (const [i, secs] of [[0, 17.3], [1, 23.9]] as const) {
    const r = rng(seed * 101 + i);
    const buf = makeBuffer(ctx, secs, 2, (c, d) => {
      let t = r() * every;
      while (t < secs - 2.5) {
        const pan = r();
        const side = c === 0 ? Math.cos(pan * Math.PI / 2) : Math.sin(pan * Math.PI / 2);
        const amp = (0.12 + 0.18 * r()) * (1.2 - calm * 0.5) * side;
        // the lap: noise under a swell, low-passed in place
        const at = Math.floor(t * sr), len = Math.floor((0.7 + 0.8 * r()) * sr);
        const tmp = new Float32Array(Math.min(len, d.length - at));
        for (let k = 0; k < tmp.length; k++) {
          const x = k / tmp.length;
          tmp[k] = (r() * 2 - 1) * Math.sin(Math.PI * Math.min(1, x * 3.5)) ** 2 * Math.exp(-x * 3);
        }
        lowpass1(tmp, sr, 500 + 500 * r());
        lowpass1(tmp, sr, 900);
        for (let k = 0; k < tmp.length; k++) d[at + k] += tmp[k] * amp * 6;
        // as it falls back: a few small drops
        const drops = 1 + Math.floor(r() * 4);
        for (let j = 0; j < drops; j++) bubbleInto(d, sr, at + Math.floor((0.25 + 0.5 * r()) * len), 700 + 1500 * r(), amp * (0.25 + 0.3 * r()));
        t += every * (0.5 + r());
      }
      // the ripple of open water: a faint low hiss
      const hiss = new Float32Array(d.length);
      for (let k = 0; k < d.length; k++) hiss[k] = (r() * 2 - 1);
      lowpass1(hiss, sr, 700); highpass1(hiss, sr, 120);
      for (let k = 0; k < d.length; k++) d[k] += hiss[k] * 0.05 * (1.3 - calm);
      const f = Math.round(0.01 * sr);
      for (let k = 0; k < f; k++) { d[k] *= k / f; d[d.length - 1 - k] *= k / f; }
    });
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    src.connect(lp);
    src.start(ctx.currentTime, r() * secs);
    s.sources.push(src);
  }
  return s.bed;
}

/** A bubble's ring into an array (van den Doel's model): a sine at the bubble's Minnaert frequency rising as it
 *  damps, which is the "plip" of a drop. f0 in Hz (500 to 2500 for drops), amp its peak. */
export function bubbleInto(d: Float32Array, sr: number, at: number, f0: number, amp: number) {
  const damp = 0.043 * f0 + 0.0014 * f0 ** 1.5;
  const rise = 0.1 * damp;
  const len = Math.min(d.length - at, Math.ceil(sr * 5 / damp));
  let ph = 0;
  for (let k = 0; k < len; k++) {
    const t = k / sr;
    ph += 2 * Math.PI * f0 * (1 + rise * t) / sr;
    const a = Math.min(1, k / (0.0006 * sr));
    d[at + k] += amp * a * Math.sin(ph) * Math.exp(-damp * t);
  }
}

export interface SurfOpts { seed?: number; level?: number; fadeIn?: number; distance?: number; period?: number }

/** Surf: waves that build, break and wash back, each its own voice (three, taking turns), on a low roar of the sea
 *  beyond. `distance` 0 at the water's edge to 1 from the cliff-top (darker, softer breaks, more roar). */
export function surf(ctx: BaseAudioContext, dest: AudioNode, o: SurfOpts = {}): Bed {
  const { seed = 4, level = 1, fadeIn = 4, distance = 0.5, period = 9 } = o;
  const s = shell(ctx, dest, level, fadeIn);
  const roarLp = biquad(ctx, 'lowpass', 500 - 200 * distance, 0.5), roarG = gainNode(ctx, 0.35 + 0.25 * distance);
  s.sources.push(noiseLoop(ctx, 'brown', roarLp, { seed: seed + 1 }));
  roarLp.connect(roarG).connect(s.out);
  const voices = [0, 1, 2].map((i) => {
    const lp = biquad(ctx, 'lowpass', 300, 0.6), g = gainNode(ctx, 0), p = ctx.createStereoPanner();
    s.sources.push(noiseLoop(ctx, i === 1 ? 'white' : 'pink', lp, { seed: seed + 10 + i }));
    lp.connect(g).connect(p).connect(s.out);
    return { lp, g, p };
  });
  const r = rng(seed * 7);
  let next = 0.5, turn = 0;
  const top = 6000 - 4200 * distance;
  s.parts.push(driver(ctx, 0.5, (t0, t1) => {
    while (next < t1) {
      if (next >= t0 - 0.01) {
        const v = voices[turn++ % 3], t = Math.max(next, ctx.currentTime);
        const size = 0.55 + 0.45 * r(), build = 1.4 + 1.2 * r(), wash = 3 + 3 * r();
        v.p.pan.setValueAtTime(r() * 1.2 - 0.6, t);
        v.lp.frequency.cancelScheduledValues(t); v.g.gain.cancelScheduledValues(t);
        v.lp.frequency.setValueAtTime(250, t);
        v.lp.frequency.exponentialRampToValueAtTime(900 + 500 * size, t + build);
        v.lp.frequency.exponentialRampToValueAtTime(top * (0.7 + 0.3 * size), t + build + 0.25);
        v.lp.frequency.exponentialRampToValueAtTime(700, t + build + wash);
        v.g.gain.setValueAtTime(0.0001, t);
        v.g.gain.exponentialRampToValueAtTime(0.25 * size, t + build);
        v.g.gain.exponentialRampToValueAtTime(size * (1 - 0.4 * distance), t + build + 0.2);
        v.g.gain.exponentialRampToValueAtTime(0.0001, t + build + wash);
      }
      next += period * (0.6 + 0.8 * r());
    }
  }));
  return s.bed;
}

export interface BrookOpts { seed?: number; level?: number; fadeIn?: number; size?: number }

/** Running water: a river's babble, many small bubbles at random over a band of noise that churns fast, in two
 *  loops of unequal length. `size` 0 a creek over stones, 1 a full river (more roar, deeper, fewer clear plips). */
export function brook(ctx: BaseAudioContext, dest: AudioNode, o: BrookOpts = {}): Bed {
  const { seed = 5, level = 1, fadeIn = 3, size = 0.5 } = o;
  const s = shell(ctx, dest, level, fadeIn);
  const sr = ctx.sampleRate;
  const eq = biquad(ctx, 'peaking', 500, 0.7, 2 + 4 * size);
  eq.connect(s.out);
  for (const [i, secs] of [[0, 11.7], [1, 14.3]] as const) {
    const r = rng(seed * 59 + i);
    const buf = makeBuffer(ctx, secs, 2, (c, d) => {
      const rate = 120 - 60 * size;
      let t = 0;
      while (true) {
        t += -Math.log(r() + 1e-9) / rate;
        const at = Math.floor(t * sr);
        if (at >= d.length - sr * 0.1) break;
        const f0 = 300 * Math.pow(2, r() * (3 - size * 1.2));
        bubbleInto(d, sr, at, f0, 0.05 * Math.exp(gauss(r) * 0.5));
      }
      const churn = new Float32Array(d.length);
      for (let k = 0; k < d.length; k++) churn[k] = r() * 2 - 1;
      lowpass1(churn, sr, 1400 - 500 * size); highpass1(churn, sr, 150);
      // fast churning: the band's loudness wanders at a few hertz
      let a = 0.5;
      for (let k = 0; k < d.length; k++) {
        if (k % 64 === 0) a += (r() - 0.5) * 0.08, a = Math.max(0.2, Math.min(1, a));
        d[k] += churn[k] * a * (0.18 + 0.3 * size);
      }
      const f = Math.round(0.01 * sr);
      for (let k = 0; k < f; k++) { d[k] *= k / f; d[d.length - 1 - k] *= k / f; }
      void c;
    });
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    src.connect(eq);
    src.start(ctx.currentTime, r() * secs);
    s.sources.push(src);
  }
  return s.bed;
}

export interface ToneOpts { seed?: number; level?: number; fadeIn?: number; hum?: number }

/** The still air of a big room (a nave, a library): a low soft rumble of the building and the city outside, very
 *  quiet, with a slow breath in it. */
export function roomTone(ctx: BaseAudioContext, dest: AudioNode, o: ToneOpts = {}): Bed {
  const { seed = 6, level = 1, fadeIn = 3, hum = 0.3 } = o;
  const s = shell(ctx, dest, level, fadeIn);
  const lp = biquad(ctx, 'lowpass', 260, 0.5), g = gainNode(ctx, 0.6);
  s.sources.push(noiseLoop(ctx, 'brown', lp, { seed }));
  lp.connect(g).connect(s.out);
  const mid = biquad(ctx, 'bandpass', 700, 0.4), mg = gainNode(ctx, 0.05);
  s.sources.push(noiseLoop(ctx, 'pink', mid, { seed: seed + 1 }));
  mid.connect(mg).connect(s.out);
  const osc = ctx.createOscillator(), og = gainNode(ctx, 0.02 * hum);
  osc.frequency.value = 58; osc.connect(og).connect(s.out); osc.start(); s.sources.push(osc);
  const w = wander(seed + 3, 0.5);
  s.parts.push(driver(ctx, 0.5, (t0, t1) => follow(g.gain, t0, t1, 0.5, (t) => 0.45 + 0.3 * w(t))));
  return s.bed;
}

export interface CicadaOpts { seed?: number; level?: number; fadeIn?: number; count?: number }

/** Cicadas in the maquis on a hot afternoon: a few insects, each a fast buzz (a pulse train near 5 kHz, its rate
 *  ~120 Hz) in long phrases that swell and stop, scattered across the stereo field. */
export function cicadas(ctx: BaseAudioContext, dest: AudioNode, o: CicadaOpts = {}): Bed {
  const { seed = 7, level = 1, fadeIn = 3, count = 4 } = o;
  const s = shell(ctx, dest, level, fadeIn);
  const r = rng(seed);
  for (let i = 0; i < count; i++) {
    const car = ctx.createOscillator(), am = ctx.createOscillator(), amG = gainNode(ctx, 0.5), body = gainNode(ctx, 0.5);
    const bp = biquad(ctx, 'bandpass', 4200 + 2200 * r(), 3), g = gainNode(ctx, 0), p = ctx.createStereoPanner();
    car.type = 'sawtooth'; car.frequency.value = 4200 + 2000 * r();
    am.type = 'square'; am.frequency.value = 90 + 70 * r();
    am.connect(amG).connect(body.gain);
    car.connect(body).connect(bp).connect(g).connect(p).connect(s.out);
    p.pan.value = r() * 1.6 - 0.8;
    car.start(); am.start(); s.sources.push(car, am);
    const rr = rng(seed * 3 + i);
    let next = rr() * 4;
    s.parts.push(driver(ctx, 0.5, (t0, t1) => {
      while (next < t1) {
        if (next >= t0 - 0.01) {
          const t = Math.max(next, ctx.currentTime), len = 3 + 9 * rr(), peak = (0.04 + 0.05 * rr()) / count;
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(peak, t + 1.2);
          g.gain.setValueAtTime(peak, t + len);
          g.gain.linearRampToValueAtTime(0, t + len + 0.6);
          next = t + len + 1 + 6 * rr();
        } else next += 1;
      }
    }));
  }
  return s.bed;
}

export interface RainOpts { seed?: number; level?: number; fadeIn?: number; heavy?: number; leaves?: number }

/** Rain on a valley's trees: a dense patter (tiny clicks, many a second, their loudness spread wide), a hiss under
 *  it, and every so often a fat drip off a leaf. `heavy` 0 a fine drizzle to 1 a shower; `leaves` how much of it
 *  falls on leaves (brighter, more drips) rather than ground. */
export function rain(ctx: BaseAudioContext, dest: AudioNode, o: RainOpts = {}): Bed {
  const { seed = 8, level = 1, fadeIn = 3, heavy = 0.5, leaves = 0.6 } = o;
  const s = shell(ctx, dest, level, fadeIn);
  const sr = ctx.sampleRate;
  const lp = biquad(ctx, 'lowpass', 5000 + 4000 * leaves, 0.5), hp = biquad(ctx, 'highpass', 250, 0.6);
  lp.connect(hp).connect(s.out);
  for (const [i, secs] of [[0, 8.3], [1, 10.9]] as const) {
    const r = rng(seed * 71 + i);
    const buf = makeBuffer(ctx, secs, 2, (_c, d) => {
      const rate = 300 + 1500 * heavy;
      let t = 0;
      while (true) {
        t += -Math.log(r() + 1e-9) / rate;
        const at = Math.floor(t * sr);
        if (at >= d.length - sr * 0.1) break;
        const amp = Math.min(0.8, 0.06 * Math.exp(gauss(r) * 0.8));
        const tau = (0.2 + 0.8 * r()) * 1e-3 * sr;
        for (let k = 0; k < tau * 5; k++) d[at + k] += amp * (r() * 2 - 1) * Math.exp(-k / tau);
        if (r() < 0.004 * (0.5 + leaves)) bubbleInto(d, sr, at, 900 + 2200 * r(), 0.06 + 0.06 * r());
      }
      const hiss = new Float32Array(d.length);
      for (let k = 0; k < d.length; k++) hiss[k] = r() * 2 - 1;
      lowpass1(hiss, sr, 3000);
      for (let k = 0; k < d.length; k++) d[k] += hiss[k] * (0.05 + 0.1 * heavy);
      const f = Math.round(0.01 * sr);
      for (let k = 0; k < f; k++) { d[k] *= k / f; d[d.length - 1 - k] *= k / f; }
    });
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    src.connect(lp);
    src.start(ctx.currentTime, r() * secs);
    s.sources.push(src);
  }
  return s.bed;
}

/** A looped stereo buffer whose two sides are filled by `fill` (n + fade samples each, folded seamless), started at a
 *  random point and pushed onto the bed's sources. */
function loopInto(ctx: BaseAudioContext, s: ReturnType<typeof shell>, dest: AudioNode, secs: number, seed: number, fill: (d: Float32Array, r: () => number) => void) {
  const sr = ctx.sampleRate, n = Math.round(secs * sr), fade = Math.round(Math.min(1.5, secs / 4) * sr);
  const buf = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const r = rng(seed * 7 + c * 101);
    const d = new Float32Array(n + fade);
    fill(d, r);
    buf.copyToChannel(loopable(d, fade) as Float32Array<ArrayBuffer>, c);
  }
  const src = ctx.createBufferSource();
  src.buffer = buf; src.loop = true;
  src.connect(dest);
  src.start(ctx.currentTime, rng(seed)() * secs);
  s.sources.push(src);
  return src;
}

/** The RMS of a buffer's samples. */
const rms = (d: Float32Array) => { let e = 0; for (let k = 0; k < d.length; k++) e += d[k] * d[k]; return Math.sqrt(e / d.length) || 1; };

export interface RiverOpts { seed?: number; level?: number; fadeIn?: number; distance?: number }

/** A river heard from some way off (Wyoming's Snake River from the bluff, round two of the review: fainter,
 *  and real water, not a boil): the broad smooth wash of the water and, under it, the riffles' low gurgle in
 *  small clusters, as water over stones makes it. Far water loses its highs first, so nothing much above 2 kHz and
 *  no close plips; its surge is slow, over seconds. (The first try, `brook`, churned its noise's loudness every
 *  millisecond and scattered bright bubbles up to 2.4 kHz: that is the sizzle of a frying pan.) `distance` 0 the
 *  bank, 1 the edge of hearing. */
export function river(ctx: BaseAudioContext, dest: AudioNode, o: RiverOpts = {}): Bed {
  const { seed = 51, level = 1, fadeIn = 3, distance = 0.6 } = o;
  const s = shell(ctx, dest, level, fadeIn);
  const sr = ctx.sampleRate;
  const lp = biquad(ctx, 'lowpass', 1900 - 1100 * distance, 0.5), hp = biquad(ctx, 'highpass', 110, 0.6);
  lp.connect(hp).connect(s.out);
  for (const [i, secs] of [[0, 13.1], [1, 17.9]] as const) {
    loopInto(ctx, s, lp, secs, seed * 61 + i, (d, r) => {
      const n = d.length;
      for (let k = 0; k < n; k++) d[k] = r() * 2 - 1;
      lowpass1(d, sr, 950); lowpass1(d, sr, 1200); highpass1(d, sr, 140);
      const w = rms(d);
      const ph = [r(), r(), r()].map((x) => x * 2 * Math.PI);
      for (let k = 0; k < n; k++) {
        const t = k / sr;
        d[k] *= (0.06 / w) * (0.82 + 0.1 * Math.sin(2 * Math.PI * 0.11 * t + ph[0]) + 0.06 * Math.sin(2 * Math.PI * 0.37 * t + ph[1]) + 0.03 * Math.sin(2 * Math.PI * 0.83 * t + ph[2]));
      }
      // the riffles: clusters of two to six low bubbles (200 to 600 Hz), a few clusters a second
      const g = new Float32Array(n);
      let t = 0;
      while (true) {
        t += -Math.log(r() + 1e-9) / (3.2 - 1.4 * distance);
        const at = Math.floor(t * sr);
        if (at >= n - sr * 0.4) break;
        const base = 200 * 2 ** (r() * 1.6);
        for (let j = 0, m = 2 + Math.floor(r() * 5); j < m; j++) bubbleInto(g, sr, at + Math.floor(r() * 0.14 * sr), base * (0.8 + 0.5 * r()), 0.022 * Math.exp(gauss(r) * 0.5));
      }
      lowpass1(g, sr, 1700);
      for (let k = 0; k < n; k++) d[k] += g[k];
    });
  }
  return s.bed;
}

export interface SageOpts { seed?: number; level?: number; fadeIn?: number; strength?: number; gustiness?: number }

/** Wind through sagebrush in open country (round two): a soft airy rush with no low rumble
 *  (`wind`'s body is for big weather over ice), and the dry rustle of the bushes' small stiff leaves, which comes
 *  only with the gusts and goes in the lulls. `strength` 0..1 how windy; `gustiness` how much it comes and goes. */
export function sage(ctx: BaseAudioContext, dest: AudioNode, o: SageOpts = {}): Bed {
  const { seed = 52, level = 1, fadeIn = 3, strength = 0.5, gustiness = 0.7 } = o;
  const s = shell(ctx, dest, level, fadeIn);
  const sr = ctx.sampleRate;
  const gust = wander(seed, 1.4), fl = wander(seed + 3, 5);
  // the breeze: pink noise in a broad band that rises a little with each gust
  const bp = biquad(ctx, 'bandpass', 600, 0.45), hp = biquad(ctx, 'highpass', 200, 0.6), bg = gainNode(ctx, 0);
  s.sources.push(noiseLoop(ctx, 'pink', bp, { seed: seed + 1 }));
  bp.connect(hp).connect(bg).connect(s.out);
  // the rustle: leaf against leaf in tiny bursts (two to six contacts within a few ms), dry and high
  const rbp = biquad(ctx, 'bandpass', 3600, 0.55), rlp = biquad(ctx, 'lowpass', 8500, 0.5), rg = gainNode(ctx, 0);
  rbp.connect(rlp).connect(rg).connect(s.out);
  for (const [i, secs] of [[0, 6.7], [1, 8.3]] as const) {
    loopInto(ctx, s, rbp, secs, seed * 17 + i, (d, r) => {
      let t = 0;
      while (true) {
        t += -Math.log(r() + 1e-9) / 85;
        const at = Math.floor(t * sr);
        if (at >= d.length - sr * 0.05) break;
        const a0 = 0.05 * Math.exp(gauss(r) * 0.7);
        for (let j = 0, m = 2 + Math.floor(r() * 5); j < m; j++) {
          const c = at + Math.floor(r() * 0.022 * sr), tau = (0.12 + 0.5 * r()) * 1e-3 * sr, a = a0 * (0.4 + 0.6 * r());
          for (let k = 0; k < tau * 6 && c + k < d.length; k++) d[c + k] += a * (r() * 2 - 1) * Math.exp(-k / tau);
        }
      }
    });
  }
  const body = 0.3 + 0.7 * strength;
  s.parts.push(driver(ctx, 0.25, (t0, t1) => {
    follow(bg.gain, t0, t1, 0.25, (t) => body * (1 - gustiness + gustiness * gust(t)) * 0.9);
    follow(bp.frequency, t0, t1, 0.25, (t) => 380 + 700 * gust(t));
    follow(rg.gain, t0, t1, 0.12, (t) => strength * 1.8 * Math.max(0, gust(t) - 0.32) ** 1.3 * (0.75 + 0.5 * fl(t)));
  }));
  return s.bed;
}

export interface SandOpts { seed?: number; level?: number; fadeIn?: number; wind?: number }
export interface SandBed extends Bed { stir(v: number, seconds?: number): void }

/** Blown sand over the dunes (Arrakis): the grains' hiss, a fine dry sheet of it (finer than snow's ticks), swelling
 *  with the gusts over a soft breeze, and now and then sand sliding off a crest, a soft pour. `stir(v)` 0..1 is the
 *  ground waking under it: the hiss rises and shivers, as the sand does over a worm's approach. */
export function sand(ctx: BaseAudioContext, dest: AudioNode, o: SandOpts = {}): SandBed {
  const { seed = 53, level = 1, fadeIn = 3, wind: w = 0.5 } = o;
  const s = shell(ctx, dest, level, fadeIn);
  const sr = ctx.sampleRate;
  const gust = wander(seed, 1.1);
  const hp = biquad(ctx, 'highpass', 2600, 0.6), air = biquad(ctx, 'peaking', 6500, 0.8, 3), lp = biquad(ctx, 'lowpass', 11000, 0.5);
  const hg = gainNode(ctx, 0), trem = gainNode(ctx, 1), stirG = gainNode(ctx, 0);
  hp.connect(air).connect(lp).connect(hg).connect(trem).connect(s.out);
  for (const [i, secs] of [[0, 5.9], [1, 7.7]] as const) {
    loopInto(ctx, s, hp, secs, seed * 23 + i, (d, r) => {
      let t = 0;
      while (true) {
        t += -Math.log(r() + 1e-9) / 1400;
        const at = Math.floor(t * sr);
        if (at >= d.length - 64) break;
        const a = 0.03 * Math.exp(gauss(r) * 0.6), tau = (0.05 + 0.2 * r()) * 1e-3 * sr;
        for (let k = 0; k < tau * 6; k++) d[at + k] += a * (r() * 2 - 1) * Math.exp(-k / tau);
      }
    });
  }
  // the ground waking: more grains, shivering at 11 Hz
  hp.connect(stirG).connect(trem);
  const lfo = ctx.createOscillator(), depth = gainNode(ctx, 0);
  lfo.frequency.value = 11; lfo.connect(depth).connect(trem.gain); lfo.start();
  s.sources.push(lfo);
  // the breeze under it
  const bp = biquad(ctx, 'bandpass', 800, 0.5), bg = gainNode(ctx, 0);
  s.sources.push(noiseLoop(ctx, 'pink', bp, { seed: seed + 1 }));
  bp.connect(bg).connect(s.out);
  // a pour off a crest every eight seconds or so: a soft band of noise that swells and slides down
  const pbp = biquad(ctx, 'bandpass', 2200, 0.9), pg = gainNode(ctx, 0);
  s.sources.push(noiseLoop(ctx, 'pink', pbp, { seed: seed + 2 }));
  pbp.connect(pg).connect(s.out);
  const r = rng(seed * 3);
  let next = ctx.currentTime + 2 + 4 * r();
  s.parts.push(driver(ctx, 0.25, (t0, t1) => {
    follow(hg.gain, t0, t1, 0.25, (t) => (0.35 + 0.9 * w) * (0.45 + 0.75 * gust(t)));
    follow(bg.gain, t0, t1, 0.25, (t) => 0.5 * w * (0.4 + 0.6 * gust(t)));
    while (next < t1) {
      const len = 1.4 + 1.8 * r(), a = 0.35 + 0.35 * r();
      pg.gain.setValueAtTime(0.0001, next);
      pg.gain.exponentialRampToValueAtTime(a, next + len * 0.35);
      pg.gain.exponentialRampToValueAtTime(0.0001, next + len);
      pbp.frequency.setValueAtTime(2800, next);
      pbp.frequency.exponentialRampToValueAtTime(1400, next + len);
      next += 5 + 7 * r();
    }
  }));
  const bed = s.bed as SandBed;
  bed.stir = (v, sec = 1) => {
    const t = ctx.currentTime, x = Math.max(0, Math.min(1, v));
    stirG.gain.setTargetAtTime(1.6 * x, t, sec / 3);
    depth.gain.setTargetAtTime(0.55 * x, t, sec / 3);
  };
  return bed;
}

export interface SquareOpts { seed?: number; level?: number; fadeIn?: number; air?: number }

/** A quiet city square in the morning (the Vatican's, Holy Cities' island, November 5, 2026): the city's far wash,
 *  traffic and voices blurred by distance into a soft band that swells and settles over tens of seconds, kept above
 *  200 Hz so it never rumbles (a laptop cannot play below that, and a phone turns it to mush), and the air moving
 *  across the paving now and then. No crowd and no fountain: a recording would do those better than noise can.
 *  `air` 0..1 is how much the morning's gusts show. */
export function square(ctx: BaseAudioContext, dest: AudioNode, o: SquareOpts = {}): Bed {
  const { seed = 71, level = 1, fadeIn = 3, air = 0.4 } = o;
  const s = shell(ctx, dest, level, fadeIn);
  const swell = wander(seed, 0.35), talk = wander(seed + 5, 1.7), gust = wander(seed + 7, 0.9);
  // the far wash: pink noise in a broad band, darker as it ebbs
  const hp = biquad(ctx, 'highpass', 210, 0.6), lp = biquad(ctx, 'lowpass', 1800, 0.5), g = gainNode(ctx, 0);
  s.sources.push(noiseLoop(ctx, 'pink', hp, { seed: seed + 1, seconds: 11 }));
  hp.connect(lp).connect(g).connect(s.out);
  // the voices' band in it, faint and restless
  const vbp = biquad(ctx, 'bandpass', 650, 1.4), vg = gainNode(ctx, 0);
  s.sources.push(noiseLoop(ctx, 'pink', vbp, { seed: seed + 2, seconds: 9 }));
  vbp.connect(vg).connect(s.out);
  // the air over the stones: a soft band that comes with the gusts and goes in the lulls
  const abp = biquad(ctx, 'bandpass', 1500, 0.5), ag = gainNode(ctx, 0);
  s.sources.push(noiseLoop(ctx, 'pink', abp, { seed: seed + 3, seconds: 13 }));
  abp.connect(ag).connect(s.out);
  s.parts.push(driver(ctx, 0.25, (t0, t1) => {
    follow(g.gain, t0, t1, 0.25, (t) => 0.5 * (0.65 + 0.5 * swell(t)));
    follow(lp.frequency, t0, t1, 0.25, (t) => 1300 + 900 * swell(t));
    follow(vg.gain, t0, t1, 0.25, (t) => 0.16 * (0.4 + 0.8 * talk(t)));
    follow(vbp.frequency, t0, t1, 0.25, (t) => 520 + 260 * talk(t));
    follow(ag.gain, t0, t1, 0.25, (t) => air * 1.1 * Math.max(0, gust(t) - 0.35) ** 1.4);
    follow(abp.frequency, t0, t1, 0.25, (t) => 900 + 1600 * gust(t));
  }));
  return s.bed;
}
