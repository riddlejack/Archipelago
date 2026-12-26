// THE LINE TO THE VISITOR'S OWN AI, for whoever began with tools/spot/look.mjs: a small server on their own computer that hands the page the photo, and what their AI says of it
// word by word. Nothing is copied or pasted, and nothing waits for the last word: with the first place the maps are fetched, and while the AI looks a second time, now with a
// map beside the photo that the page has drawn, the first place is held against its houses already.
import { closer, NEAR } from './closer';
import { eyed, guesses, type Eyed, type Guess } from './guesses';

const KEY = new URLSearchParams(location.search).get('look');
/** Whether the page was opened that way. */
export const live = !!KEY && /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
const from = (path: string, more: RequestInit = {}): Promise<Response> => fetch(new URL(`/look/${path}`, location.href), { ...more, headers: { 'x-look': KEY! } });

/** The photo it was begun with. */
export async function laid(): Promise<File> {
  const r = await from('photo');
  if (!r.ok) throw new Error(`${r.status}`);
  return new File([await r.blob()], 'photo');
}

/** So many pixels along its longer side an AI is shown of the photo: it sees no more of a larger one. */
const SIDE = 1568;
interface Picture { kind: string; data: string }
const text64 = async (b: Blob): Promise<Picture> => { const f = new FileReader(); await new Promise((yes, no) => { f.onload = yes; f.onerror = no; f.readAsDataURL(b); }); return { kind: b.type, data: (f.result as string).split(',')[1] }; };
/** The photo drawn anew: smaller, and with nothing in it but what one sees. */
async function drawn(url: string): Promise<Picture> {
  const im = new Image();
  im.src = url;
  await im.decode();
  const k = Math.min(1, SIDE / Math.max(im.naturalWidth, im.naturalHeight)), c = new OffscreenCanvas(Math.round(im.naturalWidth * k), Math.round(im.naturalHeight * k));
  c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height);
  return text64(await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 }));
}
/** Asks, and tells with every word what has been said so far. */
async function say(words: string, pictures: Picture[], hear: (text: string) => void, signal: AbortSignal): Promise<string> {
  const r = await from('say', { method: 'POST', body: JSON.stringify({ words, pictures }), signal });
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
const FIRST = `Where did the CAMERA stand when this photo was taken?

If this is mainly a picture of a person, or was taken indoors, answer only: ASK ME

Otherwise begin your answer at once with up to three places, best first, one line each, just like this:
${FORM}
That is latitude and longitude, the radius in km you are 80 percent sure of, the chance that it is this place, the compass direction from the camera to the middle of the photo and how far off that may be (+- 180 if you can't tell), and its name. Be honest about the radius: below 0.3 km only if you recognize this very spot. The second and third are truly different places, not small shifts of the first.

Then these lines about the photo:
SIGNS every word you can read in it, separated by semicolons, or none
ACROSS how many degrees it sees across its long side (a phone's main camera about 67, its wide one 100 to 105, a long lens 10 to 30)
HIGH how many meters the camera was above the ground right below it: 1.6 for somebody standing, more from a window, a roof, a ship or a drone
LINE the edge where the sky meets far land or the open sea, as points in percent of the width from the left and of the height from the top, from left to right, like 0,31 4,33.5 8,34; 60,30 64,29 with a semicolon where something near hides it. LINE none if there is no far land.`;
const SECOND = (km: number, words: string): string => `Here are two maps round your first place, north up, the wide one and a closer one. Red lines are latitudes, blue ones longitudes, houses carry their heights, and the orange cone is the view you had in mind.

What does the photo show from left to right, near and far? Which street, corner, quay or path on the maps sees those things in that order? Work out from two things on the map which way the camera looked.

Named on the wide map:
${words}

Begin your answer at once with the spot where the CAMERA stood, read off the grid to five decimals:
${FORM}
0.01 to 0.03 km only if you can name something in the photo that would look different one corner farther on. If the maps don't tell you better than before, give the same spot again: moving a good one away is the worst mistake. If the photo can't have been taken within ${km.toFixed(1)} km of it, give the place you now believe in.
Then ACROSS and HIGH again, as before.`;

export interface Heard { all: Guess[]; eyed: Eyed; /** the words it reads in the photo */ signs: string[] }
/** What has been said so far: only lines that are finished, for half a longitude is another country. */
export function heard(text: string, whole = false): Heard {
  const said = whole ? text : text.slice(0, text.lastIndexOf('\n') + 1), all = guesses(said), signs = /^[*\s]*SIGNS\s*:?\s*(.+)$/m.exec(said)?.[1] ?? '';
  return { all: Array.isArray(all) ? all : [], eyed: eyed(said), signs: /^none\b/i.test(signs) ? [] : signs.split(';').map((s) => s.replace(/["\u201c\u201d*]/g, '').trim()).filter((s) => s.length > 1 && s.length < 60).slice(0, 12) };
}

export interface Look {
  /** the first look, whole; 'ask' where it would rather not guess */ first: Promise<Heard | 'ask'>;
  /** the second, with the maps; null where there was nothing to gain by it, or it went wrong */ second: Promise<Heard | null>;
}
/** Two looks at a photo in one talk. `on` hears of everything new as it comes. */
export function look(url: string, on: { said?: (h: Heard) => void; map?: (picture: Blob, g: Guess) => void }, signal: AbortSignal): Look {
  const first = (async (): Promise<Heard | 'ask'> => {
    const text = await say(FIRST, [await drawn(url)], (t) => on.said?.(heard(t)), signal), h = heard(text, true);
    if (h.all.length) return h;
    if (guesses(text) === 'ask') return 'ask';
    throw new Error('it named no place');
  })();
  const second = (async (): Promise<Heard | null> => {
    const h = await first;
    if (h === 'ask') return null;
    const [g] = h.all;
    if (g.radius <= NEAR || g.radius > 10) return null; // (it knows the very corner; or no map of a town would hold it)
    const km = Math.min(1.5, Math.max(0.25, 1.2 * g.radius)), maps = await Promise.all([km, Math.max(0.2, km / 3)].map((k) => closer({ ...g, radius: k / 1.2 }, h.eyed, signal)));
    on.map?.(maps[1].picture, g);
    const text = await say(SECOND(km, maps[0].words), await Promise.all(maps.map((m) => text64(m.picture))), (t) => on.said?.(heard(t)), signal), then = heard(text, true);
    if (!then.all.length) return null;
    // (what it saw in the photo alone it need not say twice; and its other places stay in the running behind the one it has now)
    const e = then.eyed;
    return { all: [...then.all, ...h.all.filter((o) => !then.all.some((n) => Math.hypot(n.lat - o.lat, (n.lon - o.lon) * Math.cos((o.lat * Math.PI) / 180)) * 111.2 < Math.max(o.radius, 0.05)))].slice(0, 5), eyed: { across: e.across ?? h.eyed.across, high: e.high ?? h.eyed.high, line: e.line.length ? e.line : h.eyed.line }, signs: h.signs };
  })().catch((e: unknown) => { if (!signal.aborted) console.warn('no second look', e); return null; });
  return { first, second };
}
