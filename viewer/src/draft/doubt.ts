// WHAT THE MAP CALLS A HOUSE AND IS NONE. Two kinds of it, and both stood before what people come to see.
//
// OUTLINES THAT ONLY A MACHINE SAW (photocopy/doubt.py). The map fills its gaps with what a program found in pictures from the air. Where few people have drawn houses these are
// mostly right; where they have drawn every one, what is added is what they left out on purpose, a round tree or a summer's tents: a block of flats before the Eiffel Tower.
//
// RUINS. In the Roman Forum the map has every stump of a column and every foot of a wall as a building without a height, and a village of yellow cottages stood there. They are
// stumps and walls of old stone here.
import { facing, type Quad } from './quays';
import { dice, turn, within, type Plot, type Shape } from './plot';

const MACHINE = /ml building|open buildings/i, NEAR = 400, ENOUGH = 25, SHARE = 0.9;
const OPEN = /^(park|garden|grass|pedestrian|plaza|cemetery|forest|wood|playground|pitch|flowerbed|track|meadow|beach|sand|golf_course|recreation_ground|village_green)$/;
/** A stump of a column is no larger than this, a ruin's wall no larger than that, square metres; and so many stumps within so many metres are ruins, not one odd shed. */
const STUMP = 5, WALL = 60, MANY = 9, ROUND = 60;

/** Towns that nobody has lived in for ages, and what of their walls still stands: latitude, longitude, metres round it, metres high, the light of its stone. The map draws their houses like any others,
 *  and Machu Picchu was a village of whitewashed flats. */
const DEAD: [lat: number, lon: number, r: number, high: number, stone: [number, number, number]][] = [
  [-13.1636, -72.5450, 340, 3.1, [0.4, 0.385, 0.345]], [-13.4060, -71.8440, 500, 2.4, [0.42, 0.36, 0.29]], [-13.3930, -72.8730, 500, 2.6, [0.4, 0.38, 0.33]], [40.7505, 14.4870, 760, 3.2, [0.4, 0.34, 0.27]], [40.8060, 14.3480, 170, 5, [0.4, 0.33, 0.26]], [41.7555, 12.2880, 800, 2.4, [0.4, 0.27, 0.19]],
  [37.9400, 27.3420, 800, 1.7, [0.56, 0.53, 0.46]], [37.3990, 25.2680, 900, 1.6, [0.5, 0.47, 0.41]], [38.4824, 22.5010, 260, 1.3, [0.5, 0.46, 0.39]], [34.0730, -5.5550, 500, 1.8, [0.5, 0.45, 0.36]], [35.4850, 6.4685, 500, 1.6, [0.52, 0.46, 0.36]], [37.7308, 22.7563, 180, 2, [0.47, 0.42, 0.34]],
  [35.2980, 25.1632, 160, 1.7, [0.5, 0.43, 0.33]], [59.0487, -3.3417, 60, 1.4, [0.37, 0.35, 0.31]], [27.3242, 68.1358, 700, 2, [0.42, 0.25, 0.17]],
];
const dead = (frame: Plot['frame']) => DEAD.map(([lat, lon, r, high, stone]) => ({ x: (lon - frame.lon) * 111320 * Math.cos((frame.lat * Math.PI) / 180), z: (frame.lat - lat) * 111180, r, high, stone })).filter((d) => Math.hypot(d.x, d.z) < d.r + 1800);
const LIVED = /^(roof|toilets|kiosk|shed|garage|garages|hut|service|bungalow|house|residential|museum|hotel|retail|school|church|monastery)$/;

interface Spot { s: Shape; x: number; z: number; area: number; told: number }
const spot = (s: Shape): Spot => { const p = s.p[0]; let x = 0, z = 0; for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; } return { s, x: (2 * x) / p.length, z: (2 * z) / p.length, area: Math.abs(turn(p)) / 2, told: Number(s.props.height ?? 0) || Number(s.props.num_floors ?? 0) * 3.2 }; };
/** Takes both out of the map's houses. Hands back the ruins, for whoever builds them of stone. */
export function doubtful(map: Plot['map'], frame: Plot['frame']): Shape[] {
  const all = (map.building ?? []).filter((s) => s.kind === 3 && s.p[0]?.length >= 6).map(spot), by = new Map<number, Spot[]>(), cell = (x: number, z: number): number => Math.floor(x / 100) * 65536 + Math.floor(z / 100);
  for (const q of all) { const k = cell(q.x, q.z), l = by.get(k); if (l) l.push(q); else by.set(k, [q]); }
  const round = (q: Spot, r: number): Spot[] => { const out: Spot[] = [], n = Math.ceil(r / 100); for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const o of by.get(cell(q.x + i * 100, q.z + j * 100)) ?? []) if (Math.hypot(o.x - q.x, o.z - q.z) < r) out.push(o); return out; };
  const gone = new Set<Shape>(), old: Shape[] = [], parted = new Set((map.building_part ?? []).map((s) => String(s.props.building_id ?? ''))), open = [...(map.land_use ?? []), ...(map.land ?? [])].filter((s) => s.kind === 3 && OPEN.test(String(s.props.class))), wet = (map.water ?? []).filter((s) => s.kind === 3);
  for (const q of all) {
    if (!MACHINE.test(String(q.s.props['@geometry_source'] ?? '')) || parted.has(String(q.s.props.id ?? q.s.id))) continue;
    const l = round(q, NEAR), drawn = l.filter((o) => !MACHINE.test(String(o.s.props['@geometry_source'] ?? ''))).length;
    if (drawn < ENOUGH || drawn < SHARE * l.length) continue;
    if ((!q.told && q.area > 25) || (q.told > 4 && q.told > 1.6 * Math.sqrt(q.area)) || open.some((s) => within(s.p, q.x, q.z)) || wet.some((s) => within(s.p, q.x, q.z))) gone.add(q.s);
  }
  const stumps = all.filter((q) => q.area < STUMP && !q.told && Math.hypot(q.x, q.z) < 700);
  // (and among them the floor of a temple: beside the Parthenon stood three storeys of flats with their washing out, on Athena's old one)
  const temple = (q: Spot): boolean => q.area < 1500 && !q.s.props.class && /\btemp(le|el|io|lo)\b/i.test(`${q.s.props['@name'] ?? ''} ${q.s.props.names ?? ''}`);
  if (stumps.length >= MANY) for (const q of all) if ((q.area < WALL || temple(q)) && !q.told && !gone.has(q.s) && !/^(roof|toilets|kiosk|shed|garage|garages|hut|service|bungalow|house|residential)$/.test(String(q.s.props.class ?? ''))) {
    let n = 0;
    for (const o of stumps) if (Math.abs(o.x - q.x) < ROUND && Math.abs(o.z - q.z) < ROUND) n++;
    if (n >= MANY) { gone.add(q.s); old.push(q.s); }
  }
  const towns = dead(frame);
  if (towns.length) for (const q of all) if (q.told < 9 && !gone.has(q.s) && !LIVED.test(String(q.s.props.class ?? '')) && !MACHINE.test(String(q.s.props['@geometry_source'] ?? '')) && towns.some((d) => Math.hypot(q.x - d.x, q.z - d.z) < d.r)) { gone.add(q.s); old.push(q.s); }
  if (gone.size) map.building = map.building.filter((s) => !gone.has(s));
  return old;
}

/** What is left of the ruins: a column to its half or whole here and there, the foot of a wall, all of one weathered stone. */
export function ruins(old: Shape[], plot: Plot, draw: Quad): void {
  const STONE = 1, tone = (k: number): number[] => [0.46, 0.42, 0.345].map((v) => Math.round(Math.sqrt(v * (0.8 + 0.4 * k)) * 255));
  const towns = dead(plot.frame), shown = facing(draw);
  for (const s of old) {
    const { x, z, area } = spot(s), town = area > STUMP ? towns.find((d) => Math.hypot(x - d.x, z - d.z) < d.r) : undefined;
    if (town) { roofless(s, town, plot, shown); continue; }
    const own = dice(s.id), tint = tone(dice(s.id, 'tint')), column = area < STUMP && area > 0.2;
    let p = Array.from({ length: s.p[0].length / 2 }, (_, i) => [s.p[0][i * 2], s.p[0][i * 2 + 1]]);
    const n = p.length;
    if (Math.hypot(p[0][0] - p[n - 1][0], p[0][1] - p[n - 1][1]) < 0.02) p.pop();
    const across = Math.sqrt(area / Math.PI), low = plot.ground(x, z), high = column ? (own > 0.9 ? 9 + 3 * dice(s.id, 'tall') : own > 0.6 ? 2 + 2.6 * dice(s.id, 'tall') : 0.4 + 0.9 * own) : area > WALL ? 0.35 + 0.5 * own : 0.5 + 2.2 * own * own;
    const post = (r0: number, r1: number, a: number, b: number): void => { const m = 12, at = (r: number, k: number, y: number): number[] => { const t = (k / m) * 2 * Math.PI; return [x + r * Math.cos(t), y, z + r * Math.sin(t)]; }; for (let k = 0; k < m; k++) { const f = (e: number): number[] => { const t = (e / m) * 2 * Math.PI; return [Math.cos(t), 0, Math.sin(t)]; }; draw([at(r0, k, a), at(r1, k, b), at(r1, k + 1, b), at(r0, k + 1, a)], -1e4, STONE, tint, 0, [f(k), f(k), f(k + 1), f(k + 1)]); draw([[x, b, z], [x, b, z], at(r1, k + 1, b), at(r1, k, b)], -1e4, STONE, tint); } };
    if (column) {
      const r = Math.min(0.75, Math.max(0.28, across * 0.8));
      post(r * 1.35, r * 1.35, low - 0.4, low + 0.3);
      post(r, r * (high > 6 ? 0.86 : 0.97), low + 0.3, low + 0.3 + high);
      if (high > 6) post(r * 0.9, r * 1.4, low + 0.3 + high, low + 0.3 + high + r * 1.5);
      continue;
    }
    if (turn(s.p[0]) < 0) p = p.reverse();
    const top = low + high, m = p.length;
    for (let i = 0; i < m; i++) { const a = p[i], b = p[(i + 1) % m]; draw([[a[0], low - 0.6, a[1]], [a[0], top, a[1]], [b[0], top, b[1]], [b[0], low - 0.6, b[1]]], -1e4, STONE, tint, 18); }
    for (let i = 0; i < m; i++) { const a = p[i], b = p[(i + 1) % m]; draw([[x, top, z], [x, top, z], [b[0], top, b[1]], [a[0], top, a[1]]], -1e4, STONE, tint, 18); }
  }
}

/** Four walls and no roof, worn down here and there, with a way in. */
function roofless(s: Shape, { high, stone }: { high: number; stone: number[] }, plot: Plot, shown: ReturnType<typeof facing>): void {
  const p: [number, number][] = [], k = 0.85 + 0.3 * dice(s.id, 'tint'), tint = stone.map((v) => Math.round(Math.sqrt(v * k) * 255)), cap = tint.map((v) => Math.min(255, Math.round(v * 1.04))), ring = s.p[0];
  for (let i = 0; i < ring.length; i += 2) if (!p.length || Math.hypot(ring[i] - p[p.length - 1][0], ring[i + 1] - p[p.length - 1][1]) > 0.5) p.push([ring[i], ring[i + 1]]);
  if (p.length > 2 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 0.5) p.pop();
  if (p.length < 3) return;
  if (turn(p.flat()) < 0) p.reverse();
  const n = p.length, L = p.map((a, i) => { const b = p[(i + 1) % n]; return Math.hypot(b[0] - a[0], b[1] - a[1]); }), door = L.indexOf(Math.max(...L)), whole = high * (0.55 + 0.6 * dice(s.id, 'high'));
  for (let i = 0; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n], l = L[i], ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, t = Math.min(0.75, l * 0.3), m = Math.max(1, Math.round(l / 3));
    const at = (u: number, w: number): [number, number] => [a[0] + ux * u - uz * w, a[1] + uz * u + ux * w]; // (`w`: inward)
    const top = (u: number): number => plot.ground(...at(u, 0.3)) + whole * (0.72 + 0.28 * Math.cos(u * 0.9 + 9 * dice(s.id, i)));
    const length = (u: number, v: number): void => {
      const o0 = at(u, 0), o1 = at(v, 0), i0 = at(u, t), i1 = at(v, t), y0 = top(u), y1 = top(v), foot = Math.min(plot.ground(...o0), plot.ground(...o1), plot.ground(...i0), plot.ground(...i1)) - 0.5;
      shown([uz, 0, -ux], [[o0[0], foot, o0[1]], [o0[0], y0, o0[1]], [o1[0], y1, o1[1]], [o1[0], foot, o1[1]]], -1e4, 1, tint, 14);
      shown([-uz, 0, ux], [[i0[0], foot, i0[1]], [i0[0], y0, i0[1]], [i1[0], y1, i1[1]], [i1[0], foot, i1[1]]], -1e4, 1, tint, 14);
      shown([0, 1, 0], [[o0[0], y0, o0[1]], [o1[0], y1, o1[1]], [i1[0], y1, i1[1]], [i0[0], y0, i0[1]]], -1e4, 1, cap, 14);
      for (const [q, r, y, d] of [[o0, i0, y0, -1], [o1, i1, y1, 1]] as const) shown([ux * d, 0, uz * d], [[q[0], foot, q[1]], [q[0], y, q[1]], [r[0], y, r[1]], [r[0], foot, r[1]]], -1e4, 1, tint, 14);
    };
    if (i === door && l > 2.4) { length(0, l / 2 - 0.5); length(l / 2 + 0.5, l); } else for (let j = 0; j < m; j++) length((l * j) / m, (l * (j + 1)) / m);
  }
}
