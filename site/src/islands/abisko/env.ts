// What every piece of the island shares: the photograph's colours, the wind in the slab's frame, the record's
// state for this frame as uniforms, the tier and max detail (detail.ts). Pieces read it; island.ts writes it once a frame.
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import paletteDoc from './data/palette.json';

type Rgb = [number, number, number];
const lin = (k: keyof typeof paletteDoc.colours) => new THREE.Color(...(paletteDoc.colours[k].linear as Rgb));

/** Linear-light colours sampled from the cover photograph by pipeline/island_abisko_palette.py. */
export const PALETTE = {
  auroraCore: lin('aurora_core'),
  auroraBody: lin('aurora_body'),
  auroraFar: lin('aurora_far'),
  sky: lin('sky'),
  horizon: lin('horizon'),
  snow: lin('snow'),
  snowBright: lin('snow_bright'),
  snowShade: lin('snow_shade'),
  trunkLit: lin('trunk_lit'),
  crown: lin('crown'),
  crownLit: lin('crown_lit'),
  // not in the photograph: the lower border and the tall tops of an active curtain (the room's values)
  pink: new THREE.Color(0.9, 0.28, 0.58),
  red: new THREE.Color(0.62, 0.1, 0.17),
  violet: new THREE.Color(0.42, 0.3, 0.8),
  // not in the photograph either: the room's own curtain green and its teal (/photography/abisko/, the room's sky at
  // 20 March 22:40, its brightest curtains, sRGB 20,131,67, and its veils on the storm night, 34,106,68). Jack, October 8, asked for a greener aurora, thinking the photography site's looked better; beauty over accuracy (October 1).
  roomGreen: new THREE.Color().setRGB(20 / 255, 131 / 255, 67 / 255, THREE.SRGBColorSpace),
  roomTeal: new THREE.Color().setRGB(34 / 255, 106 / 255, 68 / 255, THREE.SRGBColorSpace),
};

/** How far the curtains' hues go from the photograph's toward the room's (0 the photograph's, 1 the room's). */
export const TOWARD_ROOM = 0.9;

const hueOf = (c: THREE.Color): THREE.Color => {
  const m = Math.max(c.r, c.g, c.b, 1e-6);
  return new THREE.Color(c.r / m, c.g / m, c.b / m);
};
/** The curtains' two hues at full strength (max channel 1): the body green and the veils' teal, each the
 *  photograph's taken TOWARD_ROOM of the way to the room's. The snow's light keeps the photograph's body. */
export const AURORA_HUES = {
  body: hueOf(PALETTE.auroraBody).lerp(hueOf(PALETTE.roomGreen), TOWARD_ROOM),
  teal: hueOf(PALETTE.auroraFar.clone().lerp(PALETTE.snow, 0.55)).lerp(hueOf(PALETTE.roomTeal), TOWARD_ROOM),
};

/** a float uniform, as `uniform(0)` makes it: a `Node<'float'>` whose `.value` is a number */
type UFloat = THREE.UniformNode<'float', number>;

export interface Env {
  /** 0 full ... 4 a still */
  tier: number;
  /** MAX DETAIL (detail.ts, `?detail=max`, offline captures only): every piece draws as if the GPU were unlimited */
  max: boolean;
  /** THE DETAIL RUNGS (governor.ts): the detail rung over tier 0, 0 (as before), 1 or 2, kept by def.ts from
   *  ctx.governor.onDetail; a piece reads it where it chooses, each frame, and max detail wins over it */
  detail: number;
  /** under max detail, one line for each limit a piece lifted (ctx.lifted); nothing otherwise */
  lifted: (note: string) => void;
  /** seconds on the stage's clock */
  uTime: UFloat;
  /** the record at this frame, each 0 to 1, already eased */
  uIntensity: UFloat;
  uRestless: UFloat;
  uActivity: UFloat;
  /** replayed minutes along the four nights (the curtains' shapes run on this, not on real time) */
  uMinute: UFloat;
  /** the light the aurora throws on the ground: colour times strength, linear */
  uSkyLight: THREE.UniformNode<'color', THREE.Color>;
  /** unit vector the wind blows toward, in the slab's x and z, and its speed in m/s */
  uWind: THREE.UniformNode<'vec2', THREE.Vector2>;
  uWindSpeed: UFloat;
}

export function createEnv(tier: number, detail?: { detailMax: boolean; lifted: (note: string) => void; governor?: { detail: number } }): Env {
  const max = !!detail?.detailMax;
  return {
    tier,
    max,
    detail: detail?.governor?.detail ?? 0,
    lifted: (note) => {
      if (max) detail!.lifted(note);
    },
    uTime: uniform(0),
    uIntensity: uniform(0.5),
    uRestless: uniform(0.3),
    uActivity: uniform(0.5),
    uMinute: uniform(0),
    uSkyLight: uniform(new THREE.Color(0.1, 0.6, 0.3)),
    uWind: uniform(new THREE.Vector2(1, 0)),
    uWindSpeed: uniform(4),
  };
}
