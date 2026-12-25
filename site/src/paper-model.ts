// The paper model that shows while a rough copy is made (rise.ts), as it moves and is drawn. A worker has it to itself, with a canvas that lies on the page: the page puts
// the copy up meanwhile and stands still for a third of a second at a time, and the paper went by jerks with it (2026-12-25). Where a worker can't draw, the page does.
import type { Paper } from '../../viewer/src/draft/paper';
import type { Pose } from '../../viewer/src/load';
import { Sheet } from './reveal/sheet';
import type { Camera } from './reveal/view';

const D = Math.PI / 180, FLAT = 30, LENS = 46, TILT = 27;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t, ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
interface Land { half: number; cell: number; n: number; h: Float32Array }

export interface Setting { /** so much ground the plan shows across the shorter side of the window */ metres: number; /** without motion */ calm: boolean; /** a phone */ small: boolean; /** how many threads the computer runs at once */ cores: number; w: number; h: number; dots: number }
export type PaperWord = { add: Paper } | { size: [w: number, h: number, dots: number] } | { turn: [yaw: number, tilt: number] } | { nearer: number } | { hold: true } | { quit: true };
/** how it went: pictures drawn, the longest time between two, and how many came more than 40 ms after the one before */
export interface Pace { frames: number; longest: number; late: number }
export type PaperSays = { ready: boolean } | { begun: true } | { pose: Pose | null } | { stands: ImageBitmap | null; pace: Pace };

export class PaperModel {
  private readonly sheet: Sheet;
  private lands: Land[] = [];
  /** the way one looks round the middle: from which side, how steeply, from how far */
  private yaw = 0; private tilt = TILT; private far = 1;
  /** how far the plan has folded up, 0 to 1 */
  private up = 0;
  private foot = 0;
  private begun = 0;
  private last = 0;
  private slow = 0;
  private late = 0;
  private stood = false;
  /** how often of late the card was still at one picture when the next was due */
  private heavy = 0;
  private held = false;
  private still = false;
  /** how many times faster than by itself it folds up */
  private quick = 1;
  private ended = false;
  private readonly pace: Pace = { frames: 0, longest: 0, late: 0 };

  /** Throws where there is no card for it. */
  constructor(private readonly o: Setting, private readonly say: (w: PaperSays) => void, canvas?: OffscreenCanvas) {
    this.sheet = new Sheet(o.small, canvas);
    this.sheet.sun = true;
    this.sheet.warm();
    this.fit();
  }
  get canvas(): HTMLCanvasElement { return this.sheet.canvas; }

  hear(w: PaperWord): void {
    if (this.ended) return;
    if ('add' in w) this.add(w.add);
    else if ('size' in w) { [this.o.w, this.o.h, this.o.dots] = w.size; this.fit(); }
    else if ('turn' in w) { if (!this.still) { this.held = true; this.yaw += w.turn[0]; this.tilt = Math.max(9, Math.min(85, this.tilt + w.turn[1])); this.ask(); } }
    else if ('nearer' in w) { if (!this.still) { this.held = true; this.far = Math.max(0.25, Math.min(3, this.far / w.nearer)); this.ask(); } }
    else if ('hold' in w) this.hold();
    else { this.ended = true; cancelAnimationFrame(this.asked); this.sheet.quit(); this.lands = []; }
  }

  private add(p: Paper): void {
    if (this.still) return;
    if (p.ground && !this.lands.length) { this.lands = p.ground.lands.slice(0, 2); this.foot = this.ground(0, 0); }
    if (p.houses && this.begun && !this.o.calm) this.sheet.grow = 0; // (late as they are, they rise all the same)
    this.sheet.add(p);
    if (!this.begun && this.lands.length) { if (p.houses) this.begin(); else setTimeout(() => this.begin(), 1500); } // (the houses come a moment after the ground)
    this.ask();
  }
  private begin(): void {
    if (this.begun || this.ended) return;
    this.begun = performance.now();
    [this.yaw, this.tilt] = this.side();
    this.sheet.grow = this.up = this.o.calm ? 1 : 0;
    this.paint();
    this.say({ begun: true });
    this.ask();
  }

  private ground(x: number, z: number): number {
    for (const l of this.lands) {
      if (Math.max(Math.abs(x), Math.abs(z)) > l.half - l.cell * 2) continue;
      return l.h[Math.floor((z + l.half) / l.cell) * l.n + Math.floor((x + l.half) / l.cell)];
    }
    return this.foot;
  }
  /** From which side the middle is seen best: from the south, as it lay on the plan, unless a hill stands there. */
  private side(): [number, number] {
    for (const tilt of [TILT, 38, 55]) for (const yaw of [0, 30, -30, 60, -60, 90, -90, 135, -135, 180]) {
      const c = this.at(yaw, tilt, 1, 1);
      let free = true;
      for (let i = 1; i <= 24 && free; i++) { const t = i / 26; free = mix(c.y, this.foot, t) > this.ground(c.x * (1 - t), c.z * (1 - t)) + (t < 0.8 ? 30 * (1 - t) : 0); }
      if (free) return [yaw, tilt];
    }
    return [0, 70];
  }
  private at(yaw: number, tilt: number, far: number, up: number): Camera {
    const w = this.o.w, h = this.o.h, high = (this.o.metres * h) / Math.min(w, h) / 2 / Math.tan((FLAT / 2) * D);
    const t = ease(up), pitch = mix(90, tilt, t), y = yaw * t, lens = mix(FLAT, LENS, t), R = mix(high, Math.min(high, 0.62 * high * (Math.tan((FLAT / 2) * D) / Math.tan((LENS / 2) * D)) * 1.5), t) * mix(1, far, t);
    const back = Math.cos(pitch * D) * R;
    return { x: -Math.sin(y * D) * back, z: Math.cos(y * D) * back, y: this.foot + Math.sin(pitch * D) * R, yaw: y, pitch: -pitch, roll: 0, vfov: lens };
  }
  private get camera(): Camera {
    const c = this.at(this.yaw, this.tilt, this.far, this.up);
    c.y = Math.max(c.y, this.ground(c.x, c.z) + 12);
    return c;
  }

  // -------------------------------------------------------------- drawing

  private fit(): void { this.sheet.size(this.o.w, this.o.h, this.o.dots); this.ask(); }
  private asked = 0;
  private ask(): void { if (!this.asked && this.begun && !this.ended) this.asked = requestAnimationFrame(this.step); }
  private readonly step = (now: number): void => {
    this.asked = 0;
    if (this.ended) return;
    // (sixty a second are enough, also where the screen has twice as many: the copy is being made meanwhile, and all else is for that)
    if (this.last && now - this.last < 12) return this.ask();
    if (this.sheet.busy() && now - this.last < 400) { if (now - this.last > 14) this.heavy++; return this.ask(); }
    this.heavy = Math.max(0, this.heavy - 0.25);
    const { calm, cores } = this.o, gap = this.last ? now - this.last : 16, dt = Math.min(gap, 50) / 1000;
    this.last = now;
    this.pace.frames++;
    this.pace.longest = Math.max(this.pace.longest, Math.round(gap));
    if (gap > 40) this.pace.late++;
    // a card that can't keep up is spared the rest of the way: one last picture, and then only what a hand asks for
    this.slow = gap > 90 ? this.slow + 1 : Math.max(0, this.slow - 0.25);
    if (gap > 34 && gap < 400) this.late++;
    if (this.late > 5 && this.sheet.share > 0.3) { this.late = 0; this.sheet.share *= 0.6; this.fit(); }
    if (this.slow > 6 && this.up < 1) { this.up = 1; this.sheet.grow = 1; }
    if (performance.now() - this.begun > 300) { const { quick } = this; this.up = Math.min(1, this.up + (dt * quick) / 2.6); this.sheet.grow = Math.min(1, this.sheet.grow + (dt * quick) / 3.2); }
    if (this.up >= 1 && !this.stood) { this.stood = true; this.late = 0; this.sheet.share = 1; this.fit(); } // (the shadows stay from now on, so there is more to spare)
    // Once it stands it turns by itself, but only where that costs the copy nothing: in a worker it went on evenly for two thousand pictures on GitHub's Mac, with three cores and a
    // weak card, and the copy took 102 s instead of 59 (2026-12-25)
    const drifts = !this.held && !this.still && !calm && this.slow <= 6 && this.heavy <= 6 && cores >= 6;
    if (this.up >= 1 && drifts) this.yaw += dt * 1.6;
    this.paint();
    if (this.up < 1 || this.sheet.grow < 1 || drifts) this.ask();
    else { this.last = 0; if (this.sheet.share < 1) { this.sheet.share = 1; this.fit(); this.paint(); } } // (at rest it is sharp)
  };
  private paint(): void {
    const { w, h } = this.o;
    if (this.sheet.there) this.sheet.draw({ camera: this.camera, rect: { x: 0, y: 0, w, h }, split: 0, photo: 0, over: 0, paper: 1, lamp: 0, ring: null }, true);
  }

  /** No hand turns it from now on, and it says from where it will be seen: the copy is put up behind it for just that view, while it still folds up, quicker now. */
  private hold(): void {
    if (this.lands.length) this.begin(); // (it was there all at once)
    if (!this.begun) return this.say({ pose: null });
    const { up } = this;
    this.still = true;
    this.quick = Math.max(3, Math.max((1 - up) * 2.6, (1 - this.sheet.grow) * 3.2) / 0.7); // (nobody waits for paper)
    this.up = 1;
    const c = this.camera;
    this.up = up;
    this.say({ pose: { position: [c.x, c.y, c.z], yaw: ((c.yaw % 360) + 360) % 360, pitch: c.pitch, roll: 0, vfov: c.vfov } });
    void this.settle();
  }
  /** Then it stands, and from now on it is a picture: the copy needs all of the card. */
  private async settle(): Promise<void> {
    const until = performance.now() + 3500;
    while (!this.ended && (this.up < 1 || this.sheet.grow < 1) && performance.now() < until) await new Promise((f) => setTimeout(f, 30));
    if (this.ended) return;
    this.up = 1;
    this.sheet.grow = 1;
    this.sheet.share = 1;
    this.fit();
    this.paint();
    const stands = await createImageBitmap(this.sheet.canvas).catch(() => null);
    this.say({ stands, pace: this.pace });
  }
}
