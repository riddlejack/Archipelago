// A name can stand for water: search for Lake Tahoe, and the map puts the name in the middle of it, twelve kilometers from anything to see. So whoever
// asks for a lake or a bay is set down on its shore: near the middle, and near a road, for that is where people go to look at it.
import type { MapTile, Theme } from './map-worker';

export type Tiles = (theme: Theme, z: number, x: number, y: number) => Promise<MapTile | null>;
/** What may be water where its name stands. */
export const WET = /lake|reservoir|\bsea\b|bay|strait|sound|gulf|fjord|lagoon|river|archipelago|^water$/;
/** Closer than this the shore is in sight anyway, metres. */
const NEAR = 250;

interface At { x: number; y: number }
const inside = (xy: Float32Array, starts: Uint32Array, p: At): boolean => {
  let odd = false;
  for (let k = 0; k < starts.length; k++) {
    const a = starts[k], b = k + 1 < starts.length ? starts[k + 1] : xy.length / 2;
    for (let i = a, j = b - 1; i < b; j = i++) {
      const x = xy[i * 2], y = xy[i * 2 + 1], u = xy[j * 2], v = xy[j * 2 + 1];
      if (y > p.y !== v > p.y && p.x < ((u - x) * (p.y - y)) / (v - y) + x) odd = !odd;
    }
  }
  return odd;
};
/** Points along lines, no farther apart than `gap`, but for those on the tile's own edge, where nothing ends but the tile. */
function along(xy: Float32Array, starts: Uint32Array, closed: boolean, gap: number): At[] {
  const out: At[] = [];
  for (let k = 0; k < starts.length; k++) {
    const a = starts[k], b = k + 1 < starts.length ? starts[k + 1] : xy.length / 2;
    for (let i = a; i < b; i++) {
      const j = i + 1 < b ? i + 1 : closed ? a : i, x = xy[i * 2], y = xy[i * 2 + 1], dx = xy[j * 2] - x, dy = xy[j * 2 + 1] - y, n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / gap));
      if ((dx === 0 && (x <= 0.002 || x >= 0.998)) || (dy === 0 && (y <= 0.002 || y >= 0.998))) continue;
      for (let m = 0; m < n; m++) { const p = { x: x + (dx * m) / n, y: y + (dy * m) / n }; if (p.x > 0.002 && p.x < 0.998 && p.y > 0.002 && p.y < 0.998) out.push(p); }
    }
  }
  return out;
}
const thin = (l: At[], most: number): At[] => { const by = Math.ceil(l.length / most); return by > 1 ? l.filter((_, i) => i % by === 0) : l; };
const nearest = (l: At[], p: At): { at: At | null; far: number } => { let at: At | null = null, far = Infinity; for (const q of l) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < far) { far = d; at = q; } } return { at, far }; };

/** The spot on the shore to stand on instead, or null where the point is on land, by a shore already, or too far out. */
export async function ashore(lat: number, lon: number, tiles: Tiles): Promise<{ lat: number; lon: number } | null> {
  const D = Math.PI / 180, wide = (z: number) => (40075017 * Math.cos(lat * D)) / 2 ** z;
  const world = (la: number, lo: number): At => ({ x: (lo + 180) / 360, y: (1 - Math.asinh(Math.tan(la * D)) / Math.PI) / 2 });
  const back = (p: At) => ({ lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * p.y))) / D, lon: p.x * 360 - 180 });
  const cut = async (z: number, w: At) => {
    const n = 2 ** z, x = Math.floor(w.x * n), y = Math.floor(w.y * n), [land, streets] = await Promise.all([tiles('land', z, x, y), tiles('streets', z, x, y)]);
    const wet = land?.sorts.find((s) => s.name === 'water'), gap = Math.max(30 / wide(z), 1 / 400);
    return { p: { x: w.x * n - x, y: w.y * n - y }, wet, shore: wet ? thin(along(wet.xy, wet.starts, true, gap), 900) : [], roads: thin((streets?.sorts ?? []).filter((s) => /^road/.test(s.name)).flatMap((s) => along(s.xy, s.starts, false, gap)), 1800), out: (q: At): At => ({ x: (q.x + x) / n, y: (q.y + y) / n }) };
  };
  const here = world(lat, lon);
  let to: At | null = null;
  for (const z of [13, 11, 9, 7]) {
    const t = await cut(z, here);
    if (z === 13 && !(t.wet && inside(t.wet.xy, t.wet.starts, t.p))) return null;
    if (!t.shore.length) continue;
    if (z === 13 && nearest(t.shore, t.p).far * wide(z) < NEAR) return null;
    // not the nearest rock in the water: a shore that a road leads to
    let best = Infinity;
    for (const s of t.shore) { const v = Math.hypot(s.x - t.p.x, s.y - t.p.y) + 2.5 * Math.min(0.4, nearest(t.roads, s).far); if (v < best) { best = v; to = t.out(s); } }
    break;
  }
  if (!to) return null;
  // and there, looked at closely, the road or path that comes nearest to the water
  const t = await cut(13, to), k = wide(13);
  let best = Infinity, spot: At | null = null;
  for (const s of t.shore) {
    const r = nearest(t.roads, s), v = Math.hypot(s.x - t.p.x, s.y - t.p.y) * k + 6 * Math.min(1500, r.far * k);
    if (v < best) { best = v; spot = r.at && r.far * k < 400 ? r.at : s; }
  }
  return back(spot ? t.out(spot) : to);
}
