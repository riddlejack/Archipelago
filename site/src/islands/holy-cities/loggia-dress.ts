// What the middle loggia carries that is not travertine (version 7, November 30, 2026; loggia.ts has its stone and how it was
// read): the grey-green marble between the window and the columns, the weathered strips beyond them, the window's timber, its
// curtains, and the relief under the balcony. All of it goes into the square's one furnishing mesh (square-dress.ts Furnish), its
// colour a vertex's: set on DSC_6834's mean for each part and height (sRGB as photographed); where the mottling and the folds
// fall is scattered, not his. The relief's figures are ESTIMATED: robed men standing, as its subject has them; his frame shows
// one beside the hanging and the feet of others under it.
import { Mesh, ball, box, matMul, matScale, matTranslate, prism, tube, type Mat4, type P2, type V3 } from './geom';
import { F, FWD } from './facade';
import { LOGGIA } from './loggia';

export interface Putter { readonly m: Mesh; readonly col: number[]; put(o: Mesh, hex: number, rough: number, metal?: number, mat?: Mat4): void }
type RGB = [number, number, number];
const RAD = Math.PI / 180;
const h2 = (i: number, j: number): number => { const r = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return r - Math.floor(r); };
/** Smooth noise, 0 to 1. */
const noise = (u: number, v: number): number => {
  const i = Math.floor(u), j = Math.floor(v), e = u - i, g = v - j, p = e * e * (3 - 2 * e), q = g * g * (3 - 2 * g);
  return (h2(i, j) * (1 - p) + h2(i + 1, j) * p) * (1 - q) + (h2(i, j + 1) * (1 - p) + h2(i + 1, j + 1) * p) * q;
};
const lerp3 = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t) as RGB;
/** A colour by height: [y, colour] from the foot up. */
const ramp = (stops: [number, RGB][], y: number): RGB => {
  if (y <= stops[0][0]) return stops[0][1];
  for (let k = 1; k < stops.length; k++) if (y <= stops[k][0]) return lerp3(stops[k - 1][1], stops[k][1], (y - stops[k - 1][0]) / (stops[k][0] - stops[k - 1][0]));
  return stops[stops.length - 1][1];
};

/** Into the furnishing mesh, a piece whose colour is each vertex's own (sRGB). */
function tinted(f: Putter, o: Mesh, M: Mat4, rough: number, colour: (p: V3, k: number) => RGB): void {
  const n0 = f.m.vertices, nv = o.vertices, p = o.p.slice();
  f.put(o, 0xffffff, rough, 0, M);
  for (let k = 0; k < nv; k++) {
    const c = colour([p[k * 3], p[k * 3 + 1], p[k * 3 + 2]], k);
    for (let q = 0; q < 3; q++) f.col[(n0 + k) * 3 + q] = Math.pow(Math.max(0, c[q]) / 255, 2.2);
  }
}
/** A grid facing the square at x: the corners (v, y) of its cells where `keep` has their middle. */
function grid(x: number, v0: number, v1: number, y0: number, y1: number, dv: number, dy: number, keep: (v: number, y: number) => boolean = () => true): Mesh {
  const m = new Mesh(), nv = Math.ceil((v1 - v0) / dv), ny = Math.ceil((y1 - y0) / dy), id = new Map<number, number>();
  const at = (i: number, j: number): number => {
    const key = j * (nv + 1) + i;
    let q = id.get(key);
    if (q === undefined) { const v = v0 + ((v1 - v0) * i) / nv, y = y0 + ((y1 - y0) * j) / ny; q = m.vert([x, y, v], [1, 0, 0], v, y); id.set(key, q); }
    return q;
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nv; i++) if (keep(v0 + ((v1 - v0) * (i + 0.5)) / nv, y0 + ((y1 - y0) * (j + 0.5)) / ny)) m.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
  return m.finish();
}

/** The grey-green marble, on the wall between the archivolt and each column and over the arch. */
const GREEN: Record<1 | -1, [number, RGB][]> = {
  1: [[20.2, [150, 148, 140]], [21.6, [153, 157, 151]], [23.4, [161, 164, 161]], [24.1, [154, 156, 152]], [24.5, [128, 126, 119]], [25.2, [150, 150, 145]], [25.8, [154, 153, 148]], [26.3, [150, 149, 144]], [26.55, [132, 130, 124]]],
  [-1]: [[20.2, [166, 166, 162]], [21.6, [169, 170, 165]], [22.6, [171, 173, 168]], [24.1, [160, 163, 160]], [24.5, [146, 144, 138]], [25.2, [155, 157, 152]], [25.9, [149, 149, 142]], [26.3, [154, 155, 150]], [26.55, [140, 139, 133]]],
};
const VEIN: RGB = [150, 128, 112];
function greenMarble(f: Putter, M: Mat4): void {
  const x = F + FWD + 0.012, R = LOGGIA.arch - 0.02;
  for (const s of [1, -1] as const) {
    const colour = (p: V3): RGB => {
      const v = Math.abs(p[2]), y = p[1], c = ramp(GREEN[s], y), a = noise(v * 3.1 + s * 9, y * 2.6), b = noise(v * 9 + s * 4, y * 7.5), d = noise(v * 21, y * 17 + s * 3);
      // (pinkish stains, more in the spandrels' corners and down the edges)
      const stain = Math.max(0, Math.min(1, (a * 0.55 + b * 0.45 - 0.56) * 4)) * (y > 24.4 ? 0.6 : 0.35);
      const k = 1 + (b - 0.5) * 0.1 + (d - 0.5) * 0.1;
      return lerp3(c, VEIN, stain).map((q) => q * k) as RGB;
    };
    const run = (a: number, b: number, y0: number, y1: number, dv: number, dy: number, keep?: (v: number, y: number) => boolean): void => tinted(f, grid(x, s > 0 ? a : -b, s > 0 ? b : -a, y0, y1, dv, dy, keep), M, 0.75, colour);
    run(1.98, 2.36, 18.2, 24.3, 0.063, 0.12);
    run(0, 2.36, 24.3, 26.56, 0.075, 0.075, (v, y) => Math.hypot(v, y - LOGGIA.spring) > R - 0.08);
  }
}

/** The strips of wall between each column and its red pilaster: grey, weathered, a tan stone over the band, the north one
 *  stained orange under it. */
const STRIP: Record<1 | -1, [number, RGB][]> = {
  1: [[20.0, [133, 130, 124]], [20.6, [143, 143, 135]], [21.3, [138, 134, 128]], [22.2, [144, 140, 133]], [22.7, [150, 141, 133]], [23.2, [158, 146, 139]], [23.7, [156, 149, 145]], [24.05, [150, 141, 135]]],
  [-1]: [[20.0, [162, 158, 152]], [20.8, [156, 150, 145]], [21.4, [153, 147, 141]], [22.2, [161, 155, 149]], [22.8, [163, 153, 145]], [23.0, [178, 136, 116]], [23.5, [177, 136, 118]], [23.75, [172, 146, 132]], [24.05, [166, 150, 140]]],
};
function wallStrips(f: Putter, M: Mat4): void {
  const x = F + FWD + 0.012;
  for (const s of [1, -1] as const) tinted(f, grid(x, s > 0 ? 2.75 : -3.5, s > 0 ? 3.5 : -2.75, 18.9, 24.1, 0.047, 0.065), M, 0.85, (p) => {
    const v = Math.abs(p[2]), y = p[1], c = ramp(STRIP[s], y), b = noise(v * 8 + s * 6, y * 5.5), d = noise(v * 19 + s * 2, y * 14);
    const pale = Math.max(0, Math.min(1, (b * 0.6 + d * 0.5 - 0.58) * 4.5)), tan = Math.max(0, Math.min(1, (noise(v * 6 + 31 * s, y * 4.2) - 0.6) * 3)) * Math.max(0, Math.min(1, (y - 21) / 2));
    return lerp3(lerp3(c.map((q) => q * (0.84 + 0.24 * d)) as RGB, [178, 179, 171], pale * 0.75), [160, 116, 94], tan * 0.6);
  });
}

/** The window's timber: the transom, the bars, the fan over it, and the pale frame round its head. */
const TIMBER = 0xbab6bb;
function timber(f: Putter, M: Mat4): void {
  const G = LOGGIA, x = F + FWD - G.back, all = new Mesh(), R = G.half;
  const bar = (v: number, w: number, y0: number, y1: number, d: number): void => { all.add(box(x - 0.05, y0, v - w / 2, x + d, y1, v + w / 2, ['x-'])); };
  const rail = (y: number, w: number, v0: number, v1: number, d: number): void => { all.add(box(x - 0.05, y - w / 2, v0, x + d, y + w / 2, v1, ['x-'])); };
  bar(0, 0.095, G.floor, 25.9, 0.06);
  for (const k of [-2, -1, 1, 2]) bar(k * 0.5655, 0.048, G.floor, 24.57, 0.035);
  for (const s of [-1, 1]) bar(s * (R - 0.03), 0.07, G.floor, 24.57, 0.04);
  rail(24.635, 0.13, -R, R, 0.09);
  for (const y of BARS) all.add(box(x - 0.05, y - 0.023, -R, x + 0.03, y + 0.023, R, ['x-', 'y-']));
  // the fan: two arcs, four rays from the inner one to the frame
  const arcOf = (r: number, cy: number, n: number): V3[] => Array.from({ length: n + 1 }, (_, k) => { const a = (Math.PI * k) / n; return [x, cy + r * Math.sin(a), r * Math.cos(a)] as V3; });
  for (const [r, cy, n] of [[0.53, 24.55, 14], [1.11, 24.5, 22]]) all.add(tube(arcOf(r, cy, n), () => 0.03, 4, [1, 0, 0]));
  for (const a of [31, 59.5, 120.5, 149]) { const c = Math.cos(a * RAD), q = Math.sin(a * RAD); all.add(tube([[x, 24.4 + 0.62 * q, 0.62 * c], [x, 24.4 + 1.78 * q, 1.78 * c]], () => 0.03, 4, [1, 0, 0])); }
  f.put(all, TIMBER, 0.6, 0, M);
  // the pale frame inside the stone arch
  const ring: P2[] = [];
  for (let k = 0; k <= 22; k++) { const a = (Math.PI * k) / 22; ring.push([R * Math.cos(a), G.spring + R * Math.sin(a)]); }
  for (let k = 22; k >= 0; k--) { const a = (Math.PI * k) / 22; ring.push([(R - 0.115) * Math.cos(a), G.spring + (R - 0.115) * Math.sin(a)]); }
  f.put(prism(ring, [F + FWD, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], 0.02, 0.12, { back: false, crease: 40 }), 0xb2aba6, 0.7, 0, M);
}

/** The curtains behind the bars: folds hung the full height, shaded under each bar, dark under the first, and over the fan the
 *  dark of the room. */
const BARS = [24.4, 23.525, 22.685, 21.85, 21.02, 20.18, 19.34];
function curtains(f: Putter, M: Mat4): void {
  const G = LOGGIA, x = F + FWD - G.back - 0.07, R = G.half + 0.04, NV = 168;
  const ys = [G.floor, ...BARS.slice().reverse().flatMap((y) => [y - 0.3, y - 0.16, y - 0.05, y + 0.02]), 24.6, 24.75, 24.9, 25.05, 25.2, 25.35, 25.5, 25.6, 25.7, 25.8, 25.9, 26.05];
  const m = new Mesh(), fold: number[] = [];
  const at = (v: number, row: number): number => {
    // (each pane has two folds or so, uneven, each row of panes' a little apart from the next's: light where they turn to the
    // square, darker in between)
    const u = v / 0.125 + 0.35 * Math.sin(v * 7.3 + row * 0.25) + 0.3 * Math.sin(v * 17.1 + 1 + row * 0.15);
    return 0.62 * Math.pow(0.5 + 0.5 * Math.cos(u * 2 * Math.PI), 0.8) * (0.55 + 0.45 * noise(v * 6.1 + 50, row * 0.35)) + 0.5 * noise(v * 2.6 + 9, row * 0.5);
  };
  ys.forEach((y) => { const row = BARS.filter((b) => b > y).length; for (let i = 0; i <= NV; i++) { const v = -R + (2 * R * i) / NV; m.vert([x, y, v], [1, 0, 0], v, y); fold.push(at(v, row)); } });
  for (let j = 0; j + 1 < ys.length; j++) for (let i = 0; i < NV; i++) { const q = j * (NV + 1) + i; m.quad(q, q + 1, q + NV + 2, q + NV + 1); }
  m.finish();
  tinted(f, m, M, 0.9, ([, y, v], k) => {
    const t = fold[k], south = v > 0 ? 0.965 : 1, down = Math.max(0, Math.min(1, (24 - y) / 4));
    let c = lerp3(lerp3([142, 144, 149], [150, 151, 155], down), lerp3([187, 188, 191], [204, 205, 208], down), t).map((q) => q * south) as RGB;
    // under each bar its shade; under the first one the valance's
    const b = BARS.find((q) => q > y - 0.03 && q - y < 0.2);
    if (b !== undefined) c = c.map((q) => q * (b === 24.4 ? 0.72 : 0.94)) as RGB;
    // over the transom the curtain, then the dark behind the arch
    if (y >= 24.41) {
      c = c.map((q) => q * 0.87) as RGB;
      const r = Math.hypot(v, y - G.spring), edge = 1.36 + 0.2 * Math.abs(v), d = Math.max(0, Math.min(1, (r - edge + 0.07) / 0.14));
      c = lerp3(c, [34, 38, 40], d);
    }
    return c;
  });
}

/** The relief under the balcony, behind the hanging: Christ giving Peter the keys; robed figures before a dark ground. */
function relief(f: Putter, M: Mat4): void {
  const R = LOGGIA.relief, x = F + FWD + LOGGIA.low.out + 0.02, [y0, y1] = R.y;
  tinted(f, grid(x, -R.half, R.half, y0, y1, 0.3, 0.25), M, 0.9, ([, y]) => ramp([[y0, [78, 74, 70]], [14.1, [60, 58, 55]], [14.4, [46, 46, 44]], [15.6, [34, 35, 34]], [y1, [26, 27, 26]]], y));
  // the ground they stand on
  tinted(f, box(x, y0, -R.half, x + 0.2, y0 + 0.1, R.half, ['x-', 'y-']), M, 0.9, () => [104, 100, 95]);
  const men: [number, number, number][] = [[1.56, 1.78, 0], [1.2, 1.7, 1], [0.86, 1.74, 2], [0.42, 1.86, 3], [-0.08, 1.3, 4], [-0.55, 1.72, 5], [-0.95, 1.75, 6], [-1.3, 1.7, 7], [-1.6, 1.74, 8]];
  men.forEach(([v, h, k]) => {
    const foot = y0 + 0.08, robe = new Mesh(), NU = 11, g: V3[][] = [], turn = k % 2 ? 1 : -1;
    // (feet to shoulders, then in to the neck; a cloak's edge across it, its folds hung from the far shoulder)
    for (const [t, w] of [[0, 0.21], [0.14, 0.2], [0.3, 0.185], [0.46, 0.18], [0.6, 0.185], [0.72, 0.195], [0.8, 0.19], [0.845, 0.13], [0.88, 0.055]] as const) {
      g.push(Array.from({ length: NU + 1 }, (_, i) => { const a = Math.PI * (i / NU), fold = 1 + (t < 0.75 ? 0.2 : 0.06) * Math.sin(i * 1.9 + k * 1.7 + t * 4 * turn); return [x + 0.04 + 0.85 * w * Math.sin(a) * fold, foot + h * t, v + turn * 0.03 * Math.sin(t * 3 + 0.4) - w * Math.cos(a)] as V3; }));
    }
    const n0 = g.map((row) => row.map((p) => robe.vert(p, [0.9, 0.1, (p[2] - v) * 2], p[2], p[1])));
    for (let j = 0; j + 1 < g.length; j++) for (let i = 0; i < NU; i++) robe.quad(n0[j][i], n0[j][i + 1], n0[j + 1][i + 1], n0[j + 1][i]);
    robe.finish();
    const tone = [128, 122, 108, 136, 100, 130, 116, 108, 112][k];
    tinted(f, robe, M, 0.8, (p, q) => {
      const i = q % (NU + 1), shade = 0.62 + 0.38 * Math.sin(i * 1.9 + k * 1.7 + ((p[1] - foot) / h) * 4 * turn + 1.2), c = tone * shade * (0.75 + 0.5 * noise(q * 0.9 + k * 13, p[1] * 3)) * (p[1] - y0 < 0.35 ? 0.9 : 0.75 + 0.25 * Math.min(1, (p[1] - y0) / 1.2));
      return [c, c * 0.985, c * 0.965];
    });
    const c = tone * 0.9, hx = x + 0.1, hy = foot + h * 0.955, hz = v + turn * 0.045;
    tinted(f, new Mesh().add(ball(1, 0, 8, 6), matMul(matTranslate(hx, hy, hz), matScale(0.075, 0.1, 0.07))).add(ball(1, 0, 7, 5), matMul(matTranslate(hx - 0.02, hy + 0.025, hz - turn * 0.02), matScale(0.08, 0.095, 0.082))), M, 0.8, (p, q) => { const t = p[0] > hx + 0.02 && q < 63 ? 1 : 0.62; return [c * t, c * t * 0.985, c * t * 0.96]; });
    // an arm raised across, its sleeve
    tinted(f, new Mesh().add(tube([[x + 0.12, foot + h * 0.78, v + turn * 0.17], [x + 0.2, foot + h * 0.64, v + turn * 0.2], [x + 0.24, foot + h * 0.68, v - turn * 0.02], [x + 0.25, foot + h * 0.73, v - turn * 0.12]], (q) => 0.055 - 0.008 * q, 5, [1, 0, 0])), M, 0.8, () => [tone * 0.78, tone * 0.77, tone * 0.75]);
  });
}

/** All of it, in the façade's frame through `M`. */
export function loggiaDress(f: Putter, M: Mat4): void {
  greenMarble(f, M);
  wallStrips(f, M);
  curtains(f, M);
  timber(f, M);
  relief(f, M);
}
