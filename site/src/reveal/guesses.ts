// NOBODY REMEMBERS WHERE: a photo without a place is shown to the visitor's own AI. The page can't send it there and doesn't: the visitor does, together with the
// question below, and lays the answer back on the page. An AI that sees pictures names the right town for most photos, and it is told that hills, streets and roofs are
// held against its guesses afterwards, so that it gives several and is honest about how far off each may be. What it says only chooses where to look.

/** A place a photo may be from: `radius` in kilometers, `chance` 0 to 1; `bearing`: which way the camera looked there, degrees from north, `within` so many. */
export interface Guess { lat: number; lon: number; radius: number; chance: number; name: string; bearing?: number; within?: number; /** two looks were asked and don't both say so */ once?: boolean; /** not an AI's: the visitor has moved the map there */ hand?: true }

const EXAMPLE = 'PLACE 12.34567, -98.76543 | 0.3 km | 60 % | facing 135 +- 20 | name of the spot, town, country';
const WIDE = 'ACROSS 67', HIGH = 'HIGH 1.6', LAND = 'LINE 0,31 4,33.5 8,34; 60,30 64,29';
const ANSWER = `${EXAMPLE}

That is the latitude and longitude in degrees, the radius in km that you are 80 percent sure of, the chance that it is this place, which way the camera looked there, and its name. FACING is the compass direction from the camera to the middle of the photo, in degrees clockwise from north (90 is east), and how far off that may be: work it out from which street or side of a building it shows, from what stands behind it on a map, or from the shadows and the time of day. If you can't, say +- 180.

Then three more lines about the photo itself:

${WIDE}
${HIGH}
${LAND}

ACROSS is how many degrees you think the photo sees across its long side (a phone's main camera about 67, its wide one about 100 to 105, a long lens 10 to 30). HIGH is how many meters the camera was above the ground or street right below it: 1.6 for somebody standing, also on a bridge or a hill, and more from a window, a balcony, a roof, a tower, a ship or a drone. LINE is the edge where the sky meets far land (hills, mountains, islands, a far coast) or the open sea, traced by eye: points as percent of the photo's width from the left and of its height from the top, from left to right, one about every 3 to 5 percent and at every peak, dip and bend. Put a semicolon where something near hides that edge (trees, roofs, poles, people) or a cloud covers it, and go on after it. Pale snow against a pale sky counts. Write LINE none if there is no far land or sea.`;
/** The question for the visitor's AI. `tools`: where the page keeps the map tool (tools/spot/), for an AI that can run commands. `town`: what the visitor remembers. */
export const question = (tools?: string, town?: { name: string; lat: number; lon: number }): string => `Where was the photo taken that I am giving you with this?${town ? ` I remember that it was in or near ${town.name} (${town.lat.toFixed(3)}, ${town.lon.toFixed(3)}), so look for the spot there.` : ''}

First read every word in the photo, however small: shops, street names, buses, posters, number plates. Look the names up; one sign often leads to the very corner.

Then find where the CAMERA stood. Look at buildings, plants, road markings, the shape of the land and the line of the hills. If you can search the web or look at maps, use them to pin the spot down, for a few minutes at most.

If this is mainly a picture of a person, or was taken indoors, don't guess. Answer only: ASK ME

Otherwise give up to five places, best first: the exact spot if you can name it, then truly different spots, towns or countries that would fit as well, not small shifts of the first. A program will hold my photo against the map at each of them, so be honest about how far off you may be. Below 1 km only if you recognize this very spot; if you recognize the area but not the spot, say how large the area is; if nothing in the photo names the place, say how far your guess could really be off, 50 or 200 km.${tools ? `

If you can run commands, look a second time with a map. It brings most photos from hundreds of meters to some fifteen, so it is worth half a minute. Put ${tools}map.mjs, ${tools}sheet.mjs and ${tools}chrome.mjs into an empty folder (short scripts that only draw OpenStreetMap; they need Node and Chrome, and send nothing of the photo) and run

node map.mjs --at LAT,LON --km KM --out map.png

round your best guess, with KM 1.2 times your radius, 0.25 to 1.5. Look at map.png: which street, corner, quay or path sees the things in the photo in that order from left to right? Then draw it closer round that spot, with your view as a cone: --km 0.2 --mark LAT,LON,FACING,ACROSS. What stands in the cone must be what the photo shows, in the same order. Names you can read on signs, but don't know, are looked up over the whole Earth by ${tools}name.mjs: node name.mjs "Place Georges Bertin". For a coast, a lookout or hills ${tools}stand.mjs works the spot out: pair four to eight points of the photo, near and far, left and right, with the map (a cape's end, a peak, a rock, a bend of the road), as in node stand.mjs photo.jpg --near LAT,LON,KM --about ACROSS --pin "cape:.35,.41=48.0391,-4.7401" --pin "peak:.27,.34=43.7410,-110.8024,4199" (shares of the photo's width and height from its top left; a height above the sea where you know it), look at the picture it draws, and drop any point that lies far off. Move the spot until it all fits, read it off the grid to five decimals, and give the radius you then believe: 0.01 to 0.03 km only if you can name something in the photo that would look different one street or corner farther on. Where the map left you in doubt, give the spot from it first and your first guess in a line of its own after it; where nothing on it fits, keep your first guess and its radius.` : ''}

End your answer with one line for each place, just like this:

${ANSWER}`;
const NAMED = 'Named on the map:';
/** The second one, that goes with a map the page has drawn (closer.ts). */
export const again = (words: string, /** the visitor has moved the map: so many meters round its middle */ told?: number): string => `Here is a map${told ? '' : ' round the place you named'}, north up.${told ? ` I remember now: I took it within ${told} m of the middle of this map.` : ''} Red lines are latitudes, blue ones longitudes; houses carry their heights, and an orange cone, if there is one, is the view you had in mind.

Hold my photo against it. What is seen from left to right, near and far? Which street, corner, quay or path sees these things in this order? Work out from two things on the map which way the camera looked. Read the spot where the CAMERA stood off the grid to five decimals, and say honestly how far off you may still be: 0.01 to 0.03 km only if you can name something in the photo that would look different one street or corner farther on. If you can't tell better than before, give the same spot and radius again. If the photo can't have been taken on this map, name the place you now believe in.

${NAMED}
${words}

End your answer with one line for each place, the best first, just like this:

${ANSWER}`;

/** What it says of the photo itself: the degrees it sees across its long side, how high the camera was, and the edge of far land as points in shares of its width and height, a list for each stretch. */
export interface Eyed { across: number | null; /** meters over the ground below, where that is more than somebody standing there */ high: number | null; line: [number, number][][] }
export function eyed(answer: string): Eyed {
  const plain = answer.replace(/[*`_]/g, ''), up = [...plain.matchAll(/\bHIGH\s*:?\s*(\d+(?:[.]\d+)?)/g)].pop(), wide = [...plain.matchAll(/\bACROSS\s*:?\s*(\d+(?:[.]\d+)?)/g)].pop(), edge = [...plain.matchAll(/\bLINE\s*:?\s*([\d.,;\s%()]+)/g)].pop();
  const line = (edge?.[1] ?? '').split(';').map((s) => [...s.matchAll(/(\d+(?:[.]\d+)?)\s*%?\s*,\s*(\d+(?:[.]\d+)?)/g)].map((m): [number, number] => [+m[1] / 100, +m[2] / 100]).filter(([x, y]) => x <= 1 && y <= 1)).filter((s) => s.length > 1);
  return { across: wide && +wide[1] >= 3 && +wide[1] <= 170 ? +wide[1] : null, high: up && +up[1] >= 4 && +up[1] <= 600 ? +up[1] : null, line };
}

const NUMBER = '[-+]?\\d{1,3}[.]\\d+', PAIR = new RegExp(`(${NUMBER})\\s*°?\\s*([NS])?\\s*[,;/ ]\\s*(${NUMBER})\\s*°?\\s*([EWO])?(?![\\d.])`, 'i');
/** What an AI has answered: its places, best first; 'ask' where it was told not to guess; null where there is no place in it. */
export function guesses(answer: string): Guess[] | 'ask' | null {
  const out: Guess[] = [];
  if (answer.includes(NAMED)) return null; // (the second question, pasted by mistake)
  for (const raw of answer.replace(/[\u2212\u2013]/g, '-').split(/\n|(?=\b(?:PLACE|LINE|ACROSS|HIGH|PIN|SIGNS|SURE)\s)/)) {
    const line = raw.replace(/[*`_]/g, ''), p = PAIR.exec(line);
    if (!p || line.includes('12.34567, -98.76543') || line.includes('I remember that it was in or near') || /^\s*(LINE|ACROSS|HIGH|PIN|SIGNS|SURE)\b/i.test(line)) continue; // (points of the far land's edge look like places)
    const lat = +p[1] * (p[2]?.toUpperCase() === 'S' && +p[1] > 0 ? -1 : 1), lon = +p[3] * (p[4]?.toUpperCase() === 'W' && +p[3] > 0 ? -1 : 1);
    if (Math.abs(lat) > 85 || Math.abs(lon) > 180) continue;
    let rest = line.slice(p.index + p[0].length);
    const take = (r: RegExp): RegExpExecArray | null => { const m = r.exec(rest); if (m) rest = rest.slice(0, m.index) + ' ' + rest.slice(m.index + m[0].length); return m; };
    const way = take(/\bfacing\s*:?\s*(\d{1,3}(?:[.]\d+)?)\s*(?:°|deg\w*)?\s*(?:(?:±|\+\s*\/?\s*-|give or take)\s*(\d{1,3}(?:[.]\d+)?)\s*(?:°|deg\w*)?)?/i), within = way ? +(way[2] ?? 45) : 180;
    const share = take(/(\d+(?:[.]\d+)?)\s*(?:%|percent)/i), far = take(/(\d+(?:[.]\d+)?)\s*(km|kilomet\w*|m|met\w*)\b/i) ?? take(/^[\s|,;:(]*(\d+(?:[.]\d+)?)(?=\s*(?:[|,;)]|$))/), radius = far ? +far[1] / (/^m/i.test(far[2] ?? '') ? 1000 : 1) : 5;
    const name = rest.replace(/^[\s|,;:()\u2014-]+|[\s|,;:(\u2014-]+$/g, '').replace(/\s*\|\s*/g, ' ').replace(/\s+/g, ' ').slice(0, 80);
    if (out.some((g) => Math.hypot(g.lat - lat, g.lon - lon) < 1e-4)) continue;
    out.push({ lat, lon, radius: Math.min(500, Math.max(0.005, radius)), chance: share ? Math.min(1, +share[1] / 100) : 0, name, ...(within <= 90 ? { bearing: +way![1] % 360, within: Math.max(10, within) } : {}) });
  }
  if (out.length) return out.slice(0, 5).map((g, i, all) => ({ ...g, chance: g.chance || 0.5 / all.length / (i + 1) }));
  return !answer.includes(EXAMPLE) && /\bask me\b/i.test(answer) ? 'ask' : null; // (the question itself, pasted by mistake, is no answer)
}

/** An AI that says 5 km or less is right about the town (never more than 1.3 km off in 52 photos); one that says more has often the wrong country. Then a town that somebody remembers is worth more
 *  than all of its guesses. */
export const unsure = (all: Guess[]): boolean => all[0].radius > 5;
const apart = (a: { lat: number; lon: number }, b: { lat: number; lon: number }): number => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180)) * 111.2;
/** The towns among its guesses, to choose from: "Sentier des Douaniers, Ploumanac'h, France" is "Ploumanac'h, France". */
export function towns(all: Guess[], most = 3): { name: string; guess: Guess }[] {
  const out: { name: string; guess: Guess }[] = [];
  for (const guess of all) {
    const parts = guess.name.split(',').map((w) => w.trim()).filter(Boolean), name = parts.slice(-2).join(', ');
    if (name && out.length < most && !out.some((o) => o.name === name || apart(o.guess, guess) < 25)) out.push({ name, guess });
  }
  return out;
}
/** Those of its guesses that lie in or near the town somebody remembers, or on the island, kilometers. */
export const near = (all: Guess[], town: { lat: number; lon: number }, within = 40): Guess[] => all.filter((g) => apart(town, g) <= within);
