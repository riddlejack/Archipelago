// St Peter's dome in section: the measurements, in metres, for _holy-cities-dome.ts (the lab page
// /lab/holy-cities-dome/). x runs east from the dome's axis (the drawing looks north, so east is to the right), y up
// from the floor of the basilica. Feet only on screen; metres here because the plates are in metres.
//
// SOURCES (October 4, 2026). Every line of the building is traced in code by measurement from three plates of one
// measured survey, not copied; the elevation behind the cut is set out from dimensions read on the same plates.
//  1. Paul Letarouilly (1795-1855), completed by Alphonse Simil, "Le Vatican et la basilique de Saint-Pierre de Rome",
//     vol. 1, Paris: Vve A. Morel et Cie, 1882. Out of copyright (public domain: author died 1855, published 1882).
//     Scan: ETH-Bibliothek Zürich, e-rara, IIIF images at 5853 x 7608 px (https://www.e-rara.ch/i3f/v20/<id>/full/full/0/default.jpg):
//     - Pl. 22, "Coupe sur le Tambour et la Grande Coupole", page id 7007573,
//       https://www.e-rara.ch/zut/content/zoom/7007573 . Scale 1:125 ("Echelle de 0,008 mill. pour mètre"). Measured
//       at 93.57 px per metre from its scale bar (its 1 m ticks from 4 m to 12 m). Checks against the plate's own
//       written figures: a room in the drum's footing written 1.772 m wide measures 1.769 m between its walls; the
//       frieze over the pendentives (TV ES PETRVS...) stands 20.82 m from the axis, 41.64 m across, where the plate
//       writes 41.520 m and the Vatican gives 41.50 m for the inside of the dome (source 2).
//       Used for the drum and both shells, from the entablature over the pendentives up to the lantern's foot.
//     - Pl. 24, "Détails du tambour et de la lanterne de la grande coupole", right-hand figure "Coupe prise sur l'axe
//       principal de la lanterne", page id 7007575, https://www.e-rara.ch/zut/content/zoom/7007575 . Scale 1:125,
//       measured at 95.3 px per metre from its bar. Used for the lantern, from its ring up; set onto Pl. 22 by
//       matching the hatching of the ring the two plates share (axis to 3 px, height to 0.05 m).
//     - Pl. 7, "Coupe générale sur le grand axe de la Basilique de Saint-Pierre", page id 7007558,
//       https://www.e-rara.ch/zut/content/zoom/7007558 . Scale 1:500, measured at 22.97 px per metre from its bar.
//       Check: matching its hatched drum against Pl. 22's, the best fit has the two plates' scales within 1% of each
//       other. Used for everything below the drum (the floor, the crossing seen beyond, the arms' vaults cut at their
//       crowns) and for the height of the drum's foot above the floor: the foot of the entablature over the
//       pendentives is 47.05 m up (the same fit, to 0.2 m).
//  2. Vatican, "Dome and Lantern" (https://www.vatican.va/content/vatican/en/ra/cupolone-lanterna.html): internal
//     diameter 41.50 m, external diameter 58.90 m, globe 2.50 m across, cross 3.33 m high, external height from street
//     level to the top of the cross 133.30 m.
//  3. The section's plane is Pl. 7's: the basilica's long axis, looking north (the apse, west, to the left; the
//     nave and the square, east, to the right). The axis runs at 89.5° east of north: the length-weighted mean
//     bearing of the long edges of the basilica's footprint in OpenStreetMap (way 244159210, © OpenStreetMap
//     contributors, ODbL, read through Overpass on October 4, 2026).
//
// How the cut was traced (the first pass; what is drawn is RULED, set out again from the same plates, see there): on each scan the engraver's poché (fine diagonal hatching) was found first roughly, with a
// texture filter (the structure tensor's orientation and coherence), then exactly, by closing the gaps between the
// hatch lines along their normal and opening away the single lines of the elevation, kept only where the rough pass
// agreed; put into metres at each plate's own scale; opened and closed with a 0.3 m square (in the lantern 0.15 m, then 0.25 m), so
// nothing smaller than this drawing can show is kept; traced as outlines, simplified to 0.045 m (0.06 m in the lantern, 0.12 m on Pl. 7),
// edges over 0.35 m long and within 12° of level or plumb set level or plumb. Pl. 22's and Pl. 24's pieces are the right half (east),
// mirrored when drawn; Pl. 7's are whole. The plates do not agree to the metre at the top: Pl. 7 puts the top of the
// cross about 137 m above the floor, Pl. 22 with Pl. 24 at 132.75 m (436 ft); the Vatican gives 133.30 m from street
// level (source 2). Pl. 22 and Pl. 24 are followed, being drawn four times larger and carrying written figures.
//
// Heights used on the page, each measured as above:
//  - the inside gallery, the walkway on the cornice over the pendentives at the foot of the drum: 53.2 m (175 ft)
//    (the drum's foot at 47.05 m, from the fit of Pl. 22 to Pl. 7, plus Pl. 22's written entablature, 6.178 m);
//  - the outside gallery, the walkway round the foot of the lantern: 106.55 m (350 ft) (Pl. 24 and Pl. 22 agree).
// Left off, for want of a source I could check: the height of the roof terrace the lift reaches, and the number of
// steps between the galleries.
//
// What is approximate, said once: the outer shell is drawn continuous down to the drum (the plate leaves a small
// lucarne at its foot unhatched); the far half's pilasters, windows, ribs and panels are set out on a true cylinder
// and on the measured intrados from levels and widths read off Pl. 22, not traced one by one; the lantern's outside
// (columns, volutes, candelabra) is set out from Pl. 24 the same way, simplified; the crossing beyond is set out from
// levels and widths read off Pl. 7, simplified, with its sculpture and mosaics left out and its lettering drawn as a
// line; the glazing in the window the section passes through is placed by eye on Pl. 22.

/** One closed outline of cut masonry (x, y pairs, metres) and the plate it is traced from; '22' and '24' are the east
 *  half, drawn mirrored too. */
export interface Cut {
  src: '7' | '22' | '24';
  p: number[];
}

export const CUT: Cut[] = [
  { src: '24', p: [0.29,126.25,0.29,124.78,0.55,124.78,0.55,122.5,1.26,122.5,1.26,124.28,1.15,124.4,0.98,124.4,0.92,124.1,0.67,124.1,0.62,124.18,0.62,125.85,0.42,125.88,0.42,126.25] },
  { src: '24', p: [0.77,122.45,0.75,122.2,0.83,122.2,1.31,120.28,1.31,119.82,2,118.35,2,118.12,1.85,118,1.42,118,1.23,118.48,0.65,118.6,0.4,118.5,0.4,118.1,0.25,118.08,0.25,117.8,0.92,117.65,0.98,117.48,1.17,117.3,1.9,117.3,2.85,116.3,3.15,115.7,3.4,114.65,3.4,113.78,3.25,113.62,3.05,113.6,3.05,113.35,3.41,113.05,3.41,112.21,4.07,112.21,4.07,113.78,4.3,113.98,4.3,114.28,4.12,114.35,4.12,114.58,4,114.68,4,116.35,4.06,116.35,4.06,116.72,4.26,116.95,4.26,117.88,4.05,118.18,3.7,118.35,3.65,118.56,2.92,118.56,2.65,118.8,2.65,119.05,2.92,119.28,2.83,119.7,2.67,119.89,2.17,119.89,2,120.4,1.61,120.5,1.61,122.1,1.02,122.1,0.92,122.45] },
  { src: '24', p: [3.4,108.7,3.4,106.42,3.1,106.25,3.17,105.9,3.42,105.78,3.42,105.12,3.73,105.12,3.95,105.38,4.23,105.38,4.27,105.65,4.42,105.82,4.75,105.85,4.92,105.65,4.98,105.39,6.17,105.39,7.65,104.88,8.42,104.52,8.88,104.52,8.88,105,8.07,105.38,8.07,105.78,7.52,106.18,7.42,106.58,4.1,106.58,3.98,107,3.98,108.7] },
  { src: '22', p: [9.05,104.49,9,104.48,9.02,104.15,9.42,104.02,10.15,103.6,10.35,103.55,11.58,102.79,12.02,102.79,13.05,103.15,13.52,103.15,13.52,103.48,13.48,103.5,11.65,103.5,10.95,103.9,10.73,103.95,10.65,104.08,9.9,104.49] },
  { src: '22', p: [3.5,103.58,3.41,103.5,3.41,102.38,3.34,102.25,3.34,101.61,3.75,101.61,4.1,101.5,4.38,101.29,4.85,101.29,5.3,101.08,5.48,100.88,5.92,100.88,6.88,100.4,7.42,100.4,7.92,100.22,8.23,100.08,8.38,99.9,8.8,99.72,8.92,99.58,8.95,99.3,9.5,98.92,10.4,98.72,10.5,98.58,10.95,98.4,11.23,97.96,11.9,97.96,13.15,96.9,13.98,96.1,14.25,96.02,14.3,95.8,14.56,95.55,14.56,95.1,14.88,95,15.1,94.78,15.15,94.5,15.27,94.35,15.77,94.35,16.17,93.92,17.14,92.72,17.14,92.05,17.7,91.6,17.7,91.12,18.05,90.92,18.28,90.9,18.67,90.3,19.35,89.02,20.05,87.38,20.05,86.55,20.22,86.28,20.75,84.85,21.26,83.38,21.26,81.85,21.44,81.85,21.44,80.85,21.4,80.78,21.08,80.72,21.05,80.4,21.42,79.75,21.47,79.53,21.71,79.38,21.71,76.2,21.65,76.05,21.35,75.95,21.35,75.65,21.61,75.4,21.61,72.8,21.55,72.72,20.72,72.72,20.67,72.68,20.67,72.4,20.85,72.22,20.9,72.05,21.22,71.97,21.66,71.4,21.66,70.78,21.42,70.6,21.42,70.25,21.58,69.92,21.58,69.62,21.46,69.5,21.46,68.65,21.3,68.53,21.33,68.22,21.58,68.1,21.75,67.88,21.75,67.08,21.58,66.92,21.58,66.68,21.71,66.53,21.71,66.1,21.95,66,21.97,65.68,22.08,65.55,22.5,65.55,22.66,65.7,22.66,66.72,22.75,66.8,23.42,66.8,23.58,66.68,23.7,66.4,24.17,66.4,24.28,66.89,24.72,66.89,24.95,67.35,25.15,67.53,25.15,67.88,24.66,67.88,24.66,68.28,24.8,68.45,24.97,68.9,25.3,68.95,25.45,69.08,25.45,69.4,25.1,69.54,24.75,69.54,24.72,69.85,24.78,70.08,24.88,70.18,24.88,70.53,24.7,70.58,24.59,70.72,24.59,71.35,24.75,71.42,24.85,71.7,25.15,71.8,25.38,72.05,25.38,72.44,24.95,72.44,24.76,72.6,24.76,73.82,24.55,74.08,24.55,74.45,24.75,74.65,24.75,75,24.58,75.28,24.58,75.58,24.78,75.75,24.78,76.03,24.59,76.42,24.59,76.9,24.83,77.08,25.03,77.38,25.35,77.6,25.35,77.92,25.2,78.05,24.85,78.05,24.75,78.4,24.75,79.03,24.69,79.12,24.69,80.65,24.64,80.65,24.64,83.3,24.43,83.3,24.43,85.18,24.03,85.18,24.03,87.62,23.47,87.62,23.09,87.25,23.09,86.65,22.2,86.65,22.08,86.72,22.03,87.02,21.9,87.15,21.88,87.42,21.75,87.55,21.72,87.8,21.58,87.95,21.58,88.12,21.42,88.32,21.4,88.58,21.25,88.72,21.22,88.95,21.08,89.1,21.05,89.32,20.92,89.42,20.9,89.62,20.72,89.82,20.7,90.02,20.55,90.15,20.53,90.35,20.35,90.52,20.3,90.75,20.15,90.88,20.08,91.1,19.9,91.28,19.88,91.45,19.72,91.58,19.67,91.78,19.5,91.92,19.45,92.12,19.28,92.25,19.2,92.48,19.03,92.62,18.78,93.1,18.35,93.52,18.08,93.98,17.88,94.15,17.85,94.28,17.62,94.45,17.38,94.82,16.15,96.08,16.1,96.2,15.88,96.32,15.8,96.5,15.67,96.52,15.52,96.75,15.4,96.78,15.23,97.02,15.02,97.15,14.95,97.3,14.83,97.32,14.65,97.55,14.55,97.58,13.83,98.25,13.7,98.28,13.55,98.48,13.15,98.7,12.98,98.92,12.8,98.98,12.42,99.38,12.17,99.42,11.73,99.8,11.5,99.85,11.05,100.22,10.83,100.28,10.65,100.45,10.48,100.48,10.35,100.62,10.1,100.7,9.92,100.88,9.75,100.9,9.62,101.05,9.42,101.08,9.2,101.25,9.02,101.25,8.83,101.45,8.6,101.48,8.4,101.65,8.2,101.65,7.95,101.85,7.73,101.85,7.5,102.02,7.25,102.02,7.02,102.22,6.73,102.22,6.5,102.42,6.17,102.42,5.95,102.64,4,102.64,3.81,102.82,3.81,103.55] },
  { src: '22', p: [23.78,61.31,23.7,61.3,23.62,61.08,22.78,60.53,21.94,60.53,21.94,60.18,21.69,59.88,21.69,59.32,21.55,59.12,21.55,58.75,21.65,58.6,21.56,58.35,21.56,57.47,21.4,57.4,21.1,57.4,20.97,57.28,20.97,57.03,21.1,56.8,21.1,56,21.42,56,21.58,56.12,22.1,56.12,23,55.42,23.25,55.14,24.4,55.14,24.4,55.06,25.03,55.06,25.2,54.8,25.2,54.12,25.3,53.96,25.67,53.96,25.75,54.22,25.75,54.75,26.03,55.12,26.35,55.28,26.72,55.28,27.03,55.15,27.3,54.88,27.38,54.7,27.38,54.18,27.45,53.97,27.93,53.97,27.93,54.62,28.15,54.75,28.72,55.68,28.95,55.75,29,55.96,29.83,55.96,29.83,56.9,29.98,57.12,29.98,57.7,29.38,57.85,28.55,57.85,28.55,57.94,26.88,57.94,26.88,58.01,25.9,58.01,25.9,58.06,24.88,58.06,24.79,58.22,24.79,58.78,24.62,59,24.62,60.65,24.28,60.9,24.17,61.31] },
  { src: '22', p: [29.6,54.32,29.6,53.47,29.42,53.45,29.35,53.3,29.03,53.12,28.95,52.92,28.78,52.88,28.72,52.78,28.55,52.7,28.53,52.6,28.4,52.58,28.22,52.3,27.92,52.22,27.85,52.1,27.47,52.1,27.33,51.91,25.85,51.91,25.6,52.1,24.72,52.1,24.65,52.12,23.7,52.12,23.58,52.18,23.35,52.18,22.97,52.42,22.72,52.47,22.35,52.75,22.1,52.8,21.72,53.1,21.53,53.15,21.3,53.36,19.1,53.36,19.08,53.03,19.2,52.95,19.2,52.35,19.85,52.35,19.97,52.2,20.3,52.15,20.39,52.05,20.39,51.58,20.62,51.42,20.67,51.18,20.83,50.95,20.83,49.18,20.75,49.09,20.4,49.09,20.4,48.75,20.66,48.38,20.66,47.53,20.78,47.25,21.2,47.25,31.47,47.21,31.47,47.92,30.15,47.92,29.99,48.12,29.99,49.32,30.05,49.4,30.01,49.72,30.01,52.1,30.15,52.28,30.3,52.35,30.33,52.58,30.45,52.78,30.62,52.92,30.9,53.03,31.05,53.5,31.3,53.65,31.3,53.92,30.97,54.16,30.12,54.16,29.97,54.32] },
  { src: '7', p: [-45.99,-0.03,-45.99,-5.88,-45.32,-5.88,-45.32,-5.95,46,-5.95,46,-5.66,45.68,-5.66,45.68,-5.31,27.7,-5.31,27.7,-4.91,10.23,-4.91,9.9,-4.72,9.9,-3.97,9.58,-3.97,9.33,-4.88,8.98,-4.88,8.75,-4.2,-2.92,-4.2,-3.65,-3.96,-4.52,-3.96,-4.88,-3.44,-5.45,-3.44,-5.65,-4.12,-5.92,-4.38,-7.52,-4.38,-8.62,-4.85,-16.85,-4.85,-17.09,-4.55,-17.09,-3.8,-17.46,-3.8,-17.46,-4.43,-17.73,-4.72,-18.09,-4.6,-18.09,-2.97,-17.1,-2.43,-17.1,-0.97,-17.45,-0.61,-44.98,-0.61] },
  { src: '7', p: [-45.99,47.88,-45.99,45.9,-45.28,45.65,-44.52,45.82,-43.75,46.35,-43.22,46.24,-42.32,46.24,-41.15,45.75,-40.65,45.75,-40.35,46.19,-39.75,46.19,-38.8,45.65,-38.48,45.65,-37.75,46.18,-37.17,46.06,-36.17,46.06,-35.22,45.6,-34.88,45.6,-34.4,46.05,-33.65,46.05,-32.95,45.55,-32.48,45.55,-31.82,46.05,-31.25,45.98,-30.25,45.98,-29.48,45.7,-29.08,45.03,-28.78,45.03,-28.25,45.53,-26.72,45.14,-26.08,45.14,-25.82,45.55,-25.32,45.49,-24.48,45.49,-24,45.2,-22.95,44.9,-22.38,45.35,-21.85,45.35,-21.02,45.03,-20.8,45.88,-21.08,47.05,-31.52,47.05,-31.52,47.88] },
  { src: '7', p: [31.54,47,21.12,47.05,20.95,46.78,20.95,46,21.33,45.12,21.72,45.12,22.08,45.53,22.67,45.53,23.38,45.08,23.67,45.08,23.9,45.3,24.47,45.3,24.78,45.65,25.2,45.59,26.08,45.59,26.53,45.3,27.65,45,28,45.3,29.42,45.3,30,45.76,30.88,45.76,31.08,45.65,32.4,45.65,33.05,45.3,33.65,45.3,34.05,45.6,34.47,45.6,35.53,45.18,36.88,45.53,37.12,45.39,37.97,45.39,39,45.12,40.45,45.12,41.5,44.82,42.53,45.08,44.1,45.08,44.8,44.7,45.15,44.19,45.58,44.19,46,44.53,46,46.55,45.88,47] },
];

/** THE CUT AS DRAWN, ruled (second pass, October 4, 2026). The traced outlines above are the record and still load
 *  Poleni's chain; what is drawn is set out again from the same plates so that every straight run is one segment and
 *  every curve one true arc, with sharp corners. How:
 *  - Corners and straight runs read off the scans at 90 to 220 px per metre with a 0.1 m grid (Pl. 22's drum,
 *    footing, window and attic; Pl. 24's lantern; Pl. 7's floor and vaults), taking the edge of the engraver's hatching.
 *    Features under about 0.15 m (a fillet, a carved garland's edge) are merged into the run they sit on; a staircase
 *    cut in section is drawn by the line of its nosings, as a draughtsman draws stairs at this scale.
 *  - Curves fitted to points found by scanning the scans row by row and column by column for the hatched band (its
 *    first and last hatch line, plus 0.04 m to the bounding line). Each is a circle (centre x, y; radius; largest
 *    residual): the inner shell's inside -1.635, 78.98; 23.265 (the trace's fit, kept); the stair on its back
 *    -2.728, 77.526; 26.51 (the steps' mean line, +-0.1 m teeth); the outer shell's inside -3.824, 79.389; 28.027
 *    (0.036 m) and outside -3.552, 79.308; 28.599 (0.030 m), so the outer shell is 0.57 m thick between ribs, as the
 *    plate hatches it (the first pass's OUTER_SHELL below, kept for the chain, ran 0.1 to 0.35 m outside it); the spire's
 *    inside 27.603, 128.181; 27.495 (0.044 m) and outside 25.592, 127.321; 24.525 (0.018 m); the lantern's cupola
 *    0, 114.425; 3.356 (0.037 m). The console at the spire's foot is two arcs through points read at 200 px per metre.
 *  - Pieces the plates draw as one mass are one outline: the footing over the pendentives (Pl. 22) runs into the arm's
 *    vault cut at its crown (Pl. 7) at 47.05 m; the lantern's foot (Pl. 24) into the outer shell's top ring (Pl. 22);
 *    the lantern's upper walls, cupola and spire are one piece across the axis.
 *  - The vaults' soffits: each rise of the traced soffit above its mid level is a coffer, with one level for the ribs
 *    and one for the coffers (their medians: east 45.12 and 45.56 m, west 45.47 and 46.05 m), sides plumb.
 *  - The floor: Pl. 7 cuts the floor (hatched from about 0.5 m down to 0.9 m, under a band of paving it leaves
 *    plain) and the foundations; the grottoes between them are open, and their arcade is drawn beyond (the first pass
 *    had cut it). The cut is drawn from the floor's level, 0, on both sides of the confessio; the trace had the west
 *    side at the top of the hatching, 0.6 m lower.
 *  Against the traced vertices (Pl. 22 and 24, 498 points): median 0.03 m, 90% within 0.13 m; the largest departures
 *  are where the plate was followed instead of the trace (the spire's outside, up to 0.6 m; the stair's teeth; the eye's
 *  cornice). Path commands, metres: 'M' x y, 'L' x y, 'A' cx cy x y ccw (an arc about cx, cy to x, y; ccw 1 when
 *  counter-clockwise with y up), 'E' cx cy rx ry x y ccw (the same, elliptical), 'Z'. mirror: drawn on both sides. */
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

/** The inner face of the inner shell on the plane of the section (Pl. 22, from the traced cut, a running median of
 *  five): y, r pairs from 80 m to the eye. A circle fits it to 0.09 m (s.d.): centre 1.63 m across the axis at
 *  78.98 m, radius 23.26 m, so each half is struck from the far side of the axis and the dome is a little pointed. */
export const INTRADOS: number[] = [
  80.00,21.32, 80.25,21.40, 80.50,21.48, 80.75,21.55, 81.00,21.55, 81.25,21.55, 81.50,21.53, 81.75,21.50, 82.00,21.46, 82.25,21.40, 82.50,21.38, 82.75,21.32, 83.00,21.27, 83.25,21.23, 83.50,21.18, 83.75,21.12, 84.00,21.05, 84.25,20.98, 84.50,20.93, 84.75,20.85, 85.00,20.77, 85.25,20.71, 85.50,20.65, 85.75,20.56, 86.00,20.48, 86.25,20.38, 86.50,20.30, 86.75,20.25, 87.00,20.23, 87.25,20.15, 87.50,20.12, 87.75,20.02, 88.00,19.93, 88.25,19.79, 88.50,19.68, 88.75,19.57, 89.00,19.48, 89.25,19.34, 89.50,19.19, 89.75,19.05, 90.00,18.95, 90.25,18.81, 90.50,18.68, 90.75,18.52, 91.00,18.35, 91.25,17.88, 91.50,17.82, 91.75,17.62, 92.00,17.40, 92.25,17.39, 92.50,17.27, 92.75,17.21, 93.00,17.04, 93.25,16.82, 93.50,16.63, 93.75,16.40, 94.00,16.23, 94.25,16.02, 94.50,15.40, 94.75,15.22, 95.00,15.03, 95.25,14.67, 95.50,14.64, 95.75,14.53, 96.00,14.28, 96.25,13.98, 96.50,13.70, 96.75,13.45, 97.00,13.17, 97.25,12.88, 97.50,12.55, 97.75,12.28, 98.00,11.97, 98.25,11.25, 98.50,10.97, 98.75,10.55, 99.00,9.75, 99.25,9.35, 99.50,9.03, 99.75,8.99, 100.00,8.59, 100.25,8.07, 100.50,7.61, 100.75,6.54, 101.00,5.99, 101.25,5.22, 101.50,4.42, 101.75,3.55, 102.00,3.55, 102.25,3.52, 102.50,3.55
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

/** Under the floor east of the confessio (Pl. 7): the grottoes. The plate cuts the floor's slab over them and the
 *  foundations under them (both in RULED) and draws their arcade beyond: the arches' openings (from, to), their
 *  springing and crown, standing on the grottoes' floor. (floorLine: the first pass's floor either side of the
 *  confessio's opening, now the slab in RULED.) */
export const GROTTOES = {
  from: 9.5,
  floor: -4.6,
  arches: [[9.8, 14.6], [15.1, 19.9], [23.0, 27.8], [28.3, 33.1], [33.6, 38.4], [38.9, 43.8], [44.3, 49.1]],
  spring: -2.2,
  crown: -1.0,
  floorLine: [[-16.0, -4.8], [4.6, 9.5]],
};
