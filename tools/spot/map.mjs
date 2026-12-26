#!/usr/bin/env node
// WHERE EXACTLY DID THE PHOTOGRAPHER STAND? A plain map of one place to hold a photo against: houses with their heights, streets, water, woods, cliffs, walls, height lines,
// shops and churches by name, and a grid to read latitude and longitude off. For agents: whoever knows the town from a look at the photo finds the corner on this.
//
//   node tools/spot/map.mjs --at 47.5626,13.6493 --km 0.5 [--mark 47.5631,13.6488,210,65]... [--out map.png]
//
//   --km      from the middle to the edge of the map, 0.1 to 20. Begin with the radius you are sure of, then once more with 0.15 to 0.3 round the spot
//   --plain   without the cliffs, walls and single trees, two to five seconds sooner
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

const me = fileURLToPath(import.meta.url), argv = process.argv.slice(2), marks = [], flags = {};
for (let i = 0; i < argv.length; i += 2) { const k = argv[i].replace(/^--/, ''); if (k === 'plain') { i--; continue; } if (k === 'mark') marks.push(argv[i + 1].split(',').map(Number)); else flags[k] = argv[i + 1]; }
const stop = (why) => { console.error(why); process.exit(2); };
const [lat, lon] = (flags.at ?? '').split(',').map(Number), km = Math.min(20, Math.max(0.1, +(flags.km ?? 0.5)));
if (!(Math.abs(lat) < 85 && Math.abs(lon) <= 180) || marks.some((m) => m.length < 2 || m.some((v) => !Number.isFinite(v)))) stop(readFileSync(me, 'utf8').split('\nimport ')[0].split('\n').slice(1).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
// (Node only asks a proxy when told to before it starts)
if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) process.exit(spawnSync(process.execPath, [me, ...argv], { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1' } }).status ?? 1);

const SIZE = 1500, RAD = Math.PI / 180, mx = (lon) => (lon + 180) / 360, my = (lat) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / (2 * Math.PI);
const latAt = (y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD, lonAt = (x) => x * 360 - 180;
const half = (km * 1000) / (40075016.686 * Math.cos(lat * RAD)), x0 = mx(lon) - half, y0 = my(lat) - half, scale = SIZE / (2 * half), z = km <= 4 ? 14 : km <= 9 ? 13 : 12, n = 2 ** z;
const metres = (a, b) => Math.hypot((a[0] - b[0]) * 111195, (a[1] - b[1]) * 111195 * Math.cos(lat * RAD));

/** One vector tile, read by hand: layers of { type, tags, parts }, points as shares of the tile. */
function tile(b) {
  const text = new TextDecoder(), view = new DataView(b.buffer, b.byteOffset, b.byteLength), layers = {};
  const each = (from, to, see) => { let p = from; const v = () => { let r = 0, m = 1, c; do { c = b[p++]; r += (c & 127) * m; m *= 128; } while (c > 127); return r; };
    while (p < to) { const k = v(), w = k & 7, f = k >> 3; if (w === 0) see(f, v()); else if (w === 2) { const l = v(); see(f, p, p + l); p += l; } else if (w === 5) { see(f, view.getFloat32(p, true)); p += 4; } else { see(f, view.getFloat64(p, true)); p += 8; } } };
  const list = (from, to) => { const out = []; let p = from; while (p < to) { let r = 0, m = 1, c; do { c = b[p++]; r += (c & 127) * m; m *= 128; } while (c > 127); out.push(r); } return out; };
  each(0, b.length, (f, s, e) => {
    if (f !== 3) return;
    let name = '', extent = 4096; const keys = [], values = [], raw = [];
    each(s, e, (f, a, z) => {
      if (f === 1) name = text.decode(b.subarray(a, z)); else if (f === 2) raw.push([a, z]); else if (f === 3) keys.push(text.decode(b.subarray(a, z))); else if (f === 5) extent = a;
      else if (f === 4) each(a, z, (t, p, q) => values.push(t === 1 ? text.decode(b.subarray(p, q)) : t === 6 ? (p % 2 ? -(p + 1) / 2 : p / 2) : p));
    });
    layers[name] = raw.map(([a, z]) => {
      const o = { type: 0, tags: {}, parts: [] };
      each(a, z, (f, p, q) => {
        if (f === 3) o.type = p; else if (f === 2) { const t = list(p, q); for (let i = 0; i < t.length; i += 2) o.tags[keys[t[i]]] = values[t[i + 1]]; }
        else if (f === 4) { const g = list(p, q); let i = 0, x = 0, y = 0, part = null;
          while (i < g.length) { const c = g[i] & 7, k = g[i++] >> 3; if (c === 7) { part?.push(part[0]); continue; }
            for (let j = 0; j < k; j++) { const dx = g[i++], dy = g[i++]; x += dx & 1 ? -(dx + 1) / 2 : dx / 2; y += dy & 1 ? -(dy + 1) / 2 : dy / 2; if (c === 1) o.parts.push((part = [])); part.push([x / extent, y / extent]); } } }
      });
      return o;
    });
  });
  return layers;
}
const get = async (url) => { for (let k = 0; ; k++) try { const r = await fetch(url, { headers: { 'user-agent': 'photocopy-map' }, signal: AbortSignal.timeout(20000) }); if (r.status === 404 || r.status === 204) return null; if (!r.ok) throw new Error(`${r.status}`); return r; } catch (e) { if (k > 2) stop(`the map did not come: ${e.message}`); } };
const { tiles: [url] } = await (await get('https://tiles.openfreemap.org/planet')).json(), jobs = [];
for (let ty = Math.floor(y0 * n); ty <= Math.floor((y0 + 2 * half) * n); ty++) for (let tx = Math.floor(x0 * n); tx <= Math.floor((x0 + 2 * half) * n); tx++) jobs.push((async () => {
  const r = await get(url.replace('{z}', z).replace('{x}', ((tx % n) + n) % n).replace('{y}', ty)); return r && { tx, ty, layers: tile(new Uint8Array(await r.arrayBuffer())) };
})());
/** One tile of heights (a PNG of plain colours), as metres above the sea, 256 by 256. */
function heights(b) {
  const parts = []; let p = 8, c = 3;
  while (p < b.length) { const n = b.readUInt32BE(p), type = b.toString('latin1', p + 4, p + 8); if (type === 'IHDR') c = b[p + 17] === 6 ? 4 : 3; if (type === 'IDAT') parts.push(b.subarray(p + 8, p + 8 + n)); p += 12 + n; }
  const raw = inflateSync(Buffer.concat(parts)), w = 256 * c, px = Buffer.alloc(w * 256), up = new Float32Array(65536);
  for (let y = 0; y < 256; y++) { const f = raw[y * (w + 1)]; for (let x = 0; x < w; x++) {
    const i = y * w + x, a = x >= c ? px[i - c] : 0, u = y ? px[i - w] : 0, d = x >= c && y ? px[i - w - c] : 0, q = a + u - d, [qa, qu, qd] = [Math.abs(q - a), Math.abs(q - u), Math.abs(q - d)];
    px[i] = raw[y * (w + 1) + 1 + x] + (f === 1 ? a : f === 2 ? u : f === 3 ? (a + u) >> 1 : f === 4 ? (qa <= qu && qa <= qd ? a : qu <= qd ? u : d) : 0);
  } }
  for (let i = 0; i < 65536; i++) up[i] = px[i * c] * 256 + px[i * c + 1] + px[i * c + 2] / 256 - 32768;
  return up;
}
const hz = Math.min(15, Math.max(9, Math.round(Math.log2(600 / (2 * half * 256))))), hn = 2 ** hz, land = new Map();
for (let ty = Math.floor(y0 * hn); ty <= Math.floor((y0 + 2 * half) * hn); ty++) for (let tx = Math.floor(x0 * hn); tx <= Math.floor((x0 + 2 * half) * hn); tx++) jobs.push((async () => {
  const r = await get(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${hz}/${((tx % hn) + hn) % hn}/${ty}.png`); if (r) land.set(`${tx},${ty}`, heights(Buffer.from(await r.arrayBuffer()))); return null;
})());
/** metres above the sea at a place of the map, in its pixels; NaN where nothing is known */
const upAt = (x, y) => {
  const u = (x0 + x / scale) * hn * 256 - 0.5, v = (y0 + y / scale) * hn * 256 - 0.5, i = Math.floor(u), j = Math.floor(v), one = (a, b) => land.get(`${a >> 8},${b >> 8}`)?.[(b & 255) * 256 + (a & 255)] ?? NaN, s = u - i, t = v - j;
  return (one(i, j) * (1 - s) + one(i + 1, j) * s) * (1 - t) + (one(i, j + 1) * (1 - s) + one(i + 1, j + 1) * s) * t;
};
/** What the tiles leave out and a photo shows: cliffs, walls, hedges, single trees, pylons, the exact line of the shore. Whoever answers first; none in time: a map without them. */
const more = (async () => {
  if (km > 2.5 || argv.includes('--plain')) return [];
  const box = [latAt(y0 + 2 * half), lonAt(x0), latAt(y0), lonAt(x0 + 2 * half)].map((v) => v.toFixed(5)).join(',');
  const q = `[out:json][timeout:8][bbox:${box}];(nw[natural];nw[barrier];nw[man_made];nw[power];nw[historic];way[highway=steps];);out geom qt 3000;`, until = Date.now() + 5000, busy = (ms) => new Promise((ok) => setTimeout(ok, ms));
  // (free servers, often too busy for a moment: each is asked up to three times)
  const over = ['https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter'].map(async (u) => {
    for (let k = 0; k < 3; k++) {
      const r = await fetch(u, { method: 'POST', headers: { 'user-agent': 'photocopy-map', 'content-type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(q)}`, signal: AbortSignal.timeout(Math.max(1, until - Date.now())) });
      if (r.ok) { const got = await r.json(); if (!got.remark) return got.elements.filter(({ type, tags: t = {} }) => (type === 'way' || !/^(tree|shrub)$/.test(t.natural ?? '') || km <= 0.4) && !/^(water|wood|scrub|grassland|heath|wetland)$/.test(t.natural ?? '') && (type === 'way' || !t.barrier)); }
      await busy(500 + 500 * k);
    }
    throw new Error('busy');
  });
  return Promise.any(over).catch(() => null);
})();
const all = {}, seen = new Set();
for (const t of (await Promise.all(jobs)).filter(Boolean)) for (const [name, fs] of Object.entries(t.layers)) for (const f of fs) {
  const parts = f.parts.map((p) => p.map(([u, v]) => [((t.tx + u) / n - x0) * scale, ((t.ty + v) / n - y0) * scale]));
  (all[name] ??= []).push({ ...f, parts });
}
const at = ([x, y]) => [latAt(y0 + y / scale), lonAt(x0 + x / scale)], esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`), f1 = (v) => v.toFixed(1);
const d = (f, close) => f.parts.filter((p) => p.length > 1).map((p) => `M${p.map(([x, y]) => `${f1(x)} ${f1(y)}`).join('L')}${close ? 'Z' : ''}`).join(''), inside = ([x, y]) => x > 0 && y > 0 && x < SIZE && y < SIZE;
const px = SIZE / (km * 2000), svg = [], words = [], put = [];
const area = (name, colour, on = () => true) => { for (const f of all[name] ?? []) if (f.type === 3 && on(f.tags)) svg.push(`<path d="${d(f, true)}" fill="${typeof colour === 'function' ? colour(f.tags) : colour}" fill-rule="evenodd"/>`); };
const line = (name, colour, wide, on = () => true, dash = '') => { for (const f of all[name] ?? []) if (f.type === 2 && on(f.tags)) svg.push(`<path d="${d(f)}" fill="none" stroke="${colour}" stroke-width="${f1(wide(f.tags))}" stroke-linecap="round" stroke-linejoin="round"${dash && ` stroke-dasharray="${dash}"`}/>`); };
const LAND = { wood: '#b9d3a4', grass: '#dbe9c6', farmland: '#f3ecd2', sand: '#f3e3ac', rock: '#d3cdc4', ice: '#eaf6fb', wetland: '#cfe3d6' };
area('landcover', (t) => LAND[t.class] ?? '#e3ead6');
area('landuse', (t) => ({ cemetery: '#c8d6bd', pitch: '#b5dcae', stadium: '#b5dcae', railway: '#e2dde3' })[t.class] ?? 'none');
area('water', '#a6cbe8'); line('waterway', '#7fb2dc', (t) => Math.max(1.5, ({ river: 9, canal: 7 })[t.class] * px || 2.5 * px));
// height lines, eight to twenty of them, every fifth thicker and named
{
  const N = 150, d = SIZE / N, up = Float32Array.from({ length: (N + 1) ** 2 }, (_, i) => upAt((i % (N + 1)) * d, Math.floor(i / (N + 1)) * d)), known = up.filter((v) => v === v), low = known.reduce((a, v) => Math.min(a, v), Infinity), high = known.reduce((a, v) => Math.max(a, v), -Infinity);
  const every = [2, 5, 10, 20, 50, 100, 200].find((e) => (high - low) / e <= 20) ?? 250;
  if (high - low > 4) for (let h = Math.max(every, Math.ceil(low / every) * every), k = Math.round(h / every); h < high; h += every, k++) {
    let path = '', count = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => ({ x: a * d, y: b * d, v: up[b * (N + 1) + a] - h })), cut = [];
      for (let e = 0; e < 4; e++) { const a = q[e], b = q[(e + 1) % 4]; if (a.v < 0 !== b.v < 0) { const t = a.v / (a.v - b.v); cut.push(`${f1(a.x + (b.x - a.x) * t)} ${f1(a.y + (b.y - a.y) * t)}`); } }
      for (let e = 0; e + 1 < cut.length; e += 2) { path += `M${cut[e]}L${cut[e + 1]}`; if (k % 5 === 0 && count++ % 90 === 30) words.push({ at: cut[e].split(' ').map(Number), text: `${h}`, size: 13, colour: '#96602a', rank: 65 }); }
    }
    svg.push(`<path d="${path}" fill="none" stroke="#a8743c" stroke-width="${k % 5 ? 1.1 : 2.2}" opacity=".75"/>`);
  }
}
const WIDE = { motorway: 13, trunk: 12, primary: 10, secondary: 9, tertiary: 8, minor: 6.5, service: 4, track: 3, path: 2, pier: 3 }, wide = (t) => Math.max(({ motorway: 5, trunk: 4.5, primary: 4, secondary: 3.5, tertiary: 3, minor: 2 })[t.class] ?? 1.2, (WIDE[t.class] ?? 3) * px), road = (t) => t.class in WIDE && t.brunnel !== 'tunnel';
area('transportation', '#ece4da');
line('transportation', '#8d8578', (t) => wide(t) + 2, (t) => road(t) && !['path', 'track'].includes(t.class)); line('transportation', '#fffdf7', wide, (t) => road(t) && !['path', 'track'].includes(t.class));
line('transportation', '#a07a4b', (t) => Math.max(1.4, wide(t) * 0.6), (t) => ['path', 'track'].includes(t.class), '7 5');
line('transportation', '#555', () => Math.max(2, 2.2 * px), (t) => /rail|transit/.test(t.class) && t.brunnel !== 'tunnel', '12 4');
line('transportation', '#a9a29a', () => 1.5, (t) => t.brunnel === 'tunnel', '3 6');
line('transportation', '#c2523f', (t) => Math.max(1.5, 0.12 * wide(t)), (t) => t.brunnel === 'bridge');
if (km <= 3) for (const f of all.building ?? []) if (f.type === 3) {
  const h = f.tags.render_height ?? 5, l = 74 - Math.min(38, h * 0.9);
  svg.push(`<path d="${d(f, true)}" fill="hsl(24 32% ${l.toFixed(0)}%)" stroke="#6d5a4c" stroke-width=".8" fill-rule="evenodd"/>`);
  const p = f.parts[0]; if (h >= 14 && px > 0.8 && p) { const c = p.reduce((a, q) => [a[0] + q[0] / p.length, a[1] + q[1] / p.length], [0, 0]); words.push({ at: c, text: `${Math.round(h)} m`, size: 13, colour: '#fff', dark: true, rank: 60 }); }
}
// (names that are not in latin letters come with the english one, where there is one)
const called = (t) => (t.name && t.name_en && t.name_en !== t.name && /[^\u0000-\u024f]/.test(t.name) ? `${t.name} (${t.name_en})` : t.name ?? t.name_en), named = [];
// what the tiles leave out
const extra = await more;
if (!extra) console.error('(cliffs, walls and single trees did not come in time: the map is without them)');
for (const e of extra ?? []) {
  const t = e.tags ?? {}, to = (g) => [(mx(g.lon) - x0) * scale, (my(g.lat) - y0) * scale], g = e.type === 'node' ? [to(e)] : (e.geometry ?? []).filter(Boolean).map(to), shut = g.length > 3 && g[0][0] === g[g.length - 1][0] && g[0][1] === g[g.length - 1][1], path = `M${g.map(([x, y]) => `${f1(x)} ${f1(y)}`).join('L')}`;
  if (!g.length) continue;
  const draw = (colour, w, dash = '') => svg.push(`<path d="${path}" fill="none" stroke="${colour}" stroke-width="${f1(w)}"${dash && ` stroke-dasharray="${dash}"`}/>`), n = t.natural, m = t.man_made, spotted = (c, r = 4) => svg.push(`<circle cx="${f1(g[0][0])}" cy="${f1(g[0][1])}" r="${f1(r)}" fill="${c}" stroke="#fff" stroke-width=".8"/>`);
  if (g.length > 1) {
    if (n === 'cliff') { // (it falls away on its right)
      draw('#5b3a1e', 2.5); let ticks = '';
      for (let i = 0, left = 0; i + 1 < g.length; i++) { const [ax, ay] = g[i], [bx, by] = g[i + 1], l = Math.hypot(bx - ax, by - ay); if (!l) continue; for (; left < l; left += 11) { const x = ax + ((bx - ax) * left) / l, y = ay + ((by - ay) * left) / l; ticks += `M${f1(x)} ${f1(y)}l${f1((-(by - ay) / l) * 8)} ${f1(((bx - ax) / l) * 8)}`; } left -= l; }
      svg.push(`<path d="${ticks}" stroke="#5b3a1e" stroke-width="1.6"/>`);
    } else if (n === 'coastline') draw('#2b6ca3', 2.2);
    else if (n === 'tree_row') draw('#5f9a4a', Math.max(4, 4 * px), '1 7'); else if (/beach|sand|shingle/.test(n ?? '')) { if (shut) svg.push(`<path d="${path}" fill="#f0dc9a" opacity=".7"/>`); } else if (/rock/.test(n ?? '')) { if (shut) svg.push(`<path d="${path}" fill="#b9aea1" opacity=".7"/>`); }
    else if (t.barrier === 'hedge') draw('#4f8a3c', 3); else if (/wall/.test(t.barrier ?? '')) draw('#4b4540', t.barrier === 'city_wall' ? 5 : 2.2); else if (t.barrier && km <= 0.4) draw('#8a7f74', 1, '3 3');
    else if (t.power) draw('#b3405f', 1.3, '14 5'); else if (t.highway === 'steps') draw('#b0452c', Math.max(3, 2.5 * px), '2 3'); else if (/pier|breakwater|groyne/.test(m ?? '')) draw('#7d7467', Math.max(3, 3 * px));
  } else if (n === 'tree') spotted('#5f9a4a', Math.max(3.5, 2.2 * px)); else if (t.power) spotted('#b3405f', 3); else if (/rock|stone/.test(n ?? '')) spotted('#7d7467', 4);
  const kind = t.historic ?? (/lighthouse|tower|mast|chimney|windmill|cross/.test(m ?? '') ? m : /arch|cave_entrance|spring|cliff|beach|rock|stone/.test(n ?? '') ? n : null), name = called(t), p = g[g.length >> 1];
  if (kind && inside(p) && (name || !/cliff|beach|rock|stone/.test(kind))) { const key = `${kind} ${name ?? p}`; if (!seen.has(key)) { seen.add(key); words.push({ at: p, text: `${name ?? kind}${t.height ? ` ${t.height} m` : ''}`, size: 15, colour: '#5b3a1e', rank: name ? 12 : 30, dot: true }); named.push({ dist: metres(at(p), [lat, lon]), line: `${at(p).map((v) => v.toFixed(5)).join(', ')}  ${kind}: ${name ?? '(no name)'}${t.height ? `, ${t.height} m high` : ''}` }); } }
}
const middle = (f) => { const p = f.parts.reduce((a, b) => (b.length > a.length ? b : a), []); return f.type === 1 ? p[0] : p[p.length >> 1]; };
for (const [layer, size, colour, rank] of [['place', 24, '#222', 0], ['mountain_peak', 17, '#6b3f14', 5], ['water_name', 19, '#1c5b8f', 4], ['waterway', 16, '#1c5b8f', 8], ['transportation_name', 16, '#333', 10], ['park', 16, '#2d6a2d', 9], ['poi', 15, '#7a1f5c', 20]]) for (const f of all[layer] ?? []) {
  const name = called(f.tags) ?? (layer === 'transportation_name' ? f.tags.ref : null), p = middle(f), kind = layer === 'poi' ? (f.tags.subclass ?? f.tags.class) : f.tags.class ?? layer;
  if (/^(waste_basket|recycling|board|guidepost|gate|bollard|toilets|atm|vending_machine|post_box|bicycle_parking|telephone|lift_gate|map|bench)$/.test(kind)) continue;
  if ((!name && !(layer === 'poi' && km <= 1)) || !p || !inside(p)) continue;
  const key = `${layer} ${name ?? `${kind} ${p.map((v) => v.toFixed(0))}`}`, dist = metres(at(p), [lat, lon]);
  if (layer !== 'transportation_name' && layer !== 'waterway' ? seen.has(key) : words.some((w) => w.text === name && Math.hypot(w.at[0] - p[0], w.at[1] - p[1]) < 420)) continue;
  if (!seen.has(key)) named.push({ dist, line: `${at(p).map((v) => v.toFixed(5)).join(', ')}  ${kind}: ${name ?? '(no name)'}${f.tags.ele ? `, ${f.tags.ele} m` : ''}` });
  seen.add(key); words.push({ at: p, text: name ?? kind, size, colour, rank: rank + (layer === 'poi' ? Math.min(30, (f.tags.rank ?? 30) / 4) + (name ? 0 : 20) : 0), dot: layer === 'poi' || layer === 'mountain_peak' });
}
for (const f of km <= 0.35 ? all.housenumber ?? [] : []) { const p = f.parts[0]?.[0]; if (p && inside(p)) words.push({ at: p, text: f.tags.housenumber, size: 12, colour: '#4a3a30', rank: 70 }); }
const label = (x, y, text, size, colour, dark, anchor = 'middle') => `<text x="${f1(x)}" y="${f1(y)}" font-size="${size}" text-anchor="${anchor}" fill="${colour}" stroke="${dark ? '#54402f' : '#fff'}" stroke-width="${size > 13 ? 4 : 3}" paint-order="stroke">${esc(text)}</text>`;
const over = [];
for (const w of words.sort((a, b) => a.rank - b.rank)) {
  const text = w.text.length > 44 ? `${w.text.slice(0, 42)}…` : w.text, wide = text.length * w.size * 0.56, [x, y] = w.at, box = [x - wide / 2, y - w.size - (w.dot ? 7 : 0), x + wide / 2, y + 5];
  if (w.dot && w.text) over.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="3.5" fill="${w.colour}"/>`);
  if (put.some((b) => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1])) continue;
  put.push(box); over.push(label(x, w.dot ? y - 7 : y, text, w.size, w.colour, w.dark));
}
// the grid: lines at round hundredths, thousandths or half ones
const step = [0.0002, 0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1].find((s) => (s * 111195 * px) > 105) ?? 0.2, digits = Math.max(2, Math.ceil(-Math.log10(step)));
for (let v = Math.ceil(latAt(y0 + 2 * half) / step) * step; v < latAt(y0); v += step) { const y = (my(v) - y0) * scale; over.push(`<path d="M0 ${f1(y)}H${SIZE}" stroke="#c0202a" stroke-width=".8" opacity=".5"/>`, label(4, y - 4, v.toFixed(digits), 15, '#c0202a', false, 'start')); }
for (let v = Math.ceil(lonAt(x0) / step) * step; v < lonAt(x0 + 2 * half); v += step) { const x = (mx(v) - x0) * scale; over.push(`<path d="M${f1(x)} 0V${SIZE}" stroke="#1f3fc0" stroke-width=".8" opacity=".5"/>`, label(x + 3, SIZE - 6, v.toFixed(digits), 15, '#1f3fc0', false, 'start')); }
marks.forEach(([a, o, bearing, across = 60], i) => {
  const x = (mx(o) - x0) * scale, y = (my(a) - y0) * scale, r = SIZE * 0.32, to = (t) => `${f1(x + r * Math.sin(t * RAD))} ${f1(y - r * Math.cos(t * RAD))}`;
  if (Number.isFinite(bearing)) over.push(`<path d="M${f1(x)} ${f1(y)}L${to(bearing - across / 2)}A${r} ${r} 0 0 1 ${to(bearing + across / 2)}Z" fill="#ff7a00" fill-opacity=".16" stroke="#ff7a00" stroke-width="2"/>`);
  over.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="8" fill="#ff7a00" stroke="#fff" stroke-width="2.5"/>`, label(x, y - 13, `${i + 1}`, 19, '#b34f00'));
});
const bar = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((m) => m * px > 150) ?? 5000;
over.push(`<path d="M${SIZE - 30 - bar * px} 34h${f1(bar * px)}" stroke="#111" stroke-width="5"/>`, label(SIZE - 30 - (bar * px) / 2, 26, bar < 1000 ? `${bar} m` : `${bar / 1000} km`, 18, '#111'), label(SIZE - 20, SIZE - 26, '© OpenStreetMap contributors, OpenFreeMap', 13, '#444', false, 'end'));

const out = resolve(flags.out ?? 'map.png'), tmp = mkdtempSync(join(tmpdir(), 'map-')), page = join(tmp, 'map.html');
writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>body{margin:0}svg{display:block;background:#f4f1ea;font-family:system-ui,"DejaVu Sans",sans-serif;font-weight:600}</style><svg width="${SIZE}" height="${SIZE}">${svg.join('')}${over.join('')}</svg>`);
const got = spawnSync(chrome() ?? stop('no Chrome was found; set CHROME to where it is'), ['--headless=new', '--no-first-run', '--disable-extensions', '--hide-scrollbars', `--user-data-dir=${join(tmp, 'browser')}`, ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-gpu'] : []), `--window-size=${SIZE},${SIZE}`, `--screenshot=${out}`, `file://${page}`], { stdio: 'ignore', timeout: 60000 });
rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
if (got.error || !existsSync(out)) stop('the map could not be drawn');
console.log(`${out}: ${km * 2} km across, north up, middle ${lat}, ${lon}`);
for (const [i, [a, o]] of marks.entries()) { const h = upAt((mx(o) - x0) * scale, (my(a) - y0) * scale); if (h === h) console.log(`mark ${i + 1}: the ground there is ${Math.round(h)} m above the sea`); }
for (const p of named.sort((a, b) => a.dist - b.dist).slice(0, +(flags.names ?? 60))) console.log(`${p.line}  (${p.dist < 1000 ? `${Math.round(p.dist)} m` : `${(p.dist / 1000).toFixed(1)} km`})`);
