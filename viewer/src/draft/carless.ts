// TOWNS WITHOUT CARS: places whose streets no private car drives on or stands in, which the map rarely says (in Wengen it tells of a road for 18 tons and of
// nobody who is kept out). Written down by hand from what is well known of each; whoever knows another adds a line.
import type { TrafficLook } from '../road-doc';

type Way = /** small electric vans and carts, few of them */ 'carts' | /** bicycles, and a cart now and then */ 'bicycles' | /** nothing on wheels but handcarts */ 'feet';
const TOWNS: [lat: number, lon: number, km: number, way: Way][] = [
  // Switzerland, reached by train or cable car alone
  [46.6055, 7.9215, 1.6, 'carts'], [46.559, 7.8925, 1.2, 'carts'], [46.547, 7.891, 0.6, 'carts'], [46.0207, 7.7491, 1.8, 'carts'], [46.11, 7.928, 1.3, 'carts'], // Wengen, Mürren, Gimmelwald, Zermatt, Saas-Fee
  [46.39, 8.064, 1.2, 'carts'], [46.379, 8.029, 1.2, 'carts'], [46.941, 8.999, 1.2, 'carts'], [46.977, 8.663, 1.2, 'carts'], // Bettmeralp, Riederalp, Braunwald, Stoos
  // the Mediterranean
  [45.4375, 12.337, 1.6, 'feet'], [45.458, 12.353, 0.9, 'feet'], [45.4855, 12.417, 0.6, 'feet'], [37.3495, 23.466, 1.5, 'feet'], [42.641, 18.1085, 0.3, 'feet'], [42.685, 17.943, 1.2, 'carts'], // Venice, Murano, Burano, Hydra, Dubrovnik within its walls, Lopud
  [34.064, -4.976, 0.7, 'feet'], [43, 6.204, 1.5, 'bicycles'], [48.636, -1.511, 0.4, 'feet'], [48.847, -2.998, 2, 'bicycles'], // Fès el-Bali, Porquerolles, Mont-Saint-Michel, Bréhat
  // the North Sea, the Channel and the Baltic
  [49.432, -2.36, 2.5, 'bicycles'], [54.181, 7.887, 1.5, 'carts'], [53.679, 6.996, 4, 'bicycles'], [53.745, 7.483, 3, 'bicycles'], [53.772, 7.696, 2.5, 'bicycles'], [53.79, 7.899, 3, 'bicycles'], [53.729, 7.371, 2, 'bicycles'], [54.567, 13.11, 5, 'bicycles'], // Sark, Helgoland, Juist, Langeoog, Spiekeroog, Wangerooge, Baltrum, Hiddensee
  // America
  [45.861, -84.62, 3.5, 'bicycles'], [40.647, -73.157, 2, 'bicycles'], [43.62, -79.378, 2.2, 'bicycles'], [-22.762, -43.108, 1.3, 'bicycles'], [-23.14, -44.168, 1, 'feet'], [-13.38, -38.913, 1, 'feet'], // Mackinac Island, Ocean Beach, the Toronto Islands, Paquetá, Abraão, Morro de São Paulo
  // Africa, Asia and Australia
  [-2.269, 40.902, 1, 'feet'], [-8.35, 116.039, 1.7, 'bicycles'], [-8.351, 116.057, 1, 'bicycles'], [-8.359, 116.082, 1, 'bicycles'], [7.74, 98.774, 1.3, 'feet'], [22.209, 114.029, 1.6, 'bicycles'], [22.226, 114.112, 1.5, 'carts'], [24.447, 118.064, 1.1, 'carts'], [40.86, 29.12, 2.3, 'bicycles'], [-32.002, 115.517, 5, 'bicycles'], // Lamu, the three Gilis, Ko Phi Phi, Cheung Chau, Lamma, Gulangyu, Büyükada, Rottnest
];
const RIDDEN: Record<Way, TrafficLook['bodies']> = { carts: { van: 0.45, cargo_bike: 0.25, bicycle: 0.3 }, bicycles: { bicycle: 0.8, cargo_bike: 0.12, van: 0.08 }, feet: { bicycle: 1 } }, BUSY: Record<Way, number> = { carts: 0.12, bicycles: 0.3, feet: 0 };

/** Where nobody needs a curb to be safe from cars: a way of tar some five meters broad, walked on from wall to wall (the islands of bicycles keep theirs: Main Street on Mackinac is as broad as any). */
export const kerbless = (lat: number, lon: number): boolean => TOWNS.some(([a, o, km, way]) => way !== 'bicycles' && Math.hypot(a - lat, (o - lon) * Math.cos((lat * Math.PI) / 180)) * 111.2 < km);

/** What drives and stands there where a place has no cars, null nearly everywhere. */
export function carless(lat: number, lon: number): Partial<TrafficLook> | null {
  const t = TOWNS.find(([a, o, km]) => Math.hypot(a - lat, (o - lon) * Math.cos((lat * Math.PI) / 180)) * 111.2 < km);
  return t ? { carless: true, full: 0, ridden: 0, busy: BUSY[t[3]], bodies: RIDDEN[t[3]], bodies_open: RIDDEN[t[3]] } : null;
}
