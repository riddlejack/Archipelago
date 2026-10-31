// The photography section's sound, made in the browser (October 29, 2026). Jack asked for dynamic ambient sound on each island, quiet in most rooms nearly always, and no music (docs/ideation/2026-10-29-morning-review-2.verbatim.md,
// Q17). Everything here is synthesis: noise, filters and a few physical models, so nothing is downloaded, nothing
// needs a credit, and the same code renders the review page's samples (tools/sound/render.mjs, in an
// OfflineAudioContext) and plays in the rooms.
//
// This file is the kit: seeded noise, loops that do not click at the seam, a generated reverb, and the driver that
// schedules slow movement (gusts, swells) ahead of the clock, or all at once when the context is offline.

/** A small seeded generator (mulberry32), so a render is the same every time and a bed's gusts differ by seed. */
export function rng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A normal deviate from a uniform generator (Box-Muller). */
export const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());

export type Noise = 'white' | 'pink' | 'brown';

/** One channel of noise of the given colour, `n` samples long, peak about 1. */
function noiseData(kind: Noise, n: number, r: () => number): Float32Array {
  const d = new Float32Array(n);
  if (kind === 'white') for (let i = 0; i < n; i++) d[i] = r() * 2 - 1;
  else if (kind === 'pink') {
    // Paul Kellet's refined filter: within 0.05 dB of -3 dB an octave above 9 Hz
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < n; i++) {
      const w = r() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  } else {
    // brown: leaky integration of white, the leak keeps it from wandering off
    let last = 0;
    for (let i = 0; i < n; i++) { last = (last + 0.02 * (r() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
  }
  return d;
}

/** Fold the last `fade` samples into the first, equal-power, so a looped buffer has no seam (brown noise's slow
 *  wander clicks at a plain loop point). The array is `fade` samples longer than the loop it returns. */
export function loopable(d: Float32Array, fade: number): Float32Array {
  const n = d.length - fade;
  const out = d.slice(0, n);
  for (let i = 0; i < fade; i++) {
    const x = i / fade;
    out[i] = d[i] * Math.sin(x * Math.PI / 2) + d[n + i] * Math.cos(x * Math.PI / 2);
  }
  return out;
}

const noiseCache = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();

/** A stereo loop of noise (the two sides independent, so a bed is wide), cached per context and colour. */
export function noiseBuffer(ctx: BaseAudioContext, kind: Noise, seconds = 7, seed = 11): AudioBuffer {
  let m = noiseCache.get(ctx);
  if (!m) noiseCache.set(ctx, (m = new Map()));
  const key = `${kind}:${seconds}:${seed}`;
  const hit = m.get(key);
  if (hit) return hit;
  const sr = ctx.sampleRate, n = Math.round(seconds * sr), fade = Math.round(0.25 * sr);
  const buf = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const r = rng(seed * 7919 + c * 104729 + kind.length);
    buf.copyToChannel(loopable(noiseData(kind, n + fade, r), fade) as Float32Array<ArrayBuffer>, c);
  }
  m.set(key, buf);
  return buf;
}

/** A looping source of noise, started at a random point of its loop, into `out`. */
export function noiseLoop(ctx: BaseAudioContext, kind: Noise, out: AudioNode, opts: { seed?: number; seconds?: number; rate?: number; when?: number } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, kind, opts.seconds ?? 7, opts.seed ?? 11);
  src.loop = true;
  src.playbackRate.value = opts.rate ?? 1;
  src.connect(out);
  src.start(opts.when ?? ctx.currentTime, rng(opts.seed ?? 3)() * src.buffer.duration);
  return src;
}

/** A biquad, set and connected in one line. */
export function biquad(ctx: BaseAudioContext, type: BiquadFilterType, freq: number, q = 0.707, gain = 0): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q; f.gain.value = gain;
  return f;
}

export function gainNode(ctx: BaseAudioContext, v = 1): GainNode {
  const g = ctx.createGain();
  g.gain.value = v;
  return g;
}

/** Connect a chain of nodes in order; returns the first and last. */
export function chain<A extends AudioNode, B extends AudioNode>(first: A, ...rest: AudioNode[]): [A, B] {
  let prev: AudioNode = first;
  for (const n of rest) { prev.connect(n); prev = n; }
  return [first, prev as B];
}

/** A generated room or valley: stereo noise under an exponential decay that darkens as it goes (each side its own
 *  noise, so the tail is wide), after a pre-delay. `seconds` to -60 dB; `tone` 0 dark to 1 bright. */
export function reverb(ctx: BaseAudioContext, { seconds = 2.5, tone = 0.4, predelay = 0.02, seed = 5 } = {}): ConvolverNode {
  const sr = ctx.sampleRate, n = Math.round((seconds + predelay) * sr), pre = Math.round(predelay * sr);
  const buf = ctx.createBuffer(2, n, sr);
  const tau = seconds / 6.9;
  for (let c = 0; c < 2; c++) {
    const r = rng(seed * 31 + c);
    const d = new Float32Array(n);
    // a one-pole low-pass whose corner falls over the tail: high frequencies die first, as in air and snow
    let y = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr;
      const corner = 400 + (12000 * tone + 1500) * Math.exp(-t / (tau * (0.6 + tone)));
      const a = Math.exp(-2 * Math.PI * corner / sr);
      y = a * y + (1 - a) * (r() * 2 - 1);
      d[i] = y * Math.exp(-t / tau);
    }
    // unit energy, so rooms of every length sit at the same send level (a sound's energy passes through unchanged)
    let e = 0;
    for (let i = 0; i < n; i++) e += d[i] * d[i];
    // ...over the band the tail actually fills (its first corner, a one-pole's noise bandwidth), not the whole
    // spectrum: a dark tail at unit energy would lift what it passes by the share it leaves out
    const fill = Math.min(1, (Math.PI / 2) * (400 + 12000 * tone + 1500) / (sr / 2));
    const k = Math.sqrt(fill) / Math.sqrt(e + 1e-12);
    for (let i = 0; i < n; i++) d[i] *= k;
    buf.copyToChannel(d, c);
  }
  const cv = ctx.createConvolver();
  cv.normalize = false;
  cv.buffer = buf;
  return cv;
}

/** Schedules slow movement ahead of the clock: `fn(t0, t1)` writes every automation event between t0 and t1. Live,
 *  it runs every `step` seconds for the next window (a hidden tab's timers slow down, so the window is generous);
 *  offline (the review page's renders) it runs once for the whole render. stop() ends it. */
export function driver(ctx: BaseAudioContext, step: number, fn: (t0: number, t1: number) => void): { stop(): void } {
  const offline = typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext;
  if (offline) {
    fn(0, (ctx as OfflineAudioContext).length / ctx.sampleRate);
    return { stop() {} };
  }
  let until = ctx.currentTime;
  const pump = () => {
    const horizon = ctx.currentTime + step * 4;
    if (horizon > until) { fn(Math.max(until, ctx.currentTime), horizon); until = horizon; }
  };
  pump();
  const id = setInterval(pump, step * 1000);
  return { stop() { clearInterval(id); } };
}

/** A smooth random curve in 0..1 (summed slow sines with seeded phases and a wandering offset), for gusts and
 *  swells: `speed` 1 moves on the scale of ten seconds. */
export function wander(seed: number, speed = 1): (t: number) => number {
  const r = rng(seed);
  const parts = [0.043, 0.071, 0.13, 0.29].map((f) => ({ f: f * speed * (0.8 + 0.4 * r()), p: r() * Math.PI * 2, a: 0.5 + r() }));
  const sum = parts.reduce((s, p) => s + p.a, 0);
  return (t) => {
    let v = 0;
    for (const p of parts) v += p.a * Math.sin(2 * Math.PI * p.f * t + p.p);
    return 0.5 + 0.5 * (v / sum);
  };
}

/** Write a curve onto an AudioParam between t0 and t1 at `dt` steps (setTargetAtTime, so it glides between them). */
export function follow(param: AudioParam, t0: number, t1: number, dt: number, f: (t: number) => number) {
  for (let t = t0; t < t1; t += dt) param.setTargetAtTime(f(t + dt), t, dt * 0.6);
}

/** A mono or stereo AudioBuffer filled by `fill(channel, data)`. */
export function makeBuffer(ctx: BaseAudioContext, seconds: number, channels: 1 | 2, fill: (c: number, d: Float32Array) => void): AudioBuffer {
  const n = Math.max(1, Math.round(seconds * ctx.sampleRate));
  const buf = ctx.createBuffer(channels, n, ctx.sampleRate);
  for (let c = 0; c < channels; c++) {
    const d = new Float32Array(n);
    fill(c, d);
    buf.copyToChannel(d, c);
  }
  return buf;
}

/** Scale a buffer so its loudest sample is `peak`: one-shots are built at whatever level their physics gives, and
 *  leave here at one level, so the mix's fx bus alone sets how loud a click's answer is. */
export function normalize(buf: AudioBuffer, peak = 0.9): AudioBuffer {
  let m = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i])); }
  if (m > 0) for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); const k = peak / m; for (let i = 0; i < d.length; i++) d[i] *= k; }
  return buf;
}

/** Play a buffer once into `out` at `when`, through a stereo pan (-1 left to 1 right). */
export function playBuffer(ctx: BaseAudioContext, buf: AudioBuffer, out: AudioNode, when: number, { gain = 1, pan = 0, rate = 1 } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const g = gainNode(ctx, gain);
  const p = ctx.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  src.connect(g).connect(p).connect(out);
  src.start(when);
  src.onended = () => { src.disconnect(); g.disconnect(); p.disconnect(); };
  return src;
}

/** One-pole filters over an array in place, for one-shots built sample by sample. */
export function lowpass1(d: Float32Array, sr: number, hz: number) {
  const a = Math.exp(-2 * Math.PI * hz / sr);
  let y = 0;
  for (let i = 0; i < d.length; i++) { y = a * y + (1 - a) * d[i]; d[i] = y; }
}
export function highpass1(d: Float32Array, sr: number, hz: number) {
  const a = Math.exp(-2 * Math.PI * hz / sr);
  let y = 0, x1 = 0;
  for (let i = 0; i < d.length; i++) { y = a * (y + d[i] - x1); x1 = d[i]; d[i] = y; }
}
