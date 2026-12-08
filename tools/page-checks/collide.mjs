// Where an island's pieces pass through each other or the ground (night of November 6, 2026; Jack: "we need to develop
// a collision system to figure out when layers are meshed together or blended together visually when they shouldn't
// be", E11, and Hallstatt's houses sunk in the mountain, E6). One tool for every island, shared by the ground-and-rock
// and hallstatt-real lanes: it reads the island's meshes on the CPU in a headless Chrome (cdp.mjs, Chrome for Testing),
// lays each structure's triangles on a grid over the ground (0.5 m by default) and measures, per structure:
//
//   sunk      side faces the ground line crosses where the face stands more than 1.5 m over it (a door, a facade,
//             not the back of a retaining wall buried to its parapet), with no other piece's floor lying on the ground
//             within a cell (a terrace's deck covers a wall's foot), measured past the shallowest burial along the
//             structure's foot (a skirt its builder gave every wall); ranked by that area past --deep times the depth
//   eaten     ground standing over its top faces (a terrace, a road deck, a roof, a stair with rock through it)
//   floating  the outer foot above the ground with nothing of another piece under it (not an eave, an arch's or a
//             portico's opening: a cell 2 m over the structure's base or with itself lower next door); ranked by the
//             gap's area (metres of foot times the gap)
//   overlap   two structures in the same column of space at once (a car into a wall); one builder's pieces (one
//             named group, or one dotted prefix: dress.frame, dress.screen) only past --deepself (1 m) and listed
//             apart, since its walls meet its terraces by design; a piece 60% or more within the other ("set in": a dais
//             on steps, a screen in its frame) is ranked after the rest
//   coplanar  two upward triangles of different meshes whose plans overlap (by area: a deck meeting a wall's top along
//             an edge is no fight), normals within 6 degrees, planes closer than the depth buffer parts them (2 mm
//             with the reversed float depth the islands use; --coptol), and neither material polygonOffset (a decal)
//   coplanar with the ground: an upward face within --groundtol (6 mm) of ctx.heightAt (rough: the drawn ground can
//             differ by centimetres)
//   floor     with a structure's floor level given (`floor`): (a) the footprint share where the ground is over the
//             floor by 0.3 m, (b) the share of its volume above the floor that is under the ground, (c) the share of its
//             outer foot where the ground 0.4 m outside stands 0.6 m over the floor, and the worst rise, (d) floating
//             as above against the ground
//
// Spots near the eye given with --at (or --here) rank first (weight 1 / (1 + distance / 80 m)). Each worst case is
// printed with a full address that opens the island at a view of it (`eye=`) whose line of sight is clear (version
// two, November 7): from the spot, 8 headings (from the side the face looks to, else the side the --at eye came from)
// x 3 heights (20, 40, 60 degrees above; 20, 5, 40 for a gap under a foot) x 3 distances, the first eye whose segment
// to the spot meets no structure's triangle (bar the case's own pieces in its last metre or so, and anything within
// 0.3 m of the spot), stays 12 cm over the ground (sampled every 0.5 m), stands 1.2 m over the ground and has no face
// within 0.4 m (the near plane). Where a structure's worst spot has no clear eye (inside a building) its next worst
// spots (up to 6, 3 m apart) are tried; "no clear eye" says what blocked version one's. Trees and plants do not
// block (they are mostly GPU-placed). Everything goes to <out>/collide.json.
//
//   node tools/page-checks/collide.mjs <island url> [--out <dir>] [--at <eye line> | --here] [--radius <m>] [--top <n>]
//        [--cell <m>] [--tol <m>] [--deep <m>] [--deepself <m>] [--dist <m>] [--coptol <m>] [--groundtol <m>]
//        [--only <regex>] [--skip <regex>] [--structures] [--self] [--shots [--shots-top <n>]] [--list] [--frame]
//        [--probe <x>,<y>[;<x>,<y>...]] [--profile x0,z0,x1,z1[,step]]
//
//   --at       put the eye there first and let the island run 4 s, so its detail windows (the near ground) load; the
//              report then covers --radius metres round the spot the eye looks at (default 150)
//   --here     the same round what the island's opening view looks at (no eye given)
//   --list     print what the island has (each mesh: name, kind, triangles, instances) and stop
//   --probe    every piece and the ground that the ray through that point of the window (CSS px) meets, nearest first,
//              with each piece's bounds: what is in the middle of the screen (`--probe 1000,600`; several with ;)
//   --profile  the ground (ctx.heightAt, or __islandGround) along a line, every step metres
//   --frame    the frame the eye sees, as <out>/frame.jpg
//   --shots    a frame from the first --shots-top (6) cases of each measure, from their eyes, in <out>
//   --only, --skip   regexes on a structure's name (default skip: the ground, sea, sky, weather, people, plants and
//              shadow catchers; --skip '' keeps everything)
//   --structures     only what an island marks as a structure (below)
//   --nosplit  keep an unmarked mesh whole (by default it is split into its connected pieces, so a merged precinct's
//              walls, stairs and terraces are each a structure)
//   --self     overlaps between one builder's pieces with the rest, at --tol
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
  skip: flag('skip', 'ground|patch|terrain|skirt|sea|water|wave|surf|foam|sky|cloud|mist|fog|haze|dust|spray|rain|snow|aurora|star|sun|grass|plant|tree|shrub|scrub|bush|leaf|leaves|frond|sage|heath|people|person|figure|rider|walker|crowd|bird|gull|elk|horse|dog|ghost|label|marker|helper|shadow'),
  structures: has('structures'), at: flag('at', ''), list: has('list'), probe: flag('probe', ''), split: !has('nosplit'), self: has('self'),
  deepSelf: Number(flag('deepself', 1.0)), coptol: flag('coptol', ''), groundtol: Number(flag('groundtol', 0.006)),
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
      let comp = null;
      for (const [a, b, cc, ti] of triangles(d)) {
        const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [cc[0] - a[0], cc[1] - a[1], cc[2] - a[2]];
        const p = [dir[1] * e2[2] - dir[2] * e2[1], dir[2] * e2[0] - dir[0] * e2[2], dir[0] * e2[1] - dir[1] * e2[0]];
        const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2]; if (Math.abs(det) < 1e-12) continue;
        const s = [eyeP[0] - a[0], eyeP[1] - a[1], eyeP[2] - a[2]], u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det; if (u < 0 || u > 1) continue;
        const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
        const vv = (dir[0] * q[0] + dir[1] * q[1] + dir[2] * q[2]) / det; if (vv < 0 || u + vv > 1) continue;
        const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det; if (t <= 0) continue;
        const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const nl = Math.hypot(...n);
        // the connected piece the triangle belongs to, and its bounds (what a stair's foot or a wall's top is)
        if (!comp && opt.split && !d.marked) comp = pieces(d);
        let box = null;
        if (comp) { const c0 = comp[ti]; box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const [qa, qb, qc, qi] of triangles(d)) if (comp[qi] === c0) for (const v of [qa, qb, qc]) for (let k = 0; k < 3; k++) { box[k] = Math.min(box[k], v[k]); box[k + 3] = Math.max(box[k + 3], v[k]); } box = box.map((x) => +x.toFixed(2)); }
        const m = d.mesh.material; hits.push({ t: +t.toFixed(3), name: d.name, box, at: [eyeP[0] + dir[0] * t, eyeP[1] + dir[1] * t, eyeP[2] + dir[2] * t].map((x) => +x.toFixed(2)), ny: +(n[1] / nl).toFixed(2), material: (Array.isArray(m) ? m[0] : m)?.name || (Array.isArray(m) ? m[0] : m)?.type, renderOrder: d.mesh.renderOrder, transparent: !!(Array.isArray(m) ? m[0] : m)?.transparent, depthWrite: (Array.isArray(m) ? m[0] : m)?.depthWrite });
      }
    }
    let groundT = null; for (let t = 0.2; t < 4000; t *= 1.01) { const x = eyeP[0] + dir[0] * t, y = eyeP[1] + dir[1] * t, z = eyeP[2] + dir[2] * t; if (y <= G(x, z)) { let lo = t / 1.01, hi = t; for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; const yy = eyeP[1] + dir[1] * m; if (yy <= G(eyeP[0] + dir[0] * m, eyeP[2] + dir[2] * m)) hi = m; else lo = m; } groundT = hi; break; } }
    hits.sort((a, b) => a.t - b.t);
    // the same triangle hit twice (double-sided duplicates) is kept: two pieces at one depth is what z-fighting is
    return { id, eye: eyeP, dir, ground: groundT == null ? null : { t: +groundT.toFixed(3), at: [eyeP[0] + dir[0] * groundT, eyeP[1] + dir[1] * groundT, eyeP[2] + dir[2] * groundT].map((x) => +x.toFixed(2)) }, hits: hits.slice(0, 30) };
  }

  // --- the structures' columns on the grid
  const C = opt.cell, inv = 1 / C;
  const structs = new Map(); // key -> { idx, name, family, floor, marked, cells: Map(cellKey -> cell), sideA, tris }
  const structList = [];     // idx -> struct
  const near = (x, z) => !focus || Math.hypot(x - focus[0], z - focus[2]) <= opt.radius;
  // what can stand between an eye and a spot: every structure's triangles out to where an eye can be
  const reach = opt.dist * 2 + 12;
  const nearB = (x, z) => !focus || Math.hypot(x - focus[0], z - focus[2]) <= opt.radius + reach;
  let BV = new Float32Array(1 << 21), BI = new Int32Array(1 << 18), nB = 0;
  const pushB = (a, b, c, si) => {
    if ((nB + 1) * 9 > BV.length) { const n = new Float32Array(BV.length * 2); n.set(BV); BV = n; }
    if (nB + 1 > BI.length) { const n = new Int32Array(BI.length * 2); n.set(BI); BI = n; }
    BV.set(a, nB * 9); BV.set(b, nB * 9 + 3); BV.set(c, nB * 9 + 6); BI[nB++] = si;
  };
  // upward faces, for coplanar pairs: triangle index into BV, and its unit normal
  const tops = [];
  // one builder's pieces: the meshes under one named group below the top (world/Far de Formentor/…), or named with
  // one dotted prefix (world/dress.frame, world/dress.screen)
  const familyOf = (name, key) => { const parts = name.split('/'); if (parts.length >= 3) return parts.slice(0, -1).join('/'); const last = parts[parts.length - 1]; return last.includes('.') ? [...parts.slice(0, -1), last.split('.')[0]].join('/') : key; };
  const t0 = performance.now();
  let samples = 0;
  for (const d of draws) {
    if (opt.structures && !d.marked) continue;
    if (onlyRe && !onlyRe.test(d.name)) continue;
    if (skipRe && skipRe.test(d.name)) continue;
    // a quick reach test: the draw's bounding sphere against the radius (and the eyes' reach)
    const g = d.mesh.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
    const bc = xf(d.matrix, g.boundingSphere.center.x, g.boundingSphere.center.y, g.boundingSphere.center.z);
    if (focus && Math.hypot(bc[0] - focus[0], bc[2] - focus[2]) > opt.radius + reach + g.boundingSphere.radius * 3) continue;
    const comp = opt.split && !d.marked ? pieces(d) : null;
    const compNames = new Map();
    const fam = familyOf(d.name, d.key);
    const m0 = Array.isArray(d.mesh.material) ? d.mesh.material[0] : d.mesh.material;
    const decal = !!(m0?.polygonOffset);
    const structOf = (t) => {
      const key = comp ? d.key + ':' + comp[t] : d.key;
      let S = structs.get(key);
      if (!S) {
        if (comp && !compNames.has(comp[t])) compNames.set(comp[t], compNames.size + 1);
        S = { idx: structList.length, key, name: comp ? `${d.name}·${compNames.get(comp[t])}` : d.name, draw: d.key, family: fam, decal, floor: d.floor, marked: d.marked, cells: new Map(), sideA: 0, tris: 0 };
        structs.set(key, S); structList.push(S);
      }
      return S;
    };
    for (const [a, b, c, ti] of triangles(d)) {
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const area2 = Math.hypot(...n); if (area2 < 1e-9) continue;
      const ny = n[1] / area2, area = area2 / 2;
      const mx = (a[0] + b[0] + c[0]) / 3, mz = (a[2] + b[2] + c[2]) / 3;
      // (a triangle bigger than the reach still counts: its corners are tested too)
      if (!nearB(mx, mz) && !nearB(a[0], a[2]) && !nearB(b[0], b[2]) && !nearB(c[0], c[2])) continue;
      const S = structOf(ti);
      pushB(a, b, c, S.idx);
      if (!near(mx, mz)) continue;
      if (ny > 0.6) tops.push({ t: nB - 1, s: S.idx, n: [n[0] / area2, ny, n[2] / area2] });
      S.tris++;
      const edge = Math.max(Math.hypot(...e1), Math.hypot(...e2), Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]));
      const k = Math.max(1, Math.min(400, Math.ceil(edge / (C * 0.7))));
      const nS = ((k + 1) * (k + 2)) / 2, dA = area / nS;
      const side = Math.abs(ny) < 0.5;
      const hl = side ? Math.hypot(n[0], n[2]) || 1 : 1;
      for (let i = 0; i <= k; i++) for (let j = 0; i + j <= k; j++) {
        const u = i / k, v = j / k;
        const x = a[0] + e1[0] * u + e2[0] * v, y = a[1] + e1[1] * u + e2[1] * v, z = a[2] + e1[2] * u + e2[2] * v;
        const ck = Math.floor(x * inv) + ',' + Math.floor(z * inv);
        let cell = S.cells.get(ck);
        if (!cell) { cell = { lo: Infinity, hi: -Infinity, top: -Infinity, topN: 0, uA: 0, dA: 0, gu: -Infinity, dMax: 0, dAt: null, dN: null }; S.cells.set(ck, cell); }
        if (y < cell.lo) cell.lo = y; if (y > cell.hi) cell.hi = y;
        if (ny > 0.6 && y > cell.top) { cell.top = y; cell.topN++; }
        if (side) {
          const gy = G(x, z);
          S.sideA += dA;
          if (y < gy - opt.tol) {
            cell.uA += dA; if (gy > cell.gu) cell.gu = gy;
            if (gy - y > opt.deep) cell.dA += dA;
            if (gy - y > cell.dMax) { cell.dMax = gy - y; cell.dAt = [x, gy, z]; cell.dN = [n[0] / hl, 0, n[2] / hl]; }
          }
        }
        samples++;
      }
    }
  }
  for (const [k, S] of structs) if (S.tris === 0) structs.delete(k);
  const tLay = performance.now() - t0;

  // the blockers' grid (2 m, each triangle in every cell its box, padded half a metre, touches)
  const BC = 2, BG = new Map();
  for (let t = 0; t < nB; t++) {
    const o = t * 9;
    const x0 = Math.min(BV[o], BV[o + 3], BV[o + 6]) - 0.5, x1 = Math.max(BV[o], BV[o + 3], BV[o + 6]) + 0.5;
    const z0 = Math.min(BV[o + 2], BV[o + 5], BV[o + 8]) - 0.5, z1 = Math.max(BV[o + 2], BV[o + 5], BV[o + 8]) + 0.5;
    const i0 = Math.floor(x0 / BC), i1 = Math.floor(x1 / BC), j0 = Math.floor(z0 / BC), j1 = Math.floor(z1 / BC);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 40000) continue; // (a sheet over the whole island: the sea's floor, say)
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = i * 100003 + j; let l = BG.get(k); if (!l) BG.set(k, (l = [])); l.push(t); }
  }
  const stamp = new Int32Array(nB); let stampN = 0;
  /** The first blocker on the segment E->T (metres along it), or null. Hits on `own` structures within ownGap of T,
   *  and on anything within 5 cm of either end, do not count. */
  const firstHit = (E, T, own, ownGap) => {
    const D = [T[0] - E[0], T[1] - E[1], T[2] - E[2]], L = Math.hypot(...D); if (L < 1e-6) return null;
    const dir = D.map((x) => x / L);
    stampN++;
    let best = null;
    for (let s = 0; s <= L + 0.5; s += 0.5) {
      const ss = Math.min(s, L);
      const k = Math.floor((E[0] + dir[0] * ss) / BC) * 100003 + Math.floor((E[2] + dir[2] * ss) / BC);
      const l = BG.get(k); if (!l) continue;
      for (const t of l) {
        if (stamp[t] === stampN) continue; stamp[t] = stampN;
        const o = t * 9;
        const e1x = BV[o + 3] - BV[o], e1y = BV[o + 4] - BV[o + 1], e1z = BV[o + 5] - BV[o + 2];
        const e2x = BV[o + 6] - BV[o], e2y = BV[o + 7] - BV[o + 1], e2z = BV[o + 8] - BV[o + 2];
        const px = dir[1] * e2z - dir[2] * e2y, py = dir[2] * e2x - dir[0] * e2z, pz = dir[0] * e2y - dir[1] * e2x;
        const det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-12) continue;
        const sx = E[0] - BV[o], sy = E[1] - BV[o + 1], sz = E[2] - BV[o + 2];
        const u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const v = (dir[0] * qx + dir[1] * qy + dir[2] * qz) / det; if (v < 0 || u + v > 1) continue;
        const th = (e2x * qx + e2y * qy + e2z * qz) / det;
        if (th < 0.05 || th > L - 0.3) continue;      // (what touches the spot itself, a coping on a wall's top, is the spot)
        if (own && own.has(BI[t]) && th > L - ownGap) continue;
        if (!best || th < best.t) best = { t: th, s: BI[t] };
      }
      if (best && best.t < s - 1) break;
    }
    return best;
  };
  /** Whether the ground rises into the segment E->T (short of the last endGap metres) */
  const groundCut = (E, T, endGap) => {
    const D = [T[0] - E[0], T[1] - E[1], T[2] - E[2]], L = Math.hypot(...D);
    for (let s = 0; s <= L - endGap; s += 0.5) { const f = s / L, x = E[0] + D[0] * f, y = E[1] + D[1] * f, z = E[2] + D[2] * f; if (y < G(x, z) + 0.12) return s; }
    return null;
  };
  const lineOf = (E, T) => {
    const v = [T[0] - E[0], T[1] - E[1], T[2] - E[2]], vl = Math.hypot(...v);
    const h = (Math.atan2(-v[0], -v[2]) * 180) / Math.PI, p = (Math.asin(v[1] / vl) * 180) / Math.PI;
    return `${id}_${E[0].toFixed(2)},${E[1].toFixed(2)},${E[2].toFixed(2)}_h${h.toFixed(1)}_p${p.toFixed(1)}_f30`;
  };
  /** Whether an eye at E sees T: nothing on the way (bar `own` near T), the ground under the line, and room round the
   *  eye itself (no face within 0.4 m, which the near plane would cut). */
  const sight = (E, T, own, ownGap) => {
    if (E[1] < G(E[0], E[2]) + 1.2) return { why: 'eye in the ground' };
    for (const [dx, dy, dz] of [[0.4, 0, 0], [-0.4, 0, 0], [0, 0.4, 0], [0, -0.4, 0], [0, 0, 0.4], [0, 0, -0.4]]) {
      const h = firstHit([E[0] - dx * 0.01, E[1] - dy * 0.01, E[2] - dz * 0.01], [E[0] + dx, E[1] + dy, E[2] + dz], null, 0);
      if (h) return { why: 'eye against ' + structList[h.s].name };
    }
    const L = Math.hypot(T[0] - E[0], T[1] - E[1], T[2] - E[2]);
    const h = firstHit(E, T, own, ownGap);
    if (h) return { why: `${structList[h.s].name} ${(L - h.t).toFixed(1)} m short` };
    const gc = groundCut(E, T, Math.min(1.2, L * 0.25));
    if (gc != null) return { why: `the ground ${(L - gc).toFixed(1)} m short` };
    return null;
  };
  // version one's eye: dist metres out from the structure's middle through the spot, a little above (kept to count
  // how often it was blind)
  const eyeV1 = (at, S, dist) => {
    let dx = at[0] - (S?.cx ?? at[0] - 1), dz = at[2] - (S?.cz ?? at[2]);
    const l = Math.hypot(dx, dz); if (l < 0.5) { dx = 1; dz = 0; } else { dx /= l; dz /= l; }
    const D = Math.max(6, Math.min(dist, Math.max(8, (S?.size ?? 10) * 1.5 + 6)));
    const E = [at[0] + dx * D, at[1] + D * 0.45, at[2] + dz * D];
    E[1] = Math.max(E[1], G(E[0], E[2]) + 1.8);
    return E;
  };
  /** A clear eye on T: 8 headings round from the preferred one (the side the face looks to, else the side the
   *  camera came from, else out from the structure's middle), 3 heights (20, 40 and 60 degrees above; for a gap under a
   *  foot 20, 5 and 40), 3 distances. */
  const eyeFor = (T, S, dist, c) => {
    let px, pz;
    if (c.normal) { px = c.normal[0]; pz = c.normal[2]; }
    else if (opt.at) { px = eyeP[0] - T[0]; pz = eyeP[2] - T[2]; }
    else { px = T[0] - (S?.cx ?? T[0] - 1); pz = T[2] - (S?.cz ?? T[2]); }
    let pl = Math.hypot(px, pz); if (pl < 1e-3) { px = 1; pz = 0; pl = 1; }
    const a0 = Math.atan2(pz / pl, px / pl);
    const D = Math.max(6, Math.min(dist, Math.max(8, (S?.size ?? 10) * 1.5 + 6)));
    const v1 = eyeV1(T, S, dist);
    const v1why = sight(v1, T, c.own, c.ownGap);
    const tried = [];
    for (const dd of [D, Math.max(5, D * 0.6), D * 1.5]) for (const el of c.low ? [20, 5, 40] : [20, 40, 60]) for (const off of [0, 45, -45, 90, -90, 135, -135, 180]) {
      const a = a0 + (off * Math.PI) / 180, e = (el * Math.PI) / 180;
      const E = [T[0] + Math.cos(a) * Math.cos(e) * dd, T[1] + Math.sin(e) * dd, T[2] + Math.sin(a) * Math.cos(e) * dd];
      if (E[1] < G(E[0], E[2]) + 1.6) E[1] = G(E[0], E[2]) + 1.6;
      const why = sight(E, T, c.own, c.ownGap);
      if (!why) return { eye: lineOf(E, T), clear: true, v1clear: !v1why, tries: tried.length + 1, from: { heading: off, elevation: el, dist: +dd.toFixed(1) } };
      if (tried.length < 3) tried.push(why.why);
    }
    return { eye: lineOf(v1, T), clear: false, v1clear: !v1why, blocked: v1why?.why ?? tried[0], tries: 72 };
  };

  /** eyeFor on each spot in turn (worst first) until one is clear; says which spot it is */
  const eyeAny = (spots, S, dist, c) => {
    let first = null;
    for (let i = 0; i < spots.length; i++) {
      const e = eyeFor(spots[i].T, S, dist, { ...c, normal: spots[i].normal });
      if (i === 0) first = e;
      if (e.clear) return { ...e, v1clear: first.v1clear, spot: i + 1, spotValue: +spots[i].v.toFixed(2), spotAt: spots[i].T.map((x) => +x.toFixed(2)) };
    }
    return { ...first, spot: 0 };
  };
  // the ground under each cell, the global index for overlaps, and what each structure's side faces lose to the
  // ground where the ground line crosses a face that stands above it (a face wholly under the ground, the back of a
  // retaining wall, does not show)
  const index = new Map(); // cellKey -> [struct key]
  for (const [key, S] of structs) {
    let sx = 0, sz = 0, n = 0;
    S.sunkA = 0; S.deepA = 0; S.deepest = 0; S.deepAt = null; S.deepN = null; S.hiddenA = 0;
    for (const [ck, cell] of S.cells) {
      const [i, j] = ck.split(',').map(Number);
      cell.x = (i + 0.5) * C; cell.z = (j + 0.5) * C; cell.g = G(cell.x, cell.z);
      sx += cell.x; sz += cell.z; n++;
      let l = index.get(ck); if (!l) index.set(ck, (l = [])); l.push(key);
    }
    S.cx = sx / n; S.cz = sz / n; S.n = n;
    const los = [...S.cells.values()].map((c) => c.lo).sort((a, b) => a - b);
    S.base = los[Math.floor(los.length * 0.1)];
    // (a loop, not Math.max(...): a structure of more than ~100k cells overflows the call stack)
    S.top = -Infinity;
    for (const c of S.cells.values()) if (c.hi > S.top) S.top = c.hi;
  }
  const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  // the ground line across a face counts where the face stands more than 1.5 m over it (the back of a retaining
  // wall, buried to its parapet, is the wall's work) and no other piece's floor lies on the ground within a cell of
  // it (a terrace's deck at the ground covers a wall's foot)
  for (const [, S] of structs) {
    // a skirt the builder gave every wall (a context building's 1.5 m foundation) is not the ground over a face: the
    // depth is measured past the shallowest burial along its foot
    let skirt = Infinity;
    for (const [ck, cell] of S.cells) {
      const [i, j] = ck.split(',').map(Number);
      if (!nb.some(([di, dj]) => !S.cells.has(`${i + di},${j + dj}`)) || cell.lo > cell.g + 0.5) continue; // (its foot, not an eave)
      skirt = Math.min(skirt, Math.max(0, cell.g - cell.lo));
    }
    S.skirt = Number.isFinite(skirt) ? skirt : 0;
    for (const [ck, cell] of S.cells) {
      if (!(cell.uA > 0)) continue;
      const [ci, cj] = ck.split(',').map(Number);
      let covered = false;
      for (let di = -1; di <= 1 && !covered; di++) for (let dj = -1; dj <= 1 && !covered; dj++) {
        const k = `${ci + di},${cj + dj}`;
        covered = (index.get(k) ?? []).some((k2) => { const o = structs.get(k2); if (o === S) return false; const oc = o.cells.get(k); return oc.topN && Math.abs(oc.top - cell.gu) < 0.35; });
      }
      const ex = cell.dMax - S.skirt;
      if (cell.hi > cell.gu + 1.5 && !covered && ex > opt.tol) {
        S.sunkA += cell.uA; if (ex > opt.deep) S.deepA += cell.uA; if (ex > S.deepest) { S.deepest = ex; S.deepAt = cell.dAt; S.deepN = cell.dN; }
        if (ex > opt.deep) (S.sunkSpots ??= []).push({ v: ex, T: [cell.dAt[0], cell.dAt[1] + 0.25, cell.dAt[2]], normal: cell.dN });
      }
      else S.hiddenA += cell.uA;
    }
  }
  // how much a spot counts: what shows (the measure) and how near the eye it opened at (--at), so the faults on
  // the way people look come first
  const seen = (at) => (opt.at && at ? 1 / (1 + Math.hypot(at[0] - eyeP[0], at[1] - eyeP[1], at[2] - eyeP[2]) / 80) : 1);
  /** a structure's worst spots of one measure, at most 6, 3 m apart: an eye is sought on each in turn (the worst can
   *  be where no eye sees it, inside a building) */
  const spread = (l) => { l.sort((a, b) => b.v - a.v); const o = []; for (const s of l) { if (o.length >= 6) break; if (o.every((q) => Math.hypot(q.T[0] - s.T[0], q.T[2] - s.T[2]) >= 3)) o.push(s); } return o; };
  const rows = [];
  for (const [key, S] of structs) {
    const r = { key, idx: S.idx, name: S.name, cells: S.n, area: +(S.n * C * C).toFixed(1), at: [S.cx, null, S.cz], size: 0 };
    let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
    // eaten: ground over a top face
    let eatenN = 0, eatenMax = 0, eatenAt = null, topN = 0, buriedN = 0;
    // floating: outer foot over the ground, nothing under it
    let perim = 0, floatN = 0, floatMax = 0, floatAt = null, gapA = 0;
    const eSpots = [], fSpots = [];
    // floor measures
    const F = S.floor;
    let aN = 0, volUnder = 0, volAll = 0, cN = 0, cMax = 0, cAt = null;
    for (const [ck, cell] of S.cells) {
      minx = Math.min(minx, cell.x); maxx = Math.max(maxx, cell.x); minz = Math.min(minz, cell.z); maxz = Math.max(maxz, cell.z);
      const [i, j] = ck.split(',').map(Number);
      if (cell.topN) { topN++; const e = cell.g - cell.top; if (e > opt.tol && cell.g < S.top + 0.5) { eatenN++; eSpots.push({ v: e, T: [cell.x, cell.g + 0.1, cell.z] }); if (e > eatenMax) { eatenMax = e; eatenAt = [cell.x, cell.g, cell.z]; } } }
      if (cell.g > cell.hi + opt.tol) buriedN++;
      const outer = nb.some(([di, dj]) => !S.cells.has(`${i + di},${j + dj}`));
      if (outer) {
        perim++;
        const gap = cell.lo - cell.g;
        // (an overhang, a cornice or eaves, has its own structure lower in the next cell in: not a foot)
        // (nor is an arch's or a portico's opening: a cell whose lowest point stands 2 m over the structure's base)
        const overhang = cell.lo > S.base + 2 || nb.some(([di, dj]) => { const o = S.cells.get(`${i + di},${j + dj}`); return o && o.lo < cell.lo - 0.5; });
        if (gap > opt.tol && !overhang) {
          // held up by another structure in this column?
          const held = (index.get(ck) ?? []).some((k2) => { if (k2 === key) return false; const o = structs.get(k2).cells.get(ck); return o && o.hi >= cell.lo - 0.15 && o.lo <= cell.lo + 0.05; });
          if (!held) { floatN++; gapA += gap * C; fSpots.push({ v: gap, T: [cell.x, (cell.lo + cell.g) / 2, cell.z] }); if (gap > floatMax) { floatMax = gap; floatAt = [cell.x, cell.lo, cell.z, cell.g]; } }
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
    if (S.base - gMid > 1.5) { floatN = 0; floatMax = 0; floatAt = null; gapA = 0; fSpots.length = 0; }
    r.spots = { sunk: spread(S.sunkSpots ?? []), eaten: spread(eSpots), floating: spread(fSpots) };
    r.at[1] = S.base;
    r.sunk = { skirt: +S.skirt.toFixed(2), share: S.sideA ? +(S.sunkA / S.sideA).toFixed(3) : 0, area: +S.sunkA.toFixed(1), deepArea: +S.deepA.toFixed(1), deepest: +S.deepest.toFixed(2), at: S.deepAt, normal: S.deepN, sideArea: +S.sideA.toFixed(1), hidden: +S.hiddenA.toFixed(1) };
    r.eaten = { share: topN ? +(eatenN / topN).toFixed(3) : 0, area: +(eatenN * C * C).toFixed(1), max: +eatenMax.toFixed(2), at: eatenAt };
    r.buried = { share: +(buriedN / S.n).toFixed(3) };
    r.floating = { share: perim ? +(floatN / perim).toFixed(3) : 0, max: +floatMax.toFixed(2), gapArea: +gapA.toFixed(2), at: floatAt };
    if (F != null) r.floor = { floor: F, a: +(aN / S.n).toFixed(3), b: volAll ? +(volUnder / volAll).toFixed(3) : 0, c: perim ? +(cN / perim).toFixed(3) : 0, cMax: +cMax.toFixed(2), cAt };
    rows.push(r);
  }
  // overlaps between structures (one builder's pieces, a family, only past deepSelf: walls meet terraces by design)
  const pairs = new Map();
  const groundFlat = new Map();
  for (const [ck, keys] of index) {
    for (const k of keys) {
      const c = structs.get(k).cells.get(ck);
      if (c.topN && Math.abs(c.top - c.g) < opt.groundtol) { const e = groundFlat.get(k) ?? { n: 0, at: null }; e.n++; e.at = e.at ?? [c.x, c.top, c.z]; groundFlat.set(k, e); }
    }
    if (keys.length < 2) continue;
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
      const SA = structs.get(keys[i]), SB = structs.get(keys[j]);
      const fam = SA.family === SB.family;
      if (!opt.self && SA.draw === SB.draw && !fam) continue;
      const A = SA.cells.get(ck), B = SB.cells.get(ck);
      const ov = Math.min(A.hi, B.hi) - Math.max(A.lo, B.lo);
      if (ov <= (fam && !opt.self ? opt.deepSelf : opt.tol)) continue;
      const pk = keys[i] < keys[j] ? keys[i] + '|' + keys[j] : keys[j] + '|' + keys[i];
      let p = pairs.get(pk);
      if (!p) pairs.set(pk, (p = { a: SA.name, b: SB.name, ia: SA.idx, ib: SB.idx, fam, n: 0, vol: 0, at: null, maxOv: 0 }));
      p.n++; p.vol += ov * C * C; if (ov > p.maxOv) { p.maxOv = ov; p.at = [A.x, Math.min(A.hi, B.hi), A.z]; }
    }
  }
  // coplanar: two upward triangles of different structures whose plans overlap (by area, not by sharing a cell: a
  // deck meeting a wall's top along an edge is not a fight) with normals within 6 degrees and their planes closer
  // there than the depth buffer can part (reversed float depth: 2 mm; --coptol to set it)
  const rd = ctx.renderer?.reversedDepthBuffer === true, ld = ctx.renderer?.logarithmicDepthBuffer === true;
  const copTol = opt.coptol !== '' ? Number(opt.coptol) : rd ? 0.002 : ld ? 0.004 : Math.max(0.002, (40 * 40) / ((cam.near || 0.1) * 2 ** 24) * 4);
  const clip = (poly, a, b) => { // keep the part of poly left of a->b (counter-clockwise in x,z)
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const sp = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]), sq = (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]);
      if (sp >= 0) out.push(p);
      if ((sp >= 0) !== (sq >= 0)) { const f = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]); }
    }
    return out;
  };
  const tri2 = (t) => { const o = t * 9; const P = [[BV[o], BV[o + 2]], [BV[o + 3], BV[o + 5]], [BV[o + 6], BV[o + 8]]]; const s = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[1][1] - P[0][1]) * (P[2][0] - P[0][0]); return s < 0 ? [P[0], P[2], P[1]] : P; };
  const yOn = (t, n, x, z) => { const o = t * 9; return BV[o + 1] - (n[0] * (x - BV[o]) + n[2] * (z - BV[o + 2])) / n[1]; };
  const TG = new Map(), TC = 1;
  tops.forEach((tp, i) => {
    const o = tp.t * 9;
    const i0 = Math.floor(Math.min(BV[o], BV[o + 3], BV[o + 6]) / TC), i1 = Math.floor(Math.max(BV[o], BV[o + 3], BV[o + 6]) / TC);
    const j0 = Math.floor(Math.min(BV[o + 2], BV[o + 5], BV[o + 8]) / TC), j1 = Math.floor(Math.max(BV[o + 2], BV[o + 5], BV[o + 8]) / TC);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 20000) return;
    for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) { const k = a * 100003 + b; let l = TG.get(k); if (!l) TG.set(k, (l = [])); l.push(i); }
  });
  const copPairs = new Map(), seenTri = new Set();
  for (const l of TG.values()) {
    if (l.length < 2) continue;
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      const A = tops[l[i]], B = tops[l[j]];
      if (A.s === B.s) continue;
      if (A.n[0] * B.n[0] + A.n[1] * B.n[1] + A.n[2] * B.n[2] < 0.9945) continue;
      const tk = l[i] < l[j] ? l[i] * 4194304 + l[j] : l[j] * 4194304 + l[i];
      if (seenTri.has(tk)) continue; seenTri.add(tk);
      let poly = tri2(A.t); const tb = tri2(B.t);
      for (let e = 0; e < 3 && poly.length; e++) poly = clip(poly, tb[e], tb[(e + 1) % 3]);
      if (poly.length < 3) continue;
      let ar = 0, cx = 0, cz = 0;
      for (let k = 0; k < poly.length; k++) { const p = poly[k], q = poly[(k + 1) % poly.length], cr = p[0] * q[1] - q[0] * p[1]; ar += cr; cx += (p[0] + q[0]) * cr; cz += (p[1] + q[1]) * cr; }
      ar /= 2; if (ar < 1e-4) continue; cx /= 6 * ar; cz /= 6 * ar;
      const ya = yOn(A.t, A.n, cx, cz), yb = yOn(B.t, B.n, cx, cz);
      if (Math.abs(ya - yb) > copTol) continue;
      const SA = structList[A.s], SB = structList[B.s];
      if (SA.decal || SB.decal) continue;
      if (SA.draw === SB.draw) continue;   // (one mesh's pieces share a material: their fight does not show)
      const pk = A.s < B.s ? A.s + '|' + B.s : B.s + '|' + A.s;
      let p = copPairs.get(pk);
      if (!p) copPairs.set(pk, (p = { a: SA.name, b: SB.name, ia: SA.idx, ib: SB.idx, area: 0, dy: 0, at: null, big: 0 }));
      p.area += ar; p.dy = Math.max(p.dy, Math.abs(ya - yb)); if (ar > p.big) { p.big = ar; p.at = [cx, (ya + yb) / 2, cz]; }
    }
  }
  const S_of = (r) => ({ cx: r.at[0], cz: r.at[2], size: r.size });
  const own1 = (r) => new Set([r.idx]);
  const pick = (list, score, at, n = opt.top) => list.filter((r) => score(r) > 0 && at(r)).sort((a, b) => score(b) - score(a)).slice(0, n);
  const lift = (p, dy) => [p[0], p[1] + dy, p[2]];
  const worst = {
    // sunk: the side area the ground line cuts (deeper than --deep) times how deep, nearer first
    sunk: pick(rows, (r) => (r.sunk.deepest > opt.deep ? r.sunk.deepArea * Math.min(r.sunk.deepest, 3) * seen(r.sunk.at) : 0), (r) => r.sunk.at).map((r) => ({ name: r.name, share: r.sunk.share, area: r.sunk.area, deepArea: r.sunk.deepArea, deepest: r.sunk.deepest, sideArea: r.sunk.sideArea, at: r.sunk.at, ...eyeAny(r.spots.sunk, S_of(r), opt.dist, { own: own1(r), ownGap: 0.6 }) })),
    eaten: pick(rows, (r) => r.eaten.area * Math.min(r.eaten.max, 2) * seen(r.eaten.at), (r) => r.eaten.at).map((r) => ({ name: r.name, area: r.eaten.area, share: r.eaten.share, max: r.eaten.max, at: r.eaten.at, ...eyeAny(r.spots.eaten, S_of(r), opt.dist, { own: own1(r), ownGap: 0.5 }) })),
    // floating: the gap's area along the unheld foot (metres of foot times the gap)
    floating: pick(rows, (r) => (r.floating.max > 0.1 ? r.floating.gapArea * seen(r.floating.at) : 0), (r) => r.floating.at).map((r) => ({ name: r.name, share: r.floating.share, max: r.floating.max, gapArea: r.floating.gapArea, at: r.floating.at.slice(0, 3), ...eyeAny(r.spots.floating, S_of(r), opt.dist, { own: own1(r), ownGap: 0.8, low: true }) })),
    // (one piece wholly in another, a dais on steps or a screen in its frame, is set there: listed after the rest)
    overlap: [...pairs.values()].filter((p) => p.vol > 0.05 && (!p.fam || opt.self)).map((p) => ((p.share = p.n / Math.min(structList[p.ia].n || 1, structList[p.ib].n || 1)), p)).sort((a, b) => b.vol * (b.share > 0.6 ? 0.1 : 1) * seen(b.at) - a.vol * (a.share > 0.6 ? 0.1 : 1) * seen(a.at)).slice(0, opt.top).map((p) => ({ a: p.a, b: p.b, family: p.fam, within: +p.share.toFixed(2), vol: +p.vol.toFixed(2), area: +(p.n * C * C).toFixed(1), maxOv: +p.maxOv.toFixed(2), at: p.at, ...eyeFor(lift(p.at, 0.05), null, opt.dist, { own: new Set([p.ia, p.ib]), ownGap: 1.5 }) })),
    overlapOneBuilder: opt.self ? [] : [...pairs.values()].filter((p) => p.fam && p.vol > 0.05).sort((a, b) => b.maxOv * b.vol * seen(b.at) - a.maxOv * a.vol * seen(a.at)).slice(0, Math.min(5, opt.top)).map((p) => ({ a: p.a, b: p.b, family: true, vol: +p.vol.toFixed(2), area: +(p.n * C * C).toFixed(1), maxOv: +p.maxOv.toFixed(2), at: p.at, ...eyeFor(lift(p.at, 0.05), null, opt.dist, { own: new Set([p.ia, p.ib]), ownGap: 1.5 }) })),
    coplanar: [...copPairs.values()].filter((p) => p.area >= 0.25).sort((a, b) => b.area * seen(b.at) - a.area * seen(a.at)).slice(0, opt.top).map((p) => ({ a: p.a, b: p.b, area: +p.area.toFixed(2), dy: +(p.dy * 1000).toFixed(1), at: p.at, ...eyeFor(lift(p.at, 0.02), null, opt.dist, { own: new Set([p.ia, p.ib]), ownGap: 0.3 }) })),
    coplanarGround: [...groundFlat.entries()].filter(([, e]) => e.n * C * C >= 1).sort((a, b) => b[1].n - a[1].n).slice(0, opt.top).map(([k, e]) => ({ name: structs.get(k).name, area: +(e.n * C * C).toFixed(1), at: e.at, ...eyeFor(lift(e.at, 0.02), null, opt.dist, { own: new Set([structs.get(k).idx]), ownGap: 0.3 }) })),
  };
  if (rows.some((r) => r.floor)) {
    const fe = (r, at) => eyeFor(lift(at, 0.25), S_of(r), opt.dist, { own: own1(r), ownGap: 0.6 });
    worst.floorA = pick(rows, (r) => r.floor?.a ?? 0, (r) => r.floor).map((r) => ({ name: r.name, a: r.floor.a, b: r.floor.b, ...fe(r, r.sunk.at ?? [r.at[0], r.floor.floor, r.at[2]]) }));
    worst.floorB = pick(rows, (r) => r.floor?.b ?? 0, (r) => r.floor).map((r) => ({ name: r.name, b: r.floor.b, a: r.floor.a, ...fe(r, r.sunk.at ?? [r.at[0], r.floor.floor, r.at[2]]) }));
    worst.floorC = pick(rows, (r) => (r.floor ? r.floor.c * r.floor.cMax : 0), (r) => r.floor?.cAt).map((r) => ({ name: r.name, c: r.floor.c, cMax: r.floor.cMax, ...fe(r, r.floor.cAt) }));
  }
  const all = Object.values(worst).flat();
  const eyes = { cases: all.length, clear: all.filter((c) => c.clear).length, v1clear: all.filter((c) => c.v1clear).length };
  for (const r of rows) { delete r.idx; delete r.spots; }
  return { id, focus, radius: focus ? opt.radius : null, depth: rd ? 'reversed' : ld ? 'logarithmic' : 'standard', copTol, structures: rows.length, blockers: nB, samples, ms: Math.round(performance.now() - t0), layMs: Math.round(tLay), eyes, worst, rows };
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
if (has('here') && !opt.at) {
  // the island's own opening view: its pose as the eye line, so the report covers --radius round what it looks at
  const pz = await page.ev('(() => { const p = __island.pose(); return { id: __island.info()?.id, ...p }; })()');
  if (pz?.eye) { opt.at = `${pz.id}_${pz.eye.map((x) => x.toFixed(2)).join(',')}_h${pz.heading.toFixed(1)}_p${pz.pitch.toFixed(1)}_f${(pz.fov ?? 30).toFixed(0)}`; console.log(`the opening view: ${opt.at}`); }
}
await page.ev('__island.pause()');
const base = url.replace(/([?&])eye=[^&]*/, '$1').replace(/[?&]$/, '');
const link = (e) => `${base}${base.includes('?') ? '&' : '?'}eye=${e}`;
if (has('frame')) {
  // the frame the eye sees, before anything is measured (frame.jpg in --out)
  await page.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
  const r = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
  if (r.data) writeFileSync(join(out, 'frame.jpg'), Buffer.from(r.data, 'base64'));
}
if (opt.probe && opt.probe.includes(';')) {
  // several points: one scan each
  const all = [];
  for (const pt of opt.probe.split(';')) {
    const r = await page.ev(`(${scan.toString()})(${JSON.stringify({ ...opt, probe: pt })})`);
    if (!r || r.error) { console.error('probe failed:', r?.error ?? r); continue; }
    all.push({ probe: pt, ...r });
    console.log(`\nprobe ${pt} from eye ${r.eye.map((x) => x.toFixed(1))}: ground at ${r.ground ? `${r.ground.t} m ${r.ground.at}` : 'none'}`);
    for (const h of r.hits.slice(0, 8)) console.log(`  ${String(h.t).padStart(8)} m  ny ${String(h.ny).padStart(5)}  ${h.name}  at ${h.at}${h.box ? `  piece ${h.box.slice(0, 3)} to ${h.box.slice(3)}` : ''}`);
  }
  writeFileSync(join(out, 'probe.json'), JSON.stringify(all, null, 1));
  await finish(0);
}
if (flag('profile', '')) {
  // the ground (and __islandGround where it differs) along a line: --profile x0,z0,x1,z1[,step]
  const [x0, z0, x1, z1, st = 1] = flag('profile', '').split(',').map(Number);
  const prof = await page.ev(`(() => { const ctx = __island.handle.ctx, G = typeof window.__islandGround === 'function' ? window.__islandGround : ctx.heightAt; const L = Math.hypot(${x1 - x0}, ${z1 - z0}), n = Math.max(1, Math.round(L / ${st})), o = []; for (let i = 0; i <= n; i++) { const f = i / n, x = ${x0} + ${x1 - x0} * f, z = ${z0} + ${z1 - z0} * f; o.push([+(f * L).toFixed(2), +x.toFixed(2), +z.toFixed(2), +G(x, z).toFixed(3)]); } return o; })()`);
  console.log(`ground from ${x0},${z0} to ${x1},${z1} (along, x, z, y):`);
  for (const p of prof) console.log(`  ${p.join('  ')}`);
  writeFileSync(join(out, 'profile.json'), JSON.stringify(prof));
  await finish(0);
}
const res = await page.ev(`(${scan.toString()})(${JSON.stringify(opt)})`);
if (!res || res.error || res.__error) { console.error('scan failed:', res?.error ?? res?.__error ?? res); await finish(1); }
writeFileSync(join(out, opt.list ? 'list.json' : opt.probe ? 'probe.json' : 'collide.json'), JSON.stringify(res, null, 1));
if (opt.list) {
  const l = res.listing.sort((a, b) => b.tris * b.instances - a.tris * a.instances);
  for (const m of l) console.log(`${m.shown ? ' ' : 'h'} ${m.kind.padEnd(9)} ${String(m.tris).padStart(8)} tris x${String(m.instances).padEnd(6)} ${m.cpu ? '' : '(gpu only) '}${m.seat ? `[seat ${m.seat}] ` : ''}${m.pieces ? `[${m.pieces} pieces] ` : ''}${m.name}`);
  await finish(0);
}
if (opt.probe) {
  console.log(`probe ${opt.probe} from eye ${res.eye.map((x) => x.toFixed(1))}: ground at ${res.ground ? `${res.ground.t} m ${res.ground.at}` : 'none'}`);
  for (const h of res.hits) console.log(`  ${String(h.t).padStart(8)} m  ny ${String(h.ny).padStart(5)}  ${h.name}  [${h.material}${h.transparent ? ', transparent' : ''}${h.depthWrite === false ? ', no depth write' : ''}${h.renderOrder ? `, order ${h.renderOrder}` : ''}]  at ${h.at}${h.box ? `  piece ${h.box.slice(0, 3)} to ${h.box.slice(3)}` : ''}`);
  await finish(0);
}
console.log(`${res.id}: ${res.structures} structures${res.focus ? ` within ${res.radius} m of ${res.focus.map((x) => x.toFixed(1))}` : ''}, ${res.samples} samples, ${res.blockers} blocker triangles, depth ${res.depth} (coplanar within ${(res.copTol * 1000).toFixed(1)} mm), ${res.ms} ms`);
console.log(`eyes: ${res.eyes.clear} of ${res.eyes.cases} clear (version one's: ${res.eyes.v1clear})`);
const show = (title, list, fmt) => {
  console.log(`\n${title} (${list.length})`);
  for (const r of list) console.log(`  ${fmt(r)}${r.spot > 1 ? `  [eye on its spot ${r.spot}, ${r.spotValue} m, at ${r.spotAt}: the worst is out of sight]` : ''}\n    ${link(r.eye)}${r.clear ? '' : `\n    (no clear eye: ${r.blocked})`}`);
};
const w = res.worst;
show('sunk: the ground line across a standing face (area under it, of that deeper than --deep, deepest)', w.sunk, (r) => `${r.area} m² (${r.deepArea} m² past ${opt.deep} m) of ${r.sideArea} m², ${r.deepest} m deep  ${r.name}`);
show('eaten: ground over a top face (area, highest)', w.eaten, (r) => `${r.area} m² (${(r.share * 100).toFixed(0)}% of its tops), ${r.max} m over  ${r.name}`);
show('floating: outer foot over the ground, unheld (gap area, share of perimeter, widest gap)', w.floating, (r) => `${r.gapArea} m², ${(r.share * 100).toFixed(0)}%, ${r.max} m  ${r.name}`);
show('overlap: two structures of different builders in one column (volume, area, deepest; "set in": the smaller lies 60% or more within the other)', w.overlap, (r) => `${r.vol} m³ over ${r.area} m², ${r.maxOv} m${r.within > 0.6 ? ` (set in, ${Math.round(r.within * 100)}%)` : ''}${r.family ? ' (one builder)' : ''}  ${r.a}  ×  ${r.b}`);
if (w.overlapOneBuilder.length) show(`overlap between one builder's pieces past ${opt.deepSelf} m (a wall into a terrace, a stair into a wall: mostly by design; --self lists them with the rest)`, w.overlapOneBuilder, (r) => `${r.vol} m³ over ${r.area} m², ${r.maxOv} m  ${r.a}  ×  ${r.b}`);
show('coplanar: two upward faces overlapping in plan, normals within 6°, planes within the depth tolerance', w.coplanar, (r) => `${r.area} m², ${r.dy} mm apart  ${r.a}  ×  ${r.b}`);
show(`coplanar with the ground (within ${opt.groundtol * 100} cm of ctx.heightAt: the drawn ground can differ by centimetres)`, w.coplanarGround, (r) => `${r.area} m²  ${r.name}`);
if (w.floorA) {
  show('floor (a): footprint share with the ground 0.3 m over the floor', w.floorA, (r) => `${(r.a * 100).toFixed(0)}% (volume under ${(r.b * 100).toFixed(0)}%)  ${r.name}`);
  show('floor (b): volume share above the floor under the ground', w.floorB, (r) => `${(r.b * 100).toFixed(0)}%  ${r.name}`);
  show('floor (c): outer foot share with the ground 0.4 m out 0.6 m over the floor (worst rise)', w.floorC, (r) => `${(r.c * 100).toFixed(0)}%, ${r.cMax} m  ${r.name}`);
}
if (has('shots')) {
  const n = Number(flag('shots-top', 6));
  const all = Object.entries(w).flatMap(([k, l]) => l.slice(0, n).map((r, i) => ({ k, i, eye: r.eye })));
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
