// What the land hides. From the floor of a valley nearly everything within a hundred kilometres is behind its walls, and drawing
// it is most of the work of a frame. From the eye, ground is looked over along a fan of rays, outward, and for every
// distance the highest it has stood so far is kept: whatever lies further off and stays below that cannot be seen.
//
// It errs one way only. Rays that miss a peak hide less. The eye may move by `move` before the next look, so each stretch
// of ground counts as that much lower, and as narrow as it would seem from there. A gap narrower than two rays (some ten
// pixels) between two nearer hills may be missed. Houses are looked over with it (roofs.ts), from a few steps off and every step of the
// way, since a house is not found by looking at every twelfth metre (`?roofs=off`: land alone).
import type * as THREE from 'three/webgpu';
import { OUT, type Roofs } from './roofs';

const RAYS = 384, FROM = 40, GROW = 1.12, FAR = 180_000;
const STEPS = Math.ceil(Math.log(FAR / FROM) / Math.log(GROW));
/** how far the eye may move before this has to be looked at again, metres */
export const MOVE = 1.5;
/** ground is drawn a pixel or so off where it is */
const SPARE = 0.002;

export class Horizon {
  private readonly high = new Float32Array(STEPS * RAYS).fill(-Infinity);
  private readonly row = new Float32Array(RAYS);
  x = 0; z = 0; private y = 0;
  private yaw = 0; private half = 0;
  on = false;
  /** the houses about, for everyone who looks */
  static roofs: Roofs | null = null;

  /** the one to ask before drawing somebody or something small, if any (app.ts) */
  static now: Horizon | null = null;

  /** from where it looked last */
  get eye(): { x: number; z: number } { return this; }

  /** `move`: how far the eye may go before the next look. */
  constructor(public move = MOVE) {}

  /** For an eye that is so many metres further on in each frame: how far a look is to hold good. In flight for the next few frames, else (and after a jump) `least`. */
  static ahead(step: number, least: number): number { return step > least * 1.3 && step < 120 ? Math.min(80, step * 4) : least; }

  /** Whether what was seen in the last look still holds for a camera there: it has not gone too far, nor turned by three degrees. */
  holds(camera: THREE.PerspectiveCamera, move: number): boolean {
    const e = camera.matrixWorld.elements, L = this.looked;
    return this.told === (Horizon.roofs?.told ?? 0) && move <= this.move * 1.5 && Math.hypot(e[12] - this.x, e[13] - this.y, e[14] - this.z) < this.move && Math.hypot(e[8] - L[0], e[9] - L[1], e[10] - L[2]) < 0.05 && Math.hypot(e[0] - L[3], e[1] - L[4], e[2] - L[5]) < 0.05 && Math.abs(camera.fov / L[6] - 1) < 0.02 && Math.abs(camera.aspect / L[7] - 1) < 0.01;
  }
  /** Is an eye there still as near to the last look as that was made for? */
  within(e: THREE.Vector3): boolean { return Math.hypot(e.x - this.x, e.y - this.y, e.z - this.z) < this.move; }
  private told = 0;
  private looked = [9, 9, 9, 9, 9, 9, 1, 1];

  /** Look over the land from where `camera` is, as wide as it sees and `wider` radians more to each side. */
  look(camera: THREE.PerspectiveCamera, height: (x: number, z: number) => number, wider = 0): void {
    const e = camera.matrixWorld.elements, up = Math.tan((camera.fov * Math.PI) / 360), across = up * camera.aspect;
    this.x = e[12]; this.y = e[13]; this.z = e[14];
    this.yaw = Math.atan2(-e[8], -e[10]);
    this.looked = [e[8], e[9], e[10], e[0], e[1], e[2], camera.fov, camera.aspect];
    this.told = Horizon.roofs?.told ?? 0;
    this.half = 0;
    this.on = Math.abs(e[9]) < 0.75; // looking steeply up or down, every direction is in view
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const vx = e[0] * sx * across + e[4] * sy * up - e[8], vy = e[1] * sx * across + e[5] * sy * up - e[9], vz = e[2] * sx * across + e[6] * sy * up - e[10];
      if (Math.abs(vy) > 1.7 * Math.hypot(vx, vz)) this.on = false;
      this.half = Math.max(this.half, Math.abs(turn(Math.atan2(vx, vz) - this.yaw)));
    }
    this.half += wider;
    if (this.half > 1.4) this.on = false;
    if (!this.on) return;
    const { high, row } = this, apart = (2 * this.half) / (RAYS - 1), roofs = Horizon.roofs && Horizon.roofs.most > this.y + this.move ? Horizon.roofs : null;
    for (let r = 0; r < RAYS; r++) { sin[r] = Math.sin(this.yaw - this.half + r * apart); cos[r] = Math.cos(this.yaw - this.half + r * apart); }
    until.fill(Infinity);
    if (roofs) this.town(roofs, apart);
    for (let s = 0, t = FROM; s < STEPS; s++, t *= GROW) {
      for (let r = 0; r < RAYS; r++) row[r] = until[r] < t ? -Infinity : (height(this.x + sin[r] * t, this.z + cos[r] * t) - this.y - this.move) / t;
      const w = Math.min(RAYS, 1 + Math.ceil(this.move / t / apart)), at = s * RAYS;
      for (let r = 0; r < RAYS; r++) {
        let least = Infinity;
        for (let q = Math.max(0, r - w); q <= Math.min(RAYS - 1, r + w) && least > -Infinity; q++) if (row[q] < least) least = row[q];
        if (roofs && t < OUT * GROW && houses[at + r] > least) least = houses[at + r];
        high[at + r] = s ? Math.max(high[at - RAYS + r], least) : least;
      }
    }
  }

  /** The same for the houses, into `houses`: how high they stand between one look and the next. A ray that has met a house higher than what
   *  matters further off goes no further (`until`), once those to either side that ask for it have too. */
  private town(roofs: Roofs, apart: number): void {
    const { row } = this, most = roofs.most - this.y - this.move;
    houses.fill(-Infinity);
    best.fill(-Infinity);
    // (what the eye itself is under, an arcade or a house told wrong, hides nothing until a ray has left it)
    within.fill(roofs.at(this.x, this.z) > this.y ? 1 : 0);
    for (let s = 0, t = 4, to = FROM; t < OUT; ) {
      const at = s * RAYS, from = t, w = Math.min(RAYS, 1 + Math.ceil(this.move / from / apart)), enough = Math.min(STEEP, most / from);
      // near by, where a step to the side turns the view, each stretch is taken by itself
      const end = Math.min(to, from * 1.25);
      let on = 0;
      for (let r = 0, last = -Infinity; r < RAYS; r++) { // whoever is still looking needs those as far as w to either side
        if (best[r] < enough) { for (let q = Math.max(last + 1, r - w, 0); q <= Math.min(RAYS - 1, r + w); q++) asked[on++] = q; last = Math.min(RAYS - 1, r + w); }
      }
      if (!on) { for (let r = 0; r < RAYS; r++) if (until[r] > from) until[r] = from; return; }
      row.fill(-Infinity);
      for (; t < end; t += t < 250 ? Math.min(2.5, t * 0.2) : 5) for (let k = 0; k < on; k++) {
        const r = asked[k], up = roofs.at(this.x + sin[r] * t, this.z + cos[r] * t) - this.y - this.move;
        if (within[r]) { if (!(up + this.move > 0)) within[r] = 0; } else if (up > -Infinity) { const v = up / (up > 0 ? t + this.move : from); if (v > row[r]) row[r] = v; }
      }
      for (let k = 0, q = 0; q < RAYS; q++) { if (k < on && asked[k] === q) k++; else if (until[q] === Infinity) until[q] = from; }
      for (let r = 0; r < RAYS; r++) {
        if (best[r] >= enough) continue;
        let least = Infinity;
        for (let q = Math.max(0, r - w); q <= Math.min(RAYS - 1, r + w) && least > -Infinity; q++) if (row[q] < least) least = row[q];
        if (least > houses[at + r]) houses[at + r] = least;
        if (least > best[r]) best[r] = least;
      }
      while (t >= to) { s++; to *= GROW; }
    }
  }

  /** Is something this broad and high out of sight, and its shadow with it but for the longest? */
  lost(x: number, z: number, top: number, wide: number): boolean { return this.hides(x - wide, z - wide, x + wide, z + wide, top); }

  /** Is a square of the world, no higher than `top`, behind the land or the houses? */
  hides(x0: number, z0: number, x1: number, z1: number, top: number): boolean {
    if (!this.on) return false;
    const dx = Math.max(x0 - this.x, 0, this.x - x1), dz = Math.max(z0 - this.z, 0, this.z - z1), near = Math.hypot(dx, dz) - this.move;
    if (near <= FROM) return false;
    const far = Math.hypot(Math.max(Math.abs(x0 - this.x), Math.abs(x1 - this.x)), Math.max(Math.abs(z0 - this.z), Math.abs(z1 - this.z))) + this.move;
    const up = top - this.y + this.move, slope = up / (up > 0 ? near : far) + SPARE;
    const s = Math.min(STEPS - 1, Math.ceil(Math.log(near / FROM) / Math.log(GROW)) - 1) * RAYS; // the last look nearer than all of it
    const mid = turn(Math.atan2((x0 + x1) / 2 - this.x, (z0 + z1) / 2 - this.z) - this.yaw), per = (RAYS - 1) / (2 * this.half);
    // (most of what is asked about is in view, and the ray through its middle says so)
    const m = Math.floor((mid + this.half) * per);
    if (m >= 0 && m < RAYS && this.high[s + m] <= slope) return false;
    let a0 = Infinity, a1 = -Infinity;
    for (let k = 0; k < 4; k++) {
      const a = mid + turn(Math.atan2((k & 1 ? x1 : x0) - this.x, (k & 2 ? z1 : z0) - this.z) - this.yaw - mid);
      if (a < a0) a0 = a;
      if (a > a1) a1 = a;
    }
    const r0 = Math.max(0, Math.floor((a0 + this.half) * per)), r1 = Math.min(RAYS - 1, Math.ceil((a1 + this.half) * per));
    if (r0 > r1) return false;
    for (let r = r0; r <= r1; r++) if (this.high[s + r] <= slope) return false;
    return true;
  }
}

/** what `town` found, by look and ray: no two look at once */
const houses = new Float32Array(STEPS * RAYS);
/** each ray's way, how high it has met houses, from where on it need not look, and who is to look */
const sin = new Float64Array(RAYS), cos = new Float64Array(RAYS), best = new Float32Array(RAYS), until = new Float64Array(RAYS), asked = new Uint16Array(RAYS), within = new Uint8Array(RAYS);
/** past a house that stands this steep over the eye (19 degrees) nearly all is hidden, and what stands higher is drawn */
const STEEP = 0.35;

const turn = (a: number): number => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
