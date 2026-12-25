// One picture for every sign in the world, and one of the words on them. Faces are asked for while signs are being put up and
// drawn once at the end, so the picture is no bigger than what the place needs.
import * as THREE from 'three/webgpu';
import { faceOf, type Face, type Outline } from './sign-faces';
import type { Side } from './roadside-look';
import { measure, write, type Hand } from './sign-letters';
import { aside, later } from './aside';

/** pixels tall a capital is in the words, and pixels round each that hold the way to its edge */
export const CAP = 36, PAD = 9;
export const REACH = 7;
export interface Spot { x: number; y: number; w: number; h: number }
export interface Board { spot: Spot; out: Outline; /** metres */ w: number; h: number }
export interface Word { spot: Spot; /** metres long for each metre of its capitals */ long: number }

const SIDE = 2048;
/** Set boxes in rows, tallest first. */
function pack(boxes: Spot[], wide: number, gap: number): number {
  let x = gap, y = gap, row = 0;
  for (const b of [...boxes].sort((p, q) => q.h - p.h || q.w - p.w)) {
    if (x + b.w + gap > wide) { x = gap; y += row + gap; row = 0; }
    b.x = x; b.y = y; x += b.w + gap; row = Math.max(row, b.h);
  }
  return y + row + gap;
}
const whole = (n: number): number => Math.ceil(Math.max(64, n) / 64) * 64;

/** The picture in a data URL. */
const bitmap = (uri: string): Promise<ImageBitmap> => createImageBitmap(new Blob([Uint8Array.from(atob(uri.slice(uri.indexOf(',') + 1)), (c) => c.charCodeAt(0))], { type: uri.slice(5, uri.indexOf(';')) }));

export class SignAtlas {
  private readonly boards = new Map<string, Board & { face: Face }>();
  private readonly words = new Map<string, Word & { text: string; hand: Hand }>();
  private readonly pen = new OffscreenCanvas(8, 8).getContext('2d')!;
  faces!: THREE.Texture;
  letters!: THREE.Texture;
  readonly size: { faces: [number, number]; letters: [number, number] } = { faces: [1, 1], letters: [1, 1] };
  /** bytes held by both, their smaller copies counted */
  bytes = 0;
  constructor(readonly side: Side) {}

  board(name: string): Board {
    let b = this.boards.get(name);
    if (!b) { const face = faceOf(name, this.side); this.boards.set(name, (b = { face, out: face.out, w: face.w / 100, h: face.h / 100, spot: { x: 0, y: 0, w: Math.round(face.w * face.px), h: Math.round(face.h * face.px) } })); }
    return b;
  }
  /** A board whose face was cut out of a photo, so many metres broad and high. */
  picture(name: string, uri: string, out: Outline, w: number, h: number, wide: number): Board {
    const px = wide / (w * 100), face: Face = { out, w: w * 100, h: h * 100, px, ground: '#8a8d90', draw: () => undefined, picture: uri };
    const b = { face, out, w, h, spot: { x: 0, y: 0, w: Math.round(wide), h: Math.round(h * 100 * px) } };
    this.boards.set(name, b);
    return b;
  }
  /** Words of one line, kept as distances to their edges: any colour, and sharp from a hand's breadth off. */
  word(text: string, hand: Hand = {}): Word {
    const k = `${text}|${hand.bold}|${hand.narrow}`;
    let w = this.words.get(k);
    if (!w) { const long = measure(this.pen, text, CAP, hand); this.words.set(k, (w = { text, hand, long: long / CAP, spot: { x: 0, y: 0, w: Math.min(SIDE - 32, Math.ceil(long + PAD * 2)), h: CAP + PAD * 2 + 10 } })); }
    return w;
  }

  /** Draw all that was asked for. */
  make(): void {
    const boards = [...this.boards.values()], GAP = 12;
    const area = boards.reduce((s, b) => s + (b.spot.w + GAP) * (b.spot.h + GAP), 0), W = area > 1.4e6 ? SIDE : 1024, H = Math.min(4096, whole(pack(boards.map((b) => b.spot), W, GAP)));
    const cv = new OffscreenCanvas(W, H), g = cv.getContext('2d')!;
    g.fillStyle = '#808080';
    g.fillRect(0, 0, W, H);
    for (const { face, spot } of boards) {
      g.save();
      g.beginPath(); g.rect(spot.x - GAP / 2, spot.y - GAP / 2, spot.w + GAP, spot.h + GAP); g.clip(); // its ground runs on past its edge, for the smaller copies
      g.translate(spot.x, spot.y);
      g.fillStyle = face.ground; g.fillRect(-GAP, -GAP, spot.w + GAP * 2, spot.h + GAP * 2);
      g.scale(face.px, face.px);
      face.draw(g, face.w, face.h);
      g.restore();
    }
    const t = (this.faces = new THREE.CanvasTexture(cv as unknown as HTMLCanvasElement));
    t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 16;
    this.size.faces = [W, H];
    for (const { face, spot } of boards) if (face.picture) later(bitmap(face.picture).then((p) => {
      g.drawImage(p, spot.x - GAP / 2, spot.y - GAP / 2, spot.w + GAP, spot.h + GAP); // (its edge runs on past the board's, as the others' ground does)
      g.drawImage(p, spot.x, spot.y, spot.w, spot.h);
      p.close(); t.needsUpdate = true;
    }));
    this.bytes = (W * H * 4 * 4) / 3;

    // the letters are drawn here, and how far each point lies from their edge is worked out aside: the first picture waits for it
    const h = whole(pack([...this.words.values()].map((w) => w.spot), SIDE, 2)), words = [...this.words.values()].map(({ text, hand, spot: { x, y, w: a, h: b } }) => {
      const c = new OffscreenCanvas(a, b).getContext('2d', { willReadFrequently: true })!;
      c.fillStyle = '#000';
      write(c, text, a / 2, PAD + CAP, CAP, hand, a - PAD * 2);
      return { rgba: c.getImageData(0, 0, a, b).data, x, y, w: a, h: b };
    });
    const l = (this.letters = new THREE.DataTexture(new Uint8Array(SIDE * h), SIDE, h, THREE.RedFormat));
    later(aside('letterEdges', { words, side: SIDE, high: h, reach: REACH }).then((px) => { l.image.data = px; l.needsUpdate = true; }), true);
    l.minFilter = THREE.LinearMipmapLinearFilter; l.magFilter = THREE.LinearFilter; l.generateMipmaps = true; l.anisotropy = 8; l.unpackAlignment = 1;
    this.size.letters = [SIDE, h];
    this.bytes += (SIDE * h * 4) / 3;
  }
}
