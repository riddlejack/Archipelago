// A map of anywhere, drawn on the globe as one comes closer: land, water, streets, houses, straight out of the open map's own tiles.
// There is no map service behind it. The same drawing is what a place looks like before it has been copied into 3D.
// It is drawn aside from the page (plan-worker.ts), and the page moves the last picture along until the next one comes: so the globe never waits for a city.
import MapWorker from './map-worker?worker';
import PlanWorker from './plan-worker?worker';
import { DATA } from './places';
import type { MapAnswer, MapAsk, Theme } from './map-worker';
import { cover, level, ORDER, Plan, projector, type View } from './plan';
import type { Drawn, PlanAsk } from './plan-worker';

export type { View };
interface Tile { theme: Theme; z: number; x: number; y: number; came: boolean; used: number }

interface Picture { picture: ImageBitmap; view: View; moving: boolean; for: string }
const across = (v: View): number => v.w / v.px;

export class Streets {
  private readonly worker = new MapWorker();
  private readonly tiles = new Map<string, Tile>();
  private readonly asked = new Map<number, string>();
  private readonly shores = new Map<number, (at: { lat: number; lon: number } | null) => void>();
  private seq = 0;
  private broken = 0;
  /** draws aside; null where the browser can't, and then `plan` draws here */
  private aside: Worker | null = null;
  private plan: Plan | null = null;
  /** the picture that came last, and what it was drawn for */
  private last: Picture | null = null;
  /** one from farther out, which lies under it: what is seen beyond its edges when somebody goes back out */
  private wide: Picture | null = null;
  /** The map covers all that is seen: until then the picture of the Earth shows through. */
  whole = false;
  private out: { id: number; view: View; for: string } | null = null;
  /** counts the tiles that have come */
  private fresh = 0;

  /** `changed`: a tile has come. `drawn`: a picture has. */
  constructor(private readonly changed: () => void, private readonly drawn: () => void) {
    if (typeof OffscreenCanvas === 'function' && 'transferToImageBitmap' in OffscreenCanvas.prototype && new OffscreenCanvas(1, 1).getContext('2d')) {
      this.aside = new PlanWorker();
      this.aside.onmessage = (e: MessageEvent<Drawn>) => {
        const { out } = this;
        if (!out || out.id !== e.data.id) return e.data.picture?.close();
        this.out = null;
        this.whole = e.data.whole;
        if (e.data.picture) this.keep({ picture: e.data.picture, view: out.view, moving: e.data.moving, for: out.for });
        this.drawn();
      };
    } else this.plan = new Plan();
    this.worker.postMessage({ settle: DATA });
    this.worker.onmessage = (e: MessageEvent<MapAnswer>) => {
      if ('shore' in e.data) { this.shores.get(e.data.id)?.(e.data.shore); this.shores.delete(e.data.id); return; }
      const key = this.asked.get(e.data.id);
      this.asked.delete(e.data.id);
      const t = key ? this.tiles.get(key) : undefined;
      if (!t) return;
      if (e.data.error) { this.broken++; this.tiles.delete(key!); if (this.broken < 6) setTimeout(this.changed, 1500); return; }
      t.came = true;
      this.fresh++;
      const { tile } = e.data, { theme, z, x, y } = t;
      this.tell({ add: key!, theme, z, x, y, tile }, tile ? tile.sorts.flatMap((s) => [s.xy.buffer, s.starts.buffer]) : []);
      this.changed();
    };
  }
  private keep(p: Picture): void {
    const was = this.last;
    this.last = p;
    if (this.wide && across(this.wide.view) < across(p.view) * 1.2) { this.wide.picture.close(); this.wide = null; }
    if (!was) return;
    if (!this.wide && across(was.view) > across(p.view) * 1.8) this.wide = was; else was.picture.close();
  }
  private tell(q: PlanAsk, over: Transferable[] = []): void {
    if (this.aside) this.aside.postMessage(q, over);
    else if ('add' in q) this.plan!.add(q.add, q, q.tile);
    else if ('drop' in q) this.plan!.drop(q.drop);
  }
  /** Where to stand for a name that lies in the water (shore.ts); null where it can stay, or where nobody says in time. */
  shore(at: { lat: number; lon: number }): Promise<{ lat: number; lon: number } | null> {
    return new Promise((done) => { const id = ++this.seq; this.shores.set(id, done); this.worker.postMessage({ id, shore: { lat: at.lat, lon: at.lon } }); setTimeout(() => done(null), 6000); });
  }
  /** nothing can be had from the map just now */
  get lost(): boolean { return this.broken > 5; }

  /** Have what is seen from a view fetched, the middle first. */
  want(v: View): void {
    if (this.lost) return;
    for (const theme of ORDER) {
      const z = level(theme, v.px);
      if (z === null) continue;
      for (const [x, y] of cover(z, v)) {
        const key = `${theme}/${z}/${x}/${y}`;
        const there = this.tiles.get(key);
        if (there) there.used = performance.now();
        if (there || this.asked.size > 14) continue;
        this.tiles.set(key, { theme, z, x, y, came: false, used: performance.now() });
        const id = ++this.seq;
        this.asked.set(id, key);
        this.worker.postMessage({ id, theme, z, x, y } satisfies MapAsk);
      }
    }
    if (this.tiles.size <= 130) return;
    const old = [...this.tiles].sort((a, b) => a[1].used - b[1].used).slice(0, 40).filter(([, t]) => t.came).map(([k]) => k);
    for (const k of old) this.tiles.delete(k);
    this.tell({ drop: old });
  }

  /** Draw it. `g` counts in the page's pixels, `r` device pixels each. While something moves (`busy`) the picture is coarser and reaches over the window's edges;
   *  where the view is widening it is drawn for what will be seen soon, `wider` times as much.
   *  True where it has to be drawn again. */
  draw(g: CanvasRenderingContext2D, r: number, v: View, calm: boolean, busy: boolean, wider = 1): boolean {
    if (this.plan) { this.whole = this.plan.ready(v); return this.plan.draw(g, r, v, calm); }
    const over = busy ? (wider > 1 ? 1.5 : 1.25) : 1, fine = busy ? Math.min(r, 1) : r, view = { ...v, px: v.px / wider, w: Math.round(v.w * over), h: Math.round(v.h * over) };
    const is = [v.lat, v.lon, view.px, view.w, view.h, v.sx, v.sy, fine, this.fresh].join(), { last } = this;
    if (!this.out && (last?.for !== is || last.moving)) {
      this.out = { id: ++this.seq, view, for: is };
      this.tell({ id: this.out.id, view, r: fine, calm });
    }
    if (!last) return false;
    const place = projector(v);
    g.save();
    g.setTransform(r, 0, 0, r, 0, 0);
    for (const p of v.px > 0.0025 ? [this.wide, last] : [last]) {
      if (!p) continue;
      const q = p.view, by = v.px / q.px, [x, y, z] = place(q.lat, q.lon), at: [number, number, number, number] = [x - (q.w / 2 + q.sx) * by, y - (q.h / 2 + q.sy) * by, q.w * by, q.h * by];
      if (z < 0 || by > 60 || by < 1 / 60) continue;
      if (p === last && this.wide) { g.fillStyle = '#f4f4f2'; g.fillRect(...at); }
      g.drawImage(p.picture, ...at);
    }
    g.restore();
    return false;
  }
}
