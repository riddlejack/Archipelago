// The library's ground: black, with the faintest amber underglow low on the screen and a touch of the floor's
// blue-teal, so it is not dead black. The glow answers the photograph in view: it gathers under it, as warm as
// that photograph's lit wood and as teal as its floor (both read from the photograph's own pixels, a small
// sample of the image already on the page). Everything eases on its own clock; nothing follows the scroll
// directly. It sits on the room's fixed sky host, behind the page.
import type { LayerState } from '../../../components/room/layers';

interface Tone {
  amber: [number, number, number];
  amberW: number;
  teal: [number, number, number];
}

const cache = new Map<string, Tone | null>();

/** The photograph's lit amber and its dark floor, from a 48 px sample of the image on the page. */
function toneOf(id: string): Tone | null {
  if (cache.has(id)) return cache.get(id)!;
  const img = document.querySelector<HTMLImageElement>(`[data-photo="${id}"] img`);
  if (!img || !img.complete || !img.naturalWidth) return null;
  try {
    const c = document.createElement('canvas');
    const w = 48;
    const h = Math.max(1, Math.round((w * img.naturalHeight) / img.naturalWidth));
    c.width = w;
    c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.drawImage(img, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data;
    const am = [0, 0, 0];
    let an = 0;
    const te = [0, 0, 0];
    let tn = 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const mx = Math.max(r, g, b);
      if (r > 140 && g > 50 && g < r * 0.8 && b < g * 0.7) {
        am[0] += r; am[1] += g; am[2] += b; an++;
      } else if (mx < 50 && mx > 6 && b >= r && g >= r) {
        te[0] += r; te[1] += g; te[2] += b; tn++;
      }
    }
    const t: Tone = {
      amber: an ? (am.map((v) => v / an) as [number, number, number]) : [228, 115, 39],
      amberW: Math.min(1, an / ((d.length / 4) * 0.12)),
      teal: tn ? (te.map((v) => v / tn) as [number, number, number]) : [14, 18, 23],
    };
    cache.set(id, t);
    return t;
  } catch {
    cache.set(id, null);
    return null;
  }
}

export function mountGround(sky: HTMLElement) {
  const el = document.createElement('div');
  el.className = 'au-libground';
  el.setAttribute('aria-hidden', 'true');
  Object.assign(el.style, { position: 'absolute', inset: '0', pointerEvents: 'none', opacity: '0', willChange: 'opacity' });
  const glow = document.createElement('div');
  Object.assign(glow.style, { position: 'absolute', inset: '0' });
  el.appendChild(glow);
  sky.appendChild(el);
  const plan = document.querySelector<HTMLElement>('[data-au-slot="library-plan"]');
  let lastPlanBg = '';
  const room = sky.closest<HTMLElement>('.room') ?? document.querySelector<HTMLElement>('.room');

  // eased state
  let cover = 0;
  let x = 0.6;
  let warm = 0.5;
  let amber: [number, number, number] = [228, 115, 39];
  let teal: [number, number, number] = [14, 18, 23];
  let last = performance.now();
  let lastCss = '';
  let moving = false;

  return {
    frame(st: LayerState) {
      const t = st.now;
      const dt = Math.min(0.1, Math.max(0, (t - last) / 1000));
      last = t;
      const lib = st.sections.find((s) => s.id === 'library');
      // the library's share of the screen, as the ground's weight (the cut into it is the room's own)
      // Only under the room's night inks: the rail's text is light exactly when this black may be behind it. When the
      // room switches to its day inks the black goes at once (never dark ink on it); it comes up gently.
      const nightInk = room?.dataset.ink === 'night';
      const want = lib && nightInk ? Math.min(1, Math.max(0, (lib.visible - 0.15) / 0.5)) : 0;
      const k = st.reducedMotion || !nightInk ? 1 : 1 - Math.exp(-dt / (want > cover ? 0.45 : 0.25));
      cover += (want - cover) * k;
      let tx = x;
      let tw = 0.45;
      let ta = amber;
      let tt = teal;
      if (st.active && st.active.section === 'library') {
        const r = st.active.rect;
        tx = Math.min(0.9, Math.max(0.1, (r.left + r.width / 2) / st.vw));
        const tone = toneOf(st.active.id);
        if (tone) {
          ta = tone.amber;
          tt = tone.teal;
          tw = 0.3 + 0.7 * tone.amberW;
        }
      }
      const k2 = st.reducedMotion ? 1 : 1 - Math.exp(-dt / 1.6);
      x += (tx - x) * k2;
      warm += (tw - warm) * k2;
      amber = amber.map((v, i) => v + (ta[i] - v) * k2) as [number, number, number];
      teal = teal.map((v, i) => v + (tt[i] - v) * k2) as [number, number, number];
      moving = Math.abs(want - cover) > 0.002 || Math.abs(tx - x) > 0.002 || Math.abs(tw - warm) > 0.002;
      const a = (v: number) => v.toFixed(3);
      const rgb = (c: number[], al: number) => `rgb(${c.map((v) => Math.round(v)).join(' ')} / ${a(al)})`;
      const css =
        `radial-gradient(120% 55% at ${(x * 100).toFixed(1)}% 118%, ${rgb(amber, 0.16 * warm)} 0%, ${rgb(amber, 0.05 * warm)} 38%, transparent 70%),` +
        `radial-gradient(90% 60% at ${((1 - x) * 100).toFixed(1)}% 104%, ${rgb(teal.map((v) => v * 1.7), 0.32)} 0%, transparent 70%),` +
        `linear-gradient(to bottom, rgb(2 2 3 / 0.96) 0%, rgb(3 3 4 / 0.94) 60%, rgb(5 5 6 / 0.9) 100%)`;
      if (css !== lastCss) {
        glow.style.background = css;
        lastCss = css;
      }
      el.style.opacity = cover.toFixed(3);
      // the passage at the head of the section is the cut to black: until this ground has come up behind it, it
      // carries its own black (so the plan's light never sits on the sand)
      if (plan) {
        const b = `rgb(3 3 4 / ${(1 - cover).toFixed(3)})`;
        if (lastPlanBg !== b) plan.style.backgroundColor = lastPlanBg = b;
      }
    },
    wants() {
      return moving;
    },
  };
}
