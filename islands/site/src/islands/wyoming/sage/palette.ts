// The sage's colours. Jack's frames give what the camera recorded (sRGB 0-255; the patches are in SOURCES); the
// albedos below are what the leaf, wood and shade materials need for the lit, tone-mapped crown to come out there
// under the island's own light (sun 3.6 at 49 degrees, fill 1.25, ACES at exposure 1: types.ts LIGHT, wyoming/def.ts).
// They were set by measuring renders against the patches (the study page), not by eye.
//
// The marks for a sunlit crown: brightest fifth (159,158,132), darkest fifth (62,60,48), mean (121,110,87).

export const SOURCES = {
  leafBright: 'wyoming-20250808-004 crop [520,420,180,80] and [700,80,200,80], brightest fifth (159,158,132) / (160,159,133)',
  leafMean: 'wyoming-20250811-023 [880,855,75,45] mean (121,110,87); wyoming-20250808-004 crop [700,80,200,80] mean (130,128,106)',
  leafDark: 'wyoming-20250808-004 crop [520,420,180,80] darkest fifth (62,60,48); wyoming-20250811-023 [450,755,80,50] darkest fifth (52,47,45)',
  stalk: 'wyoming-20250808-004 crop [200,150,120,90] brightest fifth (171,168,137); wyoming-20250811-023 [880,855,75,45] brightest fifth (147,134,105)',
  bark: 'wyoming-20250808-004 crop [740,200,110,110] darkest fifth (29,26,24), mean (79,73,67); wyoming-20250811-023 [585,810,22,30] (80,73,67)',
  deadWood: 'wyoming-20250808-004 crop [740,200,110,110] brightest fifth (153,142,130)',
  rabbitLeaf: 'wyoming-20250811-023 [390,920,90,35] mean (87,84,53), brightest fifth (109,106,67)',
  rabbitFlower: 'wyoming-20250811-011 [300,1000,800,238] the yellow clusters: mean (186,146,46), brightest fifth (209,163,66), darkest fifth (163,129,23); the cover frame foreground heads mean (176,148,61)',
  earth: 'wyoming-20250811-023 [700,830,40,30] trail dust mean (147,136,129); wyoming-20250808-004 crop [820,520,140,70] mean (155,142,133)',
} as const;

/** sRGB 0-255 to linear 0-1 */
const lin = (r: number, g: number, b: number): [number, number, number] => {
  const f = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return [f(r), f(g), f(b)];
};

/** Albedo, linear. For each kind of blade: the colour at its foot and at its tip. */
export const PALETTE = {
  sageFoot: lin(100, 98, 76),
  sageTip: lin(148, 148, 118),
  /** the crown's body under the outer sprays: older leaves, less silver. Its dark comes from its depth (materials.ts),
   *  not from here: his crowns' darkest fifth (62,60,48) is as warm as their mean, so the body is no greener than the sprays. */
  innerFoot: lin(116, 114, 90),
  innerTip: lin(136, 134, 104),
  stalkFoot: lin(150, 142, 112),
  stalkTip: lin(196, 188, 150),
  rabbitFoot: lin(92, 102, 68),
  rabbitTip: lin(140, 150, 104),
  /** rabbitbrush's young stems are felted, pale green-grey, not bark */
  rabbitStem: lin(150, 156, 126),
  /** his rabbitbrush in the cover frame's foreground: mean (176,148,61), brightest fifth (206,177,100), darkest (150,123,37) */
  flowerFoot: lin(168, 116, 12),
  flowerTip: lin(214, 160, 22),
  grassFoot: lin(112, 114, 64),
  grassTip: lin(196, 180, 118),
  seedFoot: lin(178, 158, 110),
  seedTip: lin(204, 184, 136),
  dryFoot: lin(118, 106, 88),
  dryTip: lin(160, 146, 122),
  barkDark: lin(78, 70, 64),
  barkLight: lin(150, 138, 124),
  deadDark: lin(128, 120, 112),
  deadLight: lin(192, 184, 174),
  /** the stand-in earth of the study page */
  earth: lin(176, 162, 146),
  earthDark: lin(140, 126, 112),
  litter: lin(110, 100, 90),
} as const;

// HIS COVER'S SAGE (E21, bead site-npg5; Jack's night review, November 6: colour the flora toward his cover
// photograph). The sage in the cover's left foreground (wyoming-20250808-001, 2200 px, box [20,900,400,1100]) is
// silvery grey-green: mean (105,108,97), brightest 40% (151,160,155). The island's sage at its start view read warmer
// and yellower: mean (103,99,78), brightest 40% (155,147,123). The leaves (sprays and the crown's body) are moved part
// of the way, per channel in linear light x (0.96, 1.07, 1.25); stalks, rabbitbrush, grass and wood keep theirs.
// ?flora=old: the colours above, as before (setFlora, called by the bend before anything is built; the lip's worker
// gets the flag in its input).
const FLORA = {
  sageFoot: lin(98, 101, 85),
  sageTip: lin(145, 153, 131),
  innerFoot: lin(114, 118, 100),
  innerTip: lin(133, 138, 115),
};
/** the palette as it was before E21 (?flora=old) */
export const PALETTE_OLD = { ...PALETTE };
/** the palette with his cover's sage (the default) */
const PALETTE_NEW = { ...PALETTE, ...FLORA };
Object.assign(PALETTE, FLORA);
/** Old (true) or his cover's (false) sage colours, in place in PALETTE: called before any material reads it. */
export function setFlora(old: boolean): void {
  Object.assign(PALETTE, old ? PALETTE_OLD : PALETTE_NEW);
}
