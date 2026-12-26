// What shops put out in front of their doors: crates of fruit, sacks of rice, rails of clothes, buckets of flowers, a board with today's dishes. What it is follows
// from what the shop sells (goods.ts), how much of it from the country. It stands against the wall, beside the door, and leaves the way by free.
import * as THREE from 'three/webgpu';
import type { Buildings } from './facade';
import { SHUT, greeted, lot, rollers } from './openings';
import { Things } from './doings-gear';
import { crate, gear, heap, weave, type Gear, type Soft } from './doings-props';
import { sells } from './goods';
import type { WorldDoc } from './load';
import { hash } from './roads';

const TAU = Math.PI * 2, WHITE = 0xffffff, WOOD = 0x8a6440, STEEL = 0x9a9fa3;
const rnd = (i: number, j = 0): number => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
const FRUIT: [number, number[]][] = [[0.04, [0xd97a16, 0xe58d1e]], [0.045, [0xb01f16, 0xc42a1a]], [0.05, [0x8fae2f, 0x9bb83a]], [0.036, [0xe0c02a, 0xd9b41e]], [0.05, [0x3d6b2a, 0x4a7a30]], [0.045, [0x4a2148, 0x3a1a3a]], [0.05, [0xd8d2b8, 0xc9c09a]], [0.045, [0xc4501e, 0xd9601f]]];
/** clothes on a rail, bolts of cloth, plastic ware */
const DYES = [0x2f3f5f, 0xb23a2a, 0xe0d6c0, 0x3f7a55, 0x8a3f7a, 0x1f2023, 0xc96a2e, 0x6f8fb0, 0xd9a62e, 0x7a6a5a], WORN = [0x23262d, 0x2e3b54, 0x4d5f7a, 0x8b8d8c, 0xd9d4c8, 0x5a5348, 0x7b2f2c, 0xb9a88c, 0x3c4a3c, 0xa8b4bd, 0x1b1b1d, 0xc7b2a6], LOUD = [0xc4231c, 0x1f63b8, 0xe0b01a, 0x2c8a4a, 0xd65a9a, 0xe8e6e0, 0xe8751a];
/** the backs of books, the glaze of cups and pots, picture cards, shoes */
const BINDINGS = [0x7b2f2c, 0x2e3b54, 0xd9d0b8, 0x2f4f3f, 0x1f2023, 0xb0522a, 0xc9a24a, 0x55738a, 0xe6e2d6, 0x6a3a4a, 0x8f8a7c, 0xa8322a], GLAZE = [0xe6e2d8, 0x35566f, 0xb06a42, 0x7f9a86, 0x2b2d30, 0xc9a86a], CARDS = [0x3f6f8a, 0xb0804a, 0x4f7a4a, 0xc9b080, 0x8a4a3a, 0x2f4f6a, 0x8f8a7c], SKIES = [0x7fb0d4, 0xa9c8dc, 0xe0a870, 0x5f94c4, 0xc8d4d8], LEATHER = [0x1b1a1a, 0x4a2c1a, 0x7a4a28, 0x23304a, 0xb9b4aa, 0x6a1f1f, 0x9a8462];
const PETALS = [0xd8386a, 0xf0c02c, 0xf3efe6, 0xc4231c, 0x8a4fb0, 0xf08a4a, 0xe88ab0];

/** A tub or a pail with an open top. */
const tub = (k: Soft, near: boolean, x: number, y: number, z: number, r: number, h: number): Soft => k.turned([[0, y + 0.01], [r * 0.8, y], [r, y + h], [r * 1.06, y + h], [r * 1.06, y + h + 0.012], [r * 0.96, y + h], [r * 0.78, y + 0.03]], x, z, near ? 16 : 7);
/** A plant in leaf: blades that lean out of one spot. */
const leaves = (k: Soft, near: boolean, x: number, y: number, z: number, h: number, wide: number, hues: number[], seed: number): void => {
  for (let i = 0, n = near ? 26 : 9; i < n; i++) {
    const a = rnd(i, seed) * TAU, out = wide * (0.35 + 0.65 * rnd(i + 40, seed)), up = h * (0.55 + 0.45 * rnd(i + 80, seed)), w = near ? 0.035 : 0.075, c = Math.cos(a), s = Math.sin(a);
    k.own(hues[i % hues.length], 0.75).skin(1, near ? 4 : 2, (u, v) => { const e = w * Math.sin(Math.PI * Math.min(1, 0.12 + v * 0.88)) * (u - 0.5) * 2, r = out * v ** 1.4; return [x + c * r - s * e, y + up * (v - 0.25 * v * v * v), z + s * r + c * e]; });
  }
};

/** Crates of bottles in piles: where each stands, how many are in it, and which of two colours it has. */
const stacks = (k: Soft, near: boolean, piles: [number, number, number][]): void => piles.forEach(([x, n, two]) => {
  for (let q = 0; q < n; q++) {
    const y = q * 0.27, own = (q + n) % 4 === 3 ? 1 - two : two;
    if (own) k.dye2(WHITE, 0.5); else k.dye(WHITE, 0.5);
    if (!near) { k.box(0.41, 0.26, 0.31, x, y + 0.13, 0.3); continue; }
    for (const [a, b, w, d] of [[0, 0.15, 0.4, 0.02], [0, -0.15, 0.4, 0.02], [0.2, 0, 0.02, 0.3], [-0.2, 0, 0.02, 0.3]]) k.soft(w, 0.09, d, x + a, y + 0.06, 0.3 + b, 0.006).soft(w, 0.05, d, x + a, y + 0.225, 0.3 + b, 0.006);
    for (const a of [-0.19, 0.19]) for (const b of [-0.14, 0.14]) k.soft(0.03, 0.25, 0.03, x + a, y + 0.125, 0.3 + b, 0.005);
    k.own(two ? 0x5a3a1a : 0x2f4a2a, 0.25);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) k.turned([[0.034, y + 0.02], [0.034, y + 0.17], [0.013, y + 0.22], [0.013, y + 0.262], [0, y + 0.264]], x - 0.14 + i * 0.093, 0.21 + j * 0.09, 8);
  }
});

/** A trestle under a cloth: its top, and the cloth down to `hem` over the ground, in soft folds, with the legs below it. */
const trestle = (k: Soft, near: boolean, hem: number): void => {
  const fold = (u: number, v: number): number => (0.012 * Math.sin(u * 31 + 1.3 * Math.sin(u * 9)) + 0.008 * Math.sin(u * 67)) * v ** 0.7, n = near ? 44 : 5, drop = 0.768 - hem;
  k.own(STEEL, 0.5, 0.6); for (const x of [-0.56, 0.56]) for (const z of [0.18, 0.62]) k.bar([[x, 0, z], [x, 0.75, z]], 0.014, 0.014, near ? 6 : 3);
  k.dye(WHITE, 0.95).soft(1.3, 0.02, 0.56, 0, 0.763, 0.4, 0.006).skin(n, near ? 4 : 1, (u, v) => [(u - 0.5) * 1.302, 0.768 - v * drop, 0.683 + 0.012 * v + fold(u, v)]);
  for (const e of [-1, 1]) k.skin(near ? 18 : 2, near ? 4 : 1, (u, v) => [e * (0.652 + 0.012 * v + fold(u * 0.45 + e, v)), 0.768 - v * drop, 0.4 - e * (u - 0.5) * 0.57 * (1 + 0.04 * v)]);
};

/** Each stands with its back at z 0.1, on the wall's side, and is about 1.3 m wide. */
const WARES = {
  /** fruit and greens in crates on a stand that slopes to the street */
  crates: () => gear((k, near) => {
    k.own(WOOD, 0.85); for (const x of [-0.62, 0.62]) k.soft(0.05, 0.62, 0.05, x, 0.31, 0.16, 0.006).soft(0.05, 0.34, 0.05, x, 0.17, 0.74, 0.006);
    k.soft(1.3, 0.03, 0.04, 0, 0.33, 0.75, 0.005).soft(1.3, 0.03, 0.04, 0, 0.6, 0.16, 0.005);
    for (let i = 0; i < 3; i++) for (const j of [0, 1]) { const [r, h] = FRUIT[(i * 3 + j * 4 + 1) % 8]; crate(k, near, (i - 1) * 0.43, 0.56 - j * 0.20, 0.27 + j * 0.33, 0.41, 0.31, 0.45, i * 2 + j, r, h); }
  }, 20, 130, 0.4, 0.9, 40),
  /** open sacks with their necks rolled down */
  sacks: () => gear((k, near) => {
    ([[-0.45, 0.32, 0.21, 0xd9cfb0], [0.0, 0.30, 0.22, 0xc98a2a], [0.45, 0.33, 0.2, 0x8f5a34], [-0.24, 0.68, 0.18, 0xb8402a], [0.24, 0.67, 0.19, 0xe4dcc4]] as const).forEach(([x, z, r, food], i) => {
      const h = 0.42 - (i > 2 ? 0.1 : 0) + rnd(i) * 0.06, n = near ? 14 : 7;
      k.own([0xb79a6c, 0xe2ddd0, 0xa98a5c][i % 3], 0.97).turned([[r * 0.86, 0], [r * 1.05, h * 0.3], [r, h * 0.8], [r * 0.97, h * 0.94], [r * 1.1, h * 0.98], [r * 1.12, h * 1.04], [r * 0.95, h * 1.05], [r * 0.9, h * 0.9]], x, z, n).own(food, 0.9).turned([[r * 0.92, h * 0.93], [r * 0.55, h * 1.02], [0, h * 1.1]], x, z, n);
    });
  }, 20, 110, 0.3, 0.8, 35),
  /** clothes on a rail with wheels: shirts at one end, trousers and longer things at the other, each as long as it is, on a rail that gives under them */
  rail: () => gear((k, near) => {
    const t = near ? 7 : 4, sag = (x: number): number => 1.5 - 0.022 * (1 - (x / 0.66) ** 2);
    k.own(STEEL, 0.35, 0.8).bar([[-0.66, 0.08, 0.38], [-0.66, 1.5, 0.38], [-0.3, sag(-0.3), 0.38], [0, sag(0), 0.38], [0.3, sag(0.3), 0.38], [0.66, 1.5, 0.38], [0.66, 0.08, 0.38]], 0.013, 0.013, t); for (const x of [-0.66, 0.66]) k.bar([[x, 0.08, 0.14], [x, 0.08, 0.62]], 0.012, 0.012, t);
    const n = near ? 19 : 7;
    for (let i = 0; i < n; i++) {
      // (they hang in bunches, with a gap where one was sold)
      const f = i / (n - 1), x = -0.58 + 1.16 * f + (rnd(i, 2) - 0.5) * 0.035 + (f > 0.55 ? 0.03 : -0.02), kind = f < 0.42 ? 0 : f < 0.68 ? 1 : 2, top = sag(x) - 0.05, turn = (rnd(i, 5) - 0.5) * 0.5;
      const long = kind === 0 ? 0.6 + 0.14 * rnd(i, 3) : kind === 1 ? 0.92 + 0.1 * rnd(i, 3) : 0.86 + 0.36 * rnd(i, 3), wide = kind === 0 ? 0.2 + 0.05 * rnd(i, 4) : kind === 1 ? 0.12 + 0.03 * rnd(i, 4) : 0.19 + 0.05 * rnd(i, 4);
      if (i % 6 === 1) k.dye(WHITE, 0.95); else if (i % 6 === 4) k.dye2(WHITE, 0.95); else k.own(WORN[Math.floor(rnd(kind === 1 ? 7 + (i >> 2) : i >> 1, 6) * WORN.length)], 0.95); // (some in colours of that rail's own)
      // front and back of each, from the neck over the shoulders to its hem, a little apart; what is folded over the bar has no shoulders
      const half = (v: number): number => wide * (kind === 1 ? 1 - 0.12 * v : v < 0.1 ? 0.35 + 6.5 * v : kind === 2 ? 0.86 + 0.42 * v * v : 1 - 0.08 * Math.sin((v - 0.1) * 3.4));
      for (const e of [-1, 1]) k.skin(near ? 8 : 2, near ? 9 : 3, (u, v) => { const q = (u - 0.5) * 2, w = half(v); return [x + e * (near ? 0.02 : 0.04) * (1 - q ** 4) * (0.7 + 0.6 * v) + q * w * turn + (0.006 + 0.014 * v) * Math.sin(q * (6 + 4 * rnd(i, 9)) + i * 2.1) * v, top - v * long - 0.02 * q * q * (v < 0.1 && kind !== 1 ? 1 : 0) - 0.03 * v * rnd(i, 8) * q, 0.38 + q * w]; });
      if (kind !== 1 && rnd(i, 7) < 0.7) { const arm = kind === 2 || rnd(i, 10) < 0.45 ? 0.52 : 0.2; for (const e of [-1, 1]) k.bar([[x + e * wide * turn, top - 0.05, 0.38 + e * wide * 0.9], [x + e * wide * turn, top - 0.05 - arm * 0.45, 0.38 + e * (wide + 0.03)], [x + e * wide * turn + 0.015, top - 0.05 - arm, 0.38 + e * (wide + 0.01)]], 0.04, 0.032, near ? 8 : 4); }
      if (near) k.own(STEEL, 0.4, 0.8).bar([[x, top, 0.38], [x, top + 0.05, 0.38]], 0.004, 0.004, 4);
    }
  }, 22, 130, 0.85, 1.1, 40),
  /** clothes folded in piles on a low table */
  folded: () => gear((k, near) => {
    k.own(WOOD, 0.8).soft(1.24, 0.035, 0.62, 0, 0.7, 0.42, 0.006); for (const x of [-0.56, 0.56]) for (const z of [0.17, 0.67]) k.bar([[x, 0, z], [x, 0.69, z]], 0.02, 0.02, near ? 6 : 3);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const n = 2 + Math.floor(5 * rnd(i, j + 1)), x = (i - 1.5) * 0.3, z = 0.27 + j * 0.3, hue = WORN[Math.floor(rnd(i, j + 5) * WORN.length)];
      if (!near) { k.own(hue, 0.95).soft(0.25, n * 0.032, 0.26, x, 0.72 + n * 0.016, z, 0.012); continue; }
      for (let q = 0; q < n; q++) k.own(rnd(i * 7 + q, j) < 0.6 ? hue : WORN[Math.floor(rnd(q, i + j) * WORN.length)], 0.95).soft(0.24 + 0.02 * rnd(q, i), 0.03, 0.25 + 0.02 * rnd(q, j), x + (rnd(q, 3) - 0.5) * 0.015, 0.735 + q * 0.031, z + (rnd(q, 4) - 0.5) * 0.015, 0.012, 0, (rnd(q, i + 9) - 0.5) * 0.12);
    }
  }, 20, 110, 0.5, 0.9, 35),
  /** three figures without heads, each in something the shop sells */
  busts: () => gear((k, near) => {
    [-0.45, 0.02, 0.47].forEach((x, i) => {
      const z = 0.34 + 0.12 * (i % 2), long = [0.95, 0.62, 1.12][i], y = 1.42, t = near ? 18 : 8;
      k.own(STEEL, 0.45, 0.7).bar([[x, 0.02, z], [x, 0.9, z]], 0.016, 0.016, near ? 6 : 3).turned([[0, 0.03], [0.17, 0.02], [0.17, 0]], x, z, near ? 16 : 7).own(0xcdb79a, 0.7).turned([[0.045, y - 0.04], [0.05, y + 0.06], [0, y + 0.075]], x, z, near ? 12 : 6);
      if (i === 1) k.own(WORN[4], 0.95); else if (i) k.dye2(WHITE, 0.95); else k.dye(WHITE, 0.95);
      k.skin(t, near ? 12 : 5, (u, v) => { const a = u * TAU, r = v < 0.12 ? 0.05 + 1.05 * v : v < 0.45 ? 0.176 - 0.1 * (v - 0.12) : 0.143 + (i === 1 ? 0.06 : 0.2) * (v - 0.45), f = 1 + 0.09 * v * v * Math.sin(a * 7 + i); return [x + Math.cos(a) * r * f, y - v * long, z + Math.sin(a) * r * f * 0.66]; });
      for (const e of [-1, 1]) k.bar([[x + e * 0.13, y - 0.1, z], [x + e * 0.2, y - 0.24, z + 0.01], [x + e * 0.215, y - (i === 1 ? 0.3 : 0.55), z + 0.03]], 0.05, 0.04, near ? 8 : 4);
    });
  }, 22, 130, 0.6, 1.0, 40),
  /** a trestle with trays of books on it, their backs up, and some lying flat before them */
  books: () => gear((k, near) => {
    trestle(k, near, 0.3);
    for (let i = 0; i < 3; i++) {
      const x0 = (i - 1) * 0.43;
      k.own(WOOD, 0.85); for (const e of [-1, 1]) k.soft(0.41, 0.11, 0.012, x0, 0.83, 0.32 + e * 0.115, 0.003).soft(0.012, 0.11, 0.23, x0 + e * 0.2, 0.83, 0.32, 0.003);
      if (!near) { for (let q = 0; q < 4; q++) k.own(BINDINGS[(i * 5 + q * 3) % BINDINGS.length], 0.8).box(0.088, 0.17, 0.13, x0 - 0.14 + q * 0.094, 0.87, 0.32); continue; }
      for (let q = 0, x = x0 - 0.185; x < x0 + 0.17; q++) {
        const t = 0.012 + 0.026 * rnd(q, i), h = 0.165 + 0.05 * rnd(q, i + 4), d = 0.11 + 0.035 * rnd(q, i + 8), hue = BINDINGS[Math.floor(rnd(q >> 1, i + 12) * BINDINGS.length)];
        k.own(hue, 0.75).box(t, h, d, x + t / 2, 0.785 + h / 2, 0.32, 0, 0, -0.07 - 0.05 * rnd(q, 3)).own(0xe4dcc6, 0.9).box(t * 0.7, 0.002, d * 0.9, x + t / 2 + h * 0.045, 0.7865 + h, 0.322);
        x += t + 0.003;
      }
    }
    for (let i = 0; i < 6; i++) for (let q = 0, n = near ? 1 + Math.floor(3 * rnd(i, 21)) : 1; q < n; q++) { const w = 0.125 + 0.03 * rnd(i, q), hue = BINDINGS[Math.floor(rnd(i * 3 + q, 22) * BINDINGS.length)], y = 0.785 + q * 0.024; k.own(0xe4dcc6, 0.9).box(w - 0.006, 0.016, 0.175, (i - 2.5) * 0.205, y, 0.56).own(hue, 0.6).box(w, 0.004, 0.185, (i - 2.5) * 0.205, y + 0.01, 0.56); if (near && q === n - 1) k.own(rnd(i, 23) < 0.5 ? 0xe9e4d4 : 0x23262d, 0.7).box(w * 0.7, 0.0015, 0.03, (i - 2.5) * 0.205, y + 0.0126, 0.51); }
  }, 20, 110, 0.5, 0.9, 40),
  /** a trestle with mugs, bowls, vases and candles, and a turning stand of cards at one end */
  table: () => gear((k, near) => {
    trestle(k, near, 0.05);
    const n = near ? 14 : 6, pot = (x: number, z: number, r: number, h: number, hue: number, form: number): Soft => k.own(hue, 0.3).turned(([[[0.8, 0], [1, 0.1], [1, 1], [0.93, 1], [0.93, 0.15], [0, 0.12]], [[0.4, 0], [0.45, 0.12], [0.85, 0.55], [1, 1], [0.95, 1], [0.78, 0.55], [0, 0.2]], [[0.55, 0], [1, 0.35], [0.9, 0.6], [0.38, 0.82], [0.5, 1], [0.42, 1], [0.3, 0.84]]][form] as [number, number][]).map(([a, b]): [number, number] => [a * r, 0.773 + b * h]), x, z, n);
    for (let i = 0; i < 6; i++) { pot(-0.56 + i * 0.125, 0.6, 0.038, 0.088, GLAZE[i < 3 ? 0 : 2], 0); if (near) k.bar([[-0.52 + i * 0.125, 0.845, 0.6], [-0.497 + i * 0.125, 0.835, 0.6], [-0.497 + i * 0.125, 0.8, 0.6], [-0.523 + i * 0.125, 0.79, 0.6]], 0.006, 0.006, 5); }
    for (let i = 0; i < 4; i++) pot(-0.5 + i * 0.19, 0.42, 0.075 + 0.012 * rnd(i, 1), 0.065, GLAZE[(i * 2 + 1) % 6], 1);
    for (let i = 0; i < 4; i++) pot(-0.52 + i * 0.2, 0.22, 0.055 + 0.02 * rnd(i, 2), 0.17 + 0.09 * rnd(i, 3), GLAZE[(i * 3 + 2) % 6], 2);
    // (the cards: two to each side of a post, four high)
    k.own(STEEL, 0.4, 0.7).bar([[0.45, 0.77, 0.38], [0.45, 1.42, 0.38]], 0.01, 0.01, near ? 6 : 3).turned([[0, 0.79], [0.11, 0.78], [0.11, 0.773]], 0.45, 0.38, near ? 14 : 6);
    for (let q = 0; q < 4; q++) for (let j = 0; j < 4; j++) { const a = (q * TAU) / 4 + 0.4, y = 0.9 + j * 0.135, x = 0.45 + Math.sin(a) * 0.085, z = 0.38 + Math.cos(a) * 0.085; if (!near) { if (!j) k.own(CARDS[q], 0.6).box(0.15, 0.5, 0.006, x, 1.1, z); continue; } const u = Math.cos(a), v = -Math.sin(a); for (const e of [-1, 1]) { const c = q * 5 + j * 3 + (e > 0 ? 2 : 0), low = 0.03 + 0.03 * rnd(c, 41), at = [x + u * e * 0.041, z + v * e * 0.041] as const; k.own(SKIES[c % SKIES.length], 0.45).box(0.066, 0.097 - low, 0.006, at[0], y + low / 2, at[1], 0, a).own(CARDS[c % CARDS.length], 0.45).box(0.066, low, 0.006, at[0], y - 0.0485 + low / 2, at[1], 0, a).own(0xeae6da, 0.6).box(0.074, 0.105, 0.004, at[0], y, at[1], 0, a); } }
  }, 22, 110, 0.5, 0.9, 40),
  /** pairs of shoes on three steps */
  shoes: () => gear((k, near) => {
    k.own(WOOD, 0.8); for (let j = 0; j < 3; j++) k.soft(1.24, 0.022, 0.3, 0, 0.24 + j * 0.25, 0.66 - j * 0.21, 0.005); for (const x of [-0.6, 0.6]) k.soft(0.022, 0.76, 0.05, x, 0.38, 0.16, 0.004).bar([[x, 0.02, 0.78], [x, 0.76, 0.16]], 0.016, 0.016, near ? 6 : 3);
    for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) {
      const hue = LEATHER[Math.floor(rnd(i + j * 5, 31) * LEATHER.length)], sport = rnd(i + j * 5, 32) < 0.4, x = (i - 2) * 0.235, y = 0.251 + j * 0.25, z = 0.67 - j * 0.21;
      if (!near) { k.own(hue, 0.6).soft(0.17, 0.08, 0.24, x, y + 0.04, z, 0.02); continue; }
      for (const e of [-1, 1]) k.own(sport ? 0xe9e6de : 0x2a211b, 0.7).soft(0.078, sport ? 0.026 : 0.014, 0.265, x + e * 0.048, y + 0.012, z, 0.006).own(hue, sport ? 0.8 : 0.35).ball(0.037, 0.034, 0.07, x + e * 0.048, y + 0.032, z + 0.062, 9).ball(0.034, 0.05, 0.075, x + e * 0.047, y + 0.043, z - 0.055, 9).own(0x15120f, 0.95).ball(0.024, 0.012, 0.045, x + e * 0.047, y + 0.088, z - 0.062, 7);
    }
  }, 20, 110, 0.5, 0.9, 35),
  /** suitcases that stand on their wheels */
  luggage: () => gear((k, near) => { [[-0.48, 0.44, 0.68], [-0.08, 0.37, 0.56], [0.24, 0.31, 0.46], [0.52, 0.2, 0.34]].forEach(([x, w, h], i) => { const hue = [0x23262d, 0x7b2f2c, 0x2e4a5f, 0xa8936a][i], z = 0.36 + 0.05 * (i % 2); k.own(hue, 0.5).soft(w, h, w * 0.55, x, h / 2 + 0.05, z, 0.035).own(0x18191b, 0.6); for (const e of [-1, 1]) k.box(0.04, 0.05, w * 0.45, x + e * w * 0.38, 0.026, z); if (near) { for (let q = 0; q < 5; q++) k.own(hue, 0.45).soft(0.018, h * 0.86, 0.012, x + (q - 2) * w * 0.17, h / 2 + 0.05, z + w * 0.275, 0.005); } k.own(STEEL, 0.35, 0.8).bar([[x - w * 0.22, h + 0.04, z - w * 0.2], [x - w * 0.22, h + 0.3, z - w * 0.2], [x + w * 0.22, h + 0.3, z - w * 0.2], [x + w * 0.22, h + 0.04, z - w * 0.2]], 0.009, 0.009, near ? 6 : 3); }); }, 18, 100, 0.5, 0.85, 35),
  /** flowers in pails on two steps, the back one a rack of slats */
  flowers: () => gear((k, near) => {
    k.own(WOOD, 0.85).made('boardX');
    if (near) {
      for (let i = 0; i < 3; i++) k.soft(1.3, 0.016, 0.082, 0, 0.292, 0.15 + i * 0.1, 0.004).soft(1.3, 0.07, 0.014, 0, 0.06 + i * 0.095, 0.405, 0.004);
      for (const x of [-0.62, 0, 0.62]) for (const z of [0.11, 0.385]) k.soft(0.035, 0.285, 0.025, x, 0.1425, z, 0.003);
    } else k.box(1.3, 0.3, 0.3, 0, 0.15, 0.25);
    for (let i = 0; i < 8; i++) {
      const back = i % 2 === 0, x = -0.52 + Math.floor(i / 2) * 0.345 + (back ? 0 : 0.06), z = back ? 0.25 : 0.58, y = back ? 0.3 : 0, kind = (i * 3) % 7, hue = PETALS[kind], n = near ? 26 : 5, tall = 0.4 + 0.1 * rnd(i, 3);
      tub(k.own([0x5a5f62, 0x2f4a3a, 0x1e2022][i % 3], 0.5, 0.2), near, x, y, z, 0.1, 0.24);
      leaves(k, near, x, y + 0.2, z, tall - 0.14, 0.11, [0x3f6b2a, 0x55803a, 0x2f5524], i);
      for (let q = 0; q < n; q++) {
        const a = q * 2.4, r = 0.125 * Math.sqrt((q + 0.5) / n), X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r, Y = y + tall + 0.045 * (1 - (r / 0.125) ** 2) + 0.035 * rnd(q, i);
        if (!near) { k.own(hue, 0.85).ball(0.055, 0.03, 0.055, X, Y, Z, 5); continue; }
        // (each a cup of petals no broader than two fingers, some shut and some wide open, with a stalk under it)
        const open = 0.35 + 0.65 * rnd(q, i + 9), R = 0.013 + 0.007 * open, m = kind % 2 ? 6 : 5, shade = 0.8 + 0.3 * rnd(q + 7, i), tone = [16, 8, 0].reduce((c, b) => c | (Math.min(255, Math.round(((hue >> b) & 255) * shade)) << b), 0);
        k.own(0x4f7a34, 0.8).skin(1, 1, (u, v) => [X + (u - 0.5) * 0.005, Y - 0.13 + v * 0.13, Z]);
        k.own(tone, 0.85);
        for (let e = 0; e < m; e++) { const b = (e / m) * TAU + q, c = Math.cos(b), t = Math.sin(b); k.skin(2, 2, (u, v) => { const w = R * 1.25 * Math.sin(Math.PI * (0.16 + 0.74 * v)) * (u - 0.5), out = R * (0.15 + v * (0.35 + 0.9 * open)); return [X + c * out - t * w, Y + R * 1.5 * v * (1.15 - open * 0.75 * v), Z + t * out + c * w]; }); }
        k.own(kind % 2 ? 0xd9a52a : tone, 0.9).ball(0.0055, 0.006, 0.0055, X, Y + 0.006, Z, 5);
      }
    }
  }, 22, 130, 0.45, 0.9, 40),
  /** pails, basins, brooms and stools of coloured plastic */
  plastics: () => gear((k, near) => {
    [[-0.45, 0.3, 0.21, 7], [0.05, 0.28, 0.17, 6], [0.46, 0.32, 0.22, 4]].forEach(([x, z, r, n], i) => { for (let q = 0; q < (near ? n : 1); q++) tub(k.own(LOUD[(i * 2 + (near ? q : 0)) % 7], 0.4), near, x, near ? q * 0.055 : 0, z, r, near ? 0.2 : 0.2 + n * 0.055); });
    for (let q = 0; q < 3; q++) { const x = -0.2 + q * 0.13; k.own(0xb0854a, 0.8).bar([[x, 0.05, 0.42], [x - 0.04, 1.32, 0.13]], 0.011, 0.011, near ? 6 : 3).own(LOUD[(q * 3) % 7], 0.9).soft(0.09, 0.2, 0.05, x, 0.1, 0.42, 0.01); }
    for (let q = 0; q < (near ? 5 : 1); q++) { const y = near ? q * 0.07 : 0.12; k.own(q % 2 ? 0xc4231c : 0x1f63b8, 0.42).soft(0.28, 0.02, 0.28, 0.2, 0.26 + y, 0.66, 0.008); if (!q) for (const a of [-0.13, 0.13]) for (const b of [-0.13, 0.13]) k.bar([[0.2 + a * 1.15, 0, 0.66 + b * 1.15], [0.2 + a * 0.9, 0.26, 0.66 + b * 0.9]], 0.018, 0.016, near ? 6 : 3); }
  }, 20, 110, 0.45, 0.9, 35),
  /** crates of bottles, one on the other */
  cases: () => gear((k, near) => stacks(k, near, [[-0.42, 4, 0], [0.02, 3, 1], [0.45, 2, 0]]), 18, 100, 0.5, 0.9, 35),
  few: () => gear((k, near) => stacks(k, near, [[-0.2, 2, 0], [0.24, 1, 1]]), 18, 100, 0.3, 0.7, 35),
  /** a board that folds, with chalk on it */
  board: () => gear((k, near) => {
    for (const e of [-1, 1]) {
      const at = (y: number): number => 0.5 + e * (0.24 - y * 0.2), tip = -e * Math.atan(0.2);
      k.dye(WHITE, 0.6).soft(0.6, 0.98, 0.022, 0, 0.51, at(0.51), 0.006, tip).own(0x1d2321, 0.9).soft(0.5, 0.76, 0.026, 0, 0.56, at(0.56) + e * 0.002, 0.003, tip);
      if (near) for (let i = 0; i < 7; i++) { const y = 0.86 - i * 0.092, w = i ? 0.16 + 0.24 * rnd(i, 2) : 0.34; k.own(i ? 0xd8d6cc : 0xe6c25a, 0.9).box(w, i ? 0.02 : 0.045, 0.004, i ? -0.22 + w / 2 : 0, y, at(y) + e * 0.016, tip); if (i > 1) k.box(0.05, 0.02, 0.004, 0.2, y, at(y) + e * 0.016, tip); }
    }
  }, 22, 110, 0.5, 0.7, 35),
  /** a tub with a bush in it, to each side of a door */
  planter: () => gear((k, near) => {
    k.dye(WHITE, 0.8).turned([[0.15, 0], [0.2, 0.36], [0.225, 0.365], [0.225, 0.41], [0.2, 0.41], [0.19, 0.36], [0, 0.35]], 0, 0.36, near ? 20 : 8);
    leaves(k, near, 0, 0.34, 0.36, 0.72, 0.3, [0x2f5524, 0x3f6b2a, 0x28481f], 5); if (near) leaves(k, near, 0, 0.36, 0.36, 0.5, 0.36, [0x3f6b2a, 0x4a7a34], 11);
  }, 22, 120, 0.5, 0.7, 40),
  /** bolts of cloth on end and in a pile */
  bolts: () => gear((k, near) => { for (let i = 0; i < 6; i++) { const x = -0.5 + i * 0.2 + 0.03 * rnd(i, 2), h = 0.8 + 0.12 * rnd(i, 1); k.own(DYES[(i * 3 + 2) % 10], 0.95).soft(0.15, h, 0.065, x, h / 2 + 0.02, 0.2 + 0.03 * rnd(i, 3), 0.02); if (near) k.own(0xb9a88c, 0.9).soft(0.12, 0.05, 0.03, x, h + 0.035, 0.2, 0.005); } for (let i = 0; i < 4; i++) k.own(DYES[(i * 3 + 1) % 10], 0.95).soft(1.0, 0.09, 0.2, 0.05, 0.05 + (i > 2 ? 0.09 : 0), 0.62 + (i % 3) * 0.12 - 0.05, 0.04); }, 20, 110, 0.6, 0.9, 35),
  /** tyres, by who mends them */
  tyres: () => gear((k, near) => { ([[-0.35, 5], [0.35, 3]] as const).forEach(([x, n]) => { for (let q = 0; q < n; q++) { const y = q * 0.19; k.own(0x1b1c1d, 0.92).turned([[0.19, y + 0.03], [0.24, y], [0.31, y + 0.02], [0.325, y + 0.095], [0.31, y + 0.17], [0.24, y + 0.19], [0.19, y + 0.16], [0.21, y + 0.095], [0.19, y + 0.03]], x, 0.44, near ? 24 : 9); } }); }, 20, 120, 0.5, 0.95, 40),
  /** baskets with bread, spices or dried things in them */
  baskets: () => gear((k, near) => { for (let i = 0; i < 6; i++) { const x = ((i % 3) - 1) * 0.43, front = i > 2, y = front ? 0 : 0.28, z = front ? 0.6 : 0.26, [r, h] = FRUIT[(i * 5 + 2) % 8]; if (!front) k.own(WOOD, 0.9).soft(0.4, 0.27, 0.3, x, 0.135, z, 0.01); k.own(0xa9864e, 0.95); weave(k, 0.14, 0.19, 0.16, near, y, x, z); heap(k, near, 0.3, 0.3, y + 0.12, x, z, r, i * 7, h, 0.07); } }, 20, 110, 0.35, 0.85, 35),
} satisfies Record<string, () => Gear>;
type Ware = keyof typeof WARES;

/** what stands before a shop that sells these, by goods.ts */
const OUT: Record<string, Ware[]> = {
  grocer: ['crates', 'crates', 'crates', 'cases', 'baskets', 'flowers'], clothes: ['rail', 'folded', 'board', 'planter'], shoes: ['shoes'], chemist: ['board'], books: ['books', 'books', 'board'], bakery: ['board', 'planter'], bar: ['board', 'planter', 'cases'], electric: ['board'], hardware: ['plastics', 'plastics', 'board'],
  fabrics: ['bolts', 'table', 'folded'], general: ['table', 'table', 'plastics'], luggage: ['luggage'], florist: ['flowers', 'flowers', 'flowers', 'planter'], butcher: ['board'], fish: ['crates', 'cases'], toys: ['table', 'plastics'],
}, OPEN: Record<string, Ware[]> = { ...OUT, grocer: ['crates', 'sacks', 'sacks', 'cases', 'plastics', 'baskets'], chemist: ['cases'], bakery: ['cases', 'planter'], bar: ['cases'], general: ['plastics', 'table', 'cases', 'plastics'], hardware: ['plastics', 'plastics', 'plastics', 'board'], electric: ['cases', 'plastics'], butcher: ['cases'], clothes: ['busts', 'folded', 'rail', 'busts'] };
/** how much of a street's shops have something out, and where the shop is half in the street: there it is another kind of thing, too */
/** where no shop leaves its cloth or its toys on a table in the street: whoever sells there keeps it behind glass */
const BEHIND: Partial<Record<string, Ware[]>> = { clothes: ['board', 'planter', 'planter', 'rail'], general: ['planter', 'board'], toys: ['planter', 'board'], fabrics: ['planter', 'bolts'], books: ['books', 'board', 'planter'], shoes: ['planter', 'board'], luggage: ['planter', 'luggage'] };
const share = (s: Record<string, number>, cc: string, or: number): number => { for (const k in s) if (k.includes(cc)) return s[k]; return or; };
const MUCH: Record<string, number> = {
  'IN PK BD NP LK MM TH VN KH LA ID PH MY EG SD MA DZ TN YE IQ SY IR AF JO PS LB NG GH SN CI ML BF BJ TG NE TD CM CD CG AO ET ER SO KE UG TZ RW BI MZ MG ZM MW HT GT HN BO PE EC GN SL LR GM': 0.88,
  'CN TW HK MO TR UZ TJ TM KG AZ GE AM MX CO VE SV NI PY DO CU': 0.78, 'JP KR IT ES PT GR FR BE NL MT CY AL MK BA RS BG RO BR': 0.5, 'GB IE DE AT CH LU DK PL CZ SK HU SI HR UA': 0.34, 'US CA AU NZ ZA AR CL UY SE NO FI IS EE LV LT IL SG': 0.26, 'AE QA KW BH SA OM RU KZ BY': 0.2,
};
/** how far from where a visitor arrives a thing stands at least, meters: shoes, tyres and heaps of fruit are made to be seen from across the street */
const CLOSE: Partial<Record<Ware, number>> = { board: 8, shoes: 15, tyres: 15, crates: 10, cases: 8, few: 8, sacks: 8 };
const POTS = [0x8a4a30, 0x3a3e40, 0xb0a890, 0x5a6a5a, 0x2c3033], CLOTHS = [0x2f4f3f, 0x8a2f2a, 0x2f4a6a, 0xe0d8c4, 0x6a4a3a, 0xc9a04a], CRATES = [0xb3261e, 0x1f4f9a, 0xd9a41e, 0x2f6b3a, 0x6a3a22, 0xc9c5ba], RIMS = [0x6b4a30, 0x24282a, 0x8a6a48, 0x2f4a3a];
interface Put { what: Ware; x: number; y: number; z: number; q: { x: number; y: number; z: number; w: number }; one: number; two: number; from: number; till: number }

export class Wares {
  private readonly things = new Things<Ware>(WARES);
  readonly group = this.things.group;
  readonly list: Put[] = [];
  private now = 12;

  /** `free`: a spot on the pavement with nothing on it. `take`: something stands there now. */
  constructor(doc: WorldDoc, b: Buildings, ground: (x: number, z: number) => number, free: (x: number, z: number, r: number) => boolean, take: (x: number, z: number, r: number) => void) {
    const R = b.rows, B = doc.buildings!, cc = (doc.place.cc ?? '').toUpperCase(), first = B.shop_row ?? 0, much = share(MUCH, cc, 0.3), open = much > 0.8, east = /^(JP|KR|CN|TW|HK|MO)$/.test(cc), year = Number(doc.time.utc.slice(0, 4)), [down] = rollers(doc), hello = greeted(doc), eyes = (doc.views ?? []).slice(0, 8).map((v) => [v.x, v.z]);
    for (let r = 0; r < first; r++) {
      const o = r * 16, code = Math.round(R[o + 7]), L = R[o + 1];
      if (code < 0 || code % 4 !== 3 || (code >> 2) % 4 !== 1 || L < 3 || Math.round(R[o + 8]) === -2) continue; // (-2: that front stands on piers over the pavement, its shops are farther back: draft/houses-raise.ts)
      const many = Math.max(1, code >> 5), wide = L / many, dx = R[o + 14], dz = R[o + 15], foot = R[o + 2];
      for (let i = 0; i < many; i++) {
        const id = Math.round(R[o + 11]) - first + i, shop = B.shops[id];
        if (!shop || wide < 2.9) continue;
        const mid = (i + 0.5) * wide, mx = R[o + 12] + dx * mid, mz = R[o + 13] + dz * mid;
        if (Math.max(Math.abs(mx), Math.abs(mz)) > 480 || lot(SHUT + i, 0, r) >= 1 - down && Math.hypot(mx - hello[0], mz - hello[1]) > hello[2]) continue; // (nothing stands before a roller that is down)
        const seed = Math.abs(Math.round(mx * 31) * 131 + Math.round(mz * 37)) % 9999991, said = `${shop.n ?? ''} ${shop.t ?? ''}`, sold = sells(shop, id), eats = shop.k < 3;
        if (/\b(home|bank|atm|insurance|clinic|dentist|hospital|school|college|office)\b/i.test(said.replaceAll('_', ' '))) continue; // (they put nothing out)
        const what: Ware[] = /tyre|tire|puncture|vulcan|llanta|pneu/i.test(said) ? ['tyres'] : eats ? (open ? ['cases', 'baskets', 'planter'] : east ? ['cases', 'board', 'planter', 'planter'] : ['board', 'board', 'planter', 'planter']) : (much < 0.4 ? BEHIND[sold] : undefined) ?? (open ? OPEN : OUT)[sold] ?? (open ? ['cases', 'plastics'] : ['board', 'planter']);
        if (hash(seed, 1) > much * (sold === 'florist' || (sold === 'grocer' && !eats) ? 1.5 : sold || eats ? 1 : 0.35)) continue;
        // as many as there is front for, on both sides of the door in its middle
        const side = Math.floor((wide / 2 - 0.65) / 1.42), slots: number[] = [];
        for (let k = 0; k < side; k++) for (const e of [-1, 1]) slots.push(e * (wide / 2 - 0.72 - k * 1.42));
        if (!slots.length) slots.push((hash(seed, 2) < 0.5 ? -1 : 1) * (wide / 2 - 0.7));
        const most = open || sold === 'grocer' || sold === 'florist' ? slots.length : 1 + (hash(seed, 3) < 0.35 ? 1 : 0), start = 7.5 + 2.5 * hash(seed, 4), end = 18 + 3.5 * hash(seed, 5) + (eats ? 2.5 : 0);
        slots.slice(0, most).forEach((u, k) => {
          let w = what[Math.floor(hash(seed + k, 6) * what.length)];
          if (w === 'board' && k) w = 'planter';
          // (one rail in a stretch of street: a row of them says that one hand hung them all)
          if (w === 'rail' && this.list.some((o) => o.what === 'rail' && Math.hypot(o.x - mx, o.z - mz) < 45)) w = 'folded';
          // (and one blackboard, one table: the same one before every third shop gave drafts away)
          if ((w === 'board' || w === 'folded' || w === 'table') && !open && this.list.some((o) => o.what === w && Math.hypot(o.x - mx, o.z - mz) < 38)) w = 'planter';
          // (tires stand before who mends them, on a road with traffic, not on the promenade of an old town: Krakow, Oaxaca)
          if (w === 'tyres' && (doc.old || !/tyre|tire|puncture|vulcan|llanta|pneu/i.test(said))) w = open ? 'plastics' : 'planter';
          if (w === 'cases' && (k || hash(seed, 11) < 0.5)) w = k > 1 ? 'planter' : 'few';
          // (nor the same tub of leaves every few steps)
          if (w === 'planter' && this.list.some((o) => o.what === 'planter' && Math.hypot(o.x - mx, o.z - mz) < 24)) return;
          if (year < 1965 && (w === 'plastics' || w === 'cases' || w === 'few')) w = 'baskets';
          const s = u + (hash(seed + k, 7) - 0.5) * 0.1, off = 0.12 + 0.1 * hash(seed + k, 8) + (w === 'board' ? 0.5 : 0), at = (out: number, v = 0): [number, number] => [mx + dx * (s + v) - dz * out, mz + dz * (s + v) + dx * out];
          // somebody must still get by, and nothing stands on a step
          const [x, z] = at(off), y = Math.min(...[[0.1, -0.5], [0.1, 0.5], [0.4, 0], [0.75, -0.5], [0.75, 0.5]].map(([q, v]) => ground(...at(off + q, v)))) - 0.01; // (it stands on the lowest of its corners, never over it)
          if (eyes.some((v) => Math.hypot(v[0] - x, v[1] - z) < (CLOSE[w] ?? 4))) return; // (a blackboard before the lens is all one sees)
          if (Math.abs(y - foot) > 0.45 || ![[0.45, -0.5], [0.45, 0.5], [0.8, 0], [1.7, 0]].every(([q, v]) => free(...at(off + q, v), 0.1))) return;
          if (Math.abs(ground(...at(off + 0.4, -0.55)) - ground(...at(off + 0.4, 0.55))) > 0.12) return;
          const yaw = Math.atan2(-dz, dx) + (w === 'board' ? (hash(seed, 9) < 0.5 ? 1.2 : 0.3) : (hash(seed + k, 9) - 0.5) * 0.08);
          const pot = w === 'planter' ? POTS : w === 'board' ? RIMS : w === 'cases' || w === 'few' ? CRATES : w === 'rail' ? DYES : w === 'busts' ? LOUD : CLOTHS, dye = (n: number): number => pot[Math.floor(hash(seed + k, n) * pot.length)];
          take(...at(off + 0.4), 0.55);
          this.list.push({ what: w, x, y, z, q: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, one: dye(12), two: dye(13), from: start, till: end });
        });
      }
    }
    for (const w of new Set(this.list.map((s) => s.what))) this.things.need(w);
  }
  hour(h: number): void { this.now = h; }
  /** Put out what is out at this hour. */
  show(camera: THREE.PerspectiveCamera): void {
    const t = this.things;
    t.begin(camera);
    for (const s of this.list) if (this.now > s.from && this.now < s.till) t.put(s.what, s.x, s.y, s.z, s.q, s.one, s.two);
    t.end();
  }
}
