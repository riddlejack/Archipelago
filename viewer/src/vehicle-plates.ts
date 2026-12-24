// Number plates by country, a taxi's roof sign and a bus's number, on one small picture that all vehicles share.
import * as THREE from 'three/webgpu';
import type { RoadLook } from './road-doc';
import { mulberry } from './noise';

/** `text` holds # for a figure and @ for a letter; sizes in metres. A front of null: that country asks for none. */
export interface PlateStyle { front: Face | null; rear: Face; text: string; head?: string; foot?: string; /** New York's until 2001: the Statue of Liberty in red between the letters and the figures */ statue?: boolean }
interface Face { w: number; h: number; ground: string; ink: string; stripe?: [colour: string, where: string] }

/** Pairs of plates, four across, then a sign and a route number at `foot`. */
export const SHEET = { w: 1024, h: 1024, pairs: 14, foot: 896 };
const HUE: Record<string, string> = { white: '#e9ebea', yellow: '#f0bd14', gold: '#f2b62a', black: '#15171a', blue: '#1b3f94', red: '#a51e22', green: '#1c5a36', darkred: '#6d1418', orange: '#d8641c', turquoise: '#3fb7b0', lightblue: '#79b5dd', silver: '#c7cbce' };
const hue = (n: string): string => HUE[n] ?? (/^#/.test(n) ? n : '#e9ebea');
const TEXT: Record<string, string> = {
  GB: '@@## @@@', FR: '@@-###-@@', IT: '@@ ###@@', ES: '#### @@@', NL: '@@-###-@', PT: '@@ ## @@', DE: '@ @@ ####', IE: '##·@·####', PL: '@@ #####', SE: '@@@ ##@', NO: '@@ #####', DK: '@@ ## ###', CH: '@@·######', AT: '@ #####@', BE: '#·@@@·###', JP: '##-##', CN: '@·#@###', HK: '@@ ####',
  IN: '@@##@@####', IL: '###-##-###', BR: '@@@#@##', AR: '@@ ### @@', AU: '@@@-##@', NZ: '@@@###', RU: '@###@@ ##', TR: '## @@@ ##', KR: '##@ ####', TW: '@@@-####', TH: '#@@ ####', MX: '@@@-##-##', ZA: '@@ ## @@ @@',
};
const STATE: Record<string, [text: string, head: string, foot?: string]> = { 'US-CA': ['#@@@###', 'California'], 'US-NY': ['@@@·####', 'NEW YORK', 'EXCELSIOR'], 'US-NJ': ['@##·@@@', 'New Jersey', 'Garden State'], 'US-TX': ['@@@·####', 'TEXAS'], 'US-FL': ['@@@·@##', 'FLORIDA', 'SUNSHINE STATE'], 'US-IL': ['@@·#####', 'Illinois'], 'US-MA': ['#@@@·##', 'Massachusetts'], 'US-WA': ['@@@####', 'WASHINGTON'] };

export function plateStyle(cc: string, rc: string | undefined, place: string | undefined, look?: RoadLook['plates'], year = 9999): PlateStyle {
  const us = ['US', 'CA', 'MX', 'PR'].includes(cc), st = rc ? STATE[rc] : undefined, small: Record<string, [number, number]> = { us: [0.305, 0.152], long: [0.52, 0.11], square: [0.33, 0.165] };
  const face = (f?: [string, string, string]): Face | null => {
    if (!f) return us ? { w: 0.305, h: 0.152, ground: HUE.white, ink: '#1d2f63' } : { w: 0.52, h: 0.11, ground: HUE.white, ink: HUE.black };
    if (f[0] === 'none') return null;
    const [w, h] = small[f[2]] ?? small.long, s = look?.stripe;
    return { w, h, ground: hue(f[0]), ink: hue(f[1]), stripe: s && s[0] !== 'none' ? [hue(s[0]), s[1]] : undefined };
  };
  const rear = face(look?.rear) ?? { w: 0.305, h: 0.152, ground: HUE.white, ink: HUE.black };
  if (rc === 'US-NY' && year > 1985 && year < 2001) return { front: { ...rear }, rear, text: '@#@ ###', head: 'NEW YORK', statue: true };
  return { front: face(look?.front), rear, text: st?.[0] ?? TEXT[cc] ?? (us ? '#@@@###' : '@@ ### @@'), head: st?.[1] ?? (us ? place : cc === 'JP' ? '### @' : undefined), foot: st?.[2] };
}

export function plateSheet(style: PlateStyle): THREE.DataTexture {
  const { w: W, h: H, pairs, foot } = SHEET, g = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true })!, r = mulberry(5);
  g.fillStyle = '#0b0c0e';
  g.fillRect(0, 0, W, H);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < pairs * 2; i++) { const f = i % 2 ? style.rear : style.front; if (f) draw(g, (i % 4) * 256, Math.floor(i / 4) * 128, style, f, Math.floor(i / 2)); }
  g.fillStyle = '#fff2c8';
  g.fillRect(0, foot, 256, 64);
  g.fillStyle = '#14161a';
  g.font = 'bold 52px sans-serif';
  g.fillText('TAXI', 128, foot + 34);
  // a bus's route number, in amber lamps
  g.fillStyle = '#0a0907';
  g.fillRect(256, foot, 256, 64);
  g.fillStyle = '#ffa61e';
  g.font = 'bold 60px monospace';
  g.fillText(String(12 + Math.floor(r() * 80)), 384, foot + 35);
  g.fillStyle = 'rgba(10,9,7,0.55)';
  for (let i = 0; i < 256; i += 4) g.fillRect(256 + i, foot, 1, 64);
  for (let i = 0; i < 64; i += 4) g.fillRect(256, foot + i, 256, 1);
  const t = new THREE.DataTexture(new Uint8Array(g.getImageData(0, 0, W, H).data), W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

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
  g.font = `bold ${tall ? (s.foot ? 68 : 78) : 100}px "Arial Narrow", "Liberation Sans Narrow", sans-serif`;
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
  const text = fill(s.text), w = g.measureText(text).width / k;
  g.scale(Math.min(1, (228 - left - right) / w) / k, 1);
  g.fillText(text, 0, 0);
  g.restore();
}
