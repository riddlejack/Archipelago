// The Salzbergbahn's top station as it stood on 28 April 2025 (the line of 1980, closed on 31 August 2025; its new
// station is another building). Jack's N60 ("the funicular isn't modelled") and the proxy's walk after it: "the top
// station is a plain box". Built here in the line's own frame (funicular.ts: s plan metres up the line, c metres
// east of its axis, heights over the lake), into the line's steelwork, from:
// - its OSM ring (way 81178717, "Bergstation Salzbergbahn", traced from geoland.at): a lower hall over the track's
//   end, s 449.6 to 467, 11.5 m across, and the upper hall beyond it to s 490.5, 9 m across with a wing to the west
//   at s 470.5 to 484; the east wall one straight line the whole 41 m;
// - the survey's surface model over it (BEV ALS DSM 1 m): the lower hall's roof flat across and low, 335.6 m at its
//   front, 336.7 m 6 m in, 335.4 m where it meets the upper hall; the upper hall's a gable along the line, its ridge
//   1 m east of the axis at 338.2 m, falling 0.46 a metre to 335.5 m over the east wall and on over the west wing;
// - basemap.at's orthophoto (2024): the lower roof pale (fibre-cement corrugated sheet, laps across it every few
//   metres), the upper roof grey;
// - the Commons photograph from the track below (Zeitblick, "Salzweltenbahn Bergstation.JPG", 2014, CC BY-SA 3.0)
//   and the cars' photographs at the top (Zeitblick, "Zweigung Salzweltenbahn.JPG"): fair-faced concrete in its
//   formwork, the track going in between two piers, the east one a tall wall carrying the white "BERGSTATION 838 m"
//   sign, over them the open front of the top floor under the roof's thin edge, a railing of close bars along its
//   floor, a glazed door at its west end, the roof's brown fascia.
// The insides were a dark lining; since F1 (the proxy's walk of November 7: "a flat black void" behind the open front,
// the sign "black bars") the hall is built as the photograph from the track shows it: grey concrete under a ceiling of
// sheet hung with rows of fluorescent tubes, the car's stepped platform beside the track, the top floor's gallery over
// the west pier with its glazed door, a lit doorway at the back; the sign's letters traced off a canvas in Helvetica
// Bold, "BERGSTATION" and "838 m" under it. `?stationhall=old` as before.
import * as THREE from 'three/webgpu';
import { PART } from './funicular-material';
import { SteelKit, Y, type V3 } from './funicular-kit';

const HALL_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('stationhall') === 'old';

/** text traced off a canvas into rectangles, metres from the ink's bottom-left (x right, y up), its cap height `cap`:
 *  a sign's letters as faces of their own, crisp at any distance. Null where there is no canvas (a worker). */
function traceText(text: string, weight: string, cap: number): { w: number; rects: [number, number, number, number][] } | null {
  if (typeof document === 'undefined') return null;
  const px = 64;
  const cv = document.createElement('canvas');
  const g = cv.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  const font = `${weight} ${px}px Helvetica, Arial, sans-serif`;
  g.font = font;
  const m = g.measureText(text), capPx = g.measureText('H').actualBoundingBoxAscent || px * 0.72;
  const W = Math.ceil(m.actualBoundingBoxRight + m.actualBoundingBoxLeft) + 4, H = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) + 4;
  cv.width = W; cv.height = H;
  g.font = font;
  g.fillStyle = '#000';
  g.fillText(text, 2 + m.actualBoundingBoxLeft, 2 + m.actualBoundingBoxAscent);
  const a = g.getImageData(0, 0, W, H).data;
  const k = cap / capPx, base = 2 + m.actualBoundingBoxAscent;
  // runs along each row, then runs alike in the rows under one another merged into one rectangle
  const open = new Map<string, [number, number, number, number]>();
  const rects: [number, number, number, number][] = [];
  for (let y = 0; y <= H; y++) {
    const runs: string[] = [];
    if (y < H) {
      for (let x = 0; x < W; ) {
        if (a[(y * W + x) * 4 + 3] < 128) { x++; continue; }
        const x0 = x;
        while (x < W && a[(y * W + x) * 4 + 3] >= 128) x++;
        runs.push(`${x0},${x}`);
      }
    }
    for (const [key, r] of [...open]) if (!runs.includes(key)) { rects.push(r); open.delete(key); }
    for (const key of runs) {
      const [x0, x1] = key.split(',').map(Number);
      const r = open.get(key);
      if (r) r[1] = (base - (y + 1)) * k;
      else open.set(key, [x0 * k, (base - (y + 1)) * k, x1 * k, (base - y) * k]);
    }
  }
  const x0 = Math.min(...rects.map((r) => r[0])), x1 = Math.max(...rects.map((r) => r[2]));
  // [left, bottom, right, top] from the ink's left and the baseline
  return { w: x1 - x0, rects: rects.map(([l, b, r, t]) => [l - x0, b, r - x0, t] as [number, number, number, number]) };
}

/** F2 (the proxy's walk of November 7: the emergency stair "stops against the west pier's blank concrete a storey
 *  under the platform"). The photograph from the track: the stair climbs beside the track into the portal. So the portal
 *  is `west` metres wide west of the axis (it was 1.9, as east of it), and the stair (funicular.ts) goes on through it
 *  from plan metre `s` at a stair's pitch up to the gallery's floor, a landing there `landing` long onto the gallery.
 *  `?stairtop=old` as before. */
export const STAIR_TOP_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('stairtop') === 'old';
export const STAIR_IN = { s: 449.5, drop: 0.55, west: 2.3, floor: 331.04, pitch: 0.8, landing: 1.1 };
/** the plan metre where the stair, gone on into the hall, reaches the gallery's floor */
export const stairTopS = (railAt: (s: number) => number) => STAIR_IN.s + (STAIR_IN.floor - (railAt(STAIR_IN.s) - STAIR_IN.drop)) / STAIR_IN.pitch;

export type TopStationLook = 'built' | 'box';
export function topStationLook(q: URLSearchParams): TopStationLook {
  return q.get('topstation') === 'box' ? 'box' : 'built';
}

const col = (hex: number) => new THREE.Color(hex);
const C = {
  concrete: col(0x96958f), plinth: col(0x82817c), sheetPale: col(0xc2b5a4), sheetGrey: col(0x76797a), fascia: col(0x4e4036), hall: col(0x2b2d2f),
  dark: col(0x15171a), glass: col(0x10161b), frame: col(0x4a4f52), rail: col(0x8d9295), sign: col(0xf1f0ea), ink: col(0x23262a),
  pipe: col(0x5b5f61),
  // inside the hall (F1): its concrete, its floor and platform, its sheet ceiling, the tubes, the doorway's light
  inWall: col(0xa7a69f), inFloor: col(0x77766f), inCeil: col(0xb3b4b0), lamp: col(0xfff4de), doorway: col(0x9a917e), exit: col(0x2fd06a),
};

export interface LineFrame {
  /** world point at plan metre s, c across (east +), height y */
  W: (s: number, c: number, y: number) => V3;
  /** the ground as drawn there */
  groundAt: (s: number, c: number) => number;
  railAt: (s: number) => number;
  /** level unit directions in the slab: up the line, and east of it */
  AL: V3;
  RT: V3;
}

/** The station's plan and heights (line frame). */
const ST = {
  s0: 449.6, s1: 467.0, s2: 490.5,
  // the east wall, straight from the front to the north end; the lower hall's west wall; the upper hall's
  east: (s: number) => 5.2 + ((s - 449.6) / (490.5 - 449.6)) * 1.1,
  westLow: (s: number) => -6.3 + ((s - 449.6) / (467 - 449.6)) * 0.6,
  westUp: -2.9, wing: { s0: 470.5, s1: 484, c: -7.2 },
  // the lower roof (flat across): front, crest and back; the upper: ridge, its c, the fall a metre
  low: { front: 335.6, crest: 336.7, crestS: 456, back: 335.4 },
  up: { ridge: 338.2, ridgeC: 1.0, fall: 0.46 },
  // the track's portal: its half width and head; the top floor's slab; the open front's top
  portal: { half: 1.9, head: 330.6 }, floor: 331.0, open: 335.0,
};
const lowRoofAt = (s: number) => {
  const { front, crest, crestS, back } = ST.low;
  return s <= crestS ? front + ((crest - front) * (s - ST.s0)) / (crestS - ST.s0) : crest + ((back - crest) * (s - crestS)) / (ST.s1 - crestS);
};
const upRoofAt = (c: number) => ST.up.ridge - ST.up.fall * Math.abs(c - ST.up.ridgeC);

export function buildBergstation(kit: SteelKit, f: LineFrame): void {
  const { W, groundAt, railAt, AL, RT } = f;
  if (typeof location !== 'undefined' && location.pathname.startsWith('/lab/')) (globalThis as any).__bergstation = { ground: groundAt, world: (s: number, c: number, y: number) => W(s, c, y).toArray().map((v) => Math.round(v * 100) / 100), rail: railAt };
  const UP = Y, DOWN = Y.clone().negate(), EAST = RT, WEST = RT.clone().negate(), NORTH = AL, SOUTH = AL.clone().negate();
  // one origin for the concrete's formwork, so its lifts run level round the building
  const O = W(ST.s0, 0, 320);
  const quad = (a: V3, b: V3, c: V3, d: V3, part: number, k: THREE.Color, out: V3, u?: V3) => kit.face([a, b, c, d], part, k, out, u, O);
  /** a wall in the line frame from (sa, ca) to (sb, cb), between y0 and y1 at each end */
  const wall = (sa: number, ca: number, sb: number, cb: number, ya0: number, ya1: number, yb0: number, yb1: number, part: number, k: THREE.Color, out: V3) => {
    const u = W(sb, cb, 0).sub(W(sa, ca, 0)).normalize();
    quad(W(sa, ca, ya0), W(sb, cb, yb0), W(sb, cb, yb1), W(sa, ca, ya1), part, k, out, u);
  };
  /** a wall cut into 1 m strips down to the drawn ground, its top `top(t)` (t 0..1 along it); `hole(s, c)` gives a
   *  [y0, y1] span left open (a window, the portal), or null */
  const groundWall = (sa: number, ca: number, sb: number, cb: number, top: (t: number) => number, out: V3, hole?: (t: number) => [number, number][] | null, step = 1.2) => {
    const L = Math.hypot(sb - sa, cb - ca), n = Math.max(1, Math.ceil(L / step));
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, tm = (t0 + t1) / 2;
      const s0 = sa + (sb - sa) * t0, c0 = ca + (cb - ca) * t0, s1 = sa + (sb - sa) * t1, c1 = ca + (cb - ca) * t1;
      const g0 = groundAt(s0, c0) - 0.6, g1 = groundAt(s1, c1) - 0.6;
      const y0 = top(t0), y1 = top(t1);
      // a concrete plinth to 0.6 m over the ground, a shade darker (the splash of the rain off the ground)
      const p0 = Math.min(y0, g0 + 1.2), p1 = Math.min(y1, g1 + 1.2);
      wall(s0, c0, s1, c1, g0, p0, g1, p1, PART.CONCRETE, C.plinth, out);
      const holes = hole?.(tm) ?? [];
      let from0 = p0, from1 = p1;
      for (const [h0, h1] of holes) {
        if (h0 > from0 && h0 > from1) wall(s0, c0, s1, c1, from0, h0, from1, h0, PART.CONCRETE, C.concrete, out);
        from0 = Math.max(from0, h1); from1 = Math.max(from1, h1);
      }
      if (y0 > from0 || y1 > from1) wall(s0, c0, s1, c1, Math.min(from0, y0), y0, Math.min(from1, y1), y1, PART.CONCRETE, C.concrete, out);
    }
  };
  /** a window: dark glass set 0.18 m in, its reveals, a steel frame and mullions */
  const windowIn = (sa: number, ca: number, sb: number, cb: number, y0: number, y1: number, out: V3, lights = 2) => {
    const inn = out.clone().multiplyScalar(-0.18);
    const at = (s: number, c: number, y: number, d = 0) => W(s, c, y).addScaledVector(inn, d);
    quad(at(sa, ca, y0, 1), at(sb, cb, y0, 1), at(sb, cb, y1, 1), at(sa, ca, y1, 1), PART.GLASS, C.glass, out);
    // the reveals and the sill
    quad(at(sa, ca, y0), at(sb, cb, y0), at(sb, cb, y0, 1), at(sa, ca, y0, 1), PART.CONCRETE, C.concrete, UP);
    quad(at(sa, ca, y1), at(sb, cb, y1), at(sb, cb, y1, 1), at(sa, ca, y1, 1), PART.CONCRETE, C.plinth, DOWN);
    quad(at(sa, ca, y0), at(sa, ca, y1), at(sa, ca, y1, 1), at(sa, ca, y0, 1), PART.CONCRETE, C.plinth, W(sb, cb, 0).sub(W(sa, ca, 0)));
    quad(at(sb, cb, y0), at(sb, cb, y1), at(sb, cb, y1, 1), at(sb, cb, y0, 1), PART.CONCRETE, C.plinth, W(sa, ca, 0).sub(W(sb, cb, 0)));
    const along = W(sb, cb, 0).sub(W(sa, ca, 0)).normalize();
    for (let k = 0; k <= lights; k++) {
      const t = k / lights, s = sa + (sb - sa) * t, c = ca + (cb - ca) * t;
      kit.box(at(s, c, (y0 + y1) / 2, 0.95), along, Y, out.clone().normalize(), 0.035, (y1 - y0) / 2, 0.03, PART.PAINT, C.frame);
    }
    for (const y of [y0 + 0.04, y1 - 0.04]) {
      const m = at((sa + sb) / 2, (ca + cb) / 2, y, 0.95);
      kit.box(m, along, Y, out.clone().normalize(), Math.hypot(sb - sa, cb - ca) / 2, 0.04, 0.03, PART.PAINT, C.frame);
    }
  };

  // ---------------- the lower hall: the track's end under a long low roof
  const { s0, s1, s2 } = ST;
  /** F1: the hall as the photograph from the track shows it, seen through the open front: the top floor's gallery over
   *  the west pier, the car's stepped platform east of the track, a sheet ceiling hung with tubes, a lit doorway at the
   *  back where the upper hall begins */
  const hall = (cw: number, ce: number, ph: number, pw: number) => {
    const back = s1 - 0.4, fl = ST.floor + 0.04;
    // the ceiling at the open front's top, over the whole hall
    // (its back corners just outside the walls, as the front's: inside them, a slot opened between the ceiling and the
    // west wall toward the back, and the wall's sunlit face above showed through it as two cream spikes, the proxy's
    // walk 6)
    quad(W(s0 - 0.5, cw - 0.5, ST.open), W(s0 - 0.5, ce + 0.5, ST.open), W(back, ST.east(back) + 0.05, ST.open), W(back, ST.westLow(back) - 0.05, ST.open), PART.INSIDE_SHEET, C.inCeil, DOWN, RT);
    // the tubes: rows across the hall every 2.4 m
    for (let s = s0 + 0.3; s < back - 0.5; s += 2.4) {
      for (const c of [-4.1, -0.2, 3.2]) {
        if (c < ST.westLow(s) + 1 || c > ST.east(s) - 1) continue;
        kit.box(W(s, c, ST.open - 0.06), RT, Y, AL, 0.6, 0.025, 0.035, PART.LAMP, C.lamp);
        kit.box(W(s, c, ST.open - 0.025), RT, Y, AL, 0.64, 0.02, 0.06, PART.PAINT, C.frame);
      }
    }
    // the track's pit: its floor under the rails
    const wl = (s: number) => ST.westLow(s) + 0.3, el = (s: number) => ST.east(s) - 0.3;
    quad(W(s0 + 1.2, -pw, railAt(s0 + 1.2) - 0.45), W(s0 + 1.2, ph, railAt(s0 + 1.2) - 0.45), W(back, ph, railAt(back) - 0.45), W(back, -pw, railAt(back) - 0.45), PART.INSIDE, C.inFloor, UP, AL);
    // the car's platform east of the track: steps a metre long, each at the car's floor beside it
    for (let s = s0 + 1.2; s < back - 0.01; s += 1.0) {
      const sb = Math.min(back, s + 1.0), y = railAt((s + sb) / 2) + 0.35, yPrev = s > s0 + 1.2 ? railAt(s - 0.5) + 0.35 : railAt(s) - 0.45;
      quad(W(s, ph, y), W(s, el(s), y), W(sb, el(sb), y), W(sb, ph, y), PART.INSIDE, C.inFloor, UP, AL);
      quad(W(s, ph, yPrev), W(s, el(s), yPrev), W(s, el(s), y), W(s, ph, y), PART.INSIDE, C.inWall, SOUTH);
      quad(W(s, ph, railAt(s) - 0.45), W(sb, ph, railAt(sb) - 0.45), W(sb, ph, y), W(s, ph, y), PART.INSIDE, C.inWall, WEST);
    }
    // the gallery west of the track: the top floor over the west pier run back the hall's length at its floor (the
    // ground inside the station is levelled to it), its edge down to the pit; the glazed door in the back wall
    quad(W(s0 + 1.4, wl(s0 + 1.4), fl), W(s0 + 1.4, -pw, fl), W(back, -pw, fl), W(back, wl(back), fl), PART.INSIDE, C.inFloor, UP, AL);
    quad(W(s0 + 1.2, -pw, railAt(s0 + 1.2) - 0.45), W(back, -pw, railAt(back) - 0.45), W(back, -pw, fl), W(s0 + 1.2, -pw, fl), PART.INSIDE, C.inWall, EAST);
    const gd: [number, number] = [wl(back) + 0.6, wl(back) + 1.65];
    quad(W(back - 0.02, gd[0], fl), W(back - 0.02, gd[1], fl), W(back - 0.02, gd[1], fl + 2.3), W(back - 0.02, gd[0], fl + 2.3), PART.GLASS, C.glass, SOUTH);
    for (const c of gd) kit.box(W(back - 0.04, c, fl + 1.17), RT, Y, AL, 0.035, 1.17, 0.03, PART.PAINT, C.frame);
    kit.box(W(back - 0.04, (gd[0] + gd[1]) / 2, fl + 2.32), RT, Y, AL, (gd[1] - gd[0]) / 2 + 0.035, 0.035, 0.03, PART.PAINT, C.frame);
    // the slab over the portal: its back edge seen from inside
    quad(W(s0 + 1.4, -pw, ST.portal.head), W(s0 + 1.4, ph, ST.portal.head), W(s0 + 1.4, ph, ST.floor), W(s0 + 1.4, -pw, ST.floor), PART.INSIDE, C.inWall, NORTH);
    // the back wall where the upper hall begins: a doorway lit from inside, the green exit light over it
    const yb = railAt(back) - 0.45, dc: [number, number] = [1.9, 3.5];
    quad(W(back, wl(back), yb), W(back, dc[0], yb), W(back, dc[0], ST.open), W(back, wl(back), ST.open), PART.INSIDE, C.inWall, SOUTH);
    quad(W(back, dc[1], yb), W(back, el(back), yb), W(back, el(back), ST.open), W(back, dc[1], ST.open), PART.INSIDE, C.inWall, SOUTH);
    quad(W(back, dc[0], yb), W(back, dc[1], yb), W(back, dc[1], ST.floor), W(back, dc[0], ST.floor), PART.INSIDE, C.inWall, SOUTH);
    quad(W(back, dc[0], ST.floor + 2.3), W(back, dc[1], ST.floor + 2.3), W(back, dc[1], ST.open), W(back, dc[0], ST.open), PART.INSIDE, C.inWall, SOUTH);
    quad(W(back + 0.3, dc[0], ST.floor), W(back + 0.3, dc[1], ST.floor), W(back + 0.3, dc[1], ST.floor + 2.3), W(back + 0.3, dc[0], ST.floor + 2.3), PART.LAMP, C.doorway, SOUTH);
    kit.box(W(back - 0.03, (dc[0] + dc[1]) / 2, ST.floor + 2.55), RT, Y, AL, 0.18, 0.08, 0.03, PART.LAMP, C.exit);
  };
  // the east wall, the whole length (its top the lower roof's, then the upper hall's eave), a ribbon of high windows
  // over the hall and three in the upper hall
  const eastTop = (t: number) => {
    const s = s0 + (s2 - s0) * t;
    return s <= s1 ? lowRoofAt(s) - 0.25 : upRoofAt(ST.east(s)) - 0.05;
  };
  const eastHoles = (t: number): [number, number][] | null => {
    const s = s0 + (s2 - s0) * t;
    if (s > s0 + 2.0 && s < s1 - 1.0) return (s - s0 - 2.0) % 2.4 < 1.9 ? [[332.3, 334.1]] : null;
    if (s > 471 && s < 488) return (s - 471) % 4.8 < 2.2 ? [[332.2, 334.2]] : null;
    return null;
  };
  groundWall(s0, ST.east(s0), s2, ST.east(s2), eastTop, EAST, eastHoles, 0.6);
  for (let s = s0 + 2.0; s + 1.9 < s1 - 1.0 + 0.01; s += 2.4) windowIn(s, ST.east(s), s + 1.9, ST.east(s + 1.9), 332.3, 334.1, EAST, 2);
  for (let s = 471; s + 2.2 < 488.01; s += 4.8) windowIn(s, ST.east(s), s + 2.2, ST.east(s + 2.2), 332.2, 334.2, EAST, 2);
  // the lower hall's west wall (the stair runs down beside it), plain
  groundWall(s0, ST.westLow(s0), s1, ST.westLow(s1), (t) => lowRoofAt(s0 + (s1 - s0) * t) - 0.25, WEST);
  // its front: two piers either side of the portal, the top floor's open front over them
  {
    const ce = ST.east(s0), cw = ST.westLow(s0), ph = ST.portal.half, pw = STAIR_TOP_OLD ? ph : STAIR_IN.west;
    // the east pier: concrete from its plinth to the top floor (the sign on it, a railing on its head), the west
    // pier to the top floor's slab
    groundWall(s0, ph, s0, ce, () => ST.floor, SOUTH, undefined, 0.6);
    quad(W(s0, ph, ST.floor), W(s0, ce, ST.floor), W(s0 + 1.4, ce, ST.floor), W(s0 + 1.4, ph, ST.floor), PART.CONCRETE, C.plinth, UP);
    groundWall(s0, cw, s0, -pw, () => ST.floor - 0.4, SOUTH, undefined, 0.6);
    // the portal's head and soffit, the top floor's slab over the track; the slab's edge
    wall(s0, -pw, s0, ph, ST.portal.head, ST.floor, ST.portal.head, ST.floor, PART.CONCRETE, C.concrete, SOUTH);
    quad(W(s0, -pw, ST.portal.head), W(s0, ph, ST.portal.head), W(s0 + 1.2, ph, ST.portal.head), W(s0 + 1.2, -pw, ST.portal.head), PART.CONCRETE, C.plinth, DOWN);
    // the portal's sides (its reveal into the dark)
    for (const [c, out] of [[-pw, EAST], [ph, WEST]] as [number, V3][]) {
      wall(s0, c, s0 + 1.2, c, groundAt(s0, c) - 0.6, ST.portal.head, groundAt(s0 + 1.2, c) - 0.6, ST.portal.head, PART.CONCRETE, C.plinth, out);
    }
    // the dark of the hall behind the portal: its sides lined, a back wall beyond where the car stops (F1: the lining
    // the hall's own grey concrete, lit by its tubes; the back wall where the hall ends, at the upper hall)
    for (const [ca, cb, out] of [[ST.westLow(s0 + 1.2) + 0.3, ST.westLow(s1) + 0.3, EAST], [ST.east(s0 + 1.2) - 0.3, ST.east(s1) - 0.3, WEST]] as [number, number, V3][]) {
      if (HALL_OLD) quad(W(s0 + 1.2, ca, railAt(s0 + 1.2) - 0.6), W(s1, cb, railAt(s1) - 0.6), W(s1, cb, lowRoofAt(s1) - 0.2), W(s0 + 1.2, ca, ST.portal.head), PART.DARK, C.dark, out);
      else quad(W(s0 + 1.2, ca, railAt(s0 + 1.2) - 0.6), W(s1, cb, railAt(s1) - 0.6), W(s1, cb, ST.open), W(s0 + 1.2, ca, ST.open), PART.INSIDE, C.inWall, out);
    }
    // (and the west lining on forward over the top floor's west end, to the front: the west wall's strips showed there
    // as two cream spikes against the lit ceiling, the proxy's walk 6)
    // (flush on the wall, and the gap behind the hall's lining closed where it starts: rays from the track below ran
    // into that gap at the open front and found the wall's sunlit face)
    if (!HALL_OLD) {
      const ca = ST.westLow(s0) + 0.03, cb = ST.westLow(s0 + 1.2) + 0.03, cl = ST.westLow(s0 + 1.2) + 0.3;
      quad(W(s0 + 0.02, ca, ST.floor - 0.4), W(s0 + 1.2, cb, ST.floor - 0.4), W(s0 + 1.2, cb, ST.open), W(s0 + 0.02, ca, ST.open), PART.INSIDE, C.inWall, EAST);
      quad(W(s0 + 1.2, cb, railAt(s0 + 1.2) - 0.6), W(s0 + 1.2, cl, railAt(s0 + 1.2) - 0.6), W(s0 + 1.2, cl, ST.open), W(s0 + 1.2, cb, ST.open), PART.INSIDE, C.inWall, SOUTH);
    }
    if (HALL_OLD) quad(W(476, -2.6, 326), W(476, 5.5, 326), W(476, 5.5, 336), W(476, -2.6, 336), PART.DARK, C.dark, SOUTH);
    // the top floor: its slab's edge (and the west part's balcony, out over the pier), the open front back 1.4 m
    // under the roof, its back wall dark, a glazed door at its west end
    const bal = 1.2;
    quad(W(s0 - bal, cw, ST.floor - 0.35), W(s0 - bal, -pw, ST.floor - 0.35), W(s0 - bal, -pw, ST.floor), W(s0 - bal, cw, ST.floor), PART.CONCRETE, C.concrete, SOUTH);
    quad(W(s0 - bal, cw, ST.floor), W(s0 - bal, -pw, ST.floor), W(s0, -pw, ST.floor), W(s0, cw, ST.floor), PART.CONCRETE, C.plinth, UP);
    quad(W(s0 - bal, cw, ST.floor - 0.35), W(s0 - bal, -pw, ST.floor - 0.35), W(s0, -pw, ST.floor - 0.35), W(s0, cw, ST.floor - 0.35), PART.CONCRETE, C.plinth, DOWN);
    for (const c of [cw, -pw]) quad(W(s0 - bal, c, ST.floor - 0.35), W(s0, c, ST.floor - 0.35), W(s0, c, ST.floor), W(s0 - bal, c, ST.floor), PART.CONCRETE, C.concrete, c < 0 && c === cw ? WEST : EAST);
    quad(W(s0, cw, ST.floor), W(s0, ph, ST.floor), W(s0 + 1.4, ph, ST.floor), W(s0 + 1.4, cw, ST.floor), PART.CONCRETE, C.plinth, UP);
    if (HALL_OLD) {
      quad(W(s0 + 1.4, cw, ST.floor), W(s0 + 1.4, ce, ST.floor), W(s0 + 1.4, ce, ST.open), W(s0 + 1.4, cw, ST.open), PART.DARK, C.hall, SOUTH);
      quad(W(s0 + 1.39, cw + 0.4, ST.floor), W(s0 + 1.39, cw + 1.4, ST.floor), W(s0 + 1.39, cw + 1.4, ST.floor + 2.3), W(s0 + 1.39, cw + 0.4, ST.floor + 2.3), PART.GLASS, C.glass, SOUTH);
      kit.box(W(s0 + 1.38, cw + 0.9, ST.floor + 1.15), RT, Y, AL, 0.55, 1.2, 0.03, PART.PAINT, C.frame);
      // the ceiling under the roof, dark
      quad(W(s0 - 0.5, cw - 0.5, ST.open), W(s0 - 0.5, ce + 0.5, ST.open), W(s0 + 1.4, ce + 0.5, ST.open), W(s0 + 1.4, cw - 0.5, ST.open), PART.DARK, C.dark, DOWN);
    } else hall(cw, ce, ph, pw);
    // the open front's railing: a top rail and a foot rail on posts, close bars between, along the slab's edge
    const rails = (sA: number, cA: number, sB: number, cB: number, y: number) => {
      const L = Math.hypot(sB - sA, cB - cA), along = W(sB, cB, 0).sub(W(sA, cA, 0)).normalize();
      const side = new THREE.Vector3().crossVectors(along, Y).normalize();
      const P = (t: number, h: number) => W(sA + (sB - sA) * t, cA + (cB - cA) * t, y + h);
      kit.beam(P(0, 1.05), P(1, 1.05), 0.05, 0.05, PART.STEEL, C.rail, side);
      kit.beam(P(0, 0.1), P(1, 0.1), 0.04, 0.04, PART.STEEL, C.rail, side);
      const n = Math.round(L / 0.13);
      for (let k = 0; k <= n; k++) kit.box(P(k / n, 0.575), along, Y, side, 0.008, 0.475, 0.008, PART.STEEL, C.rail);
      for (let k = 0; k <= Math.round(L / 1.6); k++) kit.box(P(k / Math.round(L / 1.6), 0.55), along, Y, side, 0.025, 0.55, 0.025, PART.STEEL, C.rail);
    };
    rails(s0 - bal + 0.05, cw + 0.05, s0 - bal + 0.05, -pw - 0.05, ST.floor);
    rails(s0 + 0.05, -pw, s0 + 0.05, ph, ST.floor);
    // the east pier's head: its railing over the sign (the photograph)
    rails(s0 + 0.05, ph + 0.05, s0 + 0.05, ce - 0.05, ST.floor);
    // (F1: the gallery's edge over the track, the length of the hall)
    // (F2: open where the stair's landing comes onto it)
    if (!HALL_OLD && !STAIR_TOP_OLD) {
      const sl = stairTopS(railAt);
      rails(s0 + 1.45, -pw + 0.05, sl - 0.05, -pw + 0.05, ST.floor + 0.04);
      rails(sl + STAIR_IN.landing + 0.05, -pw + 0.05, s1 - 0.45, -pw + 0.05, ST.floor + 0.04);
    } else if (!HALL_OLD) rails(s0 + 1.45, -pw + 0.05, s1 - 0.45, -pw + 0.05, ST.floor + 0.04);
    // the sign: a white board, "BERGSTATION" and "838 m" in black under it (the letters as blocks)
    const sy = ST.floor - 0.75, sw = 2.7, sc = (ph + ce) / 2;
    kit.box(W(s0 - 0.03, sc, sy), RT, Y, AL, sw / 2, 0.42, 0.025, PART.PAINT, C.sign);
    const big = HALL_OLD ? null : traceText('BERGSTATION', 'bold', 0.27), small = HALL_OLD ? null : traceText('838 m', 'bold', 0.1);
    if (big && small) {
      // (the photograph: "BERGSTATION" across the board in black capitals, "838 m" small and centred under it)
      const fit = Math.min(1, (sw - 0.3) / big.w);
      const letters = (t: { w: number; rects: [number, number, number, number][] }, k: number, base: number) => {
        const c0 = sc - (t.w * k) / 2, sF = s0 - 0.058;
        for (const [l, b, r, tp] of t.rects) quad(W(sF, c0 + l * k, base + b * k), W(sF, c0 + r * k, base + b * k), W(sF, c0 + r * k, base + tp * k), W(sF, c0 + l * k, base + tp * k), PART.PAINT, C.ink, SOUTH);
      };
      letters(big, fit, sy - 0.02);
      letters(small, 1, sy - 0.3);
    } else {
      for (let k = 0; k < 11; k++) kit.box(W(s0 - 0.06, sc - 1.08 + k * 0.216, sy + 0.1), RT, Y, AL, 0.075, 0.12, 0.01, PART.PAINT, C.ink);
      for (let k = 0; k < 5; k++) kit.box(W(s0 - 0.06, sc - 0.3 + k * 0.15, sy - 0.24), RT, Y, AL, 0.05, 0.065, 0.01, PART.PAINT, C.ink);
    }
  }
  // the lower roof: corrugated sheet, flat across, a crest 6 m in; its eaves 0.5 m out, the brown fascia round it
  {
    const cw = ST.westLow(s0) - 0.5, ceA = ST.east(s0) + 0.5, ceB = ST.east(s1) + 0.5, cwB = ST.westLow(s1) - 0.5;
    const fs = s0 - 0.6;
    const planes: [number, number][] = [[fs, ST.low.crestS], [ST.low.crestS, s1]];
    for (const [a, b] of planes) {
      const ya = a === fs ? ST.low.front - 0.03 : lowRoofAt(a), yb = lowRoofAt(b);
      const cwa = a === fs ? cw : cw + ((cwB - cw) * (a - s0)) / (s1 - s0), cwb = cw + ((cwB - cw) * (b - s0)) / (s1 - s0);
      const cea = a === fs ? ceA : ceA + ((ceB - ceA) * (a - s0)) / (s1 - s0), ceb = ceA + ((ceB - ceA) * (b - s0)) / (s1 - s0);
      quad(W(a, cwa, ya), W(a, cea, ya), W(b, ceb, yb), W(b, cwb, yb), PART.SHEET, C.sheetPale, UP, RT);
      quad(W(a, cwa, ya - 0.2), W(a, cea, ya - 0.2), W(b, ceb, yb - 0.2), W(b, cwb, yb - 0.2), PART.DARK, C.dark, DOWN, RT);
      // the fascia down each side
      quad(W(a, cea, ya - 0.45), W(b, ceb, yb - 0.45), W(b, ceb, yb + 0.03), W(a, cea, ya + 0.03), PART.PAINT, C.fascia, EAST, AL);
      quad(W(a, cwa, ya - 0.45), W(b, cwb, yb - 0.45), W(b, cwb, yb + 0.03), W(a, cwa, ya + 0.03), PART.PAINT, C.fascia, WEST, AL);
    }
    quad(W(fs, cw, ST.low.front - 0.5), W(fs, ceA, ST.low.front - 0.5), W(fs, ceA, ST.low.front), W(fs, cw, ST.low.front), PART.PAINT, C.fascia, SOUTH, RT);
    // its back edge west of the upper hall: a short wall under it, the fascia on it
    groundWall(s1, ST.westLow(s1), s1, ST.westUp, () => ST.low.back - 0.25, NORTH);
    quad(W(s1, cwB, ST.low.back - 0.45), W(s1, ST.westUp, ST.low.back - 0.45), W(s1, ST.westUp, ST.low.back + 0.03), W(s1, cwB, ST.low.back + 0.03), PART.PAINT, C.fascia, NORTH, RT);
  }

  // ---------------- the upper hall: the gable along the line, its wing to the west, the way out at its north end
  {
    const ce = (s: number) => ST.east(s), cwU = ST.westUp, wg = ST.wing;
    const eaveAt = (c: number) => upRoofAt(c) - 0.05;
    // the west wall of the upper hall, north of the wing and south of it; the wing's three walls
    const westRun = (sa: number, sb: number, c: number) => groundWall(sa, c, sb, c, () => eaveAt(c), WEST, (t) => {
      const s = sa + (sb - sa) * t;
      return (s - sa) % 4 > 1 && (s - sa) % 4 < 2.8 && sb - sa > 3 ? [[332.4, 334.0]] : null;
    });
    westRun(s1, wg.s0, cwU);
    westRun(wg.s1, s2, cwU);
    groundWall(wg.s0, cwU, wg.s0, wg.c, (t) => eaveAt(cwU + (wg.c - cwU) * t), SOUTH, undefined, 0.6);
    groundWall(wg.s1, wg.c, wg.s1, cwU, (t) => eaveAt(wg.c + (cwU - wg.c) * t), NORTH, undefined, 0.6);
    groundWall(wg.s0, wg.c, wg.s1, wg.c, () => eaveAt(wg.c), WEST, (t) => (t > 0.15 && t < 0.4) || (t > 0.6 && t < 0.85) ? [[332.0, 333.8]] : null);
    for (const [a, b] of [[wg.s0 + 0.15 * (wg.s1 - wg.s0), wg.s0 + 0.4 * (wg.s1 - wg.s0)], [wg.s0 + 0.6 * (wg.s1 - wg.s0), wg.s0 + 0.85 * (wg.s1 - wg.s0)]]) windowIn(a, wg.c, b, wg.c, 332.0, 333.8, WEST, 3);
    for (const [a, b] of [[s1 + 1, s1 + 2.8], [wg.s1 + 1, wg.s1 + 2.8], [wg.s1 + 5, wg.s1 + 6.5]]) if (b < (a < wg.s0 ? wg.s0 : s2)) windowIn(a, cwU, b, cwU, 332.4, 334.0, WEST, 2);
    // the north gable: concrete to the eaves, the gable's triangle over them; the doors out, glazed, a canopy
    const doorC: [number, number] = [-1.2, 2.6], g2 = groundAt(s2, 0.5);
    groundWall(s2, cwU, s2, ce(s2), (t) => eaveAt(cwU + (ce(s2) - cwU) * t), NORTH, (t) => {
      const c = cwU + (ce(s2) - cwU) * t;
      return c > doorC[0] && c < doorC[1] ? [[g2 - 1, g2 + 2.6]] : null;
    }, 0.4);
    kit.face([W(s2, cwU, eaveAt(cwU)), W(s2, ce(s2), eaveAt(ce(s2))), W(s2, ST.up.ridgeC, ST.up.ridge - 0.05)], PART.CONCRETE, C.concrete, NORTH, undefined, O);
    quad(W(s2 - 0.15, doorC[0], g2 - 0.1), W(s2 - 0.15, doorC[1], g2 - 0.1), W(s2 - 0.15, doorC[1], g2 + 2.6), W(s2 - 0.15, doorC[0], g2 + 2.6), PART.GLASS, C.glass, NORTH);
    for (const c of [doorC[0], (doorC[0] + doorC[1]) / 2, doorC[1]]) kit.box(W(s2 - 0.12, c, g2 + 1.25), RT, Y, AL, 0.04, 1.35, 0.04, PART.PAINT, C.frame);
    kit.box(W(s2 - 0.12, (doorC[0] + doorC[1]) / 2, g2 + 2.62), RT, Y, AL, (doorC[1] - doorC[0]) / 2 + 0.04, 0.05, 0.04, PART.PAINT, C.frame);
    kit.box(W(s2 + 0.9, (doorC[0] + doorC[1]) / 2, g2 + 3.05), RT, Y, AL, (doorC[1] - doorC[0]) / 2 + 0.6, 0.07, 0.95, PART.PAINT, C.frame);
    // the south gable over the lower roof
    const lb = ST.low.back;
    kit.face([W(s1, cwU, Math.min(eaveAt(cwU), lb)), W(s1, ce(s1), lb), W(s1, ce(s1), eaveAt(ce(s1))), W(s1, ST.up.ridgeC, ST.up.ridge - 0.05), W(s1, cwU, eaveAt(cwU))], PART.CONCRETE, C.concrete, SOUTH, undefined, O);
    // the roof: two planes of grey sheet, the west one on over the wing, 0.5 m of eave all round; fascia, soffit
    const r0 = s1 - 0.3, r1 = s2 + 0.5;
    const ridgeY = ST.up.ridge, rc = ST.up.ridgeC;
    const ceR0 = ce(r0) + 0.5, ceR1 = ce(r1) + 0.5;
    quad(W(r0, rc, ridgeY), W(r1, rc, ridgeY), W(r1, ceR1, upRoofAt(ceR1)), W(r0, ceR0, upRoofAt(ceR0)), PART.SHEET, C.sheetGrey, UP, AL.clone().negate());
    const westPlane = (a: number, b: number, c: number) => {
      quad(W(a, rc, ridgeY), W(b, rc, ridgeY), W(b, c, upRoofAt(c)), W(a, c, upRoofAt(c)), PART.SHEET, C.sheetGrey, UP, AL);
      quad(W(a, c, upRoofAt(c) - 0.3), W(b, c, upRoofAt(c) - 0.3), W(b, c, upRoofAt(c) + 0.02), W(a, c, upRoofAt(c) + 0.02), PART.PAINT, C.fascia, WEST, AL);
      quad(W(a, c, upRoofAt(c) - 0.3), W(b, c, upRoofAt(c) - 0.3), W(b, cwU, upRoofAt(cwU) - 0.3), W(a, cwU, upRoofAt(cwU) - 0.3), PART.DARK, C.dark, DOWN);
    };
    westPlane(r0, wg.s0 - 0.5, cwU - 0.5);
    westPlane(wg.s0 - 0.5, wg.s1 + 0.5, wg.c - 0.5);
    westPlane(wg.s1 + 0.5, r1, cwU - 0.5);
    quad(W(r0, ceR0, upRoofAt(ceR0) - 0.3), W(r1, ceR1, upRoofAt(ceR1) - 0.3), W(r1, ceR1, upRoofAt(ceR1) + 0.02), W(r0, ceR0, upRoofAt(ceR0) + 0.02), PART.PAINT, C.fascia, EAST, AL);
    quad(W(r0, ceR0, upRoofAt(ceR0) - 0.3), W(r1, ceR1, upRoofAt(ceR1) - 0.3), W(r1, ce(r1), upRoofAt(ceR1) - 0.3), W(r0, ce(r0), upRoofAt(ceR0) - 0.3), PART.DARK, C.dark, DOWN);
    // the gable ends' verge boards
    for (const [s, out] of [[r0, SOUTH], [r1, NORTH]] as [number, V3][]) {
      const cw = s > wg.s0 && s < wg.s1 ? wg.c - 0.5 : cwU - 0.5, cE = s === r0 ? ceR0 : ceR1;
      for (const [a, b] of [[cw, rc], [rc, cE]]) quad(W(s, a, upRoofAt(a) - 0.25), W(s, b, upRoofAt(b) - 0.25), W(s, b, upRoofAt(b) + 0.03), W(s, a, upRoofAt(a) + 0.03), PART.PAINT, C.fascia, out, RT);
    }
    // the downpipes at the east wall's corners, and one by the doors
    for (const s of [s0 + 0.3, s1 - 0.4, s2 - 0.3]) {
      const top = s < s1 ? lowRoofAt(s) - 0.3 : upRoofAt(ce(s)) - 0.3, g = groundAt(s, ce(s) + 0.12);
      kit.box(W(s, ce(s) + 0.12, (top + g) / 2), AL, Y, RT, 0.05, (top - g) / 2, 0.05, PART.PAINT, C.pipe);
    }
    // the dark inside, a lining 0.25 m in behind every window and the doors
    for (const [sa, ca, sb, cb, out, top] of [[s0 + 1, ce(s0) - 0.25, s2 - 0.3, ce(s2) - 0.25, WEST, 335.2], [s1, cwU + 0.25, s2 - 0.3, cwU + 0.25, EAST, 335.2], [wg.s0 + 0.2, wg.c + 0.25, wg.s1 - 0.2, wg.c + 0.25, EAST, eaveAt(wg.c + 0.25) - 0.35], [s2 - 0.3, cwU + 0.2, s2 - 0.3, ce(s2) - 0.2, SOUTH, 335.2]] as [number, number, number, number, V3, number][]) {
      if (HALL_OLD) quad(W(sa, ca, 330.5), W(sb, cb, 330.5), W(sb, cb, top), W(sa, ca, top), PART.DARK, C.dark, out);
      else quad(W(sa, ca, 330.5), W(sb, cb, 330.5), W(sb, cb, top), W(sa, ca, top), PART.INSIDE, C.inWall, out);
    }
  }
  // the track's buffer at its end, and the platform beside it inside (seen through the portal)
  kit.box(W(465.4, 0, railAt(465.4) + 0.45), AL, Y, RT, 0.25, 0.45, 0.9, PART.PAINT, HALL_OLD ? C.dark : C.frame);
}
