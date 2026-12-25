// Drives a world's streets for two minutes without a browser and checks that everybody keeps to their place: cars to their strips
// and off each other, people off the carriageway but where they cross it, parked cars clear of crossings.
//   node tools/traffic-check.mjs ../worlds/nyc [seconds] [hour] [--plan out.png[,x,z,half]] [--cars-only]
// The plan is the street from above at the end of it: strips, paint, cars and people. Leaves 1 behind when something is wrong.
import { build } from 'esbuild';
import { existsSync, readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { deflateSync, gunzipSync } from 'node:zlib';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const args = process.argv.slice(2), plans = [];
for (let i; (i = args.indexOf('--plan')) >= 0;) plans.push(args.splice(i, 2)[1]);
const alone = args.includes('--cars-only') && args.splice(args.indexOf('--cars-only'), 1).length > 0;
const dir = resolve(args[0]), seconds = +(args[1] ?? 120);
const out = join(mkdtempSync(join(tmpdir(), 'traffic-')), 'm.mjs');
await build({
  stdin: { contents: "export * from './src/roads'; export * from './src/walks'; export * from './src/traffic'; export * from './src/walkers'; export * from './src/buildings-plan'; export * from './src/parking'; export * from './src/vehicles'; export * from './src/squeeze-sums';", resolveDir: resolve(import.meta.dirname, '..') },
  bundle: true, format: 'esm', outfile: out, platform: 'node',
});

const M = await import(out);
const doc = JSON.parse(readFileSync(join(dir, 'world.json'))), bin = (f) => { const z = readFileSync(join(dir, f)), way = M.wayOf(z), b = gunzipSync(z), raw = b.buffer.slice(b.byteOffset, b.byteOffset + b.length); return way ? M.unturn({ raw, way }) : raw; };
const here = new Date(new Date(doc.time.utc).getTime() + doc.time.offset_h * 3.6e6), hour = args[2] !== undefined ? +args[2] : here.getUTCHours() + here.getUTCMinutes() / 60;
const ring = doc.rings[0], n = ring.classes.n, cls = new Uint8Array(bin(ring.classes.file));
const hd = ring.height, hn = hd.n, hb = new Uint8Array(bin(hd.file)), high = new Uint16Array(hn * hn);
for (let i = 0, v = 0; i < hn * hn; i++) { if (i % hn === 0) v = 0; high[i] = v = (v + (hb[i] << 8) + hb[hn * hn + i]) & 65535; } // (each row is told in steps)
const ground = { even: () => false, height: (x, z) => { const k = (v) => Math.min(hn - 1.001, Math.max(0, ((v + ring.half) / (2 * ring.half)) * hn - 0.5)), u = k(x - ring.cx), v = k(z - ring.cz), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, q = (p, r) => high[r * hn + p]; return hd.min + (((q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b) / 65535) * (hd.max - hd.min); }, classAt: (x, z) => { const i = Math.floor(((x - ring.cx + ring.half) / (2 * ring.half)) * n), j = Math.floor(((z - ring.cz + ring.half) / (2 * ring.half)) * n); return i < 0 || j < 0 || i >= n || j >= n ? -1 : cls[j * n + i]; } };
let b = null;
if (doc.buildings) {
  const B = doc.buildings, nor = new Int8Array(bin(B.normal)), nk = new Int8Array(B.vertices * 4);
  const q = new Uint16Array(bin(B.position)), o = new Float32Array(bin(B.origin)), id = new Uint16Array(bin(B.building)), at = new Float32Array(B.vertices * 3);
  for (let i = 0; i < B.vertices; i++) {
    nk[i * 4 + 1] = nor[i * 3 + 1];
    for (let c = 0; c < 3; c++) at[i * 3 + c] = o[id[i] * 4 + c] + q[c * B.vertices + i] * o[id[i] * 4 + 3];
  }
  b = { facts: new Float32Array(bin(B.facts)), spans: new Float32Array(bin(B.spans)), stride: B.stride, group: { children: [{ geometry: { index: { array: new Uint32Array(bin(B.index)) }, boundingBox: { min: { x: -1e9, z: -1e9 }, max: { x: 1e9, z: 1e9 } }, attributes: { position: { array: at }, nk: { array: nk } } } }] } };
}
let t0 = performance.now();
const lap = (what) => { const t = performance.now(); console.log(`${what}: ${(t - t0).toFixed(0)} ms`); t0 = performance.now(); };
const pick = (seed, fit, open) => ({ kind: M.kindOf((doc.traffic ?? M.PLAIN)[open ? 'bodies_open' : 'bodies'], seed, (k) => k !== 'tram' && fit(k)) ?? 'sedan', colour: 0 });
const plan = new M.Plan(ring, b, doc.decks); lap('plan of the buildings');
const roads = new M.Roads(doc, plan); const walks = new M.Walks(plan); roads.lay(); lap('streets');
for (const _ of walks.find(doc, roads, ground, [])) void _; lap('walks');
const full = M.parking(roads, ground, pick), slots = full.filter((s) => s.luck <= M.fullness(roads, 0.85, plan.density(s.x, s.z))); lap('parking');
const stand = doc.stands?.length ? { x: doc.stands[0][0], z: doc.stands[0][1], r: 1 } : null; let closest = 99;
const first = doc.photos?.length ? null : doc.views?.find((q) => q.told || q.score === undefined) ?? doc.views?.[0], turned = ((first?.yaw ?? 0) * Math.PI) / 180, opening = first ? { x: first.x + Math.sin(turned) * 12, z: first.z - Math.cos(turned) * 12, r: 10, dx: Math.sin(turned), dz: -Math.cos(turned) } : null; // (as in street.ts)
const T = new M.Traffic(roads, plan, hour, pick, { weekend: [0, 6].includes(here.getUTCDay()), riding: !alone, quiet: stand, opening }), W = new M.Walkers(walks, roads, T, ground, hour); lap('traffic and walkers');
const km = (l) => (l.reduce((a, b) => a + b.len, 0) / 1000).toFixed(1), many = (l) => { const m = {}; for (const k of l) m[k] = (m[k] ?? 0) + 1; return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v} ${k}`).join(', ') || 'none'; };
console.log(`${roads.roads.length} roads (${roads.roads.filter((r) => r.told).length} with their section told), ${roads.nodes.length} junctions (${many(roads.nodes.filter((q) => q.arms.length > 2 && !q.signal).map((q) => q.rule))}), ${roads.signals.length} sets of lights, ${km(roads.lanes)} km of lanes (${km(roads.lanes.filter((l) => l.driven))} driven; ${many(roads.lanes.map((l) => (l.pocket ? 'pockets' : l.shared === 1 ? 'shared' : l.shared ? 'by turns' : l.use)))}), ${roads.turns.length} turns, ${roads.crosses.length} crossings`);
console.log(`hour ${hour.toFixed(1)}: ${T.cars.length} cars, ${T.riders.length} on two wheels, ${W.list.reduce((a, b) => a + b.size, 0)} walkers in ${W.list.length} parties on ${km(walks.walks)} km, ${W.standing.length} standing; ${slots.length} parked in ${full.length} places (${many(slots.map((s) => s.how))}); walks made: ${many(walks.walks.filter((w) => ['pavement', 'shoulder', 'gutter', 'jay'].includes(w.c)).map((w) => w.c))}`);

for (const [i, v] of (doc.views ?? []).slice(0, 3).entries()) { // what stands and goes 10 to 60 m before each of the first views, in the picture
  const ux = Math.sin((v.yaw * Math.PI) / 180), uz = -Math.cos((v.yaw * Math.PI) / 180), seen = (q) => { const dx = q.x - v.x, dz = q.z - v.z, d = dx * ux + dz * uz; return d > 8 && d < 60 && Math.abs(dx * -uz + dz * ux) < 0.8 * d; };
  console.log(`view ${i + 1}: driving ${many(T.cars.filter(seen).map((c) => c.kind))}; riding ${many(T.riders.filter(seen).map((c) => c.kind ?? 'rider'))}; parked ${many(slots.filter(seen).map((c) => c.kind ?? c.how))}; ${W.list.filter((q) => seen(q.lead ?? q)).reduce((n, q) => n + q.size, 0)} walking, ${W.standing.filter(seen).length} standing`);
}

{ // where cabs are common, no five or so cars stand together without one
  const near = [...T.cars].sort((a, b) => a.x ** 2 + a.z ** 2 - b.x ** 2 - b.z ** 2), cabs = near.filter((c) => c.kind === 'taxi').length, k = Math.ceil(near.length / Math.max(cabs, 1)); let none = 0;
  if (cabs > 2 && k <= 10) for (let i = 0; i + k <= Math.min(near.length, 60); i += k) none += near.slice(i, i + k).some((c) => c.kind === 'taxi') ? 0 : 1;
  console.log(`${cabs} cabs among ${near.length} cars; ${none} of the nearest groups of ${k} have none`);
}
const corners = (x, z, yaw, len, wid) => { const s = Math.sin(yaw), c = Math.cos(yaw); return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([f, r]) => [x + (s * f * len) / 2 - (c * r * wid) / 2, z + (c * f * len) / 2 + (s * r * wid) / 2]); };
const hit = (a, b) => { // two boxes overlap unless some side of one has all of the other beyond it; returns how deep
  let deep = 1e9;
  for (const [p, q] of [[a, b], [b, a]]) for (let i = 0; i < 2; i++) {
    const ex = p[i + 1][0] - p[i][0], ez = p[i + 1][1] - p[i][1], l = Math.hypot(ex, ez), f = (v) => (v[0] * ex + v[1] * ez) / l;
    const A = p.map(f), B = q.map(f);
    deep = Math.min(deep, Math.min(Math.max(...A) - Math.min(...B), Math.max(...B) - Math.min(...A)));
  }
  return deep;
};
const bad = Object.fromEntries(['overlap', 'parked hit', 'jump', 'building', 'out of strip', 'off the road', 'walker hit', 'walker in the road', 'parked wrong', 'stands for nothing', 'stands on a crossing', 'by the photographer'].map((k) => [k, new Map()]));
const note = (m, k, v, w) => { if (!bad[m].has(k) || bad[m].get(k)[0] < v) bad[m].set(k, [v, w]); };
/** at the rim of the map, where things come and go */
const edgy = (p) => Math.max(Math.abs(p.x - ring.cx), Math.abs(p.z - ring.cz)) > ring.half - 20;
/** where across its road a spot is: metres right of the line, and the strip there */
const at = { x: 0, z: 0, dx: 0, dz: 0 };
const strip = (x, z, deck) => {
  let best = null;
  const seen = new Set();
  roads.find.near(x, z, 14, (f) => { if (f.road.deck === deck) seen.add(f.road); });
  for (const r of seen) {
    const q = M.nearestOn(r.line, x, z); if (q.d > r.w / 2 + 1 || q.s < 0.2 || q.s > r.line.len - 0.2) continue;
    M.along(r.line, q.s, at);
    const v = -(x - at.x) * at.dz + (z - at.z) * at.dx, s = r.strips.find((o) => v >= o[0] && v < o[1]);
    if (!best || q.d / r.w < best.d / best.road.w) best = { road: r, s: q.s, v, use: s?.[2] ?? null, d: q.d };
  }
  return best;
};

// ------------------------------------------------------------------------------------------------ what stands
const parked = new M.Cells(16), rules = { junction: 5, crossing: 5, hydrant: 4, ...doc.traffic?.rules };
for (const s of slots) {
  const q = corners(s.x, s.z, s.yaw, s.len, s.wid);
  parked.add(s.x, s.z, q);
  if (s.road.deck) note('parked wrong', `bridge ${s.x.toFixed(0)}`, 9, [s.x, s.z]);
  let lo = 1e9, hi = -1e9, from = 1e9, to = -1e9;
  for (const [x, z] of q) { const p = M.nearestOn(s.road.line, x, z); M.along(s.road.line, p.s, at); const v = -(x - at.x) * at.dz + (z - at.z) * at.dx; lo = Math.min(lo, v); hi = Math.max(hi, v); from = Math.min(from, p.s); to = Math.max(to, p.s); }
  const own = s.road.strips.find((o) => M.STAND.has(o[2]) && (s.side ? o[0] >= 0 : o[1] <= 0)), up = s.how === 'half' ? 1.4 : 0;
  if (s.how === 'square' && M.nearestOn(s.road.line, s.x, s.z).d > s.road.drawn / 2 + 0.5) continue; // a yard's bays, which only borrow the road
  if (!own) { note('parked wrong', `where no strip is for it ${s.how} ${s.x.toFixed(0)}`, 9, [s.x, s.z, s.kind]); continue; }
  const over = Math.max(own[0] - (s.side ? 0 : up) - lo, hi - own[1] - (s.side ? up : 0));
  if (over > 0.3) note('parked wrong', `out of its bay ${s.how} ${s.x.toFixed(0)}`, over, [s.x, s.z, s.kind]);
  for (const c of roads.crosses) if (c.road === s.road && !c.jay && c.s > from - 1 && c.s < to + 1) note('parked wrong', `crossing ${s.x.toFixed(0)}`, 3, [s.x, s.z]);
  parked.near(s.x, s.z, 7, (p) => { if (p !== q) { const h = hit(p, q); if (h > 0.05) note('parked wrong', `one in another ${s.how} ${s.x.toFixed(0)}`, h, [s.x, s.z]); } });
}

// ------------------------------------------------------------------------------------------------ what moves
let ms = 0, worst = 0, off = 0, samples = 0, walked = 0, strays = 0, onRoad = 0;
const all = [...T.cars, ...T.riders], tally = new Map(all.map((c) => [c, { way: 0, n: 0, still: 0, quiet: 0, most: 0, why: {}, top: 0 }]));
for (let k = 0; k < seconds / M.DT; k++) {
  const t = k * M.DT - 15, a = performance.now(); // (as the page does, which lets a street go on for a while before anybody looks)
  W.step(t, 0); T.step(t); W.step(t + M.DT / 2, 1);
  const d = performance.now() - a; ms += d; worst = Math.max(worst, d);
  const cells = new M.Cells(16), boxes = new Map();
  for (const c of all) {
    if (c.s < -1e5) continue;
    const q = corners(c.x, c.z, c.yaw, c.len, c.wid), step = Math.hypot(c.x - c.ox, c.z - c.oz), y = tally.get(c);
    y.n++; y.way += c.v * M.DT; y.top = Math.max(y.top, c.v);
    if (c.v < 0.2) { y.still++; y.quiet += M.DT; y.why[c.why || 'nothing'] = (y.why[c.why || 'nothing'] ?? 0) + 1; if (y.quiet > y.most) y.most = y.quiet; } else y.quiet = 0;
    if (stand) { const d = Math.min(...q.map(([x, z]) => Math.hypot(x - stand.x, z - stand.z))); closest = Math.min(closest, d); if (d < stand.r - 0.5 && !M.aloft(c)) note('by the photographer', c.id, stand.r - d, [t, c.x, c.z, c.kind, c.turn ? 'turn' : 'lane']); }
    y.idle = c.v < 0.05 && !c.why ? (y.idle ?? 0) + M.DT : 0;
    if (y.idle > 1.5) note('stands for nothing', c.id, y.idle, [t, c.x, c.z, c.lane.road.c]);
    const zebra = c.v < 0.05 && !c.two && roads.crosses.find((x) => !x.jay && !x.inner && (x.road === c.lane.road || x.road === c.turn?.to.road) && Math.abs(M.nearestOn(x.road.line, c.x, c.z).s - x.s) < c.len / 2 + 0.6 && M.nearestOn(x.road.line, c.x, c.z).d < x.road.w / 2);
    y.over = zebra ? (y.over ?? 0) + M.DT : 0;
    if (y.over > 2) note('stands on a crossing', c.id, y.over, [t, c.x, c.z, c.lane.road.c, c.why, c.turn ? 'turn' : `lane ${c.s.toFixed(0)} of ${c.lane.len.toFixed(0)}`, zebra.on ? 'somebody on it' : 'empty']);
    if (step > c.v * M.DT * 1.5 + 0.14) note('jump', c.id, step, [t, c.x, c.z, c.kind]);
    if (edgy(c)) continue;
    boxes.set(c, q); cells.add(c.x, c.z, c); samples++;
    if (!M.aloft(c)) for (const p of [...q, [c.x, c.z]]) if (plan.solid(p[0], p[1])) note('building', c.id, 1, [t, c.x, c.z, c.turn ? 'turn' : 'lane']);
    if (!c.turn && !c.tail) {
      const l = c.lane, side = { x: 0, z: 0, dx: 0, dz: 0 };
      if (c.s > c.len / 2 + 1 && c.s < l.len - c.len / 2 - 1) for (const p of q) { const s = c.s + (p[0] - c.x) * Math.sin(c.yaw) + (p[1] - c.z) * Math.cos(c.yaw); M.along(l, s, side); const v = -(p[0] - side.x) * side.dz + (p[1] - side.z) * side.dx, o = Math.max(-v - l.room[0], v - l.room[1]) - (c.two ? 0.3 : 0.12); if (o > 0) { off++; note('out of strip', c.id, o, [t, c.x, c.z, c.kind, l.road.c, l.shared, (l.room[0] + l.room[1])]); } }
    } else if (!M.aloft(c)) { let o = 0; for (const p of q) if (ground.classAt(p[0], p[1]) !== 3) { const r = roads.beside(p[0], p[1], 30); o = Math.max(o, r ? r.d - r.road.w / 2 : 9); } if (o > 1.2) note('off the road', c.id, o, [t, c.x, c.z, c.kind, c.turn ? 'turn' : 'lane']); }
  }
  for (const [c, q] of boxes) {
    cells.near(c.x, c.z, 13, (o) => { if (all.indexOf(o) > all.indexOf(c) && boxes.has(o) && Math.abs(o.y - c.y) < 2.5) { const h = hit(q, boxes.get(o)); if (h > 0.08) note('overlap', `${c.id}-${o.id}`, h, [t, c.x, c.z, c.turn ? 'turn' : c.tail ? 'change' : 'lane', o.turn ? 'turn' : o.tail ? 'change' : 'lane', c.kind, o.kind, c.lane.road.c, o.lane.road.c]); } });
    if (!M.aloft(c)) parked.near(c.x, c.z, 9, (p) => { const h = hit(q, p); if (h > 0.05) note('parked hit', c.id, h, [t, c.x, c.z, c.turn ? 'turn' : 'lane', c.kind]); });
  }
  if (k % 5 === 0) for (const p of W.list) {
    walked++;
    if (!p.cross && !['living_street', 'track'].includes(p.walk.c) && !edgy(p) && p.walk.deck) {
      if (roads.decks.driven(p.x, p.z)) { onRoad++; note('walker in the road', `deck${p.id}`, 9, [t, p.x, p.z, p.walk.c]); }
    } else if (!p.cross && !['living_street', 'track'].includes(p.walk.c) && !edgy(p)) {
      const q = strip(p.x, p.z, p.walk.deck), edge = q ? q.road.w / 2 - Math.abs(q.v) : 0;
      // along the edge where the country walks there; a lane from wall to wall has nothing else
      const may = !q || !q.use || q.road.rank < 1 || ['park', 'half', 'angled', 'square', 'edge', 'foot'].includes(q.use) || edge < 0.5 || q.road.c === 'living_street' || (['shoulder', 'gutter'].includes(p.walk.c) && edge < 1.3) || q.road.walls < 1.9;
      if (!may) { onRoad++; note('walker in the road', p.id, edge, [t, p.x, p.z, p.walk.c, q.road.c, q.use, p.walk.deck ? 'deck' : 'ground']); }
    }
    if (plan.solid(p.x, p.z) && !p.walk.deck) strays++;
    cells.near(p.x, p.z, 12, (c) => { if (boxes.has(c) && M.aloft(c) === p.walk.deck && hit(boxes.get(c), corners(p.x, p.z, p.yaw, 0.3, 0.3)) > 0.02) note('walker hit', `${p.id}-${c.id}`, c.v, [t, p.x, p.z, p.walk.c, c.kind, `at ${c.v.toFixed(1)}`, p.cross ? (p.cross.arm ? 'junction' : p.cross.jay ? 'jay' : 'crossing') : 'no crossing']); });
  }
}

// ------------------------------------------------------------------------------------------------ what came of it
console.log(`${seconds} s in ${(ms / 1000).toFixed(2)} s: ${(ms / (seconds / M.DT)).toFixed(3)} ms a step, worst ${worst.toFixed(1)}`);
const kinds = new Map();
for (const [c, y] of tally) { const q = kinds.get(c.kind) ?? { n: 0, way: 0, steps: 0, still: 0, top: 0, most: 0, parked: 0 }; q.n++; q.way += y.way; q.steps += y.n; q.still += y.still; q.top = Math.max(q.top, y.top); q.most = Math.max(q.most, y.most); kinds.set(c.kind, q); }
for (const s of slots) { const q = kinds.get(s.kind) ?? { n: 0, way: 0, steps: 0, still: 0, top: 0, most: 0, parked: 0 }; q.parked++; kinds.set(s.kind, q); }
const row = (...c) => console.log('  ' + c.map((v, i) => (i ? String(v).padStart(10) : String(v).padEnd(15))).join(''));
row('kind', 'moving', 'mean km/h', 'top km/h', 'standing', 'longest s', 'parked');
const kmh = (q) => ((q.way / Math.max(1, q.steps - q.still) / M.DT) * 3.6).toFixed(0), part = (q) => `${((q.still / Math.max(1, q.steps)) * 100).toFixed(0)}%`;
for (const [k, q] of [...kinds].sort((p, q) => q[1].n + q[1].parked - p[1].n - p[1].parked)) row(k, q.n, q.steps ? kmh(q) : '-', q.steps ? (q.top * 3.6).toFixed(0) : '-', q.steps ? part(q) : '-', q.most.toFixed(0), q.parked);
const sum = [...kinds.values()].reduce((a, q) => { for (const k in q) a[k] = k === 'top' || k === 'most' ? Math.max(a[k] ?? 0, q[k]) : (a[k] ?? 0) + q[k]; return a; }, {});
if (sum.n) row('all', sum.n, kmh(sum), (sum.top * 3.6).toFixed(0), part(sum), sum.most.toFixed(0), sum.parked);
const why = {}; for (const y of tally.values()) for (const k in y.why) why[k] = (why[k] ?? 0) + y.why[k];
const stood = Object.values(why).reduce((a, b) => a + b, 0) || 1;
console.log(`why they stand: ${Object.entries(why).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${((v / stood) * 100).toFixed(0)}%`).join(', ')}`);
for (const [c, y] of [...tally].filter(([, y]) => y.most > 45).sort((a, b) => b[1].most - a[1].most).slice(0, 5)) console.log(`  stood ${y.most.toFixed(0)} s: ${c.kind} ${c.id} at ${c.x.toFixed(0)},${c.z.toFixed(0)} on ${c.lane.road.name ?? c.lane.road.c}${c.turn ? ' (turning)' : ''}, ${JSON.stringify(y.why)}`);
console.log(`corners out of a strip ${((off / Math.max(1, samples * 4)) * 100).toFixed(3)}%; walkers in the road and not crossing ${((onRoad / Math.max(1, walked)) * 100).toFixed(2)}%, inside a building ${((strays / Math.max(1, walked)) * 100).toFixed(2)}%`);
for (const [k, m] of Object.entries(bad)) { const l = [...m].sort((a, b) => b[1][0] - a[1][0]); console.log(`${m.size ? 'x' : ' '} ${k}: ${m.size}`, l.slice(0, 5).map(([i, [v, w]]) => `${i}:${v.toFixed(2)} @${w.map((q) => (typeof q === 'number' ? q.toFixed(1) : q)).join(',')}`).join(' | ')); }

// ------------------------------------------------------------------------------------------------ the street from above
function draw(file, cx, cz, half) {
  const S = 2, W2 = 1100 * S, px = W2 / (2 * half), img = new Uint8Array(W2 * W2 * 3), X = (x) => (x - cx + half) * px, Z = (z) => (z - cz + half) * px;
  const ink = (i, j, c) => { const q = (j * W2 + i) * 3; img[q] = c >> 16; img[q + 1] = (c >> 8) & 255; img[q + 2] = c & 255; };
  const BASE = { 3: 0x6f7072, 4: 0xc9c5bc };
  for (let j = 0; j < W2; j++) for (let i = 0; i < W2; i++) { const x = cx - half + i / px, z = cz - half + j / px; ink(i, j, plan.solid(x, z) ? 0x9c7f6c : BASE[ground.classAt(x, z)] ?? 0xb9c7a4); }
  const poly = (pts, c) => { // filled, row by row
    const p = pts.map(([x, z]) => [X(x), Z(z)]), a = Math.max(0, Math.ceil(Math.min(...p.map((q) => q[1])) - 0.5)), e = Math.min(W2 - 1, Math.floor(Math.max(...p.map((q) => q[1])) - 0.5));
    for (let j = a; j <= e; j++) {
      const y = j + 0.5, cut = [];
      p.forEach((q, i) => { const r = p[(i + 1) % p.length]; if (q[1] <= y !== r[1] <= y) cut.push(q[0] + ((y - q[1]) / (r[1] - q[1])) * (r[0] - q[0])); });
      cut.sort((u, v) => u - v);
      for (let k = 0; k + 1 < cut.length; k += 2) for (let i = Math.max(0, Math.ceil(cut[k] - 0.5)); i <= Math.min(W2 - 1, Math.floor(cut[k + 1] - 0.5)); i++) ink(i, j, c);
    }
  };
  const bar = (x0, z0, x1, z1, w, c) => { const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, a = ((-dz / l) * w) / 2, b = ((dx / l) * w) / 2; poly([[x0 + a, z0 + b], [x1 + a, z1 + b], [x1 - a, z1 - b], [x0 - a, z0 - b]], c); };
  const near = (x, z, m = 20) => Math.abs(x - cx) < half + m && Math.abs(z - cz) < half + m;
  const TINT = { cars: 0x55585c, bus: 0x7a4a45, turn: 0x5f5a48, cycle: 0x4f7a58, park: 0x6b6f78, angled: 0x6b6f78, square: 0x6b6f78, half: 0x7b7f88, edge: 0x7d7d7a, foot: 0xc9bda0, tram: 0x5a5a66 };
  for (const deck of [false, true]) {
    if (deck) for (const d of doc.decks ?? []) for (let i = 0; i + 7 < d.p.length; i += 4) {
      const [x0, , z0, h0, x1, , z1, h1] = d.p.slice(i, i + 8), l = Math.hypot(x1 - x0, z1 - z0) || 1, rx = -(z1 - z0) / l, rz = (x1 - x0) / l, slab = (a0, b0, a1, b1, c) => poly([[x0 + rx * a0, z0 + rz * a0], [x1 + rx * a1, z1 + rz * a1], [x1 + rx * b1, z1 + rz * b1], [x0 + rx * b0, z0 + rz * b0]], c);
      if (!near(x0, z0, 60)) continue;
      slab(-h0, h0, -h1, h1, 0x8d9092);
      for (const [a, b, , use] of d.strips ?? []) if (use !== 'cars') slab(a, b, a, b, TINT[use] ?? 0x999999);
    }
    for (const r of roads.roads) if (r.deck === deck) for (const [a, b, use] of r.strips) { const p = M.beside(r.line, 0, r.line.len, (a + b) / 2); for (let i = 0; i < p.n - 1; i++) if (near(p.x[i], p.z[i])) bar(p.x[i], p.z[i], p.x[i + 1] + (p.x[i + 1] - p.x[i]) * 0.1, p.z[i + 1] + (p.z[i + 1] - p.z[i]) * 0.1, b - a - 0.06, TINT[use] ?? 0x555555); }
  }
  if (doc.paving?.paint && existsSync(join(dir, doc.paving.paint))) { const q = new Float32Array(bin(doc.paving.paint)), wide = q.length / (doc.paving.strips || q.length / 6); for (let i = 0; i + wide <= q.length; i += wide) if (near(q[i], q[i + 1])) bar(q[i], q[i + 1], q[i + 2], q[i + 3], q[i + 4], q[i + 5] ? 0xe0b23a : 0xf4f4f0); }
  for (const w of walks.walks) for (let i = 0; i < w.n - 1; i += 3) if (near(w.x[i], w.z[i])) bar(w.x[i], w.z[i], w.x[Math.min(w.n - 1, i + 1)], w.z[Math.min(w.n - 1, i + 1)], 0.12, 0xb06aa8);
  const car = (c, colour) => { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), f = c.len * 0.16; poly(corners(c.x, c.z, c.yaw, c.len, c.wid), colour); poly(corners(c.x + s * f, c.z + k * f, c.yaw, c.len * 0.12, c.wid * 0.84), 0x1d2226); };
  for (const s of slots) if (near(s.x, s.z)) car(s, 0xb9bec4);
  for (const c of T.cars) if (c.s > -1e5 && near(c.x, c.z)) car(c, c.v < 0.2 ? 0xd8412f : 0xf0e14a);
  for (const c of T.riders) if (c.s > -1e5 && near(c.x, c.z)) poly(corners(c.x, c.z, c.yaw, c.len, c.wid), c.v < 0.2 ? 0xff7ad0 : 0x34e07a);
  for (const g of roads.signals) for (const q of g.nodes) for (const a of q.arms) { const l = a.road.lanes[a.end ? 0 : 1]; const c = [0x2fd05a, 0xf0a020, 0xe02020][M.lampsAt(g, a.phase, seconds)]; for (const o of l) if (o.node === q && near(o.x[o.n - 1], o.z[o.n - 1])) { M.along(o, o.stop, at); bar(at.x + at.dz * 1.3, at.z - at.dx * 1.3, at.x - at.dz * 1.3, at.z + at.dx * 1.3, 0.35, c); } }
  for (const p of W.list) if (near(p.x, p.z)) poly(corners(p.x, p.z, p.yaw + 0.785, 0.55, 0.55), p.cross ? 0x2a6cff : 0x101a6a);
  for (const p of W.standing) if (near(p.x, p.z)) poly(corners(p.x, p.z, p.yaw, 0.5, 0.5), 0x5a2a7a);
  // half as large, every dot the mean of four
  const N = W2 / S, raw = Buffer.alloc((N * 3 + 1) * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) { let v = 0; for (let v0 = 0; v0 < S; v0++) for (let u = 0; u < S; u++) v += img[((j * S + v0) * W2 + i * S + u) * 3 + c]; raw[j * (N * 3 + 1) + 1 + i * 3 + c] = v / (S * S); }
  const crc = (d) => { let c = -1; for (const q of d) { c ^= q; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
  const chunk = (t, d) => { const h = Buffer.alloc(8 + d.length + 4); h.writeUInt32BE(d.length); h.write(t, 4); d.copy(h, 8); h.writeUInt32BE(crc(h.subarray(4, 8 + d.length)), 8 + d.length); return h; };
  const head = Buffer.alloc(13); head.writeUInt32BE(N); head.writeUInt32BE(N, 4); head[8] = 8; head[9] = 2;
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
  console.log(`plan of ${2 * half} m round ${cx},${cz}: ${file}`);
}
for (const p of plans) { const [file, x = 0, z = 0, half = 70] = p.split(','); draw(file, +x, +z, +half); }
// a graze of a mirror or a foot over a kerb the map drew askew is no fault; more of it, or anything that would catch the eye, is
const deep = { overlap: 0.35, jump: 1.2, 'parked hit': 0.3, 'out of strip': 0.3, 'parked wrong': 0.7, 'stands for nothing': 3 }, wrong = Object.entries(deep).filter(([k, v]) => [...bad[k].values()].some((q) => q[0] > v)).map(([k]) => k);
if (onRoad / Math.max(1, walked) > 0.015) wrong.push('walker in the road');
if (stand) { console.log(`nothing came nearer the first stand than ${closest.toFixed(1)} m`); if (closest < stand.r - 1.5) wrong.push('by the photographer'); }
console.log(wrong.length ? `WRONG: ${wrong.join(', ')}` : 'all well');
process.exit(wrong.length ? 1 : 0);
