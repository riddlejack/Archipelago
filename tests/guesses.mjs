// What people's AIs answer to "where was this taken" (site/src/reveal/guesses.ts): are the places read out of it?
//   node --experimental-strip-types --no-warnings tests/guesses.mjs
import { again, eyed, guesses, near, question, towns, unsure } from '../site/src/reveal/guesses.ts';
const tests = [
  ['as asked', 'It is the bridge.\n\nPLACE 41.88880, -87.62420 | 0.1 km | 70 % | Michigan Avenue Bridge, Chicago, USA\nPLACE -33.85, 151.21 | 12 km | 20 % | Sydney', [[41.8888, -87.6242, 0.1, 0.7, 'Michigan Avenue Bridge, Chicago, USA'], [-33.85, 151.21, 12, 0.2, 'Sydney']]],
  ['all in one line, as some apps paste it', 'PLACE 41.88880, -87.62420 | 0.1 km | 70 % | Chicago PLACE 48.85, 2.35 | 3 km | 5 % | Paris', [[41.8888, -87.6242, 0.1, 0.7, 'Chicago'], [48.85, 2.35, 3, 0.05, 'Paris']]],
  ['with stars, a list, another minus, no units', '1. **PLACE \u221245.65000, 168.40000 | 0.3 | 40 | Lumsden, New Zealand**', [[-45.65, 168.4, 0.3, null, null]]],
  ['compass letters and meters', 'PLACE 33.8568° S, 151.2153° E | 150 m | 90% | Opera House', [[-33.8568, 151.2153, 0.15, 0.9, 'Opera House']]],
  ['a far edge with decimals is no place', 'PLACE 45.18500, 5.72600 | 0.01 km | 90 % | Grenoble\nLINE 26.9,23.6 27.7,22.9', [[45.185, 5.726, 0.01, 0.9, 'Grenoble']]],
  ['only coordinates', '48.8584, 2.2945', [[48.8584, 2.2945, 5, null, '']]],
  ['told not to guess', 'ASK ME', 'ask'],
  ['the question itself, pasted by mistake', question('https://example.org/spot/'), null],
  ['the second question, pasted by mistake', again('48.85198, 2.40145  cafe: Le Buzenval'), null],
  ['nothing in it', 'I am sorry, I can\u2019t tell. Perhaps 2 or 3 places in Europe.', null],
  ['no such place', 'PLACE 141.2, 300.5 | 1 km | 10 % | nowhere', null],
];
let bad = 0;
for (const [what, text, want] of tests) {
  const got = guesses(text), good = Array.isArray(want) ? Array.isArray(got) && got.length === want.length && want.every(([a, b, r, c, n], i) => Math.abs(got[i].lat - a) < 1e-9 && Math.abs(got[i].lon - b) < 1e-9 && Math.abs(got[i].radius - r) < 1e-9 && (c === null || Math.abs(got[i].chance - c) < 1e-9) && (n === null || got[i].name === n)) : got === want;
  if (!good) bad++;
  console.log(good ? 'good' : 'BAD ', what, good ? '' : JSON.stringify(got));
}
const e = eyed('PLACE 1.5, 2.5 | 1 km | 50 % | x\n**ACROSS 24**\nLINE 0,31 4,33.5; 60,30 64%, 29% 70,28\nThat is all.'), fine = JSON.stringify(e) === JSON.stringify({ across: 24, high: null, line: [[[0, 0.31], [0.04, 0.335]], [[0.6, 0.3], [0.64, 0.29], [0.7, 0.28]]] }), none = eyed('PLACE 1.5, 2.5 | 1 km | 50 % | x\nLINE none');
console.log(fine ? 'good' : 'BAD ', 'the far land, traced', fine ? '' : JSON.stringify(e));
if (!fine || none.line.length || none.across !== null) bad++;
const [w] = guesses('PLACE 41.88880, -87.62420 | 0.1 km | 70 % | facing 350\u00b0 \u00b1 25 | Michigan Avenue Bridge'), [v] = guesses('PLACE 1.5, 2.5 | 1 km | 50 % | facing 10 +- 180 | x'), high = eyed('HIGH 38 m').high === 38 && eyed('HIGH 1.6').high === null;
const way = w.bearing === 350 && w.within === 25 && w.radius === 0.1 && w.chance === 0.7 && w.name === 'Michigan Avenue Bridge' && v.bearing === undefined && v.radius === 1 && high;
console.log(way ? 'good' : 'BAD ', 'which way it looked, and how high it was', way ? '' : JSON.stringify([w, v, eyed('HIGH 38 m')]));
if (!way) bad++;
const far = guesses("PLACE 48.83000, -3.48000 | 40 km | 40 % | Sentier des Douaniers, Ploumanac'h, France\nPLACE 48.84000, -3.47000 | 1 km | 20 % | Phare, Ploumanac'h, France\nPLACE 42.25000, 8.55000 | 30 km | 20 % | Calanques, Piana, France"), named = towns(far).map((t) => t.name);
const asks = unsure(far) && !unsure(guesses('48.8584, 2.2945')) && named.join('; ') === "Ploumanac'h, France; Piana, France" && near(far, { lat: 48.8, lon: -3.4 }).length === 2 && question(undefined, { name: 'Piana, France', lat: 42.25, lon: 8.55 }).includes('in or near Piana, France (42.250, 8.550)') && !question().includes('I remember') && guesses(question(undefined, { name: 'Piana, France', lat: 42.25, lon: 8.55 })) === null;
console.log(asks ? 'good' : 'BAD ', 'not sure of the town, and what is asked then', asks ? '' : JSON.stringify([named, guesses(question(undefined, { name: 'Piana, France', lat: 42.25, lon: 8.55 }))]));
if (!asks) bad++;
process.exit(bad ? 1 : 0);
