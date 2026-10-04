// The sun's place in the sky at an instant, for the Wyoming room's range (no imports: it also runs in Node for
// the check against the pipeline's astronomy-engine, `pipeline/wyoming_range.py sun`).
//
// The low-precision solar position of Meeus, Astronomical Algorithms, chapter 25 (the one NOAA's calculator
// uses): geometric mean longitude and anomaly, the equation of centre, the apparent longitude with nutation and
// aberration, the true obliquity; apparent sidereal time at Greenwich (chapter 12); then hour angle to azimuth
// and altitude. Good to about 0.01 degree for these decades. Parallax (0.002 degree) is left out.
//
// Refraction is Saemundsson's formula for a true altitude, scaled for the air at the place (pressure and
// temperature): at 6,800 ft the air bends light about a quarter less than at the sea.

const RAD = Math.PI / 180;
const norm360 = (x: number) => ((x % 360) + 360) % 360;

export interface SunPos {
  /** degrees east of true north */
  az: number;
  /** true (airless) altitude of the centre, degrees */
  alt: number;
  /** apparent altitude, refracted, degrees */
  app: number;
  /** angular radius of the disc, degrees */
  radius: number;
}

/** Refraction (degrees) to add to a true altitude (degrees), for air at `kPa` and `tempC`. */
export function refraction(trueAlt: number, kPa = 78.6, tempC = 15): number {
  if (trueAlt < -1.5) return 0;
  const r = 1.02 / Math.tan((trueAlt + 10.3 / (trueAlt + 5.11)) * RAD) / 60;
  return r * (kPa / 101.0) * (283 / (273 + tempC));
}

/** The sun at an instant (ms since the Unix epoch, UTC) from a place (degrees; east longitude positive). */
export function sunAt(ms: number, lat: number, lon: number, kPa = 78.6, tempC = 15): SunPos {
  const jd = ms / 86400000 + 2440587.5;
  const T = (jd - 2451545.0) / 36525;
  const L0 = 280.46646 + T * (36000.76983 + T * 0.0003032);
  const M = (357.52911 + T * (35999.05029 - T * 0.0001537)) * RAD;
  const e = 0.016708634 - T * (0.000042037 + T * 0.0000001267);
  const C =
    (1.914602 - T * (0.004817 + T * 0.000014)) * Math.sin(M) +
    (0.019993 - T * 0.000101) * Math.sin(2 * M) +
    0.000289 * Math.sin(3 * M);
  const trueLon = L0 + C;
  const nu = M + C * RAD;
  const R = (1.000001018 * (1 - e * e)) / (1 + e * Math.cos(nu)); // astronomical units
  const omega = (125.04 - 1934.136 * T) * RAD;
  const lambda = (trueLon - 0.00569 - 0.00478 * Math.sin(omega)) * RAD;
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = (eps0 + 0.00256 * Math.cos(omega)) * RAD;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  // apparent sidereal time at Greenwich: the mean, plus the nutation in longitude along the equator
  const gmst = 280.46061837 + 360.98564736629 * (jd - 2451545.0) + T * T * (0.000387933 - T / 38710000);
  const gast = gmst - 0.00478 * Math.sin(omega) * Math.cos(eps);
  const H = (norm360(gast + lon) * RAD - ra + 4 * Math.PI) % (2 * Math.PI);
  const phi = lat * RAD;
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H)) / RAD;
  const az = norm360(Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) / RAD + 180);
  return { az, alt, app: alt + refraction(alt, kPa, tempC), radius: Math.atan(695700 / (R * 149597870.7)) / RAD };
}

/** Unit vector to a point of the sky, east-north-up. */
export function skyVector(az: number, alt: number): [number, number, number] {
  const a = az * RAD;
  const h = alt * RAD;
  return [Math.sin(a) * Math.cos(h), Math.cos(a) * Math.cos(h), Math.sin(h)];
}
