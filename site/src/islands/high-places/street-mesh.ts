// The town's streets as built things (November 7, 2026, his morning review M13: "It doesn't look like someone actually
// paved this road or this street. It's just kind of like we spilled gray paint and drizzled it like icing", "the road is
// going like underneath the house", "it's not flat, like no one could walk on this road").
//
// Until then a street was a colour painted on the ground (ground.ts THE STREETS' MATERIALS over roads.png), and its edge
// was a 1 m raster's edge read through the ground's 1 to 2 m triangles. Now the paved ground is its own mesh, baked in
// pipeline/island_high_places_street_mesh.py (bowl-village/inlay/street-mesh.bin): every street at its width on its
// line (moved off the houses where OSM's line ran through one), the squares, the drives, the gaps to a house's wall
// narrower than 3 m paved wall to wall; level across, smooth along, cut exactly at its edge; the ground fitted under it.
// Here: the surface in its own paving (asphalt, granite setts, stone slabs, fine gravel; an old-town lane's asphalt with
// a sett gutter along its edge), and along every edge what a paved street has there, from the ground as drawn
// (cut.drawnAt) a few centimetres to a metre and a half out:
//   - against a house: nothing (its wall), only a skirt into the ground so no seam shows
//   - the ground rising beside it by more than WALL_UP: a retaining wall of the town's stone, its coping over the bank
//   - the ground falling away: the street's own side, a kerb's face where it is low, the stone wall that holds the street
//     where it falls further (lane-rail.ts and lane-stairs.ts give the railings over the big falls)
//   - level: a skirt a hand deep, so the paving's edge is a hard line, not a seam
// `?streetmesh=0`: the streets painted on the ground as before (cut.ts reads heights-seated.bin, the ground before it was
// fitted under the streets).
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, Fn, fwidth, max, mix, normalWorld, positionWorld, smoothstep } from 'three/tsl';
import { col, Kit, type M3 } from './boathouses-kit';
import { edgeMaterial, PART } from './boathouses-material';
import type { Cut } from './cut';
import { paving, settArcs, settRows } from './ground';
import type { Env } from './light';
import { DEV_TOOLS } from '../../lib/devtools';
import type { StreetMeshData } from './street-mesh-data';

export { streetMeshOn } from './street-mesh-data';


/** a retaining wall where the ground beside the street rises more than this; a kerb's face where it falls more than
 *  KERB, the stone that holds the street where it falls more than HOLD */
const WALL_UP = 0.22, KERB = 0.05, HOLD = 0.45, WALL_MAX = 3.0;
/** the coping's least depth, its lip over the bank, and the most it reaches back over a bank's ramp */
const COPE_MIN = 0.35, COPE_OVER = 0.05, COPE_MAX = 1.6;
/** a cap's most depth (H3/H8b: a wall's own thickness, then the bank behind it; `?streetedge=old` COPE_MAX) */
const CAP_MAX = 0.5;
/** every face goes this far into the ground at its foot */
const FOOT = 0.25;
/** the band of setts along a joint between two pavings, metres (pipeline JOINT_M); `?streetjoint=0` none */
const JOINT_M = 0.35;
const JOINTS = typeof location === 'undefined' || new URLSearchParams(location.search).get('streetjoint') !== '0';
/** THE EDGES' STONE (his review of the branch, H3: "If those walls actually do exist in the town of Hallstatt ... I'm
 *  happy with it"). They do, on the uphill side: mortared rubble of the pale grey local limestone, 0.5 to 1.5 m, often
 *  with a concrete cap (Commons, Gosaumühlstraße 73, Kirchenstiege, Morton-Weg, 17.05.2019). On the downhill side the
 *  street's edge is a concrete kerb and its railing, not a stone wall. `?streetedge=old`: the beige stone both sides. */
const EDGE_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('streetedge') === 'old';
/** F4 (his H1, "the road kind of falls off at the end"; the proxy's walk of November 7: the road "runs over the north
 *  edge into sky"): where a street reaches the island's cut, the paving ends flush with it as the ground does, no kerb
 *  or holding wall hung down the island's side from its edge. `?roadend=old` as before. */
const ROADEND_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('roadend') === 'old';
/** THE SETTS IN ROWS (ground.ts settRows): the gutters' and the joints' bands three rows of square setts laid along the
 *  edge or the joint (the bake's along_e, along_j); `?streetsett=old` the squares' irregular stones, as before */
const SETT_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('streetsett') === 'old';
const ROWS_W = 0.3;
/** THE SETTS IN ARCS (ground.ts settArcs): a setts paving (the Marktplatz, a setts lane) small setts in segmental arcs;
 *  `?settarcs=old` the irregular stones, as before */
const ARCS_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('settarcs') === 'old';

function streetMaterial(env: Env, rows: boolean) {
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.FrontSide });
  // (inside a Fn: the setts' cells assign their nearest stone)
  mat.colorNode = Fn(() => (rows ? streetColourRows(env) : streetColour(env)))();
  return mat;
}

/** The surface with THE SETTS IN ROWS: the street's own paving, and in its gutter and its joint band rows of square
 *  setts on the edge's or the joint's own line. */
function streetColourRows(env: Env) {
  const p = positionWorld;
  const kind = attribute('kind', 'float');
  const trim = attribute('trim', 'float');
  const edge = attribute('edge', 'float');
  const joint = attribute('joint', 'float');
  const ae = attribute('alongE', 'float');
  const aj = attribute('alongJ', 'float');
  const away = cameraPosition.sub(p).length();
  const closeV = float(1).sub(smoothstep(140.0, 520.0, away));
  // three rows exactly, cut on the row's line (a pixel's softening)
  const upTo = (d: any) => { const w = max(fwidth(d).mul(0.75), float(0.003)); return float(1).sub(smoothstep(float(ROWS_W).sub(w), float(ROWS_W).add(w), d)); };
  const gutter = trim.mul(upTo(edge));
  const band = JOINTS ? smoothstep(1.5, 1.9, kind).mul(upTo(joint)) : float(0);
  const onBand = band.greaterThan(gutter);
  const setts = settRows(env, onBand.select(aj, ae), onBand.select(joint, edge), p);
  let own: any = paving(env, p, kind, closeV, (_w, read) => read());
  if (!ARCS_OLD) own = mix(own, settArcs(env, p), float(1).sub(smoothstep(0.3, 0.7, kind)));
  const alb = mix(own, setts, max(gutter, band))
    // (the grime of the water's run along an edge, and the wheels' polish down the middle of a lane)
    .mul(mix(float(0.84), float(1), smoothstep(0.0, 0.35, edge)))
    .mul(mix(float(1), float(1.05), smoothstep(0.8, 1.6, edge).mul(float(1).sub(gutter))));
  return env.shade(alb, normalWorld, float(1), p.xz);
}

function streetColour(env: Env) {
  const p = positionWorld;
  const kind = attribute('kind', 'float');
  const trim = attribute('trim', 'float');
  const edge = attribute('edge', 'float');
  const joint = attribute('joint', 'float');
  const away = cameraPosition.sub(p).length();
  const closeV = float(1).sub(smoothstep(140.0, 520.0, away));
  // an old-town lane's asphalt runs to a gutter of granite setts along its edge (a Rinne, a hand or two wide)
  const gutter = trim.mul(float(1).sub(smoothstep(0.28, 0.34, edge)));
  // THE JOINTS (his review of the branch, H7-H9): where the asphalt meets the setts, a band of setts on the asphalt's
  // side (Seestraße's and Lahnstraße's sett strips, the Commons photographs of 2019), a crisp line, not a blur
  const band = JOINTS ? smoothstep(1.5, 1.9, kind).mul(float(1).sub(smoothstep(JOINT_M - 0.03, JOINT_M + 0.03, joint))) : float(0);
  const k = mix(kind, float(0), max(gutter, band));
  const alb = paving(env, p, k, closeV, (_w, read) => read())
    // (the grime of the water's run along an edge, and the wheels' polish down the middle of a lane)
    .mul(mix(float(0.84), float(1), smoothstep(0.0, 0.35, edge)))
    .mul(mix(float(1), float(1.05), smoothstep(0.8, 1.6, edge).mul(float(1).sub(gutter))));
  return env.shade(alb, normalWorld, float(1), p.xz);
}

export interface StreetMesh { object: THREE.Object3D; stats: Record<string, number> }

export function createStreetMesh(cut: Cut, env: Env, data: StreetMeshData): StreetMesh {
  const group = new THREE.Group();
  group.name = 'streets';
  // ---- the surface
  const P = data.position, n = P.length / 3;
  const pos = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    const [x, z] = cut.fromMap(P[v * 3], P[v * 3 + 1]);
    pos[v * 3] = x;
    pos[v * 3 + 1] = P[v * 3 + 2];
    pos[v * 3 + 2] = z;
  }
  // (wound counter-clockwise seen from above, whichever way the map turns onto the slab)
  const idx = new Uint32Array(data.index);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const ux = pos[b * 3] - pos[a * 3], uz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const vx = pos[c * 3] - pos[a * 3], vz = pos[c * 3 + 2] - pos[a * 3 + 2];
    if (uz * vx - ux * vz < 0) { idx[t + 1] = c; idx[t + 2] = b; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('kind', new THREE.BufferAttribute(Float32Array.from(data.kind), 1));
  g.setAttribute('trim', new THREE.BufferAttribute(Float32Array.from(data.trim), 1));
  g.setAttribute('edge', new THREE.BufferAttribute(Float32Array.from(data.edge, (c) => c / 100), 1));
  g.setAttribute('joint', new THREE.BufferAttribute(Float32Array.from(data.joint, (c) => c / 100), 1));
  const rows = !SETT_OLD && !!data.alongE && !!data.alongJ;
  if (rows) {
    g.setAttribute('alongE', new THREE.BufferAttribute(data.alongE!, 1));
    g.setAttribute('alongJ', new THREE.BufferAttribute(data.alongJ!, 1));
  }
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  // (the vertex normals: each vertex the area-weighted mean of every triangle round its place in its own paving, so
  // the corners THE SETTS IN ROWS gave some triangles of their own shade as their neighbours do)
  g.setAttribute('normal', new THREE.BufferAttribute(sharedNormals(pos, idx, data.kind), 3));
  g.computeBoundingSphere();
  const surface = new THREE.Mesh(g, streetMaterial(env, rows));
  surface.name = 'street surface';
  surface.receiveShadow = true;
  group.add(surface);

  // ---- the edges
  const k = new Kit(cut);
  k.habit = [0.45, 99, 0.41];
  const stone = col(EDGE_OLD ? 0x8f8c82 : 0x9d9e9a), kerbC = col(0xa29f97), concrete = col(0xaaa8a2), capC = col(0x9c9a93);
  const ground = (e: number, nn: number) => {
    const [x, z] = cut.fromMap(e, nn);
    return cut.drawnAt(x, z);
  };
  const R = data.ring, O = data.ringOffset;
  const stats = { rings: O.length - 1, segments: 0, house: 0, walls: 0, wallM: 0, kerbs: 0, holds: 0, skirts: 0, cut: 0 };
  /** which side of the island's cut a map point lies on, within half a metre of it (0 none) */
  const onCut = (e: number, nn: number) => {
    const [x, z] = cut.fromMap(e, nn);
    return x > cut.W / 2 - 0.5 ? 1 : x < -cut.W / 2 + 0.5 ? 2 : z > cut.D / 2 - 0.5 ? 3 : z < -cut.D / 2 + 0.5 ? 4 : 0;
  };
  const OUT = [0.04, 0.2, 0.4, 0.65, 0.9, 1.2, 1.6];
  for (let r = 0; r + 1 < O.length; r++) {
    const a0 = O[r], a1 = O[r + 1];
    const m = a1 - a0 - 1; // segments (the ring is closed: its last point is its first)
    if (m < 2) continue;
    // per segment: its outward normal (right of its way round), the street's height, the ground outward
    const seg: { a: number; b: number; o: [number, number]; ys: number; rise: number; low: number; near: number; reach: number; house: boolean }[] = [];
    for (let s = 0; s < m; s++) {
      const a = a0 + s, b = a0 + s + 1;
      const ea = R[a * 4], na = R[a * 4 + 1], eb = R[b * 4], nb = R[b * 4 + 1];
      const dx = eb - ea, dn = nb - na, L = Math.hypot(dx, dn);
      if (L < 1e-4) continue;
      const o: [number, number] = [dn / L, -dx / L];
      const ys = (R[a * 4 + 2] + R[b * 4 + 2]) / 2;
      let rise = -Infinity, low = Infinity, near = Infinity, reach = 0;
      for (const t of [0.15, 0.5, 0.85]) {
        const e = ea + dx * t, nn = na + dn * t;
        OUT.forEach((d, i) => {
          const gy = ground(e + o[0] * d, nn + o[1] * d);
          if (i <= 1) near = Math.min(near, gy);
          if (d >= 0.2) rise = Math.max(rise, gy);
          if (d <= 0.9) low = Math.min(low, gy);
        });
      }
      // (how far out the bank reaches the coping's height: the coping covers its ramp)
      const top = rise;
      for (const d of OUT) {
        const e = ea + dx * 0.5, nn = na + dn * 0.5;
        if (ground(e + o[0] * d, nn + o[1] * d) >= top - 0.06) { reach = d; break; }
        reach = d;
      }
      seg.push({ a, b, o, ys, rise: rise - ys, low, near, reach, house: R[a * 4 + 3] > 0.5 && R[b * 4 + 3] > 0.5 });
    }
    const S = seg.length;
    if (!S) continue;
    // the coping's height along the ring: the most of three, then smoothed (lane-stairs.ts's walls), so a wall's top
    // runs as one line, not a row of steps
    const wantUp = seg.map((s) => !s.house && s.rise > WALL_UP);
    // (a lone segment's wall joined to its neighbours' across a gap of one; a lone one left out)
    for (let i = 0; i < S; i++) if (!wantUp[i] && wantUp[(i + S - 1) % S] && wantUp[(i + 1) % S] && !seg[i].house) wantUp[i] = true;
    for (let i = 0; i < S; i++) if (wantUp[i] && !wantUp[(i + S - 1) % S] && !wantUp[(i + 1) % S] && seg[i].rise < WALL_UP * 2) wantUp[i] = false;
    // (no wall taller than WALL_MAX over its street: where a lane ends against a hill, the bank stands over it, not a
    // tower of stone; the proxy's walk of Nov 7)
    const capRaw = seg.map((s) => s.ys + Math.min(Math.max(s.rise, 0), WALL_MAX) + COPE_OVER);
    const capMax = capRaw.map((_, i) => Math.max(capRaw[(i + S - 1) % S], capRaw[i], capRaw[(i + 1) % S]));
    const cap = capMax.map((_, i) => (capMax[(i + S - 1) % S] + 2 * capMax[i] + capMax[(i + 1) % S]) / 4);
    const depth = seg.map((s) => Math.min(EDGE_OLD ? COPE_MAX : CAP_MAX, Math.max(COPE_MIN, s.reach + 0.1)));
    const depthS = depth.map((_, i) => Math.max(depth[(i + S - 1) % S], depth[i], depth[(i + 1) % S]));
    const P3 = (i: number, d: number, y: number, o: [number, number]): M3 => [R[i * 4] + o[0] * d, R[i * 4 + 1] + o[1] * d, y];
    for (let i = 0; i < S; i++) {
      const s = seg[i];
      stats.segments++;
      const ya = R[s.a * 4 + 2], yb = R[s.b * 4 + 2];
      // (each corner's outward normal: its two segments' mean, so the walls' faces meet at the corners)
      const prev = seg[(i + S - 1) % S], next = seg[(i + 1) % S];
      const na_ = norm([s.o[0] + prev.o[0], s.o[1] + prev.o[1]]), nb_ = norm([s.o[0] + next.o[0], s.o[1] + next.o[1]]);
      const foot = Math.min(s.low, s.near, s.ys) - FOOT;
      if (!ROADEND_OLD) {
        const ca = onCut(R[s.a * 4], R[s.a * 4 + 1]);
        if (ca && ca === onCut(R[s.b * 4], R[s.b * 4 + 1])) { stats.cut++; continue; }
      }
      if (s.house) {
        stats.house++;
        // (the house's wall stands there; a skirt into the ground under the paving's edge)
        k.face([P3(s.a, 0, foot, s.o), P3(s.b, 0, foot, s.o), P3(s.b, 0, yb, s.o), P3(s.a, 0, ya, s.o)], PART.PLAIN, kerbC, inward(s, R, 0.3));
        stats.skirts++;
        continue;
      }
      if (wantUp[i]) {
        // a retaining wall: its face from the paving up to its coping, the coping back over the bank
        const c0 = wantUp[(i + S - 1) % S] ? (cap[(i + S - 1) % S] + cap[i]) / 2 : cap[i];
        const c1 = wantUp[(i + 1) % S] ? (cap[i] + cap[(i + 1) % S]) / 2 : cap[i];
        const d0 = wantUp[(i + S - 1) % S] ? Math.max(depthS[(i + S - 1) % S], depthS[i]) : depthS[i];
        const d1 = wantUp[(i + 1) % S] ? Math.max(depthS[i], depthS[(i + 1) % S]) : depthS[i];
        const behind: M3 = [(R[s.a * 4] + R[s.b * 4]) / 2 + s.o[0] * 0.3, (R[s.a * 4 + 1] + R[s.b * 4 + 1]) / 2 + s.o[1] * 0.3, (s.ys + cap[i]) / 2];
        k.face([P3(s.a, 0, ya - 0.04, na_), P3(s.b, 0, yb - 0.04, nb_), P3(s.b, 0, c1, nb_), P3(s.a, 0, c0, na_)], PART.STONE, stone, behind);
        const under: M3 = [behind[0], behind[1], Math.min(c0, c1) - 0.3];
        // (its cap: a flat concrete or mortar cap, as the town's walls have (H3's photographs), not a band of big stones
        // lying over the bank, his H8b "bigger stone pattern")
        k.face([P3(s.a, 0, c0, na_), P3(s.b, 0, c1, nb_), P3(s.b, d1, c1, nb_), P3(s.a, d0, c0, na_)], EDGE_OLD ? PART.STONE : PART.PLAIN, EDGE_OLD ? stone : capC, under);
        // (the cap's back, down into the bank where the bank behind it stands lower than its top)
        if (!EDGE_OLD) {
          const ga = ground(...(P3(s.a, d0, 0, na_).slice(0, 2) as [number, number])) - FOOT;
          const gb = ground(...(P3(s.b, d1, 0, nb_).slice(0, 2) as [number, number])) - FOOT;
          if (Math.min(c0 - ga, c1 - gb) > FOOT + 0.04) {
            k.face([P3(s.b, d1, Math.min(gb, c1), nb_), P3(s.a, d0, Math.min(ga, c0), na_), P3(s.a, d0, c0, na_), P3(s.b, d1, c1, nb_)], PART.STONE, stone, [behind[0] - s.o[0] * 0.2, behind[1] - s.o[1] * 0.2, behind[2]]);
          }
        }
        // (its ends, where the wall stops: down to the ground at its back)
        if (!wantUp[(i + S - 1) % S]) {
          const gy = ground(...(P3(s.a, d0, 0, na_).slice(0, 2) as [number, number])) - FOOT;
          k.face([P3(s.a, 0, ya - 0.04, na_), P3(s.a, 0, c0, na_), P3(s.a, d0, c0, na_), P3(s.a, d0, Math.min(gy, c0), na_)], PART.STONE, stone, P3(s.b, d0 / 2, (ya + c0) / 2, na_));
        }
        if (!wantUp[(i + 1) % S]) {
          const gy = ground(...(P3(s.b, d1, 0, nb_).slice(0, 2) as [number, number])) - FOOT;
          k.face([P3(s.b, 0, yb - 0.04, nb_), P3(s.b, d1, Math.min(gy, c1), nb_), P3(s.b, d1, c1, nb_), P3(s.b, 0, c1, nb_)], PART.STONE, stone, P3(s.a, d1 / 2, (yb + c1) / 2, nb_));
        }
        stats.walls++;
        stats.wallM += Math.hypot(R[s.b * 4] - R[s.a * 4], R[s.b * 4 + 1] - R[s.a * 4 + 1]);
        continue;
      }
      // the street's own side, down into the ground: stone where it holds the street over a fall, a kerb's face where low,
      // else a skirt a hand deep
      const drop = s.ys - Math.min(s.low, s.near);
      const part = drop > HOLD && EDGE_OLD ? PART.STONE : PART.PLAIN;
      const c = drop > HOLD ? (EDGE_OLD ? stone : concrete) : kerbC;
      if (drop > HOLD) stats.holds++;
      else if (drop > KERB) stats.kerbs++;
      else stats.skirts++;
      k.face([P3(s.a, 0, foot, na_), P3(s.b, 0, foot, nb_), P3(s.b, 0, yb, nb_), P3(s.a, 0, ya, na_)], part, c, inward(s, R, 0.3));
    }
  }
  if (k.triangles) {
    const eg = k.b.geometry();
    const edges = new THREE.Mesh(eg, edgeMaterial(env));
    edges.name = 'street edges';
    edges.castShadow = true;
    edges.receiveShadow = true;
    group.add(edges);
  }
  const out = { ...stats, vertices: n, triangles: idx.length / 3, edgeTriangles: k.triangles };
  if (DEV_TOOLS) (window as unknown as { __streetMesh?: object }).__streetMesh = out;
  return { object: group, stats: out };
}

function sharedNormals(pos: Float32Array, idx: Uint32Array, kind: Uint8Array): Float32Array {
  const n = pos.length / 3;
  const group = new Int32Array(n);
  const key = new Map<string, number>();
  for (let v = 0; v < n; v++) {
    const k = `${Math.round(pos[v * 3] * 1000)},${Math.round(pos[v * 3 + 2] * 1000)},${kind[v]}`;
    let gI = key.get(k);
    if (gI === undefined) { gI = key.size; key.set(k, gI); }
    group[v] = gI;
  }
  const acc = new Float64Array(key.size * 3);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const v of [idx[t], idx[t + 1], idx[t + 2]]) { const q = group[v] * 3; acc[q] += nx; acc[q + 1] += ny; acc[q + 2] += nz; }
  }
  const out = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    const q = group[v] * 3, L = Math.hypot(acc[q], acc[q + 1], acc[q + 2]) || 1;
    out[v * 3] = acc[q] / L; out[v * 3 + 1] = acc[q + 1] / L; out[v * 3 + 2] = acc[q + 2] / L;
  }
  return out;
}

function norm(v: [number, number]): [number, number] {
  const L = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / L, v[1] / L];
}

/** a point on the paving's side of a segment (for a face that looks outward) */
function inward(s: { a: number; b: number; o: [number, number]; ys: number }, R: Float32Array, d: number): M3 {
  return [(R[s.a * 4] + R[s.b * 4]) / 2 - s.o[0] * d, (R[s.a * 4 + 1] + R[s.b * 4 + 1]) / 2 - s.o[1] * d, s.ys - 0.1];
}
