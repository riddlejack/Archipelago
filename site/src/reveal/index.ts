// From a photo and roughly where it was taken to standing in it: the seam between the page (main.ts) and what lines the picture up.
import type { App } from '../../../viewer/src/app';
import type { Shot } from '../photo';

export interface Ask {
  shot: Shot;
  /** where the photo says it was taken, or the place that was typed for it */
  spot: { lat: number; lon: number };
  /** an empty sheet over the whole window, above the glass and under the page's own words. It is emptied and taken away when the photo is done with */
  layer: HTMLElement;
  /** somebody went elsewhere */
  signal: AbortSignal;
}
export interface Meeting {
  app: App;
  /** the frame the place is drawn in, already standing behind the glass */
  frame: HTMLIFrameElement;
  /** takes the glass away, with the globe and the plan on it: from then on the place is seen wherever the layer is clear */
  uncover: () => void;
}
export interface Reveal {
  /** Where the picture was taken, a little better than the place that was typed. The copy isn't begun before this is known, but for a photo that brings its place. */
  spot: Promise<{ lat: number; lon: number } | null>;
  /** The place stands. Done when the visitor steps out of the picture into it. */
  meet(m: Meeting): Promise<void>;
}

/** null: nothing lines this photo up, and it opens as any other place does, seen from where the photo was taken. */
export function begin(_: Ask): Reveal | null { return null; }
