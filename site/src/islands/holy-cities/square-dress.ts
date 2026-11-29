// The square dressed for the Mass of Palm Sunday, 13 April 2025 (behind ?probe=crowd, with probe-crowd.ts): what
// stood on the sagrato, the steps and the square that morning, each at its true size, in plain materials, no words.
//
// DRAWN FROM WHAT (references gathered by a4, wave A: the session's hc/wave/a4-camera-square/ref and dl)
//  - The altar's canopy: his -001 (09:12): a white flat roof with a deep fascia on slender white posts at the top of
//    the steps, on the axis in front of the central door (it shows right of the red-curtained door in -001 only by
//    parallax); under it the altar on a low dais, and a walk from the central door down to it, the way Francis came
//    at 11:44. Size as night one's probe had it: 21 by 9.8 m, 7.5 m clear (estimated from -001 against the giant
//    order's 2.77 m shafts).
//  - The ambo: wood with gilt panels, south of the altar at the top of the steps (-001, left).
//  - The steps: narrow grass strips with wider travertine paths running down them and young olives about 1 m tall in
//    the grass (-001's foreground); the procession's path up the middle; clipped round shrubs in pots by the altar and
//    the ambo. The trees, the saplings and the shrubs are trees.ts's (round three, b3).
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
// heaps' and the obelisk's olives), the strips' widths (1.25 m grass, 2.55 m paths, 3 m up the middle), the saplings'
// spacing (3 m), the potted shrubs' places, the barriers' panel (2.5 by 1.1 m), the screens' size (9 by 5 m on a 3 m stand), the roof
// stand's (ROOF_STAND: its reach along the corridor read off DSC_7159 against the saints' bays, about five of them from
// the façade; its eight rows 0.9 m deep and 0.35 m apart, on a deck 1.2 m over the roof, read off its shadows and tubes), the hanging's (4.1 by 6.2 m, read from -001
// against the shafts).
import { BoxGeometry, BufferAttribute, BufferGeometry, DataTexture, DoubleSide, InstancedMesh, LatheGeometry, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh as ThreeMesh, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry, RGBAFormat, SRGBColorSpace, UnsignedByteType, Vector2 } from 'three/webgpu';
import { abs, attribute, color, float, floor, fract, fwidth, hash, max, min, mix, mod, mx_noise_float, normalWorldGeometry, positionGeometry, positionWorld, sin, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { windTime } from './wind';
import type { IslandContext } from '../types';
import { mapTrees } from './context';
import { F as FACADE_F, FWD as FACADE_FWD } from './facade';
import { FACADE_TO_WORLD } from './materials';
import { FLOOR_Y, SLAB, site } from './frame';
import { MAP_BOLLARDS } from './square-map';
import { Mesh, box, lathe, matMul, matRotX, matRotY, matTranslate, tube, type Mat4, type V3 } from './geom';
import { OVAL_HALF, PLATFORM, groundY, platformProfile, rampY, standY } from './levels';
import HANGING_URL from './data/hanging-dsc6834.webp?url';
import { addTrees, type Kind, type Stand, type TreesInfo } from './trees';
import { POT_RIM, addRomeTrees, type RomeTreesInfo } from './plants';

/** Site to world: along (east of the obelisk), south of the axis. */
const Z0 = -(SLAB.a0 + SLAB.a1) / 2;
const X0 = (SLAB.s0 + SLAB.s1) / 2;
/** The steps' strips: one grass strip and one path every STRIP_PERIOD metres out from the middle path (b2's places),
 *  the grass GRASS wide (round three: his -001 has the paths wider than the grass), its plate GRASS_RIM wider each
 *  side for the ragged rim. */
const STRIP_PERIOD = 3.8, GRASS = 1.25, GRASS_RIM = 0.07;
const RAD = Math.PI / 180;
/** The canopy (round three, b2: triangulated from his -001 with the fitted camera, good to a metre or two): its east
 *  and west faces, half its width, the fascia's foot and top over the sagrato. November 23 (the dressing at his spot):
 *  half 8.0 to 6.8. His frame's front fascia runs from x 1400 to 2635 (4096 px), ours ran from 1270 to 2715: a fit of
 *  the box's corners to his with the faces kept (least squares, the box on the axis) gives 6.6 to 6.8; its fascia
 *  95 to 115 px deep there, 1.0 m at the box's distance, as it was. And it falls toward the façade: down the
 *  columns of his frame at x 1700, 2000 and 2300 (4096 px) the front fascia runs from 1280 to 1380, 1300 to 1398 and
 *  1320 to 1416, as ours does to within 5 px, but the dark under it (the ceiling, then the back fascia's inner face
 *  in shade) runs on to 1616, 1620 and 1552 where ours stopped at 1504 on the axis: the roof falls 1.3 m over its 8 m
 *  depth (CANOPY.fall). ESTIMATED: the fall. */
export const CANOPY = { east: -159.4, west: -167.4, half: 6.8, clear: 5.9, top: 6.9, fall: 1.3 } as const;
/** The altar under the canopy's middle, on the axis (where the canopy's faces put it in round three: -163.4). */
export const ALTAR_A = (CANOPY.east + CANOPY.west) / 2;
/** The altar's ends, metres south (November 23): his -001 has its frontal's north end at x 2110, 2.6 m north of the
 *  axis at the altar's front, and the frontal still running at x 1560, 3.6 m south, where a man hides the rest; his
 *  -008 (Francis before it, 181 px a metre there) shows more than 4.4 m of it. So 5.5 m, from 2.6 north to 2.9
 *  south (it was 3.7 m on the axis), 1.3 m deep, 0.98 m to its top. ESTIMATED: the south end. */
export const ALTAR_S = [-2.6, 2.9] as const;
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
/** Whether a person (or a seat) at (a, s) keeps clear of the dressing by `pad` metres and of the barriers' lines by
 *  BARRIER_PAD (probe-crowd.ts: those that do not are left out once every lot is drawn). */
const BARRIER_PAD = 0.22;
export function crowdClear(a: number, s: number, pad: number): boolean {
  return dressClear(a, s, pad) && !inRects(BARRIER_CLEAR, a, s, Math.min(pad, BARRIER_PAD));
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
  { a: -125 + 0.75, s: -40 - 0.75, floor: groundY(-125, -40) + 2.42, rest: [0, 10.5, ALTAR_A + Z0] as [number, number, number] },
  // (on its riser on the north corridor's roof, beside the stand, toward the aisle: November 6, the stand moved there)
  { a: ROOF_RISER.a, s: ROOF_RISER.s, floor: corridorRoofY(ROOF_RISER.a) + ROOF_RISER.deck, rest: [0, 2.5, -105 + Z0] as [number, number, number] },
];
/** THE CAMCORDER AT THE ALTAR (bead site-sxih, November 7; Jack, his handoff of November 6: "Where are the cameramen,
 *  though? I remember them being out in the crowd somewhere"): his -008 (Francis at the altar, from the square) has a
 *  third operator at its right edge, a man in a dark suit with a professional camcorder at his eye, standing on the
 *  dais beyond the altar's north end and filming Francis behind it. Here: a standing figure (probe-crowd.ts layout, its
 *  `phone` stance, the hands up at the face) at `a`, `s` on the dais's top (DAIS_TOP over the sagrato at the altar),
 *  facing `aim` (site along, south: the chair's place behind the altar's middle), and the camcorder in his hands
 *  (addSquareDress: a dark body with its handle, a lens and its hood, the eyecup at his right eye), `hand` in his own
 *  frame (x his left, y up from his feet, z ahead). ESTIMATED: from -008 against the altar's 3.7 m front (his place
 *  about 1.2 m beyond its north end, level with the chair), the camcorder's size (a shoulder camcorder's 34 cm).
 *  November 23: the altar's north end is 2.6 m north now (ALTAR_S), so he stands 1.2 m beyond it at 3.8. */
export const DAIS_TOP = 0.51;
export const ALTAR_CAMCORDER = { a: ALTAR_A - 0.6, s: ALTAR_S[0] - 1.2, aim: [ALTAR_A - 1.3, -0.4] as [number, number], hand: [-0.07, 1.6, 0.27] as [number, number, number] };
/** The camcorder operator's feet (world y) and heading (radians, +z toward +x), and the world point he films. */
export const camcorderPlace = (): { y: number; yaw: number; aim: [number, number, number] } => {
  const C = ALTAR_CAMCORDER, y = standY(ALTAR_A, 0) + DAIS_TOP;
  const dx = -(C.aim[1] - C.s), dz = C.aim[0] - C.a;
  return { y, yaw: Math.atan2(dx, dz), aim: [X0 - C.aim[1], y + 1.25, C.aim[0] + Z0] };
};
/** The head's pivot over the floor, and the lens's front in the head's own frame (x across, y up, z along the lens). */
export const TV_HEAD = { pivot: 1.3, lens: [0, 0.12, 0.62] as [number, number, number] };

/** THE GUESTS' SEATS ON THE SAGRATO (November 23, 2026; Jack, of his cover DSC_6834 at 09:12: "on the right side, we
 *  have people sitting in chairs, like facing the center, but then in the current rendered world, we have like a
 *  million people in chairs facing the crowd and they're all dressed in white. Like we need to get the details correct
 *  for the square"). Until now two blocks of priests in white, eight rows of up to 41, sat on the portico's landing
 *  facing the square (probe-crowd.ts). His frame has, right of the steps, guests in dark coats on red chairs, each row
 *  with a rail draped in red before it, seated facing the axis (to the left in his frame), a bishop in magenta among
 *  them, and men in black standing in front; left of the steps, at the frame's edge, a few more seated at the
 *  portico's foot, a bishop among them.
 *  WHERE, FROM WHAT: the sagrato is seen from below at his spot (his lens at 5.94 m, the sagrato's front edge 7.17 m),
 *  so feet do not place anyone: every foot sits on the steps' top edge in the frame. A seated head's height does
 *  (1.3 m over the floor; his focal length 5,578 px at the 4096 rendition): the bishop's 132 px put him 55 m off, at
 *  along -154.6, 12.2 north; the women at the frame's right edge 170 px, 43 m, at -143, 8 north; the near rail at
 *  0.9 m runs along the axis from -149 to -153 at 10.4 north. So the north block stands on the sagrato itself, east
 *  of the canopy, rows along the axis, and not on the portico's landing where the white rows were. The south group
 *  where the seated at his frame's left edge are, hidden to the waist by the portico's flight: along -182 to -188,
 *  about 14 south (sizes there are guesses: their feet are behind the flight).
 *  Each block: rows `rows` (metres south of the axis, the front row nearest it), chairs every 0.6 m along each run in
 *  `runs` (along, from east to west), facing the axis; `share` of each row's chairs taken (the front ones fuller:
 *  his frame at 09:12 has many still empty); the rail 0.62 m before each row. ESTIMATED: the pitches, the shares, the
 *  aisle, every run's ends and the south group's rows. */
export const GUEST_BLOCKS = [
  { side: -1, rows: [-9.0, -10.25, -11.5, -12.75], runs: [[-143.0, -149.6], [-150.8, -157.4]] as [number, number][], share: [0.62, 0.52, 0.44, 0.34], bishop: [-154.6, -12.2] as [number, number] },
  { side: 1, rows: [13.0, 14.25, 15.5, 16.75], runs: [[-176.8, -184.6]] as [number, number][], share: [0.55, 0.45, 0.36, 0.28], bishop: [-180.4, 13.0] as [number, number] },
] as const;
/** The chairs' pitch along a row, and the rail's distance before the front row and its drape's foot and top. */
export const GUEST_PITCH = 0.6, GUEST_RAIL = { ahead: 0.62, y0: 0.64, y1: 0.9 } as const;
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
          const d = Math.hypot(a - B.bishop[0], s - B.bishop[1]);
          if (d < bestD) (bestD = d), (best = out.length - 1);
        }
      }
    });
    out[best].taken = out[best].bishop = true;
  }
  return out;
}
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
/** A plate lying on one run of the platform (levels.ts PLATFORM) between two souths, `t` thick: over a flight it lies
 *  on the nosings' plane, so no tread shows through. */
function runPlate(r: (typeof PLATFORM.runs)[number], s0: number, s1: number, t: number): Mesh {
  const y0 = r.y0 + (r.n ? 0.02 : 0.01), k = (r.y1 - r.y0) / (r.a1 - r.a0);
  const b = box(X0 - s1, 0, 0, X0 - s0, t, r.a1 - r.a0);
  return new Mesh().add(b, matMul(matTranslate(0, y0, r.a0 + Z0), [1, 0, 0, 0, 0, 1, 0, 0, 0, k, 1, 0, 0, 0, 0, 1]));
}
/** The three flights and their landings down to the square (the runs east of the sagrato). */
const FLIGHTS = PLATFORM.runs.filter((r) => r.a0 >= -138.7);
/** The plates' top over a point of the flights. */
const flightTop = (a: number): number => {
  const r = FLIGHTS.find((q) => a >= q.a0 && a <= q.a1) ?? FLIGHTS[FLIGHTS.length - 1];
  return r.y0 + (r.n ? 0.02 : 0.01) + ((a - r.a0) / (r.a1 - r.a0)) * (r.y1 - r.y0);
};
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
 *  a quarter and its reds richer: HANGING_GAIN 1.21 to 1.32, HANGING_RED more on the velvet, its golds and blues paler.) */
const HANGING = { w: 3.9, h: 5.6, top: 18.45 - 0.55, px: [288, 414] as [number, number] } as const;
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
  const out = FACADE_F + FACADE_FWD + 1.32, mid = HANGING.top - HANGING.h / 2, M = new Matrix4().fromArray(FACADE_TO_WORLD);
  const face = new PlaneGeometry(HANGING.w, HANGING.h).rotateY(Math.PI / 2).translate(out + 0.05, mid, 0).applyMatrix4(M);
  const back = new BoxGeometry(0.05, HANGING.h, HANGING.w).translate(out + 0.02, mid, 0).applyMatrix4(M);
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
  amboWood: 0x7a4a2c, amboPanel: 0x4a0e12, gilt: 0xb8913f, giltDeep: 0x8a6a34, giltDark: 0x8c7044, board: 0x9a8466, altar: 0x3e1914, cloth: 0xece8de, wax: 0xeee9da,
  crossWood: 0x2a1c14, base: 0x18171a, brass: 0xa48a5a, silver: 0xb9bcc0, upholstery: 0x7a5232, garland: 0x2c4424, garlandLight: 0x4b6435, mic: 0x1a1b1d,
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
 *  0.6 m out from the wall at 2.45 + 0.62 m either side, 0.85 m across, 10.6 m high; copied here, so a change there
 *  wants one here). A cord round the shaft and pairs of leaflets along it. ESTIMATED: the turns, the leaves' size. */
function garlands(f: Furnish): void {
  const M = FACADE_TO_WORLD, x0 = FACADE_F + FACADE_FWD + 0.6, R = 0.5, Y0 = 0.75, Y1 = 9.7, TURNS = 5;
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

/** The red curtain across the central door (his -001: crimson velvet hanging full in deep vertical folds, a valance with
 *  a gold fringe at the head), 4.9 m wide and 10.6 m high, its foot on the portico's floor. */
function curtain(): ThreeMesh {
  const x = FACADE_F + FACADE_FWD - 0.2, y0 = 0;
  const half = 2.45, H = 10.6, P = 0.34, AMP = 0.08, NX = 72, NY = 8;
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
  // (the valance to 8.1 m over the floor, its gold fringe under it: his -001 has the fringe 445 px over the curtain's
  // foot at its 540, so 8 m of ours; the valance was 1.2 m)
  const V = 8.1;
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

/** The steps' grass (round three, b3; his -001 at 1:1: 60,76,42 against the island's old 109,140,76): blades a couple of
 *  centimetres across in streaks down the fall, fading where they are under a pixel, darker and lighter tufts, and a
 *  rim that lies a few centimetres over the paths, raggedly, thinner and drier there. Laid in world metres across the
 *  strips' period, so the rim follows each strip's own edges. */
function grassMaterial(): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ roughness: 0.96, metalness: 0 });
  const p = positionWorld;
  const t = mod(abs(float(X0).sub(p.x)).sub(1.5 - 0.5), STRIP_PERIOD).sub(0.5);
  const inside = min(t, float(GRASS).sub(t));
  const rag = mx_noise_float(vec3(p.z.mul(9), p.x.mul(9), 0.5)).mul(0.03).add(mx_noise_float(vec3(p.z.mul(43), 1.3, p.x.mul(43))).mul(0.02));
  m.maskNode = inside.add(0.035).add(rag).greaterThan(0);
  const q = vec3(p.x.mul(55), p.y.mul(18), p.z.mul(18));
  const px = max(fwidth(q.x), fwidth(q.z));
  const blades = mx_noise_float(q).mul(float(1).sub(smoothstep(0.6, 1.6, px)));
  const tufts = mx_noise_float(p.mul(1.7)).mul(0.5).add(mx_noise_float(p.mul(5.5)).mul(0.25));
  // (October 29: the lawn's mean, as the blades over it give it where they are under a pixel: lawnShells; November 29, his
  // November 22 edit: 84,101,79 to 100,115,89, so a little paler and bluer than 0x203015, 0x384c22)
  let c = mix(color(0x2c3824), color(0x495a39), blades.mul(0.6).add(0.5).add(tufts.mul(0.25)).clamp(0, 1));
  c = mix(c, color(0x4e4f30), smoothstep(0.12, -0.03, inside).mul(0.45));
  m.colorNode = c;
  return m;
}

/** The steps' paths: pale travertine slabs about 0.9 m down the fall by 1.05 across, breaking joint, each its own
 *  tone, worn, with dark joints (his -001: the paths 199,199,199 at the last frame; the old flat 0xdcd6c8 gave
 *  242,238,225). Neutral (November 29: 215,213,213 in his November 22 edit). */
function pathMaterial(): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ roughness: 0.78, metalness: 0 });
  const p = positionWorld;
  const u = p.z.div(0.9), row = floor(u), v = p.x.div(1.05).add(row.mul(0.5));
  const fine = max(fwidth(u), fwidth(v));
  const joint = max(smoothstep(0.95, 0.985, abs(fract(u).sub(0.5)).mul(2)), smoothstep(0.965, 0.99, abs(fract(v).sub(0.5)).mul(2))).mul(float(1).sub(smoothstep(0.25, 0.6, fine)));
  const cell = hash(row.mul(17.1).add(floor(v).mul(3.7))).sub(0.5);
  const wear = mx_noise_float(p.mul(0.9)).mul(0.5).add(mx_noise_float(p.mul(7)).mul(0.2));
  m.colorNode = color(0xb3b0b0).mul(cell.mul(0.09).add(1).add(wear.mul(0.06))).mul(float(1).sub(joint.mul(0.5)));
  return m;
}

/** The canopy's ceiling, lit that morning by rows of small lamps (his -001 at 4x: a mid-grey ceiling, white points in
 *  rows whose every other row is offset half a pitch, and two pairs of orange heater bars): points 0.6 m apart, never
 *  under a pixel wide (a far lamp is dimmer, not gone). ESTIMATED: the heaters' places, 1.4 by 0.12 m, in two rows
 *  across the altar's half and the front's. */
function soffitMaterial(): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ color: 0x8e8c88, roughness: 0.8, metalness: 0 });
  const g = vec2(positionWorld.x, positionWorld.z).div(0.6);
  const gx = g.x.add(floor(g.y).mul(0.5));
  const d = vec2(fract(gx).sub(0.5), fract(g.y).sub(0.5)).length().mul(0.6);
  const w = max(fwidth(d), 0.001), r = max(float(0.04), w);
  const lamp = smoothstep(r.add(w.mul(0.5)), r.sub(w.mul(0.5)), d).mul(float(0.04).div(r).pow(2));
  // the heaters: site a = z - Z0, s = X0 - x
  const ha = positionWorld.z.sub(Z0), hs = float(X0).sub(positionWorld.x);
  const bars = [CANOPY.east - 2.4, CANOPY.east - 5.4].flatMap((a) => [-5.0, -1.7, 1.7, 5.0].map((s) => smoothstep(0.08, 0.05, abs(ha.sub(a))).mul(smoothstep(0.72, 0.68, abs(hs.sub(s))))));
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
  const C = CANOPY, T = 0.14, k = C.fall / (C.east - C.west), foot = standY((C.east + C.west) / 2, 0) + C.clear;
  const m = new MeshStandardNodeMaterial({ roughness: 0.62, metalness: 0 });
  const a = positionWorld.z.sub(Z0), s = abs(float(X0).sub(positionWorld.x));
  const inside = smoothstep(C.half - T + 0.05, C.half - T + 0.02, s).mul(smoothstep(C.west + T - 0.05, C.west + T - 0.02, a)).mul(smoothstep(C.east - T + 0.05, C.east - T + 0.02, a))
    .mul(smoothstep(0, 0.02, positionWorld.y.sub(foot).add(float(C.east).sub(a).mul(k))));
  m.receivedShadowPositionNode = positionWorld.add(normalWorldGeometry.mul(0.3));
  // the side valances catch the open front: from the back one's tone at the corner to twice it at the front edge
  const side = mix(float(1), mix(float(1.25), float(2), smoothstep(C.west, C.east, a)), abs(normalWorldGeometry.x));
  m.colorNode = mix(vec3(1, 1, 1), vec3(0.33, 0.23, 0.175).mul(side), inside).mul(color(0xf0eef0));
  return m;
}
const CUSTOM: Record<string, () => MeshStandardNodeMaterial> = { white: whiteMaterial, grass: grassMaterial, path: pathMaterial, soffit: soffitMaterial };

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
  pots.forEach((st, k) => mesh.setMatrixAt(k, new Matrix4().makeRotationY(st.yaw).setPosition(st.x, st.y, st.z)));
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
  const C = CANOPY, Y = st((C.east + C.west) / 2, 0), T = 0.14;
  const fur = new Furnish();
  // THE CANOPY (November 23, his -001 at 4x): a tray, not a slab. A deck, and round it a fascia 1.0 m deep on all
  // four sides, whose inner faces show from below at the back and on the north side; the ceiling with its lamps sits
  // up under the deck, at the fascia's top (it sat at the fascia's foot); the whole falling toward the façade
  // (CANOPY.fall). Carried on one broad post a side near the middle of its depth, braced to the side fascia (his
  // frame: the south post at x 1200 to 1272 with its curved bracket, the north one at 2320 to 2400, both along -163
  // to -165 by the fitted camera; nothing stands under the front corners, where the slender posts stood, eight of
  // them, none in his frame).
  // (the roof falls C.fall toward the façade: every piece of it is sheared, y less C.fall over the depth)
  const k = C.fall / (C.east - C.west), FALL: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, k, 1, 0, 0, -k * (C.east + Z0), 0, 1];
  const roof = (o: Mesh) => part('white').add(o, FALL);
  roof(sbox(C.east, C.west, -C.half, C.half, Y + C.top - 0.12, Y + C.top));
  roof(sbox(C.east, C.east - T, -C.half, C.half, Y + C.clear, Y + C.top - 0.12));
  roof(sbox(C.west + T, C.west, -C.half, C.half, Y + C.clear, Y + C.top - 0.12));
  for (const sg of [-1, 1]) roof(sbox(C.east - T, C.west + T, sg * (C.half - T), sg * C.half, Y + C.clear, Y + C.top - 0.12));
  part('soffit').add(sbox(C.east - T, C.west + T, -C.half + T, C.half - T, Y + C.top - 0.16, Y + C.top - 0.12), FALL);
  const PA = ALTAR_A - 1.0, foot = Y + C.clear - k * (C.east - PA);
  for (const sg of [-1, 1]) {
    const s = sg * (C.half - 0.3);
    part('white').add(sbox(PA - 0.26, PA + 0.26, s - 0.17, s + 0.17, st(PA, s) - 0.1, foot));
    // its brackets: from the post 1.3 m under the fascia's foot out to the fascia 1.7 m along, either way
    for (const da of [-1, 1]) roof(tube([[X0 - s, Y + C.clear - 1.3, PA + Z0], [X0 - s, Y + C.clear - 0.35, PA + da * 1.0 + Z0], [X0 - s, Y + C.clear, PA + da * 1.7 + Z0]], () => 0.075, 4, [1, 0, 0]));
  }
  // the dais in three steps (to 4 m behind the altar, as it ran)
  for (let j = 0; j < 3; j++) part('dais').add(sbox(C.east - 0.8 - 0.35 * j, ALTAR_A - 3.6, -6.4 + 0.35 * j, 6.4 - 0.35 * j, Y - 0.6, Y + 0.17 * (j + 1)));
  // THE ALTAR (ALTAR_S; his -001 and -008): a dark red-brown frontal in five panels, each a dark field in a gilt
  // frame with a gilt boss, a gilt moulding under the top and the white cloth over it
  const D = Y + DAIS_TOP, [S0, S1] = ALTAR_S, AF = ALTAR_A + 0.65, AB = ALTAR_A - 0.65;
  fur.put(sbox(AF, AB, S0, S1, D, D + 0.92), FUR.altar, 0.55);
  {
    const n = 5, pw = (S1 - S0 - 0.3) / n;
    for (let k = 0; k < n; k++) {
      const s0 = S0 + 0.15 + k * pw + 0.05, s1 = s0 + pw - 0.1, sm = (s0 + s1) / 2;
      fur.put(sbox(AF, AF + 0.02, s0, s1, D + 0.12, D + 0.82), FUR.gilt, 0.35, 0.8);
      fur.put(sbox(AF + 0.02, AF + 0.03, s0 + 0.06, s1 - 0.06, D + 0.18, D + 0.76), FUR.altar, 0.6);
      fur.put(sbox(AF + 0.03, AF + 0.045, sm - 0.13, sm + 0.13, D + 0.33, D + 0.6), FUR.gilt, 0.35, 0.8);
    }
  }
  fur.put(sbox(AF + 0.03, AB - 0.03, S0 - 0.03, S1 + 0.03, D + 0.9, D + 0.95), FUR.gilt, 0.35, 0.8);
  fur.put(sbox(AF + 0.05, AB - 0.05, S0 - 0.07, S1 + 0.07, D + 0.95, D + 0.99), FUR.cloth, 0.85);
  // its candlesticks, unlit: three toward its south end and one toward its north, along its back (his -001 at 09:12:
  // x 1545, 1590, 1630 and 2040, along -163.85 by the fitted camera; the other two of a six not yet set out, or out
  // of sight)
  {
    const cs = candlestick();
    for (const s of [2.75, 2.3, 1.85, -2.2]) {
      const m = at(ALTAR_A - 0.42, s, D + 0.99);
      fur.put(cs.gilt, FUR.gilt, 0.3, 0.85, m);
      fur.put(cs.wax, FUR.wax, 0.7, 0, m);
    }
  }
  // the processional cross beside the altar's south end on the dais (his -001: x 1425, a dark staff and cross with a
  // large gilt figure, standing in a black pedestal banded in gilt about a metre high; 4.4 m to its top by his frame,
  // 250 px over its foot at the altar's distance)
  {
    const ca = ALTAR_A + 0.1, cs = 4.7;
    fur.put(sbox(ca - 0.3, ca + 0.3, cs - 0.3, cs + 0.3, D, D + 0.12), FUR.gilt, 0.35, 0.8);
    fur.put(sbox(ca - 0.24, ca + 0.24, cs - 0.24, cs + 0.24, D + 0.12, D + 0.95), FUR.base, 0.45, 0.1);
    fur.put(sbox(ca - 0.27, ca + 0.27, cs - 0.27, cs + 0.27, D + 0.5, D + 0.56), FUR.gilt, 0.35, 0.8);
    fur.put(sbox(ca - 0.28, ca + 0.28, cs - 0.28, cs + 0.28, D + 0.95, D + 1.03), FUR.gilt, 0.35, 0.8);
    fur.put(sbox(ca - 0.04, ca + 0.04, cs - 0.04, cs + 0.04, D + 1.03, D + 4.4), FUR.crossWood, 0.6);
    fur.put(sbox(ca - 0.04, ca + 0.04, cs - 0.5, cs + 0.5, D + 3.78, D + 3.86), FUR.crossWood, 0.6);
    fur.put(sbox(ca + 0.04, ca + 0.11, cs - 0.08, cs + 0.08, D + 3.15, D + 3.8), FUR.gilt, 0.35, 0.8);
    fur.put(sbox(ca + 0.04, ca + 0.08, cs - 0.44, cs + 0.44, D + 3.74, D + 3.8), FUR.gilt, 0.35, 0.8);
    fur.put(sbox(ca + 0.04, ca + 0.09, cs - 0.06, cs + 0.06, D + 3.86, D + 3.96), FUR.gilt, 0.35, 0.8);
  }
  // four silver processional lanterns on poles along the altar's front, on the dais (his -001: x 1765, 1850, 1957
  // and 2343, their lamps 1.6 m over the dais, at the altar's front by the fitted camera). ESTIMATED: their poles,
  // hidden in his frame by the priests.
  for (const s of [1.74, 0.81, -0.41, -4.94]) {
    const la = ALTAR_A + 1.4, ly = D;
    fur.put(sbox(la - 0.15, la + 0.15, s - 0.15, s + 0.15, ly, ly + 0.06), FUR.base, 0.5, 0.2);
    fur.put(sbox(la - 0.018, la + 0.018, s - 0.018, s + 0.018, ly + 0.06, ly + 1.42), FUR.silver, 0.3, 0.9);
    fur.put(sbox(la - 0.1, la + 0.1, s - 0.1, s + 0.1, ly + 1.42, ly + 1.77), FUR.silver, 0.25, 0.9);
    fur.put(sbox(la - 0.07, la + 0.07, s - 0.07, s + 0.07, ly + 1.46, ly + 1.73), FUR.wax, 0.5, 0);
    fur.put(lathe([[0.12, 1.77], [0.06, 1.87], [0.001, 1.93]], { segments: 6, crease: 60 }).moved(matTranslate(X0 - s, ly, la + Z0)), FUR.silver, 0.25, 0.9);
  }
  // the presider's chair on the dais north of the altar (his -001: x 2235 to 2330, a high upholstered back in brown
  // with a gilt edge), facing the square
  {
    const pa = -164.8, ps = -5.35, m = at(pa, ps, D, 0);
    fur.put(box(-0.36, 0.42, -0.3, 0.36, 0.55, 0.3), FUR.upholstery, 0.85, 0, m);
    fur.put(box(-0.38, 0.55, -0.36, 0.38, 1.45, -0.24), FUR.upholstery, 0.85, 0, m);
    fur.put(box(-0.4, 1.45, -0.38, 0.4, 1.53, -0.22), FUR.gilt, 0.35, 0.8, m);
    for (const x of [-0.39, 0.39]) fur.put(box(x - 0.04, 0, -0.32, x + 0.04, 0.78, 0.3), FUR.gilt, 0.35, 0.8, m);
  }
  // THE AMBO, south of the way on the steps' top flight, before the sagrato's edge (his -001, far left: 285 px across,
  // so 23.5 m from him if it is 1.2 m wide; its foot hidden by palms): a cabinet of mid-brown wood, four red panels
  // on its face toward the square each with a gilt relief, a red band with a gilt emblem under its desk, the desk, a
  // gooseneck microphone. It was a brown box with four large gilt panels on the sagrato (it read as a yellow box).
  // ESTIMATED: 1.2 m wide, 0.6 m deep, its desk 1.4 m over the higher of the steps under it; its foot carried down
  // half a metre over the lower one.
  const AA = -136.3, AS = 21.0, AY = st(AA - 0.6, AS);
  fur.put(sbox(AA, AA - 0.6, AS - 0.6, AS + 0.6, AY - 0.5, AY + 1.12), FUR.amboWood, 0.55);
  // (round 2, November 24: his -001 at 1:1 has the panels a deep dark red (48 to 63, 7 to 17, 10 to 18 as photographed)
  // inside a frame of mid-brown wood (97,54,29) a good hand wide, and each relief a figure in gilt (117,101,71 on
  // average, its shadows in it), not a flat square: here a dull gilt plate with a raised figure on it in brighter gilt)
  for (const ds of [-0.28, 0.28]) for (const y of [0.12, 0.62]) {
    fur.put(sbox(AA, AA + 0.02, AS + ds - 0.2, AS + ds + 0.2, AY + y, AY + y + 0.38), FUR.amboPanel, 0.85);
    const cy = AY + y + 0.19;
    fur.put(sbox(AA + 0.02, AA + 0.03, AS + ds - 0.1, AS + ds + 0.1, cy - 0.13, cy + 0.13), FUR.gilt, 0.45, 0.6);
    fur.put(sbox(AA + 0.03, AA + 0.05, AS + ds - 0.045, AS + ds + 0.045, cy - 0.09, cy + 0.03), FUR.giltDeep, 0.5, 0.55);
    fur.put(sbox(AA + 0.03, AA + 0.055, AS + ds - 0.03, AS + ds + 0.03, cy + 0.04, cy + 0.09), FUR.giltDeep, 0.5, 0.55);
    fur.put(sbox(AA + 0.03, AA + 0.045, AS + ds - 0.085, AS + ds + 0.085, cy - 0.01, cy + 0.02), FUR.giltDeep, 0.5, 0.55);
  }
  fur.put(sbox(AA + 0.04, AA - 0.64, AS - 0.65, AS + 0.65, AY + 1.12, AY + 1.17), FUR.amboWood, 0.5);
  fur.put(sbox(AA, AA - 0.6, AS - 0.55, AS + 0.55, AY + 1.17, AY + 1.38), FUR.amboWood, 0.55);
  fur.put(sbox(AA, AA + 0.02, AS - 0.48, AS + 0.48, AY + 1.2, AY + 1.35), FUR.amboPanel, 0.75);
  fur.put(sbox(AA + 0.02, AA + 0.035, AS - 0.1, AS + 0.1, AY + 1.23, AY + 1.32), FUR.giltDeep, 0.45, 0.6);
  fur.put(sbox(AA + 0.03, AA - 0.63, AS - 0.61, AS + 0.61, AY + 1.38, AY + 1.42), FUR.amboWood, 0.5);
  fur.put(tube([[X0 - (AS - 0.35), AY + 1.42, AA - 0.5 + Z0], [X0 - (AS - 0.35), AY + 1.72, AA - 0.42 + Z0], [X0 - (AS - 0.3), AY + 1.8, AA - 0.15 + Z0]], () => 0.009, 5, [1, 0, 0]), FUR.mic, 0.5, 0.3);
  // THE GILDED LECTERN on the steps' top flight before the curtain (his -001: x 830 to 1000, a gilt frame with ball
  // finials, its board slanted, a microphone; 1.3 m to its finials, 28 m from him by that height: along -137.6, 17.6
  // south). ESTIMATED: its depth, the board.
  {
    const la = -137.6, ls = 17.6, ly = platformProfile(la), m = at(la, ls, ly, 0);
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
    const tilt = matMul(matTranslate(0, 0.98, 0.02), matRotX(0.9));
    fur.put(new Mesh().add(box(-0.31, -0.025, -0.26, 0.31, 0.025, 0.24), tilt), FUR.board, 0.65, 0.1, m);
    fur.put(new Mesh().add(box(-0.32, -0.03, 0.24, 0.32, 0.035, 0.29), tilt), FUR.gilt, 0.35, 0.75, m);
    fur.put(tube([[0.18, 1.14, -0.15], [0.18, 1.4, -0.08], [0.12, 1.45, 0.1]], () => 0.008, 5, [1, 0, 0]), FUR.mic, 0.5, 0.3, m);
  }
  // THE GUESTS' CHAIRS AND RAILS (GUEST_BLOCKS, guestSeats: probe-crowd.ts seats the guests): a red chair at every
  // seat, and before each block's front row a rail draped in red velvet on dark posts (his -001: one rail, the rows
  // behind it open), in lengths of about two metres so it follows the sagrato's fall
  for (const q of guestSeats()) guestChair(fur, at(q.a, q.s, q.y, q.yaw / RAD));
  for (const B of GUEST_BLOCKS) for (const [e, w] of B.runs) {
    const s = B.rows[0] - B.side * GUEST_RAIL.ahead, a0 = e + 0.3, a1 = w - 0.3, n = Math.max(1, Math.round((a0 - a1) / 2));
    for (let k = 0; k < n; k++) {
      const ea = a0 - ((a0 - a1) * k) / n, wa = a0 - ((a0 - a1) * (k + 1)) / n, y = st((ea + wa) / 2, s);
      fur.put(sbox(ea, wa, s - 0.05, s + 0.05, y + GUEST_RAIL.y0, y + GUEST_RAIL.y1), FUR.drape, 0.9);
      fur.put(sbox(ea - 0.02, ea + 0.02, s - 0.02, s + 0.02, y, y + GUEST_RAIL.y0), FUR.rail, 0.6, 0.2);
      if (k === n - 1) fur.put(sbox(wa - 0.02, wa + 0.02, s - 0.02, s + 0.02, y, y + GUEST_RAIL.y0), FUR.rail, 0.6, 0.2);
    }
  }
  // the door's garlands
  garlands(fur);
  // the flights: narrow grass strips and wider travertine paths down them (his -001: the paths about a third wider
  // than the grass), the procession's path up the middle; the strips' period is the one b2 placed (3.8 m)
  const strips: [number, number, string][] = [[-1.5, 1.5, 'path']];
  for (const sg of [1, -1]) {
    let s = 1.5;
    for (let k = 0; k < 4; k++) {
      // the grass a little wider than its place, its rim cut ragged by its material (grassMaterial)
      strips.push([sg * (s - GRASS_RIM), sg * (s + GRASS + GRASS_RIM), 'grass']);
      s += GRASS;
      if (k < 3) strips.push([sg * s, sg * (s + STRIP_PERIOD - GRASS), 'path']);
      s += STRIP_PERIOD - GRASS;
    }
  }
  const FOOT_A = PLATFORM.east, TOP_A = FLIGHTS[0].a0;
  const stands: Stand[] = [];
  const stand = (kind: Kind, a: number, s: number, y: number, h: number, yaw: number) => stands.push({ kind, x: X0 - s, y, z: a + Z0, h, yaw });
  for (const [s0, s1, kind] of strips) {
    for (const r of FLIGHTS) part(kind).add(runPlate(r, Math.min(s0, s1), Math.max(s0, s1), kind === 'grass' ? 0.12 : 0.1));
    if (kind !== 'grass') continue;
    // young olives down the strip's middle, every 2 m, about a metre high (his -001: spiky, in the grass; b5: they
    // stand close in his, a dark run of bushes down each strip, where every 3 m left the strips half bare)
    const sm = (s0 + s1) / 2;
    for (let a = FOOT_A - 1.2; a > TOP_A + 0.6; a -= 2) {
      const j = Math.abs(Math.sin(a * 7.3 + sm * 3.1) * 43758.55) % 1;
      stand('sapling', a + (j - 0.5) * 0.5, sm + (j - 0.5) * 0.3, flightTop(a) + 0.1, 0.85 + 0.3 * j, j * 6.28);
    }
  }
  // clipped round bay in pots by the altar's dais, and one either side of the processional way near the sagrato's
  // front, both south of the way (his -001: a ball 1.3 m across behind the usher and behind the grey-haired man,
  // 38 m from him, and one 1.0 m across right of the gilded lectern, placed by their size in his frame; none beside
  // the ambo, where two stood). ESTIMATED: depth.
  for (const sg of [1, -1]) stand('shrub', C.east - 1.3, sg * 7.3, st(C.east - 1.3, sg * 7.3), 1.0, sg);
  for (const [a, s, h] of [[-142.76, 2.55, 1.35], [-145.5, 14.6, 0.95]] as [number, number, number][]) stand('shrub', a, s, st(a, s), h, a + s);
  // and two low beds along the sagrato's front edge south of the way (his -001: dark leafy green to about knee height
  // behind the usher, 3.6 to 7 m south of the axis, and right of the gilded lectern, 15 to 17 m): olive heaps, low
  for (const [s0, s1] of [[3.6, 7.0], [15.0, 17.0]] as [number, number][]) for (let s = s0; s <= s1 + 0.01; s += 1.7) {
    const a = PLATFORM.runs[3].a1 - 0.9 - 0.25 * Math.abs(Math.sin(s * 3.7));
    stand('heap', a, s, st(a, s), 0.65, s * 1.9);
  }
  // olive trees by Peter and Paul at the foot of the steps, and round the obelisk, each in its stone planter
  OLIVE_PLANTERS.forEach(([a, s, yaw], k) => {
    const y = g(a, s);
    put(part('planter'), box(-0.85, 0, -0.85, 0.85, 0.75, 0.85), at(a, s, y, yaw));
    stand('olive', a, s, y + 0.62, 5.2 + 0.25 * (k % 3), k * 0.65);
  });
  // the red hanging from the central loggia's balcony rail (facade.ts: 18.45 m, its balcony 1.2 m out), 4.1 by 6.2 m,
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
    if (!clearOfPosts(a - 2.5, a, -AISLE_BARRIER_S, -AISLE_BARRIER_S) || !clearOfPosts(a - 2.5, a, AISLE_BARRIER_S, AISLE_BARRIER_S)) break;
    for (const s of [-AISLE_BARRIER_S, AISLE_BARRIER_S]) put(part('barrier'), panel, at(a - 2.5, s, g(a, s)));
  }
  // (a panel that would cross the camera scaffold or a screen's frame (DRESS_CLEAR) is left out: the line stops at it;
  // its feet 0.32 m either side of its rails)
  const panelClear = (a: number, s0: number, s1: number): boolean => {
    for (let k = 0; k <= 10; k++) if (!dressClear(a, s0 + ((s1 - s0) * k) / 10, 0.35)) return false;
    return clearOfPosts(a, a, s0, s1);
  };
  for (const sg of [1, -1]) for (let s = STEPS_BARRIER_S[0]; s < 52; s += 2.6) {
    if (!panelClear(STEPS_BARRIER_A, sg * s, sg * (s + 2.5))) continue;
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
    dais: { color: 0xdad6d0, roughness: 0.8 },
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
    mesh.castShadow = k !== 'screen' && k !== 'path' && k !== 'grass';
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
  // the grass as blades over the strips (October 29: lawnShells)
  const lawn = lawnShells(ctx, strips.filter((st) => st[2] === 'grass').map(([s0, s1]) => [Math.min(s0, s1), Math.max(s0, s1)] as [number, number]));
  ctx.world.add(lawn.mesh);
  pieces.lawn = lawn.triangles;
  ctx.shadows.invalidate();
  return { triangles, pieces, stands, cameras };
}

/** THE LAWN'S SHELLS (October 29, Jack at holy-cities -10.28,6.60,23.45 h-4.5 p-18.2: redo the lawn and shrubs seen here). The strips were a flat plate with blades painted in streaks, a green felt from
 *  four metres. Over each strip now lie LAWN_SHELLS layers 5 mm apart up to the mown grass's height (about 4.5 cm
 *  in mid April), each cut to the blades that reach it: the lawn as cells 4.5 mm across, each a blade with its own
 *  height, lean and tone, round at its foot and narrowing to its tip, so from the steps the grass stands up off the
 *  plate, catches the light at its tips and is dark in its depth, and its edge is a fringe of blades over the path.
 *  The blades lean a little downwind and sway (the fronds' clock, wind.ts). Where a blade is under a pixel the layers
 *  give way to the plate beneath (grassMaterial, which carries the lawn's mean), so a far strip neither shimmers nor
 *  costs. THE DETAIL RUNGS: 4 layers at rung 0, 6 at 1, 8 at 2 (max detail 12), each rung its own geometry. */
const LAWN_SHELLS = 12, LAWN_H = 0.045, LAWN_CELL = 0.0045;
/** THE DETAIL RUNGS: the lawn's layers at rung 0, 1 and 2 (max detail LAWN_SHELLS) */
const LAWN_RUNGS = [4, 6, 8];
function lawnShells(ctx: IslandContext, strips: [number, number][]): { mesh: ThreeMesh; triangles: number } {
  // the layers as geometry, exactly as many as the rung keeps (a layer drawn and discarded costs its fill all the same)
  const layers = (count: number): BufferGeometry => {
    const pos: number[] = [], shell: number[] = [], idx: number[] = [];
    for (const [s0, s1] of strips) for (const r of FLIGHTS) {
      const y0 = r.y0 + (r.n ? 0.02 : 0.01) + 0.12, k = (r.y1 - r.y0) / (r.a1 - r.a0);
      const x0 = X0 - s1 - GRASS_RIM, x1 = X0 - s0 + GRASS_RIM;
      for (let n = 1; n <= count; n++) {
        const lift = (LAWN_H * n) / count, base = pos.length / 3;
        for (const [x, a] of [[x0, r.a0], [x1, r.a0], [x1, r.a1], [x0, r.a1]] as [number, number][]) {
          pos.push(x, y0 + k * (a - r.a0) + lift, a + Z0);
          shell.push(n / count);
        }
        idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('normal', new BufferAttribute(new Float32Array(pos.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
    geo.setAttribute('shell', new BufferAttribute(new Float32Array(shell), 1));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    return geo;
  };
  const countAt = (l: number): number => (ctx.detailMax ? LAWN_SHELLS : LAWN_RUNGS[l] ?? LAWN_RUNGS[0]);
  if (ctx.detailMax) ctx.lifted(`holy cities lawn: ${LAWN_SHELLS} blade layers (was ${LAWN_RUNGS[0]} at rung 0)`);
  const m = new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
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
  // the strip's ragged rim, as the plate's (grassMaterial): no blade over the path beyond it
  const p = positionWorld, t = mod(abs(float(X0).sub(p.x)).sub(1.5 - 0.5), STRIP_PERIOD).sub(0.5);
  const inside = min(t, float(GRASS).sub(t));
  const rim = inside.add(0.05).add(hash(id.x.mul(5.1).add(id.y.mul(1.3))).mul(0.03)).greaterThan(0);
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
