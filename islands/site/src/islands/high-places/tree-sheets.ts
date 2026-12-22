// The forest's drawn trees, as seen from five heights (trees.ts stands one card a tree and reads these). Each tree is
// built once in three dimensions, as overlapping rounded masses of leaves (boughs for a spruce) round a smooth body,
// and drawn from level (0 degrees) to straight down (90) in five steps: a spruce is a spire from the side and a star
// of boughs from above, a beech a rounded head from the side and a dome of leaf clusters from above. A card shows
// the two steps either side of the camera's own angle, mixed, so a tree changes as gradually as the camera does
// (his review of October 8, on trees changing abruptly; ISLANDS 12).
// Pure: no three.js, so a worker can paint it (tree-sheets.worker.ts) while the island loads.

export const CELL_W = 256, CELL_H = 512, VARIANTS = 8, SS = 2;
/** the five angles a tree is drawn from, degrees above level */
export const ROWS = [0, 22.5, 45, 67.5, 90];
/** the drawn tree's half width, in heights (the cell is half as wide as the tree is tall) */
export const HALF = CELL_W / CELL_H / 2;
const PAD = 0.015, GUTTER = 16;

/** Where one angle's drawing lies across the card, in tree heights from the foot along the card's up: lo..hi. */
export function rowSpan(deg: number): [number, number] {
  const e = (deg * Math.PI) / 180;
  return [-HALF * Math.sin(e) - PAD, Math.cos(e) + HALF * Math.sin(e) + PAD];
}

/** The sheet's layout: each angle's row of eight trees, stacked from level (texel row 0) up, with gutters between. */
export function sheetLayout() {
  const rows = ROWS.map((deg) => {
    const [lo, hi] = rowSpan(deg);
    return { deg, lo, hi, texels: Math.ceil((hi - lo) * CELL_H) };
  });
  let at = GUTTER;
  const off: number[] = [];
  for (const r of rows) { off.push(at); at += r.texels + GUTTER; }
  const height = Math.ceil(at / 4) * 4;
  // the sheet's v at a point `sy` heights up a row's drawing: sy * scale + base[row]
  const scale = CELL_H / height;
  const base = rows.map((r, k) => (off[k] - r.lo * CELL_H) / height);
  return { rows, off, height, width: CELL_W * VARIANTS, scale, base };
}

const rng = (seed: number) => {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
};
const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const sat = (v: number) => Math.min(1, Math.max(0, v));
const ramp = (a: number, b: number, v: number) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** a mass of leaves: centre across (x, from the stem), up (y, from the foot) and toward the level camera (z), its
 *  radius across and deep (r) and up (ry), and how open it is to the light */
type Blob = [x: number, y: number, z: number, r: number, ry: number, open: number];
type Body = { normal(x: number, y: number, z: number, out: number[]): number };

/** One tree in three dimensions, in supersampled texels (a tree CELL_H * SS tall). Built from the seed alone, so
 *  every row draws the same tree. */
function buildTree(conifer: boolean, seed: number): { blobs: Blob[]; body: Body } {
  const h = CELL_H * SS, half = HALF * h;
  const r = rng(seed);
  const blobs: Blob[] = [];
  // (kept inside the cell's width, as the level drawing always was)
  const blob = (x: number, y: number, z: number, rx: number, ry: number, open = 1) => {
    const lim = half - rx - 2;
    blobs.push([Math.min(lim, Math.max(-lim, x)), y, Math.min(lim, Math.max(-lim, z)), rx, ry, open]);
  };
  if (conifer) {
    const v0 = 0.06 + r() * 0.07, tip = 0.985, base = (0.135 + r() * 0.035) * h, lean = (r() - 0.5) * 0.035 * h;
    const prof = (v: number) => base * Math.pow(sat(1 - (v - v0) / (tip - v0)), 0.88) + 1.4 * SS;
    const axis = (v: number) => lean * v;
    for (let y = 0; y < (v0 + 0.05) * h; y += 2 * SS) blob(0, y, 0, 0.011 * h, 2.5 * SS, 0.12);
    const tiers = 15 + Math.floor(r() * 5);
    const gap = ((tip - v0) / tiers) * h;
    for (let k = 0; k < tiers; k++) {
      const v = v0 + (tip - 0.025 - v0) * Math.pow(k / (tiers - 1), 0.94);
      const R = prof(v);
      // the stem's own mass, so no sky shows through the middle of the tree
      blob(axis(v), v * h, 0, Math.max(2 * SS, R * 0.5), gap * 1.15, 0.72);
      const boughs = 6 + Math.floor(r() * 4), a0 = r() * 6.283;
      for (let i = 0; i < boughs; i++) {
        const a = a0 + (i / boughs) * 6.283 + (r() - 0.5) * 0.5;
        const reach = R * (0.7 + r() * 0.46); // a ragged rim: no two boughs the same length
        const droop = reach * (0.22 + 0.12 * r());
        // a bough droops toward its tip, and is three masses of needles from the stem out, the last the smallest
        for (const [along, size] of [[0.36, 0.4], [0.64, 0.34], [0.88, 0.2]]) {
          const rx = Math.max(1.6 * SS, reach * size * (0.85 + 0.3 * r())), ry = Math.max(1.5 * SS, gap * (0.42 + 0.34 * r()) * (1.25 - along * 0.6));
          blob(axis(v) + Math.cos(a) * reach * along, v * h - droop * along * along - ry * 0.3, Math.sin(a) * reach * along, rx, ry);
        }
      }
    }
    blob(axis(tip), (tip - 0.014) * h, 0, 1.5 * SS, 0.02 * h);
    // the body: a cone round the leaning stem, its surface tipped up a third
    return {
      blobs,
      body: {
        normal(x, y, z, out) {
          const v = y / h, R = prof(Math.min(tip, v)), dx = x - axis(v), rr = Math.hypot(dx, z);
          if (rr < 1e-3) { out[0] = 0; out[1] = 1; out[2] = 0; } else { out[0] = (dx / rr) * 0.95; out[1] = 0.32; out[2] = (z / rr) * 0.95; }
          return sat((R - rr) / (0.7 * R));
        },
      },
    };
  }
  const vb = 0.24 + r() * 0.13; // where the head begins
  const cy = ((vb + 1) / 2 + 0.015) * h, Ry = ((1 - vb) / 2) * h * 0.95;
  const Rx = (0.14 + r() * 0.03) * h, lean = (r() - 0.5) * 0.05 * h, skew = (r() - 0.5) * 0.3;
  for (let y = 0; y < (vb + 0.12) * h; y += 2 * SS) blob(lean * (y / h) * 0.3, y, 0, (0.009 - (0.004 * y) / h) * h, 2.5 * SS, 0.12);
  const hx = lean * 0.5;
  // the head's inside: the dark between the limbs, wherever one looks from
  blob(hx, cy, 0, Rx * 0.62, Ry * 0.66, 0.66);
  // the head is a few great limbs' worth of foliage, each a cluster of leaf masses: ragged at the rim, with the
  // dark of the head's inside between them; all round it, since it is seen from above as well as from the side
  const limbs = 52 + Math.floor(r() * 20);
  for (let i = 0; i < limbs; i++) {
    const zc = -1 + 2 * r(), th = r() * 6.283, s = Math.sqrt(Math.max(0, 1 - zc * zc));
    const dx = s * Math.cos(th), dy = s * Math.sin(th);
    const egg = 1 - 0.16 * dy; // broadest below its middle
    const out = 0.62 + 0.38 * r(), lr = (0.04 + 0.035 * r()) * h;
    const lx = hx + (dx * Rx * egg + skew * dy * Rx * 0.3) * out, ly = cy + dy * Ry * out, lz = zc * Rx * egg * out;
    const leaves = 9 + Math.floor(r() * 7);
    for (let j = 0; j < leaves; j++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * lr, br = (0.011 + 0.014 * r()) * h;
      blob(lx + Math.cos(a) * d, ly + Math.sin(a) * d * 0.8, lz + (r() - 0.5) * lr, br, br * (0.7 + 0.25 * r()));
    }
  }
  const ax = Rx + 0.03 * h, ay = Ry + 0.04 * h;
  return {
    blobs,
    body: {
      normal(x, y, z, out) {
        const qx = (x - hx) / ax, qy = (y - cy) / ay, qz = z / ax;
        const nx = qx, ny = qy * 0.8 + 0.2, nz = qz, k = 1 / Math.max(1e-4, Math.hypot(nx, ny, nz));
        out[0] = nx * k; out[1] = ny * k; out[2] = nz * k;
        return sat((1 - Math.hypot(qx, qy, qz)) / 0.7);
      },
    },
  };
}

/** One tree drawn from `deg` above level into its cell of one row: the surface a camera sees there. Writes, for each
 *  texel (row 0 the drawing's lo), the facing across and up the card (* 0.5 + 0.5), how open it is to the light
 *  (dark deep between the masses and on their undersides), cover, and how high up the tree it lies (0 foot, 1 top). */
function paintCell(tree: { blobs: Blob[]; body: Body }, seed: number, deg: number, rowTexels: number, lo: number) {
  const e = (deg * Math.PI) / 180, ce = Math.cos(e), se = Math.sin(e);
  const h = CELL_H * SS, w = CELL_W * SS, H = rowTexels * SS, n = w * H, cx = w / 2, y0 = lo * h;
  const Z = new Float32Array(n).fill(-1e9), NX = new Float32Array(n), NY = new Float32Array(n), AO = new Float32Array(n);
  const hit = new Uint8Array(n);
  for (const [bx, by, bz, rx, ry, open] of tree.blobs) {
    // seen from e above level: across stays across; up is up * cos e less the depth * sin e
    const sx = cx + bx, sy = by * ce - bz * se - y0, depth = by * se + bz * ce;
    const rys = Math.hypot(ry * ce, rx * se), amp = Math.hypot(ry * se, rx * ce);
    const xa = Math.max(0, Math.floor(sx - rx)), xb = Math.min(w - 1, Math.ceil(sx + rx));
    const ya = Math.max(0, Math.floor(sy - rys)), yb = Math.min(H - 1, Math.ceil(sy + rys));
    for (let y = ya; y <= yb; y++) {
      for (let x = xa; x <= xb; x++) {
        const dx = (x + 0.5 - sx) / rx, dy = (y + 0.5 - sy) / rys, d2 = dx * dx + dy * dy;
        if (d2 >= 1) continue;
        const z = depth + Math.sqrt(1 - d2) * amp, o = y * w + x;
        if (z <= Z[o]) continue;
        Z[o] = z; NX[o] = dx; NY[o] = dy; AO[o] = open; hit[o] = 1;
      }
    }
  }
  const out = new Float32Array(CELL_W * rowTexels * 5);
  const nb = [0, 0, 0];
  for (let y = 0; y < rowTexels; y++) {
    for (let x = 0; x < CELL_W; x++) {
      let a = 0, nx = 0, ny = 0, ao = 0, up = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const X = x * SS + sx, Y = y * SS + sy, o = Y * w + X;
          if (!hit[o]) continue;
          // the point of the tree this is, back in the tree's own frame, and the body's facing there
          const s = Y + 0.5 + y0, d = Z[o];
          const ty = s * ce + d * se, tz = -s * se + d * ce;
          const deep = tree.body.normal(X + 0.5 - cx, ty, tz, nb);
          const bxs = nb[0], bys = nb[1] * ce - nb[2] * se, bzs = Math.max(0, nb[1] * se + nb[2] * ce);
          const lz = Math.sqrt(Math.max(0, 1 - NX[o] * NX[o] - NY[o] * NY[o]));
          // each pixel's facing: half the mass's own, half the whole crown's (a lit side and a shaded one)
          let ex = NX[o] * 0.4 + bxs * 0.6, ey = NY[o] * 0.4 + bys * 0.6;
          const ez = lz * 0.4 + bzs * 0.6, k = 1 / Math.max(1e-4, Math.hypot(ex, ey, ez));
          ex *= k; ey *= k;
          // (the mass's own underside, by its facing in the world: up is the drawing's up * cos e plus toward * sin e)
          const upN = NY[o] * ce + lz * se;
          a++; nx += ex; ny += ey; up += ty / h;
          ao += AO[o] * (1 - 0.6 * deep) * (0.76 + 0.24 * ramp(-0.75, 0.15, upN));
        }
      }
      const o = (y * CELL_W + x) * 5;
      if (a) {
        // (leaves, not lumps: a grain at the texel's size)
        const grain = 0.88 + 0.24 * hash(seed * 0.013 + x * 12.9898 + y * 78.233 + deg * 3.1);
        out[o] = nx / a; out[o + 1] = ny / a; out[o + 2] = sat((ao / a) * grain); out[o + 3] = a / (SS * SS); out[o + 4] = sat(up / a);
      }
    }
  }
  // carry everything out to the cell's edges, from the nearest of what is drawn (two sweeps of a nearest-point
  // transform): six texels are gone by the fourth mip, and past them the openness was 0, so a far crown's rim was
  // averaged toward black and every crown wore a dark outline that crawled as the cards turned
  const n0 = CELL_W * rowTexels, from = new Int32Array(n0).fill(-1), d2 = new Float32Array(n0).fill(1e18);
  for (let i = 0; i < n0; i++) if (out[i * 5 + 3] > 0) { from[i] = i; d2[i] = 0; }
  const sweep = (dir: 1 | -1) => {
    const near = dir > 0 ? [[-1, 0], [0, -1], [-1, -1], [1, -1]] : [[1, 0], [0, 1], [1, 1], [-1, 1]];
    for (let y = dir > 0 ? 0 : rowTexels - 1; y >= 0 && y < rowTexels; y += dir) {
      for (let x = dir > 0 ? 0 : CELL_W - 1; x >= 0 && x < CELL_W; x += dir) {
        const i = y * CELL_W + x;
        for (const [dx, dy] of near) {
          const X = x + dx, Y = y + dy;
          if (X < 0 || Y < 0 || X >= CELL_W || Y >= rowTexels) continue;
          const f = from[Y * CELL_W + X];
          if (f < 0) continue;
          const fx = (f % CELL_W) - x, fy = Math.floor(f / CELL_W) - y, dd = fx * fx + fy * fy;
          if (dd < d2[i]) { d2[i] = dd; from[i] = f; }
        }
      }
    }
  };
  sweep(1);
  sweep(-1);
  for (let i = 0; i < n0; i++) {
    const f = from[i];
    if (f < 0 || f === i) continue;
    out[i * 5] = out[f * 5]; out[i * 5 + 1] = out[f * 5 + 1]; out[i * 5 + 2] = Math.max(1e-3, out[f * 5 + 2]); out[i * 5 + 4] = out[f * 5 + 4];
  }
  return out;
}

/** One angle's row of the sheet: eight trees (spruce 0 to 3, beech 4 to 7) side by side. `look` RGBA (facing across,
 *  facing up, openness, cover), `high` how high up the tree (0..255). */
export function paintRow(k: number) {
  const L = sheetLayout(), row = L.rows[k], W = L.width;
  const look = new Uint8Array(W * row.texels * 4), high = new Uint8Array(W * row.texels);
  for (let v = 0; v < VARIANTS; v++) {
    const seed = 4801 + v * 977;
    const cell = paintCell(buildTree(v < VARIANTS / 2, seed), seed, row.deg, row.texels, row.lo);
    for (let y = 0; y < row.texels; y++) {
      for (let x = 0; x < CELL_W; x++) {
        const s = (y * CELL_W + x) * 5, d = y * W + v * CELL_W + x;
        look[d * 4] = Math.round((cell[s] * 0.5 + 0.5) * 255);
        look[d * 4 + 1] = Math.round((cell[s + 1] * 0.5 + 0.5) * 255);
        look[d * 4 + 2] = Math.round(cell[s + 2] * 255);
        look[d * 4 + 3] = Math.round(cell[s + 3] * 255);
        high[d] = Math.round(cell[s + 4] * 255);
      }
    }
  }
  return { look, high, boxes: [rowBox(look, row, 0), rowBox(look, row, 1)] as [Box, Box] };
}

/** Where one kind's drawn trees lie on a card from one angle: lo..hi up the card (tree heights from the foot, as
 *  rowSpan), and the half width (of the card's full width, 0..0.5) at lo and at hi that holds every leaf between. */
export type Box = { lo: number; hi: number; bottom: number; top: number };
function rowBox(look: Uint8Array, row: { texels: number; lo: number }, kind: 0 | 1): Box {
  const W = CELL_W * VARIANTS, widest = new Float32Array(row.texels).fill(-1);
  for (let y = 0; y < row.texels; y++) {
    for (let v = kind * 4; v < kind * 4 + 4; v++) {
      for (let x = 0; x < CELL_W; x++) {
        if (look[(y * W + v * CELL_W + x) * 4 + 3] < 4) continue;
        widest[y] = Math.max(widest[y], Math.abs(x + 0.5 - CELL_W / 2) / CELL_W);
      }
    }
  }
  let y0 = 0, y1 = row.texels - 1;
  while (y0 < y1 && widest[y0] < 0) y0++;
  while (y1 > y0 && widest[y1] < 0) y1--;
  // (a few texels' margin, for the smaller mips' spread)
  const M = 3;
  y0 = Math.max(0, y0 - M); y1 = Math.min(row.texels - 1, y1 + M);
  const m = (y: number) => Math.min(0.5, Math.max(...Array.from(widest.subarray(Math.max(0, y - M), Math.min(row.texels, y + M + 1)))) + M / CELL_W);
  let best = { bottom: 0.5, top: 0.5 };
  for (let b = 0.02; b <= 0.5001; b += 0.01) {
    let t = 0;
    let ok = true;
    for (let y = y0; y <= y1; y++) {
      const w = m(y);
      if (w < 0) continue;
      const s = (y - y0) / Math.max(1, y1 - y0);
      if (s < 1e-3) { if (w > b) { ok = false; break; } continue; }
      t = Math.max(t, (w - b * (1 - s)) / s);
    }
    if (ok && t <= 0.5 && b + t < best.bottom + best.top) best = { bottom: b, top: Math.max(0.02, t) };
  }
  return { lo: row.lo + y0 / CELL_H, hi: row.lo + (y1 + 1) / CELL_H, ...best };
}
