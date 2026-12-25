// The shapes of what people bring, sit on, play with and work with, made in code. +z is the way whoever has it faces.
// Real sizes in metres. Each comes twice: from beside it, and from across the square.
import * as THREE from 'three/webgpu';
import { BIKE } from './person-acts';
import { Kit } from './props';
import { twoWheeler, type Model } from './two-wheels';

type V3 = [number, number, number];
/** Whose colour a painted piece takes: its own, or the first or second colour of the one drawn, darkened by its own. */
const OWN = 0, A = 1, B = 2, LIT = 3, /** alight after dark in its own colour */ LAMP = 4;
export interface Gear { near: THREE.BufferGeometry; far: THREE.BufferGeometry; /** as it is in one's hand, and up to how far away */ hand?: THREE.BufferGeometry; arm: number; /** how far the near one reaches, and any of it at all */ reach: [number, number]; /** a ball round it, for telling whether it is in view */ mid: number; r: number; /** how far off it still throws a shadow */ cast: number }

/** The kit for street furniture, with rounded edges, cloth, and parts that turn as the thing rolls along. */
export class Soft extends Kit {
  private spin: number[] = [];
  private axle: V3 = [0, 0, 0];
  constructor(seg: number, readonly near: boolean) { super(seg); }
  protected override put(g: THREE.BufferGeometry, m: THREE.Matrix4): this {
    super.put(g, m);
    for (let i = 0; i < g.attributes.position.count; i++) this.spin.push(...this.axle);
    return this;
  }
  /** What follows turns round this axle (height, forward) by so much for each metre it goes. */
  override turns(y = 0, z = 0, rate = 0): this { this.axle = [y, z, rate]; return this; }
  dye(hex: number, rough = 0.8, metal = 0): this { return this.paint(hex, rough, metal, A); }
  dye2(hex: number, rough = 0.8, metal = 0): this { return this.paint(hex, rough, metal, B); }
  own(hex: number, rough = 0.7, metal = 0): this { return this.paint(hex, rough, metal, OWN); }
  /** in the first colour, and alight after dark */
  shine(hex: number): this { return this.paint(hex, 0.3, 0, LIT); }

  /** A fruit, of radius r, lying some way over, with the pit its stalk grew from. What lies under it nobody sees, and it is left out. */
  fruit(r: number, x: number, y: number, z: number, over: number, way: number): this {
    const pts = ([[0, 0.80], [0.13, 0.86], [0.36, 0.95], [0.70, 0.76], [0.95, 0.34], [1, -0.08], [0.86, -0.52], [0.5, -0.84]] as const).map(([a, b]) => new THREE.Vector2(a * r, b * r)).reverse();
    return this.put(new THREE.LatheGeometry(pts, 12), new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.sin(way) * over, way, Math.cos(way) * over)).setPosition(x, y, z));
  }
  /** A box with its edges taken off. */
  soft(w: number, h: number, d: number, x: number, y: number, z: number, r = 0.01, rx = 0, ry = 0, rz = 0): this {
    if (!this.near) return this.box(w, h, d, x, y, z, rx, ry, rz);
    const g = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3), P = g.attributes.position, N = g.attributes.normal, half = [w / 2, h / 2, d / 2], e = Math.min(r, w / 2.01, h / 2.01, d / 2.01), v = [0, 0, 0], n = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      for (let c = 0; c < 3; c++) { const u = P.getComponent(i, c); v[c] = Math.sign(u) * (Math.abs(u) > 0.4 ? half[c] : half[c] - e); }
      const q = v.map((u, c) => Math.max(-half[c] + e, Math.min(half[c] - e, u)));
      n.set(v[0] - q[0], v[1] - q[1], v[2] - q[2]).normalize();
      P.setXYZ(i, q[0] + n.x * e, q[1] + n.y * e, q[2] + n.z * e); N.setXYZ(i, n.x, n.y, n.z);
    }
    return this.put(g, new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
  }
  /** A curved sheet: a point for each u and v from 0 to 1. `lap` joins its two sides in u. */
  skin(nu: number, nv: number, f: (u: number, v: number) => V3, lap = false, m = new THREE.Matrix4()): this {
    const p: number[] = [], ix: number[] = [], g = new THREE.BufferGeometry();
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.push(...f(lap && i === nu ? 0 : i / nu, j / nv));
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals();
    if (lap) { const N = g.attributes.normal, n = new THREE.Vector3(), k = new THREE.Vector3(); for (let j = 0; j <= nv; j++) { const a = j * (nu + 1), b = a + nu; n.fromBufferAttribute(N, a).add(k.fromBufferAttribute(N, b)).normalize(); N.setXYZ(a, n.x, n.y, n.z); N.setXYZ(b, n.x, n.y, n.z); } }
    return this.put(g, m);
  }
  /** A long shape drawn from its cross sections: at t from back to front, half width, top and bottom. */
  hull(l: number, f: (t: number) => [half: number, top: number, bottom: number], square = 2, nu = this.near ? 16 : 8, nv = this.near ? 22 : 9): this {
    return this.skin(nu, nv, (u, v) => {
      const a = -u * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), [w, t, b] = f(v), q = 2 / square;
      return [Math.sign(c) * Math.abs(c) ** q * w, (t + b) / 2 + (Math.sign(s) * Math.abs(s) ** q * (t - b)) / 2, (v - 0.5) * l];
    }, true);
  }
  override done(): THREE.BufferGeometry { const g = super.done(), P = g.attributes.position; g.setAttribute('spin', new THREE.Float32BufferAttribute(this.spin, 3)); g.setAttribute('to', new THREE.Float32BufferAttribute(new Float32Array(P.count * 3), 3)); return g; }
}

export const gear = (make: (k: Soft, near: boolean, hand: boolean) => void, near: number, far: number, mid: number, r: number, cast = 40, arm = 0): Gear => {
  const a = new Soft(10, true), b = new Soft(5, false), c = arm ? new Soft(10, true) : null;
  make(a, true, false); make(b, false, false);
  if (c) make(c, true, true);
  return { near: a.done(), far: b.done(), hand: c?.done(), arm, reach: [near, far], mid, r, cast };
};
const arc = (n: number, f: (t: number) => V3): V3[] => Array.from({ length: n + 1 }, (_, i) => f(i / n));
const rnd = (i: number, j = 0): number => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
const TAU = Math.PI * 2, WOOD = 0x8a6440, DARK = 0x17191a, STEEL = 0x9a9fa3, STRAW = 0xc7a768, WHITE = 0xffffff, SEAT = 0.468;

// ------------------------------------------------------------------------------------------------- to sit on and eat at

/** Seats stand so that whoever sits has their hips over the origin. */
const chairs = {
  /** a cafe's: bent metal, slats across */
  chair: () => gear((k, near) => {
    const t = near ? 6 : 3;
    k.own(0x2c3033, 0.45, 0.6);
    for (const x of [-0.19, 0.19]) k.bar([[x, 0, 0.21], [x, SEAT - 0.03, 0.18]], 0.0105, 0.0105, t).bar([[x * 1.04, 0, -0.25], [x, SEAT - 0.02, -0.17], [x, 0.84, -0.27]], 0.0105, 0.0105, t);
    if (near) k.bar([[-0.19, SEAT - 0.03, 0.18], [0.19, SEAT - 0.03, 0.18]], 0.008, 0.008, 5).bar([[-0.19, SEAT - 0.03, -0.17], [0.19, SEAT - 0.03, -0.17]], 0.008, 0.008, 5);
    k.dye(WHITE, 0.55);
    if (near) for (let i = 0; i < 6; i++) k.soft(0.40, 0.014, 0.052, 0, SEAT - 0.012 - Math.abs(i - 2.5) * 0.0015, -0.165 + i * 0.066, 0.006);
    else k.box(0.40, 0.014, 0.38, 0, SEAT - 0.012, 0);
    for (const y of near ? [0.66, 0.735, 0.81] : [0.735]) k.soft(0.40, near ? 0.05 : 0.18, 0.014, 0, y, -0.218 - (y - 0.66) * 0.27, 0.006, -0.26);
  }, 22, 110, 0.45, 0.6),
  /** wood with a woven seat, round the Mediterranean and beyond */
  rush: () => gear((k, near) => {
    k.dye(WHITE, 0.6);
    for (const x of [-0.18, 0.18]) k.bar([[x * 1.08, 0, 0.20], [x * 1.04, SEAT, 0.19]], 0.016, 0.019, near ? 7 : 3).bar([[x, 0, -0.21], [x, SEAT, -0.18], [x * 0.98, 0.90, -0.27]], 0.017, 0.014, near ? 7 : 3);
    for (const y of near ? [0.60, 0.72, 0.84] : [0.72]) k.soft(0.35, near ? 0.055 : 0.2, 0.014, 0, y, -0.205 - (y - 0.6) * 0.22, 0.006, -0.2);
    if (near) for (const y of [0.16, 0.28]) k.bar([[-0.19, y, 0.195], [0.19, y, 0.195]], 0.009, 0.009, 5).bar([[-0.185, y + 0.04, -0.2], [-0.19, y + 0.04, 0.195]], 0.009, 0.009, 5).bar([[0.185, y + 0.04, -0.2], [0.19, y + 0.04, 0.195]], 0.009, 0.009, 5);
    k.own(0xb99a5f, 0.95).soft(0.385, 0.03, 0.385, 0, SEAT - 0.012, 0, 0.014);
  }, 22, 110, 0.45, 0.6),
  /** one piece of plastic */
  plastic: () => gear((k, near) => {
    k.dye(WHITE, 0.42);
    k.skin(near ? 8 : 2, near ? 12 : 4, (u, v) => {
      const x = (u - 0.5) * 2, s = v * 0.92, y = s < 0.42 ? SEAT - 0.004 + 0.012 * x * x - 0.006 * Math.sin((s / 0.42) * Math.PI) : SEAT + (s - 0.42) * 0.86, z = s < 0.42 ? 0.21 - s : -0.21 - (s - 0.42) * 0.26 + 0.035 * x * x;
      return [x * (0.225 - Math.max(0, s - 0.6) * 0.12), y, z];
    });
    for (const x of [-1, 1]) { k.bar([[x * 0.235, 0, 0.235], [x * 0.205, SEAT, 0.195]], 0.02, 0.022, near ? 6 : 3).bar([[x * 0.235, 0, -0.29], [x * 0.2, SEAT, -0.19]], 0.02, 0.022, near ? 6 : 3); if (near) k.bar([[x * 0.215, SEAT, 0.19], [x * 0.245, 0.66, 0.16], [x * 0.25, 0.675, 0.0], [x * 0.215, 0.69, -0.27]], 0.016, 0.018, 6); }
  }, 22, 110, 0.45, 0.6),
  /** a folding one for a camp or a riverbank */
  camp: () => gear((k, near) => {
    k.own(0x3a3e42, 0.45, 0.6);
    for (const x of [-0.27, 0.27]) k.bar([[x, 0.01, 0.24], [x * 0.92, 0.62, -0.26]], 0.010, 0.010, near ? 6 : 3).bar([[x, 0.01, -0.28], [x, 0.62, 0.22]], 0.010, 0.010, near ? 6 : 3).bar([[x * 0.92, 0.5, -0.2], [x * 0.92, 0.92, -0.33]], 0.010, 0.010, near ? 6 : 3);
    k.dye(WHITE, 0.9).skin(near ? 6 : 2, near ? 8 : 3, (u, v) => { const x = (u - 0.5) * 2, s = v * 0.92; return [x * 0.25, (s < 0.44 ? SEAT - 0.02 + 0.045 * x * x : SEAT - 0.02 + (s - 0.44) * 0.92 + 0.03 * x * x), s < 0.44 ? 0.23 - s : -0.21 - (s - 0.44) * 0.26]; });
    k.own(0x24282a, 0.9); for (const x of [-0.285, 0.285]) k.soft(0.06, 0.02, 0.44, x, 0.63, -0.02, 0.008);
  }, 22, 90, 0.45, 0.6),
  /** a long chair by the sea: its back is up, seat 30 cm high */
  lounger: () => gear((k, near) => {
    const frame = (z: number, y: number, l: number, a: number) => { for (const x of [-0.3, 0.3]) k.soft(0.04, 0.05, l, x, y, z, 0.01, a); };
    k.own(0xd9d6cc, 0.5); frame(0.52, 0.255, 1.36, 0); frame(-0.43, 0.49, 0.74, 0.73);
    for (const z of [1.08, 0.0]) for (const x of [-0.28, 0.28]) k.soft(0.04, 0.26, 0.04, x, 0.12, z, 0.01);
    if (near) k.bar([[-0.28, 0.26, -0.62], [-0.28, 0.02, -0.42]], 0.014, 0.014, 5).bar([[0.28, 0.26, -0.62], [0.28, 0.02, -0.42]], 0.014, 0.014, 5);
    k.dye(WHITE, 0.9).soft(0.62, 0.05, 1.34, 0, 0.29, 0.53, 0.022).soft(0.62, 0.05, 0.76, 0, 0.525, -0.405, 0.022, 0.73);
    if (near) k.dye2(WHITE, 0.95).soft(0.42, 0.07, 0.2, 0, 0.77, -0.60, 0.03, 0.73);
  }, 30, 220, 0.4, 1.3, 60),
};

const tables = {
  bistro: () => gear((k, near) => {
    k.own(0x24282a, 0.45, 0.6).turned([[0.21, 0], [0.2, 0.02], [0.05, 0.045], [0.026, 0.08], [0.022, 0.70], [0.06, 0.72]], 0, 0, near ? 14 : 5);
    k.dye(WHITE, 0.35).turned([[0, 0.72], [0.335, 0.72], [0.345, 0.73], [0.345, 0.74], [0.337, 0.747], [0, 0.747]], 0, 0, near ? 28 : 9);
  }, 25, 120, 0.4, 0.6),
  wood: () => gear((k, near) => {
    k.dye(WHITE, 0.6); for (const x of [-0.34, 0.34]) for (const z of [-0.34, 0.34]) k.soft(0.05, 0.71, 0.05, x, 0.355, z, 0.008);
    k.soft(0.70, 0.07, 0.70, 0, 0.67, 0, 0.01);
    if (near) for (let i = 0; i < 5; i++) k.soft(0.158, 0.026, 0.80, (i - 2) * 0.16, 0.733, 0, 0.005); else k.box(0.8, 0.026, 0.8, 0, 0.733, 0);
  }, 25, 120, 0.4, 0.7),
  /** a cloth over it, hanging in folds at the corners */
  cloth: () => gear((k, near) => {
    k.own(WOOD, 0.6); for (const x of [-0.33, 0.33]) for (const z of [-0.33, 0.33]) k.box(0.05, 0.72, 0.05, x, 0.36, z);
    const n = near ? 14 : 3;
    k.dye(WHITE, 0.9).skin(n, n, (u, v) => { const x = (u - 0.5) * 1.28, z = (v - 0.5) * 1.28, e = (a: number) => Math.max(0, Math.abs(a) - 0.4), ox = e(x), oz = e(z), d = Math.max(ox, oz), c = Math.min(ox, oz); return [Math.sign(x) * (Math.min(0.405, Math.abs(x)) + c * 0.18 + d * 0.05), 0.748 - d, Math.sign(z) * (Math.min(0.405, Math.abs(z)) + c * 0.18 + d * 0.05)]; });
    if (near) k.dye2(WHITE, 0.9).skin(6, 6, (u, v) => { const x = (u - 0.5) * 0.78, z = (v - 0.5) * 0.78; return [(x + z) * 0.5, 0.7505, (z - x) * 0.5]; });
  }, 25, 120, 0.4, 0.7),
};

/** In front of one who eats: hips to the table's edge is 26 cm. Its origin is on the table top. */
const plate = () => gear((k) => {
  k.own(0xe9e7e0, 0.3).turned([[0, 0.004], [0.075, 0.004], [0.115, 0.016], [0.118, 0.019], [0.075, 0.009], [0, 0.009]], 0, 0, 18);
  k.own(0x9a5a2c, 0.8).ball(0.05, 0.024, 0.04, -0.02, 0.012, 0.01, 8).own(0x4d7a2c, 0.8).ball(0.04, 0.02, 0.035, 0.035, 0.012, -0.015, 8).own(0xb8391f, 0.6).ball(0.018, 0.018, 0.018, 0.01, 0.02, 0.045, 6);
  k.own(STEEL, 0.25, 0.8).soft(0.014, 0.004, 0.19, 0.15, 0.004, 0, 0.002).soft(0.018, 0.004, 0.18, -0.15, 0.004, 0, 0.002);
}, 14, 26, 0, 0.2, 0);
/** Its origin is where a hand closes round it, 5 cm above its foot. */
const cup = () => gear((k) => { k.dye(WHITE, 0.3).turned([[0, -0.05], [0.028, -0.05], [0.032, -0.045], [0.04, 0.03], [0.041, 0.045], [0.037, 0.045], [0.034, 0.03], [0, 0.028]], 0, 0, 14).own(0x2a1408, 0.2).turned([[0.035, 0.034], [0, 0.034]], 0, 0, 12); }, 14, 26, 0, 0.1, 0);
const glass = () => gear((k) => { k.dye(WHITE, 0.08).turned([[0, -0.05], [0.028, -0.05], [0.036, 0.075], [0.033, 0.075], [0.03, 0.04], [0, 0.04]], 0, 0, 14); }, 14, 26, 0, 0.1, 0);
const bottle = () => gear((k) => { k.dye(WHITE, 0.15).turned([[0, 0], [0.036, 0], [0.038, 0.01], [0.038, 0.17], [0.03, 0.205], [0.014, 0.24], [0.013, 0.29], [0.016, 0.292], [0.016, 0.305], [0, 0.306]], 0, 0, 12).dye2(WHITE, 0.6).turned([[0.0387, 0.06], [0.0387, 0.14]], 0, 0, 12); }, 14, 28, 0.15, 0.2, 0);

// ------------------------------------------------------------------------------------------------------------ for shade

/** Eight panels on ribs, two colours turn about, with a short valance. */
const canopy = (k: Soft, near: boolean, r: number, y: number, drop: number, sides: number, valance: number, m = new THREE.Matrix4()): void => {
  for (let i = 0; i < sides; i++) {
    if (i % 2) k.dye2(WHITE, 0.92); else k.dye(WHITE, 0.92);
    const a0 = (i / sides) * TAU, a1 = ((i + 1) / sides) * TAU;
    // cloth hangs in a little between the ribs and from top to edge
    k.skin(near ? 4 : 1, near ? 4 : 1, (u, v) => { const a = a0 + (a1 - a0) * u, w = 1 - (1 - Math.cos((a1 - a0) / 2)) * Math.sin(u * Math.PI) * 1.0, d = Math.sin(v * Math.PI) * 0.05 * r; return [Math.sin(a) * r * v * w, y - drop * v - d - Math.sin(u * Math.PI) * v * 0.02 * r, Math.cos(a) * r * v * w]; }, false, m);
    if (valance) k.skin(near ? 4 : 1, 1, (u, v) => { const a = a0 + (a1 - a0) * u, w = r * (1 - (1 - Math.cos((a1 - a0) / 2)) * Math.sin(u * Math.PI)); return [Math.sin(a) * w, y - drop - v * valance - Math.sin(u * Math.PI) * 0.02 * r, Math.cos(a) * w]; }, false, m);
  }
};
const shades = {
  /** over a cafe table */
  parasol: () => gear((k, near) => {
    canopy(k, near, 1.35, 2.62, 0.42, 8, 0.12);
    k.own(WOOD, 0.6).bar([[0, 0, 0], [0, 2.68, 0]], 0.022, 0.02, near ? 8 : 4).own(0x6d6f70, 0.8).turned([[0.27, 0], [0.27, 0.06], [0.05, 0.08], [0.035, 0.3]], 0, 0, near ? 14 : 5);
    if (near) { k.own(WOOD, 0.6); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; k.bar([[0, 2.58, 0], [Math.sin(a) * 1.33, 2.19, Math.cos(a) * 1.33]], 0.008, 0.006, 4).bar([[0, 2.12, 0], [Math.sin(a) * 0.7, 2.375, Math.cos(a) * 0.7]], 0.006, 0.006, 4); } }
  }, 40, 500, 1.6, 1.8, 90),
  /** on a beach, stuck in the sand and leaned to the sun */
  umbrella: () => gear((k, near) => {
    const m = new THREE.Matrix4().makeTranslation(0, 1.25, 0).multiply(new THREE.Matrix4().makeRotationX(0.30)).multiply(new THREE.Matrix4().makeTranslation(0, -1.25, 0));
    canopy(k, near, 0.98, 1.98, 0.36, 8, 0.07, m);
    const top = new THREE.Vector3(0, 2.02, 0).applyMatrix4(m), rib = (x: number, y: number, z: number): V3 => new THREE.Vector3(x, y, z).applyMatrix4(m).toArray();
    k.own(0xdcdcd6, 0.4, 0.3).bar([[0, -0.2, 0], [0, 1.25, 0], top.toArray()], 0.013, 0.012, near ? 7 : 3);
    if (near) for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; k.bar([rib(0, 1.95, 0), rib(Math.sin(a) * 0.96, 1.615, Math.cos(a) * 0.96)], 0.004, 0.004, 4); }
  }, 40, 500, 1.3, 1.5, 90),
  /** straw on a post, as resorts have */
  thatch: () => gear((k, near) => {
    k.own(0x6f5537, 0.9).bar([[0, -0.1, 0], [0, 2.3, 0]], 0.05, 0.04, near ? 8 : 4);
    k.own(0xa58a55, 1);
    for (const [r, y, d] of [[1.35, 2.42, 0.55], [0.95, 2.56, 0.42], [0.5, 2.68, 0.28]]) k.skin(near ? 26 : 8, near ? 3 : 1, (u, v) => { const a = u * TAU, q = 1 + (v > 0.9 && near ? (rnd(Math.round(u * 26), r) - 0.5) * 0.10 : 0); return [Math.sin(a) * r * v * q, y - d * v * v * 0.8 - d * v * 0.35, Math.cos(a) * r * v * q]; }, true);
  }, 40, 500, 1.7, 1.7, 90),
  /** low, for somebody who sells what lies beside it */
  tent: () => gear((k, near) => {
    // a dome over two bent poles, its door toward +z
    const n = near ? 18 : 8, w = 1.25, d = 1.05, h = 1.18, at = (u: number, v: number, g = 1): V3 => { const a = u * TAU, r = Math.cos((v * Math.PI) / 2) ** 0.62, q = 1 / Math.max(Math.abs(Math.cos(a)) ** 1.0 + 0.0, Math.abs(Math.sin(a)), 0.72); return [Math.sin(a) * w * r * q * 0.86 * g, Math.sin((v * Math.PI) / 2) * h * g, Math.cos(a) * d * r * q * 0.86 * g]; };
    k.dye(WHITE, 0.75).skin(n * 2, near ? 8 : 4, (u, v) => at(u, v), true);
    k.dye2(WHITE, 0.75).skin(near ? 8 : 3, near ? 6 : 3, (u, v) => at(((u - 0.5) * 0.19 * (1 - v * 0.35) + 1) % 1, v * 0.72, 1.012));
    if (near) { k.own(0x2b2e30, 0.4, 0.4); for (const s of [1, -1]) k.bar(arc(16, (t) => { const a = (t - 0.5) * Math.PI, q = Math.sin(a), c = Math.cos(a); return [q * w * 1.0, c * h * 1.012, q * d * 1.0 * s]; }), 0.006, 0.006, 5); }
  }, 35, 400, 0.6, 1.6, 80),
};

// ------------------------------------------------------------------------------------------------------- on the ground

const cloths = {
  /** lies with its long side along z */
  towel: () => gear((k, near) => {
    const f = (u: number, v: number): V3 => { const x = (u - 0.5) * 0.86, z = (v - 0.5) * 1.78; return [x + 0.012 * Math.sin(z * 5), 0.016 + 0.010 * Math.sin(x * 9 + z * 6) * Math.sin(z * 11) + (Math.abs(u - 0.5) > 0.49 || Math.abs(v - 0.5) > 0.49 ? -0.012 : 0), z]; };
    const n = near ? 8 : 1;
    [[0, 0.06, 0], [0.06, 0.10, 1], [0.10, 0.14, 0], [0.14, 0.86, 1], [0.86, 0.9, 0], [0.9, 0.94, 1], [0.94, 1, 0]].forEach(([a, b, c]) => { if (c) k.dye(WHITE, 0.98); else k.dye2(WHITE, 0.98); k.skin(n, near ? Math.max(1, Math.round((b - a) * 20)) : 1, (u, v) => f(u, a + (b - a) * (1 - v))); });
  }, 30, 200, 0, 1, 0),
  /** two metres square, checked */
  blanket: () => gear((k, near) => {
    const n = near ? 10 : 4, f = (x: number, z: number): V3 => [x, 0.014 + 0.012 * Math.sin(x * 5 + 1) * Math.sin(z * 4.3) + (Math.max(Math.abs(x), Math.abs(z)) > 0.99 ? -0.012 : 0), z];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const c = (i % 2) + (j % 2); if (c === 0) k.dye(WHITE, 0.98); else if (c === 1) k.dye(0xb0b0b0, 0.98); else k.dye2(WHITE, 0.98); const s = 2 / n; k.skin(1, 1, (u, v) => f(-1 + (i + u) * s, -1 + (j + 1 - v) * s)); }
  }, 30, 200, 0, 1.5, 0),
  /** a prayer or straw mat */
  mat: () => gear((k) => { k.dye(WHITE, 0.98).soft(0.72, 0.012, 1.15, 0, 0.007, 0, 0.005).dye2(WHITE, 0.98).soft(0.56, 0.004, 0.92, 0, 0.0135, 0, 0.002).dye(WHITE, 0.98).soft(0.40, 0.003, 0.60, 0, 0.0155, 0.04, 0.001); }, 25, 90, 0, 0.7, 0),
};
export const weave = (k: Soft, r0: number, r1: number, h: number, near: boolean, y = 0, x = 0, z = 0): void => {
  k.turned(near ? [[0, y + 0.008], [r0, y], ...Array.from({ length: 9 }, (_, i): [number, number] => [r0 + (r1 - r0) * (i / 8) + (i % 2 ? 0.006 : 0), y + 0.01 + (h - 0.01) * (i / 8)]), [r1 + 0.012, y + h], [r1 + 0.012, y + h + 0.014], [r1 - 0.004, y + h + 0.012], [r1 - 0.012, y + h * 0.6], [0, y + h * 0.55]] : [[r0, y], [r1, y + h], [r1 - 0.01, y + h], [0, y + h * 0.55]], x, z, near ? 18 : 7);
};
/** Round things in a heap in a tray. */
export const heap = (k: Soft, near: boolean, w: number, d: number, y: number, x: number, z: number, r: number, seed: number, hues: number[], tall = 0.12, hand = false): void => {
  if (!near) { hues.slice(0, 1).forEach((h) => k.own(h, 0.7).ball(w / 2, tall + r * 0.6, d / 2, x, y, z, 6, 0, Math.PI / 2)); return; }
  const n = Math.max(1, Math.floor(w / (r * 1.8))), m = Math.max(1, Math.floor(d / (r * 1.8)));
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const u = ((i + 0.5) / n - 0.5) * 2, v = ((j + 0.5) / m - 0.5) * 2, up = tall * Math.max(0, 1 - Math.max(u * u, v * v)), q = r * (0.88 + 0.24 * rnd(i * 13 + j, seed));
    const at: V3 = [x + (u * w) / 2 * 0.92 + (rnd(i, j + seed) - 0.5) * r * 0.5, y + up + r * 0.5 + (rnd(j, i + seed) - 0.5) * r * 0.5, z + (v * d) / 2 * 0.92 + (rnd(i + 9, j + seed) - 0.5) * r * 0.5];
    const hue = hues[Math.floor(rnd(i * 7 + j * 3, seed + 1) * hues.length)];
    if (!hand) { k.own(hue, 0.55).ball(q, q * 0.95, q, ...at, 6); continue; }
    // no two quite of one colour: some riper, some paler
    const ripe = new THREE.Color(hue).offsetHSL((rnd(i, j * 3 + seed) - 0.5) * 0.035, (rnd(j, i * 3 + seed) - 0.5) * 0.12, (rnd(i * 5, j + seed) - 0.5) * 0.09).getHex(), over = rnd(i * 3, j + seed) * 0.9, way = rnd(i, j * 5 + seed) * TAU;
    k.own(ripe, 0.42).fruit(q, ...at, over, way);
  }
};
const carried = {
  basket: () => gear((k, near) => { k.own(STRAW, 0.95); weave(k, 0.15, 0.19, 0.2, near); if (near) k.own(0x9a7a42, 0.95).bar(arc(12, (t) => [Math.cos(t * Math.PI) * 0.19, 0.2 + Math.sin(t * Math.PI) * 0.2, 0]), 0.01, 0.01, 6).dye(WHITE, 0.95).skin(6, 6, (u, v) => { const x = (u - 0.5) * 0.34, z = (v - 0.5) * 0.34, r = Math.hypot(x, z); return [x, 0.215 - r * r * 1.2 + 0.012 * Math.sin(x * 30) * Math.cos(z * 24), z]; }); }, 22, 90, 0.15, 0.4, 25),
  /** wide and full, for a head or a hip; its origin is its foot */
  load: () => gear((k, near) => { k.own(0xb08d50, 0.95); weave(k, 0.16, 0.29, 0.13, near); heap(k, near, 0.42, 0.42, 0.1, 0, 0, 0.045, 5, [0x7a9a32, 0xc98f1e, 0xb5451f], 0.07); }, 25, 110, 0.1, 0.4, 25),
  bundle: () => gear((k, near) => { k.dye(WHITE, 0.95).ball(0.25, 0.17, 0.22, 0, 0.16, 0, near ? 14 : 6); if (near) k.dye2(WHITE, 0.95).ball(0.06, 0.05, 0.05, 0.02, 0.335, 0, 8).skin(4, 4, (u, v) => [(u - 0.5) * 0.12 + 0.05, 0.33 + v * 0.09, (u - 0.5) * 0.05 + 0.02 * Math.sin(v * 6)]); }, 25, 110, 0.15, 0.4, 25),
  sack: () => gear((k, near) => { k.own(0xa08a62, 0.98).hull(0.72, (t) => { const e = Math.sin(Math.PI * Math.min(1, t * 1.08 + 0.02)) ** 0.35; return [0.17 * e, 0.13 * e, -0.12 * e]; }, 2.6, near ? 12 : 6, near ? 14 : 5); }, 25, 110, 0, 0.5, 25),
  cooler: () => gear((k, near) => { k.dye(WHITE, 0.45).soft(0.46, 0.26, 0.30, 0, 0.14, 0, 0.025).own(0xe9e9e4, 0.45).soft(0.48, 0.07, 0.32, 0, 0.305, 0, 0.02); if (near) k.own(0xd9d9d2, 0.5).bar([[-0.245, 0.27, 0], [-0.25, 0.39, 0], [0.25, 0.39, 0], [0.245, 0.27, 0]], 0.012, 0.012, 6); }, 25, 90, 0.2, 0.4, 25),
  bag: () => gear((k, near) => { k.dye(WHITE, 0.9).hull(0.24, (t) => { const e = Math.sin(Math.PI * Math.min(0.998, Math.max(0.002, t))) ** 0.3; return [0.17 * e, 0.27 + 0.03 * e, 0.06 * (1 - e)]; }, 3.4, near ? 12 : 6, near ? 8 : 3); if (near) k.dye2(WHITE, 0.9).bar(arc(8, (t) => [Math.cos(t * Math.PI) * 0.1, 0.29 + Math.sin(t * Math.PI) * 0.16, 0.05]), 0.008, 0.008, 5).bar(arc(8, (t) => [Math.cos(t * Math.PI) * 0.1, 0.29 + Math.sin(t * Math.PI) * 0.1, -0.06]), 0.008, 0.008, 5); }, 20, 70, 0.15, 0.4, 20),
  bucket: () => gear((k, near) => { k.dye(WHITE, 0.45).turned([[0, 0.006], [0.075, 0], [0.10, 0.19], [0.108, 0.19], [0.108, 0.2], [0.094, 0.2], [0.075, 0.02]], 0, 0, near ? 16 : 6); if (near) k.own(WHITE, 0.5).bar(arc(10, (t) => [Math.cos(t * Math.PI) * 0.104, 0.19 + Math.sin(t * Math.PI) * 0.03, Math.sin(t * Math.PI) * 0.1]), 0.004, 0.004, 5); }, 18, 60, 0.1, 0.2, 15),
  castle: () => gear((k, near) => { k.own(0xffffff, 1).dye(WHITE, 1); for (const [x, z, s] of [[0, 0, 1.3], [0.22, 0.05, 0.9], [-0.2, 0.08, 0.9], [0.05, 0.24, 0.8]]) k.turned([[0.12 * s, 0], [0.085 * s, 0.17 * s], [0.08 * s, 0.18 * s], [0, 0.182 * s]], x, z, near ? 12 : 6); k.ball(0.42, 0.06, 0.36, 0.02, 0, 0.06, near ? 14 : 6, 0, Math.PI / 2); }, 18, 60, 0.1, 0.5, 15),
};

// ------------------------------------------------------------------------------------------------- held: each says where

const held = {
  /** the butt at the origin, tip along +z: 2.7 m, its reel under it where the left hand goes */
  rod: () => gear((k, near) => {
    k.own(0xa9835a, 0.85).bar([[0, 0, 0], [0, 0, 0.13]], 0.014, 0.014, near ? 8 : 4).bar([[0, 0, 0.17], [0, 0, 0.36]], 0.0135, 0.0125, near ? 8 : 4).own(DARK, 0.35).bar([[0, 0, 0.13], [0, 0, 0.17]], 0.012, 0.012, 6);
    k.dye(WHITE, 0.3).bar(arc(near ? 10 : 3, (t) => [0, 0.10 * t * t * -1, 0.36 + 2.34 * t]), 0.0065, 0.0016, near ? 6 : 3);
    if (near) { k.own(0x505559, 0.3, 0.8).ball(0.024, 0.024, 0.03, 0, -0.07, 0.24, 10).bar([[0, -0.012, 0.24], [0, -0.06, 0.24]], 0.006, 0.006, 5).bar([[0.02, -0.07, 0.24], [0.06, -0.07, 0.24]], 0.004, 0.004, 5).own(DARK, 0.5).ball(0.012, 0.012, 0.012, 0.075, -0.07, 0.24, 6); k.own(STEEL, 0.3, 0.8); for (const t of [0.15, 0.35, 0.55, 0.75, 0.92]) k.ring(0.010 * (1.2 - t), 0.0012, 0, -0.10 * t * t - 0.012 * (1.2 - t), 0.36 + 2.34 * t, 8); }
  }, 22, 70, 0, 2.8, 25),
  /** one metre along +z, stretched to fit */
  line: () => gear((k) => { k.own(0xe8edf0, 0.2).bar([[0, 0, 0], [0, 0, 1]], 0.0016, 0.0016, 3); }, 20, 45, 0, 20, 0),
  float: () => gear((k) => { k.own(0xc92a1c, 0.35).turned([[0, 0], [0.018, 0.018], [0.02, 0.03]], 0, 0, 8).own(0xeeeeea, 0.35).turned([[0.02, 0.03], [0.012, 0.045], [0.003, 0.05], [0.003, 0.09], [0, 0.09]], 0, 0, 8); }, 20, 50, 0, 0.1, 0),
  /** long tools run from their butt along +z to the head */
  hoe: () => gear((k, near) => { k.own(0x9c7a4e, 0.8).bar([[0, 0, 0], [0, 0, 1.38]], 0.0165, 0.0165, near ? 8 : 4).own(0x4a4a48, 0.55, 0.6).soft(0.17, 0.20, 0.006, 0, -0.09, 1.39, 0.003, 0.12).bar([[0, 0, 1.35], [0, 0.012, 1.42]], 0.022, 0.02, 6); }, 25, 90, 0, 1.5, 30),
  spade: () => gear((k, near) => { k.own(0x9c7a4e, 0.8).bar([[0, 0, 0.02], [0, 0, 0.74]], 0.017, 0.017, near ? 8 : 4).own(0x2a2c2d, 0.6).bar([[-0.055, 0, 0], [0.055, 0, 0]], 0.014, 0.014, 6).own(0x5a5c5c, 0.5, 0.7).skin(4, 5, (u, v) => { const x = (u - 0.5) * 2; return [x * 0.095 * (v > 0.75 ? 1 - (v - 0.75) * 1.6 : 1), 0.018 * x * x - 0.01, 0.72 + v * 0.28]; }); }, 25, 90, 0, 1, 30),
  broom: () => gear((k, near) => { k.own(0xa8804e, 0.8).bar([[0, 0, 0], [0, 0, 1.24]], 0.0125, 0.0125, near ? 8 : 4).own(STRAW, 1).hull(0.34, (t) => [0.05 + 0.10 * (1 - t) * 0 + 0.09 * t, 0.028 + 0.012 * t, -0.028 - 0.012 * t], 3, near ? 12 : 6, 4); }, 25, 90, 0, 1.5, 30),
  /** held at the origin, down to the ground along −y */
  stick: () => gear((k, near) => { k.own(DARK, 0.8).bar([[0, -0.065, 0], [0, 0.06, 0]], 0.0155, 0.017, near ? 8 : 4).dye(WHITE, 0.35, 0.4).bar([[0, -0.065, 0], [0, -1.10, 0]], 0.0085, 0.006, near ? 6 : 3).own(DARK, 0.6).turned([[0.004, -1.085], [0.028, -1.07], [0.026, -1.064], [0.006, -1.06]], 0, 0, near ? 10 : 5); }, 22, 80, -0.5, 0.8, 25),
  /** a walking staff or crook, the hand at the origin */
  crook: () => gear((k, near) => { k.own(0x6d4f30, 0.85).bar([[0, -1.05, 0], [0, 0, 0.004], [0, 0.38, 0]], 0.016, 0.014, near ? 7 : 4); if (near) k.bar(arc(10, (t) => [0, 0.38 + Math.sin(t * 3.6) * 0.07, 0.07 - Math.cos(t * 3.6) * 0.07]), 0.013, 0.01, 6); }, 22, 80, -0.4, 1, 25),
  /** the shaft from its top grip along +z, a blade at the end */
  paddle: () => gear((k, near) => { k.own(DARK, 0.4).bar([[0, 0, 0], [0, 0, 1.55]], 0.0145, 0.014, near ? 8 : 4).bar([[-0.05, 0, 0], [0.05, 0, 0]], 0.015, 0.015, 6).dye(WHITE, 0.4).hull(3.95, (t) => { const q = (t - 0.893) / 0.107; return q < 0 ? [0.0001, 0.0001, 0] : [0.10 * Math.sin(Math.PI * Math.min(1, q * 0.93 + 0.05)) ** 0.5, 0.009, -0.009]; }, 2, 8, near ? 60 : 24); }, 30, 130, 0, 2, 30),
  /** two blades, its middle at the origin, along x */
  oar: () => gear((k, near) => { k.own(DARK, 0.4).bar([[-1.08, 0, 0], [1.08, 0, 0]], 0.0145, 0.0145, near ? 8 : 4).dye(WHITE, 0.4); for (const q of [-1, 1]) k.skin(near ? 8 : 3, near ? 8 : 3, (u, v) => { const a = v; return [q * (0.72 + 0.44 * a), (u - 0.5) * 0.18 * Math.sin(Math.PI * (a * 0.88 + 0.08)) ** 0.5, 0.02 * Math.sin(u * Math.PI)]; }); }, 30, 130, 0, 1.3, 30),
  racket: () => gear((k, near) => { k.own(DARK, 0.7).bar([[0, 0, -0.10], [0, 0, 0.1]], 0.016, 0.015, near ? 8 : 4).dye(WHITE, 0.35).bar([[0, 0, 0.1], [-0.03, 0, 0.22]], 0.010, 0.009, 5).bar([[0, 0, 0.1], [0.03, 0, 0.22]], 0.010, 0.009, 5).bar(arc(near ? 18 : 8, (t) => [Math.sin(t * TAU) * 0.13, 0, 0.39 - Math.cos(t * TAU) * 0.17]), 0.0095, 0.0095, near ? 6 : 3); if (near) { k.own(0xe8e6d8, 0.6); for (let i = -4; i <= 4; i++) { const x = i * 0.026, e = Math.sqrt(1 - (x / 0.13) ** 2) * 0.165, y = i * 0.034, f = Math.sqrt(1 - (y / 0.17) ** 2) * 0.125; k.bar([[x, 0, 0.39 - e], [x, 0, 0.39 + e]], 0.0008, 0.0008, 3).bar([[-f, 0, 0.39 + y], [f, 0, 0.39 + y]], 0.0008, 0.0008, 3); } } }, 22, 60, 0, 0.6, 20),
  club: () => gear((k, near) => { k.own(DARK, 0.7).bar([[0, 0, -0.02], [0, 0, 0.26]], 0.013, 0.011, near ? 7 : 3).own(STEEL, 0.2, 0.9).bar([[0, 0, 0.26], [0, 0, 0.98]], 0.006, 0.005, near ? 6 : 3).soft(0.028, 0.045, 0.085, 0, -0.02, 1.0, 0.008); }, 22, 60, 0, 1, 20),
  /** its neck runs toward +x, its face toward +z, its middle at the origin */
  guitar: () => gear((k, near) => {
    k.dye(WHITE, 0.3).skin(near ? 26 : 10, 1, (u, v) => { const a = u * TAU, w = Math.cos(a), r = 0.19 - 0.035 * w - 0.035 * Math.cos(2 * a - 0.0) * -1; return [Math.cos(a) * r * 1.25 - 0.06, Math.sin(a) * (0.17 - 0.025 * w - 0.03 * Math.cos(2 * a)), v ? 0.05 : -0.05]; }, true);
    for (const z of [-0.05, 0.05]) k.skin(near ? 26 : 10, 1, (u, v) => { const a = (z > 0 ? 1 : -1) * -u * TAU, w = Math.cos(a), r = 0.19 - 0.035 * w + 0.035 * Math.cos(2 * a); return [(Math.cos(a) * r * 1.25) * v - 0.06, Math.sin(a) * (0.17 - 0.025 * w - 0.03 * Math.cos(2 * a)) * v, z]; }, true);
    k.own(0x1a0f08, 0.5).plate(0.048, near ? 16 : 6, 0.003, 0.02, 0, 0.0515).own(0x2c1a10, 0.5).soft(0.50, 0.052, 0.022, 0.39, 0, 0.05, 0.006).soft(0.17, 0.07, 0.016, 0.70, 0, 0.04, 0.005).soft(0.03, 0.14, 0.012, -0.16, 0, 0.055, 0.003);
    if (near) { k.own(0xd9d4c4, 0.3, 0.5); for (let i = 0; i < 6; i++) k.bar([[-0.16, (i - 2.5) * 0.009, 0.066], [0.64, (i - 2.5) * 0.007, 0.064]], 0.0007, 0.0007, 3); }
  }, 22, 70, 0, 0.9, 20),
  /** open, its spine at the origin, read from −z looking down +z */
  book: () => gear((k) => { for (const q of [-1, 1]) k.dye(WHITE, 0.6).soft(0.142, 0.004, 0.212, q * 0.071, -0.004 + 0.016, 0, 0.002, 0, 0, q * 0.22).own(0xe9e4d6, 0.9).skin(5, 1, (u, v) => [q * u * 0.136, 0.006 + 0.022 * Math.sin(u * 2.2) + u * 0.014, (q > 0 ? 0.5 - v : v - 0.5) * 0.204]); }, 14, 35, 0, 0.2, 0),
  /** a camera on its three legs, looking along +z */
  tripod: () => gear((k, near) => { k.own(0x202325, 0.5, 0.3); for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; k.bar([[0, 1.3, 0], [Math.sin(a) * 0.23, 0.65, Math.cos(a) * 0.23], [Math.sin(a) * 0.45, 0, Math.cos(a) * 0.45]], 0.014, 0.010, near ? 6 : 3); } k.bar([[0, 1.25, 0], [0, 1.45, 0]], 0.015, 0.015, 6).soft(0.135, 0.095, 0.07, 0, 1.51, 0, 0.012).soft(0.05, 0.03, 0.05, 0, 1.565, 0, 0.008).bar([[0, 1.505, 0.03], [0, 1.505, 0.13]], 0.036, 0.04, near ? 14 : 6); }, 25, 90, 0.8, 1, 30),
};

// -------------------------------------------------------------------------------------------------------- balls and games

const games = {
  /** a radius of one: scaled to the ball it is */
  football: () => gear((k, near) => { k.own(0xeeeeea, 0.45).ball(1, 1, 1, 0, 0, 0, near ? 16 : 7); if (near) { k.own(0x15171a, 0.5); const t = (1 + Math.sqrt(5)) / 2; for (const [x, y, z] of [[0, 1, t], [0, -1, t], [0, 1, -t], [0, -1, -t], [1, t, 0], [-1, t, 0], [1, -t, 0], [-1, -t, 0], [t, 0, 1], [t, 0, -1], [-t, 0, 1], [-t, 0, -1]] as V3[]) { const l = Math.hypot(x, y, z), n = new THREE.Vector3(x / l, y / l, z / l), a = new THREE.Vector3(0.3, 0.8, 0.5).cross(n).normalize(), b = n.clone().cross(a); k.skin(5, 1, (u, v) => { const c = u * TAU, q = n.clone().multiplyScalar(Math.sqrt(1 - (0.34 * v) ** 2) * 1.006).addScaledVector(a, Math.cos(c) * 0.34 * v).addScaledVector(b, Math.sin(c) * 0.34 * v); return [q.x, q.y, q.z]; }, true); } } }, 25, 90, 0, 0.2, 40),
  basketball: () => gear((k, near) => { k.own(0xb8561c, 0.75).ball(1, 1, 1, 0, 0, 0, near ? 16 : 7); if (near) { k.own(0x1c1410, 0.8).ring(1.0, 0.012, 0, 0, 0, 30, TAU, 0, 4).ring(1.0, 0.012, 0, 0, 0, 30, TAU, Math.PI / 2, 4); k.bar(arc(30, (t) => [Math.sin(t * TAU), 0, Math.cos(t * TAU)]), 0.012, 0.012, 4); } }, 25, 90, 0, 0.2, 40),
  beachball: () => gear((k, near) => { for (let i = 0; i < 6; i++) { if (i % 2) k.own(0xf1f0ea, 0.35); else if (i % 4) k.dye(WHITE, 0.35); else k.dye2(WHITE, 0.35); k.skin(near ? 4 : 2, near ? 10 : 5, (u, v) => { const a = ((i + u) / 6) * TAU, b = v * Math.PI; return [Math.sin(a) * Math.sin(b), Math.cos(b), Math.cos(a) * Math.sin(b)]; }); } }, 25, 90, 0, 0.3, 40),
  golfball: () => gear((k, near) => { k.own(0xf4f4f0, 0.35).ball(0.0214, 0.0214, 0.0214, 0, 0, 0, near ? 10 : 4); }, 15, 130, 0, 0.1, 10),
  tennisball: () => gear((k, near) => { k.own(0xc5d92c, 0.95).ball(1, 1, 1, 0, 0, 0, near ? 10 : 5); }, 15, 60, 0, 0.1, 20),
  /** 5 m by 2, its mouth toward +z */
  goal: () => gear((k, near) => {
    k.own(0xeceae4, 0.45); k.bar([[-2.5, 0, 0], [-2.5, 2, 0], [2.5, 2, 0], [2.5, 0, 0]], 0.045, 0.045, near ? 8 : 4);
    for (const x of [-2.5, 2.5]) k.bar([[x, 2, 0], [x, 1.9, -0.7], [x, 0, -1.4]], 0.02, 0.02, 4); k.bar([[-2.5, 0.02, -1.4], [2.5, 0.02, -1.4]], 0.02, 0.02, 4);
    const n = near ? 22 : 8, r = near ? 0.0035 : 0.004; k.own(0xd9d9d4, 0.8);
    const at = (x: number, t: number): V3 => (t < 0.35 ? [x, 2 - t * 0.3, -t * 2] : [x, 1.895 * (1 - (t - 0.35) / 0.65), -0.7 - ((t - 0.35) / 0.65) * 0.7 - Math.sin(((t - 0.35) / 0.65) * Math.PI) * 0.08]);
    for (let i = 0; i <= n; i++) k.bar(arc(6, (t) => at(-2.5 + (5 * i) / n, t)), r, r, 3);
    for (let j = 1; j < n / 2; j++) k.bar([at(-2.5, (j * 2) / n), at(2.5, (j * 2) / n)], r, r, 3);
  }, 40, 250, 1, 2.9, 50),
  /** the ring is 3.05 m up and 1.2 m in front of the post at the origin */
  hoop: () => gear((k, near) => {
    k.own(0x3d4246, 0.5, 0.5).bar([[0, 0, 0], [0, 2.9, 0], [0, 3.3, 0.55]], 0.07, 0.05, near ? 10 : 5).own(0xeeeeea, 0.4).soft(1.8, 1.05, 0.03, 0, 3.43, 0.80, 0.008).own(0xb5341c, 0.5).box(0.6, 0.02, 0.006, 0, 3.7, 0.818).box(0.6, 0.02, 0.006, 0, 3.25, 0.818).box(0.02, 0.45, 0.006, -0.29, 3.475, 0.818).box(0.02, 0.45, 0.006, 0.29, 3.475, 0.818);
    k.own(0xc4481a, 0.45, 0.4).bar(arc(near ? 20 : 8, (t) => [Math.sin(t * TAU) * 0.228, 3.05, 1.2 + Math.cos(t * TAU) * 0.228]), 0.009, 0.009, near ? 6 : 3).box(0.1, 0.02, 0.18, 0, 3.04, 0.89);
    if (near) { k.own(0xe4e2da, 0.8); for (let i = 0; i < 12; i++) for (const q of [-1, 1]) k.bar([0, 1, 2, 3].map((j): V3 => { const a = ((i + q * j * 0.5) / 12) * TAU, r = 0.225 - j * 0.033; return [Math.sin(a) * r, 3.05 - j * 0.14, 1.2 + Math.cos(a) * r]; }), 0.003, 0.003, 3); }
  }, 40, 250, 2.4, 2.4, 60),
  /** across x, 11 m of it */
  net: () => gear((k, near) => {
    k.own(0x2d4238, 0.5, 0.3); for (const x of [-5.6, 5.6]) k.bar([[x, 0, 0], [x, 1.08, 0]], 0.04, 0.04, near ? 8 : 4);
    const y = (x: number) => 0.915 + 0.155 * (Math.abs(x) / 5.6) ** 1.6; k.own(0xe9e8e2, 0.8).skin(near ? 24 : 8, 1, (u, v) => { const x = (u - 0.5) * 11.2; return [x, y(x) - v * 0.06, 0]; });
    k.own(0x1a1c1c, 0.9); const n = near ? 112 : 28; for (let i = 0; i <= n; i++) { const x = -5.6 + (11.2 * i) / n; k.box(near ? 0.004 : 0.006, y(x) - 0.06, 0.003, x, (y(x) - 0.06) / 2, 0); } for (let j = 1; j < (near ? 9 : 4); j++) k.skin(12, 1, (u, v) => { const x = (u - 0.5) * 11.2; return [x, (y(x) * j) / (near ? 9 : 4) + v * 0.005, 0]; });
  }, 30, 180, 0.5, 5.7, 40),
  flag: () => gear((k, near) => { k.own(0xe9e6da, 0.5).bar([[0, -0.1, 0], [0, 2.1, 0]], 0.009, 0.007, near ? 6 : 3).dye(WHITE, 0.85).skin(near ? 6 : 1, 2, (u, v) => [u * 0.45, 2.08 - v * 0.3, 0.05 * Math.sin(u * 5) * u]); }, 40, 300, 1, 1.2, 30),
};

// ----------------------------------------------------------------------------------------------------------------- wheels

const spoked = (k: Soft, near: boolean, y: number, z: number, r: number, x = 0, spokes = 14, tyre = 0.017): void => {
  k.turns(y, z, 1 / r).own(0x0f1011, 0.85).ring(r - tyre, tyre, x, y, z, near ? 44 : 20, TAU, Math.PI / 2, near ? 7 : 3).own(0xa9adb0, 0.3, 0.8);
  if (near) { k.ring(r - tyre * 2.3, 0.008, x, y, z, 30, TAU, Math.PI / 2, 4); for (let i = 0; i < spokes; i++) { const a = (i / spokes) * TAU; k.bar([[x + (i % 2 ? 0.022 : -0.022), y, z], [x, y + Math.cos(a) * (r - tyre * 2), z + Math.sin(a) * (r - tyre * 2)]], 0.0012, 0.0012, 3); } }
  k.bar([[x - 0.035, y, z], [x + 0.035, y, z]], 0.014, 0.014, near ? 8 : 4).turns();
};
/** The phone on the bars: its middle in the bicycle's own metres, how it leans to the eye, how large its glass is. */
export const SCREEN = { y: 1.075, z: 0.445, tilt: 0.66, w: 0.150, h: 0.076 };
const bike = (race: boolean) => () => gear((k, near) => {
  const { wheel: r, axle: ax, crankY, crankZ, crank, saddle, saddleZ, barY, barZ, barX, raceY, raceZ, raceX, gear: G } = BIKE, t = near ? 8 : 4, front: V3 = [0, r, ax], bb: V3 = [0, crankY, crankZ], S: V3 = [0, saddle - 0.18, saddleZ + 0.045], H: V3 = [0, 0.86, 0.33], N: V3 = [0, 0.72, 0.375];
  for (const z of [-ax, ax]) spoked(k, near, r, z, r);
  k.dye(WHITE, 0.32, 0.25).bar([S, bb], 0.016, 0.016, t).bar([bb, N], 0.0185, 0.0185, t).bar([[S[0], S[1] - 0.03, S[2] - 0.005], H], 0.0155, 0.0155, t).bar([N, H], 0.019, 0.019, t);
  for (const x of [-1, 1]) k.bar([[x * 0.022, crankY, crankZ - 0.03], [x * 0.058, r, -ax]], 0.009, 0.007, t).bar([[0, S[1] - 0.03, S[2]], [x * 0.055, r, -ax]], 0.007, 0.006, t).bar([[x * 0.02, 0.70, 0.385], [x * 0.052, 0.52, 0.45], [x * 0.052, front[1], front[2]]], 0.012, 0.008, t);
  k.own(0x202325, 0.4, 0.5).bar([S, [0, saddle - 0.045, saddleZ]], 0.0135, 0.0135, t);
  k.own(0x15171a, 0.6).skin(near ? 8 : 3, near ? 10 : 3, (u, v) => { const a = (u - 0.5) * 2, w = v < 0.45 ? 0.07 - v * 0.085 : 0.032 - (v - 0.45) * 0.022; return [a * w, saddle - 0.012 - a * a * 0.035 - (v > 0.9 ? 0.012 : 0) + 0.012 * (1 - v) ** 3, saddleZ - 0.13 + v * 0.27]; });
  if (race) { k.own(0x202325, 0.45, 0.4).bar([[0, 0.86, 0.33], [0, raceY + 0.045, raceZ - 0.05]], 0.015, 0.015, t); for (const x of [-1, 1]) k.own(0x15171a, 0.75).bar([[0, raceY + 0.045, raceZ - 0.05], [x * raceX, raceY + 0.045, raceZ - 0.045], [x * raceX, raceY + 0.02, raceZ + 0.04], [x * raceX, raceY - 0.06, raceZ + 0.045], [x * raceX, raceY - 0.09, raceZ - 0.03]], 0.0145, 0.0145, t); }
  else { k.own(0x9a9fa3, 0.3, 0.8).bar([H, [0, barY - 0.02, barZ + 0.06]], 0.0125, 0.0125, t).bar([[-barX * 0.7, barY + 0.006, barZ + 0.055], [0, barY - 0.02, barZ + 0.06], [barX * 0.7, barY + 0.006, barZ + 0.055]], 0.012, 0.012, t); for (const x of [-1, 1]) k.own(0x15171a, 0.8).bar([[x * barX * 0.7, barY + 0.006, barZ + 0.055], [x * barX * 1.22, barY - 0.006, barZ - 0.03]], 0.016, 0.016, t); if (near) k.own(0x202325, 0.5, 0.3).skin(4, 14, (u, v) => { const a = -0.6 + v * 2.6; return [(u - 0.5) * 0.05, r + Math.cos(a) * (r + 0.03), -ax - Math.sin(a) * (r + 0.03)]; }).ball(0.03, 0.03, 0.035, 0, 0.80, 0.42, 8); }
  // cranks and pedals, the left one up when it starts
  k.turns(crankY, crankZ, TAU / G).own(0x9a9fa3, 0.3, 0.8);
  for (const x of [-1, 1]) { k.bar([[x * 0.06, crankY, crankZ], [x * 0.075, crankY + x * crank, crankZ]], 0.011, 0.009, near ? 6 : 3).own(0x202325, 0.7).bar([[x * 0.075, crankY + x * crank, crankZ], [x * 0.155, crankY + x * crank, crankZ]], 0.013, 0.013, near ? 6 : 3).own(0x9a9fa3, 0.3, 0.8); }
  if (near) { k.ring(0.09, 0.006, -0.05, crankY, crankZ, 22, TAU, Math.PI / 2, 4); for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; k.bar([[-0.05, crankY, crankZ], [-0.05, crankY + Math.cos(a) * 0.088, crankZ + Math.sin(a) * 0.088]], 0.006, 0.006, 4); } }
  k.turns();
  if (near) for (const y of [0.088, -0.088]) k.own(0x3a3c3c, 0.5, 0.6).bar([[-0.05, crankY + y, crankZ], [-0.05, r + y * 0.35, -ax]], 0.0035, 0.0035, 4);
}, 30, 160, 0.5, 1, 45);
const motor = (model: Model) => (): Gear => gear((k, near) => twoWheeler(k, model, { near, tint: A, lamp: LAMP, stood: false }), 17, 240, 0.6, 1.1, 60);
const wheeled = {
  bicycle: bike(false), racer: bike(true),
  /** what is on the bars of the one that a visitor rides, seen from its saddle: brakes, their cables, a bell and a phone in its holder (cockpit.ts lights it) */
  cockpit: () => gear((k) => {
    const { barY: y, barZ: z } = BIKE, bend = (q: V3[]): V3[] => new THREE.CatmullRomCurve3(q.map((v) => new THREE.Vector3(...v))).getPoints(18).map((v) => v.toArray() as V3);
    for (const x of [-1, 1]) {
      k.own(0x1b1d1f, 0.55, 0.2).bar([[x * 0.168, y + 0.004, z + 0.057], [x * 0.186, y + 0.004, z + 0.053]], 0.0185, 0.0185, 14).soft(0.022, 0.018, 0.034, x * 0.179, y - 0.004, z + 0.078, 0.006);
      k.own(0xb4b8bb, 0.28, 0.85).bar(bend([[x * 0.176, y - 0.006, z + 0.090], [x * 0.200, y - 0.010, z + 0.112], [x * 0.236, y - 0.016, z + 0.106], [x * 0.275, y - 0.020, z + 0.080], [x * 0.306, y - 0.020, z + 0.056]]), 0.0062, 0.0050, 10).ball(0.0068, 0.0068, 0.0068, x * 0.308, y - 0.020, z + 0.055, 8);
      k.own(0x111214, 0.45).bar(bend([[x * 0.168, y - 0.002, z + 0.086], [x * 0.135, y + 0.012, z + 0.128], [x * 0.085, y + 0.004, z + 0.160], [x * 0.040, y - 0.050, z + 0.158], [x * 0.016, y - 0.130, z + 0.122], [x * 0.012, y - 0.230, z + 0.105]]), 0.0027, 0.0027, 7);
    }
    // the gears' cable, by the right hand (x grows to the rider's left)
    k.bar(bend([[-0.150, y - 0.010, z + 0.064], [-0.120, y - 0.014, z + 0.112], [-0.070, y - 0.034, z + 0.142], [-0.026, y - 0.090, z + 0.128], [-0.020, y - 0.200, z + 0.098]]), 0.0024, 0.0024, 7);
    k.own(0x1b1d1f, 0.6).bar([[-0.142, y + 0.004, z + 0.056], [-0.162, y + 0.004, z + 0.055]], 0.0205, 0.0205, 14);
    k.own(0x202325, 0.5, 0.3).bar([[0.128, y + 0.002, z + 0.055], [0.140, y + 0.002, z + 0.055]], 0.0165, 0.0165, 12).bar([[0.134, y + 0.014, z + 0.055], [0.134, y + 0.030, z + 0.055]], 0.006, 0.006, 8);
    k.own(0xb98a3c, 0.22, 0.95).ball(0.0245, 0.0205, 0.0245, 0.134, y + 0.024, z + 0.055, 20, 0, Math.PI / 2).ball(0.004, 0.004, 0.004, 0.134, y + 0.046, z + 0.055, 8);
    k.own(0x9a9fa3, 0.3, 0.8).bar([[0.120, y + 0.024, z + 0.040], [0.108, y + 0.028, z + 0.026]], 0.003, 0.0045, 7);
    // the holder: an arm out in front of the bar, four fingers round the phone
    k.own(0x1b1d1f, 0.5, 0.25).bar([[-0.022, y - 0.012, z + 0.058], [0.022, y - 0.012, z + 0.058]], 0.0185, 0.0185, 14).bar([[0, y - 0.004, z + 0.070], [0, y + 0.010, z + 0.120], [0, SCREEN.y - 0.024, SCREEN.z + 0.004]], 0.0085, 0.0075, 9);
    const c = Math.cos(SCREEN.tilt), n = Math.sin(SCREEN.tilt), on = (x: number, up: number, out: number): V3 => [x, SCREEN.y + up * n + out * c, SCREEN.z + up * c - out * n];
    k.own(0x0c0d0f, 0.35, 0.1).soft(SCREEN.w + 0.009, 0.0095, SCREEN.h + 0.009, ...on(0, 0, -0.0056), 0.0042, -SCREEN.tilt);
    k.own(0x1b1d1f, 0.6); for (const a of [-1, 1]) for (const b of [-1, 1]) k.bar([on(a * 0.03, b * 0.02, -0.014), on(a * 0.060, b * (SCREEN.h / 2 + 0.008), -0.012), on(a * 0.060, b * (SCREEN.h / 2 + 0.008), 0.002), on(a * 0.060, b * (SCREEN.h / 2 + 0.002), 0.004)], 0.0036, 0.0034, 7);
  }, 6, 6, 1, 0.5, 0),
  scooter: motor('scooter'), classic: motor('classic'), cub: motor('cub'), motorcycle: motor('motorcycle'),
  /** its handle is over the origin; who pushes it stands behind */
  stroller: () => gear((k, near) => {
    const t = near ? 7 : 4;
    k.own(0x9a9fa3, 0.35, 0.7); for (const x of [-0.24, 0.24]) k.bar([[x, 1.02, 0.02], [x, 0.62, 0.32], [x * 0.95, 0.14, 0.80]], 0.012, 0.012, t).bar([[x, 0.62, 0.32], [x * 1.05, 0.15, 0.26]], 0.011, 0.011, t).bar([[x * 1.05, 0.15, 0.26], [x * 0.95, 0.18, 0.76]], 0.009, 0.009, t);
    k.own(DARK, 0.8).bar([[-0.25, 1.025, 0.02], [0.25, 1.025, 0.02]], 0.0165, 0.0165, t);
    k.dye(WHITE, 0.9).skin(near ? 8 : 2, near ? 12 : 4, (u, v) => { const x = (u - 0.5) * 2, z = v < 0.45 ? 0.34 + (0.45 - v) * -0.10 + v * 0.0 : 0.33 + (v - 0.45) * 0.62, y = v < 0.45 ? 0.95 - v * 1.05 : 0.475 - (v - 0.45) * (v > 0.85 ? 0.6 : 0.06); return [x * 0.20, y + 0.11 * Math.max(0, Math.abs(x) - 0.72) * 3.5, z]; });
    k.dye2(WHITE, 0.9).skin(near ? 10 : 4, near ? 8 : 3, (u, v) => { const a = -0.35 + v * 1.75, b = (u - 0.5) * Math.PI, r = 0.36; return [Math.sin(b) * 0.225, 0.80 + Math.cos(a) * r * (0.45 + 0.55 * Math.cos(b)), 0.40 + Math.sin(a) * r * (0.5 + 0.5 * Math.cos(b))]; });
    if (near) k.own(0x2a2c2d, 0.9).soft(0.36, 0.13, 0.30, 0, 0.25, 0.42, 0.03).own(0x9c6a4c, 0.7).ball(0.062, 0.075, 0.066, 0, 0.76, 0.44, 12).dye2(0xdddddd, 0.95).soft(0.24, 0.18, 0.34, 0, 0.56, 0.56, 0.07, 0.25);
    for (const x of [-0.25, 0.25]) { spoked(k, near, 0.13, 0.24, 0.13, x * 1.05, 6, 0.02); spoked(k, near, 0.10, 0.80, 0.10, x * 0.94, 6, 0.018); }
  }, 28, 120, 0.5, 0.9, 35),
  /** a barrow of goods, its bar over the origin */
  cart: () => gear((k, near) => {
    k.dye(WHITE, 0.6).made('boardZ').soft(0.8, 0.045, 1.3, 0, 0.78, 0.95, 0.01); for (const x of [-0.39, 0.39]) k.soft(0.025, 0.16, 1.3, x, 0.88, 0.95, 0.008).bar([[x, 0.80, 0.35], [x * 0.8, 1.0, 0.02]], 0.014, 0.014, near ? 7 : 4); for (const z of [0.31, 1.59]) k.soft(0.8, 0.16, 0.025, 0, 0.88, z, 0.008);
    k.own(0x8f9498, 0.4, 0.6).bar([[-0.31, 1.0, 0.02], [0.31, 1.0, 0.02]], 0.016, 0.016, near ? 7 : 4); for (const x of [-0.36, 0.36]) k.soft(0.05, 0.78, 0.05, x, 0.39, 0.42, 0.01);
    heap(k, near, 0.36, 1.18, 0.82, -0.19, 0.95, 0.045, 3, [0xd97a16, 0xe08c1f], 0.10); heap(k, near, 0.36, 1.18, 0.82, 0.19, 0.95, 0.042, 4, [0xb03a1c, 0xc4501e, 0xa8b53a], 0.09);
    for (const x of [-0.45, 0.45]) spoked(k, near, 0.36, 1.12, 0.36, x, 12, 0.024);
  }, 20, 150, 0.6, 1.2, 45),
};

// ----------------------------------------------------------------------------------------------------------- water and snow

const planks = {
  /** its deck is 10 cm above the water, where feet stand */
  sup: () => gear((k, near) => { const f = (t: number): [number, number, number] => { const e = Math.sin(Math.PI * Math.min(0.999, Math.max(0.001, t * 0.97 + 0.02))) ** 0.42, up = Math.max(0, t - 0.72) ** 2 * 1.6; return [0.40 * e, 0.10 + up, -0.03 + up * 1.15 + 0.03 * (1 - e)]; }; k.dye(WHITE, 0.35).hull(3.2, f, 3.2); if (near) k.dye2(0xdddddd, 0.95).soft(0.56, 0.012, 1.5, 0, 0.101, -0.18, 0.005).own(DARK, 0.8).soft(0.03, 0.02, 0.16, 0, 0.108, 0.1, 0.008); }, 40, 260, 0, 1.7, 40),
  surfboard: () => gear((k, near) => { const f = (t: number): [number, number, number] => { const e = Math.sin(Math.PI * Math.min(0.999, Math.max(0.001, t ** 1.1 * 0.93 + 0.055))) ** 0.55, up = Math.max(0, t - 0.6) ** 2 * 0.95 + Math.max(0, 0.18 - t) ** 2; return [0.26 * e, 0.10 + up, 0.04 + up]; }; k.dye(WHITE, 0.25).hull(2.05, f, 2.2); if (near) { k.dye2(WHITE, 0.3).soft(0.012, 0.002, 1.7, 0, 0.1005, 0, 0.001).own(DARK, 0.9).soft(0.26, 0.012, 0.24, 0, 0.104, -0.74, 0.005); for (const x of [-0.12, 0, 0.12]) k.own(DARK, 0.4).skin(3, 3, (u, v) => [x, 0.045 - v * 0.11, -0.88 + u * 0.10 * (1 - v * 0.6) - v * 0.05]); } }, 40, 200, 0, 1.1, 40),
  kayak: () => gear((k, near) => {
    const f = (t: number): [number, number, number] => { const a = Math.abs(t - 0.5) * 2, e = Math.max(0.004, 1 - a ** 2.4), up = a ** 4 * 0.16; return [0.31 * e, 0.24 + up - (1 - e) * 0.02, -0.11 * e + up * 1.4]; };
    k.dye(WHITE, 0.3).hull(3.6, f, 2.3);
    k.own(0x121314, 0.9).skin(near ? 20 : 8, 1, (u, v) => { const a = -u * TAU; return [Math.sin(a) * 0.235 * v, 0.246 + (1 - v) * 0.0, -0.02 + Math.cos(a) * 0.40 * v]; }, true).own(0x1c1e1f, 0.6).bar(arc(near ? 26 : 10, (t) => [Math.sin(t * TAU) * 0.24, 0.25, -0.02 + Math.cos(t * TAU) * 0.41]), 0.016, 0.016, near ? 7 : 3);
    if (near) k.dye2(WHITE, 0.3).soft(0.02, 0.006, 0.9, 0, 0.25, 0.95, 0.003).own(DARK, 0.8).bar([[-0.12, 0.262, 0.8], [0.12, 0.262, 1.05]], 0.004, 0.004, 4).bar([[0.12, 0.262, 0.8], [-0.12, 0.262, 1.05]], 0.004, 0.004, 4);
  }, 40, 260, 0, 1.9, 40),
  /** a wooden boat, 5 m: its boards are 3 cm above the water, its benches 45, its sides 50 */
  skiff: () => gear((k, near) => {
    const f = (t: number): [w: number, top: number, low: number] => { const a = Math.abs(t - 0.5) * 2, e = Math.max(0.03, 1 - a ** 2.8) ** 0.75; return [0.78 * e, 0.50 + 0.26 * a ** 2.4, -0.18 + 0.42 * a ** 4]; }, side = (u: number, v: number): V3 => { const [w, y, l] = f(v), a = (u - 0.5) * Math.PI; return [Math.sin(a) * w, y - (y - l) * Math.max(0, Math.cos(a)) ** 0.62, (v - 0.5) * 5.2]; };
    k.dye(WHITE, 0.6).skin(near ? 14 : 6, near ? 22 : 8, side);
    k.own(0x7a5a3a, 0.9).skin(2, near ? 14 : 6, (u, v) => { const [w] = f(0.04 + v * 0.92); return [(u - 0.5) * 2 * w * 0.86, 0.03 + 0.10 * Math.abs(v - 0.5) ** 3, (v - 0.5) * 4.75]; });
    for (const z of [-1.95, -1.15, -0.3, 0.9]) { const [w] = f(z / 5.2 + 0.5); k.soft(w * 1.9, 0.035, 0.26, 0, 0.435, z, 0.006); }
    k.dye2(WHITE, 0.6); for (const x of [0, 1]) k.bar(arc(near ? 18 : 6, (v) => { const q = side(x, 0.01 + v * 0.98); return [q[0], q[1] + 0.01, q[2]]; }), 0.032, 0.032, near ? 6 : 3);
    if (near) { k.own(0x3a3c3d, 0.5, 0.6); for (const x of [-0.76, 0.76]) k.bar([[x, 0.50, 0.45], [x, 0.60, 0.45]], 0.014, 0.014, 6); }
  }, 45, 260, 0.2, 2.8, 45),
  /** one ski: the boot stands at the origin, its sole 5 cm up */
  ski: () => gear((k, near) => { k.dye(WHITE, 0.3).skin(near ? 3 : 1, near ? 16 : 6, (u, v) => { const z = -0.78 + v * 1.70, e = 0.036 + 0.014 * Math.abs(v - 0.45) * 2; return [(u - 0.5) * 2 * e, 0.018 + (v > 0.86 ? (v - 0.86) ** 2 * 8 : 0), -z * -1]; }).own(0x202325, 0.5, 0.3).soft(0.07, 0.03, 0.10, 0, 0.034, 0.13, 0.008).soft(0.07, 0.04, 0.09, 0, 0.038, -0.13, 0.008).own(0x2a2d31, 0.45).soft(0.105, 0.29, 0.13, 0, 0.19, -0.035, 0.04).soft(0.105, 0.10, 0.30, 0, 0.095, 0.02, 0.035); }, 28, 120, 0.1, 0.9, 30),
  /** a hand at the origin, down along −y */
  skipole: () => gear((k, near) => { k.own(DARK, 0.7).bar([[0, -0.06, 0], [0, 0.06, 0]], 0.016, 0.018, near ? 7 : 4).dye(WHITE, 0.35, 0.4).bar([[0, -0.06, 0], [0, -1.08, 0]], 0.008, 0.006, near ? 6 : 3).own(DARK, 0.6).turned([[0.005, -1.02], [0.045, -1.01], [0.04, -1.0], [0.006, -0.99]], 0, 0, near ? 10 : 5); }, 22, 80, -0.5, 0.8, 25),
  /** under each shoe */
  roller: () => gear((k) => { k.dye(WHITE, 0.4).soft(0.08, 0.02, 0.27, 0, 0.0, 0.03, 0.008).own(0x2a2c2d, 0.6); for (let i = 0; i < 4; i++) k.bar([[-0.012, -0.04, -0.09 + i * 0.08], [0.012, -0.04, -0.09 + i * 0.08]], 0.036, 0.036, 10); }, 18, 50, 0, 0.2, 15),
};

// ---------------------------------------------------------------------------------------------------------------- market

export const crate = (k: Soft, near: boolean, x: number, y: number, z: number, w: number, d: number, tilt: number, seed: number, r: number, hues: number[], hand = false): void => {
  k.own(0xa9865a, 0.9).made('boardX');
  if (near) { for (const q of [-1, 1]) { for (const h of [0.03, 0.085]) k.soft(w, 0.042, 0.010, x, y + h - q * tilt * d * 0.5, z + q * (d / 2), 0.003).soft(0.010, 0.042, d, x + q * (w / 2), y + h, z, 0.003, tilt); } k.soft(w, 0.008, d, x, y + 0.01, z, 0.003, tilt); }
  else k.box(w, 0.11, d, x, y + 0.055, z, tilt);
  heap(k, near, w - 0.03, d - 0.03, y + 0.07, x, z, r, seed, hues, 0.05, hand);
};
const FRUIT: [number, number[]][] = [[0.04, [0xd97a16, 0xe58d1e]], [0.034, [0xb01f16, 0xc42a1a]], [0.042, [0x8fae2f, 0x9bb83a]], [0.05, [0x4a2148, 0x3a1a3a]], [0.036, [0xe0c02a, 0xd9b41e]], [0.045, [0x3d6b2a, 0x4a7a30]], [0.03, [0x7a3f20, 0x8a4c28]], [0.045, [0xd8d2b8, 0xc9c09a]]];
/** The outline of a pot with its bends made round; the lip and the foot stay as they are. */
const rounded = (p: [number, number][]): [number, number][] => {
  const at = (i: number): [number, number] => p[Math.max(0, Math.min(p.length - 1, i))], out: [number, number][] = [];
  for (let i = 0; i < p.length - 1; i++) for (let s = 0; s < (i < p.length - 2 ? 4 : 1); s++) {
    const t = s / 4, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    out.push([0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)) as [number, number]);
  }
  return [...out, p[p.length - 1]].map(([r, y]) => [Math.max(r, 0), y]);
};
const stalls = {
  /** four posts and a striped roof, 2.4 m wide: who sells stands at z −0.65, who buys at z +0.95 */
  stall: () => gear((k, near) => {
    const W = 1.2;
    k.own(0x8d9296, 0.45, 0.6); for (const x of [-W, W]) k.bar([[x, 0, 0.62], [x, 2.02, 0.62]], 0.018, 0.018, near ? 7 : 4).bar([[x, 0, -1.05], [x, 2.36, -1.05]], 0.018, 0.018, near ? 7 : 4);
    const n = 10, roof = (u: number, v: number): V3 => { const x = (u - 0.5) * 2 * (W + 0.12); return [x, 2.38 - v * 0.40 - 0.05 * Math.sin(v * Math.PI) - 0.012 * Math.sin(u * n * Math.PI) ** 2, -1.15 + v * 2.15]; };
    for (let i = 0; i < n; i++) { if (i % 2) k.dye2(WHITE, 0.92); else k.dye(WHITE, 0.92); k.made('cloth').skin(near ? 2 : 1, near ? 6 : 2, (u, v) => roof((i + u) / n, v)).skin(near ? 3 : 1, 1, (u, v) => { const p = roof((i + u) / n, 1); return [p[0], p[1] - v * (0.15 + 0.05 * Math.sin(u * Math.PI)), p[2] + v * 0.015]; }); }
    // the board, and a cloth down its front
    k.own(WOOD, 0.8).made('boardX').soft(2.3, 0.03, 0.86, 0, 0.80, 0.18, 0.006); k.made('boardY'); for (const x of [-1.08, 1.08]) for (const z of [-0.2, 0.55]) k.soft(0.045, 0.79, 0.045, x, 0.395, z, 0.006);
    k.dye2(0xc8c8c8, 0.95).made('cloth').skin(near ? 28 : 4, 1, (u, v) => [(u - 0.5) * 2.32, 0.815 - v * 0.66, 0.622 + 0.018 * Math.sin(u * 44) * v]);
    if (near) k.own(0xd9d6cc, 0.5).box(0.26, 0.02, 0.2, 0.92, 0.83, -0.16).own(STEEL, 0.3, 0.7).turned([[0, 0.86], [0.13, 0.875], [0.13, 0.88]], 0.92, -0.16, 14).own(0xcfd2d2, 0.4).box(0.2, 0.09, 0.14, 0.92, 0.84, -0.16);
  }, 32, 260, 1.2, 1.8, 80),
  /** hung on a cord under the roof of a stall; they shine once it is dark */
  bulbs: () => gear((k, near) => {
    k.own(0x1c1d1f, 0.8).bar([[-1.1, 2.24, 0.1], [-0.55, 2.17, 0.1], [0, 2.20, 0.1], [0.55, 2.17, 0.1], [1.1, 2.24, 0.1]], 0.004, 0.004, near ? 5 : 3);
    for (const x of [-0.55, 0.55]) { k.own(0x1c1d1f, 0.6).bar([[x, 2.17, 0.1], [x, 1.97, 0.1]], 0.004, 0.004, near ? 5 : 3).turned([[0.018, 1.93], [0.018, 1.98], [0, 1.985]], x, 0.1, near ? 10 : 5); k.shine(WHITE).turned([[0, 1.852], [0.022, 1.86], [0.034, 1.885], [0.030, 1.91], [0.018, 1.935]], x, 0.1, near ? 14 : 6); }
  }, 24, 200, 1.9, 1.3, 0),
  fruit: () => gear((k, near, hand) => { for (let i = 0; i < 5; i++) for (const j of [0, 1]) { const [r, h] = FRUIT[(i * 3 + j * 5) % 8]; crate(k, near, (i - 2) * 0.44 - (i === 4 ? 0.02 : 0), 0.82 + (1 - j) * 0.10, -0.03 + j * 0.40, 0.42, 0.37, 0.22, i * 2 + j, r, h, hand); } }, 17, 110, 0.95, 1.3, 17, 7),
  greens: () => gear((k, near, hand) => { for (let i = 0; i < 4; i++) for (const j of [0, 1]) { const x = (i - 1.5) * 0.55, z = -0.02 + j * 0.42; if ((i + j) % 2) crate(k, near, x, 0.82 + (1 - j) * 0.08, z, 0.5, 0.38, 0.2, i + j * 9, 0.055, [[0x3f7a28, 0x5a9a3a], [0xc4501e, 0xd9601f], [0x5a2a52, 0x3f1d3c]][(i + j) % 3], hand); else { k.own(0xa9864e, 0.95); weave(k, 0.15, 0.21, 0.10, near, 0.82, x, z); heap(k, near, 0.34, 0.34, 0.88, x, z, 0.05, i * 5 + j, [[0x6a9a35, 0x83b045], [0xe3d9b0, 0xcdbf8e], [0x9a1f1a, 0xb52b20]][(i * 2 + j) % 3], 0.07, hand); } } }, 17, 110, 0.95, 1.3, 17, 7),
  /** folded cloth in piles, and some hung up behind */
  textile: () => gear((k, near) => {
    const H = [0xb23a2a, 0x2f5f8a, 0xd9a62e, 0x3f7a55, 0x8a3f7a, 0xe0d6c0, 0x1f2f55, 0xc96a2e];
    for (let i = 0; i < 6; i++) for (const j of [0, 1]) { const n = near ? 5 : 1; for (let l = 0; l < n; l++) k.own(H[Math.floor(rnd(i * 5 + l, j) * 8)], 0.95).soft(0.29 + rnd(l, i) * 0.03, near ? 0.034 : 0.17, 0.33, (i - 2.5) * 0.37, 0.835 + l * 0.034 + (near ? 0 : 0.07), 0.0 + j * 0.38, 0.014); }
    for (let i = 0; i < 6; i++) k.own(H[(i * 3 + 1) % 8], 0.95).skin(near ? 6 : 1, near ? 5 : 1, (u, v) => [(i - 2.5) * 0.38 + (u - 0.5) * 0.34, 2.1 - v * 0.85, -1.03 + 0.03 * Math.sin(u * 12 + i) * v]);
  }, 26, 110, 1.2, 1.4, 25),
  /** a kitchen: pots on a fire, skewers over coals, plates in a pile */
  kitchen: () => gear((k, near) => {
    const n = near ? 16 : 7;
    [[-0.78, 0.17, 0xb5651d], [-0.36, 0.15, 0x7a2f16], [0.02, 0.17, 0xd9c48a]].forEach(([x, r, food]) => { k.own(0x2a2c2d, 0.7).turned([[r * 0.9, 0.815], [r * 0.95, 0.85]], x, 0.05, n).own(0x8d9296, 0.35, 0.8).turned([[r * 0.7, 0.85], [r, 0.89], [r, 1.0], [r * 1.05, 1.005], [r * 0.95, 0.995]], x, 0.05, n).own(food, 0.6).turned([[r * 0.96, 0.975], [r * 0.5, 0.985], [0, 0.98]], x, 0.05, n); });
    k.own(0x3a3c3d, 0.7, 0.4).box(0.62, 0.12, 0.30, 0.62, 0.815, 0.12).own(0x8c2a10, 0.95).box(0.56, 0.01, 0.24, 0.62, 0.925, 0.12);
    for (let i = 0; i < (near ? 9 : 4); i++) { const x = 0.38 + i * (near ? 0.06 : 0.14); k.own(0x9aa0a2, 0.4, 0.8).bar([[x, 0.95, -0.06], [x, 0.95, 0.36]], 0.003, 0.003, 4).own([0x7a3a1c, 0x8f4a22, 0x9a3a1a][i % 3], 0.7).bar([[x, 0.952, 0.0], [x, 0.952, 0.26]], 0.017, 0.017, near ? 7 : 4); }
    k.own(0xe9e6df, 0.35); for (let i = 0; i < (near ? 7 : 2); i++) k.turned([[0.06, 0.816 + i * 0.013], [0.11, 0.828 + i * 0.013], [0.105, 0.83 + i * 0.013], [0, 0.82 + i * 0.013]], -0.25, 0.45, n);
  }, 26, 110, 0.95, 1.3, 25),
  /** pots, bowls, small carved things */
  craft: () => gear((k, near, hand) => { for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) { const x = (i - 3.5) * 0.28, z = -0.12 + j * 0.27, h = 0.08 + rnd(i, j) * 0.14, r = 0.05 + rnd(j, i) * 0.045; const line = [[0.03, 0.816], [r, 0.816 + h * 0.4], [r * 1.15, 0.816 + h * 0.6], [r * 1.05, 0.816 + h * 0.6], [0, 0.816 + h * 0.2]], jar = [[r * 0.6, 0.816], [r, 0.816 + h * 0.35], [r * 0.85, 0.816 + h * 0.75], [r * 0.45, 0.816 + h], [r * 0.55, 0.816 + h * 1.12], [r * 0.4, 0.816 + h * 1.1], [0, 0.816 + h]]; const shape = (rnd(i + j * 7, 3) < 0.4 ? line : jar) as [number, number][]; k.own([0x9a4a26, 0x2f6a8a, 0xd9cdb0, 0x6d4f30, 0x2f7a6a, 0xc98f2e][Math.floor(rnd(i * 3 + j, 7) * 6)], 0.4).turned(hand ? rounded(shape) : shape, x, z, hand ? 28 : near ? 12 : 5); } }, 26, 110, 0.95, 1.3, 25, 8),
};

// ------------------------------------------------------------------------------------------------------------- fire, beasts

const fire = () => gear((k, near) => { k.own(0x6a6660, 0.95); for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; k.ball(0.09 + rnd(i) * 0.03, 0.07, 0.08, Math.sin(a) * 0.38, 0.03, Math.cos(a) * 0.38, near ? 8 : 5); } k.own(0x1a1512, 1).ball(0.32, 0.03, 0.32, 0, 0.01, 0, 10, 0, Math.PI / 2).own(0x2a1e16, 1); for (let i = 0; i < 5; i++) { const a = i * 1.26; k.bar([[Math.sin(a) * 0.26, 0.03, Math.cos(a) * 0.26], [Math.sin(a + 3) * 0.05, 0.22, Math.cos(a + 3) * 0.05]], 0.03, 0.022, near ? 7 : 4); } }, 25, 90, 0.1, 0.6, 20);
interface Beast { l: number; h: number; w: number; leg: number; face: number; wool: boolean; horn: boolean; graze: boolean }
/** A head up, or down to the grass. Its nose is toward +z. Rump to nose is one skin along a bent spine. */
const beast = (o: Beast) => () => gear((k, near) => {
  const { l, h, w, leg, graze } = o, y = (q: number) => leg + h * q, H = h * (o.wool ? 0.95 : 1);
  // height, forward, half width, half depth
  const S: [number, number, number, number][] = [
    [y(0.66), -0.505 * l, 0.02, 0.02], [y(0.62), -0.48 * l, 0.27 * w, 0.27 * h], [y(0.56), -0.34 * l, 0.44 * w, 0.44 * h], [y(0.47), -0.02 * l, 0.5 * w, 0.52 * h], [y(0.52), 0.25 * l, 0.42 * w, 0.47 * h],
    ...(graze ? [[y(0.5), 0.42 * l, 0.27 * w, 0.34 * h], [leg * 0.95, 0.42 * l + H * 0.42, 0.17 * w, 0.20 * h], [leg * 0.50, 0.42 * l + H * 0.72, 0.15 * w, 0.17 * h], [leg * 0.32, 0.42 * l + H * 0.80, 0.18 * w, 0.17 * h], [0.10 * h + 0.03, 0.42 * l + H * 0.88, 0.115 * w, 0.10 * h], [0.05 * h + 0.012, 0.42 * l + H * 0.89, 0.07 * w, 0.06 * h]]
      : [[y(0.68), 0.40 * l, 0.27 * w, 0.36 * h], [y(0.98), 0.40 * l + H * 0.27, 0.165 * w, 0.22 * h], [y(1.2), 0.40 * l + H * 0.44, 0.15 * w, 0.17 * h], [y(1.23), 0.40 * l + H * 0.60, 0.175 * w, 0.17 * h], [y(1.03), 0.40 * l + H * 0.98, 0.115 * w, 0.105 * h], [y(0.98), 0.40 * l + H * 1.05, 0.07 * w, 0.06 * h]]) as [number, number, number, number][],
  ], n = S.length - 1, cat = (t: number, c: number): number => { const i = Math.min(n - 1, Math.floor(t * n)), f = t * n - i, p = S[Math.max(0, i - 1)][c], q = S[i][c], r = S[i + 1][c], v = S[Math.min(n, i + 2)][c]; return 0.5 * (2 * q + (r - p) * f + (2 * p - 5 * q + 4 * r - v) * f * f + (3 * q - p - 3 * r + v) * f * f * f); };
  const skin = (a: number, b: number, nv: number): Soft => k.skin(near ? 16 : 7, nv, (u, v) => {
    const t = a + (b - a) * v, e = 0.004, dy = cat(Math.min(1, t + e), 0) - cat(Math.max(0, t - e), 0), dz = cat(Math.min(1, t + e), 1) - cat(Math.max(0, t - e), 1), d = Math.hypot(dy, dz) || 1, g = -u * TAU, c = Math.cos(g), s = Math.sin(g);
    const wool = o.wool && near && t < 0.66 ? 1 + 0.05 * Math.sin(u * 50 + v * 31) * Math.sin(v * 70 + u * 13) : 1, hw = Math.max(0.004, cat(t, 2)) * wool, hh = Math.max(0.004, cat(t, 3)) * wool;
    // the belly hangs a little, the back is flatter
    return [c * hw, cat(t, 0) + (dz / d) * s * hh, cat(t, 1) - (dy / d) * s * hh];
  }, true);
  k.dye(WHITE, 1); skin(0, 0.72, near ? 30 : 10);
  k.own(o.face, 0.95); skin(0.715, 1, near ? 14 : 5);
  // legs: a thigh within the body, a joint, a thin shank
  if (!o.wool) k.dye(0xe4e4e4, 1);
  for (const [x, z, q] of [[-1, 0.27, 0.05], [1, 0.27, -0.05], [-1, -0.33, -0.05], [1, -0.33, 0.06]]) {
    const u = x * w * 0.27, f = z * l, back = z < 0;
    k.bar(arc(near ? 6 : 2, (t) => [u * (1 - t * 0.12), y(0.42) * (1 - t) + leg * 0.5 * t, f + (back ? (-0.02 - 0.03 * Math.sin(t * Math.PI)) * l * 1.2 : 0.01 * l) * t + q * t * l * 0.4]), w * (back ? 0.17 : 0.13), w * 0.062, near ? 9 : 4);
    k.bar([[u * 0.88, leg * 0.52, f + (back ? -0.024 : 0.01) * l + q * l * 0.4], [u * 0.88, leg * 0.08, f + q * l * 0.75], [u * 0.88, 0, f + q * l * 0.75 + 0.012]], w * 0.058, w * 0.062, near ? 7 : 4);
  }
  if (near) {
    const E = S[8], up = graze ? [0.3, -0.9] : [0.92, 0.1]; k.own(o.face, 0.95);
    for (const x of [-1, 1]) {
      k.ball(w * 0.13, w * 0.04, w * 0.05, x * w * 0.25, E[0] + up[0] * h * 0.10, E[1] + up[1] * h * 0.10 - h * 0.05, 7).own(0x0a0a0a, 0.2).ball(w * 0.026, w * 0.026, w * 0.026, x * w * 0.16, E[0] + up[0] * h * 0.05, E[1] + up[1] * h * 0.02 + h * 0.03, 6).own(o.face, 0.95);
      if (o.horn) k.own(0xb8ab90, 0.5).bar([[x * w * 0.08, E[0] + up[0] * h * 0.13, E[1] + up[1] * h * 0.13], [x * w * 0.20, E[0] + up[0] * h * 0.32, E[1] + up[1] * h * 0.30], [x * w * 0.18, E[0] + up[0] * h * 0.44, E[1] + up[1] * h * 0.40 - 0.02]], w * 0.032, w * 0.008, 6).own(o.face, 0.95);
    }
    k.dye(0xdddddd, 1).bar([[0, y(0.80), -l * 0.47], [0, y(0.4), -l * 0.53], [0, leg * (o.wool ? 0.75 : 0.45), -l * 0.52]], w * 0.05, w * 0.025, 6);
  }
}, 30, 260, o.leg + o.h / 2, o.l * 0.8, 50);
const SHEEP = { l: 1.02, h: 0.46, w: 0.44, leg: 0.34, face: 0x2c2621, wool: true, horn: false }, GOAT = { l: 0.95, h: 0.37, w: 0.32, leg: 0.42, face: 0x4a3826, wool: false, horn: true }, COW = { l: 1.75, h: 0.70, w: 0.62, leg: 0.66, face: 0x4a3020, wool: false, horn: true };
/** One that lowers its head: 'to' is how far each point has to go for that. */
const grazer = (o: Omit<Beast, 'graze'>) => (): Gear => {
  const up = beast({ ...o, graze: false })(), down = beast({ ...o, graze: true })();
  for (const l of ['near', 'far'] as const) { const a = up[l].attributes.position.array, b = down[l].attributes.position.array, d = up[l].attributes.to.array as Float32Array; for (let i = 0; i < a.length; i++) d[i] = b[i] - a[i]; }
  return up;
};
const beasts = { sheep: grazer(SHEEP), goat: grazer(GOAT), cow: grazer(COW) };

/** Everything there is, by name. */
export const GEAR = { ...chairs, ...tables, plate, cup, glass, bottle, ...shades, ...cloths, ...carried, ...held, ...games, ...wheeled, ...planks, ...stalls, fire, ...beasts } satisfies Record<string, () => Gear>;
export type GearName = keyof typeof GEAR;
