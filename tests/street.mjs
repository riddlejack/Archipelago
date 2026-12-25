// The sums of the search for a photo's street (viewer/src/street): the files it reads, the points two photos share, the geometry between them, the spots.
//   node --experimental-strip-types --no-warnings tests/street.mjs
import { agree, alike, facing, metres, pointsOf, same, spotsOf, tilesIn } from '../viewer/src/street/sums.ts';

let bad = 0, seed = 3;
const check = (ok, what) => { console.log(ok ? 'good ' : 'WRONG', what); if (!ok) bad++; };
const some = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296, about = () => some() + some() + some() - 1.5;
const known = { tile: 200, print: 8, points: 40, looks: 16, together: 4, reach: 2.5, photos: 3, tiles: { '8376_-17526': 3, '8376_-17525': 1, '9000_100': 5 } };

check(tilesIn(known, [{ lat: 41.8825, lon: -87.6275, radius: 0.1 }]).join() === '8376_-17526', 'only the tile the circle lies in');
check(tilesIn(known, [{ lat: 41.8825, lon: -87.6275, radius: 0.5 }]).length === 2, 'and its neighbour, once the circle reaches it');
check(!tilesIn(known, [{ lat: 48.86, lon: 2.35, radius: 5 }]).length, 'nothing where there is no index');

// a tile of three photos, as locate/browser.py writes it
const size = 12, tile = new ArrayBuffer(3 * size), v = new DataView(tile), one = Float32Array.from([1, 0, 0, 0, 0, 0, 0, 0]);
[[0.9, 0.5, 0.5], [0.2, 0.1, 0.1], [0.4, 0.9, 0.9]].forEach(([s, y, x], i) => { v.setInt8(i * size, Math.min(127, Math.round(s * 254 * 0.5))); v.setUint16(i * size + 8, y * 65536, true); v.setUint16(i * size + 10, x * 65536, true); });
const near = alike(known, '8376_-17526', tile, one, [{ lat: 41.8825, lon: -87.6275, radius: 0.35 }]);
check(near.length === 3 && near[0].row === 0 && Math.abs(near[0].alike - 0.45) < 0.01 && metres(near[0].lat, near[0].lon, 41.8825, -87.6275) < 1, 'a photo, how alike it is and where it stands');
check(alike(known, '8376_-17526', tile, one, [{ lat: 41.8825, lon: -87.6275, radius: 0.1 }]).length === 1, 'none from outside the circle');

const unit = (n) => { const a = Array.from({ length: n }, about), l = Math.hypot(...a); return a.map((x) => x / l); };
const each = 40 * (4 + 8), file = new ArrayBuffer(4 * each), said = Array.from({ length: 40 }, () => unit(16)), w = new DataView(file), at = each * 2;
said.forEach((d, i) => { w.setUint16(at + 4 * i, (i * 7 + 0.25) * 64, true); w.setUint16(at + 4 * i + 2, (i * 3 + 0.5) * 64, true); for (let k = 0; k < 16; k += 2) { const q = (x) => Math.max(-7, Math.min(7, Math.round(x * 17.5))) & 15; w.setUint8(at + 160 + i * 8 + k / 2, q(d[k]) | (q(d[k + 1]) << 4)); } });
const read = pointsOf(known, file, 6), true_ = { n: 40, xy: read.xy, looks: Float32Array.from(said.flat()) };
check(read.xy[2 * 5] === 35.25 && read.xy[2 * 5 + 1] === 15.5, 'where the points of the third photo in a file are');
check(same(true_, read, 16).join() === Array.from({ length: 40 }, (_, i) => [i, i]).flat().join(), 'and that each still looks like itself in four bits a number');

// a street seen from two places: sixty points, and as many pairs that are wrong
const see = (p, x, turn) => { const [a, b, c] = [p[0] - x, p[1], p[2]], X = a * Math.cos(turn) - c * Math.sin(turn), Z = a * Math.sin(turn) + c * Math.cos(turn); return [320 + (500 * X) / Z + about() * 0.6, 240 + (500 * b) / Z + about() * 0.6]; };
const pair = (right, wrong) => { const a = [], b = []; for (let i = 0; i < right; i++) { const p = [about() * 20, about() * 12, 30 + some() * 40]; a.push(...see(p, 0, 0)); b.push(...see(p, 6, 0.1)); } for (let i = 0; i < wrong; i++) { a.push(some() * 640, some() * 480); b.push(some() * 640, some() * 480); } const n = right + wrong; return [{ n, xy: Float32Array.from(a) }, { n, xy: Float32Array.from(b) }, Uint16Array.from({ length: 2 * n }, (_, i) => i >> 1)]; };
const t0 = performance.now(), good = agree(...pair(60, 60)).length / 2, ms = performance.now() - t0, luck = Math.max(...Array.from({ length: 5 }, () => agree(...pair(0, 40)).length / 2));
check(good >= 55 && good <= 72, `${good} of 120 pairs agree, where 60 are right (${ms.toFixed(0)} ms)`);
check(luck < 16, `at most ${luck} of 40 where none is`);
check(agree(...pair(7, 0)).length === 0, 'seven pairs say nothing');

// two photos from one corner: the other looks 20 degrees further to the right, with half the lens
const far = Array.from({ length: 80 }, () => [some() * 40 - 20, some() * 20]), from = (turn, f) => ({ n: 80, wide: 640, xy: Float32Array.from(far.flatMap(([a, e]) => [320 + 640 * f * Math.tan(((a - turn) * Math.PI) / 180), 240 - 640 * f * Math.tan((e * Math.PI) / 180)])) });
const way = facing(from(0, 1.2), from(20, 0.6), Uint16Array.from({ length: 160 }, (_, i) => i >> 1), 10, 0.6);
check(Math.abs(((way.bearing + 180) % 360) - 180 - -10) < 1 && Math.abs(way.focal / 1.2 - 1) < 0.06, `which way it looks, ${way.bearing.toFixed(1)} degrees, and its lens, ${way.focal.toFixed(2)}`);

const finds = [[41.88, -87.63], [41.8802, -87.63], [41.89, -87.63], [41.8801, -87.6301]].map(([lat, lon], row) => ({ tile: '', row, lat, lon, alike: 0.5 })), spots = spotsOf(finds, [60, 60, 90, 5]);
check(spots.length === 2 && spots[0].members.join() === '0,1' && metres(spots[0].lat, spots[0].lon, 41.8801, -87.63) < 1, 'two finds side by side count for more than a better one alone');
check(spotsOf(finds, [0, 0, 0, 0])[0].members.length === 3, 'with no points in common, by how alike they are');
process.exit(bad ? 1 : 0);
