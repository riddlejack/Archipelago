// A map of anywhere, drawn on the globe as one comes closer: land, water, streets, houses, straight out of the open map's own tiles.
// There is no map service behind it. The same drawing is what a place looks like before it has been copied into 3D.
import MapWorker from './map-worker?worker';
import { DATA } from './places';
import type { MapAnswer, MapAsk, MapTile, Name, Theme } from './map-worker';

const D = Math.PI / 180, EARTH = 6371000;
type Project = (lat: number, lon: number) => [number, number, number];
interface Held { theme: Theme; z: number; x: number; y: number; paths: Map<string, Path2D>; names: Name[]; count: number; at: number; used: number; dead?: boolean }
export interface View { lat: number; lon: number; /** pixels a metre */ px: number; w: number; h: number }

const lonOf = (x: number, z: number) => (x / 2 ** z) * 360 - 180, latOf = (y: number, z: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) / D;
/** the zooms fetched of each theme, and how many pixels a metre make each worth its bytes */
const STEPS: Record<Theme, [number, number][]> = {
  land: [[6, 0.0010], [8, 0.0036], [10, 0.0085], [12, 0.03]],
  streets: [[8, 0.0027], [10, 0.0085], [12, 0.034], [14, 0.2]],
  houses: [[14, 0.2]],
};
const ORDER: Theme[] = ['land', 'streets', 'houses'];
const INK = '#131313', PAPER = '#f4f4f2';
/** by sort: least width in pixels, width in metres, and a colour that lets nothing through, so that crossings and the tiles' seams don't show */
const LINE: Record<string, [number, number, string]> = { path: [0.5, 1.6, '#c4c4c0'], road1: [0.6, 3.6, '#a9a9a5'], road2: [0.8, 6.5, '#8c8c88'], road3: [1, 8.5, '#6f6f6c'], road4: [1.3, 11, '#4f4f4d'], rail: [0.8, 2.2, '#7d7d7a'] };

export class Streets {
  private readonly worker = new MapWorker();
  private readonly tiles = new Map<string, Held>();
  private readonly asked = new Map<number, string>();
  private readonly shores = new Map<number, (at: { lat: number; lon: number } | null) => void>();
  private seq = 0;
  private broken = 0;
  private readonly now = () => performance.now();

  constructor(private readonly changed: () => void) {
    this.worker.postMessage({ settle: DATA });
    this.worker.onmessage = (e: MessageEvent<MapAnswer>) => {
      if ('shore' in e.data) { this.shores.get(e.data.id)?.(e.data.shore); this.shores.delete(e.data.id); return; }
      const key = this.asked.get(e.data.id);
      this.asked.delete(e.data.id);
      const t = key ? this.tiles.get(key) : undefined;
      if (!t) return;
      if (e.data.error) { this.broken++; this.tiles.delete(key!); if (this.broken < 6) setTimeout(this.changed, 1500); return; }
      t.at = this.now();
      if (e.data.tile) this.fill(t, e.data.tile); else t.dead = true;
      this.changed();
    };
  }
  /** Where to stand for a name that lies in the water (shore.ts); null where it can stay, or where nobody says in time. */
  shore(at: { lat: number; lon: number }): Promise<{ lat: number; lon: number } | null> {
    return new Promise((done) => { const id = ++this.seq; this.shores.set(id, done); this.worker.postMessage({ id, shore: { lat: at.lat, lon: at.lon } }); setTimeout(() => done(null), 6000); });
  }
  /** nothing can be had from the map just now */
  get lost(): boolean { return this.broken > 5; }

  private fill(t: Held, tile: MapTile): void {
    t.count = tile.count;
    t.names = tile.names;
    for (const s of tile.sorts) {
      const p = new Path2D(), { xy, starts } = s;
      for (let k = 0; k < starts.length; k++) {
        const a = starts[k], b = k + 1 < starts.length ? starts[k + 1] : xy.length / 2;
        p.moveTo(xy[a * 2] * 4096, xy[a * 2 + 1] * 4096);
        for (let i = a + 1; i < b; i++) p.lineTo(xy[i * 2] * 4096, xy[i * 2 + 1] * 4096);
        // (not closePath: Chrome goes through all of the path at each, and a city's tile stops the page for a second)
        if (s.closed) p.lineTo(xy[a * 2] * 4096, xy[a * 2 + 1] * 4096);
      }
      t.paths.set(s.name, p);
    }
  }

  private level(theme: Theme, px: number): number | null {
    let z: number | null = null;
    for (const [q, from] of STEPS[theme]) if (px >= from) z = q;
    return z;
  }
  private cover(z: number, v: View): [number, number][] {
    const n = 2 ** z, half = [v.w / 2 / v.px / EARTH / D / Math.max(0.05, Math.cos(v.lat * D)), v.h / 2 / v.px / EARTH / D], out: [number, number][] = [];
    const tx = (lon: number) => ((lon + 180) / 360) * n, ty = (lat: number) => ((1 - Math.asinh(Math.tan(Math.max(-85, Math.min(85, lat)) * D)) / Math.PI) / 2) * n;
    for (let y = Math.max(0, Math.floor(ty(v.lat + half[1]))); y <= Math.min(n - 1, Math.floor(ty(v.lat - half[1]))); y++) for (let x = Math.floor(tx(v.lon - half[0])); x <= Math.floor(tx(v.lon + half[0])); x++) out.push([((x % n) + n) % n, y]);
    const cx = tx(v.lon), cy = ty(v.lat);
    return out.sort((a, b) => Math.hypot(a[0] + 0.5 - cx, a[1] + 0.5 - cy) - Math.hypot(b[0] + 0.5 - cx, b[1] + 0.5 - cy)).slice(0, 40);
  }

  /** Have what is seen from a view fetched, the middle first. */
  want(v: View): void {
    if (this.lost) return;
    for (const theme of ORDER) {
      const z = this.level(theme, v.px);
      if (z === null) continue;
      for (const [x, y] of this.cover(z, v)) {
        const key = `${theme}/${z}/${x}/${y}`;
        if (this.tiles.has(key) || this.asked.size > 14) continue;
        this.tiles.set(key, { theme, z, x, y, paths: new Map(), names: [], count: 0, at: 0, used: this.now() });
        const id = ++this.seq;
        this.asked.set(id, key);
        this.worker.postMessage({ id, theme, z, x, y } satisfies MapAsk);
      }
    }
    if (this.tiles.size > 130) for (const [k, t] of [...this.tiles].sort((a, b) => a[1].used - b[1].used).slice(0, 40)) if (t.at) this.tiles.delete(k);
  }

  /** Draw it. `g` counts in the page's pixels, `r` device pixels each. True while something is still coming up. */
  draw(g: CanvasRenderingContext2D, r: number, v: View, project: Project, calm: boolean): boolean {
    const now = this.now(), see = [...this.tiles.values()].filter((t) => t.at && !t.dead), levels = new Map(ORDER.map((t) => [t, this.level(t, v.px)]));
    let moving = false;
    const names: { n: Name; at: DOMMatrix; t: Held; k: number }[] = [];
    for (const theme of ORDER) {
      const want = levels.get(theme) ?? null;
      const mine = see.filter((t) => t.theme === theme && (want === null ? false : t.z <= want) || (t.theme === theme && v.px > (STEPS[theme].find(([z]) => z === t.z)?.[1] ?? 0) * 0.3)).sort((a, b) => a.z - b.z);
      const full = want !== null && this.cover(want, v).every(([x, y]) => { const t = this.tiles.get(`${theme}/${want}/${x}/${y}`); return t && t.at && (calm || now - t.at > 600); });
      for (const t of mine) {
        if (full && t.z < want!) continue; // what is finer has come
        const o = project(latOf(t.y, t.z), lonOf(t.x, t.z)), a = project(latOf(t.y, t.z), lonOf(t.x + 1, t.z)), b = project(latOf(t.y + 1, t.z), lonOf(t.x, t.z));
        if (o[2] < 0 || Math.max(o[0], a[0], b[0], a[0] + b[0] - o[0]) < 0 || Math.min(o[0], a[0], b[0]) > v.w || Math.max(o[1], a[1], b[1]) < 0 || Math.min(o[1], a[1], b[1]) > v.h) continue;
        t.used = now;
        const k = calm ? 1 : Math.min(1, (now - t.at) / 600), wide = Math.hypot(a[0] - o[0], a[1] - o[1]) / 4096, metres = (EARTH * 2 * Math.PI * Math.cos(latOf(t.y + 0.5, t.z) * D)) / 2 ** t.z / 4096;
        if (k < 1) moving = true;
        if (wide < 1e-5) continue;
        const d = project(latOf(t.y + 1, t.z), lonOf(t.x + 1, t.z)), slant = Math.hypot(d[0] - a[0] - b[0] + o[0], d[1] - a[1] - b[1] + o[1]);
        // A tile is drawn with straight sides, and the Earth is round: a wide one goes down in bands, so that none is off by more than some two points at its fourth corner
        const bands = Math.min(12, Math.ceil((slant * r) / 2) || 1), lap = (1 / r + slant / bands) / wide; // (over its neighbour by as much and a hair, or a seam shows)
        for (let i = 0; i < bands; i++) {
          const up = latOf(t.y + i / bands, t.z), down = latOf(t.y + (i + 1) / bands, t.z), h = 4096 / bands, top = i * h;
          const p = bands > 1 ? project(up, lonOf(t.x, t.z)) : o, q = bands > 1 ? project(up, lonOf(t.x + 1, t.z)) : a, s = bands > 1 ? project(down, lonOf(t.x, t.z)) : b;
          if (Math.max(p[1], q[1], s[1]) < -20 || Math.min(p[1], q[1], s[1]) > v.h + 20) continue;
          const ax = (q[0] - p[0]) / 4096, ay = (q[1] - p[1]) / 4096, bx = (s[0] - p[0]) / h, by = (s[1] - p[1]) / h;
          const m = new DOMMatrix([ax * r, ay * r, bx * r, by * r, (p[0] - bx * top) * r, (p[1] - by * top) * r]);
          g.save();
          g.setTransform(m);
          g.beginPath(); g.rect(-lap, top - lap, 4096 + 2 * lap, h + 2 * lap); g.clip();
          const fill = (n: string, c: string, al: number) => { const p = t.paths.get(n); if (p) { g.globalAlpha = al * k; g.fillStyle = c; g.fill(p); } };
          const line = (n: string, w: number, c: string, al: number) => { const p = t.paths.get(n); if (p) { g.globalAlpha = al * k; g.strokeStyle = c; g.lineWidth = w / wide; g.stroke(p); } };
          g.lineCap = g.lineJoin = 'round';
          if (theme === 'land') {
            fill('wood', '#dededa', 1); fill('park', '#e6e6e2', 1);
            fill('water', '#b4b4b0', 1); line('stream', 1, '#b4b4b0', 1);
          } else if (theme === 'streets') {
            for (const n of ['path', 'road1', 'road2', 'road3', 'road4', 'rail']) { const [least, m2, c] = LINE[n]; line(n, Math.max(least, (m2 / metres) * wide), c, n === 'path' || n === 'road1' ? Math.min(1, v.px / 0.25) : 1); }
            if (t.z === 14 && v.px > 0.55) for (const n of t.names) if (n.y * bands >= i && n.y * bands < i + 1) names.push({ n, at: m, t, k });
          } else {
            fill('house', INK, 1); line('house', 0.7, PAPER, 1); // (a hair of paper between neighbors)
          }
          g.restore();
        }
      }
    }
    // the streets' names, along them, where there is room
    g.save();
    g.setTransform(r, 0, 0, r, 0, 0);
    g.font = '650 13px Franklin, "Helvetica Neue", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const taken: [number, number, number][] = [];
    names.sort((a, b) => b.n.rank - a.n.rank || b.n.long - a.n.long);
    for (const { n, at, k } of names) {
      const p = at.transformPoint({ x: n.x * 4096, y: n.y * 4096 }), x = p.x / r, y = p.y / r, sx = Math.hypot(at.a, at.b) / r, long = n.long * 4096 * sx;
      if (x < -50 || y < -50 || x > v.w + 50 || y > v.h + 50) continue;
      const w = g.measureText(n.text).width;
      if (w + 10 > long || taken.some(([a, b, c]) => Math.hypot(a - x, b - y) < c + w / 2 + 14)) continue;
      taken.push([x, y, w / 2]);
      let turn = n.turn + Math.atan2(at.b, at.a);
      if (Math.cos(turn) < 0) turn += Math.PI;
      g.save(); g.translate(x, y); g.rotate(turn);
      g.globalAlpha = k; g.strokeStyle = PAPER; g.lineWidth = 5; g.strokeText(n.text, 0, 0); g.fillStyle = INK; g.fillText(n.text, 0, 0);
      g.restore();
    }
    g.restore();
    return moving;
  }
}
