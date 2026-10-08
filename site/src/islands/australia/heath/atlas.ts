// The heath's leaves, drawn once at load on a canvas: for each kind a sprig (a twig and its leaves, for the cards
// near the camera) and a cluster (many smaller sprigs in a clump, for the cards in the middle distance). The colour
// channels hold each leaf's own lightness and tint as factors about grey (128 is the plant's colour as it is), the
// alpha its outline; three's mipmaps carry them to any distance. Nothing photographed: shapes from the plants'
// descriptions (VicFlora): Olearia axillaris narrow grey leaves with white-felted undersides; Rhagodia candolleana's
// broad, mealy, often hastate leaves; Alyxia buxifolia's small thick oval leaves in threes; Leucopogon parviflorus's
// small narrow crowded leaves; Leucophyta brownii's tangle of white woolly stems; Carpobrotus rossii's fleshy
// three-sided fingers, reddening; the slump's broad dark leaves; dead grey twigs.
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, ClampToEdgeWrapping } from 'three/webgpu';
import { KIND } from './field';

export const TILE = 256;
export const COLS = 4;
/** tile index of a kind's sprig (near) and cluster (middle distance) */
export const tileOf = (kind: number, cluster: boolean): number => (ORDER.indexOf(kind) < 0 ? 0 : ORDER.indexOf(kind)) * 2 + (cluster ? 1 : 0);
const ORDER: number[] = [KIND.OLEARIA, KIND.RHAGODIA, KIND.ALYXIA, KIND.LEUCOPOGON, KIND.CUSHION, KIND.MAT, KIND.SLUMP, KIND.DEAD];

interface Spec {
  /** leaf length and width as shares of the tile, angle from the stem (radians), spacing along the stem (share) */
  len: number;
  wid: number;
  angle: number;
  spacing: number;
  branches: number;
  stem: number;
  /** leaves per node (Alyxia's whorls of three) */
  whorl: number;
  /** a share of leaves shown pale (undersides), and a share reddened */
  pale: number;
  red: number;
  /** leaf shape: 0 lanceolate, 1 broad, 2 finger, 3 wire, 4 bare twig */
  shape: number;
}
const SPECS: Record<number, Spec> = {
  [KIND.OLEARIA]: { len: 0.13, wid: 0.032, angle: 0.75, spacing: 0.04, branches: 3, stem: 0.008, whorl: 1, pale: 0.12, red: 0, shape: 0 },
  [KIND.RHAGODIA]: { len: 0.1, wid: 0.06, angle: 1.0, spacing: 0.05, branches: 3, stem: 0.008, whorl: 1, pale: 0.08, red: 0, shape: 1 },
  [KIND.ALYXIA]: { len: 0.075, wid: 0.045, angle: 1.1, spacing: 0.04, branches: 4, stem: 0.008, whorl: 3, pale: 0.05, red: 0, shape: 1 },
  [KIND.LEUCOPOGON]: { len: 0.07, wid: 0.022, angle: 0.6, spacing: 0.025, branches: 4, stem: 0.006, whorl: 1, pale: 0.1, red: 0, shape: 0 },
  [KIND.CUSHION]: { len: 0.0, wid: 0.0, angle: 0, spacing: 0, branches: 0, stem: 0.007, whorl: 0, pale: 0, red: 0, shape: 3 },
  [KIND.MAT]: { len: 0.2, wid: 0.045, angle: 0.45, spacing: 0.08, branches: 2, stem: 0.012, whorl: 2, pale: 0, red: 0.12, shape: 2 },
  [KIND.SLUMP]: { len: 0.14, wid: 0.05, angle: 0.85, spacing: 0.05, branches: 3, stem: 0.009, whorl: 1, pale: 0.08, red: 0, shape: 1 },
  [KIND.DEAD]: { len: 0.0, wid: 0.0, angle: 0, spacing: 0, branches: 5, stem: 0.008, whorl: 0, pale: 0, red: 0, shape: 4 },
};

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const grey = (f: number, r = 1, g = 1, b = 1): string => {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(128 * v)));
  return `rgb(${c(f * r)},${c(f * g)},${c(f * b)})`;
};

/** One leaf: base at (x, y), pointing along angle a (canvas radians, 0 = right), length L and width W in px. */
function leaf(g: CanvasRenderingContext2D, x: number, y: number, a: number, L: number, W: number, shape: number, fill: string, rib: string | null): void {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.beginPath();
  if (shape === 2) {
    // a fleshy finger: round-ended, nearly parallel-sided
    g.moveTo(0, -W * 0.35);
    g.lineTo(L * 0.85, -W * 0.5);
    g.quadraticCurveTo(L * 1.05, 0, L * 0.85, W * 0.5);
    g.lineTo(0, W * 0.35);
    g.closePath();
  } else if (shape === 1) {
    // broad: widest below the middle, a blunt tip
    g.moveTo(0, 0);
    g.bezierCurveTo(L * 0.15, -W * 0.75, L * 0.7, -W * 0.6, L, 0);
    g.bezierCurveTo(L * 0.7, W * 0.6, L * 0.15, W * 0.75, 0, 0);
  } else {
    // lanceolate: narrow, pointed
    g.moveTo(0, 0);
    g.bezierCurveTo(L * 0.25, -W * 0.6, L * 0.65, -W * 0.5, L, 0);
    g.bezierCurveTo(L * 0.65, W * 0.5, L * 0.25, W * 0.6, 0, 0);
  }
  g.fillStyle = fill;
  g.fill();
  if (rib && W > 4) {
    g.beginPath();
    g.moveTo(L * 0.05, 0);
    g.lineTo(L * 0.85, 0);
    g.strokeStyle = rib;
    g.lineWidth = Math.max(0.8, W * 0.08);
    g.stroke();
  }
  g.restore();
}

/** A twig from (x, y) along angle a for length len px, leaves along it, side twigs off it. */
function twig(g: CanvasRenderingContext2D, x: number, y: number, a: number, len: number, s: Spec, scale: number, depth: number, r: () => number): void {
  const bend = (r() - 0.5) * 0.6;
  const steps = 12;
  const pts: [number, number, number][] = [];
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const aa = a + bend * t;
    const px = x + Math.cos(a) * len * t + Math.cos(aa + 1.5708) * bend * len * 0.15 * t * t;
    const py = y + Math.sin(a) * len * t + Math.sin(aa + 1.5708) * bend * len * 0.15 * t * t;
    pts.push([px, py, aa]);
  }
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (const p of pts) g.lineTo(p[0], p[1]);
  g.strokeStyle = s.shape === 4 ? grey(0.95, 1.02, 1, 0.96) : grey(0.62, 1.12, 0.95, 0.8);
  g.lineWidth = Math.max(1, s.stem * TILE * scale * (depth === 0 ? 1 : 0.7));
  g.lineCap = 'round';
  g.stroke();
  // side twigs
  if (depth === 0) {
    for (let b = 0; b < s.branches; b++) {
      const t = 0.2 + 0.55 * r();
      const p = pts[Math.round(t * steps)];
      const side = b % 2 === 0 ? 1 : -1;
      twig(g, p[0], p[1], p[2] + side * (0.45 + 0.4 * r()), len * (0.35 + 0.3 * r()) * (1 - t * 0.4), s, scale, 1, r);
    }
  }
  if (s.shape === 4) return;
  // leaves along it, alternating, smaller toward the tip; a back layer first, darker (leaves seen through the
  // spray, in its own shade), then the front, lighter toward the tip of the twig
  const L = s.len * TILE * scale;
  const W = s.wid * TILE * scale;
  const sp = s.spacing * TILE * scale;
  for (const layer of [0, 1]) {
  let side = r() < 0.5 ? 1 : -1;
  for (let d = sp * (0.6 + 0.5 * layer); d < len; d += sp * (0.8 + 0.4 * r()) * (layer === 0 ? 1.3 : 1)) {
    const t = d / len;
    const p = pts[Math.min(steps, Math.round(t * steps))];
    const shrink = 1 - 0.45 * t * t;
    for (let w = 0; w < s.whorl; w++) {
      if (r() < 0.12) continue;
      const sd = s.whorl === 1 ? side : s.whorl === 2 ? (w === 0 ? 1 : -1) : [1, -1, 0][w];
      const ang = p[2] + sd * s.angle * (0.8 + 0.4 * r()) + (sd === 0 ? (r() - 0.5) * 0.3 : 0);
      const f = (layer === 0 ? 0.42 + 0.25 * r() : 0.7 + 0.55 * r()) * (0.82 + 0.3 * t);
      const pale = r() < s.pale;
      const red = r() < s.red;
      const fill = pale ? grey(1.18 + 0.1 * r(), 1, 1.02, 0.98) : red ? grey(f, 1.22, 0.9, 0.82) : grey(f, 1 + (r() - 0.5) * 0.08, 1, 1 + (r() - 0.5) * 0.1);
      leaf(g, p[0], p[1], ang + (layer === 0 ? (r() - 0.5) * 0.8 : 0), L * shrink * (0.8 + 0.35 * r()), W * shrink * (0.85 + 0.3 * r()), s.shape, fill, s.shape === 1 ? grey(f * 1.12) : null);
    }
    side = -side;
  }
  }
  // the twig's own tip leaf
  if (depth >= 0) leaf(g, pts[steps][0], pts[steps][1], pts[steps][2], L * 0.6, W * 0.6, s.shape, grey(1.05), null);
}

/** A tangle of fine white stems (the cushion bush). */
function wires(g: CanvasRenderingContext2D, x0: number, y0: number, size: number, n: number, r: () => number): void {
  for (let k = 0; k < n; k++) {
    let x = x0 + size * (0.15 + 0.7 * r());
    let y = y0 + size * (0.25 + 0.7 * r());
    let a = -Math.PI / 2 + (r() - 0.5) * 2.4;
    g.beginPath();
    g.moveTo(x, y);
    const len = size * (0.25 + 0.35 * r());
    for (let s = 0; s < 10; s++) {
      a += (r() - 0.5) * 0.7;
      x += Math.cos(a) * len * 0.1;
      y += Math.sin(a) * len * 0.1;
      g.lineTo(x, y);
    }
    g.strokeStyle = grey(0.8 + 0.3 * r(), 1, 1.02, 1);
    g.lineWidth = Math.max(1, size * (0.008 + 0.008 * r()));
    g.stroke();
  }
}

/** The atlas: 4 x 4 tiles of TILE px, two a kind. */
export function drawAtlas(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = TILE * COLS;
  canvas.height = TILE * COLS;
  const g = canvas.getContext('2d')!;
  g.clearRect(0, 0, canvas.width, canvas.height);
  for (const kind of ORDER) {
    const s = SPECS[kind];
    for (const cluster of [false, true]) {
      const idx = tileOf(kind, cluster);
      const x0 = (idx % COLS) * TILE;
      const y0 = Math.floor(idx / COLS) * TILE;
      const r = rng(1000 + idx * 77);
      g.save();
      g.beginPath();
      g.rect(x0 + 2, y0 + 2, TILE - 4, TILE - 4);
      g.clip();
      if (s.shape === 3) {
        wires(g, x0, y0, TILE, cluster ? 220 : 90, r);
      } else if (!cluster) {
        // one twig up the middle of the card, from its foot to near its top
        twig(g, x0 + TILE * (0.5 + (r() - 0.5) * 0.1), y0 + TILE * 0.97, -Math.PI / 2 + (r() - 0.5) * 0.2, TILE * 0.85, s, 1, 0, r);
      } else {
        // a clump: twigs from the foot fanning out, smaller leaves, the middle full
        const n = 9;
        for (let k = 0; k < n; k++) {
          const a = -Math.PI / 2 + ((k + 0.5) / n - 0.5) * 2.2 + (r() - 0.5) * 0.25;
          twig(g, x0 + TILE * (0.5 + (r() - 0.5) * 0.25), y0 + TILE * (0.92 - 0.1 * r()), a, TILE * (0.48 + 0.25 * r()), s, 0.55, 0, r);
        }
      }
      g.restore();
    }
  }
  const tex = new CanvasTexture(canvas);
  tex.name = 'australia heath leaves';
  tex.colorSpace = NoColorSpace;
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  // filtered and mipmapped premultiplied, so a leaf's edge does not darken toward the transparent texels round it
  tex.premultiplyAlpha = true;
  tex.needsUpdate = true;
  return tex;
}
