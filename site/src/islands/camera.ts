// The island's camera: a damped orbit about a centre that the hand can move, with an idle drift. No walking.
//
//   drag      orbits: azimuth free, elevation between hard limits that the drag slides along (it stops at a
//             limit exactly while its sideways part still turns the azimuth; no give past it, nothing pulls
//             back), up to straight down. A press that has not yet travelled PICK_SLOP is still a click and
//             turns nothing.
//   wheel     zooms toward the point under the pointer (a pinch on a trackpad arrives as a wheel with ctrl held),
//             both ways: a step in scales the orbit about that point by the step, a step out by the same factor
//             the other way, so the point stays under the pointer and a step out and back in at the same pointer
//             leaves the centre where it was. Only above the opening distance (the fitted one, where the page
//             opens) does a step out carry the centre home, in proportion to the zoom left to the farthest
//             distance, reaching home exactly there: below the opening distance nothing pulls the centre home,
//             and from the farthest distance the opening view is always one zoom away. The point is what is
//             drawn there (a dome, a house, a dog): at a gesture's first step, in or out, the frame's depth
//             under the pointer is read on the GPU (drawnAt, a frame or two) and the gesture's zoom is held until
//             it comes, at most HOLD_MS; it wins where it stands in front of the ground and the sea, and the
//             gesture keeps it. Else, or if it has not come in time, the ground or the sea under the pointer at
//             each step, as ever; over the void, the centre. A gesture is a run of wheel events less than
//             GESTURE_GAP apart with the pointer within PICK_SLOP of where it began, or one pinch.
//   pinch     two fingers, read together once a frame: the point between them pans with the hand and their
//             spread zooms about it (about the drawn point as the wheel does, asked at its first step)
//   pan       right-drag, shift-drag, two fingers: the centre travels over the ground with the hand (never a pick)
//   keys      W A S D, and the arrows where `arrows` is on (a lab page; the islands page keeps its arrows for its
//             switch): the centre travels over the ground in the view's heading (W forward along the azimuth's
//             ground direction, S back, A and D sideways; two at once go diagonally at the same speed), at
//             KEY_SPEED of the window's width on the ground a second, rising over KEY_RAMP_S held to KEY_RAMP
//             times that (a gentle start, then gathering speed), and KEY_FAST times faster with Shift. Like the pan it rises and falls with the
//             ground and stays over the slab; the shown centre follows by the camera's one exponential, so it
//             eases in and out and stops without coming back. A key held with Cmd, Ctrl or Alt, a key typed
//             into a text field, and any key while `locked` do nothing; a key the page has taken already
//             (defaultPrevented) is the page's.
//   release   the orbit keeps the hand's speed, capped, and loses it in about half a second; its turn stops
//             where going on would make the ground lift the camera (turnBy), as its elevation stops at a limit
//   idle      after about 0.6 s without a hand the azimuth begins to turn by itself, easing in over 3 s,
//             in the direction of the last throw, slower as the camera comes close, and held where turning on
//             would make the ground lift the camera
//   flight    a scripted path from wherever the camera is to a vantage (the descent, engine.ts): beginFlight,
//             fly(progress), endFlight. While `locked` no pointer, no wheel and no key reaches the camera or the
//             picks. A vantage with a `frame` (the arrival's cut) lands off-axis: its last frame is a window of
//             tangents about the principal ray, a photograph's crop at this window's aspect, eased from the orbit's
//             own window along the flight and drawn through three's view offset (lens)
//
// The hand's pose and the limits. The elevation and the distance the hand set are kept as the hand set them; what
// the camera heads for is that pose within the limits where the centre is (`limits`, `close`) and clear of the
// ground and the colliders (resolve). A limit or the ground may hold the camera up or off while it applies; once it
// lets go the camera goes back to the hand's pose, by the same exponential, with no spring. A hand's step away from
// a hold starts from where the camera is held (a drag up, a zoom out), so nothing has a dead zone.
//
// Everything is integrated on the time between drawn frames (requestAnimationFrame timestamps) with
// exponential smoothing, so 60 Hz, 120 Hz and a locked 60 feel the same, and nothing overshoots: every shown
// number approaches its target from one side. The centre follows its target at the rate that keeps a zoom's
// point still on the screen (a straight line toward the target, never past it). Angles are radians inside,
// degrees at the edges of the API. Azimuth 0 looks from the near edge (+z); positive azimuth carries the camera
// toward +x. The orbit's picture is oriented from the azimuth and the elevation (right = (cos az, 0, -sin az)),
// so straight down keeps the slab's far edge at the top and turns with the azimuth.
//
// Two drift presets for Jack to choose between, by address (they override the def on any island):
//   ?orbit=a   elevation 30 degrees, one turn in 150 s (the default)
//   ?orbit=b   elevation 42 degrees, one turn in 240 s
import { Box3, Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three/webgpu';

const RAD = Math.PI / 180;
const HALF_PI = Math.PI / 2;
/** Time constant of the camera following its target, s. */
const TAU_FOLLOW = 0.1;
/** Time constant of a throw dying away, s. */
const TAU_THROW = 0.45;
/** The margin past the farthest distance the far plane allows for, in log distance. */
const GIVE_DIST = 0.09;
/** The zoom's soft stop: within this much log distance of a distance limit, each step closes an exponentially
 *  smaller share of what is left, so the zoom slows into the limit and never passes it (no give, no pull-back). */
const SOFT_DIST = 0.1;
/** A throw's cap, radians per second. */
const MAX_THROW_AZ = 2.4;
const MAX_THROW_EL = 1.2;
/** Radians per CSS px of drag. */
const DRAG_AZ = 0.25 * RAD;
const DRAG_EL = 0.2 * RAD;
/** The drift waits this long after the last input, then eases in over this long, s. */
const DRIFT_WAIT = 0.6;
const DRIFT_EASE = 3;
/** The drift's speed at the closest distance, as a share of its speed at the opening one. */
const DRIFT_CLOSE = 1 / 3;
/** A press that travels farther than this is a drag, not a pick, CSS px. */
const PICK_SLOP = 5;
/** `camera.close` takes full effect at its distance and none at this many times it (eased in log distance). */
const CLOSE_BAND = Math.log(1.6);
/** The keys: the start's speed, in widths of the window on the ground (at the centre) a second; what it rises to
 *  over KEY_RAMP_S held, as a multiple (by smootherstep, so the first half second is no faster than the old rise
 *  to 3 widths a second over 2 s, and a held key keeps gathering speed to 12 widths a second at 3 s: 200 m from
 *  Australia's 6 m view in about 4 s); Shift's multiple. A tap moves a little; a held key crosses ground fast. */
const KEY_SPEED = 0.5;
const KEY_RAMP = 24;
const KEY_RAMP_S = 3;
const KEY_FAST = 2.5;
/** Which way each key travels: [forward, right]. The arrows only where `arrows` is on. */
const TRAVEL_KEYS: Record<string, [number, number]> = { KeyW: [1, 0], KeyS: [-1, 0], KeyA: [0, -1], KeyD: [0, 1] };
const ARROW_KEYS: Record<string, [number, number]> = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
/** The near plane: this share of the distance, between NEAR_MIN and the island's own near (the ceiling). */
const NEAR_SHARE = 0.02;
const NEAR_MIN = 0.01;
/** The fit's lens shift holds up to this far above the opening elevation, then eases to none at straight down
 *  (so the opening view and its neighbourhood are exactly as they were). */
const SHIFT_HOLD = 10 * RAD;
/** A pan's forward step is the vertical one over the sine of the elevation, but never over less than this. */
const PAN_MIN_SIN = Math.sin(12 * RAD);
/** Wheel events further apart than this begin a new zoom gesture (which asks for the drawn point again), ms. */
const GESTURE_GAP = 300;
/** A gesture's zoom waits at most this long for the drawn point under the pointer, then goes about the ground, ms. */
const HOLD_MS = 40;
/** The search for a clear pose: elevation in steps of this, distance in factors of this. */
const CLEAR_EL_STEP = 0.5 * RAD;
const CLEAR_DIST_STEP = 1.01;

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
  minElevation: number;
  /** Degrees, at most 90 (straight down). */
  maxElevation: number;
  /** Metres; null: 0.45 and 1.7 of the fitted distance. */
  minDistance: number | null;
  maxDistance: number | null;
  driftPeriod: number;
  target: [number, number, number];
  /** Half extents and vertical range of what must stay in the window through a whole turn. */
  box: { hw: number; hd: number; y0: number; y1: number };
  /** The slab's half extents: the centre stays over it, and the ground (`ground`) stands only there. */
  area?: { hw: number; hd: number };
  /** The island's near plane, metres: the ceiling of the near plane, which follows the distance when close. */
  near?: number;
  /** Metres kept between the camera and the ground; null: four times the near plane. */
  clearance?: number | null;
  /** The closest distance and lowest elevation (degrees) that hold where the centre is (world x, z). */
  limits?: (x: number, z: number) => { minDistance?: number; minElevation?: number };
  /** Within `distance` metres, elevation may go down to `minElevation` degrees (eased in across CLOSE_BAND). */
  close?: { distance: number; minElevation: number };
  /** Below `below` degrees of elevation, the line `angle` degrees above the horizon is held `top` of the window's
   *  height under the page's words (`frameTop`); back to the orbit's own lens shift across `band` degrees. */
  horizon?: { below: number; top: number; angle?: number; band?: number };
  /** The vertical field of view (degrees) at an elevation (degrees) and distance (metres); clamped to 10..90. */
  lens?: (elevation: number, distance: number) => number;
}

/** What the camera never enters, resolved to world numbers (boxes min and max corners). */
export type RigCollider = { box: [number, number, number, number, number, number] } | { sphere: [number, number, number, number] };

export interface RigPointer {
  type: 'down' | 'up' | 'cancel';
  x: number;
  y: number;
}

const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};
/** Whether a key went to something that takes typing (a text field, a select, an editable element). */
const typing = (t: EventTarget | null): boolean => {
  const el = t as (HTMLElement & { type?: string }) | null;
  if (!el || typeof el.closest !== 'function') return false;
  if (el.isContentEditable || el.closest('textarea, select, [contenteditable]:not([contenteditable="false"])')) return true;
  return el.tagName === 'INPUT' && !/^(button|checkbox|radio|range|reset|submit|image|color|file)$/i.test(el.type ?? '');
};
/** A flight's ease: no speed and no acceleration at either end. */
const glide = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * c * (c * (c * 6 - 15) + 10);
};
/** A flight carries the speed the orbit had when it began, and loses it over about this long, s. */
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
}
/** A window's edges as tangents about the line of sight: left, right, bottom, top. */
export type Bounds = [number, number, number, number];

interface Flight {
  seconds: number;
  /** azimuth, elevation, log distance about the orbit's pivot: where it began, how far it goes, the speed it began with */
  from: [number, number, number];
  delta: [number, number, number];
  speed: [number, number, number];
  look0: Vector3;
  look1: Vector3;
  fov0: number;
  fov1: number;
  roll0: number;
  roll1: number;
  shift0: number;
  /** the last frame as an off-axis window (Vantage.frame); the lens then eases between windows */
  frame: ((aspect: number) => Bounds | null) | null;
  lift: number;
  /** what to go back to: the orbit as shown (its centre included), or the free vantage */
  back: { az: number; el: number; dist: number; centre: Vector3; free: { position: Vector3; target: Vector3; fov: number; roll: number } | null };
}

const _m = new Matrix4();
const _x = new Vector3();
const _y = new Vector3();
const _z = new Vector3();
const _p = new Vector3();
const _keep = new Vector3();
const _keepQ = new Quaternion();

export class CameraRig {
  readonly camera: PerspectiveCamera;
  /** Shown: radians, radians, metres. */
  az: number;
  el: number;
  dist: number;
  /** Whether the idle drift runs (the still tier turns it off). */
  drift = true;
  /** Called for a press, a click and a press that became a drag. */
  onPointer: ((p: RigPointer) => void) | null = null;
  /** Called when the hand has done something (the still tier draws on it). */
  onInput: (() => void) | null = null;
  /** The world point under a client point (CSS px) as the camera is shown, or null over the void (the engine's). */
  pickAt: ((x: number, y: number) => Vector3 | null) | null = null;
  /** What is drawn under a client point in the frame on the screen (its depth, read on the GPU), when it stands
   *  in front of the ground and the sea; null where it does not, over the void, or when the read fails (the
   *  engine's). Resolves when the GPU has finished that frame, usually within a frame or two. */
  drawnAt: ((x: number, y: number) => Promise<Vector3 | null>) | null = null;
  /** The ground's height at world (x, z), over `area` (the engine's heightAt). */
  ground: ((x: number, z: number) => number) | null = null;
  /** What the camera never enters (the engine resolves `camera.colliders` after build). */
  colliders: RigCollider[] = [];
  /** The page's words band along the top, CSS px (ctx.frame.top), for `horizon`. */
  frameTop = 0;
  /** Whether the arrow keys travel (a lab page) or are left to the page (the islands page's switch turns it off). */
  arrows = true;
  /** Where a mouse or a pen last passed over the host with no button down, until takeHover() reads it. */
  private hover: { x: number; y: number } | null = null;
  /** No pointer, no wheel and no key moves the camera, and no press, click or hover is reported (a descent sets it). */
  private isLocked = false;

  private o: RigOptions;
  private host: HTMLElement | null = null;
  /** the hand's pose: azimuth, elevation, log distance (what the hand set; the limits do not write into it) */
  private tAz: number;
  private tEl: number;
  private tLog: number;
  /** what the camera heads for: the hand's elevation and distance within the limits where the centre is, then
   *  clear of the ground and the colliders (update) */
  private eEl: number;
  private eLog = 0;
  /** the travel keys held (their code and [forward, right]), how long any has been held (s), Shift */
  private held = new Map<string, [number, number]>();
  private heldFor = 0;
  private fast = false;
  private vAz = 0;
  private vEl = 0;
  private driftDir = 1;
  private idle = 1e3;
  private fitted = 1;
  private aspect = 1;
  /** the lens shift that centres the slab at the opening elevation (fit) */
  private fitShift = 0;
  /** the orbit's lens as last shown: vertical field of view (degrees) and shift */
  private shownFov: number;
  private shownShift = 0;
  private baseMinLog = 0;
  private minLog = 0;
  private maxLog = 0;
  /** the elevation limits where the centre is, radians */
  private minEl: number;
  private maxEl: number;
  private pointers = new Map<number, { x: number; y: number }>();
  private pick: { id: number; x: number; y: number; live: boolean } | null = null;
  /** the pointer that pans (right button, or shift held at the press) */
  private panId: number | null = null;
  /** two fingers as last read: the point between them and their spread, CSS px */
  private pinchFrom: { x: number; y: number; s: number } | null = null;
  /** The zoom gesture under way: its kind, where it began (CSS px), its last step (ms), and the point it zooms
   *  about: undefined until its first step, then pending while the drawn point is read (its steps held),
   *  then the drawn point, or null for the ground and the sea under the pointer at each step. */
  private gesture: {
    kind: 'wheel' | 'pinch';
    x: number;
    y: number;
    last: number;
    anchor?: Vector3 | null;
    pending: boolean;
    held: { d: number; x: number; y: number }[];
    timer: ReturnType<typeof setTimeout> | null;
  } | null = null;
  private lastMove = 0;
  private free: { position: Vector3; target: Vector3; fov: number; roll: number } | null = null;
  private path: Flight | null = null;
  /** the pose a flight has reached */
  private flown = { position: new Vector3(), target: new Vector3(), fov: 32, roll: 0, shift: 0, az: 0, bounds: null as Bounds | null };
  /** the shown orbit's speed over the last update: radians, radians, log metres per second */
  private shownSpeed: [number, number, number] = [0, 0, 0];
  /** the orbit's centre: shown, its target, and home (where the opening view turns about) */
  private target = new Vector3();
  private tTarget = new Vector3();
  private home = new Vector3();
  private off: (() => void)[] = [];
  /** the island's near plane: the near plane's ceiling */
  private readonly nearCeil: number;

  constructor(o: RigOptions, aspect: number) {
    this.o = o;
    this.nearCeil = o.near ?? 1;
    this.camera = new PerspectiveCamera(o.fov, aspect, this.nearCeil, 1000);
    this.home.fromArray(o.target);
    this.target.copy(this.home);
    this.tTarget.copy(this.home);
    this.az = this.tAz = o.azimuth * RAD;
    this.el = this.tEl = this.eEl = o.elevation * RAD;
    this.shownFov = o.fov;
    this.minEl = o.minElevation * RAD;
    this.maxEl = Math.min(90, o.maxElevation) * RAD;
    this.dist = 1;
    this.tLog = 0;
    this.setAspect(aspect, true);
    this.place();
  }

  /**
   * The distance at which the box stays inside the window through a whole turn at the starting elevation, and
   * the lens shift that centres it: the near half of a slab seen from above spreads lower in the frame than
   * its far half rises, so the picture is slid up (a shifted lens, not a tilted camera: the orbit's centre and
   * the verticals stay where they are).
   */
  private fit(aspect: number): { distance: number; shift: number } {
    const { hw, hd, y0, y1 } = this.o.box;
    const t = this.o.target;
    const ty = Math.tan((this.o.fov * RAD) / 2);
    const tx = ty * aspect;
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

  /** The window's shape changed: refit, keeping the zoom the hand had set as a ratio of the fitted distance. */
  setAspect(aspect: number, first = false): void {
    const before = this.fitted;
    this.aspect = aspect;
    const fit = this.fit(aspect);
    this.fitted = this.o.distance ?? fit.distance * this.o.zoom;
    this.fitShift = this.o.distance === null ? fit.shift : 0;
    this.baseMinLog = Math.log(this.o.minDistance ?? this.fitted * 0.45);
    this.maxLog = Math.log(this.o.maxDistance ?? this.fitted * 1.7);
    this.minLog = Math.min(this.baseMinLog, this.maxLog - 0.01);
    if (first) {
      this.tLog = this.eLog = Math.log(this.fitted);
      this.dist = this.fitted;
    } else if (this.o.distance === null) {
      const k = Math.log(this.fitted / before);
      this.tLog += k;
      this.eLog += k;
      this.dist *= Math.exp(k);
    }
    this.lens();
  }

  /** The window's height, CSS px. */
  private cssHeight(): number {
    return Math.max(1, this.host?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 1));
  }

  /** The orbit's field of view: the island's lens at this elevation and distance, or its fixed one. */
  private orbitFov(): number {
    if (!this.o.lens) return this.o.fov;
    const f = this.o.lens(this.el / RAD, this.dist);
    return Number.isFinite(f) ? Math.min(90, Math.max(10, f)) : this.o.fov;
  }

  /** The orbit's lens shift: the fit's, easing to none as the elevation goes from the opening one to straight
   *  down; under `horizon.below` the shift that holds the horizon's line where the island asked. */
  private orbitShift(fov: number): number {
    const el0 = this.o.elevation * RAD;
    let s = this.fitShift;
    const from = Math.min(el0 + SHIFT_HOLD, (el0 + HALF_PI) / 2);
    if (s !== 0 && this.el > from) s *= 1 - smooth((this.el - from) / (HALF_PI - from));
    const h = this.o.horizon;
    if (h) {
      const w = 1 - smooth((this.el / RAD - h.below) / Math.max(1e-3, h.band ?? 6));
      if (w > 0) {
        // the held line, `angle` above the horizon, is el + angle above the optical axis
        const a = Math.min(89 * RAD, this.el + (h.angle ?? 0) * RAD);
        const full = Math.tan(a) / Math.tan((fov * RAD) / 2);
        const want = 1 - 2 * (this.frameTop / this.cssHeight() + h.top);
        s += ((want - full) / 2 - s) * w;
      }
    }
    return s;
  }

  /** The near plane for a distance: a share of it, never above the island's own near. */
  private nearFor(d: number): number {
    return Math.min(this.nearCeil, Math.max(NEAR_MIN, d * NEAR_SHARE));
  }
  /** The near plane off the orbit (a flight, a free vantage): half the camera's height over the surface under it,
   *  never above the island's own near, so a vantage at eye level keeps the ground at its feet whatever the
   *  island's near is (an island may then give a large near for its orbit's depth precision). */
  private nearAt(p: Vector3): number {
    const a = this.o.area;
    if (!this.ground || !a) return this.nearCeil;
    const x = Math.min(a.hw, Math.max(-a.hw, p.x));
    const z = Math.min(a.hd, Math.max(-a.hd, p.z));
    return Math.min(this.nearCeil, Math.max(NEAR_MIN, 0.5 * (p.y - this.ground(x, z))));
  }

  /** Metres the camera keeps from the ground and the colliders at a distance from the centre. */
  private clearanceFor(d: number): number {
    return this.o.clearance ?? 4 * this.nearFor(d);
  }

  /** The projection for the orbit (shifted, the island's lens), a free vantage (a plain pinhole) or a flight. */
  private lens(): void {
    const cam = this.camera;
    let fov: number;
    let shift: number;
    let near: number;
    if (this.path && this.flown.bounds) {
      // an off-axis window: the full frame is the least one centred on the line of sight that holds it, and the
      // window is its part (three's view offset), so the picture is exactly that crop
      const [l, r, b, t] = this.flown.bounds;
      const hx = Math.max(Math.abs(l), Math.abs(r), 1e-6);
      const hy = Math.max(Math.abs(b), Math.abs(t), 1e-6);
      cam.fov = (2 * Math.atan(hy)) / RAD;
      cam.aspect = hx / hy;
      cam.near = this.nearAt(this.flown.position);
      cam.setViewOffset(2 * hx, 2 * hy, l + hx, hy - t, r - l, t - b);
      cam.updateProjectionMatrix();
      return;
    }
    if (this.path) {
      fov = this.flown.fov;
      shift = this.flown.shift;
      near = this.nearAt(this.flown.position);
    } else if (this.free) {
      fov = this.free.fov;
      shift = 0;
      near = this.nearAt(this.free.position);
    } else {
      fov = this.orbitFov();
      shift = this.orbitShift(fov);
      near = this.nearFor(this.dist);
      this.shownFov = fov;
      this.shownShift = shift;
    }
    const view = cam.view;
    const same = cam.fov === fov && cam.near === near && (shift === 0 ? view === null || !view.enabled : view !== null && view.enabled && view.offsetY === shift && view.fullWidth === this.aspect);
    if (same && cam.aspect === this.aspect) return;
    cam.fov = fov;
    cam.near = near;
    cam.aspect = this.aspect;
    if (shift === 0) cam.clearViewOffset();
    else cam.setViewOffset(this.aspect, 1, 0, shift, this.aspect, 1);
    cam.updateProjectionMatrix();
  }

  /** The orbit's own distance for this window (zoom 1). */
  get fittedDistance(): number {
    return this.fitted;
  }
  /** The point the camera looks at: the orbit's centre, a free vantage's target, or a flight's (read only). */
  get centre(): Vector3 {
    return this.path ? this.flown.target : this.free ? this.free.target : this.target;
  }
  get maxDistance(): number {
    return Math.exp(this.maxLog + GIVE_DIST);
  }
  get isFree(): boolean {
    return this.free !== null;
  }
  get pressed(): boolean {
    return this.pointers.size > 0;
  }
  get flying(): boolean {
    return this.path !== null;
  }
  get locked(): boolean {
    return this.isLocked;
  }
  /** Locking lets go of whatever the hand held: a press in progress is cancelled, a throw is dropped. */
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
    this.vAz = this.vEl = 0;
    this.letGoKeys();
  }

  /** Set the orbit at once (degrees, metres, a world point for the centre): no easing, no throw; the drift
   *  waits as after any input. */
  setView(v: { az?: number; el?: number; dist?: number; centre?: [number, number, number] }): void {
    this.path = null;
    this.endGesture();
    if (this.free) this.leaveFree();
    if (v.az !== undefined) this.az = this.tAz = v.az * RAD;
    if (v.el !== undefined) this.el = this.tEl = this.eEl = Math.min(HALF_PI, v.el * RAD);
    if (v.dist !== undefined) {
      this.dist = v.dist;
      this.tLog = this.eLog = Math.log(v.dist);
    }
    if (v.centre) {
      this.target.fromArray(v.centre);
      this.tTarget.copy(this.target);
    }
    this.vAz = this.vEl = 0;
    this.idle = 0;
    this.lens();
    this.place();
  }

  /** A free vantage: the camera anywhere, looking at a point, rolled about its line of sight by `roll` degrees
   *  (Vantage); the orbit and the drift rest until setView or a hand. */
  setFree(position: [number, number, number], target: [number, number, number], fov?: number, roll = 0): void {
    this.path = null;
    this.endGesture();
    this.free = { position: new Vector3().fromArray(position), target: new Vector3().fromArray(target), fov: fov ?? this.o.fov, roll };
    this.vAz = this.vEl = 0;
    this.lens();
    this.place();
  }

  /**
   * A flight from wherever the camera is to a vantage, over `seconds`; fly(progress) then places it.
   * The path is the orbit's own coordinates about its pivot (azimuth the short way round, elevation, distance)
   * eased together with the point looked at, the field of view, the roll and the orbit's lens shift, so the
   * first frame is the orbit's own picture and the last is the vantage's. The pivot is the centre as shown
   * (where the hand left it). The speed the orbit had (the drift, a throw) is carried in and dies away, so
   * nothing stops dead at the start. `ground(x, z)` is the world's height: where the path would come within
   * FLIGHT_CLEAR of it the whole path is lifted in an arc.
   */
  beginFlight(to: Vantage, seconds: number, ground?: (x: number, z: number) => number): void {
    const from = this.camera.position.clone().sub(this.target);
    const d0 = Math.max(1e-3, from.length());
    const end = new Vector3().fromArray(to.position).sub(this.target);
    const d1 = Math.max(1e-3, end.length());
    const sph = (v: Vector3, d: number): [number, number, number] => [Math.atan2(v.x, v.z), Math.asin(Math.max(-1, Math.min(1, v.y / d))), Math.log(d)];
    const a = this.free ? sph(from, d0) : ([this.az, this.el, Math.log(this.dist)] as [number, number, number]);
    const b = sph(end, d1);
    let turn = (b[0] - a[0]) % (2 * Math.PI);
    if (turn > Math.PI) turn -= 2 * Math.PI;
    if (turn <= -Math.PI) turn += 2 * Math.PI;
    const speed: [number, number, number] = this.free ? [0, 0, 0] : [...this.shownSpeed];
    const carried = TAU_CARRY * (1 - Math.exp(-seconds / TAU_CARRY));
    const delta: [number, number, number] = [turn - speed[0] * carried, b[1] - a[1] - speed[1] * carried, b[2] - a[2] - speed[2] * carried];
    this.path = {
      seconds,
      from: a,
      delta,
      speed,
      look0: (this.free ? this.free.target : this.target).clone(),
      look1: new Vector3().fromArray(to.target),
      fov0: this.free ? this.free.fov : this.shownFov,
      fov1: to.fov ?? this.o.fov,
      roll0: this.free ? this.free.roll : 0,
      roll1: to.roll ?? 0,
      shift0: this.free ? 0 : this.shownShift,
      frame: to.frame ?? null,
      lift: 0,
      back: { az: this.az, el: this.el, dist: this.dist, centre: this.target.clone(), free: this.free },
    };
    this.free = null;
    this.vAz = this.vEl = 0;
    if (ground) {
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

  private flightPosition(p: number, out: Vector3): Vector3 {
    const f = this.path!;
    const e = glide(p);
    const carry = TAU_CARRY * (1 - Math.exp((-p * f.seconds) / TAU_CARRY));
    const az = f.from[0] + f.delta[0] * e + f.speed[0] * carry;
    const el = f.from[1] + f.delta[1] * e + f.speed[1] * carry;
    const dist = Math.exp(f.from[2] + f.delta[2] * e + f.speed[2] * carry);
    const c = Math.cos(el);
    this.flown.az = az;
    return out.set(
      this.target.x + dist * Math.sin(az) * c,
      this.target.y + dist * Math.sin(el) + f.lift * Math.sin(Math.PI * e),
      this.target.z + dist * Math.cos(az) * c,
    );
  }

  /** Place the camera at `progress` (0 to 1) of the flight. */
  fly(progress: number): void {
    const f = this.path;
    if (!f) return;
    const p = Math.min(1, Math.max(0, progress));
    const e = glide(p);
    this.flightPosition(p, this.flown.position);
    this.flown.target.lerpVectors(f.look0, f.look1, e);
    this.flown.fov = f.fov0 + (f.fov1 - f.fov0) * e;
    this.flown.roll = f.roll0 + (f.roll1 - f.roll0) * e;
    this.flown.shift = f.shift0 * (1 - e);
    // an off-axis last frame: the window's edges eased from the orbit's own (its lens shift included) to it
    const b1 = f.frame?.(this.aspect) ?? null;
    if (b1) {
      const t = Math.tan((f.fov0 * RAD) / 2);
      const b0: Bounds = [-t * this.aspect, t * this.aspect, -t - 2 * t * f.shift0, t - 2 * t * f.shift0];
      this.flown.bounds = [0, 1, 2, 3].map((i) => b0[i] + (b1[i] - b0[i]) * e) as Bounds;
    } else this.flown.bounds = null;
    this.lens();
    this.place();
  }

  /** The flight is over: the camera is back where it left from (the orbit as it was shown, its centre
   *  included, or the free vantage), at rest; the drift waits as after any input. */
  endFlight(): void {
    const f = this.path;
    if (!f) return;
    this.path = null;
    this.free = f.back.free;
    this.az = this.tAz = f.back.az;
    this.el = this.tEl = this.eEl = f.back.el;
    this.dist = f.back.dist;
    this.tLog = this.eLog = Math.log(f.back.dist);
    this.target.copy(f.back.centre);
    this.tTarget.copy(f.back.centre);
    this.vAz = this.vEl = 0;
    this.shownSpeed = [0, 0, 0];
    this.idle = 0;
    this.lens();
    this.place();
  }

  private leaveFree(): void {
    this.free = null;
    this.lens();
  }

  /** The limits where the centre's target is: the island's by place, then `close` lowering the elevation. */
  private limitsHere(): void {
    const lim = this.o.limits?.(this.tTarget.x, this.tTarget.z);
    const minD = lim?.minDistance;
    this.minLog = Math.min(minD !== undefined && minD > 0 ? Math.log(minD) : this.baseMinLog, this.maxLog - 0.01);
    let minEl = (lim?.minElevation ?? this.o.minElevation) * RAD;
    const close = this.o.close;
    if (close && close.minElevation * RAD < minEl) {
      // the hand's distance as the limits hold it
      const lg = Math.min(this.maxLog, Math.max(this.minLog, this.tLog));
      const w = 1 - smooth((lg - Math.log(close.distance)) / CLOSE_BAND);
      minEl -= w * (minEl - close.minElevation * RAD);
    }
    this.maxEl = Math.min(90, this.o.maxElevation) * RAD;
    this.minEl = Math.min(minEl, this.maxEl);
  }

  /** The orbit's camera position for a centre, azimuth, elevation and distance. */
  private static at(c: Vector3, az: number, el: number, d: number, out: Vector3): Vector3 {
    const ce = Math.cos(el);
    return out.set(c.x + d * Math.sin(az) * ce, c.y + d * Math.sin(el), c.z + d * Math.cos(az) * ce);
  }

  /** Whether a camera at p keeps `c` metres above the ground over the slab and `c` outside every collider. */
  private clearOf(p: Vector3, c: number): boolean {
    const a = this.o.area;
    if (this.ground && a && Math.abs(p.x) <= a.hw + c && Math.abs(p.z) <= a.hd + c) {
      const gx = Math.min(a.hw, Math.max(-a.hw, p.x));
      const gz = Math.min(a.hd, Math.max(-a.hd, p.z));
      if (p.y < this.ground(gx, gz) + c) return false;
    }
    for (const k of this.colliders) {
      if ('box' in k) {
        const b = k.box;
        if (p.x > b[0] - c && p.x < b[3] + c && p.y > b[1] - c && p.y < b[4] + c && p.z > b[2] - c && p.z < b[5] + c) return false;
      } else {
        const s = k.sphere;
        const r = s[3] + c;
        if ((p.x - s[0]) ** 2 + (p.y - s[1]) ** 2 + (p.z - s[2]) ** 2 < r * r) return false;
      }
    }
    return true;
  }

  /**
   * The nearest clear pose to (el, log d) about centre c at azimuth az: the least elevation above el that clears
   * (at this distance) or the least distance beyond d that clears (at this elevation), whichever moves the
   * camera less; [el, lg] itself when it is clear. Coming down onto the ground raises the elevation; coming in
   * sideways against a wall or a collider holds the distance off.
   */
  private resolve(c: Vector3, az: number, el: number, lg: number): [number, number] {
    const d = Math.exp(lg);
    const cl = this.clearanceFor(d);
    if (this.clearOf(CameraRig.at(c, az, el, d, _p), cl)) return [el, lg];
    let up = NaN;
    for (let e = el; e < HALF_PI; ) {
      const next = Math.min(HALF_PI, e + CLEAR_EL_STEP);
      if (this.clearOf(CameraRig.at(c, az, next, d, _p), cl)) {
        let lo = e;
        let hi = next;
        for (let i = 0; i < 12; i++) {
          const m = (lo + hi) / 2;
          if (this.clearOf(CameraRig.at(c, az, m, d, _p), cl)) hi = m;
          else lo = m;
        }
        up = hi;
        break;
      }
      e = next;
    }
    let out = NaN;
    const far = Math.max(this.maxDistance, d) * 1.5;
    for (let t = d; t < far; ) {
      const next = t * CLEAR_DIST_STEP + cl * 0.25;
      if (this.clearOf(CameraRig.at(c, az, el, next, _p), this.clearanceFor(next))) {
        let lo = t;
        let hi = next;
        for (let i = 0; i < 12; i++) {
          const m = (lo + hi) / 2;
          if (this.clearOf(CameraRig.at(c, az, el, m, _p), this.clearanceFor(m))) hi = m;
          else lo = m;
        }
        out = hi;
        break;
      }
      t = next;
    }
    const costUp = Number.isFinite(up) ? (up - el) * d : Infinity;
    const costOut = Number.isFinite(out) ? out - d : Infinity;
    if (costUp === Infinity && costOut === Infinity) return [el, lg];
    return costUp <= costOut ? [up, lg] : [el, Math.log(out)];
  }

  /** Advance by dt seconds. True while the camera is moving or will move by itself. */
  update(dt: number): boolean {
    if (this.free || this.path) return false;
    const was: [number, number, number] = [this.az, this.el, Math.log(this.dist)];
    const pressed = this.pointers.size > 0;
    this.limitsHere();
    if (this.pointers.size >= 2) this.pinchStep();
    const minEl = this.minEl;
    const maxEl = this.maxEl;
    this.idle += dt;
    let active = false;
    // the keys: the centre travels while one is held
    if (this.held.size > 0) {
      this.keyStep(dt);
      this.idle = 0;
      active = true;
    } else this.heldFor = 0;
    if (!pressed) {
      // the throw: it stops at an elevation limit
      if (this.vAz !== 0 || this.vEl !== 0) {
        if (this.vEl !== 0 && this.stepEl(this.vEl * dt)) this.vEl = 0;
        // and where going on would lift the camera over the ground
        if (this.vAz !== 0 && this.turnBy(this.vAz * dt, true)) this.vAz = 0;
        const k = Math.exp(-dt / TAU_THROW);
        this.vAz *= k;
        this.vEl *= k;
        // a throw is over below a quarter of a degree a second (the still tier stops drawing then)
        if (Math.abs(this.vAz) < 4e-3) this.vAz = 0;
        if (Math.abs(this.vEl) < 4e-3) this.vEl = 0;
        active = true;
      }
      // the idle drift, slower as the camera comes close
      if (this.drift && this.o.driftPeriod > 0) {
        const g = smooth((this.idle - DRIFT_WAIT) / DRIFT_EASE);
        const homeLog = Math.log(this.fitted);
        const near = smooth((Math.log(this.dist) - this.minLog) / Math.max(0.1, homeLog - this.minLog));
        const pace = DRIFT_CLOSE + (1 - DRIFT_CLOSE) * near;
        // held where turning on would lift the camera over the ground (it goes on when the hand moves it)
        if (g === 0 || !this.turnBy(this.driftDir * ((2 * Math.PI) / this.o.driftPeriod) * g * pace * dt, false)) active = true;
      }
    }
    // What the camera heads for: the hand's elevation and distance within the limits where the centre is, then
    // clear of the ground and the colliders. Nothing here writes back into the hand's pose, so when a limit or
    // the ground lets go the camera goes back to where the hand left it.
    let eEl = Math.min(maxEl, Math.max(minEl, this.tEl));
    let eLog = Math.min(this.maxLog, Math.max(this.minLog, this.tLog));
    if (this.ground || this.colliders.length) [eEl, eLog] = this.resolve(this.tTarget, this.tAz, eEl, eLog);
    this.eEl = eEl;
    this.eLog = eLog;
    const k = 1 - Math.exp(-dt / TAU_FOLLOW);
    const dAz = this.tAz - this.az;
    const dEl = eEl - this.el;
    const dLog = eLog - Math.log(this.dist);
    const dC = this.tTarget.distanceTo(this.target);
    if (Math.abs(dAz) > 2e-5 || Math.abs(dEl) > 2e-5 || Math.abs(dLog) > 2e-5 || dC > 2e-5 * this.dist) {
      // the centre moves on the straight line to its target at the rate that, with the distance's own, scales
      // the view about the zoom's point: that point stays where it is on the screen, and nothing overshoots
      const r = Math.abs(dLog) > 1e-9 ? Math.expm1(dLog * k) / Math.expm1(dLog) : k;
      this.az += dAz * k;
      this.el += dEl * k;
      this.dist = Math.exp(Math.log(this.dist) + dLog * k);
      this.target.lerp(this.tTarget, r);
      active = true;
    } else {
      this.az = this.tAz;
      this.el = eEl;
      this.dist = Math.exp(eLog);
      this.target.copy(this.tTarget);
    }
    // the shown pose too: never under the ground or in a collider on the way to a clear target
    if (this.ground || this.colliders.length) {
      const [e, l] = this.resolve(this.target, this.az, this.el, Math.log(this.dist));
      if (e !== this.el) this.el = e;
      if (l !== Math.log(this.dist)) this.dist = Math.exp(l);
    }
    if (dt > 1e-4) this.shownSpeed = [(this.az - was[0]) / dt, (this.el - was[1]) / dt, (Math.log(this.dist) - was[2]) / dt];
    this.lens();
    this.place();
    return active || pressed;
  }

  /** Move the hand's elevation by a step (radians): up from where the camera is held (by a limit or the ground),
   *  down from the hand's own; it stops exactly at the lower limit, or at the ground where the ground holds the
   *  camera up now, and at the upper limit, and nothing pulls it back. True when it was stopped. */
  private stepEl(step: number): boolean {
    if (step > 0) {
      const next = Math.max(this.tEl, this.eEl) + step;
      this.tEl = Math.min(this.maxEl, next);
      return next >= this.maxEl;
    }
    // the lower limit, never raising the hand's own value
    const want = this.tEl + step;
    let next = Math.max(Math.min(this.minEl, this.tEl), want);
    if (this.ground || this.colliders.length) {
      // where the ground (or a collider) would hold the camera up at the new elevation, the hand stops there
      const at = Math.max(next, this.minEl);
      const lg = Math.min(this.maxLog, Math.max(this.minLog, this.tLog));
      const lift = this.resolve(this.tTarget, this.tAz, at, lg)[0];
      if (lift > at + 1e-6) next = Math.min(this.tEl, Math.max(next, lift));
    }
    this.tEl = next;
    return next > want + 1e-9;
  }

  /** Turn the hand's azimuth by a step (radians) that the hand is not making now (a throw's coast, the drift):
   *  where going on would make the ground or a collider lift the camera (raise its elevation, or hold it farther
   *  off) above where it is held now, the turn stops there, so nothing climbs that the hand did not ask for. With
   *  `most`, the most of the step that does not climb is taken. True when it was stopped. */
  private turnBy(step: number, most: boolean): boolean {
    if (!this.ground && !this.colliders.length) {
      this.tAz += step;
      return false;
    }
    const el = Math.min(this.maxEl, Math.max(this.minEl, this.tEl));
    const lg = Math.min(this.maxLog, Math.max(this.minLog, this.tLog));
    const [e0, l0] = this.resolve(this.tTarget, this.tAz, el, lg);
    const climbs = (a: number): boolean => {
      const [e, l] = this.resolve(this.tTarget, a, el, lg);
      return e > e0 + 1e-6 || l > l0 + 1e-6;
    };
    if (!climbs(this.tAz + step)) {
      this.tAz += step;
      return false;
    }
    if (most) {
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 8; i++) {
        const m = (lo + hi) / 2;
        if (climbs(this.tAz + step * m)) hi = m;
        else lo = m;
      }
      this.tAz += step * lo;
    }
    return true;
  }

  /** Point the camera from where it stands at a point: as lookAt does, except near straight up or down, where
   *  the picture's right is taken from the azimuth `az` (no flip, no turn). */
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
    } else if (this.free) {
      cam.position.copy(this.free.position);
      this.aim(this.free.target, this.az);
      if (this.free.roll) cam.rotateZ(this.free.roll * RAD);
    } else {
      CameraRig.at(this.target, this.az, this.el, this.dist, cam.position);
      this.orient(this.az, this.el);
    }
    cam.updateMatrixWorld();
  }

  /** The orbit's basis from its azimuth and elevation: at 90 degrees the far edge stays at the top. */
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

  /** The world point under a client point in the view the camera is heading for (its targets): the point a
   *  zoom must scale about to end under the pointer, while the shown view is still catching up. */
  private pickTarget(x: number, y: number): Vector3 | null {
    if (!this.pickAt) return null;
    const cam = this.camera;
    _keep.copy(cam.position);
    _keepQ.copy(cam.quaternion);
    CameraRig.at(this.tTarget, this.tAz, this.eEl, Math.exp(this.eLog), cam.position);
    this.orient(this.tAz, this.eEl);
    cam.updateMatrixWorld();
    const p = this.pickAt(x, y);
    cam.position.copy(_keep);
    cam.quaternion.copy(_keepQ);
    cam.updateMatrixWorld();
    return p;
  }

  /** Listen on the host for the pointer and the wheel. The page never scrolls: the wheel is taken. */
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
   *  not a hand on the camera: the drift and a free vantage carry on. */
  takeHover(): { x: number; y: number } | null {
    const h = this.isLocked ? null : this.hover;
    this.hover = null;
    return h;
  }

  private touched(): void {
    if (this.free) this.leaveFree();
    this.idle = 0;
    this.onInput?.();
  }

  private down(e: PointerEvent): void {
    if (this.isLocked) return;
    const pan = e.pointerType !== 'touch' && (e.button === 2 || (e.button === 0 && e.shiftKey));
    if (e.pointerType === 'mouse' && e.button !== 0 && !pan) return;
    if (pan && this.pointers.size > 0) return;
    try {
      this.host?.setPointerCapture(e.pointerId);
    } catch {
      /* a synthetic pointer has nothing to capture */
    }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.hover = null;
    this.touched();
    this.vAz = this.vEl = 0;
    this.lastMove = e.timeStamp;
    if (pan) {
      // a pan is never a pick: no press, no click
      this.panId = e.pointerId;
      return;
    }
    if (this.pointers.size === 1) {
      this.pick = { id: e.pointerId, x: e.clientX, y: e.clientY, live: true };
      this.onPointer?.({ type: 'down', x: e.clientX, y: e.clientY });
    } else {
      this.cancelPick(e.clientX, e.clientY);
      this.pinchFrom = this.fingers();
      // a new pinch is a new gesture: it asks for the drawn point again
      this.endGesture(true);
    }
  }

  /** The first two pointers: the point between them and their spread. */
  private fingers(): { x: number; y: number; s: number } | null {
    const p = [...this.pointers.values()];
    return p.length < 2 ? null : { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2, s: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) };
  }

  /** Two fingers since they were last read: pan by the move of the point between them, then zoom about it by
   *  the change in their spread (in the view the camera is heading for, so the ground under the point between
   *  the fingers stays under it). */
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
      // still a click: the orbit holds, and the drag, if it becomes one, starts from here
      if (Math.hypot(e.clientX - this.pick.x, e.clientY - this.pick.y) <= PICK_SLOP) return;
      this.cancelPick(e.clientX, e.clientY);
      this.lastMove = e.timeStamp;
      return;
    }
    const stepAz = -dx * DRAG_AZ;
    const stepEl = dy * DRAG_EL;
    this.tAz += stepAz;
    // the elevation stops at its limits and the drag slides along them, still turning the azimuth
    const stopped = this.stepEl(stepEl);
    // the hand's speed, smoothed over about 60 ms, for the throw (none up or down against a limit)
    const dt = Math.max(1, e.timeStamp - this.lastMove) / 1000;
    this.lastMove = e.timeStamp;
    const k = 1 - Math.exp(-dt / 0.06);
    this.vAz += (stepAz / dt - this.vAz) * k;
    this.vEl = stopped ? 0 : this.vEl + (stepEl / dt - this.vEl) * k;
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
    if (this.pointers.size > 0) {
      // one finger of a pinch lifted: the other carries on as a drag, without a throw from the pinch
      this.vAz = this.vEl = 0;
      return;
    }
    // a hand that had stopped before letting go throws nothing
    const still = e.timeStamp - this.lastMove > 80;
    const wasPick = this.pick?.live === true && this.pick.id === e.pointerId;
    if (still || wasPick || e.type !== 'pointerup') this.vAz = this.vEl = 0;
    this.vAz = Math.min(MAX_THROW_AZ, Math.max(-MAX_THROW_AZ, this.vAz));
    this.vEl = Math.min(MAX_THROW_EL, Math.max(-MAX_THROW_EL, this.vEl));
    if (Math.abs(this.vAz) > 0.05) this.driftDir = Math.sign(this.vAz);
    if (wasPick && e.type === 'pointerup') this.onPointer?.({ type: 'up', x: e.clientX, y: e.clientY });
    else this.cancelPick(e.clientX, e.clientY);
    this.pick = null;
  }

  /** The mean height of the ground over a disc of radius r about (x, z), over the slab; null without ground. */
  private groundNear(x: number, z: number, r: number): number | null {
    const a = this.o.area;
    if (!this.ground || !a) return null;
    const g = (u: number, v: number): number => this.ground!(Math.min(a.hw, Math.max(-a.hw, u)), Math.min(a.hd, Math.max(-a.hd, v)));
    return (g(x, z) + g(x + r, z) + g(x - r, z) + g(x, z + r) + g(x, z - r)) / 5;
  }

  /**
   * Pan by a hand's move of (dx, dy) CSS px: the centre's target travels over the ground so the ground under
   * the pointer moves with the hand (metres per CSS px at the centre; the forward step over the foreshortening),
   * stays over the slab, and rises and falls with the ground under it (travel).
   */
  private panBy(dx: number, dy: number): void {
    // in the view the camera is heading for, like the zoom
    const d = Math.exp(this.eLog);
    const mpp = (2 * d * Math.tan((this.shownFov * RAD) / 2)) / this.cssHeight();
    const fwd = mpp / Math.max(Math.sin(this.eEl), PAN_MIN_SIN);
    const ca = Math.cos(this.tAz);
    const sa = Math.sin(this.tAz);
    this.travel(-dx * mpp * ca - dy * fwd * sa, dx * mpp * sa - dy * fwd * ca);
    this.vAz = this.vEl = 0;
  }

  /** Move the centre's target over the ground by (dx, dz) world metres: it stays over the slab and rises and falls
   *  with the ground under it (smoothed over a disc that grows with the distance, so a pass across a cliff is a
   *  slope, not a step). */
  private travel(dx: number, dz: number): void {
    const r = Math.exp(this.eLog) * 0.15;
    const t = this.tTarget;
    const before = this.groundNear(t.x, t.z, r);
    t.x += dx;
    t.z += dz;
    const a = this.o.area;
    if (a) {
      t.x = Math.min(a.hw, Math.max(-a.hw, t.x));
      t.z = Math.min(a.hd, Math.max(-a.hd, t.z));
    }
    const after = this.groundNear(t.x, t.z, r);
    if (before !== null && after !== null) t.y += after - before;
  }

  /** The keys held, for dt seconds: the centre travels in the view's heading (the azimuth as shown) at a speed
   *  scaled to the window's width on the ground at the centre, rising the longer a key is held (KEYS). */
  private keyStep(dt: number): void {
    let f = 0;
    let r = 0;
    for (const [df, dr] of this.held.values()) {
      f += df;
      r += dr;
    }
    const len = Math.hypot(f, r);
    this.heldFor += dt;
    if (len < 1e-6) return;
    const width = 2 * this.dist * Math.tan((this.shownFov * RAD) / 2) * this.aspect;
    const u = Math.min(1, this.heldFor / KEY_RAMP_S);
    const ramp = 1 + (KEY_RAMP - 1) * u * u * u * (10 + u * (6 * u - 15));
    const step = (KEY_SPEED * width * ramp * (this.fast ? KEY_FAST : 1) * dt) / len;
    const ca = Math.cos(this.az);
    const sa = Math.sin(this.az);
    // forward is (-sin az, -cos az) over the ground, right is (cos az, -sin az)
    this.travel(step * (-f * sa + r * ca), step * (-f * ca - r * sa));
  }

  /** Let go of every key (a lock, the page losing focus, a modifier pressed). */
  private letGoKeys(): void {
    this.held.clear();
    this.heldFor = 0;
    this.fast = false;
  }

  private keyDown(e: KeyboardEvent): void {
    if (e.key === 'Shift') this.fast = true;
    // a modifier held (a shortcut) lets go of the travel: its key-ups may never come
    if (e.metaKey || e.ctrlKey || e.altKey) {
      this.letGoKeys();
      return;
    }
    const dir = TRAVEL_KEYS[e.code] ?? (this.arrows ? ARROW_KEYS[e.code] : undefined);
    if (!dir || this.isLocked || e.defaultPrevented || typing(e.target)) return;
    e.preventDefault();
    this.fast = e.shiftKey;
    if (!this.held.has(e.code)) {
      this.held.set(e.code, dir);
      this.touched();
    }
  }

  private keyUp(e: KeyboardEvent): void {
    if (e.key === 'Shift') this.fast = false;
    // macOS sends no key-up for a key let go while Cmd is down
    if (e.key === 'Meta') this.letGoKeys();
    if (this.held.delete(e.code) && this.held.size === 0) this.heldFor = 0;
  }

  /** Where a zoom step of sign dLog starts, log distance: from where the camera is held when that is farther the
   *  step's way (a limit or the ground holding it off, the farthest holding it in), else the hand's own. */
  private zoomFrom(dLog: number): number {
    return dLog < 0 ? Math.min(this.tLog, this.eLog) : Math.max(this.tLog, this.eLog);
  }

  /**
   * Zoom by dLog (log distance; negative is in) toward the client point (x, y), both ways: the orbit's target
   * scales about the world point under the pointer by the step's own factor, so that point stays under it and a
   * step out undoes a step in. Only the part of a step out above the opening distance (the fitted one) does
   * otherwise: it carries the centre home in proportion to the zoom left to the farthest distance, home exactly
   * there. Over the void, or without a point, the zoom is about the centre. The distance limits are soft stops
   * (SOFT_DIST). `anchor`, the gesture's drawn point, is the point when given; else the ground or the sea under
   * the pointer in the view the camera is heading for.
   */
  private zoomAt(dLog: number, x?: number, y?: number, anchor: Vector3 | null = null): void {
    const l1 = this.zoomFrom(dLog);
    /** how far a step of `want` (> 0) goes toward a limit `room` away */
    const toward = (room: number, want: number): number => {
      if (room <= 0) return 0;
      const free = Math.max(0, room - SOFT_DIST);
      if (want <= free) return want;
      return free + Math.min(room, SOFT_DIST) * (1 - Math.exp(-(want - free) / SOFT_DIST));
    };
    const step = dLog < 0 ? -toward(l1 - this.minLog, -dLog) : dLog > 0 ? toward(this.maxLog - l1, dLog) : 0;
    const l2 = l1 + step;
    const opening = Math.log(this.fitted);
    // about the point: all of a step in, and the part of a step out below the opening distance
    const about = step < 0 ? step : Math.max(0, Math.min(l2, opening) - l1);
    if (about !== 0 && x !== undefined && y !== undefined) {
      const p = anchor ?? this.pickTarget(x, y);
      if (p) {
        this.tTarget.sub(p).multiplyScalar(Math.exp(about)).add(p);
        const a = this.o.area;
        if (a) {
          this.tTarget.x = Math.min(a.hw, Math.max(-a.hw, this.tTarget.x));
          this.tTarget.z = Math.min(a.hd, Math.max(-a.hd, this.tTarget.z));
        }
      }
    }
    // home: the part of a step out above the opening distance, in proportion to what is left to the farthest
    const homeward = step > 0 ? step - about : 0;
    if (homeward > 0 && !this.tTarget.equals(this.home)) {
      const from = Math.max(l1, opening);
      const f = Math.min(1, homeward / Math.max(1e-6, this.maxLog - from));
      if (f >= 1) this.tTarget.copy(this.home);
      else this.tTarget.lerp(this.home, f);
    }
    this.tLog = l2;
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    if (this.isLocked) return;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    // a trackpad pinch arrives as small deltas with ctrl held
    const d = e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.0012);
    this.touched();
    this.zoomStep(Math.min(0.35, Math.max(-0.35, d)), e.clientX, e.clientY, 'wheel', e.timeStamp);
  }

  /**
   * One step of a zoom gesture (dLog as zoomAt's) at the client point (x, y), at `now` ms. A wheel event further
   * than GESTURE_GAP from the last, or with the pointer moved past PICK_SLOP from where the gesture began, begins
   * a new one. Its first step about the pointer (any step in, a step out below the opening distance) asks for the
   * drawn point under the pointer and holds the gesture's steps until it comes (or HOLD_MS passes); a step out
   * from the opening distance or farther goes at once (it carries the centre home, it does not use the pointer).
   */
  private zoomStep(dLog: number, x: number, y: number, kind: 'wheel' | 'pinch', now: number): void {
    let g = this.gesture;
    if (!g || g.kind !== kind || (kind === 'wheel' && (!(now - g.last <= GESTURE_GAP) || Math.hypot(x - g.x, y - g.y) > PICK_SLOP))) {
      this.endGesture(true);
      g = this.gesture = { kind, x, y, last: now, pending: false, held: [], timer: null };
    }
    g.last = now;
    if (g.pending) {
      g.held.push({ d: dLog, x, y });
      return;
    }
    if (g.anchor === undefined && (dLog < 0 || this.zoomFrom(dLog) < Math.log(this.fitted))) {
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

  /** The gesture under way ends. Steps still held go about the ground and the sea under the pointer when the
   *  hand goes on (`flush`: a new gesture, a pinch's end), and are dropped for a lock or a set view. */
  private endGesture(flush = false): void {
    const g = this.gesture;
    if (!g) return;
    if (g.timer !== null) clearTimeout(g.timer);
    this.gesture = null;
    if (flush && g.pending) for (const s of g.held) this.zoomAt(s.d, s.x, s.y);
  }

  /** The orbit as numbers for a report: degrees and metres, and the centre (world metres). */
  view(): { az: number; el: number; dist: number; free: boolean; centre: [number, number, number] } {
    return {
      az: this.az / RAD,
      el: this.el / RAD,
      dist: this.dist,
      free: this.free !== null || this.path !== null,
      centre: [this.target.x, this.target.y, this.target.z],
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
