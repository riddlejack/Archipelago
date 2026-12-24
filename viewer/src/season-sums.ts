// The picture from above as it would be in another month: grass withers and greens, woods turn and stand bare. Runs in a worker (aside.ts).

/** How far each has gone since the picture was taken, -1 to 1: wild grass and lawns toward straw, woods toward autumn and toward bare twigs (as many of them as drop their leaves). */
export interface Turn { wild: number; lawn: number; autumn: number; bare: number }

// the classes of ground it touches (photocopy/surface.py)
const GRASS = 1, FOREST = 2, FIELD = 8, SCRUB = 10, PITCH = 13;
type C3 = [number, number, number];
/** a hue as light as 1 */
const pure = (r: number, g: number, b: number): C3 => { const l = 0.3 * r + 0.6 * g + 0.1 * b; return [r / l, g / l, b / l]; };
const STRAW = pure(0.40, 0.31, 0.185), GREEN = pure(0.62, 1, 0.30), LEAF = pure(0.68, 1, 0.34), TWIGS = pure(0.150, 0.125, 0.100), RUST = pure(0.27, 0.15, 0.045);

/** how much of the ground under leaves takes their colour (photocopy/plants.py, `grow`) */
const LEAVES = 0.55;

const LINEAR = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const CODED = Uint8ClampedArray.from({ length: 4097 }, (_, i) => { const v = i / 4096; return Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255); });

/** One colour (linear) of one class of ground, turned. `cut`: somebody mows it. */
export function turnedColour(c: C3, kind: number, cut: boolean, by: Turn): C3 {
  const lum = 0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2], to = (hue: C3, light: number, much: number): C3 => c.map((v, i) => v + (hue[i] * light - v) * much) as C3;
  if (kind === FOREST) {
    // crowns that have lost their leaves show the twigs and the ground between, and are paler for it
    if (by.bare > 0.02) return to(TWIGS, Math.min(0.13, lum * 1.6 + 0.02), by.bare * 0.9);
    if (by.bare < -0.02) return to(LEAF, Math.max(0.028, lum * 0.6), -by.bare * 0.85);
    if (by.autumn > 0.02) return to(RUST, Math.min(0.12, lum * 1.35 + 0.01), by.autumn * 0.7);
    return by.autumn < -0.02 ? to(LEAF, lum * 0.75, -by.autumn * 0.8) : c;
  }
  const t = kind === PITCH || (cut && kind === GRASS) ? by.lawn * 0.8 : kind === GRASS || kind === FIELD || kind === SCRUB ? by.wild * (kind === GRASS ? 1 : 0.7) : 0;
  if (Math.abs(t) < 0.02 || (kind === FIELD && c[1] < c[0] * 0.85)) return c; // (dug earth has no seasons)
  const green = Math.min(1, Math.max(0, (c[1] / Math.max(c[0], 1e-3) - 0.85) / 0.4));
  return t > 0 ? to(STRAW, Math.min(0.2, lum * 1.75 + 0.01), t * (0.3 + 0.7 * green)) : to(GREEN, Math.min(0.085, Math.max(0.045, lum * 0.66)), -t);
}

/** What more is known of the near ring. `cut`: which of its squares somebody mows. `leaves`: what lies under its trees (plant-leaves.ts), how much of that the picture has in it, and how much there is to be. */
export interface Yard { cut: { marks: Uint8Array; n: number; mark: number } | null; leaves: { bytes: Uint8Array; n: number; was: number; now: number } | null }

export function turnedPicture({ image, classes, n, by, yard }: { image: ImageBitmap; classes: Uint8Array; n: number; by: Turn; yard: Yard | null }): ImageBitmap {
  const { cut = null, leaves = null } = yard ?? {};
  const { width: w, height: h } = image, cv = new OffscreenCanvas(w, h), g = cv.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(image, 0, 0);
  const d = g.getImageData(0, 0, w, h), p = d.data, c: C3 = [0, 0, 0];
  for (let y = 0; y < h; y++) {
    const row = Math.floor(((y + 0.5) / h) * n) * n, mown = cut ? Math.floor(((y + 0.5) / h) * cut.n) * cut.n : 0, strewn = leaves ? Math.floor(((y + 0.5) / h) * leaves.n) * leaves.n : 0;
    for (let x = 0; x < w; x++) {
      const kind = classes[row + Math.floor(((x + 0.5) / w) * n)], leaf = leaves ? (strewn + Math.floor(((x + 0.5) / w) * leaves.n)) * 4 : 0, lies = leaves && kind !== FOREST ? (leaves.bytes[leaf + 3] / 255) * LEAVES : 0;
      if (!lies && kind !== GRASS && kind !== FOREST && kind !== FIELD && kind !== SCRUB && kind !== PITCH) continue;
      const o = (y * w + x) * 4;
      c[0] = LINEAR[p[o]]; c[1] = LINEAR[p[o + 1]]; c[2] = LINEAR[p[o + 2]];
      const fell = leaves ? lies * leaves.was : 0; // the leaves off, the ground turned, and the leaves on again
      if (lies) for (let i = 0; i < 3; i++) c[i] = Math.max(0.004, (c[i] - fell * 0.8 * LINEAR[leaves!.bytes[leaf + i]]) / (1 - fell));
      const q = turnedColour(c, kind, !!cut && cut.marks[mown + Math.floor(((x + 0.5) / w) * cut.n)] === cut.mark, by);
      if (lies) for (let i = 0; i < 3; i++) q[i] += lies * leaves!.now * (0.8 * LINEAR[leaves!.bytes[leaf + i]] - q[i]);
      if (q !== c || lies) for (let i = 0; i < 3; i++) p[o + i] = CODED[Math.min(4096, Math.max(0, Math.round(q[i] * 4096)))];
    }
  }
  g.putImageData(d, 0, 0);
  return cv.transferToImageBitmap();
}
