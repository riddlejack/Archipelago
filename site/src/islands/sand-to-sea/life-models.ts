// Sand to sea island: the low-poly bodies of the cape's life (life.ts): its cars (a small hatchback, a city car and a
// camper van) and a road bike (the people and the bike's rider are the Holy Cities crowd's figures: life-people.ts,
// life-rider.ts). Drawn here, no third-party model; a part number on every vertex, which the materials colour (a car's
// paint, glass, tyres, trim, lamps, plates and hubs; the bike's frame, tyres, alloy and tape) per instance. The cars'
// panels are shaded smooth across their curves and sharp at their creases; the bike's tubes, tyres and bars are round
// (smooth normals, since November 6: until then square tubes and twelve-sided wheels, which read as boxes up close).
// Their own frame: the ground at y 0, facing +z, +x to their left; metres. The bike is drawn double-sided, every
// triangle wound to face its own normal; the car is closed and wound outward.
//
// Sizes. The hatchback is the small car the island's rental fleet is mostly made of (a SEAT Ibiza or a VW Polo: 4.06
// to 4.07 m long, 1.78 m wide, 1.44 to 1.45 m high, wheels 0.62 m across on a 2.56 m wheelbase; the makers' figures)
// in about 860 triangles until November 7 (?carlook=old: flat-shaded, ten-sided wheels, a dark pad under it), 2,300
// with THE WHEELS, that evening 2,554, each model as many (THE CAR, THE MODELS), and since that night 3,474 with THE
// FITTINGS (round lamps in chrome rings, shaped mirrors, door handles; ?carlamps=old as before). The bike is a road bike's (622 mm rims under 25 mm tyres: wheels
// 0.67 m across; a 1.0 m wheelbase) in about 4,000: the tyres round in section, the rims, hubs and 24 spokes a wheel
// (the wheels turn with the road, life.ts), round tubes, drop bars with hoods, a shaped saddle.
import * as THREE from 'three/webgpu';

/** The car's parts (the `part` attribute): the paint, the glass, the tyres and what is under the car and in its
 *  wheel arches, the head lamps, the tail lamps, the shade pad, the dark plastic trim (the lower bumpers, the grilles,
 *  the strip under the windscreen), the number plates, their EU strip, the hubs. */
export const CAR = { paint: 0, glass: 1, black: 2, head: 3, tail: 4, shade: 5, trim: 6, plate: 7, euro: 8, hub: 9 } as const;
const search = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
/** The body's smoothing angles, degrees, the sides' and the tops', each part with its own faces (site-tka9);
 *  `?carsmooth=32`: all parts together at 32, as 1c3173a8 */
const CAR_SMOOTH = (search?.get('carsmooth') ?? '12,40').split(',').map(Number);
/** `?carshape=old`: the three models as the hatchback's body warped (the morning of November 7, 6776c635) */
const SHAPE_OLD = search?.get('carshape') === 'old';
/** `?carlamps=old`: the three models as before THE FITTINGS (the evening of November 7, e5f13b9c: ten-sided flat lamps,
 *  a box for a mirror, no door handles) */
const LAMPS_OLD = search?.get('carlamps') === 'old';
/** The bike's parts: the frame (and fork and crank arms), the tyres, the alloy (rims, hubs, spokes, chainring, seatpost,
 *  stem), the black of the bar tape, saddle, hoods and pedals, the shade pad. (Its rider is life-rider.ts's.) */
export const BIKE = { frame: 0, tyre: 1, alloy: 2, tape: 3, shade: 7 } as const;

/** The car's numbers (metres). */
export const CAR_SIZE = { length: 4.07, width: 1.78, height: 1.45, wheelR: 0.31, wheelbase: 2.56 } as const;

/**
 * THE MODELS (November 7, site-xzuf; the proxy's pick, which Jack approved: "real car shapes for that road"). The
 * rental fleet on the Formentor road is small hatchbacks and city cars, with the odd camper van: the hatchback (a SEAT
 * Ibiza or a VW Polo); a city car, a Fiat 500 (3.57 m long, 1.63 wide, 1.49 high, a 2.30 m wheelbase, 15-inch wheels
 * 0.58 m across; the front overhang 0.67, the rear 0.61); and a camper, a VW California (4.90 m long, 1.90 wide, 1.99
 * high, a 3.00 m wheelbase, 0.66 m wheels). `length`, `width`: the outline the shade and the checks take; `zF`: the
 * front axle's place along the car.
 *
 * Each is drawn by the same drawing (THE CAR) from its own numbers (CAR_SPEC; since the evening of November 7, his
 * note that the cars "could look a little bit better" and the proxy's: "the blue city car is a slightly shorter copy of
 * the same boxy hatchback, with no Fiat 500 shape; the moving camper van reads as a tall estate car"): the Fiat its
 * high round roof crowned front to back, a short bonnet falling in a curve to a round nose, the windscreen raked and
 * running into the roof in a curve, its tail near upright and round in plan, round headlamps under small lamps at the
 * bonnet's corners and a thin dark bar between them, a narrow glasshouse with a black B pillar; the camper a short
 * sloping bonnet under a raked grille, a steeper windscreen, a long flat high roof, flat upright sides, an upright tail
 * with tall lamps, its windows one dark band (the sliding door's in the middle, its rail under the rear one) and the
 * sliding door's shut lines. Every model has its doors' shut lines and a dark seal under each window.
 * The island draws all three in one draw (life.ts), so every model has the hatchback's triangles in the hatchback's
 * order with its parts: where the hatchback's drawing left out a triangle of no area, so does a model's
 * (Drawer.tape), and a face cut from an outline has as many corners in each. `?carshape=old`: as the morning of
 * November 7 (the hatchback's body warped into the others' proportions).
 */
export type CarModel = 'hatch' | 'city' | 'van';
export const CAR_MODELS: Record<CarModel, { length: number; width: number; height: number; wheelR: number; wheelbase: number; zF: number }> = {
  hatch: { length: 4.07, width: 1.78, height: 1.45, wheelR: 0.31, wheelbase: 2.56, zF: 1.255 },
  city: { length: 3.57, width: 1.63, height: 1.49, wheelR: 0.29, wheelbase: 2.3, zF: 1.12 },
  van: { length: 4.9, width: 1.9, height: 1.99, wheelR: 0.33, wheelbase: 3.0, zF: 1.5 },
};

type V3 = [number, number, number];
type V2 = [number, number];

/**
 * A car's numbers for the drawing (THE CAR), metres in its own frame (z forward from its middle, y up, x to its left;
 * the lines along it knots of (z, y) or (y, back)):
 *  - L, HW: half its length and width; WR the wheels' radius; zF, zR the axles; RA the arches' radius.
 *  - nose: the sections ahead of the front arch (z, how far drawn in), the nose first; tail: those behind the rear
 *    arch (the glass's foot the second, at FOOT); gaps: two doors' shut lines between the cowl and the rear arch
 *    (z of each edge).
 *  - sill .. crown: the body's lines along it (the lower edge, the rocker's top, the door's crease, the shoulder, the
 *    bonnet's edge, the bonnet's crown over its edge); xLow: x of the first three; xBonnet: the bonnet's crease;
 *    xDeck, yDeck: the tailgate's top behind the glass.
 *  - COWL, FOOT: the waist (z, y) at the windscreen's foot and at the rear glass's; RAKE, HRAKE: their lean (m along
 *    a metre up); gh: the glasshouse's sides, x at the waist and their lean in a metre up.
 *  - roof: the heights of its edge, crown and centre where the windscreen ends (front) and where the rear glass ends
 *    (rear); between them five stations of its centre line (z, y), the crown's and the edge's drop from the centre
 *    there, the crown's x; frames: the paint round the windscreen and round the rear glass (sides, top, foot).
 *  - win: the A pillar's width, the roof rail's, the strip over the waist; the cuts (z): the front window's front
 *    and back, the middle window's front and back, the rear window's front; c: the C pillar's edge at the waist (z)
 *    and its lean forward a metre up.
 *  - mirror: its back (z), its foot (y), its size; handle: the door handle's middle (z, y) and its length.
 *  - front, back: the ends' faces: drawn back from the end the higher on them (lean: (y, back)) and the further out
 *    (bow at the sides); the intake's lower corner (x) and its upper (x, y), the lamps' inner lower corner (x, y), the
 *    plate's height, the round lamps (x, y, radius, dome).
 */
type CarSpec = {
  L: number; HW: number; WR: number; zF: number; zR: number; RA: number;
  nose: [V2, V2, V2]; tail: [V2, V2, V2]; gaps: [V2, V2];
  sill: V2[]; rocker: V2[]; crease: V2[]; shoulder: V2[]; bonnet: V2[]; crown: V2[];
  xLow: V3; xBonnet: number; xDeck: number; yDeck: number;
  COWL: V2; FOOT: V2; RAKE: number; HRAKE: number; gh: V2;
  roof: { front: V3; rear: V3; mid: V2[]; drop: V2; xc: number };
  /** the windscreen's frame (its sides, its top, its foot) and the rear glass's */
  frames: [V3, V3];
  win: { a: number; rail: number; sill: V3; cuts: [number, number, number, number, number]; c: V2 };
  mirror: V3;
  handle: V3;
  /** the smoothing angles (the sides', the tops'), where not CAR_SMOOTH's */
  smooth?: V2;
  front: { lean: V2[]; bow: number; ib: number; it: V2; lb: V2; plate: number; lamp: [number, number, number, number] };
  back: { lean: V2[]; bow: number; lb: V2; plate: number };
};
const modelBase = (m: CarModel) => {
  const M = CAR_MODELS[m];
  return { L: M.length / 2, HW: M.width / 2, WR: M.wheelR, zF: M.zF, zR: M.zF - M.wheelbase };
};
const CAR_SPEC: Record<CarModel, CarSpec> = {
  /** the hatchback: its numbers as until the evening of November 7 (1c3173a8); since then its roof drawn through
   *  stations on the curve through its three heights and crowned 1 cm across, round fog lamps in the bumper's corners,
   *  the B pillar black between its frames (as an Ibiza's and a Polo's), the front doors' shut lines */
  hatch: {
    ...modelBase('hatch'), RA: 0.37,
    nose: [[2.035, 0.12], [1.91, 0.03], [1.76, 0]], tail: [[-1.8, 0], [-1.95, 0], [-2.035, 0.07]], gaps: [[0.786, 0.774], [-0.658, -0.67]],
    sill: [[2.035, 0.25], [1.91, 0.23], [1.76, 0.23], [1.625, 0.24], [-1.675, 0.24], [-1.8, 0.27], [-1.95, 0.28], [-2.035, 0.29]],
    rocker: [[2.035, 0.33], [1.91, 0.33], [1.76, 0.34], [1.625, 0.38], [-1.675, 0.38], [-1.8, 0.4], [-2.035, 0.4]],
    crease: [[2.035, 0.46], [1.76, 0.48], [1.4, 0.52], [-1.5, 0.56], [-2.035, 0.6]],
    shoulder: [[2.035, 0.6], [1.91, 0.61], [1.76, 0.63], [1.4, 0.72], [0.8, 0.78], [-1.5, 0.82], [-1.8, 0.84], [-2.035, 0.84]],
    bonnet: [[2.035, 0.74], [1.91, 0.77], [1.76, 0.8], [1.25, 0.885], [0.8, 0.955]],
    crown: [[2.035, 0.025], [1.91, 0.03], [1.76, 0.035], [1.25, 0.035], [0.885, 0.02], [0.8, 0]],
    xLow: [0.845, 0.862, 0.888], xBonnet: 0.5, xDeck: 0.45, yDeck: 1.01,
    COWL: [0.8, 0.955], FOOT: [-1.95, 1.03], RAKE: 1.85, HRAKE: 0.892, gh: [0.83, 0.382],
    roof: { front: [1.39, 1.405, 1.415], rear: [1.4, 1.415, 1.425], mid: [[-0.284, 1.4297], [-0.517, 1.4397], [-0.75, 1.445], [-1.033, 1.4452], [-1.315, 1.4385]], drop: [0.01, 0.025], xc: 0.55 }, frames: [[0.05, 0.03, 0.015], [0.075, 0.06, 0.035]],
    win: { a: 0.065, rail: 0.045, sill: [0.014, 0.014, 0.014], cuts: [0.46, -0.615, -0.632, -0.698, -0.715], c: [-1.42, 0.892] },
    mirror: [0.42, 0.97, 1], handle: [-0.47, 0.745, 0.18],
    front: { lean: [[0, 0]], bow: 0, ib: 0.5, it: [0.43, 0.53], lb: [0.4, 0.6], plate: 0.43, lamp: [0.615, 0.445, 0.05, 0.006] },
    back: { lean: [[0, 0]], bow: 0, lb: [0.5, 0.84], plate: 0.755 },
  },
  /** the Fiat 500 (2007 on): tall, short, round. Its front axle 0.67 m behind the nose (the windscreen's foot just
   *  behind the arch), the bonnet falling 0.24 m to a nose drawn back 12 cm at its top and round in plan, the
   *  windscreen 51 degrees from upright and the roof over it on a curve to 1.49 m, the rear glass 17, the glasshouse
   *  leaning in 0.42 m a metre, the round lamps 0.2 m across; its door's shut lines. Its door's crease runs under the
   *  arches' tops (as the hatchback's) and the rocker's top 6 mm inside it, so an arch lifts the two together (until the
   *  night of November 7 the crease cleared the front arch by 1.5 cm, and the thin strip under it folded into facets
   *  round the arch in a low light) */
  city: {
    ...modelBase('city'), RA: 0.335,
    nose: [[1.785, 0.14], [1.59, 0.035], [1.53, 0.012]], tail: [[-1.58, 0], [-1.66, 0], [-1.785, 0.16]], gaps: [[0.766, 0.754], [-0.423, -0.435]],
    sill: [[1.785, 0.22], [1.59, 0.2], [1.53, 0.2], [1.455, 0.21], [-1.515, 0.21], [-1.58, 0.23], [-1.66, 0.24], [-1.785, 0.27]],
    rocker: [[1.785, 0.27], [1.59, 0.27], [1.53, 0.29], [1.455, 0.32], [-1.515, 0.32], [-1.66, 0.33], [-1.785, 0.34]],
    crease: [[1.785, 0.46], [1.53, 0.5], [1.12, 0.52], [-1.18, 0.53], [-1.785, 0.52]],
    shoulder: [[1.785, 0.59], [1.59, 0.645], [1.53, 0.665], [1.12, 0.72], [0.78, 0.745], [-1.18, 0.77], [-1.66, 0.77], [-1.785, 0.72]],
    bonnet: [[1.785, 0.7], [1.59, 0.775], [1.53, 0.8], [1.455, 0.825], [1.12, 0.89], [0.785, 0.938], [0.78, 0.94]],
    crown: [[1.785, 0.03], [1.59, 0.035], [1.12, 0.035], [0.785, 0.004], [0.78, 0]],
    xLow: [0.735, 0.77, 0.776], xBonnet: 0.7, xDeck: 0.6, yDeck: 0.985,
    COWL: [0.78, 0.94], FOOT: [-1.66, 1.0], RAKE: 1.25, HRAKE: 0.3, gh: [0.765, 0.42],
    roof: { front: [1.245, 1.28, 1.295], rear: [1.245, 1.282, 1.3], mid: [[0.2, 1.39], [-0.04, 1.455], [-0.48, 1.488], [-0.98, 1.476], [-1.33, 1.425]], drop: [0.035, 0.07], xc: 0.42 },
    frames: [[0.06, 0.035, 0.015], [0.15, 0.05, 0.05]],
    win: { a: 0.06, rail: 0.035, sill: [0.012, 0.012, 0.012], cuts: [0.62, -0.42, -0.435, -0.55, -0.565], c: [-1.08, 0.55] },
    mirror: [0.48, 0.955, 0.95], handle: [-0.29, 0.7, 0.15], smooth: [22, 45],
    front: { lean: [[0.2, 0.04], [0.27, 0.015], [0.35, 0], [0.5, 0], [0.58, 0.022], [0.65, 0.06], [0.7, 0.095], [0.73, 0.12]], bow: 0.1, ib: 0.36, it: [0.27, 0.41], lb: [0.58, 0.71], plate: 0.33, lamp: [0.47, 0.49, 0.1, 0.03] },
    back: { lean: [[0.27, 0.05], [0.34, 0.015], [0.42, 0], [0.62, 0], [0.75, 0.02], [0.88, 0.05], [0.985, 0.085]], bow: 0.1, lb: [0.56, 0.72], plate: 0.55 },
  },
  /** the VW California (T6): a short sloping nose (the grille leaning back 0.17 m), the windscreen 33 degrees from
   *  upright, a tall flat-sided box (its sides leaning in 8 cm a metre), its windows a band with the sliding door's
   *  shut lines under the pillars and its rail under the rear window */
  van: {
    ...modelBase('van'), RA: 0.4,
    nose: [[2.45, 0.1], [2.36, 0.035], [2.25, 0.008]], tail: [[-2.2, 0], [-2.36, 0], [-2.45, 0.06]], gaps: [[-0.101, -0.114], [-1.061, -1.074]],
    sill: [[2.45, 0.36], [2.36, 0.32], [2.25, 0.3], [1.9, 0.31], [-1.9, 0.32], [-2.2, 0.33], [-2.45, 0.36]],
    rocker: [[2.45, 0.43], [2.36, 0.42], [2.25, 0.42], [1.9, 0.44], [-1.9, 0.45], [-2.2, 0.46], [-2.45, 0.47]],
    crease: [[2.45, 0.62], [2.25, 0.7], [1.9, 0.76], [1.5, 0.78], [-1.9, 0.79], [-2.2, 0.74], [-2.45, 0.7]],
    shoulder: [[2.45, 0.9], [2.36, 0.95], [2.25, 0.99], [1.9, 1.04], [1.5, 1.06], [1.06, 1.08], [-2.2, 1.09], [-2.45, 0.86]],
    bonnet: [[2.45, 1.05], [2.36, 1.1], [2.25, 1.14], [1.9, 1.21], [1.5, 1.26], [1.1, 1.288], [1.06, 1.29]],
    crown: [[2.45, 0.03], [2.25, 0.035], [1.5, 0.03], [1.1, 0.005], [1.06, 0]],
    xLow: [0.905, 0.92, 0.94], xBonnet: 0.55, xDeck: 0.72, yDeck: 1.23,
    COWL: [1.06, 1.29], FOOT: [-2.36, 1.25], RAKE: 0.66, HRAKE: 0.1, gh: [0.915, 0.08],
    roof: { front: [1.81, 1.85, 1.87], rear: [1.86, 1.91, 1.93], mid: [[0.56, 1.94], [0.36, 1.972], [-0.6, 1.985], [-1.6, 1.985], [-2.12, 1.97]], drop: [0.02, 0.09], xc: 0.76 }, frames: [[0.05, 0.03, 0.015], [0.07, 0.05, 0.04]],
    win: { a: 0.07, rail: 0.055, sill: [0.02, 0.02, 0.055], cuts: [0.9, -0.1, -0.115, -1.06, -1.075], c: [-2.2, 0.1] },
    mirror: [0.95, 1.31, 1.3], handle: [0.035, 1.005, 0.19], smooth: [20, 45],
    front: { lean: [[0.36, 0.02], [0.45, 0], [0.86, 0], [1.05, 0.15], [1.08, 0.17]], bow: 0.04, ib: 0.56, it: [0.5, 0.64], lb: [0.42, 0.92], plate: 0.53, lamp: [0.7, 0.53, 0.05, 0.008] },
    back: { lean: [[0.36, 0], [0.5, 0], [1.23, 0.03]], bow: 0.03, lb: [0.7, 0.86], plate: 0.64 },
  },
};

/** the hatchback's drawing's choices, which each model's drawing follows (Drawer.tape): which triangles of no area it
 *  left out, and each face cut from an outline, its corners and its triangles */
type Tape = { keep: boolean[]; tri: number[][][]; n: number[] };
let hatchTape: Tape | null = null;

/** A geometry being drawn: flat faces, each with its part and (for the jointed bodies) a joint. */
class Drawer {
  pos: number[] = [];
  nrm: number[] = [];
  part: number[] = [];
  joint: number[] = [];
  /** while set, a triangle of no area is left out (the car's loft, where an arch lifts two rows together) */
  dropFlat = false;
  /** the corners whose normals are their own piece's (THE FITTINGS: a lamp's lens, a mirror, a handle, shaded round
   *  from their own shape), which the body's smoothing leaves as drawn; `fixing` while such a piece is drawn */
  fixed = new Set<number>();
  fixing = false;
  /** a car's: the hatchback's choices, being kept (it) or followed (a model, `replay`), so that every model has the
   *  hatchback's triangles (THE MODELS) */
  tape: Tape | null = null;
  replay = false;
  private ki = 0;
  private ti = 0;
  /** inside a face cut from an outline: its triangles all drawn (each model triangulates its own, as many) */
  private whole = 0;
  /** the triangles drawn so far */
  get count() { return this.pos.length / 9; }
  /** whether to draw a triangle, `flat` if it has no area */
  private keep(flat: boolean, always = false) {
    const k = !((this.dropFlat || always) && flat);
    if (!this.tape) return k;
    if (this.whole) return true;
    if (this.replay) return this.tape.keep[this.ki++];
    this.tape.keep.push(k);
    return k;
  }
  /** a convex planar polygon, wound counter-clockwise seen from outside */
  poly(pts: V3[], part: number, joint: [number, number, number, number] = [0, 0, 0, 0], plane?: V3) {
    for (let i = 1; i < pts.length - 1; i++) {
      // (each triangle its own normal: a polygon need not be flat)
      const a = pts[0], b = pts[i], c = pts[i + 1];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const m = Math.hypot(n[0], n[1], n[2]);
      if (!this.keep(m < 1e-8)) continue;
      // (a sliver on a flat face, its corners in a line, takes the face's normal; a model's triangle of no area where
      // the hatchback's has one is drawn facing up, and seen nowhere)
      const nn = this.tape && plane && m < 1e-6 * Math.hypot(...u) * Math.hypot(...v) ? plane : m > 0 ? [n[0] / m, n[1] / m, n[2] / m] : this.tape ? [0, 1, 0] : n;
      for (const p of [a, b, c]) {
        if (this.fixing) this.fixed.add(this.pos.length / 3);
        this.pos.push(...p);
        this.nrm.push(...nn);
        this.part.push(part);
        this.joint.push(...joint);
      }
    }
  }
  /** a box between two corners (x, y, z), every face outward */
  box(lo: V3, hi: V3, part: number, joint?: [number, number, number, number]) {
    const [x0, y0, z0] = lo, [x1, y1, z1] = hi;
    this.poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], part, joint); // +z
    this.poly([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], part, joint); // -z
    this.poly([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], part, joint); // +x
    this.poly([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], part, joint); // -x
    this.poly([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], part, joint); // +y
    this.poly([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], part, joint); // -y
  }
  /** a flat pad on the ground (its shade), facing up */
  pad(hx: number, hz: number, y: number, part: number) {
    this.poly([[-hx, y, hz], [hx, y, hz], [hx, y, -hz], [-hx, y, -hz]], part);
  }
  /** a convex polygon turned to face `out` (its winding taken from its normal, Newell's sum) */
  face(pts: V3[], part: number, out: V3, plane?: V3) {
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    this.poly(nx * out[0] + ny * out[1] + nz * out[2] < 0 ? pts.slice().reverse() : pts, part, undefined, plane);
  }
  /** a flat face laid out in two dimensions (`at` places a point of it): an outline with holes cut in it, triangulated
   *  by three's ShapeUtils (the outline need not be convex), each triangle turned to face `out`. A car model's face
   *  takes its own triangles where it has as many as the hatchback's (it has, unless three's triangulation leaves out
   *  a corner on a straight edge), else the hatchback's. */
  planar(at: (p: V2) => V3, out: V3, outline: V2[], holes: V2[][], part: number) {
    const v2 = (p: V2) => new THREE.Vector2(p[0], p[1]);
    const all = [...outline, ...holes.flat()].map(at);
    let tris = THREE.ShapeUtils.triangulateShape(outline.map(v2), holes.map((h) => h.map(v2)));
    if (this.tape && !this.replay) {
      this.tape.tri.push(tris);
      this.tape.n.push(all.length);
    } else if (this.tape) {
      const i = this.ti++;
      if (this.tape.n[i] !== all.length) throw new Error('cape life: a car model has a face with other corners than the hatchback\'s');
      if (tris.length !== this.tape.tri[i].length) tris = this.tape.tri[i];
    }
    // (each triangle's plane: the face's own where it is laid out, for a sliver whose corners are in a line)
    const plane = (p: V2): V3 => {
      const e = 1e-3, a = at([p[0] - e, p[1]]), b = at([p[0] + e, p[1]]), c = at([p[0], p[1] - e]), d = at([p[0], p[1] + e]);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
      const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const m = Math.hypot(...n) * Math.sign(n[0] * out[0] + n[1] * out[1] + n[2] * out[2]);
      return [n[0] / m, n[1] / m, n[2] / m];
    };
    const flat = [...outline, ...holes.flat()];
    this.whole++;
    for (const [i, j, k] of tris) this.face([all[i], all[j], all[k]], part, out, plane([(flat[i][0] + flat[j][0] + flat[k][0]) / 3, (flat[i][1] + flat[j][1] + flat[k][1]) / 3]));
    this.whole--;
  }
  /** every triangle drawn since triangle `from` drawn again on the other side (x to -x), its winding turned */
  mirror(from: number) {
    // (each corner's normal mirrored with it, so a round surface stays round: a flat face's is the same as before)
    const to = this.count;
    for (let t = from; t < to; t++)
      for (const k of [0, 2, 1]) {
        const i = t * 9 + k * 3;
        if (this.fixed.has(t * 3 + k)) this.fixed.add(this.pos.length / 3);
        this.pos.push(-this.pos[i], this.pos[i + 1], this.pos[i + 2]);
        this.nrm.push(-this.nrm[i], this.nrm[i + 1], this.nrm[i + 2]);
        this.part.push(this.part[t * 3]);
        this.joint.push(...this.joint.slice(t * 12 + k * 4, t * 12 + k * 4 + 4));
      }
  }
  /** a surface of revolution about the axis along x through (y, z) = (cy, cz): a profile of (radius, x) points
   *  turned `n` ways, each corner's normal from the profile's own slope (round across and round about) */
  revolve(cy: number, cz: number, profile: V2[], n: number, part: number) {
    const ring = (r: number, x: number, nr: number, nx: number, a: number): [V3, V3] =>
      [[x, cy + r * Math.sin(a), cz + r * Math.cos(a)], [nx, nr * Math.sin(a), nr * Math.cos(a)]];
    // a profile point's normal: perpendicular to its neighbours' chord, outward from the axis or along +x
    const norms = profile.map((p, i) => {
      const a = profile[Math.max(0, i - 1)], b = profile[Math.min(profile.length - 1, i + 1)];
      const dr = b[0] - a[0], dx = b[1] - a[1], m = Math.hypot(dr, dx) || 1;
      // (the profile runs so that its left is outward: radius up and x out)
      return [dx / m, -dr / m] as V2;
    });
    for (let i = 0; i + 1 < profile.length; i++)
      for (let k = 0; k < n; k++) {
        const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
        const [p00, n00] = ring(profile[i][0], profile[i][1], norms[i][0], norms[i][1], a0);
        const [p01, n01] = ring(profile[i][0], profile[i][1], norms[i][0], norms[i][1], a1);
        const [p10, n10] = ring(profile[i + 1][0], profile[i + 1][1], norms[i + 1][0], norms[i + 1][1], a0);
        const [p11, n11] = ring(profile[i + 1][0], profile[i + 1][1], norms[i + 1][0], norms[i + 1][1], a1);
        this.corners([p00, n00], [p10, n10], [p11, n11], part);
        this.corners([p00, n00], [p11, n11], [p01, n01], part);
      }
  }
  /** one triangle with its corners' own normals, wound to face them */
  corners(a: [V3, V3], b: [V3, V3], c: [V3, V3], part: number) {
    const u = [b[0][0] - a[0][0], b[0][1] - a[0][1], b[0][2] - a[0][2]], v = [c[0][0] - a[0][0], c[0][1] - a[0][1], c[0][2] - a[0][2]];
    const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const nn = [a[1][0] + b[1][0] + c[1][0], a[1][1] + b[1][1] + c[1][1], a[1][2] + b[1][2] + c[1][2]];
    if (!this.keep(Math.hypot(f[0], f[1], f[2]) < 1e-10, true)) return;
    for (const [p, n] of f[0] * nn[0] + f[1] * nn[1] + f[2] * nn[2] < 0 ? [a, c, b] : [a, b, c]) {
      if (this.fixing) this.fixed.add(this.pos.length / 3);
      this.pos.push(...p); this.nrm.push(...n); this.part.push(part); this.joint.push(0, 0, 0, 0);
    }
  }
  /** a surface through rings of points (every row a closed ring of as many points; a row of one point repeated closes
   *  it), shaded round over it: each corner's normal the mean of the surface's faces round it (area-weighted), turned
   *  to the side `out` points to (a direction, or one from a point of it), and left so by the body's smoothing */
  rings(rows: V3[][], part: number, out: V3 | ((p: V3) => V3)) {
    const R = rows.length, C = rows[0].length;
    const nr = rows.map((r) => r.map((): V3 => [0, 0, 0]));
    for (let i = 0; i + 1 < R; i++)
      for (let j = 0; j < C; j++) {
        const j1 = (j + 1) % C, a = rows[i][j], b = rows[i + 1][j1], c = rows[i][j1], e = rows[i + 1][j];
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - e[0], c[1] - e[1], c[2] - e[2]];
        const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        for (const [ii, jj] of [[i, j], [i, j1], [i + 1, j], [i + 1, j1]]) for (let k = 0; k < 3; k++) nr[ii][jj][k] += f[k];
      }
    // (a row of one point: one normal, the mean of all round it)
    rows.forEach((r, i) => {
      if (r.some((p) => Math.hypot(p[0] - r[0][0], p[1] - r[0][1], p[2] - r[0][2]) > 1e-9)) return;
      const m: V3 = [0, 0, 0];
      for (const n of nr[i]) for (let k = 0; k < 3; k++) m[k] += n[k];
      nr[i] = nr[i].map((): V3 => [m[0], m[1], m[2]]);
    });
    let side = 0;
    rows.forEach((r, i) => r.forEach((p, j) => { const o = typeof out === 'function' ? out(p) : out, n = nr[i][j]; side += n[0] * o[0] + n[1] * o[1] + n[2] * o[2]; }));
    const sg = side < 0 ? -1 : 1;
    const N = nr.map((r) => r.map((n): V3 => { const m = sg * (Math.hypot(...n) || 1); return [n[0] / m, n[1] / m, n[2] / m]; }));
    this.fixing = true;
    for (let i = 0; i + 1 < R; i++)
      for (let j = 0; j < C; j++) {
        const j1 = (j + 1) % C;
        this.corners([rows[i][j], N[i][j]], [rows[i + 1][j], N[i + 1][j]], [rows[i + 1][j1], N[i + 1][j1]], part);
        this.corners([rows[i][j], N[i][j]], [rows[i + 1][j1], N[i + 1][j1]], [rows[i][j1], N[i][j1]], part);
      }
    this.fixing = false;
  }
  /** the faces of these parts shaded smooth where they meet at less than `deg` degrees (a corner's normal the mean
   *  of the faces round it within that angle of its own face's, weighted by their areas): the body's creases stay
   *  sharp, its panels read as one curved sheet */
  smooth(parts: number[], deg: number, ownPart = false, degTop = deg) {
    const keep = new Set(parts), cos = Math.cos((deg * Math.PI) / 180), cosTop = Math.cos((degTop * Math.PI) / 180), n = this.pos.length / 3;
    const face = new Float64Array(n * 3);
    for (let t = 0; t < n / 3; t++) {
      const i = t * 9, P = this.pos;
      const u = [P[i + 3] - P[i], P[i + 4] - P[i + 1], P[i + 5] - P[i + 2]], v = [P[i + 6] - P[i], P[i + 7] - P[i + 1], P[i + 8] - P[i + 2]];
      const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      for (let k = 0; k < 3; k++) face.set(f, (t * 3 + k) * 3);
    }
    const groups = new Map<string, number[]>();
    for (let c = 0; c < n; c++) {
      if (!keep.has(this.part[c]) || this.fixed.has(c)) continue;
      // (ownPart: a corner takes only its own part's faces, so the paint is not bent by the glass beside it)
      const key = `${Math.round(this.pos[c * 3] * 2000)},${Math.round(this.pos[c * 3 + 1] * 2000)},${Math.round(this.pos[c * 3 + 2] * 2000)}${ownPart ? `/${this.part[c]}` : ''}`;
      const g = groups.get(key);
      if (g) g.push(c); else groups.set(key, [c]);
    }
    const out = this.nrm.slice();
    for (const g of groups.values()) for (const c of g) {
      const fc = [face[c * 3], face[c * 3 + 1], face[c * 3 + 2]], mc = Math.hypot(fc[0], fc[1], fc[2]) || (this.tape ? 0 : 1);
      // (a car model's sliver keeps the normal it was drawn with)
      if (mc < 1e-9 && this.tape) continue;
      let x = 0, y = 0, z = 0;
      for (const o of g) {
        const fo = [face[o * 3], face[o * 3 + 1], face[o * 3 + 2]], mo = Math.hypot(fo[0], fo[1], fo[2]) || 1;
        // (a face that looks up, more than about 27 degrees, takes `degTop`)
        if ((fc[0] * fo[0] + fc[1] * fo[1] + fc[2] * fo[2]) / (mc * mo) < (fc[1] / mc > 0.45 ? cosTop : cos)) continue;
        x += fo[0]; y += fo[1]; z += fo[2];
      }
      const m = Math.hypot(x, y, z);
      if (m > 0) { out[c * 3] = x / m; out[c * 3 + 1] = y / m; out[c * 3 + 2] = z / m; }
    }
    this.nrm = out;
  }
  geometry(jointed: boolean) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('part', new THREE.Float32BufferAttribute(this.part, 1));
    if (jointed) g.setAttribute('joint', new THREE.Float32BufferAttribute(this.joint, 4));
    g.computeBoundingSphere();
    return g;
  }
}

/** a polygon (two dimensions) cut to the side of the line through `o` that `n` points to (Sutherland and Hodgman) */
function clipHalf(poly: V2[], o: V2, n: V2): V2[] {
  const side = (p: V2) => (p[0] - o[0]) * n[0] + (p[1] - o[1]) * n[1];
  const out: V2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], sa = side(a), sb = side(b);
    if (sa >= 0) out.push(a);
    if (sa >= 0 !== sb >= 0) {
      const t = sa / (sa - sb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

/** a convex polygon drawn in from each of its edges by that edge's distance (Infinity: not from that edge) */
function inset(poly: V2[], by: number[]): V2[] {
  let area = 0;
  poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length]; area += a[0] * b[1] - b[0] * a[1]; });
  let out = poly;
  poly.forEach((a, i) => {
    if (!Number.isFinite(by[i])) return;
    const b = poly[(i + 1) % poly.length], ex = b[0] - a[0], ey = b[1] - a[1], m = Math.hypot(ex, ey);
    const n: V2 = area > 0 ? [-ey / m, ex / m] : [ey / m, -ex / m];
    out = clipHalf(out, [a[0] + n[0] * by[i], a[1] + n[1] * by[i]], n);
  });
  return out;
}

/** a number that goes straight between points (z, value) and stays level past the first and the last */
function along(knots: V2[]) {
  const k = knots.slice().sort((a, b) => a[0] - b[0]);
  return (z: number) => {
    if (z <= k[0][0]) return k[0][1];
    for (let i = 1; i < k.length; i++) if (z <= k[i][0]) return k[i - 1][1] + ((z - k[i - 1][0]) / (k[i][0] - k[i - 1][0])) * (k[i][1] - k[i - 1][1]);
    return k[k.length - 1][1];
  };
}

/** a smooth curve through points (z, y), z each different: a cubic between each two (Hermite, each point's slope its
 *  neighbours' chord's); its height and its slope at z */
function smoothThrough(pts: V2[]) {
  const p = pts.slice().sort((a, b) => a[0] - b[0]), n = p.length;
  const m = p.map((_, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); });
  const at = (z: number) => {
    let i = 0;
    while (i < n - 2 && z > p[i + 1][0]) i++;
    const h = p[i + 1][0] - p[i][0];
    return { i, h, t: Math.min(1, Math.max(0, (z - p[i][0]) / h)) };
  };
  return {
    y(z: number) {
      const { i, h, t } = at(z), t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * p[i + 1][1] + (t3 - t2) * h * m[i + 1];
    },
    dy(z: number) {
      const { i, h, t } = at(z), t2 = t * t;
      return ((6 * t2 - 6 * t) * p[i][1] + (3 * t2 - 4 * t + 1) * h * m[i] + (6 * t - 6 * t2) * p[i + 1][1] + (3 * t2 - 2 * t) * h * m[i + 1]) / h;
    },
  };
}

/** An EU number plate (520 by 110 mm) centred across the car at height `y`, in an end's own plane (x, y): the hole it
 *  is cut from, its white and its blue strip, a surround, the strip at the left as one faces it (`strip` +1: the car's left, as at
 *  the tail; -1: its right, as at the nose). */
function euPlate(y: number, strip: 1 | -1) {
  const a = -0.26 * strip, b = 0.26 * strip, s = 0.215 * strip, lo = y - 0.055, hi = y + 0.055;
  return {
    hole: [[a, lo], [a, hi], [s, hi], [b, hi], [b, lo], [s, lo]] as V2[],
    white: [[a, lo], [a, hi], [s, hi], [s, lo]] as V2[],
    euro: [[s, lo], [s, hi], [b, hi], [b, lo]] as V2[],
    /** a dark surround 1.5 cm wide (the plate's holder) */
    frame: [[-0.275, lo - 0.015], [0.275, lo - 0.015], [0.275, hi + 0.015], [-0.275, hi + 0.015]] as V2[],
  };
}

/**
 * THE CAR: a car of the rental fleet (THE MODELS) drawn as a low-poly car is modelled, from its numbers (CarSpec): the
 * body under the waist a loft of cross-sections, the glasshouse over it flat faces, and what sits on a face (a window,
 * a lamp, a plate, a grille) cut into that face as a piece of it, so nothing lies over another face to fight it for the
 * depth or to float off it. The hatchback's numbers are given here as examples.
 *  - THE BODY. Cross-sections from the nose to the tail, six points a side: the lower edge (the bumpers' foot, the
 *    sills), the rocker's top, a crease along the doors (the door under it leaning in 2.6 cm to the rocker), the
 *    shoulder (0.89 m out, the widest line: 0.6 m up at the nose, rising to 0.84 at the tail), the waist (the wings' top
 *    edge beside the bonnet, then the windows' sill, rising 7.5 cm from the windscreen's foot to the hatch's) and the
 *    bonnet's crease 0.5 m out. Across them the bonnet (crowned 3.5 cm over its edges, flat at the windscreen) and the
 *    floor. The last sections at the nose are drawn in by 3 and 12 cm and at the tail by 7 (its corners rounded in
 *    plan), and each end closes on a face, drawn back the higher on it and the further out as the model's is (the
 *    Fiat's round nose). The wheel arches are the sections over each axle lifted to a circle of 0.37 m (six steps of
 *    30 degrees; a tyre's top 4 cm under it). Two pairs of sections 1.2 cm apart between the cowl and the rear arch
 *    are doors' shut lines (the strip between them dark from the rocker to the waist).
 *  - THE GLASSHOUSE. Each side one plane leaning in 0.38 m a metre (0.83 m out at the waist, 0.66 at the roof's edge),
 *    the windscreen (62 degrees from upright) and the hatch's glass (42) each one plane across; the roof seven stations
 *    from the windscreen's top to the hatch glass's (the Fiat's curving down into each), each its edge on the side's
 *    plane, a crown 0.55 m out (a 10 cm bevel over the edge) and its centre. The windows are cut from the sides under
 *    the roof's rail (4.5 cm, under a smooth line through the stations' edges): the front window behind the A pillar
 *    (6.5 cm along the windscreen's edge), the middle one (the hatchback's and the Fiat's black B pillar, the van's
 *    sliding door's window), the rear one to the C pillar's slanted edge, each over a dark seal (1.2 cm deep; the van's
 *    rear one 5.3 cm, the sliding door's rail); the glass of the windscreen and of the hatch inside a frame of paint
 *    (the pillars seen from the ends).
 *  - THE ENDS. At the nose the headlamps in the upper corners and round onto the shoulders for 0.27 m, a grille between
 *    them under the bonnet's edge, round lamps in the bumper's corners (the hatchback's and the van's fog lamps, the
 *    Fiat's headlamps), a wide intake in the bumper with the number plate on it and a dark lip under it. At the tail
 *    the tail lamps the same way round the corners, the plate on the tailgate between them in a dark surround, and a
 *    dark strip along the bumper's foot. The plates are the EU's (euPlate).
 *  - The door mirrors (their glass facing back), and the wheels: a tyre round in section (THE WHEELS), each with a
 *    silver alloy 0.41 m across (a 16-inch rim) in the face of its sidewall, at the model's size.
 *  - THE FITTINGS (the night of November 7; the proxy at a parked 500: "the round headlamp is a flat grey octagon with
 *    no glass or chrome ring, the mirror is a plain box, no door handles"): the round lamps twenty-sided, each a domed
 *    lens (the lamps' part) in a chrome ring (the hubs'), the door mirror a housing round in section with a domed front
 *    on a dark stalk, its glass set into it, and a door handle on each door (a pad of paint over a dark pocket). Their
 *    normals are their own (Drawer.rings), not the body's smoothing. 920 triangles a car; `?carlamps=old` without them.
 * The dark parts: the lower bumpers, the grille and intake are plastic trim; the tyres, the floor and the wheel wells
 * (the arches' faces, the tunnel over each wheel) are black.
 */
function drawCar(K: CarSpec, d: Drawer) {
  d.dropFlat = true;
  const { L, HW, WR, zF, zR, RA, COWL, FOOT, RAKE, HRAKE } = K;
  const sill = along(K.sill), rocker = along(K.rocker), crease = along(K.crease), shoulder = along(K.shoulder), bonnet = along(K.bonnet), crown = along(K.crown);
  const xGH = (y: number) => K.gh[0] - K.gh[1] * (y - COWL[1]);
  const waist = (z: number) => COWL[1] + ((COWL[0] - z) / (COWL[0] - FOOT[0])) * (FOOT[1] - COWL[1]);
  const zScreen = (y: number) => COWL[0] - (y - COWL[1]) * RAKE;
  const zHatch = (y: number) => FOOT[0] + (y - FOOT[1]) * HRAKE;
  // the ends' faces: z at a point (x, y) of them
  const leanF = along(K.front.lean), leanB = along(K.back.lean);
  const zEnd = (end: number, x: number, y: number) =>
    end > 0 ? L - leanF(y) - K.front.bow * (x / HW) ** 2 : -L + leanB(y) + K.back.bow * (x / HW) ** 2;

  // -- the sections, nose to tail: where each stands, how far an arch lifts its lower edge, how far it is drawn in;
  // `end` the nose's and the tail's (their points on the ends' faces), `dup` an arch's that stands where the one
  // before it does
  type Section = { z: number; lift: number; inset: number; end?: number; dup?: boolean };
  const arch = (zc: number): Section[] => [
    { z: zc + RA, lift: 0, inset: 0 },
    ...Array.from({ length: 7 }, (_, k) => ({ z: zc + RA * Math.cos((k * Math.PI) / 6), lift: WR + RA * Math.sin((k * Math.PI) / 6), inset: 0, dup: k === 0 || k === 6 })),
    { z: zc - RA, lift: 0, inset: 0 },
  ];
  const S: Section[] = [
    { z: L, lift: 0, inset: K.nose[0][1], end: 1 }, { z: K.nose[1][0], lift: 0, inset: K.nose[1][1] }, { z: K.nose[2][0], lift: 0, inset: K.nose[2][1] },
    ...arch(zF), { z: COWL[0], lift: 0, inset: 0 },
    ...K.gaps.flatMap(([a, b]): Section[] => [{ z: a, lift: 0, inset: 0 }, { z: b, lift: 0, inset: 0 }]),
    ...arch(zR),
    { z: K.tail[0][0], lift: 0, inset: K.tail[0][1] }, { z: FOOT[0], lift: 0, inset: K.tail[1][1] }, { z: -L, lift: 0, inset: K.tail[2][1], end: -1 },
  ];
  const iCowl = 12, iFoot = S.length - 2;
  if (S.some((s, i) => i > 0 && s.z > S[i - 1].z + 1e-9)) throw new Error('cape life: a car model\'s sections are out of order');
  /** a section's left half: the lower edge, the rocker's top, the door's crease, the shoulder, the waist, the bonnet's
   *  crease */
  const section = ({ z, lift, inset: dx, end }: Section, i: number): V3[] => {
    const fore = i < iCowl, aft = i > iFoot;
    const y3 = fore ? bonnet(z) : aft ? K.yDeck : waist(z);
    const y4 = fore ? y3 + crown(z) : y3;
    const x3 = fore ? K.gh[0] : xGH(aft ? FOOT[1] : y3);
    const pts: V3[] = [
      [K.xLow[0] - dx, Math.max(sill(z), lift), z], [K.xLow[1] - dx, Math.max(rocker(z), lift), z], [K.xLow[2] - dx, Math.max(crease(z), lift), z],
      [HW - dx, shoulder(z), z], [x3 - dx, y3, z], [(i <= iCowl ? K.xBonnet : K.xDeck) - dx, y4, z],
    ];
    if (end) for (const p of pts) p[2] = zEnd(end, p[0], p[1]);
    return pts;
  };
  const rings = S.map(section);
  const span = (i: number) => ({
    arch: S[i].lift > 0 || S[i + 1].lift > 0,
    /** under the glasshouse (the bonnet's crease and the deck are not drawn) */
    covered: i >= iCowl && i < iFoot,
    /** ahead of the front arch or behind the rear one */
    over: i < 3 || i >= iFoot - 2,
    /** a door's shut line */
    gap: i === iCowl + 1 || i === iCowl + 3,
  });

  // ---- the left side (drawn again mirrored for the right)
  const left = d.count;
  // the body's sides: the rocker, the door under its crease and over it, the shoulder, the bonnet's edge
  for (let i = 0; i + 1 < S.length; i++) {
    const a = rings[i], b = rings[i + 1], s = span(i);
    const parts = [s.arch ? CAR.black : s.over ? CAR.trim : CAR.paint, s.gap ? CAR.trim : CAR.paint, s.gap ? CAR.trim : CAR.paint, i < 2 ? CAR.head : i >= iFoot - 1 ? CAR.tail : s.gap ? CAR.trim : CAR.paint, CAR.paint];
    for (let k = 0; k < 5; k++) if (!(k === 4 && s.covered)) d.poly([a[k], b[k], b[k + 1], a[k + 1]], parts[k]);
  }
  // the roof's stations: where the windscreen ends, five along the roof, where the rear glass ends; each its edge (on
  // the side's plane), its crown and its centre (the two ends' on the glass's planes, the others' edge and crown as far
  // ahead of their centre as the ends' are, in their proportion)
  const R = K.roof;
  const onScreen = (x: number, y: number): V3 => [x, y, zScreen(y)], onRear = (x: number, y: number): V3 => [x, y, zHatch(y)];
  const st0 = { e: onScreen(xGH(R.front[0]), R.front[0]), c: onScreen(R.xc, R.front[1]), m: onScreen(0, R.front[2]) };
  const st6 = { e: onRear(xGH(R.rear[0]), R.rear[0]), c: onRear(R.xc, R.rear[1]), m: onRear(0, R.rear[2]) };
  const st = [st0, ...R.mid.map(([z, y], j) => {
    const t = (j + 1) / (R.mid.length + 1), ye = y - R.drop[1], yc = y - R.drop[0];
    const oe = (st0.e[2] - st0.m[2]) * (1 - t) + (st6.e[2] - st6.m[2]) * t, oc = (st0.c[2] - st0.m[2]) * (1 - t) + (st6.c[2] - st6.m[2]) * t;
    return { e: [xGH(ye), ye, z + oe] as V3, c: [R.xc, yc, z + oc] as V3, m: [0, y, z] as V3 };
  }), st6];
  // the glasshouse's side: its outline (z, y) through every section's waist (no edge of the body's ends inside one of
  // its; each a hair under the waist's line, so none lies on a straight edge for the triangulation to leave out), the
  // windows cut from it
  const hull: V2[] = [COWL, ...st.map((s): V2 => [s.e[2], s.e[1]]), FOOT];
  const waistAt: V2[] = S.filter((s, i) => i > iCowl && i < iFoot && !s.dup).map((s): V2 => [s.z, waist(s.z) - 2e-5]).reverse();
  // the windows: under the rail (under a smooth line through the stations' edges), over the waist, between the cuts;
  // the front one behind the A pillar, the rear one ahead of the C pillar
  const roofLine = smoothThrough(hull.slice(1, -1));
  const rail = (z: number) => roofLine.y(z) - K.win.rail * Math.hypot(1, roofLine.dy(z));
  const aDz = COWL[0] - st0.e[2], aDy = st0.e[1] - COWL[1];
  const yA = (z: number) => COWL[1] + ((COWL[0] - z) * aDy) / aDz - (K.win.a * Math.hypot(aDz, aDy)) / aDz;
  const [c0, c1] = K.win.c, w0 = waist(c0);
  const yC = (z: number) => w0 + (z - c0) / c1;
  // (each window's foot a dark seal over the waist: the van's rear one the sliding door's rail)
  const seal = (z: number) => waist(z) + 0.002, low = (z: number, w: number) => waist(z) + K.win.sill[w];
  /** where f (rising toward one end of [a, b], falling toward the other) is nought */
  const root = (f: (z: number) => number, a: number, b: number) => {
    let fa = f(a);
    for (let k = 0; k < 50; k++) {
      const m = (a + b) / 2, fm = f(m);
      if (fm > 0 === fa > 0) { a = m; fa = fm; } else b = m;
    }
    return (a + b) / 2;
  };
  const [f0, f1, m0, m1, r0] = K.win.cuts;
  const zA = root((z) => yA(z) - rail(z), f1, f0), zC = root((z) => yC(z) - rail(z), c0, r0);
  const zCw = root((z) => yC(z) - low(z, 2), c0 - 1, r0), zCs = root((z) => yC(z) - seal(z), c0 - 1, r0);
  const under = (za: number, zb: number, n: number) => Array.from({ length: n }, (_, j): V2 => { const z = za + ((zb - za) * (j + 1)) / (n + 1); return [z, rail(z)]; });
  const frontWin: V2[] = [[f0, low(f0, 0)], [f0, yA(f0)], [zA, rail(zA)], ...under(zA, f1, 3), [f1, rail(f1)], [f1, low(f1, 0)]];
  const midWin: V2[] = [[m0, low(m0, 1)], [m0, rail(m0)], ...under(m0, m1, 2), [m1, rail(m1)], [m1, low(m1, 1)]];
  const rearWin: V2[] = [[r0, low(r0, 2)], [r0, rail(r0)], ...under(r0, zC, 2), [zC, rail(zC)], [zCw, low(zCw, 2)]];
  const wins = [frontWin, midWin, rearWin], ends = [[f0, f1], [m0, m1], [r0, zCs]];
  const holes = wins.map((w, i): V2[] => [[ends[i][0], seal(ends[i][0])], ...w.slice(1, -1), [ends[i][1], seal(ends[i][1])]]);
  const side = (p: V2): V3 => [xGH(p[1]), p[1], p[0]];
  d.planar(side, [1, 0, 0], [...hull, ...waistAt], holes, CAR.paint);
  wins.forEach((w, i) => {
    d.planar(side, [1, 0, 0], w, [], CAR.glass);
    d.planar(side, [1, 0, 0], [holes[i][0], w[0], w[w.length - 1], holes[i][holes[i].length - 1]], [], CAR.trim);
  });
  // the roof: its edge's bevel up to the crown, the crown to the centre
  for (let i = 0; i + 1 < st.length; i++) {
    d.face([st[i].e, st[i + 1].e, st[i + 1].c, st[i].c], CAR.paint, [0.3, 1, 0]);
    d.face([st[i].c, st[i + 1].c, st[i + 1].m, st[i].m], CAR.paint, [0, 1, 0]);
  }
  // the door mirror, on the door at the window's front corner, its glass facing back: until THE FITTINGS (and under
  // ?carlamps=old) a box tapering forward
  if (LAMPS_OLD) {
    const [zb, y0, s] = K.mirror, xi = xGH(y0 + 0.12 * s) - 0.02, zf = zb + 0.14 * s;
    const back: V3[] = [[xi, y0, zb], [xi + 0.232 * s, y0 + 0.01 * s, zb], [xi + 0.232 * s, y0 + 0.115 * s, zb], [xi, y0 + 0.12 * s, zb]];
    const fore: V3[] = [[xi, y0 + 0.01 * s, zf], [xi + 0.162 * s, y0 + 0.02 * s, zf], [xi + 0.162 * s, y0 + 0.095 * s, zf], [xi, y0 + 0.1 * s, zf]];
    const c = [...back, ...fore].reduce((m, p) => [m[0] + p[0] / 8, m[1] + p[1] / 8, m[2] + p[2] / 8], [0, 0, 0]);
    d.face(back, CAR.glass, [0, 0, -1]);
    d.face(fore, CAR.paint, [0, 0, 1]);
    for (let k = 0; k < 4; k++) {
      const q = [back[k], back[(k + 1) % 4], fore[(k + 1) % 4], fore[k]];
      const m = q.reduce((t, p) => [t[0] + p[0] / 4, t[1] + p[1] / 4, t[2] + p[2] / 4], [0, 0, 0]);
      d.face(q, CAR.paint, [m[0] - c[0], m[1] - c[1], m[2] - c[2]]);
    }
  }
  else {
    // THE FITTINGS: a housing round in section (a rounded oblong, 19 by 11.6 cm at the size of 1), its front a dome swept
    // toward the car, as far out as the box was; the glass set 6 mm into it inside a rim of paint; a short dark stalk
    // from the door into it, its base wholly behind the windscreen (the van's mirror 12 cm further back for it: its box
    // stood in front of the A pillar's foot)
    const [, y0, s] = K.mirror, zb = Math.min(K.mirror[0], zScreen(y0 + 0.052 * s) - 0.012 - 0.12 * s);
    const a = 0.09 * s, b = 0.058 * s, D = 0.125 * s, xo = xGH(y0 + 0.12 * s) - 0.02 + 0.242 * s, cx = xo - a, cy = y0 + 0.062 * s;
    const sp = (v: number) => Math.sign(v) * Math.abs(v) ** (2 / 3);
    /** the housing's outline at z, drawn in by `e` and scaled about its middle, the middle moved `dx` */
    const outline = (z: number, sc: number, dx = 0, e = 0) => Array.from({ length: 16 }, (_, k): V3 => {
      const t = (k / 16) * Math.PI * 2, u = sp(Math.cos(t)), v = sp(Math.sin(t));
      // (a little taller at its outer end)
      return [cx + dx + (a - e) * u * sc, cy + (b - e) * (0.88 + 0.12 * u) * v * sc, z];
    });
    const shell = [[0, 1], [0.3, 0.97], [0.6, 0.84], [0.85, 0.56], [1, 0]].map(([u, sc]) => outline(zb + u * D, sc, -0.35 * a * u * u));
    d.rings(shell, CAR.paint, (p) => [p[0] - (cx - 0.1 * a), p[1] - cy, p[2] - (zb + 0.35 * D)]);
    const glassAt = outline(zb + 0.006 * s, 1, 0, 0.01 * s);
    d.rings([outline(zb, 1), glassAt], CAR.paint, [0, 0, -1]);
    d.rings([glassAt, glassAt.map((): V3 => [cx, cy, zb + 0.006 * s])], CAR.glass, [0, 0, -1]);
    // the stalk: from inside the door (its base 1.5 cm in) out into the housing's lower inner end
    const xs = xGH(y0) - 0.015;
    const stalk = ([x, zc, hz, yc, hy]: number[]) => Array.from({ length: 8 }, (_, k): V3 => {
      const t = ((k + 0.5) / 8) * Math.PI * 2;
      return [x, yc + hy * sp(Math.sin(t)), zb + zc + hz * sp(Math.cos(t))];
    });
    d.rings([[xs, 0.065 * s, 0.055 * s, y0 + 0.022 * s, 0.03 * s], [xs + 0.025, 0.063 * s, 0.045 * s, y0 + 0.026 * s, 0.024 * s], [cx - a + 0.035 * s, 0.06 * s, 0.03 * s, cy - 0.018 * s, 0.016 * s]].map(stalk),
      CAR.trim, (p) => [0, p[1] - (y0 + 0.03 * s), p[2] - (zb + 0.063 * s)]);
  }
  // THE FITTINGS: the door handle, on the door under the shoulder near its back edge: a pad of paint 3.6 cm high
  // standing 1.5 cm off the door over a dark pocket 1.3 cm lower (where the fingers go)
  if (!LAMPS_OLD) {
    const [hz, hy, hl] = K.handle;
    const i = S.findIndex((sc, j) => j + 1 < S.length && sc.z >= hz && S[j + 1].z <= hz);
    // the door's face there (the loft's band from the crease to the shoulder: two triangles), x at (z, y) on it
    const a2 = rings[i][2], b2 = rings[i + 1][2], b3 = rings[i + 1][3], a3 = rings[i][3];
    const bary = (t: V3[], z: number, y: number) => {
      const [p, q, r] = t, det = (q[2] - p[2]) * (r[1] - p[1]) - (r[2] - p[2]) * (q[1] - p[1]);
      const w1 = ((z - p[2]) * (r[1] - p[1]) - (r[2] - p[2]) * (y - p[1])) / det, w2 = ((q[2] - p[2]) * (y - p[1]) - (z - p[2]) * (q[1] - p[1])) / det;
      return [1 - w1 - w2, w1, w2];
    };
    const door = (z: number, y: number): V3 => {
      const ts = [[a2, b2, b3], [a2, b3, a3]].map((t) => ({ t, w: bary(t, z, y) }));
      const { t, w } = ts.reduce((m, o) => (Math.min(...o.w) > Math.min(...m.w) ? o : m));
      return [w[0] * t[0][0] + w[1] * t[1][0] + w[2] * t[2][0], y, z];
    };
    const dn = (() => {
      const u = [b3[0] - a2[0], b3[1] - a2[1], b3[2] - a2[2]], v = [a3[0] - b2[0], a3[1] - b2[1], a3[2] - b2[2]];
      const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], m = Math.hypot(...n) * Math.sign(n[0]);
      return [n[0] / m, n[1] / m, n[2] / m] as V3;
    })();
    const pad = (zc: number, yc: number, hz2: number, hy2: number, h: number) => Array.from({ length: 10 }, (_, k): V3 => {
      const t = (k / 10) * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t);
      const p = door(zc + hz2 * Math.sign(c) * Math.abs(c) ** 0.5, yc + hy2 * Math.sign(sn) * Math.abs(sn) ** 0.5);
      return [p[0] + dn[0] * h, p[1] + dn[1] * h, p[2] + dn[2] * h];
    });
    const pocket = pad(hz, hy - 0.013, hl * 0.4, 0.026, 0.0008);
    d.rings([pocket, pocket.map(() => { const p = door(hz, hy - 0.013); return [p[0] + dn[0] * 0.0008, p[1] + dn[1] * 0.0008, p[2] + dn[2] * 0.0008] as V3; })], CAR.trim, dn);
    const top = door(hz, hy);
    d.rings([...[[0, -0.002], [0.003, 0.009], [0.009, 0.014]].map(([e, h]) => pad(hz, hy, hl / 2 - e, 0.018 - e, h)),
      Array.from({ length: 10 }, (): V3 => [top[0] + dn[0] * 0.015, top[1] + dn[1] * 0.015, top[2] + dn[2] * 0.015])], CAR.paint, dn);
  }
  // THE WHEELS (November 7, M7: Jack, "the cars could look a little bit better"): a tyre round in section, turned 20
  // ways (its tread, its shoulders and its sidewall bulging a centimetre past the rim), a 16-inch alloy (its lip, a
  // dark dish behind five spokes, a centre cap), so a wheel reads as a wheel and not as a disc; at the model's size
  {
    const s = WR / 0.31, XO = HW - 0.05, XI = XO - 0.2 * s, NW = 20, RIM = 0.203 * s;
    for (const zc of [zF, zR]) {
      d.revolve(WR, zc, [[WR - 0.02 * s, XI + 0.005 * s], [WR, XI + 0.04 * s], [WR, XO - 0.045 * s], [WR - 0.008 * s, XO - 0.012 * s], [WR - 0.03 * s, XO + 0.003 * s],
        [0.255 * s, XO + 0.009 * s], [RIM + 0.004 * s, XO - 0.002 * s]], NW, CAR.black);
      // the rim's lip and its barrel going in, the dish behind the spokes
      d.revolve(WR, zc, [[RIM + 0.004 * s, XO - 0.002 * s], [RIM - 0.01 * s, XO + 0.001 * s], [RIM - 0.02 * s, XO - 0.04 * s]], NW, CAR.hub);
      d.revolve(WR, zc, [[RIM - 0.02 * s, XO - 0.04 * s], [0.05 * s, XO - 0.075 * s]], NW, CAR.black);
      // (the dish closed behind the cap: until now one saw through it to the tyre's back)
      d.face(Array.from({ length: 5 }, (_, k): V3 => [XO - 0.075 * s, WR + 0.06 * s * Math.sin((k / 5) * Math.PI * 2), zc + 0.06 * s * Math.cos((k / 5) * Math.PI * 2)]), CAR.black, [1, 0, 0]);
      // the spokes: five, each a little flat-topped blade from the hub to the lip, its sides dropping to the dish
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + 0.3;
        const ca = Math.cos(a), sa = Math.sin(a), ta = -sa, tb = ca;   // along the spoke (z, y) and across it
        const pt = (r: number, w: number, x: number): V3 => [x, WR + r * sa + w * tb, zc + r * ca + w * ta];
        const r0w = 0.05 * s, r1w = RIM - 0.012 * s, w0 = 0.028 * s, w1 = 0.017 * s, xh = XO - 0.012 * s, xr = XO - 0.008 * s, xd = XO - 0.055 * s, dw = 0.006 * s;
        d.face([pt(r0w, -w0, xh), pt(r1w, -w1, xr), pt(r1w, w1, xr), pt(r0w, w0, xh)], CAR.hub, [1, 0, 0]);
        d.face([pt(r0w, -w0, xh), pt(r1w, -w1, xr), pt(r1w, -w1 - dw, xd), pt(r0w, -w0 - dw, xd)], CAR.hub, [0, -tb, -ta]);
        d.face([pt(r0w, w0, xh), pt(r1w, w1, xr), pt(r1w, w1 + dw, xd), pt(r0w, w0 + dw, xd)], CAR.hub, [0, tb, ta]);
      }
      // the centre cap
      d.revolve(WR, zc, [[0.056 * s, XO - 0.014 * s], [0.0, XO - 0.004 * s]], 10, CAR.hub);
      // the tyre's back, closed (dark)
      const rb = WR - 0.02 * s;
      d.face(Array.from({ length: NW }, (_, k) => [XI + 0.005 * s, WR + rb * Math.sin((k / NW) * Math.PI * 2), zc + rb * Math.cos((k / NW) * Math.PI * 2)] as V3), CAR.black, [-1, 0, 0]);
    }
  }
  d.mirror(left);

  // ---- across: the bonnet and the tailgate's top, the floor (and the tunnels over the wheels)
  const M = (p: V3): V3 => [-p[0], p[1], p[2]];
  for (let i = 0; i + 1 < S.length; i++) {
    const a = rings[i], b = rings[i + 1];
    if (!span(i).covered) d.poly([a[5], b[5], M(b[5]), M(a[5])], CAR.paint);
    d.poly([M(a[0]), M(b[0]), b[0], a[0]], CAR.black);
  }
  // the windscreen and the rear glass, each in a frame of paint (its top arched as the roof's crown is)
  const plane = (y0: number, z0: number, dz: number) => {
    const n = Math.hypot(1, dz);
    return { at: (p: V2): V3 => [p[0], y0 + p[1] / n, z0 + (p[1] * dz) / n], s: (y: number) => (y - y0) * n };
  };
  const glassIn = (w: ReturnType<typeof plane>, s: typeof st0, ring: V3[], out: V3, by: number[]) => {
    const x0 = ring[4][0];
    const frame: V2[] = [[x0, 0], [s.e[0], w.s(s.e[1])], [s.c[0], w.s(s.c[1])], [0, w.s(s.m[1])], [-s.c[0], w.s(s.c[1])], [-s.e[0], w.s(s.e[1])], [-x0, 0]];
    const pane = inset(frame, by);
    d.planar(w.at, out, [...frame, [-ring[5][0], 0], [ring[5][0], 0]], [pane], CAR.paint);
    d.planar(w.at, out, pane, [], CAR.glass);
  };
  const by = ([a, t, f]: V3) => [a, t, t, t, t, a, f];
  glassIn(plane(COWL[1], COWL[0], -RAKE), st0, rings[iCowl], [0, 1, 1], by(K.frames[0]));
  glassIn(plane(FOOT[1], FOOT[0], HRAKE), st6, rings[iFoot], [0, 1, -1], by(K.frames[1]));

  // ---- the ends, in their own planes (x, y), each point drawn back to the end's face
  const P = (p: V3): V2 => [p[0], p[1]], Q = (p: V3): V2 => [-p[0], p[1]];
  {
    // the nose: the lip, the bumper round the intake and the round lamps, the intake with the plate on it, the lamps
    // and the grille
    const f = rings[0], end = (p: V2): V3 => [p[0], p[1], zEnd(1, p[0], p[1])], out: V3 = [0, 0, 1], F = K.front;
    const ib: V2 = [F.ib, f[1][1]], it = F.it, lb = F.lb;
    const plate = euPlate(F.plate, -1);
    const [lx, ly, lr, dome] = F.lamp;
    // (THE FITTINGS: the hole twenty-sided and as wide as the lamp's chrome ring, 14 per cent of its radius)
    const LN = LAMPS_OLD ? 10 : 20, ro = LAMPS_OLD ? lr : lr * 1.14;
    const lamp = (sx: number) => Array.from({ length: LN }, (_, k): V2 => [sx * lx + ro * Math.cos((k / LN) * Math.PI * 2), ly + ro * Math.sin((k / LN) * Math.PI * 2)]);
    d.planar(end, out, [P(f[0]), P(f[1]), ib, [-ib[0], ib[1]], Q(f[1]), Q(f[0])], [], CAR.trim);
    d.planar(end, out, [P(f[1]), P(f[2]), P(f[3]), lb, [-lb[0], lb[1]], Q(f[3]), Q(f[2]), Q(f[1]), [-ib[0], ib[1]], [-it[0], it[1]], it, ib], [lamp(1), lamp(-1)], CAR.paint);
    d.planar(end, out, [ib, it, [-it[0], it[1]], [-ib[0], ib[1]]], [plate.hole], CAR.trim);
    d.planar(end, out, plate.white, [], CAR.plate);
    d.planar(end, out, plate.euro, [], CAR.euro);
    d.planar(end, out, [P(f[3]), P(f[4]), P(f[5]), lb], [], CAR.head);
    d.planar(end, out, [Q(f[3]), [-lb[0], lb[1]], Q(f[5]), Q(f[4])], [], CAR.head);
    d.planar(end, out, [lb, P(f[5]), Q(f[5]), [-lb[0], lb[1]]], [], CAR.trim);
    // the round lamps' glass, domed from its rim (until THE FITTINGS, and under ?carlamps=old)
    if (LAMPS_OLD)
      for (const sx of [1, -1]) {
        const rim = lamp(sx).map(end), c = end([sx * lx, ly]);
        c[2] += dome;
        for (let k = 0; k < 10; k++) d.face([c, rim[k], rim[(k + 1) % 10]], CAR.head, out);
      }
    else {
      // THE FITTINGS: each lamp a chrome ring (the hubs' silver) rising from the hole's edge 4.5 per cent of the lamp's
      // radius and rounded over, down onto the rim of a domed lens (twenty-sided, shaded round). They stand on the
      // end's face eased over 8 cm (its lean's knees rounded), so the lens bends with the bumper without a crease
      const leanS = (y: number) => { let t = 0; for (let k = -4; k <= 4; k++) t += leanF(y + 0.01 * k); return t / 9; };
      const zL = (x: number, y: number) => L - leanS(y) - F.bow * (x / HW) ** 2;
      const on = (x: number, y: number, h: number): V3 => {
        const e = 1e-3, gx = (zL(x + e, y) - zL(x - e, y)) / (2 * e), gy = (zL(x, y + e) - zL(x, y - e)) / (2 * e), m = Math.hypot(gx, gy, 1);
        return [x - (gx / m) * h, y - (gy / m) * h, zL(x, y) + h / m];
      };
      const w = ro - lr, hb = 0.045 * lr, glassDome = dome * 0.7;
      for (const sx of [1, -1]) {
        const ring = (r: number, h: number) => Array.from({ length: LN }, (_, k): V3 => on(sx * lx + r * Math.cos((k / LN) * Math.PI * 2), ly + r * Math.sin((k / LN) * Math.PI * 2), h));
        const rim = ring(lr, hb * 0.15);
        d.rings([lamp(sx).map(end), ring(lr + 0.62 * w, hb), ring(lr + 0.2 * w, hb * 0.8), rim], CAR.hub, out);
        d.rings([rim, ...[0.7, 0.38, 0].map((r) => ring(r * lr, hb * 0.15 + glassDome * (1 - r * r)))], CAR.head, out);
      }
    }
  }
  {
    // the tail: the bumper's dark foot, the bumper and the tailgate with the plate, the lamps and the panel between
    const r = rings[rings.length - 1], end = (p: V2): V3 => [p[0], p[1], zEnd(-1, p[0], p[1])], out: V3 = [0, 0, -1];
    const lb = K.back.lb;
    const plate = euPlate(K.back.plate, 1);
    d.planar(end, out, [P(r[0]), P(r[1]), Q(r[1]), Q(r[0])], [], CAR.trim);
    d.planar(end, out, [P(r[1]), P(r[2]), P(r[3]), lb, [-lb[0], lb[1]], Q(r[3]), Q(r[2]), Q(r[1])], [plate.frame], CAR.paint);
    d.planar(end, out, plate.frame, [plate.hole], CAR.trim);
    d.planar(end, out, plate.white, [], CAR.plate);
    d.planar(end, out, plate.euro, [], CAR.euro);
    d.planar(end, out, [P(r[3]), P(r[4]), P(r[5]), lb], [], CAR.tail);
    d.planar(end, out, [Q(r[3]), [-lb[0], lb[1]], Q(r[5]), Q(r[4])], [], CAR.tail);
    d.planar(end, out, [lb, P(r[5]), Q(r[5]), [-lb[0], lb[1]]], [], CAR.paint);
  }
  // (the new look: the body's panels smooth where they meet at less than 32 degrees, its creases and edges sharp)
  // (site-tka9, the proxy of November 7: the blue car's doors smeared from blue to white. The shoulder under the windows
  // was smoothed into the door below it, so each long door triangle ran from the door's normal at its foot to one
  // half-way to the sky at the beltline, and took the sky's white along it; and the bonnet and the hatch stayed in hard
  // facets. Now the sides are smoothed only across a few degrees (the doors flat, the shoulder a crisp line of light),
  // what looks up across 40 (the bonnet, roof and hatch round over), each part with its own faces. ?carsmooth=32 as
  // 1c3173a8; lab ?carsmooth=<sides>,<tops>)
  if (CAR_SMOOTH[0] === 32 && CAR_SMOOTH.length === 1) d.smooth([CAR.paint, CAR.glass, CAR.head, CAR.tail, CAR.trim], 32);
  else if (K.smooth && !search?.has('carsmooth')) d.smooth([CAR.paint, CAR.glass, CAR.head, CAR.tail, CAR.trim], K.smooth[0], true, K.smooth[1]);
  else d.smooth([CAR.paint, CAR.glass, CAR.head, CAR.tail, CAR.trim], CAR_SMOOTH[0], true, CAR_SMOOTH[1] ?? CAR_SMOOTH[0]);
}

/** A car of the fleet (THE MODELS, THE CAR): the hatchback, the city car or the camper van, every one with the
 *  hatchback's triangles in its order and parts; `old`: the hatchback as until November 7 (?carlook=old, life.ts) */
export function carGeometry(old = false, model: CarModel = 'hatch') {
  if (old || SHAPE_OLD) return carGeometryBefore(old, model);
  if (!hatchTape || model === 'hatch') {
    const h = new Drawer();
    h.tape = { keep: [], tri: [], n: [] };
    drawCar(CAR_SPEC.hatch, h);
    hatchTape = h.tape;
    if (model === 'hatch') return h.geometry(false);
  }
  const d = new Drawer();
  d.tape = hatchTape;
  d.replay = true;
  drawCar(CAR_SPEC[model], d);
  return d.geometry(false);
}

const CAR_MODELS_BEFORE: Record<CarModel, { length: number; width: number; height: number; wheelR: number; wheelbase: number; zF: number }> = {
  hatch: { length: 4.07, width: 1.78, height: 1.45, wheelR: 0.31, wheelbase: 2.56, zF: 1.255 },
  city: { length: 3.57, width: 1.63, height: 1.49, wheelR: 0.29, wheelbase: 2.3, zF: 1.15 },
  van: { length: 4.9, width: 1.9, height: 1.99, wheelR: 0.33, wheelbase: 3.0, zF: 1.5 },
};
/** (?carshape=old) each model's warp of the hatchback: (base z -> z) and (base y -> y) knots, the sides' uprighting over
 *  the waist (share of the base's tumblehome taken out), the tail's lean taken out (metres back per metre up over the
 *  waist), the nose drawn down, the cab drawn forward (metres) */
const WARP_BEFORE: Record<Exclude<CarModel, 'hatch'>, { y: V2[]; upright: number; tail: number; nose: number; noseFrom: number; cab: number }> = {
  city: { y: [[0, 0], [0.75, 0.7275], [1.0, 1.0075], [1.45, 1.4935], [1.6, 1.64]], upright: 0.2, tail: 0.32, nose: 0.06, noseFrom: 1.6, cab: 0.16 },
  van: { y: [[0, 0], [0.7, 0.745], [1.0, 1.12], [1.45, 1.99], [1.6, 2.15]], upright: 0.72, tail: 0.5, nose: -0.3, noseFrom: 0.8, cab: 0.5 },
};

/**
 * (The cars as the morning of November 7, 6776c635: ?carshape=old, and the hatchback under ?carlook=old. The hatchback
 * drawn at its own numbers, its roof three stations, no round lamps, no shut lines, its B pillar paint; the city car
 * and the van its body warped.) A model's body from the hatchback's (THE MODELS): every corner moved by the model's warp, the wheels (the given
 * triangle ranges) carried whole to their axles' new places and scaled to the model's wheel, the flat faces' normals
 * taken again from where their corners now are (the smoothing after takes the panels' own).
 */
function warpCarBefore(d: Drawer, model: Exclude<CarModel, 'hatch'>, base: { zF: number; zR: number; WR: number; wheels: [number, number][] }) {
  const M = CAR_MODELS_BEFORE[model], W = WARP_BEFORE[model], H = CAR_MODELS_BEFORE.hatch;
  const sw = M.wheelR / base.WR, sx = M.width / H.width;
  const zF1 = M.zF, zR1 = M.zF - M.wheelbase, L0 = H.length / 2;
  const front = M.length / 2 - zF1, rear = M.length / 2 + zR1; // the overhangs
  // lengthwise: the wheel's own scale over each arch (0.42 m either side of the axle), straight between
  const R = 0.42;
  const zk: V2[] = [
    [-L0, zR1 - rear], [base.zR - R, zR1 - R * sw], [base.zR + R, zR1 + R * sw],
    [base.zF - R, zF1 - R * sw], [base.zF + R, zF1 + R * sw], [L0, zF1 + front],
  ];
  const zmap = along(zk), ymap = along(W.y);
  const waistY = 0.955;
  const isWheel = new Uint8Array(d.count);
  for (const [a, b] of base.wheels) for (let t = a; t < b; t++) isWheel[t] = 1;
  const P = d.pos;
  for (let t = 0; t < d.count; t++) for (let k = 0; k < 3; k++) {
    const i = t * 9 + k * 3, x = P[i], y = P[i + 1], z = P[i + 2];
    if (isWheel[t]) {
      // carried whole: about its axle, at the wheel's scale, standing on the ground; its outer face where the body's is
      const zc = z > 0 ? base.zF : base.zR, zc1 = z > 0 ? zF1 : zR1;
      const xo = Math.sign(x) * (H.width / 2 - 0.05);
      P[i] = xo * sx + (x - xo) * sw; P[i + 1] = y * sw; P[i + 2] = zc1 + (z - zc) * sw;
      continue;
    }
    const over = Math.max(0, y - waistY);
    // the sides upright over the waist (a van's are near vertical), the tail leaned up, the nose drawn down a little
    const xu = x * sx * (1 + W.upright * 0.382 * over / Math.max(0.3, Math.abs(x) || 0.3));
    const tailK = Math.min(1, Math.max(0, (-z - 1.2) / 0.5)), noseK = Math.min(1, Math.max(0, (z - W.noseFrom) / (L0 - W.noseFrom)));
    P[i] = xu;
    P[i + 1] = ymap(y) - noseK * W.nose * Math.max(0, y - 0.5);
    // (the cab drawn forward over the front wheels: the windscreen's foot and all above the bonnet's line, less toward
    // the tail; the bonnet short and steep, as a van's and a Fiat 500's)
    const cabK = W.cab * Math.min(1, Math.max(0, (y - 0.72) / 0.26)) * Math.min(1, Math.max(0, (z + 2.0) / 2.2));
    P[i + 2] = zmap(z) - tailK * W.tail * over + cabK;
  }
  // the flat faces' normals again (the wheels keep their own: they only moved and scaled)
  for (let t = 0; t < d.count; t++) {
    if (isWheel[t]) continue;
    const i = t * 9;
    const u = [P[i + 3] - P[i], P[i + 4] - P[i + 1], P[i + 5] - P[i + 2]], v = [P[i + 6] - P[i], P[i + 7] - P[i + 1], P[i + 8] - P[i + 2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const m = Math.hypot(n[0], n[1], n[2]) || 1;
    for (let k = 0; k < 3; k++) { d.nrm[i + k * 3] = n[0] / m; d.nrm[i + k * 3 + 1] = n[1] / m; d.nrm[i + k * 3 + 2] = n[2] / m; }
  }
}

function carGeometryBefore(old = false, model: CarModel = 'hatch') {
  const d = new Drawer();
  d.dropFlat = true;
  const L = CAR_SIZE.length / 2, HW = CAR_SIZE.width / 2, WR = CAR_SIZE.wheelR;
  /** the wheels' triangles (the left's; the mirror's follow from mirrorAt), drawn round at the model's size */
  let wheel0 = 0, wheel1 = 0;
  /** the axles (the front overhang 0.78 m, the rear 0.73) and the arches' radius */
  const zF = 1.255, zR = zF - CAR_SIZE.wheelbase, RA = 0.37;
  // the body's lines along it (z, metres up)
  const sill = along([[L, 0.25], [1.91, 0.23], [1.76, 0.23], [1.625, 0.24], [-1.675, 0.24], [-1.8, 0.27], [-1.95, 0.28], [-L, 0.29]]);
  const rocker = along([[L, 0.33], [1.91, 0.33], [1.76, 0.34], [1.625, 0.38], [-1.675, 0.38], [-1.8, 0.4], [-L, 0.4]]);
  const crease = along([[L, 0.46], [1.76, 0.48], [1.4, 0.52], [-1.5, 0.56], [-L, 0.6]]);
  const shoulder = along([[L, 0.6], [1.91, 0.61], [1.76, 0.63], [1.4, 0.72], [0.8, 0.78], [-1.5, 0.82], [-1.8, 0.84], [-L, 0.84]]);
  const bonnet = along([[L, 0.74], [1.91, 0.77], [1.76, 0.8], [1.25, 0.885], [0.8, 0.955]]);
  const crown = along([[L, 0.025], [1.91, 0.03], [1.76, 0.035], [1.25, 0.035], [0.885, 0.02], [0.8, 0]]);
  // the glasshouse: the waist's two ends (z, y) at the windscreen's foot and the hatch glass's, the windscreen's and
  // the hatch's lean (metres along per metre up), the sides' plane (x at a height)
  const COWL: V2 = [0.8, 0.955], FOOT: V2 = [-1.95, 1.03];
  const RAKE = 1.85, HRAKE = 0.892;
  const xGH = (y: number) => 0.83 - 0.382 * (y - COWL[1]);
  const waist = (z: number) => COWL[1] + ((COWL[0] - z) / (COWL[0] - FOOT[0])) * (FOOT[1] - COWL[1]);
  const zScreen = (y: number) => COWL[0] - (y - COWL[1]) * RAKE;
  const zHatch = (y: number) => FOOT[0] + (y - FOOT[1]) * HRAKE;

  // -- the sections, nose to tail: where each stands, how far an arch lifts its lower edge, how far it is drawn in
  type Section = { z: number; lift: number; inset: number };
  const arch = (zc: number): Section[] => [
    { z: zc + RA, lift: 0, inset: 0 },
    ...Array.from({ length: 7 }, (_, k) => ({ z: zc + RA * Math.cos((k * Math.PI) / 6), lift: WR + RA * Math.sin((k * Math.PI) / 6), inset: 0 })),
    { z: zc - RA, lift: 0, inset: 0 },
  ];
  const S: Section[] = [
    { z: L, lift: 0, inset: 0.12 }, { z: 1.91, lift: 0, inset: 0.03 }, { z: 1.76, lift: 0, inset: 0 },
    ...arch(zF), { z: COWL[0], lift: 0, inset: 0 }, ...arch(zR),
    { z: -1.8, lift: 0, inset: 0 }, { z: FOOT[0], lift: 0, inset: 0 }, { z: -L, lift: 0, inset: 0.07 },
  ];
  /** a section's left half: the lower edge, the rocker's top, the door's crease, the shoulder, the waist, the bonnet's
   *  crease */
  const section = ({ z, lift, inset: dx }: Section): V3[] => {
    const fore = z > COWL[0] + 1e-9, aft = z < FOOT[0] - 1e-9;
    const y3 = fore ? bonnet(z) : aft ? 1.01 : waist(z);
    const y4 = fore ? y3 + crown(z) : y3;
    const x3 = fore ? 0.83 : xGH(aft ? FOOT[1] : y3);
    return [
      [0.845 - dx, Math.max(sill(z), lift), z], [0.862 - dx, Math.max(rocker(z), lift), z], [0.888 - dx, Math.max(crease(z), lift), z],
      [HW - dx, shoulder(z), z], [x3 - dx, y3, z], [(z >= COWL[0] - 1e-9 ? 0.5 : 0.45) - dx, y4, z],
    ];
  };
  const rings = S.map(section);
  const span = (i: number) => {
    const zm = (S[i].z + S[i + 1].z) / 2;
    return {
      zm, arch: S[i].lift > 0 || S[i + 1].lift > 0,
      /** under the glasshouse (the bonnet's crease and the deck are not drawn) */
      covered: zm < COWL[0] && zm > FOOT[0],
      cowl: zm > COWL[0] && zm < zF - RA,
    };
  };

  // ---- the left side (drawn again mirrored for the right)
  const left = d.count;
  // the body's sides: the rocker, the door under its crease and over it, the shoulder, the bonnet's edge
  for (let i = 0; i + 1 < S.length; i++) {
    const a = rings[i], b = rings[i + 1], s = span(i);
    const parts = [
      s.arch ? CAR.black : s.zm > zF + RA || s.zm < zR - RA ? CAR.trim : CAR.paint,
      CAR.paint,
      CAR.paint,
      s.zm > 1.76 ? CAR.head : s.zm < -1.8 ? CAR.tail : CAR.paint,
      s.cowl && old ? CAR.trim : CAR.paint,
    ];
    for (let k = 0; k < 5; k++) if (!(k === 4 && s.covered)) d.poly([a[k], b[k], b[k + 1], a[k + 1]], parts[k]);
  }
  // the glasshouse's side: its outline (z, y) through every section's waist (no edge of the body's ends inside one of
  // its), the windows cut from it
  const B: V2 = [zScreen(1.39), 1.39], R1: V2 = [-0.75, 1.42], D: V2 = [zHatch(1.4), 1.4];
  const hull: V2[] = [COWL, B, R1, D, FOOT];
  const glass = inset(hull, [0.065, 0.045, 0.045, Infinity, 0.014]);
  const frontWin = clipHalf(clipHalf(glass, [-0.615, 0], [1, 0]), [0.46, 0], [-1, 0]);
  const cLine: V2 = [1 / Math.hypot(1, HRAKE), -HRAKE / Math.hypot(1, HRAKE)];
  const rearWin = clipHalf(clipHalf(glass, [-0.715, 0], [-1, 0]), [-1.42, waist(-1.42)], cLine);
  const waistAt: V2[] = [...new Set(S.map((s) => s.z))].filter((z) => z < COWL[0] - 1e-9 && z > FOOT[0] + 1e-9).sort((p, q) => p - q).map((z) => [z, waist(z)]);
  const side = (p: V2): V3 => [xGH(p[1]), p[1], p[0]];
  d.planar(side, [1, 0, 0], [...hull, ...waistAt], [frontWin, rearWin], CAR.paint);
  d.planar(side, [1, 0, 0], frontWin, [], CAR.glass);
  d.planar(side, [1, 0, 0], rearWin, [], CAR.glass);
  // the roof's edge, a bevel up to its crown 0.55 m out
  const edge: V3[] = [side(B), side(R1), side(D)];
  const crownAt: V3[] = [[0.55, 1.415, zScreen(1.415)], [0.55, 1.445, R1[0]], [0.55, 1.425, zHatch(1.425)]];
  for (let i = 0; i < 2; i++) d.face([edge[i], edge[i + 1], crownAt[i + 1], crownAt[i]], CAR.paint, [0.3, 1, 0]);
  // the door mirror, on the door at the window's front corner: tapering forward, its glass facing back
  {
    const xi = xGH(1.09) - 0.02;
    const back: V3[] = [[xi, 0.97, 0.42], [0.99, 0.98, 0.42], [0.99, 1.085, 0.42], [xi, 1.09, 0.42]];
    const fore: V3[] = [[xi, 0.98, 0.56], [0.92, 0.99, 0.56], [0.92, 1.065, 0.56], [xi, 1.07, 0.56]];
    const c = [...back, ...fore].reduce((m, p) => [m[0] + p[0] / 8, m[1] + p[1] / 8, m[2] + p[2] / 8], [0, 0, 0]);
    d.face(back, CAR.glass, [0, 0, -1]);
    d.face(fore, CAR.paint, [0, 0, 1]);
    for (let k = 0; k < 4; k++) {
      const q = [back[k], back[(k + 1) % 4], fore[(k + 1) % 4], fore[k]];
      const m = q.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4, s[2] + p[2] / 4], [0, 0, 0]);
      d.face(q, CAR.paint, [m[0] - c[0], m[1] - c[1], m[2] - c[2]]);
    }
  }
  // the wheels: ten-sided (a flat on the ground), the tyre's tread and its sidewall round the hub (?carlook=old)
  if (old) {
    const N = 10, RV = WR / Math.cos(Math.PI / N), RIM = 0.205, XO = HW - 0.05, XI = XO - 0.2;
    for (const zc of [zF, zR]) {
      const at = (r: number, k: number, x: number): V3 => {
        const a = -Math.PI / 2 + Math.PI / N + (k * 2 * Math.PI) / N;
        return [x, WR + r * Math.sin(a), zc + r * Math.cos(a)];
      };
      for (let k = 0; k < N; k++) {
        const a = -Math.PI / 2 + (2 * Math.PI * (k + 1)) / N, out: V3 = [0, Math.sin(a), Math.cos(a)];
        d.face([at(RV, k, XO), at(RV, k + 1, XO), at(RV, k + 1, XI), at(RV, k, XI)], CAR.black, out);
        d.face([at(RV, k, XO), at(RV, k + 1, XO), at(RIM, k + 1, XO), at(RIM, k, XO)], CAR.black, [1, 0, 0]);
      }
      d.face(Array.from({ length: N }, (_, k) => at(RIM, k, XO)), CAR.hub, [1, 0, 0]);
      d.face(Array.from({ length: N }, (_, k) => at(RV, k, XI)), CAR.black, [-1, 0, 0]);
    }
  } else {
    // THE WHEELS (November 7, M7: Jack, "the cars could look a little bit better"): a tyre round in section, turned 20
    // ways (its tread, its shoulders and its sidewall bulging a centimetre past the rim), a 16-inch alloy (its lip, a
    // dark dish behind five spokes, a centre cap), so a wheel reads as a wheel and not as a disc
    const XO = HW - 0.05, XI = XO - 0.2, NW = 20, RIM = 0.203;
    wheel0 = d.count;
    for (const zc of [zF, zR]) {
      d.revolve(WR, zc, [[WR - 0.02, XI + 0.005], [WR, XI + 0.04], [WR, XO - 0.045], [WR - 0.008, XO - 0.012], [WR - 0.03, XO + 0.003],
        [0.255, XO + 0.009], [RIM + 0.004, XO - 0.002]], NW, CAR.black);
      // the rim's lip and its barrel going in, the dish behind the spokes
      d.revolve(WR, zc, [[RIM + 0.004, XO - 0.002], [RIM - 0.01, XO + 0.001], [RIM - 0.02, XO - 0.04]], NW, CAR.hub);
      d.revolve(WR, zc, [[RIM - 0.02, XO - 0.04], [0.05, XO - 0.075]], NW, CAR.black);
      // the spokes: five, each a little flat-topped blade from the hub to the lip, its sides dropping to the dish
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + 0.3;
        const ca = Math.cos(a), sa = Math.sin(a), ta = -sa, tb = ca;   // along the spoke (z, y) and across it
        const pt = (r: number, w: number, x: number): V3 => [x, WR + r * sa + w * tb, zc + r * ca + w * ta];
        const r0 = 0.05, r1 = RIM - 0.012, w0 = 0.028, w1 = 0.017, xh = XO - 0.012, xr = XO - 0.008, xd = XO - 0.055;
        const top = [pt(r0, -w0, xh), pt(r1, -w1, xr), pt(r1, w1, xr), pt(r0, w0, xh)];
        d.face(top, CAR.hub, [1, 0, 0]);
        d.face([pt(r0, -w0, xh), pt(r1, -w1, xr), pt(r1, -w1 - 0.006, xd), pt(r0, -w0 - 0.006, xd)], CAR.hub, [0, -tb, -ta]);
        d.face([pt(r0, w0, xh), pt(r1, w1, xr), pt(r1, w1 + 0.006, xd), pt(r0, w0 + 0.006, xd)], CAR.hub, [0, tb, ta]);
      }
      // the centre cap
      d.revolve(WR, zc, [[0.056, XO - 0.014], [0.0, XO - 0.004]], 10, CAR.hub);
      // the tyre's back, closed (dark)
      d.face(Array.from({ length: NW }, (_, k) => [XI + 0.005, WR + (WR - 0.02) * Math.sin((k / NW) * Math.PI * 2), zc + (WR - 0.02) * Math.cos((k / NW) * Math.PI * 2)] as V3), CAR.black, [-1, 0, 0]);
    }
    wheel1 = d.count;
  }
  const mirrorAt = d.count;
  d.mirror(left);

  // ---- across: the bonnet and the tailgate's top, the floor (and the tunnels over the wheels)
  const M = (p: V3): V3 => [-p[0], p[1], p[2]];
  for (let i = 0; i + 1 < S.length; i++) {
    const a = rings[i], b = rings[i + 1], s = span(i);
    if (!s.covered) d.poly([a[5], b[5], M(b[5]), M(a[5])], s.cowl && old ? CAR.trim : CAR.paint);
    d.poly([M(a[0]), M(b[0]), b[0], a[0]], CAR.black);
  }
  // the windscreen and the hatch's glass, each in a frame of paint; the roof's crown
  const at = (y0: number, z0: number, dz: number) => {
    const n = Math.hypot(1, dz);
    return { at: (p: V2): V3 => [p[0], y0 + p[1] / n, z0 + (p[1] * dz) / n], s: (y: number) => (y - y0) * n };
  };
  const cowlRing = rings[S.findIndex((s) => s.z === COWL[0])], footRing = rings[S.findIndex((s) => s.z === FOOT[0])];
  {
    const w = at(COWL[1], COWL[0], -RAKE);
    const frame: V2[] = [[xGH(COWL[1]), 0], [xGH(1.39), w.s(1.39)], [0.55, w.s(1.415)], [-0.55, w.s(1.415)], [-xGH(1.39), w.s(1.39)], [-xGH(COWL[1]), 0]];
    const pane = inset(frame, [0.05, 0.03, 0.03, 0.03, 0.05, 0.015]);
    d.planar(w.at, [0, 1, 1], [...frame, [-cowlRing[5][0], 0], [cowlRing[5][0], 0]], [pane], CAR.paint);
    d.planar(w.at, [0, 1, 1], pane, [], CAR.glass);
  }
  {
    const h = at(FOOT[1], FOOT[0], HRAKE);
    const frame: V2[] = [[xGH(FOOT[1]), 0], [xGH(1.4), h.s(1.4)], [0.55, h.s(1.425)], [-0.55, h.s(1.425)], [-xGH(1.4), h.s(1.4)], [-xGH(FOOT[1]), 0]];
    const pane = inset(frame, [0.075, 0.06, 0.06, 0.06, 0.075, 0.035]);
    d.planar(h.at, [0, 1, -1], [...frame, [-footRing[5][0], 0], [footRing[5][0], 0]], [pane], CAR.paint);
    d.planar(h.at, [0, 1, -1], pane, [], CAR.glass);
  }
  for (let i = 0; i < 2; i++) d.face([crownAt[i], crownAt[i + 1], M(crownAt[i + 1]), M(crownAt[i])], CAR.paint, [0, 1, 0]);

  // ---- the ends, in their own planes (x, y)
  const P = (p: V3): V2 => [p[0], p[1]], Q = (p: V3): V2 => [-p[0], p[1]];
  {
    // the nose: the lip, the bumper round the intake, the intake with the plate on it, the lamps and the grille
    const f = rings[0], end = (p: V2): V3 => [p[0], p[1], L], out: V3 = [0, 0, 1];
    const ib: V2 = [0.5, f[1][1]], it: V2 = [0.43, 0.53], lb: V2 = [0.4, f[3][1]];
    const plate = euPlate(0.43, -1);
    d.planar(end, out, [P(f[0]), P(f[1]), ib, [-ib[0], ib[1]], Q(f[1]), Q(f[0])], [], CAR.trim);
    d.planar(end, out, [P(f[1]), P(f[2]), P(f[3]), lb, [-lb[0], lb[1]], Q(f[3]), Q(f[2]), Q(f[1]), [-ib[0], ib[1]], [-it[0], it[1]], it, ib], [], CAR.paint);
    d.planar(end, out, [ib, it, [-it[0], it[1]], [-ib[0], ib[1]]], [plate.hole], CAR.trim);
    d.planar(end, out, plate.white, [], CAR.plate);
    d.planar(end, out, plate.euro, [], CAR.euro);
    d.planar(end, out, [P(f[3]), P(f[4]), P(f[5]), lb], [], CAR.head);
    d.planar(end, out, [Q(f[3]), [-lb[0], lb[1]], Q(f[5]), Q(f[4])], [], CAR.head);
    d.planar(end, out, [lb, P(f[5]), Q(f[5]), [-lb[0], lb[1]]], [], CAR.trim);
  }
  {
    // the tail: the bumper's dark foot, the bumper and the tailgate with the plate, the lamps and the panel between
    const r = rings[rings.length - 1], end = (p: V2): V3 => [p[0], p[1], -L], out: V3 = [0, 0, -1];
    const lb: V2 = [0.5, r[3][1]];
    const plate = euPlate(0.755, 1);
    d.planar(end, out, [P(r[0]), P(r[1]), Q(r[1]), Q(r[0])], [], CAR.trim);
    d.planar(end, out, [P(r[1]), P(r[2]), P(r[3]), lb, [-lb[0], lb[1]], Q(r[3]), Q(r[2]), Q(r[1])], [plate.frame], CAR.paint);
    d.planar(end, out, plate.frame, [plate.hole], CAR.trim);
    d.planar(end, out, plate.white, [], CAR.plate);
    d.planar(end, out, plate.euro, [], CAR.euro);
    d.planar(end, out, [P(r[3]), P(r[4]), P(r[5]), lb], [], CAR.tail);
    d.planar(end, out, [Q(r[3]), [-lb[0], lb[1]], Q(r[5]), Q(r[4])], [], CAR.tail);
    d.planar(end, out, [lb, P(r[5]), Q(r[5]), [-lb[0], lb[1]]], [], CAR.paint);
  }
  // (inside its outline: seen from above the body covers it, from the side it is the dark under the car; since
  // November 7 a soft shade of its own, life.ts THE CARS' SHADE, under the new look)
  if (old) d.pad(HW - 0.06, L - 0.1, 0.025, CAR.shade);
  if (!old && model !== 'hatch') warpCarBefore(d, model, { zF, zR, WR, wheels: [[wheel0, wheel1], [mirrorAt + wheel0 - left, mirrorAt + wheel1 - left]] });
  // (the new look: the body's panels smooth where they meet at less than 32 degrees, its creases and edges sharp)
  // (site-tka9, the proxy of November 7: the blue car's doors smeared from blue to white. The shoulder under the windows
  // was smoothed into the door below it, so each long door triangle ran from the door's normal at its foot to one
  // half-way to the sky at the beltline, and took the sky's white along it; and the bonnet and the hatch stayed in hard
  // facets. Now the sides are smoothed only across a few degrees (the doors flat, the shoulder a crisp line of light),
  // what looks up across 40 (the bonnet, roof and hatch round over), each part with its own faces. ?carsmooth=32 as
  // 1c3173a8; lab ?carsmooth=<sides>,<tops>)
  else if (CAR_SMOOTH[0] === 32 && CAR_SMOOTH.length === 1) d.smooth([CAR.paint, CAR.glass, CAR.head, CAR.tail, CAR.trim], 32);
  else d.smooth([CAR.paint, CAR.glass, CAR.head, CAR.tail, CAR.trim], CAR_SMOOTH[0], true, CAR_SMOOTH[1] ?? CAR_SMOOTH[0]);
  return d.geometry(false);
}

/** The bike's numbers (metres, its own frame): the hubs, the bottom bracket, the saddle and the bars. */
export const BIKE_RIG = {
  wheelR: 0.335, rearZ: -0.5, frontZ: 0.5, bb: [0, 0.28] as [number, number], crank: 0.17,
  saddle: [-0.13, 0.93] as [number, number], bars: [0.43, 0.94] as [number, number],
  hip: [-0.12, 0.97] as [number, number], shoulder: [0.24, 1.34] as [number, number],
  thigh: 0.44, shin: 0.45,
} as const;

/**
 * A road bike: the wheels, the frame, the bars, the saddle, the chainring, and the cranks and pedals that the vertex
 * stage turns (life.ts; joint = (side, 3 an arm / 4 a pedal, 0, 1)); the wheels' tyres, rims, hubs and spokes turn
 * about their hubs (joint = (0, 5, the hub's z, 1)). Its rider is life-rider.ts's figure. `pad`: its black shade pad
 * (8 cm by 1.1 m) under it, as until November 6's evening (life.ts ?bikepad=old; the bike now has a soft shade of its
 * own, drawn by life.ts).
 */
export function bikeGeometry(pad = true) {
  const d = new Drawer();
  const B = BIKE_RIG;
  type J = [number, number, number, number];
  const FIXED: J = [0, 0, 0, 0];
  const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a: V3): V3 => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
  /** one triangle of a round surface: each corner its own normal, wound to face them */
  const tri = (pa: V3, na: V3, pb: V3, nb: V3, pc: V3, nc: V3, part: number, j: J) => {
    const f = cross(sub(pb, pa), sub(pc, pa));
    const pts: [V3, V3][] = dot(f, add(add(na, nb), nc)) < 0 ? [[pa, na], [pc, nc], [pb, nb]] : [[pa, na], [pb, nb], [pc, nc]];
    for (const [p, n] of pts) { d.pos.push(...p); d.nrm.push(...n); d.part.push(part); d.joint.push(...j); }
  };
  /** rings of `sides` round a path (each ring a centre, the two axes across it and its half-widths), joined */
  const sweep = (rings: { c: V3; u: V3; v: V3; ru: number; rv: number }[], sides: number, part: number, j: J = FIXED) => {
    const at = (r: (typeof rings)[number], k: number): [V3, V3] => {
      const a = (k / sides) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const p = add(r.c, add(mul(r.u, ca * r.ru), mul(r.v, sa * r.rv)));
      // the ellipse's normal
      return [p, unit(add(mul(r.u, ca / r.ru), mul(r.v, sa / r.rv)))];
    };
    for (let i = 0; i + 1 < rings.length; i++)
      for (let k = 0; k < sides; k++) {
        const [p00, n00] = at(rings[i], k), [p01, n01] = at(rings[i], k + 1), [p10, n10] = at(rings[i + 1], k), [p11, n11] = at(rings[i + 1], k + 1);
        tri(p00, n00, p01, n01, p11, n11, part, j);
        tri(p00, n00, p11, n11, p10, n10, part, j);
      }
  };
  /** a round tube along a path of points (its rings carried along without twisting), radius r or one a point */
  const tube = (path: V3[], r: number | number[], part: number, sides = 10, j: J = FIXED) => {
    const T = path.map((_, i) => unit(sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)])));
    let u = unit(cross(T[0], Math.abs(T[0][0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const rings = path.map((c, i) => {
      u = unit(sub(u, mul(T[i], dot(T[i], u))));
      const rr = typeof r === 'number' ? r : r[i];
      return { c, u, v: cross(T[i], u), ru: rr, rv: rr };
    });
    sweep(rings, sides, part, j);
  };
  /** a path through control points, smoothed (Catmull-Rom, `n` steps a span) */
  const smooth = (P: V3[], n: number): V3[] => {
    const out: V3[] = [];
    for (let i = 0; i + 1 < P.length; i++) {
      const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
      for (let k = 0; k < n; k++) {
        const t = k / n, t2 = t * t, t3 = t2 * t;
        out.push([0, 1, 2].map((c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)) as V3);
      }
    }
    out.push(P[P.length - 1]);
    return out;
  };
  /** a flat disc in a plane x = const, both faces, centre (y, z) */
  const disc = (x: number, cy: number, cz: number, r: number, n: number, part: number, j: J = FIXED) => {
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      const c: V3 = [x, cy, cz], p0: V3 = [x, cy + r * Math.sin(a0), cz + r * Math.cos(a0)], p1: V3 = [x, cy + r * Math.sin(a1), cz + r * Math.cos(a1)];
      tri(c, [1, 0, 0], p0, [1, 0, 0], p1, [1, 0, 0], part, j);
      tri(c, [-1, 0, 0], p0, [-1, 0, 0], p1, [-1, 0, 0], part, j);
    }
  };
  const X: V3 = [1, 0, 0];

  // the wheels: a tyre round in section (25 mm) on an alloy rim, a hub with its flanges, 24 spokes (laced from the
  // flanges, alternately left and right), all turned about the hub by the vertex stage
  const tyreR = 0.0125, rimOut = B.wheelR - 2 * tyreR + 0.004, rimIn = rimOut - 0.026;
  for (const [zc, hubW] of [[B.rearZ, 0.062], [B.frontZ, 0.048]] as const) {
    const j: J = [0, 5, zc, 1];
    const hub: V3 = [0, B.wheelR, zc];
    const radial = (a: number): V3 => [0, Math.sin(a), Math.cos(a)];
    const N = 40;
    const tyreRings = [], rimRings = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, rd = radial(a);
      tyreRings.push({ c: add(hub, mul(rd, B.wheelR - tyreR)), u: rd, v: X, ru: tyreR, rv: tyreR * 0.95 });
      rimRings.push({ c: add(hub, mul(rd, (rimOut + rimIn) / 2)), u: rd, v: X, ru: (rimOut - rimIn) / 2, rv: 0.0095 });
    }
    sweep(tyreRings, 6, BIKE.tyre, j);
    sweep(rimRings, 4, BIKE.alloy, j);
    // the hub's shell and flanges
    tube([[-hubW, B.wheelR, zc], [hubW, B.wheelR, zc]], 0.011, BIKE.alloy, 8, j);
    tube([[-0.024, B.wheelR, zc], [0.024, B.wheelR, zc]], 0.017, BIKE.alloy, 10, j);
    for (const fx of [0.026, -0.026]) disc(fx, B.wheelR, zc, 0.024, 10, BIKE.alloy, j);
    for (let k = 0; k < 24; k++) {
      const side = k % 2 ? 1 : -1;
      const a = (k / 24) * Math.PI * 2;
      // tangent-laced: each spoke leaves the flange a little round from where it meets the rim
      const from = add([side * 0.026, B.wheelR, zc], mul(radial(a + side * 0.5), 0.021));
      const to = add(hub, mul(radial(a), rimIn + 0.002));
      tube([from, to], 0.0011, BIKE.alloy, 3, j);
    }
  }
  // the frame, round tubes: the top tube, the down tube, the seat tube, the head tube, the stays and the fork (the stays
  // out to the hubs' ends), the bottom bracket's shell, the seatpost and the stem
  const head: V3 = [0, 0.84, 0.37], headLo: V3 = [0, 0.72, 0.4], seat: V3 = [0, 0.85, -0.11], bb: V3 = [0, B.bb[1], B.bb[0]];
  const rear = (x: number): V3 => [x, B.wheelR, B.rearZ], front = (x: number): V3 => [x, B.wheelR, B.frontZ];
  tube([seat, head], 0.0175, BIKE.frame);
  tube([headLo, bb], 0.0225, BIKE.frame);
  tube([bb, seat], 0.0175, BIKE.frame);
  tube([add(head, [0, 0.02, -0.006]), add(headLo, [0, -0.025, 0.006])], 0.019, BIKE.frame);
  tube([[-0.036, bb[1], bb[2]], [0.036, bb[1], bb[2]]], 0.021, BIKE.frame);
  for (const x of [1, -1]) {
    tube(smooth([[x * 0.022, bb[1], bb[2] - 0.02], [x * 0.05, B.wheelR + 0.005, -0.25], [x * 0.064, B.wheelR, B.rearZ]], 3), 0.0105, BIKE.frame, 8);
    tube([[x * 0.016, seat[1] - 0.02, seat[2] + 0.004], [x * 0.064, B.wheelR + 0.01, B.rearZ]], 0.008, BIKE.frame, 8);
    // the fork's blades, raked forward at the end
    tube(smooth([[x * 0.022, headLo[1] - 0.03, headLo[2] + 0.005], [x * 0.042, 0.5, 0.455], [x * 0.05, B.wheelR, B.frontZ]], 3), [0.013, 0.0115, 0.0105, 0.0095, 0.0085, 0.008, 0.0075], BIKE.frame, 8);
  }
  tube([[-0.028, headLo[1] - 0.025, headLo[2] + 0.004], [0.028, headLo[1] - 0.025, headLo[2] + 0.004]], 0.016, BIKE.frame, 8);
  tube([add(seat, [0, -0.01, 0]), [0, 0.905, -0.128]], 0.0136, BIKE.alloy, 8);
  tube([add(head, [0, 0.03, -0.004]), [0, 0.94, 0.43]], 0.016, BIKE.alloy, 8);
  // the drop bars: the tops at the stem, out to the corners where his hands are, forward and down round the drops
  // (taped), and the hoods on the front of the bends with the levers below them
  const half: V3[] = [[0.0, 0.94, 0.43], [0.15, 0.94, 0.43], [0.195, 0.941, 0.442], [0.208, 0.943, 0.478], [0.208, 0.938, 0.515], [0.208, 0.905, 0.545],
    [0.208, 0.855, 0.542], [0.208, 0.822, 0.512], [0.208, 0.812, 0.468], [0.208, 0.812, 0.432]];
  const bar = [...half.slice(1).reverse().map((p) => [-p[0], p[1], p[2]] as V3), ...half];
  tube(smooth(bar, 3), 0.0125, BIKE.tape, 8);
  for (const x of [1, -1]) {
    // the hood: a lofted body from the bar's bend forward to its horn
    const hz = [0.482, 0.5, 0.522, 0.542, 0.556, 0.562], hy = [0.951, 0.957, 0.962, 0.966, 0.972, 0.974], hh = [0.014, 0.019, 0.022, 0.022, 0.017, 0.008], hw = [0.014, 0.016, 0.017, 0.016, 0.013, 0.006];
    sweep(hz.map((z, i) => ({ c: [x * 0.208, hy[i], z] as V3, u: [0, 1, 0] as V3, v: X, ru: hh[i], rv: hw[i] })), 8, BIKE.tape);
    // the lever's blade, down in front of the drop
    tube(smooth([[x * 0.208, 0.955, 0.56], [x * 0.208, 0.905, 0.572], [x * 0.206, 0.85, 0.565]], 2), 0.007, BIKE.alloy, 6);
  }
  // the saddle: narrow at the nose, wide at the back, its top flatter than its sides
  const sz = [-0.258, -0.25, -0.232, -0.2, -0.155, -0.11, -0.06, -0.02, -0.006], sw = [0.035, 0.058, 0.07, 0.066, 0.045, 0.028, 0.021, 0.017, 0.006], sh = [0.01, 0.018, 0.022, 0.022, 0.02, 0.018, 0.017, 0.015, 0.006];
  sweep(sz.map((z, i) => ({ c: [0, 0.928 + (z > -0.2 ? (z + 0.2) * 0.02 : 0), z] as V3, u: [0, 1, 0] as V3, v: X, ru: sh[i], rv: sw[i] })), 12, BIKE.tape);
  // the cranks and pedals, turned by the vertex stage (life.ts: joint = (side, 3 the arm or 4 the pedal, 0, 1); an arm
  // is drawn along +z from the bottom bracket and turned about it, a pedal round its spindle and kept level); the
  // chainring on the right. (Until November 6 a rider of boxes sat here: the rider is life-rider.ts's figure now.)
  disc(-0.055, B.bb[1], B.bb[0], 0.1, 36, BIKE.alloy);
  for (const side of [1, -1]) {
    const x0 = side * 0.068, x1 = side * 0.082;
    d.box([Math.min(x0, x1), -0.012, -0.02], [Math.max(x0, x1), 0.012, B.crank + 0.012], BIKE.frame, [side, 3, 0, 1]);
    const p0 = side * 0.085, p1 = side * 0.175;
    d.box([Math.min(p0, p1), -0.011, -0.045], [Math.max(p0, p1), 0.011, 0.045], BIKE.tape, [side, 4, 0, 1]);
  }
  if (pad) d.pad(0.04, 0.55, 0.02, BIKE.shade);
  // every vertex neither on a crank nor on a wheel: joint (0, -1, 0, 0) (fixed); [0, 0, 0, 0] was written for those
  const g = d.geometry(true);
  const j = g.getAttribute('joint') as THREE.BufferAttribute;
  for (let i = 0; i < j.count; i++) if (j.getW(i) === 0) j.setY(i, -1);
  return g;
}

