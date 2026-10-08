// ROUND TWO (October 8, a6): the neighbours as architecture. No surface of the survey is drawn. Each building is split
// into wings by the PST LiDAR (regions of one roof level, traced square to its walls; courts and light wells the map
// does not draw are found where the survey sees the ground), and each wing is a level box with planar walls on its
// footprint's edges up to its own eave, a cornice, and a clean roof fitted to the LiDAR: a hip, a gable, or a flat
// terrace with a parapet, whichever fits with the least error (pipeline/holy_cities_neighbours.py, its docstring the
// method; the fit's RMS per wing is in context-map.ts and printed by data/build-context.py). Steps between wings and
// party walls over a lower neighbour are walls of their own; gables rise to the roof's section. Every block with a
// style record (neighbours-style.ts: the palaces, the palazzi, the Borgo, the Sistine) is built with its own front
// (neighbours-front.ts: its openings cut through the wall, glass, casements, surrounds, heads, shutters, doors) and its
// own cornice, and its plaster as photographed goes to occlusion.ts PLASTER. The paragraphs below describe night one's masses: the outlines, the
// heights where the survey has none (the strip west of along -376), the gardens and the trees still hold.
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
//  - CORNICE: 0.45 m out, 0.7 m deep, for a mass without a style record (a block with one takes its record's).
//  - The trees' shapes and proportions, and the rule above for kind and height where the map names no species.
//  - A floor of 4 m and a plinth of 1 m where only the map's `building:levels` is known.
import { SLAB, site } from './frame';
import { Mesh, toPart, type V3 } from './geom';
import { groundY } from './levels';
import { MAP_GARDENS, MAP_MASSES, MAP_TREES, type MapMass } from './context-map';
import { front, type FrontMeshes } from './neighbours-front';
import { plasters, styleOf } from './neighbours-style';
import { PLASTER } from './occlusion';
import type { Parts } from './types';

/** How far inside the slab's edge the masses are cut, so their cut faces do not lie in the border's plane. */
const EDGE = 0.02;
const BOX = { a0: SLAB.a0 + EDGE, a1: SLAB.a1 - EDGE, s0: SLAB.s0 + EDGE, s1: SLAB.s1 - EDGE };
/** The cornice of a mass without a style record (a palace's or a palazzo's is its record's: neighbours-style.ts). */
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

/** One building, wing by wing (context-map.ts Wing, pipeline/holy_cities_neighbours.py): each wing's walls level and
 *  planar on its footprint's edges up to its eave, its cornice, its gables, its parapet where its roof is a terrace,
 *  the steps between wings, the party walls over a lower neighbour, the faces where the slab cuts it, and its roof as
 *  the planar facets fitted to the LiDAR. */
function mass(b: MapMass, walls: Mesh, roofs: Mesh, terraces: Mesh, fronts: (FrontMeshes & { windows: number }) | null): void {
  let ground = 0, count = 0;
  for (const ring of b.rings) for (const i of ring) {
    ground += groundY(Math.min(BOX.a1, Math.max(BOX.a0, b.v[i * 2])), Math.min(BOX.s1, Math.max(BOX.s0, b.v[i * 2 + 1])));
    count++;
  }
  let seed = 0;
  for (let k = 0; k < b.id.length; k++) seed = (seed * 31 + b.id.charCodeAt(k)) % 1000003;
  b.wings.forEach((w, wi) => {
    const E = w.e ?? ground / count + b.h;
    const st = styleOf(b.id, w.e);
    // the roof's facets: planes, each y = E + c + ga * along + gs * south
    for (const f of w.f) {
      const flat = f.y[1] === 0 && f.y[2] === 0;
      const y = (a: number, s: number) => E + f.y[0] + f.y[1] * a + f.y[2] * s;
      for (let k = 0; k < f.t.length; k += 3) {
        const p = [f.t[k], f.t[k + 1], f.t[k + 2]].map((i) => at(f.v[i * 2], f.v[i * 2 + 1], y(f.v[i * 2], f.v[i * 2 + 1])));
        roofTri(flat ? terraces : roofs, p[0], p[1], p[2]);
        // under a pitched roof, a level deck at the eave, so that where two planes of the fit do not quite meet (a jog
        // of the plan the roof was laid out without) the gap shows roof, never the ground through it
        if (!flat) roofTri(roofs, ...([f.t[k], f.t[k + 1], f.t[k + 2]].map((i) => at(f.v[i * 2], f.v[i * 2 + 1], E - 0.08)) as [V3, V3, V3]));
      }
    }
    let u = 0;
    w.w.forEach((r, ri) => {
      const [a0, s0, a1, s1] = r.e;
      const da = a1 - a0, ds = s1 - s0, len = Math.hypot(da, ds);
      if (len < 0.02) return;
      const na = ds / len, ns = -da / len; // outward (the wing on the left, seen with south up)
      const nrm = dir(na, ns), along = dir(da / len, ds / len);
      const u0 = u, u1 = (u += len);
      const prof = r.p ?? null;
      if (r.k === 'cut') {
        // the slab's cut: from under the paving to the roof's section
        const pts: [number, number][] = prof && prof.length >= 4 ? [] : [[0, r.y ?? 0], [len, r.y ?? 0]];
        if (prof && prof.length >= 4) for (let k = 0; k < prof.length; k += 2) pts.push([prof[k], prof[k + 1]]);
        for (let k = 0; k + 1 < pts.length; k++) {
          const [ta, ya] = pts[k], [tb, yb] = pts[k + 1];
          if (tb - ta < 0.005) continue;
          const A = [a0 + (da * ta) / len, s0 + (ds * ta) / len], B = [a0 + (da * tb) / len, s0 + (ds * tb) / len];
          quad(walls, at(A[0], A[1], groundY(A[0], A[1]) - BURY), at(B[0], B[1], groundY(B[0], B[1]) - BURY), at(B[0], B[1], E + yb), at(A[0], A[1], E + ya), nrm, u0 + ta, u0 + tb);
        }
        return;
      }
      const top = E + (r.y ?? 0);
      const foot0 = r.b == null ? groundY(a0, s0) - BURY : E + r.b, foot1 = r.b == null ? groundY(a1, s1) - BURY : E + r.b;
      const flatWing = w.r === 'flat';
      // the cornice: a block's own (its style record), a plain one, or a coping on a terrace's parapet
      const cornice = st ? st.cornice : CORNICE;
      const cd = flatWing ? 0.35 : cornice.deep, co = flatWing ? 0.12 : cornice.out;
      // the wall, up to the cornice's underside: a block with a style record (neighbours-style.ts) built whole with
      // its front (its openings cut through it; a party wall over a neighbour's roof takes windows where it stands six
      // metres or more over it), any other a plain face
      if (st && fronts && len >= 4) {
        const foot = groundY((a0 + a1) / 2, (s0 + s1) / 2);
        fronts.windows += front(st, {
          a0, s0, a1, s1, na, ns, foot, foot0, foot1, free: top - cd,
          onRoof: r.b != null, blank: r.k === 'party' && top - cd - (E + (r.b ?? 0)) < 6, street: r.b == null, u0, seed: seed + wi * 97 + ri * 13,
        }, fronts);
      } else {
        quad(walls, at(a0, s0, foot0), at(a1, s1, foot1), at(a1, s1, top - cd), at(a0, s0, top - cd), nrm, u0, u1);
      }
      // the cornice, carried past both ends so the corners close; each run a hair higher than the last so that two
      // cornices crossing at a corner do not share a plane. Under the corona a fascia (the bed moulding and frieze,
      // drawn as one step) a third as far out; a parapet's coping is one step.
      const lift = ((wi * 31 + ri) % 7) * 0.003;
      const ea = da / len, es = ds / len;
      const yb = top - cd + lift, yt = top + lift, ym = flatWing ? yb : top - cd * 0.55 + lift;
      const ledge = (o: number, y0: number, y1: number) => {
        const Aa = a0 - ea * o, As = s0 - es * o, Ba = a1 + ea * o, Bs = s1 + es * o;
        const AO = [Aa + na * o, As + ns * o], BO = [Ba + na * o, Bs + ns * o];
        quad(walls, at(Aa, As, y0), at(Ba, Bs, y0), at(BO[0], BO[1], y0), at(AO[0], AO[1], y0), [0, -1, 0], u0, u1);
        quad(walls, at(AO[0], AO[1], y0), at(BO[0], BO[1], y0), at(BO[0], BO[1], y1), at(AO[0], AO[1], y1), nrm, u0, u1);
        quad(walls, at(Aa, As, y0), at(AO[0], AO[1], y0), at(AO[0], AO[1], y1), at(Aa, As, y1), [-along[0], 0, -along[2]], 0, o);
        quad(walls, at(Ba, Bs, y0), at(BO[0], BO[1], y0), at(BO[0], BO[1], y1), at(Ba, Bs, y1), along, 0, o);
        return { Aa, As, Ba, Bs, AO, BO };
      };
      if (!flatWing) ledge(co * 0.35, yb, ym);
      const { Aa, As, Ba, Bs, AO, BO } = ledge(co, ym, yt);
      const AI = [Aa - na * 0.5, As - ns * 0.5], BI = [Ba - na * 0.5, Bs - ns * 0.5];
      // its top runs back over the wall's thickness (0.5 m), so a cornice or a coping seen from above is a band
      quad(walls, at(AO[0], AO[1], yt), at(BO[0], BO[1], yt), at(BI[0], BI[1], yt), at(AI[0], AI[1], yt), [0, 1, 0], u0, u1);
      // a terrace's parapet: its inner face, down to the terrace
      if (flatWing) quad(walls, at(AI[0], AI[1], E - 0.05), at(BI[0], BI[1], E - 0.05), at(BI[0], BI[1], yt), at(AI[0], AI[1], yt), [-nrm[0], 0, -nrm[2]], u0, u1);
      // a gable: the wall carried up to the roof's section where it rises over the eave
      if (prof && prof.length >= 4) {
        for (let k = 0; k + 3 < prof.length; k += 2) {
          const ta = prof[k], tb = prof[k + 2], ya = E + prof[k + 1], yz = E + prof[k + 3];
          if (tb - ta < 0.005 || (ya <= top + 0.01 && yz <= top + 0.01)) continue;
          const A = [a0 + (da * ta) / len, s0 + (ds * ta) / len], B = [a0 + (da * tb) / len, s0 + (ds * tb) / len];
          quad(walls, at(A[0], A[1], top - 0.05), at(B[0], B[1], top - 0.05), at(B[0], B[1], Math.max(top, yz)), at(A[0], A[1], Math.max(top, ya)), nrm, u0 + ta, u0 + tb);
        }
      }
    });
  });
}

/** A roof's triangle, flat-shaded, facing up, its uv in metres across the slope (u) and down it (v), so the tiles'
 *  rows run along the contours and their covers down the fall, continuous over a plane. */
function roofTri(m: Mesh, A: V3, B: V3, C: V3): void {
  const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-6) return;
  const sg = ny < 0 ? -1 / l : 1 / l;
  nx *= sg; ny *= sg; nz *= sg;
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
  // each mass's plaster as photographed (neighbours-style.ts), for the ground's bake to paint (occlusion.ts)
  for (const [id, c] of plasters()) PLASTER.set(id, c);
  const walls = new Mesh(), roofs = new Mesh(), terraces = new Mesh(), lawn = new Mesh();
  const fronts = { wall: walls, stone: new Mesh(), glass: new Mesh(), green: new Mesh(), brown: new Mesh(), windows: 0 };
  for (const b of MAP_MASSES) mass(b, walls, roofs, terraces, fronts);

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
    toPart('context.roof.terrace', 'tile', terraces),
    toPart('context.garden', 'garden', lawn, { castShadow: false }),
    toPart('context.front.stone', 'travertine', fronts.stone),
    toPart('context.front.glass', 'opening', fronts.glass, { castShadow: false }),
    toPart('context.front.shutter.green', 'garden', fronts.green, { castShadow: false }),
    toPart('context.front.shutter.brown', 'garden', fronts.brown, { castShadow: false }),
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
