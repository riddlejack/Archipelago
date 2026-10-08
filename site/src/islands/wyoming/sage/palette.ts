// The sage's colours, sampled from Jack's frames (sRGB 0-255; the patches are recorded in SOURCES below) and then
// lifted to albedo: a photograph records lit colour, so the brightest fifth of a sunlit patch stands in for the
// surface's own colour and the darkest fifth for what the shade inside a crown does to it.
import * as THREE from 'three/webgpu';

const srgb = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);

export const SOURCES = {
  leafTip: 'DSC_8047 crop [520,420,180,80] and [700,80,200,80], brightest fifth (159,158,132) / (160,159,133)',
  leafMid: 'DSC_8047 crop [700,80,200,80] mean (130,128,106); pointing [560,760,60,40] mean (115,105,88)',
  leafDeep: 'DSC_8047 crop [520,420,180,80] darkest fifth (62,60,48); pointing [450,755,80,50] darkest fifth (52,47,45)',
  stalk: 'DSC_8047 crop [200,150,120,90] brightest fifth (171,168,137); pointing [880,855,75,45] brightest fifth (147,134,105)',
  bark: 'DSC_8047 crop [740,200,110,110] darkest fifth (29,26,24), mean (79,73,67); pointing [585,810,22,30] (80,73,67)',
  deadWood: 'DSC_8047 crop [740,200,110,110] brightest fifth (153,142,130)',
  rabbitLeaf: 'pointing [390,920,90,35] mean (87,84,53), brightest fifth (109,106,67); atlas rabbitbrush tones (124,110,55), (111,108,72)',
  rabbitFlower: 'atlas rabbitbrush tones (143,118,66), (138,125,42) and the flower heads of 8692-01',
  earth: 'pointing [700,830,40,30] trail dust mean (147,136,129), brightest fifth (166,155,148); DSC_8047 crop [820,520,140,70] mean (155,142,133), brightest fifth (200,187,176)',
} as const;

export const PALETTE = {
  leafTip: srgb(148, 143, 112),
  leafMid: srgb(112, 108, 82),
  leafDeep: srgb(58, 57, 40),
  stalkTip: srgb(178, 168, 124),
  stalkLow: srgb(124, 118, 84),
  twig: srgb(124, 118, 96),
  barkDark: srgb(58, 50, 45),
  barkLight: srgb(120, 108, 98),
  deadDark: srgb(110, 102, 94),
  deadLight: srgb(182, 172, 160),
  rabbitDeep: srgb(86, 88, 46),
  rabbitLeaf: srgb(150, 146, 80),
  rabbitFlower: srgb(224, 180, 40),
  earth: srgb(176, 162, 146),
  earthDark: srgb(140, 126, 112),
  litter: srgb(96, 86, 76),
} as const;
