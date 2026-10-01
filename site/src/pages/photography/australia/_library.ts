// The Australia room's library layer (registered on the room's layer hook, components/room/layers.ts):
// - the reading room's plan in light at the head of the section (_library-passage.ts, _library-plan.ts);
// - the live kaleidoscope on Jack's two four-fold photographs (_library-fold.ts);
// - the library's ground: black, a faint amber underglow and a touch of the floor's teal (_library-ground.ts);
// - in the rail, the light meter in every section and the room's small plan while the library is on screen
//   (_library-rail.ts; markup _Meter.astro, _PlanRail.astro).
// Debug: ?plan=..., ?fold=..., ?meter=... (see each file).
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { mountPlan, type PlanPassage } from './_library-passage';
import { mountGround } from './_library-ground';
import { mountFolds } from './_library-fold';
import { mountMeter, mountPlanRail } from './_library-rail';

const q = new URLSearchParams(location.search);
const phone = () => window.matchMedia('(max-width: 767px)').matches;
// the four-fold photographs and the quadrant of each that holds the single frame (x 0 left / 1 right, y 1 bottom)
const FOLDS: { id: string; src: [number, number] }[] = [
  { id: 'australia-20260316-002', src: [0, 1] }, // biglibraryshot_plus_glow-Edit-Edit: Untitled-32, lower left
  { id: 'australia-20260316-004', src: [1, 1] }, // lonelylibraryexpanded copy-2-Edit-Edit: Untitled-30, lower right
];

type Part = { frame(st: LayerState): void; wants(st: LayerState): boolean };
const parts: Part[] = [];

// The room calls frame() on scroll, resize and its own hover changes, and every frame while a layer wants one.
// A blur or a key press inside this layer's own pieces is not one of those, so they wake it: if the room has
// not called within a frame, this runs the parts on the last state (with the time brought up to date) until
// they are still again.
let lastSt: LayerState | null = null;
let lastCall = 0;
let waking = false;
const wake = () => {
  if (waking || !lastSt) return;
  waking = true;
  const tick = () => {
    if (!lastSt) return;
    const now = performance.now();
    if (now - lastCall > 40) {
      const st = { ...lastSt, now };
      for (const p of parts) p.frame(st);
      lastSt = st;
    }
    if (parts.some((p) => p.wants(lastSt!))) requestAnimationFrame(tick);
    else waking = false;
  };
  requestAnimationFrame(tick);
};

registerRoomLayer('australia', {
  animate: true,
  wants(st: LayerState) {
    return parts.some((p) => p.wants(st));
  },
  mount(hosts: LayerHosts, st: LayerState) {
    const tryMount = (name: string, fn: () => Part | null) => {
      try {
        const p = fn();
        if (p) parts.push(p);
      } catch (e) {
        console.warn(`library: ${name}`, e);
      }
    };
    if (hosts.sky) tryMount('ground', () => mountGround(hosts.sky!));
    const meter = document.querySelector<HTMLElement>('[data-au-meter]');
    if (meter) tryMount('meter', () => mountMeter(meter, { debug: q.get('meter') }));
    const railPlan = document.querySelector<HTMLElement>('[data-au-plan]');
    if (railPlan) tryMount('rail plan', () => mountPlanRail(railPlan));
    const host = document.querySelector<HTMLElement>('[data-au-slot="library-plan"]');
    if (host) tryMount('plan', () => mountPlan(host, { still: phone() || st.reducedMotion, debug: q.get('plan'), wake }));
    tryMount('folds', () => mountFolds(FOLDS, { reduced: st.reducedMotion, debug: q.get('fold'), wake }));
  },
  frame(st: LayerState) {
    lastSt = st;
    lastCall = performance.now();
    for (const p of parts) p.frame(st);
  },
});
