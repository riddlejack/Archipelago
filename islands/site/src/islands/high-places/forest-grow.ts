// The forest's trees grown as the town square's are (near-plants.ts): a tapering stem, boughs or limbs, and the
// foliage as cards cut from the near field's atlas (near-atlas.ts), each fixed in the crown at its own angle. Three
// species as the Salzkammergut's mountain forest has them (Fichten-Tannen-Buchenwald): Norway spruce (Picea abies:
// whorls of boughs that leave the stem nearly level and fall away, the foliage hanging from them in combs), silver
// fir (Abies alba: level boughs, flat sprays held out to the light, a crown that stays full to a rounded top) and
// beech (near-plants' slope beech, in its first leaf). Each species is grown a few times at one reference size;
// forest.ts stands every surveyed crown as one of them, scaled to its height and breadth.
//
// No colour is grown in: a card carries its tone (a factor on the tree's own leaf colour, which forest.ts takes from
// light.ts leafOf as the cards before it did) and the facing and openness of its leaf mass. The cards are packed in a
// shuffled order (`rank`), so any first part of them is the whole crown thinned evenly: a tree farther off draws
// fewer of them, each larger about its own foot (forest.ts). Pure: no three.js, so a worker can grow and bake them.
import { CARDS, mulberry } from './near-atlas';
import { crowned, makeSink, SPECS, type Plant, type Sink, type V3 } from './near-plants';

export type Species = 'spruce' | 'fir' | 'beech';
export const SPECIES: Species[] = ['spruce', 'fir', 'beech'];
/** How many differently grown trees of each species (forest.ts picks one by the crown's seed). */
export const VARIANTS: Record<Species, number> = { spruce: 3, fir: 2, beech: 3 };
/** The height each is grown at, metres; and its crown's radius there (the survey's crowns are scaled to it). */
export const REF: Record<Species, { h: number; r: number }> = {
  spruce: { h: 30, r: 3.6 },
  fir: { h: 28, r: 3.9 },
  beech: { h: 24, r: 4.6 },
};
/** Floats a foliage vertex carries: position, tone, uv, rank, open, crown facing, the card's foot. */
export const LEAF_STRIDE = 14;
/** Floats a wood vertex carries: position, normal, uv, bark (rgb), open. */
export const WOOD_STRIDE = 12;

export interface Grown {
  species: Species;
  variant: number;
  /** interleaved foliage vertices (LEAF_STRIDE), four a card; and the index, two triangles a card in rank order */
  leaf: Float32Array;
  leafIndex: Uint32Array;
  cards: number;
  /** interleaved wood vertices (WOOD_STRIDE) and index: the stem's triangles first (`stem` indices), the boughs to
   *  `full`, and after them the stem again as a plain four-sided post, `lite` indices from `full` (a far tree's) */
  wood: Float32Array;
  woodIndex: Uint32Array;
  stem: number;
  full: number;
  lite: number;
  /** the grown tree's box: [minX, minY, minZ, maxX, maxY, maxZ] */
  box: number[];
}

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const bezier = (a: V3, c: V3, b: V3, t: number): V3 => {
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1], u * u * a[2] + 2 * u * t * c[2] + t * t * b[2]];
};
const rand3 = (r: () => number): V3 => {
  const z = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - z * z);
  return [s * Math.cos(a), z, s * Math.sin(a)];
};
const square = (v: V3, d: V3): V3 => {
  const o = sub(v, mul(d, dot(v, d)));
  return len(o) > 1e-4 ? norm(o) : norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
};
const grey = (k: number): V3 => [k, k, k];
/** sRGB hex to linear rgb */
const lin = (hex: number): V3 => {
  const c = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return [c((hex >> 16) & 255), c((hex >> 8) & 255), c(hex & 255)];
};

/** Norway spruce in a closed stand: the crown from a third or more of the way up, narrow, the boughs in whorls that
 *  leave the stem nearly level and fall away, combs of foliage hanging from them; the stem showing near the top. */
function spruce(out: Sink, H: number, R0: number, seed: number) {
  const r = mulberry(Math.floor(seed * 1e6) + 31);
  const R = R0 * (0.92 + 0.16 * r());
  const bark = lin(0x5a463a);
  const r0 = 0.0095 * H;
  const lean: V3 = [(r() - 0.5) * 0.03 * H, 0, (r() - 0.5) * 0.03 * H];
  const axis = (y: number): V3 => { const s = Math.max(0, y / H); return [lean[0] * s * s, y, lean[2] * s * s]; };
  const pts: V3[] = [], rad: number[] = [];
  for (let k = 0; k <= 8; k++) { pts.push(axis(lerp(-0.9, H * 0.985, k / 8))); rad.push(k === 0 ? r0 * 1.5 : lerp(r0, 0.02, (k / 8) ** 0.9)); }
  out.wood.tube(pts, rad, 6, bark, 0.85, 0.55);
  const cb = H * lerp(0.3, 0.42, r()), cl = H - cb;
  const whorls = Math.round(cl / 0.95);
  for (let w = 0; w < whorls; w++) {
    const t = (w + 0.5 * r()) / whorls;
    const y = cb + t * cl * 0.97;
    // a spire: wide at the crown's foot, to nothing at the top; a closed stand's lowest whorls are shorter
    const reach = ((1 - t) ** 0.72 * 0.94 + 0.06) * (0.72 + 0.4 * r()) * (t < 0.12 ? 0.7 + 2.5 * t : 1);
    const nb = t > 0.9 ? 3 : 4 + Math.floor(r() * 2);
    for (let b = 0; b < nb; b++) {
      if (r() < 0.08) continue; // a bough lost: no crown is a cone
      const az = w * 2.4 + (b / nb) * Math.PI * 2 + (r() - 0.5) * 0.9;
      const L = Math.max(0.5, R * reach * (0.8 + 0.35 * r()));
      const o3: V3 = [Math.cos(az), 0, Math.sin(az)];
      const from = axis(y);
      const fall = L * (0.28 + 0.4 * r()) * (0.5 + 0.7 * (1 - t));
      const to: V3 = [from[0] + o3[0] * L, from[1] - fall, from[2] + o3[2] * L];
      const ctl: V3 = [from[0] + o3[0] * L * 0.5, from[1] + L * 0.18, from[2] + o3[2] * L * 0.5];
      const brad = Math.max(0.018, r0 * (1 - t) * 0.3);
      const bp: V3[] = [], br: number[] = [];
      for (let q = 0; q <= 3; q++) { bp.push(bezier(from, ctl, to, q / 3)); br.push(lerp(brad, 0.01, q / 3)); }
      out.wood.tube(bp, br, 3, bark, 0.4, 0.7);
      const shape = norm([o3[0], 0.45, o3[2]]);
      const sprays = Math.max(2, Math.round(L / 0.55));
      for (let s = 0; s < sprays; s++) {
        const u = 0.14 + 0.86 * ((s + r() * 0.7) / sprays);
        const at = bezier(from, ctl, to, u);
        const fa = r() * 6.28;
        const pair = r() < 0.45 ? 2 : 1;
        const length = (1.0 + 0.7 * r()) * (0.68 + 0.42 * u) * (0.75 + 0.45 * (1 - t)) * 1.5;
        for (let c = 0; c < pair; c++) {
          const j = rand3(r);
          const d = norm([o3[0] * 0.22 + j[0] * 0.26, -1, o3[2] * 0.22 + j[2] * 0.26]);
          const face = square([Math.cos(fa + c * 1.7), 0.12, Math.sin(fa + c * 1.7)], d);
          // deeper in the crown (toward the stem, low in it) the needles are darker and the leaf mass less open
          const open = lerp(0.34, 1, u) * lerp(0.55, 1, t);
          const crown = norm([o3[0] * 0.8 + face[0] * 0.25, 0.42, o3[2] * 0.8 + face[2] * 0.25]);
          const tone = lerp(0.74, 1.08, r()) * lerp(0.82, 1.04, u);
          out.leaf.card(at, d, face, length, length * 0.85, CARDS.droop[Math.floor(r() * 2)], crown, open, grey(tone), 0, r() > 0.5, shape, lerp(0.68, 1, u) * lerp(0.6, 1, t), grey(0.95));
        }
      }
      // the bough's own end in leaf along it
      const e0 = bezier(from, ctl, to, 0.45);
      const de = norm(sub(to, e0));
      out.leaf.card(e0, de, square([0, 1, 0], de), len(sub(to, e0)) * 1.35, 0.7, CARDS.spruce[0], norm([o3[0] * 0.6, 0.8, o3[2] * 0.6]), lerp(0.7, 1, t), grey(lerp(0.85, 1.02, r())), 0, r() > 0.5, shape, lerp(0.7, 1, t), grey(0.95));
    }
  }
  // the leader: a few short upright sprays on the last metres
  for (let k = 0; k < 4; k++) {
    const y = H * lerp(0.9, 0.99, k / 3);
    const at = axis(y - 0.5);
    const a = r() * 6.28;
    const d = norm([Math.cos(a) * 0.25, 1, Math.sin(a) * 0.25]);
    out.leaf.card(at, d, square([Math.cos(a + 1.6), 0, Math.sin(a + 1.6)], d), 1.0 + 0.4 * r(), 0.55, CARDS.spruce[0], [0, 1, 0], 1, grey(0.98), 0, r() > 0.5, [0, 1, 0], 1, grey(0.95));
  }
}

/** Silver fir: level boughs carrying flat sprays held out to the light on both sides, the crown fuller and blunter
 *  than a spruce's, rounding off at the top; the bark grey. */
function fir(out: Sink, H: number, R0: number, seed: number) {
  const r = mulberry(Math.floor(seed * 1e6) + 77);
  const R = R0 * (0.92 + 0.16 * r());
  const bark = lin(0x8a8a84);
  const r0 = 0.01 * H;
  const lean: V3 = [(r() - 0.5) * 0.025 * H, 0, (r() - 0.5) * 0.025 * H];
  const axis = (y: number): V3 => { const s = Math.max(0, y / H); return [lean[0] * s * s, y, lean[2] * s * s]; };
  const pts: V3[] = [], rad: number[] = [];
  for (let k = 0; k <= 8; k++) { pts.push(axis(lerp(-0.9, H * 0.97, k / 8))); rad.push(k === 0 ? r0 * 1.45 : lerp(r0, 0.03, (k / 8) ** 0.85)); }
  out.wood.tube(pts, rad, 6, bark, 0.85, 0.55);
  const cb = H * lerp(0.3, 0.45, r()), cl = H - cb;
  // (the whorls a metre apart and the boughs between them: every 0.7 m a tier, so the crown is not a ladder of them)
  const whorls = Math.round(cl / 0.7);
  for (let w = 0; w < whorls; w++) {
    const t = (w + 0.5 * r()) / whorls;
    const y = cb + t * cl * 0.96;
    // fuller than the spruce's spire, and blunt: the last sixth rounds off
    const top = t > 0.8 ? 1 - ((t - 0.8) / 0.2) ** 1.6 * 0.82 : 1;
    const reach = ((1 - t) ** 0.45 * 0.82 + 0.18) * top * (0.75 + 0.35 * r()) * (t < 0.1 ? 0.75 + 2.5 * t : 1);
    const nb = t > 0.88 ? 3 : 4 + Math.floor(r() * 2);
    for (let b = 0; b < nb; b++) {
      if (r() < 0.08) continue;
      const az = w * 2.4 + (b / nb) * Math.PI * 2 + (r() - 0.5) * 0.8;
      const L = Math.max(0.5, R * reach * (0.8 + 0.3 * r()));
      const o3: V3 = [Math.cos(az), 0, Math.sin(az)];
      const side: V3 = [-o3[2], 0, o3[0]];
      const from = axis(y);
      // level, the tip a little up
      const fall = L * (0.04 + 0.1 * r()) * (0.4 + 0.6 * (1 - t));
      const to: V3 = [from[0] + o3[0] * L, from[1] - fall + 0.12 * L * t, from[2] + o3[2] * L];
      const ctl: V3 = [from[0] + o3[0] * L * 0.5, from[1] + L * 0.04, from[2] + o3[2] * L * 0.5];
      const brad = Math.max(0.02, r0 * (1 - t) * 0.3);
      const bp: V3[] = [], br: number[] = [];
      for (let q = 0; q <= 3; q++) { bp.push(bezier(from, ctl, to, q / 3)); br.push(lerp(brad, 0.012, q / 3)); }
      out.wood.tube(bp, br, 3, bark, 0.4, 0.7);
      const shape = norm([o3[0], 0.6, o3[2]]);
      const sprays = Math.max(2, Math.round(L / 0.48));
      for (let s = 0; s < sprays; s++) {
        const u = 0.12 + 0.88 * ((s + r() * 0.6) / sprays);
        const at = bezier(from, ctl, to, u);
        const sgn = s % 2 ? 1 : -1;
        // a flat spray out to the side and forward, its face up but tilted a third of the way to upright about its
        // own length, the next the other way (lying level, a spray seen from the side was nothing, and a fir's crown a
        // stem with sticks: November 6)
        const d = norm([side[0] * sgn * 0.85 + o3[0] * 0.55, (r() - 0.6) * 0.18, side[2] * sgn * 0.85 + o3[2] * 0.55]);
        const perp = norm(cross([0, 1, 0], d));
        const tilt = (0.6 + 0.4 * r()) * (s % 4 < 2 ? 1 : -1);
        const face = square([perp[0] * tilt + (r() - 0.5) * 0.2, 1, perp[2] * tilt + (r() - 0.5) * 0.2], d);
        const length = (0.85 + 0.55 * r()) * (0.7 + 0.4 * (1 - u)) * (0.8 + 0.35 * (1 - t)) * 1.35;
        const open = lerp(0.36, 1, u) * lerp(0.55, 1, t);
        const crown = norm([o3[0] * 0.55, 0.85, o3[2] * 0.55]);
        const tone = lerp(0.7, 0.98, r()) * lerp(0.84, 1.02, u);
        out.leaf.card(at, d, face, length, length * 0.75, CARDS.spruce[0], crown, open, grey(tone), 0, r() > 0.5, shape, lerp(0.7, 1, u) * lerp(0.6, 1, t), grey(0.9));
      }
    }
  }
}

/** Beech in the stand: near-plants' slope beech at forest size, with its larger, fewer cards (the far level's) and
 *  larger and fewer again: two fifths of the cards a square metre, each half again as long, so the crown covers what
 *  it did. */
const FOREST_BEECH = { ...SPECS.beech, per: SPECS.beech.per * 0.42, size: [SPECS.beech.size[0] * 1.55, SPECS.beech.size[1] * 1.55] as [number, number] };
function beech(out: Sink, H: number, R0: number, seed: number) {
  const P: Plant = { kind: 'beech', x: 0, y: 0, z: 0, h: H, r: R0, seed, lod: 1, leaf: [1, 1, 1] };
  crowned(out, P, FOREST_BEECH);
}

const GROWERS: Record<Species, (out: Sink, H: number, R: number, seed: number) => void> = { spruce, fir, beech };

/** One tree of a species, grown at its reference size and packed (see the head of this file). */
export function growTree(species: Species, variant: number): Grown {
  const sink = makeSink();
  const { h, r } = REF[species];
  GROWERS[species](sink, h, r, 0.137 + 0.311 * variant + (species === 'fir' ? 0.05 : species === 'beech' ? 0.09 : 0));
  return pack(sink, species, variant);
}

function pack(sink: Sink, species: Species, variant: number): Grown {
  // ---- foliage: four vertices a card (no fold), in a shuffled order
  const L = sink.leaf;
  const P = L.p.a, U = L.u.a, C = L.c.a, T = L.t.a;
  const cards = L.verts / 4;
  const order = new Uint32Array(cards);
  for (let i = 0; i < cards; i++) order[i] = i;
  const r = mulberry(9001 + variant * 31 + species.length);
  for (let i = cards - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
  const rankOf = new Float32Array(cards);
  for (let k = 0; k < cards; k++) rankOf[order[k]] = (k + 0.5) / cards;
  const leaf = new Float32Array(L.verts * LEAF_STRIDE);
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let c = 0; c < cards; c++) {
    const v0 = c * 4;
    // the card's foot: the middle of its first row (near-plants Leaves.card: row 0 is `at`)
    const ax = (P[v0 * 3] + P[(v0 + 1) * 3]) / 2, ay = (P[v0 * 3 + 1] + P[(v0 + 1) * 3 + 1]) / 2, az = (P[v0 * 3 + 2] + P[(v0 + 1) * 3 + 2]) / 2;
    for (let k = 0; k < 4; k++) {
      const v = v0 + k, o = v * LEAF_STRIDE;
      leaf[o] = P[v * 3]; leaf[o + 1] = P[v * 3 + 1]; leaf[o + 2] = P[v * 3 + 2];
      leaf[o + 3] = T[v * 3]; // tone (the tint is grey: one factor)
      leaf[o + 4] = U[v * 2]; leaf[o + 5] = U[v * 2 + 1];
      leaf[o + 6] = rankOf[c]; leaf[o + 7] = C[v * 4 + 3];
      leaf[o + 8] = C[v * 4]; leaf[o + 9] = C[v * 4 + 1]; leaf[o + 10] = C[v * 4 + 2];
      leaf[o + 11] = ax; leaf[o + 12] = ay; leaf[o + 13] = az;
      for (let a = 0; a < 3; a++) { box[a] = Math.min(box[a], P[v * 3 + a]); box[a + 3] = Math.max(box[a + 3], P[v * 3 + a]); }
    }
  }
  const leafIndex = new Uint32Array(cards * 6);
  for (let k = 0; k < cards; k++) {
    const b = order[k] * 4;
    leafIndex.set([b, b + 1, b + 3, b, b + 3, b + 2], k * 6);
  }
  // ---- wood: the first tube grown is the stem; after the rest, the stem again as a post of three rings of four
  const W = sink.wood;
  const full = W.i.n;
  {
    const seg = species === 'beech' ? 5 : 6, rings = species === 'beech' ? 7 : 9;
    const ring = (k: number): [V3, number] => {
      let x = 0, y = 0, z = 0;
      for (let s = 0; s < seg; s++) { const v = (k * (seg + 1) + s) * 3; x += W.p.a[v]; y += W.p.a[v + 1]; z += W.p.a[v + 2]; }
      const c: V3 = [x / seg, y / seg, z / seg], v0 = k * (seg + 1) * 3;
      return [c, Math.hypot(W.p.a[v0] - c[0], W.p.a[v0 + 2] - c[2])];
    };
    const picks = [0, Math.round((rings - 1) * 0.45), rings - 1].map(ring);
    const t0 = 3;
    W.tube(picks.map((p) => p[0]), picks.map((p) => p[1]), 4, [W.t.a[0], W.t.a[1], W.t.a[2]], W.t.a[t0], W.t.a[t0]);
  }
  const wood = new Float32Array(W.verts * WOOD_STRIDE);
  for (let v = 0; v < W.verts; v++) {
    const o = v * WOOD_STRIDE;
    wood[o] = W.p.a[v * 3]; wood[o + 1] = W.p.a[v * 3 + 1]; wood[o + 2] = W.p.a[v * 3 + 2];
    wood[o + 3] = W.n.a[v * 3]; wood[o + 4] = W.n.a[v * 3 + 1]; wood[o + 5] = W.n.a[v * 3 + 2];
    wood[o + 6] = W.u.a[v * 2]; wood[o + 7] = W.u.a[v * 2 + 1];
    wood[o + 8] = W.t.a[v * 4]; wood[o + 9] = W.t.a[v * 4 + 1]; wood[o + 10] = W.t.a[v * 4 + 2]; wood[o + 11] = W.t.a[v * 4 + 3];
  }
  const woodIndex = W.i.done();
  // (the stem's indices: the conifers' 9 rings of 6 sides; the beech's 7 rings of 5, near-plants' far stem)
  const stem = species === 'beech' ? 6 * 5 * 6 : 8 * 6 * 6;
  box[1] = Math.min(box[1], 0);
  return { species, variant, leaf, leafIndex, cards, wood, woodIndex, stem: Math.min(stem, full), full, lite: woodIndex.length - full, box };
}
