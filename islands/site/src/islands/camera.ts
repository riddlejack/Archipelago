// The island's camera: a free eye, flown by the hand (a spectator camera as in Minecraft, Jack's review of October 9, 2026).
// A position, a heading and a pitch, the lens fixed. No collision, no clamp, no spring, no zoom limit, nothing held
// over the slab, nothing pushed up off a cliff: the eye goes where the hand sends it, through anything. The lens is a
// vertical field of view up to a 12:5 window; past it the view across holds at 12:5's and the picture crops top and
// bottom (./widest.ts, THE WIDEST VIEW: drawnFov in lens()). Its line, pose() and setPose keep the lens itself.
//
//   drag      turns the view about the eye: heading free, pitch up to 89.9 degrees either way (the only clamp). The
//             scene follows the hand (drag right and the view turns left, as Street View does); `?look=mouse` turns
//             it the other way. TURN degrees a CSS px (`?turn=<degrees>` tries others). A press that has not yet
//             travelled PICK_SLOP is still a click and turns nothing. The view follows the hand by one short
//             exponential (TAU_TURN) and stops with it: no throw.
//   keys      W A S D fly by the view's heading on the horizontal (W forward along it, S back, A and D sideways; two
//             at once diagonally at the same speed), never changing the height, the pitch or the heading. Space up,
//             Shift down; E and Q as well (Shift pressed five times raises Windows' Sticky Keys prompt: the devices
//             audit, October 28, call 11; the caps say Q there, page/chrome.ts). The first frame moves at the hold's starting speed (no ramp in); let go and the eye stops
//             within KEY_STOP_S, no glide and no step back. The starting speed is set when the first of these keys
//             goes down, from the eye's height over the surface under it (the ground, or the sea's still level; off
//             the slab, its distance from the slab): SPEED_BASE + SPEED_PER_M times that height, m/s (6 at 2 m, 24 at
//             20 m, 204 at 200 m), or the speed carried from a greater height flown at in the last second or two
//             (CARRY_TAU: fly in by the wheel from high and the keys keep some of the high speed, easing down). While
//             a key is held the speed doubles every SPEED_DOUBLE_S (2.7 times after a second) up to the greater of
//             SPEED_TOP times the start and the slab's longer side over SPEED_CROSS_S, so a hold crosses any island
//             in seconds and a tap (a tenth of a second) moves under a metre near the ground. Jack, October 9, found flight too slow close in. `?speed=old` is the round-four first cut:
//             1.5 + 0.6 m/s a metre, set at the key-down and kept, no build, no carry. The arrows fly as W A S D where `arrows` is on (a lab
//             page; the islands page keeps them for its switch). A key held with Cmd, Ctrl or Alt, a key typed into
//             a text field, Space on a focused button, a key the page has taken already (defaultPrevented), and any
//             key while `locked` do nothing. A press on the island takes the focus off a button, so Space flies.
//   wheel     a mouse's wheel, a trackpad's two-finger scroll and its pinch (a wheel with ctrl held) move the eye
//             toward what is under the pointer, along the ray through the pointer: a step closes its share of the
//             distance to that point, in proportion to the wheel's delta, and a step out at the same pointer undoes a
//             step in. No near limit and no far limit: the distance s to the point runs as ZOOM_FLOOR sinh(u), u
//             moved by the step, so far off a step scales the distance and within about ZOOM_FLOOR of the point each
//             step keeps a least length (ZOOM_FLOOR times the step): the eye reaches the point and goes on through it.
//             The point is what is drawn there (a dome, a house, a dog): at a gesture's first step the frame's depth
//             under the pointer is read on the GPU (drawnAt, a frame or two) and the gesture's steps wait for it, at
//             most HOLD_MS; it wins where it stands in front of the ground and the sea, and the gesture keeps it (and
//             its line, so a gesture that passes through goes on the same way). Else, or if it has not come in time,
//             the ground or the sea under the pointer at its first step; over the void, the point on the pointer's ray
//             as far off as the slab's centre; the gesture keeps that point and line as it keeps a drawn one. A
//             gesture is a run of wheel events less than GESTURE_GAP apart with the pointer within PICK_SLOP of where
//             it began, or one pinch; a new one at the same pointer with nothing else moved takes up the last one's
//             point and line. The eye follows its goal by one exponential (TAU_MOVE), so a notch is a glide of about
//             a tenth of a second.
//   pan       right-drag (a mouse or a pen) and two fingers: the eye moves in the view's plane so the point picked
//             under the pointer at the press moves with the hand. Shift-drag is a drag (Shift is down now).
//   touch     one finger turns; two fingers pinch toward the point between them and pan with it.
//   copy      C copies the view (`line()`): the island, the eye's x,y,z (metres, 2 decimals), heading and pitch
//             (degrees, 1 decimal) and the vertical field of view (degrees), `abisko 12.30,4.50,-6.70 h123.4 p-12.0
//             f32`; the engine puts it on the clipboard and says "View copied". `?eye=<the line>` (spaces as `_` or
//             URL-encoded) and a def's `camera.start` open on such a line (parseEye).
//             Not in a production build (lib/devtools.ts DEV_TOOLS): the key is his and the checks', not a visitor's.
//   spawn     from the start view the eye turns about the vertical through the point at the window's centre (the
//             ground or the sea there) once in the def's drift period, easing in over SPAWN_EASE, until the first
//             input of any kind (a press, a wheel, a key, a touch); then never again on this mount (a switch of
//             island is a new mount). A lock holds it where it is (a descent carries its speed in); setFree, setPose,
//             a flight and the hand end it. `drift` false (the still tier) keeps it from starting.
//   flight    a scripted path from wherever the eye is to a vantage (the descent, engine.ts): beginFlight,
//             fly(progress), endFlight. While `locked` no pointer, no wheel and no key reaches the camera or the
//             picks, and the wheel is left to the page (a locked island never eats the page's scroll). A vantage with
//             a `frame` (the arrival's cut) lands off-axis: its last frame is a window of tangents about the principal
//             ray, a photograph's crop at this window's aspect, eased from the eye's own window along the flight and
//             drawn through three's view offset.
//
// The start view: a def's `camera.start` line (or `?eye=`); without one, the old orbit's opening pose as an eye (the
// def's azimuth, elevation, distance and target: the eye where the orbit's camera stood, heading the azimuth, pitch
// minus the elevation, so the opening frame is today's to the pixel). That target is kept as the pivot `setView` turns
// about and `centre` reports until the hand first moves the eye; from then on `centre` is the surface at the window's
// centre (or the point straight ahead as far off as the slab's centre).
//
// The near plane follows the eye: NEAR_SHARE of the least of its height over the surface (as for the speed), its
// distance from the colliders (`camera.colliders`, which no longer hold the eye off), the distance to what is drawn at
// the window's centre (depthAhead, read on the GPU at most every PROBE_MS while the eye moves, less the distance moved
// since) and the depth of the zoom's point; never under NEAR_MIN, never over the island's own near (`camera.near`, the
// ceiling). So a low eye keeps the ground at its feet, and a high one the island's near and its depth precision. The
// far plane follows it too: the island's far (or the engine's default past the old farthest orbit) or, farther out,
// the eye's distance from the slab's centre plus one and a half times the slab's reach.
//
// Conventions. Angles are radians inside, degrees at the edges of the API. The heading is the old orbit's azimuth:
// 0 looks from the near edge (+z) toward the far one (-z), and a positive heading turns the view to the left (toward
// -x); forward over the ground is (-sin h, -cos h), right is (cos h, -sin h). The pitch is up positive; the orbit's
// elevation (setView, view()) is minus the pitch. Everything moves on the time between drawn frames
// (requestAnimationFrame timestamps), with exponential smoothing where there is any, so 60 Hz, 120 Hz and a locked 60
// feel the same, and nothing overshoots.
//
// Two drift presets for Jack to choose between, by address (they override the def on any island): the spawn's turn
// and the opening elevation:
//   ?orbit=a   elevation 30 degrees, one turn in 150 s (the default)
//   ?orbit=b   elevation 42 degrees, one turn in 240 s
import { Box3, Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three/webgpu';
import { undistortWindow, type Lens } from './renderer';
import { WIDEST, drawnFov } from './widest';
import { DEV_TOOLS } from '../lib/devtools';

const RAD = Math.PI / 180;
const HALF_PI = Math.PI / 2;
/** The pitch's one clamp, radians. */
const PITCH_MAX = 89.9 * RAD;
/** Degrees of turn a CSS px of drag (the default; `turn` in the options). */
const TURN = 0.12;
/** Time constant of the shown heading and pitch following the hand's, s. */
const TAU_TURN = 0.03;
/** Time constant of the eye following its goal (the zoom's glide), s. */
const TAU_MOVE = 0.1;
/** The keys' stop: after the last is let go the speed dies by this time constant, and is gone after KEY_STOP_S. */
const KEY_STOP_TAU = 0.02;
const KEY_STOP_S = 0.1;
/** The keys' starting speed, m/s: SPEED_BASE + SPEED_PER_M times the eye's height over the surface (`?speed=old`:
 *  1.5 and 0.6, and no build or carry). */
const SPEED_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('speed') === 'old';
const SPEED_BASE = SPEED_OLD ? 1.5 : 4;
const SPEED_PER_M = SPEED_OLD ? 0.6 : 1;
/** While a key is held the speed doubles every this many seconds... */
const SPEED_DOUBLE_S = 0.7;
/** ...up to the greater of this times the starting speed and the slab's longer side over SPEED_CROSS_S. */
const SPEED_TOP = 3;
const SPEED_CROSS_S = 5;
/** The starting speed carried from a greater height eases down by this time constant, s. */
const CARRY_TAU = 0.5;
/** The zoom's least step scale, metres: within about this of the zoom's point each step keeps a least length. */
const ZOOM_FLOOR = 0.25;
/** The spawn's turn eases in over this long, s. */
const SPAWN_EASE = 3;
/** A press that travels farther than this is a drag, not a pick, CSS px. */
const PICK_SLOP = 5;
/** Wheel events further apart than this begin a new zoom gesture (which asks for the drawn point again), ms. */
const GESTURE_GAP = 300;
/** A gesture's zoom waits at most this long for the drawn point under the pointer, then goes about the ground, ms. */
const HOLD_MS = 40;
/** The near plane: this share of the least distance to anything known, never under NEAR_MIN (the island's own
 *  near is its ceiling). */
const NEAR_SHARE = 0.5;
const NEAR_MIN = 0.01;
/** The depth ahead is read at most this often while the eye moves, ms. */
const PROBE_MS = 200;
/** Leaving a posed vantage (setFree, with its roll), the picture turns upright over this long, s. */
const ROLL_EASE = 0.25;
/** The margin past the old farthest distance the far plane's floor allows for, in log distance. */
const GIVE_DIST = 0.09;
/** Which way each key flies: [forward, right, up]. The arrows only where `arrows` is on. */
const FLY_KEYS: Record<string, [number, number, number]> = {
  KeyW: [1, 0, 0],
  KeyS: [-1, 0, 0],
  KeyA: [0, -1, 0],
  KeyD: [0, 1, 0],
  Space: [0, 0, 1],
  ShiftLeft: [0, 0, -1],
  ShiftRight: [0, 0, -1],
  KeyE: [0, 0, 1],
  KeyQ: [0, 0, -1],
};
const ARROW_KEYS: Record<string, [number, number, number]> = { ArrowUp: [1, 0, 0], ArrowDown: [-1, 0, 0], ArrowLeft: [0, -1, 0], ArrowRight: [0, 1, 0] };

export const ORBIT_PRESETS: Record<string, { elevation: number; driftPeriod: number }> = {
  a: { elevation: 30, driftPeriod: 150 },
  b: { elevation: 42, driftPeriod: 240 },
};

export interface RigOptions {
  fov: number;
  azimuth: number;
  elevation: number;
  /** Metres; null: fit the box to the window. */
  distance: number | null;
  /** The start distance as a share of the fitted one (0.8 opens nearer); used when `distance` is null. */
  zoom: number;
  /** The old orbit's limits: accepted, unused by the free eye (except maxDistance, which sets the far plane's floor). */
  minElevation: number;
  maxElevation: number;
  minDistance: number | null;
  maxDistance: number | null;
  /** Seconds for one turn of the spawn's orbit; 0 for none. */
  driftPeriod: number;
  target: [number, number, number];
  /** Half extents and vertical range of the slab and what stands on it. */
  box: { hw: number; hd: number; y0: number; y1: number };
  /** The slab's half extents: the ground (`ground`) stands only there. */
  area?: { hw: number; hd: number };
  /** The island's near plane, metres: the ceiling of the near plane, which follows the eye. */
  near?: number;
  /** Accepted, unused by the free eye (the old orbit's clearance, limits, close-range elevation, horizon line, lens). */
  clearance?: number | null;
  limits?: (x: number, z: number) => { minDistance?: number; minElevation?: number };
  close?: { distance: number; minElevation: number };
  horizon?: { below: number; top: number; angle?: number; band?: number };
  lens?: (elevation: number, distance: number) => number;
  /** The island's name, for the copied line. */
  id?: string;
  /** The start view as a line (parseEye); null or unreadable: the old orbit's opening pose. */
  start?: string | null;
  /** Degrees of turn a CSS px of drag (default TURN). */
  turn?: number;
  /** 'mouse': the drag turns the view the way the hand goes (mouse-look) instead of the scene following the hand. */
  look?: 'scene' | 'mouse';
}

/** What the camera never enters, resolved to world numbers (boxes min and max corners). Only the near plane reads
 *  them now (the eye passes through). */
export type RigCollider = { box: [number, number, number, number, number, number] } | { sphere: [number, number, number, number] };

export interface RigPointer {
  type: 'down' | 'up' | 'cancel';
  x: number;
  y: number;
}

/** The eye as numbers: world metres, degrees. */
export interface EyePose {
  eye: [number, number, number];
  heading: number;
  pitch: number;
  fov: number;
}

/** A copied view read back: the island it names (or null), the eye, and the lens when the line gives one. */
export interface EyeLine {
  island: string | null;
  eye: [number, number, number];
  heading: number;
  pitch: number;
  fov?: number;
}

/** The view as one line of text: `abisko 12.30,4.50,-6.70 h123.4 p-12.0 f32`. */
export function formatEye(id: string, p: EyePose): string {
  const n = (v: number, d: number): string => (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d);
  const f = Number(p.fov.toFixed(1)).toString();
  return `${id} ${n(p.eye[0], 2)},${n(p.eye[1], 2)},${n(p.eye[2], 2)} h${n(p.heading, 1)} p${n(p.pitch, 1)} f${f}`;
}

/** A line formatEye wrote, as pasted anywhere: spaces or underscores between its parts, quotes and backticks
 *  ignored, the island's name and the lens optional. null when it cannot be read. */
export function parseEye(text: string | null | undefined): EyeLine | null {
  if (!text) return null;
  const s = text
    .replace(/[`'"]/g, ' ')
    .replace(/_/g, ' ')
    .trim()
    .replace(/\s*,\s*/g, ',')
    .replace(/\s+/g, ' ');
  const num = '(-?\\d*\\.?\\d+)';
  const m = new RegExp(`^(?:([a-z][a-z0-9-]*) )?${num},${num},${num} h${num} p${num}(?: f${num})?$`, 'i').exec(s);
  if (!m) return null;
  const v = m.slice(2).map((x) => (x === undefined ? undefined : Number(x)));
  if (v.slice(0, 5).some((x) => !Number.isFinite(x))) return null;
  const fov = v[5];
  return {
    island: m[1] ? m[1].toLowerCase() : null,
    eye: [v[0]!, v[1]!, v[2]!],
    heading: v[3]!,
    pitch: v[4]!,
    ...(fov !== undefined && Number.isFinite(fov) && fov > 0 && fov < 180 ? { fov } : {}),
  };
}

const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};
/** A heading in (-180, 180] degrees. */
const wrapDeg = (d: number): number => {
  const w = ((((d + 180) % 360) + 360) % 360) - 180;
  return w === -180 ? 180 : w;
};
/** Whether a key went to something that takes typing (a text field, a select, an editable element). */
const typing = (t: EventTarget | null): boolean => {
  const el = t as (HTMLElement & { type?: string }) | null;
  if (!el || typeof el.closest !== 'function') return false;
  if (el.isContentEditable || el.closest('textarea, select, [contenteditable]:not([contenteditable="false"])')) return true;
  return el.tagName === 'INPUT' && !/^(button|checkbox|radio|range|reset|submit|image|color|file)$/i.test(el.type ?? '');
};
/** Whether an element is a control that Space presses (a button and its kin). */
const pressable = (t: EventTarget | null): boolean => {
  const el = t as HTMLElement | null;
  return !!el && typeof el.closest === 'function' && el.closest('button, [role="button"], summary, input') !== null;
};
/** A flight's ease: no speed and no acceleration at either end. */
const glide = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * c * (c * (c * 6 - 15) + 10);
};
/** An angle (radians) brought into (-pi, pi]. */
const wrapPi = (a: number): number => {
  const w = a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
  return w === -Math.PI ? Math.PI : w;
};
/** A cut's lens (Vantage.k1) eases in from this share of the flight to its end (glide), so the warp is drawn on the
 *  flight's last part only. */
const LENS_FROM = 0.4;
/** A flight carries the speed the spawn's turn had when it began, and loses it over about this long, s. */
const TAU_CARRY = 0.35;
/** A flight keeps this far above the ground at its middle, m (none at its two ends, which are the caller's). */
const FLIGHT_CLEAR = 12;

/** A place to stand: the camera, the point it looks at, its vertical field of view (degrees) and its roll
 *  (degrees about the line of sight; positive turns the camera anticlockwise as seen from behind it, so the
 *  horizon in the picture turns clockwise). */
export interface Vantage {
  position: [number, number, number];
  target: [number, number, number];
  fov?: number;
  roll?: number;
  /** The last frame as an off-axis window instead of `fov`: for a window of this aspect, the tangents of its left,
   *  right, bottom and top edges about the line to `target` (the principal ray), as a photograph's crop makes
   *  them (the arrival's cut, engine.ts). null while it cannot be known yet: `fov` stands in. */
  frame?: (aspect: number) => Bounds | null;
  /** The photograph's radial distortion with `frame` (renderer.ts, the lens): a ray of tangent (x, y) about the
   *  principal ray lands at (x, y)(1 + k1 r^2) in the frame's tangents. It eases in over the flight's last part
   *  (LENS_FROM on), so the last frame is the photograph's geometry; the camera then draws the pinhole window that
   *  holds the frame's rays and the output pass bends it (warp()). */
  k1?: number;
  /** A flight through a model in place of the rig's own path (the island's `descent.path`): the camera at progress
   *  p, 0 to 1 on the clock (not eased). Its start is moved onto the camera as it is and its end onto this vantage,
   *  each residual eased out (glide) along the flight, so a path that starts at the camera and ends at the vantage is
   *  flown as given; the lens still eases to `frame`. No lift and no carried speed: the path's own. */
  path?: (p: number) => FlightPose;
}
/** A camera on a flight: where it stands, the point it looks at, and (when given) its vertical field of view and
 *  roll, degrees. */
export interface FlightPose {
  position: [number, number, number];
  target: [number, number, number];
  fov?: number;
  roll?: number;
}
/** A window's edges as tangents about the line of sight: left, right, bottom, top. */
export type Bounds = [number, number, number, number];

/** A posed vantage (setFree): the camera at a point looking at another, with its roll and lens. */
interface Posed {
  position: Vector3;
  target: Vector3;
  fov: number;
  roll: number;
}

interface Flight {
  seconds: number;
  /** the point the path turns about, and the path's azimuth, elevation and log distance about it: where it began,
   *  how far it goes, the speed it began with */
  pivot: Vector3;
  from: [number, number, number];
  delta: [number, number, number];
  speed: [number, number, number];
  /** the eye's heading at the start, for the picture's right while the path begins straight over its pivot */
  heading0: number;
  /** the view at the start and at the vantage (heading and pitch, radians; the end's heading on the short way round
   *  from the start's, less the spawn's turn carried in), and how far off the point looked at is at each end (m) */
  view0: [number, number];
  view1: [number, number];
  dist0: number;
  dist1: number;
  fov0: number;
  fov1: number;
  roll0: number;
  roll1: number;
  /** the last frame as an off-axis window (Vantage.frame); the lens then eases between windows */
  frame: ((aspect: number) => Bounds | null) | null;
  /** the frame's radial distortion (Vantage.k1), 0 for none */
  k1: number;
  lift: number;
  /** a flight through a model (Vantage.path), with the residuals that move its start onto the camera and its end
   *  onto the vantage: position (m), heading and pitch (radians), fov and roll (degrees), at each end */
  custom: {
    path: (p: number) => FlightPose;
    pos0: Vector3;
    pos1: Vector3;
    view0: [number, number];
    view1: [number, number];
    fov0: number;
    fov1: number;
    roll0: number;
    roll1: number;
  } | null;
  /** what to go back to: the eye as it was, or the posed vantage */
  back: { eye: Vector3; yaw: number; pitch: number; fov: number; posed: Posed | null; pivot: Vector3; pivotOk: boolean };
}

const _m = new Matrix4();
const _x = new Vector3();
const _y = new Vector3();
const _z = new Vector3();
const _p = new Vector3();
const _q = new Vector3();
const _keep = new Vector3();
const _keepQ = new Quaternion();
const _quat = new Quaternion();

export class CameraRig {
  readonly camera: PerspectiveCamera;
  /** Whether the spawn's turn may run (the still tier turns it off). */
  drift = true;
  /** Called for a press, a click and a press that became a drag. */
  onPointer: ((p: RigPointer) => void) | null = null;
  /** Called when the hand has done something (the still tier draws on it). */
  onInput: (() => void) | null = null;
  /** The world point under a client point (CSS px) as the camera is placed, or null over the void (the engine's). */
  pickAt: ((x: number, y: number) => Vector3 | null) | null = null;
  /** What is drawn under a client point in the frame on the screen (its depth, read on the GPU), when it stands
   *  in front of the ground and the sea; null where it does not, over the void, or when the read fails (the
   *  engine's). Resolves when the GPU has finished that frame, usually within a frame or two. */
  drawnAt: ((x: number, y: number) => Promise<Vector3 | null>) | null = null;
  /** The surface (the ground, the sea's still level, a cut face) along a world ray, or null (the engine's). */
  surfaceAlong: ((origin: Vector3, dir: Vector3) => Vector3 | null) | null = null;
  /** The distance to what is drawn at the window's centre in the frame on the screen (read on the GPU), or null
   *  where nothing is (the engine's). */
  depthAhead: (() => Promise<number | null>) | null = null;
  /** Called with the view's line when C is pressed (the engine copies it and says so). */
  onCopy: ((line: string) => void) | null = null;
  /** The ground's height at world (x, z), over `area` (the engine's heightAt, or the sea's still level over it). */
  ground: ((x: number, z: number) => number) | null = null;
  /** What the near plane keeps clear of (the engine resolves `camera.colliders` after build); the eye passes through. */
  colliders: RigCollider[] = [];
  /** The page's words band along the top, CSS px (ctx.frame.top). Kept for the islands; the eye does not use it. */
  frameTop = 0;
  /** Whether the arrow keys fly (a lab page) or are left to the page (the islands page's switch turns it off). */
  arrows = true;
  /** The far plane's floor, metres (the engine's: the island's `far`, or past the old farthest orbit). */
  farFloor = 0;
  /** Where a mouse or a pen last passed over the host with no button down, until takeHover() reads it. */
  private hover: { x: number; y: number } | null = null;
  /** No pointer, no wheel and no key moves the camera, and no press, click or hover is reported (a descent sets it). */
  private isLocked = false;

  private o: RigOptions;
  private host: HTMLElement | null = null;
  /** the eye as shown, and where it is heading (the zoom and the pan move the goal; the keys move both) */
  private eye = new Vector3();
  private goal = new Vector3();
  /** heading and pitch as shown, and as the hand set them, radians */
  private yaw = 0;
  private pitch = 0;
  private tYaw = 0;
  private tPitch = 0;
  private fov: number;
  /** the point setView turns about and `centre` reports while it is on the line of sight (the opening's target, or
   *  a centre setView was given), until the hand moves the eye */
  private pivot = new Vector3();
  private pivotOk = false;
  /** the surface at the window's centre, kept for the pose it was found at */
  private focusAt = { key: '', point: new Vector3() };
  /** a posed vantage (setFree) until the hand or setView, setPose */
  private posed: Posed | null = null;
  /** the picture turning upright after a posed vantage: the orientation it starts from and how far along (0..1) */
  private blend: { from: Quaternion; t: number } | null = null;
  /** the spawn's turn: whether it may still run, how long it has run (s), the point it turns about, its speed now */
  private spawnOn = true;
  private spawnT = 0;
  private spawnPivot: Vector3 | null = null;
  private spawnRate = 0;
  /** the keys held (their code and [forward, right, up]), the speed set at the first key-down, the velocity now,
   *  and how long since the last was let go (s) */
  private held = new Map<string, [number, number, number]>();
  private speed = 0;
  /** the hold's starting speed and its cap, how long it has been held (s), the starting speed carried from height */
  private speed0 = 0;
  private speedTop = 0;
  private heldFor = 0;
  private carry = 0;
  private keyVel = new Vector3();
  private sinceKeys = 1e3;
  private fitted = 1;
  private aspect = 1;
  private maxLog = 0;
  private pointers = new Map<number, { x: number; y: number }>();
  private pick: { id: number; x: number; y: number; live: boolean } | null = null;
  /** the pointer that pans (the right button), and the depth (along the line of sight) the pan moves with */
  private panId: number | null = null;
  private panDepth = 1;
  /** two fingers as last read: the point between them and their spread, CSS px */
  private pinchFrom: { x: number; y: number; s: number } | null = null;
  /** The zoom gesture under way: its kind, where it began (CSS px), its last step (ms), and the point it zooms
   *  toward: undefined until its first step, then pending while the drawn point is read (its steps held), then
   *  the drawn point (with the line the gesture keeps toward it), or null for the ground and the sea under the
   *  pointer at each step. */
  private gesture: {
    kind: 'wheel' | 'pinch';
    x: number;
    y: number;
    last: number;
    anchor?: Vector3 | null;
    line?: Vector3;
    pending: boolean;
    held: { d: number; x: number; y: number }[];
    timer: ReturnType<typeof setTimeout> | null;
  } | null = null;
  /** The last zoom gesture's point and line, where it began (CSS px), and the count of other moves when it was
   *  last stepped: a new gesture at the same pointer with nothing else moved since takes them up again, so a step
   *  out undoes a step in exactly even where what is drawn there moves (a swaying plant, the swell). */
  private lastZoom: { kind: 'wheel' | 'pinch'; x: number; y: number; anchor: Vector3 | null; line?: Vector3; moves: number } | null = null;
  /** counts every move of the eye or the view that is not the zoom's (the keys, a drag, a pan, a set pose, the spawn) */
  private moves = 0;
  /** the depth read at the window's centre: the distance, where the eye was, when it was asked (ms) and the pose
   *  it was asked for */
  private probe = { d: Infinity, at: new Vector3(), ms: -1e9, key: '', busy: false };
  private path: Flight | null = null;
  /** the pose a flight has reached, and at what progress (fly's) */
  private flown = { position: new Vector3(), target: new Vector3(), fov: 32, roll: 0, shift: 0, az: 0, bounds: null as Bounds | null, k: 0, drawn: null as Bounds | null, p: 0 };
  private readonly slabCentre = new Vector3();
  private readonly reach: number;
  private off: (() => void)[] = [];
  /** the island's near plane: the near plane's ceiling */
  private readonly nearCeil: number;
  private readonly turnRad: number;
  private readonly lookSign: number;
  private startLine = false;

  constructor(o: RigOptions, aspect: number) {
    this.o = o;
    this.nearCeil = o.near ?? 1;
    this.camera = new PerspectiveCamera(o.fov, aspect, this.nearCeil, 1000);
    this.fov = o.fov;
    this.turnRad = (Number.isFinite(o.turn) && (o.turn as number) > 0 ? (o.turn as number) : TURN) * RAD;
    this.lookSign = o.look === 'mouse' ? -1 : 1;
    const { hw, hd, y0, y1 } = o.box;
    this.slabCentre.set(0, (y0 + y1) / 2, 0);
    this.reach = Math.hypot(hw, hd, y1 - y0);
    this.setAspect(aspect, true);
    const line = parseEye(o.start ?? null);
    if (line && (line.island === null || !o.id || line.island === o.id)) {
      this.eye.fromArray(line.eye);
      this.yaw = this.tYaw = line.heading * RAD;
      this.pitch = this.tPitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, line.pitch * RAD));
      if (line.fov !== undefined) this.fov = line.fov;
      this.pivotOk = false;
      this.startLine = true;
    } else {
      // the old orbit's opening pose, as an eye: where its camera stood, looking at its centre. A fitted lens
      // shift (an island with no `distance`) becomes a tilt that keeps the same point at the window's centre.
      const fit = o.distance === null ? this.fit(aspect) : null;
      const shift = fit ? fit.shift : 0;
      const el = Math.min(90, o.elevation) * RAD;
      CameraRig.at(_p.fromArray(o.target), o.azimuth * RAD, el, this.fitted, this.eye);
      this.yaw = this.tYaw = o.azimuth * RAD;
      const tilt = Math.atan(2 * shift * Math.tan((this.fov * RAD) / 2));
      this.pitch = this.tPitch = Math.max(-HALF_PI, -(el + tilt));
      this.pivot.fromArray(o.target);
      this.pivotOk = shift === 0;
    }
    this.goal.copy(this.eye);
    this.place();
  }

  /**
   * The distance at which the box stays inside the window through a whole turn at the starting elevation, and
   * the lens shift that centres it (the old orbit's fit: an island with no `distance` opens there). A window wider
   * than WIDEST is fitted as a WIDEST one (its view across), its top and bottom cropped.
   */
  private fit(aspect: number): { distance: number; shift: number } {
    const { hw, hd, y0, y1 } = this.o.box;
    const t = this.o.target;
    const ty = Math.tan((this.o.fov * RAD) / 2);
    const tx = ty * Math.min(aspect, WIDEST);
    const el = this.o.elevation * RAD;
    /** Per azimuth, the box's vertical span in the frame (tangent units, up positive); null if it leaves the sides. */
    const spans = (d: number): [number, number][] | null => {
      const out: [number, number][] = [];
      for (let a = 0; a < 360; a += 15) {
        const az = a * RAD;
        // camera axes: forward f (toward the target), right r, up u = r x f
        const fx = -Math.sin(az) * Math.cos(el);
        const fy = -Math.sin(el);
        const fz = -Math.cos(az) * Math.cos(el);
        const rx = Math.cos(az);
        const rz = -Math.sin(az);
        const ux = -rz * fy;
        const uy = rz * fx - rx * fz;
        const uz = rx * fy;
        let lo = Infinity;
        let hi = -Infinity;
        for (let c = 0; c < 8; c++) {
          // a corner of the box, from the target
          const px = (c & 1 ? hw : -hw) - t[0];
          const py = (c & 2 ? y1 : y0) - t[1];
          const pz = (c & 4 ? hd : -hd) - t[2];
          const depth = px * fx + py * fy + pz * fz + d;
          if (depth <= 1e-3) return null;
          if (Math.abs((px * rx + pz * rz) / depth) > tx * 0.88) return null;
          const sy = (px * ux + py * uy + pz * uz) / depth;
          lo = Math.min(lo, sy);
          hi = Math.max(hi, sy);
        }
        out.push([lo, hi]);
      }
      return out;
    };
    /** The frame's centre line that suits the whole turn best: the mean of each view's own centre. */
    const centre = (s: [number, number][]): number => s.reduce((a, v) => a + (v[0] + v[1]) / 2, 0) / s.length;
    const inside = (d: number): boolean => {
      const s = spans(d);
      if (!s) return false;
      const c = centre(s);
      return s.every((v) => v[1] - c <= ty * 0.82 && c - v[0] <= ty * 0.82);
    };
    let lo = Math.max(hw, hd) * 0.2;
    let hi = Math.max(hw, hd) * 40;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (inside(mid)) hi = mid;
      else lo = mid;
    }
    const s = spans(hi);
    // as a fraction of the frame's height, positive sliding the picture up
    return { distance: hi, shift: s ? -centre(s) / (2 * ty) : 0 };
  }

  /** The window's shape changed: the eye stays where it is (the lens's vertical angle is fixed, up to WIDEST); the
   *  old orbit's fitted distance is worked out again for the islands that read it. */
  setAspect(aspect: number, first = false): void {
    this.aspect = aspect;
    if (first || this.o.distance === null) this.fitted = this.o.distance ?? this.fit(aspect).distance * this.o.zoom;
    this.maxLog = Math.log(this.o.maxDistance ?? this.fitted * 1.7);
    this.lens();
  }

  /** The window's height, CSS px. */
  private cssHeight(): number {
    return Math.max(1, this.host?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 1));
  }

  /** The eye's height over the surface under it (the ground, or the sea's still level), or, off the slab, its
   *  distance from the slab's edge and faces; Infinity with no ground. Under the ground it is the depth below it. */
  private heightOver(p: Vector3): number {
    const a = this.o.area;
    if (!this.ground || !a) return Infinity;
    const gx = Math.min(a.hw, Math.max(-a.hw, p.x));
    const gz = Math.min(a.hd, Math.max(-a.hd, p.z));
    const g = this.ground(gx, gz);
    const ox = Math.max(0, Math.abs(p.x) - a.hw);
    const oz = Math.max(0, Math.abs(p.z) - a.hd);
    if (ox === 0 && oz === 0) return Math.abs(p.y - g);
    const y0 = this.o.box.y0;
    const dy = p.y > g ? p.y - g : p.y < y0 ? y0 - p.y : 0;
    return Math.hypot(ox, oz, dy);
  }

  /** The distance from p to the nearest collider's surface (0 inside one), Infinity with none. */
  private colliderGap(p: Vector3): number {
    let best = Infinity;
    for (const k of this.colliders) {
      let d: number;
      if ('box' in k) {
        const b = k.box;
        const dx = Math.max(b[0] - p.x, 0, p.x - b[3]);
        const dy = Math.max(b[1] - p.y, 0, p.y - b[4]);
        const dz = Math.max(b[2] - p.z, 0, p.z - b[5]);
        d = Math.hypot(dx, dy, dz);
      } else {
        const s = k.sphere;
        d = Math.max(0, Math.hypot(p.x - s[0], p.y - s[1], p.z - s[2]) - s[3]);
      }
      if (d < best) best = d;
    }
    return best;
  }

  /** The near plane at an eye (NEAR_SHARE of the least distance known; `free` adds what only the eye knows: the
   *  depth read ahead and the zoom's point). */
  private nearAt(p: Vector3, free: boolean): number {
    let d = Math.min(this.heightOver(p), this.colliderGap(p));
    if (free) {
      if (Number.isFinite(this.probe.d)) d = Math.min(d, this.probe.d - p.distanceTo(this.probe.at));
      const a = this.gesture?.anchor;
      if (a) {
        const ahead = _q.subVectors(a, p).dot(this.forward(_z));
        if (ahead > 0) d = Math.min(d, ahead);
      }
    }
    if (!(d < Infinity)) return this.nearCeil;
    return Math.min(this.nearCeil, Math.max(NEAR_MIN, NEAR_SHARE * d));
  }

  /** The far plane at an eye: the floor, or past the slab's far side from where the eye is. */
  private farAt(p: Vector3): number {
    const floor = this.farFloor > 0 ? this.farFloor : this.camera.far;
    return Math.max(floor, p.distanceTo(this.slabCentre) + this.reach * 1.5);
  }

  /** The projection: the eye's plain pinhole (narrowed past WIDEST: drawnFov), a posed vantage's, or a flight's (with
   *  its off-axis last frame). */
  private lens(): void {
    const cam = this.camera;
    const p = this.path ? this.flown.position : this.posed ? this.posed.position : this.eye;
    const near = this.nearAt(p, !this.path && !this.posed);
    const far = this.farAt(p);
    if (this.path && this.flown.bounds) {
      // an off-axis window: the full frame is the least one centred on the line of sight that holds it, and the
      // window is its part (three's view offset), so the picture is exactly that crop; under the photograph's
      // distortion, the pinhole window that holds the crop's rays (the output pass bends it: warp())
      const [l, r, b, t] = this.flown.drawn ?? this.flown.bounds;
      const hx = Math.max(Math.abs(l), Math.abs(r), 1e-6);
      const hy = Math.max(Math.abs(b), Math.abs(t), 1e-6);
      cam.fov = (2 * Math.atan(hy)) / RAD;
      cam.aspect = hx / hy;
      cam.near = near;
      cam.far = far;
      cam.setViewOffset(2 * hx, 2 * hy, l + hx, hy - t, r - l, t - b);
      cam.updateProjectionMatrix();
      return;
    }
    const fov = this.path ? this.flown.fov : this.posed ? this.posed.fov : drawnFov(this.fov, this.aspect);
    const shift = this.path ? this.flown.shift : 0;
    const view = cam.view;
    const same =
      cam.fov === fov &&
      cam.near === near &&
      cam.far === far &&
      (shift === 0 ? view === null || !view.enabled : view !== null && view.enabled && view.offsetY === shift && view.fullWidth === this.aspect);
    if (same && cam.aspect === this.aspect) return;
    cam.fov = fov;
    cam.near = near;
    cam.far = far;
    cam.aspect = this.aspect;
    if (shift === 0) cam.clearViewOffset();
    else cam.setViewOffset(this.aspect, 1, 0, shift, this.aspect, 1);
    cam.updateProjectionMatrix();
  }

  /** The old orbit's own distance for this window (zoom 1): its `distance`, or the fit. */
  get fittedDistance(): number {
    return this.fitted;
  }
  /** The point the camera looks at: a flight's, a posed vantage's target, the pivot while it holds, else the
   *  surface at the window's centre (or the point straight ahead as far off as the slab's centre). Read only. */
  get centre(): Vector3 {
    if (this.path) return this.flown.target;
    if (this.posed) return this.posed.target;
    if (this.pivotOk) return this.pivot;
    return this.focus();
  }
  /** The old orbit's farthest distance (the far plane's floor reads it). */
  get maxDistance(): number {
    return Math.exp(this.maxLog + GIVE_DIST);
  }
  /** Whether a posed vantage (setFree) holds the camera (until the hand, setView or setPose). */
  get isFree(): boolean {
    return this.posed !== null;
  }
  get pressed(): boolean {
    return this.pointers.size > 0;
  }
  get flying(): boolean {
    return this.path !== null;
  }
  /** How far the flight's last frame (a photograph's, Vantage.frame) has come in at the progress flown: lensRamp of
   *  it, 0 with no flight or a flight without one. The engine dips the sky's horizon by it on flights that are not the
   *  descent's (Australia's lookout visit, australia/lookout-visit.ts); the descent's own dip is as it was. */
  get frameRamp(): number {
    return this.path?.frame ? this.lensRamp(this.flown.p) : 0;
  }
  /** Whether the start view came from a line (`camera.start`, `?eye=`): the page leaves it where it is. */
  get fromLine(): boolean {
    return this.startLine;
  }
  /** Whether the spawn's turn is running now. */
  get orbiting(): boolean {
    return this.spawnOn && !this.isLocked && !this.path && !this.posed && this.drift && this.o.driftPeriod > 0;
  }
  get locked(): boolean {
    return this.isLocked;
  }
  /** Locking lets go of whatever the hand held: a press in progress is cancelled, the keys are let go. The
   *  spawn's turn holds where it is (a descent carries its speed in). */
  set locked(on: boolean) {
    if (on === this.isLocked) return;
    this.isLocked = on;
    if (!on) return;
    if (this.pick?.live) this.onPointer?.({ type: 'cancel', x: this.pick.x, y: this.pick.y });
    this.pick = null;
    this.pointers.clear();
    this.panId = null;
    this.pinchFrom = null;
    this.endGesture();
    this.hover = null;
    this.letGoKeys();
    this.keyVel.set(0, 0, 0);
  }

  /** The line of sight from the shown heading and pitch. */
  private forward(out: Vector3): Vector3 {
    const cp = Math.cos(this.pitch);
    return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }

  /** The surface at the window's centre from the eye as shown, kept while the pose stands; over the void (or the
   *  sky), the point straight ahead as far off as the slab's centre. */
  private focus(): Vector3 {
    const key = `${this.eye.x},${this.eye.y},${this.eye.z},${this.yaw},${this.pitch}`;
    if (key === this.focusAt.key) return this.focusAt.point;
    const dir = this.forward(_z);
    const hit = this.surfaceAlong?.(this.eye, dir) ?? null;
    if (hit) this.focusAt.point.copy(hit);
    else this.focusAt.point.copy(this.eye).addScaledVector(dir, Math.max(1, this.eye.distanceTo(this.slabCentre)));
    this.focusAt.key = key;
    return this.focusAt.point;
  }

  /** The heading and pitch (radians) that look from p toward t. */
  private static facing(p: Vector3, t: Vector3): [number, number] {
    const d = _q.subVectors(t, p);
    const h = Math.hypot(d.x, d.z);
    return [h > 1e-9 ? Math.atan2(-d.x, -d.z) : 0, Math.atan2(d.y, Math.max(h, 1e-12))];
  }

  /** Set the view as the old orbit did, at once (degrees, metres, a world point for the centre): the eye where an
   *  orbit about the centre would stand, looking at it. A part left out stays: the azimuth and elevation are the
   *  eye's heading and minus its pitch, the centre the pivot (or the surface at the window's centre), the distance
   *  the eye's from it. Leaves a posed vantage; the spawn's turn, if it has not ended, starts again from here. */
  setView(v: { az?: number; el?: number; dist?: number; centre?: [number, number, number] }): void {
    this.moves++;
    const c = _p.copy(this.centre);
    const pos = this.posed ? this.posed.position : this.eye;
    const d0 = pos.distanceTo(c);
    this.path = null;
    this.endGesture();
    this.posed = null;
    this.blend = null;
    const az = v.az !== undefined ? v.az * RAD : this.yaw;
    const el = v.el !== undefined ? Math.min(HALF_PI, Math.max(-HALF_PI, v.el * RAD)) : -this.pitch;
    if (v.centre) c.fromArray(v.centre);
    const dist = v.dist ?? d0;
    CameraRig.at(c, az, el, dist, this.eye);
    this.goal.copy(this.eye);
    this.yaw = this.tYaw = az;
    this.pitch = this.tPitch = -el;
    this.pivot.copy(c);
    this.pivotOk = true;
    this.keyVel.set(0, 0, 0);
    this.spawnPivot = null;
    this.lens();
    this.place();
  }

  /** A free vantage: the camera anywhere, looking at a point, rolled about its line of sight by `roll` degrees
   *  (Vantage), drawn as given (camera.up as the island set it) until the hand, setView or setPose; the spawn's
   *  turn ends. */
  setFree(position: [number, number, number], target: [number, number, number], fov?: number, roll = 0): void {
    this.moves++;
    this.path = null;
    this.endGesture();
    this.posed = { position: new Vector3().fromArray(position), target: new Vector3().fromArray(target), fov: fov ?? this.o.fov, roll };
    this.blend = null;
    this.spawnOn = false;
    this.keyVel.set(0, 0, 0);
    // the eye as it would be if the hand took it now (pose() reports it)
    this.eye.copy(this.posed.position);
    this.goal.copy(this.eye);
    [this.yaw, this.pitch] = CameraRig.facing(this.posed.position, this.posed.target);
    this.pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, this.pitch));
    this.tYaw = this.yaw;
    this.tPitch = this.pitch;
    this.lens();
    this.place();
  }

  /** The eye as numbers (world metres, degrees): what C copies. */
  pose(): EyePose {
    const p = this.path ? this.flown.position : this.eye;
    // in a flight, the view flown (the eye's own heading and pitch wait to come back with endFlight)
    const [h, pt] = this.path ? CameraRig.facing(this.flown.position, this.flown.target) : [this.yaw, this.pitch];
    return {
      eye: [p.x, p.y, p.z],
      heading: wrapDeg(h / RAD),
      pitch: pt / RAD,
      fov: this.path ? this.flown.fov : this.posed ? this.posed.fov : this.fov,
    };
  }

  /** The view as one line (formatEye). */
  line(): string {
    return formatEye(this.o.id ?? 'island', this.pose());
  }

  /** Put the eye at a pose at once: a line (parseEye; its island's name is not checked here) or numbers. Leaves a
   *  posed vantage; the spawn's turn ends. False when a line cannot be read. */
  setPose(p: string | Partial<EyePose>): boolean {
    this.moves++;
    let at: Partial<EyePose>;
    if (typeof p === 'string') {
      const line = parseEye(p);
      if (!line) return false;
      at = line;
    } else at = p;
    this.path = null;
    this.endGesture();
    this.posed = null;
    this.blend = null;
    this.spawnOn = false;
    this.keyVel.set(0, 0, 0);
    if (at.eye) this.eye.fromArray(at.eye);
    if (at.heading !== undefined) this.yaw = at.heading * RAD;
    if (at.pitch !== undefined) this.pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, at.pitch * RAD));
    if (at.fov !== undefined && at.fov > 0 && at.fov < 180) this.fov = at.fov;
    this.tYaw = this.yaw;
    this.tPitch = this.pitch;
    this.goal.copy(this.eye);
    this.pivotOk = false;
    this.lens();
    this.place();
    return true;
  }

  /**
   * A flight from wherever the camera is to a vantage, over `seconds`; fly(progress) then places it.
   * The path is spherical coordinates about a pivot (azimuth the short way round, elevation, log distance), eased
   * together with the view, the field of view, the roll and the lens, so the first frame is the eye's own picture and
   * the last is the vantage's. The view is a heading and a pitch eased from the eye's own to the vantage's, the
   * heading the short way round, so the turn's rate is the ease's whatever the eye looked at (a point looked at,
   * eased along a straight line, swung the view 40 to 80 degrees in a frame where it started a metre off, from an
   * eye inside a model, and whipped at up to 2,400 degrees a second where that line, or the line to the target,
   * passed near the path; now at most 1.875 times the turn over the flight's seconds, 96 degrees a second for a
   * half turn in 3.5 s). The pivot is the point the spawn's turn goes about while it runs (its speed is carried in
   * by the path and by the heading, and dies away, so nothing stops dead), else `centre`. `ground(x, z)` is the world's height: where the path would come
   * within FLIGHT_CLEAR of it the whole path is lifted in an arc. The spawn's turn ends.
   */
  beginFlight(to: Vantage, seconds: number, ground?: (x: number, z: number) => number): void {
    // a flight begun while another is in progress (the descent pressed during an island's own flight: Australia's
    // lookout visit) starts from the camera as it is drawn, not from the eye that flight left from
    this.settleFlight();
    // a flight through a model: its two ends read first, while the rig still reports the camera as it is (a path
    // may read `centre` or the camera on its first call)
    const ends = to.path ? CameraRig.pathEnds(to.path) : null;
    const turning = this.orbitingThroughLock();
    const pivot = (turning && this.spawnPivot ? this.spawnPivot : this.centre).clone();
    const pos = (this.posed ? this.posed.position : this.eye).clone();
    const from = pos.clone().sub(pivot);
    const d0 = Math.max(1e-3, from.length());
    const end = new Vector3().fromArray(to.position).sub(pivot);
    const d1 = Math.max(1e-3, end.length());
    const sph = (v: Vector3, d: number): [number, number, number] => [Math.atan2(v.x, v.z), Math.asin(Math.max(-1, Math.min(1, v.y / d))), Math.log(d)];
    const a = sph(from, d0);
    const b = sph(end, d1);
    let turn = (b[0] - a[0]) % (2 * Math.PI);
    if (turn > Math.PI) turn -= 2 * Math.PI;
    if (turn <= -Math.PI) turn += 2 * Math.PI;
    const speed: [number, number, number] = [turning ? this.spawnRate : 0, 0, 0];
    const carried = TAU_CARRY * (1 - Math.exp(-seconds / TAU_CARRY));
    const delta: [number, number, number] = [turn - speed[0] * carried, b[1] - a[1] - speed[1] * carried, b[2] - a[2] - speed[2] * carried];
    const look1 = new Vector3().fromArray(to.target);
    const view0: [number, number] = this.posed ? CameraRig.facing(pos, this.posed.target) : [this.yaw, this.pitch];
    const end1 = new Vector3().fromArray(to.position);
    const view1 = CameraRig.facing(end1, look1);
    view1[0] = view0[0] + wrapPi(view1[0] - view0[0] - speed[0] * carried) + speed[0] * carried;
    this.path = {
      seconds,
      pivot,
      from: a,
      delta,
      speed,
      heading0: this.yaw,
      view0,
      view1,
      dist0: this.posed ? Math.max(1e-3, this.posed.target.distanceTo(pos)) : d0,
      dist1: Math.max(1e-3, look1.distanceTo(end1)),
      // from the lens as drawn (past WIDEST, narrower than the eye's own) to the vantage's as given
      fov0: this.posed ? this.posed.fov : drawnFov(this.fov, this.aspect),
      fov1: to.fov ?? this.o.fov,
      roll0: this.posed ? this.posed.roll : 0,
      roll1: to.roll ?? 0,
      frame: to.frame ?? null,
      k1: to.frame && to.k1 && Number.isFinite(to.k1) ? to.k1 : 0,
      lift: 0,
      custom: null,
      back: { eye: this.eye.clone(), yaw: this.yaw, pitch: this.pitch, fov: this.fov, posed: this.posed, pivot: this.pivot.clone(), pivotOk: this.pivotOk },
    };
    this.posed = null;
    this.blend = null;
    this.spawnOn = false;
    this.keyVel.set(0, 0, 0);
    this.goal.copy(this.eye);
    if (ends && to.path) {
      // the residuals that put the path's start on the camera as it is and its end on the vantage
      const f = this.path;
      const [q0, q1] = ends;
      const v0 = CameraRig.facing(_p.fromArray(q0.position), _keep.fromArray(q0.target));
      const v1 = CameraRig.facing(_p.fromArray(q1.position), _keep.fromArray(q1.target));
      const w1 = CameraRig.facing(end1, look1);
      f.custom = {
        path: to.path,
        pos0: pos.clone().sub(_p.fromArray(q0.position)),
        pos1: end1.clone().sub(_p.fromArray(q1.position)),
        view0: [wrapPi(f.view0[0] - v0[0]), f.view0[1] - v0[1]],
        view1: [wrapPi(w1[0] - v1[0]), w1[1] - v1[1]],
        fov0: q0.fov !== undefined ? f.fov0 - q0.fov : 0,
        fov1: q1.fov !== undefined ? f.fov1 - q1.fov : 0,
        roll0: q0.roll !== undefined ? f.roll0 - q0.roll : 0,
        roll1: q1.roll !== undefined ? f.roll1 - q1.roll : 0,
      };
    } else if (ground) {
      // the least arc (a half sine over the path) that clears the ground by the margin, which is itself an arc
      const at = new Vector3();
      let lift = 0;
      for (let k = 1; k < 64; k++) {
        const p = k / 64;
        this.flightPosition(p, at);
        const arc = Math.sin(Math.PI * glide(p));
        const short = ground(at.x, at.z) + FLIGHT_CLEAR * arc - at.y;
        if (short > 0) lift = Math.max(lift, short / Math.max(arc, 0.12));
      }
      this.path.lift = lift;
    }
    this.fly(0);
  }

  /** A flight in progress made the eye's at the pose it has reached (heading and pitch toward its target, its field
   *  of view; an off-axis last frame and a lens give way to the plain pinhole), and the flight dropped; nothing
   *  without one. Before beginFlight and flightFrom, so a flight begun over another starts where the picture is. */
  private settleFlight(): void {
    if (!this.path) return;
    const f = this.flown;
    this.path = null;
    this.posed = null;
    this.eye.copy(f.position);
    this.goal.copy(f.position);
    [this.yaw, this.pitch] = CameraRig.facing(f.position, f.target);
    this.pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, this.pitch));
    this.tYaw = this.yaw;
    this.tPitch = this.pitch;
    this.fov = f.fov;
    this.pivotOk = false;
    this.keyVel.set(0, 0, 0);
  }

  /** Whether the spawn's turn was running when the lock came (a descent locks the rig before it begins). */
  private orbitingThroughLock(): boolean {
    return this.spawnOn && this.spawnT > 0 && !this.path && !this.posed && this.drift && this.o.driftPeriod > 0;
  }

  private flightPosition(p: number, out: Vector3): Vector3 {
    const f = this.path!;
    const e = glide(p);
    const carry = TAU_CARRY * (1 - Math.exp((-p * f.seconds) / TAU_CARRY));
    const az = f.from[0] + f.delta[0] * e + f.speed[0] * carry;
    const el = f.from[1] + f.delta[1] * e + f.speed[1] * carry;
    const dist = Math.exp(f.from[2] + f.delta[2] * e + f.speed[2] * carry);
    const c = Math.cos(el);
    // the picture's right where the path stands straight over its pivot: the eye's heading eased toward the path's
    this.flown.az = c > 0.02 ? az : f.heading0 + (az - f.heading0) * e;
    return out.set(
      f.pivot.x + dist * Math.sin(az) * c,
      f.pivot.y + dist * Math.sin(el) + f.lift * Math.sin(Math.PI * e),
      f.pivot.z + dist * Math.cos(az) * c,
    );
  }

  /** A flight path's pose at p, or null when it throws or gives a number that is not finite. */
  private static pathAt(path: (p: number) => FlightPose, p: number): FlightPose | null {
    let q: FlightPose;
    try {
      q = path(p);
    } catch {
      return null;
    }
    const ok = (a: unknown, n: number): boolean => Array.isArray(a) && a.length >= n && a.slice(0, n).every((v) => Number.isFinite(v));
    if (!q || !ok(q.position, 3) || !ok(q.target, 3)) return null;
    if (q.fov !== undefined && !(q.fov > 0 && q.fov < 180)) return null;
    if (q.roll !== undefined && !Number.isFinite(q.roll)) return null;
    return q;
  }

  /** A flight path's start and end (start first), or null if either cannot be read: the rig's own path then. */
  private static pathEnds(path: (p: number) => FlightPose): [FlightPose, FlightPose] | null {
    const q0 = CameraRig.pathAt(path, 0);
    const q1 = q0 ? CameraRig.pathAt(path, 1) : null;
    return q0 && q1 ? [q0, q1] : null;
  }

  /** The camera as it is, as a flight's start (descent.path's `from`): the eye (or the posed vantage), the point
   *  looked at (the posed target, else straight ahead as far off as `centre`, at least a metre), the lens as drawn
   *  (the eye's own past WIDEST is narrower: drawnFov; Sand to sea's path sets the camera's lens from it), the roll,
   *  and the spawn's turn while it runs (`spin`: its rate, rad/s, the sense yaw grows in, about the vertical through
   *  `pivot`), so a path can carry it in as the engine's own flight does. */
  flightFrom(): { position: [number, number, number]; target: [number, number, number]; fov: number; roll: number; spin?: { rate: number; pivot: [number, number, number] } } {
    // (a flight in progress: from where it has reached, as beginFlight will start)
    this.settleFlight();
    if (this.posed) {
      const v = this.posed;
      return { position: v.position.toArray() as [number, number, number], target: v.target.toArray() as [number, number, number], fov: v.fov, roll: v.roll };
    }
    const c = Math.cos(this.pitch);
    const d = Math.max(1, this.eye.distanceTo(this.centre));
    const t = _p.set(-Math.sin(this.yaw) * c, Math.sin(this.pitch), -Math.cos(this.yaw) * c).multiplyScalar(d).add(this.eye);
    const spin = this.orbitingThroughLock() && this.spawnPivot && Math.abs(this.spawnRate) > 1e-6 ? { rate: this.spawnRate, pivot: this.spawnPivot.toArray() as [number, number, number] } : undefined;
    return { position: this.eye.toArray() as [number, number, number], target: t.toArray() as [number, number, number], fov: drawnFov(this.fov, this.aspect), roll: 0, ...(spin ? { spin } : {}) };
  }

  /** Place the camera at `progress` (0 to 1) of the flight. */
  fly(progress: number): void {
    const f = this.path;
    if (!f) return;
    const p = Math.min(1, Math.max(0, progress));
    const e = glide(p);
    this.flown.p = p;
    if (f.custom && this.flyCustom(f, p, e)) return;
    this.flightPosition(p, this.flown.position);
    // the view: the eye's heading and pitch eased to the vantage's, the spawn's turn carried in as the path carries it
    const carry = TAU_CARRY * (1 - Math.exp((-p * f.seconds) / TAU_CARRY));
    const carried = TAU_CARRY * (1 - Math.exp(-f.seconds / TAU_CARRY));
    const heading = f.view0[0] + f.speed[0] * carry + (f.view1[0] - f.view0[0] - f.speed[0] * carried) * e;
    const pitch = f.view0[1] + (f.view1[1] - f.view0[1]) * e;
    const ce = Math.cos(pitch);
    const dist = f.dist0 + (f.dist1 - f.dist0) * e;
    this.flown.target.set(-Math.sin(heading) * ce, Math.sin(pitch), -Math.cos(heading) * ce).multiplyScalar(dist).add(this.flown.position);
    this.flown.az = heading;
    this.flown.fov = f.fov0 + (f.fov1 - f.fov0) * e;
    this.flown.roll = f.roll0 + (f.roll1 - f.roll0) * e;
    this.flown.shift = 0;
    this.flownFrame(f, p, e, f.fov0);
    this.lens();
    this.place();
  }

  /** An off-axis last frame: the window's edges eased from the eye's own (at `fov`) to it; and the photograph's
   *  distortion eased in over the flight's last part, with the pinhole window that holds its rays. */
  private flownFrame(f: Flight, p: number, e: number, fov: number): void {
    const b1 = f.frame?.(this.aspect) ?? null;
    this.flown.k = 0;
    this.flown.drawn = null;
    if (!b1) {
      this.flown.bounds = null;
      return;
    }
    const t = Math.tan((fov * RAD) / 2);
    const b0: Bounds = [-t * this.aspect, t * this.aspect, -t, t];
    const b = [0, 1, 2, 3].map((i) => b0[i] + (b1[i] - b0[i]) * e) as Bounds;
    this.flown.bounds = b;
    if (f.k1 !== 0 && p > LENS_FROM) {
      this.flown.k = f.k1 * this.lensRamp(p);
      this.flown.drawn = undistortWindow(b, this.flown.k);
    }
  }

  /** How far a cut's last frame has come in at progress p: 0 until LENS_FROM, then glide to 1 (the lens's own ease;
   *  the engine eases the horizon's dip with it). */
  lensRamp(p: number): number {
    return p > LENS_FROM ? glide((p - LENS_FROM) / (1 - LENS_FROM)) : 0;
  }

  /** The photograph's distortion on this frame of a flight (renderer.ts, the lens), or null: off. */
  warp(): Lens | null {
    const f = this.flown;
    return this.path && f.bounds && f.drawn && f.k !== 0 ? { k: f.k, shown: f.bounds, drawn: f.drawn } : null;
  }

  /** A flight through a model (Vantage.path) at p: the path's pose with its residuals eased out, the lens to the
   *  last frame as the rig's own flight eases it. False (and the rig's own path from then on) if the path fails. */
  private flyCustom(f: Flight, p: number, e: number): boolean {
    const c = f.custom!;
    const q = CameraRig.pathAt(c.path, p);
    if (!q) {
      f.custom = null;
      return false;
    }
    const at = _keep.fromArray(q.position);
    const look = _p.fromArray(q.target);
    const [h, pt] = CameraRig.facing(at, look);
    const dist = Math.max(1e-3, at.distanceTo(look));
    const heading = h + c.view0[0] * (1 - e) + c.view1[0] * e;
    const pitch = Math.max(-HALF_PI + 1e-4, Math.min(HALF_PI - 1e-4, pt + c.view0[1] * (1 - e) + c.view1[1] * e));
    this.flown.position.copy(at).addScaledVector(c.pos0, 1 - e).addScaledVector(c.pos1, e);
    const ce = Math.cos(pitch);
    this.flown.target.set(-Math.sin(heading) * ce, Math.sin(pitch), -Math.cos(heading) * ce).multiplyScalar(dist).add(this.flown.position);
    this.flown.az = heading;
    this.flown.fov = (q.fov ?? f.fov0 + (f.fov1 - f.fov0) * e) + c.fov0 * (1 - e) + c.fov1 * e;
    this.flown.roll = (q.roll ?? f.roll0 + (f.roll1 - f.roll0) * e) + c.roll0 * (1 - e) + c.roll1 * e;
    this.flown.shift = 0;
    this.flownFrame(f, p, e, this.flown.fov);
    this.lens();
    this.place();
    return true;
  }

  /** The flight is over: the camera is back where it left from (the eye as it was, or the posed vantage), at
   *  rest; the spawn's turn does not come back. */
  endFlight(): void {
    this.moves++;
    const f = this.path;
    if (!f) return;
    this.path = null;
    const b = f.back;
    this.posed = b.posed;
    this.eye.copy(b.eye);
    this.goal.copy(b.eye);
    this.yaw = this.tYaw = b.yaw;
    this.pitch = this.tPitch = b.pitch;
    this.fov = b.fov;
    this.pivot.copy(b.pivot);
    this.pivotOk = b.pivotOk;
    this.keyVel.set(0, 0, 0);
    this.spawnOn = false;
    this.lens();
    this.place();
  }

  /** The hand takes a posed vantage: the eye where it stood, facing where it looked, the picture turning upright
   *  over ROLL_EASE from however it was rolled. */
  private leavePosed(): void {
    const v = this.posed;
    if (!v) return;
    this.posed = null;
    this.eye.copy(v.position);
    this.goal.copy(this.eye);
    [this.yaw, this.pitch] = CameraRig.facing(v.position, v.target);
    this.pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, this.pitch));
    this.tYaw = this.yaw;
    this.tPitch = this.pitch;
    this.fov = v.fov;
    this.blend = { from: this.camera.quaternion.clone(), t: 0 };
    this.lens();
  }

  /** The orbit's camera position for a centre, azimuth, elevation and distance. */
  private static at(c: Vector3, az: number, el: number, d: number, out: Vector3): Vector3 {
    const ce = Math.cos(el);
    return out.set(c.x + d * Math.sin(az) * ce, c.y + d * Math.sin(el), c.z + d * Math.cos(az) * ce);
  }

  /** Advance by dt seconds. True while the camera is moving or will move by itself. */
  update(dt: number): boolean {
    if (this.path || this.posed) return false;
    const pressed = this.pointers.size > 0;
    if (this.pointers.size >= 2) this.pinchStep();
    let active = false;
    // the spawn's turn, about the vertical through the surface at the window's centre
    this.spawnRate = 0;
    if (this.orbiting && dt > 0) {
      if (!this.spawnPivot) this.spawnPivot = this.focus().clone();
      this.spawnT += dt;
      this.spawnRate = ((2 * Math.PI) / this.o.driftPeriod) * smooth(this.spawnT / SPAWN_EASE);
      const th = this.spawnRate * dt;
      const c = Math.cos(th);
      const s = Math.sin(th);
      const P = this.spawnPivot;
      for (const v of this.pivotOk ? [this.eye, this.goal, this.pivot] : [this.eye, this.goal]) {
        const x = v.x - P.x;
        const z = v.z - P.z;
        v.x = P.x + x * c + z * s;
        v.z = P.z - x * s + z * c;
      }
      this.yaw += th;
      this.tYaw += th;
      this.moves++;
      active = true;
    } else if (this.orbiting) active = true;
    // the keys: full speed while one is held, gone within KEY_STOP_S of the last let go
    if (!SPEED_OLD) {
      // the starting speed the height gives, held a little while after the eye comes down
      const h = this.heightOver(this.eye);
      const base = SPEED_BASE + SPEED_PER_M * (Number.isFinite(h) ? h : this.eye.distanceTo(this.slabCentre));
      this.carry = Math.max(base, this.carry * Math.exp(-dt / CARRY_TAU));
    }
    if (this.held.size > 0) {
      if (!SPEED_OLD) {
        // the build: the first frame at the start, then doubling every SPEED_DOUBLE_S up to the top
        this.speed = Math.min(this.speedTop, this.speed0 * Math.pow(2, this.heldFor / SPEED_DOUBLE_S));
        this.heldFor += dt;
      }
      this.keyVelocity();
      this.sinceKeys = 0;
    } else if (this.keyVel.lengthSq() > 0) {
      this.sinceKeys += dt;
      if (this.sinceKeys >= KEY_STOP_S) this.keyVel.set(0, 0, 0);
      else this.keyVel.multiplyScalar(Math.exp(-dt / KEY_STOP_TAU));
    }
    if (this.keyVel.lengthSq() > 0 && dt > 0) {
      this.eye.addScaledVector(this.keyVel, dt);
      this.goal.addScaledVector(this.keyVel, dt);
      this.moves++;
      active = true;
    }
    // the view follows the hand's heading and pitch, the eye its goal
    const kt = 1 - Math.exp(-dt / TAU_TURN);
    const dYaw = this.tYaw - this.yaw;
    const dPitch = this.tPitch - this.pitch;
    if (Math.abs(dYaw) > 1e-6 || Math.abs(dPitch) > 1e-6) {
      this.yaw += dYaw * kt;
      this.pitch += dPitch * kt;
      active = true;
    } else {
      this.yaw = this.tYaw;
      this.pitch = this.tPitch;
    }
    const gap = this.goal.distanceTo(this.eye);
    if (gap > 1e-6 * Math.max(1, this.eye.distanceTo(this.focusAt.point))) {
      this.eye.lerp(this.goal, 1 - Math.exp(-dt / TAU_MOVE));
      active = true;
    } else this.eye.copy(this.goal);
    if (this.blend) {
      this.blend.t += dt / ROLL_EASE;
      if (this.blend.t >= 1) this.blend = null;
      active = true;
    }
    this.askAhead();
    this.lens();
    this.place();
    return active || pressed;
  }

  /** The keys held: the velocity by the view's heading as shown (forward and sideways on the horizontal, normalised
   *  so two at once go no faster) and up or down, at the speed set at the first key-down. */
  private keyVelocity(): void {
    let f = 0;
    let r = 0;
    let u = 0;
    for (const [df, dr, du] of this.held.values()) {
      f += df;
      r += dr;
      u += du;
    }
    const len = Math.hypot(f, r);
    const ca = Math.cos(this.yaw);
    const sa = Math.sin(this.yaw);
    const k = len > 1e-6 ? this.speed / len : 0;
    // forward is (-sin h, -cos h) over the ground, right is (cos h, -sin h)
    this.keyVel.set(k * (-f * sa + r * ca), this.speed * Math.sign(u), k * (-f * ca - r * sa));
  }

  /** Ask for the depth at the window's centre while the eye moves (at most every PROBE_MS, one at a time, never
   *  while a zoom's own read is waiting): the near plane keeps clear of what is drawn ahead. */
  private askAhead(): void {
    // (not for the spawn's turn: a turn about one point at one height brings nothing much nearer)
    if (!this.depthAhead || this.probe.busy || this.gesture?.pending || this.orbiting) return;
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    if (now - this.probe.ms < PROBE_MS) return;
    const key = `${this.eye.x},${this.eye.y},${this.eye.z},${this.yaw},${this.pitch}`;
    if (key === this.probe.key) return;
    const at = this.eye.clone();
    this.probe.busy = true;
    this.probe.ms = now;
    this.probe.key = key;
    this.depthAhead().then(
      (d) => {
        this.probe.busy = false;
        this.probe.d = d !== null && Number.isFinite(d) ? d : Infinity;
        this.probe.at.copy(at);
      },
      () => {
        this.probe.busy = false;
      },
    );
  }

  /** Point the camera from where it stands at a point: as lookAt does, except near straight up or down, where
   *  the picture's right is taken from the heading `az` (no flip, no turn). */
  private aim(target: Vector3, az: number): void {
    const cam = this.camera;
    const f = _z.subVectors(target, cam.position);
    const len = f.length();
    const h = len > 0 ? Math.hypot(f.x, f.z) / len : 1;
    if (len === 0 || h >= 0.15) {
      cam.lookAt(target);
      return;
    }
    f.divideScalar(len);
    const ra = _x.set(Math.cos(az), 0, -Math.sin(az));
    const w = smooth((h - 0.02) / 0.13);
    if (w > 0) {
      const hl = Math.hypot(f.x, f.z);
      ra.multiplyScalar(1 - w).add(_y.set(-f.z / hl, 0, f.x / hl).multiplyScalar(w));
      if (ra.lengthSq() < 1e-6) ra.set(-f.z / hl, 0, f.x / hl);
    }
    // right, perpendicular to the line of sight; back = -forward; up = back x right
    ra.addScaledVector(f, -ra.dot(f)).normalize();
    _z.copy(f).negate();
    _y.crossVectors(_z, ra);
    cam.quaternion.setFromRotationMatrix(_m.makeBasis(ra, _y, _z));
  }

  private place(): void {
    const cam = this.camera;
    if (this.path) {
      cam.position.copy(this.flown.position);
      this.aim(this.flown.target, this.flown.az);
      if (this.flown.roll) cam.rotateZ(this.flown.roll * RAD);
    } else if (this.posed) {
      cam.position.copy(this.posed.position);
      this.aim(this.posed.target, this.yaw);
      if (this.posed.roll) cam.rotateZ(this.posed.roll * RAD);
    } else {
      cam.position.copy(this.eye);
      this.orient(this.yaw, -this.pitch);
      if (this.blend) cam.quaternion.copy(_quat.copy(this.blend.from).slerp(cam.quaternion, smooth(this.blend.t)));
    }
    cam.updateMatrixWorld();
  }

  /** The eye's basis from its heading and elevation (minus the pitch): upright, at 90 degrees the heading's right
   *  stays the picture's right (the old orbit's own basis, so the opening frame is as it was). */
  private orient(az: number, el: number): void {
    const ca = Math.cos(az);
    const sa = Math.sin(az);
    const ce = Math.cos(el);
    const se = Math.sin(el);
    _x.set(ca, 0, -sa);
    _y.set(-se * sa, ce, -se * ca);
    _z.set(sa * ce, se, ca * ce);
    this.camera.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  }

  /** The ray through a client point (CSS px) from the camera placed at `from` (the eye's goal, by default the eye),
   *  and the world point picked under it there (the engine's pick: the sea's still surface, else the ground). */
  private pickFrom(x: number, y: number, from: Vector3): { origin: Vector3; dir: Vector3; point: Vector3 | null } {
    const cam = this.camera;
    _keep.copy(cam.position);
    _keepQ.copy(cam.quaternion);
    cam.position.copy(from);
    cam.updateMatrixWorld();
    const r = this.host?.getBoundingClientRect();
    const w = r && r.width > 0 ? r.width : typeof window !== 'undefined' ? window.innerWidth : 1;
    const h = r && r.height > 0 ? r.height : this.cssHeight();
    const ox = r ? r.left : 0;
    const oy = r ? r.top : 0;
    const origin = from.clone();
    const dir = new Vector3(((x - ox) / w) * 2 - 1, 1 - ((y - oy) / h) * 2, 0.5).unproject(cam).sub(origin).normalize();
    const point = this.pickAt?.(x, y) ?? null;
    cam.position.copy(_keep);
    cam.quaternion.copy(_keepQ);
    cam.updateMatrixWorld();
    return { origin, dir, point };
  }

  /** The depth along the line of sight of what is under a client point (for a pan), or the centre's. */
  private depthAt(x: number, y: number): number {
    const hit = this.pickFrom(x, y, this.eye).point;
    const fwd = this.forward(_y);
    const d = hit ? _q.subVectors(hit, this.eye).dot(fwd) : 0;
    if (d > 1e-3) return d;
    const c = _q.subVectors(this.centre, this.eye).dot(fwd);
    if (c > 1e-3) return c;
    const h = this.heightOver(this.eye);
    return Number.isFinite(h) && h > 1e-3 ? h : 1;
  }

  /** Listen on the host for the pointer and the wheel, and on the window for the keys. */
  attach(host: HTMLElement): void {
    this.host = host;
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions): void => {
      host.addEventListener(type, fn as EventListener, opts);
      this.off.push(() => host.removeEventListener(type, fn as EventListener, opts));
    };
    on('pointerdown', (e) => this.down(e));
    on('pointermove', (e) => this.move(e));
    on('pointerup', (e) => this.up(e));
    on('pointercancel', (e) => this.up(e));
    on('lostpointercapture', (e) => this.up(e));
    on('pointerleave', () => {
      this.hover = null;
    });
    on('wheel', (e) => this.wheel(e), { passive: false });
    // the right button pans: no menu over the island
    on('contextmenu', (e) => e.preventDefault());
    // Safari's own pinch would zoom the page
    on('gesturestart' as keyof HTMLElementEventMap, (e) => e.preventDefault(), { passive: false });
    on('gesturechange' as keyof HTMLElementEventMap, (e) => e.preventDefault(), { passive: false });
    // the keys are the page's: on the window (a key the page has already taken is left to it)
    const win = host.ownerDocument.defaultView;
    if (win) {
      const onWin = <K extends keyof WindowEventMap>(type: K, fn: (e: WindowEventMap[K]) => void): void => {
        win.addEventListener(type, fn as EventListener);
        this.off.push(() => win.removeEventListener(type, fn as EventListener));
      };
      onWin('keydown', (e) => this.keyDown(e));
      onWin('keyup', (e) => this.keyUp(e));
      onWin('blur', () => this.letGoKeys());
      const doc = host.ownerDocument;
      const hidden = (): void => {
        if (doc.visibilityState === 'hidden') this.letGoKeys();
      };
      doc.addEventListener('visibilitychange', hidden);
      this.off.push(() => doc.removeEventListener('visibilitychange', hidden));
    }
  }

  detach(): void {
    for (const f of this.off) f();
    this.off.length = 0;
    this.pointers.clear();
    this.pick = null;
    this.panId = null;
    this.pinchFrom = null;
    this.endGesture();
    this.hover = null;
    this.letGoKeys();
    this.host = null;
  }

  /** The pointer's place (CSS px) if a mouse or a pen has moved over the host with no button down since the
   *  last call, else null: once a frame, for the 'move' pick. A finger never hovers. Moving over the island is
   *  not a hand on the camera: the spawn's turn and a posed vantage carry on. */
  takeHover(): { x: number; y: number } | null {
    const h = this.isLocked ? null : this.hover;
    this.hover = null;
    return h;
  }

  /** The hand did something: a posed vantage is the eye's now, the spawn's turn is over for good, the pivot goes. */
  private touched(): void {
    if (this.posed) this.leavePosed();
    this.spawnOn = false;
    this.pivotOk = false;
    this.onInput?.();
  }

  private down(e: PointerEvent): void {
    if (this.isLocked) return;
    const pan = e.pointerType !== 'touch' && e.button === 2;
    if (e.pointerType === 'mouse' && e.button !== 0 && !pan) return;
    if (pan && this.pointers.size > 0) return;
    try {
      this.host?.setPointerCapture(e.pointerId);
    } catch {
      /* a synthetic pointer has nothing to capture */
    }
    // a press on the island takes the focus off a button, so Space flies instead of pressing it
    const active = this.host?.ownerDocument.activeElement as HTMLElement | null | undefined;
    if (active && active !== this.host?.ownerDocument.body && pressable(active) && !typing(active)) active.blur();
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.hover = null;
    this.touched();
    if (pan) {
      // a pan is never a pick: no press, no click
      this.panId = e.pointerId;
      this.panDepth = this.depthAt(e.clientX, e.clientY);
      return;
    }
    if (this.pointers.size === 1) {
      this.pick = { id: e.pointerId, x: e.clientX, y: e.clientY, live: true };
      this.onPointer?.({ type: 'down', x: e.clientX, y: e.clientY });
    } else {
      this.cancelPick(e.clientX, e.clientY);
      this.pinchFrom = this.fingers();
      if (this.pinchFrom) this.panDepth = this.depthAt(this.pinchFrom.x, this.pinchFrom.y);
      // a new pinch is a new gesture: it asks for the drawn point again
      this.endGesture(true);
    }
  }

  /** The first two pointers: the point between them and their spread. */
  private fingers(): { x: number; y: number; s: number } | null {
    const p = [...this.pointers.values()];
    return p.length < 2 ? null : { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2, s: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) };
  }

  /** Two fingers since they were last read: pan by the move of the point between them, then fly toward it by the
   *  change in their spread. */
  private pinchStep(): void {
    const now = this.fingers();
    const from = this.pinchFrom;
    this.pinchFrom = now;
    if (!now || !from) return;
    if (now.x !== from.x || now.y !== from.y) this.panBy(now.x - from.x, now.y - from.y);
    if (now.s > 1 && from.s > 1 && now.s !== from.s) this.zoomStep(Math.log(from.s / now.s), now.x, now.y, 'pinch', performance.now());
  }

  private cancelPick(x: number, y: number): void {
    if (this.pick?.live) {
      this.pick.live = false;
      this.onPointer?.({ type: 'cancel', x, y });
    }
  }

  private move(e: PointerEvent): void {
    if (this.isLocked) return;
    const p = this.pointers.get(e.pointerId);
    if (!p) {
      if (this.pointers.size === 0 && e.buttons === 0 && e.pointerType !== 'touch') this.hover = { x: e.clientX, y: e.clientY };
      return;
    }
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (dx === 0 && dy === 0) return;
    this.touched();
    if (e.pointerId === this.panId) {
      this.panBy(dx, dy);
      return;
    }
    // two fingers are read together once a frame (pinchStep), not one finger's move at a time
    if (this.pointers.size >= 2) return;
    if (this.pick?.live) {
      // still a click: the view holds, and the drag, if it becomes one, starts from here
      if (Math.hypot(e.clientX - this.pick.x, e.clientY - this.pick.y) <= PICK_SLOP) return;
      this.cancelPick(e.clientX, e.clientY);
      return;
    }
    // the scene follows the hand (drag right, the view turns left; drag down, it looks up), or the other way
    this.moves++;
    this.tYaw += this.lookSign * dx * this.turnRad;
    this.tPitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, this.tPitch + this.lookSign * dy * this.turnRad));
  }

  private up(e: PointerEvent): void {
    if (!this.pointers.has(e.pointerId)) return;
    if (this.pointers.size >= 2) this.pinchStep();
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) {
      this.pinchFrom = null;
      if (this.gesture?.kind === 'pinch') this.endGesture(true);
    }
    this.touched();
    if (e.pointerId === this.panId) {
      this.panId = null;
      return;
    }
    if (this.pointers.size > 0) return;
    const wasPick = this.pick?.live === true && this.pick.id === e.pointerId;
    if (wasPick && e.type === 'pointerup') this.onPointer?.({ type: 'up', x: e.clientX, y: e.clientY });
    else this.cancelPick(e.clientX, e.clientY);
    this.pick = null;
  }

  /** Pan by a hand's move of (dx, dy) CSS px: the eye moves in the view's plane so a point at the pan's depth
   *  moves with the hand. */
  private panBy(dx: number, dy: number): void {
    const mpp = (2 * this.panDepth * Math.tan((drawnFov(this.fov, this.aspect) * RAD) / 2)) / this.cssHeight();
    const ca = Math.cos(this.yaw);
    const sa = Math.sin(this.yaw);
    const el = -this.pitch;
    const se = Math.sin(el);
    const ce = Math.cos(el);
    // right (cos h, 0, -sin h) and the view's up (-sin el sin h, cos el, -sin el cos h)
    _p.set(-dx * mpp * ca + dy * mpp * -se * sa, dy * mpp * ce, dx * mpp * sa + dy * mpp * -se * ca);
    this.eye.add(_p);
    this.goal.add(_p);
    this.moves++;
  }

  /** Let go of every key (a lock, the page losing focus, a modifier pressed): the eye stops as at a key-up. */
  private letGoKeys(): void {
    this.held.clear();
  }

  private keyDown(e: KeyboardEvent): void {
    // a modifier held (a shortcut) lets go of the flying: its key-ups may never come
    if (e.metaKey || e.ctrlKey || e.altKey) {
      this.letGoKeys();
      return;
    }
    if (this.isLocked || e.defaultPrevented || typing(e.target)) return;
    if (e.code === 'KeyC' && DEV_TOOLS) {
      e.preventDefault();
      if (e.repeat) return;
      // the view as it stands, put exactly on its line (under 0.05 degrees and 5 mm away), so what he sees after C is
      // what the line opens on; a key, so the spawn's turn stops there
      const line = this.line();
      this.touched();
      this.setPose(line);
      this.onCopy?.(line);
      return;
    }
    const dir = FLY_KEYS[e.code] ?? (this.arrows ? ARROW_KEYS[e.code] : undefined);
    if (!dir) return;
    // Space on a focused button is the button's
    if (e.code === 'Space' && pressable(e.target)) return;
    e.preventDefault();
    if (this.held.has(e.code)) return;
    if (this.held.size === 0) {
      this.touched();
      // the speed for this hold, from the height the eye flies at now (or the height it came down from)
      const h = this.heightOver(this.eye);
      this.speed = SPEED_BASE + SPEED_PER_M * (Number.isFinite(h) ? h : this.eye.distanceTo(this.slabCentre));
      if (!SPEED_OLD) {
        this.speed0 = this.speed = Math.max(this.speed, this.carry);
        const a = this.o.area;
        this.speedTop = Math.max(SPEED_TOP * this.speed0, a ? (2 * Math.max(a.hw, a.hd)) / SPEED_CROSS_S : 0);
        this.heldFor = 0;
      }
    }
    this.held.set(e.code, dir);
  }

  private keyUp(e: KeyboardEvent): void {
    // macOS sends no key-up for a key let go while Cmd is down
    if (e.key === 'Meta') this.letGoKeys();
    this.held.delete(e.code);
  }

  /**
   * Fly the eye's goal by dLog toward the point under the client point (x, y) (negative is in): along the line
   * from the goal to that point the distance s runs as ZOOM_FLOOR sinh(u), and the step moves u by dLog, so far
   * off a step scales the distance by exp(dLog) and a step out undoes a step in, while near the point a step keeps a
   * least length and the eye passes through. `anchor`, the gesture's drawn point, is the point when given (the
   * gesture then keeps its line); else the sea's still surface or the ground under the pointer in the view the eye
   * is heading for; over the void, the point on that ray as far off as the slab's centre.
   */
  private zoomAt(dLog: number, x: number, y: number, anchor: Vector3 | null = null): void {
    let point: Vector3;
    let line: Vector3 | null = null;
    const g = this.gesture;
    if (anchor) {
      point = anchor;
      if (g && g.anchor === anchor) {
        if (!g.line) {
          g.line = _q.subVectors(anchor, this.goal).clone();
          if (g.line.lengthSq() < 1e-12) g.line = this.pickFrom(x, y, this.goal).dir;
          g.line.normalize();
        }
        line = g.line;
      }
    } else {
      const r = this.pickFrom(x, y, this.goal);
      point = r.point ?? r.origin.clone().addScaledVector(r.dir, Math.max(1, this.goal.distanceTo(this.slabCentre)));
      if (point.distanceToSquared(this.goal) < 1e-12) line = r.dir;
      // the gesture keeps this point and its line from here on, as it keeps a drawn one: the void's point (as far
      // off as the slab's centre) moved with the eye, so six steps out at one pointer came back 11 m off 220 on
      // Australia, and an eye that has passed through the ground picks nothing there
      if (g) {
        point = point.clone();
        g.anchor = point;
        g.line = (line ?? _q.subVectors(point, this.goal).normalize()).clone();
        line = g.line;
      }
    }
    if (!line) line = _q.subVectors(point, this.goal).normalize().clone();
    const s = _p.subVectors(point, this.goal).dot(line);
    const s2 = ZOOM_FLOOR * Math.sinh(Math.asinh(s / ZOOM_FLOOR) + dLog);
    this.goal.addScaledVector(line, s - s2);
    if (g) this.lastZoom = { kind: g.kind, x: g.x, y: g.y, anchor: g.anchor ?? null, line: g.line, moves: this.moves };
  }

  private wheel(e: WheelEvent): void {
    // a locked island is not the wheel's: the page's scroll goes on (the Wyoming room's ask, October 9)
    if (this.isLocked) return;
    e.preventDefault();
    // a line (Firefox's notch is three) at 33 px, so a notch is Chrome's 100 px (it was 16: Firefox zoomed at half speed)
    const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? innerHeight : 1;
    // a trackpad pinch arrives as small deltas with ctrl held
    const d = e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.0012);
    this.touched();
    this.zoomStep(Math.min(0.35, Math.max(-0.35, d)), e.clientX, e.clientY, 'wheel', e.timeStamp);
  }

  /**
   * One step of a zoom gesture (dLog as zoomAt's) at the client point (x, y), at `now` ms. A wheel event further
   * than GESTURE_GAP from the last, or with the pointer moved past PICK_SLOP from where the gesture began, begins
   * a new one. Its first step asks for the drawn point under the pointer and holds the gesture's steps until it
   * comes (or HOLD_MS passes).
   */
  private zoomStep(dLog: number, x: number, y: number, kind: 'wheel' | 'pinch', now: number): void {
    let g = this.gesture;
    if (!g || g.kind !== kind || (kind === 'wheel' && (!(now - g.last <= GESTURE_GAP) || Math.hypot(x - g.x, y - g.y) > PICK_SLOP))) {
      this.endGesture(true);
      g = this.gesture = { kind, x, y, last: now, pending: false, held: [], timer: null };
      // the same pointer as the last gesture, nothing else moved since: its point and line again (no new read)
      const z = this.lastZoom;
      if (z && z.kind === kind && z.moves === this.moves && Math.hypot(x - z.x, y - z.y) <= PICK_SLOP) {
        g.anchor = z.anchor;
        if (z.line) g.line = z.line;
        g.x = z.x;
        g.y = z.y;
      }
    }
    g.last = now;
    if (g.pending) {
      g.held.push({ d: dLog, x, y });
      return;
    }
    if (g.anchor === undefined) {
      if (!this.drawnAt) {
        g.anchor = null;
      } else {
        const gesture = g;
        gesture.pending = true;
        gesture.held.push({ d: dLog, x, y });
        const settle = (p: Vector3 | null): void => {
          if (this.gesture !== gesture || !gesture.pending) return;
          if (gesture.timer !== null) clearTimeout(gesture.timer);
          gesture.timer = null;
          gesture.pending = false;
          gesture.anchor = p;
          const held = gesture.held;
          gesture.held = [];
          for (const s of held) this.zoomAt(s.d, s.x, s.y, p);
          this.onInput?.();
        };
        gesture.timer = setTimeout(() => settle(null), HOLD_MS);
        this.drawnAt(x, y).then(settle, () => settle(null));
        return;
      }
    }
    this.zoomAt(dLog, x, y, g.anchor ?? null);
  }

  /** The gesture under way ends. Steps still held go toward the ground and the sea under the pointer when the
   *  hand goes on (`flush`: a new gesture, a pinch's end), and are dropped for a lock or a set view. */
  private endGesture(flush = false): void {
    const g = this.gesture;
    if (!g) return;
    if (g.timer !== null) clearTimeout(g.timer);
    this.gesture = null;
    if (flush && g.pending) for (const s of g.held) this.zoomAt(s.d, s.x, s.y);
  }

  /** The view as the old orbit's numbers for a report: degrees and metres (the azimuth is the heading, the elevation
   *  minus the pitch, the distance the eye's from `centre`), and the centre (world metres). `free` while a posed
   *  vantage or a flight holds the camera. */
  view(): { az: number; el: number; dist: number; free: boolean; centre: [number, number, number] } {
    const c = this.centre;
    const p = this.path ? this.flown.position : this.posed ? this.posed.position : this.eye;
    return {
      az: this.yaw / RAD,
      el: -this.pitch / RAD,
      dist: p.distanceTo(c),
      free: this.posed !== null || this.path !== null,
      centre: [c.x, c.y, c.z],
    };
  }

  /** The state for the checks: the eye (pose()), its line, whether the spawn's turn runs (and has ended for good),
   *  a posed vantage, a flight, the lock, the keys' speed and velocity, the near and far planes. */
  state(): EyePose & {
    line: string;
    orbit: boolean;
    spawnEnded: boolean;
    posed: boolean;
    flying: boolean;
    locked: boolean;
    speed: number;
    velocity: [number, number, number];
    near: number;
    far: number;
  } {
    return {
      ...this.pose(),
      line: this.line(),
      orbit: this.orbiting,
      spawnEnded: !this.spawnOn,
      posed: this.posed !== null,
      flying: this.path !== null,
      locked: this.isLocked,
      speed: this.held.size > 0 ? this.speed : 0,
      velocity: [this.keyVel.x, this.keyVel.y, this.keyVel.z],
      near: this.camera.near,
      far: this.camera.far,
    };
  }
}

/** A collider as world numbers: boxes and spheres as given, an object as its world bounding box now. */
export function resolveCollider(c: { box: [number, number, number, number, number, number] } | { sphere: [number, number, number, number] } | { object: import('three/webgpu').Object3D }): RigCollider | null {
  if ('object' in c) {
    c.object.updateWorldMatrix(true, true);
    const b = new Box3().setFromObject(c.object);
    if (b.isEmpty()) return null;
    return { box: [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z] };
  }
  return c;
}
