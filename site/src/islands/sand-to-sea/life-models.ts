// Sand to sea island: the low-poly bodies of the cape's life (life.ts): a small hatchback, a person, a road bike with
// its rider. Drawn here, no third-party model; flat-shaded faces and a part number on every vertex, which the
// materials colour (a car's paint, glass, tyres and lamps; a person's trousers, shoes, shirt, skin and hair) per
// instance. Their own frame: the ground at y 0, facing +z, +x to their left; metres. Each has a dark pad on the ground
// inside its outline (the shade under it).
// The bike is drawn double-sided (its tubes are not wound with care); the car and the people are closed and wound
// outward.
//
// Sizes. The car is the small hatchback the island's rental fleet is mostly made of (a SEAT Ibiza or a VW Polo: 4.06
// to 4.07 m long, 1.78 m wide, 1.44 to 1.45 m high, wheels 0.62 m across on a 2.56 m wheelbase; the makers' figures)
// in about 180 triangles. A person is 1 m tall here (each is scaled to their own height) in about 150. The bike is a
// road bike's (622 mm rims under 25 mm tyres: wheels 0.67 m across; a 1.0 m wheelbase) with its rider in about 400.
import * as THREE from 'three/webgpu';

/** The car's parts (the `part` attribute). */
export const CAR = { paint: 0, glass: 1, black: 2, head: 3, tail: 4, shade: 5 } as const;
/** A person's parts. */
export const BODY = { legs: 0, shoes: 1, shirt: 2, skin: 3, hair: 4, shade: 5 } as const;
/** The bike and rider's parts. */
export const BIKE = { frame: 0, tyre: 1, jersey: 2, shorts: 3, skin: 4, helmet: 5, shoes: 6, shade: 7 } as const;

/** The car's numbers (metres). */
export const CAR_SIZE = { length: 4.07, width: 1.78, height: 1.45, wheelR: 0.31, wheelbase: 2.56 } as const;

type V3 = [number, number, number];

/** A geometry being drawn: flat faces, each with its part and (for the jointed bodies) a joint. */
class Drawer {
  pos: number[] = [];
  nrm: number[] = [];
  part: number[] = [];
  joint: number[] = [];
  /** a convex planar polygon, wound counter-clockwise seen from outside */
  poly(pts: V3[], part: number, joint: [number, number, number, number] = [0, 0, 0, 0]) {
    for (let i = 1; i < pts.length - 1; i++) {
      // (each triangle its own normal: a polygon need not be flat)
      const a = pts[0], b = pts[i], c = pts[i + 1];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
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

/**
 * The hatchback. The side's outline (z along, y up) is two convex pieces, the body under the waist and the glasshouse
 * over it, each pulled in toward the roof (the tumblehome); the windscreen and the hatch's glass are the glasshouse's
 * ends; a lamp pair at each end, the tyres as eight-sided drums, and a dark pad under it all (its shade on the road).
 */
export function carGeometry() {
  const d = new Drawer();
  const L = CAR_SIZE.length / 2, HW = CAR_SIZE.width / 2;
  // the body's half width at a height and a place along it: full to the waist, pulled in 0.17 m by the roof, and the
  // nose and the tail rounded in by 0.13 m (a chamfer at each corner seen from above)
  const hw = (y: number, z = 0) => (y <= 0.96 ? HW : HW - ((y - 0.96) / 0.49) * 0.17) - (Math.abs(z) > L - 0.1 ? 0.13 : 0);
  const lower: [number, number][] = [[-L + 0.02, 0.32], [-L, 0.95], [0.98, 0.97], [L - 0.06, 0.8], [L, 0.36]];
  const upper: [number, number][] = [[-L, 0.95], [-L + 0.3, 1.36], [-1.25, 1.45], [0.25, 1.45], [0.98, 0.97]];
  const side = (outline: [number, number][], part: number) => {
    // the two sides (+x left, -x right), and the skin between them edge by edge
    d.poly(outline.map(([z, y]) => [hw(y, z), y, z] as V3), part);
    d.poly(outline.slice().reverse().map(([z, y]) => [-hw(y, z), y, z] as V3), part);
  };
  side(lower, CAR.paint);
  side(upper, CAR.glass);
  const skin = (a: [number, number], b: [number, number], part: number) =>
    d.poly([[hw(a[1], a[0]), a[1], a[0]], [-hw(a[1], a[0]), a[1], a[0]], [-hw(b[1], b[0]), b[1], b[0]], [hw(b[1], b[0]), b[1], b[0]]], part);
  // round the body: the tail, the bonnet, the nose, the floor
  skin([-L + 0.02, 0.32], [-L, 0.95], CAR.paint);
  skin([0.98, 0.97], [L - 0.06, 0.8], CAR.paint);
  skin([L - 0.06, 0.8], [L, 0.36], CAR.paint);
  skin([L, 0.36], [-L + 0.02, 0.32], CAR.black);
  // round the glasshouse: the hatch's glass, the roof, the windscreen
  skin([-L, 0.95], [-L + 0.3, 1.36], CAR.glass);
  skin([-L + 0.3, 1.36], [-1.25, 1.45], CAR.paint);
  skin([-1.25, 1.45], [0.25, 1.45], CAR.paint);
  skin([0.25, 1.45], [0.98, 0.97], CAR.glass);
  // the lamps, a centimetre proud of their faces: the headlamps on the nose's upper edge, the tail lamps high on the tail
  for (const s of [-1, 1]) {
    const x0 = s * 0.42, x1 = s * 0.7;
    const [a, b] = s > 0 ? [x0, x1] : [x1, x0];
    d.poly([[a, 0.66, L + 0.012], [b, 0.66, L + 0.012], [b, 0.78, L - 0.04], [a, 0.78, L - 0.04]], CAR.head);
    d.poly([[b, 0.78, -L - 0.012], [a, 0.78, -L - 0.012], [a, 0.92, -L - 0.012], [b, 0.92, -L - 0.012]], CAR.tail);
  }
  // the wheels: eight-sided drums at the corners, their faces outward
  const R = CAR_SIZE.wheelR, wb = CAR_SIZE.wheelbase / 2;
  for (const zc of [-wb, wb]) for (const s of [-1, 1]) {
    const xo = s * (HW - 0.02), xi = s * (HW - 0.24);
    const ring: [number, number][] = Array.from({ length: 8 }, (_, k) => [zc + R * Math.cos((k * Math.PI) / 4 + Math.PI / 8), R + R * Math.sin((k * Math.PI) / 4 + Math.PI / 8)]);
    for (let k = 0; k < 8; k++) {
      const [z0, y0] = ring[k], [z1, y1] = ring[(k + 1) % 8];
      const q: V3[] = [[xo, y0, z0], [xo, y1, z1], [xi, y1, z1], [xi, y0, z0]];
      d.poly(s > 0 ? q : q.slice().reverse(), CAR.black);
    }
    const face = ring.map(([z, y]) => [xo, y, z] as V3);
    d.poly(s > 0 ? face.slice().reverse() : face, CAR.black);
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

