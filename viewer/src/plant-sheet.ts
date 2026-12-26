// The sheet that brush, flowers and cacti are cut from: drawings of real sprays, leaves and skins, one to a cell, foot at
// the bottom. Only what grows in this place is drawn. Smaller copies are made cell by cell, and each keeps as much leaf as
// the full one, so that a spray far off is a solid small thing and not a flicker.
import { mulberry } from './random';

export const SAGE = 0, SMALL = 1, BROAD = 2, HEATH = 3, FROND = 4, STALK = 5, SOLID = 6, LITTER = 7, BODY = 8, NET = 9, TWIG = 10, BLOT = 11, SAGE2 = 12, PANICLE = 13, HEATHER = 14, BELLS = 15,
  NEEDLE = 16, GORSE = 17, PEAS = 18, BRACKEN = 19, ROUND = 20, NARROW = 21, BROOM = 22, CREO = 23, SWORD = 24, PAD = 25, SPINES = 26, RIB = 27, FAN = 28, PALMATE = 29, PLUME = 30, WOOL = 31,
  BARK = 32, CORYMB = 33, CANE = 34, ARROW = 35, WHORL = 36, BIGLEAF = 37, PETALS = 38, LANCE = 39, TREFOIL = 40, BRACTS = 41, PINNA = 42, SPIKELET = 43, PEASTEM = 44, HEADS = 45, LAVENDER = 46, TUFT = 47, SPIKES = 48, JOINT = 49, DAISY = 50, LUPINE = 51, RACEME = 52, PADDLE = 53, PEA = 54, SALT = 55, MOPHEAD = 56, ROSE = 57, FLORETS = 58, OVATE = 59, SPIRE = 60, BRUSH = 61, PETAL = 62, TASSEL = 63, POSY = 64, POMPON = 65, DUFF = 66, PLUMELET = 67, WINGS = 68, CHIPS = 69, KNOT = 70, SHEAF = 71, FLAX = 72, FLAXFAN = 73, LEATHER = 74, LOBED = 75, VINE = 76, VINEWALL = 77, VINENET = 78, STRIP = 79, BERRY = 80;

const COLS = 8, CELL = 256;
/** rows a corner's v is counted in; the sheet has as many as it needs */
export const SHEET_ROWS = 10;
const WHOLE = [SOLID, BODY, VINEWALL, BARK, SWORD, RIB, FLAX];
/** feathers, whose leaflets run together into one leaf once they are finer than the screen: left as they are they would glitter with every step */
const FEATHERS = [FROND, PINNA, BRACKEN];
/** Sprays with a second picture right beside the first, of many small ones: what a spray wears once it has grown to stand for the others that went, so that no leaf is ever larger than it is. */
const CROWDS = [SAGE, SAGE2, SALT, HEATHER, GORSE, PINNA, BRACKEN, SMALL, HEATH, PALMATE, ROUND, BROAD, NARROW, CREO, NEEDLE, BIGLEAF, TUFT, VINE], CROWD = 100;
/** those of them that stand up side by side like fingers, and don't spread into a fan */
const UPRIGHT = [SAGE, SAGE2, NARROW, HEATHER, NEEDLE];
/** Single flowers. One that stayed to stand for many would be a flower as large as a plate. */
const SINGLE = [PETALS, WOOL, DAISY, BELLS, MOPHEAD, ROSE, FLORETS, PETAL, TASSEL, POSY, POMPON, PLUMELET, WINGS, PANICLE, LAVENDER, PLUME, KNOT];
let slots = new Map<number, number>();
/** ... and which cell lies in each of them */
let cellAt: number[] = [];
const lay = (cell: number, k: number): void => { slots.set(cell, k); cellAt[k] = cell; };
/** Begin another sheet: what is grown from here on has its cells there, and what stands already keeps its own. */
export const anew = (): void => { slots = new Map(); cellAt = []; };
/** Cells from here on are pictures out of the library (library/make/brush.py), and not drawn here. */
const LIBRARY = 1000;
const shelf: [ImageBitmap, number, boolean][] = [];
/** and the twigs among them have a picture of many too, whose cell is this much higher */
const THRONG = 5000, twigs: number[] = [];
/** pictures of ferns, which run together as the drawn feathers do */
const fronds: number[] = [];
/** How a library kind holds its twigs: every way, up like fingers, or as a fern's fronds. */
export type Held = 'any' | 'up' | 'fern';
/** Put a library file's pictures at hand, two twigs and maybe a truss side by side: the cells they are now. */
export function shelve(b: ImageBitmap, held: Held = 'any'): number[] {
  const cells = Array.from({ length: Math.round((b.width / b.height) * 2) }, (_, i) => LIBRARY + shelf.push([b, i, held === 'up']) - 1);
  (held === 'fern' ? fronds : twigs).push(...cells.slice(0, 2));
  return cells;
}
/** Where on the sheet a cell's (s, t) lies: s across from -1 to 1, t up from 0 to 1. */
export function onSheet(cell: number, s: number, t: number): [number, number] {
  let k = slots.get(cell);
  if (k === undefined) {
    if (CROWDS.includes(cell) || twigs.includes(cell)) {
      if (slots.size % COLS === COLS - 1) lay(-slots.size, slots.size); // the two stand in one row
      lay(cell + (cell >= LIBRARY ? THRONG : CROWD), slots.size + 1);
      lay(cell, (k = slots.size - 1));
    } else lay(cell, (k = slots.size));
  }
  return [((k % COLS) + 0.5 + s * 0.475) / COLS, (Math.floor(k / COLS) + 0.985 - t * 0.97) / SHEET_ROWS];
}

/** Is there no gap in the drawing at this place? Then it is drawn whole, however far off: a small copy of the sheet has the next drawing's gaps in it. */
export const unbroken = (u: number, v: number) => isOne(WHOLE, u, v);
function isOne(cells: number[], u: number, v: number): boolean {
  const c = cellAt[Math.floor(v * SHEET_ROWS) * COLS + Math.floor(u * COLS)];
  return c !== undefined && cells.includes(c);
}

/** Does a picture of many stand beside the one at this place? */
export const crowded = (u: number, v: number) => isOne(CROWDS, u, v) || isOne(twigs, u, v);
export const single = (u: number, v: number) => isOne(SINGLE, u, v);
/** how far across the sheet that is */
export const BESIDE = 1 / COLS;

type G = OffscreenCanvasRenderingContext2D;
/** as chance falls round a middle, -1 to 1 for the most part */
const gaussed = (r: () => number): number => (r() + r() + r() + r() - 2) * 0.9;
const grey = (v: number, warm = 0) => `rgb(${v * (1 + warm)},${v},${v * (1 - warm)})`;

/** What is to be drawn: which cell where, and the pictures at hand. */
export interface SheetAsk { slots: Map<number, number>; shelf: [ImageBitmap, number, boolean][]; fronds: number[] }
export const sheetAsk = (): SheetAsk => ({ slots, shelf, fronds });
/** how many rows of cells it has, and its size */
export const sheetSize = (cells = slots.size) => { const rows = Math.max(1, Math.ceil(cells / COLS)); return { rows, W: COLS * CELL, H: rows * CELL }; };

/** The sheet as pixels, each smaller copy after it: rgb = light and hue over the leaf's own colour (half is 1), a = leaf. And `lean`: how each leaf
 *  of a library picture lies on its card, right and up, and how it shines; what is drawn here lies flat. A worker does it (aside-jobs.ts). */
export function sprayPixels({ slots, shelf, fronds }: SheetAsk): { sheet: ReturnType<typeof copies>; lean: Uint8Array<ArrayBuffer> } {
  const { W, H } = sheetSize(slots.size), g = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true })!;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const [cell, k] of slots) {
    g.save();
    const inset = WHOLE.includes(cell) ? 0 : 2; // a cut-out keeps clear of its neighbours; a skin goes to its very edge
    g.beginPath(); g.rect((k % COLS) * CELL + inset, Math.floor(k / COLS) * CELL + inset, CELL - inset * 2, CELL - inset * 2); g.clip();
    g.translate((k % COLS) * CELL + CELL / 2, Math.floor(k / COLS) * CELL + CELL - 4);
    draw(g, cell, mulberry(21 + cell * 31), shelf);
    g.restore();
  }
  const sheet = copies(new Uint8Array(g.getImageData(0, 0, W, H).data.buffer), W, H, slots, [...FEATHERS, ...fronds]);
  const g2 = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true })!;
  g2.fillStyle = 'rgb(128,128,0)';
  g2.fillRect(0, 0, W, H);
  for (const [cell, k] of slots) if (cell >= LIBRARY && cell < THRONG) {
    const [b, i] = shelf[cell - LIBRARY], n = b.height / 2;
    g2.drawImage(b, i * n, n, n, n, (k % COLS) * CELL, Math.floor(k / COLS) * CELL, CELL, CELL);
  }
  return { sheet, lean: new Uint8Array(g2.getImageData(0, 0, W, H).data.buffer) };
}

/** One drawing by itself, going on into itself from side to side: for a wall that is longer than one of it. */
export function strip(cell: number): OffscreenCanvas {
  const c = new OffscreenCanvas(CELL, CELL), g = c.getContext('2d')!;
  g.lineCap = g.lineJoin = 'round';
  for (const x of [0, -CELL, CELL]) { g.save(); g.translate(CELL / 2 + x, CELL - 4); draw(g, cell, mulberry(21 + cell * 31), []); g.restore(); }
  return c;
}

/** Half as large each time, no cell bleeding into the next, and each with the share of leaf that the drawing has. */
function copies(base: Uint8Array<ArrayBuffer>, W: number, H: number, slots: Map<number, number>, light: number[]): { data: Uint8Array<ArrayBuffer>; width: number; height: number }[] {
  const cells = slots.size, out = [{ data: base, width: W, height: H }], CUT = 0.34 * 255, whole: number[] = [], feathers = light.map((c) => slots.get(c)), airy = new Set(light.filter((c) => c === BRACKEN || c >= LIBRARY).map((c) => slots.get(c)));
  for (let k = 0; k < cells; k++) { // the gaps take the leaves' mean colour, so that edges don't darken
    const x0 = (k % COLS) * CELL, y0 = Math.floor(k / COLS) * CELL, sum = [0, 0, 0, 0];
    let on = 0;
    for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) { const i = ((y0 + y) * W + x0 + x) * 4, a = base[i + 3]; if (a > CUT) on++; for (let c = 0; c < 3; c++) sum[c] += base[i + c] * a; sum[3] += a; }
    whole.push(on / CELL ** 2);
    const m = [0, 1, 2].map((c) => (sum[3] ? (sum[c] / sum[3]) * (feathers.includes(k) ? 0.76 : 0.92) : 128)); // between leaflets it stays dark, for when they have run together
    for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) { const i = ((y0 + y) * W + x0 + x) * 4, q = Math.min(1, base[i + 3] / 200); if (q < 1) for (let c = 0; c < 3; c++) base[i + c] = base[i + c] * q + m[c] * (1 - q); }
  }
  const outline = new Map(feathers.flatMap((k) => (k === undefined ? [] : [k])).map((k) => { // how far out each feather goes on either side, row by row
    const x0 = (k % COLS) * CELL, y0 = Math.floor(k / COLS) * CELL, side = [-1, 1].map((s) => { const row = Array.from({ length: CELL }, (_, y) => { for (let q = CELL / 2 - 1; q > 0; q--) if (base[((y0 + y) * W + x0 + CELL / 2 + s * q) * 4 + 3] > CUT) return q; return 0; }); return row.map((_, y) => { let m = 0, c = 0; for (let j = -9; j <= 9; j++) if (row[y + j] !== undefined) { m += row[y + j]; c++; } return (m / c) * 0.94; }); });
    return [k, side] as const;
  }));
  for (let n = CELL / 2, src = base, sw = W; n >= 1; n /= 2) {
    const w = COLS * n, h = (H / CELL) * n, d = new Uint8Array(w * h * 4), thick = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      let a = 0;
      for (let c = 0; c < 3; c++) d[o + c] = 0;
      const s = [0, 0, 0];
      for (const q of [0, 4, sw * 4, sw * 4 + 4]) { const i = (y * 2 * sw + x * 2) * 4 + q, v = src[i + 3] + 1; a += v; s[0] += src[i] * v; s[1] += src[i + 1] * v; s[2] += src[i + 2] * v; }
      for (let c = 0; c < 3; c++) d[o + c] = s[c] / a;
      d[o + 3] = a / 4 - 1;
      thick[y * w + x] = a / 4 - 1;
    }
    // what is all needles stays needles: fewer of them on each smaller copy, every one still a dot wide, where halving would have run them together into straps
    const wire = slots.get(SPIKES);
    if (wire !== undefined && n <= CELL / 4 && n >= 4) {
      const x0 = (wire % COLS) * n, y0 = Math.floor(wire / COLS) * n, many = Math.max(2, Math.round(n / 4)), lie = mulberry(n * 7 + 3), at = (x: number, y: number) => ((y0 + y) * w + x0 + x) * 4 + 3;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) d[at(x, y)] = 0;
      for (let q = 0; q < many; q++) {
        const u = (q + 0.2 + lie() * 0.6) / many - 0.5, foot = (0.5 + u * 0.55) * n, tall = n * (0.62 + lie() * 0.34) * (1 - u * u * 1.4), lean = (u * 0.42 + (lie() - 0.5) * 0.24) * n, lit = 0.72 + lie() * 0.62;
        for (let y = 0; y < tall; y++) {
          const x = Math.round(foot + (lean * y) / n - 0.5), i = at(x, n - 1 - y); // (one dot, never two half ones side by side: those are a blade)
          if (x < 0 || x >= n) continue;
          d[i] = 255;
          for (let c = 1; c < 4; c++) d[i - c] = Math.min(255, d[i - c] * lit);
        }
      }
    }
    // small enough and even a thin spray has to stay a mark on the screen
    if (n >= 4) for (let k = 0; k < cells; k++) {
      const edge = outline.get(k), shut = Math.min(1, Math.max(0, 1.6 - n / 53)) * (airy.has(k) ? 0.45 : 1); // three dots from leaflet to leaflet: half shut; one and a half: one leaf
      if (edge && shut) {
        const f = CELL / n;
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
          const at = (x + 0.5) * f - CELL / 2, far = edge[at < 0 ? 0 : 1][Math.floor((y + 0.5) * f)], i = ((Math.floor(k / COLS) * n + y) * w + (k % COLS) * n + x) * 4 + 3, fill = Math.min(1, Math.max(0, (far - Math.abs(at)) / f + 0.5)) * 255;
          d[i] = d[i] * (1 - shut) + fill * shut;
        }
        continue;
      }
      if (k === wire && n <= CELL / 4) continue;
      const x0 = (k % COLS) * n, y0 = Math.floor(k / COLS) * n, v: number[] = [];
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) v.push(thick[(y0 + y) * w + x0 + x]);
      v.sort((a, b) => b - a);
      const at = v[Math.min(v.length - 1, Math.round(whole[k] * v.length))], by = at > 1 ? Math.min(k === wire ? 1.5 : 6, Math.max(0.6, CUT / at)) : 6; // (needles would rather go than swell into blades)
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = ((y0 + y) * w + x0 + x) * 4 + 3; d[i] = Math.min(255, d[i] * by); }
    }
    out.push({ data: d, width: w, height: h });
    src = d;
    sw = w;
  }
  return out;
}

function draw(g: G, cell: number, r: () => number, shelf: SheetAsk['shelf']): void {
  if (cell >= LIBRARY && cell < THRONG) {
    const [b, i] = shelf[cell - LIBRARY], n = b.height / 2;
    g.drawImage(b, i * n, 0, n, n, -CELL / 2, 4 - CELL, CELL, CELL);
    return;
  }
  /** what is drawn next lies over what is there and shades it, without making the outline any larger */
  const over = (x: number, y: number, rad: number, dark: number) => {
    g.save();
    g.globalCompositeOperation = 'source-atop';
    const q = g.createRadialGradient(x, y, 0, x, y, rad);
    q.addColorStop(0, `rgba(0,0,0,${dark})`); q.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = q;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    g.restore();
  };
  if (cell === TUFT + CROWD) { // a whole tussock from a few steps off: hundreds of blades, each a hair, dark at the heart
    for (let k = 0; k < 330; k++) {
      const q = k / 330, a = (r() - 0.5) * (2.3 - q * 1.1), L = (150 + r() * 96) * (1 - Math.abs(a) * 0.12), x0 = (r() - 0.5) * 60 + a * 14, sag = Math.abs(a) * (34 + r() * 60), ex = x0 + Math.sin(a) * L * 0.62, ey = -Math.cos(a * 0.8) * L + sag;
      g.strokeStyle = grey((44 + r() * 70) * (0.62 + 0.75 * q), r() < 0.3 ? 0.14 : 0.03); g.lineWidth = 1.1 + r() * 0.7;
      g.beginPath(); g.moveTo(x0 * 0.6, 0); g.quadraticCurveTo(x0 + Math.sin(a) * L * 0.34, -L * 0.72, Math.max(-122, Math.min(122, ex)), Math.min(-4, ey)); g.stroke();
    }
    return;
  }
  if (cell >= THRONG && !fronds.includes(cell - THRONG)) {
    // A library twig is a broad fan, and fans side by side close to one smooth pad, a cabbage leaf. So each is pressed together to a finger, no two reach
    // as high, there is air between them, and the ones behind stand in the shade of those before: what is left when it all runs together far off is still ragged
    const up = shelf[cell - THRONG - LIBRARY]?.[2], n = 16, at = Array.from({ length: n }, (_, i) => {
      const u = ((i * 0.618 + 0.31) % 1) * 2 - 1, front = i / (n - 1), top = 250 * (1 - (up ? 0.30 : 0.42) * u * u) * (1 - 0.46 * front) * (0.70 + 0.34 * r()), tall = (up ? 104 : 78) + r() * 44, a = u * (up ? 0.44 : 0.85) + (r() - 0.5) * 0.30;
      return { x: u * 100 - Math.sin(a) * tall * 0.7, y: -Math.max(4, top - tall * Math.cos(a)), a, k: tall / CELL, slim: up ? 0.44 : 0.74, dark: 0.36 * r() * (0.5 + 0.5 * front) };
    }); // the hindmost first, and they are the tallest
    const one = new OffscreenCanvas(CELL, CELL), h = one.getContext('2d') as G;
    for (const q of at) {
      g.strokeStyle = grey(50, 0.12); g.lineWidth = 1.6; // the twig that holds it
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(q.x * 0.3, q.y * 0.7, q.x, q.y); g.stroke();
      over(q.x + Math.sin(q.a) * 110 * q.k, q.y - 120 * q.k, 120 * q.k, 0.42);
      h.setTransform(1, 0, 0, 1, 0, 0); h.globalCompositeOperation = 'source-over'; h.clearRect(0, 0, CELL, CELL); h.translate(CELL / 2, CELL - 4);
      draw(h, cell - THRONG, r, shelf);
      h.setTransform(1, 0, 0, 1, 0, 0); h.globalCompositeOperation = 'source-atop'; h.fillStyle = `rgba(0,0,0,${Math.min(0.6, q.dark)})`; h.fillRect(0, 0, CELL, CELL);
      g.save(); g.translate(q.x, q.y); g.rotate(q.a); g.scale(q.k * q.slim * (r() < 0.5 ? -1 : 1), q.k);
      g.drawImage(one, -CELL / 2, 4 - CELL);
      g.restore();
    }
    return;
  }
  if (cell >= CROWD) {
    // (unlike in size and out of line, or they close to one smooth fan)
    const upright = cell >= THRONG ? shelf[cell - THRONG - LIBRARY]?.[2] : UPRIGHT.includes(cell - CROWD);
    const at = upright ? Array.from({ length: 17 }, (_, i) => { const x = ((i * 0.618) % 1 - 0.5) * 176, t = r() ** 0.8; return [x, -8 - t * (150 - Math.abs(x) * 0.7), x / 260 + (r() - 0.5) * 0.34, 0.26 + r() * 0.16]; }).sort((p, q) => p[1] - q[1]) : [[-14, -136], [24, -122], [-56, -100], [58, -84], [-22, -100], [16, -88], [-74, -52], [72, -40], [-38, -62], [40, -54], [0, -62], [-46, -18], [38, -14], [-4, -24]].map(([x, y]) => [x + (r() - 0.5) * 22, y + (r() - 0.5) * 26, x / 95 + (r() - 0.5) * 0.4, 0.24 + r() * 0.19]).reverse(); // the tips last, for they stand in the light
    g.strokeStyle = grey(52, 0.12); g.lineWidth = 2; // the twigs that hold them
    for (const [x, y] of at) { g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(x * 0.25, y * 0.7, x, y); g.stroke(); }
    for (const [x, y, a, k] of at) {
      over(x + Math.sin(a) * 90 * k, y - 110 * k, 165 * k, upright ? 0.36 : 0.62); // each stands before the last, and shades it
      g.save(); g.translate(x, y); g.rotate(a); g.scale(k * (r() < 0.5 ? -1 : 1), k);
      draw(g, cell - (cell >= THRONG ? THRONG : CROWD), r, shelf);
      g.restore();
    }
    return;
  }
  const twig = (x: number, y: number, a: number, len: number, w: number, v = 62, warm = 0.14): [number, number] => {
    g.strokeStyle = grey(v, warm);
    g.lineWidth = w;
    g.beginPath(); g.moveTo(x, y);
    const ex = x + Math.sin(a) * len, ey = y - Math.cos(a) * len;
    g.quadraticCurveTo(x + Math.sin(a * 0.5) * len * 0.5, y - Math.cos(a * 0.5) * len * 0.5, ex, ey); g.stroke();
    return [ex, ey];
  };
  const shaded = (wid: number, v: number, warm: number, rib = 0.74) => {
    const q = g.createLinearGradient(-wid, 0, wid, 0);
    q.addColorStop(0, grey(v * 1.10, warm)); q.addColorStop(0.46, grey(v * 0.96, warm)); q.addColorStop(0.5, grey(v * rib, warm)); q.addColorStop(0.54, grey(v * 0.8, warm)); q.addColorStop(1, grey(v * 0.90, warm));
    return q;
  };
  const leaf = (x: number, y: number, a: number, len: number, wid: number, v: number, warm: number, blunt = 0.6, rib = 0.74) => {
    g.save();
    g.translate(x, y); g.rotate(a);
    g.fillStyle = shaded(wid, v, warm, rib);
    g.beginPath(); g.moveTo(0, 0);
    g.bezierCurveTo(-wid * 0.9, -len * 0.3, -wid, -len * blunt, 0, -len);
    g.bezierCurveTo(wid, -len * blunt, wid * 0.9, -len * 0.3, 0, 0); g.fill();
    g.restore();
  };
  /** A grapevine's leaf, its stalk's end at (x, y) and as long as `s`: five toothed lobes round the place where its veins part, open at the stalk. */
  const grape = (x: number, y: number, a: number, s: number, v: number, warm = 0.02) => {
    // five lobes, cut in to somewhat more than half between them, and a pointed tooth to every finger's breadth: the larger ones where a lobe's own veins end
    const lobes = [[0, 1], [1.06, 0.90], [2.10, 0.66]], reach = (w: number) => { // how far its edge is that way, from the tip round
      const q = Math.abs(w);
      let far = 0;
      for (const [at, l] of lobes) far = Math.max(far, l * Math.cos(Math.min(1.36, Math.abs(q - at) * 2.0)) ** 0.72);
      const u = q * 6.6 + 0.5, saw = 1 - Math.abs((u % 1) - 0.5) * 2, big = Math.floor(u) % 3 ? 0.085 : 0.13;
      return Math.max(0.16, far * (q > 2.74 ? 1 - (q - 2.74) * 2.1 : 1)) * (0.965 + big * (saw ** 0.9 - 0.45));
    };
    g.save(); g.translate(x, y); g.rotate(a); g.scale(s / 250, s / 250);
    const q = g.createLinearGradient(-118, 0, 118, 0);
    q.addColorStop(0, grey(v * 0.86, warm)); q.addColorStop(0.3, grey(v * 1.02, warm)); q.addColorStop(0.49, grey(v * 1.08, warm)); q.addColorStop(0.51, grey(v * 0.76, warm)); q.addColorStop(0.72, grey(v * 1.02, warm)); q.addColorStop(1, grey(v * 1.18, warm));
    g.fillStyle = q; g.beginPath();
    for (let i = 0; i <= 332; i++) { const w = (i / 332 - 0.5) * 6.283, l = 146 * reach(w), px = Math.sin(w) * l * 0.92, py = -100 - Math.cos(w) * l; if (i) g.lineTo(px, py); else g.moveTo(px, py); }
    g.fill();
    g.globalCompositeOperation = 'source-atop';
    for (const w of [0, 1.06, -1.06, 2.10, -2.10]) { // a vein to each lobe, the leaf sunk along it, and side veins off that
      const l = 140 * reach(w), ux = Math.sin(w) * 0.92, uy = -Math.cos(w);
      g.strokeStyle = 'rgba(0,0,0,0.10)'; g.lineWidth = 12; g.beginPath(); g.moveTo(0, -100); g.lineTo(ux * l * 0.85, -100 + uy * l * 0.85); g.stroke();
      const vein = (x0: number, y0: number, x1: number, y1: number, wide: number, bow: number): void => { // (thick where it leaves the stalk, and nothing at the tooth it feeds)
        const nx = y0 - y1, ny = x1 - x0, k = 1 / Math.hypot(nx, ny), mx = (x0 + x1) / 2 + nx * bow, my = (y0 + y1) / 2 + ny * bow;
        g.beginPath(); g.moveTo(x0 + nx * k * wide, y0 + ny * k * wide); g.quadraticCurveTo(mx + nx * k * wide * 0.6, my + ny * k * wide * 0.6, x1, y1); g.quadraticCurveTo(mx - nx * k * wide * 0.6, my - ny * k * wide * 0.6, x0 - nx * k * wide, y0 - ny * k * wide); g.fill();
      };
      g.fillStyle = 'rgba(255,255,205,0.40)'; vein(0, -100, ux * l * 0.99, -100 + uy * l * 0.99, 2.3, 0);
      g.fillStyle = 'rgba(255,255,205,0.27)';
      for (let k = 1; k < 7; k++) for (const e of [-1, 1]) { const t = (k * 0.135 + (e > 0 ? 0.05 : 0)) * l, b = w + e * (0.86 - k * 0.05), far = l * (0.40 - 0.045 * k); vein(ux * t, -100 + uy * t, ux * t + Math.sin(b) * 0.92 * far, -100 + uy * t - Math.cos(b) * far, 1.15, e * 0.10); }
    }
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = grey(v * 0.98, 0.16); g.lineWidth = 6; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -100); g.stroke();
    g.restore();
  };
  /** one slender shoot in leaf: small narrow leaves close along it, those of its tip upright and pale */
  const plume = (x: number, y: number, a: number, L: number, len: number, wid: number, lit: number, blunt = 0.72) => {
    const [ex, ey] = twig(x, y, a, L, 1.6, 104, 0.04), n = Math.round(L / 2.3);
    over(x + (ex - x) * 0.6 + 3, y + (ey - y) * 0.6 + 6, L * 0.45, 0.42);
    for (let i = 0; i < n; i++) {
      const t = 0.06 + 0.94 * (i / n), s = i & 1 ? 1 : -1, l = len * (1.12 - t * 0.4) * (0.7 + r() * 0.6);
      leaf(x + (ex - x) * t, y + (ey - y) * t, a + s * (0.95 - t * 0.6) * (0.5 + r() * 0.8), l, wid * (0.8 + r() * 0.45), lit * (72 + t * 62 + r() * 52), 0.01 + r() * 0.05, blunt, 1.12);
    }
  };
  /** many of them from one twig, the outer ones first */
  const plumes = (n: number, fan: number, len: number, wid: number, wood: number, blunt: number) => {
    twig(0, 0, 0.03, 150, 3, wood); twig(0, -20, -fan * 0.9, 80, 2.2, wood); twig(0, -28, fan * 0.9, 84, 2.2, wood);
    for (let k = 0; k < n * 2; k++) {
      const q = k / (n * 2 - 1), s = k & 1 ? 1 : -1, side = s * (1 - q) ** 0.8, y = -14 - 118 * q * (0.6 + r() * 0.4);
      plume(side * (14 + 44 * r()) * (0.4 + q), y, side * fan * (1.2 + r() * 0.5) + (r() - 0.5) * 0.16, 62 + r() * 44, len, wid, 0.70 + 0.34 * q + r() * 0.1, blunt || 0.72);
    }
  };
  const leafy = (n: number, len: number, wid: number, spread: number, lo: number, hi: number, blunt = 0.6) => {
    const arms = [[0, 0, 0, 200], [0, -45, -0.75, 135], [0, -60, 0.72, 135], [0, -115, -0.5, 100], [0, -120, 0.5, 100]];
    for (const [x, y, a, L] of arms) twig(x, y, a, L, 3.6);
    for (let k = 0; k < n; k++) {
      const [x, y, a, L] = arms[k % arms.length], t = 0.12 + ((k * 0.618) % 1) * 0.9, s = k & 1 ? 1 : -1, px = x + Math.sin(a) * L * t, py = y - Math.cos(a) * L * t, b = a + s * (spread + (r() - 0.5) * 0.7), l = len * (0.7 + r() * 0.5);
      over(px + Math.sin(b) * l * 0.5 + 2, py - Math.cos(b) * l * 0.5 + 5, l * 0.5, 0.4);
      leaf(px, py, b, l, wid * (0.75 + r() * 0.5), lo + (hi - lo) * (0.25 + 0.75 * (k / n)) * (0.65 + r() * 0.45), (r() - 0.4) * 0.12, blunt, 1.15);
    }
  };
  const flower = (x: number, y: number, rad: number, n: number, v: number, eye: number, wide = 0.5) => {
    for (let i = 0; i < n; i++) leaf(x, y, (i / n) * 6.283 + r() * 0.3, rad * (0.85 + r() * 0.25), rad * wide, v * (0.8 + r() * 0.35), 0, 0.8, 0.9);
    g.fillStyle = grey(eye); g.beginPath(); g.arc(x, y, rad * 0.24, 0, 7); g.fill();
  };
  switch (cell) {
    case SAGE: // a branchlet of the year: slender shoots side by side, each a plume of leaves no longer than a fingernail is wide
      plumes(9, 0.42, 15, 2.0, 84, 0);
      break;
    case SAGE2: { // an older twig: forked grey wood with daylight in it, and plumes at its ends
      const fork = (x: number, y: number, a: number, len: number, w: number, n: number) => {
        const [ex, ey] = twig(x, y, a, len, w, 96, 0.10);
        if (n) for (const s of [-1, 1]) fork(ex, ey, a + s * (0.24 + r() * 0.32), len * (0.62 + r() * 0.24), w * 0.7, n - 1);
        else ends.push([ex, ey, a]);
        if (n === 1) ends.push([x + (ex - x) * 0.6, y + (ey - y) * 0.6, a + (r() - 0.5)]);
      }, ends: [number, number, number][] = [];
      fork(0, 0, 0.05, 62, 4.6, 3);
      ends.sort((p, q) => p[1] - q[1]).reverse().forEach(([x, y, a]) => plume(x, y, a * 0.7, 62 + r() * 30, 14, 1.9, 0.72 + r() * 0.42));
      break;
    }
    case SALT: // saltbush: narrow mealy leaves standing off pale shoots, a few to a finger's breadth, with daylight between them
      twig(0, 0, 0.02, 168, 3.4, 150, 0.05);
      for (const [y0, a, L] of [[-26, -0.86, 128], [-38, 0.82, 132], [-70, -0.62, 128], [-84, 0.60, 126], [-120, -0.36, 112], [-126, 0.38, 108], [-150, 0.02, 92]]) {
        const [ex, ey] = twig(y0 * -0.02, y0, a + (r() - 0.5) * 0.14, L, 2.0, 156, 0.05), n = Math.round(L / 5.6), lit = 0.80 + r() * 0.34;
        for (let i = 0; i < n; i++) {
          const t = 0.10 + 0.90 * (i / (n - 1)), s = i & 1 ? 1 : -1, x = ex * t, y = y0 + (ey - y0) * t;
          leaf(x, y, a + s * (0.86 - t * 0.45) * (0.6 + r() * 0.65), (25 - t * 8) * (0.75 + r() * 0.5), 2.3 + r() * 1.0, lit * (66 + t * 50 + r() * 62), 0.01 + r() * 0.05, 0.62, 1.12);
        }
      }
      break;
    case WINGS: // and in fruit: a wand crowded with papery discs, four-winged, each with its dark seed
      for (const [x0, a, L] of [[0, 0.02, 242], [-2, -0.24, 196], [3, 0.27, 178]]) {
        const [ex, ey] = twig(0, 0, a, L, 2.4, 118, 0.10);
        for (let k = 0, n = Math.round(L / 2.6); k < n; k++) {
          const t = 0.34 + 0.66 * (k / n), s = r() * 2 - 1, w = 17 * Math.min(1, (1.06 - t) * 3.4), x = x0 + (ex - x0) * t + s * w, y = ey * t + r() * 5, q = 5.4 + r() * 3.2, v = 78 + r() * 92;
          if (r() < 0.25) over(x, y + 4, 11, 0.4);
          g.fillStyle = grey(v, 0.03); g.beginPath();
          for (let c = 0; c < 9; c++) { const b = (c / 9) * 6.283, d = q * (0.78 + r() * 0.36); g[c ? 'lineTo' : 'moveTo'](x + Math.cos(b) * d, Math.max(-250, y + Math.sin(b) * d * 0.8)); }
          g.fill();
          g.strokeStyle = grey(v * 0.62, 0.08); g.lineWidth = 1.1; g.beginPath(); g.moveTo(x - q * 0.5, y); g.lineTo(x + q * 0.5, y + r() * 2); g.stroke();
        }
      }
      break;
    case PANICLE: // sagebrush in flower and after: a thin wand of tiny drooping heads
      // (each no wider than a finger: side twigs that stood off it by a third of its height made it a pale leaf as large as a hand)
      for (const [x0, a, L] of [[-5, -0.20, 168], [6, 0.21, 176], [-2, -0.075, 214], [3, 0.07, 240]]) {
        twig(x0, 0, a, L, 2.2, 84, 0.10);
        for (let t = 0.34; t < 1; t += 0.034) {
          const s = r() < 0.5 ? -1 : 1, x = x0 + Math.sin(a * (0.5 + t * 0.5)) * L * t, y = -Math.cos(a) * L * t, l = (1.02 - t) * 17 + 5, b = a + s * (0.26 + r() * 0.24), [ex, ey] = twig(x, y, b, l, 1.2, 92, 0.08);
          for (let q = 0.1; q < 1.1; q += 4.2 / l) { g.fillStyle = grey(72 + r() * 104, 0.05); g.beginPath(); g.ellipse(x + (ex - x) * q + (r() - 0.5) * 4, y + (ey - y) * q + (r() - 0.5) * 3 + 1, 1.6, 2.3, 0, 0, 7); g.fill(); }
        }
      }
      break;
    case SMALL: leafy(105, 34, 6.6, 0.9, 40, 185); break;
    case BROAD: leafy(62, 46, 11, 1.0, 44, 180); break;
    case ROUND: { // small leathery round leaves in rows up stiff twigs
      const arms = [[0, 0, 0, 205], [0, -30, -0.8, 130], [0, -44, 0.8, 128], [0, -96, -0.6, 104], [0, -108, 0.6, 100]];
      for (const [x, y, a, L] of arms) twig(x, y, a, L, 3.2, 58, 0.2);
      for (let k = 0; k < 118; k++) {
        const [x, y, a, L] = arms[k % 5], t = 0.10 + ((k * 0.618) % 1) * 0.92, s = k & 1 ? 1 : -1, b = a + s * (0.95 + (r() - 0.5) * 0.7) * (1.1 - t * 0.6), px = x + Math.sin(a) * L * t, py = y - Math.cos(a) * L * t;
        over(px + Math.sin(b) * 12, py - Math.cos(b) * 12 + 4, 14, 0.5);
        leaf(px, py, b, 19 + r() * 8, 9 + r() * 2.5, (50 + 110 * (k / 118)) * (0.7 + r() * 0.5) + (r() < 0.10 ? 60 : 0), (r() - 0.4) * 0.14, 0.95, 1.2);
      }
      break;
    }
    case NARROW: // upright stems set all round with needle-thin leaves: rosemary, rabbitbrush, lavender below its flowers
      for (let q = 0; q < 9; q++) {
        const a = (q / 8 - 0.5) * 0.72 + (r() - 0.5) * 0.06, L = 176 + r() * 58, x0 = (q - 4) * 3.4, lit = 0.72 + (((q * 5) % 9) / 9) * 0.5, [ex, ey] = twig(x0, 0, a, L, 2.4, 92 * lit, 0.04);
        for (let t = 0.10; t < 1.02; t += 0.030) for (const s of [-1, 1]) leaf(x0 + (ex - x0) * t, ey * t, a + s * (0.62 - t * 0.28 + (r() - 0.5) * 0.4), 24 + r() * 16 - t * 6, 1.9 + r() * 0.5, lit * (72 + r() * 62 + t * 34), 0, 0.7, 1);
      }
      break;
    case HEATH:
      for (let q = 0; q < 11; q++) {
        const a = (q / 10 - 0.5) * 1.15, L = 150 + r() * 80, [ex, ey] = twig((r() - 0.5) * 14, 0, a, L, 2);
        for (let t = 0.12; t < 1; t += 0.02) for (const s of [-1, 1]) leaf(ex * t, ey * t, a + s * (0.55 + r() * 0.4), 12 + r() * 6, 2.3, 74 + r() * 80 + t * 18, 0, 0.8);
      }
      break;
    case HEATHER: case BELLS: { // wiry brown sprigs that fork as they go up, bare below, their scale leaves lying close as on a cypress; in flower the upper half of each is hung with small bells on one side and the other
      const sprig = (x0: number, y0: number, a: number, L: number, w: number, lit: number, bare: number, deep: number) => {
        const [ex, ey] = twig(x0, y0, a, L, w, 58 * lit, 0.42), mx = x0 + Math.sin(a * 0.5) * L * 0.5, my = y0 - Math.cos(a * 0.5) * L * 0.5, at = (t: number): [number, number] => [(1 - t) ** 2 * x0 + 2 * t * (1 - t) * mx + t * t * ex, (1 - t) ** 2 * y0 + 2 * t * (1 - t) * my + t * t * ey], bells = cell === BELLS ? Math.max(bare, 0.45) : 2;
        for (let t = bare; t < 1; t += 3.1 / L) { const [x, y] = at(t); if (t < bells) for (const s of [-1, 1]) leaf(x, y, a + s * (0.32 + r() * 0.3), 4 + r() * 2.6, 1.25, lit * (62 + r() * 62 + t * 44), 0.16, 0.75, 1); }
        for (let t = bells; t < 1; t += 5.2 / L) { const [x, y] = at(t), s = r() < 0.5 ? -1 : 1, q = 3.4 * (1.25 - t * 0.55); g.fillStyle = grey(lit * (92 + r() * 90), 0); g.beginPath(); g.ellipse(x + s * (2.4 + r() * 4.6), y + r() * 3, q * 0.85, q * 1.2, s * 0.5, 0, 7); g.fill(); }
        if (deep) for (let k = 0; k < deep; k++) { const t = 0.30 + (k / deep) * 0.55 + r() * 0.06, [x, y] = at(t), s = k & 1 ? 1 : -1; sprig(x, y, a + s * (0.30 + r() * 0.28), Math.min(L * (0.30 + r() * 0.30), (y + 250) / 1.02), 1.2, lit * (0.8 + r() * 0.4), 0.12, 0); }
      };
      if (cell === BELLS) { // a few straight wands side by side, and up the outer half of each its bells, pair over pair, all but touching
        for (let q = 0; q < 8; q++) {
          const k = (q * 3) % 8, x0 = (k - 3.5) * 5, a = (k / 7 - 0.5) * 0.72 + (r() - 0.5) * 0.10, L = 168 + r() * 74, lit = 0.62 + ((q * 0.618) % 1) * 0.55, [ex, ey] = twig(x0, 0, a, L, 1.8, 60 * lit, 0.42), from = 0.42 + r() * 0.12;
          for (let t = 0.14; t < from + 0.1; t += 3.4 / L) for (const s of [-1, 1]) leaf(x0 + (ex - x0) * t, ey * t, a + s * (0.42 + r() * 0.3), 6 + r() * 3, 1.3, lit * (56 + r() * 56), 0.10, 0.75, 1);
          for (let t = from; t < 0.965; t += 5.4 / L) for (const s of [-1, 1, 0]) {
            const f = Math.min(1, (1 - t) * 4 + 0.45), x = x0 + (ex - x0) * t + s * 5.0 * f + (r() - 0.5) * 2, y = ey * t + r() * 3 + 2, v = lit * (s ? 82 + r() * 72 : 118 + r() * 70);
            g.save(); g.translate(x, y); g.rotate(a + s * 1.0);
            g.fillStyle = grey(v, 0); g.beginPath(); g.moveTo(-1.5 * f, 0); g.lineTo(1.5 * f, 0); g.lineTo(3.1 * f, -6.0 * f); g.lineTo(1.0 * f, -4.7 * f); g.lineTo(0, -6.6 * f); g.lineTo(-1.0 * f, -4.7 * f); g.lineTo(-3.1 * f, -6.0 * f); g.fill();
            g.restore();
          }
          for (let t = 0.955; t < 1; t += 0.012) for (const s of [-1, 1]) leaf(x0 + (ex - x0) * t, ey * t, a + s * 0.3, 5, 1.4, lit * 88, 0.05, 0.75, 1); // its tip goes on growing, green
        }
        break;
      }
      for (let q = 0; q < 11; q++) { const k = (q * 4) % 11; sprig((k - 5) * 3.6, 0, (k / 10 - 0.5) * 0.90 + (r() - 0.5) * 0.16, 156 + r() * 86, 1.8, 0.60 + ((q * 0.618) % 1) * 0.6, 0.30 + r() * 0.16, 4); }
      break;
    }
    case FROND: // foot at the bottom, tip at the top: leaflets either side with air between them, each cut to its rib
      twig(0, 0, 0, 246, 4, 80);
      for (let t = 0.09; t < 0.99; t += 0.05) for (const s of [-1, 1]) {
        const L = 116 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.78)) ** 0.8, y = -t * 246, v = 96 + r() * 50, a = s * 1.22;
        leaf(0, y, a, L, Math.min(4.6, L * 0.10), v, -0.02, 0.35);
        for (let q = 0.1; q < 0.95; q += 0.1) for (const w of [-1, 1]) leaf(Math.sin(a) * L * q, y - Math.cos(a) * L * q, a + w * 0.9, 7.5 * (1.1 - q * 0.8) + 2, 3.6, v * (0.85 + r() * 0.3), -0.02, 0.6);
      }
      break;
    case PINNA: { // one side branch of a bracken frond: feathers in pairs along it, longest at its foot, each cut again into blunt lobes
      twig(0, 0, 0, 244, 3.4, 112, 0.05);
      for (let k = 16; k >= 0; k--) for (const s of [-1, 1]) {
        const t = 0.045 + k * 0.057, L = 108 * (1 - t) ** 0.85 + 8, y = -t * 246, a = s * (1.22 - t * 0.42) + (r() - 0.5) * 0.08, v = 88 + r() * 44 + (s > 0 ? -14 : 14), n = Math.max(3, Math.round(L / 5.6));
        leaf(0, y, a, L, Math.max(1.8, L * 0.030), v * 0.9, -0.02, 0.4, 1.2);
        for (let q = 0; q < n; q++) for (const w of [-1, 1]) { const f = (q + 0.45) / n, long = (8.8 * (1 - f) ** 0.7 + 1.6) * (0.5 + 0.5 * L / 116); leaf(Math.sin(a) * L * f, y - Math.cos(a) * L * f, a + w * 0.98, long, 2.5, v * (0.82 + r() * 0.36), -0.02, 0.9, 1.1); }
      }
      break;
    }
    case BRACKEN: // the whole frond, for afar: a broad triangle of three feathers and more above them
      twig(0, 0, 0, 244, 3.6, 108, 0.05);
      for (let k = 9; k >= 0; k--) for (const s of [-1, 1]) {
        const t = 0.14 + k * 0.084, L = 120 * (1 - t) ** 0.85 + 6, y = -t * 246, a = s * (1.16 - t * 0.3), v = 88 + r() * 50 + (s > 0 ? -12 : 12);
        for (let q = 0.02; q < 1; q += 5.4 / L) for (const w of [-1, 1]) leaf(Math.sin(a) * L * q, y - Math.cos(a) * L * q, a + w * 1.12, (15 * (1 - q) ** 0.8 + 3) * (0.45 + 0.55 * L / 126), 2.7, v * (0.82 + r() * 0.34), -0.02, 0.6, 1);
        twig(0, y, a, L, 1.5, 104, 0.05);
      }
      break;
    case STALK: // a seeding or flowering stem
      for (const a of [-0.12, 0.02, 0.15]) {
        twig(0, 0, a, 235, 3, 120);
        for (let t = 0.35; t < 1; t += 0.03) leaf(Math.sin(a) * 235 * t, -Math.cos(a) * 235 * t, a + (r() - 0.5) * 1.8, 15, 3.4, 90 + r() * 80, 0.05, 0.6);
      }
      break;
    case NEEDLE: { // a pine's shoot: long needles all round, combed forward, a pale bud at the end
      const arms: [number, number, number, number][] = [[0, 0, 0, 214], [0, -34, -0.62, 128], [0, -52, 0.62, 122], [0, -112, -0.42, 92], [0, -120, 0.45, 88]];
      for (const [x, y, a, L] of arms) {
        twig(x, y, a, L, 5, 74, 0.3);
        for (let t = 0.10; t < 1.0; t += 0.020) for (const s of [-1, 1]) {
          const b = a + s * (0.82 - t * 0.36 + (r() - 0.5) * 0.3), l = 28 + r() * 12;
          g.strokeStyle = grey(54 + r() * 74 + t * 40, (r() - 0.6) * 0.1); g.lineWidth = 1.9;
          g.beginPath(); g.moveTo(x + Math.sin(a) * L * t, y - Math.cos(a) * L * t); g.lineTo(x + Math.sin(a) * L * t + Math.sin(b) * l, y - Math.cos(a) * L * t - Math.cos(b) * l); g.stroke();
        }
        leaf(x + Math.sin(a) * L, y - Math.cos(a) * L, a, 15, 4, 190, 0.18, 0.7);
      }
      break;
    }
    case GORSE: // all spines: a stem of stiff green thorns, thorns on the thorns, nothing soft about it
      for (const [x, y, a, L] of [[0, 0, 0.02, 196], [0, -30, -0.80, 124], [0, -44, 0.80, 120], [0, -96, -0.62, 96], [0, -108, 0.62, 92]] as [number, number, number, number][]) {
        twig(x, y, a, L, 3.4, 66, 0.04);
        for (let t = 0.10; t <= 1.01; t += 0.052) for (const s of [-1, 1]) {
          const b = a + s * (0.92 - t * 0.35 + (r() - 0.5) * 0.7), l = (30 + r() * 20) * (1.05 - t * 0.25), px = x + Math.sin(a) * L * t, py = y - Math.cos(a) * L * t, v = 62 + r() * 84 + t * 40;
          leaf(px, py, b, l, 2.1, v, 0, 0.12, 1);
          for (const w of [-1, 1]) for (const f of [0.3, 0.6]) leaf(px + Math.sin(b) * l * f, py - Math.cos(b) * l * f, b + w * 0.75, l * 0.36, 1.5, v * 1.15, 0, 0.12, 1);
        }
      }
      break;
    case PEASTEM: // thorn or rod, and pea flowers crowded up the outer half of it
      for (const [x, y, a, L] of [[0, 0, 0.02, 214], [-4, 0, -0.32, 196], [4, 0, 0.34, 190], [0, 0, -0.62, 150], [0, 0, 0.64, 148]] as [number, number, number, number][]) {
        const [ex, ey] = twig(x, y, a, L, 3, 62);
        for (let t = 0.08; t < 0.5; t += 0.04) for (const s of [-1, 1]) leaf(x + (ex - x) * t, y + (ey - y) * t, a + s * 0.7, 20, 2, 74 + r() * 50, 0, 0.2, 1);
        for (let t = 0.44; t < 1.02; t += 0.052) for (const s of [-1, 1]) {
          const px = x + (ex - x) * t + s * (6 + r() * 5), py = y + (ey - y) * t + (r() - 0.5) * 9, q = (1.2 - t * 0.45) * (0.8 + r() * 0.3), v = 96 + r() * 56;
          over(px, py + 5, 14, 0.30);
          g.fillStyle = grey(v); g.beginPath(); g.ellipse(px, py - 4 * q, 8.5 * q, 7 * q, s * 0.5, 0, 7); g.fill();
          g.fillStyle = grey(v * 0.74); g.beginPath(); g.ellipse(px + s * 3, py + 2 * q, 6 * q, 4.6 * q, s * 0.5, 0, 7); g.fill();
        }
      }
      break;
    case LAVENDER: // a bare stalk, and at its end whorl over whorl of small ribbed cups, a floret open here and there, one whorl a little below the rest
      for (const [a, L] of [[-0.20, 214], [0.02, 246], [0.24, 204]]) {
        const [ex, ey] = twig(0, 0, a, L * 0.97, 2.2, 84), rings = [0.58, 0.70, 0.74, 0.775, 0.81, 0.845, 0.88, 0.915, 0.95, 0.98];
        rings.forEach((t, i) => {
          const wide = (i === 0 ? 0.7 : 1 - 0.55 * Math.max(0, (t - 0.80) / 0.18) ** 1.4) * (0.85 + r() * 0.3), x = ex * t, y = ey * t;
          over(x, y + 5, 13, 0.55); // each whorl shades the one under it
          for (let q = 0; q < 7; q++) {
            const u = (q / 6 - 0.5) * 2 * (0.9 + r() * 0.2), b = a + u * 0.95, px = x + u * 4.4 * wide, py = y + Math.abs(u) * 2.2 + (r() - 0.5) * 2.4, l = (7.5 + r() * 3) * (0.7 + 0.3 * wide);
            leaf(px, py, b, l, 2.5, 66 + r() * 60 + (1 - Math.abs(u)) * 14, 0, 0.75, 0.8);
            if (r() < 0.30) { const fx = px + Math.sin(b) * l, fy = py - Math.cos(b) * l; g.fillStyle = grey(168 + r() * 60); for (let w = 0; w < 4; w++) { g.beginPath(); g.ellipse(fx + Math.cos(w * 1.571 + b) * 1.7, fy + Math.sin(w * 1.571 + b) * 1.5, 1.5, 1.2, w * 1.571 + b, 0, 7); g.fill(); } }
          }
        });
      }
      break;
    case TUFT: // a handful of a tall grass: fine blades from one foot, arching over at their ends
      for (let k = 0; k < 74; k++) {
        const x0 = (r() - 0.5) * 34, a = (r() - 0.5) * 0.95 + x0 * 0.008, L = 130 + r() * 112, v = 52 + r() * 96 + (k / 74) * 40, dry = r() < 0.3 ? 0.16 : 0.02, bow = a * (0.7 + r() * 0.9), w = 2.0 + r() * 1.4;
        const ex = x0 + Math.sin(a) * L + bow * 60, ey = -Math.cos(a) * L + Math.abs(bow) * 40, mx = x0 + Math.sin(a) * L * 0.55, my = -Math.cos(a) * L * 0.66;
        g.fillStyle = grey(v, dry); g.beginPath(); g.moveTo(x0 - w / 2, 0); g.quadraticCurveTo(mx - w / 2, my, ex, ey); g.quadraticCurveTo(mx + w / 2, my + 1, x0 + w / 2, 0); g.fill();
        g.strokeStyle = grey(v, dry); g.lineWidth = 1.3; g.beginPath(); g.moveTo(x0, 0); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
      }
      break;
    case SPIKES: // stiff round needles, straight as wire, from a broad foot, each its own length: spinifex
      for (let k = 0; k < 40; k++) { // (few and firm, and their ends spread evenly: wherever several lie side by side they run together into one blade as wide as a finger)
        const q = k / 40, u = ((k * 0.618034 + 0.2) % 1) * 2 - 1, L = (184 + r() * 62) * (1 - 0.30 * u * u) * (r() < 0.2 ? 0.7 : 1), ex = u * 120 + (r() - 0.5) * 6, ey = -L, x0 = u * 62 + (r() - 0.5) * 74, v = (84 + r() * 84) * (0.70 + 0.45 * q), old = r() < 0.72 ? 0.02 + r() * 0.12 : -0.10;
        const p = g.createLinearGradient(x0, 0, ex, ey); p.addColorStop(0, grey(v * 0.62, old)); p.addColorStop(0.7, grey(v, old)); p.addColorStop(1, grey(Math.min(235, v * 1.4), old + 0.04));
        g.strokeStyle = p; g.lineWidth = 1.5 + r() * 0.7; g.beginPath(); g.moveTo(x0, 0); g.lineTo(ex, ey); g.stroke();
      }
      break;
    case SHEAF: // half a clump of the same from afar: needles by the hundred out of one foot, dark between, and the longest of them a fringe along its edge
      for (let k = 0; k < 210; k++) {
        const q = k / 210, a = (r() - 0.5) * 2.7, L = (116 + r() * 104 + (r() < 0.2 ? 26 : 0)) * (1 - Math.abs(a) * 0.20) * (1.08 - q * 0.42), x0 = (r() - 0.5) * 130, v = (54 + r() * 72) * (0.62 + 0.62 * q), old = r() < 0.72 ? 0.02 + r() * 0.12 : -0.10, ex = Math.max(-124, Math.min(124, x0 + Math.sin(a) * L * 0.72)), ey = -Math.max(3, Math.cos(a) * L);
        const p = g.createLinearGradient(x0, 0, ex, ey); p.addColorStop(0, grey(v * 0.55, old)); p.addColorStop(0.7, grey(v, old)); p.addColorStop(1, grey(Math.min(235, v * 1.5), old + 0.04));
        g.strokeStyle = p; g.lineWidth = 2.0 + r() * 1.4; g.beginPath(); g.moveTo(x0, 0); g.lineTo(ex, ey); g.stroke();
      }
      break;
    case JOINT: // a cholla's joint, all but hidden in its own pale spines
      g.fillStyle = grey(64); g.beginPath(); g.ellipse(0, -126, 26, 116, 0, 0, 7); g.fill();
      for (let k = 0; k < 520; k++) {
        const y = -18 - r() * 216, s = (r() - 0.5) * 2, e = Math.sqrt(Math.max(0, 1 - ((y + 126) / 122) ** 2)), x = s * 24 * e, a = s * 1.25 + ((y + 126) / -122) * -0.0 + (r() - 0.5) * 0.7, up = 0.45 + (y < -205 ? 0.8 : 0), l = 20 + r() * 20, v = 104 + r() * 118;
        g.strokeStyle = grey(v, 0.03); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.sin(a) * l, y - Math.cos(a) * l * up); g.stroke();
      }
      break;
    case DAISY: // many narrow rays about an open middle
      for (let k = 0; k < 22; k++) { const a = (k / 22) * 6.283 + (r() - 0.5) * 0.12; leaf(Math.sin(a) * 18, -126 - Math.cos(a) * 18, a, 94 + r() * 12, 11.5, 112 + r() * 44, 0, 0.92, 0.9); }
      break;
    case LUPINE: // ring over ring of pea flowers, pale-lipped, open below, still in bud at the tip
      twig(0, 0, 0, 240, 5, 90);
      for (let y = 26; y < 246; y += y < 186 ? 23 : 13) {
        const t = (y - 26) / 220, w = (44 * (1 - t) ** 0.6 + 4) * (0.8 + r() * 0.35);
        for (const s of [-1, 1, -0.55, 0.55, 0]) {
          const x = s * w * (0.86 + r() * 0.2), q = (1.15 - t * 0.75), py = -y - (1 - Math.abs(s)) * 5 + r() * 5, v = (62 + r() * 78 + (1 - Math.abs(s)) * 22) * (0.8 + t * 0.3);
          over(x, py + 5, 17 * q, 0.35);
          g.fillStyle = grey(v); g.beginPath(); g.ellipse(x, py - 5 * q, 11.5 * q, 9.5 * q, s * 0.5, 0, 7); g.fill();
          if (t < 0.72) { g.fillStyle = `rgba(255,255,255,${0.35 + r() * 0.3})`; g.beginPath(); g.ellipse(x - s * 1.5, py - 6 * q, 3.2 * q, 5 * q, s * 0.5, 0, 7); g.fill(); }
          g.fillStyle = grey(v * 0.70); g.beginPath(); g.ellipse(x + s * 6 * q, py + 3 * q, 8.5 * q, 5.4 * q, s * 0.4, 0, 7); g.fill();
        }
      }
      break;
    case BRUSH: { // a banksia's flower spike: a thousand wiry styles set square to a stout axis, like a bottle brush
      g.strokeStyle = grey(74, 0.1); g.lineWidth = 9; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -34); g.stroke();
      for (let k = 0; k < 760; k++) {
        const t = k / 760, y = -26 - t * 206, s = r() * 2 - 1, w = 40 * Math.min(1, (1.03 - t) * 9, t * 14 + 0.45) * (0.86 + r() * 0.22), x = s * w, face = 1 - 0.45 * s * s;
        g.strokeStyle = grey((86 + r() * 74) * face, 0.03); g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(x * 0.35, y + 3); g.quadraticCurveTo(x * 0.8, y + 1, x, y - 5 - r() * 4); g.stroke();
        if (Math.abs(s) > 0.8) { g.fillStyle = grey(150 + r() * 40); g.fillRect(x - 1, y - 8, 2, 2); }
      }
      break;
    }
    case SPIRE: { // the same from a few steps off, in its two colours over a pale tint: rings of single flowers on a dark stem, each a small pale banner over deep blue wings, daylight between them, and a short knob of grey-green buds at the tip (the card it goes on is a third as wide as it is high, so round is drawn wide here)
      g.strokeStyle = 'rgb(46,26,36)'; g.lineWidth = 8; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -232); g.stroke();
      for (let y = 8 + r() * 5, q = 0; y < 218; q++) {
        const t = y / 218, w = 74 * (1 - t) ** 0.62 + 9, k0 = 0.42 + 0.58 * (1 - t) ** 0.7, m = q & 1 ? [-1, 1, -0.55, 0.52, 0.02] : [-0.9, 0.86, -0.30, 0.33];
        for (const x0 of m) {
          if (r() < 0.07) continue;
          const side = Math.abs(x0), x = x0 * w + (r() - 0.5) * 9, py = -y - 10 + (1 - side * side) * 8 * k0 + (r() - 0.5) * 9, l = (7.6 + r() * 2.2) * k0, v = (0.70 + r() * 0.6) * (1 - 0.22 * side), pale = (0.25 + r() * 0.75) * Math.min(1, (1.05 - t) * 2.2), a = x0 * 0.45 + (r() - 0.5) * 0.3;
          over(x, py + 8 * k0, 24 * k0, 0.42);
          g.save(); g.translate(x, py); g.scale(3.1 * (1 - 0.25 * side), 1); g.rotate(a);
          g.fillStyle = `rgb(${34 * v + 8},${22 * v + 6},${112 * v})`; g.beginPath(); g.ellipse(0, l * 0.45, l, l * 0.82, 0, 0, 7); g.fill();
          g.fillStyle = `rgba(150,130,255,${0.10 + r() * 0.16})`; g.beginPath(); g.ellipse(-l * 0.35, l * 0.2, l * 0.4, l * 0.35, 0, 0, 7); g.fill();
          g.fillStyle = `rgb(${52 + 160 * pale},${40 + 166 * pale},${118 + 90 * pale})`; g.beginPath(); g.moveTo(-l * 0.80, -l * 0.95); g.quadraticCurveTo(0, -l * 1.35, l * 0.80, -l * 0.95); g.quadraticCurveTo(l * 0.55, 0, 0, l * 0.30); g.quadraticCurveTo(-l * 0.55, 0, -l * 0.80, -l * 0.95); g.fill();
          g.restore();
        }
        y += (21 + r() * 5) * k0;
      }
      for (let k = 0; k < 26; k++) { const t = k / 26, y = 212 + t * 36, w = 26 * (1 - t) ** 0.7 + 4, x = (k % 4 - 1.5) / 1.5 * w, v = 0.55 + r() * 0.6; g.fillStyle = `rgb(${92 * v},${92 * v},${84 * v})`; g.beginPath(); g.ellipse(x, -y, 13 - t * 5, 6 - t * 2, x / 90, 0, 7); g.fill(); }
      break;
    }
    case PEA: // one flower of it, from a little above: a hood folded back, two swollen wings, a pale mark that says where the nectar is
      g.fillStyle = 'rgb(52,64,46)'; g.beginPath(); g.ellipse(0, -16, 15, 20, 0, 0, 7); g.fill();
      for (const e of [-1, 1]) { g.fillStyle = grey(118 + r() * 10); g.beginPath(); g.ellipse(e * 24, -176, 34, 62, e * 0.28, 0, 7); g.fill(); g.fillStyle = 'rgba(0,0,0,0.13)'; g.beginPath(); g.ellipse(e * 44, -170, 12, 52, e * 0.34, 0, 7); g.fill(); }
      g.fillStyle = 'rgba(255,255,255,0.62)'; g.beginPath(); g.ellipse(0, -158, 11, 34, 0, 0, 7); g.fill();
      for (let i = 0; i < 9; i++) { g.strokeStyle = 'rgba(0,0,0,0.14)'; g.lineWidth = 2; g.beginPath(); g.moveTo((i - 4) * 3, -130); g.quadraticCurveTo((i - 4) * 9, -180, (i - 4) * 12, -226); g.stroke(); }
      over(0, -92, 46, 0.42);
      for (const e of [-1, 1]) { g.fillStyle = grey(e < 0 ? 150 : 138); g.beginPath(); g.ellipse(e * 15, -82, 25, 54, e * -0.16, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,0.16)'; g.beginPath(); g.ellipse(e * 14, -98, 11, 26, e * -0.16, 0, 7); g.fill(); }
      g.fillStyle = 'rgba(0,0,0,0.38)'; g.beginPath(); g.ellipse(0, -80, 3, 46, 0, 0, 7); g.fill();
      break;
    case RACEME: // fireweed: four-petalled flowers held well apart, drooping buds above them, thin pods below
      twig(0, 0, 0, 238, 4, 100);
      for (let k = 0; k < 9; k++) { const s = k & 1 ? 1 : -1, y = 6 + k * 8; twig(0, -y, s * 0.85, 52 - k, 2.6, 92); }
      for (let k = 0; k < 13; k++) { const s = [1, -1, 0.35, -0.6][k % 4], y = 74 + k * 8.2, w = (48 - k * 1.5) * s; twig(0, -y + 6, s * 1.1, Math.abs(w), 2, 96); over(w, -y + 4, 22, 0.35); flower(w, -y - 5, 19 - k * 0.35, 4, 108 + r() * 50, 70, 0.46); }
      for (let k = 0; k < 26; k++) { const t = k / 26, s = k & 1 ? 1 : -1, y = 176 + t * 66, l = 25 * (1 - t) + 6; twig(0, -y, s * 1.2, l * 0.6, 1.5, 90); leaf(s * l * 0.58, -y - 1, s * (2.4 - t * 1.4), l * 0.72, 3.8, 88 + r() * 40, 0, 0.5, 1); }
      break;
    case HEADS: // small heads crowded into one mass, seen from above: rabbitbrush, goldenrod, elder
      for (let k = 0; k < 150; k++) {
        const a = k * 2.4, q = Math.sqrt((k + 0.5) / 150) * (100 + r() * 18), x = Math.cos(a) * q, y = -126 + Math.sin(a) * q, v = 84 + r() * 84;
        over(x, y + 4, 12, 0.35);
        for (let i = 0; i < 6; i++) { g.fillStyle = grey(v * (0.78 + r() * 0.45), 0.03); g.beginPath(); g.ellipse(x + (r() - 0.5) * 14, y + (r() - 0.5) * 14, 3.4, 4.6, r() * 3, 0, 7); g.fill(); }
      }
      break;
    case PEAS: // pea flowers in a loose cluster, hooded, each with its keel in its own shade
      for (let k = 0; k < 34; k++) {
        const a = k * 2.4, q = Math.sqrt((k + 0.5) / 34) * 96 + r() * 8, x = Math.cos(a) * q, y = -126 + Math.sin(a) * q, s = 0.8 + r() * 0.5, v = 96 + r() * 70 + (k / 34) * 30;
        over(x + 2, y + 6, 20, 0.35);
        g.fillStyle = grey(v); g.beginPath(); g.ellipse(x, y - 7 * s, 12 * s, 9.5 * s, 0, 0, 7); g.fill();
        g.fillStyle = grey(v * 0.72); g.beginPath(); g.ellipse(x - 1, y + 1, 6.5 * s, 7.5 * s, 0.2, 0, 7); g.fill();
        g.fillStyle = grey(v * 1.12); g.beginPath(); g.ellipse(x + 2, y + 3, 4.2 * s, 6 * s, 0.5, 0, 7); g.fill();
      }
      break;
    case BROOM: // green rods, all but leafless, nearly side by side
      for (let q = 0; q < 17; q++) {
        const x0 = (q - 8) * 2.6, a = (q / 16 - 0.5) * 0.62 + (r() - 0.5) * 0.12, L = 165 + r() * 80, v = 64 + r() * 92, [ex, ey] = twig(x0, 0, a, L, 3.2, v, -0.02);
        for (let k = 0; k < 3; k++) { const t = 0.35 + r() * 0.5; twig(x0 + (ex - x0) * t, ey * t, a + (r() - 0.5) * 0.7, 40 + r() * 46, 2.3, v * 1.1, -0.02); }
        for (let t = 0.3; t < 1; t += 0.11) leaf(x0 + (ex - x0) * t, ey * t, a + (r() < 0.5 ? -1 : 1) * 0.7, 9, 2.2, v * 1.2, 0, 0.7, 1);
      }
      break;
    case CREO: { // creosote: thin dark zigzag twigs, waxy leaflets in pairs, thickest toward the ends, air between
      const go = (x: number, y: number, a: number, len: number, w: number, n: number) => {
        const [ex, ey] = twig(x, y, a, len, w, 54, 0.15);
        if (n < 2) for (let t = 0.35; t < 1.05; t += 0.19) for (const s of [-1, 1]) leaf(x + (ex - x) * t, y + (ey - y) * t, a + s * (0.75 + r() * 0.4), 11 + r() * 5, 4.6, 92 + r() * 100, 0.02, 0.8, 1.1);
        if (n) for (const s of [-1, 1, -0.4]) go(x + (ex - x) * (0.6 + r() * 0.4), y + (ey - y) * (0.6 + r() * 0.4), a + s * (0.42 + r() * 0.3), len * (0.62 + r() * 0.2), w * 0.7, n - 1);
      };
      go(0, 0, 0, 82, 3.4, 3); go(0, 0, -0.4, 74, 2.8, 2); go(0, 0, 0.42, 74, 2.8, 2);
      break;
    }
    case FLAX: { // a leaf of New Zealand flax: fine lines from foot to tip, a pale keel, and a thread of rust along either edge
      g.fillStyle = grey(112); g.fillRect(-128, -252, 256, 260);
      for (let k = 0; k < 90; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${0.03 + r() * 0.07})`; g.fillRect(-128 + r() * 256, -252, 1 + r() * 4, 260); }
      const q = g.createLinearGradient(-128, 0, 128, 0);
      for (const [t, v, a] of [[0, 0, 0.20], [0.2, 0, 0], [0.45, 0, 0.16], [0.5, 255, 0.24], [0.55, 0, 0.16], [0.8, 0, 0], [1, 0, 0.20]]) q.addColorStop(t, `rgba(${v},${v},${v},${a})`);
      g.fillStyle = q; g.fillRect(-128, -252, 256, 260);
      for (const x of [-128, 121]) { g.fillStyle = 'rgba(110,62,34,0.85)'; g.fillRect(x, -252, 7, 260); }
      for (let k = 0; k < 26; k++) { g.fillStyle = `rgba(70,50,30,${0.05 + r() * 0.12})`; g.fillRect(-128 + r() * 250, -252 + r() * 250, 2 + r() * 5, 6 + r() * 40); }
      break;
    }
    case FLAXFAN: // a whole fan of it from afar: a dozen long blades out of one foot, the outer ones bent over
      for (let k = 0; k < 17; k++) {
        const q = k / 17, side = k & 1 ? 1 : -1, a = side * (0.92 - 0.86 * q) * (0.7 + r() * 0.45), L = 176 + r() * 62, over = (1 - q) * (0.5 + r() * 0.9), x1 = Math.sin(a) * L * 0.62, y1 = -Math.cos(a) * L * 0.78, x2 = Math.max(-122, Math.min(122, x1 + side * L * (0.10 + 0.24 * over))), y2 = Math.max(-246, Math.min(-8, y1 - L * (0.22 - 0.42 * over))), w = 6 + r() * 3.5, v = (66 + r() * 56) * (0.66 + 0.5 * q);
        const p = g.createLinearGradient(0, 0, x1, y1); p.addColorStop(0, grey(v * 0.45)); p.addColorStop(0.7, grey(v)); p.addColorStop(1, grey(v * 1.12));
        g.fillStyle = p; g.beginPath(); g.moveTo(-w * 0.5 + side * 5, 0); g.quadraticCurveTo(x1 * 0.62 - w, y1 * 0.9, x2, y2); g.quadraticCurveTo(x1 * 0.62 + w, y1 * 0.9 + w * 0.7, w * 0.5 + side * 5, 0); g.fill();
      }
      break;
    case SWORD: { // agave and yucca: thick, waxy, pale along the edge, ending in a dark spine
      const w = 116, q = g.createLinearGradient(-w, 0, w, 0);
      for (const [t, v] of [[0, 176], [0.045, 182], [0.07, 104], [0.3, 116], [0.5, 92], [0.72, 122], [0.93, 112], [0.955, 182], [1, 170]]) q.addColorStop(t, grey(v));
      g.fillStyle = q; g.fillRect(-w - 12, -252, (w + 12) * 2, 260);
      for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},0.05)`; g.fillRect(-w + r() * w * 2, -252, 1 + r() * 5, 260); }
      const e = g.createLinearGradient(0, -252, 0, -205); e.addColorStop(0, 'rgba(30,14,8,0.95)'); e.addColorStop(1, 'rgba(30,14,8,0)');
      g.fillStyle = e; g.fillRect(-128, -252, 256, 60);
      break;
    }
    case PAD: { // a prickly pear's joint: eyes in slanting rows, a few pale spines from each
      g.fillStyle = grey(116); g.beginPath(); g.ellipse(0, -126, 118, 124, 0, 0, 7); g.fill();
      const q = g.createRadialGradient(-30, -160, 20, 0, -126, 126); q.addColorStop(0, 'rgba(255,255,255,0.10)'); q.addColorStop(0.7, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgba(0,0,0,0.30)');
      g.save(); g.globalCompositeOperation = 'source-atop'; g.fillStyle = q; g.fillRect(-128, -256, 256, 260);
      for (let k = 0; k < 50; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,240,200'},0.05)`; g.beginPath(); g.ellipse((r() - 0.5) * 220, -r() * 250, 8 + r() * 20, 6 + r() * 14, r() * 3, 0, 7); g.fill(); }
      for (let j = 0; j < 9; j++) for (let i = -4; i <= 4; i++) {
        const x = (i + (j & 1) * 0.5) * 29 + (r() - 0.5) * 4, y = -14 - j * 28 + (r() - 0.5) * 4;
        g.fillStyle = 'rgba(30,20,8,0.75)'; g.beginPath(); g.ellipse(x, y + 1.5, 6.4, 7.4, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(214,180,116,0.95)'; g.beginPath(); g.ellipse(x, y, 3.2, 3.8, 0, 0, 7); g.fill();
        g.strokeStyle = 'rgba(255,246,214,0.95)'; g.lineWidth = 2.2;
        for (let s = 0; s < 4; s++) { const a = 2.2 + r() * 2.2, l = 10 + r() * 13; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.sin(a) * l, y - Math.cos(a) * l); g.stroke(); }
      }
      g.restore();
      break;
    }
    case SPINES: // needles standing off a joint on every side, seen against the light
      for (let k = 0; k < 190; k++) {
        const a = r() * 6.283, q = 26 + r() * 46, l = 30 + r() * 36, x = Math.cos(a) * q, y = -126 + Math.sin(a) * q, b = a + (r() - 0.5) * 0.9;
        g.strokeStyle = grey(118 + r() * 110, 0.05); g.lineWidth = 1.5 + r() * 0.7;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l); g.stroke();
      }
      break;
    case RIB: { // a ribbed cactus, from one furrow over the rib to the next: a row of eyes along the crest, each with its star of spines
      const q = g.createLinearGradient(-128, 0, 128, 0);
      for (const [t, v] of [[0, 34], [0.2, 84], [0.42, 128], [0.5, 142], [0.58, 128], [0.8, 84], [1, 34]]) q.addColorStop(t, grey(v));
      g.fillStyle = q; g.fillRect(-128, -256, 256, 262);
      for (let k = 0; k < 6; k++) {
        const y = -22 - k * 42;
        g.fillStyle = grey(70, 0.25); g.beginPath(); g.ellipse(0, y, 8, 9, 0, 0, 7); g.fill();
        for (let s = 0; s < 16; s++) { const a = r() * 6.283, l = 26 + r() * 34; g.strokeStyle = grey(150 + r() * 90, 0.08); g.lineWidth = 2; g.beginPath(); g.moveTo(0, y); g.lineTo(Math.cos(a) * l, y + Math.sin(a) * l * 0.62 + 4); g.stroke(); }
      }
      break;
    }
    case FAN: // a palm's fan: folded segments joined half way, free and pointed beyond
      for (let k = 0; k < 25; k++) {
        const a = (k / 24 - 0.5) * 4.15, L = 118 + 8 * Math.cos(a) + r() * 8, v = 92 + (k & 1) * 26 + r() * 22;
        g.save(); g.translate(0, -118); g.rotate(a);
        const q = g.createLinearGradient(-10, 0, 10, 0); q.addColorStop(0, grey(v * 1.2)); q.addColorStop(0.5, grey(v * 0.7)); q.addColorStop(1, grey(v));
        g.fillStyle = q; g.beginPath(); g.moveTo(-1.5, 0); g.lineTo(-8.6, -L * 0.50); g.quadraticCurveTo(-5, -L * 0.8, 0, -L); g.quadraticCurveTo(5, -L * 0.8, 8.6, -L * 0.50); g.lineTo(1.5, 0); g.fill();
        g.restore();
      }
      twig(0, 0, 0, 120, 6, 120, 0.02);
      break;
    case PALMATE: // lupine: leaflets like the spokes of a wheel, a pale line along each
      for (let k = 0; k < 9; k++) { const a = (k / 9) * 6.283 + (r() - 0.5) * 0.12, l = 102 + r() * 18 - (Math.cos(a) < -0.3 ? 14 : 0); leaf(0, -124, a, l, 17, 96 + r() * 46, -0.02, 0.86, 1.4); }
      g.fillStyle = grey(180); g.beginPath(); g.arc(0, -124, 5, 0, 7); g.fill();
      break;
    case PLUME: // a grass's seed head: soft, one-sided, drooping to its tip
      twig(0, 0, 0.05, 236, 2.2, 100);
      for (let t = 0.24; t < 0.95; t += 0.042) for (const s of [-1, 1]) { // branches in pairs, longest low down, each a hair hung with seeds as small as rice
        const x = Math.sin(0.05) * 236 * t, y = -236 * t, l = (1.06 - t) * 78 * (0.6 + r() * 0.6) + 8, rise = 0.95 + r() * 0.5, at = (q: number): [number, number] => [x + s * l * 0.72 * q, y - l * rise * (q - 0.36 * q * q)];
        g.strokeStyle = grey(96, 0.04); g.lineWidth = 1.1; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(...at(0.5), ...at(1)); g.stroke();
        for (let q = 0.28; q <= 1.02; q += 8.5 / l) { const [u, v] = at(q); leaf(u, v, s * (0.25 + q * 0.5) + (r() - 0.5) * 0.7, 10 + r() * 5, 2.5, 96 + r() * 92, 0.03, 0.5, 0.9); }
      }
      break;
    case SPIKELET: // a stiff grass's head, narrow and dense
      twig(0, 0, 0, 240, 3, 116);
      for (let t = 0.45; t < 1.0; t += 0.02) for (const s of [-1, 1]) leaf(0, -240 * t, s * 0.32 + (r() - 0.5) * 0.2, 26 + r() * 10, 4.2, 100 + r() * 70, 0.03, 0.5, 1);
      break;
    case WOOL: // cottongrass: a drooping tuft of silk
      for (let k = 0; k < 330; k++) { const a = (r() - 0.5) * 4.6, l = 62 + r() * 52, x = (r() - 0.5) * 20, v = 150 + r() * 80 - (Math.abs(a) > 1.6 ? 34 : 0); g.strokeStyle = grey(v, 0.01); g.lineWidth = 1.7; g.beginPath(); g.moveTo(x, -96); g.quadraticCurveTo(x + Math.sin(a) * l * 0.7, -96 - Math.cos(a) * l * 0.9 - 14, x + Math.sin(a) * l, -96 - Math.cos(a) * l + 22); g.stroke(); }
      twig(0, 0, 0, 92, 4, 70);
      break;
    case BARK: { // old wood that comes off in strings, grey over brown
      g.fillStyle = grey(70, 0.16); g.fillRect(-128, -256, 256, 262);
      for (let k = 0; k < 260; k++) {
        const x = (r() - 0.5) * 256, l = 60 + r() * 220, y = -r() * 300 + 20, v = r() < 0.36 ? 24 + r() * 26 : 84 + r() * 110, w = 2 + r() * 7;
        g.strokeStyle = grey(v, 0.05 + r() * 0.14); g.lineWidth = w; g.globalAlpha = 0.8;
        g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + (r() - 0.5) * 26, y - l * 0.3, x + (r() - 0.5) * 34, y - l * 0.6, x + (r() - 0.5) * 30, y - l); g.stroke();
      }
      g.globalAlpha = 1;
      break;
    }
    case CORYMB: // many small heads held to one level: rabbitbrush, yarrow, goldenrod
      for (let k = 0; k < 15; k++) twig(0, -40, (k / 14 - 0.5) * 1.75, 120 + r() * 26, 2.2, 74, -0.1);
      twig(0, 0, 0, 60, 3.5, 74, -0.1);
      for (let k = 0; k < 120; k++) {
        const x = (r() - 0.5) * 218, y = -148 - Math.sqrt(Math.max(0, 1 - (x / 118) ** 2)) * 62 + r() * 52, v = 96 + r() * 96;
        for (let i = 0; i < 5; i++) { g.fillStyle = grey(v * (0.8 + r() * 0.4), 0.03); g.beginPath(); g.ellipse(x + (r() - 0.5) * 11, y - r() * 9, 3.1, 5.4, (r() - 0.5), 0, 7); g.fill(); }
      }
      break;
    case CANE: // bamboo: one hair-thin twig and its leaves, by turns to one side and the other, each a drooping strap on a short stalk that points on along the twig
      for (const [x, y, a, L, n] of [[0, 0, 0.10, 196, 11], [3, -58, -0.55, 96, 5], [8, -84, 0.62, 92, 5]] as [number, number, number, number, number][]) {
        twig(x, y, a, L, 2.2, 112);
        for (let k = 0; k < n; k++) {
          const t = 0.14 + 0.86 * ((k + 0.6) / n), last = k === n - 1, s = k & 1 ? 1 : -1, b = last ? a : a + s * (0.36 + r() * 0.42), l = (last ? 60 : 66) + r() * 32, px = x + Math.sin(a * (0.5 + t / 2)) * L * t, py = y - Math.cos(a * (0.5 + t / 2)) * L * t;
          over(px + Math.sin(b) * l * 0.4, py - Math.cos(b) * l * 0.4 + 4, 20, 0.28);
          leaf(px, py, b, l, 7.0 + r() * 2.2, 78 + r() * 92, (r() - 0.5) * 0.08, 0.30, 1.2);
        }
      }
      break;
    case ARROW: { // balsamroot: a long-stalked arrowhead, felted, with a pale rib
      twig(0, 0, 0, 60, 7, 150);
      g.fillStyle = shaded(76, 112, 0, 1.5);
      g.beginPath(); g.moveTo(0, -56); g.quadraticCurveTo(-34, -20, -62, -34); g.quadraticCurveTo(-88, -110, 0, -250); g.quadraticCurveTo(88, -110, 62, -34); g.quadraticCurveTo(34, -20, 0, -56); g.fill();
      for (let k = 0; k < 9; k++) for (const s of [-1, 1]) { g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 2; const y = -62 - k * 19; g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(s * 28, y - 8, s * (60 - k * 5), y - 30); g.stroke(); }
      break;
    }
    case WHORL: // leathery leaves in a rosette at the shoot's end: rhododendron, mangrove, protea
      twig(0, 0, 0, 130, 6, 64);
      for (const [n, l, y, v] of [[9, 104, -118, 74], [7, 88, -132, 112], [4, 54, -140, 152]]) for (let k = 0; k < n; k++) { const a = ((k + 0.5) / n - 0.5) * (l > 90 ? 4.5 : 3.6) + (r() - 0.5) * 0.24, q = l * (0.86 + r() * 0.25); over(Math.sin(a) * q * 0.5, y - Math.cos(a) * q * 0.5 + 8, 34, 0.45); leaf(0, y, a, q, 15, v * (0.85 + r() * 0.3), 0, 0.72, 1.45); }
      break;
    case BIGLEAF: { // broad soft leaves, veined, on arching twigs: hazel, elder, viburnum
      const arms: [number, number, number, number][] = [[0, 0, 0.06, 176], [0, -34, -0.85, 104], [0, -52, 0.85, 104]];
      for (const [x, y, a, L] of arms) twig(x, y, a, L, 4, 70);
      for (let k = 0; k < 17; k++) {
        const [x, y, a, L] = arms[k % 3], t = 0.25 + ((k * 0.618) % 1) * 0.78, s = k & 1 ? 1 : -1, b = a + s * (0.95 - t * 0.35 + (r() - 0.5) * 0.4), l = 62 + r() * 22, px = x + Math.sin(a) * L * t, py = y - Math.cos(a) * L * t, v = 70 + 74 * (k / 17) + r() * 34;
        over(px + Math.sin(b) * l * 0.5, py - Math.cos(b) * l * 0.5 + 9, l * 0.56, 0.5);
        leaf(px, py, b, l, 27, v, (r() - 0.5) * 0.08, 0.86, 1.3);
        g.save(); g.translate(px, py); g.rotate(b); g.strokeStyle = 'rgba(0,0,0,0.20)'; g.lineWidth = 1.4;
        for (let q = 0.18; q < 0.85; q += 0.14) for (const w of [-1, 1]) { g.beginPath(); g.moveTo(0, -l * q); g.lineTo(w * 18 * Math.sin(Math.PI * Math.min(1, q + 0.18)), -l * (q + 0.14)); g.stroke(); }
        g.restore();
      }
      break;
    }
    case PADDLE: { // one great leaf of a banana or a heliconia: a pale rib, veins side by side out to the edge, torn along them by the wind
      const w = (t: number) => 118 * Math.sin(Math.PI * Math.min(1, 0.05 + t * 0.95)) ** 0.5 * (1 - t * 0.12);
      for (const s of [-1, 1]) {
        let tone = 100, gap = 0;
        for (let k = 0; k < 150; k++) {
          const t = k / 150, y = -4 - t * 246, L = w(t), rise = 16 + t * 14;
          if (r() < 0.05) tone = 88 + r() * 34;
          gap = r() < 0.028 ? 3 : gap - 1; // a tear, running in from the edge
          const len = L * (gap > 0 ? 0.35 + r() * 0.3 : 1 - r() * 0.02), v = (tone + (k % 5 === 0 ? -20 : 0) + r() * 10) * (s > 0 ? 0.90 : 1.06), far = g.createLinearGradient(0, 0, s * L, 0);
          far.addColorStop(0, grey(v * 0.86)); far.addColorStop(0.5, grey(v * 1.06)); far.addColorStop(1, grey(v * 0.90, 0.05));
          g.strokeStyle = far; g.lineWidth = 2.6; g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(s * len * 0.6, y - rise * 0.35, s * len, y - rise * (len / Math.max(1, L)) * (1 - t * 0.7)); g.stroke();
        }
      }
      g.fillStyle = 'rgb(206,204,170)'; g.beginPath(); g.moveTo(-5, 0); g.lineTo(5, 0); g.lineTo(1, -250); g.lineTo(-1, -250); g.fill();
      break;
    }
    case MOPHEAD: // hydrangea: a ball of florets of four broad petals, each with a small eye, the ones at the edge seen aslant
      g.fillStyle = grey(40); g.beginPath(); g.arc(0, -126, 98, 0, 7); g.fill();
      for (let k = 0; k < 74; k++) {
        const t = 1 - (k + 0.5) / 74, a = k * 2.4 + r() * 0.3, q = Math.sin(Math.acos(1 - t)) * 106, x = Math.cos(a) * q, y = -126 + Math.sin(a) * q, flat = Math.max(0.35, Math.sqrt(Math.max(0, 1 - (q / 112) ** 2))), b = r() * 1.57, v = (78 + r() * 112) * (0.72 + 0.28 * flat) * (1 - Math.sin(a) * 0.10 * (q / 106));
        over(x, y + 3, 25, 0.74);
        g.save(); g.translate(x, y); g.rotate(a); g.scale(flat * 0.94, 0.94); g.rotate(b);
        for (let i = 0; i < 4; i++) { g.save(); g.rotate(i * 1.571); g.fillStyle = grey(v * (0.90 + r() * 0.2)); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(-13, -8, -8.5, -17); g.quadraticCurveTo(0, -21, 8.5, -17); g.quadraticCurveTo(13, -8, 0, 0); g.fill(); g.strokeStyle = 'rgba(0,0,0,0.26)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -3); g.lineTo(0, -16); g.stroke(); g.restore(); }
        g.fillStyle = grey(v * 0.8); g.beginPath(); g.arc(0, 0, 2.6, 0, 7); g.fill();
        g.restore();
      }
      break;
    case FLORETS: // a cluster from such a head, close to: some eleven of its flowers, one over the other
      g.fillStyle = grey(34); g.beginPath(); g.arc(0, -126, 78, 0, 7); g.fill();
      for (let k = 0; k < 15; k++) {
        const a = k * 2.4 + 0.5, q = Math.sqrt((15 - k - 0.5) / 15) * 84, x = Math.cos(a) * q, y = -126 + Math.sin(a) * q, b = r() * 1.57, v = 80 + r() * 112, sq = 0.80 + r() * 0.2, l = 34 + r() * 7;
        over(x, y + 4, 52, 0.82);
        g.save(); g.translate(x, y); g.rotate(a); g.scale(sq, 1); g.rotate(b);
        const lean = r() * 6.283, dip = 0.10 + r() * 0.24; // (each faces its own way, so one side of it is lighter)
        for (let i = 0; i < 4; i++) { // broad petals, each over the last, with a vein or two and a darker foot
          g.save(); g.rotate(i * 1.571 + (r() - 0.5) * 0.12);
          const s = g.createLinearGradient(0, 0, 0, -l), t = v * (0.90 + r() * 0.2) * (1 + dip * Math.cos(i * 1.571 + b - lean)), sere = r() < 0.03; s.addColorStop(0, grey(t * 0.46, -0.03)); s.addColorStop(0.35, grey(t * 0.94)); s.addColorStop(0.82, grey(t * 1.12, 0.03)); s.addColorStop(1, grey(t * (sere ? 0.55 : 1.14), sere ? 0.22 : 0.03)); g.fillStyle = s;
          g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-l * 0.42, -l * 0.18, -l * 0.62, -l * 0.66, -l * 0.30, -l * 0.93); g.quadraticCurveTo(0, -l * 1.06, l * 0.30, -l * 0.93); g.bezierCurveTo(l * 0.62, -l * 0.66, l * 0.42, -l * 0.18, 0, 0); g.fill();
          g.strokeStyle = 'rgba(0,0,0,0.34)'; g.lineWidth = 1.8; g.stroke();
          g.strokeStyle = 'rgba(0,0,0,0.10)'; g.lineWidth = 1.2; for (const w of [-0.24, 0, 0.24]) { g.beginPath(); g.moveTo(0, -l * 0.14); g.quadraticCurveTo(w * l * 0.8, -l * 0.5, w * l * 1.2, -l * 0.84); g.stroke(); }
          g.restore();
        }
        g.fillStyle = grey(v * 1.12); g.beginPath(); g.arc(0, 0, 4, 0, 7); g.fill(); g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1.4; g.stroke();
        g.restore();
      }
      break;
    case OVATE: { // one broad toothed leaf, drawn as wide as the cell is: the blades that wear it are narrower
      const N = 22, half = (t: number) => 118 * Math.sin(Math.PI * Math.min(1, t * 1.02) ** 0.80) ** 0.86, edge = (s: number, k: number) => { const t = k / N, w = half(t) + (k % N ? (k & 1 ? 0 : -7) : 0); return [s * w, -4 - t * 246] as const; };
      for (const s of [-1, 1]) {
        const q = g.createLinearGradient(0, 0, s * 118, 0); q.addColorStop(0, grey(s < 0 ? 96 : 112)); q.addColorStop(0.55, grey(s < 0 ? 118 : 134)); q.addColorStop(1, grey(s < 0 ? 104 : 120, 0.03)); g.fillStyle = q;
        g.beginPath(); g.moveTo(0, -4); for (let k = 1; k <= N; k++) g.lineTo(...edge(s, k)); g.lineTo(0, -250); g.fill();
        for (let k = 1; k < 9; k++) { // side veins, sunk, the leaf swelling between them
          const t = 0.05 + k * 0.095, w = half(Math.min(0.97, t + 0.17)) * 0.92, y = -4 - t * 246, ey = y - 44;
          g.save(); g.globalCompositeOperation = 'source-atop';
          g.strokeStyle = 'rgba(0,0,0,0.13)'; g.lineWidth = 6; g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(s * w * 0.6, y - 10, s * w, ey); g.stroke();
          g.strokeStyle = 'rgba(255,255,255,0.09)'; g.lineWidth = 11; g.beginPath(); g.moveTo(0, y - 13); g.quadraticCurveTo(s * w * 0.6, y - 23, s * w, ey - 12); g.stroke();
          g.strokeStyle = 'rgba(255,255,220,0.30)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(s * w * 0.6, y - 10, s * w, ey); g.stroke();
          g.restore();
        }
      }
      g.fillStyle = 'rgb(176,182,138)'; g.beginPath(); g.moveTo(-6, -2); g.lineTo(6, -2); g.lineTo(1, -246); g.lineTo(-1, -246); g.fill();
      break;
    }
    case POMPON: // a chrysanthemum from in front: ring over ring of narrow petals, spooned at the tip, closing over a deep middle
      for (const [n, from, to, half, v] of [[23, 34, 118, 12, 108], [21, 26, 97, 11.5, 122], [18, 18, 74, 10.5, 130], [14, 10, 52, 9.5, 122], [9, 4, 32, 8.5, 98], [5, 0, 17, 7, 76]] as const) {
        over(0, -126, to * 1.12, 0.5);
        const spin = r() * 6.283;
        for (let k = 0; k < n; k++) {
          const a = spin + (k / n) * 6.283 + (r() - 0.5) * 0.10, l = to * (0.93 + r() * 0.09), m = v * (0.88 + r() * 0.24), w = half * (0.9 + r() * 0.2);
          g.save(); g.translate(0, -126); g.rotate(a);
          const s = g.createLinearGradient(0, -from, 0, -l); s.addColorStop(0, grey(m * 0.38)); s.addColorStop(0.55, grey(m * 0.84)); s.addColorStop(1, grey(m * 1.12)); g.fillStyle = s;
          g.beginPath(); g.moveTo(-w * 0.45, -from); g.bezierCurveTo(-w * 1.05, -l * 0.7, -w * 1.05, -l * 0.98, 0, -l); g.bezierCurveTo(w * 1.05, -l * 0.98, w * 1.05, -l * 0.7, w * 0.45, -from); g.fill();
          g.strokeStyle = `rgba(0,0,0,0.30)`; g.lineWidth = 1.6; g.stroke();
          g.restore();
        }
      }
      break;
    case PLUMELET: // the soft tail of a fountain grass: a slim dense spike, and fine bristles that stand out of it forward and aside
      for (let k = 0; k < 300; k++) {
        const t = r(), y = -4 - t * 212, body = Math.min(1, t * 6 + 0.25) * (1 - t) ** 0.5, l = (22 + 62 * body) * (0.45 + r() * 0.6), s = r() < 0.5 ? -1 : 1, up = Math.min((248 + y) / l, 0.7 + r() * 1.1), v = 112 + r() * 128;
        g.strokeStyle = `rgba(${v},${v},${v},0.95)`; g.lineWidth = 1.1 + r() * 0.9; g.beginPath(); g.moveTo(s * 8 * body, y); g.quadraticCurveTo(s * l * 0.6, y - l * up * 0.35, s * l, y - l * up); g.stroke();
      }
      for (let k = 0; k < 150; k++) { const t = r(), w = 17 * Math.min(1, t * 6 + 0.3) * (1 - t) ** 0.45, v = 84 + r() * 96; g.fillStyle = grey(v); g.beginPath(); g.ellipse((r() * 2 - 1) * w, -6 - t * 216, 4, 11, (r() - 0.5) * 0.7, 0, 7); g.fill(); }
      break;
    case ROSE: // a full rose from in front: petal over petal, closer toward the middle
      for (let k = 0; k < 34; k++) {
        const t = k / 34, q = (1 - t) ** 0.85 * 74, a = k * 2.4, x = Math.cos(a) * q, y = -126 + Math.sin(a) * q, l = 47 * (1 - t * 0.62), v = 128 + r() * 26 - t * 44;
        over(x, y, l * 1.05, 0.22);
        g.save(); g.translate(x, y); g.rotate(a + 1.571); const s = g.createLinearGradient(0, -l * 0.8, 0, l * 0.7); s.addColorStop(0, grey(v * 1.12)); s.addColorStop(0.3, grey(v)); s.addColorStop(1, grey(v * 0.62)); g.fillStyle = s;
        g.beginPath(); g.moveTo(-l * 0.9, l * 0.25); g.bezierCurveTo(-l * 1.05, -l * 0.6, -l * 0.4, -l * 0.92, 0, -l * 0.78); g.bezierCurveTo(l * 0.4, -l * 0.92, l * 1.05, -l * 0.6, l * 0.9, l * 0.25); g.quadraticCurveTo(0, l * 0.9, -l * 0.9, l * 0.25); g.fill(); g.restore();
      }
      break;
    case TASSEL: // thin stems side by side, each ending in a small dome of slender florets that stand up close as the hairs of a brush: no two at one height, and daylight between them
      for (let q = 0; q < 9; q++) {
        const k = (q * 4) % 9, a = (k / 8 - 0.5) * 0.66 + (r() - 0.5) * 0.08, L = 168 + ((q * 0.618) % 1) * 60 + r() * 6, x0 = (k - 4) * 5, lit = 0.74 + ((q * 0.382) % 1) * 0.5;
        const [ex, ey] = twig(x0, 0, a, L - 20, 2.0, 122 * lit, 0);
        for (let t = 0.12; t < 0.9; t += 0.09) leaf(x0 + (ex - x0) * t, ey * t, a + (r() < 0.5 ? -1 : 1) * (0.45 + r() * 0.35), 13 + r() * 9, 1.2, lit * (84 + r() * 50), 0, 0.7, 1);
        for (let n = 0; n < 5; n++) { const s = (n / 4 - 0.5) * 2, y0 = ey + 24 - Math.abs(s) * 5; g.strokeStyle = grey(96 * lit); g.lineWidth = 1.2; g.beginPath(); g.moveTo(x0 + (ex - x0) * 0.88, ey * 0.86); g.quadraticCurveTo(ex + s * 7, y0 - 4, ex + s * 15, ey + s * s * 8); g.stroke(); }
        over(ex, ey, 24, 0.55);
        for (let n = 0; n < 24; n++) { // a dome: the outer ones lean away and stand lower, and those in front hide the feet of the rest
          const s = (((n * 0.618) % 1) - 0.5) * 2, front = n / 23, px = ex + s * 15 + (r() - 0.5) * 2, py = ey + s * s * 8 + front * 9 - 2, l = 9 + r() * 5, b = a * 0.3 + s * 0.75 + (r() - 0.5) * 0.2, v = lit * (70 + front * 46 + r() * 50);
          leaf(px, py, b, l, 1.9, v, 0, 0.4, 0.9);
          const fx = px + Math.sin(b) * l * 0.92, fy = Math.max(-250, py - Math.cos(b) * l * 0.92);
          g.strokeStyle = grey(Math.min(215, v * 1.35)); g.lineWidth = 1.2; for (const c of [-0.6, 0.6]) { g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx + Math.sin(b + c) * 3.2, Math.max(-252, fy - Math.cos(b + c) * 3.2)); g.stroke(); }
        }
      }
      break;
    case LEATHER: { // one leathery leaf with a whole edge, drawn as wide as the cell is: a pale rib, side veins hardly to be seen, and a sheen down either half
      const N = 22, half = (t: number) => 118 * Math.sin(Math.PI * Math.min(1, t * 1.005) ** 0.94) ** 0.62;
      for (const s of [-1, 1]) {
        const q = g.createLinearGradient(0, 0, s * 118, 0); q.addColorStop(0, grey(s < 0 ? 90 : 104)); q.addColorStop(0.45, grey(s < 0 ? 116 : 146)); q.addColorStop(0.75, grey(s < 0 ? 110 : 124)); q.addColorStop(1, grey(s < 0 ? 98 : 112, 0.03)); g.fillStyle = q;
        g.beginPath(); g.moveTo(0, -4); for (let k = 1; k <= N; k++) g.lineTo(s * half(k / N), -4 - (k / N) * 246); g.lineTo(0, -250); g.fill();
        g.save(); g.globalCompositeOperation = 'source-atop';
        for (let k = 1; k < 9; k++) {
          const t = 0.04 + k * 0.095, w = half(Math.min(0.97, t + 0.14)) * 0.9, y = -4 - t * 246;
          g.strokeStyle = 'rgba(0,0,0,0.08)'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(s * w * 0.6, y - 8, s * w, y - 34); g.stroke();
          g.strokeStyle = 'rgba(255,255,225,0.14)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(s * w * 0.6, y - 8, s * w, y - 34); g.stroke();
        }
        g.restore();
      }
      g.fillStyle = 'rgb(176,182,138)'; g.beginPath(); g.moveTo(-7, -2); g.lineTo(7, -2); g.lineTo(1, -246); g.lineTo(-1, -246); g.fill();
      break;
    }
    case LOBED: grape(0, 0, 0, 250, 136); break;
    case VINE: { // a shoot of the year: a leaf at every joint, to one side and the other, the largest near its foot, and thin green tips
      const arms: [number, number, number, number][] = [[0, 0, 0.05, 196], [0, -30, -0.80, 120], [0, -50, 0.80, 116]];
      for (const [x, y, a, L] of arms) twig(x, y, a, L, 4.4, 92, 0.12);
      for (let k = 0; k < 19; k++) {
        const [x, y, a, L] = arms[k % 3], t = 0.12 + ((k * 0.618) % 1) * 0.86, side = k & 1 ? 1 : -1, b = a + side * (1.15 - t * 0.55 + (r() - 0.5) * 0.7), l = (84 - 30 * t) * (0.85 + r() * 0.3), px = x + Math.sin(a) * L * t, py = y - Math.cos(a) * L * t;
        over(px + Math.sin(b) * l * 0.55, py - Math.cos(b) * l * 0.55 + 9, l * 0.62, 0.5);
        grape(px, py, b, l, 70 + 64 * (k / 19) + r() * 36, (r() - 0.5) * 0.08);
      }
      break;
    }
    case PETAL: { // one petal, as wide as the cell is: fine veins fanning out from its foot, a soft fold or two, and a rim that is thin and a little ragged
      const edge = (s: number) => { g.bezierCurveTo(s * 96, -6, s * 128, -96, s * 118, -164); g.bezierCurveTo(s * 108, -226, s * 62, -252, s * 26, -245); };
      const q = g.createLinearGradient(0, 0, 0, -250); q.addColorStop(0, grey(92)); q.addColorStop(0.45, grey(116)); q.addColorStop(0.86, grey(132)); q.addColorStop(1, grey(152)); g.fillStyle = q;
      g.beginPath(); g.moveTo(0, 0); edge(1); g.quadraticCurveTo(0, -236, -26, -245); g.bezierCurveTo(-62, -252, -108, -226, -118, -164); g.bezierCurveTo(-128, -96, -96, -6, 0, 0); g.fill();
      g.globalCompositeOperation = 'source-atop';
      for (let k = 0; k < 4; k++) { const x = (r() - 0.5) * 150, w = 22 + r() * 26, l = g.createLinearGradient(x - w, 0, x + w, 0); l.addColorStop(0, 'rgba(0,0,0,0)'); l.addColorStop(0.45, `rgba(0,0,0,${0.10 + r() * 0.08})`); l.addColorStop(0.62, `rgba(255,255,255,${0.08 + r() * 0.08})`); l.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = l; g.fillRect(x - w, -256, 2 * w, 256); }
      for (let k = -9; k <= 9; k++) { g.strokeStyle = `rgba(0,0,0,${0.05 + r() * 0.06})`; g.lineWidth = 1.4; g.beginPath(); g.moveTo(k * 2, 0); g.quadraticCurveTo(k * 11, -110, k * 13.5 + (r() - 0.5) * 8, -250); g.stroke(); }
      break;
    }
    case PETALS: // open four- and five-petalled flowers in a loose head
      for (let k = 0; k < 15; k++) { const a = k * 2.4, q = Math.sqrt(k / 15) * 88, x = Math.cos(a) * q, y = -126 + Math.sin(a) * q; over(x, y + 6, 34, 0.35); flower(x, y, 27 + r() * 7, 4 + (k & 1), 124 + r() * 40, 88, 0.42); }
      break;
    case POSY: { // bramble: a few flowers open at a time, apart on their stalks, among green buds
      const at = [[-74, -92], [-30, -196], [58, -206], [84, -112], [8, -122], [-86, -168], [36, -52], [92, -174], [-20, -58]];
      for (const [x, y] of at) { g.strokeStyle = 'rgb(28,44,16)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(x * 0.3, y * 0.6, x, y); g.stroke(); }
      at.forEach(([x, y], k) => {
        if (k > 5) { g.fillStyle = 'rgb(38,56,24)'; g.beginPath(); g.ellipse(x, y, 7, 9, 0, 0, 7); g.fill(); return; }
        const a = r() * 6.283, l = 27 + r() * 7, thin = 0.72 + r() * 0.28; // five crinkled petals, each clear of the next, seen a little from the side
        g.save(); g.translate(x, y); g.rotate(r() * 6.283); g.scale(1, thin);
        for (let q = 0; q < 5; q++) { const b = a + q * 1.2566, v = 92 + r() * 58; g.save(); g.rotate(b); const s = g.createLinearGradient(0, 0, 0, -l); s.addColorStop(0, grey(v * 0.62, -0.04)); s.addColorStop(0.5, grey(v)); s.addColorStop(1, grey(v * 1.12)); g.fillStyle = s; g.beginPath(); g.moveTo(0, -4); g.bezierCurveTo(-l * 0.42, -l * 0.35, -l * 0.46, -l * 1.0, -l * 0.05, -l * (0.94 + r() * 0.1)); g.bezierCurveTo(l * 0.44, -l * 1.02, l * 0.42, -l * 0.35, 0, -4); g.fill(); g.restore(); }
        for (let q = 0; q < 26; q++) { const b = r() * 6.283, d = 5 + r() * 8; g.fillStyle = grey(q % 3 ? 74 : 40, 0.22); g.beginPath(); g.arc(Math.cos(b) * d, Math.sin(b) * d, 1.7, 0, 7); g.fill(); }
        g.fillStyle = 'rgb(66,78,34)'; g.beginPath(); g.arc(0, 0, 5.5, 0, 7); g.fill();
        g.restore();
      });
      break;
    }
    case LANCE: leaf(0, 0, 0, 250, 74, 112, 0, 0.5, 1.5); break;
    case TREFOIL: for (const a of [0, 2.09, -2.09]) { leaf(0, -120, a, 104, 56, 108 + r() * 20, 0, 1.0, 0.9); g.save(); g.translate(0, -120); g.rotate(a); g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 8; g.beginPath(); g.moveTo(-26, -48); g.quadraticCurveTo(0, -76, 26, -48); g.stroke(); g.restore(); } break;
    case BRACTS: // paintbrush: ragged bracts like a brush dipped in paint, narrow green ones below
      for (let k = 0; k < 74; k++) { const t = k / 74, y = -20 - t * 128, a = (r() - 0.5) * (1.5 - t * 0.8), l = 74 - t * 6 + r() * 26; over(Math.sin(a) * l * 0.5, y - l * 0.5 + 8, 24, 0.22); leaf((r() - 0.5) * 34 * (1 - t * 0.4), y, a, l, 6 + r() * 4, 84 + r() * 84, 0, 0.92, 0.85); }
      break;
    case LITTER: // what lies under trees: dead leaves every way up, needles and bits of twig
      for (let k = 0; k < 90; k++) twig((r() - 0.5) * 236, -8 - r() * 236, r() * 6.283, 14 + r() * 34, 1.8 + r() * 1.6, 60 + r() * 80);
      for (let k = 0; k < 105; k++) { // (each casts its shade on those below: all of one tone they ran together, and a heap of ovals was one great oak leaf)
        const a = r() * 6.283, q = Math.sqrt(r()) * 104, x = Math.cos(a) * q, y = -126 + Math.sin(a) * q; over(x, y, 24, 0.42); leaf(x, y, r() * 6.283, 22 + r() * 22, 6 + r() * 6, 70 + r() * 165, 0.02 + r() * 0.16, 0.55);
      }
      break;
    case DUFF: // and under brush of dry country: leaves no longer than a fingernail is wide, gone grey, crumbs of bark and thin twigs, thinning out to all sides
      for (let k = 0; k < 46; k++) { const a = r() * 6.283, q = r() * 112; twig(Math.cos(a) * q, -128 + Math.sin(a) * q, r() * 6.283, 10 + r() * 30, 1.2 + r() * 0.9, 60 + r() * 100, 0.06); }
      for (let k = 0; k < 620; k++) { const a = r() * 6.283, q = r() ** 0.8 * 118; leaf(Math.cos(a) * q, -128 + Math.sin(a) * q, r() * 6.283, 6 + r() * 9, 1.5 + r() * 1.5, 56 + r() * 140, r() * 0.12, 0.6); }
      break;
    case KNOT: // rabbitbrush, goldenrod: one round knot of many slim flowers, its foot where its stem ends; each opens in a little star, and their threads stand out all round it
      for (let k = 0; k < 5; k++) { const a = (k / 4 - 0.5) * 1.5 + (r() - 0.5) * 0.2, x = Math.sin(a) * 70, y = -84 - Math.cos(a) * 30; g.strokeStyle = grey(70 + r() * 24); g.lineWidth = 5; g.beginPath(); g.moveTo((r() - 0.5) * 8, -2); g.quadraticCurveTo(x * 0.3, -46, x, y); g.stroke(); }
      over(0, -130, 92, 0.6);
      for (let k = 0; k < 90; k++) { const a = k * 2.4, q = 78 + r() * 34; g.strokeStyle = grey(104 + r() * 90, 0.03); g.lineWidth = 1.8 + r() * 1.4; g.beginPath(); g.moveTo(Math.cos(a) * 60, -140 + Math.sin(a) * 54); g.lineTo(Math.max(-125, Math.min(125, Math.cos(a) * q)), Math.max(-250, -140 + Math.sin(a) * q * 0.92)); g.stroke(); }
      for (let k = 0; k < 150; k++) { // from the rim and the back to the middle in front
        const t = 1 - (k + 0.5) / 150, a = k * 2.4 + r() * 0.5, q = Math.sqrt(t) * (86 + r() * 22), x = Math.cos(a) * q, y = -140 + Math.sin(a) * q * 0.88, v = 52 + (1 - t) * 40 + r() * 112 - Math.sin(a) * t * 38, l = 8 + r() * 7;
        over(x, y + 5, l * 1.7, 0.62);
        for (let i = 0; i < 5; i++) { const b = i * 1.257 + k; g.fillStyle = grey(v * (0.82 + r() * 0.36), 0.04); g.beginPath(); g.ellipse(x + Math.cos(b) * l * 0.6, y + Math.sin(b) * l * 0.6, l * 0.62, l * 0.20, b, 0, 7); g.fill(); }
      }
      break;
    case CHIPS: // chipped wood spread over a bed: dark crumbs and fines first, then splinters with torn ends, most of them short and one in ten as long as a finger, lying every way over one another, thinning out to all sides
      for (let k = 0; k < 900; k++) {
        const w = r() * 6.283, q = Math.sqrt(r()) * 116, l = 0.8 + r() * 2.4;
        g.fillStyle = grey(26 + r() * 44, 0.03); g.save(); g.translate(Math.cos(w) * q, -127 + Math.sin(w) * q); g.rotate(r() * 6.283); g.fillRect(-l, -l * 0.35, l * 2, l * 0.7); g.restore();
      }
      for (let k = 0; k < 300; k++) {
        const w = r() * 6.283, q = Math.sqrt(1 - (k + 0.5) / 300) * 112, l = 1.6 + r() ** 3.2 * 20, half = Math.min(l * (0.25 + r() * 0.5), 0.8 + r() * 3.8), gray = r() < 0.15, v = (gray ? 92 : 46) + r() * (gray ? 50 : 84) + k * 0.08;
        over(Math.cos(w) * q, -127 + Math.sin(w) * q + 2, l * 1.1, 0.42);
        g.save(); g.translate(Math.cos(w) * q, -127 + Math.sin(w) * q); g.rotate(r() * 6.283);
        g.fillStyle = grey(v, gray ? -0.10 : 0.02 + r() * 0.07); g.beginPath(); g.moveTo(-l, -half * r()); g.lineTo(-l * 0.7, -half); g.lineTo(l * 0.8, -half * (0.6 + r() * 0.4)); g.lineTo(l, half * (r() - 0.3)); g.lineTo(l * 0.6, half); g.lineTo(-l * 0.85, half * (0.5 + r() * 0.5)); g.fill();
        g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 0.9; for (const y of [-0.35, 0.1, 0.45]) { g.beginPath(); g.moveTo(-l * 0.85, half * y); g.lineTo(l * 0.8, half * (y + (r() - 0.5) * 0.3)); g.stroke(); }
        g.restore();
      }
      break;
    case BODY: case NET: { // the skin of a bush seen from too far to part its leaves: tuft beside tuft, lit on top and dark between; and the ragged outermost of them to lay over it
      const net = cell === NET, tuft = Array.from({ length: net ? 46 : 104 }, (_, k) => [((k * 0.7549) % 1 - 0.5) * 268 + (r() - 0.5) * 24, -((k * 0.5698) % 1) * 262 + 8 + (r() - 0.5) * 24, 15 + r() * 14, 0.75 + r() * 0.5]).sort((p, q) => p[1] - q[1]);
      if (!net) { g.fillStyle = grey(38); g.fillRect(-CELL / 2, -CELL, CELL, CELL * 1.1); }
      for (const [x, y, q, lit] of tuft) {
        over(x, y + q * 0.7, q * 1.6, 0.78);
        for (let k = 0; k < 30; k++) {
          const t = k / 30, a = (r() - 0.5) * 2.6, l = q * (0.6 + r() * 0.7) * (net ? 1.15 : 1), u = 1 - t;
          leaf(x + Math.sin(a) * q * 0.5 * u, y + q * 0.5 * u - Math.cos(a) * q * 0.2, a, l, 2.2 + r() * 2, lit * (52 + t * 96 + Math.cos(a) * 34 + r() * 34), (r() - 0.4) * 0.10, 0.75, 1);
        }
      }
      break;
    }
    case VINEWALL: case VINENET: { // a stretch of a trained vine's wall, a pace and a quarter of it: leaves as large as a hand, hanging one over the next; and the outermost of them by themselves
      const net = cell === VINENET, n = net ? 250 : 560;
      if (!net) { g.fillStyle = grey(30); g.fillRect(-CELL / 2, -CELL, CELL, CELL * 1.1); }
      const edge = Array.from({ length: 41 }, (_, i) => { const w = (i / 40 - 0.5) * 6.283, q = Math.abs(w); let far = 0.2; for (const [at, l] of [[0, 1], [1.06, 0.9], [2.1, 0.66]]) far = Math.max(far, l * Math.cos(Math.min(1.36, Math.abs(q - at) * 2)) ** 0.72); return [Math.sin(w) * far, -Math.cos(w) * far * 1.05]; });
      for (let k = 0; k < n; k++) {
        const t = k / n, x = (((k * 0.7549) % 1) - 0.5) * 262, y = -((k * 0.5698) % 1) * 258 + 2, s = 10.5 + r() * 5, thin = net && Math.sin(x * 0.05 + 1.3) * Math.sin(y * 0.043) + r() * 0.5 < -0.32, v = (net ? 74 + 100 * r() : 40 + 108 * t + r() * 40) * (0.86 + 0.14 * (-y / 256));
        if (thin) continue;
        over(x, y + s * 0.5, s * 1.35, net ? 0.42 : 0.36);
        g.save(); g.translate(x, y); g.rotate(Math.PI + (r() - 0.5) * 2.6); g.scale(s * (0.55 + r() * 0.45), s);
        g.beginPath(); edge.forEach(([u, w], i) => (i ? g.lineTo(u, w) : g.moveTo(u, w)));
        const q = g.createLinearGradient(-0.9, 0, 0.9, 0), a = 0.80 + r() * 0.2; q.addColorStop(0, grey(v * a, 0.02)); q.addColorStop(0.48, grey(v * a * 1.05, 0.02)); q.addColorStop(0.52, grey(v, 0.02)); q.addColorStop(1, grey(v * 1.12, 0.03)); g.fillStyle = q; g.fill();
        g.strokeStyle = 'rgba(255,255,205,0.22)'; g.lineWidth = 0.09; g.beginPath(); for (const w of [0, 1.06, -1.06]) { g.moveTo(0, 0); g.lineTo(Math.sin(w) * 0.8, -Math.cos(w) * 0.8); } g.stroke();
        g.restore();
      }
      break;
    }
    case STRIP: // the shade under a hedge, on from one piece to the next, breaking up along its sides
      for (let k = 0; k < 1500; k++) {
        const q = gaussed(r) * 52;
        g.fillStyle = grey(118 + r() * 20);
        g.beginPath(); g.ellipse((r() - 0.5) * CELL * 1.08, -126 + q, 11 - Math.min(7, Math.abs(q) * 0.07), 8 - Math.min(5, Math.abs(q) * 0.05), r() * 6.283, 0, 6.283); g.fill();
      }
      break;
    case BERRY: { // one grape: a ball with its bloom on it
      const q = g.createRadialGradient(-34, -168, 6, 0, -126, 122); q.addColorStop(0, grey(196)); q.addColorStop(0.22, grey(150)); q.addColorStop(0.7, grey(112)); q.addColorStop(1, grey(58)); g.fillStyle = q;
      g.beginPath(); g.arc(0, -126, 118, 0, 7); g.fill();
      break;
    }
    case TWIG: { // a bare spray, forking, buds at its joints
      const fork = (x: number, y: number, a: number, len: number, w: number, n: number) => {
        const [ex, ey] = twig(x, y, a, len, w, 96);
        if (n) for (const s of [-1, 0.25, 1]) if (s !== 0.25 || r() < 0.7) fork(x + (ex - x) * (0.55 + r() * 0.45), y + (ey - y) * (0.55 + r() * 0.45), a + s * (0.35 + r() * 0.3), len * (0.6 + r() * 0.2), Math.max(1.9, w * 0.72), n - 1);
      };
      fork(0, 0, 0.05, 96, 4.4, 3); fork(0, 0, -0.45, 84, 3.4, 2);
      break;
    }
    case BLOT: // shade on the ground, breaking up toward its edge
      for (let k = 0; k < 900; k++) {
        const a = r() * 6.283, q = r() ** 0.75 * 118;
        g.fillStyle = grey(118 + r() * 20);
        g.beginPath(); g.ellipse(Math.cos(a) * q, -126 + Math.sin(a) * q, 13 - q * 0.075, 8 - q * 0.04, r() * 6.283, 0, 6.283); g.fill();
      }
      break;
    default: g.fillStyle = 'rgb(128,128,128)'; g.fillRect(-CELL / 2, -CELL, CELL, CELL * 1.1);
  }
}
