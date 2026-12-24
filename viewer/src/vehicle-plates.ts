// Number plates by country, a taxi's roof sign and a bus's number, on one small picture that all vehicles share.
import * as THREE from 'three/webgpu';
import type { RoadLook } from './road-doc';
import { mulberry } from './noise';
import { drawNames } from './vehicle-names';

/** `text` holds # for a figure and @ for a letter; sizes in metres. A front of null: that country asks for none. */
export interface PlateStyle { /** what the firms of that town have before their numbers, on the sides of vans */ dial?: string[]; front: Face | null; rear: Face; text: string; head?: string; foot?: string; /** New York's until 2001: the Statue of Liberty in red between the letters and the figures */ statue?: boolean; /** what is given out now, in place of the older ones that many still wear, and the share of cars that have it */ later?: { style: PlateStyle; share: number } }
interface Face { w: number; h: number; ground: string; ink: string; stripe?: [colour: string, where: string] }

/** Pairs of plates, four across, then a sign and a route number at `foot`. */
export const SHEET = { w: 1024, h: 2048, pairs: 14, foot: 896, /** and from here down what stands on the sides of vans */ names: 1024 };
const HUE: Record<string, string> = { white: '#e9ebea', yellow: '#f0bd14', gold: '#f2b62a', black: '#15171a', blue: '#1b3f94', red: '#a51e22', green: '#1c5a36', darkred: '#6d1418', orange: '#d8641c', turquoise: '#3fb7b0', lightblue: '#79b5dd', silver: '#c7cbce' };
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
const STATE: Record<string, [text: string, head: string, foot?: string]> = { 'US-CA': ['#@@@###', 'California'], 'US-NY': ['@@@·####', 'NEW YORK', 'EXCELSIOR'], 'US-NJ': ['@##·@@@', 'New Jersey', 'Garden State'], 'US-TX': ['@@@·####', 'TEXAS'], 'US-FL': ['@@@·@##', 'FLORIDA', 'SUNSHINE STATE'], 'US-IL': ['@@·#####', 'Illinois'], 'US-MA': ['#@@@·##', 'Massachusetts'], 'US-WA': ['@@@####', 'WASHINGTON'] };

export function plateStyle(cc: string, rc: string | undefined, place: string | undefined, look?: RoadLook['plates'], year = 9999): PlateStyle {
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
    const f = { ...rear, ground: HUE.white, ink: '#14296b' }, old = { front: { ...rear }, rear, text: STATE[rc][0], head: 'NEW YORK', foot: 'EMPIRE STATE' };
    return { ...old, later: { style: { front: f, rear: f, text: old.text, head: 'NEW YORK', foot: 'EXCELSIOR' }, share: Math.min(0.9, 0.1 + (year - 2020) * 0.08) } };
  }
  return { front: face(look?.front), rear, text: st?.[0] ?? TEXT[cc] ?? (us ? '#@@@###' : '@@ ### @@'), head: st?.[1] ?? (us ? place : cc === 'JP' ? '### @' : undefined), foot: st?.[2] };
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

const font = (s: PlateStyle, f: Face): string => `bold ${f.h / f.w > 0.4 && s.head ? (s.foot ? 68 : 78) : 100}px "Arial Narrow", "Liberation Sans Narrow", sans-serif`;

function draw(g: OffscreenCanvasRenderingContext2D, x: number, y: number, s: PlateStyle, f: Face, n: number): void {
  const r = mulberry(100 + n), letters = 'ABCDEHJKLMNPRSTUVXYZ', fill = (t: string) => t.replace(/[#@]/g, (c) => (c === '#' ? String(Math.floor(r() * 10)) : letters[Math.floor(r() * letters.length)]));
  g.fillStyle = f.ground;
  g.fillRect(x, y, 256, 128);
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
  const tall = f.h / f.w > 0.4 && s.head, k = f.w / f.h / 2; // the cell is twice as wide as high, which plates are not
  if (tall) { g.font = '600 19px sans-serif'; g.fillText(fill(s.head!), x + 128, y + 20 + top, 190); }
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
