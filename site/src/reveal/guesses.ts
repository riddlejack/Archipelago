// NOBODY REMEMBERS WHERE: a photo without a place is shown to the visitor's own AI. The page can't send it there and doesn't: the visitor does, together with the
// question below, and lays the answer back on the page. An AI that sees pictures names the right town for most photos, and it is told that hills, streets and roofs are
// held against its guesses afterwards, so that it gives several and is honest about how far off each may be. What it says only chooses where to look.

/** A place a photo may be from: `radius` in kilometers, `chance` 0 to 1. */
export interface Guess { lat: number; lon: number; radius: number; chance: number; name: string }

const EXAMPLE = 'PLACE 12.34567, -98.76543 | 0.3 km | 60 % | name of the spot, town, country';
const WIDE = 'ACROSS 67', LAND = 'LINE 0,31 4,33.5 8,34; 60,30 64,29';
export const QUESTION = `Where was the photo taken that I am giving you with this?

Find where the CAMERA stood. Look at signs, buildings, plants, road markings, the shape of the land and the line of the hills. If you can search the web or look at maps, use them to pin the spot down, for a few minutes at most.

If this is mainly a picture of a person, or was taken indoors, don't guess. Answer only: ASK ME

Otherwise give up to five places, best first: the exact spot if you can name it, then truly different spots, towns or countries that would fit as well, not small shifts of the first. A program will hold my photo against the map at each of them, so be honest about how far off you may be. Below 1 km only if you recognize this very spot; if you recognize the area but not the spot, say how large the area is; if nothing in the photo names the place, say how far your guess could really be off, 50 or 200 km. End your answer with one line for each place, just like this:

${EXAMPLE}

That is the latitude and longitude in degrees, the radius in km that you are 80 percent sure of, the chance that it is this place, and its name.

Then two more lines, so that hills can be found:

${WIDE}
${LAND}

ACROSS is how many degrees you think the photo sees across its long side (a phone's main camera about 67, its wide one about 100 to 105, a long lens 10 to 30). LINE is the edge where the sky meets far land (hills, mountains, islands, a far coast) or the open sea, traced by eye: points as percent of the photo's width from the left and of its height from the top, from left to right, one about every 3 to 5 percent and at every peak, dip and bend. Put a semicolon where something near hides that edge (trees, roofs, poles, people) or a cloud covers it, and go on after it. Pale snow against a pale sky counts. Write LINE none if there is no far land or sea.`;

/** What it says of the photo itself: the degrees it sees across its long side, and the edge of far land as points in shares of its width and height, a list for each stretch. */
export interface Eyed { across: number | null; line: [number, number][][] }
export function eyed(answer: string): Eyed {
  const plain = answer.replace(/[*`_]/g, ''), wide = [...plain.matchAll(/\bACROSS\s*:?\s*(\d+(?:[.]\d+)?)/g)].pop(), edge = [...plain.matchAll(/\bLINE\s*:?\s*([\d.,;\s%()]+)/g)].pop();
  const line = (edge?.[1] ?? '').split(';').map((s) => [...s.matchAll(/(\d+(?:[.]\d+)?)\s*%?\s*,\s*(\d+(?:[.]\d+)?)/g)].map((m): [number, number] => [+m[1] / 100, +m[2] / 100]).filter(([x, y]) => x <= 1 && y <= 1)).filter((s) => s.length > 1);
  return { across: wide && +wide[1] >= 3 && +wide[1] <= 170 ? +wide[1] : null, line };
}

const NUMBER = '[-+]?\\d{1,3}[.]\\d+', PAIR = new RegExp(`(${NUMBER})\\s*°?\\s*([NS])?\\s*[,;/ ]\\s*(${NUMBER})\\s*°?\\s*([EWO])?(?![\\d.])`, 'i');
/** What an AI has answered: its places, best first; 'ask' where it was told not to guess; null where there is no place in it. */
export function guesses(answer: string): Guess[] | 'ask' | null {
  const out: Guess[] = [];
  for (const raw of answer.replace(/[\u2212\u2013]/g, '-').split(/\n|(?=\bPLACE\s)/)) {
    const line = raw.replace(/[*`_]/g, ''), p = PAIR.exec(line);
    if (!p || line.includes('12.34567, -98.76543')) continue;
    const lat = +p[1] * (p[2]?.toUpperCase() === 'S' && +p[1] > 0 ? -1 : 1), lon = +p[3] * (p[4]?.toUpperCase() === 'W' && +p[3] > 0 ? -1 : 1);
    if (Math.abs(lat) > 85 || Math.abs(lon) > 180) continue;
    let rest = line.slice(p.index + p[0].length);
    const take = (r: RegExp): RegExpExecArray | null => { const m = r.exec(rest); if (m) rest = rest.slice(0, m.index) + ' ' + rest.slice(m.index + m[0].length); return m; };
    const share = take(/(\d+(?:[.]\d+)?)\s*(?:%|percent)/i), far = take(/(\d+(?:[.]\d+)?)\s*(km|kilomet\w*|m|met\w*)\b/i) ?? take(/^[\s|,;:(]*(\d+(?:[.]\d+)?)(?=\s*(?:[|,;)]|$))/), radius = far ? +far[1] / (/^m/i.test(far[2] ?? '') ? 1000 : 1) : 5;
    const name = rest.replace(/^[\s|,;:()\u2014-]+|[\s|,;:(\u2014-]+$/g, '').replace(/\s*\|\s*/g, ' ').replace(/\s+/g, ' ').slice(0, 80);
    if (out.some((g) => Math.hypot(g.lat - lat, g.lon - lon) < 1e-4)) continue;
    out.push({ lat, lon, radius: Math.min(500, Math.max(0.02, radius)), chance: share ? Math.min(1, +share[1] / 100) : 0, name });
  }
  if (out.length) return out.slice(0, 5).map((g, i, all) => ({ ...g, chance: g.chance || 0.5 / all.length / (i + 1) }));
  return !answer.includes(EXAMPLE) && /\bask me\b/i.test(answer) ? 'ask' : null; // (the question itself, pasted by mistake, is no answer)
}
