// High places island: what its lab page runs (site/src/pages/lab/island-high-places.astro; the switches are listed
// there). Mounts the island on the engine and, on request, stands the camera where the stack photograph was taken.
import { mountIsland } from '../index';
import { CUTS, type CutName } from './cut';
import { loadHighPlaces } from './def';

const q = new URLSearchParams(location.search);
const host = document.getElementById('island');
const line = document.querySelector<HTMLElement>('[data-island-minute]');
const name = (CUTS as string[]).includes(q.get('cut') ?? '') ? (q.get('cut') as CutName) : 'bowl';

async function start() {
  if (!host) return;
  const { def, places } = await loadHighPlaces(name, q);
  const handle = await mountIsland(host, def);
  const stand = (e?: number, n?: number) => handle.setCamera(places.tripod(e, n));
  const c = places.cut.doc.places.church;
  const VIEWS: Record<string, () => void> = {
    vantage: () => stand(),
    church: () => handle.setCamera({ position: [c.x + 55, 16, c.z + 95], target: [c.x - 6, 19, c.z - 4], fov: 30 }),
    front: () => handle.setCamera({ position: [c.x + 20, 38, c.z + 330], target: [c.x - 20, 22, c.z], fov: 30 }),
    roofs: () => handle.setCamera({ position: [c.x + 120, 120, c.z + 190], target: [c.x - 30, 14, c.z - 10], fov: 30 }),
    wall: () => handle.setCamera({ position: [c.x - 200, 420, c.z + 900], target: [c.x, 330, c.z - 400], fov: 30 }),
  };
  if (q.get('tripod')) {
    const [e, n] = q.get('tripod')!.split(',').map(Number);
    stand(e, n);
  } else if (VIEWS[q.get('view') ?? '']) VIEWS[q.get('view')!]();
  if (line) setInterval(() => (line.textContent = `The lake at dawn, 28 April 2025, ${places.label()}`), 250);
  (window as any).__highPlaces = {
    places, handle, views: Object.keys(VIEWS),
    view: (v: string) => VIEWS[v]?.(),
    tripod: (e?: number, n?: number) => stand(e, n),
    setMinute: (m: number, hold = true) => places.setMinute(m, hold),
    label: () => places.label(),
  };
}
start().catch((e) => {
  console.error(e);
  (window as any).__highPlacesError = String(e?.stack ?? e);
});
