// What runs on rails in a street, made in code: San Francisco's cable car, the little tram on four wheels of a hundred years ago, and the
// long low one of today. x is across, y over the top of the rail, z ahead; trams.ts puts them on their tracks. Drawn by the materials of
// trains.ts, whose words (SKIN) say what each surface is.
import * as THREE from 'three/webgpu';
import type { V3 } from './props';
import { SKIN, Shell } from './trains-shapes';

export type Make = 'cable' | 'old' | 'modern';
/** The body, and the second colour of a livery: roof, doors or the band at the windows. */
export interface Colours { body: number; second: number }
/** Metres. A cable car and an old tram from the middle to the front and to where the wheels are; of a modern one the length of its pieces, first to last. */
export const SIZE = { cable: { half: 4.25, axle: 2.35 }, old: { half: 4.3, axle: 1.55 }, modern: [6.6, 4.9, 5.6, 4.9, 6.6] };

const GASKET = 0x101112, BLACK = 0x0c0d0e, BRASS = 0xb08a3c, WOOD = 0x7a4c28, OAK = 0x9a6a3a, DUST = 0x34302c;
type P2 = [x: number, z: number];

/** A wall that follows a line drawn on the ground, and may draw in as it rises: by `lean(y)`, metres in, and where the line has turned to an end by `rake(y)` as well. */
class Hull {
  private readonly at: number[] = [0];
  private readonly n: P2[];
  constructor(private readonly line: P2[], private readonly lean: (y: number) => number, private readonly rake: (y: number, u: number) => number = () => 0, /** the heights at which it bends */ private readonly bends: number[] = []) {
    for (let i = 1; i < line.length; i++) this.at.push(this.at[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    this.n = line.map((_, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [-dz / l, dx / l]; });
  }
  get len(): number { return this.at[this.at.length - 1]; }
  /** How far along the line comes by there, on its side of x = 0 where it can choose. */
  near(x: number, z: number): number { let best = 1e9, s = 0; for (let u = 0; u <= this.len; u += 0.02) { const [p] = this.on(u, 0, 0, true), d = Math.hypot(p[0] - x, p[2] - z); if (d < best) { best = d; s = u; } } return s; }
  on(u: number, y: number, into = 0, flat = false): [V3, V3] {
    let i = 1;
    while (i < this.line.length - 1 && this.at[i] < u) i++;
    const f = Math.max(0, Math.min(1, (u - this.at[i - 1]) / (this.at[i] - this.at[i - 1]))), a = this.line[i - 1], b = this.line[i], m = this.n[i - 1], n = this.n[i];
    let nx = m[0] + (n[0] - m[0]) * f, nz = m[1] + (n[1] - m[1]) * f;
    const l = Math.hypot(nx, nz) || 1, x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f;
    nx /= l; nz /= l;
    if (flat) return [[x, y, z], [nx, 0, nz]];
    const g = this.lean(y) + into, r = this.rake(y, u), up = (this.lean(y + 0.05) - this.lean(y - 0.05)) / 0.1 + ((this.rake(y + 0.05, u) - this.rake(y - 0.05, u)) / 0.1) * Math.abs(nz), h = Math.hypot(1, up);
    return [[x - nx * g, y, z - nz * g - Math.sign(z) * r], [nx / h, up / h, nz / h]];
  }
  /** A stretch of it between two heights. `inward`: as seen from the inside. */
  patch(k: Shell, u0: number, u1: number, y0: number, y1: number, into = 0, inward = false, rows = 1): Shell {
    const us = [u0, ...this.at.filter((s) => s > u0 + 0.01 && s < u1 - 0.01), u1], s = inward ? -1 : 1, look = (n: V3): V3 => [n[0] * s, n[1] * s, n[2] * s];
    const ys = [...Array.from({ length: rows + 1 }, (_, r) => y0 + ((y1 - y0) * r) / rows), ...this.bends.filter((y) => y > y0 + 0.01 && y < y1 - 0.01)].sort((a, b) => a - b);
    for (let r = 1; r < ys.length; r++) for (let i = 1; i < us.length; i++) {
      const ya = ys[r - 1], yb = ys[r], q = [this.on(us[i - 1], ya, into), this.on(us[i], ya, into), this.on(us[i], yb, into), this.on(us[i - 1], yb, into)];
      k.face(q.map(([p]) => p), q.map(([, n]) => look(n)));
    }
    return k;
  }
  /** Windows in a band of it: glass in rubber, let in a little, and the wall between them. */
  windows(k: Shell, glass: Shell | null, wins: [number, number][], y0: number, y1: number, wall: () => void, inner = false): void {
    // (seen from the inside too, where somebody may stand there)
    for (const into of inner ? [0, 0.045] : [0]) {
      let u = 0;
      wall();
      for (const [a, b] of wins) { this.patch(k, u, a, y0, y1, into, into > 0); u = b; }
      this.patch(k, u, this.len, y0, y1, into, into > 0);
    }
    for (const [a, b] of wins) {
      k.paint(GASKET, 0.7);
      for (const [p, q, r, s] of [[a, b, y0, y0 + 0.03], [a, b, y1 - 0.03, y1], [a, a + 0.03, y0, y1], [b - 0.03, b, y0, y1]]) this.patch(k, p, q, r, s, 0.012);
      if (glass) this.patch(glass, a, b, y0, y1, 0.024);
      else { k.paint(0x07080a, 0.06, 0, SKIN.pane); this.patch(k, a, b, y0, y1, 0.02); }
    }
  }
  /** A lid over it, or a floor: flat, or up to a ridge along the middle in rows of [how far in, how high]. */
  roof(k: Shell, rows: [number, number][], /** half its width and half its length, if it goes all the way round: then each step is the outline made smaller, which never crosses itself in the corners */ round?: P2): Shell {
    const pts = rows.map(([g, y]) => { const n = Math.ceil(this.len / (round ? 0.2 : 0.35)), l: V3[] = []; for (let i = 0; i <= n; i++) { const [p, m] = this.on((i / n) * this.len, rows[0][1]); if (round) { l.push([p[0] * (1 - g / round[0]), y, p[2] * (1 - g / round[1])]); continue; } const w = Math.min(g, Math.max(0, Math.abs(p[0]) - 0.02) / Math.max(0.05, Math.abs(m[0]) + 0.05)); l.push([p[0] - m[0] * w, y, p[2] - m[2] * Math.min(g, 0.9)]); } return l; });
    const slope = rows.map((_, q): P2 => { const a = rows[Math.max(0, q - 1)], b = rows[Math.min(rows.length - 1, q + 1)]; return [b[1] - a[1], Math.max(0.02, b[0] - a[0])]; });
    for (let r = 1; r < pts.length; r++) for (let i = 1; i < pts[r].length; i++) {
      const g = pts[r].length - 1, nor = (q: number, j: number): V3 => { const m = this.on((j / g) * this.len, rows[0][1])[1], [rise, run] = slope[q], l = Math.hypot(rise, run); return [(m[0] * rise) / l, run / l, (m[2] * rise) / l]; };
      k.face([pts[r - 1][i - 1], pts[r - 1][i], pts[r][i], pts[r][i - 1]], [nor(r - 1, i - 1), nor(r - 1, i), nor(r, i), nor(r, i - 1)]);
    }
    const top = pts[pts.length - 1], n = top.length - 1;
    // (what is left in the middle: straight across, from one side to the other)
    for (let i = 1; i <= n >> 1; i++) k.face([top[i - 1], top[i], top[n - i], top[n - i + 1]], [0, 1, 0]);
    return k;
  }
}

/** Round a rectangle with rounded corners, from the middle of the back over the left side to the front and back again. */
function rounded(w: number, back: number, front: number, r: number, bow: number): P2[] {
  const out: P2[] = [], end = (z: number, s: number): void => { for (let i = 0; i <= 14; i++) { const t = -1 + (2 * i) / 14, a = Math.abs(t), x = w * Math.sign(t) * (1 - (1 - a) ** 1.0) * 1, e = a > 1 - r / w ? 1 - Math.sqrt(Math.max(0, 1 - ((a - (1 - r / w)) / (r / w)) ** 2)) : 0; out.push([s * x, z - s * (e * r + bow * a * a)]); } };
  // anticlockwise from above, so that `Hull` finds the outside: along the front from right to left, back down the left, round the back
  end(front, 1); end(back, -1); out.push(out[0]);
  return out;
}

const luck = (i: number, k: number): number => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
const CLOTH = [0x1d2026, 0x2b3446, 0x4a4d52, 0x5b2f2c, 0x23364f, 0x6e6a60, 0x15161a, 0x3d4a3c, 0x8a8a86, 0x2a2330], FACE = [0xb98a6c, 0x6b432e, 0xd0a184, 0x4a2e20, 0x9a6a4c], HAIR = [0x15110e, 0x2c1e14, 0x0c0b0b, 0x584028, 0x77736d];
const of = (l: number[], i: number, k: number): number => l[Math.floor(luck(i, k) * l.length)];
/** Somebody behind glass: on a seat at that height who looks along (0, 1), or on their feet on a floor there. */
function rider(k: Shell, x: number, y: number, z: number, look: 1 | -1, i: number, sits = true): void {
  k.way = sits ? luck(i, 1) : 0.4 + luck(i, 1) * 0.6;
  const h = y + (sits ? 0 : 0.86) + luck(i, 3) * 0.08;
  k.paint(of(CLOTH, i, 2), 0.9, 0, SKIN.who).ball(0.215, 0.32, 0.135, x, h + 0.30, z, 12).paint(of(CLOTH, i, 4), 0.9, 0, SKIN.who);
  if (sits) k.box(0.34, 0.15, 0.44, x, y + 0.07, z + look * 0.2); else k.box(0.30, 0.86, 0.18, x, y + 0.43, z);
  k.paint(of(FACE, i, 5), 0.7, 0, SKIN.who).ball(0.076, 0.115, 0.088, x, h + 0.74, z + look * 0.03, 12).paint(of(HAIR, i, 6), 0.9, 0, SKIN.who).ball(0.088, 0.10, 0.095, x, h + 0.78, z - look * 0.015, 11);
  k.way = 0;
}
/** Wheels on an axle at z, a brake beam and the frame that holds them. */
function wheels(k: Shell, z: number, r: number, near: boolean): void {
  for (const e of [1, -1]) {
    k.paint(0x4a443e, 0.6, 0.4, SKIN.under).wheel(e * 0.75, r, z, r, 0.10, near ? 26 : 9);
    if (near) k.paint(0xa3a19c, 0.22, 1).wheel(e * 0.75, r, z, r + 0.002, 0.06, 26, true).paint(DUST, 0.85, 0.2, SKIN.under).box(0.10, 0.16, 0.24, e * 0.86, r, z);
  }
  k.paint(DUST, 0.8, 0.3, SKIN.under).wheel(0, r, z, 0.06, 1.4, near ? 9 : 4);
}
const lamp = (k: Shell, x: number, y: number, z: number, r: number, d: number, what: number, near: boolean): void => {
  const n = near ? 20 : 7;
  if (near) k.paint(what === SKIN.head ? BRASS : 0x8b8f91, 0.3, 0.9).plate(r + 0.022, n, 0.07, x, y, z);
  if (what === SKIN.head) k.paint(0xd9dcdd, 0.12, 0, what); else k.paint(0x7a0f0c, 0.2, 0, what);
  k.plate(r, n, 0.075, x, y, z + d * 0.004);
};

// ------------------------------------------------------------------------------------------------ San Francisco's cable car

/** Where people are on it: x, how high their feet are, z, the way they look from dead ahead, and whether they sit. Of the first few there is always somebody. */
export const ABOARD: { x: number; y: number; z: number; yaw: number; sits: boolean; crew?: boolean; holds?: boolean }[] = [
  { x: 0, y: 0.74, z: 1.42, yaw: 0, sits: false, crew: true }, { x: 0.35, y: 0.62, z: -3.62, yaw: 0.4, sits: false, crew: true },
  ...[1, -1].flatMap((e) => [
    ...[0.62, 1.22, 1.84, 2.45, 3.05].map((z) => ({ x: e * 0.66, y: 0.385, z, yaw: (e * Math.PI) / 2, sits: true })),
    // each has a post in the left hand: on one side of the car they look ahead, on the other back
    ...(e > 0 ? [0.12, 0.98, 1.98, 2.98] : [0.98, 1.98, 2.98, 3.78]).map((z) => ({ x: e * 1.13, y: 0.385, z: z + e * 0.42, yaw: e > 0 ? Math.PI - 0.6 : -0.6, sits: false, holds: true })),
    { x: e * 0.74, y: 0.73, z: -3.68, yaw: e * 1.2, sits: false },
  ]),
];

/** Closed behind, open in front with benches that look out over the running boards, the grip in the middle and a second small roof with windows along the first. */
function cable(k: Shell, glass: Shell | null, c: Colours): void {
  const near = !!glass, red = (): Shell => k.paint(c.body, 0.28) as Shell, cream = (): Shell => k.paint(c.second, 0.38) as Shell, blue = (): Shell => k.paint(0x6fa6c9, 0.35) as Shell, W = 1.0, B = -3.12, F = 3.78;
  // under it all: a frame, two trucks, and the jaws of the grip go down into the slot
  k.paint(DUST, 0.85, 0.2, SKIN.under).box(1.4, 0.16, 7.5, 0, 0.55, 0.1);
  for (const z of [2.95, 1.75, -1.75, -2.95]) wheels(k, z, 0.28, near);
  if (near) k.box(0.05, 0.40, 0.32, 0, 0.20, 1.55).box(0.10, 0.10, 1.0, 0.62, 0.30, 0).box(0.10, 0.10, 1.0, -0.62, 0.30, 0);
  k.paint(0x4a3a2c, 0.8).box(1.98, 0.10, F - B + 0.7, 0, 0.68, (F + B - 0.7) / 2).box(1.3, 0.10, 0.3, 0, 0.68, B - 0.8);
  // running boards along the open part, on iron brackets
  for (const e of [1, -1]) {
    k.paint(OAK, 0.75).box(0.36, 0.045, F + 0.15, e * 1.13, 0.362, F / 2 + 0.02);
    red().box(0.03, 0.34, F, e * 0.97, 0.55, F / 2);
    if (near) { k.paint(BRASS, 0.35, 0.9).box(0.02, 0.05, F + 0.15, e * 1.315, 0.362, F / 2 + 0.02).paint(0x1a1a1b, 0.7, 0.4); for (const z of [0.3, 1.5, 2.7, 3.7]) k.box(0.30, 0.03, 0.05, e * 1.10, 0.325, z).box(0.03, 0.26, 0.05, e * 0.99, 0.45, z); }
  }
  // the closed part
  for (const e of [1, -1]) {
    const h = new Hull(e > 0 ? [[W, 0.08], [W, B]] : [[-W, B], [-W, 0.08]], () => 0), n = 4, post = 0.13, w = (h.len - post * (n + 1)) / n, wins = Array.from({ length: n }, (_, i): [number, number] => [post + i * (w + post), post + i * (w + post) + w]);
    red(); h.patch(k, 0, h.len, 0.56, 1.44);
    cream(); h.patch(k, 0, h.len, 1.44, 1.56);
    h.windows(k, glass, wins, 1.56, 2.30, cream);
    cream(); h.patch(k, 0, h.len, 2.30, 2.56);
    if (near) {
      // painted lines, and a long panel with a border, the way coach painters did them
      blue(); h.patch(k, 0, h.len, 1.425, 1.45, -0.004); h.patch(k, 0.12, h.len - 0.12, 0.70, 0.72, -0.004); h.patch(k, 0.12, h.len - 0.12, 1.30, 1.32, -0.004); h.patch(k, 0.12, 0.14, 0.70, 1.32, -0.004); h.patch(k, h.len - 0.14, h.len - 0.12, 0.70, 1.32, -0.004);
      k.paint(WOOD, 0.6, 0, SKIN.room); h.patch(k, 0, h.len, 0.74, 1.56, 0.06, true); h.patch(k, 0, h.len, 2.30, 2.6, 0.06, true);
      for (const [a, b] of [[0, post], ...wins.map(([, b], i): [number, number] => [b, b + (i < n - 1 ? post : post)])]) h.patch(k, a, b, 1.56, 2.30, 0.06, true);
      k.paint(OAK, 0.6, 0, SKIN.room).box(0.42, 0.06, 2.9, e * 0.74, 1.19, -1.5).box(0.05, 0.42, 2.9, e * 0.53, 0.96, -1.5);
      // two rows of people face each other
      for (let i = 0; i < 6; i++) rider(k, e * 0.72, 1.20, -0.35 - i * 0.48, 1, i + (e > 0 ? 40 : 60));
    }
  }
  const across = (z: number, d: number, door: boolean): void => {
    const h = new Hull(d > 0 ? [[-W, z], [W, z]] : [[W, z], [-W, z]], () => 0), wins: [number, number][] = [[0.14, 0.60], ...(door ? [[0.76, 1.24] as [number, number]] : []), [1.40, 1.86]];
    red(); h.patch(k, 0, 2 * W, 0.74, 1.44); cream(); h.patch(k, 0, 2 * W, 1.44, 1.56); h.windows(k, glass, wins, 1.56, 2.28, cream); cream(); h.patch(k, 0, 2 * W, 2.28, 2.60);
    if (near) { k.paint(WOOD, 0.55); h.patch(k, 0.70, 1.30, 0.76, 1.54, -0.006); k.paint(BRASS, 0.3, 0.9).ball(0.03, 0.03, 0.03, 0.22, 1.35, z + d * 0.04, 8).paint(WOOD, 0.6, 0, SKIN.room); h.patch(k, 0, 2 * W, 0.74, 1.56, 0.05, true); }
  };
  across(0.08, 1, true); across(B, -1, true);
  // the benches in front, back to back with the grip between them
  for (const e of [1, -1]) {
    k.paint(OAK, 0.6).box(0.40, 0.045, 3.2, e * 0.70, 0.83, 1.86).box(0.03, 0.24, 3.2, e * 0.86, 0.71, 1.86);
    if (near) for (let i = 0; i < 4; i++) k.paint(i % 2 ? OAK : WOOD, 0.6).box(0.03, 0.14, 3.2, e * (0.46 - i * 0.012), 0.96 + i * 0.155, 1.86, 0, 0, e * 0.08); else k.box(0.04, 0.6, 3.2, e * 0.45, 1.18, 1.86);
    // posts to the roof, with a brass rail to hold on to
    for (const z of [0.12, 0.98, 1.98, 2.98, F]) k.paint(c.second, 0.35).bar([[e * W, 0.62, z], [e * W, 2.60, z]], 0.026, 0.026, near ? 8 : 4);
    if (near) for (const z of [0.98, 1.98, 2.98]) k.paint(BRASS, 0.25, 1).bar([[e * (W + 0.02), 1.02, z], [e * (W + 0.085), 1.08, z], [e * (W + 0.085), 2.02, z], [e * (W + 0.02), 2.08, z]], 0.016, 0.016, 7);
  }
  if (near) {
    // grip, brakes, and the man's place between
    k.paint(0x2a2c2e, 0.45, 0.8).bar([[0.05, 0.74, 1.72], [0.05, 1.75, 1.62]], 0.024, 0.02, 7).bar([[-0.13, 0.74, 1.95], [-0.13, 1.68, 2.03]], 0.022, 0.018, 7).bar([[0.22, 0.74, 1.95], [0.22, 1.62, 2.0]], 0.022, 0.018, 7);
    k.paint(OAK, 0.4).ball(0.03, 0.06, 0.03, 0.05, 1.78, 1.62, 8).ball(0.028, 0.05, 0.028, -0.13, 1.70, 2.03, 8).ball(0.028, 0.05, 0.028, 0.22, 1.65, 2.0, 8);
    k.paint(0x5b2320, 0.8).box(0.6, 0.02, 0.9, 0, 0.75, 1.7);
  }
  // its front: a dash with the one lamp, and three panes over it
  {
    const line: P2[] = Array.from({ length: 13 }, (_, i): P2 => { const t = -1 + i / 6; return [t * W, F + 0.42 * (1 - t * t)]; }), h = new Hull(line, () => 0), third = h.len / 3;
    red(); h.patch(k, 0, h.len, 0.42, 1.44); cream(); h.patch(k, 0, h.len, 1.44, 1.54);
    h.windows(k, glass, [0, 1, 2].map((i): [number, number] => [i * third + 0.05, (i + 1) * third - 0.05]), 1.54, 2.34, cream, near);
    cream(); h.patch(k, 0, h.len, 2.34, 2.60);
    if (near) {
      k.paint(WOOD, 0.6); h.patch(k, 0, h.len, 0.74, 1.54, 0.05, true); cream(); h.patch(k, 0, h.len, 2.34, 2.60, 0.045, true); blue(); h.patch(k, 0, h.len, 1.425, 1.45, -0.004); h.patch(k, 0.12, h.len - 0.12, 0.56, 0.58, -0.004); h.patch(k, 0.12, h.len - 0.12, 1.30, 1.32, -0.004);
      k.paint(0xe9e2cc, 0.4); h.patch(k, h.len / 2 - 0.42, h.len / 2 + 0.42, 2.37, 2.56, -0.02).paint(0x1c1a18, 0.5); h.patch(k, h.len / 2 - 0.34, h.len / 2 + 0.34, 2.435, 2.495, -0.024);
    }
    k.paint(0x1a1a1b, 0.7, 0.4).box(1.5, 0.12, 0.10, 0, 0.50, F + 0.36).box(0.16, 0.12, 0.34, 0, 0.50, F + 0.52);
    lamp(k, 0, 1.06, F + 0.46, 0.125, 1, SKIN.head, near);
  }
  // the platform at the back: a low dash one can lean on, open to both sides
  {
    const line: P2[] = Array.from({ length: 11 }, (_, i): P2 => { const t = 1 - i / 5; return [t * W * 0.94, B - 0.72 - 0.30 * (1 - t * t)]; }), h = new Hull(line, () => 0);
    red(); h.patch(k, 0, h.len, 0.52, 1.42); cream(); h.patch(k, 0, h.len, 1.42, 1.50);
    if (near) { k.paint(WOOD, 0.6); h.patch(k, 0, h.len, 0.62, 1.50, 0.04, true); blue(); h.patch(k, 0.1, h.len - 0.1, 0.66, 0.68, -0.004); h.patch(k, 0.1, h.len - 0.1, 1.30, 1.32, -0.004); }
    for (const e of [1, -1]) { k.paint(c.second, 0.35).bar([[e * W * 0.94, 0.6, B - 0.72], [e * W * 0.94, 2.6, B - 0.72]], 0.026, 0.026, near ? 8 : 4); k.paint(OAK, 0.75).box(0.30, 0.04, 0.75, e * 1.08, 0.36, B - 0.4); }
    k.paint(0xffffff, 0.3, 0, SKIN.line).plate(0.055, near ? 14 : 6, 0.05, 0.62, 1.2, B - 0.90).plate(0.055, near ? 14 : 6, 0.05, -0.62, 1.2, B - 0.90);
  }
  // the roof: a deck that bends down to its edges, with a lantern along the middle
  const ends: [number, number] = [B - 1.06, F + 0.56], rows: [number, number][] = [[1.24, 2.56], [1.17, 2.63], [0.98, 2.72], [0.74, 2.78], [0.52, 2.81]], skin = (): Shell => k.paint(0xb9b6ab, 0.75) as Shell;
  for (const e of [1, -1]) {
    skin();
    for (let i = 1; i < rows.length; i++) { const [xa, ya] = rows[i - 1], [xb, yb] = rows[i], l = Math.hypot(xa - xb, yb - ya), n: V3 = [(e * (yb - ya)) / l, (xa - xb) / l, 0], s = (i - 1) * 0.1, t = i * 0.1; k.face([[e * xa, ya, ends[0] + s], [e * xa, ya, ends[1] - s], [e * xb, yb, ends[1] - t], [e * xb, yb, ends[0] + t]], n); }
    k.paint(c.body, 0.4).box(0.05, 0.07, ends[1] - ends[0], e * 1.235, 2.55, (ends[0] + ends[1]) / 2);
    // little panes along the lantern
    const z0 = B - 0.35, z1 = F - 0.15, n = 11, w = (z1 - z0) / n;
    cream().box(0.04, 0.21, z1 - z0, e * 0.52, 2.90, (z0 + z1) / 2);
    for (let i = 0; i < n; i++) k.paint(i % 3 === 1 ? 0x7a2f22 : 0x2f4a44, 0.12, 0, near ? SKIN.pane : SKIN.plain).box(0.012, 0.12, w * 0.74, e * 0.545, 2.90, z0 + (i + 0.5) * w);
    skin().face([[e * 0.62, 3.0, z0 - 0.1], [e * 0.62, 3.0, z1 + 0.1], [e * 0.34, 3.075, z1 + 0.05], [e * 0.34, 3.075, z0 - 0.05]], [e * 0.26, 0.96, 0]).face([[e * 0.34, 3.075, z0 - 0.05], [e * 0.34, 3.075, z1 + 0.05], [0, 3.10, z1], [0, 3.10, z0]], [e * 0.07, 1, 0]);
  }
  for (const [z, d] of [[ends[1], 1], [ends[0], -1]]) for (let i = 1; i < rows.length; i++) { const a = rows[i - 1], b = rows[i], s = d * (i - 1) * 0.1, t = d * i * 0.1; skin().face([[-a[0], a[1], z - s], [a[0], a[1], z - s], [b[0], b[1], z - t], [-b[0], b[1], z - t]], [0, 0.8, d * 0.6]); }
  cream(); for (const [z, d] of [[F - 0.15, 1], [B - 0.35, -1]]) k.face([[-0.52, 2.80, z], [0.52, 2.80, z], [0.52, 3.0, z], [-0.52, 3.0, z]], [0, 0, d]);
  skin().face([[-0.52, 2.81, ends[0] + 0.4], [0.52, 2.81, ends[0] + 0.4], [0.52, 2.81, B - 0.35], [-0.52, 2.81, B - 0.35]], [0, 1, 0]).face([[-0.52, 2.81, F - 0.15], [0.52, 2.81, F - 0.15], [0.52, 2.81, ends[1] - 0.4], [-0.52, 2.81, ends[1] - 0.4]], [0, 1, 0]);
  k.paint(0xd9cfb4, 0.7).face([[-1.2, 2.56, ends[0]], [1.2, 2.56, ends[0]], [1.2, 2.56, ends[1]], [-1.2, 2.56, ends[1]]], [0, -1, 0]);
  // boards across it, and the beads between them
  if (near) { k.paint(0xb3a684, 0.7); for (let z = ends[0] + 0.12; z < ends[1]; z += 0.12) k.box(2.4, 0.008, 0.012, 0, 2.558, z); }
  if (near) {
    // the bell, on the roof over the gripman
    k.paint(BRASS, 0.22, 1).turned([[0.13, 2.86], [0.125, 2.90], [0.085, 2.95], [0.07, 3.02], [0, 3.05]].map(([r, y]): [number, number] => [r, y + 0.27]), 0, 1.9, 18).paint(0x2a2c2e, 0.5, 0.7).bar([[0.17, 3.08, 1.9], [0.17, 3.36, 1.9], [0, 3.38, 1.9]], 0.014, 0.014, 6);
    k.paint(0xffffff, 0.4, 0, SKIN.tube).box(0.5, 0.02, 0.10, 0, 2.55, -0.9).box(0.5, 0.02, 0.10, 0, 2.55, -2.2).box(0.12, 0.02, 0.12, 0, 2.55, 2.2);
  }
}

// ------------------------------------------------------------------------------------------- the small one on four wheels

function old(k: Shell, glass: Shell | null, c: Colours): void {
  const near = !!glass, { half } = SIZE.old, low = (): Shell => k.paint(c.body, 0.26) as Shell, high = (): Shell => k.paint(c.second, 0.32) as Shell;
  const h = new Hull(rounded(1.17, -half, half, 0.42, 0.16), (y) => (y < 1.0 ? (1.0 - y) * 0.12 : 0) + Math.max(0, y - 1.5) * 0.05, undefined, [1.0, 1.5]);
  k.paint(DUST, 0.85, 0.2, SKIN.under).box(1.7, 0.30, 4.6, 0, 0.52, 0).box(1.9, 0.12, 7.0, 0, 0.62, 0);
  for (const e of [1, -1]) { wheels(k, e * SIZE.old.axle, 0.38, near); if (near) k.paint(DUST, 0.85, 0.2, SKIN.under).box(0.08, 0.10, 4.4, e * 0.93, 0.36, 0); }
  // before the wheels a tray of laths hangs low, to catch whoever falls in front; two irons hold it
  if (near) for (const e of [1, -1]) {
    k.paint(OAK, 0.85, 0, SKIN.under); for (let i = 0; i < 6; i++) k.box(1.72, 0.022, 0.085, 0, 0.15 + i * 0.045, e * (2.72 + i * 0.13));
    k.paint(DUST, 0.7, 0.4, SKIN.under); for (const x of [-0.7, 0.7]) k.bar([[x, 0.12, e * 2.66], [x, 0.40, e * 3.44], [x, 0.60, e * 3.5]], 0.025, 0.025, 4).bar([[x, 0.17, e * 2.8], [x, 0.60, e * 2.7]], 0.02, 0.02, 4);
  }
  low(); h.patch(k, 0, h.len, 0.56, 1.36, 0, false, 2);
  high(); h.patch(k, 0, h.len, 1.36, 1.44);
  // three panes in each end, a door at each corner, five windows a side
  const u = (x: number, z: number): number => h.near(x, z), wins: [number, number][] = [], doors: [number, number][] = [];
  const front = [-0.80, -0.30, 0.30, 0.80].map((x) => u(x, half - 0.1)).sort((a, b) => a - b), rear = [-0.80, -0.30, 0.30, 0.80].map((x) => u(x, -half + 0.1)).sort((a, b) => a - b);
  for (const f of [front, rear]) for (let i = 1; i < 4; i++) wins.push([f[i - 1] + 0.035, f[i] - 0.035]);
  for (const e of [1, -1]) {
    const zs = Array.from({ length: 6 }, (_, i) => -2.35 + i * 0.94), at = zs.map((z) => u(e * 1.17, z));
    for (let i = 1; i < 6; i++) wins.push([Math.min(at[i - 1], at[i]) + 0.05, Math.max(at[i - 1], at[i]) - 0.05]);
    for (const z of [3.05, -3.05]) { const a = u(e * 1.17, z - 0.36), b = u(e * 1.17, z + 0.36), d: [number, number] = [Math.min(a, b), Math.max(a, b)]; doors.push(d); wins.push([d[0] + 0.08, d[1] - 0.08]); }
  }
  h.windows(k, glass, wins.sort((a, b) => a[0] - b[0]), 1.44, 2.30, high);
  high(); h.patch(k, 0, h.len, 2.30, 2.58);
  for (const [a, b] of doors) { k.paint(GASKET, 0.7); h.patch(k, a - 0.015, a, 0.60, 2.36, -0.004); h.patch(k, b, b + 0.015, 0.60, 2.36, -0.004); h.patch(k, (a + b) / 2 - 0.006, (a + b) / 2 + 0.006, 0.60, 1.44, -0.003); k.paint(OAK, 0.75); const [p] = h.on((a + b) / 2, 0.4); const x = p[0] - Math.sign(p[0]) * 0.02; k.box(0.26, 0.035, 0.72, x, 0.36, p[2]);
    if (near) { k.paint(DUST, 0.7, 0.4); for (const e of [-0.3, 0.3]) k.box(0.22, 0.26, 0.03, x - Math.sign(x) * 0.02, 0.48, p[2] + e); k.box(0.02, 0.22, 0.66, x - Math.sign(x) * 0.13, 0.47, p[2]); } }
  k.paint(0x3a3d40, 0.5, 0.2); h.patch(k, 0, h.len, 1.355, 1.375, -0.006); h.patch(k, 0, h.len, 0.56, 0.60, -0.008);
  k.paint(0x8d9093, 0.7); h.roof(k, [[-0.07, 2.56], [-0.05, 2.62], [0.10, 2.72], [0.34, 2.82], [0.62, 2.89], [0.86, 2.92]], [1.17, half]);
  for (const d of [1, -1]) {
    const z = d * half;
    lamp(k, 0, 1.02, z + d * 0.01, 0.12, d, d > 0 ? SKIN.head : SKIN.plain, near);
    // where it goes, on a small box over the middle pane
    k.paint(BLACK, 0.4).box(0.86, 0.22, 0.12, 0, 2.46, z - d * 0.02).paint(0xe9e4d2, 0.5).box(0.76, 0.15, 0.13, 0, 2.46, z - d * 0.018).paint(0x1c1a18, 0.5).box(0.56, 0.045, 0.134, 0, 2.46, z - d * 0.018);
    k.paint(DUST, 0.7, 0.3).box(1.5, 0.10, 0.12, 0, 0.56, z + d * 0.02).box(0.14, 0.12, 0.24, 0, 0.52, z + d * 0.12);
    if (d < 0) k.paint(0xffffff, 0.3, 0, SKIN.line).plate(0.06, near ? 14 : 6, 0.05, 0.72, 1.02, z + 0.14).plate(0.06, near ? 14 : 6, 0.05, -0.72, 1.02, z + 0.14);
  }
  // the pole that leans back against the wire, and what it stands on
  k.paint(0x55595c, 0.6, 0.3).box(0.6, 0.10, 0.9, 0, 2.97, 0.1).paint(0x2a2c2e, 0.5, 0.7).bar([[0, 3.02, 0.35], [0, 5.42, -3.55]], 0.03, 0.016, near ? 7 : 4);
  if (near) {
    k.box(0.05, 0.10, 0.12, 0, 5.46, -3.6);
    k.paint(WOOD, 0.6, 0, SKIN.room); h.patch(k, 0, h.len, 0.80, 1.44, 0.06, true); h.patch(k, 0, h.len, 2.30, 2.60, 0.06, true);
    k.paint(0x6b4a30, 0.8, 0, SKIN.room).face([[-1.05, 0.82, -3.7], [1.05, 0.82, -3.7], [1.05, 0.82, 3.7], [-1.05, 0.82, 3.7]], [0, 1, 0]).face([[-0.7, 0.82, 3.7], [0.7, 0.82, 3.7], [0.7, 0.82, 4.15], [-0.7, 0.82, 4.15]], [0, 1, 0]).face([[-0.7, 0.82, -4.15], [0.7, 0.82, -4.15], [0.7, 0.82, -3.7], [-0.7, 0.82, -3.7]], [0, 1, 0]).paint(0xd9cfb4, 0.7, 0, SKIN.room).face([[-1.05, 2.58, -3.7], [1.05, 2.58, -3.7], [1.05, 2.58, 3.7], [-1.05, 2.58, 3.7]], [0, -1, 0]).face([[-0.7, 2.58, 3.7], [0.7, 2.58, 3.7], [0.7, 2.58, 4.15], [-0.7, 2.58, 4.15]], [0, -1, 0]).face([[-0.7, 2.58, -4.15], [0.7, 2.58, -4.15], [0.7, 2.58, -3.7], [-0.7, 2.58, -3.7]], [0, -1, 0]);
    let id = 0;
    for (const e of [1, -1]) for (let i = 0; i < 6; i++) { const z = -2.1 + i * 0.76; k.paint(OAK, 0.6, 0, SKIN.room).box(0.72, 0.05, 0.42, e * 0.68, 1.22, z).box(0.72, 0.50, 0.04, e * 0.68, 1.46, z - 0.21, -0.12); for (const x of [0.5, 0.88]) rider(k, e * x, 1.25, z - 0.03, 1, ++id); }
    for (let i = 0; i < 4; i++) rider(k, (i % 2 ? -1 : 1) * 0.3, 0.82, -2.9 + (i * 1.3) - (i > 1 ? 0.6 : 0), 1, 80 + i, false);
    k.paint(0xffffff, 0.4, 0, SKIN.tube).box(0.10, 0.02, 5.4, 0, 2.57, 0);
  }
}

// ------------------------------------------------------------------------------------------------------ the long low one

/** One of its pieces, about its middle: the first has the nose, at +z; one that `floats` has no wheels, and wide doors; else it may bear what reaches the wire. */
export function piece(k: Shell, glass: Shell | null, c: Colours, len: number, kind: 'nose' | 'floats' | 'wheels'): void {
  const near = !!glass, H = len / 2, body = (): Shell => k.paint(c.body, 0.22) as Shell, second = (): Shell => k.paint(c.second, 0.26) as Shell, W = 1.2, gap = 0.17;
  const lean = (y: number): number => (y > 2.6 ? (y - 2.6) * 0.22 : 0) + (y < 0.6 ? (0.6 - y) * 0.12 : 0), back = -H + gap, nose = kind === 'nose', flat = H - 1.5;
  const sides: P2[][] = nose
    ? [[[-W, back], ...Array.from({ length: 23 }, (_, i): P2 => { const t = Math.PI - (Math.PI * i) / 22, x = Math.cos(t), z = Math.sin(t); return [W * Math.sign(x) * Math.abs(x) ** 0.55, flat + 1.5 * z ** 0.75]; }), [W, back]]]
    : [[[-W, back], [-W, H - gap]], [[W, H - gap], [W, back]]];
  const FOOT = 0.98, HEAD = 2.52;
  for (const line of sides) {
    const h = new Hull(line, lean, (y, u) => (nose ? 0.62 * Math.max(0, y - 0.75) ** 1.35 * Math.max(0, Math.min(1, (Math.abs(line[0][1] - back) < 1 ? h0(u) : 0))) : 0));
    // how much of the slope of the windscreen a place on the line has: all of it at the tip, none where the side begins
    function h0(u: number): number { const s = Math.hypot(flat - back, 0), t = line.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0); const e = Math.min(u - s, t - s - u); return e <= 0 ? 0 : Math.min(1, e / 0.9); }
    const from = 0, to = h.len, straight = nose ? flat - back : h.len, wins: [number, number][] = [], doors: [number, number][] = [];
    // a double door in each piece that hangs between two others, a single one behind the driver
    const lay = (a: number, b: number): void => {
      if (kind === 'floats') { const m = (a + b) / 2; doors.push([m - 0.68, m + 0.68]); wins.push([a + 0.10, m - 0.76], [m + 0.76, b - 0.10]); } else if (nose) { const d = a === from ? b - 0.62 : a + 0.62; doors.push([d - 0.42, d + 0.42]); if (a === from) wins.push([a + 0.10, a + (b - a - 1.1) * 0.5 - 0.04], [a + (b - a - 1.1) * 0.5 + 0.04, d - 0.5]); else wins.push([d + 0.5, b - (b - a - 1.1) * 0.5 - 0.04], [b - (b - a - 1.1) * 0.5 + 0.04, b - 0.10]); } else { const w = (b - a) / 3; for (let i = 0; i < 3; i++) wins.push([a + i * w + 0.05, a + (i + 1) * w - 0.05]); }
    };
    lay(from, from + straight);
    if (nose) lay(to - straight, to);
    body(); h.patch(k, from, to, 0.24, FOOT, 0, false, 3);
    second(); h.patch(k, from, to, 0.20, 0.34, -0.004);
    // from the foot of the windows to their head it is all dark glass
    const all = [...wins, ...doors.map(([a, b]): [number, number] => [a + 0.05, b - 0.05])], shield: [number, number][] = nose ? [[from + straight + 0.22, to - straight - 0.22]] : [];
    if (!nose || near) h.windows(k, glass, [...all].sort((a, b) => a[0] - b[0]).filter(([a]) => !shield.some(([s, t]) => a > s && a < t)), FOOT, HEAD, () => k.paint(BLACK, 0.12)); else h.windows(k, null, [...all].sort((a, b) => a[0] - b[0]), FOOT, HEAD, () => k.paint(BLACK, 0.12));
    if (nose) { const [[a, b]] = shield; k.paint(0x090b0d, 0.04); h.patch(k, a, b, FOOT + 0.02, HEAD + 0.1, -0.006, false, 6); }
    for (const [a, b] of doors) {
      second(); if (c.second === c.body) k.paint(c.body, 0.3); h.patch(k, a, b, 0.30, FOOT, -0.005, false, 2);
      k.paint(GASKET, 0.7); for (const u of kind === 'floats' ? [a, (a + b) / 2, b] : [a, b]) h.patch(k, u - 0.012, u + 0.012, 0.30, HEAD, -0.008, false, 2);
      if (near) { k.paint(0xf2c419, 0.4); h.patch(k, (a + b) / 2 + 0.10, (a + b) / 2 + 0.14, 1.28, 1.40, -0.012); }
    }
    body(); h.patch(k, from, to, HEAD, 3.10, 0, false, 3);
    k.paint(0x8f9294, 0.6);
    if (nose) h.roof(k, [[0.14, 3.10], [0.24, 3.20], [0.45, 3.26], [0.8, 3.28]]);
    if (near) { k.paint(0xc9c8c2, 0.6, 0, SKIN.room); h.patch(k, from, from + straight, 0.36, FOOT, 0.07, true); h.patch(k, from, from + straight, HEAD, 3.0, 0.07, true); if (nose) { h.patch(k, to - straight, to, 0.36, FOOT, 0.07, true); h.patch(k, to - straight, to, HEAD, 3.0, 0.07, true); } }
  }
  if (!nose) for (const e of [1, -1]) k.paint(0x8f9294, 0.6).face([[e * 1.09, 3.10, back], [e * 1.09, 3.10, H - gap], [e * 0.95, 3.22, H - gap], [e * 0.95, 3.22, back]], [e * 0.6, 0.8, 0]).face([[e * 0.95, 3.22, back], [e * 0.95, 3.22, H - gap], [0, 3.28, H - gap], [0, 3.28, back]], [0, 1, 0]);
  // bellows between it and the next, and what is under the floor
  for (const [z, d] of nose ? [[back, -1]] : [[back, -1], [H - gap, 1]]) {
    k.paint(0x1c1d1f, 0.9);
    for (let i = 0; i < (near ? 4 : 1); i++) { const o = near ? i * 0.055 : 0.08, w = near ? (i % 2 ? 1.06 : 1.12) : 1.09; k.box(w * 2, 2.72, near ? 0.05 : 0.24, 0, 1.68, z + d * o); }
  }
  k.paint(DUST, 0.85, 0.2, SKIN.under).box(2.1, 0.16, len - 0.5 - (nose ? 1.2 : 0), 0, 0.30, nose ? -0.6 : 0);
  if (kind !== 'floats') for (const z of nose ? [-0.95, 0.95].map((q) => q - 0.3) : [-0.9, 0.9]) wheels(k, z, 0.30, near);
  // on the roof: boxes for cold air and for the motors; over the middle the arm that takes the current
  k.paint(0x9a9da0, 0.55, 0.2); if (nose) k.box(1.5, 0.30, 2.1, 0, 3.40, -0.9); else if (kind === 'floats') k.box(1.6, 0.26, 2.4, 0, 3.38, 0);
  else {
    k.box(1.4, 0.12, 1.5, 0, 3.32, 0).paint(0x5a5e60, 0.5, 0.7).bar([[0.42, 3.42, -0.55], [0.36, 4.35, 0.62], [0.10, 5.30, -0.40]], 0.024, 0.02, near ? 6 : 4).bar([[-0.42, 3.42, -0.55], [-0.36, 4.35, 0.62], [-0.10, 5.30, -0.40]], 0.024, 0.02, near ? 6 : 4)
      .paint(0x2a2c2e, 0.4, 0.6).bar([[-0.86, 5.38, -0.40], [-0.62, 5.46, -0.40], [0.62, 5.46, -0.40], [0.86, 5.38, -0.40]], 0.018, 0.018, near ? 6 : 4).bar([[-0.10, 5.30, -0.40], [-0.10, 5.46, -0.40]], 0.014, 0.014, 4).bar([[0.10, 5.30, -0.40], [0.10, 5.46, -0.40]], 0.014, 0.014, 4);
  }
  if (nose) {
    const tip = H, y = 0.78;
    for (const e of [1, -1]) {
      // two slim lamps low in the corners, white as it comes and red as it goes
      k.paint(0xe6e9ea, 0.15, 0, SKIN.head).ball(0.17, 0.055, 0.10, e * 0.70, y, tip - 0.15, near ? 12 : 6).paint(0x7a0f0c, 0.2, 0, SKIN.tail).ball(0.10, 0.05, 0.09, e * 0.96, y - 0.01, tip - 0.35, near ? 12 : 6);
      if (near) k.paint(BLACK, 0.4).bar([[e * 1.12, 2.35, tip - 1.15], [e * 1.34, 2.30, tip - 1.0], [e * 1.36, 2.02, tip - 0.98]], 0.018, 0.018, 6).box(0.13, 0.34, 0.07, e * 1.37, 1.98, tip - 0.98);
    }
    k.paint(0xffffff, 0.3, 0, SKIN.line).box(1.3, 0.17, 0.03, 0, 2.74, tip - 1.555, -0.80).paint(0x1c1d1f, 0.7).box(1.6, 0.14, 0.3, 0, 0.32, tip - 0.32);
  }
  if (!near) return;
  const a = -H + 0.2, b = nose ? H - 1.9 : H - 0.2;
  k.paint(0x4a4c50, 0.8, 0, SKIN.room).face([[-1.1, 0.38, a], [1.1, 0.38, a], [1.1, 0.38, b], [-1.1, 0.38, b]], [0, 1, 0]).paint(0xdad9d3, 0.6, 0, SKIN.room).face([[-1.05, 2.78, a], [1.05, 2.78, a], [1.05, 2.78, b], [-1.05, 2.78, b]], [0, -1, 0]);
  k.paint(0xffffff, 0.4, 0, SKIN.tube); for (const e of [1, -1]) k.box(0.12, 0.02, b - a - 0.3, e * 0.55, 2.77, (a + b) / 2);
  if (nose) { k.paint(0x2a2c30, 0.6, 0, SKIN.room).face([[-1.1, 0.38, b], [1.1, 0.38, b], [1.1, 2.78, b], [-1.1, 2.78, b]], [0, 0, -1]); }
  let id = Math.round(len * 10);
  const rows = Math.floor((b - a) / 0.85);
  for (const e of [1, -1]) for (let i = 0; i < rows; i++) {
    const z = a + 0.5 + i * 0.85, look = i % 2 ? -1 : 1;
    if (kind === 'floats' && Math.abs(z) < 0.95) { rider(k, e * 0.35, 0.38, z, 1, ++id, false); continue; }
    k.paint(0x35506e, 0.8, 0, SKIN.room).box(0.80, 0.08, 0.42, e * 0.68, 0.84, z).box(0.80, 0.62, 0.06, e * 0.68, 1.16, z - look * 0.22);
    for (const x of [0.48, 0.88]) rider(k, e * x, 0.88, z, look, ++id);
  }
  k.paint(0xd8b62a, 0.35, 0.2, SKIN.room); for (const z of [-0.7, 0.7]) for (const e of [1, -1]) k.bar([[e * 0.42, 0.38, z], [e * 0.42, 2.78, z]], 0.018, 0.018, 6);
}

export interface Piece { near: THREE.BufferGeometry; glass: THREE.BufferGeometry; far: THREE.BufferGeometry }
/** The pieces one of them is made of: one for the two small ones, three for the modern: a nose, one that floats, and one on wheels. */
export function shapes(m: Make, c: Colours): Piece[] {
  const kinds: ((k: Shell, g: Shell | null) => void)[] = m === 'cable' ? [(k, g) => cable(k, g, c)] : m === 'old' ? [(k, g) => old(k, g, c)]
    : [(k, g) => piece(k, g, c, SIZE.modern[0], 'nose'), (k, g) => piece(k, g, c, SIZE.modern[1], 'floats'), (k, g) => piece(k, g, c, SIZE.modern[2], 'wheels')];
  return kinds.map((draw) => {
    const near = new Shell(8), glass = new Shell(8), far = new Shell(5);
    glass.paint(0xffffff, 0.05);
    draw(near, glass); draw(far, null);
    return { near: near.done(), glass: glass.done(), far: far.done() };
  });
}
