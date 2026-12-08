import { mountIsland } from './index';
import { loadCustomIsland } from './custom';
import type { IslandHandle } from './types';

interface ManifestEntry {
  id: string;
  title: string;
  subtitle: string;
}

const host = document.getElementById('island')!;
const titleEl = document.getElementById('title')!;
const subtitleEl = document.getElementById('subtitle')!;
const switcherEl = document.getElementById('switcher')!;

let activeHandle: IslandHandle | null = null;
let entries: ManifestEntry[] = [];

async function show(id: string): Promise<void> {
  const buttons = switcherEl.querySelectorAll('button');
  buttons.forEach((b) => b.classList.toggle('active', b.dataset.id === id));

  const url = new URL(window.location.href);
  url.searchParams.set('island', id);
  window.history.replaceState({}, '', url);

  if (activeHandle) {
    await activeHandle.dispose();
    activeHandle = null;
  }

  const { def, meta } = await loadCustomIsland(id, '');
  titleEl.textContent = meta.title;
  const [lo, hi] = meta.elevation_range_m;
  const wx =
    meta.weather && meta.weather.temperature_c != null
      ? ` · ${meta.weather.temperature_c}°C, ${meta.weather.cloud_cover_pct ?? 0}% clouds`
      : '';
  subtitleEl.textContent = `${meta.subtitle} · ${lo}–${hi} m · sun ${meta.utc.replace('T', ' ').replace('Z', ' UTC')}${wx}`;

  activeHandle = await mountIsland(host, def);
}

async function boot(): Promise<void> {
  const res = await fetch('/_islands/custom/index.json');
  if (!res.ok) throw new Error('Missing _islands/custom/index.json — run starter/make_island.py first.');
  entries = (await res.json()) as ManifestEntry[];
  if (!entries.length) throw new Error('No islands found in _islands/custom/index.json.');

  switcherEl.innerHTML = '';
  for (const entry of entries) {
    const btn = document.createElement('button');
    btn.textContent = entry.title;
    btn.dataset.id = entry.id;
    btn.addEventListener('click', () => {
      show(entry.id).catch((e) => console.error(e));
    });
    switcherEl.appendChild(btn);
  }

  const requested = new URLSearchParams(window.location.search).get('island');
  const initial = entries.find((e) => e.id === requested)?.id ?? entries[0].id;
  await show(initial);
}

boot().catch((err) => {
  console.error(err);
  subtitleEl.textContent = String(err);
});
