// St Peter's dome in section: the measurements, in metres, for _climb.ts (the passage "Between the two shells").
// Copied on October 4, 2026 from the first thread's lab (site/src/pages/lab/_holy-cities-dome-data.ts), which holds the
// full account of how each figure was read; the traced first-pass outlines and the grottoes are left out. x runs east
// from the dome's axis (the drawing looks north, so east is to the right), y up from the floor of the basilica.
//
// SOURCES
//  1. Paul Letarouilly (1795-1855), completed by Alphonse Simil, "Le Vatican et la basilique de Saint-Pierre de Rome",
//     vol. 1, Paris: Vve A. Morel et Cie, 1882. Public domain. Scan: ETH-Bibliothek Zürich, e-rara.
//     - Pl. 22, "Coupe sur le Tambour et la Grande Coupole", https://www.e-rara.ch/zut/content/zoom/7007573 (1:125):
//       the drum and both shells, the passage through the drum's footing, the steps on the inner shell's back.
//     - Pl. 24, "Détails du tambour et de la lanterne de la grande coupole", https://www.e-rara.ch/zut/content/zoom/7007575:
//       the lantern, its walkway and balustrade.
//     - Pl. 7, "Coupe générale sur le grand axe de la Basilique", https://www.e-rara.ch/zut/content/zoom/7007558 (1:500):
//       everything below the drum, and the height of the drum's foot above the floor (47.05 m).
//  2. Vatican, "Dome and Lantern", https://www.vatican.va/content/vatican/en/ra/cupolone-lanterna.html : diameters,
//     133.30 m to the top of the cross, "A corridor between the two vaults permits access to the top of the dome".
//  3. The section's plane is the basilica's long axis, 89.5° east of north (OpenStreetMap way 244159210), looking north.
// The route Jack climbs, and what in it is from the plates and what is placed by me, is in _climb-route.ts.

export interface Ruled {
  name: string;
  mirror: boolean;
  d: (string | number)[];
}
export const RULED: Ruled[] = [
  { name: 'drum', mirror: true, d: ['M', 22.08, 65.55, 'L', 21.96, 65.66, 'L', 21.96, 66.02, 'L', 21.68, 66.12, 'L', 21.68, 68, 'L', 21.32, 68.22, 'L', 21.32, 68.55, 'L', 21.5, 68.62, 'L', 21.5, 70.7, 'L', 21.66, 70.8, 'L', 21.66, 71.4, 'L', 21.22, 71.97, 'L', 20.88, 72.08, 'L', 20.67, 72.4, 'L', 20.67, 72.72, 'L', 21.61, 72.72, 'L', 21.61, 75.4, 'L', 21.35, 75.62, 'L', 21.35, 75.95, 'L', 21.71, 76.1, 'L', 21.71, 79.4, 'L', 21.1, 80.35, 'L', 21.1, 80.72, 'L', 21.56, 80.783, 'A', -1.635, 78.98, 6, 100.957, 1, 'L', 3.36, 101.62, 'L', 3.36, 103.56, 'L', 3.81, 103.56, 'L', 3.81, 102.64, 'L', 5.761, 102.64, 'A', -2.728, 77.526, 22.162, 86.65, 0, 'L', 23.16, 86.65, 'L', 23.16, 86.964, 'A', -3.824, 79.389, 13, 101.805, 1, 'L', 13.75, 102.08, 'A', -3.552, 79.308, 23.692, 88.008, 0, 'L', 24.42, 84.3, 'L', 24.7, 83.6, 'L', 24.7, 79.15, 'L', 24.75, 79.1, 'L', 24.75, 78.1, 'L', 25.35, 77.95, 'L', 25.35, 77.6, 'L', 24.66, 77, 'L', 24.66, 73.95, 'L', 24.76, 73.85, 'L', 24.76, 72.52, 'L', 25.38, 72.44, 'L', 25.38, 71.95, 'L', 24.85, 71.6, 'L', 24.59, 71.38, 'L', 24.59, 70.7, 'L', 24.78, 70.62, 'L', 24.78, 69.54, 'L', 25.45, 69.42, 'L', 25.45, 69.05, 'L', 24.66, 68.28, 'L', 24.66, 67.88, 'L', 25.15, 67.88, 'L', 25.15, 67.45, 'L', 24.72, 66.89, 'L', 24.26, 66.89, 'L', 24.18, 66.4, 'L', 23.68, 66.4, 'L', 23.45, 66.8, 'L', 22.66, 66.8, 'L', 22.66, 65.65, 'L', 22.58, 65.55, 'Z'] },
  { name: 'pedestal', mirror: true, d: ['M', 21.1, 56.1, 'L', 21.1, 56.8, 'L', 20.97, 56.95, 'L', 20.97, 57.28, 'L', 21.1, 57.4, 'L', 21.6, 57.4, 'L', 21.6, 59.95, 'L', 21.94, 60.2, 'L', 21.94, 60.53, 'L', 22.78, 60.53, 'L', 23.66, 61.12, 'L', 23.72, 61.31, 'L', 24.17, 61.31, 'L', 24.62, 60.68, 'L', 24.62, 59, 'L', 24.79, 58.8, 'L', 24.79, 58.22, 'L', 24.9, 58.06, 'L', 29.45, 57.85, 'L', 29.98, 57.72, 'L', 29.98, 57.12, 'L', 29.83, 56.95, 'L', 29.83, 55.96, 'L', 29, 55.96, 'L', 27.93, 54.62, 'L', 27.93, 53.97, 'L', 27.4, 53.97, 'L', 27.4, 54.675, 'A', 26.565, 54.43, 25.73, 54.675, 1, 'L', 25.73, 53.96, 'L', 25.2, 53.96, 'L', 25.2, 54.85, 'L', 25, 55.1, 'L', 23.35, 55.12, 'L', 22.08, 56.1, 'Z'] },
  { name: 'footR', mirror: false, d: ['M', 20.68, 47.05, 'L', 20.68, 48.4, 'L', 20.4, 48.78, 'L', 20.4, 49.12, 'L', 20.83, 49.12, 'L', 20.83, 50.95, 'A', 19.56, 50.531, 20.39, 51.58, 1, 'L', 20.39, 52.12, 'L', 19.9, 52.35, 'L', 19.15, 52.35, 'L', 19.15, 53.36, 'L', 21.3, 53.36, 'L', 23.32, 52.13, 'L', 25.65, 52.13, 'L', 25.65, 51.92, 'L', 27.36, 51.92, 'L', 27.36, 52.13, 'L', 27.85, 52.13, 'L', 29.6, 53.47, 'L', 29.6, 54.32, 'L', 30.02, 54.32, 'L', 31.3, 54, 'L', 31.3, 53.62, 'L', 31.06, 53.55, 'L', 30.95, 53.05, 'L', 30, 52.1, 'L', 30, 47.95, 'L', 31.47, 47.95, 'L', 31.47, 47.05, 'L', 46, 47.05, 'L', 46, 45.12, 'L', 38.08, 45.12, 'L', 38.08, 45.56, 'L', 36.24, 45.56, 'L', 36.24, 45.12, 'L', 35.06, 45.12, 'L', 35.06, 45.56, 'L', 33.74, 45.56, 'L', 33.74, 45.12, 'L', 32.92, 45.12, 'L', 32.92, 45.56, 'L', 29.5, 45.56, 'L', 29.5, 45.12, 'L', 26.42, 45.12, 'L', 26.42, 45.56, 'L', 24.54, 45.56, 'L', 24.54, 45.12, 'L', 22.92, 45.12, 'L', 22.92, 45.56, 'L', 21.94, 45.56, 'L', 21.94, 45.12, 'L', 20.95, 45.12, 'L', 20.95, 46, 'L', 20.95, 47.05, 'Z'] },
  { name: 'footL', mirror: false, d: ['M', -20.68, 47.05, 'L', -20.68, 48.4, 'L', -20.4, 48.78, 'L', -20.4, 49.12, 'L', -20.83, 49.12, 'L', -20.83, 50.95, 'A', -19.56, 50.531, -20.39, 51.58, 0, 'L', -20.39, 52.12, 'L', -19.9, 52.35, 'L', -19.15, 52.35, 'L', -19.15, 53.36, 'L', -21.3, 53.36, 'L', -23.32, 52.13, 'L', -25.65, 52.13, 'L', -25.65, 51.92, 'L', -27.36, 51.92, 'L', -27.36, 52.13, 'L', -27.85, 52.13, 'L', -29.6, 53.47, 'L', -29.6, 54.32, 'L', -30.02, 54.32, 'L', -31.3, 54, 'L', -31.3, 53.62, 'L', -31.06, 53.55, 'L', -30.95, 53.05, 'L', -30, 52.1, 'L', -30, 47.92, 'L', -46, 47.92, 'L', -46, 45.47, 'L', -44.72, 45.47, 'L', -44.72, 46.05, 'L', -41.22, 46.05, 'L', -41.22, 45.47, 'L', -40.62, 45.47, 'L', -40.62, 46.05, 'L', -39.02, 46.05, 'L', -39.02, 45.47, 'L', -38.3, 45.47, 'L', -38.3, 46.05, 'L', -35.6, 46.05, 'L', -35.6, 45.47, 'L', -34.68, 45.47, 'L', -34.68, 46.05, 'L', -33.28, 46.05, 'L', -33.28, 45.47, 'L', -32.18, 45.47, 'L', -32.18, 46.05, 'L', -29.7, 46.05, 'L', -29.7, 45.47, 'L', -20.9, 45.47, 'L', -20.9, 45.9, 'L', -20.9, 47.05, 'Z'] },
  { name: 'lfoot', mirror: true, d: ['M', 3.4, 108.7, 'L', 3.98, 108.7, 'L', 3.98, 106.58, 'L', 7.42, 106.58, 'L', 7.52, 106.18, 'L', 8.88, 105.02, 'L', 11.58, 103.5, 'L', 13.5, 103.5, 'L', 13.5, 103.27, 'L', 11.62, 102.8, 'L', 8.42, 104.52, 'L', 6.15, 105.4, 'L', 4.97, 105.4, 'L', 4.97, 105.47, 'A', 4.61, 105.47, 4.25, 105.47, 1, 'L', 4.25, 105.38, 'L', 3.95, 105.38, 'L', 3.73, 105.12, 'L', 3.42, 105.12, 'L', 3.42, 105.8, 'L', 3.12, 105.95, 'L', 3.12, 106.28, 'L', 3.4, 106.45, 'Z'] },
  { name: 'lantern', mirror: false, d: ['M', 0, 118, 'L', 2.062, 118, 'A', 27.603, 128.181, 0.176, 126.25, 0, 'L', 0.44, 126.25, 'L', 0.44, 125.9, 'L', 0.6, 125.9, 'L', 0.6, 124.62, 'L', 1.12, 124.62, 'L', 1.236, 124.45, 'A', 25.592, 127.321, 2.093, 120.3, 1, 'A', 9.846, 130.506, 2.8, 119.8, 1, 'A', 2.599, 119.449, 2.66, 119.05, 0, 'L', 2.66, 118.8, 'L', 2.92, 118.6, 'L', 3.68, 118.6, 'L', 4.26, 117.95, 'L', 4.26, 116.95, 'L', 4.03, 116.7, 'L', 4.03, 114.65, 'L', 4.3, 114.32, 'L', 4.3, 113.98, 'L', 4.07, 113.8, 'L', 4.07, 112.21, 'L', 3.41, 112.21, 'L', 3.41, 113.05, 'L', 3.06, 113.32, 'L', 3.06, 113.62, 'L', 3.4, 113.8, 'L', 3.356, 114.425, 'A', 0, 114.425, 0, 117.781, 1, 'A', 0, 114.425, -3.356, 114.425, 1, 'L', -3.4, 113.8, 'L', -3.06, 113.62, 'L', -3.06, 113.32, 'L', -3.41, 113.05, 'L', -3.41, 112.21, 'L', -4.07, 112.21, 'L', -4.07, 113.8, 'L', -4.3, 113.98, 'L', -4.3, 114.32, 'L', -4.03, 114.65, 'L', -4.03, 116.7, 'L', -4.26, 116.95, 'L', -4.26, 117.95, 'L', -3.68, 118.6, 'L', -2.92, 118.6, 'L', -2.66, 118.8, 'L', -2.66, 119.05, 'A', -2.599, 119.449, -2.8, 119.8, 0, 'A', -9.846, 130.506, -2.093, 120.3, 1, 'A', -25.592, 127.321, -1.236, 124.45, 1, 'L', -1.12, 124.62, 'L', -0.6, 124.62, 'L', -0.6, 125.9, 'L', -0.44, 125.9, 'L', -0.44, 126.25, 'L', -0.176, 126.25, 'A', -27.603, 128.181, -2.062, 118, 0, 'L', 0, 118, 'Z'] },
  { name: 'floor', mirror: false, d: ['M', -46, 0, 'L', -4.8, 0, 'L', -4.8, -0.9, 'L', -17.2, -0.9, 'L', -17.2, -2.4, 'L', -18, -2.95, 'L', -18, -4.85, 'L', -8.7, -4.85, 'L', -7.55, -4.38, 'L', -5.9, -4.38, 'L', -5.55, -3.44, 'L', -4.88, -3.44, 'L', -4.55, -3.96, 'L', -3.65, -3.96, 'L', -2.92, -4.2, 'L', 9.5, -4.2, 'L', 9.5, -4.6, 'L', 46, -4.6, 'L', 46, -5.95, 'L', -46, -5.95, 'Z'] },
  { name: 'slabE', mirror: false, d: ['M', 4.6, 0, 'L', 46, 0, 'L', 46, -0.9, 'L', 4.6, -0.9, 'Z'] },
];

export const INTRADOS_ARC = { cx: -1.635, cy: 78.98, r: 23.265 };

/** The outer shell from the first lucarne down to the drum (Pl. 22, measured column by column on the scan; above the
 *  lucarne the traced cut of the lantern's ring carries it): its inner face and its outer face, x, y pairs; and the
 *  line of the outer ribs beyond the cut. The lucarne at its foot is filled across (see above). */
export const OUTER_SHELL = {
  inner: [13.6, 101.44, 14, 101.16, 15, 100.33, 16, 99.35, 17, 98.27, 17.5, 97.73, 18.5, 96.64, 19.5, 95.39, 20, 94.39, 20.5, 93.6, 21, 92.66, 21.5, 91.7, 22, 90.58, 22.5, 89.27, 22.9, 88.4, 23.25, 87.0],
  outer: [13.6, 102.5, 14, 102.22, 15, 101.42, 16, 100.52, 17, 99.53, 17.5, 99.01, 18.5, 97.92, 19.5, 96.65, 20, 95.86, 20.5, 95.12, 21, 94.34, 21.5, 93.46, 22, 92.51, 22.5, 91.49, 23, 90.32, 23.5, 89.0, 23.8, 88.0, 24.1, 86.6],
  rib: [8.0, 105.9, 8.5, 105.72, 9, 105.5, 10, 105.05, 11, 104.52, 11.5, 104.25, 14, 102.64, 15, 101.85, 16, 100.97, 17, 100.0, 17.5, 99.51, 20, 96.46, 20.5, 95.73, 21, 94.96, 21.5, 94.12, 22, 93.21, 22.5, 92.27, 23, 91.19, 23.5, 90.0, 24, 87.16, 24.5, 84.62, 24.9, 82.0, 25.1, 80.0, 25.2, 79.4],
};

/** Levels read on Pl. 22 (the drum and the dome inside; its left-hand chain gives the main ones in writing), metres. */
export const DRUM = {
  /** the entablature over the pendentives, with TV ES PETRVS... in its frieze: foot, architrave, frieze, cornice top */
  ring: { foot: 47.05, architrave: 48.9, frieze: 51.0, top: 53.23, r: 20.77 },
  /** the inside gallery: visitors walk on the ring's cornice, against the pedestal */
  gallery: 53.23,
  /** the drum inside: pedestal, the order of paired pilasters, its entablature, the attic */
  pedestal: { foot: 53.23, die: 54.0, cap: 56.6, top: 57.27, r: 21.04 },
  order: { base: 57.27, shaft: 58.2, capital: 69.6, entablature: 70.7, frieze: 71.4, cornice: 72.2, top: 72.83, r: 21.26 },
  attic: { foot: 72.83, panel: 73.6, panelTop: 75.6, top: 76.13 },
  /** the windows, sixteen, on the axes: the frame, the clear opening, the pediment's apex (Pl. 22 measures the opening
   *  5.18 m high, as written) */
  window: { frameFoot: 60.2, sill: 61.2, head: 66.5, frameTop: 67.3, apex: 69.3, frameHalf: 1.85, openHalf: 1.3 },
  /** each pair of pilasters: half the pair's spread between centres, and a pilaster's half-width */
  pilaster: { pairHalf: 0.975, half: 0.725 },
  /** the dome inside: the bands between the ribs, from the lunettes to the eye */
  bands: [76.13, 80.4, 80.9, 88.6, 89.3, 93.4, 97.6, 99.8, 101.5],
  lunetteTop: 80.4,
  roundel: { y: 95.5, ry: 2.0 },
  eye: { y: 101.8, r: 3.45 },
  /** a rib's half-width at its foot and at the eye */
  rib: { foot: 0.8, top: 0.32 },
  /** the drum outside, beyond the cut (the buttress and its columns, Pl. 22's right-hand edge) */
  outside: { face: 24.9, column: [27.2, 28.4], columnBehind: [25.9, 27.2], base: 59.6, shaft: 60.6, capital: 69.3, entablature: 70.9, frieze: 71.6, cornice: 72.6, top: 73.6, projection: 29.6, attic: 25.0, atticCornice: 78.6, atticTop: 79.4, atticProjection: 26.0 },
};

/** The lantern (Pl. 24, set on Pl. 22): inside radius, its windows' bands, the inner cupola, the outside order and
 *  the walkway round its foot, the ball and the cross. The cross's arms run north and south, so a section looking
 *  north sees it edge on, as Pl. 7 draws it. */
export const LANTERN = {
  r: 3.3,
  panel: 106.6,
  window: [108.3, 113.8],
  entablature: [113.8, 114.9],
  cupolaCrown: 118.8,
  columns: [3.8, 5.0],
  order: { base: 108.0, capital: 113.0, top: 114.0, cornice: 115.5, projection: 5.8 },
  candelabra: { x: [3.2, 4.4], y: [118.5, 120.5] },
  walk: 106.55,
  balustrade: { x: [6.4, 7.6], top: 107.7 },
  spireTop: 125.15,
  neck: [0.72, 125.15, 0.6, 126.0, 0.48, 127.0, 0.42, 127.7],
  ball: { y: 129.3, r: 1.25 },
  cross: { foot: 130.55, top: 132.75, arm: [131.0, 131.3], half: 0.09 },
};

/** The crossing beyond the cut, looking north (Pl. 7), right half; the left is its mirror. */
export const CROSSING = {
  /** the giant pilasters on the piers: shaft edges, base and capital */
  pilasters: [[10.4, 14.5], [19.0, 23.4], [26.2, 29.6]],
  base: 1.5,
  capital: [22.0, 25.6],
  /** the main entablature: architrave, frieze (lettered), cornice and its dentils, top */
  entablature: [25.6, 27.0, 29.4, 30.0, 30.4, 31.4],
  /** the north arch of the crossing: centre height, intrados radius, the archivolt's fascias */
  arch: { cy: 33.6, r: 10.0, fascias: [10.5, 11.3, 12.3] },
  /** the pendentives' roundels (drawn by the plate as upright ovals) */
  roundel: { x: 16.4, y: 41.0, rx: 3.6, ry: 5.3 },
  /** the niche and the relic balcony on each pier between its first two pilasters */
  niche: { x: [15.3, 18.3], foot: 1.5, spring: 9.0 },
  balcony: { x: [14.9, 18.7], y: [13.3, 14.8] },
  loggia: { x: [15.2, 18.4], foot: 15.0, spring: 22.0 },
  /** the openings between the second and third pilasters */
  door: { x: [23.6, 26.0], foot: 0.8, spring: 8.3 },
  upper: { x: [23.4, 26.2], foot: 15.3, spring: 22.4 },
  /** the arm's vault seen beyond its cut crown: the band of carving at its foot, then rows of coffers (bottom, top)
   *  and their columns (left, right), alternately narrow and wide */
  vaultBand: [32.2, 34.9],
  cofferRows: [[35.2, 36.6], [36.9, 38.6], [39.0, 42.7], [43.1, 44.9], [45.2, 46.5]],
  cofferCols: [[21.3, 23.5], [23.8, 27.2], [27.6, 29.9], [30.2, 33.6], [34.0, 36.2], [36.5, 39.9], [40.2, 42.4]],
  /** the first arch of the arm's arcade, beyond the third pilaster: springing, crown */
  arcade: { x: [30.6, 41.2], spring: 19.3, crown: 24.6 },
  /** the roof's balustrade over the arms, beyond */
  roof: { foot: 48.6, top: 52.6 },
};
