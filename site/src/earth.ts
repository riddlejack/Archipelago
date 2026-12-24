// The globe of the front page: the Earth as it stands this minute, places people have made better as lights on it, and, closer in,
// a map of every street. The same projection runs all the way down to one square, so choosing a place is one unbroken fall.
import { Atlas } from '../../viewer/src/atlas';
import { Streets, type View } from './map';
import type { Spot } from './places';

const EARTH = 6371000, D = Math.PI / 180;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FONT = 'Franklin, "Helvetica Neue", Arial, sans-serif', INK = '#131313', PAPER = '#f4f4f2', GO = '#087a3c';
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export interface Light extends Spot { by: string[] }
interface Label { name: string; lat: number; lon: number; score: number }

export class Earth extends Atlas {
  onPick: (s: { lat: number; lon: number; light?: Light }) => void = () => {};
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
  private rest: [number, number] = [0, 0];
  private slide: { from: [number, number]; to: [number, number]; t: number; s: number } | null = null;
  private bound = false;
  /** the globe is out of sight */
  asleep = false;

  constructor(into: HTMLElement) {
    super({ atlas: 1, worlds: [] }, () => {}, true);
    into.append(this.root);
    this.cv.setAttribute('aria-label', 'The globe. Drag to turn it, scroll to come closer, click a street to go there. The search does the same from the keyboard.');
    this.streets = new Streets(() => { this.dirty = true; });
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

  /** Places that people have worked on are in color, and the color runs a little way round them. */
  shine(l: Light[]): void {
    this.lights = l;
    this.globe.spots = l.map((q) => [Math.cos(q.lat * D) * Math.cos(q.lon * D), Math.cos(q.lat * D) * Math.sin(q.lon * D), Math.sin(q.lat * D), 0.115]);
    this.dirty = true;
  }
  /** The lamp goes over the globe once, and shows it in color where it is. */
  scan(): void { if (!calm && this.pass < 0) this.pass = 0; }
  write(l: Label[]): void { this.labels = l; this.dirty = true; }

  private settle(): void {
    this.shift = [...this.rest];
  }
  /** Where the whole globe hangs in the window, beside the words. */
  private lay(): void {
    const tall = this.h > this.w * 1.15;
    // on a phone it comes up below the last of the words, however many lines they take
    const said = tall ? Math.max(0, ...[...document.querySelectorAll('.front .say')].map((e) => e.getBoundingClientRect().bottom)) : 0;
    // (where the words end: `.ask` in style.css. The globe makes room for them, and rather runs off the page on its other side)
    const words = clamp(this.w * 0.034, 18, 56) + Math.min(520, this.w * 0.4);
    this.rest = tall ? [this.w * 0.12, said ? said + 12 + this.whole - this.h / 2 : this.h * 0.25] : [Math.max(this.w * 0.2, words + 26 + this.whole - this.w / 2), this.h * 0.285];
    if (!this.flight && !this.mark && !this.bound) { this.R = this.whole; this.settle(); }
    this.dirty = true;
  }
  private get whole(): number { return this.h > this.w * 1.15 ? Math.min(this.w * 0.74, this.h * 0.36) : Math.min(this.h * 0.52, this.w * 0.32); }
  protected override size(): void { super.size(); if (this.rest) this.lay(); }

  private live(dt: number, now: number): void {
    if (this.slide) {
      const s = this.slide;
      s.t = Math.min(1, s.t + dt / s.s);
      const k = s.t < 0.5 ? 4 * s.t ** 3 : 1 - (-2 * s.t + 2) ** 3 / 2;
      this.shift = [s.from[0] + (s.to[0] - s.from[0]) * k, s.from[1] + (s.to[1] - s.from[1]) * k];
      this.dirty = true;
      if (s.t >= 1) this.slide = null;
    }
    // it turns in steps, as if copied anew each time
    if (this.drift && !calm && !this.flight && !this.mark && this.R < this.whole * 1.3 && now - this.held > 2500) { this.idle += dt; if (this.idle > 0.16) { this.lon += this.idle * 2; this.idle = 0; this.dirty = true; } }
    if (this.mark && !calm && now - this.mark.since < 600) this.dirty = true;
    if (this.pass >= 0) {
      this.pass += dt / 1.5;
      const r = this.cv.width / this.w, x = this.w / 2 + this.shift[0] + this.R * 1.25 * (this.pass * 2 - 1);
      this.globe.lamp = this.pass < 1 ? [x * r, this.R * 0.13 * r] : [0, 0];
      if (this.pass >= 1) this.pass = -1;
      this.dirty = true;
    }
  }
  private glide(to: [number, number], s: number): void { this.slide = { from: [...this.shift], to, t: 0, s: calm ? 0.01 : s }; }

  /** The scale at which the window's shorter side is so many metres. */
  span(m: number): number { return this.scale(m); }
  /** pixels a metre */
  get px(): number { return this.R / EARTH; }
  get view(): View { return { lat: this.lat, lon: this.lon, px: this.px, w: this.w, h: this.h }; }

  /** Turn to a place without leaving the whole Earth: what is under the finger in the list of the search. */
  look(p: { lat: number; lon: number } | null): void {
    this.mark = p ? { ...p, since: performance.now() } : null;
    this.dirty = true;
    if (!p) { this.held = performance.now(); if (this.R > this.whole * 1.2) void this.up(); return; }
    void this.fly(clamp(p.lat, -62, 66), p.lon, Math.max(this.whole, Math.min(this.R, this.whole * 1.12)), 1.1);
  }

  /** Fall to a place, until the window's shorter side is so many metres. */
  async down(p: { lat: number; lon: number }, metres: number): Promise<void> {
    this.mark = { ...p, since: performance.now() };
    this.bound = true;
    const R = this.scale(metres);
    this.streets?.want({ lat: p.lat, lon: p.lon, px: R / EARTH, w: this.w, h: this.h });
    // and the town round it, for the way down
    this.streets?.want({ lat: p.lat, lon: p.lon, px: 0.05, w: 700, h: 500 });
    const s = clamp(2.2 + Math.log(R / this.R) * 0.26, 1.2, 5.2);
    this.glide([0, 0], s * 0.55);
    await this.fly(p.lat, p.lon, R, s);
  }
  /** Stand over a place at once. */
  cut(p: { lat: number; lon: number }, metres: number): void {
    this.mark = { ...p, since: performance.now() };
    this.bound = true;
    this.flight = null; this.slide = null;
    this.shift = [0, 0];
    this.lat = p.lat; this.lon = p.lon; this.R = this.scale(metres);
    this.dirty = true;
  }
  /** Back out to the whole Earth. */
  async up(): Promise<void> {
    this.mark = null;
    this.bound = false;
    const s = clamp(1.4 + Math.log(Math.max(1, this.R / this.whole)) * 0.2, 1.2, 4);
    this.glide(this.rest, s);
    await this.fly(clamp(this.lat, -40, 45), this.lon, this.whole, s);
    this.held = performance.now();
  }
  unmark(): void { this.mark = null; this.dirty = true; }
  get lost(): boolean { return !!this.streets?.lost; }

  protected override hands(): void {
    super.hands();
    let down: { x: number; y: number; t: number; moved: boolean } | null = null, soon = 0;
    const c = this.root;
    c.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false }; this.held = performance.now(); this.onTouch(); });
    c.addEventListener('pointermove', (e) => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) { down.moved = true; this.held = performance.now(); }
      this.pointer = e.pointerType === 'mouse' && !down ? [e.clientX, e.clientY] : null;
      const n = this.pointer ? this.under(...this.pointer) : null;
      if (n !== this.near) { this.near = n; this.dirty = true; }
      c.style.cursor = this.near || (this.close && this.pointer) ? 'pointer' : '';
      if (this.close) this.dirty = true;
    });
    c.addEventListener('pointerleave', () => { this.pointer = null; this.near = null; this.dirty = true; });
    c.addEventListener('wheel', () => { this.held = performance.now(); this.onTouch(); }, { passive: true });
    c.addEventListener('pointerup', (e) => {
      const d = down;
      down = null;
      if (!d || d.moved || performance.now() - d.t > 500 || e.button) return;
      clearTimeout(soon);
      soon = window.setTimeout(() => this.tap(e.clientX, e.clientY), 230);
    });
    c.addEventListener('dblclick', () => clearTimeout(soon));
  }
  /** near enough that a click means one spot */
  private get close(): boolean { return this.px > 0.018 && !this.bound; }

  private tap(x: number, y: number): void {
    if (this.bound) return;
    const l = this.under(x, y), at = this.place(x, y);
    if (l) return this.onPick({ lat: l.lat, lon: l.lon, light: l });
    if (!at) return;
    if (this.close) return this.onPick(at);
    this.glide([0, 0], 1.2);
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
    if (px > 0.0003) { g.globalAlpha = clamp((Math.log(px) + 8.1) / 1.6, 0, 1); g.fillStyle = PAPER; g.fillRect(0, 0, this.w, this.h); g.globalAlpha = 1; }
    document.body.toggleAttribute('data-map', px > 0.0012); // (whose map it is, said while it is seen)
    if (px > 0.0012) {
      if (!this.flight) this.streets.want(v);
      if (this.streets.draw(g, r, v, (a, b) => this.project(a, b), calm)) this.dirty = true;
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
    const all = clamp((Math.log(px) + 8.8) * 1.2, 0, 1), taken: number[][] = [], tall = this.h > this.w * 1.15, words = tall ? [this.w, 140] : [this.w * 0.05 + 540, this.h * 0.15 + 145]; // (where the search stands)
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
    const [x, y] = this.project(n.lat, n.lon), who = n.by.length ? `made better by ${n.by.slice(0, 2).join(' and ')}${n.by.length > 2 ? ` and ${n.by.length - 2} more` : ''}` : 'built in full';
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
    g.fillStyle = GO; g.fillRect(x + 24, y - 14, g.measureText('Copy this spot').width + 20, 28); g.fillStyle = '#fff'; g.fillText('Copy this spot', x + 34, y + 1);
  }
}
