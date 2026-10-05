// The water's ground: the room's day ground is the ride's dry sage and dust (_room.ts DAY_GROUND, through the shared
// ground system, components/room/ground.ts); while #water has the screen, a cooler pale tint is laid over it, in the
// room's own screen-anchored layer host (components/room/layers.ts), behind the rail and the column alike.
//
// The tint comes in over half a screen as the top of #water crosses the middle of the window (and goes back the same
// way); it is multiplied by the share of day in the ground, so in the change to the evening's dusk it goes with the
// day. Nothing moves the page and nothing is read from layout here: the section's place comes from the room's state.
// Debug: ?tint=0 leaves it off.
import { ambientCss } from '../../../lib/ambient';
import { registerRoomLayer, type LayerState } from '../../../components/room/layers';
import type { Oklch } from '../../../lib/ambient';

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};

export function mountGroundTint(roomId: string, colour: Oklch, section = 'water', spanVh = 0.5): void {
  if (new URLSearchParams(location.search).get('tint') === '0') return;
  let el: HTMLDivElement | null = null;
  let last = -1;
  const opacity = (s: LayerState): number => {
    const sec = s.sections.find((x) => x.id === section);
    if (!sec) return 0;
    const middle = s.scrollY + s.vh * 0.5;
    const span = s.vh * spanVh;
    // in from the moment the section's top is a quarter screen under the middle, full a quarter screen above it
    return ease((middle - (sec.top - span / 2)) / span) * clamp01(s.ground.t);
  };
  registerRoomLayer(roomId, {
    mount(hosts, s) {
      if (!hosts.sky) return;
      el = document.createElement('div');
      el.className = 'wy-tint';
      el.setAttribute('aria-hidden', 'true');
      Object.assign(el.style, { position: 'absolute', inset: '0', background: ambientCss(colour), opacity: '0', pointerEvents: 'none' });
      hosts.sky.append(el);
      this.frame(s);
    },
    frame(s) {
      if (!el) return;
      const o = Math.round(opacity(s) * 1000) / 1000;
      if (o === last) return;
      last = o;
      el.style.opacity = String(o);
    },
    unmount() {
      el?.remove();
      el = null;
    },
  });
}
