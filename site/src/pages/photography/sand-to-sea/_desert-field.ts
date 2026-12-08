// The desert's deep sand (November 6 2026, site-6bh). Where the drawn sand stands alone, away from the photographs (the
// open sand under the dawn's dunes, before the first row), it is raised to the bar of Jack's DSC_5106 at 1:1: the
// ground takes that photograph's sand (its lit faces, oklch 0.70 0.10 70, where the room's sand is 0.865 0.05 72, taken
// pale for the photographs) and the sand canvas (_sand-glsl.ts) its ripples at full strength, about 12 device px crest
// to crest on the laptop as the photograph has them, its broad shade and its blown haze. Beside a photograph the sand is
// the room's pale, quiet sand, so no photograph stands on the deep colour (jack-review B). One function of page height
// for both the ground (_ground.ts, the colour and the inks) and the canvas (_sand.ts, the strength), so they cannot
// disagree. ?sand=pale: the sand as it was before (pale everywhere, the 21 px train).

export type Lch = [number, number, number];

/** DSC_5106's sand (the 3200 px rendition, a ripple field at 1:1): 25th, 50th and 75th percentiles of its lightness
 *  are oklch 0.46 0.09 60, 0.65 0.10 69 and 0.74 0.10 72; the ground is a little over the middle, the canvas adds the
 *  shade and the light about it. */
export const DEEP: Lch = [0.68, 0.105, 69];

/** Within NEAR screens of a photograph the sand is the room's pale sand; from FAR screens away it is deep. */
export const NEAR = 0.1;
export const FAR = 0.36;

export const deepOn = (): boolean => new URLSearchParams(location.search).get('sand') !== 'pale';

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** The photographs of #morocco (frames and films) as page boxes where they will stand: one that has not arrived yet
 *  stands 28 px low until it does (Room.astro's [data-arrive]), so its transform is taken off. */
export function desertPhotos(morocco: Element): { x0: number; y0: number; x1: number; y1: number }[] {
  const Y = window.scrollY;
  return [...morocco.querySelectorAll('.photo__frame, video')]
    .map((el) => {
      const r = el.getBoundingClientRect();
      let ty = 0;
      const a = el.closest('[data-arrive]');
      const tf = a ? getComputedStyle(a).transform : 'none';
      if (tf && tf !== 'none') ty = new DOMMatrixReadOnly(tf).m42;
      return { x0: r.left, y0: r.top + Y - ty, x1: r.right, y1: r.bottom + Y - ty };
    })
    .filter((b) => b.x1 - b.x0 > 8 && b.y1 - b.y0 > 8);
}

/** The photographs' rows as page-y spans, merged (a row of frames, a stack, a film: anything with a picture in it). */
export function rowSpans(boxes: { y0: number; y1: number }[]): [number, number][] {
  const s = boxes.map((b) => [b.y0, b.y1] as [number, number]).sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const [a, b] of s) {
    const l = out[out.length - 1];
    if (l && a <= l[1] + 1) l[1] = Math.max(l[1], b);
    else out.push([a, b]);
  }
  return out;
}

/**
 * How deep the sand is at page y, 0 (the room's pale sand) to 1 (DSC_5106's): by its distance from the nearest row of
 * photographs, inside the desert's stretch only (from `top`, the night sky's horizon, to `bottom`, where the dune
 * scene takes over the window).
 */
export function deepAt(y: number, spans: [number, number][], top: number, bottom: number, vh: number): number {
  if (y < top - 0.5 * vh || y > bottom) return 0;
  let d = Infinity;
  for (const [a, b] of spans) d = Math.min(d, y < a ? a - y : y > b ? y - b : 0);
  return smooth((d - NEAR * vh) / ((FAR - NEAR) * vh)) * (1 - smooth((y - (bottom - 0.1 * vh)) / (0.1 * vh)));
}
