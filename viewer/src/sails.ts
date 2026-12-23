// Boats on open water: whoever lives by a bay is out on it. Where the sea or a great lake lies off a town, sailing boats cross the wind there and
// back, motor boats and a ferry go their rounds, and on a wide water a ship passes far out. The water is measured; the boats are made up, and the
// receipt says so. Rivers are left to boats.ts.
//
// Each goes round a long narrow loop that was looked at beforehand: nowhere on it is land nearer than its room to turn. Where it is at a moment
// is worked out from the clock alone, so nothing is kept, and the same second shows the same bay.
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, attribute, cameraPosition, cos, dot, exp, float, floor, fract, length, max, min, mix, normalize, oneMinus, positionGeometry, positionWorld,
  property, renderGroup, sin, smoothstep, step, texture, transformNormalToView, uniform, varying, vec2, vec3, vec4,
} from './nodes';
import { solid } from './casters';
import { noiseTexture } from './noise';
import { Shell } from './trains-shapes';
import type { WorldDoc } from './load';
import type { V3 } from './props';
import type { Sky } from './sky';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type Kind = 'sloop' | 'yawl' | 'launch' | 'ferry' | 'ship';
/** a loop: its middle, the way it lies, half its straight, how tight its ends are, and where on it one is at nought */
interface Boat { kind: Kind; x: number; z: number; dx: number; dz: number; half: number; r: number; s: number; v: number; seed: number }

/** what a surface is: as painted, in the hull's colour, sailcloth, panes, or a lamp at night */
const OF = { plain: 0, hull: 1, cloth: 2, pane: 3, lamp: 4 };
const V: Record<Kind, number> = { sloop: 2.9, yawl: 3.5, launch: 8.5, ferry: 13, ship: 5.6 };
const ROUND: Record<Kind, number> = { sloop: 16, yawl: 22, launch: 45, ferry: 110, ship: 300 };
/** half the length, for the wake, and how high it stands: what is smaller than half a pixel isn't drawn */
const LONG: Record<Kind, number> = { sloop: 5.4, yawl: 8.6, launch: 4.2, ferry: 19, ship: 122 };
const REACH = 6600, CELL = 110, FALL = (1 - 0.13) / (2 * 6371008.8);

const rnd = (i: number, j = 0): number => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };

// ------------------------------------------------------------------------------------------------ the shapes. +z is forward, y = 0 the water, +x to lee

/** A bent sheet, u and v from 0 to 1. `inward`: which side of it is out doesn't matter for cloth, does for a hull. */
function sheet(k: Shell, nu: number, nv: number, f: (u: number, v: number) => V3, out: (p: V3) => V3): void {
  const at = Array.from({ length: nu + 1 }, (_, i) => Array.from({ length: nv + 1 }, (_, j) => f(i / nu, j / nv))), e = 1e-3;
  const nor = (i: number, j: number): V3 => {
    const u = Math.min(1 - e, i / nu), v = Math.min(1 - e, j / nv), p = f(u, v), a = f(u + e, v), b = f(u, v + e), s = [a[0] - p[0], a[1] - p[1], a[2] - p[2]], t = [b[0] - p[0], b[1] - p[1], b[2] - p[2]];
    const n: V3 = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]], l = Math.hypot(...n), w = out(p);
    if (l < 1e-12) return w;
    const g = n[0] * w[0] + n[1] * w[1] + n[2] * w[2] < 0 ? -l : l;
    return [n[0] / g, n[1] / g, n[2] / g];
  };
  const ns = at.map((r, i) => r.map((_, j) => nor(i, j)));
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) k.face([at[i][j], at[i + 1][j], at[i + 1][j + 1], at[i][j + 1]], [ns[i][j], ns[i + 1][j], ns[i + 1][j + 1], ns[i][j + 1]]);
}

/** A hull from the water up: half its beam and its height along it, t from stern to bow. */
function hull(k: Shell, long: number, half: (t: number) => number, top: (t: number) => number, flare: number, boot: number): void {
  const z = (t: number): number => (t - 0.5) * long;
  for (const e of [1, -1]) {
    const f = (y0: (t: number) => number, y1: (t: number) => number) => (u: number, t: number): V3 => { const y = y0(t) + (y1(t) - y0(t)) * u, h = y / top(t); return [e * Math.max(0.0, half(t) * (1 - flare * (1 - h) ** 2 * (0.4 + t))), y, z(t) + (t > 0.5 ? (t - 0.5) * 2 : 0) * (h - 1) * top(1) * 0.55]; };
    k.paint(0x3a2020, 0.6); sheet(k, 1, 14, f(() => -0.5, () => boot), () => [e, 0, 0]);
    k.paint(0xffffff, 0.22, 0, OF.hull); sheet(k, 3, 18, f(() => boot, top), () => [e, 0, 0]);
  }
  k.paint(0xffffff, 0.22, 0, OF.hull).face([[-half(0) * (1 - flare * 0.4), -0.3, z(0)], [half(0) * (1 - flare * 0.4), -0.3, z(0)], [half(0), top(0), z(0)], [-half(0), top(0), z(0)]], [0, 0, -1]);
}
const deck = (k: Shell, long: number, half: (t: number) => number, y: (t: number) => number): void => sheet(k, 2, 14, (u, t) => [(u * 2 - 1) * half(t), y(t), (t - 0.5) * long], () => [0, 1, 0]);

/** Somebody aboard, as much of them as one sees from the shore. */
function hand(k: Shell, x: number, y: number, z: number, i: number): void {
  k.paint([0xb8322c, 0x20334f, 0xe8e4d8, 0xd9a02e, 0x2f5a4a][i % 5], 0.9).ball(0.21, 0.36, 0.17, x, y + 0.42, z, 7).paint([0xd9ab8b, 0x8a5a3c, 0xc48f6b][i % 3], 0.7).ball(0.1, 0.13, 0.11, x, y + 0.92, z, 7);
}

/** A sail between a straight edge (from a foot to a head) and a free one that has gone to lee, bellied like a wing. */
function cloth(k: Shell, foot: V3, head: V3, clew: V3, belly: number, roach: number, tip: number): void {
  k.way = 1; k.paint(0xf4f1e8, 0.85, 0, OF.cloth);
  sheet(k, 7, 12, (u, v) => {
    const w = u, a: V3 = [foot[0] + (head[0] - foot[0]) * v, foot[1] + (head[1] - foot[1]) * v, foot[2] + (head[2] - foot[2]) * v], wide = (1 - v) * (1 - tip) + tip + roach * Math.sin(Math.PI * Math.min(1, v)) * 0.12;
    const cx = clew[0] - foot[0], cy = clew[1] - foot[1], cz = clew[2] - foot[2], twist = 1 + v * 0.55, l = Math.hypot(cx, cz), full = belly * l * wide * 4 * (w ** 0.72) * (1 - w ** 0.9 * 0.999) * 0.9;
    return [a[0] + cx * twist * wide * w + (full * -cz) / l, a[1] + cy * wide * w, a[2] + cz * wide * w + (full * cx) / l];
  }, () => [1, 0, 0.2]);
  k.way = 0;
}

function sloop(k: Shell): void {
  const L = 10.8, half = (t: number): number => 1.72 * (t < 0.42 ? 0.72 + 0.28 * Math.sin((t / 0.42) * Math.PI * 0.5) : Math.max(0.01, 1 - ((t - 0.42) / 0.58) ** 2.1)), top = (t: number): number => 0.98 + 0.34 * t * t;
  hull(k, L, half, top, 0.42, 0.10);
  k.paint(0xcbbd9f, 0.8); deck(k, L, (t) => half(t) - 0.03, (t) => top(t) - 0.04);
  // a low cabin with long dark panes, and the well behind it with whoever sails her
  k.paint(0xf3f1ea, 0.35).box(1.9, 0.44, 3.3, 0, 1.30, 0.55).box(1.5, 0.36, 1.0, 0, 1.28, 2.5).paint(0x14191d, 0.12, 0.2, OF.pane).box(1.92, 0.16, 2.4, 0, 1.36, 0.5);
  k.paint(0x6a5a45, 0.9).box(1.5, 0.05, 2.5, 0, 1.03, -2.6);
  hand(k, -0.72, 1.05, -2.2, 0); hand(k, -0.75, 1.05, -2.9, 1); hand(k, 0.15, 1.02, -3.7, 2); hand(k, 0.7, 1.05, -1.7, 3);
  const M = 1.05, H = 14.2;
  k.paint(0xd6d9da, 0.35, 0.7).bar([[0, 1.1, M], [0, H, M - 0.12]], 0.085, 0.05, 6);
  k.paint(0x9aa0a4, 0.4, 0.8).bar([[0, 1.3, 5.3], [0, 12.6, M]], 0.012, 0.012, 3).bar([[0, 1.1, -5.3], [0, H, M - 0.1]], 0.012, 0.012, 3);
  for (const e of [1, -1]) k.bar([[e * 1.62, 1.12, M], [e * 0.95, 7.4, M], [0, 13.2, M - 0.1]], 0.012, 0.012, 3).bar([[0, 7.4, M], [e * 0.95, 7.4, M]], 0.025, 0.02, 4);
  k.way = 1; k.paint(0xd6d9da, 0.35, 0.6).bar([[0, 2.0, M - 0.1], [1.75, 2.0, M - 4.1]], 0.07, 0.06, 6); k.way = 0;
  cloth(k, [0, 2.1, M - 0.1], [0, 13.7, M - 0.14], [1.75, 2.08, M - 4.1], 0.06, 0.9, 0.05);
  cloth(k, [0, 1.5, 5.15], [0, 12.2, M + 0.18], [1.0, 1.9, 0.35], 0.08, 0, 0.02);
  // rail and stern
  k.paint(0xc9cdd0, 0.35, 0.8); for (const e of [1, -1]) k.bar(Array.from({ length: 9 }, (_, i): V3 => { const t = 0.03 + (i / 8) * 0.95; return [e * (half(t) - 0.06), top(t) + 0.58, (t - 0.5) * L]; }), 0.014, 0.014, 3);
  k.paint(0xffffff, 0.5, 0, OF.lamp).ball(0.09, 0.09, 0.09, 0, H + 0.1, M - 0.12, 6);
}

/** Two masts, fifteen metres and more. */
function yawl(k: Shell): void {
  const L = 17.2, half = (t: number): number => 2.2 * (t < 0.45 ? 0.55 + 0.45 * Math.sin((t / 0.45) * Math.PI * 0.5) : Math.max(0.01, 1 - ((t - 0.45) / 0.55) ** 2)), top = (t: number): number => 1.15 + 0.62 * t * t + 0.12 * (1 - t) ** 2;
  hull(k, L, half, top, 0.45, 0.14);
  k.paint(0xa98c62, 0.7); deck(k, L, (t) => half(t) - 0.04, (t) => top(t) - 0.05);
  k.paint(0x7a4a2a, 0.35).box(2.2, 0.5, 4.2, 0, 1.55, 0.6).box(1.7, 0.4, 1.6, 0, 1.6, 4.2).paint(0x14191d, 0.12, 0.2, OF.pane).box(2.22, 0.18, 3.4, 0, 1.62, 0.6);
  for (let i = 0; i < 5; i++) hand(k, i % 2 ? 0.85 : -0.9, 1.18, -2.4 - i * 0.62, i);
  for (const [m, h, b, y] of [[2.6, 19.4, 6.2, 2.5], [-5.6, 12.4, 3.4, 2.4]]) {
    k.paint(0xb98a52, 0.4).bar([[0, 1.3, m], [0, h, m - 0.25]], 0.13, 0.07, 7);
    k.paint(0x8d9296, 0.4, 0.8); for (const e of [1, -1]) k.bar([[e * 1.9, 1.4, m - 0.3], [0, h * 0.93, m - 0.2]], 0.016, 0.016, 3);
    k.way = 1; k.paint(0xb98a52, 0.45).bar([[0, y, m - 0.15], [b * 0.38, y, m - b * 0.92]], 0.09, 0.07, 6); k.way = 0;
    cloth(k, [0, y + 0.1, m - 0.14], [0, h - 0.5, m - 0.25], [b * 0.38, y + 0.08, m - b * 0.92], 0.06, 0.8, 0.05);
  }
  cloth(k, [0, 2.1, 8.4], [0, 17.2, 2.7], [1.35, 2.5, 1.9], 0.08, 0, 0.02);
  k.paint(0x8d9296, 0.4, 0.8).bar([[0, 1.9, 8.6], [0, 17.6, 2.6]], 0.016, 0.016, 3);
  k.paint(0xffffff, 0.5, 0, OF.lamp).ball(0.1, 0.1, 0.1, 0, 19.5, 2.35, 6);
}

function launch(k: Shell): void {
  const L = 8.4, half = (t: number): number => 1.32 * (t < 0.5 ? 0.94 + 0.06 * t * 2 : Math.max(0.01, 1 - ((t - 0.5) / 0.5) ** 2.4)), top = (t: number): number => 0.95 + 0.45 * t * t;
  hull(k, L, half, top, 0.38, 0.12);
  k.paint(0xe9e7e0, 0.5); deck(k, L, (t) => half(t) - 0.03, (t) => top(t) - 0.06);
  k.paint(0xf3f1ea, 0.35).box(1.9, 0.95, 2.2, 0, 1.45, 0.7).box(2.1, 0.06, 3.0, 0, 2.02, 0.4).paint(0x14191d, 0.1, 0.2, OF.pane).box(1.93, 0.42, 2.0, 0, 1.68, 0.75);
  hand(k, -0.5, 1.0, -1.6, 1); hand(k, 0.55, 1.0, -2.2, 3); k.paint(0x15171a, 0.4).box(0.5, 0.8, 0.55, 0, 1.15, -4.2);
  k.paint(0xffffff, 0.5, 0, OF.lamp).ball(0.07, 0.07, 0.07, 0, 2.3, 0.2, 6);
}

/** A ferry on two hulls, glazed all round, with an open deck on top. */
function ferry(k: Shell): void {
  const L = 38;
  for (const e of [1, -1]) {
    const half = (t: number): number => 1.35 * (t < 0.7 ? 1 : Math.max(0.01, 1 - ((t - 0.7) / 0.3) ** 2)), z = (t: number): number => (t - 0.5) * L;
    for (const s of [1, -1]) { k.paint(0xffffff, 0.3, 0, OF.hull); sheet(k, 1, 10, (u, t) => [e * 3.6 + s * half(t), -0.4 + 2.9 * u, z(t) + (t > 0.5 ? (u - 1) * (t - 0.5) * 3 : 0)], () => [s, 0, 0]); }
    k.face([[e * 3.6 - 1.35, -0.4, z(0)], [e * 3.6 + 1.35, -0.4, z(0)], [e * 3.6 + 1.35, 2.5, z(0)], [e * 3.6 - 1.35, 2.5, z(0)]], [0, 0, -1]);
  }
  k.paint(0xf2f3f2, 0.35).box(9.9, 0.7, L - 4, 0, 2.6, -1).box(9.8, 0.9, 30, 0, 5.05, -1.5).box(9.4, 0.5, 25, 0, 7.5, -3).box(9.4, 0.12, 25, 0, 5.56, -3);
  k.paint(0x10161a, 0.08, 0.25, OF.pane).box(9.7, 1.7, 29.6, 0, 3.8, -1.5).box(9.1, 1.5, 14, 0, 6.5, 1.5);
  k.paint(0xf2f3f2, 0.35).box(6.2, 0.35, 4.6, 0, 9.35, 6).box(6.0, 0.6, 4.4, 0, 8.0, 6); k.paint(0x10161a, 0.08, 0.25, OF.pane).box(5.9, 1.0, 4.3, 0, 8.7, 6);
  k.paint(0xf2f3f2, 0.35); for (const e of [1, -1]) for (let i = 0; i < 7; i++) k.box(0.12, 2.0, 0.12, e * 4.6, 6.5, -14.5 + i * 1.8);
  for (let i = 0; i < 16; i++) hand(k, (rnd(i, 2) - 0.5) * 8, 7.75, -14.5 + rnd(i, 3) * 13, i);
  k.paint(0xd9dcdc, 0.4).bar([[0, 9.5, 5], [0, 13.2, 4.4]], 0.16, 0.08, 6).box(2.4, 0.12, 0.3, 0, 11.4, 4.7);
  k.paint(0xffffff, 0.5, 0, OF.lamp).ball(0.16, 0.16, 0.16, 0, 13.3, 4.4, 6).ball(0.14, 0.14, 0.14, 0, 5.6, 14.4, 6);
}

/** Boxes from the other side of the world: 244 m of them. */
function ship(k: Shell): void {
  const L = 244, half = (t: number): number => 16.1 * (t < 0.08 ? 0.86 + t * 1.75 : t < 0.78 ? 1 : Math.max(0.02, 1 - ((t - 0.78) / 0.22) ** 2.2)), top = (t: number): number => 13.5 + (t > 0.9 ? 4.2 * Math.min(1, (t - 0.9) * 25) : 0);
  hull(k, L, half, top, 0.14, 2.6);
  k.paint(0x6b3a30, 0.8); deck(k, L, (t) => half(t) - 0.1, (t) => top(t) - 0.5);
  const paint = [0x8f2f26, 0x1f4a78, 0x2f6b4a, 0xb9b4a6, 0xc4682a, 0x5a6066, 0x24303f, 0xd8d4c8, 0x7a2430];
  for (let r = 0; r < 14; r++) {
    const z = 88 - r * 13.6 - (r > 9 ? 17 : 0), t = z / L + 0.5, n = Math.max(3, Math.floor((half(Math.min(0.97, t + 0.03)) * 2 - 0.6) / 2.5)), tiers = 3 + Math.floor(rnd(r, 5) * 3.4);
    for (let c = 0; c < n; c++) { const up = Math.max(1, tiers - (rnd(r, c + 20) < 0.25 ? 1 : 0)); for (let y = 0; y < up; y++) if (c < 2 || c > n - 3 || y > up - 2) k.paint(paint[Math.floor(rnd(r * 31 + c, y + 40) * paint.length)], 0.7).box(2.4, 2.54, 12.6, (c - (n - 1) / 2) * 2.5, 14.9 + y * 2.6, z); }
  }
  k.paint(0xeeeeea, 0.45).box(31, 26, 11, 0, 26.5, -55).box(33, 2.6, 7, 0, 40.6, -54).paint(0x10161a, 0.1, 0.2, OF.pane).box(31.1, 1.5, 7.1, 0, 40.9, -54);
  for (let i = 0; i < 7; i++) k.box(26, 0.9, 11.1, 0, 17.5 + i * 3, -55);
  k.paint(0x274a6d, 0.5).box(8, 14, 9, 0, 34, -70).paint(0xeeeeea, 0.45).bar([[0, 42, -53], [0, 54, -53]], 0.5, 0.25, 6);
  k.paint(0xffffff, 0.5, 0, OF.lamp).ball(0.6, 0.6, 0.6, 0, 54.5, -53, 6).ball(0.6, 0.6, 0.6, 0, 24, 114, 6);
}

const SHAPE: Record<Kind, (k: Shell) => void> = { sloop, yawl, launch, ferry, ship };
const HULLS: Record<Kind, number[]> = {
  sloop: [0xf1f0ea, 0xf1f0ea, 0xe9e6dc, 0x1c2f52, 0x7d1f22, 0x1d4a3c, 0x23262b], yawl: [0xf1f0ea, 0x1c2f52, 0x1b2a24], launch: [0xf4f3ee, 0xf4f3ee, 0x27405f, 0x9b2a26], ferry: [0xf4f5f4, 0x16294a], ship: [0x17263b, 0x5a1f1c, 0x1e4a3a, 0x2a2d31],
};

// ------------------------------------------------------------------------------------------------ where they go

/** The open water off a town, as a chart: how far it is to land from each cell's middle. */
interface Chart { n: number; far: Float32Array; y: (x: number, z: number) => number; area: number }

/** The lake they sail on where there is no sea, as its place among the bodies of water; -1 for none. */
export function broadest(doc: WorldDoc): number {
  if ((doc.water?.sea?.level ?? doc.ocean?.level ?? null) !== null) return -1;
  const all = doc.water?.bodies ?? [];
  return all.reduce((most, b, i) => (b.level !== null && b.ice === undefined && b.area > 4e6 && (most < 0 || b.area > all[most].area) ? i : most), -1);
}

/** Which cells of a chart a sheet of water lies in, by its triangles, x and z of each corner: a valley below a dam is lower than the lake behind it, and dry. */
export function covered(corners: Float32Array, n: number, cell: number, reach: number): Uint8Array {
  const out = new Uint8Array(n * n), to = (v: number): number => (v + reach) / cell - 0.5;
  for (let t = 0; t + 5 < corners.length; t += 6) {
    const [ax, az, bx, bz, cx, cz] = [0, 1, 2, 3, 4, 5].map((k) => to(corners[t + k])), area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (!area) continue;
    for (let j = Math.max(0, Math.ceil(Math.min(az, bz, cz))); j <= Math.min(n - 1, Math.floor(Math.max(az, bz, cz))); j++) for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); i <= Math.min(n - 1, Math.floor(Math.max(ax, bx, cx))); i++) {
      const u = ((bx - i) * (cz - j) - (cx - i) * (bz - j)) / area, v = ((cx - i) * (az - j) - (ax - i) * (cz - j)) / area;
      if (u >= 0 && v >= 0 && u + v <= 1) out[j * n + i] = 1;
    }
  }
  return out;
}

function chart(doc: WorldDoc, height: (x: number, z: number) => number, sheet: Float32Array | null): Chart | null {
  const sea = doc.water?.sea?.level ?? doc.ocean?.level, lake = doc.water?.bodies?.[broadest(doc)];
  if (doc.water?.sea?.ice !== undefined) return null;
  const level = sea ?? lake?.level;
  if (level === undefined || level === null) return null;
  const y = (x: number, z: number): number => level - (sea === undefined ? 0 : (x * x + z * z) * FALL);
  const n = Math.ceil((2 * REACH) / CELL), far = new Float32Array(n * n), at = (i: number): number => (i + 0.5) * CELL - REACH;
  if (lake && !sheet) return null;
  const on = lake ? covered(sheet!, n, CELL, REACH) : null;
  let wet = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = at(i), z = at(j); const w = on ? on[j * n + i] > 0 : height(x, z) < level - 0.12; far[j * n + i] = w ? 1e6 : 0; wet += +w; }
  // twice over it, once from each corner: near enough to the true distance
  const D = CELL * Math.SQRT2;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const c = j * n + i; if (i) far[c] = Math.min(far[c], far[c - 1] + CELL); if (j) far[c] = Math.min(far[c], far[c - n] + CELL); if (i && j) far[c] = Math.min(far[c], far[c - n - 1] + D); if (i < n - 1 && j) far[c] = Math.min(far[c], far[c - n + 1] + D); }
  for (let j = n - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) { const c = j * n + i; if (i < n - 1) far[c] = Math.min(far[c], far[c + 1] + CELL); if (j < n - 1) far[c] = Math.min(far[c], far[c + n] + CELL); if (i < n - 1 && j < n - 1) far[c] = Math.min(far[c], far[c + n + 1] + D); if (i && j < n - 1) far[c] = Math.min(far[c], far[c + n - 1] + D); }
  return { n, far, y, area: wet * CELL * CELL };
}
/** Metres to land, at least: half a cell is taken off, for the shore may cross the next one anywhere. */
const room = (c: Chart, x: number, z: number): number => { const i = Math.floor((x + REACH) / CELL), j = Math.floor((z + REACH) / CELL); return i < 0 || j < 0 || i >= c.n || j >= c.n ? -1 : c.far[j * c.n + i] - CELL; };

/** Loops that fit: across the wind for what sails, any way for the rest; more of them near, where somebody sees them. */
function fleet(c: Chart, wind: number, seed: number): Boat[] {
  const out: Boat[] = [], km2 = c.area / 1e6, many: [Kind, number, number, number][] = [
    ['sloop', Math.min(34, Math.round(km2 * 1.1) + 2), 260, 800], ['yawl', Math.min(5, Math.round(km2 * 0.12)), 400, 1100], ['launch', Math.min(8, Math.round(km2 * 0.25) + 1), 400, 1500],
    ['ferry', km2 > 5 ? Math.min(3, 1 + Math.floor(km2 / 25)) : 0, 1000, 2600], ['ship', km2 > 18 ? 1 : 0, 1400, 3600]];
  let id = seed;
  for (const [kind, n, least, most] of many) for (let k = 0; k < n; k++) for (let go = 0; go < 90; go++) {
    id++;
    const far = kind === 'ship' ? 2000 + 4200 * rnd(id, 1) : REACH * 0.94 * rnd(id, 1) ** 1.1, a = rnd(id, 2) * Math.PI * 2, x = Math.cos(a) * far, z = Math.sin(a) * far;
    const half = (least + (most - least) * rnd(id, 3) * (1 - go / 90)) / 2, turn = kind === 'sloop' || kind === 'yawl' ? wind + Math.PI / 2 + (rnd(id, 4) - 0.5) * 0.9 : rnd(id, 4) * Math.PI * 2, dx = Math.cos(turn), dz = Math.sin(turn), r = ROUND[kind];
    let ok = true;
    for (let s = -half - r; ok && s <= half + r; s += 60) ok = room(c, x + dx * s, z + dz * s) > r + (kind === 'ship' ? 120 : 25);
    // nobody sails through anybody: loops keep clear of each other
    if (ok) ok = !out.some((o) => { for (let s = -half - r; s <= half + r; s += 40) { const px = x + dx * s - o.x, pz = z + dz * s - o.z, u = Math.max(-o.half - o.r, Math.min(o.half + o.r, px * o.dx + pz * o.dz)); if (Math.hypot(px - o.dx * u, pz - o.dz * u) < r + o.r + 14) return true; } return false; });
    if (!ok) continue;
    out.push({ kind, x, z, dx, dz, half, r, s: rnd(id, 5) * 1e4, v: V[kind] * (0.85 + rnd(id, 6) * 0.3), seed: rnd(id, 7) });
    break;
  }
  return out;
}

/** Where on its loop a boat is after so many metres: down the one side, round, and back up the other. */
function on(b: Boat, s: number, to: { x: number; z: number; yaw: number }): void {
  const line = 2 * b.half, bend = Math.PI * b.r, all = 2 * (line + bend);
  s = ((s % all) + all) % all;
  let u: number, w: number, fu: number, fw: number;
  const back = s >= line + bend, q = back ? s - line - bend : s, e = back ? -1 : 1;
  if (q < line) { u = e * (q - b.half); w = e * -b.r; fu = e; fw = 0; } else { const a = (q - line) / b.r; u = e * (b.half + Math.sin(a) * b.r); w = e * -Math.cos(a) * b.r; fu = e * Math.cos(a); fw = e * Math.sin(a); }
  to.x = b.x + b.dx * u - b.dz * w; to.z = b.z + b.dz * u + b.dx * w;
  to.yaw = Math.atan2(b.dx * fu - b.dz * fw, b.dz * fu + b.dx * fw);
}

// ------------------------------------------------------------------------------------------------ as drawn

export class Sails {
  readonly group = new THREE.Group();
  readonly notes: WorldDoc['receipt'] = [];
  readonly boats: Boat[] = [];
  private readonly drawn: { boats: Boat[]; at: THREE.InstancedBufferAttribute; lie: THREE.InstancedBufferAttribute; body: THREE.InstancedBufferGeometry; wake: THREE.InstancedBufferGeometry }[] = [];
  private readonly unit = uniform(4).setGroup(renderGroup) as N;
  private readonly time = uniform(0).setGroup(renderGroup) as N;
  private readonly to = { x: 0, z: 0, yaw: 0 };
  private readonly y: Chart['y'] = () => 0;

  constructor(doc: WorldDoc, private readonly sky: Sky, height: (x: number, z: number) => number, sheet: Float32Array | null) {
    if (!doc.streets?.length || (!doc.ocean && !doc.water?.bodies?.length) || new URLSearchParams(location.search).get('sails') === 'off') return;
    const c = chart(doc, height, sheet);
    if (!c || c.area < 1.2e6) return;
    this.y = c.y;
    const w = sky.wind.value as THREE.Vector2;
    this.boats = fleet(c, Math.atan2(w.y, w.x), 11);
    if (!this.boats.length) return;
    const body = this.material(), wake = this.foam();
    for (const kind of Object.keys(SHAPE) as Kind[]) {
      const some = this.boats.filter((b) => b.kind === kind);
      if (!some.length) continue;
      const k = new Shell(6); SHAPE[kind](k);
      const n = some.length, at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), lie = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), hue = new Float32Array(n * 3), col = new THREE.Color();
      at.setUsage(THREE.DynamicDrawUsage); lie.setUsage(THREE.DynamicDrawUsage);
      some.forEach((b, i) => { const l = HULLS[kind]; col.set(l[Math.floor(b.seed * l.length)]); hue.set([col.r, col.g, col.b], i * 3); });
      const make = (from: THREE.BufferGeometry, m: THREE.Material, order: number): THREE.InstancedBufferGeometry => {
        const g = new THREE.InstancedBufferGeometry();
        for (const [name, a] of Object.entries(from.attributes)) g.setAttribute(name, a);
        g.setIndex(from.index); g.setAttribute('at', at); g.setAttribute('lie', lie); g.setAttribute('hue', new THREE.InstancedBufferAttribute(hue, 3)); g.instanceCount = n;
        const mesh = new THREE.Mesh(g, m);
        mesh.frustumCulled = false; mesh.renderOrder = order;
        this.group.add(mesh);
        return g;
      };
      this.drawn.push({ boats: some, at, lie, body: make(k.done(), body, 0), wake: make(wakeOf(kind), wake, 6) });
    }
    const f = (q: Kind[], one: string, more: string): string[] => { const m = this.boats.filter((b) => q.includes(b.kind)).length; return m ? [`${m} ${m > 1 ? more : one}`] : []; };
    this.notes.push({ part: 'boats on open water', how: 'invented', source: 'Photocopy', detail: `${[...f(['sloop', 'yawl'], 'sailing boat', 'sailing boats'), ...f(['launch'], 'motor boat', 'motor boats'), ...f(['ferry'], 'ferry', 'ferries'), ...f(['ship'], 'ship', 'ships')].join(', ')}: the water is measured, who is out on it is made up` } as WorldDoc['receipt'][number]);
  }

  update(camera: THREE.PerspectiveCamera, time: number): void {
    if (!this.drawn.length) return;
    this.unit.value = 0.32 / this.sky.exposure; this.time.value = time;
    const w = this.sky.wind.value as THREE.Vector2, l = Math.hypot(w.x, w.y) || 1, wx = w.x / l, wz = w.y / l, dark = this.sky.darkness.value as number, eye = camera.position, p = this.to;
    for (const d of this.drawn) {
      let n = 0;
      for (const b of d.boats) {
        // after dark whoever sails for pleasure is home, but for one in five
        if (dark > 0.6 && b.kind !== 'ferry' && b.kind !== 'ship' && b.seed > 0.2) continue;
        on(b, b.s + b.v * time, p);
        const y = this.y(p.x, p.z), sail = b.kind === 'sloop' || b.kind === 'yawl', lee = Math.max(-1, Math.min(1, (wx * Math.cos(p.yaw) - wz * Math.sin(p.yaw)) * 1.7));
        if (Math.hypot(p.x - eye.x, p.z - eye.z) < 40) continue; // (nobody wants a keel through their head)
        const roll = b.kind === 'ship' ? 0.002 : b.kind === 'ferry' ? 0.008 : 0.03;
        d.at.setXYZW(n, p.x, y + Math.sin(time * 0.9 + b.seed * 40) * (b.kind === 'ship' ? 0 : 0.07), p.z, p.yaw);
        d.lie.setXYZW(n, (sail ? lee * (0.17 + b.seed * 0.1) : 0) + Math.sin(time * 1.1 + b.seed * 90) * roll, sail ? lee : 1, b.seed, b.kind === 'launch' ? -0.05 : Math.sin(time * 0.8 + b.seed * 60) * roll * 0.5);
        n++;
      }
      d.at.needsUpdate = d.lie.needsUpdate = true;
      d.body.instanceCount = d.wake.instanceCount = n;
    }
    this.group.visible = eye.y < 6000;
  }

  private material(): THREE.Material {
    const m = solid(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide })), { sky, unit } = this;
    const at = attribute('at', 'vec4') as N, lie = attribute('lie', 'vec4') as N, stuff = attribute('stuff', 'vec3') as N, sail = step(0.5, attribute('way', 'float') as N) as N;
    // what the wind has taken lies to lee; then she heels, dips and turns to where she is going
    const over = (v: N): N => { const x = v.x.mul(mix(float(1), lie.y, sail)).toVar(), c = cos(lie.x), s = sin(lie.x), cp = cos(lie.w), sp = sin(lie.w), x1 = x.mul(c).add(v.y.mul(s)), y1 = v.y.mul(c).sub(x.mul(s)), y2 = y1.mul(cp).sub(v.z.mul(sp)), z2 = v.z.mul(cp).add(y1.mul(sp)), cy = cos(at.w), sy = sin(at.w); return vec3(x1.mul(cy).add(z2.mul(sy)), y2, z2.mul(cy).sub(x1.mul(sy))); };
    m.positionNode = Fn(() => over(positionGeometry).add(at.xyz))();
    const nW = varying(Fn(() => over(attribute('normal', 'vec3') as N))()) as N, own = varying(vec4(attribute('paint', 'vec3') as N, stuff.x)) as N, kind = varying(vec2(stuff.y, stuff.z)) as N, hue = varying(attribute('hue', 'vec3') as N) as N, P = varying(positionGeometry) as N, seed = varying(lie.z) as N;
    const pE = property('vec3', 'sailGlow'), pN = property('vec3', 'sailNormal'), pR = property('float', 'sailRough');
    m.colorNode = Fn(() => {
      const col = own.rgb.toVar(), n = normalize(nW).toVar(), glow = vec3(0).toVar(), rough = own.a.toVar(), what = floor(kind.y.add(0.5)).toVar(), sun = vec3(sky.sunDir), eye = normalize(cameraPosition.sub(positionWorld));
      n.assign(n.mul(step(0, dot(n, eye)).mul(2).sub(1)));
      If(what.equal(OF.hull), () => { col.assign(hue); });
      If(what.equal(OF.cloth), () => {
        // cloth lets a third of the sun through: seen from its dark side it is still bright. Seams across it, and one jib in four in a colour
        const lit = dot(n, sun).toVar(), back = step(lit, 0);
        n.assign(mix(n, n.negate(), back)); col.assign(mix(vec3(0.86, 0.85, 0.80), vec3(0.80, 0.74, 0.60), step(0.72, seed)));
        col.mulAssign(mix(float(1), float(0.80), back)).mulAssign(oneMinus(smoothstep(0.93, 1, fract(P.y.mul(0.95).add(P.z.mul(0.12)))).mul(0.10)));
      });
      If(what.equal(OF.pane), () => { glow.assign(vec3(1, 0.80, 0.52).mul(unit).mul(sky.darkness).mul(0.55)); });
      If(what.equal(OF.lamp), () => { glow.assign(vec3(1, 0.95, 0.85).mul(unit).mul(sky.darkness).mul(6)); });
      pE.assign(glow); pN.assign(normalize(n)); pR.assign(rough);
      return vec4(col, 1);
    })();
    m.normalNode = transformNormalToView(pN); m.roughnessNode = pR; m.metalnessNode = kind.x; m.emissiveNode = pE;
    return m;
  }

  /** The white water behind them and along their sides. */
  private foam(): THREE.Material {
    const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const at = attribute('at', 'vec4') as N, w = attribute('way3', 'vec3') as N, cy = cos(at.w), sy = sin(at.w), p = positionGeometry as N;
    const spot = vec3(at.x.add(p.x.mul(cy)).add(p.z.mul(sy)), at.y, at.z.add(p.z.mul(cy)).sub(p.x.mul(sy)));
    // drawn a little nearer than the water it lies on, or the two would fight for the same place far out
    m.positionNode = Fn(() => { const q = spot.add(vec3(0, 0.12, 0)).toVar(), off = cameraPosition.sub(q).toVar(), l = length(off); return q.add(off.div(max(l, 0.01)).mul(min(l.mul(0.006), 14))); })();
    const u = varying(w) as N, Q = varying(vec2(spot.x, spot.z)) as N;
    m.normalNode = transformNormalToView(vec3(0, 1, 0)); m.roughnessNode = float(0.9); m.metalnessNode = float(0);
    m.colorNode = Fn(() => {
      // u.x: 0 at the bow to 1 where it has gone; u.y: across, in half widths there; u.z: how much of it is white
      const n = texture(noiseTexture(), Q.mul(0.021)).g.mul(0.55).add(texture(noiseTexture(), Q.mul(0.083)).b.mul(0.45)).toVar(), fine = texture(noiseTexture(), Q.mul(0.37)).r, y = abs(u.y).add(n.sub(0.5).mul(0.34)).toVar();
      const arm = exp(y.sub(0.80).mul(6).pow(2).negate()).mul(0.5), mid = exp(y.mul(2.7).pow(2).negate()), fade = oneMinus(u.x).pow(2);
      const a = arm.mul(oneMinus(u.x).pow(3)).add(mid.mul(fade)).mul(u.z).mul(smoothstep(0.15, 0.85, n.mul(0.6).add(fine.mul(0.4)).add(fade.mul(0.3)).sub(u.x.mul(0.12)))).toVar();
      return vec4(vec3(0.86, 0.89, 0.90), min(a, 0.92));
    })();
    return m;
  }
}

/** A fan on the water from the bow back, widening as wakes do. */
function wakeOf(kind: Kind): THREE.BufferGeometry {
  const half = LONG[kind], [long, open, white] = ({ sloop: [26, 0.13, 0.55], yawl: [42, 0.13, 0.6], launch: [85, 0.17, 1], ferry: [230, 0.10, 1], ship: [620, 0.07, 0.8] } as Record<Kind, [number, number, number]>)[kind], pos: number[] = [], way: number[] = [], ix: number[] = [], beam = half * (kind === 'ferry' ? 0.27 : 0.13);
  for (let i = 0; i <= 14; i++) { const t = (i / 14) ** 1.4, z = half * 0.93 - t * (long + half * 2), w = beam * Math.min(1, t * 12) + 0.15 + t * (long + half * 2) * open; for (let j = 0; j <= 8; j++) { const u = j / 4 - 1; pos.push(u * w, 0, z); way.push(t, u, white); } }
  for (let i = 0; i < 14; i++) for (let j = 0; j < 8; j++) { const a = i * 9 + j; ix.push(a, a + 1, a + 10, a, a + 10, a + 9); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('way3', new THREE.Float32BufferAttribute(way, 3)); g.setIndex(ix);
  return g;
}
