#!/usr/bin/env node
// WORDS ON A SIGN SAY WHERE A PHOTO WAS TAKEN. Looks up a name read off the photo (a street, a square, a shop, a bus stop, a chapel, a farm, a trail) in
// OpenStreetMap, the whole world over, and says how far each find is from the places the photo may be. A small street's name is often there once or twice on Earth.
//
//   node tools/spot/name.mjs "Place Georges Bertin" ["Café du Nord"]... [--near 49.08,-0.1,12]... [--country fr]
//
//   --near    a place the photo may be: latitude, longitude, radius in kilometres; the nearest finds come first
//   --country two letters, where the photo leaves no doubt about it
//
// Write a name as it stands on the sign, accents and all, without what is not its name. Nothing found: try it without "Rue de", or only its rarest word.
// Two names from one photo that lie side by side settle it; then draw that spot with map.mjs. Only these words go out (to nominatim.openstreetmap.org, one a second), nothing
// of the photo. Never look up the name of a private person or a house number's owner. The finds are OpenStreetMap's (openstreetmap.org/copyright).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const me = fileURLToPath(import.meta.url), argv = process.argv.slice(2), names = [], near = []; let country = '';
for (let i = 0; i < argv.length; i++) if (argv[i] === '--near') near.push(argv[++i].split(',').map(Number)); else if (argv[i] === '--country') country = argv[++i]; else names.push(argv[i]);
if (!names.length || near.some((p) => p.length < 2 || p.some((v) => !Number.isFinite(v)))) { console.error(readFileSync(me, 'utf8').split('\n').slice(1, 14).map((l) => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(2); }
// (Node only asks a proxy when told to before it starts)
if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) process.exit(spawnSync(process.execPath, ['--no-warnings', me, ...argv], { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1' } }).status ?? 1);

const RAD = Math.PI / 180, km = (a, b, c, d) => 12742 * Math.asin(Math.sqrt(Math.sin(((c - a) * RAD) / 2) ** 2 + Math.cos(a * RAD) * Math.cos(c * RAD) * Math.sin(((d - b) * RAD) / 2) ** 2));
let last = 0, failed = false;
async function ask(q, box) {
  await new Promise((ok) => setTimeout(ok, Math.max(0, last + 1100 - Date.now()))); last = Date.now();
  const u = new URL('https://nominatim.openstreetmap.org/search');
  for (const [k, v] of Object.entries({ q, format: 'jsonv2', limit: '40', dedupe: '1', ...(country ? { countrycodes: country } : {}), ...(box ? { viewbox: box, bounded: '1' } : {}) })) u.searchParams.set(k, v);
  const r = await fetch(u, { headers: { 'user-agent': 'photocopy-name' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
}
const finds = [];
for (const name of names) try {
  // first round each place it may be (a common name fills the answer with others), then anywhere
  const got = new Map();
  for (const [lat, lon, r = 25] of near.slice(0, 5)) { const b = Math.max(10, 2 * r) / 111, w = b / Math.cos(lat * RAD); for (const f of await ask(name, [lon - w, lat + b, lon + w, lat - b].map((v) => v.toFixed(3)).join(','))) got.set(f.place_id, f); }
  for (const f of await ask(name)) got.set(f.place_id, f);
  const all = [...got.values()].map((f) => { const lat = +f.lat, lon = +f.lon, d = near.map((p) => km(lat, lon, p[0], p[1])); return { name, lat, lon, far: Math.min(Infinity, ...d), what: `${f.type}: ${f.display_name}` }; }).sort((a, b) => a.far - b.far);
  finds.push(...all); console.log(`"${name}": ${all.length ? `${all.length}${all.length >= 40 ? ' or more' : ''} found` : 'nothing found'}`);
  for (const f of all.slice(0, 15)) console.log(`  ${f.lat.toFixed(5)}, ${f.lon.toFixed(5)}${near.length ? `  ${f.far.toFixed(f.far < 10 ? 1 : 0)} km off` : ''}  ${f.what.slice(0, 150)}`);
} catch (e) { failed = true; console.error(`"${name}" could not be looked up: ${e.message}`); }
// names that lie side by side
if (names.length > 1) {
  const pairs = [];
  finds.forEach((a, i) => finds.slice(i + 1).forEach((b) => { if (a.name !== b.name) { const d = km(a.lat, a.lon, b.lat, b.lon); if (d < 2) pairs.push([d, a, b]); } }));
  const told = [];
  for (const [d, a, b] of pairs.sort((p, q) => p[0] - q[0])) if (told.length < 5 && !told.some((t) => km(t.lat, t.lon, a.lat, a.lon) < 1)) told.push(a), console.log(`TOGETHER within ${Math.round(d * 1000)} m: "${a.name}" and "${b.name}" at ${a.lat.toFixed(5)}, ${a.lon.toFixed(5)}`);
}
process.exit(failed && !finds.length ? 1 : 0);
