// WHAT A COUNTRY'S OWN REGISTER KNOWS OF EACH HOUSE: the year it was built, its floors, what its walls and its roof are of. France and the Netherlands hand
// that to any browser, for nothing; elsewhere nobody does yet, and a house is chosen as before. Facts of the house alone are asked for: nobody's name, no
// price, no use of it. They are kept beside the map's houses, not mixed into its files.
import { ask } from '../ask';
import type { Frame } from './frame';
import { within, type Shape } from './plot';

export type Stuff = 'stone' | 'brick' | 'concrete' | 'wood';
export interface Known { x: number; z: number; year: number; floors: number; stuff: Stuff | ''; roof: '' | 'tile' | 'slate' | 'metal' }
/** metres out, each way: the houses one can walk up to */
const HALF = 480;
export const REGISTERS: Record<string, string> = { FR: 'BD TOPO, IGN', NL: 'Basisregistratie Adressen en Gebouwen, Kadaster' };

interface Feature { geometry: { coordinates: unknown } | null; properties: Record<string, unknown> }
/** the middle of an outline's first ring */
function middle(frame: Frame, f: Feature): [number, number] | null {
  let c = f.geometry?.coordinates;
  while (Array.isArray(c) && Array.isArray(c[0]) && Array.isArray((c[0] as unknown[])[0])) c = c[0];
  if (!Array.isArray(c) || c.length < 3) return null;
  let x = 0, z = 0, a = 0;
  const p = (c as number[][]).map(([lon, lat]) => frame.plan(lat, lon)), [ox, oz] = p[0];
  for (let i = 0; i < p.length; i++) { const [ax, az] = p[i], [bx, bz] = p[(i + 1) % p.length], w = (ax - ox) * (bz - oz) - (bx - ox) * (az - oz); a += w; x += (ax + bx - 2 * ox) * w; z += (az + bz - 2 * oz) * w; }
  return Math.abs(a) < 0.1 ? [ox, oz] : [ox + x / (3 * a), oz + z / (3 * a)];
}
const json = (url: string): Promise<{ features: Feature[]; links?: { rel: string; href: string }[] }> => ask(url, (r) => r.json() as Promise<{ features: Feature[]; links?: { rel: string; href: string }[] }>);

/** The land tax's two digits for a wall: 1 stone, 2 millstone, 3 concrete, 4 brick, 5 block, 6 wood, 9 other. */
const WALL: Record<string, Stuff> = { 1: 'stone', 2: 'stone', 3: 'concrete', 4: 'brick', 5: 'concrete', 6: 'wood' }, ROOF: Record<string, Known['roof']> = { 1: 'tile', 2: 'slate', 3: 'metal' };
const first = <T extends string>(v: unknown, of: Record<string, T>): T | '' => { for (const c of String(v ?? '')) if (of[c]) return of[c]; return ''; };

export async function registers(frame: Frame, cc: string): Promise<Known[]> {
  if (!(cc in REGISTERS)) return [];
  const [n, w] = frame.spot(-HALF, -HALF), [s, e] = frame.spot(HALF, HALF), box = (q: number): string => q.toFixed(5), out: Known[] = [];
  if (cc === 'FR') {
    const got = await json(`https://data.geopf.fr/wfs/ows?service=WFS&version=2.0.0&request=GetFeature&typeNames=BDTOPO_V3:batiment&outputFormat=application/json&srsName=EPSG:4326&count=4000&propertyName=date_d_apparition,materiaux_des_murs,materiaux_de_la_toiture,nombre_d_etages,hauteur,geometrie&bbox=${box(s)},${box(w)},${box(n)},${box(e)},urn:ogc:def:crs:EPSG::4326`);
    for (const f of got.features) {
      const q = f.properties, at = middle(frame, f), year = parseInt(String(q.date_d_apparition ?? '')) || 0, high = Number(q.hauteur ?? 0) || 0, /* (metres to its gutter; the floors come from the tax office, for homes alone) */ floors = Number(q.nombre_d_etages ?? 0) || (high > 2.4 ? Math.max(1, Math.round((high - 0.4) / 3.1)) : 0), stuff = first(q.materiaux_des_murs, WALL), roof = first(q.materiaux_de_la_toiture, ROOF);
      if (at && (year || floors || stuff || roof)) out.push({ x: at[0], z: at[1], year, floors, stuff, roof });
    }
  } else {
    let url: string | undefined = `https://api.pdok.nl/kadaster/bag/ogc/v2/collections/pand/items?bbox=${box(w)},${box(s)},${box(e)},${box(n)}&limit=1000&f=json`;
    for (let page = 0; url && page < 3; page++) {
      const got = await json(url);
      for (const f of got.features) { const at = middle(frame, f), year = Number(f.properties.bouwjaar ?? 0); if (at && year > 1000 && year < 2100) out.push({ x: at[0], z: at[1], year, floors: 0, stuff: '', roof: '' }); }
      url = got.links?.find((l) => l.rel === 'next')?.href;
    }
  }
  return out;
}

/** Writes on each of the map's houses what the register has of it, where the map itself says nothing; how many that were. */
export function enter(buildings: Shape[], known: Known[]): number {
  if (!known.length) return 0;
  const S = 24, cells = new Map<number, Known[]>(), key = (i: number, j: number): number => i * 65536 + j;
  for (const k of known) { const q = key(Math.floor(k.x / S), Math.floor(k.z / S)), l = cells.get(q); if (l) l.push(k); else cells.set(q, [k]); }
  let n = 0;
  for (const b of buildings) {
    if (b.layer !== 'building' || b.kind !== 3 || !b.p[0]) continue;
    const p = b.p[0]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
    if (x0 > HALF || x1 < -HALF || z0 > HALF || z1 < -HALF || x1 - x0 > 200 || z1 - z0 > 200) continue;
    // (of several under one roof the one that tells most, and of those the oldest)
    let best: Known | null = null; const tells = (k: Known): number => (k.year ? 1 : 0) + (k.floors ? 1 : 0) + (k.stuff ? 1 : 0);
    for (let i = Math.floor(x0 / S); i <= Math.floor(x1 / S); i++) for (let j = Math.floor(z0 / S); j <= Math.floor(z1 / S); j++) for (const k of cells.get(key(i, j)) ?? []) if (within(b.p, k.x, k.z) && (!best || tells(k) > tells(best) || (tells(k) === tells(best) && k.year && k.year < best.year))) best = k;
    if (!best) continue;
    n++;
    if (best.year) b.props['@year'] = best.year;
    if (best.stuff) b.props['@stuff'] = best.stuff;
    // (a height that somebody measured says it better)
    if (best.floors && !b.props.num_floors && !b.props.height) b.props.num_floors = best.floors;
  }
  return n;
}

/** Families of houses that nobody built before the middle of the last century, and those that go on through all of it; every other one is old. */
const MODERN = /modern infill|postwar brick|fifties plaster|flat concrete|panel slab|point block|glass|curtain wall|office (grid|ribbon)|slab edge|concrete grid|stone pier|painted (concrete|tower)|rendered tower|white brick|red brick (frame|tower)|frame and brick|sunny tower|banded|stalinka|suburb (house|brick)|korean flats|tokyo pencil|gulf/;
const ANY = /pavillon|dutch row house|british semi|funkis villa|german house|japan house|village villa|us house|italian stucco|shed|church|civic/;
export const era = (family: string): 'old' | 'modern' | '' => (MODERN.test(family) ? 'modern' : ANY.test(family) ? '' : 'old');
const BLOCK = /modern infill|postwar brick|fifties plaster|(flat|painted) concrete|panel slab|point block|office (grid|ribbon)|glass|curtain wall|slab edge|concrete grid|stone pier|(rendered|painted|sunny|apartment|red brick) tower|white brick|red brick frame|frame and brick|banded|korean|tokyo pencil|taiwan row|aegean block|walk-up|duka block|gulf/;
const HOUSE = /^(german house|ranch stucco|japan house|us house|tropical concrete|block and tin|unfinished brick|tin roof house|florida block|punjab house|funkis villa|british semi|italian stucco|pavillon|village villa|suburb house|suburb brick|texas brick|buff brick house|tube house|slender house|australian weatherboard|steppe house|dutch row house|prairie brick)$/;
/** What a passer-by would call it: an old house, or one built like it (0); flats, offices or shops of the last seventy years (1); a home or two of them (2). photocopy/looks.py's SORTS. */
export const sortOf = (family: string): 0 | 1 | 2 => (BLOCK.test(family) ? 1 : HOUSE.test(family) ? 2 : 0);

/** what each wall of the kits (photocopy/facades.py: 15 boards, 16 brick, 17 clapboard, 18 render, 19 cut stone) is worth to a house the register knows as this: render hides anything */
const AGAINST: Record<Stuff, Record<number, number>> = { stone: { 15: 2.5, 16: 2.5, 17: 2.5, 18: 0.5, 23: 1.5 }, brick: { 15: 2.5, 17: 2.5, 18: 1, 19: 2.5, 23: 1 }, concrete: { 15: 2, 16: 1, 17: 2, 19: 1.2 }, wood: { 16: 2.5, 18: 0.6, 19: 2.5, 23: 2.5 } };
/** Which walls that leaves open, of plaster, brick, wood, stone and metal: render goes over any. */
export const LEAVES: Record<Stuff, readonly number[]> = { stone: [1, 0, 0, 1, 0], brick: [1, 1, 0, 0, 0], concrete: [1, 0, 0, 0, 1], wood: [1, 0, 1, 0, 0] };
/** How badly a kit's house of that family and wall suits what the register says. */
export function unlike(says: { year: number; stuff: Stuff | '' }, time: ReturnType<typeof era>, wall: number): number {
  return (says.stuff ? AGAINST[says.stuff][wall] ?? 0 : 0) + (says.year && time && (time === 'modern' ? says.year < 1920 : says.year > 1960) ? 1.5 : 0);
}
