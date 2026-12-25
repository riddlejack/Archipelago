// Shapes by the road that change from country to country: posts for signs, traffic lights, posts that mark the road's edge,
// and the small things of the pavement. Each stands at its origin with +z toward whom it faces.
import { GALV, GLOW, arc, both, type Kit, type Prop, type V3 } from './props';
import { paint, type Side } from './roadside-look';
import type { RoadPost } from './road-doc';

/** A sign's post is made this tall and let down over its own foot to the height it is wanted at (`sink`). */
export const TALLEST = 5.4;

const dark = 0x0b0c0c;
/** What signs stand on. */
export function signPost(s: Side): Prop {
  const { post, post_colour } = s.signs, T = TALLEST, hue = paint(post_colour), wood = post_colour === 'wood', bare = post_colour === 'steel' || post_colour === 'grey';
  return both((k, near) => {
    if (wood || post === 'wood') {
      const square = s.american || s.cc === 'BR';
      k.paint(s.cc === 'BR' ? 0x9a8f80 : 0x877763, 0.9);
      if (square) k.taper(0.092, 0.092, 0.092, 0.092, 0, 1.2).taper(0.092, 0.092, 0.092, 0.092, 1.2, T);
      else k.bar([[0, 0, 0], [0, 1.2, 0], [0, T, 0]], 0.05, 0.048, near ? 10 : 5);
      if (near) k.paint(0x5d5346, 0.95).tile(0.005, 1.1, 0.021, 0.6, 0.0465).tile(0.004, 1.9, -0.017, 2.5, 0.0465).tile(0.004, 2.2, 0.01, 2.6, -0.0465, Math.PI);
      return;
    }
    k.paint(hue, bare ? 0.45 : 0.5, bare ? 0.6 : 0.1);
    if (post === 'u_channel') {
      // a strip bent into a shallow trough with lips, holes all the way up the middle
      for (const [y0, y1] of [[0, 1.2], [1.2, T]]) {
        const m = (y0 + y1) / 2, h = y1 - y0;
        k.box(0.034, h, 0.005, 0, m, -0.032);
        if (near) k.box(0.005, h, 0.036, 0.022, m, -0.015, 0, 0.35).box(0.005, h, 0.036, -0.022, m, -0.015, 0, -0.35).box(0.017, h, 0.005, 0.036, m, 0.001).box(0.017, h, 0.005, -0.036, m, 0.001);
        else k.box(0.075, h, 0.006, 0, m, 0);
      }
      if (near) { k.paint(dark, 0.9); for (let y = 0.1; y < T - 0.03; y += 0.0508) k.tile(0.009, 0.009, 0, y, -0.0292).tile(0.009, 0.009, 0, y, -0.0348, Math.PI); }
    } else if (post === 'square_perforated') {
      k.taper(0.05, 0.05, 0.05, 0.05, 0, 1.2).taper(0.05, 0.05, 0.05, 0.05, 1.2, T);
      if (near) { k.paint(dark, 0.9); for (let y = 0.08; y < T - 0.03; y += 0.0508) for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; k.tile(0.011, 0.011, Math.sin(a) * 0.0255, y, Math.cos(a) * 0.0255, a); } }
    } else {
      const r = s.cc === 'TH' || s.cc === 'RU' ? 0.04 : 0.031, n = near ? 12 : 5, bands = post_colour.includes('/');
      if (!bands) k.bar([[0, 0, 0], [0, 1.2, 0], [0, T, 0]], r, r, n);
      else for (let y = 0, i = 0; y < T - 0.01; y += 0.3, i++) k.paint(paint(post_colour, i % 2 > 0), 0.5).bar([[0, y, 0], [0, Math.min(T, y + 0.3), 0]], r, r, n);
      if (['RU', 'KZ', 'TH', 'UZ', 'KG'].includes(s.cc)) k.paint(0x17181a, 0.6).bar([[0, 0.002, 0], [0, 0.6, 0]], r + 0.001, r + 0.001, n);
      if (near) k.paint(0x33373a, 0.6).turned([[r + 0.003, T - 0.02], [r + 0.003, T + 0.006], [0, T + 0.012]], 0, 0, 12);
    }
    if (near && !wood) k.paint(0x85827a, 0.95).turned([[0.13, 0.004], [0.1, 0.022], [0.04, 0.03]], 0, 0, 10); // a collar of mortar
  }, 28, 220, 1.6, 1.8);
}

/** The post of a sign that a photo shows: of its own colour and breadth, a pipe if it is bare metal. */
export function ownPost(hue: number, broad: number): Prop {
  const [r, g, b] = [hue >> 16, (hue >> 8) & 255, hue & 255], bare = Math.max(r, g, b) - Math.min(r, g, b) < 26, T = TALLEST;
  return both((k, near) => {
    k.paint(hue, bare ? 0.45 : 0.55, bare ? 0.5 : 0.05);
    if (bare) k.bar([[0, 0, 0], [0, 1.2, 0], [0, T, 0]], broad / 2, broad / 2, near ? 12 : 5);
    else k.taper(broad, broad, broad, broad, 0, 1.2).taper(broad, broad, broad, broad, 1.2, T);
  }, 28, 220, 1.6, 1.8);
}

// -------------------------------------------------------------------------------------------------------------- signals

/** how big the lamps are, across, and the box round each */
export interface HeadLook { housing: number; /** a board behind it: its border's colour, or null for a plain black one */ board: string | null | undefined; across: boolean; lens: number; /** lying down, red is toward the middle of the road: on the right where one drives on the left */ left?: boolean }
/** Three lamps in a housing, hung by its top at the origin. */
export const head = ({ housing, board, across, lens, left }: HeadLook): Prop => {
  const cell = lens * 1.17, tall = cell * 3, r = lens / 2;
  return both((k, near) => {
    const at = (i: number): [number, number] => (across ? [(i - 1) * cell * (left ? -1 : 1), -cell / 2] : [0, -cell * (i + 0.5)]), cx = 0, cy = across ? -cell / 2 : -tall / 2, w = across ? tall : cell, h = across ? cell : tall;
    if (board !== undefined) {
      const e = lens > 0.25 ? 0.13 : 0.1;
      if (board) k.paint(paint(board), 0.5).box(w + e * 2, h + e * 2, 0.004, cx, cy, -0.012).paint(0x0e0f10, 0.7).box(w + e * 2 - 0.09, h + e * 2 - 0.09, 0.007, cx, cy, -0.0115);
      else k.paint(0x0e0f10, 0.7).box(w + e * 2, h + e * 2, 0.005, cx, cy, -0.012);
    }
    k.paint(housing, 0.5);
    if (near) for (let i = 0; i < 3; i++) { const [x, y] = at(i); k.box(cell - 0.008, cell - 0.008, 0.13, x, y, 0.0).box(cell - 0.02, cell - 0.02, 0.022, x, y, 0.074).box(0.02, 0.05, 0.02, x + (across ? 0 : cell / 2 - 0.004), y + (across ? cell / 2 - 0.004 : 0), 0.07); }
    else k.box(w, h, 0.15, cx, cy, 0.01);
    if (near) k.box(0.05, 0.05, 0.05, cx, 0.02, 0).box(0.05, 0.05, 0.05, cx, cy * 2 - 0.02, 0);
    for (let i = 0; i < 3; i++) {
      const [x, y] = at(i), glow = [GLOW.red, GLOW.amber, GLOW.green][i];
      k.paint([0x5a1512, 0x5a3a0c, 0x0f4530][i], 0.22, 0, glow);
      if (near) k.dome(r * 0.94, 0.022, x, y, 0.085).paint(housing, 0.55).visor(r + 0.012, lens * 0.95, x, y, 0.084);
      else k.plate(r, 8, 0.02, x, y, 0.09).paint(housing, 0.55).box(lens, 0.02, lens * 0.8, x, y + r, 0.085 + lens * 0.4);
    }
  }, 60, 350, -tall / 2, tall * 0.7);
};

/** A pole at the kerb with an arm over the lanes: everything beyond 0.4 m of z stretches with the arm. `rod` is held up by a tie to the pole's head, as in New York. */
export const mast = (rod: boolean, hue = GALV): Prop => both((k, near) => {
  k.paint(hue, 0.5, 0.55);
  if (near) {
    k.box(0.44, 0.035, 0.44, 0, 0.018, 0).paint(0x5d6163, 0.5, 0.6); for (const x of [-0.17, 0.17]) for (const z of [-0.17, 0.17]) k.bar([[x, 0.03, z], [x, 0.09, z]], 0.014, 0.014, 6);
    k.paint(hue, 0.5, 0.55).turned([[0.19, 0.035], [0.17, 0.12], [0.135, 0.16]], 0, 0, 12).paint(0x4b4f51, 0.6, 0.4).box(0.1, 0.18, 0.012, 0, 0.55, -0.128).paint(hue, 0.5, 0.55);
  }
  if (rod) {
    k.bar([[0, 0, 0], [0, 3.6, 0], [0, 7.6, 0]], 0.115, 0.075, near ? 8 : 5).ball(0.09, 0.07, 0.09, 0, 7.64, 0, near ? 8 : 5);
    k.bar([[0, 5.85, 0], [0, 5.95, 0.4], [0, 6.02, 1.4]], 0.045, 0.036, near ? 8 : 4).bar([[0, 7.45, 0], [0, 7.28, 0.4], [0, 6.1, 1.38]], 0.012, 0.012, near ? 6 : 3);
  } else k.bar([[0, 0, 0], [0, 3, 0], [0, 6.3, 0]], 0.13, 0.1, near ? 14 : 6).bar([[0, 5.7, 0], [0, 5.95, 0.4], [0, 6.08, 1.4]], 0.08, 0.045, near ? 10 : 4);
}, 60, 350, 3.2, 4);
/** A plain pole for lights that stand at the kerb. */
export const post = (h: number, hex: number, r = 0.055): Prop => both((k, near) => {
  k.paint(hex, 0.5, 0.35).bar([[0, 0, 0], [0, h / 2, 0], [0, h, 0]], r, r, near ? 12 : 5);
  if (near) k.turned([[r + 0.07, 0], [r + 0.07, 0.025], [r + 0.03, 0.05], [r, 0.12]], 0, 0, 12).ball(r, r * 0.6, r, 0, h, 0, 10);
}, 40, 250, h / 2, h / 2 + 0.2);

/** For people: a hand, a figure and the seconds left in America; a red figure over a green one elsewhere. */
export const walkHead = (america: boolean): Prop => both((k, near) => {
  if (america) {
    k.paint(0x17191a, 0.55).box(0.45, 0.47, 0.17, 0, -0.25, 0.02);
    if (near) { // slats in front keep the sun off
      k.box(0.47, 0.025, 0.19, 0, -0.006, 0.1).box(0.02, 0.44, 0.13, -0.222, -0.23, 0.15).box(0.02, 0.44, 0.13, 0.222, -0.23, 0.15);
      k.paint(0x0a0b0b, 0.35).tile(0.41, 0.43, 0, -0.25, 0.1065);
      k.paint(0x33170c, 0.4, 0, GLOW.wait).box(0.095, 0.1, 0.004, -0.1, -0.17, 0.108); for (let i = 0; i < 4; i++) k.box(0.019, 0.09 - Math.abs(i - 1.4) * 0.016, 0.004, -0.138 + i * 0.025, -0.09, 0.108); k.box(0.02, 0.075, 0.004, -0.04, -0.13, 0.108, 0, 0, -0.55);
      figure(k, true, -0.1, -0.13, 0.112, GLOW.walk, 0x2c2e2e, 1.15);
      for (let n = 0; n < 2; n++) for (let b = 0; b < 7; b++) { // seven bars a figure: top, upper right, lower right, foot, lower left, upper left, middle
        const [x, y, up] = [[0, 0.075, 0], [0.036, 0.038, 1], [0.036, -0.038, 1], [0, -0.075, 0], [-0.036, -0.038, 1], [-0.036, 0.038, 1], [0, 0, 0]][b];
        k.paint(0x24140d, 0.4, 0, GLOW.count + n * 7 + b).box(up ? 0.014 : 0.058, up ? 0.062 : 0.014, 0.004, 0.045 + n * 0.1 + x, -0.3 + y, 0.108);
      }
    } else { k.paint(0x33170c, 0.4, 0, GLOW.wait).box(0.12, 0.14, 0.01, -0.1, -0.14, 0.106); k.paint(0x3a3c3c, 0.4, 0, GLOW.walk).box(0.07, 0.18, 0.01, -0.1, -0.14, 0.108); }
  } else {
    k.paint(0x17191a, 0.55).box(0.28, 0.58, 0.16, 0, -0.31, 0.03);
    k.paint(0x090a0a, 0.35).plate(0.1, near ? 16 : 6, 0.01, 0, -0.18, 0.113).plate(0.1, near ? 16 : 6, 0.01, 0, -0.44, 0.113);
    if (near) k.paint(0x17191a, 0.55).visor(0.115, 0.17, 0, -0.18, 0.11).visor(0.115, 0.17, 0, -0.44, 0.11);
    figure(k, near, 0, -0.18, 0.121, GLOW.wait, 0x3d100d); figure(k, near, 0, -0.44, 0.121, GLOW.walk, 0x0d3a26);
  }
}, 30, 160, -0.3, 0.5);
function figure(k: Kit, near: boolean, x: number, y: number, z: number, glow: number, hex: number, s = 1): void {
  k.paint(hex, 0.4, 0, glow).box(0.04 * s, 0.07 * s, 0.006, x, y + 0.01 * s, z);
  if (!near) return;
  const w = glow === GLOW.walk ? 0.42 : 0.08;
  k.plate(0.017 * s, 10, 0.006, x, y + 0.068 * s, z).box(0.016 * s, 0.078 * s, 0.006, x - 0.014 * s, y - 0.054 * s, z, 0, 0, -w).box(0.016 * s, 0.078 * s, 0.006, x + 0.014 * s, y - 0.054 * s, z, 0, 0, w)
    .box(0.012 * s, 0.065 * s, 0.006, x - 0.03 * s, y + 0.012 * s, z, 0, 0, -w * 0.8).box(0.012 * s, 0.065 * s, 0.006, x + 0.03 * s, y + 0.012 * s, z, 0, 0, w * 0.8);
}
/** What you press to cross, at the height of a hand on its pole. */
export const button = (s: Side): Prop => both((k, near) => {
  if (!near) { k.paint(s.american ? 0xc59a16 : 0xd2a91a, 0.5).box(0.09, 0.14, 0.05, 0, 1.04, 0.08); return; }
  if (s.american) k.paint(0x1b1d1f, 0.5).box(0.1, 0.13, 0.05, 0, 1.04, 0.075).paint(0xb9bdbe, 0.3, 0.8).dome(0.027, 0.02, 0, 1.04, 0.1);
  else if (s.cc === 'AU' || s.cc === 'NZ') k.paint(0xb7bbbb, 0.4, 0.7).box(0.12, 0.22, 0.05, 0, 1.08, 0.075).paint(0x15171a, 0.5).plate(0.045, 18, 0.01, 0, 1.12, 0.103).paint(0xc9cdcd, 0.3, 0.8).dome(0.03, 0.018, 0, 1.035, 0.1);
  else k.paint(s.cc === 'GB' || s.cc === 'IE' || s.cc === 'HK' ? 0x15171a : 0xd6a712, 0.45).box(0.11, 0.2, 0.08, 0, 1.08, 0.09).paint(0x101112, 0.5).plate(0.026, 16, 0.012, 0, 1.03, 0.134).paint(0xb31a1a, 0.3, 0, 0).box(0.07, 0.03, 0.004, 0, 1.14, 0.132);
}, 14, 60, 1, 0.3);
/** The steel cupboard that works the lights, on its plinth; or whatever else is in a green or grey box by a wall. */
export const cabinet = (hue: number, w: number, h: number, d: number): Prop => both((k, near) => {
  k.paint(0x8a877f, 0.95).box(w + 0.1, 0.1, d + 0.1, 0, 0.05, 0).paint(hue, 0.5, 0.25).box(w, h, d, 0, 0.1 + h / 2, 0).box(w + 0.03, 0.035, d + 0.03, 0, 0.115 + h, 0);
  if (near) {
    k.box(w - 0.06, h - 0.1, 0.012, 0, 0.1 + h / 2, d / 2 + 0.005).paint(0x15171a, 0.8).tile(0.004, h - 0.12, 0, 0.1 + h / 2, d / 2 + 0.0118);
    for (let i = 0; i < 6; i++) k.tile(w * 0.26, 0.008, -w * 0.22, 0.22 + i * 0.022, d / 2 + 0.0118).tile(w * 0.26, 0.008, w * 0.22, 0.22 + i * 0.022, d / 2 + 0.0118);
    k.paint(0xb5b8b8, 0.3, 0.8).box(0.02, 0.1, 0.03, w * 0.08, 0.1 + h * 0.52, d / 2 + 0.02).paint(0xd8c23a, 0.5).tile(0.07, 0.06, -w * 0.25, 0.1 + h * 0.8, d / 2 + 0.0125).paint(0xd9d7cd, 0.6).tile(0.12, 0.08, w * 0.22, 0.1 + h * 0.8, d / 2 + 0.0125);
  }
}, 30, 140, h / 2, h);
/** An American letter box on its post by the kerb, where the postman reaches it from his van: an arched tin with a door, a flag on its right. */
export const mailbox = (tin: number, post: number): Prop => both((k, near) => {
  k.paint(post, 0.9).taper(0.092, 0.092, 0.092, 0.092, 0, 1.06, 0, -0.06);
  k.paint(post, 0.9).box(0.14, 0.022, 0.46, 0, 1.07, 0).box(0.06, 0.06, 0.33, 0, 0.918, 0.118, -1.04);
  // (the grain of the wood, split by the weather)
  if (near) for (const [x, y0, h] of [[-0.024, 0.34, 0.5], [0.004, 0.62, 0.62], [0.027, 0.42, 0.7]]) for (const e of [1, -1]) k.paint(((post >> 1) & 0x7f7f7f), 1).tile(0.0035, h, x * e, y0, 0.0468 * e, e > 0 ? 0 : Math.PI);
  const n = near ? 20 : 5, r = 0.083, y = 1.165;
  k.paint(tin, 0.42, 0.2).box(r * 2, 0.085, 0.48, 0, y - 0.0425, 0);
  for (let i = 0; i < n; i++) { const a = (Math.PI * (i + 0.5)) / n, l = 2 * r * Math.sin(Math.PI / (2 * n)) + 0.002; k.box(l, 0.004, 0.48, Math.cos(a) * r, y + Math.sin(a) * r, 0, 0, 0, a - Math.PI / 2); }
  for (const z of [0.243, -0.238]) k.box(r * 2.04, 0.088, 0.008, 0, y - 0.041, z).plate(r * 1.03, near ? 22 : 8, 0.008, 0, y, z);
  if (near) k.paint(0x9b9fa0, 0.35, 0.8).box(0.018, 0.034, 0.02, 0, y + 0.062, 0.255).paint(0xa3171a, 0.5).box(0.004, 0.03, 0.17, r + 0.006, y - 0.02, 0.06).box(0.004, 0.05, 0.05, r + 0.006, y - 0.01, 0.13)
    .paint(0xd9d6cc, 0.5).tile(0.028, 0.042, -0.042, y - 0.045, 0.2478).tile(0.028, 0.042, -0.008, y - 0.045, 0.2478).tile(0.028, 0.042, 0.026, y - 0.045, 0.2478);
}, 22, 120, 1.0, 0.35);

/** A bin on two wheels, put out by the kerb the evening before the lorry comes: the lid's front is on +z. */
export const cart = (body: number, lid: number): Prop => both((k, near) => {
  k.paint(body, 0.62).taper(0.44, 0.46, 0.58, 0.66, 0.06, 0.96);
  k.box(0.6, 0.05, 0.68, 0, 0.95, 0).paint(lid, 0.55).box(0.61, 0.035, 0.72, 0, 0.992, 0.01, 0.05).box(0.5, 0.03, 0.5, 0, 1.012, 0.01, 0.05);
  k.paint(0x141516, 0.8);
  for (const x of [-0.25, 0.25]) k.bar([[x - 0.028, 0.125, -0.27], [x + 0.028, 0.125, -0.27]], 0.125, 0.125, near ? 18 : 8);
  k.paint(body, 0.6).bar([[-0.24, 0.97, -0.4], [0.24, 0.97, -0.4]], 0.016, 0.016, near ? 8 : 4);
  if (near) {
    for (const x of [-0.22, 0.22]) k.box(0.03, 0.04, 0.12, x, 0.965, -0.35);
    for (const x of [-0.13, 0, 0.13]) k.box(0.022, 0.6, 0.012, x, 0.5, 0.28, 0.055); // ribs that keep it stiff
    k.paint(0xd9d9d2, 0.6).tile(0.16, 0.07, 0, 0.82, 0.337);
  }
}, 24, 120, 0.5, 0.45);
/** A basket by a drive: the ring is 3.05 m up, on +z of its post. */
export const basket = (): Prop => both((k, near) => {
  const n = near ? 10 : 5;
  k.paint(0x1c1e20, 0.5, 0.3).bar([[0, 0, 0], [0, 2.7, 0], [0, 3.15, 0.5]], 0.055, 0.045, n).bar([[0, 2.45, 0], [0, 2.95, 0.5]], 0.022, 0.022, near ? 6 : 3).box(0.7, 0.16, 0.9, 0, 0.08, -0.35);
  k.paint(0xd5dadb, 0.25).box(1.27, 0.82, 0.03, 0, 3.32, 0.55).paint(0xa62a1c, 0.5).box(0.6, 0.03, 0.006, 0, 3.55, 0.57).box(0.6, 0.03, 0.006, 0, 3.12, 0.57).box(0.03, 0.45, 0.006, -0.29, 3.335, 0.57).box(0.03, 0.45, 0.006, 0.29, 3.335, 0.57);
  k.paint(0xb8431b, 0.45, 0.4).bar(Array.from({ length: near ? 21 : 9 }, (_, i, l = near ? 20 : 8): V3 => [Math.sin((i / l) * Math.PI * 2) * 0.228, 3.05, 0.86 + Math.cos((i / l) * Math.PI * 2) * 0.228]), 0.010, 0.010, near ? 6 : 3).box(0.1, 0.03, 0.1, 0, 3.04, 0.6);
  if (near) { k.paint(0xdedcd4, 0.8); for (let i = 0; i < 10; i++) for (const q of [-1, 1]) k.bar([0, 1, 2, 3].map((j): V3 => { const a = ((i + q * j * 0.5) / 10) * Math.PI * 2, r = 0.222 - j * 0.033; return [Math.sin(a) * r, 3.04 - j * 0.14, 0.86 + Math.cos(a) * r]; }), 0.004, 0.004, 3); }
}, 40, 200, 2, 1);

// ---------------------------------------------------------------------------------------------------- the edge of the road

/** A stud that shows the middle of the road in headlights: two pairs of glass eyes in rubber on an iron shoe, or a wedge of plastic. It lies along z. */
export const stud = (iron: boolean, yellow: boolean): Prop => both((k, near) => {
  const pale = yellow ? 0xc9961f : 0xbdbdb6;
  if (!iron) {
    k.paint(pale, 0.5).taper(0.1, 0.1, 0.075, 0.045, 0, 0.017);
    if (near) for (const d of [1, -1]) k.paint(yellow ? 0xd98a10 : 0xd5dbdc, 0.18).box(0.078, 0.003, 0.022, 0, 0.0095, d * 0.0375, d * 0.56);
    return;
  }
  k.paint(0x4a4643, 0.55, 0.4).taper(0.135, 0.235, 0.12, 0.2, 0, 0.006).paint(0xa9a89f, 0.8).taper(0.092, 0.13, 0.082, 0.1, 0.006, 0.019);
  if (near) for (const d of [1, -1]) for (const e of [1, -1]) k.paint(0x15161a, 0.7).bar([[e * 0.021, 0.0125, d * 0.05], [e * 0.021, 0.0125, d * 0.0605]], 0.0068, 0.0068, 10).paint(0xcfe0e4, 0.08).ball(0.005, 0.005, 0.004, e * 0.021, 0.0125, d * 0.0608, 8);
}, 12, 70, 0.02, 0.1);

/** A post that shows where the road goes. Near reflectors are on +z, far ones behind. */
export const marker = (p: RoadPost): Prop => both((k, near) => {
  const { height: h, width: w } = p, r = w / 2, n = near ? 12 : 5, skin = 0.0012;
  const body = (y0: number, y1: number, hex: number, more: number): void => {
    k.paint(hex, 0.5, p.body === 'steel' && more === 0 ? 0.5 : 0);
    const a = w + more * 2;
    if (p.shape === 'flat') k.box(a, y1 - y0, (p.body === 'steel' ? 0.02 : 0.022) + more * 2, 0, (y0 + y1) / 2, 0);
    else if (p.shape === 'square') k.taper(a, a, a, a, y0, y1);
    else if (p.shape === 'wedge') { // three sides, the broad one to the road's traffic
      const f = r + more, b = r * 0.95 + more;
      prism(k, [[-f, f * 0.7], [f, f * 0.7], [f * 0.25, -b], [-f * 0.25, -b]], y0, y1);
    } else if (p.shape === 'half_round') prism(k, Array.from({ length: near ? 9 : 5 }, (_, i): [number, number] => { const t = Math.PI * (i / (near ? 8 : 4)); return [Math.cos(t) * -(r + more), r * 0.45 + more - Math.sin(t) * (r + more)]; }).reverse(), y0, y1);
    else k.bar([[0, y0, 0], [0, y1, 0]], r + more, r + more, n);
  };
  body(0, h, paint(p.body), 0);
  if (p.shape === 'round' && near) k.ball(r, r * 0.5, r, 0, h, 0, 10);
  for (const [top, tall, colour] of p.bands) if (near || tall > 0.08) body(Math.max(0.001, h - top - tall), h - top, paint(colour), skin);
  const front = p.shape === 'wedge' ? r * 0.7 + 0.004 : p.shape === 'half_round' ? r * 0.45 + 0.004 : p.shape === 'flat' ? 0.014 : r + 0.002, behind = p.shape === 'wedge' ? r * 0.95 + 0.004 : p.shape === 'half_round' ? r * 0.55 + 0.004 : front;
  const y = p.bands.length ? h - p.bands[0][0] - p.bands[0][1] / 2 : h - 0.14, seen = { near: 0, far: 0 };
  for (const [colour, side, kind] of p.reflectors) {
    const i = seen[side]++, z = (side === 'near' ? front : -behind), s = side === 'near' ? 1 : -1;
    k.paint(bright(colour), 0.25, 0);
    if (kind === 'dot') k.plate(Math.min(0.03, w * 0.32), near ? 14 : 6, 0.006, 0, y + 0.045 - i * 0.09, z);
    else k.box(Math.min(0.045, w * 0.5), Math.min(0.18, Math.max(0.1, (p.bands[0]?.[1] ?? 0.2) * 0.75)), 0.006, 0, y, z + s * 0.001);
  }
}, 25, 260, p.height / 2, p.height / 2 + 0.1);
/** a reflector returns more than paint of its colour does */
const bright = (c: string): number => ({ white: 0xf2f2ee, silver: 0xe2e4e4, red: 0xd8201c, darkred: 0x9c1c18, orange: 0xf08a1c, yellow: 0xf2c01c } as Record<string, number>)[c] ?? paint(c);
/** a column of any outline, x and z pairs going round it */
const prism = (k: Kit, p: [number, number][], y0: number, y1: number): void => {
  for (let i = 0; i < p.length; i++) {
    const [ax, az] = p[i], [bx, bz] = p[(i + 1) % p.length], l = Math.hypot(bx - ax, bz - az), a = Math.atan2(-(bz - az), bx - ax);
    k.tile(l, y1 - y0, (ax + bx) / 2, (y0 + y1) / 2, (az + bz) / 2, a);
  }
  k.lid(p, y1);
};
/** Stones that count the kilometres. `cap` is the colour of the head. */
export const stone = (cap: number, body = 0xd9d6cb): Prop => both((k, near) => {
  k.paint(body, 0.9).box(0.32, 0.5, 0.2, 0, 0.25, 0).paint(cap, 0.7).plate(0.16, near ? 24 : 8, 0.198, 0, 0.5, 0); // the lower half of the disc is inside the stone
}, 30, 160, 0.35, 0.5);

// -------------------------------------------------------------------------------------------------------- the pavement

/** Pay to park. */
export const meter = (s: Side): Prop => both((k, near) => {
  if (!s.american) { // one machine for the street
    // a case with rounded edges on a plinth, a slanted hood with a solar panel on it, a sign for parking on both sides, and behind it a door with its lock
    const steel = s.cc === 'US' || s.cc === 'CA', body = s.cc === 'FR' ? 0x3f5c4e : steel ? 0x858b8e : 0x34434f, seg = near ? 20 : 8;
    k.paint(0x2a2d2f, 0.7).loft([[0, 0, 0.165, 0.135], [0.09, 0, 0.165, 0.135]], seg, 6);
    k.paint(body, steel ? 0.38 : 0.45, steel ? 0.75 : 0.3).loft([[0.09, 0, 0.15, 0.12], [1.36, 0, 0.15, 0.12], [1.4, 0.004, 0.158, 0.132], [1.5, 0, 0.158, 0.13], [1.56, -0.02, 0.15, 0.1], [1.585, -0.035, 0.12, 0.07]], seg, 6);
    k.paint(0x2456a0, 0.45).box(0.235, 0.17, 0.25, 0, 1.27, 0);
    if (!near) return;
    k.paint(0xe9ebe8, 0.45);
    for (const [w, h, x, y] of [[0.022, 0.115, -0.026, 1.27], [0.05, 0.02, 0.002, 1.3175], [0.05, 0.02, 0.002, 1.2675], [0.02, 0.069, 0.028, 1.2925]]) k.tile(w, h, x, y, 0.1262).tile(w, h, -x, y, -0.1262, Math.PI); // P
    k.paint(0x16202c, 0.12, 0.2).box(0.2, 0.008, 0.11, 0, 1.55, 0.05, 0.55); // the panel that runs it
    k.paint(0x9db3a6, 0.15).tile(0.15, 0.08, 0, 1.12, 0.1212).paint(0x202325, 0.6).tile(0.19, 0.006, 0, 1.175, 0.1211).tile(0.055, 0.006, 0.055, 0.955, 0.1212).tile(0.1, 0.055, 0, 0.7, 0.1212).paint(0xc8cac8, 0.4, 0.5);
    for (let b = 0; b < 12; b++) k.box(0.014, 0.014, 0.006, -0.062 + (b % 3) * 0.022, 0.99 - Math.floor(b / 3) * 0.022, 0.121);
    k.paint(0x3a8f4a, 0.4).box(0.026, 0.026, 0.008, 0.055, 0.915, 0.121).paint(0xe6e4da, 0.6).tile(0.16, 0.12, 0, 0.83, 0.1212);
    k.paint(0x202325, 0.6).tile(0.004, 1.02, -0.118, 0.62, -0.1212, Math.PI).tile(0.004, 1.02, 0.118, 0.62, -0.1212, Math.PI).tile(0.236, 0.004, 0, 1.13, -0.1212, Math.PI).tile(0.236, 0.004, 0, 0.11, -0.1212, Math.PI).paint(0xb5b8b9, 0.3, 0.85).plate(0.014, 14, 0.012, 0.09, 0.72, -0.1212);
    k.paint(0xe2dfd2, 0.7).tile(0.09, 0.06, -0.04, 0.95, -0.1213, Math.PI).paint(0xb8452e, 0.6).tile(0.05, 0.035, 0.045, 0.52, -0.1213, Math.PI + 0.0); // what people stick on such a thing
    return;
  }
  k.paint(0x7c8184, 0.45, 0.6).bar([[0, 0, 0], [0, 0.5, 0], [0, 1.06, 0]], 0.03, 0.03, near ? 10 : 4);
  k.paint(0x51575b, 0.42, 0.4).loft([[1.04, 0, 0.045, 0.04], [1.1, 0, 0.075, 0.055], [1.3, 0, 0.088, 0.062], [1.42, 0, 0.08, 0.058], [1.48, 0, 0.055, 0.04], [1.5, 0, 0.02, 0.018]], near ? 14 : 6);
  if (near) k.paint(0x93a294, 0.15).tile(0.1, 0.055, 0, 1.38, 0.0635).paint(0x1b1d1f, 0.6).tile(0.11, 0.07, 0, 1.28, 0.064).tile(0.045, 0.006, 0, 1.2, 0.066).paint(0xc9b23a, 0.5).tile(0.09, 0.03, 0, 1.15, 0.0655).paint(0xb9bdbe, 0.3, 0.8).tile(0.02, 0.03, 0.03, 1.2, 0.0655);
}, 22, 100, 0.8, 0.9);
/** Sacks left out for the morning, knotted at the neck. */
export const sacks = (hue: number): Prop => both((k, near) => {
  // x, z, how wide, how high it stands, and what it lies on
  const at: [number, number, number, number, number][] = [[-0.72, 0.06, 0.34, 0.46, 0], [-0.16, 0.14, 0.38, 0.5, 0], [0.42, 0.05, 0.35, 0.44, 0], [0.95, -0.06, 0.3, 0.36, 0], [0.1, -0.42, 0.36, 0.46, 0], [-0.48, -0.44, 0.34, 0.42, 0], [0.66, -0.46, 0.31, 0.4, 0], [-0.4, -0.16, 0.32, 0.36, 0.3], [0.22, -0.16, 0.33, 0.38, 0.32]];
  at.slice(0, near ? 9 : 6).forEach(([x, z, r, h, y], i) => {
    const kitchen = i === 3 || i === 6; // a small white one from a kitchen among the big ones
    k.paint(kitchen ? 0xc4c6c1 : i % 3 === 1 ? hue + 0x040404 : hue, kitchen ? 0.5 : 0.4);
    k.sack(kitchen ? r * 0.8 : r, kitchen ? h * 0.85 : h, x, y, z, i * 1.9 + 0.7, near ? 40 : 8);
  });
  // boxes trodden flat and tied, leaning on the heap
  for (let i = 0; i < 4; i++) k.paint([0x7d6a52, 0x8a775d, 0x74614b, 0x82705a][i], 0.9).box(0.62 - i * 0.05, 0.44 + (i % 2) * 0.07, 0.008, -1.06 - i * 0.012, 0.225 + (i % 2) * 0.034, -0.2 - i * 0.016, -0.42, 0.5 - i * 0.05);
}, 22, 110, 0.4, 1);
export const cone = (): Prop => both((k, near) => {
  const n = near ? 18 : 7;
  k.paint(0x1d1f20, 0.8).box(0.37, 0.035, 0.37, 0, 0.02, 0).paint(0xd9531e, 0.5).turned([[0.135, 0.035], [0.105, 0.28]], 0, 0, n).paint(0xe6e6e0, 0.35).turned([[0.105, 0.28], [0.082, 0.43]], 0, 0, n).paint(0xd9531e, 0.5).turned([[0.082, 0.43], [0.07, 0.52]], 0, 0, n).paint(0xe6e6e0, 0.35).turned([[0.07, 0.52], [0.055, 0.62]], 0, 0, n).paint(0xd9531e, 0.5).turned([[0.055, 0.62], [0.032, 0.74], [0.028, 0.745], [0, 0.72]], 0, 0, n);
}, 25, 90, 0.35, 0.45);
/** Loops of cable nobody took away, hung on a pole. */
export const coil = (): Prop => both((k, near) => {
  k.paint(0x101112, 0.6);
  for (let i = 0; i < (near ? 4 : 2); i++) k.ring(0.26 - i * 0.018, 0.012, 0, 5.35 - i * 0.03, 0.2 + i * 0.022, near ? 22 : 8, Math.PI * 2, 0, near ? 5 : 3);
}, 30, 120, 5.3, 0.4);
/** The globe on a banded pole that stands at each end of a zebra in Britain. */
export const beacon = (): Prop => both((k, near) => {
  for (let i = 0; i < 9; i++) k.paint(i % 2 ? 0xe2e2dc : 0x141516, 0.45).bar([[0, i * 0.3, 0], [0, (i + 1) * 0.3, 0]], 0.04, 0.04, near ? 12 : 5);
  k.paint(0xe39a18, 0.35, 0, GLOW.lamp).ball(0.15, 0.15, 0.15, 0, 2.86, 0, near ? 16 : 7);
}, 35, 200, 1.5, 1.6);

export { arc, type V3 };
