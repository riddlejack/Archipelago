// High places island: what its lab page runs (site/src/pages/lab/island-high-places.astro; the switches are listed
// there). Mounts the island on the engine and, on request, stands the camera where the stack photograph was taken.
import { mountIsland } from '../index';
import { loadHighPlaces } from './def';

const q = new URLSearchParams(location.search);
const host = document.getElementById('island');
const line = document.querySelector<HTMLElement>('[data-island-minute]');

async function start() {
  if (!host) return;
  // the cut: ?cut= when it names one (village, village-wide, capped, bowl, town, lake), else the island's default
  // (the village; def.ts)
  const { def, places } = await loadHighPlaces(undefined, q);
  const handle = await mountIsland(host, def);
  // the opening as the islands page shows it (a slab that cannot clear the page's words is pulled back by its most)
  const openDist = (def.camera?.distance ?? 0) * places.pagePull;
  if (places.pagePull !== 1 && !q.has('dist')) handle.setView({ dist: openDist });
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

  // THE ARRIVAL (lab only: the descent itself is the engine's, step 5; this stands in for it so the cover can be
  // judged). The Enter control, or ?descend, brings the camera down to the tripod. The dawn mist thickens as
  // it comes and fills the window before the camera settles, and the stack photograph is under the mist: the
  // model is never held beside it. ?arrive=literal ends on the model's own view from the tripod, with no cover.
  const literal = q.get('arrive') === 'literal';
  const cover = document.getElementById('cover') as HTMLImageElement | null;
  const camera = places.ctx!.camera;
  const end = places.tripod();
  const home = (def.camera?.target ?? [0, 0, 0]) as [number, number, number];
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  let start: [number, number, number] | null = null;
  let minute0: number | null = null;
  /** the arrival at t in 0..1 along its way */
  const arriveAt = (t: number) => {
    if (!start) start = camera.position.toArray() as [number, number, number];
    if (minute0 === null) minute0 = places.minute();
    const k = ease(t), kt = ease(Math.min(1, t / 0.6)); // the eye turns to the church before the body gets there
    handle.setCamera({
      position: [lerp(start[0], end.position[0], k), lerp(start[1], end.position[1], k), lerp(start[2], end.position[2], k)],
      target: [lerp(home[0], end.target[0], kt), lerp(home[1], end.target[1], kt), lerp(home[2], end.target[2], kt)],
      fov: lerp(def.camera?.fov ?? 30, end.fov, k),
    });
    // the light arrives at the stack's minute with the camera, carried there from wherever the morning stood
    // (set in one frame at the click, the whole island's light jumped: a cut)
    places.setMinute(lerp(minute0, 63, ease(Math.min(1, t / 0.5))), true);
    // from a camera overhead the forest is its canopy: its trees stand up over the first third, while the camera
    // is still far off, and not as it comes down among them
    places.setStand(ease(Math.min(1, t / 0.3)));
    const s = Math.min(1, Math.max(0, (t - 0.55) / 0.37));
    places.setArrive(literal ? 0 : s * s * (3 - 2 * s));
    if (cover) cover.style.opacity = !literal && t >= 1 ? '1' : '0';
    const enter = document.getElementById('enter');
    if (enter) enter.style.opacity = t > 0 ? '0' : '1';
  };
  const DESCENT_S = 6.5;
  let began = 0;
  const descend = () => {
    if (began) return;
    began = performance.now();
    start = camera.position.toArray() as [number, number, number];
    minute0 = places.minute();
    const stop = places.ctx!.onFrame(() => {
      const t = Math.min(1, (performance.now() - began) / (DESCENT_S * 1000));
      arriveAt(t);
      if (t >= 1) stop();
    });
  };
  const back = () => {
    if (!began) return;
    began = 0;
    start = null;
    minute0 = null;
    places.setStand(0);
    if (!q.has('hold')) places.setMinute(places.minute(), false); // the morning runs on from the stack's minute
    places.setArrive(0);
    if (cover) cover.style.opacity = '0';
    const enter = document.getElementById('enter');
    if (enter) enter.style.opacity = '1';
    handle.setView({ az: def.camera?.azimuth, el: def.camera?.elevation, dist: openDist || def.camera?.distance });
  };
  // The door is a control in the void, the page shell's (ISLANDS.md, section 9): a click on the slab is the island's
  // toy (a stone in the lake, when the engine's water lands) and a drag orbits. Here a stand-in control calls descend.
  document.getElementById('enter')?.addEventListener('click', descend);
  cover?.addEventListener('click', back);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') back(); });
  if (q.has('descend')) setTimeout(descend, 1200);
  (window as any).__highPlaces = {
    places, handle, views: Object.keys(VIEWS),
    view: (v: string) => VIEWS[v]?.(),
    tripod: (e?: number, n?: number) => stand(e, n),
    setMinute: (m: number, hold = true) => places.setMinute(m, hold),
    arriveAt, descend, back,
    setArrive: (p: number) => places.setArrive(p),
    label: () => places.label(),
  };
}
start().catch((e) => {
  console.error(e);
  (window as any).__highPlacesError = String(e?.stack ?? e);
});
