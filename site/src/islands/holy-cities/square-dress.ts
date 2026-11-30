// The square dressed for the Mass of Palm Sunday, 13 April 2025 (behind ?probe=crowd, with probe-crowd.ts): what
// stood on the sagrato, the steps and the square that morning, each at its true size, in plain materials, no words.
//
// DRAWN FROM WHAT (references gathered by a4, wave A: the session's hc/wave/a4-camera-square/ref and dl)
//  - The altar, its canopy and its stair, the ambo and its two lecterns: his -001 (09:12), and the day's broadcast, looked
//    at from above and up the axis (November 29; nothing of it is here): CANOPY, DAIS. All of it stands on the middle
//    door's axis (frame.ts AXIS_S) with the fan over the steps and the crowd's aisle.
//  - The steps: grass in wedges and olive bushes about 1 m tall on the fan over the steps (steps-fan.ts, November 29;
//    -001's foreground), the grey lane up its middle; clipped round shrubs in pots by the altar and the ambo. The
//    trees, the bushes and the shrubs are trees.ts's (round three, b3).
//  - Olive trees: large ones by Peter and Paul at the foot of the sagrato and round the obelisk (the Governorate's
//    release for the day, in the references file).
//  - The red hanging with its white field from the central loggia (-001).
//  - Crowd barriers: white panels with an X lattice (-010, DSC_7159) along the central aisle and across the foot of
//    the steps; heaps of olive branches about 1 m high behind them near the obelisk (-010).
//  - The camera scaffold: galvanised tube, a platform with a two-rail guard, by the Braccio di Costantino (-003).
//  - Two giant screens before the colonnade (DSC_7159).
//  - The grey stand of seats on the roof of the north corridor, the Braccio di Costantino, behind its balustrade and
//    its saints (ROOF_STAND, November 6; DSC_7159 from the dome: rows of grey seats along the corridor, facing the
//    square, rising toward the outer wall, the façade's attic figures in front of its western end). Until November 6
//    it stood on the paving beside the corridor, 16 by 8 m in five 0.8 m tiers, with the seated crowd inside it
//    (Jack: "the platform ... has swallowed the crowd; they're inside of the blocks"; "I don't know if the steps were
//    that high and that wide").
//  - Two TV cameras on tripods, one on the scaffold's platform and one on a riser by the roof stand (TV_CAMERAS,
//    November 6): the cameras the screens' broadcast is filmed from (broadcast.ts).
//
// ESTIMATED (not from a source): every placement off the axis (the screens', the scaffold's, the roof stand's, the
// heaps' and the obelisk's olives), the potted shrubs' places, the barriers' panel (2.5 by 1.1 m), the screens' size (9 by 5 m on a 3 m stand), the roof
// stand's (ROOF_STAND: its reach along the corridor read off DSC_7159 against the saints' bays, about five of them from
// the façade; its eight rows 0.9 m deep and 0.35 m apart, on a deck 1.2 m over the roof, read off its shadows and tubes), the hanging's (4.1 by 6.2 m, read from -001
// against the shafts).
import { BoxGeometry, BufferAttribute, BufferGeometry, DataTexture, DoubleSide, InstancedMesh, LatheGeometry, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh as ThreeMesh, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry, RGBAFormat, SRGBColorSpace, UnsignedByteType, Vector2 } from 'three/webgpu';
import { abs, attribute, color, float, floor, fract, fwidth, hash, max, min, mix, mod, mx_noise_float, normalWorldGeometry, positionGeometry, positionWorld, sin, smoothstep, step, texture, uniform, vec2, vec3 } from 'three/tsl';
import { windTime } from './wind';
import type { IslandContext } from '../types';
import { mapTrees } from './context';
import { F as FACADE_F, FWD as FACADE_FWD, LOGGIA_MARBLE } from './facade';
import { LOGGIA } from './loggia';
import { loggiaDress } from './loggia-dress';
import { FACADE_TO_WORLD, where } from './materials';
import { AXIS_S, FLOOR_Y, SLAB, site } from './frame';
import { MAP_BOLLARDS } from './square-map';
import { Mesh, ball, box, lathe, matMul, matRotX, matRotY, matScale, matTranslate, prism, tube, type Mat4, type P2, type V3 } from './geom';
import { FAN, OVAL_HALF, PLATFORM, fanSurface, groundY, onFan, platformProfile, rampY, standY } from './levels';
import { FAN_BUSHES, bushParts, fanGrass, fanMaterial, fanStone } from './steps-fan';
import HANGING_URL from './data/hanging-dsc6834.webp?url';
import { addTrees, type Kind, type Stand, type TreesInfo } from './trees';
import { POT_RIM, addRomeTrees, type RomeTreesInfo } from './plants';

/** Site to world: along (east of the obelisk), south of the axis. */
const Z0 = -(SLAB.a0 + SLAB.a1) / 2;
const X0 = (SLAB.s0 + SLAB.s1) / 2;
/** The fan's turf over its stone (version 5: his is laid in rolls 3 to 4 cm thick, 5 px of 4000 at its cut edge; 5 cm stood
 *  in slabs from a camera this low), and how far its plate reaches past each wedge for the ragged rim. */
const TURF = 0.04, GRASS_RIM = 0.06;
const RAD = Math.PI / 180;
/** THE CANOPY (November 29: his -001 and the day's broadcast, solved together): its east and west faces, half its width to
 *  the fascia and to the roof's eave, the fascia's foot and the roof's top over the sagrato under its middle (11.78 and
 *  12.53 m at the front), and how far it falls toward the façade. Its two posts are slabs 0.25 m across and 0.87 m along,
 *  outside the roof's sides at the middle of its depth. It stands 14 m nearer the square than it did: until November 29 it
 *  was placed through a camera solved 9 m too far south. (Version 5, with his lens at its solved height: seven of its corners
 *  in DSC_6834 to 9 px of 5568 with its plan as it was and its heights 12.0 m at the front's foot and 12.7 m at its roof;
 *  it falls 0.22 m to the back, where the camera a metre too high had made that 0.58.) Good to about 30 cm. */
export const CANOPY = { east: -145.3, west: -154.25, half: 4.46, eave: 4.65, clear: 4.32, top: 5.1, fall: 0.22, post: [-149.4, -150.27, 4.55, 4.8] } as const;
/** THE DAIS: its floor (world y) and the foot of its stair, the stair's treads (each [its front (along), half its width]
 *  up from the sagrato: the lower ones rounded at their ends), its front and its back and half its width, its
 *  parapet's top. From the same two. (Version 5: the six noses' rows in DSC_6834 stand at 7.63, 7.80, 7.98, 8.16, 8.35 and
 *  8.52 m, at either end of the row of priests alike: risers of 0.18 m from 7.44, which is the LiDAR's sagrato there, 7.41.
 *  They had been 0.15 m from 7.33, under it. The floor, the parapet and the altar with them.) */
export const DAIS = {
  floor: 8.7, foot: 7.44, east: -145.95, west: -155.2, mid: 0.6, half: 5.05, rim: 8.75, apron: 8.33, opening: 3.3,
  stair: [[-143.9, 4.45], [-144.25, 4.3], [-144.6, 4.0], [-144.95, 3.67], [-145.3, 3.3], [-145.65, 3.3]],
} as const;
/** The altar under the canopy: its middle, its front, half its width, the footpace it stands on and its top. */
export const ALTAR_A = -151;
const ALTAR = { front: -150, back: -152, half: 2.5, pace: 8.84, top: 9.82 } as const;
/** A box by site extents. */
const sbox = (a0: number, a1: number, s0: number, s1: number, y0: number, y1: number): Mesh =>
  box(X0 - Math.max(s0, s1), y0, Math.min(a0, a1) + Z0, X0 - Math.min(s0, s1), y1, Math.max(a0, a1) + Z0);
/** The matrix that puts a local object (x north, z east) at a site point, turned by yaw degrees about up. */
const at = (a: number, s: number, y: number, yaw = 0): Mat4 => matMul(matTranslate(X0 - s, y, a + Z0), matRotY(yaw * RAD));
/** A piece placed (adds through a small mesh, so the winding pass runs over the piece only). */
const put = (into: Mesh, o: Mesh, m: Mat4): void => void into.add(new Mesh().add(o, m));

/** The two giant screens before the colonnade (DSC_7159), south of the axis first: where each stands (site metres, the
 *  paving's height) and its turn, degrees, toward the axis and a little east, where the crowd stands. The face is
 *  SCREEN_FACE in the screen's own frame (screenFrame): x across, to the right of someone facing it; y up; z out of the
 *  face, toward them. ESTIMATED: as the header says. */
export const SCREENS = [1, -1].map((sg) => {
  const a = -40, s = sg * (OVAL_HALF.across - 17);
  return { a, s, y: groundY(a, s), turn: sg > 0 ? 90 - 31 : -90 + 31 };
});
export const SCREEN_FACE = { x0: -4.5, x1: 4.5, y0: 3.1, y1: 8.0, z: 0.09 } as const;
/** Screen k's own frame in the world (column-major). */
export const screenFrame = (k: number): Mat4 => at(SCREENS[k].a, SCREENS[k].s, SCREENS[k].y, SCREENS[k].turn);

/** THE ROOF STAND (November 6; the header): rows of seats on the north corridor's roof, which stands 15.3 m over the
 *  side ramp's paving and rakes with it (basilica-front.ts CORRIDOR, levels.ts RAMP). DSC_7159 (from the dome; crop
 *  x 1000-1560, y 2380-2860) shows a scaffold grandstand: a blue-grey stepped deck raised on tubes off the roof (the
 *  tubes open under its western end), about eight rows of light grey seats along the corridor facing the square, a
 *  walkway of the roof's own tile between its front and the balustrade, its back against the outer edge, an aisle with
 *  a stair between blocks. Raised, its front row sees the sagrato over the 1.7 m balustrade (a seated eye 2.4 m over
 *  the roof, 3 m behind it, clears it by 0.2 m toward the altar), as a stand on the bare roof could not.
 *  The corridor's inner face (toward the square) and outer face as metres south at a point along (the map's corners,
 *  basilica-front.ts); the stand in blocks `block` m long with `aisle` m between them from `a0` (by the façade) east
 *  to `a1`; `rows` rows from `front` m behind the inner face, each `tread` deep and `rise` over the one before, the
 *  first `step` over the roof; seats `pitch` m apart along a row. */
export const ROOF_STAND = { a0: -193, a1: -149, block: 8, aisle: 1, rows: 8, front: 2.4, tread: 0.9, rise: 0.35, step: 1.2, roof: 15.3, pitch: 0.55 } as const;
const lineS = (a: number, a0: number, s0: number, a1: number, s1: number): number => s0 + ((a - a0) * (s1 - s0)) / (a1 - a0);
/** The north corridor's faces as metres south (its inner face toward the square, its outer face). */
export const corridorNorth = (a: number): { inner: number; outer: number } => ({ inner: lineS(a, -87.83, -49.55, -196, -54.47), outer: lineS(a, -87.64, -59.91, -196, -65.39) });
/** The corridor's roof over the world's zero at a point along (it rakes with the ramp, unheld). */
export const corridorRoofY = (a: number): number => rampY(a) + ROOF_STAND.roof;
/** The stand's blocks: each [west, east] along (west the façade's end, the higher roof). */
export const roofBlocks = (): [number, number][] => {
  const R = ROOF_STAND, out: [number, number][] = [];
  for (let b0 = R.a0; b0 + 2 < R.a1; b0 += R.block + R.aisle) out.push([b0, Math.min(R.a1, b0 + R.block)]);
  return out;
};
/** Row r's tread of the block [west, east]: its top (world y; level along the block, set at its higher west end) and
 *  its south edge (toward the square, set at the block's middle). */
export const roofRow = (west: number, east: number, r: number): { y: number; s: number } => ({
  y: corridorRoofY(west) + ROOF_STAND.step + r * ROOF_STAND.rise,
  s: corridorNorth((west + east) / 2).inner - ROOF_STAND.front - r * ROOF_STAND.tread,
});
/** Every seat of the stand: its middle (site along, south), its tread's top (world y), and whether someone sits in it
 *  (a fixed share, hashed from the seat, so the dressing and the crowd agree: the dressing draws the empty seats, the
 *  crowd its people in theirs; probe-crowd.ts). ?roofstand=empty leaves every seat empty. ESTIMATED: the share (about
 *  two in three; the guests and the press at a Mass the square has filled; DSC_7159, the day after, has it empty). */
const ROOF_MODE = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('roofstand') : null;
export const ROOF_TAKEN = ROOF_MODE === 'empty' ? 0 : 0.65;
/** WHO SITS WHERE THEY SEE (bead site-1mk9, November 7; Jack, his handoff of November 6: "people being up in the
 *  rafters here with no view"). From above the façade's north end the stand's west block read as people packed in a
 *  trench, and it is one: a ray from each seated eye (1.15 m over its tread) to the altar (the dais's top + 1.2 m),
 *  against the island's own buildings (sf-checks seatrays.mjs, 520 seats), found the façade's north-east corner in
 *  the way of nearly every seat of the westmost block (82 seats; the corner in plan on the altar's line through
 *  ROOF_SIGHT, so a seat west of that line sees the façade's flank), and the balustrade's pedestal in the way of each
 *  other block's three westmost front seats (12). Those seats are left empty, and the westmost block whole (most of
 *  it sees nothing: a section nobody was given); every other seat is taken at the share as before. ?roofstand=full: every seat at the share, as it was (the trench full); ?roofstand=empty: none. */
const ROOF_SIGHT: [number, number] = [-183.1, -50.0];
/** Whether the seat (site along, south; its row, and its place in the row from the block's west end) sees the altar. */
export const roofSeatSees = (a: number, s: number, r: number, i: number): boolean => {
  const [ca, cs] = ROOF_SIGHT, A = ALTAR_A;
  // (the seat east of the altar's line through the façade's corner: the turn from the corner's way to the seat's)
  if ((ca - A) * s - cs * (a - A) < 0) return false;
  return !(r === 0 && i < 3);
};
export function roofSeats(): { a: number; s: number; y: number; taken: boolean }[] {
  const R = ROOF_STAND, out: { a: number; s: number; y: number; taken: boolean }[] = [];
  for (const [west, east] of roofBlocks()) {
    const n = Math.floor((east - west - 0.5) / R.pitch), a0 = (west + east) / 2 - ((n - 1) * R.pitch) / 2;
    // (a block most of whose seats see nothing is left empty whole, as a section nobody was given: the westmost)
    let seeing = 0;
    for (let r = 0; r < R.rows; r++) for (let i = 0; i < n; i++) if (roofSeatSees(a0 + i * R.pitch, roofRow(west, east, r).s - 0.55, r, i)) seeing++;
    const open = seeing >= 0.5 * n * R.rows;
    for (let r = 0; r < R.rows; r++) {
      const row = roofRow(west, east, r);
      for (let i = 0; i < n; i++) {
        const a = a0 + i * R.pitch;
        const h = Math.sin(a * 12.9898 + r * 78.233) * 43758.5453;
        const sees = ROOF_MODE === 'full' || (open && roofSeatSees(a, row.s - 0.55, r, i));
        out.push({ a, s: row.s - 0.55, y: row.y, taken: sees && h - Math.floor(h) < ROOF_TAKEN });
      }
    }
  }
  return out;
}
/** The broadcast camera's riser on the roof's walkway, east of the stand, in the bay between two saints (their pairs
 *  stand every 9.84 m along the balustrade, at -137.0 and -146.9; basilica-front.ts), so its lens clears the
 *  balustrade and looks between the figures at any of its subjects: its middle (along, south) and its deck over the
 *  roof. ESTIMATED: all of it (a common TV riser, 1.6 m square and 1.2 m high). */
export const ROOF_RISER = { a: -142, s: corridorNorth(-142).inner - 1.1, half: 0.8, deck: 1.2 } as const;

/** The olive trees' stone planters, 1.7 m square (addSquareDress): by Peter and Paul at the foot of the steps, and round
 *  the obelisk, 16 m out; (along, south, yaw degrees). */
export const OLIVE_PLANTERS: readonly [number, number, number][] = [
  ...([[-123.0, 27.5], [-123.0, 38.6], [-123.0, -27.5], [-123.0, -38.6]] as [number, number][]),
  ...[45, 135, 225, 315].map((deg) => [16 * Math.cos(deg * RAD), 16 * Math.sin(deg * RAD)] as [number, number]),
].map(([a, s], k) => [a, s, k * 37] as [number, number, number]);

/** Where the crowd keeps clear of the dressing on the paving (probe-crowd.ts): oriented rectangles, site metres, about
 *  a centre (a, s) turned `yaw` degrees as `at` turns things, half-sizes `hx` (the local x, north at yaw 0) and `hz`
 *  (east). The scaffold's 3 by 3 m (with its tubes' feet), each screen's frame on its legs, and the olives' stone
 *  planters (OLIVE_PLANTERS: four of them stood among the first rows of seats, the chairs and their sitters sunk in the
 *  boxes; the proxy's walk of f47b2af4, November 6). */
export const DRESS_CLEAR: readonly { a: number; s: number; yaw: number; hx: number; hz: number }[] = [
  { a: -125 + 1.5, s: -40 - 1.5, yaw: 0, hx: 1.75, hz: 1.75 },
  ...SCREENS.map((sc) => ({ a: sc.a, s: sc.s, yaw: sc.turn, hx: 4.95, hz: 0.6 })),
  ...OLIVE_PLANTERS.map(([a, s, yaw]) => ({ a, s, yaw, hx: 0.85, hz: 0.85 })),
];
/** THE BARRIERS' LINES (crowd barriers: barrier(), set down in addSquareDress): both sides of the central aisle, and
 *  across the foot of the steps, as rectangles like DRESS_CLEAR's over each line's panels and their feet (0.32 m either
 *  side). The crowd keeps clear of them by less than of the dressing (crowdClear). Until November 6 the steps' line
 *  stood 1.6 m off the steps' foot, through the first row (the proxy's walk: shins through the X panels, a man astride
 *  a rail); now 0.6 m off it, between the steps and the first row's feet. ESTIMATED: both lines' places. */
export const AISLE_BARRIER_S = 3.7;
export const STEPS_BARRIER_A = PLATFORM.east + 0.6;
// (the lines' ends: the aisle's last panel ends 4.5 m off the steps' foot, the steps' line 53 m out)
const AISLE_BARRIER_A: [number, number] = [PLATFORM.east + 4.5, -28];
const STEPS_BARRIER_S: [number, number] = [3.7, 53];
const BARRIER_CLEAR: readonly { a: number; s: number; yaw: number; hx: number; hz: number }[] = [-1, 1].flatMap((sg) => [
  { a: STEPS_BARRIER_A, s: (sg * (STEPS_BARRIER_S[0] + STEPS_BARRIER_S[1])) / 2, yaw: 0, hx: (STEPS_BARRIER_S[1] - STEPS_BARRIER_S[0]) / 2, hz: 0.32 },
]);
const inRects = (rects: readonly { a: number; s: number; yaw: number; hx: number; hz: number }[], a: number, s: number, pad: number): boolean => {
  for (const r of rects) {
    // the point in the piece's own frame: world x is X0 - s, z is a + Z0, so the offset is (r.s - s, a - r.a)
    const wx = r.s - s, wz = a - r.a, c = Math.cos(r.yaw * RAD), sn = Math.sin(r.yaw * RAD);
    const lx = wx * c - wz * sn, lz = wx * sn + wz * c;
    if (Math.abs(lx) < r.hx + pad && Math.abs(lz) < r.hz + pad) return true;
  }
  return false;
};
/** The paved way kept clear round the fan's rim (the broadcast: 3 to 6 m, its bollards and no barrier along it). */
const FAN_CLEAR = 3.2;
/** Whether a person (or a seat) at (a, s) keeps clear of the dressing by `pad` metres, of the fan and the way round it, and of the barriers' lines by
 *  BARRIER_PAD (probe-crowd.ts: those that do not are left out once every lot is drawn). */
const BARRIER_PAD = 0.22;
export function crowdClear(a: number, s: number, pad: number): boolean {
  return dressClear(a, s, pad) && !inRects(BARRIER_CLEAR, a, s, Math.min(pad, BARRIER_PAD)) && !onFan(a, s, FAN_CLEAR + Math.min(pad, BARRIER_PAD));
}
/** Whether the paving point (a, s) is clear of the dressing by `pad` metres. */
export function dressClear(a: number, s: number, pad: number): boolean {
  return !inRects(DRESS_CLEAR, a, s, pad);
}

/** THE TV CAMERAS (November 6, the screens' broadcast: broadcast.ts). At a papal Mass the giant screens carry the
 *  Vatican's live pictures, from cameras round the square. Two stand here, each a modest broadcast camera (a box body,
 *  a zoom lens with its hood, a viewfinder, a handle, a pan bar) on a fluid head and a tripod, at their true size in
 *  plain materials: one on the camera scaffold by the Braccio di Costantino (his -003), in the platform's corner toward
 *  the altar; one on the top row of the stand on the north corridor's roof (DSC_7159; ROOF_STAND), toward the aisle.
 *  Each station: the head's pivot
 *  (site along, south; the floor it stands on, world metres) and what it rests aimed at (world). The head turns to
 *  its shot while that camera is on air (broadcast.ts); it casts no shadow (the slab's map is drawn once), the
 *  tripod does. ESTIMATED: the stations, every size (a shoulder-height head, 1.3 m over the floor). */
export const TV_CAMERAS = [
  { a: -125 + 0.75, s: -40 - 0.75, floor: groundY(-125, -40) + 2.42, rest: [-AXIS_S, 9.6, ALTAR_A + Z0] as [number, number, number] },
  // (on its riser on the north corridor's roof, beside the stand, toward the aisle: November 6, the stand moved there)
  { a: ROOF_RISER.a, s: ROOF_RISER.s, floor: corridorRoofY(ROOF_RISER.a) + ROOF_RISER.deck, rest: [0, 2.5, -105 + Z0] as [number, number, number] },
];
/** THE CAMCORDER AT THE ALTAR (bead site-sxih, November 7; Jack, his handoff of November 6: "Where are the cameramen,
 *  though? I remember them being out in the crowd somewhere"): his -008 (Francis at the altar, from the square) has a
 *  third operator at its right edge, a man in a dark suit with a professional camcorder at his eye, standing
 *  beyond the altar's north end and filming Francis behind it. Here: a standing figure (probe-crowd.ts layout, its
 *  `phone` stance, the hands up at the face) at `a`, `s` on the paving by the dais's north side (behind the canopy's post
 *  from his spot: at 09:12 nobody stood there),
 *  facing `aim` (site along, south: behind the altar's middle), and the camcorder in his hands
 *  (addSquareDress: a dark body with its handle, a lens and its hood, the eyecup at his right eye), `hand` in his own
 *  frame (x his left, y up from his feet, z ahead). ESTIMATED: his place, the camcorder's size (a shoulder camcorder's 34 cm).
 */
export const ALTAR_CAMCORDER = { a: ALTAR_A - 0.5, s: -4.75, aim: [ALTAR_A - 1.8, AXIS_S] as [number, number], hand: [-0.07, 1.6, 0.27] as [number, number, number] };
/** The camcorder operator's feet (world y) and heading (radians, +z toward +x), and the world point he films. */
export const camcorderPlace = (): { y: number; yaw: number; aim: [number, number, number] } => {
  const C = ALTAR_CAMCORDER, y = standY(C.a, C.s);
  const dx = -(C.aim[1] - C.s), dz = C.aim[0] - C.a;
  return { y, yaw: Math.atan2(dx, dz), aim: [X0 - C.aim[1], DAIS.floor + 1.4, C.aim[0] + Z0] };
};
/** The head's pivot over the floor, and the lens's front in the head's own frame (x across, y up, z along the lens). */
export const TV_HEAD = { pivot: 1.3, lens: [0, 0.12, 0.62] as [number, number, number] };

/** THE SEATS ON THE SAGRATO (November 23, 2026; Jack, of his cover DSC_6834 at 09:12: "on the right side, we have people
 *  sitting in chairs, like facing the center". November 29, of the way there: "there were more people standing off to
 *  the side up here ... I think this was filled in over here").
 *  WHERE, FROM WHAT: the day's broadcast, its plan read off frames taken from above (the log, rome-colour-2026-11-29), and
 *  his frame for what it holds. Either side of the canopy the rows run along the axis and face it. NORTH, the guests:
 *  a long dark-wood kneeler padded in red along 10.9 m south of the axis's other side, two rows of red chairs behind it
 *  (his frame: guests in dark coats, a bishop in magenta, many chairs still empty), then rows of dark chairs out to 29 m.
 *  SOUTH, three kneelers with red chairs for the cardinals and bishops, empty until the procession brings them, and
 *  twelve rows of priests in white and red behind (DEEP_BLOCKS; seated by 09:47, the broadcast).
 *  Each block: rows `rows` of red chairs (metres south, the front row nearest the axis), chairs every 0.6 m along each run
 *  in `runs` (along, from east to west), facing the axis; `share` of each row's chairs taken; a kneeler GUEST_RAIL.ahead
 *  before each row in `rails`. ESTIMATED: the pitches, the shares, the aisles between runs. */
export const GUEST_BLOCKS = [
  { side: -1, rows: [-11.7, -12.95], rails: [0], runs: [[-139.8, -146.2], [-147.4, -152.2]] as [number, number][], share: [0.5, 0.42], bishop: [-146.2, -11.7] as [number, number] | null },
  { side: 1, rows: [14.7, 16.3], rails: [1], runs: [[-140.2, -146.6], [-147.8, -154.2]] as [number, number][], share: [0, 0], bishop: null },
  { side: 1, rows: [17.5], rails: [0], runs: [[-140.2, -146.6], [-147.8, -154.2], [-155.2, -160.6]] as [number, number][], share: [0], bishop: null },
] as const;
/** The rows behind them (dark chairs, the crowd's own: probe-crowd.ts): `n` rows from `s0`, `step` m apart (signed), along
 *  each run, `share` taken by `who`. */
export const DEEP_BLOCKS = [
  { who: 'guest', side: -1, s0: -14.3, step: -1.2, n: 3, runs: [[-141.0, -153.8]] as [number, number][], share: 0.8 },
  { who: 'guest', side: -1, s0: -17.9, step: -1.2, n: 3, runs: [[-141.0, -153.8], [-155.0, -161.6]] as [number, number][], share: 0.82 },
  { who: 'guest', side: -1, s0: -21.5, step: -1.2, n: 6, runs: [[-141.0, -153.8], [-155.0, -168.6]] as [number, number][], share: 0.82 },
  { who: 'priest', side: 1, s0: 18.9, step: 1.3, n: 12, runs: [[-141.0, -153.6], [-155.0, -168.2]] as [number, number][], share: 0.86 },
] as const;
/** THE SINGERS' STAND on the portico's landing south of the door (the broadcast): four tiers of dark coats behind a drape of
 *  dusty rose. (The broadcast has another north of it, in white surplices, from the Mass's start; his frame at 09:12 looks
 *  straight at its place and nobody is there, so it is left out.) */
export const SINGERS = [
  { who: 'singer', s0: 14.0, s1: 27.0, share: 0.9 },
] as const;
export const SINGERS_AT = { front: -178.6, tread: 1.1, rise: 0.28, tiers: 4, y: 10.15, floor: 0.75, pitch: 0.58 } as const;
/** The chairs' pitch along a row, and the rail's distance before the front row and its drape's foot and top. */
export const GUEST_PITCH = 0.6, GUEST_RAIL = { ahead: 0.75, y0: 0.76, y1: 0.86 } as const;
export interface GuestSeat {
  /** its middle (site along, south), the floor (world y) and the way it faces (radians, as three turns about +y) */
  a: number;
  s: number;
  y: number;
  yaw: number;
  /** someone sits in it (probe-crowd.ts dresses them; the chair is drawn here either way) */
  taken: boolean;
  bishop: boolean;
  /** the row, 0 the front */
  row: number;
}
/** Every guest's seat on the sagrato (GUEST_BLOCKS), taken or not by a hash of the seat, so the dressing (the chairs)
 *  and the crowd (the people in them) agree. */
export function guestSeats(): GuestSeat[] {
  const out: GuestSeat[] = [];
  for (const B of GUEST_BLOCKS) {
    const yaw = B.side < 0 ? -Math.PI / 2 : Math.PI / 2;
    let best = -1, bestD = 1e9;
    B.rows.forEach((s, row) => {
      for (const [e, w] of B.runs) {
        const n = Math.floor((e - w) / GUEST_PITCH + 1e-6) + 1;
        for (let i = 0; i < n; i++) {
          const a = e - i * GUEST_PITCH;
          const h = Math.sin(a * 12.9898 + s * 78.233) * 43758.5453;
          out.push({ a, s, y: standY(a, s), yaw, taken: h - Math.floor(h) < B.share[row], bishop: false, row });
          const d = B.bishop ? Math.hypot(a - B.bishop[0], s - B.bishop[1]) : 1e9;
          if (d < bestD) (bestD = d), (best = out.length - 1);
        }
      }
    });
    if (best >= 0) out[best].taken = out[best].bishop = true;
  }
  return out;
}
/** Two more cameras on tripods by the south seats' front corner, an operator behind each (the broadcast; they do not turn):
 *  where they stand (site along, south). */
export const STEPS_CAMERAS: readonly [number, number][] = [[-136.2, 25.2], [-140.6, 28.9]];
export interface TvCamera {
  /** the turning head (its matrix is set from position and rotation: rotation.y the heading, rotation.x the tilt down) */
  head: ThreeMesh;
  /** its pivot in the world */
  pivot: [number, number, number];
}

/** The tripod of a TV camera standing on `floor` (world y) at the world point (x, z): three legs from the top plate to
 *  feet 0.45 m out, a centre column, the fluid head's base. */
function tripod(x: number, floor: number, z: number): Mesh {
  const m = new Mesh(), top = floor + TV_HEAD.pivot - 0.1;
  for (let k = 0; k < 3; k++) {
    const a = (k * 2 * Math.PI) / 3 + 0.4;
    m.add(tube([[x + 0.45 * Math.cos(a), floor, z + 0.45 * Math.sin(a)], [x + 0.06 * Math.cos(a), top, z + 0.06 * Math.sin(a)]], () => 0.014, 6, [Math.cos(a + 1.6), 0, Math.sin(a + 1.6)]));
  }
  m.add(tube([[x, top - 0.55, z], [x, top, z]], () => 0.022, 8, [1, 0, 0]));
  m.add(box(x - 0.07, top, z - 0.07, x + 0.07, top + 0.06, z + 0.07));
  return m;
}

/** A TV camera's head in its own frame (the pivot at the origin, the lens along +z): the body dark grey, the lens, its
 *  hood and the viewfinder's eyecup black, as vertex colours. */
function cameraHead(): BufferGeometry {
  const body = new Mesh(), black = new Mesh();
  body.add(box(-0.065, -0.04, -0.07, 0.065, 0.0, 0.07));
  body.add(box(-0.075, 0.0, -0.3, 0.075, 0.25, 0.15));
  body.add(box(-0.02, 0.25, -0.17, 0.02, 0.29, 0.06));
  body.add(box(-0.14, 0.2, -0.02, -0.075, 0.27, 0.12));
  body.add(tube([[0.05, -0.03, -0.1], [0.13, -0.12, -0.72]], () => 0.012, 6, [1, 0, 0]));
  black.add(tube([[0, 0.12, 0.15], [0, 0.12, 0.5]], (k) => (k === 0 ? 0.05 : 0.056), 12, [0, 1, 0]));
  black.add(box(-0.08, 0.04, 0.5, 0.08, 0.2, 0.62));
  black.add(box(-0.13, 0.215, -0.07, -0.085, 0.255, -0.02));
  const geo = new BufferGeometry(), parts = [[body, 0x2c2f33], [black, 0x101113]] as const;
  const p: number[] = [], n: number[] = [], c: number[] = [], idx: number[] = [];
  for (const [m, hex] of parts) {
    m.finish();
    const base = p.length / 3, col = [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255].map((v) => Math.pow(v, 2.2));
    p.push(...m.p);
    n.push(...m.n);
    for (let k = 0; k < m.vertices; k++) c.push(...col);
    idx.push(...m.i.map((i) => i + base));
  }
  geo.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  geo.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(c), 3));
  geo.setIndex(new BufferAttribute(new Uint32Array(idx), 1));
  geo.computeBoundingSphere();
  return geo;
}
/** A point of the site at height y, in the world. */
const world = (a: number, s: number, y: number): [number, number, number] => [X0 - s, y, a + Z0];
/** A crowd barrier, 2.5 m along local z, 1.1 m high: posts, rails, the X lattice and two feet. */
function barrier(): Mesh {
  const m = new Mesh(), L = 2.5, H = 1.1, w = 0.045;
  for (const z of [0.05, L - 0.05]) m.add(box(-w, 0.08, z - w, w, H, z + w));
  m.add(box(-w, H - 0.05, 0, w, H, L));
  m.add(box(-w, 0.12, 0, w, 0.17, L));
  const d = Math.hypot(L, H - 0.2), ang = Math.atan2(H - 0.2, L);
  for (const sg of [1, -1]) {
    const piece = box(-0.02, -0.02, -d / 2, 0.02, 0.02, d / 2);
    m.add(new Mesh().add(piece, matMul(matTranslate(0, 0.15 + (H - 0.2) / 2, L / 2), [1, 0, 0, 0, 0, Math.cos(ang), sg * Math.sin(ang), 0, 0, -sg * Math.sin(ang), Math.cos(ang), 0, 0, 0, 0, 1])));
  }
  for (const z of [0.05, L - 0.05]) m.add(box(-0.32, 0, z - 0.05, 0.32, 0.08, z + 0.05));
  return m;
}

/** THE HANGING (November 23: his own frame, rectified). His -001 has it at 285 by 410 px: a deep red velvet in
 *  vertical folds with a thin gold line round its edge, a cream-white field (57 per cent of the width, from 19 to 82
 *  per cent of the height), Francis's arms small in the middle of it (the pale blue shield, the mitre and keys, the
 *  motto's scroll), and four gold cross-rosettes in the red, top, bottom, left and right. The face drawn here before
 *  had a brighter red, a heavy gold frame, crosses in the corners and a large dark shield, and lay upside down (a
 *  DataTexture's first row is its foot); hangingFaceDrawn is now only a plain stand-in while the picture loads, or if
 *  it does not. The picture is data/hanging-dsc6834.webp, made by data/rectify-hanging.py (its corners read at 5x on the
 *  4096 rendition) at 288 by 414, its own size; lit as photographed, so its albedo is the photograph in linear light
 *  times HANGING_GAIN, the façade's gain from photographed to albedo (materials.ts PLASTER_GAIN). Its size: 3.9 by
 *  5.6 m (it was 4.1 by 6.2: 7 per cent wider and 13 per cent taller than his on screen at the last frame), its head
 *  0.55 m under the balcony's rail. (November 29: the same picture, lifted to his November 22 edit, which is paler by
 *  a quarter and its reds richer: HANGING_GAIN 1.21 to 1.32, HANGING_RED more on the velvet, its golds and blues paler.)
 *  (Version 7: hung from the balcony's rail where his is, 2.46 m out (loggia.ts), not 1.3, over the balcony's cornice and down
 *  2.72 m out: there its corners read 19.28 at the head and 13.36 m at the foot, 3.95 m wide at the head and 3.67 at the foot,
 *  its south edge drawn in by its folds.) */
const HANGING = { w: 3.95, h: 5.85, top: 19.275, px: [288, 414] as [number, number] } as const;
const HANGING_GAIN = 1.32, HANGING_RED = [1.35, 1.14, 1.43] as const;
function hangingFace(ctx: IslandContext): ThreeMesh {
  const [W, H] = HANGING.px;
  const fallback = hangingFaceDrawn(W, H);
  const tex = new DataTexture(new Uint8Array(fallback), W, H, RGBAFormat, UnsignedByteType);
  tex.colorSpace = SRGBColorSpace;
  tex.flipY = false;
  tex.generateMipmaps = true;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  // the picture, drawn foot first (the texture's first row is its foot), into the same texture
  ctx.hold(
    fetch(HANGING_URL)
      .then((r) => r.blob())
      .then((b) => createImageBitmap(b))
      .then((bmp) => {
        const cv = new OffscreenCanvas(W, H), g = cv.getContext('2d')!;
        g.translate(0, H);
        g.scale(1, -1);
        g.drawImage(bmp, 0, 0, W, H);
        (tex.image.data as Uint8Array).set(g.getImageData(0, 0, W, H).data);
        tex.needsUpdate = true;
      })
      .catch((e) => console.warn('holy-cities dress: the hanging picture did not load', e)),
  );
  // in the façade's frame: x out toward the square, z south; the cloth just clear of the balcony's front
  const x0 = FACADE_F + FACADE_FWD, M = new Matrix4().fromArray(FACADE_TO_WORLD);
  const face = new PlaneGeometry(HANGING.w, HANGING.h, 8, 24).rotateY(Math.PI / 2);
  const back = new BoxGeometry(0.04, HANGING.h, HANGING.w, 1, 24, 8).translate(-0.04, 0, 0);
  // (down the rail's face, over the cornice, then straight down; its sides where his frame has them, read on the plane 2.5 m
  // out and carried along its rays to where the cloth is)
  for (const g of [face, back]) {
    const p = g.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const t = 0.5 - p.getY(k) / HANGING.h, u = p.getZ(k) / HANGING.w + 0.5, o = 2.46 + 0.25 * Math.min(1, Math.max(0, t / 0.27)) + 0.02 * t, d = o - 2.5;
      const left = 1.99 - 0.27 * t + 0.15 * d, right = -1.98 + 0.02 * t + 0.205 * d;
      p.setXYZ(k, x0 + o + p.getX(k), HANGING.top - (HANGING.top - 13.435) * t - (0.33 - 0.08 * t) * d, right + (left - right) * u);
    }
    g.applyMatrix4(M);
    g.computeVertexNormals();
  }
  const mat = new MeshPhysicalNodeMaterial({ roughness: 1, metalness: 0, specularIntensity: 0 });
  const cloth = texture(tex).rgb, pale = smoothstep(0.1, 0.35, cloth.g);
  mat.colorNode = mix(cloth.mul(vec3(...HANGING_RED)), mix(vec3(cloth.dot(vec3(0.2126, 0.7152, 0.0722))), cloth, 0.3), pale).mul(HANGING_GAIN);
  // (the key's shadow looked up off the cloth, as the façade's stone does: on the cloth's own face the shadow map's
  // grain quilted the white field, and by a different amount from one visit to the next)
  mat.receivedShadowPositionNode = positionWorld.add(normalWorldGeometry.mul(0.3));
  const m = new ThreeMesh(face, mat);
  m.add(new ThreeMesh(back, new MeshStandardNodeMaterial({ color: 0x5a1015, roughness: 0.85, metalness: 0 })));
  m.name = 'dress.hanging';
  m.castShadow = m.children[0].castShadow = true;
  m.receiveShadow = m.children[0].receiveShadow = true;
  return m;
}

/** The hanging while its photograph loads (or if it does not): his layout, plain (the red, the cream field, the gold
 *  line), its pixels foot first as the texture wants them. */
function hangingFaceDrawn(W: number, H: number): Uint8ClampedArray {
  const cv = new OffscreenCanvas(W, H), g = cv.getContext('2d')!;
  g.translate(0, H);
  g.scale(1, -1);
  g.fillStyle = '#5c1418';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = '#8a6a3a';
  g.lineWidth = 2;
  g.strokeRect(6, 6, W - 12, H - 12);
  g.fillStyle = '#c4c6c4';
  g.fillRect(W * 0.215, H * 0.19, W * 0.57, H * 0.63);
  return g.getImageData(0, 0, W, H).data;
}

/** THE SAGRATO'S FURNITURE IN ONE DRAW (November 23): the guests' chairs and rails, the ambo, the gilded lectern, the
 *  altar and what stands on it, the chair, the door's garlands. Each piece keeps its own colour (sRGB, as his frames
 *  show it) and finish (roughness, metalness: the gilt is metal) as vertex attributes, so the lot is one mesh and one
 *  material, where the ambo and altar alone had been two (`wood`, `gilt`). */
class Furnish {
  readonly m = new Mesh();
  readonly col: number[] = [];
  readonly fin: number[] = [];
  /** a piece in site-frame world metres, or through `mat` */
  put(o: Mesh, hex: number, rough: number, metal = 0, mat?: Mat4): void {
    const n0 = this.m.vertices;
    this.m.add(mat ? new Mesh().add(o, mat) : o);
    const c = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((v) => Math.pow(v / 255, 2.2));
    for (let k = n0; k < this.m.vertices; k++) {
      this.col.push(c[0], c[1], c[2]);
      this.fin.push(rough, metal);
    }
  }
  mesh(name: string): { mesh: ThreeMesh; triangles: number } {
    this.m.finish();
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(this.m.p), 3));
    geo.setAttribute('normal', new BufferAttribute(new Float32Array(this.m.n), 3));
    geo.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    geo.setAttribute('fin', new BufferAttribute(new Float32Array(this.fin), 2));
    geo.setIndex(new BufferAttribute(new Uint32Array(this.m.i), 1));
    geo.computeBoundingSphere();
    const mat = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
    const fin = attribute('fin', 'vec2');
    mat.roughnessNode = fin.x;
    mat.metalnessNode = fin.y;
    const mesh = new ThreeMesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    return { mesh, triangles: this.m.triangles };
  }
}
/** The furniture's colours (sRGB) and finishes. ESTIMATED from his -001 at 1:1 and -008 (Francis at the altar):
 *  the chairs' red and the rails' darker velvet, the ambo's mid-brown wood and its red panels, the altar's dark
 *  red-brown frontal, the gilt, the wax. */
const FUR = {
  chair: 0x9a1f2a, chairLeg: 0x2b2522, drape: 0x761620, rail: 0x3a2a22,
  amboWood: 0x6f4328, amboPanel: 0x4a0e12, gilt: 0x7f6338, giltDeep: 0x6b4f28, giltDark: 0x5f4128, board: 0x735d4c, altar: 0x3e1914, cloth: 0xece8de, wax: 0xeee9da,
  crossWood: 0x2a1c14, floor: 0x8e6544, nose: 0x8e4632, band: 0x7a2020, carpet: 0x6f141e, rug: 0x6e5a50, rugEdge: 0x4e3a40, marble: 0xd9d4c8, rose: 0xb09aa0, stem: 0x4a3a2a, turf: 0x2e3828, base: 0x18171a, brass: 0xa48a5a, silver: 0x6f7173, upholstery: 0x7c5a47, garland: 0x2c4424, garlandLight: 0x4b6435, mic: 0x1a1b1d,
} as const;

/** A red guests' chair in its own frame (the sitter faces +z, the seat at the crowd's chair's height: probe-crowd.ts
 *  chair(), 0.455 m), as his -001 has them: red seat and back, dark legs. */
function guestChair(f: Furnish, m: Mat4): void {
  f.put(box(-0.22, 0.4, -0.21, 0.22, 0.465, 0.22, ['y-']), FUR.chair, 0.8, 0, m);
  f.put(box(-0.21, 0.465, -0.265, 0.21, 0.93, -0.2), FUR.chair, 0.8, 0, m);
  for (const [x, z] of [[-0.19, 0.19], [0.19, 0.19], [-0.19, -0.23], [0.19, -0.23]]) f.put(box(x - 0.016, 0, z - 0.016, x + 0.016, 0.4, z + 0.016, ['y-', 'y+']), FUR.chairLeg, 0.6, 0.2, m);
}

/** A gilt candlestick 0.95 m high with its candle (unlit at 09:12), foot at the origin (his -001 and -008: tall
 *  baroque sticks with knops, the candles about as tall again). */
function candlestick(): { gilt: Mesh; wax: Mesh } {
  const gilt = lathe([[0.17, 0], [0.17, 0.05], [0.1, 0.1], [0.06, 0.2], [0.09, 0.27], [0.05, 0.34], [0.04, 0.5], [0.075, 0.58], [0.04, 0.66], [0.035, 0.84], [0.09, 0.9], [0.1, 0.95], [0.001, 0.95]], { segments: 10, crease: 60 });
  const wax = lathe([[0.045, 0.95], [0.045, 1.82], [0.001, 1.84]], { segments: 8, crease: 60 });
  return { gilt, wax };
}

/** THE DOOR'S GARLANDS (November 23; his -001: the two small columns either side of the red curtain are wound with a
 *  garland of palm leaves, a dark green band climbing in a spiral, about five turns from the plinth to under the
 *  capital, its leaves standing off it). In the façade's frame (facade.ts dress(): the middle door's columns stand
 *  0.6 m out from the wall at 2.45 + 0.62 m either side, 0.85 m across, from their plinths at 1.0 m to 11.2 m; copied here, so a change there
 *  wants one here). A cord round the shaft and pairs of leaflets along it. ESTIMATED: the turns, the leaves' size. */
function garlands(f: Furnish): void {
  const M = FACADE_TO_WORLD, x0 = FACADE_F + FACADE_FWD + 0.6, R = 0.5, Y0 = 1.4, Y1 = 10.1, TURNS = 5;
  for (const sg of [-1, 1]) {
    const z0 = sg * (2.45 + 0.62), cord = new Mesh(), leaves = new Mesh(), light = new Mesh();
    const at = (t: number): V3 => {
      const th = t * TURNS * 2 * Math.PI * sg;
      return [x0 + R * Math.cos(th), Y0 + (Y1 - Y0) * t, z0 + R * Math.sin(th)];
    };
    const N = 320, line: V3[] = [];
    for (let k = 0; k <= N; k++) line.push(at(k / N));
    cord.add(tube(line, () => 0.08, 6, [0, 1, 0]));
    // a palm leaf's leaflets every 3 cm either side of the cord, lying along the shaft (so the garland reads as a band
    // a metre across from the square, as his does) and swept back along the spiral, standing a little off the stone
    for (let k = 0; k < N; k++) {
      const p = at(k / N), q = at((k + 1) / N);
      const ol = Math.hypot(p[0] - x0, p[2] - z0), o: V3 = [(p[0] - x0) / ol, 0, (p[2] - z0) / ol];
      const al = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), tt: V3 = [(q[0] - p[0]) / al, (q[1] - p[1]) / al, (q[2] - p[2]) / al];
      const bn: V3 = [o[1] * tt[2] - o[2] * tt[1], o[2] * tt[0] - o[0] * tt[2], o[0] * tt[1] - o[1] * tt[0]];
      const p0: V3 = [p[0] + o[0] * 0.06, p[1], p[2] + o[2] * 0.06];
      for (const side of [-1, 1]) {
        const j = Math.sin(k * 12.9898 + side * 4.1) * 43758.5453, r = j - Math.floor(j);
        const d: V3 = [-tt[0] * 0.55 + bn[0] * side * 0.8 + o[0] * 0.3, -tt[1] * 0.55 + bn[1] * side * 0.8, -tt[2] * 0.55 + bn[2] * side * 0.8 + o[2] * 0.3];
        const dl = Math.hypot(...d), L = 0.3 + 0.16 * r, w = 0.05;
        const tip: V3 = [p0[0] + (d[0] / dl) * L, p0[1] + (d[1] / dl) * L, p0[2] + (d[2] / dl) * L];
        const blade = new Mesh();
        const ia = blade.vert(p0, o), ib = blade.vert([p0[0] + tt[0] * w, p0[1] + tt[1] * w, p0[2] + tt[2] * w], o), ic = blade.vert(tip, o);
        blade.tri(ia, ib, ic);
        blade.backed(0.004);
        (r < 0.3 ? light : leaves).add(blade);
      }
    }
    f.put(cord, FUR.garland, 0.9, 0, M);
    f.put(leaves, FUR.garland, 0.85, 0, M);
    f.put(light, FUR.garlandLight, 0.85, 0, M);
  }
}

/** The red marble on the two pilasters beside the loggia's window (version 6; facade.ts LOGGIA_MARBLE): eight courses
 *  each, mottled from deep red to orange, with pale joints and white weathering that thickens to the foot, most of it on the
 *  north one. Each course's mean (its red and its share of white together) is DSC_6834's there, tuned to the model's light;
 *  where the mottling and the white patches fall is scattered (not his). */
const MARBLES = {
  // the south (left) and the north (right), top course to foot (sRGB as photographed)
  1: [0x84554d, 0x833b35, 0x8b4037, 0x893a31, 0x8f4137, 0x924439, 0x9a4b3d, 0x9b4d41],
  [-1]: [0xa55643, 0xa44e3c, 0xa04a3b, 0x9f4c3b, 0xa04e3d, 0xac604c, 0xa7624f, 0xa95d48],
} as const;
/** the share of each course that has weathered white */
const MARBLE_WHITE = { 1: [0.1, 0.03, 0.03, 0.04, 0.04, 0.05, 0.06, 0.08], [-1]: [0.05, 0.04, 0.05, 0.05, 0.06, 0.32, 0.36, 0.24] } as const;
/** from photographed to the model's own light, which is a little stronger on the north one */
const MARBLE_GAIN = { 1: [1.11, 1.04, 1.03], [-1]: [1.0, 0.97, 0.98] } as const;
function loggiaMarbles(f: Furnish): void {
  const M = FACADE_TO_WORLD, { v: [a, b], y: [y0, y1], out } = LOGGIA_MARBLE, x = FACADE_F + FACADE_FWD, n = 8, h = (y1 - y0) / n;
  const h2 = (i: number, j: number): number => { const r = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return r - Math.floor(r); };
  const noise = (u: number, v: number): number => {
    const i = Math.floor(u), j = Math.floor(v), e = u - i, g = v - j, p = e * e * (3 - 2 * e), q = g * g * (3 - 2 * g);
    return (h2(i, j) * (1 - p) + h2(i + 1, j) * p) * (1 - q) + (h2(i, j + 1) * (1 - p) + h2(i + 1, j + 1) * p) * q;
  };
  const NV = 13, NY = 13;
  for (const s of [-1, 1] as const) {
    MARBLES[s].forEach((hex, k) => {
      // (a course: a slab on the shaft's face, its front in cells of 5 cm whose vertices carry the mottling)
      const top = y1 - k * h, foot = top - h + 0.012, white = MARBLE_WHITE[s][k];
      const slab = new Mesh(), shade: number[] = [], pale: number[] = [];
      // (the patches run down, as his do: the noise is stretched upright)
      for (let j = 0; j <= NY; j++) for (let i = 0; i <= NV; i++) {
        const v = a + 0.004 + ((b - a - 0.004) * i) / NV, y = foot + ((top - foot) * j) / NY;
        slab.vert([x + out, y, s * v], [1, 0, 0], v, y);
        const c1 = noise(v * 3 + s * 17, y * 2.2), c2 = noise(v * 11 + s * 5, y * 8), c3 = noise(v * 26 + s * 31, y * 21);
        shade.push(Math.max(-1, Math.min(1, (c1 * 0.5 + c2 * 0.35 + c3 * 0.35 - 0.6) * 2.6)));
        const joint = Math.min(top - y, y - foot) < 0.06 ? 0.14 : 0;
        pale.push(noise(v * 7 + s * 41, y * 3.1) * 0.5 + noise(v * 19 + s * 23, y * 9) * 0.4 + c3 * 0.25 + joint);
      }
      for (let j = 0; j < NY; j++) for (let i = 0; i < NV; i++) {
        const q = j * (NV + 1) + i;
        if (s > 0) slab.quad(q, q + NV + 1, q + NV + 2, q + 1); else slab.quad(q, q + 1, q + NV + 2, q + NV + 1);
      }
      const n0 = f.m.vertices, g = MARBLE_GAIN[s], cut = [...pale].sort((p, q) => p - q)[Math.floor(pale.length * (1 - white))];
      f.put(slab, 0xffffff, 1, 0, M);
      const lin = [16, 8, 0].map((sh, c) => Math.pow((((hex >> sh) & 255) * g[c]) / 255, 2.2)), dust = [0xc2, 0xb4, 0xac].map((c) => Math.pow(c / 255, 2.2));
      for (let q = 0; q < shade.length; q++) for (let c = 0; c < 3; c++) {
        const p = Math.max(0, Math.min(0.6, (pale[q] - cut) * 4.5 + 0.22));
        f.col[(n0 + q) * 3 + c] = lin[c] * (1 + [0.16, 0.46, 0.4][c] * shade[q]) * (1 - p) + dust[c] * p;
      }
      // its edges, and the joint under it
      const flat = [16, 8, 0].reduce((o, sh, c) => o | (Math.min(255, Math.round(((hex >> sh) & 255) * g[c])) << sh), 0);
      f.put(box(x + out - 0.12, foot, Math.min(s * (a + 0.004), s * b), x + out, top, Math.max(s * (a + 0.004), s * b), ['x-', 'x+']), flat, 1, 0, M);
      f.put(box(x + out - 0.12, top - h, Math.min(s * (a + 0.01), s * b), x + out - 0.012, foot, Math.max(s * (a + 0.01), s * b), ['x-', 'y-', 'y+']), 0xa8796a, 1, 0, M);
    });
  }
}

/** The portico's bronze gates (version 6; DSC_6834 shows them in the arch beside the middle door and, under the canopy, in
 *  the next arch and the door past it): 0.8 m behind the wall's face, two posts, a grille of scrolls with a shield in its
 *  middle between two rails (4.26 to 5.81 m in the arches, 4.7 to 6.15 in the doors, read in his frame), and beside each post a
 *  strip of upright bars down to a plain panel; the middle stands open, dark. The scrolls' drawing is ESTIMATED. */
const BRONZE = { post: 0x1b2425, scroll: 0x56615f, shield: 0x232b2c, bar: 0x151b1c } as const;
function bronzeGates(f: Furnish): void {
  const M = FACADE_TO_WORLD;
  for (const [c, half, foot, top] of [[8.9, 1.7, 4.26, 5.81], [-8.9, 1.7, 4.26, 5.81], [21.97, 2.25, 4.7, 6.15], [-21.97, 2.25, 4.7, 6.15]] as const) {
    const x = FACADE_F + (Math.abs(c) < 14.6 ? FACADE_FWD : 0) - 0.8;
    const slab = (v0: number, v1: number, y0: number, y1: number, d: number, hex: number): void => f.put(box(x - d, y0, c + v0, x + d, y1, c + v1), hex, 0.7, 0.3, M);
    for (const s of [-1, 1]) slab(Math.min(s * half, s * (half - 0.12)), Math.max(s * half, s * (half - 0.12)), 0, top, 0.07, BRONZE.post);
    slab(-half, half, top - 0.2, top, 0.08, BRONZE.post);
    slab(-half, half, top - 0.03, top + 0.03, 0.11, BRONZE.post);
    slab(-half, half, foot, foot + 0.13, 0.07, BRONZE.post);
    // the grille: the shield and, to each side, two scrolled panels
    const cy = (foot + 0.13 + top - 0.2) / 2, h = (top - 0.2 - foot - 0.13) / 2;
    const arms: P2[] = ([[-0.24, 0.5], [-0.12, 0.6], [0, 0.52], [0.12, 0.6], [0.24, 0.5], [0.28, 0], [0.2, -0.5], [0, -0.85], [-0.2, -0.5], [-0.28, 0]] as P2[]).map(([p, q]) => [c + p, cy + q * h]);
    f.put(prism(arms, [x, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], -0.06, 0.06), BRONZE.shield, 0.6, 0.4, M);
    f.put(ball(1, 0, 8, 5), BRONZE.shield, 0.6, 0.4, matMul(M, matMul(matTranslate(x, cy + h * 0.72, c), matScale(0.07, h * 0.2, 0.15))));
    const scrolls = new Mesh(), w = (half - 0.12 - 0.3) / 2;
    const curl = (v: number, y: number, r: number, a0: number, turn: number, turns = 2.6): void => {
      const line: V3[] = [], N = turns > 2 ? 14 : 9;
      for (let k = 0; k <= N; k++) { const t = k / N, q = a0 + turn * t * Math.PI * turns, rr = r * (1 - 0.82 * t); line.push([x, y + rr * Math.sin(q), c + v + rr * Math.cos(q)]); }
      scrolls.add(tube(line, (_, t) => 0.032 - 0.004 * t, 3, [1, 0, 0]));
    };
    // (each panel: two large scrolls, four small ones in its corners and a leaf between them)
    for (const s of [-1, 1]) for (const u of [0, 1]) {
      const v = s * (0.3 + w * (u + 0.5)), r = Math.min(w * 0.4, h * 0.44), o = s * (u ? -1 : 1);
      curl(v - s * w * 0.04, cy + h * 0.45, r, u ? Math.PI : 0, o);
      curl(v + s * w * 0.04, cy - h * 0.45, r, u ? 0 : Math.PI, o);
      for (const [p, q] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) curl(v + p * w * 0.38, cy + q * h * 0.83, h * 0.15, p > 0 ? Math.PI : 0, p * q, 1.8);
      for (const p of [-1, 1]) curl(v + p * w * 0.36, cy, h * 0.17, (p > 0 ? 0.5 : 1.5) * Math.PI, p, 1.8);
      scrolls.add(ball(1, 0, 6, 4), matMul(matTranslate(x, cy, c + v), matScale(0.03, h * 0.16, 0.05)));
      slab(v + s * w * 0.5 - 0.018, v + s * w * 0.5 + 0.018, foot + 0.13, top - 0.2, 0.03, BRONZE.post);
    }
    f.put(scrolls, BRONZE.scroll, 0.6, 0.3, M);
    // the leaves beside the posts
    for (const s of [-1, 1]) {
      const at = (a: number, b: number): [number, number] => [Math.min(s * a, s * b), Math.max(s * a, s * b)], e = half - 0.12, i = half - 0.82;
      for (let v = i; v < e - 0.04; v += 0.11) slab(...at(v, v + 0.035), 1.1, foot, 0.018, BRONZE.bar);
      slab(...at(i - 0.05, i + 0.03), 0, foot, 0.04, BRONZE.post);
      slab(...at(i, e), 1.0, 1.1, 0.04, BRONZE.post);
      slab(...at(i, e), 0, 1.0, 0.025, BRONZE.bar);
    }
  }
}

/** The red curtain across the central door (his -001: crimson velvet hanging full in deep vertical folds, a valance with
 *  a gold fringe at the head), 4.9 m wide and 11.2 m high, its foot on the portico's floor. */
function curtain(): ThreeMesh {
  const x = FACADE_F + FACADE_FWD - 0.2, y0 = 0;
  const half = 2.45, H = 11.2, P = 0.34, AMP = 0.08, NX = 72, NY = 8;
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  const sheet = (top: number, bottom: number, dz: number, period: number, amp: number, rgb: [number, number, number], fringe: number) => {
    const base = pos.length / 3;
    for (let j = 0; j <= NY; j++) {
      const yy = bottom + ((top - bottom) * j) / NY;
      for (let i = 0; i <= NX; i++) {
        const xx = -half + (2 * half * i) / NX, ph = (xx / period) * Math.PI * 2;
        // (the frame's x is out of the façade, its z south: the cloth runs along z)
        pos.push(x + dz + amp * Math.sin(ph), y0 + yy, xx);
        const d = amp * Math.cos(ph) * ((Math.PI * 2) / period), l = Math.hypot(d, 1);
        nor.push(1 / l, 0, -d / l);
        const shade = 0.7 + 0.3 * Math.sin(ph);
        const gold = j === 0 && fringe > 0 ? 1 : 0;
        col.push(gold ? 0.62 : rgb[0] * shade, gold ? 0.45 : rgb[1] * shade, gold ? 0.16 : rgb[2] * shade);
      }
    }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const a = base + j * (NX + 1) + i, b = a + NX + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  };
  // (the valance to 9.25 m over the floor, its gold fringe under it: DSC_6834's fringe reads 9.1 to 9.3 m and the curtain's
  // head 11.3, with the order on its plinths, version 5; was 8.1)
  const V = 9.25;
  sheet(V + 0.15, 0, 0, P, AMP, [0.265, 0.004, 0.0165], 0);
  sheet(H, V, 0.14, 0.5, 0.05, [0.225, 0.0035, 0.014], 1);
  sheet(V + 0.03, V - 0.13, 0.18, 0.5, 0.05, [0.5, 0.34, 0.1], 0);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.applyMatrix4(new Matrix4().fromArray(FACADE_TO_WORLD));
  g.computeBoundingSphere();
  // (November 29: velvet, no sheen of the sky's on it, which had washed its red to 88,28,35; his 86,8,23)
  const m = new ThreeMesh(g, new MeshPhysicalNodeMaterial({ vertexColors: true, roughness: 1, metalness: 0, specularIntensity: 0, side: DoubleSide }));
  m.name = 'dress.curtain';
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** The fan's grass (round three, b3; his -001 at 1:1: 60,76,42 against the island's old 109,140,76): blades a couple of
 *  centimetres across in streaks down the fall, fading where they are under a pixel, darker and lighter tufts, and a
 *  rim that lies a few centimetres over the stone, raggedly, thinner and drier there. The distance inside its wedge is
 *  the geometry's (`edge`, steps-fan.ts), so the rim follows each wedge's own sides. */
function grassMaterial(): MeshPhysicalNodeMaterial {
  // (November 29: no sheen of the sky's on it, which had greyed it to 107,120,102; his 60,82,60)
  const m = new MeshPhysicalNodeMaterial({ roughness: 1, metalness: 0, specularIntensity: 0 });
  const p = positionWorld;
  const inside = attribute('edge', 'float') as unknown as ReturnType<typeof float>;
  const rag = where(inside.lessThan(0.1), float(0), () => mx_noise_float(vec3(p.z.mul(9), p.x.mul(9), 0.5)).mul(0.008).add(mx_noise_float(vec3(p.z.mul(43), 1.3, p.x.mul(43))).mul(0.018)));
  m.maskNode = inside.add(0.02).add(rag).greaterThan(0);
  const q = vec3(p.x.mul(55), p.y.mul(18), p.z.mul(18));
  const px = max(fwidth(q.x), fwidth(q.z));
  const blades = mx_noise_float(q).mul(float(1).sub(smoothstep(0.6, 1.6, px)));
  const tufts = mx_noise_float(p.mul(1.7)).mul(0.5).add(mx_noise_float(p.mul(5.5)).mul(0.25));
  // (seen along the steps the fall is under a pixel long before the width is: streaks across it, his at 28 m)
  const s1 = p.x.mul(34), streaks = mx_noise_float(vec3(s1, p.y.mul(9), p.z.mul(5))).mul(float(1).sub(smoothstep(0.6, 1.4, fwidth(s1))));
  // (his: pale at the top of the fan, where its blades are seen end on, 117,135,101, and deep further down, 59,80,58)
  let c = mix(color(0x667354), color(0x3f4a39), smoothstep(1.9, 5.5, p.z.sub(FAN.a0 + Z0)));
  c = c.mul(blades.mul(0.5).add(streaks.mul(0.45)).add(tufts.mul(0.3)).add(1).clamp(0.4, 1.7));
  // (his: a band across it at every step, lighter up to the nose, darker where it is bent down under it)
  const y = p.y.sub(TURF), tread = mix(float(5.75).sub(y).div(1.32 / 7), float(7.17).sub(y).div(1.3 / 7), step(5.8, y)), fall = fract(tread.add(tufts.mul(0.16)).add(blades.mul(0.05)));
  c = c.mul(smoothstep(0.4, 0.9, fall).mul(0.12).sub(smoothstep(0.45, 0.08, fall).mul(0.22)).mul(float(1).sub(smoothstep(0.3, 0.7, fwidth(tread)))).add(1.02));
  // (its cut side: blades over the top of it, dark earth under them)
  const side = (attribute('shell', 'float') as unknown as ReturnType<typeof float>).sub(2);
  const cut = step(-0.5, side).mul(smoothstep(-0.1, 0.75, side.add(tufts.mul(0.3)).add(blades.mul(0.12))).mul(0.6).add(0.25));
  m.colorNode = mix(mix(c, color(0x3c3826), smoothstep(0.1, -0.03, inside).mul(0.45)), color(0x262a1b), cut);
  return m;
}

/** The canopy's ceiling, lit that morning by rows of small lamps (his -001 at 4x: a mid-grey ceiling, white points in
 *  rows whose every other row is offset half a pitch, and two pairs of orange heater bars): points 0.5 m apart in rows
 *  1.1 m apart, never under a pixel wide (a far lamp is dimmer, not gone). The heaters, two rows of three, 1 m long. */
function soffitMaterial(): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ color: 0x8e8c88, roughness: 0.8, metalness: 0 });
  const g = vec2(positionWorld.x.div(0.5), positionWorld.z.div(1.1));
  const gx = g.x.add(floor(g.y).mul(0.5));
  const d = vec2(fract(gx).sub(0.5).mul(0.5), fract(g.y).sub(0.5).mul(1.1)).length();
  const w = max(fwidth(d), 0.001), r = max(float(0.04), w);
  const lamp = smoothstep(r.add(w.mul(0.5)), r.sub(w.mul(0.5)), d).mul(float(0.04).div(r).pow(2));
  // the heaters: site a = z - Z0, s = X0 - x
  const ha = positionWorld.z.sub(Z0), hs = float(X0).sub(positionWorld.x);
  const bars = [CANOPY.east - 2.0, CANOPY.east - 4.6].flatMap((a) => [-2.9, 0, 2.9].map((s) => smoothstep(0.07, 0.045, abs(ha.sub(a))).mul(smoothstep(0.5, 0.47, abs(hs.sub(AXIS_S + s))))));
  const heat = bars.reduce((x, y) => x.add(y));
  // (lit from the square below as his is, 136,119,110 in his November 22 edit, a warm grey; the lamps and the heaters as they glow at 09:12)
  m.emissiveNode = color(0x85736a).mul(float(1).sub(heat)).add(color(0xfff4e0).mul(lamp.mul(6))).add(color(0xff4a08).mul(heat));
  return m;
}
/** The canopy's white sheet (its tray, its posts and their brackets). The tray's inner faces, which his frame sees at
 *  the back and on the north side, stand in the roof's own shade and take the light the stone and the red carpet send
 *  up: 122,104,93 there against the outer fascia's 218,216,217 (his November 22 edit), where the island's read
 *  204,206,210 (November 29). */
function whiteMaterial(): MeshStandardNodeMaterial {
  const C = CANOPY, T = 0.14, k = C.fall / (C.east - C.west), foot = standY((C.east + C.west) / 2, AXIS_S) + C.clear;
  const m = new MeshStandardNodeMaterial({ roughness: 0.62, metalness: 0 });
  const a = positionWorld.z.sub(Z0), s = abs(float(X0 - AXIS_S).sub(positionWorld.x));
  const inside = smoothstep(C.half - T + 0.05, C.half - T + 0.02, s).mul(smoothstep(C.west + T - 0.05, C.west + T - 0.02, a)).mul(smoothstep(C.east - T + 0.05, C.east - T + 0.02, a))
    .mul(smoothstep(0, 0.02, positionWorld.y.sub(foot).add(float(C.east).sub(a).mul(k))));
  m.receivedShadowPositionNode = positionWorld.add(normalWorldGeometry.mul(0.3));
  // the side valances catch the open front: from the back one's tone at the corner to twice it at the front edge
  const side = mix(float(1), mix(float(1.25), float(2), smoothstep(C.west, C.east, a)), abs(normalWorldGeometry.x));
  m.colorNode = mix(vec3(1, 1, 1), vec3(0.33, 0.23, 0.175).mul(side), inside).mul(color(0xf0eef0));
  return m;
}
const CUSTOM: Record<string, () => MeshStandardNodeMaterial> = { white: whiteMaterial, soffit: soffitMaterial };

export interface DressInfo {
  triangles: number;
  pieces: Record<string, number>;
  /** The dressing's planted things (the olives in planters, the saplings, the shrubs, the heaps), for addSquareTrees. */
  stands: Stand[];
  /** The TV cameras' heads, as TV_CAMERAS lists them (for the screens' broadcast, broadcast.ts). */
  cameras: TvCamera[];
}

/** Every planted thing at once (trees.ts: one leaf sheet, two draws): the mapped trees round the square and in the
 *  gardens (context.ts mapTrees: pines, planes and holm oaks), which stand with or without the Mass, and the
 *  dressing's (`dress`, DressInfo.stands). Mounted on its own (def.ts), so ?probe=none keeps the trees. */
export function addSquareTrees(ctx: IslandContext, dress: Stand[] = [], utc?: string): TreesInfo | RomeTreesInfo {
  const SHAPES: Kind[] = ['oak', 'pine', 'plane'];
  const stands = [...dress];
  for (const t of mapTrees()) stands.push({ kind: SHAPES[t.shape], x: X0 - t.s, y: groundY(t.a, t.s), z: t.a + Z0, h: t.h, yaw: t.turn });
  // October 29 (plants.ts): the plant kit's trees, Rome's species; ?trees=old the card crowns of round three
  if (new URLSearchParams(typeof location === 'undefined' ? '' : location.search).get('trees') !== 'old') {
    const pots = stands.filter((st) => st.kind === 'shrub');
    if (pots.length) ctx.world.add(potMeshes(pots));
    return addRomeTrees(ctx, stands, utc);
  }
  const trees = addTrees(ctx.world, stands, ctx);
  ctx.shadows.invalidate();
  return trees;
}

/** The clipped balls' terracotta pots (his -001 shows the balls over the pots' rims): a tapered pot 0.4 m high, a
 *  rolled rim to POT_RIM, the soil just under it; one instanced mesh, cast and taking shadow. ESTIMATED: sizes. */
function potMeshes(pots: Stand[]): ThreeMesh {
  const prof: [number, number][] = [[0, 0], [0.2, 0], [0.22, 0.02], [0.28, 0.36], [0.31, 0.37], [0.325, 0.41], [0.31, POT_RIM], [0.27, POT_RIM], [0.26, POT_RIM - 0.04], [0, POT_RIM - 0.04]];
  const geo = new LatheGeometry(prof.map(([r, y]) => new Vector2(r, y)), 24);
  const m = new MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0 });
  // terracotta, a little uneven in its firing and paler where it has weathered toward its foot
  const grain = mx_noise_float(positionWorld.mul(vec3(9, 4, 9))).mul(0.08).add(1);
  m.colorNode = mix(color(0xa0664a), color(0x8a4a30), smoothstep(0.0, 0.3, positionGeometry.y)).mul(grain);
  const mesh = new InstancedMesh(geo, m, pots.length);
  pots.forEach((st, k) => mesh.setMatrixAt(k, new Matrix4().makeRotationY(st.yaw).setPosition(st.x, st.y - (st.stem ?? 0), st.z)));
  mesh.name = 'square.pots';
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Adds the square's dressing for the Mass to the island's world (only with ?probe=crowd); its planted things are
 *  returned (`stands`) for addSquareTrees. */
export function addSquareDress(ctx: IslandContext): DressInfo {
  const parts: Record<string, Mesh> = {};
  const part = (k: string): Mesh => (parts[k] ??= new Mesh());
  const g = (a: number, s: number): number => groundY(a, s);
  const st = (a: number, s: number): number => standY(a, s);
  const C = CANOPY, Y = st((C.east + C.west) / 2, AXIS_S), T = 0.14, AX = AXIS_S;
  const fur = new Furnish();
  // THE CANOPY (CANOPY): a tray, not a slab. A deck of white sheets in strips, their laps a hand high, and round it a
  // fascia 0.75 m deep on all four sides, whose inner faces show from below at the back and on the north side; the
  // ceiling with its lamps sits up under the deck; the whole falls toward the façade (every piece of it is sheared).
  const k = C.fall / (C.east - C.west), FALL: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, k, 1, 0, 0, -k * (C.east + Z0), 0, 1];
  const roof = (o: Mesh) => part('white').add(o, FALL);
  roof(sbox(C.east + 0.02, C.west - 0.1, AX - C.eave, AX + C.eave, Y + C.top - 0.1, Y + C.top - 0.03));
  for (let j = 0; j <= 12; j++) { const s = AX - C.eave + 0.03 + ((2 * C.eave - 0.06) * j) / 12; roof(sbox(C.east, C.west - 0.08, s - 0.02, s + 0.02, Y + C.top - 0.03, Y + C.top)); }
  roof(sbox(C.east, C.east - T, AX - C.half, AX + C.half, Y + C.clear, Y + C.top - 0.1));
  roof(sbox(C.west + T, C.west, AX - C.half, AX + C.half, Y + C.clear, Y + C.top - 0.1));
  for (const sg of [-1, 1]) roof(sbox(C.east - T, C.west + T, AX + sg * (C.half - T), AX + sg * C.half, Y + C.clear, Y + C.top - 0.1));
  part('soffit').add(sbox(C.east - T, C.west + T, AX - C.half + T, AX + C.half - T, Y + C.top - 0.14, Y + C.top - 0.1), FALL);
  // its two posts, each a slab flaring to its foot and under the eave, joined to the side fascia at its head
  {
    const [pe, pw, s0, s1] = C.post, pm = (pe + pw) / 2, hw = (pe - pw) / 2, y0 = st(pm, AX) - 0.1, y1 = Y + C.top - k * (C.east - pm) + 0.12;
    const right: P2[] = [];
    for (let j = 0; j <= 6; j++) { const u = j / 6; right.push([hw + 0.5 * (1 - u) * (1 - u), y0 + 0.1 + 0.9 * u]); }
    for (let j = 0; j <= 6; j++) { const u = j / 6; right.push([hw + 0.4 * u * u, y1 - 0.95 + 0.8 * u]); }
    right.push([hw + 0.4, y1], [0, y1]);
    const poly: P2[] = [[0, y0], [hw + 0.5, y0], ...right];
    const whole = [...poly, ...poly.slice(1, -1).reverse().map(([p, y]): P2 => [-p, y])];
    for (const sg of [-1, 1]) {
      part('white').add(prism(whole, [X0 - AX, 0, pm + Z0], [0, 0, 1], [0, 1, 0], [-1, 0, 0], sg * s0, sg * s1, { back: true }));
      // the arm from its head to the fascia
      part('white').add(sbox(pm + 0.28, pm - 0.28, AX + sg * (C.half - 0.02), AX + sg * s0, y1 - 0.5, y1 - 0.16));
    }
    // a white cabinet on the north post's east face
    part('white').add(sbox(pe + 0.26, pe + 0.02, AX - s1 + 0.02, AX - s0 - 0.02 + 0.3, y0 + 0.55, y0 + 1.25));
  }
  // THE DAIS AND ITS STAIR (DAIS): a wooden floor on a cream body set back under a white parapet, whose ends by the stair
  // are square and whose outer ends on the front roll down to the ground in a scroll; the stair of cream risers with a
  // wooden nose to each tread, its lower four rounded round their ends
  {
    const D = DAIS, y0 = st(D.west, AX) - 0.75;
    const [dn, ds] = [D.mid - D.half, D.mid + D.half];
    part('dais').add(sbox(D.east - 0.3, D.west + 0.3, dn + 0.35, ds - 0.35, y0, D.floor - 0.1));
    fur.put(sbox(D.east, D.west, dn + 0.1, ds - 0.1, D.floor - 0.12, D.floor), FUR.floor, 0.55);
    // the white apron round the floor's edge (its foot a red band), and the grey-white drape from it to the paving
    const run = (e: number, w: number, s0: number, s1: number): void => {
      part('white').add(sbox(e, w, s0, s1, D.apron, D.rim));
      fur.put(sbox(e, w, s0, s1, D.apron - 0.035, D.apron), FUR.band, 0.8);
      part('dais').add(sbox(e - 0.06, w - 0.3, s0 + 0.05, s1 - 0.05, y0, D.apron - 0.035));
    };
    run(D.east + 0.14, D.east, AX + D.opening, ds);
    run(D.east + 0.14, D.east, dn, AX - D.opening);
    run(D.east, D.west, ds - 0.14, ds);
    run(D.east, D.west, dn, dn + 0.14);
    run(D.west + 0.14, D.west, dn, ds);
    // the stair: each tread a plan rounded at its front corners (its radius less the higher it is)
    const rise = (D.floor - D.foot) / (D.stair.length + 1);
    const plan = (front: number, half: number, r: number): P2[] => {
      const out: P2[] = [[-half, D.east - 0.4], [-half, front - r]];
      if (r > 0.01) for (let j = 1; j <= 6; j++) { const f = (j / 6) * (Math.PI / 2); out.push([-half + r * (1 - Math.cos(f)), front - r + r * Math.sin(f)]); }
      if (r > 0.01) for (let j = 0; j < 6; j++) { const f = (j / 6) * (Math.PI / 2); out.push([half - r * (1 - Math.sin(f)), front - r + r * Math.cos(f)]); }
      out.push([half, front - r], [half, D.east - 0.4]);
      return out;
    };
    const slab = (poly: P2[], lo: number, hi: number): Mesh => prism(poly, [X0 - AX, 0, Z0], [-1, 0, 0], [0, 0, 1], [0, 1, 0], lo, hi, { crease: 40 });
    D.stair.forEach(([front, half], j) => {
      const top = D.foot + rise * (j + 1), r = j < 4 ? [0.95, 0.85, 0.7, 0.5][j] : 0;
      part('step').add(slab(plan(front, half, r), top - rise - (j ? 0.02 : 0.15), top));
      fur.put(slab(plan(front + 0.02, half + 0.02, r), top - 0.035, top - 0.002), FUR.nose, 0.6);
    });
    // (the top riser, up to the floor, has no nose)
    part('step').add(sbox(D.east + 0.01, D.east - 0.3, AX - D.opening, AX + D.opening, D.foot, D.floor + 0.004));
    // the red footpace under the altar, two low steps, and the patterned rug before its north end
    fur.put(sbox(ALTAR.front + 1.25, ALTAR.back - 1.2, AX - ALTAR.half - 1.2, AX + ALTAR.half + 1.2, D.floor, D.floor + 0.07), FUR.carpet, 0.95);
    fur.put(sbox(ALTAR.front + 0.9, ALTAR.back - 0.9, AX - ALTAR.half - 0.8, AX + ALTAR.half + 0.8, D.floor + 0.07, ALTAR.pace), FUR.carpet, 0.95);
    const rug = at(-147.6, AX - 2.5, D.floor, 24);
    fur.put(box(-1.1, 0, -0.75, 1.1, 0.012, 0.75, ['y-']), FUR.rugEdge, 0.95, 0, rug);
    fur.put(box(-0.95, 0.012, -0.6, 0.95, 0.016, 0.6, ['y-']), FUR.rug, 0.95, 0, rug);
  }
  // THE ALTAR (his -001 and -008, and the broadcast): a white marble block, its front toward the square a dark red
  // frontal in five panels, each a dark field in a gilt frame with a gilt boss, a gilt trellis along its sides, a gilt
  // moulding under the top and the white cloth over it
  const P0 = ALTAR.pace, A0 = ALTAR.top, [S0, S1] = [AX - ALTAR.half, AX + ALTAR.half], AF = ALTAR.front, AB = ALTAR.back;
  fur.put(sbox(AF, AB, S0, S1, P0, A0 - 0.08), FUR.marble, 0.5);
  fur.put(sbox(AF, AF + 0.03, S0, S1, P0 + 0.02, A0 - 0.1), FUR.altar, 0.55);
  {
    const n = 5, pw = (S1 - S0 - 0.3) / n, h = A0 - P0;
    for (let j = 0; j < n; j++) {
      const s0 = S0 + 0.15 + j * pw + 0.05, s1 = s0 + pw - 0.1, sm = (s0 + s1) / 2;
      fur.put(sbox(AF + 0.03, AF + 0.045, s0, s1, P0 + 0.1, P0 + h - 0.16), FUR.giltDeep, 0.45, 0.6);
      fur.put(sbox(AF + 0.045, AF + 0.055, s0 + 0.035, s1 - 0.035, P0 + 0.135, P0 + h - 0.195), FUR.altar, 0.6);
      fur.put(sbox(AF + 0.055, AF + 0.065, sm - 0.17, sm + 0.17, P0 + 0.18, P0 + h - 0.24), FUR.giltDeep, 0.5, 0.5);
      fur.put(sbox(AF + 0.065, AF + 0.07, sm - 0.14, sm + 0.14, P0 + 0.21, P0 + h - 0.27), FUR.altar, 0.6);
      fur.put(sbox(AF + 0.07, AF + 0.085, sm - 0.06, sm + 0.06, P0 + 0.3, P0 + h - 0.36), FUR.gilt, 0.4, 0.7);
      fur.put(sbox(AF + 0.07, AF + 0.08, sm - 0.1, sm + 0.1, P0 + h * 0.5 - 0.03, P0 + h * 0.5 + 0.03), FUR.gilt, 0.4, 0.7);
    }
    for (const s of [S0, S1]) fur.put(sbox(AF - 0.1, AB + 0.1, s - 0.012, s + 0.012, P0 + 0.12, P0 + 0.3), FUR.giltDeep, 0.5, 0.5);
  }
  fur.put(sbox(AF + 0.05, AB - 0.03, S0 - 0.03, S1 + 0.03, A0 - 0.1, A0 - 0.045), FUR.gilt, 0.35, 0.8);
  fur.put(sbox(AF + 0.07, AB - 0.05, S0 - 0.07, S1 + 0.07, A0 - 0.045, A0), FUR.cloth, 0.85);
  // its candlesticks, unlit: three toward its south end and one at its north (his -001 at 09:12: 1.6 m to their tops)
  {
    const cs = candlestick();
    for (const s of [2.82, 2.55, 2.28, -1.16]) {
      const m = matMul(at(-150.5, s, A0), [0.88, 0, 0, 0, 0, 0.88, 0, 0, 0, 0, 0.88, 0, 0, 0, 0, 1]);
      fur.put(cs.gilt, FUR.gilt, 0.3, 0.85, m);
      fur.put(cs.wax, FUR.wax, 0.7, 0, m);
    }
  }
  // the processional cross at the dais's south-east corner (his -001: a dark staff and cross with a large gilt figure, in a
  // black pedestal banded in gilt about a metre high, on a wooden plinth)
  {
    const ca = -147.6, cs = 4.72, D = DAIS.floor + 0.12, H = 11.44 - D;
    fur.put(sbox(ca - 0.5, ca + 0.5, cs - 0.5, cs + 0.5, D - 0.12, D + 0.2), FUR.altar, 0.55);
    for (const y of [D - 0.12, D + 0.17]) fur.put(sbox(ca - 0.51, ca + 0.51, cs - 0.51, cs + 0.51, y, y + 0.03), FUR.giltDeep, 0.5, 0.5);
    fur.put(lathe([[0.36, 0.2], [0.36, 0.27], [0.29, 0.31], [0.26, 0.6], [0.2, 0.85], [0.17, 0.92], [0.19, 0.97], [0.001, 0.97]], { segments: 8, crease: 20 }).moved(matTranslate(X0 - cs, D, ca + Z0)), FUR.base, 0.4, 0.1);
    for (const [r, y] of [[0.37, 0.24], [0.275, 0.6], [0.195, 0.93]]) fur.put(lathe([[r, y - 0.025], [r + 0.012, y], [r, y + 0.025]], { segments: 8, crease: 20 }).moved(matTranslate(X0 - cs, D, ca + Z0)), FUR.gilt, 0.35, 0.8);
    fur.put(sbox(ca - 0.035, ca + 0.035, cs - 0.035, cs + 0.035, D + 0.97, D + H), FUR.crossWood, 0.6);
    fur.put(sbox(ca - 0.035, ca + 0.035, cs - 0.36, cs + 0.36, D + H - 0.66, D + H - 0.59), FUR.crossWood, 0.6);
    // (the figure: head, trunk, legs, the arms raised a little to the cross's ends)
    const xf = X0 - cs, yf = D + H, zf = ca + 0.07 + Z0, lim: [number, number, number, number, number][] = [[0, -0.6, 0, -0.88, 0.052], [0, -0.88, 0.03, -1.22, 0.042], [0.03, -0.7, 0.3, -0.62, 0.026], [-0.03, -0.7, -0.3, -0.62, 0.026]];
    for (const [x0, y0f, x1, y1, r] of lim) fur.put(tube([[xf + x0, yf + y0f, zf], [xf + (x0 + x1) / 2, yf + (y0f + y1) / 2, zf + 0.01], [xf + x1, yf + y1, zf]], () => r, 6, [0, 0, 1]), FUR.gilt, 0.4, 0.75);
    fur.put(sbox(ca + 0.03, ca + 0.12, cs - 0.045, cs + 0.045, D + H - 0.62, D + H - 0.52), FUR.gilt, 0.4, 0.75);
  }
  // six silver processional lanterns on poles before the altar (his -001, three either side of its middle; version 5: all
  // six at one depth and their tips at one height, 10.0 m)
  for (const s of [1.56, 0.94, 0.07, -3.12, -3.76, -4.35]) {
    const la = -149, ly = DAIS.floor + 0.43;
    fur.put(sbox(la - 0.15, la + 0.15, s - 0.15, s + 0.15, DAIS.floor, DAIS.floor + 0.06), FUR.base, 0.5, 0.2);
    fur.put(sbox(la - 0.018, la + 0.018, s - 0.018, s + 0.018, DAIS.floor + 0.06, ly + 0.42), FUR.silver, 0.3, 0.9);
    fur.put(sbox(la - 0.1, la + 0.1, s - 0.1, s + 0.1, ly + 0.42, ly + 0.74), FUR.silver, 0.25, 0.9);
    fur.put(sbox(la - 0.104, la + 0.104, s - 0.06, s + 0.06, ly + 0.46, ly + 0.7), FUR.base, 0.3, 0);
    fur.put(sbox(la - 0.06, la + 0.06, s - 0.104, s + 0.104, ly + 0.46, ly + 0.7), FUR.base, 0.3, 0);
    fur.put(lathe([[0.12, 0.74], [0.06, 0.83], [0.001, 0.89]], { segments: 6, crease: 60 }).moved(matTranslate(X0 - s, ly, la + Z0)), FUR.silver, 0.25, 0.9);
  }
  // the presider's chair on the dais before the altar's north end (his -001: a high upholstered back in brown with a gilt
  // edge), facing the square
  {
    const m = at(-148.8, -2.5, DAIS.floor, 0);
    fur.put(box(-0.34, 0.42, -0.3, 0.34, 0.55, 0.3), FUR.upholstery, 0.85, 0, m);
    fur.put(box(-0.36, 0.55, -0.36, 0.36, 1.25, -0.24), FUR.upholstery, 0.85, 0, m);
    fur.put(box(-0.38, 1.25, -0.38, 0.38, 1.33, -0.22), FUR.gilt, 0.35, 0.8, m);
    for (const x of [-0.37, 0.37]) fur.put(box(x - 0.04, 0, -0.32, x + 0.04, 0.78, 0.3), FUR.gilt, 0.35, 0.8, m);
  }
  // a white stand before the south post (his -001: 0.27 m wide and as deep, 1.6 m tall, a dark slot near its top), and a man
  // in a white surplice beyond it, half behind the post: on the dais's south-west corner, where his own height puts his head
  // (probe-crowd.ts; version 5)
  {
    const y = st(-149.2, 5.95);
    part('white').add(sbox(-149.05, -149.33, 5.82, 6.1, y - 0.05, 9.27));
    fur.put(sbox(-149.04, -149.06, 5.9, 6.04, 8.99, 9.09), FUR.base, 0.6);
  }
  // the paving's potted box balls: each on a stem over its terracotta pot, one before either end of the stair and one
  // either side of the dais (the broadcast; three of the four in his -001), among olive branches and a strip of turf
  // THE AMBO, on the steps' first landing south of the fan (his -001, far left, and the broadcast from above): a cabinet
  // of mid-brown wood, four red panels on its face toward the square each with a gilt relief, a red band with a gilt
  // emblem under its desk, the desk, a gooseneck microphone; 1.1 m wide, its top 7.17 and its desk's 7.45 m over the obelisk's
  // paving (version 5; they were 0.25 m higher). A gilded lectern stands either side of it. ESTIMATED: its depth.
  const AA = -134.2, AS = 13.65, AY = st(AA - 0.3, AS) - 0.22;
  fur.put(sbox(AA, AA - 0.6, AS - 0.53, AS + 0.53, AY - 0.2, AY + 1.5), FUR.amboWood, 0.55);
  // (round 2, November 24: his -001 at 1:1 has the panels a deep dark red (48 to 63, 7 to 17, 10 to 18 as photographed)
  // inside a frame of mid-brown wood (97,54,29) a good hand wide, and each relief a figure in gilt (117,101,71 on
  // average, its shadows in it), not a flat square: here a dull gilt plate with a raised figure on it in brighter gilt)
  for (const ds of [-0.255, 0.255]) for (const y of [0.5, 0.98]) {
    fur.put(sbox(AA, AA + 0.02, AS + ds - 0.2, AS + ds + 0.2, AY + y, AY + y + 0.47), FUR.amboPanel, 0.85);
    const cy = AY + y + 0.235;
    fur.put(sbox(AA + 0.02, AA + 0.03, AS + ds - 0.1, AS + ds + 0.1, cy - 0.13, cy + 0.13), FUR.gilt, 0.45, 0.6);
    fur.put(sbox(AA + 0.03, AA + 0.05, AS + ds - 0.045, AS + ds + 0.045, cy - 0.09, cy + 0.03), FUR.giltDeep, 0.5, 0.55);
    fur.put(sbox(AA + 0.03, AA + 0.055, AS + ds - 0.03, AS + ds + 0.03, cy + 0.04, cy + 0.09), FUR.giltDeep, 0.5, 0.55);
    fur.put(sbox(AA + 0.03, AA + 0.045, AS + ds - 0.085, AS + ds + 0.085, cy - 0.01, cy + 0.02), FUR.giltDeep, 0.5, 0.55);
  }
  fur.put(sbox(AA + 0.04, AA - 0.64, AS - 0.57, AS + 0.57, AY + 1.5, AY + 1.55), FUR.amboWood, 0.5);
  fur.put(sbox(AA - 0.05, AA - 0.6, AS - 0.36, AS + 0.36, AY + 1.55, AY + 1.83), FUR.amboWood, 0.55);
  fur.put(sbox(AA - 0.05, AA - 0.03, AS - 0.3, AS + 0.3, AY + 1.59, AY + 1.79), FUR.amboPanel, 0.75);
  fur.put(sbox(AA - 0.03, AA - 0.015, AS - 0.17, AS + 0.17, AY + 1.63, AY + 1.75), FUR.giltDeep, 0.45, 0.6);
  fur.put(tube([[X0 - (AS - 0.5), AY + 1.55, AA - 0.4 + Z0], [X0 - (AS - 0.48), AY + 1.78, AA - 0.3 + Z0], [X0 - (AS - 0.2), AY + 1.98, AA - 0.2 + Z0], [X0 - (AS - 0.05), AY + 2.08, AA - 0.2 + Z0]], () => 0.011, 5, [1, 0, 0]), FUR.silver, 0.4, 0.5);
  // THE GILDED LECTERNS, one either side of it on the landing (his -001 shows the northern one before the curtain, x 1090 to
  // 1360 of 5568: a gilt frame with ball finials, its board slanted, a microphone; the southern one is the broadcast's)
  for (const ls of [10.75, 16.55]) {
    const la = -134.2, ly = platformProfile(la), m = matMul(at(la, ls, ly), [0.92, 0, 0, 0, 0, 1.12, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    // (round 2, November 24: it read as a yellow wire frame. His -001 at 1:1: posts a hand thick in a dull, shaded gilt
    // (102,62,30 on average as photographed, 209,167,109 on the finials' lights), a rail across the top, a crossbar
    // low down, and the board a solid khaki slab (115,98,75) filling the frame's head. Thicker posts, the gilt browner,
    // duller and less metal, the board solid with a gilt edge along its top.)
    for (const x of [-0.34, 0.34]) {
      for (const z of [-0.18, 0.18]) fur.put(box(x - 0.033, 0, z - 0.033, x + 0.033, 1.22, z + 0.033), FUR.giltDark, 0.5, 0.5, m);
      fur.put(lathe([[0.05, 1.22], [0.06, 1.25], [0.065, 1.29], [0.05, 1.34], [0.001, 1.355]], { segments: 10, crease: 60 }).moved(matTranslate(x, 0, 0.18)), FUR.gilt, 0.35, 0.75, m);
      fur.put(box(x - 0.03, 0.1, -0.18, x + 0.03, 0.17, 0.18), FUR.giltDark, 0.5, 0.5, m);
      fur.put(box(x - 0.03, 1.12, -0.18, x + 0.03, 1.2, 0.18), FUR.giltDark, 0.5, 0.5, m);
    }
    for (const z of [-0.18, 0.18]) {
      fur.put(box(-0.34, 0.5, z - 0.03, 0.34, 0.57, z + 0.03), FUR.giltDark, 0.5, 0.5, m);
      fur.put(box(-0.34, 1.15, z - 0.03, 0.34, 1.21, z + 0.03), FUR.giltDark, 0.5, 0.5, m);
    }
    // (its board faces the square, steep, as his frame shows its face: a solid slab, its gilt edge along the top)
    const tilt = matMul(matTranslate(0, 1.04, 0.02), matRotX(0.9));
    fur.put(new Mesh().add(box(-0.31, -0.025, -0.17, 0.31, 0.025, 0.15), tilt), FUR.board, 0.65, 0.1, m);
    fur.put(new Mesh().add(box(-0.32, -0.03, 0.15, 0.32, 0.035, 0.19), tilt), FUR.giltDark, 0.35, 0.6, m);
    fur.put(tube([[0.18, 1.14, -0.15], [0.18, 1.4, -0.08], [0.12, 1.45, 0.1]], () => 0.008, 5, [1, 0, 0]), FUR.mic, 0.5, 0.3, m);
  }
  // THE GUESTS' CHAIRS AND KNEELERS (GUEST_BLOCKS, guestSeats: probe-crowd.ts seats the guests): a red chair at every
  // seat, and before each row in `rails` a kneeler: a shelf of dark wood padded in red on paired boards, a red pad to kneel
  // on behind it (his -001), in lengths of about two metres so it follows the sagrato's fall
  for (const q of guestSeats()) guestChair(fur, at(q.a, q.s, q.y, q.yaw / RAD));
  for (const B of GUEST_BLOCKS) for (const r of B.rails) for (const [e, w] of B.runs) {
    const s = (B.rows as readonly number[])[r] - B.side * GUEST_RAIL.ahead, a0 = e + 0.3, a1 = w - 0.3, n = Math.max(1, Math.round((a0 - a1) / 2)), sg = B.side;
    for (let j = 0; j < n; j++) {
      const ea = a0 - ((a0 - a1) * j) / n, wa = a0 - ((a0 - a1) * (j + 1)) / n, y = st((ea + wa) / 2, s);
      fur.put(sbox(ea, wa, s - 0.15, s + 0.15, y + GUEST_RAIL.y0, y + GUEST_RAIL.y0 + 0.05), FUR.rail, 0.5, 0.1);
      fur.put(sbox(ea, wa, s - 0.14, s + 0.14, y + GUEST_RAIL.y0 + 0.05, y + GUEST_RAIL.y1), FUR.drape, 0.9);
      fur.put(sbox(ea, wa, s + sg * 0.12, s + sg * 0.44, y + 0.12, y + 0.2), FUR.drape, 0.9);
      for (const a of j === n - 1 ? [ea - 0.05, wa + 0.05] : [ea - 0.05]) {
        fur.put(sbox(a - 0.03, a + 0.03, s - 0.1, s + 0.02, y - 0.05, y + GUEST_RAIL.y0), FUR.rail, 0.6, 0.1);
        fur.put(sbox(a - 0.03, a + 0.03, s + Math.min(0, sg * 0.42), s + Math.max(0, sg * 0.42), y - 0.05, y + 0.12), FUR.rail, 0.6, 0.1);
      }
    }
  }
  // the singers' stands (SINGERS): tiers behind a drape
  for (const G of SINGERS) {
    const A = SINGERS_AT, [s0, s1] = [Math.min(G.s0, G.s1), Math.max(G.s0, G.s1)];
    for (let j = 0; j < A.tiers; j++) part('stand').add(sbox(A.front - j * A.tread, A.front - (j + 1) * A.tread, s0, s1, A.y - 0.4, A.y + A.floor + j * A.rise));
    fur.put(sbox(A.front + 0.5, A.front + 0.32, s0, s1, A.y - 0.3, A.y + A.floor + 0.9), FUR.rose, 0.9);
    for (const s of [s0, s1]) fur.put(sbox(A.front + 0.5, A.front - A.tiers * A.tread, s - 0.08, s + 0.08, A.y - 0.3, A.y + A.floor + 0.9), FUR.rose, 0.9);
  }
  // a white draped box at the south seats' front corner, and the two cameras on the steps there (STEPS_CAMERAS, below); and
  // the white draped table at the left edge of his -001, a man seated behind it (probe-crowd.ts), whose empty red chairs
  // the model had there stood a metre too far north (the broadcast's reading; his frame has none before x 110)
  fur.put(sbox(-151.6, -152.4, 13.5, 15.1, st(-152, 14) - 0.05, st(-152, 14) + 0.76), FUR.cloth, 0.9);
  fur.put(sbox(-139.9, -140.8, 18.0, 19.4, st(-140.3, 18.7) - 0.05, st(-140.3, 18.7) + 1.0), FUR.cloth, 0.9);
  // the door's garlands
  garlands(fur);
  loggiaMarbles(fur);
  loggiaDress(fur, FACADE_TO_WORLD);
  bronzeGates(fur);
  // the bushes on the fan (steps-fan.ts), one at the east foot of each lectern, and a low bed along the ambo's foot
  const stands: Stand[] = [];
  const stand = (kind: Kind, a: number, s: number, y: number, h: number, yaw: number) => stands.push({ kind, x: X0 - s, y, z: a + Z0, h, yaw });
  const bush = (a: number, s: number, y: number, h: number, k: number) => bushParts(h, k).forEach(([kind, da, ds, dy, bh, t]) => stand(kind, a + da, s + ds, y + dy, bh, t % 6.28));
  FAN_BUSHES.forEach(([x, w, h], k) => bush(FAN.a0 + x, FAN.s + w, fanSurface(x, w) + 0.01, h, k));
  for (const [j, ls] of [10.75, 16.55].entries()) bush(-133.48, ls + 0.1, st(-133.48, ls), 1.12, 50 + j);
  for (let j = 0; j < 5; j++) bush(-133.46 + 0.12 * (j % 2), AS - 0.95 + 0.47 * j, st(-133.46, AS) - 0.1, 0.72, 52 + j);
  // THE BEDS ROUND THE DAIS (the broadcast; his -001 for the two before the stair's ends): a box ball on a stem in a
  // terracotta pot at each, among olive branches on a strip of turf
  for (const [a, s, h, stem, beds] of [
    [-145.0, 6.28, 1.05, 0.6, [[-144.3, 5.9], [-144.4, 7.0], [-145.4, 7.2], [-143.9, 6.4]]],
    [-143.6, -4.4, 1.05, 0.6, [[-143.0, -3.7], [-142.7, -4.3], [-142.8, -5.1], [-143.4, -5.9], [-144.0, -3.9], [-144.6, -5.4], [-145.6, -5.7]]],
    [-148.0, 7.6, 1.1, 0.23, [[-148.2, 7.2], [-149.5, 8.0], [-149.2, 6.9], [-147.4, 7.4], [-146.4, 7.6]]],
    [-149.8, -5.57, 0.82, 0.83, [[-150.3, -6.1], [-151.5, -5.9], [-153.2, -5.9], [-154.4, -5.7]]],
  ] as [number, number, number, number, [number, number][]][]) {
    const y = st(a, s);
    stands.push({ kind: 'shrub', x: X0 - s, y: y + stem, z: a + Z0, h, yaw: a + s, stem });
    if (stem) fur.put(lathe([[0.03, POT_RIM - 0.05], [0.03, POT_RIM + stem + 0.2]], { segments: 6, crease: 60 }).moved(matTranslate(X0 - s, y, a + Z0)), FUR.stem, 0.9);
    beds.forEach(([ba, bs], j) => { bush(ba, bs, st(ba, bs) - 0.05, 0.85 + 0.13 * ((j * 7) % 3), 60 + j); });
    const as = beds.map((b) => b[0]).concat(a), ss = beds.map((b) => b[1]).concat(s);
    const [e, w, n0, s0] = [Math.max(...as) + 0.5, Math.min(...as) - 0.5, Math.min(...ss) - 0.5, Math.max(...ss) + 0.5];
    const oval: P2[] = Array.from({ length: 20 }, (_, j): P2 => { const f = (j / 20) * 2 * Math.PI, c = Math.cos(f), q = Math.sin(f), p = 0.6; return [(n0 + s0) / 2 + ((s0 - n0) / 2) * Math.sign(q) * Math.abs(q) ** p, (e + w) / 2 + ((e - w) / 2) * Math.sign(c) * Math.abs(c) ** p]; });
    const k1 = (platformProfile(e) - platformProfile(w)) / (e - w);
    fur.put(prism(oval, [X0, 0, Z0], [-1, 0, 0], [0, 0, 1], [0, 1, 0], -0.05, 0.02), FUR.turf, 1, 0, [1, 0, 0, 0, 0, 1, 0, 0, 0, k1, 1, 0, 0, platformProfile(w) - k1 * (w + Z0), 0, 1]);
  }
  // and a low bed along the sagrato's edge south of the stair (his -001: dark leafy green to about knee height, 7 to 10 m
  // south, from the stair's bed to the northern lectern)
  for (let s = 5.7; s <= 8.5; s += 0.56) bush(-142.9 - 0.3 * Math.abs(Math.sin(s * 3.7)), s, st(-143.1, s) - 0.05, 0.7 + 0.2 * Math.abs(Math.sin(s * 5.1)), 70 + Math.round(s * 10));
  // olive trees by Peter and Paul at the foot of the steps, and round the obelisk, each in its stone planter
  OLIVE_PLANTERS.forEach(([a, s, yaw], k) => {
    const y = g(a, s);
    put(part('planter'), box(-0.85, 0, -0.85, 0.85, 0.75, 0.85), at(a, s, y, yaw));
    stand('olive', a, s, y + 0.62, 5.2 + 0.25 * (k % 3), k * 0.65);
  });
  // the red hanging from the central loggia's balcony rail (loggia.ts LOGGIA.bal), HANGING's size,
  // its face drawn (hangingFace); and the red curtain across the central door (his -001). Both in the basilica's own
  // frame (materials.ts FACADE_TO_WORLD: the façade's middle is about 2 m south of the obelisk's axis)
  for (const m of [hangingFace(ctx), curtain()]) ctx.world.add(m);

  // the barriers: both sides of the central aisle from the obelisk's ring to the steps, and across the foot of the steps
  const panel = barrier();
  // (THE BARRIERS' LINES: AISLE_BARRIER_S, STEPS_BARRIER_A.) A panel that would cross a travertine bollard (the arc of
  // them before the steps, OpenStreetMap's: square-map.ts, 0.26 m round) is left out, so the line stops at the post
  // (the proxy's walk of 70455679: the steps' line moved through two of them, and the aisle's had always run through one)
  const [ax, az] = site(1, 0), [sx, sz] = site(0, 1);
  const posts: [number, number][] = [];
  for (let k = 0; k < MAP_BOLLARDS.length; k += 2) posts.push([MAP_BOLLARDS[k] * ax + MAP_BOLLARDS[k + 1] * az, MAP_BOLLARDS[k] * sx + MAP_BOLLARDS[k + 1] * sz]);
  // (a panel from (a0, s0) to (a1, s1), along a or along s: a post within 0.35 m of its ends along it, or 0.6 m of it
  // across (its feet 0.32 m out, the post 0.26 m round), is in its way)
  const clearOfPosts = (a0: number, a1: number, s0: number, s1: number): boolean => {
    const ma = a0 === a1 ? 0.6 : 0.35, ms = s0 === s1 ? 0.6 : 0.35;
    return !posts.some(([pa, ps]) => pa > Math.min(a0, a1) - ma && pa < Math.max(a0, a1) + ma && ps > Math.min(s0, s1) - ms && ps < Math.max(s0, s1) + ms);
  };
  // the aisle's two lines end together, at the first panel either would set across a post (the arc before the steps)
  for (let a = AISLE_BARRIER_A[1]; a > PLATFORM.east + 2.5 + 2.5; a -= 2.6) {
    const lines = [AX - AISLE_BARRIER_S, AX + AISLE_BARRIER_S];
    if (lines.some((s) => onFan(a - 2.5, s, 2.2) || !clearOfPosts(a - 2.5, a, s, s))) break;
    for (const s of lines) put(part('barrier'), panel, at(a - 2.5, s, g(a, s)));
  }
  // (a panel that would cross the camera scaffold or a screen's frame (DRESS_CLEAR) is left out: the line stops at it;
  // its feet 0.32 m either side of its rails)
  const panelClear = (a: number, s0: number, s1: number): boolean => {
    for (let k = 0; k <= 10; k++) if (!dressClear(a, s0 + ((s1 - s0) * k) / 10, 0.35)) return false;
    return clearOfPosts(a, a, s0, s1);
  };
  for (const sg of [1, -1]) for (let s = STEPS_BARRIER_S[0]; s < 52; s += 2.6) {
    if (!panelClear(STEPS_BARRIER_A, sg * s, sg * (s + 2.5)) || onFan(STEPS_BARRIER_A, sg * s, 1.2) || onFan(STEPS_BARRIER_A, sg * (s + 2.5), 1.2)) continue;
    put(part('barrier'), panel, at(STEPS_BARRIER_A, sg * (s + 2.5), g(STEPS_BARRIER_A, sg * s), sg > 0 ? 90 : -90));
  }
  // olive branches heaped behind the barriers near the obelisk, about 1 m high (trees.ts 'heap')
  for (const [a, s] of [[-20, 9], [-20, -9], [-14, 17], [-14, -17], [14, 17], [14, -17], [20, 9], [20, -9]] as [number, number][]) stand('heap', a, s, g(a, s), 1, (a * 0.7 + s) % 6.28);
  // (the planted things are set down with the mapped trees, addSquareTrees)

  // the camera scaffold by the Braccio di Costantino: tube, a platform at 2.4 m, a two-rail guard
  {
    const a = -125, s = -40, y = g(a, s), m = new Mesh(), t = 0.024;
    for (const x of [0, 1.5, 3]) for (const z of [0, 3]) m.add(box(x - t, 0, z - t, x + t, 3.4, z + t));
    for (const h of [0.4, 2.4, 2.9, 3.4]) for (const z of [0, 3]) m.add(box(0, h - t, z - t, 3, h + t, z + t));
    for (const h of [0.4, 2.4, 2.9, 3.4]) for (const x of [0, 3]) m.add(box(x - t, h - t, 0, x + t, h + t, 3));
    m.add(box(0, 2.36, 0, 3, 2.42, 3));
    put(part('steel'), m, at(a, s, y));
  }

  // the TV cameras on their tripods: on the scaffold's platform and on the roof's riser (TV_CAMERAS)
  const headGeo = cameraHead(), headMat = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 });
  const cameras: TvCamera[] = TV_CAMERAS.map((c, k) => {
    const x = X0 - c.s, z = c.a + Z0;
    part('frame').add(tripod(x, c.floor, z));
    const head = new ThreeMesh(headGeo, headMat);
    head.name = `dress.tvcam.${k}`;
    head.castShadow = false;
    head.receiveShadow = true;
    const pivot: [number, number, number] = [x, c.floor + TV_HEAD.pivot, z];
    head.position.set(...pivot);
    head.rotation.order = 'YXZ';
    const dx = c.rest[0] - x, dy = c.rest[1] - pivot[1], dz = c.rest[2] - z;
    head.rotation.set(Math.atan2(-dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0);
    ctx.world.add(head);
    return { head, pivot };
  });

  for (const [a, s] of STEPS_CAMERAS) {
    const p = world(a, s, st(a, s));
    part('frame').add(tripod(...p));
    const head = new ThreeMesh(headGeo, headMat);
    head.name = 'dress.stepscam';
    head.receiveShadow = true;
    head.position.set(p[0], p[1] + TV_HEAD.pivot, p[2]);
    head.rotation.set(0, Math.atan2(X0 - AX - p[0], ALTAR_A + Z0 - p[2]), 0);
    ctx.world.add(head);
  }

  // the camcorder in the hands of the operator by the altar (ALTAR_CAMCORDER; probe-crowd.ts places him)
  {
    const C = ALTAR_CAMCORDER, P = camcorderPlace();
    const body = new Mesh(), black = new Mesh();
    body.add(box(-0.055, -0.07, -0.17, 0.055, 0.07, 0.1));
    body.add(box(-0.012, 0.07, -0.13, 0.012, 0.1, 0.05));
    body.add(box(-0.03, 0.095, -0.13, 0.03, 0.11, 0.05));
    black.add(tube([[0, 0.0, 0.1], [0, 0.0, 0.2]], (k) => (k === 0 ? 0.035 : 0.04), 12, [0, 1, 0]));
    black.add(box(-0.05, -0.04, 0.2, 0.05, 0.045, 0.24));
    black.add(box(0.03, 0.02, -0.21, 0.07, 0.06, -0.15));
    const geo = new BufferGeometry(), p: number[] = [], n: number[] = [], c: number[] = [], idx: number[] = [];
    for (const [m, hex] of [[body, 0x2a2c30], [black, 0x101113]] as const) {
      m.finish();
      const base = p.length / 3, col = [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255].map((v) => Math.pow(v, 2.2));
      p.push(...m.p);
      n.push(...m.n);
      for (let k = 0; k < m.vertices; k++) c.push(...col);
      idx.push(...m.i.map((i) => i + base));
    }
    geo.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
    geo.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
    geo.setAttribute('color', new BufferAttribute(new Float32Array(c), 3));
    geo.setIndex(new BufferAttribute(new Uint32Array(idx), 1));
    geo.computeBoundingSphere();
    const cam = new ThreeMesh(geo, headMat);
    cam.name = 'dress.camcorder';
    cam.castShadow = false;
    cam.receiveShadow = true;
    // (in his frame: x his left, so his right hand is at -x; turned by his heading)
    const [hx, hy, hz] = C.hand, sn = Math.sin(P.yaw), cs = Math.cos(P.yaw);
    const fx = X0 - C.s, fz = C.a + Z0;
    cam.position.set(fx + hx * cs + hz * sn, P.y + hy, fz - hx * sn + hz * cs);
    cam.rotation.order = 'YXZ';
    const dx = P.aim[0] - cam.position.x, dy = P.aim[1] - cam.position.y, dz = P.aim[2] - cam.position.z;
    cam.rotation.set(Math.atan2(-dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0);
    ctx.world.add(cam);
  }

  // two giant screens before the colonnade, turned toward the crowd (SCREENS, SCREEN_FACE)
  SCREENS.forEach((sc, k) => {
    const m = new Mesh(), face = new Mesh(), F = SCREEN_FACE;
    m.add(box(-4.7, 2.9, -0.25, 4.7, 8.2, 0.05));
    for (const x of [-2.6, 2.6]) m.add(box(x - 0.25, 0, -0.6, x + 0.25, 2.9, 0.1));
    face.add(box(F.x0, F.y0, 0.05, F.x1, F.y1, F.z));
    put(part('frame'), m, screenFrame(k));
    put(part('screen'), face, screenFrame(k));
  });

  // the grey stand of seats on the north corridor's roof (ROOF_STAND), block by block: each row a grey tread stepped
  // up toward the outer wall and a line of light seats at its back, facing the square. A block's mass reaches down to
  // the roof at its lower, eastern end (the roof rakes 0.37 m over a block; the rest is inside the corridor's roof).
  {
    const R = ROOF_STAND;
    for (const [west, east] of roofBlocks()) {
      const base = corridorRoofY(east) - 0.05;
      for (let r = 0; r < R.rows; r++) {
        const { y: top, s: s0 } = roofRow(west, east, r);
        part('stand').add(sbox(east, west, s0, s0 - R.tread, base, top));
      }
      // a rail along its back, a post every 2 m
      const last = roofRow(west, east, R.rows - 1), sBack = last.s - R.tread + 0.05;
      part('steel').add(sbox(east, west, sBack, sBack - 0.05, last.y + 1.0, last.y + 1.05));
      for (let a = west; a <= east + 0.01; a += (east - west) / 4) part('steel').add(sbox(a - 0.025, a + 0.025, sBack, sBack - 0.05, last.y, last.y + 1.0));
    }
    // the seats, one by one, taken or not (DSC_7159: one light grey moulded seat throughout; a taken seat's sitter is
    // the crowd's, probe-crowd.ts, with no chair of its own): a pan and a back, facing the square
    for (const q of roofSeats()) {
      part('seat').add(sbox(q.a - 0.22, q.a + 0.22, q.s + 0.22, q.s - 0.2, q.y + 0.4, q.y + 0.45));
      part('seat').add(sbox(q.a - 0.21, q.a + 0.21, q.s - 0.2, q.s - 0.25, q.y + 0.45, q.y + 0.82));
    }
    // the broadcast camera's riser on the walkway (ROOF_RISER), a deck on four legs with a rail on three sides
    {
      const K = ROOF_RISER, y0 = corridorRoofY(K.a) - 0.02, y1 = corridorRoofY(K.a) + K.deck;
      part('stand').add(sbox(K.a - K.half, K.a + K.half, K.s + K.half, K.s - K.half, y1 - 0.12, y1));
      for (const [da, ds] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        const a = K.a + da * (K.half - 0.05), s = K.s + ds * (K.half - 0.05);
        part('steel').add(sbox(a - 0.03, a + 0.03, s - 0.03, s + 0.03, y0, y1 + 1.0));
      }
      part('steel').add(sbox(K.a - K.half, K.a + K.half, K.s - K.half + 0.02, K.s - K.half + 0.07, y1 + 0.95, y1 + 1.0));
      for (const da of [-1, 1]) part('steel').add(sbox(K.a + da * K.half - 0.025, K.a + da * K.half + 0.025, K.s - K.half, K.s + K.half, y1 + 0.95, y1 + 1.0));
    }
  }

  const MATS: Record<string, { color: number; roughness: number; metalness?: number; emissive?: number }> = {
    dais: { color: 0xb2afab, roughness: 0.85 },
    step: { color: 0xe6dfd0, roughness: 0.75 },
    soffit: { color: 0xeeece6, roughness: 0.7, emissive: 0x4a4843 },
    planter: { color: 0xc9c5bd, roughness: 0.85 },
    barrier: { color: 0xe9e8e3, roughness: 0.55, metalness: 0.2 },
    steel: { color: 0xa2a6a8, roughness: 0.45, metalness: 0.65 },
    frame: { color: 0x1e2023, roughness: 0.6 },
    screen: { color: 0x10151c, roughness: 0.25, emissive: 0x1a2532 },
    // the roof stand's deck blue-grey and its seats light grey, as DSC_7159 has them (its rails are the steel tube's)
    stand: { color: 0x7d8792, roughness: 0.8 },
    seat: { color: 0xc6c9cb, roughness: 0.6 },
  };
  const pieces: Record<string, number> = {};
  let triangles = 0;
  for (const [k, m] of Object.entries(parts)) {
    m.finish();
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(m.p), 3));
    geo.setAttribute('normal', new BufferAttribute(new Float32Array(m.n), 3));
    geo.setIndex(new BufferAttribute(new Uint32Array(m.i), 1));
    geo.computeBoundingSphere();
    const spec = MATS[k];
    let mat: MeshStandardNodeMaterial;
    if (CUSTOM[k]) mat = CUSTOM[k]();
    else {
      mat = new MeshStandardNodeMaterial({ color: spec.color, roughness: spec.roughness, metalness: spec.metalness ?? 0 });
      if (spec.emissive !== undefined) mat.emissive.set(spec.emissive);
    }
    const mesh = new ThreeMesh(geo, mat);
    mesh.name = `dress.${k}`;
    mesh.castShadow = k !== 'screen';
    mesh.receiveShadow = true;
    ctx.world.add(mesh);
    pieces[k] = m.triangles;
    triangles += m.triangles;
  }
  pieces.tvcam = (headGeo.index!.count / 3) * cameras.length;
  const furnished = fur.mesh('dress.furniture');
  ctx.world.add(furnished.mesh);
  pieces.furniture = furnished.triangles;
  triangles += furnished.triangles;
  // the fan over the steps: its stone and its turf (steps-fan.ts)
  for (const [name, geo, mat] of [['fan', fanStone(world), fanMaterial()], ['grass', fanGrass(world, { lift: TURF, rim: GRASS_RIM, skirt: 0.1 }), grassMaterial()]] as const) {
    const mesh = new ThreeMesh(geo, mat);
    mesh.name = `dress.${name}`;
    mesh.receiveShadow = true;
    ctx.world.add(mesh);
    pieces[name] = geo.index!.count / 3;
    triangles += pieces[name];
  }
  // the grass as blades over the turf (October 29: lawnShells)
  const lawn = lawnShells(ctx);
  ctx.world.add(lawn.mesh);
  pieces.lawn = lawn.triangles;
  ctx.shadows.invalidate();
  return { triangles, pieces, stands, cameras };
}

/** THE LAWN'S SHELLS (October 29, Jack at holy-cities -10.28,6.60,23.45 h-4.5 p-18.2: redo the lawn and shrubs seen here). The lawn was a flat plate with blades painted in streaks, a green felt from
 *  four metres. Over each strip now lie LAWN_SHELLS layers 5 mm apart up to the mown grass's height (about 3.5 cm
 *  in mid April), each cut to the blades that reach it: the lawn as cells 4.5 mm across, each a blade with its own
 *  height, lean and tone, round at its foot and narrowing to its tip, so from the steps the grass stands up off the
 *  plate, catches the light at its tips and is dark in its depth, and its edge is a fringe of blades over the path.
 *  The blades lean a little downwind and sway (the fronds' clock, wind.ts). Where a blade is under a pixel the layers
 *  give way to the plate beneath (grassMaterial, which carries the lawn's mean), so a far strip neither shimmers nor
 *  costs. THE DETAIL RUNGS: 4 layers at rung 0, 6 at 1, 8 at 2 (max detail 12), each rung its own geometry. */
const LAWN_SHELLS = 12, LAWN_H = 0.035, LAWN_CELL = 0.0045;
/** THE DETAIL RUNGS: the lawn's layers at rung 0, 1 and 2 (max detail LAWN_SHELLS) */
const LAWN_RUNGS = [4, 6, 8];
function lawnShells(ctx: IslandContext): { mesh: ThreeMesh; triangles: number } {
  // the layers as geometry, exactly as many as the rung keeps (a layer drawn and discarded costs its fill all the same)
  const layers = (count: number): BufferGeometry => fanGrass(world, { lift: TURF, rim: GRASS_RIM, layers: count, height: LAWN_H });
  const countAt = (l: number): number => (ctx.detailMax ? LAWN_SHELLS : LAWN_RUNGS[l] ?? LAWN_RUNGS[0]);
  if (ctx.detailMax) ctx.lifted(`holy cities lawn: ${LAWN_SHELLS} blade layers (was ${LAWN_RUNGS[0]} at rung 0)`);
  const m = new MeshPhysicalNodeMaterial({ roughness: 1, metalness: 0, specularIntensity: 0 });
  const sh = attribute('shell', 'float');
  // the layer, thinned by the rung: the layers kept are spread over the whole height, so a rung adds blades' detail, not height
  // the blades lean downwind with the square of their height, and sway (the gusts of the fronds' clock)
  const at = positionGeometry, sway = sin(windTime.mul(1.7).add(at.x.mul(0.8)).add(at.z.mul(0.55))).mul(0.5).add(sin(windTime.mul(2.9).add(at.z.mul(1.9))).mul(0.25));
  const lean = sh.mul(sh).mul(LAWN_H).mul(sway.mul(0.35).add(0.25));
  m.positionNode = at.add(vec3(lean.mul(0.8), 0, lean.mul(0.6)));
  const g = vec2(at.x, at.z).div(LAWN_CELL), id = floor(g), f = fract(g);
  const h1 = hash(id.x.mul(17.13).add(id.y.mul(311.7))), h2 = hash(id.x.mul(93.7).add(id.y.mul(51.1)).add(7.3)), h3 = hash(id.x.mul(41.9).add(id.y.mul(7.77)).add(3.1));
  const tall = h1.mul(0.6).add(0.4).mul(mx_noise_float(vec3(at.x.mul(0.9), 0.3, at.z.mul(0.9))).mul(0.18).add(0.92));
  const rise = sh.div(tall);
  // the blade's middle, leaning its own way as it rises; its half width narrowing from the foot to the tip
  const c = vec2(h2.mul(0.5).add(0.25), h3.mul(0.5).add(0.25)).add(vec2(h3.sub(0.5), h2.sub(0.5)).mul(rise).mul(0.5));
  const half = float(0.42).mul(float(1).sub(rise.pow(1.4)));
  const d = f.sub(c).length();
  // (cells a pixel holds on the less foreshortened axis: on the max a landing seen flat dropped its blades metres before
  // the flight beside it, a line across the lawn where they stopped; the jr pass, October 29)
  const pxCell = min(fwidth(g.x), fwidth(g.y));
  // the wedge's ragged rim, as the plate's (grassMaterial): no blade over the stone beyond it
  const inside = attribute('edge', 'float');
  const rim = inside.add(hash(id.x.mul(5.1).add(id.y.mul(1.3))).mul(0.03)).sub(0.012).greaterThan(0);
  m.maskNode = rise.lessThan(1).and(d.lessThan(half)).and(rim).and(h2.greaterThan(smoothstep(0.7, 1.6, pxCell)));
  // dark in the lawn's depth, lighter and yellower at the tips, each blade its own tone (his -001: 60,76,42 at 1:1)
  const tone = h1.mul(0.35).add(0.82);
  m.colorNode = mix(color(0x1e2c1a), mix(color(0x56703e), color(0x7c8a56), h3.mul(0.6)), sh.pow(0.7)).mul(tone);
  m.aoNode = sh.mul(0.6).add(0.4);
  const mesh = new ThreeMesh(layers(countAt(ctx.governor.detail)), m);
  mesh.name = 'dress.lawn';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  if (!ctx.detailMax) ctx.onDispose(ctx.governor.onDetail((l) => {
    const old = mesh.geometry;
    mesh.geometry = layers(countAt(l));
    old.dispose();
  }));
  ctx.onDispose(() => mesh.geometry.dispose());
  return { mesh, triangles: mesh.geometry.index!.count / 3 };
}
