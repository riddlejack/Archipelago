// The desk all of it goes through: sounds worked out aside and kept, loops that go on, calls that end, and at the end one pair of
// loudspeakers. A loop nobody can hear has no source and costs nothing.
import { aside } from './aside';
import { soundOf } from './sound-bake';

/** sources at once, at most */
export const MOST = 40;
/** as loud as this at ten metres is a gain of one; and how much of the span between loud and soft is kept, for a loudspeaker has less of it than a street */
const FULL = 82, SPAN = 0.72;
export const gainOf = (db: number): number => (db < 5 ? 0 : 10 ** ((SPAN * (db - FULL)) / 20));

export class Desk {
  readonly dry: GainNode; readonly far: GainNode; readonly wet: GainNode; readonly out: GainNode;
  live = 0;
  private readonly echo: ConvolverNode;
  private readonly kept = new Map<string, AudioBuffer | null>();
  private asked = 0;
  /** `here`: work out each sound where it is asked for, for whoever renders faster than time goes. */
  constructor(readonly ctx: BaseAudioContext, private readonly here = false) {
    const g = (v: number): GainNode => { const n = ctx.createGain(); n.gain.value = v; return n; }, press = (threshold: number, knee: number, ratio: number, attack: number, release: number): DynamicsCompressorNode => new DynamicsCompressorNode(ctx, { threshold, knee, ratio, attack, release });
    this.dry = g(1); this.far = g(1); this.wet = g(0.1); this.out = g(0);
    this.echo = ctx.createConvolver();
    const soft = press(-24, 20, 2.5, 0.012, 0.3), stop = press(-9, 3, 20, 0.001, 0.1);
    this.far.connect(this.echo).connect(this.wet).connect(soft);
    // (nothing under what a loudspeaker can move, or it only pushes at the rest)
    const floor = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 32, Q: -3 });
    this.dry.connect(floor).connect(soft).connect(stop).connect(this.out).connect(ctx.destination);
    const walls = this.get('street', 1);
    if (walls) this.echo.buffer = walls; else void this.coming.get('street|1')?.then((b) => { this.echo.buffer = b; });
  }
  private readonly coming = new Map<string, Promise<AudioBuffer>>();

  /** A sound if it is there; if not it is asked for, and comes soon. */
  get(what: string, seed = 1): AudioBuffer | null {
    const key = `${what}|${seed}`, was = this.kept.get(key);
    if (was !== undefined) return was;
    const ask = { what, seed, rate: this.ctx.sampleRate }, lay = ({ chans }: { chans: Float32Array[] }): AudioBuffer => { const b = this.ctx.createBuffer(chans.length, chans[0].length, this.ctx.sampleRate); chans.forEach((c, i) => b.copyToChannel(c as Float32Array<ArrayBuffer>, i)); this.kept.set(key, b); return b; };
    if (this.here) return lay(soundOf(ask));
    if (this.asked > 3) return null; // (a few at a time: whoever wants it asks again)
    this.asked++;
    this.kept.set(key, null);
    const p = aside('soundOf', ask).then(lay).finally(() => { this.asked--; });
    this.coming.set(key, p);
    p.catch((e: unknown) => console.warn(`${what} makes no sound:`, e));
    return null;
  }

  /** How far the walls answer, 0 to 1. */
  walls(v: number): void { this.wet.gain.setTargetAtTime(0.05 + 0.5 * v, this.ctx.currentTime, 0.4); }
}

/** Where a sound is, for the ear: filled in by whoever knows, read by Loop and Shot. */
export interface Spot { gain: number; pan: number; cut: number; /** how much of it comes by way of the walls */ send: number }

/** source, what the air takes off, how loud, from which side, and the way by the walls */
class Line {
  readonly cut: BiquadFilterNode; readonly gain: GainNode; readonly pan: StereoPannerNode; readonly send: GainNode;
  constructor(readonly desk: Desk) {
    const c = desk.ctx;
    this.cut = c.createBiquadFilter(); this.gain = c.createGain(); this.pan = c.createStereoPanner(); this.send = c.createGain();
    this.cut.type = 'lowpass'; this.cut.Q.value = -3; this.gain.gain.value = 0;
    this.cut.connect(this.gain).connect(this.pan).connect(desk.dry);
    this.pan.connect(this.send).connect(desk.far);
  }
  private g = -1; private c = -1; private p = 9; private s = -1;
  /** Move there, `slow` seconds or so; at once if `now`. Nothing is asked of the desk that would not be heard. */
  to(q: Spot, slow: number, now = false): void {
    const t = this.desk.ctx.currentTime, go = (a: AudioParam, v: number): void => { if (now) a.setValueAtTime(v, t); else a.setTargetAtTime(v, t, slow); };
    if (Math.abs(q.gain - this.g) > Math.max(1e-5, this.g * 0.015)) go(this.gain.gain, (this.g = q.gain));
    if (Math.abs(q.cut - this.c) > this.c * 0.03) go(this.cut.frequency, (this.c = Math.max(60, Math.min(this.desk.ctx.sampleRate * 0.45, q.cut))));
    if (Math.abs(q.pan - this.p) > 0.012) go(this.pan.pan, (this.p = Math.max(-1, Math.min(1, q.pan))));
    if (Math.abs(q.send - this.s) > 0.02) go(this.send.gain, (this.s = q.send));
  }
  off(): void { this.send.disconnect(); this.pan.disconnect(); this.gain.disconnect(); this.cut.disconnect(); }
}

/** Something that goes on for as long as it can be heard. */
export class Loop {
  private readonly line: Line;
  private src: AudioBufferSourceNode | null = null;
  private quiet = 0;
  private rate = 1;
  private on = '';
  constructor(private readonly desk: Desk, private what: string, private readonly seed = 1) { this.line = new Line(desk); }

  /** Be `q`, playing so many times as fast; `dt` seconds have gone by. */
  set(q: Spot, rate: number, dt: number, slow = 0.09): void {
    const { desk } = this;
    if (q.gain > 0.0012) {
      this.quiet = 0;
      if (!this.src && desk.live < MOST) {
        const b = desk.get(this.what, this.seed);
        if (!b) return;
        const s = (this.src = desk.ctx.createBufferSource());
        s.buffer = b; s.loop = true; s.playbackRate.value = this.rate = rate;
        s.connect(this.line.cut);
        s.start(0, ((this.seed * 0.377) % 1) * b.duration);
        this.on = this.what;
        desk.live++;
      }
    } else this.quiet += dt;
    if (!this.src) return;
    const swap = this.on !== this.what;
    if (swap) { const g = q.gain; q.gain = 0; this.line.to(q, 0.02); q.gain = g; this.quiet += dt; if (this.quiet > 0.12) this.end(); return; }
    this.line.to(q, slow);
    if (Math.abs(rate - this.rate) > this.rate * 0.002) this.src.playbackRate.setTargetAtTime((this.rate = rate), desk.ctx.currentTime, slow);
    if (this.quiet > 0.6 + slow * 5) this.end();
  }
  /** Go on with another sound: the one before fades first. */
  as(what: string): void { this.what = what; }
  end(): void { if (!this.src) return; this.src.stop(); this.src.disconnect(); this.src = null; this.quiet = 0; this.desk.live--; }
}

/** One call, that knows where it comes from while it lasts. */
export class Shot {
  readonly line: Line; x = 0; y = 0; z = 0; db = 0; vx = 0; vz = 0; done = false;
  /** heard in one's own ear: nobody works out where it is */ own = false;
  private constructor(desk: Desk, readonly src: AudioBufferSourceNode) { this.line = new Line(desk); src.connect(this.line.cut); }
  /** Null if there is no room for it, or it is not worked out yet. `last`: go round for so many seconds, coming and going. */
  static play(desk: Desk, what: string, seed: number, rate = 1, last = 0): Shot | null {
    if (desk.live >= MOST - 2) return null;
    const b = desk.get(what, seed);
    if (!b) return null;
    const src = desk.ctx.createBufferSource(), s = new Shot(desk, src);
    src.buffer = b; src.playbackRate.value = rate;
    desk.live++;
    src.onended = () => { desk.live--; s.done = true; src.disconnect(); s.line.off(); };
    if (last) src.loop = true;
    src.start();
    if (last) src.stop(desk.ctx.currentTime + last);
    return s;
  }
}
