// Nobody is left standing inside anybody else. The last thing done to where people are before they are drawn (street.ts).
import type { PersonAt } from './people';

/** Somebody who may have to make room. */
export interface Aside { o: PersonAt; /** on their way */ free: boolean; /** to a seat, a stall or a rod: they stay where they are */ held?: boolean; /** up on a bridge */ up: boolean; x: number; z: number; mx: number; mz: number }

/** metres between the middles of two who stand shoulder to shoulder */
export const CLOSE = 0.46;

/** Where a wall, a kerb or whoever looks on left no room to the side, one falls back a step, and of two companies that came to the same spot one stands a little off.
 *  `aside` moves somebody by (mx, mz), as far as there is room. */
export function untangle(l: Aside[], aside: (p: Aside, most: number) => void): void {
  for (let turn = 0; turn < 6; turn++) {
    let left = false;
    l.sort((p, q) => p.o.x - q.o.x);
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length && l[j].o.x - l[i].o.x < CLOSE; j++) {
      const p = l[i], q = l[j], dx = q.o.x - p.o.x, dz = q.o.z - p.o.z, d = Math.hypot(dx, dz);
      if (d >= CLOSE - 0.02 || (p.held && q.held) || Math.abs(q.o.y - p.o.y) > 1.2) continue;
      left = true;
      // whoever is on their way gives way to those who are not; of two alike the later one
      const e = !q.held && (p.held || q.free || !p.free) ? q : p, { o } = e, ux = e === q ? -dx : dx, uz = e === q ? -dz : dz, m = CLOSE + 0.02 - d * 0.5, fx = Math.sin(o.yaw), fz = Math.cos(o.yaw);
      // against or with the way they go; straight away from the other if they only stand there
      if (o.speed > 0.05 && turn < 3) { const s = fx * ux + fz * uz > 0 ? -m : m; e.mx = fx * s; e.mz = fz * s; }
      else if (d > 0.05) { e.mx = (-ux / d) * m; e.mz = (-uz / d) * m; }
      else { e.mx = Math.sin(o.seed * 2.4) * m; e.mz = Math.cos(o.seed * 2.4) * m; }
      aside(e, 0.6);
    }
    if (!left) break;
  }
}
