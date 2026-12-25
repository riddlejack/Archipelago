// WHILE A ROUGH COPY IS MADE: some four seconds after the click its houses and hills are known, long before their walls and trees are. So the plan of the
// streets that lies on the glass folds up into a paper model, which can be turned by hand meanwhile. When the copy is there it stands behind the glass, seen
// from the very same spot, and the lamp turns the paper into the place.
import type { Paper } from '../../viewer/src/draft/paper';
import type { Pose } from '../../viewer/src/load';
import { calm, el, fingers, wait } from './dom';
import { Sheet } from './reveal/sheet';
import type { Camera } from './reveal/view';

const D = Math.PI / 180, FLAT = 30, LENS = 46, TILT = 27;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t, ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
interface Land { half: number; cell: number; n: number; h: Float32Array }

export class Rise {
  readonly root = el('div', { class: 'rise', 'aria-hidden': 'true' });
  private sheet: Sheet | null = null;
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
  private held = false;
  private still = false;
  private ended = false;
  private shown!: (ok: boolean) => void;
  /** true once the paper covers what is under it; false if it never will */
  readonly there = new Promise<boolean>((f) => { this.shown = f; });

  /** `metres`: so much ground the plan shows across the shorter side of the window, with its middle in the middle. */
  constructor(private readonly metres: number, signal: AbortSignal) {
    signal.addEventListener('abort', () => this.end(), { once: true });
    addEventListener('resize', this.fit);
    this.hands();
    try { this.sheet = new Sheet(); this.sheet.sun = true; this.sheet.warm(); this.root.append(this.sheet.canvas); this.fit(); } catch { this.sheet = null; } // (no card for it: the plan stays)
  }

  /** One more piece of the model (viewer/src/draft/paper.ts). */
  add(p: Paper): void {
    if (this.ended || this.still) return;
    if (!this.sheet) { this.end(); return; }
    if (p.ground && !this.lands.length) { this.lands = p.ground.lands.slice(0, 2); this.foot = this.ground(0, 0); }
    if (p.houses && this.begun && !calm) this.sheet.grow = 0; // (late as they are, they rise all the same)
    this.sheet.add(p);
    if (!this.begun && this.lands.length) { if (p.houses) this.begin(); else setTimeout(() => this.begin(), 1500); } // (the houses come a moment after the ground)
    this.ask();
  }
  private begin(): void {
    if (this.begun || this.ended || !this.sheet) return;
    this.begun = performance.now();
    [this.yaw, this.tilt] = this.side();
    this.sheet.grow = calm ? 1 : 0;
    this.up = calm ? 1 : 0;
    this.paint();
    this.root.setAttribute('data-on', '');
    void wait(calm ? 30 : 320).then(() => this.shown(!this.ended));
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
    const w = innerWidth, h = innerHeight, high = (this.metres * h) / Math.min(w, h) / 2 / Math.tan((FLAT / 2) * D);
    const t = ease(up), pitch = mix(90, tilt, t), y = yaw * t, lens = mix(FLAT, LENS, t), R = mix(high, Math.min(high, 0.62 * high * (Math.tan((FLAT / 2) * D) / Math.tan((LENS / 2) * D)) * 1.5), t) * mix(1, far, t);
    const back = Math.cos(pitch * D) * R;
    return { x: -Math.sin(y * D) * back, z: Math.cos(y * D) * back, y: this.foot + Math.sin(pitch * D) * R, yaw: y, pitch: -pitch, roll: 0, vfov: lens };
  }
  private get camera(): Camera {
    const c = this.at(this.yaw, this.tilt, this.far, this.up);
    c.y = Math.max(c.y, this.ground(c.x, c.z) + 12);
    return c;
  }

  // -------------------------------------------------------------- by hand

  private hands(): void {
    const on = new Map<number, [number, number]>(), { root } = this;
    root.addEventListener('pointerdown', (e) => { on.set(e.pointerId, [e.clientX, e.clientY]); try { root.setPointerCapture(e.pointerId); } catch { /* gone already */ } this.held = true; });
    root.addEventListener('pointermove', (e) => {
      const p = on.get(e.pointerId);
      if (!p || this.still) return;
      const was = [...on.values()], gap = was.length > 1 ? Math.hypot(was[0][0] - was[1][0], was[0][1] - was[1][1]) : 0;
      on.set(e.pointerId, [e.clientX, e.clientY]);
      if (on.size > 1) { const v = [...on.values()], d = Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]); if (gap > 10 && d > 10) this.nearer(d / gap); return; }
      this.turn((e.clientX - p[0]) * 0.22, (e.clientY - p[1]) * 0.16);
    });
    const off = (e: PointerEvent): void => { on.delete(e.pointerId); };
    root.addEventListener('pointerup', off);
    root.addEventListener('pointercancel', off);
    root.addEventListener('wheel', (e) => { e.preventDefault(); if (this.still) return; this.held = true; if (e.ctrlKey || !fingers(e)) this.nearer(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))); else this.turn(-e.deltaX * 0.15, -e.deltaY * 0.1); }, { passive: false });
  }
  private turn(yaw: number, tilt: number): void { this.yaw += yaw; this.tilt = Math.max(9, Math.min(85, this.tilt + tilt)); this.ask(); }
  private nearer(by: number): void { this.far = Math.max(0.25, Math.min(3, this.far / by)); this.ask(); }

  // -------------------------------------------------------------- drawing

  private readonly fit = (): void => { this.sheet?.size(innerWidth, innerHeight); this.ask(); };
  private asked = 0;
  private ask(): void { if (!this.asked && this.begun && !this.ended) this.asked = requestAnimationFrame(this.step); }
  private readonly step = (now: number): void => {
    this.asked = 0;
    if (this.ended || !this.sheet) return;
    const gap = this.last ? now - this.last : 16, dt = Math.min(gap, 50) / 1000;
    this.last = now;
    // a card that can't keep up is spared the rest of the way: one last picture, and then only what a hand asks for
    this.slow = gap > 90 ? this.slow + 1 : Math.max(0, this.slow - 0.25);
    if (gap > 34 && gap < 400) this.late++;
    if (this.late > 5 && this.sheet.share > 0.3) { this.late = 0; this.sheet.share *= 0.6; this.fit(); }
    if (this.slow > 6 && this.up < 1) { this.up = 1; this.sheet.grow = 1; }
    if (now - this.begun > 300) { const quick = this.still ? 3 : 1; this.up = Math.min(1, this.up + (dt * quick) / 2.6); this.sheet.grow = Math.min(1, this.sheet.grow + (dt * quick) / 3.2); }
    if (this.up >= 1 && !this.stood) { this.stood = true; this.late = 0; this.sheet.share = 1; this.sheet.size(innerWidth, innerHeight); } // (the shadows stay from now on, so there is more to spare)
    const drifts = !this.held && !this.still && !calm && this.slow <= 6;
    if (this.up >= 1 && drifts) this.yaw += dt * 1.6;
    this.paint();
    if (this.up < 1 || this.sheet.grow < 1 || drifts) this.ask();
    else { this.last = 0; if (this.sheet.share < 1) { this.sheet.share = 1; this.sheet.size(innerWidth, innerHeight); this.paint(); } } // (at rest it is sharp)
  };
  private paint(): void {
    const w = innerWidth, h = innerHeight;
    if (this.sheet?.there) this.sheet.draw({ camera: this.camera, rect: { x: 0, y: 0, w, h }, split: 0, photo: 0, over: 0, paper: 1, lamp: 0, ring: null });
  }

  /** From now on it is a picture, and the card has its memory back: the copy needs all of it. */
  private leave(): void {
    const { canvas } = this.sheet!, still = el('canvas', { width: String(canvas.width), height: String(canvas.height) });
    still.getContext('2d')?.drawImage(canvas, 0, 0);
    canvas.after(still);
    this.sheet!.quit();
    this.sheet = null;
  }
  /** No hand turns it from now on, and it says from where it will be seen: the copy is put up behind it for just that view, while it still folds up, quicker now (`stands`). Null where there is no paper. */
  hold(): Pose | null {
    if (this.lands.length) this.begin(); // (it was there all at once)
    if (!this.begun || this.ended) return null;
    const { up } = this;
    this.still = true;
    this.root.setAttribute('data-still', '');
    this.up = 1;
    const c = this.camera;
    this.up = up;
    void this.settle();
    return { position: [c.x, c.y, c.z], yaw: ((c.yaw % 360) + 360) % 360, pitch: c.pitch, roll: 0, vfov: c.vfov };
  }
  private async settle(): Promise<void> {
    const until = performance.now() + 3500;
    while (!this.ended && (this.up < 1 || this.sheet!.grow < 1) && performance.now() < until) await wait(30);
    if (!this.ended) {
      this.up = 1;
      this.sheet!.grow = 1;
      this.sheet!.share = 1;
      this.fit();
      this.paint();
      this.leave();
    }
    this.stood_();
  }
  private stood_!: () => void;
  /** once it stands, after `hold` */
  readonly stands = new Promise<void>((f) => { this.stood_ = f; });

  end(): void {
    if (this.ended) return;
    this.ended = true;
    this.shown(false);
    cancelAnimationFrame(this.asked);
    removeEventListener('resize', this.fit);
    this.sheet?.quit();
    this.sheet = null;
    this.lands = [];
    this.root.remove();
  }
}
