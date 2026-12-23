// Checks the place search against places whose position is known, and times it.
//   node site/tools/search-check.mjs /home/user/site-data/places [-v]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { gzipSync } from "node:zlib";
import { Search, norm, coordinates, link, photonPlaces } from "../src/search.ts";

const dir = process.argv[2], loud = process.argv.includes("-v");
let bytes = 0, files = 0;
const server = createServer(async (q, r) => {
  try {
    const b = await readFile(dir + decodeURIComponent(q.url));
    bytes += gzipSync(b, { level: 6 }).length;
    files++;
    r.end(b);
  } catch { r.statusCode = 404; r.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}/`;

// what is typed; where it is; how far off is still right (km)
const CASES = `
nyc|40.71,-74.0|15
san francisco|37.77,-122.43|10
sf|37.77,-122.43|10
golden gate|37.82,-122.478|3
tower bridge|51.5055,-0.0754|1
manarola|44.107,9.729|2
hallstatt|47.56,13.649|3
lofoten|68.2,13.8|70
el capitan|37.734,-119.637|2
twelve apostles|-38.665,143.105|3
marrakech|31.63,-7.99|8
tokyo tower|35.6586,139.7454|1
東京|35.68,139.7|15
москва|55.75,37.62|10
القاهرة|30.05,31.24|15
sao paulo|-23.55,-46.63|12
reykjavik|64.146,-21.94|6
mount fuji|35.3606,138.727|4
machu picchu|-13.163,-72.545|2.5
central park|40.782,-73.966|2.5
times square|40.758,-73.9855|1
santorini|36.4,25.43|12
springfield illinois|39.8,-89.65|8
paris texas|33.66,-95.555|6
la|34.05,-118.25|20
london|51.507,-0.128|10
paris|48.856,2.352|6
rome|41.89,12.49|6
roma|41.89,12.49|6
münchen|48.137,11.575|8
munich|48.137,11.575|8
koln|50.94,6.96|8
wien|48.21,16.37|8
venezia|45.44,12.33|8
firenze|43.77,11.25|6
new york|40.71,-74.0|15
washington dc|38.9,-77.03|8
mt everest|27.988,86.925|3
matterhorn|45.976,7.658|3
k2|35.881,76.513|3
eiffel tower|48.8584,2.2945|1
tour eiffel|48.8584,2.2945|1
colosseum|41.8902,12.4922|1
taj mahal|27.175,78.042|1
sydney opera house|-33.857,151.215|1
statue of liberty|40.6892,-74.0445|1
big ben|51.5007,-0.1246|1
niagara falls|43.08,-79.07|8
uluru|-25.344,131.035|4
angkor wat|13.4125,103.867|2
petra|30.329,35.444|8
great wall of china|40.43,116.57|1500
burj khalifa|25.197,55.274|1
christ the redeemer|-22.952,-43.21|1
stonehenge|51.179,-1.826|1
alcatraz|37.8267,-122.423|1
yosemite|37.85,-119.55|40
grand canyon|36.1,-112.1|90
lake como|46.0,9.26|20
brooklyn|40.65,-73.95|8
shibuya|35.66,139.70|4
montmartre|48.887,2.34|2
trastevere|41.888,12.468|3
soho london|51.513,-0.133|2
soho new york|40.723,-74.0|2
portland oregon|45.52,-122.67|10
portland maine|43.66,-70.26|8
cambridge massachusetts|42.373,-71.11|5
cambridge uk|52.205,0.12|6
birmingham alabama|33.52,-86.8|8
naples florida|26.14,-81.795|6
san jose costa rica|9.93,-84.08|8
valencia venezuela|10.17,-68.0|10
ludlow street new york|40.7198,-73.9888|2
paris, tx|33.66,-95.555|6
eiffel tower paris|48.8584,2.2945|1
paris eiffel tower|48.8584,2.2945|1
trolltunga|60.124,6.74|3
geirangerfjord|62.1,7.1|15
cinque terre|44.12,9.72|10
neuschwanstein|47.5576,10.7498|1
sagrada familia|41.4036,2.1744|1
st peters basilica|41.9022,12.4539|1
notre dame|48.853,2.35|1
hagia sophia|41.0086,28.98|1
plitvice|44.88,15.61|8
iguazu falls|-25.69,-54.44|4
kyoto|35.01,135.76|10
京都|35.01,135.76|10
서울|37.56,126.98|10
北京|39.9,116.4|15
αθήνα|37.98,23.73|6
दिल्ली|28.65,77.2|25
กรุงเทพ|13.75,100.5|12
תל אביב|32.08,34.78|6
heathrow|51.47,-0.4543|4
jfk|40.64,-73.78|4
fenway park|42.3467,-71.0972|1
camp nou|41.3809,2.1228|1
harvard|42.377,-71.117|3
corniglia|44.12,9.709|2
oia|36.462,25.375|2
giethoorn|52.74,6.077|3
gimmelwald|46.546,7.89|2
portmeirion|52.913,-4.098|2
mürren|46.559,7.893|3
bagnoregio|42.627,12.09|3
reine norway|67.932,13.09|3
marakech|31.63,-7.99|8
manarolla|44.107,9.729|2
rekjavik|64.146,-21.94|6
sanfrancisco|37.77,-122.43|10
barcellona|41.39,2.17|300
flor|43.77,11.25|6
san fran|37.77,-122.43|10
toky|35.68,139.7|15
41.9, 12.48|41.9,12.48|0.1
41°53'N 12°28'E|41.8833,12.4667|0.1
41°53'24.2"N 12°29'32.6"E|41.89006,12.49239|0.1
33.8568° S, 151.2153° E|-33.8568,151.2153|0.1
https://www.google.com/maps/place/Colosseum/@41.8902102,12.4896551,17z/data=!3m1!4b1!4m6!3m5!1s0x132f61b6532013ad:0x28f1c82e908503c4!8m2!3d41.8902102!4d12.4922309|41.89021,12.49223|0.1
https://maps.apple.com/?ll=48.8584,2.2945&q=Eiffel%20Tower|48.8584,2.2945|0.1
https://www.openstreetmap.org/#map=17/51.50550/-0.07540|51.5055,-0.0754|0.1
https://www.openstreetmap.org/?mlat=35.6586&mlon=139.7454#map=16/35.6586/139.7454|35.6586,139.7454|0.1
8FHJVFRR+3V|41.8902,12.4921|0.1
VFRR+3V Rome|41.8902,12.4921|0.1
`.trim().split("\n").map((l) => l.split(/\|(?=-?[\d.]+(?:,|$))/));

const km = (a, b, c, d) => 12742 * Math.asin(Math.sqrt(Math.sin((c - a) * Math.PI / 360) ** 2 + Math.cos(a * Math.PI / 180) * Math.cos(c * Math.PI / 180) * Math.sin((d - b) * Math.PI / 360) ** 2));
const s = new Search(base);
let t0 = performance.now();
await s.warm();
console.log(`warm: ${(performance.now() - t0).toFixed(0)} ms, ${files} files, ${(bytes / 1e3).toFixed(0)} KB gzipped`);
let first = 0, top3 = 0, any = 0;
const cold = [], warm = [], cost = [];
for (const [q, at, far] of CASES) {
  const [la, lo] = at.split(",").map(Number);
  const b0 = bytes;
  t0 = performance.now();
  const r = await s.find(q);
  cold.push(performance.now() - t0);
  cost.push(bytes - b0);
  t0 = performance.now();
  await s.find(q);
  warm.push([performance.now() - t0, q]);
  const i = r.findIndex((p) => km(p.lat, p.lon, la, lo) <= Number(far));
  first += i === 0; top3 += i >= 0 && i < 3; any += i >= 0;
  if (i !== 0 || loud) console.log(i < 0 ? "MISS" : i === 0 ? "ok  " : `#${i + 1}  `, q.slice(0, 40).padEnd(26), r.slice(0, i > 0 || i < 0 ? 5 : 2).map((p) => `${p.name} (${p.where}; ${p.kind} ${p.score})`).join(" / "));
}
const mid = (v, f) => v.sort((a, b) => a - b)[Math.floor(v.length * f)];
console.log(`${CASES.length} queries: first ${first}, in the first three ${top3}, in the eight ${any}`);
console.log(`first time: median ${mid(cold, .5).toFixed(1)} ms, ${(mid(cost, .5) / 1e3).toFixed(0)} KB, 95% ${(mid(cost, .95) / 1e3).toFixed(0)} KB; files at hand: median ${mid(warm.map((x) => x[0]), .5).toFixed(1)} ms, worst ${warm.sort((a, b) => b[0] - a[0]).slice(0, 3).map((x) => `${x[0].toFixed(0)} ms "${x[1]}"`).join(", ")}`);

// every key while a name is typed
const t = new Search(base);
await t.warm();
const strokes = [];
for (const w of ["san francisco", "santa barbara", "mount fuji", "springfield illinois"]) for (let i = 1; i <= w.length; i++) {
  await t.find(w.slice(0, i));
  t0 = performance.now();
  await t.find(w.slice(0, i));
  strokes.push(performance.now() - t0);
}
console.log(`typing: median ${mid(strokes, .5).toFixed(1)} ms, worst ${mid(strokes, .999).toFixed(1)} ms per key with the files at hand`);

// the two halves must make the same key of the same name
const names = ["St. Moritz", "Washington, D.C.", "São Tomé & Príncipe", "Mont-Saint-Michel", "İstanbul", "Łódź", "Þingvellir", "إسطنبول", "مدينة القُدس", "東京都", "ガザ", "Αθήνα", "Ὀδησσός", "दिल्ली", "กรุงเทพ", "서울", "Йошкар-Ола", "Hawaiʻi", "O'Fallon", "Đà Nẵng", "N.Y.", "Mt. Fuji", "King St", "ẞ", "Ⅷ", "½ Mile", "日本ﾊﾝｶｸ", "a.b.cd", "Å"];
const py = JSON.parse(execFileSync("python3", ["-B", "-c", "import sys,json;sys.path.insert(0,sys.argv[1]);import places;print(json.dumps([places.norm(x) for x in json.loads(sys.argv[2])]))", new URL(".", import.meta.url).pathname, JSON.stringify(names)]).toString());
names.forEach((n, i) => { if (norm(n) !== py[i]) console.log("KEYS DIFFER", n, JSON.stringify(norm(n)), JSON.stringify(py[i])); });
for (const x of ["paris 75001", "12 30", "10 downing street", "route 66", "91, 200", "1,2,3"]) if (coordinates(x)) console.log("NOT A POINT", x);
for (const x of ["https://maps.app.goo.gl/abc", "https://example.com/"]) if (link(x)) console.log("NO POINT IN", x);
const ph = photonPlaces({ features: [{ geometry: { coordinates: [-73.98, 40.71], type: "Point" }, properties: { housenumber: "10", street: "Ludlow Street", city: "New York", state: "New York", country: "United States", countrycode: "US", osm_value: "house", type: "house" } }, { properties: null }] });
if (ph.length !== 1 || ph[0].name !== "10 Ludlow Street") console.log("PHOTON", ph);
server.close();
