// Sand to sea island: the low-poly bodies of the cape's life (life.ts): a small hatchback, a person, a road bike with
// its rider. Drawn here, no third-party model; flat-shaded faces and a part number on every vertex, which the
// materials colour (a car's paint, glass, tyres, trim, lamps, plates and hubs; a person's trousers, shoes, shirt, skin
// and hair) per instance. Their own frame: the ground at y 0, facing +z, +x to their left; metres. Each has a dark pad
// on the ground inside its outline (the shade under it).
// The bike is drawn double-sided (its tubes are not wound with care); the car and the people are closed and wound
// outward.
//
// Sizes. The car is the small hatchback the island's rental fleet is mostly made of (a SEAT Ibiza or a VW Polo: 4.06
// to 4.07 m long, 1.78 m wide, 1.44 to 1.45 m high, wheels 0.62 m across on a 2.56 m wheelbase; the makers' figures)
// in about 860 triangles (THE CAR, at carGeometry). A person is 1 m tall here (each is scaled to their own height) in
// about 150. The bike is a road bike's (622 mm rims under 25 mm tyres: wheels 0.67 m across; a 1.0 m wheelbase) with
// its rider in about 400.
import * as THREE from 'three/webgpu';

/** The car's parts (the `part` attribute): the paint, the glass, the tyres and what is under the car and in its
 *  wheel arches, the head lamps, the tail lamps, the shade pad, the dark plastic trim (the lower bumpers, the grilles,
 *  the strip under the windscreen), the number plates, their EU strip, the hubs. */
export const CAR = { paint: 0, glass: 1, black: 2, head: 3, tail: 4, shade: 5, trim: 6, plate: 7, euro: 8, hub: 9 } as const;
/** A person's parts. */
export const BODY = { legs: 0, shoes: 1, shirt: 2, skin: 3, hair: 4, shade: 5 } as const;
/** The bike and rider's parts. */
export const BIKE = { frame: 0, tyre: 1, jersey: 2, shorts: 3, skin: 4, helmet: 5, shoes: 6, shade: 7 } as const;

/** The car's numbers (metres). */
export const CAR_SIZE = { length: 4.07, width: 1.78, height: 1.45, wheelR: 0.31, wheelbase: 2.56 } as const;

type V3 = [number, number, number];
type V2 = [number, number];

/** A geometry being drawn: flat faces, each with its part and (for the jointed bodies) a joint. */
class Drawer {
  pos: number[] = [];
  nrm: number[] = [];
  part: number[] = [];
  joint: number[] = [];
  /** while set, a triangle of no area is left out (the car's loft, where an arch lifts two rows together) */
  dropFlat = false;
  /** the triangles drawn so far */
  get count() { return this.pos.length / 9; }
  /** a convex planar polygon, wound counter-clockwise seen from outside */
  poly(pts: V3[], part: number, joint: [number, number, number, number] = [0, 0, 0, 0]) {
    for (let i = 1; i < pts.length - 1; i++) {
      // (each triangle its own normal: a polygon need not be flat)
      const a = pts[0], b = pts[i], c = pts[i + 1];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      if (this.dropFlat && Math.hypot(n[0], n[1], n[2]) < 1e-8) continue;
      const m = Math.hypot(n[0], n[1], n[2]) || 1;
      for (const p of [a, b, c]) {
        this.pos.push(...p);
        this.nrm.push(n[0] / m, n[1] / m, n[2] / m);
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
  face(pts: V3[], part: number, out: V3) {
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    this.poly(nx * out[0] + ny * out[1] + nz * out[2] < 0 ? pts.slice().reverse() : pts, part);
  }
  /** a flat face laid out in two dimensions (`at` places a point of it): an outline with holes cut in it, triangulated
   *  by three's ShapeUtils (the outline need not be convex), each triangle turned to face `out` */
  planar(at: (p: V2) => V3, out: V3, outline: V2[], holes: V2[][], part: number) {
    const v2 = (p: V2) => new THREE.Vector2(p[0], p[1]);
    const all = [...outline, ...holes.flat()].map(at);
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(outline.map(v2), holes.map((h) => h.map(v2)))) this.face([all[i], all[j], all[k]], part, out);
  }
  /** every triangle drawn since triangle `from` drawn again on the other side (x to -x), its winding turned */
  mirror(from: number) {
    const to = this.count;
    for (let t = from; t < to; t++) {
      const p = (k: number): V3 => [-this.pos[t * 9 + k * 3], this.pos[t * 9 + k * 3 + 1], this.pos[t * 9 + k * 3 + 2]];
      this.poly([p(0), p(2), p(1)], this.part[t * 3]);
    }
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
 * THE CAR: a five-door hatchback of the rental fleet's size (a Polo, an Ibiza), drawn as a low-poly car is modelled:
 * the body under the waist a loft of cross-sections, the glasshouse over it flat faces, and what sits on a face (a
 * window, a lamp, a plate, a grille) cut into that face as a piece of it, so nothing lies over another face to fight it
 * for the depth or to float off it.
 *  - THE BODY. Cross-sections from the nose to the tail, six points a side: the lower edge (the bumpers' foot, the
 *    sills), the rocker's top, a crease along the doors (the door under it leaning in 2.6 cm to the rocker), the
 *    shoulder (0.89 m out, the widest line: 0.6 m up at the nose, rising to 0.84 at the tail), the waist (the wings' top edge beside the bonnet, then the windows' sill, rising 7.5 cm from the
 *    windscreen's foot to the hatch's) and the bonnet's crease 0.5 m out. Across them the bonnet (crowned 3.5 cm over
 *    its edges, flat at the windscreen) and the floor. The last sections at the nose are drawn in by 3 and 12 cm and
 *    at the tail by 7 (its corners rounded in plan), and each end closes on a flat face. The wheel arches are the
 *    sections over each axle lifted to a circle of 0.37 m (six steps of 30 degrees; a tyre's top 4 cm under it).
 *  - THE GLASSHOUSE. Each side one plane leaning in 0.38 m a metre (0.83 m out at the waist, 0.66 at the roof's edge),
 *    the windscreen (62 degrees from upright) and the hatch's glass (42) each one plane across, the roof three strips (its
 *    edges a 10 cm bevel). The windows are cut from the sides: the A pillar 6.5 cm along the windscreen's edge, the
 *    roof's rail 4.5 cm, the B pillar 10 cm wide 0.6 m behind the screen's top, and the C pillar from the rear door
 *    window's slanted edge to the hatch; the glass of the windscreen and of the hatch inside a frame of paint (the
 *    pillars seen from the ends).
 *  - THE ENDS. At the nose the headlamps in the upper corners and round onto the shoulders for 0.27 m, a
 *    grille between them under the bonnet's edge, a wide intake in the bumper with the number plate on it and a dark
 *    lip under it. At the tail the tail lamps the same way round the corners, the plate on the tailgate between them
 *    in a dark surround, and a dark strip along the bumper's foot. The plates are the EU's (euPlate).
 *  - The door mirrors (their glass facing back), and the wheels: ten-sided tyres (a flat at the ground) 0.2 m wide,
 *    each with a silver hub 0.41 m across (a 16-inch rim) in the face of its sidewall.
 * The dark parts: the lower bumpers, the grille and intake and the strip under the windscreen are plastic trim; the
 * tyres, the floor and the wheel wells (the arches' faces, the tunnel over each wheel) are black.
 */
export function carGeometry() {
  const d = new Drawer();
  d.dropFlat = true;
  const L = CAR_SIZE.length / 2, HW = CAR_SIZE.width / 2, WR = CAR_SIZE.wheelR;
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
      s.cowl ? CAR.trim : CAR.paint,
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
  // the wheels: ten-sided (a flat on the ground), the tyre's tread and its sidewall round the hub
  {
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
  }
  d.mirror(left);

  // ---- across: the bonnet and the tailgate's top, the floor (and the tunnels over the wheels)
  const M = (p: V3): V3 => [-p[0], p[1], p[2]];
  for (let i = 0; i + 1 < S.length; i++) {
    const a = rings[i], b = rings[i + 1], s = span(i);
    if (!s.covered) d.poly([a[5], b[5], M(b[5]), M(a[5])], s.cowl ? CAR.trim : CAR.paint);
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
  // (inside its outline: seen from above the body covers it, from the side it is the dark under the car)
  d.pad(HW - 0.06, L - 0.1, 0.025, CAR.shade);
  return d.geometry(false);
}

/**
 * A person, 1 m tall (scaled to each one's height): legs and shoes jointed at the hip, the arms (sleeve and forearm)
 * at the shoulder, a torso a little narrower at the hips, the neck, the head and the hair over it. The joint
 * attribute: (pivot height, kind 1 a leg and 2 an arm, side +1 left and -1 right, 0).
 */
export function personGeometry() {
  const d = new Drawer();
  const k = 1 / 1.75; // drawn at 1.75 m and scaled to 1
  const s = (v: V3): V3 => [v[0] * k, v[1] * k, v[2] * k];
  const hip = 0.93, shoulder = 1.44;
  for (const side of [1, -1]) {
    const leg: [number, number, number, number] = [hip * k, 1, side, 0];
    const x0 = side * 0.025, x1 = side * 0.16;
    const [xa, xb] = side > 0 ? [x0, x1] : [x1, x0];
    d.box(s([xa, 0.07, -0.075]), s([xb, hip + 0.02, 0.075]), BODY.legs, leg);
    d.box(s([xa, 0, -0.09]), s([xb, 0.07, 0.17]), BODY.shoes, leg);
    const arm: [number, number, number, number] = [shoulder * k, 2, side, 0];
    const a0 = side * 0.2, a1 = side * 0.285;
    const [xc, xd] = side > 0 ? [a0, a1] : [a1, a0];
    d.box(s([xc, 1.13, -0.05]), s([xd, shoulder + 0.03, 0.05]), BODY.shirt, arm);
    d.box(s([xc, 0.8, -0.045]), s([xd, 1.13, 0.045]), BODY.skin, arm);
  }
  // the torso: wider at the shoulders than at the hips
  const T: V3[] = [[0.17, 0.9, 0.11], [0.2, 1.47, 0.11]];
  d.poly([s([-T[0][0], T[0][1], T[0][2]]), s([T[0][0], T[0][1], T[0][2]]), s([T[1][0], T[1][1], T[1][2]]), s([-T[1][0], T[1][1], T[1][2]])], BODY.shirt);
  d.poly([s([T[0][0], T[0][1], -T[0][2]]), s([-T[0][0], T[0][1], -T[0][2]]), s([-T[1][0], T[1][1], -T[1][2]]), s([T[1][0], T[1][1], -T[1][2]])], BODY.shirt);
  for (const side of [1, -1]) {
    const q: V3[] = [[side * T[0][0], T[0][1], T[0][2]], [side * T[0][0], T[0][1], -T[0][2]], [side * T[1][0], T[1][1], -T[1][2]], [side * T[1][0], T[1][1], T[1][2]]];
    d.poly((side > 0 ? q : q.slice().reverse()).map(s), BODY.shirt);
  }
  d.poly([s([-0.2, 1.47, 0.11]), s([0.2, 1.47, 0.11]), s([0.2, 1.47, -0.11]), s([-0.2, 1.47, -0.11])], BODY.shirt);
  d.box(s([-0.05, 1.46, -0.05]), s([0.05, 1.53, 0.05]), BODY.skin);
  d.box(s([-0.095, 1.52, -0.1]), s([0.095, 1.74, 0.115]), BODY.skin);
  d.box(s([-0.105, 1.69, -0.115]), s([0.105, 1.77, 0.1]), BODY.hair);
  d.box(s([-0.1, 1.55, -0.12]), s([0.1, 1.7, -0.08]), BODY.hair);
  d.pad(0.13 * k, 0.13 * k, 0.012, BODY.shade);
  return d.geometry(true);
}

/** The bike's numbers (metres, its own frame): the hubs, the bottom bracket, the saddle and the bars. */
export const BIKE_RIG = {
  wheelR: 0.335, rearZ: -0.5, frontZ: 0.5, bb: [0, 0.28] as [number, number], crank: 0.17,
  saddle: [-0.13, 0.93] as [number, number], bars: [0.43, 0.94] as [number, number],
  hip: [-0.12, 0.97] as [number, number], shoulder: [0.24, 1.34] as [number, number],
  thigh: 0.44, shin: 0.45,
} as const;

/**
 * A road bike and its rider in a racing crouch. The legs are drawn by the vertex stage (life.ts): each a thigh and a
 * shin between the hip, the knee and the pedal, the knee found from the two lengths; here each leg segment is a box
 * along its unit length, with joint = (side, segment 0 thigh / 1 shin, t along 0..1, 1) and its position the offsets
 * across (x, and the sagittal normal in z). Everything else is fixed.
 */
export function bikeGeometry() {
  const d = new Drawer();
  const B = BIKE_RIG;
  /** a tube between two points of the bike's plane (z, y), square, `w` across */
  const tube = (a: [number, number], b: [number, number], w: number, part: number, x = 0) => {
    const dz = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dz, dy) || 1;
    const nz = (-dy / m) * (w / 2), ny = (dz / m) * (w / 2), h = w / 2;
    const p = (q: [number, number], sx: number, sn: number): V3 => [x + sx * h, q[1] + ny * sn, q[0] + nz * sn];
    const A = [p(a, 1, 1), p(a, -1, 1), p(a, -1, -1), p(a, 1, -1)], Bq = [p(b, 1, 1), p(b, -1, 1), p(b, -1, -1), p(b, 1, -1)];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      d.poly([A[i], A[j], Bq[j], Bq[i]], part);
    }
  };
  // the wheels: twelve-sided rings, the tyre black over a pale rim's sidewall
  for (const zc of [B.rearZ, B.frontZ]) {
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      const r0 = B.wheelR, r1 = B.wheelR - 0.045;
      const P = (r: number, a: number, x: number): V3 => [x, B.wheelR + r * Math.sin(a), zc + r * Math.cos(a)];
      for (const x of [0.013, -0.013]) d.poly(x > 0 ? [P(r1, a0, x), P(r0, a0, x), P(r0, a1, x), P(r1, a1, x)] : [P(r1, a1, x), P(r0, a1, x), P(r0, a0, x), P(r1, a0, x)], BIKE.tyre);
      d.poly([P(r0, a0, 0.013), P(r0, a0, -0.013), P(r0, a1, -0.013), P(r0, a1, 0.013)], BIKE.tyre);
    }
  }
  // the frame
  const hub = (z: number): [number, number] => [z, B.wheelR];
  const head: [number, number] = [0.37, 0.84], headLo: [number, number] = [0.4, 0.72], seat: [number, number] = [-0.11, 0.85];
  tube(seat, head, 0.035, BIKE.frame);
  tube(headLo, [B.bb[0], B.bb[1]], 0.045, BIKE.frame);
  tube([B.bb[0], B.bb[1]], seat, 0.035, BIKE.frame);
  for (const x of [0.04, -0.04]) {
    tube([B.bb[0], B.bb[1]], hub(B.rearZ), 0.022, BIKE.frame, x);
    tube(seat, hub(B.rearZ), 0.02, BIKE.frame, x);
    tube(headLo, hub(B.frontZ), 0.025, BIKE.frame, x);
  }
  tube(head, headLo, 0.04, BIKE.frame);
  tube([0.36, 0.88], B.bars, 0.03, BIKE.tyre);
  d.box([-0.21, B.bars[1] - 0.015, B.bars[0] - 0.015], [0.21, B.bars[1] + 0.015, B.bars[0] + 0.015], BIKE.tyre);
  d.box([-0.06, B.saddle[1] - 0.03, B.saddle[0] - 0.12], [0.06, B.saddle[1] + 0.02, B.saddle[0] + 0.12], BIKE.tyre);
  // the rider: hips on the saddle, the back bent low to the bars, the arms down to the hoods, the helmet
  const hip = B.hip, sh = B.shoulder;
  const torso = (a: [number, number], b: [number, number], wA: number, wB: number, depth: number) => {
    const dz = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dz, dy);
    const nz = (-dy / m) * depth, ny = (dz / m) * depth;
    const c = (q: [number, number], w: number, sx: number, sn: number): V3 => [sx * w, q[1] + ny * sn, q[0] + nz * sn];
    const A = [c(a, wA, 1, 1), c(a, wA, -1, 1), c(a, wA, -1, -1), c(a, wA, 1, -1)];
    const Bq = [c(b, wB, 1, 1), c(b, wB, -1, 1), c(b, wB, -1, -1), c(b, wB, 1, -1)];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      d.poly([A[j], A[i], Bq[i], Bq[j]], BIKE.jersey);
    }
    d.poly([Bq[0], Bq[1], Bq[2], Bq[3]].reverse(), BIKE.jersey);
  };
  torso(hip, sh, 0.16, 0.19, 0.11);
  d.box([-0.15, hip[1] - 0.06, hip[0] - 0.12], [0.15, hip[1] + 0.08, hip[0] + 0.1], BIKE.shorts);
  for (const x of [1, -1]) {
    tube(sh, [0.33, 1.06], 0.075, BIKE.jersey, x * 0.19);
    tube([0.33, 1.06], [B.bars[0], B.bars[1] + 0.03], 0.06, BIKE.skin, x * 0.2);
  }
  d.box([-0.075, sh[1] + 0.02, sh[0] + 0.03], [0.075, sh[1] + 0.2, sh[0] + 0.22], BIKE.skin);
  d.box([-0.09, sh[1] + 0.12, sh[0] + 0.0], [0.09, sh[1] + 0.25, sh[0] + 0.26], BIKE.helmet);
  // the legs: a unit box per segment, placed by the vertex stage (joint: side, segment, t, 1)
  for (const side of [1, -1]) for (const seg of [0, 1]) {
    const w = seg === 0 ? 0.07 : 0.055, x = side * 0.1;
    const part = seg === 0 ? BIKE.shorts : BIKE.skin;
    const corner = (t: number, sx: number, sn: number): [V3, [number, number, number, number]] => [[x + sx * w, 0, sn * w], [side, seg, t, 1]];
    const faces: [number, number, number, number][] = [[1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, -1], [1, -1, 1, 1]];
    for (const [sxa, sna, sxb, snb] of faces) {
      const q = [corner(0, sxa, sna), corner(0, sxb, snb), corner(1, sxb, snb), corner(1, sxa, sna)];
      // (the normal is the vertex stage's to turn; the face's own outward one in the leg's frame)
      const nx = (sxa + sxb) / 2, nz = (sna + snb) / 2, m = Math.hypot(nx, nz) || 1;
      for (const tri of [[0, 1, 2], [0, 2, 3]]) for (const i of tri) {
        d.pos.push(...q[i][0]);
        d.nrm.push(nx / m, 0, nz / m);
        d.part.push(part);
        d.joint.push(...q[i][1]);
      }
    }
    // the shoe on the pedal end of the shin
    if (seg === 1) {
      const q: [V3, [number, number, number, number]][] = [
        [[x - 0.045, 0, -0.06], [side, 2, 1, 1]], [[x + 0.045, 0, -0.06], [side, 2, 1, 1]],
        [[x + 0.045, 0, 0.16], [side, 2, 1, 1]], [[x - 0.045, 0, 0.16], [side, 2, 1, 1]],
      ];
      for (const tri of [[0, 2, 1], [0, 3, 2], [0, 1, 2], [0, 2, 3]]) for (const i of tri) {
        d.pos.push(...q[i][0]);
        d.nrm.push(0, 1, 0);
        d.part.push(BIKE.shoes);
        d.joint.push(...q[i][1]);
      }
    }
  }
  d.pad(0.04, 0.55, 0.02, BIKE.shade);
  // every vertex not on a leg: joint (0, -1, 0, 0) (fixed); Drawer wrote [0, 0, 0, 0] for those, so mark them
  const g = d.geometry(true);
  const j = g.getAttribute('joint') as THREE.BufferAttribute;
  for (let i = 0; i < j.count; i++) if (j.getW(i) === 0) j.setY(i, -1);
  return g;
}

