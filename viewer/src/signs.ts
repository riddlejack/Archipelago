// Lettering for shop signs. Each name is drawn once on a canvas and kept as distances to the edge of its letters, which
// stay sharp close by, shrink without shimmer, and give outlines, shadows and neon tubes for nothing.
import * as THREE from 'three/webgpu';
import { aside } from './aside';
import { distances } from './edge-sums';

/** a line of writing: pixels wide and tall, how many are held at a time, and how many pixels round an edge are measured */
export const WIDE = 640, TALL = 80, HELD = 256, REACH = 10;
const PAD = 12, SIZE = 52;
/** loads of names that are worked out aside at a time; a load is one name, or one for each LONG milliseconds between frames, up to MANY:
 *  a page that is busy without a pause hands its workers something only between two frames */
const AWAY = 8, LONG = 100, MANY = 12;
/** milliseconds without a frame that asks for names, after which they go on without one */
const APART = 40;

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
const HANGS = /\s+(&|\+|and|und|et|e|y|i|og|och|en|of|the|de|du|der|la|le|for|by|at|per|pour|für|para|di|da|dei|del|della|con|avec|mit|with|a|in)$|[\s&+,;:–—\-/]+$/iu;

/** What a shop would paint over its door of the name the map gives it. */
export function shown(name: string): string {
  let s = name.normalize('NFC').replace(/\s+/g, ' ').replace(/\s*[([].*?[)\]]\s*/g, ' ').trim() || name.trim();
  // a form of company nobody could mean otherwise ends the name, whatever the register writes after it
  const form = s.search(/[,.]?\s(sp\.\s?z\s?o|spółka z|gmbh\b|pvt\.?\s|s\.r\.o\.|d\.o\.o\.|sdn\.?\s+bhd|s\.\s?a\. de c)/i);
  if (form > 2) s = s.slice(0, form);
  for (let i = 0; i < 4; i++) { const t = s.replace(TIDY, '').replace(/\s*[&+,]$/, ''); if (t.length < 3 || t === s) break; s = t; }
  // a name given twice, in two scripts, or with a branch after it, is too long for a board: the first part of it is the name
  if (s.length > 26) s = s.split(/\s+[-–—|•/:]\s+|\s*[|•/]\s*|,\s+/)[0] || s;
  // (what it deals in goes before the name is cut in the middle of it: "Fratelli Rigacci Articoli per")
  if (s.length > 26) { const t = s.replace(/\s+(articoli|prodotti|accessori|vendita|servizi|assistenza|articles|produits|accessoires|vente|artículos|productos|accesorios|venta|servicios|artigos|produtos|vendas|artikel|zubehör|vertrieb|supplies|products|accessories|services)\s.*$/iu, ''); if (t.length > 3) s = t; }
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
/** a name on the canvas: the layer it goes to, its pixels, how many of them wide */
interface Written { shop: number; layer: number; wide: number; long: number; rgba: Uint8ClampedArray }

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
    if (k === undefined) { if (!this.coming.has(shop)) this.wanted.set(shop, Math.min(far, this.wanted.get(shop) ?? 1e9)); return null; }
    this.slots[k].stamp = this.stamp;
    return { layer: k, used: this.slots[k].used, long: this.slots[k].long };
  }
  /** names drawn since they were last looked at, and how many are still to come */
  fresh = 0;
  get waiting(): number { return this.wanted.size + this.coming.size; }

  /** Draw the nearest of the names still wanted. False when there is nothing to do, or no room. */
  next(): boolean {
    const w = this.write();
    if (w) this.keep(w, distances(w.rgba, w.wide, TALL, REACH));
    return !!w;
  }

  /** The same, but its distances are worked out aside (aside.ts), and it is there some frames later. Where frames are far apart,
   *  as while a place opens, each name that comes back sends the next: the page has nothing to do between them. */
  send(gap = 0): boolean {
    this.sent = performance.now();
    this.load = Math.max(1, Math.min(MANY, Math.floor(gap / LONG)));
    return this.away();
  }
  private sent = 0;
  private load = 1;
  private loads = 0;
  private away(): boolean {
    const all: Written[] = [];
    while (this.loads < AWAY && all.length < this.load) { const w = this.write(); if (!w) break; all.push(w); this.coming.add(w.shop); }
    if (!all.length) return false;
    this.loads++;
    const side = Math.max(...all.map((w) => w.wide)); // (one under another on a sheet)
    void aside('letterEdges', { words: all.map((w, i) => ({ rgba: w.rgba, x: 0, y: i * TALL, w: w.wide, h: TALL })), side, high: TALL * all.length, reach: REACH }, all.map((w) => w.rgba.buffer as ArrayBuffer))
      .then((d) => all.forEach((w, i) => this.keep(w, d.subarray(i * TALL * side), side)), () => { for (const w of all) this.slots[w.layer].stamp = -1; }) // (they are asked for again when what is near has changed)
      .finally(() => { this.loads--; for (const w of all) this.coming.delete(w.shop); if (performance.now() - this.sent > APART) this.away(); });
    return true;
  }
  private readonly coming = new Set<number>();

  /** Write the nearest name on the canvas, and find it a place: one that nobody has, or the one that was needed least lately. */
  private write(): Written | null {
    let shop = -1, best = 1e9;
    for (const [s, d] of this.wanted) if (d < best) { best = d; shop = s; }
    if (shop < 0) return null;
    this.wanted.delete(shop);
    let k = this.slots.length;
    if (k >= this.texture.image.depth) {
      k = -1;
      for (let i = 0, old = this.stamp; i < this.slots.length; i++) if (this.slots[i].stamp < old) { old = this.slots[i].stamp; k = i; }
      if (k < 0) { this.wanted.clear(); return null; }
      this.of.delete(this.slots[k].shop);
    }
    this.slots[k] = { shop: -1, used: 0, long: 1, stamp: Infinity }; // (nobody else's until the name is in it)
    const name = this.names[shop % STACKED] ?? '', face = FACES[this.faces[shop % STACKED]], { used, long } = shop >= STACKED ? this.pile(stacked(name), face) : this.line(name, face);
    return { shop, layer: k, wide: used, long, rgba: this.g.getImageData(0, 0, used, TALL).data };
  }

  /** How far each spot is from the rim of a letter, into a layer of the texture. `side`: how long the rows of `d` are. */
  private keep({ shop, layer, wide, long }: Written, d: Uint8Array, side = wide): void {
    const out = this.texture.image.data as Uint8Array, at = layer * WIDE * TALL;
    out.fill(0, at, at + WIDE * TALL);
    for (let y = 0; y < TALL; y++) out.set(d.subarray((TALL - 1 - y) * side, (TALL - 1 - y) * side + wide), at + y * WIDE);
    this.texture.addLayerUpdate(layer);
    this.texture.needsUpdate = true;
    this.slots[layer] = { shop, used: wide / WIDE, long, stamp: this.stamp };
    this.of.set(shop, layer);
    this.fresh++;
  }

  private line(name: string, face: Face): { used: number; long: number } {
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
    return { used, long: (wide + PAD * 2) / TALL };
  }

  /** Letters one under another. The board's writing runs upward, so the last comes first and each lies on its left side here. */
  private pile(all: string[], face: Face): { used: number; long: number } {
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
    return { used, long: (wide + PAD * 2) / TALL };
  }
}
