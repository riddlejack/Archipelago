// Does the search for a photo's spot by its skyline (viewer/src/whereabouts) find it in made-up hills, and does it hold its tongue where there is nothing to
// be found?   node --experimental-strip-types --no-warnings tests/whereabouts.mjs
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent("export const resolve = (s, c, next) => next(/^\\.\\.?\\//.test(s) && !/\\.\\w+$/.test(s) ? s + '.ts' : s, c);"));
const F = await import('../viewer/src/whereabouts/fit.ts'), { search } = await import('../viewer/src/whereabouts/search.ts'), { work } = await import('../viewer/src/whereabouts/sums.ts'), { skylineOf, outlineOf, traced } = await import('../viewer/src/whereabouts/outline.ts');
const { country, photo } = await import('./whereabouts-land.mjs');

let bad = 0;
const check = (ok, what) => { console.log(ok ? 'good ' : 'WRONG', what); if (!ok) bad++; };
const places = [{ lat: 46.5, lon: 8, radius: 4 }, { lat: 44.2, lon: 6.4, radius: 4 }, { lat: 52, lon: 5, radius: 4 }], lands = [country(F, 46.5, 8, 4000, 11), country(F, 44.2, 6.4, 4000, 23), country(F, 52, 5, 4000, 5, true)];
const look = (o, which, lens) => search(which.map((i) => places[i]), o, { first: 500, sweep: async (g, spots, focals, keep, grid) => work(lands[which[g]], o, { sweep: { gi: g, spots, focals, keep, grid } }), settle: async (list, spacing, how, lens) => list.flatMap((r) => work(lands[which[r.g]], o, { settle: { list: [r], spacing, lens, quick: how === 'quick' } })) }, lens);
const off = (s, lat, lon) => Math.hypot(s.lat - lat, (s.lon - lon) * Math.cos((lat * Math.PI) / 180)) * 111195;

const at = [46.5221, 8.0312], o = photo(F, lands[0], ...at, 2.2, 1.8, 3), t0 = performance.now(), found = await look(o, [1, 0]), best = found.spots[0];
check(best.place === 1 && off(best, ...at) < 200, `the spot, ${off(best, ...at).toFixed(0)} m off, of two places (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
check(Math.abs(best.bearing - (2.2 * 180) / Math.PI) < 2 && Math.abs(best.across - 58.1) < 3, `which way and how wide: ${best.bearing.toFixed(1)} and ${best.across.toFixed(1)} degrees`);
check(found.sure === 'yes', `sure of it: ${found.sure}, ${found.ahead.toFixed(1)} ahead`);
const wrong = await look(o, [1], 1.8);
check(wrong.sure !== 'yes', `in the wrong country it is not sure: ${wrong.sure}, ${wrong.ahead.toFixed(1)} ahead`);
const flat = await look(photo(F, lands[2], 52.01, 5.01, 1, 1.8, 4), [2], 1.8);
check(flat.sure === 'no', `flat land says nothing: ${flat.sure}`);

// the edge of the sky off a plain picture: blue above, dark hills below, a wire across
const w = 320, h = 200, px = new Uint8ClampedArray(w * h * 4), edge = (x) => 90 + 25 * Math.sin(x / 31) + 9 * Math.sin(x / 7);
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = (y * w + x) * 4, g = (Math.imul(k, 2654435761) >>> 24) / 40; px.set(y < edge(x) ? [110 + g, 150 + g, 215 + g, 255] : [60 + g * 3, 70 + g * 3, 50 + g, 255], k); }
const line = skylineOf(px, w, h), miss = Array.from(line, (v, x) => Math.abs(v - edge(x))).sort((a, b) => a - b), out = outlineOf(px, w, h, line);
check(miss[Math.floor(w * 0.9)] < 2, `the edge of the sky within ${miss[Math.floor(w * 0.9)].toFixed(1)} pixels for nine columns of ten`);
check(out.w.every((v) => v > 0) && Math.abs(out.y[100] * 160 - (100 - edge(out.x[100] * 160 + 160))) < 1.5, 'and its outline');
// a paler hill behind them, the way haze has it, and a line traced by a hand that shakes: the pale one is meant
const pale = (x) => 60 + 14 * Math.sin(x / 40), hand = Array.from({ length: 21 }, (_, i) => [i / 20, (pale(Math.min(w - 1, (i / 20) * w)) + (i % 2 ? 2 : -2)) / h]);
for (let x = 0; x < w; x++) for (let y = Math.ceil(pale(x)); y < edge(x); y++) { const k = (y * w + x) * 4, g = (Math.imul(k, 2654435761) >>> 24) / 40; px.set([98 + g, 134 + g, 190 + g, 255], k); }
const by = traced(px, w, h, [hand.slice(0, 9), hand.slice(11)]), errs = Array.from(by.x, (x, i) => (by.w[i] ? Math.abs(by.y[i] * 160 - (100 - pale(x * 160 + 160))) : 0)).sort((a, b) => a - b);
check(errs[Math.floor(errs.length * 0.9)] < 2 && by.w.some((v) => !v), `a traced line finds the pale hill's own edge, ${errs[Math.floor(errs.length * 0.9)].toFixed(1)} pixels off, and leaves the gap`);
process.exit(bad ? 1 : 0);
