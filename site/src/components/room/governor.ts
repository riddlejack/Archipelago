// The room's quality governor: one tier for every generated layer, set from measured frame times, never
// from the user agent. Tier 0 is the full look. Each step down costs as little as it can: first the internal
// render scale and the number of passes, then the frame rate, and only at the last tier the still frames
// that reduced motion and phones already get.
//
//   0  full: the aurora at device resolution, 60 fps where the sky is the subject (30 behind photographs,
//      where it is a faint, slow light); cloud, frost and flakes at device resolution
//   1  the aurora's buffers at three quarters of device resolution; the cloud bank at one pixel per CSS pixel
//   2  the aurora at half device resolution (CSS pixels on a 2x screen) with one blur pass for its glow
//      instead of two; frost and flakes at one pixel per CSS pixel
//   3  as 2, at a lower scale, and every layer at 30 fps
//   4  the still frames
//
// The loop in room-client.ts reports every frame interval while something animates. Over half-second
// windows: two windows in a row whose typical frame runs long (against the display's own frame period, so a
// 120 Hz screen is judged at 120 Hz) step down one tier, and the window after a step is ignored while the
// page settles; the stills need most frames at half rate. Three seconds of comfortable windows step back up,
// but never to a tier that has failed twice. So the tier settles within one to two seconds per step and
// does not oscillate.
//
// The display's frame period is the typical interval of the fastest windows seen (two in a row), taken as a
// common refresh rate where it is within 6% of one. It was once the shortest single interval seen: on a
// 120 Hz screen one early frame after a late one then passed for 144 Hz, on-time frames could never count as
// comfortable, and a tier once lost was not regained.
//
// The stills on a fast display (October 28, 2026; Jack: about 60 fps the floor). The steps to tiers 1 to 3 are judged
// at the display's own rate, as above: a room's scroll-led canvases are drawn on every frame the compositor scrolls, and
// one drawn slower than the scroll shakes (the two-rate rule). The step to the stills was too, so on a 144 Hz screen a
// room whose layers took 9.4 ms at tier 3 stopped moving, where the same machine on a 60 Hz screen kept moving at full
// rate. The stills are now judged against 60 Hz, or the display's period where that is longer: a room goes still only
// where it cannot keep 44 frames a second. ?policy=old: as before.
//
// Debug: ?tier=2 holds a tier; ?governor logs each change to the console.

export const TIER_MAX = 4;
const WINDOW_MS = 500;
const UP_WINDOWS = 6;
const REFRESH_HZ = [60, 72, 75, 90, 100, 120, 144];

/** A window's typical frame interval (ms) as a display period: a common refresh rate where it is near one. */
function displayPeriod(med: number): number {
  const hz = REFRESH_HZ.reduce((a, b) => (Math.abs(med * b - 1000) < Math.abs(med * a - 1000) ? b : a));
  return Math.abs(med * hz - 1000) < 60 ? 1000 / hz : Math.min(1000 / 60, Math.max(1000 / 144, med));
}

type Listener = (tier: number) => void;

class Governor {
  tier = 0;
  readonly forced: number | null;
  private log: boolean;
  private times: number[] = [];
  private winStart = 0;
  private period = 1000 / 60;
  private faster = 0;
  private settle = 0;
  private good = 0;
  private slowRun = 0;
  private fails = new Map<number, number>();
  /** ?policy=old: the stills judged at the display's own period, as before October 28 */
  private oldStills: boolean;
  private listeners: Listener[] = [];
  changes: { at: number; from: number; to: number; why: string }[] = [];

  constructor() {
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
    const t = q.get('tier');
    this.forced = t !== null && /^[0-4]$/.test(t) ? Number(t) : null;
    if (this.forced !== null) this.tier = this.forced;
    this.log = q.has('governor');
    this.oldStills = q.get('policy') === 'old';
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => this.reset());
  }

  onChange(fn: Listener): void {
    this.listeners.push(fn);
  }

  /** Forget the current window (a hidden page, a pause in the animation), and the runs of windows before it: a slow
   *  window before a pause and one after it are not two in a row (November 5) */
  reset(): void {
    this.times.length = 0;
    this.winStart = 0;
    this.slowRun = 0;
    this.good = 0;
    this.faster = 0;
  }

  /** One frame interval (ms) of the room's animation loop, at time `now` (ms). */
  frame(dt: number, now: number): void {
    if (this.forced !== null) return;
    if (dt <= 0 || dt > 250) {
      this.reset();
      return;
    }
    if (!this.winStart) this.winStart = now;
    this.times.push(dt);
    if (now - this.winStart < WINDOW_MS) return;
    const s = this.times.slice().sort((a, b) => a - b);
    this.times.length = 0;
    this.winStart = now;
    if (s.length < 6) return;
    const med = s[Math.floor(s.length * 0.5)];
    // the display's frame period: two windows in a row faster than the period held, the slower of the two
    const seen = displayPeriod(med);
    if (seen < this.period * 0.94) {
      if (this.faster) this.period = Math.max(seen, this.faster);
      this.faster = seen;
    } else this.faster = 0;
    if (this.settle > 0) {
      this.settle--;
      return;
    }
    const p75 = s[Math.floor(s.length * 0.75)];
    const mean = s.reduce((a, b) => a + b, 0) / s.length;
    const P = this.period;
    // slow: most frames late, or a quarter of them doubled; it takes two such windows in a row (a second)
    // to step down, so a burst of image decoding as photographs scroll in does not cost the sky its quality;
    // the still frames (tier 4) only when most frames run at half rate or worse at tier 3
    const slow = med > P * 1.35 || (p75 > P * 1.6 && mean > P * 1.25);
    this.slowRun = slow ? this.slowRun + 1 : 0;
    // the stills (the last step): against 60 Hz, or the display's period where that is longer (the stills on a fast
    // display, above)
    const stillP = this.oldStills ? P : Math.max(P, 1000 / 60);
    const enough = this.tier + 1 >= TIER_MAX ? this.slowRun >= 2 && med > stillP * 1.35 : this.slowRun >= 2;
    if (slow && enough && this.tier < TIER_MAX) {
      this.slowRun = 0;
      this.fails.set(this.tier, (this.fails.get(this.tier) ?? 0) + 1);
      this.set(this.tier + 1, `median ${med.toFixed(1)} ms, p75 ${p75.toFixed(1)} ms against ${P.toFixed(1)} ms`);
      this.good = 0;
      this.settle = 1;
      return;
    }
    if (mean < P * 1.08 && p75 < P * 1.15) this.good++;
    else this.good = 0;
    if (this.good >= UP_WINDOWS && this.tier > 0 && (this.fails.get(this.tier - 1) ?? 0) < 2) {
      this.set(this.tier - 1, `${UP_WINDOWS} comfortable windows`);
      this.good = 0;
      this.settle = 1;
    }
  }

  private set(t: number, why: string): void {
    if (t === this.tier) return;
    const from = this.tier;
    this.tier = t;
    this.changes.push({ at: Math.round(performance.now()), from, to: t, why });
    if (this.log) console.info(`governor: tier ${from} -> ${t} (${why})`);
    for (const fn of this.listeners) fn(t);
  }
}

let instance: Governor | null = null;
/** The page's one governor. */
export function governor(): Governor {
  if (!instance) {
    instance = new Governor();
    if (typeof window !== 'undefined') (window as unknown as { __governor: Governor }).__governor = instance;
  }
  return instance;
}

/** The aurora's internal render scale (canvas px per CSS px) at a tier, for a device pixel ratio. */
export function auroraScale(tier: number, dpr: number): number {
  const k = [1, 0.75, 0.5, 0.42, 0.42][Math.min(TIER_MAX, Math.max(0, tier))];
  return Math.max(0.6, dpr * k);
}

/** Resolution (px per CSS px) for the cloud bank, the frost and the flakes at a tier. */
export function layerDpr(tier: number, dpr: number, kind: 'cloud' | 'frost'): number {
  if (kind === 'cloud') return tier >= 1 ? Math.min(dpr, 1) : dpr;
  return tier >= 2 ? Math.min(dpr, 1) : dpr;
}
