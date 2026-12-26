// TREES THE PHOTO DOESN'T HAVE. Most trees of a rough copy stand where the map has a wood, a park or a row of them, and one that happens to stand before the lens hides the very
// view that the photo is laid on. The photo knows better: where it shows no leaf in the place of a crown, that tree isn't there.
import type { Trees } from '../../../viewer/src/trees';
import { axes, type Camera } from './view';

const COLS = 48, FAR = 70;
/** What a tree's crown looks like in a photo, more or less: greener than blue and hardly less than red, or too dark to tell. */
const leafy = (r: number, g: number, b: number): boolean => (g > 1.12 * b && g > 0.9 * r) || r + g + b < 66;

/** Takes the trees out of the copy that the photo shows not to be there. `c`: the photo's camera, in the copy's own meters. */
export function prune(trees: Trees, image: HTMLImageElement, c: Camera): number {
  const aspect = image.naturalWidth / image.naturalHeight, w = COLS, h = Math.max(1, Math.round(COLS / aspect)), canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) return 0;
  g.imageSmoothingQuality = 'high';
  g.drawImage(image, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data, A = axes(c), t = Math.tan((c.vfov * Math.PI) / 360), ways: number[] = [];
  let color = 0, blue = 0;
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
    const u = (((i + 0.5) / w) * 2 - 1) * t * aspect, v = (1 - ((j + 0.5) / h) * 2) * t, R = px[4 * k], G = px[4 * k + 1], B = px[4 * k + 2];
    for (let q = 0; q < 3; q++) ways.push(A[6 + q] + u * A[q] + v * A[3 + q]);
    color += (Math.max(R, G, B) - Math.min(R, G, B)) / (w * h);
    if (B >= R) blue += 1 / (w * h);
  }
  // (black and white, or brown all over like an old print: there only what is as bright as the sky is surely no leaf)
  const plain = color < 2 || blue < 0.01, leaf = Array.from({ length: w * h }, (_, k) => { const [R, G, B] = px.subarray(4 * k); return plain ? R + G + B < 510 : leafy(R, G, B); });
  return trees.fell(c.x, c.z, FAR, (x, y, z, high, broad) => {
    // (under a crown one sees the twigs that hang out of its round, and a few of them are enough to hide a tower)
    const over = Math.hypot(x - c.x, z - c.z) < 1.5 * broad, wide = over ? 1.3 * broad : broad, deep = (over ? 0.5 : 0.38) * high;
    // an egg for the crown, and each spot of the photo looks whether it would see it
    const mx = (x - c.x) / wide, my = (y + 0.62 * high - c.y) / deep, mz = (z - c.z) / wide, m = mx * mx + my * my + mz * mz;
    let all = 0, green = 0;
    for (let k = 0; k < leaf.length; k++) {
      const a = ways[3 * k] / wide, b = ways[3 * k + 1] / deep, d = ways[3 * k + 2] / wide, n = a * a + b * b + d * d, s = a * mx + b * my + d * mz;
      if (m > 1 && (s <= 0 || s * s < n * (m - 1))) continue;
      all++;
      if (leaf[k]) green++;
    }
    return all > (over ? 0 : 0.01) * leaf.length && green < 0.3 * all;
  });
}
