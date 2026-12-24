// Where the island's moving things are, for the sound (November 5, 2026, the islands' positional sound; Jack: "if you
// got closer and closer to the boat ... you could kind of hear a boat hum or the engine hum", "If I'm next to the
// horses, I'd hear the horses moving", the elk; the design: docs/photography-run/SOUND-DESIGN-2026-11-05.md, 4.2).
//
// A touch that makes a sound writes its places here inside the frame hook it already runs to draw (a few float writes,
// no allocation); the sound's tick (site/src/sound/space.ts, ten times a second, off the frame) only reads them. So the
// sound needs no handle on the touch (the ferry's window.__ferry is the lab's alone) and never calls the touch's own
// where(i), which makes a Vector3 a call. Nothing here costs anything while no sound listens: `listening()` lets a touch
// skip what it would do only for the sound (the elk out of view are not placed otherwise).
//
// A source is `n` items (the riders' six horses, the five elk, the one boat), each with a world place (p, three floats),
// whether it is there to be heard (on: on the slab and drawn as placed), and `k` values of its own (v: a gait's phase
// and rate, a speed and a heading, a bout's kind), with the frame's clock: `t` the island's seconds and `at` the page's
// (performance.now()) when it was written, so the sound can carry a gait's phase forward to the audio clock.

export interface SoundSource {
  readonly n: number;
  readonly k: number;
  /** world x, y, z of each item */
  readonly p: Float32Array;
  /** k values an item (what each holds is the touch's: riders.ts, elk.ts, ferry.ts SOUND) */
  readonly v: Float32Array;
  /** 1 where the item is there to be heard */
  readonly on: Uint8Array;
  /** island seconds and performance.now() at the last write */
  t: number;
  at: number;
}

const sources = new Map<string, SoundSource>();
let listeners = 0;

/** The touch's side: its source by name, made at its size the first time (a second call returns the same one). */
export function soundSource(id: string, n: number, k = 0): SoundSource {
  let s = sources.get(id);
  if (!s || s.n !== n || s.k !== k) {
    s = { n, k, p: new Float32Array(n * 3), v: new Float32Array(Math.max(1, n * k)), on: new Uint8Array(n), t: 0, at: 0 };
    sources.set(id, s);
  }
  return s;
}

/** The touch's side, when it goes (its island disposed): nothing is heard from it. */
export function dropSource(id: string): void {
  sources.delete(id);
}

/** The sound's side: a source by name, or undefined while its touch is not built. */
export function readSource(id: string): SoundSource | undefined {
  return sources.get(id);
}

/** The sound's side: it listens (true) or stops (false); counted, so two scenes can. */
export function listen(on: boolean): void {
  listeners = Math.max(0, listeners + (on ? 1 : -1));
}

/** The touch's side: whether any sound listens, for work done only for it. */
export function listening(): boolean {
  return listeners > 0;
}
