// THE TOWN PAST THE NEAR MILE: every house the map has between the ones that are put up in full and the edge of the middle square, as a
// block of its own size, turned its own way. The map's coarser tiles have their outlines and nothing else (two megabytes for the 45,000
// of inner London, against fourteen for all that is known of them), so how high they are, what they are made of and what covers them is
// taken from the houses near by that are as large. A crooked outline becomes several blocks. ../afield.ts draws them.
import { dice, roadClass, told, turn, type Plot, type Shape } from './plot';

/** numbers to a block: x, the ground at its lowest corner, z, half its length, half its depth, its eaves over that ground, the ridge over the eaves, the way its length lies (two), and wall and roof colour as six numbers, and a number of its own (less than nought: no windows) */
export const EACH = 16;
/** no smaller than a shed, square metres; and no more blocks than this, the largest first */
const LEAST = 30, MOST = 60000;

type Ring = number[];
interface Box { x: number; z: number; a: number; b: number; ux: number; uz: number; area: number }

/** The part of a ring on one side of a line. */
function half(p: ArrayLike<number>, nx: number, nz: number, d: number): Ring {
  const out: Ring = [];
  for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) {
    const s = p[j] * nx + p[j + 1] * nz - d, t = p[i] * nx + p[i + 1] * nz - d;
    if (s > 0 !== t > 0) { const f = s / (s - t); out.push(p[j] + (p[i] - p[j]) * f, p[j + 1] + (p[i + 1] - p[j + 1]) * f); }
    if (t > 0) out.push(p[i], p[i + 1]);
  }
  return out;
}

/** The blocks that stand for an outline: one if it is near enough a rectangle, else those of its two halves. */
function boxes(rings: ArrayLike<number>[], out: Box[], deep = 0): void {
  const p = rings[0], n = p.length;
  let area = Math.abs(turn(p)) / 2;
  for (let i = 1; i < rings.length; i++) area -= Math.abs(turn(rings[i])) / 2;
  if (n < 6 || area < 8) return;
  let best = Infinity, ux = 1, uz = 0, lo = 0, hi = 0, l2 = 0, h2 = 0;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const dx = p[i] - p[j], dz = p[i + 1] - p[j + 1], d = Math.hypot(dx, dz);
    if (d < 2) continue;
    const u = dx / d, v = dz / d;
    let a = Infinity, b = -Infinity, c = Infinity, e = -Infinity;
    for (let k = 0; k < n; k += 2) { const s = p[k] * u + p[k + 1] * v, t = p[k + 1] * u - p[k] * v; if (s < a) a = s; if (s > b) b = s; if (t < c) c = t; if (t > e) e = t; }
    const size = (b - a) * (e - c);
    if (size < best) { best = size; if (b - a >= e - c) { ux = u; uz = v; lo = a; hi = b; l2 = c; h2 = e; } else { ux = -v; uz = u; lo = c; hi = e; l2 = -b; h2 = -a; } }
  }
  if (best === Infinity) return;
  const fill = area / best;
  if (fill < 0.74 && area > 160 && deep < 4) {
    const mid = (lo + hi) / 2, a = rings.map((r) => half(r, ux, uz, mid)).filter((r) => r.length >= 6), b = rings.map((r) => half(r, -ux, -uz, -mid)).filter((r) => r.length >= 6);
    if (a.length) boxes(a, out, deep + 1);
    if (b.length) boxes(b, out, deep + 1);
    return;
  }
  const s = (lo + hi) / 2, t = (l2 + h2) / 2, thin = Math.max(0.55, fill);
  out.push({ x: s * ux - t * uz, z: s * uz + t * ux, a: (hi - lo) / 2, b: ((h2 - l2) / 2) * thin, ux, uz, area });
}

/** What covers a flat roof (facts 50), as it looks from afar. */
const COVER: Record<number, [number, number, number]> = { 2: [0.42, 0.42, 0.42], 3: [0.27, 0.25, 0.22], 4: [0.5, 0.49, 0.47], 5: [0.28, 0.24, 0.2], 6: [0.33, 0.3, 0.26], 8: [0.62, 0.6, 0.56], 9: [0.13, 0.15, 0.08] };

/** `had`: the houses that stand already, by their ids. `seen`: outlines from the coarse tiles. `facts`, `stride`, `spans`: the near houses, as they were put up, and the space each fills. `tall`: the towers of the skyline, which stand already. */
export function afield(plot: Pick<Plot, 'frame' | 'ground'>, had: Set<string>, seen: Shape[], facts: Float32Array, stride: number, spans: Float32Array, tall: { x: number; z: number; r: number }[], from: number, to: number): Float32Array<ArrayBuffer> | null {
  const all: { s: Shape; area: number }[] = [];
  for (const s of seen) {
    if (s.kind !== 3 || !s.p.length || had.has(s.id)) continue;
    const p = s.p[0], n = p.length / 2;
    let x = 0, z = 0;
    for (let i = 0; i < p.length; i += 2) { x += p[i] / n; z += p[i + 1] / n; }
    const e = Math.max(Math.abs(x), Math.abs(z));
    if (e < from || e > to) continue;
    const area = Math.abs(turn(p)) / 2;
    if (area < LEAST || tall.some((t) => Math.abs(t.x - x) < t.r && Math.abs(t.z - z) < t.r)) continue;
    all.push({ s, area });
  }
  const n = facts.length / stride;
  if (!all.length || n < 12) return null;
  all.sort((a, b) => b.area - a.area);

  // the near houses by how large they are, each lot from the lowest to the highest
  const size = (a: number): number => Math.min(6, Math.max(0, Math.floor(Math.log2(Math.max(a, 1) / 45)))), lots: number[][] = Array.from({ length: 7 }, () => []), high = (i: number): number => facts[i * stride + 33] - facts[i * stride + 32];
  const order = Array.from({ length: n }, (_, i) => i).filter((i) => high(i) > 2.4 && high(i) < 60).sort((a, b) => high(a) - high(b));
  // (0.7: a house's share of the square round it, north up)
  for (const i of order) lots[size((spans[i * 8 + 5] - spans[i * 8 + 2]) * (spans[i * 8 + 7] - spans[i * 8 + 4]) * 0.7)].push(i);
  for (let k = 0; k < 7; k++) if (lots[k].length < 6) lots[k] = lots[k - 1]?.length ? lots[k - 1] : order;

  const out: number[] = [], made: Box[] = [];
  let count = 0;
  for (const { s, area } of all) {
    if (count >= MOST) break;
    made.length = 0;
    boxes(s.p, made);
    if (!made.length) continue;
    // houses of one row are of one age: half of what is drawn for each is drawn for the block it stands in
    const at = made[0], lot = lots[size(area)], cell = dice(Math.floor((at.x - plot.frame.corner[0]) / 64), Math.floor((at.z - plot.frame.corner[1]) / 64)), own = dice(s.id), f = lot[Math.min(lot.length - 1, Math.floor((0.12 + 0.76 * (cell * 0.55 + own * 0.45)) * lot.length))] * stride;
    const h = (facts[f + 33] - facts[f + 32]) * (0.94 + 0.12 * own), flat = facts[f + 50] > 0.5, roof = COVER[facts[f + 50]] ?? [facts[f + 4], facts[f + 5], facts[f + 6]];
    for (const b of made) {
      let y = Infinity;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) y = Math.min(y, plot.ground(b.x + b.ux * b.a * u - b.uz * b.b * v, b.z + b.uz * b.a * u + b.ux * b.b * v));
      const ridge = flat || b.b > 11 ? 0 : b.b * 0.72;
      out.push(b.x, y, b.z, b.a, b.b, Math.max(2.6, h - ridge * 0.6), ridge, b.ux, b.uz, facts[f], facts[f + 1], facts[f + 2], roof[0], roof[1], roof[2], own);
      count++;
    }
  }
  return count ? Float32Array.from(out) : null;
}

// ------------------------------------------------------------------------------------------------------------ and its bridges

const ACROSS: Record<string, number> = { motorway: 13, trunk: 12, primary: 11, secondary: 10, tertiary: 9, residential: 8, unclassified: 8, living_street: 7, pedestrian: 6, service: 5, footway: 3.4, path: 3, cycleway: 3.4, rail: 4.6 };
type Said = { values?: string[]; between?: [number | null, number | null] | null };
/** no shorter than this from bank to bank, metres, or nobody sees it from half a mile */
const SPAN = 30;

/** What the map says is a bridge and stands past the near square, whose own are roads-decks.ts's: slabs from bank to bank, with legs. */
export function crossings(plot: Plot, from: number, to: number): number[] {
  type End = { x: number; z: number; y: number; firm: boolean; to: [End, number][] };
  const ends = new Map<string, End>(), parts: { a: End; b: End; w: number; rail: boolean }[] = [], out: number[] = [], ground = new Set<string>(), key = (x: number, z: number): string => `${Math.round(x)}/${Math.round(z)}`;
  const end = (x: number, z: number): End => { const k = key(x, z); let e = ends.get(k); if (!e) ends.set(k, (e = { x, z, y: 0, firm: false, to: [] })); return e; };
  for (const s of plot.map.segment ?? []) {
    if (s.kind !== 2) continue;
    const rail = s.props.subtype === 'rail', w = ACROSS[rail ? 'rail' : roadClass(s)], flags = (told<Said[]>(s.props, rail ? 'rail_flags' : 'road_flags') ?? []).filter((f) => f.values?.includes('is_bridge'));
    if (!w) continue;
    for (const p of s.p) {
      const at = [0];
      for (let i = 2; i < p.length; i += 2) at.push(at[at.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]));
      const L = at[at.length - 1], over = (m: number): boolean => flags.some((f) => !f.between || ((f.between[0] ?? 0) <= m && (f.between[1] ?? 1) >= m));
      if (L < 1) continue;
      const cuts = [...new Set([...at, ...flags.flatMap((f) => (f.between ? [(f.between[0] ?? 0) * L, (f.between[1] ?? 1) * L] : []))])].sort((a, b) => a - b), spot = (d: number): [number, number] => { let i = 1; while (i < at.length - 1 && at[i] < d) i++; const f = (d - at[i - 1]) / Math.max(1e-6, at[i] - at[i - 1]); return [p[i * 2 - 2] + (p[i * 2] - p[i * 2 - 2]) * f, p[i * 2 - 1] + (p[i * 2 + 1] - p[i * 2 - 1]) * f]; };
      for (let i = 1; i < cuts.length; i++) {
        if (cuts[i] - cuts[i - 1] < 0.05) continue;
        const [ax, az] = spot(cuts[i - 1]), [bx, bz] = spot(cuts[i]);
        if (!over((cuts[i] + cuts[i - 1]) / 2 / L)) { ground.add(key(ax, az)); ground.add(key(bx, bz)); continue; }
        const a = end(ax, az), b = end(bx, bz), d = Math.hypot(bx - ax, bz - az);
        if (a === b) continue;
        a.to.push([b, d]); b.to.push([a, d]);
        parts.push({ a, b, w, rail });
      }
    }
  }
  // whatever hangs together is one bridge: it lies on the ground where a road goes on from it, and evenly between
  const seen = new Set<End>(), long = new Map<End, number>();
  for (const [k, e] of ends) { e.y = plot.ground(e.x, e.z); e.firm = ground.has(k); }
  for (const e of ends.values()) {
    if (seen.has(e)) continue;
    const all = [e];
    seen.add(e);
    for (const q of all) for (const [t] of q.to) if (!seen.has(t)) { seen.add(t); all.push(t); }
    const firm = all.filter((q) => q.firm), most = Math.max(...(firm.length ? firm : all).map((q) => q.y));
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const q of all) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); if (!q.firm) q.y = most; }
    // (an end that is cut off by the edge of what was fetched hangs over the water, and is no end)
    for (let k = 0; k < 80; k++) for (const q of all) if (!q.firm && q.to.length > 1) { let y = 0, w = 0; for (const [t, d] of q.to) { y += t.y / d; w += 1 / d; } q.y = y / w; }
    for (const q of all) long.set(q, Math.hypot(x1 - x0, z1 - z0));
  }
  for (const { a, b, w, rail } of parts) {
    if (long.get(a)! < SPAN) continue;
    const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(d / 40)), ux = (b.x - a.x) / d, uz = (b.z - a.z) / d;
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n, x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f, y = a.y + (b.y - a.y) * f + 0.4, e = Math.max(Math.abs(x), Math.abs(z));
      if (e < from || e > to) continue;
      out.push(x, y - 0.3, z, d / n / 2 + 0.3, w / 2, 0.3, 0, ux, uz, 0.2, 0.19, 0.175, ...(rail ? [0.13, 0.12, 0.105] : [0.1, 0.1, 0.1]), -1);
      const low = plot.ground(x, z);
      if (y - low > 3.5 && d / n > 12) out.push(x, low, z, 1.1, w * 0.36, y - low - 1.6, 0, ux, uz, 0.2, 0.19, 0.175, 0.2, 0.19, 0.175, -1);
    }
  }
  return out;
}
