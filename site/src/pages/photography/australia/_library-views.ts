// Where Jack stood for each library photograph, and which way he looked: read by eye from the photographs, so
// approximate. Plan units as in _library-plan.ts (the octagon's apothem is 1, y up; its faces at 0°, 45°, ...;
// the desks run toward its corners). Angles in degrees, counter-clockwise from +x.
//
// - Untitled-32 (and Untitled-6, nine seconds earlier, and the four-fold made from it): from the gallery, near the
//   end of a desk that runs toward the camera (the long desk down the right of the frame), looking a little left
//   of the dais (the dais sits right of centre).
// - Untitled-30 (and Untitled-7 as shot, and its four-fold): from the gallery on a wedge's centre line, looking
//   straight at the dais over the table in that wedge (the sleeper's), the desks either side converging on it.
// - Untitled-37: on the floor, at a wedge table, the dais to the right of the frame and a desk running across
//   behind the reader.
// The places relative to one another along the gallery are not known; they are placed plausibly.
// The lens: 30 mm on the D7500's DX sensor (45 mm equivalent), about 44° across.
import { PHOTO } from './_room';

export interface View {
  x: number;
  y: number;
  /** look direction, degrees */
  dir: number;
  /** horizontal field of view, degrees */
  fov: number;
  where: string;
}

const polar = (r: number, deg: number) => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180)] as const;
const FOV = (2 * Math.atan(23.5 / 2 / 30) * 180) / Math.PI; // DX width 23.5 mm, 30 mm lens

const A = (() => {
  const a = -67.5 - 7; // just off the end of the desk at -67.5°
  const [x, y] = polar(1.0, a);
  return { x, y, dir: a + 180 + 8, fov: FOV, where: 'from the gallery' };
})();
const B = (() => {
  const a = -135;
  const [x, y] = polar(1.0, a);
  return { x, y, dir: a + 180, fov: FOV, where: 'from the gallery' };
})();
const C = (() => {
  // on the floor beside the wedge table at 180°, looking across the desk at 157.5° with the dais to the right
  const [x, y] = polar(0.8, 172);
  const toCentre = Math.atan2(-y, -x) * (180 / Math.PI);
  return { x, y, dir: toCentre + 16, fov: FOV, where: 'on the floor' };
})();

export const VIEWS: Record<string, View> = {
  [PHOTO.lone]: A,
  [PHOTO.libraryFull]: A,
  [PHOTO.libraryFold]: A,
  [PHOTO.sleeper]: B,
  [PHOTO.sleeperFull]: B,
  [PHOTO.sleeperFold]: B,
  [PHOTO.greenLamps]: C,
};
