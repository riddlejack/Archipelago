// Where an island's pieces pass through each other or the ground (night of November 6, 2026; Jack: "we need to develop
// a collision system to figure out when layers are meshed together or blended together visually when they shouldn't
// be", E11, and Hallstatt's houses sunk in the mountain, E6). One tool for every island, shared by the ground-and-rock
// and hallstatt-real lanes: it reads the island's meshes on the CPU in a headless Chrome (cdp.mjs, Chrome for Testing),
// lays each structure's triangles on a grid over the ground (0.5 m by default) and measures, per structure:
//
//   sunk      the share of its side faces under the ground (walls, doors and windows eaten), and how deep at worst
//   eaten     ground standing over its top faces (a terrace, a road deck, a roof, a stair with rock through it)
//   floating  the share of its outer foot above the ground with nothing of another piece under it, and the worst gap
//   overlap   two structures in the same column of space at once (a stair through a wall, a wall through a terrace)
//   coplanar  two upward faces of different structures, or one and the ground, within 2 cm over the same ground
//             (the flicker of z-fighting)
//   floor     with a structure's floor level given (`floor`): (a) the footprint share where the ground is over the
//             floor by 0.3 m, (b) the share of its volume above the floor that is under the ground, (c) the share of its
//             outer foot where the ground 0.4 m outside stands 0.6 m over the floor, and the worst rise, (d) floating
//             as above against the ground
//
// and prints the worst cases of each with a full address that opens the island at a view of that spot (`eye=`, from
// --dist metres outside, looking at it), and writes everything to <out>/collide.json.
//
//   node tools/page-checks/collide.mjs <island url> [--out <dir>] [--at <eye line>] [--radius <m>] [--top <n>]
//        [--cell <m>] [--tol <m>] [--deep <m>] [--dist <m>] [--only <regex>] [--skip <regex>] [--structures]
//        [--shots] [--list] [--probe <x>,<y>]
//
//   --at       put the eye there first and let the island run 4 s, so its detail windows (the near ground) load; the
//              report then covers --radius metres round the spot the eye looks at (default 150)
//   --list     print what the island has (each mesh: name, kind, triangles, instances) and stop
//   --probe    every piece and the ground that the ray through that point of the window (CSS px) meets, nearest first:
//              what is in the middle of the screen (`--probe 1000,600`)
//   --shots    a frame from each worst case's eye, in <out> (one Chrome, one at a time)
//   --only, --skip   regexes on a structure's name (default skip: the ground, sea, sky, weather, people and plants;
//              --skip '' keeps everything)
//   --structures     only what an island marks as a structure (below)
//   --nosplit  keep an unmarked mesh whole (by default it is split into its connected pieces, so a merged precinct's
//              walls, stairs and terraces are each a structure)
//   --self     overlaps between pieces of one mesh too (a merged building's walls meet by design: off by default)
//
// What an island can tell the tool (all optional; without them every Mesh, and every instance of an InstancedMesh, is
// a structure of its own, named by its path of object names):
//   window.__islandGround = (x, z) => y   the ground as drawn, where it is not ctx.heightAt (High places' cut)
//   object.userData.seat = { name, floor? }   on a Group: one structure of every mesh under it
//   geometry.userData.pieces = [{ id, name, start, count, floor? }]   splits one merged mesh into structures (start and
//                                         count in draw order: indices if indexed, vertices if not)
//   object.userData.collide = false       leave it out
//
// The ground is ctx.heightAt (the heightfield with the loaded detail windows), which agrees with the drawn patches to
// a few centimetres where the near window is loaded and to the patch's level of detail elsewhere: run it with --at near
// what you are checking. Not seen: the relief's centimetres, anything drawn only on the GPU (a vertex shader's sway or
// a compute-built mesh), BatchedMesh. Exit 0; 1 if the island did not come up.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, setViewport, sleep } from './cdp.mjs';

const argv = process.argv.slice(2);
const url = argv.find((a) => !a.startsWith('--') && /^https?:/.test(a));
const flag = (k, d) => { const i = argv.indexOf(`--${k}`); return i < 0 ? d : argv[i + 1]; };
const has = (k) => argv.includes(`--${k}`);
if (!url) { console.error('usage: node tools/page-checks/collide.mjs <island url> [--out dir] [--at eye] ... (see the head of this file)'); process.exit(2); }
const out = flag('out', join(process.env.TMPDIR ?? '/tmp', 'collide'));
mkdirSync(out, { recursive: true });
const opt = {
  cell: Number(flag('cell', 0.5)), tol: Number(flag('tol', 0.05)), deep: Number(flag('deep', 0.6)), dist: Number(flag('dist', 25)),
  top: Number(flag('top', 12)), radius: Number(flag('radius', 150)), only: flag('only', ''),
  skip: flag('skip', 'ground|patch|terrain|skirt|sea|water|wave|surf|foam|sky|cloud|mist|fog|haze|dust|spray|rain|snow|aurora|star|sun|grass|plant|tree|shrub|scrub|bush|leaf|leaves|frond|sage|heath|people|person|figure|rider|walker|crowd|bird|gull|elk|horse|dog|ghost|label|marker|helper'),
  structures: has('structures'), at: flag('at', ''), list: has('list'), probe: flag('probe', ''), split: !has('nosplit'), self: has('self'),
};
const W = Number(process.env.WIDTH ?? 2000), H = Number(process.env.HEIGHT ?? 1200), DPR = Number(process.env.DPR ?? 1);

// ---------------------------------------------------------------------------------------------------------------
// In the page. Plain JS, no imports: matrices as three's column-major arrays.
function scan(opt) {
  const ctx = window.__island?.handle?.ctx;
  if (!ctx) return { error: 'no __island.handle.ctx' };
  const id = window.__island.info()?.id ?? 'island';
  const G = typeof window.__islandGround === 'function' ? window.__islandGround : ctx.heightAt;
  ctx.scene.updateMatrixWorld(true);
  const onlyRe = opt.only ? new RegExp(opt.only, 'i') : null;
  const skipRe = opt.skip ? new RegExp(opt.skip, 'i') : null;
  const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible || p.userData?.collide === false) return false; return true; };
  const pathName = (o) => { const n = []; for (let p = o; p && p !== ctx.scene; p = p.parent) if (p.name) n.push(p.name); return n.reverse().join('/') || o.type; };
  const seatOf = (o) => { for (let p = o; p && p !== ctx.scene; p = p.parent) if (p.userData?.seat) return p; return null; };
  const mul = (a, b) => { const r = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; r[i * 4 + j] = s; } return r; };
  const xf = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

  // what the eye looks at, for --radius
  const cam = ctx.camera; cam.updateMatrixWorld(true);
  const ce = cam.matrixWorld.elements;
  const eyeP = [ce[12], ce[13], ce[14]], fwd = [-ce[8], -ce[9], -ce[10]];
  let focus = null;
  if (opt.at) { for (let t = 1; t < 3000; t *= 1.03) { const x = eyeP[0] + fwd[0] * t, y = eyeP[1] + fwd[1] * t, z = eyeP[2] + fwd[2] * t; if (y <= G(x, z)) { focus = [x, y, z]; break; } } if (!focus) focus = [eyeP[0] + fwd[0] * 60, eyeP[1] + fwd[1] * 60, eyeP[2] + fwd[2] * 60]; }

  // the meshes, as draws: { mesh, matrix, start, count, name, floor, key }
  const draws = [];
  const listing = [];
  ctx.scene.traverse((o) => {
    if (!(o.isMesh || o.isInstancedMesh || o.isBatchedMesh || o.isSkinnedMesh) || !o.geometry) return;
    const g = o.geometry, pos = g.attributes?.position;
    const tris = g.index ? g.index.count / 3 : (pos?.count ?? 0) / 3;
    const name = pathName(o);
    listing.push({ name, kind: o.isBatchedMesh ? 'batched' : o.isInstancedMesh ? 'instanced' : o.isSkinnedMesh ? 'skinned' : 'mesh', tris: Math.round(tris), instances: o.isInstancedMesh ? o.count : 1, cpu: !!(pos && pos.count && (pos.array?.length || pos.data?.array?.length)), shown: shown(o), seat: seatOf(o)?.userData.seat?.name ?? null, pieces: g.userData?.pieces?.length ?? 0 });
    if (!shown(o) || o.isBatchedMesh || !pos || !pos.count || !(pos.array?.length || pos.data?.array?.length)) return;
    const seat = seatOf(o);
    const mw = o.matrixWorld.elements;
    const base = (extra) => ({ mesh: o, start: 0, count: g.index ? g.index.count : pos.count, ...extra });
    if (seat) { const s = seat.userData.seat; draws.push(base({ matrix: mw, name: s.name ?? pathName(seat), floor: s.floor, key: 'seat:' + seat.uuid, marked: true })); return; }
    if (g.userData?.pieces?.length) { for (const pc of g.userData.pieces) draws.push(base({ matrix: mw, start: pc.start, count: pc.count, name: `${name}/${pc.name ?? pc.id}`, floor: pc.floor, key: `piece:${o.uuid}:${pc.id}`, marked: true })); return; }
    if (o.isInstancedMesh) {
      const im = o.instanceMatrix.array;
      for (let i = 0; i < o.count; i++) draws.push(base({ matrix: mul(mw, Array.from(im.subarray(i * 16, i * 16 + 16))), name: `${name}#${i}`, key: `inst:${o.uuid}:${i}`, marked: false }));
      return;
    }
    draws.push(base({ matrix: mw, name, key: 'mesh:' + o.uuid, marked: false }));
  });
  if (opt.list) return { id, listing };

  // the triangles of a draw, in world metres
  const triangles = function* (d) {
    const g = d.mesh.geometry, pos = g.attributes.position, idx = g.index;
    const v = (i) => xf(d.matrix, pos.getX(i), pos.getY(i), pos.getZ(i));
    const end = Math.min(d.start + d.count, idx ? idx.count : pos.count);
    for (let t = d.start; t + 2 < end; t += 3) {
      const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2;
      yield [v(a), v(b), v(c), (t - d.start) / 3];
    }
  };
  // a draw's connected pieces: triangles that share a vertex position (to a millimetre) are one piece
  const pieces = (d) => {
    const g = d.mesh.geometry, pos = g.attributes.position, idx = g.index;
    const end = Math.min(d.start + d.count, idx ? idx.count : pos.count), nT = Math.floor((end - d.start) / 3);
    const parent = new Int32Array(nT).map((_, i) => i);
    const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    const owner = new Map();
    for (let t = 0; t < nT; t++) for (let k = 0; k < 3; k++) {
      const q = d.start + t * 3 + k, vi = idx ? idx.getX(q) : q;
      const key = Math.round(pos.getX(vi) * 1000) + ',' + Math.round(pos.getY(vi) * 1000) + ',' + Math.round(pos.getZ(vi) * 1000);
      const o = owner.get(key);
      if (o === undefined) owner.set(key, t); else { const a = find(o), b = find(t); if (a !== b) parent[a] = b; }
    }
    const comp = new Int32Array(nT); for (let t = 0; t < nT; t++) comp[t] = find(t);
    return comp;
  };

  // --probe: what the ray through a window point meets
  if (opt.probe) {
    const [px, py] = opt.probe.split(',').map(Number);
    const nx = (px / innerWidth) * 2 - 1, ny = 1 - (py / innerHeight) * 2;
    const pi = cam.projectionMatrixInverse.elements;
    const vx = pi[0] * nx + pi[4] * ny + pi[8] * 0.5 + pi[12], vy = pi[1] * nx + pi[5] * ny + pi[9] * 0.5 + pi[13], vz = pi[2] * nx + pi[6] * ny + pi[10] * 0.5 + pi[14], vw = pi[3] * nx + pi[7] * ny + pi[11] * 0.5 + pi[15];
    const w = xf(ce, vx / vw, vy / vw, vz / vw);
    let dir = [w[0] - eyeP[0], w[1] - eyeP[1], w[2] - eyeP[2]]; const L = Math.hypot(...dir); dir = dir.map((x) => x / L);
    const hits = [];
    for (const d of draws) {
      const g = d.mesh.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
      const bs = g.boundingSphere, c = xf(d.matrix, bs.center.x, bs.center.y, bs.center.z);
      const sc = Math.cbrt(Math.abs(d.matrix[0] * (d.matrix[5] * d.matrix[10] - d.matrix[6] * d.matrix[9]) - d.matrix[4] * (d.matrix[1] * d.matrix[10] - d.matrix[2] * d.matrix[9]) + d.matrix[8] * (d.matrix[1] * d.matrix[6] - d.matrix[2] * d.matrix[5])));
      const oc = [c[0] - eyeP[0], c[1] - eyeP[1], c[2] - eyeP[2]], tc = oc[0] * dir[0] + oc[1] * dir[1] + oc[2] * dir[2];
      const d2 = oc[0] ** 2 + oc[1] ** 2 + oc[2] ** 2 - tc * tc;
      if (d2 > (bs.radius * sc) ** 2) continue;
      for (const [a, b, cc] of triangles(d)) {
        const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [cc[0] - a[0], cc[1] - a[1], cc[2] - a[2]];
        const p = [dir[1] * e2[2] - dir[2] * e2[1], dir[2] * e2[0] - dir[0] * e2[2], dir[0] * e2[1] - dir[1] * e2[0]];
        const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2]; if (Math.abs(det) < 1e-12) continue;
        const s = [eyeP[0] - a[0], eyeP[1] - a[1], eyeP[2] - a[2]], u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det; if (u < 0 || u > 1) continue;
        const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
        const vv = (dir[0] * q[0] + dir[1] * q[1] + dir[2] * q[2]) / det; if (vv < 0 || u + vv > 1) continue;
        const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det; if (t <= 0) continue;
        const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const nl = Math.hypot(...n);
        const m = d.mesh.material; hits.push({ t: +t.toFixed(3), name: d.name, at: [eyeP[0] + dir[0] * t, eyeP[1] + dir[1] * t, eyeP[2] + dir[2] * t].map((x) => +x.toFixed(2)), ny: +(n[1] / nl).toFixed(2), material: (Array.isArray(m) ? m[0] : m)?.name || (Array.isArray(m) ? m[0] : m)?.type, renderOrder: d.mesh.renderOrder, transparent: !!(Array.isArray(m) ? m[0] : m)?.transparent, depthWrite: (Array.isArray(m) ? m[0] : m)?.depthWrite });
      }
    }
    let groundT = null; for (let t = 0.2; t < 4000; t *= 1.01) { const x = eyeP[0] + dir[0] * t, y = eyeP[1] + dir[1] * t, z = eyeP[2] + dir[2] * t; if (y <= G(x, z)) { let lo = t / 1.01, hi = t; for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; const yy = eyeP[1] + dir[1] * m; if (yy <= G(eyeP[0] + dir[0] * m, eyeP[2] + dir[2] * m)) hi = m; else lo = m; } groundT = hi; break; } }
    hits.sort((a, b) => a.t - b.t);
    // the same triangle hit twice (double-sided duplicates) is kept: two pieces at one depth is what z-fighting is
    return { id, eye: eyeP, dir, ground: groundT == null ? null : { t: +groundT.toFixed(3), at: [eyeP[0] + dir[0] * groundT, eyeP[1] + dir[1] * groundT, eyeP[2] + dir[2] * groundT].map((x) => +x.toFixed(2)) }, hits: hits.slice(0, 30) };
  }

  // --- the structures' columns on the grid
  const C = opt.cell, inv = 1 / C;
  const structs = new Map(); // key -> { name, floor, marked, cells: Map(cellKey -> {lo, hi, top, side, sideUnder}), sideA, sideUnderA, deepest, deepAt, tris }
  const near = (x, z) => !focus || Math.hypot(x - focus[0], z - focus[2]) <= opt.radius;
  const t0 = performance.now();
  let samples = 0;
  for (const d of draws) {
    if (opt.structures && !d.marked) continue;
    if (onlyRe && !onlyRe.test(d.name)) continue;
    if (skipRe && skipRe.test(d.name)) continue;
    // a quick reach test: the draw's bounding sphere against the radius
    const g = d.mesh.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
    const bc = xf(d.matrix, g.boundingSphere.center.x, g.boundingSphere.center.y, g.boundingSphere.center.z);
    if (focus && Math.hypot(bc[0] - focus[0], bc[2] - focus[2]) > opt.radius + g.boundingSphere.radius * 3) continue;
    const comp = opt.split && !d.marked ? pieces(d) : null;
    const compNames = new Map();
    const structOf = (t) => {
      const key = comp ? d.key + ':' + comp[t] : d.key;
      let S = structs.get(key);
      if (!S) {
        if (comp && !compNames.has(comp[t])) compNames.set(comp[t], compNames.size + 1);
        S = { name: comp ? `${d.name}·${compNames.get(comp[t])}` : d.name, draw: d.key, floor: d.floor, marked: d.marked, cells: new Map(), sideA: 0, sideUnderA: 0, deepest: 0, deepAt: null, tris: 0 };
        structs.set(key, S);
      }
      return S;
    };
    for (const [a, b, c, ti] of triangles(d)) {
      const S = structOf(ti);
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const area2 = Math.hypot(...n); if (area2 < 1e-9) continue;
      const ny = n[1] / area2, area = area2 / 2;
      if (!near((a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3)) continue;
      S.tris++;
      const edge = Math.max(Math.hypot(...e1), Math.hypot(...e2), Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]));
      const k = Math.max(1, Math.min(400, Math.ceil(edge / (C * 0.7))));
      const nS = ((k + 1) * (k + 2)) / 2, dA = area / nS;
      for (let i = 0; i <= k; i++) for (let j = 0; i + j <= k; j++) {
        const u = i / k, v = j / k;
        const x = a[0] + e1[0] * u + e2[0] * v, y = a[1] + e1[1] * u + e2[1] * v, z = a[2] + e1[2] * u + e2[2] * v;
        const ck = Math.floor(x * inv) + ',' + Math.floor(z * inv);
        let cell = S.cells.get(ck);
        if (!cell) { cell = { lo: Infinity, hi: -Infinity, top: -Infinity, topN: 0 }; S.cells.set(ck, cell); }
        if (y < cell.lo) cell.lo = y; if (y > cell.hi) cell.hi = y;
        if (ny > 0.6 && y > cell.top) { cell.top = y; cell.topN++; }
        if (Math.abs(ny) < 0.5) {
          const gy = G(x, z);
          S.sideA += dA;
          if (y < gy - opt.tol) { S.sideUnderA += dA; if (gy - y > S.deepest) { S.deepest = gy - y; S.deepAt = [x, gy, z]; } }
        }
        samples++;
      }
    }
  }
  for (const [k, S] of structs) if (S.tris === 0) structs.delete(k);
  const tLay = performance.now() - t0;

  // the ground under each cell, and the global index for overlaps
  const index = new Map(); // cellKey -> [struct key]
  for (const [key, S] of structs) {
    let sx = 0, sz = 0, n = 0;
    for (const [ck, cell] of S.cells) {
      const [i, j] = ck.split(',').map(Number);
      cell.x = (i + 0.5) * C; cell.z = (j + 0.5) * C; cell.g = G(cell.x, cell.z);
      sx += cell.x; sz += cell.z; n++;
      let l = index.get(ck); if (!l) index.set(ck, (l = [])); l.push(key);
    }
    S.cx = sx / n; S.cz = sz / n; S.n = n;
    const los = [...S.cells.values()].map((c) => c.lo).sort((a, b) => a - b);
    S.base = los[Math.floor(los.length * 0.1)];
    S.top = Math.max(...[...S.cells.values()].map((c) => c.hi));
  }
  const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const rows = [];
  for (const [key, S] of structs) {
    const r = { key, name: S.name, cells: S.n, area: +(S.n * C * C).toFixed(1), at: [S.cx, null, S.cz], size: 0 };
    let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
    // eaten: ground over a top face
    let eatenN = 0, eatenMax = 0, eatenAt = null, topN = 0, buriedN = 0;
    // floating: outer foot over the ground, nothing under it
    let perim = 0, floatN = 0, floatMax = 0, floatAt = null;
    // floor measures
    const F = S.floor;
    let aN = 0, volUnder = 0, volAll = 0, cN = 0, cMax = 0, cAt = null;
    for (const [ck, cell] of S.cells) {
      minx = Math.min(minx, cell.x); maxx = Math.max(maxx, cell.x); minz = Math.min(minz, cell.z); maxz = Math.max(maxz, cell.z);
      const [i, j] = ck.split(',').map(Number);
      if (cell.topN) { topN++; const e = cell.g - cell.top; if (e > opt.tol && cell.g < S.top + 0.5) { eatenN++; if (e > eatenMax) { eatenMax = e; eatenAt = [cell.x, cell.g, cell.z]; } } }
      if (cell.g > cell.hi + opt.tol) buriedN++;
      const outer = nb.some(([di, dj]) => !S.cells.has(`${i + di},${j + dj}`));
      if (outer) {
        perim++;
        const gap = cell.lo - cell.g;
        if (gap > opt.tol) {
          // held up by another structure in this column?
          const held = (index.get(ck) ?? []).some((k2) => { if (k2 === key) return false; const o = structs.get(k2).cells.get(ck); return o && o.hi >= cell.lo - 0.15 && o.lo < cell.lo; });
          if (!held) { floatN++; if (gap > floatMax) { floatMax = gap; floatAt = [cell.x, cell.lo, cell.z]; } }
        }
        if (F != null) {
          const dx = cell.x - S.cx, dz = cell.z - S.cz, dl = Math.hypot(dx, dz) || 1;
          const go = G(cell.x + (dx / dl) * 0.4, cell.z + (dz / dl) * 0.4);
          if (go > F + 0.6) { cN++; if (go - F > cMax) { cMax = go - F; cAt = [cell.x, go, cell.z]; } }
        }
      }
      if (F != null) {
        if (cell.g > F + 0.3) aN++;
        const top = cell.hi; if (top > F) { volAll += top - F; volUnder += Math.max(0, Math.min(cell.g, top) - F); }
      }
    }
    r.size = +Math.max(maxx - minx, maxz - minz, S.top - S.base).toFixed(1);
    // (floating is a measure of what stands on the ground: a lantern on its tower is held by the tower)
    const gs = [...S.cells.values()].map((c) => c.g).sort((a, b) => a - b), gMid = gs[Math.floor(gs.length / 2)];
    if (S.base - gMid > 1.5) { floatN = 0; floatMax = 0; floatAt = null; }
    r.at[1] = S.base;
    r.sunk = { share: S.sideA ? +(S.sideUnderA / S.sideA).toFixed(3) : 0, deepest: +S.deepest.toFixed(2), at: S.deepAt, sideArea: +S.sideA.toFixed(1) };
    r.eaten = { share: topN ? +(eatenN / topN).toFixed(3) : 0, area: +(eatenN * C * C).toFixed(1), max: +eatenMax.toFixed(2), at: eatenAt };
    r.buried = { share: +(buriedN / S.n).toFixed(3) };
    r.floating = { share: perim ? +(floatN / perim).toFixed(3) : 0, max: +floatMax.toFixed(2), at: floatAt };
    if (F != null) r.floor = { floor: F, a: +(aN / S.n).toFixed(3), b: volAll ? +(volUnder / volAll).toFixed(3) : 0, c: perim ? +(cN / perim).toFixed(3) : 0, cMax: +cMax.toFixed(2), cAt };
    rows.push(r);
  }
  // overlaps and coplanar faces between structures, and coplanar with the ground
  const pairs = new Map();
  const groundFlat = new Map();
  for (const [ck, keys] of index) {
    for (const k of keys) {
      const c = structs.get(k).cells.get(ck);
      if (c.topN && Math.abs(c.top - c.g) < 0.02) { const e = groundFlat.get(k) ?? { n: 0, at: null }; e.n++; e.at = e.at ?? [c.x, c.top, c.z]; groundFlat.set(k, e); }
    }
    if (keys.length < 2) continue;
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
      if (!opt.self && structs.get(keys[i]).draw === structs.get(keys[j]).draw) continue;
      const A = structs.get(keys[i]).cells.get(ck), B = structs.get(keys[j]).cells.get(ck);
      const ov = Math.min(A.hi, B.hi) - Math.max(A.lo, B.lo);
      const cop = A.topN && B.topN && Math.abs(A.top - B.top) < 0.02;
      if (ov <= opt.tol && !cop) continue;
      const pk = keys[i] < keys[j] ? keys[i] + '|' + keys[j] : keys[j] + '|' + keys[i];
      let p = pairs.get(pk);
      if (!p) pairs.set(pk, (p = { a: structs.get(keys[i]).name, b: structs.get(keys[j]).name, n: 0, vol: 0, cop: 0, at: null, copAt: null, maxOv: 0 }));
      if (ov > opt.tol) { p.n++; p.vol += ov * C * C; if (ov > p.maxOv) { p.maxOv = ov; p.at = [A.x, (Math.max(A.lo, B.lo) + Math.min(A.hi, B.hi)) / 2, A.z]; } }
      if (cop) { p.cop++; p.copAt = p.copAt ?? [A.x, A.top, A.z]; }
    }
  }
  // an eye at dist metres out from the structure's middle through the spot, a little above, looking at it
  const eye = (at, S, dist) => {
    let dx = at[0] - (S?.cx ?? at[0] - 1), dz = at[2] - (S?.cz ?? at[2]);
    const l = Math.hypot(dx, dz); if (l < 0.5) { dx = 1; dz = 0; } else { dx /= l; dz /= l; }
    const D = Math.max(6, Math.min(dist, Math.max(8, (S?.size ?? 10) * 1.5 + 6)));
    const E = [at[0] + dx * D, at[1] + D * 0.45, at[2] + dz * D];
    E[1] = Math.max(E[1], G(E[0], E[2]) + 1.8);
    const v = [at[0] - E[0], at[1] - E[1], at[2] - E[2]], vl = Math.hypot(...v);
    const h = (Math.atan2(-v[0], -v[2]) * 180) / Math.PI, p = (Math.asin(v[1] / vl) * 180) / Math.PI;
    return `${id}_${E[0].toFixed(2)},${E[1].toFixed(2)},${E[2].toFixed(2)}_h${h.toFixed(1)}_p${p.toFixed(1)}_f30`;
  };
  const S_of = (r) => ({ cx: r.at[0], cz: r.at[2], size: r.size });
  const pick = (list, score, at, n = opt.top) => list.filter((r) => score(r) > 0 && at(r)).sort((a, b) => score(b) - score(a)).slice(0, n);
  const worst = {
    sunk: pick(rows, (r) => (r.sunk.deepest > opt.deep ? r.sunk.share * Math.sqrt(r.sunk.sideArea) : 0), (r) => r.sunk.at).map((r) => ({ name: r.name, share: r.sunk.share, deepest: r.sunk.deepest, sideArea: r.sunk.sideArea, eye: eye(r.sunk.at, S_of(r), opt.dist) })),
    eaten: pick(rows, (r) => r.eaten.area * Math.min(r.eaten.max, 2), (r) => r.eaten.at).map((r) => ({ name: r.name, area: r.eaten.area, share: r.eaten.share, max: r.eaten.max, eye: eye(r.eaten.at, S_of(r), opt.dist) })),
    floating: pick(rows, (r) => (r.floating.max > 0.1 ? r.floating.share * r.floating.max : 0), (r) => r.floating.at).map((r) => ({ name: r.name, share: r.floating.share, max: r.floating.max, eye: eye(r.floating.at, S_of(r), opt.dist) })),
    overlap: [...pairs.values()].filter((p) => p.vol > 0.05).sort((a, b) => b.vol - a.vol).slice(0, opt.top).map((p) => ({ a: p.a, b: p.b, vol: +p.vol.toFixed(2), area: +(p.n * C * C).toFixed(1), maxOv: +p.maxOv.toFixed(2), eye: eye(p.at, null, opt.dist) })),
    coplanar: [...pairs.values()].filter((p) => p.cop * C * C >= 0.5).sort((a, b) => b.cop - a.cop).slice(0, opt.top).map((p) => ({ a: p.a, b: p.b, area: +(p.cop * C * C).toFixed(1), eye: eye(p.copAt, null, opt.dist) })),
    coplanarGround: [...groundFlat.entries()].filter(([, e]) => e.n * C * C >= 0.5).sort((a, b) => b[1].n - a[1].n).slice(0, opt.top).map(([k, e]) => ({ name: structs.get(k).name, area: +(e.n * C * C).toFixed(1), eye: eye(e.at, null, opt.dist) })),
  };
  if (rows.some((r) => r.floor)) {
    worst.floorA = pick(rows, (r) => r.floor?.a ?? 0, (r) => r.floor).map((r) => ({ name: r.name, a: r.floor.a, b: r.floor.b, eye: eye(r.sunk.at ?? [r.at[0], r.floor.floor, r.at[2]], S_of(r), opt.dist) }));
    worst.floorB = pick(rows, (r) => r.floor?.b ?? 0, (r) => r.floor).map((r) => ({ name: r.name, b: r.floor.b, a: r.floor.a, eye: eye(r.sunk.at ?? [r.at[0], r.floor.floor, r.at[2]], S_of(r), opt.dist) }));
    worst.floorC = pick(rows, (r) => (r.floor ? r.floor.c * r.floor.cMax : 0), (r) => r.floor?.cAt).map((r) => ({ name: r.name, c: r.floor.c, cMax: r.floor.cMax, eye: eye(r.floor.cAt, S_of(r), opt.dist) }));
  }
  return { id, focus, radius: focus ? opt.radius : null, structures: rows.length, samples, ms: Math.round(performance.now() - t0), layMs: Math.round(tLay), worst, rows };
}

// ---------------------------------------------------------------------------------------------------------------
const chrome = await launch({ width: W, height: H, dpr: DPR, prefix: 'collide-' });
const { page } = chrome;
const errors = [];
page.on((d) => { if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? 'page error'); });
await page.send('Page.enable');
await page.send('Runtime.enable');
await setViewport(page, W, H, DPR);
const startUrl = opt.at ? url.replace(/([?&])eye=[^&]*/, '$1').replace(/[?&]$/, '') + (url.includes('?') ? '&' : '?') + 'eye=' + opt.at : url;
await page.send('Page.navigate', { url: startUrl });
const finish = async (code) => { if (errors.length) console.log('page errors:', [...new Set(errors)].slice(0, 6).join(' | ')); await chrome.close(); process.exit(code); };
let up = false;
for (let i = 0; i < 300 && !up; i++) { up = (await page.ev('typeof window.__island === "object" && !!window.__island?.handle')) === true; if (!up) await sleep(100); }
const ready = up && (await page.ev('Promise.race([__island.ready.then(() => "ready", (e) => "failed: " + (e?.message || e)), new Promise((r) => setTimeout(() => r("not ready after 40 s"), 40000))])'));
if (ready !== 'ready') { console.error('island did not come up:', ready); await finish(1); }
// let the near ground (the detail windows) and the island's late pieces land where the eye is
await sleep(opt.at ? 4000 : 2500);
await page.ev('__island.pause()');
const base = url.replace(/([?&])eye=[^&]*/, '$1').replace(/[?&]$/, '');
const link = (e) => `${base}${base.includes('?') ? '&' : '?'}eye=${e}`;
const res = await page.ev(`(${scan.toString()})(${JSON.stringify(opt)})`);
if (!res || res.error) { console.error('scan failed:', res?.error ?? res); await finish(1); }
writeFileSync(join(out, opt.list ? 'list.json' : opt.probe ? 'probe.json' : 'collide.json'), JSON.stringify(res, null, 1));
if (opt.list) {
  const l = res.listing.sort((a, b) => b.tris * b.instances - a.tris * a.instances);
  for (const m of l) console.log(`${m.shown ? ' ' : 'h'} ${m.kind.padEnd(9)} ${String(m.tris).padStart(8)} tris x${String(m.instances).padEnd(6)} ${m.cpu ? '' : '(gpu only) '}${m.seat ? `[seat ${m.seat}] ` : ''}${m.pieces ? `[${m.pieces} pieces] ` : ''}${m.name}`);
  await finish(0);
}
if (opt.probe) {
  console.log(`probe ${opt.probe} from eye ${res.eye.map((x) => x.toFixed(1))}: ground at ${res.ground ? `${res.ground.t} m ${res.ground.at}` : 'none'}`);
  for (const h of res.hits) console.log(`  ${String(h.t).padStart(8)} m  ny ${String(h.ny).padStart(5)}  ${h.name}  [${h.material}${h.transparent ? ', transparent' : ''}${h.depthWrite === false ? ', no depth write' : ''}${h.renderOrder ? `, order ${h.renderOrder}` : ''}]  at ${h.at}`);
  await finish(0);
}
console.log(`${res.id}: ${res.structures} structures${res.focus ? ` within ${res.radius} m of ${res.focus.map((x) => x.toFixed(1))}` : ''}, ${res.samples} samples, ${res.ms} ms`);
const show = (title, list, fmt) => {
  console.log(`\n${title} (${list.length})`);
  for (const r of list) console.log(`  ${fmt(r)}\n    ${link(r.eye)}`);
};
const w = res.worst;
show('sunk: side faces under the ground (share of side area, deepest)', w.sunk, (r) => `${(r.share * 100).toFixed(0)}% of ${r.sideArea} m², ${r.deepest} m deep  ${r.name}`);
show('eaten: ground over a top face (area, highest)', w.eaten, (r) => `${r.area} m² (${(r.share * 100).toFixed(0)}% of its tops), ${r.max} m over  ${r.name}`);
show('floating: outer foot over the ground, unheld (share of perimeter, widest gap)', w.floating, (r) => `${(r.share * 100).toFixed(0)}%, ${r.max} m  ${r.name}`);
show('overlap: two structures in one column (volume, area, deepest)', w.overlap, (r) => `${r.vol} m³ over ${r.area} m², ${r.maxOv} m  ${r.a}  ×  ${r.b}`);
show('coplanar: two upward faces within 2 cm (z-fighting)', w.coplanar, (r) => `${r.area} m²  ${r.a}  ×  ${r.b}`);
show('coplanar with the ground (within 2 cm)', w.coplanarGround, (r) => `${r.area} m²  ${r.name}`);
if (w.floorA) {
  show('floor (a): footprint share with the ground 0.3 m over the floor', w.floorA, (r) => `${(r.a * 100).toFixed(0)}% (volume under ${(r.b * 100).toFixed(0)}%)  ${r.name}`);
  show('floor (b): volume share above the floor under the ground', w.floorB, (r) => `${(r.b * 100).toFixed(0)}%  ${r.name}`);
  show('floor (c): outer foot share with the ground 0.4 m out 0.6 m over the floor (worst rise)', w.floorC, (r) => `${(r.c * 100).toFixed(0)}%, ${r.cMax} m  ${r.name}`);
}
if (has('shots')) {
  const all = Object.entries(w).flatMap(([k, l]) => l.map((r, i) => ({ k, i, eye: r.eye })));
  for (const s of all) {
    await page.ev(`__island.setPose(${JSON.stringify(s.eye)})`);
    await page.ev('__island.resume()'); await sleep(1500); await page.ev('__island.pause()');
    await page.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
    const r = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
    if (r.data) writeFileSync(join(out, `${s.k}-${String(s.i + 1).padStart(2, '0')}.jpg`), Buffer.from(r.data, 'base64'));
  }
  console.log(`\nframes in ${out}`);
}
console.log(`\nall rows: ${join(out, 'collide.json')}`);
await finish(0);
