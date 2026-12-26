// The search for a photo's camera: from a rough spot to the pixel, by drawing the world small a few hundred times and comparing shapes.
//   1. look round from every spot on a grid: the photo's near and far, laid level, is slid along the whole horizon at once (`around`)
//   2. from the likeliest few, all numbers of the camera climb together (`climb`), first on shapes, then on the lines themselves
import { at, likely } from './lens';
import { type View, lens, matrix, rotation, vfov } from './camera';
import { type Tile, Draw, GROUND, HOUSE, LOW, SKY, SPAN, level, metres } from './draw';
import { FFT } from './fft';
import { FAR, type Picture, type Upright, blur, distances, edges, goes, gray, resize, slopes, tilt, upright } from './reading';
import { Judge, SLACK, spread } from './score';
import type { Guess, Reading, Scene } from './types';

const RAD = Math.PI / 180;
/** The all-round picture: so many columns for the whole circle, so many rows from UP down to DOWN degrees. */
const NX = 512, DEG = 360 / NX, UP = 66, DOWN = -27, NY = 66, ROW = (UP - DOWN) / NY;
/** Its four faces are drawn this large. */
const FACE = 112, TALL = 176, TOP = Math.tan((UP + 1) * RAD) * 1, BOTTOM = Math.tan((DOWN - 1) * RAD) * 1;
/** The photo's own scale of near and far is not known; these are tried, one over meters for its nearest. */
const SCALES = [0.03, 0.12], FINER = [0.02, 0.05, 0.12];
const form = (q: number) => Math.log(q + 0.004);
/** The same for a distance as the card writes it. */
const formed = metres.map((d) => form(1 / d)), nothing = form(0);

/** How much it counts beside the shapes whether what the photo shows (house, tree, water, road, sky) goes with the world. */
export const SHOWN = 3;
/** What a view loses at the rim of where it was told to look: leaving the likeliest spot has to be earned. */
const STRAY = 0.12;
/** The same where the direction is known as well: whoever knows that has seen the spot on a map. */
const HELD = 0.25;
/** What a lens loses that the photo itself speaks against. */
const LENS = 0.8;
export interface Found { view: View; score: number }
interface Pattern { f: number; pitch: number; roll: number; from: number; near: Float64Array[][]; mask: Float64Array[]; sky: Float64Array[] | null; count: number; norms: number[]; skyNorm: number; wide: number; /** rows it reaches into */ rows: number[]; /** for sky, a house and far ground, how much better each point goes with it than with ground close by; and that itself, summed */ goes: Float64Array[][]; plain: number }
/** The photo at the size of the climb. */
export interface Small { w: number; h: number; k: number; near: Float32Array[] | null; sky: Uint8Array; skies: number; steps: Float32Array | null; lines: Float32Array; /** 1 on its own steps in depth and along its skyline */ own: Uint8Array; /** how well each pixel goes with sky, a house, ground close by and far ground */ goes: Float32Array[] | null }
/** The photo's lines by direction, for the last steps. */
export interface Fine { w: number; h: number; k: number; far: Float32Array[]; /** how far the nearest border of the sky is, and the nearest step in depth */ sky: Float32Array | null; steps: Float32Array | null }

export class Finder {
  private fft = new FFT(NX); private lookup: Int32Array; private stretch: Float32Array; private small: Small; private fine: Fine; private judge: Judge | null; private high: { a: Uint8Array; x0: number; z0: number; step: number; n: number } | null = null;
  /** the lens in pixels, where somebody guessed it */ private about: number | null; readonly up: Upright; readonly fs: number[]; drawn = 0;
  constructor(readonly draw: Draw, readonly scene: Scene, readonly photo: Picture, readonly read: Reading, readonly guess: Guess, onCard = true) {
    const long = Math.max(photo.w, photo.h), about = guess.vfov == null && guess.across ? long / 2 / Math.tan((guess.across * RAD) / 2) : null; this.about = about;
    const given = guess.vfov != null ? [guess.vfov].flat() : null, wide = (v: number) => (2 * Math.atan(long / 2 / lens(photo.h, v))) / RAD;
    const fovs = given ? given.flatMap((v) => [wide(v) * 0.92, wide(v), wide(v) * 1.08]) : [...new Set([28, 36, 46, 58, 72, ...(guess.across ? [guess.across * 0.88, guess.across * 1.13] : [])])];
    this.up = upright(photo, [...fovs].sort((a, b) => b - a)); this.up.level = read.level; this.fs = given ? given.map((v) => lens(photo.h, v)) : read.lens ? likely(read.lens, 5) : this.up.f;
    // which pixel of the four faces every point of the all-round picture lies in, and how much longer its ray is than its distance along the view
    this.lookup = new Int32Array(NX * NY); this.stretch = new Float32Array(NX * NY);
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const a = (i + 0.5) * DEG, e = (UP - (j + 0.5) * ROW) * RAD, face = Math.round(a / 90) % 4, b = (((a - face * 90 + 540) % 360) - 180) * RAD, u = Math.tan(b), v = Math.tan(e) / Math.cos(b);
      const x = Math.max(0, Math.min(FACE - 1, Math.floor(((u + 1) / 2) * FACE))), y = Math.floor(((v - BOTTOM) / (TOP - BOTTOM)) * TALL);
      this.lookup[j * NX + i] = y < 0 || y >= TALL ? -1 : y * FACE * 4 + face * FACE + x; this.stretch[j * NX + i] = Math.log2(Math.sqrt(1 + u * u + v * v)) / SPAN * 65535;
    }
    this.small = this.shrink(176); this.fine = this.lined(512); this.judge = onCard ? Judge.made(draw, this.small, this.fine) : null;
  }
  /** Heights of the ground and of the further levels there. */
  private floors(x: number, z: number): number[] {
    const out: number[] = [];
    for (const g of this.scene.ground) { const y = level(g, x, z); if (!Number.isNaN(y)) { out.push(y); break; } }
    for (const g of this.scene.floors ?? []) { const y = level(g, x, z); if (!Number.isNaN(y)) out.push(y); }
    return out;
  }
  /** Every height one can stand at there, eyes included. */
  eyes(x: number, z: number): number[] {
    const eye = this.guess.eye ?? 1.6, out: number[] = [];
    for (const y of [...this.floors(x, z), this.deck(x, z)]) if (!Number.isNaN(y) && !out.some((o) => Math.abs(o - y - eye) < 0.7)) out.push(y + eye);
    return out;
  }
  /** A bridge, a terrace, an upper street: something wide and flat that is not the ground, seen from above. The top of a house counts only
   *  where it is as high as a street close by. NaN where there is none. */
  private deck(x: number, z: number): number {
    const { a, x0, z0, step, n } = this.plan(), i = Math.floor((x - x0) / step), j = Math.floor((z0 - z) / step), q = Math.max(1, Math.round(1.2 / step)); let sum = 0;
    if (i < q || j < q || i >= n - q || j >= n - q || a[(j * n + i) * 4 + 3] === GROUND) return NaN;
    const height = (k: number) => ((a[k] * 256 + a[k + 1]) / 65535) * 10000 - 1000, own = height((j * n + i) * 4);
    for (let v = -q; v <= q; v += q) for (let u = -q; u <= q; u += q) { const k = ((j + v) * n + i + u) * 4, y = height(k); if (a[k + 3] === GROUND || a[k + 2] || Math.abs(y - own) > 0.6) return NaN; sum += y; }
    if (a[(j * n + i) * 4 + 3] !== HOUSE) return sum / 9;
    for (const far of [12, 25, 40]) for (let t = 0; t < 8; t++) { const u = x + far * Math.cos(t * Math.PI / 4), v = z + far * Math.sin(t * Math.PI / 4); if (this.floors(u, v).some((y) => Math.abs(y - own) < 1)) return sum / 9; }
    return NaN;
  }
  private nearest(x: number, z: number, y: number): number { let best = NaN; for (const e of this.eyes(x, z)) if (!(Math.abs(e - y) >= Math.abs(best - y))) best = e; return best; }
  /** The place from above: heights and kinds. */
  private plan(): NonNullable<Finder['high']> {
    if (!this.high) {
      const [x0, x1, z0, z1] = this.circles.reduce((b, c) => [Math.min(b[0], c.x - c.error), Math.max(b[1], c.x + c.error), Math.min(b[2], c.z - c.error), Math.max(b[3], c.z + c.error)], [Infinity, -Infinity, Infinity, -Infinity]), X = (x0 + x1) / 2, Z = (z0 + z1) / 2, half = Math.max(x1 - x0, z1 - z0) * 0.65 + 40, n = half < 300 ? 512 : 1024, m = new Float32Array([1 / half, 0, 0, -X / half, 0, 0, -1 / half, Z / half, 0, -1 / 4000, 0, 0, 0, 0, 0, 1]);
      this.high = { a: this.draw.tiles([{ x: 0, y: 0, w: n, h: n, matrix: m, eye: [0, 0, 0], back: [0, 1, 0], f: 1e9, fine: 0 }], n, n, 0, true), x0: X - half, z0: Z + half, step: (2 * half) / n, n };
    }
    return this.high;
  }
  /** Whether a house stands over that spot; one that ends below the eye is none to somebody high up. */
  private indoors(x: number, z: number): boolean {
    const { a, x0, z0, step, n } = this.plan(), i = Math.floor((x - x0) / step), j = Math.floor((z0 - z) / step), k = (j * n + i) * 4, up = this.guess.eye ?? 1.6;
    if (i < 0 || j < 0 || i >= n || j >= n || a[k + 3] !== HOUSE || !Number.isNaN(this.deck(x, z))) return false;
    return up < 6 || !(((a[k] * 256 + a[k + 1]) / 65535) * 10000 - 1000 < (this.floors(x, z)[0] ?? NaN) + up - 1);
  }
  private get circles(): { x: number; z: number; error: number }[] { return [this.guess, ...(this.guess.also ?? [])]; }
  /** How far outside every circle it was told of a spot lies: 1 is the rim of the nearest. */
  private outside(x: number, z: number): number { let best = Infinity; for (const c of this.circles) best = Math.min(best, Math.hypot(x - c.x, z - c.z) / c.error); return best; }
  spots(): [number, number, number][] { const out: [number, number, number][] = []; this.circles.forEach((c, i) => this.within(c, i, out)); return out; }
  private apart(error: number): number { return Math.max(3, Math.min(16, error / 2.5)) * (error > 250 ? error / 250 : 1); }
  /** Meters between the spots of the first look round. */
  get step(): number { return this.apart(this.guess.error); }
  private within({ x, z, error }: { x: number; z: number; error: number }, before: number, out: [number, number, number][]): void {
    const step = this.apart(error), n = Math.ceil(error / step), done = this.circles.slice(0, before);
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      const u = (i + (j & 1) / 2) * step, v = j * step;
      if (Math.hypot(u, v) > error || done.some((c) => Math.hypot(x + u - c.x, z + v - c.z) < c.error) || this.indoors(x + u, z + v)) continue;
      for (const y of this.eyes(x + u, z + v)) out.push([x + u, y, z + v]);
    }
  }
  /** The photo's near and far laid level, as it would lie in an all-round picture. */
  private pattern(f: number): Pattern | null {
    const { photo, read } = this, [pitch, roll] = this.tilt(f), r = rotation(0, pitch, roll), half = Math.min(75, Math.atan(Math.hypot(photo.w, photo.h) / 2 / f) / RAD + 10), wide = 2 * Math.round(half / DEG), n = NX * NY;
    const near = SCALES.map(() => new Float64Array(n)), mask = new Float64Array(n), sky = new Float64Array(n), like = read.shows ? goes(read.shows, read.w, read.h) : null, fits = like ? [0, 1, 3].map(() => new Float64Array(n)) : [], kx = read.w / photo.w, ky = read.h / photo.h;
    let count = 0, skies = 0, plain = 0;
    for (let j = 0; j < NY; j++) for (let i = 0; i < wide; i++) {
      const a = ((i + 0.5) * DEG - (wide * DEG) / 2) * RAD, e = (UP - (j + 0.5) * ROW) * RAD, x = Math.sin(a) * Math.cos(e), y = Math.sin(e), z = -Math.cos(a) * Math.cos(e);
      const d = -(x * r[2] + y * r[5] + z * r[8]);
      if (d < 0.05) continue;
      const u = photo.w / 2 + (f * (x * r[0] + y * r[3] + z * r[6])) / d, v = photo.h / 2 - (f * (x * r[1] + y * r[4] + z * r[7])) / d;
      if (u < 0 || v < 0 || u >= photo.w || v >= photo.h) continue;
      const o = j * NX + i, k = Math.floor(v * ky) * read.w + Math.floor(u * kx);
      mask[o] = 1; count++; if (read.sky[k]) { sky[o] = 1; skies++; }
      if (like) { plain += like[2][k]; [0, 1, 3].forEach((q, t) => { fits[t][o] = like[q][k] - like[2][k]; }); }
      if (read.near) for (let s = 0; s < near.length; s++) near[s][o] = form(read.near[k] * d * SCALES[s]);
    }
    if (count < 300) return null;
    const norms: number[] = [], own = (a: Float64Array) => { let m = 0; for (let i = 0; i < n; i++) m += a[i]; m /= count; let q = 0; for (let i = 0; i < n; i++) if (mask[i]) { a[i] -= m; q += a[i] * a[i]; } return Math.sqrt(q); };
    if (read.near) for (const a of near) norms.push(own(a));
    const useful = skies > 0.01 * count && skies < 0.99 * count, skyNorm = useful ? own(sky) : 0;
    const turn = (a: Float64Array): Float64Array[] => { const re = a.slice(), im = new Float64Array(n); for (let j = 0; j < NY; j++) this.fft.run(re, im, j * NX); return [re, im]; };
    return { f, pitch, roll, from: wide / 2, near: read.near ? near.map(turn) : [], mask: turn(mask), sky: useful ? turn(sky) : null, goes: fits.map(turn), plain, count, norms, skyNorm, wide, rows: Array.from({ length: NY }, (_, j) => j).filter((j) => mask.subarray(j * NX, (j + 1) * NX).some((v) => v > 0)) };
  }
  private face(t: number, spot: [number, number, number], x: number, y: number): Tile { const r = rotation(t * 90, 0, 0); return { x, y, w: FACE, h: TALL, matrix: matrix(...spot, r, [-1, 1, BOTTOM, TOP]), eye: spot, back: [r[2], r[5], r[8]], f: FACE / 2, fine: 3 }; }
  /** The first look round is from spots many steps apart. A second goes round the most promising of them, half and a quarter as far apart. */
  *closer(seen: Found[], most: number, step: number): Generator<number, Found[]> {
    let all = seen; const been = new Set(seen.map((s) => `${s.view[0].toFixed(1)} ${s.view[2].toFixed(1)}`));
    for (const [turn, by] of [step / 2, step / 4].entries()) {
      const tops: View[] = []; for (const { view } of all) { if (tops.length >= most) break; if (!tops.some((t) => Math.hypot(t[0] - view[0], t[2] - view[2]) < by)) tops.push(view); }
      const next: [number, number, number][] = [];
      for (const t of tops) for (let k = 0; k < 6; k++) { const x = t[0] + by * Math.cos((k * Math.PI) / 3), z = t[2] + by * Math.sin((k * Math.PI) / 3), y = this.nearest(x, z, t[1]), key = `${x.toFixed(1)} ${z.toFixed(1)}`; if (Number.isNaN(y) || Math.abs(y - t[1]) > 4 || been.has(key) || this.indoors(x, z) || next.some((q) => Math.hypot(q[0] - x, q[2] - z) < by * 0.4)) continue; been.add(key); next.push([x, y, z]); }
      const g = this.around(next); let s = g.next(); while (!s.done) { yield (turn + s.value) / 2; s = g.next(); }
      all = [...all, ...s.value].sort((a, b) => b.score - a.score);
    }
    return all;
  }
  /** Every spot looked round from; the best few hundred views in order. */
  *around(spots: [number, number, number][]): Generator<number, Found[]> {
    const pats = this.fs.map((f) => this.pattern(f)).filter((p) => p !== null), n = NX * NY, out: Found[] = [];
    if (!pats.length) { // too long a lens for so coarse a picture: every direction is taken as it is, and looked at through the lens itself
      const l = this.fs[this.fs.length >> 1], [pitch, roll] = this.tilt(l), step = Math.max(2, (0.8 * this.photo.w) / l / RAD);
      for (const s of spots) for (let k = 0; k < 360 / step; k++) { const yaw = k * step; out.push({ score: -this.strays(s) - this.turned(yaw), view: [...s, yaw, pitch, roll, l] }); }
      return out.sort((a, b) => b.score - a.score);
    }
    const per = Math.max(1, Math.floor(this.draw.widest / 2 / TALL)), wide = FACE * 4, across = Math.max(1, Math.floor(this.draw.widest / 2 / wide)), batch = per * across;
    const re = new Float64Array(n), im = new Float64Array(n), re2 = new Float64Array(n), im2 = new Float64Array(n), re3 = new Float64Array(n), im3 = new Float64Array(n), afar = ((Math.log2(FAR) - LOW) / SPAN) * 65535;
    const pace = new Pace(2, batch); let from = 0;
    while (from < spots.length) {
      const some = spots.slice(from, from + pace.most), W = wide * Math.min(across, some.length), H = TALL * Math.ceil(some.length / across), tiles: Tile[] = [];
      some.forEach((s, i) => { for (let t = 0; t < 4; t++) tiles.push(this.face(t, s, (i % across) * wide + t * FACE, Math.floor(i / across) * TALL)); });
      const t0 = performance.now(), px = this.draw.tiles(tiles, W, H, 14); this.drawn += tiles.length; pace.took(some.length, performance.now() - t0);
      for (let s = 0; s < some.length; s++) {
        const x0 = (s % across) * wide, y0 = Math.floor(s / across) * TALL;
        const far = this.strays(some[s]);
        // two real pictures in one transform: near and far as the real part, its square as the other; the sky by itself
        re2.fill(0); im2.fill(0); re3.fill(0); im3.fill(0);
        for (let k = 0; k < n; k++) {
          const l = this.lookup[k], o = l < 0 ? -1 : (((l / wide) | 0) + y0) * W * 4 + ((l % wide) + x0) * 4, kind = o < 0 ? SKY : px[o + 3];
          const c = kind === SKY ? 0 : Math.min(65535, (px[o] * 256 + px[o + 1] + this.stretch[k]) | 0), v = kind === SKY ? nothing : formed[c];
          re[k] = v; im[k] = v * v; re2[k] = kind === SKY ? 1 : 0; if (kind === HOUSE) re3[k] = 1; else if (c > afar) im3[k] = 1;
        }
        for (let j = 0; j < NY; j++) { this.fft.run(re, im, j * NX); this.fft.run(re2, im2, j * NX); if (this.read.shows) this.fft.run(re3, im3, j * NX); }
        for (const p of pats) for (const f of this.slide(p, re, im, re2, im2, re3, im3)) {
          const yaw = ((f.at + p.from) * DEG) % 360, away = this.turned(yaw) + (this.about || this.read.lens ? this.lens([0, 0, 0, 0, 0, 0, p.f]) : 0);
          out.push({ score: f.score - far - away, view: [...some[s], yaw, p.pitch, p.roll, p.f] });
        }
      }
      from += some.length; yield from / spots.length;
    }
    return out.sort((a, b) => b.score - a.score);
  }
  /** One photo slid round one all-round picture: how alike they are at each bearing, and the three best. */
  private slide(p: Pattern, re: Float64Array, im: Float64Array, sr: Float64Array, si: Float64Array, hr: Float64Array, hi: Float64Array): { at: number; score: number }[] {
    const N = NX, parts = p.near.length, sums = Array.from({ length: parts + 5 }, () => [new Float64Array(N), new Float64Array(N)]);
    const join = (a: Float64Array[], j: number, k: number, xr: number, xi: number, into: Float64Array[]) => { const o = j * N + k, c = a[0][o], d = a[1][o]; into[0][k] += c * xr + d * xi; into[1][k] += c * xi - d * xr; };
    // the sums are real numbers, so the upper half of their waves mirrors the lower
    for (const j of p.rows) for (let k = 0; k <= N / 2; k++) {
      const o = j * N + k, m = j * N + ((N - k) % N), gr = (re[o] + re[m]) / 2, gi = (im[o] - im[m]) / 2, qr = (im[o] + im[m]) / 2, qi = (re[m] - re[o]) / 2;
      for (let s = 0; s < parts; s++) join(p.near[s], j, k, gr, gi, sums[s]);
      if (parts) { join(p.mask, j, k, gr, gi, sums[parts]); join(p.mask, j, k, qr, qi, sums[parts + 1]); }
      if (p.sky) { join(p.sky, j, k, sr[o], si[o], sums[parts + 2]); join(p.mask, j, k, sr[o], si[o], sums[parts + 3]); }
      if (p.goes.length) { join(p.goes[0], j, k, sr[o], si[o], sums[parts + 4]); join(p.goes[1], j, k, (hr[o] + hr[m]) / 2, (hi[o] - hi[m]) / 2, sums[parts + 4]); join(p.goes[2], j, k, (hi[o] + hi[m]) / 2, (hr[m] - hr[o]) / 2, sums[parts + 4]); }
    }
    for (const s of sums) { for (let k = 1; k < N / 2; k++) { s[0][N - k] = s[0][k]; s[1][N - k] = -s[1][k]; } this.fft.run(s[0], s[1], 0, true); }
    const v = new Float64Array(N), spread = (sum: number, squares: number) => Math.sqrt(Math.max(1e-6, squares - (sum * sum) / p.count));
    for (let b = 0; b < N; b++) {
      let c = 0, s = 0;
      if (parts) { c = -1; const g = spread(sums[parts][0][b] / N, sums[parts + 1][0][b] / N); for (let q = 0; q < parts; q++) c = Math.max(c, sums[q][0][b] / N / (p.norms[q] * g)); }
      if (p.sky) { const t = sums[parts + 3][0][b] / N; s = sums[parts + 2][0][b] / N / (p.skyNorm * Math.max(1, spread(t, t))); }
      v[b] = (c + 0.8 * s) * (1 - 1.5 / Math.sqrt(p.count)) + (p.goes.length ? (SHOWN * (sums[parts + 4][0][b] / N + p.plain)) / p.count : 0);
    }
    const best: { at: number; score: number }[] = [];
    for (let t = 0; t < 3; t++) { let at = 0; for (let b = 1; b < N; b++) if (v[b] > v[at]) at = b; if (v[at] < -4) break; best.push({ at, score: v[at] }); for (let q = -9; q <= 9; q++) v[(at + q + N) % N] = -9; }
    return best;
  }
  private shrink(size: number): Small {
    const { photo, read } = this, k = size / Math.max(photo.w, photo.h), w = Math.round(photo.w * k), h = Math.round(photo.h * k), W = w * 2, H = h * 2;
    const g = blur(gray(photo, W, H), W, H, 1), e = edges(slopes(g, W, H), W, H, 40, 120), lines = distances(e, W, H, 6), sky = resize(Float32Array.from(read.sky), read.w, read.h, w, h), skies = new Uint8Array(w * h);
    let near: Float32Array[] | null = null, steps: Float32Array | null = null, count = 0;
    for (let i = 0; i < skies.length; i++) { skies[i] = sky[i] > 0.5 ? 1 : 0; count += skies[i]; }
    let from = sky;
    if (read.near) { const q = resize(read.near, read.w, read.h, w, h); near = FINER.map((s) => q.map((v) => form(v * s))); from = resize(read.near, read.w, read.h, W, H).map((v) => Math.log(v + 0.01)); } else from = resize(sky, w, h, W, H);
    const s = slopes(from, W, H).size, on = new Uint8Array(W * H);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (s[y * W + x] > (read.near ? 0.5 : 1.5)) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) on[(y + a) * W + x + b] = 1;
    if (read.near) steps = distances(on, W, H, 16);
    const own = new Uint8Array(w * h);
    for (let y = 1, b = w + 1; y < h; y++, b++) for (let x = 1; x < w; x++, b++) own[b] = (steps && steps[y * 2 * W + x * 2] < 0.6) || skies[b] !== skies[b - 1] || skies[b] !== skies[b - w] ? 1 : 0;
    return { w, h, k, near, sky: skies, skies: count, steps, lines, own, goes: read.shows ? goes(read.shows, w, h) : null };
  }
  private lined(size: number): Fine {
    const { photo } = this, k = size / Math.max(photo.w, photo.h), w = Math.round(photo.w * k), h = Math.round(photo.h * k), s = slopes(blur(gray(photo, w, h), w, h, 1), w, h), e = edges(s, w, h, 25, 70), ways = 8;
    const loud = blur(s.size.map((v) => v * v), w, h, 12), on = Array.from({ length: ways }, () => new Uint8Array(w * h));
    for (let i = 0; i < e.length; i++) if (e[i] && s.size[i] > 0.5 * (Math.sqrt(loud[i]) + 6)) {
      const t = (((Math.atan2(s.y[i], s.x[i]) / Math.PI) % 1) + 1) % 1 * ways, a = Math.floor(t) % ways, b = (Math.round(t) + (Math.round(t) > t ? 0 : -1) + ways) % ways; on[a][i] = 1; on[b][i] = 1; if (t - Math.floor(t) > 0.6) on[(a + 1) % ways][i] = 1; if (t - Math.floor(t) < 0.4) on[(a + ways - 1) % ways][i] = 1;
    }
    const { read } = this, open = resize(Float32Array.from(read.sky), read.w, read.h, w, h), rim = new Uint8Array(w * h); let skies = 0, rims = 0;
    for (let y = 1, b = w + 1; y < h; y++, b++) for (let x = 1; x < w; x++, b++) { const q = open[b] > 0.5; if (q) skies++; if (q !== open[b - 1] > 0.5 || q !== open[b - w] > 0.5) { rim[b] = 1; rims++; } }
    let steps: Float32Array | null = null;
    if (read.near) { const s = slopes(resize(read.near, read.w, read.h, w, h).map((v) => Math.log(v + 0.01)), w, h).size, on = new Uint8Array(w * h); for (let i = 0; i < on.length; i++) on[i] = s[i] > 0.35 ? 1 : 0; steps = distances(on, w, h, 24); }
    return { w, h, k, far: on.map((o) => distances(o, w, h, 24)), sky: skies > 0.02 * w * h && rims > w / 4 ? distances(rim, w, h, 24) : null, steps };
  }
  private tile(v: View, fine: number, k: number, w: number, h: number, x: number, y: number): Tile { const r = rotation(v[3], v[4], v[5]), f = v[6] * k; return { x, y, w, h, matrix: matrix(v[0], v[1], v[2], r, [-w / 2 / f, w / 2 / f, -h / 2 / f, h / 2 / f]), eye: [v[0], v[1], v[2]], back: [r[2], r[5], r[8]], f, fine }; }
  private laid(views: View[], fine: number, k: number, w: number, h: number): { tiles: Tile[]; W: number; H: number; across: number } {
    const across = Math.max(1, Math.min(views.length, Math.floor(this.draw.widest / w))); this.drawn += views.length;
    return { tiles: views.map((v, i) => this.tile(v, fine, k, w, h, (i % across) * w, Math.floor(i / across) * h)), W: across * w, H: Math.ceil(views.length / across) * h, across };
  }
  private sheet(views: View[], fine: number, k: number, w: number, h: number): { px: Uint8Array; W: number; at: (i: number) => number } {
    const { tiles, W, H, across } = this.laid(views, fine, k, w, h), px = this.draw.tiles(tiles, W, H);
    return { px, W, at: (i) => (Math.floor(i / across) * h * W + (i % across) * w) * 4 };
  }
  /** How alike photo and world are from each of these cameras: near and far, sky, and the steps in depth against the photo's edges. */
  alike(views: View[], fine = 1.6): number[] { return this.looks(views, fine).map(([shape]) => shape); }
  /** The same, and what share of the photo's own steps in depth and skyline the world explains, 0 to 1: a drawing with little in it is like many photos, but leaves most of them untold. */
  looks(views: View[], fine = 1.6): [shape: number, told: number, kinds: number][] {
    const { own, goes } = this.small, afar = ((Math.log2(FAR) - LOW) / SPAN) * 65535 | 0;
    const { w, h, k, near, sky, skies, steps, lines } = this.small, jump = (0.12 / Math.LN2 / SPAN) * 65535, last = Math.round((Math.log2(3e4) - LOW) / SPAN * 65535);
    if (this.judge) { const { tiles, W, H, across } = this.laid(views, fine, k, w, h); const begun = performance.now(); this.draw.lay(tiles, W, H); const got = this.judge.alike(views.length, across, jump, last, afar); this.draw.busy += (performance.now() - begun) / 1000; return got; }
    const { px, W, at } = this.sheet(views, fine, k, w, h), n = w * h, form1 = new Float32Array(n), code = new Uint16Array(n);
    return views.map((_, i) => {
      const o = at(i); let s1 = 0, s2 = 0, ns = 0, both = 0, kinds = 0;
      for (let y = 0; y < h; y++) for (let x = 0, a = o + (h - 1 - y) * W * 4, b = y * w; x < w; x++, a += 4, b++) {
        const none = px[a + 3] === SKY, c = none ? last : Math.min(last, px[a] * 256 + px[a + 1]), v = none ? nothing : formed[c];
        code[b] = c; form1[b] = v; s1 += v; s2 += v * v; if (none) { ns++; both += sky[b]; } if (goes) kinds += goes[none ? 0 : px[a + 3] === HOUSE ? 1 : c > afar ? 3 : 2][b];
      }
      let c = near ? -1 : 0;
      const g = spread(s1, s2, n);
      if (near && g) for (const q of near) { let a = 0, a2 = 0, ab = 0; for (let b = 0; b < n; b++) { const v = q[b]; a += v; a2 += v * v; ab += v * form1[b]; } c = Math.max(c, (ab - (a * s1) / n) / (Math.sqrt(Math.max(1e-9, a2 - (a * a) / n)) * g)); }
      const s = skies > 20 && skies < n - 20 && ns > 0 && ns < n ? (both - (ns * skies) / n) / Math.sqrt((ns - (ns * ns) / n) * (skies - (skies * skies) / n)) : 0;
      let count = 0, d1 = 0, d2 = 0;
      for (let y = 1; y < h; y++) for (let x = 1, b = y * w + 1; x < w; x++, b++) if (Math.abs(code[b] - code[b - w]) > jump || Math.abs(code[b] - code[b - 1]) > jump) { const q = y * 2 * w * 2 + x * 2; count++; d2 += lines[q]; if (steps) d1 += steps[q]; }
      const e = count < 30 ? -1 : steps ? 1 - (d1 / count / 16 + d2 / count / 6) : 1 - d2 / count / 3;
      let told = 0, all = 0; const step = (b: number) => Math.abs(code[b] - code[b - w]) > jump || Math.abs(code[b] - code[b - 1]) > jump;
      for (let y = 7; y < h - 6; y++) for (let x = 7, b = y * w + 7; x < w - 6; x++, b++) if (own[b]) { all++; if (step(b)) told++; else for (let r = 1; r <= 4; r++) if ([1, w, -1, -w, 1 + w, w - 1, -w - 1, 1 - w].some((q) => step(b + q * r))) { told += Math.exp(-r / 2.5); break; } }
      return [(near ? c + 0.8 * s : 1.5 * s) + 0.8 * e, all > 20 ? told / all : 0.5, kinds / n];
    });
  }
  /** The last steps look at lines alone: does every outline and corner of the world have a line of the photo running along it? 0 to 1. */
  along(views: View[], reach: number): number[] {
    const { w, h, k, far, sky, steps } = this.fine, jump = Math.round((0.03 / Math.LN2 / SPAN) * 65535);
    if (this.judge) { const { tiles, W, H, across } = this.laid(views, 0.8, k, w, h); const begun = performance.now(); this.draw.lay(tiles, W, H); const got = this.judge.along(views.length, across, jump, reach); this.draw.busy += (performance.now() - begun) / 1000; return got; }
    const { px, W, at } = this.sheet(views, 0.8, k, w, h), n = w * h, ways = far.length, fall = Float32Array.from({ length: 256 }, (_, i) => Math.exp(-i / 10 / reach));
    const code = new Uint16Array(n), kind = new Uint8Array(n), way = new Uint8Array(n), across = new Uint8Array(n), down = new Uint8Array(n);
    // how strongly there is a line between two pixels side by side: the sky's edge counts double, corners of a house a little less
    const mark = (a: number, b: number): number => {
      const p = kind[a], q = kind[b];
      if (p !== q && (p === SKY || q === SKY)) return 10;
      if (p === SKY || (p === GROUND && q === GROUND)) return 0;
      const d = code[a] - code[b];
      if (d > jump || d < -jump) return 5;
      if (p !== HOUSE || q !== HOUSE) return 0;
      const u = way[a], v = way[b];
      if (u === v) return 0;
      if (!u || !v) return 3;
      const s = Math.abs(u - v); return Math.min(s, 254 - s) > 32 ? 3 : 0;
    };
    return views.map((_, i) => {
      const o = at(i); let sum = 0, all = 0;
      for (let y = 0, b = 0; y < h; y++) for (let x = 0, a = o + (h - 1 - y) * W * 4; x < w; x++, a += 4, b++) { code[b] = (px[a] << 8) | px[a + 1]; way[b] = px[a + 2]; kind[b] = px[a + 3]; }
      for (let y = 1, b = w; y < h; y++) for (let x = 0; x < w; x++, b++) {
        across[b] = x && (kind[b] !== kind[b - 1] || code[b] !== code[b - 1] || way[b] !== way[b - 1]) ? mark(b - 1, b) : 0;
        down[b] = kind[b] !== kind[b - w] || code[b] !== code[b - w] || way[b] !== way[b - w] ? mark(b - w, b) : 0;
      }
      for (let y = 3; y < h - 3; y++) for (let x = 3, b = y * w + 3; x < w - 3; x++, b++) {
        const s = across[b], t = down[b], m = s > t ? s : t;
        if (!m) continue;
        // which way it runs: steep lines are told by how x moves with y, flat ones by how y moves with x
        let gx = 0, gy = 0;
        if (s) for (let q = -2; q <= 2; q++) { if (across[b + q - 2 * w]) gx -= q; if (across[b + q + 2 * w]) gx += q; }
        if (t) for (let q = -2; q <= 2; q++) { if (down[b - 2 + q * w]) gy -= q; if (down[b + 2 + q * w]) gy += q; }
        const angle = s && !(t && Math.abs(gy) < Math.abs(gx)) ? Math.atan2(-gx / 4, 1) : Math.atan2(1, -gy / 4), turn = (((angle / Math.PI) % 1) + 1) % 1;
        const one = Math.min(ways - 1, Math.floor(turn * ways)); const rim = m === 10 ? sky : m === 5 ? steps : null, off = rim ? Math.max(far[one][b], (rim[b] - SLACK[m === 10 ? 0 : 1]) * SLACK[m === 10 ? 2 : 3]) : far[one][b];
        all += m; sum += m * fall[Math.min(255, Math.round(off * 10))];
      }
      return all < 750 ? 0 : sum / all;
    });
  }
  /** How far a camera strays from what is known beforehand. */
  private odd(v: View, from: View): number {
    const [p, r, s] = this.tilt(v[6]), own = this.read.lens ? [0.6, 1.5] : [1.2, 2.5];
    let t = s * (0.03 * ((v[5] - r) / own[0]) ** 2 + 0.03 * ((v[4] - p) / own[1]) ** 2) + 0.004 * (v[5] / 3) ** 2 + 0.1 * (Math.max(0, Math.abs(v[4]) - 28) / 10) ** 2; // few look up higher than that
    if (this.guess.vfov != null) { let near = Infinity; for (const f of this.fs) near = Math.min(near, Math.abs(Math.log(v[6] / f))); t += 0.03 * (near / 0.02) ** 2; } else t += this.lens(v);
    t += this.turned(v[3]);
    t += this.strays(v) + 0.05 * Math.max(0, this.outside(v[0], v[2]) - 1.1) ** 2 + (this.indoors(v[0], v[2]) ? 0.25 : 0) + 0.0004 * ((v[0] - from[0]) ** 2 + (v[2] - from[2]) ** 2) / 4;
    return t;
  }
  /** What a view loses by looking elsewhere than it was told: little within the error, much beyond, but never so much that a wrong compass cannot be overruled. */
  private turned(yaw: number): number { const { bearing, bearingError = 25 } = this.guess; return bearing == null ? 0 : Math.min(1.2, 0.08 * ((Math.abs((((yaw - bearing) % 360) + 540) % 360 - 180)) / bearingError) ** 2); }
  /** What a view loses by all that it was told: the lens, the direction, the spot. */
  known(v: View): number { return this.lens(v) + this.turned(v[3]) + this.strays(v); }
  private strays(v: ArrayLike<number>): number {
    const { x, z, bearing } = this.guess, o = this.outside(v[0], v[2]); if (this.tied) return 0.3 * (Math.hypot(v[0] - x, v[2] - z) / this.tied) ** 2;
    return bearing == null ? STRAY * Math.min(1.5, o) ** 2 : HELD * (1 - Math.exp(-((o / 0.5) ** 2)) + 0.4 * Math.max(0, o - 1)); // most lie well within the error told
  }
  /** While this is set, a camera has to stay about so many meters from the spot that was given. */
  tied: number | null = null;
  /** The given spot itself, looked at with some turns and lenses. */
  given(): View[] {
    const { x, z, bearing } = this.guess, y = this.nearest(x, z, -1e6), out: View[] = []; if (Number.isNaN(y)) return out;
    const l = this.read.lens ? this.fs[0] : this.about ?? 0.75 * Math.max(this.photo.w, this.photo.h);
    for (const turn of [0, -9, 9, -18, 18]) for (const k of [0.85, 1.18]) { const f = l * k, [p, r] = this.tilt(f); out.push([x, y, z, bearing! + turn, p, r, f]); }
    return out;
  }
  /** whether the lens sees less than the coarse all-round pictures can tell apart */
  get narrow(): boolean { return this.fs.every((l) => Math.max(this.photo.w, this.photo.h) / l < 0.3); }
  /** Long lenses are rare, and through one a single wall is like many photos. */
  lens(v: View): number {
    if (this.guess.vfov != null) return 0;
    const said = this.about ? Math.min(0.4, 0.03 * (Math.log(v[6] / this.about) / 0.25) ** 2) : 0; if (this.read.lens) return LENS * at(this.read.lens, v[6])[2] + said / 2;
    return this.about ? said : 0.025 * (Math.log(v[6] / (0.85 * Math.max(this.photo.w, this.photo.h))) / 0.45) ** 2;
  }
  /** Pitch and roll that go with a lens, and how far to trust them. */
  private tilt(f: number): [pitch: number, roll: number, trust: number] { if (this.read.lens) { const [p, r] = at(this.read.lens, f); return [p, r, 1]; } return tilt(this.up, f, this.photo.h); }
  /** How far off that is, in the middle, what each of these cameras looks at, ground and sky aside. */
  private reaches(views: View[]): number[] {
    const w = 32, h = Math.max(8, Math.round((w * this.photo.h) / this.photo.w)), { px, W, at } = this.sheet(views, 4, w / this.photo.w, w, h);
    return views.map((_, i) => { const d: number[] = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = at(i) + (y * W + x) * 4; if (px[o + 3] !== SKY && px[o + 3] !== GROUND) d.push(metres[px[o] * 256 + px[o + 1]]); } d.sort((a, b) => a - b); return Math.max(25, Math.min(1500, d[d.length >> 1] ?? 200)); });
  }
  /** Views found by a coarser look, valued anew. */
  *again(seen: Found[], value: (v: View[]) => number[]): Generator<number, Found[]> {
    const out: Found[] = [], pace = new Pace(12, Math.floor((this.draw.widest / 512) ** 2 / 2) * 2);
    while (out.length < seen.length) { const some = seen.slice(out.length, out.length + pace.most), t = performance.now(), got = value(some.map((s) => s.view)); some.forEach((s, i) => out.push({ view: s.view, score: got[i] - this.odd(s.view, s.view) })); pace.took(some.length, performance.now() - t); yield out.length / seen.length; }
    return out;
  }
  /** Several climbs side by side, drawn together: each keeps a cloud of cameras that moves and shapes itself toward the better ones (CMA-ES). */
  *climb(from: View[], rounds: number, reach: number[], value: (v: View[]) => number[], weight = 1, size = 12): Generator<number, Found[]> {
    const pace = new Pace(size, Math.floor((this.draw.widest / 512) ** 2 / 2) * 2), clouds = from.map((v, i) => new Cloud(6, 0.6, size, 7 + i));
    // a step forward looks almost like a longer lens, and a step aside like a turn: each step brings along the lens, turn and tilt that undo most of it
    const aim = this.reaches(from), full = (u: Float64Array, o: View, D: number): View => {
      const go = Math.min(0.6 * D, u[0] * Math.min(reach[0] * 2, 0.2 * D)), side = u[1] * reach[0], k = 1 - go / D, a = o[3] * RAD;
      return [o[0] + go * Math.sin(a) + side * Math.cos(a), o[1], o[2] - go * Math.cos(a) + side * Math.sin(a), o[3] - Math.atan(side / D) / RAD + u[2] * reach[1], Math.atan(Math.tan(o[4] * RAD) / k) / RAD + u[3] * reach[1], o[5] + u[4] * reach[2], o[6] * k * Math.exp(u[5] * reach[3])];
    };
    const best: Found[] = from.map((view) => ({ view, score: -Infinity }));
    for (let r = 0; r < rounds; r++) {
      const all: View[] = [], asked = clouds.map((c, i) => c.ask().map((u) => { const v = full(u, from[i], aim[i]), y = this.nearest(v[0], v[2], from[i][1]); v[1] = Number.isNaN(y) ? v[1] : y; all.push(v); return u; }));
      const got: number[] = [];
      while (got.length < all.length) { const some = all.slice(got.length, got.length + pace.most), t = performance.now(); got.push(...value(some)); pace.took(some.length, performance.now() - t); if (got.length < all.length) yield (r + got.length / all.length) / rounds; }
      let k = 0;
      asked.forEach((us, i) => { const cost = us.map(() => { const v = all[k], s = got[k++] * weight - this.odd(v, from[i]); if (s > best[i].score) best[i] = { view: v, score: s }; return -s; }); clouds[i].tell(us, cost); });
      yield (r + 1) / rounds;
    }
    return best;
  }
  /** Whether there is enough in a view to tell one place from another: how far its skyline is from a straight line, over the picture's height, and how many picture heights of corners, roofs
   *  and steps in depth it shows. One level horizon fits any other (a 'yes' 380 m off, 2026-12-26). */
  tells(v: View): { skyline: number; inside: number } {
    const { k, w, h } = this.small, { px, W, at } = this.sheet([v], 2, k, w, h), o = at(0), kind = (x: number, y: number) => px[o + ((h - 1 - y) * W + x) * 4 + 3], code = (x: number, y: number) => { const q = o + ((h - 1 - y) * W + x) * 4; return px[q] * 256 + px[q + 1]; }, way = (x: number, y: number) => px[o + ((h - 1 - y) * W + x) * 4 + 2];
    const X: number[] = [], Y: number[] = [], jump = (0.06 / Math.LN2 / SPAN) * 65535; let marks = 0;
    for (let x = 0; x < w; x++) { let y = 0; while (y < h && kind(x, y) === SKY) y++; if (y > 0 && y < h) { X.push(x); Y.push(y); } }
    for (let y = 1; y < h; y++) for (let x = 1; x < w; x++) { if (kind(x, y) === SKY || kind(x - 1, y) === SKY || kind(x, y - 1) === SKY) continue; const flat = kind(x, y) !== HOUSE && kind(x - 1, y) !== HOUSE && kind(x, y - 1) !== HOUSE ? 8 : 1; if (Math.abs(code(x, y) - code(x - 1, y)) > jump * flat || Math.abs(code(x, y) - code(x, y - 1)) > jump * flat || (kind(x, y) === HOUSE && kind(x - 1, y) === HOUSE && way(x, y) && way(x - 1, y) && way(x, y) !== way(x - 1, y))) marks++; }
    const n = X.length, mx = X.reduce((a, b) => a + b, 0) / n, my = Y.reduce((a, b) => a + b, 0) / n; let xx = 0, xy = 0; X.forEach((x, i) => { xx += (x - mx) ** 2; xy += (x - mx) * (Y[i] - my); }); const b = xy / (xx || 1);
    return { skyline: n < w * 0.2 ? 0 : Math.sqrt(Y.reduce((s, y, i) => s + (y - my - b * (X[i] - mx)) ** 2, 0) / n) / h, inside: marks / h };
  }
  /** The same picture from `by` meters further on, back, right and left, as well as turn, tilt and lens can make up for it; only where one can stand. */
  aside(v: View, by: number): View[] {
    const [far] = this.reaches([v]), a = v[3] * RAD, out: View[] = [];
    for (const [go, side] of [[by, 0], [-by, 0], [0, by], [0, -by]]) {
      const k = Math.max(0.3, 1 - go / far), x = v[0] + go * Math.sin(a) + side * Math.cos(a), z = v[2] - go * Math.cos(a) + side * Math.sin(a), y = this.nearest(x, z, v[1]);
      if (!Number.isNaN(y)) out.push([x, y, z, v[3] - Math.atan(side / far) / RAD, Math.atan(Math.tan(v[4] * RAD) / k) / RAD, v[5], v[6] * k]);
    }
    return out;
  }
  vfov(v: View): number { return vfov(this.photo.h, v[6]); }
}

/** How much to hand to the card at once. The page draws with the same card and waits behind every piece, so a piece shall keep it busy for about 10 ms.
 *  Asking and answering take time as well, however small the piece: that part is told apart by a line laid through pieces of different size, and a
 *  piece is never so small that it is the larger part. */
export class Pace {
  private n = 0; private x = 0; private y = 0; private xx = 0; private xy = 0;
  constructor(public most: number, private widest: number) { this.most = Math.min(most, widest); }
  took(n: number, ms: number): void {
    const k = 0.85; this.n = this.n * k + 1; this.x = this.x * k + n; this.y = this.y * k + ms; this.xx = this.xx * k + n * n; this.xy = this.xy * k + n * ms;
    const mx = this.x / this.n, my = this.y / this.n, spread = this.xx / this.n - mx * mx, each = spread < 0.02 * mx * mx ? my / mx / 2 : Math.max(0.1 * my / mx, Math.min(my / mx, (this.xy / this.n - mx * my) / spread)), rest = Math.max(0, my - each * mx);
    this.most = Math.max(2, Math.min(this.widest, Math.round(Math.min(Math.max(10, rest) / each, this.most * 2))));
  }
}
/** Covariance matrix adaptation (Hansen 2016), for a handful of numbers. */
class Cloud {
  private mean: Float64Array; private C: Float64Array; private pc: Float64Array; private ps: Float64Array; private B: Float64Array; private D: Float64Array; private w: number[]; private mu: number; private eff: number; private t = 0;
  constructor(readonly n: number, private sigma: number, private size: number, private seed: number) {
    this.mean = new Float64Array(n); this.pc = new Float64Array(n); this.ps = new Float64Array(n); this.C = eye(n); this.B = eye(n); this.D = new Float64Array(n).fill(1); this.mu = size >> 1;
    const w = Array.from({ length: this.mu }, (_, i) => Math.log((size + 1) / 2) - Math.log(i + 1)), s = w.reduce((a, b) => a + b, 0); this.w = w.map((v) => v / s); this.eff = 1 / this.w.reduce((a, b) => a + b * b, 0);
  }
  private random(): number { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return (this.seed + 0.5) / 4294967296; }
  private normal(): number { return Math.sqrt(-2 * Math.log(this.random())) * Math.cos(2 * Math.PI * this.random()); }
  ask(): Float64Array[] {
    const { n, B, D } = this;
    return Array.from({ length: this.size }, () => { const z = Array.from({ length: n }, (_, i) => this.normal() * D[i]), x = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s += B[i * n + j] * z[j]; x[i] = this.mean[i] + this.sigma * s; } return x; });
  }
  tell(x: Float64Array[], cost: number[]): void {
    const { n, B, D, C, pc, ps, w, mu, eff } = this, order = cost.map((_, i) => i).sort((a, b) => cost[a] - cost[b]), old = this.mean.slice(), y = new Float64Array(n);
    this.t++;
    for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < mu; k++) s += w[k] * x[order[k]][i]; this.mean[i] = s; y[i] = (s - old[i]) / this.sigma; }
    const cs = (eff + 2) / (n + eff + 5), ds = 1 + 2 * Math.max(0, Math.sqrt((eff - 1) / (n + 1)) - 1) + cs, cc = (4 + eff / n) / (n + 4 + (2 * eff) / n), c1 = 2 / ((n + 1.3) ** 2 + eff), cm = Math.min(1 - c1, (2 * (eff - 2 + 1 / eff)) / ((n + 2) ** 2 + eff)), chi = Math.sqrt(n) * (1 - 1 / (4 * n) + 1 / (21 * n * n));
    const z = new Float64Array(n); for (let j = 0; j < n; j++) { let s = 0; for (let i = 0; i < n; i++) s += B[i * n + j] * y[i]; z[j] = s / D[j]; }
    let len = 0; for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s += B[i * n + j] * z[j]; ps[i] = (1 - cs) * ps[i] + Math.sqrt(cs * (2 - cs) * eff) * s; len += ps[i] * ps[i]; }
    len = Math.sqrt(len); const on = len / Math.sqrt(1 - (1 - cs) ** (2 * this.t)) / chi < 1.4 + 2 / (n + 1) ? 1 : 0;
    for (let i = 0; i < n; i++) pc[i] = (1 - cc) * pc[i] + on * Math.sqrt(cc * (2 - cc) * eff) * y[i];
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let r = 0; for (let k = 0; k < mu; k++) r += (w[k] * (x[order[k]][i] - old[i]) * (x[order[k]][j] - old[j])) / (this.sigma * this.sigma); const v = (1 - c1 - cm) * C[i * n + j] + c1 * (pc[i] * pc[j] + (1 - on) * cc * (2 - cc) * C[i * n + j]) + cm * r; C[i * n + j] = v; C[j * n + i] = v; }
    this.sigma *= Math.exp(Math.min(1, (cs / ds) * (len / chi - 1)));
    const e = own(C, n); this.B = e.vectors; for (let i = 0; i < n; i++) this.D[i] = Math.sqrt(Math.max(1e-14, e.values[i]));
  }
}
const eye = (n: number) => { const a = new Float64Array(n * n); for (let i = 0; i < n; i++) a[i * n + i] = 1; return a; };
/** Axes and lengths of a symmetric matrix, by Jacobi's turns. */
function own(M: Float64Array, n: number): { values: Float64Array; vectors: Float64Array } {
  const A = M.slice(), V = eye(n);
  for (let sweep = 0; sweep < 12; sweep++) {
    let off = 0; for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) off += A[i * n + j] ** 2;
    if (off < 1e-22) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      const a = A[p * n + q]; if (Math.abs(a) < 1e-300) continue;
      const th = (A[q * n + q] - A[p * n + p]) / (2 * a), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const x = A[k * n + p], y = A[k * n + q]; A[k * n + p] = c * x - s * y; A[k * n + q] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = A[p * n + k], y = A[q * n + k]; A[p * n + k] = c * x - s * y; A[q * n + k] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = V[k * n + p], y = V[k * n + q]; V[k * n + p] = c * x - s * y; V[k * n + q] = s * x + c * y; }
    }
  }
  return { values: Float64Array.from({ length: n }, (_, i) => A[i * n + i]), vectors: V };
}
