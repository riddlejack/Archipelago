// Adapted from slop-newyork (https://github.com/mrdoob/slop-newyork), MIT License, Copyright (c) 2026 Mr.doob
// What goes on heads and feet and over shoulders: hats and wound cloth, scarves that cover the head, shoes and bare feet, bags.
import * as THREE from 'three/webgpu';
import { ARM_SPREAD, HEAD_Z, Part, Set, along, bell, clamp, grid, legSkin, lerp, lobe, noise, one, pw, round, scalp, smooth, type Frame } from './person-form';
import { trunk } from './person-figure';
import { lies, NOMINAL } from './person-cloth';
import { ARM_OUT, BONE, FORE, HIP_X, UPPER, shoulder } from './person-rig';

const { sin, cos, abs, max, min, PI, hypot, floor, sqrt, acos, sign } = Math;
const V = THREE.Vector3;

// ------------------------------------------------------------------------------------------------ hats

interface Hat {
  /** heights of the edge in front, at the sides and behind; of the crown; how far it stands off the head */
  edge: [number, number, number]; crown: number; off: number;
  /** how it goes from the crown to the edge: as shares of the edge's width and of the height */
  form?: [number, number][];
  /** the brim: how far it reaches ahead, sideways, behind; and how much lower its rim is there */
  brim?: [number, number, number]; droop?: [number, number, number];
  /** turned up at the edge as a band this thick and this high */
  band?: [number, number];
  /** tipped back, radians; worn above the head and not down on it */
  tip?: number; perch?: boolean; pinch?: number;
}
const DOME: [number, number][] = [[0, 1], [0.24, 0.985], [0.46, 0.94], [0.65, 0.86], [0.80, 0.74], [0.90, 0.58], [0.965, 0.40], [0.99, 0.24], [1, 0.12], [1, 0]];
const DRUM: [number, number][] = [[0, 0.98], [0.4, 1], [0.78, 0.995], [0.90, 0.96], [0.94, 0.86], [0.955, 0.68], [0.97, 0.50], [0.98, 0.33], [0.99, 0.16], [1, 0]];
const CONE: [number, number][] = [[0, 1], [0.05, 0.975], [0.16, 0.86], [0.30, 0.71], [0.44, 0.565], [0.58, 0.42], [0.71, 0.29], [0.83, 0.17], [0.93, 0.07], [1, 0]];
const PUFF: [number, number][] = [[0, 0.90], [0.30, 0.95], [0.60, 1.0], [0.86, 0.97], [1.02, 0.84], [1.10, 0.66], [1.12, 0.47], [1.09, 0.28], [1.04, 0.12], [1, 0]];
export const HATS: Record<string, Hat> = {
  none: { edge: [0, 0, 0], crown: 0, off: 0 },
  beanie: { edge: [1.678, 1.640, 1.612], crown: 1.776, off: 0.012, band: [0.007, 0.040] },
  cap: { edge: [1.692, 1.672, 1.655], crown: 1.776, off: 0.012, brim: [0.078, 0, 0], droop: [0.016, 0.03, 0] },
  sunhat: { edge: [1.690, 1.678, 1.664], crown: 1.776, off: 0.014, form: [[0, 1], [0.4, 1], [0.74, 0.985], [0.88, 0.93], [0.93, 0.80], [0.95, 0.64], [0.965, 0.48], [0.98, 0.32], [0.99, 0.16], [1, 0]], brim: [0.070, 0.066, 0.066], droop: [0.022, 0.026, 0.030] },
  straw: { edge: [1.694, 1.690, 1.676], crown: 1.800, off: 0.014, form: DRUM, brim: [0.105, 0.105, 0.105], droop: [0.010, 0.002, 0.008] },
  conical: { edge: [1.668, 1.668, 1.668], crown: 1.835, off: 0.118, form: CONE, perch: true },
  cowboy: { edge: [1.694, 1.690, 1.676], crown: 1.812, off: 0.013, form: DRUM, brim: [0.088, 0.092, 0.080], droop: [0.022, -0.036, 0.012], pinch: 0.022 },
  fedora: { edge: [1.692, 1.688, 1.674], crown: 1.800, off: 0.013, form: DRUM, brim: [0.056, 0.054, 0.052], droop: [0.008, -0.004, -0.010], pinch: 0.014 },
  bowler: { edge: [1.712, 1.712, 1.706], crown: 1.832, off: 0.004, form: [[0, 1], [0.34, 0.99], [0.62, 0.95], [0.80, 0.87], [0.90, 0.75], [0.95, 0.60], [0.97, 0.45], [0.985, 0.30], [0.995, 0.15], [1, 0]], brim: [0.034, 0.036, 0.034], droop: [0.002, -0.012, 0.002], perch: true },
  fez: { edge: [1.708, 1.704, 1.694], crown: 1.832, off: 0.007, form: DRUM.map(([r, h], i) => [r * lerp(0.80, 1, clamp((i - 3) / 6)), h] as [number, number]) },
  kufi: { edge: [1.700, 1.690, 1.674], crown: 1.782, off: 0.008, form: DRUM }, skullcap: { edge: [1.706, 1.695, 1.676], crown: 1.771, off: 0.008 },
  kippah: { edge: [1.731, 1.731, 1.731], crown: 1.763, off: 0.008, tip: 0.50 }, pakol: { edge: [1.690, 1.682, 1.668], crown: 1.764, off: 0.010, form: DRUM.map(([r, h]) => [r * 1.03, h] as [number, number]), band: [0.013, 0.034] },
  fur: { edge: [1.674, 1.644, 1.626], crown: 1.796, off: 0.018, form: DRUM, band: [0.024, 0.075] }, chullo: { edge: [1.680, 1.578, 1.628], crown: 1.800, off: 0.011 },
  helmet: { edge: [1.690, 1.604, 1.598], crown: 1.782, off: 0.024 }, bike: { edge: [1.698, 1.678, 1.664], crown: 1.790, off: 0.026 }, hard: { edge: [1.698, 1.692, 1.680], crown: 1.796, off: 0.022, brim: [0.040, 0.010, 0.012], droop: [0.010, 0.004, 0.004] },
  toque: { edge: [1.692, 1.688, 1.676], crown: 1.900, off: 0.010, form: [[0, 0.98], [0.5, 1], [0.9, 0.99], [1.08, 0.93], [1.10, 0.80], [1.05, 0.62], [1, 0.42], [1, 0.28], [1, 0.14], [1, 0]] },
  dastar: { edge: [1.704, 1.640, 1.628], crown: 1.822, off: 0.024, form: [[0, 0.95], [0.30, 1], [0.56, 0.975], [0.78, 0.90], [0.93, 0.78], [1.02, 0.62], [1.06, 0.45], [1.05, 0.28], [1.03, 0.12], [1, 0]], pinch: -0.022 },
  turban: { edge: [1.682, 1.660, 1.636], crown: 1.792, off: 0.024, form: PUFF }, big: { edge: [1.680, 1.654, 1.632], crown: 1.812, off: 0.040, form: PUFF },
  wrap: { edge: [1.700, 1.664, 1.606], crown: 1.798, off: 0.015, tip: 0.05 }, gele: { edge: [1.700, 1.668, 1.612], crown: 1.880, off: 0.016, form: [[0, 0.70], [0.55, 0.84], [1.05, 0.98], [1.42, 1], [1.50, 0.88], [1.42, 0.70], [1.28, 0.50], [1.14, 0.30], [1.05, 0.14], [1, 0]] },
  // cloth over the head, some with something on top of it
  keffiyeh: { edge: [1.722, 1.720, 1.708], crown: 0, off: 0.028 }, hijab: { edge: [0, 0, 0], crown: 0, off: 0 }, shayla: { edge: [0, 0, 0], crown: 0, off: 0 }, headscarf: { edge: [0, 0, 0], crown: 0, off: 0 }, niqab: { edge: [0, 0, 0], crown: 0, off: 0 }, dupatta: { edge: [0, 0, 0], crown: 0, off: 0 },
  hood: { edge: [0, 0, 0], crown: 0, off: 0 }, pointed: { edge: [0, 0, 0], crown: 0, off: 0 }, habit: { edge: [0, 0, 0], crown: 0, off: 0 }, tagelmust: { edge: [1.684, 1.660, 1.638], crown: 1.800, off: 0.030, form: PUFF },
};
export const HAT_NAMES = Object.keys(HATS);
const hats = Object.values(HATS), _h = new V(), _i = new V(), _j = new V(), _k = new V();
const ringed = (v: [number, number, number], a: number): number => { const c = cos(a); return c > 0 ? lerp(v[1], v[0], c * c) : lerp(v[1], v[2], c * c); };

const HC = 30, HR = 16;
grid(Part.HAT, Set.HAT, HC, HR, (m, _w, c, r, _s, o) => {
  const H = hats[m], name = HAT_NAMES[m], a = round(c, HC), S = sin(a), C = cos(a);
  if (!H.edge[0]) return false;
  o.n = null; o.s = one(BONE.HEAD); o.ao = 1; o.u = a * 0.09; o.crease = 0.15;
  const low = ringed(H.edge, a);
  scalp(a, H.perch ? 1.70 : low, _h);
  const L = hypot(_h.x, _h.z - HEAD_Z), nx = _h.x / L, nz = (_h.z - HEAD_Z) / L;
  if (!H.crown) {
    // two cords one upon the other
    const w = (r / HR) * PI * 2 + 0.6, two = 1 + 0.22 * cos(2 * w), R = L + 0.016 - 0.012 * cos(w) * two * 0.9, y = low + 0.002 + 0.0165 * sin(w);
    o.p.set(nx * R, y, HEAD_Z + nz * R); o.v = r / HR; o.u = a * 0.095;
    return true;
  }
  const form = H.form ?? DOME, f = form[min(r, 9)], edge = L + H.off;
  let R = edge * f[0], y = low + (H.crown - low) * f[1];
  if (!H.perch) { scalp(a, min(y, 1.746), _i); R = max(R, (hypot(_i.x, _i.z - HEAD_Z) + H.off * 0.75) * smooth(1.79, 1.748, y) * smooth(0.1, 0.5, f[0])); }
  if (H.band) R += H.band[0] * smooth(low + H.band[1] + 0.006, low + H.band[1] - 0.002, y);
  // at its very edge it lies on the brow
  if (!H.brim && !H.perch) R = lerp(min(R, L + 0.004), R, smooth(0, H.band ? 0.012 : 0.022, y - low));
  if (H.pinch) {
    // dented along the top; or a turban's peak over the brow
    if (H.pinch > 0) { y -= H.pinch * bell(f[0] * S, 0, 0.26) * smooth(0.8, 0.5, f[0]) * (0.6 + 0.4 * C); if (C > 0) R *= 1 - 0.13 * smooth(0.35, 0.9, f[1]) * lobe(abs(a), 0.75, 0.4); }
    else { y += 0.016 * bell(a, 0, 0.35) * smooth(0.9, 0.2, f[1]) * smooth(0, 0.1, f[1]); R *= 1 + 0.05 * abs(S) * smooth(0, 0.3, f[1]) + 0.05 * max(0, -C) * bell(f[1], 0.6, 0.4); }
  }
  if (name === 'turban' || name === 'big' || name === 'tagelmust') R += 0.004 * sin(a * 2 + f[1] * 16) + 0.003 * sin(a * 3 - f[1] * 22);
  if (name === 'gele') { const k = smooth(0.12, 0.7, f[1]); R *= 1 + k * (0.18 * abs(S) - 0.10) + k * 0.05 * cos(a * 7 + 1.2); y += k * (0.030 * S + 0.018 * cos(a * 5 + 0.6)) - 0.02 * k * (1 - f[0]); }
  if (name === 'wrap') { R += 0.004 * sin(a * 2 + f[1] * 9) + 0.022 * bell(abs(a), PI, 0.5) * bell(f[1], 0.75, 0.35); y += 0.018 * smooth(0, -1, C) * smooth(0.5, 1, f[1]); }
  if (name === 'toque') R += 0.005 * cos(a * 15) * smooth(0.30, 0.6, f[1]);
  if (name === 'bike') { o.crease = 0; R *= 1 + 0.07 * C * C; }
  o.p.set(nx * R, y, HEAD_Z + nz * R - (name === 'beanie' ? 0.012 * smooth(1.70, 1.775, y) : 0));
  o.v = y;
  if (r > 9) {
    const t = (r - 9) / (HR - 9), B = H.brim;
    if (!B) { const k = smooth(0, 1, t); o.p.x *= 1 - 0.12 * k; o.p.z = HEAD_Z + (o.p.z - HEAD_Z) * (1 - 0.12 * k); o.p.y += 0.012 * k; o.ao = 0.4; }
    else {
      const capped = name === 'cap' || name === 'hard', reach = capped ? lerp(B[1], B[0], smooth(0.34, 0.80, C)) : ringed(B, a), dr = capped ? H.droop![0] + 1.1 * o.p.x * o.p.x * smooth(0.2, 0.6, C) : ringed(H.droop!, a), k = r <= 13 ? [0.3, 0.62, 0.9, 1][r - 10] : [0.98, 0.5, 0][r - 14], un = r > 13;
      const wob = name === 'sunhat' ? 0.006 * sin(a * 3 + 1) * k : 0;
      o.p.x += S * reach * k * (capped ? 0.62 : 1); o.p.z += C * reach * k; o.p.y -= dr * k ** 1.6 + wob + (un ? 0.004 : 0); o.ao = un ? 0.45 : 1; o.v = low - 0.02 - k * 0.1;
      if (r === HR) { o.p.x *= 0.93; o.p.z = HEAD_Z + (o.p.z - HEAD_Z) * 0.93; o.p.y += 0.014; }
    }
  }
  if (name === 'conical' && r > 9) { const k = [0.99, 0.80, 0.60, 0.42, 0.42, 0.42, 0.42][r - 10]; o.p.set(nx * edge * k, low + 0.002 + (H.crown - low) * (1 - k) * 0.96, HEAD_Z + nz * edge * k); o.ao = 0.35; }
  if (H.tip) { const q = H.tip, cy = 1.655, dy = o.p.y - cy, dz = o.p.z - HEAD_Z; o.p.y = cy + dy * cos(q) + dz * sin(q); o.p.z = HEAD_Z + dz * cos(q) - dy * sin(q); }
  return true;
}, { cols: [0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30], rows: [0, 2, 4, 6, 9, 13, 16] }, { cols: [0, 7, 15, 23, 30], rows: [0, 3, 9, 13] });

// ------------------------------------------------------------------------------------------------ cloth over the head

interface Veil {
  /** the hole for the face: brow and chin as height and depth, the cheeks as half width, height and depth */
  brow: [number, number]; chin: [number, number]; cheek: [number, number, number];
  off: number; /** room for hair behind; how far off the neck in front, at the sides and behind */ bun: number; neck: [number, number, number];
  /** where it ends, by angle */
  hem: [front: number, side: number, back: number]; fold: number; point?: number; flat?: boolean; /** hangs open in front, from the temples to the chest */ drop?: boolean;
}
const veil = (brow: [number, number], chin: [number, number], cheek: [number, number, number], off: number, bun: number, neck: [number, number, number], hem: [number, number, number], fold: number, more: Partial<Veil> = {}): Veil => ({ brow, chin, cheek, off, bun, neck, hem, fold, ...more });
const VEILS: Record<string, Veil> = {
  hijab: veil([1.700, 0.084], [1.516, 0.060], [0.0725, 1.610, 0.034], 0.013, 0.024, [0.030, 0.020, 0.026], [1.285, 1.425, 1.300], 0.9),
  shayla: veil([1.707, 0.080], [1.478, 0.052], [0.080, 1.610, 0.028], 0.017, 0.026, [0.026, 0.026, 0.034], [1.255, 1.415, 1.230], 1.3),
  headscarf: veil([1.712, 0.078], [1.514, 0.060], [0.0775, 1.612, 0.026], 0.013, 0.018, [0.022, 0.016, 0.024], [1.375, 1.440, 1.330], 0.7),
  niqab: veil([1.655, 0.094], [1.622, 0.104], [0.0560, 1.640, 0.070], 0.013, 0.024, [0.062, 0.030, 0.026], [1.200, 1.400, 1.220], 0.9, { flat: true }),
  dupatta: veil([1.735, 0.052], [1.420, 0.100], [0.092, 1.610, 0.014], 0.022, 0.030, [0.040, 0.050, 0.044], [1.230, 1.330, 1.020], 1.4, { drop: true }),
  keffiyeh: veil([1.716, 0.088], [1.360, 0.120], [0.096, 1.600, 0.034], 0.018, 0.016, [0.048, 0.066, 0.056], [1.210, 1.340, 1.110], 1.6, { drop: true }),
  hood: veil([1.722, 0.100], [1.516, 0.080], [0.092, 1.620, 0.052], 0.030, 0.020, [0.036, 0.034, 0.036], [1.460, 1.476, 1.450], 0.3), pointed: veil([1.730, 0.098], [1.480, 0.070], [0.096, 1.610, 0.046], 0.032, 0.020, [0.036, 0.040, 0.046], [1.430, 1.460, 1.400], 0.4, { point: 0.13 }),
  habit: veil([1.704, 0.082], [1.512, 0.058], [0.0735, 1.610, 0.036], 0.016, 0.026, [0.030, 0.034, 0.044], [1.340, 1.390, 1.090], 1.0), tagelmust: veil([1.668, 0.092], [1.606, 0.108], [0.0600, 1.636, 0.066], 0.016, 0.010, [0.056, 0.040, 0.040], [1.360, 1.430, 1.380], 1.2, { flat: true }),
};
const HC0 = new V(0, 1.628, HEAD_Z), VC = 28, VR = 17;
grid(Part.VEIL, Set.HAT, VC, VR, (m, heavy, c, r, _s, o) => {
  const E = VEILS[HAT_NAMES[m]];
  if (!E) return false;
  // one that hangs open in front has nothing there: its columns begin at the opening's two edges
  const i = abs(c - VC / 2), way = E.drop ? max(i - 1, 0) / (VC / 2 - 1) : 0, a = E.drop ? (c < VC / 2 ? -1 : 1) * lerp(0.50, PI, way) : round(c, VC), S = sin(a), C = cos(a), rr = min(max(r, 1), 15);
  o.n = null; o.crease = 0.45;
  // the edge round the face: the chin is ahead, the brow lies behind it on the way over the crown
  const t = (1 - C) / 2;
  let ey = C > 0 ? lerp(E.cheek[1], E.chin[0], C ** 1.4) : lerp(E.cheek[1], E.brow[0], (-C) ** 0.9), ez = lerp(E.cheek[2], C > 0 ? E.chin[1] : E.brow[1], C * C), ex = E.cheek[0] * pw(S, 0.85);
  if (E.drop) { const w = [[0, 0.085, E.hem[0] + 0.004, 0.135], [0.12, 0.098, 1.37, 0.115], [0.24, 0.100, 1.468, 0.070], [0.36, 0.094, 1.545, 0.045], [0.52, 0.0915, 1.620, 0.030], [0.68, 0.082, 1.680, 0.050], [0.84, 0.050, E.brow[0] - 0.002, E.brow[1] - 0.012], [1, 0, E.brow[0], E.brow[1]]], e = along(w.map((q) => [-q[0], q[1], q[2], q[3]]), -way); ex = sign(S || 1) * e[1]; ey = e[2]; ez = e[3]; }
  _h.set(ex, ey, ez).sub(HC0);
  // under the jaw, or the nape
  const low = E.drop && ey < 1.515, Ny = low ? ey - 0.004 : lerp(1.520, 1.535, t), off = ringed(E.neck, a);
  scalp(a, max(Ny, 1.50), _i, 0.9); _i.y = Ny; const RN = hypot(_i.x, _i.z - HEAD_Z), q = (RN + off) / RN; _i.x *= q; _i.z = HEAD_Z + (_i.z - HEAD_Z) * q; _i.sub(HC0);
  if (rr <= 8) {
    const u = (rr - 1) / 7, lE = _h.length(), lN = _i.length(), dE = _h.clone().divideScalar(lE), dN = _i.clone().divideScalar(lN), over = smooth(0, -0.62, C);
    // on its way it passes over the crown, never round the front
    const dM = dE.clone().add(dN).normalize().lerp(_j.set(S * 0.66, 0.70, -0.66), over).normalize(), first = u < 0.5, A = first ? dE : dM, B = first ? dM : dN, k = first ? u * 2 : u * 2 - 1, w = acos(clamp(A.dot(B), -1, 1)), arc = acos(clamp(dE.dot(dM), -1, 1)) + acos(clamp(dM.dot(dN), -1, 1));
    if (w < 0.01) _j.copy(A).lerp(B, k); else _j.copy(A).multiplyScalar(sin((1 - k) * w) / sin(w)).addScaledVector(B, sin(k * w) / sin(w));
    _j.normalize();
    const ear = 0.014 * bell(_j.y, -0.12, 0.35) * smooth(0.75, 0.98, abs(_j.x)), rx = 0.0785 + E.off + ear, ry = _j.y > 0 ? 0.122 + E.off : 0.120, rz = _j.z > 0 ? 0.100 + E.off * 0.5 : 0.095 + E.off + E.bun * bell(_j.y, -0.15, 0.55);
    let R = 1 / sqrt((_j.x / rx) ** 2 + (_j.y / ry) ** 2 + (_j.z / rz) ** 2);
    if (E.point) { const p = max(0, _j.z * -0.80 + _j.y * 0.60); R += E.point * p ** 14; }
    R = lerp(lerp(lE, R, smooth(0, 0.34, u)), lN, smooth(0.72, 1, u));
    // clear of the head that is under it
    for (let q = 0; q < 3; q++) { const y = HC0.y + _j.y * R, h = hypot(_j.x, _j.z); if (y > 1.747 || y < 1.53 || h < 0.05) break; scalp(Math.atan2(_j.x, _j.z), y, _k); R = min(max(R, (hypot(_k.x, _k.z - HEAD_Z) + E.off * lerp(0.55, 1, smooth(0, 0.2, u))) / h), 0.165); }
    if (E.flat && C > 0) { o.p.copy(_h).lerp(_i, u).add(HC0); o.p.z += 0.004 * sin(PI * u); if (C < 0.6) { _j.multiplyScalar(R).add(HC0); o.p.lerp(_j, 1 - C / 0.6); } }
    else if (low) o.p.copy(_h).lerp(_i, u).add(HC0);
    else o.p.copy(_j).multiplyScalar(R).add(HC0);
    if (r === 0) { o.p.x *= 0.94; o.p.z -= 0.006; o.p.y += 0.004 * C; }
    o.ao = r === 0 ? 0.35 : 1 - 0.25 * smooth(1.60, 1.52, o.p.y);
    o.u = a * 0.095; o.v = u * arc * 0.115;
  } else {
    const u = (rr - 8) / 7, hem = ringed(E.hem, a), y = lerp(Ny, hem, u);
    lies(NOMINAL.f, heavy, a, y, o.p);
    const Rb = hypot(o.p.x, o.p.z), rn = hypot(_i.x, _i.z), fold = E.fold * 0.0075 * smooth(0, 0.5, u) * noise((a / PI) * 7, y * 5 + a, 14, 21), hang = E.hem[2] < 1.2 ? 0.026 : 0.016;
    // off the neck, over the shoulders, then down chest and back
    const R = max(Rb + min(hang, 0.007) + min(fold, 0), lerp(rn, Rb + hang, smooth(1.505, 1.445, y)) + fold);
    o.p.x *= R / Rb; o.p.z = o.p.z * (R / Rb) + lerp(HEAD_Z, 0, u) * (Rb < rn ? 1 : 0);
    o.p.y += hang * smooth(1.38, 1.47, y) * u;
    if (r > 15) { const e = r === 16 ? 0.95 : 0.80; o.p.x *= e; o.p.z *= e; o.p.y += r === 16 ? 0 : 0.02; }
    o.ao = (r > 15 ? 0.4 : 1) * (1 - 0.30 * bell(u, 0.12, 0.2)) * (1 - 0.25 * clamp(-fold * 150)); o.u = a * lerp(0.095, 0.17, u); o.v = 0.25 + (Ny - y);
  }
  if (E.drop && i < 1) o.u = 999;
  o.s = { a: BONE.HEAD, b: BONE.CHEST, c: BONE.HEAD, wb: smooth(1.575, 1.465, o.p.y), wc: 0 };
  return true;
}, { cols: [0, 3, 6, 9, 12, 14, 16, 19, 22, 25, 28], rows: [1, 3, 5, 7, 9, 11, 13, 15] }, { cols: [0, 7, 14, 21, 28], rows: [1, 4, 8, 15] });

// ------------------------------------------------------------------------------------------------ shoes and feet

interface Shoe { slim: number; long: number; /** cut low, down to the sole's edge ahead of the heel */ low?: boolean; /** how high round the ankle, how wide there */ shaft?: number; room?: number; toe?: number; lift?: number; foot?: boolean }
export const SHOE_KINDS: Record<string, Shoe> = {
  sneaker: { slim: 1.04, long: 1, shaft: 0.098, lift: 0.005 }, leather: { slim: 0.93, long: 1.05, shaft: 0.092 }, boot: { slim: 1.05, long: 1.02, shaft: 0.200, room: 0.0435 }, flat: { slim: 0.92, long: 1, low: true },
  bare: { slim: 1, long: 1, foot: true }, sandal: { slim: 1, long: 1, foot: true, lift: 0.002 }, flipflop: { slim: 1, long: 1, foot: true, lift: 0.002 }, slipper: { slim: 0.96, long: 1.06, low: true, toe: 0.016 },
  hiker: { slim: 1.08, long: 1.03, shaft: 0.165, room: 0.0465, lift: 0.006 }, snow: { slim: 1.16, long: 1.04, shaft: 0.270, room: 0.0600, lift: 0.010 }, ski: { slim: 1.14, long: 1.05, shaft: 0.270, room: 0.0600, lift: 0.014 }, rubber: { slim: 1.08, long: 1.02, shaft: 0.350, room: 0.0600, lift: 0.004 }, tall: { slim: 0.94, long: 1.02, shaft: 0.400, room: 0.0540 },
};
export const SHOES = Object.keys(SHOE_KINDS);
const shoes = Object.values(SHOE_KINDS);
// z from the ankle, half width, top, sole
const LAST = [[-0.082, 0.018, 0.002, -0.070], [-0.074, 0.030, 0.012, -0.0795], [-0.050, 0.0385, 0.020, -0.08], [-0.015, 0.0390, 0.022, -0.08], [0.015, 0.0385, 0.018, -0.08], [0.045, 0.0410, 0.004, -0.08], [0.075, 0.0455, -0.013, -0.08], [0.105, 0.0490, -0.027, -0.08], [0.135, 0.0495, -0.036, -0.08], [0.160, 0.0465, -0.041, -0.079], [0.180, 0.0390, -0.045, -0.077], [0.194, 0.0265, -0.051, -0.073], [0.201, 0.012, -0.058, -0.068]];
const FOOT = [[-0.066, 0.012, -0.050, -0.066], [-0.060, 0.023, -0.038, -0.0765], [-0.044, 0.0300, -0.004, -0.08], [-0.018, 0.0320, 0.036, -0.08], [0.012, 0.0335, 0.034, -0.08], [0.042, 0.0370, 0.012, -0.079], [0.070, 0.0425, -0.010, -0.0785], [0.098, 0.0470, -0.029, -0.08], [0.124, 0.0480, -0.044, -0.08], [0.148, 0.0455, -0.054, -0.0795], [0.166, 0.0410, -0.058, -0.079], [0.180, 0.0330, -0.061, -0.077], [0.187, 0.018, -0.066, -0.073]];
grid(Part.SHOE, Set.SHOE, 14, 14, (m, _w, c, r, side, o) => {
  const K = shoes[m % shoes.length], w = m >= shoes.length, k = w ? 0.90 : 1, i = clamp(r - 1, 0, 12), b = (K.foot ? FOOT : LAST)[i], a = (c / 14) * PI * 2, S = sin(a), C = cos(a), end = r === 0 || r === 14 ? 0.05 : 1, t = i / 12;
  const lift = K.lift ?? 0, top = K.low ? min(b[2], lerp(-0.018, -0.052, smooth(0.0, 0.5, t))) : b[2] + lift, mid = lerp(b[3], top, 0.36), toe = K.toe ? K.toe * smooth(0.12, 0.2, b[0]) : 0;
  // straight sides on a flat sole, a rounded top
  let lat = pw(C, 0.62) * b[1] * k * K.slim * (S < 0 ? 1.03 : 1 - 0.12 * S * S) * (K.toe ? 1 - 0.35 * smooth(0.13, 0.2, b[0]) : 1), y = S >= 0 ? mid + (top - mid) * S ** 0.85 : mid - (mid - b[3]) * (-S) ** 0.38;
  // the big toe side of a bare foot is the longer and the higher
  let z = b[0] * k * (b[0] > 0.1 ? K.long : 1) + (r === 0 ? -0.004 : r === 14 ? 0.003 : 0);
  if (K.foot) { const big = end < 1 ? 0.5 : smooth(0.03, -0.03, lat); z -= 0.026 * (1 - big) * smooth(0.10, 0.18, b[0]); y += (S > 0 ? 0.005 : 0) * big * bell(b[0], 0.165, 0.02);
    // near by there is a modelled foot (person-body.ts), and this is inside it; what shows below is the sole of a sandal
    if (S >= (lift ? 0.2 : -0.2)) { lat *= lift ? 0.72 : 0.80; y -= 0.007; z -= 0.004; } else if (lift) { lat *= 1.12; y = S > -0.2 ? -0.069 : min(y, -0.069); } else { lat *= 0.86; y += 0.005; } }
  const inward = 0.007 * smooth(0.05, 0.2, b[0]);
  o.p.set(HIP_X + lat * end - inward, 0.08 + lerp(mid, y, end) + toe, z);
  o.n = null; o.ao = lerp(0.55, 1, smooth(0.0, 0.03, o.p.y)) * (S > 0 && !K.foot ? lerp(0.75, 1, smooth(0.03, 0.09, b[0])) : 1); o.u = o.p.x - HIP_X + inward; o.v = o.p.y; o.crease = 0;
  const F = side > 0 ? BONE.FOOT_L : BONE.FOOT_R;
  o.s = { a: F, b: F + 1, c: F, wb: smooth(0.075, 0.155, b[0]), wc: 0 };
  return true;
}, { cols: [0, 3, 7, 11, 14], rows: [1, 4, 8, 13] }, { cols: [0, 7, 14], rows: [2, 13] }, { mirror: true });
grid(Part.SHOE, Set.SHOE, 12, 5, (m, _w, c, r, side, o) => {
  const K = shoes[m % shoes.length], k = m >= shoes.length ? 0.92 : 1;
  if (!K.shaft) return false;
  const a = (c / 12) * PI * 2, high = K.shaft, t = [0, 0.35, 0.72, 1, 1, 0.86][r], y = lerp(0.072, high, t), tall = high > 0.15, calf = high > 0.3 ? 0.010 * smooth(0.2, 0.36, y) : 0, R = ((K.room ?? 0.0385) * (tall ? lerp(0.96, 1.10, t) : 1) + calf) * k * (r === 4 ? 0.90 : r === 5 ? 0.86 : 1) - (tall && K.slim < 1.1 ? 0.0025 * sin(t * 7) : 0);
  o.p.set(HIP_X + sin(a) * R * 0.94, y + (tall ? 0.004 : 0.011) * -cos(a), -0.004 - calf * 0.6 + cos(a) * R * 1.12);
  o.n = null; o.ao = r > 3 ? 0.35 : 0.9; o.u = sin(a) * R; o.v = o.p.y; o.crease = tall ? 0.4 : 0;
  o.s = legSkin(max(y - 0.03, 0.05), side);
  if (y < 0.12) o.s = one(side > 0 ? BONE.FOOT_L : BONE.FOOT_R);
  return true;
}, { cols: [0, 3, 6, 9, 12], rows: [0, 3] }, undefined, { mirror: true });

// ------------------------------------------------------------------------------------------------ hands and bags

/** From the hand's own directions (down the fingers, toward the thumb, out of the back) to the modelled pose. */
function handPoint(woman: boolean, d: number, f: number, s: number, o: THREE.Vector3): void {
  const [sx, sy, sz] = shoulder(woman), k = woman ? 0.90 : 1, n = cos(ARM_OUT), t = sin(ARM_OUT), D = UPPER + FORE + d * k;
  o.set(sx + t * D + n * s * k, sy - n * D + t * s * k, sz + f * k);
}

export const PROPS = ['none', 'backpack', 'tote', 'handbag', 'shopping', 'crossbody', 'hikepack', 'umbrella'] as const;
/** an umbrella's stick, from below the left fist to the middle of its top; it goes with the chest, as the arm that holds it does */
const STICK = [[0.118, 1.215, 0.178], [0.118, 1.985, 0.060]];
grid(Part.BAG, Set.PROP, 16, 10, (m, heavy, c, r, _s, o) => {
  if (!m) return false;
  const a = (c / 16) * PI * 2, w = (r / 10) * PI, S = sin(a), C = cos(a), kind = PROPS[m];
  o.n = null;
  if (kind === 'umbrella') {
    // eight panels, drawn in between the ribs; the inside is the same again from below
    const under = r > 5, q = under ? (10 - r) / 5 : r / 5, rib = 1 - 0.055 * (c % 2) * q, R = 0.49 * sin(q * 1.22) / sin(1.22) * rib, y = 0.235 * (cos(q * 1.22) - 1) / (1 - cos(1.22)) + 0.012 * (c % 2) * q * q;
    const x = S * R, z = C * R;
    o.p.set(STICK[1][0] - 0.02 + x, STICK[1][1] + y - z * 0.12 - (under ? 0.006 : 0), STICK[1][2] + z);
    o.u = (c / 16) * 8; o.v = q; o.ao = under ? 0.45 : 1; o.crease = 0; o.s = one(BONE.CHEST);
    return true;
  }
  // width, height, depth, squareness, and where its middle is
  const [W, H, D, e, x, y, z] = kind === 'backpack' ? [0.145, 0.215, 0.072, 0.55, 0, 1.255, -0.205 - heavy * 0.02] : kind === 'hikepack' ? [0.155, 0.300, 0.100, 0.60, 0, 1.270, -0.235 - heavy * 0.02] : kind === 'tote' ? [0.055, 0.155, 0.165, 0.5, 0.232 + heavy * 0.05, 0.985, -0.085]
    : kind === 'crossbody' ? [0.045, 0.085, 0.115, 0.5, -0.232 - heavy * 0.05, 0.955, 0.035] : kind === 'handbag' ? [0.062, 0.105, 0.140, 0.45, 0, 0, 0] : [0.060, 0.170, 0.155, 0.28, 0, 0, 0];
  const paper = kind === 'shopping', v = paper ? [0.93, 0.93, 1, 0.96, 0.5, 0, -0.5, -0.95, -0.995, -1, -1][r] : pw(cos(w), 0.45), h = paper ? [0, 0.96, 0.985, 1, 1.01, 1.02, 1.01, 1, 0.97, 0.8, 0][r] : pw(sin(w), 0.35), top = kind === 'handbag' || kind === 'tote' ? 1 - 0.45 * smooth(-0.3, 1, v) : paper ? 1 - 0.12 * v : 1 - 0.12 * v;
  const sag = 1 + (paper ? 0 : 0.06) * noise(a * 1.5 + 9, v * 2, 9, 4) - 0.15 * (v > 0 ? v * v : 0) * (/pack/.test(kind) ? 1 : 0);
  o.p.set(pw(S, e) * W * h * (/pack/.test(kind) ? 1 : top) * sag, v * H, pw(C, e) * D * h * (/pack/.test(kind) ? top : 1) * sag);
  o.ao = 0.85 + 0.15 * v; o.u = a * 0.1; o.v = v * H; o.crease = paper ? 0.08 : 0.4;
  if (kind === 'handbag' || kind === 'shopping') {
    // hangs from the right hand
    const q = o.p.x, rr = o.p.y, zz = o.p.z;
    handPoint(m > 0, 0.09, 0.004, -0.030, _h);
    o.p.set(-(_h.x + heavy * ARM_SPREAD) + q, _h.y - (kind === 'handbag' ? 0.215 : 0.29) + rr, _h.z + zz);
    o.s = one(BONE.HAND_R);
  } else {
    o.p.x += x; o.p.y += y; o.p.z += z;
    o.s = /pack/.test(kind) ? one(BONE.CHEST) : { a: BONE.PELVIS, b: BONE.CHEST, c: BONE.PELVIS, wb: 0.5, wc: 0 };
  }
  return true;
}, { cols: [0, 4, 8, 12, 16], rows: [0, 3, 7, 10] });

type P3 = [number, number, number];
const strapLine = (kind: string, side: number, heavy: number): P3[] | null => {
  const g = (a: number, y: number, out: number, f: Frame = 'm'): P3 => {
    const R = trunk(f, heavy, a, y) + out;
    return [sin(a) * R, y, cos(a) * R];
  };
  // up the back, over the shoulder a hand's breadth from the neck, down the chest
  const over = (x: number, y: number, out: number, front: boolean): P3 => { let a = 0; for (let k = 1; k < 40; k++) { a = (k * PI) / 80; if (sin(a) * trunk('m', heavy, front ? a : PI - a, y) >= x) break; } return g(front ? a : PI - a, y, out); };
  const top = (x: number, out: number): P3 => { let y = 1.53; while (y > 1.42 && trunk('m', heavy, 1.5, y) < x) y -= 0.002; return [x, y + out, -0.028]; }, on = (p: P3, k: number): P3 => [p[0] * k, p[1], p[2]];
  if (/pack/.test(kind)) return [on(over(0.080, 1.40, 0.022, false), side), on(over(0.092, 1.455, 0.018, false), side), on(top(0.098, 0.018), side), on(over(0.102, 1.445, 0.018, true), side), on(over(0.108, 1.40, 0.018, true), side), ...[1.34, 1.27].map((y, i): P3 => g(side * (0.72 + i * 0.12), y, 0.018)), g(side * 1.25, 1.19, 0.020), g(side * 1.7, 1.13, 0.020), g(side * 2.2, 1.09, 0.022), [side * 0.11, 1.075, -0.150]];
  if (kind === 'tote') return side > 0 ? [[0.235 + heavy * 0.05, 1.10, 0.015], [0.222, 1.22, 0.045], over(0.160, 1.37, 0.026, true), over(0.142, 1.42, 0.018, true), top(0.138, 0.018), over(0.142, 1.42, 0.018, false), over(0.165, 1.36, 0.024, false), [0.222, 1.22, -0.115], [0.228, 1.15, -0.130], [0.232, 1.12, -0.13], [0.235 + heavy * 0.05, 1.10, -0.13]] : null;
  if (kind === 'crossbody') return side > 0 ? [[-0.200 - heavy * 0.05, 1.03, 0.06], g(-0.95, 1.09, 0.018), g(-0.52, 1.17, 0.018), g(-0.08, 1.27, 0.018), g(0.38, 1.36, 0.018), over(0.090, 1.425, 0.016, true), top(0.094, 0.017), over(0.085, 1.44, 0.018, false), g(PI - 0.12, 1.33, 0.018), g(PI + 0.55, 1.17, 0.020), [-0.205 - heavy * 0.05, 1.03, 0.0]] : null;
  return null;
};
grid(Part.STRAP, Set.PROP, 4, 20, (m, heavy, c, r, side, o) => {
  const kind = PROPS[m];
  o.ao = 1; o.u = c / 4; o.v = r / 20; o.crease = 0; o.n = null;
  if (kind === 'umbrella') {
    if (side < 0) return false;
    const [A, B] = STICK, t = r / 20, w = (c / 4) * PI * 2, thick = t < 0.12 ? 0.013 : 0.005;
    o.p.set(lerp(A[0], B[0], t) + sin(w) * thick, lerp(A[1], B[1], t), lerp(A[2], B[2], t) + cos(w) * thick);
    o.s = one(BONE.CHEST);
    return true;
  }
  if (kind === 'handbag' || kind === 'shopping') {
    // a handle: a loop from the bag's top through the fist
    if (side < 0 && kind === 'handbag') return false;
    const t = (r / 20) * PI, a = (c / 4) * PI * 2 + 0.78, up = kind === 'handbag' ? 0.115 : 0.13, wz = 0.062;
    handPoint(true, 0.09, 0.004, -0.030, _h);
    const z = cos(t) * wz, y = -up + up * sin(t) ** 0.6, R = 0.0055;
    o.p.set(-(_h.x + heavy * ARM_SPREAD) + sin(a) * R + (kind === 'shopping' ? side * 0.028 * (1 - sin(t)) : 0), _h.y + y + cos(a) * R * sin(t), _h.z + z + cos(a) * R * cos(t));
    o.p.x *= side; // the grid's mirroring is undone: both handles hang from one hand
    o.s = one(BONE.HAND_R);
    return true;
  }
  const L = m ? strapLine(kind, side, heavy) : null;
  if (!L) return false;
  const u = (r / 20) * (L.length - 1), at = (x: number): P3 => { const i = min(floor(x), L.length - 2), k = x - i, A = L[max(i - 1, 0)], B = L[i], C = L[i + 1], D = L[min(i + 2, L.length - 1)]; return [0, 1, 2].map((q) => 0.5 * (2 * B[q] + (C[q] - A[q]) * k + (2 * A[q] - 5 * B[q] + 4 * C[q] - D[q]) * k * k + (3 * B[q] - A[q] - 3 * C[q] + D[q]) * k ** 3)) as P3; };
  const p = at(u), q = at(min(u + 0.2, L.length - 1.001)), b = at(max(u - 0.2, 0)), dir = new THREE.Vector3(q[0] - b[0], q[1] - b[1], q[2] - b[2]).normalize();
  // it lies flat on the body
  const A = Math.atan2(p[0], p[2]), Y = min(p[1], 1.50), R = (a: number, y: number) => trunk('m', heavy, a, y), dA = (R(A + 0.15, Y) - R(A - 0.15, Y)) / 0.3 / R(A, Y), dY = clamp((R(A, Y + 0.02) - R(A, Y - 0.02)) / 0.04, -4, 0.6);
  const nrm = new THREE.Vector3(sin(A) - cos(A) * dA, -dY, cos(A) + sin(A) * dA); nrm.addScaledVector(dir, -nrm.dot(dir)).normalize();
  const across = new THREE.Vector3().crossVectors(dir, nrm);
  const wide = /pack/.test(kind) ? 0.021 : kind === 'tote' ? 0.017 : 0.011, W = [-1, 1, 1, -1, -1][c] * wide, T = [1, 1, -1, -1, 1][c] * 0.005;
  o.p.set(p[0], p[1], p[2]).addScaledVector(across, W).addScaledVector(nrm, T);
  o.p.x *= side; // the line is already on its own side
  o.s = p[1] > 1.15 ? one(BONE.CHEST) : { a: BONE.PELVIS, b: BONE.CHEST, c: BONE.PELVIS, wb: 0.6, wc: 0 };
  return true;
}, undefined, undefined, { mirror: true });
