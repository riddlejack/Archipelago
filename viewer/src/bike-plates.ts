// Number plates of scooters and motorcycles: smaller than a car's, nearly always in two rows, and one of its own on every bike.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, clamp, floor, fract, mod, positionWorld, select, sin, texture, vec2, vec3 } from './nodes';
import type { WorldDoc } from './load';
import { mulberry } from './noise';
import { plateStyle, scene } from './vehicle-plates';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** What a piece says it is (the third number of its `stuff`) if a number stands on it: no lamp has this one. */
export const PLATE = 30;

/** One row says: countries | millimetres | rows, from the top | ground | ink | what else differs.
 *  In a row # is a figure, @ a letter, {town} where it is registered, {in} what its own town or state starts with; ~ before a row: a small one.
 *  Left out, it is the car's: `first` and `middle` say where that number is cut in two. */
const OWN = `
IT SM VA|177 177|@@/#####
FR MC|210 130|@@-###/@@
ES AD|220 160|####/@@@|||letters BCDFGHJKLMNPRSTVWXYZ
GR CY|210 150|@@@/###|||letters ABEHIKMNOPTXYZ
DE|200 200|first
AT|210 170|first
PL|190 150|first
TR|240 150|first
CH LI|180 140|first
NL|210 143|##-M@/@@
BE|210 140|#-M@@/###
GB IM JE GG|228 178|@@##/@@@
US-CA|178 102|##@####
US-NY|178 102|##@@##
US PR|178 102|@@####
CA|210 110|@####
VN|190 140|{in}-@#/###.##|white|black|letters ABCDEFGHKLMNPSTUVXYZ
TH|220 172|#@@/~{town}/####|white|black|letters กขคจฉชญฎฐณตถทธนบผพภมยรลวศษสฬอฮ
LA|220 160|@@/~{town}/####|yellow|black|letters ກຂຄງຈສຊຍດຕຖທນບປຜພຟມຢຣລວຫອຮ
KH|220 150|#@@/####/~{town}|white|navy
TW|260 140|@@@-####|white|black
ID|275 110|{in} #### @@/~05·27|white|black
MY BN|230 130|@@@/####|black|white
SG|210 130|F@@/####@
PH|204 124|###@@@
IN|200 100|{in}/@@####
LK|210 140|@@@/####
NP|210 130|बा ##/प ####|red|white|digits ०१२३४५६७८९
BD|220 130|ঢাকা মেট্রো-হ/##-####|white|black|digits ০১২৩৪৫৬৭৮৯
PK|210 130|@@@/####
JP|230 125|{town}/@ ##-##|white|green|letters あいうえかきくけこさすせそたちつてとなにぬねの
KR|210 115|{town}/@####|white|navy|letters 가나다라마바사아자하
CN|220 140|{in}·@/#####|yellow|black
HK|210 130|@@/####
IR|240 160|###/#####|white|black|digits ۰۱۲۳۴۵۶۷۸۹
BR|200 170|@@@/#@##
AR|200 170|@###/@@@
PY UY|200 150|@@@/###
CO|235 105|@@@##@
PE|200 100|####-#@
KE|210 130|KM@@/###@
UG|210 130|U@@/###@
RW|210 130|R@/###@
TZ|210 130|MC###/@@@
NG GH|210 130|@@@/###@@
RU|245 185|####/@@ ##|||letters ABEKMHOPCTYX
MA|210 130|####/@·##`;
const TABLE = new Map(OWN.trim().split('\n').flatMap((l) => { const [cc, ...rest] = l.split('|'); return cc.split(' ').map((c) => [c, rest] as const); }));

/** What a number starts with where its own town or province gives that. Names as they are without their accents. */
const TOWNS: Record<string, string> = {
  VN: '29 Hanoi|29 Ha Noi|59 Ho Chi Minh City|59 Thanh pho Ho Chi Minh|59 Saigon|43 Da Nang|92 Hoi An|75 Hue|65 Can Tho|79 Nha Trang|49 Da Lat|15 Hai Phong|14 Ha Long|24 Sa Pa|24 Sapa|35 Ninh Binh|35 Hoa Lu|86 Phan Thiet|72 Vung Tau|68 Phu Quoc|23 Ha Giang|11 Cao Bang',
};
const SHIRES: Record<string, string> = {
  ID: 'B JK|D JB|H JT|AB YO|L JI|DK BA|DR NB|EB NT|BK SU|BA SB|DD SN|KT KI|KB KB|DB SA',
  CN: '京 BJ|沪 SH|津 TJ|渝 CQ|冀 HE|晋 SX|蒙 NM|辽 LN|吉 JL|黑 HL|苏 JS|浙 ZJ|皖 AH|闽 FJ|赣 JX|鲁 SD|豫 HA|鄂 HB|湘 HN|粤 GD|桂 GX|琼 HI|川 SC|贵 GZ|云 YN|藏 XZ|陕 SN|甘 GS|青 QH|宁 NX|新 XJ',
};
/** (nothing known of where: the greatest town's) */
const REST: Record<string, string> = { VN: '##', ID: 'B', CN: '京' };
const COLOURS: Record<string, string> = { white: '#e9ebea', yellow: '#f0bd14', black: '#15171a', red: '#a51e22', green: '#1c5a36', navy: '#1d2f63' };
const plain = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

export interface BikePlate {
  /** metres */ w: number; h: number; rows: { text: string; small: boolean }[]; ground: string; ink: string; letters: string; digits: string;
  stripe?: [colour: string, where: string]; head?: string; name?: string; art?: string;
}

export function bikePlate(doc: Pick<WorldDoc, 'place' | 'roads' | 'time'>): BikePlate {
  const { rc, region, locality } = doc.place, cc = (doc.place.cc ?? '').toUpperCase(), year = new Date(doc.time.utc).getUTCFullYear(), car = plateStyle(cc, rc, region, doc.roads?.plates, year, locality);
  const [mm = '', how = '', ground, ink, more = ''] = TABLE.get(rc ?? '') ?? TABLE.get(cc) ?? [], [w, h] = mm ? mm.split(' ').map(Number) : [200, 140], us = !!car.head && ['US', 'CA', 'MX', 'PR'].includes(cc);
  const from = (list: string | undefined, of: (q: string) => boolean): string | undefined => list?.split('|').find((q) => of(q.slice(q.indexOf(' ') + 1)))?.split(' ')[0];
  const state = rc?.slice(rc.indexOf('-') + 1), start = cc === 'IN' ? car.text.slice(0, 4) : from(TOWNS[cc], (q) => !!locality && plain(q) === plain(locality)) ?? from(SHIRES[cc], (q) => q === state) ?? REST[cc] ?? '@@';
  const cut = (t: string): string => {
    const gaps = [...t].map((_, i) => i).filter((i) => i && !/[#@\w]/.test(t[i])), i = how === 'first' ? gaps[0] : gaps.sort((p, q) => Math.abs(p - t.length / 2) - Math.abs(q - t.length / 2))[0];
    return i ? `${t.slice(0, i)}/${t.slice(i + 1)}` : `${t.slice(0, Math.floor(t.length / 2))}/${t.slice(Math.floor(t.length / 2))}`;
  };
  const text = (how && !/^(first|middle)$/.test(how) ? how : cut(car.text)).replace('{in}', start).replace('{town}', (locality ?? region ?? '').replace(/\//g, ' ')), old = cc === 'ID' && year < 2023;
  return {
    w: w / 1000, h: h / 1000, rows: text.split('/').filter((q) => q !== '~' && q !== '').map((q) => ({ text: q.replace(/^~/, ''), small: q[0] === '~' })),
    ground: old ? COLOURS.black : ground ? COLOURS[ground] : car.rear.ground, ink: old ? COLOURS.white : ink ? COLOURS[ink] : car.rear.ink,
    letters: more.startsWith('letters ') ? more.slice(8) : 'ABCDEFGHJKLMNPRSTVWXYZ', digits: more.startsWith('digits ') ? more.slice(7) : '0123456789',
    stripe: ground ? undefined : car.rear.stripe, head: us ? car.head : undefined, name: car.rear.name, art: us ? car.rear.art : undefined,
  };
}

/** Forty plates. Any upper half goes with any lower one (or left with right, where all stands in one row), so they are sixteen hundred numbers. */
export const BIKES = { w: 1024, h: 1024, across: 5, down: 8, cw: 204, ch: 128 };
const FACE = '"Arial Narrow", "Liberation Sans Narrow", "Noto Sans", sans-serif';

/** Whether the machine has a letter: one that it lacks comes out as the same box as any other that it lacks. */
function has(g: OffscreenCanvasRenderingContext2D, ch: string): boolean {
  const look = (q: string): string => { g.clearRect(0, 0, 48, 48); g.fillStyle = '#fff'; g.font = `bold 30px ${FACE}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(q, 4, 24); return String(g.getImageData(0, 0, 48, 48).data.filter((_, i) => i % 4 === 3)); };
  return look(ch) !== look('\u{10fffe}');
}

export function bikeSheet(p: BikePlate): THREE.DataTexture {
  const { w: W, h: H, across, down, cw, ch } = BIKES, g = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true })!, w = p.w * 1000, h = p.h * 1000;
  // a machine without the letters of the place writes its own rather than boxes
  const native = p.rows.map((r) => [...r.text].filter((c) => c > '\u02ff')).flat(), known = [p.letters[0], p.digits[0], ...native].every((c) => c < '\u02ff' || has(g, c));
  const letters = known ? p.letters : 'ABCDEFGHJKLMNPRSTVWXYZ', digits = known ? p.digits : '0123456789', rows = known ? p.rows : p.rows.map((r) => ({ ...r, text: r.text.replace(/[^\u0000-\u02ff]+/g, '@@') }));
  const side = p.stripe && ['left', 'both'].includes(p.stripe[1]) ? Math.min(24, w * 0.12) : 0, right = p.stripe && ['right', 'both'].includes(p.stripe[1]) ? Math.min(24, w * 0.12) : 0, bar = p.stripe?.[1] === 'top' ? h * 0.16 : 0;
  const top = 7 + bar + (p.head ? 14 : 0), tall = rows.map((r) => (r.small ? 0.42 : 1)), unit = (h - top - 7) / tall.reduce((a, b) => a + b, 0), ends: number[] = [];
  tall.reduce((a, b) => (ends.push(a + b), a + b), 0);
  // where one half may be another's: above the last row that is a number, or at the gap in the only one
  const own = rows.map((r) => !r.small && /[#@]/.test(r.text)), last = own.lastIndexOf(true), one = own.filter(Boolean).length < 2, line = rows[last].text, gap = one ? [...line].findIndex((c, i) => i > 0 && !/[#@\w]/.test(c)) : -1, seam = one ? (gap > 0 ? gap : Math.round([...line].length / 2)) : 0;
  let at = one ? 0.5 : (top + ends[last - 1] * unit) / h;
  g.fillStyle = p.ground; g.fillRect(0, 0, W, H);
  for (let i = 0; i < across * down; i++) {
    const r = mulberry(300 + i), alphabet = [...letters], write = (t: string): string => t.replace(/[#@]/g, (c) => (c === '#' ? digits[Math.floor(r() * 10)] : alphabet[Math.floor(r() * alphabet.length)]));
    for (let k = 0; k < 8; k++) r();
    g.save();
    g.beginPath(); g.rect((i % across) * cw, Math.floor(i / across) * ch, cw, ch); g.clip();
    g.translate((i % across) * cw, Math.floor(i / across) * ch);
    if (p.art) { g.save(); g.scale(cw / 256, ch / 128); scene(g, 0, 0, p.art); g.restore(); }
    g.scale(cw / w, ch / h); // and from here on in millimetres
    if (p.stripe) { g.fillStyle = p.stripe[0]; if (bar) g.fillRect(0, 0, w, bar); g.fillRect(0, 0, side, h); g.fillRect(w - right, 0, right, h); }
    g.strokeStyle = p.ink; g.globalAlpha = 0.4; g.lineWidth = 1.6; g.beginPath(); g.roundRect(3, 3, w - 6, h - 6, 8); g.stroke(); g.globalAlpha = 1;
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    if (p.head) { g.fillStyle = p.name ?? p.ink; g.font = `600 13px ${FACE}`; g.fillText(p.head, w / 2, top - 2, w * 0.7); }
    g.fillStyle = p.ink;
    rows.forEach((row, j) => {
      const foot = top + ends[j] * unit, cap = Math.min(unit * tall[j] * 0.76, 74), size = cap / 0.72, base = foot - (unit * tall[j] - cap) / 2, room = w - side - right - 20, mid = side + (w - side - right) / 2;
      g.font = `bold ${size}px ${FACE}`;
      const wide = (t: string): number => Math.max(1, g.measureText(t.replace(/@/g, alphabet[1]).replace(/#/g, digits[0])).width), said = write(row.text), k = Math.min(1.06, room / wide(row.text));
      g.save();
      if (one && j === last) { // written away from the seam to both sides, so that it lies in the same place on all of them
        const a = [...said].slice(0, seam).join(''), b = [...said].slice(seam).join(''), A = wide([...row.text].slice(0, seam).join('')) * k, B = wide([...row.text].slice(seam).join('')) * k, x = mid + (A - B) / 2;
        at = x / w;
        g.translate(x, base); g.scale(k, 1); g.textAlign = 'right'; g.fillText(a, 0, 0); g.textAlign = 'left'; g.fillText(b, 0, 0);
      } else { g.translate(mid, base); g.scale(k, 1); g.fillText(said, 0, 0); }
      g.restore();
    });
    g.restore();
  }
  const t = new THREE.DataTexture(new Uint8Array(g.getImageData(0, 0, W, H).data), W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  t.userData = { at, one };
  return t;
}

/** How large they are where one is: two-wheels.ts makes them so. */
export const PLATED = { w: 0.19, h: 0.14 };
let kept: { of: string; sheet: THREE.DataTexture } | null = null;
/** The one sheet of a world, for those that stand and those that are ridden. To be asked for before the first of them is made. */
export function platesOf(doc: Pick<WorldDoc, 'place' | 'roads' | 'time'>): THREE.DataTexture {
  const p = bikePlate(doc), of = JSON.stringify(p);
  PLATED.w = p.w; PLATED.h = p.h;
  if (kept?.of !== of) kept = { of, sheet: bikeSheet(p) };
  return kept.sheet;
}

/** At a corner: the paint of a piece, and in its stead, on a plate, where on it that corner lies and which number it bears. `seed` is anything the whole bike shares, in the thousands
 *  at most. (Without a sheet: a blank one.) */
export const numbered = (paint: N, seed: N, sheet: THREE.Texture | null): N => {
  if (!sheet) return select(isPlate(attribute('stuff', 'vec3').z), vec3(0.7), paint);
  const n = BIKES.across * BIKES.down, r = fract(sin(seed.mul(12.9898)).mul(43758.5453)), a = floor(r.mul(n)), b = floor(fract(r.mul(977.3)).mul(n));
  return select(isPlate(attribute('stuff', 'vec3').z), vec3(attribute('paint', 'vec3').xy, a.add(b.mul(n))), paint);
};
export const isPlate = (code: N): N => code.greaterThan(PLATE - 0.5);
/** And the colour there. */
export const readPlate = (sheet: THREE.DataTexture, on: N): N => {
  const { w, h, across, down, cw, ch } = BIKES, n = across * down, k = floor(on.z.add(0.5)), { at, one } = sheet.userData as { at: number; one: boolean };
  const i = select((one ? on.x : on.y).lessThan(at), mod(k, n), floor(k.div(n))), L = positionWorld.sub(cameraPosition).length();
  const p = vec2(mod(i, across), floor(i.div(across))).add(clamp(on.xy, 0.008, 0.992)).mul(vec2(cw, ch)).div(vec2(w, h));
  return texture(sheet, p).level(clamp(L.mul(0.8).log2(), 0, 5)).rgb;
};
