// The globe of the front page: the Earth in toner, with a small spot of color round each place that is finished, and, closer in,
// a map of every street. The same projection runs all the way down to one square, so choosing a place is one unbroken fall.
import { Atlas } from '../../viewer/src/atlas';
import { fingers } from './dom';
import { Streets, type View } from './map';
import type { Spot } from './places';

const EARTH = 6371000, D = Math.PI / 180;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FONT = 'Franklin, "Helvetica Neue", Arial, sans-serif', INK = '#131313', PAPER = '#f4f4f2', GO = '#087a3c';
/** how far the color goes round a finished place, pixels */
const SPOT = 17;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export interface Light extends Spot { by: string[] }
interface Label { name: string; lat: number; lon: number; score: number }

export class Earth extends Atlas {
  onPick: (s: { lat: number; lon: number; light?: Light }) => void = () => {};
  /** told of the spot a mouse has come to rest on where a click would open it, and once more, `sure`, when it was clicked; null when it goes on */
  onAim: (s: { lat: number; lon: number; light?: Light } | null, sure?: boolean) => void = () => {};
  /** somebody took hold of the globe */
  onTouch: () => void = () => {};
  private lights: Light[] = [];
  private labels: Label[] = [];
  private streets?: Streets;
  private drift = true;
  private held = 0;
  private idle = 0;
  private pass = -1;
  /** what is being gone to, or looked at from the search: marked on the ground */
  private mark: { lat: number; lon: number; since: number } | null = null;
  private pointer: [number, number] | null = null;
  private near: Light | null = null;
  /** told when the whole Earth has been left, or is back */
  onNear: (near: boolean) => void = () => {};
  /** told where the whole globe hangs, for what lies under it */
  onHang: (x: number, y: number, R: number) => void = () => {};
  private rest: [number, number] = [0, 0];
  private isNear = false;
  private hung = '';
  private grip = false;
  /** seconds a frame takes while something moves, and the share of its points the picture of the Earth has then */
  private pace = 0.016;
  private fine = 1;
  private stirred = 0;
  private late = 0;
  private bound = false;
  private bare = false;
  /** how much of the picture of the Earth is gone under paper */
  private wash = 0;
  private washed = 0;
  /** the map was last drawn for something that moved */
  private coarse = false;
  /** a spot is being chosen by moving the map under a mark in the middle of the window: a tap brings what was tapped there */
  private pinned = false;
  /** nothing of it is seen, or nothing of it need move */
  asleep = false;

  constructor(into: HTMLElement) {
    super({ atlas: 1, worlds: [] }, () => {}, true);
    into.append(this.root);
    this.cv.setAttribute('aria-label', 'The globe. Drag to turn it, scroll to come closer, click a street to go there. The search does the same from the keyboard.');
    // (on the way to a place, what comes in one after another is drawn together)
    this.streets = new Streets(() => { if (!this.bound) this.dirty = true; else this.late ||= window.setTimeout(() => { this.late = 0; this.dirty = true; }, 350); }, () => { this.dirty = true; });
    this.lat = 24;
    // the visitor's own side of the Earth, as near as the clock says
    this.lon = -new Date().getTimezoneOffset() / 4;
    this.settle();
    this.lay();
    let last = performance.now();
    const turn = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!this.asleep) this.live(dt, now);
      requestAnimationFrame(turn);
    };
    requestAnimationFrame(turn);
    // the clock goes on, and the edge of the night with it
    setInterval(() => { if (!this.asleep) this.dirty = true; }, 30000);
  }

  /** The finished places, each in a small spot of color that keeps its size on the page: it says where they are, and nothing of the country round them. */
  shine(l: Light[]): void {
    this.lights = l;
    this.dirty = true;
  }
  /** The lamp goes over the globe once, and shows it in color where it is. */
  scan(): void { if (!calm && this.pass < 0) this.pass = 0; }
  write(l: Label[]): void { this.labels = l; this.dirty = true; }

  /** The whole Earth hangs beside the words; the closer one comes, the more it is in the middle. */
  private settle(): void {
    const k = clamp(Math.log(this.R / this.whole) / 1.1, 0, 1), left = 1 - k * k * (3 - 2 * k);
    this.shift = [this.rest[0] * left, this.rest[1] * left];
  }
  /** Where the whole globe hangs in the window, beside the words. */
  private lay(): void {
    const tall = this.h > this.w * 1.15;
    // on a phone it comes up below the last of the words, however many lines they take
    const said = tall ? Math.max(0, ...[...document.querySelectorAll('.front .say, .lying, .front .finder')].map((e) => e.getBoundingClientRect().bottom)) : 0;
    // (where the words end: `.ask` in style.css. The globe makes room for them, and rather runs off the page on its other side)
    const words = clamp(this.w * 0.034, 18, 56) + Math.min(520, this.w * 0.4);
    this.rest = tall ? [this.w * 0.12, said ? said + 12 + this.whole - this.h / 2 : this.h * 0.25] : [Math.max(this.w * 0.2, words + 26 + this.whole - this.w / 2), this.h * 0.32]; // (its top just under the name's line)
    if (!this.flight && !this.bound && !this.isNear) this.R = this.whole;
    this.settle();
    this.dirty = true;
  }
  private get whole(): number { return this.h > this.w * 1.15 ? Math.min(this.w * 0.74, this.h * 0.36) : Math.min(this.h * 0.52, this.w * 0.32); }
  protected override size(): void { super.size(); this.fine = 1; if (this.rest) this.lay(); }

  private live(dt: number, now: number): void {
    this.roll(dt);
    if (this.coarse && !this.busy) this.dirty = true;
    // it turns in steps, as if copied anew each time
    if (this.drift && !calm && !this.flight && !this.mark && this.R < this.whole * 1.3 && now - this.held > 2500 && this.pace < 0.034) { this.idle += dt; if (this.idle > 0.16) { this.lon += this.idle * 2; this.idle = 0; this.dirty = true; } }
    if (this.mark && !calm && now - this.mark.since < 600) this.dirty = true;
    // left lying with a pole in front, it rolls back upright, once the whole of it is seen again
    if (!this.bound && !this.flight && !this.grip && this.R < this.whole * 1.05 && Math.abs(this.lat) > 50 && now - this.held > 600) { this.lat += (Math.sign(this.lat) * 49.9 - this.lat) * (1 - Math.exp(-dt * 3)); this.dirty = true; }
    if (this.pass >= 0) {
      this.pass += dt / 1.5;
      const r = this.cv.width / this.w, x = this.w / 2 + this.shift[0] + this.R * 1.25 * (this.pass * 2 - 1);
      this.globe.lamp = this.pass < 1 ? [x * r, this.R * 0.13 * r] : [0, 0];
      if (this.pass >= 1) this.pass = -1;
      this.dirty = true;
    }
  }

  /** What moves is drawn in fewer points where the computer can't keep up, and once more in all of them when it has come to rest. */
  protected override step(dt: number): void {
    if (this.asleep) return;
    if (this.globe) {
      const now = performance.now();
      if (this.flight || this.grip || Math.abs(this.spin) > 1e-4 || now - this.stirred < 220) { this.pace += (Math.min(dt, 0.1) - this.pace) * 0.12; if (this.pace > 0.024 && this.fine > 0.5) this.sharp(this.fine - 0.25); } else if (this.fine < 1) { this.sharp(1); this.pace = 0.02; }
    }
    super.step(dt);
  }
  private sharp(k: number): void { this.fine = k; this.globe.size(Math.round(this.cv.width * k), Math.round(this.cv.height * k)); this.dirty = true; }

  protected override draw(): void {
    this.settle();
    const near = this.R > this.whole * 1.04, hang = `${this.shift.map(Math.round)} ${Math.round(this.R)} ${this.w} ${this.h}`;
    if (!near && hang !== this.hung) { this.hung = hang; this.onHang(this.w / 2 + this.shift[0], this.h / 2 + this.shift[1], this.R); }
    if (near !== this.isNear) { this.isNear = near; this.onNear(near); }
    const s0 = Math.sin(this.lat * D), c0 = Math.cos(this.lat * D);
    this.globe.spots = this.lights.flatMap((l): [number, number, number, number][] => {
      const s = Math.sin(l.lat * D), c = Math.cos(l.lat * D), a = (l.lon - this.lon) * D, z = s0 * s + c0 * c * Math.cos(a);
      return z > 0.02 ? [[c * Math.sin(a), c0 * s - s0 * c * Math.cos(a), z, SPOT]] : [];
    });
    super.draw();
  }
  protected override get covered(): boolean { return this.px > 0.02 || this.px > 0.0016 && (this.wash > 0.985 || this.bound); }

  /** Closer or farther by so many times, about the middle. */
  nearer(by: number): void { this.held = performance.now(); const [lat, lon, z] = this.flight?.b ?? [this.lat, this.lon, Math.log(this.R)]; void this.fly(lat, lon, clamp(Math.exp(z) * by, this.whole, this.scale(300)), 0.35); }
  protected override zoom(by: number, x: number, y: number): void {
    const now = performance.now(), was = this.aimed;
    // the spot that somebody points at stays the same all the way down, though the globe moves over from beside the words meanwhile
    const p = was && now - was.t < 1500 && Math.hypot(x - was.x, y - was.y) < 4 ? was.p : by > 1 && this.near ? { lat: this.near.lat, lon: this.near.lon } : this.place(x, y); // (a finished place that is pointed at is meant exactly: from the whole Earth one point is fifteen kilometers)
    this.aimed = { p, x, y, t: now };
    this.R = clamp(this.R * by, this.whole, this.scale(300));
    this.settle();
    if (p) this.hold(p, x, y);
    this.stirred = now;
    this.dirty = true;
  }
  private aimed: { p: { lat: number; lon: number } | null; x: number; y: number; t: number } | null = null;
  /** Turn it so that a spot of the Earth lies under a spot of the window. Solved, not stepped towards: with small steps a town that somebody pointed at was 160 km away by the time its streets showed. */
  private hold(p: { lat: number; lon: number }, x: number, y: number): void {
    const a = (x - this.w / 2 - this.shift[0]) / this.R, b = (y - this.h / 2 - this.shift[1]) / this.R, s = Math.sin(p.lat * D), c = Math.cos(p.lat * D);
    if (Math.abs(a) >= c) return; // (so near a pole no turn brings it there)
    const o = Math.asin(a / c), t = c * Math.cos(o), r = Math.hypot(s, t);
    if (Math.abs(b) >= r) return;
    this.lat = clamp((Math.atan2(s, t) + Math.asin(b / r)) / D, -88, 88);
    this.lon = p.lon - o / D;
  }
  /** What is left of the wheel's last notches, as the logarithm of a scale: a mouse's wheel comes in jumps, the Earth comes closer in one go. */
  private pull = { left: 0, x: 0, y: 0 };
  private roll(dt: number): void {
    if (this.bound || this.flight) { this.pull.left = 0; this.aimed = null; } // (somebody is off to a place)
    const { left, x, y } = this.pull;
    if (!left) return;
    const go = Math.abs(left) < 0.004 || calm ? left : left * (1 - Math.exp(-dt * 13));
    this.pull.left -= go;
    this.zoom(Math.exp(go), x, y);
    this.held = this.stirred;
  }
  /** The wheel, a pinch and two fingers up and down come closer or go farther, as on every map of the web; two fingers sideways turn it. */
  protected override wheel(e: WheelEvent): void {
    if (this.bound) return;
    this.held = this.stirred = performance.now();
    const mine = fingers(e);
    if (e.ctrlKey) return this.zoom(Math.exp(-clamp(e.deltaY, -60, 60) * (mine ? 0.011 : 0.0032)), e.clientX, e.clientY);
    if (!mine) {
      // (a Mac sends a slow notch as 4, Windows every one as 100)
      const by = clamp(e.deltaY * (e.deltaMode ? 16 : 1), -240, 240), least = by && Math.sign(by) * Math.max(Math.abs(by), 45);
      this.pull = { left: clamp(this.pull.left - least * 0.0032, -2.4, 2.4), x: e.clientX, y: e.clientY };
      return;
    }
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.2) return this.zoom(Math.exp(-clamp(e.deltaY, -80, 80) * 0.005), e.clientX, e.clientY);
    this.aimed = null;
    this.lon += e.deltaX / this.R / D / Math.max(0.2, Math.cos(this.lat * D));
    this.dirty = true;
  }

  /** The scale at which the window's shorter side is so many metres. */
  span(m: number): number { return this.scale(m); }
  /** pixels a metre */
  get px(): number { return this.R / EARTH; }
  get view(): View { return { lat: this.lat, lon: this.lon, px: this.px, w: this.w, h: this.h, sx: this.shift[0], sy: this.shift[1] }; }
  /** Nobody has a hand on it. */
  get quiet(): boolean { return !this.busy && performance.now() - this.held > 500; }
  /** Something of it moves just now. */
  private get busy(): boolean { return !!this.flight || this.grip || !!this.pull.left || Math.abs(this.spin) > 1e-4 || performance.now() - this.stirred < 220; }

  /** Turn to a place without leaving the whole Earth: what is under the finger in the list of the search. */
  look(p: { lat: number; lon: number } | null): void {
    this.mark = p ? { ...p, since: performance.now() } : null;
    this.dirty = true;
    if (!p) { this.held = performance.now(); if (this.R > this.whole * 1.2) void this.up(); return; }
    void this.fly(clamp(p.lat, -62, 66), p.lon, this.whole, 1.1);
  }

  /** TO A PLACE. The page is about to be busy with it, so nothing is drawn for the way there: a picture of the Earth as it is now is blown up over the spot and fades, both of
   *  which the browser does by itself, and under it lies the plan of the streets, drawn as its parts come in and otherwise left alone (none where a picture will lie there). */
  async down(p: { lat: number; lon: number }, metres: number, plan = true): Promise<void> {
    const ghost = document.createElement('canvas'), [x, y, z] = this.project(p.lat, p.lon), seen = z > 0.1 && !this.bound;
    if (!calm && !this.bound) {
      ghost.width = Math.min(1600, this.cv.width); ghost.height = Math.round((ghost.width * this.h) / this.w);
      const g = ghost.getContext('2d')!;
      if (!this.covered) g.drawImage(this.globe.cv, 0, 0, ghost.width, ghost.height);
      g.drawImage(this.cv, 0, 0, ghost.width, ghost.height);
      ghost.className = 'ghost';
      ghost.style.transformOrigin = seen ? `${x}px ${y}px` : '50% 50%';
      this.root.after(ghost);
    }
    const from = this.R;
    this.flight?.done();
    this.spin = 0;
    this.mark = { ...p, since: 0 };
    this.bound = true;
    this.flight = null;
    this.lat = p.lat; this.lon = p.lon; this.R = this.scale(metres);
    this.bare = !plan;
    if (plan) this.streets?.want(this.view);
    this.dirty = true;
    if (!ghost.className) return;
    const far = clamp((this.R / from) ** 0.25, 1.5, 9);
    await ghost.animate([{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.35 }, { transform: `scale(${seen ? far : 1.6})`, opacity: 0 }], { duration: 1100, easing: 'cubic-bezier(.5,0,.6,1)', fill: 'forwards' }).finished.catch(() => undefined);
    ghost.remove();
  }
  /** Stand over a place at once. */
  cut(p: { lat: number; lon: number }, metres: number): void {
    this.mark = { ...p, since: performance.now() };
    this.bound = true;
    this.bare = false;
    this.flight = null;
    this.lat = p.lat; this.lon = p.lon; this.R = this.scale(metres);
    this.dirty = true;
  }
  /** Whether it can be reached by keyboard: not while something lies over it. */
  set offstage(on: boolean) { this.cv.inert = on; }
  /** Let go of the plan of a place that is being gone to, for as long as somebody moves it under what is drawn over its middle; `view` is where they are. */
  pin(on: boolean): void {
    this.pinned = on;
    this.cv.inert = !on;
    this.bound = !on;
    this.pointer = null;
    this.mark = on ? null : { lat: this.lat, lon: this.lon, since: 0 };
    this.dirty = true;
  }
  /** While the plan is let go: its middle glides there. */
  glide(p: { lat: number; lon: number }): void { if (this.pinned) void this.fly(p.lat, p.lon, this.R, 1.6); }
  /** Back out to the whole Earth. */
  async up(): Promise<void> {
    this.mark = null;
    this.bound = this.bare = this.pinned = false;
    const s = clamp(1.4 + Math.log(Math.max(1, this.R / this.whole)) * 0.2, 1.2, 4);
    await this.fly(clamp(this.lat, -40, 45), this.lon, this.whole, s);
    this.held = performance.now();
  }
  get lost(): boolean { return !!this.streets?.lost; }
  /** Where to stand for a name that lies in the water; null where it can stay. */
  shore(at: { lat: number; lon: number }): Promise<{ lat: number; lon: number } | null> { return this.streets?.shore(at) ?? Promise.resolve(null); }

  protected override hands(): void {
    super.hands();
    let down: { x: number; y: number; t: number; moved: boolean } | null = null, soon = 0, still = 0, told = false;
    const aim = (x: number, y: number, sure: boolean): void => {
      if (this.bound || this.pinned) return;
      const l = this.under(x, y), at = l ?? (this.close ? this.again(x, y) ?? this.place(x, y) : null);
      if (!at) return;
      told = true;
      this.eyed = { x, y, at: { lat: at.lat, lon: at.lon }, from: this.view };
      this.onAim({ lat: at.lat, lon: at.lon, ...(l ? { light: l } : {}) }, sure);
    }, rests = (): void => {
      clearTimeout(still);
      if (told && !down) { told = false; this.onAim(null); }
      if (this.pointer) still = window.setTimeout(() => { if (this.busy) rests(); else if (this.pointer) aim(...this.pointer, false); }, 250);
    };
    const c = this.root;
    // (Safari tells of a pinch in its own way)
    let was = 1;
    c.addEventListener('gesturestart', (e) => { e.preventDefault(); was = 1; });
    c.addEventListener('gesturechange', (e) => { e.preventDefault(); const g = e as unknown as { scale: number; clientX: number; clientY: number }; if (!this.bound) this.zoom(g.scale / was, g.clientX, g.clientY); was = g.scale; });
    for (const k of ['pointerup', 'pointercancel'] as const) c.addEventListener(k, () => { this.grip = false; });
    c.addEventListener('pointerdown', (e) => { this.grip = true; this.pull.left = 0; this.aimed = null; down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false }; this.held = performance.now(); this.onTouch(); });
    c.addEventListener('pointermove', (e) => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) { down.moved = true; this.held = performance.now(); }
      this.pointer = e.pointerType === 'mouse' && !down ? [e.clientX, e.clientY] : null;
      rests();
      if (this.pointer && Math.hypot(e.clientX - this.w / 2 - this.shift[0], e.clientY - this.h / 2 - this.shift[1]) < this.R) this.held = performance.now(); // (it waits for somebody who takes aim)
      const n = this.pointer ? this.under(...this.pointer) : null;
      if (n !== this.near) { this.near = n; this.dirty = true; }
      c.style.cursor = this.near || (this.close && this.pointer) ? 'pointer' : '';
      if (this.close) this.dirty = true;
    });
    c.addEventListener('pointerleave', () => { clearTimeout(still); this.pointer = null; this.near = null; this.dirty = true; });
    c.addEventListener('wheel', () => { this.held = performance.now(); this.onTouch(); rests(); }, { passive: true });
    c.addEventListener('pointerup', (e) => {
      const d = down;
      down = null;
      if (!d || d.moved || performance.now() - d.t > 500 || e.button) return;
      clearTimeout(soon); clearTimeout(still);
      aim(e.clientX, e.clientY, true); // (while it is waited whether a second click makes it a wish to come nearer)
      soon = window.setTimeout(() => this.tap(e.clientX, e.clientY), 230);
    });
    this.cv.addEventListener('keydown', (e) => {
      const turn = ({ ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [1, 0], ArrowDown: [-1, 0] } as Record<string, number[]>)[e.key];
      if (this.bound || e.metaKey || e.ctrlKey || e.altKey) return;
      if (turn) { e.preventDefault(); this.stop(); this.pull.left = 0; this.aimed = null; this.held = performance.now(); const far = (60 / this.R) / D; this.lat = clamp(this.lat + turn[0] * far, -88, 88); this.lon += (turn[1] * far) / Math.max(0.2, Math.cos(this.lat * D)); this.dirty = true; }
      else if (e.key === '+' || e.key === '=') this.nearer(1.8);
      else if (e.key === '-') this.nearer(1 / 1.8);
    });
    c.addEventListener('dblclick', () => clearTimeout(soon));
  }
  /** near enough that a click means one spot */
  private get close(): boolean { return this.px > 0.018 && !this.bound && !this.pinned; }

  /** the spot last told to `onAim`, where in the window it was, and the view it was seen in */
  private eyed: { x: number; y: number; at: { lat: number; lon: number }; from: Earth['view'] } | null = null;

  /** THE SPOT A HAND RESTED ON IS THE ONE IT CLICKS, though it trembles and the globe has not quite come to rest: within four points of the window and 25 meters, or a point and a half or four
   *  meters where that is more. A copy of it is being made by then, and one of the ground a meter beside it would have to begin anew. */
  private again(x: number, y: number): { lat: number; lon: number } | null {
    if (!this.eyed) return null;
    const { at } = this.eyed, p = this.project(at.lat, at.lon);
    return p[2] > 0.05 && Math.hypot(p[0] - x, p[1] - y) < Math.max(1.5, 4 * this.px, Math.min(4, 25 * this.px)) ? at : null;
  }

  private tap(x: number, y: number): void {
    if (this.bound) return;
    const l = this.under(x, y), e = this.eyed, v = this.view, same = !!e && Math.abs(e.x - x) < 1.5 && Math.abs(e.y - y) < 1.5 && e.from.lat === v.lat && e.from.lon === v.lon && e.from.px === v.px, at = same ? e.at : this.again(x, y) ?? this.place(x, y);
    if (this.pinned) { if (at) void this.fly(at.lat, at.lon, this.R, 0.4); return; }
    if (l) return this.onPick({ lat: l.lat, lon: l.lon, light: l });
    if (!at) return;
    if (this.close) return this.onPick(at);
    void this.fly(at.lat, at.lon, this.scale(this.px < 0.0009 ? 700000 : 12000), 1.7); // a country, then a town, then a street
  }
  private under(x: number, y: number): Light | null {
    let best: Light | null = null, d = 18;
    for (const l of this.lights) { const p = this.project(l.lat, l.lon), q = Math.hypot(p[0] - x, p[1] - y); if (p[2] > 0.05 && q < d) { d = q; best = l; } }
    return best;
  }
  /** What spot of the Earth lies under a spot of the window. */
  private place(x: number, y: number): { lat: number; lon: number } | null {
    const a = (x - this.w / 2 - this.shift[0]) / this.R, b = -(y - this.h / 2 - this.shift[1]) / this.R, q = Math.hypot(a, b);
    if (q > 1) return null;
    if (q < 1e-12) return { lat: this.lat, lon: this.lon };
    const c = Math.asin(q), s = Math.sin(this.lat * D), k = Math.cos(this.lat * D);
    return { lat: Math.asin(Math.cos(c) * s + b * k) / D, lon: ((this.lon + Math.atan2(a, k * Math.cos(c) - b * s) / D + 540) % 360) - 180 };
  }

  protected override over(): void {
    if (!this.streets) return;
    const { g } = this, r = this.cv.width / this.w, v = this.view, px = v.px;
    // the picture of the Earth is coarse from near by, and makes way for the drawing
    const wash = Math.min(clamp((Math.log(px) + 8.1) / 1.6, 0, 1), px < 0.0012 || px > 0.02 || this.streets.whole || this.bound ? 1 : 0.62), t = performance.now();
    this.wash = px < 0.0012 || this.bound ? wash : wash - (wash - this.wash) * Math.exp(-Math.min(100, t - this.washed) / 120);
    this.washed = t;
    if (Math.abs(this.wash - wash) > 0.01) this.dirty = true;
    if (px > 0.0003) { g.globalAlpha = this.wash; g.fillStyle = PAPER; g.fillRect(0, 0, this.w, this.h); g.globalAlpha = 1; }
    document.body.toggleAttribute('data-map', px > 0.0012 && !this.bare); // (whose map it is, said while it is seen)
    if (px > 0.0012 && !this.bare) {
      if (!this.flight) this.streets.want(Math.abs(this.pull.left) > 0.5 ? { ...v, px: Math.min(v.px * Math.exp(this.pull.left), this.scale(300) / EARTH) } : v); // (while the wheel still pulls: what it is pulling towards)
      const busy = !this.bound && this.busy, f = this.flight, wider = f ? Math.exp(f.a[2] - f.b[2]) : Math.exp(-this.pull.left);
      if (this.streets.draw(g, r, v, calm || this.bound, busy, busy ? clamp(wider, 1, clamp(px / 0.0012, 1, 6)) : 1)) this.dirty = true;
      this.coarse = busy;
      g.setTransform(r, 0, 0, r, 0, 0);
    }
    this.names(px);
    this.shining();
    if (this.mark) this.target(this.mark);
    else if (this.close && this.pointer && !this.near) this.cross(...this.pointer);
  }

  private names(px: number): void {
    const { g } = this;
    if (px < 0.00016 || px > 0.12 || this.bound) return;
    const all = clamp((Math.log(px) + 8.7) * 4, 0, 1), taken: number[][] = [], tall = this.h > this.w * 1.15, words = tall ? [this.w, 140] : [this.w * 0.05 + 540, this.h * 0.15 + 145]; // (where the search stands)
    g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.font = `650 13px ${FONT}`;
    for (const l of this.labels) {
      if (taken.length > 60) break;
      const [x, y, f] = this.project(l.lat, l.lon);
      if (f < 0.1 || x < 0 || y < 0 || x > this.w || y > this.h) continue;
      if (x < words[0] && y < words[1]) continue;
      const w = g.measureText(l.name).width + 12;
      if (taken.some(([a, b, c]) => x < a + c + 14 && a < x + w + 14 && Math.abs(b - y) < 20)) continue;
      taken.push([x, y, w]);
      g.globalAlpha = all * 0.95; g.fillStyle = INK; g.fillRect(x - 2, y - 2, 4, 4);
      g.strokeStyle = PAPER; g.lineWidth = 5; g.strokeText(l.name, x + 8, y); g.fillText(l.name, x + 8, y);
    }
    g.globalAlpha = 1;
  }

  private shining(): void {
    const { g } = this;
    const n = this.near;
    if (!n) return;
    const [x, y] = this.project(n.lat, n.lon), who = `Finished${n.by.length ? `, made by ${n.by.slice(0, 2).join(' and ')}${n.by.length > 2 ? ` and ${n.by.length - 2} more` : ''}` : ''}`;
    g.textBaseline = 'alphabetic';
    g.font = `650 15px ${FONT}`;
    const side = x > this.w - 260 ? -1 : 1;
    const wide = g.measureText(n.name).width;
    g.font = `450 14px ${FONT}`;
    const box = Math.max(wide, g.measureText(who).width) + 24, left = side > 0 ? x + 12 : x - 12 - box;
    g.fillStyle = INK; g.fillRect(left, y - 24, box, 48);
    g.textAlign = 'left'; g.fillStyle = PAPER;
    g.fillText(who, left + 12, y + 15);
    g.font = `650 15px ${FONT}`;
    g.fillText(n.name, left + 12, y - 4);
  }

  private target(m: { lat: number; lon: number; since: number }): void {
    const { g } = this, [x, y, f] = this.project(m.lat, m.lon);
    if (f < 0) return;
    // four corners, as on a page that is lined up to be copied, closing in on it
    const t = calm ? 1 : Math.min(1, (performance.now() - m.since) / 500), r = 13 + 30 * (1 - t) ** 3;
    if (this.bound && this.px > 0.02) return;
    for (const [c, w] of [[PAPER, 6], [GO, 3]] as const) {
      g.strokeStyle = c; g.lineWidth = w; g.beginPath();
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(x + a * r, y + b * (r - 8)); g.lineTo(x + a * r, y + b * r); g.lineTo(x + a * (r - 8), y + b * r); }
      g.stroke();
    }
  }
  private cross(x: number, y: number): void {
    const { g } = this;
    for (const [c, w] of [[PAPER, 6], [GO, 3]] as const) {
      g.strokeStyle = c; g.lineWidth = w; g.beginPath();
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(x + a * 13, y + b * 5); g.lineTo(x + a * 13, y + b * 13); g.lineTo(x + a * 5, y + b * 13); }
      g.stroke();
    }
    g.font = `650 15px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillStyle = GO; g.fillRect(x + 24, y - 14, g.measureText('Make a rough copy here').width + 20, 28); g.fillStyle = '#fff'; g.fillText('Make a rough copy here', x + 34, y + 1);
  }
}
