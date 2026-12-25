// The atlas: every world on one globe, every photo a print hanging over the spot it was taken.
// One orthographic projection runs from the whole Earth down to a street, so there is nothing to switch between; close
// in, the ground is each world's own satellite picture.
import { sun } from './astro';
import { Globe } from './globe';

export interface AtlasPhoto { id: string; thumb: string; title?: string; when?: string; lat: number; lon: number }
export interface AtlasWorld {
  id: string; path: string; title: string; place: string; lat: number; lon: number; photos: AtlasPhoto[];
  /** the world's own pictures of its ground, coarse to fine: half width in metres and centre offset east and south */
  ground: { file: string; half: number; cx: number; cz: number }[];
}
export interface AtlasDoc { atlas: 1; title?: string; worlds: AtlasWorld[] }
export interface Land { k: number; land: number[][]; lakes: number[][]; borders: number[][] }
interface Shape { pts: Float32Array; c: [number, number, number]; r: number }
interface Spot { world: AtlasWorld; photo: AtlasPhoto | null; lat: number; lon: number; el: HTMLButtonElement; n: HTMLElement; x: number; y: number; on: boolean; px: number; py: number }

const D = Math.PI / 180, EARTH = 6371000;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const vec = (lat: number, lon: number): [number, number, number] => [Math.cos(lat * D) * Math.cos(lon * D), Math.cos(lat * D) * Math.sin(lon * D), Math.sin(lat * D)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

export class Atlas {
  lat = 25;
  lon = 0;
  /** Earth's radius on the page, pixels */
  R = 300;
  protected readonly cv = document.createElement('canvas');
  protected readonly g = this.cv.getContext('2d')!;
  protected readonly globe: Globe;
  /** nothing yet, sea, land, lakes and borders where they are drawn and not photographed */
  protected paint = ['#0c0e11', '#0d2238', '#4c5a45', '#0d2238', '#ffffff30'];
  protected readonly root = document.createElement('div');
  private readonly spots: Spot[] = [];
  private land: { land: Shape[]; lakes: Shape[]; borders: Shape[] } | null = null;
  private readonly grounds = new Map<string, HTMLCanvasElement | null>();
  protected w = 1;
  protected h = 1;
  /** how far right of the window's middle, and below it, the point looked at is, pixels */
  shift: [number, number] = [0, 0];
  protected dirty = true;
  protected flight: { t: number; s: number; a: number[]; b: number[]; dip: number; done: () => void } | null = null;
  protected spin = 0;
  private at = -1;
  private readonly trip: Spot[];
  private readonly caption = document.createElement('div');

  /** `own`: whoever asks brings a page of their own round the globe (site/), so no title, no keys and no opening flight. */
  constructor(readonly doc: AtlasDoc, private readonly enter: (w: AtlasWorld, p: AtlasPhoto | null) => void, own = false) {
    this.globe = new Globe(() => { this.dirty = true; }, own);
    if (own) this.paint = ['#f4f4f2', '#b4b4b0', '#f4f4f2', '#b4b4b0', '#0000'];
    this.root.className = 'atlas';
    this.root.append(this.globe.cv, this.cv);
    this.cv.tabIndex = 0;
    this.cv.setAttribute('aria-label', 'A globe with your photos on it. Drag to turn it, scroll to come closer.');
    document.body.append(this.root);
    for (const w of doc.worlds) for (const p of w.photos.length ? w.photos : [null]) this.spots.push(this.spot(w, p));
    this.trip = this.spots.filter((s) => s.photo?.when).sort((a, b) => Date.parse(a.photo!.when!) - Date.parse(b.photo!.when!));
    if (!own) this.head();
    this.hands();
    addEventListener('resize', () => this.size());
    this.size();
    void fetch('./atlas/land.json').then((r) => r.json()).then((d: Land) => { this.land = { land: d.land.map((l) => shapeOf(l, d.k)), lakes: d.lakes.map((l) => shapeOf(l, d.k)), borders: d.borders.map((l) => shapeOf(l, d.k)) }; this.dirty = true; });
    if (!own) this.home(true);
    let last = performance.now();
    const loop = (now: number) => { const dt = Math.min(0.1, (now - last) / 1000); last = now; this.step(dt); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  private spot(world: AtlasWorld, photo: AtlasPhoto | null): Spot {
    const el = document.createElement('button'), n = document.createElement('span');
    el.className = photo ? 'pin' : 'pin bare';
    if (photo) { const im = document.createElement('img'); im.src = `${world.path}${photo.thumb}`; im.alt = ''; im.draggable = false; el.append(im); }
    el.append(n);
    el.setAttribute('aria-label', photo ? `${photo.title ?? 'Photo'}, ${world.place}` : world.title);
    el.title = photo?.title ?? world.title;
    if (!photo) n.textContent = world.title;
    this.root.append(el);
    const s: Spot = { world, photo, lat: photo?.lat ?? world.lat, lon: photo?.lon ?? world.lon, el, n, x: 0, y: 0, on: false, px: 0, py: 0 };
    el.addEventListener('click', () => this.press(s));
    return s;
  }

  private head(): void {
    const n = this.spots.filter((s) => s.photo).length, k = new Set(this.doc.worlds.map((w) => w.place.split(', ').pop())).size, h = document.createElement('header');
    const t = document.createElement('h1'), p = document.createElement('p');
    t.textContent = this.doc.title ?? 'Everywhere so far';
    p.textContent = [n ? `${n} photo${n > 1 ? 's' : ''}` : '', `${this.doc.worlds.length} place${this.doc.worlds.length > 1 ? 's' : ''}`, k > 1 ? `${k} countries` : ''].filter(Boolean).join(', ');
    h.append(t, p);
    this.caption.className = 'trip';
    this.root.append(h, this.caption);
    if (this.trip.length > 1) {
      const b = (label: string, aria: string, d: number) => { const e = document.createElement('button'); e.textContent = label; e.setAttribute('aria-label', aria); e.addEventListener('click', () => void this.next(d)); return e; };
      const mid = document.createElement('span');
      mid.textContent = 'Follow the photos in order';
      this.caption.append(b('‹', 'The photo before', -1), mid, b('›', 'The next photo', 1));
    } else this.caption.remove();
    addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') void this.next(1);
      else if (e.key === 'ArrowLeft') void this.next(-1);
      else if (e.key === 'Escape') this.home();
      else if (e.key === 'Enter' && this.at >= 0 && document.activeElement?.tagName !== 'BUTTON') this.go(this.trip[this.at]);
    });
  }

  /** On to the next photo in time, over the ground between. */
  private async next(d: number): Promise<void> {
    if (!this.trip.length) return;
    this.at = this.at < 0 ? (d > 0 ? 0 : this.trip.length - 1) : (this.at + d + this.trip.length) % this.trip.length;
    const s = this.trip[this.at], when = new Date(s.photo!.when!), mid = this.caption.querySelector('span')!;
    mid.textContent = `${when.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}, ${s.world.place.split(', ')[0]}`;
    for (const q of this.spots) q.el.toggleAttribute('data-at', q === s);
    await this.fly(s.lat, s.lon, this.scale(9000));
  }

  /** Pixels of radius at which the window's short side spans so many metres. */
  protected scale(m: number): number {
    return (EARTH * Math.min(this.w, this.h)) / m;
  }

  /** The view that holds everything. */
  home(cut = false): void {
    const f = this.frame(this.spots);
    if (cut) { this.lat = f.lat; this.lon = f.lon - (calm ? 0 : 70); this.R = Math.min(f.R, this.scale(EARTH * 2.6)) * (calm ? 1 : 0.7); if (calm) this.R = f.R; else void this.fly(f.lat, f.lon, f.R, 3); this.dirty = true; } else void this.fly(f.lat, f.lon, f.R);
  }

  private frame(s: Spot[]): { lat: number; lon: number; R: number } {
    if (!s.length) return { lat: 25, lon: 0, R: this.scale(EARTH * 2.5) };
    const m = [0, 0, 0];
    for (const q of s) vec(q.lat, q.lon).forEach((v, i) => (m[i] += v));
    const l = Math.hypot(m[0], m[1], m[2]) || 1, c = m.map((v) => v / l) as [number, number, number];
    const far = Math.max(...s.map((q) => { const v = vec(q.lat, q.lon); return Math.acos(clamp(v[0] * c[0] + v[1] * c[1] + v[2] * c[2], -1, 1)); }));
    return { lat: Math.asin(clamp(c[2], -1, 1)) / D, lon: Math.atan2(c[1], c[0]) / D, R: far > 1.0 ? this.scale(EARTH * 2.45) : clamp((Math.min(this.w, this.h) * 0.31) / Math.max(Math.sin(far), 1e-6), this.scale(EARTH * 2.45), this.scale(5000)) };
  }

  fly(lat: number, lon: number, R: number, seconds?: number): Promise<void> {
    this.flight?.done();
    this.spin = 0;
    const a = vec(this.lat, this.lon), b = vec(lat, lon), ang = Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1));
    const lo = this.lon + ((((lon - this.lon + 540) % 360) + 360) % 360) - 180, z0 = Math.log(this.R), z1 = Math.log(R);
    // rise until both ends are in view, then come down
    const top = Math.log((Math.min(this.w, this.h) * 0.5) / Math.max(Math.sin(Math.min(ang, 1.2)), 1e-7)), dip = Math.max(0, Math.min(z0, z1) - top);
    return new Promise((done) => { this.flight = { t: 0, s: calm ? 0.01 : seconds ?? clamp(0.7 + (dip * 2 + Math.abs(z1 - z0)) * 0.17 + ang * 0.6, 0.7, 4.5), a: [this.lat, this.lon, z0], b: [lat, lo, z1], dip, done }; });
  }

  private press(s: Spot): void {
    const with_ = this.spots.filter((q) => Math.hypot(q.px - s.px, q.py - s.py) < 2 && q.on);
    if (with_.length > 1) { const f = this.frame(with_); void this.fly(f.lat, f.lon, Math.max(f.R, this.R * 2.5)); } else this.go(s);
  }

  private go(s: Spot): void {
    void this.fly(s.lat, s.lon, this.scale(500), 1.5).then(() => this.enter(s.world, s.photo));
    this.root.setAttribute('data-going', '');
  }

  protected hands(): void {
    const c = this.root, down = new Map<number, [number, number]>();
    let gap = 0;
    c.addEventListener('pointerdown', (e) => { if ((e.target as HTMLElement).closest('button')) return; this.stop(); down.set(e.pointerId, [e.clientX, e.clientY]); c.setPointerCapture(e.pointerId); gap = 0; });
    c.addEventListener('pointermove', (e) => {
      const p = down.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p[0], dy = e.clientY - p[1];
      p[0] = e.clientX; p[1] = e.clientY;
      if (down.size === 2) { const [a, b] = [...down.values()], n = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) this.zoom(n / gap, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); gap = n; return; }
      this.lon -= dx / this.R / D / Math.max(0.2, Math.cos(this.lat * D));
      this.lat = clamp(this.lat + dy / this.R / D, -88, 88);
      this.spin = -dx / this.R / D;
      this.dirty = true;
    });
    for (const k of ['pointerup', 'pointercancel'] as const) c.addEventListener(k, (e) => down.delete(e.pointerId));
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.stop(); this.wheel(e); }, { passive: false });
    c.addEventListener('dblclick', (e) => { if (!(e.target as HTMLElement).closest('button')) this.zoom(2.5, e.clientX, e.clientY); });
  }

  protected wheel(e: WheelEvent): void { this.zoom(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1), -240, 240) * 0.0032), e.clientX, e.clientY); }

  protected stop(): void {
    this.flight?.done();
    this.flight = null;
    this.spin = 0;
  }

  /** Closer or farther, holding still what is under the pointer. */
  protected zoom(by: number, x: number, y: number): void {
    const R = clamp(this.R * by, this.scale(EARTH * 4), this.scale(300)), k = 1 / this.R - 1 / R;
    this.lon += ((x - this.w / 2 - this.shift[0]) * k) / D / Math.max(0.2, Math.cos(this.lat * D));
    this.lat = clamp(this.lat - ((y - this.h / 2 - this.shift[1]) * k) / D, -88, 88);
    this.R = R;
    this.dirty = true;
  }

  protected size(): void {
    this.w = innerWidth; this.h = innerHeight;
    const r = Math.min(devicePixelRatio, 2);
    this.cv.width = this.w * r; this.cv.height = this.h * r;
    this.globe.size(this.cv.width, this.cv.height);
    this.dirty = true;
  }

  // ---------------------------------------------------------------- drawing

  protected step(dt: number): void {
    const f = this.flight;
    if (f) {
      f.t = Math.min(1, f.t + dt / f.s);
      const k = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2;
      this.lat = f.a[0] + (f.b[0] - f.a[0]) * k;
      this.lon = f.a[1] + (f.b[1] - f.a[1]) * k;
      this.R = Math.exp(f.a[2] + (f.b[2] - f.a[2]) * k - f.dip * Math.sin(Math.PI * k) ** 1.0);
      this.dirty = true;
      if (f.t >= 1) { this.flight = null; f.done(); }
    } else if (Math.abs(this.spin) > 1e-4 * (1000 / this.R)) { this.lon += this.spin / Math.max(0.2, Math.cos(this.lat * D)); this.spin *= Math.exp(-dt * 4); this.dirty = true; }
    if (this.dirty) { this.dirty = false; this.draw(); }
  }

  /** Page position of a place, and how far it is round the globe: above 0 it faces us. */
  project(lat: number, lon: number): [number, number, number] {
    const s0 = Math.sin(this.lat * D), c0 = Math.cos(this.lat * D), s = Math.sin(lat * D), c = Math.cos(lat * D), dl = (lon - this.lon) * D, cl = Math.cos(dl);
    // 1 - cos, said so that it keeps its digits when the two are close
    const hl = Math.sin(dl / 2) ** 2, dp = Math.sin((lat - this.lat) * D);
    return [this.w / 2 + this.shift[0] + this.R * c * Math.sin(dl), this.h / 2 + this.shift[1] - this.R * (dp + 2 * s0 * c * hl), s0 * s + c0 * c * cl];
  }

  private path(q: Shape, open = false): void {
    const s0 = Math.sin(this.lat * D), c0 = Math.cos(this.lat * D), l0 = this.lon * D, { g, R } = this, X = this.w / 2 + this.shift[0], Y = this.h / 2 + this.shift[1], p = q.pts;
    let pen = false;
    for (let i = 0; i < p.length; i += 3) {
      const dl = p[i] - l0, s = p[i + 1], c = p[i + 2], cl = Math.cos(dl);
      let x = c * Math.sin(dl), y = c0 * s - s0 * c * cl;
      if (s0 * s + c0 * c * cl < 0) { if (open) { pen = false; continue; } const n = 1 / Math.hypot(x, y); x *= n; y *= n; }
      if (pen) g.lineTo(X + R * x, Y - R * y); else g.moveTo(X + R * x, Y - R * y);
      pen = true;
    }
  }

  protected draw(): void {
    const { g, w, h, R } = this, X = w / 2 + this.shift[0], Y = h / 2 + this.shift[1], r = this.cv.width / w, eye = vec(this.lat, this.lon);
    const half = Math.hypot(w / 2 + Math.abs(this.shift[0]), h / 2 + Math.abs(this.shift[1])), reach = R > half ? Math.asin(half / R) : Math.PI / 2;
    // the sun as it stands this minute; close in it is always day
    const s = sun(this.lat, this.lon, Date.now()), up = Math.cos(s.alt * D), far = 1 - clamp((R / half - 1.6) / 3, 0, 1), face = this.globe.ready;
    const q = this.globe.cv.width / w; // (its picture may have fewer pixels than the drawing over it)
    if (!this.covered) this.globe.draw(this.lat * D, this.lon * D, R * q, [Math.sin(s.az * D) * up, Math.cos(s.az * D) * up, Math.sin(s.alt * D)], far, [this.shift[0] * q, this.shift[1] * q]);
    g.setTransform(r, 0, 0, r, 0, 0);
    g.clearRect(0, 0, w, h);
    if (!face) { g.fillStyle = this.paint[0]; g.fillRect(0, 0, w, h); }
    g.save();
    g.beginPath(); g.arc(X, Y, R, 0, 7); g.clip();
    if (!face) { g.fillStyle = this.paint[1]; g.fillRect(0, 0, w, h); }
    const near = (q: Shape) => Math.acos(clamp(q.c[0] * eye[0] + q.c[1] * eye[1] + q.c[2] * eye[2], -1, 1)) < q.r + reach;
    if (this.land) {
      const fill = (l: Shape[], c: string) => { g.fillStyle = c; g.beginPath(); for (const q of l) if (near(q)) this.path(q); g.fill('evenodd'); };
      if (!face) fill(this.land.land, this.paint[2]);
      else if (far < 1) { // nearer than the picture of the Earth is sharp, the coast is drawn: sea over all, the land let through
        g.globalAlpha = 1 - far;
        g.fillStyle = this.paint[1]; g.fillRect(0, 0, w, h);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'destination-out';
        fill(this.land.land, '#000');
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 1 - far;
      }
      if (!face || far < 1) fill(this.land.lakes, this.paint[3]);
      g.globalAlpha = 1;
      g.strokeStyle = this.paint[4]; g.lineWidth = 0.7; g.beginPath();
      for (const q of this.land.borders) if (near(q)) this.path(q, true);
      g.stroke();
    }
    this.ground(reach, eye);
    this.over(far);
    g.restore();
    this.route();
    this.pins();
  }

  /** whether what is drawn over the Earth's face hides all of it */
  protected get covered(): boolean { return false; }
  /** For more to be drawn on the ground, inside the Earth's rim: `far` is 1 for the whole Earth and 0 close in. */
  protected over(_far: number): void { /* nothing of its own */ }

  private ground(reach: number, eye: [number, number, number]): void {
    const { g } = this, m = this.R / EARTH;
    for (const w of this.doc.worlds) {
      const v = vec(w.lat, w.lon), off = Math.acos(clamp(v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2], -1, 1));
      for (const q of w.ground) {
        const px = q.half * 2 * m;
        if (px < 90 || off > reach + (q.half * 1.5) / EARTH) continue;
        const im = this.picture(`${w.path}${q.file}`, q.half < 1000 ? 2048 : 1024);
        if (!im) continue;
        // three corners, so it leans with the globe
        const at = (e: number, s: number) => this.project(w.lat - s / EARTH / D, w.lon + e / EARTH / D / Math.cos(w.lat * D));
        const o = at(q.cx - q.half, q.cz - q.half), a = at(q.cx + q.half, q.cz - q.half), b = at(q.cx - q.half, q.cz + q.half), r = this.cv.width / this.w;
        g.save();
        g.globalAlpha = clamp((px - 90) / 160, 0, 1);
        g.setTransform(((a[0] - o[0]) / im.width) * r, ((a[1] - o[1]) / im.width) * r, ((b[0] - o[0]) / im.height) * r, ((b[1] - o[1]) / im.height) * r, o[0] * r, o[1] * r);
        g.drawImage(im, 0, 0);
        g.restore();
      }
    }
  }

  /** A world's ground, brightened from bare reflectance to something to look at, melting away at its rim. */
  private picture(url: string, n: number): HTMLCanvasElement | null {
    const had = this.grounds.get(url);
    if (had !== undefined) return had;
    this.grounds.set(url, null);
    void fetch(url).then((r) => r.blob()).then((b) => createImageBitmap(b, { resizeWidth: n, resizeHeight: n, resizeQuality: 'high' })).then((im) => {
      const c = document.createElement('canvas');
      c.width = c.height = n;
      const x = c.getContext('2d', { willReadFrequently: true })!;
      x.drawImage(im, 0, 0);
      const d = x.getImageData(0, 0, n, n), p = d.data, lut = Uint8ClampedArray.from({ length: 256 }, (_, i) => 255 * (1 - Math.exp(-((i / 255) ** 1.15) * 2.3)) * 0.98);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = (j * n + i) * 4, e = 0.5 - Math.hypot(Math.max(0, Math.abs(i / n - 0.5) - 0.2), Math.max(0, Math.abs(j / n - 0.5) - 0.2)) - 0.2;
        p[k] = lut[p[k]]; p[k + 1] = lut[p[k + 1]]; p[k + 2] = lut[p[k + 2]];
        p[k + 3] = 255 * clamp(e / 0.12, 0, 1);
      }
      x.putImageData(d, 0, 0);
      this.grounds.set(url, c);
      this.dirty = true;
    }).catch(() => {});
    return null;
  }

  /** The order the photos were taken in, as a thread between them. */
  private route(): void {
    if (this.trip.length < 2) return;
    const { g } = this;
    g.strokeStyle = '#c9fff070'; g.lineWidth = 1.2; g.setLineDash([2, 5]); g.beginPath();
    for (let i = 1; i < this.trip.length; i++) {
      const a = this.trip[i - 1], b = this.trip[i], u = vec(a.lat, a.lon), v = vec(b.lat, b.lon), w = Math.acos(clamp(u[0] * v[0] + u[1] * v[1] + u[2] * v[2], -1, 1));
      const n = clamp(Math.ceil(w * 40), 1, 60);
      let pen = false;
      for (let k = 0; k <= n; k++) {
        let p: [number, number, number];
        if (n === 1) p = k ? this.project(b.lat, b.lon) : this.project(a.lat, a.lon);
        else { const s = Math.sin(w), f = Math.sin(((n - k) / n) * w) / s, e = Math.sin((k / n) * w) / s, q = [0, 1, 2].map((j) => u[j] * f + v[j] * e); p = this.project(Math.asin(clamp(q[2], -1, 1)) / D, Math.atan2(q[1], q[0]) / D); }
        if (p[2] < 0) { pen = false; continue; }
        if (pen) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]);
        pen = true;
      }
    }
    g.stroke(); g.setLineDash([]);
  }

  private pins(): void {
    const { g } = this, groups: Spot[][] = [], close = this.R > this.scale(1500);
    for (const s of this.spots) {
      const [x, y, f] = this.project(s.lat, s.lon);
      s.x = x; s.y = y;
      s.on = f > 0.05 && x > -120 && y > -60 && x < this.w + 120 && y < this.h + 160;
      if (!s.on) continue;
      const to = groups.find((q) => Math.hypot(q[0].x - x, q[0].y - y) < 58);
      if (to) to.push(s); else groups.push([s]);
    }
    for (const s of this.spots) s.el.hidden = !s.on;
    const busy: [number, number][] = [];
    for (const q of groups) {
      const many = q.length > 1 && !close, up = 30;
      q.forEach((s, i) => {
        let px = q[0].x, py = q[0].y - up, turn = 0;
        if (many) turn = i === 0 ? -2 : ((i * 37) % 13) - 6;
        else if (q.length > 1) { px = s.x + (i - (q.length - 1) / 2) * 92; }
        if (i === 0) while (busy.some(([a, b]) => Math.abs(a - px) < 74 && Math.abs(b - py) < 58) && py > 90) py -= 22;
        else if (many) { py = q[0].py; }
        s.px = px; s.py = py;
        if (i === 0) busy.push([px, py]);
        s.el.hidden = many && i > 3;
        s.el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(-50%, -100%) rotate(${turn}deg)`;
        s.el.style.zIndex = String(Math.round(py) * 4 + 4000 - i);
        if (s.photo) { s.n.textContent = many && i === 0 ? String(q.length) : ''; }
        if (!many || i === 0) {
          g.strokeStyle = '#ffffffb8'; g.lineWidth = 1; g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(px, py); g.stroke();
          g.fillStyle = '#fff'; g.beginPath(); g.arc(s.x, s.y, 2.6, 0, 7); g.fill();
        }
      });
    }
  }
}

/** Steps back into places: longitude in radians, and the sine and cosine of latitude, with a cap that holds them all. */
function shapeOf(l: number[], k: number): Shape {
  const n = l.length / 2, pts = new Float32Array(n * 3), m = [0, 0, 0];
  let x = 0, y = 0;
  for (let i = 0; i < n; i++) {
    x += l[i * 2]; y += l[i * 2 + 1];
    const lo = (x / k) * D, la = (y / k) * D, s = Math.sin(la), c = Math.cos(la);
    pts[i * 3] = lo; pts[i * 3 + 1] = s; pts[i * 3 + 2] = c;
    m[0] += c * Math.cos(lo); m[1] += c * Math.sin(lo); m[2] += s;
  }
  const q = Math.hypot(m[0], m[1], m[2]) || 1, c: [number, number, number] = [m[0] / q, m[1] / q, m[2] / q];
  let r = 0;
  for (let i = 0; i < n; i++) r = Math.max(r, Math.acos(clamp(pts[i * 3 + 2] * (Math.cos(pts[i * 3]) * c[0] + Math.sin(pts[i * 3]) * c[1]) + pts[i * 3 + 1] * c[2], -1, 1)));
  return { pts, c, r };
}
