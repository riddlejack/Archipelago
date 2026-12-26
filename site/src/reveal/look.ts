// THE LINE TO THE VISITOR'S OWN AI, for whoever began with tools/spot/look.mjs: a small server on their own computer that hands the page the photo, and what their AI says of it
// word by word. Nothing is copied or pasted, and nothing waits for the last word: with the first place maps are drawn and the copy is begun, and while the AI looks a second time,
// now with three maps beside the photo, the first place is held against its houses already. That second look is taken twice at once, by two that don't hear each other: where
// both are sure of the same corner they were right 23 times of 25. The words and the maps were tried blind on 36 photos: 220 m off after the first look, 33 to 47 after the second.
import { drawn, NEAR, type Drawn, type Point } from './closer';
import { eyed, guesses, type Eyed, type Guess } from './guesses';

const KEY = new URLSearchParams(location.search).get('look');
/** Whether the page was opened that way. */
export const live = !!KEY && /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
const from = (path: string, more: RequestInit = {}): Promise<Response> => fetch(new URL(`/look/${path}`, location.href), { ...more, headers: { 'x-look': KEY! } });

/** The photo it was begun with. */
export async function laid(): Promise<File> {
  const r = await from('photo');
  if (!r.ok) throw new Error(`${r.status}`);
  const b = await r.blob();
  return new File([b], `photo.${b.type.split('/')[1] ?? 'jpg'}`, { type: b.type });
}

/** So many pixels along its longer side an AI is shown of the photo: it sees no more of a larger one. */
const SIDE = 1568;
interface Picture { kind: string; data: string }
const text64 = async (b: Blob): Promise<Picture> => { const f = new FileReader(); await new Promise((yes, no) => { f.onload = yes; f.onerror = no; f.readAsDataURL(b); }); return { kind: b.type, data: (f.result as string).split(',')[1] }; };
/** The photo drawn anew: smaller, and with nothing in it but what one sees. */
async function shrunk(url: string): Promise<Picture> {
  const im = new Image();
  im.src = url;
  await im.decode();
  const k = Math.min(1, SIDE / Math.max(im.naturalWidth, im.naturalHeight)), c = new OffscreenCanvas(Math.round(im.naturalWidth * k), Math.round(im.naturalHeight * k));
  c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height);
  return text64(await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 }));
}
/** Asks, and tells with every word what has been said so far. */
async function say(voice: number, words: string, pictures: Picture[], hear: (text: string) => void, signal: AbortSignal): Promise<string> {
  const r = await from('say', { method: 'POST', body: JSON.stringify({ voice, words, pictures }), signal });
  if (!r.ok || !r.body) throw new Error(`${r.status}`);
  let rest = '', all = '';
  for (const reader = r.body.pipeThrough(new TextDecoderStream()).getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) throw new Error('it broke off');
    const parts = (rest + value).split('\n\n');
    rest = parts.pop()!;
    for (const p of parts) {
      const m = JSON.parse(p.slice(6)) as { text?: string; done?: true; error?: string };
      if (m.error) throw new Error(m.error);
      if (m.done) return all;
      hear(all += m.text ?? '');
    }
  }
}

const FORM = 'PLACE 12.34567, -98.76543 | 0.3 km | 60 % | facing 135 +- 20 | name of the spot, town, country';
const FIRST = `Where did the camera stand? Answer at once, in lines, nothing else. First what you believe, best first, up to three really different places:
${FORM}
(the CAMERA's spot, not the thing it looks at; the radius you are 80 percent sure of: below 1 km only if you recognize this very spot; the chance; which way the middle of the photo looks, clockwise from north)
Then:
SIGNS every name in the photo that a map may know, as written, with semicolons between them: shops, streets, stations, no names of private persons; or none
ACROSS 67 (degrees the photo sees across its long side: phone 67, its wide lens 100, a long lens 10 to 30)
HIGH 1.6 (meters the camera was above the ground below it)
LINE 0,31 4,33.5 8,34; 60,30 64,29 (the far land's edge against the sky, percent of width and height from the top left, a point every 5 percent; a semicolon where something hides it; or none)
If it was taken indoors or is mainly a picture of a person, answer only: ASK ME`;
const SECOND = (maps: Drawn[], first: string | null): string => `${first ? `Where did the camera stand? At a first look at this photo alone somebody said:\n${first}\n\n` : ''}Three maps round ${first ? 'that' : 'your'} place, north up: far, wide, near. Latitudes in red and longitudes in blue at the edges, houses with their numbers or heights, brown lines are heights in meters, places numbered in pink. The place may be hundreds of meters or kilometers off, so begin with the far map: which bay, valley or quarter is it at all? Then: which street, quay, path or lookout sees the things in the photo in this order from left to right? Recognize, don't calculate. Answer in lines, nothing else, the PLACE first:
PLACE latitude, longitude | radius in km | chance | facing degrees +- degrees | name
(the camera's spot read off the grid to five decimals; the radius honest, right four times in five. A second PLACE line only if another spot fits as well)
SURE yes, maybe or no (yes: something in the photo would look different from the next street, cape or bend; no: it can't be on these maps)
ACROSS 67
PIN 215 31,42 church tower
(up to six things of the photo that carry a number on a map: number, percent of the photo's width and height where it meets the ground or water, or a peak's top; 31,- where you can't see its foot; what it is. Near and far, left and right. Only what you really recognize: a wrong one does more harm than two missing. A thing without a number: PIN 12.34567,-98.76543 31,42 name)

What the numbers mean:
${maps.map((m) => m.points.map((p) => `${p.n} ${p.what}${p.h ? ` ${Math.round(p.h)} m` : ''}`).join('; ')).join('\n')}

Named on the wide map:
${maps[1].words}`;

/** Something in the photo that the AI knows on the map: where it is there, and in the photo, as shares of its width and height (no height where its foot is hidden). */
export interface Pinned { lat: number; lon: number; h?: number; x: number; y: number | null; what: string }
export interface Heard { all: Guess[]; eyed: Eyed; /** the words it reads in the photo */ signs: string[]; sure: 'yes' | 'maybe' | 'no' | null; pins: Pinned[] }
/** What has been said so far: only lines that are finished, for half a longitude is another country. */
export function heard(text: string, whole = false, points: Point[] = []): Heard {
  const said = whole ? text : text.slice(0, text.lastIndexOf('\n') + 1), all = guesses(said), signs = /^[*\s]*SIGNS\s*:?\s*(.+)$/m.exec(said)?.[1] ?? '';
  return { all: Array.isArray(all) ? all : [], eyed: eyed(said), signs: /^none\b/i.test(signs) ? [] : signs.split(';').map((s) => s.replace(/["\u201c\u201d*]/g, '').trim()).filter((s) => s.length > 1 && s.length < 60).slice(0, 12),
    sure: (/^[*\s]*SURE\W+(yes|maybe|no)\b/im.exec(said)?.[1].toLowerCase() as Heard['sure'] | undefined) ?? null, pins: pins(said, points) };
}
function pins(said: string, points: Point[]): Pinned[] {
  const out: Pinned[] = [];
  for (const [, at, x, y, what] of said.matchAll(/^[*\s]*PIN\s+(\d{1,3}|-?\d+\.\d+\s*,\s*-?\d+\.\d+)\s+(\d+(?:\.\d+)?)\s*%?\s*,\s*(-|\d+(?:\.\d+)?)\s*%?\s*(.*)$/gm)) {
    const [lat, lon] = at.split(',').map(Number), p = lon === undefined ? points.find((q) => q.n === lat) : { lat, lon, h: undefined };
    if (p && +x <= 100 && !(+y > 100) && out.length < 8) out.push({ lat: p.lat, lon: p.lon, h: p.h, x: +x / 100, y: y === '-' ? null : +y / 100, what: what.trim().slice(0, 60) });
  }
  return out;
}

/** What the second look brought: the places, best first; `both`: two that didn't hear each other are sure of the same corner. */
export interface Second extends Heard { both: boolean }
export interface Look {
  /** the first look, whole; 'ask' where it would rather not guess */ first: Promise<Heard | 'ask'>;
  /** the second, with the maps; null where it brought nothing better */ second: Promise<Second | null>;
}
const apart = (a: { lat: number; lon: number }, b: { lat: number; lon: number }): number => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180)) * 111195;
/** So near each other two looks mean the same corner, meters. */
const SAME = 40;
/** So long the slower of the two is waited for, once one is sure, milliseconds. */
const PATIENCE = 4000;
/** What two second looks come to beside the first: null where neither is worth more than that. `far`: from the first place to the edge of the far map, meters. */
export function weigh(first: Heard, [a, b]: (Heard | null)[], far: number): Second | null {
  const good = [a, b].filter((h): h is Heard => !!h?.all.length && h.sure !== 'no' && (h.sure === 'yes' || apart(h.all[0], first.all[0]) < far)), sure = good.filter((h) => h.sure === 'yes'), best = sure[0] ?? good[0];
  if (!best) return null;
  const both = sure.length > 1 && apart(sure[0].all[0], sure[1].all[0]) < SAME, others = [...good.filter((h) => h !== best), first].flatMap((h) => h.all), all = [...best.all];
  for (const o of others) if (!all.some((n) => apart(n, o) < Math.max(1000 * o.radius, 50))) all.push(o);
  // (what was seen in the photo alone nobody says twice)
  return { ...best, all: all.slice(0, 5).map((g) => (both ? g : { ...g, once: true })), both, signs: first.signs, eyed: { across: best.eyed.across ?? first.eyed.across, high: best.eyed.high ?? first.eyed.high, line: best.eyed.line.length ? best.eyed.line : first.eyed.line } };
}

/** All looks at a photo. `on` hears of everything new as it comes. */
export function look(url: string, on: { said?: (h: Heard) => void }, signal: AbortSignal): Look {
  const photo = shrunk(url);
  let maps: Promise<Drawn[]> | null = null, km = 0;
  // (drawn as soon as there is a place, while the rest of the answer is still being said)
  const draw = (g: Guess): Promise<Drawn[]> => {
    const r = g.radius, wide = Math.min(3, Math.max(0.35, 1.2 * r));
    km = Math.min(16, Math.max(1.4, 4 * r));
    const all = Promise.all([drawn(g, km, { numbers: 70, from: 401 }, signal), drawn(g, wide, { numbers: 90, from: 1 }, signal), drawn(g, Math.min(wide / 2.2, Math.max(0.16, 0.35 * r)), { numbers: 130, from: 201 }, signal)]);
    all.catch(() => undefined);
    return all;
  };
  const worth = (g: Guess): boolean => g.radius > NEAR / 5 && g.radius <= 40; // (or no map would hold it)
  const first = (async (): Promise<Heard | 'ask'> => {
    const text = await say(1, FIRST, [await photo], (t) => { const h = heard(t); if (h.all.length && worth(h.all[0])) maps ??= draw(h.all[0]); on.said?.(h); }, signal), h = heard(text, true);
    if (h.all.length) return h;
    if (guesses(text) === 'ask') return 'ask';
    throw new Error('Your AI named no place.');
  })();
  const second = (async (): Promise<Second | null> => {
    const h = await first;
    if (h === 'ask' || !worth(h.all[0])) return null;
    const three = await (maps ??= draw(h.all[0])), points = three.flatMap((m) => m.points), shown = await Promise.all(three.map((m) => text64(m.picture))), [g] = h.all;
    const line = `PLACE ${g.lat}, ${g.lon} | ${g.radius} km | ${Math.round(100 * g.chance)} % | ${g.name}`;
    const got: (Heard | null)[] = [null, null], looks = [1, 2].map(async (v, i) => { got[i] = heard(await say(v, SECOND(three, v > 1 ? line : null), v > 1 ? [await photo, ...shown] : shown, () => undefined, signal), true, points); return got[i]; }).map((p) => p.catch((e: unknown) => { if (!signal.aborted) console.warn('no second look', e); return null; }));
    // (once one is sure the other has a little time left to say the same)
    await Promise.race([Promise.all(looks), ...looks.map((p) => p.then((r) => new Promise((f) => { if (r?.sure === 'yes') setTimeout(f, PATIENCE); })))]);
    console.debug('looks:', JSON.stringify(got.map((r) => r && [r.sure, r.all[0]?.lat, r.all[0]?.lon, r.all[0]?.radius, r.pins.length])));
    return weigh(h, got, 1000 * km);
  })().catch((e: unknown) => { if (!signal.aborted) console.warn('no second look', e); return null; });
  return { first, second };
}
