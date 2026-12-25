// Are the houses that are younger than a photo left out, and only those (viewer/src/lineup/years.ts)? The city's list is a made-up one, handed over in place of the line.
//   node --experimental-strip-types --no-warnings tests/years.mjs
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent("export const resolve = (s, c, next) => next(/^\\.\\.?\\//.test(s) && !/\\.\\w+$/.test(s) ? s + '.ts' : s, c);"));
const { stood } = await import('../viewer/src/lineup/years.ts'), { Frame } = await import('../viewer/src/draft/frame.ts');

let bad = 0;
const check = (ok, what) => { console.log(ok ? 'good ' : 'WRONG', what); if (!ok) bad++; };
const frame = new Frame(41.8885, -87.6249), square = (x, z, half) => [x - half, z - half, x + half, z - half, x + half, z + half, x - half, z + half];
const house = (x, z, roof, half = 15) => ({ ring: square(x, z, half), foot: 0, roof });
const row = (x, z, half, says) => { const p = square(x, z, half), ring = []; for (let i = 0; i < 10; i += 2) ring.push(frame.spot(p[i % 8], p[(i % 8) + 1]).reverse()); return { ...says, the_geom: { type: 'MultiPolygon', coordinates: [[ring]] } }; };
let asked = [];
const answer = (rows) => { asked = []; globalThis.fetch = async (url) => { asked.push(String(url)); return new Response(JSON.stringify(rows), { status: 200 }); }; };

const old = house(0, 0, 40), young = house(100, 0, 200), same = house(200, 0, 90), unlisted = house(300, 0, 150), unknown = house(400, 0, 80), replaced = house(500, 0, 180), far = house(5000, 0, 200), aside = house(608, 0, 30);
answer([row(0, 0, 15, { year_built: '1925', stories: '10' }), row(100, 0, 16, { year_built: '2013', stories: '50' }), row(200, 0, 15, { year_built: '2009', stories: '20' }), row(400, 0, 15, { year_built: '0', stories: '0' }), row(500, 0, 15, { year_built: '1888', stories: '4' }), row(600, 0, 15, { year_built: '1950', stories: '8' })]);
const all = [old, young, same, unlisted, unknown, replaced, far, aside], then = await stood(all, frame, 'US', 2009);
check(asked.length === 1 && asked[0].includes('cityofchicago'), 'the city whose ground it is is asked, once');
check(then.houses.includes(old) && !then.houses.includes(young), 'what was built later is left out, what was there stays');
check(!then.houses.includes(same), 'a house of the very year is left out');
check(!then.houses.includes(unlisted), 'a house that the list of 2015 does not have is younger than it');
check(then.houses.includes(unknown), 'a house whose year nobody wrote down stays');
check(!then.houses.includes(replaced), 'a tower on the plot of a house of four floors is not that house');
check(then.houses.includes(far), 'far off everything stays');
check(then.houses.includes(aside), 'an outline that lies some meters beside its own on the list is still that house');
check(then.younger === 4, `four are left out (${then.younger})`);
check((await stood(all, frame, 'US', 2020)).houses.length === all.length, 'for a photo of 2020 the whole town stands');
answer([]);
check(await stood(all, frame, 'US', 2009) === null, 'an empty answer is no answer');
check(await stood(all, new Frame(51.5, -0.12), 'GB', 1990) === null && !asked.some((u) => u.includes('newyork')), 'where nobody hands out the years, nobody is asked');
process.exit(bad ? 1 : 0);
