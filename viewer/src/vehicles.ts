// What goes on the roads: how big each kind is, which go on two wheels, and which of them comes next. The kinds are KINDS of
// photocopy/traffic_tables.py. Nothing here draws.
import { hash } from './roads';
import type { TrafficLook } from './road-doc';

/** length and width, metres */
export const SIZE: Record<string, [number, number]> = {
  sedan: [4.7, 1.86], suv: [4.65, 1.92], hatch: [4.1, 1.8], minivan: [4.95, 1.95], van: [5.7, 2], pickup: [5.7, 2.02], taxi: [4.7, 1.86], bus: [12, 2.55],
  city: [3.6, 1.65], wagon: [4.75, 1.84], suv_small: [4.4, 1.84], pickup_big: [5.9, 2.03], box_truck: [7.4, 2.3], truck: [9.6, 2.5], minibus: [5.4, 1.9], kei: [3.4, 1.48], keivan: [3.4, 1.48],
  rickshaw: [2.75, 1.35], cycle_rickshaw: [2.6, 1.15], motorcycle: [2.1, 0.78], scooter: [1.85, 0.7], bicycle: [1.75, 0.6], ebike: [1.8, 0.64], cargo_bike: [2.5, 0.8],
};
/** and where a country has a design of its own (vehicle-choice.ts), that one's */
const OWN: Record<string, Partial<typeof SIZE>> = { PH: { minibus: [6.65, 1.95], rickshaw: [2.3, 1.9] }, NG: { minibus: [4.75, 1.9] } }, USUAL = { ...SIZE };
export const sized = (cc: string): void => void Object.assign(SIZE, USUAL, OWN[cc.toUpperCase()]);
export const TWO = new Set(['motorcycle', 'scooter', 'bicycle', 'ebike', 'cargo_bike']);
export const PEDAL = new Set(['bicycle', 'ebike', 'cargo_bike', 'cycle_rickshaw']);
/** too long for a back street */
export const BIG = new Set(['bus', 'truck', 'box_truck']);

/** What stands in for a kind until there is a shape for it. Trams keep to rails, which no road here has yet. */
const LIKE: Record<string, string> = { city: 'hatch', wagon: 'hatch', suv_small: 'suv', pickup_big: 'pickup', box_truck: 'van', truck: 'van', minibus: 'van', kei: 'hatch', keivan: 'minivan', rickshaw: 'hatch', cycle_rickshaw: '', tram: '' };
/** The same shares, of kinds that can be drawn; what nothing stands in for is left out. `can` says what has a shape. */
export function drawn(shares: Record<string, number>, can: (kind: string) => boolean): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(shares)) { const as = can(k) ? k : LIKE[k] ?? ''; if (as && can(as)) out[as] = (out[as] ?? 0) + v; }
  return out;
}

/** By the shares given, always the same one for a seed; only among those that `fit`. */
export function kindOf(shares: Record<string, number>, seed: number, fit: (kind: string) => boolean = () => true): string | null {
  let sum = 0;
  for (const k in shares) if (fit(k)) sum += shares[k];
  let r = hash(seed, 611) * sum;
  for (const k in shares) if (fit(k) && (r -= shares[k]) < 0) return k;
  return null;
}

/** An old world says nothing of its traffic: what a town in the West has. */
export const PLAIN: Pick<TrafficLook, 'bodies' | 'bodies_open' | 'park_gap' | 'full' | 'against' | 'lane_discipline' | 'filter' | 'follow' | 'speed_town' | 'speed_open' | 'turn_on_red' | 'priority' | 'jaywalk' | 'walk_in_road' | 'open_shoulder_walk' | 'by_hour'> = {
  bodies: { sedan: 0.36, suv: 0.27, hatch: 0.2, van: 0.07, pickup: 0.04, minivan: 0.04, bus: 0.01, bicycle: 0.01 }, bodies_open: { sedan: 0.36, suv: 0.27, hatch: 0.18, van: 0.08, pickup: 0.08, minivan: 0.03 },
  park_gap: 0.9, full: 0.75, against: 0.03, lane_discipline: 0.88, filter: 0.3, follow: 1.6, speed_town: 45, speed_open: 85, turn_on_red: false, priority: 'main', jaywalk: 0.3, walk_in_road: 0.05, open_shoulder_walk: 0.05,
  by_hour: [[0.25, 0.15, 0.1, 0.08, 0.1, 0.2, 0.45, 0.8, 1, 0.9, 0.8, 0.8, 0.85, 0.85, 0.85, 0.9, 1, 1, 0.95, 0.8, 0.65, 0.5, 0.4, 0.3], [0.3, 0.2, 0.14, 0.1, 0.1, 0.12, 0.2, 0.32, 0.5, 0.68, 0.8, 0.88, 0.9, 0.86, 0.82, 0.8, 0.78, 0.74, 0.65, 0.54, 0.45, 0.4, 0.36, 0.32]],
};
