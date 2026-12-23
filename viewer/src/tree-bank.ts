// Trees from the library (library/README.md): species made in Blender, each with its own twigs, leaves and branching, read here
// into the very texture that tree-grow.ts writes, so that a tree costs the same whichever of the two it came from. And the
// one sheet of pictures all of a world's trees share: twigs from the library beside those drawn when the world opens.
import * as THREE from 'three/webgpu';
import type { Source } from './load';
import { CARD_TEXELS, LIMBS, LIMB_AT, LRINGS, RINGS, RING_TEXELS, TRUNK_AT, type Species } from './tree-grow';
import { SHEET, leafSheet } from './tree-sheet';

type Rgb = [number, number, number];
/** A line of photocopy/library/index.json, with its files as this world holds them. */
export interface BankDoc {
  id: string; name: string; latin: string; look: string; h: number; r: number; sprays: number; leaf: Rgb; gloss: number; through: number; base: number; frond?: boolean; bark: [Rgb, Rgb]; skin: number;
  autumn?: Rgb[]; flower?: Rgb; months?: [number, number]; twig: Rgb;
  files: { shape: string; image: string; facts: string };
}
/** Kinds from here on are the world's own list of library trees; under it they are the shapes of tree-grow.ts. */
export const BANK = 64;
const CELL_PX = 512, UNITS = 120;
/** two twigs and one leaf */
export const PICTURES = 3;

export interface Pack { doc: BankDoc; raw: ArrayBuffer; image: ImageBitmap; facts: ImageBitmap; at: number[]; units: { n: number; q: Int16Array; light: Uint8Array; bloom: Uint8Array }[] }

export async function openBank(src: Source, docs: BankDoc[]): Promise<Pack[]> {
  return Promise.all(docs.map(async (doc) => {
    const [raw, image, facts] = await Promise.all([src.bin(doc.files.shape), src.bitmap(doc.files.image), src.bitmap(doc.files.facts)]);
    const v = new DataView(raw), n = v.getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n))) as { specimens: number; units: number[] };
    let o = 4 + n;
    const at: number[] = [], units: Pack['units'] = [];
    for (let i = 0; i < head.specimens; i++) {
      at.push(o);
      const cards = v.getUint16(o, true), limbs = v.getUint16(o + 2, true), rings = RINGS + limbs * LRINGS;
      o += 8 + cards * 26 + rings * 18;
    }
    for (const k of head.units) { units.push({ n: k, q: new Int16Array(raw.slice(o, o + k * 18)), light: new Uint8Array(raw, o + k * 18, k), bloom: new Uint8Array(raw, o + k * 19, k) }); o += k * 20; }
    return { doc, raw, image, facts, at, units };
  }));
}

/** Whether a species is in flower, or in fruit (oranges hang from November to April): `month` from 1 to 13 in the north, half a year on in the south. */
export function flowers(d: BankDoc, month: number, lat: number): boolean {
  if (!d.flower || !d.months) return !!d.flower;
  const m = lat < 0 ? ((month + 5) % 12) + 1 : month;
  const [from, to] = d.months;
  return from <= to ? m >= from && m <= to : m >= from || m <= to;
}

/** What the rest of the viewer wants to know of a species, for one out of the library. */
export const kindOf = (d: BankDoc, i: number, inBloom: boolean): Species => ({
  id: BANK + i, name: d.name, h: d.h, r: d.r, form: d.frond ? 'palm' : 'limbs', base: d.base, peak: 0.5, low: 2, high: 2, uneven: 0, clumps: 0, clump: 0, flat: 1, leader: 1, climb: 0, stems: 1, trunk: 0.2, lean: 0,
  cards: d.sprays, size: 0.5, wide: 0.5, lift: 0, cell: 0, leaf: d.leaf, through: d.through, gloss: d.gloss, bark: d.bark, skin: d.skin, turns: d.autumn, bloom: inBloom ? d.flower : undefined, twig: d.twig,
});

/** One specimen into `out` from texel `at`, its pictures numbered from `cell`. `leafy`: out of flower, so that the twig without any stands in for the one with. `thin` leaves only so many of its sprays, wearing that picture: a tree in winter. */
export function unpack(p: Pack, which: number, out: Float32Array, at: number, cell: number, leafy = false, thin?: { cards: number; cell: number; grow: number }): void {
  const v = new DataView(p.raw), o = p.at[which], n = v.getUint16(o, true), limbs = Math.min(LIMBS, v.getUint16(o + 2, true)), all = v.getUint16(o + 2, true), rings = RINGS + all * LRINGS;
  const i16 = new Int16Array(p.raw.slice(o + 8, o + 8 + n * 18 + rings * 10)), u8 = new Uint8Array(p.raw, o + 8 + n * 18 + rings * 10, n * 8 + rings * 8);
  const pack = (q: number, k: number, m: number) => u8[q] * 65536 + u8[q + m] * 256 + u8[q + 2 * m], N = Math.min(n, thin?.cards ?? n), g = thin?.grow ?? 1;
  for (let i = 0; i < N; i++) {
    const k = (at + i * CARD_TEXELS) * 4, C = (c: number) => i16[c * n + i], face = n * 4, code = u8[n * 3 + i], slice = code >> 4;
    out[k] = C(0) / 8000; out[k + 1] = C(1) / 8000; out[k + 2] = C(2) / 8000; out[k + 3] = pack(i, 0, n);
    for (let c = 0; c < 3; c++) { out[k + 4 + c] = (C(3 + c) / 30000) * g; out[k + 8 + c] = (C(6 + c) / 30000) * g; }
    out[k + 7] = (thin ? thin.cell : cell + (leafy ? 1 : code & 15)) + 64 * slice;
    out[k + 11] = pack(face + i, 0, n);
  }
  const ring = (m: number, count: number, a16: number, a8: number, to: number, keep: number) => {
    for (let i = 0; i < keep; i++) {
      const k = (to + i * RING_TEXELS) * 4;
      for (let c = 0; c < 3; c++) out[k + c] = i16[a16 + c * count + i] / 8000;
      out[k + 3] = i16[a16 + 3 * count + i] / 200000;
      out[k + 4] = pack(a8 + i, 0, count);
      out[k + 5] = u8[a8 + 3 * count + i] * 65536 + Math.round(255 * m * Math.min(1, Math.max(0, out[k + 1])));
      out[k + 6] = i16[a16 + 4 * count + i] / 4000;
      out[k + 7] = pack(a8 + 4 * count + i, 0, count);
    }
  };
  ring(0.25, RINGS, n * 9, n * 8, at + TRUNK_AT, RINGS);
  ring(0.4, all * LRINGS, n * 9 + RINGS * 5, n * 8 + RINGS * 8, at + LIMB_AT, limbs * LRINGS);
}

export interface Sheet { colour: THREE.DataTexture; facts: THREE.DataTexture; cols: number; rows: number; px: number; drawn: Map<number, number>; packs: number[] }

/**
 * Every picture this world's trees need on one sheet. `drawn` are cells of tree-sheet.ts. Colours are kept as shares of the
 * usual leaf, twig or flower, half grey being as usual; `facts` says which is which and how each point is
 * turned. Smaller copies hold the same share of leaf as the first, so a crown neither thins nor thickens as it goes away.
 */
export function sheetOf(drawn: number[], packs: Pack[]): Sheet {
  const n = drawn.length + packs.length * PICTURES, cols = Math.max(1, Math.ceil(Math.sqrt(n))), rows = Math.ceil(n / cols), P = CELL_PX, H = P / 2, W = cols * P;
  const colour = new Uint8Array(W * rows * P * 4), facts = new Uint8Array((W / 2) * rows * H * 4), out: Sheet = { colour: null!, facts: null!, cols, rows, px: P, drawn: new Map(), packs: [] };
  let at = 0;
  if (drawn.length) {
    const old = leafSheet(P), A = P * SHEET, share = Uint8Array.from({ length: 256 }, (_, v) => Math.round(255 * Math.min(1, ((v / 255) * 1.25 + 0.22) * 0.5) ** (1 / 2.2)));
    for (const c of drawn) {
      const x0 = (at % cols) * P, y0 = Math.floor(at / cols) * P, sx = (c % SHEET) * P, sy = Math.floor(c / SHEET) * P;
      for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
        const s = ((sy + y) * A + sx + x) * 4, d = ((y0 + y) * W + x0 + x) * 4, leaf = old[s] > 60, g = share[old[s]];
        colour[d] = colour[d + 1] = colour[d + 2] = leaf ? g : 186; colour[d + 3] = old[s + 3];
        if (x & y & 1) { const f = (((y0 + y) >> 1) * (W / 2) + ((x0 + x) >> 1)) * 4; facts[f] = old[s + 1]; facts[f + 1] = old[s + 2]; facts[f + 2] = leaf ? 178 : 90; facts[f + 3] = 255; }
      }
      out.drawn.set(c, at++);
    }
  }
  for (const p of packs) {
    out.packs.push(at);
    const cv = new OffscreenCanvas(P * PICTURES, P * 2), g = cv.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(p.image, 0, 0);
    const im = g.getImageData(0, 0, P * PICTURES, P * 2).data;
    g.drawImage(p.facts, 0, 0);
    const fa = g.getImageData(0, 0, H * PICTURES, H).data;
    for (let k = 0; k < PICTURES; k++, at++) {
      const x0 = (at % cols) * P, y0 = Math.floor(at / cols) * P;
      for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
        const s = (y * P * PICTURES + k * P + x) * 4, d = ((y0 + y) * W + x0 + x) * 4;
        colour[d] = im[s]; colour[d + 1] = im[s + 1]; colour[d + 2] = im[s + 2]; colour[d + 3] = im[s + P * P * PICTURES * 4];
      }
      for (let y = 0; y < H; y++) facts.set(fa.subarray((y * H * PICTURES + k * H) * 4, (y * H * PICTURES + k * H + H) * 4), (((y0 >> 1) + y) * (W / 2) + (x0 >> 1)) * 4);
    }
  }
  out.colour = new THREE.DataTexture(colour, W, rows * P);
  out.colour.mipmaps = smaller(colour, cols, rows, P) as never;
  out.colour.generateMipmaps = false;
  out.facts = new THREE.DataTexture(facts, W / 2, rows * H);
  out.facts.generateMipmaps = true;
  for (const t of [out.colour, out.facts]) { t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; t.needsUpdate = true; }
  return out;
}

const CUT = 128;
function smaller(base: Uint8Array, cols: number, rows: number, P: number): { data: Uint8Array; width: number; height: number }[] {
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

/** The leaves of each twig as the vertex shader reads them, three texels a leaf: foot and light, which way it runs and whether it is a flower, which way it is broad. */
export function leafTable(packs: Pack[]): THREE.DataTexture {
  const wide = UNITS * 3, d = new Float32Array(Math.max(1, packs.length * 2) * wide * 4);
  packs.forEach((p, i) => p.units.forEach((u, k) => {
    for (let j = 0; j < Math.min(UNITS, u.n); j++) {
      const o = ((i * 2 + k) * wide + j * 3) * 4, q = (c: number) => u.q[c * u.n + j] / 20000;
      d.set([q(0), q(1), q(2), u.light[j] / 127.5, q(3), q(4), q(5), u.bloom[j], q(6), q(7), q(8), 1], o);
    }
  }));
  const t = new THREE.DataTexture(d, wide, Math.max(1, packs.length * 2), THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
}
export const LEAVES = UNITS;
