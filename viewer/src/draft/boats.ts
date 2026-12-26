// BOATS: a town on the water is not itself without them, and no map draws one. They lie along quays and in basins that land shelters, painted and
// built as the coast does it: gondolas in Venice, dark sloops in Holland, narrowboats on English canals, double-ended ones in the South
// (photocopy/harbour.py has the same for surveyed towns).
import { dice, type Plot, type Quay } from './plot';
import { ark } from './arks';
import type { Quad } from './quays';

const PLATE = 3, METAL = 5, PANE = 7, WOOD = 8, PLASTER = 11, HALF = 512, N = 1024;
const tone = (hex: string): number[] => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return Math.round(Math.sqrt(v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * 255); });
type Kind = 'gondola' | 'south' | 'north' | 'launch' | 'sloop' | 'narrow';
/** hull, strake, wood */
const PAINT: Record<Kind, string[][]> = {
  gondola: [['#0e0e10', '#141416', '#3a2a1c'], ['#0e0e10', '#0e0e10', '#4a1518']],
  south: [['#2f74b5', '#f0eee6', '#c9a26a'], ['#e9e7df', '#2f6ea3', '#c9a26a'], ['#2a8f8a', '#efe9d8', '#b98a55'], ['#eceae2', '#a8382e', '#b98a55'], ['#3d7d55', '#efe9d8', '#b98a55'], ['#234f86', '#e8c65a', '#c9a26a']],
  north: [['#20262c', '#c9c6bb', '#8a6a47'], ['#24405c', '#e6e3d8', '#8a6a47'], ['#e6e3d8', '#24405c', '#97764f'], ['#3c5a45', '#d9d5c8', '#8a6a47'], ['#7a2f28', '#e6e3d8', '#8a6a47'], ['#8d6b45', '#6d5033', '#8a6a47']],
  launch: [['#ecebe6', '#2b3f58', '#d8d4c8'], ['#e8e7e2', '#8f979c', '#c9b48a'], ['#24405c', '#ecebe6', '#d8d4c8'], ['#ecebe6', '#a8382e', '#d8d4c8']],
  sloop: [['#1d2a38', '#8a6a47', '#8a6a47'], ['#22312a', '#b9a37c', '#8a6a47'], ['#2a2a2c', '#8f8a80', '#7a5c3c'], ['#d9d6cb', '#24405c', '#8a6a47'], ['#54616a', '#22282c', '#7a5c3c']],
  narrow: [['#1f3b2c', '#8d2a22', '#7a5c3c'], ['#23304f', '#a83a2c', '#7a5c3c'], ['#5a1f22', '#1f3b2c', '#7a5c3c'], ['#1d2226', '#2f5f94', '#7a5c3c']],
};
const COVERS = ['#2f5f94', '#3a6f8f', '#4d7a5f', '#c9ccc8', '#8fa6b3', '#35506b', '#b7a98c'], SOUTH = /^(IT|FR|ES|PT|GR|CY|MT|HR|ME|AL|TR|TN|MA|DZ|EG|LB|IL|BR|MX|CU|TH|VN|ID|MY|PH|IN|LK)$/;

/** What lies here, how much of a quay it takes, and how far apart. */
function habit(plot: Plot): { kinds: [Kind, number][]; share: number; poles: boolean } {
  const { lat, lon } = plot.frame, cc = plot.kit.cc ?? '';
  if (lat > 45.2 && lat < 45.6 && lon > 12.1 && lon < 12.6) return { kinds: [['gondola', 4], ['launch', 3], ['south', 2]], share: 0.55, poles: true };
  if (cc === 'NL' || cc === 'BE') return { kinds: [['sloop', 5], ['launch', 1], ['north', 1]], share: 0.55, poles: false };
  if (cc === 'DK') return { kinds: [['north', 5], ['launch', 2]], share: 0.5, poles: false };
  if (cc === 'GB') return { kinds: [['narrow', 3], ['north', 3], ['launch', 2]], share: 0.3, poles: false };
  return SOUTH.test(cc) ? { kinds: [['south', 4], ['launch', 3]], share: 0.38, poles: false } : { kinds: [['launch', 3], ['north', 3]], share: 0.32, poles: false };
}
const SIZE: Record<Kind, [number, number, number]> = { gondola: [10.8, 10.9, 0.132], south: [4.4, 6.4, 0.36], north: [4.2, 6.2, 0.37], launch: [5.2, 7.6, 0.33], sloop: [5.4, 7.4, 0.33], narrow: [12, 17.5, 0.13] };

/** Lays them along the quays; hands back how many. */
export function boats(plot: Plot, draw: Quad, under: (x: number, z: number) => boolean): number {
  const S = plot.shore;
  if (!S) return 0;
  if (!S.walls.length || plot.living === 'country') { for (const a of S.arks ?? []) ark(plot, draw, a); return S.arks?.length ?? 0; }
  // (a small river has no harbor: only where canals are what a town lives by do boats lie on narrow water)
  const wide = plot.frame.lat > 45.2 && plot.frame.lat < 45.6 && plot.frame.lon > 12.1 && plot.frame.lon < 12.6 || /^(NL|BE|GB|DK)$/.test(plot.kit.cc ?? '') ? [] : [12, 24, 36];
  const h = habit(plot), all = h.kinds.reduce((a, k) => a + k[1], 0), [ex, ez] = plot.frame.corner, had: [number, number, number][] = [];
  const wet = (x: number, z: number): boolean => { const i = Math.floor(x + HALF), j = Math.floor(z + HALF); return i >= 0 && j >= 0 && i < N && j < N && S.wet[j * N + i] === 1; };
  let n = 0;
  for (const a of S.arks ?? []) { ark(plot, draw, a); had.push([a.x, a.z, a.far * 2 + 4]); }
  const along = (w: Quay, from: number, to: number): void => {
    const far = [0];
    for (let i = 1; i < w.p.length; i++) far.push(far[i - 1] + Math.hypot(w.p[i][0] - w.p[i - 1][0], w.p[i][1] - w.p[i - 1][1]));
    const at = (s: number): { x: number; z: number; u: number; v: number; low: number } => { let i = 0; while (i < far.length - 2 && far[i + 1] < s) i++; const t = Math.min(1, Math.max(0, (s - far[i]) / (far[i + 1] - far[i] || 1))), m = (a: number, b: number): number => a + (b - a) * t, u = m(w.n[i][0], w.n[i + 1][0]), v = m(w.n[i][1], w.n[i + 1][1]), l = Math.hypot(u, v) || 1; return { x: m(w.p[i][0], w.p[i + 1][0]), z: m(w.p[i][1], w.p[i + 1][1]), u: u / l, v: v / l, low: m(w.low[i], w.low[i + 1]) }; };
    for (let s = 4; s < far[far.length - 1] - 4 && n < 130;) {
      const q = at(s), away = Math.hypot(q.x, q.z);
      if (away < from || away >= to) { s += 3; continue; }
      const lot = (k: string): number => dice(Math.round(q.x - ex), Math.round(q.z - ez), k), g = (dice(Math.round((q.x - ex) / 38), Math.round((q.z - ez) / 38), 'moor') + lot('moor')) / 2; // (they keep company)
      let pick = lot('kind') * all, kind: Kind = h.kinds[0][0];
      for (const [k, f] of h.kinds) { kind = k; pick -= f; if (pick < 0) break; }
      const [a, b, slim] = SIZE[kind], L = a + (b - a) * lot('long'), B = L * slim * (0.94 + 0.12 * lot('broad')), c = at(s + L / 2), off = 0.55 + B / 2, x = c.x - c.u * off, z = c.z - c.v * off, dx = c.v, dz = -c.u;
      // open water under all of it, room for others to pass, and nothing overhead
      const free = Math.max(Math.abs(x), Math.abs(z)) < HALF - 20 && [-0.5, 0, 0.5].every((t) => wet(x + dx * L * t - c.u * B, z + dz * L * t - c.v * B) && !under(x + dx * L * t, z + dz * L * t)) && [B / 2 + 1.5, B / 2 + 3.5, ...wide].every((t) => wet(x - c.u * t, z - c.v * t)) && had.every(([p, r, l]) => Math.hypot(p - x, r - z) > (l + L) * 0.36 + 1);
      if (!free || g > 0.5 * h.share + 0.25) { s += free ? L + 1.5 : 3; continue; }
      const turn = (lot('turn') - 0.5) * 0.07, way = lot('way') < 0.5 ? 1 : -1, cx = (dx + c.u * turn) * way, cz = (dz + c.v * turn) * way;
      boat(draw, { x, z, y: c.low, c: [cx, cz], L, B, kind, lot });
      if (h.poles) for (const t of kind === 'gondola' ? [-0.52, 0.02, 0.52] : [-0.55, 0.55]) { const o = off + B / 2 + 0.35; pole(draw, c.x - c.u * o + dx * L * t, c.low, c.z - c.v * o + dz * L * t, 1.7 + 0.9 * lot(`pole${t}`), kind === 'gondola' && lot(`paint${t}`) < 0.35); }
      had.push([x, z, L]); n++;
      s += L + 1 + 3 * lot('gap');
    }
  };
  // (those by the spot first: there are only so many, and one canal is long enough for all of them)
  const by = new Map(S.walls.map((w) => [w, Math.min(...w.p.map((q) => Math.hypot(q[0], q[1])))]));
  const walls = [...S.walls].sort((a, b) => by.get(a)! - by.get(b)!);
  for (const [from, to] of [[0, 160], [160, 300], [300, 1e4]]) for (const w of walls) if (by.get(w)! < to) along(w, from, to);
  S.moored = had;
  return n;
}

const POLE = tone('#4d3a29'), WHITE = tone('#e6e3d8'), RED = tone('#9c2f28'), BLUE = tone('#2f5f94');
function pole(draw: Quad, x: number, y: number, z: number, high: number, striped: boolean): void {
  const r = 0.11, m = 7, c = Array.from({ length: m + 1 }, (_, i): [number, number] => [Math.cos((i / m) * 2 * Math.PI), Math.sin((i / m) * 2 * Math.PI)]), steps = striped ? 7 : 1, p = dice(x, z) < 0.5 ? RED : BLUE;
  for (let k = 0; k < steps; k++) { const a = k ? y + (high * k) / steps : y - 2.5, b = y + (high * (k + 1)) / steps; for (let i = 0; i < m; i++) { const [u, v] = c[i], [s, t] = c[i + 1]; draw([[x + u * r, a, z + v * r], [x + u * r, b, z + v * r], [x + s * r, b, z + t * r], [x + s * r, a, z + t * r]], y, striped ? PLATE : WOOD, striped ? (k % 2 ? WHITE : p) : POLE, 0, [[u, 0, v], [u, 0, v], [s, 0, t], [s, 0, t]]); } }
  for (let i = 0; i + 2 < m; i += 2) draw([0, i + 1, i + 2, i + 2].map((j) => [x + c[j][0] * r, y + high, z + c[j][1] * r]).reverse(), y, WOOD, POLE, 0);
}

/** (weed and tide marks are for what stands in the water, not for what floats on it) */
const DRY = -1e4;
interface Boat { x: number; y: number; z: number; c: [number, number]; L: number; B: number; kind: Kind; lot: (k: string) => number }
function boat(draw: Quad, { x, y, z, c, L, B, kind, lot }: Boat): void {
  const set = PAINT[kind][Math.floor(lot('paint') * PAINT[kind].length)], [hull, wale, wood] = set.map(tone), gondola = kind === 'gondola', narrow = kind === 'narrow', ends = gondola || (kind === 'south' && lot('ends') < 0.7);
  const H = gondola ? 0.5 : narrow ? 0.75 : kind === 'launch' ? L * 0.15 : L * 0.125, draft = gondola ? 0.15 : 0.3, off = Math.hypot(x, z) > 220, round = kind === 'sloop', even = off ? 13 : 17, // (one across the basin is seen small)
    T = [...(round ? [0, 0.006, 0.02, 0.04] : [0]), ...Array.from({ length: even - 1 }, (_, i) => (i + 1) / (even - 1))], n = T.length; // stern to bow
  const half = T.map((t) => (B / 2) * Math.max(0.02, ends ? Math.sin(Math.PI * t) ** (gondola ? 0.8 : 0.62) : narrow ? Math.min(1, (0.55 + t * 9) , ((1 - t) * 12) ** 0.6) : t < 0.45 ? (0.82 + 0.18 * Math.sin((Math.PI * t) / 0.9)) * (round ? Math.sqrt(1 - (1 - Math.min(1, t / 0.15)) ** 2) /* (a Dutch sloop is round behind) */ : t < 0.2 ? 0.86 + 0.14 * Math.sin((Math.PI * t) / 0.4) : 1) : Math.max(0, Math.cos((Math.PI * (t - 0.45)) / 1.1)) ** 0.7));
  const sheer = T.map((t) => (gondola ? H + 0.95 * Math.max(0, (t - 0.72) / 0.28) ** 2.2 + 0.75 * Math.max(0, (0.26 - t) / 0.26) ** 2 : narrow ? H + 0.15 * Math.max(0, (t - 0.85) / 0.15) : H + L * (0.03 * (2 * t - 1) ** 2 + 0.035 * Math.max(2 * t - 1, 0) ** 2)));
  const keel = T.map((t) => -draft + (gondola ? 0.75 * Math.max(0, (t - 0.78) / 0.22) ** 2 + 0.6 * Math.max(0, (0.22 - t) / 0.22) ** 2 : L * 0.1 * Math.max(0, (t - 0.82) / 0.18) ** 2 + (ends || round ? L * (round ? 0.055 : 0.09) * Math.max(0, (0.16 - t) / 0.16) ** 2 : 0)));
  const run = T.map((t) => (t - 0.5) * L), roll = (lot('roll') - 0.5) * 0.05, at = (a: number, q: number, up: number): number[] => [x + c[0] * a - c[1] * q, y + up + q * roll, z + c[1] * a + c[0] * q];
  /** A smooth skin over rows of points. */
  const skin = (P: number[][][], stuff: number, col: number[], out: number): void => {
    const nor = P.map((r, i) => r.map((_, j) => {
      const a = P[Math.min(P.length - 1, i + 1)][j], b = P[Math.max(0, i - 1)][j], d = r[Math.min(r.length - 1, j + 1)], e = r[Math.max(0, j - 1)], u = a.map((v, k) => v - b[k]), v = d.map((q, k) => q - e[k]), m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = (Math.hypot(...m) || 1) * out;
      return m.map((q) => q / l);
    }));
    for (let i = 0; i + 1 < P.length; i++) for (let j = 0; j + 1 < P[i].length; j++) { const k: [number, number][] = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]]; if (out > 0) k.reverse(); draw(k.map(([a, b]) => P[a][b]), DRY, stuff, col, 0, k.map(([a, b]) => nor[a][b])); }
  };
  const V = off ? [0, 0.4, 1] : [0, 0.25, 0.5, 0.75, 1], flare = V.map((v) => (narrow ? Math.min(1, 0.8 + v) : Math.sin((v * Math.PI) / 2) ** 0.8));
  for (const s of [1, -1]) {
    skin(T.map((_, i) => V.map((v, j) => at(run[i], s * half[i] * flare[j], keel[i] + (sheer[i] - keel[i]) * v))), PLATE, hull, s);
    skin(T.map((_, i) => V.map((v, j) => at(run[i] * 0.985, s * Math.max(0, half[i] * flare[j] - 0.04), keel[i] + (sheer[i] - keel[i]) * v + 0.02))), gondola ? PLATE : WOOD, wood, -s);
    skin(T.map((_, i) => [at(run[i], s * (half[i] + 0.012), sheer[i] - 0.13), at(run[i], s * (half[i] + 0.02), sheer[i] + 0.004)]), PLATE, wale, s);
    skin(T.map((_, i) => [at(run[i], s * (half[i] + 0.045), sheer[i] + 0.012), at(run[i], s * Math.max(0, half[i] - 0.07), sheer[i] + 0.012)]), gondola ? PLATE : WOOD, gondola ? hull : wood, s);
  }
  /** How broad it is, and how high its side stands, so far from its middle. */
  const read = (of: number[]) => (a: number): number => { const t = Math.min(1, Math.max(0, a / L + 0.5)); let i = 0; while (i < n - 2 && T[i + 1] < t) i++; return of[i] + (of[i + 1] - of[i]) * ((t - T[i]) / (T[i + 1] - T[i])); }, wide = read(half), edge = read(sheer);
  const flat = (a: number, b: number, q: number, r: number, up: number, stuff: number, col: number[]): void => draw([at(a, q, up), at(a, r, up), at(b, r, up), at(b, q, up)].reverse(), DRY, stuff, col, 0, [0, 1, 2, 3].map(() => [0, 1, 0]));
  /** Four sides and a lid: `lean` how much narrower it is on top. */
  const box = (a: number, b: number, q: number, lo: number, hi: number, lean: number, stuff: number, col: number[], lid: number[], glass = false): void => {
    const u = [[a, -q], [b, -q], [b, q], [a, q]], o = u.map(([s, t]) => [(a + b) / 2 + (s - (a + b) / 2) * (1 - lean), t * (1 - lean)]);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, f = [at(u[i][0], u[i][1], lo), at(o[i][0], o[i][1], hi), at(o[j][0], o[j][1], hi), at(u[j][0], u[j][1], lo)], m = at((u[i][0] + u[j][0]) / 2, (u[i][1] + u[j][1]) / 2, 0), k = at((a + b) / 2, 0, 0), l = Math.hypot(m[0] - k[0], m[2] - k[2]) || 1, w = [(m[0] - k[0]) / l, 0, (m[2] - k[2]) / l]; draw(f, DRY, glass ? PANE : stuff, col, 0, f.map(() => w)); }
    draw(o.map(([s, t]) => at(s, t, hi)).reverse(), DRY, stuff, lid, 0, o.map(() => [0, 1, 0]));
  };
  if (round) { // a rudder hung behind it, its head over the edge
    const R = [[-L / 2 - 0.02, -draft - 0.05], [-L / 2 - 0.3, -draft], [-L / 2 - 0.24, sheer[0] * 0.55], [-L / 2 - 0.06, sheer[0] + 0.1]];
    for (const e of [1, -1]) draw((e > 0 ? R : [...R].reverse()).map(([a, h]) => at(a, e * 0.018, h)), DRY, WOOD, wood, 0, R.map(() => [-c[1] * e, 0, c[0] * e]));
  } else if (!ends) { // the flat board behind, as deep and as curved as the sides that end on it
    for (let j = 0; j + 1 < V.length; j++) for (const e of [1, -1]) {
      const y = (v: number): number => keel[0] + (sheer[0] - keel[0]) * v, q = half[0] * flare[j], o = half[0] * flare[j + 1], a = run[0] + (e < 0 ? 0.03 : 0), f = [at(a, -q, y(V[j])), at(a, -o, y(V[j + 1])), at(a, o, y(V[j + 1])), at(a, q, y(V[j]))];
      draw(e > 0 ? f : f.reverse(), DRY, e > 0 ? PLATE : WOOD, e > 0 ? hull : wood, 0, f.map(() => [-c[0] * e, 0, -c[1] * e]));
    }
    draw([at(run[0] - 0.012, -half[0], sheer[0] - 0.13), at(run[0] - 0.012, -half[0], sheer[0] + 0.004), at(run[0] - 0.012, half[0], sheer[0] + 0.004), at(run[0] - 0.012, half[0], sheer[0] - 0.13)], DRY, PLATE, wale, 0, [0, 1, 2, 3].map(() => [-c[0], 0, -c[1]]));
    flat(run[0] - 0.02, run[0] + 0.07, -half[0], half[0], sheer[0] + 0.012, WOOD, wood);
  }
  if (gondola) {
    // decked at both ends, a red or black seat amidships, and the comb of steel at the bow
    for (const [a, b] of [[0, Math.round(n * 0.3)], [Math.round(n * 0.6), n - 1]]) for (let i = a; i < b; i++) draw([at(run[i], -half[i], sheer[i]), at(run[i], half[i], sheer[i]), at(run[i + 1], half[i + 1], sheer[i + 1]), at(run[i + 1], -half[i + 1], sheer[i + 1])], DRY, PLATE, hull, 0, [0, 1, 2, 3].map(() => [0, 1, 0]));
    flat(-L * 0.24, L * 0.2, -B * 0.4, B * 0.4, 0.08, WOOD, tone('#4a3524'));
    box(-L * 0.1, -L * 0.03, B * 0.36, 0.08, 0.62, 0.06, PLASTER, tone(lot('seat') < 0.6 ? '#7a1f22' : '#1b1b1f'), tone(lot('seat') < 0.6 ? '#8d2a2a' : '#232327'));
    const e = run[n - 1], t = sheer[n - 1], steel = tone('#b9bec2');
// a blade bent like an S with a broad head, six teeth forward for the quarters of the town and one back for the Giudecca
    const blade = off ? [[-0.12, -0.75, 0.06], [0.05, 0, 0.08], [0.08, 0.5, 0.14]] : [[-0.20, -0.78, 0.04], [-0.05, -0.5, 0.05], [0.03, -0.22, 0.055], [0.05, 0.06, 0.055], [0.02, 0.22, 0.06], [0.03, 0.31, 0.1], [0.08, 0.40, 0.155], [0.1, 0.48, 0.16], [0.07, 0.55, 0.1], [0.02, 0.58, 0.03]];
    const plate = (p: number[][]): void => { for (const s of [1, -1]) draw((s > 0 ? p : [...p].reverse()).map(([a, h]) => at(e + a, s * 0.014, t + h)), DRY, METAL, steel, 0, p.map(() => [-c[1] * s, 0, c[0] * s])); };
    for (let i = 1; i < blade.length; i++) {
      const [a, h, w] = blade[i - 1], [b, k, v] = blade[i];
      plate([[a - w, h], [b - v, k], [b + v, k], [a + w, h]]);
      for (const s of [1, -1]) { const f = [at(e + a + s * w, -0.014, t + h), at(e + b + s * v, -0.014, t + k), at(e + b + s * v, 0.014, t + k), at(e + a + s * w, 0.014, t + h)]; draw(s > 0 ? f : f.reverse(), DRY, METAL, steel, 0, f.map(() => [c[0] * s, 0, c[1] * s])); }
    }
    if (!off) for (let i = 0; i < 7; i++) { const back = i > 5, h = back ? -0.12 : -0.46 + i * 0.105, a = back ? -0.2 : 0.03 - 0.6 * Math.max(0, -0.2 - h) ** 1.2; plate([[a, h], [a, h + 0.05], [a + 0.24, h + 0.05], [a + 0.24, h]]); }
    if (lot('cover') < 0.45) skin(T.slice(4, Math.round(n * 0.65)).map((_, k) => [-1, -0.5, 0, 0.5, 1].map((q) => at(run[k + 4], q * (half[k + 4] + 0.03), sheer[k + 4] + 0.05 + 0.32 * (1 - q * q)))), PLASTER, tone('#2f5f94'), -1);
    return;
  }
  if (narrow) {
    const a = -L * 0.36, b = L * 0.34, q = B * 0.41, lid = tone('#6f6f68');
    box(a, b, q, H - 0.05, H + 0.85, 0.02, PLATE, wale, lid);
    for (const s of [1, -1]) for (let k = 0; k < 6; k++) { const m = a + ((k + 0.7) / 6.4) * (b - a), w = 0.42; draw([at(m - w, s * (q + 0.004), H + 0.32), at(m - w, s * (q + 0.002), H + 0.62), at(m + w, s * (q + 0.002), H + 0.62), at(m + w, s * (q + 0.004), H + 0.32)], DRY, PANE, tone('#20262b'), 0, [0, 1, 2, 3].map(() => [-c[1] * s, 0, c[0] * s])); }
    flat(-L * 0.5, -L * 0.36, -B * 0.42, B * 0.42, H * 0.6, WOOD, wood); flat(b, L * 0.46, -B * 0.4, B * 0.4, H * 0.75, WOOD, wood);
    return;
  }
  if (lot('cover') < (kind === 'sloop' ? 0.6 : 0.4)) { // a tarpaulin over all of it, high along the middle and tied down at the sides
    const Q = [-1.02, -1, -0.6, -0.25, 0, 0.25, 0.6, 1, 1.02], cloth = tone(COVERS[Math.floor(lot('cloth') * COVERS.length)]), over = T.map((t, i) => Q.map((q) => at(run[i], q * (half[i] + 0.05), sheer[i] + 0.03 - (Math.abs(q) > 1 ? 0.13 : 0) + L * 0.065 * Math.sqrt(Math.sin(Math.PI * Math.min(0.988, Math.max(round || ends ? 0.012 : 0.04, t)))) * (1 - Math.min(1, Math.abs(q)) ** 1.6))));
    skin(over, PLASTER, cloth, -1);
    if (!round && !ends) for (let k = 1; k + 2 < Q.length; k++) draw([Q[k], Q[k + 1]].map((q) => at(run[0], q * half[0], sheer[0])).concat([over[0][k + 1], over[0][k]]).reverse(), DRY, PLASTER, cloth, 0, [0, 1, 2, 3].map(() => [-c[0], 0, -c[1]])); // (and down over the board behind)
    return;
  }
  // its floor, as broad as the hull leaves it at that height
  const room = T.map((_, i) => { const v = Math.min(1, Math.max(0, (0.02 - keel[i]) / (sheer[i] - keel[i]))); return Math.max(0, half[i] * Math.sin((v * Math.PI) / 2) ** 0.8 - 0.05); });
  for (let i = 0; i + 1 < n; i++) if (T[i] >= 0.03 && T[i + 1] <= 0.86) draw([at(run[i], -room[i], 0.02), at(run[i], room[i], 0.02), at(run[i + 1], room[i + 1], 0.02), at(run[i + 1], -room[i + 1], 0.02)].reverse(), DRY, WOOD, wood, 0, [0, 1, 2, 3].map(() => [0, 1, 0]));
  if (kind === 'launch') { // decked in front, a screen, and seats behind it
    for (let i = Math.floor(n * 0.6); i < n - 1; i++) draw([at(run[i], -half[i], sheer[i] + 0.02), at(run[i], half[i], sheer[i] + 0.02), at(run[i + 1], half[i + 1], sheer[i + 1] + 0.02), at(run[i + 1], -half[i + 1], sheer[i + 1] + 0.02)], DRY, PLATE, tone('#e6e4dc'), 0, [0, 1, 2, 3].map(() => [0, 1, 0]));
    const a = L * 0.12, q = wide(a) * 0.86, up = edge(a);
    if (lot('cabin') < 0.4) { box(-L * 0.1, L * 0.2, q, up - 0.15, up + 0.42, 0.06, PLASTER, tone('#e6e4dc'), tone('#e6e4dc')); box(-L * 0.09, L * 0.17, q * 0.93, up + 0.42, up + 0.76, 0.12, PANE, tone('#2b343a'), tone('#2b343a')); box(-L * 0.11, L * 0.15, q * 0.9, up + 0.76, up + 0.83, 0.03, PLASTER, tone('#e2e0d8'), tone('#e2e0d8')); }
    else { draw([at(a, -q, up), at(a - 0.35, -q * 0.9, up + 0.48), at(a - 0.35, q * 0.9, up + 0.48), at(a, q, up)], DRY, PANE, tone('#2b343a'), 0, [0, 1, 2, 3].map(() => [c[0] * 0.8, 0.6, c[1] * 0.8])); box(-L * 0.12, -L * 0.03, q * 0.8, 0.02, up - 0.02, 0.05, PLASTER, tone('#c9c4b6'), tone('#d6d1c4')); box(-L * 0.38, -L * 0.28, q * 0.8, 0.02, up - 0.06, 0.05, PLASTER, tone('#c9c4b6'), tone('#d6d1c4')); }
  } else for (const u of [-0.3, -0.05, 0.18]) { const a = u * L, q = wide(a) * 0.93, up = edge(a) - 0.18; box(a - 0.12, a + 0.12, q, up - 0.05, up, 0, WOOD, wood, wood); } // thwarts
  if (!round && lot('motor') < 0.7) box(-L / 2 - 0.34, -L / 2 - 0.02, 0.15, -0.3, edge(-L / 2) + 0.38, 0.12, PLATE, tone(lot('make') < 0.6 ? '#22262a' : '#e4e4df'), tone('#22262a'));
}
