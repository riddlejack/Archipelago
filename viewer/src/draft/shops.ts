// THE SHOPS OF A DRAFT: which of its house fronts keep which. places.ts has said who is in which house; here they are set along its front in the order they
// stand in, and what the map doesn't know is guessed only where it knows few of a town's shops.
import { dress } from '../chains';
import { BUSTLE } from './crowds';
import { WALLED } from './fronts';
import { Cells, type Lot } from './houses';
import { FRONT, roll, type Edge, type House } from './houses-raise';
import { dice, type Plot } from './plot';
import { boardOf, keeping, tenants, trade, windowed, worded } from './trade-words';

/** metres out to which a house can have a shop */
const NEAR = 900;
/** what a trade's sign is painted in: photocopy/facades.py's own */
const FASCIA = ['6b1f1a 1f2a24 2a211b 8a4a1c 18181a', 'e3d7bd 3b2a20 2f4a44 d8c4a4 7a4a30', '17261f 1a1a1d 3a1c18 22303f', '1f5a34 a5261d d9a21b 1d4a7a', '141416 e6e3dc 2b2b2d 8a7a68', 'caa9a4 2a2a2c e6e0d4 5a7a7a', '1d3a6a 1f5a4a a5261d e6e3dc', '22303f 7a5a2c 2f4a3a 4a2030 c9b48c', '1a1a1d 3a2c1e 22303f'].map((s) => s.split(' '));
const PLAIN = 'd8d4c8 b9b6ae 8d9194 55585a 2b2b2d 6a4a36 e6e3dc 7d8f99 2f4a55 7a2f28'.split(' ');

/** the word for what is no shop at all among them: the door of the house, its gate, a window with bars (facade.ts, `homely`) */
export const NO_SHOP = 'home';
/** where the old towns are Spain's in America */
const SPANISH = /^(MX|PE|CO|EC|BO|PY|VE|GT|HN|NI|SV|CU|DO|PA)$/;
export interface Shop { n: string | null; k: number; c: string; /** the map knows who has it */ known?: boolean; /** what the map calls it */ t?: string; /** who has the floors over this wall's shops */ up?: string[] }
/** Shops: those the map names, on the house they are in or at the front nearest to where it puts them; and others where the map knows of few. */
export function trades(plot: Plot, made: House[], owner: Lot[]): Shop[] {
  interface Front { h: House; e: Edge; have: { u: number; name: string; kind: number; t?: string }[]; up: string[]; seed: number; lot: Lot }
  const cells = new Cells<Front>(16), fronts: Front[] = [], out: Shop[] = [], of = new Map<string, Front[]>();
  made.forEach((h, i) => {
    if (h.far > 1 || h.hung || h.open || h.light || h.use === 'church' || h.use === 'mosque' || h.use === 'temple' || h.use === 'civic' || h.use === 'shed' || owner[i].from > 0.5) return;
    h.edges.forEach((e, j) => {
      if (e.face !== FRONT || e.wet || e.beside > h.ground + 3 || e.L < 2.8) return;
      const f: Front = { h, e, have: [], up: [], seed: (owner[i].seed + j * 977) | 0, lot: owner[i] }, id = owner[i].s.id, mine = of.get(id);
      fronts.push(f);
      if (mine) mine.push(f); else of.set(id, [f]);
      for (let u = 4; u < e.L + 8; u += 8) cells.add(e.x + e.dx * Math.min(u, e.L), e.z + e.dz * Math.min(u, e.L), f);
    });
  });
  const room = (f: Front): boolean => f.have.length < Math.max(1, Math.min(30, Math.floor(f.e.L / 4.2))), reach = ({ e }: Front, x: number, z: number): [number, number] => { const u = Math.min(e.L, Math.max(0, (x - e.x) * e.dx + (z - e.z) * e.dz)); return [Math.hypot(x - e.x - e.dx * u, z - e.z - e.dz * u), u]; };
  const places = (plot.map.place ?? []).filter((s) => windowed(s) || s.props.above).sort((a, b) => Number(b.props.worth ?? b.props.confidence) - Number(a.props.worth ?? a.props.confidence));
  for (const { p, props: q } of places) {
    const [x, z] = p[0], t = String(q.basic_category ?? q.category ?? '').toLowerCase(), kind = Number(q.kind ?? trade(t)), name = String(q['@name']) || (q.above ? '' : worded(plot.kit.cc, t, dice(`${x} ${z}`)) ?? '');
    if (!name && q.above) continue;
    if (Math.hypot(x, z) > NEAR) continue;
    // (its own house's front before any other's; and where that is taken up, the one beside it, which the map often holds as one house with it)
    let best = 1e9, f = null as Front | null, at = 0, over = null as Front | null;
    const see = (c: Front, more: number): void => { const [d, u] = reach(c, x, z); if (d + more >= best || d > 60) return; if (!q.above && room(c)) { best = d + more; f = c; at = u; } else over ??= c; };
    for (const c of of.get(String(q.house ?? '')) ?? []) see(c, 0);
    if (!f && !q.above) cells.near(x, z, 24, (c) => { if (reach(c, x, z)[0] < (q.house ? 9 : 22)) see(c, 4); });
    if (f) (f as Front).have.push({ u: at, name, kind, t }); else if (over && (over as Front).up.length < 12) (over as Front).up.push(name);
  }
  // Where life is lived in the street every other ground floor is a shop, one roller shutter beside the next, though the map has heard of few of them;
  // elsewhere, houses between shops mostly have one as well. But in a town whose shops are on the map a house without one has none: at most a window with
  // nothing over it, as one shop in ten or so has. (Three signs in four were made up in Soest and Hexham, whose own shops were all known.)
  const lively = plot.living === 'city' && BUSTLE.test(plot.kit.cc), known = !!plot.known && !lively, row = known && plot.old, among = keeping(plot), kept = new Map<string, Cells<[number, number]>>(), apart = lively ? 25 : 55, keep = (t: string, x: number, z: number): void => { let c = kept.get(t); if (!c) kept.set(t, (c = new Cells(apart))); c.add(x, z, [x, z]); };
  for (const { have, e } of fronts) for (const { name, t, u } of have) if (name && t) keep(t, e.x + e.dx * u, e.z + e.dz * u);
  const stand = fronts.flatMap(({ have, e }) => have.map(({ u }): [number, number] => [e.x + e.dx * u, e.z + e.dz * u]));
  for (const f of fronts) {
    const { h, e, lot } = f, whole = lot.group === lot.s.id, own = dice(lot.s.id, 'shop'); // (fronts.ts leaves the wall away by the same draw)
    if (!f.have.length && e.L >= 3 && (h.kit.use !== 'tower' || (lively && h.eave - h.ground < 34)) && (whole ? own : roll(f.seed, 3)) < among(lot.s)) f.have.push({ u: e.L / 2, name: '', kind: [7, 7, 3, 4, 6, 0, 1][Math.floor(roll(f.seed, 2) * 7)] });
    if (!f.have.length) {
      // the kit's house shows whether such a house has a shop; along quiet streets only some do
      // (and where the shops are known, only what was built to have one, among them: its window is there, whosever it is)
      // (between shops the map does know, in such a town, stands no house with windows shut on the pavement but one in eight: Nashik's plain white ones did)
      const mx = e.x + (e.dx * e.L) / 2, mz = e.z + (e.dz * e.L) / 2, amid = lively && e.L >= 3 && h.kit.use !== 'tower' && stand.reduce((n, [x, z]) => n + Number(Math.hypot(x - mx, z - mz) < 32 + e.L / 2), 0) > 1;
      if (amid ? roll(f.seed, 1) > 0.88 : known ? h.kit.use !== 'shop' || e.L < 3 || !stand.some(([x, z]) => Math.hypot(x - e.x - (e.dx * e.L) / 2, z - e.z - (e.dz * e.L) / 2) < 34 + e.L / 2) : !h.kit.front[4] || e.L < 3 || (whole && plot.living === 'city' && WALLED(plot.kit.cc) ? own * 2 : roll(f.seed, 1)) > (h.kit.where === 'centre' ? 0.6 : 0.3)) continue;
      f.have.push({ u: e.L / 2, name: '', kind: [7, 7, 3, 4, 6, 0, 1][Math.floor(roll(f.seed, 2) * 7)] });
    }
    const [from, to] = e.seen ?? [0, e.L], W = to - from; // (the rest of it stands behind the house next door)
    const units = Math.min(31, Math.max(f.have.length, Math.round(W / (lively ? (plot.old && SPANISH.test(plot.kit.cc) ? 4.6 : 3.7) : row ? 6.4 : known ? 13 : 6)), 1)), slot: ({ name: string; kind: number; t?: string } | null)[] = Array.from({ length: units }, () => null);
    for (const s of f.have.sort((a, b) => a.u - b.u)) {
      const want = Math.min(units - 1, Math.max(0, Math.floor(((s.u - from) / W) * units)));
      let free = -1;
      for (let i = 0; i < units; i++) if (!slot[i] && (free < 0 || Math.abs(i - want) < Math.abs(free - want))) free = i;
      slot[free] = s;
    }
    // a shop's floor lies at the higher end of its front, or a street that climbs along it runs over its window; the lower end stands on a foot
    const up = Math.max(e.ga, e.gb) + 0.05 - h.ground;
    if (up > 0.02 && up < 1.4 && !lot.part) { h.ground += up; h.eave += up; h.facts[32] = h.ground; h.facts[34] = Math.max(h.facts[34], h.ground - 0.55); }
    e.shops = units; e.shop = out.length; h.facts[11] = 1;
    if (plot.living === 'city') f.up.push(...tenants(plot.kit.cc, units, Math.round((h.eave - h.ground) / 3.4) - 1, f.up.length, (k) => roll(f.seed, 400 + k)));
    // (behind a guild's front on the great square is a shop or a café, and it is open: four steel shutters stood in a row under the Dukes of Brabant)
    const guild = /^guild/.test(f.h.kit.family);
    let last = '';
    slot.forEach((s, q) => {
      // whom the map does not name has the trade over the door, most of them
      // (and never a trade that somebody nearby has already: three butchers in one short street are none)
      const x = e.x + e.dx * (from + (W * (q + 0.5)) / units), z = e.z + e.dz * (from + (W * (q + 0.5)) / units), held = (t: string): boolean => { let is = false; kept.get(t)?.near(x, z, apart, ([a, b]) => { is ||= Math.hypot(a - x, b - z) < apart; }); return is; };
      // (on the famous streets of an old center one shop stands beside the next, and the map has heard of half: half of the rest say what they sell, never whose
      // they are; the others are no shops, but the house's own door and a barred window. Krakow had one museum over twenty meters and an empty board beside it)
      let word = !s?.name && !s?.t && roll(f.seed, 60 + q) < (guild ? 0.94 : !known ? (plot.old ? 0.72 : 0.96) : row ? 0.42 : 0) ? boardOf(plot.kit.cc, (k) => roll(f.seed, 100 + q * 7 + k)) : null;
      for (let j = 1; word && j < 6 && (word.name === last || held(word.t)); j++) word = boardOf(plot.kit.cc, (k) => roll(f.seed, 100 + j * 1009 + q * 7 + k));
      const shut = !s?.name && plot.old && SPANISH.test(plot.kit.cc) && roll(f.seed, 900 + q) < 0.45; // (one ground floor in three there is a house's gate and nothing else)
      const name = s?.name || (word && !shut && word.name !== last ? word.name : null), kind = s?.t ? s.kind : word?.kind ?? s?.kind ?? f.have[0].kind, t = shut ? NO_SHOP : s?.t ?? word?.t ?? (!name && plot.old && e.L > 5 && !/^guild/.test(f.h.kit.family) /* (behind a guild's front on the square there is a café or a shop, never a blank wall) */ ? NO_SHOP : undefined), pot = name ? FASCIA[Math.min(8, kind)] : PLAIN;
      last = name ?? '';
      if (!s?.name && name && t) keep(t, x, z);
      out.push({ ...(s?.name || guild ? { known: true } : {}), n: name, k: kind, c: dress(name)?.board ?? `#${pot[Math.floor((name ? dice(name) : roll(f.seed, 30 + q)) * pot.length)]}`, ...(t ? { t } : {}), ...(!q && f.up.length ? { up: f.up } : {}) });
    });
  }
  return out;
}
