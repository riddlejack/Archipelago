// The Holy Cities island (the Vatican: St Peter's and the square): the contract every piece of the model is built
// to. Plan, sources and what is estimated: docs/photography-run/islands/holy-cities-log.md and each module's header.
//
// The model is plain buffers with no renderer in them, so the shared island engine (site/src/islands/, the core
// thread's) can take them however it settles, and the check harness (tools/islands/holy-cities/) can draw them today.
//
// THE FRAME. Metres. x east, y up, z south (right-handed, y up, as three.js has it), true to the compass. The basilica, the
// obelisk and the square share one axis that runs about 1.7° north of east (frame.ts AXIS_BEARING); build what is
// symmetrical about it in frame.ts's site coordinates and set it into the frame with site(). The origin is on the
// square's paving under the obelisk's axis (frame.ts ORIGIN). y = 0 is the paving at the obelisk's foot.

export type MaterialId =
  /** Tivoli travertine: the colonnade, the facade, the drum, the obelisk's base */
  | 'travertine'
  /** the dome's lead sheets, grey, weathered in runs (Jack's frame DSC_7194) */
  | 'lead'
  /** the roofs' clay pan tiles */
  | 'tile'
  /** the square: sampietrini (dark basalt setts) with the travertine bands of the paving's design */
  | 'paving'
  /** the obelisk's red Aswan granite */
  | 'granite'
  /** gilt bronze: the ball and the cross */
  | 'gilt'
  /** bronze, dark: the obelisk's lions and eagles, the fountains' basins are travertine and granite */
  | 'bronze'
  /** plaster walls of the palaces around the square, ochre */
  | 'plaster'
  /** glass and openings, dark by day, lit from within in the evening */
  | 'opening'
  /** the fountains' water */
  | 'water'
  /** the slab's cut faces: the ground in section */
  | 'strata'
  /** the gardens' grass and the crowns of their trees */
  | 'garden';

/** One piece of the island: triangles in the frame above, or one shape set down many times. */
export interface Part {
  /** dotted, for the harness's `only=` and the engine's picking: 'dome.rib', 'colonnade.column.row1' */
  name: string;
  material: MaterialId;
  /** xyz triples, metres */
  positions: Float32Array;
  /** unit normals, xyz triples */
  normals: Float32Array;
  /** metres along the surface (u across, v up or along), so one texel density serves every part at 1:1 */
  uvs?: Float32Array;
  indices: Uint32Array;
  /** set down once per 4x4 matrix (column-major, sixteen numbers each), when present */
  instances?: Float32Array;
  /** false for what is too small or too flat to throw a shadow worth its cost */
  castShadow?: boolean;
  /** 0 to 1 per vertex: how much of the evening's inner light this vertex carries (windows, the lantern); absent = 0 */
  glow?: Float32Array;
  /** 0 to 1 per vertex: how shut in from the open sky this vertex is (occlusion.ts): the travertine's ambient
   *  occlusion and its soot; absent = 0 */
  soot?: Float32Array;
}

/** A module's whole output. */
export type Parts = Part[];
