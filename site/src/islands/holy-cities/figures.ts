// The standing figures of St Peter's: the thirteen on the façade's balustrade, Peter and Paul at the foot of the
// steps, the saints on the colonnade and on the two corridors. Plain buffers (types.ts), no renderer.
//
// None of them is a portrait. Each is what a carved saint is from four or five hundred metres, which is the nearest
// the island's orbit comes (def.ts): a draped standing mass, broader at the hem than at the shoulder, the weight on
// one leg, a head, two arms doing something, and sometimes a staff, a cross or a book. Three stances and their
// mirror images, so that no two neighbours along a balustrade need be the same.
//
// DRAWN FROM WHAT
//  - Jack's frames DSC_7086 (the north arm's saints from the square: about a third as wide as they are high with
//    their drapery, one arm lifted or holding a book or a staff, each on a low block) and DSC_7159 (the façade's
//    thirteen from behind: heavier, built of blocks, the arms lifted, crosses beside three of them, the Redeemer's
//    on his left). Looked at; no pixel of them is in the model.
//  ESTIMATED: every proportion below. The head is an eighth of the height; the folds are five lobes that deepen
//  toward the hem; which saint stands where is not followed (the figures are dealt out by a hash of their place).

import { Mesh, ball, box, lathe, matMul, matScale, matTranslate, skin, tube, type V3 } from './geom';

/** How many different figures there are: stance 0, 1, 2 with the lifted or busy arm on the figure's right, then
 *  the same three mirrored. */
export const STANCES = 6;

/** Rings up the body: height, half-width (side to side), half-depth (front to back), how far the ring is carried
 *  toward the standing leg and forward, and how deep the folds are there. */
const RINGS: [number, number, number, number, number, number][] = [
  [0.0, 0.17, 0.13, 0.0, 0.0, 0.16],
  [0.035, 0.174, 0.134, 0.0, 0.0, 0.16],
  [0.2, 0.156, 0.118, 0.006, 0.004, 0.15],
  [0.33, 0.146, 0.114, 0.014, 0.012, 0.12],
  [0.47, 0.156, 0.116, 0.022, 0.0, 0.09],
  [0.57, 0.146, 0.106, 0.012, -0.004, 0.06],
  [0.67, 0.164, 0.112, -0.006, 0.0, 0.04],
  [0.752, 0.18, 0.104, -0.012, 0.0, 0.02],
  [0.795, 0.14, 0.086, -0.01, 0.002, 0],
  [0.825, 0.056, 0.054, -0.006, 0.006, 0],
  [0.855, 0.047, 0.049, -0.004, 0.01, 0],
];

/** The draped body, one unit high to the crown of the head, facing +x, its right hand toward +z. `sg` is the side
 *  the weight is on. */
function body(sg: number): Mesh {
  const n = 12;
  const g: V3[][] = [];
  for (let k = 0; k <= n; k++) {
    const a = (k / n) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
    g.push(RINGS.map(([y, w, d, side, fwd, folds]) => {
      // the folds hang: five lobes that turn a little as they fall, and a mantle's edge down the front of one side
      // (and the cloak that hangs from the busy arm's side, widest at the hip)
      const cloak = 0.3 * Math.max(0, Math.sin(a * -sg)) ** 2 * Math.max(0, 1 - Math.abs(y - 0.42) / 0.36);
      const f = 1 + folds * Math.cos(5 * a + y * 7 * sg) + folds * 0.6 * Math.max(0, Math.cos(a - sg * 0.9)) ** 6 + cloak;
      return [fwd + d * f * c, y, sg * side + w * f * s] as V3;
    }));
  }
  const m = skin(g, { joinI: true, crease: 75 });
  // the head, and the block the figure is carved with
  m.add(ball(0.066, 0, 8, 5), matMul(matTranslate(0.014, 0.915, -sg * 0.004), matScale(0.92, 1, 0.86)));
  m.add(box(-0.15, -0.03, -0.19, 0.15, 0.012, 0.19, ['y-']));
  return m;
}

const SKEW: V3 = [0.37, 0.19, 0.91];
/** An arm in its sleeve from the shoulder through the elbow to the hand, and the hand. */
function arm(shoulder: V3, elbow: V3, hand: V3): Mesh {
  const m = tube([shoulder, elbow, hand], (k) => [0.056, 0.048, 0.034][k], 5, SKEW, { crease: 80 });
  m.add(ball(0.03, 0, 5, 3), matTranslate(hand[0], hand[1], hand[2]));
  return m;
}

/** One figure: `stance` 0 to STANCES - 1. One unit high (a bishop's mitre stands a little over that), facing +x,
 *  standing on y = 0. */
export function figure(stance: number): Mesh {
  const sg = stance < 3 ? 1 : -1, kind = stance % 3;
  const m = body(sg);
  const sh = (side: number): V3 => [0, 0.75, side * 0.158];
  if (kind === 0) {
    // the right hand lifted in blessing, a book held against the hip
    m.add(arm(sh(sg), [0.07, 0.7, sg * 0.215], [0.115, 0.865, sg * 0.185]));
    m.add(arm(sh(-sg), [0.03, 0.6, -sg * 0.175], [0.12, 0.585, -sg * 0.075]));
    m.add(box(0.1, 0.55, -sg * 0.075 - 0.045, 0.145, 0.66, -sg * 0.075 + 0.045));
  } else if (kind === 1) {
    // a tall staff with a cross at its head in one hand, the other on the breast
    m.add(arm(sh(sg), [0.04, 0.61, sg * 0.195], [0.1, 0.665, sg * 0.222]));
    m.add(arm(sh(-sg), [0.055, 0.6, -sg * 0.165], [0.112, 0.7, -sg * 0.03]));
    const z = sg * 0.228;
    m.add(box(0.085, 0, z - 0.014, 0.113, 1.14, z + 0.014, ['y-']));
    m.add(box(0.085, 1.0, z - 0.085, 0.113, 1.03, z + 0.085));
  } else {
    // a bishop preaching: one arm out over the square, the other gathering the cope; the mitre
    m.add(arm(sh(sg), [0.07, 0.735, sg * 0.25], [0.155, 0.79, sg * 0.335]));
    m.add(arm(sh(-sg), [0.012, 0.585, -sg * 0.18], [0.075, 0.49, -sg * 0.15]));
    m.add(lathe([[0.058, 0.945], [0.06, 0.99], [0.035, 1.04], [0.002, 1.075]], { segments: 6, crease: 60 }), matMul(matTranslate(0.014, 0, -sg * 0.004), matScale(0.62, 1, 0.95)));
  }
  return m;
}

/** Which figure stands at the k-th place of a row: a hash, so neighbours differ and nothing repeats in step. */
export const stanceAt = (k: number): number => {
  const h = Math.sin(k * 127.1 + 311.7) * 43758.5453;
  return Math.floor((h - Math.floor(h)) * STANCES) % STANCES;
};

/** Figures set down by matrices (each already scaled to its figure's height), dealt among the stances: one list of
 *  matrices per stance. `fixed` gives chosen places their stance. */
export function dealt(matrices: number[][], fixed: Record<number, number> = {}): Float32Array[] {
  const lists: number[][] = Array.from({ length: STANCES }, () => []);
  matrices.forEach((mat, k) => lists[fixed[k] ?? stanceAt(k)].push(...mat));
  return lists.map((l) => new Float32Array(l));
}
