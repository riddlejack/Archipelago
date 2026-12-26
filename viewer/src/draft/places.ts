// WHO KEEPS WHICH HOUSE. The map's list of places is long and loose: a business is a dot some twenty metres off, a firm that closed ten years ago stands beside
// the one that took over its shop, and forty estate agents of one office are forty places. Here each is given its house, by its address and by a second map,
// and of those that claim one door the likeliest is put over it. What comes out are the same shapes as came in, fewer of them, each just before the wall it belongs to,
// so whoever reads the map's places (houses, first views, crowds, car parks) reads the truer list without knowing of it.
//
// A name is only ever put up that a shop paints over its own door. People's own names are left out: agents, doctors, whoever registered a firm at home.

import { discreet } from './given-names';
import { GONE, trade, untranslated } from './trade-words';
import type { CalledDoc } from '../load';
import { told, turn, within, type Shape } from './plot';

/** what a place is to the street: a shop by kind (facades.py's numbers), an office that may have a window (9), a public house with its name on it (10), or nothing one sees (-1) */
export const OFFICE = 9, PUBLIC = 10;
/** what a map's reader wrote to other readers, and no shop has over its door ("Inside courtyard", Cusco) */
const NOTE = /^(if (you|closed|open)|see (the|our)|ask (for|at)|enter (by|through|from|via)|entrance|go (to|through|up)|use the|look for)\b|\b(inside|in|through) (the )?(courtyard|patio|mall|gallery)$|\b(2nd|second|3rd|third|1st|first) floor$/i;
/** a cupboard for parcels, inside a shop of another name */
const LOCKER = /\b(lockers?|vinted go|packstation|paczkomat|inpost|amazon hub|pickup point|afhaalpunt|pakketautomaat)\b/i;

/** by the word for its kind, the finest there is first. The first line that fits wins. */
const KINDS: [number, RegExp][] = [
  [-1, /^(atm|rental_kiosk|package_locker|parking|parking_lot|public_restroom|ev_charging_station|street_art|sculpture_statue|monument|public_fountain|public_plaza|b2b_|manufacturer|wholesaler|supplier|warehouse|food_truck_stand|caterer|food_delivery|party_and_event_planning|condominium|apartment|holiday_rental_home|farm\b|dj_service|life_coach|fitness_trainer|home_health_care|home_cleaning|contractor|carpenter|handyman|mover|lottery_vendor|pet_sitting|dog_trainer|pet_breeder|online_shop|night_market|farmers_market)/],
  [-1, /^(bus|metro|light_rail|tram|taxi|transit|transport\w*|airport)_|(^|>)(event|festival)|manufactur/],
  [OFFICE, /^(public_relations|public_health|architect|architectural)|_designer$/],
  [PUBLIC, /place_of_worship|^(library|town_hall|courthouse|museum|art_museum|history_museum|science_museum|police_station|fire_station|train_station|hospital|school|elementary_school|middle_school|high_school|public_school|private_school|religious_school|college_university|theatre_venue|community_center|cultural_center|shrine|swimming_pool|cemetery)$/],
  [0, /restaurant|pizza|steakhouse|^(diner|bistro|cafeteria|sandwich_shop|tapas_bar|gastropub|food_court|casual_eatery|breakfast)/],
  [1, /^(cafe|bakery|coffee_shop|tea_room|bubble_tea_shop|smoothie_juice_bar|dessert_shop|ice_cream_shop|gelato_shop|donut_shop|candy_store|chocolatier|patisserie|internet_cafe|arcade)/],
  [2, /^(bar\b|pub\b|irish_pub|sake_bar|wine_bar|cocktail_bar|sports_bar|beer_bar|lounge|brewery|beer_garden|winery|hookah_bar|gay_bar|speakeasy|dance_club|liquor_store|beer_wine_spirits_store|music_venue|karaoke_venue|bar_tabac)/],
  [3, /grocery|convenience_store|butcher|fishmonger|produce_store|cheese_shop|delicatessen|specialty_foods|food_and_beverage_store|health_food_store|supermarket|frozen_foods|tobacco_shop|discount_store|warehouse_club/],
  [4, /clothing|fashion|shoe_store|jewelry_store|watch_store|luggage|leather_goods|bridal|lingerie|uniform|sportswear|department_store|boutique|linen_store|sewing_and_alterations|tailor/],
  [5, /hair|barber|beauty_salon|nail|spa$|day_spa|tanning|skin_care|tattoo|waxing|massage|personal_or_beauty_service|esthetician|foot_care/],
  [6, /pharmac|drugstore|eyewear|optometry|vision_or_eye|hearing_aid|laundr|laundromat|dry_cleaning|medical_supply|cosmetics|beauty_supply|vitamin/],
  [8, /^(bank|bank_or_credit_union|credit_union|post_office|hotel|hostel|inn|movie_theater|gym|yoga_studio|pilates_studio|boxing_gym|currency_exchange|money_transfer_service|casino|betting_center)$/],
  [7, /store$|shop$|_store>|florist|gallery|bookstore|market|second_hand|pawn_shop|pet_groomer|shoe_repair|electronics|phone_repair|bike_repair|key_and_locksmith|toys|printing|framing|furniture|sporting_goods|kiosk|newspaper|print_media$/],
  [OFFICE, /real_estate|travel_agent|travel_service|insurance|dental|dentist|orthodont|veterinar|attorney|legal|notary|accountant|tax_service|employment_agency|temp_agency|driving_school|language_school|funeral|physical_therapy|chiropract|clinic|architect|photography|financial|charity_organization|preschool|tutoring|music_school|dance_studio|martial_arts|car_rental|courier|shipping|interior_design|it_service|computer|optic|doctor|acupunct|medical|political_party_office/],
];
const kindOf = (finest: string, all: string): number => (KINDS.find(([, w]) => w.test(finest)) ?? KINDS.find(([, w]) => w.test(all)) ?? [trade(all) >= 0 ? trade(all) : -1])[0];
/** and by the second map's words */
const OF_SHOPS: [number, RegExp][] = [
  [1, /^(bakery|pastry|coffee|tea|confectionery|chocolate|ice_cream)$/], [2, /^(alcohol|wine|beverages)$/], [3, /^(supermarket|convenience|butcher|seafood|greengrocer|deli|cheese|farm|dairy|general|variety_store|health_food|tobacco|pasta|spices|frozen_food|food)$/],
  [4, /^(clothes|shoes|jewelry|watches|bag|boutique|fashion|fashion_accessories|tailor|fabric|leather|department_store|wool|sewing)$/], [5, /^(hairdresser|beauty|massage|tattoo|cosmetics_salon|nails|hairdresser_supply)$/],
  [6, /^(chemist|optician|hearing_aids|medical_supply|laundry|dry_cleaning|perfumery|cosmetics|nutrition_supplements)$/], [OFFICE, /^(travel_agency|estate_agent|funeral_directors|money_lender|insurance)$/], [-1, /^(vacant|car|car_repair|car_parts|trade|no|storage_rental|outpost|wholesale|mall|caravan|truck|boat)$/],
];
const AMENITY: Record<string, number> = { restaurant: 0, fast_food: 0, food_court: 0, cafe: 1, ice_cream: 1, bar: 2, pub: 2, biergarten: 2, nightclub: 2, pharmacy: 6, bank: 8, post_office: 8, cinema: 8, bureau_de_change: 8, hotel: 8, hostel: 8, guest_house: 8,
  dentist: OFFICE, doctors: OFFICE, clinic: OFFICE, veterinary: OFFICE, driving_school: OFFICE, language_school: OFFICE, social_facility: OFFICE, childcare: OFFICE,
  place_of_worship: PUBLIC, school: PUBLIC, library: PUBLIC, townhall: PUBLIC, courthouse: PUBLIC, police: PUBLIC, fire_station: PUBLIC, hospital: PUBLIC, theatre: PUBLIC, community_centre: PUBLIC, arts_centre: PUBLIC, college: PUBLIC, university: PUBLIC, kindergarten: PUBLIC, museum: PUBLIC };
/** The words the goods in a window go by (../goods.ts), where the second map says it otherwise. */
const SAID: Record<string, string> = { alcohol: 'liquor_store', clothes: 'clothing_store', shoes: 'shoe_store', books: 'bookstore', chemist: 'drugstore', gift: 'gift_shop', hairdresser: 'hair_salon', beauty: 'beauty_salon', jewelry: 'jewelry_store', optician: 'optical', toys: 'toy_store', butcher: 'butcher_shop', hardware: 'hardware_store', doityourself: 'hardware_store', mobile_phone: 'mobile_phone_store', travel_agency: 'travel_agent', estate_agent: 'real_estate' };

/** what has been worked out for a string stays, for as long as one draft is made: names are held against each other many times */
function kept<T>(f: (s: string) => T): (s: string) => T { const had = new Map<string, T>(); return (s) => { let v = had.get(s); if (v === undefined) { if (had.size > 20000) had.clear(); had.set(s, (v = f(s))); } return v; }; }
const loose = kept((s: string): string => s.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/ł/g, 'l').replace(/ß/g, 'ss').replace(/ø/g, 'o').replace(/['’`´]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim());
/** what says only that it is a street, whichever side of the name it stands on */
const WAYS = /^(st|street|saint|ave|avenue|av|rd|road|blvd|boulevard|bd|dr|drive|ln|lane|ct|court|pl|place|sq|square|hwy|highway|pkwy|ter|terrace|cir|way|rue|r|allee|chemin|impasse|quai|cours|strasse|str|weg|platz|straat|plein|laan|ul|ulica|al|aleja|aleje|plac|os|osiedle|rua|avenida|travessa|praca|alameda|calle|c|cl|plaza|paseo|via|viale|piazza|corso|vicolo|largo|the|de|du|des|la|le|les|d|l|da|do|dos|das|del|della|di|van|der|den|n|s|e|w|north|south|east|west)$/;
/** "Brüderstraße", "Brüderstr." and "BRUDERSTRASSE" are one street, and so are "R. Dr. Costa Leite" and "Rua Doutor Costa Leite". */
const SHORT: Record<string, string> = { doutor: 'dr', doctor: 'dr', professor: 'prof', coronel: 'cel', general: 'gen', marechal: 'mal', marechale: 'mal', marshal: 'mal', sankt: 'st', sainte: 'ste', santo: 'sto', major: 'maj', capitao: 'cap', monsenhor: 'mons', padre: 'pe', dom: 'd', swietej: 'sw', swietego: 'sw', najswietszej: 'nmp', najsw: 'nmp', mary: 'nmp' };
const streetWords = (s: string): string[] => loose(s).split(' ').map((w) => SHORT[w] ?? w.replace(/(str|strasse)$/, 'strasse')).filter(Boolean);
/** The words of a street that tell it from another one; all of them where none would be left. */
function core(words: string[]): string[] { const c = words.filter((w) => !WAYS.test(w)); return c.length ? c : words; }

/** What stands on a square for three weeks of the year, or has a tower instead of a shop window, though a map has it as a gallery or a place for music: "Prague Easter Market" stood over the door of a kiosk, beside "Old City Hall". */
const NO_SHOP = /\b(easter|christmas|xmas|flea|farmers'?|weekly) market\b|(weihnachts|oster|floh|wochen)markt|march(é|e) (de no(ë|e)l|aux puces)|mercat(o|ini?) di natale|mercad(o|illo) de navidad|jarmar(k|ek)|^((the|old|new|altes|neues|stary|nowy|star(á|a)|nov(á|a)|starom(ě|e)stsk(á|a)) )?((city|town) hall|rathaus|ratusz|radnice|h(ô|o)tel de ville|stadhuis|ayuntamiento|municipio)( .{0,14})?$|^torr[ei] (?!.*(bar\b|caf|risto|pizz|osteri|trattori|gelat))/iu; // (a tower is a sight or somebody's rooms)
/** companies' ends, and what no board says */
const FORM = /\b(inc|incorporated|llc|l l c|ltd|limited|corp|corporation|pvt|gmbh|mbh|ug|ohg|kg|gbr|e k|sarl|sas|sasu|eurl|sci|bv|b v|vof|v o f|nv|sp z o o|spolka|ltda|eireli|me|epp|s a|srl|llp|plc|co)\.?$/i;
/** How alike two names are to whoever stands before the shop: the same words but for what kind of shop it is. */
const COMMON = new Set('the and of de la le du des der die das und et restaurant restauracja restaurante cafe caffe bar pub shop store salon hotel ltd inc llc gmbh co hair pizzeria bistro market supermarket bank'.split(' '));
const ownWords = kept((s: string) => new Set(s.split(' ').filter((w) => w.length > 1 && !COMMON.has(w))));
interface Heard { P: string; own: Set<string>; /** a bit for each letter and each word in it: where one has a letter that the other has not it can't be part of it, and where they share no word's bit they share no word */ letters: number; words: number }
const bits = (all: Iterable<string>): number => { let m = 0; for (const w of all) { let h = 0; for (let i = 0; i < w.length; i++) h = (h * 31 + w.charCodeAt(i)) | 0; m |= 1 << (h & 31); } return m; };
const heard = kept((s: string): Heard => { const p = loose(s), P = p.replace(/ /g, ''), own = ownWords(p); return { P, own, letters: bits(P), words: bits(own) }; });
export function alike(a: string, b: string): boolean { return twins(heard(a), heard(b)); }
function twins(a: Heard, b: Heard): boolean {
  const both = a.letters & b.letters;
  if (both !== a.letters && both !== b.letters && !(a.words & b.words)) return false; // (nearly all of a city's shops, a million pairs)
  const { P, own: A } = a, { P: Q, own: B } = b;
  if (!P || !Q) return false;
  if (P === Q || (Math.min(P.length, Q.length) > 4 && (P.length > Q.length ? P.includes(Q) : Q.includes(P)))) return true;
  if (!A.size || !B.size) return false;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n === Math.min(A.size, B.size) || n >= 2 && n >= 0.6 * Math.max(A.size, B.size);
}

class Grid<T> {
  private readonly m = new Map<number, T[]>();
  constructor(private readonly s: number) {}
  put(t: T, x0: number, z0: number, x1 = x0, z1 = z0): void { for (let i = Math.floor(x0 / this.s); i <= Math.floor(x1 / this.s); i++) for (let j = Math.floor(z0 / this.s); j <= Math.floor(z1 / this.s); j++) { const k = i * 65536 + j, l = this.m.get(k); if (l) l.push(t); else this.m.set(k, [t]); } }
  near(x: number, z: number, r: number, f: (t: T) => void): void { for (let i = Math.floor((x - r) / this.s); i <= Math.floor((x + r) / this.s); i++) for (let j = Math.floor((z - r) / this.s); j <= Math.floor((z + r) / this.s); j++) this.m.get(i * 65536 + j)?.forEach(f); }
}

interface House { s: Shape; area: number; /** the box round it */ x0: number; z0: number; x1: number; z1: number }
interface Way { name: string; ax: number; az: number; bx: number; bz: number }
interface Door { x: number; z: number; words: string[]; core: string[]; number: string }
interface Claim {
  name: string; heard: Heard; word: string; kind: number; x: number; z: number; /** the likelier, the higher */ worth: number; /** both maps have it, or one that a person stood there for */ sure: boolean;
  street: string[] | null; number: string; house: House | null; /** how it came by its house */ by: 'address' | 'second' | 'dot'; above: boolean; s: Shape | null; /** the ways it says it is open, or not */ open: boolean; /** hearsay: most such shops have long gone */ faint: boolean;
}
/** What is known of the houses' doors, and by which map. */
export interface Told { /** what is no business and has no door on a street, but is seen for miles: lighthouses, as dots */ lights: Shape[]; /** the same shapes, in their places */ places: Shape[]; /** those of the public houses, by name */ names: CalledDoc[]; /** whether the map knows this town's shops well enough that a house without one has none */ known: boolean; count: { given: number; kept: number; second: number; address: number } }

const far = (x: number, z: number, ax: number, az: number, bx: number, bz: number): [number, number] => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return [Math.hypot(x - ax - dx * t, z - az - dz * t), t]; };

/** `given`: the first map's places. `doors`: its addresses. `second`: the places of another map, by its own words. */
export function settle(given: Shape[], doors: Shape[], second: Shape[], buildings: Shape[], segments: Shape[], reach: number, cc = ''): Told {
  const houses = new Grid<House>(24), ways = new Grid<Way>(48), byCore = new Map<string, Door[]>();
  for (const s of buildings) if (s.layer === 'building' && s.kind === 3 && s.props.is_underground !== true) {
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9; const p = s.p[0];
    for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); c = Math.max(c, p[i]); b = Math.min(b, p[i + 1]); d = Math.max(d, p[i + 1]); }
    if (c > -reach && a < reach && d > -reach && b < reach) houses.put({ s, area: Math.abs(turn(p)) / 2, x0: a, z0: b, x1: c, z1: d }, a, b, c, d);
  }
  for (const s of segments) if (s.kind === 2 && (s.props.subtype ?? 'road') === 'road') for (const p of s.p) for (let i = 0; i + 3 < p.length; i += 2) {
    const w: Way = { name: core(streetWords(String(s.props['@name'] ?? ''))).join(' '), ax: p[i], az: p[i + 1], bx: p[i + 2], bz: p[i + 3] };
    if (Math.max(Math.min(Math.abs(w.ax), Math.abs(w.bx)), Math.min(Math.abs(w.az), Math.abs(w.bz))) < reach + 60) ways.put(w, Math.min(w.ax, w.bx), Math.min(w.az, w.bz), Math.max(w.ax, w.bx), Math.max(w.az, w.bz));
  }
  for (const s of doors) if (s.kind === 1 && s.p[0] && s.props.street && s.props.number) {
    const words = streetWords(String(s.props.street)), c = core(words), key = `${c.join(' ')}`, d: Door = { x: s.p[0][0], z: s.p[0][1], words, core: c, number: loose(String(s.props.number)).replace(/ /g, '') };
    const l = byCore.get(key); if (l) l.push(d); else byCore.set(key, [d]);
  }
  const streets = [...byCore.keys()].filter((k) => k.length > 1).sort((a, b) => b.length - a.length), rank = new Map(streets.map((k, i) => [k, i])), tried = new Map<string, string | null>();
  /** Which of the town's streets a line of writing names, and the number beside it. */
  const read = (line: string): { street: string[]; number: string; doors: Door[] } | null => {
    const w = streetWords(line), flat = ` ${core(w).filter((q) => !/^\d/.test(q)).join(' ')} `, numbers = [...line.normalize('NFKC').matchAll(/(\d+)\s?((?:bis|ter)\b|[a-z](?![\p{L}\d]))?/giu)].map((m) => (m[1] + (m[2] ?? '')).toLowerCase());
    let key = tried.get(flat);
    if (key === undefined) { // (the longest that stands in it, word for word)
      const say = flat.slice(1, -1).split(' ');
      let least = Infinity;
      for (let i = 0; i < say.length; i++) for (let j = i, run = ''; j < say.length; j++) { run += (j > i ? ' ' : '') + say[j]; least = Math.min(least, rank.get(run) ?? Infinity); }
      key = streets[least] ?? null; tried.set(flat, key);
    }
    if (!key) return numbers.length ? { street: core(w.filter((q) => !/^\d/.test(q))), number: numbers[0], doors: [] } : null;
    const all = byCore.get(key)!, get = (n: string) => all.filter((d) => d.number === n);
    for (const n of numbers) { const d = get(n); if (d.length) return { street: key.split(' '), number: n, doors: d }; }
    for (const n of numbers) { const m = /^\d+/.exec(n)![0], d = all.filter((q) => /^\d+/.exec(q.number)?.[0] === m); if (d.length) return { street: key.split(' '), number: n, doors: d }; } // (12a, where the register knows only 12)
    // (or between its neighbours: 14 where there are a 12 and a 16)
    for (const n of numbers) {
      const v = parseInt(n), row = all.map((d) => ({ d, n: parseInt(d.number) })).filter((q) => q.n % 2 === v % 2 && Math.abs(q.n - v) <= 6).sort((a, b) => a.n - b.n), lo = row.filter((q) => q.n < v).pop(), hi = row.find((q) => q.n > v);
      if (lo && hi && Math.hypot(lo.d.x - hi.d.x, lo.d.z - hi.d.z) < 60) { const t = (v - lo.n) / (hi.n - lo.n); return { street: key.split(' '), number: n, doors: [{ ...lo.d, x: lo.d.x + (hi.d.x - lo.d.x) * t, z: lo.d.z + (hi.d.z - lo.d.z) * t }] }; }
    }
    return { street: key.split(' '), number: numbers[0] ?? '', doors: [] };
  };
  const houseAt = (x: number, z: number, r: number): House | null => {
    let got: House | null = null, least = r;
    houses.near(x, z, r, (h) => {
      if (got === h) return;
      const off = Math.max(h.x0 - x, x - h.x1, h.z0 - z, z - h.z1);
      if (off > 0 && off >= least) return;
      if (within(h.s.p, x, z)) { if (least > 0 || h.area < got!.area) { got = h; least = 0; } return; }
      if (!least) return;
      for (const p of h.s.p) for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, d = far(x, z, p[i], p[i + 1], p[j], p[j + 1])[0]; if (d < least) { least = d; got = h; } }
    });
    return got;
  };
  /** The spot just before the wall of a house that looks on its street, nearest to where the house's own dot lies. */
  const before = (h: House, x: number, z: number, street: string | null): [number, number, number] => {
    const p = h.s.p[0], walls: { i: number; dx: number; dz: number; L: number; d: number; t: number }[] = []; let best = 1e9, which = -1, at: [number, number, number] = [x, z, 0];
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length, dx = p[j] - p[i], dz = p[j + 1] - p[i + 1], L = Math.hypot(dx, dz);
      if (L < 1.5) continue;
      const [d, t] = far(x, z, p[i], p[i + 1], p[j], p[j + 1]);
      walls.push({ i, dx, dz, L, d, t });
    }
    // (the nearest first: a wall farther off than the best one's whole cost needs no look at the streets)
    for (const { i, dx, dz, L, d, t } of walls.sort((a, b) => a.d - b.d)) {
      if (d > best) break;
      const nx = dz / L, nz = -dx / L, mx = p[i] + dx * t, mz = p[i + 1] + dz * t;
      let own = 60, any = 60;
      ways.near(mx + nx * 12, mz + nz * 12, 30, (w) => {
        const [q, u] = far(mx + nx * 2, mz + nz * 2, w.ax, w.az, w.bx, w.bz), ox = w.ax + (w.bx - w.ax) * u - mx, oz = w.az + (w.bz - w.az) * u - mz;
        if (ox * nx + oz * nz < 0.55 * Math.hypot(ox, oz)) return;
        any = Math.min(any, q);
        if (street && w.name === street) own = Math.min(own, q);
      });
      const cost = d + (street ? 0.8 * own : 0) + 0.8 * any + (L < 3 ? 6 : 0);
      if (cost < best || (cost === best && i < which)) { best = cost; which = i; const e = Math.min(0.5, 1 / L), s = Math.max(e, Math.min(1 - e, t)); at = [p[i] + dx * s + nx * 0.7, p[i + 1] + dz * s + nz * 0.7, Math.atan2(nx, nz)]; }
    }
    return at;
  };

  // ---- the first map's own
  const claims: Claim[] = [], towns = new Set<string>(), shut: { heard: Heard; x: number; z: number }[] = [], ownName = new Set(segments.map((s) => loose(String(s.props['@name'] ?? ''))));
  for (const s of given) {
    if (s.kind !== 1 || !s.p[0]) continue;
    const { props: q } = s, [x, z] = s.p[0], name = untranslated(cc, String(q['@name'] ?? '').replace(/\s+/g, ' ').trim()), conf = Number(q.confidence ?? 0), status = String(q.operating_status ?? '');
    if (Math.max(Math.abs(x), Math.abs(z)) > reach || !name || name.length > 60 || conf < 0.3) continue;
    if (/closed/.test(status)) { shut.push({ heard: heard(name), x, z }); continue; }
    if (GONE.test(name) || LOCKER.test(name) || NOTE.test(name) || ownName.has(loose(name)) || /\bfestival\b|\b202\d\b/i.test(name)) continue;
    const taxon = told<{ primary?: string; hierarchy?: string[] }>(q, 'taxonomy'), word = (taxon?.primary ?? String(q.basic_category ?? q.category ?? '')).toLowerCase(), kind = kindOf(word, [...(taxon?.hierarchy ?? []), String(q.basic_category ?? '')].reverse().join('>').toLowerCase());
    if (kind !== PUBLIC && NO_SHOP.test(name)) continue;
    const from = (told<{ dataset?: string }[]>(q, 'sources') ?? []).map((v) => String(v.dataset)), register = from.some((v) => v === 'BrightQuery') && !from.some((v) => /meta|Foursquare|Microsoft|AllThePlaces|Uberall/.test(v));
    // (what only a register of firms knows is a firm's name, at times its owner's, at the address it was registered at)
    if (register && (FORM.test(loose(name)) || conf < 0.6)) continue;
    const address = told<{ freeform?: string; locality?: string; region?: string }[]>(q, 'addresses')?.[0], line = address?.freeform ?? '';
    if (address?.locality) { const l = loose(address.locality); for (const w of l.split(' ')) if (w.length > 2) towns.add(w); if (loose(name).endsWith(l) && loose(name).length <= l.length + 4) continue; } // (the town itself)
    const got = line ? read(line) : null, above = /\b(ste|suite|unit|fl|floor|flr|apt|room|rm|#|1st|2nd|3rd|etage|etg|og|pietro|piso|sala|andar)\b|[2-9]\s?(階|f\b|층)|#/i.test(line) && !/\b(ground|g\/f|1\s?階|1f)\b/i.test(line);
    const open = status === 'open', worth = conf + (open ? 0.25 : status ? 0 : -0.05) - (register ? 0.35 : 0) - (FORM.test(loose(name)) ? 0.3 : 0) - (from.length < 3 && from.includes('Foursquare') ? 0.2 : 0) - (above ? 0.15 : 0);
    let door: Door | null = null;
    for (const d of got?.doors ?? []) if (Math.hypot(d.x - x, d.z - z) < 260 && (!door || Math.hypot(d.x - x, d.z - z) < Math.hypot(door.x - x, door.z - z))) door = d;
    const house = door ? houseAt(door.x, door.z, 14) : null;
    claims.push({ name, heard: heard(name), word, kind, x: house && door ? door.x : x, z: house && door ? door.z : z, worth, sure: false, street: got?.street ?? null, number: got?.number ?? '', house, by: house ? 'address' : 'dot', above, s, open, faint: !open && (conf < 0.7 || from.every((v) => v === 'Foursquare' || v === 'Overture')) });
  }
  // ---- and the second's, whose dots were set in the right house by somebody who knows it
  const names: { name: string; word: string; x: number; z: number; house: House | null }[] = [], beside = new Grid<Claim>(48);
  for (const c of claims) beside.put(c, c.x, c.z);
  let filled = 0, met = 0;
  for (const s of second) {
    const { props: q } = s, [x, z] = s.p[0], shop = q.shop ? String(q.shop) : '', other = String(q.amenity ?? q.tourism ?? q.office ?? ''), name = String(q.name ?? '').trim();
    if (Math.max(Math.abs(x), Math.abs(z)) > reach || !name || name.length > 60 || GONE.test(name)) continue;
    const kind = shop ? (OF_SHOPS.find(([, w]) => w.test(shop)) ?? [7])[0] : AMENITY[other] ?? -1;
    if (kind < 0 || (kind !== PUBLIC && NO_SHOP.test(name))) continue;
    if (kind < 9) met++;
    const word = SAID[shop] ?? (shop || other), house = houseAt(x, z, 5);
    if (kind === PUBLIC) names.push({ name, word, x, z, house });
    let same: Claim | null = null;
    const me = heard(name);
    beside.near(x, z, 130, (c) => { if (c.by !== 'second' && twins(c.heard, me) && Math.hypot(c.x - x, c.z - z) < 130 && (!same || c.worth > same.worth)) same = c; });
    const c = same as Claim | null;
    if (c) {
      if (house) { c.x = x; c.z = z; c.house = house; c.by = 'second'; }
      if (c.kind !== kind) { c.kind = kind; c.word = word; }
      c.name = name.length <= c.name.length || name.length < 27 ? name : c.name; c.heard = heard(c.name); c.worth = Math.max(c.worth, 1.15); c.sure = true; c.above = false; c.faint = false;
      if (q.housenumber) c.number = loose(String(q.housenumber)).replace(/ /g, '');
    } else if (kind !== PUBLIC && !shut.some((q) => twins(q.heard, me) && Math.hypot(q.x - x, q.z - z) < 130)) { // (one map still has the bank that the other knows has closed)
      const n: Claim = { name, heard: me, word, kind, x, z, worth: 0.85, sure: false, street: null, number: q.housenumber ? loose(String(q.housenumber)).replace(/ /g, '') : '', house, by: 'second', above: false, s: null, open: false, faint: false };
      claims.push(n); filled++;
    }
  }
  // ---- the dot alone: whichever house it lies in or nearest to
  for (const c of claims) if (!c.house) c.house = houseAt(c.x, c.z, 20);
  // ---- one name is one shop; two of a chain stand farther apart than that
  claims.sort((a, b) => b.worth - a.worth);
  const stay: Claim[] = [], had = new Grid<Claim>(48);
  for (const c of claims) {
    if (c.kind < 0) continue;
    let twice = false;
    had.near(c.x, c.z, 90, (k) => { if (!twice && twins(k.heard, c.heard) && Math.hypot(k.x - c.x, k.z - c.z) < 90) twice = true; });
    if (twice) continue;
    if (c.kind === PUBLIC) { if (c.worth > 0.75 && !names.some((n) => twins(heard(n.name), c.heard) && Math.hypot(n.x - c.x, n.z - c.z) < 200)) names.push({ name: c.name, word: c.word, x: c.x, z: c.z, house: c.house }); continue; }
    if (c.worth < (c.kind === OFFICE ? 0.8 : 0.52)) continue;
    // (a shop registered in somebody's home: a small house with no other trade by it)
    had.put(c, c.x, c.z); stay.push(c);
  }
  // ---- who is behind the window: one shop to one number, and as many to a house as its street front has room for (shops.ts)
  const doorOf = new Map<string, Claim>(), at = new Grid<Claim>(48);
  for (const c of stay) at.put(c, c.x, c.z);
  // (Where people have mapped a town's shops themselves, a name nobody but one old list has is seldom there: of 219 such in six towns 12% were, against 64% of
  // those the shops keep up themselves. In Vendôme's main street, photographed in June 2026, all four had gone. The window stays, for a shop it mostly was.)
  const mapped = met > 40, held = new Set(stay.filter((c) => !c.faint && c.house).map((c) => c.house!.s.id));
  const out: Shape[] = [];
  for (const c of stay) {
    const hearsay = mapped && c.faint;
    if (hearsay && (c.kind === OFFICE || !c.house || held.has(c.house.s.id))) continue;
    if (!c.sure && c.by !== 'second' && c.house && c.house.area < 260 && (c.kind === OFFICE || c.kind > 3 && c.worth < 1.2)) {
      let round = 0;
      at.near(c.x, c.z, 70, (k) => { if (!round && k !== c && k.kind < 9 && Math.hypot(k.x - c.x, k.z - c.z) < 70) round++; });
      if (!round) continue;
    }
    const key = c.house && c.number ? `${c.house.s.id}/${c.number}` : '', first = key ? doorOf.get(key) : undefined;
    // (the likeliest has the door; the next one of another trade shares the front, if its map is sure of it, or else has the floor above)
    const under = !c.above && c.kind !== OFFICE && (!first || c.sure || (c.worth > 0.95 && c.open)) || (c.kind === OFFICE && !first && !c.above);
    if (key && !first && under) doorOf.set(key, c);
    // (nobody's whole name: then its trade is over the door, and an office has no board)
    const told_ = hearsay ? '' : discreet(c.name, c.word, towns), said = NOTE.test(told_) ? '' : told_;
    if (!said && c.kind === OFFICE) continue;
    const [x, z] = c.house ? before(c.house, c.x, c.z, c.street?.join(' ') ?? null) : [c.x, c.z];
    out.push({ layer: 'place', kind: 1, id: c.s?.id ?? `place/second/${out.length}`, p: [Float64Array.from([x, z])], props: { '@name': said, confidence: +Math.min(1, Math.max(0.56, c.worth)).toFixed(3), basic_category: hearsay ? '' : c.word, operating_status: 'open', kind: c.kind === OFFICE ? 8 : c.kind, ...(under ? {} : { above: true }), ...(c.house ? { house: c.house.s.id } : {}), worth: +c.worth.toFixed(3), by: c.by, ...(c.sure ? { sure: true } : {}) } });
  }
  const shops = out.filter((s) => !s.props.above && Math.hypot(s.p[0][0], s.p[0][1]) < 400).length;
  // ---- what a church or a school has on its own board; the nearest first, one to a house
  const signed = new Set<string>(), called: CalledDoc[] = [];
  for (const n of names.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))) {
    if (!n.house || signed.has(n.house.s.id) || n.name.length > 56 || n.name.length < 4 || Math.hypot(n.x, n.z) > 460) continue;
    signed.add(n.house.s.id);
    const [x, z, yaw] = before(n.house, n.x, n.z, null);
    called.push({ n: n.name, k: /worship|church|mosque|temple|synagogue|shrine|chapel|cathedral/.test(n.word) ? 'worship' : /school|college|university|kindergarten|education/.test(n.word) ? 'school' : 'civic', x: +x.toFixed(2), z: +z.toFixed(2), yaw: +yaw.toFixed(4) });
  }
  const lights = given.filter((s) => s.kind === 1 && s.p[0] && s.props.basic_category === 'lighthouse' && Number(s.props.confidence ?? 0) > 0.45 && !/closed/.test(String(s.props.operating_status ?? '')));
  return { lights, places: out, names: called, known: shops > 14, count: { given: given.length, kept: out.length, second: filled, address: claims.filter((c) => c.by === 'address').length } };
}
