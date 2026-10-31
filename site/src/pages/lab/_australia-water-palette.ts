// Colours for the water passage, sampled from Jack's photographs (1200 px previews of the finals,
// medians of small patches), not invented. sRGB hex; the shader mixes in linear light.
//
//   Untitled-15..18 (one surf notch from the clifftop, 30 mm, 1/800 s): the teal body, the dark blue
//   over submerged rock, the brown kelp on the rock, the foam in light and in its own shade, the
//   aerated blue-grey around the foam.
//   Untitled-23 / -24 (the swell in ranks, 230-250 mm): the deep water above the shelf.
//   Untitled-12 (pink sand into turquoise, from above): turquoise shallows, the pale water over sand,
//   the wet sand and the dry sunlit sand.

/** The coast section's flat CSS ground, and the dry sand the shader draws (wet sand, sand under water
 *  are derived from it). The canvas hands over to it with no seam: at the foot of the sea it draws
 *  exactly this colour. A quiet pale warm sand, oklch(0.90 0.035 72), chosen by the design thread to
 *  sit under the photographs (Untitled-12's sunlit sand, #fecdb6, is too pink to be a page ground). */
export const SAND_GROUND = '#eddbc5';

export const WATER_PALETTE = {
  /** the top of the sea: Untitled-24 deep blue (#035d96) with Untitled-23's darker teal (#014c62) */
  deep: '#06476a',
  /** the teal body of the notch frames: Untitled-15 #07536d, #0a5675 */
  body: '#07536d',
  /** lighter teal patches in the body: Untitled-15 #0f5e76, #1e627a */
  body2: '#13627a',
  /** milky aerated water behind a broken wave: Untitled-16 #6c8ea8, #6a8ba7; Untitled-15 #61849d;
   *  thinning to Untitled-16 #306c87 and Untitled-18 #406e8b */
  aerated: '#5f8ea6',
  /** turquoise over sand, 1-2 m: Untitled-12 #609da6, #6198a5 */
  turq: '#4f97a4',
  /** brighter turquoise, Untitled-12 #79adab */
  turq2: '#79adab',
  /** pale water over sand, a hand deep: Untitled-12 #bdb6ae */
  pale: '#c2b8ae',
  /** wet sand by the swash: Untitled-12 #dabba9, #e3b7a4 */
  wet: '#e0b4a1',
  /** dry sunlit sand in the frame: Untitled-12 #fecdb6 */
  dry: '#fbcdb8',
  /** dark blue over submerged rock: Untitled-17 #15213e, Untitled-18 #101933 */
  rock: '#15213e',
  /** lighter blue over rock: Untitled-15 #33476d, Untitled-18 #3c4f75 */
  rock2: '#2c3c64',
  /** rock and kelp just awash: Untitled-18 #2d231c */
  kelp: '#2d241d',
  /** foam in light: Untitled-15 #d6dbe2 .. #dbdfe6, lifted a step */
  foam: '#e5e9ef',
  /** foam in its own shade: Untitled-16 #93a0b1 */
  foamShade: '#8d9aac',
  /** the hollows of churned white water, in its own shade: medians of the mid-tone pixels inside the
   *  foam masses of Untitled-15 #919eab, -16 #8c96a8, -18 #8898a7 */
  foamHollow: '#8c98a8',
  /** translucent lip of a steepening front (the green-teal of Untitled-23's faces) */
  lip: '#1f8492',
  /** a high, hazy sky, seen in the water only as a faint sheen */
  sky: '#b9c7d6',
  /** the library's lamplight, for the glow outside the iris */
  amber: '#e09a4a',
} as const;

export type WaterPaletteKey = keyof typeof WATER_PALETTE;
