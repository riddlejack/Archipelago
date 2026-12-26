// A photo laid on the glass. Cameras and phones write into a picture where it was taken, which way it looked, how wide, and when: enough to stand on
// that spot. It is read here, in the visitor's own browser. The picture itself goes nowhere, and neither does its place, but for the map that is asked for.
import type { App } from '../../viewer/src/app';
import type { Pose } from '../../viewer/src/load';
import { el } from './dom';
import { shown } from './heic';
import { warm } from './reveal/auto';
import type { Eyed, Guess } from './reveal/guesses';
import type { Fit } from './reveal/tries';
import { where } from './world';

/** `placed`: whether the picture says where it was taken; most of those out of a phone don't, because Android takes that out on the way to a page and iPhones ask first. */
export interface Shot { placed: boolean; lat: number; lon: number; /** meters above the sea, some ten of them more or less */ high?: number | null; /** how many meters its place may be off, where it says so */ near?: number | null; /** degrees from north, null where the camera had no compass */ bearing: number | null; /** what its short and long side take in, degrees */ fov: [number, number] | null; tall: boolean; /** when, UTC */ ms: number | null; /** what the clock there said, where the picture doesn't say how that clock stood to UTC: "2024-05-01T14:30" */ clock: string | null; url: string; /** a picture of a print: what the camera wrote into it is about the camera and not about the print */ old?: boolean; /** whose photo it is, where it isn't the visitor's */ whose?: string; /** its exact camera in the finished place that stands there, known beforehand */ pose?: Pose & { vfov: number }; /** that place is only looked at, not walked in */ outside?: boolean; /** where the visitor's own AI thinks it was taken, best first (reveal/guesses.ts) */ guesses?: Guess[]; /** the camera, where the photo shows a famous sight (reveal/sights.ts); it takes some seconds */ sight?: Promise<Fit | null>; /** and what it saw in it of far land, and how wide it looks */ eyed?: Eyed; /** what the page sees in it by itself: where the sky ends, and what there is (reveal/auto.ts) */ study?: Promise<{ edge: number[]; shows: string[] } | null>; /** the same after a second look with a map, which it is taking now (reveal/look.ts); null where that brought nothing */ second?: Promise<{ all: Guess[]; eyed: Eyed } | null> }

type Tags = Map<number, number[] | string>;
/** What is written into a JPEG, HEIC, AVIF, PNG, WebP or TIFF: the same block of tags, somewhere in its first or last stretch. */
function tags(d: DataView): Tags[] {
  const at = begin(d);
  if (at < 0) return [];
  const le = d.getUint16(at) === 0x4949, u16 = (o: number) => d.getUint16(at + o, le), u32 = (o: number) => d.getUint32(at + o, le), size = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
  const read = (o: number): Tags => {
    const out: Tags = new Map();
    if (!o || at + o + 2 > d.byteLength) return out;
    for (let i = 0, n = Math.min(u16(o), 400); i < n; i++) {
      const e = o + 2 + i * 12;
      if (at + e + 12 > d.byteLength) break;
      const tag = u16(e), type = u16(e + 2), count = u32(e + 4), long = (size[type] ?? 0) * count, from = long > 4 ? u32(e + 8) : e + 8;
      if (!long || long > 4000 || at + from + long > d.byteLength) continue;
      if (type === 2) { let t = ''; for (let k = 0; k < count; k++) { const c = d.getUint8(at + from + k); if (!c) break; t += String.fromCharCode(c); } out.set(tag, t.trim()); continue; }
      const v: number[] = [];
      for (let k = 0; k < Math.min(count, 8); k++) {
        const p = from + k * size[type];
        v.push(type === 3 ? u16(p) : type === 4 ? u32(p) : type === 9 ? d.getInt32(at + p, le) : type === 5 ? u32(p) / u32(p + 4) : type === 10 ? d.getInt32(at + p, le) / d.getInt32(at + p + 4, le) : d.getUint8(at + p));
      }
      out.set(tag, v);
    }
    return out;
  };
  const main = read(u32(4)), sub = (t: number) => read(Number((main.get(t) as number[] | undefined)?.[0] ?? 0));
  return [main, sub(0x8769), sub(0x8825)];
}
/** Where the block begins, -1 if there is none. */
function begin(d: DataView): number {
  const tiff = (o: number) => o + 8 <= d.byteLength && ((d.getUint32(o) === 0x49492a00) || (d.getUint32(o) === 0x4d4d002a));
  if (tiff(0)) return 0;
  for (let o = 0; o + 14 < d.byteLength; o++) {
    if (d.getUint8(o) !== 0x45 && d.getUint8(o) !== 0x65) continue;
    const w = d.getUint32(o);
    if (w === 0x45786966 && d.getUint16(o + 4) === 0 && tiff(o + 6)) return o + 6; // "Exif" and two noughts: JPEG, HEIC, AVIF
    if (w === 0x45584946 && tiff(o + 8)) return o + 8; // WebP: "EXIF" and a length
    if (w === 0x65584966 && tiff(o + 4)) return o + 4; // PNG: "eXIf"
  }
  return -1;
}

const D = Math.PI / 180, num = (t: Tags, k: number): number | null => { const v = t.get(k); return Array.isArray(v) && Number.isFinite(v[0]) ? v[0] : null; };
const angle = (t: Tags, k: number, ref: number, minus: string): number | null => {
  const v = t.get(k), r = t.get(ref);
  if (!Array.isArray(v) || !v.slice(0, 3).every(Number.isFinite) || !v.length) return null;
  const a = v[0] + (v[1] ?? 0) / 60 + (v[2] ?? 0) / 3600;
  return typeof r === 'string' && r[0]?.toUpperCase() === minus ? -a : a;
};
const parts = (s: unknown): number[] | null => { const m = typeof s === 'string' ? /^(\d{4}):(\d\d):(\d\d)(?: (\d\d):(\d\d)(?::(\d\d))?)?/.exec(s) : null; return m ? m.slice(1).map((v) => Number(v ?? 0)) : null; };

/** What a photo says of itself; null where it is no picture at all. */
export async function shot(file: File): Promise<Shot | null> {
  if (!/^image\//.test(file.type) && !/\.(jpe?g|heic|heif|png|webp|avif|tiff?)$/i.test(file.name)) return null;
  warm();
  const seen = shown(file);
  const none: Tags = new Map(), most = 12e6, [main = none, sub = none, gps = none] = tags(new DataView(await file.slice(0, most).arrayBuffer()));
  const lat = angle(gps, 2, 1, 'S'), lon = angle(gps, 4, 3, 'W');
  const placed = lat !== null && lon !== null && !(lat === 0 && lon === 0) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180;
  const day = parts(gps.get(29)), hour = gps.get(7), when = parts(sub.get(0x9003)) ?? parts(main.get(0x0132)), zone = /^([+-])(\d\d):(\d\d)/.exec(String(sub.get(0x9011) ?? sub.get(0x9010) ?? ''));
  let ms: number | null = null;
  if (when && (zone || placed)) ms = Date.UTC(when[0], when[1] - 1, when[2], when[3], when[4], when[5] ?? 0) - (zone ? (zone[1] === '-' ? -1 : 1) * (Number(zone[2]) * 60 + Number(zone[3])) : Math.round(lon! / 15) * 60) * 60000;
  if (!zone && day && Array.isArray(hour) && hour.length === 3 && hour.every(Number.isFinite)) ms = Date.UTC(day[0], day[1] - 1, day[2], hour[0], hour[1], hour[2]);
  const over = num(gps, 6), under = gps.get(5), sea = placed && over !== null && over < 9000 ? (Array.isArray(under) && under[0] === 1 ? -over : over) : null;
  const f35 = num(sub, 0xa405), f = f35 && f35 > 4 ? f35 : null, across = (mm: number) => (2 * Math.atan(mm / 2 / f!)) / D, turned = [5, 6, 7, 8].includes(num(main, 0x0112) ?? 1);
  const wide = num(sub, 0xa002) ?? 0, high = num(sub, 0xa003) ?? 0, bearing = num(gps, 17);
  const clock = when && !zone && !(day && Array.isArray(hour)) ? new Date(Date.UTC(when[0], when[1] - 1, when[2], when[3], when[4])).toISOString().slice(0, 16) : null;
  return { placed, lat: placed ? lat! : NaN, lon: placed ? lon! : NaN, high: sea, near: placed ? num(gps, 31) : null, clock, bearing: bearing === null ? null : ((bearing % 360) + 360) % 360, fov: f ? [across(24), across(36)] : null, tall: turned ? wide >= high : high > wide, ms, url: URL.createObjectURL(await seen) };
}

/** How much of the height of a window the photo takes in, in degrees: all of what it shows has to fit. */
export function lens(s: Shot): number {
  if (!s.fov) return 55;
  const [short, long] = s.fov, up = s.tall ? long : short, side = s.tall ? short : long;
  return Math.max(20, Math.min(80, Math.max(up, (2 * Math.atan(Math.tan((side / 2) * D) * (innerHeight / innerWidth))) / D)));
}

/** Where the camera stood and how it looked, in a place that was made around that spot. */
export function stand(app: App, s: Shot): Pose {
  const { x, z } = where(app, s.lat, s.lon);
  return { position: [x, app.terrain.height(x, z) + 1.6, z], yaw: s.bearing ?? app.doc.look ?? 0, pitch: 2, roll: 0, vfov: lens(s) };
}

/** The photo as a print in the corner, to hold beside the copy. A press makes it large, another small. Where it was lined up, `hold` goes back to its very view and says
 *  where in the window the photo lies then: it is held up there against the place, and put down again by the next press. */
export function print(s: Shot, hold?: () => { x: number; y: number; w: number } | null): HTMLElement {
  const b = el('button', { type: 'button', class: 'original', 'aria-label': hold ? 'Your photo. Click to hold it up against the place.' : 'Your photo. Click to enlarge it.', onclick: () => {
    const on = b.toggleAttribute('data-large'), at = on ? hold?.() : null;
    b.toggleAttribute('data-held', !!at);
    Object.assign(b.style, at ? { left: `${at.x}px`, top: `${at.y}px`, width: `${at.w}px` } : { left: '', top: '', width: '' });
  } }), im = el('img', { src: s.url, alt: 'Your photo', draggable: 'false' });
  im.addEventListener('error', () => b.remove()); // (not every browser can show every kind)
  b.append(im);
  return b;
}

/** How light a photo is in its upper third, 0 to 255: where the sky is, mostly. Over 125 it was taken by day, under 40 at night. */
export async function light(url: string): Promise<number> {
  const im = new Image();
  im.src = url;
  await im.decode();
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
  c.width = c.height = 24;
  if (!g) return 90;
  g.drawImage(im, 0, 0, 24, 24);
  const d = g.getImageData(0, 0, 24, 8).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
  return sum / (d.length / 4);
}
