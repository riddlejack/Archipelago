// The rail's walk down (_Profile.astro) and the shoes on its steps, driven by _mountains.ts.
//
// The profile shows only while the mountains are on screen (after the fog has turned the ground), and draws its line
// once, the first time. The dot sits on the walk for the photograph in view when its place is known; for the others
// the note under the profile says they are placed by area only.
//
// The shoes (_mountains-shoes.ts) sit on the steps as a small pale mark; on hover or focus a vignette opens under the
// profile, drawn on paper in the hand of Abisko's sled team, where a loose lace swings and settles and a drip gathers at
// the toe and falls into the puddle on the step, with Jack's line under it. Reduced motion: the drawing, still.
//
// Debug: ?shoes=poke repeats the hover every four seconds.
import type { LayerState } from '../../../components/room/layers';

import { PALE, PAPER, UNITS, render } from './_mountains-shoes';

export function mountWalk(room: HTMLElement) {
  const fig = room.querySelector<HTMLElement>('[data-walk]');
  if (!fig) return null;
  const dot = fig.querySelector<SVGGElement>('[data-walk-dot]');
  const note = fig.querySelector<HTMLElement>('[data-walk-note]');
  const btn = fig.querySelector<HTMLButtonElement>('[data-walk-shoes]');
  const canvas = fig.querySelector<HTMLCanvasElement>('[data-walk-shoes-canvas]');
  const story = fig.querySelector<HTMLElement>('[data-walk-story]');
  const known = JSON.parse(fig.dataset.known ?? '{}') as Record<string, { x: number; y: number }>;
  const mountainIds = new Set<string>(
    [...room.querySelectorAll<HTMLElement>('#mountains figure[data-photo]')].map((f) => f.dataset.photo ?? ''),
  );
  const poke = new URLSearchParams(location.search).get('shoes') === 'poke';
  let shown = false;
  let lastNote = '';
  let hoverAt = -1e9;
  let hovering = false;
  let hideTimer = 0;
  const vig = fig.querySelector<HTMLCanvasElement>('[data-walk-vignette]');
  const dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
  // the mark on the profile shows the shoes and a sliver of the step; the vignette the whole scene
  const MARK = { x0: 0.25, y0: 0.03, w: 1.8 };
  const sizeMark = () => {
    if (!canvas) return 1;
    const r = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round((r.width || 46) * dpr));
    const h = Math.max(1, Math.round((r.height || 30) * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    return w / MARK.w;
  };
  const sizeVig = () => {
    if (!vig) return 1;
    const w = Math.round(150 * dpr);
    const h = Math.round((150 * UNITS.h) / UNITS.w * dpr);
    if (vig.width !== w || vig.height !== h) {
      vig.width = w;
      vig.height = h;
    }
    return w / UNITS.w;
  };
  let lastKey = '';
  const draw = (now: number, still: boolean) => {
    const t = still ? -1 : (now - hoverAt) / 1000;
    const tk = t < 0 || t > 3.2 ? -1 : Math.round(t * 60) / 60;
    const open = story ? !story.hidden : false;
    const key = `${tk}|${open}`;
    if (key === lastKey) return;
    lastKey = key;
    if (canvas) render(canvas, PALE, sizeMark(), tk, { fern: false, offset: [-MARK.x0, -MARK.y0] });
    if (vig && open) render(vig, PAPER, sizeVig(), tk);
  };
  const showStory = (on: boolean) => {
    if (!story) return;
    window.clearTimeout(hideTimer);
    if (on) story.hidden = false;
    else hideTimer = window.setTimeout(() => (story.hidden = true), 1200);
    lastKey = '';
  };
  const touch = () => {
    hoverAt = performance.now();
    showStory(true);
  };
  if (btn) {
    btn.addEventListener('pointerenter', () => {
      hovering = true;
      touch();
    });
    btn.addEventListener('pointerleave', () => {
      hovering = false;
      showStory(false);
    });
    btn.addEventListener('focus', touch);
    btn.addEventListener('blur', () => showStory(false));
    btn.addEventListener('click', touch);
  }
  if (story) {
    story.addEventListener('pointerenter', () => showStory(true));
    story.addEventListener('pointerleave', () => showStory(false));
  }
  if (poke) window.setInterval(touch, 4000);
  draw(0, true);
  // debug: the vignette at a scale, t seconds after a touch (negative: at rest), as a data URL
  (window as unknown as { __shoes: unknown }).__shoes = (px = 200, t = -1, mark = false) => {
    const c = document.createElement('canvas');
    c.width = Math.round((mark ? MARK.w : UNITS.w) * px);
    c.height = Math.round((mark ? MARK.w / 1.53 : UNITS.h) * px);
    if (mark) {
      const x = c.getContext('2d')!;
      render(c, PALE, px, t, { fern: false, offset: [-MARK.x0, -MARK.y0] });
      x.globalCompositeOperation = 'destination-over';
      x.fillStyle = '#0d1822';
      x.fillRect(0, 0, c.width, c.height);
    } else render(c, PAPER, px, t);
    return c.toDataURL('image/png');
  };

  return {
    wants: () => shown && performance.now() - hoverAt < 3300,
    frame(st: LayerState, dark: boolean) {
      const m = st.sections.find((s) => s.id === 'mountains');
      const col = st.sections.find((s) => s.id === 'colophon');
      const inView = !!m && dark && st.scrollY + st.vh > m.top + st.vh * 0.2 && st.scrollY < (col ? col.top : m.bottom) - st.vh * 0.3;
      if (inView !== shown) {
        shown = inView;
        fig.hidden = !inView;
        if (inView && fig.dataset.drawn === undefined) requestAnimationFrame(() => requestAnimationFrame(() => (fig.dataset.drawn = '')));
      }
      if (!shown) return;
      const id = st.active?.id ?? '';
      const k = known[id];
      if (dot) {
        if (k) {
          dot.setAttribute('transform', `translate(${k.x.toFixed(1)} ${k.y.toFixed(1)})`);
          dot.style.opacity = '1';
        } else dot.style.opacity = '0';
      }
      const txt = k
        ? 'The photograph in view: here, by its own GPS.'
        : mountainIds.has(id)
          ? 'The photograph in view: Blue Mountains, area only, so no place on the walk.'
          : ' ';
      if (note && txt !== lastNote) {
        note.textContent = txt;
        lastNote = txt;
      }
      draw(st.now, st.reducedMotion);
      void hovering;
    },
  };
}
