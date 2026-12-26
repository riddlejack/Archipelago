// Getting about: on foot, on wheels, or flying. One rig and the same hands for all three, so every move flows into the next, and nobody needs more than
// these: a drag looks; the wheel, or two fingers on a trackpad, take one on and back, and aside they turn; a pinch brings what it is on nearer, or takes
// one up and away from it. A thumb on the glass has a stick. Besides, for those who know: W A S D go, Shift hurries, Space rises, Q sinks, two clicks go
// there. Up from the ground is flying, and whoever comes down to the ground is walking.
import * as THREE from 'three/webgpu';
import { Fingers } from './fingers';
import type { Pose } from './load';
import { slide } from './photo';
import type { Terrain } from './terrain';

export type Mode = 'stand' | 'walk' | 'air' | 'ride';
const D = Math.PI / 180;
const EYE = 1.65;
/** how deep one wades, metres */
const WADE = 1;
/** and how deep the water may get for whoever walks on from dry ground: over the shoes, metres */
const PADDLE = 0.25;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const soft = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** A lens for a window that stands upright, as a phone does. By its height alone it would show 23 degrees from side to side, one tower of Tower Bridge:
 *  so it opens, though not as far as it would lie down, or all would be small and the ground and the sky everything. */
export const broad = (vfov: number, aspect: number) => (aspect >= 1 ? vfov : Math.min(Math.max(vfov, 78), (2 * Math.atan(Math.tan((vfov * D) / 2) * aspect ** -0.6)) / D));

interface Flight { t: number; s: number; from: THREE.Vector3; to: THREE.Vector3; qa: THREE.Quaternion; qb: THREE.Quaternion; fa: number; fb: number; oa: [number, number]; ob: [number, number]; /** straight up so far first, and straight down at the end */ over: number; lift: number; /** from and to, yaw and pitch, where the horizon is level at both ends: it then stays so on the way */ level: [number, number, number, number] | null; done: () => void; mode: Mode; /** somebody wants to be there: how much of it a second at least */ rush: number }

export class Rig {
  mode: Mode = 'stand';
  readonly pos = new THREE.Vector3(0, 2, 0);
  yaw = 0;
  pitch = 0;
  roll = 0;
  fov = 50;
  private off: [number, number] = [0, 0];
  /** the spot on the ground that is looked at from the air, and how far off it is */
  private readonly focus = new THREE.Vector3();
  private reach = 200;
  onMode: (m: Mode) => void = () => {};
  /** A spot was pointed at, once to `ask` and twice to go there. */
  onTap: (x: number, y: number, ask: boolean) => void = () => {};
  /** In the saddle: pulled back from oneself (1) or in again (-1). */
  onPull: (way: number) => void = () => {};
  /** Keys are held and there is only an edge that way. */
  onEdge: () => void = () => {};
  /** What moves the eye while riding (ride.ts), told how far the hand has turned the head. */
  driver: ((dt: number, dyaw: number, dpitch: number) => void) | null = null;
  held(code: string): boolean { return this.keys.has(code); }
  /** Lets go of a key that has just meant something else. */
  drop(code: string): void { this.keys.delete(code); this.brief.delete(code); }
  /** A thumb on the glass (ui.ts): how far to the right and ahead it pushes, 0 to 1, and whether it holds the button up or down. */
  readonly thumb = { x: 0, y: 0, up: 0 };
  /** What a visitor has just done for themselves, for whoever explains how (guide.ts). */
  onDid: (what: 'look' | 'go' | 'rise' | 'there') => void = () => {};
  private turned = 0;
  /** keys held down, to go on with where another page had them */
  get holding(): string[] { return [...this.keys]; }
  hold(codes: string[]): void { for (const c of codes) this.keys.add(c); }
  /** The last time a person touched anything, for cutting an intro short. */
  touched = 0;
  still = false;

  private readonly keys = new Set<string>();
  /** when each key went down; those that no frame has seen yet; and those let go before one did, with the seconds they were held */
  private readonly since = new Map<string, number>();
  private readonly fresh = new Set<string>();
  private readonly brief = new Map<string, number>();
  private readonly fingers = new Fingers();
  private tapped = { x: 0, y: 0, t: -1e9 };
  /** how far a pinch or a wheel has pulled away in one go */
  private pull = { v: 0, t: 0 };
  private readonly vel = new THREE.Vector3();
  private dy = 0;
  private dp = 0;
  private zoom = 0;
  /** how far a slide or the wheel still takes one on, pixels */
  private glide = 0;
  /** In the saddle a slide pedals or brakes, -1 to 1. */
  get shove(): number { return clamp(this.glide / 60, -1, 1); }
  private flight: Flight | null = null;
  private readonly down = new Map<number, { x: number; y: number; x0: number; y0: number; t: number; pan: boolean }>();
  private pinch = 0;
  /** where the wheel takes one */
  private readonly aim = new THREE.Vector3();
  /** On the way up from where one stood, looking back down at it, for as long as no hand wants it otherwise. */
  private climb: { to: THREE.Vector3; pitch: number | null; for: number } | null = null;
  /** Off the ground by Space: up to here at least, however short it was pressed. */
  private hopTo = -Infinity;
  private walkTo: THREE.Vector3 | null = null;
  /** Where a view or a photo put one that the map of heights has lower, as on the lip of a cliff: one stands there until one walks off. */
  private stood: THREE.Vector3 | null = null;
  private perch: THREE.Vector3 | null = null;
  /** How high the ground is under feet that were at `by`; whoever knows of bridges says so here. */
  floor: (x: number, z: number, by: number) => number = (x, z) => this.land.height(x, z);
  /** How much water stands over feet at height `y`, and whether somebody has room to stand there; whoever knows says so here. */
  depth: (x: number, z: number, y: number) => number = () => 0;
  room: (x: number, z: number) => boolean = () => true;
  /** how high the trees over this spot reach */
  crown: (x: number, z: number) => number = () => -Infinity;
  /** whether a street tree's leaves hang there before one's eyes */
  leafy: (x: number, z: number, y: number) => boolean = () => false;
  /** whether the rock of a cliff is drawn there before one's chest or eyes */
  rock: (x: number, z: number, y: number) => boolean = () => false;
  /** whether a house stands there, higher than one's eyes */
  house: (x: number, z: number) => boolean = () => false;
  /** A car stands on this very spot, or passes over it. */
  taken: (x: number, z: number, y: number) => boolean = () => false;
  /** How many metres farther one would go rather than stand here, with a post or a wall in one's face. */
  tight: (x: number, z: number) => number = () => 0;
  /** How far one sees from there that way, over the ground at one's feet, until something stands before one; 20 m at most. */
  view: (x: number, z: number, yaw: number) => number = () => 20;
  /** How many metres farther one would go rather than come down here: nothing on a path, a little on a road or a lawn, as good as anything rather than in a wood or among bushes. */
  rough: (x: number, z: number) => number = () => 0;
  /** The ground one sees from above here, where one street lies over another the upper one. */
  top: (x: number, z: number, y: number) => number = (_x, _z, y) => y;
  /** How high the house or the tower is that stands here. One flies over it, not into it. */
  over: (x: number, z: number) => number = () => -Infinity;
  /** What stands in the way here is a hedge or a low wall, which one goes round, and no house. */
  low: (x: number, z: number) => boolean = () => false;
  /** Whether something stands there that one can't step over: `y` is as high as one lifts one's foot. */
  hurdle: (x: number, z: number, y: number) => boolean = () => true;
  /** whether a railing runs there, as high as one's hips */
  rail: (x: number, z: number, y: number) => boolean = () => false;
  /** Ground that nobody laid for feet: steep, it is climbed down by nobody. */
  wild: (x: number, z: number) => boolean = () => false;
  /** The finished part of the place, a square: feet come down only in it. */
  yard: { cx: number; cz: number; half: number } | null = null;
  /** the way round a hedge, while one is taking it; and how long one has stood before it */
  private trail: THREE.Vector3[] = [];
  private stuck = 0;
  /** the way one looked when that way round began, and for how long it has led nowhere */
  private detour = { yaw: 0, idle: 0 };
  /** how long one has gone on against a wall or a cliff, and the way one is turned to then, where there is something to see */
  private waded = false;
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private faced: { for: number; to: number | null } = { for: 0, to: null };
  private penned = 0; // (times in a row with no way on in any direction)
  /** One only looks about from where a view stands, high up or over water: nothing moves the eye or changes its lens until one sets off. */
  private looking = false;

  constructor(readonly camera: THREE.PerspectiveCamera, readonly el: HTMLElement, readonly land: Terrain) {
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', (e) => this.press(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    for (const k of ['pointerup', 'pointercancel'] as const) el.addEventListener(k, (e) => this.lift(e));
    // (wherever the pointer lies: whoever has just pressed "Ride" has it on that button still. Only a list that scrolls keeps it for itself)
    const mine = (e: Event): boolean => !(e.target as Element).closest?.('.list, .sheet');
    addEventListener('wheel', (e) => {
      if (mine(e) || e.ctrlKey) e.preventDefault();
      if (!mine(e)) return;
      this.touch();
      const f = this.fingers.read(e);
      if (f.how === 'zoom') return this.scroll(f.v, e.clientX, e.clientY, e.timeStamp);
      if (f.aside) this.turn(f.aside * 0.8, 0);
      if (f.ahead) this.go(f.ahead);
    }, { passive: false });
    // Safari tells of a pinch in words of its own, on glass as well, where the fingers are counted already
    let wide = 1;
    addEventListener('gesturestart', (e) => { e.preventDefault(); wide = 1; });
    addEventListener('gesturechange', (e) => {
      e.preventDefault();
      if (!mine(e)) return;
      const g = e as MouseEvent & { scale: number };
      if (!this.down.size) { this.touch(); this.scroll(clamp(Math.log(wide / g.scale) * 1.2, -0.4, 0.4), g.clientX, g.clientY, g.timeStamp); }
      wide = g.scale;
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.code === 'Space' && (e.target as HTMLElement).tagName === 'BUTTON') return; // (that presses it)
      if (!/^(Key[WASDQE]|Arrow|Shift|Space)/.test(e.code)) return;
      if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
      this.touch();
      if (e.repeat) return;
      this.keys.add(e.code); this.fresh.add(e.code); this.since.set(e.code, e.timeStamp); this.brief.delete(e.code);
      if (!e.code.startsWith('Shift')) this.hurry();
    });
    // a slow machine may draw nothing while a key is down: it counts all the same, for as long as it was held
    addEventListener('keyup', (e) => { if (this.fresh.has(e.code)) this.brief.set(e.code, Math.max(0.05, (e.timeStamp - (this.since.get(e.code) ?? 0)) / 1000)); else this.keys.delete(e.code); });
    addEventListener('blur', () => { this.keys.clear(); this.brief.clear(); });
  }

  private touch(): void {
    this.touched = performance.now();
  }

  get flying(): boolean {
    return this.flight !== null;
  }

  get moving(): boolean {
    return this.flight !== null || this.vel.lengthSq() > 1e-4 || Math.abs(this.dy) + Math.abs(this.dp) + Math.abs(this.zoom) + Math.abs(this.glide) > 1e-4;
  }

  /** What one is doing, or will be on landing. */
  get heading(): Mode { return this.flight?.mode ?? this.mode; }

  setMode(m: Mode): void {
    if (m === this.mode) return;
    this.climb = null;
    this.zoom = 0;
    this.trail = [];
    this.looking = false;
    this.mode = m;
    if (m !== 'air') this.hopTo = -Infinity;
    this.walkTo = null;
    this.onMode(m);
  }

  /** Put the camera somewhere at once. */
  set(p: Pose, mode: Mode): void {
    this.flight = null;
    this.glide = 0;
    this.vel.set(0, 0, 0);
    this.pos.set(...p.position);
    this.yaw = p.yaw; this.pitch = p.pitch; this.roll = p.roll; this.fov = p.vfov;
    this.off = p.slide ?? [0, 0];
    this.alight();
    this.setMode(mode);
    this.looking = mode === 'walk';
    this.apply();
  }

  /** Somebody wants to go on by hand: be there soon. */
  private hurry(): void { const f = this.flight; if (f) f.rush ||= (1 - f.t) / 0.6; }

  /** Off the flight one is on, and go on from there by hand. */
  halt(): void {
    const f = this.flight;
    if (!f) return;
    this.flight = null;
    this.setMode('air');
    f.done();
  }

  /** Up into the air, backward, so that what one stood before comes to lie below. */
  takeOff(): void {
    const h = this.high, up = h < 12 ? 28 : h + 22, back = this.dir(this.yaw, 0).negate();
    // (not over a house that is much higher, but up before its wall)
    let far = 0;
    while (far < up * 1.3 && this.over(this.pos.x + back.x * (far + 4), this.pos.z + back.z * (far + 4)) < this.pos.y - h + up * 0.6) far += 1;
    const to = this.pos.clone().addScaledVector(back, far);
    to.y = Math.max(this.under(to.x, to.z), this.pos.y - Math.max(0, h)) + up;
    this.setMode('air');
    this.climb = { to, pitch: -22, for: 0 };
  }

  /** The ground here, or the water on it. */
  private under(x: number, z: number): number { const g = this.floor(x, z, this.pos.y - EYE); return g + Math.max(0, this.depth(x, z, g)); }
  /** How high one flies. */
  private get high(): number { return this.pos.y - this.under(this.pos.x, this.pos.z); }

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
    this.setMode(over ? 'air' : 'walk'); // (in the middle of a harbor there is nowhere to stand)
  }

  private settle(to: THREE.Vector3, turn = true, yaw = this.yaw): void {
    // (with a van or a wall in one's face there is nothing to see: then turned as little as it takes to look along the street)
    const free = (d: number): number => Math.min(this.view(to.x, to.z, yaw + d), this.view(to.x, to.z, yaw + d - 14) * 2.5, this.view(to.x, to.z, yaw + d + 14) * 2.5);
    let by = 0;
    if (turn && free(0) < 8) {
      const ways = Array.from({ length: 24 }, (_, k) => (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 15), far = ways.map(free), good = Math.min(16, Math.max(...far));
      by = ways[far.findIndex((v) => v >= good)];
    }
    void this.fly({ position: [to.x, to.y + EYE, to.z], yaw: yaw + by, pitch: clamp(this.pitch, -12, 12), roll: 0, vfov: 60 }, 'walk');
  }

  /** Out of the air to a spot on the ground, by itself the one ahead; or the nearest one to it that is dry and not inside a house. */
  comeDown(asked?: THREE.Vector3): void {
    // (who only rose a little to see more goes back to where they stood: the ground ahead of a canyon's rim is at the foot of its wall)
    const was = this.stood;
    if (!asked && was && Math.hypot(was.x - this.pos.x, was.z - this.pos.z) < 60 && Math.abs(was.y - this.pos.y) < 40) return this.settle(new THREE.Vector3(was.x, was.y - EYE, was.z), false);
    let at = asked ?? this.ahead();
    const q = this.yard;
    // (from beyond the finished part to a good way inside it, and facing the middle: at its very corner there is little to see and nowhere to go)
    let yaw = this.yaw;
    if (q) {
      const rim = asked ? 12 : Math.min(90, q.half * 0.2), far = q.half - rim, x = clamp(at.x, q.cx - far, q.cx + far), z = clamp(at.z, q.cz - far, q.cz + far);
      if ((x !== at.x || z !== at.z) && (q.cx - x) * Math.sin(yaw * D) - (q.cz - z) * Math.cos(yaw * D) < 0) yaw = Math.atan2(q.cx - x, z - q.cz) / D;
      at = new THREE.Vector3(x, at.y, z);
    }
    at.y = this.top(at.x, at.z, at.y);
    // (nobody pointed at a spot: then a path or a street close by, rather than the bushes beside it)
    const y = this.floor(at.x, at.z, at.y), no = (!asked && this.rough(at.x, at.z) > 1) || this.depth(at.x, at.z, y) > WADE || [0, 1, 2, 3, 4, 5, 6, 7].some((k) => !this.room(at.x + Math.sin(k * 45 * D), at.z + Math.cos(k * 45 * D))) || !this.room(at.x, at.z) || this.steep(at.x, at.z) || this.taken(at.x, at.z, y);
    const to = no ? this.ashore(at.x, at.z, at.y) : new THREE.Vector3(at.x, y, at.z);
    if (to) return this.settle(to, true, yaw);
    // nothing but water, or walls: low over it, and still flying
    this.setMode('air');
    this.climb = { to: new THREE.Vector3(at.x, Math.max(this.under(at.x, at.z), this.over(at.x, at.z)) + 8, at.z), pitch: null, for: 0 };
  }

  /** The side of a cliff, where nobody stands. */
  private steep(x: number, z: number): boolean { const h = (u: number, v: number): number => this.land.height(x + u, z + v); return Math.hypot(h(2, 0) - h(-2, 0), h(0, 2) - h(0, -2)) > 4; }
  /** Metres past the edge of the finished part. */
  private outside(x: number, z: number): number { const q = this.yard; return q ? Math.max(0, Math.abs(x - q.cx) - q.half, Math.abs(z - q.cz) - q.half) : 0; }
  /** The first thing that way: the ground, or a house. */
  private strike(d: THREE.Vector3, far: number): { at: THREE.Vector3; wall: boolean } | null {
    const hit = this.land.hit(this.pos, d, far), most = Math.min(hit ? hit.distanceTo(this.pos) : far, 1500), p = new THREE.Vector3();
    for (let s = 1; s < most; s += Math.max(0.5, s * 0.01)) if (this.over(p.copy(this.pos).addScaledVector(d, s).x, p.z) > p.y) return { at: p, wall: true };
    return hit && { at: hit, wall: this.steep(hit.x, hit.z) };
  }

  /** The best spot to stand on near (x, z): dry, about level, with room to walk on from, close by and not far under or over feet at `by`. */
  private ashore(x: number, z: number, by: number): THREE.Vector3 | null { return this.shore(x, z, by, 0, 240, 3) ?? this.shore(x, z, by, 240, 1500, 20); }
  private shore(x: number, z: number, by: number, from: number, to: number, step: number): THREE.Vector3 | null {
    let best: THREE.Vector3 | null = null, least = Infinity;
    for (let r = from; r <= to && r < least; r += step) for (let i = 0, n = Math.max(1, Math.round((r * 4.5) / step)); i < n; i++) {
      const a = (i / n) * 2 * Math.PI, u = x + Math.sin(a) * r, v = z + Math.cos(a) * r, y = this.floor(u, v, by);
      let cost = r + 1.5 * Math.abs(y - by);
      if (cost >= least || !this.room(u, v) || this.depth(u, v, y) > 0.05 || (cost += this.rough(u, v)) >= least || (cost += this.tight(u, v)) >= least) continue;
      const round = (d: number, most: number): number => [0, 1, 2, 3, 4, 5, 6, 7].filter((k) => { const p = u + Math.sin(k * 45 * D) * d, q = v + Math.cos(k * 45 * D) * d, h = this.floor(p, q, y); return Math.abs(h - y) < most && this.room(p, q) && this.depth(p, q, h) < WADE; }).length;
      if (round(0.8, 0.5) < 8 || round(3, 1.5) < 5 || this.taken(u, v, y)) continue;
      least = cost;
      best = new THREE.Vector3(u, y, v);
    }
    return best;
  }

  pose(): Pose {
    return { position: [this.pos.x, this.pos.y, this.pos.z], yaw: ((this.yaw % 360) + 360) % 360, pitch: this.pitch, roll: this.roll, vfov: this.fov };
  }

  /** Be taken there, through the air if it is far; `over`: first straight up so many metres, and down only when there. */
  fly(p: Pose, mode: Mode, seconds?: number, over = 0): Promise<void> {
    this.flight?.done();
    this.vel.set(0, 0, 0);
    this.dy = this.dp = this.zoom = this.glide = 0;
    this.walkTo = null;
    const to = new THREE.Vector3(...p.position), d = this.pos.distanceTo(to);
    const q = (yaw: number, pitch: number, roll: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch * D, -yaw * D, -roll * D, 'YXZ'));
    const level: Flight['level'] = Math.abs(this.roll) + Math.abs(p.roll) < 0.05 ? [this.yaw, this.yaw + ((((p.yaw - this.yaw) % 360) + 540) % 360) - 180, this.pitch, p.pitch] : null;
    return new Promise((done) => {
      this.flight = {
        t: 0, s: this.still ? 0.01 : seconds ?? clamp(1.1 + Math.log2(1 + d / 12) * 0.62, 1.1, 6), from: this.pos.clone(), to, qa: this.camera.quaternion.clone(), qb: q(p.yaw, p.pitch, p.roll),
        fa: this.fov, fb: p.vfov, oa: this.off, ob: p.slide ?? [0, 0], over, lift: d < 25 ? 0 : Math.min(d * 0.22, 900), level, done, mode, rush: 0,
      };
      this.setMode('stand');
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

  /** What is looked at from the air: the ground there, or below a level gaze some way ahead. */
  private findFocus(): void {
    const d = this.dir(), h = Math.max(3, this.high), hit = this.land.hit(this.pos, d, 6000);
    if (hit && hit.distanceTo(this.pos) < Math.max(150, h * 6)) this.focus.copy(hit);
    else {
      const flat = Math.max(30, h * 2);
      this.focus.set(this.pos.x + Math.sin(this.yaw * D) * flat, 0, this.pos.z - Math.cos(this.yaw * D) * flat);
      this.focus.y = this.land.height(this.focus.x, this.focus.z);
    }
    this.reach = Math.max(4, this.focus.distanceTo(this.pos));
  }
  /** Where one would come down from here. */
  ahead(): THREE.Vector3 { this.findFocus(); return this.focus.clone(); }

  /** Round what is looked at, degrees; a hand does it with the right button. */
  round(dyaw: number, dpitch = 0, anew = false): void {
    if (anew) this.findFocus();
    this.yaw += dyaw;
    this.pitch = clamp(this.pitch + dpitch, -88, 8);
    this.pos.copy(this.focus).addScaledVector(this.dir(), -this.reach);
    this.pos.y = Math.max(this.pos.y, this.under(this.pos.x, this.pos.z) + 1.7);
  }

  // ---------------------------------------------------------------- hands

  private press(e: PointerEvent): void {
    this.touch();
    this.el.setPointerCapture(e.pointerId);
    this.down.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: e.timeStamp, pan: e.button === 2 });
    this.pinch = 0;
    if (this.mode === 'air' && !this.flight) this.findFocus(); // (what two fingers or the right button are about to take hold of)
  }

  private move(e: PointerEvent): void {
    const p = this.down.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (Math.hypot(p.x - p.x0, p.y - p.y0) < 4 && e.timeStamp - p.t < 400) return;
    if (this.flight) return this.hurry();
    if (this.down.size === 2) {
      const [a, b] = [...this.down.values()], gap = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinch) this.scroll(clamp((this.pinch - gap) * 0.004, -0.3, 0.3), (a.x + b.x) / 2, (a.y + b.y) / 2, e.timeStamp);
      this.pinch = gap;
      if (this.mode === 'air') this.pan(dx * 0.5, dy * 0.5);
      return;
    }
    if (this.mode === 'air' && p.pan) { this.climb = null; return this.round(dx * 0.24, -dy * 0.2); }
    this.turn(dx, dy);
  }

  /** Turn the head, so many pixels of what is seen. */
  private turn(dx: number, dy: number): void {
    if (this.flight) return this.hurry();
    const k = (this.fov / this.el.clientHeight) * 1.05;
    this.dy -= dx * k;
    this.dp += dy * k;
    if (this.climb) this.climb.pitch = null;
    if (this.turned >= 0 && (this.turned += (Math.abs(dx) + Math.abs(dy)) * k) > 6) { this.turned = -1; this.onDid('look'); }
    this.look();
  }

  private lift(e: PointerEvent): void {
    const p = this.down.get(e.pointerId);
    this.down.delete(e.pointerId);
    this.pinch = 0;
    if (!p || p.pan || this.flight || Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > (e.pointerType === 'touch' ? 12 : 5) || e.timeStamp - p.t > 350) return;
    const was = this.tapped, twice = p.t - was.t < 400 && Math.hypot(e.clientX - was.x, e.clientY - was.y) < 30;
    this.tapped = { x: e.clientX, y: e.clientY, t: twice ? -1e9 : e.timeStamp };
    this.onTap(e.clientX, e.clientY, !twice);
  }

  /** Pull the ground along under one. */
  private pan(dx: number, dy: number): void {
    const k = (2 * Math.tan((this.fov * D) / 2) * this.reach) / this.el.clientHeight, y = this.yaw * D;
    const r = -dx * k, f = (dy * k) / Math.max(0.35, Math.sin(-this.pitch * D));
    this.climb = null;
    this.pos.x += Math.cos(y) * r + Math.sin(y) * f;
    this.pos.z += Math.sin(y) * r - Math.cos(y) * f;
  }

  /** A slide of two fingers or a turn of the wheel: on where one looks, or back. On foot that is walking, in the air flying, in the saddle pedalling. */
  private go(px: number): void {
    if (this.flight) return this.hurry();
    if (this.mode === 'stand' || this.looking) this.setOff();
    if (px * this.glide < 0) this.glide = 0;
    const most = this.mode === 'ride' ? 400 : 900;
    this.glide = clamp(this.glide + px, -most, most);
    this.walkTo = null;
    this.climb = null;
    this.onDid('go');
  }
  /** What is left of a slide runs out, in pixels a second. */
  private run(dt: number, quick: number): number { const v = this.glide * (1 - Math.exp(-dt * quick)); this.glide = Math.abs(this.glide - v) < 1 ? 0 : this.glide - v; return v / dt; }

  /** A pinch: toward what lies under it, or away; from the ground a step or two back, and whoever goes on pulling rises. */
  private scroll(v: number, x: number, y: number, when: number): void {
    if (this.flight) return this.hurry();
    const p = this.pull;
    if (when - p.t > 700 || v * p.v < 0) p.v = 0;
    p.v += v; p.t = when;
    if (this.mode === 'ride') { if (Math.abs(p.v) > 0.25) { this.onPull(Math.sign(p.v)); p.v = 0; } return; }
    if (this.mode !== 'air') {
      if (v <= 0 || p.v < 0.3) {
        if ((v <= 0 || !this.adrift) && (this.mode === 'stand' || this.looking)) this.setOff();
        if (!this.flight && this.mode === 'walk' && !this.looking) { this.walkTo = null; this.vel.add(this.dir(this.yaw, 0).multiplyScalar(-v * 34)); }
        return;
      }
      this.setMode('air');
      this.onDid('rise');
      v = p.v;
    }
    this.climb = null;
    if (v * this.zoom < 0) this.zoom = 0;
    this.zoom += v;
    if (v > 0) return;
    const t = Math.tan((this.fov * D) / 2), h = this.el.clientHeight, w = h * this.camera.aspect, d = new THREE.Vector3((x / w * 2 - 1) * t * this.camera.aspect, (1 - (y / h) * 2) * t, -1).applyQuaternion(this.camera.quaternion).normalize();
    const hit = this.strike(d, 20000);
    // (before a wall or a cliff one stays in the air, some way off)
    if (hit?.wall) this.aim.copy(hit.at).addScaledVector(d, -Math.min(12, hit.at.distanceTo(this.pos)));
    else if (hit) this.aim.copy(hit.at); else this.aim.copy(this.pos).addScaledVector(d, Math.max(60, this.high * 4));
  }

  /** Glide on foot to a spot on the ground. */
  walk(to: THREE.Vector3): void {
    const deep = this.depth(to.x, to.z, to.y) > WADE;
    if (this.adrift || deep) { const at = this.ashore(to.x, to.z, to.y); if (at) this.settle(at); return; }
    this.looking = false;
    this.setMode('walk');
    this.walkTo = to.clone();
    this.onDid('there');
  }

  // ---------------------------------------------------------------- each frame

  /** However few pictures a machine draws in a second, one goes as far in it as on any other. */
  update(dt: number): void {
    const n = Math.max(1, Math.ceil(Math.min(dt, 0.7) / 0.05 - 1e-6)), h = Math.min(dt, 0.7) / n;
    for (let i = 0; i < n; i++) {
      this.step(h);
      for (const [k, s] of this.brief) if (s > h) this.brief.set(k, s - h); else this.drop(k);
    }
    this.fresh.clear();
  }

  private step(dt: number): void {
    const f = this.flight;
    if (f) {
      f.t = Math.min(1, f.t + dt * Math.max(1 / f.s, f.rush));
      const k = ease(f.t);
      this.pos.lerpVectors(f.from, f.to, f.over ? soft((f.t - 0.22) / 0.56) : k);
      this.pos.y += f.over ? f.over * soft(f.t / 0.3) * soft((1 - f.t) / 0.3) : Math.sin(Math.PI * k) * f.lift;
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
        this.alight();
        this.setMode(f.mode === 'walk' && this.lifted() > 0.3 && !this.perch ? 'stand' : f.mode); // a view from higher up than one's own eyes is held until something is touched
        this.looking = this.mode === 'walk';
        f.done();
      }
      return;
    }
    const on = (...k: string[]) => (k.some((c) => this.keys.has(c)) ? 1 : 0), air = this.mode === 'air', T = this.thumb, P = this.mode === 'ride' ? null : pad();
    const fwd = clamp(on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') + T.y + (P?.y ?? 0), -1, 1), side = clamp(on('KeyD') - on('KeyA') + T.x + (P?.x ?? 0), -1, 1), turn = on('ArrowRight') - on('ArrowLeft');
    const rise = clamp(on('Space') + (air ? on('KeyE') : 0) - on('KeyQ') + T.up + (P?.up ?? 0), -1, 1), fast = on('ShiftLeft', 'ShiftRight') || P?.fast ? 1 : 0;
    if (P?.turn || P?.tilt) { this.dy += P.turn * dt * 100; this.dp += P.tilt * dt * 70; this.look(); }
    if (turn) this.look();
    // up from the ground is flying
    if (rise > 0 && !air) { this.hopTo = this.pos.y + 9; this.setMode('air'); this.onDid('rise'); return; }
    if ((fwd || side) && (this.mode === 'stand' || this.looking)) this.setOff();
    if ((fwd || side) && !this.flight) this.onDid('go');
    if (this.mode === 'stand') return;

    if (this.mode === 'ride') {
      const k = 1 - Math.exp(-dt * 14), y = this.dy * k, p = this.dp * k;
      this.dy -= y; this.dp -= p;
      this.off = [0, 0];
      this.driver?.(dt, y, p);
      this.run(dt, 1.4);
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
    const want = broad(this.mode === 'air' ? 54 : 60, this.camera.aspect);
    if (!this.looking) this.fov = want + (this.fov - want) * settle;
    this.pitch = clamp(this.pitch + was - risen(), -85, 85); // (as a risen lens comes down the head goes up, and one goes on looking at the same tower)

    if (this.mode === 'walk') {
      this.pitch = clamp(this.pitch + dp, -85, 85);
      if (this.looking) return this.apply();
      const pace = fast ? 14 : 4.2, F = this.dir(this.yaw, 0), S = new THREE.Vector3(-F.z, 0, F.x);
      const push = new THREE.Vector3().addScaledVector(F, fwd).addScaledVector(S, side);
      // (a thumb goes slowly for as long as it pushes little)
      if (push.lengthSq() > 0) { push.multiplyScalar(pace / Math.max(1, push.length())); this.walkTo = null; }
      if (this.glide) push.addScaledVector(F, clamp(this.run(dt, 6) * 0.015, -14, 14));
      const wish = push.length();
      // round a hedge one goes by the way that leads round it, for as long as one wants to go on
      if (this.trail.length) {
        if (wish < 0.3 || push.dot(F) < wish * 0.7 || Math.cos((this.yaw - this.detour.yaw) * D) < 0.7 || this.detour.idle > 0.6) this.trail = [];
        else {
          const to = this.trail[0].clone().sub(this.pos).setY(0);
          if (to.length() < 0.5) this.trail.shift();
          push.copy(to.setLength(Math.max(wish, 2)));
        }
      }
      if (this.walkTo) {
        const to = this.walkTo.clone().sub(this.pos).setY(0), d = to.length();
        if (d < 0.4) this.walkTo = null;
        else push.copy(to).multiplyScalar(Math.min(1, 1 / d) * clamp(d * 1.2, 1.5, 40));
      }
      this.vel.lerp(push, 1 - Math.exp(-dt * 7));
      const by = this.pos.y - EYE, here = this.foot(this.pos.x, this.pos.z, by), v = this.vel, wet = this.depth(this.pos.x, this.pos.z, this.perch ? -1e5 : here);
      // (who was set down in it, for a picture, may wade out)
      if (Math.hypot(this.pos.x - this.last.x, this.pos.z - this.last.z) > 1.5) this.waded = wet > 0.05; else if (wet < 0.02) this.waded = false;
      this.last.copy(this.pos);
      const deep = this.waded || wet > PADDLE ? WADE : PADDLE;
      // a survey has the wall of a quay as a slope that one could walk down, also aslant, through the rail and under the paving: steep and close to water it is an edge
      const quay = (u: number, w: number, g: number): boolean => this.depth(u, w, -1e5) > 0 && Math.hypot(...[[0.5, 0], [0, 0.5]].map(([i, j]) => Math.max(0, g - this.foot(u + i, w + j, by), g - this.foot(u - i, w - j, by)) * 2)) > 0.85;
      const brink = (x: number, z: number): boolean => [0.25, 0.9].some((d) => { const k = d / Math.hypot(x, z), u = this.pos.x + x * k, w = this.pos.z + z * k, g = this.foot(u, w, by); return here - g > (d > 0.5 && this.wild(u, w) ? 0.8 : 1.2) || (here - g > d * 0.15 && quay(u, w, g)) || this.depth(u, w, g) > deep; }) || (() => { // (a railing at a drop is there to stop one)
        const n = Math.hypot(x, z), to = (d: number): [number, number] => [this.pos.x + (x / n) * d, this.pos.z + (z / n) * d];
        return [0.15, 0.4, 0.65].some((d) => this.rail(...to(d), here)) && [1.5, 2.5, 4].some((d) => here - this.foot(...to(d), by) > 1);
      })();
      // nobody walks off a cliff, a quay or a bridge, or in over their waist, but along it; who points at the ground below is taken there through the air
      if (Math.hypot(v.x, v.z) > 0.05 && brink(v.x, v.z)) {
        const to = this.walkTo;
        if (to) return void this.fly({ position: [to.x, this.floor(to.x, to.z, to.y) + EYE, to.z], yaw: this.yaw, pitch: this.pitch, roll: 0, vfov: this.fov }, 'walk');
        const along = [30, -30, 60, -60].map((d) => { const c = Math.cos(d * D), n = Math.sin(d * D); return [(v.x * c - v.z * n) * c, (v.x * n + v.z * c) * c]; }).find(([x, z]) => !brink(x, z));
        if (along) v.set(along[0], 0, along[1]); else { v.set(0, 0, 0); this.onEdge(); }
      }
      // nor through a wall or a trunk, but along it; whoever points at what lies behind is taken there over the roof
      // (so far off that the eye does not look into it: more than an arm's length from a cliff, whose rock stands out from the map of heights)
      const pace_ = Math.hypot(v.x, v.z), { x: px, z: pz } = this.pos, inCar = this.taken(px, pz, here), among = this.leafy(px, pz, here), bad = (u: number, w: number): boolean => !this.room(u, w) || (!among && this.leafy(u, w, here)) || (!inCar && this.taken(u, w, here));
      const crag = (u: number, w: number): boolean => { if (this.rock(u, w, here)) return true; const h = this.land.height(u, w); return h - here > 1.6 && h - this.land.height(px, pz) > 1.6 && this.wild(u, w); };
      const away = pace_ > 0.05 && ![0, 1, 2, 3, 4, 5, 6, 7].some((i) => crag(px + Math.sin(i * 0.785) * 1.1, pz + Math.cos(i * 0.785) * 1.1));
      // (in a gap no wider than oneself one goes through all the same)
      const wide = pace_ > 0.05 && !this.trail.length && ![0, 1, 2, 3, 4, 5, 6, 7].some((i) => bad(px + Math.sin(i * 0.785) * 0.45, pz + Math.cos(i * 0.785) * 0.45));
      const shut = (x: number, z: number): boolean => {
        const n = Math.hypot(x, z), k = (wide ? 0.6 : 0.4) / n + dt;
        if (bad(px + x * k, pz + z * k)) return true;
        if (!inCar && this.taken(px + (x / n) * 1.2, pz + (z / n) * 1.2, here)) return true; // (nearer to a car, and one looks down on its hood)
        if (wide && [0.87, -0.87].some((a) => { const c = Math.cos(a), s = Math.sin(a); return bad(px + (x * c - z * s) * k, pz + (x * s + z * c) * k); })) return true;
        return (away ? [0, 0.87, -0.87] : [0]).some((a) => { const c = Math.cos(a), s = Math.sin(a); return crag(px + ((x * c - z * s) / n) * 2.5, pz + ((x * s + z * c) / n) * 2.5); });
      };
      let against = false;
      if (pace_ > 0.05 && this.room(this.pos.x, this.pos.z) && shut(v.x, v.z)) {
        if (this.walkTo) return this.hopOver(this.walkTo);
        const along = [20, -20, 40, -40, 60, -60, 80, -80].map((d) => { const c = Math.cos(d * D), n = Math.sin(d * D); return [(v.x * c - v.z * n) * c, (v.x * n + v.z * c) * c]; }).find(([x, z]) => !shut(x, z));
        const k = 0.8 / pace_, a = this.pos.x + v.x * k, b = this.pos.z + v.z * k;
        against = true;
        // (creeping along a hedge that lies right across the way is no better than standing before it)
        if (wish > 0.3 && !(along && Math.hypot(...along) > pace_ * 0.6) && (this.stuck += dt) > 0.2) {
          this.stuck = -1.5;
          const f = push.clone().normalize(), over = this.outside(a, b) ? null : this.stride(f, 0.25);
          if (over) return this.vault(over);
          if (this.outside(a, b)) this.onEdge(); else if (this.low(a, b)) { this.trail = this.past(f); this.detour = { yaw: this.yaw, idle: 0 }; }
          const wall = this.trail.length || this.outside(a, b) ? null : this.stride(f, 0.4);
          if (wall) return this.vault(wall);
        }
        // (who goes on along a wall soon looks along it too, down the street, and not at the wall; who goes straight at it wants to see it)
        if (along && this.faced.to === null && !this.down.size && !this.trail.length && wish > 0.3 && push.dot(F) > wish * 0.8) {
          const turn = Math.atan2(F.x * along[1] - F.z * along[0], F.x * along[0] + F.z * along[1]) / D;
          if (Math.abs(turn) < 65) this.yaw += clamp(turn * 2, -45, 45) * dt;
        }
        if (along) v.set(along[0], 0, along[1]); else v.set(0, 0, 0);
      }
      // (whoever has come too near to one on one side, past a cart or a post, leaves it again while going on)
      if (pace_ > 0.3 && !wide && !this.trail.length && !this.walkTo) {
        let x = 0, z = 0;
        for (let i = 0; i < 16; i++) { const p = Math.sin(i * 0.3927), q = Math.cos(i * 0.3927); if (bad(px + p * 0.6, pz + q * 0.6)) { x -= p; z -= q; } }
        const n = Math.hypot(x, z);
        if (n > 1 && !bad(px + (x / n) * 0.7, pz + (z / n) * 0.7)) { v.x += (x / n) * 0.8; v.z += (z / n) * 0.8; }
      }
      // (the plan knows a house to a quarter of a metre: closer than that to its wall and one may be behind it, in an empty house)
      const at = (u: number, w: number): boolean => [0, 1, 2, 3, 4, 5, 6, 7].some((i) => this.house(u + Math.sin(i * 0.785) * 0.36, w + Math.cos(i * 0.785) * 0.36));
      if ((v.x || v.z) && !at(px, pz) && at(px + v.x * dt, pz + v.z * dt)) { if (!at(px + v.x * dt, pz)) v.z = 0; else if (!at(px, pz + v.z * dt)) v.x = 0; else v.set(0, 0, 0); }
      // (nobody stays with their face to a cliff, nor for long to a wall: the head turns the shorter way to where one can see, and one goes on there)
      const f = this.faced;
      if (this.down.size || this.walkTo || (this.trail.length && Math.hypot(v.x, v.z) > 0.5) || (wish > 0.3 && push.dot(F) < wish * 0.8)) this.faced = { for: 0, to: null };
      else if (wish < 0.3) { if (f.to === null) f.for = Math.max(0, f.for - dt * 0.5); } // (between two swipes)
      else if (f.to !== null) {
        const d = f.to - this.yaw;
        this.yaw += clamp(d * 3, -90, 90) * dt;
        if (Math.abs(d) < 3) this.faced = { for: 0, to: null };
      } else {
        // (with something to see one stands a little longer: at a railing, at the water)
        const slow = Math.hypot(v.x, v.z) < 0.8;
        f.for = (against || slow) && this.view(px, pz, this.yaw) < 4 ? f.for + dt : slow ? f.for + dt * 0.24 : Math.min(f.for, 0);
        if (f.for > (crag(px + F.x * 2.5, pz + F.z * 2.5) ? 0.2 : 0.6)) {
          // (a kerb or the rim of a pool: over it, rather than back)
          const over = this.stride(F, 0.25);
          if (over) { this.faced = { for: 0, to: null }; return this.vault(over); }
          const goes = (d: number, far: number, leaves = false): boolean => {
            const p = Math.sin((this.yaw + d) * D), q = -Math.cos((this.yaw + d) * D);
            for (let k = 0.5, y = here; k <= far; k += 0.5) {
              const x = px + p * k, z = pz + q * k, g = this.foot(x, z, y);
              if (Math.abs(g - y) > 0.5 || (leaves ? !this.room(x, z) : bad(x, z)) || this.rock(x, z, y) || this.rail(x, z, y) || this.depth(x, z, g) > deep) return false;
              y = g;
            }
            return true;
          };
          const free = (d: number, far: number): boolean => Math.min(this.view(px, pz, this.yaw + d), this.view(px, pz, this.yaw + d - 12) * 2, this.view(px, pz, this.yaw + d + 12) * 2) >= far, ways = [30, -30, 45, -45, 60, -60, 75, -75, 90, -90, 110, -110, 130, -130, 150, -150, 180], open = ways.filter((d) => goes(d, 4));
          const d = open.find((d) => free(d, 10)) ?? open.find((d) => free(d, 5)) ?? open[0] ?? ways.find((d) => goes(d, 3, true)) ?? ways.find((d) => goes(d, 1.5, true));
          if (d !== undefined) { f.to = this.yaw + d; this.penned = 0; }
          else {
            f.for = -1;
            // (shut in on all sides, in a pit or between hedges: out to the open ground nearest, and on that way)
            const out = ++this.penned > 1 && !this.outside(px, pz) ? this.shore(px, pz, here, 1, 40, 2) : null;
            if (out) { this.penned = 0; this.faced = { for: 0, to: null }; this.yaw = Math.atan2(out.x - px, pz - out.z) / D; return this.hopOver(out); }
          }
        }
      }
      const u = this.pos.x + v.x * dt, w = this.pos.z + v.z * dt, next = this.foot(u, w, by);
      if (here - next > 1.2 || this.depth(u, w, next) > deep) v.set(0, 0, 0);
      this.detour.idle = Math.hypot(v.x, v.z) > 0.3 ? 0 : this.detour.idle + dt;
      this.pos.x += v.x * dt;
      this.pos.z += v.z * dt;
      const g = this.foot(this.pos.x, this.pos.z, by) + EYE;
      this.pos.y += (g - this.pos.y) * (1 - Math.exp(-dt * (this.pos.y < g ? 20 : 5)));
      (this.stood ??= new THREE.Vector3()).copy(this.pos);
    } else {
      this.pitch = clamp(this.pitch + dp, -88, 85);
      this.soar(dt, fwd, side, rise, fast);
      if (this.mode !== 'air' || this.flight) return;
    }
    this.apply();
  }

  /** The shortest way on foot past what stands before one, within a few steps, if there is one: over half-metre squares, first come first served. */
  private past(f: THREE.Vector3): THREE.Vector3[] {
    const S = 0.5, R = 32, W = 2 * R + 1, o = this.pos.clone(), from = new Int32Array(W * W).fill(-1), at = (k: number): [number, number] => [o.x + ((k % W) - R) * S, o.z + (Math.floor(k / W) - R) * S], first = R * W + R;
    const high = new Float32Array(W * W), line = [first];
    from[first] = first; high[first] = this.floor(o.x, o.z, o.y - EYE);
    let best = -1, top = 3;
    const among = this.leafy(o.x, o.z, high[first]);
    for (let i = 0; i < line.length; i++) {
      const k = line[i], u = k % W, v = Math.floor(k / W);
      const ahead = (u - R) * S * f.x + (v - R) * S * f.z, aside = Math.abs((u - R) * S * f.z - (v - R) * S * f.x);
      if (ahead - aside * 0.7 > top) { top = ahead - aside * 0.7; best = k; if (top > 6) break; }
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = k + a + b * W;
        if (u + a < 0 || u + a >= W || v + b < 0 || v + b >= W || from[n] >= 0) continue;
        const [x, z] = at(n), y = this.floor(x, z, high[k]);
        if (Math.abs(y - high[k]) > 0.45 || !this.room(x, z) || (!among && this.leafy(x, z, y)) || this.depth(x, z, y) > 0.3) continue;
        from[n] = k; high[n] = y;
        line.push(n);
      }
    }
    const way: THREE.Vector3[] = [];
    for (let k = best; k >= 0 && k !== first; k = from[k]) { const [x, z] = at(k); way.unshift(new THREE.Vector3(x, 0, z)); }
    // (straight where it can be: a corner is only where the way bends)
    const clear = (a: THREE.Vector3, b: THREE.Vector3): boolean => { const n = Math.ceil(a.distanceTo(b) / 0.3); for (let i = 1; i < n; i++) if (!this.room(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n)) return false; return true; };
    const out: THREE.Vector3[] = [];
    let here = new THREE.Vector3(o.x, 0, o.z);
    for (let i = 0; i < way.length; i++) if (i === way.length - 1 || !clear(here, way[i + 1])) { out.push(way[i]); here = way[i]; }
    return out;
  }

  /** Where one stands again after a step over the kerb or the low wall ahead, if nothing of it is higher than `lift` over one's knees and there is ground behind it. */
  private stride(f: THREE.Vector3, lift: number): THREE.Vector3 | null {
    const { x, z, y } = this.pos, here = this.foot(x, z, y - EYE), wade = this.waded ? WADE : PADDLE;
    for (let d = 0.2, free = 0; d < 3.2; d += 0.2) {
      const u = x + f.x * d, w = z + f.z * d, g = this.floor(u, w, here + lift);
      if (this.hurdle(u, w, here + lift) || this.rail(u, w, here)) return null;
      free = this.room(u, w) && Math.abs(g - here) < 0.7 && this.depth(u, w, g) <= wade && !this.taken(u, w, g) ? free + 1 : 0;
      if (free === 3 && d > 0.7) return new THREE.Vector3(u, g + EYE, w);
    }
    return null;
  }

  private vault(to: THREE.Vector3): void {
    const { glide } = this;
    void this.fly({ position: [to.x, to.y, to.z], yaw: this.yaw, pitch: this.pitch, roll: 0, vfov: this.fov }, 'walk', 0.8, 0.25);
    this.glide = glide; // (the swipe goes on)
  }

  /** On foot to what a house stands before. */
  private hopOver(to: THREE.Vector3): void {
    const at = (this.room(to.x, to.z) ? null : this.ashore(to.x, to.z, to.y)) ?? new THREE.Vector3(to.x, this.floor(to.x, to.z, to.y), to.z), { pos } = this;
    let up = 3;
    for (let k = 0; k <= 1; k += 0.02) up = Math.max(up, this.over(pos.x + (at.x - pos.x) * k, pos.z + (at.z - pos.z) * k) + 2 - Math.min(pos.y, at.y + EYE));
    up = Math.min(up * 1.12, 160);
    void this.fly({ position: [at.x, at.y + EYE, at.z], yaw: this.yaw, pitch: this.pitch, roll: 0, vfov: this.fov }, 'walk', 1.4 + Math.log2(1 + (pos.distanceTo(at) + up * 2) / 12) * 0.8, up);
  }

  /** Flying, by hand: level where one looks, and the higher the faster. */
  private soar(dt: number, fwd: number, side: number, rise: number, fast: number): void {
    const { pos, vel: v } = this, h = Math.max(0, this.high), F = this.dir(this.yaw, 0), hurry = fast ? 2.6 : 1;
    const on = this.glide ? this.run(dt, 6) * 0.015 * clamp(h * 0.25, 2, 40) : 0, want = new THREE.Vector3().addScaledVector(F, fwd).add(new THREE.Vector3(-F.z, 0, F.x).multiplyScalar(side));
    want.multiplyScalar((clamp(h * 0.9, 8, 130) * hurry) / Math.max(1, want.length()));
    want.y = rise * clamp(h * 0.55, 5, 120) * hurry;
    if (on) want.addScaledVector(this.dir(), on); // (a slide goes where one looks, up and down too)
    if (rise) this.onDid('rise');
    if (rise < 0 || pos.y > this.hopTo - 0.3) this.hopTo = -Infinity; else want.y = Math.max(want.y, (this.hopTo - pos.y) * 1.4 + 0.5);
    const c = this.climb;
    if (c && (fwd || side || rise || (c.for += dt) > 6)) this.climb = null;
    else if (c) {
      want.copy(c.to).sub(pos);
      if (want.length() < 0.4) this.climb = null;
      want.multiplyScalar(1.7);
      if (c.pitch !== null) this.pitch += (c.pitch - this.pitch) * (1 - Math.exp(-dt * 1.5));
    }
    v.lerp(want, 1 - Math.exp(-dt * 4.5));

    // out over what is only roughly known one gets slower, until it is time to turn round
    const q = this.yard, gone = (x: number, z: number): number => (q ? Math.hypot(x - q.cx, z - q.cz) : 0), last = Math.min(2900, (this.land.rings[1]?.ring.half ?? 30000) * 0.7);
    if (q && gone(pos.x, pos.z) > last - 700) {
      const u = (pos.x - q.cx) / gone(pos.x, pos.z), w = (pos.z - q.cz) / gone(pos.x, pos.z), out = v.x * u + v.z * w, k = clamp((last - gone(pos.x, pos.z)) / 700, 0, 1);
      if (out > 0) { v.x -= u * out * (1 - k); v.z -= w * out * (1 - k); if (k < 0.15 && (fwd || side || on)) this.onEdge(); }
    }

    // a house, a hill or a tower ahead: up, and on when over it. Not under water either
    const run = Math.hypot(v.x, v.z), near = run ? Math.max(0.45, 3 / run) : 0, among = this.crown(pos.x, pos.z) > pos.y, top = (s: number): number => { const x = pos.x + v.x * s, z = pos.z + v.z * s; return Math.max(this.under(x, z) + 1.4, this.over(x, z) + 2.5, among ? -Infinity : this.crown(x, z) + 0.5); };
    const least = Math.max(top(near / 2), top(near));
    if (run > 0.2 && least > pos.y) {
      v.y = Math.max(v.y, clamp((least - pos.y) * 3 + 3, 0, 90));
      const slow = Math.exp(-dt * 9 * clamp((least - pos.y) / 3, 0, 1));
      v.x *= slow; v.z *= slow;
    }
    if (top(dt) > pos.y + 1.5) v.x = v.z = 0;

    // the wheel
    const z = this.zoom * (1 - Math.exp(-dt * 9));
    this.zoom -= z;
    const to = this.aim.clone().sub(pos), d = to.length();
    if (z < -1e-6) {
      pos.addScaledVector(to, 1 - Math.exp(z * 1.6));
      if (!this.outside(pos.x, pos.z) && !this.steep(pos.x, pos.z) && this.room(pos.x, pos.z) && ((d < 9 && this.high < 12) || (this.high < 2.2 && to.y < 0))) return this.setOff(true); // come all the way down, and one is standing there
    } else if (z > 1e-6) {
      const by = clamp(h * 1.6, 8, 5000) * (Math.exp(z * 1.6) - 1), look = -Math.min(24, h * 0.6);
      pos.addScaledVector(this.dir(this.yaw, Math.min(this.pitch, -32)), -by);
      if (this.pitch > look) this.pitch += (look - this.pitch) * (1 - Math.exp(-by / (3 + h * 0.4)));
    }
    pos.addScaledVector(v, dt);

    const far = gone(pos.x, pos.z);
    if (q && far > last) { pos.x = q.cx + ((pos.x - q.cx) * last) / far; pos.z = q.cz + ((pos.z - q.cz) * last) / far; }
    // (and out there one does not go down to look at it from close by)
    const g = this.under(pos.x, pos.z), roof = this.over(pos.x, pos.z), beyond = this.outside(pos.x, pos.z), low = Math.max(g + 1.4 + Math.min(45, beyond * 0.15), roof + 1.8), top_ = g + 1500;
    if (pos.y > top_) { pos.y = top_; v.y = Math.min(0, v.y); }
    // down on the ground is walking
    if (v.y < 0 && (rise < 0 || on) && !beyond && roof < g + 1 && pos.y < g + EYE + 0.15 && this.depth(pos.x, pos.z, this.floor(pos.x, pos.z, pos.y - EYE)) <= WADE && this.room(pos.x, pos.z)) { v.y = 0; return this.setMode('walk'); }
    // (out of a tree's leaves too, but gently: whoever takes off from under it goes up through them)
    const leaf = this.crown(pos.x, pos.z);
    if (pos.y < leaf && pos.y >= low) pos.y += Math.min(14 * dt, (leaf - pos.y) * (1 - Math.exp(-dt * 3)));
    if (pos.y < low) { pos.y += (low - pos.y) * (1 - Math.exp(-dt * 10)); v.y = Math.max(0, v.y); }
  }
}

/** A game controller, if one is plugged in: the sticks go and look, the triggers rise and sink, A hurries. */
function pad(): { x: number; y: number; turn: number; tilt: number; up: number; fast: boolean } | null {
  for (const g of (typeof navigator !== 'undefined' && navigator.getGamepads?.()) || []) if (g?.connected && g.axes.length >= 4) {
    const a = g.axes.map((v) => (Math.abs(v) < 0.14 ? 0 : v));
    return { x: a[0], y: -a[1], turn: a[2] * Math.abs(a[2]), tilt: -a[3] * Math.abs(a[3]), up: (g.buttons[7]?.value ?? 0) - (g.buttons[6]?.value ?? 0), fast: !!g.buttons[0]?.pressed };
  }
  return null;
}
