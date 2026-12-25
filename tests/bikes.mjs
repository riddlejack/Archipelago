// Number plates of what stands on two wheels (viewer/src/bike-plates.ts): the pattern, the size and the colours of the country, and of the town where that is in the number.
//   node --experimental-transform-types --no-warnings tests/bikes.mjs
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent("export const resolve = (s, c, next) => /[?]worker/.test(s) ? { url: 'data:text/javascript,export default class {}', shortCircuit: true } : next(/^\\.\\.?\\//.test(s) && !/\\.\\w+$/.test(s) ? s + '.ts' : s, c);"));
globalThis.location = new URL('http://localhost/');
const { bikePlate } = await import('../viewer/src/bike-plates.ts');

let bad = 0;
const check = (ok, what) => { console.log(ok ? 'good ' : 'WRONG', what); if (!ok) bad++; };
const white = [['white', 'black', 'long'], ['white', 'black', 'long']], look = ([front, rear], stripe = ['none', 'none']) => ({ plates: { front, rear, stripe } });
const of = (place, roads, year = 2025) => bikePlate({ place, roads, time: { utc: `${year}-06-01T10:00:00Z` } }), says = (p) => p.rows.map((r) => r.text).join(' / ');

const italy = of({ cc: 'IT', rc: 'IT-72', locality: 'Napoli' }, look(white, ['blue', 'both']));
check(says(italy) === '@@ / #####' && italy.w === 0.177 && italy.h === 0.177 && italy.stripe?.[1] === 'both', `Italy: a square with two letters over five figures, blue at both ends (${says(italy)})`);
check(says(of({ cc: 'IN', rc: 'IN-MH', locality: 'Nashik' }, look(white))) === 'MH## / @@####', 'India: the state first');
check(says(of({ cc: 'VN', locality: 'Hà Nội' })) === '29-@# / ###.##' && says(of({ cc: 'VN', locality: 'Đà Nẵng' })).startsWith('43-'), 'Vietnam: the number of the city, however its name is written');
check(says(of({ cc: 'VN', locality: 'Somewhere' })).startsWith('##-'), 'and any where none is known');
const java = of({ cc: 'ID', rc: 'ID-YO' }), before = of({ cc: 'ID', rc: 'ID-YO' }, undefined, 2015);
check(says(java).startsWith('AB ####') && java.ground === before.ink && java.ink === before.ground, 'Indonesia: white since 2022, black before');
check(of({ cc: 'GB' }, look([white[0], ['yellow', 'black', 'long']])).ground !== italy.ground, 'Britain: yellow behind, as on a car');
const york = of({ cc: 'US', rc: 'US-NY', region: 'New York' }, look([['gold', 'blue', 'us'], ['gold', 'blue', 'us']]));
check(york.head === 'NEW YORK' && york.w === 0.178, 'a state of the Union: its name over the number, seven inches wide');
check(says(of({ cc: 'DE', locality: 'Berlin' }, look(white))) === 'B / @@ ####', 'Germany: the town over the rest');
check(of({ cc: 'JP', locality: '京都市' }).rows[0].text === '京都市', 'Japan: the town over the number');
for (const cc of ['XX', 'ZW', 'FJ', 'SE']) { const p = of({ cc, locality: 'A/B' }); check(p.rows.length === 2 && p.rows.every((r) => r.text), `${cc || 'nowhere'}: the car's number in two rows (${says(p)})`); }
process.exit(bad ? 1 : 0);
