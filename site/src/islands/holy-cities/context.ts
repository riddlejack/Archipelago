// ROUND TWO (October 8): every mass the PST LiDAR covers (all but the strip west of along -376) stands at its surveyed
// height. Its walls are level, each at its own eave (the LiDAR's roof read 2 m inside the wall, the median along it);
// its roof is the LiDAR's last-return surface itself (neighbours-roofs.ts: hips, ridges, terraces and courts as flown),
// eased over the last 2 m to the nearest wall's eave; any part of that surface steeper than 60 degrees (a taller wing's
// flank, a court's side) is drawn as wall. The palaces and palazzi carry fronts (neighbours-front.ts). The paragraphs
// below describe night one's masses, which still hold for the unsurveyed strip and for the outlines.
//
// What stands round St Peter's, as quiet plain masses: the Apostolic Palace and the Sistine Chapel to the north, the
// sacristy, the Teutonic college and the Sant'Uffizio to the south, the palaces at the square's mouth, the Passetto,
// and the gardens behind the apse with their trees. So that the monument stands in its place and not on a tray.
// Plain buffers (types.ts), no renderer. No windows, no orders, no detail: masses, a cornice line, a low tiled roof.
//
// DRAWN FROM WHAT
//  - The plans: OpenStreetMap's building outlines (context-map.ts, written by data/build-context.py from
//    data/plan.json), every mapped building that touches the slab other than what the model builds itself (the
//    basilica, the two corridors, the obelisk), with the map's inner rings as open courtyards. Each is cut at the
//    slab's edge (2 cm inside it, so nothing lies in the border's plane) and the cut closed with a plain face.
//    Left out: fourteen booths, shelters, kiosks and canopies (under 30 m2, or mapped as a roof alone), and the
//    buildings of which the slab keeps a strip under 3.5 m deep (a wall-thin fin on the slab's edge is no mass;
//    data/build-context.py prints them).
//    The map draws the Sistine Chapel and the Cappella Paolina as buildings of their own inside the palace's
//    outline; they stand here as masses through the palace's mass.
//  - The walls: from the paving at each point (levels.ts groundY, carried 1.5 m under it so that no wall floats on
//    the straight square's slope) to one level top per building: the mean ground under its outline plus its height.
//  - The heights (context-map.ts `h` and `src`; the figures are in data/build-context.py):
//      frame    read off Jack's frame DSC_7159 from the dome through the fitted camera (def.ts; the model drawn
//               over the photograph, each roofline moved until it lay on the photograph's): see HEIGHTS FROM THE
//               FRAME below.
//      tag      the map's own `height` (Santi Martino e Sebastiano and its neighbour 20 m, the post office 4 m),
//               or `building:levels` (the gardener's lodge, 2).
//      assumed  everything else: the nearest settled neighbour's, or the figure said under ESTIMATED.
//  - The roofs: a low hip all round, as Jack's frame shows these roofs (pan tiles, ridges along the wings, the
//    courtyards' sides falling inward): the roof's height at a point is its distance from the nearest wall times
//    the pitch, up to a ridge, drawn on a 3 m grid. Flat where the map says flat and the frame does not say
//    otherwise.
//  - The gardens: the map's park, garden, grass and cemetery areas (the Campo Santo Teutonico is a planted
//    cemetery), 5 cm over the paving, casting no shadow. The slab is level behind the apse; the Vatican hill is not.
//  - The trees: the map's tree points more than 6 m inside the slab and outside every mapped building, as two
//    shapes set down by instance: a round crown and an umbrella pine. THE RULE: a tree the map calls needleleaved
//    is an umbrella pine 16 m high; one it calls a palm is a round crown 8 m high; the rest carry no species: a
//    hash of the mapped position makes three in ten of those standing in a mapped park or garden umbrella pines of
//    14 to 16 m, and all the others (the gardens' rest, the streets', the courtyards') round crowns of 8 to 12 m.
//    The same tree is the same every build. The trees behind the north arm in Jack's frame are round crowns
//    taller than this rule makes them (about 18 m).
//
// HEIGHTS FROM THE FRAME (metres, ground to the top of the walls)
//  - The two palaces at the square's mouth (relations 2692470 north, 1590809 south): 23 m. Their eaves lie on the
//    photograph's within about 1.5 m (a metre is 5 px of his frame there).
//  - The Apostolic Palace (relation 49690): 27 m, read on the parapet of the range beside the Braccio di
//    Costantino at its east end (drawn at 30 m that line lay about 3.5 m high). The wing behind it stands about
//    30 m in the photograph: one mapped outline carries one height here, so that wing is drawn 3 m low.
//  - The blocks behind the south arm (ways 113968312 at 19 m, 113968314 and 1417734121 at 16 m, Santi Michele e
//    Magno at 17 m): drawn over the photograph their roofs lie within about 2 m of its rooflines and were not
//    moved further. Coarse.
//  - Not seen in his frame, so assumed and not from it: the Passetto (11 m) and the low range behind the north
//    arm (9 m), both hidden by the arm and the trees; everything west of the façade.
//
// SOURCES
//  1. OpenStreetMap, (c) OpenStreetMap contributors, ODbL 1.0: data/plan.json (buildings, areas, points.tree).
//  2. Jack's frame DSC_7159 (14 April 2025, from the dome's lantern walk), for the heights above and the roofs'
//     form; measured in a scratch folder, no pixel of it is in the model.
//  3. Wikipedia, "Sistine Chapel": 20.7 m high inside (the exterior's height is not given there).
//
// ESTIMATED (not from a source; each said once)
//  - Every height marked `assumed` in context-map.ts. The Sistine Chapel at 35 m (it stands over the palace round
//    it; how far is not measured), the sacristy's body at 27 m, the
//    Sant'Uffizio at the mouth palaces' height, the rest by their neighbours.
//  - One height for the whole of the Apostolic Palace's outline: the map draws it as one building. The range by
//    the corridor is from the frame; the block of Sixtus V (mostly beyond the slab's edge) is taller in fact.
//  - ROOF: the pitch (30 percent, the usual fall of Roman pan tiles), the ridge no more than 8 m in from a wall.
//  - CORNICE: 0.45 m out, 0.7 m deep.
//  - The trees' shapes and proportions, and the rule above for kind and height where the map names no species.
//  - A floor of 4 m and a plinth of 1 m where only the map's `building:levels` is known.
import { SLAB, site } from './frame';
import { Mesh, toPart, type V3 } from './geom';
import { groundY } from './levels';
import { MAP_GARDENS, MAP_MASSES, MAP_TREES, type MapMass } from './context-map';
import { ROOF_GRID, ROOF_SAMPLES } from './neighbours-roofs';
import { KINDS, front } from './neighbours-front';
import type { Parts } from './types';

/** The LiDAR's roof surface (neighbours-roofs.ts), decoded once: y in the island's frame, NaN where there is none. */
let SURFACE: Float32Array | null = null;
function roofGrid(): Float32Array {
  if (SURFACE) return SURFACE;
  const bin = atob(ROOF_SAMPLES);
  const out = new Float32Array(ROOF_GRID.w * ROOF_GRID.h);
  for (let i = 0; i < out.length; i++) {
    const q = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
    out[i] = q ? q / 20 - 10 : NaN;
  }
  return (SURFACE = out);
}
/** The roof's height at a point (bilinear between the samples there are), or NaN. */
export function roofAt(a: number, s: number): number {
  const R = roofGrid(), G = ROOF_GRID;
  const fx = Math.min(G.w - 1.001, Math.max(0, (a - G.a0) / G.step)), fy = Math.min(G.h - 1.001, Math.max(0, (s - G.s0) / G.step));
  const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
  const w = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v];
  const z = [R[j * G.w + i], R[j * G.w + i + 1], R[(j + 1) * G.w + i], R[(j + 1) * G.w + i + 1]];
  let sum = 0, wt = 0;
  for (let k = 0; k < 4; k++) if (z[k] === z[k]) { sum += z[k] * w[k]; wt += w[k]; }
  return wt > 1e-6 ? sum / wt : NaN;
}
/** Whether a point lies inside a ring of along, south pairs (even-odd). */
function inRing(a: number, s: number, v: readonly number[], ring: readonly number[]): boolean {
  let c = false;
  for (let k = 0, n = ring.length; k < n; k++) {
    const i = ring[k] * 2, j = ring[(k + 1) % n] * 2;
    if (v[i + 1] > s !== v[j + 1] > s && a < v[i] + ((s - v[i + 1]) * (v[j] - v[i])) / (v[j + 1] - v[i + 1])) c = !c;
  }
  return c;
}
const BY_ID = new Map(MAP_MASSES.map((m) => [m.id, m]));
/** Each mass's roof height at a point as built (filled by buildContext), for the checks against the LiDAR. */
export const ROOF_AS_BUILT = new Map<string, (a: number, s: number) => number>();

/** How far inside the slab's edge the masses are cut, so their cut faces do not lie in the border's plane. */
const EDGE = 0.02;
const BOX = { a0: SLAB.a0 + EDGE, a1: SLAB.a1 - EDGE, s0: SLAB.s0 + EDGE, s1: SLAB.s1 - EDGE };
/** The roofs: rise per metre in from a wall, the furthest in that the roof still rises, the grid it is drawn on. */
const ROOF = { pitch: 0.3, ridge: 8, cell: 3 };
const CORNICE = { out: 0.45, deep: 0.7 };
/** How far under the paving the walls are carried. */
const BURY = 1.5;

const at = (a: number, s: number, y: number): V3 => {
  const [x, z] = site(a, s);
  return [x, y, z];
};
const dir = (a: number, s: number): V3 => {
  const [x, z] = site(a, s);
  return [x, 0, z];
};

/** A convex outline (along, south pairs) cut by one side of an axis-aligned line: keeps coordinate `ax` >= v
 *  (or <= v when `less`). */
function cut(poly: number[], ax: 0 | 1, v: number, less: boolean): number[] {
  const out: number[] = [];
  const n = poly.length;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n;
    const p = poly[i + ax], q = poly[j + ax];
    const pin = less ? p <= v : p >= v, qin = less ? q <= v : q >= v;
    if (pin) out.push(poly[i], poly[i + 1]);
    if (pin !== qin) {
      const t = (v - p) / (q - p);
      out.push(ax === 0 ? v : poly[i] + (poly[j] - poly[i]) * t, ax === 1 ? v : poly[i + 1] + (poly[j + 1] - poly[i + 1]) * t);
    }
  }
  return out;
}
const inBox = (poly: number[]): number[] => {
  let p = cut(poly, 0, BOX.a0, false);
  if (p.length >= 6) p = cut(p, 0, BOX.a1, true);
  if (p.length >= 6) p = cut(p, 1, BOX.s0, false);
  if (p.length >= 6) p = cut(p, 1, BOX.s1, true);
  return p.length >= 6 ? p : [];
};

/** A flat-shaded fan over a convex outline whose corners have heights; faces up. */
function fan(m: Mesh, poly: number[], y: (a: number, s: number) => number): void {
  const pts: V3[] = [];
  for (let i = 0; i < poly.length; i += 2) pts.push(at(poly[i], poly[i + 1], y(poly[i], poly[i + 1])));
  for (let k = 1; k + 1 < pts.length; k++) {
    const A = pts[0], B = pts[k], C = pts[k + 1];
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-5) continue;
    const sg = ny < 0 ? -1 / l : 1 / l;
    nx *= sg; ny *= sg; nz *= sg;
    const i0 = m.vert(A, [nx, ny, nz], poly[0], poly[1]);
    m.vert(B, [nx, ny, nz], poly[2 * k], poly[2 * k + 1]);
    m.vert(C, [nx, ny, nz], poly[2 * k + 2], poly[2 * k + 3]);
    m.tri(i0, i0 + 1, i0 + 2);
  }
}

/** A four-cornered face with one normal (toPart winds it to its normal). */
function quad(m: Mesh, a: V3, b: V3, c: V3, d: V3, n: V3, u0: number, u1: number): void {
  const i = m.vert(a, n, u0, a[1]);
  m.vert(b, n, u1, b[1]);
  m.vert(c, n, u1, c[1]);
  m.vert(d, n, u0, d[1]);
  m.quad(i, i + 1, i + 2, i + 3);
}

/** One building: walls with their cornice, the faces where the slab cuts it, the roof. */
function mass(b: MapMass, walls: Mesh, roofs: Mesh, fronts: { stone: Mesh; glass: Mesh; windows: number } | null): void {
  const v = b.v;
  // every wall of the outline and the courtyards, uncut: ax, as, bx, bs
  const E: number[] = [];
  let ground = 0, count = 0;
  for (const ring of b.rings) {
    for (let k = 0; k < ring.length; k++) {
      const i = ring[k] * 2, j = ring[(k + 1) % ring.length] * 2;
      E.push(v[i], v[i + 1], v[j], v[j + 1]);
      ground += groundY(Math.min(BOX.a1, Math.max(BOX.a0, v[i])), Math.min(BOX.s1, Math.max(BOX.s0, v[i + 1])));
      count++;
    }
  }
  const top = ground / count + b.h;
  const eave = top - CORNICE.deep;

  // Each wall's own eave. From the LiDAR where it covers the mass: the roof read 2 m inside the wall every 2 m along
  // it, the median, so a wing's walls are level and each wing stands at its own height (kept at least 6 m over the
  // street for a palace or a palazzo, where the survey sees an unmapped court behind the wall). Else the mass's top.
  const lidar = b.roof === 'lidar';
  const EV: number[] = [];
  for (let e = 0; e < E.length; e += 4) {
    if (!lidar) { EV.push(top); continue; }
    const ea = E[e + 2] - E[e], es = E[e + 3] - E[e + 1], l = Math.hypot(ea, es) || 1;
    const ys: number[] = [];
    for (let t = 1; t < l; t += 2) {
      const y = roofAt(E[e] + (ea * t) / l + (-es / l) * 2, E[e + 1] + (es * t) / l + (ea / l) * 2);
      if (y === y) ys.push(y);
    }
    ys.sort((x, y) => x - y);
    const foot = groundY(Math.min(BOX.a1, Math.max(BOX.a0, E[e])), Math.min(BOX.s1, Math.max(BOX.s0, E[e + 1])));
    const y = ys.length ? ys[ys.length >> 1] : (b.eave ?? top);
    EV.push(b.kind === 'palace' || b.kind === 'palazzo' ? Math.max(y, foot + 6) : y);
  }
  // the roof's height at a point. Unsurveyed: the lowest of every wall's eave plus the pitch times the distance from it
  // (a hip from each wing's own eave), up to 8 m in. Surveyed: the LiDAR's surface, eased to the walls (below).
  const pitch = lidar ? 0.32 : ROOF.pitch;
  const cap = lidar ? (b.ridge ?? top + 8) : Infinity;
  const reach = ROOF.ridge;
  const rise = (a: number, s: number): number => {
    let best = Infinity, near = Infinity;
    for (let e = 0, k = 0; e < E.length; e += 4, k++) {
      const ex = E[e + 2] - E[e], es = E[e + 3] - E[e + 1], px = a - E[e], ps = s - E[e + 1];
      const t = Math.max(0, Math.min(1, (px * ex + ps * es) / (ex * ex + es * es)));
      const d = Math.hypot(px - ex * t, ps - es * t);
      near = Math.min(near, d);
      best = Math.min(best, EV[k] + Math.min(d, lidar ? Infinity : reach) * pitch);
    }
    if (!lidar) return Math.min(best, Math.max(cap, best - near * pitch));
    // a surveyed mass: the LiDAR's surface itself (hips, ridges, terraces, courts as flown), eased over the last 2 m
    // to the nearest wall's level eave so the walls stay level and the roof meets them
    const L = roofAt(a, s);
    if (L !== L) return Math.min(best, Math.max(cap, best - near * pitch));
    let ev = top, dn = Infinity;
    for (let e = 0, k = 0; e < E.length; e += 4, k++) {
      const ex = E[e + 2] - E[e], es = E[e + 3] - E[e + 1], px = a - E[e], ps = s - E[e + 1];
      const t = Math.max(0, Math.min(1, (px * ex + ps * es) / (ex * ex + es * es)));
      const d = Math.hypot(px - ex * t, ps - es * t);
      if (d < dn) { dn = d; ev = EV[k]; }
    }
    return ev + (L - ev) * Math.min(1, dn / 2);
  };
  const level = () => top;
  const T = (a: number, s: number): number => (b.flat && !lidar ? level() : rise(a, s));
  ROOF_AS_BUILT.set(b.id, T);
  STEEP = walls;
  const carve = b.carve.map((id) => BY_ID.get(id)).filter((m): m is MapMass => !!m);
  const carved = (a: number, s: number) => carve.some((m) => inRing(a, s, m.v, m.rings[0]));

  // the roof: the cap's triangles, cut at the slab's edge, and (hip and LiDAR) cut again on the grid
  const C = lidar ? 1 : ROOF.cell;
  for (let k = 0; k < b.t.length; k += 3) {
    const i = b.t[k] * 2, j = b.t[k + 1] * 2, l = b.t[k + 2] * 2;
    const tri = inBox([v[i], v[i + 1], v[j], v[j + 1], v[l], v[l + 1]]);
    if (!tri.length) continue;
    if (b.flat && !lidar) { fan(roofs, tri, level); continue; }
    let a0 = Infinity, a1 = -Infinity, s0 = Infinity, s1 = -Infinity;
    for (let q = 0; q < tri.length; q += 2) {
      a0 = Math.min(a0, tri[q]); a1 = Math.max(a1, tri[q]);
      s0 = Math.min(s0, tri[q + 1]); s1 = Math.max(s1, tri[q + 1]);
    }
    for (let ia = Math.floor(a0 / C); ia * C < a1; ia++) {
      let strip = cut(tri, 0, ia * C, false);
      if (strip.length >= 6) strip = cut(strip, 0, (ia + 1) * C, true);
      if (strip.length < 6) continue;
      for (let is = Math.floor(s0 / C); is * C < s1; is++) {
        if (carve.length && carved((ia + 0.5) * C, (is + 0.5) * C)) continue;
        let cell = cut(strip, 1, is * C, false);
        if (cell.length >= 6) cell = cut(cell, 1, (is + 1) * C, true);
        if (cell.length < 6) continue;
        const pts: V3[] = [];
        for (let q = 0; q < cell.length; q += 2) pts.push(at(cell[q], cell[q + 1], rise(cell[q], cell[q + 1])));
        for (let q = 1; q + 1 < pts.length; q++) roofTri(roofs, pts[0], pts[q], pts[q + 1]);
      }
    }
  }

  // the walls and the cornice, ring by ring, in pieces of a metre or less where the roof is the LiDAR's
  const kind = b.kind === 'palace' || b.kind === 'palazzo' ? KINDS[b.kind] : null;
  const ringStart = new Map<readonly number[], number>();
  { let o = 0; for (const r of b.rings) { ringStart.set(r, o); o += r.length; } }
  for (const ring of b.rings) {
    const n = ring.length;
    const P = ring.map((i) => [v[i * 2], v[i * 2 + 1]] as [number, number]);
    const N = P.map((p, k) => {
      const q = P[(k + 1) % n], da = q[0] - p[0], ds = q[1] - p[1], l = Math.hypot(da, ds) || 1;
      return [ds / l, -da / l] as [number, number];
    });
    // the cornice's outer corner at each point: the two walls' offsets mitred, held to 2.5 times the projection
    const O = P.map((p, k) => {
      const n0 = N[(k + n - 1) % n], n1 = N[k];
      const d = 1 + n0[0] * n1[0] + n0[1] * n1[1];
      let oa = n0[0] + n1[0], os = n0[1] + n1[1];
      if (d > 0.16) { oa /= d; os /= d; } else { oa = n1[0]; os = n1[1]; }
      return [p[0] + oa * CORNICE.out, p[1] + os * CORNICE.out] as [number, number];
    });
    let run = 0;
    for (let k = 0; k < n; k++) {
      const p = P[k], q = P[(k + 1) % n], po = O[k], qo = O[(k + 1) % n];
      const da = q[0] - p[0], ds = q[1] - p[1], len = Math.hypot(da, ds);
      const u = run;
      run += len;
      // the part of this wall inside the slab (Liang and Barsky)
      let t0 = 0, t1 = 1, out = false;
      for (const [d, lo, hi, o] of [[da, BOX.a0, BOX.a1, p[0]], [ds, BOX.s0, BOX.s1, p[1]]] as const) {
        if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) out = true; continue; }
        const ta = (lo - o) / d, tb = (hi - o) / d;
        t0 = Math.max(t0, Math.min(ta, tb));
        t1 = Math.min(t1, Math.max(ta, tb));
      }
      if (out || t1 - t0 < 1e-6) continue;
      const nrm = dir(N[k][0], N[k][1]);
      const pieces = 1;
      const ev = EV[ringStart.get(ring)! + k];
      let free = Infinity;
      for (let w = 0; w < pieces; w++) {
        const ta = t0 + ((t1 - t0) * w) / pieces, tb = t0 + ((t1 - t0) * (w + 1)) / pieces;
        const Aa = p[0] + da * ta, As = p[1] + ds * ta, Ba = p[0] + da * tb, Bs = p[1] + ds * tb;
        const AOa = po[0] + (qo[0] - po[0]) * ta, AOs = po[1] + (qo[1] - po[1]) * ta;
        const BOa = po[0] + (qo[0] - po[0]) * tb, BOs = po[1] + (qo[1] - po[1]) * tb;
        const yA = ev, yB = ev;
        free = Math.min(free, yA, yB);
        const u0 = u + len * ta, u1 = u + len * tb;
        quad(walls, at(Aa, As, groundY(Aa, As) - BURY), at(Ba, Bs, groundY(Ba, Bs) - BURY), at(Ba, Bs, yB - CORNICE.deep), at(Aa, As, yA - CORNICE.deep), nrm, u0, u1);
        quad(walls, at(Aa, As, yA - CORNICE.deep), at(Ba, Bs, yB - CORNICE.deep), at(BOa, BOs, yB - CORNICE.deep), at(AOa, AOs, yA - CORNICE.deep), [0, -1, 0], u0, u1);
        quad(walls, at(AOa, AOs, yA - CORNICE.deep), at(BOa, BOs, yB - CORNICE.deep), at(BOa, BOs, yB), at(AOa, AOs, yA), nrm, u0, u1);
        quad(walls, at(AOa, AOs, yA), at(BOa, BOs, yB), at(Ba, Bs, yB), at(Aa, As, yA), [0, 1, 0], u0, u1);
        // where the slab's edge cuts the wall, the cornice's end is closed
        const along = dir(da / len, ds / len);
        if (w === 0 && t0 > 0) quad(walls, at(Aa, As, yA - CORNICE.deep), at(AOa, AOs, yA - CORNICE.deep), at(AOa, AOs, yA), at(Aa, As, yA), [-along[0], 0, -along[2]], 0, CORNICE.out);
        if (w === pieces - 1 && t1 < 1) quad(walls, at(Ba, Bs, yB - CORNICE.deep), at(BOa, BOs, yB - CORNICE.deep), at(BOa, BOs, yB), at(Ba, Bs, yB), along, 0, CORNICE.out);
      }
      // the front: a palace's or a palazzo's floors and windows on this wall
      if (!kind || !fronts) continue;
      const Aa = p[0] + da * t0, As = p[1] + ds * t0, Ba = p[0] + da * t1, Bs = p[1] + ds * t1;
      const foot = groundY((Aa + Ba) / 2, (As + Bs) / 2);
      // a party wall: another mass just outside it, whose eave the windows stay above
      let blank = -Infinity;
      for (const f of [0.2, 0.5, 0.8]) {
        const oa = Aa + (Ba - Aa) * f + N[k][0] * 1.2, os = As + (Bs - As) * f + N[k][1] * 1.2;
        for (const m of MAP_MASSES) {
          if (m === b || !inRing(oa, os, m.v, m.rings[0]) || m.rings.slice(1).some((r) => inRing(oa, os, m.v, r))) continue;
          blank = Math.max(blank, (m.ridge ?? foot + m.h) + 0.5);
        }
      }
      fronts.windows += front(kind, { a0: Aa, s0: As, a1: Ba, s1: Bs, na: N[k][0], ns: N[k][1], foot, free: free - CORNICE.deep, blank }, fronts.stone, fronts.glass);
    }
  }

  // the faces where the slab's edge cuts the building: along each side, the stretches that lie inside the outline
  // and outside its courtyards (the walls' crossings of the side, paired), closed from the ground to the roof
  const sides: [0 | 1, number, number, number, [number, number]][] = [
    [0, BOX.a0, BOX.s0, BOX.s1, [-1, 0]], [0, BOX.a1, BOX.s0, BOX.s1, [1, 0]],
    [1, BOX.s0, BOX.a0, BOX.a1, [0, -1]], [1, BOX.s1, BOX.a0, BOX.a1, [0, 1]],
  ];
  for (const [ax, c, lo, hi, n2] of sides) {
    const xs: number[] = [];
    for (let e = 0; e < E.length; e += 4) {
      const p = E[e + ax], q = E[e + 2 + ax];
      if (p > c === q > c) continue;
      const t = (c - p) / (q - p);
      xs.push(E[e + 1 - ax] + (E[e + 3 - ax] - E[e + 1 - ax]) * t);
    }
    xs.sort((x, y) => x - y);
    const nrm = dir(n2[0], n2[1]);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const w0 = Math.max(lo, xs[k]), w1 = Math.min(hi, xs[k + 1]);
      if (w1 - w0 < 0.01) continue;
      const pt = (w: number): [number, number] => (ax === 0 ? [c, w] : [w, c]);
      const steps = Math.max(1, Math.ceil((w1 - w0) / 1));
      for (let q = 0; q < steps; q++) {
        const [a0, s0] = pt(w0 + ((w1 - w0) * q) / steps), [a1, s1] = pt(w0 + ((w1 - w0) * (q + 1)) / steps);
        const y0 = T(a0, s0), y1 = T(a1, s1);
        quad(walls, at(a0, s0, groundY(a0, s0) - BURY), at(a1, s1, groundY(a1, s1) - BURY), at(a1, s1, y1), at(a0, s0, y0), nrm, w0 + ((w1 - w0) * q) / steps, w0 + ((w1 - w0) * (q + 1)) / steps);
      }
    }
  }
}

/** A roof's triangle, flat-shaded, facing up, its uv in metres across the slope (u) and down it (v), so the tiles'
 *  rows run along the contours and their covers down the fall, continuous over a plane. */
/** Where a roof triangle steeper than 60 degrees goes: it is a wall (a taller wing's flank or a court's side, as flown). */
let STEEP: Mesh | null = null;
function roofTri(m: Mesh, A: V3, B: V3, C: V3): void {
  const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-6) return;
  const sg = ny < 0 ? -1 / l : 1 / l;
  nx *= sg; ny *= sg; nz *= sg;
  if (ny < 0.5 && STEEP) m = STEEP;
  const h = Math.hypot(nx, nz);
  // down the slope (horizontal), and along the contour
  const dx = h > 0.02 ? nx / h : 0, dz = h > 0.02 ? nz / h : 1, cx = -dz, cz = dx;
  const stretch = 1 / Math.max(0.2, ny);
  const uv = (p: V3): [number, number] => [p[0] * cx + p[2] * cz, (p[0] * dx + p[2] * dz) * stretch];
  const i0 = m.vert(A, [nx, ny, nz], ...uv(A));
  m.vert(B, [nx, ny, nz], ...uv(B));
  m.vert(C, [nx, ny, nz], ...uv(C));
  m.tri(i0, i0 + 1, i0 + 2);
}

/** A shape turned about the y axis from a profile of radius, height pairs (bottom to top), faceted by band. */
function turned(profile: [number, number][], sides: number): Mesh {
  const m = new Mesh();
  for (let k = 0; k + 1 < profile.length; k++) {
    const [r0, y0] = profile[k], [r1, y1] = profile[k + 1];
    const l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / l, ny = -(r1 - r0) / l;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * 2 * Math.PI, a1 = ((i + 1) / sides) * 2 * Math.PI, am = (a0 + a1) / 2;
      const n: V3 = [nr * Math.cos(am), ny, nr * Math.sin(am)];
      const c = (r: number, a: number, y: number): V3 => [r * Math.cos(a), y, r * Math.sin(a)];
      const u0 = a0 * Math.max(r0, r1), u1 = a1 * Math.max(r0, r1);
      if (r0 < 1e-6) {
        const i0 = m.vert(c(0, am, y0), n, (u0 + u1) / 2, y0);
        m.vert(c(r1, a0, y1), n, u0, y1);
        m.vert(c(r1, a1, y1), n, u1, y1);
        m.tri(i0, i0 + 1, i0 + 2);
      } else if (r1 < 1e-6) {
        const i0 = m.vert(c(r0, a0, y0), n, u0, y0);
        m.vert(c(r0, a1, y0), n, u1, y0);
        m.vert(c(0, am, y1), n, (u0 + u1) / 2, y1);
        m.tri(i0, i0 + 1, i0 + 2);
      } else {
        const i0 = m.vert(c(r0, a0, y0), n, u0, y0);
        m.vert(c(r0, a1, y0), n, u1, y0);
        m.vert(c(r1, a1, y1), n, u1, y1);
        m.vert(c(r1, a0, y1), n, u0, y1);
        m.quad(i0, i0 + 1, i0 + 2, i0 + 3);
      }
    }
  }
  return m;
}

/** The two trees, one metre high (set down at each tree's height): [trunk, crown] for a round crown and for an
 *  umbrella pine. A round crown is 0.72 of its height across, a pine's umbrella 0.84. */
const TREES: { name: string; trunk: [number, number][]; crown: [number, number][]; sides: number }[] = [
  { name: 'round', trunk: [[0.03, -0.1], [0.022, 0.42]], crown: [[0, 0.3], [0.2, 0.33], [0.33, 0.48], [0.36, 0.66], [0.3, 0.86], [0.16, 0.98], [0, 1]], sides: 9 },
  { name: 'pine', trunk: [[0.028, -0.1], [0.018, 0.74]], crown: [[0, 0.71], [0.3, 0.69], [0.42, 0.77], [0.38, 0.88], [0.22, 0.97], [0, 1]], sides: 11 },
];

export function buildContext(): Parts {
  const walls = new Mesh(), roofs = new Mesh(), lawn = new Mesh();
  const fronts = { stone: new Mesh(), glass: new Mesh(), windows: 0 };
  for (const b of MAP_MASSES) mass(b, walls, roofs, fronts);

  // the gardens: 5 cm over the paving, each a hair over the last so that two the map overlaps do not lie in one plane
  MAP_GARDENS.forEach((g, n) => {
    const lift = 0.05 + n * 0.002;
    const y = (a: number, s: number) => groundY(a, s) + lift;
    for (let k = 0; k < g.t.length; k += 3) {
      const i = g.t[k] * 2, j = g.t[k + 1] * 2, l = g.t[k + 2] * 2;
      const tri = inBox([g.v[i], g.v[i + 1], g.v[j], g.v[j + 1], g.v[l], g.v[l + 1]]);
      if (tri.length) fan(lawn, tri, y);
    }
  });

  const parts: Parts = [
    toPart('context.wall', 'plaster', walls),
    toPart('context.roof', 'tile', roofs),
    toPart('context.garden', 'garden', lawn, { castShadow: false }),
    toPart('context.front.stone', 'travertine', fronts.stone),
    toPart('context.front.glass', 'opening', fronts.glass, { castShadow: false }),
  ];

  // the trees, each kind one shape set down at every mapped point of that kind, turned by its place
  TREES.forEach((tree, kind) => {
    const ms: number[] = [];
    for (let k = 0; k < MAP_TREES.length; k += 4) {
      if (MAP_TREES[k + 2] !== kind) continue;
      const a = MAP_TREES[k], s = MAP_TREES[k + 1], h = MAP_TREES[k + 3];
      const [x, z] = site(a, s);
      const turn = (a * 0.37 + s * 0.61) % (2 * Math.PI), c = Math.cos(turn) * h, sn = Math.sin(turn) * h;
      ms.push(c, 0, -sn, 0, 0, h, 0, 0, sn, 0, c, 0, x, groundY(a, s), z, 1);
    }
    if (!ms.length) return;
    const instances = new Float32Array(ms);
    parts.push(toPart(`context.tree.${tree.name}.crown`, 'garden', turned(tree.crown, tree.sides), { instances }));
    parts.push(toPart(`context.tree.${tree.name}.trunk`, 'bronze', turned(tree.trunk, 6), { instances }));
  });
  return parts;
}
