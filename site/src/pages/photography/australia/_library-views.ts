// Where Jack stood for each library photograph, and which way he looked, on the room as the 1912 plan draws it
// (_library-plan.ts: G, PLACES; the plan's 12 o'clock is east, 9 o'clock north, 6 o'clock the west door). The places
// themselves live in _library-plan.ts PLACES, so the drawn plan, the rail's plan and these views share one set.
// How each was read (October 3, 2026), approximate:
//
// - The sides of the room. The 1912 plan gives the dais two flights of steps, on its north and south faces. In
//   Untitled-7 (the sleeper, as shot) the camera looks straight up one flight, so the sleeper's table is on the
//   north-south axis; in Untitled-6 and -32 (the lone reader from the gallery) the steps are at the dais's left and
//   right ends, so her table is on the east-west axis; in Untitled-37 the far wall behind the dais is one of the four
//   main faces (a door under a pediment, the loggia's balustrade above), with a diagonal face's balcony to its left.
//   So the two tables are a quarter of the room apart. Which pair of sides (reader west and sleeper north, or reader
//   east and sleeper south) the photographs cannot settle; Jack's own clock (October 1: the reader at 6, the sleeper
//   toward 10, behind him from the top left) chooses west and north. The orange sleeper in Untitled-32 is Jack's
//   composite, so his place there is not evidence.
// - The lone reader from above (Untitled-32, Untitled-6 nine seconds earlier, and the four-fold made from it): she
//   sits at the table on the west wedge's centre line. The camera: fitted to the photograph (her head, the table's
//   two lamp posts and the dais's centre, by a pinhole model; 67 px RMS on a 1,440 px frame), on the first gallery
//   (about 15 ft up) over the west wall a little south of the door (plan angle -80°), looking 8° left of the dais and
//   17° down.
// - The reader under the green lamps (Untitled-37): the same reader at her table (Jack, October 1: from a little further left, a floor lower, nearer her table); fitted the same way, 60 px RMS: on the floor by the
//   west wall, nearer the door (-86°), looking 14° left of the dais.
// - The one sleeper (Untitled-30, and Untitled-7 as shot, and its four-fold): the man in orange at the outer end of
//   the table on the north wedge's centre line; the camera on the gallery over the north door, directly behind him,
//   looking at the dais.
// The lens: 30 mm on the D7500's DX sensor (45 mm equivalent), about 43° across.
import { PLACES, type Station } from './_library-plan';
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

const FOV = (2 * Math.atan(23.5 / 2 / 30) * 180) / Math.PI; // DX width 23.5 mm, 30 mm lens

/** the two people, plan units */
export const SUBJECTS = {
  reader: { ...PLACES.reader, label: 'the reader' },
  sleeper: { ...PLACES.sleeper, label: 'the sleeper' },
};

const view = (s: Station): View => ({ x: s.x, y: s.y, dir: s.dir, fov: FOV, where: s.level === 'gallery' ? 'from the gallery' : 'from the floor', level: s.level });
const A = view(PLACES.gallery);
const C = view(PLACES.floor);
const B = view(PLACES.sleeperGallery);

export const VIEWS: Record<string, View> = {
  [PHOTO.lone]: A,
  [PHOTO.libraryFull]: A,
  [PHOTO.libraryFold]: A,
  [PHOTO.greenLamps]: C,
  [PHOTO.sleeper]: B,
  [PHOTO.sleeperFull]: B,
  [PHOTO.sleeperFold]: B,
};
