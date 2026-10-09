// High places' door (the manual in types.ts, DESCENT, THE CUT): the camera flies from the orbit to where his tripod
// stood for the stack photograph (hallstatt-apr-20250428-001), lands registered to it, and the window cuts to the
// photograph. The light arrives with it (def.ts: the morning's minute eased to the stack's, COVER_MIN).
//
// The tripod is fit A (hp4-D, 9 October 2026; the lead's ruling): 10 features found both in the photograph and in
// the bowl-village model, 16 residuals, rms 6.35 px at the 2200 x 1384 rendition (pipeline/high_places_vantage:
// fit.py, features.json, fit.out.json; cam.py is the camera model; the sheet is
// docs/photography-run/islands/frames/high-places-hp4d-fit-2026-10-09.jpg). k and the principal point are held at the
// lens's nominal (30 mm on the D7500); set free they trade against pitch and distance. The model's bed under the
// tripod is -0.1 m: the tripod at the water's edge, down the steps to the water as he remembers it.
import type { IslandDescent } from '../types';
import type { Cut } from './cut';

export const TRIPOD = {
  /** metres east and north of the island's origin (fit.out.json q: world 1464.804, 259.313 on bowl-village) */
  map: [59.313, 264.804] as [number, number],
  /** metres over the lake's level (0); the y of the position, not over the ground (the bed is under it) */
  eye: 2.223,
  /** compass bearing of the principal ray, degrees (cam.py: on the map, 0 north, 90 east) */
  heading: 192.967,
  /** degrees up from level */
  pitch: 1.871,
  /** degrees about the line of sight, as the manual's CAMERA has it (cam.py's rotateZ: positive anticlockwise seen
   *  from behind, the horizon turning clockwise in the picture) */
  roll: -1.251,
  photo: { id: 'hallstatt-apr-20250428-001', size: [2200, 1384] as [number, number], k: 2901.09, centre: [1100.09, 691.97] as [number, number] },
};

/** The flight's length, seconds (judged in enter.mjs's strip). */
export const DESCENT_SECONDS = 4;

const RAD = Math.PI / 180;

/** His photograph's vertical field of view over its whole height, degrees (26.83): for an engine that does not read `photo`. */
export const PHOTO_FOV = (2 * Math.atan(TRIPOD.photo.size[1] / 2 / TRIPOD.photo.k)) / RAD;

/** The vertical field of view of the crop a window of this aspect shows of his photograph (object-fit: cover about
 *  its middle), degrees: what the cut's last frame is at that window, for a free camera (the lab's ?view=vantage). */
export function cropFov(aspect: number): number {
  const [pw, ph] = TRIPOD.photo.size;
  const h = pw / ph > aspect ? ph : pw / aspect;
  return (2 * Math.atan(h / 2 / TRIPOD.photo.k)) / RAD;
}

/** The tripod's camera on a cut: position, a target 200 m along the principal ray, roll. */
export function tripodCamera(cut: Cut): { position: [number, number, number]; target: [number, number, number]; roll: number } {
  const [x, z] = cut.fromMap(TRIPOD.map[0], TRIPOD.map[1]);
  const [bx, bz] = cut.bearing(TRIPOD.heading);
  const c = Math.cos(TRIPOD.pitch * RAD), s = Math.sin(TRIPOD.pitch * RAD);
  const y = TRIPOD.eye;
  return { position: [x, y, z], target: [x + 200 * bx * c, y + 200 * s, z + 200 * bz * c], roll: TRIPOD.roll };
}

/** The descent on a cut (every slab holds the tripod: hp4-D). */
export function highPlacesDescent(cut: Cut): IslandDescent {
  const cam = tripodCamera(cut);
  return {
    ...cam,
    fov: PHOTO_FOV,
    seconds: DESCENT_SECONDS,
    arrival: 'cut',
    photo: { id: TRIPOD.photo.id, size: TRIPOD.photo.size, k: TRIPOD.photo.k, centre: TRIPOD.photo.centre },
  };
}
