// Where the sun and moon stand (the same series as photocopy/geo.py).
const R = Math.PI / 180;
const wrap = (d: number) => ((d % 360) + 360) % 360;

function altaz(ra: number, dec: number, lat: number, lon: number, d: number): [number, number] {
  const h = wrap(280.46061837 + 360.98564736629 * d + lon) * R - ra, la = lat * R;
  const alt = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(h));
  const az = Math.atan2(-Math.cos(dec) * Math.sin(h), Math.sin(dec) * Math.cos(la) - Math.cos(dec) * Math.sin(la) * Math.cos(h));
  return [alt / R, wrap(az / R)];
}

export function sun(lat: number, lon: number, ms: number): { alt: number; az: number } {
  const d = ms / 86400000 + 2440587.5 - 2451545, g = wrap(357.529 + 0.98560028 * d) * R, q = wrap(280.459 + 0.98564736 * d);
  const lam = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R, e = (23.439 - 0.00000036 * d) * R;
  let [alt, az] = altaz(Math.atan2(Math.cos(e) * Math.sin(lam), Math.cos(lam)), Math.asin(Math.sin(e) * Math.sin(lam)), lat, lon, d);
  if (alt > -1) alt += 1.02 / Math.tan((alt + 10.3 / (alt + 5.11)) * R) / 60;
  return { alt, az };
}

export function moon(lat: number, lon: number, ms: number): { alt: number; az: number; lit: number } {
  const d = ms / 86400000 + 2440587.5 - 2451545;
  const lm = wrap(218.316 + 13.176396 * d) * R, m = wrap(134.963 + 13.064993 * d) * R, f = wrap(93.272 + 13.22935 * d) * R;
  const lam = lm + 6.289 * R * Math.sin(m), b = 5.128 * R * Math.sin(f), e = 23.439 * R;
  const ra = Math.atan2(Math.sin(lam) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(lam));
  const dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(lam));
  let [alt, az] = altaz(ra, dec, lat, lon, d);
  alt -= 0.95 * Math.cos(alt * R);
  const g = wrap(357.529 + 0.98560028 * d) * R, ls = (wrap(280.459 + 0.98564736 * d) + 1.915 * Math.sin(g)) * R;
  const phase = Math.acos(Math.max(-1, Math.min(1, Math.cos(b) * Math.cos(lam - ls))));
  return { alt, az, lit: (1 - Math.cos(phase)) / 2 };
}
