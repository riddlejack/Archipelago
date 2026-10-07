// The Wyoming page's own script (_Wyoming.astro): the living ground of the day part (_ground-field.ts), the caterpillar's
// strip in its slot, and the rail's sun path. Nothing here is driven by the scroll.
//
// The sun path (lab/_wyoming-day.ts, the first version's rail drawing) is shown at the hour of the photograph the rail's
// caption names, and changes only when that photograph changes (and has stayed named for a moment, so a fling past a
// row does not walk the sun through every frame in it). With no photograph named it holds where it is.
// Debug: ?day=0 leaves the sun path out; ?cat=0 leaves the caterpillar out (and the caterpillar's own, see its module).
import { createCaterpillar } from '../../lab/_wyoming-caterpillar';
import { mountGroundField } from './_ground-field';
import { mountSage, type SageHour } from './_sage';
import { mountBrush } from './_brush';

/** how long the caption must name a photograph before the sun path goes to its hour, ms */
const SETTLE_MS = 450;

export function mountWyoming(): void {
  const q = new URLSearchParams(location.search);
  mountGroundField('wyoming');
  const roomEl = document.querySelector<HTMLElement>('.room[data-room="wyoming"]');
  // the passage into the sage flat (_sage.ts) under the drawn range, and the sage under the ride's rows (_brush.ts),
  // after the field so they lie over it
  const vistaSlot = document.querySelector<HTMLElement>('[data-slot="vista"]');
  if (roomEl && vistaSlot) {
    const hours = JSON.parse(document.querySelector('[data-wy-hours]')?.textContent ?? '{}') as Record<string, SageHour>;
    const times = JSON.parse(document.querySelector('[data-wy-times]')?.textContent ?? '{}') as Record<string, number>;
    const first = vistaSlot.closest('section')?.nextElementSibling?.querySelector<HTMLElement>('figure[data-photo]')?.dataset.photo
      ?? document.querySelector<HTMLElement>('#ride figure[data-photo]')?.dataset.photo;
    requestAnimationFrame(() => {
      mountSage({ room: roomEl, slot: vistaSlot, instant: times[first ?? ''] ?? Object.values(times)[0], fadeColor: getComputedStyle(document.body).backgroundColor });
      mountBrush({ room: roomEl, hours, times, fromSel: '[data-slot="vista"]', toSel: 'section#water' });
    });
  }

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
