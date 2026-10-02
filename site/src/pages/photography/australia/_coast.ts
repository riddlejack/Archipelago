// The Australia room's coast layer (registered on the room's layer hook, components/room/layers.ts):
// - the water passage between the library and the coast (_coast-water.ts, mounting pages/lab/_australia-water.ts)
//   and the rail's fade over it;
// - the sand page under the coast: grain, wind ripples, a cast by group, and the sun's shadows (_coast-sand.ts);
// - the gull in its strip above Untitled-29 (_gull.ts, drawn by _gull-draw.ts);
// - the coast chart in the rail (_Chart.astro): moved into the rail's `chart` slot, shown while the coast is on
//   screen, its dot and the tide plot's mark following the photograph in view.
// Each runs on its own clock and rests while off screen. Nothing here covers a photograph.
//
// Debug: ?coast=water:off; ?chart=dot:untitled-28 (hold the chart's dot on that photograph); the parts' own
// parameters are listed in their files (?sand=, ?shadow=, ?gull=, ?water=, ?iris=).
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { mountCoastWater, mountWaterTitle } from './_coast-water';
import { mountSand, type SunRow } from './_coast-sand';
import { mountGull } from './_gull';

interface Payload {
  sun: { coast: { photos: (SunRow & { place?: { confidence: string } })[] } };
  coast: { sea: { utc: string; swell_wave_period: number; swell_wave_height: number; swell_wave_direction: number }[] };
}

const q = new URLSearchParams(location.search);
const coastQ = q.getAll('coast').join(',');
const chartQ = q.get('chart');
const phone = () => window.matchMedia('(max-width: 767px)').matches;
const payload = JSON.parse(document.querySelector('[data-australia-records]')?.textContent ?? '{}') as Payload;
const sea2 = payload.coast?.sea.find((h) => h.utc === '2026-03-17T03:00:00Z');
const record = sea2 ? { periodS: sea2.swell_wave_period, heightFt: sea2.swell_wave_height / 0.3048, fromDeg: sea2.swell_wave_direction } : { periodS: 8.65, heightFt: 5.84, fromDeg: 217 };

let water: ReturnType<typeof mountCoastWater> | null = null;
let sand: ReturnType<typeof mountSand> | null = null;
let gull: ReturnType<typeof mountGull> | null = null;
let rail: HTMLElement | null = null;
let railGone = false;
let title: ReturnType<typeof mountWaterTitle> | null = null;
let lastNow = 0;
let chart: HTMLElement | null = null;
let chartGeo: { places: Record<string, [number, number, string, number, string]>; timeOnly: Record<string, [number, string]> } | null = null;
let chartShown = false;
let chartId = '';
let coastSec: HTMLElement | null = null;

/** The chart's dot debug: ?chart=dot:untitled-28 holds it on that photograph (by its file name). */
const DOT_NAMES: Record<string, string> = {
  'untitled-29': 'australia-20260317-001',
  'img-0860': 'australia-20260317-022',
  'untitled-28': 'australia-20260317-002',
  'untitled-12': 'australia-20260317-017',
  'untitled-23': 'australia-20260317-007',
  'untitled-24': 'australia-20260317-006',
  'untitled-25': 'australia-20260317-005',
  'img-1268': 'australia-20260317-023',
  'untitled-13': 'australia-20260317-016',
  'untitled-10': 'australia-20260317-021',
};

function tryMount(name: string, f: () => void) {
  try {
    f();
  } catch (e) {
    console.error(`coast: ${name} failed`, e);
  }
}

function setChart(id: string | null) {
  if (!chart || !chartGeo) return;
  const key = id ?? '';
  if (key === chartId) return;
  chartId = key;
  const dot = chart.querySelector<SVGGElement>('[data-chart-dot]');
  const now = chart.querySelector<SVGLineElement>('[data-chart-now]');
  const at = chart.querySelector<HTMLElement>('[data-chart-at]');
  const pl = id ? chartGeo.places[id] : undefined;
  const tm = id ? chartGeo.timeOnly[id] : undefined;
  if (dot) {
    if (pl) {
      dot.style.transform = `translate(${pl[0]}px, ${pl[1]}px)`;
      dot.dataset.kind = pl[2];
      dot.style.opacity = '1';
    } else dot.style.opacity = '0';
  }
  if (now) {
    if (tm && tm[1]) {
      now.style.transform = `translate(${tm[0]}px, 0px)`;
      now.style.opacity = '1';
    } else now.style.opacity = '0';
  }
  if (at) at.textContent = tm?.[1] ?? '';
}

registerRoomLayer('australia', {
  animate: true,
  wants(st: LayerState) {
    return !!gull?.wants(st);
  },
  mount(hosts: LayerHosts, st: LayerState) {
    const still = phone() || st.reducedMotion;
    coastSec = hosts.room.querySelector<HTMLElement>('#coast');
    rail = hosts.room.querySelector<HTMLElement>('.rail');
    // the water
    const gap = hosts.room.querySelector<HTMLElement>('[data-au-slot="water"]')?.closest<HTMLElement>('[data-ground-gap]') ?? null;
    // the passage's title: one writer (_coast-water.ts), from the scroll and the iris's own progress; it follows the
    // iris on the water's frames too, so it needs no frames of the room's
    const titleEl = hosts.room.querySelector<HTMLElement>('[data-water-title]');
    if (titleEl && gap) tryMount('title', () => (title = mountWaterTitle({ el: titleEl, gap, irisP: () => water?.irisP() ?? null })));
    if (hosts.sky && gap && !/water:off/.test(coastQ)) tryMount('water', () => (water = mountCoastWater({ sky: hosts.sky!, gap, record, reducedMotion: still, onIris: () => title?.update() })));
    // the sand and the shadows
    const slot = hosts.slots.get('coast');
    if (coastSec && slot) tryMount('sand', () => (sand = mountSand({ section: coastSec!, slot, sun: payload.sun.coast.photos, still })));
    // the gull
    const strip = hosts.room.querySelector<HTMLElement>('[data-au-slot="gull"]');
    if (strip) tryMount('gull', () => (gull = mountGull(strip, { periodS: record.periodS, forceStill: phone() })));
    // the chart
    chart = hosts.room.querySelector<HTMLElement>('[data-chart]');
    const chartSlot = hosts.room.querySelector<HTMLElement>('[data-rail-slot="chart"]');
    if (chart && chartSlot) {
      chartSlot.appendChild(chart);
      try {
        chartGeo = JSON.parse(chart.dataset.geometry ?? 'null');
      } catch {
        chartGeo = null;
      }
    }
    // the rail: wholly there or wholly gone, a 200 ms fade between
    if (rail) rail.style.transition = 'opacity 200ms ease, visibility 0s linear 200ms';
  },
  frame(st: LayerState) {
    const dt = lastNow ? Math.min(0.1, (st.now - lastNow) / 1000) : 0;
    lastNow = st.now;
    water?.frame(st);
    title?.update();
    gull?.frame(st);
    // (the shadows re-place on layout changes only: ResizeObservers in _coast-sand.ts; no layout reads on scroll)
    // the rail: gone while the water is under it, back on the sand; never half there
    const gone = water ? water.railGone(st, railGone) : false;
    if (gone !== railGone) {
      railGone = gone;
      if (rail) {
        rail.style.transition = gone ? 'opacity 200ms ease, visibility 0s linear 200ms' : 'opacity 200ms ease, visibility 0s';
        rail.style.opacity = gone ? '0' : '';
        rail.style.visibility = gone ? 'hidden' : '';
      }
    }
    void dt;
    // the chart: in the rail while the coast is on screen
    if (chart && coastSec) {
      const r = coastSec.getBoundingClientRect();
      // with a margin each way, so scrolling back and forth at the coast's head or foot does not toggle it
      const on = chartShown ? r.top < st.vh * 0.7 && r.bottom > st.vh * 0.2 : r.top < st.vh * 0.5 && r.bottom > st.vh * 0.4;
      if (on !== chartShown) {
        chartShown = on;
        chart.hidden = !on;
      }
      if (on) {
        const pin = chartQ?.startsWith('dot:') ? DOT_NAMES[chartQ.slice(4).toLowerCase()] ?? chartQ.slice(4) : null;
        const id = pin ?? (st.active && st.active.section === 'coast' ? st.active.id : null);
        if (id) setChart(id);
      }
    }
  },
});
