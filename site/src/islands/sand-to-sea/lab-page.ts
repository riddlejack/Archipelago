// Sand to sea island: what its lab page runs (site/src/pages/lab/island-sand-to-sea.astro; the switches are listed
// there). Mounts the island on the engine and, on request, puts the camera where one of Jack's photographs was taken
// and the photograph beside it.
import { mountIsland } from '../index';
import { ARRIVAL_PHOTO } from './arrival';
import { loadSandToSea } from './def';

const q = new URLSearchParams(location.search);
const layout = q.get('layout') === 'b' ? 'b' : q.get('layout') === 'a' ? 'a' : 't';
const host = document.getElementById('island');
/** His photographs for the left half of the window: the file, and the frame's own height in degrees (30 mm on the
 * D7500: 28.3 on the lighthouse frame's crop, 20.6 on the dune frame's). The photograph fills the half by its height,
 * so the island beside it is drawn with the same degrees top to bottom: the two halves are at one scale. */
const BESIDE: Record<string, { src: string; tall: number }> = {
  dunes: { src: '/photos/morocco-20250403-002/3200.webp', tall: 20.6 },
  lighthouse: { src: '/photos/mallorca-20250406-013/3200.webp', tall: 28.3 },
};

async function start() {
  if (!host) return;
  const { def, places } = await loadSandToSea(layout, q);
  const handle = await mountIsland(host, def);
  if (places.worm) handle.onPick(places.worm.pick); // a click on the dunes plants a thumper (`?worm=0` turns it off)
  // The prompt, a draft: the words are Jack's to choose, and on the islands page the shell shows them (page/words.ts).
  // In the rooms' manner ("Click the ice", "Click the sand to feed the gull"): one plain line in the serif, "Tap" under
  // a finger; it goes once the worm has come (worm.onRun). `?prompt=0` leaves it off.
  const worm = places.worm;
  if (worm && q.get('prompt') !== '0' && !q.has('wormAt') && !q.has('wormAuto')) {
    const say = document.createElement('div');
    say.style.cssText = 'position:fixed;left:28px;bottom:26px;z-index:4;pointer-events:none;color:#ece6da;transition:opacity 700ms ease;'
      + "font:400 22px/1.2 ui-serif,'Iowan Old Style','Palatino Linotype',Palatino,Georgia,serif;letter-spacing:-0.005em;";
    const line = document.createElement('p');
    line.style.margin = '0';
    line.textContent = matchMedia('(pointer: coarse)').matches ? 'Tap the dunes' : 'Click the dunes';
    const draft = document.createElement('p');
    draft.style.cssText = 'margin:6px 0 0;font:400 11px/1.3 ui-sans-serif,system-ui,sans-serif;letter-spacing:0.04em;opacity:0.55;';
    draft.textContent = 'DRAFT WORDS (JACK’S TO CHOOSE)';
    say.append(line, draft);
    document.body.append(say);
    const off = worm.onRun((phase) => {
      if (phase !== 'start') return;
      say.style.opacity = '0';
      setTimeout(() => say.remove(), 800);
      off();
    });
  }
  const beside = BESIDE[q.get('beside') ?? ''];
  if (beside) {
    const box = document.getElementById('beside')!;
    box.style.display = 'block';
    box.querySelector('img')!.src = beside.src;
  }
  const camera = places.ctx!.camera;
  /** Put the camera at a place with his lens. With a photograph beside it, the view's centre is moved to the middle
   * of the island's half (an off-axis frustum, so that half is an undistorted frame of its own). */
  const stand = (position: [number, number, number], target: [number, number, number], acrossDeg: number) => {
    const fit = () => {
      const fov = beside
        ? beside.tall
        : (2 * Math.atan(Math.tan((acrossDeg / 2) * Math.PI / 180) / (innerWidth / innerHeight)) * 180) / Math.PI;
      handle.setCamera({ position, target, fov });
    };
    fit();
    addEventListener('resize', fit);
    // the engine's rig sets a plain pinhole for a free vantage whenever it touches the lens: put the offset back
    // before each frame
    if (beside) places.ctx!.onFrame(() => {
      camera.setViewOffset(innerWidth, innerHeight, -innerWidth / 4, 0, innerWidth, innerHeight);
      camera.updateProjectionMatrix();
    });
  };
  const view = q.get('view');
  if (view === 'hill') {
    // the frame's centre is on the tower and half a degree under the level: laid beside the island its sea horizon
    // falls at mid-height (it dips 0.43 degrees from 178 m), so the two halves share one horizon. (It was -2.6, which
    // stood the island's lighthouse 2 degrees higher than his.)
    const v = places.vantage, l = places.lamp;
    const dist = Math.hypot(l.x - v.x, l.z - v.z);
    const drop = Math.tan((Number(q.get('pitch') ?? -0.5) * Math.PI) / 180) * dist;
    stand([v.x, v.y, v.z], [l.x, v.y + drop, l.z], 41.7);
  } else if (view === 'dunes') {
    // a spot on the dunes in the slab's own metres, an eye 1.7 m up, looking `off` degrees left of the sun.
    // The defaults are the judging frame beside DSC_5106: a low rise down the wind from a dune's crest, looking
    // nearly up the wind as his frame does (the sun before the lens and to its right, the dune's lee and the sheet
    // coming off it turned to the lens, a hollow in soft shade between, the ripples at a slant). On the Tinfou cut
    // the bake places it (meta.json, composition.judging: 85 m down the wind of the big dune's brink, on the low
    // domes); on layout A it is x 452, z 724.
    const judging = places.meta.composition.judging;
    const xs = Number(q.get('x') ?? judging?.x ?? 452), zs = Number(q.get('z') ?? judging?.z ?? 724);
    const [wx, wz] = places.toWorld(xs, zs);
    const ctx = places.ctx!;
    const eye = ctx.heightAt(wx, wz) + Number(q.get('eye') ?? 1.7);
    const s = ctx.sunDirection;
    const sunAz = Math.atan2(s.x, -s.z); // clockwise from the far edge
    const a = sunAz - (Number(q.get('off') ?? 46) * Math.PI) / 180;
    const dx = Math.sin(a), dz = -Math.cos(a);
    const drop = Math.tan((Number(q.get('pitch') ?? -1) * Math.PI) / 180) * 200;
    stand([wx, eye, wz], [wx + dx * 200, eye + drop, wz + dz * 200], 42.8);
  }
  // The seam (`?arrive=1` plays it once, 1.5 s after the island is up; `?arriveAt=0..1` holds it): the island's part
  // is arrival.ts; the page's is his photograph over the window, under the island's dark. The photograph is laid
  // with `lighten` (each pixel shows the brighter of the photograph and the drawn dark) and its own light is the
  // progress's, so it comes up through one dark, the lamp first, and is whole and plain at the end.
  const arrival = places.arrival;
  if (arrival) {
    const img = document.getElementById('arrival') as HTMLImageElement;
    img.src = ARRIVAL_PHOTO.src;
    await img.decode().catch(() => {});
    arrival.onCover((c) => {
      if (c.still) {
        // no move on a still island or under reduced motion: the photograph is simply shown
        img.style.mixBlendMode = 'normal';
        img.style.filter = 'none';
        img.style.display = 'block';
        img.style.pointerEvents = 'auto';
        img.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: 'ease-in-out' });
        return;
      }
      img.style.display = c.photo > 0 ? 'block' : 'none';
      img.style.mixBlendMode = c.done ? 'normal' : 'lighten';
      img.style.filter = c.photo < 1 ? `brightness(${c.photo.toFixed(4)})` : 'none';
      img.style.pointerEvents = c.photo > 0 ? 'auto' : 'none';
      if (c.done) handle.pause(); // nothing is drawn under the photograph any more
    });
    if (q.has('arriveAt')) arrival.hold(Number(q.get('arriveAt')));
    else setTimeout(() => arrival.play(), 1500);
  }
  (window as any).__sandToSea = { places, handle };
}
start().catch((e) => {
  console.error(e);
  (window as any).__sandToSeaError = String(e?.stack ?? e);
});
