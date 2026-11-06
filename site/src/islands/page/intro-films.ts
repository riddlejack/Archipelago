// The intro flight's films: which rendition a window takes (flight28, October 28, 2026; page/intro.ts, THE FILM FOR
// THIS WINDOW). Pure, so tools/page-checks/intro-cover.mjs runs the page's own choice over a list of windows (hence
// the extension on the import: Node reads this file as it is).
import { framedHeight } from '../widest.ts';

export interface Film {
  file: string;
  codec: 'hevc' | 'avc';
  /** the widest window aspect it serves (its own) */
  aspect: number;
  bucket: number;
  w: number;
  h: number;
  fps: number;
  bytes: number;
  mime: string;
  /** which recording it was cut from (masters) */
  master: string;
  /** a light copy of the rendition of its codec, bucket, size and master (CRF 31), for a link too slow for that one
   *  only (intro.ts SLOW LINKS, liteOf): never the film for a window or a rung of the ladder */
  lite?: boolean;
}

/** A rendition drawn larger than this is too soft: the next size, else no film (1.12: his window's 2400 px on an
 *  H.264-only browser takes the 2160 at 1.11x, a Pro Display XDR's 3184 the 2880 at 1.11x). */
export const MAX_UP = 1.12;

/** The film's frames a second for a refresh period: 72 on a 144 Hz screen, else 60. */
export const fpsFor = (period: number): number => (Math.abs(1000 / period - 144) < 8 ? 72 : 60);

/**
 * The rendition a window takes (THE FILM FOR THIS WINDOW): `w`, `h` its CSS size, `dpr` its pixels, `fps` its film
 * rate, `plays` whether this browser plays a codec string. Null when none fits. A window wider than 12:5 is the eye's
 * 12:5 frame its width across, cropped top and bottom (../widest.ts): the film is fitted by that frame's height
 * (intro.ts lays it so), so that height is what it must cover and 12:5 the widest it must be.
 */
export function chooseFilm(films: readonly Film[], w: number, h: number, dpr: number, fps: number, plays: (mime: string) => boolean): Film | null {
  const fh = framedHeight(w, h);
  const a = w / fh, need = fh * Math.min(dpr || 1, 2);
  // the screen's rate first in either codec (an even cadence before a codec), then 60
  const tries = (fps === 60 ? [60] : [fps, 60]).flatMap((rate) => (['hevc', 'avc'] as const).map((codec) => ({ rate, codec })));
  for (const { rate, codec } of tries) {
    const pool = films.filter((f) => !f.lite && f.codec === codec && f.fps === rate && f.aspect >= a - 1e-3 && plays(f.mime));
    if (!pool.length) continue;
    // the fewest pixels that cover the canvas (the narrowest bucket whose height covers it), else the tallest within
    // MAX_UP. (November 5: sorted by height alone, a 4:1 film 1920 tall came before a 16:9 one 2160 tall, so a MacBook
    // Air's or Pro's window at 2x, a canvas 1580 to 2030 tall, took 7680 x 1920 of which it shows 40%: 14.7 million
    // pixels a frame to decode where 8.3 cover it, and twice the bytes, Wyoming's 49 MB for 23. The 16:9 is taller, so
    // no softer.)
    const covers = pool.filter((f) => f.h >= need * 0.92).sort((x, y) => x.w * x.h - y.w * y.h || x.aspect - y.aspect);
    if (covers.length) return covers[0];
    const tallest = pool.sort((x, y) => y.h - x.h || x.aspect - y.aspect)[0];
    if (tallest.h * MAX_UP >= need) return tallest;
  }
  return null;
}

/** A lighter rung saves at least this share of the pixels a frame of the one above it. */
const RUNG_SAVES = 0.3;

/** THE FLOOR (November 6, site-a4j): no rung of the ladder is drawn larger than this. At his window (2000 x 1200 at 2,
 *  a canvas 2400 px tall) Holy Cities' last frame, each 16:9 rung drawn at that height against the 2880's (mean
 *  |Laplacian| on the crowd and columns): the 2160 at 1.11x keeps 0.85 of the detail, the 1440 at 1.67x 0.66 to 0.74,
 *  the 1080 at 2.22x 0.51 to 0.62, its palm fronds and faces smeared: the film a loaded Mac's misread link stepped him
 *  down to. Lighter than the floor, a film is worse than none: past the last rung a slow link gives the film up (its
 *  first frame a still, the island over it), and a heavy one plays the last rung on. */
export const MAX_RUNG_UP = 1.5;

/** The device pixels tall a film must cover in a window (THE FILM FOR THIS WINDOW: the framed height at dpr, at most 2). */
const needOf = (w: number, h: number, dpr: number): number => framedHeight(w, h) * Math.min(dpr || 1, 2);

/**
 * THE LADDER (November 5, speed; Jack: "even if my Mac is under moderate load, it causes stuttering"): the film for
 * this window (chooseFilm) first, then each lighter one this window can take in its place, fewest pixels last. A rung
 * is the same master at the same rate (a step down in the middle of the flight keeps the frame and the clock: the
 * 16:9 and 8:3 buckets are cut from one recording, full height, so fitted by height they show the same picture), at
 * least as wide as the window, playable here, with at least RUNG_SAVES fewer pixels than the rung above; at a height,
 * the narrowest bucket, the top rung's codec first. Lighter rungs are drawn up past MAX_UP, softer, not stuttering, but
 * never past MAX_RUNG_UP (THE FLOOR).
 */
export function filmLadder(films: readonly Film[], w: number, h: number, dpr: number, fps: number, plays: (mime: string) => boolean): Film[] {
  const top = chooseFilm(films, w, h, dpr, fps, plays);
  if (!top) return [];
  const a = w / framedHeight(w, h), need = needOf(w, h, dpr);
  const px = (f: Film): number => f.w * f.h;
  const pool = films
    .filter((f) => !f.lite && f.fps === top.fps && f.master === top.master && f.aspect >= a - 1e-3 && plays(f.mime) && px(f) < px(top) && f.h * MAX_RUNG_UP >= need)
    .sort((x, y) => y.h - x.h || px(x) - px(y) || +(x.codec !== top.codec) - +(y.codec !== top.codec));
  const out = [top];
  for (const f of pool) if (px(f) <= px(out[out.length - 1]) * (1 - RUNG_SAVES)) out.push(f);
  return out;
}


/** The light copy of `f` (Film.lite: the same codec, bucket, size, rate and master), or null. */
export const liteOf = (films: readonly Film[], f: Film): Film | null =>
  films.find((x) => x.lite && x.codec === f.codec && x.bucket === f.bucket && x.h === f.h && x.fps === f.fps && x.master === f.master) ?? null;

/** SLOW LINKS' last resort for a ladder (intro.ts): its lightest rung's light copy, only where that rung is drawn at no
 *  more than MAX_UP (THE FLOOR: the copy's CRF 31 on a film drawn up past it smears twice; a 1080p window at 1x takes
 *  its 1080 at 0.9x), else null. */
export function liteFor(films: readonly Film[], ladder: readonly Film[], w: number, h: number, dpr: number): Film | null {
  const last = ladder[ladder.length - 1];
  return last && last.h * MAX_UP >= needOf(w, h, dpr) ? liteOf(films, last) : null;
}
