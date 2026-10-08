// His camera for the cover (pipeline/australia_vantage/solve.json, through photo.json) in a cut's world: where he
// stood, which way the lens looked, and how a world point lands on the 3200 px rendition of australia-20260317-003,
// his lens's distortion and Lightroom's +60 included (u = cx + f x (1 + k1 r^2), x and r in units of f). The stacks
// and the rubble are fitted to his photograph through this and nothing else.
//
// A cut's metres are the bake's (island_heights.bake): GDA94 about heights.json's centre, north 110950 m a degree,
// east 111320 cos(lat) m a degree, the slab turned so that -z faces `up_bearing_deg`. The solve's bearings are true,
// so its axes are turned by the same bearing; the cut's slightly short east metre (0.13% against the ellipsoid) moves
// a stack at 800 m by about a pixel, which the checks state.
import type { HeightsMeta } from '../../types';
import photo from './photo.json';

export interface PhotoCamera {
  eye: [number, number, number];
  fwd: [number, number, number];
  right: [number, number, number];
  up: [number, number, number];
  f: number;
  cx: number;
  cy: number;
  k1: number;
  /** World point to photo pixel (u right, v down) and the depth along the axis, metres. */
  project: (x: number, y: number, z: number, out: Float64Array) => void;
  /** Metres across the line of sight that one photo pixel covers at a point projected with depth `depth` at (u, v). */
  metresPerPixel: (u: number, v: number, depth: number) => number;
  /** The unit world ray through photo pixel (u, v). */
  ray: (u: number, v: number) => [number, number, number];
  /** World (x, z) of a GDA94 latitude and longitude. */
  toWorld: (lat: number, lon: number) => [number, number];
}

const RAD = Math.PI / 180;

export function photoCamera(meta: HeightsMeta, datum = meta.sea_level_m ?? 0): PhotoCamera {
  const c = photo.camera;
  const latC = meta.centre!.lat;
  const lonC = meta.centre!.lon;
  const mLat = 110950;
  const mLon = 111320 * Math.cos(latC * RAD);
  const b = (meta.up_bearing_deg ?? 0) * RAD;
  const cb = Math.cos(b);
  const sb = Math.sin(b);
  /** east, north (metres) to the cut's x, z */
  const en = (e: number, n: number): [number, number] => [e * cb - n * sb, -e * sb - n * cb];
  const toWorld = (lat: number, lon: number): [number, number] => en((lon - lonC) * mLon, (lat - latC) * mLat);
  const [ex, ez] = toWorld(c.lat94, c.lon94);
  const eye: [number, number, number] = [ex, c.eye_m - datum, ez];

  const y = c.yaw * RAD;
  const p = c.pitch * RAD;
  const r = c.roll * RAD;
  const fwdE = [Math.sin(y) * Math.cos(p), Math.cos(y) * Math.cos(p), Math.sin(p)];
  const r0 = [Math.cos(y), -Math.sin(y), 0];
  // up0 = right0 x fwd
  const u0 = [r0[1] * fwdE[2] - r0[2] * fwdE[1], r0[2] * fwdE[0] - r0[0] * fwdE[2], r0[0] * fwdE[1] - r0[1] * fwdE[0]];
  const rightE = r0.map((v, i) => Math.cos(r) * v - Math.sin(r) * u0[i]);
  const upE = r0.map((v, i) => Math.sin(r) * v + Math.cos(r) * u0[i]);
  const world = (v: number[]): [number, number, number] => {
    const [x, z] = en(v[0], v[1]);
    return [x, v[2], z];
  };
  const fwd = world(fwdE);
  const right = world(rightE);
  const up = world(upE);
  const { f, cx, cy, k1 } = c;

  const project = (x: number, yy: number, z: number, out: Float64Array): void => {
    const dx = x - eye[0];
    const dy = yy - eye[1];
    const dz = z - eye[2];
    const X = dx * right[0] + dy * right[1] + dz * right[2];
    const Y = dx * up[0] + dy * up[1] + dz * up[2];
    const Z = dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
    const xn = X / Z;
    const yn = Y / Z;
    const k = 1 + k1 * (xn * xn + yn * yn);
    out[0] = cx + f * xn * k;
    out[1] = cy - f * yn * k;
    out[2] = Z;
  };
  const undistort = (xd: number, yd: number): [number, number] => {
    let xn = xd;
    let yn = yd;
    for (let i = 0; i < 12; i++) {
      const k = 1 + k1 * (xn * xn + yn * yn);
      xn = xd / k;
      yn = yd / k;
    }
    return [xn, yn];
  };
  const metresPerPixel = (u: number, v: number, depth: number): number => {
    const [xn, yn] = undistort((u - cx) / f, -(v - cy) / f);
    // d u / d xn = f (1 + k1 (3 xn^2 + yn^2))
    return depth / (f * (1 + k1 * (3 * xn * xn + yn * yn)));
  };
  const ray = (u: number, v: number): [number, number, number] => {
    const [xn, yn] = undistort((u - cx) / f, -(v - cy) / f);
    const d = [0, 1, 2].map((i) => fwd[i] + xn * right[i] + yn * up[i]);
    const l = Math.hypot(d[0], d[1], d[2]);
    return [d[0] / l, d[1] / l, d[2] / l];
  };
  return { eye, fwd, right, up, f, cx, cy, k1, project, metresPerPixel, ray, toWorld };
}
