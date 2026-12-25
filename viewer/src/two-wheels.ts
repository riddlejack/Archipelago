// Scooters as they are built: panels pressed or moulded over a frame, a seat that sits on them, lamps with a rim, a plate on its bracket.
// Every model has its seat, bars and floor where people.ts puts whoever rides one.
import * as THREE from 'three/webgpu';
import { type Kit, type V3 } from './props';

/** A corner that stays one: said twice, the curve through the points comes to a stop there. */
const twice = (p: V3): V3[] => [p, p];
const curve = (p: V3[], s: number): V3[] => {
  if (s < 2) return p.filter((q, i) => !i || q !== p[i - 1]);
  const out: V3[] = [], n = p.length;
  for (let i = 0; i < n - 1; i++) {
    const [a, b, c, d] = [p[Math.max(0, i - 1)], p[i], p[i + 1], p[Math.min(n - 1, i + 2)]];
    if (b === c) continue;
    for (let j = 0; j < s; j++) {
      const t = j / s, u = t * t, v = u * t;
      out.push([0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * v)) as V3);
    }
  }
  out.push(p[n - 1]);
  return out;
};

/** A skin through closed outlines, one behind another, with both ends shut. Faces that meet at less than `crease` are one surface to the light. */
export const skin = (k: Kit, rings: V3[][], crease = 0.75): Kit => {
  const n = rings[0].length, p: V3[] = rings.flat(), tri: number[] = [];
  for (let i = 1; i < rings.length; i++) for (let j = 0; j < n; j++) { const a = (i - 1) * n + j, b = (i - 1) * n + ((j + 1) % n); tri.push(a, b, a + n, b, b + n, a + n); }
  for (const [at, flip] of [[0, true], [(rings.length - 1) * n, false]] as [number, boolean][]) {
    const m = [0, 1, 2].map((q) => { let s = 0; for (let j = 0; j < n; j++) s += p[at + j][q]; return s / n; }) as V3, c = p.length;
    p.push(m);
    for (let j = 0; j < n; j++) { const a = at + j, b = at + ((j + 1) % n); if (flip) tri.push(b, a, c); else tri.push(a, b, c); }
  }
  let much = 0; // what it holds says which way its faces look
  const v = p.map((q) => new THREE.Vector3(...q)), e = new THREE.Vector3(), f = new THREE.Vector3(), face: THREE.Vector3[] = [], use: number[] = [];
  for (let i = 0; i < tri.length; i += 3) {
    const [a, b, c] = [v[tri[i]], v[tri[i + 1]], v[tri[i + 2]]], q = new THREE.Vector3().crossVectors(e.subVectors(b, a), f.subVectors(c, a));
    if (q.lengthSq() < 1e-14) continue;
    much += a.dot(new THREE.Vector3().crossVectors(b, c)); face.push(q); use.push(tri[i], tri[i + 1], tri[i + 2]);
  }
  const by = new Map<string, number[]>(), key = (q: V3): string => q.map((w) => Math.round(w * 5000)).join(), at = new Map<string, number>();
  use.forEach((q, i) => { const l = by.get(key(p[q])); if (l) l.push(i / 3 | 0); else by.set(key(p[q]), [i / 3 | 0]); });
  const unit = face.map((q) => q.clone().normalize()), pos: number[] = [], nor: number[] = [], ix: number[] = [], sign = much < 0 ? -1 : 1, least = Math.cos(crease);
  use.forEach((q, i) => {
    const own = unit[i / 3 | 0], s = new THREE.Vector3();
    for (const g of by.get(key(p[q]))!) if (unit[g].dot(own) > least) s.add(face[g]);
    s.normalize().multiplyScalar(sign);
    const name = `${key(p[q])}|${Math.round(s.x * 40)},${Math.round(s.y * 40)},${Math.round(s.z * 40)}`;
    let o = at.get(name);
    if (o === undefined) { o = pos.length / 3; at.set(name, o); pos.push(...p[q]); nor.push(s.x, s.y, s.z); }
    ix.push(o);
  });
  if (sign < 0) for (let i = 0; i < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(ix);
  return k.shape(g);
};

/** Half outlines, from the middle round one side to the middle again, become a body of both sides. `s`, `m`: how finely round it and along it. `at` moves all of it. */
export const hull = (k: Kit, half: V3[][], s = 1, m = 1, at: V3 = [0, 0, 0], crease = 0.75): Kit => {
  const round = half.map((r) => curve(r, s)), n = Math.min(...round.map((r) => r.length)), rows: V3[][] = Array.from({ length: n }, (_, j) => curve(round.map((r) => r[j]), m));
  return skin(k, rows[0].map((_, i) => {
    const one = rows.map((r) => r[i]);
    return [...one, ...one.slice(1, -1).reverse().map(([x, y, z]): V3 => [-x, y, z])].map(([x, y, z]): V3 => [x + at[0], y + at[1], z + at[2]]);
  }), crease);
};
/** The same thing on both sides, given on the one toward +x as closed outlines. */
const pair = (k: Kit, rings: V3[][], crease = 0.75): void => { skin(k, rings, crease); skin(k, rings.map((r) => r.map(([x, y, z]): V3 => [-x, y, z])), crease); };

/** Across a body at z: its top and how broad that is, its broadest, its foot. */
const across = (z: number, yt: number, wt: number, ym: number, wm: number, yb: number, wb: number): V3[] => [[0, yt, z], [wt * 0.7, yt - 0.002, z], ...twice([wt, yt - 0.012, z]), [wm, ym, z], ...twice([wb, yb, z]), [0, yb, z]];
/** Across a sheet that stands up, at height y: where its middle is, how broad, how far its edges turn back, how thick. */
const sheet = (y: number, z: number, w: number, back: number, t = 0.03): V3[] => [[0, y, z], [w * 0.55, y, z - back * 0.22], [w * 0.9, y, z - back * 0.8], ...twice([w, y, z - back]), ...twice([w * 0.97, y, z - back - 0.012]), [w * 0.8, y, z - back * 0.75 - t], [0, y, z - t]];
/** A mudguard round a wheel, from one angle to another: 0 is straight ahead, a quarter turn is straight up. */
const guard = (k: Kit, y: number, z: number, r: number, w: number, a0: number, a1: number, deep: number, n: number, s: number): Kit => hull(k, Array.from({ length: n + 1 }, (_, i) => {
  const a = a0 + ((a1 - a0) * i) / n, c = Math.cos(a), q = Math.sin(a), at = (x: number, d: number): V3 => [x, y + q * d, z + c * d], t = 1 - 0.35 * (Math.abs((2 * i) / n - 1) ** 3);
  return [at(0, r + 0.02), at(w * 0.6 * t, r + 0.014), at(w * 0.93 * t, r - 0.004), ...twice(at(w * t, r - deep)), ...twice(at(w * t - 0.006, r - deep)), at(w * 0.88 * t, r - 0.008), at(0, r + 0.008)];
}), s, 1);

const DARK = 0x1a1b1d;
/** Strokes of the letters on a plate, on a grid of three by five. */
const LETTERS: Record<string, [number, number, number, number][]> = {
  '1': [[1, 0, 1, 4]], '2': [[0, 4, 2, 4], [2, 2, 2, 4], [0, 2, 2, 2], [0, 0, 0, 2], [0, 0, 2, 0]], '4': [[0, 2, 0, 4], [0, 2, 2, 2], [2, 0, 2, 4]], '7': [[0, 4, 2, 4], [2, 0, 2, 4]], '9': [[0, 4, 2, 4], [0, 2, 0, 4], [0, 2, 2, 2], [2, 0, 2, 4]],
  '5': [[0, 4, 2, 4], [0, 2, 0, 4], [0, 2, 2, 2], [2, 0, 2, 2], [0, 0, 2, 0]], H: [[0, 0, 0, 4], [2, 0, 2, 4], [0, 2, 2, 2]], T: [[0, 4, 2, 4], [1, 0, 1, 4]], L: [[0, 0, 0, 4], [0, 0, 2, 0]], C: [[0, 0, 0, 4], [0, 0, 2, 0], [0, 4, 2, 4]],
};

const plate = (k: Kit, y: number, z: number, tilt: number, rows: string[]): void => {
  const c = Math.cos(tilt), s = Math.sin(tilt), on = (v: number, out: number): [number, number] => [y + v * c + out * s, z + v * s - out * c];
  k.paint(DARK, 0.6).box(0.186, 0.126, 0.006, 0, y, z, tilt).paint(0xe6e6e0, 0.45);
  { const [Y, Z] = on(0, 0.004); k.box(0.176, 0.116, 0.004, 0, Y, Z, tilt); }
  k.paint(0x17181a, 0.6);
  rows.forEach((row, i) => [...row].forEach((ch, j) => {
    const w = 0.0085, x0 = -(j - (row.length - 1) / 2) * 0.034, y0 = (rows.length > 1 ? 0.026 - i * 0.052 : 0) - 0.019; // (read from behind, so its left lies to the other side)
    for (const [a, b, d, e] of LETTERS[ch] ?? []) {
      const u = -((a + d) / 2 - 1) * w, v = ((b + e) / 2) * 0.0095, [Y, Z] = on(y0 + v, 0.0066);
      k.box(Math.abs(d - a) * w + 0.005, Math.abs(e - b) * 0.0095 + 0.005, 0.0016, x0 + u, Y, Z, tilt);
    }
  }));
};

/** A wheel with its tyre, rim, spokes and brake. */
const wheel = (k: Kit, y: number, z: number, r: number, fat: number, near: boolean, how: 'cast' | 'steel' | 'wire'): void => {
  const n = near ? 28 : 11;
  k.turns(y, z, 1 / r).paint(0x141516, 0.88).ring(r - fat, fat, 0, y, z, n, Math.PI * 2, Math.PI / 2, near ? 9 : 4);
  if (near) k.paint(0x0a0b0c, 0.95).ring(r - 0.0015, 0.0035, 0, y, z, n, Math.PI * 2, Math.PI / 2, 3);
  const rim = r - fat * 1.85;
  k.paint(how === 'cast' ? 0x2b2d30 : 0xb4b7b8, 0.32, 0.8).stub(0.042, 0.042, 0.1, 0, y, z, 'x', near ? 14 : 5);
  if (near) k.ring(rim, 0.013, 0, y, z, n, Math.PI * 2, Math.PI / 2, 5);
  if (how === 'steel') k.stub(rim, rim, 0.018, 0, y, z, 'x', near ? 22 : 10);
  else for (let i = 0, c = how === 'cast' ? 5 : near ? 12 : 4; i < c; i++) {
    const a = (i / c) * Math.PI * (how === 'cast' ? 2 : 1);
    if (how === 'cast') k.bar([[0, y + Math.cos(a) * 0.03, z + Math.sin(a) * 0.03], [0, y + Math.cos(a + 0.12) * rim, z + Math.sin(a + 0.12) * rim]], 0.019, 0.012, near ? 6 : 3);
    else k.box(0.004, rim * 2, 0.004, 0, y, z, a);
  }
  if (near) k.paint(0x8f9395, 0.25, 0.9).ring(0.078, 0.012, 0.052, y, z, 20, Math.PI * 2, Math.PI / 2, 3).stub(0.012, 0.012, 0.17, 0, y, z, 'x', 6);
  k.turns();
};

export type Model = 'scooter' | 'classic' | 'cub' | 'motorcycle';
export interface How { near: boolean; tint: number; lamp: number; /** left standing: on its stand, bars turned to the lock */ stood: boolean }

/** What is alike on all of them: bars with grips and levers, mirrors, the dial. */
const bars = (k: Kit, y: number, z: number, near: boolean): void => {
  k.paint(0x141516, 0.72).bar([[-0.35, y, z - 0.11], [-0.19, y + 0.012, z], [0.19, y + 0.012, z], [0.35, y, z - 0.11]], 0.0125, 0.0125, near ? 8 : 3);
  if (!near) return;
  for (const x of [-1, 1]) {
    k.paint(0x101112, 0.9).bar([[x * 0.232, y + 0.01, z - 0.029], [x * 0.345, y, z - 0.107]], 0.0185, 0.0175, 10).paint(0x9ea2a4, 0.3, 0.9).stub(0.019, 0.019, 0.012, x * 0.352, y - 0.001, z - 0.111, 'x', 10);
    k.paint(DARK, 0.6).box(0.05, 0.04, 0.05, x * 0.2, y + 0.012, z - 0.006, 0, x * 0.6).paint(0x8c9092, 0.3, 0.85).bar([[x * 0.2, y + 0.008, z + 0.035], [x * 0.27, y + 0.002, z + 0.012], [x * 0.345, y - 0.004, z - 0.062]], 0.0065, 0.0045, 6);
    k.paint(DARK, 0.5).bar([[x * 0.2, y + 0.03, z], [x * 0.225, y + 0.1, z - 0.01], [x * 0.262, y + 0.148, z - 0.02]], 0.0052, 0.0052, 6).ball(0.062, 0.041, 0.017, x * 0.285, y + 0.168, z - 0.022, 14).paint(0xa9b7c0, 0.06, 0.92).ball(0.054, 0.034, 0.004, x * 0.285, y + 0.168, z - 0.037, 14);
  }
};
const lampAt = (k: Kit, lamp: number, r: number, y: number, z: number, near: boolean): void => {
  k.paint(0xb8bcbe, 0.2, 0.95).plate(r + 0.012, near ? 20 : 8, 0.03, 0, y, z - 0.012);
  k.paint(0xe3e8ea, 0.07, 0.15, lamp).ball(r, r, 0.022, 0, y, z + 0.004, near ? 18 : 6);
};
const shocks = (k: Kit, near: boolean, foot: V3, head: V3): void => {
  k.paint(0x2a2c2e, 0.5, 0.5).bar([foot, head], 0.011, 0.011, near ? 8 : 3);
  if (near) for (let i = 2; i < 11; i++) { const t = i / 12.5, p = foot.map((v, j) => v + (head[j] - v) * t) as V3; k.paint(0x6c7073, 0.4, 0.6).stub(0.027, 0.027, 0.011, p[0], p[1], p[2], 'y', 8); }
};
const engine = (k: Kit, near: boolean, back: number, y: number): void => {
  const s = near ? 2 : 1, half = (z: number, h: number, w: number): V3[] => [[0, y + h, z], ...twice([w * 0.8, y + h, z]), [w, y + h * 0.5, z], [w, y - h * 0.5, z], ...twice([w * 0.8, y - h, z]), [0, y - h, z]];
  k.paint(0x34373a, 0.55, 0.45); hull(k, [half(-0.12, 0.05, 0.05), half(-0.2, 0.082, 0.072), half(-0.36, 0.075, 0.07), half(back + 0.06, 0.05, 0.05), half(back - 0.05, 0.035, 0.04)], s, s, [-0.085, 0, 0]);
  if (near) for (const z of [-0.23, back + 0.05]) k.paint(0x505458, 0.4, 0.6).stub(z < -0.4 ? 0.052 : 0.062, z < -0.4 ? 0.044 : 0.054, 0.012, -0.161, y, z, 'x', 18);
  // its silencer, with a guard over what gets hot
  k.paint(0x26282a, 0.45, 0.5); hull(k, [half(-0.44, 0.022, 0.022), half(-0.52, 0.05, 0.043), half(back - 0.22, 0.054, 0.046), half(back - 0.3, 0.03, 0.028)], s, 1, [0.142, -0.01, 0]);
  if (near) k.paint(0x9a9ea1, 0.28, 0.9).bar([[0.05, y + 0.02, -0.14], [0.1, y - 0.07, -0.2], [0.135, y - 0.05, -0.36], [0.142, y - 0.01, -0.46]], 0.015, 0.017, 8).stub(0.018, 0.018, 0.02, 0.142, y - 0.01, back - 0.305, 'z', 10).box(0.008, 0.05, 0.2, 0.191, y, back - 0.03);
};
const stand = (k: Kit, near: boolean): void => { k.paint(0x3a3d40, 0.5, 0.6); for (const x of near ? [-1, 1] : [1]) k.bar([[x * 0.05, 0.24, -0.2], [x * 0.105, 0.02, -0.27], [x * 0.125, 0.012, -0.31]], 0.0095, 0.0095, near ? 7 : 3); };

/** The tail lamp in its housing, with an indicator to either side. */
const tail = (k: Kit, lamp: number, y: number, z: number, w: number, near: boolean, winks = true): void => {
  const at = (q: number, h: number, u: number): V3[] => [[0, y + h, q], [u * 0.8, y + h * 0.9, q], [u, y, q], [u * 0.7, y - h, q], [0, y - h, q]];
  k.paint(0x9c1712, 0.16, 0, lamp); hull(k, [at(z + 0.05, 0.034, w), at(z + 0.005, 0.03, w * 0.9), at(z - 0.008, 0.018, w * 0.6)], near ? 2 : 1, 1);
  if (near && winks) for (const x of [-1, 1]) k.paint(0xc8741c, 0.2).ball(0.026, 0.017, 0.03, x * (w + 0.02), y - 0.002, z + 0.05, 10);
};

/** A scooter of today: a sharp nose with its lamp in it, a stepped seat, wheels cast in one piece. */
const modern = (k: Kit, { near, tint, lamp }: How): void => {
  const s = near ? 3 : 1, m = near ? 2 : 1, coat = (): Kit => k.paint(0xffffff, 0.2, 0.05, tint);
  wheel(k, 0.25, -0.62, 0.25, 0.05, near, 'cast'); wheel(k, 0.25, 0.64, 0.25, 0.048, near, 'cast');
  engine(k, near, -0.62, 0.275);
  k.paint(DARK, 0.75); guard(k, 0.25, -0.62, 0.268, 0.078, 0.75, 2.75, 0.03, near ? 10 : 4, near ? 2 : 1);
  k.paint(DARK, 0.7); hull(k, [across(0.05, 0.6, 0.085, 0.48, 0.11, 0.3, 0.1), across(-0.1, 0.7, 0.11, 0.48, 0.13, 0.32, 0.12), across(-0.32, 0.72, 0.12, 0.54, 0.145, 0.42, 0.12), across(-0.6, 0.735, 0.1, 0.63, 0.12, 0.545, 0.1), across(-0.9, 0.75, 0.05, 0.7, 0.06, 0.64, 0.05)], near ? 2 : 1, 1);
  // the side panels, which sweep up to the tail with an edge along them; the dark stuff under them shows in the gap
  coat(); pair(k, ([[0.0, 0.64, 0.56, 0.44, 0.118, 0.148, 0.128], [-0.14, 0.715, 0.6, 0.43, 0.146, 0.18, 0.158], [-0.34, 0.735, 0.632, 0.465, 0.156, 0.19, 0.163], [-0.54, 0.75, 0.662, 0.545, 0.147, 0.176, 0.15], [-0.74, 0.77, 0.705, 0.62, 0.122, 0.142, 0.115], [-0.93, 0.785, 0.745, 0.69, 0.07, 0.085, 0.06]] as number[][])
    .map(([z, a, b, c, u, v, w]) => curve([[u - 0.035, a, z], ...twice([u, a - 0.006, z]), ...twice([v, b, z]), ...twice([w, c, z]), [w - 0.035, c, z]], near ? 2 : 1)).reduce<V3[][]>((o, r, i, all) => { if (i && near) o.push(r.map((p, j) => p.map((q, e) => (q + all[i - 1][j][e]) / 2 + (e ? 0 : 0.0035)) as V3)); o.push(r); return o; }, []), 0.42);
  // floor and what runs along under it
  k.paint(0x202224, 0.82); hull(k, [across(0.36, 0.335, 0.15, 0.31, 0.165, 0.27, 0.13), across(0.18, 0.325, 0.165, 0.3, 0.18, 0.255, 0.14), across(-0.02, 0.325, 0.15, 0.3, 0.165, 0.255, 0.13)], 1, 1);
  if (near) for (const x of [-0.11, -0.055, 0, 0.055, 0.11]) k.paint(0x101112, 0.95).box(0.014, 0.006, 0.26, x, 0.331, 0.15);
  coat(); if (near) pair(k, [[0.35, 0.168], [0.16, 0.184], [-0.03, 0.17]].map(([z, x]): V3[] => [[x - 0.01, 0.322, z], [x, 0.314, z], [x - 0.012, 0.262, z], [x - 0.025, 0.262, z]]));
  // the nose: a dark back, and over it the painted front in two wings with the lamp between
  k.paint(0x232527, 0.72); hull(k, [sheet(0.32, 0.365, 0.15, 0.05, 0.06), sheet(0.48, 0.385, 0.185, 0.085, 0.07), sheet(0.68, 0.365, 0.195, 0.1, 0.07), sheet(0.84, 0.32, 0.165, 0.08, 0.06), sheet(0.93, 0.29, 0.1, 0.04, 0.05)], near ? 2 : 1, m);
  const nose = [[0.35, 0.392, 0.13, 0.05], [0.46, 0.418, 0.182, 0.09], [0.565, 0.462, 0.21, 0.135], [0.64, 0.532, 0.216, 0.205], [0.74, 0.525, 0.214, 0.215], [0.85, 0.45, 0.184, 0.17], [0.925, 0.385, 0.12, 0.105], [0.955, 0.345, 0.07, 0.06]];
  coat(); hull(k, nose.map(([y, z, w, b]) => sheet(y, z, w, b)), s, m);
  // what lies upon it follows it: `t` from its fourth row to its fifth, `u` from the middle to the side, `out` clear of it
  const on = (t: number, u: number, out: number, side = 1): V3 => { // (from across the street the nose has flat faces, and what lies on it has to clear them)
    if (!near) out += 0.014;
    const q = nose[3].map((_, i) => { const [a, b, c, d] = [nose[2][i], nose[3][i], nose[4][i], nose[5][i]]; return near ? 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t) : b + (c - b) * t; });
    const line = curve(sheet(q[0], q[1], q[2], q[3]).slice(0, 4), s), v = u * (line.length - 1), i = Math.min(line.length - 2, Math.floor(v)), [a, b] = [line[i], line[i + 1]], f = v - i, l = Math.hypot(b[2] - a[2], b[0] - a[0]);
    return [side * (a[0] + (b[0] - a[0]) * f + (out * (a[2] - b[2])) / l), q[0], a[2] + (b[2] - a[2]) * f + (out * (b[0] - a[0])) / l];
  };
  k.paint(0x101214, 0.15, 0.2); hull(k, [[0, 0.5], [0.25, 0.68], [0.5, 0.8], [0.75, 0.86], [1, 0.8]].map(([t, far]) => { const o = Array.from({ length: near ? 8 : 4 }, (_, i) => on(t, (far * i) / (near ? 7 : 3), 0.006)), e = o[o.length - 1]; o[0][0] = 0; return [...o, [e[0] - 0.012, e[1], e[2] - 0.012], [0, o[0][1], o[0][2] - 0.02]] as V3[]; }), 1, 1);
  if (near) for (const x of [-1, 1]) {
    k.paint(0xe3e8ea, 0.06, 0.15, lamp).bar([[0.42, 0.14], [0.46, 0.3], [0.56, 0.48], [0.7, 0.64], [0.8, 0.74]].map(([t, u]) => on(t, u, 0.006, x)), 0.015, 0.007, 8);
    k.paint(0xc8741c, 0.2).ball(0.03, 0.011, 0.024, x * 0.172, 0.795, 0.385, 10).paint(DARK, 0.6).bar([0, 0.2, 0.4, 0.6, 0.8, 1].map((u) => on(-0.25 + u * 0.1, 0.25 + u * 0.7, 0.0005, x)), 0.0028, 0.0028, 4);
  } else for (const x of [-1, 1]) k.paint(0xe3e8ea, 0.06, 0.15, lamp).bar([on(0.45, 0.2, 0.006, x), on(0.75, 0.7, 0.006, x)], 0.016, 0.009, 4);
  if (near) k.paint(0x33363a, 0.6).box(0.13, 0.08, 0.008, 0, 0.71, 0.29).paint(0x8d9194, 0.3, 0.8).stub(0.012, 0.012, 0.012, 0.09, 0.8, 0.268, 'z', 10).paint(DARK, 0.5).bar([[0, 0.83, 0.27], [0, 0.82, 0.235], [0, 0.835, 0.225]], 0.006, 0.005, 6);
  // fork and mudguard
  k.paint(0x2a2c2e, 0.45, 0.5); for (const x of [-0.068, 0.068]) k.bar([[x, 0.25, 0.64], [x, 0.5, 0.555], [x * 0.7, 0.66, 0.5]], 0.019, 0.022, near ? 9 : 3);
  coat(); guard(k, 0.25, 0.64, 0.272, 0.072, 0.35, 2.3, 0.045, near ? 12 : 4, s);
  // head
  coat(); hull(k, [[[0, 0.99, 0.46], [0.03, 0.985, 0.458], [0.04, 0.97, 0.455], [0, 0.955, 0.452]], [[0, 1.035, 0.41], [0.1, 1.025, 0.4], [0.13, 0.985, 0.39], [0, 0.94, 0.39]], [[0, 1.05, 0.33], [0.12, 1.035, 0.32], [0.15, 0.99, 0.315], [0, 0.93, 0.32]], [[0, 1.035, 0.25], [0.09, 1.02, 0.255], [0.11, 0.99, 0.26], [0, 0.94, 0.265]]], s, m);
  k.paint(0x0c1013, 0.12, 0.2).box(0.13, 0.004, 0.075, 0, 1.049, 0.29, -0.28);
  bars(k, 0.99, 0.31, near);
  // seat, one step in it, set down upon the panels
  const cushion = (z: number, top: number, foot: number, w: number): V3[] => [[0, top, z], [w * 0.62, top - 0.002, z], [w * 0.95, top - 0.022, z], ...twice([w, (top + foot) / 2, z]), ...twice([w * 0.97, foot, z]), [0, foot, z]];
  k.paint(0x161719, 0.62); hull(k, [cushion(0.025, 0.7, 0.655, 0.07), cushion(-0.03, 0.75, 0.69, 0.115), cushion(-0.16, 0.79, 0.715, 0.147), cushion(-0.36, 0.8, 0.725, 0.153), cushion(-0.45, 0.832, 0.73, 0.15), cushion(-0.62, 0.842, 0.745, 0.138), cushion(-0.77, 0.838, 0.76, 0.112), cushion(-0.84, 0.812, 0.77, 0.07)], s, m, [0, 0, 0], 0.9);
  if (near) { k.paint(0x0c0d0e, 0.8); for (const x of [-1, 1]) k.bar([[x * 0.146, 0.758, -0.16], [x * 0.153, 0.768, -0.36], [x * 0.146, 0.79, -0.62], [x * 0.1, 0.8, -0.78]], 0.0028, 0.0028, 4); }
  k.paint(0x3b3e41, 0.4, 0.6); if (near) for (const x of [-1, 1]) k.bar([[x * 0.125, 0.775, -0.6], [x * 0.152, 0.815, -0.72], [x * 0.125, 0.838, -0.9], [0, 0.842, -0.965]], 0.0125, 0.0125, 8);
  tail(k, lamp, 0.735, -0.945, 0.075, near);
  k.paint(DARK, 0.75).loft([[0.67, -0.88, 0.05, 0.02], [0.56, -0.97, 0.045, 0.012], [0.43, -1.02, 0.05, 0.007]], near ? 10 : 4);
  shocks(k, near, [-0.115, 0.29, -0.66], [-0.125, 0.6, -0.55]);
  if (near) plate(k, 0.53, -1.0, 0.3, ['27H', '4915']);
};

/** One in pressed steel, as they have looked for eighty years: round flanks over the wheel, a flat shield with a bright hem, the lamp up by the bars. */
const classic = (k: Kit, { near, tint, lamp }: How): void => {
  const s = near ? 3 : 1, m = near ? 2 : 1, coat = (): Kit => k.paint(0xffffff, 0.18, 0.05, tint), bright = (): Kit => k.paint(0xc3c6c8, 0.16, 0.95);
  wheel(k, 0.245, -0.6, 0.245, 0.049, near, 'steel'); wheel(k, 0.245, 0.64, 0.245, 0.047, near, 'steel');
  engine(k, near, -0.58, 0.27);
  // the frame's own tail, and a flank bulging out on each side of it
  coat(); hull(k, [across(0.03, 0.6, 0.09, 0.45, 0.115, 0.31, 0.12), across(-0.08, 0.7, 0.12, 0.5, 0.14, 0.33, 0.13), across(-0.3, 0.735, 0.14, 0.58, 0.15, 0.42, 0.13), across(-0.6, 0.73, 0.13, 0.61, 0.14, 0.5, 0.12), across(-0.85, 0.66, 0.1, 0.55, 0.11, 0.44, 0.1), across(-0.95, 0.56, 0.05, 0.5, 0.06, 0.43, 0.05)], s, m);
  const flank = (z: number, y: number, h: number, w: number): V3[] => Array.from({ length: near ? 16 : 7 }, (_, i) => { const a = (i / (near ? 16 : 7)) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a); return [0.108 + w * Math.max(0, c) ** 0.8 - 0.015 * Math.max(0, -c), y + h * Math.sign(q) * Math.abs(q) ** 0.85, z]; });
  pair(k, [flank(-0.1, 0.5, 0.05, 0.03), flank(-0.16, 0.5, 0.115, 0.085), flank(-0.28, 0.505, 0.15, 0.115), flank(-0.46, 0.51, 0.15, 0.118), flank(-0.64, 0.51, 0.125, 0.1), flank(-0.78, 0.51, 0.08, 0.06), flank(-0.84, 0.51, 0.035, 0.02)], 0.9);
  if (near) for (const x of [-1, 1]) bright().bar([[x * 0.214, 0.455, -0.2], [x * 0.231, 0.46, -0.46], [x * 0.198, 0.465, -0.7]], 0.0045, 0.0035, 6);
  coat(); hull(k, [across(0.37, 0.32, 0.17, 0.305, 0.19, 0.275, 0.16), across(0.17, 0.315, 0.18, 0.3, 0.2, 0.265, 0.17), across(-0.02, 0.32, 0.15, 0.3, 0.17, 0.265, 0.14)], near ? 2 : 1, 1);
  if (near) for (const x of [-0.13, -0.08, 0.08, 0.13]) k.paint(0x151617, 0.9).box(0.018, 0.009, 0.3, x, 0.321, 0.16);
  coat(); hull(k, [sheet(0.29, 0.37, 0.16, 0.02, 0.016), sheet(0.42, 0.41, 0.215, 0.05, 0.016), sheet(0.58, 0.41, 0.232, 0.075, 0.016), sheet(0.74, 0.385, 0.22, 0.075, 0.016), sheet(0.85, 0.355, 0.17, 0.055, 0.016), sheet(0.91, 0.335, 0.09, 0.02, 0.016)], s, m);
  if (near) for (const x of [-1, 1]) bright().bar(curve([[x * 0.16, 0.29, 0.345], [x * 0.215, 0.42, 0.355], [x * 0.232, 0.58, 0.33], [x * 0.22, 0.74, 0.305], [x * 0.17, 0.85, 0.295], [x * 0.09, 0.91, 0.31]], 3), 0.0068, 0.0068, 7);
  coat(); hull(k, [[[0, 0.88, 0.36], [0.03, 0.88, 0.352], [0.03, 0.88, 0.33], [0, 0.88, 0.32]], [[0, 0.68, 0.43], [0.038, 0.68, 0.418], [0.04, 0.68, 0.38], [0, 0.68, 0.36]], [[0, 0.46, 0.45], [0.045, 0.46, 0.435], [0.045, 0.46, 0.4], [0, 0.46, 0.38]]], near ? 2 : 1, 1); // the horn's casting down the middle
  if (near) { k.paint(0x2b2d30, 0.5); for (let i = 0; i < 4; i++) k.box(0.05 - i * 0.004, 0.005, 0.01, 0, 0.72 - i * 0.016, 0.421 + i * 0.004); }
  k.paint(0x8d9194, 0.3, 0.8).bar([[0.062, 0.245, 0.64], [0.062, 0.42, 0.6], [0.02, 0.56, 0.47]], 0.02, 0.026, near ? 9 : 3);
  coat(); guard(k, 0.245, 0.64, 0.275, 0.092, 0.25, 2.55, 0.105, near ? 12 : 4, s);
  coat(); hull(k, [[[0, 1.0, 0.47], [0.05, 0.995, 0.468], [0.075, 0.95, 0.462], [0.05, 0.905, 0.455], [0, 0.9, 0.452]], [[0, 1.05, 0.39], [0.08, 1.035, 0.385], [0.105, 0.965, 0.38], [0.07, 0.9, 0.375], [0, 0.885, 0.37]], [[0, 1.05, 0.31], [0.1, 1.03, 0.305], [0.13, 0.985, 0.3], [0.07, 0.92, 0.31], [0, 0.89, 0.32]], [[0, 1.02, 0.25], [0.06, 1.01, 0.25], [0.08, 0.98, 0.255], [0.05, 0.94, 0.265], [0, 0.92, 0.27]]], s, m);
  lampAt(k, lamp, 0.066, 0.95, 0.468, near);
  k.paint(0xd8dad6, 0.3).box(0.075, 0.004, 0.055, 0, 1.049, 0.3, -0.2);
  bars(k, 0.99, 0.31, near);
  const cushion = (z: number, top: number, foot: number, w: number): V3[] => [[0, top, z], [w * 0.6, top - 0.004, z], [w * 0.94, top - 0.026, z], ...twice([w, (top + foot) / 2 - 0.005, z]), ...twice([w * 0.98, foot, z]), [0, foot, z]];
  k.paint(0x241c18, 0.55); hull(k, [cushion(0.0, 0.73, 0.685, 0.06), cushion(-0.05, 0.772, 0.705, 0.11), cushion(-0.18, 0.796, 0.722, 0.146), cushion(-0.36, 0.8, 0.725, 0.152), cushion(-0.6, 0.806, 0.72, 0.145), cushion(-0.75, 0.8, 0.7, 0.12), cushion(-0.81, 0.77, 0.69, 0.08)], s, m, [0, 0, 0], 0.9);
  if (near) { bright(); for (const x of [-1, 1]) k.bar([[x * 0.146, 0.728, -0.18], [x * 0.153, 0.731, -0.36], [x * 0.146, 0.727, -0.6], [x * 0.12, 0.708, -0.75]], 0.0035, 0.0035, 5).bar([[x * 0.1, 0.68, -0.8], [x * 0.115, 0.8, -0.95], [x * 0.07, 0.81, -1.0], [0, 0.81, -1.005]], 0.0085, 0.0085, 7); for (const x of [-0.035, 0.035]) k.bar([[x, 0.81, -1.0], [x, 0.79, -0.84]], 0.006, 0.006, 6); }
  if (near) for (const x of [-1, 1]) k.paint(0xc8741c, 0.2).ball(0.026, 0.026, 0.022, x * 0.185, 0.82, 0.318, 12).ball(0.024, 0.024, 0.022, x * 0.125, 0.585, -0.86, 12);
  tail(k, lamp, 0.62, -0.91, 0.055, near, false);
  if (near) plate(k, 0.485, -0.965, 0.1, ['5C2', '917']);
};

/** The light motorcycle most of Asia rides: large thin wheels, a low back between seat and bars, a shield for the legs, the engine lying under it. */
const cub = (k: Kit, { near, tint, lamp }: How): void => {
  const s = near ? 3 : 1, m = near ? 2 : 1, coat = (): Kit => k.paint(0xffffff, 0.2, 0.05, tint);
  wheel(k, 0.29, -0.6, 0.29, 0.036, near, 'cast'); wheel(k, 0.29, 0.64, 0.29, 0.034, near, 'cast');
  k.paint(0x6e7275, 0.42, 0.7); hull(k, [across(0.14, 0.42, 0.05, 0.36, 0.06, 0.3, 0.05), across(0.03, 0.43, 0.075, 0.36, 0.09, 0.28, 0.075), across(-0.16, 0.42, 0.085, 0.34, 0.105, 0.25, 0.085), across(-0.26, 0.38, 0.05, 0.33, 0.07, 0.27, 0.05)], near ? 2 : 1, 1);
  if (near) { for (let i = 0; i < 5; i++) k.box(0.15, 0.12, 0.007, 0, 0.36, 0.15 + i * 0.019); k.paint(0x9a9ea1, 0.3, 0.85).stub(0.07, 0.07, 0.014, 0.108, 0.34, -0.07, 'x', 18).stub(0.055, 0.05, 0.02, -0.11, 0.34, -0.06, 'x', 16); }
  k.paint(0x2d3033, 0.5, 0.5).box(0.035, 0.075, 0.42, -0.085, 0.31, -0.39); // the chain in its case
  k.paint(0xb4b7b8, 0.22, 0.95).bar([[0.05, 0.33, 0.2], [0.09, 0.22, 0.14], [0.115, 0.2, -0.1], [0.125, 0.25, -0.34]], 0.014, 0.016, near ? 8 : 3).loft([[0.25, -0.34, 0.02, 0.02], [0.28, -0.42, 0.036, 0.036], [0.35, -0.86, 0.034, 0.034], [0.355, -0.9, 0.018, 0.018]], near ? 12 : 5);
  if (near) k.paint(DARK, 0.85).bar([[-0.24, 0.3, 0.12], [0.24, 0.3, 0.12]], 0.017, 0.017, 8).bar([[-0.2, 0.32, -0.3], [0.2, 0.32, -0.3]], 0.013, 0.013, 7);
  // its back: from the head down over the engine and up under the seat
  k.paint(DARK, 0.7); hull(k, [across(0.02, 0.56, 0.07, 0.5, 0.085, 0.42, 0.07), across(-0.12, 0.7, 0.09, 0.56, 0.105, 0.42, 0.09), across(-0.35, 0.72, 0.1, 0.62, 0.115, 0.5, 0.09), across(-0.62, 0.74, 0.09, 0.67, 0.1, 0.6, 0.085), across(-0.92, 0.77, 0.045, 0.73, 0.055, 0.68, 0.045)], 1, 1);
  coat(); hull(k, [across(0.33, 0.76, 0.05, 0.7, 0.062, 0.6, 0.05), across(0.2, 0.6, 0.052, 0.54, 0.066, 0.45, 0.055), across(0.06, 0.57, 0.062, 0.5, 0.08, 0.42, 0.07), across(-0.04, 0.6, 0.075, 0.51, 0.098, 0.43, 0.085)], s, m);
  coat(); pair(k, ([[-0.04, 0.6, 0.53, 0.44, 0.09, 0.113, 0.1], [-0.18, 0.705, 0.6, 0.47, 0.115, 0.138, 0.118], [-0.42, 0.725, 0.655, 0.565, 0.122, 0.14, 0.115], [-0.7, 0.755, 0.71, 0.65, 0.1, 0.113, 0.092], [-0.95, 0.79, 0.765, 0.73, 0.045, 0.052, 0.04]] as number[][])
    .map(([z, a, b, c, u, v, w]) => curve([[u - 0.03, a, z], ...twice([u, a - 0.005, z]), ...twice([v, b, z]), ...twice([w, c, z]), [w - 0.03, c, z]], near ? 2 : 1)), 0.42);
  // the leg shield in two wings
  for (const x of [-1, 1]) {
    const ring = (y: number, z: number, u: number, w: number, back: number): V3[] => [[u, y, z], [u + w * 0.6, y, z - back * 0.3], [u + w, y, z - back], [u + w * 0.97, y, z - back - 0.012], [u + w * 0.6, y, z - back * 0.3 - 0.014], [u, y, z - 0.014]].map(([a, b, c]): V3 => [a * x, b, c]);
    coat(); skin(k, [ring(0.3, 0.2, 0.09, 0.07, 0.03), ring(0.42, 0.29, 0.06, 0.13, 0.09), ring(0.56, 0.35, 0.05, 0.15, 0.12), ring(0.7, 0.38, 0.04, 0.145, 0.12), ring(0.82, 0.375, 0.025, 0.105, 0.07), ring(0.87, 0.36, 0.01, 0.06, 0.03)]);
    if (near) k.paint(0xc8741c, 0.2).ball(0.04, 0.018, 0.022, x * 0.13, 0.755, 0.335, 12);
  }
  coat(); hull(k, [sheet(0.6, 0.42, 0.05, 0.02, 0.05), sheet(0.72, 0.435, 0.075, 0.03, 0.06), sheet(0.85, 0.4, 0.07, 0.03, 0.06), sheet(0.91, 0.37, 0.04, 0.01, 0.04)], near ? 2 : 1, 1);
  k.paint(0x9a9ea1, 0.25, 0.85); for (const x of [-0.062, 0.062]) k.bar([[x, 0.29, 0.64], [x, 0.62, 0.49], [x, 0.8, 0.4]], 0.0165, 0.0165, near ? 9 : 3);
  coat(); guard(k, 0.29, 0.64, 0.31, 0.056, 0.45, 2.5, 0.035, near ? 12 : 4, near ? 2 : 1);
  k.paint(DARK, 0.7); guard(k, 0.29, -0.6, 0.315, 0.066, 1.0, 3.0, 0.03, near ? 10 : 4, near ? 2 : 1);
  coat(); hull(k, [[[0, 1.0, 0.49], [0.05, 0.99, 0.486], [0.07, 0.95, 0.48], [0.04, 0.91, 0.474], [0, 0.905, 0.47]], [[0, 1.045, 0.41], [0.1, 1.025, 0.4], [0.13, 0.975, 0.39], [0.07, 0.905, 0.385], [0, 0.89, 0.38]], [[0, 1.045, 0.33], [0.1, 1.03, 0.325], [0.125, 0.985, 0.32], [0.06, 0.92, 0.325], [0, 0.9, 0.33]], [[0, 1.02, 0.26], [0.06, 1.01, 0.265], [0.075, 0.98, 0.27], [0.04, 0.945, 0.28], [0, 0.93, 0.285]]], s, m);
  k.paint(0xe3e8ea, 0.07, 0.15, lamp).ball(0.06, 0.042, 0.022, 0, 0.955, 0.482, near ? 16 : 6);
  k.paint(0x0c1013, 0.12, 0.2).box(0.12, 0.004, 0.06, 0, 1.045, 0.31, -0.2);
  bars(k, 0.99, 0.32, near);
  const cushion = (z: number, top: number, foot: number, w: number): V3[] => [[0, top, z], [w * 0.62, top - 0.002, z], [w * 0.95, top - 0.02, z], ...twice([w, (top + foot) / 2, z]), ...twice([w * 0.96, foot, z]), [0, foot, z]];
  k.paint(0x161719, 0.6); hull(k, [cushion(-0.02, 0.695, 0.66, 0.05), cushion(-0.07, 0.755, 0.69, 0.09), cushion(-0.2, 0.788, 0.705, 0.122), cushion(-0.45, 0.8, 0.725, 0.128), cushion(-0.7, 0.822, 0.75, 0.115), cushion(-0.8, 0.812, 0.76, 0.08)], s, m, [0, 0, 0], 0.9);
  if (near) { k.paint(0xb4b7b8, 0.22, 0.95); for (const x of [-1, 1]) k.bar([[x * 0.1, 0.75, -0.6], [x * 0.135, 0.8, -0.72], [x * 0.1, 0.825, -0.93], [0, 0.828, -0.985]], 0.01, 0.01, 8); }
  for (const x of [-0.1, 0.1]) shocks(k, near, [x * 1.1, 0.3, -0.62], [x, 0.66, -0.5]);
  tail(k, lamp, 0.745, -0.955, 0.062, near);
  k.paint(DARK, 0.75).loft([[0.69, -0.9, 0.04, 0.02], [0.58, -0.98, 0.04, 0.01], [0.46, -1.03, 0.045, 0.006]], near ? 10 : 4);
  if (near) plate(k, 0.55, -1.01, 0.3, ['29H1', '7442']);
};

/** A plain motorcycle: the engine open under its tank, a long seat, a tail with the lamp in it. */
const moto = (k: Kit, { near, tint, lamp }: How): void => {
  const s = near ? 3 : 1, m = near ? 2 : 1, coat = (): Kit => k.paint(0xffffff, 0.16, 0.1, tint);
  wheel(k, 0.3, -0.64, 0.3, 0.048, near, 'cast'); wheel(k, 0.3, 0.66, 0.3, 0.042, near, 'cast');
  // engine: its case with round covers, and the cylinder leaning forward with fins
  k.paint(0x3a3d40, 0.45, 0.6); hull(k, [across(0.24, 0.42, 0.06, 0.36, 0.08, 0.28, 0.06), across(0.12, 0.46, 0.09, 0.36, 0.115, 0.24, 0.085), across(-0.1, 0.48, 0.1, 0.36, 0.125, 0.23, 0.09), across(-0.24, 0.42, 0.06, 0.34, 0.08, 0.27, 0.06)], near ? 2 : 1, 1);
  k.paint(0x85898c, 0.35, 0.8); if (near) k.stub(0.085, 0.085, 0.02, 0.128, 0.36, 0.02, 'x', 20).stub(0.07, 0.06, 0.03, -0.132, 0.36, 0.04, 'x', 18);
  k.paint(0x4a4d50, 0.45, 0.6).box(0.12, 0.2, 0.11, 0, 0.54, 0.17, 0.3); if (near) for (let i = 0; i < 8; i++) k.box(0.18, 0.007, 0.17, 0, 0.47 + i * 0.021, 0.149 + i * 0.0065, 0.3);
  k.paint(0x8d9194, 0.3, 0.8).box(0.15, 0.055, 0.14, 0, 0.662, 0.21, 0.3);
  // frame, chain, footrests
  k.paint(DARK, 0.45, 0.4).bar([[0, 0.88, 0.42], [0, 0.6, 0.33], [0, 0.32, 0.27]], 0.021, 0.021, near ? 8 : 3).bar([[0, 0.82, 0.38], [0, 0.72, -0.1], [0, 0.72, -0.5]], 0.022, 0.022, near ? 8 : 3);
  for (const x of [-0.105, 0.105]) k.box(0.022, 0.05, 0.46, x, 0.325, -0.42, 0.05);
  k.paint(0x55585a, 0.5, 0.6).box(0.018, 0.075, 0.44, -0.088, 0.335, -0.4, 0.05);
  if (near) k.paint(DARK, 0.85).bar([[-0.25, 0.33, -0.02], [0.25, 0.33, -0.02]], 0.015, 0.015, 8).bar([[-0.21, 0.4, -0.38], [0.21, 0.4, -0.38]], 0.012, 0.012, 7);
  k.paint(0x9b9ea0, 0.2, 0.95).bar(curve([[0.05, 0.62, 0.27], [0.08, 0.5, 0.36], [0.1, 0.3, 0.3], [0.12, 0.23, 0.1], [0.135, 0.25, -0.2], [0.14, 0.3, -0.36]], near ? 3 : 1), 0.018, 0.02, near ? 9 : 3);
  k.paint(0x2a2c2e, 0.4, 0.6).loft([[0.3, -0.34, 0.03, 0.03], [0.33, -0.44, 0.045, 0.052], [0.42, -0.84, 0.045, 0.052], [0.425, -0.88, 0.024, 0.03]].map(([y, z, w, h]) => [y, z, w, h] as [number, number, number, number]), near ? 14 : 5);
  // tank, with knees let into it, and a panel each side under the seat
  const tank = (z: number, top: number, w: number, foot: number, knee: number): V3[] => [[0, top, z], [w * 0.6, top - 0.014, z], [w * 0.98, top - 0.07, z], [w, top - 0.12, z], [w * knee, foot + 0.035, z], ...twice([w * knee * 0.9, foot, z]), [0, foot, z]];
  coat(); hull(k, [tank(0.44, 0.93, 0.06, 0.82, 0.9), tank(0.37, 0.985, 0.13, 0.76, 0.95), tank(0.22, 1.0, 0.158, 0.735, 0.9), tank(0.06, 0.965, 0.145, 0.73, 0.75), tank(-0.07, 0.885, 0.1, 0.73, 0.8), tank(-0.13, 0.82, 0.06, 0.735, 0.9)], s, m);
  if (near) k.paint(0xa9adaf, 0.2, 0.95).stub(0.034, 0.03, 0.014, 0, 1.0, 0.2, 'y', 16);
  pair(k.paint(0xffffff, 0.2, 0.1, tint), ([[0.02, 0.72, 0.62, 0.5, 0.075, 0.115, 0.1], [-0.14, 0.735, 0.62, 0.47, 0.1, 0.14, 0.12], [-0.3, 0.74, 0.65, 0.54, 0.1, 0.135, 0.11], [-0.4, 0.745, 0.69, 0.63, 0.09, 0.115, 0.1]] as number[][]).map(([z, a, b, c, u, v, w]) => curve([[u - 0.03, a, z], ...twice([u, a - 0.005, z]), ...twice([v, b, z]), ...twice([w, c, z]), [w - 0.03, c, z]], near ? 2 : 1)), 0.42);
  coat(); hull(k, [across(-0.36, 0.77, 0.1, 0.72, 0.125, 0.66, 0.1), across(-0.6, 0.79, 0.095, 0.75, 0.12, 0.69, 0.09), across(-0.85, 0.83, 0.06, 0.8, 0.078, 0.755, 0.055), across(-0.98, 0.85, 0.03, 0.835, 0.04, 0.81, 0.03)], near ? 2 : 1, 1);
  const cushion = (z: number, top: number, foot: number, w: number): V3[] => [[0, top, z], [w * 0.62, top - 0.002, z], [w * 0.95, top - 0.02, z], ...twice([w, (top + foot) / 2, z]), ...twice([w * 0.96, foot, z]), [0, foot, z]];
  k.paint(0x151617, 0.62); hull(k, [cushion(-0.06, 0.83, 0.73, 0.07), cushion(-0.14, 0.815, 0.735, 0.115), cushion(-0.32, 0.818, 0.74, 0.14), cushion(-0.44, 0.85, 0.75, 0.135), cushion(-0.66, 0.87, 0.775, 0.115), cushion(-0.78, 0.862, 0.8, 0.075)], s, m, [0, 0, 0], 0.9);
  // fork, mudguards, lamp
  k.paint(0x9a9ea1, 0.2, 0.9); for (const x of [-0.088, 0.088]) k.bar([[x, 0.3, 0.66], [x, 0.98, 0.42]], 0.02, 0.018, near ? 9 : 3);
  k.paint(DARK, 0.45, 0.4); for (const x of [-0.088, 0.088]) k.bar([[x, 0.3, 0.66], [x, 0.56, 0.568]], 0.027, 0.027, near ? 9 : 3); k.box(0.21, 0.03, 0.07, 0, 0.78, 0.49, 0.3).box(0.21, 0.025, 0.07, 0, 0.985, 0.42, 0.3);
  coat(); guard(k, 0.3, 0.66, 0.318, 0.06, 0.7, 2.4, 0.03, near ? 12 : 4, near ? 2 : 1);
  k.paint(DARK, 0.7); guard(k, 0.3, -0.64, 0.32, 0.075, 1.1, 2.9, 0.03, near ? 10 : 4, near ? 2 : 1);
  k.paint(DARK, 0.4, 0.3).ball(0.092, 0.092, 0.075, 0, 0.885, 0.5, near ? 16 : 6); lampAt(k, lamp, 0.078, 0.885, 0.572, near);
  if (near) for (const x of [-0.045, 0.045]) k.paint(DARK, 0.4).stub(0.04, 0.045, 0.05, x, 1.02, 0.47, 'y', 14).paint(0xd8dad6, 0.3).stub(0.037, 0.037, 0.004, x, 1.046, 0.47, 'y', 14);
  if (near) for (const x of [-1, 1]) k.paint(0xc8741c, 0.2).ball(0.026, 0.022, 0.028, x * 0.165, 0.86, 0.49, 10).ball(0.024, 0.02, 0.026, x * 0.115, 0.79, -0.88, 10).paint(DARK, 0.6).bar([[x * 0.09, 0.86, 0.48], [x * 0.15, 0.86, 0.49]], 0.007, 0.007, 5).bar([[x * 0.04, 0.8, -0.88], [x * 0.1, 0.79, -0.88]], 0.007, 0.007, 5);
  bars(k, 1.0, 0.33, near);
  for (const x of [-0.115, 0.115]) shocks(k, near, [x, 0.34, -0.6], [x * 0.95, 0.71, -0.44]);
  tail(k, lamp, 0.8, -0.965, 0.04, near, false);
  k.paint(DARK, 0.75).loft([[0.76, -0.9, 0.035, 0.02], [0.64, -1.0, 0.035, 0.01], [0.54, -1.04, 0.045, 0.006]], near ? 10 : 4);
  if (near) plate(k, 0.61, -1.03, 0.3, ['47T', '2954']);
};

const DRAW: Record<Model, (k: Kit, how: How) => void> = { scooter: modern, classic, cub, motorcycle: moto };
export const twoWheeler = (k: Kit, model: Model, how: How): void => { k.wears('coach'); DRAW[model](k, how); if (how.stood) stand(k, how.near); k.wears('plain'); };
