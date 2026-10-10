// The islands' quality governor: one tier for the whole island, set from measured frame times, never from the
// user agent. A port of the rooms' governor (components/room/governor.ts): the same half-second windows, the
// same display period taken from medians, two slow windows to step down, six comfortable ones to step up, and
// never back to a tier that has failed twice. What is new here is the rate: the island is one moving picture,
// so before any quality is given up a fast display is locked to a clean half of its rate.
//
//   0  full: the backing store at device pixels (capped at 2 per CSS px), 4096 shadows, every animation frame
//      on a display faster than 60 Hz, when the display's rate cannot be held: still tier 0, but drawn on every
//      second animation frame (120 Hz -> a clean 60), never alternating. After a long comfortable spell the
//      full rate is tried once more; if that fails the lock stays for the session.
//      Then, still at tier 0 and full pixels, on an island whose antialias is MSAA and that asks for it
//      (`def.antialiasStep`), the antialias step (`postAA`): the four samples a pixel given up for one and a post
//      pass (renderer.ts, the antialias), before any pixel is. The tiers below keep it once it is taken; it is
//      given back last on the way up, after six comfortable windows at tier 0, like any other step.
//   1  render scale 0.75
//   2  render scale 0.5
//   3  render scale 0.375, 1024 shadows, at the rate in force: the lowest tier holds 60, so its savings are pixels,
//      never frames (it halved the rate until October 9; measured then at the closest views, ms a frame at device
//      pixel ratio 2, 1, 0.75: Wyoming 27.1, 10.0, 8.2; Abisko 15.7, 8.1, 6.6; Australia 16.3, 7.3, 5.7)
//   4  a still: no drift; drawn only while the pointer moves the camera (render scale 0.5)
//
// The loop calls tick() on every animation frame, saying whether it drew. Intervals between animation frames
// give the display's period (the typical interval of the fastest windows seen, two in a row, taken as a common
// refresh rate where it is within 6% of one; prime() gives it a head start from frames measured before the
// first draw). Intervals between drawn frames are judged against that period times the stride in force.
//
// A moment's load is not a slow machine (October 10, P2). The low flight over Australia drew most frames on time (the
// median 16.7 ms at 60 Hz, the GPU's median 11 ms) with bursts of late ones (7.5% over 25 ms), and the uneven test
// alone took it from tier 0 to 1 in a second and to 2 two seconds later, a quarter of the pixels for a picture whose
// median frame was on time. So the tests are now two. Heavy (most frames late: the median, or p75 with the mean)
// steps as before, after two windows. Uneven alone (one frame in twelve a period too long, the median on time) still
// locks a fast display to its half rate after two windows (the judder it was made for), but costs a tier only when
// it lasts UNEVEN_WINDOWS in a row (three seconds), and never more than one: below tier 1 only heavy windows step. A
// slow machine is still let down in a second, and one that judders for three seconds on end in a tier.
// ?steprule=old (lab): the rule before, uneven or heavy alike, two windows, any tier.
//
// For the page (types.ts, IslandHandle.governor): settled() is the tier once it has held four seconds of judged frames,
// and whether the governor is at its floor and still over budget there (a floor miss); onSettled(fn) tells it when
// either changes. A page that would put a still or a film in place of the island reads this, not the user agent.
//
// Debug: ?tier=2 holds a tier (and the rate as it stands, and the island's antialias); ?rate=60 forces the lock;
// ?governor logs each change.
// prefers-reduced-motion starts, and stays, at tier 4.

export const TIER_MAX = 4;
const WINDOW_MS = 500;
const UP_WINDOWS = 6;
/** Comfortable windows at tier 0 under the lock before the full rate is tried once more (20 s). */
const RETRY_WINDOWS = 40;
/** Windows after a mount in which nothing is judged: textures are still arriving, shaders compiling, and the
 *  display's own period is still being read (seen on his screen: a 120 Hz display read as 100 Hz for the first
 *  second, three quarters of its frames counted late, and the island locked to 60 before it had drawn its fifth
 *  frame). Three seconds. */
const WARM_WINDOWS = 6;
/** Uneven windows in a row (none heavy needed) before an uneven picture costs a tier (three seconds). */
const UNEVEN_WINDOWS = 6;
/** ms the tier must hold, judged, before the governor calls it settled (settled(), below). */
const SETTLED_MS = 4000;
/** Heavy windows in a row at tier 3 (the lowest tier that moves) that make a floor miss (five seconds). */
const FLOOR_WINDOWS = 10;
const REFRESH_HZ = [60, 72, 75, 90, 100, 120, 144, 165, 240];

export interface TierSpec {
  /** Backing-store scale on top of the device pixel ratio. */
  scale: number;
  /** Shadow map side in texels. */
  shadow: number;
  /** A still frame: nothing moves by itself. */
  still: boolean;
}

const TIERS: TierSpec[] = [
  { scale: 1, shadow: 4096, still: false },
  { scale: 0.75, shadow: 4096, still: false },
  { scale: 0.5, shadow: 4096, still: false },
  { scale: 0.375, shadow: 1024, still: false },
  { scale: 0.5, shadow: 1024, still: true },
];

/** A window's typical frame interval (ms) as a display period: a common refresh rate where it is near one. */
function displayPeriod(med: number): number {
  const hz = REFRESH_HZ.reduce((a, b) => (Math.abs(med * b - 1000) < Math.abs(med * a - 1000) ? b : a));
  return Math.abs(med * hz - 1000) < 60 ? 1000 / hz : Math.min(1000 / 60, Math.max(1000 / 240, med));
}

const median = (a: number[]): number => a.slice().sort((x, y) => x - y)[Math.floor(a.length * 0.5)];

export type RateLock = 'off' | 'on' | 'session' | 'forced';
export interface GovernorChange {
  at: number;
  tier: number;
  lock: RateLock;
  /** the antialias step taken (MSAA given up for a post pass) */
  postAA: boolean;
  why: string;
}
/** The fails map's key for the antialias step: a failure there sends the island to tier 1. */
const AA_RUNG = 0.5;
type Listener = (tier: number, g: IslandGovernor) => void;
/** What a page reads to choose on a measurement (types.ts, IslandHandle.governor). */
export interface SettledState {
  tier: number;
  /** the tier has held SETTLED_MS of judged frames without a step */
  settled: boolean;
  /** at the floor and still over budget: tier 3 heavy for FLOOR_WINDOWS windows, or tier 4 reached by stepping */
  floorMiss: boolean;
  /** ?tier or reduced motion holds the tier: nothing is measured */
  forced: boolean;
  /** performance.now() ms of the last change (tier, rate lock, antialias step), or of the governor's making */
  since: number;
}

export class IslandGovernor {
  tier = 0;
  /** The tier held by ?tier or by reduced motion, or null when the governor is free. */
  readonly forced: number | null;
  /** off: every animation frame; on: every second one; session: locked for good; forced: ?rate=60. */
  lock: RateLock = 'off';
  /** The display's frame period, ms. */
  period = 1000 / 60;
  changes: GovernorChange[] = [];
  /** The antialias step is taken: MSAA given up for a post pass (only where `aaStep` allows it). */
  postAA = false;
  /** Whether the island has the antialias step (its antialias is MSAA and no ?aa= holds it); the engine says. */
  aaStep = false;

  private log: boolean;
  private raw: number[] = [];
  private drawn: number[] = [];
  private sinceDraw = 0;
  private winStart = 0;
  private faster = 0;
  private settle = WARM_WINDOWS;
  private good = 0;
  private slowRun = 0;
  private heavyRun = 0;
  /** ?steprule=old: the rule before (any slow window, uneven or heavy, counts toward every step) */
  private oldRule: boolean;
  private retried = false;
  private fails = new Map<number, number>();
  private listeners = new Set<Listener>();
  private settledListeners = new Set<(s: SettledState) => void>();
  private floorRun = 0;
  private judgedMs = 0;
  private since = typeof performance !== 'undefined' ? performance.now() : 0;
  private settledKey = '';
  private onVisibility = (): void => this.reset();

  constructor(search = typeof location !== 'undefined' ? location.search : '') {
    const q = new URLSearchParams(search);
    const t = q.get('tier');
    const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.forced = t !== null && /^[0-4]$/.test(t) ? Number(t) : reduced ? TIER_MAX : null;
    if (this.forced !== null) this.tier = this.forced;
    if (q.get('rate') === '60') this.lock = 'forced';
    this.log = q.has('governor');
    this.oldRule = q.get('steprule') === 'old';
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibility);
  }

  dispose(): void {
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibility);
    this.listeners.clear();
    this.settledListeners.clear();
  }

  /** Called with the new tier whenever the tier or the rate lock changes. Returns the way to stop listening. */
  onChange(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** The settled tier and a sustained miss at the floor (SettledState; types.ts, IslandHandle.governor). */
  settled(): SettledState {
    const forced = this.forced !== null;
    const floorMiss = !forced && ((this.tier === TIER_MAX && this.changes.length > 0) || (this.tier === TIER_MAX - 1 && this.floorRun >= FLOOR_WINDOWS));
    return { tier: this.tier, settled: forced || this.judgedMs >= SETTLED_MS, floorMiss, forced, since: Math.round(this.since) };
  }

  /** fn(settled()) whenever its settled, tier or floorMiss changes. Returns the way to stop listening. */
  onSettled(fn: (s: SettledState) => void): () => void {
    this.settledListeners.add(fn);
    return () => this.settledListeners.delete(fn);
  }

  private tellSettled(): void {
    const st = this.settled();
    const key = `${st.tier} ${st.settled} ${st.floorMiss}`;
    if (key === this.settledKey) return;
    this.settledKey = key;
    if (this.log) console.info(`island governor: settled ${JSON.stringify(st)}`);
    for (const fn of this.settledListeners) fn(st);
  }

  /** What the present tier asks of the engine. */
  get spec(): TierSpec {
    return TIERS[this.tier];
  }

  /** The display's refresh rate as measured, Hz. */
  get displayHz(): number {
    return Math.round(1000 / this.period);
  }

  /** Whether the display is fast enough for a clean half rate (90 Hz and up). */
  private get canLock(): boolean {
    return this.period < (1000 / 90) * 1.06;
  }

  /** Animation frames per drawn frame: 1, or 2 under the lock (a fast display held to a clean half). */
  get stride(): number {
    return this.lock !== 'off' && this.canLock ? 2 : 1;
  }

  /** Forget the current window (a hidden page, a pause, a resize). */
  reset(): void {
    // a second's grace after a hidden page, a pause or a resize
    this.settle = Math.max(this.settle, 2);
    this.raw.length = 0;
    this.drawn.length = 0;
    this.sinceDraw = 0;
    this.winStart = 0;
  }

  /** A head start for the display period: intervals between animation frames measured while nothing was drawn. */
  prime(intervals: number[]): void {
    const ok = intervals.filter((d) => d > 0 && d < 250);
    if (ok.length < 6) return;
    const seen = displayPeriod(median(ok));
    if (seen < this.period * 0.94) this.setPeriod(seen);
  }

  private setPeriod(p: number): void {
    if (p === this.period) return;
    this.period = p;
    if (this.log) console.info(`island governor: display ${this.displayHz} Hz`);
  }

  /** One animation frame: `dt` ms since the last one, at time `now` (ms); `drew` says whether a frame was drawn. */
  tick(dt: number, now: number, drew: boolean): void {
    if (dt <= 0 || dt > 250) {
      this.reset();
      return;
    }
    if (!this.winStart) this.winStart = now;
    this.raw.push(dt);
    this.sinceDraw += dt;
    if (drew) {
      this.drawn.push(this.sinceDraw);
      this.sinceDraw = 0;
    }
    if (now - this.winStart < WINDOW_MS) return;
    const raw = this.raw.slice();
    // the still draws only under the pointer, so there the animation frames themselves are what is judged
    const still = this.spec.still;
    const s = (still ? raw : this.drawn).slice().sort((a, b) => a - b);
    this.raw.length = 0;
    this.drawn.length = 0;
    this.winStart = now;
    // the display's frame period: two windows in a row faster than the period held, the slower of the two
    if (raw.length >= 6) {
      const seen = displayPeriod(median(raw));
      if (seen < this.period * 0.94) {
        if (this.faster) this.setPeriod(Math.max(seen, this.faster));
        this.faster = seen;
      } else this.faster = 0;
    }
    if (this.forced !== null) {
      this.tellSettled();
      return;
    }
    if (this.settle > 0) {
      this.settle--;
      return;
    }
    if (s.length < 6) return;
    this.judgedMs += WINDOW_MS;
    const med = s[Math.floor(s.length * 0.5)];
    const p75 = s[Math.floor(s.length * 0.75)];
    const mean = s.reduce((a, b) => a + b, 0) / s.length;
    const P = still ? this.period : this.period * this.stride;
    // slow: most frames late, or a quarter of them doubled; it takes two such windows in a row (a second) to
    // act, so one burst of work does not cost the island its quality; the still only when the median frame at
    // tier 3 is a third late or more
    // or uneven: one frame in twelve or more takes a period too long. Seen on his 120 Hz screen (October 8): a
    // fifth of the frames doubled, the median still on time, and the picture switching between 8.3 and 16.7 ms
    // four hundred times in twelve seconds, which judders worse than a steady 60 and which the two tests above
    // let through
    const late = s.filter((d) => d > P * 1.5).length / s.length;
    const heavy = med > P * 1.35 || (p75 > P * 1.6 && mean > P * 1.25);
    const slow = heavy || late >= 0.08;
    this.slowRun = slow ? this.slowRun + 1 : 0;
    this.heavyRun = heavy ? this.heavyRun + 1 : 0;
    this.floorRun = heavy && this.tier === TIER_MAX - 1 ? this.floorRun + 1 : 0;
    this.tellSettled();
    const why = `median ${med.toFixed(1)} ms, p75 ${p75.toFixed(1)} ms, ${(late * 100).toFixed(0)}% late against ${P.toFixed(1)} ms${heavy ? '' : ', uneven'}`;
    // what may cost quality (the antialias, a tier): heavy windows, two in a row; or an uneven picture that lasts,
    // from tier 0 only (a moment's load, above)
    const stepping = this.oldRule ? this.slowRun >= 2 : this.heavyRun >= 2 || (this.slowRun >= UNEVEN_WINDOWS && this.tier === 0);
    if (slow && this.slowRun >= 2) {
      // first the rate: a fast display that cannot be held is locked to a clean half before any tier is lost
      if (this.lock === 'off' && this.canLock) {
        this.slowRun = 0;
        this.heavyRun = 0;
        this.good = 0;
        this.settle = 1;
        this.set(this.tier, this.retried ? 'session' : 'on', why);
        return;
      }
    }
    if (slow && stepping) {
      // then the antialias, at full pixels, before any pixel is given up
      if (this.tier === 0 && this.aaStep && !this.postAA && this.forced === null) {
        this.slowRun = 0;
        this.heavyRun = 0;
        this.good = 0;
        this.settle = 1;
        this.fails.set(0, (this.fails.get(0) ?? 0) + 1);
        this.set(0, this.lock, why, true);
        return;
      }
      const enough = this.tier + 1 >= TIER_MAX ? med > P * 1.35 : true;
      if (enough && this.tier < TIER_MAX) {
        this.slowRun = 0;
        this.heavyRun = 0;
        this.good = 0;
        this.settle = 1;
        const rung = this.tier === 0 && this.postAA ? AA_RUNG : this.tier;
        this.fails.set(rung, (this.fails.get(rung) ?? 0) + 1);
        this.set(this.tier + 1, this.lock, why);
        return;
      }
    }
    if (mean < P * 1.08 && p75 < P * 1.15) this.good++;
    else this.good = 0;
    // (up from tier 1 lands on the antialias step when it is taken; MSAA comes back last)
    const upRung = this.tier === 1 && this.postAA ? AA_RUNG : this.tier - 1;
    if (this.good >= UP_WINDOWS && this.tier > 0 && (this.fails.get(upRung) ?? 0) < 2) {
      this.good = 0;
      this.settle = 1;
      this.set(this.tier - 1, this.lock, `${UP_WINDOWS} comfortable windows`);
      return;
    }
    if (this.good >= UP_WINDOWS && this.tier === 0 && this.postAA && (this.fails.get(0) ?? 0) < 2) {
      this.good = 0;
      this.settle = 1;
      this.set(0, this.lock, `${UP_WINDOWS} comfortable windows: MSAA back`, false);
      return;
    }
    // one retry of the full rate, after a long comfortable spell at the full look
    if (this.good >= RETRY_WINDOWS && this.tier === 0 && this.lock === 'on' && !this.retried) {
      this.good = 0;
      this.settle = 1;
      this.retried = true;
      this.set(0, 'off', `${RETRY_WINDOWS} comfortable windows under the lock: the full rate once more`);
    }
  }

  private set(tier: number, lock: RateLock, why: string, postAA = this.postAA): void {
    if (tier === this.tier && lock === this.lock && postAA === this.postAA) return;
    const name = (t: number, l: RateLock, p: boolean): string => `tier ${t}${p ? ' post-aa' : ''}${l === 'off' ? '' : ` (${l})`}`;
    const from = name(this.tier, this.lock, this.postAA);
    this.tier = tier;
    this.lock = lock;
    this.postAA = postAA;
    this.changes.push({ at: Math.round(performance.now()), tier, lock, postAA, why });
    this.since = performance.now();
    this.judgedMs = 0;
    if (tier !== TIER_MAX - 1) this.floorRun = 0;
    if (this.log) console.info(`island governor: ${from} -> ${name(tier, lock, postAA)}: ${why}`);
    for (const fn of this.listeners) fn(tier, this);
    this.tellSettled();
  }
}
