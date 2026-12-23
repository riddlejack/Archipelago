// Who sounds how, where and when: which call each kind of animal has and how loud it is, what is heard and never seen (owls, crickets,
// cicadas, frogs, more singers in the wood), and what sirens, horns and bells a country has. The animals that are here are the world's own
// (doc.life); the rest is what is usual for such a place, month, hour and warmth. Levels are decibels at ten metres.
import type { WorldDoc } from './load';

export interface Says {
  call: readonly string[]; db: number;
  /** seconds from one call to the next, for one of them in its best hour */ every: number;
  /** when: a song is for the early morning and the spring; a call for the day; night for the night */ when: 'song' | 'call' | 'night' | 'rut' | 'any';
  /** it sits in a tree if there is one */ perch?: boolean;
}
const S = (call: string, db: number, every: number, when: Says['when'], perch = false): Says => ({ call: call.split(' '), db, every, when, perch });

/** By name first, then by the shape of its body; the first that fits is taken. Vultures, pelicans, giraffes and their like say nothing worth the name. */
const NAMED: [RegExp, Says | null][] = [
  [/ring-billed|black-headed|silver gull|kittiwake/, S('gull-small gull-small gull-ha', 70, 9, 'call')], [/skua|gull|fulmar/, S('gull-mew gull-mew gull-long gull-ha', 75, 11, 'call')],
  [/raven/, S('raven', 74, 16, 'call')], [/American crow/, S('caw', 73, 12, 'call', true)], [/house crow|pied crow|large-billed|collared crow/, S('kaa', 72, 9, 'call', true)], [/rook/, S('rook', 71, 8, 'call', true)], [/chough/, S('chough', 70, 8, 'call')],
  [/nutcracker/, S('nutcracker', 70, 22, 'call', true)], [/Australian magpie/, S('carol', 72, 14, 'song', true)], [/hooded crow|carrion crow/, S('kraa', 73, 12, 'call', true)],
  [/Steller's jay/, S('jay', 71, 16, 'call', true)], [/plush-crested/, S('chow', 70, 14, 'call', true)], [/magpie/, S('magpie', 70, 18, 'call', true)],
  [/wood pigeon/, S('woodpigeon', 62, 40, 'song', true)], [/collared dove/, S('collared', 62, 30, 'song', true)], [/turtle dove/, S('purr', 58, 14, 'song', true)], [/laughing|spotted dove/, S('laughing', 60, 14, 'song', true)], [/zebra dove/, S('zebradove', 60, 15, 'song', true)], [/crested pigeon/, S('whoop', 58, 20, 'song', true)], [/pigeon|dove/, S('pigeon', 55, 11, 'call')],
  [/tree sparrow/, S('treesparrow', 60, 5, 'call', true)], [/rufous-collared/, S('rufous', 66, 11, 'song', true)], [/white-crowned/, S('whitecrown', 67, 10, 'song', true)], [/sparrow/, S('sparrow', 62, 3.2, 'call', true)], [/junco/, S('junco', 64, 11, 'song', true)], [/chaffinch/, S('chaffinch', 68, 11, 'song', true)],
  [/American robin/, S('cheerily', 68, 10, 'song', true)], [/European robin/, S('robin', 65, 9, 'song', true)], [/black redstart/, S('redstart', 65, 12, 'song', true)], [/blue tanager|accentor/, S('warble', 63, 12, 'song', true)],
  [/^blackbird/, S('blackbird', 70, 9, 'song', true)], [/Brewer/, S('creak', 64, 8, 'call', true)], [/blue rock|wheatear/, S('blackbird warble', 65, 14, 'song')], [/mockingbird/, S('mocker', 70, 9, 'song', true)], [/kiskadee/, S('kiskadee', 73, 12, 'call', true)],
  [/brown-eared/, S('shriek', 74, 10, 'call', true)], [/bulbul/, S('bulbul', 68, 9, 'song', true)], [/honeyeater|miner/, S('miner', 70, 8, 'call', true)], [/red-winged starling/, S('spreeoo', 70, 11, 'call')], [/starling/, S('starling', 66, 9, 'song', true)], [/myna/, S('myna', 69, 8, 'call', true)],
  [/fairywren/, S('reel', 64, 10, 'song')], [/wagtail|tyrant/, S('wagtail', 62, 7, 'call')], [/kookaburra/, S('kookaburra', 80, 70, 'song', true)],
  [/macaw/, S('macaw', 82, 16, 'call')], [/parakeet/, S('parakeet', 74, 6, 'call', true)], [/galah/, S('galah', 74, 8, 'call')], [/kea\b/, S('kea', 77, 15, 'call')], [/cockatoo/, S('cockatoo', 84, 18, 'call')],
  [/Egyptian goose|greylag|upland/, S('greylag', 74, 13, 'call')], [/goose/, S('honk', 77, 9, 'call')], [/whistling duck/, S('whistduck', 70, 10, 'call')], [/eider/, S('eider', 66, 12, 'call')], [/great northern diver/, S('loon', 78, 45, 'any')], [/mallard|black duck|yellow-billed|spot-billed/, S('quack', 69, 14, 'call')], [/Muscovy|merganser|mute|black swan/, null], [/swan/, S('swan', 74, 16, 'call')],
  [/moorhen|waterhen/, S('moorhen', 68, 18, 'any')], [/coot/, S('coot', 68, 9, 'call')], [/oystercatcher/, S('oystercatcher', 76, 12, 'any')], [/lapwing/, S('lapwing', 74, 11, 'any')], [/plover/, S('plover', 66, 12, 'call')],
  [/red-tailed/, S('redtail', 77, 50, 'call')], [/buzzard|harrier/, S('buzzard', 73, 35, 'call')], [/bald eagle|white-bellied|white-tailed eagle/, S('bald', 73, 40, 'call')], [/eagle/, S('yelp', 70, 60, 'call')], [/osprey/, S('osprey', 72, 28, 'call')], [/red kite/, S('redkite', 71, 30, 'call')], [/black kite/, S('blackkite', 71, 22, 'call')], [/caracara/, S('rattle', 70, 45, 'call')],
  [/night heron/, S('coot', 68, 30, 'night')], [/heron|egret/, S('heron', 68, 70, 'any')], [/guineafowl/, S('guinea', 76, 12, 'call')], [/weka/, S('weka', 74, 40, 'any')], [/snowcock|ptarmigan/, S('grouse', 68, 25, 'any')], [/ibis/, S('ibis', 66, 20, 'call')], [/marabou|ostrich|vulture|condor|pelican|frigate|puffin/, null],
  [/elk$/, S('bugle', 86, 60, 'rut')], [/red deer|sika/, S('roar', 82, 45, 'rut')], [/bison/, S('grunt', 70, 25, 'call')], [/yak/, S('grunt', 64, 40, 'call')], [/wildebeest/, S('gnu', 68, 6, 'call')], [/zebra/, S('zebra', 74, 50, 'call')], [/camel/, S('camel', 72, 50, 'call')], [/sheep|goat|ibex/, S('baa', 70, 10, 'call')], [/cow|cattle|buffalo/, S('moo', 76, 28, 'call')], [/horse/, S('snort snort neigh', 70, 45, 'call')],
  [/ground squirrel/, S('gopher', 68, 15, 'call')], [/squirrel/, S('squirrel', 66, 30, 'call', true)], [/marmot|groundhog/, S('marmot', 78, 40, 'call')], [/fox/, S('fox', 74, 60, 'night')], [/jackal|coyote/, S('howl', 80, 70, 'night')], [/dog/, S('bark', 76, 22, 'any')], [/cat$/, S('meow', 60, 90, 'any')], [/macaque/, S('monkey', 68, 14, 'call')], [/boar/, S('grunt', 62, 30, 'any')], [/sea lion/, S('sealion', 80, 7, 'any')], [/seal$/, S('seal', 72, 20, 'any')],
];
const SHAPED: Record<string, Says> = { tern: S('tern', 73, 6, 'call'), gannet: S('gannet', 74, 7, 'call'), swift: S('swift', 70, 7, 'call'), swallow: S('swallow', 63, 6, 'call'), stork: S('stork', 72, 35, 'call'), flamingo: S('flamingo', 68, 5, 'call'), cormorant: S('cormorant', 62, 40, 'call'), penguin: S('penguin', 76, 14, 'call'), finch: S('warble', 63, 9, 'song', true), thrush: S('bulbul', 66, 10, 'song', true) };
export function says(name: string, form: string): Says | null {
  const n = NAMED.find(([re]) => re.test(name));
  return n ? n[1] : SHAPED[form] ?? null;
}

const EUROPE = 'AD AL AT BA BE BG BY CH CY CZ DE DK EE ES FI FR GB GR HR HU IE IS IT LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SK SM UA VA XK'.split(' '), LATIN = 'AR BO BR CL CO CR CU DO EC GT HN MX NI PA PE PR PY SV UY VE'.split(' ');
/** Lands whose churches ring, and whose towers tell the hour. */
const RINGS = new Set([...EUROPE, ...LATIN, 'US', 'CA', 'AU', 'NZ', 'PH', 'AM', 'GE', 'ZA', 'NA', 'AO', 'MZ', 'KE', 'UG', 'RW', 'GH', 'ET', 'MG', 'CV']);
/** (temples ring too, but not the hours, and a call to prayer is not for a machine to sing) */
const CHURCH = /church|cathedral|basilica|chapel|abbey|minster|priory|kirche|\bdom\b|münster|kirke|kyrka|kirkko|\bkerk|église|eglise|notre-dame|sacré|chiesa|duomo|iglesia|catedral|parroquia|capilla|templo de|igreja|\bsé\b|kościół|kosciol|katedra|kostel|chrám|templom|crkva|biserica|собор|церковь|храм|церква|ναός|εκκλησία/i;
/** those called after a saint and no more; and what else is called after one, or is a church and rings nothing */
const SAINT = /^(st|ste|saint|sainte|san|santa|santo|são|sankt|sint|our lady|nuestra señora|nossa senhora)\b(?! (francisco|jos[eé]|diego|antonio))/i, OTHER = /mosque|synagogue|buddhist|scientist|jehovah|hospital|school|college|university|hotel|house|station|library|hall$|building|terminal|office|park|center|centre|tower|apartment|residence/i;
const TOWER = /clock tower|elizabeth tower|big ben|belfry|beffroi|campanile|rathaus|city hall|town hall|hôtel de ville|ayuntamiento|municipio|radnice|ratusz|ferry building/i;
export interface Tower { name: string; x: number; y: number; z: number; church: boolean }
export function towers(doc: WorldDoc): Tower[] {
  if (!RINGS.has((doc.place.cc ?? '').toUpperCase())) return [];
  return doc.labels.flatMap((l) => { const church = (CHURCH.test(l.name) || SAINT.test(l.name)) && !OTHER.test(l.name); return l.kind === 'building' && (church || TOWER.test(l.name)) ? [{ name: l.name, x: l.x, y: l.y, z: l.z, church }] : []; }).filter((t) => Math.hypot(t.x, t.z) < doc.rings[0].half * 1.5 + 900);
}

/** What a siren there does: rises and falls, or goes between two notes (Hz, Hz, seconds on each). */
const TWO: Record<string, string> = { FR: 'two:435:488:0.55', MC: 'two:435:488:0.55', DE: 'two:440:585:0.75', AT: 'two:440:585:0.7', CH: 'two:450:600:0.6', IT: 'two:466:622:0.5', NL: 'two:375:500:0.6', BE: 'two:440:554:0.7', JP: 'two:960:770:0.65', PT: 'two:440:587:0.6', LU: 'two:440:585:0.7' };
export const siren = (cc: string, luck: number): string => `siren:${TWO[cc] ?? (luck < 0.7 ? 'wail' : 'yelp')}`;
/** Horns a minute, about, in the middle of a town by day. */
const HOOT: Record<string, number> = { IN: 16, PK: 13, BD: 16, NP: 11, EG: 14, VN: 13, NG: 9, LB: 7, IR: 5, PE: 6, ID: 4, PH: 4, CN: 2.5, TR: 3, MX: 3, BR: 1.6, IT: 1.8, GR: 1.8, FR: 1, ES: 1, US: 1.3, GB: 0.4, JP: 0.12, DE: 0.3, CH: 0.12, NO: 0.1, SE: 0.1, FI: 0.1, DK: 0.15, NL: 0.25, SG: 0.3, KR: 0.7 };
export const hoots = (cc: string, town: string): number => (HOOT[cc] ?? 1.2) * (cc === 'US' && /new york|brooklyn|manhattan|bronx|queens/i.test(town) ? 3.5 : 1);
/** The share of cars without an engine running at town speeds, about, where and when the world is. */
const PLUG: Record<string, number> = { NO: 0.33, IS: 0.2, SE: 0.14, DK: 0.14, NL: 0.11, CN: 0.13, CH: 0.08, DE: 0.06, GB: 0.06, FR: 0.06, US: 0.05, KR: 0.05, JP: 0.14 };
export const electric = (cc: string, year: number, kind: string): number => (year < 2012 ? 0 : kind === 'scooter' ? (cc === 'CN' ? 0.95 : cc === 'TW' ? 0.12 : 0.1) : kind === 'taxi' ? (cc === 'CN' ? 0.8 : 0.4) : kind === 'bus' ? (cc === 'CN' ? 0.8 : cc === 'NL' || cc === 'DK' ? 0.35 : 0.1) : kind === 'motorcycle' || kind === 'rickshaw' ? 0.03 : (PLUG[cc] ?? 0.02) * (/California/.test(cc) ? 3 : 1)) * Math.min(1, Math.max(0, (year - 2012) / 12));

// ---------------------------------------------------------------- heard and not seen

/** How things are when somebody listens. */
export interface Air { lat: number; lon: number; cc: string; /** 1 to 12, as the north would have it */ month: number; /** the sun's height, degrees, and whether it is rising */ sun: number; rising: boolean; /** degrees C */ warm: number; wet: number; wind: number; /** 0 to 1: trees near, open grass near; metres to fresh water */ wood: number; grass: number; pond: number; town: number }
export const within = (m: number, a: number, b: number): boolean => (a <= b ? m >= a && m <= b : m >= a || m <= b);

/** How ready they are to be heard at this hour: 1 is as told in `every`, more at daybreak. */
export function ready(when: Says['when'], a: Air): number {
  const hush = (a.wet > 1.5 ? 0.25 : a.wet > 0.3 ? 0.6 : 1) * (a.wind > 9 ? 0.5 : 1), tropic = Math.abs(a.lat) < 24, day = a.sun > -4 ? 1 : 0;
  if (when === 'any') return 0.7 * hush;
  if (when === 'night') return a.sun < -5 ? 1 : 0;
  if (when === 'rut') return within(a.month, 9, 10) ? (a.sun < 12 ? 1.4 : 0.5) : 0;
  if (when === 'call') return (a.sun < -7 ? 0.02 : a.sun < -2 ? 0.3 : a.sun < 12 ? 0.9 : 0.65) * hush;
  const spring = tropic || within(a.month, 3, 7) ? 1 : a.month === 2 || a.month === 8 ? 0.4 : 0.12;
  return day || a.sun > -6 ? spring * hush * (a.sun < 9 ? (a.rising ? 3 : 1.8) : a.sun > 45 ? 0.6 : 1) : 0;
}

/** Those who sing in the trees and hedges here besides the ones that are drawn. */
export function singers(a: Air): string[] {
  const { cc, lon } = a;
  if (a.wood < 0.12) return [];
  if (EUROPE.includes(cc)) return ['blackbird', 'robin', 'warble', 'chaffinch', 'woodpigeon'];
  if (cc === 'US' || cc === 'CA') return lon < -110 ? ['cheerily', 'whitecrown', 'junco', 'warble'] : ['cheerily', 'junco', 'warble', 'mocker'];
  if (cc === 'AU') return ['carol', 'miner', 'warble'];
  if (cc === 'NZ') return ['blackbird', 'warble', 'chaffinch'];
  if (cc === 'JP' || cc === 'KR' || cc === 'CN' || cc === 'TW') return ['shriek', 'warble', 'treesparrow'];
  if (LATIN.includes(cc)) return ['rufous', 'kiskadee', 'warble', 'cheerily'];
  return ['bulbul', 'warble', 'laughing'];
}
export function owls(a: Air): string[] {
  if (a.sun > -7 || a.wood < 0.25 || a.wet > 0.6 || a.wind > 8) return [];
  if (EUROPE.includes(a.cc) && a.cc !== 'IE' && a.cc !== 'IS') return a.lat < 46 && within(a.month, 4, 8) ? ['scops', 'scops', 'tawny'] : ['tawny'];
  if (a.cc === 'US' || a.cc === 'CA') return ['horned', 'horned', 'whinny'];
  return a.cc === 'AU' || a.cc === 'NZ' ? ['boobook'] : [];
}
/** The choirs: insects and frogs. Which, how loud, and how fast (a cricket's pace is a thermometer: Dolbear counted it in 1897). */
export function choirs(a: Air): { what: string; db: number; rate: number }[] {
  const out: { what: string; db: number; rate: number }[] = [], tropic = Math.abs(a.lat) < 24, north = a.cc === 'US' || a.cc === 'CA', eu = EUROPE.includes(a.cc), green = Math.max(a.wood, a.grass), warm = a.warm - (a.sun < 0 ? 0 : 1);
  if (green < 0.06 || a.wet > 0.6) return out;
  const pace = Math.max(0.8, Math.min(1.12, (warm * 1.8 - 8) / 13 / 2.05));
  if (a.sun < 1 && warm > 12 && (tropic || within(a.month, 6, 10))) out.push({ what: north ? 'crickets-tree' : tropic || a.lat < 44 ? 'crickets-trill' : 'crickets-field', db: 42 + 10 * Math.sqrt(green), rate: pace });
  else if (a.sun > 14 && warm > 17 && a.grass > 0.2 && within(a.month, 6, 9)) out.push({ what: 'hoppers', db: 34 + 6 * a.grass, rate: 1 });
  if (a.sun > 8 && warm > 23.5 && a.wood > 0.12 && (tropic || within(a.month, 6, 9))) {
    const what = eu || a.cc === 'TR' ? (a.lat < 45.5 ? 'med' : '') : north ? (a.lon > -103 ? 'dry' : '') : ['JP', 'KR', 'CN', 'TW', 'HK'].includes(a.cc) ? 'east' : 'south';
    if (what) out.push({ what: `cicadas-${what}`, db: 50 + 14 * Math.sqrt(a.wood), rate: 1 });
  }
  if (a.sun < -2 && a.pond < 130 && warm > 6) {
    const what = tropic ? 'tree' : north ? (a.lon < -110 ? (within(a.month, 1, 6) ? 'tree' : '') : within(a.month, 3, 5) ? 'peep' : '') : eu ? (within(a.month, 4, 7) && warm > 10 ? 'pool' : '') : within(a.month, 3, 8) ? 'pool' : '';
    if (what) out.push({ what: `frogs-${what}`, db: 62 - 20 * Math.log10(Math.max(10, a.pond) / 10), rate: 1 });
  }
  for (const c of out) c.db -= 13 * a.town;
  return out;
}
/** A herd in the Alps wears bells. */
export const belled = (doc: WorldDoc, name: string): boolean => /cow|cattle|sheep|goat/.test(name) && ['CH', 'AT', 'LI'].includes((doc.place.cc ?? '').toUpperCase()) || (/cow/.test(name) && doc.anchor.elevation > 700 && ['DE', 'FR', 'IT', 'SI'].includes((doc.place.cc ?? '').toUpperCase()));
