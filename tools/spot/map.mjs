#!/usr/bin/env node
// WHERE EXACTLY DID THE PHOTOGRAPHER STAND? A plain map of one place to hold a photo against: houses with their heights, streets, water, woods, cliffs, walls, height lines,
// shops and churches by name, and a grid to read latitude and longitude off. For agents: whoever knows the town from a look at the photo finds the corner on this.
//
//   node tools/spot/map.mjs --at 47.5626,13.6493 --km 0.5 [--mark 47.5631,13.6488,210,65]... [--out map.png]
//
//   --km      from the middle to the edge of the map, 0.1 to 20. Begin with the radius you are sure of, then once more with 0.15 to 0.3 round the spot
//   --plain   without the cliffs, walls and single trees, two to five seconds sooner
//   --air     the ground as seen from above, under the height lines, paths and names: for open country, where a photo shows tracks, rocks and lone trees no map has.
//             Fine in France, Spain, Portugal, Switzerland, the Netherlands, Czechia, the US and New South Wales; elsewhere from a satellite, and only from --km 0.8 up
//   --numbers how many places to number (100, say): corners, ends of land, rocks, peaks. What they are is printed, where they are goes into a .json beside the picture, for stand.mjs. --from 301: counted from there, so that two maps don't share numbers
//   --mark    a spot you have in mind; with the bearing it looks (degrees clockwise from north) and how wide it sees (degrees) it is drawn as a cone.
//             What stands inside the cone must be what the photo shows, in the same order from left to right
//
// Prints what is named there with its place, nearest first. The map is OpenStreetMap's (openstreetmap.org/copyright), its tiles OpenFreeMap's, the heights Mapzen's open ones, the cliffs and
// walls come through Overpass; nothing of the photo
// is sent anywhere. Needs Chrome.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { chrome } from './chrome.mjs';
import { sheet, SIZE } from './sheet.mjs';

const me = fileURLToPath(import.meta.url), argv = process.argv.slice(2), marks = [], flags = {};
for (let i = 0; i < argv.length; i += 2) { const k = argv[i].replace(/^--/, ''); if (k === 'plain' || k === 'air') { i--; continue; } if (k === 'mark') marks.push(argv[i + 1].split(',').map(Number)); else flags[k] = argv[i + 1]; }
const stop = (why) => { console.error(why); process.exit(2); };
const [lat, lon] = (flags.at ?? '').split(',').map(Number), km = Math.min(20, Math.max(0.1, +(flags.km ?? 0.5)));
if (!(Math.abs(lat) < 85 && Math.abs(lon) <= 180) || marks.some((m) => m.length < 2 || m.some((v) => !Number.isFinite(v)))) stop(readFileSync(me, 'utf8').split('\nimport ')[0].split('\n').slice(1).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
// (Node only asks a proxy when told to before it starts)
if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) process.exit(spawnSync(process.execPath, [me, ...argv], { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1' } }).status ?? 1);

const get = async (url) => { for (let k = 0; ; k++) try { const r = await fetch(url, { headers: { 'user-agent': 'photocopy-map' }, signal: AbortSignal.timeout(20000) }); if (r.status === 404 || r.status === 204) return null; if (!r.ok) throw new Error(`${r.status}`); return r; } catch (e) { if (k > 2) stop(`the map did not come: ${e.message}`); } };
const [above] = argv.includes('--air') ? await (await import('./air.mjs')).overhead({ lat, lon, km, get }) : []; if (argv.includes('--air') && !above) console.error('(no picture from above here: the plain map)');
const { svg, named, up, whole, points } = await sheet({ lat, lon, km, marks, numbers: Math.min(200, +(flags.numbers ?? 0)), from: +(flags.from ?? 1), air: above ? { href: `data:image/jpeg;base64,${Buffer.from(above.bytes).toString('base64')}`, credit: above.credit } : null, plain: argv.includes('--plain'), get, inflate: (b) => inflateSync(b) });
if (!whole) console.error('(cliffs, walls and single trees did not come in time: the map is without them)');

const out = resolve(flags.out ?? 'map.png'), tmp = mkdtempSync(join(tmpdir(), 'map-')), page = join(tmp, 'map.html');
writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>body{margin:0}svg{display:block}</style>${svg}`);
const got = spawnSync(chrome() ?? stop('no Chrome was found; set CHROME to where it is'), ['--headless=new', '--no-first-run', '--disable-extensions', '--hide-scrollbars', `--user-data-dir=${join(tmp, 'browser')}`, ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-gpu'] : []), `--window-size=${SIZE},${SIZE}`, `--screenshot=${out}`, `file://${page}`], { stdio: 'ignore', timeout: 60000 });
rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
if (got.error || !existsSync(out)) stop('the map could not be drawn');
console.log(`${out}: ${km * 2} km across, north up, middle ${lat}, ${lon}`);
for (const [i, [a, o]] of marks.entries()) { const h = up(a, o); if (h === h) console.log(`mark ${i + 1}: the ground there is ${Math.round(h)} m above the sea`); }
if (points.length) { writeFileSync(out.replace(/\.png$/, '') + '.json', JSON.stringify(points)); console.log(points.map((p) => `${p.n} ${p.what}${p.h ? `, ${p.h} m` : ''}`).join('; ')); }
for (const p of named.slice(0, +(flags.names ?? 60))) console.log(`${p.line}  (${p.dist < 1000 ? `${Math.round(p.dist)} m` : `${(p.dist / 1000).toFixed(1)} km`})`);
