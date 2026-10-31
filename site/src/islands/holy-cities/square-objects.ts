// What stands on St Peter's Square, as simple true masses: the obelisk on its base, the two fountains, a bollard
// and a lamp standard. One piece of square.ts; its header gives the sources. Each is built about its own upright
// axis with its foot at y = 0 and is set down by square.ts.
import { FOUNTAIN, OBELISK } from './published';
import { Mesh, ball, box, lathe, matRotY, matTranslate, merge, type P2 } from './geom';

/** A square thing turned on the lathe: four sides, flat to the axes, of the half-widths given. */
const squared = (profile: P2[]): Mesh => lathe(profile.map(([h, y]) => [Math.max(1e-4, h * Math.SQRT2), y] as P2), { segments: 4 }).moved(matRotY(Math.PI / 4));

/** Every foot goes this far into the ground, so that nothing lies in the paving's own plane. */
const SINK = 0.05;
/** A fountain's pool is level and nearly 10 m across on paving that slopes 2 percent (levels.ts's dish): its wall goes
 *  this far down, so that its low side still stands in the ground. */
const POOL_SINK = 0.3;

/** Not from a source: read off Jack's frames in proportion (DSC_7159 through its fitted eye, DSC_6834, DSC_6992),
 *  or the figure commonly given where one is named. Good to about 0.3 m unless said. */
export const OBJECTS_ESTIMATED = {
  obelisk: {
    /** the marble platform at the obelisk's foot: 10.4 m square in DSC_7159 (the map's base is 10.9), two low steps */
    platform: [5.2, 0.3, 4.3, 0.55] as const,
    /** the base, 8.25 m in all (published): a plinth, the die (3.35 m across in DSC_7159), its cornice, the block
     *  the lions lie on. The division of the 8.25 m between them is by eye from DSC_7159 and DSC_6992 */
    plinth: [2.25, 1.5] as const,
    die: [1.68, 6.2] as const,
    cornice: [2.0, 6.75] as const,
    block: [1.55, OBELISK.base] as const,
    /** the bronze lions hold the shaft clear of the base: with the published base and shaft, the pyramidion's tip
     *  stands 34.5 m up in DSC_7159 (the fitted eye), which leaves this */
    lions: 0.9,
    /** the shaft's sides at its foot and under the pyramidion: the figures commonly given for it (2.7 and 1.8 m);
     *  DSC_7159 has about 1.7 m at the top, at the limit of what it resolves */
    foot: 1.35,
    top: 0.9,
    /** the pyramidion's height, within the published 25.36 m */
    pyramidion: 1.4,
    /** the bronze on top (the Chigi mountains and star) reaches 37.9 m and the cross's top 39.8 m in DSC_7159 by the
     *  fitted eye, give or take 0.4: under the "about 41 m" commonly given, and followed */
    mounts: 37.9,
    cross: 39.8,
  },
  fountain: {
    /** the pool: its rim stands this high (people at its wall in DSC_7159), the wall this thick, the floor here */
    rim: 1.2,
    wall: 0.45,
    floor: 0.75,
    /** the eight-sided stem, the bowl's lip, the upper stem, the cap (3.6 m across in DSC_7159) and its heights:
     *  by eye from DSC_7159 within the published 8 m */
    stem: 1.3,
    bowlAt: [2.9, 3.9] as const,
    upper: 0.5,
    cap: 1.8,
    capAt: [5.6, 6.7] as const,
  },
  /** a travertine bollard of the ring: about 0.5 m across and 0.95 m high against the people beside them */
  bollard: [0.26, 0.95] as const,
  /** a lamp standard: the cast-iron candelabrum, about 8.5 m, on a travertine block 2.1 m square and 1.9 m high
   *  (the four round the obelisk in DSC_7159); the others stand on the same block, which is not checked */
  lamp: { block: [1.05, 1.9] as const, height: 8.5, arms: 1.0, armsAt: 6.4 },
} as const;

/** The obelisk: [the platform and base, travertine], [the shaft, granite], [the lions, the mountains and star, the cross, bronze]. */
export function obelisk(): { base: Mesh; shaft: Mesh; bronze: Mesh } {
  const E = OBJECTS_ESTIMATED.obelisk;
  const [p0, h0, p1, h1] = E.platform;
  const base = merge(
    squared([[0, -SINK], [p0, -SINK], [p0, h0], [p1, h0], [p1, h1], [E.plinth[0], h1], [E.plinth[0], E.plinth[1]], [E.die[0], E.plinth[1] + 0.25], [E.die[0], E.die[1]],
      [E.cornice[0], E.die[1] + 0.3], [E.cornice[0], E.cornice[1]], [E.block[0], E.cornice[1] + 0.15], [E.block[0], E.block[1]], [0, E.block[1]]]),
  );
  const y0 = OBELISK.base + E.lions, y1 = y0 + OBELISK.shaft - E.pyramidion, y2 = y0 + OBELISK.shaft;
  const shaft = squared([[0, y0], [E.foot, y0], [E.top, y1], [0, y2]]);
  const bronze = new Mesh();
  // the four lions, one under each corner, as blocks
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    const cx = sx * (E.foot - 0.1), cz = sz * (E.foot - 0.1);
    bronze.add(box(cx - 0.45, OBELISK.base, cz - 0.3, cx + 0.45, y0, cz + 0.3));
  }
  // the mountains and the star as one turned mass, the cross on it (its arms across the axis, as it faces the basilica and the street)
  bronze.add(lathe([[1e-4, y2 - 0.05], [0.42, y2 + 0.1], [0.5, y2 + 0.9], [0.3, y2 + 1.7], [0.34, y2 + 2.3], [0.12, E.mounts - 0.2], [1e-4, E.mounts]], { segments: 10, crease: 50 }));
  bronze.add(box(-0.07, E.mounts - 0.3, -0.07, 0.07, E.cross, 0.07));
  bronze.add(box(-0.07, E.cross - 0.75, -0.5, 0.07, E.cross - 0.6, 0.5));
  return { base, shaft, bronze };
}

/** A fountain: the eight-sided pool, the stem, the bowl, the upper stem, the cap. No water. */
export function fountain(): Mesh {
  const E = OBJECTS_ESTIMATED.fountain;
  // the published girths as radii: the pool's wall is eight-sided (its corners on this radius), the bowl round
  const pool = FOUNTAIN.octagonalBasinCircumference / (16 * Math.sin(Math.PI / 8)), bowl = FOUNTAIN.upperBasinCircumference / (2 * Math.PI);
  const eight = lathe([[1e-4, -POOL_SINK], [pool, -POOL_SINK], [pool, E.rim - 0.12], [pool + 0.1, E.rim], [pool - E.wall, E.rim], [pool - E.wall, E.floor], [E.stem, E.floor],
    [E.stem, E.bowlAt[0] - 0.2], [E.stem * 0.75, E.bowlAt[0]], [1e-4, E.bowlAt[0]]], { segments: 8 }).moved(matRotY(Math.PI / 8));
  const round = lathe([[1e-4, E.bowlAt[0] - 0.05], [0.9, E.bowlAt[0] - 0.05], [1.5, E.bowlAt[0] + 0.3], [bowl - 0.25, E.bowlAt[1] - 0.25], [bowl, E.bowlAt[1]], [bowl - 0.2, E.bowlAt[1]],
    [E.upper + 0.5, E.bowlAt[1] - 0.45], [E.upper, E.bowlAt[1] - 0.4], [E.upper, E.capAt[0] - 0.5], [E.cap * 0.55, E.capAt[0] - 0.35], [E.cap, E.capAt[0]], [E.cap, E.capAt[0] + 0.15],
    [E.cap * 0.8, E.capAt[1] - 0.35], [E.cap * 0.35, E.capAt[1]], [0.3, E.capAt[1] + 0.2], [0.34, FOUNTAIN.height - 0.5], [1e-4, FOUNTAIN.height]], { segments: 24, crease: 40 });
  return merge(eight, round);
}

/** A bollard of the ring. */
export function bollard(): Mesh {
  const [r, h] = OBJECTS_ESTIMATED.bollard;
  return lathe([[1e-4, -SINK], [r, -SINK], [r, h - 0.22], [r * 0.9, h - 0.1], [r * 0.55, h - 0.02], [1e-4, h]], { segments: 10, crease: 50 });
}

/** A lamp standard: [its block, travertine], [the candelabrum, bronze], [its lanterns, lit in the evening]. */
export function lamp(): { block: Mesh; iron: Mesh; lanterns: Mesh } {
  const E = OBJECTS_ESTIMATED.lamp, [b, bh] = E.block;
  const block = squared([[0, -SINK], [b + 0.35, -SINK], [b + 0.35, 0.18], [b, 0.3], [b, bh - 0.15], [b + 0.08, bh], [0, bh]]);
  const iron = lathe([[1e-4, bh - 0.02], [0.55, bh - 0.02], [0.5, bh + 0.9], [0.22, bh + 1.2], [0.2, bh + 2.2], [0.3, bh + 2.5], [0.12, bh + 2.9], [0.09, E.armsAt - 0.5], [0.2, E.armsAt - 0.3],
    [0.07, E.armsAt], [0.06, E.height - 0.9], [1e-4, E.height - 0.9]], { segments: 10, crease: 50 });
  // the four arms, as bars out to their lanterns
  for (let k = 0; k < 4; k++) iron.add(box(0.05, E.armsAt - 0.42, -0.04, E.arms, E.armsAt - 0.34, 0.04).moved(matRotY((k * Math.PI) / 2 + Math.PI / 4)));
  const lanterns = ball(0.3, E.height - 0.6, 10, 6);
  for (let k = 0; k < 4; k++) {
    const t = (k * Math.PI) / 2 + Math.PI / 4;
    lanterns.add(ball(0.24, E.armsAt - 0.1, 10, 6).moved(matTranslate(E.arms * Math.cos(t), 0, -E.arms * Math.sin(t))));
  }
  return { block, iron, lanterns };
}
