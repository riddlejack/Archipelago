// Does faults.mjs find what is wrong? Opens a made-up world (tests/make_world.py --town) on a graphics card that draws nothing, breaks it in
// one way after another, as places have really been broken, and asks each time whether the check says so.
//   node tests/faults-found.mjs worlds/town
import { opened } from './faults.mjs';

const { page, close } = await opened(process.argv[2]);
const bad = await page.evaluate(async () => {
  const a = photocopy, bad = [], P = a.trees.data, S = a.street, home = a.src.bin.bind(a.src), files = {};
  a.src.bin = (n) => (files[n] ? Promise.resolve(files[n].slice(0)) : home(n));
  const near = (r, kind, x, z, d = 4) => r.faults.some((f) => f.kind === kind && Math.hypot(f.at[0] - x, f.at[2] - z) < d);
  /** breaks something, looks, and puts it back: `to` returns how */
  const broken = async (kind, checks, x, z, to, d) => {
    const before = near(await photocopyFaults(a, checks), kind, x, z, d), back = to(), r = await photocopyFaults(a, checks), found = near(r, kind, x, z, d);
    back();
    if (before) bad.push(`${kind}: was there before anything was broken`);
    if (!found) bad.push(`${kind}: not found${r.trouble.length ? ' (' + r.trouble.join('; ') + ')' : ''}`);
    console.log(kind, before, found);
  };
  const box = (x, y, z, w, h) => { const p = [], i = []; for (const Y of [y, y + h]) for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) p.push(x + (u * w) / 2, Y, z + (v * w) / 2); for (const [q, r, s, t] of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) i.push(q, r, s, q, s, t); return { geometry: { attributes: { position: { array: new Float32Array(p) } }, index: { array: new Uint32Array(i) } } }; };
  const built = (...m) => () => { a.bridges.parts.push(...m); return () => a.bridges.parts.splice(-m.length); };
  // a stretch of open street, a house and a tree to work with
  let sx = 0, sz = 0, nearest = 1e9;
  for (const { c, p, b } of a.doc.streets) for (let i = 0; i + 5 < p.length; i += 3) {
    const x = (p[i] + p[i + 3]) / 2, z = (p[i + 2] + p[i + 5]) / 2;
    if (!b && /residential|tertiary|secondary|primary/.test(c) && Math.hypot(p[i] - p[i + 3], p[i + 2] - p[i + 5]) > 20 && Math.hypot(x, z) < nearest) { nearest = Math.hypot(x, z); sx = x; sz = z; }
  }
  const g = (x, z) => a.terrain.height(x, z);
  await broken('hanging', ['hanging'], sx, sz, built(box(sx, g(sx, sz) + 9, sz, 2, 2)));
  { // a sleeve on a rod is carried by it, though rods are not among the triangles
    const rod = { mesh: { geometry: { instanceCount: 1, attributes: { ma: { array: new Float32Array([sx, g(sx, sz), sz, 0.12]) }, mb: { array: new Float32Array([sx, g(sx, sz) + 20, sz, 0.12]) } } } } }, back = built(box(sx, g(sx, sz) + 9, sz, 0.22, 1.2))();
    const alone = near(await photocopyFaults(a, ['hanging']), 'hanging', sx, sz);
    a.bridges.lots.push(rod);
    const borne = !near(await photocopyFaults(a, ['hanging']), 'hanging', sx, sz);
    a.bridges.lots.pop(); back();
    if (!alone || !borne) bad.push(`hanging: a sleeve ${alone ? 'on its rod is told as loose' : 'without a rod is not found'}`);
    console.log('sleeve on a rod', alone, borne);
  }
  await broken('overhanging', ['hanging'], sx, sz, built(box(sx, g(sx, sz) - 0.5, sz, 1.6, 9.5), box(sx + 1, g(sx, sz) + 9, sz, 4, 7)));
  const B = a.buildings.spans; let h = 0, best = 1e9;
  photocopyLast.gather();
  for (let i = 0; i < B.length / 8; i++) { const x = (B[i * 8 + 2] + B[i * 8 + 5]) / 2, z = (B[i * 8 + 4] + B[i * 8 + 7]) / 2, d = Math.hypot(x, z); if (d < best && photocopyLast.home(i) && S.plan.solid(x, z)) { best = d; h = i; } }
  const hx = (B[h * 8 + 2] + B[h * 8 + 5]) / 2, hz = (B[h * 8 + 4] + B[h * 8 + 7]) / 2, door = a.buildings.facts[h * a.buildings.stride + 32];
  const flood = (over) => () => { const w = a.water.mesh, d = a.doc.water; a.water.mesh = new Float32Array([-300, over, -300, 300, over, -300, 300, over, 300, -300, over, 300]); files.flood = new Uint32Array([0, 1, 2, 0, 2, 3]).buffer; a.doc.water = { ...d, index: 'flood' }; return () => { a.water.mesh = w; a.doc.water = d; }; };
  await broken('house under water', ['houses'], hx, hz, flood(door + 1), 25);
  await broken('road under water', ['roads'], sx, sz, flood(g(sx, sz) + 1), 900);
  // (a house in the plan that nobody has put a roof on)
  await broken('hole in a roof', ['roofs'], sx, sz, () => { const q = S.plan, { solid, top } = q, r = (x, z) => Math.hypot(x - sx, z - sz) < 3; q.solid = function (x, z) { return r(x, z) || solid.call(this, x, z); }; q.top = function (x, z) { return r(x, z) ? g(sx, sz) + 6 : top.call(this, x, z); }; return () => { q.solid = solid; q.top = top; }; }, 3);
  const tree = (x, y, z) => () => { const was = P.slice(0, 12); P.set([x, y, z, 9, 3], 0); return () => P.set(was, 0); };
  const sunk = a.trees.sunk[0];
  await broken('tree through a house', ['trees'], hx, hz, tree(hx, g(hx, hz) - sunk, hz));
  await broken('tree in the road', ['trees'], sx, sz, tree(sx, g(sx, sz) - sunk, sz));
  await broken('tree in the air', ['trees'], sx, sz, tree(sx, g(sx, sz) - sunk + 2, sz));
  // (outwards from the middle of the house, then back to its wall: not where that is a shop's glass)
  let wx = NaN, wz = NaN;
  for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (Number.isNaN(wx)) {
    let d = 0; while ([0, 0.5, 1, 1.5, 2].some((e) => S.plan.solid(hx + u * (d + e), hz + v * (d + e)))) d += 0.05;
    for (let e = d + 1; e > d - 1; e -= 0.03) { const x = hx + u * e, z = hz + v * e; if (photocopyLast.soup.touching(x, g(x, z) + 0.8, z, 0.05, (t) => photocopyLast.soup.whose[t] >= 0) >= 0) { const f = [0.3, 0.35, 0.4, 0.45].find((f) => !S.plan.solid(x + u * f, z + v * f)); if (f) { wx = x + u * f; wz = z + v * f; } break; } }
  }
  await broken('tree against a wall', ['trees'], wx, wz, tree(wx, g(wx, wz) - sunk, wz));
  const person = (x, y, z) => () => { const draw = a.draw; a.draw = () => undefined; Object.defineProperty(S, 'about', { configurable: true, get: () => [{ x, y, z, yaw: 0, seed: 0.5, speed: 0, act: 'stand' }] }); return () => { delete S.about; a.draw = draw; }; };
  const top = (x, z) => photocopyLast.floor(x, z);
  await broken('person sunk', ['goers'], sx, sz, person(sx, top(sx, sz) - 0.5, sz), 0.5);
  await broken('person in the air', ['goers'], sx, sz, person(sx, top(sx, sz) + 0.5, sz), 0.5);
  const car = S.parked.find((c) => Math.hypot(c.x, c.z) < 300);
  if (car) await broken('car in the air', ['goers'], car.x, car.z, () => { car.y += 1; return () => { car.y -= 1; }; }, 1);
  const grass = () => { const was = a.terrain.classAt, lift = a.paving.lift, r = (x, z) => Math.hypot(x - sx, z - sz) < 4; a.terrain.classAt = function (x, z) { return r(x, z) ? 1 : was.call(this, x, z); }; a.paving.lift = function (x, z) { return r(x, z) ? 0 : lift.call(this, x, z); }; return () => { delete a.terrain.classAt; delete a.paving.lift; }; };
  await broken('path breaks off', ['breaks'], sx, sz, grass, 6);
  const scrap = () => { const was = a.terrain.classAt, lift = a.paving.lift, r = (x, z) => Math.hypot(x - sx, z - sz); a.terrain.classAt = function (x, z) { return r(x, z) < 2 ? 3 : r(x, z) < 5 ? 4 : was.call(this, x, z); }; a.paving.lift = function (x, z) { return r(x, z) < 5 ? 0 : lift.call(this, x, z); }; return () => { delete a.terrain.classAt; delete a.paving.lift; }; };
  await broken('scrap of tar', ['scraps'], sx, sz, scrap, 3);
  const ring = a.terrain.rings[0], n = ring.ring.height.n, at = Math.floor((sz - ring.ring.cz + ring.ring.half) / ring.ring.cell) * n + Math.floor((sx - ring.ring.cx + ring.ring.half) / ring.ring.cell);
  await broken('spike in the land', ['land'], sx, sz, () => { ring.h[at] += 6; return () => { ring.h[at] -= 6; }; });
  { // a block fourteen metres broad and four high, and before one side of it every other metre of the ground drawn a step higher
    const m = a.terrain.all.find((q) => q.holds(sx, sz)), { cx, cz, half, cell, height: { n: N } } = m.ring, H = m.heightTex.image.data, col = (x) => Math.floor((x - cx + half) / cell), row = Math.floor((sz + 7 - cz + half) / cell);
    await broken('teeth before a wall', ['teeth'], sx, sz + 7, () => {
      const was = H.slice(), undo = built(box(sx, g(sx, sz) - 1, sz, 14, 5))();
      for (let i = col(sx - 7); i <= col(sx + 7); i++) for (let j = row - 3; j <= row + 3; j++) H[j * N + i] = g(sx, sz) + (Math.floor((i - col(sx - 7)) * cell / 1.5) % 2 ? 1.5 : 0);
      return () => { undo(); H.set(was); };
    }, 9);
  }
  const road = a.paving.group.children.find((m) => m.geometry.attributes.who && [...m.geometry.attributes.who.array].some((v, i) => i % 4 === 3 && v < 2)), Q = road?.geometry.attributes.position.array, I = road?.geometry.index.array;
  if (road) { const v = [...I.slice(0, 30)], x = Q[v[0] * 3], z = Q[v[0] * 3 + 2]; await broken('road in the air', ['paving'], x, z, () => { const was = Q.slice(); for (const k of new Set(v)) Q[k * 3 + 1] += 1; return () => Q.set(was); }, 14); }
  const d = a.doc.paving, K = new Float32Array(await home(d.kerbs)), of = K.length / d.points, run = d.runs.map(([f, n]) => { let s = 0; for (let i = f + 1; i < f + n; i++) s += Math.hypot(K[i * of] - K[(i - 1) * of], K[i * of + 1] - K[(i - 1) * of + 1]); return { f, n, s }; }).sort((p, q) => q.s - p.s)[0];
  // (in the middle of its longest straight side)
  let mid = run.f, straight = 0;
  for (let i = run.f; i < run.f + run.n; i++) { let j = i; const x = K[i * of], z = K[i * of + 1]; for (let s = 0; j + 1 < run.f + run.n; j++) { s += Math.hypot(K[(j + 1) * of] - K[j * of], K[(j + 1) * of + 1] - K[j * of + 1]); const l = Math.hypot(K[(j + 1) * of] - x, K[(j + 1) * of + 1] - z); if (s - l > 0.01) break; if (l > straight) { straight = l; mid = (i + j) >> 1; } } }
  await broken('kerb waves', ['paving'], K[mid * of], K[mid * of + 1], () => {
    const W = K.slice();
    for (let i = run.f + 1, s = 0; i < run.f + run.n - 1; i++) {
      const dx = K[(i + 1) * of] - K[(i - 1) * of], dz = K[(i + 1) * of + 1] - K[(i - 1) * of + 1], l = Math.hypot(dx, dz) || 1;
      s += Math.hypot(K[i * of] - K[(i - 1) * of], K[i * of + 1] - K[(i - 1) * of + 1]);
      W[i * of] -= (dz / l) * Math.sin(s * 2) * 0.4; W[i * of + 1] += (dx / l) * Math.sin(s * 2) * 0.4;
    }
    files[d.kerbs] = W.buffer; return () => { delete files[d.kerbs]; };
  }, 8);
  return bad;
});
await close();
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
console.log('every fault put in was found');
