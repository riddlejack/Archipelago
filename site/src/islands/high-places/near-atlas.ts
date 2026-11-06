// The near field's drawn textures, made in code at load (no files): one atlas of leaf clusters, needle sprays,
// scale fans and blossom, cut out by its own coverage; a mat of grass blades; a bed of rounded pebbles.
// None of them carries a colour: each holds coverage, light-and-dark and a selector, and the colours are his
// (near-field.ts). Every channel is carried past the edge of its shape, so a filtered edge has no halo.
import * as THREE from 'three/webgpu';

/** A small seeded generator (mulberry32): the same plants every load. */
export const mulberry = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const ATLAS_PX = 1024;
export const ATLAS_GRID = 4;
const CELL = ATLAS_PX / ATLAS_GRID;
/** cells of the atlas by what is drawn in them; each grows from the middle of its top edge (v = 0) */
export const CARDS = {
  leaf: [0, 1, 2, 3], beech: [4, 5], droop: [6, 7], thuja: [8, 9], lilac: [10, 11], blossom: [12, 13], small: [14], spruce: [15],
} as const;

type G2 = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
type Rnd = () => number;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ink = (shade: number, sel = 0) => `rgb(255,${Math.round(Math.min(255, Math.max(0, shade)))},${sel})`;

function canvas(size: number): { c: OffscreenCanvas | HTMLCanvasElement; g: G2 } {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : Object.assign(document.createElement('canvas'), { width: size, height: size });
  const g = c.getContext('2d', { willReadFrequently: true }) as G2;
  return { c, g };
}

/** One leaf from its stalk at (x, y) along `a`: a pointed oval with a midrib; `shade` 0..255, `sel` the selector. */
function leaf(g: G2, x: number, y: number, a: number, len: number, wid: number, shade: number, sel = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(len * 0.22, -wid * 0.78, len * 0.68, -wid * 0.6, len, 0);
  g.bezierCurveTo(len * 0.68, wid * 0.6, len * 0.22, wid * 0.78, 0, 0);
  g.fillStyle = ink(shade, sel);
  g.fill();
  // one half of the blade turned a little from the light, and the midrib
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(len * 0.22, wid * 0.78, len * 0.68, wid * 0.6, len, 0);
  g.closePath();
  g.fillStyle = ink(shade * 0.86, sel);
  g.fill();
  g.strokeStyle = ink(shade * 0.7, sel);
  g.lineWidth = Math.max(1, len * 0.03);
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(len * 0.94, 0);
  g.stroke();
  g.restore();
}

interface Shoot { x0: number; y0: number; x1: number; y1: number }
const along = (s: Shoot, t: number): [number, number] => [lerp(s.x0, s.x1, t), lerp(s.y0, s.y1, t)];
const dirOf = (s: Shoot) => Math.atan2(s.y1 - s.y0, s.x1 - s.x0);
const keep = (v: number, m: number) => Math.min(CELL - m, Math.max(m, v));

function twig(g: G2, s: Shoot, w: number, shade = 62) {
  g.strokeStyle = ink(shade);
  g.lineWidth = w;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(s.x0, s.y0);
  g.lineTo(s.x1, s.y1);
  g.stroke();
}

/** A twig's end in leaf: a main shoot and side shoots, leaves alternate along each and one at every tip. */
function cluster(g: G2, r: Rnd, o: { per: number; len: [number, number]; wid: number; side: number; fan: number }) {
  const k = CELL / 256;
  const main: Shoot = { x0: CELL / 2, y0: 2, x1: keep(CELL / 2 + (r() - 0.5) * 70 * k, 60 * k), y1: (150 + r() * 46) * k };
  const shoots: Shoot[] = [main];
  for (let i = 0; i < o.side; i++) {
    const [bx, by] = along(main, 0.16 + 0.62 * ((i + r() * 0.7) / o.side));
    const a = Math.PI / 2 + (i % 2 ? 1 : -1) * (0.55 + 0.55 * r());
    const L = (58 + 62 * r()) * k;
    shoots.push({ x0: bx, y0: by, x1: keep(bx + Math.cos(a) * L, 44 * k), y1: Math.min(CELL - 46 * k, by + Math.sin(a) * L) });
  }
  for (const s of shoots) twig(g, s, 2.4 * k);
  const leaves: { x: number; y: number; a: number; len: number; shade: number }[] = [];
  for (const s of shoots) {
    const d = dirOf(s);
    const n = s === main ? o.per + 2 : o.per;
    for (let q = 0; q < n; q++) {
      const [x, y] = along(s, 0.14 + 0.86 * ((q + r() * 0.6) / n));
      leaves.push({ x, y, a: d + (q % 2 ? 1 : -1) * (o.fan * (0.55 + 0.6 * r())), len: lerp(o.len[0], o.len[1], r()) * k, shade: 118 + 137 * r() });
    }
    leaves.push({ x: s.x1, y: s.y1, a: d + (r() - 0.5) * 0.5, len: o.len[1] * k, shade: 170 + 85 * r() });
  }
  leaves.sort((p, q) => p.shade - q.shade);
  for (const l of leaves) leaf(g, l.x, l.y, l.a, l.len, l.len * o.wid, l.shade);
}

/** A needled shoot: short needles to both sides, shorter toward the tip. */
function needled(g: G2, s: Shoot, r: Rnd, shade: number, o: { len: number; at: number; step: number; w: number }) {
  const k = CELL / 256;
  twig(g, s, 1.8 * k, 56);
  const L = Math.hypot(s.x1 - s.x0, s.y1 - s.y0), d = dirOf(s);
  const n = Math.max(3, Math.round(L / (o.step * k)));
  g.lineWidth = o.w * k;
  g.lineCap = 'round';
  for (let q = 0; q <= n; q++) {
    const t = q / n;
    const [x, y] = along(s, t);
    for (const side of [-1, 1]) {
      const a = d + side * (o.at + 0.3 * (r() - 0.5));
      const l = o.len * k * (0.75 + 0.5 * r()) * (1 - 0.55 * t * t * t);
      g.strokeStyle = ink(shade * (0.72 + 0.28 * r()));
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
  }
}

/** A conifer's hanging spray: a shoot that falls from the bough, side shoots falling with it. */
function droop(g: G2, r: Rnd) {
  const k = CELL / 256;
  const main: Shoot = { x0: CELL / 2, y0: 2, x1: keep(CELL / 2 + (r() - 0.5) * 46 * k, 70 * k), y1: 236 * k };
  const n = 11 + Math.floor(r() * 3);
  const sides: Shoot[] = [];
  for (let i = 0; i < n; i++) {
    const t = 0.03 + 0.8 * ((i + r() * 0.5) / n);
    const [bx, by] = along(main, t);
    const a = Math.PI / 2 + (i % 2 ? 1 : -1) * (0.26 + 0.4 * r());
    const L = (54 + 70 * r()) * k * (1 - 0.4 * t);
    sides.push({ x0: bx, y0: by, x1: keep(bx + Math.cos(a) * L, 16 * k), y1: Math.min(CELL - 12 * k, by + Math.sin(a) * L) });
  }
  for (const s of sides) needled(g, s, r, 150 + 105 * r(), { len: 11, at: 0.75, step: 2.0, w: 2.1 });
  needled(g, main, r, 215, { len: 12, at: 0.75, step: 2.0, w: 2.2 });
}

/** A spruce bough seen flat: side shoots in pairs, long at the foot and short at the tip. */
function bough(g: G2, r: Rnd) {
  const k = CELL / 256;
  const main: Shoot = { x0: CELL / 2, y0: 2, x1: CELL / 2 + (r() - 0.5) * 24 * k, y1: 240 * k };
  const n = 11;
  for (let i = 0; i < n; i++) {
    const t = 0.04 + 0.86 * (i / n);
    const [bx, by] = along(main, t);
    for (const side of [-1, 1]) {
      const a = Math.PI / 2 + side * (0.95 + 0.25 * r());
      const L = (96 * (1 - t) + 14) * k * (0.8 + 0.3 * r());
      needled(g, { x0: bx, y0: by, x1: keep(bx + Math.cos(a) * L, 10 * k), y1: Math.min(CELL - 8 * k, by + Math.sin(a) * L) }, r, 140 + 115 * r(), { len: 7, at: 0.95, step: 2.1, w: 1.8 });
    }
  }
  needled(g, main, r, 200, { len: 8, at: 0.9, step: 2.1, w: 1.9 });
}

/** A thuja's spray: flattened, fern-like, every branchlet a row of scales. */
function fan(g: G2, r: Rnd) {
  const k = CELL / 256;
  const grow = (x: number, y: number, a: number, L: number, depth: number) => {
    const x1 = keep(x + Math.cos(a) * L, 8 * k), y1 = Math.min(CELL - 8 * k, Math.max(4 * k, y + Math.sin(a) * L));
    if (depth < 2) {
      const gap = (depth === 0 ? 15 : 8.5) * k;
      const n = Math.floor(L / gap);
      for (let i = 1; i <= n; i++) {
        const t = (i + (r() - 0.5) * 0.4) / (n + 0.6);
        const side = (i % 2 ? 1 : -1) * (depth === 0 || r() > 0.2 ? 1 : -1);
        grow(lerp(x, x1, t), lerp(y, y1, t), a + side * (0.62 + 0.3 * r()), L * (depth === 0 ? 0.44 : 0.36) * (1 - 0.62 * t) * (0.8 + 0.4 * r()), depth + 1);
      }
    }
    g.strokeStyle = ink((depth === 0 ? 120 : depth === 1 ? 165 : 205) + 50 * r());
    g.lineWidth = (depth === 0 ? 5.6 : depth === 1 ? 4.8 : 4.2) * k;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x1, y1);
    g.stroke();
  };
  grow(CELL / 2, 2, Math.PI / 2 + (r() - 0.5) * 0.16, 232 * k, 0);
}

/** A panicle of small flowers: a lumpy cone of dots along `a`. The selector marks petals. */
function panicle(g: G2, r: Rnd, x: number, y: number, a: number, L: number, W: number) {
  const k = CELL / 256;
  const dots: { x: number; y: number; q: number; shade: number }[] = [];
  const ca = Math.cos(a), sa = Math.sin(a);
  for (let i = 0; i < 150; i++) {
    const u = r() ** 0.85, v = (r() - 0.5) * W * (1 - u) ** 0.75;
    dots.push({ x: x + ca * u * L - sa * v, y: y + sa * u * L + ca * v, q: (2.3 + 1.5 * r()) * k, shade: 140 + 115 * r() });
  }
  dots.sort((p, q) => p.shade - q.shade);
  for (const d of dots) {
    g.fillStyle = ink(d.shade, 255);
    g.beginPath();
    g.arc(keep(d.x, 5 * k), Math.min(CELL - 5 * k, Math.max(5 * k, d.y)), d.q, 0, 6.2832);
    g.fill();
  }
}

/** Lilac in the last days of April: heart leaves just out, the panicles in flower at the shoots' ends. */
function lilac(g: G2, r: Rnd) {
  const k = CELL / 256;
  cluster(g, r, { per: 3, len: [30, 44], wid: 0.5, side: 2, fan: 1.0 });
  const n = 3 + Math.floor(r() * 2);
  for (let i = 0; i < n; i++) {
    const x = (52 + 152 * ((i + 0.5 * r()) / n) + 10) * k, y = (70 + 90 * r()) * k;
    panicle(g, r, x, y, Math.PI / 2 + (r() - 0.5) * 1.3, (58 + 34 * r()) * k, (34 + 14 * r()) * k);
  }
}

/** A shrub in white blossom: small leaves, and the flowers in flat heads that nearly hide them. */
function blossom(g: G2, r: Rnd) {
  const k = CELL / 256;
  cluster(g, r, { per: 4, len: [20, 30], wid: 0.42, side: 3, fan: 0.9 });
  const heads = 9 + Math.floor(r() * 4);
  for (let h = 0; h < heads; h++) {
    const hx = (36 + 184 * r()) * k, hy = (30 + 190 * r()) * k;
    const florets = 7 + Math.floor(r() * 6);
    for (let f = 0; f < florets; f++) {
      const a = r() * 6.2832, d = Math.sqrt(r()) * 15 * k;
      const x = keep(hx + Math.cos(a) * d, 7 * k), y = Math.min(CELL - 7 * k, Math.max(7 * k, hy + Math.sin(a) * d));
      const q = (3.4 + 1.6 * r()) * k;
      g.fillStyle = ink(205 + 50 * r(), 255);
      g.beginPath();
      g.arc(x, y, q, 0, 6.2832);
      g.fill();
      g.fillStyle = ink(150, 255);
      g.beginPath();
      g.arc(x, y, q * 0.28, 0, 6.2832);
      g.fill();
    }
  }
}

/** Carry shade and selector outward from every shape by `passes` pixels, then pack: R coverage, G shade, B selector. */
function pack(src: Uint8ClampedArray, size: number, passes: number): Uint8Array {
  const n = size * size;
  const out = new Uint8Array(n * 4);
  let known = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const a = src[i * 4 + 3];
    out[i * 4] = a;
    out[i * 4 + 3] = 255;
    if (a >= 150) { out[i * 4 + 1] = src[i * 4 + 1]; out[i * 4 + 2] = src[i * 4 + 2]; known[i] = 1; }
  }
  for (let p = 0; p < passes; p++) {
    const next = known.slice();
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        if (known[i]) continue;
        let s1 = 0, s2 = 0, c = 0;
        if (x > 0 && known[i - 1]) { s1 += out[(i - 1) * 4 + 1]; s2 += out[(i - 1) * 4 + 2]; c++; }
        if (x < size - 1 && known[i + 1]) { s1 += out[(i + 1) * 4 + 1]; s2 += out[(i + 1) * 4 + 2]; c++; }
        if (y > 0 && known[i - size]) { s1 += out[(i - size) * 4 + 1]; s2 += out[(i - size) * 4 + 2]; c++; }
        if (y < size - 1 && known[i + size]) { s1 += out[(i + size) * 4 + 1]; s2 += out[(i + size) * 4 + 2]; c++; }
        if (c) { out[i * 4 + 1] = s1 / c; out[i * 4 + 2] = s2 / c; next[i] = 1; }
      }
    }
    known = next;
  }
  // what is still unknown takes the atlas's middle tones, so the smallest mips are not pulled to black
  for (let i = 0; i < n; i++) if (!known[i]) { out[i * 4 + 1] = 170; out[i * 4 + 2] = 0; }
  return out;
}

function finish(px: Uint8Array, size: number, repeat: boolean, aniso = 8) {
  const t = new THREE.DataTexture(px, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/** The foliage atlas: 16 cells; R coverage, G light-and-dark, B 1 on petals. */
export function leafAtlas(): THREE.DataTexture {
  const { g } = canvas(ATLAS_PX);
  const r = mulberry(4281);
  const draw: ((g: G2, r: Rnd) => void)[] = [];
  for (let i = 0; i < 4; i++) draw.push((gg, rr) => cluster(gg, rr, { per: 4, len: [34, 48], wid: 0.36, side: 3, fan: 1.0 }));
  for (let i = 0; i < 2; i++) draw.push((gg, rr) => cluster(gg, rr, { per: 6, len: [26, 36], wid: 0.34, side: 4, fan: 1.15 }));
  draw.push(droop, droop, fan, fan, lilac, lilac, blossom, blossom);
  draw.push((gg, rr) => cluster(gg, rr, { per: 9, len: [15, 21], wid: 0.36, side: 5, fan: 1.0 }));
  draw.push(bough);
  draw.forEach((fn, i) => {
    const x = (i % ATLAS_GRID) * CELL, y = Math.floor(i / ATLAS_GRID) * CELL;
    g.save();
    g.beginPath();
    g.rect(x + 3, y, CELL - 6, CELL - 3);
    g.clip();
    g.translate(x, y);
    fn(g, r);
    g.restore();
  });
  return finish(pack(g.getImageData(0, 0, ATLAS_PX, ATLAS_PX).data, ATLAS_PX, 10), ATLAS_PX, false);
}

let SHARED: THREE.DataTexture | null = null;
/** The foliage atlas, one for the page: the near field's trees and the forest's (forest.ts) read the same. */
export const sharedLeafAtlas = () => (SHARED ??= leafAtlas());

/** uv of a cell: [u0, v0, u1, v1], v0 at the edge the cluster grows from. */
export function cellUv(cell: number): [number, number, number, number] {
  const pad = 4 / ATLAS_PX, s = 1 / ATLAS_GRID;
  const x = cell % ATLAS_GRID, y = Math.floor(cell / ATLAS_GRID);
  return [x * s + pad, y * s + 0.5 / ATLAS_PX, (x + 1) * s - pad, (y + 1) * s - pad];
}

/** Everything drawn at (x, y) is drawn again wherever it crosses the edge, so the texture repeats without a seam. */
function wrapped(size: number, x: number, y: number, reach: number, fn: (x: number, y: number) => void) {
  for (const dx of [-size, 0, size]) {
    for (const dy of [-size, 0, size]) {
      const X = x + dx, Y = y + dy;
      if (X > -reach && X < size + reach && Y > -reach && Y < size + reach) fn(X, Y);
    }
  }
}

/** A mat of grass seen from above, `SIZE` px to GRASS_M metres: R light-and-dark, G from deep green to straw. */
export const GRASS_M = 1.1;
export function grassMat(): THREE.DataTexture {
  const size = 1024;
  const { g } = canvas(size);
  const r = mulberry(977);
  g.fillStyle = 'rgb(46,70,0)';
  g.fillRect(0, 0, size, size);
  g.lineCap = 'round';
  // three passes, the low dark blades first; each blade a tapered stroke that leans its own way
  for (let pass = 0; pass < 3; pass++) {
    const n = [5200, 4600, 3000][pass];
    for (let i = 0; i < n; i++) {
      const x = r() * size, y = r() * size, a = r() * 6.2832;
      const len = (42 + 70 * r()) * (0.8 + 0.25 * pass), bend = (r() - 0.5) * 0.9;
      const lum = [70, 128, 190][pass] + 62 * r(), hue = Math.min(255, 40 + 150 * r() * r() + (r() > 0.93 ? 150 : 0));
      const w = 2.2 + 2.2 * r();
      wrapped(size, x, y, 130, (X, Y) => {
        const mx = X + Math.cos(a) * len * 0.5 - Math.sin(a) * len * bend * 0.3, my = Y + Math.sin(a) * len * 0.5 + Math.cos(a) * len * bend * 0.3;
        const ex = X + Math.cos(a + bend) * len, ey = Y + Math.sin(a + bend) * len;
        g.strokeStyle = `rgb(${Math.round(lum * 0.8)},${Math.round(hue)},0)`;
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(X, Y);
        g.quadraticCurveTo(mx, my, lerp(mx, ex, 0.5), lerp(my, ey, 0.5));
        g.stroke();
        g.strokeStyle = `rgb(${Math.round(Math.min(255, lum))},${Math.round(hue)},0)`;
        g.lineWidth = w * 0.6;
        g.beginPath();
        g.moveTo(lerp(mx, ex, 0.5), lerp(my, ey, 0.5));
        g.lineTo(ex, ey);
        g.stroke();
      });
    }
  }
  const d = g.getImageData(0, 0, size, size).data;
  const px = new Uint8Array(size * size * 4);
  px.set(d);
  return finish(px, size, true, 16);
}

/** A bed of rounded stones seen from above, repeating: R light-and-dark (the crevices dark, each stone lit from
 *  one side), G which stone it is (its own tone), B how far it stands up from the bed. */
export const PEBBLE_M = 1.7;
export function pebbleBed(): THREE.DataTexture {
  const size = 1024;
  const { g } = canvas(size);
  const r = mulberry(31337);
  g.fillStyle = 'rgb(52,128,0)';
  g.fillRect(0, 0, size, size);
  // grit between the stones
  for (let i = 0; i < 9000; i++) {
    const x = r() * size, y = r() * size, q = 1.5 + 3.5 * r();
    g.fillStyle = `rgb(${Math.round(70 + 70 * r())},${Math.round(255 * r())},20)`;
    g.beginPath();
    g.arc(x, y, q, 0, 6.2832);
    g.fill();
  }
  // stones, the largest first, none over another: a hash grid of what is placed
  const cellSz = 64, cols = size / cellSz;
  const grid: { x: number; y: number; q: number }[][] = Array.from({ length: cols * cols }, () => []);
  const free = (x: number, y: number, q: number) => {
    const cx = Math.floor(x / cellSz), cy = Math.floor(y / cellSz);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        for (const s of grid[((cy + dy + cols) % cols) * cols + ((cx + dx + cols) % cols)]) {
          let ex = Math.abs(s.x - x), ey = Math.abs(s.y - y);
          if (ex > size / 2) ex = size - ex;
          if (ey > size / 2) ey = size - ey;
          if (Math.hypot(ex, ey) < (s.q + q) * 0.93) return false;
        }
      }
    }
    return true;
  };
  const sizes: [number, number, number][] = [[46, 70, 34], [28, 44, 150], [16, 27, 520], [8, 15, 2400], [4.5, 8, 5200]];
  for (const [q0, q1, tries] of sizes) {
    for (let i = 0; i < tries; i++) {
      const x = r() * size, y = r() * size, q = lerp(q0, q1, r());
      if (!free(x, y, q)) continue;
      grid[Math.floor(y / cellSz) * cols + Math.floor(x / cellSz)].push({ x, y, q });
      const a = r() * 3.1416, sq = 0.62 + 0.36 * r(), tone = Math.round(255 * r()), lum = 150 + 80 * r();
      const hgt = Math.round(Math.min(255, 60 + q * 2.8));
      wrapped(size, x, y, q + 4, (X, Y) => {
        g.save();
        g.translate(X, Y);
        g.rotate(a);
        g.scale(1, sq);
        // the stone, lit from up and to the left, falling to its shaded rim
        const grad = g.createRadialGradient(-q * 0.28, -q * 0.34 / sq, q * 0.08, 0, 0, q);
        grad.addColorStop(0, `rgb(${Math.round(Math.min(255, lum + 30))},${tone},${hgt})`);
        grad.addColorStop(0.62, `rgb(${Math.round(lum)},${tone},${hgt})`);
        grad.addColorStop(0.9, `rgb(${Math.round(lum * 0.74)},${tone},${Math.round(hgt * 0.7)})`);
        grad.addColorStop(1, `rgb(${Math.round(lum * 0.5)},${tone},${Math.round(hgt * 0.4)})`);
        g.fillStyle = grad;
        g.beginPath();
        g.arc(0, 0, q, 0, 6.2832);
        g.fill();
        g.restore();
      });
    }
  }
  const d = g.getImageData(0, 0, size, size).data;
  const px = new Uint8Array(size * size * 4);
  px.set(d);
  return finish(px, size, true, 16);
}
