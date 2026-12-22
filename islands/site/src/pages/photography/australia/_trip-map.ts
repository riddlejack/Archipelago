// The trip map's arithmetic (_TripMap.astro draws it), and the one call the room needs to move its dot.
//
// The map is the azimuthal equidistant projection on a sphere, centred on Melbourne, that pipeline/australia_tripmap.py
// drew the coast and the relief in (_tripmap.json carries the parameters; nothing here is typed twice). Its one useful
// property: a straight line from Melbourne on the map is the shortest path over the Earth and is at true scale, so the
// straight-line distances from Melbourne can be drawn as plain lines.
//
// Client side, this file is imported only for setTripMapPlace (it imports no data).

export type TripPlace = 'melbourne' | 'coast' | 'mountains';
export const TRIP_PLACES: readonly TripPlace[] = ['melbourne', 'coast', 'mountains'];

export interface TripProjection {
  lat0: number;
  lon0: number;
  radius_m: number;
  frame_m: { west: number; south: number; east: number; north: number };
  width: number;
  height: number;
}

const rad = (d: number) => (d * Math.PI) / 180;

/** Longitude and latitude to the map's own units (x right, y down), as the pipeline projected the coast. */
export function project(p: TripProjection, lon: number, lat: number): [number, number] {
  const p0 = rad(p.lat0);
  const ph = rad(lat);
  const dl = rad(lon - p.lon0);
  const cc = Math.sin(p0) * Math.sin(ph) + Math.cos(p0) * Math.cos(ph) * Math.cos(dl);
  const c = Math.acos(Math.max(-1, Math.min(1, cc)));
  const k = c < 1e-12 ? 1 : c / Math.sin(c);
  const x = p.radius_m * k * Math.cos(ph) * Math.sin(dl);
  const y = p.radius_m * k * (Math.cos(p0) * Math.sin(ph) - Math.sin(p0) * Math.cos(ph) * Math.cos(dl));
  const u = p.width / (p.frame_m.east - p.frame_m.west);
  return [(x - p.frame_m.west) * u, (p.frame_m.north - y) * u];
}

/** Map units per metre (the scale is true from the centre outward, and to within 0.3 % across the frame). */
export const unitsPerMetre = (p: TripProjection) => p.width / (p.frame_m.east - p.frame_m.west);

/** The distance in a straight line over the Earth, in km: Vincenty's inverse on the WGS84 ellipsoid. */
export function geodesicKm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const a = 6378137;
  const f = 1 / 298.257223563;
  const b = a * (1 - f);
  const L = rad(lon2 - lon1);
  const U1 = Math.atan((1 - f) * Math.tan(rad(lat1)));
  const U2 = Math.atan((1 - f) * Math.tan(rad(lat2)));
  const sinU1 = Math.sin(U1), cosU1 = Math.cos(U1), sinU2 = Math.sin(U2), cosU2 = Math.cos(U2);
  let lambda = L;
  let sinS = 0, cosS = 0, sigma = 0, cos2A = 0, cos2Sm = 0;
  for (let i = 0; i < 200; i++) {
    const sinL = Math.sin(lambda), cosL = Math.cos(lambda);
    sinS = Math.hypot(cosU2 * sinL, cosU1 * sinU2 - sinU1 * cosU2 * cosL);
    if (sinS === 0) return 0;
    cosS = sinU1 * sinU2 + cosU1 * cosU2 * cosL;
    sigma = Math.atan2(sinS, cosS);
    const sinA = (cosU1 * cosU2 * sinL) / sinS;
    cos2A = 1 - sinA * sinA;
    cos2Sm = cos2A ? cosS - (2 * sinU1 * sinU2) / cos2A : 0;
    const C = (f / 16) * cos2A * (4 + f * (4 - 3 * cos2A));
    const prev = lambda;
    lambda = L + (1 - C) * f * sinA * (sigma + C * sinS * (cos2Sm + C * cosS * (-1 + 2 * cos2Sm * cos2Sm)));
    if (Math.abs(lambda - prev) < 1e-12) break;
  }
  const u2 = (cos2A * (a * a - b * b)) / (b * b);
  const A = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
  const B = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const dS = B * sinS * (cos2Sm + (B / 4) * (cosS * (-1 + 2 * cos2Sm * cos2Sm) - (B / 6) * cos2Sm * (-3 + 4 * sinS * sinS) * (-3 + 4 * cos2Sm * cos2Sm)));
  return (b * A * (sigma - dS)) / 1000;
}

/**
 * Move the dot: every trip map on the page (or the one given) to a place. The dot glides there by a CSS transition
 * (none under reduced motion); setting the attribute data-place on the figure does the same.
 */
export function setTripMapPlace(place: TripPlace, root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('[data-trip-map]').forEach((el) => {
    if (el.dataset.place !== place) el.dataset.place = place;
  });
}
