// The line to the visitor's own AI (site/src/reveal/look.ts): what is made of its words while they come, of the numbers on the maps, and of two second looks.
//   node --experimental-strip-types --no-warnings tests/look.mjs
globalThis.location = { search: '', hostname: 'localhost', href: 'http://localhost/' };
const { register } = await import('node:module');
// (the page's files name each other without their endings)
register(`data:text/javascript,${encodeURIComponent("export const resolve = (s, c, n) => n(s, c).catch((e) => { if (s.startsWith('.')) return n(`${s}.ts`, c); throw e; });")}`);
const { heard, weigh } = await import('../site/src/reveal/look.ts');
let bad = 0;
const is = (what, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) bad++; console.log(ok ? 'good' : 'BAD ', what, ok ? '' : JSON.stringify(a)); };
const one = 'PLACE 50.46110, 13.41680 | 0.25 km | 70 % | facing 120 +- 40 | main square, Chomutov\nPLACE 50.50320, 13.63';
is('half a line is nothing yet', heard('PLACE 50.46110, 13.4').all.length, 0);
is('the first place counts while the second is being said', heard(one).all.map((g) => [g.lat, g.lon, g.radius]), [[50.4611, 13.4168, 0.25]]);
is('the words it reads', heard('SIGNS Zepter; \u201cKralja Petra\u201d; x\n').signs, ['Zepter', 'Kralja Petra']);
is('none to read', heard('SIGNS none\n').signs, []);
const points = [{ n: 215, lat: 50.4601, lon: 13.4161, what: 'corner of a house' }, { n: 402, lat: 50.5, lon: 13.5, h: 640, what: 'peak' }];
const two = heard('PLACE 50.46047, 13.41541 | 0.01 km | 90 % | facing 131 +- 10 | main square\nSURE yes\nACROSS 69\nPIN 215 31,42 the town hall\nPIN 402 80.5,- a peak\nPIN 999 5,5 not on the map\nPIN 50.46123,-13.41234 12,60 a fountain', true, points);
is('places a number stands for are no guesses', two.all.length, 1);
is('and are where the map has them', two.pins.map((p) => [p.lat, p.lon, p.h ?? null, p.x, p.y, p.what]), [[50.4601, 13.4161, null, 0.31, 0.42, 'the town hall'], [50.5, 13.5, 640, 0.805, null, 'a peak'], [50.46123, -13.41234, null, 0.12, 0.6, 'a fountain']]);
is('it is sure', two.sure, 'yes');
const say = (lat, sure, radius = 0.01) => heard(`PLACE ${lat}, 13.41541 | ${radius} km | 80 % | facing 131 +- 10 | x\nSURE ${sure}`, true), first = heard(`${one}\n`), w = (a, b) => { const r = weigh(first, [a, b], 1400); return r && [r.all[0].lat, r.both, !!r.all[0].once]; };
is('two are sure of the same corner', w(say(50.46047, 'yes'), say(50.46060, 'yes')), [50.46047, true, false]);
is('two are sure of different corners', w(say(50.46047, 'yes'), say(50.46247, 'yes')), [50.46047, false, true]);
is('the sure one goes before the other', w(say(50.46247, 'maybe'), say(50.46047, 'yes')), [50.46047, false, true]);
is('one of them came to nothing', w(null, say(50.46047, 'maybe')), [50.46047, false, true]);
is('neither can place it on the maps', w(say(50.46047, 'no'), say(50.46060, 'no')), null);
is('a guess off the maps moves nobody', w(say(51.2, 'maybe'), null), null);
is('the first place stays in the running where it is another', weigh(first, [say(50.46647, 'yes'), null], 1400).all.map((g) => g.lat), [50.46647, 50.4611, 50.5032]);
is('how wide it sees is kept from the first look', weigh(heard(`${one}\nACROSS 69\nHIGH 30\n`), [say(50.46047, 'yes'), null], 1400).eyed.high, 30);
process.exit(bad ? 1 : 0);
