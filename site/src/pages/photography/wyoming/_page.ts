// The Wyoming page's own script (_Wyoming.astro): the water's tint over the day ground, the caterpillar's strip in its
// slot, and the rail's sun path. Nothing here is driven by the scroll.
//
// The sun path (lab/_wyoming-day.ts, the first version's rail drawing) is shown at the hour of the photograph the rail's
// caption names, and changes only when that photograph changes (and has stayed named for a moment, so a fling past a
// row does not walk the sun through every frame in it). With no photograph named it holds where it is.
// Debug: ?day=0 leaves the sun path out; ?cat=0 leaves the caterpillar out (and the caterpillar's own, see its module).
import { createCaterpillar } from '../../lab/_wyoming-caterpillar';
import { mountGroundTint } from './_ground-tint';
import { WATER_GROUND } from './_room';

/** how long the caption must name a photograph before the sun path goes to its hour, ms */
const SETTLE_MS = 450;

export function mountWyoming(): void {
  const q = new URLSearchParams(location.search);
  mountGroundTint('wyoming', WATER_GROUND);

  const cat = document.querySelector<HTMLElement>('[data-slot="caterpillar"]');
  if (cat && q.get('cat') !== '0') createCaterpillar(cat, { title: false });

  const root = document.querySelector<HTMLElement>('.room[data-room="wyoming"]');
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
