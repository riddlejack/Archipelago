// Where Jack stood for each library photograph, and which way he looked: read from the photographs and his own
// account (review, October 1, 2026, which gave positions as on a clock face), so approximate. Plan units as in
// _library-plan.ts (the octagon's apothem is 1, y up; 12 o'clock is up, so 6 o'clock is -90°, 10:30 is 135°; the
// desks run toward the corners, the tables sit on the wedges' centre lines at k·45°).
//
// - Untitled-32, the lone reader from above (and Untitled-6, nine seconds earlier, and the four-fold made from it):
//   the reader sits at the table at 6 o'clock; the camera is on the gallery just to the right of her (seen from
//   the centre), looking in over her table toward the dais, which sits right of the frame's middle; the desk that
//   runs toward the camera is the one down the right of the frame.
// - Untitled-37, a reader under the green lamps: the same reader at her table, from the floor, a little to the
//   left of the gallery viewpoint and closer to her table, the dais to the right of the frame.
// - Untitled-30, the one sleeper (and Untitled-7 as shot, and its four-fold): the man in orange at the table at 10:30
//   (one table round from noon; he is in the background of Untitled-32, three tables back from the reader); the camera
//   is on the gallery at 10:30, directly behind him, looking in toward the centre.
// The lens: 30 mm on the D7500's DX sensor (45 mm equivalent), about 43° across.
import { G } from './_library-plan';
import { PHOTO } from './_room';

export interface View {
  x: number;
  y: number;
  /** look direction, degrees */
  dir: number;
  /** horizontal field of view, degrees */
  fov: number;
  where: string;
  level: 'gallery' | 'floor';
}

const D = Math.PI / 180;
const polar = (r: number, deg: number) => [r * Math.cos(deg * D), r * Math.sin(deg * D)] as const;
const toward = (x: number, y: number, tx: number, ty: number) => Math.atan2(ty - y, tx - x) / D;
const FOV = (2 * Math.atan(23.5 / 2 / 30)) / D; // DX width 23.5 mm, 30 mm lens

/** the subjects' tables (plan units): the reader's at 6 o'clock, the sleeper's at 10:30 */
export const SUBJECTS = {
  reader: { x: 0, y: -G.tableR, label: 'the reader' },
  sleeper: { x: G.tableR * Math.cos(135 * D), y: G.tableR * Math.sin(135 * D), label: 'the sleeper' },
};

const A: View = (() => {
  const [x, y] = polar(1.0, -74);
  return { x, y, dir: toward(x, y, 0, 0) + 9, fov: FOV, where: 'from the gallery', level: 'gallery' };
})();
const C: View = (() => {
  const [x, y] = polar(0.86, -81);
  // facing the reader's table with the dais to the right of the frame
  return { x, y, dir: toward(x, y, 0, 0) + 14, fov: FOV, where: 'from the floor', level: 'floor' };
})();
const B: View = (() => {
  const [x, y] = polar(1.0, 135);
  return { x, y, dir: toward(x, y, 0, 0), fov: FOV, where: 'from the gallery', level: 'gallery' };
})();

export const VIEWS: Record<string, View> = {
  [PHOTO.lone]: A,
  [PHOTO.libraryFull]: A,
  [PHOTO.libraryFold]: A,
  [PHOTO.greenLamps]: C,
  [PHOTO.sleeper]: B,
  [PHOTO.sleeperFull]: B,
  [PHOTO.sleeperFold]: B,
};
