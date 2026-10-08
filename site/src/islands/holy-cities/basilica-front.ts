// St Peter's from the square: Maderno's façade and the block behind it, the sagrato and the steps with Peter and
// Paul at their foot, and Bernini's two straight corridors. Masses (see basilica.ts for tonight's scope and for
// the sources); the façade is set out to the Vatican's figures (published.ts FACADE).
//
// DRAWN FROM WHAT
//  - The façade: 116 m wide and 45.5 m to the top of the balustrade; eight columns 27.48 m high and 2.77 m
//    across; the pediment 30 m long and 7.5 m high; thirteen figures 5.65 m (the Redeemer 6 m) (the Vatican).
//    Where the columns and the figures stand along it: OpenStreetMap's eight column dots and thirteen statue
//    points (data/plan.json), made symmetrical about the basilica's axis: columns 5.41, 12.39, 16.86 and 27.08 m
//    either side; figures over them and at 38.7 and 55.4 m (the map's fifth pair averages 40.1 m; DSC_7159 has it at 38.7). The bays between and what each holds (five entrances,
//    the windows over them, the niche bays, the arches at the ends under the clocks) are read off Jack's frame
//    DSC_6834; the clocks' place (47.9 m either side) and size, the hipped roof behind the attic and the walk
//    along the balustrade off DSC_7159.
//  - The block: the map's (ways 244168917 and 244159210): 18 m deep behind the façade's line.
//  - The steps: from the floor down to levels.ts STEPS_FOOT_Y at 150 m west of the obelisk.
//  - The corridors: the map's outlines (ways 255907697, the Braccio di Costantino, north; 246418139, the Braccio
//    di Carlo Magno, south) and its height for them, 17 m, standing on the square's rise (levels.ts) and rising
//    with it at the same 3 percent all the way to the façade, so their cornices rake as the real ones do. They
//    stop square at the map's eastern corners, where the hemicycles begin.
//
// ESTIMATED (not from a source)
//  - every opening's size and level; the pilasters' places beyond the columns (35.5, 50.3 and 56.3 m); how far the
//    middle four columns and their wall stand forward (0.9 m) and the columns off the wall; the entablature's
//    reach; the pediment's depth; the figures' pedestals; the clocks (6.4 m wide, 8.9 m high over the terrace);
//  - the roof behind the attic: 11 m by 74 m, its ridge 3 m over its eaves; lead (grey in the frame);
//  - the sagrato 14 m deep and the flight below it in 25 steps, 106 m wide; Peter and Paul 5.55 m (Wikipedia,
//    "St. Peter's Basilica") on pedestals 4.6 m high, 33 m either side of the axis: their place is a guess;
//  - the corridors' bays (about 9.6 m, coupled pilasters, one window each), their entablature and balustrade
//    within the 17 m, and that figures stand in pairs over the pilasters on the square's side (the map has them
//    in pairs there, 3.1 m being the colonnade's figure).

import { AXIS_BEARING } from './frame';
import { RETTA } from './levels';
import { COLONNADE, FACADE, RISE } from './published';
import type { Parts } from './types';
import { Mesh, awayFrom, box, matMul, matRotY, matScale, matTranslate, polygon, prism, sweepPlan, toPart, type Mat4, type P2 } from './geom';
import { Run, SETB, column, figure, instances, joined, pilaster, ribbon, sheet, type Hole } from './basilica-kit';
import { ENTABLATURE, LEVELS as L, PLINTH, atticCornice, bays } from './basilica-order';

const RAD = Math.PI / 180;
/** The façade's wall, metres east of the dome's axis; the middle part stands `FWD` further forward. */
const F = 135.6, FWD = 0.9, MID = 14.6, HALF = FACADE.width / 2, BACK = 118.5;
const COLUMNS = [5.41, 12.39, 16.86, 27.08];
const FIGURES = [0, 5.41, 12.39, 16.86, 27.08, 38.7, 55.4];
const CLOCK = 47.9;
/** The entablature where it rides over the columns. */
const FRONT_ENT: P2[] = [[0, L.order], [1.95, L.order], [1.95, 29.3], [2.05, 29.3], [2.05, 31.2], [2.2, 31.2], [2.4, 31.5], [3.3, 32.3], [3.5, 32.9], [3.5, L.entablature], [0, L.atticFoot]];

/** The front's bays: centre (metres from the axis), then the entrance, the window and the attic window as
 *  [half-width, foot, head]. A niche where the third number of `low` is negative. */
const BAYS: { v: number; low: [number, number, number]; niche?: boolean; win: [number, number, number]; attic: number }[] = [
  { v: 0, low: [2.7, 0, 11.5], win: [2.1, 15.5, 22.6], attic: 1.6 },
  { v: 8.9, low: [1.7, 0, 8.6], win: [1.4, 15.5, 22], attic: 1.3 },
  { v: 21.97, low: [2.6, 0, 11.5], win: [1.6, 15.5, 22.6], attic: 1.3 },
  { v: 31.3, low: [1.1, 3, 9.5], niche: true, win: [1.1, 16, 21.5], attic: 1.1 },
  { v: 42.9, low: [3.1, 0, 12.5], win: [1.6, 16, 22.6], attic: 1.3 },
];

function facade(stone: Mesh, dark: Mesh, tile: Mesh, lead: Mesh): { pil: Mat4[]; col: Mat4[]; fig: Mat4[] } {
  const pts: P2[] = [[BACK, -38], [BACK, -HALF], [F, -HALF], [F, -MID], [F + FWD, -MID], [F + FWD, MID], [F, MID], [F, HALF], [BACK, HALF], [BACK, 38]];
  const runs = pts.slice(1).map((p, k) => new Run([pts[k], p]));
  const pil: Mat4[] = [];
  runs.forEach((run, k) => {
    let order: Hole[] = [], attic: Hole[] = [];
    if (k === 2 || k === 4 || k === 6) {
      const v0 = run.line[0][1];
      for (const b of BAYS) for (const s of b.v ? [-1, 1] : [1]) {
        const c = s * b.v - v0;
        if (c < 1 || c > run.L - 1) continue;
        order.push({ s0: c - b.low[0], s1: c + b.low[0], y0: b.low[1], y1: b.low[2], depth: b.niche ? 0.7 : 3.5, niche: b.niche });
        order.push({ s0: c - b.win[0], s1: c + b.win[0], y0: b.win[1], y1: b.win[2] });
        // (the pediment stands in front of the attic over the middle three bays: no window shows there)
        if (b.v > FACADE.pediment.length / 2) attic.push({ s0: c - b.attic, s1: c + b.attic, y0: 36, y1: 40.8, depth: 0.6 });
      }
      if (k !== 4) for (const v of [35.5, 50.3, 56.3]) pil.push(run.stand((k === 2 ? -v : v) - v0));
    } else if (k !== 3 && k !== 5) {
      const b = bays(run);
      order = b.order; attic = b.attic;
      for (const s of b.pil) pil.push(run.stand(s));
    }
    ribbon(run, 0, L.order, order, stone, dark);
    ribbon(run, L.atticFoot, L.atticCornice, attic, stone, dark);
  });
  const inside: [number, number, number] = [127, 30, 0];
  // the mouldings: the deep entablature across the front and a little way round each corner, the body's elsewhere
  const front: P2[] = [[F - 2.5, -HALF], ...pts.slice(2, 8), [F - 2.5, HALF]];
  stone.add(awayFrom(sweepPlan(FRONT_ENT, front), inside));
  for (const s of [-1, 1]) {
    stone.add(sheet([[F - 2.5, L.order, s * HALF], [F - 2.5, L.order, s * (HALF + 3.5)], [F - 2.5, L.entablature, s * (HALF + 3.5)], [F - 2.5, L.entablature, s * HALF]], [-1, 0, 0]));
    const side: P2[] = s < 0 ? [[BACK, -38], [BACK, -HALF], [F - 2.5, -HALF]] : [[F - 2.5, HALF], [BACK, HALF], [BACK, 38]];
    stone.add(awayFrom(sweepPlan(ENTABLATURE, side), inside));
    stone.add(awayFrom(sweepPlan(PLINTH, s < 0 ? [[BACK, -38], [BACK, -HALF], [F, -HALF]] : [[F, HALF], [BACK, HALF], [BACK, 38]]), inside));
  }
  stone.add(awayFrom(sweepPlan(atticCornice(L.balustrade), pts), [127, 44, 0]));
  // the pediment over the middle four columns
  const P = FACADE.pediment;
  stone.add(prism([[-P.length / 2, 0], [P.length / 2, 0], [0, P.height]], [0, L.entablature, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], F + FWD, F + FWD + 3.3));
  // the columns, and the figures on the balustrade with their pedestals; the Redeemer's cross
  const col: Mat4[] = [], fig: Mat4[] = [];
  for (const v of COLUMNS) for (const s of [-1, 1]) col.push(matTranslate(F + 0.95 + (v < MID ? FWD : 0), 0, s * v));
  for (const v of FIGURES) for (const s of v ? [-1, 1] : [1]) {
    const u = F - 0.12 + (v < MID ? FWD : 0), h = v ? FACADE.statue : FACADE.redeemer;
    stone.add(box(u - 0.75, L.terrace + 0.05, s * v - 0.8, u + 0.75, 46.2, s * v + 0.8, ['y-']));
    fig.push(matMul(matTranslate(u, 46.2, s * v), matScale(h)));
  }
  const cu = F + FWD - 0.12;
  stone.add(box(cu - 0.09, 46.2, 1.25, cu + 0.09, 51.6, 1.43, ['y-']));
  stone.add(box(cu - 0.09, 50.2, 0.55, cu + 0.09, 50.38, 2.13));
  // the clocks at the ends
  const round: P2[] = [];
  for (let k = 0; k < 24; k++) round.push([1.9 * Math.cos((k * 15) * RAD), 1.9 * Math.sin((k * 15) * RAD)]);
  for (const s of [-1, 1]) {
    const v = s * CLOCK;
    stone.add(box(F - 1.9, L.terrace + 0.05, v - 3.2, F + 0.5, 49.6, v + 3.2, ['y-']));
    stone.add(prism([[-3.2, 0], [3.2, 0], [2, 1.6], [0, 3.2], [-2, 1.6]], [0, 49.6, v], [0, 0, 1], [0, 1, 0], [1, 0, 0], F - 1.9, F + 0.5, { back: true }));
    dark.add(polygon(round, [F + 0.53, 46.9, v], [0, 0, 1], [0, 1, 0], true));
  }
  // the terrace behind the balustrade and the long hipped roof on it
  const T = L.terrace;
  tile.add(sheet([[BACK, T, -HALF], [F, T, -HALF], [F, T, HALF], [BACK, T, HALF]], [0, 1, 0]));
  tile.add(sheet([[F, T + 0.01, -MID], [F + FWD, T + 0.01, -MID], [F + FWD, T + 0.01, MID], [F, T + 0.01, MID]], [0, 1, 0]));
  const u0 = 121, u1 = 132, um = 126.5, w = 37, wr = 31.5, ye = T + 1.0, yr = T + 4.0;
  stone.add(box(u0, T - 0.1, -w, u1, ye, w, ['y-', 'y+']));
  lead.add(sheet([[u0, ye, -w], [u0, ye, w], [um, yr, wr], [um, yr, -wr]], [-1, 1, 0]));
  lead.add(sheet([[u1, ye, -w], [u1, ye, w], [um, yr, wr], [um, yr, -wr]], [1, 1, 0]));
  for (const s of [-1, 1]) lead.add(sheet([[u0, ye, s * w], [u1, ye, s * w], [um, yr, s * wr]], [0, 1, s]));
  return { pil, col, fig };
}

/** The sagrato and the flight down to the square, and Peter and Paul's pedestals. */
function steps(stone: Mesh, fig: Mat4[]): void {
  const top = -0.02, G = L.ground, u0 = F + 14, n = 25, uFoot = 172.8;
  stone.add(box(F - 0.5, G - 0.6, -HALF, u0, top, HALF, ['y-']));
  const rise = (top - G) / n, going = (uFoot - u0) / n;
  const poly: P2[] = [[u0, G - 0.6], [u0, top]];
  for (let k = 0; k < n; k++) poly.push([u0 + (k + 1) * going, top - k * rise], [u0 + (k + 1) * going, top - (k + 1) * rise]);
  poly.push([uFoot, G - 0.6]);
  stone.add(prism(poly, [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], -53, 53, { back: true }));
  for (const s of [-1, 1]) {
    stone.add(box(uFoot + 0.4, G - 0.3, s * 33 - 1.4, uFoot + 3.2, G + 4.6, s * 33 + 1.4, ['y-']));
    fig.push(matMul(SETB, matTranslate(uFoot + 1.8, G + 4.6, s * 33), matScale(5.55)));
  }
}

/** Site coordinates (frame.ts: metres along the axis from the obelisk, metres south of it) standing on the
 *  square's rise carried on to the west: y = 0 is the paving at that point of the axis. */
const SETS: Mat4 = matMul(matRotY((90 - AXIS_BEARING) * RAD), [1, -RISE, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, RETTA.from * RISE, 0, 1]);
const CORRIDOR = { height: 17, wall: 12.4, roof: 15.3 };
const CORR_ENT: P2[] = [[0, CORRIDOR.wall], [0.3, CORRIDOR.wall], [0.3, 14], [0.45, 14], [0.95, 14.8], [0.95, CORRIDOR.roof], [0.25, CORRIDOR.roof], [0.25, CORRIDOR.height], [-0.3, CORRIDOR.height], [-0.3, CORRIDOR.roof]];

/** One corridor from its four corners in order (outside on the left); `inner` is the run that faces the square. */
function corridor(corners: P2[], inner: number, stone: Mesh, dark: Mesh, tile: Mesh, pil: Mat4[], fig: Mat4[]): void {
  const runs = corners.map((p, k) => new Run([p, corners[(k + 1) % 4]]));
  runs.forEach((run, k) => {
    const holes: Hole[] = [];
    if (run.L > 30) {
      const nb = Math.round(run.L / 9.6), sp = run.L / nb;
      for (let q = 0; q < nb; q++) holes.push({ s0: (q + 0.5) * sp - 1.2, s1: (q + 0.5) * sp + 1.2, y0: 4.6, y1: 9.4, depth: 0.6 });
      for (let q = 0; q <= nb; q++) for (const d of [-1.05, 1.05]) {
        const s = q * sp + d;
        if (s < 0.9 || s > run.L - 0.9) continue;
        pil.push(run.stand(s));
        if (k === inner) fig.push(matMul(SETS, run.stand(s, CORRIDOR.height, 0.05), matScale(COLONNADE.statue)));
      }
    }
    ribbon(run, -4, CORRIDOR.wall, holes, stone, dark);
  });
  const c: [number, number, number] = [(corners[0][0] + corners[2][0]) / 2, 14, (corners[0][1] + corners[2][1]) / 2];
  stone.add(awayFrom(sweepPlan(CORR_ENT, joined(runs.map((r) => r.line)).slice(0, 4), { closed: true }), c));
  tile.add(sheet(corners.map(([a, s]) => [a, CORRIDOR.roof, s] as [number, number, number]), [0, 1, 0]));
}

export function buildFront(): Parts {
  const stone = new Mesh(), dark = new Mesh(), tile = new Mesh(), lead = new Mesh();
  const f = facade(stone, dark, tile, lead);
  const fig = f.fig.map((m) => matMul(SETB, m));
  steps(stone, fig);
  const cStone = new Mesh(), cDark = new Mesh(), cTile = new Mesh(), cPil: Mat4[] = [];
  // north: outer west, outer east, inner east, inner west; south: inner west, inner east, outer east, outer west
  corridor([[-196, -65.39], [-87.64, -59.91], [-87.83, -49.55], [-196, -54.47]], 2, cStone, cDark, cTile, cPil, fig);
  corridor([[-196, 61.91], [-86.27, 50.0], [-84.59, 60.55], [-196, 74.98]], 0, cStone, cDark, cTile, cPil, fig);
  const figs = new Float32Array(fig.length * 16);
  fig.forEach((m, k) => figs.set(m, k * 16));
  return [
    toPart('basilica.facade', 'travertine', stone, { matrix: SETB }),
    toPart('basilica.facade.opening', 'opening', dark, { matrix: SETB, glow: 1 }),
    toPart('basilica.facade.pilaster', 'travertine', pilaster(FACADE.column.diameter, L.order, 0.45), { instances: instances(SETB, f.pil) }),
    toPart('basilica.facade.column', 'travertine', column(FACADE.column.diameter, FACADE.column.height), { instances: instances(SETB, f.col) }),
    toPart('basilica.facade.terrace', 'tile', tile, { matrix: SETB }),
    toPart('basilica.facade.roof', 'lead', lead, { matrix: SETB }),
    toPart('basilica.figure', 'travertine', figure(1), { instances: figs }),
    toPart('basilica.corridor', 'travertine', cStone, { matrix: SETS }),
    toPart('basilica.corridor.opening', 'opening', cDark, { matrix: SETS, glow: 1 }),
    toPart('basilica.corridor.pilaster', 'travertine', pilaster(1.5, CORRIDOR.wall, 0.3), { instances: instances(SETS, cPil) }),
    toPart('basilica.corridor.roof', 'tile', cTile, { matrix: SETS }),
  ];
}
