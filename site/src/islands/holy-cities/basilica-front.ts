// St Peter's from the square, beside the façade itself (facade.ts): the sagrato and the steps with Peter and Paul
// at their foot, and Bernini's two straight corridors with the saints on them; and the parts all of it is handed
// over as. The figures are figures.ts's; the giant order is basilica-kit.ts's.
//
// DRAWN FROM WHAT
//  - The steps: from the floor down to levels.ts STEPS_FOOT_Y at 150 m west of the obelisk.
//  - The corridors: the map's outlines (ways 255907697, the Braccio di Costantino, north; 246418139, the Braccio
//    di Carlo Magno, south) and its height for them, 17 m, standing on the square's rise (levels.ts) and rising
//    with it at the same 3 percent all the way to the façade, so their cornices rake as the real ones do. They
//    stop square at the map's eastern corners, where the hemicycles begin.
//
// ESTIMATED (not from a source)
//  - the sagrato 14 m deep and the flight below it in 25 steps, 106 m wide; Peter and Paul 5.55 m (Wikipedia,
//    "St. Peter's Basilica") on pedestals 4.6 m high, 33 m either side of the axis: their place is a guess;
//  - the corridors' bays (about 9.6 m, coupled pilasters, one window each), their entablature and balustrade
//    within the 17 m, and that figures stand in pairs over the pilasters on the square's side (the map has them
//    in pairs there, 3.1 m being the colonnade's figure).

import { AXIS_BEARING } from './frame';
import { RETTA } from './levels';
import { COLONNADE, FACADE, RISE } from './published';
import type { Parts } from './types';
import { Mesh, awayFrom, box, matMul, matRotY, matScale, matTranslate, prism, sweepPlan, toPart, type Mat4, type P2 } from './geom';
import { Run, SETB, baluster, column, instances, joined, pilaster, ribbon, sheet, type Hole } from './basilica-kit';
import { LEVELS as L } from './basilica-order';
import { F, HALF, facade } from './facade';
import { dealt, figure } from './figures';

const RAD = Math.PI / 180;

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
  const flight = new Mesh();
  steps(flight, fig);
  const cStone = new Mesh(), cDark = new Mesh(), cTile = new Mesh(), cPil: Mat4[] = [];
  // north: outer west, outer east, inner east, inner west; south: inner west, inner east, outer east, outer west
  corridor([[-196, -65.39], [-87.64, -59.91], [-87.83, -49.55], [-196, -54.47]], 2, cStone, cDark, cTile, cPil, fig);
  corridor([[-196, 61.91], [-86.27, 50.0], [-84.59, 60.55], [-196, 74.98]], 0, cStone, cDark, cTile, cPil, fig);
  // the figures, dealt among the stances; the Redeemer (the first) blesses with his right hand
  const figs = dealt(fig, { 0: 0 });
  return [
    toPart('basilica.facade', 'travertine', stone, { matrix: SETB }),
    toPart('basilica.steps', 'travertine', flight, { matrix: SETB }),
    toPart('basilica.facade.opening', 'opening', dark, { matrix: SETB, glow: 1 }),
    toPart('basilica.facade.pilaster', 'travertine', pilaster(FACADE.column.diameter, L.order, 0.45), { instances: instances(SETB, f.pil) }),
    toPart('basilica.facade.column', 'travertine', column(FACADE.column.diameter, FACADE.column.height), { instances: instances(SETB, f.col) }),
    toPart('basilica.facade.baluster', 'travertine', baluster(), { instances: instances(SETB, f.bal), castShadow: false }),
    toPart('basilica.facade.terrace', 'tile', tile, { matrix: SETB }),
    toPart('basilica.facade.roof', 'lead', lead, { matrix: SETB }),
    ...figs.flatMap((list, k) => (list.length ? [toPart(`basilica.figure.${k}`, 'travertine', figure(k), { instances: list })] : [])),
    toPart('basilica.corridor', 'travertine', cStone, { matrix: SETS }),
    toPart('basilica.corridor.opening', 'opening', cDark, { matrix: SETS, glow: 1 }),
    toPart('basilica.corridor.pilaster', 'travertine', pilaster(1.5, CORRIDOR.wall, 0.3), { instances: instances(SETS, cPil) }),
    toPart('basilica.corridor.roof', 'tile', cTile, { matrix: SETS }),
  ];
}
