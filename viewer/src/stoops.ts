// Where the steps up to house doors stand, for whoever walks past. trimmings-lay.ts builds them; this says how much room they
// take, in circles: change its `steps` and look here too.
import { ASPHALT, type Ground } from './roads';
import { FRONT, GARAGE, HOUSE, LANES, doorway, readFacts, readWall } from './openings';
import type { Buildings } from './facade';
import type { WorldDoc } from './load';

export function stoops(doc: WorldDoc, b: Buildings | null, ground: Ground & { height(x: number, z: number): number }): [x: number, z: number, r: number][] {
  const out: [number, number, number][] = [], R = b?.rows, ring = doc.rings[0];
  if (!b || !R || !doc.buildings?.rows) return out;
  for (let r = 0; r < doc.buildings.shop_row; r++) {
    const o = r * 16, x0 = R[o + 12], z0 = R[o + 13];
    if (R[o + 7] % 4 !== FRONT || R[o + 8] < 0 || Math.abs(x0 - ring.cx) > ring.half || Math.abs(z0 - ring.cz) > ring.half) continue;
    const w = readWall(R, r, readFacts(b.facts, b.stride, R[o]));
    if (!w.f.near || w.f.type === 3 || w.deck || (w.low !== HOUSE && w.low !== GARAGE)) continue;
    const at = (u: number, d: number): [number, number] => [x0 + w.dx * u - w.dz * d, z0 + w.dz * u + w.dx * d];
    const u = (w.door + 0.5) * w.bw, top = w.ground + w.lift, rise = top - ground.height(...at(u, 0.35)), wide = doorway(w).dw + 0.4;
    if (rise < 0.4) continue; // a step, which anybody takes
    const rich = rise > 0.7, run = (rich ? 1 : 0.42) + (Math.ceil(rise / 0.182) - 1) * 0.29;
    let road = rich && LANES.has((doc.place.cc ?? '').toUpperCase()) && w.f.type === 0;
    if (rich && !road) for (let d = 0.4; d <= run + 1.5; d += 0.5) if (ground.classAt(...at(u, d)) === ASPHALT) road = true;
    if (!road) { for (let d = wide * 0.6; d < run + 0.2; d += wide * 0.9) out.push([...at(u, d), wide]); continue; }
    // no room straight out: down along the wall, whichever way has more of it
    const way = w.L - u >= u ? 1 : -1, long = wide + (Math.ceil(rise / 0.182) - 1) * 0.28;
    for (let v = -wide; v < long + 0.3; v += 0.6) out.push([...at(u + way * v, 0.55), 0.62]);
  }
  return out;
}
