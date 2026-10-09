// The elevator's shared numbers (October 7, 2026; docs/photography-run/rooms/holy-cities-decisions.md, top section).
//
// The room has one camera: level, about ten feet off a wall of real stone, looking straight at it, going down with
// the page. The photographs hang on that wall. The wall plane is page-anchored at PX_PER_M; anything deeper than the
// wall is seen only through an opening in it (or after a full cover), in the perspective of the camera's height at
// that scroll position. The eye's height is set by the scroll position alone (Jack's condition): never eased,
// sprung or lagged, so a quick flick and a gentle scroll end at the same height. Fire, smoke, cloud, water and light run on
// their own clocks.
//
// Every shaft module (Jerusalem, Rome, Florence, Elsewhere) takes its scale, its camera and the lines where it meets
// its neighbours from this file, so no module has to read another's. Change a line here only with the orchestrator.

/** CSS px per metre on the wall plane (the Sepulchre's courses were already drawn at about this). */
export const PX_PER_M = 420;
/** The camera's distance from the wall plane, metres. */
export const WALL_M = 3;
/** A level pinhole in CSS px: a point h metres above the eye at depth z metres stands h * FOCAL_PX / z px above the
 *  window's middle, and x metres right of the axis x * FOCAL_PX / z px right of the axis. At z = WALL_M that is
 *  PX_PER_M, which is why the wall rides the page. */
export const FOCAL_PX = PX_PER_M * WALL_M;

/** The eye's place in document px: the window's middle. Nothing else decides where the camera is. */
export const eyeDocY = (scrollY: number = window.scrollY, vh: number = window.innerHeight): number => scrollY + vh / 2;
/** The eye's height in metres above a level that meets the wall plane at document y `levelDocY` (negative once the
 *  camera has gone below it). */
export const eyeAbove = (levelDocY: number, scrollY: number = window.scrollY, vh: number = window.innerHeight): number =>
  (levelDocY - eyeDocY(scrollY, vh)) / PX_PER_M;

// Layout offsets, not boxes on screen: a row waiting to arrive is drawn 28 px low by a transform, and a line that
// moved with it would move the world (found by the Rome executor, October 7).
function docTop(el: Element | null): number {
  let y = 0;
  for (let e = el as HTMLElement | null; e; e = e.offsetParent as HTMLElement | null) y += e.offsetTop;
  return y;
}
const docBottom = (el: Element | null): number => (el ? docTop(el) + (el as HTMLElement).offsetHeight : 0);
/** The foot of a section's last photograph, document px. */
function lastPhotoFoot(sectionId: string): number {
  const frames = document.getElementById(sectionId)?.querySelectorAll('figure[data-photo]');
  let foot = 0;
  frames?.forEach((f) => { foot = Math.max(foot, docBottom(f)); });
  return foot || docBottom(document.getElementById(sectionId));
}

/**
 * Where the shafts meet, in document px, read from the page as laid out (call again after a relayout). Above each
 * line is the upper module's to paint, below it the lower module's; a cover or an opening is owned as its line says.
 */
export const LINES = {
  /** Jerusalem's last photograph ends here; its masonry runs on a little under it, and below that is the join into
   *  Elsewhere (not designed yet; until October 9, 2026, the cover into Rome). */
  oldCityFoot: (): number => lastPhotoFoot('old-city'),
  /** The head of the palms track: by here the window is Rome's sky. */
  romeTop: (): number => docTop(document.querySelector('[data-hc-passage="palms"]')),
  /** Rome's last photograph (the bridge at dusk's row) ends here. */
  romeFoot: (): number => lastPhotoFoot('rome-street'),
  /** The Tiber's waterline: Rome's stone above it (Rome's module), water and then sky below it (the Tiber's). */
  waterline: (): number => lastPhotoFoot('rome-street') + 0.3 * window.innerHeight,
  /** The head of the Duomo track: by here the window is Florence's sky. */
  florenceTop: (): number => docTop(document.querySelector('[data-hc-passage="duomo"]')),
  /** Florence's last photograph ends here; below it the wall's foot, its plinth, goes into Jerusalem's wall. */
  florenceFoot: (): number => lastPhotoFoot('florence-street'),
} as const;

/** A painted ground, as the rail's inks need to know it. */
export interface ShaftGround {
  id: string;
  /** Relative luminance (0 black to 1 white) of what this module paints behind the rail's text column at document y,
   *  or null where it paints nothing. Cheap: called for a few points every scroll frame. */
  lumAt(docY: number): number | null;
}
const grounds: ShaftGround[] = [];
/** Register a painted ground; returns its removal. */
export function registerShaftGround(g: ShaftGround): () => void {
  grounds.push(g);
  return () => { const i = grounds.indexOf(g); if (i >= 0) grounds.splice(i, 1); };
}
/** The luminance of the painted ground at a document y: the last registered ground that paints there (later ones lie
 *  over earlier ones), or null. */
export function shaftLumAt(docY: number): number | null {
  for (let i = grounds.length - 1; i >= 0; i--) { const l = grounds[i].lumAt(docY); if (l !== null) return l; }
  return null;
}
