// THE TAR: photocopy/carriage.py for the draft. Every street's strips are cut into quads; where a greater street runs, the lesser one
// stops at its edge, and what is left over at rounded corners goes to whichever is nearest.
import type { RoadLook } from '../road-doc';
import { Field, clipped } from './roads-field';
import { Files, Line, rank, type Knot, type Way } from './roads-net';

export const GROUND = -9999;
/** as in ../carriage.ts, which would bring the whole page with it into a worker */
const USE = { cars: 0, turn: 1, bus: 2, cycle: 3, park: 4, angled: 5, square: 6, half: 7, edge: 8, tram: 9, junction: 10, verge: 11 } as const;
const EVERY = 2.4, C = 11;
export interface Tar { at: number[]; index: number[]; streets: number[][] }

function stations(q: Way): number[] {
  const L = q.line.length, n = Math.max(1, Math.round(L / EVERY)), own = [...q.line.s.subarray(1, q.line.n - 1)], s: number[] = [];
  for (let i = 0; i <= n; i++) { const v = (L * i) / n; if (i === 0 || i === n || !own.some((c) => Math.abs(c - v) <= 0.5)) s.push(v); }
  const all = [...s, ...own].sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > 0.03);
  if (q.out[0] > 0.02 && !q.deck) all.unshift(-q.out[0]);
  if (q.out[1] > 0.02 && !q.deck) all.push(L + q.out[1]);
  return all;
}

/** A spot on it, or past its end where it is drawn out to meet the next. */
function spot(q: Way, s: number, t: number): [number, number] {
  const L = q.line.length, e = s < 0 ? 0 : s > L ? L : s, p = q.line.at(e, t);
  if (e !== s) { const w = q.line.way(e, 0.01); p[0] += w[0] * (s - e); p[1] += w[1] * (s - e); }
  return p;
}
/** How far it is from there to where one stops, for whoever drives that way; 99 for nowhere near. */
function ahead(q: Way, s: number, way: number): number {
  let out = 99;
  for (const [at, d] of q.stops) if (way === 0 || d === way) { const e = (at - s) * d; if (e > -2 && e < out) out = Math.max(e, 0); }
  return out;
}

/** What of a square lies where `f` is more than nothing. Where the edge runs through it, it is cut in four and those in four again, or the notch between three streets is missed. */
function quarter(c: number[][], f: number[], deep: number, of: (x: number, z: number) => number, lay: (poly: number[][]) => void): void {
  if (f.every((v) => v >= 0)) { lay(c); return; }
  if (deep < 2 && Math.max(...f) > -Math.hypot(c[2][0] - c[0][0], c[2][1] - c[0][1])) {
    const mid = (p: number[], q: number[]): number[] => p.map((v, i) => (v + q[i]) / 2), m = [mid(c[0], c[1]), mid(c[1], c[2]), mid(c[2], c[3]), mid(c[3], c[0]), mid(c[0], c[2])], g = m.map((p) => of(p[0], p[1]));
    quarter([c[0], m[0], m[4], m[3]], [f[0], g[0], g[4], g[3]], deep + 1, of, lay); quarter([m[0], c[1], m[1], m[4]], [g[0], f[1], g[1], g[4]], deep + 1, of, lay);
    quarter([m[4], m[1], c[2], m[2]], [g[4], g[1], f[2], g[2]], deep + 1, of, lay); quarter([m[3], m[4], m[2], c[3]], [g[3], g[4], g[2], f[3]], deep + 1, of, lay);
    return;
  }
  const poly = clipped(c, f);
  if (poly.length > 2) lay(poly);
}

/** `ways`: the streets that get tar, the greater ones first, as `tar` counts them; `field`: every carriageway. */
export function layTar(ways: Way[], tar: Field, field: Field, look: RoadLook, half: number, half2: number, sheet: Float32Array, n: number): Tar {
  const at: number[] = [], index: number[] = [], lim = half - 6;
  let code = 0;
  const cols = (q: Way, k: number, x: number, z: number, s: number, t: number, j: number): number => {
    const [a, b, use, way] = q.x[j], y = q.deck ? q.deck(s) + 0.012 : GROUND, edge = q.deck ? Math.min(t - q.x[0][0], q.x[q.x.length - 1][1] - t) : -field.read(x, z) + (q.town && !q.kerbed ? 2 : 0); // (without a kerb to hide it the tar's edge lies on the ground, not under it: no silt, and the road's crown all the way)
    at.push(x, z, y, s, t, t - (a + b) / 2, (b - a) / 2, Math.min(9, Math.max(0, edge)), code >= 0 ? code : USE[use as keyof typeof USE] ?? 0, k, ahead(q, s, way));
    return at.length / C - 1;
  };
  const tri = (a: number, b: number, c: number): void => {
    const t = (at[b * C] - at[a * C]) * (at[c * C + 1] - at[a * C + 1]) - (at[b * C + 1] - at[a * C + 1]) * (at[c * C] - at[a * C]);
    if (Math.abs(t) > 1e-5) { if (t < 0) index.push(a, b, c); else index.push(a, c, b); }
  };
  ways.forEach((q, k) => {
    code = -1;
    const S = stations(q), across: [number, number, number][] = [];
    q.x.forEach(([a, z], j) => { const m = z - a > 1.9 ? 2 : 1; for (let i = 0; i < m; i++) across.push([a + ((z - a) * i) / m - (j === 0 && i === 0 && !q.deck ? 0.02 : 0), a + ((z - a) * (i + 1)) / m + (j === q.x.length - 1 && i === m - 1 && !q.deck ? 0.02 : 0), j]); });
    const known = new Map<number, number>();
    const free = (x: number, z: number): number => (k && !q.deck ? tar.read(x, z, k, false) + 0.015 : 99);
    const corner = (i: number, l: number, end: 0 | 1, p: [number, number]): number => { const key = (i * 64 + l) * 2 + end; let v = known.get(key); if (v === undefined) known.set(key, (v = cols(q, k, p[0], p[1], S[i], across[l][end], across[l][2]))); return v; };
    for (let i = 0; i + 1 < S.length; i++) {
      for (let l = 0; l < across.length; l++) {
        const [t0, t1, j] = across[l], P = [spot(q, S[i], t0), spot(q, S[i], t1), spot(q, S[i + 1], t1), spot(q, S[i + 1], t0)];
        const mx = (P[0][0] + P[2][0]) / 2, mz = (P[0][1] + P[2][1]) / 2;
        if (P.some((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])) > lim)) continue;
        const r = Math.max(Math.hypot(P[0][0] - mx, P[0][1] - mz), Math.hypot(P[1][0] - mx, P[1][1] - mz)), f = free(mx, mz);
        if (f < -r) continue;
        if (f > r) {
          const v = [corner(i, l, 0, P[0]), corner(i, l, 1, P[1]), corner(i + 1, l, 1, P[2]), corner(i + 1, l, 0, P[3])];
          // on the inside of a sharp bend they turn over
          const t = (P[2][0] - P[0][0]) * (P[3][1] - P[1][1]) - (P[2][1] - P[0][1]) * (P[3][0] - P[1][0]);
          if (t < 0) { tri(v[0], v[1], v[2]); tri(v[0], v[2], v[3]); }
          continue;
        }
        const N = Math.max(1, Math.round((S[i + 1] - S[i]) / 1.2)), M = Math.max(1, Math.round((t1 - t0) / 1.2)), g: number[][] = [], fs: number[] = [];
        for (let a = 0; a <= N; a++) for (let b = 0; b <= M; b++) { const s = S[i] + ((S[i + 1] - S[i]) * a) / N, t = t0 + ((t1 - t0) * b) / M, p = spot(q, s, t); g.push([p[0], p[1], s, t]); fs.push(free(p[0], p[1])); }
        const had: number[] = [], own = (v: number): number => (had[v] ??= cols(q, k, g[v][0], g[v][1], g[v][2], g[v][3], j));
        for (let a = 0; a < N; a++) for (let b = 0; b < M; b++) {
          const c = [a * (M + 1) + b, a * (M + 1) + b + 1, (a + 1) * (M + 1) + b + 1, (a + 1) * (M + 1) + b];
          if (c.every((v) => fs[v] >= 0)) { tri(own(c[0]), own(c[1]), own(c[2])); tri(own(c[0]), own(c[2]), own(c[3])); continue; }
          quarter(c.map((v) => g[v]), c.map((v) => fs[v]), Math.hypot(mx, mz) < 100 ? 0 : 2, free, (poly) => {
            const v = poly.map((p) => cols(q, k, p[0], p[1], p[2], p[3], j));
            for (let e = 1; e + 1 < v.length; e++) tri(v[0], v[e], v[e + 1]);
          });
        }
      }
    }
    if (!q.town && !q.deck && q.cls !== 'service' && look.shoulder_open !== 'none') verge(q, k, S, look.shoulder_open === 'grass' ? 0.4 : look.shoulder_width);
  });
  // beside a road without kerbs lies a strip of whatever its edge crumbles into
  function verge(q: Way, k: number, S: number[], wide_: number): void {
    const wide = Math.max(wide_, 0.3);
    for (const side of [-1, 1]) {
      const a = side * (q.half - 0.36), b = side * (q.half + wide), ok: boolean[] = [], first = at.length / C;
      for (const s of S) {
        const p = q.line.at(s, a), o = q.line.at(s, b), m = q.line.at(s, side * (q.half + 0.2));
        ok.push(Math.max(Math.abs(o[0]), Math.abs(o[1])) < lim && field.read(o[0], o[1]) > 0.02 && field.read(m[0], m[1]) > 0.02);
        at.push(p[0], p[1], GROUND, s, a, a, wide, 0.36, USE.verge, k, 99, o[0], o[1], GROUND, s, b, b, wide, -wide, USE.verge, k, 99);
      }
      for (let i = 0; i + 1 < S.length; i++) if (ok[i] && ok[i + 1]) { const v = first + i * 2; tri(v, v + 1, v + 3); tri(v, v + 3, v + 2); }
    }
  }

  // ---- what is left over at corners and bends
  code = USE.junction;
  const cell = (2 * half2) / n, seen = new Set<number>(), own = (x: number, z: number): number => tar.read(x, z, Infinity, false), B = 4; // blocks of four cells: two metres
  // (four squares meet at a corner and each of them asks: corners lie on whole sixteenths of a metre, so what was said once is found again)
  const said = new Map<number, number>(), open = (x: number, z: number): number => {
    const key = Math.round((x + half2) * 16) * 65536 + Math.round((z + half2) * 16);
    let v = said.get(key);
    if (v === undefined) said.set(key, (v = Math.min(own(x, z) + 0.015, 0.03 - tar.read(x, z))));
    return v;
  };
  // (where concrete meets tar, the corners go to the side street: its edge along the main one is straight, and halfway between them it would be all steps)
  const spots: [number, number, number, number[]][] = [], nth = new Map(ways.map((q, k) => [q, k]));
  for (const q of ways) if (!q.deck) for (const { k } of q.knots) {
    const arms = [...new Set(k.arms.map((a) => nth.get(a.q) ?? -1))].filter((a) => a >= 0), top = Math.min(...arms);
    spots.push([k.x, k.z, 24, arms.some((a) => ways[a].concrete !== ways[top].concrete) ? arms.filter((a) => a !== top) : []]);
  }
  for (const [x, z, r, lesser] of spots) for (let j = Math.floor((z - r + half2) / cell / B); j <= Math.floor((z + r + half2) / cell / B); j++) for (let i = Math.floor((x - r + half2) / cell / B); i <= Math.floor((x + r + half2) / cell / B); i++) {
    if (i < 0 || j < 0 || (i + 1) * B > n || (j + 1) * B > n || seen.has(j * 8192 + i)) continue;
    seen.add(j * 8192 + i);
    let some = false;
    for (let v = 0; v < B && !some; v++) for (let u = 0; u < B; u++) if (sheet[(j * B + v) * n + i * B + u] < 0.7) { some = true; break; }
    if (!some) continue;
    const x0 = i * B * cell - half2, z0 = j * B * cell - half2, w = B * cell;
    if (Math.max(Math.abs(x0), Math.abs(z0), Math.abs(x0 + w), Math.abs(z0 + w)) > lim || own(x0 + w / 2, z0 + w / 2) < -w * 0.71) continue;
    const N = 4, e = w / N, g: number[][] = [], fs: number[] = [];
    let any = false;
    for (let b = 0; b <= N; b++) for (let a = 0; a <= N; a++) { const x1 = x0 + a * e, z1 = z0 + b * e, f = open(x1, z1); g.push([x1, z1]); fs.push(f); if (f > 0) any = true; }
    if (!any) continue;
    // (where its edge runs through a square, that is cut in four, or every corner has a notch in it)
    const from = Math.hypot(x0, z0), near = from < 100 ? 2 : from < 220 ? 1 : 0;
    const part = (c: number[][], f: number[], deep: number): void => {
      if (f.every((v) => v <= 0)) return;
      if (deep < near && f.some((v) => v <= 0)) {
        const mid = (p: number[], q: number[]): number[] => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], m = [mid(c[0], c[1]), mid(c[1], c[2]), mid(c[2], c[3]), mid(c[3], c[0]), mid(c[0], c[2])], g = m.map(([x1, z1]) => open(x1, z1));
        part([c[0], m[0], m[4], m[3]], [f[0], g[0], g[4], g[3]], deep + 1); part([m[0], c[1], m[1], m[4]], [g[0], f[1], g[1], g[4]], deep + 1);
        part([m[4], m[1], c[2], m[2]], [g[4], g[1], f[2], g[2]], deep + 1); part([m[3], m[4], m[2], c[3]], [g[3], g[4], g[2], f[3]], deep + 1);
        return;
      }
      const poly = clipped(c, f);
      if (poly.length < 3) return;
      own(poly[0][0], poly[0][1]);
      let k = tar.who, d = 9;
      for (const a of lesser) { const o = ways[a].line.near(poly[0][0], poly[0][1]).d - ways[a].half; if (o < d) { d = o; k = a; } }
      const q = ways[k];
      if (!q) return;
      const v = poly.map((p) => { const o = q.line.near(p[0], p[1]); return cols(q, k, p[0], p[1], o.s, o.t, o.t < 0 ? 0 : q.x.length - 1); });
      for (let m = 1; m + 1 < v.length; m++) tri(v[0], v[m], v[m + 1]);
    };
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) { const c = [b * 5 + a, b * 5 + a + 5, b * 5 + a + 6, b * 5 + a + 1]; part(c.map((v) => g[v]), c.map((v) => fs[v]), 0); }
  }
  return { at, index, streets: ways.map((q) => [q.seed, q.concrete ? 1 : 0, q.age, q.town ? 1 : 0, +(2 * q.half).toFixed(2), rank(q.cls), q.deck ? 1 : 0]) };
}

type Told = Pick<Way, 'x' | 'cls' | 'town' | 'kerbed' | 'seed' | 'half' | 'concrete' | 'age' | 'stops' | 'out'> & { p: Float64Array; up: boolean };
/** All that the tar hangs on, fit to be sent to another worker (helper.ts): it is laid beside the rest, for nothing in a draft asks where it lies. `ways`: every
 *  street; `low`, `tars` and `decked`: which of them are carriageways on the ground, have tar there, and get tar at all. */
export interface TarAsk { ways: Told[]; low: number[]; tars: number[]; decked: number[]; knots: { x: number; z: number; arms: [way: number, s: number, away: 1 | -1][] }[]; look: RoadLook; half: number; sheet: Float32Array; n: number; /** the lines, pieces of ax, az, bx, bz, along which a wall parts two streets, and how far on either side nothing is tarred */ cuts?: { lines: Float64Array; bare: number } }
/** ... and what comes back. `high`: the corners on bridges, and how far along them they lie, whose heights whoever has the bridges puts in (`onDecks`). */
export interface TarGot { at: Float32Array<ArrayBuffer>; index: Uint32Array<ArrayBuffer>; streets: number[][]; high: { o: Uint32Array; k: Uint16Array; s: Float64Array } }

export function tarAsk(low: Way[], tars: Way[], decked: Way[], knots: readonly Knot[], look: RoadLook, half: number, sheet: Float32Array, n: number, cuts?: TarAsk['cuts']): TarAsk {
  const all = [...new Set([...low, ...decked])], nth = new Map(all.map((q, i) => [q, i])), of = (l: Way[]): number[] => l.map((q) => nth.get(q)!);
  return {
    ways: all.map(({ line, x, cls, town, kerbed, seed, half, concrete, age, stops, out, deck }) => ({ p: line.points(), x, cls, town, kerbed, seed, half, concrete, age, stops, out, up: !!deck })),
    low: of(low), tars: of(tars), decked: of(decked), knots: knots.map(({ x, z, arms }) => ({ x, z, arms: arms.map(({ q, s, away }) => [nth.get(q) ?? -1, s, away]) })), look, half, sheet, n, cuts,
  };
}

/** The tar without a strip along the walls that part two streets. An edge is halved for its own sake and not for its triangle's, so that its neighbour halves it too. */
export function cutOut(at: number[], index: number[], { lines, bare }: NonNullable<TarAsk['cuts']>, decked: (k: number) => boolean): number[] {
  const near = new Files<number>(8), out: number[] = [], halves = new Map<string, number>(), off = new Map<number, number>();
  for (let o = 0; o < lines.length; o += 4) near.put(o, Math.min(lines[o], lines[o + 2]) - 4, Math.min(lines[o + 1], lines[o + 3]) - 4, Math.max(lines[o], lines[o + 2]) + 4, Math.max(lines[o + 1], lines[o + 3]) + 4);
  const dist = (x: number, z: number): number => { let d = 99; for (const o of near.at(x, z)) { const ax = lines[o], az = lines[o + 1], dx = lines[o + 2] - ax, dz = lines[o + 3] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return d; };
  const of = (v: number): number => { let d = off.get(v); if (d === undefined) off.set(v, (d = dist(at[v * C], at[v * C + 1]) - bare)); return d; };
  const between = (a: number, b: number, f: number): number => { for (let i = 0; i < C; i++) at.push(at[a * C + i] + (at[b * C + i] - at[a * C + i]) * f); at[at.length - C + 9] = at[a * C + 9]; at[at.length - C + 8] = at[a * C + 8]; return at.length / C - 1; };
  const half = (a: number, b: number): number => { const key = a < b ? `${a},${b}` : `${b},${a}`; let m = halves.get(key); if (m === undefined) halves.set(key, (m = between(a, b, 0.5))); return m; };
  const long = (a: number, b: number): number => { const l = Math.hypot(at[a * C] - at[b * C], at[a * C + 1] - at[b * C + 1]); return l > 1 && dist((at[a * C] + at[b * C]) / 2, (at[a * C + 1] + at[b * C + 1]) / 2) < bare + l / 2 + 0.2 ? l : 0; };
  const lay = (v: number[], deep: number): void => {
    const l = v.map((a, i) => long(a, v[(i + 1) % 3])), i = l.indexOf(Math.max(...l));
    if (l[i] > 0 && deep < 12) { const a = v[i], b = v[(i + 1) % 3], c = v[(i + 2) % 3], m = half(a, b); lay([a, m, c], deep + 1); lay([m, b, c], deep + 1); return; }
    const f = v.map(of);
    if (f.every((d) => d >= 0)) { out.push(...v); return; }
    const poly: number[] = [];
    v.forEach((a, k) => { const b = v[(k + 1) % 3], g = f[(k + 1) % 3]; if (f[k] >= 0) poly.push(a); if (f[k] >= 0 !== g >= 0) poly.push(between(a, b, f[k] / (f[k] - g))); });
    for (let e = 1; e + 1 < poly.length; e++) out.push(poly[0], poly[e], poly[e + 1]);
  };
  for (let i = 0; i < index.length; i += 3) { const v = [index[i], index[i + 1], index[i + 2]]; if (!decked(at[v[0] * C + 9]) && v.some((a, k) => of(a) < 0 || long(a, v[(k + 1) % 3]) > 0)) lay(v, 0); else out.push(...v); }
  return out;
}

export async function tarOf({ ways, low, tars, decked, knots, look, half, sheet, n, cuts }: TarAsk): Promise<TarGot> {
  const all = ways.map(({ p, up, ...q }): Way => ({ ...q, line: new Line(p), one: 0, name: null, roads: [], knots: [], deck: up ? () => 0 : null })), none = { ...all[0] }, of = (l: number[]): Way[] => l.map((i) => all[i]);
  const met = knots.map(({ x, z, arms }): Knot => ({ x, z, arms: arms.map(([i, s, away]) => ({ q: all[i] ?? none, s, away })) }));
  for (const k of met) for (const { q, s } of k.arms) if (q !== none && !q.knots.some((o) => o.k === k)) q.knots.push({ s, k });
  for (const q of all) q.knots.sort((a, b) => a.s - b.s); // (as `knotsOf` leaves them)
  const laid = of(decked), { at, index: whole, streets } = layTar(laid, new Field(of(tars), met), new Field(of(low), met), look, half, half, sheet, n), o: number[] = [], k: number[] = [], s: number[] = [];
  const index = cuts?.lines.length ? cutOut(at, whole, cuts, (k) => !!laid[k].deck) : whole;
  for (let i = 0; i < at.length; i += C) if (laid[at[i + 9]].deck) { o.push(i); k.push(at[i + 9]); s.push(at[i + 3]); }
  return { at: new Float32Array(at), index: new Uint32Array(index), streets, high: { o: Uint32Array.from(o), k: Uint16Array.from(k), s: Float64Array.from(s) } };
}
/** Up onto the bridges with what lies there. */
export function onDecks({ at, high }: TarGot, decked: Way[]): void { for (let i = 0; i < high.o.length; i++) at[high.o[i] + 2] = decked[high.k[i]].deck!(high.s[i]) + 0.012; }
