// Wyoming's room in sound (November 5, 2026): the island's recordings (wyoming.ts, Jack's pick A of October 29:
// "quiet, a faint river, wind through the sage, nothing like the ocean"), mixed by the room's section in view rather
// than by an eye in a field. Each section has the five layers' levels (WYOMING_ROOM), and the window's share of each
// section blends them, so the river comes up under the water's rows and goes as the ride opens into the sage:
// - the opener, the river under the Tetons: the river far, the open wind;
// - the water: the river close by, the soft water round the stones, the sage and the cottonwoods;
// - the ride: open sage in the wind, the river far behind;
// - the fire and the foot: the evening's wind, quieter; over it the fire's own sounds (wyoming-fire.ts, N40, November
//   6): its crackle, placed on the drawn fire and quieter under its rows, the brand's sizzle and the guitars' strums.
// Over the ride, his family's horses (wyoming-riders.ts, W1, November 6): their hooves on the trail's dust, placed on
// the file where it is in the window, a snort now and then, and a soft one when a rider greets the visitor's pointer.
import type { Scene, SceneEnv } from '../index';
import { placeMix, type Mix } from '../mix';
import { recording, warmLoops } from '../recorded';
import { every, shareOf } from './passages';
import { WYOMING_DEFAULT, WYOMING_SETS, wyomingBed, type Levels, type WyomingLayer } from './wyoming';
import { wyomingFire } from './wyoming-fire';
import { wyomingRiders } from './wyoming-riders';

export type WyomingSection = 'opener' | 'water' | 'ride' | 'fire' | 'colophon';
/** Each section's levels (wyomingMix's terms: 1 a layer at its designed level; riverHz the river's highs). */
export const WYOMING_ROOM: Record<WyomingSection, Levels> = {
  opener: { river: 0.4, riverHz: 3500, wade: 0, sage: 0.35, trees: 0.2, high: 0.9, under: 0 },
  water: { river: 0.8, riverHz: 9000, wade: 0.3, sage: 0.4, trees: 0.4, high: 0.3, under: 0 },
  ride: { river: 0.12, riverHz: 2500, wade: 0, sage: 0.8, trees: 0.15, high: 0.55, under: 0 },
  fire: { river: 0, riverHz: 2000, wade: 0, sage: 0.35, trees: 0.25, high: 0.55, under: 0 },
  colophon: { river: 0, riverHz: 2000, wade: 0, sage: 0.25, trees: 0.1, high: 0.4, under: 0 },
};
export const WYOMING_SECTIONS = Object.keys(WYOMING_ROOM) as WyomingSection[];

/** The levels for the sections' shares of the window (any scale; they are normalised). */
export function wyomingRoomLevels(share: Partial<Record<WyomingSection, number>>): Levels {
  const sum = WYOMING_SECTIONS.reduce((s, k) => s + (share[k] ?? 0), 0);
  const out: Levels = { river: 0, riverHz: 0, wade: 0, sage: 0, trees: 0, high: 0, under: 0 };
  if (sum <= 0) return { ...WYOMING_ROOM.opener };
  for (const k of WYOMING_SECTIONS) {
    const w = (share[k] ?? 0) / sum;
    if (!w) continue;
    for (const f of Object.keys(out) as (keyof Levels)[]) out[f] += w * WYOMING_ROOM[k][f];
  }
  return out;
}

export default function wyomingRoomScene(m: Mix, env: SceneEnv): Scene {
  m.setSpace('valley');
  placeMix(m, 'wyoming');
  const { files = {}, gains } = WYOMING_SETS[env.picks.wyoming ?? WYOMING_DEFAULT] ?? {};
  let bed: ReturnType<typeof wyomingBed> | null = null;
  let stopped = false, stopPoll = () => {};
  let last: Levels | null = null;
  // the fire's sounds, loaded once the bed's loops are made (or after a few seconds, if they never come)
  const fire = wyomingFire(m, env);
  const riders = wyomingRiders(m, env);
  const fireLater = window.setTimeout(() => { fire.begin(); riders.begin(); }, 6000);
  void Promise.all((Object.entries(files) as [WyomingLayer, string][]).map(async ([k, f]) => [k, await recording(m.ctx, f)] as const)).then(async (recs) => {
    const bufs: Partial<Record<WyomingLayer, AudioBuffer>> = {};
    for (const [k, b] of recs) if (b) bufs[k] = b;
    if (stopped || !Object.keys(bufs).length) return;
    // the five loops made one a task, not all at once (recorded.ts warmLoops)
    await warmLoops(m.ctx, Object.values(bufs));
    if (stopped) return;
    bed = wyomingBed(m, bufs, { gains, fadeIn: 2, tau: 0.6 });
    clearTimeout(fireLater);
    fire.begin();
    riders.begin();
    const room = document.querySelector('.room[data-room="wyoming"]') ?? document;
    const els = WYOMING_SECTIONS.map((id) => [id, room.querySelector(`#${id}`)] as const);
    stopPoll = every(() => {
      const share: Partial<Record<WyomingSection, number>> = {};
      for (const [id, el] of els) share[id] = shareOf(el);
      last = wyomingRoomLevels(share);
      bed?.place(last);
    }, 250);
  });
  // debug: the levels at the last poll; .bed(v) sets the room's bed alone (the checks measure the fire's crackle alone)
  const debug = () => last;
  debug.bed = (v: number) => bed?.set(v, 0.1);
  (window as unknown as { __wyomingRoomSound?: typeof debug }).__wyomingRoomSound = debug;
  return {
    cue(name, d) { if (!riders.cue(name, d)) fire.cue(name, d); },
    stop() { stopped = true; stopPoll(); bed?.stop(0.5); clearTimeout(fireLater); fire.stop(); riders.stop(); },
  };
}
