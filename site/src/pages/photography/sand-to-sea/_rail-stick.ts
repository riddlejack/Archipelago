// The rail's words stay in the window as the room scrolls (.rail__inner is sticky, top 0), but they reach that place
// only once the page has scrolled past the room's head: at the top of the page the rail stands where the room starts
// (54 px down on the laptop), and only from there does it stick. The ground's inks (_ground.ts) and the sand's calm
// behind the rail's words (_sand.ts) keep each block's window box from their last layout, which is usually taken at
// the top of the page, so every box was 54 px under its words for the rest of the room (November 6: the dawn's crest
// split the first caption's letters 54 px above the near dune's drawn crest, where the far dune is). This is the
// sticky's own rule, so a box measured at any scroll can be moved to where its words are at any other.
export type RailStick = (scrollY: number) => number;

/** How far a rail block taken at this layout (now) stands from its place at scroll y: add it to the block's window
 *  top and bottom. 0 throughout while the rail isn't sticky (the phone's rail is in the page). */
export function railStick(room: HTMLElement): RailStick {
  const inner = room.querySelector<HTMLElement>('.rail .rail__inner');
  const aside = inner?.parentElement;
  if (!inner || !aside) return () => 0;
  const cs = getComputedStyle(inner);
  if (cs.position !== 'sticky') return () => 0;
  const Y = window.scrollY;
  const ir = inner.getBoundingClientRect();
  const ar = aside.getBoundingClientRect();
  const as = getComputedStyle(aside);
  const stick = parseFloat(cs.top) || 0;
  // where it stands in the page unstuck (the aside's content box, at its top), and how far down it may go in it
  const nat = ar.top + Y + (parseFloat(as.borderTopWidth) || 0) + (parseFloat(as.paddingTop) || 0) + (parseFloat(cs.marginTop) || 0);
  const end = ar.bottom + Y - (parseFloat(as.borderBottomWidth) || 0) - (parseFloat(as.paddingBottom) || 0) - (parseFloat(cs.marginBottom) || 0) - ir.height;
  const at = (y: number) => Math.min(Math.max(nat - y, stick), end - y);
  const was = ir.top;
  return (y: number) => at(y) - was;
}
