// The plan passage's behaviour (the drawing is _library-plan.ts): which lamps are lit, on the plan's own clock.
//
// At rest a handful of lamps are on, as readers were in the room; every so often one goes out and another
// comes on somewhere else. Lamps within reach of the pointer (a keyboard focus moved with the arrow keys, or a
// finger dragged across on a tablet) warm up with a flicker and stay lit for some seconds after the pointer has
// gone, then go out one at a time, each on its own uneven delay. Under reduced motion and on phones: one still
// frame with the resting lamps lit.
//
// Debug: ?plan=lamps:all | lamps:none | lamps:rest (pin the lamps, no drift), ?plan=path (a pointer sweeps a
// slow line across the room on its own), ?plan=still (the reduced-motion frame); window.__plan for the harness.
import type { LayerState } from '../../../components/room/layers';
import { PlanRenderer, type Lamp } from './_library-plan';

const REACH = 0.115; // plan units: how near the pointer a lamp lights
const HOLD = [3.5, 8.5]; // seconds a lamp stays lit after the pointer leaves
const FADE = 1.1; // seconds a lamp takes to go out

interface LampState {
  on: boolean;
  /** seconds: when it came on, when it began going out */
  t0: number;
  tOff: number;
  /** seconds: stays on until this, unless the pointer keeps it */
  until: number;
  rest: boolean;
  jit: number;
}

const rnd = (() => {
  let s = 0x2f6b1d;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
})();

// The warm-up: a quick flicker to full, a little different for each lamp.
function warmUp(t: number, j: number): number {
  if (t <= 0) return 0;
  const k = [0, 0.03, 0.065, 0.11, 0.16, 0.24].map((x) => x * (0.85 + 0.3 * j));
  const v = [0, 0.75, 0.12 + 0.1 * j, 0.9, 0.5 + 0.15 * j, 1];
  if (t >= k[5]) return 1;
  for (let i = 1; i < 6; i++) if (t < k[i]) return v[i - 1] + ((v[i] - v[i - 1]) * (t - k[i - 1])) / (k[i] - k[i - 1]);
  return 1;
}

export interface PlanPassage {
  frame(st: LayerState): void;
  wants(st: LayerState): boolean;
}

export function mountPlan(host: HTMLElement, opts: { still: boolean; debug: string | null; wake?: () => void }): PlanPassage | null {
  const wake = opts.wake ?? (() => {});
  const wrap = host.querySelector<HTMLElement>('[data-plan-canvas]') ?? host;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  wrap.appendChild(canvas);
  let r: PlanRenderer;
  try {
    r = new PlanRenderer(canvas);
  } catch (e) {
    console.warn('plan: no WebGL2', e);
    canvas.remove();
    host.dataset.planFallback = '';
    return null;
  }
  const lamps: Lamp[] = r.lamps;
  const N = lamps.length;
  const S: LampState[] = lamps.map(() => ({ on: false, t0: -99, tOff: -99, until: 0, rest: false, jit: rnd() }));
  const core = new Float32Array(N);
  const pool = new Float32Array(N);
  const warm = new Float32Array(N);
  const debug = opts.debug ?? '';
  const still = opts.still || debug === 'still';
  const pinned = debug.startsWith('lamps:');

  // The resting lamps: readers at the desks as the photographs show them, scattered: a pair of shades on a post
  // here and there, one wedge table's four (the lone reader's), two on the dais.
  const restIdx = new Set<number>();
  const post = (spoke: number, i: number) => [spoke * 18 + i * 2, spoke * 18 + i * 2 + 1];
  const table = (k: number) => [k * 18 + 12, k * 18 + 13, k * 18 + 14, k * 18 + 15];
  const dais = (k: number, s: number) => k * 18 + 16 + s;
  for (const i of [...post(0, 3), ...post(2, 1), post(3, 4)[0], ...post(5, 2), post(6, 0)[1], ...table(4), dais(1, 0), dais(6, 1), post(7, 5)[0]]) restIdx.add(i);
  const now0 = performance.now() / 1000;
  for (const i of restIdx) {
    S[i].rest = true;
    S[i].on = true;
    S[i].t0 = now0 - 10;
    S[i].until = Infinity;
  }
  if (debug === 'lamps:all') S.forEach((s) => ((s.on = true), (s.t0 = now0 - 10), (s.until = Infinity)));
  if (debug === 'lamps:none') S.forEach((s) => ((s.on = false), (s.tOff = now0 - 10)));

  // --- layout ---
  let cssW = 0;
  let cssH = 0;
  let docTop = 0;
  let docLeft = 0;
  let cx = 0;
  let cy = 0;
  let apo = 1;
  let dpr = 1;
  const layout = () => {
    const rect = host.getBoundingClientRect();
    cssW = rect.width;
    cssH = rect.height;
    docTop = rect.top + window.scrollY;
    docLeft = rect.left;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const narrow = cssW < cssH * 0.8;
    apo = narrow ? Math.min(cssW * 0.47, cssH * 0.4) : Math.min(cssH * 0.455, cssW * 0.46);
    cx = cssW / 2;
    cy = narrow ? Math.max(apo * 1.09 + 20, cssH * 0.4) : cssH * 0.47;
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    if (alive) r.resize(Math.round(cssW * dpr), Math.round(cssH * dpr), cx * dpr, (cssH - cy) * dpr, apo * dpr);
    dirty = true;
  };
  const toPlan = (x: number, y: number): [number, number] => [(x - cx) / apo, -(y - cy) / apo];

  // --- input ---
  let touch: [number, number] | null = null;
  let focusIdx = -1;
  let focusVis = 0;
  let focused = false;
  host.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') touch = [e.clientX, e.clientY];
    wake();
  });
  host.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') touch = [e.clientX, e.clientY];
    wake();
  });
  const endTouch = () => (touch = null);
  host.addEventListener('pointerup', endTouch);
  host.addEventListener('pointercancel', endTouch);
  const focusTarget = host.querySelector<HTMLElement>('[data-plan-focus]') ?? host;
  focusTarget.addEventListener('focus', () => {
    focused = true;
    if (focusIdx < 0) focusIdx = [...restIdx][0] ?? 0;
    kick();
  });
  focusTarget.addEventListener('blur', () => {
    focused = false;
    kick();
  });
  focusTarget.addEventListener('keydown', (e) => {
    const dir: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    const d = dir[e.key];
    if (!d) return;
    e.preventDefault();
    focused = true;
    if (focusIdx < 0) focusIdx = [...restIdx][0] ?? 0;
    // the nearest lamp in that direction, favouring the straight-on
    const f = lamps[focusIdx];
    let best = -1;
    let bestScore = Infinity;
    for (let i = 0; i < N; i++) {
      if (i === focusIdx) continue;
      const vx = lamps[i].x - f.x;
      const vy = lamps[i].y - f.y;
      const along = vx * d[0] + vy * d[1];
      if (along < 0.02) continue;
      const across = Math.abs(vx * d[1] - vy * d[0]);
      const score = along + across * 2.2;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best >= 0) focusIdx = best;
    kick();
  });

  // --- the clock ---
  let alive = true;
  let dirty = true;
  let nextDrift = now0 + 6 + rnd() * 6;
  let visible = false;
  let lastT = now0;
  const kick = () => {
    dirty = true;
    wake();
  };
  const path = debug === 'path';
  const pathStart = performance.now() / 1000;

  const near = (px: number, py: number, t: number, reach: number) => {
    for (let i = 0; i < N; i++) {
      const dx = lamps[i].x - px;
      const dy = lamps[i].y - py;
      const d = Math.hypot(dx, dy);
      if (d > reach) continue;
      const s = S[i];
      // nearer lamps first: a short stagger by distance, and a little randomness
      const delay = (d / reach) * 0.16 + s.jit * 0.06;
      if (!s.on) {
        s.on = true;
        s.t0 = t + delay;
      }
      s.until = Math.max(s.until, t + HOLD[0] + rnd() * (HOLD[1] - HOLD[0]));
    }
  };

  const step = (t: number, pointerPlan: [number, number] | null) => {
    if (pointerPlan) near(pointerPlan[0], pointerPlan[1], t, REACH);
    if (focused && focusIdx >= 0) near(lamps[focusIdx].x, lamps[focusIdx].y, t, REACH * 0.8);
    // the room's own life: now and then a reader leaves, another sits down
    if (!pinned && t > nextDrift) {
      nextDrift = t + 7 + rnd() * 9;
      const rest = [...restIdx];
      const out = rest[Math.floor(rnd() * rest.length)];
      restIdx.delete(out);
      S[out].rest = false;
      S[out].until = t;
      // a new post (both shades, a beat apart) somewhere not lit
      let tries = 0;
      while (tries++ < 20) {
        const k = Math.floor(rnd() * 8);
        const i = Math.floor(rnd() * 6);
        const pair = post(k, i);
        if (pair.some((x) => S[x].on)) continue;
        const one = rnd() < 0.4;
        pair.slice(0, one ? 1 : 2).forEach((x, n) => {
          restIdx.add(x);
          S[x].rest = true;
          S[x].on = true;
          S[x].t0 = t + 1.2 + n * (0.4 + rnd() * 0.6);
          S[x].until = Infinity;
        });
        break;
      }
    }
    let changing = false;
    for (let i = 0; i < N; i++) {
      const s = S[i];
      let c = 0;
      let p = 0;
      let w = 1;
      if (s.on && t > s.until && !s.rest) {
        s.on = false;
        s.tOff = t;
      }
      if (s.on) {
        const a = t - s.t0;
        if (a < 0) {
          c = 0;
          changing = true;
        } else {
          c = warmUp(a, s.jit);
          p = Math.min(c, 1 - Math.exp(-a / 0.16));
          w = 1 - Math.exp(-a / 0.45);
          if (a < 1.6) changing = true;
        }
      } else {
        const a = t - s.tOff;
        if (a < FADE) {
          // the glass dims fast; the filament's glow on the desk lingers and reddens
          c = Math.exp(-a / 0.09) * (1 - 0.25 * Math.max(0, Math.sin(a * 60)) * Math.exp(-a / 0.05));
          p = Math.exp(-a / 0.22);
          w = Math.exp(-a / 0.12);
          changing = true;
        }
      }
      if (Math.abs(core[i] - c) > 1e-4 || Math.abs(pool[i] - p) > 1e-4 || Math.abs(warm[i] - w) > 1e-3) dirty = true;
      core[i] = c;
      pool[i] = p;
      warm[i] = w;
    }
    // a lamp still being held by the pointer has a timer running
    return changing || S.some((s) => s.on && !s.rest && s.until !== Infinity);
  };

  let busy = true;
  const draw = () => {
    if (!alive) return;
    r.setLevels(core, pool, warm);
    r.render([focusIdx >= 0 ? lamps[focusIdx].x : 0, focusIdx >= 0 ? lamps[focusIdx].y : 0, focusVis]);
    dirty = false;
  };

  // let the buffers go when the passage is far off screen; make them again on the way back
  const ensure = (on: boolean) => {
    if (on && !alive) {
      alive = true;
      layout();
    } else if (!on && alive) {
      r.release();
      alive = false;
    }
  };

  layout();
  let lastW = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth !== lastW || Math.abs(host.getBoundingClientRect().height - cssH) > 1) {
      lastW = window.innerWidth;
      layout();
    }
  });
  new ResizeObserver(() => {
    const h = host.getBoundingClientRect();
    if (Math.abs(h.width - cssW) > 0.5 || Math.abs(h.height - cssH) > 0.5) layout();
    else docTop = h.top + window.scrollY;
  }).observe(host);

  const api = {
    frame(st: LayerState) {
      const top = docTop - st.scrollY;
      visible = top < st.vh && top + cssH > 0;
      const near = top < st.vh * 2.5 && top + cssH > -st.vh * 2.5;
      ensure(near);
      if (!alive || !visible) return;
      const t = st.now / 1000;
      const dt = Math.min(0.1, t - lastT);
      lastT = t;
      focusVis += ((focused ? 1 : 0) - focusVis) * Math.min(1, dt * 10);
      if (Math.abs(focusVis - (focused ? 1 : 0)) > 0.01) dirty = true;
      if (still || st.reducedMotion) {
        step(t, null);
        // the resting frame: everything already warm
        for (let i = 0; i < N; i++) {
          if (S[i].on) {
            core[i] = pool[i] = warm[i] = 1;
          } else core[i] = pool[i] = 0;
        }
        if (dirty) draw();
        busy = false;
        return;
      }
      let pp: [number, number] | null = null;
      const ptr = touch ? { x: touch[0], y: touch[1] } : st.pointer;
      if (ptr) {
        const x = ptr.x - docLeft;
        const y = ptr.y - top;
        if (x >= 0 && x <= cssW && y >= 0 && y <= cssH) pp = toPlan(x, y);
      }
      if (path) {
        const a = (t - pathStart) * 0.11;
        const u = (a % 1) * 2 - 1;
        pp = [u * 0.95, 0.35 * Math.sin(u * 2.4) - 0.1];
      }
      if (pp) (window as unknown as { __planPtr?: number[] }).__planPtr = pp;
      busy = step(t, pp) || !!pp || focusVis > 0.01;
      if (dirty) draw();
    },
    wants(st: LayerState) {
      const top = docTop - st.scrollY;
      const vis = top < st.vh && top + cssH > 0;
      return vis && !still && (busy || !pinned);
    },
  };
  (window as unknown as { __plan?: unknown }).__plan = {
    S,
    lamps,
    r,
    light(fx: number, fy: number) {
      near(...toPlan(fx * cssW, fy * cssH), performance.now() / 1000, REACH);
      dirty = true;
    },
    canvas,
  };
  return api;
}
