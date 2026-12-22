// Drives a world's streets for two minutes without a browser and checks that nobody does anything impossible.
//   node tools/traffic-check.mjs ../worlds/nyc [seconds] [hour]
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const dir = resolve(process.argv[2]), seconds = +(process.argv[3] ?? 120);
const out = join(mkdtempSync(join(tmpdir(), 'traffic-')), 'm.mjs');
await build({
  stdin: { contents: "export * from './src/roads'; export * from './src/walks'; export * from './src/traffic'; export * from './src/walkers'; export * from './src/buildings-plan';", resolveDir: resolve(import.meta.dirname, '..') },
  bundle: true, format: 'esm', outfile: out, platform: 'node',
});

const M = await import(out);
const doc = JSON.parse(readFileSync(join(dir, 'world.json'))), bin = (f) => { const b = gunzipSync(readFileSync(join(dir, f))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const hour = process.argv[4] !== undefined ? +process.argv[4] : new Date(doc.time.utc).getUTCHours() + new Date(doc.time.utc).getUTCMinutes() / 60 + doc.time.offset_h;
const ring = doc.rings[0], n = ring.classes.n, cls = new Uint8Array(bin(ring.classes.file));
const ground = { height: () => 0, classAt: (x, z) => { const i = Math.floor(((x - ring.cx + ring.half) / (2 * ring.half)) * n), j = Math.floor(((z - ring.cz + ring.half) / (2 * ring.half)) * n); return i < 0 || j < 0 || i >= n || j >= n ? -1 : cls[j * n + i]; } };
let b = null;
if (doc.buildings) {
  const B = doc.buildings, nor = new Int8Array(bin(B.normal)), nk = new Int8Array(B.vertices * 4);
  for (let i = 0; i < B.vertices; i++) nk[i * 4 + 1] = nor[i * 3 + 1];
  b = { facts: new Float32Array(bin(B.facts)), spans: new Float32Array(bin(B.spans)), stride: B.stride, group: { children: [{ geometry: { index: { array: new Uint32Array(bin(B.index)) }, boundingBox: { min: { x: -1e9, z: -1e9 }, max: { x: 1e9, z: 1e9 } }, attributes: { position: { array: new Float32Array(bin(B.position)) }, nk: { array: nk } } } }] } };
}
let t0 = performance.now();
const lap = (what) => { const t = performance.now(); console.log(`${what}: ${(t - t0).toFixed(0)} ms`); t0 = performance.now(); };
const plan = new M.Plan(ring, b); lap('plan of the buildings');
const roads = new M.Roads(doc, plan); const walks = new M.Walks(doc, roads, ground, plan); roads.lay(); lap('streets');
const slots = roads.slots(ground); lap('parking');
const pick = (s) => { const u = M.hash(s, 3); return { kind: u < 0.45 ? 'sedan' : u < 0.75 ? 'suv' : u < 0.88 ? 'hatch' : u < 0.95 ? 'van' : u < 0.985 ? 'pickup' : 'bus', colour: 0 }; };
const T = new M.Traffic(roads, plan, hour, pick), W = new M.Walkers(walks, roads, T, ground, hour); lap('traffic and walkers');
const km = (l) => (l.reduce((a, b) => a + b.len, 0) / 1000).toFixed(1);
console.log(`${roads.roads.length} roads, ${roads.nodes.length} junctions, ${roads.signals.length} sets of lights, ${km(roads.lanes)} km of lanes (${km(roads.lanes.filter((l) => l.driven))} driven), ${roads.turns.length} turns, ${roads.crosses.length} crossings, ${slots.length} parking places`);
console.log(`hour ${hour.toFixed(1)}: ${T.cars.length} cars, ${W.list.reduce((a, b) => a + b.size, 0)} walkers in ${W.list.length} parties on ${km(walks.walks)} km, ${W.standing.length} standing; ${walks.walks.filter((w) => w.c === 'pavement').length} made pavements`);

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
const parked = new M.Cells(16);
for (const s of slots) parked.add(s.x, s.z, corners(s.x, s.z, s.yaw, 4.6, 1.8));
const bad = { overlap: new Map(), parked: new Map(), off: new Map(), jump: new Map(), building: new Map(), walker: new Map() }, note = (m, k, v, w) => { if (!m.has(k) || m.get(k)[0] < v) m.set(k, [v, w]); };
let ms = 0, worst = 0, moved = 0, samples = 0, still = 0, off = 0, onRoad = 0, walked = 0, strays = 0;
const quiet = new Map();
for (let k = 0; k < seconds / M.DT; k++) {
  const t = k * M.DT, a = performance.now();
  W.step(t); T.step(t);
  const d = performance.now() - a; ms += d; worst = Math.max(worst, d);
  const cells = new M.Cells(16), boxes = new Map(), out = new Set(T.outside.map((o) => o.car));
  for (const c of T.cars) {
    if (out.has(c)) continue;
    const q = corners(c.x, c.z, c.yaw, c.len, c.wid);
    boxes.set(c, q); cells.add(c.x, c.z, c);
    const step = Math.hypot(c.x - c.ox, c.z - c.oz);
    samples++; moved += step; if (c.v < 0.2) still++;
    quiet.set(c, c.v < 0.05 ? (quiet.get(c) ?? 0) + M.DT : 0);
    if (step > c.v * M.DT * 1.5 + 0.12) note(bad.jump, c.id, step, [t, c.x, c.z]);
    if (Math.abs(c.x - ring.cx) > ring.half - 20 || Math.abs(c.z - ring.cz) > ring.half - 20) { cells.near(c.x, c.z, 0, (o) => { if (o === c) boxes.delete(c); }); continue; } // on the way out
    let out_ = 0;
    for (const p of [...q, [c.x, c.z]]) {
      if (plan.solid(p[0], p[1])) note(bad.building, c.id, 1, [t, c.x, c.z]);
      if (ground.classAt(p[0], p[1]) !== 3) { const r = roads.beside(p[0], p[1], 30); out_ = Math.max(out_, r ? r.d - r.road.w / 2 : 9); }
    }
    if (out_ > 0.25) { off++; note(bad.off, c.id, out_, [t, c.x, c.z, c.turn ? 'turn' : 'lane', c.kind]); }
  }
  for (const [c, q] of boxes) {
    cells.near(c.x, c.z, 12, (o) => { if (o.id > c.id && boxes.has(o)) { const h = hit(q, boxes.get(o)); if (h > 0.06) note(bad.overlap, `${c.id}-${o.id}`, h, [t, c.x, c.z, c.turn ? 'turn' : 'lane', o.turn ? 'turn' : 'lane', c.kind, o.kind, c.lane.road.c, o.lane.road.c]); } });
    parked.near(c.x, c.z, 9, (p) => { const h = hit(q, p); if (h > 0.03) note(bad.parked, c.id, h, [t, c.x, c.z, c.turn ? 'turn' : 'lane', c.kind]); });
  }
  if (k % 5 === 0) for (const p of W.list) {
    walked++;
    if (ground.classAt(p.x, p.z) === 3 && !p.cross) { const r = roads.beside(p.x, p.z, 12); if (r && r.road.c !== 'service' && r.d < r.road.w / 2 - 0.6) { onRoad++; note(bad.walker, `road${p.id}`, 1, [t, p.x, p.z, p.walk.c]); } }
    if (plan.solid(p.x, p.z)) strays++;
    cells.near(p.x, p.z, 12, (c) => { if (boxes.has(c) && hit(boxes.get(c), corners(p.x, p.z, p.yaw, 0.3, 0.3)) > 0) note(bad.walker, `hit${p.id}-${c.id}`, 2, [t, p.x, p.z, p.walk.c, c.v.toFixed(1), !!p.cross, p.cross?.arm ? 'arm' : 'mid']); });
  }
}
console.log(`${seconds} s in ${(ms / 1000).toFixed(2)} s: ${(ms / (seconds / M.DT)).toFixed(3)} ms a step, worst ${worst.toFixed(1)}`);
console.log(`mean speed ${((moved / samples) / M.DT).toFixed(1)} m/s, ${((still / samples) * 100).toFixed(0)}% of the time standing, longest stand at the end ${Math.max(0, ...quiet.values()).toFixed(0)} s`);
console.log(`car samples ${samples}, off the carriageway ${off} (${((off / samples) * 100).toFixed(2)}%); walker samples ${walked}, on a road and not at a crossing ${((onRoad / walked) * 100).toFixed(2)}%, inside a building ${((strays / walked) * 100).toFixed(2)}%`);
for (const [k, m] of Object.entries(bad)) { const l = [...m].sort((a, b) => b[1][0] - a[1][0]); console.log(`${k}: ${m.size}`, l.slice(0, 5).map(([i, [v, w]]) => `${i}:${v.toFixed(2)} @${w.map((q) => (typeof q === 'number' ? q.toFixed(1) : q)).join(',')}`).join(' | ')); }
if (process.env.DUMP) writeFileSync(process.env.DUMP, JSON.stringify({ roads: roads.roads.map((r) => ({ x: [...r.line.x], z: [...r.line.z], c: r.c, w: r.w })), lanes: roads.lanes.map((l) => ({ x: [...l.x], z: [...l.z], d: l.driven })), turns: roads.turns.map((l) => ({ x: [...l.x], z: [...l.z] })), walks: walks.walks.map((l) => ({ x: [...l.x], z: [...l.z], c: l.c, o: l.over.map((o) => [o.s0, o.s1, !!o.cross.arm]) })), slots: slots.map((s) => [s.x, s.z]), cars: T.cars.map((c) => corners(c.x, c.z, c.yaw, c.len, c.wid)), people: W.list.map((p) => [p.x, p.z, p.cross ? 1 : 0, p.v]), still: T.cars.map((c) => quiet.get(c)), signals: roads.signals.map((s) => [s.x, s.z]), ring }));
if (process.env.STUCK) for (const c of T.cars) if (quiet.get(c) > 45) console.log(c.id, c.kind, c.turn ? 'turn' : 'lane', 's', c.s.toFixed(1), 'of', (c.turn ?? c.lane).len.toFixed(1), 'stop', c.lane.stop.toFixed(1), c.lane.road.c, 'at', c.x.toFixed(0), c.z.toFixed(0), 'sure', c.sure, 'wait', c.wait.toFixed(0), c.stuck, JSON.stringify(c.whys), 'plan', c.plan.map((t) => [t.id, t.to.len.toFixed(0), 'q' + T.on[t.to.id].map((o) => o.id).join('.'), 'p' + T.pending[t.to.id].toFixed(0), 'h' + T.holds[t.node.id].map((h) => h.car.id).join('.'), T.over(t).map((x) => x && [x.on, x.want, x.cars, x.patience.toFixed(0)].join('/')).join(' '), !!t.node.signal].join(' ')).join(' | '));
if (process.env.STUCK) for (const h of T.holds) for (const { car: c, turn } of h) if (quiet.get(c) > 30 && !c.printed) { c.printed = 1; console.log('HOLDER', c.id, c.kind, c.turn ? 'turn' + c.turn.id : 'lane' + c.lane.id, 's', c.s.toFixed(1), 'of', (c.turn ?? c.lane).len.toFixed(1), 'stop', c.lane.stop.toFixed(1), 'at', c.x.toFixed(0), c.z.toFixed(0), 'sure', c.sure, 'wait', c.wait.toFixed(0), c.stuck, 'held', c.held.map((q) => q.turn.id + ':' + (q.till - c.came).toFixed(1)).join(','), 'plan', c.plan.map((t) => [t.id, t.to.len.toFixed(0), 'q' + T.on[t.to.id].map((o) => o.id + '@' + o.s.toFixed(0)).join('.'), 'h' + T.holds[t.node.id].map((h) => h.car.id + '-' + h.turn.id).join('.')].join(' ')).join(' | ')); }
if (process.env.UND) for (const r of roads.roads) if (r.rank >= 4) console.log(r.id, r.c, r.w.toFixed(1), r.drawn, 'len', r.line.len.toFixed(0), 'one', r.oneway, r.name, 'driven', r.lanes.flat().map((l) => +l.driven).join(''), ...[r.a, r.b].map((i) => { const n = roads.nodes[i]; return [i, 'arms' + n.arms.length, n.gate ? 'gate' : '', n.x.toFixed(0), n.z.toFixed(0), 'in' + n.into.length, 't' + n.turns.length].join(' '); }));
process.exit(bad.overlap.size + bad.jump.size + bad.parked.size + bad.building.size ? 1 : 0);
