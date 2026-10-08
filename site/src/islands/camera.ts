// The island's camera: a damped orbit about one point, with an idle drift. No walking.
//
//   drag     orbits: azimuth free, elevation between soft limits (a little give past them, then back). A press
//            that has not yet travelled PICK_SLOP is still a click and turns nothing.
//   wheel    zooms between soft limits (a pinch on a trackpad arrives as a wheel with ctrl held)
//   pinch    two pointers zoom
//   release  the orbit keeps the hand's speed, capped, and loses it in about half a second
//   idle     after about 0.6 s without a hand the azimuth begins to turn by itself, easing in over 3 s,
//            in the direction of the last throw
//   flight   a scripted path from wherever the camera is to a vantage (the descent, engine.ts): beginFlight,
//            fly(progress), endFlight. While `locked` no pointer and no wheel reaches the camera or the picks.
//
// Everything is integrated on the time between drawn frames (requestAnimationFrame timestamps) with
// exponential smoothing, so 60 Hz, 120 Hz and a locked 60 feel the same. Angles are radians inside, degrees
// at the edges of the API. Azimuth 0 looks from the near edge (+z); positive azimuth carries the camera
// toward +x.
//
// Two drift presets for Jack to choose between, by address (they override the def on any island):
//   ?orbit=a   elevation 30 degrees, one turn in 150 s (the default)
//   ?orbit=b   elevation 42 degrees, one turn in 240 s
import { PerspectiveCamera, Vector3 } from 'three/webgpu';

const RAD = Math.PI / 180;
/** Time constant of the camera following its target, s. */
const TAU_FOLLOW = 0.1;
/** Time constant of a throw dying away, s. */
const TAU_THROW = 0.45;
/** Time constant of a soft limit pulling back, s. */
const TAU_LIMIT = 0.2;
/** Give past an elevation limit, radians, and past a distance limit, in log distance. */
const GIVE_EL = 5 * RAD;
const GIVE_DIST = 0.09;
/** A throw's cap, radians per second. */
const MAX_THROW_AZ = 2.4;
const MAX_THROW_EL = 1.2;
/** Radians per CSS px of drag. */
const DRAG_AZ = 0.25 * RAD;
const DRAG_EL = 0.2 * RAD;
/** The drift waits this long after the last input, then eases in over this long, s. */
const DRIFT_WAIT = 0.6;
const DRIFT_EASE = 3;
/** A press that travels farther than this is a drag, not a pick, CSS px. */
const PICK_SLOP = 5;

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
  maxElevation: number;
  /** Metres; null: 0.45 and 1.7 of the fitted distance. */
  minDistance: number | null;
  maxDistance: number | null;
  driftPeriod: number;
  target: [number, number, number];
  /** Half extents and vertical range of what must stay in the window through a whole turn. */
  box: { hw: number; hd: number; y0: number; y1: number };
}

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
  /** what to go back to: the orbit as shown, or the free vantage */
  back: { az: number; el: number; dist: number; free: { position: Vector3; target: Vector3; fov: number; roll: number } | null };
}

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
  /** Where a mouse or a pen last passed over the host with no button down, until takeHover() reads it. */
  private hover: { x: number; y: number } | null = null;
  /** Called when the hand has done something (the still tier draws on it). */
  onInput: (() => void) | null = null;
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
  private shift = 0;
  private minLog = 0;
  private maxLog = 0;
  private pointers = new Map<number, { x: number; y: number }>();
  private pick: { id: number; x: number; y: number; live: boolean } | null = null;
  private lastMove = 0;
  private pinch = 0;
  private free: { position: Vector3; target: Vector3; fov: number; roll: number } | null = null;
  private path: Flight | null = null;
  /** the pose a flight has reached */
  private flown = { position: new Vector3(), target: new Vector3(), fov: 32, roll: 0, shift: 0 };
  /** the shown orbit's speed over the last update: radians, radians, log metres per second */
  private shownSpeed: [number, number, number] = [0, 0, 0];
  private target = new Vector3();
  private off: (() => void)[] = [];

  constructor(o: RigOptions, aspect: number) {
    this.o = o;
    this.camera = new PerspectiveCamera(o.fov, aspect, 1, 1000);
    this.target.fromArray(o.target);
    this.az = this.tAz = o.azimuth * RAD;
    this.el = this.tEl = o.elevation * RAD;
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
    this.shift = this.o.distance === null ? fit.shift : 0;
    this.lens();
    this.minLog = Math.log(this.o.minDistance ?? this.fitted * 0.45);
    this.maxLog = Math.log(this.o.maxDistance ?? this.fitted * 1.7);
    if (first) {
      this.tLog = Math.log(this.fitted);
      this.dist = this.fitted;
    } else if (this.o.distance === null) {
      const k = Math.log(this.fitted / before);
      this.tLog += k;
      this.dist *= Math.exp(k);
    }
  }

  /** The projection for the orbit (shifted) or for a free vantage (a plain pinhole). */
  private lens(): void {
    const cam = this.camera;
    const shift = this.path ? this.flown.shift : this.free ? 0 : this.shift;
    cam.fov = this.path ? this.flown.fov : this.free ? this.free.fov : this.o.fov;
    if (shift === 0) {
      cam.clearViewOffset();
      cam.aspect = this.aspect;
    } else cam.setViewOffset(this.aspect, 1, 0, shift, this.aspect, 1);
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
    this.hover = null;
    this.pinch = 0;
    this.vAz = this.vEl = 0;
  }

  /** Set the orbit at once (degrees, metres): no easing, no throw; the drift waits as after any input. */
  setView(v: { az?: number; el?: number; dist?: number }): void {
    this.path = null;
    if (this.free) this.leaveFree();
    if (v.az !== undefined) this.az = this.tAz = v.az * RAD;
    if (v.el !== undefined) this.el = this.tEl = v.el * RAD;
    if (v.dist !== undefined) {
      this.dist = v.dist;
      this.tLog = Math.log(v.dist);
    }
    this.vAz = this.vEl = 0;
    this.idle = 0;
    this.place();
  }

  /** A free vantage: the camera anywhere, looking at a point, rolled about its line of sight by `roll` degrees
   *  (Vantage); the orbit and the drift rest until setView or a hand. */
  setFree(position: [number, number, number], target: [number, number, number], fov?: number, roll = 0): void {
    this.path = null;
    this.free = { position: new Vector3().fromArray(position), target: new Vector3().fromArray(target), fov: fov ?? this.o.fov, roll };
    this.vAz = this.vEl = 0;
    this.lens();
    this.place();
  }

  /**
   * A flight from wherever the camera is to a vantage, over `seconds`; fly(progress) then places it.
   * The path is the orbit's own coordinates about its pivot (azimuth the short way round, elevation, distance)
   * eased together with the point looked at, the field of view, the roll and the orbit's lens shift, so the
   * first frame is the orbit's own picture and the last is the vantage's. The speed the orbit had (the drift, a
   * throw) is carried in and dies away, so nothing stops dead at the start. `ground(x, z)` is the world's
   * height: where the path would come within FLIGHT_CLEAR of it the whole path is lifted in an arc.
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
      fov0: this.free ? this.free.fov : this.o.fov,
      fov1: to.fov ?? this.o.fov,
      roll0: this.free ? this.free.roll : 0,
      roll1: to.roll ?? 0,
      shift0: this.free ? 0 : this.shift,
      lift: 0,
      back: { az: this.az, el: this.el, dist: this.dist, free: this.free },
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

  /** The flight is over: the camera is back where it left from (the orbit as it was shown, or the free
   *  vantage), at rest; the drift waits as after any input. */
  endFlight(): void {
    const f = this.path;
    if (!f) return;
    this.path = null;
    this.free = f.back.free;
    this.az = this.tAz = f.back.az;
    this.el = this.tEl = f.back.el;
    this.dist = f.back.dist;
    this.tLog = Math.log(f.back.dist);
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

  /** Advance by dt seconds. True while the camera is moving or will move by itself. */
  update(dt: number): boolean {
    if (this.free || this.path) return false;
    const was: [number, number, number] = [this.az, this.el, Math.log(this.dist)];
    const pressed = this.pointers.size > 0;
    const minEl = this.o.minElevation * RAD;
    const maxEl = this.o.maxElevation * RAD;
    this.idle += dt;
    let active = false;
    if (!pressed) {
      // the throw
      if (this.vAz !== 0 || this.vEl !== 0) {
        this.tAz += this.vAz * dt;
        this.tEl += this.vEl * dt * this.slope(this.tEl, this.vEl, minEl, maxEl, GIVE_EL);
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
      // the idle drift
      if (this.drift && this.o.driftPeriod > 0) {
        const g = smooth((this.idle - DRIFT_WAIT) / DRIFT_EASE);
        this.tAz += this.driftDir * ((2 * Math.PI) / this.o.driftPeriod) * g * dt;
        active = true;
      }
    }
    const k = 1 - Math.exp(-dt / TAU_FOLLOW);
    const dAz = this.tAz - this.az;
    const dEl = this.tEl - this.el;
    const dLog = this.tLog - Math.log(this.dist);
    if (Math.abs(dAz) > 2e-5 || Math.abs(dEl) > 2e-5 || Math.abs(dLog) > 2e-5) {
      this.az += dAz * k;
      this.el += dEl * k;
      this.dist = Math.exp(Math.log(this.dist) + dLog * k);
      active = true;
    } else {
      this.az = this.tAz;
      this.el = this.tEl;
      this.dist = Math.exp(this.tLog);
    }
    if (dt > 1e-4) this.shownSpeed = [(this.az - was[0]) / dt, (this.el - was[1]) / dt, (Math.log(this.dist) - was[2]) / dt];
    this.place();
    return active || pressed;
  }

  /** How much of a step past a soft limit is let through: all of it inside, less and less outside, all of it coming back. */
  private slope(value: number, step: number, lo: number, hi: number, give: number): number {
    const over = value > hi ? value - hi : value < lo ? lo - value : 0;
    if (over <= 0) return 1;
    const outward = value > hi ? step > 0 : step < 0;
    return outward ? Math.max(0, 1 - over / give) : 1;
  }

  private place(): void {
    const cam = this.camera;
    if (this.path) {
      cam.position.copy(this.flown.position);
      cam.lookAt(this.flown.target);
      if (this.flown.roll) cam.rotateZ(this.flown.roll * RAD);
    } else if (this.free) {
      cam.position.copy(this.free.position);
      cam.lookAt(this.free.target);
      if (this.free.roll) cam.rotateZ(this.free.roll * RAD);
    } else {
      const c = Math.cos(this.el);
      cam.position.set(
        this.target.x + this.dist * Math.sin(this.az) * c,
        this.target.y + this.dist * Math.sin(this.el),
        this.target.z + this.dist * Math.cos(this.az) * c,
      );
      cam.lookAt(this.target);
    }
    cam.updateMatrixWorld();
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
    // Safari's own pinch would zoom the page
    on('gesturestart' as keyof HTMLElementEventMap, (e) => e.preventDefault(), { passive: false });
    on('gesturechange' as keyof HTMLElementEventMap, (e) => e.preventDefault(), { passive: false });
  }

  detach(): void {
    for (const f of this.off) f();
    this.off.length = 0;
    this.pointers.clear();
    this.pick = null;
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
    if (e.pointerType === 'mouse' && e.button !== 0) return;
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
    if (this.pointers.size === 1) {
      this.pick = { id: e.pointerId, x: e.clientX, y: e.clientY, live: true };
      this.onPointer?.({ type: 'down', x: e.clientX, y: e.clientY });
    } else {
      this.cancelPick(e.clientX, e.clientY);
      this.pinch = this.spread();
    }
  }

  private cancelPick(x: number, y: number): void {
    if (this.pick?.live) {
      this.pick.live = false;
      this.onPointer?.({ type: 'cancel', x, y });
    }
  }

  private spread(): number {
    const p = [...this.pointers.values()];
    return p.length < 2 ? 0 : Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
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
    if (this.pointers.size >= 2) {
      const s = this.spread();
      if (this.pinch > 0 && s > 0) this.zoomBy(Math.log(this.pinch / s));
      this.pinch = s;
      return;
    }
    if (this.pick?.live) {
      // still a click: the orbit holds, and the drag, if it becomes one, starts from here
      if (Math.hypot(e.clientX - this.pick.x, e.clientY - this.pick.y) <= PICK_SLOP) return;
      this.cancelPick(e.clientX, e.clientY);
      this.lastMove = e.timeStamp;
      return;
    }
    const minEl = this.o.minElevation * RAD;
    const maxEl = this.o.maxElevation * RAD;
    const stepAz = -dx * DRAG_AZ;
    const stepEl = dy * DRAG_EL * this.slope(this.tEl, dy, minEl, maxEl, GIVE_EL);
    this.tAz += stepAz;
    this.tEl = Math.min(maxEl + GIVE_EL, Math.max(minEl - GIVE_EL, this.tEl + stepEl));
    // the hand's speed, smoothed over about 60 ms, for the throw
    const dt = Math.max(1, e.timeStamp - this.lastMove) / 1000;
    this.lastMove = e.timeStamp;
    const k = 1 - Math.exp(-dt / 0.06);
    this.vAz += (stepAz / dt - this.vAz) * k;
    this.vEl += (stepEl / dt - this.vEl) * k;
  }

  private up(e: PointerEvent): void {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.delete(e.pointerId);
    this.touched();
    if (this.pointers.size > 0) {
      // one finger of a pinch lifted: the other carries on as a drag, without a throw from the pinch
      this.vAz = this.vEl = 0;
      this.pinch = 0;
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

  private zoomBy(dLog: number): void {
    const next = this.tLog + dLog * this.slope(this.tLog, dLog, this.minLog, this.maxLog, GIVE_DIST);
    // one coarse wheel notch must not carry the target past the give
    this.tLog = Math.min(this.maxLog + GIVE_DIST, Math.max(this.minLog - GIVE_DIST, next));
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    if (this.isLocked) return;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    // a trackpad pinch arrives as small deltas with ctrl held
    const d = e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.0012);
    this.touched();
    this.zoomBy(Math.min(0.35, Math.max(-0.35, d)));
  }

  /** The orbit as numbers for a report: degrees and metres. */
  view(): { az: number; el: number; dist: number; free: boolean } {
    return { az: this.az / RAD, el: this.el / RAD, dist: this.dist, free: this.free !== null || this.path !== null };
  }
}
