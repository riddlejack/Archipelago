// One-shots: the sounds a visitor causes (an ice crack, a ripple, a thumper, a candle lit) and the transitions (a
// cloud passing). Most are built sample by sample into a buffer at the moment they are asked for (a few ms of work),
// because the physics is easiest there: lake ice's descending "pew" is dispersion, a drop's "plip" a bubble's ring.
import { bubbleInto } from './beds';
import { biquad, gainNode, gauss, highpass1, lowpass1, makeBuffer, noiseLoop, normalize, playBuffer, rng, wander, driver, follow } from './synth';

export type CrackKind = 'sing' | 'boom' | 'snap';
export interface CrackOpts { kind?: CrackKind; strength?: number; pan?: number; seed?: number; gain?: number }

/** One dispersive chirp added into `d` from sample `at`: a flexural wave in a plate of ice reaches the ear high
 *  frequencies first (their speed goes as the square root of frequency), so a crack's click arrives smeared into a
 *  fast fall from fmax to fmin over `span` seconds: the "pew" of a frozen lake. The phase is closed-form:
 *  f(t) = 1/(t/D + 1/sqrt(fmax))^2. */
function chirpInto(d: Float32Array, sr: number, at: number, fmax: number, fmin: number, span: number, amp: number, decay: number) {
  const b = 1 / Math.sqrt(fmax), D = span / (1 / Math.sqrt(fmin) - b);
  const len = Math.min(d.length - at, Math.ceil(sr * span * 1.15));
  for (let k = 0; k < len; k++) {
    const t = k / sr;
    const ph = 2 * Math.PI * D * (1 / b - 1 / (t / D + b));
    const f = 1 / (t / D + b) ** 2;
    if (f < fmin * 0.8) break;
    // fast attack, a ring that thins as the chirp falls; low frequencies a touch louder (more time per hertz there)
    const env = Math.min(1, k / (0.0015 * sr)) * Math.exp(-t / (span * decay)) * Math.min(1, (fmax / f) ** 0.15);
    d[at + k] += amp * env * Math.sin(ph);
  }
}

/** A crack in the ice. `sing` the thin, wide lake's crack: a snap and descending "pew" chirps, echoing in from the
 *  shores (the sound Abisko's lake makes on a cold night); `boom` thick ice: a dull crack and a long low groan;
 *  `snap` the surface crust close by: a dry high snap with a little tinkle, no echoes. `strength` 0..1 (a crack's
 *  length): louder, more echoes, deeper boom. */
export function iceCrackBuffer(ctx: BaseAudioContext, o: CrackOpts = {}): AudioBuffer {
  const { kind = 'sing', strength = 0.6, seed = 1 } = o;
  const sr = ctx.sampleRate;
  const secs = kind === 'snap' ? 0.9 : kind === 'boom' ? 3.2 : 2.6;
  // a weak crack is quieter than a strong one by its physics' share and by this
  const peak = 0.55 + 0.4 * strength;
  return normalize(makeBuffer(ctx, secs, 2, (c, d) => {
    const r = rng(seed * 977 + c * 13);
    const shared = rng(seed * 977);
    const off = Math.floor((c ? 0.0007 : 0) * sr); // the second ear a little later: width without a panner
    // the snap: a few ms of bright noise
    const snapLen = Math.floor((kind === 'boom' ? 0.012 : 0.006) * sr);
    const snap = new Float32Array(snapLen * 4);
    for (let k = 0; k < snap.length; k++) snap[k] = (r() * 2 - 1) * Math.exp(-k / snapLen);
    if (kind === 'boom') lowpass1(snap, sr, 2500); else highpass1(snap, sr, 900);
    for (let k = 0; k < snap.length && off + k < d.length; k++) d[off + k] += snap[k] * (0.5 + 0.4 * strength);

    if (kind === 'sing') {
      const n = 2 + Math.round(strength * 4);
      let t = 0.004;
      for (let i = 0; i < n; i++) {
        const far = i / n;
        const span = (0.09 + 0.22 * shared() + 0.25 * far) * (0.8 + 0.4 * strength);
        const fmax = 5200 - 2600 * far, fmin = 160 + 140 * shared();
        const amp = (0.55 - 0.35 * far) * (0.6 + 0.4 * strength) * (0.75 + 0.5 * shared());
        // each arrival is a few paths a hair apart, which beat: the ring of a real crack rather than a pure tone
        for (let j = 0; j < 3; j++) chirpInto(d, sr, off + Math.floor((t + j * 0.0011 * r()) * sr), fmax, fmin, span * (1 + (j - 1) * 0.035), amp / 2.2, 0.55);
        t += 0.06 + 0.32 * shared() * (0.5 + far);
      }
      // the floe's low answer
      const boomF = 70 + 30 * shared();
      for (let k = 0; k < Math.min(d.length - off, sr * 1.4); k++) {
        const tt = k / sr;
        d[off + k] += 0.18 * strength * Math.sin(2 * Math.PI * boomF * tt * (1 - 0.08 * tt)) * Math.exp(-tt / 0.35) * Math.min(1, tt / 0.01);
      }
    } else if (kind === 'boom') {
      // a few short low chirps (thick ice disperses less audibly), then the groan: low noise under a slow swell
      for (let i = 0; i < 2; i++) chirpInto(d, sr, off + Math.floor((0.01 + 0.09 * i * shared()) * sr), 1400, 90, 0.05 + 0.04 * shared(), 0.35, 0.7);
      const groan = new Float32Array(Math.floor(2.6 * sr));
      for (let k = 0; k < groan.length; k++) groan[k] = r() * 2 - 1;
      lowpass1(groan, sr, 140); lowpass1(groan, sr, 220);
      const f = 48 + 18 * shared();
      for (let k = 0; k < groan.length && off + k < d.length; k++) {
        const tt = k / sr;
        const sw = Math.min(1, tt / 0.04) * Math.exp(-tt / (0.6 + 0.6 * strength));
        d[off + k] += sw * (groan[k] * 3.2 + 0.45 * Math.sin(2 * Math.PI * f * tt * (1 - 0.05 * tt))) * (0.5 + 0.5 * strength);
      }
    } else {
      // snap: two short high chirps and a scatter of tinkles (ice needles falling over the crust)
      chirpInto(d, sr, off + Math.floor(0.002 * sr), 9000, 1800, 0.025, 0.35, 0.6);
      chirpInto(d, sr, off + Math.floor((0.015 + 0.02 * shared()) * sr), 7000, 1400, 0.035, 0.22, 0.6);
      const tinkles = 4 + Math.round(6 * strength);
      for (let i = 0; i < tinkles; i++) {
        const at = off + Math.floor((0.02 + 0.35 * r() ** 1.5) * sr);
        const f = 3500 + 5000 * r(), a = 0.05 * (0.4 + r());
        for (let k = 0; k < sr * 0.03 && at + k < d.length; k++) d[at + k] += a * Math.sin(2 * Math.PI * f * k / sr) * Math.exp(-k / (0.004 * sr));
      }
    }
  }), peak);
}

/** Play a crack into `dest` (dry) and `wet` (the room's reverb send: on a lake the crack's tail is the far shore). */
export function iceCrack(ctx: BaseAudioContext, dest: AudioNode, wet: AudioNode | null, when: number, o: CrackOpts = {}) {
  const buf = iceCrackBuffer(ctx, o);
  const g = o.gain ?? 1;
  playBuffer(ctx, buf, dest, when, { gain: g, pan: o.pan ?? 0 });
  if (wet) playBuffer(ctx, buf, wet, when, { gain: g * (o.kind === 'snap' ? 0.15 : o.kind === 'boom' ? 0.6 : 0.45), pan: o.pan ?? 0 });
}

/** A stone thrown in: a deep plunk (a big bubble, low and quick) with a splash and the small drops falling back. */
export function stoneBuffer(ctx: BaseAudioContext, strength = 1, seed = 1): AudioBuffer {
  const sr = ctx.sampleRate;
  return normalize(makeBuffer(ctx, 0.9, 1, (_c, d) => {
    const r = rng(seed * 43);
    const splash = new Float32Array(Math.floor(0.08 * sr));
    for (let k = 0; k < splash.length; k++) splash[k] = (r() * 2 - 1) * Math.exp(-k / (0.012 * sr));
    lowpass1(splash, sr, 2400); highpass1(splash, sr, 200);
    for (let k = 0; k < splash.length; k++) d[k] += splash[k] * 0.5;
    bubbleInto(d, sr, Math.floor(0.006 * sr), 260 + 120 * r(), 0.9);
    bubbleInto(d, sr, Math.floor(0.03 * sr), 520 + 200 * r(), 0.3);
    for (let i = 0; i < 6; i++) bubbleInto(d, sr, Math.floor((0.12 + 0.45 * r()) * sr), 900 + 1600 * r(), 0.08 + 0.08 * r());
  }), 0.85 * strength);
}

/** Far ice in the night: now and then (every `every` seconds on average) a crack somewhere out on the lake, dark
 *  and soft, mostly its echo. `kind` as the visitor's crack (Jack's pick, `boom`: the thick ice's dull crack and
 *  groan, heard from far off). A bed in all but name: stop() ends it. */
export function distantIce(ctx: BaseAudioContext, dest: AudioNode, wet: AudioNode, o: { every?: number; seed?: number; gain?: number; first?: number; kind?: CrackKind } = {}) {
  const { every = 24, seed = 9, gain = 0.25, first = 3, kind = 'boom' } = o;
  const r = rng(seed);
  let next = ctx.currentTime + first;
  // far off the highs are gone: a boom keeps its groan (low sound carries over ice), a sing only its ring and echoes
  const boom = kind === 'boom';
  const dark = biquad(ctx, 'lowpass', boom ? 900 : 1600, 0.6), thin = biquad(ctx, 'highpass', boom ? 60 : 220, 0.6), g = gainNode(ctx, gain);
  dark.connect(thin).connect(g).connect(dest);
  const darkWet = biquad(ctx, 'lowpass', boom ? 1200 : 2200, 0.6), gw = gainNode(ctx, gain * 1.6);
  darkWet.connect(gw).connect(wet);
  const d = driver(ctx, 1, (_t0, t1) => {
    while (next < t1) {
      const buf = iceCrackBuffer(ctx, { kind, strength: 0.3 + 0.5 * r(), seed: Math.floor(r() * 1000) });
      const pan = r() * 1.6 - 0.8;
      playBuffer(ctx, buf, dark, next, { pan });
      playBuffer(ctx, buf, darkWet, next, { pan });
      next += every * (0.4 + 1.2 * r());
    }
  });
  return {
    /** 0..1 on its own gain (the island's bed fading for the descent takes the far ice with it) */
    set(v: number, s = 1) { g.gain.setTargetAtTime(gain * v, ctx.currentTime, s / 3); gw.gain.setTargetAtTime(gain * 1.6 * v, ctx.currentTime, s / 3); },
    stop() { d.stop(); g.gain.setTargetAtTime(0, ctx.currentTime, 0.3); gw.gain.setTargetAtTime(0, ctx.currentTime, 0.3); },
  };
}

export type DropKind = 'plip' | 'lap';
/** A ripple's sound: `plip` a drop's bubble or two and a hair of splash (the finger touching the water); `lap` a soft
 *  low slosh with a drop as it settles (the hand moving through it). */
export function dropBuffer(ctx: BaseAudioContext, kind: DropKind, strength = 0.6, seed = 1): AudioBuffer {
  const sr = ctx.sampleRate;
  return normalize(makeBuffer(ctx, kind === 'lap' ? 0.9 : 0.35, 1, (_c, d) => {
    const r = rng(seed * 31);
    if (kind === 'plip') {
      const splash = Math.floor(0.006 * sr);
      for (let k = 0; k < splash * 3; k++) d[k] += (r() * 2 - 1) * Math.exp(-k / splash) * 0.08 * strength;
      lowpass1(d, sr, 3500);
      const f0 = 700 + 900 * r();
      bubbleInto(d, sr, Math.floor(0.004 * sr), f0, 0.5 * (0.5 + 0.5 * strength));
      if (r() < 0.7) bubbleInto(d, sr, Math.floor((0.02 + 0.05 * r()) * sr), f0 * (1.3 + 0.6 * r()), 0.18);
    } else {
      const len = Math.floor(0.6 * sr);
      const tmp = new Float32Array(len);
      for (let k = 0; k < len; k++) {
        const x = k / len;
        tmp[k] = (r() * 2 - 1) * Math.sin(Math.PI * Math.min(1, x * 4)) ** 2 * Math.exp(-x * 4);
      }
      lowpass1(tmp, sr, 600); lowpass1(tmp, sr, 900); highpass1(tmp, sr, 90);
      for (let k = 0; k < len; k++) d[k] += tmp[k] * 4.5 * strength;
      bubbleInto(d, sr, Math.floor((0.18 + 0.15 * r()) * sr), 500 + 600 * r(), 0.12 * strength);
      if (r() < 0.6) bubbleInto(d, sr, Math.floor((0.3 + 0.2 * r()) * sr), 900 + 700 * r(), 0.07 * strength);
    }
  }), (kind === 'lap' ? 0.5 : 0.6) * (0.5 + 0.5 * strength));
}

export interface WhooshOpts { dur?: number; kind?: 'air' | 'deep' | 'breath'; peak?: number; pan?: number; gain?: number; seed?: number }

/** A cloud passing the camera: noise under a band-pass that rises and falls with the swell. `air` a broad soft
 *  rush; `deep` lower, with a slow flutter and a rumble, like flying through the cloud; `breath` short and high,
 *  barely there. `peak` 0..1 is where in `dur` it is loudest. The two sides sweep a little apart, so it passes. */
export function whoosh(ctx: BaseAudioContext, dest: AudioNode, when: number, o: WhooshOpts = {}) {
  const { dur = 2.6, kind = 'air', peak = 0.55, pan = 0, gain = 1, seed = 1 } = o;
  const lo = kind === 'deep' ? 120 : kind === 'breath' ? 900 : 260;
  const hi = kind === 'deep' ? 900 : kind === 'breath' ? 4200 : 2000;
  const out = gainNode(ctx, 0);
  const merger = ctx.createChannelMerger(2);
  const panNode = ctx.createStereoPanner();
  panNode.pan.value = pan;
  merger.connect(out).connect(panNode).connect(dest);
  const tp = when + dur * peak, end = when + dur;
  const srcs: AudioScheduledSourceNode[] = [];
  for (let c = 0; c < 2; c++) {
    const split = ctx.createChannelSplitter(2);
    const bp = biquad(ctx, 'bandpass', lo, kind === 'breath' ? 1.2 : 0.8);
    const src = noiseLoop(ctx, kind === 'deep' ? 'brown' : 'pink', split, { seed: seed + c * 5, when });
    srcs.push(src);
    split.connect(bp, c);
    bp.connect(merger, 0, c);
    const lag = c ? dur * 0.06 : 0;
    bp.frequency.setValueAtTime(lo, when);
    bp.frequency.exponentialRampToValueAtTime(hi, tp + lag);
    bp.frequency.exponentialRampToValueAtTime(lo * 1.2, end);
  }
  const level = gain * (kind === 'deep' ? 1.6 : kind === 'breath' ? 1.3 : 1.6);
  out.gain.setValueAtTime(0.0001, when);
  out.gain.exponentialRampToValueAtTime(level, tp);
  out.gain.exponentialRampToValueAtTime(0.0001, end);
  if (kind === 'deep') {
    // a flutter (the cloud's billows) and a rumble under it
    const lfo = ctx.createOscillator(), lg = gainNode(ctx, level * 0.25);
    lfo.frequency.value = 5.5; lfo.connect(lg).connect(out.gain);
    lfo.start(when); lfo.stop(end); srcs.push(lfo);
    const lp = biquad(ctx, 'lowpass', 90, 0.7), rg = gainNode(ctx, 0);
    srcs.push(noiseLoop(ctx, 'brown', lp, { seed: seed + 11, when }));
    lp.connect(rg).connect(panNode);
    rg.gain.setValueAtTime(0.0001, when);
    rg.gain.exponentialRampToValueAtTime(gain * 1.4, tp);
    rg.gain.exponentialRampToValueAtTime(0.0001, end);
  }
  for (const s of srcs) s.stop(end + 0.05);
  srcs[0].onended = () => { out.disconnect(); panNode.disconnect(); };
}

/** The thumper: a sprung hammer on a stake in the sand, a low knock (a body falling in pitch) with a wooden click
 *  on top and a trickle of sand after. */
export function thumpBuffer(ctx: BaseAudioContext, strength = 1, seed = 1): AudioBuffer {
  const sr = ctx.sampleRate;
  return normalize(makeBuffer(ctx, 0.9, 1, (_c, d) => {
    const r = rng(seed * 17);
    let ph = 0;
    for (let k = 0; k < sr * 0.6; k++) {
      const t = k / sr;
      ph += 2 * Math.PI * (52 + 40 * Math.exp(-t / 0.03)) / sr;
      d[k] += 0.8 * strength * Math.sin(ph) * Math.exp(-t / 0.16) * Math.min(1, t / 0.002);
    }
    const knock = new Float32Array(Math.floor(0.05 * sr));
    for (let k = 0; k < knock.length; k++) knock[k] = (r() * 2 - 1) * Math.exp(-k / (0.006 * sr));
    lowpass1(knock, sr, 1500); highpass1(knock, sr, 300);
    for (let k = 0; k < knock.length; k++) d[k] += knock[k] * 0.9 * strength;
    const trickle = new Float32Array(Math.floor(0.5 * sr));
    for (let k = 0; k < trickle.length; k++) trickle[k] = (r() < 0.02 ? (r() * 2 - 1) : 0) + (r() * 2 - 1) * 0.08;
    highpass1(trickle, sr, 2500);
    const at = Math.floor(0.06 * sr);
    for (let k = 0; k < trickle.length && at + k < d.length; k++) d[at + k] += trickle[k] * 0.12 * strength * Math.exp(-k / (0.15 * sr));
  }), 0.9 * strength);
}

export type WormKind = 'deep' | 'roar' | 'far';
/** The worm coming, for `dur` seconds from `when` to the breach: the ground's sub-rumble swelling, the sand's hiss
 *  rising to a rush as the dune is pushed aside, then (`roar`) a low growling breath at the breach. `far` is the
 *  same heard from farther off: thinner, mostly sand. */
export function worm(ctx: BaseAudioContext, dest: AudioNode, when: number, o: { dur?: number; kind?: WormKind; gain?: number; seed?: number; pan?: number } = {}) {
  const { dur = 7, kind = 'deep', gain = 1, seed = 1, pan = 0 } = o;
  const end = when + dur + (kind === 'roar' ? 3.2 : 2.2);
  const out = gainNode(ctx, gain);
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  out.connect(p).connect(dest);
  const srcs: AudioScheduledSourceNode[] = [];
  // rumble: brown noise under a low-pass, and a low sine that wavers
  const rlp = biquad(ctx, 'lowpass', 70, 0.8), rg = gainNode(ctx, 0);
  srcs.push(noiseLoop(ctx, 'brown', rlp, { seed: seed + 1, when }));
  rlp.connect(rg).connect(out);
  const sub = ctx.createOscillator(), sg = gainNode(ctx, 0), subLfo = ctx.createOscillator(), subLg = gainNode(ctx, 3);
  sub.frequency.value = 34; subLfo.frequency.value = 0.7;
  subLfo.connect(subLg).connect(sub.frequency);
  sub.connect(sg).connect(out);
  sub.start(when); subLfo.start(when); srcs.push(sub, subLfo);
  const far = kind === 'far' ? 0.35 : 1;
  rg.gain.setValueAtTime(0.0001, when);
  rg.gain.exponentialRampToValueAtTime(2.6 * far, when + dur);
  rg.gain.exponentialRampToValueAtTime(0.0001, end);
  sg.gain.setValueAtTime(0, when);
  sg.gain.linearRampToValueAtTime(0.25 * far, when + dur);
  sg.gain.linearRampToValueAtTime(0, end);
  rlp.frequency.setValueAtTime(50, when);
  rlp.frequency.exponentialRampToValueAtTime(180, when + dur);
  // sand: a band of noise rising in pitch and loudness, churned fast as the dune moves
  const sbp = biquad(ctx, 'bandpass', 600, 0.6), sgn = gainNode(ctx, 0), churn = gainNode(ctx, 1);
  srcs.push(noiseLoop(ctx, 'pink', sbp, { seed: seed + 2, when }));
  sbp.connect(churn).connect(sgn).connect(out);
  sbp.frequency.setValueAtTime(500, when);
  sbp.frequency.exponentialRampToValueAtTime(kind === 'far' ? 2600 : 1800, when + dur);
  sbp.frequency.exponentialRampToValueAtTime(700, end);
  sgn.gain.setValueAtTime(0.0001, when);
  sgn.gain.exponentialRampToValueAtTime(kind === 'far' ? 0.5 : 0.9, when + dur);
  sgn.gain.exponentialRampToValueAtTime(0.0001, end);
  const ch = wander(seed + 3, 8);
  const d = driver(ctx, 0.1, (t0, t1) => follow(churn.gain, Math.max(t0, when), Math.min(t1, end), 0.08, (t) => 0.5 + 0.9 * ch(t)));
  setTimeout(() => d.stop(), (end - ctx.currentTime + 0.5) * 1000);
  if (kind === 'roar') {
    // a breath through a huge throat: noise through two low formants, swelling at the breach
    const f1 = biquad(ctx, 'bandpass', 210, 3), f2 = biquad(ctx, 'bandpass', 520, 4), fg = gainNode(ctx, 0);
    srcs.push(noiseLoop(ctx, 'pink', f1, { seed: seed + 4, when }));
    srcs.push(noiseLoop(ctx, 'pink', f2, { seed: seed + 5, when }));
    f1.connect(fg); f2.connect(fg); fg.connect(out);
    const t = when + dur;
    fg.gain.setValueAtTime(0.0001, t - 0.8);
    fg.gain.exponentialRampToValueAtTime(3.5, t + 0.5);
    fg.gain.exponentialRampToValueAtTime(0.0001, t + 3.1);
    f1.frequency.setValueAtTime(240, t - 0.8); f1.frequency.exponentialRampToValueAtTime(150, t + 3);
    f2.frequency.setValueAtTime(600, t - 0.8); f2.frequency.exponentialRampToValueAtTime(380, t + 3);
  }
  for (const s of srcs) s.stop(end + 0.05);
  srcs[0].onended = () => { out.disconnect(); p.disconnect(); };
  return end;
}

export type CandleKind = 'catch' | 'match' | 'clink';
/** A candle lit. `catch` the wick taking the flame: a soft breathy "fff" and a small low puff; `match` a match struck
 *  and flaring first; `clink` the flame's catch with the faint ring of the brass holder as the taper is set down. */
export function candleBuffer(ctx: BaseAudioContext, kind: CandleKind, seed = 1): AudioBuffer {
  const sr = ctx.sampleRate;
  return normalize(makeBuffer(ctx, kind === 'match' ? 1.3 : 1.0, 1, (_c, d) => {
    const r = rng(seed * 101);
    let at = 0;
    if (kind === 'match') {
      // the strike: a scratch (noise chopped fast), then the flare's hiss
      const len = Math.floor(0.14 * sr);
      const tmp = new Float32Array(len);
      for (let k = 0; k < len; k++) tmp[k] = (r() * 2 - 1) * (r() < 0.25 ? 1 : 0.25) * Math.sin(Math.PI * k / len);
      highpass1(tmp, sr, 1500); lowpass1(tmp, sr, 7000);
      for (let k = 0; k < len; k++) d[k] += tmp[k] * 0.5;
      const flare = new Float32Array(Math.floor(0.45 * sr));
      for (let k = 0; k < flare.length; k++) flare[k] = (r() * 2 - 1) * Math.min(1, k / (0.01 * sr)) * Math.exp(-k / (0.12 * sr));
      highpass1(flare, sr, 1200); lowpass1(flare, sr, 6000);
      for (let k = 0; k < flare.length; k++) d[len + k] += flare[k] * 0.35;
      at = Math.floor(0.55 * sr);
    }
    // the catch: a breath of noise falling in brightness, and a small low puff
    const len = Math.floor(0.35 * sr);
    const tmp = new Float32Array(len);
    for (let k = 0; k < len; k++) tmp[k] = (r() * 2 - 1) * Math.min(1, k / (0.012 * sr)) * Math.exp(-k / (0.09 * sr));
    lowpass1(tmp, sr, 2600); highpass1(tmp, sr, 300);
    for (let k = 0; k < len && at + k < d.length; k++) d[at + k] += tmp[k] * 0.5;
    for (let k = 0; k < 0.12 * sr && at + k < d.length; k++) {
      const t = k / sr;
      d[at + k] += 0.18 * Math.sin(2 * Math.PI * (70 + 40 * Math.exp(-t / 0.02)) * t) * Math.exp(-t / 0.05) * Math.min(1, t / 0.004);
    }
    // two or three tiny crackles of the wick
    for (let i = 0; i < 2 + Math.floor(r() * 2); i++) {
      const c = at + Math.floor((0.05 + 0.3 * r()) * sr);
      for (let k = 0; k < 0.002 * sr && c + k < d.length; k++) d[c + k] += (r() * 2 - 1) * 0.12 * Math.exp(-k / (0.0004 * sr));
    }
    if (kind === 'clink') {
      // a small brass ring: inharmonic partials (a cup's modes), quick to die
      const c = at + Math.floor(0.32 * sr);
      const modes = [1, 2.32, 4.25, 6.63].map((m) => 1180 * m * (1 + 0.01 * gauss(r)));
      for (let k = 0; k < 0.6 * sr && c + k < d.length; k++) {
        const t = k / sr;
        let v = 0;
        modes.forEach((f, i) => { v += Math.sin(2 * Math.PI * f * t) * Math.exp(-t / (0.18 / (1 + i))) / (1 + i); });
        d[c + k] += 0.06 * v * Math.min(1, t / 0.0008);
      }
    }
  }), 0.7);
}

/** A drag's sound (Abisko's aurora scrubber, any slider over the sky): a continuous voice whose loudness and colour
 *  follow the drag's speed, set from the pointer handler. `air` moving air, a soft swish; `fizz` a faint crackle
 *  (the aurora's sound in Sámi and Finnish accounts), its density following the speed. */
export function dragVoice(ctx: BaseAudioContext, dest: AudioNode, kind: 'air' | 'fizz', seed = 1) {
  const out = gainNode(ctx, 0);
  const pan = ctx.createStereoPanner();
  out.connect(pan).connect(dest);
  const srcs: AudioScheduledSourceNode[] = [];
  let bp: BiquadFilterNode;
  if (kind === 'air') {
    bp = biquad(ctx, 'bandpass', 500, 0.9);
    srcs.push(noiseLoop(ctx, 'pink', bp, { seed }));
    bp.connect(out);
  } else {
    // crackle: sparse clicks in a loop, through a band that brightens with speed
    const sr = ctx.sampleRate;
    const buf = makeBuffer(ctx, 5.3, 2, (c, d) => {
      const r = rng(seed * 5 + c);
      let t = 0;
      while (true) {
        t += -Math.log(r() + 1e-9) / 90;
        const at = Math.floor(t * sr);
        if (at >= d.length - 200) break;
        const amp = 0.25 * Math.exp(gauss(r) * 0.9), tau = (0.1 + 0.4 * r()) * 1e-3 * sr;
        for (let k = 0; k < tau * 5; k++) d[at + k] += amp * (r() * 2 - 1) * Math.exp(-k / tau);
      }
    });
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    bp = biquad(ctx, 'bandpass', 2500, 0.5);
    src.connect(bp).connect(out);
    src.start();
    srcs.push(src);
  }
  return {
    /** speed 0..1 (fractions of the drag's range a second, clamped), dir -1..1 for the pan */
    set(speed: number, dir = 0, at = ctx.currentTime) {
      const s = Math.max(0, Math.min(1, speed));
      out.gain.setTargetAtTime((kind === 'air' ? 0.9 : 0.7) * s ** 1.2, at, 0.06);
      bp.frequency.setTargetAtTime(kind === 'air' ? 350 + 1800 * s : 1500 + 3000 * s, at, 0.08);
      pan.pan.setTargetAtTime(Math.max(-0.6, Math.min(0.6, dir * 0.5)), at, 0.2);
    },
    stop() { out.gain.setTargetAtTime(0, ctx.currentTime, 0.1); for (const s of srcs) s.stop(ctx.currentTime + 0.6); },
  };
}
