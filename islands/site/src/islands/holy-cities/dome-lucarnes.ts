// The lucarnes of St Peter's dome: three tiers of sixteen, one in every field between two ribs, and the four small
// doors at the dome's foot. Each is a little building standing out of the lead with an opening in it.
//
// DRAWN FROM Jack's frame DSC_7194 (the eye fitted as dome.ts's header says): the plates' data gives no figure for
// any of them, so every size and level here is ESTIMATED, measured off the photograph in proportion to the shell
// (whose arc is the plates') and good to about a quarter of a metre. What the photograph shows:
//  - the lowest tier: an upright aedicule, a square window in an architrave between two consoles under a pediment,
//    segmental and triangular by turns, in step with the drum's windows below (segmental on the axes and diagonals);
//  - the middle tier: an oval cartouche leaning back less than the lead does, so its head stands out as a hood,
//    with a wide low window in it, scrolls at its foot and a mask at its head;
//  - the top tier: a round frame, a short drum leaning out of the lead, with a small window in its upper half;
//  - at the foot, on the four diagonal fields only (two are in the photograph, the north-east and north-west; the
//    other two are set by symmetry): a small door in a stone frame with a curved head.
//
// SIMPLIFIED: the consoles are scrolls in profile; the cartouche's carving is its main shapes (a rolled rim, two
// scrolls, a mask as a boss); the middle and top tiers' windows are square-headed; the roofs behind the pediments
// are plain. The first two tiers and the doors are stone; the top tier is lead, as the photograph has it.

import type { Parts } from './types';
import { Mesh, Path2, awayFrom, ball, box, face, lathe, matMul, matRotZ, matTranslate, polygon, prism, sweepPlan, sweepWall, toPart, tube, withOpening, type Mat4, type P2, type V3 } from './geom';
import { leadAt, ring } from './dome-plates';

/** Measured off DSC_7194. Levels are above the basilica's floor; sizes in metres. */
export const LUCARNE_ESTIMATED = {
  /** the lowest tier: the sill's level, how far the face leans back from upright (it stands only a little steeper
   *  than the lead: no lucarne breaks the dome's outline in the photograph, where one stands at either edge), half
   *  the body's width, the cornice above the sill, half the pediment's reach, its rise, the window (half-width,
   *  foot, head above the sill) */
  first: { sill: 88.4, lean: 19, half: 0.95, cornice: 1.55, tip: 1.45, rise: 0.56, window: [0.575, 0.4, 1.27] },
  /** the middle tier: the foot's level, how far it leans back from upright (degrees), half its width, half its
   *  length, the window (half-width, foot, head above the cartouche's foot) */
  second: { foot: 96.45, lean: 26, a: 1.35, b: 1.45, window: [0.62, 0.72, 1.32] },
  /** the top tier: the foot's level, the lean, the radius, the window */
  third: { foot: 103.7, lean: 48, r: 0.92, window: [0.38, 0.95, 1.45] },
  /** the door at the foot: half its frame's width, the frame's height to the head's springing, the head's rise,
   *  the opening (half-width, foot, head) */
  door: { half: 0.55, height: 1.55, rise: 0.35, opening: [0.22, 0.1, 1.35] },
};
const LE = LUCARNE_ESTIMATED;
const RAD = Math.PI / 180;

interface Dormer { stone: Mesh; dark: Mesh; bars: Mesh }

/** The body of a dormer in its own frame (x out of its face, y up its face, z across): the outline pushed back
 *  `depth` into the dome, its face with a square opening `recess` deep, the dark panel behind and its glazing bars. */
function body(outline: P2[], open: [number, number, number], depth: number, recess: number, lights: [number, number], faceAt = 0): Dormer {
  const [hw, v0, v1] = open;
  const stone = depth > 0 ? prism(outline, [0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], -depth, 0, { front: false, crease: 35 }) : new Mesh();
  for (const piece of withOpening(outline, -hw, hw, v0, v1)) stone.add(polygon(piece, [faceAt, 0, 0], [0, 0, 1], [0, 1, 0], true));
  const xb = faceAt - recess;
  stone.add(face([xb, v0, -hw], [recess, 0, 0], [0, v1 - v0, 0], [0, 0, 1]));
  stone.add(face([xb, v0, hw], [recess, 0, 0], [0, v1 - v0, 0], [0, 0, -1]));
  stone.add(face([xb, v1, -hw], [recess, 0, 0], [0, 0, 2 * hw], [0, -1, 0]));
  stone.add(face([xb, v0, -hw], [recess, 0, 0], [0, 0, 2 * hw], [0, 1, 0]));
  const dark = face([xb, v0, -hw], [0, 0, 2 * hw], [0, v1 - v0, 0], [1, 0, 0]);
  const bars = new Mesh(), bw = 0.03;
  for (let k = 1; k <= lights[0]; k++) { const z = -hw + (2 * hw * k) / (lights[0] + 1); bars.add(box(xb, v0, z - bw / 2, xb + 0.04, v1, z + bw / 2, ['x-', 'y-', 'y+'])); }
  for (let k = 1; k <= lights[1]; k++) { const y = v0 + ((v1 - v0) * k) / (lights[1] + 1); bars.add(box(xb, y - bw / 2, -hw, xb + 0.035, y + bw / 2, hw, ['x-', 'z-', 'z+'])); }
  return { stone, dark, bars };
}

/** Sets a dormer built in its own frame onto the shell: its foot at the level `y`, standing `proud` of the lead
 *  there, leaning back `lean` degrees from upright. */
function onShell(y: number, proud: number, lean: number): Mat4 {
  const t = lean * RAD;
  return matMul(matTranslate(leadAt(y).r + proud * Math.cos(t), y + proud * Math.sin(t), 0), matRotZ(t));
}
const set = (d: Dormer, m: Mat4): Dormer => ({ stone: d.stone.moved(m), dark: d.dark.moved(m), bars: d.bars.moved(m) });

const BACK: V3 = [-4, 1, 0];

/** The lowest tier's aedicule, with one or the other pediment. */
function first(kind: 'segmental' | 'triangular'): Dormer {
  const f = LE.first, B = f.half, vc = f.cornice, T = f.tip, bed = vc + 0.14;
  let top: P2[];
  if (kind === 'triangular') top = [[T, bed], [0, bed + f.rise], [-T, bed]];
  else {
    const rho = (T * T + f.rise * f.rise) / (2 * f.rise), cy = bed + f.rise - rho, a = Math.asin(T / rho);
    top = [];
    for (let k = 0; k <= 10; k++) { const t = a - (2 * a * k) / 10; top.push([rho * Math.sin(t), cy + rho * Math.cos(t)]); }
  }
  const outline: P2[] = [[-B, 0], [B, 0], [B, vc], [T, vc], ...top, [-T, vc], [-B, vc]];
  const d = body(outline, f.window as [number, number, number], 1.7, 0.28, [3, 2]);
  const [hw, v0, v1] = f.window;
  // the window's architrave, the consoles, the level cornice and the raking one
  const arch = new Path2(-0.02, 0).to(0.05, 0).by(0, 0.09).quarter(0.025, 0.03, 'v', 2).to(0.075, 0.14).to(0, 0.14).pts;
  d.stone.add(awayFrom(sweepWall(arch, [[-hw, v0], [-hw, v1], [hw, v1], [hw, v0]], { closed: true }), BACK));
  const console_ = new Path2(0, v0 - 0.05).by(0.06, 0).to(0.06, vc - 0.42).quarter(0.1, 0.3, 'v', 4).by(0, 0.12).to(0, vc).pts;
  for (const s of [-1, 1]) d.stone.add(prism(console_, [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], Math.min(s * (hw + 0.17), s * (B - 0.02)), Math.max(s * (hw + 0.17), s * (B - 0.02)), { back: true, crease: 35 }));
  const cornice = new Path2(0, vc).quarter(0.07, 0.06, 'v', 3).to(0.16, vc + 0.07).by(0, 0.07).to(-0.05, vc + 0.16).pts;
  const zc = T - 0.2;
  d.stone.add(awayFrom(sweepPlan(cornice, [[-0.3, -zc], [0, -zc], [0, zc], [-0.3, zc]]), BACK));
  const rake = new Path2(-0.02, 0).to(0.12, 0).by(0.02, 0.02).by(0, 0.08).quarter(0.03, 0.05, 'h', 2).by(0, 0.03).to(-0.3, 0.18).to(-0.3, 0).pts;
  d.stone.add(awayFrom(sweepWall(rake, top.slice().reverse(), { cut0: [0, 1], cut1: [0, 1] }), [-4, 0.5, 0]));
  return d;
}

/** The middle tier's cartouche. */
function second(): Dormer {
  const s = LE.second, n = 28;
  const oval = (a: number, b: number, k: number): P2 => { const t = (2 * Math.PI * k) / n; return [a * Math.sin(t), s.b - b * Math.cos(t)]; };
  const outline: P2[] = [], inner: P2[] = [];
  for (let k = 0; k < n; k++) { outline.push(oval(s.a, s.b, k)); inner.push(oval(s.a - 0.3, s.b - 0.3, k)); }
  const d = body(inner, s.window as [number, number, number], 0, 0.22, [4, 1], -0.22);
  d.stone.add(prism(outline, [0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], -1.6, -0.05, { front: false, crease: 35 }));
  // the hollow inside the rim, and the rim itself: a roll round the oval, heavier over the head
  d.stone.add(prism(inner, [0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], -0.22, 0.0, { front: false, crease: 35 }).flip());
  const line: V3[] = [];
  for (let k = 0; k < n; k++) { const [z, v] = oval(s.a - 0.15, s.b - 0.15, k); line.push([-0.05, v, z]); }
  d.stone.add(tube(line, (k) => 0.2 + 0.09 * (0.5 - 0.5 * Math.cos((2 * Math.PI * k) / n)), 7, [1, 0, 0], { loop: true, from: -Math.PI * 0.62, to: Math.PI * 0.62 }));
  // the scrolls at its foot, the lobe between them, the mask at its head
  const puck = lathe([[0.001, 0], [0.2, 0], [0.25, 0.05], [0.25, 0.13], [0.2, 0.18], [0.07, 0.18], [0.001, 0.24]], { segments: 10, crease: 40 });
  const out = matRotZ(-Math.PI / 2);
  for (const q of [-1, 1]) d.stone.add(puck, matMul(matTranslate(-0.1, 0.22, q * (s.a - 0.5)), out));
  d.stone.add(ball(0.3, 0, 8, 4), matMul(matTranslate(-0.12, -0.02, 0), [1, 0, 0, 0, 0, 0.8, 0, 0, 0, 0, 1.4, 0, 0, 0, 0, 1]));
  d.stone.add(ball(0.3, 0, 8, 4), matMul(matTranslate(-0.02, 2 * s.b - 0.08, 0), [0.9, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1.3, 0, 0, 0, 0, 1]));
  return d;
}

/** The top tier's round frame. */
function third(): Dormer {
  const s = LE.third, n = 24;
  const circle = (r: number, k: number): P2 => { const t = (2 * Math.PI * k) / n; return [r * Math.sin(t), s.r - r * Math.cos(t)]; };
  const outline: P2[] = [], inner: P2[] = [];
  for (let k = 0; k < n; k++) { outline.push(circle(s.r, k)); inner.push(circle(s.r - 0.24, k)); }
  const d = body(inner, s.window as [number, number, number], 0, 0.16, [2, 1], -0.08);
  d.stone.add(prism(outline, [0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], -1.9, -0.04, { front: false, crease: 35 }));
  d.stone.add(prism(inner, [0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], -0.08, 0.0, { front: false, crease: 35 }).flip());
  const line: V3[] = [];
  for (let k = 0; k < n; k++) { const [z, v] = circle(s.r - 0.12, k); line.push([-0.04, v, z]); }
  d.stone.add(tube(line, () => 0.16, 6, [1, 0, 0], { loop: true, from: -Math.PI * 0.62, to: Math.PI * 0.62 }));
  return d;
}

/** The door at the dome's foot. */
function door(): Dormer {
  const s = LE.door, rho = (s.half * s.half + s.rise * s.rise) / (2 * s.rise), cy = s.height + s.rise - rho, a = Math.asin(s.half / rho);
  const outline: P2[] = [[-s.half, 0], [s.half, 0]];
  for (let k = 0; k <= 8; k++) { const t = a - (2 * a * k) / 8; outline.push([rho * Math.sin(t), cy + rho * Math.cos(t)]); }
  const d = body(outline, s.opening as [number, number, number], 1.2, 0.3, [0, 0]);
  const [hw, v0, v1] = s.opening;
  const arch = new Path2(-0.02, 0).to(0.05, 0).by(0, 0.1).quarter(0.02, 0.03, 'v', 2).to(0.07, 0.15).to(0, 0.15).pts;
  d.stone.add(awayFrom(sweepWall(arch, [[-hw, v0], [-hw, v1], [hw, v1], [hw, v0]], { closed: true }), BACK));
  // the little scroll on its head
  d.stone.add(lathe([[0.001, 0], [0.16, 0], [0.2, 0.04], [0.2, 0.1], [0.14, 0.14], [0.001, 0.18]], { segments: 8, crease: 40 }), matMul(matTranslate(-0.02, s.height + 0.02, 0), matRotZ(-Math.PI / 2)));
  return d;
}

/** All the lucarnes, set on the shell (a field's middle is a window's axis). `spring` is where the lead begins. */
export function buildLucarnes(spring: number): Parts {
  const parts: Parts = [];
  const all = ring(0), even = ring(0, 8), odd = ring(22.5, 8);
  const m1 = onShell(LE.first.sill, 0.1, LE.first.lean);
  const seg = set(first('segmental'), m1), tri = set(first('triangular'), m1);
  parts.push(toPart('dome.lucarne.1.segmental', 'travertine', seg.stone, { instances: even }));
  parts.push(toPart('dome.lucarne.1.triangular', 'travertine', tri.stone, { instances: odd }));
  parts.push(toPart('dome.lucarne.1.glass', 'opening', seg.dark, { instances: all, glow: 1, castShadow: false }));
  parts.push(toPart('dome.lucarne.1.bars', 'bronze', seg.bars, { instances: all, castShadow: false }));
  const two = set(second(), onShell(LE.second.foot, 0.1, LE.second.lean));
  parts.push(toPart('dome.lucarne.2', 'travertine', two.stone, { instances: all }));
  parts.push(toPart('dome.lucarne.2.glass', 'opening', two.dark, { instances: all, glow: 1, castShadow: false }));
  parts.push(toPart('dome.lucarne.2.bars', 'bronze', two.bars, { instances: all, castShadow: false }));
  const three = set(third(), onShell(LE.third.foot, 0.2, LE.third.lean));
  parts.push(toPart('dome.lucarne.3', 'lead', three.stone, { instances: all }));
  parts.push(toPart('dome.lucarne.3.glass', 'opening', three.dark, { instances: all, glow: 1, castShadow: false }));
  parts.push(toPart('dome.lucarne.3.bars', 'bronze', three.bars, { instances: all, castShadow: false }));
  const dr = set(door(), onShell(spring, 0.3, 0)), diag = ring(45, 4);
  parts.push(toPart('dome.door', 'travertine', dr.stone, { instances: diag }));
  parts.push(toPart('dome.door.opening', 'opening', dr.dark, { instances: diag, glow: 1, castShadow: false }));
  return parts;
}
