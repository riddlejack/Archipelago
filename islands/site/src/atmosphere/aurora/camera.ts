// The night sky's camera: a pinhole (rectilinear) lens looking up into the sky, the way a wide-angle
// aurora photograph is made. Great circles stay straight (the horizon is a straight line when the
// camera is level), and lines that run up towards the zenith converge on it, so field-aligned rays
// rise from the skyline and lean together overhead. One camera for the curtains (renderer.ts), the
// stars and the skyline (_night.ts), so they always agree. Pure functions, no DOM.
//
// Directions are local (east, north, up) unit vectors; bearings are degrees east of true north.

const DEG = Math.PI / 180;

export interface Camera {
  /** CSS px of the viewport */
  vw: number;
  vh: number;
  /** principal point (CSS px): where the optical axis meets the screen */
  cx: number;
  cy: number;
  /** focal length, CSS px */
  f: number;
  /** bearing (deg) and elevation (deg) of the optical axis */
  yaw: number;
  pitch: number;
  /** the axes: right, up and forward, in (east, north, up) */
  R: [number, number, number];
  U: [number, number, number];
  F: [number, number, number];
}

/**
 * A level camera whose horizon falls at `horizonY` on screen, centred on `centreX`, with a horizontal
 * field of `hfov` degrees across `width` CSS px, looking `pitch` degrees up towards bearing `yaw`.
 */
export function makeCamera(o: { vw: number; vh: number; centreX: number; width: number; hfov: number; horizonY: number; yaw: number; pitch: number }): Camera {
  const f = o.width / 2 / Math.tan((o.hfov / 2) * DEG);
  const y = o.yaw * DEG;
  const p = o.pitch * DEG;
  const F: [number, number, number] = [Math.sin(y) * Math.cos(p), Math.cos(y) * Math.cos(p), Math.sin(p)];
  const R: [number, number, number] = [Math.cos(y), -Math.sin(y), 0];
  const U: [number, number, number] = [-Math.sin(y) * Math.sin(p), -Math.cos(y) * Math.sin(p), Math.cos(p)];
  // the horizon (elevation 0, straight ahead) projects f tan(pitch) below the principal point
  const cy = o.horizonY - f * Math.tan(p);
  return { vw: o.vw, vh: o.vh, cx: o.centreX, cy, f, yaw: o.yaw, pitch: o.pitch, R, U, F };
}

/** Unit direction for an elevation and bearing (degrees). */
export function dirOf(altDeg: number, azDeg: number): [number, number, number] {
  const a = altDeg * DEG;
  const z = azDeg * DEG;
  return [Math.cos(a) * Math.sin(z), Math.cos(a) * Math.cos(z), Math.sin(a)];
}

/** Screen position (CSS px) of a direction or point, or null when it is behind the camera. */
export function project(c: Camera, d: ArrayLike<number>): [number, number] | null {
  const z = d[0] * c.F[0] + d[1] * c.F[1] + d[2] * c.F[2];
  if (z <= 1e-4) return null;
  const x = d[0] * c.R[0] + d[1] * c.R[1] + d[2] * c.R[2];
  const y = d[0] * c.U[0] + d[1] * c.U[1] + d[2] * c.U[2];
  return [c.cx + (c.f * x) / z, c.cy - (c.f * y) / z];
}

/** The direction seen at a screen position (CSS px). */
export function unproject(c: Camera, sx: number, sy: number): [number, number, number] {
  const a = (sx - c.cx) / c.f;
  const b = -(sy - c.cy) / c.f;
  const v: [number, number, number] = [c.F[0] + a * c.R[0] + b * c.U[0], c.F[1] + a * c.R[1] + b * c.U[1], c.F[2] + a * c.R[2] + b * c.U[2]];
  const n = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / n, v[1] / n, v[2] / n];
}

/** The elevation (deg) at the top edge of the screen, straight above the principal point. */
export function topElevation(c: Camera): number {
  return c.pitch + Math.atan(c.cy / c.f) / DEG;
}
