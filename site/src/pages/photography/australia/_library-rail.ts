// The rail's instrument from the library stage: the reading room's small plan (markup _PlanRail.astro; _Rail.astro
// decides when it shows). The cone swings to where Jack stood for the photograph in view. Its About (the drawing's
// account) opens by itself while the drawn plan fills the screen (followAbout, below).
import type { LayerState } from '../../../components/room/layers';

/**
 * The plan's About follows the drawing: open while the drawn plan at the end of the section fills the screen (the
 * passage sets data-au-plan-now on the room) and the plan is the rail's instrument; closed again, after a short fade,
 * when either stops, so beside the library's photographs the rail stays as calm as before. Only a change that holds
 * for a moment counts (no flicker at the edge, nothing at all on a fast scroll past). Between changes the visitor's
 * own summary rules: closed by them, it stays closed until the drawing comes round again; opened by them beside the
 * photographs, it stays open. No layout is read and the page never moves (the rail's text grows downward, with
 * nothing under it).
 */
function followAbout(el: HTMLElement) {
  const room = el.closest<HTMLElement>('.room');
  const about = el.querySelector<HTMLDetailsElement>('details[data-au-about]');
  if (!room || !about) return;
  const item = el.closest<HTMLElement>('[data-stage]');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  /** what the drawing last asked for */
  let asked = false;
  let timer = 0;
  let closing = 0;
  const want = () => room.hasAttribute('data-au-plan-now') && (!item || item.dataset.state === 'in');
  const shut = () => {
    window.clearTimeout(closing);
    if (!about.open) return;
    if (reduce.matches) {
      about.open = false;
      return;
    }
    about.dataset.closing = '';
    closing = window.setTimeout(() => {
      delete about.dataset.closing;
      if (!asked) about.open = false;
    }, 260);
  };
  const follow = () => {
    window.clearTimeout(timer);
    const w = want();
    if (w === asked) return;
    timer = window.setTimeout(
      () => {
        if (want() !== w) return;
        asked = w;
        if (w) {
          window.clearTimeout(closing);
          delete about.dataset.closing;
          about.open = true;
        } else shut();
      },
      w ? 350 : 180,
    );
  };
  const mo = new MutationObserver(follow);
  mo.observe(room, { attributes: true, attributeFilter: ['data-au-plan-now'] });
  if (item) mo.observe(item, { attributes: true, attributeFilter: ['data-state'] });
  follow();
}

interface View {
  x: number;
  y: number;
  dir: number;
  fov: number;
  level?: 'gallery' | 'floor';
}

export function mountPlanRail(el: HTMLElement) {
  const g = JSON.parse(el.dataset.geometry || '{}') as { W: number; S: number; CX: number; CY: number };
  const views = JSON.parse(el.dataset.views || '{}') as Record<string, View>;
  const cone = el.querySelector<SVGPathElement>('[data-plan-cone]')!;
  const dot = el.querySelector<SVGCircleElement>('[data-plan-dot]')!;
  const fade = el.querySelector<SVGRadialGradientElement>('[data-plan-fade]');
  followAbout(el);
  let cur: View | null = null;
  let from: View | null = null;
  let to: View | null = null;
  let k = 1;
  let last = performance.now();
  let moving = false;
  const lerpAng = (a: number, b: number, t: number) => {
    const d = ((((b - a) % 360) + 540) % 360) - 180;
    return a + d * t;
  };
  const draw = (v: View) => {
    const P = (x: number, y: number) => `${(g.CX + x * g.S).toFixed(1)} ${(g.CY - y * g.S).toFixed(1)}`;
    const L = 1.15;
    const a0 = ((v.dir - v.fov / 2) * Math.PI) / 180;
    const a1 = ((v.dir + v.fov / 2) * Math.PI) / 180;
    cone.setAttribute('d', `M${P(v.x, v.y)} L${P(v.x + L * Math.cos(a0), v.y + L * Math.sin(a0))} L${P(v.x + L * Math.cos(a1), v.y + L * Math.sin(a1))} Z`);
    dot.setAttribute('cx', (g.CX + v.x * g.S).toFixed(1));
    dot.setAttribute('cy', (g.CY - v.y * g.S).toFixed(1));
    fade?.setAttribute('cx', (g.CX + v.x * g.S).toFixed(1));
    fade?.setAttribute('cy', (g.CY - v.y * g.S).toFixed(1));
  };
  return {
    frame(st: LayerState) {
      const t = st.now;
      const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
      last = t;
      const v = st.active ? views[st.active.id] : undefined;
      if (v && v !== to) {
        from = cur ?? v;
        to = v;
        k = cur ? 0 : 1;
        dot.dataset.level = v.level ?? 'gallery';
      }
      if (!to) {
        // before any library photograph: the first one's place (the passage above it is that room)
        const first = Object.values(views)[0];
        if (!first) return;
        to = from = first;
        k = 1;
        dot.dataset.level = first.level ?? 'gallery';
      }
      k = st.reducedMotion ? 1 : Math.min(1, k + dt / 0.7);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      cur = { x: from!.x + (to.x - from!.x) * e, y: from!.y + (to.y - from!.y) * e, dir: lerpAng(from!.dir, to.dir, e), fov: to.fov, level: to.level };
      draw(cur);
      moving = k < 1;
    },
    wants() {
      return moving;
    },
  };
}
