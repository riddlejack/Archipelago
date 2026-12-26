// Where cars stand along the streets: in the bays each street's section has for them, bumper to bumper as the country parks, and
// clear of whatever the law and good sense keep clear.
import { ASPHALT, COBBLE, Cells, STAND, along, hash, type At, type Ground, type Road, type Roads, type Strip } from './roads';
import { BIG, PLAIN, SIZE, TWO } from './vehicles';

export interface Slot {
  x: number; z: number; yaw: number; road: Road; side: 0 | 1;
  kind: string; colour: number; seed: number; len: number; wid: number;
  how: 'park' | 'angled' | 'square' | 'half';
  /** wheels turned toward the kerb or away from it, where the street is steep: radians to the car's right */ steer: number;
  /** two wheels up on the pavement: how far it leans to its right, radians */ roll: number;
  /** its luck: lower than how full the street is, and somebody has left a car there */ luck: number;
}
export type Pick = (seed: number, fit: (kind: string) => boolean, open: boolean) => { kind: string; colour: number };

const KERB = 0.12;
/** Two paints nobody would tell apart in passing. */
export const alike = (a: number, b: number): boolean => Math.abs((a >> 16) - (b >> 16)) + Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) + Math.abs((a & 255) - (b & 255)) < 70;

/** Whether a car can stand there on its four wheels: no wall runs through it, and it hangs over no brink. */
export function stands(ground: { height(x: number, z: number): number }, x: number, z: number, yaw: number, len: number, wid: number): boolean {
  const fx = Math.sin(yaw), fz = Math.cos(yaw), h = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, v]) => ground.height(x + (fx * u * len - fz * v * wid) / 2, z + (fz * u * len + fx * v * wid) / 2));
  const [a, b, c, d] = h, mean = (a + b + c + d) / 4;
  return Math.abs(a + c - b - d) / 2 < 0.35 && Math.abs(a + d - b - c) / 2 < 0.3 * wid && Math.abs(a + b - c - d) / 2 < 0.45 * len && Math.abs(mean - ground.height(x, z)) < 0.3;
}

/** where every house has its drive, only who calls stands in the street */
const GUESTS = 0.12, ALLEYS = 0.55; // (and where garages lie on an alley behind, many leave the car before the house)
export function parking(roads: Roads, ground: Ground, pick: Pick): Slot[] {
  const look = { ...PLAIN, ...roads.doc.traffic }, rules = { junction: 5, crossing: 5, hydrant: 4, stop: 12, driveway: 1, hill: false, ...look.rules }, out: Slot[] = [];
  const keepOff = new Cells<{ x: number; z: number; r: number }>(32), track = new Cells<[number, number, number, number, number]>(8), steps = new Map<Road, number[]>();
  for (const [k, x, , z] of roads.doc.things) if (k === 'hydrant' || k === 'stop' || k === 'column') keepOff.add(x, z, { x, z, r: k === 'stop' ? rules.stop : k === 'column' ? 0.6 : rules.hydrant });
  for (const [x, z] of roads.doc.drives?.mouths ?? []) keepOff.add(x, z, { x, z, r: 2.6 });
  for (const p of [...roads.lanes, ...roads.turns]) for (let i = 0; i < p.n; i++) {
    const j = Math.min(i, p.n - 2), thin = ('use' in p ? p.use === 'cycle' : p.two) ? 0.6 : 0;
    track.add(p.x[i], p.z[i], [p.x[i], p.z[i], p.x[j + 1] - p.x[j], p.z[j + 1] - p.z[j], thin]);
  }
  for (const c of roads.crosses) { const l = steps.get(c.road); if (l) l.push(c.s); else steps.set(c.road, [c.s]); }
  const stood = new Cells<number[][]>(12);
  const p: At = { x: 0, z: 0, dx: 0, dz: 0 }, q: At = { x: 0, z: 0, dx: 0, dz: 0 };

  // nobody has parked right before the eyes of whoever arrives: a car door at arm's length hides the place
  const lens = (x: number, z: number): boolean => (roads.doc.views ?? []).some((v, i) => {
    const u = x - v.x, w = z - v.z, d = Math.hypot(u, w), a = (v.yaw * Math.PI) / 180;
    return d < (i ? 9 : 14) && (u * Math.sin(a) - w * Math.cos(a)) / (d || 1) > 0.2;
  });

  const row = (r: Road, [from, to, use]: Strip): void => {
    const side = from + to > 0 ? 1 : 0, sign = side ? 1 : -1, edge = side ? to : -from, how = use as Slot['how'], L = r.line.len;
    // cars stand facing the way their side of the road runs
    const back = r.oneway ? r.oneway < 0 : (side === 1) === roads.left, go = back ? -1 : 1;
    if (how === 'half' && r.walls < edge + 1.9) return; // no pavement left to stand on
    const clear = (e: 0 | 1): number => {
      const n = roads.nodes[e ? r.b : r.a], cut = n.arms.find((a) => a.road === r && a.end === e)!.cut;
      if (n.arms.length < 3) return cut + 1;
      // an arm begins 2.6 m short of the other road's kerb; a yard's own way out is no junction
      return cut + Math.max(0, (n.arms.filter((a) => a.road !== r).every((a) => a.road.rank === 0) ? rules.driveway + 1.5 : rules.junction) - 2.6);
    };
    const end = L - clear(1);
    let s = clear(0), last: { kind: string; colour: number }[] = [];
    for (let i = 0; s < end; i++) {
      const id = r.id * 1009 + side * 503 + i, one = (n: number) => pick(20000 + id + n * 500009, (k) => !BIG.has(k) && !TWO.has(k) && k !== 'taxi' && !k.includes('rickshaw') && (how === 'park' || SIZE[k][0] < (how === 'half' ? 5.4 : 5)), !r.town);
      // two alike close together look like a mistake, though in a street it happens
      let n = 0, car = one(0);
      while (n < 7 && last.some((o, k) => o.kind === car.kind && (k < 1 && n < 3 || alike(o.colour, car.colour)) || n < 1 && o.colour === car.colour)) car = one(++n);
      const { kind, colour } = car, seed = 20000 + id + n * 500009, [len, wid] = SIZE[kind] ?? SIZE.sedan;
      // at a slant half way between along the kerb and nose to it
      const slant = how === 'angled' ? 0.8 : how === 'square' ? Math.PI / 2 : 0, gap = look.park_gap * (0.6 + 0.8 * hash(id, 9)), pitch = slant ? (wid + 0.72) / Math.sin(slant) : len + gap, half = slant ? pitch / 2 : len / 2;
      const m = s + half, reach = (len * Math.sin(slant) + wid * Math.cos(slant)) / 2;
      if (m + half > end) break;
      along(r.line, m, p);
      along(r.line, m + 2, q);
      let ok = Math.abs(p.dx * q.dz - p.dz * q.dx) < 0.12; // not on a tight bend
      const tyre = 0.1 + 0.2 * hash(id, 91), off = how === 'half' ? edge - 1.1 + wid / 2 : edge - (slant ? 0.35 + tyre : tyre) - reach;
      const x = p.x - p.dz * off * sign, z = p.z + p.dx * off * sign;
      if (lens(x, z) || r.lawns && hash(id, 97) > (roads.doc.drives?.mouths.length ? GUESTS : ALLEYS)) ok = false;
      // a crossing ahead has to be seen past; one behind is only not to be stood on
      let skip = 0;
      for (const c of steps.get(r) ?? []) {
        const d = c - m, jay = roads.crosses.some((o) => o.road === r && o.s === c && o.jay), keep = jay ? half + 0.45 : half + 1.6 + (d * go > 0 ? rules.crossing : 1.2);
        if (Math.abs(d) < keep) { ok = false; skip = Math.max(skip, d + keep + 0.01); }
      }
      if (ok) keepOff.near(x, z, 16, (k) => {
        const f = Math.abs((k.x - x) * p.dx + (k.z - z) * p.dz), h = (-(k.x - x) * p.dz + (k.z - z) * p.dx) * sign;
        if (h > (k.r < 1 ? -2 : -1) && h < 8 && f < half + k.r) ok = false; // a column may stand out in the parking lane
      });
      // a bay has a kerb: where another carriageway goes on beside it there is none
      if (ok) { const o = roads.beside(p.x - p.dz * (edge + 1) * sign, p.z + p.dx * (edge + 1) * sign, 12); if (o && o.road !== r && o.road.rank > 0 && o.d < o.road.w / 2 - 0.4 && Math.abs(roads.level(o.road, o.s) - roads.level(r, m)) < 2.5) ok = false; }
      const nose = slant && hash(id, 93) < 0.78 ? 1 : slant ? -1 : 1, against = !slant && !r.oneway && hash(id, 94) < look.against ? -1 : 1; // nobody can come to a one-way kerb from the wrong end
      // nose to the kerb: turned from the way the street runs by the slant, toward its side
      const yaw = Math.atan2(p.dx * go, p.dz * go) - sign * go * slant + (nose * against < 0 ? Math.PI : 0) + (hash(id, 92) - 0.5) * 0.045;
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      for (const [u, v] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1], [0.33, 1], [0.33, -1], [-0.33, 1], [-0.33, -1]]) if (ok) {
        const a = x + fx * u * (len / 2 - 0.3) - fz * v * (wid / 2 - 0.2), b = z + fz * u * (len / 2 - 0.3) + fx * v * (wid / 2 - 0.2);
        if (how !== 'half' && ![ASPHALT, COBBLE].includes(ground.classAt(a, b))) ok = false;
      }
      // (and as far as the mirrors, all along: a corner of a house at the kerb stood in the door of a car)
      for (let i = 0; i <= 10 && ok; i++) for (const v of [-1, 0, 1]) if (roads.built.solid(x + fx * (i / 10 - 0.5) * len - fz * v * (wid / 2 + 0.1), z + fz * (i / 10 - 0.5) * len + fx * v * (wid / 2 + 0.1))) ok = false;
      if (ok && !stands(ground, x, z, yaw, len, wid)) ok = false;
      if (ok && Math.abs(ground.height(x, z) - roads.level(r, m)) > 1.2) ok = false; // the street runs along the top of a wall, and this is the foot of it
      if (ok) track.near(x, z, 6, (t) => {
        // room for whoever drives by
        const ex = t[0] - x, ez = t[1] - z, f = Math.abs(ex * fx + ez * fz), h = Math.abs(-ex * fz + ez * fx), w = Math.hypot(t[2], t[3]) || 1, same = Math.abs(fx * t[2] + fz * t[3]) / w, bend = same > 0.98 ? 1 : 1.32;
        if (f < len / 2 + 1 * bend - t[4] && h < wid / 2 + 1.03 * bend - t[4]) ok = false;
      });
      const box = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, v]) => [x + (fx * u * len - fz * v * wid) / 2, z + (fz * u * len + fx * v * wid) / 2]);
      if (ok) stood.near(x, z, 8, (o) => { if (meets(box, o)) ok = false; }); // two streets' bays meet at a corner
      if (ok) {
        last = [{ kind, colour }, ...last].slice(0, 5);
        stood.add(x, z, box);
        const climb = ((roads.level(r, Math.min(L, m + 6)) - roads.level(r, Math.max(0, m - 6))) / 12) * go * against, right = sign * go * against; // is the kerb on the car's right?
        const steer = rules.hill && !slant && Math.abs(climb) > 0.03 && hash(id, 95) < 0.8 ? (climb < 0 ? 1 : -1) * right * 0.28 : 0;
        out.push({ x, z, yaw, road: r, side: side as 0 | 1, kind, colour, seed, len, wid, how, steer, roll: how === 'half' ? -Math.atan2(KERB, wid - 0.25) * right : 0, luck: hash(id, 90) });
      }
      s += ok ? pitch : Math.max(1, Math.min(skip, 30));
    }
  };
  for (const r of roads.roads) if (!r.deck) for (const q of r.strips) if (STAND.has(q[2])) row(r, q);
  // and on their own drives, before the house
  (roads.doc.drives?.cars ?? []).forEach(([x, z, yaw], i) => {
    const by = roads.beside(x, z, 60), id = 700001 + i * 7, { kind, colour } = pick(id, (k) => !BIG.has(k) && !TWO.has(k) && k !== 'taxi' && !k.includes('rickshaw') && SIZE[k][0] < 5.6, true), [len, wid] = SIZE[kind] ?? SIZE.sedan;
    if (by && stands(ground, x, z, yaw, len, wid)) out.push({ x, z, yaw: yaw + (hash(id, 92) - 0.5) * 0.06, road: by.road, side: 0, kind, colour, seed: id, len, wid, how: 'square', steer: 0, roll: 0, luck: 0.7 * hash(id, 90) });
  });
  return out;
}

/** Who stands in the bays of car parks (photocopy/carparks.py): in those where the laser met a car, and elsewhere in as many as `full` says.
 *  A bay on a garage's open floor has a height of its own, `y` (things.py, `cars`). */
export function parked(bays: readonly (readonly (number | undefined)[])[], pick: Pick, full: number): (Omit<Slot, 'road' | 'side'> & { y?: number })[] {
  const out: (Omit<Slot, 'road' | 'side'> & { y?: number })[] = [], near = new Cells<{ kind: string; colour: number; y: number }>(6);
  bays.forEach(([x = 0, z = 0, yaw = 0, there = 1, y], i) => {
    if (there < 0 && hash(i, 190) > full) return;
    const one = (n: number) => pick(700000 + i + n * 500009, (k) => !BIG.has(k) && !TWO.has(k) && k !== 'taxi' && !k.includes('rickshaw'), false);
    let n = 0, car = one(0), twin = true;
    while (twin && n < 4) { // two alike side by side look like a mistake
      twin = false;
      near.near(x, z, 6, (o) => { if (Math.abs(o.y - (y ?? 0)) < 1 && o.colour === car.colour && (o.kind === car.kind || n < 1)) twin = true; });
      if (twin) car = one(++n);
    }
    near.add(x, z, { ...car, y: y ?? 0 });
    const [len, wid] = SIZE[car.kind] ?? SIZE.sedan, slip = (hash(i, 191) - 0.5) * 0.5, fx = Math.sin(yaw), fz = Math.cos(yaw), aside = (hash(i, 192) - 0.5) * 0.3;
    out.push({ x: x + fx * slip - fz * aside, z: z + fz * slip + fx * aside, yaw: yaw + (hash(i, 193) - 0.5) * 0.06, ...car, seed: 700000 + i + n * 500009, len, wid, how: 'square', steer: 0, roll: 0, luck: 0, y });
  });
  return out;
}

/** Do two boxes overlap? */
function meets(a: number[][], b: number[][]): boolean {
  for (const [p] of [[a], [b]]) for (let i = 0; i < 2; i++) {
    const ex = p[i + 1][0] - p[i][0], ez = p[i + 1][1] - p[i][1], f = (v: number[]): number => v[0] * ex + v[1] * ez, A = a.map(f), B = b.map(f);
    if (Math.max(...A) <= Math.min(...B) || Math.max(...B) <= Math.min(...A)) return false;
  }
  return true;
}

/** How full the kerbs are at an hour: homes empty by day. `town` is how built up it is there, 0 to 1. */
export const fullness = (roads: Roads, home: number, town: number): number => { const f = roads.doc.traffic?.full ?? 0.8; return f * (0.4 + 0.6 * Math.min(1, town / 0.25)) * (1 - (1 - home) * (1 - f * 0.6)); };
