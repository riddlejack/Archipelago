// Wyoming island: where the camera stands when the address asks for more than the orbit.
//
//   ?view=gate | rays | riders | family | cover   the camera where one of his photographs was taken: position, heading,
//                                           pitch, roll and field of view as solved in data/poses.json
//                                           (pipeline/wyoming_island_poses.py). The window's width is the
//                                           picture's width, so a frame scaled to the window lies over the render.
//   ?view=down&e=<east>&n=<north>&ppm=<px>  straight down on a real (east, north) from high above through a narrow
//                                           lens (it stands in for an orthographic camera), `ppm` CSS px per
//                                           metre at the ground; west is up, as in the orbit at azimuth 0
//                                           (the hill cut: e and n default to the saddle, ppm to 4)
//
// Conventions are the poses file's: heading in degrees clockwise from true north; pitch positive above the
// horizon; roll positive when the camera is turned anticlockwise about its axis seen from behind (the horizon
// then falls to the right in the picture); a pinhole with a focal length in the picture's pixels.
import { displayToWorld, toDisplay, type Cut } from './remap';

export interface Pose {
  name: string;
  /** The photograph's id under /photos/. */
  photo?: string;
  /** The eye in real space: east and north of the gate, and metres above the ground there. */
  east: number;
  north: number;
  eye: number;
  /** The eye's own up in the record's frame, where the poses file gives it (then `eye` is not used). */
  up?: number;
  heading: number;
  pitch: number;
  roll: number;
  /** Focal length and principal point in pixels of a picture `width` x `height`. */
  focalPx: number;
  width: number;
  height: number;
  principal: [number, number];
  /** When it was taken, UTC. */
  utc?: string;
  /** Where the numbers came from. */
  source: string;
}

/**
 * The gate, as the poses run had it when this was written (its camera fitted to the gate frame's skyline at the
 * phone's GPS position): used until data/poses.json is there.
 */
export const GATE_FALLBACK: Pose = {
  name: 'gate',
  photo: 'wyoming-20250808-002',
  east: 0,
  north: 0,
  eye: 1.6,
  heading: 276.159729,
  pitch: 5.08793066,
  roll: 1.0689017,
  focalPx: 1549.54147,
  width: 2200,
  height: 1650,
  principal: [1100, 825],
  utc: '2025-08-08T19:26:23Z',
  source: 'the poses run of 7 October 2026 in progress (gate_x.npy): skyline fit at the EXIF position',
};

const ALIASES: Record<string, string> = { family: 'two' };

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Read data/poses.json, whatever its outer shape: every object that carries a heading and a focal length. */
export function readPoses(json: unknown): Record<string, Pose> {
  const out: Record<string, Pose> = {};
  const walk = (o: any, key: string): void => {
    if (!o || typeof o !== 'object') return;
    if (typeof o.heading_deg === 'number' && typeof o.focal_px === 'number') {
      const from = o.enu ?? o.from_gate ?? o;
      const size = o.image ?? o;
      const width = size.width;
      const height = size.height;
      const pp = o.principal_point_px ?? [width / 2, height / 2];
      const name = typeof o.slug === 'string' ? o.slug : key;
      if (typeof from.east_m === 'number' && typeof from.north_m === 'number' && typeof width === 'number' && typeof height === 'number') {
        out[name] = {
          name,
          photo: o.id,
          east: from.east_m,
          north: from.north_m,
          // above the ground there (the file's eye_m is a height above sea level)
          eye: o.eye_height_m ?? 1.6,
          up: typeof o.enu?.eye_up_m === 'number' ? o.enu.eye_up_m : undefined,
          heading: o.heading_deg,
          pitch: o.pitch_deg,
          roll: o.roll_deg ?? 0,
          focalPx: o.focal_px,
          width,
          height,
          principal: [pp[0], pp[1]],
          utc: o.utc,
          source: 'data/poses.json',
        };
      }
      return;
    }
    // `frames` is a list of solved pictures, each with its `slug`
    for (const k of Object.keys(o)) walk(o[k], k);
  };
  walk(json, '');
  return out;
}

export function poseFor(view: string, poses: Record<string, Pose>): Pose | null {
  const name = ALIASES[view] ?? view;
  return poses[name] ?? poses[view] ?? (view === 'gate' ? GATE_FALLBACK : null);
}

export interface Vantage {
  /** World space. */
  position: [number, number, number];
  target: [number, number, number];
  up: [number, number, number];
  /** Vertical field of view, degrees. */
  fov: number;
  /** The eye in real space (east, north, up). */
  eye: [number, number, number];
}

const RAD = Math.PI / 180;

/** The camera's axes in real space for a heading, pitch and roll: forward, right, up (each east, north, up). */
export function axes(heading: number, pitch: number, roll: number): { fwd: number[]; right: number[]; up: number[] } {
  const h = heading * RAD;
  const p = pitch * RAD;
  const r = roll * RAD;
  const fwd = [Math.cos(p) * Math.sin(h), Math.cos(p) * Math.cos(h), Math.sin(p)];
  const right0 = [Math.cos(h), -Math.sin(h), 0];
  const up0 = [-Math.sin(p) * Math.sin(h), -Math.sin(p) * Math.cos(h), Math.cos(p)];
  return {
    fwd,
    right: right0.map((v, i) => Math.cos(r) * v + Math.sin(r) * up0[i]),
    up: right0.map((v, i) => -Math.sin(r) * v + Math.cos(r) * up0[i]),
  };
}

/**
 * A pose as a camera for a window `w` x `h` CSS px: the window's width spans the picture's width. The target is on the
 * principal ray (what the engine's cut wants: DESCENT, THE CUT, an off-axis window about that ray), unless `middle`,
 * when it goes through the picture's middle, for a plain camera that should frame the picture as the page shows it.
 */
export function poseVantage(pose: Pose, cut: Cut, groundAt: (e: number, n: number) => number, w: number, h: number, middle = false): Vantage {
  // the solved eye, kept clear of this ground (slab-h is a 30 m mean: it can stand a metre or two off the 10 m ground the pose was solved on)
  const ground = groundAt(pose.east, pose.north);
  const eye: [number, number, number] = [pose.east, pose.north, Math.max(ground + 0.8, pose.up ?? ground + pose.eye)];
  const a = axes(pose.heading, pose.pitch, pose.roll);
  const at = (d: number[], len: number): [number, number, number] => {
    const q = toDisplay(cut, eye[0] + d[0] * len, eye[1] + d[1] * len, eye[2] + d[2] * len) as number[];
    return displayToWorld(cut, q[0], q[1], q[2]);
  };
  const position = at([0, 0, 0], 0);
  // with `middle`, through the picture's middle: the principal point's own unless the picture is cropped off-centre
  // about it (the river bend since November 27: his 3:2 frame, the pose's 16:9 band 61 px of 3200 below its top)
  const ox = middle ? (pose.width / 2 - pose.principal[0]) / pose.focalPx : 0;
  const oy = middle ? (pose.principal[1] - pose.height / 2) / pose.focalPx : 0;
  const mid = [0, 1, 2].map((i) => a.fwd[i] + ox * a.right[i] + oy * a.up[i]);
  const target = at(mid, 1000 / Math.hypot(mid[0], mid[1], mid[2]));
  // up as a direction in world space: north is x, up is y, east is z
  const up: [number, number, number] = [a.up[1], a.up[2], a.up[0]];
  // the photograph as the page's `object-fit: cover` shows it in a w x h window: scaled to fill, so by the larger ratio
  // (a 16:9 frame in a 5:3 window fits its height; fitting the width left the view 6.7% small: the Wyoming room's ask 7)
  const focalCss = pose.focalPx * Math.max(w / pose.width, h / pose.height);
  return { position, target, up, fov: (2 * Math.atan(h / 2 / focalCss)) / RAD, eye };
}

/** Straight down on a real point: `ppm` CSS px per metre at the ground, the window `h` CSS px high. */
export function downVantage(e: number, n: number, ppm: number, cut: Cut, groundAt: (e: number, n: number) => number, h: number, reach: number): Vantage {
  const ground = groundAt(e, n);
  const half = h / ppm / 2;
  // as narrow a lens as the far plane allows, and never narrower than one degree
  const fov = Math.max(1, (2 * Math.atan(half / reach)) / RAD);
  const height = half / Math.tan((fov * RAD) / 2);
  const p = toDisplay(cut, e, n, ground) as number[];
  const position = displayToWorld(cut, p[0], p[1], p[2] + height);
  const target = displayToWorld(cut, p[0], p[1], p[2]);
  return { position, target, up: [0, 0, -1], fov, eye: [e, n, ground + height] };
}

/**
 * Five places on the range in the gate photograph (pixels of the 2200 x 1650 rendition; each a square `half`
 * pixels either way; `srgb` is his photograph's mean there) where the render's colour is set against his.
 */
export const PATCHES: { name: string; at: [number, number]; half: number; srgb: [number, number, number] }[] = [
  { name: 'the Grand, east face under the summit', at: [538, 826], half: 5, srgb: [124, 164, 191] },
  { name: 'Mount Owen, rock below the snow', at: [584, 851], half: 5, srgb: [148, 182, 205] },
  { name: 'Mount Saint John, east face', at: [877, 867], half: 6, srgb: [132, 168, 184] },
  { name: 'Mount Woodring, rock', at: [1075, 887], half: 6, srgb: [155, 188, 198] },
  { name: 'Mount Moran, east face under the Skillet', at: [1367, 867], half: 6, srgb: [167, 197, 201] },
];
