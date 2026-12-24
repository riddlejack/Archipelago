// Boats on a town's river. Where they may go and which kinds there are comes with the world (photocopy/boats.py); here are their shapes, and
// where each is at a moment. That is worked out from the clock alone: no boat remembers anything, and the same second shows the same river.
//
// A way is gone down on the right, round at its end, and back up on the right. Each kind has a track of its own, the big ones next to the
// middle, and all on one track go equally fast a fixed way apart. So nobody has to look out for anybody.
import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, cameraPosition, cos, exp, normalize, positionGeometry, positionWorld, sin, smoothstep, step, texture, varying, vec3, vec4 } from './nodes';
import { Things } from './doings-gear';
import { Soft, gear, type Gear } from './doings-props';
import { noiseTexture } from './noise';
import type { PersonAt } from './people';
import type { Water } from './water';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type V3 = [number, number, number];
type Craft = 'tour' | 'taxi' | 'glass' | 'launch' | 'gondola' | 'waterbus';

export interface BoatsDoc {
  /** the middle of the water, its level, how wide it is where it is narrowest, and how high the lowest bridge stands over it */
  lanes: { line: [number, number][]; level: number; wide: number; clear?: number }[];
  /** what plies there: how many to a kilometre in the busiest hour, the colours of hull and band, and how high it stands over the water */
  kinds: { kind: Craft; each: number; paint: [string, string][]; high: number }[];
  seed: number;
}

/** length, beam, metres a second, and where people sit: across, their feet over the water, along, and which way they face */
interface Class { long: number; beam: number; v: number; seats: [number, number, number, number][]; /** the first of them stands and rows */ rower?: boolean; /** they stand about on deck */ up?: boolean }

const rnd = (i: number, j = 0): number => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
const GLASS = 0x10181c, RAIL = 0xe9e8e2, DARK = 0x17191a, STEEL = 0x8f9498;

// ------------------------------------------------------------------------------------------------ what is aboard

const DECK = 2.30;
/** the excursion boat's upper deck: rows across, with a way through the middle */
const ROWS: [number, number, number, number][] = [];
for (let r = 0; r < 14; r++) for (const s of [-1, 1]) for (let i = 0; i < 5; i++) ROWS.push([s * (0.62 + i * 0.53), DECK, 4.6 - r * 0.92, 0]);
const taken = (l: Class['seats'], share: number): Class['seats'] => l.filter((_, i) => rnd(i, 7) < share);

const CLASS: Record<Craft, Class> = {
  tour: { long: 27, beam: 7.5, v: 2.22, seats: taken(ROWS, 0.44) },
  taxi: { long: 14, beam: 4.2, v: 2.7, seats: [] },
  gondola: { long: 10.85, beam: 1.5, v: 1.15, seats: [[0.12, 0.56, -3.55, 0.12], [-0.24, 0.10, -0.75, 0], [0.24, 0.10, -0.75, 0], [-0.30, 0.10, 0.62, 2.2]], rower: true },
  waterbus: { long: 23.8, beam: 4.3, v: 2.5, seats: [[-1.5, 1.02, 9.6, 0.4], [1.4, 1.02, 9.4, -0.5], [-0.7, 1.02, 9.9, 0], [0.8, 1.02, 10.1, 0.2], [-1.6, 1.02, -9.6, 3.6], [1.5, 1.02, -9.9, 2.6], [0.2, 1.02, -10.4, 3.1]], up: true },
  glass: { long: 24, beam: 5.2, v: 2.22, seats: [] },
  launch: { long: 6.6, beam: 2.4, v: 1.5, seats: [[-0.72, 0.16, 0.7, Math.PI / 2], [-0.72, 0.16, -0.1, Math.PI / 2], [0.72, 0.16, 0.35, -Math.PI / 2], [0.72, 0.16, -0.75, -Math.PI / 2], [0.35, 0.16, -1.75, 0], [-0.4, 0.16, -1.75, 0]] },
};

const SKIN = [0xd9ab8b, 0xc48f6b, 0xe3bb9c, 0x8a5a3c, 0x5e3b27, 0xcf9d7c], HAIR = [0x2a1d14, 0x14100d, 0x5b3d22, 0x8a6a3c, 0x9a958c, 0x3a2a1c], CLOTH = [0xe8e6e0, 0x2c3f5f, 0x9b2f2c, 0x4d6a4a, 0x1d2024, 0x7f8fa3, 0xc9a646, 0x6d4a6a, 0x3b6f94, 0xb9b2a4, 0xd98f7a], LEGS = [0x2a3550, 0x1c1e22, 0x8f8468, 0x4a5a78, 0xb8ae98];
/** Somebody sitting, for as long as they are too far off to be one of the world's own people (person-kit.ts). */
function sitter(k: Soft, near: boolean, [x, y, z, yaw]: Class['seats'][number], i: number): void {
  const s = Math.sin(yaw), c = Math.cos(yaw), at = (a: number, b: number, d: number): V3 => [x + a * c + d * s, y + b, z - a * s + d * c], n = near ? 7 : 4, of = (l: number[], j: number): number => l[Math.floor(rnd(i, j) * l.length)], tall = 0.95 + rnd(i, 3) * 0.12;
  const head = 1.21 * tall, look = (rnd(i, 4) - 0.5) * 0.05;
  k.own(of(CLOTH, 11), 0.9).ball(near ? 0.2 : 0.21, 0.31, near ? 0.135 : 0.19, ...at(0, 0.80 * tall, -0.02), n);
  k.own(of(SKIN, 12), 0.6).ball(0.078, 0.112, 0.092, ...at(look, head, 0.02), n);
  k.own(of(HAIR, 13), 0.8).ball(0.088, 0.095, 0.1, ...at(look, head + 0.04, -0.015), n);
  if (!near) { k.own(of(LEGS, 14), 0.9).bar([at(0, 0.50, 0), at(0, 0.50, 0.42), at(0, 0.05, 0.45)], 0.12, 0.1, 3); return; }
  for (const e of [-1, 1]) {
    k.own(of(LEGS, 14), 0.9).bar([at(e * 0.09, 0.53, -0.02), at(e * 0.11, 0.53, 0.42), at(e * 0.10, 0.06, 0.46)], 0.082, 0.05, 6);
    k.own(rnd(i, 15) < 0.6 ? of(SKIN, 12) : of(CLOTH, 11), 0.8).bar([at(e * 0.19, 1.00 * tall, -0.02), at(e * 0.25, 0.75, 0.08), at(e * 0.09, 0.62, 0.30)], 0.05, 0.034, 5);
  }
}

// ------------------------------------------------------------------------------------------------ the shapes. +z is forward, y = 0 the water

/** Half a hull's beam at t from stern to bow: square behind, round before. */
const plan = (half: number, from: number, sharp = 2.2) => (t: number): number => half * (t < from ? 1 - 0.05 * (1 - t / from) ** 2 : Math.max(0.0004, 1 - ((t - from) / (1 - from)) ** sharp) ** 0.62);
/** A strip of a hull's two sides between two heights, leaning out as it rises. */
function side(k: Soft, near: boolean, long: number, w: (t: number) => number, lo: (t: number) => number, hi: (t: number) => number, out = 0, flare = 0): void {
  const nv = near ? 34 : 12;
  for (const s of [-1, 1]) k.skin(1, nv, (u, v) => [v === 1 ? 0 : s * Math.max(0, w(v) + out - (1 - u) * flare * (1 + v * 2)), lo(v) + (hi(v) - lo(v)) * u, (v - 0.5) * long + (v > 0.9 ? out : 0)]);
  k.skin(1, 1, (u, v) => [(v * 2 - 1) * (w(0) + out - (1 - u) * flare), lo(0) + (hi(0) - lo(0)) * u, -long / 2 - out]);
}
/** What lies flat between them. */
const lid = (k: Soft, near: boolean, long: number, w: (t: number) => number, y: (t: number) => number, from = 0, to = 1): Soft => k.skin(2, near ? 24 : 8, (u, v) => { const t = from + v * (to - from); return [(u * 2 - 1) * w(t), y(t), (t - 0.5) * long]; });
/** A rail on posts along a way. */
function rail(k: Soft, near: boolean, pts: V3[], high: number, bars: number, each: number): void {
  const n = near ? 5 : 3;
  for (let b = 1; b <= bars; b++) k.bar(pts.map(([x, y, z]): V3 => [x, y + (high * b) / bars, z]), b === bars ? 0.024 : 0.014, undefined, n);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], q = pts[i], m = Math.max(1, Math.round(Math.hypot(q[0] - a[0], q[2] - a[2]) / each));
    for (let j = i > 1 ? 1 : 0; j <= m; j++) { const f = j / m, x = a[0] + (q[0] - a[0]) * f, y = a[1] + (q[1] - a[1]) * f, z = a[2] + (q[2] - a[2]) * f; k.bar([[x, y, z], [x, y + high, z]], 0.018, undefined, n); }
  }
}
/** A cabin with straight sides: a sill, dark glass between posts, and a head. */
function cabin(k: Soft, near: boolean, w: number, z0: number, z1: number, y: [foot: number, sill: number, head: number, top: number], each: number, paint: () => void, post = 0.09): void {
  const zm = (z0 + z1) / 2, l = z1 - z0;
  paint();
  k.box(w * 2, y[1] - y[0], l, 0, (y[0] + y[1]) / 2, zm).box(w * 2, y[3] - y[2], l, 0, (y[2] + y[3]) / 2, zm);
  k.own(GLASS, 0.06, 0.35).box(w * 2 - 0.09, y[2] - y[1], l - 0.09, 0, (y[1] + y[2]) / 2, zm);
  paint();
  const n = Math.max(1, Math.round(l / each)), m = Math.max(1, Math.round((w * 2) / each)), h = y[2] - y[1], ym = (y[1] + y[2]) / 2;
  for (let i = 0; i <= n; i++) for (const s of [-1, 1]) k.box(0.05, h, post, s * (w - 0.025), ym, z0 + post / 2 + ((l - post) * i) / n);
  for (let i = 1; i < m; i++) for (const z of [z0 + 0.025, z1 - 0.025]) k.box(post, h, 0.05, -w + (2 * w * i) / m, ym, z);
}

export const SHAPES: Record<Craft | `${Craft}-aboard`, () => Gear> = {
  /** open above, glazed below: 27 m */
  tour: () => gear((k, near) => {
    const L = 27, w = plan(3.62, 0.66), top = (t: number): number => 0.98 + 0.5 * Math.max(0, t - 0.6) ** 1.6 * 2;
    k.dye(0xffffff, 0.35); side(k, near, L, w, () => -0.45, top, 0, 0.18);
    k.dye2(0xffffff, 0.35); side(k, near, L, (t) => w(t) - 0.03, () => 0.16, (t) => 0.56 + (top(t) - 0.98) * 0.5, 0.045, 0.06);
    k.own(DARK, 0.8); side(k, near, L, w, (t) => top(t) - 0.13, (t) => top(t) - 0.02, 0.07);
    k.own(0x6f7376, 0.85); lid(k, near, L, w, (t) => top(t) - 0.03);
    const white = (): void => { k.dye(0xffffff, 0.4); };
    cabin(k, near, 3.12, -11.6, 6.4, [0.9, 1.22, 2.02, 2.2], 1.5, white, 0.12);
    // the upper deck, its edge, and what stands on it
    white(); k.box(6.96, 0.13, 19.6, 0, DECK - 0.075, -3.0);
    k.own(0x7b4136, 0.8).box(6.7, 0.02, 19.4, 0, DECK, -3.0);
    k.own(RAIL, 0.4); rail(k, near, [[-3.4, DECK, 6.7], [-3.4, DECK, -12.7], [3.4, DECK, -12.7], [3.4, DECK, 6.7], [1.9, DECK, 6.7]], 0.98, near ? 4 : 2, 1.5); rail(k, near, [[-3.4, DECK, 6.7], [-1.9, DECK, 6.7]], 0.98, near ? 4 : 2, 1.5);
    for (const [x, y, z] of ROWS) { k.own(0xc9d2d6, 0.55); if (near) k.box(0.44, 0.035, 0.42, x, y + 0.44, z - 0.02).box(0.44, 0.40, 0.035, x, y + 0.70, z - 0.25, -0.16).own(STEEL, 0.5, 0.5).box(0.035, 0.42, 0.3, x, y + 0.21, z - 0.04); else if (x > 0 ? x < 0.7 : x > -0.7) k.box(2.6, 0.035, 0.42, x + Math.sign(x) * 1.06, y + 0.44, z - 0.02).box(2.6, 0.40, 0.035, x + Math.sign(x) * 1.06, y + 0.70, z - 0.25, -0.16); }
    // a sheet over the last rows
    for (const x of [-3.25, 3.25]) for (const z of [-12.5, -9.4]) k.own(RAIL, 0.4).bar([[x, DECK, z], [x, 3.72, z]], 0.03, undefined, near ? 6 : 3);
    k.own(0xf0eee8, 0.7).box(6.8, 0.07, 3.6, 0, 3.74, -10.95);
    // the wheelhouse, low before the seats, so that they see over it
    cabin(k, near, 1.7, 6.3, 8.7, [1.0, 2.35, 3.38, 3.52], 0.85, white);
    white(); k.box(3.7, 0.08, 2.9, 0, 3.56, 7.5);
    k.own(STEEL, 0.4, 0.6).bar([[0, 3.6, 6.8], [0, 3.88, 6.8]], 0.03, undefined, 5).paint(0xfff1cf, 0.4, 0, 4).ball(0.05, 0.05, 0.05, 0, 3.86, 6.8, 6);
    // the foredeck
    k.own(RAIL, 0.4); const bow: V3[] = []; for (let i = 0; i <= 12; i++) { const t = 0.80 + 0.185 * Math.sin((i / 12) * Math.PI), s = i < 6 ? -1 : i > 6 ? 1 : 0; bow.push([s * (w(t) - 0.12), top(t) - 0.03, (t - 0.5) * L]); } rail(k, near, bow, 0.95, near ? 3 : 2, 1.2);
    for (const x of [-0.9, 0.9]) k.own(DARK, 0.5, 0.4).box(0.12, 0.26, 0.4, x, 1.24, 10.4);
    if (near) {
      for (const s of [-1, 1]) { for (let i = 0; i < 6; i++) k.own(DARK, 0.85).bar([[s * 3.72, 0.95, -10 + i * 3.4], [s * 3.74, 0.35, -10 + i * 3.4]], 0.12, 0.12, 8); k.own(0xd2502a, 0.6).ring(0.3, 0.06, s * 3.46, DECK + 0.5, -7.9, 16, Math.PI * 2, Math.PI / 2, 6); }
      for (let i = 0; i < 5; i++) k.paint(0xffe3b0, 0.4, 0, 4).box(0.5, 0.03, 0.12, 0, 1.98, -9.5 + i * 3.6);
    }
  }, 90, 1500, 2, 14.2, 70),
  'tour-aboard': () => gear((k, near) => { CLASS.tour.seats.forEach((q, i) => sitter(k, near, q, i)); }, 60, 420, 3, 11, 30),

  /** a long low cabin, open behind: 14 m */
  taxi: () => gear((k, near) => {
    const L = 14, w = plan(2.02, 0.6, 1.9), top = (t: number): number => 0.92 + 0.42 * Math.max(0, t - 0.5) ** 1.5 * 2;
    k.dye2(0xffffff, 0.45); side(k, near, L, w, () => -0.35, (t) => top(t) - 0.42, 0, 0.12);
    k.dye(0xffffff, 0.35); side(k, near, L, w, (t) => top(t) - 0.42, top, 0.03);
    k.dye2(0xffffff, 0.7); side(k, near, L, w, (t) => top(t) - 0.09, (t) => top(t), 0.07);
    k.own(0x5c6063, 0.85); lid(k, near, L, w, (t) => top(t) - 0.03);
    const y = (): void => { k.dye(0xffffff, 0.38); };
    cabin(k, near, 1.74, -3.4, 3.2, [0.85, 1.32, 2.12, 2.3], 1.1, y);
    y(); k.box(3.7, 0.07, 9.2, 0, 2.33, -1.9);
    cabin(k, near, 1.3, 3.1, 4.7, [0.9, 1.62, 2.42, 2.55], 0.8, y);
    y(); k.box(2.8, 0.07, 1.9, 0, 2.58, 3.9);
    for (const x of [-1.7, 1.7]) k.dye2(0xffffff, 0.5).bar([[x, 0.9, -6.3], [x, 2.3, -6.3]], 0.035, undefined, near ? 6 : 3);
    k.dye(0xffffff, 0.4); rail(k, near, [[-1.8, 0.9, -3.5], [-1.8, 0.9, -6.7], [1.8, 0.9, -6.7], [1.8, 0.9, -3.5]], 0.92, 3, 1.1);
    for (const x of near ? [-1.15, 1.15] : []) k.own(0x2a2c2e, 0.7).box(0.5, 0.42, 2.6, x, 1.1, -5);
    k.own(STEEL, 0.4, 0.6).bar([[0, 2.6, 3.5], [0, 2.88, 3.5]], 0.022, undefined, 5).paint(0xfff1cf, 0.4, 0, 4).ball(0.045, 0.045, 0.045, 0, 2.87, 3.5, 6);
    if (near) for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.own(DARK, 0.85).bar([[s * 2.1, 0.85, -5 + i * 2.6], [s * 2.12, 0.35, -5 + i * 2.6]], 0.1, 0.1, 7);
  }, 70, 1100, 1.3, 7.6, 50),
  'taxi-aboard': () => gear((k) => { k.own(DARK).box(0.01, 0.01, 0.01, 0, 1, 0); }, 1, 1, 1, 1, 0),

  /** glass from the sills up, and over one's head: 24 m */
  glass: () => gear((k, near) => {
    const L = 24, w = plan(2.55, 0.7, 2), top = (t: number): number => 0.82 + 0.4 * Math.max(0, t - 0.6) ** 1.5 * 2;
    k.dye(0xffffff, 0.35); side(k, near, L, w, () => -0.4, top, 0, 0.14);
    k.dye2(0xffffff, 0.4); side(k, near, L, (t) => w(t) - 0.02, (t) => top(t) - 0.3, (t) => top(t) - 0.08, 0.05);
    k.own(0x6a5136, 0.8); lid(k, near, L, w, (t) => top(t) - 0.03);
    const p = (): void => { k.dye(0xffffff, 0.4); };
    // sides that lean in, and a roof mostly of glass
    const z0 = -8.6, z1 = 6.4, l = z1 - z0, n = near ? 12 : 6, sec: [number, number][] = [[2.3, 0.8], [2.26, 1.12], [1.98, 2.02], [1.5, 2.3], [0, 2.42]];
    const face = (a: number, b: number, za: number, zb: number, out: number): void => { for (const s of [-1, 1]) k.skin(1, 1, (u, v) => { const A = sec[a], B = sec[b]; return [s * (A[0] + (B[0] - A[0]) * u + (a < 3 ? out : 0)), A[1] + (B[1] - A[1]) * u + (a > 1 ? out : 0), za + (zb - za) * v]; }); };
    p(); face(0, 1, z0, z1, 0);
    k.own(GLASS, 0.05, 0.35); face(1, 2, z0, z1, 0); face(2, 3, z0, z1, 0);
    p(); face(3, 4, z0, z1, 0.02);
    for (let i = 0; i <= n; i++) { const z = z0 + (l * i) / n; face(1, 2, z - 0.05, z + 0.05, 0.025); face(2, 3, z - 0.05, z + 0.05, 0.025); }
    for (const z of [z0, z1]) { k.own(GLASS, 0.05, 0.35).skin(8, 1, (u, v) => { const x = (u * 2 - 1) * 2.2, h = Math.abs(x) < 1.5 ? 2.38 : 2.3 - (Math.abs(x) - 1.5) * 0.9; return [x, 0.85 + (h - 0.85) * v, z]; }); }
    k.own(RAIL, 0.4); const bow: V3[] = []; for (let i = 0; i <= 10; i++) { const t = 0.80 + 0.18 * Math.sin((i / 10) * Math.PI), s = i < 5 ? -1 : i > 5 ? 1 : 0; bow.push([s * (w(t) - 0.1), top(t) - 0.03, (t - 0.5) * L]); } rail(k, near, bow, 0.8, 2, 1.2);
    rail(k, near, [[-2.3, 0.8, -8.8], [-2.3, 0.8, -11.6], [2.3, 0.8, -11.6], [2.3, 0.8, -8.8]], 0.85, 2, 1.2);
    for (let i = 0; i < 5; i++) k.paint(0xffe3b0, 0.4, 0, 4).box(0.4, 0.03, 0.1, 0, 2.2, -7 + i * 3);
  }, 80, 1300, 1.4, 12.6, 60),
  'glass-aboard': () => gear((k) => { k.own(DARK).box(0.01, 0.01, 0.01, 0, 1, 0); }, 1, 1, 1, 1, 0),

  /** half a dozen people under a sheet, and a motor one does not hear: 6.6 m */
  launch: () => gear((k, near) => {
    const L = 6.6, w = plan(1.18, 0.62, 2), top = (t: number): number => 0.62 + 0.28 * Math.max(0, t - 0.5) ** 1.5 * 2;
    k.dye(0xffffff, 0.35); side(k, near, L, w, () => -0.2, top, 0, 0.07);
    k.dye2(0xffffff, 0.5); side(k, near, L, w, (t) => top(t) - 0.12, top, 0.03);
    k.own(0x8d8a82, 0.8); side(k, near, L, (t) => Math.max(0, w(t) - 0.16), () => 0.14, top, 0);
    lid(k, near, L, (t) => Math.max(0, w(t) - 0.17), () => 0.15, 0.02, 0.8);
    k.dye(0xffffff, 0.4); lid(k, near, L, w, (t) => top(t), 0.72, 1);
    k.own(0xd8d2c4, 0.7); for (const s of [-1, 1]) k.box(0.42, 0.42, 2.7, s * 0.82, 0.37, -0.1); k.box(1.9, 0.42, 0.5, 0, 0.37, -2.0).box(1.9, 0.42, 0.1, 0, 0.75, -2.28);
    k.own(0x5a3c26, 0.5).box(0.6, 0.62, 0.35, 0.45, 0.5, 1.35);
    k.own(STEEL, 0.3, 0.7); for (const x of [-1.02, 1.02]) for (const z of [-2.3, 1.5]) k.bar([[x, 0.6, z], [x * 0.96, 2.06, z]], 0.02, undefined, near ? 6 : 3);
    k.dye2(0xffffff, 0.85).skin(near ? 8 : 4, 2, (u, v) => { const x = (u * 2 - 1); return [x * 1.12, 2.2 - 0.14 * x * x, -2.5 + v * 4.3]; });
    if (near) k.own(GLASS, 0.05, 0.35).box(1.5, 0.34, 0.02, 0, 1.0, 1.66, -0.4).paint(0xfff1cf, 0.4, 0, 4).ball(0.04, 0.04, 0.04, 0, 2.22, 1.7, 6);
  }, 55, 700, 1, 3.8, 45),
  /** Black, as the law has had it since 1609, longer on its left side than on its right; it touches the water only in its middle third. 10.85 m */
  gondola: () => gear((k, near) => {
    const L = 10.85, e = (t: number): number => Math.abs(2 * t - 1), w = (t: number): number => 0.71 * Math.max(0.03, 1 - e(t) ** 2.5) ** 0.8, bow = (t: number): number => (t > 0.5 ? 1 : 0.86);
    const top = (t: number): number => 0.44 + 0.98 * bow(t) * e(t) ** 4.2, foot = (t: number): number => -0.16 + 1.12 * bow(t) * e(t) ** 3.4;
    k.dye(0xffffff, 0.16, 0.05); side(k, near, L, w, foot, top, 0, 0.16);
    k.own(0x1a1a1c, 0.25); side(k, near, L, w, (t) => top(t) - 0.05, top, 0.025);
    k.own(0x141416, 0.4); lid(k, near, L, w, (t) => top(t) - 0.015, 0.70, 0.985); lid(k, near, L, w, (t) => top(t) - 0.015, 0.015, 0.235); // its two decks
    k.own(0x3a2418, 0.7); side(k, near, L, (t) => (e(t) < 0.5 ? Math.max(0, w(t) - 0.24) : 0), (t) => (e(t) < 0.5 ? 0.08 : top(t) - 0.03), (t) => top(t) - 0.02, 0); lid(k, near, L, (t) => Math.max(0, w(t) - 0.22), () => 0.09, 0.26, 0.74);
    // where they sit: a broad seat with a curved back, two stools before it, brass at the sides, a carpet
    k.dye2(0xffffff, 0.75).box(1.02, 0.36, 0.52, 0, 0.25, -0.86).box(0.34, 0.30, 0.34, -0.30, 0.22, 0.62);
    k.own(0x0e0e10, 0.2).skin(near ? 10 : 5, 1, (u, v) => { const x = (u * 2 - 1) * 0.60; return [x, 0.40 + v * (0.62 - 0.5 * x * x), -1.12 - v * 0.10 + 0.22 * x * x]; });
    k.dye2(0xffffff, 0.8).skin(near ? 10 : 5, 1, (u, v) => { const x = (u * 2 - 1) * 0.54; return [x, 0.44 + v * (0.48 - 0.5 * x * x), -1.09 - v * 0.08 + 0.22 * x * x]; });
    k.dye2(0xffffff, 0.9).box(0.8, 0.012, 2.4, 0, 0.085, 0.9);
    for (const s of near ? [-1, 1] : []) k.own(0xc79a3c, 0.25, 0.9).ball(0.03, 0.06, 0.10, s * 0.62, 0.58, 0.02, 7).bar([[s * 0.62, 0.42, 0.1], [s * 0.62, 0.56, 0.05]], 0.012, undefined, 5);
    // the iron at the bow: a blade bent like an S, six teeth forward for the quarters of the town, one back for the Giudecca
    k.own(0xc9ced2, 0.22, 0.95).bar([[0, 0.72, 5.28], [0, 1.05, 5.44], [0, 1.36, 5.50], [0, 1.60, 5.42], [0, 1.72, 5.24]], near ? 0.045 : 0.06, undefined, near ? 6 : 4).box(0.03, 0.16, 0.30, 0, 1.68, 5.42);
    if (near) { for (let i = 0; i < 6; i++) k.box(0.022, 0.05, 0.20, 0, 0.84 + i * 0.105, 5.53 + 0.02 * Math.sin(i)); k.box(0.022, 0.05, 0.18, 0, 1.12, 5.33); }
    k.own(0xc9ced2, 0.3, 0.9).bar([[0, 1.14, -5.30], [0, 1.36, -5.42]], 0.03, undefined, 5);
    // the forked post the oar turns in, on the right, and the oar down into the water
    k.own(0x5a3820, 0.45).bar([[0.60, 0.46, -2.45], [0.70, 0.78, -2.50], [0.62, 0.98, -2.44]], 0.045, 0.03, near ? 7 : 4);
    k.own(0xb78a55, 0.5).bar([[0.18, 1.62, -3.05], [0.66, 0.92, -2.46], [1.72, -0.62, -1.25]], 0.026, undefined, near ? 6 : 3).box(0.05, 0.5, 0.15, 1.44, -0.22, -1.56, 0.5);
  }, 60, 900, 1, 5.8, 60),
  'gondola-aboard': () => gear((k, near) => {
    CLASS.gondola.seats.slice(1).forEach((q, i) => sitter(k, near, q, i + 57));
    // the one who rows: a striped shirt, a straw hat with its ribbon
    const y = 0.56, z = -3.55, n = near ? 8 : 4;
    k.own(0x16181d, 0.9); for (const s of [-1, 1]) k.bar([[s * 0.10, y + 0.88, z], [s * 0.12, y + 0.45, z + s * 0.08], [s * 0.12, y + 0.04, z + s * 0.14]], 0.085, 0.055, near ? 6 : 3);
    for (let i = 0; i < (near ? 6 : 2); i++) { const m = near ? 6 : 2; k.own(i % 2 ? 0x1b2745 : 0xeceae4, 0.9).ball(0.19, 0.62 / m, 0.125, 0, y + 0.92 + (i + 0.5) * (0.56 / m), z + 0.02, n); }
    k.own(SKIN[0], 0.6).ball(0.08, 0.115, 0.095, 0, y + 1.60, z + 0.05, n).own(0xd9bd7a, 0.85).ball(0.19, 0.022, 0.19, 0, y + 1.68, z + 0.04, n).ball(0.10, 0.08, 0.105, 0, y + 1.72, z + 0.04, n).own(0x7c1420, 0.8).ball(0.108, 0.025, 0.112, 0, y + 1.695, z + 0.04, n);
    k.own(SKIN[0], 0.7); for (const s of [-1, 1]) k.bar([[s * 0.19, y + 1.40, z + 0.02], [s * 0.20 + 0.06, y + 1.16, z + 0.22], [0.18 + s * 0.07, y + 1.08 + s * 0.05, z + 0.48]], 0.045, 0.03, near ? 6 : 3);
  }, 60, 420, 1, 4, 30),

  /** Venice's bus: cream, a black line, windows all along, open in the middle where one gets on and at both ends: 23.8 m */
  waterbus: () => gear((k, near) => {
    const L = 23.8, w = plan(2.12, 0.74, 2.1), top = (t: number): number => 1.02 + 0.55 * Math.max(0, t - 0.7) ** 1.5 * 3;
    k.dye2(0xffffff, 0.5); side(k, near, L, w, () => -0.45, () => 0.34, 0, 0.1);
    k.dye(0xffffff, 0.42); side(k, near, L, w, () => 0.34, top, 0.01);
    k.dye2(0xffffff, 0.5); side(k, near, L, w, (t) => top(t) - 0.20, (t) => top(t) - 0.09, 0.05);
    k.own(0x74777a, 0.85); lid(k, near, L, w, (t) => top(t) - 0.03);
    const cream = (): void => { k.own(0xe9e2cf, 0.45); };
    cabin(k, near, 1.95, 1.9, 8.1, [0.98, 1.62, 2.55, 2.92], 1.25, cream);
    cabin(k, near, 1.95, -8.2, -1.5, [0.98, 1.62, 2.55, 2.92], 1.25, cream);
    cream(); k.box(4.1, 0.08, 17.8, 0, 2.96, 0).box(3.9, 0.05, 17.4, 0, 3.02, 0);
    cabin(k, near, 1.0, 6.0, 8.0, [2.9, 3.02, 3.62, 3.74], 0.7, cream); // who steers looks out over the roof
    k.own(STEEL, 0.4, 0.6); for (const s of [-1, 1]) for (const z of [-1.4, 0.2, 1.8]) k.bar([[s * 1.95, 1, z], [s * 1.95, 2.94, z]], 0.03, undefined, near ? 6 : 3);
    k.own(0xf2c21a, 0.5); for (const s of [-1, 1]) k.box(0.04, 0.44, 0.62, s * 2.0, 2.55, 2.4).box(0.05, 0.10, 2.9, s * 2.08, 1.06, 0.2);
    k.own(0x15171a, 0.6); for (const s of [-1, 1]) k.box(0.05, 0.28, 0.12, s * 2.02, 2.55, 2.4); // the line's number
    k.own(RAIL, 0.4); rail(k, near, [[-1.85, 1, -8.4], [-1.85, 1, -11.4], [1.85, 1, -11.4], [1.85, 1, -8.4]], 0.95, 3, 1.1);
    const bow: V3[] = []; for (let i = 0; i <= 10; i++) { const t = 0.86 + 0.125 * Math.sin((i / 10) * Math.PI), s = i < 5 ? -1 : i > 5 ? 1 : 0; bow.push([s * (w(t) - 0.12), top(t) - 0.03, (t - 0.5) * L]); } rail(k, near, bow, 0.92, 3, 1.1);
    if (near) {
      for (const s of [-1, 1]) for (let i = 0; i < 5; i++) k.own(DARK, 0.85).bar([[s * 2.2, 0.9, -8 + i * 3.7], [s * 2.22, 0.3, -8 + i * 3.7]], 0.12, 0.12, 8);
      k.own(0xd2502a, 0.6).ring(0.3, 0.06, 0, 3.4, 5.6); for (let i = 0; i < 5; i++) k.paint(0xffe3b0, 0.4, 0, 4).box(0.5, 0.03, 0.12, 0, 2.86, -7.5 + i * 3.4);
    }
  }, 80, 1300, 1.8, 12.5, 60),
  'waterbus-aboard': () => gear((k, near) => CLASS.waterbus.seats.forEach(([x, y, z, a], i) => sitter(k, near, [x, y + 0.38, z, a], i + 71)), 60, 420, 1.6, 12, 30),

  'launch-aboard': () => gear((k, near) => CLASS.launch.seats.forEach((q, i) => sitter(k, near, q, i + 31)), 60, 300, 1, 3, 30),
};

// ------------------------------------------------------------------------------------------------ the water behind them

/** Froth a hull leaves: a low wave from its bow to either side, and the churn of its screw. It lies on the water, and stays where it was made. */
function wakeMaterial(): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, metalness: 0, roughness: 0.85 });
  const A = attribute('at', 'vec4') as N, B = attribute('craft', 'vec4') as N, P = positionGeometry as N, c = cos(A.w), s = sin(A.w);
  const x = P.x.mul(B.y.mul(0.5).add(P.z.mul(B.x).mul(0.62)).add(1.2)), z = B.x.mul(0.5).sub(P.z.mul(B.x).mul(2.9));
  const w = A.xyz.add(vec3(x.mul(c).add(z.mul(s)), 0.03, z.mul(c).sub(x.mul(s))));
  m.positionNode = w.add(normalize(cameraPosition.sub(w)).mul(0.05)); // (a hair nearer than the water)
  m.normalNode = null;
  const q = varying(vec4(x, z, B.x, B.y)) as N;
  m.colorNode = Fn(() => {
    const at = positionWorld.xz, fine = texture(noiseTexture(), at.div(3.1)).r, big = texture(noiseTexture(), at.div(13)).g, bow = q.z.mul(0.46).sub(q.y).toVar(), stern = q.z.mul(-0.47).sub(q.y).toVar();
    // from the bow outward, by the angle such a boat's waves keep
    const arm = abs(q.x).sub(q.w.mul(0.5).mul(smoothstep(0, 3.5, bow))).sub(bow.max(0).mul(0.16)), crest = exp(arm.mul(arm).mul(-1.6)).mul(smoothstep(0, 1.5, bow)).mul(exp(bow.mul(-2.2).div(q.z)));
    const churn = exp(q.x.div(q.w.mul(0.30).add(stern.max(0).mul(0.05))).pow(2).negate()).mul(smoothstep(-0.5, 1.5, stern)).mul(exp(stern.max(0).mul(-1.6).div(q.z)));
    const a = crest.mul(0.55).add(churn.mul(0.75)).mul(smoothstep(0.38, 0.72, fine.mul(0.6).add(big.mul(0.5)))).mul(step(0, bow));
    return vec4(vec3(0.62, 0.68, 0.67), a.mul(0.55).clamp(0, 0.5));
  })();
  return m;
}
const MOST = 48;
function wakeMesh(): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry(), p: number[] = [], ix: number[] = [], U = 8, V = 14;
  for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) p.push((i / U) * 2 - 1, 0, j / V);
  for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i, b = a + U + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(ix);
  const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(MOST * 8), 8, 1).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedInterleavedBuffer;
  g.setAttribute('at', new THREE.InterleavedBufferAttribute(buf, 4, 0)); g.setAttribute('craft', new THREE.InterleavedBufferAttribute(buf, 4, 4));
  g.instanceCount = 0;
  const m = new THREE.Mesh(g, wakeMaterial());
  m.frustumCulled = false; m.receiveShadow = true; m.visible = false; m.renderOrder = 6; // after the water (water.ts)
  return m;
}

// ------------------------------------------------------------------------------------------------ where they are

interface Lane { x: Float64Array; z: Float64Array; y: Float64Array; s: Float64Array; len: number }
interface Boat { lane: Lane; kind: Craft; /** metres right of the middle */ off: number; /** where on its round at no time at all, metres */ from: number; round: number; one: number; two: number; luck: number; seed: number }
interface Spot { x: number; y: number; z: number }

const spot = (l: Lane, s: number, o: Spot): Spot => {
  const v = Math.max(0, Math.min(l.len, s));
  let a = 0, b = l.s.length - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (l.s[m] <= v) a = m; else b = m; }
  const f = (v - l.s[a]) / Math.max(1e-6, l.s[b] - l.s[a]);
  o.x = l.x[a] + (l.x[b] - l.x[a]) * f; o.y = l.y[a] + (l.y[b] - l.y[a]) * f; o.z = l.z[a] + (l.z[b] - l.z[a]) * f;
  return o;
};

const A: Spot = { x: 0, y: 0, z: 0 }, B: Spot = { x: 0, y: 0, z: 0 }, F: Spot = { x: 0, y: 0, z: 0 }, K: Spot = { x: 0, y: 0, z: 0 }, Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ');
/** The share of boats that are out, by the hour. */
const OUT: [number, number][] = [[8.5, 0], [10, 0.5], [12, 1], [18, 1], [20, 0.8], [22, 0.35], [23, 0]];
const out = (h: number): number => { for (let i = 1; i < OUT.length; i++) if (h < OUT[i][0]) { const [a, u] = OUT[i - 1], [b, v] = OUT[i]; return h < a ? 0 : u + ((v - u) * (h - a)) / (b - a); } return 0; };

export class Boats {
  readonly group = new THREE.Group();
  readonly list: Boat[] = [];
  private readonly things = new Things<keyof typeof SHAPES>(SHAPES);
  private readonly wake = wakeMesh();
  private readonly aboard: PersonAt[] = [];
  private share = 1;

  constructor(doc: BoatsDoc, water: Water | null, hour: number) {
    this.group.add(this.things.group, this.wake);
    this.hour(hour);
    doc.lanes.forEach((l, i) => {
      const lane = this.lane(l, water), high = l.clear ?? 99;
      // from the middle outward, the broadest first; whatever would touch the bank stays at home
      let used = 0;
      for (const k of [...doc.kinds].sort((a, b) => CLASS[b.kind].beam - CLASS[a.kind].beam)) {
        const c = CLASS[k.kind], off = Math.max(used + c.beam / 2 + 1.2, used ? 0 : l.wide * 0.15), n = Math.round((k.each * lane.len) / 1000);
        if (!n || k.high > high - 0.3 || off + c.beam / 2 + 1.5 > l.wide / 2) continue;
        used = off + c.beam / 2;
        const round = 2 * lane.len, key = doc.seed + i * 7919 + c.long * 13;
        for (let j = 0; j < n; j++) {
          const [one, two] = k.paint[Math.floor(rnd(key, j) * k.paint.length)];
          this.list.push({ lane, kind: k.kind, off, from: ((j + 0.55 * rnd(key + 1, j)) / n) * round, round, one: parseInt(one.slice(1), 16), two: parseInt(two.slice(1), 16), luck: ((j * 0.618034 + rnd(key, 99)) % 1), seed: key + j * 31 });
        }
      }
    });
    for (const k of new Set(this.list.map((b) => b.kind))) { this.things.need(k); if (CLASS[k].seats.length) this.things.need(`${k}-aboard`); }
  }

  /** The way with a point every ten metres, and the water's own height there, evened out. */
  private lane(l: BoatsDoc['lanes'][number], water: Water | null): Lane {
    const s0 = [0];
    for (let i = 1; i < l.line.length; i++) s0.push(s0[i - 1] + Math.hypot(l.line[i][0] - l.line[i - 1][0], l.line[i][1] - l.line[i - 1][1]));
    const len = s0[s0.length - 1], n = Math.max(2, Math.round(len / 10) + 1), x = new Float64Array(n), z = new Float64Array(n), y = new Float64Array(n), s = new Float64Array(n), raw: number[] = [];
    for (let i = 0, j = 0; i < n; i++) {
      const v = (len * i) / (n - 1);
      while (j < s0.length - 2 && s0[j + 1] < v) j++;
      const f = Math.min(1, (v - s0[j]) / Math.max(1e-6, s0[j + 1] - s0[j]));
      x[i] = l.line[j][0] + (l.line[j + 1][0] - l.line[j][0]) * f; z[i] = l.line[j][1] + (l.line[j + 1][1] - l.line[j][1]) * f; s[i] = v;
      raw.push(water?.top(x[i], z[i]) ?? l.level);
    }
    for (let i = 0; i < n; i++) { let a = 0, b = 0; for (let j = Math.max(0, i - 1); j <= Math.min(n - 1, i + 1); j++) { a += raw[j]; b++; } y[i] = a / b; }
    return { x, y, z, s, len };
  }

  hour(h: number): void { this.share = out(h); }

  /** Where the middle of the river is that a boat has come to, and itself beside it. */
  private place(b: Boat, along: number, o: Spot): Spot {
    const { lane: l, off, round } = b, r = off * 1.6, u = ((along % round) + round) % round, half = round / 2, back = u > half, v = back ? u - half : u, way = back ? -1 : 1;
    // round at the ends: across from one side to the other while it goes on a little and comes back
    let s = v, lat = off, fromEnd = Math.min(v, half - v);
    if (fromEnd < r) { const a = (1 - fromEnd / r) * (Math.PI / 2); s = v < half / 2 ? r - Math.sin(a) * r : half - r + Math.sin(a) * r; lat = off * Math.cos(a); }
    if (back) s = half - s;
    spot(l, s - 9, A); spot(l, s + 9, B); spot(l, s, o);
    const dx = B.x - A.x, dz = B.z - A.z, d = Math.hypot(dx, dz) || 1;
    o.x += (-dz / d) * lat * way; o.z += (dx / d) * lat * way;
    return o;
  }

  /** `people` gets those aboard who are near enough to be somebody. */
  update(camera: THREE.PerspectiveCamera, time: number, people: PersonAt[] | null): void {
    const T = this.things, e = camera.position, w = (this.wake.geometry as THREE.InstancedBufferGeometry), buf = (w.getAttribute('at') as THREE.InterleavedBufferAttribute).data as THREE.InstancedInterleavedBuffer, a = buf.array as Float32Array;
    let n = 0, sat = 0;
    T.begin(camera);
    for (const b of this.list) {
      if (b.luck >= this.share) continue;
      const c = CLASS[b.kind], at = b.from + time * c.v;
      this.place(b, at + c.long * 0.3, F); this.place(b, at - c.long * 0.3, K);
      const x = (F.x + K.x) / 2, z = (F.z + K.z) / 2, y = (F.y + K.y) / 2, yaw = Math.atan2(F.x - K.x, F.z - K.z), d = Math.hypot(x - e.x, y - e.y, z - e.z);
      E.set(Math.sin(time * 0.71 + b.seed) * 0.05 / c.long, yaw, Math.sin(time * 1.13 + b.seed * 1.7) * 0.03 / c.beam);
      Q.setFromEuler(E);
      const up = y + Math.sin(time * 0.9 + b.seed) * 0.008;
      T.put(b.kind, x, up, z, Q, b.one, b.two);
      const who = c.seats.length;
      if (who && people && d < 48 && sat + who < 70) { this.seat(b, c, x, up, z, yaw, time, sat, people); sat += who; } else if (who) T.put(`${b.kind}-aboard` as keyof typeof SHAPES, x, up, z, Q);
      if (n < MOST && d < 700) a.set([x, y, z, yaw, c.long, c.beam, 0, 0], n++ * 8);
    }
    T.end();
    w.instanceCount = n; this.wake.visible = n > 0;
    if (n) { buf.clearUpdateRanges(); buf.addUpdateRange(0, n * 8); buf.needsUpdate = true; }
  }

  private seat(b: Boat, c: Class, x: number, y: number, z: number, yaw: number, time: number, first: number, to: PersonAt[]): void {
    const s = Math.sin(yaw), k = Math.cos(yaw), ways = ['sit', 'sitLean', 'sitTalkL', 'sitTalkR', 'sitCross', 'sitPhone', 'sit'] as const;
    c.seats.forEach(([sx, sy, sz, turn], i) => {
      const p = (this.aboard[first + i] ??= { x: 0, y: 0, z: 0, yaw: 0, speed: 0, phase: 0, seed: 0, free: true } as PersonAt);
      p.x = x + sx * k + sz * s; p.z = z - sx * s + sz * k; p.y = y + sy; p.yaw = yaw + turn; p.seed = b.seed * 97 + i * 13; p.act = ways[Math.floor(rnd(b.seed, i) * ways.length)]; p.turn = (time / 13 + rnd(i, b.seed)) % 1; p.over = 0;
      if (c.up) p.act = undefined;
      if (c.rower && !i) { p.act = 'sup'; p.turn = (time / 2.6 + rnd(b.seed, 3)) % 1; p.y -= 0.12; }
      to.push(p);
    });
  }
}
