// Sand to sea island: what its lab page runs (site/src/pages/lab/island-sand-to-sea.astro; the switches are listed
// there). Mounts the island on the engine and, on request, puts the camera where one of Jack's photographs was taken
// and the photograph beside it.
import { mountIsland } from '../index';
import { loadSandToSea } from './def';

const q = new URLSearchParams(location.search);
const layout = q.get('layout') === 'b' ? 'b' : 'a';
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
  if (places.worm) handle.onPick(places.worm.pick); // `?worm=1`: a click on the dunes plants a thumper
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
    // the frame's centre is 3.4 degrees under the horizon and on the tower
    const v = places.vantage, l = places.lamp;
    const dist = Math.hypot(l.x - v.x, l.z - v.z);
    const drop = Math.tan((Number(q.get('pitch') ?? -2.6) * Math.PI) / 180) * dist;
    stand([v.x, v.y, v.z], [l.x, v.y + drop, l.z], 41.7);
  } else if (view === 'dunes') {
    // a spot on the dunes in the slab's own metres, an eye 1.7 m up, looking `off` degrees left of the sun
    const xs = Number(q.get('x') ?? 330), zs = Number(q.get('z') ?? 420);
    const [wx, wz] = places.toWorld(xs, zs);
    const ctx = places.ctx!;
    const eye = ctx.heightAt(wx, wz) + Number(q.get('eye') ?? 1.7);
    const s = ctx.sunDirection;
    const sunAz = Math.atan2(s.x, -s.z); // clockwise from the far edge
    const a = sunAz - (Number(q.get('off') ?? 62) * Math.PI) / 180;
    const dx = Math.sin(a), dz = -Math.cos(a);
    const drop = Math.tan((Number(q.get('pitch') ?? -4) * Math.PI) / 180) * 200;
    stand([wx, eye, wz], [wx + dx * 200, eye + drop, wz + dz * 200], 42.8);
  }
  (window as any).__sandToSea = { places, handle };
}
start().catch((e) => {
  console.error(e);
  (window as any).__sandToSeaError = String(e?.stack ?? e);
});
