// Parts of houses that somebody saw in a photo and wrote down as a box with a name (draft/facts.ts, `boxes`): each fills its box and has the shape such a thing has. Its face looks along +z, `w` is how
// broad that is, `d` how far it stands out; the foot of the box is y 0.
import * as THREE from 'three/webgpu';
import type { Kit } from './props';
import type { Put } from './draft/facts-lay';
import { laidIn, stack } from './told-walls';

type Told = Put['solids'][number];
type Ctx = { k: Kit; q: Told; near: boolean; color: number; other: number | null };
const hex = (s: string): number => parseInt(s.slice(1), 16);
const GLASS = 0x2a3238, WHITE = 0xe6e5df, DARK = 0x1d1f21;
const darker = (c: number, by: number): number => [16, 8, 0].reduce((s, b) => s | (Math.round(((c >> b) & 255) * by) << b), 0);
/** What is left when so many are set `each` apart over a length: how many, and how far apart they come out. */
const spaced = (long: number, each: number): [number, number] => { const n = Math.max(1, Math.round(long / each)); return [n, long / n]; };
/** An outline (x, y) as thick as from z0 to z1. */
const slab = (k: Kit, p: [number, number][], z0: number, z1: number): Kit => k.shape(new THREE.ExtrudeGeometry(new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y))), { depth: z1 - z0, bevelEnabled: false }).translate(0, 0, z0));
/** the head of an arch: from its right foot to its left, `rise` high */
const bow = (w: number, y: number, rise: number, n: number): [number, number][] => Array.from({ length: n + 1 }, (_, i) => [(Math.cos((i / n) * Math.PI) * w) / 2, y + Math.sin((i / n) * Math.PI) * rise]);

/** A window in its frame, its glass set back; `round`: under an arch. */
function glazed({ k, near }: Ctx, w: number, h: number, y: number, z: number, frame: number, [across, up]: number[], round = false): void {
  const e = Math.min(0.075, w * 0.12), rise = round ? Math.min(w / 2, h * 0.6) : 0, n = near ? 14 : 7;
  if (round) {
    slab(k.paint(frame, 0.5).made('coach'), [[-w / 2, y], [w / 2, y], ...bow(w, y + h - rise, rise, n)], z - 0.06, z);
    slab(k.paint(GLASS, 0.08, 0.1).made('clean'), [[-w / 2 + e, y + e], [w / 2 - e, y + e], ...bow(w - 2 * e, y + h - rise, rise - e, n)], z - 0.05, z + 0.006);
  } else {
    k.paint(frame, 0.5).made('coach');
    for (const s of [-1, 1]) { k.box(e, h, 0.07, s * (w / 2 - e / 2), y + h / 2, z - 0.025); k.box(w - 2 * e, e, 0.07, 0, y + h / 2 + s * (h / 2 - e / 2), z - 0.025); }
    k.paint(GLASS, 0.08, 0.1).made('clean').box(w - 2 * e, h - 2 * e, 0.02, 0, y + h / 2, z - 0.03);
  }
  k.paint(frame, 0.5).made('coach');
  for (let i = 1; i < across; i++) k.box(0.045, h - rise * 0.4 - e, 0.035, -w / 2 + (w * i) / across, y + (h - rise * 0.4) / 2, z);
  for (let i = 1; i < up; i++) k.box(w - 2 * e, 0.035, 0.03, 0, y + ((h - rise) * i) / up, z);
}
const panesOf = (w: number, h: number): number[] => [Math.max(1, Math.round(w / 0.75)), h > 1.7 ? 2 : 1];

/** Bars, a sheet of glass or a wall along the front from x0 to x1 and from y0 to y1, between a rail above and one below. `turn`: along z instead, at x = `at`. */
function fence({ k, q, near }: Ctx, from: number, to: number, y0: number, y1: number, at: number, along: 'x' | 'z', color: number): void {
  const long = to - from, mid = (from + to) / 2, put = (l: number, h: number, t: number, u: number, y: number): Kit => (along === 'x' ? k.box(l, h, t, u, y, at) : k.box(t, h, l, at, y, u)), fill = q.fill ?? 'bars';
  if (fill === 'solid') { k.paint(color, 0.85).made('coach'); put(long, y1 - y0, 0.1, mid, (y0 + y1) / 2); return; }
  k.paint(color, 0.45, 0.3).made('coach');
  put(long, 0.045, 0.05, mid, y1 - 0.022);
  put(long, 0.03, 0.035, mid, y0 + 0.08);
  const [posts, step] = spaced(long, 1.5);
  for (let i = 0; i <= posts; i++) put(0.045, y1 - y0, 0.045, from + step * i, (y0 + y1) / 2);
  if (fill === 'glass') { k.paint(0x8fa3a6, 0.06, 0.1).made('clean'); put(long - 0.05, y1 - y0 - 0.2, 0.012, mid, (y0 + y1) / 2 + 0.03); return; }
  const [n, each] = spaced(long, near ? 0.115 : 0.23);
  for (let i = 1; i < n; i++) put(near ? 0.014 : 0.02, y1 - y0 - 0.12, 0.014, from + each * i, (y0 + y1) / 2 + 0.02);
}

const MAKE: Record<string, (c: Ctx) => void> = {
  dormer(c) {
    const { k, q: { w, d, h, top = 'gable', panes }, near, color, other } = c, roof = other ?? darker(color, 0.7), o = Math.min(0.14, w * 0.1), rise = top === 'gable' ? Math.min(h * 0.42, w * 0.5) : top === 'round' ? Math.min(h * 0.5, w / 2) : 0.14, wall = h - rise;
    const n = near ? 14 : 7, x = w / 2 - 0.02;
    if (top === 'round') slab(k.paint(color, 0.85).made('coach'), [[-x, 0], [x, 0], ...bow(2 * x, wall, rise - 0.05, n)], -d / 2, d / 2 - 0.05);
    else if (top === 'gable') slab(k.paint(color, 0.85).made('coach'), [[-x, 0], [x, 0], [x, wall], [0, h - 0.07], [-x, wall]], -d / 2, d / 2 - 0.05);
    else k.paint(color, 0.85).made('coach').box(2 * x, wall, d - 0.05, 0, wall / 2, -0.025);
    k.paint(roof, 0.85).made('coach');
    if (top === 'round') { const out = bow(w + 2 * o, wall, rise + 0.02, n), into = bow(w - 0.04, wall, rise - 0.06, n).reverse(); slab(k, [...out, ...into], -d / 2, d / 2 + 0.08); }
    else if (top === 'gable') for (const s of [-1, 1]) slab(k, s > 0 ? [[w / 2 + o, wall - o * 0.8], [w / 2 + o, wall - o * 0.8 + 0.09], [0, h], [0, h - 0.09]] : [[0, h - 0.09], [0, h], [-w / 2 - o, wall - o * 0.8 + 0.09], [-w / 2 - o, wall - o * 0.8]], -d / 2, d / 2 + 0.1);
    else k.box(w + 2 * o, 0.14, d + 0.12, 0, h - 0.07, 0.06);
    const wide = w * 0.74, tall = Math.max(0.4, (top === 'round' ? h * 0.9 : wall) - 0.22);
    glazed(c, wide, tall, 0.14, d / 2 - 0.02, WHITE, panes ?? panesOf(wide, tall), top === 'round');
  },
  chimney({ k, q, near, color, other }) {
    const { w, d, h } = q, pot = Math.min(0.32, h * 0.25), body = h - pot;
    k.paint(color, 0.92).made('coach');
    if (laidIn(q) === null) k.box(w * 0.9, stack(h), d * 0.9, 0, stack(h) / 2, 0);
    k.box(w, 0.13, d, 0, body - 0.14, 0);
    k.paint(darker(color, 0.8), 0.95).box(w * 0.84, 0.08, d * 0.84, 0, body - 0.04, 0);
    const [n, each] = spaced(Math.max(w, d) - 0.1, 0.42), r = Math.min(0.12, Math.min(w, d) * 0.28);
    k.paint(other ?? 0x9a5a3e, 0.9).made('coach');
    for (let i = 0; i < n; i++) { const u = -((n - 1) / 2) * each + i * each; k.turned([[r, body], [r * 0.82, body + pot * 0.8], [r * 0.98, body + pot * 0.86], [r * 0.98, h], [r * 0.7, h]], w > d ? u : 0, w > d ? 0 : u, near ? 12 : 6); }
  },
  balcony(c) {
    const { k, q: { w, d, h }, color, other } = c, floor = Math.min(0.2, h * 0.35), rail = other ?? DARK, z = d / 2 - 0.04, x = w / 2 - 0.04;
    k.paint(color, 0.88).made('coach').box(w, floor, d, 0, floor / 2, 0).paint(darker(color, 0.86), 0.9).box(w + 0.04, 0.05, d + 0.02, 0, floor - 0.025, 0.02);
    if (h - floor < 0.3) return;
    fence(c, -x, x, floor, h, z, 'x', rail);
    if (d > 0.35) for (const s of [-1, 1]) fence(c, -d / 2, z, floor, h, s * x, 'z', rail);
  },
  railing(c) { const { q: { w, d, h }, color } = c; if (w >= d) fence(c, -w / 2, w / 2, 0, h, 0, 'x', color); else fence(c, -d / 2, d / 2, 0, h, 0, 'z', color); },
  awning({ k, q: { w, d, h }, near, color, other }) {
    // (cloth from the wall down to a bar, and a hem hanging from that)
    const hem = Math.min(0.24, h * 0.35), [n, each] = other === null ? [1, w] : spaced(w, 0.28), back = -d / 2, front = d / 2;
    for (let i = 0; i < n; i++) {
      const x0 = -w / 2 + i * each, x1 = x0 + each;
      k.paint(i % 2 && other !== null ? other : color, 0.95).made('cloth');
      for (const down of [0, 0.012]) { // (its two sides)
        const g = new THREE.BufferGeometry(), y = (v: number): number => v - down, p = [[x0, y(h), back], [x0, y(hem), front], [x1, y(hem), front], [x1, y(h), back]], l = Math.hypot(h - hem, d), s = down ? -1 : 1;
        g.setAttribute('position', new THREE.Float32BufferAttribute(p.flat(), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.flatMap(() => [0, (s * d) / l, (s * (h - hem)) / l]), 3)); g.setIndex(down ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]);
        k.shape(g);
      }
      k.box(each, hem, 0.012, (x0 + x1) / 2, hem / 2, front);
    }
    k.paint(0xb9bcbd, 0.4, 0.6).made('coach').box(w, 0.035, 0.035, 0, hem, front - 0.02);
    for (const s of [-1, 1]) k.bar([[s * (w / 2 - 0.05), hem, front - 0.03], [s * (w / 2 - 0.05), hem + (h - hem) * 0.25, back]], 0.014, 0.014, near ? 8 : 4);
  },
  canopy({ k, q: { w, d, h }, color, other }) {
    // (a thin edge above and below, the face between them a little back, and beneath it what is in its own shade)
    const lip = Math.min(0.06, h * 0.25);
    k.paint(color, 0.7).made('coach').box(w - 0.05, h - 2 * lip, d - 0.03, 0, h / 2, -0.015);
    k.paint(other ?? darker(color, 0.82), 0.6).made('coach').box(w, lip, d, 0, h - lip / 2, 0).box(w, lip, d, 0, lip / 2, 0);
    k.paint(darker(color, 0.7), 0.9).made('coach').box(w - 0.2, 0.02, d - 0.2, 0, -0.008, 0);
  },
  board({ k, q: { w, d, h, text }, color, other }) {
    k.paint(color, 0.55).made('coach').box(w, h, d, 0, h / 2, 0);
    if (other === null && !text) return;
    const e = Math.min(0.05, h * 0.08);
    k.paint(other ?? darker(color, 0.75), 0.5);
    for (const s of [-1, 1]) k.box(w, e, d + 0.03, 0, h / 2 + s * (h / 2 - e / 2), 0.015).box(e, h, d + 0.03, s * (w / 2 - e / 2), h / 2, 0.015);
  },
  shutter({ k, q: { w, d, h }, near, color, other }) {
    const e = 0.07, z = d / 2;
    k.paint(other ?? darker(color, 0.7), 0.6, 0.3).made('coach');
    for (const s of [-1, 1]) k.box(e, h, d, s * (w / 2 - e / 2), h / 2, 0);
    k.box(w, Math.min(0.28, h * 0.12), d + 0.06, 0, h - Math.min(0.14, h * 0.06), 0.03);
    k.paint(darker(color, 0.82), 0.6, 0.3).box(w - 2 * e, h * 0.9, Math.max(0.02, d - 0.05), 0, h * 0.45, -0.025);
    const [n, each] = spaced(h * 0.88, near ? 0.09 : 0.18);
    k.paint(color, 0.55, 0.3).made('coach');
    for (let i = 0; i < n; i++) k.box(w - 2 * e, each * 0.72, 0.02, 0, each * (i + 0.5), z - 0.03);
  },
  steps({ k, q: { w, d, h }, color }) {
    const [n, each] = spaced(h, 0.17);
    k.paint(color, 0.92).made('coach');
    for (let i = 0; i < n; i++) k.box(w, each * (n - i) - (i ? 0 : 0), d / n, 0, (each * (n - i)) / 2, -d / 2 + (d / n) * (i + 0.5));
  },
  planter({ k, q: { w, d, h }, near, color, other }) {
    const tub = h * 0.6, t = 0.05;
    k.paint(color, 0.9).made('coach').box(w, tub, d, 0, tub / 2, 0).paint(darker(color, 0.85), 0.9).box(w + t, 0.06, d + t, 0, tub - 0.03, 0).paint(0x3a2f26, 1).made('clean').box(w - 0.1, 0.02, d - 0.1, 0, tub + 0.005, 0);
    const r = Math.min(d, w, h * 1.1) * 0.42, [n, each] = spaced(w, r * 1.3);
    for (let i = 0; i < n; i++) k.paint(darker(other ?? 0x4f6a35, 0.75 + 0.25 * ((i * 0.618) % 1)), 0.95).made('cloth').ball(r * 0.95, h - tub, Math.min(d / 2, r), -w / 2 + each * (i + 0.5), tub, ((i % 3) - 1) * d * 0.08, near ? 9 : 5);
  },
  heap({ k, q: { w, d, h }, near, color }) {
    // (tipped out load by load: one large hill and lower ones leaning on it, each with a long foot)
    const n = near ? 16 : 8, hill = (x: number, z: number, r: number, tall: number, tone: number): void => { k.paint(darker(color, tone), 1).made('clean').shape(new THREE.LatheGeometry([[r, -0.25], [r * 0.96, 0], [r * 0.7, tall * 0.3], [r * 0.42, tall * 0.68], [r * 0.2, tall * 0.92], [0, tall]].map(([u, v]) => new THREE.Vector2(u, v)), n).scale(w / Math.max(w, d), 1, d / Math.max(w, d)).translate(x, 0, z)); };
    const R = Math.max(w, d) / 2;
    hill(0, 0, R * 0.86, h, 1);
    for (const [x, z, r, t, tone] of [[-0.42, 0.16, 0.56, 0.62, 0.94], [0.44, -0.1, 0.54, 0.7, 1.04], [0.12, 0.44, 0.5, 0.42, 0.9], [-0.1, -0.46, 0.5, 0.5, 0.97]]) hill((x * w) / 2, (z * d) / 2, R * r, h * t, Math.min(1, tone));
  },
  window(c) { const { q: { w, d, h, top, panes }, color } = c; glazed(c, w, h, 0, d / 2, color, panes ?? panesOf(w, h), top === 'round'); if (top !== 'round') c.k.paint(darker(color, 0.92), 0.8).made('coach').box(w + 0.12, 0.05, 0.14, 0, -0.02, d / 2 + 0.02); },
  door({ k, q: { w, d, h }, color, other }) {
    const e = 0.08, z = d / 2, two = w > 1.35, leaves = two ? [-1, 1] : [0], wide = (w - 2 * e) / leaves.length;
    k.paint(other ?? WHITE, 0.6).made('coach');
    for (const s of [-1, 1]) k.box(e, h, d, s * (w / 2 - e / 2), h / 2, 0);
    k.box(w, e, d, 0, h - e / 2, 0);
    for (const s of leaves) {
      const x = (s * wide) / 2;
      k.paint(color, 0.55).made('coach').box(wide - 0.012, h - e, Math.max(0.03, d - 0.06), x, (h - e) / 2, -0.03);
      k.paint(darker(color, 0.8), 0.6);
      for (const [y, t] of [[0.26, 0.3], [0.68, 0.42]]) k.box(wide * 0.66, h * t, 0.012, x, h * y, z - 0.058);
      k.paint(0xb8b09a, 0.3, 0.8).box(0.03, 0.14, 0.05, x + (s || 1) * -wide * 0.4, 1.02, z - 0.03);
    }
  },
};

export function part(k: Kit, q: Told, near: boolean): void { MAKE[q.kind ?? '']?.({ k, q, near, color: hex(q.color), other: q.color2 ? hex(q.color2) : null }); }
