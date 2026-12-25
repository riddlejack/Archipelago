// Getting about: on foot, or in the air. One rig, so every move flows into the next.
import * as THREE from 'three/webgpu';
import type { Pose } from './load';
import { slide } from './photo';
import type { Terrain } from './terrain';

export type Mode = 'stand' | 'walk' | 'air' | 'ride';
const D = Math.PI / 180;
const EYE = 1.65;
/** how deep one wades, metres */
const WADE = 1;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** A lens for a window that stands upright, as a phone does. By its height alone it would show 23 degrees from side to side, one tower of Tower Bridge:
 *  so it opens, though not as far as it would lie down, or all would be small and the ground and the sky everything. */
export const broad = (vfov: number, aspect: number) => (aspect >= 1 ? vfov : Math.min(Math.max(vfov, 78), (2 * Math.atan(Math.tan((vfov * D) / 2) * aspect ** -0.6)) / D));

interface Flight { t: number; s: number; from: THREE.Vector3; to: THREE.Vector3; qa: THREE.Quaternion; qb: THREE.Quaternion; fa: number; fb: number; oa: [number, number]; ob: [number, number]; lift: number; /** from and to, yaw and pitch, where the horizon is level at both ends: it then stays so on the way */ level: [number, number, number, number] | null; done: () => void; mode: Mode }

export class Rig {
  mode: Mode = 'stand';
  readonly pos = new THREE.Vector3(0, 2, 0);
  yaw = 0;
  pitch = 0;
  roll = 0;
  fov = 50;
  private off: [number, number] = [0, 0];
  /** what the air view turns round, and how far off it is */
  readonly focus = new THREE.Vector3();
  reach = 200;
  onMode: (m: Mode) => void = () => {};
  /** Asked first about a press at (x, y); true keeps it from the rig (the lamp, a print). */
  claim: (x: number, y: number, e: PointerEvent) => boolean = () => false;
  onTap: (x: number, y: number) => void = () => {};
  /** Keys are held and there is only an edge that way. */
  onEdge: () => void = () => {};
  /** What moves the eye while riding (ride.ts), told how far the hand has turned the head. */
  driver: ((dt: number, dyaw: number, dpitch: number) => void) | null = null;
  held(code: string): boolean { return this.keys.has(code); }
  /** keys held down, to go on with where another page had them */
  get holding(): string[] { return [...this.keys]; }
  hold(codes: string[]): void { for (const c of codes) this.keys.add(c); }
  /** The last time a person touched anything, for cutting an intro short. */
  touched = 0;
  still = false;

  private readonly keys = new Set<string>();
  private readonly vel = new THREE.Vector3();
  private dy = 0;
  private dp = 0;
  private zoom = 0;
  private flight: Flight | null = null;
  private readonly down = new Map<number, { x: number; y: number; x0: number; y0: number; t: number; pan: boolean }>();
  private pinch = 0;
  private walkTo: THREE.Vector3 | null = null;
  /** Where a view or a photo put one that the map of heights has lower, as on the lip of a cliff: one stands there until one walks off. */
  private perch: THREE.Vector3 | null = null;
  /** How high the ground is under feet that were at `by`; whoever knows of bridges says so here. */
  floor: (x: number, z: number, by: number) => number = (x, z) => this.land.height(x, z);
  /** How much water stands over feet at height `y`, and whether somebody has room to stand there; whoever knows says so here. */
  depth: (x: number, z: number, y: number) => number = () => 0;
  room: (x: number, z: number) => boolean = () => true;
  /** How many metres farther one would go rather than stand here, with a post or a wall in one's face. */
  tight: (x: number, z: number) => number = () => 0;
  /** One only looks about from where a view stands, high up or over water: nothing moves the eye or changes its lens until one sets off. */
  private looking = false;

  constructor(readonly camera: THREE.PerspectiveCamera, readonly el: HTMLElement, readonly land: Terrain) {
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', (e) => this.press(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    for (const k of ['pointerup', 'pointercancel'] as const) el.addEventListener(k, (e) => this.lift(e));
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.touch(); this.scroll(clamp(e.deltaY * (e.deltaMode ? 16 : 1), -240, 240) * 0.0016); }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).tagName === 'INPUT') return;
      if (/^(Key[WASDQE]|Arrow|Shift)/.test(e.code)) { this.keys.add(e.code); this.touch(); if (e.code.startsWith('Arrow')) e.preventDefault(); }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }

  private touch(): void {
    this.touched = performance.now();
  }

  get flying(): boolean {
    return this.flight !== null;
  }

  get moving(): boolean {
    return this.flight !== null || this.vel.lengthSq() > 1e-4 || Math.abs(this.dy) + Math.abs(this.dp) + Math.abs(this.zoom) > 1e-4;
  }

  setMode(m: Mode): void {
    if (m === this.mode) return;
    if (m === 'air') this.findFocus();
    this.looking = false;
    this.mode = m;
    this.walkTo = null;
    this.onMode(m);
  }

  /** Put the camera somewhere at once. */
  set(p: Pose, mode: Mode): void {
    this.flight = null;
    this.vel.set(0, 0, 0);
    this.pos.set(...p.position);
    this.yaw = p.yaw; this.pitch = p.pitch; this.roll = p.roll; this.fov = p.vfov;
    this.off = p.slide ?? [0, 0];
    this.alight();
    this.setMode(mode);
    this.looking = mode === 'walk';
    if (mode === 'air') this.findFocus();
    this.apply();
  }

  /** The ground, and round the perch the ledge that the map of heights missed: wide enough to step off it to where the map has it right again. */
  private foot(x: number, z: number, by: number): number {
    const g = this.floor(x, z, by), p = this.perch;
    return p && Math.hypot(x - p.x, z - p.z) < 2.6 ? Math.max(g, p.y - EYE) : g;
  }

  /** How far one is over what feet would find here. */
  private lifted(): number { return this.pos.y - EYE - this.floor(this.pos.x, this.pos.z, this.pos.y - EYE); }

  /** One has come to a spot. It is a ledge only if one could step off it somewhere; else the eye was merely raised for the view. */
  private alight(): void {
    const { x, y, z } = this.pos, by = y - EYE;
    const ledge = this.lifted() > 0.3 && Array.from({ length: 32 }, (_, k) => [k * 22.5 * D, k < 16 ? 2.85 : 3.5]).some(([a, d]) => Math.abs(by - this.floor(x + Math.sin(a) * d, z + Math.cos(a) * d, by)) < 1.6);
    // (in a river there is none: whoever stood on one there would be shut in by the water round it)
    this.perch = ledge && this.depth(x, z, this.floor(x, z, by)) <= WADE ? this.pos.clone() : null;
  }

  private look(): void {
    if (this.mode !== 'stand') return;
    this.setMode('walk');
    this.looking = true;
  }

  /** No feet reach the ground from here, or they would find it under water. */
  private get adrift(): boolean {
    const y = this.pos.y - EYE, up = this.lifted();
    return !this.perch && (up > 6 || this.depth(this.pos.x, this.pos.z, y - Math.max(0, up)) > WADE);
  }

  /** Away from where a view stands: on foot; from where nobody could stand through the air, and `down` for sure, to the best ground close by. */
  setOff(down = false): void {
    const up = this.lifted(), over = this.adrift;
    this.looking = false;
    if (over && (down || up < 20)) {
      const to = this.ashore(this.pos.x, this.pos.z, this.pos.y - EYE);
      if (to) return this.settle(to);
    }
    if (!over || down) this.setMode('walk');
    else if (this.pitch < -14) this.setMode('air');
    else void this.fly({ ...this.pose(), pitch: -14 }, 'air', 0.7); // in the air one goes round a spot on the ground: look down to one first
  }

  private settle(to: THREE.Vector3): void {
    void this.fly({ position: [to.x, to.y + EYE, to.z], yaw: this.yaw, pitch: clamp(this.pitch, -12, 12), roll: 0, vfov: 60 }, 'walk');
  }

  /** Out of the air to a spot on the ground, or the nearest one to it where feet stay dry. */
  comeDown(at: THREE.Vector3): void {
    const y = this.floor(at.x, at.z, at.y), wet = this.depth(at.x, at.z, y) > WADE;
    this.settle((wet && this.ashore(at.x, at.z, at.y)) || new THREE.Vector3(at.x, y, at.z));
  }

  /** The best spot to stand on near (x, z): dry, about level, with room to walk on from, close by and not far under or over feet at `by`. */
  private ashore(x: number, z: number, by: number): THREE.Vector3 | null {
    let best: THREE.Vector3 | null = null, least = Infinity;
    for (let r = 0; r <= 240 && r < least; r += 3) for (let i = 0, n = Math.max(1, Math.round(r * 1.5)); i < n; i++) {
      const a = (i / n) * 2 * Math.PI, u = x + Math.sin(a) * r, v = z + Math.cos(a) * r, y = this.floor(u, v, by);
      let cost = r + 1.5 * Math.abs(y - by);
      if (cost >= least || !this.room(u, v) || this.depth(u, v, y) > 0.05 || (cost += this.tight(u, v)) >= least) continue;
      const round = (d: number, most: number): number => [0, 1, 2, 3, 4, 5, 6, 7].filter((k) => { const p = u + Math.sin(k * 45 * D) * d, q = v + Math.cos(k * 45 * D) * d, h = this.floor(p, q, y); return Math.abs(h - y) < most && this.room(p, q) && this.depth(p, q, h) < WADE; }).length;
      if (round(0.8, 0.5) < 8 || round(3, 1.5) < 5) continue;
      least = cost;
      best = new THREE.Vector3(u, y, v);
    }
    return best;
  }

  pose(): Pose {
    return { position: [this.pos.x, this.pos.y, this.pos.z], yaw: ((this.yaw % 360) + 360) % 360, pitch: this.pitch, roll: this.roll, vfov: this.fov };
  }

  /** Fly there, over whatever is in the way. */
  fly(p: Pose, mode: Mode, seconds?: number): Promise<void> {
    this.flight?.done();
    this.vel.set(0, 0, 0);
    this.dy = this.dp = this.zoom = 0;
    this.walkTo = null;
    const to = new THREE.Vector3(...p.position), d = this.pos.distanceTo(to);
    const q = (yaw: number, pitch: number, roll: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch * D, -yaw * D, -roll * D, 'YXZ'));
    const level: Flight['level'] = Math.abs(this.roll) + Math.abs(p.roll) < 0.05 ? [this.yaw, this.yaw + ((((p.yaw - this.yaw) % 360) + 540) % 360) - 180, this.pitch, p.pitch] : null;
    this.setMode('stand');
    return new Promise((done) => {
      this.flight = {
        t: 0, s: this.still ? 0.01 : seconds ?? clamp(1.1 + Math.log2(1 + d / 12) * 0.62, 1.1, 6), from: this.pos.clone(), to, qa: this.camera.quaternion.clone(), qb: q(p.yaw, p.pitch, p.roll),
        fa: this.fov, fb: p.vfov, oa: this.off, ob: p.slide ?? [0, 0], lift: d < 25 ? 0 : Math.min(d * 0.22, 900), level, done, mode,
      };
    });
  }

  private apply(): void {
    this.camera.position.copy(this.pos);
    this.camera.rotation.set(this.pitch * D, -this.yaw * D, -this.roll * D, 'YXZ');
    if (Math.abs(this.camera.fov - this.fov) > 1e-4) { this.camera.fov = this.fov; this.camera.updateProjectionMatrix(); }
    slide(this.camera, this.off);
    this.camera.updateMatrixWorld();
  }

  private dir(yaw = this.yaw, pitch = this.pitch): THREE.Vector3 {
    return new THREE.Vector3(Math.cos(pitch * D) * Math.sin(yaw * D), Math.sin(pitch * D), -Math.cos(pitch * D) * Math.cos(yaw * D));
  }

  private findFocus(): void {
    const d = this.dir(), hit = this.land.hit(this.pos, d, 6000);
    const above = Math.max(3, this.pos.y - this.land.height(this.pos.x, this.pos.z));
    if (hit && hit.distanceTo(this.pos) < Math.max(500, above * 12)) this.focus.copy(hit);
    else {
      const flat = Math.max(60, above * 3);
      this.focus.set(this.pos.x + Math.sin(this.yaw * D) * flat, 0, this.pos.z - Math.cos(this.yaw * D) * flat);
      this.focus.y = this.land.height(this.focus.x, this.focus.z);
    }
    this.reach = Math.max(4, this.focus.distanceTo(this.pos));
  }

  // ---------------------------------------------------------------- hands

  private press(e: PointerEvent): void {
    this.touch();
    if (this.down.size === 0 && this.claim(e.clientX, e.clientY, e)) return;
    this.el.setPointerCapture(e.pointerId);
    this.down.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), pan: e.button === 2 || e.shiftKey });
    this.pinch = 0;
  }

  private move(e: PointerEvent): void {
    const p = this.down.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (Math.hypot(p.x - p.x0, p.y - p.y0) < 4 && performance.now() - p.t < 400) return;
    if (this.flight) return;
    if (this.down.size === 2) {
      const [a, b] = [...this.down.values()], gap = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinch) this.scroll(clamp((this.pinch - gap) * 0.004, -0.3, 0.3));
      this.pinch = gap;
      if (this.mode === 'air') this.pan(dx * 0.5, dy * 0.5);
      return;
    }
    if (this.mode === 'air' && p.pan) return this.pan(dx, dy);
    const k = this.mode === 'air' ? 0.24 : (this.fov / this.el.clientHeight) * 1.05, s = this.mode === 'air' ? 1 : -1;
    this.dy += dx * k * s;
    this.dp += this.mode === 'air' ? -dy * k * 0.8 : dy * k;
    this.look();
  }

  private lift(e: PointerEvent): void {
    const p = this.down.get(e.pointerId);
    this.down.delete(e.pointerId);
    this.pinch = 0;
    if (p && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 5 && performance.now() - p.t < 350 && !this.flight) this.onTap(e.clientX, e.clientY);
  }

  private pan(dx: number, dy: number): void {
    const k = (2 * Math.tan((this.fov * D) / 2) * this.reach) / this.el.clientHeight, y = this.yaw * D;
    const r = -dx * k, f = (dy * k) / Math.max(0.35, Math.sin(-this.pitch * D));
    this.focus.x += Math.cos(y) * r + Math.sin(y) * f;
    this.focus.z += Math.sin(y) * r - Math.cos(y) * f;
    this.focus.y = this.land.height(this.focus.x, this.focus.z);
  }

  private scroll(v: number): void {
    if (this.flight || this.mode === 'ride') return;
    if (this.mode !== 'air') {
      if (v <= 0) { // toward: a step forward
        if (this.mode === 'stand' || this.looking) this.setOff();
        if (!this.flight && this.mode === 'walk') this.vel.add(this.dir(this.yaw, 0).multiplyScalar(-v * 22));
        return;
      }
      this.setMode('air');
    }
    this.zoom += v;
  }

  /** Glide on foot to a spot on the ground. */
  walk(to: THREE.Vector3): void {
    const deep = this.depth(to.x, to.z, to.y) > WADE;
    if (this.adrift || deep) { const at = this.ashore(to.x, to.z, to.y); if (at) this.settle(at); return; }
    this.looking = false;
    this.setMode('walk');
    this.walkTo = to.clone();
  }

  // ---------------------------------------------------------------- each frame

  update(dt: number): void {
    dt = Math.min(dt, 0.1);
    const f = this.flight;
    if (f) {
      f.t = Math.min(1, f.t + dt / f.s);
      const k = ease(f.t);
      this.pos.lerpVectors(f.from, f.to, k);
      this.pos.y += Math.sin(Math.PI * k) * f.lift;
      if (k > 0.001 && k < 0.999) this.pos.y = Math.max(this.pos.y, this.land.height(this.pos.x, this.pos.z) + 1.4);
      this.camera.position.copy(this.pos);
      const t = ease(clamp(f.t * 1.15 - 0.05, 0, 1)), l = f.level;
      if (l) this.camera.rotation.set((l[2] + (l[3] - l[2]) * t) * D, -(l[0] + (l[1] - l[0]) * t) * D, 0, 'YXZ'); else this.camera.quaternion.slerpQuaternions(f.qa, f.qb, t);
      this.fov = f.fa + (f.fb - f.fa) * k;
      this.off = [f.oa[0] + (f.ob[0] - f.oa[0]) * k, f.oa[1] + (f.ob[1] - f.oa[1]) * k];
      this.camera.fov = this.fov;
      slide(this.camera, this.off);
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();
      const e = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
      this.pitch = e.x / D; this.yaw = -e.y / D; this.roll = -e.z / D;
      if (f.t >= 1) {
        this.flight = null;
        if (f.mode === 'air') this.findFocus();
        this.alight();
        this.setMode(f.mode === 'walk' && this.lifted() > 0.3 && !this.perch ? 'stand' : f.mode); // a view from higher up than one's own eyes is held until something is touched
        this.looking = this.mode === 'walk';
        f.done();
      }
      return;
    }
    const on = (...k: string[]) => (k.some((c) => this.keys.has(c)) ? 1 : 0);
    const fwd = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'), side = on('KeyD') - on('KeyA'), turn = on('ArrowRight') - on('ArrowLeft'), rise = on('KeyE') - on('KeyQ');
    const fast = on('ShiftLeft', 'ShiftRight');
    if (turn) this.look();
    if ((fwd || side || (rise && this.lifted() > 20)) && (this.mode === 'stand' || this.looking)) this.setOff();
    if (this.mode === 'stand') return;

    if (this.mode === 'ride') {
      const k = 1 - Math.exp(-dt * 14), y = this.dy * k, p = this.dp * k;
      this.dy -= y; this.dp -= p;
      this.off = [0, 0];
      this.driver?.(dt, y, p);
      return this.apply();
    }
    const damp = 1 - Math.exp(-dt * 14);
    this.yaw += this.dy * damp + turn * dt * 70;
    this.dy *= 1 - damp;
    const dp = this.dp * damp;
    this.dp *= 1 - damp;
    // roll and a photo's lens ease away once one looks about
    const settle = Math.exp(-dt * 2.2);
    this.roll *= settle;
    const risen = () => Math.atan(-2 * this.off[1] * Math.tan((this.fov * D) / 2)) / D, was = risen();
    if (!this.looking) this.off = [this.off[0] * settle, this.off[1] * settle];
    const want = broad(this.mode === 'air' ? 45 : 60, this.camera.aspect);
    if (!this.looking) this.fov = want + (this.fov - want) * settle;
    this.pitch = clamp(this.pitch + was - risen(), -85, 85); // (as a risen lens comes down the head goes up, and one goes on looking at the same tower)

    if (this.mode === 'walk') {
      this.pitch = clamp(this.pitch + dp, -85, 85);
      if (this.looking) return this.apply();
      const pace = fast ? 14 : 4.2, F = this.dir(this.yaw, 0), S = new THREE.Vector3(-F.z, 0, F.x);
      const push = new THREE.Vector3().addScaledVector(F, fwd).addScaledVector(S, side);
      if (push.lengthSq() > 0) { push.normalize().multiplyScalar(pace); this.walkTo = null; }
      if (this.walkTo) {
        const to = this.walkTo.clone().sub(this.pos).setY(0), d = to.length();
        if (d < 0.4) this.walkTo = null;
        else push.copy(to).multiplyScalar(Math.min(1, 1 / d) * clamp(d * 1.2, 1.5, 40));
      }
      this.vel.lerp(push, 1 - Math.exp(-dt * 7));
      const by = this.pos.y - EYE, here = this.foot(this.pos.x, this.pos.z, by), v = this.vel, dry = this.depth(this.pos.x, this.pos.z, here) <= WADE;
      // a survey has the wall of a quay as a slope that one could walk down, also aslant, through the rail and under the paving: steep and close to water it is an edge
      const quay = (u: number, w: number, g: number): boolean => this.depth(u, w, -1e5) > 0 && Math.hypot(...[[0.5, 0], [0, 0.5]].map(([i, j]) => Math.max(0, g - this.foot(u + i, w + j, by), g - this.foot(u - i, w - j, by)) * 2)) > 0.85;
      const brink = (x: number, z: number): boolean => [0.25, 0.9].some((d) => { const k = d / Math.hypot(x, z), u = this.pos.x + x * k, w = this.pos.z + z * k, g = this.foot(u, w, by); return here - g > 1.6 || (here - g > d * 0.15 && quay(u, w, g)) || (dry && this.depth(u, w, g) > WADE); });
      // nobody walks off a cliff, a quay or a bridge, or in over their waist, but along it; who points at the ground below is taken there through the air
      if (Math.hypot(v.x, v.z) > 0.05 && brink(v.x, v.z)) {
        const to = this.walkTo;
        if (to) return void this.fly({ position: [to.x, this.floor(to.x, to.z, to.y) + EYE, to.z], yaw: this.yaw, pitch: this.pitch, roll: 0, vfov: this.fov }, 'walk');
        const along = [30, -30, 60, -60].map((d) => { const c = Math.cos(d * D), n = Math.sin(d * D); return [(v.x * c - v.z * n) * c, (v.x * n + v.z * c) * c]; }).find(([x, z]) => !brink(x, z));
        if (along) v.set(along[0], 0, along[1]); else { v.set(0, 0, 0); this.onEdge(); }
      }
      const u = this.pos.x + v.x * dt, w = this.pos.z + v.z * dt, next = this.foot(u, w, by);
      if (here - next > 1.6 || (dry && this.depth(u, w, next) > WADE)) v.set(0, 0, 0);
      this.pos.x += v.x * dt;
      this.pos.z += v.z * dt;
      const g = this.foot(this.pos.x, this.pos.z, by) + EYE;
      this.pos.y += (g - this.pos.y) * (1 - Math.exp(-dt * (this.pos.y < g ? 20 : 5)));
    } else {
      this.pitch = clamp(this.pitch + dp, -88, 8);
      const z = this.zoom * (1 - Math.exp(-dt * 9));
      this.zoom -= z;
      this.reach = clamp(this.reach * Math.exp(z * 1.6), 3, 30000);
      const s = this.reach * (fast ? 1.6 : 0.7) * dt, y = this.yaw * D;
      this.focus.x += (Math.sin(y) * fwd + Math.cos(y) * side) * s;
      this.focus.z += (-Math.cos(y) * fwd + Math.sin(y) * side) * s;
      this.reach = clamp(this.reach * Math.exp(rise * dt), 3, 30000);
      const lim = this.land.rings[2]?.ring.half ?? 30000;
      this.focus.x = clamp(this.focus.x, -lim * 0.8, lim * 0.8);
      this.focus.z = clamp(this.focus.z, -lim * 0.8, lim * 0.8);
      const fy = this.land.height(this.focus.x, this.focus.z);
      this.focus.y += (fy - this.focus.y) * (1 - Math.exp(-dt * 6));
      this.pos.copy(this.focus).addScaledVector(this.dir(), -this.reach);
      const g = this.land.height(this.pos.x, this.pos.z) + 1.7;
      if (this.pos.y < g) this.pos.y = g;
      // come all the way down and one is standing there
      if (this.reach < 6 && this.zoom < -0.02) { this.zoom = 0; this.setOff(true); }
    }
    this.apply();
  }
}
