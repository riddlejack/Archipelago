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
//
// The flight is the island's own (descent-path.ts, 10 October 2026): out over the water first from wherever the eye
// is, round to the north of the town and a pull back along his line of sight onto the tripod (Jack, review 3: Enter
// went through a house). `?descentpath=engine` flies the engine's own straight flight instead, for comparing.
import type { IslandDescent } from '../types';
import type { Cut } from './cut';
import { createDescentPath } from './descent-path';

/** Fit A (October 9): the solve with the eye's height free, 2.22 m over the lake (rms 6.35 px). `?door=fitA`. */
const FIT_A = {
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

/** The low door (November 6; Jack's N53: "I set it up so that the legs were submerged in the water, and the camera
 *  was, the bottom of the camera was about level with the water. And I was leaning down to take the picture"). The
 *  same solve (pipeline/high_places_vantage: the ten features, camera model and priors) re-run by where-i-stood with
 *  the eye held 0.20 m over the lake and a second, independent test added: the town's waterline at twelve columns
 *  (where quays', the boat's and the boathouses' feet meet their reflections) against the island's shoreline. Pixels
 *  in the 2200 rendition, features / waterline / overall: fit A (2.22 m) 6.35 / 17.6 / 12.5; this pose 7.84 / 2.72 /
 *  6.19. With the waterline in and the height free the fit lands at 0.86 +- 0.2 m with Maria am Berg and -0.13 +- 0.19
 *  without, so 2.22 is ruled out and his 0.2 m holds; the church tower's verticals give roll -0.11 (fit A had -1.25).
 *  Evidence: ~/Documents/ChatGPT/Portfolio/builds/where-i-stood-2026-11-06/spots/NOTES.md, "Revised refit". */
const LOW = {
  map: [59.34, 264.092] as [number, number],
  eye: 0.2,
  heading: 193.189,
  pitch: 2.432,
  roll: -0.181,
  photo: { id: 'hallstatt-apr-20250428-001', size: [2200, 1384] as [number, number], k: 2901.6, centre: [1100.27, 691.97] as [number, number] },
};

export const TRIPOD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('door') === 'fitA' ? FIT_A : LOW;

/** The flight's length, seconds (judged in enter.mjs's strip). 5 from 10 October 2026 (4 before): the way out over
 *  the water and round is about twice the straight one, and the landing over the water takes about three of them. */
export const DESCENT_SECONDS = 5;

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
export function highPlacesDescent(cut: Cut, q: URLSearchParams = new URLSearchParams(typeof location === 'undefined' ? '' : location.search)): IslandDescent {
  const cam = tripodCamera(cut);
  const own = q.get('descentpath') !== 'engine';
  return {
    ...cam,
    fov: PHOTO_FOV,
    seconds: own ? DESCENT_SECONDS : 4,
    arrival: 'cut',
    photo: { id: TRIPOD.photo.id, size: TRIPOD.photo.size, k: TRIPOD.photo.k, centre: TRIPOD.photo.centre },
    // the island's own flight: out over the water first (descent-path.ts)
    ...(own ? { path: createDescentPath(cut, () => ({ position: cam.position, target: cam.target, bearing: TRIPOD.heading }), DESCENT_SECONDS) } : {}),
  };
}
