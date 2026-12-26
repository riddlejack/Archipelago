#!/usr/bin/env node
// WHERE DID THE PHOTOGRAPHER STAND, OUT IN THE OPEN? Worked out from fixed points: things in the photo whose place on the map is known (an island's end, a rock in the sea, a
// lighthouse, a peak, a cape, a jetty's head, the corner of a house, a bend of the road). Three of them give the spot, five to eight give it to some ten or thirty meters, and tell
// which one was taken for the wrong thing. The land's heights say what the ground is under one's feet, and paths and lookouts where people stand.
//
//   node tools/spot/stand.mjs PHOTO --near 36.3722,-121.9020,1.5 --about 67 --pin "lighthouse:.62,.41=36.3064,-121.9015,82" --pin "point:.35=36.3551,-121.9063" … [--line "0,.31 .1,.28"]
//
//   --near    where you think it was taken, and within how many kilometres
//   --pin     NAME:ACROSS,DOWN=LATITUDE,LONGITUDE,HEIGHT   where the thing is in the photo, as shares of its width and height from the top left corner, and on the map.
//             DOWN and HEIGHT may be left out. HEIGHT: how many metres above the sea that very point is (a peak's top). With DOWN but no HEIGHT: the point where the thing meets the ground or
//             the water. With ACROSS alone only its direction counts: best for the ends of capes and islands, trees and roofs
//   --numbers FILE.json[,FILE.json] of map.mjs --numbers: then a pin may say =#37 in place of latitude and longitude
//   --line    the far land's edge or the sea's horizon against the sky, as for spot.mjs. With 8 to 16 points of a hilly skyline no pin is needed: every direction is tried
//   --across  degrees the photo sees across its width, if its file says so; --about: what you think (a phone upright 52, lying 67, its wide lens 82 and 104)
//   --try     a spot you have in mind, LATITUDE,LONGITUDE, as often as you like: then only these are weighed against each other, each drawn as a picture of its own
//   --eye     the camera above the ground, 1.6 if you don't say. --boat: it may have been on the water
//   --out     where the pictures go (else beside the photo)
//
// Prints the likeliest spots, how far off they may be, and how badly each point fits. LOOK AT THE PICTURE it draws: the land as it is seen from there, in lines over the photo (red
// far, yellow near, blue shores), and each point where it should be. A point that is far off was taken for something else: look for what it really is, and run it again.
// Points near and far, left and right are worth more than many side by side. Heights are Mapterhorn's and Mapzen's open ones, paths OpenStreetMap's; nothing of the photo is sent anywhere. Needs Chrome.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { chrome } from './chrome.mjs';
import { fine } from './fine.mjs';
import { heights, mx, my, RAD, tile } from './sheet.mjs';

const me = fileURLToPath(import.meta.url), argv = process.argv.slice(2), pins = [], spotsAt = [], later = [], flags = {}; let photo = null;
const stop = (why) => { console.error(why); process.exit(2); };
for (let i = 0; i < argv.length; i++) {
  if (!argv[i].startsWith('--')) { photo = argv[i]; continue; }
  const k = argv[i].slice(2); if (k === 'boat') { flags.boat = true; continue; }
  const v = argv[++i] ?? '';
  if (k === 'try') { spotsAt.push(v.split(',').map(Number)); continue; }
  if (k !== 'pin') { flags[k] = v; continue; }
  later.push(v);
}
// (a numbered place of map.mjs is as good as a latitude and longitude)
const numbered = new Map((flags.numbers ?? '').split(',').filter(Boolean).flatMap((f) => JSON.parse(readFileSync(f, 'utf8'))).map((p) => [p.n, p]));
for (const v of later) {
  const m = v.replace(/=#(\d+)/, (_, n) => { const p = numbered.get(+n) ?? stop(`no number ${n}`); return `=${p.lat},${p.lon}${p.h ? `,${p.h}` : ''}`; }).match(/^(?:([^=]*):)?\s*([^=]+)=(.+)$/), [x, y] = (m?.[2] ?? '').split(',').map((s) => (s.trim() ? +s : NaN)), [a, o, h] = (m?.[3] ?? '').split(',').map((s) => (s.trim() ? +s : NaN));
  if (!(x >= -0.05 && x <= 1.05 && Math.abs(a) < 85 && Math.abs(o) <= 180)) stop(`not understood: --pin "${v}"`);
  pins.push({ name: m[1]?.trim() || `point ${pins.length + 1}`, x, y: Number.isFinite(y) ? y : null, lat: a, lon: o, h: Number.isFinite(h) ? h : null });
}
const [lat0, lon0, km = 1] = (flags.near ?? '').split(',').map(Number), line = (flags.line ?? '').split(/[;\s]+/).filter(Boolean).map((p) => p.split(',').map(Number)).filter((p) => p.length === 2 && p.every(Number.isFinite));
if (!photo || !existsSync(photo) || !(Math.abs(lat0) < 85 && Math.abs(lon0) <= 180 && km > 0) || (pins.length < (line.length > 4 ? 0 : line.length > 1 ? 2 : 3) && !spotsAt.length)) stop(readFileSync(me, 'utf8').split('\nimport ')[0].split('\n').slice(1).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
// (Node only asks a proxy when told to before it starts)
if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) process.exit(spawnSync(process.execPath, ['--no-warnings', me, ...argv], { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1' } }).status ?? 1);

/** Width and height of a JPEG or PNG as it is shown (a phone's upright photo is often stored lying). */
function size(b) {
  if (b[0] === 0x89) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  let p = 2, turned = false;
  while (p < b.length) {
    const m = b[p + 1], n = b.readUInt16BE(p + 2);
    if (m === 0xe1 && b.toString('latin1', p + 4, p + 8) === 'Exif') { const t = p + 10, le = b[t] === 0x49, u16 = (q) => (le ? b.readUInt16LE(q) : b.readUInt16BE(q)), d = t + (le ? b.readUInt32LE(t + 4) : b.readUInt32BE(t + 4)); for (let i = 0; i < u16(d); i++) if (u16(d + 2 + 12 * i) === 0x112) turned = u16(d + 10 + 12 * i) > 4; }
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { const s = [b.readUInt16BE(p + 7), b.readUInt16BE(p + 5)]; return turned ? s.reverse() : s; }
    p += 2 + n;
  }
  return stop('only JPEG and PNG photos');
}
const bytes = readFileSync(photo), [W, H] = size(bytes), eyeUp = +(flags.eye ?? 1.6);

// Metres east and north of the first guess, the earth's bend (less what the air bends the light) taken off heights
const MLAT = 111132.95 - 559.85 * Math.cos(2 * lat0 * RAD), MLON = 111412.88 * Math.cos(lat0 * RAD) - 93.5 * Math.cos(3 * lat0 * RAD), to = (a, o) => [(o - lon0) * MLON, (a - lat0) * MLAT], back = (e, n) => [lat0 + n / MLAT, lon0 + e / MLON], BEND = 0.87 / (2 * 6371000);
const get = async (url) => { for (let k = 0; ; k++) try { const r = await fetch(url, { headers: { 'user-agent': 'photocopy-map' }, signal: AbortSignal.timeout(20000) }); if (r.status === 404 || r.status === 204 || r.status === 403) return null; if (!r.ok) throw new Error(`${r.status}`); return new Uint8Array(await r.arrayBuffer()); } catch (e) { if (k > 2) stop(`the map did not come: ${e.message}`); } };
const R = km * 1000, search = Math.min(1.6 * R, R + 4000), farthest = Math.max(6000, ...pins.map((p) => Math.hypot(...to(p.lat, p.lon)) + 1000)), rings = [];
/** Heights in squares, finest in the middle: each `z` out to `reach` metres; the first two from the finest surveys there are. */
for (const [z, reach, px = 256] of [[15, Math.min(search, 500) + 60, 512], [14, Math.min(search + 1500, 3500), 512], [search > 5000 ? 13 : 14, search + 1500], [12, Math.max(9000, search + 5000)], [10, Math.min(90000, Math.max(farthest, line.length ? 60000 : 25000))]]) {
  const n = 2 ** z * px, d = reach / (40075016.686 * Math.cos(lat0 * RAD)), x0 = Math.floor((mx(lon0) - d) * n), y0 = Math.floor((my(lat0) - d) * n), w = Math.ceil(2 * d * n) + 2;
  rings.push({ z, px, n, x0, y0, w, up: new Float32Array(w * w).fill(NaN), reach });
}
const roads = [], posts = [], unpack = (b) => inflateSync(b);
const lay = (r, tx, ty, t) => { const { px } = r; for (let j = Math.max(0, ty * px - r.y0); j < Math.min(r.w, (ty + 1) * px - r.y0); j++) for (let i = Math.max(0, tx * px - r.x0); i < Math.min(r.w, (tx + 1) * px - r.x0); i++) r.up[j * r.w + i] = t[(j + r.y0 - ty * px) * px + i + r.x0 - tx * px]; };
await Promise.all([(async () => {
  const want = rings.slice(0, 2).flatMap((r) => { const l = [], T = 2 ** r.z; for (let ty = Math.floor(r.y0 / r.px); ty * r.px < r.y0 + r.w; ty++) for (let tx = Math.floor(r.x0 / r.px); tx * r.px < r.x0 + r.w; tx++) l.push([r, tx, ty, ((tx % T) + T) % T]); return l; });
  const got = await fine(want.map(([r, , ty, x]) => [r.z, x, ty]), chrome()).catch(() => new Map());
  for (const [r, tx, ty, x] of want) { const t = got.get(`${r.z}/${x}/${ty}`); if (t) lay(r, tx, ty, t); }
})(), ...rings.slice(2).map(async (r) => {
  const jobs = [];
  for (let ty = r.y0 >> 8; ty * 256 < r.y0 + r.w; ty++) for (let tx = r.x0 >> 8; tx * 256 < r.x0 + r.w; tx++) jobs.push((async () => {
    const T = 2 ** r.z, b = await get(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${r.z}/${((tx % T) + T) % T}/${ty}.png`); if (!b) return;
    lay(r, tx, ty, await heights(b, unpack));
  })());
  await Promise.all(jobs);
}), (async () => {
  // where people stand: paths, roads, piers, lookouts
  const { tiles: [url] } = JSON.parse(new TextDecoder().decode(await get('https://tiles.openfreemap.org/planet'))), z = 14, n = 2 ** z, d = search / (40075016.686 * Math.cos(lat0 * RAD)), jobs = [];
  if (search > 9000) return;
  for (let ty = Math.floor((my(lat0) - d) * n); ty <= Math.floor((my(lat0) + d) * n); ty++) for (let tx = Math.floor((mx(lon0) - d) * n); tx <= Math.floor((mx(lon0) + d) * n); tx++) jobs.push((async () => {
    const b = await get(url.replace('{z}', z).replace('{x}', ((tx % n) + n) % n).replace('{y}', ty)); if (!b) return;
    const l = tile(b), at = ([u, v]) => to(Math.atan(Math.sinh(Math.PI * (1 - (2 * (ty + v)) / n))) / RAD, ((tx + u) / n) * 360 - 180);
    for (const f of l.transportation ?? []) if (f.type === 2 && f.tags.brunnel !== 'tunnel' && !/rail|transit|motorway|ferry/.test(f.tags.class)) for (const p of f.parts) roads.push(p.map(at));
    for (const f of l.poi ?? []) if (/viewpoint|lighthouse|picnic_site|parking|information|attraction|ruins|castle|tower|cairn|peak|alpine_hut/.test(`${f.tags.subclass} ${f.tags.class}`)) for (const p of f.parts) posts.push([...at(p[0]), f.tags.subclass === 'viewpoint']);
    for (const f of l.mountain_peak ?? []) posts.push([...at(f.parts[0][0]), false]);
  })());
  await Promise.all(jobs);
})()]);

const upIn = (r, e, n) => {
  const [a, o] = back(e, n), u = mx(o) * r.n - r.x0 - 0.5, v = my(a) * r.n - r.y0 - 0.5, i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= r.w - 1 || j >= r.w - 1) return NaN;
  const s = u - i, t = v - j, k = j * r.w + i; return (r.up[k] * (1 - s) + r.up[k + 1] * s) * (1 - t) + (r.up[k + r.w] * (1 - s) + r.up[k + r.w + 1] * s) * t;
};
/** the square of heights that will do at a distance */
const level = (d) => (d < 400 ? 0 : d < 3000 ? 1 : d < 7000 ? 3 : 4);
/** the ground above the sea; the sea itself is 0 */
const up = (e, n, from = 0) => { for (let i = from; i < rings.length; i++) { const h = upIn(rings[i], e, n); if (h === h) return Math.max(0, h); } return 0; };
/** the distance to the nearest path, road or lookout, metres: laid out once in squares of 10 m */
const cell = Math.max(10, search / 400), side = Math.ceil((2 * search) / cell) + 1, near = new Float32Array(side * side).fill(1e9), look = new Uint8Array(side * side);
const put = (e, n) => { const i = Math.round((e + search) / cell), j = Math.round((n + search) / cell); if (i >= 0 && j >= 0 && i < side && j < side) near[j * side + i] = 0; return j * side + i; };
for (const p of roads) for (let i = 0; i + 1 < p.length; i++) { const l = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]), k = Math.max(1, Math.ceil(l / cell)); for (let t = 0; t <= k; t++) put(p[i][0] + ((p[i + 1][0] - p[i][0]) * t) / k, p[i][1] + ((p[i + 1][1] - p[i][1]) * t) / k); }
for (const [e, n, view] of posts) { const k = put(e, n); if (view && k >= 0 && k < look.length) look[k] = 1; }
for (const [a, b, c, d2] of [[1, 0, 1, 0], [side - 1, side - 1, -1, -1]]) for (let j = c > 0 ? 0 : side - 1; j >= 0 && j < side; j += c) for (let i = c > 0 ? 0 : side - 1; i >= 0 && i < side; i += c) for (const [di, dj, w] of [[-c, 0, 1], [0, -c, 1], [-c, -c, 1.414], [c, -c, 1.414]]) { const x = i + di, y = j + dj; if (x >= 0 && y >= 0 && x < side && y < side) near[j * side + i] = Math.min(near[j * side + i], near[y * side + x] + w * cell); }
const known = roads.length > 0, offPath = (e, n) => { const i = Math.round((e + search) / cell), j = Math.round((n + search) / cell); return i < 0 || j < 0 || i >= side || j >= side ? 1e9 : near[j * side + i]; };
const lookouts = posts.filter((p) => p[2]);
/** how much the ground may really be higher or lower than measured: heights are too smooth at a cliff's edge */
const rough = (e, n) => { let lo = 1e9, hi = -1e9; for (let k = 0; k < 8; k++) { const h = up(e + 35 * Math.sin(k * 0.785), n + 35 * Math.cos(k * 0.785)); lo = Math.min(lo, h); hi = Math.max(hi, h); } return 1 + (upIn(rings[0], e, n) === upIn(rings[0], e, n) ? 0.12 : 0.3) * (hi - lo); };
/** what speaks against standing there, before looking at the photo */
const against = (e, n) => {
  const d = Math.hypot(e, n) / R; let s = 1.5 * Math.log(1 + d * d);
  if (known) s += Math.min(3, Math.max(0, offPath(e, n) - 8) / 25);
  if (lookouts.some((p) => Math.hypot(p[0] - e, p[1] - n) < 20)) s -= 0.8;
  if (!flags.boat && up(e, n) <= 0) s += 6;
  return s;
};

// The points: where they are, and where in the photo, in halves of its width from its middle
const tall = H / W; let P = pins.map((p) => { const [e, n] = to(p.lat, p.lon); let g = p.h ?? up(e, n), low = g;
  if (p.h === null) for (let k = 0; k < 16; k++) low = Math.min(low, up(e + (k < 8 ? 20 : 40) * Math.sin(k * 0.785), n + (k < 8 ? 20 : 40) * Math.cos(k * 0.785)));
  // (a rock in the sea: the map knows its top, the photo shows where it meets the water)
  const foot = low <= 0.5 && g > 3 ? 0 : null; return { ...p, e, n, g, foot, u: 2 * p.x - 1, v: p.y === null ? null : (1 - 2 * p.y) * tall }; });
const L = line.length > 16 ? Array.from({ length: 16 }, (_, i) => line[Math.round((i * (line.length - 1)) / 15)]) : line, Q = L.map(([x, y]) => ({ u: 2 * x - 1, v: (1 - 2 * y) * tall }));
const given = flags.across ? 1 / Math.tan((+flags.across * RAD) / 2) : flags.about ? 1 / Math.tan((+flags.about * RAD) / 2) : 1 / Math.tan(((W >= H ? 67 : 53) * RAD) / 2), loose = flags.across ? 0.015 : flags.about ? 0.25 : 0.35; // (eyes take a long lens for an ordinary one, so a guess of theirs binds little)
/** a camera: [east, north, bearing, tilt, lean, focal length, metres above the measured ground more than the eye's], angles in radians, the focal length in halves of the width */
const seen = (c, e, n, z, eye) => {
  const dx = e - c[0], dy = n - c[1], d2 = dx * dx + dy * dy, dz = z - eye - d2 * BEND, sb = Math.sin(c[2]), cb = Math.cos(c[2]), sp = Math.sin(c[3]), cp = Math.cos(c[3]);
  const flat = dx * sb + dy * cb, X = dx * cb - dy * sb, Z = flat * cp + dz * sp, Y = dz * cp - flat * sp; if (Z <= 0) return null;
  const u = (c[5] * X) / Z, v = (c[5] * Y) / Z, sr = Math.sin(c[4]), cr = Math.cos(c[4]); return [u * cr + v * sr, v * cr - u * sr, Math.sqrt(d2)];
};
/** how high the land stands against the sky towards `az`, as the tangent of its angle */
const crest = (e, n, eye, az, from = 60, to = rings.at(-1).reach, by = 1.03) => {
  const s = Math.sin(az), c = Math.cos(az); let best = -Math.sqrt(4 * BEND * eye) , far = 0;
  for (let d = from; d < to; d *= by) { const h = up(e + d * s, n + d * c, level(d)), t = (h - eye) / d - d * BEND; if (t > best) { best = t; far = d; } }
  return [best, far];
};
const bad = (q) => 2.5 * Math.log(1 + q / 2.5); // (what is badly wrong counts little more than what is wrong)
const SX = 0.005, SY = 0.008, BLUR = 5; // how well an eye reads a place in the photo (halves of the width), and one on the map (metres)
function cost(c, withLine = true, tell = null) {
  const eye = up(c[0], c[1]) + eyeUp + c[6]; let s = against(c[0], c[1]) + 0.5 * (c[4] / 0.026) ** 2 + 0.5 * (c[3] / 0.2) ** 2 + 0.5 * bad((Math.log(c[5] / given) / loose) ** 2) + 0.5 * (c[6] / rough(c[0], c[1])) ** 2;
  for (const p of P) {
    let q = seen(c, p.e, p.n, p.v === null ? eye : p.g, eye), g = p.g; if (q && p.v !== null && p.foot !== null) { const o = seen(c, p.e, p.n, p.foot, eye); if (o && Math.abs(o[1] - p.v) < Math.abs(q[1] - p.v)) { q = o; g = p.foot; } } if (!q) { s += 12; tell?.push(null); continue; }
    const soft = ((c[5] * BLUR) / Math.max(3, q[2])) ** 2; let r = (q[0] - p.u) ** 2 / (SX * SX + soft), dv = 0;
    if (p.v !== null) { const rise = (c[5] * (p.h === null ? 4 : 5)) / Math.max(3, q[2]) + (c[5] * Math.abs(eye - g) * BLUR) / Math.max(9, q[2] ** 2); dv = q[1] - p.v; r += dv ** 2 / (SY * SY + rise * rise); }
    s += 0.5 * bad(r) * (p.v === null ? 1 : 1); tell?.push({ u: q[0], v: q[1], du: q[0] - p.u, dv: p.v === null ? null : dv, d: q[2], bad: r });
  }
  if (withLine && Q.length) {
    let l = 0; const cp = Math.cos(c[3]), sp = Math.sin(c[3]), cr = Math.cos(c[4]), sr = Math.sin(c[4]);
    for (const q of Q) { const u = q.u * cr - q.v * sr, v = q.v * cr + q.u * sr, a = u / c[5], b = v / c[5], flat = cp - b * sp, z = sp + b * cp, az = c[2] + Math.atan2(a, flat), t = z / Math.hypot(a, flat), [k] = crest(c[0], c[1], eye, az); l += bad(((t - k) * c[5]) ** 2 / (0.01 ** 2 + (c[5] * 0.0015) ** 2)); }
    s += 0.5 * l * Math.min(1, 10 / Q.length);
  }
  return s;
}
// First every place of a grid and every path, with the points alone; then the best of them walked to where all fits
const starts = [], step = Math.max(12, search / 70);
for (let e = -search; e <= search; e += step) for (let n = -search; n <= search; n += step) if (Math.hypot(e, n) < search) starts.push([e, n]);
for (const p of roads) for (let i = 0, over = 0; i + 1 < p.length; i++) { const l = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]), gap = Math.max(12, search / 150); for (; over < l; over += gap) { const e = p[i][0] + ((p[i + 1][0] - p[i][0]) * over) / l, n = p[i][1] + ((p[i + 1][1] - p[i][1]) * over) / l; if (Math.hypot(e, n) < search) starts.push([e, n]); } over -= l; }
for (const p of posts) if (Math.hypot(p[0], p[1]) < search) starts.push([p[0], p[1]]);
const lenses = flags.across ? [given] : [-2, -1, 0, 1, 2, 3.5, 5].map((k) => given * Math.exp(k * loose * 0.75));
const tried = spotsAt.map(([a, o]) => to(a, o)); if (tried.length) starts.splice(0, starts.length, ...tried);
/** the best camera at every start, by the points alone */
const byPoints = (starts) => !P.length ? [] : starts.map(([e, n]) => {
  let best = null; const eye = up(e, n) + eyeUp;
  for (const f of lenses) for (const p of P) {
    const c = [e, n, Math.atan2(p.e - e, p.n - n) - Math.atan(p.u / f), 0, 0, f, 0];
    const tilts = P.filter((q) => q.v !== null).map((q) => { const d = Math.hypot(q.e - e, q.n - n); return Math.atan(((q.foot ?? q.g) - eye) / Math.max(3, d) - d * BEND) - Math.atan(q.v / f); }).sort((a, b) => a - b); if (tilts.length) c[3] = Math.max(-0.7, Math.min(0.7, tilts[tilts.length >> 1]));
    const s = cost(c, false); if (!best || s < best.s) best = { c, s };
  }
  return best;
});
/** the best cameras by the skyline alone: the land's edge all round each start, and the photo's line slid along it */
function bySky(starts) {
  const N = 144, T = new Float32Array(N), out = [];
  for (const [e, n] of starts) {
    const eye = up(e, n) + eyeUp; for (let i = 0; i < N; i++) T[i] = crest(e, n, eye, (i * 2 * Math.PI) / N, 60, rings.at(-1).reach, 1.06)[0];
    const at = (az) => { const x = ((az / (2 * Math.PI)) * N + 4 * N) % N, i = Math.floor(x), t = x - i; return T[i] * (1 - t) + T[(i + 1) % N] * t; }; let best = null;
    for (const f of lenses) { const turn = Q.map((q) => Math.atan(q.u / f)), rise = Q.map((q, i) => (q.v / f) * Math.cos(turn[i])); for (let k = 0; k < N; k++) {
      const b = (k * 2 * Math.PI) / N; let m = 0, m2 = 0; for (let i = 0; i < Q.length; i++) { const r = at(b + turn[i]) - rise[i]; m += r; m2 += r * r; } m /= Q.length; const s = ((m2 / Q.length - m * m) * f * f) / 0.008 ** 2 + 4 * m * m + 0.5 * bad((Math.log(f / given) / loose) ** 2) + against(e, n) * 0.3; if (!best || s < best.s) best = { c: [e, n, b, Math.atan(m), 0, f, 0], s };
    } }
    out.push(best);
  }
  return out;
}
const apart = (a, b) => Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]), nest = (l, room, most) => { const out = []; for (const a of l.sort((p, q) => p.s - q.s)) if (out.length < most && !out.some((b) => apart(a, b) < room)) out.push(a); return out; };
function settle({ c }, withLine, turns) {
  let steps = [Math.min(step, 40), Math.min(step, 40), 0.02, 0.01, 0.006, 0.04 * c[5], 4], s = cost(c, withLine); c = [...c];
  for (let k = 0; k < turns; k++) { let moved = false;
    for (let i = 0; i < 7; i++) for (const w of [1, -1]) { const d = [...c]; d[i] += w * steps[i]; if (i < 2 && P.length) { // (a step aside turns the camera to keep looking at the same things)
        const m = P.reduce((a, p) => [a[0] + p.e / P.length, a[1] + p.n / P.length], [0, 0]); d[2] += Math.atan2(m[0] - d[0], m[1] - d[1]) - Math.atan2(m[0] - c[0], m[1] - c[1]); }
      const t = cost(d, withLine); if (t < s - 1e-4) { c = d; s = t; moved = true; break; } }
    if (!moved) { steps = steps.map((x) => x * 0.55); if (steps[0] < 0.7) break; } }
  return { c, s };
}
/** the likeliest cameras, all in all */
function find(starts, quick = false) {
  let list = nest(byPoints(starts), Math.max(25, step), quick ? 8 : 60).map((a) => settle(a, false, quick ? 25 : 60)); if (quick) return nest(list, 20, 1);
  if (Q.length) {
    list = nest(list, 20, 10); const few = Math.max(1, Math.ceil(starts.length / 420));
    if (Q.length > 4) list.push(...nest(bySky(starts.filter((_, i) => i % few === 0)), Math.max(25, search / 14), P.length ? 6 : 10).map(({ c }) => ({ c, s: cost(c) })));
    list = nest(list.map((a) => settle(a, true, 14)), 20, 5).map((a) => settle(a, true, 40));
  }
  return nest(list, 20, 6);
}
let list = tried.length ? (P.length ? byPoints(starts) : bySky(starts)) : find(starts);
/** how far the spot could move before it fits clearly worse, metres */
const room = ({ c, s }) => {
  const mid = P.length ? [...P].sort((a, b) => Math.hypot(a.e - c[0], a.n - c[1]) - Math.hypot(b.e - c[0], b.n - c[1]))[P.length >> 1] : null; let far = 3;
  for (let k = 0; k < 12; k++) for (let d = 5, missed = 0; d < 1500 && missed < 2; d *= 1.5) {
    const a = (k * Math.PI) / 6, e = [...c]; e[0] += d * Math.sin(a); e[1] += d * Math.cos(a); let t = fixed(e).s;
    if (mid && t >= s + 1.3) { // farther off with a longer lens the photo looks nearly the same: turned to what lies in its middle, and that as large as before
      const z = [...e], before = Math.hypot(mid.e - c[0], mid.n - c[1]), now = Math.max(5, Math.hypot(mid.e - e[0], mid.n - e[1]));
      z[2] += Math.atan2(mid.e - e[0], mid.n - e[1]) - Math.atan2(mid.e - c[0], mid.n - c[1]); z[5] *= Math.min(4, Math.max(0.4, now / before)); t = Math.min(t, fixed(z).s);
    }
    if (t < s + 1.3) { far = Math.max(far, d); missed = 0; } else missed++;
  }
  return far;
};
const fixed = (e, withLine = true) => { let s = cost(e, withLine), c = e; for (let k = 0, st = [0.01, 0.006, 0.004, 0.03 * e[5], 3]; k < 9; k++) { let m = false; for (let i = 2; i < 7; i++) for (const w of [1, -1]) { const d = [...c]; d[i] += w * st[i - 2]; const t = cost(d, withLine); if (t < s) { s = t; c = d; m = true; break; } } if (!m) st = st.map((x) => x / 2); } return { c, s }; };
if (tried.length) list = list.map((a, i) => ({ ...fixed(fixed(a.c).c), i })).sort((a, b) => a.s - b.s);
const out = resolve(flags.out ?? dirname(photo)), name = basename(photo, extname(photo)), deg = (r) => (((r / RAD) % 360) + 360) % 360, say = (v, k) => +v.toFixed(k), spots = [];
for (const [i, a] of list.slice(0, tried.length || 3).entries()) {
  const tell = []; cost(a.c, true, tell); const [lat, lon] = back(a.c[0], a.c[1]), wrong = tell.map((t, j) => (!t || t.bad > 12 ? P[j].name : null)).filter(Boolean);
  spots.push({ ...(tried.length ? { spot: a.i + 1 } : {}), lat: say(lat, 5), lon: say(lon, 5), ...(i ? {} : { error_m: Math.round(room(a)) }), bearing: say(deg(a.c[2]), 1), across: say((2 * Math.atan(1 / a.c[5])) / RAD, 1), tilt: say(a.c[3] / RAD, 1), ground_m: Math.round(up(a.c[0], a.c[1])), from_path_m: known ? Math.round(offPath(a.c[0], a.c[1])) : undefined, misfit: say(a.s, 1),
    points: Object.fromEntries(tell.map((t, j) => [P[j].name, t ? `${say(50 * t.du, 1)}% right${t.dv === null ? '' : `, ${say((50 * t.dv) / tall, 1)}% up`}, ${t.d < 2000 ? `${Math.round(t.d)} m` : `${say(t.d / 1000, 1)} km`} off` : 'behind the camera'])), ...(wrong.length ? { taken_for_something_else: wrong } : {}) });
}
if (!spots.length) stop('nothing fits: is the first guess right?');
const seenAt = []; cost(list[0].c, true, seenAt); const worst = seenAt.map((t) => t?.bad ?? 99);
const far = worst.some((_, i) => { const t = seenAt[i]; return !t || Math.abs(t.du) > 0.1 || Math.abs(t.dv ?? 0) > 0.1; });
// (nobody reads a place off a photo better than to half a percent: the second nearest point says how close the spot can be known)
const sharp = Math.round(0.03 * ([...seenAt].map((t) => t?.d ?? 1e6).sort((a, b) => a - b)[1] ?? 0)); if (P.length > 1) spots[0].error_m = Math.max(spots[0].error_m, Math.min(3000, sharp));
const rival = list.slice(1).find((a) => apart(a, list[0]) > Math.max(50, 1.5 * spots[0].error_m)), gap = rival ? rival.s - list[0].s : 9, off = list[0].s - against(list[0].c[0], list[0].c[1]), use = P.length - (spots[0].taken_for_something_else?.length ?? 0) + (Q.length ? 1 : 0);
const sure = use >= 5 && spots[0].error_m <= 40 && gap > 2.5 && off / use < 1 && !tried.length && !far && !worst.some((b) => b > 8) ? 'yes' : (use >= 3 || (Q.length > 7 && off < 5)) && spots[0].error_m <= 200 && gap > 0.5 ? 'maybe' : 'no'; if (gap < 1.5) spots[0].error_m = Math.round(Math.max(spots[0].error_m, Math.min(2000, apart(list[0], rival))));
// Which point, left out, lets all the others fit? That is the one taken for the wrong thing, not always the one that is farthest off
const without = {};
if (!tried.length && P.length > 4 && (far || worst.some((b) => b > 6))) { const all = P; for (const p of all) { P = all.filter((q) => q !== p); const [a] = find(starts.filter((_, i) => i % Math.ceil(starts.length / 900) === 0), true), own = cost(fixed(list[0].c, false).c, false); if (a && a.s < own - 2.5) { const [la, lo] = back(a.c[0], a.c[1]); without[p.name] = { lat: say(la, 5), lon: say(lo, 5), misfit: say(a.s, 1) }; } P = all; } }

// The land from there, over the photo
function drawn(c) {
  const w = Math.min(1600, W), h = Math.round(w * tall), eye = up(c[0], c[1]) + eyeUp + c[6], f1 = (v) => v.toFixed(1), at = (q) => [((q[0] + 1) / 2) * w, h / 2 - (q[1] * w) / 2], dots = [], half = Math.atan(1 / c[5]) + 0.06;
  for (let i = 0, n = 420; i <= n; i++) {
    const az = c[2] - half + (2 * half * i) / n, s = Math.sin(az), k = Math.cos(az); let best = -9, last = 0, was = null, wet = false;
    for (let d = 40; d < rings.at(-1).reach; d *= 1.02) {
      const e = c[0] + d * s, n2 = c[1] + d * k, g = up(e, n2, level(d)), t = (g - eye) / d - d * BEND, sea = g <= 0.2;
      if (was && sea !== wet && t > best - 0.0015) { const q = seen(c, e, n2, 0, eye); if (q) dots.push([...at(q), '#39a7ff']); }
      if (t > best) { if (was && d > last * 1.12 && last > 0) { const q = seen(c, was[0], was[1], was[2], eye); if (q) dots.push([...at(q), was[3] > 5000 ? '#ff3b30' : was[3] > 800 ? '#ff9f0a' : '#ffe14d']); } best = t; last = d; was = [e, n2, g, d]; }
      wet = sea;
    }
    if (was) { const q = seen(c, was[0], was[1], was[2], eye); if (q) dots.push([...at(q), was[3] > 5000 ? '#ff3b30' : was[3] > 800 ? '#ff9f0a' : '#ffe14d']); }
  }
  const esc = (t) => String(t).replace(/[&<>"]/g, (x) => `&#${x.charCodeAt(0)};`), marks = P.map((p) => {
    const q = seen(c, p.e, p.n, p.foot ?? p.g, eye), x = p.x * w, y = p.y === null ? 26 : p.y * h; if (!q) return ''; const [a, b] = at(q);
    return `<path d="M${f1(x)} ${f1(y)}L${f1(a)} ${f1(p.y === null ? y : b)}" stroke="#fff" stroke-width="2"/><path d="M${f1(a)} 0V${h}" stroke="#ff2dce" stroke-width="1" stroke-dasharray="3 6"/><circle cx="${f1(x)}" cy="${f1(y)}" r="6" fill="none" stroke="#00e08a" stroke-width="3"/>${p.y === null ? '' : `<circle cx="${f1(a)}" cy="${f1(b)}" r="5" fill="#ff2dce"/>`}<text x="${f1(Math.min(w - 90, x + 9))}" y="${f1(y - 9)}" font-size="17" fill="#fff" stroke="#000" stroke-width="3.5" paint-order="stroke">${esc(p.name)}</text>`;
  });
  return [w, h, `<svg style="position:absolute;left:0;top:0;font-family:system-ui,'DejaVu Sans',sans-serif;font-weight:600" width="${w}" height="${h}">${dots.map(([x, y, k]) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="1.7" fill="${k}"/>`).join('')}${marks.join('')}</svg>`];
}
const tmp = mkdtempSync(join(tmpdir(), 'stand-')), kind = bytes[0] === 0x89 ? 'png' : 'jpeg';
const pictures = [];
for (const a of list.slice(0, tried.length || 1)) {
const [w, h, svg] = drawn(a.c), page = join(tmp, 'a.html'), file = join(out, `${name}-stand${tried.length ? `-${a.i + 1}` : ''}.png`);
writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>body{margin:0}</style><img src="data:image/${kind};base64,${bytes.toString('base64')}" style="display:block;width:${w}px;height:${h}px">${svg}`);
const got = spawnSync(chrome() ?? stop('no Chrome was found; set CHROME to where it is'), ['--headless=new', '--no-first-run', '--disable-extensions', '--hide-scrollbars', `--user-data-dir=${join(tmp, 'browser')}`, ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-gpu'] : []), `--window-size=${w},${h}`, `--screenshot=${file}`, `file://${page}`], { stdio: 'ignore', timeout: 60000 });
if (!got.error && existsSync(file)) pictures.push(file);
}
rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
console.log(JSON.stringify({ sure, pictures, spots, ...(Object.keys(without).length ? { fits_far_better_without: without } : {}) }, null, 1));
