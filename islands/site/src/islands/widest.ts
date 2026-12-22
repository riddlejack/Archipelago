// THE WIDEST VIEW (call 8a of the devices audit, October 29, 2026: docs/photography-run/DEVICES-2026-10-28.md, section
// 2 item 4 and section 5 call 8). The islands' eye keeps its vertical field of view, so its view across grows with the
// window: 51 degrees at his 2000 x 1200, 54 on 16:9, 69 at 3440 x 1440, and 91 at 5120 x 1440, where the islands show
// where their models end (Sand to sea's sea box, Holy Cities' last building and the end of its world). Past WIDEST the
// view across holds at WIDEST's and the picture crops top and bottom instead: the eye is framed as on a 12:5 window
// and cut to this one. 12:5 (3840 x 1600) is the widest 21:9 screen, so 3440 x 1440 and 2560 x 1080 are untouched.
//
// The eye's own lens only (camera.ts, lens): a posed vantage and a flight's last frame are drawn as given, and a flight
// starts from the lens as drawn (beginFlight, flightFrom), so Enter's cut is framed as before on every window. The
// pictures of the eye's view that stand in for it while it loads (the poster, page/fallback.ts; the intro film,
// page/intro-films.ts and page/intro.ts) are laid to the same scale. No three here: the page reads it before the
// engine loads.
//
// `?widest=off` (lab): the lens as before on every window. tools/ship/flight-capture.mjs records with it: the intro's
// masters are 8:3 and 4:1 frames whose narrower renditions are their centre crops at the lens's own vertical field of
// view, and the page lays each film to the capped lens's scale itself.

const OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('widest') === 'off';
/** The widest window shape (width over height) the eye's view across follows. */
export const WIDEST = OFF ? Infinity : 2.4;
/** The same, as a media query (a window at least as wide). */
const WIDEST_MEDIA = '(min-aspect-ratio: 12/5)';

/** The vertical field of view (degrees) the eye draws a lens of `fov` with in a window of `aspect`: the lens itself up
 *  to WIDEST, past it the one whose view across is WIDEST's. */
export function drawnFov(fov: number, aspect: number): number {
  if (!(aspect > WIDEST)) return fov;
  const rad = Math.PI / 180;
  return (2 * Math.atan((Math.tan((fov * rad) / 2) * WIDEST) / aspect)) / rad;
}

/** The height (CSS px) a picture of the eye's view is fitted by in a window w x h CSS px: the window's own, or past
 *  WIDEST its width over WIDEST (the excess cropped evenly top and bottom), so the picture is at the eye's scale. */
export const framedHeight = (w: number, h: number): number => Math.max(h, w / WIDEST);

/** Lay a picture of the eye's view (an <img> or <video> filling a window-sized parent that clips it) as the eye frames
 *  the window: past WIDEST a box the window's width by framedHeight, centred top to bottom; else the parent's own box.
 *  Kept as the window changes shape. */
export function frameAsTheEye(el: HTMLElement): void {
  if (OFF) return;
  const wide = matchMedia(WIDEST_MEDIA);
  const fit = (): void => {
    el.style.top = wide.matches ? `calc(50% - ${50 / WIDEST}vw)` : '0';
    el.style.height = wide.matches ? `${100 / WIDEST}vw` : '100%';
  };
  fit();
  wide.addEventListener('change', fit);
}
