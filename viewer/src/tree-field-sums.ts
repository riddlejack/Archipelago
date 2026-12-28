// Every tree of a world as the graphics card is told of it: read out of the survey's records, the far ones parted into the few
// or the grove they stand for, each with its size, its kind, its turn and its colour this month, and all of them put in order
// by squares of ground. Worked out in a worker (aside.ts) for trees.ts: a quarter of a million trees are two seconds of work.
import { mulberry } from './random';
import { season, stand, turning, type Species } from './tree-grow';
import { ROWS, VARS } from './tree-sums';

const TILE = 160; // metres of ground looked over at once
export const PER = 1023; // trees along a row of the texture of trees, three texels each
/** a recipe's green is a leaf as a photo shows it, held to the light; measured, a leaf gives back about a tenth of green light and less of the rest */
const LEAF = 0.58;
/** a crown as a whole is darker than its leaves: they shade each other */
const SEEN = 0.65;

/** a turn more than any tree is given says that snow lies under it */
const SNOWED = Math.PI * 2;

const size = (h: number, r: number) => (Math.cbrt(h * r * r) / 6) ** 0.85;
const stays = (h: number) => Math.min(1.5, Math.max(0.30, (h / 18) ** 0.75));

export const groves = (sp: Species, kinds: Species[]) => kinds[sp.id].cards >= 1200; // small things need none

/** what the records say of how far it is to the next, of one that holds on in a wall of rock: it keeps the height it was given */
const HELD = 127;

export type Records = { grove: Uint8Array; held: Uint8Array; apart: Uint8Array; snow: Uint8Array; n: number; xyz: Float32Array; h: Float32Array; r: Float32Array; kind: Uint8Array; seed: Uint8Array; rgb: Float32Array };
export const blank = (n: number): Records => ({ n, grove: new Uint8Array(n), held: new Uint8Array(n), apart: new Uint8Array(n), snow: new Uint8Array(n), xyz: new Float32Array(n * 3), h: new Float32Array(n), r: new Float32Array(n), kind: new Uint8Array(n), seed: new Uint8Array(n), rgb: new Float32Array(n * 3) });

function read(raw: ArrayBuffer, n: number, kinds: Species[]): Records {
  const f = new Float32Array(raw), b = new Uint8Array(raw), t = blank(n);
  const lin = Float64Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  for (let i = 0; i < n; i++) {
    const o = i * 20;
    for (let c = 0; c < 3; c++) { t.xyz[i * 3 + c] = f[i * 5 + c]; t.rgb[i * 3 + c] = lin[b[o + 16 + c]]; }
    t.h[i] = b[o + 12] / 3;
    t.r[i] = b[o + 13] / 20;
    t.kind[i] = kinds[b[o + 14]] ? b[o + 14] : 0;
    t.seed[i] = b[o + 15];
    t.apart[i] = b[o + 19] & 127;
    if (t.apart[i] === HELD) { t.apart[i] = 0; t.held[i] = 1; }
    t.snow[i] = b[o + 19] >> 7;
  }
  return t;
}

/** Squares of ground by number, for finding what stands near what. Two far-apart squares may share a number; it hardly shows. */
const BINS = 1 << 18;
const bin = (x: number, z: number, s: number) => ((Math.imul(Math.floor(x / s), 73856093) ^ Math.imul(Math.floor(z / s), 19349663)) >>> 0) % BINS;

/**
 * Far from where the photo was taken one record stands for a patch of canopy, and says how far it is to the next. The patch
 * is drawn as one tree while one fills it, then as a few on the slope its neighbours stand on, some of them of the
 * neighbours' kinds, and from there on as one picture of a whole grove, as broad as the patch and a little over.
 */
function part(t: Records, most: number, kinds: Species[], on: Floor[] = []): Records {
  const S = 45, crown = (i: number) => t.h[i] * (kinds[t.kind[i]].r / kinds[t.kind[i]].h);
  // (the second half: a world made before records said so. A low palm is as broad as a tall one, and no patch)
  const patch = (i: number) => t.held[i] ? 0 : t.apart[i] || (t.r[i] > 2.2 * crown(i) && !kinds[t.kind[i]].headed ? t.r[i] * 1.77 : 0);
  let few = 5, sum = 0;
  const inGroves = (i: number, p: number) => groves(kinds[t.kind[i]], kinds) && p * 0.72 > crown(i) * stand(kinds[t.kind[i]]).wide * 0.72
    && p * 0.72 < t.h[i] * 0.8 * Math.sqrt(few); // (a picture of a grove laid out far wider than its trees are tall is a dark dash on the slope: young ones stand singly)
  const share = (i: number) => {
    const p = patch(i);
    if (!p) return 1;
    if (inGroves(i, p)) return Math.max(1, Math.min(few - 1, Math.round((p * 0.72 / (crown(i) * stand(kinds[t.kind[i]]).wide * 1.6)) ** 2)));
    return Math.max(1, Math.min(few, Math.round((p / (2.3 * crown(i))) ** 2)));
  };
  for (; ; few--) { sum = 0; for (let i = 0; i < t.n; i++) sum += share(i); if (sum <= most || few < 2) break; }
  const head = new Int32Array(BINS).fill(-1), next = new Int32Array(t.n), out = blank(sum), r = mulberry(21);
  for (let i = 0; i < t.n; i++) { const b = bin(t.xyz[i * 3], t.xyz[i * 3 + 2], S); next[i] = head[b]; head[b] = i; }
  let o = 0;
  const put = (x: number, y: number, z: number, h: number, rr: number, kind: number, seed: number, from: number, grove = 0) => {
    out.xyz[o * 3] = x; out.xyz[o * 3 + 1] = y; out.xyz[o * 3 + 2] = z; out.h[o] = h; out.r[o] = rr; out.kind[o] = kind; out.seed[o] = seed; out.grove[o] = grove; out.snow[o] = t.snow[from]; out.held[o] = grove ? 0 : t.held[from];
    for (let c = 0; c < 3; c++) out.rgb[o * 3 + c] = t.rgb[from * 3 + c];
    o++;
  };
  for (let i = 0; i < t.n; i++) {
    const p = patch(i), k = share(i), x = t.xyz[i * 3], y = t.xyz[i * 3 + 1], z = t.xyz[i * 3 + 2], c0 = crown(i);
    if (!p) { put(x, y, z, t.h[i], t.r[i], t.kind[i], t.seed[i], i); continue; }
    const g = inGroves(i, p), each = p / Math.sqrt(k);
    if (k < 2) { put(x, y, z, t.h[i], g ? each * 0.72 : Math.min(c0 * 1.35, Math.max(c0 * 0.85, each * 0.62)), t.kind[i], t.seed[i], i, g ? 1 : 0); continue; }
    // the lie of the land, from the feet of the trees around
    let xx = 60, zz = 60, xz = 0, xy = 0, zy = 0, seen = 0, low = y, high = y;
    const near: number[] = [i];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let j = head[bin(x + a * S, z + b * S, S)]; j >= 0 && seen < 24; j = next[j]) {
      const dx = t.xyz[j * 3] - x, dz = t.xyz[j * 3 + 2] - z, dy = t.xyz[j * 3 + 1] - y, q = dx * dx + dz * dz;
      if (j === i || q > 4 * S * S) continue;
      const w = 1 / (1 + q / 400);
      xx += w * dx * dx; zz += w * dz * dz; xz += w * dx * dz; xy += w * dx * dy; zy += w * dz * dy;
      near.push(j); seen++; low = Math.min(low, y + dy); high = Math.max(high, y + dy);
    }
    const det = xx * zz - xz * xz, gx = (xy * zz - zy * xz) / det, gz = (zy * xx - xy * xz) / det, turn = r() * 6.28;
    let stood = 0;
    for (let c = 0; c < k; c++) {
      const q = p * 0.56 * Math.sqrt((c + 0.3 + r() * 0.6) / k);
      // (one that would come up in a road, a house or a river looks for a place on the other sides of its patch)
      let a = turn + c * 2.39996, on_ = open(on, x + Math.cos(a) * q, z + Math.sin(a) * q);
      for (let e = 1; e < 6 && !on_; e++) on_ = open(on, x + Math.cos(a += 1.0472) * q, z + Math.sin(a) * q);
      if (!on_) continue;
      stood++;
      const dx = Math.cos(a) * q, dz = Math.sin(a) * q;
      const from = c && r() < 0.35 ? near[Math.floor(r() * near.length)] : i, sp = kinds[t.kind[from]], h = (from === i ? t.h[i] : Math.min(t.h[from], t.h[i] * 1.15)) * (0.78 + 0.30 * r());
      const own = h * (sp.r / sp.h), grove = g && groves(sp, kinds), rr = (grove ? each * 0.72 : Math.min(own * 1.35, Math.max(own * 0.85, each * 0.62))) * (0.86 + 0.28 * r());
      put(x + dx, Math.min(high, Math.max(low, y + gx * dx + gz * dz)), z + dz, h, rr, t.kind[from], Math.floor(r() * 256), i, grove ? 1 : 0);
    }
    if (!stood) put(x, y, z, t.h[i], Math.min(c0 * 1.35, Math.max(c0 * 0.85, each * 0.62)), t.kind[i], t.seed[i], i); // itself, where the survey saw it
  }
  return o < sum ? cut(out, o) : out;
}

/** What the ground is, square by square, the finest sheet first: where a tree that is not in the survey may stand. */
export interface Floor { classes: Uint8Array; n: number; half: number; cx: number; cz: number }
const SHUT = new Set([3, 4, 7, 11, 12, 13, 14, 15]); // tar, paving, gravel, beds of rivers, cobbles, pitches, roofs, planks (plant-ground.ts)
const ROOF = 14;
/** The squares round a spot in which no house may stand, as steps across and down a sheet, for how fine it is. In eight directions alone a shed slipped through between two of them. */
const rounds = new Map<number, Int16Array>();
function round(fine: number): Int16Array {
  let r = rounds.get(fine);
  if (r) return r;
  const seen = new Set<string>(), l: number[] = [];
  for (const [far, of] of [[1.1, 8], [2.2, 12], [3.2, 16]]) {
    const e = far * fine;
    if (e >= 0.5) for (let k = 0; k < of; k++) { const u = Math.round(Math.cos((k / of) * 6.2832) * e), v = Math.round(Math.sin((k / of) * 6.2832) * e), key = `${u} ${v}`; if (!seen.has(key)) { seen.add(key); l.push(u, v); } }
  }
  rounds.set(fine, (r = Int16Array.from(l)));
  return r;
}
function open(on: Floor[], x: number, z: number): boolean {
  for (const { classes, n, half, cx, cz } of on) {
    const u = Math.floor(((x - cx + half) / (2 * half)) * n), v = Math.floor(((z - cz + half) / (2 * half)) * n);
    if (u < 0 || v < 0 || u >= n || v >= n) continue;
    if (SHUT.has(classes[v * n + u])) return false;
    // (nor right against a house, all round: a draft marks only what lies a step inside the walls)
    const r = round(n / (2 * half));
    for (let k = 0; k < r.length; k += 2) if (classes[Math.min(n - 1, Math.max(0, v + r[k + 1])) * n + Math.min(n - 1, Math.max(0, u + r[k]))] === ROOF) return false;
    return true;
  }
  return true;
}

/** The first `n` of them. */
const cut = (t: Records, n: number): Records => ({ n, grove: t.grove.slice(0, n), held: t.held.slice(0, n), apart: t.apart.slice(0, n), snow: t.snow.slice(0, n), xyz: t.xyz.slice(0, n * 3), h: t.h.slice(0, n), r: t.r.slice(0, n), kind: t.kind.slice(0, n), seed: t.seed.slice(0, n), rgb: t.rgb.slice(0, n * 3) });

/** How closed the wood is over each tree, 0 to 1: the crowns standing round it that reach as high. And `lone`, how closed on its most open side: a tree at a wood's edge keeps its low boughs. */
function crowding(t: Records): { crowd: Float32Array; lone: Float32Array } {
  const S = 7, tall = [0, 5, 10, 16, 24], Q = tall.length, sum = new Float32Array(BINS * Q), out = new Float32Array(t.n), lone = new Float32Array(t.n);
  for (let i = 0; i < t.n; i++) {
    const b = bin(t.xyz[i * 3], t.xyz[i * 3 + 2], S) * Q, a = Math.PI * t.r[i] ** 2;
    for (let q = 0; q < Q && tall[q] < t.h[i]; q++) sum[b + q] += a;
  }
  const cell = S * S * 7 * 0.75;
  for (let i = 0; i < t.n; i++) {
    let q = 0, s = 0;
    const own = Math.PI * t.r[i] ** 2, side = [0, 0, 0, 0];
    while (q + 1 < Q && tall[q + 1] < t.h[i] * 0.85) q++;
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) {
      const a = sum[bin(t.xyz[i * 3] + x * S, t.xyz[i * 3 + 2] + z * S, S) * Q + q] * (x || z ? 0.75 : 1);
      s += a;
      if (x) side[x < 0 ? 0 : 1] += a;
      if (z) side[z < 0 ? 2 : 3] += a;
    }
    out[i] = Math.min(1, Math.max(0, (s - own) / cell));
    lone[i] = Math.min(out[i], out[i] * 0.3 + Math.min(...side) / (cell * 0.32) * 0.7);
  }
  return { crowd: out, lone };
}

/** The order that puts neighbours together, and where each square of ground begins in it. */
function tiles(t: Records): { order: Uint32Array; starts: number[] } {
  const of = new Int32Array(t.n), names = new Map<number, number>(), many: number[] = [];
  for (let i = 0; i < t.n; i++) {
    const k = (Math.floor(t.xyz[i * 3] / TILE) + 5000) * 10000 + Math.floor(t.xyz[i * 3 + 2] / TILE) + 5000;
    let q = names.get(k);
    if (q === undefined) { names.set(k, (q = many.length)); many.push(0); }
    many[(of[i] = q)]++;
  }
  const order = new Uint32Array(t.n), starts: number[] = [], at: number[] = [];
  let sum = 0;
  for (const m of many) { starts.push(sum); at.push(sum); sum += m; }
  for (let i = 0; i < t.n; i++) order[at[of[i]]++] = i;
  return { order, starts };
}


/**
 * A palm grows its whole head first and then only a longer stem. So a low one is no small copy of a tall one: it is as big as its crown says, and
 * what its stem is too long by stands under the ground. How tall it is drawn, how wide, and how deep its foot lies.
 */
export function rooted(sp: Species, h: number, r: number): [h: number, r: number, deep: number] {
  const s = Math.max(Math.min(1.25, Math.max(0.78, r / sp.r)), Math.min(1.15, h / sp.h)), full = sp.h * s;
  return [Math.max(h, full), sp.r * s, Math.max(0, full - h)];
}

export interface FieldAsk {
  /** the survey's records and how many there are, or trees set out by hand */
  from: { raw: ArrayBuffer; n: number } | Records;
  /** most trees, once the far records are parted */
  most: number;
  /** the ground near the middle, for those that a patch is parted into */
  on?: Floor[];
  /** every kind as it is, and as it stands this month: by number, with gaps */
  kinds: Species[]; sorts: Species[];
  /** the season at every 40 m of height, from 4 km under the origin */
  when: ReturnType<typeof season>[];
  /** by kind, the season of those that stand otherwise than the rest */ apart?: Record<number, ReturnType<typeof season>>;
  /** x, z and the color that some were seen to be, linear */ own?: number[][];
}
export function treeField(ask: FieldAsk): { n: number; data: Float32Array; facing: Float32Array; present: number[]; tiles: Float32Array; bounds: Float32Array; sunk: Float32Array; held: Uint8Array } {
  const { from, kinds, sorts, when, apart = {} } = ask, own = new Map(ask.own?.map(([x, z, ...c]) => [`${x} ${z}`, c]));
  const rec = 'raw' in from ? part(read(from.raw, from.n, kinds), ask.most, kinds, ask.on) : from;
  const n = rec.n, rows = Math.ceil(n / PER), d = new Float32Array(PER * 3 * rows * 4), f = new Float32Array(n * 3), sunk = new Float32Array(n), held = new Uint8Array(n);
  const seen = new Uint8Array(256);
  for (let i = 0; i < n; i++) seen[rec.kind[i]] = 1;
  const present = kinds.filter((s) => seen[s.id]).map((s) => s.id);
  const slot = new Int32Array(256).fill(0);
  present.forEach((k, i) => (slot[k] = i));
  const { crowd, lone } = crowding(rec), rnd = mulberry(5), usual = [0.050, 0.072, 0.024];
  const { order, starts } = tiles(rec);
  for (let j = 0; j < n; j++) {
    const i = order[j], k = j * 12, sp = sorts[rec.kind[i]], s = rec.seed[i], light = 0.76 + 0.52 * rnd(), warm = (rnd() - 0.42) * 0.20, told = rec.h[i] * (0.97 + 0.06 * rnd()), [h, r, low] = sp.headed && !rec.grove[i] ? rooted(sp, told, rec.r[i]) : [told, rec.r[i], 0], now = apart[sp.id] ?? when[Math.min(199, Math.max(0, Math.round(rec.xyz[i * 3 + 1] / 40) + 100))];
    d[k] = rec.xyz[i * 3]; d[k + 1] = rec.xyz[i * 3 + 1] - low; sunk[j] = low; d[k + 2] = rec.xyz[i * 3 + 2]; d[k + 3] = h;
    d[k + 4] = rnd() < 0.5 ? -r : r; d[k + 5] = slot[sp.id] * ROWS + (rec.grove[i] ? VARS : 0) + (rec.grove[i] ? 0 : 1) * Math.min(VARS - 1, Math.max(0, Math.floor((lone[i] * 1.5 + ((s / 255) - 0.5) * 1.1) * VARS))); d[k + 6] = rnd(); d[k + 7] = rnd() * 6.283 + (rec.snow[i] ? SNOWED : 0);
    // half its kind's own green, half what the satellite saw there
    const grey = (sp.leaf[0] + sp.leaf[1] * 2 + sp.leaf[2]) / 4;
    const bare = sp !== kinds[sp.id], gold = now.autumn > 0 && !bare ? turning(kinds[sp.id], rnd()) : null, far = gold ? Math.min(1, now.autumn * (0.5 + 0.9 * rnd())) : 0;
    // (how light it was, for the most part: at ten metres a pixel its hue is half that of the dry grass and the paving beside the tree)
    const hues = [0, 1, 2].map((c) => rec.rgb[i * 3 + c] / usual[c]), lum = Math.max(1e-4, hues[0] * 0.3 + hues[1] * 0.55 + hues[2] * 0.15);
    for (let c = 0; c < 3; c++) d[k + 8 + c] = bare ? sp.leaf[c] * (0.8 + 0.4 * light) * 0.80 : (sp.leaf[c] * 0.80 + grey * 0.20) * LEAF * Math.min(1.5, Math.max(0.65, lum)) ** 0.5 * Math.min(1.6, Math.max(0.6, hues[c] / lum)) ** 0.2 * light * (1 + warm * [1, 0.15, -0.6][c]);
    // the green goes first and leaves a leaf yellow; the copper of a beech and the red of a maple come after it
    if (gold) {
      const bright = (gold[0] * 0.3 + gold[1] * 0.6 + gold[2] * 0.1) * light * 0.72, first = Math.min(1, far / 0.6), then = Math.max(0, (far - 0.6) / 0.4);
      for (let c = 0; c < 3; c++) { const yellow = [1.10, 1.08, 0.15][c] * bright, to = yellow + (gold[c] * light * 0.72 - yellow) * then; d[k + 8 + c] += (to - d[k + 8 + c]) * first; }
    }
    // up the hill the leaves are down, or not out yet, while they hang here: only the colour says so
    const early = !bare && sp.turns ? now.bare ** 1.5 * (0.5 + 0.5 * rnd()) : 0;
    if (early) for (let c = 0; c < 3; c++) d[k + 8 + c] += ([0.108, 0.096, 0.056][c] * light - d[k + 8 + c]) * early;
    // new leaves are thin: half the green in them gives back as much more red as green, so they are light and fresh, not yellow; and no two trees are as far along
    const young = !bare && now.fresh > 0 && sp.turns ? now.fresh * (0.35 + 0.65 * rnd()) : 0;
    if (young) for (let c = 0; c < 3; c++) d[k + 8 + c] *= 1 + young * [0.45, 0.48, 0.12][c];
    const as = !bare && own.get(`${rec.xyz[i * 3]} ${rec.xyz[i * 3 + 2]}`);
    if (as) for (let c = 0; c < 3; c++) d[k + 8 + c] = as[c] * SEEN * (0.85 + 0.27 * (light - 0.76) / 0.52);
    d[k + 11] = rec.grove[i] ? 0.8 : crowd[i];
    held[j] = rec.held[i];
    f[j * 3] = sp.cards; f[j * 3 + 1] = size(h, r); f[j * 3 + 2] = stays(h);
  }
  starts.push(n);
  const squares = new Float32Array((starts.length - 1) * 6), bounds = new Float32Array((starts.length - 1) * 5);
  for (let q = 0; q + 1 < starts.length; q++) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = starts[q]; i < starts[q + 1]; i++) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], d[i * 12 + c]); hi[c] = Math.max(hi[c], d[i * 12 + c] + (c === 1 ? d[i * 12 + 3] : 0)); }
    squares.set([starts[q], starts[q + 1], (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 8], q * 6);
    bounds.set([lo[0] - 8, lo[2] - 8, hi[0] + 8, hi[2] + 8, hi[1] + 1], q * 5);
  }
  return { n, data: d, facing: f, present, tiles: squares, bounds, sunk, held };
}
