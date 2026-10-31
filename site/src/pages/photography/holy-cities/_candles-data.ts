// What the candle ground (_candles.ts) takes from Jack's photographs. Sampled October 4, 2026 with Pillow and numpy
// from the site's own 2200 px renditions (site/public/photos/<id>/2200.webp), not invented.
//
//   FLAMES   DSC_7346 (jerusalem-20250208-002, "The candles"). The flames' cores are blown out and touch, so each
//            flame is found by its tip: a pixel of the core mask (luminance over 215) with no core pixel in the 5 x 4 px
//            box above it; tips within 4 px across and 8 px down are one flame; the core's run down from the tip (at
//            least 7 px) gives its foot. 27 flames could be told apart this way (the frame holds more: those hidden
//            behind the two heads and those fused into a neighbour are not here). Each is [u, v, h]: the foot of the
//            flame as a fraction of the frame's width and height, and the core's height as a fraction of the frame's
//            height. `group` is the stand it belongs to, split where the gap across is over 0.05 of the frame.
//   colours  DSC_7346: median sRGB of the core (luminance over 245), of the flame's edge (red over 240, blue under 80),
//            of the tapers lit, half lit and in shadow (three bands of orange by red and green), and of the wall
//            behind (luminance 6 to 25). The halo is the first thread's ring sample round the one isolated flame
//            (lab/_holy-cities-door-palette.ts, FLAME.rings): 57% of white 1.5 px outside the core, 16% at 3.5 px,
//            8% at 5.5 px, in a frame 1200 px high. The floor's two colours are the stone pedestal at the frame's left
//            edge where the candles light it (the left 8% of the width, 48 to 66% of the height): the median of its
//            pixels of luminance 30 to 60, and of 60 to 120. `shaft` is the column's shaft over that pedestal at its
//            brightest (the left 80 px of the 2200, rows 1080 to 1280: the 90th percentile of each channel; its median
//            is 102 31 1). The church the ground draws is that column repeated: a square plinth, a round base, a
//            plain shaft, as the frame's left edge shows them; the columns behind the candles in the frame carry
//            blocks and a lintel, which is where the ground's blocks and arches come from (the arches are drawn).
//   dome     IMG_1763 (rome-first-20250414-001): median sRGB inside the dome of the window glass (luminance over
//            235), of the gilding in three bands, of the blue-green of the pilasters, and of the lantern's eye.
//
// Not sampled, and drawn: how long each taper is and where it stands in the sand (the photograph's are hidden), the
// tray's lip and its stem, the floor and its paving, how many columns there are, how far apart and how tall, the
// arches over them, where the stands are set down the floor, the blue at a flame's
// foot (the photograph's are blown out there), every flame's motion.

/** [u, v, h, group]: the flame's foot in the frame (fractions of width and height), its core's height, its stand. */
export const FLAMES: readonly (readonly [number, number, number, number])[] = [
  [0.0986, 0.5391, 0.014, 0],
  [0.1036, 0.5372, 0.019, 0],
  [0.2145, 0.5088, 0.0041, 1],
  [0.2164, 0.5233, 0.0117, 1],
  [0.225, 0.5291, 0.0149, 1],
  [0.2323, 0.5237, 0.0194, 1],
  [0.2377, 0.5242, 0.0113, 1],
  [0.2409, 0.5228, 0.0122, 1],
  [0.2464, 0.4993, 0.0072, 1],
  [0.2632, 0.5047, 0.0235, 1],
  [0.2759, 0.4993, 0.0149, 1],
  [0.2795, 0.5029, 0.0199, 1],
  [0.4014, 0.4799, 0.009, 2],
  [0.4155, 0.4885, 0.0235, 2],
  [0.4291, 0.488, 0.0099, 2],
  [0.435, 0.5052, 0.0095, 2],
  [0.4445, 0.5187, 0.014, 2],
  [0.4491, 0.5269, 0.0104, 2],
  [0.4495, 0.4023, 0.0072, 2], // the one tall taper
  [0.4555, 0.5002, 0.0063, 2],
  [0.47, 0.479, 0.0059, 2],
  [0.47, 0.5025, 0.0199, 2],
  [0.4723, 0.5246, 0.0131, 2],
  [0.4773, 0.5034, 0.0086, 2],
  [0.4786, 0.4903, 0.0248, 2],
  [0.485, 0.484, 0.0104, 2],
  [0.4877, 0.4808, 0.0059, 2],
];

/** The frame of DSC_7346 (the 2200 px rendition is 2200 x 2215). */
export const FRAME_AR = 3535 / 3559;
/** A flame of the photograph, tip to foot, as a share of the frame's height: about 46 px of the 2215, read off the
 *  larger flames with their orange rim (the cores above are cut at luminance 215 and read shorter; the first thread
 *  measured 21 px in a 1200 px frame, 0.0175, through the core alone). */
export const FLAME_H = 0.021;
/** The median of the sampled core heights, to turn each `h` into "taller or shorter than most". */
export const FLAME_H_MEDIAN = 0.0117;

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

/** DSC_7346. */
export const CANDLE = {
  core: rgb('#fffdf7'),
  edge: rgb('#fd9c25'),
  taperLit: rgb('#cc5c06'),
  taperMid: rgb('#892c02'),
  taperDark: rgb('#3c0e01'),
  wall: rgb('#190601'),
  halo: rgb('#914e30'),
  stone: rgb('#5e1d01'),
  stoneLit: rgb('#9b3a01'),
  shaft: rgb('#a84104'),
} as const;

/** IMG_1763. */
export const DOME = {
  glass: rgb('#ebede9'),
  goldBright: rgb('#cfa06c'),
  gold: rgb('#ad7c44'),
  goldDeep: rgb('#7d512a'),
  teal: rgb('#507a82'),
  eye: rgb('#cfc0b3'),
} as const;
