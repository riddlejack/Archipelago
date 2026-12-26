// WHAT THE MAP CALLS A HOUSE AND IS NONE. Two kinds of it, and both stood before what people come to see.
//
// OUTLINES THAT ONLY A MACHINE SAW (photocopy/doubt.py). The map fills its gaps with what a program found in pictures from the air. Where few people have drawn houses these are
// mostly right; where they have drawn every one, what is added is what they left out on purpose, a round tree or a summer's tents: a block of flats before the Eiffel Tower.
//
// RUINS. In the Roman Forum the map has every stump of a column and every foot of a wall as a building without a height, and a village of yellow cottages stood there. They are
// stumps and walls of old stone here.
import type { Quad } from './quays';
import { dice, turn, within, type Plot, type Shape } from './plot';

const MACHINE = /ml building|open buildings/i, NEAR = 400, ENOUGH = 25, SHARE = 0.9;
const OPEN = /^(park|garden|grass|pedestrian|plaza|cemetery|forest|wood|playground|pitch|flowerbed|track|meadow|beach|sand|golf_course|recreation_ground|village_green)$/;
/** A stump of a column is no larger than this, a ruin's wall no larger than that, square metres; and so many stumps within so many metres are ruins, not one odd shed. */
const STUMP = 5, WALL = 60, MANY = 9, ROUND = 60;

interface Spot { s: Shape; x: number; z: number; area: number; told: number }
const spot = (s: Shape): Spot => { const p = s.p[0]; let x = 0, z = 0; for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; } return { s, x: (2 * x) / p.length, z: (2 * z) / p.length, area: Math.abs(turn(p)) / 2, told: Number(s.props.height ?? 0) || Number(s.props.num_floors ?? 0) * 3.2 }; };
/** Takes both out of the map's houses. Hands back the ruins, for whoever builds them of stone. */
export function doubtful(map: Plot['map']): Shape[] {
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
  if (gone.size) map.building = map.building.filter((s) => !gone.has(s));
  return old;
}

/** What is left of the ruins: a column to its half or whole here and there, the foot of a wall, all of one weathered stone. */
export function ruins(old: Shape[], plot: Plot, draw: Quad): void {
  const STONE = 1, tone = (k: number): number[] => [0.46, 0.42, 0.345].map((v) => Math.round(Math.sqrt(v * (0.8 + 0.4 * k)) * 255));
  for (const s of old) {
    const { x, z, area } = spot(s), own = dice(s.id), tint = tone(dice(s.id, 'tint')), column = area < STUMP && area > 0.2;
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
