// The intro flight's films: which rendition a window takes (flight28, October 28, 2026; page/intro.ts, THE FILM FOR
// THIS WINDOW). Pure, so tools/page-checks/intro-cover.mjs runs the page's own choice over a list of windows.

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
}

/** A rendition drawn larger than this is too soft: the next size, else no film. */
export const MAX_UP = 1.1;

/** The film's frames a second for a refresh period: 72 on a 144 Hz screen, else 60. */
export const fpsFor = (period: number): number => (Math.abs(1000 / period - 144) < 8 ? 72 : 60);

/**
 * The rendition a window takes (THE FILM FOR THIS WINDOW): `w`, `h` its CSS size, `dpr` its pixels, `fps` its film
 * rate, `plays` whether this browser plays a codec string. Null when none fits.
 */
export function chooseFilm(films: readonly Film[], w: number, h: number, dpr: number, fps: number, plays: (mime: string) => boolean): Film | null {
  const a = w / h, need = h * Math.min(dpr || 1, 2);
  for (const codec of ['hevc', 'avc'] as const) {
    const mine = films.filter((f) => f.codec === codec && f.aspect >= a - 1e-3 && plays(f.mime));
    const rate = mine.some((f) => f.fps === fps) ? fps : 60;
    const pool = mine.filter((f) => f.fps === rate);
    if (!pool.length) continue;
    // the smallest that covers the canvas (the narrowest bucket at a tie), else the tallest within MAX_UP
    const covers = pool.filter((f) => f.h >= need * 0.92).sort((x, y) => x.h - y.h || x.aspect - y.aspect);
    if (covers.length) return covers[0];
    const tallest = pool.sort((x, y) => y.h - x.h || x.aspect - y.aspect)[0];
    if (tallest.h * MAX_UP >= need) return tallest;
  }
  return null;
}

