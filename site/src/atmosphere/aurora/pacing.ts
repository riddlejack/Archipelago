// The aurora's pacing: how the replayed minute and the aurora's character follow the scroll without
// ever snapping. Pure state machines, stepped once per animation frame with the real time elapsed.
//
// 1. The clock. Scroll sets a target minute of the night's record; the minute on screen follows it
//    with a critically damped spring (natural frequency CLOCK_OMEGA, so it settles in about a second
//    and a half) and may never advance faster than CLOCK_CAP replayed minutes per real second, forwards
//    or back. A fast flick through a night is a slow, even drift of the clock.
// 2. The character. The record, read at the minute on screen, sets the aurora's character, never its
//    place in the sky: brightness, how sharp the rays are, how rich the colour (the pink lower border,
//    the red-violet tops), how many curtains are lit and how fast they ripple. Each is low-passed with
//    a time constant of several seconds (CHAR_TAU), and each curtain's light may change by at most
//    LIGHT_RATE per second, so no structure appears or goes in under about 1 / LIGHT_RATE seconds.
// 3. A floor. After astronomical dusk there is always a living aurora at some level (these were
//    active nights): quiet minutes are a soft arc and faint rays, never an empty sky.

export const CLOCK_OMEGA = 3.4; // rad/s
export const CLOCK_CAP = 75; // replayed minutes per real second
export const CHAR_TAU = { bright: 2.6, sharp: 3.5, rich: 5, ripple: 4, act: 2.8 }; // seconds
export const LIGHT_TAU = 2.2; // seconds, each curtain's light towards its target
export const LIGHT_RATE = 0.45; // per second: a curtain takes at least 2.2 s to light fully
export const FLOOR = 0.14; // the quietest a dark night's aurora gets (activity units)

export class ReplayClock {
  m = 0;
  v = 0;
  private started = false;
  /** Jump straight to a minute (a new night, or the first frame). */
  set(m: number): void {
    this.m = m;
    this.v = 0;
    this.started = true;
  }
  step(target: number, dt: number): number {
    if (!this.started) {
      this.set(target);
      return this.m;
    }
    const h = Math.min(0.1, Math.max(0, dt));
    const w = CLOCK_OMEGA;
    // semi-implicit Euler on x'' = w^2 (target - x) - 2 w x', in two half steps for stability
    for (let i = 0; i < 2; i++) {
      const s = h / 2;
      this.v += (w * w * (target - this.m) - 2 * w * this.v) * s;
      this.v = Math.max(-CLOCK_CAP, Math.min(CLOCK_CAP, this.v));
      this.m += this.v * s;
    }
    return this.m;
  }
}

const follow = (x: number, target: number, tau: number, dt: number) => x + (target - x) * (1 - Math.exp(-dt / tau));

export interface CharacterIn {
  intensity: number;
  restless: number;
  activity: number;
  /** 0 before astronomical dusk ... 1 once the sun is 18 degrees down: how much the floor applies */
  dark: number;
}

export interface Character {
  /** curtains' brightness, 0..~1.2 */
  bright: number;
  /** ray sharpness 0..1 */
  sharp: number;
  /** colour richness 0..1: the pink lower border, the red-violet tops, the tall rays */
  rich: number;
  /** ripple and ray drift speed 0..1 */
  ripple: number;
  /** activity with the floor, low-passed: which curtains are lit */
  act: number;
}

export class CharacterFilter {
  c: Character = { bright: 0.3, sharp: 0.2, rich: 0, ripple: 0.2, act: FLOOR };
  private started = false;
  private lights: number[] = [];
  /** Integrated ripple phase (s), so a change of speed never makes the rays jump. */
  rayT = 0;

  target(i: CharacterIn): Character {
    const a = Math.max(i.activity, FLOOR * i.dark);
    const n = Math.max(i.intensity, FLOOR * 0.8 * i.dark);
    return {
      bright: 0.4 + 0.9 * Math.pow(n, 0.75),
      sharp: Math.min(1, 0.25 + 0.75 * Math.pow(i.restless, 0.8) * 0.7 + 0.35 * a),
      rich: Math.min(1, Math.max(0, (a - 0.4) / 0.45)),
      ripple: Math.min(1, 0.15 + 0.85 * i.restless),
      act: a,
    };
  }

  /**
   * Step towards the record's character; `jump` sets it at once (the first frame, a still). `tauScale`
   * shortens every time constant (the scrubber while it is dragged: 0.07, about a fifth of a second).
   */
  step(i: CharacterIn, dt: number, jump = false, tauScale = 1): Character {
    const t = this.target(i);
    if (!this.started || jump) {
      this.c = t;
      this.started = true;
    } else {
      const h = Math.min(0.25, Math.max(0, dt));
      const k = Math.max(0.01, tauScale);
      this.c = {
        bright: follow(this.c.bright, t.bright, CHAR_TAU.bright * k, h),
        sharp: follow(this.c.sharp, t.sharp, CHAR_TAU.sharp * k, h),
        rich: follow(this.c.rich, t.rich, CHAR_TAU.rich * k, h),
        ripple: follow(this.c.ripple, t.ripple, CHAR_TAU.ripple * k, h),
        act: follow(this.c.act, t.act, CHAR_TAU.act * k, h),
      };
    }
    this.rayT += Math.min(0.25, Math.max(0, dt)) * (0.35 + 1.6 * this.c.ripple);
    return this.c;
  }

  /**
   * Each curtain's light (0..1) for the low-passed activity: a curtain lights once the activity passes
   * its threshold, eased, followed with LIGHT_TAU and rate-limited to LIGHT_RATE per second.
   */
  lightsFor(thresholds: number[], dt: number, jump = false, tauScale = 1): number[] {
    const ks = Math.max(0.01, tauScale);
    const a = this.c.act;
    const h = Math.min(0.25, Math.max(0, dt));
    if (this.lights.length !== thresholds.length) {
      this.lights = thresholds.map(() => 0);
      jump = true;
    }
    return (this.lights = thresholds.map((th, k) => {
      const x = Math.min(1, Math.max(0, (a - th + 0.12) / 0.24));
      const want = th <= 0 ? 1 : x * x * (3 - 2 * x);
      if (jump) return want;
      const cur = this.lights[k];
      const next = follow(cur, want, LIGHT_TAU * ks, h);
      const lim = (LIGHT_RATE / ks) * h;
      return cur + Math.max(-lim, Math.min(lim, next - cur));
    }));
  }
}
