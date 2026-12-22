// Where the sun stands for a date and a place: the low-precision formulae of the Astronomical Almanac
// (mean longitude and anomaly, ecliptic longitude, obliquity, sidereal time), good to a few hundredths of a
// degree between 1950 and 2050, without refraction. Written here from the published formulae; no code ported.
//
// Checked against the marks the Australia island was set by: 2026-03-17T03:21:33Z at -38.6627, 143.0997 gives
// azimuth 341.6, altitude 51.3; 03:00:00Z gives 350.2, 52.3.

const RAD = Math.PI / 180;

export interface SunPosition {
  /** Compass bearing of the sun, degrees clockwise from north (0 to 360). */
  azimuth: number;
  /** Degrees above the horizon (negative at night). */
  altitude: number;
}

/** The sun's bearing and height for a UTC instant (an ISO string or a Date) at a latitude and longitude in degrees. */
export function sunPosition(utc: string | Date, lat: number, lon: number): SunPosition {
  const ms = (utc instanceof Date ? utc : new Date(utc)).getTime();
  if (!Number.isFinite(ms)) throw new Error(`island sun: not a date: ${String(utc)}`);
  const n = ms / 86400000 + 2440587.5 - 2451545.0; // days from J2000.0
  const L = 280.46 + 0.9856474 * n; // mean longitude
  const g = (357.528 + 0.9856003 * n) * RAD; // mean anomaly
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD; // ecliptic longitude
  const eps = (23.439 - 0.0000004 * n) * RAD; // obliquity
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const gmst = 280.46061837 + 360.98564736629 * n; // Greenwich mean sidereal time, degrees
  const ha = (gmst + lon) * RAD - ra; // local hour angle
  const phi = lat * RAD;
  const altitude = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha));
  const azimuth = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha));
  return { azimuth: ((azimuth / RAD) % 360 + 360) % 360, altitude: altitude / RAD };
}

/**
 * A compass bearing and a height as a unit vector in the island's world (metres, y up, the slab's far edge at -z
 * facing `upBearingDeg`): the direction from the ground toward the light.
 */
export function bearingToWorld(azimuthDeg: number, altitudeDeg: number, upBearingDeg: number): [number, number, number] {
  const a = (azimuthDeg - upBearingDeg) * RAD;
  const h = altitudeDeg * RAD;
  return [Math.cos(h) * Math.sin(a), Math.sin(h), -Math.cos(h) * Math.cos(a)];
}
