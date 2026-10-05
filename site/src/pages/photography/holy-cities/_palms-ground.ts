// What stands behind the palms (_palms.ts) and what lies behind Rome's photographs: the overcast sky and Bernini's
// colonnade in the title scene, and the square's paving, pale, as the ground of all of Rome's photographs.
//
// The sky: the record has cloud cover at 99 to 100 percent all morning (modelled: ERA5 through Open-Meteo,
// _palms-wind.json) and rome-first-20250413-009 ("The square, full") shows it white (237,247,255). Drawn as a bright
// field, a little deeper overhead, with slow cloud: two fields of soft grey drifting the way that hour's wind blew.
// Cloud is light and is soft; nothing else here is.
//
// The colonnade: Bernini's, as rome-first-20250413-009 shows the northern arm from across the square, drawn in fine
// line and flat pale tone, far away. What is drawn and where it is from:
//   the columns ("colossal Tuscan colonnades, four columns deep", Wikipedia, "St. Peter's Square",
//     https://en.wikipedia.org/wiki/St._Peter%27s_Square): plain shafts with a plain capital and base, a second row
//     glimpsed in the shade between them, shifting behind the first along the curve as in the frame;
//   the entablature (Doric supports under a more or less Ionic entablature, with no triglyphs: Italian Wikipedia,
//     "Piazza San Pietro", https://it.wikipedia.org/wiki/Piazza_San_Pietro): architrave, plain frieze, cornice;
//   the balustrade and the saints along it, one over each column ("ognuno in corrispondenza di una colonna", the same
//     page; "140 over lifesize saints crown the cornice; the coats of arms are of Alexander VII", the English page);
//   the arm's middle, where the frame shows paired columns standing forward and a coat of arms over them between two
//     saints.
// Proportions are measured off Jack's frame, as shares of a column's height: centres 0.22 apart, a shaft 0.12 wide,
// the entablature 0.18, the balustrade 0.15, a saint 0.19. The saints are small standing figures, each a little different; none is a portrait of a particular statue.
// The arm curves toward the viewer at both ends, so it stands a little taller there.
//
// The paving: the ground behind Rome's photographs, from Palm Sunday's first to the foot of Rome's street; it travels
// with the page like a wall the photographs hang on. St Peter's Square is paved with sampietrini (small dark setts; drawn 12 cm deep, my estimate from
// Jack's frame rome-first-20250413-002), crossed by radiating bands of travertine (sources in _palms.ts). Drawn from
// above at PX_PER_M, each sett its own size and tone from a hash of its course and place (nothing repeats), the
// travertine bands in slabs with their bedding lines.
// It is drawn PALE: the setts' dark grey is taken up to a light ground so the rail's dark ink reads on it (every
// colour here is at luminance 0.65 or more); the pattern is the square's, the tone is not. No shadow is cast on it:
// the sun was behind cloud. The cloud's uneven brightness lies on it, still (cloudCanvas, laid by _palms.ts).

export const PX_PER_M = 280;
const PITCH = 0.12 * PX_PER_M; // one sett and its joint
export const GROUND_HAZE = 'rgb(232,229,222)';
const JOINT = 'rgb(213,209,202)';
const SETTS = ['rgb(222,218,211)', 'rgb(226,222,215)', 'rgb(229,226,219)', 'rgb(232,229,223)', 'rgb(236,233,227)'];
const TRAVERTINE = 'rgb(244,241,234)';
const TRAVERTINE_LINE = 'rgb(222,217,207)';
/** The stand-in for the Western Wall's sunlit stone, above the passage on the lab page. */
export const STONE = 'rgb(203,190,167)';
/** The sky, top to foot of the window: a little deeper overhead, brightest over the colonnade, then the square's haze. */
export const SKY_CSS = `linear-gradient(rgb(216,226,238) 0%, rgb(233,239,245) 34%, rgb(244,245,243) 58%, rgb(240,238,232) 72%, ${GROUND_HAZE} 100%)`;
/** The colonnade's band, as shares of the window's height. */
export const COLONNADE_BAND: [number, number] = [0.43, 0.69];

export interface Rect { left: number; top: number; right: number; bottom: number }

function hash2(a: number, b: number): number {
  let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** A field of soft cloud, w by h, repeating in both directions: fractal value noise on wrapped lattices, as a data
 *  URL of the colour given at an alpha that follows the noise (0 below `floor`, `peak` at its densest). */
export function cloudField(w: number, h: number, seed: number, rgb: [number, number, number], floor: number, peak: number): string {
  return cloudCanvas(w, h, seed, rgb, floor, peak).toDataURL('image/png');
}

/** The same field as a canvas. */
export function cloudCanvas(w: number, h: number, seed: number, rgb: [number, number, number], floor: number, peak: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  const im = g.createImageData(w, h);
  const d = im.data;
  const oct = [[3, 2, 0.5], [6, 4, 0.27], [12, 8, 0.15], [24, 16, 0.08]];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let o = 0; o < oct.length; o++) {
        const nx = oct[o][0], ny = oct[o][1];
        const fx = (x / w) * nx, fy = (y / h) * ny;
        const ix = Math.floor(fx), iy = Math.floor(fy);
        const tx = fx - ix, ty = fy - iy;
        const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
        const a = hash2((ix % nx) + seed * 31 + o * 97, iy % ny), b = hash2(((ix + 1) % nx) + seed * 31 + o * 97, iy % ny);
        const e = hash2((ix % nx) + seed * 31 + o * 97, (iy + 1) % ny), f = hash2(((ix + 1) % nx) + seed * 31 + o * 97, (iy + 1) % ny);
        v += oct[o][2] * (a + (b - a) * sx + (e - a + (a - b + f - e) * sx) * sy);
      }
      const k = Math.min(1, Math.max(0, (v - floor) / (0.78 - floor)));
      const i = (y * w + x) * 4;
      d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = Math.round(255 * peak * k * k * (3 - 2 * k));
    }
  }
  g.putImageData(im, 0, 0);
  return c;
}

// the colonnade's tones: travertine under a white sky, far off (the frame's 167,160,153 in shade to 223,218,211 lit,
// lifted toward the sky by the distance)
const C_SHADE = 'rgb(198,194,188)';
const C_BACK = 'rgb(214,210,204)';
const C_SHAFT = 'rgb(236,233,227)';
const C_TURN = 'rgb(224,220,213)';
const C_ENT = 'rgb(232,228,221)';
const C_FRIEZE = 'rgb(226,222,215)';
const C_LINE = 'rgb(160,155,148)';
const C_LINE_SOFT = 'rgb(188,183,176)';
const C_FIGURE = 'rgb(228,225,219)';

/** The colonnade, drawn once into a canvas the size of its band (COLONNADE_BAND of a W by H window) at `px` canvas
 *  pixels to a CSS pixel. */
export function colonnade(W: number, H: number, px: number): HTMLCanvasElement {
  const y0 = COLONNADE_BAND[0] * H, bandH = (COLONNADE_BAND[1] - COLONNADE_BAND[0]) * H;
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(W * px));
  c.height = Math.max(2, Math.round(bandH * px));
  const g = c.getContext('2d')!;
  g.setTransform(c.width / W, 0, 0, c.height / bandH, 0, -y0 * (c.height / bandH));
  const hair = Math.max(0.5, 1 / px);
  // nearer at both ends: taller, and its foot a little lower
  const near = (x: number) => 1 + 0.2 * ((x / W - 0.5) * 2) ** 2;
  const colH = (x: number) => 0.135 * H * near(x);
  const base = (x: number) => (0.672 + 0.035 * (near(x) - 1)) * H;
  const capY = (x: number) => base(x) - colH(x);
  const entY = (x: number) => capY(x) - 0.18 * colH(x);
  const balY = (x: number) => entY(x) - 0.15 * colH(x);
  const ribbon = (ya: (x: number) => number, yb: (x: number) => number, fill: string) => {
    g.beginPath();
    for (let x = -20; x <= W + 20; x += 16) { if (x === -20) g.moveTo(x, ya(x)); else g.lineTo(x, ya(x)); }
    for (let x = W + 20; x >= -20; x -= 16) g.lineTo(x, yb(x));
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  };
  const rule = (ya: (x: number) => number, style: string, lw: number) => {
    g.beginPath();
    for (let x = -20; x <= W + 20; x += 16) { if (x === -20) g.moveTo(x, ya(x)); else g.lineTo(x, ya(x)); }
    g.strokeStyle = style;
    g.lineWidth = lw;
    g.stroke();
  };
  // the shade between the columns
  ribbon(capY, base, C_SHADE);
  // the bays, walked from left of the window; the arm's middle stands at 0.66 of the width
  const bays: number[] = [];
  for (let x = -40; x < W + 40; x += 0.22 * colH(x)) bays.push(x);
  const midAt = bays.reduce((best, x, i) => (Math.abs(x - 0.66 * W) < Math.abs(bays[best] - 0.66 * W) ? i : best), 0);
  const isMid = (i: number) => i >= midAt - 1 && i <= midAt + 2;
  // the second row, glimpsed in the gaps: it shifts behind the first along the curve
  g.beginPath();
  bays.forEach((x, i) => {
    const h = colH(x), sp = 0.22 * h;
    const shift = sp * (0.5 + 0.42 * Math.sin(i * 0.37 + 0.8));
    g.rect(x + shift - 0.045 * h, capY(x) + 0.02 * h, 0.09 * h, h * 0.98);
  });
  g.fillStyle = C_BACK;
  g.fill();
  // the first row: shaft, the side turning from the sky, capital and base, a fine line down each edge
  const shafts: [number, number, number, number][] = [];
  bays.forEach((x, i) => {
    const h = colH(x), w = 0.12 * h;
    if (isMid(i)) {
      // paired columns standing forward
      shafts.push([x - 0.6 * w, capY(x), w * 0.92, h], [x + 0.55 * w, capY(x), w * 0.92, h]);
    } else shafts.push([x - w / 2, capY(x), w, h]);
  });
  g.beginPath();
  for (const [x, y, w, h] of shafts) g.rect(x, y, w, h);
  g.fillStyle = C_SHAFT;
  g.fill();
  g.beginPath();
  for (const [x, y, w, h] of shafts) g.rect(x + w * 0.66, y, w * 0.34, h);
  g.fillStyle = C_TURN;
  g.fill();
  g.beginPath();
  for (const [x, y, w, h] of shafts) {
    g.moveTo(x, y); g.lineTo(x, y + h);
    g.moveTo(x + w, y); g.lineTo(x + w, y + h);
  }
  g.strokeStyle = C_LINE_SOFT;
  g.lineWidth = hair;
  g.stroke();
  g.beginPath();
  for (const [x, y, w, h] of shafts) {
    g.rect(x - w * 0.14, y, w * 1.28, h * 0.035); // the capital's abacus
    g.rect(x - w * 0.07, y + h * 0.035, w * 1.14, h * 0.022); // its echinus
    g.rect(x - w * 0.12, y + h * 0.965, w * 1.24, h * 0.035); // the base
  }
  g.fillStyle = C_ENT;
  g.fill();
  g.strokeStyle = C_LINE;
  g.lineWidth = hair;
  g.stroke();
  // the steps the columns stand on
  rule((x) => base(x) + 0.004 * H, C_LINE_SOFT, hair);
  rule((x) => base(x) + 0.011 * H, C_LINE_SOFT, hair);
  // the entablature: architrave, plain frieze, cornice
  ribbon(entY, capY, C_ENT);
  ribbon((x) => entY(x) + 0.06 * colH(x), (x) => entY(x) + 0.125 * colH(x), C_FRIEZE);
  rule(capY, C_LINE, hair);
  rule((x) => entY(x) + 0.125 * colH(x), C_LINE_SOFT, hair);
  rule((x) => entY(x) + 0.06 * colH(x), C_LINE_SOFT, hair);
  rule((x) => entY(x) + 0.025 * colH(x), C_LINE_SOFT, hair);
  rule(entY, C_LINE, hair * 1.4);
  // the balustrade: a rail, a plinth, balusters between the pedestals
  ribbon(balY, (x) => balY(x) + 0.03 * colH(x), C_ENT);
  ribbon((x) => entY(x) - 0.03 * colH(x), entY, C_ENT);
  rule(balY, C_LINE, hair);
  rule((x) => balY(x) + 0.03 * colH(x), C_LINE_SOFT, hair);
  rule((x) => entY(x) - 0.03 * colH(x), C_LINE_SOFT, hair);
  g.beginPath();
  for (let i = 0; i < bays.length - 1; i++) {
    const xa = bays[i], xb = bays[i + 1];
    const n = 6;
    for (let k = 1; k < n; k++) {
      const x = xa + ((xb - xa) * k) / n;
      if (Math.abs(x - xa) < 0.05 * colH(xa) || Math.abs(x - xb) < 0.05 * colH(xb)) continue;
      g.moveTo(x, balY(x) + 0.03 * colH(x)); g.lineTo(x, entY(x) - 0.03 * colH(x));
    }
  }
  g.strokeStyle = C_LINE_SOFT;
  g.lineWidth = hair * 1.6;
  g.stroke();
  // the pedestals and the saints, one over each column
  const figure = (x: number, h: number, seed: number) => {
    const yb = balY(x), ped = 0.045 * colH(x);
    const r = (k: number) => hash2(seed, k);
    const w = h * (0.3 + 0.08 * r(1)), sway = (r(2) - 0.5) * h * 0.1;
    const headR = h * 0.075, sh = yb - h * 0.8;
    // the robe: wide at the foot, narrowing to the shoulders, a fold's edge swung to one side
    g.moveTo(x - w * 0.5, yb);
    g.quadraticCurveTo(x - w * 0.52 + sway, yb - h * 0.45, x - w * 0.3 + sway, sh);
    g.lineTo(x + w * 0.3 + sway, sh);
    g.quadraticCurveTo(x + w * 0.56 + sway, yb - h * 0.4, x + w * 0.5, yb);
    g.closePath();
    g.moveTo(x + sway + headR, sh - headR * 1.25);
    g.arc(x + sway, sh - headR * 1.25, headR, 0, 6.2832);
    // an arm: raised, or out with a staff or a cross, or folded (no mark)
    const kind = r(3), side = r(4) < 0.5 ? -1 : 1;
    if (kind < 0.36) {
      const sx = x + sway + side * w * 0.62;
      staffs.push([sx, yb - h * 0.08, sx + side * h * 0.03, yb - h * (1.02 + 0.2 * r(5)), kind < 0.18 ? 1 : 0]);
      staffs.push([x + sway + side * w * 0.3, sh + h * 0.08, sx, yb - h * 0.55, 0]);
    } else if (kind < 0.62) {
      staffs.push([x + sway + side * w * 0.3, sh + h * 0.06, x + sway + side * w * 0.85, sh - h * (0.05 + 0.22 * r(5)), 0]);
    }
    return ped;
  };
  const staffs: [number, number, number, number, number][] = [];
  g.beginPath();
  bays.forEach((x, i) => {
    const h = colH(x);
    if (isMid(i) && i !== midAt - 1 && i !== midAt + 2) return; // the coat of arms stands here
    const big = isMid(i) ? 1.18 : 1;
    g.rect(x - 0.05 * h, balY(x) - 0.045 * h, 0.1 * h, 0.045 * h + 0.03 * h);
    const yb = balY(x) - 0.045 * h;
    g.save();
    g.translate(0, yb - balY(x));
    figure(x, 0.19 * h * big, i + 11);
    g.restore();
  });
  g.fillStyle = C_FIGURE;
  g.fill();
  g.strokeStyle = C_LINE;
  g.lineWidth = hair;
  g.stroke();
  g.beginPath();
  for (const [xa, ya, xb, yb, cross] of staffs) {
    const dy = -0.045 * colH(xa);
    g.moveTo(xa, ya + dy); g.lineTo(xb, yb + dy);
    if (cross) { const m = 0.14; g.moveTo(xb - 3, yb + dy + (ya - yb) * m); g.lineTo(xb + 3, yb + dy + (ya - yb) * m); }
  }
  g.strokeStyle = C_LINE;
  g.lineWidth = hair * 1.3;
  g.lineCap = 'round';
  g.stroke();
  // the arm's middle: the attic over the paired columns, and Alexander VII's arms on it: a shield under the tiara
  // and the crossed keys, drawn as its outline only
  {
    const xa = bays[midAt], xb = bays[midAt + 1], xm = (xa + xb) / 2, h = colH(xm);
    const yb = balY(xm);
    const aw = (xb - xa) * 1.5, ah = 0.1 * h;
    g.beginPath();
    g.rect(xm - aw / 2, yb - ah, aw, ah + 0.03 * h);
    g.fillStyle = C_ENT;
    g.fill();
    g.strokeStyle = C_LINE;
    g.lineWidth = hair;
    g.stroke();
    const sy = yb - ah, sw = 0.11 * h, sht = 0.2 * h;
    g.beginPath();
    // the shield
    g.moveTo(xm - sw / 2, sy - sht * 0.62);
    g.quadraticCurveTo(xm - sw * 0.62, sy - sht * 0.2, xm, sy);
    g.quadraticCurveTo(xm + sw * 0.62, sy - sht * 0.2, xm + sw / 2, sy - sht * 0.62);
    g.quadraticCurveTo(xm, sy - sht * 0.7, xm - sw / 2, sy - sht * 0.62);
    // the tiara over it
    g.moveTo(xm - sw * 0.22, sy - sht * 0.68);
    g.quadraticCurveTo(xm - sw * 0.26, sy - sht * 0.98, xm, sy - sht * 1.08);
    g.quadraticCurveTo(xm + sw * 0.26, sy - sht * 0.98, xm + sw * 0.22, sy - sht * 0.68);
    g.closePath();
    g.fillStyle = C_FIGURE;
    g.fill();
    g.stroke();
    g.beginPath();
    // the keys, crossed behind the shield
    g.moveTo(xm - sw * 0.75, sy - sht * 0.1); g.lineTo(xm + sw * 0.7, sy - sht * 0.92);
    g.moveTo(xm + sw * 0.75, sy - sht * 0.1); g.lineTo(xm - sw * 0.7, sy - sht * 0.92);
    g.moveTo(xm - sw * 0.2, sy - sht * 0.8); g.lineTo(xm + sw * 0.2, sy - sht * 0.8);
    g.moveTo(xm - sw * 0.22, sy - sht * 0.9); g.lineTo(xm + sw * 0.22, sy - sht * 0.9);
    g.stroke();
    // the paired columns' entablature breaks forward: a line each side
    g.beginPath();
    for (const x of [bays[midAt - 1] - 0.12 * h, bays[midAt + 2] + 0.12 * h]) { g.moveTo(x, entY(x)); g.lineTo(x, capY(x)); }
    g.strokeStyle = C_LINE_SOFT;
    g.stroke();
  }
  return c;
}

export interface Band { c: number; slope: number; width: number }

/** The paving for page rows y0 to y1 (CSS px below the paving's top), drawn at the context's origin: the caller has
 *  translated so that row y0 is the canvas's top. Over the first `fade` px the paving comes in from nothing. */
export function drawPaving(ctx: CanvasRenderingContext2D, W: number, y0: number, y1: number, fade: number, bands: Band[]): void {
  ctx.fillStyle = JOINT;
  ctx.fillRect(0, y0, W, y1 - y0);
  const r0 = Math.floor(y0 / PITCH), r1 = Math.floor(y1 / PITCH);
  // each course is walked from a fixed origin left of the window, so a sett's size and tone never depend on the window
  const round = typeof (ctx as { roundRect?: unknown }).roundRect === 'function';
  for (let tone = 0; tone < SETTS.length; tone++) {
    ctx.beginPath();
    for (let r = r0; r <= r1; r++) {
      const y = r * PITCH;
      let x = -PITCH * (1 + hash2(r, 7));
      for (let c = 0; x < W; c++) {
        const h = hash2(r, c);
        const wide = PITCH * (0.72 + 0.62 * hash2(c + 101, r));
        const x0 = x;
        x += wide;
        if (x < 0) continue;
        // tone: the sett's own, over slow patches of wear
        const patch = 0.5 + 0.5 * Math.sin(x0 / 310 + Math.sin(y / 270) * 1.7 + r * 0.05);
        if (Math.min(4, Math.floor((0.62 * h + 0.38 * patch) * 5)) !== tone) continue;
        const a = hash2(c, r + 911), b = hash2(r + 53, c + 17);
        const l = 0.8 + a * 1.8, t = 0.8 + b * 2, rr = 0.8 + (1 - a) * 1.6, bb = 0.8 + (1 - b) * 1.8;
        const ya = Math.max(y0, y + t), yb = Math.min(y1, y + PITCH - bb);
        if (yb - ya < 1) continue;
        if (round) ctx.roundRect(x0 + l, ya, wide - l - rr, yb - ya, 3 + 3 * h);
        else ctx.rect(x0 + l, ya, wide - l - rr, yb - ya);
      }
    }
    ctx.fillStyle = SETTS[tone];
    ctx.fill();
  }
  // the travertine bands, in slabs, with the stone's bedding lines along them
  for (let i = 0; i < bands.length; i++) {
    const B = bands[i];
    const xa = B.c + B.slope * y0, xb = B.c + B.slope * y1;
    if (Math.max(xa, xb) + B.width < 0 || Math.min(xa, xb) - B.width > W) continue;
    const hw = B.width / 2;
    ctx.fillStyle = TRAVERTINE;
    ctx.beginPath();
    ctx.moveTo(xa - hw, y0); ctx.lineTo(xa + hw, y0); ctx.lineTo(xb + hw, y1); ctx.lineTo(xb - hw, y1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = TRAVERTINE_LINE;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(xa - hw, y0); ctx.lineTo(xb - hw, y1);
    ctx.moveTo(xa + hw, y0); ctx.lineTo(xb + hw, y1);
    const slab = 1.5 * PX_PER_M;
    for (let s = Math.floor(y0 / slab); s <= Math.floor(y1 / slab) + 1; s++) {
      const y = s * slab + hash2(s, i + 3) * 60;
      if (y > y0 && y < y1) { const x = B.c + B.slope * y; ctx.moveTo(x - hw, y); ctx.lineTo(x + hw, y); }
    }
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.beginPath();
    const cell = 46;
    for (let q = Math.floor(y0 / cell); q <= Math.floor(y1 / cell); q++) {
      for (let j = 0; j < 3; j++) {
        const h = hash2(q * 3 + j, i + 31);
        const y = (q + hash2(q, j + 5 + i)) * cell;
        if (y <= y0 + 1 || y >= y1 - 1) continue;
        const x = B.c + B.slope * y + (h - 0.5) * (B.width - 30);
        const len = 6 + hash2(j + i, q) * 26;
        // the bedding runs along the band
        ctx.moveTo(x, y); ctx.lineTo(x + B.slope * len, Math.min(y1, y + len));
      }
    }
    ctx.stroke();
  }
  if (y0 < fade) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    const g = ctx.createLinearGradient(0, 0, 0, fade);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.25, 'rgba(0,0,0,0.9)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y0, W, Math.min(y1, fade) - y0);
    ctx.restore();
  }
}
