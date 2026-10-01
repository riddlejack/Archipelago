// The sun's altitude, the geomagnetic dipole and the auroral oval from Kp, for the Abisko room's
// night skies and its polar dial. Pure functions, no DOM.
//
// Sun: the NOAA solar position approximation (Spencer 1971 declination and equation of time),
// good to a few tenths of a degree, which is all a twilight colour needs.
//
// Geomagnetic coordinates: a centred dipole with its north pole at 80.8 N, 72.8 W (IGRF-14 for
// 2025.0, the dipole term). Dipole latitude, not corrected geomagnetic latitude: at Abisko the two
// differ by about a degree, and the dial says "approximate".
//
// The oval: the equatorward boundary of auroral electron precipitation as a linear function of Kp,
// A0 + a Kp degrees of magnetic latitude, from the DMSP F6 fits in Gussenhoven, Hardy and Heinemann
// (1987), "The equatorward boundary of auroral ion precipitation", J. Geophys. Res. 92(A4),
// 3273-3283, Table 2 (electrons), which covers 17 to 21 and 04 to 07 MLT. Between the fitted
// sectors (across midnight, where Abisko's nights fall, and across the day side) the coefficients are
// interpolated linearly in MLT; that is this page's approximation, not the paper's, so the dial says
// "approximate, from Kp".

const DEG = Math.PI / 180;
export const DIPOLE_POLE = { lat: 80.8, lon: -72.8 };
/** Table 2 (electrons): sector centre MLT (h), A0 (deg), a (deg per Kp). */
export const OVAL_FITS: [number, number, number][] = [
  [4.5, 65.9, -1.68],
  [5.5, 66.7, -1.62],
  [6.5, 67.5, -1.57],
  [17.5, 72.5, -1.45],
  [18.5, 70.6, -1.16],
  [19.5, 71.4, -2.01],
  [20.5, 68.8, -1.17],
];
export const OVAL_CITE = 'Gussenhoven, Hardy and Heinemann (1987), J. Geophys. Res. 92, 3273, Table 2';

/** Sun altitude and azimuth (degrees) at an instant and place. */
export function sunAltAz(ms: number, lat: number, lon: number): { alt: number; az: number } {
  const d = new Date(ms);
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  const doy = Math.floor((ms - start) / 86400000);
  const hour = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
  const g = ((2 * Math.PI) / 365) * (doy + (hour - 12) / 24);
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl =
    0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const tst = hour * 60 + eqt + 4 * lon;
  const ha = (tst / 4 - 180) * DEG;
  const phi = lat * DEG;
  const cosZ = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(ha);
  const z = Math.acos(Math.max(-1, Math.min(1, cosZ)));
  const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi));
  return { alt: 90 - z / DEG, az: (az / DEG + 180 + 360) % 360 };
}

/** Subsolar point (lat, lon) at an instant. */
export function subsolar(ms: number): { lat: number; lon: number } {
  // The point where the sun is at the zenith: declination and the longitude of local apparent noon.
  const d = new Date(ms);
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  const doy = Math.floor((ms - start) / 86400000);
  const hour = d.getUTCHours() + d.getUTCMinutes() / 60;
  const g = ((2 * Math.PI) / 365) * (doy + (hour - 12) / 24);
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl =
    0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const lon = -15 * (hour - 12 + eqt / 60);
  return { lat: decl / DEG, lon: ((lon + 540) % 360) - 180 };
}

type V3 = [number, number, number];
const toVec = (lat: number, lon: number): V3 => [Math.cos(lat * DEG) * Math.cos(lon * DEG), Math.cos(lat * DEG) * Math.sin(lon * DEG), Math.sin(lat * DEG)];
const toLatLon = (v: V3) => ({ lat: Math.asin(Math.max(-1, Math.min(1, v[2]))) / DEG, lon: Math.atan2(v[1], v[0]) / DEG });

/** Rotation taking geographic vectors to the dipole frame (z along the dipole pole). */
function dipoleFrame(): { toMag: (v: V3) => V3; toGeo: (v: V3) => V3 } {
  const p = DIPOLE_POLE;
  const t = (90 - p.lat) * DEG;
  const l = p.lon * DEG;
  // rotate by -lon about z, then by -colat about y
  const toMag = (v: V3): V3 => {
    const x1 = Math.cos(l) * v[0] + Math.sin(l) * v[1];
    const y1 = -Math.sin(l) * v[0] + Math.cos(l) * v[1];
    const z1 = v[2];
    return [Math.cos(t) * x1 - Math.sin(t) * z1, y1, Math.sin(t) * x1 + Math.cos(t) * z1];
  };
  const toGeo = (m: V3): V3 => {
    const x1 = Math.cos(t) * m[0] + Math.sin(t) * m[2];
    const z1 = -Math.sin(t) * m[0] + Math.cos(t) * m[2];
    const y1 = m[1];
    return [Math.cos(l) * x1 - Math.sin(l) * y1, Math.sin(l) * x1 + Math.cos(l) * y1, z1];
  };
  return { toMag, toGeo };
}
const FRAME = dipoleFrame();

export function toDipole(lat: number, lon: number): { lat: number; lon: number } {
  return toLatLon(FRAME.toMag(toVec(lat, lon)));
}
export function fromDipole(mlat: number, mlon: number): { lat: number; lon: number } {
  return toLatLon(FRAME.toGeo(toVec(mlat, mlon)));
}

/** Equatorward edge of the oval at magnetic local time `mlt` (hours) for a Kp value, dipole degrees. */
export function ovalEdge(kp: number, mlt: number): number {
  const m = ((mlt % 24) + 24) % 24;
  const f = OVAL_FITS;
  const n = f.length;
  for (let i = 0; i < n; i++) {
    const a = f[i];
    const b = f[(i + 1) % n];
    const t0 = a[0];
    const t1 = b[0] > t0 ? b[0] : b[0] + 24;
    const mm = m >= t0 ? m : m + 24;
    if (mm >= t0 && mm <= t1) {
      const k = (mm - t0) / (t1 - t0);
      return a[1] + (b[1] - a[1]) * k + (a[2] + (b[2] - a[2]) * k) * kp;
    }
  }
  return f[0][1] + f[0][2] * kp;
}

/** The oval's equatorward edge as geographic points at an instant, one per 5 degrees of MLT. */
export function ovalRing(ms: number, kp: number): { lat: number; lon: number }[] {
  const sun = subsolar(ms);
  const sunMlon = toDipole(sun.lat, sun.lon).lon;
  const out: { lat: number; lon: number }[] = [];
  for (let k = 0; k <= 72; k++) {
    const mlt = (k / 72) * 24;
    // MLT 12 faces the sun: mlon = sunMlon + (mlt - 12) * 15
    const mlon = sunMlon + (mlt - 12) * 15;
    out.push(fromDipole(ovalEdge(kp, mlt), mlon));
  }
  return out;
}

/** Magnetic local time (hours) of a place at an instant. */
export function mltAt(ms: number, lat: number, lon: number): number {
  const sun = subsolar(ms);
  const d = toDipole(lat, lon).lon - toDipole(sun.lat, sun.lon).lon;
  return ((((d / 15 + 12) % 24) + 24) % 24);
}

/** Great-circle distance in km. */
export function km(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p1 = lat1 * DEG;
  const p2 = lat2 * DEG;
  const h = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(((lon2 - lon1) * DEG) / 2) ** 2;
  return 2 * 6371.0 * Math.asin(Math.sqrt(h));
}
