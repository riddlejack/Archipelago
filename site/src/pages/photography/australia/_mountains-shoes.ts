// Jack's shoes, drawn in ink and wash in the hand of the Abisko sled team (_mountains-ink.ts): a pair of wet trail
// shoes left on a sandstone step by the steps at Wentworth Falls, one standing, its partner tipped on its side against
// it showing its tread, laces loose, a puddle on the stone and a fern tip coming up beside the step. Two uses: a small
// pale mark on the rail's profile (on the dark ground), and a vignette on paper that opens on hover or focus, where a
// loose lace swings and settles and a drip gathers at the toe and falls into the puddle.
import { type Pt, TAU, brush, contour, grainTile, hash, smooth, smoothPath, spline } from './_mountains-ink';

type RGB = [number, number, number];
/** a straight stroke as three points (the brush tapers both ends of whatever it is given) */
const seg = (a: Pt, b: Pt): Pt[] => [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], b];
const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`;

export interface Style {
  paper: boolean;
  ink: RGB;
  /** the pen's half-width in the drawing's units (default 0.0068 on paper, 0.02 pale: the rail's mark is drawn small) */
  weight?: number;
}
export const PAPER: Style = { paper: true, ink: [26, 28, 33] };
export const PALE: Style = { paper: false, ink: [226, 221, 209] };

/** the drawing's own units: 2.4 across, 1.55 down */
export const UNITS = { w: 2.4, h: 1.55 };

let grain: HTMLCanvasElement | null = null;

/** Map a shoe's local point (heel at 0, toe at 1, sole on y = 0, up negative) into the drawing. */
function place(o: { x: number; y: number; a: number; s: number }) {
  const c = Math.cos(o.a);
  const s = Math.sin(o.a);
  return ([x, y]: Pt): Pt => [o.x + (x * c - y * s) * o.s, o.y + (x * s + y * c) * o.s];
}

/**
 * Draw the scene into `g` (already scaled to units). `t`: seconds since the visitor touched the shoes (negative: at
 * rest). `lace`: the loose lace's swing, -1..1.
 */
export function drawShoes(g: CanvasRenderingContext2D, style: Style, t: number, opts: { fern?: boolean; step?: boolean } = {}) {
  const ink = style.ink;
  const I = (a: number) => rgba(ink, a);
  const paper = style.paper;
  const lw = style.weight ?? (paper ? 0.0068 : 0.02);
  const swing = t >= 0 ? Math.exp(-t * 1.5) * Math.sin(t * 7.2) : 0;

  // --- the step: a block of sandstone, its top a little uneven, bedding lines on its face, a wet patch under the shoes
  const top: Pt[] = [[-0.1, 1.11], [0.4, 1.08], [0.9, 1.085], [1.4, 1.075], [1.9, 1.09], [2.5, 1.07]];
  if (opts.step !== false) {
    const block = smoothPath([...top, [2.5, 1.62], [-0.1, 1.62]]);
    if (paper) {
      const sg = g.createLinearGradient(0, 1.05, 0, 1.6);
      sg.addColorStop(0, 'rgba(196,172,138,0.55)');
      sg.addColorStop(0.25, 'rgba(176,150,116,0.42)');
      sg.addColorStop(1, 'rgba(150,128,100,0.18)');
      g.fillStyle = sg;
      g.fill(block);
      // the top of the step, darker where it is wet
      g.fillStyle = 'rgba(80,72,64,0.18)';
      g.beginPath();
      g.ellipse(1.1, 1.1, 0.95, 0.04, 0, 0, TAU);
      g.fill();
    } else {
      g.fillStyle = 'rgba(150,160,170,0.12)';
      g.fill(block);
    }
    g.fillStyle = I(paper ? 0.85 : 0.6);
    brush(g, spline(top, false, 0.03), lw * 0.9, { seed: 11, tin: 0.04, tout: 0.04, tremor: 0.5, step: 0.03 });
    if (paper) {
      // bedding on the face, light and broken
      for (let i = 0; i < 4; i++) {
        const y = 1.2 + i * 0.1 + hash(i) * 0.03;
        g.fillStyle = I(0.22 + hash(i + 3) * 0.15);
        brush(g, [[0.05 + hash(i * 3) * 0.3, y], [0.9, y + 0.01], [1.6 + hash(i * 5) * 0.6, y - 0.008]], lw * 0.45, { seed: 20 + i, tin: 0.3, tout: 0.3, tremor: 0.5, step: 0.03 });
      }
      // the puddle: pale sky in it, a dark edge and a glint
      g.fillStyle = 'rgba(176,192,206,0.65)';
      g.beginPath();
      g.ellipse(1.98, 1.106, 0.27, 0.032, 0, 0, TAU);
      g.fill();
      g.fillStyle = I(0.5);
      brush(g, [[1.72, 1.112], [1.98, 1.14], [2.25, 1.11]], lw * 0.45, { seed: 41, tin: 0.3, tout: 0.3, tremor: 0.2, step: 0.02 });
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.fillRect(1.86, 1.098, 0.12, 0.006);
    }
  }

  // --- the fern tip, coming up beside the step at the left
  if (opts.fern !== false && paper) {
    const stem: Pt[] = [[0.02, 1.6], [0.1, 1.32], [0.2, 1.08], [0.32, 0.9], [0.42, 0.82], [0.46, 0.86], [0.42, 0.88]];
    const sp = spline(stem, false, 0.02);
    // pinnae, alternate, shorter toward the curled tip; a green wash under each stroke
    for (let i = 4; i < sp.length - 5; i += 2) {
      const a = sp[i - 1];
      const b = sp[i + 1];
      const tx = b[0] - a[0];
      const ty = b[1] - a[1];
      const tl = Math.hypot(tx, ty) || 1;
      const k = 1 - i / sp.length;
      for (const side of [1, -1]) {
        const len = (0.08 + 0.15 * k) * (0.85 + hash(i * 7 + side) * 0.3);
        const nx = (-ty / tl) * side;
        const ny = (tx / tl) * side;
        const p0 = sp[i];
        const tip: Pt = [p0[0] + nx * len + (tx / tl) * len * 0.5, p0[1] + ny * len + (ty / tl) * len * 0.5];
        const mid: Pt = [p0[0] + nx * len * 0.5 + (tx / tl) * len * 0.15, p0[1] + ny * len * 0.5 + (ty / tl) * len * 0.15];
        g.fillStyle = 'rgba(104,128,74,0.42)';
        brush(g, [p0, mid, tip], 0.026 * (0.5 + k), { seed: i * 3 + side, tin: 0.1, tout: 0.7, tremor: 0.2, step: 0.01 });
        g.fillStyle = I(0.55);
        brush(g, [p0, mid, tip], lw * 0.35, { seed: i * 5 + side, tin: 0.1, tout: 0.6, tremor: 0.3, step: 0.01 });
      }
    }
    g.fillStyle = I(0.75);
    brush(g, sp, lw * 0.6, { seed: 55, tin: 0.05, tout: 0.5, tremor: 0.3, step: 0.02 });
  }

  // --- the partner, tipped on its side against the standing shoe, its sole toward us, toe up
  {
    const P = place({ x: 0.36, y: 1.07, a: -0.62, s: 0.98 });
    // the sole, seen from below: a long peanut, wide at the forefoot, narrow at the waist
    const sole: Pt[] = [];
    // around the outline: wide at the forefoot, pinched at the waist, a rounded heel and toe
    const half = (x: number) => 0.105 + 0.06 * Math.exp(-((x - 0.74) ** 2) / 0.05) + 0.03 * Math.exp(-((x - 0.14) ** 2) / 0.02) - 0.025 * Math.exp(-((x - 0.44) ** 2) / 0.012);
    for (let i = 0; i < 40; i++) {
      const th = (i / 40) * TAU;
      const x = 0.5 - 0.5 * Math.cos(th);
      sole.push([x, -0.15 - half(x) * Math.sin(th) * 1.0]);
    }
    const sp = sole.map(P);
    const path = smoothPath(sp);
    // the upper's edge showing behind the sole's rim
    g.fillStyle = paper ? 'rgba(58,60,64,0.55)' : 'rgba(200,204,210,0.16)';
    g.fill(path);
    // wet: darker toward the heel, which sits in the wet on the stone
    if (paper) {
      const a = P([0, -0.15]);
      const b = P([1, -0.15]);
      const wg = g.createLinearGradient(a[0], a[1], b[0], b[1]);
      wg.addColorStop(0, 'rgba(20,22,26,0.4)');
      wg.addColorStop(0.5, 'rgba(20,22,26,0.05)');
      wg.addColorStop(1, 'rgba(20,22,26,0)');
      g.save();
      g.clip(path);
      g.fillStyle = wg;
      g.fill(path);
      g.restore();
    }
    // the tread: chevron lugs
    g.fillStyle = I(paper ? 0.6 : 0.5);
    for (let i = 0; i < 9; i++) {
      const u = 0.07 + i * 0.105;
      if (Math.abs(u - 0.42) < 0.05) continue;
      for (const side of [-1, 1]) {
        const a = P([u, -0.15 + side * 0.015]);
        const b = P([u + 0.04, -0.15 + side * (0.05 + 0.4 * (0.105 + 0.06 * Math.exp(-((u - 0.74) ** 2) / 0.05)))]);
        brush(g, seg(a, b), lw * 0.55, { seed: i * 9 + side, tin: 0.2, tout: 0.2, tremor: 0.2, step: 0.005 });
      }
    }
    g.fillStyle = I(paper ? 0.9 : 0.75);
    contour(g, spline(sp, true, 0.02), lw, 7, { top: 0.5, bottom: 1.5, breaks: 0.5 });
  }

  // --- the standing shoe
  {
    const P = place({ x: 0.82, y: 1.082, a: -0.01, s: 1.12 });
    const out: Pt[] = [
      [0.02, -0.02], [-0.012, -0.12], [0.008, -0.26], [0.06, -0.37], [0.14, -0.415], [0.24, -0.375], [0.33, -0.41], [0.42, -0.43],
      [0.6, -0.31], [0.8, -0.205], [0.94, -0.15], [1.0, -0.075], [0.985, 0.0], [0.5, 0.012],
    ].map((p) => P(p as Pt));
    const body = smoothPath(out);
    // wash: a slate upper, darker and wetter toward the sole, a little sky on its top
    {
      const a = P([0.5, -0.43]);
      const b = P([0.5, 0.0]);
      const wg = g.createLinearGradient(a[0], a[1], b[0], b[1]);
      if (paper) {
        wg.addColorStop(0, 'rgba(118,132,146,0.38)');
        wg.addColorStop(0.55, 'rgba(84,96,110,0.55)');
        wg.addColorStop(1, 'rgba(40,44,52,0.78)');
      } else {
        wg.addColorStop(0, 'rgba(190,204,218,0.22)');
        wg.addColorStop(1, 'rgba(150,164,178,0.1)');
      }
      g.fillStyle = wg;
      g.fill(body);
    }
    // the midsole: pale, its foot dark with wet and grit
    const mid = smoothPath([[0.01, -0.085], [0.5, -0.07], [0.96, -0.09], [1.0, -0.05], [0.985, 0.0], [0.5, 0.012], [0.02, -0.02]].map((p) => P(p as Pt)));
    g.fillStyle = paper ? 'rgba(222,216,204,0.75)' : 'rgba(230,226,216,0.2)';
    g.fill(mid);
    if (paper) {
      g.fillStyle = 'rgba(30,30,32,0.45)';
      g.fill(smoothPath([[0.02, -0.02], [0.5, -0.008], [0.985, -0.012], [0.985, 0.0], [0.5, 0.012]].map((p) => P(p as Pt))));
    }
    g.fillStyle = I(paper ? 0.95 : 0.8);
    contour(g, spline(out, true, 0.02), lw, 3, { top: 0.45, bottom: 1.7, breaks: 0.55 });
    g.fillStyle = I(0.55);
    brush(g, [[0.01, -0.085], [0.5, -0.07], [0.96, -0.09]].map((p) => P(p as Pt)), lw * 0.5, { seed: 61, tin: 0.2, tout: 0.2, tremor: 0.3, step: 0.02 });
    // the collar, the heel tab, the toe cap
    g.fillStyle = I(0.7);
    brush(g, [[0.08, -0.36], [0.17, -0.33], [0.27, -0.35], [0.36, -0.4]].map((p) => P(p as Pt)), lw * 0.6, { seed: 62, tin: 0.2, tout: 0.3, tremor: 0.3, step: 0.02 });
    brush(g, [[0.03, -0.33], [0.05, -0.43], [0.1, -0.41]].map((p) => P(p as Pt)), lw * 0.55, { seed: 63, tin: 0.2, tout: 0.4, tremor: 0.3, step: 0.02 });
    brush(g, [[0.76, -0.21], [0.83, -0.11], [0.97, -0.08]].map((p) => P(p as Pt)), lw * 0.45, { seed: 64, tin: 0.3, tout: 0.3, tremor: 0.3, step: 0.02 });
    // the overlays: a sweep from the heel to the laces, a mudguard along the foot
    g.fillStyle = I(0.45);
    brush(g, [[0.12, -0.12], [0.3, -0.2], [0.45, -0.3], [0.52, -0.36]].map((p) => P(p as Pt)), lw * 0.5, { seed: 65, tin: 0.3, tout: 0.3, tremor: 0.35, step: 0.01 });
    brush(g, [[0.05, -0.12], [0.4, -0.115], [0.7, -0.14], [0.9, -0.13]].map((p) => P(p as Pt)), lw * 0.45, { seed: 66, tin: 0.3, tout: 0.3, tremor: 0.35, step: 0.01 });
    // the tongue, standing up out of the loosened laces
    g.fillStyle = paper ? 'rgba(96,108,120,0.45)' : 'rgba(200,210,220,0.15)';
    const tongue = smoothPath([[0.38, -0.42], [0.36, -0.5], [0.42, -0.52], [0.48, -0.45], [0.47, -0.4]].map((p) => P(p as Pt)));
    g.fill(tongue);
    g.fillStyle = I(0.8);
    brush(g, [[0.37, -0.42], [0.36, -0.5], [0.42, -0.52], [0.48, -0.45]].map((p) => P(p as Pt)), lw * 0.55, { seed: 67, tin: 0.2, tout: 0.4, tremor: 0.3, step: 0.01 });
    // laces: crossings down the vamp, loosened
    for (let i = 0; i < 4; i++) {
      const u = 0.44 + i * 0.055;
      const v = -0.41 + i * 0.03;
      g.fillStyle = I(0.75);
      brush(g, seg(P([u - 0.02, v - 0.01]), P([u + 0.035, v + 0.035])), lw * 0.5, { seed: 70 + i, tin: 0.2, tout: 0.2, tremor: 0.2, step: 0.005 });
      brush(g, seg(P([u + 0.03, v - 0.015]), P([u - 0.01, v + 0.04])), lw * 0.5, { seed: 80 + i, tin: 0.2, tout: 0.2, tremor: 0.2, step: 0.005 });
    }
    // the loose ends: one over the side down to the stone, swinging when touched; one short
    const sw = swing * 0.06;
    g.fillStyle = I(0.8);
    brush(g, [[0.43, -0.43], [0.46 + sw * 0.4, -0.32], [0.47 + sw, -0.2], [0.5 + sw * 1.3, -0.08], [0.56 + sw * 0.6, 0.005]].map((p) => P(p as Pt)), lw * 0.42, { seed: 90, tin: 0.05, tout: 0.4, tremor: 0.25, step: 0.01 });
    brush(g, [[0.45, -0.43], [0.53 + sw * 0.3, -0.39], [0.58 + sw * 0.6, -0.33]].map((p) => P(p as Pt)), lw * 0.38, { seed: 91, tin: 0.05, tout: 0.5, tremor: 0.25, step: 0.01 });
    // the drip: gathers at the toe, falls, rings the puddle
    if (paper && t >= 0 && t < 3) {
      const toe = P([0.995, -0.03]);
      const water = 'rgba(150,172,196,0.9)';
      if (t < 1.3) {
        const r = 0.012 + 0.02 * smooth(t / 1.3);
        g.fillStyle = water;
        g.beginPath();
        g.ellipse(toe[0], toe[1] + r, r * 0.8, r, 0, 0, TAU);
        g.fill();
        g.fillStyle = I(0.6);
        g.beginPath();
        g.arc(toe[0] - r * 0.3, toe[1] + r * 0.6, r * 0.25, 0, TAU);
        g.fill();
      } else if (t < 1.55) {
        const k = (t - 1.3) / 0.25;
        g.fillStyle = water;
        g.beginPath();
        g.ellipse(toe[0] + 0.02 * k, toe[1] + 0.03 + k * k * 0.1, 0.018, 0.026, 0, 0, TAU);
        g.fill();
      } else {
        const k = smooth((t - 1.55) / 1.4);
        g.strokeStyle = `rgba(80,96,112,${(0.7 * (1 - k)).toFixed(3)})`;
        g.lineWidth = 0.005;
        for (const s of [1, 0.6]) {
          g.beginPath();
          g.ellipse(toe[0] + 0.02, 1.108, (0.02 + k * 0.12) * s, (0.004 + k * 0.016) * s, 0, 0, TAU);
          g.stroke();
        }
      }
    }
  }
}

/** Render the scene into a canvas at a scale (px per unit), with the paper's tooth knocked out of the ink. */
export function render(target: HTMLCanvasElement, style: Style, pxPerUnit: number, t: number, opts: { fern?: boolean; step?: boolean; offset?: [number, number] } = {}) {
  const w = target.width;
  const h = target.height;
  const g = target.getContext('2d')!;
  const layer = document.createElement('canvas');
  layer.width = w;
  layer.height = h;
  const l = layer.getContext('2d')!;
  l.setTransform(pxPerUnit, 0, 0, pxPerUnit, (opts.offset?.[0] ?? 0) * pxPerUnit, (opts.offset?.[1] ?? 0) * pxPerUnit);
  l.lineCap = 'round';
  l.lineJoin = 'round';
  drawShoes(l, style, t, opts);
  if (style.paper) {
    grain ??= grainTile();
    l.setTransform(1, 0, 0, 1, 0, 0);
    l.globalCompositeOperation = 'destination-out';
    l.globalAlpha = 0.28;
    const pat = l.createPattern(grain, 'repeat');
    if (pat) {
      l.fillStyle = pat;
      l.fillRect(0, 0, w, h);
    }
    l.globalAlpha = 1;
    l.globalCompositeOperation = 'source-over';
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, h);
  if (style.paper) {
    const pg = g.createRadialGradient(w * 0.5, h * 0.45, 0, w * 0.5, h * 0.5, w * 0.7);
    pg.addColorStop(0, '#efe9dc');
    pg.addColorStop(1, '#e2dacb');
    g.fillStyle = pg;
    g.fillRect(0, 0, w, h);
  }
  g.drawImage(layer, 0, 0);
}
