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
import { BoxGeometry, BufferAttribute, BufferGeometry, DataTexture, DoubleSide, InstancedMesh, LatheGeometry, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh as ThreeMesh, MeshStandardNodeMaterial, PlaneGeometry, RGBAFormat, SRGBColorSpace, UnsignedByteType, Vector2 } from 'three/webgpu';
import { abs, attribute, color, float, floor, fract, fwidth, hash, max, min, mix, mod, mx_noise_float, positionGeometry, positionWorld, sin, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import { windTime } from './wind';
import type { IslandContext } from '../types';
import { mapTrees } from './context';
import { F as FACADE_F, FWD as FACADE_FWD } from './facade';
import { FACADE_TO_WORLD } from './materials';
import { FLOOR_Y, SLAB, site } from './frame';
import { MAP_BOLLARDS } from './square-map';
import { Mesh, box, matMul, matRotY, matTranslate, tube, type Mat4 } from './geom';
import { OVAL_HALF, PLATFORM, groundY, rampY, standY } from './levels';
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
 *  and west faces, half its width, the fascia's foot and top over the sagrato. */
export const CANOPY = { east: -159.4, west: -167.4, half: 8.0, clear: 5.9, top: 6.9 } as const;
/** The altar under the canopy's middle, on the axis. */
export const ALTAR_A = (CANOPY.east + CANOPY.west) / 2;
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
 *  about 1.2 m beyond its north end, level with the chair), the camcorder's size (a shoulder camcorder's 34 cm). */
export const DAIS_TOP = 0.51;
export const ALTAR_CAMCORDER = { a: ALTAR_A - 0.6, s: -3.05, aim: [ALTAR_A - 1.3, -0.4] as [number, number], hand: [-0.07, 1.6, 0.27] as [number, number, number] };
/** The camcorder operator's feet (world y) and heading (radians, +z toward +x), and the world point he films. */
export const camcorderPlace = (): { y: number; yaw: number; aim: [number, number, number] } => {
  const C = ALTAR_CAMCORDER, y = standY(ALTAR_A, 0) + DAIS_TOP;
  const dx = -(C.aim[1] - C.s), dz = C.aim[0] - C.a;
  return { y, yaw: Math.atan2(dx, dz), aim: [X0 - C.aim[1], y + 1.25, C.aim[0] + Z0] };
};
/** The head's pivot over the floor, and the lens's front in the head's own frame (x across, y up, z along the lens). */
export const TV_HEAD = { pivot: 1.3, lens: [0, 0.12, 0.62] as [number, number, number] };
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

/** A picture drawn on a canvas, as an sRGB texture with mips. */
function drawn(w: number, h: number, draw: (g: OffscreenCanvasRenderingContext2D) => void): DataTexture {
  const cv = new OffscreenCanvas(w, h), g = cv.getContext('2d')!;
  draw(g);
  const t = new DataTexture(new Uint8Array(g.getImageData(0, 0, w, h).data.buffer), w, h, RGBAFormat, UnsignedByteType);
  t.colorSpace = SRGBColorSpace;
  t.flipY = false;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** The hanging's face (his -001): papal red with a thin gold border, a gold cross in each corner of the red round the
 *  white field, and on the field Pope Francis's arms as they hung that morning: the blue shield with the gold sun of
 *  the Society, the mitre over it and the crossed keys, gold and silver, behind; a red cord below. Drawn small and
 *  plain: at the last frame the whole hanging is about 100 by 150 pixels. */
function hangingFace(): ThreeMesh {
  const W = 256, H = 388;
  const tex = drawn(W, H, (g) => {
    g.fillStyle = '#86161b';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#c9a54a';
    g.lineWidth = 4;
    g.strokeRect(9, 9, W - 18, H - 18);
    const fx = 70, fy = 66, fw = W - 140, fh = H - 132;
    g.fillStyle = '#f1eee6';
    g.fillRect(fx, fy, fw, fh);
    g.strokeRect(fx - 3, fy - 3, fw + 6, fh + 6);
    const cross = (cx: number, cy: number) => {
      g.fillStyle = '#d4af52';
      g.fillRect(cx - 4, cy - 15, 8, 30);
      g.fillRect(cx - 15, cy - 4, 30, 8);
      for (const [dx, dy] of [[0, -15], [0, 15], [-15, 0], [15, 0]]) g.fillRect(cx + dx - 6, cy + dy - 3, 12, 6);
    };
    for (const cx of [38, W - 38]) for (const cy of [38, H - 38]) cross(cx, cy);
    // the arms, about a third of the field across
    const ax = W / 2, ay = fy + fh * 0.5;
    g.lineWidth = 6;
    g.strokeStyle = '#c9a54a';
    g.beginPath(); g.moveTo(ax - 34, ay - 30); g.lineTo(ax + 34, ay + 40); g.stroke();
    g.strokeStyle = '#b9bcc0';
    g.beginPath(); g.moveTo(ax + 34, ay - 30); g.lineTo(ax - 34, ay + 40); g.stroke();
    g.fillStyle = '#e6e2d8';
    g.beginPath(); g.moveTo(ax - 18, ay - 22); g.lineTo(ax, ay - 52); g.lineTo(ax + 18, ay - 22); g.closePath(); g.fill();
    g.strokeStyle = '#c9a54a'; g.lineWidth = 3; g.stroke();
    g.fillStyle = '#2b3f7a';
    g.beginPath(); g.moveTo(ax - 20, ay - 20); g.lineTo(ax + 20, ay - 20); g.lineTo(ax + 20, ay + 6); g.quadraticCurveTo(ax + 18, ay + 26, ax, ay + 32); g.quadraticCurveTo(ax - 18, ay + 26, ax - 20, ay + 6); g.closePath(); g.fill();
    g.fillStyle = '#d9b04c';
    g.beginPath(); g.arc(ax, ay - 8, 8, 0, Math.PI * 2); g.fill();
    g.fillRect(ax - 11, ay + 8, 7, 7); g.fillRect(ax + 4, ay + 8, 7, 7);
    g.strokeStyle = '#a0141c'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(ax - 24, ay + 46); g.quadraticCurveTo(ax, ay + 58, ax + 24, ay + 46); g.stroke();
  });
  // in the façade's frame: x out toward the square, z south; the cloth just clear of the balcony's front
  const out = FACADE_F + FACADE_FWD + 1.32, mid = (12.25 + 18.45) / 2, M = new Matrix4().fromArray(FACADE_TO_WORLD);
  const face = new PlaneGeometry(4.1, 6.2).rotateY(Math.PI / 2).translate(out + 0.05, mid, 0).applyMatrix4(M);
  const back = new BoxGeometry(0.05, 6.2, 4.1).translate(out + 0.02, mid, 0).applyMatrix4(M);
  const m = new ThreeMesh(face, new MeshStandardNodeMaterial({ map: tex, roughness: 0.85, metalness: 0 }));
  m.add(new ThreeMesh(back, new MeshStandardNodeMaterial({ color: 0x86161b, roughness: 0.85, metalness: 0 })));
  m.name = 'dress.hanging';
  m.castShadow = m.children[0].castShadow = true;
  m.receiveShadow = m.children[0].receiveShadow = true;
  return m;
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
  sheet(H - 1.05, 0, 0, P, AMP, [0.36, 0.022, 0.03], 0);
  sheet(H, H - 1.2, 0.14, 0.5, 0.05, [0.3, 0.018, 0.025], 1);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.applyMatrix4(new Matrix4().fromArray(FACADE_TO_WORLD));
  g.computeBoundingSphere();
  const m = new ThreeMesh(g, new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, side: DoubleSide }));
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
  // (October 29: the lawn's mean, as the blades over it give it where they are under a pixel: lawnShells)
  let c = mix(color(0x203015), color(0x384c22), blades.mul(0.6).add(0.5).add(tufts.mul(0.25)).clamp(0, 1));
  c = mix(c, color(0x4e4f30), smoothstep(0.12, -0.03, inside).mul(0.45));
  m.colorNode = c;
  return m;
}

/** The steps' paths: pale travertine slabs about 0.9 m down the fall by 1.05 across, breaking joint, each its own
 *  tone, worn, with dark joints (his -001: the paths 199,199,199 at the last frame; the old flat 0xdcd6c8 gave
 *  242,238,225). A little blue in the albedo against the morning's warm key. */
function pathMaterial(): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ roughness: 0.78, metalness: 0 });
  const p = positionWorld;
  const u = p.z.div(0.9), row = floor(u), v = p.x.div(1.05).add(row.mul(0.5));
  const fine = max(fwidth(u), fwidth(v));
  const joint = max(smoothstep(0.95, 0.985, abs(fract(u).sub(0.5)).mul(2)), smoothstep(0.965, 0.99, abs(fract(v).sub(0.5)).mul(2))).mul(float(1).sub(smoothstep(0.25, 0.6, fine)));
  const cell = hash(row.mul(17.1).add(floor(v).mul(3.7))).sub(0.5);
  const wear = mx_noise_float(p.mul(0.9)).mul(0.5).add(mx_noise_float(p.mul(7)).mul(0.2));
  m.colorNode = color(0xababab).mul(cell.mul(0.09).add(1).add(wear.mul(0.06))).mul(float(1).sub(joint.mul(0.5)));
  return m;
}

/** The canopy's soffit, lit that morning by rows of small lamps (his -001): points 0.75 m apart, never under a pixel
 *  wide (a far lamp is dimmer, not gone). */
function soffitMaterial(): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ color: 0xeeece6, roughness: 0.7, metalness: 0 });
  const g = vec2(positionWorld.x, positionWorld.z).div(0.75);
  const d = vec2(fract(g.x).sub(0.5), fract(g.y).sub(0.5)).length().mul(0.75);
  const w = max(fwidth(d), 0.001), r = max(float(0.035), w);
  const lamp = smoothstep(r.add(w.mul(0.5)), r.sub(w.mul(0.5)), d).mul(float(0.035).div(r).pow(2));
  m.emissiveNode = color(0x77746c).add(color(0xfff0d0).mul(lamp.mul(4)));
  return m;
}
const CUSTOM: Record<string, () => MeshStandardNodeMaterial> = { grass: grassMaterial, path: pathMaterial, soffit: soffitMaterial };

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
  const C = CANOPY, Y = st((C.east + C.west) / 2, 0);
  // the canopy: roof and its deep fascia as one white slab, slender posts, the dais in three steps, the altar
  part('white').add(sbox(C.east, C.west, -C.half, C.half, Y + C.clear, Y + C.top));
  // its soffit with the rows of small lamps that were lit that morning (-001): a faint glow, so it reads white from below
  part('soffit').add(sbox(C.east - 0.15, C.west + 0.15, -C.half + 0.15, C.half - 0.15, Y + C.clear - 0.03, Y + C.clear));
  for (const a of [C.east - 0.2, C.west + 0.2]) for (const s of [-C.half + 0.2, -C.half / 3, C.half / 3, C.half - 0.2]) part('white').add(sbox(a - 0.11, a + 0.11, s - 0.11, s + 0.11, st(a, s) - 0.1, Y + C.clear));
  for (let k = 0; k < 3; k++) part('dais').add(sbox(C.east - 0.8 - 0.35 * k, C.west + 0.4, -6.4 + 0.35 * k, 6.4 - 0.35 * k, Y - 0.6, Y + 0.17 * (k + 1)));
  const D = Y + DAIS_TOP;
  part('wood').add(sbox(ALTAR_A + 0.65, ALTAR_A - 0.65, -1.85, 1.85, D, D + 0.98));
  part('white').add(sbox(ALTAR_A + 0.7, ALTAR_A - 0.7, -1.95, 1.95, D + 0.98, D + 1.02));
  // the ambo, south of the altar at the sagrato's front edge (his -001, far left), its gilt panels toward the square
  const AA = -139.2, AS = 20.5, AY = st(AA - 0.4, AS);
  part('wood').add(sbox(AA, AA - 0.8, AS - 0.65, AS + 0.65, AY - 0.3, AY + 1.28));
  part('wood').add(sbox(AA + 0.1, AA - 0.9, AS - 0.75, AS + 0.75, AY + 1.28, AY + 1.36));
  for (const s of [AS - 0.35, AS + 0.3]) for (const y of [0.22, 0.75]) part('gilt').add(sbox(AA, AA + 0.03, s - 0.21, s + 0.21, AY + y, AY + y + 0.42));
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
  // clipped round shrubs in pots by the altar's dais and either side of the ambo (his -001)
  for (const sg of [1, -1]) {
    stand('shrub', C.east - 1.3, sg * 7.3, st(C.east - 1.3, sg * 7.3), 1.0, sg);
    stand('shrub', AA - 0.3, AS + sg * 1.55, st(AA - 0.3, AS + sg * 1.55), 0.95, 2 + sg);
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
  for (const m of [hangingFace(), curtain()]) ctx.world.add(m);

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
    white: { color: 0xf0eee8, roughness: 0.62 },
    dais: { color: 0xd9d4c8, roughness: 0.8 },
    soffit: { color: 0xeeece6, roughness: 0.7, emissive: 0x4a4843 },
    wood: { color: 0x5b3b24, roughness: 0.55 },
    gilt: { color: 0xb38b3c, roughness: 0.35, metalness: 0.7 },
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
