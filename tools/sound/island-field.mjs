// Each island as its sound hears it (November 6, 2026, the islands' zones; Jack, November 5: "if I'm right next to a tree,
// I would expect to hear more of the tree kind of noises. And if I'm on the water, I would expect to hear more of the
// water noises", and on every island the sounds "louder when you're closer to them ... different layers or directional
// sound"; the design: docs/photography-run/SOUND-DESIGN-2026-11-05.md 4.2, "Zones as fields").
//
// Read from the island itself, headless, so the field is in the island's own world frame whatever its cut or its frame
// (an island that moves its frame is baked again): the engine's ground (ctx.heightAt) on a lattice over the slab, the
// water's level, and the places of the plants and crowds the island draws (each instance's place in its mesh, its mesh's
// world matrix applied). Writes site/public/_sound/<island>-field.bin, a JSON header (its length first, uint32) and
// then nz x nx cells of uint8 channels (row z, column x):
//   0 shore   the signed distance to the water's edge, positive on land, negative over the water: 128 + metres / step
//   1 canopy  the share of the ground within `reach` metres under trees or bushes, x 255
//   2 brink   the distance to the nearest cliff's brink (a drop of `drop` m within two cells), metres / step, to 255
//   3 crowd   the share of the ground within `reach2` metres under people or houses (the Vatican's crowd, Hallstatt's
//             town), x 255
// and the intro's flight (the islands page's film: intros.json's two lines through tools/ship/flight-path.mjs, as
// flight-capture.mjs flew it), 41 eyes over its four seconds, so the sound hears the flight from where its camera is.
//   node tools/sound/island-field.mjs <base-url> [island ...]
import { writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from '../page-checks/cdp.mjs';
import { flight, parseLine, samplePath } from '../ship/flight-path.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const INTROS = JSON.parse(readFileSync(join(ROOT, 'site', 'src', 'islands', 'page', 'intros.json'), 'utf8'));

/** Per island: the lattice's cell (m); the water (null: none; a number: the ground under it is water); which drawn things
 *  are canopy and which crowd (meshes under an object of these names, or of these names); the canopy's and the crowd's
 *  reach; a brink's drop. */
const ISLANDS = {
  'high-places': { cell: 16, water: 'engine', canopy: ['trees'], crowd: ['town', 'lakefront', 'boathouses', 'houses', 'maria'], reach: 24, reach2: 40, drop: 40, mark: 6,
    // the bells' towers: the Evangelical church on the lakefront and the parish church above (heroes.ts 'churches', the
    // two by hand; their tops), and Maria am Berg's
    places: { churches: [['churches'], 2], maria: [['maria am berg'], 1] } },
  'sand-to-sea': { cell: 4, water: 'engine', canopy: ['cape pines (kit)'], maquis: true, crowd: [], reach: 12, reach2: 20, drop: 18, mark: 1.5 },
  abisko: { cell: 1, water: 0.05, canopy: ['abisko-pine', 'abisko-scrub'], crowd: [], reach: 6, reach2: 6, drop: 99, mark: 1 },
  // (the heath from the ground: its plants are grown near the eye only, and it covers the clifftop, heath/field.ts; the lookout's walkers, all of them at the far level; the
  // stacks, each its centre, top and reach: their booms on the swell)
  australia: { cell: 4, water: 'engine', canopy: [], canopyFrom: { minH: 25, maxSlope: 0.8 }, crowd: ['australia tourists (low)'], reach: 12, reach2: 12, drop: 15, mark: 1.5,
    places: { stacks: [['australia stacks'], 'clusters'] } },
  'holy-cities': { cell: 2, water: null, canopy: [], crowd: ['crowd.chairs.shadow', 'crowd'], reach: 8, reach2: 8, drop: 99, mark: 0.8 },
  // Wyoming: its river, sage and trees are the bend's own field (wyoming_field.py, scenes/wyoming-zones.ts reads it);
  // this one is the cut's lattice, its bluffs' brinks and the intro's flight
  wyoming: { cell: 8, water: null, canopy: [], crowd: [], reach: 16, reach2: 16, drop: 12, mark: 2 },
};

const [base, ...asked] = process.argv.slice(2);
if (!base) throw new Error('usage: island-field.mjs <base-url> [island ...]');
const ids = asked.length ? asked : Object.keys(ISLANDS);

/** In the page: the slab's bounds, the ground over the lattice, the water's level, and the drawn things' places. */
const inPage = (cfg) => `(async () => {
  const h = window.__island.handle, c = h.ctx, cfg = ${JSON.stringify(cfg)};
  // the slab's bounds from its four cut planes (normals pointing in: n.p + d >= 0)
  let x0 = -c.slab.width / 2, x1 = c.slab.width / 2, z0 = -c.slab.depth / 2, z1 = c.slab.depth / 2;
  for (const p of c.cutPlanes ?? []) {
    const n = p.normal, d = p.constant;
    if (Math.abs(n.x) > 0.99) { if (n.x > 0) x0 = -d / n.x; else x1 = -d / n.x; }
    if (Math.abs(n.z) > 0.99) { if (n.z > 0) z0 = -d / n.z; else z1 = -d / n.z; }
  }
  const cell = cfg.cell, nx = Math.floor((x1 - x0) / cell) + 1, nz = Math.floor((z1 - z0) / cell) + 1;
  const H = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) H[j * nx + i] = c.heightAt(x0 + i * cell, z0 + j * cell);
  const level = cfg.water === 'engine' ? (c.water ? c.water.level : (c.def.water ? c.def.water.level : null)) : cfg.water;
  // the drawn things' places: instanced attributes (iPos, foot), else an InstancedMesh's matrices, else (a merged mesh)
  // its vertices, at most 60,000 a mesh; each in the world
  const take = (names) => {
    const out = [];
    if (!names.length) return out;
    const e = new Float32Array(3);
    c.scene.updateMatrixWorld(true);
    c.scene.traverse((o) => {
      if (!o.isMesh) return;
      let a = o, hit = false;
      while (a) { if (names.includes(a.name)) { hit = true; break; } a = a.parent; }
      if (!hit) return;
      const m = o.matrixWorld.elements, g = o.geometry, at = g && g.attributes;
      const put = (x, y, z) => { out.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[2] * x + m[6] * y + m[10] * z + m[14]); };
      const inst = at && (at.iPos || at.foot);
      if (inst && (inst.isInstancedBufferAttribute || inst.meshPerAttribute)) {
        const n = Math.min(inst.count, o.count ?? inst.count, g.instanceCount ?? inst.count);
        for (let k = 0; k < n; k++) put(inst.getX(k), inst.getY(k), inst.getZ(k));
      } else if (o.isInstancedMesh) {
        const a2 = o.instanceMatrix.array;
        for (let k = 0; k < o.count; k++) put(a2[k * 16 + 12], a2[k * 16 + 13], a2[k * 16 + 14]);
      } else if (at && at.position) {
        const p = at.position, step = Math.max(1, Math.ceil(p.count / 60000));
        for (let k = 0; k < p.count; k += step) put(p.getX(k), p.getY(k), p.getZ(k));
      }
    });
    return out;
  };
  let canopy = take(cfg.canopy);
  // Mallorca's maquis: its records (all of it; its meshes hold only the plants near the camera), the kit's (east,
  // north) on the slab's world x = east, z = -north (cape-trees/maquis-kit.ts: heightAt(e, -n))
  let maquis = null;
  if (cfg.maquis && window.__capeKitMaquis) {
    const r = window.__capeKitMaquis.records, pts = [];
    for (const q of r) pts.push(q.east, -q.north);
    maquis = r.length;
    canopy = canopy.concat(pts);
  }
  const crowd = take(cfg.crowd);
  // named things' tops (the bells' towers): their vertices split into k by the wider axis, each part's highest
  const places = {};
  for (const [name, [names, k]] of Object.entries(cfg.places ?? {})) {
    const v = [];
    c.scene.traverse((o) => { if (!o.isMesh || !names.includes(o.name)) return; const m = o.matrixWorld.elements, p = o.geometry.attributes.position;
      for (let q = 0; q < p.count; q += k === 'clusters' ? Math.max(1, Math.ceil(p.count / 80000)) : 1) { const x = p.getX(q), y = p.getY(q), z = p.getZ(q); v.push([m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]); } });
    if (!v.length) continue;
    // ('clusters': things apart from each other, as the stacks: cells of 6 m joined where they touch, each part's centre,
    // its top and its reach, [x, top, z, r])
    if (k === 'clusters') {
      const S = 6, cellOf = new Map();
      for (const p of v) { const key = Math.floor(p[0] / S) + ',' + Math.floor(p[2] / S); let a = cellOf.get(key); if (!a) cellOf.set(key, (a = [])); a.push(p); }
      const seen = new Set(), out = [];
      for (const key of cellOf.keys()) {
        if (seen.has(key)) continue;
        const q = [key], ps = []; seen.add(key);
        while (q.length) { const kk = q.pop(); ps.push(...cellOf.get(kk)); const [i, j] = kk.split(',').map(Number);
          for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const n2 = (i + di) + ',' + (j + dj); if (cellOf.has(n2) && !seen.has(n2)) { seen.add(n2); q.push(n2); } } }
        if (ps.length < 50) continue;
        const cx = ps.reduce((a, p) => a + p[0], 0) / ps.length, cz = ps.reduce((a, p) => a + p[2], 0) / ps.length;
        const top = Math.max(...ps.map((p) => p[1])), r = Math.max(...ps.map((p) => Math.hypot(p[0] - cx, p[2] - cz)));
        out.push([cx, top, cz, r].map((x) => Math.round(x * 10) / 10));
      }
      places[name] = out;
      continue;
    }
    let parts = [v];
    if (k === 2) {
      const sx = Math.max(...v.map((p) => p[0])) - Math.min(...v.map((p) => p[0])), sz = Math.max(...v.map((p) => p[2])) - Math.min(...v.map((p) => p[2]));
      const ax = sx > sz ? 0 : 2, sorted = v.map((p) => p[ax]).sort((a, b) => a - b);
      // the widest gap along the axis parts the two
      let gap = 0, cut = sorted[0];
      for (let q = 1; q < sorted.length; q++) if (sorted[q] - sorted[q - 1] > gap) { gap = sorted[q] - sorted[q - 1]; cut = (sorted[q] + sorted[q - 1]) / 2; }
      parts = [v.filter((p) => p[ax] < cut), v.filter((p) => p[ax] >= cut)];
    }
    places[name] = parts.map((ps) => ps.reduce((a, p) => (p[1] > a[1] ? p : a), ps[0]).map((x) => Math.round(x * 10) / 10));
  }
  const b64 = (f) => { const u = new Uint8Array(f.buffer); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
  return { x0, z0, x1, z1, cell, nx, nz, level, H: b64(H), canopy: b64(new Float32Array(canopy)), crowd: b64(new Float32Array(crowd)), counts: [canopy.length / 2, crowd.length / 2], maquis, places };
})()`;

const f32 = (b) => { const u = Buffer.from(b, 'base64'); return new Float32Array(u.buffer, u.byteOffset, u.byteLength / 4); };

/** The exact Euclidean distance (cells) to the nearest marked cell (Felzenszwalb and Huttenlocher's 1-D passes). */
function edt(mark, nx, nz) {
  const INF = 1e20, f = new Float64Array(Math.max(nx, nz)), d = new Float64Array(Math.max(nx, nz));
  const v = new Int32Array(Math.max(nx, nz)), z = new Float64Array(Math.max(nx, nz) + 1);
  const g = new Float64Array(nx * nz);
  const pass = (n) => {
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s;
      while ((s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])) <= z[k]) k--;
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + f[v[k]]; }
  };
  for (let i = 0; i < nx; i++) { for (let j = 0; j < nz; j++) f[j] = mark[j * nx + i] ? 0 : INF; pass(nz); for (let j = 0; j < nz; j++) g[j * nx + i] = d[j]; }
  for (let j = 0; j < nz; j++) { for (let i = 0; i < nx; i++) f[i] = g[j * nx + i]; pass(nx); for (let i = 0; i < nx; i++) g[j * nx + i] = Math.sqrt(d[i]); }
  return g;
}

/** The share of cells marked within r cells (a box mean of a disc's worth; summed-area table). */
function share(mark, nx, nz, r) {
  const S = new Float64Array((nx + 1) * (nz + 1));
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) S[(j + 1) * (nx + 1) + i + 1] = mark[j * nx + i] + S[j * (nx + 1) + i + 1] + S[(j + 1) * (nx + 1) + i] - S[j * (nx + 1) + i];
  const out = new Float64Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = Math.max(0, i - r), b = Math.min(nx, i + r + 1), c0 = Math.max(0, j - r), d0 = Math.min(nz, j + r + 1);
    out[j * nx + i] = (S[d0 * (nx + 1) + b] - S[c0 * (nx + 1) + b] - S[d0 * (nx + 1) + a] + S[c0 * (nx + 1) + a]) / ((b - a) * (d0 - c0));
  }
  return out;
}

/** Things' places as marks on the lattice: each a disc of `rad` metres. */
function marks(pts, F, rad) {
  const { x0, z0, cell, nx, nz } = F, m = new Uint8Array(nx * nz), rc = Math.max(0, Math.round(rad / cell));
  for (let k = 0; k < pts.length; k += 2) {
    const i0 = Math.round((pts[k] - x0) / cell), j0 = Math.round((pts[k + 1] - z0) / cell);
    for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) {
      if (di * di + dj * dj > rc * rc + 0.5) continue;
      const i = i0 + di, j = j0 + dj;
      if (i >= 0 && j >= 0 && i < nx && j < nz) m[j * nx + i] = 1;
    }
  }
  return m;
}

for (const id of ids) {
  const cfg = ISLANDS[id];
  if (!cfg) { console.warn(`${id}: no field`); continue; }
  const b = await launch({ width: 1440, height: 900, dpr: 1, prefix: 'field-', args: ['--mute-audio'] });
  const { page } = b;
  await page.send('Runtime.enable');
  await page.send('Page.enable');
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('islands-explainer-seen', '1') } catch (e) {}` });
  await page.send('Page.navigate', { url: `${base}/lab/islands/?island=${id}&intro=0&sound=off` });
  const t0 = Date.now();
  while (Date.now() - t0 < 180000 && (await page.ev(`'live' in document.documentElement.dataset`)) !== true) await sleep(500);
  // (the plants near the start view grown and placed)
  await sleep(6000);
  const r = await page.ev(inPage(cfg));
  if (!r || r.__error) throw new Error(`${id}: ${JSON.stringify(r)}`);
  // the intro's flight, as flight-capture.mjs flies it (its defaults: four seconds, the felt pace, a 0.3 ramp)
  const intro = INTROS[id];
  let path = null;
  if (intro) {
    const keys = [parseLine(intro.start), parseLine(intro.end)];
    const samples = samplePath(keys, 1500);
    const ground = await page.ev(`(() => { const c = __island.handle.ctx, w = c.def.water ? c.def.water.level : -Infinity; return ${JSON.stringify(samples.map((p) => [p.eye[0], p.eye[2]]))}.map(([x, z]) => Math.max(c.heightAt(x, z), w)); })()`);
    const fl = flight(keys, samples, ground, { secs: intro.s ?? 4, fps: 60, ramp: 0.3, pace: 'height', minH: 20 });
    path = [];
    for (let k = 0; k <= 40; k++) {
      const p = fl.frames[Math.round((k / 40) * (fl.frames.length - 1))];
      path.push([...p.eye.map((v) => Math.round(v * 10) / 10), Math.round(p.heading * 10) / 10]);
    }
  }
  await b.close();

  const H = f32(r.H), { nx, nz, cell } = r, N = nx * nz;
  const step = cell / 2;
  // the water and its edge: under the level (with no water, everywhere is land, 250 steps from any)
  const wet = new Uint8Array(N), dry = new Uint8Array(N);
  for (let k = 0; k < N; k++) { const w = r.level != null && H[k] < r.level; wet[k] = w ? 1 : 0; dry[k] = w ? 0 : 1; }
  const hasWater = wet.some((v) => v);
  const toWet = hasWater ? edt(wet, nx, nz) : null, toDry = hasWater ? edt(dry, nx, nz) : null;
  // a brink: a cell whose ground stands `drop` metres over a cell within two cells' reach (`drop` 99: none)
  const brinkMark = new Uint8Array(N);
  const reachC = Math.max(1, Math.round(Math.max(8, cell * 2) / cell));
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const h = H[j * nx + i];
    let low = h;
    for (let dj = -reachC; dj <= reachC; dj++) for (let di = -reachC; di <= reachC; di++) {
      const a = i + di, c2 = j + dj;
      if (a >= 0 && c2 >= 0 && a < nx && c2 < nz) low = Math.min(low, H[c2 * nx + a]);
    }
    if (h - low >= cfg.drop && h > (r.level ?? 0) + cfg.drop * 0.5) brinkMark[j * nx + i] = 1;
  }
  const hasBrink = brinkMark.some((v) => v);
  const toBrink = hasBrink ? edt(brinkMark, nx, nz) : null;
  // (nothing grows on the water: marks there are a mesh's spare slots)
  const canM = marks(f32(r.canopy), r, cfg.mark);
  // (a cover read from the ground instead, where an island grows its plants only near the eye: the cells this high over
  // the water and no steeper)
  if (cfg.canopyFrom) {
    const { minH, maxSlope } = cfg.canopyFrom;
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i, sl = Math.hypot(H[k + 1] - H[k - 1], H[k + nx] - H[k - nx]) / (2 * cell);
      if (H[k] > (r.level ?? 0) + minH && sl < maxSlope) canM[k] = 1;
    }
  }
  for (let k = 0; k < N; k++) if (wet[k]) canM[k] = 0;
  const can = share(canM, nx, nz, Math.round(cfg.reach / cell));
  const crowdS = share(marks(f32(r.crowd), r, cfg.mark), nx, nz, Math.round(cfg.reach2 / cell));

  const ch = 4, data = new Uint8Array(N * ch);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, Math.round(v)));
  let canMean = 0, crowdMean = 0;
  for (let k = 0; k < N; k++) {
    const sd = !hasWater ? 250 * step : wet[k] ? -(toDry[k] - 0.5) * cell : (toWet[k] - 0.5) * cell;
    data[k * ch] = clamp(128 + sd / step, 1, 255);
    data[k * ch + 1] = clamp(can[k] * 255, 0, 255);
    data[k * ch + 2] = hasBrink ? clamp((toBrink[k] * cell) / step, 0, 255) : 255;
    data[k * ch + 3] = clamp(crowdS[k] * 255, 0, 255);
    canMean += can[k]; crowdMean += crowdS[k];
  }
  const header = { island: id, x0: r.x0, z0: r.z0, cell, nx, nz, ch, step, level: r.level, channels: ['shore', 'canopy', 'brink', 'crowd'], path, places: r.places, made: new Date().toISOString(), counts: { canopy: r.counts[0], crowd: r.counts[1] }, maquis: r.maquis };
  const hb = Buffer.from(JSON.stringify(header), 'utf8');
  const pad = (4 - ((4 + hb.length) % 4)) % 4;
  const len = Buffer.alloc(4); len.writeUInt32LE(hb.length + pad, 0);
  const out = join(ROOT, 'site', 'public', '_sound', `${id}-field.bin`);
  writeFileSync(out, Buffer.concat([len, hb, Buffer.alloc(pad, 0x20), Buffer.from(data.buffer)]));
  console.log(`${id}: ${nx} x ${nz} at ${cell} m, ${(4 + hb.length + pad + data.length) / 1024 | 0} KB; water ${hasWater ? (wet.reduce((a, v) => a + v, 0) / N).toFixed(2) : 'none'}, brinks ${hasBrink ? brinkMark.reduce((a, v) => a + v, 0) : 'none'}; canopy ${r.counts[0]} things (mean share ${(canMean / N).toFixed(3)}), crowd ${r.counts[1]} (${(crowdMean / N).toFixed(3)})${r.maquis ? `; maquis ${JSON.stringify(r.maquis)}` : ''}; flight ${path ? path.length : 'none'}`);
}
