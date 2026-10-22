// The ground's edge at the Wyoming room's foot (wyend, October 21, 2026). The room ends on its colophon, on the page's
// plain olive under the ground (_Colophon.astro), and the ground used to stop there on one horizontal line: the strips'
// last row, and the ending's picture laid over the ground's last window (lab/_wyoming-room-ending.ts) riding up over the
// olive. Now the ground ends the way ground does: over its last few hundred pixels the sage thins into the olive in
// patches, a shrub's size and larger, irregular across the width, more olive and fewer patches of sage the lower they
// stand, until the last row is all olive.
//
// It is one canvas drawn once, laid on the page over the ground's last FADE px (it moves with the page; nothing is
// placed from the scroll), above the strips and the ending's picture and under the rail and the site bar: olive with a
// coverage that is a field of noise (value noise in four octaves, its x stretched as the ground's view foreshortens its
// y) cut by a level that rises from nothing at the edge's top to everything at the ground's foot, each patch's rim
// soft over a few pixels. Drawn at half the CSS px and laid at full size (the rims are soft, so nothing is lost).
// The noise is seeded, so the edge is the same on every visit.
//
// `inkEdge`: where the rail's lines take the light ink on the way down the edge (_page.ts footInk): the first row
// where the olive covers OLIVE_INK of the rail's words' column. ?wyedge=old: no edge (the straight line, as before).

/** the page's plain olive (_Wyoming.astro, html and body) */
const OLIVE: [number, number, number] = [111, 106, 85];
/** the share of the rail's words' column the olive must cover before its lines take the light ink */
const OLIVE_INK = 0.7;

export interface Edge {
  el: HTMLCanvasElement;
  /** document px: the edge's top and the ground's foot */
  top: number;
  foot: number;
  /** document px: the first row where the olive covers OLIVE_INK of the words' column */
  inkEdge: number;
  /** the olive's coverage at document y (0 over the sage, 1 at the foot), averaged over [x0, x1) CSS px */
  cover: (y: number, x0?: number, x1?: number) => number;
  remove: () => void;
}

/** a lattice value in [0, 1) */
const hash = (x: number, y: number, s: number): number => {
  let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
const fade = (t: number): number => t * t * (3 - 2 * t);
function vnoise(x: number, y: number, s: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), fx = fade(x - ix), fy = fade(y - iy);
  const a = hash(ix, iy, s), b = hash(ix + 1, iy, s), c = hash(ix, iy + 1, s), d = hash(ix + 1, iy + 1, s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
/** wavelengths in CSS px (a shrub's crown is 60 to 150 px across at the room's 100 px a metre) and their weights */
const OCTAVES: [number, number][] = [[300, 0.42], [150, 0.28], [70, 0.19], [34, 0.11]];
/** x is stretched: the ground is seen at a slant, so a patch is wider than it is tall */
const SX = 1.45;

export function mountEdge(o: { foot: number; width: number; height: number; words?: { left: number; right: number }; parent: HTMLElement; before?: Node | null }): Edge {
  const FADE = Math.round(Math.min(400, Math.max(220, 0.32 * o.height)));
  const top = o.foot - FADE;
  const R = 0.5; // canvas px per CSS px
  const cw = Math.max(1, Math.round(o.width * R)), ch = Math.max(1, Math.round(FADE * R));
  // the noise, then its ranks (so the olive's share of a row is the level, whatever the noise's spread)
  const n = new Float32Array(cw * ch);
  for (let j = 0; j < ch; j++) {
    const y = j / R;
    for (let i = 0; i < cw; i++) {
      const x = i / R;
      // a slow warp, so the patches do not line up on the lattice
      const wx = x + 60 * (vnoise(x / 420, y / 420, 91) - 0.5), wy = y + 60 * (vnoise(x / 420 + 7.3, y / 420, 92) - 0.5);
      let v = 0;
      for (let k = 0; k < OCTAVES.length; k++) { const [L, a] = OCTAVES[k]; v += a * vnoise(wx / (L * SX), wy / L, k + 1); }
      n[j * cw + i] = v;
    }
  }
  const sorted = Float32Array.from(n).sort();
  const rank = (v: number): number => {
    let lo = 0, hi = sorted.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < v) lo = m + 1; else hi = m; }
    return lo / (sorted.length - 1);
  };
  // the level at each row: from below every patch at the edge's top to above every patch at the foot (eased, so the
  // first patches of olive are few and small and the last of the sage are few and small)
  const W2 = 0.07; // half the rim's width, in ranks
  const level = (t: number): number => -W2 + (1 + 2 * W2) * (t * t * (3 - 2 * t) * 0.65 + t * 0.35);
  const cv = document.createElement('canvas');
  cv.width = cw; cv.height = ch;
  const g = cv.getContext('2d');
  const alpha = new Float32Array(cw * ch);
  if (g) {
    const img = g.createImageData(cw, ch), d = img.data;
    for (let j = 0; j < ch; j++) {
      const c = level((j + 0.5) / ch);
      for (let i = 0; i < cw; i++) {
        const p = j * cw + i;
        const a = Math.min(1, Math.max(0, (c - rank(n[p])) / (2 * W2) + 0.5));
        alpha[p] = a;
        d[p * 4] = OLIVE[0]; d[p * 4 + 1] = OLIVE[1]; d[p * 4 + 2] = OLIVE[2]; d[p * 4 + 3] = Math.round(a * 255);
      }
    }
    // the foot's own row all olive, whatever the rounding
    for (let i = 0; i < cw; i++) d[((ch - 1) * cw + i) * 4 + 3] = 255;
    g.putImageData(img, 0, 0);
  }
  cv.setAttribute('aria-hidden', 'true');
  cv.id = 'wy-edge';
  cv.style.cssText = `position:absolute;left:0;top:${top}px;width:100%;height:${FADE}px;display:block;pointer-events:none;z-index:2`;
  o.parent.insertBefore(cv, o.before ?? null);
  const cover = (y: number, x0 = 0, x1 = o.width): number => {
    if (y < top) return 0;
    if (y >= o.foot) return 1;
    const j = Math.min(ch - 1, Math.floor((y - top) * R));
    const i0 = Math.max(0, Math.floor(x0 * R)), i1 = Math.min(cw, Math.max(i0 + 1, Math.ceil(x1 * R)));
    let s = 0;
    for (let i = i0; i < i1; i++) s += alpha[j * cw + i];
    return s / (i1 - i0);
  };
  let inkEdge = o.foot;
  const wl = o.words?.left ?? 0, wr = o.words?.right ?? o.width;
  for (let j = 0; j < ch; j++) if (cover(top + j / R, wl, wr) >= OLIVE_INK) { inkEdge = Math.round(top + j / R); break; }
  const edge: Edge = { el: cv, top, foot: o.foot, inkEdge, cover, remove: () => cv.remove() };
  Object.assign(window as unknown as Record<string, unknown>, { __wyEdge: { top, foot: o.foot, fade: FADE, inkEdge, cover } });
  return edge;
}
