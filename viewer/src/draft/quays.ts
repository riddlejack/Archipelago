// QUAYS: where a town comes down to the water there is a wall, not a beach. Between houses and streets on one hand and water on the other the
// ground is carried level up to the bank, the bed is cut away at its foot, and a wall of the country's stone with a coping stands on the line
// (photocopy/embank.py has the same from surveys; here only the map says where).
import { dice, type Plot, type Quay } from './plot';
import { blur, distance } from './raster';
import { fill } from './roads-field';

/** One face, its corners in order; what it is made of, its colour and the height of its courses as bridges.ts reads them; for what is round, which way each corner looks. */
export type Quad = (p: number[][], water: number, stuff?: number, tone?: number[], size?: number, nor?: number[][]) => void;

const STONE = 1, CONCRETE = 2, METAL = 5, BRICK = 9;
/** What such walls and their copings are built of, as photocopy/embank.py has it. */
const BUILT: [RegExp, string, string, number][] = [
  [/^(FR|MC)$/, '#b3ab9c', '#c2bbad', STONE], [/^(IT|SM|VA|MT)$/, '#a5937a', '#c9c1b2', STONE], [/^(ES|PT)$/, '#b3a58a', '#c4baa6', STONE], [/^(GB|IE)$/, '#8d8a83', '#a9a59c', STONE], [/^(NL|BE)$/, '#7a4b3c', '#a7a39a', BRICK],
  [/^(SE|NO|FI|DK|EE|LV|LT|IS)$/, '#8b8985', '#a5a29c', STONE], [/^(DE|AT|CH|LI|LU)$/, '#9a9184', '#b1aaa0', STONE], [/^(PL|CZ|SK|HU|RO|RU|UA|BY|MD)$/, '#978e80', '#b1aa9e', STONE], [/^(HR|BA|RS|ME|AL|MK|BG|SI|XK)$/, '#b3a88f', '#c2b9a5', STONE],
  [/^(GR|CY)$/, '#b9ae98', '#cbc3b2', STONE], [/^(TR|IL|LB|SY|JO|EG|MA|TN|DZ)$/, '#c2ae88', '#cdbd9c', STONE], [/^(IN|NP|LK)$/, '#a08a70', '#b3a288', STONE], [/^(JP|KR|CN|TW)$/, '#8f8c85', '#a8a59d', STONE],
];
const tone = (hex: string): number[] => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return Math.round(Math.sqrt(v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * 255); });
/** How such a wall looks in a country: the colours of its face and its coping, what it is of, how high its courses are. */
export function builtOf(cc: string): { face: number[]; cap: number[]; stuff: number; course: number } {
  const [, wall, cope, stuff] = BUILT.find(([r]) => r.test(cc)) ?? [0, '#a5a199', '#b6b2a9', CONCRETE] as const;
  return { face: tone(wall), cap: tone(cope), stuff, course: stuff === BRICK ? 4 : 19 };
}
/** Draws faces that are told which way they look, whatever order their corners come in. */
export const facing = (draw: Quad) => (look: number[], p: number[][], ...as: [number, number, number[], number?]): void => {
  const [q, r, s, t] = p, u = [s[0] - q[0], s[1] - q[1], s[2] - q[2]], v = [t[0] - r[0], t[1] - r[1], t[2] - r[2]];
  draw((u[1] * v[2] - u[2] * v[1]) * look[0] + (u[2] * v[0] - u[0] * v[2]) * look[1] + (u[0] * v[1] - u[1] * v[0]) * look[2] < 0 ? [...p].reverse() : p, ...as);
};
/** What nobody walls off: sand, and what grows. */
const SOFT = /^(beach|sand|shingle|wetland|marsh|mud|reed|wood|forest|scrub|farmland|meadow|orchard|dune|cliff|bare_rock|rock|golf_course|nature_reserve)$/;
const WAYS = /^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|pedestrian|footway|steps|service)$/;
const HALF = 512, N = 1024, STEP = 3;

/** The same for the banks past the near square, as far as the near houses go (`to`), which are only seen from afar: blocks for afield.ts, their tops level with
 *  the street and their faces in the water. The ground behind them comes up to them. */
export function embankAfield(plot: Plot, far: { banks: Float64Array[]; wet: Uint8Array; level: Float32Array } | null, to: number): number[] {
  const out: number[] = [];
  if (!far || plot.living === 'suburb' || (plot.map.building?.length ?? 0) < 20) return out;
  const { half, n, cell, h } = plot.lands[1], { wet, level } = far, at = (x: number, z: number): number => { const i = Math.floor((x + half) / cell), j = Math.floor((z + half) / cell); return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i; };
  const roof = new Uint8Array(n * n), street = new Uint8Array(n * n), soft = new Uint8Array(n * n), city = plot.living === 'city';
  for (const s of plot.map.building ?? []) if (s.kind === 3) for (let i = 0; i < s.p[0].length; i += 2) { const o = at(s.p[0][i], s.p[0][i + 1]); if (o >= 0) roof[o] = 1; }
  for (const l of ['land', 'land_use']) for (const s of plot.map[l] ?? []) if (s.kind === 3 && (SOFT.test(String(s.props.class ?? '')) || SOFT.test(String(s.props.subtype ?? '')))) fill(s.p, half, n, (j, a, b) => { soft.fill(1, j * n + a, j * n + b + 1); });
  for (const s of plot.map.segment ?? []) if (s.kind === 2 && WAYS.test(String(s.props.class ?? ''))) for (const p of s.p) for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], m = Math.max(1, Math.ceil(Math.hypot(dx, dz) / cell));
    for (let k = 0; k <= m; k++) { const o = at(p[i] + (dx * k) / m, p[i + 1] + (dz * k) / m); if (o >= 0 && !wet[o]) street[o] = 1; }
  }
  const share = blur(Float32Array.from(roof), n, 7), toHouse = distance((o) => roof[o] === 1, n, cell, 40), toStreet = distance((o) => street[o] === 1, n, cell, 40), look = builtOf(plot.kit.cc);
  const light = (c: number[]): number[] => c.map((v) => (v / 255) ** 2), face = light(look.face), cap = light(look.cap), up = new Float32Array(n * n).fill(NaN), near = new Float32Array(n * n).fill(99);
  const mine = (plot.quayed = new Uint8Array(n * n));
  for (const ring of far.banks) for (let i = 0; i < ring.length; i += 2) {
    const j = (i + 2) % ring.length, dx = ring[j] - ring[i], dz = ring[j + 1] - ring[i + 1], L = Math.hypot(dx, dz), m = Math.max(1, Math.round(L / 24));
    if (L < 1.5) continue;
    for (let k = 0; k < m; k++) {
      const x = ring[i] + (dx * (k + 0.5)) / m, z = ring[i + 1] + (dz * (k + 0.5)) / m, e = Math.max(Math.abs(x), Math.abs(z));
      if (e < HALF + 6 || e > to) continue;
      let u = -dz / L, v = dx / L; // the way inland
      const wetAt = (d: number): boolean => { const o = at(x + u * d, z + v * d); return o >= 0 && wet[o] === 1; };
      if (wetAt(12) && !wetAt(-12)) { u = -u; v = -v; }
      const q = at(x + u * 10, z + v * 10), w = at(x - u * 10, z - v * 10);
      if (q < 0 || w < 0 || wetAt(12) || !wetAt(-12) || !wetAt(-22) || soft[q] || share[q] < (city ? 0.03 : 0.12) || (toHouse[q] > (city ? 24 : 12) && toStreet[q] > (city ? 20 : 10))) continue;
      const g = [12, 18, 24, 30].map((d) => plot.ground(x + u * d, z + v * d)).sort((a, b) => a - b), low = Number.isFinite(level[w]) ? level[w] : g[0] - 3, top = Math.min(low + 6.5, Math.max(low + 1, (g[1] + g[2]) / 2));
      out.push(x + u * 3, low - 3, z + v * 3, L / m / 2 + 0.4, 3, top + 0.25 - low + 3, 0, dx / L, dz / L, ...face, ...cap, -1);
      for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) {
        const o = at(x + a * cell, z + b * cell);
        if (o < 0) continue;
        const X = ((o % n) + 0.5) * cell - half, Z = (Math.floor(o / n) + 0.5) * cell - half, d = Math.hypot(X - x, Z - z);
        if (d < near[o]) { near[o] = d; up[o] = top; }
      }
    }
  }
  for (let o = 0; o < n * n; o++) if (near[o] < 22 && !wet[o]) { h[o] += (up[o] - h[o]) * (near[o] < 13 ? 1 : (22 - near[o]) / 9); if (near[o] < 13) mine[o] = 1; }
  return out;
}

/** Finds where the walls stand, and makes the ground meet them. Before the streets are laid. */
export function embank(plot: Plot): void {
  const S = plot.shore, land = plot.lands[0];
  if (!S) return;
  const loose = plot.living === 'suburb' || (plot.map.building?.length ?? 0) < 20; // (nobody walls the banks there, but a pier has its sides anywhere)
  if (loose && !S.piers) return;
  const { wet, level } = S, { h, n } = land, cell = (x: number, z: number): number => { const i = Math.floor(x + HALF), j = Math.floor(z + HALF); return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i; };
  const roof = new Uint8Array(N * N), street = new Uint8Array(N * N), soft = new Uint8Array(N * N);
  for (const s of plot.map.building ?? []) if (s.kind === 3) fill(s.p, HALF, N, (j, a, b) => { roof.fill(1, j * N + a, j * N + b + 1); });
  for (const l of ['land', 'land_use', 'land_cover']) for (const s of plot.map[l] ?? []) if (s.kind === 3 && (l !== 'land_cover' || s.props.subtype === 'wetland') && (SOFT.test(String(s.props.class ?? '')) || SOFT.test(String(s.props.subtype ?? '')))) fill(s.p, HALF, N, (j, a, b) => { soft.fill(1, j * N + a, j * N + b + 1); });
  for (const s of plot.map.land_use ?? []) if (s.kind === 3 && /^(plaza|pedestrian|marketplace|square|parking)$/.test(String(s.props.class ?? ''))) fill(s.p, HALF, N, (j, a, b) => { street.fill(1, j * N + a, j * N + b + 1); });
  for (const s of plot.map.segment ?? []) if (s.kind === 2 && WAYS.test(String(s.props.class ?? ''))) for (const p of s.p) for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], m = Math.max(1, Math.ceil(Math.hypot(dx, dz)));
    for (let k = 0; k <= m; k++) { const o = cell(p[i] + (dx * k) / m, p[i + 1] + (dz * k) / m); if (o >= 0 && !wet[o]) street[o] = 1; }
  }
  // how much of the dry land round a spot is under a roof
  const share = blur(Float32Array.from(roof), N, 30), dry = blur(Float32Array.from({ length: N * N }, (_, o) => 1 - wet[o]), N, 30), city = plot.living === 'city', thick = city ? 0.03 : 0.16;
  const toHouse = distance((o) => roof[o] === 1, N, 1, 30), toStreet = distance((o) => street[o] === 1, N, 1, 30), lake = (x: number, z: number): boolean => { const o = cell(x, z); return o >= 0 && wet[o] === 1; };

  // (the map has many a river in pieces that lie over one another: one wall is enough)
  const had = new Set<string>(), spot = (x: number, z: number, u: number, v: number): string => `${Math.round(x)},${Math.round(z)},${u > 0.3 ? 1 : u < -0.3 ? -1 : 0},${v > 0.3 ? 1 : v < -0.3 ? -1 : 0}`;
  for (const ring of S.banks) {
    // the bank in even steps that keep its corners
    const p: [number, number][] = [];
    for (let i = 0; i < ring.length; i += 2) {
      const j = (i + 2) % ring.length, dx = ring[j] - ring[i], dz = ring[j + 1] - ring[i + 1], L = Math.hypot(dx, dz), m = Math.max(1, Math.ceil(L / STEP));
      if (Math.min(Math.abs(ring[i]), Math.abs(ring[j])) > HALF + L || Math.min(Math.abs(ring[i + 1]), Math.abs(ring[j + 1])) > HALF + L || L < 0.05) continue;
      for (let k = 0; k < m; k++) { const x = ring[i] + (dx * k) / m, z = ring[i + 1] + (dz * k) / m, q = p[p.length - 1]; if (!q || Math.hypot(q[0] - x, q[1] - z) > 0.7) p.push([x, z]); }
    }
    const m = p.length;
    if (m < 6) continue;
    eased(p);
    const way: [number, number][] = [], good = new Uint8Array(m);
    let turned = 0;
    for (let i = 0; i < m; i++) {
      const a = p[(i + m - 1) % m], b = p[i], c = p[(i + 1) % m], e = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, f = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
      let nx = -(b[1] - a[1]) / e - (c[1] - b[1]) / f, nz = (b[0] - a[0]) / e + (c[0] - b[0]) / f;
      const l = nx * nx + nz * nz || 1, s = Math.min(1, 2 / l); // (a mitre, not drawn out at sharp corners)
      nx *= s; nz *= s;
      way.push([nx, nz]);
      if (Math.max(Math.abs(b[0]), Math.abs(b[1])) < HALF - 20) turned += (lake(b[0] + nx * 2, b[1] + nz * 2) ? 1 : 0) - (lake(b[0] - nx * 2, b[1] - nz * 2) ? 1 : 0);
    }
    if (turned > 0) for (const w of way) { w[0] = -w[0]; w[1] = -w[1]; }
    for (let i = 0; i < m; i++) {
      const [x, z] = p[i], [u, v] = way[i], q = cell(x + u * 2, z + v * 2);
      if (q < 0 || Math.max(Math.abs(x), Math.abs(z)) > HALF - 8 || ![0.7, 1.2, 1.8].some((d) => lake(x - u * d, z - v * d)) || lake(x + u * 1.8, z + v * 1.8) || (soft[q] && !S.piers?.[q])) continue;
      good[i] = S.piers?.[q] ? 1 : loose ? 0 : toHouse[q] < 3 || ((toHouse[q] < (city ? 24 : 9) || toStreet[q] < (city ? 22 : 6)) && share[q] > thick * Math.max(dry[q], 0.15)) ? 1 : 0;
    }
    // small gaps are walled too, and nobody builds a few metres of quay
    const built = (a: number, b: number): boolean => { for (let k = a + 1; k < b; k++) { const i = (from + k) % m, q = cell(p[i][0] + way[i][0] * 2, p[i][1] + way[i][1] * 2); if (q < 0 || soft[q] || (toHouse[q] > 28 && toStreet[q] > 26)) return false; } return true; };
    const runs: [number, number][] = [], first = good.indexOf(0), from = first < 0 ? 0 : first;
    for (let k = 0; k < m; k++) if (good[(from + k) % m]) { const r = runs[runs.length - 1]; if (r && k - r[1] <= 4 + (plot.living === 'city' && built(r[1], k) ? 14 : 0)) r[1] = k; else runs.push([k, k]); }
    for (const [a, b] of runs) {
      if (b - a < 5) continue;
      const w: Quay = { p: [], n: [], low: [], top: [] }, high: number[] = [];
      for (let k = a; k <= (first < 0 ? m : b); k++) {
        const i = (from + k) % m, [x, z] = p[i], [u, v] = way[i];
        let low = NaN;
        for (const d of [1.5, 0.8, 2.5, 4]) { const o = cell(x - u * d, z - v * d); if (o >= 0 && wet[o] && Number.isFinite(level[o])) { low = level[o]; break; } }
        if (!Number.isFinite(low)) low = w.low[w.low.length - 1] ?? NaN;
        if (!Number.isFinite(low)) continue;
        const g = [4, 7, 10, 13].map((d) => (lake(x + u * d, z + v * d) ? low : plot.ground(x + u * d, z + v * d))).sort((q, r) => q - r);
        w.p.push([x, z]); w.n.push([u, v]); w.low.push(low); high.push(Math.min(low + 6.5, Math.max(low + 1, (g[1] + g[2]) / 2)));
      }
      // its top runs level, or climbs as gently as the street behind it
      for (let i = 0; i < high.length; i++) { let s = 0, c = 0; for (let k = -8; k <= 8; k++) if (high[i + k] !== undefined) { const f = 9 - Math.abs(k); s += high[i + k] * f; c += f; } w.top.push(s / c); }
      if (w.p.filter(([x, z], i) => had.has(spot(x, z, ...w.n[i]))).length > 0.5 * w.p.length) continue;
      w.p.forEach(([x, z], i) => had.add(spot(x, z, ...w.n[i])));
      if (w.p.length > 4) S.walls.push(w);
    }
  }
  if (!S.walls.length) return;
  // (a wall laid round where the map drew strokes has a few squares of the other kind on either side: a tooth of the bank stood out before it)
  for (const w of S.walls) for (const [o, { d, low }] of beside(w)) if (d < 0 && !wet[o]) { wet[o] = 1; level[o] = low; } else if (d > 0 && wet[o]) wet[o] = 0;
  // ---- the ground behind them is brought up, and no bank is left in the water before them
  const near = new Float32Array(N * N).fill(99), firm = (S.firm = new Uint8Array(N * N)), up = new Float32Array(N * N);
  for (const w of S.walls) w.p.forEach(([x, z], i) => {
    for (let j = Math.max(0, Math.floor(z + HALF - 14)); j <= Math.min(N - 1, z + HALF + 14); j++) for (let c = Math.max(0, Math.floor(x + HALF - 14)); c <= Math.min(N - 1, x + HALF + 14); c++) {
      const d = Math.hypot(c + 0.5 - HALF - x, j + 0.5 - HALF - z), o = j * N + c;
      if (d < near[o]) { near[o] = d; up[o] = wet[o] ? w.low[i] : w.top[i]; }
    }
  });
  for (let o = 0; o < n * n; o++) if (near[o] < 14) {
    if (wet[o]) { if (near[o] < 7) h[o] = Math.min(h[o], up[o] - 1.9 + Math.max(0, near[o] - 5) * 0.4); continue; }
    // (a higher bank comes down to the wall as gently as a lower one goes up to it)
    h[o] += (up[o] - h[o]) * (near[o] < 4 ? 1 : (14 - near[o]) / 10);
    if (near[o] < 4) firm[o] = 1;
  }
}

/** The map draws a bend of a bank in a few straight strokes, a mason builds it round. Corners stay corners; nothing moves by more than half a metre. */
export function eased(p: [number, number][]): void {
  const m = p.length, was = p.map((q) => [...q]);
  // (how much it turns within two steps to either side: at a corner of a dock, or beside one, nothing is touched)
  const bend = p.map((_, i) => { const a = p[(i + m - 2) % m], b = p[i], c = p[(i + 2) % m], e = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, f = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1; return ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / (e * f); });
  for (let round = 0; round < 5; round++) {
    const now = p.map((q) => [...q]);
    for (let i = 0; i < m; i++) {
      if (Math.min(bend[i], bend[(i + 1) % m], bend[(i + m - 1) % m]) < 0.8) continue;
      const a = now[(i + m - 1) % m], b = now[i], c = now[(i + 1) % m];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 2 * STEP || Math.hypot(c[0] - b[0], c[1] - b[1]) > 2 * STEP) continue; // (where it was cut off at the edge of the square)
      const x = b[0] * 0.5 + (a[0] + c[0]) * 0.25 - was[i][0], z = b[1] * 0.5 + (a[1] + c[1]) * 0.25 - was[i][1], k = Math.min(1, 0.5 / (Math.hypot(x, z) || 1));
      p[i] = [was[i][0] + x * k, was[i][1] + z * k];
    }
  }
}

/** The squares a wall runs through: how far behind it the middle of each lies, or before it (less than nothing), and how high the water stands there. */
function beside(w: Quay): Map<number, { far: number; d: number; low: number }> {
  const out = new Map<number, { far: number; d: number; low: number }>();
  for (let i = 0; i + 1 < w.p.length; i++) {
    const [ax, az] = w.p[i], [bx, bz] = w.p[i + 1], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
    if (L < 0.05 || L > 3 * STEP) continue;
    for (let c = Math.floor(Math.min(ax, bx) - 1.5); c <= Math.max(ax, bx) + 1.5; c++) for (let j = Math.floor(Math.min(az, bz) - 1.5); j <= Math.max(az, bz) + 1.5; j++) {
      if (c < -HALF || j < -HALF || c >= HALF || j >= HALF) continue;
      const px = c + 0.5 - ax, pz = j + 0.5 - az, f = Math.min(1, Math.max(0, (px * dx + pz * dz) / (L * L))), far = Math.hypot(px - dx * f, pz - dz * f), o = (j + HALF) * N + c + HALF;
      if (far > 0.75 /* (nothing moved farther) */ || far >= (out.get(o)?.far ?? 9) || ((f === 0 && !i) || (f === 1 && i + 2 === w.p.length))) continue; // (past its ends it says nothing)
      const u = w.n[i][0] + (w.n[i + 1][0] - w.n[i][0]) * f, v = w.n[i][1] + (w.n[i + 1][1] - w.n[i][1]) * f;
      out.set(o, { far, d: far * ((px - dx * f) * u + (pz - dz * f) * v < 0 ? -1 : 1), low: w.low[i] });
    }
  }
  return out;
}

/** The same wall in shorter pieces where it bends, on a curve through all its points. */
function finer(w: Quay): Quay {
  const m = w.p.length, out: Quay = { ...w, p: [], n: [], low: [], top: [], ...(w.up ? { up: [] } : {}), ...(w.to ? { to: [] } : {}) };
  for (let i = 0; i < m; i++) {
    const a = w.p[Math.max(0, i - 1)], b = w.p[i], c = w.p[Math.min(m - 1, i + 1)], d = w.p[Math.min(m - 1, i + 2)], turn = (q: number[], o: number[], e: number[]): number => { const x = o[0] - q[0], z = o[1] - q[1], u = e[0] - o[0], v = e[1] - o[1], l = Math.hypot(x, z) * Math.hypot(u, v); return l < 1e-6 ? 1 : (x * u + z * v) / l; };
    const t0 = turn(a, b, c), t1 = turn(b, c, d), many = i + 1 < m && Math.min(t0, t1) < 0.9992 && Math.min(t0, t1) > 0.8 ? 3 : 1;
    for (let k = 0; k < many; k++) {
      const t = k / many, mix = (q: number[] | undefined): number => (q ? q[i] + ((q[i + 1] ?? q[i]) - q[i]) * t : 0), j = Math.min(m - 1, i + 1);
      const curve = (e: 0 | 1): number => 0.5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t * t * t);
      out.p.push(k ? [curve(0), curve(1)] : b); out.low.push(mix(w.low)); out.top.push(mix(w.top));
      out.n.push([w.n[i][0] + (w.n[j][0] - w.n[i][0]) * t, w.n[i][1] + (w.n[j][1] - w.n[i][1]) * t]);
      out.up?.push(mix(w.up)); out.to?.push(k && !(w.to![i] && w.to![j]) ? 0 : mix(w.to));
    }
  }
  return out;
}

/** Along which of it people are kept from falling in: nobody builds ten steps of parapet and leaves the next ten open. */
function railed(high: number[]): boolean[] {
  const out = high.map((_, i) => { const l = high.slice(Math.max(0, i - 8), i + 9).sort((a, b) => a - b); return l[l.length >> 1] > 2.3; });
  for (const what of [false, true]) for (let i = 0; i < out.length;) { let e = i; while (e < out.length && out[e] === out[i]) e++; if (out[i] === what && e - i < 14 && i > 0 && e < out.length) out.fill(!what, i, e); i = e; }
  return out;
}

/** What colour such a rail has, where they are common. */
const PIPES: Record<string, number[]> = { JP: [104, 82, 66], KR: [196, 198, 196], TW: [190, 194, 196] };

/** What a boat is tied to: a post of iron or oak behind the edge stone, so many metres apart. */
const POSTS: [RegExp, number][] = [[/^(NL|BE)$/, 10], [/^(FR|MC|DE|AT|CH|DK|SE|NO|FI|EE|LV|LT|PL|GB|IE|IT|MT|ES|PT|GR|CY|HR|SI|ME)$/, 20]];
/** How far from the middle its edge is laid stone by stone. */
const LAID = 300, PLAIN = 255;
/** How broad the edge stone is where there is no parapet: from 8 cm before the wall's face. */
const EDGE = 0.05;

/** One such post, eight-sided: `stout` as they are along a Dutch canal, else a horned one's plain cousin, thick below its head. */
function post(draw: Quad, [x, y, z]: number[], stout: boolean): void {
  const S = stout ? [[0.1, -0.1], [0.095, 0.38], [0.125, 0.41], [0.125, 0.5], [0.07, 0.55]] : [[0.17, -0.1], [0.16, 0.03], [0.1, 0.08], [0.09, 0.26], [0.15, 0.33], [0.14, 0.4], [0.06, 0.44]], n = 8, hue = [58, 60, 60];
  const c = Array.from({ length: n + 1 }, (_, i): [number, number] => [Math.cos((i / n) * 2 * Math.PI), Math.sin((i / n) * 2 * Math.PI)]);
  for (let k = 0; k + 1 < S.length; k++) for (let i = 0; i < n; i++) {
    const [r, a] = S[k], [q, b] = S[k + 1], [u, v] = c[i], [s, t] = c[i + 1], up = (r - q) / Math.hypot(b - a, r - q), side = Math.sqrt(Math.max(0, 1 - up * up));
    draw([[x + u * r, y + a, z + v * r], [x + u * q, y + b, z + v * q], [x + s * q, y + b, z + t * q], [x + s * r, y + a, z + t * r]], -99, METAL, hue, 0, [[u, v], [u, v], [s, t], [s, t]].map(([e, f]) => [e * side, up, f * side]));
  }
  const [r, h] = S[S.length - 1];
  for (let i = 0; i + 2 < n; i += 2) draw([0, i + 1, i + 2, i + 3].map((j) => [x + c[Math.min(j, n)][0] * r, y + h, z + c[Math.min(j, n)][1] * r]).reverse(), -99, METAL, hue, 0, [0, 1, 2, 3].map(() => [0, 1, 0]));
}

/** The walls themselves, once the streets have settled the ground. `bridged`: a bridge passes over there, `tarred`: a street lies there. */
export function quays(plot: Plot, draw: Quad, bridged: (x: number, z: number) => boolean, tarred: (x: number, z: number) => boolean = () => false): void {
  const S = plot.shore;
  if (!S?.walls.length) return;
  const { h } = plot.lands[0], { face, cap, stuff, course } = builtOf(plot.kit.cc ?? ''), turned = facing(draw);
  // what lies between the edge stone and the street: clinkers in Holland and Flanders, elsewhere flags of the wall's own stone, duller than its edge
  const cc = plot.kit.cc ?? '', behind: [number, number[], number] = stuff === BRICK ? [BRICK, tone('#6a655f'), 4] : stuff === STONE ? [STONE, cap.map((c) => Math.round(c * 0.9)), 22] : [CONCRETE, cap, 0], posts = plot.living === 'city' || plot.old ? POSTS.find(([r]) => r.test(cc))?.[1] ?? 0 : 0;
  // (a street along the bank has smoothed the ground out over the water again)
  for (const w of S.walls) w.p.forEach(([x, z], i) => { for (let j = Math.max(0, Math.floor(z + HALF - 5)); j <= Math.min(N - 1, z + HALF + 5); j++) for (let c = Math.max(0, Math.floor(x + HALF - 5)); c <= Math.min(N - 1, x + HALF + 5); c++) if (S.wet[j * N + c]) h[j * N + c] = Math.min(h[j * N + c], w.low[i] - 1.7); });
  for (const [index, w0] of S.walls.entries()) {
    const w = finer(w0);
    // (which way a bank runs round its water is not said, so each face is told which way it looks)
    let look = [0, 1, 0];
    const quad = (p: number[][], ...as: [number, number, number[], number?]): void => turned(look, p, ...as);
    const m = w.p.length, at = (i: number, t: number, y: number): number[] => [w.p[i][0] + w.n[i][0] * t, y, w.p[i][1] + w.n[i][1] * t];
    const raw = w.p.map((_, i) => { const y = [1.8, 2.6, 3.4].map((t) => { const q = at(i, t, 0); return plot.ground(q[0], q[2]); }).sort((a, b) => a - b); return Math.max(w.low[i] + 0.5, y[1]); });
    const top = raw.map((_, i) => { let s = 0, c = 0; for (let k = -5; k <= 5; k++) if (raw[i + k] !== undefined) { const f = 6 - Math.abs(k); s += raw[i + k] * f; c += f; } return s / c; });
    const lift = w.up?.map((_, i, all) => { let q = 0, c = 0; for (let k = -2; k <= 2; k++) if (all[i + k] !== undefined) { q += all[i + k]; c++; } return q / c; }) ?? top.map(() => 0);
    const over = w.p.map(([x, z]) => bridged(x, z)), rail = railed(top.map((y, i) => y - w.low[i]));
    for (const [o, { d, low }] of beside(w)) if (d < 0 && !S.wet[o] && !tarred((o % N) + 0.5 - HALF, Math.floor(o / N) + 0.5 - HALF)) { S.wet[o] = 1; S.level[o] = low; h[o] = Math.min(h[o], low - 1.7); }
    // the ground right behind it is as high as the wall, or a little lower: nowhere does it come up through the stones that lie there
    for (let i = 0; i < m; i++) for (let k = 0; k < 4 && (i + 1 < m || !k); k++) for (let t = 0.3; t < 3.4; t += 0.5) {
      const a = at(i, t, top[i]), b = i + 1 < m ? at(i + 1, t, top[i + 1]) : a, f = k / 4, x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, z = a[2] + (b[2] - a[2]) * f, o = Math.floor(z + HALF) * N + Math.floor(x + HALF);
      if (!S.wet[o] && h[o] !== undefined) h[o] = Math.max(y - 0.3, Math.min(h[o], y - 0.03 + Math.max(0, t - 2) * 0.12));
    }
    // (it leans back as it rises, as they do: the ground comes down to the bed from one metre to the next, slantwise across the squares it is told in, and stood before an upright face in a row of teeth)
    const sill = w.n.map(([x, z], i) => -0.35 - (Math.abs(x) + Math.abs(z)) * 1.02 / (Math.hypot(x, z) || 1) * Math.min(1, (top[i] - w.low[i] + 1.7) / 3) * (top[i] - w.low[i] + 2.6) / (top[i] - w.low[i] + 1.7));
    for (let i = 0; i + 1 < m; i++) {
      const j = i + 1, foot = (w.low[i] + w.low[j]) / 2, deep = foot - 2.6, fence = rail[i] && rail[j] && !over[i] && !over[j] ? 0.92 : 0, a = top[i] + lift[i] + fence, b = top[j] + lift[j] + fence;
      look = [-w.n[i][0], 0, -w.n[i][1]];
      quad([at(i, sill[i], deep), at(i, -0.35, a - 0.2), at(j, -0.35, b - 0.2), at(j, sill[j], deep)], foot, stuff, face, course);
      // a coping that stands out a hand's breadth; as broad as a step where there is no parapet
      const back = fence ? 0.12 : EDGE, near = Math.max(Math.abs(w.p[i][0]), Math.abs(w.p[i][1])) < LAID;
      // each stone a metre long, its upper edge worn round, and a joint as wide as a finger to the next; farther off one long piece
      const span = Math.hypot(w.p[j][0] - w.p[i][0], w.p[j][1] - w.p[i][1]), many = near ? Math.max(1, Math.round(span / 1.1)) : 1, gap = near ? 0.006 / (span / many || 1) : 0, mid = (f: number, t: number, y: number): number[] => { const p = at(i, t, a + y), q = at(j, t, b + y); return p.map((e, k) => e + (q[k] - e) * f); };
      for (let k = 0; k < many; k++) {
        const p = (k + gap) / many, q = (k + 1 - gap) / many, shade = near ? 0.93 + 0.13 * dice(index, i, `cap${k}`) : 1, hue = near ? cap.map((c) => Math.round(Math.min(255, c * shade))) : cap;
        look = [-w.n[i][0], 0, -w.n[i][1]];
        quad([mid(p, -0.43, -0.2), mid(p, -0.43, 0.005), mid(q, -0.43, 0.005), mid(q, -0.43, -0.2)], foot, STONE, hue, PLAIN);
        look = [-w.n[i][0], 1, -w.n[i][1]];
        quad([mid(p, -0.43, 0.005), mid(p, -0.405, 0.03), mid(q, -0.405, 0.03), mid(q, -0.43, 0.005)], foot, STONE, hue, PLAIN);
        look = [0, 1, 0];
        quad([mid(p, -0.405, 0.03), mid(p, back, 0.03), mid(q, back, 0.03), mid(q, -0.405, 0.03)], foot, STONE, hue, PLAIN);
      }
      if (near) { look = [0, 1, 0]; quad([mid(0, -0.42, 0.012), mid(0, back, 0.012), mid(1, back, 0.012), mid(1, -0.42, 0.012)], foot, STONE, cap.map((c) => Math.round(c * 0.55)), PLAIN); }
      look = [0, -1, 0];
      quad([at(i, -0.35, a - 0.2), at(i, -0.43, a - 0.2), at(j, -0.43, b - 0.2), at(j, -0.35, b - 0.2)], foot, STONE, cap, 0);
      look = [0, 1, 0];
      if (fence) { look = [w.n[i][0], 0, w.n[i][1]]; quad([at(i, back, a + 0.03), at(i, back, top[i] - 0.3), at(j, back, top[j] - 0.3), at(j, back, b + 0.03)], foot, stuff, face, course); look = [0, 1, 0]; }
      // where there is a pavement the stones run on to it, level. (Nothing else may lie so near the edge: there the ground slopes to the bed already.)
      if (lift[i] > 0.05 && lift[j] > 0.05) {
        const e = [i, j].map((k) => { const t = w.to?.[k] ? w.to[k] + 0.12 : 1.7, g = at(k, t, 0); return at(k, t, Math.max(plot.ground(g[0], g[2]), top[k] - 0.25) + lift[k] - 0.012); });
        quad([at(i, back, top[i] + lift[i] + 0.03), e[0], e[1], at(j, back, top[j] + lift[j] + 0.03)], foot, ...behind);
        continue;
      }
      // else they end in a line of their own, a finger above whatever lies behind them: two sheets that run through each other meet in waves
      const in_ = [i, j].map((k) => { const g = at(k, 1.5, 0), y = plot.ground(g[0], g[2]); return at(k, 1.5, Math.min(Math.max(top[k] + lift[k] + 0.03, y + 0.075), y + 0.16)); });
      quad([at(i, back, top[i] + lift[i] + 0.03), in_[0], in_[1], at(j, back, top[j] + lift[j] + 0.03)], foot, ...behind);
      look = [w.n[i][0], 0, w.n[i][1]];
      quad([in_[0], [in_[0][0], in_[0][1] - 0.3, in_[0][2]], [in_[1][0], in_[1][1] - 0.3, in_[1][2]], in_[1]], foot, ...behind);
    }
    for (let i = 1, since = posts * 0.6; posts && i + 1 < m; i++) {
      since += Math.hypot(w.p[i][0] - w.p[i - 1][0], w.p[i][1] - w.p[i - 1][1]);
      if (since < posts || rail[i] || over[i] || over[i - 1] || over[i + 1] || Math.max(Math.abs(w.p[i][0]), Math.abs(w.p[i][1])) > LAID || top[i] - w.low[i] < 0.5) continue;
      since = 0;
      post(draw, at(i, EDGE + 0.24, top[i] + lift[i] + 0.02), posts === 10);
    }
    // in the towns of East Asia a pipe rail keeps cyclists out of a ditch that nobody would wall off elsewhere
    if (PIPES[plot.kit.cc ?? ''] && plot.living !== 'country') {
      const hue = PIPES[plot.kit.cc ?? ''], t = 0.12, w2 = 0.024, needs = (i: number): boolean => !rail[i] && !over[i] && top[i] - w.low[i] > 0.6, stand = (i: number): number => top[i] + lift[i] + 0.03;
      for (let i = 0, since = 9; i + 1 < m; i++) {
        const j = i + 1, dx = w.p[j][0] - w.p[i][0], dz = w.p[j][1] - w.p[i][1], long = Math.hypot(dx, dz) || 1;
        if (!needs(i) || !needs(j)) { since = 9; continue; }
        for (const side of [-1, 1]) for (const y of [0.42, 0.8]) {
          look = [w.n[i][0] * side, 0, w.n[i][1] * side];
          quad([at(i, t + side * w2, stand(i) + y - w2), at(i, t + side * w2, stand(i) + y + w2), at(j, t + side * w2, stand(j) + y + w2), at(j, t + side * w2, stand(j) + y - w2)], -99, METAL, hue, 0);
        }
        look = [0, 1, 0];
        quad([at(i, t - w2, stand(i) + 0.8 + w2), at(i, t + w2, stand(i) + 0.8 + w2), at(j, t + w2, stand(j) + 0.8 + w2), at(j, t - w2, stand(j) + 0.8 + w2)], -99, METAL, hue, 0);
        since += long;
        if (since < 1.9) continue;
        since = 0;
        const [cx, y, cz] = at(i, t, stand(i)), u = [dx / long, dz / long];
        for (const [ex, ez] of [[u[0], u[1]], [-u[0], -u[1]], [-u[1], u[0]], [u[1], -u[0]]]) {
          const b = 0.03, p = (q: number, h: number): number[] => [cx + ex * b - ez * b * q, y + h, cz + ez * b + ex * b * q];
          look = [ex, 0, ez];
          quad([p(-1, 0), p(-1, 0.84), p(1, 0.84), p(1, 0)], -99, METAL, hue, 0);
        }
      }
    }
    for (const [i, k] of [[0, 1], [m - 1, m - 2]]) { const y = top[i] + lift[i] + (rail[i] && !over[i] ? 0.92 : 0); look = [w.p[i][0] - w.p[k][0], 0, w.p[i][1] - w.p[k][1]]; quad([at(i, sill[i], w.low[i] - 2.6), at(i, 0.55, w.low[i] - 2.6), at(i, 0.55, y), at(i, -0.35, y)], w.low[i], stuff, face, course); }
  }
}
