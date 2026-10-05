// The Duomo, Florence: what is round and under the dome. The February sky and its high cloud; the far hills in haze
// and a low suggestion of the town under them, as frame -005 has them from the same tower; the shadow a cloud throws;
// and the ground of Florence's photographs: the cathedral's cladding in its three marbles, flat-toned and pale
// (SHADOW_MUL, the bell tower's shadow on it, is no longer used on the page). Sources, what is estimated and the house
// rules: _duomo.ts's header.
import { type Cam } from './_duomo-model';

type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c: RGB, k = 1) => `rgb(${Math.min(255, c[0] * k) | 0},${Math.min(255, c[1] * k) | 0},${Math.min(255, c[2] * k) | 0})`;
const hash = (a: number, b: number, c = 0) => {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
const lin = (v: number) => (v <= 10.3 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
export const luminance = (c: RGB) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Value noise that comes round after `px` cells across (and `py` down, if given), and three octaves of it. */
function noiseP(x: number, y: number, px: number, py = 0, seed = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const wx = (n: number) => ((n % px) + px) % px, wy = (n: number) => (py ? ((n % py) + py) % py : n);
  const a = hash(wx(xi), wy(yi), seed), b = hash(wx(xi + 1), wy(yi), seed), c = hash(wx(xi), wy(yi + 1), seed), d = hash(wx(xi + 1), wy(yi + 1), seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbmP = (x: number, y: number, px: number, py = 0, seed = 0) =>
  0.5 * noiseP(x, y, px, py, seed) + 0.3 * noiseP(x * 2, y * 2, px * 2, py * 2, seed + 1.7) + 0.2 * noiseP(x * 4, y * 4, px * 4, py * 4, seed + 3.1);

// --- the sky ---------------------------------------------------------------------------------------------------------
// The colours of the sky in frames -005 and -007 (a clear February afternoon, paler toward the horizon), set lighter
// than the photographs' deep exposure so that dark ink can stand on it (see the header: estimated). Under the
// horizon: the haze the far town stands in, in frame -005's tones.
const SKY: [number, RGB][] = [
  [0.7, [88, 140, 184]],
  [0.42, [102, 152, 192]],
  [0.2, [134, 176, 204]],
  [0.08, [174, 202, 212]],
  [0.0, [206, 216, 210]],
  [-0.08, [212, 214, 204]],
  [-0.3, [206, 210, 204]],
  [-0.7, [198, 204, 202]],
];
const HAZE: RGB = [208, 216, 208];

/** The sky as a CSS gradient for a camera, for an element whose top stands at `top` in the picture (CSS px): each
 *  colour at the height its elevation has there. */
export function skyCss(cam: Cam, top = 0): string {
  return `linear-gradient(to bottom, ${SKY.map(([t, c]) => `${css(c)} ${(cam.hy - t * cam.f - top).toFixed(1)}px`).join(', ')})`;
}

/**
 * High cloud: a few patches of cirrus, each combed into fine curved filaments, thin enough for the blue to show
 * through. After the wisps along frame -004's horizon; how many there were overhead that afternoon is not recorded.
 * The picture comes round at its right edge, so that it can drift and return.
 */
export function cloudTexture(w: number, h: number, seed: number): HTMLCanvasElement {
  const t = cloudTextureInParts(w, h, seed);
  t.rows(h);
  return t.canvas();
}
/**
 * The same picture made a few rows at a time (it is about 200 ms of work in one piece, which was one long frame as
 * the passage came near): rows(n) makes up to n more rows and says whether any are left; canvas() finishes what is
 * left and gives the picture.
 */
export function cloudTextureInParts(w: number, h: number, seed: number): { rows(n: number): boolean; canvas(): HTMLCanvasElement } {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const PX = 5;
  let at = 0;
  const row = (y: number) => {
    const v = (y / h) * 2.6;
    // none at the very top (a clean edge would show), thinning into the haze at the foot
    const fade = smooth(0, 0.12, y / h) * (1 - smooth(0.72, 1, y / h));
    for (let x = 0; x < w; x++) {
      const u = (x / w) * PX;
      const wx = fbmP(u + 3.1, v + 1.3, PX, 0, seed + 5), wy = fbmP(u + 11.7, v + 7.9, PX, 0, seed + 9);
      const patch = smooth(0.5, 0.7, fbmP(u * 0.6 + wx * 0.9, v * 1.1 + wy * 0.8, PX * 0.6, 0, seed));
      let a = 0;
      if (patch > 0.002 && fade > 0.002) {
        const comb = fbmP(u * 1.2 + wx * 1.4, v * 13 + wy * 9 + u * 0.0, PX * 1.2, 0, seed + 2);
        const fine = noiseP(u * 6 + wx * 3, v * 46 + wy * 16, PX * 6, 0, seed + 4);
        a = patch * fade * (0.22 + 0.78 * smooth(0.36, 0.7, comb)) * (0.7 + 0.3 * fine) * 0.86;
      }
      const i = (y * w + x) * 4;
      d[i] = 246;
      d[i + 1] = 248;
      d[i + 2] = 246;
      d[i + 3] = Math.round(a * 255);
    }
  };
  const rows = (n: number) => {
    for (const end = Math.min(h, at + n); at < end; at++) row(at);
    return at < h;
  };
  return {
    rows,
    canvas() {
      rows(h);
      ctx.putImageData(img, 0, 0);
      return c;
    },
  };
}

/** The shadows of that cloud on the dome: a few broad soft shapes, a picture that comes round at every edge. */
export function shadowTexture(size: number, seed: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * 3, v = (y / size) * 3;
      const n = fbmP(u + 0.6 * noiseP(u * 2, v * 2, 6, 6, seed + 3), v, 3, 3, seed);
      const i = (y * size + x) * 4;
      d[i] = 30;
      d[i + 1] = 32;
      d[i + 2] = 60;
      d[i + 3] = Math.round(smooth(0.46, 0.74, n) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// --- the hills and the town ------------------------------------------------------------------------------------------

/** A ridge's skyline as an elevation (tangent) at a bearing across the picture. */
const ridge = (b: number, layer: number) =>
  [0.058, 0.044, 0.03, 0.017][layer] + [0.05, 0.04, 0.034, 0.02][layer] * (fbmP(b * [1.6, 2.6, 4.2, 7][layer] + layer * 7.7, layer * 3.1, 4096, 0, 21) - 0.45);

/**
 * The horizon from the tower, as frame -005 has it behind the couple in the cage: ranges of hills in haze, each
 * nearer one a tone deeper, the nearest with its woods and a scatter of pale houses; and under them the far town, a
 * close weave of small level strokes of roof, wall and tree that pales into the haze below. No hill or building in it
 * is a real one. Drawn between `x0` and `x1` of the picture, about the eye's level.
 */
export function drawHorizon(ctx: CanvasRenderingContext2D, cam: Cam, x0: number, x1: number): void {
  const f = cam.f;
  const bearing = (x: number) => (x - cam.cx) / f;
  const TONES: RGB[] = [[172, 194, 206], [156, 180, 194], [140, 166, 178], [128, 154, 160]];
  const yBase = cam.hy + 0.014 * f;
  for (let layer = 0; layer < 4; layer++) {
    ctx.beginPath();
    ctx.moveTo(x0, yBase + 4);
    for (let x = x0; x <= x1 + 3; x += 3) ctx.lineTo(x, cam.hy - ridge(bearing(x), layer) * f);
    ctx.lineTo(x1, yBase + 4);
    ctx.closePath();
    ctx.fillStyle = css(TONES[layer]);
    ctx.fill();
    ctx.strokeStyle = `rgba(70,98,112,${[0.26, 0.32, 0.38, 0.44][layer]})`;
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }
  // the nearest range: woods as darker flat shapes that keep under its skyline, pale houses among them
  const step = 0.0022 * f;
  for (let x = x0; x < x1; x += step) {
    const i = Math.round(x / step);
    const top = cam.hy - ridge(bearing(x), 3) * f;
    const room = yBase - top;
    if (room < 5) continue;
    for (let q = 0; q < 4; q++) {
      const h = hash(i, q, 31);
      if (h < 0.4) continue;
      const y = top + room * (0.1 + 0.85 * hash(i, q, 32));
      const w = step * (1.5 + 6 * hash(i, q, 33)), hh = Math.max(1.2, 0.0018 * f * (0.6 + hash(i, q, 34)));
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + w * 0.3, y - hh * 1.6, x + w * 0.62, y - hh * 0.5);
      ctx.quadraticCurveTo(x + w * 0.9, y - hh * 0.2, x + w, y + hh * 0.3);
      ctx.quadraticCurveTo(x + w * 0.5, y + hh, x, y);
      ctx.fillStyle = css(h > 0.78 ? [110, 138, 140] : [118, 146, 150]);
      ctx.fill();
    }
    for (let q = 0; q < 2; q++) {
      if (hash(i, 7 + q, 35) < 0.62) continue;
      const y = top + room * (0.25 + 0.7 * hash(i, 8 + q, 36));
      const w = Math.max(1.5, 0.0013 * f * (0.7 + hash(i, 10 + q, 38))), hh = Math.max(1, 0.0008 * f);
      ctx.fillStyle = css(hash(i, 9 + q, 37) > 0.45 ? [232, 226, 206] : [216, 190, 166]);
      ctx.fillRect(x, y, w, hh);
      ctx.fillStyle = css([188, 140, 116]);
      ctx.fillRect(x, y - hh * 0.5, w, hh * 0.5);
    }
  }
  // the far town on the plain: a narrow weave of small level strokes of roof and wall, fine as it is at that
  // distance, closest under the hills and paling into the haze as it comes nearer
  const ROOF: RGB = [204, 140, 110], WALL: RGB = [238, 228, 204], SHADE: RGB = [150, 164, 164];
  const depth = 0.05 * f;
  const rows = Math.max(8, Math.round(depth / 3.2));
  ctx.fillStyle = css(HAZE);
  ctx.fillRect(x0, yBase - 1, x1 - x0, depth + 0.07 * f);
  for (let r = 0; r < rows; r++) {
    const q = r / (rows - 1);
    const y = yBase + depth * q ** 1.25;
    const yn = yBase + depth * ((r + 1) / (rows - 1)) ** 1.25;
    const hh = Math.min(3.2, Math.max(1.1, (yn - y) * 0.8));
    const pale = 0.22 + 0.76 * smooth(0, 1, q);
    let x = x0 - hash(r, 1, 41) * 40;
    let i = 0;
    while (x < x1) {
      const len = Math.max(1.6, (0.0011 + 0.0034 * hash(r, i, 42) ** 2) * f * (0.7 + 0.7 * q));
      const kind = hash(r, i, 44);
      const c = kind < 0.42 ? ROOF : kind < 0.8 ? WALL : SHADE;
      // districts: closer-built here, open ground there
      const open = 0.5 * smooth(0.42, 0.7, fbmP(x / (0.03 * f), r * 0.22, 4096, 0, 51));
      ctx.fillStyle = css(mix(c, HAZE, Math.min(0.98, pale + open + 0.1 * hash(r, i, 46))));
      ctx.fillRect(x, y, len, kind < 0.42 ? hh * 0.6 : hh);
      x += len + (hash(r, i, 45) > 0.7 ? 0.0012 * f : 0.5);
      i++;
    }
  }
  // the haze the town goes into, to the strip's foot
  const g = ctx.createLinearGradient(0, yBase + depth * 0.5, 0, yBase + depth * 1.02);
  g.addColorStop(0, 'rgba(210,215,206,0)');
  g.addColorStop(1, 'rgb(210,215,206)');
  ctx.fillStyle = g;
  ctx.fillRect(x0, yBase + depth * 0.5, x1 - x0, depth * 0.6 + 0.08 * f);
  // and the strip's foot into the sky's own tone there
  const g2 = ctx.createLinearGradient(0, yBase + depth * 1.05, 0, cam.hy + 0.125 * f);
  g2.addColorStop(0, 'rgba(211,213,204,0)');
  g2.addColorStop(1, 'rgb(211,213,204)');
  ctx.fillStyle = g2;
  ctx.fillRect(x0, yBase + depth * 1.05, x1 - x0, 0.2 * f);
}

// --- the cladding ------------------------------------------------------------------------------------------------------
// White marble from Carrara, green from Prato, red from Siena (the header has the source). Drawn pale: the green and
// the red are a good deal lighter than the stone, so that the room's dark inks keep 4.5:1 on every tone, in the sun
// and in the tower's shadow. The rhythm of piers, panels and inlaid bands is after frame -006, not measured.
const WHITE: RGB = [244, 239, 228];
const GREEN: RGB = [160, 182, 166];
const RED: RGB = [228, 192, 178];
/** The tower's shadow on the marble: what every tone is multiplied by. */
// (lightened at the mount from 0.72, 0.78, 0.9: the rail's words stand on the shadowed green marble at 4.5:1 or better)
export const SHADOW_MUL: RGB = [0.8, 0.85, 0.94];
export const CLAD = { white: WHITE, green: GREEN, red: RED };
/** The wall's white, for what stands under a tile not yet drawn. */
export const MARBLE_BG = css(WHITE);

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

/** How far the inlay's colours go toward the wall's white under the rail, and over how many CSS px they come back to the right of it. */
const PALE = 0.74;
const PALE_FEATHER = 360;

/**
 * One tile of the wall. `x0`, `y0`: the tile's corner in the wall's own CSS px (x from the window's left, y from the
 * wall's top); `ppm`: px per metre. `holes`: the bands left open (wall px), each closed with a moulding.
 */
export function drawWall(ctx: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, ppm: number, holes: Hole[], plain = 0, calm = 0): void {
  // `calm`: how far the green and the red go toward the white, and the hairlines with them (0: as drawn on October 4)
  const GREEN = mix(CLAD.green, WHITE, calm), RED = mix(CLAD.red, WHITE, calm);
  ctx.save();
  ctx.translate(-x0, -y0);
  const px = (m: number) => m * ppm;
  const fine = Math.max(0.6, ppm / 70);
  const INKL = `rgba(74,72,60,${(0.42 * (1 - 0.55 * calm)).toFixed(3)})`;
  const SH = `rgba(92,108,140,${(0.3 * (1 - 0.5 * calm)).toFixed(3)})`;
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
  // `plain`: the rail's column, CSS px from the wall's left. Everything is drawn across it, hairlines too (they used
  // to stop at its edge, which stood as a line down the wall once the colours were paled); under the rail the whole
  // inlay is then paled toward the wall's white (below), which takes a hairline under a word from 3.15:1 to over 6:1.
  const pale = plain;
  plain = 0;
  const left = Math.max(x0, plain);
  const box = (xa: number, ya: number, xb: number, yb: number) => {
    if (xa < plain) return;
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
          if (cx - r >= plain) ctx.stroke();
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
          if (la >= plain) ctx.stroke();
          lancet(px(0.21));
          ctx.fillStyle = css(WHITE, 0.98 + 0.03 * hash(id, j, 3));
          ctx.fill();
          if (la >= plain) ctx.stroke();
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
          if (la >= plain) ctx.stroke();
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
        if (bx + bw > plain)
          for (const yy of [ya, ia, ib, yb]) {
            ctx.moveTo(Math.max(bx, plain), yy);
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
      if (x >= plain) ctx.strokeRect(x + step * 0.18, c * 0.56, step * 0.46, c * 0.4);
    }
    ctx.beginPath();
    if (x0 + w > left)
      for (const yy of [0.5, c * 0.34, c * 0.4, c * 0.52, c]) {
        ctx.moveTo(left, yy);
        ctx.lineTo(x0 + w, yy);
      }
    ctx.strokeStyle = `rgba(74,72,60,${(0.6 * (1 - 0.5 * calm)).toFixed(3)})`;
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
      if (x0 + w > left)
        for (const yy of [ya, ya + mh * 0.38, ya + mh * 0.62, ya + mh]) {
          ctx.moveTo(left, yy);
          ctx.lineTo(x0 + w, yy);
        }
      ctx.strokeStyle = `rgba(74,72,60,${(0.6 * (1 - 0.5 * calm)).toFixed(3)})`;
      ctx.lineWidth = fine * 1.2;
      ctx.stroke();
      if (!lip) {
        ctx.fillStyle = SH;
        ctx.fillRect(x0, ya + mh, w, px(0.1));
      }
    }
  }
  // Under the rail the inlay is paler: the green frames and the pink bands crossed the caption's small lines and made
  // them busy to read. The marbles go toward the wall's own white there, in the wall itself (it is the same stone,
  // less saturated; nothing is laid over the page), and come back to full colour over PALE_FEATHER to the right, so
  // there is no edge. Only what is painted is touched: the open bands stay open.
  if (pale > 0 && x0 < pale + PALE_FEATHER) {
    const g = ctx.createLinearGradient(pale, 0, pale + PALE_FEATHER, 0);
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      g.addColorStop(t, `rgba(${WHITE[0]},${WHITE[1]},${WHITE[2]},${(PALE * (1 - t * t * (3 - 2 * t))).toFixed(3)})`);
    }
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = g;
    ctx.fillRect(x0, y0, Math.min(w, pale + PALE_FEATHER - x0), h);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.restore();
}

