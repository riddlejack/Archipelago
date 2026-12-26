// WHAT CARRIES IT? The map tells a dome's lantern or a turret's cap from how high up it begins, and often leaves out what it stands
// on: the slender columns between. A part that nothing touches is let down to what lies below it.
import { within as inside } from './moots';
import { Files } from './roads-net';

interface Held { rings: number[][]; x: number; z: number; from: number; told: number }

/** as near as this two parts touch, metres on the map and in height */
const TOUCH = 0.35;
/** a lone part is let down no farther than this, or than it is wide */
const FALL = 5;

interface Box { x0: number; z0: number; x1: number; z1: number }
const boxOf = (o: number[]): Box => { const b = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity }; for (let i = 0; i < o.length; i += 2) { b.x0 = Math.min(b.x0, o[i]); b.x1 = Math.max(b.x1, o[i]); b.z0 = Math.min(b.z0, o[i + 1]); b.z1 = Math.max(b.z1, o[i + 1]); } return b; };

/** Whether a corner of one outline lies within `TOUCH` of the other's edge. */
function near(a: number[], b: number[]): boolean {
  for (let i = 0; i < a.length; i += 2) for (let j = 0, k = b.length - 2; j < b.length; k = j, j += 2) {
    const dx = b[j] - b[k], dz = b[j + 1] - b[k + 1], f = Math.max(0, Math.min(1, ((a[i] - b[k]) * dx + (a[i + 1] - b[k + 1]) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(b[k] + dx * f - a[i], b[k + 1] + dz * f - a[i + 1]) < TOUCH) return true;
  }
  return false;
}
const meet = (a: number[], b: number[]): boolean => inside(a, b[0], b[1]) || inside(b, a[0], a[1]) || near(a, b) || near(b, a);

/** Lets down what hangs in the air. `told` is how high the top of each stands, 0 where nobody knows. */
export function borne(all: Held[]): void {
  const hung = all.filter((q) => q.from > 1);
  if (!hung.length) return;
  // what lies beside, over or under each of them
  const lie = new Files<Held>(16), box = new Map<Held, Box>(), by = new Map<Held, Set<Held>>();
  for (const q of hung) { const b = boxOf(q.rings[0]); box.set(q, b); by.set(q, new Set()); lie.put(q, b.x0 - TOUCH, b.z0 - TOUCH, b.x1 + TOUCH, b.z1 + TOUCH); }
  for (const o of all) {
    const c = box.get(o) ?? boxOf(o.rings[0]);
    for (let i = Math.floor(c.x0 / 16); i <= Math.floor(c.x1 / 16); i++) for (let j = Math.floor(c.z0 / 16); j <= Math.floor(c.z1 / 16); j++) for (const q of lie.at(i * 16 + 8, j * 16 + 8)) if (q !== o) by.get(q)!.add(o);
  }
  // from the ground up: whatever touches something that stands, stands
  const stands = new Set(all.filter((q) => q.from <= 1));
  for (let more = true; more;) {
    more = false;
    for (const q of hung) if (!stands.has(q) && [...by.get(q)!].some((o) => stands.has(o) && (o.told || 6) > q.from - TOUCH && o.from < q.told + TOUCH && meet(q.rings[0], o.rings[0]))) { stands.add(q); more = true; }
  }
  for (const q of hung.filter((o) => !stands.has(o)).sort((a, b) => a.from - b.from)) {
    const b = box.get(q)!; let top = 0;
    for (const o of by.get(q)!) if (o.told && o.told <= q.from && inside(o.rings[0], q.x, q.z)) top = Math.max(top, o.told);
    const fall = q.from - top;
    if (fall <= Math.max(FALL, Math.min(b.x1 - b.x0, b.z1 - b.z0))) q.from = top;
  }
}
