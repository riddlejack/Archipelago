// FINDING A LIGHT ON THE MAP. The open map draws a lighthouse in one of five ways: the tower alone as a small round thing; the tower as a piece of the keepers' house; tower and
// house in one outline; the house alone, named or not; or nothing but a dot in the list of sights, or not even that, for a rock in the sea. This file takes a spot and all that the
// tiles hold round it and gives the record (site.ts) in each of these cases. The bench asks with the spot of the open catalogue; the page can ask with any dot the map calls a
// lighthouse (`beacons`), and gets the same record.
import { turn, within, type Shape } from '../plot';
import { middle, siteOf, type Known, type Site } from './site';

export const NAMED = /lighthouse|light station|leuchtt[uü]rm|leuchtfeuer|vuurtoren|vuurbaak|lichttoren|\bphare\b|\bfar(o|ol)?\b (de|del|di|do|da|des|d)\b|\bfaro\b|\bfanale\b|\blanterna\b|\bfarol\b|\bfar d|\bfyr(et|tårn|torn)?\b|\p{L}+fyr\b|majakka|\bbåk\b|tuletorn|latarnia morska|švyturys|\bbāka\b|svjetionik|фар\b|маяк|φάρος|灯台|燈塔|灯塔|등대|deniz feneri|\bfeneri\b|viti\b|منارة|\blight$/iu;
/** what only calls itself so, or belongs to one */
const HOUSE_OF = /hotel|hostal|hostel|restaurant|\bbar\b|caf[eé]|\bkaf|apart|museum shop|gift|\bshop\b|church|school|\binn\b|resort|parking|\bbus\b|camping|pizz|visitor|tea ?room|keeper|storehouse|oil house|fog signal|quarters|\broute\b|\brue\b|street|road/i;
const nameOf = (s: Shape): string => String(s.props['@name'] ?? '');
export const lit = (s: Shape): boolean => s.props.class === 'lighthouse' || (NAMED.test(nameOf(s)) && !HOUSE_OF.test(nameOf(s)));
/** The dots of the map that are lights: `place` and `infrastructure` alike. */
export const beacons = (map: Record<string, Shape[]>): Shape[] => [...(map.light ?? []), ...(map.place ?? []), ...(map.infrastructure ?? [])].filter((s) => s.kind === 1 && !!s.p[0] && (s.props.class === 'lighthouse' || (s.props.basic_category === 'lighthouse' && !HOUSE_OF.test(nameOf(s)))));

const area = (s: Shape): number => Math.abs(turn(s.p[0])) / 2;
const gap = (p: ArrayLike<number>, x: number, z: number): number => { let d = Infinity; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const dx = p[i] - p[j], dz = p[i + 1] - p[j + 1], t = Math.max(0, Math.min(1, ((x - p[j]) * dx + (z - p[j + 1]) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(p[j] + dx * t - x, p[j + 1] + dz * t - z)); } return d; };
const off = (s: Shape, x: number, z: number): number => (within([s.p[0]], x, z) ? 0 : gap(s.p[0], x, z));
const roundness = (s: Shape): number => { const p = s.p[0]; let l = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) l += Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1]); return (4 * Math.PI * area(s)) / (l * l || 1); };
const words = (t?: string | null): Set<string> => new Set((t ?? '').normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3 && !/^(lighthouse|light|phare|faro|farol|tower|leuchtturm|torre|turm|tour)$/.test(w)));

/** Whether a spot lies in the water, or on a rock no bigger than a tennis court; and which way the nearest open water is. */
export function seaAt(map: Record<string, Shape[]>, x: number, z: number): Site['sea'] {
  const water = (map.water ?? []).filter((s) => s.kind === 3 && /ocean|sea|bay|lake|river|strait|sound|physical|canal/.test(`${s.props.class} ${s.props.subtype}`)), land = (map.land ?? []).filter((s) => s.kind === 3 && /^(land|island|islet|peninsula|cape)$/.test(String(s.props.class))), dry = (a: number, b: number): boolean => land.some((s) => within(s.p, a, b)), wetAt = (a: number, b: number): boolean => water.some((s) => within(s.p, a, b)) && !dry(a, b);
  if (!water.length) return undefined;
  const on = land.filter((s) => within(s.p, x, z)), wet = on.length ? Math.max(...on.map((s) => area(s))) < 700 : wetAt(x, z);
  let vx = 0, vz = 0, d = Infinity;
  for (const r of [15, 30, 50, 80, 120, 180]) for (let k = 0; k < 24; k++) { const a = (k / 24) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); if (wetAt(x + c * r, z + s * r)) { vx += c / r; vz += s / r; d = Math.min(d, r); } }
  const l = Math.hypot(vx, vz); return d < Infinity ? { wet, x: l > 1e-3 ? vx / l : 0, z: l > 1e-3 ? vz / l : 0, d } : wet ? { wet, x: 0, z: 0, d: 0 } : undefined;
}

/** A small round outline for a light, or any lone tower, that is only a dot: as wide as such towers of that height are. */
export function pointSite(id: string, name: string, x: number, z: number, map: Record<string, Shape[]>, spot: (x: number, z: number) => [number, number], cc: string, known?: Known, kind = 'lighthouse'): Site {
  const high = known?.height && known.height > 2 && known.height < 100 ? known.height : 0, r = 1.5 + 0.052 * (high || 16), n = 16, p = new Float64Array(n * 2);
  for (let i = 0; i < n; i++) { p[i * 2] = x + r * Math.cos((i / n) * 2 * Math.PI); p[i * 2 + 1] = z + r * Math.sin((i / n) * 2 * Math.PI); }
  return { ...siteOf({ layer: 'building', kind: 3, p: [p], props: { class: kind, '@name': name }, id }, map, spot, cc, known), point: true };
}

/** The record of the light at a spot, whatever the map has of it. `known` what the catalogue says; `sure` false for a dot of the map nobody vouches for: then there must be more than the dot. */
export function lightSite(map: Record<string, Shape[]>, x: number, z: number, spot: (x: number, z: number) => [number, number], cc: string, known?: Known, id = 'light'): Site {
  const mine = words(known?.name ?? ''), all = [...(map.building ?? []), ...(map.building_part ?? [])].filter((s) => s.kind === 3 && s.p[0]?.length >= 6 && s.props.is_underground !== true), H = known?.height ?? 0;
  const around = all.filter((s) => s.layer === 'building' && area(s) > 20 && off(s, x, z) < 90).length;
  let best: Shape | undefined, most = -Infinity;
  for (const s of all) {
    const d = off(s, x, z), a = area(s), h = Number(s.props.height) || 0, k = `${s.props.class} ${s.props.subtype}`; if (d > 85 || a < 3 || a > 2500) continue;
    const named = lit(s), own = [...words(nameOf(s))].some((w) => mine.has(w)) && !HOUSE_OF.test(nameOf(s)), round = roundness(s) > 0.9 && s.p[0].length >= 14, tall = h > 7 && h > 1.35 * Math.sqrt(a), apart = /garage|shed|apartments|hotel|bunker|boathouse|roof|church|chapel|industrial|warehouse|toilets|monastery|castle/.test(k) || HOUSE_OF.test(nameOf(s));
    // (the catalogue's spots are rounded to a hundredth of a minute, some twenty metres; a name counts for more than nearness)
    const score = -d * 0.045 + (d === 0 ? 1.2 : 0) + (named ? 3 : 0) + (own ? 1.2 : 0) + (tall ? 2.2 : 0) + (round && a < 420 ? 2 : 0) + (H && h && Math.abs(h - H) < 0.2 * H ? 1.5 : 0) - (apart ? 3 : 0) - (a > 900 ? 1.5 : 0) - (/house|residential|detached|cabin/.test(k) && around > 6 && !named ? 1.6 : 0);
    if (score > most) { most = score; best = s; }
  }
  const sea = seaAt(map, x, z);
  // a plain house of no name is only the light's own if the spot is in it, or few others stand there and it is the likeliest of them; a tall light stands beside its houses rather than on one
  if (best && most < 1.5) { const own = (s: Shape): number => (/garage|shed|hotel|bunker|boathouse|roof|church|chapel|toilets/.test(`${s.props.class}`) || (nameOf(s) && !lit(s)) ? -9 : 0) - off(s, x, z) / 14 + Math.min(1.3, area(s) / 220);
    best = all.filter((s) => { const a = area(s), d = off(s, x, z); return s.layer === 'building' && a > 24 && a < 900 && (d < 1 || (d < 32 && around < 9 && H <= 20)) && own(s) > -4; }).sort((p, q) => own(q) - own(p))[0]; }
  if (best) {
    // a piece of a house of its own is given with the whole house; one that merely stands in a hall is taken by itself
    if (best.layer === 'building_part') { const [bx, bz] = middle(best.p[0]), whole = all.find((s) => s.layer === 'building' && within([s.p[0]], bx, bz)); if (whole && area(whole) < 900) best = whole; }
    const [bx, bz] = middle(best.p[0]); return { ...siteOf(best, map, spot, cc, known), sea: seaAt(map, bx, bz) ?? sea };
  }
  const dot = beacons(map).filter((s) => Math.hypot(s.p[0][0] - x, s.p[0][1] - z) < 70 && (!nameOf(s) || [...words(nameOf(s))].some((w) => mine.has(w)))).sort((p, q) => Math.hypot(p.p[0][0] - x, p.p[0][1] - z) - Math.hypot(q.p[0][0] - x, q.p[0][1] - z))[0];
  const [px, pz] = !known && dot ? [dot.p[0][0], dot.p[0][1]] : [x, z]; return { ...pointSite(id, known?.name ?? '', px, pz, map, spot, cc, known), sea };
}

/** A lone tower that is only a dot in the map's list of built things: null where there is none. */
export function towerSite(map: Record<string, Shape[]>, x: number, z: number, spot: (x: number, z: number) => [number, number], cc: string, known?: Known, id = 'tower'): Site | null {
  const s = (map.infrastructure ?? []).filter((q) => q.p[0] && (q.props.subtype === 'tower' || /tower|minaret|mast/.test(String(q.props.class)))).map((q) => { const [a, b] = q.kind === 3 ? middle(q.p[0]) : [q.p[0][0], q.p[0][1]]; return { q, a, b, d: Math.hypot(a - x, b - z) }; }).filter((q) => q.d < 60).sort((p, q) => p.d - q.d)[0]; if (!s) return null;
  if (s.q.kind === 3 && s.q.p[0].length >= 6) return siteOf(s.q, map, spot, cc, known);
  const h = Number(s.q.props.height) || known?.height; return pointSite(id, known?.name ?? nameOf(s.q), s.a, s.b, map, spot, cc, known ? { ...known, height: h } : undefined, String(s.q.props.class ?? 'tower'));
}
