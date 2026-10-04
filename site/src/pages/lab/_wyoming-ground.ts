// The Wyoming room's ground controller: one fixed range canvas behind the whole page (_wyoming-range.ts), driven by
// what is on screen.
//
// A part of the room (a section of photographs) holds the range at an instant and draws the land from that part's
// row; a photograph with an instant of its own moves the range to it while it is in the middle of the window. A
// passage (a tall open stretch of the page over the same canvas) plays its named replay while it is the thing in the
// middle of the window, and the range goes back to the part's instant when it leaves. Every change is the range's own
// cross-fade of about a second (setInstant, lapse, setLand): nothing pops, whichever way the page is scrolled and
// however fast.
//
//   const ground = mountGround(range, {
//     parts: [{ el: riverSection, id: 'river', land: 'river', instant: '2025-08-09T09:50' }, ...],
//     passages: [{ el: stretchSlot, id: 'stretch', replay: 'stretch', land: 'flat' }],
//     photos: [{ el: figure, instant: '2025-08-11T16:32' }, ...],   // optional
//     onChange: (now) => {},                                         // { kind, id }
//   });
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
}
export interface GroundOptions {
  parts: GroundPart[];
  passages?: GroundPassage[];
  photos?: GroundPhoto[];
  onChange?: (now: GroundNow) => void;
}

export function mountGround(range: Range, o: GroundOptions): { destroy(): void; current(): GroundNow | null } {
  const passages = o.passages ?? [];
  const photos = o.photos ?? [];
  const photoOf = new Map<Element, GroundPhoto>(photos.map((p) => [p.el, p]));
  const onLine = new Set<Element>(); // parts and passages the middle line crosses
  const inBand: Element[] = []; // photographs in the middle band, the newest last
  let part: GroundPart | null = null;
  let passage: GroundPassage | null = null;
  let now: GroundNow | null = null;
  let shownInstant: string | number | null = null;

  const hold = () => {
    // the range at the instant of the photograph in view, or the part's own
    if (!part || passage) return;
    const photo = inBand.length ? photoOf.get(inBand[inBand.length - 1]) : undefined;
    const instant = photo && part.el.contains(photo.el) ? photo.instant : part.instant;
    if (instant === shownInstant) return;
    shownInstant = instant;
    range.setInstant(instant);
  };

  const apply = () => {
    // a passage on the line has the screen; otherwise the part on the line (the last of them in the page's order)
    let nextPassage: GroundPassage | null = null;
    let nextPart: GroundPart | null = null;
    for (const p of passages) if (onLine.has(p.el)) nextPassage = p;
    for (const p of o.parts) if (onLine.has(p.el)) nextPart = p;
    if (nextPart) part = nextPart;
    if (nextPassage === passage && (nextPassage || nextPart === null || now?.id === part?.id)) return;
    passage = nextPassage;
    if (passage) {
      shownInstant = null;
      range.setLand('stretch', passage.land ?? part?.land ?? 'flat');
      range.setStretch(0);
      range.setFinder(passage.finder ?? true);
      range.lapse(passage.replay);
      now = { kind: 'passage', id: passage.id };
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
    destroy() {
      line.disconnect();
      band.disconnect();
    },
  };
}
