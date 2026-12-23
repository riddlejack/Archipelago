// The cut-out patterns of railings, screens, lace and washing, drawn once with the 2D canvas (by a worker: aside-jobs.ts) for trimmings.ts.
import { distances } from './edge-sums';

/** The cut-out patterns, and the metres of rail one picture of each covers. The numbers are layers of `patterns()`. */
export const CUT = { bars: 0, scroll: 1, turned: 2, boards: 3, spindles: 4, lace: 5, grating: 6, ladder: 7, glass: 8, filigree: 9, cross: 10, shirt: 11, trousers: 12, towel: 13, solid: 14 } as const;
export const TILE: [number, number][] = [[0.88, 1], [0.66, 0.95], [0.72, 0.8], [0.64, 0.95], [0.72, 0.95], [2, 0.9], [0.4, 0.4], [0.45, 0.3], [1.2, 1], [0.7, 0.95], [0.9, 0.95], [0.7, 0.75], [0.5, 0.95], [0.7, 0.9], [1, 1]];

type G = OffscreenCanvasRenderingContext2D;
export const N = 256;
const EDGE = 32;

function draw(g: G, k: number): void {
  const [W, Hh] = TILE[k], bar = (x: number, y: number, w: number, h: number): void => g.fillRect(x, y, w, h);
  const hole = (f: () => void): void => { g.globalCompositeOperation = 'destination-out'; f(); g.globalCompositeOperation = 'source-over'; };
  const disc = (x: number, y: number, r: number): void => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }, ring = (x: number, y: number, r: number, w: number): void => { g.lineWidth = w; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); };
  const curl = (x: number, y: number, r: number, from: number, way: number, w = 0.014): void => { g.lineWidth = w; g.beginPath(); for (let i = 0; i <= 40; i++) { const t = i / 40, a = from + way * t * 8.2, q = r * (1 - t * 0.78); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.stroke(); };
  g.lineCap = 'round';
  switch (k) {
    case CUT.bars:
      for (let i = 0; i < 8; i++) bar(0.055 + i * 0.11 - 0.009, 0, 0.018, Hh);
      bar(0, 0.08, W, 0.03); bar(0, 0.96, W, 0.04);
      break;
    case CUT.scroll:
      for (let i = 0; i < 2; i++) {
        const x = 0.165 + i * 0.33, s = i ? -1 : 1;
        bar(i * 0.33 - 0.008, 0, 0.016, Hh);
        curl(x + 0.02 * s, 0.70, 0.115, -1.2 * s, s * 0.95); curl(x - 0.02 * s, 0.30, 0.115, 1.9 * s, s * 0.95);
        g.lineWidth = 0.015; g.beginPath(); g.moveTo(x + 0.11, 0.62); g.bezierCurveTo(x + 0.02, 0.52, x - 0.02, 0.48, x - 0.11, 0.38); g.moveTo(x - 0.11, 0.62); g.bezierCurveTo(x - 0.02, 0.52, x + 0.02, 0.48, x + 0.11, 0.38); g.stroke();
        disc(x, 0.5, 0.032);
      }
      bar(0, 0.05, W, 0.03); bar(0, 0.13, W, 0.014); bar(0, 0.845, W, 0.014); bar(0, 0.91, W, 0.04);
      for (let i = 0; i < 8; i++) ring(0.0412 + i * 0.0825, 0.885, 0.022, 0.009);
      break;
    case CUT.turned:
      for (let i = 0; i < 4; i++) {
        const x = 0.09 + i * 0.18, half: [number, number][] = [[0.05, 0.06], [0.05, 0.12], [0.022, 0.15], [0.036, 0.19], [0.055, 0.27], [0.052, 0.34], [0.026, 0.48], [0.022, 0.55], [0.038, 0.58], [0.024, 0.61], [0.05, 0.65], [0.05, 0.72]];
        g.beginPath(); half.forEach(([r, y]) => g.lineTo(x + r, y)); [...half].reverse().forEach(([r, y]) => g.lineTo(x - r, y)); g.fill();
      }
      bar(0, 0, W, 0.07); bar(0, 0.71, W, 0.09);
      break;
    case CUT.boards:
      bar(0, 0, W, Hh);
      hole(() => {
        for (let i = 0; i < 4; i++) {
          const x = i * 0.16;
          bar(x - 0.004, 0.06, 0.008, 0.83);
          for (const y of [0.3, 0.66]) { g.beginPath(); g.ellipse(x, y, 0.026, 0.07, 0, 0, 7); g.fill(); }
          const c = x + 0.08;
          disc(c - 0.018, 0.505, 0.021); disc(c + 0.018, 0.505, 0.021); g.beginPath(); g.moveTo(c - 0.037, 0.495); g.lineTo(c + 0.037, 0.495); g.lineTo(c, 0.44); g.fill();
          disc(c, 0.80, 0.014); disc(c, 0.17, 0.014);
        }
      });
      break;
    case CUT.spindles: // two tiers, as on the balconies of the Caucasus
      bar(0, 0, W, 0.06); bar(0, 0.655, W, 0.035); bar(0, 0.89, W, 0.06);
      for (let i = 0; i < 6; i++) {
        const x = 0.06 + i * 0.12, half: [number, number][] = [[0.021, 0.05], [0.021, 0.11], [0.011, 0.14], [0.02, 0.24], [0.022, 0.32], [0.012, 0.36], [0.02, 0.385], [0.012, 0.41], [0.022, 0.46], [0.019, 0.55], [0.011, 0.61], [0.021, 0.64], [0.021, 0.67]];
        g.beginPath(); half.forEach(([r, y]) => g.lineTo(x + r, y)); [...half].reverse().forEach(([r, y]) => g.lineTo(x - r, y)); g.fill();
      }
      for (let i = 0; i < 3; i++) {
        const x = 0.12 + i * 0.24;
        ring(x, 0.79, 0.072, 0.02); disc(x, 0.79, 0.024);
        g.lineWidth = 0.016; for (const e of [-1, 1]) { g.beginPath(); g.moveTo(x + 0.05 * e, 0.84); g.lineTo(x + 0.12 * e, 0.89); g.moveTo(x + 0.05 * e, 0.74); g.lineTo(x + 0.12 * e, 0.69); g.stroke(); }
      }
      break;
    case CUT.lace: { // one arch between two posts, sawn out of boards
      const edge = (t: number): number => { const x = Math.abs(t - 0.5) * 2; return 0.62 - 0.56 * x ** 3.4; };
      g.beginPath(); g.moveTo(0, Hh); g.lineTo(W, Hh); g.lineTo(W, 0.05);
      for (let i = 60; i >= 0; i--) g.lineTo((i / 60) * W, edge(i / 60));
      g.fill();
      for (let i = 1; i < 26; i++) disc((i / 26) * W, edge(i / 26) + 0.012, 0.03); // a scalloped edge
      hole(() => {
        for (let i = 1; i < 26; i++) disc((i / 26) * W, edge(i / 26) + 0.012, 0.012);
        for (let i = 0; i < 16; i++) { const x = ((i + 0.5) / 16) * W; g.beginPath(); g.ellipse(x, 0.755, 0.026, 0.05, 0, 0, 7); g.fill(); disc(x + W / 32, 0.755, 0.013); }
        for (const e of [0, 1]) {
          const X = (u: number): number => (e ? W - u : u);
          for (const [x, y, r] of [[0.10, 0.56, 0.05], [0.24, 0.60, 0.04], [0.09, 0.42, 0.035], [0.37, 0.64, 0.028], [0.19, 0.49, 0.026], [0.07, 0.30, 0.022], [0.49, 0.655, 0.02]]) disc(X(x), y, r);
        }
      });
      bar(0, 0.84, W, 0.06);
      break;
    }
    case CUT.grating:
      for (let i = 0; i < 5; i++) bar(0, i * 0.08 + 0.022, W, 0.036);
      bar(0.19, 0, 0.02, Hh);
      break;
    case CUT.ladder:
      bar(0, 0, 0.035, Hh); bar(W - 0.035, 0, 0.035, Hh); bar(0, 0.14, W, 0.022);
      break;
    case CUT.glass:
      bar(0, 0, 0.022, Hh); bar(W - 0.022, 0, 0.022, Hh); bar(0, 0.955, W, 0.045); bar(0, 0, W, 0.05);
      break;
    case CUT.filigree:
      for (let i = 0; i < 2; i++) {
        const x = 0.175 + i * 0.35;
        for (const [y, s] of [[0.27, 1], [0.66, -1]] as const) for (const e of [-1, 1]) { curl(x + 0.08 * e, y, 0.085, s > 0 ? 1.57 : -1.57, e * s, 0.017); disc(x + 0.08 * e, y, 0.02); }
        ring(x, 0.465, 0.05, 0.016); disc(x, 0.465, 0.02); g.lineWidth = 0.017;
        g.beginPath(); g.moveTo(x, 0.1); g.lineTo(x, 0.41); g.moveTo(x, 0.52); g.lineTo(x, 0.86); g.moveTo(x - 0.175, 0.465); g.lineTo(x - 0.05, 0.465); g.moveTo(x + 0.05, 0.465); g.lineTo(x + 0.175, 0.465); g.stroke();
        bar(i * 0.35 - 0.008, 0, 0.016, Hh);
      }
      bar(0, 0.05, W, 0.035); bar(0, 0.855, W, 0.02); bar(0, 0.91, W, 0.04);
      break;
    case CUT.cross:
      g.lineCap = 'butt'; g.lineWidth = 0.045;
      for (let i = 0; i < 2; i++) { const x = i * 0.45; g.beginPath(); g.moveTo(x, 0.09); g.lineTo(x + 0.45, 0.86); g.moveTo(x, 0.86); g.lineTo(x + 0.45, 0.09); g.stroke(); bar(x - 0.0275, 0, 0.055, Hh); }
      bar(0, 0.02, W, 0.07); bar(0, 0.86, W, 0.09);
      break;
    case CUT.shirt:
      g.beginPath(); for (const [x, y] of [[0.2, 0.02], [0.5, 0.02], [0.51, 0.5], [0.60, 0.38], [0.68, 0.44], [0.55, 0.70], [0.43, 0.74], [0.35, 0.70], [0.27, 0.74], [0.15, 0.70], [0.02, 0.44], [0.10, 0.38], [0.19, 0.5]]) g.lineTo(x, y); g.fill();
      break;
    case CUT.trousers:
      g.beginPath(); for (const [x, y] of [[0.06, 0.02], [0.21, 0.02], [0.25, 0.62], [0.29, 0.02], [0.44, 0.02], [0.43, 0.94], [0.07, 0.94]]) g.lineTo(x, y); g.fill();
      break;
    default:
      bar(k === CUT.towel ? 0.02 : -1, k === CUT.towel ? 0.03 : -1, k === CUT.towel ? W - 0.04 : 3, k === CUT.towel ? 0.9 : 3);
  }
}

/** All of them, a layer each: how far a point lies inside the pattern in red, and how much of a wider patch it fills in green. */
export function patternPixels(): Uint8Array<ArrayBuffer> {
  const M = N + EDGE * 2, cv = new OffscreenCanvas(M, M), g = cv.getContext('2d', { willReadFrequently: true })!, out = new Uint8Array(N * N * 2 * TILE.length);
  TILE.forEach(([w, h], k) => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, M, M);
    const once = k === CUT.lace || k >= CUT.shirt;
    // drawn over its own edges, so that it meets itself when it repeats
    for (const i of once ? [0] : [-1, 0, 1]) for (const j of k === CUT.grating || k === CUT.ladder ? [-1, 0, 1] : [0]) {
      g.setTransform(N / w, 0, 0, -N / h, EDGE + i * N, EDGE + N + j * N);
      g.save();
      g.beginPath(); g.rect(once ? -0.2 : 0, -0.2, once ? w + 0.4 : w, h + 0.4); g.clip();
      g.fillStyle = g.strokeStyle = '#000';
      draw(g, k);
      g.restore();
    }
    const a = g.getImageData(0, 0, M, M).data, d = distances(a, M, M, 8);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const s = (y + EDGE) * M + x + EDGE, t = (k * N * N + (N - 1 - y) * N + x) * 2;
      out[t] = d[s]; out[t + 1] = a[s * 4 + 3];
    }
  });
  return out;
}
