// WHAT A TOWN IS KNOWN BY. A dome or a tower at the end of a street tells in one second where one is, and so does the front of a great house seen over the square before
// it. The map tells which house that is by the number of languages that have a name for it; the streets that lead to it and the squares are on it too.
import type { ViewDoc } from '../load';
import { lie, tipOf } from './capitols';
import { within, type Plot, type Shape } from './plot';

/** `tips`: where it is tallest, and how tall it is there */
interface Great { x: number; z: number; high: number; wide: number; fame: number; name: string; tips: [x: number, z: number, high: number][]; ids: Set<string>; /** a capitol: its outline (capitols.ts) */ seat?: ArrayLike<number>; /** the draft's middle lies in it: somebody has asked for this very house */ asked?: true; /** a bridge: its outline */ span?: ArrayLike<number>; /** a house: its own */ plan?: ArrayLike<number>; /** in how many languages it has a name */ told?: number }
interface Wall { x: number; z: number; r: number; p: ArrayLike<number>; top: number; id: string }
type Stand = Pick<ViewDoc, 'x' | 'z' | 'yaw' | 'pitch'>;
type Found = ViewDoc & { worth: number };

const STREET = /^(pedestrian|living_street|residential|unclassified|tertiary|secondary|primary)$/, CARS = /^(trunk|primary|secondary|tertiary|residential|unclassified)$/;
const OPEN = /^(plaza|pedestrian|marketplace|square)$/, GRAND = /^(church|cathedral|basilica|chapel|monastery|religious|mosque|temple|shrine|synagogue|government|townhall|courthouse|library|museum|palace|civic|public|castle|parliament|theatre|tower|entertainment)$/;
const n0 = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0), HALF = 24 /* degrees from the middle of the picture to its upper edge (show.ts) */;

/** In how many languages somebody has written its name down. */
export const tongues = (s: Shape): number => { const m = /"common":\s*\{([^}]*)\}/.exec(String(s.props.names ?? '')); return m ? (m[1].match(/":\s*"/g) ?? []).length : 0; };

const middle = (p: ArrayLike<number>): [x: number, z: number, r: number] => {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
  return [(x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2];
};
/** The great houses round about, and whatever may stand before them. */
function known(plot: Plot): { greats: Great[]; walls: Wall[] } {
  const all = [...(plot.map.building ?? []), ...(plot.map.stood ?? []) /* (what one walks about under: made.ts) */], parts = new Map<string, Shape[]>(), greats: Great[] = [], walls: Wall[] = [];
  for (const s of plot.map.building_part ?? []) { const k = String(s.props.building_id ?? ''); if (k) (parts.get(k) ?? (parts.set(k, []), parts.get(k)!)).push(s); }
  for (const s of all) {
    if (s.kind !== 3 || !s.p.length || s.props.is_underground === true) continue;
    const p = s.p[0], id = String(s.props.id ?? s.id);
    if (Math.hypot(p[0], p[1]) > 900) continue;
    const [x, z, r] = middle(p), mine = (parts.get(id) ?? []).filter((q) => q.p[0]), name = String(s.props['@name'] ?? ''), dome = tipOf(plot, name, x, z), tall = (q: Shape): number => n0(q.props.height) || n0(q.props.num_floors) * 3.4, told = Math.max(tall(s), ...mine.map(tall));
    walls.push({ x, z, r, p, top: Math.max(6, Math.min(told || (plot.old && r > 5 ? 14 : 9), 40)) /* (an old town's houses have four floors and a roof where nobody has counted: Cologne's spires were to be seen over them on paper only) */, id });
    // (the map has Atlanta's at 29 metres, and only one language for it; it is drawn with its dome, and what the town is known by)
    if (dome && r > 20) { greats.push({ x, z, high: dome, wide: r, fame: 16, name, tips: [[x, z, dome]], ids: new Set([id]), seat: p }); continue; }
    const kind = [s.props.class, s.props.subtype].map((v) => String(v ?? '')), fame = Math.max(tongues(s), ...mine.map(tongues)), grand = kind.some((k) => GRAND.test(k));
    // (whoever types the Colosseum gets its very middle, and wants to see it: it goes before all that is more famous)
    const asked = fame > 3 && r > 4 && (within(s.p, 0, 0) || Math.hypot(x, z) < Math.max(12, 0.5 * r));
    // (a consulate has its country's name in every language there is)
    if (!asked && kind.some((k) => /embassy|consulate|diplomatic/.test(k)) || /konsolos|consulat|consolato|konsulat|embass|botschaft|embajad/i.test(name)) continue;
    if (!asked && (r < 9 || (grand ? fame < 2 && r < 22 : fame < 5))) continue;
    const high = told || Math.min(30, 8 + r * 0.6), tips = mine.filter((q) => tall(q) > 0.6 * high).map((q): [number, number, number] => { const [a, b] = middle(q.p[0]); return [a, b, tall(q)]; });
    greats.push({ x, z, high, wide: r, ...(asked && { asked, plan: p }), told: fame, fame: asked ? 60 : fame + (grand ? Math.max(0, Math.min(12, (high - 40) / 6)) : 0) /* (the dome of an American capitol has a name in two languages, and the whole state knows it) */, name, tips: tips.length ? tips : [[x, z, high]], ids: new Set([id]) });
  }
  // (nor does one see through a town's wall, which ramparts.ts raises: under Palma's one was to look at its cathedral, with the wall a step away)
  for (const s of plot.map.infrastructure ?? []) if (s.kind > 1 && /^(city|castle)_wall$/.test(String(s.props.class))) for (const p of s.p) for (let i = 2; i < p.length; i += 2) {
    const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], n = Math.ceil(Math.hypot(dx, dz) / 25); // (in short pieces: the ground runs up and down under it)
    if (Math.hypot(p[i], p[i + 1]) < 900) for (let k = 0; k < n; k++) { const q = [k / n, (k + 1) / n].flatMap((f) => [p[i - 2] + dx * f, p[i - 1] + dz * f]); walls.push({ x: (q[0] + q[2]) / 2, z: (q[1] + q[3]) / 2, r: Math.hypot(dx, dz) / n / 2 + 0.1, p: q, top: 8, id: '' }); }
  }
  // (a mall that lies round the foot of the Petronas Towers was not asked for: the best known one was)
  const asked = greats.filter((g) => g.asked).sort((a, b) => (b.told ?? 0) - (a.told ?? 0));
  for (const g of asked.slice(1)) { delete g.asked; g.fame = g.told ?? 0; }
  // (and whoever types a bridge stands on it, over the water, and wants to see it from the bank)
  for (const s of plot.map.infrastructure ?? []) {
    if (s.kind !== 3 || !s.p[0] || !/bridge|viaduct|aqueduct/.test(`${s.props.subtype} ${s.props.class}`) || (!within(s.p, 0, 0) && Math.hypot(s.p[0][0], s.p[0][1]) > 700)) continue;
    const [x, z, r] = middle(s.p[0]), name = String(s.props['@name'] ?? '');
    if (tongues(s) < 2 || !name || r < 12 || Math.hypot(x, z) > Math.max(30, 0.5 * r) || r > 330) continue;
    greats.push({ x, z, high: Math.max(9, Math.min(60, n0(s.props.height))), wide: r, fame: 60, name, tips: [[x, z, 9]], ids: new Set(), asked: true, span: s.p[0] });
  }
  return { greats, walls };
}
/** How far a spot lies from an outline. */
const near = (p: ArrayLike<number>, x: number, z: number): number => { let d = Infinity; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const dx = p[i] - p[j], dz = p[i + 1] - p[j + 1], t = Math.max(0, Math.min(1, ((x - p[j]) * dx + (z - p[j + 1]) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(p[j] + dx * t - x, p[j + 1] + dz * t - z)); } return d; };
/** The great house somebody looks at who stands on a spot that was chosen by hand. */
export function lookedAt(plot: Plot, v: ViewDoc): Pick<ViewDoc, 'great' | 'pitch'> {
  const a = (v.yaw * Math.PI) / 180, s = Math.sin(a), c = -Math.cos(a);
  let most = 0, got: Pick<ViewDoc, 'great' | 'pitch'> = { pitch: v.pitch };
  for (const g of known(plot).greats) { const x = g.x - v.x, z = g.z - v.z, d = Math.hypot(x, z), w = g.fame * Math.min(1, g.high / d / 0.5) ** 1.5; if (d > g.wide && d < 650 && (x * s + z * c) / d > 0.96 && w > most) { most = w; got = { great: spot(g, d < 110 ? 16 : 8), pitch: v.pitch < 6 ? v.pitch : /* (somebody already looks up at it) */ Math.max(v.pitch, tilt(rise(plot, g, v.x, v.z, plot.ground(v.x, v.z) + 1.62), 0)) }; } }
  return got;
}
/** Its tallest part, and how broad that is at most. */
function spot(g: Great, most: number): [number, number, number] { const [x, z] = g.tips.reduce((a, b) => (b[2] > a[2] ? b : a)); return [+x.toFixed(1), +z.toFixed(1), +Math.min(most, g.wide * 0.5).toFixed(1)]; }

/** How steeply one looks up to the top of it. */
const rise = (plot: Plot, g: Great, x: number, z: number, y: number): number => Math.max(...g.tips.map(([a, b, h]) => (Math.atan2(plot.ground(a, b) + h - y, Math.hypot(a - x, b - z)) * 180) / Math.PI));
/** All of it within the picture and a little sky over it: how far up one looks at what ends so many degrees up. */
const tilt = (up: number, least: number): number => +Math.max(least, Math.min(18, up + 2.5 - HALF)).toFixed(1);

/** The view to the greatest house there is: down a street that leads to it, or over the square before it. Null where there is none. `spoils`: how badly walls close by
 *  spoil a view; `flank`: how well houses stand along both sides of it; `shops`: where there are some; `under`: how well one stands on the ground of a spot, 0 in water. */
export function famous(plot: Plot, trees: number[][], spoils: (v: Stand, lookout?: boolean) => number, flank: (v: Stand) => number, shops: readonly (readonly [number, number])[], under: (x: number, z: number) => number): ViewDoc | null {
  const { greats, walls } = known(plot);
  if (!greats.length) return null;
  greats.sort((a, b) => b.fame - a.fame); greats.length = Math.min(greats.length, 14);
  // (who typed one house does not mean the greater one next door: Hagia Sophia showed the Blue Mosque)
  const one = greats.some((g) => g.asked), fame = (g: Great, more = 0): number => (one && !g.asked ? 0.6 : 1) * 1.2 * Math.log2(1 + Math.min(40, g.fame + more));
  /** Whether nothing stands before a far spot. */
  const free = (x: number, z: number, y: number, X: number, Z: number, Y: number, g: Great, by: Wall[]): boolean => {
    const dx = X - x, dz = Z - z, L = dx * dx + dz * dz;
    for (const w of by) {
      if (g.ids.has(w.id)) continue;
      const t = Math.max(0, Math.min(1, ((w.x - x) * dx + (w.z - z) * dz) / L));
      if (Math.hypot(w.x - x - dx * t, w.z - z - dz * t) > w.r || y + (Y - y) * t > plot.ground(w.x, w.z) + w.top + 12) continue;
      for (let i = 0, j = w.p.length - 2; i < w.p.length; j = i, i += 2) {
        const ax = w.p[j] - x, az = w.p[j + 1] - z, bx = w.p[i] - w.p[j], bz = w.p[i + 1] - w.p[j + 1], d = dx * bz - dz * bx;
        if (Math.abs(d) < 1e-6) continue;
        const u = (ax * bz - az * bx) / d, v = (ax * dz - az * dx) / d;
        if (u > 0.01 && u < 0.99 && v >= 0 && v <= 1 && y + (Y - y) * u < plot.ground(w.x, w.z) + w.top) return false;
      }
    }
    // (nor the hill it stands on: from the road below Atlanta's capitol one saw a bank of grass and the dome)
    for (let k = 1; k < 9; k++) if (plot.ground(x + 0.1 * k * dx, z + 0.1 * k * dz) > y + 0.1 * k * (Y - y) + 0.2) return false;
    return true;
  };
  /** How much crowns leave open of what lies so far off that way, and as wide as told for each metre of the way. */
  const leaves = (x: number, z: number, ux: number, uz: number, to: number, wide = 0.25, /** how fast the line rises that has to be free */ up = 0): number => {
    let shut = 0;
    for (const [X, Z, , r, h] of trees) { const f = (X - x) * ux + (Z - z) * uz; if (f > 1 && f < to && h > Math.max(3, 1.6 + up * f)) shut += Math.max(0, 1 - Math.abs((X - x) * uz - (Z - z) * ux) / (r + wide * f)) * Math.min(1, (3 * r) / f); }
    return Math.max(0.15, 1 - 0.6 * shut);
  };
  const yawOf = (ux: number, uz: number): number => +(((Math.atan2(ux, -uz) * 180) / Math.PI + 360) % 360).toFixed(1);
  let best: Found | null = null;

  // ---- down a street
  const ways = (plot.map.segment ?? []).filter((s) => s.kind === 2 && STREET.test(String(s.props.class ?? '')) && s.props['@name']);
  for (const s of ways) for (const p of s.p) {
    const at: [number, number][] = [];
    for (let i = 0; i + 3 < p.length; i += 2) { const L = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]), n = Math.max(1, Math.round(L / 12)); for (let k = 0; k < n; k++) at.push([p[i] + ((p[i + 2] - p[i]) * k) / n, p[i + 1] + ((p[i + 3] - p[i + 1]) * k) / n]); }
    at.push([p[p.length - 2], p[p.length - 1]]);
    for (const e of [1, -1]) for (let k = 0; k < at.length; k++) {
      const [x, z] = at[k], q = at[Math.max(0, Math.min(at.length - 1, k + 3 * e))], l = Math.hypot(q[0] - x, q[1] - z);
      if (l < 20 || Math.max(Math.abs(x), Math.abs(z)) > 470) continue;
      const sx = (q[0] - x) / l, sz = (q[1] - z) / l;
      for (const g of greats) {
        const [tx, tz] = g.tips.length > 1 ? g.tips.reduce((a, b) => (b[2] > a[2] ? b : a)) : g.tips[0], d = Math.hypot(tx - x, tz - z), ux = (tx - x) / d, uz = (tz - z) / d;
        if (d < 45 + g.wide * 0.7 || d > 650 || ux * sx + uz * sz < 0.985) continue;
        const y = plot.ground(x, z) + 1.62, up = rise(plot, g, x, z, y), across = (2 * Math.atan2(Math.min(g.wide, g.high) * 0.6, d) * 180) / Math.PI;
        if (up < 4) continue; // (a church at the foot of the hill)
        let worth = 1.15 * fame(g) * Math.min(1, up / 18) * Math.min(1, across / 7) * (up > 40 ? 0.4 : up > 33 ? 0.8 : 1); // (as large as it can be and still have sky over it: what fills a tenth of the picture is no landmark)
        if (worth < 2 || (best && worth <= best.worth)) continue;
        const foot = plot.ground(tx, tz), high = g.high;
        let seen = 0;
        const by = walls.filter((w) => { const f = (w.x - x) * ux + (w.z - z) * uz; return f > -w.r && f < d && Math.abs((w.x - x) * uz - (w.z - z) * ux) < w.r + g.wide * 0.4; });
        for (const a of [-0.25, 0.25]) for (const [h, k] of [[0.65, 0.2], [0.9, 0.3]]) seen += free(x, z, y, tx - uz * a * Math.min(g.wide, high), tz + ux * a * Math.min(g.wide, high), foot + high * h, g, by) ? k : 0; // (its crown before all)
        // (and as large as it can be: what looks over the roofs by a tenth of the picture's height is no landmark)
        let bare = 0;
        for (let k = 0.95; k > 0.1 && free(x, z, y, tx, tz, y + d * Math.tan((up * k * Math.PI) / 180), g, by); k -= 0.12) bare = up * (1.05 - k);
        seen *= Math.min(1, bare / 25) ** 0.8;
        worth *= Math.min(1, seen * 1.05) ** 1.5;
        if (worth < 2 || (best && worth <= best.worth)) continue;
        // (it stands a little to the side of the middle where the street bends to it)
        const v = { x: +x.toFixed(2), z: +z.toFixed(2), yaw: yawOf(ux + 0.6 * sx, uz + 0.6 * sz), pitch: tilt(up, 3.4) };
        const doors = shops.filter(([X, Z]) => { const f = (X - x) * sx + (Z - z) * sz; return f > 3 && f < 60 && Math.abs((X - x) * sz - (Z - z) * sx) < 24; }).length;
        worth *= leaves(x, z, ux, uz, Math.min(d, 140), (0.5 * Math.min(g.wide, high)) / d, (foot + 0.6 * high - y) / d) /* (the rows along the street frame it) */ * (0.4 + 0.6 * flank(v)) * (0.7 + 0.3 * Math.min(1, doors / 7)) * Math.max(0.2, 1 - spoils(v));
        if (best && worth <= best.worth) continue;
        best = { ...v, y: +y.toFixed(2), name: `Along ${String(s.props['@name'])}`, great: spot(g, 8), score: +worth.toFixed(2), worth };
      }
    }
  }

  // ---- over a square
  const squares = ['land_use', 'land', 'infrastructure'].flatMap((l) => plot.map[l] ?? []).filter((s) => s.kind === 3 && OPEN.test(String(s.props.class ?? s.props.subtype ?? '')) && s.p[0]);
  const roads = (plot.map.segment ?? []).filter((s) => s.kind === 2 && CARS.test(String(s.props.class ?? ''))).flatMap((s) => s.p);
  /** whether a road for cars runs right across the ground before one */
  const crossed = (x: number, z: number, ux: number, uz: number): boolean => roads.some((p) => { for (let i = 0; i + 3 < p.length; i += 2) { const a = p[i] - x, b = p[i + 1] - z, dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], D = ux * dz - uz * dx; if (Math.abs(D) < 1e-6) continue; const u = (a * dz - b * dx) / D, t = (a * uz - b * ux) / D; if (u > 2 && u < 36 && t >= 0 && t <= 1) return true; } return false; });
  for (const s of squares) {
    const p = s.p[0];
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, area = 0;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); area += (p[j] * p[i + 1] - p[i] * p[j + 1]) / 2; }
    if (Math.abs(area) < 900 || Math.max(Math.abs(x0), Math.abs(x1), Math.abs(z0), Math.abs(z1)) > 470) continue;
    const step = Math.max(6, Math.sqrt(Math.abs(area)) / 10), known = tongues(s), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R = Math.hypot(x1 - x0, z1 - z0) / 2;
    const mine = greats.filter((g) => Math.hypot(g.x - cx, g.z - cz) < R + 260 && (!best || fame(g, 0.5 * known) > best.worth));
    if (!mine.length) continue;
    const by = walls.filter((w) => Math.hypot(w.x - cx, w.z - cz) < R + 260 + w.r).sort((a, b) => b.r - a.r), beside = by.filter((w) => w.x + w.r > x0 - 4 && w.x - w.r < x1 + 4 && w.z + w.r > z0 - 4 && w.z - w.r < z1 + 4);
    for (let x = x0 + step / 2; x < x1; x += step) for (let z = z0 + step / 2; z < z1; z += step) {
      if (!within(s.p, x, z) || beside.some((w) => Math.hypot(w.x - x, w.z - z) < w.r + 4 && (within([w.p], x, z) || [[3, 0], [-3, 0], [0, 3], [0, -3]].some(([a, b]) => within([w.p], x + a, z + b))))) continue;
      const y = plot.ground(x, z) + 1.62;
      for (const g of mine) {
        const d = Math.hypot(g.x - x, g.z - z), off = d - g.wide * 0.7;
        if (off < 22 || d > 260) continue;
        const foot = plot.ground(g.x, g.z), up = rise(plot, g, x, z, y), across = (2 * Math.atan2(g.wide * 0.75, d) * 180) / Math.PI;
        // (as large as may be, and yet all of it in the picture)
        const size = Math.min(1, up / 24) * Math.min(1, across / 18) * (up > 40 ? 0.5 : up > 34 ? 0.85 : 1) * (across > 75 ? 0.6 : 1);
        let worth = fame(g, off < 150 ? 0.5 * known : 0) * size; // (and a famous square lends some of its name to the great house on it)
        if (worth < 1.2 || (best && worth <= best.worth)) continue;
        const ux = (g.x - x) / d, uz = (g.z - z) / d;
        let seen = 0;
        for (const a of [-0.45, 0, 0.45]) for (const [h, k] of [[0.3, 0.07], [0.6, 0.12], [0.87, 0.14333]]) seen += free(x, z, y, g.x - uz * a * g.wide - ux * g.wide * 0.3, g.z + ux * a * g.wide - uz * g.wide * 0.3, foot + g.high * h, g, by) ? k : 0; // (its towers over the houses are more than its door between them: Prague's Týn)
        worth *= seen ** 1.5 * leaves(x, z, ux, uz, off, 0.25, (foot + 0.4 * g.high - y) / d);
        if (worth < 1.2 || (best && worth <= best.worth)) continue;
        const v = { x: +x.toFixed(2), z: +z.toFixed(2), yaw: yawOf(ux, uz), pitch: tilt(up, 3) };
        // (a square behind the station has the same spires over it, and nothing of a town round it: Cologne's Breslauer Platz)
        const doors = shops.filter(([X, Z]) => { const f = (X - x) * ux + (Z - z) * uz; return f > 0 && f < 90 && Math.abs((X - x) * uz - (Z - z) * ux) < 12 + 0.9 * f; }).length;
        worth *= Math.max(0.2, 1 - spoils(v, true)) * (crossed(x, z, ux, uz) ? 0.7 : 1) * (0.4 + 0.6 * Math.min(1, doors / 8));
        if (best && worth <= best.worth) continue;
        best = { ...v, y: +y.toFixed(2), name: g.name ? `Over the square to ${g.name}` : 'Over the square', great: spot(g, 16), score: +worth.toFixed(2), worth };
      }
    }
  }
  const water = (x: number, z: number): boolean => under(x, z) === 0;
  // ---- up the walk to a capitol's front, its dome in the middle, a wing on either hand; or from wherever one sees best what was asked for
  // (after the avenue that ends in it, where there is one: Austin's Congress Avenue says more than the lawn)
  for (const g of greats) {
    if (!g.seat && !g.asked) continue;
    if (g.seat && best && best.name.startsWith('Along ') && best.worth >= 2 && spot(g, 8)[0] === best.great?.[0]) continue;
    const { way, long, deep } = lie(g.seat ?? g.span ?? g.plan ?? [-1, -1, 1, -1, 1, 1, -1, 1]), turn = Math.atan2(way[0], way[1]), by = walls.filter((w) => Math.hypot(w.x - g.x, w.z - g.z) < 3.4 * g.high + 2.2 * g.wide + w.r), foot = plot.ground(g.x, g.z), broad = g.seat ? long : 1.5 * g.wide;
    const from: [x: number, z: number, off: number][] = g.seat ? [[-way[1], way[0], deep], [way[1], -way[0], deep], ...(deep > 0.85 * long ? [[way[0], way[1], long], [-way[0], -way[1], long]] as [number, number, number][] : [])] : Array.from({ length: 32 }, (_, i) => [Math.sin(turn + (i * Math.PI) / 16), Math.cos(turn + (i * Math.PI) / 16), 2 * g.wide]);
    const d0 = g.seat ? Math.max(1.45 * g.high, 0.5 * deep + 40) : Math.max(1.3 * g.high, 1.15 * g.wide + 12), d1 = g.seat ? 2.7 * g.high : Math.min(460, Math.max(3.2 * g.high, 3 * g.wide + 30));
    for (const [ox, oz, off] of from) for (let d = d0; d < d1; d += g.seat ? 7 : Math.max(7, (d1 - d0) / 14)) for (const aside of g.seat ? [0, 5, -5] : [0]) {
      const x = g.x + ox * d - oz * aside, z = g.z + oz * d + ox * aside, stand = under(x, z);
      if (!stand || (g.span && near(g.span, x, z) < 9) || Math.max(Math.abs(x), Math.abs(z)) > 470 || by.some((w) => Math.hypot(w.x - x, w.z - z) < w.r + 4 && within([w.p], x, z))) continue;
      const y = plot.ground(x, z) + 1.62, up = rise(plot, g, x, z, y), l = Math.hypot(g.x - x, g.z - z), ux = (g.x - x) / l, uz = (g.z - z) / l, across = (2 * Math.atan2(g.wide * 0.75, l) * 180) / Math.PI;
      let worth = fame(g) * (up > 33 ? 0.8 : 1) * (g.seat ? Math.min(1, up / 24) : Math.min(1, Math.max(up / 24, across / 42)) * (across > 62 ? 0.7 : 1) * stand * (g.span ? (0.25 + 0.75 * Math.abs(ox * way[1] - oz * way[0])) * (water((g.x + x) / 2, (g.z + z) / 2) ? 1 : 0.4) : /* (what was built to be looked at lies square to the way up to it) */ 0.8 + 0.2 * Math.max(Math.abs(ox * way[0] + oz * way[1]), Math.abs(ox * way[1] - oz * way[0])) ** 60)), seen = 0;
      if (best && worth <= best.worth) continue;
      for (const a of [-0.3, 0, 0.3]) for (const [h, k] of [[0.25, 0.13333], [0.8, 0.2]]) seen += free(x, z, y, g.x - uz * a * broad - ux * (g.seat ? 0 : 0.3 * g.wide), g.z + ux * a * broad - uz * (g.seat ? 0 : 0.3 * g.wide), foot + g.high * h, g, by) ? k : 0;
      const v = { x: +x.toFixed(2), z: +z.toFixed(2), yaw: yawOf(ux, uz), pitch: tilt(up, g.seat ? 3 : 1) };
      worth *= seen ** 1.5 * leaves(x, z, ux, uz, d - 0.5 * off, 0.2, (foot + 0.4 * g.high - y) / l) * Math.max(0.2, 1 - spoils(v, true)) * (crossed(x, z, ux, uz) ? 0.8 : 1);
      if (best && worth <= best.worth) continue;
      best = { ...v, y: +y.toFixed(2), name: `Before ${g.seat ? `the ${g.name.replace(/^the /i, '')}` : g.name || 'it'}`, great: spot(g, 16), score: +worth.toFixed(2), worth };
    }
  }
  if (!best) return null;
  const { worth: _, ...view } = best;
  void _;
  return view;
}
