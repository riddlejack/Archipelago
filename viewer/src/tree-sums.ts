// The numbers of a world's trees, worked out aside (aside.ts) for trees.ts and tree-bank.ts: each species' specimens as the texture
// holds them, whether grown here or read out of the library, and the one sheet of pictures all of them wear.
import { unsealed, type Sealed } from './lean';
import type { BankDoc } from './tree-bank';
import { CARDS, CARD_TEXELS, LIMBS, LIMB_AT, LRINGS, RINGS, RING_TEXELS, TEXELS, TRUNK_AT, grove, grow, type Species } from './tree-grow';
import { SHEET, leafSheet } from './tree-sheet';

/** Kinds from here on are the world's own list of library trees; under it they are the shapes of tree-grow.ts. */
export const BANK = 64;
/** a sheet is four by four pictures of so many texels */
export const PX = 256, SIDE = 4;
/** what a spray wears is one number: a quarter of a sheet, which fifth of a palm frond, and whether the twig is mirrored */
export const SLICE = 1024, MIRROR = SLICE * 8;

/** specimens of each species, and then a grove of them, which stands for a piece of far wood */
export const VARS = 3, ROWS = VARS + 1;

export interface WoodAsk {
  sp: Species;
  /** a species of the library: its file, and which quarters of a sheet its twigs are on */
  pack: { doc: BankDoc; raw: ArrayBuffer; at: number[] } | null; wear: [number, number];
  /** which quarter a twig drawn here is on */
  twig: number;
  /** a library tree with its leaves down */
  bare: boolean;
  grove: boolean;
}

/** A species' specimens and their grove, a row after another, how stout its trunk is, and how far its boughs reach past its usual radius: as much has to fit into its far pictures. */
export function treeWood({ sp, pack, wear, twig, bare, grove: groves }: WoodAsk): { w: Float32Array<ArrayBuffer>; girth: number; out: number } {
  const w = new Float32Array(ROWS * TEXELS * 4);
  for (let v = 0; v < VARS; v++) {
    const at = v * TEXELS;
    if (pack) unpack(pack, v, w, at, wear, bare ? { cards: sp.cards, cell: twig, grow: 1.2 } : sp.small ? { cards: sp.cards, grow: sp.small } : undefined);
    else { grow(sp, v, w, at); for (let c = 0; c < CARDS; c++) { const k = (at + c * CARD_TEXELS + 1) * 4 + 3; w[k] = twig + SLICE * Math.floor(w[k] / 64); } }
  }
  const girth = Array.from({ length: RINGS }, (_, k) => w[(TRUNK_AT + k * RING_TEXELS) * 4 + 3]).sort((a, b) => a - b)[RINGS >> 1];
  const past: number[] = [], long = Math.cbrt(sp.h / sp.r);
  for (let v = 0; v < VARS; v++) for (let c = 0; c < sp.cards; c++) {
    const k = (v * TEXELS + c * CARD_TEXELS) * 4;
    past.push(Math.hypot(w[k], w[k + 2]) + 0.7 * long * Math.hypot(w[k + 8], w[k + 9], w[k + 10]));
  }
  const out = past.length ? Math.min(1.7, Math.max(1.05, past.sort((a, b) => a - b)[Math.floor(past.length * 0.997)])) : 0;
  if (groves) grove(sp, [0, 1, 2].map((v) => v * TEXELS), w, VARS * TEXELS);
  return { w, girth, out };
}

/**
 * One specimen into `out` from texel `at`. `wear` says which quarter of a sheet each of its two twigs (or fronds) is on. `thin` leaves only so
 * many of its sprays, wearing that picture: a tree in winter; or its own, smaller: one coming into leaf.
 */
export function unpack(p: { doc: BankDoc; raw: ArrayBuffer; at: number[] }, which: number, out: Float32Array, at: number, wear: [number, number], thin?: { cards: number; cell?: number; grow: number }): void {
  const v = new DataView(p.raw), o = p.at[which], n = v.getUint16(o, true), limbs = Math.min(LIMBS, v.getUint16(o + 2, true)), all = v.getUint16(o + 2, true), rings = RINGS + all * LRINGS;
  const i16 = new Int16Array(p.raw.slice(o + 8, o + 8 + n * 18 + rings * 10)), u8 = new Uint8Array(p.raw, o + 8 + n * 18 + rings * 10, n * 8 + rings * 8);
  const pack = (q: number, k: number, m: number) => u8[q] * 65536 + u8[q + m] * 256 + u8[q + 2 * m], N = Math.min(n, thin?.cards ?? n), g = thin?.grow ?? 1, scale = Math.cbrt(p.doc.h * p.doc.r * p.doc.r);
  for (let i = 0; i < N; i++) {
    const k = (at + i * CARD_TEXELS) * 4, C = (c: number) => i16[c * n + i], face = n * 4, code = u8[n * 3 + i];
    out[k] = C(0) / 8000; out[k + 1] = C(1) / 8000; out[k + 2] = C(2) / 8000; out[k + 3] = pack(i, 0, n);
    for (let c = 0; c < 3; c++) { out[k + 4 + c] = (C(3 + c) / 30000) * g; out[k + 8 + c] = (C(6 + c) / 30000) * g; }
    out[k + 7] = thin?.cell !== undefined ? thin.cell : wear[code & 7 ? 1 : 0] + SLICE * (code >> 4) + (code & 8 ? MIRROR : 0);
    out[k + 11] = pack(face + i, 0, n);
  }
  const tile = p.doc.tile;
  const ring = (m: number, count: number, a16: number, a8: number, to: number, tubes: number, per: number) => {
    for (let t = 0; t < tubes; t++) {
      const first = t * per, thick = Array.from({ length: per }, (_, i) => (i16[a16 + 3 * count + first + i] / 100000) * scale);
      // photographed bark goes round a whole number of times where that shows, and is finer on young wood; so a length of wood has one measure
      const most = Math.max(...thick), fine = Math.min(1, Math.max(0.28, Math.sqrt(most / 0.22))), chest = per === RINGS ? thick.findIndex((_, i) => (i16[a16 + count + first + i] / 8000) * p.doc.h >= 1.3) : -1, middle = chest >= 0 ? thick[chest] : [...thick].sort((a, b) => a - b)[per >> 1], round = tile ? (2 * Math.PI * middle) / tile.metres[0] / fine : 0;
      const turns = Math.min(15.9, most > 0.06 ? Math.max(1, Math.round(round)) : round);
      let up = 0; // where a trunk is stouter its bark is drawn as much longer as it is drawn wider, or its foot would look combed sideways
      for (let j = 0; j < per; j++) {
        const i = first + j, k = (to + i * RING_TEXELS) * 4, along = i16[a16 + 4 * count + i] / 4000;
        up = !j ? along : up + (along - i16[a16 + 4 * count + i - 1] / 4000) * (tile && per === RINGS ? Math.min(2.5, Math.max(0.25, (2 * middle) / Math.max(1e-4, thick[j] + thick[j - 1]))) : 1);
        for (let c = 0; c < 3; c++) out[k + c] = i16[a16 + c * count + i] / 8000;
        out[k + 3] = i16[a16 + 3 * count + i] / 100000;
        out[k + 4] = pack(a8 + i, 0, count);
        out[k + 5] = u8[a8 + 3 * count + i] * 65536 + Math.round(turns * 16) * 256 + Math.round(255 * m * Math.min(1, Math.max(0, out[k + 1])));
        out[k + 6] = up / (tile ? tile.metres[1] * fine : 1);
        out[k + 7] = pack(a8 + 4 * count + i, 0, count);
      }
    }
  };
  ring(0.25, RINGS, n * 9, n * 8, at + TRUNK_AT, 1, RINGS);
  ring(0.4, all * LRINGS, n * 9 + RINGS * 5, n * 8 + RINGS * 8, at + LIMB_AT, limbs, LRINGS);
}

export interface SheetAsk { cols: number; rows: number; drawn: number[]; images: Sealed[]; facts: Sealed[]; /** whose picture, and which of its twigs */ twigs: number[][] }

/** The sheet itself (tree-bank.ts `sheetOf`), its smaller copies, and its facts. */
export async function treeSheet({ cols, rows, drawn, images: sealed, facts: closed, twigs }: SheetAsk): Promise<{ mips: { data: Uint8Array<ArrayBuffer>; width: number; height: number }[]; facts: Uint8Array<ArrayBuffer> }> {
  const [images, faces] = await Promise.all([Promise.all(sealed.map(unsealed)), Promise.all(closed.map(unsealed))]);
  const wide = cols / SIDE, P = PX * SIDE, H = P / 2, Q = P / 2, W = cols * PX;
  const colour = new Uint8Array(W * rows * PX * 4), facts = new Uint8Array((W / 2) * rows * (PX / 2) * 4);
  if (drawn.length) {
    const old = leafSheet(Q), A = Q * SHEET, share = Uint8Array.from({ length: 256 }, (_, v) => Math.round(255 * Math.min(1, ((v / 255) * 1.25 + 0.22) * 0.5) ** (1 / 2.2)));
    drawn.forEach((c, i) => {
      const at = twigs.length * 4 + i, s4 = at >> 2, x0 = (s4 % wide) * P + (at & 1) * Q, y0 = Math.floor(s4 / wide) * P + ((at >> 1) & 1) * Q, sx = (c % SHEET) * Q, sy = Math.floor(c / SHEET) * Q;
      for (let y = 0; y < Q; y++) for (let x = 0; x < Q; x++) {
        const s = ((sy + y) * A + sx + x) * 4, d = ((y0 + y) * W + x0 + x) * 4, leaf = old[s] > 60, g = share[old[s]];
        colour[d] = colour[d + 1] = colour[d + 2] = leaf ? g : 186; colour[d + 3] = old[s + 3];
        if (x & y & 1) { const f = (((y0 + y) >> 1) * (W / 2) + ((x0 + x) >> 1)) * 4; facts[f] = old[s + 1]; facts[f + 1] = old[s + 2]; facts[f + 2] = leaf ? 178 : 90; facts[f + 3] = 255; }
      }
    });
  }
  const cv = new OffscreenCanvas(P, P * 2), g = cv.getContext('2d', { willReadFrequently: true })!;
  twigs.forEach(([p, k], i) => {
    const x0 = (i % wide) * P, y0 = Math.floor(i / wide) * P;
    g.globalCompositeOperation = 'copy';
    g.drawImage(images[p], -k * P, 0);
    const im = g.getImageData(0, 0, P, P * 2).data;
    for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
      const s = (y * P + x) * 4, d = ((y0 + y) * W + x0 + x) * 4;
      colour[d] = im[s]; colour[d + 1] = im[s + 1]; colour[d + 2] = im[s + 2]; colour[d + 3] = im[s + P * P * 4];
    }
    g.drawImage(faces[p], -k * H, 0);
    const fa = g.getImageData(0, 0, H, H).data;
    for (let y = 0; y < H; y++) facts.set(fa.subarray(y * H * 4, (y + 1) * H * 4), (((y0 >> 1) + y) * (W / 2) + (x0 >> 1)) * 4);
  });
  for (const im of [...images, ...faces]) im.close();
  return { mips: smaller(colour, cols, rows, PX), facts };
}

const CUT = 128;
function smaller(base: Uint8Array<ArrayBuffer>, cols: number, rows: number, P: number): { data: Uint8Array<ArrayBuffer>; width: number; height: number }[] {
  const mips = [{ data: base, width: cols * P, height: rows * P }], cells = cols * rows, want = new Float32Array(cells), hist = new Uint32Array(256);
  const count = (d: Uint8Array, q: number, c: number) => {
    hist.fill(0);
    const w = cols * q, x0 = (c % cols) * q, y0 = Math.floor(c / cols) * q;
    for (let y = y0; y < y0 + q; y++) for (let i = (y * w + x0) * 4 + 3, e = i + q * 4; i < e; i += 4) hist[d[i]]++;
  };
  for (let c = 0; c < cells; c++) { count(base, P, c); let s = 0; for (let v = CUT; v < 256; v++) s += hist[v]; want[c] = s / (P * P); }
  let soft = base; // each copy is halved from the unsharpened one above it
  for (let q = P >> 1; q >= 1; q >>= 1) {
    const w = cols * q, h = rows * q, m = w * 2, d = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0, a = y * 2 * m * 4, o = y * w * 4; x < w; x++, a += 8, o += 4) {
      const b = a + 4, c = a + m * 4, e = c + 4, wa = soft[a + 3] + 2, wb = soft[b + 3] + 2, wc = soft[c + 3] + 2, we = soft[e + 3] + 2, s = 1 / (wa + wb + wc + we);
      d[o] = (soft[a] * wa + soft[b] * wb + soft[c] * wc + soft[e] * we) * s;
      d[o + 1] = (soft[a + 1] * wa + soft[b + 1] * wb + soft[c + 1] * wc + soft[e + 1] * we) * s;
      d[o + 2] = (soft[a + 2] * wa + soft[b + 2] * wb + soft[c + 2] * wc + soft[e + 2] * we) * s;
      d[o + 3] = (wa + wb + wc + we) / 4 - 2;
    }
    soft = d;
    const sharp = d.slice();
    for (let c = 0; c < cells; c++) {
      if (!want[c]) continue;
      count(d, q, c);
      let s = 0, v = 255;
      for (; v > 25; v--) { s += hist[v]; if (s >= want[c] * q * q) break; }
      const k = Math.min(5, Math.max(0.3, CUT / v)), x0 = (c % cols) * q, y0 = Math.floor(c / cols) * q;
      for (let y = y0; y < y0 + q; y++) for (let i = (y * w + x0) * 4 + 3, e = i + q * 4; i < e; i += 4) sharp[i] = Math.min(255, d[i] * k);
    }
    mips.push({ data: sharp, width: w, height: h });
  }
  // the chain goes on to a single point; under one point a cell there is nothing left to keep apart
  for (let w = cols, h = rows; w > 1 || h > 1;) { w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); mips.push({ data: new Uint8Array(w * h * 4).fill(118), width: w, height: h }); }
  return mips;
}

/** One photographed bark, `N` a side: its colour from the upper half of the picture, how high each point stands from the lower. */
export async function barkPixels({ image: sealed, N }: { image: Sealed; N: number }): Promise<Uint8Array<ArrayBuffer>> {
  const image = await unsealed(sealed);
  const h = image.height / 2, g = new OffscreenCanvas(N, N).getContext('2d', { willReadFrequently: true })!, out = new Uint8Array(N * N * 4);
  g.imageSmoothingQuality = 'high';
  const half = (y: number) => { g.drawImage(image, 0, y, image.width, h, 0, 0, N, N); return g.getImageData(0, 0, N, N).data; }, c = half(0), up = half(h);
  for (let k = 0; k < N * N * 4; k += 4) { out[k] = c[k]; out[k + 1] = c[k + 1]; out[k + 2] = c[k + 2]; out[k + 3] = up[k]; }
  return out;
}
