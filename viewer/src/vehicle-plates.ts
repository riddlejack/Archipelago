// Number plates by country, a taxi's roof sign and a bus's number, on one small picture that all vehicles share.
import * as THREE from 'three/webgpu';
import type { RoadLook } from './road-doc';
import { mulberry } from './noise';
import { drawNames } from './vehicle-names';

/** `text` holds # for a figure and @ for a letter; sizes in metres. A front of null: that country asks for none. */
export interface PlateStyle { /** what the firms of that town have before their numbers, on the sides of vans */ dial?: string[]; front: Face | null; rear: Face; text: string; head?: string; foot?: string; /** New York's until 2001: the Statue of Liberty in red between the letters and the figures */ statue?: boolean; /** what is given out now, in place of the older ones that many still wear, and the share of cars that have it */ later?: { style: PlateStyle; share: number } }
interface Face { w: number; h: number; ground: string; ink: string; /** see STATES */ art?: string; /** the ink of the name over the number */ name?: string; stripe?: [colour: string, where: string] }

/** Pairs of plates, four across, then a sign and a route number at `foot`. */
export const SHEET = { w: 1024, h: 2048, pairs: 14, foot: 896, /** and from here down what stands on the sides of vans */ names: 1024 };
const HUE: Record<string, string> = { white: '#e9ebea', yellow: '#f0bd14', gold: '#f2b62a', black: '#15171a', blue: '#1b3f94', red: '#a51e22', green: '#1c5a36', navy: '#1d2f63', darkred: '#6d1418', orange: '#d8641c', turquoise: '#3fb7b0', lightblue: '#79b5dd', silver: '#c7cbce' };
const hue = (n: string): string => HUE[n] ?? (/^#/.test(n) ? n : '#e9ebea');
const TEXT: Record<string, string> = {
  GB: '@@## @@@', FR: '@@-###-@@', IT: '@@ ###@@', ES: '#### @@@', NL: '@@-###-@', PT: '@@ ## @@', DE: '@ @@ ####', IE: '##·@·####', PL: '@@ #####', SE: '@@@ ##@', NO: '@@ #####', DK: '@@ ## ###', CH: '@@·######', AT: '@ #####@', BE: '#·@@@·###', JP: '##-##', CN: '@·#@###', HK: '@@ ####',
  IN: '@@##@@####', IL: '###-##-###', BR: '@@@#@##', AR: '@@ ### @@', AU: '@@@-##@', NZ: '@@@###', RU: '@###@@ ##', TR: '## @@@ ##', KR: '##@ ####', TW: '@@@-####', TH: '#@@ ####', MX: '@@@-##-##', ZA: '@@ ## @@ @@',
  KE: 'KD@ ###@', UG: 'U@@ ###@', TZ: 'T ### @@@', RW: 'RA@ ###@', NG: '@@@-###@@', GH: '@@ ####-##', SN: '@@-###-@@', CI: '#### @@ ##', ET: '#-#####', MA: '#####·@·##', DZ: '##### ### ##', TN: '### ###', EG: '### @@@', NA: 'N ##### @', BW: 'B ### @@@', ZW: '@@@ ####', ZM: '@@@ ####', MZ: '@@@ ### @@', MG: '#### @@@',
  ID: '@ #### @@@', MY: '@@@ ####', SG: 'S@@ ####@', VN: '##@-###.##', PH: '@@@ ####', LA: '@@ ####', KH: '#@@-####', MM: '#@-####', LK: '@@@-####', BD: '##-####', NP: '@@ #@@ ####', PK: '@@@-###', BT: 'BP-#-@####', MN: '#### @@@', KZ: '### @@@ ##', UZ: '## @ ### @@', GE: '@@-###-@@', AM: '## @@ ###', AZ: '##-@@-###', AE: '@ #####', SA: '#### @@@', JO: '##-#####', LB: '@ ######',
  CO: '@@@ ###', PE: '@#@-###', CL: '@@@@·##', EC: '@@@-####', UY: '@@@ ####', PY: '@@@@ ###', BO: '#### @@@', VE: '@@###@@', CU: 'P### ###', CR: '@@@-###', GT: 'P-###@@@', PA: '@@####', DO: '@######',
  CZ: '#@# ####', SK: '@@ ###@@', HU: '@@@-###', RO: '@@ ## @@@', BG: '@@ #### @@', GR: '@@@-####', HR: '@@ ####-@@', SI: '@@ @@-###', RS: '@@ ###-@@', BA: '@##-@-###', ME: '@@ @@###', MK: '@@ ####-@@', AL: '@@ ### @@', FI: '@@@-###', IS: '@@ @##', EE: '### @@@', LV: '@@-####', LT: '@@@ ###', UA: '@@ #### @@', BY: '#### @@-#', MD: '@@@ ###', LU: '@@ ####', MT: '@@@ ###', CY: '@@@ ###',
};
/** where plates have the blue field of the European Union at their left edge, or one like it: a table made for a country that has none may still say so */
const BLUE = new Set('AT BE BG HR CY CZ DE DK EE ES FI FR GR HU IE IT LT LU LV MT NL PL PT RO SE SI SK GB NO IS UA MD AL MK RS BA ME XK TR IL GE AM PS'.split(' '));
/** What each state of the union hangs on its cars today: number, what stands over and under it, ground, ink; the picture behind it (fade: a colour that thins out downward;
 *  sky: one above a line of peaks; hills: one under them; band, foot: a bar along its top or its bottom); since when it asks for none in front (-: it does); and the ink of the name. */
const STATES = `
AL|##@@###|Alabama||#e3edf3|navy|hills #7fa48a|0
AK|@@@ ###|ALASKA|The Last Frontier|gold|navy||2022
AZ|@@@ #@#|ARIZONA|GRAND CANYON STATE|#f1e2c6|#1f4a34|fade #7dbcb9; hills #8d76a3|0
AR|@@@ ##@|ARKANSAS|The Natural State|white|black||0
CA|#@@@###|California|dmv.ca.gov|white|navy||-|#b3262b
CO|@@@-@##||COLORADO|white|#1b4a30|sky #2f6e48|-
CT|@@·#####|Connecticut|Constitution State|white|navy|fade #8fb6dc|-
DE|######|DELAWARE|THE FIRST STATE|#1c3266|gold||0
DC|@@-####|WASHINGTON, D.C.|TAXATION WITHOUT REPRESENTATION|white|#1b3f94||-|#a51e22
FL|@@@ @##|MYFLORIDA.COM|SUNSHINE STATE|white|#1f6a3c||0
GA|@@@####|GEORGIA||white|black|foot #e3b27c|0
HI|@@@ ###|HAWAII|ALOHA STATE|white|black|fade #efb9c4|-
ID|#@ ####@|Scenic Idaho|Famous Potatoes|white|#1b2230|fade #cf4b3f; hills #8aa6c4|-
IL|@@·#####|Illinois|Land of Lincoln|white|navy|foot #9cc3e2|-
IN|###@@|INDIANA||#e7eef0|navy|hills #a9c09a|0
IA|@@@ ###|IOWA||white|black|fade #a9c8e4; foot #6f8fae|-
KS|####@@@|KANSAS|to the stars|#cfe0ee|#1b2230|foot #d9b85a|0
KY|@#@###|Kentucky||white|navy|fade #a7c6e4|0
LA|### @@@|Louisiana|Sportsman’s Paradise|white|#1b3f94||0
ME|####@@|Maine|Vacationland|white|navy||-
MD|#@@####|Maryland||white|black|foot #c99b2a|-
MA|#@@@ ##|Massachusetts|The Spirit of America|white|#b3262b||-|#1b3f94
MI|@@@ ####|Pure Michigan|michigan.org|white|#1b3f94|band #2c62a8|0|white
MN|@@@-###|Minnesota|10,000 lakes|white|black|fade #9cc8e6; hills #7aa36c|-
MS|@@@ ###|Mississippi||white|navy||0
MO|@@# @#@|MISSOURI||white|navy|fade #86a8d6; foot #d98a86|-
MT|#-@@####|MONTANA||#24508f|white||-
NE|#-@####|NEBRASKA||white|navy|foot #b9d0df|-
NV|###·#@#|NEVADA|HOME MEANS NEVADA|#d5e6ee|#1b2f5e|fade #86b7dc; hills #b9a08c|-
NH|### ####|NEW HAMPSHIRE|LIVE FREE OR DIE|white|#1c5a36|hills #a9c7ad|-
NJ|@##·@@@|New Jersey|Garden State|#f6eecb|black|fade #f0d65e|-
NM|###-@@@|NEW MEXICO|Land of Enchantment|#f0c02a|#a51e22||0
NY|@@@·####|NEW YORK|EMPIRE STATE|gold|navy||-
NC|@@@-####|NORTH CAROLINA|First in Flight|white|#1b3f94|foot #cfdcc8|0
ND|### @@@|NORTH DAKOTA|Peace Garden State|#e9e3cf|#1b2230|fade #8dbbe0; hills #cbb37e|-
OH|@@@ ####|OHIO|BIRTHPLACE OF AVIATION|#f7e8d8|navy|fade #a9cbe6; hills #b8c79a|2020
OK|@@@-###|OKLAHOMA||white|navy|foot #a8cbe2|0
OR|### @@@|Oregon||#f0ece6|navy|fade #a9c3df; hills #a18cba|-
PA|@@@####|Pennsylvania|visitPA.com|white|#1b3f94|band #1b3f94; foot #f0bd14|0|white
RI|#@@ ###|Rhode Island|Ocean State|#dcebf4|navy|foot #7fb0d6|-
SC|@@@ ###|SOUTH CAROLINA|While I Breathe, I Hope|white|black|fade #b9d0e4|0
SD|#@# ###|SOUTH DAKOTA|GREAT FACES. GREAT PLACES.|white|navy|fade #a9c8e4; hills #c3b7a6|-
TN|@@@ ####|Tennessee|The Volunteer State|#1d2f5a|white||0
TX|@@@·####|TEXAS|The Lone Star State|white|black||-
UT|@## #@@|UTAH|LIFE ELEVATED|white|navy|fade #8fb9de|2025
VT|@@@ ###|Vermont|Green Mountain State|#1c6040|white||-
VA|@@@-####|Virginia||white|#1b3f94||-
WA|@@@####|WASHINGTON|EVERGREEN STATE|white|navy|hills #b5d0e4|-
WV|#@# ####|West Virginia|Wild, Wonderful|white|#1b3f94|band #1c3266; foot #f0bd14|0|white
WI|@@@-####|WISCONSIN|America’s Dairyland|white|black|fade #b7d3ea; hills #a5bf8c|-
WY|##-####|WYOMING||#2a3f6b|white||-`;
interface State { text: string; head?: string; foot?: string; ground: string; ink: string; art?: string; bare: number; name?: string }
const STATE: Record<string, State> = Object.fromEntries(STATES.trim().split('\n').map((l) => { const [k, text, head, foot, ground, ink, art, bare, name] = l.split('|'); return [`US-${k}`, { text, head: head || undefined, foot: foot || undefined, ground, ink, art: art || undefined, bare: bare === '-' ? Infinity : +bare, name }]; }));

/** Where a number tells the town: what it starts with there. */
const TOWN: Record<string, string> = {
  DE: 'B Berlin|HH Hamburg|M München|K Köln|F Frankfurt am Main|S Stuttgart|D Düsseldorf|L Leipzig|DO Dortmund|E Essen|HB Bremen|DD Dresden|H Hannover|N Nürnberg|HL Lübeck|GÖ Göttingen|HD Heidelberg|FR Freiburg im Breisgau|P Potsdam|HRO Rostock|KI Kiel|MZ Mainz|R Regensburg|A Augsburg|BN Bonn|MS Münster|KA Karlsruhe|MA Mannheim|WI Wiesbaden|TR Trier|WÜ Würzburg|BA Bamberg|EF Erfurt|WE Weimar|J Jena|HAL Halle (Saale)|MD Magdeburg|C Chemnitz|AC Aachen|BS Braunschweig|BI Bielefeld|BO Bochum|W Wuppertal|DU Duisburg|KS Kassel|SN Schwerin|HST Stralsund|HWI Wismar|LG Lüneburg|KN Konstanz|TÜ Tübingen|UL Ulm|PA Passau|GR Görlitz|AN Rothenburg ob der Tauber|HZ Quedlinburg|OAL Füssen|GAP Garmisch-Partenkirchen|BGL Berchtesgaden',
  AT: 'W Wien|S Salzburg|G Graz|I Innsbruck|L Linz|K Klagenfurt am Wörthersee|GM Hallstatt|B Bregenz',
  PL: 'KR Kraków|WE Warszawa|GD Gdańsk|DW Wrocław|PO Poznań|EL Łódź|LU Lublin|KTT Zakopane|CT Toruń|ZS Szczecin|SK Katowice',
  TR: '34 İstanbul|34 Istanbul|34 Beyoğlu|34 Fatih|34 Kadıköy|06 Ankara|35 İzmir|07 Antalya|50 Göreme|48 Bodrum',
  ZA: 'CA Cape Town|CL Stellenbosch',
};
/** And where the state, the canton or the county. */
const SHIRE: Record<string, (s: string) => string | null> = {
  IN: (s) => `${s === 'TG' ? 'TS' : s === 'CT' ? 'CG' : s === 'UT' ? 'UK' : s}##@@####`, CH: (s) => `${s}·######`, IE: (s) => `##·${({ CO: 'C' } as Record<string, string>)[s] ?? s}·####`, IT: () => null,
  AU: (s) => ({ VIC: '#@@·#@@', QLD: '###·@@#', WA: '#@@@·###', SA: 'S###·@@@', TAS: '@##·@@', ACT: '@@@·##@', NT: '@@·##·@@' } as Record<string, string>)[s] ?? null,
  ZA: (s) => (({ GP: '@@ ## @@ GP', GT: '@@ ## @@ GP', KZN: 'ND ######', NL: 'ND ######', WC: 'CA ######' } as Record<string, string>)[s] ?? null),
};
/** What Australia's states paint them, where it is not New South Wales' yellow. */
const PAINT: Record<string, [ground: string, ink: string]> = { 'AU-VIC': ['white', '#1f3d7a'], 'AU-QLD': ['white', '#6d1732'], 'AU-WA': ['white', '#1b3f94'], 'AU-SA': ['white', 'black'], 'AU-TAS': ['white', '#1b3f94'], 'AU-ACT': ['white', '#1b3f94'], 'AU-NT': ['white', '#a3501f'] };
/** The number as people of that very town have it, or null where nothing in it says so. */
function local(cc: string, rc: string | undefined, town: string | undefined): string | null {
  const t = town && TOWN[cc]?.split('|').find((q) => q.slice(q.indexOf(' ') + 1) === town), k = t ? t.slice(0, t.indexOf(' ')) : null;
  if (k) return cc === 'DE' ? `${k} @@ ${k.length > 2 ? '###' : '####'}` : cc === 'TR' ? `${k} @@@ ##` : cc === 'AT' ? `${k} #####@` : cc === 'PL' ? `${k} ${k.length > 2 ? '####' : '#####'}` : `${k} ######`;
  const s = rc?.slice(rc.indexOf('-') + 1);
  return s && /^[A-Z]{1,3}$/.test(s) ? SHIRE[cc]?.(s) ?? null : null;
}

export function plateStyle(cc: string, rc: string | undefined, place: string | undefined, look?: RoadLook['plates'], year = 9999, town?: string): PlateStyle {
  const us = ['US', 'CA', 'MX', 'PR'].includes(cc), st = rc ? STATE[rc] : undefined, small: Record<string, [number, number]> = { us: [0.305, 0.152], long: [0.52, 0.11], square: [0.33, 0.165] };
  const face = (f?: [string, string, string]): Face | null => {
    if (!f) return us ? { w: 0.305, h: 0.152, ground: HUE.white, ink: '#1d2f63' } : { w: 0.52, h: 0.11, ground: HUE.white, ink: HUE.black };
    if (f[0] === 'none') return null;
    const [w, h] = small[f[2]] ?? small.long, s = look?.stripe?.[1] === 'left' && look.stripe[0] === 'blue' && !BLUE.has(cc) ? undefined : look?.stripe;
    return { w, h, ground: hue(f[0]), ink: hue(f[1]), stripe: s && s[0] !== 'none' ? [hue(s[0]), s[1]] : undefined };
  };
  const rear = face(look?.rear) ?? { w: 0.305, h: 0.152, ground: HUE.white, ink: HUE.black };
  if (rc === 'US-NY' && year > 1985 && year < 2001) return { front: { ...rear }, rear, text: '@#@ ###', head: 'NEW YORK', statue: true };
  if (rc === 'US-NY' && year >= 2020 && year < 9999) { // white since June 2020, and nobody had to change
    const f = { ...rear, ground: HUE.white, ink: '#14296b' }, old = { front: { ...rear }, rear, text: '@@@·####', head: 'NEW YORK', foot: 'EMPIRE STATE' };
    return { ...old, later: { style: { front: f, rear: f, text: old.text, head: 'NEW YORK', foot: 'EXCELSIOR' }, share: Math.min(0.9, 0.1 + (year - 2020) * 0.08) } };
  }
  if (st) { // (what a state gave out before 2000 is told only by its number)
    const f = year < 2000 ? rear : { ...rear, ground: hue(st.ground), ink: hue(st.ink), art: st.art, name: st.name && hue(st.name) };
    return { front: year >= st.bare ? null : { ...f }, rear: f, text: st.text, head: st.head, foot: year < 2000 ? undefined : st.foot };
  }
  const own = rc ? PAINT[rc] : undefined, dyed = (f: Face | null): Face | null => (f && own ? { ...f, ground: hue(own[0]), ink: hue(own[1]) } : f);
  return { front: dyed(face(look?.front)), rear: dyed(rear)!, text: local(cc, rc, town) ?? TEXT[cc] ?? (us ? '#@@@###' : '@@ ### @@'), head: us ? place : cc === 'JP' ? '### @' : undefined };
}

/** Where a plate may be cut in two, from left to right across it: at the gap in its number that lies nearest the middle. Any left half goes
 *  with any right one, so fourteen pairs are near two hundred numbers, and no two cars in a street have the same. */
function cut(g: OffscreenCanvasRenderingContext2D, s: PlateStyle, f: Face): { at: number; k: number; a: string; b: string } | null {
  if (s.statue) return { at: 128, k: 1, a: '', b: '' };
  if (s.head && /[#@]/.test(s.head)) return null; // its small print is chance too
  const t = s.text, gaps = [...t].map((_, i) => i).slice(1).sort((p, q) => Number(/[#@]/.test(t[p - 1])) - Number(/[#@]/.test(t[q - 1])) || Math.abs(p - t.length / 2) - Math.abs(q - t.length / 2));
  const i = Math.abs(gaps[0] - t.length / 2) < 2 ? gaps[0] : Math.round(t.length / 2), a = t.slice(0, i), b = t.slice(i), wide = (q: string): number => g.measureText(q.replace(/@/g, 'E').replace(/#/g, '0')).width, sides = f.stripe ? (['left', 'both'].includes(f.stripe[1]) ? 25 : 0) - (['right', 'both'].includes(f.stripe[1]) ? 25 : 0) : 0;
  const k = f.w / f.h / 2, room = 218 - (f.stripe ? (f.stripe[1] === 'both' ? 50 : /left|right/.test(f.stripe[1]) ? 25 : 0) : 0), w = (wide(a) + wide(b)) / k, by = Math.min(1, room / w) / k;
  return { at: 128 + sides / 2 + ((wide(a) - wide(b)) / 2) * by, k: by, a, b };
}

export function plateSheet(style: PlateStyle, cc = '', tags = 0): THREE.DataTexture {
  const { w: W, h: H, pairs, foot } = SHEET, g = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true })!, r = mulberry(5);
  g.fillStyle = '#0b0c0e';
  g.fillRect(0, 0, W, H);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const split = style.later ? Math.round(pairs * (1 - style.later.share)) : pairs; // the older ones first: a left half of one kind goes with a right one of the same
  for (let i = 0; i < pairs * 2; i++) { const own = i >> 1 < split ? style : style.later!.style, f = i % 2 ? own.rear : own.front; if (f) draw(g, (i % 4) * 256, Math.floor(i / 4) * 128, own, f, i >> 1); }
  const at = [style.front, style.rear].map((f) => { if (!f) return 1; g.font = font(style, f); return (cut(g, style, f)?.at ?? 256) / 256; });
  g.fillStyle = '#fff2c8';
  g.fillRect(0, foot, 256, 64);
  g.fillStyle = '#14161a';
  g.font = 'bold 52px sans-serif';
  g.fillText('TAXI', 128, foot + 34);
  // New York's cabs show the number of their medallion there, and light it when they are free
  const cabs = style.head === 'NEW YORK' ? 6 : 0, letters = 'ABCDEFGHJKLMNPVWY';
  for (let i = 2; i < 2 + cabs; i++) {
    const x = (i % 4) * 256, y = foot + (i >> 2) * 64;
    g.fillStyle = '#fff2c8'; g.fillRect(x, y, 256, 64);
    g.fillStyle = '#14161a'; g.fillText(`${1 + Math.floor(r() * 9)}${letters[Math.floor(r() * letters.length)]}${10 + Math.floor(r() * 89)}`, x + 128, y + 34);
  }
  // a bus's route number, in amber lamps
  g.fillStyle = '#0a0907';
  g.fillRect(256, foot, 256, 64);
  g.fillStyle = '#ffa61e';
  g.font = 'bold 60px monospace';
  g.fillText(String(12 + Math.floor(r() * 80)), 384, foot + 35);
  g.fillStyle = 'rgba(10,9,7,0.55)';
  for (let i = 0; i < 256; i += 4) g.fillRect(256 + i, foot, 1, 64);
  for (let i = 0; i < 64; i += 4) g.fillRect(256, foot + i, 256, 1);
  drawNames(g, SHEET.names, cc, tags, style.dial);
  const t = new THREE.DataTexture(new Uint8Array(g.getImageData(0, 0, W, H).data), W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  t.userData.cut = at;
  t.userData.split = split;
  t.userData.cabs = cabs;
  return t;
}

const font = (s: PlateStyle, f: Face): string => `bold ${f.h / f.w > 0.4 && (s.head || s.foot) ? (s.foot ? 68 : 78) : 100}px "Arial Narrow", "Liberation Sans Narrow", sans-serif`;

/** The picture behind a number, as much of it as one sees from the next car. */
export function scene(g: OffscreenCanvasRenderingContext2D, x: number, y: number, art: string): void {
  const peaks = [30, 38, 22, 34, 14, 30, 24, 40, 20, 36, 28, 42, 32], line = (to: number, k: number, at: number): void => {
    g.beginPath(); g.moveTo(x, y + to);
    peaks.forEach((h, i) => g.lineTo(x + (i * 256) / (peaks.length - 1), y + at + h * k));
    g.lineTo(x + 256, y + to); g.fill();
  };
  for (const [how, c] of art.split('; ').map((q) => q.split(' '))) {
    g.fillStyle = c;
    if (how === 'band') g.fillRect(x, y, 256, 34);
    else if (how === 'foot') g.fillRect(x, y + 102, 256, 26);
    else if (how === 'sky') line(0, 0.9, 0);
    else if (how === 'hills') line(128, 0.55, 82);
    else { const f = g.createLinearGradient(0, y, 0, y + 84); f.addColorStop(0, c); f.addColorStop(1, `${c}00`); g.fillStyle = f; g.fillRect(x, y, 256, 84); }
  }
}

function draw(g: OffscreenCanvasRenderingContext2D, x: number, y: number, s: PlateStyle, f: Face, n: number): void {
  const r = mulberry(100 + n), letters = 'ABCDEHJKLMNPRSTUVXYZ', fill = (t: string) => t.replace(/[#@]/g, (c) => (c === '#' ? String(Math.floor(r() * 10)) : letters[Math.floor(r() * letters.length)]));
  g.fillStyle = f.ground;
  g.fillRect(x, y, 256, 128);
  if (f.art) scene(g, x, y, f.art);
  g.strokeStyle = f.ink;
  g.globalAlpha = 0.35;
  g.lineWidth = 3;
  g.beginPath(); g.roundRect(x + 5, y + 5, 246, 118, 9); g.stroke();
  g.globalAlpha = 1;
  let left = 0, right = 0, top = 0;
  if (f.stripe) {
    const [c, where] = f.stripe;
    g.fillStyle = c;
    if (where === 'top') { g.fillRect(x, y, 256, (top = 22)); } else if (where === 'bottom') g.fillRect(x, y + 106, 256, 22);
    if (where === 'left' || where === 'both') g.fillRect(x, y, (left = 25), 128);
    if (where === 'right' || where === 'both') g.fillRect(x + 231, y, (right = 25), 128);
  }
  g.fillStyle = f.ink;
  const tall = f.h / f.w > 0.4 && !!(s.head || s.foot), k = f.w / f.h / 2; // the cell is twice as wide as high, which plates are not
  if (tall && s.head) { g.fillStyle = f.name ?? f.ink; g.font = '600 19px sans-serif'; g.fillText(fill(s.head), x + 128, y + 20 + top, 190); g.fillStyle = f.ink; }
  if (tall && s.foot) { g.font = '600 13px sans-serif'; g.fillText(s.foot, x + 128, y + 114, 170); }
  g.save();
  g.translate(x + 128 + (left - right) / 2, y + (tall ? (s.foot ? 68 : 76) : 68 + top / 2));
  g.font = font(s, f);
  if (s.statue) {
    const [a, b] = fill(s.text).split(' '), red = '#b3262b';
    g.scale(1 / k, 1);
    g.textAlign = 'right'; g.fillText(a, -20 * k, 0, 88 * k);
    g.textAlign = 'left'; g.fillText(b, 20 * k, 0, 88 * k);
    g.textAlign = 'center';
    // the robe, the head with its rays, the arm with the torch
    g.scale(k, 1); g.fillStyle = red;
    g.beginPath(); g.moveTo(-9, 34); g.lineTo(-6, -8); g.lineTo(6, -8); g.lineTo(9, 34); g.fill();
    g.beginPath(); g.arc(0, -14, 5, 0, 7); g.fill();
    g.strokeStyle = red; g.lineWidth = 2;
    for (let i = -3; i <= 3; i++) { const t = i * 0.42; g.beginPath(); g.moveTo(0, -15); g.lineTo(Math.sin(t) * 11, -15 - Math.cos(t) * 11); g.stroke(); }
    g.lineWidth = 4; g.beginPath(); g.moveTo(-5, -5); g.lineTo(-11, -33); g.stroke();
    g.restore();
    return;
  }
  const parted = cut(g, s, f);
  if (parted) {
    g.restore();
    g.save();
    g.translate(x + parted.at, y + (tall ? (s.foot ? 68 : 76) : 68 + top / 2));
    g.scale(parted.k, 1);
    g.font = font(s, f);
    g.textAlign = 'right'; g.fillText(fill(parted.a), 0, 0);
    g.textAlign = 'left'; g.fillText(fill(parted.b), 0, 0);
    g.restore();
    return;
  }
  const text = fill(s.text), w = g.measureText(text).width / k;
  g.scale(Math.min(1, (228 - left - right) / w) / k, 1);
  g.fillText(text, 0, 0);
  g.restore();
}
