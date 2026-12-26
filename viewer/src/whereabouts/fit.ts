// THE OUTLINE OF THE LAND AGAINST THE SKY, from every spot of a wide area, and which of them fits a photo's. Plain sums on plain arrays, nothing of a
// browser in here: a worker runs it (sums.ts), and so does a test in Node.
//
// All angles in radians unless a name says otherwise, bearings clockwise from north, metres everywhere else. A photo's outline is told in halves of its long
// side, from its middle: across to the right, up.

/** One square of heights off the map, `per` metres to a point at the equator (web mercator). */
export interface Relief { /** points of the whole Earth's width at this zoom */ round: number; x0: number; y0: number; w: number; h: number; up: Float32Array; /** metres from the rim of what is searched to the edge of this square */ margin: number }
/** An area that is searched: its reliefs from fine and near to coarse and wide. */
export interface Ground { lat: number; lon: number; reliefs: Relief[] }
/** The photo's outline: where across (`x`), how high (`y`), and what each point counts. */
export interface Outline { x: Float32Array; y: Float32Array; /** 0 to 1: how sure the land's own edge is here, and not a tree's or a roof's */ w: Float32Array; /** one pixel of the photo in the same measure */ px: number;
  /** the focal length somebody guessed who looked at the photo, in halves of its long side */ guess?: number }
export interface Fit { lat: number; lon: number; /** eye above the sea */ eye: number; bearing: number; /** half the long side over the focal length's inverse: focal length in halves of the long side */ focal: number;
  /** where the level line runs in the photo, in halves of its long side */ level: number; /** leaning of the photo */ roll: number;
  /** the misfit, in halves of the long side */ miss: number; /** log-likelihood beside a photo that fits nothing */ score: number; /** how far off the outline's land lies, metres (middle one) */ far: number }

const EARTH = 6371000, ROUND = 40075016.686, BEND = (1 - 0.13) / (2 * EARTH);
const RAD = Math.PI / 180;
export const mercX = (lon: number): number => (lon + 180) / 360;
export const mercY = (lat: number): number => (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2;
export const lonOf = (x: number): number => x * 360 - 180;
export const latOf = (y: number): number => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD;

/** Which way a look runs over the map's squares: for each bearing and distance, how far across and down in shares of the Earth's width. Great circles, so
 *  that a peak 60 km off stands at its true bearing. */
export interface Rays { from: number; step: number; n: number; d: Float32Array; dx: Float32Array; dy: Float32Array; /** which relief is asked at each distance */ of: Uint8Array }
export function rays(g: Ground, lat: number, from: number, step: number, n: number, near: number, far: number, grow: number): Rays {
  const ds: number[] = [];
  for (let d = near; d < far; d *= grow) ds.push(d);
  const m = ds.length, d = Float32Array.from(ds), dx = new Float32Array(n * m), dy = new Float32Array(n * m), of = new Uint8Array(m);
  const la = lat * RAD, s = Math.sin(la), c = Math.cos(la), y0 = mercY(lat);
  // the finest relief whose square still has the whole ring (from the middle of the area), but none finer than the steps are wide
  ds.forEach((q, k) => {
    let r = 0;
    while (r < g.reliefs.length - 1 && (g.reliefs[r].margin < q || (ROUND * c) / g.reliefs[r + 1].round < q * (grow - 1) * 0.7)) r++;
    of[k] = r;
  });
  for (let i = 0; i < n; i++) {
    const a = from + i * step, sa = Math.sin(a), ca = Math.cos(a);
    for (let k = 0; k < m; k++) {
      const t = d[k] / EARTH, lb = Math.asin(s * Math.cos(t) + c * Math.sin(t) * ca), dl = Math.atan2(sa * Math.sin(t) * c, Math.cos(t) - s * Math.sin(lb));
      dx[i * m + k] = dl / (2 * Math.PI);
      dy[i * m + k] = mercY(lb / RAD) - y0;
    }
  }
  return { from, step, n, d, dx, dy, of };
}
export function upAt(r: Relief, x: number, y: number): number {
  const u = x * r.round - r.x0 - 0.5, v = y * r.round - r.y0 - 0.5;
  let i = Math.floor(u), j = Math.floor(v);
  if (i < 0) i = 0; else if (i > r.w - 2) i = r.w - 2;
  if (j < 0) j = 0; else if (j > r.h - 2) j = r.h - 2;
  const s = u - i, t = v - j, o = j * r.w + i, a = r.up;
  return (a[o] * (1 - s) + a[o + 1] * s) * (1 - t) + (a[o + r.w] * (1 - s) + a[o + r.w + 1] * s) * t;
}

/** how many parts a step between two distances is cut into for a second look */
export const SLIT = 5;
/** The land's outline from one spot: the steepest look up (as a tangent) for each bearing, and how far off that land is. */
export function horizon(g: Ground, R: Rays, x: number, y: number, eye: number, out: Float32Array, far?: Float32Array): void {
  const { n, d, dx, dy, of } = R, m = d.length;
  for (let i = 0, o = 0; i < n; i++) {
    let best = -1, at = 0, top = 0;
    for (let k = 0; k < m; k++, o++) {
      const r = g.reliefs[of[k]], q = d[k];
      let u = ((x + dx[o]) * r.round - r.x0) | 0, v = ((y + dy[o]) * r.round - r.y0) | 0;
      if (u < 0) u = 0; else if (u >= r.w) u = r.w - 1;
      if (v < 0) v = 0; else if (v >= r.h) v = r.h - 1;
      const e = (r.up[v * r.w + u] - eye) / q - q * BEND;
      if (e > best) { best = e; at = q; top = k; }
    }
    // far off, a step is wider than a crest: once more between the steps on both sides of the best one
    const b = i * m + top, lo = top ? -SLIT : 1, hi = top < m - 1 ? SLIT : 0;
    for (let s = lo; s < hi; s++) {
      const c = s < 0 ? b - 1 : b, t = (s < 0 ? s + SLIT : s) / SLIT; if (t === 0) continue;
      const kk = c - i * m, r = g.reliefs[of[top]], q = d[kk] + (d[kk + 1] - d[kk]) * t;
      let u = ((x + dx[c] + (dx[c + 1] - dx[c]) * t) * r.round - r.x0) | 0, v = ((y + dy[c] + (dy[c + 1] - dy[c]) * t) * r.round - r.y0) | 0;
      if (u < 0) u = 0; else if (u >= r.w) u = r.w - 1;
      if (v < 0) v = 0; else if (v >= r.h) v = r.h - 1;
      const e = (r.up[v * r.w + u] - eye) / q - q * BEND;
      if (e > best) { best = e; at = q; }
    }
    out[i] = best;
    if (far) far[i] = at;
  }
}
/** The same, exactly between the points: for a spot that is looked at closely. */
export function horizonFine(g: Ground, R: Rays, x: number, y: number, eye: number, out: Float32Array, far: Float32Array): void {
  const { n, d, dx, dy, of } = R, m = d.length, E = new Float32Array(m);
  for (let i = 0; i < n; i++) {
    const o = i * m;
    let best = -1, at = 0;
    for (let k = 0; k < m; k++) {
      const e = E[k] = (upAt(g.reliefs[of[k]], x + dx[o + k], y + dy[o + k]) - eye) / d[k] - d[k] * BEND;
      if (e > best) { best = e; at = d[k]; }
    }
    // and between any two steps where a crest could rise above that (land climbs by no more than its own steps' width)
    for (let k = 0; k < m - 1; k++) {
      const wide = d[k + 1] - d[k];
      if (wide < 60 || Math.max(E[k], E[k + 1]) + (0.6 * wide) / d[k] / 2 < best) continue;
      const cut = Math.min(12, Math.ceil(wide / 40)), r = g.reliefs[of[k]], c = o + k;
      for (let s = 1; s < cut; s++) {
        const t = s / cut, q = d[k] + wide * t, e = (upAt(r, x + dx[c] + (dx[c + 1] - dx[c]) * t, y + dy[c] + (dy[c + 1] - dy[c]) * t) - eye) / q - q * BEND;
        if (e > best) { best = e; at = q; }
      }
    }
    out[i] = best; far[i] = at;
  }
}

/** How far the land's edge may be off: heights off the map by some metres (and trees stand on them), so the nearer the land the wider the angle; far land by a
 *  little haze and refraction all the same; and the photo's outline by some of its pixels. */
const TREES = 9, HAZE = 0.0006, EDGE = 2;
const doubt = (far: number): number => (TREES / far) ** 2 + HAZE * HAZE;
/** a leaning of 1.5 degrees and a level line 12 degrees off the middle are nothing out of the way */
const LEVEL = 0.35, LEAN = 0.03;
/** where nothing is said of the lens: most look some 60 degrees wide, half or twice that is no surprise */
const USUAL = 1.75, SPREAD = 0.55;
/** and what a guess of it may be off: a third more or less */
const GUESS = 0.32;
export const lensOf = (o: Outline): [number, number] => (o.guess ? [o.guess, GUESS] : [USUAL, SPREAD]);
const usual = (f: number, [like, spread]: [number, number]): number => 0.5 * (Math.log(f / like) / spread) ** 2;
/** bearings at a spot that get a second look */
export const DIPS = 8;
/** so few lenses are tried only where the photo's file names one */
export const FEW = 4;
const V = new Float32Array(1024);

export interface Rough { g: number; x: number; y: number; bearing: number; focal: number; score: number }
/** What a sweep works out once for all its spots; the graphics card (card.ts) goes by the same. */
export function sweepPlan(g: Ground, o: Outline, focals: number[]) {
  // (a long lens sees a peak move by much in half a degree)
  const like = lensOf(o), N = o.guess && o.guess > 3 ? 1440 : 720, step = (2 * Math.PI) / N, R = rays(g, g.lat, 0, step, N, 250, 60000, 1.045);
  // the outline thinned to 48 points, each the mean of its stretch; every other one of them for the first look
  const n = Math.min(48, o.x.length), [X, Y, W] = thin(o, n), e2 = (EDGE * o.px) ** 2;
  let all = 0, all2 = 0;
  for (let b = 0; b < n; b++) { all += W[b]; if (b % 2 === 0) all2 += W[b]; }
  const lenses = focals.map((f) => {
    const at = new Int32Array(n), k = new Float32Array(n);
    for (let b = 0; b < n; b++) { const a = Math.atan(X[b] / f); at[b] = Math.round(a / step) + N; k[b] = f / Math.cos(a); }
    return { f, at, k, odd: focals.length > FEW ? usual(f, like) : 0 };
  });
  return { N, step, R, like, n, X, Y, W, all, all2, e2, lean: (n / 80) * (e2 / (LEAN * LEAN)), lenses, trees: TREES, haze: HAZE, bend: BEND, level: LEVEL, tilt: LEAN };
}
/** the eight ways round of the third look */
export const ASIDE = [1, -1, 0, 0, 1, -1, 1, -1], LONGER = [0, 0, 1, -1, 1, -1, -1, 1];
/** Every spot of a grid, every bearing, every lens: the likeliest `keep`. */
export function sweep(g: Ground, gi: number, spots: Float64Array, o: Outline, focals: number[], keep: number, grid: number, eye = 3): Rough[] {
  const { N, step, R, like, n, X, Y, W: Wt, all, all2, e2, lean, lenses } = sweepPlan(g, o, focals), E = new Float32Array(N * 3), move = grid * 0.25;
  const P = lenses.map(({ f, at, k, odd }) => ({ f, at, k, odd, w: new Float32Array(3 * N), l: new Float32Array(3 * N) }));
  const top: Rough[] = [];
  let worst = -Infinity;
  const one = new Float32Array(N), fars = new Float32Array(N), relief = g.reliefs[0], look = new Float32Array(N), glass = new Uint8Array(N), dips: number[] = [], eb = new Float32Array(n), wb = new Float32Array(n), lb = new Float32Array(n), open = focals.length > FEW;
  for (let q = 0; q < spots.length; q += 2) {
    const x = spots[q], y = spots[q + 1], z = Math.max(0, upAt(relief, x, y)) + eye;
    horizon(g, R, x, y, z, one, fars); E.set(one); E.set(one, N); E.set(one, 2 * N);
    // first look: every other bearing and point, a level line and a leaning by least squares; of each bearing the lens that leaves least
    look.fill(Infinity);
    P.forEach(({ f, at, k, w, l }, j) => {
      // what each bearing's land counts; the spot itself is off by a quarter of the grid, which near land feels most
      for (let a = 0; a < N; a++) {
        const v = e2 + f * f * (doubt(fars[a]) + ((move * Math.max(0.01, one[a])) / fars[a]) ** 2 + 1e-6);
        w[a] = w[a + N] = w[a + 2 * N] = e2 / v; l[a] = l[a + N] = l[a + 2 * N] = 0.5 * Math.log(v / e2);
      }
      for (let a = 0; a < N; a += 2) {
        let W = 0, sx = 0, sy = 0, xx = lean, xy = 0, yy = 0, c = 0;
        for (let b = 0; b < n; b += 2) { const i = a + at[b], q = Wt[b] * w[i], e = E[i] * k[b] - Y[b], x = X[b], qx = q * x, qe = q * e; W += q; sx += qx; sy += qe; xx += qx * x; xy += qx * e; yy += qe * e; c += Wt[b] * l[i]; }
        const det = W * xx - sx * sx, r = (W * xy - sx * sy) / det, m = (sy - r * sx) / W, left = Math.max(0, yy - m * sy - r * xy);
        const v = 0.5 * n * Math.log(1 + left / (all2 * e2)) + (c * n) / all2; if (v < look[a]) { look[a] = v; glass[a] = j; }
      }
    });
    // the lowest dips, best first
    dips.length = 0;
    for (let a = 0; a < N; a += 2) if (look[a] <= look[(a + 2) % N] && look[a] <= look[(a + N - 2) % N]) dips.push(a);
    dips.sort((a, b) => look[a] - look[b]);
    let best = -Infinity, ba = 0, bf = 0;
    // second look, there and one step to each side: once more by how well each point agrees, then weighed as `weighed` does
    if (!(look[dips[0]] * 0.55 > -worst)) for (const a of dips.slice(0, DIPS)) for (let j = glass[a] - 1; j < glass[a] + 2; j++) {
      if (!P[j]) continue;
      const { f, at, k, w, l, odd } = P[j];
      for (let u = a - 1; u < a + 2; u++) {
        const a0 = (u + N) % N;
        let m = 0, r = 0;
        for (let it = 0; it < 4; it++) {
          let W = 0, sx = 0, sy = 0, xx = lean * 2, xy = 0;
          for (let b = 0; b < n; b++) { const i = a0 + at[b], e = E[i] * k[b] - Y[b], d = e - m - r * X[b], q0 = Wt[b] * w[i], q = it ? q0 / (1 + (d * d * w[i]) / (e2 * (it === 1 ? 8 : 2))) : q0, qx = q * X[b]; W += q; sx += qx; sy += q * e; xx += qx * X[b]; xy += qx * e; }
          r = (W * xy - sx * sy) / (W * xx - sx * sx); m = (sy - r * sx) / W;
        }
        let c = 0;
        for (let b = 0; b < n; b++) { const i = a0 + at[b], d = E[i] * k[b] - Y[b] - m - r * X[b], q = (d * d * w[i]) / (2 * e2); c += Wt[b] * (q / (0.8 + q * (d < 0 ? 0.33 : 0.2)) + l[i]); }
        const v = (-c / all) * 40 - 0.5 * (m / f / LEVEL) ** 2 - 0.5 * (r / LEAN) ** 2 - odd;
        if (v > best) { best = v; ba = a0; bf = f; }
      }
    }
    // third look at the best of them, between the bearings and the lenses: a long lens sees a peak move by much in half a degree
    let ga = ba, gf = bf;
    if (bf) for (let half = 0.5, go = 0; go < 3; go++, half /= 2) for (let it = 0, a1 = ga, f1 = gf; it < 8; it++) {
      const a2 = a1 + half * ASIDE[it], f2 = f1 * (1 + 0.16 * half * LONGER[it]);
      for (let b = 0; b < n; b++) {
        const t = X[b] / f2, u = a2 + Math.atan(t) / step + N, i = Math.floor(u), s = u - i, far = s < 0.5 ? fars[i % N] : fars[(i + 1) % N], e = E[i] * (1 - s) + E[i + 1] * s;
        eb[b] = e * f2 * Math.sqrt(1 + t * t) - Y[b]; const v = 1 + (f2 * f2 * (doubt(far) + ((move * Math.max(0.01, e)) / far) ** 2 + 1e-6)) / e2; wb[b] = 1 / v; lb[b] = 0.5 * Math.log(v);
      }
      let m = 0, r = 0;
      for (let k = 0; k < 4; k++) {
        let W = 0, sx = 0, sy = 0, xx = lean * 2, xy = 0;
        for (let b = 0; b < n; b++) { const d = eb[b] - m - r * X[b], q0 = Wt[b] * wb[b], q = k ? q0 / (1 + (d * d * wb[b]) / (e2 * (k === 1 ? 8 : 2))) : q0, qx = q * X[b]; W += q; sx += qx; sy += q * eb[b]; xx += qx * X[b]; xy += qx * eb[b]; }
        r = (W * xy - sx * sy) / (W * xx - sx * sx); m = (sy - r * sx) / W;
      }
      let c = 0;
      for (let b = 0; b < n; b++) { const d = eb[b] - m - r * X[b], q = (d * d * wb[b]) / (2 * e2); c += Wt[b] * (q / (0.8 + q * (d < 0 ? 0.33 : 0.2)) + lb[b]); }
      const v = (-c / all) * 40 - 0.5 * (m / f2 / LEVEL) ** 2 - 0.5 * (r / LEAN) ** 2 - (open ? usual(f2, like) : 0);
      if (v > best) { best = v; ga = a2; gf = f2; }
    }
    if (best > worst) {
      top.push({ g: gi, x, y, bearing: ga * step, focal: gf, score: best });
      if (top.length >= keep * 2) { top.sort((a, b) => b.score - a.score); top.length = keep; worst = top[keep - 1].score; }
    }
  }
  return top.sort((a, b) => b.score - a.score).slice(0, keep);
}

/** The outline in `n` stretches, the mean of each. */
function thin(o: Outline, n: number): [Float32Array, Float32Array, Float32Array] {
  const X = new Float32Array(n), Y = new Float32Array(n), W = new Float32Array(n), per = o.x.length / n;
  for (let j = 0; j < o.x.length; j++) { const b = Math.min(n - 1, Math.floor(j / per)); X[b] += o.x[j] * o.w[j]; Y[b] += o.y[j] * o.w[j]; W[b] += o.w[j]; }
  for (let b = 0; b < n; b++) if (W[b] > 0.1 * per) { X[b] /= W[b]; Y[b] /= W[b]; W[b] /= per; } else { X[b] = Y[b] = W[b] = 0; }
  return [X, Y, W];
}

interface Try { x: number; y: number; a: number; f: number; eye: number; b: number; r: number; miss: number; score: number; far: number }
interface Weighed { b: number; r: number; miss: number; score: number; far: number }
/** what is left between photo and land at the present outline, with the level line and the leaning that suit best */
function weighed(H: Float32Array, D: Float32Array, from: number, step: number, N: number, o: Outline, a: number, f: number, lens: number | undefined, e: Float32Array, fars: Float32Array): Weighed {
  const n = o.x.length;
  if (f < 0.85 || f > 30) return { b: 0, r: 0, miss: 9, score: -1e9, far: 0 };
  const e2 = (EDGE * o.px) ** 2;
  let bad = 0;
  for (let j = 0; j < n; j++) {
    const da = Math.atan(o.x[j] / f), u = (a + da - from) / step, i = Math.floor(u);
    if (i < 0 || i >= N - 1) { e[j] = NaN; bad++; continue; }
    const t = u - i;
    e[j] = ((H[i] * (1 - t) + H[i + 1] * t) * f) / Math.cos(da) - o.y[j]; fars[j] = D[t < 0.5 ? i : i + 1];
    V[j] = e2 + f * f * doubt(fars[j]);
  }
  if (bad > n * 0.05) return { b: 0, r: 0, miss: 9, score: -1e9, far: 0 };
  // e = b + r x + rest, weighted anew by how well each point agrees. Land behind a tree or a roof is lower than the edge in the photo: that is forgiven sooner than land that should show and doesn't.
  let b = 0, r = 0, wide = 4;
  for (let it = 0; it < 6; it++) {
    let W = 0, sx = 0, sy = 0, xx = 0, xy = 0;
    for (let j = 0; j < n; j++) {
      if (!(e[j] === e[j])) continue;
      const q = e[j] - b - r * o.x[j], t = it ? (q * q) / (V[j] * wide * (q < 0 ? 1 : 0.6)) : 0, w = (o.w[j] * e2) / V[j] / (1 + t);
      W += w; sx += w * o.x[j]; sy += w * e[j]; xx += w * o.x[j] * o.x[j]; xy += w * o.x[j] * e[j];
    }
    const lean = (n / 40) * (e2 / (LEAN * LEAN)); // (a camera is held level to a degree or two)
    const det = W * (xx + lean) - sx * sx;
    r = (W * xy - sx * sy) / det; b = (sy - r * sx) / W; wide = Math.max(1, wide * 0.5);
  }
  let l = 0, m = 0, W = 0; const ds: number[] = [];
  for (let j = 0; j < n; j++) {
    W += o.w[j];
    if (!(e[j] === e[j])) { l -= o.w[j] * 3; continue; }
    const q = e[j] - b - r * o.x[j], c = q < 0 ? 3 : 5;
    l -= o.w[j] * (Math.min(c, Math.log(1 + (q * q) / (2 * V[j]))) + 0.5 * Math.log(V[j] / e2));
    m += o.w[j] * Math.min(q * q, 25 * V[j]); if (o.w[j]) ds.push(fars[j]);
  }
  ds.sort((p, q) => p - q);
  // neighbours in the outline err together: some 40 of them speak for themselves
  return { b, r, miss: Math.sqrt(m / W), score: (l / W) * 40 - 0.5 * (b / f / LEVEL) ** 2 - 0.5 * (r / LEAN) ** 2 - (lens ? 0.5 * (Math.log(f / lens) / 0.03) ** 2 : usual(f, lensOf(o))), far: ds[ds.length >> 1] };
}

/** Every bearing and lens at one spot, each weighed with patience for trees and roofs: the likeliest few that differ. */
export function turnabout(g: Ground, x: number, y: number, whole: Outline, focals: number[], keep = 3, lens?: number, eye = 3): Rough[] {
  const N = whole.guess && whole.guess > 3 ? 2880 : 720, step = (2 * Math.PI) / N, [X, Y, W] = thin(whole, 48), o = { ...whole, x: X, y: Y, w: W }, R = rays(g, latOf(y), 0, step, N, 150, 60000, 1.045);
  const h = new Float32Array(N), d = new Float32Array(N), H = new Float32Array(3 * N), D = new Float32Array(3 * N), e = new Float32Array(48), fars = new Float32Array(48);
  horizon(g, R, x, y, Math.max(0, upAt(g.reliefs[0], x, y)) + eye, h, d);
  for (let k = 0; k < 3; k++) { H.set(h, k * N); D.set(d, k * N); }
  const all: Rough[] = [];
  for (const focal of focals) for (let a = 0; a < N; a++) all.push({ g: 0, x, y, bearing: a * step, focal, score: weighed(H, D, -2 * Math.PI, step, 3 * N, o, a * step, focal, lens, e, fars).score });
  all.sort((p, q) => q.score - p.score);
  const out: Rough[] = [];
  for (const t of all) { if (out.length >= keep) break; if (!out.some((q) => Math.abs(Math.sin((q.bearing - t.bearing) / 2)) < 0.06)) out.push(t); }
  return out;
}

/** Walks from a rough fit to the best one near by: place, bearing and lens by turns, each step half as long once nothing gets better. */
export function settle(g: Ground, s: Rough, whole: Outline, spacing: number, lens?: number, quick = false): Fit {
  const o = quick ? (([x, y, w]) => ({ ...whole, x, y, w }))(thin(whole, 64)) : whole;
  const lat = latOf(s.y), per = ROUND * Math.cos(lat * RAD), n = o.x.length;
  const half = Math.atan(1 / Math.max(0.5, s.focal * 0.8)) + 0.12, step = Math.max(0.0003, (2 * half) / (quick ? 180 : 420)), N = Math.ceil((2 * half) / step);
  const R = rays(g, lat, s.bearing - half, step, N, quick ? 150 : 90, quick ? 60000 : 70000, quick ? 1.05 : 1.03), H = new Float32Array(N), D = new Float32Array(N), e = new Float32Array(n), fars = new Float32Array(n);
  const look = (x: number, y: number, eye: number): void => (quick ? horizon : horizonFine)(g, R, x, y, eye, H, D);
  const weigh = (a: number, f: number): Weighed => weighed(H, D, R.from, step, N, o, a, f, lens, e, fars);
  const relief = g.reliefs[0], up = (x: number, y: number): number => Math.max(0, upAt(relief, x, y));
  let best: Try = { x: s.x, y: s.y, a: s.bearing, f: s.focal, eye: up(s.x, s.y) + 3, ...weighAt(s.x, s.y, up(s.x, s.y) + 3, s.bearing, s.focal) };
  function weighAt(x: number, y: number, eye: number, a: number, f: number) { look(x, y, eye); return weigh(a, f); }
  /** bearing and lens at the outline that was looked at last */
  const turn = (t: Try, da: number, df: number): Try => {
    let b = t;
    for (let k = 0; k < 40; k++) {
      let c = b;
      for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const a = b.a + i * da, f = b.f * (1 + j * df), w = weigh(a, f); if (w.score > c.score + 1e-6) c = { ...b, a, f, ...w }; }
      if (c === b) { if (da < (quick ? 0.0015 : 0.0006)) break; da /= 2; df /= 2; } else b = c;
    }
    return b;
  };
  // finer heights may put a knoll or a gully's side before a spot that saw over the coarse ones: begin at the best one around it
  if (!quick) for (const [d, k0] of [[0.6, 0], [1.3, 0.5], [2.4, 0]]) for (let k = 0; k < 8; k++) {
    const x = s.x + (Math.cos(((k + k0) * Math.PI) / 4) * d * spacing) / per, y = s.y + (Math.sin(((k + k0) * Math.PI) / 4) * d * spacing) / per, eye = up(x, y) + 3, w = weighAt(x, y, eye, s.bearing, s.focal);
    if (w.score > best.score) best = { x, y, a: s.bearing, f: s.focal, eye, ...w };
  }
  look(best.x, best.y, best.eye); best = turn(best, quick ? 0.006 : 0.004, quick ? 0.05 : 0.02);
  for (let d = spacing * 0.6; d > (quick ? 60 : 12); ) {
    let c = best;
    for (let k = 0; k < 8; k++) {
      const x = best.x + (Math.cos((k * Math.PI) / 4) * d) / per, y = best.y + (Math.sin((k * Math.PI) / 4) * d) / per, eye = up(x, y) + 3;
      look(x, y, eye);
      const w = turn({ ...best, x, y, eye, ...weigh(best.a, best.f) }, 0.004, 0.02);
      if (w.score > c.score + 1e-3) c = w;
    }
    if (c === best) d /= 2.2; else best = c;
  }
  return { lat: latOf(best.y), lon: lonOf(best.x), eye: best.eye, bearing: ((best.a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI), focal: best.f, level: -best.b, roll: best.r, miss: best.miss, score: best.score, far: best.far };
}

/** The land's outline as the fit has it, for drawing over the photo: how high at each `x`, in halves of its long side, and how far off. */
export function drawn(g: Ground, f: Fit, xs: Float32Array): { y: Float32Array; far: Float32Array } {
  const y = new Float32Array(xs.length), far = new Float32Array(xs.length), h = new Float32Array(1), d = new Float32Array(1);
  xs.forEach((x, i) => {
    const a = Math.atan(x / f.focal);
    horizonFine(g, rays(g, f.lat, f.bearing + a, 1, 1, 90, 70000, 1.02), mercX(f.lon), mercY(f.lat), f.eye, h, d);
    y[i] = (h[0] * f.focal) / Math.cos(a) + f.level - f.roll * x; far[i] = d[0];
  });
  return { y, far };
}
