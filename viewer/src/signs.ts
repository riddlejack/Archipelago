// Lettering for shop signs. Each name is drawn once on a canvas and kept as distances to the edge of its letters, which
// stay sharp close by, shrink without shimmer, and give outlines, shadows and neon tubes for nothing.
import * as THREE from 'three/webgpu';

/** a line of writing: pixels wide and tall, how many are held at a time, and how many pixels round an edge are measured */
export const WIDE = 640, TALL = 80, HELD = 256, REACH = 10;
const PAD = 12, SIZE = 52;

/** Distance to the edge of what is painted, inside counted up from the middle and outside down, from a picture's alpha.
 *  Exact Euclidean distances by lower envelopes (Felzenszwalb and Huttenlocher), a half covered pixel counting as half inside. */
export function distances(rgba: Uint8ClampedArray, w: number, h: number, reach: number): Uint8Array {
  const steps = measure(rgba, w, h, reach);
  for (;;) { const s = steps.next(); if (s.done) return s.value; }
}
/** The same a step at a time, for between frames. */
function* measure(rgba: Uint8ClampedArray, w: number, h: number, reach: number): Generator<void, Uint8Array> {
  const out = new Float32Array(w * h), inn = new Float32Array(w * h), m = Math.max(w, h), f = new Float32Array(m), z = new Float32Array(m + 1), v = new Uint16Array(m), BIG = 1e6;
  for (let i = 0; i < w * h; i++) {
    const a = rgba[i * 4 + 3] / 255;
    out[i] = a >= 0.999 ? 0 : a <= 0.001 ? BIG : Math.max(0, 0.5 - a) ** 2;
    inn[i] = a >= 0.999 ? BIG : a <= 0.001 ? 0 : Math.max(0, a - 0.5) ** 2;
  }
  const line = (g: Float32Array, at: number, step: number, n: number): void => {
    let k = 0;
    v[0] = 0; z[0] = -BIG * 9; z[1] = BIG * 9;
    for (let q = 0; q < n; q++) f[q] = g[at + q * step];
    for (let q = 1; q < n; q++) {
      let s: number;
      do { const r = v[k]; s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
      v[++k] = q; z[k] = s; z[k + 1] = BIG * 9;
    }
    for (let q = 0, j = 0; q < n; q++) { while (z[j + 1] < q) j++; const r = v[j]; g[at + q * step] = f[r] + (q - r) * (q - r); }
  };
  for (const g of [out, inn]) {
    for (let x = 0; x < w; x++) { line(g, x, w, h); if (x % 160 === 159) yield; }
    yield;
    for (let y = 0; y < h; y++) { line(g, y * w, 1, w); if (y % 24 === 23) yield; }
    yield;
  }
  const d = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) d[i] = Math.max(0, Math.min(255, Math.round(127.5 + ((Math.sqrt(inn[i]) - Math.sqrt(out[i])) / reach) * 127.5)));
  return d;
}

interface Face { font: string; caps: boolean; space: number }
/** Ways of lettering a shop. Every list ends in a family each system has; scripts a font lacks come from whatever has them. */
export const FACES: Face[] = [
  { font: `700 ${SIZE}px "Helvetica Neue", Helvetica, Arial, "Noto Sans", sans-serif`, caps: false, space: 0 },
  { font: `800 ${SIZE}px "Arial Narrow", "Roboto Condensed", "Avenir Next Condensed", Inter, "Noto Sans", sans-serif`, caps: true, space: 0.02 },
  { font: `700 ${SIZE}px Georgia, "Times New Roman", "Noto Serif", serif`, caps: false, space: 0 },
  { font: `400 ${SIZE}px "Bodoni 72", Didot, "Playfair Display", Baskerville, "Times New Roman", serif`, caps: true, space: 0.14 },
  { font: `italic 700 ${SIZE}px "Snell Roundhand", "Brush Script MT", "Segoe Script", Georgia, "Noto Serif", serif`, caps: false, space: 0 },
  { font: `700 ${SIZE}px Rockwell, "Roboto Slab", "Courier 10 Pitch", Cambria, Georgia, serif`, caps: true, space: 0.03 },
  { font: `400 ${SIZE}px Futura, "Century Gothic", Avenir, "Segoe UI", "Noto Sans", sans-serif`, caps: true, space: 0.18 },
];
/** scripts whose letters come apart: two cases, and nothing joined */
const LOOSE = /^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Common}\p{Script=Inherited}]*$/u;
const TIDY = /[,.]?\s+(inc|llc|l\.l\.c|ltd|corp|co|gmbh|s\.r\.l|srl|sarl|s\.a|ооо|შპს)\.?$/iu;

/** What a shop would paint over its door of the name the map gives it. */
export function shown(name: string): string {
  let s = name.normalize('NFC').replace(/\s+/g, ' ').replace(/\s*[([].*?[)\]]\s*/g, ' ').trim() || name.trim();
  s = s.replace(TIDY, '').replace(TIDY, '');
  // a name given twice, in two scripts, or with a branch after it, is too long for a board: the first part of it is the name
  if (s.length > 26) s = s.split(/\s+[-–—|•/:]\s+|\s*[|•/]\s*|,\s+/)[0] || s;
  if (s.length > 34) s = s.slice(0, 34).replace(/\s+\S*$/, '');
  return s;
}

interface Slot { shop: number; used: number; /** width over height, as it should look */ long: number; stamp: number }

/** The names in use near the eye. */
export class Lettering {
  readonly texture: THREE.DataArrayTexture;
  private readonly slots: Slot[] = [];
  private readonly of = new Map<number, number>();
  private readonly wanted = new Map<number, number>();
  private readonly cv = new OffscreenCanvas(WIDE, TALL);
  private readonly g = this.cv.getContext('2d', { willReadFrequently: true })!;
  private stamp = 0;

  /** `names[i]` is how shop i is written, `faces[i]` in which of FACES */
  constructor(private readonly names: (string | null)[], private readonly faces: Uint8Array) {
    const layers = Math.max(1, Math.min(HELD, names.length)), t = (this.texture = new THREE.DataArrayTexture(new Uint8Array(WIDE * TALL * layers), WIDE, TALL, layers));
    t.format = THREE.RedFormat;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
  }

  /** Where a name is, asked for each time what is near has changed; null until it has been drawn. `far` says which to draw first. */
  begin(): void { this.stamp++; this.wanted.clear(); }
  find(shop: number, far: number): { layer: number; used: number; long: number } | null {
    const k = this.of.get(shop);
    if (k === undefined) { this.wanted.set(shop, Math.min(far, this.wanted.get(shop) ?? 1e9)); return null; }
    this.slots[k].stamp = this.stamp;
    return { layer: k, used: this.slots[k].used, long: this.slots[k].long };
  }
  get waiting(): number { return this.wanted.size + (this.job ? 1 : 0); }

  /** Draw the nearest of the names still wanted, all of it or one step. False when there is nothing to do, or no room. */
  next(whole: boolean): boolean {
    for (;;) {
      this.job ??= this.draw();
      if (this.job.next().done) { this.job = null; return !!this.done; }
      if (!whole) return true;
    }
  }
  private job: Generator<void, void> | null = null;
  private done = false;

  private *draw(): Generator<void, void> {
    this.done = false;
    let shop = -1, best = 1e9;
    for (const [s, d] of this.wanted) if (d < best) { best = d; shop = s; }
    if (shop < 0) return;
    this.wanted.delete(shop);
    let k = this.slots.length;
    if (k >= this.texture.image.depth) {
      k = -1;
      for (let i = 0, old = this.stamp; i < this.slots.length; i++) if (this.slots[i].stamp < old) { old = this.slots[i].stamp; k = i; }
      if (k < 0) { this.wanted.clear(); return; }
      this.of.delete(this.slots[k].shop);
      this.slots[k].shop = -1;
    } else this.slots.push({ shop: -1, used: 0, long: 1, stamp: this.stamp });
    this.slots[k] = { shop, ...(yield* this.write(k, this.names[shop] ?? '', FACES[this.faces[shop]])), stamp: this.stamp };
    this.of.set(shop, k);
    this.done = true;
  }

  private *write(layer: number, name: string, face: Face): Generator<void, { used: number; long: number }> {
    const g = this.g, loose = LOOSE.test(name), s = face.caps && loose ? name.toUpperCase() : name;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, WIDE, TALL);
    g.font = face.font;
    if ('letterSpacing' in g) g.letterSpacing = `${loose ? face.space * SIZE : 0}px`;
    g.textBaseline = 'alphabetic';
    const m = g.measureText(s), l = m.actualBoundingBoxLeft, r = m.actualBoundingBoxRight, up = Math.max(m.actualBoundingBoxAscent, SIZE * 0.6), down = Math.max(0, m.actualBoundingBoxDescent);
    // all of it goes in, whatever its marks reach to, and in the middle by its capitals
    const fit = Math.min(1.1, (TALL - PAD * 2) / (up + down)), wide = Math.max(8, (l + r) * fit), narrow = Math.min(1, (WIDE - PAD * 2) / wide), used = Math.ceil(wide * narrow + PAD * 2);
    g.setTransform(fit * narrow, 0, 0, fit, PAD + l * fit * narrow, PAD + up * fit + (TALL - PAD * 2 - (up + down) * fit) / 2);
    g.fillStyle = '#000';
    g.fillText(s, 0, 0);
    yield;
    const d = yield* measure(g.getImageData(0, 0, used, TALL).data, used, TALL, REACH), out = this.texture.image.data as Uint8Array, at = layer * WIDE * TALL;
    out.fill(0, at, at + WIDE * TALL);
    for (let y = 0; y < TALL; y++) out.set(d.subarray((TALL - 1 - y) * used, (TALL - y) * used), at + y * WIDE);
    this.texture.addLayerUpdate(layer);
    this.texture.needsUpdate = true;
    return { used: used / WIDE, long: (wide + PAD * 2) / TALL };
  }
}
