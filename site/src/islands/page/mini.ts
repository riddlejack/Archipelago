// The explainer's live island (October 29, 2026): one island, small, in its own page (lab/islands-mini.astro), which
// the explainer's first card frames in an <iframe> (page/explainer.ts). Jack, reviewing the first cut's looped turn on October 28, asked for a 3D model with capped zoom that begins at one place high above and circles one point of the model evenly, the way a drone orbits, seen from a bit higher up: one circle, then a short move closer that holds, no loop (docs/ideation/2026-10-28-site-review-popup-and-water.verbatim.md).
//
// Its own page, so its own engine: the engine keeps one renderer and one island a page (types.ts, MOUNTING), and the
// islands page's island stays mounted under the dialog (paused while this one draws: explainer.ts). The frame is
// the card's clip box, so the engine's canvas, fixed to its window, is the card's size.
//
// THE FLIGHT. From the island's own opening heading, LIFT degrees over its elevation, about a fixed point (the slab's
// centre), at the distance that keeps the whole island in the window through the whole turn (fitted): one turn at an
// even rate (eased in and out over EASE_S), then in to IN of the distance over IN_S, and held there. Nothing else moves the eye: the island's camera is
// locked, so its hand (the drag that turns about the eye, W A S D, the wheel that flies through anything) never
// reaches it, and the eye is set by setView each frame. The clock is requestAnimationFrame's, so a stepped recorder
// (tools/film/explainer/mini.mjs) films this same flight for the cards' poster and for where the live island is not.
//
// THE HAND. A drag turns the island about the same point (the heading free, the elevation between EL_MIN and EL_MAX);
// the wheel, a trackpad's pinch and two fingers bring it nearer or farther, between NEAR and FAR of the opening's
// distance. Both follow the hand by one short exponential (TAU). The first touch ends the flight for good.
//
// THE COST. The tier is held (`?tier`, chosen by the explainer from the pixel ratio: at most 1.5 device pixels a CSS
// pixel), so the governor never climbs or boosts; the window is the card's (about 720 x 450 CSS px at most). Freed with
// the frame when the dialog closes.
//
// THE HAND-OVER FROM THE FILM (Jack, October 29: the model was slow to start). The island takes about 3.5 s from the frame's making to its first frame on his Mac, most of it the
// reveal's compile on the page's own thread (a frame of the same site shares it), so it cannot be made earlier without
// stalling the islands page's island. The card plays this same flight's film from the first instant meanwhile
// (explainer.ts); once the island has drawn (unseen: the frame is see-through until told), the explainer says where the
// film is ('sync': the flight's second and the island's own clock at that frame of the film, as recorded), the flight
// and the island's clock are set there, and two frames later this page says 'synced'; the frame then comes up over the
// film, which stops under it.
//
// Messages, both ways, as { xp: <type> }: to the explainer 'up' (the first frame is drawn), 'synced' (a frame at the
// film's place is drawn), 'ended' (the flight is done), 'hand' (the hand has it), 'key' (Escape and the arrows, which
// are the dialog's), 'fail'; from it 'sync' (t, clock), 'replay', 'pause', 'resume'. Checks and the recorder:
// window.__mini { state(), bench(n), replay() }.
import { LOAD } from './load';
import { ORDER, type IslandId } from './words';
import type { IslandHandle } from '../types';
import { Box3 } from 'three/webgpu';

/** One turn, s. */
const TURN_S = 32;
/** The turn's rate eases in and out over this long, s. */
const EASE_S = 3;
/** Degrees over the island's opening elevation. */
const LIFT = 14;
/** The move in after the turn: to this share of the distance, over this long (s), beginning as the turn slows. */
const IN = 0.8;
const IN_S = 4;
/** The hand's limits: the elevation (degrees) and the distance (shares of the opening's). */
const EL_MIN = 18;
const EL_MAX = 72;
const NEAR = 0.58;
const FAR = 1.12;
/** Degrees a CSS px of drag; the wheel's scale. */
const DRAG = 0.28;
const WHEEL = 0.0016;
/** The view follows the hand by this time constant, s. */
const TAU = 0.08;

interface View {
  az: number;
  el: number;
  dist: number;
}

/** The distance at which the whole island (its slab, from its base to the top of what stands on it) stays inside the
 *  window, MARGIN in from each edge, at every heading of a turn at this elevation about this point. A long slab turned
 *  end on stands tall in a wide window: the island's own first view is fitted at its opening's elevation alone. */
const MARGIN = 0.06;
function fitted(h: IslandHandle, c: [number, number, number], el: number): number {
  const { width: w, depth: d, baseY } = h.ctx.slab;
  const box = new Box3().setFromObject(h.ctx.scene);
  const top = Number.isFinite(box.max.y) ? Math.min(box.max.y, h.ctx.slab.maxY + Math.max(w, d)) : h.ctx.slab.maxY;
  const cam = h.ctx.camera;
  const ty = Math.tan(((cam.fov ?? 32) * Math.PI) / 360);
  const tx = ty * (innerWidth / Math.max(1, innerHeight));
  const corners: number[][] = [];
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) for (const y of [baseY, top]) corners.push([x - c[0], y - c[1], z - c[2]]);
  const ce = Math.cos((el * Math.PI) / 180), se = Math.sin((el * Math.PI) / 180);
  /** the largest share of the half-window any corner reaches from this distance, over the turn */
  const reach = (dist: number): number => {
    let worst = 0;
    for (let a = 0; a < 360; a += 3) {
      const sa = Math.sin((a * Math.PI) / 180), ca = Math.cos((a * Math.PI) / 180);
      // the eye at dist from the point, looking at it: forward f, right r, up u
      const f = [-ce * sa, -se, -ce * ca], r = [ca, 0, -sa], u = [-se * sa, ce, -se * ca];
      for (const p of corners) {
        const q = [p[0] - dist * ce * sa, p[1] - dist * se, p[2] - dist * ce * ca];
        const z = q[0] * f[0] + q[1] * f[1] + q[2] * f[2];
        if (z <= 1) return Infinity;
        worst = Math.max(worst, Math.abs(q[0] * r[0] + q[2] * r[2]) / (z * tx), Math.abs(q[0] * u[0] + q[1] * u[1] + q[2] * u[2]) / (z * ty));
      }
    }
    return worst;
  };
  let lo = 1, hi = 100 * Math.max(w, d);
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (reach(m) > 1 - MARGIN) lo = m;
    else hi = m;
  }
  return hi;
}

const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** The turn's share at u (0..1 of TURN_S): an even rate, eased in and out over e of it (the rate a smoothstep up and
 *  down, integrated). */
function turned(u: number, e: number): number {
  const v = 1 / (1 - e);
  const ramp = (x: number): number => {
    const y = Math.min(1, Math.max(0, x / e));
    return v * e * (y * y * y - (y * y * y * y) / 2);
  };
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  if (u < e) return ramp(u);
  if (u > 1 - e) return 1 - ramp(1 - u);
  return (v * e) / 2 + v * (u - e);
}

export async function startMini(): Promise<void> {
  const host = document.getElementById('island');
  const hand = document.getElementById('hand');
  const q = new URLSearchParams(location.search);
  const asked = q.get('island') as IslandId | null;
  const id: IslandId = asked && (ORDER as readonly string[]).includes(asked) ? asked : 'holy-cities';
  const framed = window.parent !== window;
  const say = (type: string, more: Record<string, unknown> = {}): void => {
    if (framed) window.parent.postMessage({ xp: type, ...more }, location.origin);
  };
  if (!host || !hand) return;

  let h: IslandHandle;
  try {
    const [{ mountIsland }, woken] = await Promise.all([import('../index'), LOAD[id](q)]);
    // no spawn turn: the flight below is the only thing that moves the eye
    woken.def.camera = { ...woken.def.camera, driftPeriod: 0 };
    h = await mountIsland(host, woken.def);
  } catch (e) {
    console.error(e);
    say('fail');
    return;
  }
  const rig = h.ctx.rig;
  rig.locked = true;
  const v0 = rig.view();
  // the fixed point: the slab's centre, at the height of the island's own opening's point
  const centre: [number, number, number] = [0, v0.centre[1], 0];
  const el0 = Math.min(EL_MAX, v0.el + LIFT);
  const open: View = { az: v0.az, el: el0, dist: fitted(h, centre, el0) };
  const still = q.get('still') === '1';

  // ---- the flight
  const e = EASE_S / TURN_S;
  const inFrom = TURN_S * (1 - e);
  const flightS = Math.max(TURN_S, inFrom + IN_S);
  const flown = (t: number): View => ({
    az: open.az + 360 * turned(t / TURN_S, e),
    el: open.el,
    dist: open.dist * (1 + (IN - 1) * smooth((t - inFrom) / IN_S)),
  });
  let mode: 'flight' | 'held' | 'hand' = still ? 'held' : 'flight';
  let t0: number | null = null; // the flight's start, a frame's timestamp
  let t = 0;
  let paused = false;
  let ended = still;
  let shown: View = still ? { ...open } : flown(0);
  let goal: View = { ...shown };
  const put = (v: View): void => h.setView({ az: v.az, el: v.el, dist: v.dist, centre });
  put(shown);
  // the engine fades its canvas in by itself; here the frame carries the fade (explainer.ts), so the canvas is simply
  // there, and the frame is told once a frame of this view has been drawn
  const canvas = host.querySelector('canvas');
  if (canvas) {
    canvas.style.transition = 'none';
    canvas.style.opacity = '1';
  }
  requestAnimationFrame(() => requestAnimationFrame(() => say('up')));
  if (still) say('ended');

  let last: number | null = null;
  const frame = (now: number): void => {
    requestAnimationFrame(frame);
    const dt = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
    last = now;
    if (paused) return;
    if (mode === 'flight') {
      if (t0 === null) t0 = now;
      t = (now - t0) / 1000;
      shown = flown(Math.min(t, flightS));
      goal = { ...shown };
      put(shown);
      if (t >= flightS) {
        mode = 'held';
        if (!ended) {
          ended = true;
          say('ended');
        }
      }
      return;
    }
    if (mode === 'hand') {
      const k = dt > 0 ? 1 - Math.exp(-dt / TAU) : 0;
      const d = Math.abs(goal.az - shown.az) + Math.abs(goal.el - shown.el) + Math.abs(goal.dist - shown.dist) / open.dist;
      if (d < 1e-4) return;
      shown = { az: shown.az + (goal.az - shown.az) * k, el: shown.el + (goal.el - shown.el) * k, dist: shown.dist + (goal.dist - shown.dist) * k };
      put(shown);
    }
  };
  requestAnimationFrame(frame);

  // ---- the hand
  const take = (): void => {
    if (mode === 'hand') return;
    mode = 'hand';
    goal = { ...shown };
    say('hand');
  };
  const clampEl = (el: number): number => Math.min(EL_MAX, Math.max(EL_MIN, el));
  const clampDist = (d: number): number => Math.min(open.dist * FAR, Math.max(open.dist * NEAR, d));
  const pointers = new Map<number, { x: number; y: number }>();
  let span = 0;
  let spanDist = 0;
  const spread = (): number => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  hand.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    take();
    hand.setPointerCapture(ev.pointerId);
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pointers.size === 2) {
      span = spread();
      spanDist = goal.dist;
    }
  });
  hand.addEventListener('pointermove', (ev) => {
    const p = pointers.get(ev.pointerId);
    if (!p) return;
    const dx = ev.clientX - p.x;
    const dy = ev.clientY - p.y;
    p.x = ev.clientX;
    p.y = ev.clientY;
    if (pointers.size === 1) {
      // the island turns with the hand: a drag right brings its left side round toward the eye
      goal.az -= dx * DRAG;
      goal.el = clampEl(goal.el + dy * DRAG * 0.8);
    } else if (pointers.size === 2 && span > 0) {
      const s = spread();
      if (s > 0) goal.dist = clampDist((spanDist * span) / s);
    }
  });
  const up = (ev: PointerEvent): void => {
    pointers.delete(ev.pointerId);
    if (pointers.size < 2) span = 0;
  };
  hand.addEventListener('pointerup', up);
  hand.addEventListener('pointercancel', up);
  hand.addEventListener(
    'wheel',
    (ev) => {
      ev.preventDefault();
      take();
      const px = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaMode === 2 ? ev.deltaY * 400 : ev.deltaY;
      goal.dist = clampDist(goal.dist * Math.exp(px * WHEEL * (ev.ctrlKey ? 4 : 1)));
    },
    { passive: false },
  );
  // the dialog's keys, from inside this frame (a click here gives this page the focus)
  window.addEventListener('keydown', (ev) => {
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if (ev.key === 'Escape' || ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
      ev.preventDefault();
      say('key', { key: ev.key });
    }
  });

  // ---- the explainer's word
  /** The flight set at its second t (the film's place), the island's clock at the film's: then said, once drawn. */
  const sync = (at: number, clock: number | null): void => {
    if (!still && mode !== 'hand') {
      mode = at >= flightS ? 'held' : 'flight';
      t = Math.min(Math.max(0, at), flightS);
      t0 = performance.now() - t * 1000;
      ended = mode === 'held';
      shown = flown(t);
      goal = { ...shown };
      put(shown);
    }
    if (clock !== null && Number.isFinite(clock)) h.setClock(clock);
    requestAnimationFrame(() => requestAnimationFrame(() => say('synced')));
  };
  const replay = (): void => {
    mode = still ? 'held' : 'flight';
    t0 = null;
    t = 0;
    ended = still;
    shown = still ? { ...open } : flown(0);
    goal = { ...shown };
    put(shown);
    if (still) say('ended');
  };
  window.addEventListener('message', (ev) => {
    if (ev.origin !== location.origin || ev.source !== window.parent) return;
    const data = ev.data as { xp?: string; t?: number; clock?: number | null } | null;
    const type = data?.xp;
    if (type === 'sync') sync(Number(data?.t) || 0, typeof data?.clock === 'number' ? data.clock : null);
    else if (type === 'replay') replay();
    else if (type === 'pause' && !paused) {
      paused = true;
      h.pause();
    } else if (type === 'resume' && paused) {
      paused = false;
      // the flight takes up where it was left
      if (mode === 'flight' && t0 !== null && last !== null) t0 = performance.now() - t * 1000;
      last = null;
      h.resume();
    }
  });

  (window as unknown as { __mini?: unknown }).__mini = {
    state: () => ({ id, mode, t, ended, paused, shown, open, centre, flightS, clock: h.clock(), eye: rig.view(), tier: h.governor.settled().tier }),
    bench: (n = 120) => h.bench(n),
    replay,
  };
}
