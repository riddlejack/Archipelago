// The Duomo, Florence: what is round and under the dome. The February sky, the hills and the town's roofs behind the
// dome in the view from the bell tower; the high thin cloud; and the Florence section's ground: the cathedral's
// cladding in its three marbles, flat-toned and pale, on which the bell tower's shadow lies (_duomo.ts moves it).
// Sources, what is estimated and the house rules are in _duomo.ts's header.
import { EYE, type Cam } from './_duomo-model';

type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c: RGB, k = 1) => `rgb(${Math.min(255, c[0] * k) | 0},${Math.min(255, c[1] * k) | 0},${Math.min(255, c[2] * k) | 0})`;
const hash = (a: number, b: number, c = 0) => {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
const lin = (v: number) => (v <= 10.3 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
export const luminance = (c: RGB) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
/** Lighten toward the haze until dark ink has its contrast on it. */
function pale(c: RGB, haze: RGB, floor = 0.25): RGB {
  let out = c;
  for (let i = 0; i < 8 && luminance(out) < floor; i++) out = mix(out, haze, 0.25);
  return out;
}

// --- the sky ---------------------------------------------------------------------------------------------------------
// The colours of the sky in frames -005 and -007 (a clear February afternoon, paler toward the horizon), set lighter
// than the photographs' deep exposure so that dark ink can stand on it (see the header: estimated).
const SKY: [number, RGB][] = [
  [0.62, [96, 146, 186]],
  [0.36, [110, 158, 194]],
  [0.18, [140, 180, 204]],
  [0.07, [178, 204, 212]],
  [0.0, [208, 218, 210]],
  [-0.05, [210, 216, 206]],
];
const HAZE: RGB = [208, 216, 208];

/** The sky as a CSS gradient for a camera: each colour at the height its elevation has on the screen. */
export function skyCss(cam: Cam): string {
  return `linear-gradient(to bottom, ${SKY.map(([t, c]) => `${css(c)} ${(cam.hy - t * cam.f).toFixed(1)}px`).join(', ')})`;
}

/** High thin cloud: long flat streaks low in the sky, as frame -004 has along its horizon. Drawn twice across a
 *  canvas two windows wide, so that it can drift and come round. */
export function drawCloud(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number): void {
  ctx.clearRect(0, 0, 2 * w, h);
  for (let i = 0; i < 34; i++) {
    const x = hash(i, seed, 1) * w, y = h * (0.3 + 0.66 * hash(i, seed, 2) ** 0.7);
    const len = w * (0.12 + 0.3 * hash(i, seed, 3)), th = 4 + 20 * hash(i, seed, 4) * (y / h);
    ctx.fillStyle = `rgba(240,244,240,${(0.4 + 0.42 * hash(i, seed, 5)).toFixed(2)})`;
    for (const dx of [-w, 0, w]) {
      ctx.beginPath();
      ctx.moveTo(x + dx - len / 2, y);
      ctx.bezierCurveTo(x + dx - len * 0.2, y - th, x + dx + len * 0.25, y - th * 0.8, x + dx + len / 2, y + th * 0.1);
      ctx.bezierCurveTo(x + dx + len * 0.2, y + th * 0.7, x + dx - len * 0.3, y + th * 0.6, x + dx - len / 2, y);
      ctx.fill();
    }
  }
}

// --- hills and town --------------------------------------------------------------------------------------------------

/** The hills' skyline as an elevation (tangent) across the screen: two ranges, the farther paler. */
const ridge = (x: number, layer: number) => {
  const u = x / 400;
  return (
    (layer ? 0.03 : 0.046) +
    (layer ? 0.012 : 0.016) * Math.sin(u * 1.3 + layer * 2.1) +
    0.008 * Math.sin(u * 3.1 + 1.7 + layer) +
    0.004 * Math.sin(u * 7.3 + 0.4 * layer)
  );
};

/** The hills on the horizon and the town's roofs under them, back to front, as far as the window's foot. `scale` is
 *  the window's width against 2000 (the roofs keep their size against the dome). */
export function drawTown(ctx: CanvasRenderingContext2D, cam: Cam, w: number, h: number, sunFromRight: number): void {
  const k = cam.f / 1320;
  for (const layer of [0, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 6) ctx.lineTo(x, cam.hy - ridge(x / k + layer * 900, layer) * cam.f);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = css(layer ? [150, 174, 178] : [174, 194, 200]);
    ctx.fill();
    ctx.strokeStyle = layer ? 'rgba(70,96,104,0.5)' : 'rgba(90,116,128,0.4)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
  // the plain under the hills: haze
  const g = ctx.createLinearGradient(0, cam.hy, 0, cam.hy + 0.1 * cam.f);
  g.addColorStop(0, 'rgba(206,214,206,0)');
  g.addColorStop(1, css(HAZE));
  ctx.fillStyle = g;
  ctx.fillRect(0, cam.hy + 2, w, h);
  // the town: rows of roofs from far to near. No building in it is a real one (see the header).
  const ROOF: RGB = [206, 132, 96], WALL: RGB = [236, 218, 184], SHADE: RGB = [170, 160, 150];
  let row = 0;
  for (let d = 2600; d > 118; d *= 0.948, row++) {
    const far = Math.min(1, Math.log(d / 118) / Math.log(2600 / 118));
    const hz = 0.42 + 0.5 * far ** 0.7;
    const m = cam.f / d;
    let x = -40 - hash(row, 1) * 30 * m;
    let i = 0;
    while (x < w + 40) {
      const bw = (8 + 13 * hash(row, i, 2)) * m;
      const roofZ = 12 + 11 * hash(row, i, 3);
      const yRoof = cam.hy + (EYE[2] - roofZ) * m;
      const run = Math.max(1.6, (cam.f * (EYE[2] - roofZ) * (9 + 7 * hash(row, i, 4))) / (d * d));
      const wallH = Math.min(roofZ * m, 2 + 9 * (1 - far) + run * 0.5);
      if (hash(row, i, 5) > 0.07) {
        const tint = hash(row, i, 6);
        const roof = pale(mix(mix(ROOF, [186, 110, 84], tint), HAZE, hz), HAZE);
        const wall = pale(mix(mix(WALL, [224, 196, 150], hash(row, i, 7)), HAZE, hz), HAZE);
        const shade = pale(mix(SHADE, HAZE, hz), HAZE);
        // the wall turned to the eye, in the low sun
        ctx.fillStyle = css(wall);
        ctx.fillRect(x, yRoof, bw, wallH);
        // a side wall in shade where the block steps
        if (hash(row, i, 8) > 0.6) {
          const sw = bw * 0.22;
          ctx.fillStyle = css(shade);
          ctx.fillRect(sunFromRight > 0 ? x : x + bw - sw, yRoof, sw, wallH);
        }
        // the roof: two pitches, the one turned from the sun a tone deeper
        const lean = (hash(row, i, 9) - 0.5) * run * 0.8;
        ctx.beginPath();
        ctx.moveTo(x - 1, yRoof);
        ctx.lineTo(x + bw + 1, yRoof);
        ctx.lineTo(x + bw + lean, yRoof - run);
        ctx.lineTo(x + lean, yRoof - run);
        ctx.closePath();
        ctx.fillStyle = css(roof);
        ctx.fill();
        if (run > 3) {
          ctx.beginPath();
          ctx.moveTo(x + lean, yRoof - run);
          ctx.lineTo(x + bw + lean, yRoof - run);
          ctx.lineTo(x + bw + lean * 0.5, yRoof - run * 0.5);
          ctx.lineTo(x + lean * 0.5, yRoof - run * 0.5);
          ctx.closePath();
          ctx.fillStyle = css(roof, 0.93);
          ctx.fill();
        }
        if (wallH > 14) {
          // windows: a few small dark marks
          ctx.fillStyle = css(pale(mix([120, 110, 104], HAZE, hz), HAZE, 0.3));
          const n = Math.max(1, Math.floor(bw / (3.4 * m)));
          for (let j = 0; j < n; j++) ctx.fillRect(x + ((j + 0.35) * bw) / n, yRoof + wallH * 0.3, Math.max(1, 0.9 * m), Math.max(1.5, 1.6 * m));
        }
        if (far < 0.75) {
          ctx.strokeStyle = `rgba(96,72,60,${(0.42 * (1 - far)).toFixed(2)})`;
          ctx.lineWidth = 0.6;
          ctx.beginPath();
          ctx.moveTo(x - 1, yRoof);
          ctx.lineTo(x + bw + 1, yRoof);
          ctx.lineTo(x + bw + lean, yRoof - run);
          ctx.lineTo(x + lean, yRoof - run);
          ctx.closePath();
          ctx.stroke();
        }
      }
      x += bw + (hash(row, i, 10) > 0.86 ? 5 * m : 0);
      i++;
    }
  }
}

/** The lantern's band: only the hills, at the foot. */
export function drawHills(ctx: CanvasRenderingContext2D, cam: Cam, w: number, h: number): void {
  const k = cam.f / 1320;
  for (const layer of [0, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 6) ctx.lineTo(x, cam.hy - ridge((x - cam.cx) / k + 1200 + layer * 900, layer) * cam.f);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = css(layer ? [150, 174, 178] : [174, 194, 200]);
    ctx.fill();
    ctx.strokeStyle = layer ? 'rgba(70,96,104,0.5)' : 'rgba(90,116,128,0.4)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
}

// --- the cladding ------------------------------------------------------------------------------------------------------
// White marble from Carrara, green from Prato, red from Siena (the header has the source). Drawn pale: the green and
// the red are a good deal lighter than the stone, so that the room's dark inks keep 4.5:1 on every tone, in the sun
// and in the tower's shadow. The rhythm of piers, panels and inlaid bands is after frame -006, not measured.
const WHITE: RGB = [244, 239, 228];
const GREEN: RGB = [160, 182, 166];
const RED: RGB = [228, 192, 178];
/** The tower's shadow on the marble: what every tone is multiplied by. */
export const SHADOW_MUL: RGB = [0.72, 0.78, 0.9];
export const CLAD = { white: WHITE, green: GREEN, red: RED };

const PIER_EVERY = 6.2;
const PIER_W = 1.24;
const PIER_AT = 0.5;
const CORNICE = 1.5;

interface Tier { y0: number; y1: number; kind: 'tall' | 'square' | 'arch' | 'check' | 'diamond' | 'band'; n: number }
/** The tiers of the wall, from its top, in metres: a panelled tier, an inlaid band, a panelled tier, and on. */
function tiers(untilM: number): Tier[] {
  const out: Tier[] = [];
  let y = CORNICE;
  for (let n = 0; y < untilM; n++) {
    const r = hash(n, 17, 3);
    if (n % 2) {
      const kind = r < 0.4 ? 'check' : r < 0.75 ? 'diamond' : 'band';
      out.push({ y0: y, y1: y + 1.25, kind, n });
      y += 1.25;
    } else {
      const kind = r < 0.42 ? 'tall' : r < 0.7 ? 'arch' : 'square';
      const hgt = kind === 'tall' ? 6.4 + 1.8 * hash(n, 5) : kind === 'arch' ? 7.6 + 1 * hash(n, 5) : 4.1;
      out.push({ y0: y, y1: y + hgt, kind, n });
      y += hgt;
    }
  }
  return out;
}

export interface Hole { top: number; bottom: number }

/**
 * One tile of the wall. `x0`, `y0`: the tile's corner in the wall's own CSS px (x from the window's left, y from the
 * wall's top); `ppm`: px per metre. `holes`: the bands left open (wall px), each closed with a moulding.
 */
export function drawWall(ctx: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, ppm: number, holes: Hole[]): void {
  ctx.save();
  ctx.translate(-x0, -y0);
  const px = (m: number) => m * ppm;
  const fine = Math.max(0.6, ppm / 70);
  const INKL = 'rgba(74,72,60,0.42)';
  const SH = 'rgba(92,108,140,0.3)';
  const slab = (xa: number, ya: number, xb: number, yb: number, base: RGB, id: number, veins = true) => {
    const v = 0.975 + 0.04 * hash(id, 3, 1);
    const warm = hash(id, 4, 2) - 0.5;
    ctx.fillStyle = css([base[0] * v + warm * 3, base[1] * v, base[2] * v - warm * 5]);
    ctx.fillRect(xa, ya, xb - xa, yb - ya);
    if (veins && xb - xa > 26 && yb - ya > 26) {
      // a vein or two, faint, each slab its own
      ctx.beginPath();
      const n = 1 + Math.floor(hash(id, 6) * 2.4);
      for (let i = 0; i < n; i++) {
        const xs = xa + (xb - xa) * hash(id, i, 7), ys = ya + (yb - ya) * hash(id, i, 8);
        const dx = (hash(id, i, 9) - 0.3) * (xb - xa) * 0.7, dy = (hash(id, i, 10) - 0.5) * (yb - ya) * 0.7;
        ctx.moveTo(xs, ys);
        ctx.bezierCurveTo(xs + dx * 0.3, ys + dy * 0.1, xs + dx * 0.6, ys + dy * 0.8, Math.min(xb, Math.max(xa, xs + dx)), Math.min(yb, Math.max(ya, ys + dy)));
      }
      ctx.strokeStyle = 'rgba(120,124,128,0.16)';
      ctx.lineWidth = fine * 0.9;
      ctx.stroke();
    }
  };
  const box = (xa: number, ya: number, xb: number, yb: number) => {
    ctx.strokeStyle = INKL;
    ctx.lineWidth = fine;
    ctx.strokeRect(xa, ya, xb - xa, yb - ya);
  };
  /** A white panel in a green frame with a red line inside it. */
  const framed = (xa: number, ya: number, xb: number, yb: number, id: number) => {
    const fw = px(0.2);
    slab(xa, ya, xb, yb, GREEN, id, false);
    slab(xa + fw, ya + fw, xb - fw, yb - fw, WHITE, id + 1);
    box(xa, ya, xb, yb);
    box(xa + fw, ya + fw, xb - fw, yb - fw);
    const g = px(0.26);
    if (xb - xa > fw * 2 + g * 3) {
      ctx.strokeStyle = css(RED, 0.94);
      ctx.lineWidth = Math.max(1.5, px(0.045));
      ctx.strokeRect(xa + fw + g, ya + fw + g, xb - xa - 2 * (fw + g), yb - ya - 2 * (fw + g));
    }
  };

  const ts = tiers((y0 + h) / ppm + 1);
  const firstBay = Math.floor((x0 / ppm - PIER_AT) / PIER_EVERY) - 1;
  const lastBay = Math.ceil(((x0 + w) / ppm - PIER_AT) / PIER_EVERY);
  // the ground of the whole wall: white marble in coursed slabs
  ctx.fillStyle = css(WHITE);
  ctx.fillRect(x0, y0, w, h);

  for (const t of ts) {
    const ya = px(t.y0), yb = px(t.y1);
    if (yb < y0 - 4 || ya > y0 + h + 4) continue;
    for (let b = firstBay; b <= lastBay; b++) {
      const pierL = px(PIER_AT + b * PIER_EVERY), pierR = pierL + px(PIER_W);
      const xa = pierR, xb = px(PIER_AT + (b + 1) * PIER_EVERY);
      const id = t.n * 131 + b * 17;
      const m = px(0.34);
      if (t.kind === 'tall') {
        slab(xa, ya, xb, yb, WHITE, id);
        const mid = (xa + xb) / 2;
        framed(xa + m, ya + m, mid - m / 2, yb - m, id + 2);
        framed(mid + m / 2, ya + m, xb - m, yb - m, id + 5);
      } else if (t.kind === 'square') {
        slab(xa, ya, xb, yb, WHITE, id);
        const n = 3, cw = (xb - xa - m * (n + 1)) / n;
        for (let j = 0; j < n; j++) {
          const sx = xa + m + j * (cw + m), sy = ya + m, sh = yb - ya - 2 * m;
          framed(sx, sy, sx + cw, sy + sh, id + 2 + j * 3);
          // a red lozenge with a green heart
          const cx = sx + cw / 2, cy = sy + sh / 2, r = Math.min(cw, sh) * 0.24;
          ctx.beginPath();
          ctx.moveTo(cx, cy - r);
          ctx.lineTo(cx + r, cy);
          ctx.lineTo(cx, cy + r);
          ctx.lineTo(cx - r, cy);
          ctx.closePath();
          ctx.fillStyle = css(RED);
          ctx.fill();
          ctx.strokeStyle = INKL;
          ctx.lineWidth = fine;
          ctx.stroke();
          ctx.fillStyle = css(GREEN);
          ctx.fillRect(cx - r * 0.24, cy - r * 0.24, r * 0.48, r * 0.48);
        }
      } else if (t.kind === 'arch') {
        slab(xa, ya, xb, yb, WHITE, id);
        const mid = (xa + xb) / 2;
        for (const [la, lb, j] of [[xa + m, mid - m / 2, 0], [mid + m / 2, xb - m, 1]] as const) {
          const top = ya + m, foot = yb - m, sp = top + (lb - la) * 0.9;
          const lancet = (inset: number) => {
            ctx.beginPath();
            ctx.moveTo(la + inset, foot - inset);
            ctx.lineTo(la + inset, sp);
            ctx.quadraticCurveTo(la + inset, top + inset + (sp - top) * 0.25, (la + lb) / 2, top + inset);
            ctx.quadraticCurveTo(lb - inset, top + inset + (sp - top) * 0.25, lb - inset, sp);
            ctx.lineTo(lb - inset, foot - inset);
            ctx.closePath();
          };
          lancet(0);
          ctx.fillStyle = css(GREEN, 0.985 + 0.03 * hash(id, j, 2));
          ctx.fill();
          ctx.strokeStyle = INKL;
          ctx.lineWidth = fine;
          ctx.stroke();
          lancet(px(0.21));
          ctx.fillStyle = css(WHITE, 0.98 + 0.03 * hash(id, j, 3));
          ctx.fill();
          ctx.stroke();
          lancet(px(0.5));
          ctx.strokeStyle = css(RED, 0.94);
          ctx.lineWidth = Math.max(1.5, px(0.045));
          ctx.stroke();
          // a small round inlay under the point
          ctx.beginPath();
          ctx.arc((la + lb) / 2, sp + px(0.1), (lb - la) * 0.16, 0, 2 * Math.PI);
          ctx.fillStyle = css(RED);
          ctx.fill();
          ctx.strokeStyle = INKL;
          ctx.lineWidth = fine;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc((la + lb) / 2, sp + px(0.1), (lb - la) * 0.07, 0, 2 * Math.PI);
          ctx.fillStyle = css(GREEN);
          ctx.fill();
        }
      } else {
        // an inlaid band between two mouldings, running behind nothing: it crosses the piers too
        const bx = pierL, bw = xb - pierL;
        slab(bx, ya, bx + bw, yb, t.kind === 'band' ? RED : WHITE, id, false);
        const ia = ya + px(0.26), ib = yb - px(0.26);
        if (t.kind === 'check') {
          const sq = ib - ia, n = Math.round(bw / sq);
          for (let j = 0; j < n; j++) {
            const sx = bx + (j * bw) / n;
            ctx.fillStyle = css(j % 2 ? GREEN : RED, 0.97 + 0.05 * hash(id, j, 4));
            ctx.fillRect(sx + 1, ia, bw / n - 2, sq);
            ctx.fillStyle = css(WHITE);
            const r = sq * 0.2;
            ctx.beginPath();
            ctx.moveTo(sx + bw / n / 2, ia + sq / 2 - r);
            ctx.lineTo(sx + bw / n / 2 + r, ia + sq / 2);
            ctx.lineTo(sx + bw / n / 2, ia + sq / 2 + r);
            ctx.lineTo(sx + bw / n / 2 - r, ia + sq / 2);
            ctx.fill();
          }
        } else if (t.kind === 'diamond') {
          const sq = ib - ia, n = Math.round(bw / (sq * 1.5));
          ctx.fillStyle = css(GREEN);
          ctx.fillRect(bx, ia, bw, sq);
          for (let j = 0; j < n; j++) {
            const cx = bx + ((j + 0.5) * bw) / n, cy = (ia + ib) / 2;
            ctx.beginPath();
            ctx.moveTo(cx, ia + 1);
            ctx.lineTo(cx + bw / n / 2 - 2, cy);
            ctx.lineTo(cx, ib - 1);
            ctx.lineTo(cx - bw / n / 2 + 2, cy);
            ctx.closePath();
            ctx.fillStyle = css(WHITE, 0.98 + 0.03 * hash(id, j, 5));
            ctx.fill();
            ctx.beginPath();
            ctx.arc(cx, cy, sq * 0.13, 0, 2 * Math.PI);
            ctx.fillStyle = css(RED);
            ctx.fill();
          }
        } else {
          ctx.fillStyle = css(GREEN);
          ctx.fillRect(bx, ia + (ib - ia) * 0.36, bw, (ib - ia) * 0.28);
        }
        ctx.beginPath();
        for (const yy of [ya, ia, ib, yb]) {
          ctx.moveTo(bx, yy);
          ctx.lineTo(bx + bw, yy);
        }
        ctx.strokeStyle = INKL;
        ctx.lineWidth = fine;
        ctx.stroke();
        // the moulding's shadow on the tier below
        ctx.fillStyle = SH;
        ctx.fillRect(bx, yb, bw, px(0.07));
        continue;
      }
      box(xa, ya, xb, yb);
      // the pier beside this bay: proud of the wall, a tall green-framed panel on it, its shadow to its right
      slab(pierL, ya, pierR, yb, WHITE, id + 40);
      framed(pierL + px(0.22), ya + px(0.38), pierR - px(0.22), yb - px(0.38), id + 41);
      box(pierL, ya, pierR, yb);
      ctx.fillStyle = SH;
      ctx.fillRect(pierR, ya, px(0.11), yb - ya);
    }
  }
  // the cornice at the wall's top: a shelf on small brackets, its shadow under it
  if (y0 < px(CORNICE) + 12) {
    const c = px(CORNICE);
    ctx.fillStyle = css(WHITE, 0.97);
    ctx.fillRect(x0, 0, w, c);
    ctx.fillStyle = css(WHITE, 1.02);
    ctx.fillRect(x0, 0, w, c * 0.34);
    ctx.fillStyle = css(RED);
    ctx.fillRect(x0, c * 0.4, w, c * 0.12);
    const step = px(0.62);
    for (let x = Math.floor(x0 / step) * step; x < x0 + w; x += step) {
      ctx.fillStyle = css(WHITE);
      ctx.fillRect(x + step * 0.18, c * 0.56, step * 0.46, c * 0.4);
      ctx.fillStyle = SH;
      ctx.fillRect(x + step * 0.64, c * 0.56, step * 0.2, c * 0.44);
      ctx.strokeStyle = INKL;
      ctx.lineWidth = fine;
      ctx.strokeRect(x + step * 0.18, c * 0.56, step * 0.46, c * 0.4);
    }
    ctx.beginPath();
    for (const yy of [0.5, c * 0.34, c * 0.4, c * 0.52, c]) {
      ctx.moveTo(x0, yy);
      ctx.lineTo(x0 + w, yy);
    }
    ctx.strokeStyle = 'rgba(74,72,60,0.6)';
    ctx.lineWidth = fine * 1.2;
    ctx.stroke();
    ctx.fillStyle = SH;
    ctx.fillRect(x0, c, w, px(0.16));
  }
  // the open bands: the wall stops at a moulding above and takes up again at one below
  for (const hole of holes) {
    if (hole.bottom < y0 - 30 || hole.top > y0 + h + 30) continue;
    const mh = px(0.34);
    ctx.clearRect(x0, hole.top, w, hole.bottom - hole.top);
    for (const [ya, lip] of [[hole.top - mh, 1], [hole.bottom, 0]] as const) {
      ctx.fillStyle = css(WHITE, 1.01);
      ctx.fillRect(x0, ya, w, mh);
      ctx.fillStyle = css(RED);
      ctx.fillRect(x0, ya + mh * 0.38, w, mh * 0.24);
      ctx.beginPath();
      for (const yy of [ya, ya + mh * 0.38, ya + mh * 0.62, ya + mh]) {
        ctx.moveTo(x0, yy);
        ctx.lineTo(x0 + w, yy);
      }
      ctx.strokeStyle = 'rgba(74,72,60,0.6)';
      ctx.lineWidth = fine * 1.2;
      ctx.stroke();
      if (!lip) {
        ctx.fillStyle = SH;
        ctx.fillRect(x0, ya + mh, w, px(0.1));
      }
    }
  }
  ctx.restore();
}

