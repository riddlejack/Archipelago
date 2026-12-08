// Recordings (round three, October 29, 2026). Jack heard the synthesized water as the ocean, as underwater and as dry rice in a bag, and said open-source recordings were fine: there was no need to rebuild how a hand in water or a Wyoming river sounds from scratch. So these beds and voices play published recordings: CC0 first, CC-BY with credit, each one's source,
// author, licence and address in site/public/_sound/CREDITS.md. A file is fetched from /_sound/ once and decoded; the
// review page's renders (tools/sound/render.mjs) hand theirs in with provide() instead, decoded by ffmpeg.
import { gainNode, loopable } from './synth';

const given = new Map<string, AudioBuffer>();
const givenData = new Map<string, Uint8Array>();
const fetched = new Map<string, Promise<AudioBuffer | null>>();
const fetchedData = new Map<string, Promise<Uint8Array | null>>();

/** The renders' door: a recording (or a data file) decoded outside the page, under the name the scenes ask for. */
export function provide(name: string, buf: AudioBuffer): void { given.set(name, buf); }
export function provideData(name: string, bytes: Uint8Array): void { givenData.set(name, bytes); }

/** A recording by its file name under /_sound/, decoded once; null if it is not there (a scene then leaves that
 *  layer silent, so a set not yet downloaded costs nothing but a 404). */
export function recording(ctx: BaseAudioContext, name: string): Promise<AudioBuffer | null> {
  const g = given.get(name);
  if (g) return Promise.resolve(g);
  let p = fetched.get(name);
  if (!p) {
    p = fetch(`/_sound/${name}`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => ctx.decodeAudioData(b))
      .catch(() => null);
    fetched.set(name, p);
  }
  return p;
}

/** A data file under /_sound/ (the Wyoming field), as bytes, or null. */
export function soundData(name: string): Promise<Uint8Array | null> {
  const g = givenData.get(name);
  if (g) return Promise.resolve(g);
  let p = fetchedData.get(name);
  if (!p) {
    p = fetch(`/_sound/${name}`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((b) => new Uint8Array(b)).catch(() => null);
    fetchedData.set(name, p);
  }
  return p;
}

/** A buffer's RMS over all its channels. */
export function rmsOf(buf: AudioBuffer): number {
  let s = 0, n = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i += 4) { s += d[i] * d[i]; n++; }
  }
  return Math.sqrt(s / Math.max(1, n));
}

const loops = new WeakMap<AudioBuffer, AudioBuffer>();
/** The recording made seamless once: its last `fade` seconds crossfaded into its head (synth.ts loopable). */
function seamless(ctx: BaseAudioContext, buf: AudioBuffer, fade: number): AudioBuffer {
  const have = loops.get(buf);
  if (have) return have;
  const f = Math.min(fade, buf.duration / 4);
  const parts: Float32Array<ArrayBuffer>[] = [];
  for (let c = 0; c < buf.numberOfChannels; c++) parts.push(loopable(buf.getChannelData(c).slice(), Math.round(f * buf.sampleRate)) as Float32Array<ArrayBuffer>);
  const out = ctx.createBuffer(buf.numberOfChannels, parts[0].length, buf.sampleRate);
  parts.forEach((d, c) => out.copyToChannel(d, c));
  loops.set(buf, out);
  return out;
}

/** Make recordings' seamless loops ahead of loopRecording (which then finds them made), one recording a task, so a
 *  set of them does not hold the page's main thread at once (November 5: Wyoming's five, made in one task when they
 *  had decoded, held it about 260 ms, a freeze at the intro's hand-over). `fade` as loopRecording's. */
export async function warmLoops(ctx: BaseAudioContext, bufs: (AudioBuffer | null | undefined)[], fade = 1.5): Promise<void> {
  for (const b of bufs) {
    if (!b) continue;
    seamless(ctx, b, fade);
    await new Promise((r) => setTimeout(r, 0));
  }
}

export interface LoopOpts { rms?: number; fade?: number; offset?: number; rate?: number; when?: number }
/** A recording as a bed's layer: looped seamlessly, levelled to `rms` (each recording arrives at one loudness, so the
 *  scene's mix alone sets how loud it is), from `offset` seconds in. Returns the source and its output gain (silent
 *  until the scene sets it). A mono recording plays twice, from two points half its length apart, panned a little
 *  apart, so it has some width without a phasey copy. */
export function loopRecording(ctx: BaseAudioContext, buf: AudioBuffer, dest: AudioNode, o: LoopOpts = {}) {
  const loop = seamless(ctx, buf, o.fade ?? 1.5);
  const k = (o.rms ?? 0.1) / Math.max(1e-6, rmsOf(loop));
  const out = gainNode(ctx, 0);
  out.connect(dest);
  const when = o.when ?? ctx.currentTime;
  const sources: AudioBufferSourceNode[] = [];
  const voices = loop.numberOfChannels === 1 ? [[-0.35, 0], [0.35, 0.5]] : [[0, 0]];
  for (const [pan, half] of voices) {
    const src = ctx.createBufferSource();
    src.buffer = loop;
    src.loop = true;
    src.playbackRate.value = o.rate ?? 1;
    const g = gainNode(ctx, k / Math.sqrt(voices.length));
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    src.connect(g).connect(p).connect(out);
    src.start(when, ((o.offset ?? 0) + half * loop.duration) % loop.duration);
    sources.push(src);
  }
  return { out, sources, stop(at = ctx.currentTime) { for (const s of sources) { try { s.stop(at); } catch {} } } };
}

/** A bed's layer, as beds.ts's beds are moved: set() a level, stop() to fade and let go. */
export interface Layer { set(v: number, seconds?: number): void; stop(seconds?: number): void }
export interface LayerOpts extends LoopOpts {
  /** a gentle low-pass (Hz), for a place heard from further off (the sea from the top of a cliff) */
  lowpass?: number;
}

/** A recording as a bed's layer (November 5, 2026: the Vatican's square, Mallorca's sea and wind, Barcelona's rain
 *  play published recordings, not noise): looped and levelled (loopRecording), through `lowpass` if given, silent
 *  until set. */
export function recordedLayer(ctx: BaseAudioContext, buf: AudioBuffer, dest: AudioNode, o: LayerOpts = {}): Layer {
  let into: AudioNode = dest;
  let lp: BiquadFilterNode | null = null;
  if (o.lowpass) {
    lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = o.lowpass; lp.Q.value = 0.5;
    lp.connect(dest);
    into = lp;
  }
  const l = loopRecording(ctx, buf, into, o);
  return {
    set(v, s = 0.8) { l.out.gain.setTargetAtTime(v, ctx.currentTime, Math.max(0.01, s) / 3); },
    stop(s = 1) {
      l.out.gain.setTargetAtTime(0, ctx.currentTime, Math.max(0.01, s) / 3);
      l.stop(ctx.currentTime + s + 0.1);
      setTimeout(() => { try { l.out.disconnect(); lp?.disconnect(); } catch {} }, (s + 0.3) * 1000);
    },
  };
}

/** The same for a recording fetched by its name under /_sound/ (or handed in as `buffer`, a render's door; null
 *  leaves it silent): a level set before it arrives is kept, and it comes in to that level over `fadeIn` seconds
 *  when it does. */
export function fetchedLayer(ctx: BaseAudioContext, name: string, dest: AudioNode, o: LayerOpts & { buffer?: AudioBuffer | null; fadeIn?: number } = {}): Layer {
  let level = 0, stopped = false;
  let layer: Layer | null = null;
  const start = (b: AudioBuffer | null) => {
    if (!b || stopped || layer) return;
    layer = recordedLayer(ctx, b, dest, o);
    layer.set(level, o.fadeIn ?? 1.5);
  };
  if (o.buffer !== undefined) start(o.buffer);
  else void recording(ctx, name).then(start);
  return {
    set(v, s = 0.8) { level = v; layer?.set(v, s); },
    stop(s = 1) { stopped = true; layer?.stop(s); },
  };
}

/** The parts of a recording louder than `share` of its loudest 50 ms, joined with short crossfades and made
 *  seamless: the swishes of a hand-in-water recording without the pauses between them, for a voice that sounds
 *  whenever the visitor's hand moves. */
export function activeLoop(ctx: BaseAudioContext, buf: AudioBuffer, share = 0.35, fade = 0.06): AudioBuffer {
  const sr = buf.sampleRate, hop = Math.round(sr * 0.05);
  const ch = buf.numberOfChannels;
  const env: number[] = [];
  for (let i = 0; i + hop <= buf.length; i += hop) {
    let s = 0;
    for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c); for (let j = i; j < i + hop; j += 2) s += d[j] * d[j]; }
    env.push(Math.sqrt(s / (hop * ch / 2)));
  }
  const top = Math.max(...env, 1e-9);
  const runs: [number, number][] = [];
  let a = -1;
  env.forEach((v, k) => {
    if (v >= top * share) { if (a < 0) a = k; }
    else if (a >= 0) { if (k - a >= 3) runs.push([a * hop, k * hop]); a = -1; }
  });
  if (a >= 0 && env.length - a >= 3) runs.push([a * hop, env.length * hop]);
  if (!runs.length) runs.push([0, buf.length]);
  const fl = Math.round(fade * sr);
  const total = runs.reduce((s, [x, y]) => s + (y - x) - fl, fl);
  const parts: Float32Array<ArrayBuffer>[] = [];
  for (let c = 0; c < ch; c++) {
    const d = buf.getChannelData(c), out = new Float32Array(total);
    let at = 0;
    for (const [x, y] of runs) {
      for (let j = x; j < y; j++) {
        const t = j - x, w = t < fl ? t / fl : 1;
        const k2 = at + t;
        if (k2 < total) out[k2] = out[k2] * (t < fl ? 1 - w : 0) + d[j] * w;
      }
      at += (y - x) - fl;
    }
    parts.push(loopable(out, Math.min(fl * 4, Math.floor(total / 4))) as Float32Array<ArrayBuffer>);
  }
  const out = ctx.createBuffer(ch, parts[0].length, sr);
  parts.forEach((d, c) => out.copyToChannel(d, c));
  return out;
}

/** A hand skimming still water, following the drag (Elevation's lake, round three): the recording's active parts
 *  looped, silent at rest, up with the hand's speed (0..1), a little brighter and quicker when it is fast. No reverb:
 *  he heard too much reverb in every drop and drag of round two. */
export function skimVoice(ctx: BaseAudioContext, dest: AudioNode, buf: AudioBuffer, o: { rms?: number; share?: number; release?: number; offset?: number } = {}) {
  const loop = activeLoop(ctx, buf, o.share ?? 0.35);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.value = 3000;
  const g = gainNode(ctx, 0);
  const src = ctx.createBufferSource();
  src.buffer = loop;
  src.loop = true;
  const k = (o.rms ?? 0.1) / Math.max(1e-6, rmsOf(loop));
  const pre = gainNode(ctx, k);
  src.connect(pre).connect(lp).connect(g).connect(dest);
  src.start(ctx.currentTime, (o.offset ?? Math.random()) * loop.duration);
  const release = o.release ?? 0.22;
  let was = 0;
  return {
    set(speed: number, at = ctx.currentTime) {
      const v = Math.max(0, Math.min(1, speed));
      const tau = v > was ? 0.05 : release;
      was = v;
      g.gain.setTargetAtTime(0.35 * v ** 0.9, at, tau);
      lp.frequency.setTargetAtTime(2200 + 9000 * v, at, tau);
      src.playbackRate.setTargetAtTime(0.94 + 0.12 * v, at, 0.2);
    },
    stop(at = ctx.currentTime) { g.gain.setTargetAtTime(0, at, 0.1); try { src.stop(at + 0.5); } catch {} },
  };
}
