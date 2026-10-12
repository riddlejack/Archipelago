// The Wyoming room's opening tilt, a spike (October 9, 2026). Lab page: wyoming-room-tilt.astro.
//
// His river bend photograph covers the window; under it the bend island mounts at his pose (BEND_POSE), its camera
// locked. The first scroll intent (wheel, key, touch, or a scroll that got through) dissolves the photograph to the
// live scene and plays ONE move on a clock: the eye rises, the view tips down, the roll levels and the lens narrows,
// all from one eased number s (0 his pose, 1 the end pose). The page is held at its top for the move's length and
// let go when it ends. Scrolling back to the top plays the same clock backwards and the photograph returns.
//
// THE HOLD is the High places lake stack's (photography/high-places/_lake.ts): a non-passive wheel listener that
// cancels what it can and puts the page back where it cannot, here at scrollY 0 where nothing shows it. Added to it:
// the scroll keys, touch moves, and a scroll listener for whatever else moves the page (a fling's uncancellable tail,
// the scrollbar). A push during the move does nothing and is not remembered. A timer ends a move whose frames stopped.
//
// Switches (the island's own pass through: ?tier=0, ?t=, ...):
//   ?pitch=60     the end pose's pitch below the horizon, degrees
//   ?ppm=80       CSS px per metre across the view at the window's middle, at the end pose
//   ?lens=12      the end pose's vertical field of view, degrees
//   ?west=10      the point looked at: metres west of the water's edge under the bluff, along his heading
//   ?te=&tn=      or that point outright, east and north of the ranch gate
//   ?secs=2       the move's length; ?dissolve=400 the photograph's, ms; ?lead=200 ms of dissolve before the move
//   ?lensfrom=0.2 the part of s after which the lens begins to narrow
//   ?tilt=scrub   the same path tied to the first screen of scroll, no clock and no hold
//   ?warm=0       leave out the unseen pass along the path before the first move is allowed
//   ?s=0.5        stand at s with the photograph off (for looking); window.__tilt.at(s) the same by hand

import { mountIsland } from '../../islands/index';
import makeDef, { setPoses, setSheetsBase } from '../../islands/wyoming/def';
import { BEND_POSE } from '../../islands/wyoming/bend';
import { axes } from '../../islands/wyoming/views';

const RAD = Math.PI / 180;
type V3 = [number, number, number];
type State = 'loading' | 'cover' | 'down' | 'end' | 'up' | 'free';

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
/** no speed and no acceleration at either end */
const ease = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const smooth = (t: number): number => t * t * (3 - 2 * t);

export async function startTilt(): Promise<void> {
  const q = new URLSearchParams(location.search);
  const num = (k: string, d: number): number => {
    const v = q.get(k);
    return v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d;
  };
  const scrub = q.get('tilt') === 'scrub';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const SECS = num('secs', 2);
  const DISSOLVE = num('dissolve', 400) / 1000;
  const LEAD = num('lead', 200) / 1000;
  const TOTAL = LEAD + SECS;
  const PITCH = num('pitch', 60);
  const PPM = num('ppm', 80);
  const LENS = num('lens', 12);
  const LENS_FROM = clamp01(num('lensfrom', 0.2));

  const host = document.getElementById('island') as HTMLElement;
  const cover = document.getElementById('cover') as HTMLImageElement;
  history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);

  let state: State = scrub ? 'free' : 'loading';
  let pending = false;
  let t0 = 0;
  let s = 0;
  let manual: number | null = q.has('s') ? clamp01(num('s', 0)) : null;
  let plays = 0;
  let warmAt: number | null = null;
  let watchdog = 0;
  const log: { t: number; what: string }[] = [];
  const note = (what: string): void => void log.push({ t: Math.round(performance.now()), what });

  // ---- the hold -------------------------------------------------------------------------------------------------
  const held = (): boolean => state === 'loading' || state === 'cover' || state === 'down' || state === 'up';
  let begin: () => void = () => void (pending = true);
  let back: () => void = () => {};
  let lastY = 0;
  window.addEventListener(
    'wheel',
    (e) => {
      if (state === 'free' || e.ctrlKey) return;
      if (state === 'end') {
        if (e.deltaY < 0 && window.scrollY <= 0) {
          if (e.cancelable) e.preventDefault();
          back();
        }
        return;
      }
      // (Chrome lets a wheel event be cancelled only if the first of its gesture was: where it cannot be, the scroll
      // listener puts the page back, at the top, where that cannot be seen)
      if (e.cancelable) e.preventDefault();
      if ((state === 'cover' || state === 'loading') && e.deltaY > 0) begin();
    },
    { passive: false },
  );
  window.addEventListener(
    'scroll',
    () => {
      const y = window.scrollY;
      if (held()) {
        if (y !== 0) {
          window.scrollTo(0, 0);
          if (state === 'cover' || state === 'loading') begin();
        }
      } else if (state === 'end' && y <= 0 && lastY > 0) back();
      lastY = held() ? 0 : y;
    },
    { passive: true },
  );
  const DOWN_KEYS = new Set(['ArrowDown', 'PageDown', 'End']);
  const UP_KEYS = new Set(['ArrowUp', 'PageUp', 'Home']);
  window.addEventListener('keydown', (e) => {
    if (state === 'free' || e.metaKey || e.ctrlKey || e.altKey) return;
    const down = DOWN_KEYS.has(e.code) || (e.code === 'Space' && !e.shiftKey);
    const up = UP_KEYS.has(e.code) || (e.code === 'Space' && e.shiftKey);
    if (!down && !up) return;
    if (state === 'end') {
      if (up && window.scrollY <= 0) {
        e.preventDefault();
        back();
      }
      return;
    }
    e.preventDefault();
    if (down && (state === 'cover' || state === 'loading')) begin();
  });
  let touchY = 0;
  window.addEventListener('touchstart', (e) => void (touchY = e.touches[0]?.clientY ?? 0), { passive: true });
  window.addEventListener(
    'touchmove',
    (e) => {
      if (state === 'free') return;
      const dy = (e.touches[0]?.clientY ?? touchY) - touchY;
      if (state === 'end') {
        if (dy > 8 && window.scrollY <= 0) {
          if (e.cancelable) e.preventDefault();
          back();
        }
        return;
      }
      if (e.cancelable) e.preventDefault();
      if (dy < -8 && (state === 'cover' || state === 'loading')) begin();
    },
    { passive: false },
  );

  // ---- the island at his pose -------------------------------------------------------------------------------------
  const poses = Object.values(import.meta.glob('../../islands/wyoming/data/poses.json', { eager: true, import: 'default' }))[0];
  if (poses) setPoses(poses);
  setSheetsBase(`${import.meta.env.BASE_URL.replace(/\/$/, '')}/_islands/wyoming/`);
  const search = new URLSearchParams(location.search);
  if (!search.has('view')) search.set('view', 'bend');
  const searchText = `?${search.toString()}`;
  let handle: Awaited<ReturnType<typeof mountIsland>>;
  try {
    handle = await mountIsland(host, makeDef(searchText), { search: searchText });
  } catch (e) {
    // no island: the photograph is the page's first screen and the page scrolls
    state = 'free';
    cover.style.position = 'absolute';
    throw e;
  }
  const ctx = handle.ctx;
  ctx.rig.locked = true;
  note('revealed');

  // his pose in the island's world (x = north - n0, y = up, z = east - e0), from the descent the island solved
  const d = ctx.def.descent as { position: V3; target: V3; roll?: number };
  const eye0: V3 = [BEND_POSE.east, BEND_POSE.north, d.position[1]];
  const e0 = BEND_POSE.east - d.position[2];
  const n0 = BEND_POSE.north - d.position[0];
  const world = (p: V3): V3 => [p[1] - n0, p[2], p[0] - e0];
  const groundAt = (e: number, n: number): number => ctx.heightAt(n - n0, e - e0);
  // the photograph covers the window: its focal length in CSS px at this window
  const focal0 = (): number => BEND_POSE.focalPx * Math.max(window.innerWidth / BEND_POSE.width, window.innerHeight / BEND_POSE.height);
  const focal1 = (): number => window.innerHeight / 2 / Math.tan((LENS * RAD) / 2);

  // the point looked at in the end: the river just west of the bluff, along his heading
  const h = BEND_POSE.heading * RAD;
  const water = eye0[2] - 13.68; // bend.json pose.eye_over_water_m
  let look: V3;
  {
    let edge = 60;
    for (let m = 2; m <= 300; m += 1) {
      if (groundAt(eye0[0] + Math.sin(h) * m, eye0[1] + Math.cos(h) * m) <= water + 0.15) {
        edge = m;
        break;
      }
    }
    const m = edge + num('west', 10);
    const e = num('te', eye0[0] + Math.sin(h) * m);
    const n = num('tn', eye0[1] + Math.cos(h) * m);
    look = [e, n, Math.max(water, groundAt(e, n))];
    note(`water's edge ${edge} m along his heading; looking at ${e.toFixed(1)}, ${n.toFixed(1)}, ${look[2].toFixed(2)}`);
  }
  const eyeEnd = (): V3 => {
    const f = axes(BEND_POSE.heading, -PITCH, 0).fwd;
    const dist = focal1() / PPM;
    return [look[0] - f[0] * dist, look[1] - f[1] * dist, look[2] - f[2] * dist];
  };

  /** The camera at s: real eye (east, north, up), pitch, roll, vertical fov; and as the island's world wants it. */
  const poseAt = (v: number): { eye: V3; pitch: number; roll: number; fov: number; position: V3; target: V3 } => {
    const e1 = eyeEnd();
    const eye: V3 = [eye0[0] + (e1[0] - eye0[0]) * v, eye0[1] + (e1[1] - eye0[1]) * v, eye0[2] + (e1[2] - eye0[2]) * v];
    const pitch = BEND_POSE.pitch + (-PITCH - BEND_POSE.pitch) * v;
    const roll = BEND_POSE.roll * (1 - v);
    const g = LENS_FROM >= 1 ? (v >= 1 ? 1 : 0) : smooth(clamp01((v - LENS_FROM) / (1 - LENS_FROM)));
    const f0 = focal0();
    const focal = f0 * Math.pow(focal1() / f0, g);
    const fov = (2 * Math.atan(window.innerHeight / 2 / focal)) / RAD;
    const f = axes(BEND_POSE.heading, pitch, 0).fwd;
    return { eye, pitch, roll, fov, position: world(eye), target: world([eye[0] + f[0] * 1000, eye[1] + f[1] * 1000, eye[2] + f[2] * 1000]) };
  };
  const place = (v: number): void => {
    const p = poseAt(v);
    ctx.rig.setFree(p.position, p.target, p.fov, p.roll);
  };
  const show = (opacity: number): void => {
    cover.style.opacity = opacity >= 1 ? '' : String(opacity);
    cover.style.visibility = opacity <= 0 ? 'hidden' : '';
  };

  // ---- the clock ---------------------------------------------------------------------------------------------------
  const finish = (to: 'end' | 'cover'): void => {
    window.clearTimeout(watchdog);
    state = to;
    s = to === 'end' ? 1 : 0;
    place(s);
    show(to === 'end' ? 0 : 1);
    lastY = 0;
    note(to === 'end' ? 'down: done, page free' : 'up: done, the photograph back');
  };
  const step = (): void => {
    if (warmAt !== null) {
      place(warmAt);
      return;
    }
    if (manual !== null) {
      place(manual);
      show(0);
      return;
    }
    if (scrub) {
      const p = clamp01(window.scrollY / Math.max(1, window.innerHeight));
      s = p;
      place(s);
      show(1 - clamp01(p / 0.1));
      return;
    }
    if (state !== 'down' && state !== 'up') return;
    const u = (performance.now() - t0) / 1000;
    // the way up is the way down run backwards on the same clock
    const v = state === 'down' ? u : TOTAL - u;
    if (u >= TOTAL) {
      finish(state === 'down' ? 'end' : 'cover');
      return;
    }
    s = ease(clamp01((v - LEAD) / SECS));
    place(s);
    show(1 - clamp01(v / DISSOLVE));
  };
  ctx.onFrame(step);
  window.addEventListener('resize', () => {
    place(manual ?? s);
    ctx.requestFrame();
  });
  const play = (dir: 'down' | 'up'): void => {
    if (reduce.matches) {
      // no move: a cut under the photograph
      note(`${dir}: reduced motion, a cut`);
      finish(dir === 'down' ? 'end' : 'cover');
      ctx.requestFrame();
      return;
    }
    state = dir;
    t0 = performance.now();
    plays += 1;
    note(`${dir}: begins`);
    window.clearTimeout(watchdog);
    watchdog = window.setTimeout(() => {
      if (state === dir) finish(dir === 'down' ? 'end' : 'cover');
    }, TOTAL * 1000 + 600);
  };
  begin = () => {
    if (state === 'cover') play('down');
    else if (state === 'loading') pending = true;
  };
  back = () => {
    if (state === 'end') play('up');
  };

  // ---- the path once, unseen under the photograph: what the island makes or selects on sight is made there -----------
  place(0);
  if (!scrub && manual === null && num('warm', 1) !== 0 && !reduce.matches) {
    const frames = (n: number): Promise<void> =>
      new Promise((res) => {
        let left = n;
        const off = ctx.onFrame(() => {
          if (--left <= 0) {
            off();
            res();
          }
        });
        // (a hidden tab draws nothing: do not wait on it)
        window.setTimeout(() => (off(), res()), n * 50 + 400);
      });
    for (const v of [1, 0.75, 0.5, 0.25, 0]) {
      warmAt = v;
      await frames(v === 0 ? 24 : 14);
    }
    warmAt = null;
    place(0);
    note('warmed');
  }
  if (state === 'loading') {
    state = 'cover';
    if (pending) play('down');
  }

  (window as unknown as { __tilt?: unknown }).__tilt = {
    get state() {
      return state;
    },
    get s() {
      return s;
    },
    get plays() {
      return plays;
    },
    log,
    poseAt,
    look,
    eye0,
    at: (v: number | null) => {
      manual = v === null ? null : clamp01(v);
      if (v === null) show(state === 'end' ? 0 : 1);
      ctx.requestFrame();
    },
    handle,
  };
}
