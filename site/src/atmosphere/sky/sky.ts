// Computed sky (T7): the gate, the astronomy and the projections. No DOM here, so
// the build, the browser and the tests share one implementation.
//
// The gate (decideSky) is the rule the acceptance names: a photo whose clock was
// not corrected (time.correction_source "none") gets no sky at all, never an
// approximate one. The time and place come from content.json, the one clock; the
// pointing comes from a plate solve made on the same file (sha256 checked).
//
// Frame mode draws the catalogue through the solve's own WCS (TAN with SIP), so
// at the capture instant the drawn stars sit on the photographed ones. Drift is
// the Earth's rotation from that instant: the camera stays fixed to the ground
// while the sky turns about the celestial pole of date. Stars below the
// mathematical horizon (altitude 0) are not drawn; terrain is not modelled here.
//
// Dome mode, for a corrected photo without a solve, draws the whole sky over the
// place (zenith at the centre, north up, east left) and claims no pointing.

export type Vec3 = [number, number, number];
/** Row-major 3 x 3 matrix. */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

export const CORRECTED_SOURCES = ['iphone-anchor', 'gps-exif', 'manual'] as const;
export const SIDEREAL_RATE = 1.00273790935; // sidereal days per solar day

export interface SkyPhoto {
  id: string;
  sha256?: string;
  width: number;
  height: number;
  time: { corrected_utc: string; correction_source: string };
  location: { lat: number; lon: number; confidence: string };
}

export type SipTerm = [number, number, number];

export interface SolveWcs {
  crval: [number, number];
  crpix: [number, number];
  cd: [[number, number], [number, number]];
  width: number;
  height: number;
  sip: { a: SipTerm[]; b: SipTerm[]; ap: SipTerm[]; bp: SipTerm[] };
}

export interface SolveRecord {
  photo: string;
  image_sha256: string;
  width: number;
  height: number;
  solved: boolean;
  wcs?: SolveWcs;
  summary?: { ra_deg: number; dec_deg: number; fov_deg: [number, number]; orientation_deg: number; parity: string };
  matched_stars?: { fields: string[]; rows: [number, number, number, number][] };
  claim: string;
}

export interface SkyPlan {
  photo: string;
  mode: 'frame' | 'dome';
  /** Corrected capture instant (UTC ISO) and its Julian date. */
  utc: string;
  jd0: number;
  lat: number;
  lon: number;
  /** Photo pixel size; the frame's pixel grid is FITS: first pixel centre (1, 1), y down. */
  width: number;
  height: number;
  wcs?: SolveWcs;
}

export type SkyDecision = { render: true; plan: SkyPlan } | { render: false; reason: string };

export class SkyDataError extends Error {}

const ISO_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

/** Whether this photo gets a sky, and the plan if it does. Never guesses a missing clock or pointing. */
export function decideSky(photo: SkyPhoto, solve: SolveRecord | undefined, mode?: 'frame' | 'dome'): SkyDecision {
  const src = photo.time?.correction_source;
  if (!(CORRECTED_SOURCES as readonly string[]).includes(src)) {
    return { render: false, reason: `time correction_source ${src ?? 'missing'}: the clock is not corrected, so no sky` };
  }
  const utc = photo.time.corrected_utc;
  if (typeof utc !== 'string' || !ISO_WITH_ZONE.test(utc) || !Number.isFinite(Date.parse(utc))) {
    return { render: false, reason: `corrected_utc ${JSON.stringify(utc)} is not an instant with a zone` };
  }
  const { lat, lon, confidence } = photo.location ?? ({} as SkyPhoto['location']);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || confidence === 'unknown') {
    return { render: false, reason: 'no usable location' };
  }
  const base = { photo: photo.id, utc, jd0: julianDate(Date.parse(utc)), lat, lon, width: photo.width, height: photo.height };
  const want = mode ?? (solve ? 'frame' : undefined);
  if (want === 'dome') return { render: true, plan: { ...base, mode: 'dome' } };
  if (!solve) return { render: false, reason: 'no plate solve for this photo; frame-aligned sky needs one (or ask for mode="dome")' };
  if (!solve.solved || !solve.wcs) return { render: false, reason: 'the plate solve failed' };
  if (!photo.sha256 || solve.image_sha256 !== photo.sha256) {
    return { render: false, reason: 'the plate solve was made on a different file (sha256 differs)' };
  }
  if (solve.width !== photo.width || solve.height !== photo.height || solve.wcs.width !== photo.width || solve.wcs.height !== photo.height) {
    return { render: false, reason: 'the plate solve is for a different pixel size' };
  }
  return { render: true, plan: { ...base, mode: 'frame', wcs: solve.wcs } };
}

/** Structural check of a generated solve file; a malformed one fails the build. */
export function checkSolve(id: string, data: unknown): SolveRecord {
  const d = data as SolveRecord;
  const fail = (why: string) => {
    throw new SkyDataError(`sky solve "${id}": ${why}`);
  };
  if (!d || typeof d !== 'object') fail('no generated data');
  if (d.photo !== id) fail(`file is for ${JSON.stringify(d.photo)}`);
  if (typeof d.image_sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(d.image_sha256)) fail('no image sha256');
  if (typeof d.claim !== 'string' || !/does not date the frame/.test(d.claim)) fail('missing its no-claim line');
  if (d.solved) {
    const w = d.wcs;
    if (!w || w.crval?.length !== 2 || w.crpix?.length !== 2 || w.cd?.length !== 2) fail('solved but no WCS');
    const det = w!.cd[0][0] * w!.cd[1][1] - w!.cd[0][1] * w!.cd[1][0];
    if (!Number.isFinite(det) || det === 0) fail('singular CD matrix');
    for (const k of ['a', 'b', 'ap', 'bp'] as const) if (!Array.isArray(w!.sip?.[k])) fail(`SIP ${k} missing`);
  }
  return d;
}

// --- vectors -----------------------------------------------------------------------------

const DEG = Math.PI / 180;

export function radecToVec(raDeg: number, decDeg: number): Vec3 {
  const a = raDeg * DEG;
  const d = decDeg * DEG;
  const c = Math.cos(d);
  return [c * Math.cos(a), c * Math.sin(a), Math.sin(d)];
}

export function vecToRadec(v: Vec3): [number, number] {
  const ra = Math.atan2(v[1], v[0]) / DEG;
  return [(ra + 360) % 360, Math.atan2(v[2], Math.hypot(v[0], v[1])) / DEG];
}

export function mul(a: Mat3, b: Mat3): Mat3 {
  const r = new Array(9).fill(0) as Mat3;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return r;
}

export function transpose(m: Mat3): Mat3 {
  return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
}

export function apply(m: Mat3, v: Vec3): Vec3 {
  return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
}

const rotY = (deg: number): Mat3 => {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  return [c, 0, -s, 0, 1, 0, s, 0, c];
};
const rotZ = (deg: number): Mat3 => {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  return [c, s, 0, -s, c, 0, 0, 0, 1];
};

// --- time and the sphere ----------------------------------------------------------------

export function julianDate(ms: number): number {
  return ms / 86400000 + 2440587.5;
}

/** Greenwich mean sidereal time, IAU 1982 (Meeus eq. 12.4); UT1 taken as UTC. */
export function gmstDeg(jd: number): number {
  const d = jd - 2451545.0;
  const t = d / 36525;
  const g = 280.46061837 + 360.98564736629 * d + 0.000387933 * t * t - (t * t * t) / 38710000;
  return ((g % 360) + 360) % 360;
}

/** Mean J2000 to mean of date (IAU 1976 precession, Lieske 1977). */
export function precessionMatrix(jd: number): Mat3 {
  const t = (jd - 2451545.0) / 36525;
  const zeta = (2306.2181 * t + 0.30188 * t * t + 0.017998 * t ** 3) / 3600;
  const z = (2306.2181 * t + 1.09468 * t * t + 0.018203 * t ** 3) / 3600;
  const theta = (2004.3109 * t - 0.42665 * t * t - 0.041833 * t ** 3) / 3600;
  return mul(rotZ(-z), mul(rotY(theta), rotZ(-zeta)));
}

/** J2000 unit vector to local (east, north, up) at this instant and place. */
export function horizonMatrix(jd: number, latDeg: number, lonDeg: number): Mat3 {
  const lst = gmstDeg(jd) + lonDeg;
  const s = Math.sin(latDeg * DEG);
  const c = Math.cos(latDeg * DEG);
  const enu: Mat3 = [0, 1, 0, -s, 0, c, c, 0, s];
  return mul(enu, mul(rotZ(lst), precessionMatrix(jd)));
}

export function altAz(enu: Vec3): [number, number] {
  const alt = Math.asin(Math.max(-1, Math.min(1, enu[2]))) / DEG;
  const az = Math.atan2(enu[0], enu[1]) / DEG;
  return [alt, (az + 360) % 360];
}

/** Relative air mass (Kasten and Young 1989) for an apparent altitude in degrees. */
export function airmass(altDeg: number): number {
  if (altDeg <= 0) return Infinity;
  return 1 / (Math.sin(altDeg * DEG) + 0.50572 * Math.pow(altDeg + 6.07995, -1.6364));
}

// --- frame mode: the solve's WCS as the camera --------------------------------------------

function sip(terms: SipTerm[], u: number, v: number): number {
  let s = 0;
  for (const [p, q, c] of terms) s += c * u ** p * v ** q;
  return s;
}

export interface FrameCamera {
  wcs: SolveWcs;
  e: Vec3;
  n: Vec3;
  b: Vec3;
  cdInv: [number, number, number, number];
  /** Range of the undistorted coordinates (u + A, v + B) over the photo's edge: where the inverse SIP is defined. */
  bounds: [number, number, number, number];
}

export function frameCamera(wcs: SolveWcs): FrameCamera {
  const [a0, d0] = [wcs.crval[0] * DEG, wcs.crval[1] * DEG];
  const b: Vec3 = [Math.cos(d0) * Math.cos(a0), Math.cos(d0) * Math.sin(a0), Math.sin(d0)];
  const e: Vec3 = [-Math.sin(a0), Math.cos(a0), 0];
  const n: Vec3 = [-Math.sin(d0) * Math.cos(a0), -Math.sin(d0) * Math.sin(a0), Math.cos(d0)];
  const [[c11, c12], [c21, c22]] = wcs.cd;
  const det = c11 * c22 - c12 * c21;
  const bounds: [number, number, number, number] = [Infinity, -Infinity, Infinity, -Infinity];
  const edge = (x: number, y: number) => {
    const u = x - wcs.crpix[0];
    const v = y - wcs.crpix[1];
    const U = u + sip(wcs.sip.a, u, v);
    const V = v + sip(wcs.sip.b, u, v);
    bounds[0] = Math.min(bounds[0], U);
    bounds[1] = Math.max(bounds[1], U);
    bounds[2] = Math.min(bounds[2], V);
    bounds[3] = Math.max(bounds[3], V);
  };
  for (let k = 0; k <= 64; k++) {
    const fx = 0.5 + (k / 64) * wcs.width;
    const fy = 0.5 + (k / 64) * wcs.height;
    edge(fx, 0.5);
    edge(fx, wcs.height + 0.5);
    edge(0.5, fy);
    edge(wcs.width + 0.5, fy);
  }
  return { wcs, e, n, b, cdInv: [c22 / det, -c12 / det, -c21 / det, c11 / det], bounds };
}

const clampTo = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/**
 * A direction in the capture-instant J2000 frame to FITS pixels: TAN with the solve's inverse SIP
 * (AP, BP), as astrometry.net's wcs-rd2xy computes it. Beyond the photo's edge the SIP terms are
 * held at their value on the edge, so the distortion model continues instead of extrapolating
 * its polynomial. The solve's forward and inverse SIP agree to about 0.2 px at the centre and
 * 4 px in the corners (astrometry.net fits the inverse separately).
 */
export function projectFrame(cam: FrameCamera, d: Vec3): [number, number] | null {
  const db = d[0] * cam.b[0] + d[1] * cam.b[1] + d[2] * cam.b[2];
  if (db <= 1e-6) return null;
  const xi = (d[0] * cam.e[0] + d[1] * cam.e[1] + d[2] * cam.e[2]) / db / DEG;
  const eta = (d[0] * cam.n[0] + d[1] * cam.n[1] + d[2] * cam.n[2]) / db / DEG;
  const U = cam.cdInv[0] * xi + cam.cdInv[1] * eta;
  const V = cam.cdInv[2] * xi + cam.cdInv[3] * eta;
  const w = cam.wcs;
  const uc = clampTo(U, cam.bounds[0], cam.bounds[1]);
  const vc = clampTo(V, cam.bounds[2], cam.bounds[3]);
  return [U + sip(w.sip.ap, uc, vc) + w.crpix[0], V + sip(w.sip.bp, uc, vc) + w.crpix[1]];
}

/** FITS pixel to a direction in the capture-instant J2000 frame (forward SIP, clamped like projectFrame). */
export function unprojectFrame(cam: FrameCamera, x: number, y: number): Vec3 {
  const w = cam.wcs;
  const u = x - w.crpix[0];
  const v = y - w.crpix[1];
  const uc = clampTo(u, 0.5 - w.crpix[0], w.width + 0.5 - w.crpix[0]);
  const vc = clampTo(v, 0.5 - w.crpix[1], w.height + 0.5 - w.crpix[1]);
  const U = u + sip(w.sip.a, uc, vc);
  const V = v + sip(w.sip.b, uc, vc);
  const xi = (w.cd[0][0] * U + w.cd[0][1] * V) * DEG;
  const eta = (w.cd[1][0] * U + w.cd[1][1] * V) * DEG;
  const r: Vec3 = [
    cam.b[0] + xi * cam.e[0] + eta * cam.n[0],
    cam.b[1] + xi * cam.e[1] + eta * cam.n[1],
    cam.b[2] + xi * cam.e[2] + eta * cam.n[2],
  ];
  const m = Math.hypot(r[0], r[1], r[2]);
  return [r[0] / m, r[1] / m, r[2] / m];
}

/**
 * The sky at jd, drawn by a camera fixed to the ground since jd0: J2000 star vector to the
 * capture-instant frame, R(jd) = M(jd0)^T M(jd). At jd0 this is the identity, so the drawn
 * field is the solve's own WCS; the drift after it is the Earth's rotation.
 */
export function driftMatrix(plan: SkyPlan, jd: number): Mat3 {
  return mul(transpose(horizonMatrix(plan.jd0, plan.lat, plan.lon)), horizonMatrix(jd, plan.lat, plan.lon));
}

/** astrometry.net's "up is N degrees E of N" for the drawn field at jd, measured at the frame centre. */
export function drawnOrientation(plan: SkyPlan, jd: number): number {
  const cam = frameCamera(plan.wcs!);
  const R = driftMatrix(plan, jd);
  const cx = (plan.width + 1) / 2;
  const cy = (plan.height + 1) / 2;
  // the sky direction drawn at the centre, then a step toward north of date... of J2000 at that point
  const d0 = unprojectFrame(cam, cx, cy);
  const s0 = apply(transpose(R), d0);
  const [ra, dec] = vecToRadec(s0);
  const p0 = projectFrame(cam, apply(R, radecToVec(ra, dec)))!;
  const p1 = projectFrame(cam, apply(R, radecToVec(ra, dec + 0.05)))!;
  // north in pixels; "up" is +y. Position angle of +y measured from north through east.
  const nx = p1[0] - p0[0];
  const ny = p1[1] - p0[1];
  const q0 = projectFrame(cam, apply(R, radecToVec(ra + 0.05 / Math.cos(dec * DEG), dec)))!;
  const ex = q0[0] - p0[0];
  const ey = q0[1] - p0[1];
  // express +y = (0, 1) in the (north, east) basis
  const det = nx * ey - ex * ny;
  const kn = (0 * ey - ex * 1) / det;
  const ke = (nx * 1 - 0 * ny) / det;
  return Math.atan2(ke, kn) / DEG;
}

// --- dome mode --------------------------------------------------------------------------

/** Zenith at the centre, horizon at radius 1, north up, east to the left (looking up). */
export function projectDome(enu: Vec3): [number, number] | null {
  if (enu[2] < 0) return null;
  const [alt, az] = altAz(enu);
  const r = (90 - alt) / 90;
  return [-r * Math.sin(az * DEG), -r * Math.cos(az * DEG)];
}

// --- data -------------------------------------------------------------------------------

export interface StarsFile {
  count: number;
  mag_limit: number;
  data: number[];
}

export interface Star {
  v: Vec3;
  mag: number;
  bv: number | null;
}

export function decodeStars(f: StarsFile): Star[] {
  if (!f || !Array.isArray(f.data) || f.data.length !== f.count * 4) throw new SkyDataError('stars.json is malformed');
  const out: Star[] = [];
  for (let i = 0; i < f.data.length; i += 4) {
    out.push({ v: radecToVec(f.data[i] / 1e4, f.data[i + 1] / 1e4), mag: f.data[i + 2] / 100, bv: f.data[i + 3] === 9999 ? null : f.data[i + 3] / 100 });
  }
  return out;
}

/** Bilinear sample of the Milky Way grid (J2000 plate carree, row 0 at Dec +90, column 0 at RA 0). */
export function sampleGrid(values: ArrayLike<number>, width: number, height: number, stepDeg: number, raDeg: number, decDeg: number): number {
  const xi = (((raDeg % 360) + 360) % 360) / stepDeg - 0.5;
  const x0 = Math.floor(xi);
  const fx = xi - x0;
  const yi = Math.min(Math.max((90 - decDeg) / stepDeg - 0.5, 0), height - 1);
  const y0 = Math.min(Math.floor(yi), height - 2);
  const fy = yi - y0;
  const a = ((x0 % width) + width) % width;
  const b = (a + 1) % width;
  return (
    values[y0 * width + a] * (1 - fx) * (1 - fy) +
    values[y0 * width + b] * fx * (1 - fy) +
    values[(y0 + 1) * width + a] * (1 - fx) * fy +
    values[(y0 + 1) * width + b] * fx * fy
  );
}

/** Approximate star colour from B-V (Ballesteros 2012 temperature, then a blackbody-ish sRGB ramp). */
export function starColour(bv: number | null): [number, number, number] {
  const x = bv === null ? 0.6 : Math.min(2, Math.max(-0.4, bv));
  const t = 4600 * (1 / (0.92 * x + 1.7) + 1 / (0.92 * x + 0.62));
  const k = t / 100;
  const r = k <= 66 ? 255 : 329.698727446 * Math.pow(k - 60, -0.1332047592);
  const g = k <= 66 ? 99.4708025861 * Math.log(k) - 161.1195681661 : 288.1221695283 * Math.pow(k - 60, -0.0755148492);
  const b = k >= 66 ? 255 : k <= 19 ? 0 : 138.5177312231 * Math.log(k - 10) - 305.0447927307;
  const c = (v: number) => Math.round(Math.min(255, Math.max(0, v)));
  return [c(r), c(g), c(b)];
}
