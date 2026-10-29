// The ghost pointer: a faint pointer that does a room's gesture once, the first time its spot is on screen, so a
// visitor sees what is live without a word or a pop-up (Jack, October 28, 2026, approving the idea). Seven spots use
// it: the High places lake (a drag across the photograph's water, then a stone), Abisko's ice (a rest that starts
// the cracks, then a click), Sand to sea's thumper (a click on the dune) and the Vatican palms (a sweep through the
// fronds, then a gust); since October 29, on his overnight word, Abisko's aurora (the scrubber's handle dragged
// forward and back), Australia's gull (seed tossed on the sand in front of it), Jerusalem's candles (one lit on the
// nave's floor) and Wyoming's caterpillar (a leaf put on the twig ahead of him). Every room has one; Abisko and Holy
// Cities have two, screens apart.
//
// What it does. Each room says where its spot is (`el`), what the gesture is for the window as it stands now
// (`where`: points in window px and the time each is reached, null while the spot is not ready for it) and how a
// point reaches its own input (`move`, `press`, `end`). The room's input takes the ghost's points through those, not
// through made-up DOM events, so nothing else on the page hears them and a ghost's click never dismisses a room's
// title: the words that say what to do stay up for the visitor's own first try.
//
// When. Once per spot per page load, never two at once, and only when nobody is doing anything: the page has not
// scrolled for SETTLE_MS, the visitor's own pointer has not moved for IDLE_MS, and the page has been up for
// AFTER_LOAD_MS. A spot the visitor has already found (the room's `where` returns null for it) is skipped.
//
// It never blocks the visitor. The pointer is drawn with pointer-events: none; nothing is prevented or held. The
// visitor's own pointer moving (a real change of place, not the move Chrome sends when the page scrolls under a
// resting pointer) or pressing ends the ghost at once: it fades in FADE_OUT_ABORT_MS and the room is told to let go
// of it. The page may scroll under a running ghost: it stays where it is in the window, as a pointer would.
//
// Off: reduced motion, a screen without a hovering pointer (phones, tablets), ?ghost=off. ?ghost=lake,ice plays only the
// spots named (lake, ice, aurora, thumper, palms, candle, gull, caterpillar). Debug: window.__ghost (what has
// played, and how it ended).
const SETTLE_MS = 350;
const IDLE_MS = 700;
const AFTER_LOAD_MS = 1500;
const CHECK_MS = 200;
const FADE_IN_MS = 260;
const FADE_OUT_MS = 380;
const FADE_OUT_ABORT_MS = 160;
/** the pointer's opacity: faint, a pointer that is not the visitor's */
const OPACITY = 0.6;
const RING_MS = 560;

export interface GhostStep {
  /** window px */
  x: number;
  y: number;
  /** ms from the gesture's start at which the pointer is here */
  ms: number;
  /** a click here, on arrival */
  press?: boolean;
}
export interface GhostSpot {
  name: string;
  /** the spot: watched for whether it is near the window at all */
  el: Element;
  /** the gesture for the window as it stands now; null while the spot is not ready (not live, not in place, or
   *  already found by the visitor) */
  where: () => GhostStep[] | null;
  /** false: the gesture without a pointer drawn (the lake's stone, ?lakecue=stone) */
  drawn?: boolean;
  move: (x: number, y: number) => void;
  press?: (x: number, y: number) => void;
  /** the ghost is gone: forget its pointer */
  end?: () => void;
}

export function ghostOn(): boolean {
  if (typeof window === 'undefined') return false;
  if (new URLSearchParams(location.search).get('ghost') === 'off') return false;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  return matchMedia('(hover: hover) and (pointer: fine)').matches;
}

// --- one watch for the page: the visitor's pointer and the scroll ---------------------------------------------------
let watching = false;
let realAt = -1e9;
let scrolledAt = -1e9;
let sx = NaN;
let sy = NaN;
let running: { abort: () => void } | null = null;
const log: { name: string; at: number; how: 'done' | 'aborted' }[] = [];
const watch = () => {
  if (watching) return;
  watching = true;
  addEventListener(
    'pointermove',
    (e) => {
      if (!e.isTrusted) return;
      // (Chrome sends a move with the same place, and no movement, when the page scrolls or changes under a resting
      // pointer: not the visitor's)
      if ((e.screenX === sx && e.screenY === sy) || (e.movementX === 0 && e.movementY === 0)) return;
      sx = e.screenX;
      sy = e.screenY;
      realAt = performance.now();
      running?.abort();
    },
    { passive: true, capture: true },
  );
  addEventListener(
    'pointerdown',
    (e) => {
      if (!e.isTrusted) return;
      realAt = performance.now();
      running?.abort();
    },
    { passive: true, capture: true },
  );
  addEventListener('scroll', () => (scrolledAt = performance.now()), { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) running?.abort();
  });
  (window as unknown as { __ghost?: unknown }).__ghost = { log, running: () => !!running };
};

// --- the pointer as drawn ------------------------------------------------------------------------------------------------
const ARROW =
  '<svg width="22" height="30" viewBox="0 0 22 30" aria-hidden="true"><path d="M3 2.5 L3 23 L8.1 18.4 L11.6 26.6 L15 25.1 L11.5 17 L18.2 17 Z" fill="#141312" stroke="#fff" stroke-width="1.7" stroke-linejoin="round"/></svg>';
let cursor: HTMLDivElement | null = null;
const cursorEl = (): HTMLDivElement => {
  if (cursor) return cursor;
  const c = document.createElement('div');
  c.setAttribute('aria-hidden', 'true');
  c.dataset.ghost = '';
  c.style.cssText =
    'position:fixed;left:0;top:0;z-index:2147483000;pointer-events:none;opacity:0;will-change:transform,opacity;filter:drop-shadow(0 1px 2px rgba(0,0,0,.28))';
  c.innerHTML = `<div data-ghost-ring style="position:absolute;left:-17px;top:-17px;width:34px;height:34px;border-radius:50%;box-sizing:border-box;border:2px solid rgba(255,255,255,.95);box-shadow:0 0 0 1px rgba(20,19,18,.35),inset 0 0 0 1px rgba(20,19,18,.35);opacity:0"></div><div data-ghost-arrow style="position:absolute;left:-3px;top:-2.5px;transform-origin:3px 2.5px">${ARROW}</div>`;
  document.body.appendChild(c);
  cursor = c;
  return c;
};

// --- the path ---------------------------------------------------------------------------------------------------------------
// A run is the stretch between two stops (the first and last points, a click, a rest): the pointer moves through its
// points on one Catmull-Rom curve, eased in at its start and out at its end only, so it never slows at a point
// between. glide() times a run's points by their distance apart, at an even pace.
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const same = (a: GhostStep, b: GhostStep | undefined) => !!b && a.x === b.x && a.y === b.y;
const pointAt = (steps: GhostStep[], stops: number[], ms: number): { x: number; y: number } => {
  if (ms <= steps[0].ms) return steps[0];
  for (let r = 1; r < stops.length; r++) {
    const a = stops[r - 1];
    const b = stops[r];
    if (ms > steps[b].ms) continue;
    if (same(steps[a], steps[b])) return steps[a];
    const m = steps[a].ms + ease((ms - steps[a].ms) / Math.max(1, steps[b].ms - steps[a].ms)) * (steps[b].ms - steps[a].ms);
    let i = a + 1;
    while (i < b && steps[i].ms < m) i++;
    const p1 = steps[i - 1];
    const p2 = steps[i];
    const t = Math.min(1, Math.max(0, (m - p1.ms) / Math.max(1, p2.ms - p1.ms)));
    const p0 = steps[Math.max(a, i - 2)];
    const p3 = steps[Math.min(b, i + 1)];
    const cr = (q0: number, q1: number, q2: number, q3: number) =>
      0.5 * (2 * q1 + (-q0 + q2) * t + (2 * q0 - 5 * q1 + 4 * q2 - q3) * t * t + (-q0 + 3 * q1 - 3 * q2 + q3) * t * t * t);
    return { x: cr(p0.x, p1.x, p2.x, p3.x), y: cr(p0.y, p1.y, p2.y, p3.y) };
  }
  return steps[steps.length - 1];
};
const stopsOf = (steps: GhostStep[]): number[] =>
  steps.map((s, i) => (i === 0 || i === steps.length - 1 || s.press || same(s, steps[i - 1]) || same(s, steps[i + 1]) ? i : -1)).filter((i) => i >= 0);

/** A run through these window points, starting at `from` ms and taking `ms`, each point timed by its distance. */
export function glide(points: [number, number][], from: number, ms: number): GhostStep[] {
  const d = [0];
  for (let i = 1; i < points.length; i++) d.push(d[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const all = d[d.length - 1] || 1;
  return points.map(([x, y], i) => ({ x, y, ms: from + (ms * d[i]) / all }));
}
/** The pointer resting at the last step's place until `until` ms, with a click on arrival if `press`. */
export function rest(steps: GhostStep[], until: number, press = false): GhostStep[] {
  const z = steps[steps.length - 1];
  return [...steps, ...(press ? [{ x: z.x, y: z.y, ms: z.ms, press: true }] : []), { x: z.x, y: z.y, ms: until }];
}

function play(spot: GhostSpot, steps: GhostStep[], done: (how: 'done' | 'aborted') => void): { abort: () => void } {
  const drawn = spot.drawn !== false;
  const c = drawn ? cursorEl() : null;
  const ring = c?.querySelector<HTMLElement>('[data-ghost-ring]') ?? null;
  const arrow = c?.querySelector<HTMLElement>('[data-ghost-arrow]') ?? null;
  if (c) {
    c.style.transition = 'none';
    c.style.opacity = '0';
    c.style.transform = `translate3d(${steps[0].x.toFixed(1)}px,${steps[0].y.toFixed(1)}px,0)`;
    void c.offsetWidth;
  }
  const stops = stopsOf(steps);
  const t0 = performance.now();
  const total = steps[steps.length - 1].ms;
  let pressed = 0;
  let raf = 0;
  let over = false;
  let lx = NaN;
  let ly = NaN;
  const finish = (how: 'done' | 'aborted') => {
    if (over) return;
    over = true;
    cancelAnimationFrame(raf);
    spot.end?.();
    if (c) {
      c.style.transition = `opacity ${how === 'done' ? FADE_OUT_MS : FADE_OUT_ABORT_MS}ms ease`;
      c.style.opacity = '0';
    }
    done(how);
  };
  const frame = (now: number) => {
    raf = 0;
    if (over) return;
    const ms = now - t0;
    const p = pointAt(steps, stops, ms);
    if (c) {
      c.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`;
      if (ms < FADE_IN_MS + 20) {
        c.style.transition = `opacity ${FADE_IN_MS}ms ease`;
        c.style.opacity = String(OPACITY);
      }
    }
    if (p.x !== lx || p.y !== ly) {
      lx = p.x;
      ly = p.y;
      spot.move(p.x, p.y);
    }
    // the clicks reached by now, each once
    while (pressed < steps.length && steps[pressed].ms <= ms) {
      const s = steps[pressed++];
      if (!s.press) continue;
      spot.press?.(s.x, s.y);
      if (ring && arrow) {
        ring.animate(
          [
            { opacity: 0.95, transform: 'scale(.35)' },
            { opacity: 0, transform: 'scale(1.5)' },
          ],
          { duration: RING_MS, easing: 'cubic-bezier(.2,.7,.3,1)' },
        );
        arrow.animate([{ transform: 'scale(1)' }, { transform: 'scale(.86)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
      }
    }
    if (ms >= total) {
      finish('done');
      return;
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return { abort: () => finish('aborted') };
}

/** Watch a spot; its ghost plays once. Returns the way to stop watching. */
export function ghost(spot: GhostSpot): () => void {
  if (!ghostOn()) return () => {};
  const only = new URLSearchParams(location.search).get('ghost');
  if (only && only !== 'on' && !only.split(',').includes(spot.name)) return () => {};
  watch();
  let near = false;
  let timer = 0;
  let spent = false;
  const check = () => {
    timer = 0;
    if (spent || !near) return;
    const now = performance.now();
    const ready = !running && !document.hidden && now > AFTER_LOAD_MS && now - scrolledAt > SETTLE_MS && now - realAt > IDLE_MS;
    const steps = ready ? spot.where() : null;
    if (steps && steps.length) {
      spent = true;
      io.disconnect();
      const handle = play(spot, steps, (how) => {
        log.push({ name: spot.name, at: Math.round(performance.now()), how });
        if (running === handle) running = null;
      });
      running = handle;
      return;
    }
    timer = window.setTimeout(check, CHECK_MS);
  };
  const io = new IntersectionObserver(([e]) => {
    near = e.isIntersecting;
    if (near && !timer) timer = window.setTimeout(check, CHECK_MS);
  });
  io.observe(spot.el);
  return () => {
    spent = true;
    io.disconnect();
    clearTimeout(timer);
  };
}

/** what a ghost never puts its point on: a control, words, and (unless the spot is one) a photograph */
export const CONTROLS = 'a, button, summary, input, select, textarea, label, dialog, [role="slider"]';
export const WORDS = 'p, h1, h2, h3, h4, li, figcaption, blockquote';
export const PHOTOS = 'img, picture, video, figure, [data-photo]';
/** Is the page at this window point clear of everything in `block`? */
export function openAt(x: number, y: number, block = `${CONTROLS}, ${WORDS}, ${PHOTOS}`): boolean {
  if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false;
  const t = document.elementFromPoint(x, y);
  return !!t && !t.closest(block);
}
