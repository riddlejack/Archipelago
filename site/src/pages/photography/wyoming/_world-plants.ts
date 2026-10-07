// The Wyoming world's plants (_world.ts): which of the atlas's sprites are planted how often, what each one's
// cut-out says about how it stands, and the dry bunchgrass, which is drawn here (the atlas of October 7 names no
// grass): a sheet of bunches painted once, blade by blade (thin tapered blades, one to two device px wide at the
// foot on a 2x screen, 15 to 45 CSS px tall), in the dry grass tones the atlas measured from Jack's frames. Nothing
// here is a photograph and nothing is flipped; the sheet is uploaded beside the atlas, in one texture.

/** How often a sprite is planted, against an ordinary rounded sage (1). The atlas was being re-cut while this was
 *  written and ids were reused for different cut-outs, so an entry is keyed by the id AND the cut-out's size
 *  ("id@WxH", atlas px): it applies only to the cut I looked at. Anything not named here gets its weight from its
 *  own shape (shapeOf, weightOf), so a re-cut atlas needs no entry. Trunked, tree-like and leaning plants are rare on
 *  the flat. */
export const SPRITE_WEIGHT: Record<string, number> = {
  // the cut of October 7, about 1 pm (13 sprites, 3852x928)
  '8670-01@747x293': 0.3, // a long row of rabbitbrush in full yellow flower: once in a while
  '8659-03@279x343': 0.5, // dark, twiggy, cut close
  // the cut of October 7, morning (30 sprites, 3944x740)
  '8050-01@306x433': 0.06, // a leaning branch
  '8319-01@308x416': 0.1, // a rabbitbrush thrown hard over
  '8666-02@349x337': 0.05, // a wind-cut trunk under a flat crown
  '8047-01@363x324': 0.12, // a small tree: one trunk, a round crown
  '8314-02@122x190': 0.1, // the same, smaller
  '8314-03@115x131': 0.15,
  '8666-01@623x487': 0.45, // big, open, twiggy
  '8047-02@323x302': 0.45,
  '8314-08@290x322': 0.55,
};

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

/** A sprite's planting weight: its entry above, or from its shape. `hidden`: its own foot is not in the cut-out (a
 *  mass of brush seen over what stood in front of it), so its lower outline says nothing about a trunk or a lean. */
export function weightOf(id: string, rect: [number, number, number, number], shape: Shape, wM: number, hM: number, hidden: boolean): number {
  const named = SPRITE_WEIGHT[`${id}@${rect[2]}x${rect[3]}`];
  if (named !== undefined) return named;
  // tall and narrow reads as a sapling among mounds
  const tall = Math.min(1, Math.max(0, (hM / Math.max(wM, 0.05) - 1.15) / 0.5));
  if (hidden) return 1 - 0.6 * tall;
  const s = Math.min(1, Math.max(0, (shape.stem - 0.14) / 0.3));
  const l = Math.min(1, Math.max(0, (Math.abs(shape.lean) - 0.12) / 0.16));
  return Math.max(0.04, (0.12 + 0.88 * s * s) * (1 - 0.9 * l) * (1 - 0.6 * tall));
}

export interface TuftCell {
  /** its rectangle on the sheet, texels */
  rect: [number, number, number, number];
  /** the rectangle's size on the ground, metres */
  w: number;
  h: number;
  /** its foot in the rectangle, as shares */
  foot: [number, number];
  /** 0 a low basal tuft, 1 a taller bunch with seed stalks */
  tall: number;
  mean: [number, number, number];
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** texels to a cell of the sheet, its cells per row, and the cell's size on the ground, m (so a texel is 0.84 of a
 *  device px on a 2x screen at PX_PER_M 87) */
export const TUFT_PX = 128;
const TUFT_COLS = 12;
const TUFT_ROWS = 2;
const TUFT_M = 0.62;

/**
 * Paint the sheet of dry bunchgrass: TUFT_COLS bunches of blades, TUFT_COLS with a few seed stalks standing over
 * them. `straw` is the atlas's dry grass (display RGB, 0..255, any order); `green` the sage's own grey green, for the
 * few blades still alive.
 */
export function paintTufts(straw: number[][], green: number[]): { canvas: HTMLCanvasElement; cells: TuftCell[] } {
  const canvas = document.createElement('canvas');
  canvas.width = TUFT_COLS * TUFT_PX;
  canvas.height = TUFT_ROWS * TUFT_PX;
  const c = canvas.getContext('2d')!;
  const lum = (v: number[]) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  const list = (straw.length ? straw : [[150, 134, 96]]).slice().sort((a, b) => lum(a) - lum(b));
  const at = (t: number): number[] => {
    const x = Math.min(1, Math.max(0, t)) * (list.length - 1);
    const i = Math.floor(x);
    const j = Math.min(list.length - 1, i + 1);
    return list[i].map((v, q) => v + (list[j][q] - v) * (x - i));
  };
  // a blade in the sun is the palest of the measured tones, lifted a little (the list's means hold the bunches' own
  // shade); the ones behind are the list's middle; the heart of a bunch its darkest
  const sun = at(1).map((v, i) => Math.min(255, v * [1.2, 1.18, 1.1][i] + 6));
  const css = (v: number[], k = 1) => `rgb(${v.map((x) => Math.round(Math.min(255, Math.max(0, x * k)))).join(',')})`;
  const mixc = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
  const cells: TuftCell[] = [];
  /** one tapered blade: a quadratic from its foot, w0 texels wide there, a point at its tip */
  const blade = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, w0: number, fill: string) => {
    const N = 7;
    const L: [number, number][] = [];
    const R: [number, number][] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const px = (1 - t) * (1 - t) * x0 + 2 * t * (1 - t) * x1 + t * t * x2;
      const py = (1 - t) * (1 - t) * y0 + 2 * t * (1 - t) * y1 + t * t * y2;
      const dx = 2 * (1 - t) * (x1 - x0) + 2 * t * (x2 - x1);
      const dy = 2 * (1 - t) * (y1 - y0) + 2 * t * (y2 - y1);
      const dl = Math.hypot(dx, dy) || 1;
      const hw = 0.5 * w0 * (1 - 0.82 * t) + 0.12;
      L.push([px - (dy / dl) * hw, py + (dx / dl) * hw]);
      R.push([px + (dy / dl) * hw, py - (dx / dl) * hw]);
    }
    c.fillStyle = fill;
    c.beginPath();
    c.moveTo(L[0][0], L[0][1]);
    for (let i = 1; i <= N; i++) c.lineTo(L[i][0], L[i][1]);
    for (let i = N; i >= 0; i--) c.lineTo(R[i][0], R[i][1]);
    c.closePath();
    c.fill();
  };
  for (let row = 0; row < TUFT_ROWS; row++) {
    for (let col = 0; col < TUFT_COLS; col++) {
      const r = rng(1009 * (row * TUFT_COLS + col) + 77);
      const ox = col * TUFT_PX;
      const oy = row * TUFT_PX;
      const tall = row === 1;
      const footY = TUFT_PX - 5;
      const cx = TUFT_PX / 2 + (r() - 0.5) * 6;
      c.save();
      c.beginPath();
      c.rect(ox + 1, oy + 1, TUFT_PX - 2, TUFT_PX - 2);
      c.clip();
      c.translate(ox, oy);
      // a tuft is a few bunches standing together, each with its own lean: nothing radiates from one point
      const bunches = 2 + Math.floor(r() * 3);
      const strokes: { z: number; draw: () => void }[] = [];
      for (let k = 0; k < bunches; k++) {
        const kx = cx + (r() - 0.5) * 40;
        const ky = footY - r() * 4;
        const comb = (r() - 0.5) * 0.3;
        const fan = 0.16 + r() * 0.16;
        const spread = 3 + r() * 5;
        // the bunch's own height: its longest blades 15 to 45 CSS px (36 to 107 texels)
        const kh = 46 + r() * 60;
        // its heart is in its own shade: a soft dark at the foot, under the blades
        const heart = c.createRadialGradient(kx, ky, 0.5, kx, ky, spread * 2);
        const dk = at(0).map((v) => Math.round(v * 0.7)).join(',');
        heart.addColorStop(0, `rgba(${dk},0.55)`);
        heart.addColorStop(1, `rgba(${dk},0)`);
        c.fillStyle = heart;
        c.save();
        c.translate(0, ky);
        c.scale(1, 0.5);
        c.translate(0, -ky);
        c.fillRect(kx - 26, ky - 26, 52, 52);
        c.restore();
        const blades = 9 + Math.floor(r() * 8);
        for (let b = 0; b < blades; b++) {
          const u = (r() + r() + r()) / 1.5 - 1; // about -1..1, mostly near 0
          const bx = kx + u * spread;
          const by = ky - r() * 3;
          const seedStalk = tall && b < 2;
          const th = u * fan + comb + (r() - 0.5) * 0.26;
          const len = seedStalk ? Math.min(118, kh * (1.05 + 0.25 * r())) : kh * (0.4 + 0.6 * r()) * (1 - 0.2 * Math.abs(u));
          // a blade stands, then its tip falls outward a little
          const droop = seedStalk ? (r() - 0.5) * 0.24 : Math.sign(th || 1) * (0.04 + r() * r() * 0.55) + (r() - 0.5) * 0.25;
          const p1x = bx + Math.sin(th) * len * 0.6;
          const p1y = by - Math.cos(th) * len * 0.6;
          const p2x = bx + Math.sin(th + droop) * len;
          const p2y = by - Math.cos(th + droop) * len * (1 - 0.3 * Math.abs(droop));
          const shade = r();
          const pick = r();
          const depth = r();
          let base = pick < 0.1 ? mixc(green, at(0.6), 0.45) : pick < 0.5 ? mixc(at(0.7), sun, 0.5) : sun;
          base = mixc(at(0.25), base, 0.5 + 0.5 * depth);
          const fill = css(base, 0.92 + 0.14 * shade);
          const w0 = seedStalk ? 1.5 : 1.35 + r() * 0.95;
          strokes.push({
            z: depth + (seedStalk ? 0.2 : 0),
            draw: () => {
              blade(bx, by, p1x, p1y, p2x, p2y, w0, fill);
              if (seedStalk) {
                // a seed head: the last of the stalk, a little thicker and paler
                c.strokeStyle = css(mixc(sun, [214, 198, 160], 0.4), 0.95 + 0.08 * shade);
                c.lineWidth = 1.6;
                c.lineCap = 'round';
                c.beginPath();
                const t = 0.86 + 0.05 * shade;
                c.moveTo((1 - t) * (1 - t) * bx + 2 * t * (1 - t) * p1x + t * t * p2x, (1 - t) * (1 - t) * by + 2 * t * (1 - t) * p1y + t * t * p2y);
                c.lineTo(p2x, p2y);
                c.stroke();
              }
            },
          });
        }
      }
      strokes.sort((a, b2) => a.z - b2.z);
      for (const s of strokes) s.draw();
      c.restore();
      cells.push({ rect: [ox, oy, TUFT_PX, TUFT_PX], w: TUFT_M, h: TUFT_M, foot: [cx / TUFT_PX, footY / TUFT_PX], tall: tall ? 1 : 0, mean: mixc(at(0.7), sun, 0.5).map((v) => v / 255) as [number, number, number] });
    }
  }
  return { canvas, cells };
}
