// The Wyoming world's plants (_world.ts): what each of the atlas's cut-outs says about how it stands (read from its
// alpha), and from that how often it is planted in the valley and on the plane. Nothing here names a sprite: the
// atlas is re-cut and grows, and is read as it comes. (The bench's crowns are measured in _world-bench.ts. The drawn
// bunchgrass of the second round is gone: nothing on the bench is drawn.)

export interface Shape {
  /** how wide the plant is just above its foot, as a share of its widest row: a trunk is under 0.25 */
  stem: number;
  /** how far its mass stands off its foot, in widths (signed) */
  lean: number;
  /** its foot is cut flat by its rectangle (what stood in front of it in the photograph is gone) */
  cut: boolean;
  /** where a plant whose own foot is hidden can stand: the lowest row still most of its width (the row's y and its
   *  middle and width, as shares of the rectangle). What hangs below that row was only ever seen through a gap. */
  baseY: number;
  baseX: number;
  baseW: number;
}

/** Read a sprite's stance from the atlas's alpha (a small copy of the image: `px` RGBA, `cw` wide, `k` its scale). */
export function shapeOf(px: Uint8ClampedArray | undefined, cw: number, ch: number, k: number, rect: [number, number, number, number], foot: [number, number]): Shape {
  const [x, y, w, h] = rect;
  const none: Shape = { stem: 0.6, lean: 0, cut: false, baseY: (foot[1] - y) / h, baseX: (foot[0] - x) / w, baseW: 0.5 };
  if (!px) return none;
  const x0 = Math.max(0, Math.floor(x * k));
  const x1 = Math.min(cw, Math.ceil((x + w) * k));
  const y0 = Math.max(0, Math.floor(y * k));
  const yf = Math.min(ch, Math.max(y0 + 1, Math.round(foot[1] * k)));
  let widest = 0;
  let widestAt = 0;
  let sum = 0;
  let sx = 0;
  const rows: number[] = [];
  const mids: number[] = [];
  for (let yy = y0; yy < yf; yy++) {
    let n = 0;
    let rx = 0;
    for (let xx = x0; xx < x1; xx++) {
      if (px[(yy * cw + xx) * 4 + 3] > 96) {
        n++;
        rx += xx;
      }
    }
    rows.push(n);
    mids.push(n ? rx / n : 0);
    sum += n;
    sx += rx;
    if (n > widest) {
      widest = n;
      widestAt = rows.length - 1;
    }
  }
  if (!widest || !sum) return none;
  const low = Math.max(1, Math.round(rows.length * 0.2));
  let stem = 0;
  for (let i = rows.length - low; i < rows.length; i++) stem += rows[i];
  stem /= low * widest;
  const lean = (sx / sum - foot[0] * k) / Math.max(1, w * k);
  const last = rows[rows.length - 1] / widest;
  const edge = (foot[0] - x) / w;
  // the lowest row, below the widest, that is still over half as wide
  let base = rows.length - 1;
  for (let i = widestAt; i < rows.length; i++) {
    if (rows[i] < 0.55 * widest) {
      base = Math.max(widestAt, i - 1);
      break;
    }
  }
  return {
    stem,
    lean,
    cut: last > 0.42 || edge < 0.07 || edge > 0.93,
    baseY: Math.min(1, Math.max(0.3, (y0 + base + 1) / k / h - y / h)),
    baseX: Math.min(0.9, Math.max(0.1, (mids[base] / k - x) / w)),
    baseW: rows[base] / Math.max(1, w * k),
  };
}

/** A sprite's planting weight, from its shape (no sprite is named anywhere: the atlas is read as it comes). `hidden`: its own foot is not in the cut-out (a
 *  mass of brush seen over what stood in front of it), so its lower outline says nothing about a trunk or a lean. */
export function weightOf(shape: Shape, wM: number, hM: number, hidden: boolean): number {
  // tall and narrow reads as a sapling among mounds
  const tall = Math.min(1, Math.max(0, (hM / Math.max(wM, 0.05) - 1.15) / 0.5));
  if (hidden) return 1 - 0.6 * tall;
  const s = Math.min(1, Math.max(0, (shape.stem - 0.14) / 0.3));
  const l = Math.min(1, Math.max(0, (Math.abs(shape.lean) - 0.12) / 0.16));
  return Math.max(0.04, (0.12 + 0.88 * s * s) * (1 - 0.9 * l) * (1 - 0.6 * tall));
}
