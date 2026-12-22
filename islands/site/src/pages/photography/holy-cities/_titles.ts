// The room's titles: one mechanism for all eight (_HolyCities.astro `[data-hc-title]`), so a title is seen however
// fast the page is moved.
//
// A title stands in its scene's track and is pinned to the window there (position: sticky, the page's own doing). Its
// scene says, as the page moves, how much of it the page shows (say: 0 to 1 for a stretch of the track, as before
// October 4). This file adds time: once a title has been asked for whole, it stays whole for HOLD_MS of wall-clock
// time, counted from the frame it could first be read, even if the page has been flung on, for as long as it is
// still pinned in its own track (the scene behind it is then still its own, and no photograph has come under it);
// then it fades. Moved slowly it is on screen for longer than that anyway and goes as the page says. Coming from
// below it is the same: asked for whole where its stretch is, held as long as it stays pinned at or below that.
//
// Never two at once: a title being asked for puts out any other. Nothing is queued: a title that was never asked for
// (its stretch was not on the way, or the page jumped past it) does not show.
//
// Under prefers-reduced-motion nothing is held and nothing is timed: a title shows as the page says.
//
// Debug: ?titles=hold holds every title for as long as it stays pinned (for looking at a title against the rest of
// its track); ?titles=ride turns the hold off.

/**
 * A phone's window (under 960 px wide: the rail is not pinned). There each scene shows its still, with at most a
 * light motion of its own (a flame's flicker, dust), and what answers only a pointer is not offered.
 */
export const lite = (): boolean => typeof window !== 'undefined' && 'matchMedia' in window && window.matchMedia('(max-width: 959px)').matches;

/** How long a title stays readable once it could be read, ms. */
export const HOLD_MS = 1700;
/** The opacity it counts as readable at. */
const READABLE = 0.95;
/** The hold coming in (a title flung past before the page had shown it whole) and going out, ms. */
const HOLD_IN = 160;
const HOLD_OUT = 240;
const HOLD_CUT = 80;
/** An on-or-off title asked for while the page is moving faster than FAST px a second comes in over this many ms. */
const QUICK_IN = 100;
const FAST = 2500;

export interface AnnounceOptions {
  /** A title that is on or off (not faded by the page) comes and goes over this many ms. */
  ramp?: number;
  /** The page offset (scrollY, px) past which the scene no longer suits the words, if that is before the title leaves its track. */
  until?: () => number;
}
export interface Announced {
  /** From the scene, as the page moves: how much of the title the page shows now, 0 to 1. */
  say(k: number): void;
  /** How much of it is on screen now, 0 to 1 (a scene that keeps its drawing clear of the words reads this). */
  shown(): number;
  /** The scroll range it has been held in, for debugging. */
  state(): Record<string, unknown>;
}

interface Title {
  el: HTMLElement;
  o: AnnounceOptions;
  /** what the page says, and that eased in time where the title is on or off */
  ride: number;
  rideShown: number;
  /** asked for whole, and not yet let go */
  latched: boolean;
  /** asked for while the page was being flung */
  quick: boolean;
  /** let go by the page while it was being flung: it goes at once (the hold keeps it if it is still in its place) */
  cut: boolean;
  /** asked for whole at the last step */
  was: boolean;
  /** when it could first be read in this showing (0: not yet) */
  readAt: number;
  hold: number;
  /** the highest place in the page it has been asked for whole at (scrollY), and where it leaves its track */
  lo: number;
  to: number;
  a: number;
  written: string;
}

const ease = (x: number) => x * x * (3 - 2 * x);
const titles: Title[] = [];
let raf = 0;
let last = 0;
let dirty = true;
let wired = false;
let seenAt = 0;
let seenY = 0;
let speed = 0;
const mode = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('titles') : null;
const reduced = typeof window !== 'undefined' && 'matchMedia' in window ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
const holdMs = mode === 'hold' ? Infinity : HOLD_MS;
const timed = () => mode !== 'ride' && !(reduced?.matches ?? false);

/** Where each title leaves its track: the page offset at which its pinned box meets the track's foot. Read when the page's boxes move, never in a frame that has not been told so. */
function read() {
  dirty = false;
  const y = window.scrollY;
  for (const t of titles) {
    const p = t.el.parentElement;
    if (!p) continue;
    const cs = getComputedStyle(t.el);
    const top = parseFloat(cs.top) || 0;
    const foot = p.getBoundingClientRect().bottom + y - (parseFloat(getComputedStyle(p).paddingBottom) || 0);
    // (pinned until its box meets the track's foot; then it goes up and out of the window with the foot, ahead of
    // whatever comes after the track, and is let go once it is out)
    t.to = foot - (parseFloat(cs.marginBottom) || 0);
  }
}

function write(t: Title) {
  const str = t.a >= 0.999 ? '1' : t.a <= 0.002 ? '0' : t.a.toFixed(3);
  if (str === t.written) return;
  t.written = str;
  t.el.style.setProperty('--pt-k', str);
  t.el.style.visibility = str === '0' ? 'hidden' : 'visible';
  t.el.toggleAttribute('data-live', str !== '0');
}

function step(now: number) {
  raf = 0;
  const dt = last ? Math.min(100, now - last) : 16;
  last = now;
  if (dirty) read();
  const y = window.scrollY;
  const time = timed();
  let busy = false;
  // a title the page asks for puts out any other
  const asked = titles.find((t) => t.ride > 0);
  for (const t of titles) {
    // the page's own say, eased in time where it is on or off
    if (t.o.ramp && time) {
      const d = dt / (t.ride > t.rideShown ? (t.quick ? QUICK_IN : t.o.ramp) : t.cut ? HOLD_CUT : t.o.ramp);
      t.rideShown = t.ride > t.rideShown ? Math.min(t.ride, t.rideShown + d) : Math.max(t.ride, t.rideShown - d);
    } else t.rideShown = t.ride;
    const ride = t.o.ramp ? ease(t.rideShown) : t.rideShown;

    const whole = t.ride >= READABLE;
    if (!time || (asked && asked !== t)) {
      t.latched = false;
      t.hold = time ? 0 : Math.max(0, t.hold - dt / HOLD_OUT);
    } else {
      if (whole) {
        if (!t.latched) { t.latched = true; t.readAt = 0; }
        t.lo = Math.min(t.lo, y);
      }
      const until = Math.min(t.to, t.o.until ? t.o.until() : Infinity);
      const placed = y >= t.lo - 2 && y <= until;
      const want = t.latched && placed && (t.readAt === 0 || now < t.readAt + holdMs);
      if (whole) t.hold = 0;
      else {
        // the page has moved on: the hold takes over from where the title stands, or lets it go as the page says
        if (t.was) t.hold = want ? t.a : 0;
        if (!want) t.latched = false;
        // (its time up, it fades; carried out of its place by the page, it goes at once, before anything else is under it)
        t.hold = want ? Math.min(1, t.hold + dt / HOLD_IN) : Math.max(0, t.hold - dt / (placed ? HOLD_OUT : HOLD_CUT));
      }
    }
    t.was = whole;
    t.a = Math.max(ride, t.hold);
    if (t.latched && t.readAt === 0 && t.a >= READABLE) t.readAt = now;
    write(t);
    if (t.rideShown !== t.ride || (!whole && (t.hold > 0 || t.latched))) busy = true;
  }
  if (busy) raf = requestAnimationFrame(step);
  else last = 0;
}
const wake = () => {
  if (!raf) raf = requestAnimationFrame(step);
};

/** One title of the room. Its scene calls say() as the page moves; nothing else writes its opacity. */
export function announce(el: HTMLElement | null | undefined, o: AnnounceOptions = {}): Announced {
  if (!el) return { say() {}, shown: () => 0, state: () => ({}) };
  const t: Title = { el, o, ride: 0, rideShown: 0, latched: false, quick: false, cut: false, was: false, readAt: 0, hold: 0, lo: Infinity, to: Infinity, a: 0, written: '' };
  titles.push(t);
  write(t);
  if (!wired) {
    wired = true;
    const move = () => { dirty = true; for (const q of titles) q.lo = Infinity; wake(); };
    window.addEventListener('resize', move, { passive: true });
    window.addEventListener('load', move);
    const scroll = document.querySelector('.room[data-room="holy-cities"] .scroll');
    if (scroll && 'ResizeObserver' in window) new ResizeObserver(() => { dirty = true; wake(); }).observe(scroll);
    reduced?.addEventListener('change', wake);
  }
  return {
    say(k: number) {
      const v = k < 0 ? 0 : k > 1 ? 1 : k;
      const now = performance.now(), y = window.scrollY;
      // (every scene says on every scroll event: the page's speed is taken once per frame's worth of them)
      if (now - seenAt > 12) { speed = (Math.abs(y - seenY) / (now - seenAt)) * 1000; seenAt = now; seenY = y; }
      const fast = speed > FAST;
      if (v === t.ride) return;
      t.quick = v > 0 && fast;
      t.cut = v === 0 && fast;
      t.ride = v;
      // the page's own say is written at once where nothing is timed, so a title never lags the page
      if (!t.o.ramp && !raf && !t.latched && t.hold === 0 && v < READABLE && !titles.some((q) => q !== t && q.a > 0)) {
        t.rideShown = t.a = v;
        t.was = false;
        write(t);
        return;
      }
      wake();
    },
    shown: () => t.a,
    state: () => ({ ride: t.ride, a: t.a, hold: t.hold, latched: t.latched, lo: t.lo, to: t.to, readAt: t.readAt }),
  };
}
