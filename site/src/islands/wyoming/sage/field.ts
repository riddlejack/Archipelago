// Where the bushes stand: a seeded, clumped scatter that keeps off the trail and leaves earth between crowns.
// The trail is a polyline in the patch's plane (x east, z south); the same distance function serves the scatter and
// whoever draws the ground.
import { growBush } from './bush';
import { mulberry32, range, valueNoise } from './rng';
import type { BushParams, Habit, Placed } from './types';

export interface Trail {
  /** x, z pairs along the trail's middle */
  pts: [number, number][];
  /** metres from the middle to where the bare ground ends */
  halfWidth: number;
}

/** A horse trail that crosses the patch through its middle on a compass heading (degrees, 0 north, 90 east), wandering a little. */
export function trailAcross(size: number, headingDeg: number, seed: number, halfWidth = 0.34): Trail {
  const r = mulberry32(seed ^ 0x7ea1);
  const h = (headingDeg * Math.PI) / 180;
  const dx = Math.sin(h), dz = -Math.cos(h); // north is -z
  const px = -dz, pz = dx;
  const half = size * 0.75, n = 48;
  const a1 = range(r, 0.5, 0.9), a2 = range(r, 0.2, 0.4), p1 = r() * 6.28, p2 = r() * 6.28;
  const off = (s: number) => a1 * Math.sin(s * 0.16 + p1) + a2 * Math.sin(s * 0.47 + p2);
  const o0 = off(0);
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const s = -half + (2 * half * i) / n;
    const o = off(s) - o0; // through the middle of the patch
    pts.push([dx * s + px * o, dz * s + pz * o]);
  }
  return { pts, halfWidth };
}

/** distance from (x, z) to the trail's middle line, and how far along it the nearest point is (metres from its start) */
export function trailDistance(trail: Trail, x: number, z: number): { d: number; s: number } {
  let best = Infinity, bs = 0, run = 0;
  for (let i = 0; i + 1 < trail.pts.length; i++) {
    const [ax, az] = trail.pts[i], [bx, bz] = trail.pts[i + 1];
    const ex = bx - ax, ez = bz - az, len2 = ex * ex + ez * ez, len = Math.sqrt(len2);
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len2));
    const d = Math.hypot(x - ax - ex * t, z - az - ez * t);
    if (d < best) { best = d; bs = run + len * t; }
    run += len;
  }
  return { d: best, s: bs };
}

/** the point and unit direction at s metres along the trail */
export function trailAt(trail: Trail, s: number): { x: number; z: number; dx: number; dz: number } {
  let run = 0;
  for (let i = 0; i + 1 < trail.pts.length; i++) {
    const [ax, az] = trail.pts[i], [bx, bz] = trail.pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (s <= run + len || i + 2 === trail.pts.length) {
      const t = (s - run) / len;
      return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, dx: (bx - ax) / len, dz: (bz - az) / len };
    }
    run += len;
  }
  throw new Error('empty trail');
}

/** One bush's character drawn from a seed: about one in twelve a rabbitbrush; cushions, domes and leggy old plants. */
export function bushParams(seed: number): BushParams {
  const r = mulberry32(seed ^ 0x5a6e);
  r(); r();
  const rabbit = r() < 1 / 12;
  const h = r();
  const habit: Habit = rabbit ? 'round' : h < 0.25 ? 'cushion' : h < 0.75 ? 'round' : 'leggy';
  const width = 0.6 + 1.4 * r() ** 1.9;
  const aspect = habit === 'cushion' ? range(r, 0.34, 0.5) : habit === 'leggy' ? range(r, 0.75, 1.05) : range(r, 0.52, 0.8);
  const height = Math.max(0.4, Math.min(1.4, width * aspect * (rabbit ? 1.1 : 1)));
  const d = r();
  const dead = rabbit ? 0 : d < 0.55 ? range(r, 0, 0.06) : d < 0.88 ? range(r, 0.1, 0.28) : range(r, 0.38, 0.65);
  return { seed, species: rabbit ? 'rabbitbrush' : 'sage', habit, height, width, dead, stalks: range(r, 0.3, 1) ** 1.3 };
}

export interface ScatterOptions {
  /** the patch is size x size metres, centred on the origin */
  size: number;
  count: number;
  seed: number;
  trail?: Trail;
  /** ground height at (x, z); flat if absent */
  heightAt?: (x: number, z: number) => number;
}

/**
 * Bushes in clumps with openings between: a low-frequency noise sets where sage is likely, the widest bushes are put
 * down first, crowns may touch but not swallow each other, and none stands on the trail.
 */
export function scatter(o: ScatterOptions): Placed[] {
  const r = mulberry32(o.seed);
  const half = o.size / 2;
  const params = Array.from({ length: o.count }, (_, i) => bushParams(o.seed * 7919 + i * 104729 + 13));
  params.sort((a, b) => b.width - a.width);
  const placed: Placed[] = [];
  const likely = (x: number, z: number) => {
    const a = valueNoise(x * 0.16 + 31, z * 0.16 + 7, o.seed), b = valueNoise(x * 0.45 + 3, z * 0.45 + 51, o.seed + 1);
    return Math.max(0, Math.min(1, (a * 0.7 + b * 0.3 - 0.3) * 2.6));
  };
  for (const p of params) {
    for (let tries = 0; tries < 400; tries++) {
      const x = range(r, -half + p.width * 0.5, half - p.width * 0.5), z = range(r, -half + p.width * 0.5, half - p.width * 0.5);
      if (r() > likely(x, z) && tries < 300) continue;
      if (o.trail && trailDistance(o.trail, x, z).d < o.trail.halfWidth + p.width * 0.5 * 0.92) continue;
      let clear = true;
      for (let i = 0; i < placed.length && clear; i++) {
        const q = placed[i];
        const gap = (q.bush.params.width + p.width) * 0.5 * (tries < 200 ? 0.88 : 0.8);
        clear = (q.x - x) ** 2 + (q.z - z) ** 2 > gap * gap;
      }
      if (!clear) continue;
      placed.push({ bush: growBush(p), x, y: o.heightAt ? o.heightAt(x, z) : 0, z, yaw: r() * Math.PI * 2 });
      break;
    }
  }
  return placed;
}
