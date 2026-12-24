// The Holy Cities room's one sun: where the sun stood for a place and a UTC instant. Pure functions, no dependencies;
// the grounds, the passages and the rail's sundial all read this file.
//
// Method: the NOAA Solar Calculator's equations (NOAA Global Monitoring Laboratory, "Solar Calculation Details",
// https://gml.noaa.gov/grad/solcalc/calcdetails.html, its spreadsheets NOAA_Solar_Calculations_day.xls/_year.xls),
// which are Jean Meeus, Astronomical Algorithms (1991), chapters 25 and 28 (low-accuracy solar coordinates and the
// equation of time), with NOAA's piecewise approximation for atmospheric refraction. NOAA states the results are
// within a minute of time for sunrise and sunset at these latitudes; position is good to a few hundredths of a degree.
//
// Checked against the US Naval Observatory's Astronomical Applications API (https://aa.usno.navy.mil/data/api,
// read October 4, 2026): `celnav` gives the Sun's computed altitude Hc and azimuth Zn (geometric, centre of the disc),
// `rstt/oneday` the day's sunrise, sunset and civil twilight to the minute. The numbers, and this file's (run
// `node site/src/pages/photography/holy-cities/_sun.ts` to print them again; the checks are CHECKS below):
//
//   place and UTC instant                          USNO Hc     Zn        here alt   az        difference
//   41.90 N 12.46 E  2025-04-13 08:19:25           40.2155   118.5436    40.216   118.539   0.000  0.005
//   31.78 N 35.23 E  2025-02-07 10:11:37           42.8504   186.0712    42.851   186.060   0.001  0.011
//   43.77 N 11.26 E  2025-02-15 14:33:45           19.8146   228.4958    19.822   228.487   0.007  0.008
//   41.90 N 12.45 E  2025-04-13 16:22:28           15.1358   268.9890    15.140   268.989   0.004  0.000
//
//   41.90 N 12.46 E  13 April 2025 (UTC+2)   USNO rise 06:33  set 19:49  civil dusk 20:18   here 06:33  19:49  20:18
//   31.78 N 35.23 E  7 February 2025 (UTC+2) USNO rise 06:28  set 17:19  civil dusk 17:44   here 06:28  17:19  17:44
//
// Angles are degrees. Azimuth is clockwise from true north (east 90). Longitude is positive east.

const RAD = Math.PI / 180;
const sin = (d: number) => Math.sin(d * RAD);
const cos = (d: number) => Math.cos(d * RAD);
const tan = (d: number) => Math.tan(d * RAD);
const mod = (a: number, n: number) => ((a % n) + n) % n;

export interface SunPosition {
  /** Clockwise from true north, 0 to 360. */
  azimuth: number;
  /** Height of the disc's centre above the horizon with no atmosphere (what the USNO's Hc is). Negative: down. */
  altitude: number;
  /** The same as seen through the air (NOAA's refraction): about half a degree higher at the horizon. */
  apparent: number;
  /** The sun's declination. */
  declination: number;
  /** Equation of time, minutes. */
  eot: number;
}

/** Julian centuries since J2000.0 for an instant in ms since the Unix epoch (UTC; UT1 − UTC is under a second). */
const century = (ms: number) => (ms / 86400000 + 2440587.5 - 2451545) / 36525;

/** The sun's declination (degrees) and the equation of time (minutes) for an instant. */
function solar(ms: number): { declination: number; eot: number } {
  const T = century(ms);
  const L0 = mod(280.46646 + T * (36000.76983 + 0.0003032 * T), 360); // geometric mean longitude
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T); // mean anomaly
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T); // eccentricity of Earth's orbit
  const C = sin(M) * (1.914602 - T * (0.004817 + 0.000014 * T)) + sin(2 * M) * (0.019993 - 0.000101 * T) + sin(3 * M) * 0.000289;
  const omega = 125.04 - 1934.136 * T;
  const lambda = L0 + C - 0.00569 - 0.00478 * sin(omega); // apparent longitude
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60; // mean obliquity
  const eps = eps0 + 0.00256 * cos(omega);
  const declination = Math.asin(sin(eps) * sin(lambda)) / RAD;
  const y = tan(eps / 2) ** 2;
  const eot =
    (4 * (y * sin(2 * L0) - 2 * e * sin(M) + 4 * e * y * sin(M) * cos(2 * L0) - 0.5 * y * y * sin(4 * L0) - 1.25 * e * e * sin(2 * M))) / RAD;
  return { declination, eot };
}

/** NOAA's refraction, in degrees, for a geometric altitude in degrees. */
function refraction(alt: number): number {
  if (alt > 85) return 0;
  const t = tan(alt);
  if (alt > 5) return (58.1 / t - 0.07 / t ** 3 + 0.000086 / t ** 5) / 3600;
  if (alt > -0.575) return (1735 + alt * (-518.2 + alt * (103.4 + alt * (-12.79 + alt * 0.711)))) / 3600;
  return -20.772 / t / 3600;
}

/** The sun's direction and height at a place for a UTC instant (a Date, an ISO string with its zone, or ms). */
export function sunPosition(lat: number, lon: number, when: Date | string | number): SunPosition {
  const ms = typeof when === 'number' ? when : typeof when === 'string' ? Date.parse(when) : when.getTime();
  const { declination, eot } = solar(ms);
  const minutes = mod(ms / 60000, 1440); // minutes of the UTC day
  const tst = mod(minutes + eot + 4 * lon, 1440); // true solar time, minutes
  const ha = tst / 4 < 0 ? tst / 4 + 180 : tst / 4 - 180; // hour angle, degrees, negative before noon
  const cz = Math.max(-1, Math.min(1, sin(lat) * sin(declination) + cos(lat) * cos(declination) * cos(ha)));
  const zenith = Math.acos(cz) / RAD;
  const altitude = 90 - zenith;
  const den = cos(lat) * sin(zenith);
  let azimuth: number;
  if (Math.abs(den) < 1e-9) azimuth = lat > 0 ? 180 : 0;
  else {
    const a = Math.acos(Math.max(-1, Math.min(1, (sin(lat) * cz - sin(declination)) / den))) / RAD;
    azimuth = ha > 0 ? mod(a + 180, 360) : mod(540 - a, 360);
  }
  return { azimuth, altitude, apparent: altitude + refraction(altitude), declination, eot };
}

export interface SunDay {
  /** UTC instants in ms; null where the sun does not cross that height on the day (polar day or night). */
  sunrise: number | null;
  sunset: number | null;
  /** The end of civil twilight in the evening: the sun's centre 6° under the horizon. */
  civilDusk: number | null;
  /** Local apparent noon. */
  noon: number;
}

/**
 * Sunrise, sunset and civil dusk for the local calendar day `date` ("2025-04-13") at a place. Sunrise and sunset are
 * the upper limb on the horizon with standard refraction (zenith 90.833°), as NOAA and the USNO define them.
 */
export function sunDay(lat: number, lon: number, date: string): SunDay {
  const [y, m, d] = date.split('-').map(Number);
  // 12:00 local mean solar time on that date, as a UTC instant: the day's events are found round it.
  const mid = Date.UTC(y, m - 1, d, 12) - lon * 4 * 60000;
  const noonAt = (ms: number) => ms - (mod(ms / 60000 + solar(ms).eot + 4 * lon, 1440) - 720) * 60000;
  let noon = noonAt(mid);
  noon = noonAt(noon);
  const cross = (zenith: number, sign: 1 | -1): number | null => {
    let t = noon;
    for (let i = 0; i < 4; i++) {
      const dec = solar(t).declination;
      const c = cos(zenith) / (cos(lat) * cos(dec)) - tan(lat) * tan(dec);
      if (c < -1 || c > 1) return null;
      const haMin = (Math.acos(c) / RAD) * 4;
      const guess = noon + sign * haMin * 60000;
      t = noonAt(guess) + sign * haMin * 60000; // the equation of time at the event, not at noon
    }
    return t;
  };
  return { sunrise: cross(90.833, -1), sunset: cross(90.833, 1), civilDusk: cross(96, 1), noon };
}

/** The sun's height at local apparent noon for a declination and latitude (the meridian marks in St Peter's Square). */
export const noonAltitude = (lat: number, declination: number) => 90 - Math.abs(lat - declination);

// --- the checks against the US Naval Observatory (the header's table) -------------------------------------------------

export const CHECKS = {
  source: 'US Naval Observatory, Astronomical Applications API (celnav; rstt/oneday), https://aa.usno.navy.mil/data/api',
  positions: [
    { lat: 41.9, lon: 12.46, utc: '2025-04-13T08:19:25Z', hc: 40.215529, zn: 118.543624 },
    { lat: 31.78, lon: 35.23, utc: '2025-02-07T10:11:37Z', hc: 42.850375, zn: 186.071224 },
    { lat: 43.77, lon: 11.26, utc: '2025-02-15T14:33:45Z', hc: 19.814624, zn: 228.495834 },
    { lat: 41.9, lon: 12.45, utc: '2025-04-13T16:22:28Z', hc: 15.13579, zn: 268.989012 },
  ],
  days: [
    { lat: 41.9, lon: 12.46, date: '2025-04-13', tz: 2, rise: '06:33', set: '19:49', civilDusk: '20:18' },
    { lat: 31.78, lon: 35.23, date: '2025-02-07', tz: 2, rise: '06:28', set: '17:19', civilDusk: '17:44' },
  ],
} as const;

/** Runs the checks; returns the lines of a small report and whether every one is inside 0.05° and one minute. */
export function runChecks(): { ok: boolean; lines: string[] } {
  const lines: string[] = [];
  let ok = true;
  for (const c of CHECKS.positions) {
    const p = sunPosition(c.lat, c.lon, c.utc);
    const dAlt = Math.abs(p.altitude - c.hc);
    const dAz = Math.abs(p.azimuth - c.zn);
    if (dAlt > 0.05 || dAz > 0.05) ok = false;
    lines.push(`${c.lat} N ${c.lon} E ${c.utc}  USNO ${c.hc.toFixed(4)} ${c.zn.toFixed(4)}  here ${p.altitude.toFixed(3)} ${p.azimuth.toFixed(3)}  diff ${dAlt.toFixed(3)} ${dAz.toFixed(3)}`);
  }
  const hm = (ms: number | null, tz: number) => {
    if (ms === null) return 'none';
    const t = new Date(Math.round((ms + tz * 3600000) / 60000) * 60000);
    return `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
  };
  for (const c of CHECKS.days) {
    const s = sunDay(c.lat, c.lon, c.date);
    const got = [hm(s.sunrise, c.tz), hm(s.sunset, c.tz), hm(s.civilDusk, c.tz)];
    const want = [c.rise, c.set, c.civilDusk];
    const off = got.map((g, i) => Math.abs(Number(g.slice(0, 2)) * 60 + Number(g.slice(3)) - Number(want[i].slice(0, 2)) * 60 - Number(want[i].slice(3))));
    if (off.some((n) => !(n <= 1))) ok = false;
    lines.push(`${c.lat} N ${c.lon} E ${c.date}  USNO ${want.join(' ')}  here ${got.join(' ')}`);
  }
  return { ok, lines };
}

// `node _sun.ts` prints the checks (Node 22.18 or later strips the types).
declare const process: { argv: string[]; exitCode?: number } | undefined;
if (typeof process !== 'undefined' && process.argv?.[1]?.endsWith('_sun.ts')) {
  const r = runChecks();
  console.log(r.lines.join('\n'));
  console.log(r.ok ? 'all inside 0.05 degrees and one minute' : 'CHECK FAILED');
  if (!r.ok) process.exitCode = 1;
}
