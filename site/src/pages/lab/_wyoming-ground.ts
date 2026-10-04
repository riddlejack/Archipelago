// The Wyoming room's ground controller: one fixed range canvas behind the whole page (_wyoming-range.ts), driven by
// what is on screen.
//
// A part of the room (a section of photographs) holds the range at an instant and draws the land from that part's
// row; a photograph with an instant of its own moves the range to it (the page says which photograph is in view with
// setPhoto, or, without it, the one in the middle of the window is taken). A passage (a tall open stretch of the page
// over the same canvas) plays its named replay while it is the thing in the middle of the window, and the range goes
// back to the part's instant when it leaves. Every change is the range's own cross-fade of about a second
// (setInstant, lapse, setLand): nothing pops, whichever way the page is scrolled and however fast. A part may ask to
// be reached by the clock running forward instead (`arrive: 'run'`: the dusk after the sundown replay), so the light
// goes down by itself and is never cut. Between parts (a gap of the page that belongs to none) whatever is showing
// goes on.
//
//   const ground = mountGround(range, {
//     parts: [{ el: riverSection, id: 'river', land: 'river', instant: '2025-08-09T09:50' }, ...],
//     passages: [{ el: stretchSlot, id: 'stretch', replay: 'stretch', land: 'flat' }],
//     photos: [{ el: figure, instant: '2025-08-11T16:32' }, ...],   // optional
//     onChange: (now) => {},                                         // { kind, id }
//   });
//   ground.setPhoto(ms, 'river');   // the photograph in view, from the page: its instant and the part it is in
//                                   // (it moves the range only while that part has the line; with none in view the
//                                   // last one stands)
//   ground.destroy();
//
// How it watches: IntersectionObservers only (a line across the middle of the window for parts and passages, the
// middle band for photographs). There is no scroll handler and no layout read; nothing here runs on a timer or a
// frame, so while the canvas is hidden (the range stops itself) this does nothing either.
import type { LandPart, LapseName, Range } from './_wyoming-range';

export interface GroundPart {
  el: Element;
  id: string;
  /** whose row the land is drawn from */
  land: LandPart;
  /** local time at the ranch ('2025-08-11T15:45'), or ms UTC */
  instant: string | number;
  /** hold the sky stretched while this part is in view, 0..1 (default 0) */
  stretch?: number;
  /** how the part's instant is reached: a cross-fade (default), or the clock running forward to it over at most
   *  `runSeconds` (where it is ahead on the same day; otherwise a cross-fade all the same) */
  arrive?: 'fade' | 'run';
  runSeconds?: number;
  /** photographs do not move this part's instant (the night under the colophon) */
  fixed?: boolean;
}
export interface GroundPassage {
  el: Element;
  id: string;
  replay: LapseName;
  /** the land under the replay (default: the row of the part the passage lies in, or of the last part seen) */
  land?: LandPart;
  /** the peak finder while the passage has the screen (default true) */
  finder?: boolean;
}
export interface GroundPhoto {
  el: Element;
  instant: string | number;
}
export interface GroundNow {
  kind: 'part' | 'passage';
  id: string;
  /** a passage's replay */
  replay?: LapseName;
}
export interface GroundOptions {
  parts: GroundPart[];
  passages?: GroundPassage[];
  photos?: GroundPhoto[];
  onChange?: (now: GroundNow) => void;
}

export function mountGround(
  range: Range,
  o: GroundOptions,
): { destroy(): void; current(): GroundNow | null; setPhoto(instant: number | string | null, partId?: string): void } {
  const passages = o.passages ?? [];
  const photos = o.photos ?? [];
  const photoOf = new Map<Element, GroundPhoto>(photos.map((p) => [p.el, p]));
  const onLine = new Set<Element>(); // parts and passages the middle line crosses
  const inBand: Element[] = []; // photographs in the middle band, the newest last
  let part: GroundPart | null = null;
  let passage: GroundPassage | null = null;
  let now: GroundNow | null = null;
  let shownInstant: string | number | null = null;
  // the photograph in view as the page reports it (undefined: the page does not say, and the middle band decides)
  let pagePhoto: { instant: number | string; part?: string } | undefined;

  const hold = () => {
    // the range at the instant of the photograph in view, or the part's own
    if (!part || passage) return;
    let instant = part.instant;
    if (!part.fixed) {
      if (pagePhoto !== undefined) {
        if (pagePhoto.part === undefined || pagePhoto.part === part.id) instant = pagePhoto.instant;
      } else {
        const photo = inBand.length ? photoOf.get(inBand[inBand.length - 1]) : undefined;
        if (photo && part.el.contains(photo.el)) instant = photo.instant;
      }
    }
    if (instant === shownInstant) return;
    shownInstant = instant;
    if (part.arrive === 'run') range.runTo(instant, part.runSeconds);
    else range.setInstant(instant);
  };

  const apply = () => {
    // a passage on the line has the screen; otherwise the part on the line (the last of them in the page's order)
    let nextPassage: GroundPassage | null = null;
    let nextPart: GroundPart | null = null;
    for (const p of passages) if (onLine.has(p.el)) nextPassage = p;
    for (const p of o.parts) if (onLine.has(p.el)) nextPart = p;
    // between parts (a gap that belongs to none): whatever is showing goes on
    if (!nextPassage && !nextPart) return;
    const samePart = nextPart === null || nextPart === part;
    if (nextPart) part = nextPart;
    if (nextPassage === passage && (nextPassage || (samePart && now?.kind === 'part'))) return;
    passage = nextPassage;
    if (passage) {
      shownInstant = null;
      range.setLand('stretch', passage.land ?? part?.land ?? 'flat');
      range.setStretch(0);
      range.setFinder(passage.finder ?? true);
      range.lapse(passage.replay);
      now = { kind: 'passage', id: passage.id, replay: passage.replay };
    } else if (part) {
      range.setFinder(false);
      range.setLand('stretch', part.land);
      range.setStretch(part.stretch ?? 0);
      shownInstant = null;
      hold();
      now = { kind: 'part', id: part.id };
    } else return;
    o.onChange?.(now);
  };

  const line = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) onLine.add(e.target);
        else onLine.delete(e.target);
      }
      apply();
    },
    { rootMargin: '-50% 0px -50% 0px', threshold: 0 },
  );
  for (const p of o.parts) line.observe(p.el);
  for (const p of passages) line.observe(p.el);

  const band = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const i = inBand.indexOf(e.target);
        if (i >= 0) inBand.splice(i, 1);
        if (e.isIntersecting) inBand.push(e.target);
      }
      hold();
    },
    { rootMargin: '-30% 0px -30% 0px', threshold: 0 },
  );
  for (const p of photos) band.observe(p.el);

  // before anything has crossed the line (a page opened at its top, above the first part): the first part
  if (!part && o.parts.length) {
    part = o.parts[0];
    range.setLand('stretch', part.land);
    range.setStretch(part.stretch ?? 0);
    shownInstant = part.instant;
    range.setInstant(part.instant);
    now = { kind: 'part', id: part.id };
    o.onChange?.(now);
  }

  return {
    current: () => now,
    setPhoto(instant, partId) {
      // with no photograph in view the last one stands (the light does not go back and forth between rows)
      if (instant === null) return;
      if (pagePhoto && pagePhoto.instant === instant && pagePhoto.part === partId) return;
      pagePhoto = { instant, part: partId };
      hold();
    },
    destroy() {
      line.disconnect();
      band.disconnect();
    },
  };
}
