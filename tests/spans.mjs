// Does whoever stands on a bridge stand as high as the bridge (site/src/reveal/bridges.ts)? A made-up river runs from west to east, 40 m wide, 12 m under the town.
//   node --experimental-strip-types --no-warnings tests/spans.mjs
const { deckAt, spans } = await import('../site/src/reveal/bridges.ts');
let bad = 0;
const check = (ok, what) => { console.log(ok ? 'good ' : 'WRONG', what); if (!ok) bad++; };
const half = 512, n = 1024, near = (a, b, by = 0.3) => Math.abs(a - b) < by;
const map = (street, river = (x, z) => Math.abs(z) < 20) => { const px = new Uint8Array(n * n * 2); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i + 0.5 - half, z = j + 0.5 - half; px[2 * (j * n + i)] = river(x, z) ? 255 : 0; px[2 * (j * n + i) + 1] = street(x, z) ? 255 : 0; } return { half, n, px }; };
const quay = (top, south = top) => (x, z) => Math.max(0, Math.min(1, (Math.abs(z) - 28) / 8)) * (z > 0 ? south : top), across = (x, z) => Math.abs(x) < 6;

let over = spans(map(across), quay(12));
check(near(over(0, 0), 12), `in the middle of it: ${over(0, 0)}`);
check(near(over(3, -25), 12), `at its end, over the walk along the water: ${over(3, -25)}`);
check(near(over(3, 31), 12), `where the survey climbs the quay: ${over(3, 31)}`);
check(Number.isNaN(over(0, 80)) && Number.isNaN(over(0, -200)), 'none where the street lies on the ground');
check(near(over(8.5, 0), 12), `on its sidewalk: ${over(8.5, 0)}`);
check(Number.isNaN(over(30, 0)), 'none on the open water beside it');
over = spans(map(across), quay(12, 6));
check(near(over(0, 0), 9) && near(over(0, -15), 10.1) && near(over(0, 15), 7.9), `a slope from one bank to the lower one: ${[-15, 0, 15].map((z) => over(0, z).toFixed(1))}`);
over = spans(map((x, z) => Math.abs(x - z) < 9), quay(12));
check(near(over(0, 0), 12), `askew: ${over(0, 0)}`);
over = spans(map(across), quay(0.8));
check(Number.isNaN(over(0, 0)), 'a flat shore: the water is as good as the bridge');
over = spans(map((x, z) => across(x, z) && z < 10), quay(12));
check(Number.isNaN(over(0, 0)), 'a pier that ends in the water is no bridge');
const decks = [{ p: [0, 13, -30, 6, 0, 15, 30, 6] }, { p: [0, 6, -30, 6, 0, 6, 30, 6] }];
check(near(deckAt(decks, 3, 0, 12), 14) && near(deckAt(decks, 3, 0, 7), 6) && Number.isNaN(deckAt(decks, 12, 0, 12)), 'of two decks the nearer one, and none beside them');
process.exit(bad ? 1 : 0);
