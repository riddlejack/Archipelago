// THE TRIP HEARD (November 6, 2026). Jack, the night before (verbatim §10 of docs/ideation/2026-11-05-launch-day-
// recording-and-site-review.verbatim.md): "if you're in a room like in Holy Cities and I was just in the Vatican
// section and then I pressed the Wyoming room the audio from Palm Sunday keeps playing even as the intro film into
// Wyoming is playing but instead it should switch over and then there should be whatever dedicated intro flight audio
// we have for Wyoming. Right now the other room's background audio still plays."
//
// A room's link to another island's room plays that island's recorded Enter inside the room's own page (THE TRIP,
// islands/page/trip.ts: the window turns to the island's poster, its descent plays, his photograph is laid, and the
// browser goes to the room). The room's sound controller (index.ts) sees the trip's layer come (div.trip, added at the
// click), takes the room's own sound down at once (under 150 ms) and hands the page's audio to this: the island's own
// ground of sound, as its page has it at its start view (scenes/islands.ts, the same beds at the same trims), on a mix
// of its own beside the room's (the room's comes back as it was if the trip is cancelled, Escape). It comes in with
// the poster (TRIP.in s), stays with the descent, and goes over its last third as his photograph closes in (the
// trip's film read ten times a second), as Enter's descent does on the islands page. No rush of air over it (the
// rooms keep no default transition sound since November 6, §10); the destination room's own sound starts when it
// opens. Wyoming's island mixes its recordings by where the eye is, which only the islands page knows: here they are
// at the mix of the photograph's river under the Tetons (the room's opener: the river far, the open wind), which is
// where its descent ends.
//
// Debug: window.__tripSound() is the trip's island, its level and the film's progress at the last read;
// window.__tripSound.mix() its mix.
import type { SceneEnv } from './index';
import { createMix, LEVELS, placeMix, type Mix } from './mix';
import { recording, warmLoops } from './recorded';
import { abiskoIsland, australiaIsland, hallstattIsland, islandSound, mallorcaIsland, vaticanIsland, type IslandSound } from './scenes/islands';
import { WYOMING_DEFAULT, WYOMING_SETS, wyomingBed, type WyomingLayer } from './scenes/wyoming';
import { WYOMING_ROOM } from './scenes/wyoming-room';

/** The room's own sound out over `out` s at the trip's click; the island's in over `in` s; the island's level once
 *  its film has played this share of its length starts to fall (`fall`), gone at its end. */
export const TRIP = { out: 0.08, in: 0.45, fall: 0.65, poll: 100 };

/** Wyoming's island at the photograph's mix (the room's opener), its recordings fetched here. */
function wyomingAtPhoto(m: Mix, env: SceneEnv): IslandSound {
  const { files = {}, gains } = WYOMING_SETS[env.picks.wyoming ?? WYOMING_DEFAULT] ?? {};
  let bed: ReturnType<typeof wyomingBed> | null = null;
  let level = 1, stopped = false;
  void Promise.all((Object.entries(files) as [WyomingLayer, string][]).map(async ([k, f]) => [k, await recording(m.ctx, f)] as const)).then(async (recs) => {
    const bufs: Partial<Record<WyomingLayer, AudioBuffer>> = {};
    for (const [k, b] of recs) if (b) bufs[k] = b;
    if (stopped || !Object.keys(bufs).length) return;
    await warmLoops(m.ctx, Object.values(bufs));
    if (stopped) return;
    bed = wyomingBed(m, bufs, { gains, level, fadeIn: 1, tau: 0.4 });
    bed.place(WYOMING_ROOM.opener, m.ctx.currentTime);
  });
  return {
    set(v, s = 1) { level = v; bed?.set(v, s); },
    stop(s = 1) { stopped = true; bed?.stop(s); },
  };
}

/** Each island's beds as its page plays them at its start view (scenes/islands.ts BEDS, without the things heard from
 *  where they stand on the island: those need the island's eye). */
const BEDS: Record<string, (m: Mix, env: SceneEnv) => IslandSound> = {
  'sand-to-sea': (m) => mallorcaIsland(m),
  abisko: (m) => abiskoIsland(m),
  'high-places': (m) => hallstattIsland(m),
  australia: (m) => australiaIsland(m),
  'holy-cities': (m) => vaticanIsland(m),
  wyoming: (m, env) => wyomingAtPhoto(m, env),
};

/** The trip's film, as far as it has played (0..1), or null before it has a length. */
function filmProgress(): number | null {
  const v = document.querySelector<HTMLVideoElement>('div.trip video');
  if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return null;
  return v.currentTime / v.duration;
}

export interface TripSound {
  /** the window's focus or the visitor's choice changed: the trip's mix at `level` */
  level(v: number, seconds?: number): void;
  /** the trip was cancelled, or the page came back from the cache: the island's sound goes */
  stop(): void;
}

/** The island `id`'s sound for a trip, on `ctx` beside the room's mix, at `level` (the page's master: 0 while the
 *  window has no focus or the sound is off). */
export function tripSound(ctx: AudioContext, id: string, env: SceneEnv, level: number): TripSound | null {
  const make = BEDS[id];
  if (!make) return null;
  const m = createMix(ctx, 'lake', 0);
  placeMix(m, 'islands');
  const s = islandSound(m, id, env, make);
  s.far(0, 0.01);
  s.set(1, 0.05);
  const t = ctx.currentTime;
  m.master.gain.setValueAtTime(0, t);
  m.master.gain.linearRampToValueAtTime(level * LEVELS.master, t + TRIP.in);
  let last = { id, level: 1, p: null as number | null };
  const poll = window.setInterval(() => {
    const p = filmProgress();
    const u = p === null ? 0 : Math.max(0, Math.min(1, (p - TRIP.fall) / (1 - TRIP.fall)));
    const v = 1 - u * u * (3 - 2 * u);
    s.set(v, 0.25);
    last = { id, level: Math.round(v * 1000) / 1000, p: p === null ? null : Math.round(p * 1000) / 1000 };
  }, TRIP.poll);
  // (and its mix, for the checks to tap: tools/sound/default-check.mjs, the trip)
  (window as unknown as { __tripSound?: unknown }).__tripSound = Object.assign(() => last, { mix: () => m });
  let stopped = false;
  return {
    level(v, seconds = 0.35) {
      if (stopped) return;
      const now = ctx.currentTime;
      m.master.gain.cancelScheduledValues(now);
      m.master.gain.setValueAtTime(m.master.gain.value, now);
      m.master.gain.linearRampToValueAtTime(v * LEVELS.master, now + seconds);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(poll);
      const now = ctx.currentTime;
      m.master.gain.cancelScheduledValues(now);
      m.master.gain.setValueAtTime(m.master.gain.value, now);
      m.master.gain.linearRampToValueAtTime(0, now + 0.25);
      s.stop(0.3);
      setTimeout(() => { try { m.master.disconnect(); m.out.disconnect(); } catch {} }, 1500);
    },
  };
}
