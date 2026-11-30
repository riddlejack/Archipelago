// St Peter's from the square, beside the façade itself (facade.ts): the sagrato and the steps with Peter and Paul
// at their foot, and Bernini's two straight corridors with the saints on them; and the parts all of it is handed
// over as. The figures are figures.ts's; the giant order is basilica-kit.ts's.
//
// DRAWN FROM WHAT
//  - The platform and the steps: levels.ts PLATFORM (the PST LiDAR: the landing, its flight, the sagrato and the three
//    flights to the square at 126 m west of the obelisk, 37 m either side of the axis).
//  - The corridors: the map's outlines (ways 255907697, the Braccio di Costantino, north; 246418139, the Braccio
//    di Carlo Magno, south) and its height for them, 17 m, standing on the side ramps (levels.ts RAMP) and rising
//    with them at 4.64 percent all the way to the façade, so their cornices rake as the real ones do. They
//    stop square at the map's eastern corners, where the hemicycles begin.
//
// ESTIMATED (not from a source)
//  - Peter and Paul 5.55 m on pedestals 4.91 m high (the Vatican's pages, figures.ts; Peter on the south, the left as
//    one faces the basilica), 33 m either side of the axis: their place is a guess;
//  - the corridors' bays (about 9.6 m, coupled pilasters, one window each), their entablature and balustrade
//    within the 17 m, and that figures stand in pairs over the pilasters on the square's side (the map has them
//    in pairs there, 3.1 m being the colonnade's figure).

import { AXIS_BEARING } from './frame';
import { PLATFORM, RAMP, STEPS_FOOT_Y, groundY } from './levels';
import { COLONNADE, FACADE } from './published';
import type { Part, Parts } from './types';
import { Mesh, awayFrom, box, matMul, matRotY, matScale, matTranslate, prism, sweepPlan, toPart, type Mat4, type P2 } from './geom';
import { Run, SETB, baluster, capitalDepth, capitalSoot, column, instances, joined, pilaster, ribbon, sheet, type Hole } from './basilica-kit';
import { LEVELS as L } from './basilica-order';
import { F, HALF, facade } from './facade';
import { UNMITRED, dealt, figure, paul, peter } from './figures';
import { bakeFacadeLight } from './facade-light';

const RAD = Math.PI / 180;

/** The site's own frame (frame.ts site(): x metres along the axis, y up, z metres south) as a matrix. */
const SITE: Mat4 = matRotY((90 - AXIS_BEARING) * RAD);

/** Peter and Paul's pedestals (the Vatican: 4.91 m) and statues (5.55 m). */
const APOSTLES = { pedestal: 4.91, statue: 5.55 } as const;
/** The platform before the façade and the three flights down to the square (levels.ts PLATFORM, from the survey) as
 *  one solid in the site's frame, standing on the ramps' paving, and Peter and Paul's pedestals at its foot: Peter's
 *  on the south (the left as one faces the basilica), Paul's on the north. */
function steps(stone: Mesh): { peter: Mat4; paul: Mat4 } {
  const base = STEPS_FOOT_Y - 1.2, W = PLATFORM.half;
  const poly: P2[] = [[PLATFORM.west, base], [PLATFORM.west, PLATFORM.runs[0].y0]];
  for (const r of PLATFORM.runs) {
    if (!r.n) { poly.push([r.a1, r.y1]); continue; }
    const g = (r.a1 - r.a0) / r.n, h = (r.y0 - r.y1) / r.n;
    for (let k = 1; k <= r.n; k++) poly.push([r.a0 + (k - 1) * g, r.y0 - k * h], [r.a0 + k * g, r.y0 - k * h]);
  }
  poly.push([PLATFORM.east, base]);
  stone.add(prism(poly, [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], -W, W, { back: true }));
  const a = PLATFORM.east + 1.8, y = groundY(a, 0), P = APOSTLES.pedestal;
  for (const s of [-1, 1]) stone.add(box(a - 1.4, y - 0.3, s * 33 - 1.4, a + 1.4, y + P, s * 33 + 1.4, ['y-']));
  const at = (s: number) => matMul(SITE, matTranslate(a, y + P, s * 33), matScale(APOSTLES.statue));
  return { peter: at(1), paul: at(-1) };
}

/** Site coordinates (frame.ts: metres along the axis from the obelisk, metres south of it) standing on the
 *  side ramps' rake (levels.ts RAMP, surveyed): y = 0 is the ramps' paving at that point of the axis. */
const SETS: Mat4 = matMul(SITE, [1, -RAMP.slope, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, RAMP.y + RAMP.slope * RAMP.at, 0, 1]);
const CORRIDOR = { height: 17, wall: 12.4, roof: 15.3 };
const CORR_ENT: P2[] = [[0, CORRIDOR.wall], [0.3, CORRIDOR.wall], [0.3, 14], [0.45, 14], [0.95, 14.8], [0.95, CORRIDOR.roof], [0.25, CORRIDOR.roof], [0.25, CORRIDOR.height], [-0.3, CORRIDOR.height], [-0.3, CORRIDOR.roof]];

/** One corridor from its four corners in order (outside on the left); `inner` is the run that faces the square. */
function corridor(corners: P2[], inner: number, stone: Mesh, dark: Mesh, tile: Mesh, pil: Mat4[], fig: number[][]): void {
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

/** A part whose capitals are carved (basilica-kit.ts): its shelter per vertex, the hollows of the leaves dark. */
function carved(p: Part, depth: (x: number, y: number, z: number) => number): Part {
  p.soot = capitalSoot(p.positions, depth);
  return p;
}

export function buildFront(): Parts {
  const stone = new Mesh(), dark = new Mesh(), tile = new Mesh(), lead = new Mesh();
  const f = facade(stone, dark, tile, lead);
  const fig = f.fig.map((m) => matMul(SETB, m));
  // (round 2: the façade's depth from light, its relief as a height field in its own frame: facade-light.ts; the
  // columns turned in 44 segments, where 20 showed the base's tori as facets up close)
  const pil = pilaster(FACADE.column.diameter, L.order, 0.45, true, L.base), col = column(FACADE.column.diameter, L.order, 44, true, L.base);
  // (carving round 3: the balusters drawn into it too, so the balconies' and the new balustrades' shade falls behind them)
  const bal = baluster();
  bakeFacadeLight([stone, dark], [{ p: pil.p, n: pil.n, i: pil.i, at: f.pil }, { p: col.p, n: col.n, i: col.i, at: f.col }, { p: bal.p, n: bal.n, i: bal.i, at: f.bal }]);
  const flight = new Mesh();
  const pp = steps(flight);
  const cStone = new Mesh(), cDark = new Mesh(), cTile = new Mesh(), cPil: Mat4[] = [], saints: number[][] = [];
  // north: outer west, outer east, inner east, inner west; south: inner west, inner east, outer east, outer west
  // (version 6: the north one's inner wall meets the front 0.8 m past its end (facade.ts END), not 0.55 m inside it: OpenStreetMap's
  // corner had it at s -54.47 at along -196, its cornice through the front's last pier in DSC_6834's frame; the east end unmoved)
  corridor([[-196, -65.39], [-87.64, -59.91], [-87.83, -49.55], [-196, -55.95]], 2, cStone, cDark, cTile, cPil, saints);
  corridor([[-196, 61.91], [-86.27, 50.0], [-84.59, 60.55], [-196, 74.98]], 0, cStone, cDark, cTile, cPil, saints);
  // the figures, dealt among the stances: the façade's thirteen made `near` and never mitred (the Redeemer, the first,
  // blesses with his right hand), the corridors' 44 saints `saint` as the colonnade's are; Peter and Paul their own
  const figs = dealt(fig, { 0: 0 }, UNMITRED), corridorSaints = dealt(saints);
  return [
    toPart('basilica.facade', 'travertine', stone, { matrix: SETB }),
    toPart('basilica.steps', 'travertine', flight, { matrix: SITE }),
    toPart('basilica.facade.opening', 'opening', dark, { matrix: SETB, glow: 1 }),
    carved(toPart('basilica.facade.pilaster', 'travertine', pil, { instances: instances(SETB, f.pil) }), capitalDepth('pilaster', FACADE.column.diameter, L.order, 0.45, L.base)),
    carved(toPart('basilica.facade.column', 'travertine', col, { instances: instances(SETB, f.col) }), capitalDepth('column', FACADE.column.diameter, L.order, 0, L.base)),
    toPart('basilica.facade.baluster', 'travertine', bal, { instances: instances(SETB, f.bal), castShadow: false }),
    toPart('basilica.facade.terrace', 'tile', tile, { matrix: SETB }),
    toPart('basilica.facade.roof', 'lead', lead, { matrix: SETB }),
    ...figs.flatMap((list, k) => (list.length ? [toPart(`basilica.figure.${k}`, 'travertine', figure(k, 'near'), { instances: list })] : [])),
    ...corridorSaints.flatMap((list, k) => (list.length ? [toPart(`basilica.corridor.saint.${k}`, 'travertine', figure(k, 'saint'), { instances: list })] : [])),
    toPart('basilica.figure.peter', 'travertine', peter('close'), { instances: new Float32Array(pp.peter) }),
    toPart('basilica.figure.paul', 'travertine', paul('close'), { instances: new Float32Array(pp.paul) }),
    toPart('basilica.corridor', 'travertine', cStone, { matrix: SETS }),
    toPart('basilica.corridor.opening', 'opening', cDark, { matrix: SETS, glow: 1 }),
    toPart('basilica.corridor.pilaster', 'travertine', pilaster(1.5, CORRIDOR.wall, 0.3), { instances: instances(SETS, cPil) }),
    toPart('basilica.corridor.roof', 'tile', cTile, { matrix: SETS }),
  ];
}
