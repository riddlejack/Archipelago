// The leaf atlas: sprays of leaves drawn on a canvas at load (no photograph in it), one to a 512 px tile, for the
// broadleaf trees' blades to be cut from. A blade is a triangle whose point is where its spray leaves the twig;
// its texture coordinates are (0.5 + across / 2, along): the point at the tile's top middle, the wide end along its
// bottom edge. So every spray is drawn inside that triangle, its twig from the point down the middle.
//
//   rows 0 and 1   narrowleaf cottonwood (Populus angustifolia): lance leaves 5 to 9 cm by 1 to 1.6 cm, finely
//                  toothed, alternate on the twig, short stalks, a few showing their paler undersides; the card is
//                  0.22 to 0.32 m, so a tile is about 0.3 m and a pixel 0.6 mm
//   row 2          willow (Salix, the creek's grey-leaved clumps): narrower leaves 3 to 4.5 cm, more of them, half
//                  turned to show the silvery underside; the card is about 0.2 m
//   row 3          clumps: what a card stands for when the level of detail draws it several times its size (a far
//                  tree's few cards carry the whole crown): a lobed mass of many small leaves with a hole or two,
//                  darker at its foot, so that at its coarse mips it is still a lobe of foliage and not a smear
//                  (three cottonwood, one willow)
// RGB is the leaf's own colour (sRGB, as read from his frames 006 and 023 for the sunlit and the shaded sides of the
// crowns); A is its coverage. Transparent texels take the tile's mean leaf colour, so the mip levels do not darken
// at the edges. Nothing here knows three.js.
import { gauss, mulberry32, range, type Rng } from './rng';

export const ATLAS_TILE = 384, ATLAS_COLS = 4, ATLAS_ROWS = 4;
export const COTTON_TILES = 8, WILLOW_TILE0 = 8, WILLOW_TILES = 4, CLUMP_TILE0 = 12, COTTON_CLUMPS = 3, WILLOW_CLUMP = 15;
/** the tiles are drawn on a 512 px plan and scaled to ATLAS_TILE */
const PLAN = 512;

type RGB = [number, number, number];
const COTTON: { lit: RGB; mid: RGB; dark: RGB; under: RGB; twig: RGB } = {
  // (round three: more olive, as his 007's crowns at 100 to 300 m read: lit 85,92,61, shaded 43,48,31; R near G)
  lit: [140, 146, 80], mid: [112, 120, 64], dark: [82, 90, 50], under: [146, 152, 116], twig: [92, 82, 66],
};
const WILLOW: { lit: RGB; mid: RGB; dark: RGB; under: RGB; twig: RGB } = {
  lit: [112, 130, 80], mid: [86, 106, 62], dark: [62, 78, 46], under: [150, 158, 136], twig: [108, 78, 58],
};

const mixC = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c: RGB, k = 1) => `rgb(${Math.round(Math.min(255, c[0] * k))},${Math.round(Math.min(255, c[1] * k))},${Math.round(Math.min(255, c[2] * k))})`;

interface Ctx2D {
  save(): void; restore(): void; beginPath(): void; closePath(): void; fill(): void; stroke(): void; clip(): void;
  moveTo(x: number, y: number): void; lineTo(x: number, y: number): void;
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void;
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void;
  translate(x: number, y: number): void; rotate(a: number): void; scale(x: number, y: number): void;
  fillStyle: unknown; strokeStyle: unknown; lineWidth: number; lineCap: string;
  getImageData(x: number, y: number, w: number, h: number): { data: Uint8ClampedArray };
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): { addColorStop(o: number, c: string): void };
}

/** inside the card's triangle (with a margin), in tile pixels */
const inside = (x: number, y: number, m = 8) => y > m && y < PLAN - m && Math.abs(x - PLAN / 2) < (y * 0.5) - m;

/** One leaf: from its stalk's end at (x, y), pointing at angle a (radians, 0 = down the tile), length L, width w. */
function leaf(g: Ctx2D, r: Rng, x: number, y: number, a: number, L: number, w: number, face: RGB, under: boolean, toothed: boolean) {
  g.save();
  g.translate(x, y);
  g.rotate(-a);
  // the blade in its own frame: along +y, widest a third of the way, drawn out to a long point
  const wMax = w / 2, at = L * range(r, 0.28, 0.4), curl = gauss(r) * w * 0.12;
  const edge = (side: number) => {
    // a run of points down one edge, a fine tooth every few pixels on a cottonwood
    const pts: [number, number][] = [];
    const n = 22;
    for (let i = 0; i <= n; i++) {
      const t = i / n, yy = t * L;
      const prof = yy < at ? Math.sin((yy / at) * Math.PI * 0.5) ** 0.8 : Math.cos(((yy - at) / (L - at)) * Math.PI * 0.5) ** 1.15;
      let xx = side * wMax * prof + curl * t * t;
      if (toothed && i % 2 === 1 && t > 0.15 && t < 0.92) xx += side * 0.8;
      pts.push([xx, yy]);
    }
    return pts;
  };
  const left = edge(-1), right = edge(1);
  // the two halves either side of the midrib, one a little darker (the leaf is folded a little along it)
  const darkSide = r() < 0.5 ? -1 : 1;
  for (const side of [-1, 1]) {
    const pts = side < 0 ? left : right;
    g.beginPath();
    g.moveTo(0, 0);
    for (const [px, py] of pts) g.lineTo(px, py);
    g.lineTo(curl, L);
    for (let i = pts.length - 1; i >= 0; i--) g.lineTo(curl * (i / (pts.length - 1)) ** 2, (i / (pts.length - 1)) * L);
    g.closePath();
    const k = side === darkSide ? 0.86 : 1.04;
    const grad = g.createLinearGradient(0, 0, 0, L);
    grad.addColorStop(0, css(face, k * 0.88));
    grad.addColorStop(0.5, css(face, k));
    grad.addColorStop(1, css(face, k * 0.95));
    g.fillStyle = grad;
    g.fill();
  }
  // the midrib, paler; the edge a shade darker
  g.lineCap = 'round';
  g.strokeStyle = css(mixC(face, [235, 235, 200], under ? 0.25 : 0.35));
  g.lineWidth = Math.max(1, w * 0.07);
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(curl * 0.25, L * 0.5, curl, L * 0.96);
  g.stroke();
  g.restore();
}

/** a leaf's face: shaded, mid, lit, or turned to show its underside */
function faceOf(r: Rng, P: typeof COTTON, underP: number): { face: RGB; under: boolean } {
  const under = r() < underP, tone = r();
  const face = under ? mixC(P.under, P.mid, range(r, 0, 0.35)) : tone < 0.4 ? mixC(P.dark, P.mid, r()) : tone < 0.85 ? mixC(P.mid, P.lit, r()) : mixC(P.lit, [132, 146, 84], r() * 0.6);
  return { face, under };
}

/** a leaf from (x, y) at angle a, kept inside the card (shortened, then turned towards `toward`, until it is) */
function fitLeaf(g: Ctx2D, r: Rng, P: typeof COTTON, x: number, y: number, a: number, toward: number, L: number, w: number, stalk: number, toothed: boolean, underP: number, side: number) {
  for (let k = 0; k < 14; k++) {
    const sx = x + Math.sin(a) * stalk, sy = y + Math.cos(a) * stalk;
    const tipX = sx + Math.sin(a) * L, tipY = sy + Math.cos(a) * L;
    const mx = sx + Math.sin(a) * L * 0.35, my = sy + Math.cos(a) * L * 0.35, ex = Math.cos(a) * w * 0.6, ey = -Math.sin(a) * w * 0.6;
    if (inside(tipX, tipY) && inside(mx + ex, my + ey) && inside(mx - ex, my - ey)) break;
    L *= 0.9; a = a + (toward - a) * 0.25;
    if (k === 13) return;
  }
  const sx = x + Math.sin(a) * stalk, sy = y + Math.cos(a) * stalk;
  g.strokeStyle = css(P.twig, 1.1);
  g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(x, y); g.lineTo(sx, sy); g.stroke();
  const { face, under } = faceOf(r, P, underP);
  // (a leaf seen nearer edge-on is narrower)
  leaf(g, r, sx, sy, a, L, w * range(r, 0.55, 1), face, under, toothed);
  void side;
}

function stem(g: Ctx2D, P: typeof COTTON, path: (t: number) => [number, number], w0: number) {
  g.lineCap = 'round';
  g.strokeStyle = css(P.twig);
  for (let i = 0; i < 12; i++) {
    const [ax, ay] = path(i / 12), [bx, by] = path((i + 1) / 12);
    g.lineWidth = w0 * (1 - 0.55 * (i / 12));
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
  }
}

/** A cottonwood's short shoot: a twig with two to four bunches of leaves radiating from its nodes, the last at its end. */
function cottonSpray(g: Ctx2D, r: Rng) {
  const T = PLAN, P = COTTON;
  const bend = gauss(r) * 26, endY = T * range(r, 0.55, 0.72);
  const twig = (t: number): [number, number] => [T / 2 + bend * Math.sin(t * Math.PI * 0.9) * t, 6 + (endY - 6) * t];
  stem(g, P, twig, 5);
  const nodes = 2 + Math.floor(r() * 3);
  for (let j = 0; j < nodes; j++) {
    const t = j === nodes - 1 ? 1 : range(r, 0.3, 0.85) * (j + 1) / nodes + 0.15;
    const [x, y] = twig(Math.min(1, t)), [x2, y2] = twig(Math.min(1, t + 0.02));
    const twA = Math.atan2(x2 - x, y2 - y);
    const count = j === nodes - 1 ? 5 + Math.floor(r() * 4) : 3 + Math.floor(r() * 3);
    const spread = j === nodes - 1 ? 1.25 : 0.95;
    for (let i = 0; i < count; i++) {
      const f = count > 1 ? i / (count - 1) - 0.5 : 0;
      const a = twA + f * 2 * spread + gauss(r) * 0.18;
      const L = range(r, 90, 150) * (1 - 0.25 * Math.abs(f)), w = range(r, 16, 25);
      fitLeaf(g, r, P, x, y, a, twA, L, w, range(r, 5, 11), true, 0.2, f < 0 ? -1 : 1);
    }
  }
}

/** A willow's spray: a straight shoot with narrow leaves all along it, alternate, many turned silver. */
function willowSpray(g: Ctx2D, r: Rng) {
  const T = PLAN, P = WILLOW;
  const bend = gauss(r) * 18, endY = T * range(r, 0.8, 0.9);
  const twig = (t: number): [number, number] => [T / 2 + bend * Math.sin(t * Math.PI * 0.9) * t, 6 + (endY - 6) * t];
  stem(g, P, twig, 3.2);
  const n = 14 + Math.floor(r() * 6);
  for (let i = 0; i < n; i++) {
    const t = 0.12 + 0.88 * (i / (n - 1));
    const [x, y] = twig(t), [x2, y2] = twig(Math.min(1, t + 0.02));
    const twA = Math.atan2(x2 - x, y2 - y), side = i % 2 === 0 ? 1 : -1;
    const a = twA + (i === n - 1 ? gauss(r) * 0.1 : side * range(r, 0.3, 0.65));
    fitLeaf(g, r, P, x, y, a, twA, range(r, 70, 110) * (1.05 - 0.25 * t), range(r, 9, 14), range(r, 2, 4), false, 0.45, side);
  }
}

/** A clump: a lobed mass of small leaves inside the card, a hole or two, darker at its foot (for cards drawn large). */
function clump(g: Ctx2D, r: Rng, willow: boolean) {
  const T = PLAN, P = willow ? WILLOW : COTTON;
  const lobes: [number, number, number][] = [];
  const nl = 4 + Math.floor(r() * 3);
  for (let k = 0; k < nl; k++) {
    const y = range(r, 0.42, 0.84) * T, half = y * 0.5 - 30;
    lobes.push([T / 2 + gauss(r) * half * 0.45, y, range(r, 0.13, 0.22) * T]);
  }
  const holes: [number, number, number][] = [];
  for (let k = 0; k < 2; k++) holes.push([T / 2 + gauss(r) * 50, range(r, 0.55, 0.8) * T, range(r, 14, 26)]);
  const n = willow ? 260 : 190;
  for (let i = 0; i < n; i++) {
    const lb = lobes[Math.floor(r() * lobes.length)];
    const rr = Math.sqrt(r()) * lb[2], th = r() * 6.2832;
    const x = lb[0] + Math.cos(th) * rr, y = lb[1] + Math.sin(th) * rr * 0.85;
    if (!inside(x, y, 14) || holes.some((h) => Math.hypot(x - h[0], y - h[1]) < h[2])) continue;
    const a = r() * 6.2832, L = willow ? range(r, 30, 46) : range(r, 34, 54), w = willow ? range(r, 5, 8) : range(r, 8, 13);
    const { face, under } = faceOf(r, P, willow ? 0.4 : 0.18);
    // lower in the clump is in its own shade
    const k = 0.72 + 0.4 * Math.min(1, Math.max(0, (T - y) / (T * 0.5)));
    leaf(g, r, x, y, a, L, w, mixC(face, P.dark, Math.max(0, 1 - k) * 0.8), under, false);
  }
}

/** The atlas as RGBA bytes, ATLAS_COLS x ATLAS_ROWS tiles of ATLAS_TILE px, row 0 first. */
export function drawAtlas(seed: number): { data: Uint8Array; width: number; height: number } {
  const width = ATLAS_TILE * ATLAS_COLS, height = ATLAS_TILE * ATLAS_ROWS;
  const canvas: { getContext(k: '2d'): unknown } = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height });
  const g = canvas.getContext('2d') as Ctx2D;
  const r = mulberry32(seed ^ 0x1eaf);
  for (let k = 0; k < ATLAS_COLS * ATLAS_ROWS; k++) {
    const ox = (k % ATLAS_COLS) * ATLAS_TILE, oy = Math.floor(k / ATLAS_COLS) * ATLAS_TILE;
    g.save();
    // nothing outside the card's triangle
    g.beginPath(); g.moveTo(ox + ATLAS_TILE / 2, oy + 2); g.lineTo(ox + ATLAS_TILE - 3, oy + ATLAS_TILE - 3); g.lineTo(ox + 3, oy + ATLAS_TILE - 3); g.closePath(); g.clip();
    g.translate(ox, oy);
    g.scale(ATLAS_TILE / PLAN, ATLAS_TILE / PLAN);
    if (k < WILLOW_TILE0) cottonSpray(g, r);
    else if (k < CLUMP_TILE0) willowSpray(g, r);
    else clump(g, r, k === WILLOW_CLUMP);
    g.restore();
  }
  const src = g.getImageData(0, 0, width, height).data;
  const data = new Uint8Array(src.length);
  data.set(src);
  // fill the transparent texels of each tile with its mean leaf colour (so the mips keep the leaves' colour at their edges)
  for (let k = 0; k < ATLAS_COLS * ATLAS_ROWS; k++) {
    const ox = (k % ATLAS_COLS) * ATLAS_TILE, oy = Math.floor(k / ATLAS_COLS) * ATLAS_TILE;
    let sr = 0, sg = 0, sb = 0, sw = 0;
    for (let y = 0; y < ATLAS_TILE; y += 2) for (let x = 0; x < ATLAS_TILE; x += 2) {
      const o = ((oy + y) * width + ox + x) * 4, a = data[o + 3];
      if (a > 200) { sr += data[o]; sg += data[o + 1]; sb += data[o + 2]; sw++; }
    }
    const mr = sw ? sr / sw : 100, mg = sw ? sg / sw : 115, mb = sw ? sb / sw : 70;
    for (let y = 0; y < ATLAS_TILE; y++) for (let x = 0; x < ATLAS_TILE; x++) {
      const o = ((oy + y) * width + ox + x) * 4, a = data[o + 3];
      if (a < 250) { const f = a / 255; data[o] = data[o] * f + mr * (1 - f); data[o + 1] = data[o + 1] * f + mg * (1 - f); data[o + 2] = data[o + 2] * f + mb * (1 - f); }
    }
  }
  return { data, width, height };
}
