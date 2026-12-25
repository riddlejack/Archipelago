// The drawing itself of the map (map.ts): out of tiles that have come, onto any canvas. plan-worker.ts does it aside from the page; where a browser can't, the page does.
import type { MapTile, Name, Theme } from './map-worker';

const D = Math.PI / 180, EARTH = 6371000, FADE = 350;
interface Held { theme: Theme; z: number; x: number; y: number; paths: Map<string, Path2D>; names: Name[]; at: number }
export interface View { lat: number; lon: number; /** pixels a metre */ px: number; w: number; h: number; /** how far the globe's middle hangs from the window's */ sx: number; sy: number }

/** Where in the window a place lies, and how far it is round the globe: as Atlas.project says it. */
export function projector(v: View): (lat: number, lon: number) => [number, number, number] {
  const s0 = Math.sin(v.lat * D), c0 = Math.cos(v.lat * D), R = v.px * EARTH;
  return (lat, lon) => {
    const s = Math.sin(lat * D), c = Math.cos(lat * D), dl = (lon - v.lon) * D, hl = Math.sin(dl / 2) ** 2, dp = Math.sin((lat - v.lat) * D);
    return [v.w / 2 + v.sx + R * c * Math.sin(dl), v.h / 2 + v.sy - R * (dp + 2 * s0 * c * hl), s0 * s + c0 * c * Math.cos(dl)];
  };
}
const lonOf = (x: number, z: number) => (x / 2 ** z) * 360 - 180, latOf = (y: number, z: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) / D;
/** the zooms fetched of each theme, and how many pixels a metre make each worth its bytes */
const STEPS: Record<Theme, [number, number][]> = {
  land: [[6, 0.0010], [8, 0.0036], [10, 0.0085], [12, 0.03]],
  streets: [[8, 0.0027], [10, 0.0085], [12, 0.034], [14, 0.2]],
  houses: [[14, 0.2]],
};
export const ORDER: Theme[] = ['land', 'streets', 'houses'];
const INK = '#131313', PAPER = '#f4f4f2';
/** by sort: least width in pixels, width in metres, and a colour that lets nothing through, so that crossings and the tiles' seams don't show */
const LINE: Record<string, [number, number, string]> = { path: [0.5, 1.6, '#c4c4c0'], road1: [0.6, 3.6, '#a9a9a5'], road2: [0.8, 6.5, '#8c8c88'], road3: [1, 8.5, '#6f6f6c'], road4: [1.3, 11, '#4f4f4d'], rail: [0.8, 2.2, '#7d7d7a'] };

export function level(theme: Theme, px: number): number | null {
  let z: number | null = null;
  for (const [q, from] of STEPS[theme]) if (px >= from) z = q;
  return z;
}
export function cover(z: number, v: View): [number, number][] {
  const n = 2 ** z, half = [v.w / 2 / v.px / EARTH / D / Math.max(0.05, Math.cos(v.lat * D)), v.h / 2 / v.px / EARTH / D], out: [number, number][] = [];
  const tx = (lon: number) => ((lon + 180) / 360) * n, ty = (lat: number) => ((1 - Math.asinh(Math.tan(Math.max(-85, Math.min(85, lat)) * D)) / Math.PI) / 2) * n;
  for (let y = Math.max(0, Math.floor(ty(v.lat + half[1]))); y <= Math.min(n - 1, Math.floor(ty(v.lat - half[1]))); y++) for (let x = Math.floor(tx(v.lon - half[0])); x <= Math.floor(tx(v.lon + half[0])); x++) out.push([((x % n) + n) % n, y]);
  const cx = tx(v.lon), cy = ty(v.lat);
  return out.sort((a, b) => Math.hypot(a[0] + 0.5 - cx, a[1] + 0.5 - cy) - Math.hypot(b[0] + 0.5 - cx, b[1] + 0.5 - cy)).slice(0, 40);
}

export class Plan {
  private readonly tiles = new Map<string, Held>();
  /** Whether land and water are there for all of a view, if only from farther out. */
  ready(v: View): boolean {
    const want = level('land', v.px);
    return want === null || cover(want, v).every(([x, y]) => STEPS.land.some(([z]) => z <= want && this.tiles.has(`land/${z}/${x >> (want - z)}/${y >> (want - z)}`)));
  }
  drop(keys: string[]): void { for (const k of keys) this.tiles.delete(k); }
  add(key: string, q: { theme: Theme; z: number; x: number; y: number }, tile: MapTile | null): void {
    const t: Held = { ...q, paths: new Map(), names: tile?.names ?? [], at: performance.now() };
    this.tiles.set(key, t);
    if (!tile) return;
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

  /** Draw it. `g` counts in the page's pixels, `r` device pixels each. True while something is still coming up. */
  draw(g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, r: number, v: View, calm: boolean): boolean {
    const project = projector(v);
    const now = performance.now(), see = [...this.tiles.values()], levels = new Map(ORDER.map((t) => [t, level(t, v.px)]));
    let moving = false;
    const names: { n: Name; at: DOMMatrix; t: Held; k: number }[] = [];
    for (const theme of ORDER) {
      const want = levels.get(theme) ?? null;
      const mine = see.filter((t) => t.theme === theme && (want === null ? false : t.z <= want) || (t.theme === theme && v.px > (STEPS[theme].find(([z]) => z === t.z)?.[1] ?? 0) * 0.3)).sort((a, b) => a.z - b.z);
      const full = want !== null && cover(want, v).every(([x, y]) => { const t = this.tiles.get(`${theme}/${want}/${x}/${y}`); return t && (calm || now - t.at > FADE); });
      for (const t of mine) {
        if (full && t.z !== want) continue; // all of what belongs at this height has come
        if (want !== null && t.z > want) { const over = this.tiles.get(`${theme}/${want}/${t.x >> (t.z - want)}/${t.y >> (t.z - want)}`); if (over && now - over.at > FADE) continue; } // (or a patch of finer streets stays in the middle)
        const o = project(latOf(t.y, t.z), lonOf(t.x, t.z)), a = project(latOf(t.y, t.z), lonOf(t.x + 1, t.z)), b = project(latOf(t.y + 1, t.z), lonOf(t.x, t.z));
        if (o[2] < 0 || Math.max(o[0], a[0], b[0], a[0] + b[0] - o[0]) < 0 || Math.min(o[0], a[0], b[0]) > v.w || Math.max(o[1], a[1], b[1]) < 0 || Math.min(o[1], a[1], b[1]) > v.h) continue;
        const k = calm ? 1 : Math.min(1, (now - t.at) / FADE), wide = Math.hypot(a[0] - o[0], a[1] - o[1]) / 4096, metres = (EARTH * 2 * Math.PI * Math.cos(latOf(t.y + 0.5, t.z) * D)) / 2 ** t.z / 4096;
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
