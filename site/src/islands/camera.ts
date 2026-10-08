// The island's camera: a damped orbit about a centre that the hand can move, with an idle drift. No walking.
//
//   drag      orbits: azimuth free, elevation between soft limits (a little give past them, then back), up to
//             straight down. A press that has not yet travelled PICK_SLOP is still a click and turns nothing.
//   wheel     zooms toward the point under the pointer (a pinch on a trackpad arrives as a wheel with ctrl held):
//             zooming in scales the orbit about that point, so it stays under the pointer; zooming out carries
//             the centre home in proportion, reaching it exactly at the opening distance. The point is what is
//             drawn there (a dome, a house, a dog): at a gesture's first step in, the frame's depth under the
//             pointer is read on the GPU (drawnAt, a frame or two) and the gesture's zoom is held until it comes,
//             at most HOLD_MS; it wins where it stands in front of the ground and the sea, and the gesture keeps
//             it. Else, or if it has not come in time, the ground or the sea under the pointer at each step, as
//             ever; over the void, the centre. A gesture is a run of wheel events less than GESTURE_GAP apart
//             with the pointer within PICK_SLOP of where it began, or one pinch.
//   pinch     two fingers, read together once a frame: the point between them pans with the hand and their
//             spread zooms about it (about the drawn point as the wheel does, asked at its first step in)
//   pan       right-drag, shift-drag, two fingers: the centre travels over the ground with the hand (never a pick)
//   release   the orbit keeps the hand's speed, capped, and loses it in about half a second
//   idle      after about 0.6 s without a hand the azimuth begins to turn by itself, easing in over 3 s,
//             in the direction of the last throw, slower as the camera comes close
//   flight    a scripted path from wherever the camera is to a vantage (the descent, engine.ts): beginFlight,
//             fly(progress), endFlight. While `locked` no pointer and no wheel reaches the camera or the picks.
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
/** Time constant of a soft limit pulling back, s. */
const TAU_LIMIT = 0.2;
/** Give past an elevation limit, radians (a drag's), and the margin past the farthest distance the far plane
 *  allows for, in log distance. */
const GIVE_EL = 5 * RAD;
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
/** Zooming out from nearer than this (log distance) under the opening distance carries the centre home over
 *  this much of zoom, so a centre panned away at the opening distance glides home instead of jumping. */
const HOME_MIN_SPAN = 0.2;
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
}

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
  /** Where a mouse or a pen last passed over the host with no button down, until takeHover() reads it. */
  private hover: { x: number; y: number } | null = null;
  /** No pointer and no wheel moves the camera, and no press, click or hover is reported (a descent sets it). */
  private isLocked = false;

  private o: RigOptions;
  private host: HTMLElement | null = null;
  private tAz: number;
  private tEl: number;
  private tLog: number;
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
  /** the elevation limits where the centre is, radians, and the give past the upper one */
  private minEl: number;
  private maxEl: number;
  private giveHi: number;
  private pointers = new Map<number, { x: number; y: number }>();
  private pick: { id: number; x: number; y: number; live: boolean } | null = null;
  /** the pointer that pans (right button, or shift held at the press) */
  private panId: number | null = null;
  /** two fingers as last read: the point between them and their spread, CSS px */
  private pinchFrom: { x: number; y: number; s: number } | null = null;
  /** The zoom gesture under way: its kind, where it began (CSS px), its last step (ms), and the point it zooms
   *  about: undefined until its first step in, then pending while the drawn point is read (its steps held),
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
  private flown = { position: new Vector3(), target: new Vector3(), fov: 32, roll: 0, shift: 0, az: 0 };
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
    this.el = this.tEl = o.elevation * RAD;
    this.shownFov = o.fov;
    this.minEl = o.minElevation * RAD;
    this.maxEl = Math.min(90, o.maxElevation) * RAD;
    this.giveHi = Math.max(0, Math.min(GIVE_EL, HALF_PI - this.maxEl));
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
      this.tLog = Math.log(this.fitted);
      this.dist = this.fitted;
    } else if (this.o.distance === null) {
      const k = Math.log(this.fitted / before);
      this.tLog += k;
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
  }

  /** Set the orbit at once (degrees, metres, a world point for the centre): no easing, no throw; the drift
   *  waits as after any input. */
  setView(v: { az?: number; el?: number; dist?: number; centre?: [number, number, number] }): void {
    this.path = null;
    this.endGesture();
    if (this.free) this.leaveFree();
    if (v.az !== undefined) this.az = this.tAz = v.az * RAD;
    if (v.el !== undefined) this.el = this.tEl = Math.min(HALF_PI, v.el * RAD);
    if (v.dist !== undefined) {
      this.dist = v.dist;
      this.tLog = Math.log(v.dist);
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
    this.el = this.tEl = f.back.el;
    this.dist = f.back.dist;
    this.tLog = Math.log(f.back.dist);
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
      const w = 1 - smooth((this.tLog - Math.log(close.distance)) / CLOSE_BAND);
      minEl -= w * (minEl - close.minElevation * RAD);
    }
    this.maxEl = Math.min(90, this.o.maxElevation) * RAD;
    this.minEl = Math.min(minEl, this.maxEl);
    this.giveHi = Math.max(0, Math.min(GIVE_EL, HALF_PI - this.maxEl));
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
    if (!pressed) {
      // the throw
      if (this.vAz !== 0 || this.vEl !== 0) {
        this.tAz += this.vAz * dt;
        this.tEl += this.vEl * dt * this.slope(this.tEl, this.vEl, minEl, maxEl, GIVE_EL, this.giveHi);
        this.tEl = Math.min(maxEl + this.giveHi, this.tEl);
        const k = Math.exp(-dt / TAU_THROW);
        this.vAz *= k;
        this.vEl *= k;
        // a throw is over below a quarter of a degree a second (the still tier stops drawing then)
        if (Math.abs(this.vAz) < 4e-3) this.vAz = 0;
        if (Math.abs(this.vEl) < 4e-3) this.vEl = 0;
        active = true;
      }
      // the soft limits pull back
      const pull = 1 - Math.exp(-dt / TAU_LIMIT);
      const cEl = Math.min(maxEl, Math.max(minEl, this.tEl));
      if (cEl !== this.tEl) {
        this.tEl += (cEl - this.tEl) * pull;
        if (Math.abs(cEl - this.tEl) < 1e-5) this.tEl = cEl;
        active = true;
      }
      if (this.idle > 0.12) {
        const cLog = Math.min(this.maxLog, Math.max(this.minLog, this.tLog));
        if (cLog !== this.tLog) {
          this.tLog += (cLog - this.tLog) * pull;
          if (Math.abs(cLog - this.tLog) < 1e-5) this.tLog = cLog;
          active = true;
        }
      }
      // the idle drift, slower as the camera comes close
      if (this.drift && this.o.driftPeriod > 0) {
        const g = smooth((this.idle - DRIFT_WAIT) / DRIFT_EASE);
        const homeLog = Math.log(this.fitted);
        const near = smooth((Math.log(this.dist) - this.minLog) / Math.max(0.1, homeLog - this.minLog));
        const pace = DRIFT_CLOSE + (1 - DRIFT_CLOSE) * near;
        this.tAz += this.driftDir * ((2 * Math.PI) / this.o.driftPeriod) * g * pace * dt;
        active = true;
      }
    }
    // the target pose keeps clear of the ground and the colliders
    if (this.ground || this.colliders.length) {
      const [e, l] = this.resolve(this.tTarget, this.tAz, this.tEl, this.tLog);
      if (e !== this.tEl || l !== this.tLog) {
        this.tEl = e;
        this.tLog = l;
        active = true;
      }
    }
    const k = 1 - Math.exp(-dt / TAU_FOLLOW);
    const dAz = this.tAz - this.az;
    const dEl = this.tEl - this.el;
    const dLog = this.tLog - Math.log(this.dist);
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
      this.el = this.tEl;
      this.dist = Math.exp(this.tLog);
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

  /** How much of a step past a soft limit is let through: all of it inside, less and less outside, all of it
   *  coming back. `giveHi` is the give above `hi` when it differs (none at straight down). */
  private slope(value: number, step: number, lo: number, hi: number, give: number, giveHi = give): number {
    const over = value > hi ? value - hi : value < lo ? lo - value : 0;
    if (over <= 0) return 1;
    const outward = value > hi ? step > 0 : step < 0;
    const g = value > hi ? giveHi : give;
    return outward ? (g > 0 ? Math.max(0, 1 - over / g) : 0) : 1;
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
    CameraRig.at(this.tTarget, this.tAz, this.tEl, Math.exp(this.tLog), cam.position);
    this.orient(this.tAz, this.tEl);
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
    const minEl = this.minEl;
    const maxEl = this.maxEl;
    const stepAz = -dx * DRAG_AZ;
    const stepEl = dy * DRAG_EL * this.slope(this.tEl, dy, minEl, maxEl, GIVE_EL, this.giveHi);
    this.tAz += stepAz;
    this.tEl = Math.min(maxEl + this.giveHi, Math.max(minEl - GIVE_EL, this.tEl + stepEl));
    // the hand's speed, smoothed over about 60 ms, for the throw
    const dt = Math.max(1, e.timeStamp - this.lastMove) / 1000;
    this.lastMove = e.timeStamp;
    const k = 1 - Math.exp(-dt / 0.06);
    this.vAz += (stepAz / dt - this.vAz) * k;
    this.vEl += (stepEl / dt - this.vEl) * k;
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
   * stays over the slab, and rises and falls with the ground under it (smoothed over a disc that grows with the
   * distance, so a pan across a cliff is a slope, not a step).
   */
  private panBy(dx: number, dy: number): void {
    // in the view the camera is heading for, like the zoom
    const d = Math.exp(this.tLog);
    const mpp = (2 * d * Math.tan((this.shownFov * RAD) / 2)) / this.cssHeight();
    const fwd = mpp / Math.max(Math.sin(this.tEl), PAN_MIN_SIN);
    const ca = Math.cos(this.tAz);
    const sa = Math.sin(this.tAz);
    const r = d * 0.15;
    const t = this.tTarget;
    const before = this.groundNear(t.x, t.z, r);
    t.x += -dx * mpp * ca - dy * fwd * sa;
    t.z += dx * mpp * sa - dy * fwd * ca;
    const a = this.o.area;
    if (a) {
      t.x = Math.min(a.hw, Math.max(-a.hw, t.x));
      t.z = Math.min(a.hd, Math.max(-a.hd, t.z));
    }
    const after = this.groundNear(t.x, t.z, r);
    if (before !== null && after !== null) t.y += after - before;
    this.vAz = this.vEl = 0;
  }

  /**
   * Zoom by dLog (log distance; negative is in) toward the client point (x, y). In: the orbit's target scales
   * about the world point under the pointer, so that point stays under it. Out: never about the pointer; the
   * centre's target moves home in proportion to the zoom, reaching home exactly at the opening distance. Over the
   * void, or without a point, the zoom is about the centre. The distance limits are soft stops (SOFT_DIST).
   * `anchor`, the gesture's drawn point, is the point when given; else the ground or the sea under the pointer
   * in the view the camera is heading for.
   */
  private zoomAt(dLog: number, x?: number, y?: number, anchor: Vector3 | null = null): void {
    const l1 = this.tLog;
    /** how far a step of `want` (> 0) goes toward a limit `room` away */
    const toward = (room: number, want: number): number => {
      if (room <= 0) return 0;
      const free = Math.max(0, room - SOFT_DIST);
      if (want <= free) return want;
      return free + Math.min(room, SOFT_DIST) * (1 - Math.exp(-(want - free) / SOFT_DIST));
    };
    const step = dLog < 0 ? -toward(l1 - this.minLog, -dLog) : dLog > 0 ? toward(this.maxLog - l1, dLog) : 0;
    const l2 = l1 + step;
    if (step < 0 && x !== undefined && y !== undefined) {
      const p = anchor ?? this.pickTarget(x, y);
      if (p) this.tTarget.sub(p).multiplyScalar(Math.exp(step)).add(p);
    } else if (step > 0 && !this.tTarget.equals(this.home)) {
      const f = Math.min(1, step / Math.max(HOME_MIN_SPAN, Math.log(this.fitted) - l1));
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
   * a new one. The first step in asks for the drawn point under the pointer and holds the gesture's steps until
   * it comes (or HOLD_MS passes); steps out before it go at once (they never use the pointer).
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
    if (dLog < 0 && g.anchor === undefined) {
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
