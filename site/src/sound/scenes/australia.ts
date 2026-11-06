// Australia's room in sound (November 5, 2026), Jack's picks of October 29 (verbatim in
// docs/ideation/2026-10-29-voice-sound-and-film-versions.verbatim.md, moment 10): "I like the sound of A for the
// actual surf ... when the water is on screen, or when we're on the beach, and then I think I like C for the sound of
// the transition and the light rain". So, cross-fading with the scroll (passages.ts):
// - the opener, the Apostles from the clifftop: the surf below, far and dark;
// - the way into the library: the surf darkens and goes, and the reading room's hush comes in, low;
// - the water's iris and the coast: the surf (A) opening with the iris, whole on the beach, the wind on the heath
//   under it;
// - the fog to the Blue Mountains (C): no rush; the surf goes dark and quiet as the fog bank rises, and the light rain
//   on the valley's trees comes in;
// - the valley: the rain (C's light shower), thinning under the colophon.
// November 5, evening (Jack: "Right now there is ocean noise coming when I'm in the Australia library. So maybe like
// hushed whispers or a faint sound of a page turning or the faint sound of someone typing, like very faint. But it
// should be quiet like a library"). The passages were right (the surf is gone by the library's top: its weight 0 there,
// tools/sound/default-check.mjs logs it), but the library's own hush was a band of filtered noise, and a band of noise
// is what surf sounds like. The reading room is now three recordings, all CC0 (sources in CREDITS.md): students
// whispering in the Oval Room of the Bibliothèque nationale (a domed reading room, as the State Library's La Trobe
// Reading Room is), a quiet university library's pages, pens and chairs, and one person typing, fainter still.
import { rain, sage, surf } from '../beds';
import type { Scene, SceneEnv } from '../index';
import { placeMix, type Mix } from '../mix';
import { fetchedLayer } from '../recorded';
import { biquad } from '../synth';
import { every, middle, onPage, weightAt } from './passages';

export type AustraliaPassage = 'far' | 'library' | 'sea' | 'rain';
/** Each layer's share at its passage: set by measuring each passage alone (tools/sound/samples.ts level-australia-*). */
export const AUSTRALIA_MIX = { far: 0.71, sea: 1, heath: 0.3, hush: 0.2, rain: 1.13 };

/** The reading room's recordings (under /_sound/) and their shares of the library's level: the whispers its ground,
 *  the pages and chairs a little under them, the typing faint. */
export const LIBRARY = {
  files: { whispers: 'library-whispers-742477.m4a', pages: 'library-pages-620683.m4a', typing: 'library-typing-455682.m4a' },
  shares: { whispers: 1, pages: 0.7, typing: 0.3 },
};
export type LibraryLayer = keyof typeof LIBRARY.files;

/** The room's beds for given passage weights (0..1 each); shared by the room and the level renders, which hand the
 *  library's recordings in (`library`; null leaves one silent). */
export function australiaBeds(m: Mix, o: { library?: Partial<Record<LibraryLayer, AudioBuffer | null>> } = {}) {
  const c = m.ctx;
  // the surf as his pick A was rendered (moment 10: distance 0.35, a wave every 7 s), through a low-pass that closes
  // as it goes far or under the fog
  const lp = biquad(c, 'lowpass', 12000, 0.5);
  lp.connect(m.beds);
  const sea = surf(c, lp, { distance: 0.35, period: 7, level: 0 });
  const heath = sage(c, m.beds, { strength: 0.25, gustiness: 0.6, seed: 102, level: 0 });
  // the reading room: whispers, pages and chairs, a little typing; no air moving
  const layers = (Object.keys(LIBRARY.files) as LibraryLayer[]).map((k, i) => [k, fetchedLayer(c, LIBRARY.files[k], m.beds, { buffer: o.library ? (o.library[k] ?? null) : undefined, rms: 0.1, fade: 2, offset: i * 11 })] as const);
  const hush = { set(v: number, s = 0.8) { for (const [k, l] of layers) l.set(v * LIBRARY.shares[k], s); }, stop(s = 1) { for (const [, l] of layers) l.stop(s); } };
  // C's light rain on the valley's trees
  const shower = rain(c, m.beds, { heavy: 0.3, leaves: 0.8, seed: 93, level: 0 });
  const last = { far: -1, library: -1, sea: -1, rain: -1 };
  return {
    set(w: Partial<Record<AustraliaPassage, number>>, s = 0.8) {
      const far = w.far ?? 0, lib = w.library ?? 0, open = w.sea ?? 0, wet = w.rain ?? 0;
      if (Math.abs(far - last.far) + Math.abs(lib - last.library) + Math.abs(open - last.sea) + Math.abs(wet - last.rain) < 0.004) return;
      Object.assign(last, { far, library: lib, sea: open, rain: wet });
      sea.set(Math.max(far * AUSTRALIA_MIX.far, open * AUSTRALIA_MIX.sea), s);
      // dark as it goes: 350 Hz gone, 12 kHz open (the far surf from the clifftop at most 2.7 kHz)
      const lit = Math.max(open, far * 0.45);
      lp.frequency.setTargetAtTime(350 + 11650 * lit * lit, c.currentTime, Math.max(0.01, s) / 3);
      heath.set(open * AUSTRALIA_MIX.heath, s);
      hush.set(lib * AUSTRALIA_MIX.hush, s);
      shower.set(wet * AUSTRALIA_MIX.rain, s);
    },
    stop(s = 1) { for (const b of [sea, heath, hush, shower]) b.stop(s); },
  };
}

export interface AustraliaMarks { opener: Element | null; library: Element | null; colophon: Element | null; gaps: Element[] }

/** The passages' weights for where the window's middle is. The gaps, in order: the way into the library (70vh), the
 *  water's iris (its full bleed 0.3 of a screen past the gap's top, _water-timing.ts), the fog (130vh). */
export function australiaWeights(el: AustraliaMarks): Partial<Record<AustraliaPassage, number>> {
  const { y, vh } = middle();
  const op = onPage(el.opener), [entry, water, fog] = el.gaps.map(onPage), col = onPage(el.colophon);
  if (!op || !entry || !water || !fog) return { sea: 1 };
  const end = col ? 1 - 0.5 * weightAt(y, { a: col.top - 0.3 * vh, b: col.top + 0.5 * vh, c: Infinity, d: Infinity }) : 1;
  return {
    far: weightAt(y, { a: -Infinity, b: -Infinity, c: op.bottom - 0.2 * vh, d: entry.bottom - 0.1 * vh }),
    library: weightAt(y, { a: entry.top + 0.3 * vh, b: entry.bottom, c: water.top - 0.2 * vh, d: water.top + 0.8 * vh }),
    sea: weightAt(y, { a: water.top - 0.2 * vh, b: water.top + 0.8 * vh, c: fog.top + 0.1 * vh, d: fog.bottom - 0.1 * vh }),
    rain: weightAt(y, { a: fog.top + 0.4 * vh, b: fog.bottom + 0.2 * vh, c: Infinity, d: Infinity }) * end,
  };
}

export default function australiaScene(m: Mix, _env: SceneEnv): Scene {
  m.setSpace('valley');
  placeMix(m, 'australia');
  const beds = australiaBeds(m);
  const room = document.querySelector('.room[data-room="australia"]') ?? document;
  const el: AustraliaMarks = {
    opener: room.querySelector('#opener'), library: room.querySelector('#library'), colophon: room.querySelector('#colophon'),
    gaps: [...room.querySelectorAll('[data-ground-gap]')],
  };
  let last: Partial<Record<AustraliaPassage, number>> = {};
  const stop = every(() => { last = australiaWeights(el); beds.set(last); }, 250);
  (window as unknown as { __australiaSound?: () => unknown }).__australiaSound = () => last;
  return { stop() { stop(); beds.stop(0.5); } };
}
