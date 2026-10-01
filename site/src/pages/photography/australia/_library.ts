// The Australia room's library layer (registered on the room's layer hook, components/room/layers.ts):
// - the reading room's plan in light at the head of the section (_library-passage.ts, _library-plan.ts);
// - the library's ground: black, a faint amber underglow and a touch of the floor's teal (_library-ground.ts);
// - in the rail, the light meter in every section and the room's small plan while the library is on screen
//   (_library-rail.ts; markup _Meter.astro, _PlanRail.astro).
// - the way in: the light falling from the opener's sand to the library's black, lamps coming on (_library-entry.ts);
// Debug: ?plan=..., ?meter=..., ?entry=... (see each file).
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { mountPlan, type PlanPassage } from './_library-passage';
import { mountGround } from './_library-ground';
import { mountMeter, mountPlanRail } from './_library-rail';
import { mountEntry } from './_library-entry';

const q = new URLSearchParams(location.search);
const phone = () => window.matchMedia('(max-width: 767px)').matches;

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
    const entry = document.querySelector<HTMLElement>('[data-au-slot="library-entry"]');
    if (entry) tryMount('entry', () => mountEntry(entry, hosts.sky, { still: phone() || st.reducedMotion, debug: q.get('entry') }));
    const meter = document.querySelector<HTMLElement>('[data-au-meter]');
    if (meter) tryMount('meter', () => mountMeter(meter, { debug: q.get('meter') }));
    const railPlan = document.querySelector<HTMLElement>('[data-au-plan]');
    if (railPlan) tryMount('rail plan', () => mountPlanRail(railPlan));
    const host = document.querySelector<HTMLElement>('[data-au-slot="library-plan"]');
    if (host) tryMount('plan', () => mountPlan(host, { still: phone() || st.reducedMotion, debug: q.get('plan'), wake }));
  },
  frame(st: LayerState) {
    lastSt = st;
    lastCall = performance.now();
    for (const p of parts) p.frame(st);
  },
});
