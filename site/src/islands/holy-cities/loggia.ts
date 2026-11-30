// The middle loggia (version 7, November 30, 2026; Jack: "Yes, build it"): the storey over the middle door, between the two
// middle giant columns, as DSC_6834 has it. Up to version 6 it was a plain window under a blocked pediment (mostly behind the
// hanging in the frame it was built from); at the cut it was the next thing that changed.
//
// READ OFF DSC_6834 through the engine's camera (docs/photography-run/islands/rome-colour-2026-11-29/tools/solve/loggia.py).
// How far out a thing stands is where its left and right copies are as far from the axis as each other (a tenth of a metre or
// so); then its height and place follow, and the two sides agree to 3 cm, the heights to 5 cm:
//  - two small Ionic columns 2.545 m out, 0.5 m from the wall, each with its own block of entablature; the cornice between
//    them back on the wall; a segmental pediment right across (its curves about 24.1 m, 4.17 to 4.61 m);
//  - the window's archivolt 1.71 to 2.03 m about 24.3 m, 0.4 m proud, its keystone a scrolled console with a mask;
//  - the window's timber in the plane 0.46 m back: the transom at 24.57 to 24.70 m, bars 0.565 m apart and 0.84 m high, a fan
//    over it of two arcs (0.53 and 1.11 m) and four rays; curtains behind (loggia-dress.ts, with the marbles);
//  - the balcony: 2.4 m out, its front on the giant columns' fronts (it was 1.2 m), its ends 3.0 m from the axis; a solid
//    pedestal at each end, then balusters; a dado, a deep white cornice, a scaled and fluted console at each end;
//  - under it, the wall half a metre forward, a head on a fluted strip under each console, and between them the framed
//    relief (Buonvicino's Christ giving Peter the keys), of which his frame shows a strip beside the hanging and one under it.
// ESTIMATED: the mouldings' profiles within their read heights; what the balcony and the hanging hide (the columns' feet, the
// balcony's floor, the relief's middle); that the lower wall is level with the pilasters' faces (0.5 m); the carving's drawing.
import { Mesh, awayFrom, ball, box, lathe, matMul, matRotX, matRotY, matRotZ, matScale, matTranslate, prism, sweepPlan, tube, type Mat4, type P2, type V3 } from './geom';
import { CORNICE, F, FRONT, FWD, arc, block, face2, feather, festoon, ledge, moulding, proud, roundHead, scaled } from './facade';

const RAD = Math.PI / 180;
/** Metres from the axis (v), over the portico's floor (y), out from the middle part's wall (out). */
export const LOGGIA = {
  /** the window: half its width, its springing, how far its timber is behind the wall's face, its floor */
  half: 1.71, spring: 24.3, back: 0.46, floor: 18.0,
  /** the archivolt's outer radius and how far it stands out */
  arch: 2.03, archOut: 0.42,
  /** the small columns: place, how far out, the foot of the shaft and its two radii, the head of the shaft, the capital's top */
  col: { v: 2.545, out: 0.5, foot: 19.85, r0: 0.33, r1: 0.285, head: 24.79, top: 25.58 },
  /** the entablature block: half its width, its front; architrave, frieze, corona */
  ent: { half: 0.285, out: 0.6, arch: 26.04, frieze: 26.63, corona: 26.91, top: 27.18 },
  /** the pediment: its centre's height, the soffit's and the cyma's radii, how far out */
  ped: { cy: 24.1, r0: 4.17, r1: 4.61, out: 1.2 },
  /** the balcony: rail's top and foot, the die's face and end, the pedestal's inner edge, the cornice's top */
  bal: { rail: 19.32, cap: 19.08, foot: 18.28, dado: 17.7, out: 2.28, end: 2.91, die: 2.45 },
  /** the wall under it and its ends (the pilasters' outer edges) */
  low: { out: 0.5, half: 4.05, foot: 12.75, top: 17.61 },
  /** the relief's picture: half its width, its foot and head */
  relief: { half: 1.78, y: [13.72, 15.92] as [number, number] },
} as const;
const W = (): number => F + FWD;

/** THE STONE'S TONE, piece by piece: the façade's travertine (materials.ts travertine) is one material, tuned on the walls; his
 *  columns, balcony and carving here are each their own tone of it. A piece carries [gain, warm] where the wall's pieces carry
 *  their metres: uv.x the warmth (0 none, 1 his orange), uv.y TONE_AT + the gain. Set on DSC_6834's mean for each part. */
export const TONE_AT = 1000;
export const TONE = {
  shaft: [1.05, 0.75], capital: [0.62, 1.0], block: [0.97, 0.6], blockBed: [0.9, 0.85], blockHead: [0.8, 0.6], cornice: [0.97, 0.95], rake: [1.4, 0.9], soffit: [0.28, 1.9], tympanum: [0.5, 0.9], cherub: [0.52, 0.9],
  jamb: [1.38, 0.75], ring: [0.8, 0.6], keystone: [0.44, 1.1], band: [1.05, 0.5], rail: [1.1, 0.1], die: [1.0, 0.15], dado: [1.28, 0.1], corona: [1.26, 0.05], bed: [0.85, 0.8],
  console: [0.46, 1.5], wall: [1.15, 0.25], herm: [0.9, 0.7], head: [0.5, 1.0], frame: [0.62, 0.85], base: [0.95, 0.6], pilaster: [0.98, 0.5],
  /** the wall beside the columns over its band: [at its foot, at its head], south and north */
  upper: { 1: [[0.9, 0.4], [0.62, 0.35]], [-1]: [[1.35, 0.6], [0.85, 0.4]] },
} as const;
type Tone = readonly [number, number];
export function toned(m: Mesh, tone: Tone | ((y: number) => Tone), draw: (q: Mesh) => void): void {
  const q = new Mesh();
  draw(q);
  for (let k = 0; k < q.t.length; k += 2) { const [gain, warm] = typeof tone === 'function' ? tone(q.p[(k / 2) * 3 + 1]) : tone; q.t[k] = warm; q.t[k + 1] = TONE_AT + gain; }
  m.add(q);
}

/** A small column with an angular Ionic capital, its scrolls toward the square and either side: base, shaft with its
 *  swelling, necking, the egg and the festoon between the scrolls, the hollowed abacus with a flower. */
function ionicColumn(m: Mesh, shaftM: Mesh, v: number): void {
  const C = LOGGIA.col, x = W() + C.out, at = matTranslate(x, 0, v);
  shaftM.add(box(x - 0.46, LOGGIA.floor, v - 0.46, x + 0.46, 19.22, v + 0.46, ['y-']));
  shaftM.add(box(x - 0.51, 19.22, v - 0.51, x + 0.51, 19.36, v + 0.51));
  shaftM.add(box(x - 0.43, 19.36, v - 0.43, x + 0.43, 19.48, v + 0.43, ['y-']));
  const shaft: P2[] = [[0.42, 19.48], [0.44, 19.53], [0.42, 19.6], [0.36, 19.64], [0.36, 19.68], [0.39, 19.72], [0.39, 19.76], [0.35, 19.79], [C.r0, C.foot], [C.r0, 21.2], [C.r0 * 0.96, 22.6], [C.r1, C.head], [C.r1 + 0.045, C.head + 0.01], [C.r1 + 0.045, C.head + 0.06], [C.r1, C.head + 0.08], [C.r1 + 0.005, 25.02]];
  const bell: P2[] = [[C.r1 + 0.005, 25.02], [0.33, 25.06], [0.37, 25.14], [0.37, 25.2], [0.33, 25.3], [0.31, 25.42]];
  shaftM.add(lathe(shaft, { segments: 22, crease: 40 }), at);
  m.add(lathe(bell, { segments: 16, crease: 40 }), at);
  // the abacus: hollowed on each side, its corners cut
  const hollow = (c: number, h: number): P2[] => [0, 1, 2, 3].flatMap((q) => [[c, -c + 0.07], [c * 0.83, -h], [c * 0.78, 0], [c * 0.83, h], [c, c - 0.07]].map(([a, b]) => { const s = Math.sin((q * Math.PI) / 2), k = Math.cos((q * Math.PI) / 2); return [a * k - b * s, a * s + b * k] as P2; }));
  for (const [y0, y1, c] of [[25.38, 25.49, 0.4], [25.49, C.top, 0.455]]) m.add(prism(hollow(c, c * 0.45), [x, 0, v], [1, 0, 0], [0, 0, 1], [0, 1, 0], y0, y1, { back: true, crease: 20 }));
  for (const [a, b] of [[1, 0], [0, 1], [0, -1]]) m.add(ball(0.06, 0, 7, 5), matTranslate(x + a * 0.36, 25.5, v + b * 0.36));
  // the scrolls: a spiral band on a disc, two to the square and one to each side, a little splayed
  const spiral = (hand: number): V3[] => Array.from({ length: 19 }, (_, k) => { const t = k / 18, a = Math.PI / 2 + hand * t * Math.PI * 3.6, r = 0.15 * (1 - 0.78 * t); return [0.02 * t, r * Math.sin(a), r * Math.cos(a)] as V3; });
  for (const [side, u] of [[0, -1], [0, 1], [1, 1], [-1, -1]] as const) {
    // (side 0 the front; 1 the south side's front corner, -1 the north's)
    const turn = side === 0 ? -u * 0.3 : side * (Math.PI / 2) - side * 0.3, off: V3 = side === 0 ? [0.28, 25.22, u * 0.29] : [0.29, 25.22, side * 0.28];
    const put = matMul(at, matTranslate(...off), matRotY(side === 0 ? turn : -turn));
    m.add(tube(spiral(side === 0 ? -u : side), (k) => 0.036 - 0.0011 * k, 5, [1, 0, 0]), put);
    m.add(lathe([[0.001, -0.06], [0.16, -0.06], [0.165, -0.03], [0.15, -0.005], [0.001, 0]], { segments: 12, crease: 40 }), matMul(put, matRotZ(-Math.PI / 2)));
    m.add(ball(0.035, 0, 6, 4), put);
  }
  // the festoon hung between the two front scrolls, the eggs over it
  for (let k = 0; k <= 8; k++) { const t = k / 8; m.add(ball(0.034 + 0.016 * Math.sin(Math.PI * t), 0, 6, 4), matTranslate(x + 0.34, 25.17 - 0.11 * Math.sin(Math.PI * t), v - 0.2 + 0.4 * t)); }
  for (const z of [-0.12, 0, 0.12]) m.add(ball(1, 0, 6, 4), matMul(matTranslate(x + 0.33, 25.28, v + z), matScale(0.05, 0.06, 0.045)));
}

/** The block of entablature each column carries: architrave in two faces, frieze, bed moulding, corona. */
function entBlock(m: Mesh, bed: Mesh, v: number): void {
  const E = LOGGIA.ent, x0 = W(), x1 = x0 + E.out, h = E.half;
  m.add(box(x0, LOGGIA.col.top, v - h + 0.02, x1 - 0.02, 25.76, v + h - 0.02, ['x-']));
  m.add(box(x0, 25.76, v - h, x1, 25.92, v + h, ['x-']));
  m.add(box(x0, E.arch, v - h, x1, E.frieze, v + h, ['x-']));
  const line: P2[] = [[x0, v - h], [x1, v - h], [x1, v + h], [x0, v + h]], inside: V3 = [x0 + 0.2, 26, v], over: V3 = [x0 + 0.2, 27.1, v];
  m.add(awayFrom(sweepPlan([[0, 25.92], [0.03, 25.94], [0.05, 25.99], [0.075, 26.0], [0.075, E.arch], [0, E.arch + 0.01]], line, { crease: 40 }), inside));
  bed.add(awayFrom(sweepPlan([[0, E.frieze - 0.02], [0.03, E.frieze - 0.02], [0.03, E.frieze + 0.03], [0.05, E.frieze + 0.09], [0.09, E.frieze + 0.15], [0.15, E.frieze + 0.2], [0.21, E.frieze + 0.23], [0.245, E.frieze + 0.24], [0.245, E.corona], [0.25, E.corona + 0.005]], line, { crease: 40 }), over));
  m.add(box(x0, E.corona, v - 0.625, x1 + 0.26, E.top - 0.03, v + 0.625, ['x-']));
  m.add(box(x0, E.top - 0.03, v - 0.64, x1 + 0.28, E.top, v + 0.64, ['x-']));
}

/** The head and wings in the pediment, with the fruit hung under them. */
function cherubRelief(m: Mesh): void {
  const x = W() + 0.12, y = 27.78;
  m.add(ball(0.155, 0, 10, 8), matMul(matTranslate(x + 0.16, y, 0.03), matScale(0.85, 1.22, 0.95)));
  m.add(ball(0.035, 0, 5, 4), matTranslate(x + 0.3, y - 0.02, 0.03));
  for (let k = 0; k < 9; k++) { const a = (10 + 20 * k) * RAD; m.add(ball(0.06, 0, 6, 4), matTranslate(x + 0.13, y + 0.06 + 0.19 * Math.sin(a), 0.03 + 0.17 * Math.cos(a))); }
  for (const s of [-1, 1]) {
    const z = (d: number): number => 0.03 + s * d;
    // the wing's leading edge, arched; its feathers hung from it; its second row
    const edge: P2[] = [[0.12, 27.84], [0.35, 27.92], [0.65, 27.97], [0.95, 27.92], [1.18, 27.78], [1.28, 27.6]];
    m.add(tube(edge.map(([d, h]) => [x + 0.1, h, z(d)] as V3), (k) => 0.062 - 0.007 * k, 6, [1, 0, 0]));
    for (let k = 0; k < 12; k++) { const t = k / 11, d = 0.16 + 1.04 * t, h = 27.9 + 0.06 * Math.sin(Math.PI * t) - 0.2 * t * t; feather(m, x + 0.03 + 0.05 * (1 - t), h, z(d), 0.42 - 0.1 * t, 0.14, 0.06, s * (150 + 18 * t) * RAD); }
    for (let k = 0; k < 8; k++) { const t = k / 7, d = 0.2 + 0.85 * t; feather(m, x + 0.1, 27.92 + 0.04 * Math.sin(Math.PI * t) - 0.16 * t * t, z(d), 0.2, 0.15, 0.06, s * (146 + 20 * t) * RAD); }
    for (let k = 0; k < 6; k++) feather(m, x + 0.12 - 0.008 * k, 27.7 - 0.012 * k, z(0.05 + 0.055 * k), 0.36 + 0.035 * k, 0.15, 0.07, s * (174 - 13 * k) * RAD);
    // the fruit
    for (let k = 0; k < 11; k++) { const t = k / 10; m.add(ball(0.045 + 0.022 * Math.sin(Math.PI * t), 0, 6, 4), matTranslate(x + 0.06, 27.52 - 0.2 * t - 0.04 * Math.sin(Math.PI * t * 2), z(1.2 - 0.62 * t))); }
    for (let k = 0; k < 5; k++) m.add(ball(0.055, 0, 6, 4), matTranslate(x + 0.07, 27.5 - 0.06 * (k % 3), z(1.12 + 0.05 * (k % 2) - 0.04 * k)));
  }
}

/** The keystone: a tapered console, a scroll across its head, a mask, a leaf at its foot. */
function keystone(m: Mesh): void {
  const x = W(), poly: P2[] = [[-0.19, 25.87], [0.19, 25.87], [0.275, 26.5], [0.275, 26.64], [-0.275, 26.64], [-0.275, 26.5]];
  m.add(proud(poly, 0, 0, 0.5));
  m.add(lathe([[0.001, -0.26], [0.1, -0.26], [0.1, 0.26], [0.001, 0.26]], { segments: 10, crease: 40 }), matMul(matTranslate(x + 0.5, 26.52, 0), matRotX(Math.PI / 2)));
  m.add(ball(0.13, 0, 8, 6), matMul(matTranslate(x + 0.53, 26.26, 0), matScale(0.7, 1.15, 1)));
  for (const s of [-1, 1]) {
    m.add(ball(0.07, 0, 6, 4), matTranslate(x + 0.52, 26.38, s * 0.14));
    feather(m, x + 0.5, 26.2, s * 0.12, 0.3, 0.1, 0.06, s * 172 * RAD);
    m.add(ball(0.06, 0, 6, 4), matTranslate(x + 0.58, 26.53, s * 0.13));
  }
  for (const a of [150, 180, 210]) feather(m, x + 0.52, 26.08, 0, 0.22, 0.11, 0.06, a * RAD);
}

/** A run of wall or a face of it as cells, `out` from the middle's wall. */
const cells = (m: Mesh, v0: number, v1: number, y0: number, y1: number, out: number): void => { m.add(face2(v0, v1, y0, y1, out, Math.max(1, Math.ceil((v1 - v0) / 0.45)), Math.max(1, Math.ceil((y1 - y0) / 0.45)))); };

/** The balcony and its two consoles. */
function balcony(all: Mesh, bal: Mat4[]): void {
  const B = LOGGIA.bal, x0 = W(), x1 = x0 + B.out, inside: V3 = [x0 + 1, 18.5, 0];
  const round = (e: number, d: number): P2[] => [[x0, -e], [x1 + d, -e], [x1 + d, e], [x0, e]];
  // the dado, the step over it, the floor, the rail
  toned(all, TONE.dado, (m) => {
  for (const s of [-1, 1]) m.add(box(x0, B.dado, Math.min(s * B.end, s * (B.end - 0.3)), x1, B.foot, Math.max(s * B.end, s * (B.end - 0.3)), ['y-', 'x-']));
  m.add(box(x0, B.dado, -B.end, x1, LOGGIA.floor, B.end, ['y-', 'x-']));
  m.add(box(x1 - 0.3, LOGGIA.floor, -B.end + 0.3, x1, B.foot, B.end - 0.3, ['y-']));
  m.add(awayFrom(sweepPlan([[0, 18.14], [0.03, 18.16], [0.035, 18.22], [0, 18.26]], round(B.end, 0), { crease: 40 }), inside));
  });
  const rail: P2[] = [[-0.3, 19.1], [0, B.cap], [0.03, B.cap + 0.02], [0.05, B.cap + 0.06], [0.08, B.cap + 0.08], [0.085, 19.17], [0.11, 19.18], [0.115, 19.29], [0.09, B.rail], [-0.3, B.rail], [-0.3, 19.1]];
  toned(all, TONE.rail, (m) => { m.add(awayFrom(sweepPlan(rail, round(B.end, 0), { crease: 40 }), [x0 + 0.1, 18.6, 0])); });
  // the pedestals: the corners', one between each corner and the middle (behind the hanging), and the returns'
  toned(all, TONE.die, (m) => { for (const s of [-1, 1]) {
    for (const [a, b] of [[B.die, B.end], [0.72, 1.0]]) m.add(box(x1 - 0.42, B.foot, Math.min(s * a, s * b), x1, B.cap + 0.02, Math.max(s * a, s * b), ['y-']));
    m.add(box(x0, B.foot, Math.min(s * (B.end - 0.34), s * B.end), x0 + LOGGIA.low.out + 0.5, B.cap + 0.02, Math.max(s * (B.end - 0.34), s * B.end), ['y-', 'x-']));
    for (let x = x0 + LOGGIA.low.out + 0.64; x < x1 - 0.5; x += 0.29) bal.push(matMul(matTranslate(x, B.foot, s * (B.end - 0.17)), matScale(1.3, B.cap - B.foot + 0.02, 1.3)));
    for (const [a, b] of [[1.0, B.die], [0, 0.72]]) {
      const n = Math.round((b - a) / 0.285);
      for (let k = 0; k < n; k++) bal.push(matMul(matTranslate(x1 - 0.17, B.foot, s * (a + ((b - a) * (k + 0.5)) / n)), matScale(1.3, B.cap - B.foot + 0.02, 1.3)));
    }
  } });
  // the cornice under the dado: the cyma's fillet, the corona, its soffit
  const corn: P2[] = [[-0.35, 17.27], [0.23, 17.28], [0.25, 17.3], [0.25, 17.46], [0.27, 17.48], [0.28, 17.53], [0.33, 17.6], [0.345, 17.62], [0.345, 17.67], [0, 17.71]];
  toned(all, TONE.corona, (m) => {
    m.add(awayFrom(sweepPlan(corn, round(B.end, 0), { crease: 40 }), inside));
    m.add(box(x0, 17.26, -B.end, x1 - 0.2, 17.7, B.end, ['x-', 'y+']));
  });
  // the bed moulding, broken forward over each console and back between them
  for (const s of [-1, 1]) {
    const a = 2.2, b = 2.83, zs: [number, number] = s > 0 ? [a, b] : [-b, -a], bx = x0 + 2.12;
    toned(all, TONE.bed, (m) => {
    m.add(box(x0, 16.92, zs[0], bx, 17.06, zs[1], ['x-']));
    m.add(awayFrom(sweepPlan([[0, 17.05], [0.02, 17.06], [0.03, 17.12], [0.07, 17.16], [0.1, 17.23], [0.16, 17.28]], [[x0, zs[0]], [bx, zs[0]], [bx, zs[1]], [x0, zs[1]]], { crease: 40 }), [x0 + 1, 17, (zs[0] + zs[1]) / 2]));
    });
    toned(all, TONE.console, (m) => scaledConsole(m, s));
  }
  toned(all, TONE.wall, (m) => cells(m, -2.2, 2.2, 16.2, 17.26, 0.52));
}

/** A console under the balcony's end: an S from the cornice to the head's cap, its head covered in scales, its neck fluted. */
function scaledConsole(m: Mesh, s: number): void {
  const x0 = W(), c = s * 2.505, h = 0.285;
  const curl = (cx: number, cy: number, r: number, a0: number, a1: number, n: number): P2[] => Array.from({ length: n + 1 }, (_, q) => { const a = (a0 + ((a1 - a0) * q) / n) * RAD; return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as P2; });
  const poly: P2[] = [[0.5, 16.93], [2.06, 16.93], ...curl(1.92, 16.69, 0.26, 62, -82, 9), [1.86, 16.46], [1.6, 16.4], [1.36, 16.3], [1.22, 16.22], ...curl(1.1, 16.18, 0.1, 20, -100, 5), [0.5, 16.08]];
  m.add(prism(poly, [x0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], c - h, c + h, { back: true, crease: 35 }));
  // the raised edges of its head, the scales between them (three rows), the flutes' ridges down its neck
  for (const e of [-1, 1]) m.add(prism([...curl(1.92, 16.69, 0.285, 70, -80, 9), ...curl(1.92, 16.69, 0.24, -80, 70, 9)], [x0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], c + e * h - 0.035, c + e * h + 0.035, { back: true, crease: 35 }));
  for (let r = 0; r < 4; r++) for (let k = 0; k < (r % 2 ? 4 : 3); k++) {
    const a = (40 - 33 * r) * RAD, z = c + (k - (r % 2 ? 1.5 : 1)) * 0.155;
    m.add(ball(1, 0, 7, 5), matMul(matTranslate(x0 + 1.92 + 0.262 * Math.cos(a), 16.69 + 0.262 * Math.sin(a), z), matRotZ(a), matScale(0.035, 0.085, 0.076)));
  }
  for (let k = 0; k < 4; k++) m.add(tube([[x0 + 1.86, 16.46, 0], [x0 + 1.6, 16.39, 0], [x0 + 1.36, 16.29, 0], [x0 + 1.2, 16.2, 0]].map(([a, b]) => [a, b, c + (k - 1.5) * 0.145] as V3), () => 0.045, 5, [0, 0, 1]));
  for (let k = 0; k < 4; k++) m.add(ball(0.06, 0, 6, 4), matTranslate(x0 + 1.19, 16.15, c + (k - 1.5) * 0.14));
  // the beads under the cornice, and the scroll on the wall beside it
  for (let k = 0; k < 3; k++) m.add(ball(0.06, 0, 6, 4), matMul(matTranslate(x0 + 2.12, 16.92, c + (k - 1) * 0.19), matScale(1, 0.8, 1.3)));
  const ear: V3[] = [...Array.from({ length: 15 }, (_, k) => { const t = k / 14, a = -t * Math.PI * 3.2 * s + (s > 0 ? Math.PI : 0), r = 0.04 + 0.09 * t; return [x0 + 0.5, 16.95 + r * Math.sin(a), s * 2.94 + r * Math.cos(a) * 1] as V3; }), [x0 + 0.5, 16.7, s * 2.9], [x0 + 0.5, 16.45, s * 2.82]];
  m.add(tube(ear, () => 0.05, 5, [1, 0, 0]));
}

/** The head on its fluted strip under a console. */
function herm(m: Mesh, headM: Mesh, s: number): void {
  const x0 = W(), c = s * 2.5, at = (a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-b, -a]);
  const slab = (a: number, b: number, y0: number, y1: number, o0: number, o1: number): void => { const [p, q] = at(a, b); m.add(box(x0 + o0, y0, p, x0 + o1, y1, q, ['x-'])); };
  slab(2.27, 2.73, 13.45, 15.98, 0.5, 0.82);
  m.add(awayFrom(sweepPlan([[0, 15.94], [0.03, 15.96], [0.05, 16.02], [0.1, 16.06], [0.13, 16.08], [0.13, 16.15], [0, 16.16]], [[x0 + 0.5, c - 0.24], [x0 + 0.98, c - 0.24], [x0 + 0.98, c + 0.24], [x0 + 0.5, c + 0.24]], { crease: 40 }), [x0 + 0.6, 16, c]));
  m.add(box(x0 + 0.5, 15.9, c - 0.24, x0 + 0.98, 16.16, c + 0.24, ['x-']));
  // the strip, its flutes' fillets, the drop, the bracket under it, the base
  m.add(prism([[c - 0.165, 13.82], [c + 0.165, 13.82], [c + 0.18, 15.2], [c - 0.18, 15.2]], [x0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], 0.8, 0.92));
  for (const k of [-1, -0.36, 0.36, 1]) m.add(box(x0 + 0.9, 13.84, c + k * 0.145 - 0.026, x0 + 0.985, 15.16, c + k * 0.145 + 0.026, ['x-']));
  for (let k = 0; k < 5; k++) m.add(ball(0.045 + 0.008 * k, 0, 6, 4), matTranslate(x0 + 0.99, 15.02 - 0.085 * k, c));
  m.add(prism([[c, 13.58], [c + 0.2, 13.78], [c + 0.2, 13.83], [c - 0.2, 13.83], [c - 0.2, 13.78]], [x0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], 0.8, 0.93));
  slab(2.19, 2.8, 13.32, 13.46, 0.5, 0.98);
  slab(2.23, 2.74, 13.0, 13.32, 0.5, 0.86);
  // the head: face, nose, brow, hair, the cloth knotted at the neck
  const x = x0 + 0.93, y = 15.66;
  headM.add(ball(0.135, 0, 10, 8), matMul(matTranslate(x, y - 0.02, c), matScale(1, 1.35, 0.95)));
  headM.add(ball(0.03, 0, 5, 4), matMul(matTranslate(x + 0.14, y - 0.03, c), matScale(1, 1.6, 0.8)));
  headM.add(box(x + 0.06, y + 0.035, c - 0.09, x + 0.135, y + 0.055, c + 0.09));
  for (let k = 0; k < 9; k++) { const a = (-10 + 25 * k) * RAD; headM.add(ball(0.062, 0, 6, 4), matTranslate(x + 0.02 + 0.03 * Math.sin(a), y + 0.07 + 0.15 * Math.sin(a), c + 0.16 * Math.cos(a))); }
  for (const e of [-1, 1]) {
    headM.add(ball(0.055, 0, 6, 4), matTranslate(x, y - 0.12, c + e * 0.18));
    headM.add(ball(0.05, 0, 6, 4), matTranslate(x, y - 0.24, c + e * 0.19));
    headM.add(tube([[x - 0.02, y - 0.16, c + e * 0.2], [x + 0.06, y - 0.32, c + e * 0.12], [x + 0.08, y - 0.4, c]], () => 0.045, 5, [1, 0, 0]));
  }
}

/** The relief's frame: its mouldings round the picture. */
function reliefFrame(m: Mesh): void {
  const R = LOGGIA.relief, o = LOGGIA.low.out, [y0, y1] = R.y, w = { ...FRONT(0), o: [W() + o, 0, 0] as V3 };
  const prof: P2[] = [[0, 0], [0.3, 0], [0.34, 0.03], [0.36, 0.09], [0.33, 0.12], [0.33, 0.19], [0.39, 0.21], [0.42, 0.26], [0.36, 0.28], [0.36, 0.31], [0.46, 0.33], [0.47, 0.38], [0.43, 0.43], [0, 0.43]];
  moulding(m, w, [[-R.half, y0], [-R.half, y1], [R.half, y1], [R.half, y0]], prof, [0, (y0 + y1) / 2], true);
}

/** The frame's foot, broken back in the middle. */
function reliefBase(m: Mesh): void {
  const o = LOGGIA.low.out;
  for (const s of [-1, 1]) {
    ledge(m, 0, ...((s > 0 ? [1.08, 2.23] : [-2.23, -1.08]) as [number, number]), 13.11, scaled(CORNICE, 0.2, 0.22), o + 0.28);
    m.add(block(s * 1.08, s * 2.2, 13.11, 13.33, o + 0.3));
  }
  ledge(m, 0, -1.08, 1.08, 13.2, scaled(CORNICE, 0.16, 0.16), o + 0.2);
  m.add(block(-1.08, 1.08, 13.2, 13.33, o + 0.3));
}

/** The middle loggia's stone; its balusters go into `bal`. */
export function middleLoggia(all: Mesh, bal: Mat4[]): void {
  const G = LOGGIA, R = G.half, x0 = W(), low = G.low;
  toned(all, (y) => { const t = Math.max(0, Math.min(1, (y - 23.6) / 1.4)); return [TONE.jamb[0] + (TONE.ring[0] - TONE.jamb[0]) * t, TONE.jamb[1]]; }, (m) => {
    roundHead(m, 0, G.spring, R, G.back + 0.16);
    // the archivolt round the opening and down its jambs to the floor
    const prof: P2[] = [[-0.02, 0], [0.38, 0], [G.archOut, 0.025], [G.archOut, 0.08], [0.385, 0.095], [0.385, 0.17], [0.35, 0.185], [0.35, 0.215], [0.28, 0.25], [0.22, 0.3], [0.22, G.arch - R], [0, G.arch - R]];
    moulding(m, FRONT(0), [[-R, G.floor], ...arc(0, G.spring, R, 180, 0, 28), [R, G.floor]], prof, [0, G.spring]);
    // the impost on each reveal
    for (const s of [-1, 1]) for (const [a, y, h] of [[0.04, 24.08, 0.12], [0.06, 24.2, 0.12]]) m.add(box(x0 - G.back, y, Math.min(s * R, s * (R - a)), x0 + 0.02, y + h, Math.max(s * R, s * (R - a))));
  });
  toned(all, TONE.keystone, keystone);
  const shafts = new Mesh();
  toned(all, TONE.capital, (m) => { for (const s of [-1, 1]) ionicColumn(m, shafts, s * G.col.v); });
  toned(all, TONE.shaft, (m) => { m.add(shafts); });
  const beds = new Mesh();
  toned(all, (y) => (y > 26.88 ? TONE.blockHead : TONE.block), (m) => { for (const s of [-1, 1]) entBlock(m, beds, s * G.col.v); });
  toned(all, TONE.blockBed, (m) => { m.add(beds); });
  toned(all, TONE.band, (m) => {
    // the wall's two bands, from the pilaster's impost to the window's
    for (const s of [-1, 1]) {
      const [a, b] = s > 0 ? [2.0, 3.5] : [-3.5, -2.0];
      ledge(m, 0, a, b, 24.1, scaled(CORNICE, 0.11, 0.33));
      ledge(m, 0, ...((s > 0 ? [2.7, 3.5] : [-3.5, -2.7]) as [number, number]), 25.2, scaled(CORNICE, 0.09, 0.25));
    }
  });
  // (the wall beside the columns over its band, up to the pediment: paler than the walls, as the pilasters' heads are)
  for (const s of [-1, 1] as const) toned(all, (y) => { const t = Math.max(0, Math.min(1, (y - 24.6) / 0.9)), [a, b] = TONE.upper[s]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }, (m) => { m.add(face2(s > 0 ? 2.7 : -3.52, s > 0 ? 3.52 : -2.7, 24.4, 26.4, 0.012, 2, 5)); });
  // the cornice between the blocks, the pediment over all
  toned(all, TONE.cornice, (m) => ledge(m, 0, -2.3, 2.3, 26.5, [[0, 0], [0.04, 0], [0.04, 0.09], [0.07, 0.14], [0.09, 0.26], [0.13, 0.36], [0.2, 0.42], [0.2, 0.72], [0.23, 0.74], [0.26, 0.82], [0.03, 0.86], [0, 0.86]]));
  const P = G.ped, t0 = 42.6;
  toned(all, TONE.tympanum, (m) => { m.add(proud([...arc(0, P.cy, P.r0 + 0.06, t0 + 2, 178 - t0, 22)], 0, 0, 0.1)); });
  const bow = arc(0, P.cy, P.r0, t0, 180 - t0, 30);
  toned(all, TONE.soffit, (m) => moulding(m, FRONT(0), bow, [[0.09, -0.14], [0.13, -0.14], [0.15, -0.1], [0.2, -0.07], [0.26, -0.02], [0.36, 0], [0.83, 0]], [0, P.cy]));
  toned(all, TONE.rake, (m) => moulding(m, FRONT(0), bow, [[0.83, 0], [0.85, 0.02], [0.86, 0.19], [0.93, 0.2], [0.95, 0.23], [1.0, 0.28], [1.1, 0.34], [1.17, 0.37], [P.out, 0.4], [P.out, P.r1 - P.r0], [0, P.r1 - P.r0]], [0, P.cy]));
  toned(all, TONE.cherub, cherubRelief);
  balcony(all, bal);
  // under it: the wall forward, its bands at the balcony's level, the heads, the relief's frame
  toned(all, TONE.wall, (m) => {
    cells(m, -low.half, low.half, low.foot, 17.1, low.out);
    for (const s of [-1, 1]) {
      const [a, b] = s > 0 ? [2.3, low.half] : [-low.half, -2.3];
      m.add(box(x0, low.foot, Math.min(s * low.half, s * (low.half - 0.4)), x0 + low.out, 17.8, Math.max(s * low.half, s * (low.half - 0.4)), ['x-', 'x+', 'y-']));
      cells(m, a, b, 17.1, low.top, low.out + 0.02);
      cells(m, a, b, 17.1, 17.4, low.out + 0.05);
      m.add(block(a, b, 17.395, 17.4, low.out + 0.05));
      ledge(m, 0, a, b + (s > 0 ? 0.08 : 0), low.top, scaled(CORNICE, 0.13, 0.19), low.out);
    }
  });
  const heads = new Mesh();
  toned(all, TONE.herm, (m) => { for (const s of [-1, 1]) herm(m, heads, s); });
  toned(all, TONE.head, (m) => { m.add(heads); });
  toned(all, TONE.frame, reliefFrame);
  toned(all, TONE.base, reliefBase);
}
