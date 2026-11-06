// Sound in the islands' space (November 5, 2026, the islands' positional sound; Jack: "imagine this is video game
// development. What would you expect in terms of audio as you moved closer or further to things?"; the design:
// docs/photography-run/SOUND-DESIGN-2026-11-05.md, 4.2). Things in the world make sounds that come from where they are:
// the eye's distance to each gives it a level and takes its highs (the air), its bearing off the view's heading pans it,
// and one behind the listener is a little quieter and darker. No Doppler (nothing on the islands moves faster than a
// walk or a ferry), no reflections; occlusion is not built (none of the first emitters stands behind a ridge from where
// a visitor would hear it).
//
// THE MODEL (the design's notation, 0): an emitter has a falloff `r0 -> rMax, law, air`: full level within r0 metres,
// past it -6 dB a doubling for a point (-3 for a line), faded to nothing over the last 20% before rMax, its voice let go
// beyond; its low-pass 18 kHz / (1 + d / air). The pan is 0.7 of the sine of its bearing off the heading (a source
// overhead or under the eye is centred). Behind the listener: up to -2 dB and the low-pass x 0.7.
//
// LOOPS AND ONE-SHOTS. A loop (an engine, grazing) is a recording looped seamlessly through its own gain, low-pass and
// panner, started when it comes into hearing and stopped two seconds after it leaves. A one-shot (a hoof, a snort, a
// call) is one take from a bank, placed once when it is laid on the clock. Every parameter glides (tau 0.1 s), so the
// tick's ten steps a second never zip.
//
// VOICE LIMITS. At most LOOPS loops and SHOTS one-shots sound at once per island (on top of its beds). Each tick ranks
// the loops that could sound by level x priority; those past the limit fade over 0.5 s and are stopped after 2 s. A loop
// starts above 0.01 (-40 dB) and stops after 2 s under 0.004 (-48 dB). A one-shot under 0.01 is not played, nor one past
// the limit.
//
// COST. The tick runs from a timer ten times a second, off the frame: a distance, a pan and a few AudioParam writes an
// emitter. The recordings are decoded and their loops and banks made before the island is shown (warm(), one a task),
// never at the intro's hand-over. window.__soundEmitters() is the debug: each emitter's distance, level and state, and
// the tick's cost.
import { rmsOf } from './recorded';
import { gainNode, loopable } from './synth';

/** `r0 -> rMax, law, air` (the design's 0): metres, the law a point's (-6 dB a doubling) or a line's (-3). */
export interface Falloff { r0: number; rMax: number; line?: boolean; air: number }

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The level at `d` metres: 1 within r0, (r0/d)^k past it (k 1 a point, 0.5 a line), to nothing by rMax. */
export function falloff(d: number, f: Falloff): number {
  if (d >= f.rMax) return 0;
  const g = d <= f.r0 ? 1 : (f.r0 / d) ** (f.line ? 0.5 : 1);
  return g * (1 - smooth(0.8 * f.rMax, f.rMax, d));
}

/** The air's low-pass at `d` metres. */
export const airHz = (d: number, air: number) => 18000 / (1 + d / air);

/** dB to a gain. */
export const db = (v: number) => 10 ** (v / 20);

/** The listener: the eye, and the view's forward and right on the ground (camera.ts: heading 0 looks toward -z, a
 *  positive heading turns left). */
export interface Ear { x: number; y: number; z: number; fx: number; fz: number; rx: number; rz: number; ok: boolean }
export function ear(): Ear { return { x: 0, y: 0, z: 0, fx: 0, fz: -1, rx: 1, rz: 0, ok: false }; }
export function setEar(e: Ear, eye: ArrayLike<number>, headingDeg: number): Ear {
  const h = (headingDeg * Math.PI) / 180;
  e.x = eye[0]; e.y = eye[1]; e.z = eye[2];
  e.fx = -Math.sin(h); e.fz = -Math.cos(h);
  e.rx = Math.cos(h); e.rz = -Math.sin(h);
  e.ok = true;
  return e;
}

/** Where a point stands to the ear: its distance, pan (-0.7..0.7) and how far behind (0 ahead .. 1 straight behind). */
export interface Placed { d: number; pan: number; behind: number }
export function placeAt(e: Ear, x: number, y: number, z: number, out: Placed): Placed {
  const dx = x - e.x, dy = y - e.y, dz = z - e.z;
  const d = Math.hypot(dx, dy, dz);
  const k = 1 / Math.max(d, 0.5);
  out.d = d;
  out.pan = 0.7 * (dx * e.rx + dz * e.rz) * k;
  out.behind = Math.max(0, -(dx * e.fx + dz * e.fz) * k);
  return out;
}

/** A recording's seamless loop for an emitter (mono: a point has one voice), made once. */
const seamless = new WeakMap<AudioBuffer, { buf: AudioBuffer; norm: number }>();
function loopOf(ctx: BaseAudioContext, b: AudioBuffer, fade = 1.5): { buf: AudioBuffer; norm: number } {
  let s = seamless.get(b);
  if (!s) {
    const f = Math.round(Math.min(fade, b.duration / 4) * b.sampleRate);
    const d = loopable(b.getChannelData(0).slice(), f) as Float32Array<ArrayBuffer>;
    const buf = ctx.createBuffer(1, d.length, b.sampleRate);
    buf.copyToChannel(d, 0);
    s = { buf, norm: 0.1 / Math.max(1e-6, rmsOf(buf)) };
    seamless.set(b, s);
  }
  return s;
}

/** A one-shot bank (the cutting's bank.py: take k laid 50 ms into slot k of `slot` seconds), as its takes: each from
 *  its first sound (an encoder's priming moves it a few ms) to its end, levelled to one peak. */
const banks = new WeakMap<AudioBuffer, AudioBuffer[]>();
export function bankOf(ctx: BaseAudioContext, b: AudioBuffer, slot: number, count: number): AudioBuffer[] {
  const have = banks.get(b);
  if (have) return have;
  const d = b.getChannelData(0), sr = b.sampleRate, n = Math.round(slot * sr);
  const out: AudioBuffer[] = [];
  for (let k = 0; k < count; k++) {
    const a = k * n, z = Math.min(d.length, a + n);
    let pk = 0;
    for (let i = a; i < z; i++) pk = Math.max(pk, Math.abs(d[i]));
    if (pk <= 0) continue;
    let s = a, e = z - 1;
    while (s < z && Math.abs(d[s]) < pk * 0.04) s++;
    while (e > s && Math.abs(d[e]) < pk * 0.002) e--;
    s = Math.max(a, s - Math.round(0.004 * sr));
    e = Math.min(z, e + Math.round(0.01 * sr));
    const t = ctx.createBuffer(1, Math.max(1, e - s), sr);
    const c = d.slice(s, e);
    const g = 0.9 / pk;
    for (let i = 0; i < c.length; i++) c[i] *= g;
    t.copyToChannel(c, 0);
    out.push(t);
  }
  banks.set(b, out);
  return out;
}

/** Make loops' and banks' buffers ahead (one a task), so nothing is made at the moment an emitter first sounds. */
export async function warm(ctx: BaseAudioContext, loops: (AudioBuffer | null | undefined)[], bankList: [AudioBuffer | null | undefined, number, number][] = []): Promise<void> {
  for (const b of loops) { if (b) { loopOf(ctx, b); await new Promise((r) => setTimeout(r, 0)); } }
  for (const [b, slot, count] of bankList) { if (b) { bankOf(ctx, b, slot, count); await new Promise((r) => setTimeout(r, 0)); } }
}

/** A looping emitter: the scene sets its place (x, y, z), or its distance `d` (a line's, a hull's), its `level` (0..,
 *  on top of the distance's; 0 is silent) and `rate` each tick before Space.tick. */
export interface Loop {
  readonly name: string;
  x: number; y: number; z: number;
  /** the distance used in place of the point's when not null (a line, a hull) */
  d: number | null;
  level: number;
  rate: number;
  /** no pan (an on-board sound, all round the listener) */
  centred: boolean;
  /** last tick: the distance, the level sent, running */
  readonly heard: { d: number; g: number; on: boolean };
}

interface LoopState extends Loop {
  fall: Falloff; prio: number; gain: number;
  buf: AudioBuffer | null; norm: number;
  src: AudioBufferSourceNode | null; g: GainNode | null; lp: BiquadFilterNode | null; pan: StereoPannerNode | null;
  quietSince: number; want: number; rank: number;
  heard: { d: number; g: number; on: boolean };
}

export interface SpaceOpts { loops?: number; shots?: number }

export interface Space {
  readonly ear: Ear;
  /** A loop of `buf` (null: silent until set with setBuffer), at `gain` (dB over the recording levelled to RMS 0.1) at
   *  r0. Higher `prio` keeps a voice when the limit is reached. */
  loop(name: string, buf: AudioBuffer | null, fall: Falloff, o?: { gainDb?: number; prio?: number; centred?: boolean }): Loop;
  /** A one-shot of `buf` from (x, y, z) at audio time `when`, `gainDb` at r0 (the bank's takes peak at 0.9); false if it
   *  would not be heard or the voices are full. */
  shot(buf: AudioBuffer, x: number, y: number, z: number, fall: Falloff, when: number, o?: { gainDb?: number; rate?: number; d?: number }): boolean;
  /** The level a sound at (x, y, z) (or at distance d) would have now, 0..1, by its falloff alone. */
  levelAt(x: number, y: number, z: number, fall: Falloff): number;
  /** Place every loop from the ear (the scene has set their places). */
  tick(): void;
  /** Every loop down over `s` seconds and let go. */
  stop(s?: number): void;
  /** debug rows */
  rows(): { name: string; d: number; g: number; on: boolean }[];
  shotsNow(): number;
}

const TAU = 0.1;

export function createSpace(ctx: BaseAudioContext, dest: AudioNode, o: SpaceOpts = {}): Space {
  const MAX_LOOPS = o.loops ?? 6, MAX_SHOTS = o.shots ?? 6;
  const e = ear();
  const loops: LoopState[] = [];
  const P: Placed = { d: 0, pan: 0, behind: 0 };
  let shots = 0;
  let stopped = false;
  const ranked: LoopState[] = [];

  const start = (l: LoopState) => {
    if (!l.buf || l.src) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = l.buf;
    src.loop = true;
    src.playbackRate.value = l.rate;
    const g = gainNode(ctx, 0);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.value = 18000;
    const pan = ctx.createStereoPanner();
    src.connect(lp).connect(g).connect(pan).connect(dest);
    src.start(t, Math.random() * l.buf.duration);
    Object.assign(l, { src, g, lp, pan });
  };
  const release = (l: LoopState) => {
    if (!l.src) return;
    const { src, g, lp, pan } = l;
    try { src.stop(); } catch {}
    setTimeout(() => { try { src.disconnect(); lp!.disconnect(); g!.disconnect(); pan!.disconnect(); } catch {} }, 100);
    l.src = l.g = l.lp = l.pan = null;
  };

  return {
    ear: e,
    loop(name, buf, fall, lo = {}) {
      const l: LoopState = {
        name, x: 0, y: 0, z: 0, d: null, level: 0, rate: 1, centred: lo.centred ?? false,
        fall, prio: lo.prio ?? 1, gain: db(lo.gainDb ?? 0),
        buf: null, norm: 1, src: null, g: null, lp: null, pan: null, quietSince: -1, want: 0, rank: 0,
        heard: { d: Infinity, g: 0, on: false },
      };
      if (buf) { const s = loopOf(ctx, buf); l.buf = s.buf; l.norm = s.norm; }
      loops.push(l);
      return l;
    },
    shot(buf, x, y, z, fall, when, so = {}) {
      if (stopped || !e.ok || shots >= MAX_SHOTS) return false;
      placeAt(e, x, y, z, P);
      const d = so.d ?? P.d;
      const g = falloff(d, fall) * db(so.gainDb ?? 0) * (1 - 0.21 * P.behind);
      if (g < 0.01) return false;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = so.rate ?? 1;
      const gn = gainNode(ctx, g);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.value = airHz(d, fall.air) * (1 - 0.3 * P.behind);
      const pn = ctx.createStereoPanner();
      pn.pan.value = P.pan;
      src.connect(lp).connect(gn).connect(pn).connect(dest);
      shots++;
      src.onended = () => { shots--; try { src.disconnect(); lp.disconnect(); gn.disconnect(); pn.disconnect(); } catch {} };
      src.start(Math.max(when, ctx.currentTime));
      return true;
    },
    levelAt(x, y, z, fall) {
      if (!e.ok) return 0;
      return falloff(placeAt(e, x, y, z, P).d, fall);
    },
    tick() {
      if (stopped || !e.ok) return;
      const t = ctx.currentTime, now = performance.now();
      ranked.length = 0;
      for (const l of loops) {
        placeAt(e, l.x, l.y, l.z, P);
        const d = l.d ?? P.d;
        const behind = l.centred ? 0 : P.behind;
        l.want = l.buf ? falloff(d, l.fall) * l.level * (1 - 0.21 * behind) : 0;
        l.heard.d = d;
        if (l.want >= 0.004) ranked.push(l);
        // (the place's pan and low-pass, set now for whichever voice runs)
        if (l.src) {
          l.lp!.frequency.setTargetAtTime(airHz(d, l.fall.air) * (1 - 0.3 * behind), t, TAU);
          l.pan!.pan.setTargetAtTime(l.centred ? 0 : P.pan, t, TAU);
          l.src.playbackRate.setTargetAtTime(l.rate, t, 0.4);
        }
      }
      ranked.sort((a, b) => b.want * b.prio - a.want * a.prio);
      for (const l of loops) l.rank = MAX_LOOPS;
      for (let i = 0; i < ranked.length && i < MAX_LOOPS; i++) ranked[i].rank = i;
      for (let i = 0; i < loops.length; i++) {
        const l = loops[i];
        const audible = l.rank < MAX_LOOPS && l.want >= (l.src ? 0.004 : 0.01);
        if (audible) {
          if (!l.src) {
            start(l);
            if (l.src) {
              placeAt(e, l.x, l.y, l.z, P);
              const d = l.d ?? P.d;
              l.lp!.frequency.value = airHz(d, l.fall.air);
              l.pan!.pan.value = l.centred ? 0 : P.pan;
            }
          }
          l.quietSince = -1;
          l.g?.gain.setTargetAtTime(l.want * l.gain * l.norm, t, TAU);
        } else if (l.src) {
          if (l.quietSince < 0) l.quietSince = now;
          l.g!.gain.setTargetAtTime(0, t, 0.5 / 3);
          if (now - l.quietSince > 2000) release(l);
        }
        l.heard.g = l.src ? (audible ? l.want * l.gain : 0) : 0;
        l.heard.on = !!l.src;
      }
    },
    stop(s = 1) {
      stopped = true;
      const t = ctx.currentTime;
      for (const l of loops) if (l.g) l.g.gain.setTargetAtTime(0, t, Math.max(0.01, s) / 3);
      setTimeout(() => { for (const l of loops) release(l); }, (s + 0.2) * 1000);
    },
    rows() { return loops.map((l) => ({ name: l.name, d: l.heard.d, g: l.heard.g, on: l.heard.on })); },
    shotsNow: () => shots,
  };
}

/** The look-ahead scheduler's clock: an event at page time `pagePerf` (performance.now() ms) on the audio clock, so a
 *  sound lands when the frame that draws it is shown (less the output's latency). */
export function audioTimeOf(ctx: BaseAudioContext, pagePerf: number, perfNow = performance.now()): number {
  const lat = (ctx as AudioContext).outputLatency || (ctx as AudioContext).baseLatency || 0;
  return ctx.currentTime + (pagePerf - perfNow) / 1000 - lat;
}

/** The eye from the islands page's handle (engine.ts pose(): the eye and the heading, degrees), into `e`; false
 *  without an island. */
type Pose = { eye: [number, number, number]; heading: number };
/** While an island's intro film plays, the ear is the film's camera (November 6: islands.ts sets it from the zones'
 *  field, its flight at the film's progress), so the flight is heard from where it is; null otherwise. */
let earOverride: ((e: Ear) => boolean) | null = null;
export function overrideEar(fn: ((e: Ear) => boolean) | null): void { earOverride = fn; }
/** Whether an override (the intro film's camera) holds the ear. */
export const earOverridden = (): boolean => !!earOverride;
export function earFromIsland(e: Ear): boolean {
  if (earOverride && earOverride(e)) return true;
  const h = (window as unknown as { __island?: { handle?: { pose?: () => Pose | null } | null } }).__island?.handle;
  const p = h?.pose?.();
  if (!p) return false;
  setEar(e, p.eye, p.heading);
  return true;
}
