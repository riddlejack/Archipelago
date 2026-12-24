// Getting about: on foot, or in the air. One rig, so every move flows into the next.
import * as THREE from 'three/webgpu';
import type { Pose } from './load';
import { slide } from './photo';
import type { Terrain } from './terrain';

export type Mode = 'stand' | 'walk' | 'air' | 'ride';
const D = Math.PI / 180;
const EYE = 1.65;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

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
    this.perch = ledge ? this.pos.clone() : null;
  }

  /** The first touch after standing still: on foot, or through the air from where nobody could stand. */
  private setOff(): void {
    if (this.perch || this.lifted() < 20) this.setMode('walk');
    else if (this.pitch < -14) this.setMode('air');
    else void this.fly({ ...this.pose(), pitch: -14 }, 'air', 0.7); // in the air one goes round a spot on the ground: look down to one first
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
    if (this.mode === 'stand') this.setOff();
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
        this.vel.add(this.dir(this.yaw, 0).multiplyScalar(-v * 22));
        if (this.mode === 'stand') this.setOff();
        return;
      }
      this.setMode('air');
    }
    this.zoom += v;
  }

  /** Glide on foot to a spot on the ground. */
  walk(to: THREE.Vector3): void {
    if (!this.perch && this.lifted() > 20) return void this.fly({ ...this.pose(), position: [to.x, this.floor(to.x, to.z, to.y) + EYE, to.z], roll: 0 }, 'walk');
    if (this.mode === 'stand') this.setMode('walk');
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
        f.done();
      }
      return;
    }
    const on = (...k: string[]) => (k.some((c) => this.keys.has(c)) ? 1 : 0);
    const fwd = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'), side = on('KeyD') - on('KeyA'), turn = on('ArrowRight') - on('ArrowLeft'), rise = on('KeyE') - on('KeyQ');
    const fast = on('ShiftLeft', 'ShiftRight');
    if ((fwd || side || turn || rise) && this.mode === 'stand') this.setOff();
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
    this.off = [this.off[0] * settle, this.off[1] * settle];
    const want = this.mode === 'air' ? 45 : 60;
    this.fov = want + (this.fov - want) * settle;

    if (this.mode === 'walk') {
      this.pitch = clamp(this.pitch + dp, -85, 85);
      const pace = fast ? 14 : 4.2, F = this.dir(this.yaw, 0), S = new THREE.Vector3(-F.z, 0, F.x);
      const push = new THREE.Vector3().addScaledVector(F, fwd).addScaledVector(S, side);
      if (push.lengthSq() > 0) { push.normalize().multiplyScalar(pace); this.walkTo = null; }
      if (this.walkTo) {
        const to = this.walkTo.clone().sub(this.pos).setY(0), d = to.length();
        if (d < 0.4) this.walkTo = null;
        else push.copy(to).multiplyScalar(Math.min(1, 1 / d) * clamp(d * 1.2, 1.5, 40));
      }
      this.vel.lerp(push, 1 - Math.exp(-dt * 7));
      const by = this.pos.y - EYE, here = this.foot(this.pos.x, this.pos.z, by), v = this.vel;
      const brink = (x: number, z: number): boolean => [0.25, 0.9].some((d) => { const k = d / Math.hypot(x, z); return here - this.foot(this.pos.x + x * k, this.pos.z + z * k, by) > 1.6; });
      // nobody walks off a cliff, a quay or a bridge, but along it; who points at the ground below is taken there through the air
      if (Math.hypot(v.x, v.z) > 0.05 && brink(v.x, v.z)) {
        const to = this.walkTo;
        if (to) return void this.fly({ position: [to.x, this.floor(to.x, to.z, to.y) + EYE, to.z], yaw: this.yaw, pitch: this.pitch, roll: 0, vfov: this.fov }, 'walk');
        const along = [30, -30, 60, -60].map((d) => { const c = Math.cos(d * D), n = Math.sin(d * D); return [(v.x * c - v.z * n) * c, (v.x * n + v.z * c) * c]; }).find(([x, z]) => !brink(x, z));
        if (along) v.set(along[0], 0, along[1]); else { v.set(0, 0, 0); this.onEdge(); }
      }
      if (here - this.foot(this.pos.x + v.x * dt, this.pos.z + v.z * dt, by) > 1.6) v.set(0, 0, 0);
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
      if (this.reach < 6 && this.zoom < -0.02) { this.zoom = 0; this.setMode('walk'); }
    }
    this.apply();
  }
}
