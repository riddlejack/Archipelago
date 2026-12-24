// Writes the poses that robes.py lays its cloth over: every bone's turn and place, and where it is in the figure that stands.
import { ACTS, Pose, type Act } from '../src/person-acts';

const out: Record<string, unknown> = {};
for (const name of ['sitLap', 'sitRest', 'sitClasp', 'sitTurn'] as Act[]) {
  const p = new Pose(false);
  ACTS[name].make(p, 0);
  out[name] = { q: p.q.map((q) => [q.x, q.y, q.z, q.w]), p: p.p.map((v) => [v.x, v.y, v.z]), j: p.j.map((v) => [v.x, v.y, v.z]) };
}
console.log(JSON.stringify(out));
