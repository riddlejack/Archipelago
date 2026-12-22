// One-shot takes (November 5, 2026, night: the rooms' toys given their sounds, Jack's wish list in
// docs/ideation/2026-11-05-launch-day-recording-and-site-review.verbatim.md §7: the gull's corn, pecks and wings, the
// sled dogs' voices, his own camera's shutter). A bank is one recording of several short takes laid end to end, a
// third of a second of silence between them, each with its own 10 ms lead-in and fade-out and levelled alike (its
// loudest 100 ms at -16 dBFS RMS), so a scene sets each kind's level alone. The table of takes (kind, start in the
// file, length) is the cutting script's (~/Documents/ChatGPT/Portfolio/builds/sound-2026-11-05-r3/rooms-work/takes.py,
// which decodes each file again and finds every take where its table says); sources and licences in CREDITS.md.
//
// A take is never the one played last of its kind, nor the last of the bank (Jack: barks or yips, varied), and plays
// a little faster or slower each time.
import { recording } from './recorded';
import { gainNode } from './synth';

export type TakeTable = [kind: string, at: number, dur: number][];
export interface BankSpec { file: string; takes: TakeTable }

export interface TakeOpts {
  gain?: number;
  /** -1 left .. 1 right */
  pan?: number;
  /** playback rate (also the pitch); default a random 0.96 .. 1.04 */
  rate?: number;
  /** a low-pass (Hz), for a sound heard from further off */
  lowpass?: number;
  /** a send into the place's space, and its gain */
  wet?: AudioNode;
  wetGain?: number;
  /** a particular take (its index in the table), not a random one: for the checks */
  take?: number;
}

/** What the toys have played, for the checks (tools/sound/default-check.mjs): the last 60. */
export interface ToyEntry { name: string; kind: string; take: number; at: number; gain: number; now: number; lead?: number }
const LOG: ToyEntry[] = [];
export function logToy(e: Omit<ToyEntry, 'now'>): void {
  LOG.push({ ...e, now: performance.now() });
  if (LOG.length > 60) LOG.shift();
}
if (typeof window !== 'undefined') (window as unknown as { __toySounds?: () => ToyEntry[] }).__toySounds = () => LOG.slice();

/** A take playing (or about to): its index, when it ends, and a quick fade to stop it early. */
export interface Played { take: number; end: number; stop(): void }

export interface Bank {
  readonly ready: boolean;
  /** the length of a kind's longest take (s), 0 before the file is in */
  longest(kind: string): number;
  /** Play a take of `kind` at `when` into `dest`; the take's index and when it ends, or null if the bank is not in
   *  yet or has no take of that kind. */
  play(kind: string, dest: AudioNode, when: number, o?: TakeOpts): Played | null;
}

/** A bank fetched from /_sound/ (or handed in, a render's door). */
export function bank(ctx: BaseAudioContext, spec: BankSpec, given?: AudioBuffer | null): Bank {
  let buf: AudioBuffer | null = given ?? null;
  if (given === undefined) void recording(ctx, spec.file).then((b) => { buf = b; });
  const lastOf = new Map<string, number>();
  let lastAny = -1;
  return {
    get ready() { return !!buf; },
    longest(kind) {
      return buf ? Math.max(0, ...spec.takes.filter((t) => t[0] === kind).map((t) => t[2])) : 0;
    },
    play(kind, dest, when, o = {}) {
      if (!buf) return null;
      const all = spec.takes.map((t, i) => [t, i] as const).filter(([t]) => t[0] === kind);
      if (!all.length) return null;
      let pool = all.filter(([, i]) => i !== lastOf.get(kind) && i !== lastAny);
      if (!pool.length) pool = all.filter(([, i]) => i !== lastOf.get(kind));
      if (!pool.length) pool = all;
      const [[, at, dur], i] = o.take !== undefined ? [spec.takes[o.take], o.take] as const : pool[Math.floor(Math.random() * pool.length)];
      lastOf.set(kind, i);
      lastAny = i;
      const rate = o.rate ?? 0.96 + 0.08 * Math.random();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      const g = gainNode(ctx, o.gain ?? 1);
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, o.pan ?? 0));
      let head: AudioNode = src;
      let lp: BiquadFilterNode | null = null;
      if (o.lowpass) {
        lp = ctx.createBiquadFilter();
        lp.type = 'lowpass'; lp.frequency.value = o.lowpass; lp.Q.value = 0.5;
        src.connect(lp);
        head = lp;
      }
      head.connect(g).connect(p).connect(dest);
      let w: GainNode | null = null;
      if (o.wet && (o.wetGain ?? 0) > 0) {
        w = gainNode(ctx, (o.gain ?? 1) * (o.wetGain ?? 0));
        head.connect(w).connect(o.wet);
      }
      src.start(when, at, dur);
      src.onended = () => { for (const n of [src, lp, g, p, w]) try { n?.disconnect(); } catch {} };
      return {
        take: i,
        end: when + dur / rate,
        stop() {
          const t = ctx.currentTime;
          for (const n of [g, w]) if (n) { n.gain.cancelScheduledValues(t); n.gain.setTargetAtTime(0, t, 0.012); }
          try { src.stop(t + 0.08); } catch {}
        },
      };
    },
  };
}
