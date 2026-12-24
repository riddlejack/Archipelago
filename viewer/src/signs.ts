// Lettering for shop signs. Each name is drawn once on a canvas and kept as distances to the edge of its letters, which
// stay sharp close by, shrink without shimmer, and give outlines, shadows and neon tubes for nothing.
import * as THREE from 'three/webgpu';
import { measure } from './edge-sums';

/** a line of writing: pixels wide and tall, how many are held at a time, and how many pixels round an edge are measured */
export const WIDE = 640, TALL = 80, HELD = 256, REACH = 10;
const PAD = 12, SIZE = 52;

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
const TIDY = /[,.]?\s+(inc|incorporated|llc|l\.l\.c|llp|ltd|limited|pvt|private|pte|pty|plc|corp|co|gmbh|mbh|ohg|kg|gbr|e\.\s?k|ag|ug|b\.?v|n\.?v|bvba|s\.r\.l|srl|s\.\s?p\.\s?a|s\.?a\.?s|s\.n\.c|sarl|s\.\s?a|s\.\s?l\.?u?|ltda|eireli|epp|c\.\s?a|de\s+c\.?\s?v|s\.?\s?de\s+r\.?\s?l|sp\.\s?z\s?o\.?\s?o|spółka\s.*|s\.\s?c|s\.\s?j|a\/s|aps|oy|ab|hf|ehf|slf|sdn\.?\s+bhd|bhd|tbk|kft|d\.o\.o|s\.r\.o|a\.ş|ltd\.?\s+şti|şti|ооо|შპს)\.?$/iu;
/** what a name can't end on, once it is cut: "Müller &", "House of" */
const HANGS = /\s+(&|\+|and|und|et|e|y|i|og|och|en|of|the|de|du|der|la|le|for|by|at)$|[\s&+,;:–—\-/]+$/iu;

/** What a shop would paint over its door of the name the map gives it. */
export function shown(name: string): string {
  let s = name.normalize('NFC').replace(/\s+/g, ' ').replace(/\s*[([].*?[)\]]\s*/g, ' ').trim() || name.trim();
  // a form of company nobody could mean otherwise ends the name, whatever the register writes after it
  const form = s.search(/[,.]?\s(sp\.\s?z\s?o|spółka z|gmbh\b|pvt\.?\s|s\.r\.o\.|d\.o\.o\.|sdn\.?\s+bhd|s\.\s?a\. de c)/i);
  if (form > 2) s = s.slice(0, form);
  for (let i = 0; i < 4; i++) { const t = s.replace(TIDY, '').replace(/\s*[&+,]$/, ''); if (t.length < 3 || t === s) break; s = t; }
  // a name given twice, in two scripts, or with a branch after it, is too long for a board: the first part of it is the name
  if (s.length > 26) s = s.split(/\s+[-–—|•/:]\s+|\s*[|•/]\s*|,\s+/)[0] || s;
  if (s.length > 34) { s = s.slice(0, 34).replace(/\s+\S*$/, ''); for (let i = 0; i < 3; i++) s = s.replace(HANGS, '') || s; }
  return s;
}

/** Added to a shop's number, its name with the letters one under another, each standing upright, as East Asia writes on a tall board. */
export const STACKED = 1 << 20;
const EASTERN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
/** strokes and brackets that lie along the line, whichever way it runs */
const ALONG = /[ー－〜~\-–—―（）()「」『』【】…]/u;

/** The letters of a name for such a board, from the top down; none where it has to stay a line of writing. */
export function stacked(name: string): string[] {
  const s = shown(name);
  if (!EASTERN.test(s)) return [];
  // of a name in parts the first that is written so, without the branch behind it
  const part = s.length > 9 ? s.split(/\s+/).find((q) => EASTERN.test(q) && q.length > 1) ?? s : s, all = [...part.replace(/\s+/g, '')];
  return all.length <= 12 ? all : [];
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
    t.userData.blank = true;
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
    this.slots[k] = { shop, ...(yield* this.write(k, this.names[shop % STACKED] ?? '', FACES[this.faces[shop % STACKED]], shop >= STACKED)), stamp: this.stamp };
    this.of.set(shop, k);
    this.done = true;
  }

  private *write(layer: number, name: string, face: Face, tower: boolean): Generator<void, { used: number; long: number }> {
    if (tower) return yield* this.pile(layer, stacked(name), face);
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
    yield* this.keep(layer, used);
    return { used: used / WIDE, long: (wide + PAD * 2) / TALL };
  }

  /** Letters one under another. The board's writing runs upward, so the last comes first and each lies on its left side here. */
  private *pile(layer: number, all: string[], face: Face): Generator<void, { used: number; long: number }> {
    const g = this.g, tall = TALL - PAD * 2, step = tall * 1.04, wide = Math.max(8, all.length * step), narrow = Math.min(1, (WIDE - PAD * 2) / wide), used = Math.ceil(wide * narrow + PAD * 2);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, WIDE, TALL);
    g.font = face.font;
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#000';
    all.forEach((c, i) => {
      const m = g.measureText(c), l = m.actualBoundingBoxLeft, r = m.actualBoundingBoxRight, up = m.actualBoundingBoxAscent, down = m.actualBoundingBoxDescent, k = Math.min(1.1, tall / Math.max(SIZE * 0.92, l + r, up + down)), x = PAD + (all.length - i - 0.5) * step * narrow;
      g.setTransform(narrow, 0, 0, 1, x, TALL / 2);
      g.rotate(ALONG.test(c) ? Math.PI : Math.PI / 2);
      g.scale(k, k);
      g.fillText(c, (l - r) / 2, (up - down) / 2);
    });
    yield;
    yield* this.keep(layer, used);
    return { used: used / WIDE, long: (wide + PAD * 2) / TALL };
  }

  /** What is on the canvas, as how far each spot is from the rim of a letter, into a layer of the texture. */
  private *keep(layer: number, used: number): Generator<void, void> {
    const d = yield* measure(this.g.getImageData(0, 0, used, TALL).data, used, TALL, REACH), out = this.texture.image.data as Uint8Array, at = layer * WIDE * TALL;
    out.fill(0, at, at + WIDE * TALL);
    for (let y = 0; y < TALL; y++) out.set(d.subarray((TALL - 1 - y) * used, (TALL - y) * used), at + y * WIDE);
    this.texture.addLayerUpdate(layer);
    this.texture.needsUpdate = true;
  }
}
