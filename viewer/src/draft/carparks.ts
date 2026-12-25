// CAR PARKS, and the cars that stand before shops: photocopy/carparks.py for the draft. The map draws a car park as an outline and its aisles as thin
// lines. Here the outline is tarred, and along each aisle, or in as many rows as there is room for, lie painted bays. Which of them are taken is made up.
import type { WorldDoc } from '../load';
import { gaps } from './gaps';
import { YARDS, green } from './ground';
import { POINT, type Kerbs } from './roads-kerbs';
import { fill } from './roads-field';
import { GROUND } from './roads-tar';
import { Files as Filed, Line, type Road } from './roads-net';
import { dice, told, type Plot, type Shape } from './plot';

const DEEP = 5.4, DRIVE = 7.2, MOST = 130_000; // metres: a bay, and the way between two rows of them; square metres of car parks with bays, the nearest first
const AMPLE: Record<string, number> = { US: 2.75, CA: 2.75, AU: 2.6, JP: 2.5, GB: 2.4, IE: 2.4, IT: 2.5, FR: 2.5, ES: 2.5, DE: 2.5, NL: 2.5 };
/** where shops that stand back from the street have bays before them, tarred and painted */
const STRIPS = /^(US|CA|AU|NZ|ZA)$/;
/** and where their customers simply drive up to the door over the paving */
const DRIVEN_UP = /^(A[EFGLMORZ]|B[ABDFGHIJORWZ]|C[DGILMORUVY]|D[JOZ]|E[CGRT]|G[AEHMNQRTWY]|H[NT]|I[DLNQR]|J[MO]|K[EGHMWZ]|L[ABKRSY]|M[AEDGKLMNRWXYZ]|N[AEGIP]|OM|P[AEGHKRY]|QA|R[SUW]|S[ADLNOVYZ]|T[DGHJLMNRTZ]|U[AGYZ]|V[EN]|XK|YE|Z[MW])$/;
type Bay = [x: number, z: number, /** the way from its mouth inwards */ u: number, v: number];

/** The box that fits round a ring most closely, by its longer side. */
function boxed(p: ArrayLike<number>): { x: number; z: number; ex: number; ez: number; L: number; W: number } | null {
  let best: ReturnType<typeof boxed> = null, least = Infinity;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const L = Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1]);
    if (L < 2) continue;
    const u = (p[i] - p[j]) / L, v = (p[i + 1] - p[j + 1]) / L;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (let k = 0; k < p.length; k += 2) { const a = p[k] * u + p[k + 1] * v, b = p[k + 1] * u - p[k] * v; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const A = a1 - a0, B = b1 - b0;
    if (A * B >= least) continue;
    least = A * B;
    // (its corner, and the longer side's way; the shorter one lies a quarter turn to the left of that)
    best = A >= B ? { x: a0 * u - b0 * v, z: a0 * v + b0 * u, ex: u, ez: v, L: A, W: B } : { x: a1 * u - b0 * v, z: a1 * v + b0 * u, ex: -v, ez: u, L: B, W: A };
  }
  return best;
}

/** Whether it asks what the satellite saw (`plot.seen`): only where a downtown has gaps that the map says nothing of. */
export const asksSky = (plot: Plot): boolean => STRIPS.test(plot.kit.cc) && plot.living === 'city';
/** `sheet`: how far each cell is from the tar; `solid`: houses; `own`: squares. What it lays is written into `of`; the lines come back as rows of paint. */
export function carparks(plot: Plot, all: Road[], K: Kerbs, sheet: Float32Array, solid: Uint8Array, own: Uint16Array, of: Uint8Array, half: number, n: number): { bays: NonNullable<WorldDoc['bays']>; paint: number[]; /** ground a car stands on or drives over */ taken: (x: number, z: number) => boolean } {
  const cells = n / (2 * half), cc = plot.kit.cc, free = new Uint16Array(n * n), used = new Uint8Array(n * n), tarred = new Uint8Array(n * n), bays: NonNullable<WorldDoc['bays']> = [], paint: number[] = [], wide = AMPLE[cc] ?? 2.7;
  const cell = (x: number, z: number): number => { const i = Math.floor((x + half) * cells), j = Math.floor((z + half) * cells); return i < 2 || j < 2 || i > n - 3 || j > n - 3 ? -1 : j * n + i; };
  const walk = new Uint8Array(n * n);
  for (const [first, many] of K.runs) for (let i = first; i + 1 < first + many; i++) {
    const o = i * POINT, q = o + POINT, p = K.p, w = p[o + 4] + 0.3, v = p[q + 4] + 0.3;
    if (Math.hypot(p[q] - p[o], p[q + 1] - p[o + 1]) < 30) fill([[p[o], p[o + 1], p[o] + p[o + 2] * w, p[o + 1] + p[o + 3] * w, p[q] + p[q + 2] * v, p[q + 1] + p[q + 3] * v, p[q], p[q + 1]]], half, n, (j, a, b) => { walk.fill(1, j * n + a, j * n + b + 1); });
  }
  for (const [first, many] of K.runs) for (let i = first; i + 1 < first + many; i++) { // (2: under its slabs)
    const o = i * POINT, q = o + POINT, p = K.p;
    if (Math.hypot(p[q] - p[o], p[q + 1] - p[o + 1]) < 30) fill([[p[o], p[o + 1], p[o] + p[o + 2] * p[o + 4], p[o + 1] + p[o + 3] * p[o + 4], p[q] + p[q + 2] * p[q + 4], p[q + 1] + p[q + 3] * p[q + 4], p[q], p[q + 1]]], half, n, (j, a, b) => { walk.fill(2, j * n + a, j * n + b + 1); });
  }
  const open = (o: number): boolean => o >= 0 && !solid[o] && !walk[o] && !(own[o] && own[o] < 65535);
  /** Lays one bay where all of it is free; `k`: the car park it must lie in, or 0 for anywhere. */
  const lay = ([x, z, u, v]: Bay, k: number, w = wide): boolean => {
    if (plot.kit.doc.traffic?.carless) return false;
    const got: number[] = [], h: number[] = [];
    for (let b = 0; b <= 10; b++) for (let a = -2; a <= 2; a++) {
      const s = (a / 2) * (w / 2 - 0.25), d = 0.2 + (b / 10) * (DEEP - 0.4), o = cell(x + u * d - v * s, z + v * d + u * s);
      if (!open(o) || (Math.abs(a) < 2 && used[o]) || sheet[o] < 0.05 || (k && free[o] !== k)) return false;
      if (Math.abs(a) < 2) got.push(o);
    }
    // (a car stands on four wheels: no bay lies across a bank)
    for (const [d, s] of [[1, -0.9], [1, 0.9], [4.4, -0.9], [4.4, 0.9]]) h.push(plot.ground(x + u * d - v * s, z + v * d + u * s));
    if (Math.max(Math.abs(h[0] - h[1]) / 1.8, Math.abs(h[2] - h[3]) / 1.8, Math.abs(h[0] - h[2]) / 3.4) > 0.13) return false;
    for (const o of got) used[o] = 1;
    return true;
  };
  const stand = ([x, z, u, v]: Bay, there: 1 | -1, off = DEEP / 2): void => {
    // (most drive in nose first)
    const nose = dice(Math.round(x * 4), Math.round(z * 4), 'nose') < 0.82 ? 1 : -1;
    bays.push([+(x + u * off).toFixed(2), +(z + v * off).toFixed(2), +Math.atan2(u * nose, v * nose).toFixed(3), there]);
  };
  const lined = new Set<number>(), line = ([x, z, u, v]: Bay, colour: number, wear: number): void => {
    for (const s of [-wide / 2, wide / 2]) {
      const ax = x - v * s, az = z + u * s, key = Math.round((ax + u * 2.7 + half) * 4) * 8192 + Math.round((az + v * 2.7 + half) * 4);
      if (lined.has(key)) continue;
      lined.add(key);
      const mx = ax + (u * DEEP) / 2, mz = az + (v * DEEP) / 2;
      paint.push(ax, az, mx, mz, 0.1, 0.1, colour, wear, wear * 0.8, GROUND, GROUND, 0, mx, mz, ax + u * DEEP, az + v * DEEP, 0.1, 0.1, colour, wear * 0.8, wear * 0.6, GROUND, GROUND, 0);
    }
  };

  // ---- those the map has
  const parks: { s: Shape; area: number; far: number }[] = [], lawns: Shape[] = [];
  // (and those it has not: gaps in a downtown of the countries that tear down for them)
  const missing: Shape[] = [];
  if (asksSky(plot)) {
    const known = new Uint8Array(n * n);
    for (const l of ['land_use', 'land', 'infrastructure', 'water']) for (const s of plot.map[l] ?? []) if (s.kind === 3 && !/^(residential|commercial|retail|industrial|developed|land|neighbou?rhood|landuse)$/.test(String(s.props.class ?? s.props.subtype ?? ''))) fill(s.p, half, n, (j, a, b) => { known.fill(1, j * n + a, j * n + b + 1); });
    missing.push(...gaps(plot, half, (x, z) => { const o = cell(x, z); return open(o) && !known[o] && of[o] === 255 && sheet[o] > 0.8; }, (x, z) => (plot.seen ? green(plot.seen, x, z) : 0)));
    for (const s of missing) if (s.props.class === 'grass') fill(s.p, half, n, (j, a, b) => { for (let o = j * n + a; o <= j * n + b; o++) if (open(o) && !known[o] && of[o] === 255) of[o] = 1; });
  }
  for (const l of ['land_use', 'infrastructure', 'land', 'missing']) for (const s of l === 'missing' ? missing.filter((q) => q.props.class === 'parking') : plot.map[l] ?? []) {
    if (s.kind !== 3 || !s.p[0]) continue;
    const c = String(s.props.class ?? '');
    if (l !== 'infrastructure' && /^(grass|garden|flowerbed|scrub|wood)$/.test(c)) { lawns.push(s); continue; }
    if (c !== 'parking') continue;
    const t = told<Record<string, string>>(s.props, 'source_tags') ?? {}, made = t.surface ?? String(s.props.surface ?? 'asphalt');
    if (/underground|multi-storey|rooftop|street_side|lane/.test(t.parking ?? '') || !/asphalt|concrete$|paved|chipseal|^$/.test(made) || /un(paved|hewn)/.test(made)) continue;
    let a = 0, x = 0, z = 0;
    const p = s.p[0];
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { a += p[j] * p[i + 1] - p[i] * p[j + 1]; x += (2 * p[i]) / p.length; z += (2 * p[i + 1]) / p.length; }
    if (Math.abs(a) > 120 && Math.max(Math.abs(x), Math.abs(z)) < half + 60) parks.push({ s, area: Math.abs(a) / 2, far: Math.hypot(x, z) });
  }
  parks.sort((a, b) => a.far - b.far);
  parks.forEach(({ s, area }, k) => {
    fill(s.p, half, n, (j, a, b) => { for (let o = j * n + a; o <= j * n + b; o++) if (!free[o] && open(o)) free[o] = k + 1; });
    for (const g of lawns) if (Math.max(...g.p[0]) - Math.min(...g.p[0]) < 4 * half) { const b = g.p[0]; let q = 0; for (let i = 0, j = b.length - 2; i < b.length; j = i, i += 2) q += b[j] * b[i + 1] - b[i] * b[j + 1]; if (Math.abs(q) / 2 < 0.8 * area) fill(g.p, half, n, (j, u, v) => { for (let o = j * n + u; o <= j * n + v; o++) if (free[o] === k + 1) free[o] = 0; }); }
  });
  for (let o = 0; o < n * n; o++) if (free[o]) of[o] = 3;
  // (and up to the walk's own edge: a hand's breadth left between them would be paved, and end in teeth)
  const paved = (o: number): boolean => of[o] === 255 || of[o] === 4 || of[o] === 12;
  for (let j = 4; j < n - 4; j++) for (let o = j * n + 4; o < j * n + n - 4; o++) if (walk[o] !== 2 && !free[o] && !solid[o] && !own[o] && paved(o)) for (let d = 1; d < 5; d++) if (free[o - d] || free[o + d] || free[o - d * n] || free[o + d * n]) { of[o] = 3; break; }
  const ways = new Filed<Road>(32);
  for (const r of all) if (r.cls === 'service' && !r.up && !r.deep) for (let i = 0; i + 3 < r.p.length; i += 2) ways.put(r, Math.min(r.p[i], r.p[i + 2]), Math.min(r.p[i + 1], r.p[i + 3]), Math.max(r.p[i], r.p[i + 2]), Math.max(r.p[i + 1], r.p[i + 3]));
  let laid = 0;
  parks.forEach(({ s, area }, k) => {
    if ((laid += area) > MOST) return;
    const p = s.p[0], near = new Set<Road>();
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
    for (let x = x0; x <= x1 + 8; x += 8) for (let z = z0; z <= z1 + 8; z += 8) for (const r of ways.at(x, z)) near.add(r);
    const within = [...near].filter((r) => { const l = new Line(r.p); let m = 0; for (let i = 0; i < 9; i++) { const o = cell(...l.at((l.length * (i + 0.5)) / 9)); if (o >= 0 && free[o] === k + 1) m++; } return m >= 5; });
    const aisles = within.filter((r) => r.sub === 'parking_aisle'), rows = aisles.length ? aisles : within.filter((r) => r.sub !== 'driveway'), made: Bay[] = [];
    for (const r of rows) for (let i = 0; i + 3 < r.p.length; i += 2) {
      const L = Math.hypot(r.p[i + 2] - r.p[i], r.p[i + 3] - r.p[i + 1]), m = Math.floor((L - 0.2) / wide);
      if (m < 2) continue;
      const u = (r.p[i + 2] - r.p[i]) / L, v = (r.p[i + 3] - r.p[i + 1]) / L;
      for (const e of [1, -1]) for (let q = 0; q < m; q++) { const d = (L - m * wide) / 2 + (q + 0.5) * wide; made.push([r.p[i] + u * d - v * e * (DRIVE / 2), r.p[i + 1] + v * d + u * e * (DRIVE / 2), -v * e, u * e]); }
    }
    if (!rows.length) {
      const b = boxed(p), m = b ? Math.floor(b.L / wide) : 0;
      if (b && b.W > DEEP + 3.4 && m > 2) {
        const mouths: [number, 1 | -1][] = [[0.2 + DEEP, -1]];
        for (let v = 0.2; v + 2 * DEEP + DRIVE <= b.W + 0.1; ) { v += DEEP + DRIVE; mouths.push([v, 1]); if (v + 2 * DEEP + 3.4 <= b.W + 0.1) mouths.push([v + 2 * DEEP, -1]); v += DEEP; }
        for (const [at, e] of mouths) for (let q = 0; q < m; q++) { const d = (b.L - m * wide) / 2 + (q + 0.5) * wide; made.push([b.x + b.ex * d - b.ez * at, b.z + b.ez * d + b.ex * at, -b.ez * e, b.ex * e]); }
      }
    }
    const got = made.filter((b) => lay(b, k + 1)), seed = dice(Math.round(p[0] + plot.frame.corner[0]), 'lot');
    if (got.length < 3) return;
    for (const b of got) { stand(b, -1); line(b, seed < 0.25 && /^(US|CA)$/.test(cc) ? 1 : 0, 0.25 + 0.4 * seed); }
  });

  // ---- before shops that stand far back
  const strips = STRIPS.test(cc);
  const bazaar = plot.old && YARDS.test(cc);
  if (bazaar || (!plot.old && (strips || DRIVEN_UP.test(cc)))) {
    const trade = new Filed<ArrayLike<number>>(16), OUT = strips ? 2.7 : 1.9, NEED = strips ? 5.8 : 0.6;
    for (const q of plot.map.place ?? []) if (q.kind === 1 && q.p[0]) trade.put(q.p[0], q.p[0][0], q.p[0][1]);
    for (const s of plot.map.building ?? []) if (s.kind === 3 && s.p[0] && s.props.is_underground !== true) for (let r = s.p[0], i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const L = Math.hypot(r[i] - r[j], r[i + 1] - r[j + 1]), mx = (r[i] + r[j]) / 2, mz = (r[i + 1] + r[j + 1]) / 2;
      if (L < 7 || Math.max(Math.abs(mx), Math.abs(mz)) > 260) continue;
      const u = (r[i] - r[j]) / L, v = (r[i + 1] - r[j + 1]) / L;
      // (an outline turns +x to +z, so what lies outside is on the right of its way)
      let nx = v, nz = -u;
      { const o = cell(mx + nx, mz + nz), q = cell(mx - nx, mz - nz); if (o >= 0 && q >= 0 && solid[o] && !solid[q]) { nx = -nx; nz = -nz; } }
      if (!trade.near(mx, mz, L / 2 + 10).some((q) => { const a = (q[0] - mx) * u + (q[1] - mz) * v, b = (q[0] - mx) * nx + (q[1] - mz) * nz; return Math.abs(a) < L / 2 + 2 && b > -14 && b < 10; })) continue;
      // how far it is to the pavement or the tar, every bay for itself
      const reach = (d: number): number => { for (let w = 0.8; w < 42; w += 0.5) { const o = cell(r[j] + u * d + nx * w, r[j + 1] + v * d + nz * w); if (o < 0 || solid[o] || (own[o] && own[o] < 65535)) return 0; if (walk[o] || sheet[o] < 0.05) return w; } return 0; };
      const w = strips ? wide : 2.9, m = Math.floor((L - 0.6) / w), luck = dice(s.id, i, 'court');
      if (!strips && luck > (bazaar ? 0.55 : 0.8)) continue; // (the rest of a bazaar's yards are full of motorcycles: scooters.ts)
      for (let q = 0; q < m; q++) {
        const d = (L - m * w) / 2 + (q + 0.5) * w, room = reach(d);
        if (room < OUT + DEEP + NEED || (bazaar && room > 16)) continue;
        const x = r[j] + u * d, z = r[j + 1] + v * d, b: Bay = [x + nx * (OUT + DEEP), z + nz * (OUT + DEEP), -nx, -nz];
        if (!strips && dice(s.id, i, Math.floor(q / 3), 'court') + 0.25 * dice(s.id, i, q, 'one') > 0.72) continue;
        if (!lay(b, 0, w)) continue;
        stand(b, strips ? -1 : 1, DEEP / 2 + (strips ? 0 : 0.35 * (dice(s.id, q, i, 'in') - 0.5)));
        if (strips) {
          line(b, 0, 0.45);
          // (tar under it and behind it, as far as one needs to back out; what is left before the pavement is planted)
          for (let a = -w / 2 - 0.2; a <= w / 2 + 0.2; a += 0.35) for (let e = OUT - 0.1; e < Math.min(room - 1.2, OUT + DEEP + 7); e += 0.35) { const o = cell(x + nx * e + u * a, z + nz * e + v * a); if (open(o)) { of[o] = 3; tarred[o] = 1; } }
        }
      }
    }
  }
  return { bays, paint, taken: (x, z) => { const o = cell(x, z); return o < 0 || used[o] > 0 || tarred[o] > 0 || free[o] > 0; } };
}

/** Whether a car in a bay stands clear of walls, fences and hedges: the map's fence round a car park is often a step off its outline. `lines`: where they run. */
export function clear(lines: number[][][]): (bay: NonNullable<WorldDoc['bays']>[number]) => boolean {
  const near = new Filed<[number, number, number, number]>(8);
  for (const p of lines) for (let i = 0; i + 1 < p.length; i++) { const [a, b] = p[i], [c, d] = p[i + 1]; near.put([a, b, c, d], Math.min(a, c) - 3, Math.min(b, d) - 3, Math.max(a, c) + 3, Math.max(b, d) + 3); }
  const cuts = (a: number, b: number, half: number): [number, number] => { const d = b - a; if (Math.abs(d) < 1e-6) return Math.abs(a) < half ? [0, 1] : [2, -1]; const s = (-half - a) / d, t = (half - a) / d; return s < t ? [s, t] : [t, s]; };
  return ([x, z, yaw]) => {
    const u = Math.sin(yaw), v = Math.cos(yaw);
    return !near.at(x, z).some(([a, b, c, d]) => {
      // (the line in the car's own frame, along it and across it)
      const [s0, s1] = cuts((a - x) * u + (b - z) * v, (c - x) * u + (d - z) * v, 2.6), [t0, t1] = cuts((a - x) * v - (b - z) * u, (c - x) * v - (d - z) * u, 1.15);
      return Math.max(0, s0, t0) < Math.min(1, s1, t1);
    });
  };
}
