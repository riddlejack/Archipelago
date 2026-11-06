// The ground's edge at the Wyoming room's foot (wyend, October 21-22, 2026). The room ends on its colophon, on the
// page's plain olive under the ground (_Colophon.astro), and the ground used to stop there on one horizontal line: the
// strips' last row, and the ending's picture laid over the ground's last window (lab/_wyoming-room-ending.ts) riding up
// over the olive. Now the ground ends the way ground does at evening: over its last few hundred pixels the sage goes
// into the olive as into a low haze, unevenly across the width, frayed where it meets the sage, more olive the lower
// it stands, until the last row is all olive.
//
// It is one canvas drawn once, laid on the page over the ground's last FADE px (it moves with the page; nothing is
// placed from the scroll), above the strips and the ending's picture and under the rail and the site bar: olive whose
// cover at each point is the row's place t (0 at the edge's top, 1 at the foot) against a field of noise: value noise
// in five octaves (a slow warp, so nothing lines up on the lattice; its x stretched, as the ground's view foreshortens
// its y), ranked so its values are spread evenly. Cover = smoothstep(0.05, 0.95, t (1 + S) - S n): the top row has
// none anywhere and the foot all of it, and between them each column goes into the olive at its own depth, with
// wisps where the fine octaves cut across. Drawn at half the CSS px and laid at full size (it is soft, nothing is
// lost). The noise is seeded, so the edge is the same on every visit.
//
// The first version (40ef7fe3) cut the olive into the ground by the same noise with a rim a few pixels wide: at 1:1 it
// read as flat olive lakes with coastlines, the shrubs sliced through, and over the ending's picture (the sage seen
// toward the range) as water. ?wyedge=lakes: that version.
//
// `inkEdge`: where the rail's lines take the light ink on the way down the edge (_page.ts footInk): the first row
// where the olive covers OLIVE_INK of the rail's words' column (0.7: over the riders' pale track, rgb ~215 160 105,
// that is where the ground under the words reaches relative luminance 0.2, between the dark ink's 4.5:1 floor, 0.24,
// and the light's, 0.17). ?wyedge=old: no edge (the straight line, as before).

import { frameRGB } from './_ink';

/** the page's plain ground, the frame's colour (_Wyoming.astro --wy-frame, html and body; it was the olive) */
const OLIVE: [number, number, number] = typeof document === 'undefined' ? [96, 110, 87] : frameRGB();
/** the share of the rail's words' column the olive must cover before its lines take the light ink */
const OLIVE_INK = 0.7;
/** (site-cta) how far past the ground's foot the canvas's olive reaches, CSS px */
const FOOT_OVER = 6;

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
const smoothstep = (a: number, b: number, v: number): number => fade(Math.min(1, Math.max(0, (v - a) / (b - a))));

interface Look {
  /** wavelengths in CSS px and their weights */
  octaves: [number, number][];
  /** the noise's reach in the row's place (S above) */
  spread: number;
  /** the cover's ramp in that place: below lo none, above hi all */
  lo: number; hi: number;
  /** the edge's height: this share of the window, within [min, max] CSS px */
  k: number; min: number; max: number;
  warp: number;
}
/** the haze (the default) */
const HAZE: Look = { octaves: [[240, 0.34], [110, 0.25], [50, 0.18], [22, 0.12], [9, 0.11]], spread: 0.7, lo: 0.05, hi: 0.95, k: 0.34, min: 240, max: 460, warp: 50 };
/** 40ef7fe3's lakes (?wyedge=lakes): each row's olive share is its level, the rim a few pixels wide */
const LAKES: Look = { octaves: [[300, 0.42], [150, 0.28], [70, 0.19], [34, 0.11]], spread: 0, lo: 0, hi: 0, k: 0.32, min: 220, max: 400, warp: 60 };
/** x is stretched: the ground is seen at a slant, so a patch is wider than it is tall */
const SX = 1.45;

export function mountEdge(o: { foot: number; width: number; height: number; words?: { left: number; right: number }; parent: HTMLElement; before?: Node | null; look?: string | null }): Edge {
  const t0 = performance.now();
  const lakes = o.look === 'lakes';
  const L = lakes ? LAKES : HAZE;
  const FADE = Math.round(Math.min(L.max, Math.max(L.min, L.k * o.height)));
  const top = o.foot - FADE;
  const R = 0.5; // canvas px per CSS px
  const cw = Math.max(1, Math.round(o.width * R)), ch = Math.max(1, Math.round(FADE * R));
  // the noise, then its ranks (so its values are spread evenly, whatever the octaves' sum does): a histogram's
  const n = new Float32Array(cw * ch);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < ch; j++) {
    const y = j / R;
    for (let i = 0; i < cw; i++) {
      const x = i / R;
      const wx = x + L.warp * (vnoise(x / 420, y / 420, 91) - 0.5), wy = y + L.warp * (vnoise(x / 420 + 7.3, y / 420, 92) - 0.5);
      let v = 0;
      for (let k = 0; k < L.octaves.length; k++) { const [w, a] = L.octaves[k]; v += a * vnoise(wx / (w * SX), wy / w, k + 1); }
      n[j * cw + i] = v;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  const BINS = 4096, cdf = new Float32Array(BINS + 1), span = hi - lo || 1;
  for (let p = 0; p < n.length; p++) cdf[1 + Math.min(BINS - 1, Math.floor(((n[p] - lo) / span) * BINS))]++;
  for (let b = 1; b <= BINS; b++) cdf[b] += cdf[b - 1];
  const rank = (v: number): number => { const f = ((v - lo) / span) * BINS, b = Math.min(BINS - 1, Math.floor(f)); return (cdf[b] + (cdf[b + 1] - cdf[b]) * (f - b)) / n.length; };
  // 40ef7fe3's level (?wyedge=lakes): from below every patch at the edge's top to above every patch at the foot
  const W2 = 0.07;
  const level = (t: number): number => -W2 + (1 + 2 * W2) * (fade(t) * 0.65 + t * 0.35);
  const cv = document.createElement('canvas');
  cv.width = cw; cv.height = ch;
  const g = cv.getContext('2d');
  const alpha = new Float32Array(cw * ch);
  if (g) {
    const img = g.createImageData(cw, ch), d = img.data;
    for (let j = 0; j < ch; j++) {
      const t = (j + 0.5) / ch, c = level(t);
      for (let i = 0; i < cw; i++) {
        const p = j * cw + i, r = rank(n[p]);
        const a = lakes ? Math.min(1, Math.max(0, (c - r) / (2 * W2) + 0.5)) : smoothstep(L.lo, L.hi, t * (1 + L.spread) - L.spread * r);
        alpha[p] = a;
        d[p * 4] = OLIVE[0]; d[p * 4 + 1] = OLIVE[1]; d[p * 4 + 2] = OLIVE[2]; d[p * 4 + 3] = Math.round(a * 255);
      }
    }
    // the foot's own row all olive, whatever the rounding
    for (let i = 0; i < cw; i++) { d[((ch - 1) * cw + i) * 4 + 3] = 255; alpha[(ch - 1) * cw + i] = 1; }
    g.putImageData(img, 0, 0);
  }
  cv.setAttribute('aria-hidden', 'true');
  cv.id = 'wy-edge';
  // (site-cta, November 6, 2026) THE FOOT OVERLAPS. The ending's picture (lab/_wyoming-room-ending.ts: the recorded
  // turn, or the live one) and the ground's strips end on the same row as this canvas's foot, the ground's foot, so a
  // disagreement of a device pixel or two (the film's composited layer snapped apart from the page's, or the rows
  // under the foot moved a pixel after it was measured) left the picture's last rows uncovered on the olive: on his
  // laptop a dashed dark-and-gold hairline full width at y ~20,700 (the proxy; his "There's a clear line dividing the
  // campfire.", 2026-10-29-wyoming-room-review:13, of an earlier seam). The canvas now reaches FOOT_OVER px past the
  // foot in the olive itself (the page's own colour, so nothing is seen there), and whatever ends at the foot ends
  // under it, for any recording. ?wycta=old: the canvas ending at the foot, as before.
  const over = new URLSearchParams(location.search).get('wycta') === 'old' ? 0 : FOOT_OVER;
  if (over > 0 && g) { const tail = document.createElement('canvas'); tail.width = cw; tail.height = ch; tail.getContext('2d')?.drawImage(cv, 0, 0); cv.height = ch + Math.ceil(over * R); g.drawImage(tail, 0, 0); g.fillStyle = `rgb(${OLIVE.join(',')})`; g.fillRect(0, ch, cw, cv.height - ch); }
  cv.style.cssText = `position:absolute;left:0;top:${top}px;width:100%;height:${FADE + (over > 0 ? cv.height / R - ch / R : 0)}px;display:block;pointer-events:none;z-index:2`;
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
  Object.assign(window as unknown as Record<string, unknown>, { __wyEdge: { top, foot: o.foot, fade: FADE, inkEdge, cover, look: lakes ? 'lakes' : 'haze', ms: Math.round(performance.now() - t0) } });
  return edge;
}
