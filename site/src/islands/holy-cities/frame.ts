// The Holy Cities island's frame: where the origin is on the earth and how a latitude and longitude become metres.
// See types.ts for the axes.

/** The obelisk's axis: the centroid of OpenStreetMap way 799694267 (Obelisco Vaticano), read October 7, 2026. */
export const ORIGIN = { lat: 41.9022401, lon: 12.4572610 };

const RAD = Math.PI / 180;
// WGS84: metres per degree at the origin's latitude (the meridian's and the parallel's radii of curvature).
const A = 6378137;
const E2 = 0.00669437999014;
const s = Math.sin(ORIGIN.lat * RAD);
const M_PER_LAT = ((A * (1 - E2)) / Math.pow(1 - E2 * s * s, 1.5)) * RAD;
const M_PER_LON = (A / Math.sqrt(1 - E2 * s * s)) * Math.cos(ORIGIN.lat * RAD) * RAD;

/** Metres east and north of the origin. */
export function enu(lat: number, lon: number): [number, number] {
  return [(lon - ORIGIN.lon) * M_PER_LON, (lat - ORIGIN.lat) * M_PER_LAT];
}
/** The frame's x and z (east, south) for a latitude and longitude. */
export function xz(lat: number, lon: number): [number, number] {
  const [e, n] = enu(lat, lon);
  return [e, -n];
}
/** A compass bearing (degrees clockwise from north) as a unit vector in x, z. */
export function bearing(deg: number): [number, number] {
  return [Math.sin(deg * RAD), -Math.cos(deg * RAD)];
}

/** The slab, in site coordinates (site(), below): metres along the axis from the obelisk, east positive, and metres
 *  south of it. From behind the apse to just past the mouth of the square, and a margin outside each arm of the
 *  colonnade: 256 m across by 550 m. */
export const SLAB = { a0: -425, a1: 125, s0: -128, s1: 128 } as const;

/** The middle of the basilica's front and of everything laid out on it (the middle door, the hanging, the altar's canopy,
 *  the fan over the steps, the crowd's aisle): metres south of the axis. Four openly licensed photographs taken square on
 *  to it (the log, rome-colour-2026-11-29), the LiDAR's fan and the arc of bollards at its foot (0.95 m by
 *  OpenStreetMap) all put it here; until November 29 the door stood 3.2 m south, the canopy at 0 and the fan at 8. */
export const AXIS_S = 0.9;
/** The dome's axis in x, z: the centroid of OpenStreetMap way 117968816 (Cupola di San Pietro; its lantern, way
 *  117968821, centres within 1.4 m of it), carried 2.3 m north across the axis with the whole basilica (November 29) so
 *  its front's middle stands on AXIS_S. */
export const DOME_AXIS: [number, number] = [-322.787, 7.041];
/** The floor of the basilica above the paving at the obelisk's foot, metres: the portico's threshold, SURVEYED (round
 *  three, October 8, 2026; levels.ts's header has the survey). The PST LiDAR of 2008 has the landing before the
 *  portico at 10.06 to 10.11 m in the open (first returns at along -180) and 10.18 to 10.32 m at the columns' line
 *  (the DTM at along -183 to -185); the first-return DSM's highest return at the lantern is 141.99 m, and Letarouilly's
 *  plates 22 and 24 put the cross's top 132.75 m above the floor, so the floor is at least 9.24 m (the cross is thin:
 *  a 1 m survey need not catch its top). The figure long printed for the cross above the ground (136.57 m) would make
 *  the floor 3.8 m above whatever ground it meant; with the 7.1 that stood here (the sagrato's foot) the cross would
 *  stop 2.1 m under the survey's own return. Every height taken from the plates is above this floor, so the whole
 *  church moves with this one number. */
export const FLOOR_Y = 10.2;

/** The axis the basilica, the obelisk and the square share: the bearing from the dome's axis to the obelisk, degrees
 *  clockwise from north (OpenStreetMap, the two centroids above; the line through the two fountains is square to it
 *  within 0.1°). */
export const AXIS_BEARING = 88.34;
const [AX, AZ] = bearing(AXIS_BEARING);
/** Site coordinates into the frame's x, z: `along` metres from the obelisk down the axis toward the east (the
 *  basilica is negative), `south` metres to the right of the axis for someone facing east. */
export function site(along: number, south: number): [number, number] {
  return [along * AX - south * AZ, along * AZ + south * AX];
}
/** The angle to turn something built along +x (east) so that it lies along the axis: radians about +y, as three.js
 *  rotates (counter-clockwise seen from above). */
export const AXIS_TURN = -Math.atan2(AZ, AX);
/** The dome's axis in site coordinates: metres along the axis (negative: west of the obelisk). */
export const DOME_ALONG = -Math.hypot(DOME_AXIS[0], DOME_AXIS[1]);
