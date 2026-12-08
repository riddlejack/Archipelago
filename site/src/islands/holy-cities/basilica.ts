// St Peter's Basilica below the dome, as masses: Michelangelo's body with its three apses and Maderno's nave, the
// giant order all round, the roofs and what stands on them, the base the drum rises from. The façade, the steps and
// the two corridors are in basilica-front.ts; the tools in basilica-kit.ts. Plain buffers (types.ts), no renderer.
// Tonight's scope is the masses (the director's ruling): right in plan, height, proportion and silhouette. Nothing
// here is carved, and every figure not from a source is under ESTIMATED. (October 8, second pass: the façade has
// its own module, facade.ts, built to be seen from the orbit's nearest; the giant order's bases and capitals are
// turned profiles in basilica-kit.ts; the figures are figures.ts's.)
//
// DRAWN FROM WHAT
//  - The plan: OpenStreetMap's footprint (way 244159210, data/plan.json), set out again as one outline that is its
//    own mirror image about the basilica's axis (basilica-kit.ts BAS_TURN): straight runs between the map's corners
//    (jogs under 1.5 m merged), the three apses as arcs fitted to the map's points (north and south: radius 19.3 m
//    about a point 59.2 m off the axis and 0.5 m west of the dome's; west: 19.5 m about a point 61 m west). Where
//    the map's north and south sides differ, the mean is taken.
//    Checked against the map (October 8, 2026): along the map's outline the model's lies at a median 0.8 m, nine
//    tenths within 2.5 m, 60 percent within 1 m; the misses are the map's own lopsidedness and the merged jogs.
//    The bridge to the sacristy on the south side, which the map draws into the footprint (13 m out), is not built.
//  - The heights: the order is the façade's (published.ts FACADE, the Vatican: columns 27.48 m, 45.5 m to the top
//    of the balustrade), carried round the body at the same levels, as the building has it. The roofs' ridge is
//    put where the dome module's plain base begins (49.25 m: the foot of Letarouilly's cut of the drum's footing,
//    47.05 to 47.95 m in the lab's _holy-cities-dome-data.ts 'footR', lifted as dome.ts lifts it).
//  - The roofscape: Jack's frame DSC_7159 from the lantern's walkway (the eye 108.15 m above the floor, the
//    optical axis 18 degrees below level, fitted on the façade's balustrade): the nave's tiled roof ending in a
//    gable against the façade's block, a low wall between it and the terrace, the two small lantern cupolas at its
//    foot 21 to 22 m either side of the axis, the long hipped grey roof behind the façade's attic and the walk
//    between it and the balustrade (basilica-front.ts).
//
// SOURCES
//  1. OpenStreetMap, (c) OpenStreetMap contributors, ODbL: data/plan.json (way 244159210 the basilica; 149240100
//     the base under the drum; 422977134 and 422977135 the two minor domes' octagons).
//  2. The Vatican, "St. Peter's Basilica, augmented reality", facciata-basilica (published.ts FACADE).
//  3. Letarouilly and Simil, "Le Vatican et la basilique de Saint-Pierre de Rome", 1882, pl. 7 and 22, through
//     site/src/pages/lab/_holy-cities-dome-data.ts (RULED 'footR'; not opened again for this model).
//  4. Jack's frames DSC_7159 (the roofs) and DSC_7194 (the Gregoriana's cross at the frame's edge), measured in a
//     scratch folder; no pixel of them is in the model.
//  5. Wikipedia, "St. Peter's Basilica" and the Italian "Basilica di San Pietro in Vaticano" (read October 8,
//     2026): the nave 26 m wide inside and about 45 to 46 m high. Neither gives the exterior's order, the attic,
//     the minor domes or the roofs. NO MEASURED ELEVATION OF THE EXTERIOR WAS FOUND IN THE TIME: see ESTIMATED.
//
// ESTIMATED (not from a source; each said once)
//  - BAS_TURN (basilica-kit.ts).
//  - LEVELS: how the 18.02 m between the columns' top and the balustrade's top divide (entablature 5.65 m, attic
//    9.55 m with its cornice, balustrade 1.6 m): basilica-order.ts (version 5, November 29, 2026); the plinth under
//    the body down to the paving; the body's parapet 1 m.
//  - The bays: pilasters 2.77 m wide (the façade's column) standing 0.45 m off the wall, one 1.9 m from each
//    corner and the rest dividing a run evenly at about 9.4 m; each apse as three wide bays and two narrow ones
//    between coupled pilasters. Michelangelo's rhythm in kind, not his measured spacing. Window and niche sizes.
//  - ROOF: the terrace at the attic cornice's top (43.9 m); the nave's and the arms' upper walls 14.3 m either
//    side of their axes (DSC_7159: 13.7 and 15.0 m at the frame's foot) and 1.7 m high; the pitch.
//  - The base under the drum: the map's octagon (faces 32.2 m from the axis), its top at 49.25 m.
//  - The two minor domes (the Gregoriana north, the Clementina south): on the map's octagons (19.3 m across,
//    centred 37.5 m east and 37.3 m off the axis), every height: 30.3 m from the terrace to the cross's top, which
//    is DSC_7194's Gregoriana cross at about 74 m above the floor through dome.ts's fitted eye. The map also
//    draws domes over the two western corner chapels; none is built here (I know of no outer dome there and
//    could not check it tonight).
//  - The six aisle lanterns: the first pair from DSC_7159 (107 m east, 21.5 m off the axis, 5 m across), the
//    others at a bay of 23.5 m.

import { AXIS_BEARING, bearing } from './frame';
import { groundY } from './levels';
import { bakeShelter } from './occlusion';
import { carveShelter } from './figures';
import { FACADE } from './published';
import type { Parts } from './types';
import { Mesh, awayFrom, ball, box, lathe, matRotY, matTranslate, polygon, prism, sweepPlan, toPart, wall, type Mat4, type P2 } from './geom';
import { Run, SETB, arcPts, instances, joined, lanternCupola, mirror, pilaster, ribbon, sheet } from './basilica-kit';
import { ENTABLATURE, LEVELS, PLINTH, atticCornice, bays } from './basilica-order';
import { buildFront } from './basilica-front';

const RAD = Math.PI / 180;
const L = LEVELS;

/** The nave's and the arms' upper walls: half the width across. */
export const VESSEL = 14.3;
/** The apses: centre (east, south) and radius; the south one, the north is its mirror. */
const APSE = { u: -0.5, v: 59.2, r: 19.3 };
const WEST = { u: -61, r: 19.5 };

/** The body's outline as smooth runs, from the façade block's back on the south side, west round the apse, and
 *  back along the north side. */
function outline(arcStep = 3): P2[][] {
  const S = arcPts(APSE.u, APSE.v, APSE.r, 9, 171, arcStep);
  const south: (P2 | P2[])[] = [[118.5, 38], [76, 38], [76, 49], [54.5, 49], [54.5, 53.4], [43.2, 53.4], [43.2, 51.2], [33, 51.2], [31.5, 55], S, [-32, 56.5], [-33.2, 53.8], [-55.3, 53.8], [-55.3, 31.2], [-58.5, 31.2], [-66.6, 20.5]];
  const runs: P2[][] = [];
  let last: P2 | null = null;
  for (const q of south) {
    if (Array.isArray(q[0])) { const a = q as P2[]; if (last) runs.push([last, a[0]]); runs.push(a); last = a[a.length - 1]; }
    else { if (last) runs.push([last, q as P2]); last = q as P2; }
  }
  const W = arcPts(WEST.u, 0, WEST.r, 112, 248, arcStep);
  runs.push([last!, W[0]]);
  return [...runs, W, ...runs.slice().reverse().map(mirror)];
}

/** One arm of the cross above the terrace, built along +x from x0 to x1: its low walls, its tiled slopes, and at
 *  x1 either the half cone over an apse or a gable. */
function arm(x0: number, x1: number, apse: boolean): { stone: Mesh; tile: Mesh } {
  const W = VESSEL, T = L.terrace - 0.2, E = L.eaves, R = L.ridge;
  const stone = new Mesh(), tile = new Mesh();
  for (const s of [-1, 1]) {
    stone.add(sheet([[x0, T, s * W], [x1, T, s * W], [x1, E, s * W], [x0, E, s * W]], [0, 0, s]));
    tile.add(sheet([[x0, E, s * W], [x1, E, s * W], [x1, R, 0], [x0, R, 0]], [0, 1, s * 0.3]));
  }
  if (apse) {
    const at = matTranslate(x1, 0, 0);
    stone.add(lathe([[W, T], [W, E]], { from: -Math.PI / 2, to: Math.PI / 2, segments: 24 }), at);
    tile.add(lathe([[W, E], [0.02, R]], { from: -Math.PI / 2, to: Math.PI / 2, segments: 24 }), at);
  } else stone.add(sheet([[x1, T, -W], [x1, T, W], [x1, E, W], [x1, R, 0], [x1, E, -W]], [1, 0, 0]));
  return { stone, tile };
}

/** A minor dome, standing on the terrace at its own axis: the octagon, the drum with its eight piers and windows,
 *  the lead shell, the lantern, the ball and the cross. */
function minorDome(): { stone: Mesh; lead: Mesh; dark: Mesh; gilt: Mesh } {
  const stone = new Mesh(), dark = new Mesh(), gilt = new Mesh();
  const oct: P2[] = [];
  for (let k = 0; k < 8; k++) { const a = (22.5 + 45 * k) * RAD; oct.push([10.45 * Math.cos(a), 10.45 * Math.sin(a)]); }
  stone.add(prism(oct, [0, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0], -0.2, 3.6));
  stone.add(lathe([[8.9, 3.6], [8.9, 4.3], [8.2, 4.6], [8.2, 12.4], [8.45, 12.4], [8.45, 13.4], [9.1, 13.9], [9.1, 14.2], [8.3, 14.3], [8.3, 15.6], [8.6, 15.7], [8.6, 16.0], [8.0, 16.05]], { segments: 40, crease: 35 }));
  for (let k = 0; k < 8; k++) {
    stone.add(box(8.1, 4.6, -0.8, 8.95, 12.4, 0.8, ['x-', 'y-']), matRotY((22.5 + 45 * k) * RAD));
    dark.add(wall(8.24, -0.15, 0.15, 6.2, 11.2), matRotY(45 * k * RAD));
  }
  const shell: P2[] = [];
  for (let q = 0; q <= 12; q++) { const a = (q / 12) * 80 * RAD; shell.push([8.0 * Math.cos(a), 16.05 + 8.2 * Math.sin(a)]); }
  const lead = lathe(shell, { segments: 40, crease: 40 });
  stone.add(lathe([[1.9, 23.9], [1.9, 24.4], [1.45, 24.5], [1.45, 27.0], [1.85, 27.1], [1.85, 27.5], [1.2, 27.8], [0.25, 29.0]], { segments: 16, crease: 35 }));
  gilt.add(ball(0.42, 29.3, 10, 6));
  gilt.add(box(-0.05, 29.6, -0.05, 0.05, 30.3, 0.05));
  gilt.add(box(-0.05, 29.95, -0.3, 0.05, 30.05, 0.3));
  return { stone, lead, dark, gilt };
}

export function buildBasilica(): Parts {
  const stone = new Mesh(), dark = new Mesh(), tile = new Mesh(), lead = new Mesh(), gilt = new Mesh();
  const runs = outline().map((l) => new Run(l));
  const stand: Mat4[] = [];
  for (const run of runs) {
    const b = bays(run);
    ribbon(run, 0, L.order, b.order, stone, dark);
    ribbon(run, L.atticFoot, L.atticCornice, b.attic, stone, dark);
    for (const s of b.pil) stand.push(run.stand(s));
  }
  const line = joined(runs.map((r) => r.line));
  for (const [prof, y] of [[PLINTH, -1], [ENTABLATURE, 30], [atticCornice(L.parapet), 44]] as [P2[], number][]) stone.add(awayFrom(sweepPlan(prof, line), [0, y, 0]));

  // the terrace, and the cross that rises from it
  tile.add(polygon(joined(outline(9)), [0, L.terrace, 0], [1, 0, 0], [0, 0, 1], true));
  for (const [a, x0, x1, apse] of [[0, 30, 120, false], [-90, 30, APSE.v, true], [90, 30, APSE.v, true], [180, 30, -WEST.u, true]] as [number, number, number, boolean][]) {
    const m = arm(x0, x1, apse), turn = matRotY(a * RAD);
    stone.add(m.stone, turn);
    tile.add(m.tile, turn);
  }
  // the base the drum stands on
  const oct: P2[] = [[32.2, -15.6], [32.2, 15.6], [15.6, 32.2], [-15.6, 32.2], [-32.2, 15.6], [-32.2, -15.6], [-15.6, -32.2], [15.6, -32.2]];
  stone.add(prism(oct, [0, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0], L.terrace - 0.2, L.ridge));
  // the two minor domes
  const md = minorDome();
  for (const s of [-1, 1]) {
    const at = matTranslate(37.5, L.terrace, s * 37.3);
    stone.add(md.stone, at); lead.add(md.lead, at); dark.add(md.dark, at); gilt.add(md.gilt, at);
  }
  // the aisles' lanterns
  const lc = lanternCupola(2.5);
  const lcAt: Mat4[] = [];
  for (const u of [107, 83.5, 60]) for (const s of [-1, 1]) lcAt.push(matTranslate(u, L.terrace, s * 21.5));

  const parts: Parts = [
    toPart('basilica.body', 'travertine', stone, { matrix: SETB }),
    toPart('basilica.body.opening', 'opening', dark, { matrix: SETB, glow: 1 }),
    toPart('basilica.pilaster', 'travertine', pilaster(FACADE.column.diameter, L.order, 0.45, false, L.base), { instances: instances(SETB, stand) }),
    toPart('basilica.roof.tile', 'tile', tile, { matrix: SETB }),
    toPart('basilica.roof.lead', 'lead', lead, { matrix: SETB }),
    toPart('basilica.roof.gilt', 'gilt', gilt, { matrix: SETB, castShadow: false }),
    toPart('basilica.lantern', 'travertine', lc.stone, { instances: instances(SETB, lcAt) }),
    toPart('basilica.lantern.cap', 'lead', lc.lead, { instances: instances(SETB, lcAt) }),
  ];
  const all = [...parts, ...buildFront()];
  // the stone's shelter (occlusion.ts): the body, the façade and the corridors as one building standing on the
  // square's ground; a pilaster stands against its wall, a column a little off it, a baluster between its plinth
  // and its rail
  const [ax, az] = bearing(AXIS_BEARING);
  bakeShelter(all, (x, z) => groundY(x * ax + z * az, z * ax - x * az), (name) =>
    name.endsWith('pilaster') ? (x, y) => x < 0 || y < 0 : name.endsWith('column') ? (x, y) => x < -0.95 || y < 0 : name.endsWith('baluster') ? (_x, y) => y < 0 || y > 1 : (_x, y) => y < -0.03);
  // (the figures' carving holds its own hollows, finer than the grid: figures.ts)
  for (const q of all) if (q.name.startsWith('basilica.figure.') || q.name.startsWith('basilica.corridor.saint.')) carveShelter(q);
  // (a flight of steps is all inside corners at this grain; trodden and washed, it keeps little of it)
  for (const q of all) if (q.name === 'basilica.steps' && q.soot) for (let k = 0; k < q.soot.length; k++) q.soot[k] *= 0.5;
  return all;
}

