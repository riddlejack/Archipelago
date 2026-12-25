// STREETS THAT HAVE BEEN LOOKED AT: where a draft was opened on this street, looking this way, people who were shown it beside others said a visitor may be greeted
// with it. A town keeps such a view until a better one is found there; elsewhere the rules in `chosen` (make.ts) find one by themselves.
import type { Frame } from './frame';

const PROVEN: [lat: number, lon: number, yaw: number][] = [
  [39.95005, -75.1701, 94], // Walnut Street, Philadelphia
  [40.72738, -73.98471, 298], // Saint Marks Place, New York
  [64.14473, -21.92416, 294], // Laugavegur, Reykjavik
  [53.86814, 10.68633, 18], // Breite Straße, Lübeck
  [38.7115, -9.14288, 351], // Rua da Misericórdia, Lisbon
  [41.03172, 28.97608, 13], // İstiklal Caddesi, Istanbul
  [35.65999, 139.66734, 175], // 下北沢南口商店街, Tokyo
  [-33.92804, 18.41261, 212], // Kloof Street, Cape Town
  [-37.79844, 144.97892, 88], // Johnston Street, Melbourne
  [-13.51733, -71.97974, 140], // Plaza Kusipata, Cusco
  [31.62897, -7.9872, 99], // Placette Arrahba, Marrakech
  [-1.03882, 37.08358, 89], // Kenyatta Highway, Thika
  [45.51212, -122.62515, 260], // Southeast Hawthorne Boulevard, Portland
  [0.31513, 32.57435, 314], // Nakivubo Road, Kampala
  [40.01809, -105.27871, 156], // 13th Street, Boulder
  [33.41499, -111.83329, 90], // West Main Street, Mesa
  [41.75251, -88.16025, 282], // Appomattox Circle, Naperville
  [-34.58795, -58.42938, 130], // El Salvador at Jorge Luis Borges, Buenos Aires (chosen by eye: Thames is walls and trees)
];

/** Whether a view is one of them: near enough that a draft made round another middle still finds it. */
export function proven(frame: Frame): (v: { x: number; z: number; yaw: number }) => boolean {
  const here = PROVEN.filter(([la, lo]) => Math.abs(la - frame.lat) < 0.01 && Math.abs(lo - frame.lon) < 0.02).map(([la, lo, yaw]) => [...frame.plan(la, lo), yaw]);
  return (v) => here.some(([x, z, yaw]) => Math.hypot(v.x - x, v.z - z) < 14 && Math.abs(((v.yaw - yaw + 540) % 360) - 180) < 15);
}
