// The islands' emitters, the shell every island's set shares (November 5, 2026; space.ts is the model): an output under
// the island's level (the page's set(): 1 awake, a third under the first-visit cards, 0 on the way down), the tick ten
// times a second off the frame, the touches' sources listened to while it runs, and the debug, window.__soundEmitters()
// (each emitter's distance, level and state, the voices in use, and the tick's cost on the main thread: its mean and
// its longest, ms).
import { listen } from '../../islands/touches/sources';
import { gainNode } from '../synth';
import { createSpace, earFromIsland, type Space, type SpaceOpts } from '../space';
import type { IslandSound } from './islands';

export interface Emitters extends IslandSound {
  /** resolves when the recordings are decoded and their loops and banks made (or could not be) */
  ready: Promise<void>;
}

export interface EmitterSet {
  /** Called each tick once the ear is placed, before the space places the loops; `now` performance.now(). */
  tick(space: Space, now: number): void;
  /** debug: the set's own state */
  state?(): Record<string, unknown>;
  stop?(): void;
}

type Debug = Record<string, () => unknown>;
const debug: Debug = {};
function publish(): void {
  (window as unknown as { __soundEmitters?: unknown }).__soundEmitters = () => Object.fromEntries(Object.entries(debug).map(([k, f]) => [k, f()]));
}

/** An island's emitters: `make` builds its set once the recordings are in (it returns null to stay silent). */
export function emitters(ctx: BaseAudioContext, dest: AudioNode, name: string, load: () => Promise<((space: Space) => EmitterSet | null)>, o: SpaceOpts = {}): Emitters {
  const out = gainNode(ctx, 0);
  out.connect(dest);
  let level = 1, stopped = false, timer = 0;
  let set: EmitterSet | null = null;
  const space = createSpace(ctx, out, o);
  out.gain.setValueAtTime(0, ctx.currentTime);
  out.gain.setTargetAtTime(level, ctx.currentTime, 0.5);
  let ticks = 0, sum = 0, worst = 0, over2 = 0;
  listen(true);
  const tick = () => {
    const a = performance.now();
    if (!set || stopped || !earFromIsland(space.ear)) return;
    set.tick(space, a);
    space.tick();
    const ms = performance.now() - a;
    ticks++; sum += ms; worst = Math.max(worst, ms); if (ms > 2) over2++;
  };
  const ready = load().then((make) => {
    if (stopped) return;
    set = make(space);
    if (!set) return;
    timer = window.setInterval(tick, 100);
  }).catch((e) => { console.warn(`sound: ${name}'s emitters did not load`, e); });
  debug[name] = () => ({
    rows: space.rows().map((r) => ({ ...r, d: Math.round(r.d * 10) / 10, g: Math.round(r.g * 1e4) / 1e4 })),
    shots: space.shotsNow(),
    cost: { ticks, meanMs: ticks ? Math.round((sum / ticks) * 1e4) / 1e4 : 0, worstMs: Math.round(worst * 1e3) / 1e3, over2 },
    level,
    ...(set?.state?.() ?? {}),
  });
  publish();
  return {
    ready,
    set(v, s = 1) {
      level = v;
      const t = ctx.currentTime;
      out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(out.gain.value, t);
      out.gain.setTargetAtTime(v, t, Math.max(0.01, s) / 3);
    },
    stop(s = 1) {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      listen(false);
      set?.stop?.();
      space.stop(s);
      const t = ctx.currentTime;
      out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(out.gain.value, t);
      out.gain.setTargetAtTime(0, t, Math.max(0.01, s) / 3);
      setTimeout(() => { try { out.disconnect(); } catch {} }, (s + 0.5) * 1000);
      delete debug[name];
    },
  };
}

/** Two of an island's sounds as one (its bed and its emitters). */
export function alongside(...parts: IslandSound[]): IslandSound {
  return {
    set(v, s) { for (const p of parts) p.set(v, s); },
    stop(s) { for (const p of parts) p.stop(s); },
  };
}

/** A query switch: `?name=0` or `=off` turns a sound off. */
export const switchedOff = (q: URLSearchParams, name: string) => { const v = q.get(name); return v === '0' || v === 'off'; };
