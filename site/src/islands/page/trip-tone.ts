// THE TRIP'S TONE (November 30, 2026; Jack: "Fix it now"). The trip's HEVC films (tools/ship/fallback-capture.mjs, x265)
// are written for a video element: each frame's sRGB on the gamma 1.961 curve through which Chrome on a Mac and the
// Mac's own video path show a BT.709 film. The trip draws an overscan film into a canvas (trip.ts, paint), and Chrome
// takes a BT.709 film's values there as they are, so the whole flight showed 3 to 9 levels darker than the live island
// (Chrome 156 and 158; the H.264 films say sRGB and are right both ways). Where this browser does that, the canvas is
// shown through the curve: 1.961 to sRGB, as the video element is.
//
// Which browsers do is asked, not assumed: a 128 x 128 grey film, written as the trip's are (sRGB 128, which is 115 on
// the film's curve), drawn into a canvas and read back. Nearer 115: the values came as they are. Nearer 128, no answer
// in 4 s, or no HEVC: nothing is changed.

/** 0.1 s of grey, x265 with the films' own flags and tags (fallback-capture.mjs, x265; 1,050 bytes). */
const GREY = 'data:video/mp4;base64,AAAAHGZ0eXBpc29tAAACAGlzb21pc28ybXA0MQAAA7xtb292AAAAbG12aGQAAAAAAAAAAAAAAAAAAAPoAAAAZAABAAABAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAC5nRyYWsAAABcdGtoZAAAAAMAAAAAAAAAAAAAAAEAAAAAAAAAZAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAgAAAAIAAAAAAACRlZHRzAAAAHGVsc3QAAAAAAAAAAQAAAGQAAAQAAAEAAAAAAl5tZGlhAAAAIG1kaGQAAAAAAAAAAAAAAAAAADwAAAAIAFXEAAAAAAAtaGRscgAAAAAAAAAAdmlkZQAAAAAAAAAAAAAAAFZpZGVvSGFuZGxlcgAAAAIJbWluZgAAABR2bWhkAAAAAQAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAAByXN0YmwAAAEOc3RzZAAAAAAAAAABAAAA/mh2YzEAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAgACAAEgAAABIAAAAAAAAAAEVTGF2YzYyLjI4LjEwMiBsaWJ4MjY1AAAAAAAAAAAAAAAY//8AAAB6aHZjQwEBYAAAAJAAAAAAAB7wAPz9+PgAAA8DoAABABhAAQwB//8BYAAAAwCQAAADAAADAB6VmAmhAAEALUIBAQFgAAADAJAAAAMAAAMAHqAQICBZZWaSTC8BagQEAggAAAMACAAAAwDwQKIAAQAHRAHBcrQiQAAAAApmaWVsAQAAAAAQcGFzcAAAAAEAAAABAAAAFGJ0cnQAAAAAAAAPoAAAAAAAAAAYc3R0cwAAAAAAAAABAAAAAwAAAgAAAAAUc3RzcwAAAAAAAAABAAAAAQAAAA9zZHRwAAAAACAQGAAAAChjdHRzAAAAAAAAAAMAAAABAAAEAAAAAAEAAAYAAAAAAQAAAgAAAAAcc3RzYwAAAAAAAAABAAAAAQAAAAMAAAABAAAAIHN0c3oAAAAAAAAAAAAAAAMAAAAXAAAADgAAAA0AAAAUc3RjbwAAAAAAAAABAAAD6AAAAGJ1ZHRhAAAAWm1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAAAAAAAAAAAALWlsc3QAAAAlqXRvbwAAAB1kYXRhAAAAAQAAAABMYXZmNjIuMTIuMTAyAAAACGZyZWUAAAA6bWRhdAAAABMoAayYwxPX/1IXwCPST46iwBhQAAAACgIB0BFWEMZEn/QAAAAJAAHgJL4YjKBs';
/** Halfway from 115 (the film's value as it is) to 128 (its picture). */
const BETWEEN = 121.5;
const FILTER = 'trip-tone';

let asked: Promise<boolean> | null = null;
/** True where a canvas takes an HEVC film's values as they are (asked once a page). */
export function canvasTakesRaw(): Promise<boolean> {
  asked ??= new Promise<boolean>((done) => {
    const v = document.createElement('video');
    let over = false;
    const end = (r: boolean): void => {
      if (over) return;
      over = true;
      clearTimeout(t);
      v.removeAttribute('src');
      v.load();
      done(r);
    };
    const t = setTimeout(() => end(false), 4000);
    v.muted = v.defaultMuted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.addEventListener('error', () => end(false), { once: true });
    v.addEventListener(
      'loadeddata',
      () => {
        try {
          const c = document.createElement('canvas');
          c.width = c.height = 8;
          const g = c.getContext('2d', { alpha: false, willReadFrequently: true });
          if (!g) return end(false);
          g.drawImage(v, 0, 0, 8, 8);
          const green = g.getImageData(4, 4, 1, 1).data[1];
          end(green > 60 && green < BETWEEN);
        } catch {
          end(false);
        }
      },
      { once: true },
    );
    v.src = GREY;
    v.load();
  });
  return asked;
}

/** The canvas `cv` shown through the films' curve (true), or as it is (false). The filter is kept in `root`, the trip's
 *  layer, and goes with it. */
export function setTone(cv: HTMLCanvasElement, root: HTMLElement, on: boolean): void {
  if (!on) {
    cv.style.filter = '';
    return;
  }
  if (!root.querySelector(`#${FILTER}`)) {
    const N = 64;
    const table = Array.from({ length: N + 1 }, (_, k) => {
      const l = Math.pow(k / N, 1.961);
      return (l <= 0.0031308 ? 12.92 * l : 1.055 * Math.pow(l, 1 / 2.4) - 0.055).toFixed(5);
    }).join(' ');
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('style', 'position:absolute;width:0;height:0');
    const f = document.createElementNS(ns, 'filter');
    f.id = FILTER;
    f.setAttribute('x', '0');
    f.setAttribute('y', '0');
    f.setAttribute('width', '1');
    f.setAttribute('height', '1');
    f.setAttribute('color-interpolation-filters', 'sRGB');
    const ct = document.createElementNS(ns, 'feComponentTransfer');
    for (const ch of ['R', 'G', 'B']) {
      const fn = document.createElementNS(ns, `feFunc${ch}`);
      fn.setAttribute('type', 'table');
      fn.setAttribute('tableValues', table);
      ct.appendChild(fn);
    }
    f.appendChild(ct);
    svg.appendChild(f);
    root.appendChild(svg);
  }
  cv.style.filter = `url(#${FILTER})`;
}
