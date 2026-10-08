// The lab page's script: mounts the island on the page's canvas from the address's switches and hands the checks
// a handle (window.__island). ?cut=bowl|town|lake  ?minute=<0..150 after 06:00>  ?hold  ?view=<name>
// ?mirror=0  ?town=0  ?forest=0  ?scale=<render scale>
import { CUTS, type CutName } from './cut';
import { mountHighPlaces } from './island';

const q = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('[data-island-canvas]')!;
const line = document.querySelector<HTMLElement>('[data-island-minute]');
const cut = (CUTS as string[]).includes(q.get('cut') ?? '') ? (q.get('cut') as CutName) : 'bowl';

declare global {
  interface Window { __island?: Record<string, unknown> }
}
try {
  const island = await mountHighPlaces({
    canvas, cut,
    minute: q.has('minute') ? Number(q.get('minute')) : undefined,
    hold: q.has('hold'),
    mirror: q.get('mirror') !== '0',
    town: q.get('town') !== '0',
    forest: q.get('forest') !== '0',
    scale: q.has('scale') ? Number(q.get('scale')) : 1,
  });
  if (q.get('view')) island.stage.view(q.get('view')!);
  if (line) setInterval(() => (line.textContent = `The lake at dawn, 28 April 2025, ${island.label()}`), 250);
  window.__island = {
    ready: true,
    cut,
    views: Object.keys(island.stage.views),
    view: (name: string) => island.stage.view(name),
    cam: (from: [number, number, number], to: [number, number, number], fov?: number) => island.stage.cam({ from, to, fov }),
    freeze: () => island.stage.freeze(),
    setMinute: (m: number, hold = true) => island.setMinute(m, hold),
    label: () => island.label(),
    places: island.cut.doc.places,
    heightAt: (x: number, z: number) => island.cut.heightAt(x, z),
    frameMs: () => island.stage.frameMs(),
    backend: (island.stage.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2',
  };
} catch (e) {
  window.__island = { ready: false, error: String((e as Error)?.stack ?? e) };
  throw e;
}
