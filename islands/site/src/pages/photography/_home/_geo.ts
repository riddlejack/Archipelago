// Geometry for the photography homepage's globe and atlas: distance and bearing over the WGS84 ellipsoid, and
// points along a great circle for drawing a line. Pure functions; nothing here reads a room, the content set or the DOM.
//
// Distances are straight lines over the Earth's surface (geodesics) between two points, never a route travelled.
//
// Test values (run October 4, 2026):
// - Vienna 48.2082 N 16.3738 E to Abisko 68.35 N 18.85 E: 2,247.61 km on WGS84, initial bearing 2.65° (a little
//   east of north). The same pair on a sphere of mean radius 6,371.0088 km (haversine) is 2,243.91 km, the
//   "about 2,244 km" of the usual great-circle calculators; the ellipsoid is 3.7 km longer on this near-meridian line.
// - Vincenty's own published pair, Flinders Peak to Buninyong: 54,972.271 m, bearings 306°52'05.37" and
//   307°10'25.07"; geodesic() returns 54.972271 km, 306.86816° and 307.17363°.
// - One degree along the equator from 0,0: 111.319 km. One degree up the meridian from 0,0: 110.574 km.

export interface LatLon {
  lat: number;
  lon: number;
}

/** WGS84: semi-major axis in metres, and flattening. */
export const WGS84_A = 6378137;
export const WGS84_F = 1 / 298.257223563;
const WGS84_B = WGS84_A * (1 - WGS84_F);

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const norm360 = (deg: number) => ((deg % 360) + 360) % 360;

export interface Geodesic {
  /** Length of the geodesic, in kilometres. */
  km: number;
  /** Bearing on leaving `a`, degrees clockwise from north, 0 to 360. */
  bearing: number;
  /** Bearing on arriving at `b`, the same convention. */
  finalBearing: number;
}

/**
 * The geodesic from `a` to `b` on WGS84 by Vincenty's inverse formula (T. Vincenty, Survey Review 23, 1975):
 * accurate to well under a metre for every pair this site uses. It does not converge for points almost exactly
 * opposite each other on the globe; that throws rather than returning a wrong figure.
 */
export function geodesic(a: LatLon, b: LatLon): Geodesic {
  if (a.lat === b.lat && a.lon === b.lon) return { km: 0, bearing: 0, finalBearing: 0 };
  const L = (b.lon - a.lon) * RAD;
  const U1 = Math.atan((1 - WGS84_F) * Math.tan(a.lat * RAD));
  const U2 = Math.atan((1 - WGS84_F) * Math.tan(b.lat * RAD));
  const sinU1 = Math.sin(U1);
  const cosU1 = Math.cos(U1);
  const sinU2 = Math.sin(U2);
  const cosU2 = Math.cos(U2);

  let lambda = L;
  let sinLambda = 0;
  let cosLambda = 0;
  let sinSigma = 0;
  let cosSigma = 0;
  let sigma = 0;
  let cosSqAlpha = 0;
  let cos2SigmaM = 0;
  let converged = false;
  for (let i = 0; i < 200; i++) {
    sinLambda = Math.sin(lambda);
    cosLambda = Math.cos(lambda);
    sinSigma = Math.hypot(cosU2 * sinLambda, cosU1 * sinU2 - sinU1 * cosU2 * cosLambda);
    if (sinSigma === 0) return { km: 0, bearing: 0, finalBearing: 0 };
    cosSigma = sinU1 * sinU2 + cosU1 * cosU2 * cosLambda;
    sigma = Math.atan2(sinSigma, cosSigma);
    const sinAlpha = (cosU1 * cosU2 * sinLambda) / sinSigma;
    cosSqAlpha = 1 - sinAlpha * sinAlpha;
    // On the equator cosSqAlpha is 0 and the term drops out.
    cos2SigmaM = cosSqAlpha === 0 ? 0 : cosSigma - (2 * sinU1 * sinU2) / cosSqAlpha;
    const C = (WGS84_F / 16) * cosSqAlpha * (4 + WGS84_F * (4 - 3 * cosSqAlpha));
    const next = L + (1 - C) * WGS84_F * sinAlpha * (sigma + C * sinSigma * (cos2SigmaM + C * cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM)));
    const step = Math.abs(next - lambda);
    lambda = next;
    if (step < 1e-12) {
      converged = true;
      break;
    }
  }
  if (!converged) throw new Error(`geodesic: no convergence between ${a.lat},${a.lon} and ${b.lat},${b.lon} (nearly opposite points)`);

  const uSq = (cosSqAlpha * (WGS84_A * WGS84_A - WGS84_B * WGS84_B)) / (WGS84_B * WGS84_B);
  const A = 1 + (uSq / 16384) * (4096 + uSq * (-768 + uSq * (320 - 175 * uSq)));
  const B = (uSq / 1024) * (256 + uSq * (-128 + uSq * (74 - 47 * uSq)));
  const deltaSigma =
    B *
    sinSigma *
    (cos2SigmaM +
      (B / 4) *
        (cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM) - (B / 6) * cos2SigmaM * (-3 + 4 * sinSigma * sinSigma) * (-3 + 4 * cos2SigmaM * cos2SigmaM)));
  const metres = WGS84_B * A * (sigma - deltaSigma);
  sinLambda = Math.sin(lambda);
  cosLambda = Math.cos(lambda);
  const bearing = Math.atan2(cosU2 * sinLambda, cosU1 * sinU2 - sinU1 * cosU2 * cosLambda);
  const finalBearing = Math.atan2(cosU1 * sinLambda, -sinU1 * cosU2 + cosU1 * sinU2 * cosLambda);
  return { km: metres / 1000, bearing: norm360(bearing * DEG), finalBearing: norm360(finalBearing * DEG) };
}

/** Straight-line distance over the Earth between two points, in kilometres (WGS84). */
export function distanceKm(a: LatLon, b: LatLon): number {
  return geodesic(a, b).km;
}

/** The bearing on leaving `a` for `b`, degrees clockwise from north, 0 to 360 (WGS84). */
export function initialBearing(a: LatLon, b: LatLon): number {
  return geodesic(a, b).bearing;
}

type Vec3 = [number, number, number];
const toVec = (p: LatLon): Vec3 => {
  const lat = p.lat * RAD;
  const lon = p.lon * RAD;
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
};
const toLatLon = (v: Vec3): LatLon => ({
  lat: Math.atan2(v[2], Math.hypot(v[0], v[1])) * DEG,
  lon: Math.atan2(v[1], v[0]) * DEG,
});

/**
 * The point a fraction `t` (0 at `a`, 1 at `b`) along the great circle between two points, on a sphere. For
 * drawing a line: on the scale of a map it is indistinguishable from the ellipsoid's geodesic, whose length
 * geodesic() gives. Longitude comes back in -180 to 180.
 */
export function greatCirclePoint(a: LatLon, b: LatLon, t: number): LatLon {
  const va = toVec(a);
  const vb = toVec(b);
  const dot = Math.min(1, Math.max(-1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]));
  const omega = Math.acos(dot);
  if (omega < 1e-12) return { lat: a.lat, lon: a.lon };
  const s = Math.sin(omega);
  const ka = Math.sin((1 - t) * omega) / s;
  const kb = Math.sin(t * omega) / s;
  return toLatLon([ka * va[0] + kb * vb[0], ka * va[1] + kb * vb[1], ka * va[2] + kb * vb[2]]);
}

/** `steps + 1` points along the great circle from `a` to `b`, both ends included, evenly spaced along it. */
export function greatCircle(a: LatLon, b: LatLon, steps = 64): LatLon[] {
  const n = Math.max(1, Math.round(steps));
  return Array.from({ length: n + 1 }, (_, i) => (i === 0 ? { lat: a.lat, lon: a.lon } : i === n ? { lat: b.lat, lon: b.lon } : greatCirclePoint(a, b, i / n)));
}
