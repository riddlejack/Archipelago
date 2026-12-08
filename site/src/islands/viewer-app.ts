import { mountIsland } from './index';
import { LOAD } from './page/load';
import { loadCustomIsland } from './custom';
import type { IslandHandle } from './types';
import type { IslandId } from './page/words';

interface IslandOption {
  id: string;
  kind: 'production' | 'custom';
  title: string;
  subtitle: string;
}

const PRODUCTION_ISLANDS: IslandOption[] = [
  {
    id: 'sand-to-sea',
    kind: 'production',
    title: 'Mallorca',
    subtitle: 'Cap de Formentor & Sahara dunes · IGN 5 m DEM · real-time ocean & Aleppo pines',
  },
  {
    id: 'high-places',
    kind: 'production',
    title: 'Hallstatt',
    subtitle: 'Austrian Alps & Hallstätter See · BEV 1 m ALS LiDAR · OSM roofs & dawn mist',
  },
  {
    id: 'holy-cities',
    kind: 'production',
    title: 'Vatican',
    subtitle: "St. Peter's Square · OSM plan + Letarouilly surveys · dusk shafts & crowd",
  },
  {
    id: 'australia',
    kind: 'production',
    title: 'Australia',
    subtitle: 'Twelve Apostles · Geoscience Australia LiDAR · shallow-water surf & foam',
  },
  {
    id: 'abisko',
    kind: 'production',
    title: 'Abisko',
    subtitle: 'Swedish Lapland · geomagnetic aurora · interactive lake ice & sled dogs',
  },
  {
    id: 'wyoming',
    kind: 'production',
    title: 'Wyoming',
    subtitle: 'Grand Teton & Snake River · USGS DEM · sagebrush, elk & riders',
  },
];

const host = document.getElementById('island')!;
const hudEl = document.getElementById('hud')!;
const hintEl = document.getElementById('hint')!;
const titleEl = document.getElementById('title')!;
const subtitleEl = document.getElementById('subtitle')!;
const switcherEl = document.getElementById('switcher')!;
const noticeEl = document.getElementById('notice')!;
const noticeTextEl = document.getElementById('notice-text')!;

let activeHandle: IslandHandle | null = null;
let options: IslandOption[] = [];

function ensurePhotographerOff(): URLSearchParams {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('photographer')) {
    url.searchParams.set('photographer', 'off');
    window.history.replaceState({}, '', url);
  }
  return url.searchParams;
}

function showNotice(html: string | null): void {
  if (!html) {
    noticeEl.hidden = true;
    return;
  }
  noticeTextEl.innerHTML = html;
  noticeEl.hidden = false;
}

async function show(id: string): Promise<void> {
  const opt = options.find((o) => o.id === id);
  if (!opt) return;

  const buttons = switcherEl.querySelectorAll('button');
  buttons.forEach((b) => b.classList.toggle('active', b.dataset.id === id));

  const url = new URL(window.location.href);
  url.searchParams.set('island', id);
  if (!url.searchParams.has('photographer')) url.searchParams.set('photographer', 'off');
  window.history.replaceState({}, '', url);

  showNotice(null);
  titleEl.textContent = opt.title;
  subtitleEl.textContent = `${opt.subtitle} · loading...`;

  if (activeHandle) {
    await activeHandle.dispose();
    activeHandle = null;
  }

  try {
    if (opt.kind === 'production') {
      const woken = await LOAD[opt.id as IslandId](url.searchParams);
      const handle = await mountIsland(host, woken.def);
      woken.wire?.(handle);
      activeHandle = handle;
      subtitleEl.textContent = opt.subtitle;
    } else {
      const { def, meta } = await loadCustomIsland(opt.id, '');
      const [lo, hi] = meta.elevation_range_m;
      const wx =
        meta.weather && meta.weather.temperature_c != null
          ? ` · ${meta.weather.temperature_c}°C, ${meta.weather.cloud_cover_pct ?? 0}% clouds`
          : '';
      activeHandle = await mountIsland(host, def);
      subtitleEl.textContent = `${meta.subtitle} · ${lo}–${hi} m · sun ${meta.utc.replace('T', ' ').replace('Z', ' UTC')}${wx}`;
    }
  } catch (err) {
    console.error(err);
    subtitleEl.textContent = 'Baked island assets missing locally.';
    showNotice(
      `<strong>${opt.title} assets are not downloaded yet.</strong><br/><br/>` +
        `Run <code>npm run islands:restore</code> from <code>site/</code> to fetch the baked terrain and CC0 textures for all 6 finished islands, then refresh.`
    );
  }
}

async function boot(): Promise<void> {
  const params = ensurePhotographerOff();
  if (params.get('hud') === '0') {
    hudEl.hidden = true;
    hintEl.hidden = true;
  }

  options = [...PRODUCTION_ISLANDS];
  try {
    const res = await fetch('/_islands/custom/index.json');
    if (res.ok) {
      const customEntries = (await res.json()) as Array<{ id: string; title: string; subtitle: string }>;
      for (const c of customEntries) {
        if (!options.some((o) => o.id === c.id)) {
          options.push({ id: c.id, kind: 'custom', title: c.title, subtitle: c.subtitle });
        }
      }
    }
  } catch {
    // Custom islands are optional.
  }

  switcherEl.innerHTML = '';
  for (const opt of options) {
    const btn = document.createElement('button');
    btn.textContent = opt.title;
    btn.dataset.id = opt.id;
    btn.addEventListener('click', () => {
      show(opt.id).catch((e) => console.error(e));
    });
    switcherEl.appendChild(btn);
  }

  const requested = params.get('island');
  const initial = options.find((o) => o.id === requested)?.id ?? options[0].id;
  await show(initial);
}

boot().catch((err) => {
  console.error(err);
  subtitleEl.textContent = String(err);
});
