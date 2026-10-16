// A room's opener fetched and decoded during the descent into it (p-next, the phones report's R2, October 16, 2026).
// Where an island's descent ends on a colour (Sand to sea: the night's dark), the room's arrival (components/room/
// Room.astro, "The arrival") holds that colour until the room's own opener is decoded, then clears off it. Nothing on
// the islands page or in the trip had asked for that photograph, so on a first visit the room fetched it after the
// navigation, behind its HTML. Here the door (page.ts, the trip's go in trip.ts) asks for it at Enter or the click, as
// the room's <picture> will: the same AVIF candidates and the same sizes (components/room/room.ts photoSizes), so the
// browser picks the same rendition for this window, and the room finds it in the cache. Decoded here too, so a browser
// that keeps decoded images across a same-site navigation has nothing left to do. Islands whose descent cuts to his
// photograph carry no opener: their arrival shows that photograph from the first frame.

/** The room's opener, as its <picture> asks for it: the AVIF srcset and the sizes. */
export interface Opener {
  srcset: string;
  sizes: string;
}

// held until the page goes, so neither the request nor the decoded picture is dropped with the element
const held = new Set<HTMLImageElement>();
const asked = new Set<string>();

/** Ask for the room's opener now (once a page), and decode it when it comes. */
export function warmOpener(o: Partial<Opener> | null | undefined): void {
  if (!o?.srcset || !o.sizes || asked.has(o.srcset)) return;
  asked.add(o.srcset);
  const img = new Image();
  img.decoding = 'async';
  img.sizes = o.sizes;
  img.srcset = o.srcset;
  held.add(img);
  img.decode?.().catch(() => undefined);
}
