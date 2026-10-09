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
import { createInks, measure } from './_ink';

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
  Object.assign(window as unknown as Record<string, unknown>, { __wyRoom: { height, railW, column: [col.left, col.width], sections, heightNow: () => document.documentElement.scrollHeight } });
  const skip = q.get('tilt') === '0';
  root.dataset.wy = 'loading';
  if (inks) window.addEventListener('scroll', inks.update, { passive: true });
  startRoom({
    rideEl: document.getElementById('wy-ground') as HTMLElement,
    height,
    boxes: false,
    column: { centre: col.left + col.width / 2, width: col.width - 48 },
    skipMove: skip,
    // the photographs (opaque over the ground): the river's water is not painted under them
    covers: () => [...scroll.querySelectorAll<HTMLElement>('figure.photo img')].map((i) => { const r = i.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; }).filter((r) => r.w > 0 && r.h > 0),
    onState: (state) => {
      root.dataset.wy = state;
      // the photograph out of the layout once the page is on the ground, so the caption does not go on naming it
      if (figure) figure.style.display = state === 'end' ? 'none' : '';
      inks?.onCover(state === 'cover' || state === 'loading');
    },
    onPicture: (k, top, h, canvas) => inks?.add(k, measure(canvas, 0, 0, railW * dpr, canvas.height, top, h)),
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
