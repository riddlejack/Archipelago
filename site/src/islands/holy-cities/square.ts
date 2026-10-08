// St Peter's Square as geometry: the slab's ground at its levels, the paving's design of travertine bands, the
// obelisk, the two fountains, the bollards and the lamp standards. Plain buffers (types.ts), no renderer. One piece
// of the Holy Cities island; the colonnade, the basilica, its steps and the corridors stand on this ground and are
// other modules'.
//
// DRAWN FROM WHAT
//  - The ground: the whole slab (frame.ts SLAB), following levels.ts's groundY, uvs in metres of the site (along,
//    south).
//  - The oval: Bernini's own figures (published.ts OVAL): Serlio's fourth figure, each hemicycle's circle 66.27 m in
//    radius about a centre 33.14 m from the obelisk, closed east and west by arcs of twice that radius about the
//    two points where the circles cross. The paving's border band is that oval drawn inside itself.
//  - The paving's design (square-paving.ts): traced from Jack's frame DSC_7159 through the eye below. Its rings,
//    lanes, arcs and diagonal bands are set out symmetrically about the two axes from the measures in TRACED.
//  - The obelisk, the fountains, a bollard, a lamp (square-objects.ts): the published heights and girths
//    (published.ts OBELISK, FOUNTAIN), the rest in proportion from Jack's frames (OBJECTS_ESTIMATED).
//  - Where the bollards and the lamps stand, and the two fountains (59.6 m north and 59.9 m south of the obelisk):
//    OpenStreetMap as mapped (square-map.ts, copied from data/plan.json).
//
// THE EYE FITTED TO DSC_7159 (14 April 2025, 12:12, 30 mm on a DX body, 5568 px across). In site coordinates: 310.1 m
// west of the obelisk, 1.5 m north of the axis, 116.2 m above the paving at the obelisk's foot; looking 0.2 degrees
// south of the axis and 17.43 degrees down, rolled 0.53 degrees clockwise; 7191 px of focal length (the lens's
// nominal 30 mm gives 7108). Fitted to: the wind rose's outer ring as a circle about the obelisk (117 points on its
// edge, 0.13 m rms); the obelisk as a plumb line; the two fountains' distance apart on the map; the four lanes
// square and central (which fixes the turn about the obelisk, where the fountains' places along the axis and the
// lamps' on the map could not: they disagree by a metre). The four lamps round the obelisk then lie within 0.9 m of
// the map, the platform's centre 0.4 m east of the rose's.
//
// SOURCES
//  1. published.ts and the sources in its header (the Vatican's pages on the obelisk, the fountains, the sundial,
//     the wind rose and the centre stones; Bernini's figures for the oval through Villani). Not opened again here.
//  2. OpenStreetMap through data/plan.json (© OpenStreetMap contributors, ODbL 1.0).
//  3. Jack's frames DSC_7159 (the square from the lantern), and for the obelisk's and fountains' proportions the same
//     frame's full-size pixels. Measured from; nothing of them is in the model.
//  No web source was opened for this module and nothing was downloaded.
//
// ESTIMATED: every number in TRACED (square-paving.ts) and OBJECTS_ESTIMATED (square-objects.ts), each with its note.
//
// WHAT FALLS SHORT, said once.
//  - The frame's ground is not level. Drawn out as a level plan, the bands of the two lanes to the fountains, which
//    are straight, lie 0.5 m east of straight at 32 m from the obelisk and 1.1 m (north) to 1.7 m (south) at 50 m,
//    and the band under the mouth's bollards lies 3 to 3.6 m beyond where the map has those bollards. Read as
//    height, the paving rises away from the obelisk: about 0.2 m at 32 m, 0.4 to 0.6 m at 50 m, about a metre at
//    the mouth. That dish is inferred from the one frame, not surveyed. The design was traced on a shallower one
//    (0.14 mm for each square metre of distance, no more than 0.8 m) and then set out symmetrically; levels.ts
//    draws the oval level, so beside the photograph this model's far bands lie short along the line of sight (the
//    border band by 1.3 to 3.4 m) while those near the obelisk lie within 0.3 m. If levels.ts takes the dish, the
//    long bands here need points along them (each is one quad between its corners today).
//  - The western half of the design is under the Palm Sunday seating in the frame: it is the eastern half mirrored.
//    The straight square before the steps shows no band in the frame (it is under chairs) and has none here.
//  - Between the diagonal bands' two outer corners the border band is not drawn: the frame shows none there.
//  - The sundial: five discs are placed from the frame (their distances; their line is true north by definition),
//    the two beyond the fountain by the same gnomon; the strip of grey granite between them is not drawn (the frame
//    does not resolve it against the setts). The wind discs are sixteen ovals at even bearings; the cartouches round
//    eight of them are plain hexagonal frames of about the right size.
//  - The fountains are twins on a regular eight-sided pool; the real pools have curved and straight sides by turns.
//    No water. The lamp standard is one shape, and the block under it is checked only for the four round the obelisk.
import type { Parts } from './types';
import { AXIS_TURN, site, SLAB } from './frame';
import { groundY, RETTA } from './levels';
import { RISE } from './published';
import { Mesh, matMul, matRotY, matScale, matTranslate, toPart, type Mat4 } from './geom';
import { MAP_BOLLARDS, MAP_LAMPS } from './square-map';
import { bollard, fountain, lamp, obelisk } from './square-objects';
import { buildPaving } from './square-paving';

/** The two fountains on the map (plan.json, ways 244928138 and 244928574), in site coordinates. */
export const FOUNTAINS = { maderno: [-0.2, -59.6], bernini: [-0.36, 59.92] } as const;

/** The slab's ground: flat strips between the lines where the slope changes, each facing square to its own slope. */
function ground(): Mesh {
  const m = new Mesh();
  const cuts = [SLAB.a0, RETTA.to, RETTA.from, SLAB.a1];
  const up = site(RISE, 0);
  for (let k = 0; k + 1 < cuts.length; k++) {
    const a0 = cuts[k], a1 = cuts[k + 1];
    const sloped = Math.abs(groundY(a0) - groundY(a1)) > 1e-9;
    const l = Math.hypot(RISE, 1);
    const n: [number, number, number] = sloped ? [up[0] / l, 1 / l, up[1] / l] : [0, 1, 0];
    const ids: number[] = [];
    for (const [a, s] of [[a0, SLAB.s0], [a1, SLAB.s0], [a1, SLAB.s1], [a0, SLAB.s1]] as const) {
      const [x, z] = site(a, s);
      ids.push(m.vert([x, groundY(a, s), z], n, a, s));
    }
    m.quad(ids[0], ids[1], ids[2], ids[3]);
  }
  return m;
}

/** Matrices that set a thing down at each mapped point (x, z pairs in the frame), on the ground there. */
function setDown(points: readonly number[], turn = 0, scale: (k: number) => number = () => 1): Float32Array {
  const out = new Float32Array((points.length / 2) * 16);
  const [ax, az] = site(1, 0), [sx, sz] = site(0, 1);
  let n = 0;
  for (let k = 0; k < points.length / 2; k++) {
    const x = points[k * 2], z = points[k * 2 + 1];
    const along = x * ax + z * az, south = x * sx + z * sz, f = scale(k);
    // only what stands on the slab, a little in from its edge
    if (along < SLAB.a0 + 3 || along > SLAB.a1 - 3 || south < SLAB.s0 + 3 || south > SLAB.s1 - 3) continue;
    const m: Mat4 = matMul(matTranslate(x, groundY(along, south), z), matRotY(turn), matScale(f));
    out.set(m, n++ * 16);
  }
  return out.slice(0, n * 16);
}

export function buildSquare(): Parts {
  const parts: Parts = [];
  parts.push(toPart('square.ground', 'paving', ground(), { castShadow: false }));
  parts.push(toPart('square.paving.bands', 'travertine', buildPaving().mesh, { castShadow: false }));

  const at = (along: number, south: number): Mat4 => { const [x, z] = site(along, south); return matMul(matTranslate(x, groundY(along, south), z), matRotY(AXIS_TURN)); };
  const o = obelisk();
  parts.push(toPart('square.obelisk.base', 'travertine', o.base, { matrix: at(0, 0) }));
  parts.push(toPart('square.obelisk.shaft', 'granite', o.shaft, { matrix: at(0, 0) }));
  parts.push(toPart('square.obelisk.bronze', 'bronze', o.bronze, { matrix: at(0, 0) }));

  const f = new Float32Array(32);
  f.set(at(FOUNTAINS.maderno[0], FOUNTAINS.maderno[1]), 0);
  f.set(at(FOUNTAINS.bernini[0], FOUNTAINS.bernini[1]), 16);
  parts.push(toPart('square.fountain', 'travertine', fountain(), { instances: f }));

  // the sixteen posts at the obelisk's foot are stouter than the ring's (granite, with iron rails between them)
  const stout = (k: number) => (Math.hypot(MAP_BOLLARDS[k * 2], MAP_BOLLARDS[k * 2 + 1]) < 12 ? 1.35 : 1);
  parts.push(toPart('square.bollard', 'travertine', bollard(), { instances: setDown(MAP_BOLLARDS, 0, stout) }));

  const l = lamp(), lamps = setDown(MAP_LAMPS, AXIS_TURN);
  parts.push(toPart('square.lamp.block', 'travertine', l.block, { instances: lamps }));
  parts.push(toPart('square.lamp.iron', 'bronze', l.iron, { instances: lamps, castShadow: false }));
  parts.push(toPart('square.lamp.lantern', 'opening', l.lanterns, { instances: lamps, glow: 1, castShadow: false }));
  return parts;
}
