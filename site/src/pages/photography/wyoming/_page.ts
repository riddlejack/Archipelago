// The Wyoming page's own script (_Wyoming.astro), October 9, 2026: the island's ground under the whole page
// (lab/_wyoming-room.ts: his river bend photograph over the window, the clocked tilt with the page held, then the
// ground drawn once into page-laid strips with wind and a pointer's gust), the rail's inks from that ground (_ink.ts),
// the caterpillar's strip in its slot, and the rail's sun path.
//
// The old ground (_world*.ts, _brush.ts, _sage.ts, _ground-field.ts) is unhooked here and stays in the tree.
//
// The sun path (lab/_wyoming-day.ts, the first version's rail drawing) is shown at the hour of the photograph the rail's
// caption names, and changes only when that photograph changes (and has stayed named for a moment, so a fling past a
// row does not walk the sun through every frame in it). With no photograph named it holds where it is.
// Switches: ?tilt=0 starts past the move (the photograph off, the page free on the ground; for checks that scroll by
// script); ?ground=0 leaves the ground out (the photograph stays the first screen of a plain page); ?day=0 leaves the
// sun path out; ?cat=0 the caterpillar; and the ground's own (lab/_wyoming-room.ts, head): ?top= ?trail=0 ?ppm= ...
import { createCaterpillar } from '../../lab/_wyoming-caterpillar';
import { startRoom } from '../../lab/_wyoming-room';
import { createInks, lum, measure } from './_ink';

/** how long the caption must name a photograph before the sun path goes to its hour, ms */
const SETTLE_MS = 450;

function mountGround(root: HTMLElement, q: URLSearchParams): void {
  const cover = document.getElementById('cover') as HTMLImageElement | null;
  const figure = cover?.closest<HTMLElement>('figure') ?? null;
  const rail = root.querySelector<HTMLElement>('.rail');
  const scroll = root.querySelector<HTMLElement>('.scroll');
  if (!cover || !scroll) return;
  const desktop = matchMedia('(min-width: 960px)').matches;
  const railW = desktop && rail ? rail.getBoundingClientRect().width : 0;
  // the x-range the rail's words can stand in: its inner block's content box (the fixed rail, so window px)
  const inner = rail?.querySelector<HTMLElement>('.rail__inner') ?? rail;
  let words = { left: 28, right: Math.max(60, railW - 28) };
  if (inner && railW > 0) { const r = inner.getBoundingClientRect(), cs = getComputedStyle(inner); words = { left: r.left + parseFloat(cs.paddingLeft), right: r.right - parseFloat(cs.paddingRight) }; }
  const inks = rail && railW > 0 ? createInks(rail) : null;
  const col = scroll.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  // the photograph's pixels under the rail, as it covers the window
  const coverBand = (): void => {
    if (!inks || !cover.naturalWidth) return;
    const W = window.innerWidth, H = window.innerHeight, s = Math.max(W / cover.naturalWidth, H / cover.naturalHeight);
    const x0 = (W - cover.naturalWidth * s) / 2, y0 = (H - cover.naturalHeight * s) / 2;
    inks.setCover(measure(cover, -x0 / s, -y0 / s, railW / s, H / s, 0, H));
  };
  if (cover.complete) coverBand();
  else cover.addEventListener('load', coverBand, { once: true });
  const height = document.documentElement.scrollHeight;
  const sections = (): Record<string, [number, number]> =>
    Object.fromEntries([...root.querySelectorAll<HTMLElement>('section[data-visit]')].map((s) => { const r = s.getBoundingClientRect(); return [s.id, [Math.round(r.top + scrollY), Math.round(r.bottom + scrollY)]]; }));
  Object.assign(window as unknown as Record<string, unknown>, { __wyRoom: { height, railW, words, column: [col.left, col.width], sections, heightNow: () => document.documentElement.scrollHeight } });
  const skip = q.get('tilt') === '0';
  // the river ends where the bank's rows begin: the water's east edge, at the photographs' right edge (it runs
  // obliquely: further left it ends sooner, under the fishing row), arrives just above the caterpillar's slot
  const cat = scroll.querySelector<HTMLElement>('[data-slot="caterpillar"]');
  const waterEnd = cat && desktop ? { x: col.right - 24, y: cat.getBoundingClientRect().top + scrollY - 24 } : undefined;
  // the ride's title, in the scene: its ink from the painted ground under its words. At its size 3:1 is the measure:
  // the light ink keeps that on ground whose luminance is under 0.287, so light unless the ground's mean is over it
  const titleEl = scroll.querySelector<HTMLElement>('[data-wy-title]');
  const titleBox = (): { x: number; y: number; w: number; h: number } | null => { if (!titleEl) return null; const r = titleEl.getBoundingClientRect(); return r.width > 0 ? { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height } : null; };
  const titleShare = new Map<number, [number, number, number]>();
  const titleInk = (k: number, top: number, h: number, canvas: HTMLCanvasElement): void => {
    const b = titleBox();
    if (!titleEl || !b || top + h <= b.y || top >= b.y + b.h) return;
    const y0 = Math.max(b.y, top), y1 = Math.min(b.y + b.h, top + h);
    const m = measure(canvas, b.x * dpr, (y0 - top) * dpr, b.w * dpr, (y1 - y0) * dpr, y0, y1 - y0);
    if (!m) return;
    titleShare.set(k, [lum(m.mean[0], m.mean[1], m.mean[2]), m.hi, y1 - y0]);
    let Y = 0, hi = 0, n = 0;
    for (const [l, h97, w] of titleShare.values()) { Y += l * w; hi = Math.max(hi, h97); n += w; }
    titleEl.dataset.wyInk = Y / n > 0.287 ? 'dark' : 'light';
    Object.assign(window as unknown as Record<string, unknown>, { __wyTitle: { mean: Y / n, hi, ink: titleEl.dataset.wyInk } });
  };
  root.dataset.wy = 'loading';
  if (inks) window.addEventListener('scroll', inks.update, { passive: true });
  startRoom({
    rideEl: document.getElementById('wy-ground') as HTMLElement,
    height,
    boxes: false,
    rail: railW > 0 ? words : undefined,
    waterEnd,
    skipMove: skip,
    // the photographs (opaque over the ground): the river's water is not painted under them
    covers: () => [...scroll.querySelectorAll<HTMLElement>('figure.photo img')].map((i) => { const r = i.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; }).filter((r) => r.w > 0 && r.h > 0),
    onState: (state) => {
      root.dataset.wy = state;
      // the photograph out of the layout once the page is on the ground, so the caption does not go on naming it
      if (figure) figure.style.display = state === 'end' ? 'none' : '';
      inks?.onCover(state === 'cover' || state === 'loading');
    },
    // the rail's band: the pixels under its words' range only (the track lies there; the sage beside it is not under any word)
    onPicture: (k, top, h, canvas) => { inks?.add(k, measure(canvas, words.left * dpr, 0, (words.right - words.left) * dpr, canvas.height, top, h)); titleInk(k, top, h, canvas); },
  }).catch((e) => {
    root.dataset.wy = 'none';
    console.error(e);
  });
}

export function mountWyoming(): void {
  const q = new URLSearchParams(location.search);
  const root = document.querySelector<HTMLElement>('.room[data-room="wyoming"]');

  const cat = document.querySelector<HTMLElement>('[data-slot="caterpillar"]');
  if (cat && q.get('cat') !== '0') createCaterpillar(cat, { title: false });

  // (after the caterpillar: its strip has its height, so the page's height is the layout's)
  if (root && q.get('ground') !== '0') mountGround(root, q);
  else if (root) root.dataset.wy = 'none';

  const host = document.querySelector<HTMLElement>('[data-slot="rail-day"]');
  const times = JSON.parse(document.querySelector('[data-wy-times]')?.textContent ?? '{}') as Record<string, number>;
  if (!root || !host || q.get('day') === '0' || !matchMedia('(min-width: 960px)').matches) return;
  import('../../lab/_wyoming-day')
    .then(({ createDay }) => {
      const first = times[root.dataset.active ?? ''] ?? Object.values(times)[0];
      const day = createDay(host, { instant: first, draft: true });
      let shown = first;
      let timer = 0;
      const sync = () => {
        const ms = times[root.dataset.active ?? ''];
        if (ms === undefined || ms === shown) return;
        shown = ms;
        day.setInstant(ms);
      };
      new MutationObserver(() => {
        clearTimeout(timer);
        timer = window.setTimeout(sync, SETTLE_MS);
      }).observe(root, { attributes: true, attributeFilter: ['data-active'] });
      Object.assign(window as unknown as Record<string, unknown>, { __wyDay: day });
    })
    .catch((e) => console.error(e));
}
