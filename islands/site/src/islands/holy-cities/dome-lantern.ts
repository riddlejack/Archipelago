// The lantern of St Peter's dome, with the ball and the cross: the walkway round its foot and the railing on its
// parapet, the sixteen pairs of columns on their spurs, the entablature breaking forward over them, the windows
// between, the attic with a scroll over each pair, the ring of candelabra, the ribbed spire, the neck, the gilt ball
// and the cross. And its inside, left open: the eye, the tube, the little cupola, with no cap across the eye, so
// that an eye can pass in through a window and look down into the dome.
//
// DRAWN FROM WHAT
//  - The cut (site/src/pages/lab/_holy-cities-dome-data.ts, RULED 'lfoot' and 'lantern', Letarouilly's plate 24
//    set on plate 22): the walkway's level, the wall below the windows, the wall's two faces, the window's head,
//    the attic's wall, its cornice and the slab over it, and inside: the eye (RULED 'drum'), the tube, the string
//    course and the cupola (one arc). LANTERN gives the parapet (6.4 to 7.6 m out, its top at 107.7 m), the
//    order's levels (bases at 108.0, the capitals' tops at 114.0, the cornice at 115.5 m), the candelabra's foot
//    (118.5 m), the neck's radii, the ball (2.5 m across, its centre at 129.3 m) and the cross's thickness. All of
//    these the photograph bears out to 0.4 m.
//  - Jack's frame DSC_7194 (the eye fitted as dome.ts's header says) for what the cut and LANTERN do not settle.
//    Where they disagree with it, the photograph is followed and the difference is said under ESTIMATED: the cut's
//    string course at 114 m is not drawn (the order's entablature runs there); the cut's spire is not followed.
//
// ESTIMATED from DSC_7194 (see LANTERN_ESTIMATED): the railing; the pairs' place and the columns' size; the
// entablature block; the scrolls; the candelabra's shape; the spire's top, the crown and the neck; the collar and
// the cross.
//
// SIMPLIFIED: the columns (dome-order.ts); the scrolls over the pairs are a scroll's profile pushed across,
// uncarved; the candelabra are turned (no carved faces); the spire's crown is turned, without its
// sixteen little scrolls; the railing on the parapet is plain pickets between two rails, and the light rail between
// the candelabra likewise; the cabin on the attic's north-west side, the ladder on the spire and the lightning
// rod's cables are left out. The wall between the pairs is the ochre plaster the photograph shows.

import type { Parts } from './types';
import { Mesh, Path2, arcSteps, awayFrom, ball, box, face, lathe, matMul, matTranslate, planBreak, polygon, prism, skin, sweepPlan, toPart, wall, type P2, type V3 } from './geom';
import { HALF, LANTERN, SET, ring, ruled, run } from './dome-plates';
import { corinthianColumn } from './dome-order';

/** Measured off DSC_7194, not from the plates. */
export const LANTERN_ESTIMATED = {
  /** the iron railing on the parapet: its height (its top stands at 110.4 m at both edges), the pickets' spacing */
  railing: 2.6,
  picket: 0.13,
  /** the pairs of columns: the radius their axes stand at (the photograph: 5.45 to 5.6 m; LANTERN.columns reads 3.8 to
   *  5.0 m off the plate's far side), half the distance between the two, the shaft's diameters, the capital's
   *  height (LANTERN.order.capital would make it 1.0 m on a 0.44 m shaft) */
  pairR: 5.55,
  pairHalf: 0.37,
  columnD: 0.44,
  columnDTop: 0.38,
  capital: 0.45,
  /** the entablature block over a pair: its half-width, and the cornice's reach beyond the frieze (its edge stands
   *  about 6.0 m from the axis at both edges of the photograph; LANTERN.order.projection is 5.8 m) */
  blockHalf: 0.62,
  reach: 0.33,
  /** the spur behind a pair: its half-width */
  spurHalf: 0.2,
  /** the window between two pairs: half its width (round-headed: the head's crown is the cut's) */
  windowHalf: 0.44,
  /** the scroll over each pair, against the attic: how far its upright stands off the attic's wall, how far its
   *  foot rolls out over the block, its width */
  scrollOut: 0.72,
  scrollFoot: 1.45,
  scrollWidth: 0.4,
  /** the candelabra: the radius they stand at and the level of their tops (LANTERN.candelabra: 3.2 to 4.4 m out,
   *  tops at 120.5 m; the photograph has their outer edge at 4.65 m and their tops at 121.4 m at both edges) */
  candelabraR: 4.45,
  candelabraTop: 121.4,
  /** the spire: the radius of its ribs' line at each level (radius, level, ...), read off both edges of the
   *  photograph from 121.8 m up and carried down behind the candelabra, to the slab over the attic, by eye. The cut's own curve (RULED
   *  'lantern': one arc from 2.09 m out at 120.3 m to 1.24 m at 124.45 m) is slimmer and ends 2.1 m lower; the
   *  ball's level is the plate's and agrees. */
  spire: [4.0, 118.15, 4.0, 119.3, 3.92, 119.9, 3.75, 120.5, 3.3, 121.0, 2.9, 121.4, 2.6, 121.8, 2.25, 122.2, 2.02, 122.65, 1.84, 123.1, 1.69, 123.5, 1.55, 123.95, 1.43, 124.4, 1.35, 124.8, 1.27, 125.3, 1.22, 125.8, 1.2, 126.2, 1.2, 126.5],
  /** the crown at the spire's top: its widest level, its top, its radius; the neck between it and the ball is then
   *  1.15 m (LANTERN.neck runs 2.9 m) */
  crown: 126.72,
  crownTop: 126.9,
  crownR: 1.27,
  /** the collar between the ball and the cross, and the cross (3.33 m high, the Vatican's figure; the plate's is
   *  2.2 m; the photograph's reaches 134.5 m, which is the two together): where its arms cross, how far they reach */
  collar: 0.65,
  cross: 3.33,
  arms: 0.74,
  armHalf: 0.95,
  /** the lightning rod above the cross: its length */
  rod: 1.15,
};
const LE = LANTERN_ESTIMATED;

/** A round-headed opening's outline (z, y): jambs from y0 to the springing, a half round above. */
function archOutline(hw: number, y0: number, crown: number, n = 10): P2[] {
  const spring = crown - hw, out: P2[] = [[-hw, y0]];
  for (let k = 0; k <= n; k++) { const t = Math.PI - (Math.PI * k) / n; out.push([hw * Math.cos(t), spring + hw * Math.sin(t)]); }
  out.push([hw, y0]);
  return out;
}

export function buildLantern(): Parts {
  const parts: Parts = [];
  const L = LANTERN, ord = L.order;
  const cut = ruled('lantern');
  // the walkway's level, the wall below the windows and the windows' sill, from the cut of the lantern's foot
  const lfoot = run(ruled('lfoot'), [8.88, 105.02], [3.98, 108.7]);
  const walk = lfoot[2][1];
  const rBase = lfoot[3][0], sill = lfoot[4][1];
  // the wall's two faces and the window's crown, from the cut through a window
  const head = run(cut, [4.07, 112.21], [3.41, 112.21]);
  const rOut = head[0][0], rIn = head[1][0], crown = head[0][1];
  const wallTop = ord.top;

  // --- the foot: the parapet the ribs run up to, the walkway behind it, the wall below the windows --------------------------
  const [bx0, bx1] = L.balustrade.x;
  const foot = new Path2(bx1 - 0.5, walk - 0.25).to(bx1, walk - 0.25)
    .to(bx1, L.balustrade.top - 0.14).by(0.1, 0).by(0, 0.14).to(bx0 - 0.05, L.balustrade.top).by(0, -0.14).by(0.05, 0)
    .to(bx0, walk).to(rBase, walk).to(rBase, sill).to(rIn - 0.05, sill);
  parts.push(toPart('dome.lantern.foot', 'travertine', lathe(foot.pts, { segments: 96 }), { matrix: SET }));

  // --- the railing on the parapet ------------------------------------------------------------------------------------------
  const rr = bx1 + 0.02, y0 = L.balustrade.top, y1 = y0 + LE.railing;
  const nPick = Math.round((2 * Math.PI * rr) / LE.picket / 16) * 16;
  const picket = box(rr - 0.012, y0, -0.012, rr + 0.012, y1 + 0.1, 0.012, ['y-']);
  parts.push(toPart('dome.lantern.railing.picket', 'bronze', picket, { instances: ring(0, nPick), castShadow: false }));
  const rail = (y: number) => lathe([[rr - 0.03, y], [rr - 0.03, y + 0.05], [rr + 0.03, y + 0.05], [rr + 0.03, y], [rr - 0.03, y]], { segments: 96 }).flip();
  parts.push(toPart('dome.lantern.railing.rail', 'bronze', new Mesh().add(rail(y0 + 0.12)).add(rail(y1 - 0.1)).add(rail((y0 + y1) / 2)), { matrix: SET, castShadow: false }));

  // --- the wall between the pairs, one sixteenth with a window in the middle -------------------------------------------------
  const hw = LE.windowHalf, spring = crown - hw;
  const stone = new Mesh(), plaster = new Mesh();
  for (const [R, inside] of [[rOut, false], [rIn, true]] as [number, boolean][]) {
    const a = Math.asin(hw / R);
    const top = inside ? crown : wallTop;
    const w = wall(R, -HALF, HALF, sill, top, [{ a0: -a, a1: a, y0: sill, y1: crown }], { inside });
    (inside ? stone : plaster).add(w);
    // the spandrels either side of the round head, on the wall's own curve
    const n = 6, na = arcSteps(R, a);
    for (const s of [-1, 1]) {
      const poly: P2[] = [];
      for (let k = 0; k <= n; k++) { const t = (Math.PI / 2) * (k / n); poly.push([s * hw * Math.cos(t), spring + hw * Math.sin(t)]); }
      for (let k = 1; k <= na; k++) poly.push([s * hw * (k / na), crown]);
      const sp = polygon(poly, [0, 0, 0], [0, 0, 1], [0, 1, 0], !inside);
      for (let k = 0; k < sp.p.length; k += 3) {
        const z = sp.p[k + 2], x = Math.sqrt(R * R - z * z);
        sp.p[k] = x;
        sp.n[k] = ((inside ? -1 : 1) * x) / R; sp.n[k + 1] = 0; sp.n[k + 2] = ((inside ? -1 : 1) * z) / R;
      }
      (inside ? stone : plaster).add(sp.finish());
    }
  }
  // the reveal: jambs, the round soffit, the sill
  const xo = Math.sqrt(rOut * rOut - hw * hw), xi = Math.sqrt(rIn * rIn - hw * hw);
  stone.add(face([xi, sill, -hw], [xo - xi, 0, 0], [0, spring - sill, 0], [0, 0, 1]));
  stone.add(face([xi, sill, hw], [xo - xi, 0, 0], [0, spring - sill, 0], [0, 0, -1]));
  const soffit: V3[][] = [];
  for (let k = 0; k <= 12; k++) {
    const t = (Math.PI * k) / 12, z = -hw * Math.cos(t), y = spring + hw * Math.sin(t);
    soffit.push([[Math.sqrt(rIn * rIn - z * z), y, z], [Math.sqrt(rOut * rOut - z * z), y, z]]);
  }
  stone.add(awayFrom(skin(soffit), [(xo + xi) / 2, spring, 0]).flip());
  stone.add(face([rIn - 0.06, sill, -hw], [rOut - rIn + 0.14, 0, 0], [0, 0, 2 * hw], [0, 1, 0]));
  const onAxes = ring(0), onRibs = ring(11.25);
  parts.push(toPart('dome.lantern.wall', 'plaster', plaster, { instances: onAxes }));
  parts.push(toPart('dome.lantern.window', 'travertine', stone, { instances: onAxes }));
  const xg = (xo + xi) / 2;
  parts.push(toPart('dome.lantern.glass', 'opening', polygon(archOutline(hw, sill, crown), [xg, 0, 0], [0, 0, 1], [0, 1, 0], true), { instances: onAxes, glow: 1, castShadow: false }));
  const bars = new Mesh();
  bars.add(box(xg, sill, -0.02, xg + 0.04, crown, 0.02, ['x-', 'y-', 'y+']));
  for (let k = 1; k <= 4; k++) { const y = sill + ((spring - sill) * k) / 4; bars.add(box(xg, y - 0.02, -hw, xg + 0.035, y + 0.02, hw, ['x-', 'z-', 'z+'])); }
  parts.push(toPart('dome.lantern.bars', 'bronze', bars, { instances: onAxes, castShadow: false }));

  // --- the order: a pedestal, a spur and an entablature block for each pair, the cornice running back along the wall ---------
  const bay = new Mesh();
  // the frieze's face over a pair: the plate's reach, or far enough out to stand over the shafts where the
  // photograph has them (0.1 m more)
  const xF = Math.max(ord.projection - LE.reach, LE.pairR + LE.columnDTop / 2 + 0.02);
  const hE = ord.cornice - ord.top;
  const entab = new Path2(-0.2, ord.top).to(0.03, ord.top).by(0, 0.3 * hE).by(0.02, 0).by(0, 0.34 * hE).to(0, ord.top + 0.64 * hE + 0.001)
    .quarter(0.07, 0.08 * hE, 'v', 3).to(LE.reach - 0.06, ord.top + 0.74 * hE).by(0, 0.12 * hE).cyma(0.06, 0.1 * hE, 'h', 3).to(LE.reach, ord.cornice).to(-0.3, ord.cornice + 0.06).pts;
  const eb = planBreak(rOut, HALF, [[LE.blockHalf, xF]], 0.004);
  bay.add(awayFrom(sweepPlan(entab, eb.line, eb), [0, ord.top, 0]));
  bay.add(face([rOut - 0.2, ord.top, -LE.blockHalf + 0.2], [xF - rOut, 0, 0], [0, 0, 2 * LE.blockHalf - 0.4], [0, -1, 0]));
  bay.add(face([rOut - 0.4, ord.cornice + 0.06, -LE.blockHalf + 0.3], [xF - rOut + 0.1, 0, 0], [0, 0, 2 * LE.blockHalf - 0.6], [0, 1, 0]));
  // the spur, from the wall to behind the columns
  const xs = LE.pairR - LE.columnD / 2 + 0.04;
  bay.add(awayFrom(sweepPlan([[0, ord.base], [0, ord.top]], [[rOut - 0.1, -LE.spurHalf], [xs, -LE.spurHalf], [xs, LE.spurHalf], [rOut - 0.1, LE.spurHalf]]), [rOut - 1, 111, 0]));
  // the pedestal the pair stands on
  const xp = LE.pairR + 0.38 * LE.columnD + 0.14, zp = LE.pairHalf + 0.38 * LE.columnD + 0.14;
  bay.add(awayFrom(sweepPlan(new Path2(0.05, walk - 0.02).by(0, 0.22).quarter(-0.05, 0.06, 'h', 2).to(0, ord.base - 0.2).quarter(0.05, 0.06, 'v', 2).by(0, 0.14).pts, [[rBase - 0.05, -zp], [xp, -zp], [xp, zp], [rBase - 0.05, zp]]), [rBase - 1, 107, 0]));
  bay.add(face([rBase - 0.05, ord.base, -zp - 0.05], [xp - rBase + 0.1, 0, 0], [0, 0, 2 * zp + 0.1], [0, 1, 0]));
  parts.push(toPart('dome.lantern.bay', 'travertine', bay, { instances: onRibs }));
  const hb = 0.62 * LE.columnD;
  const column = corinthianColumn({ y0: ord.base, shaft: ord.base + hb, capital: ord.top - LE.capital, top: ord.top, d: LE.columnD, dTop: LE.columnDTop, segments: 12 });
  const two: number[][] = [matTranslate(LE.pairR, 0, -LE.pairHalf), matTranslate(LE.pairR, 0, LE.pairHalf)];
  const inst = new Float32Array(32 * 16);
  for (let k = 0; k < 16; k++) for (let q = 0; q < 2; q++) inst.set(matMul(Array.from(onRibs.subarray(k * 16, k * 16 + 16)), two[q]), (k * 2 + q) * 16);
  parts.push(toPart('dome.lantern.column', 'travertine', column, { instances: inst }));

  // --- the attic, its cornice and the slab over it, the consoles at the spire's foot: the cut, turned -------------------------
  const upper = run(cut, [4.03, 116.7], [2.66, 119.05]);
  const attic = new Path2(upper[0][0], ord.cornice - 0.05).then(upper);
  parts.push(toPart('dome.lantern.attic', 'travertine', lathe(attic.pts, { segments: 80 }), { matrix: SET }));
  const rAttic = upper[0][0];

  // the scroll over each pair, against the attic: a large roll on the block, then upright past the attic's cornice
  // to carry the candelabrum
  const [c0] = L.candelabra.y, c1 = LE.candelabraTop, hC = c1 - c0;
  const sx = LE.scrollOut, sy0 = ord.cornice + 0.04, sy1 = c0;
  const scroll = new Path2(0, sy0).to(LE.scrollFoot - 0.3, sy0).round(0.3, 0.7, 6).quarter(-(LE.scrollFoot - 0.3 - sx), 0.5, 'h', 5)
    .to(sx, sy1 - 0.4).round(0.1, 0.3, 4).to(sx + 0.1, sy1).to(0, sy1).pts;
  parts.push(toPart('dome.lantern.scroll', 'travertine', prism(scroll, [rAttic - 0.03, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], -LE.scrollWidth / 2, LE.scrollWidth / 2, { back: true, crease: 35 }), { instances: onRibs }));

  // --- the candelabra, each on its scroll -----------------------------------------------------------------------------------
  const rc = LE.candelabraR;
  const y = (t: number) => c0 + t * hC;
  const cand = new Path2(0.26, c0).to(0.26, y(0.08)).quarter(-0.1, 0.02 * hC, 'h', 2).to(0.14, y(0.14))
    .quarter(0.17, 0.13 * hC, 'v', 4).quarter(-0.02, 0.05 * hC, 'h', 3).quarter(-0.19, 0.16 * hC, 'v', 4).to(0.1, y(0.7))
    .round(0.06, 0.04 * hC, 4).to(0.1, y(0.8)).quarter(0.2, 0.05 * hC, 'v', 3).round(0.04, 0.045 * hC, 4).quarter(-0.29, 0.085 * hC, 'h', 5).to(0.001, c1);
  parts.push(toPart('dome.lantern.candelabrum', 'travertine', new Mesh().add(lathe(cand.pts, { segments: 12 }), matTranslate(rc, 0, 0)), { instances: onRibs }));
  // the light rail between them
  const rl = rc + 0.15;
  const upRail = new Mesh().add(lathe([[rl - 0.02, c0 + 0.95], [rl - 0.02, c0 + 0.99], [rl + 0.02, c0 + 0.99], [rl + 0.02, c0 + 0.95], [rl - 0.02, c0 + 0.95]], { segments: 64 }).flip());
  parts.push(toPart('dome.lantern.rail', 'bronze', upRail, { matrix: SET, castShadow: false }));
  parts.push(toPart('dome.lantern.rail.picket', 'bronze', box(rl - 0.01, c0 - 0.5, -0.01, rl + 0.01, c0 + 0.96, 0.01, ['y-', 'y+']), { instances: ring(11.25 + 22.5 / 8, 112), castShadow: false }));

  // --- the spire: its sixteen ribs' line as the photograph has it, the lead between them a little inside ----------------------
  const sp = LE.spire, nU = sp.length / 2 - 1;
  const nA = 16 * 8, g: V3[][] = [];
  for (let i = 0; i <= nA; i++) {
    const a = (2 * Math.PI * i) / nA;
    // a round rib on each of the sixteen axes the pairs stand on
    const d = Math.cos(8 * (a - HALF)) ** 2, ribK = d > 0.72 ? Math.sqrt((d - 0.72) / 0.28) : 0;
    const row: V3[] = [];
    for (let j = 0; j <= nU; j++) {
      const r = sp[j * 2], rf = r - 0.1 * (0.45 + 0.55 * (r / sp[0])) * (1 - ribK);
      row.push([rf * Math.cos(a), sp[j * 2 + 1], rf * Math.sin(a)]);
    }
    g.push(row);
  }
  const spire = skin(g, { joinI: true, crease: 40 });
  parts.push(toPart('dome.lantern.spire', 'lead', spire, { matrix: SET }));
  const rT = sp[sp.length - 2], sTop = sp[sp.length - 1];
  // the crown: the flare at the spire's top
  const crownP = new Path2(rT - 0.06, sTop - 0.1).quarter(LE.crownR - rT + 0.06, LE.crown - sTop + 0.08, 'v', 5).by(0, 0.06).quarter(-0.1, LE.crownTop - LE.crown - 0.04, 'h', 3).to(L.neck[0] - 0.05, LE.crownTop);
  parts.push(toPart('dome.lantern.crown', 'lead', lathe(crownP.pts, { segments: 48 }), { matrix: SET }));
  // the neck: three rings, drawing in to the ball (the radii are LANTERN.neck's)
  const ballFoot = L.ball.y - L.ball.r, hN = ballFoot + 0.06 - LE.crownTop;
  const neck = new Path2(L.neck[0], LE.crownTop).round(0.07, hN * 0.3, 5).to(L.neck[2], LE.crownTop + hN * 0.36).round(0.06, hN * 0.26, 5).to(L.neck[4], LE.crownTop + hN * 0.68).round(0.05, hN * 0.2, 5).to(L.neck[6], ballFoot + 0.12);
  parts.push(toPart('dome.lantern.neck', 'bronze', lathe(neck.pts, { segments: 32 }), { matrix: SET }));

  // --- the ball, the collar and the cross -----------------------------------------------------------------------------------
  parts.push(toPart('dome.ball', 'gilt', ball(L.ball.r, L.ball.y, 48, 24), { matrix: SET }));
  const bt = L.ball.y + L.ball.r, ct = bt + LE.collar;
  const collar = new Path2(0.5, bt - 0.12).to(0.5, bt + 0.05).quarter(-0.14, 0.12, 'h', 3).round(0.05, 0.14, 4).quarter(-0.18, LE.collar - 0.36, 'v', 4).to(0.14, ct).to(0.001, ct);
  parts.push(toPart('dome.collar', 'bronze', lathe(collar.pts, { segments: 24 }), { matrix: SET }));
  // the cross: its arms run across the site's axis (north and south), so it is seen edge on from north or south
  const t = L.cross.half, ya = ct + LE.arms * LE.cross, yt = ct + LE.cross;
  const cross: P2[] = [[-t, ct - 0.05], [t, ct - 0.05], [t, ya - t], [LE.armHalf, ya - t], [LE.armHalf, ya + t], [t, ya + t], [t, yt], [-t, yt], [-t, ya + t], [-LE.armHalf, ya + t], [-LE.armHalf, ya - t], [-t, ya - t]];
  parts.push(toPart('dome.cross', 'gilt', prism(cross, [0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], -t, t, { back: true }), { matrix: SET }));
  // the lightning rod above it
  parts.push(toPart('dome.cross.rod', 'bronze', lathe([[0.03, yt - 0.05], [0.022, yt + LE.rod - 0.1], [0.001, yt + LE.rod]], { segments: 8 }), { matrix: SET, castShadow: false }));

  // --- the inside, open: the eye, the tube below the windows, the string course and the cupola above ------------------------
  const drumCut = ruled('drum'), lf = ruled('lfoot');
  const eye = run(drumCut, [6, 100.957], [3.36, 103.56]);
  const tube = run(lf, [3.42, 105.12], [3.4, 106.45]);
  const below = new Path2(eye[0][0], eye[0][1]).then(eye).then(tube).to(rIn, sill);
  const above = run(cut, [3.41, 112.21], [0, 117.781]);
  above[above.length - 1] = [0.001, above[above.length - 1][1]];
  const inside = new Mesh().add(lathe(below.pts, { segments: 64, flip: true })).add(lathe([[rIn, crown], ...above.slice(1)], { segments: 64, flip: true }));
  parts.push(toPart('dome.lantern.inside', 'travertine', inside, { matrix: SET }));
  return parts;
}
