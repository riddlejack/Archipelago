// PLANTED STRIPS IN BROAD PAVEMENTS. Nobody lays seven metres of slabs from the kerb to the wall and leaves them bare: along the kerb lie beds, with
// gaps to walk through. The map tells none of it; how often a country does it and what is planted there are its habit (gardeners' plants as in plantings.ts).
import type { Borders } from './plantings';
import { sown } from './plantings';
import { POINT, type Kerbs } from './roads-kerbs';
import type { Field } from './roads-field';
import { dice, type Plot } from './plot';

/** how many of the streets with a broad pavement have them */
const SHARE: Record<string, number> = { US: 0.9, CA: 0.9, AU: 0.85, NZ: 0.85, SG: 0.95, MY: 0.7, TH: 0.6, PH: 0.75, ID: 0.6, VN: 0.35, KR: 0.7, TW: 0.5, JP: 0.7, CN: 0.8, BR: 0.75, AR: 0.6, UY: 0.6, CL: 0.75, CO: 0.8, MX: 0.7, PE: 0.6, EC: 0.7, CR: 0.7, ZA: 0.8, KE: 0.6, RW: 0.9, UG: 0.5, TZ: 0.4, GH: 0.4, NG: 0.35, AE: 0.8, SA: 0.6, QA: 0.8, IL: 0.7, TR: 0.55, GR: 0.4, NL: 0.45, BE: 0.4, DE: 0.45, DK: 0.35, SE: 0.5, NO: 0.5, FI: 0.6, PL: 0.6, CZ: 0.4, HU: 0.5, RO: 0.6, BG: 0.6, RS: 0.5, LT: 0.6, LV: 0.5, EE: 0.5, UA: 0.6, AT: 0.35, CH: 0.35, GB: 0.4, IE: 0.45, FR: 0.3, ES: 0.35, PT: 0.35, IT: 0.25 };
/** and those where the beds lie in the pavement itself, between people's feet and the traffic: elsewhere trees, racks and lamps stand on the slabs, and a bed is a rare thing that the map would know of */
const GARDENED = /^(SG|AE|QA|CN|RW)$/;
/** a big old city's are short and lie round its trees */
const SHORT = /^(FR|GB|IT|ES|PT|AR|UY)$/;
const BAND = 0.45, LEAST = 4.7, SOIL = 0, GRASS = 1;

/** Cuts the beds out of the pavements: the kerb goes on, and the walk behind them becomes a run of its own. `keep`: whether something crosses the pavement there.
 *  `at` afterwards tells how far it is through a bed from its kerb, for whoever wants to stand there; 0 where there is none. */
export function verges(k: Kerbs, field: Field, plot: Plot, keep: (x: number, z: number, u: number, v: number) => boolean, kerbs: number): Borders & { /** how many runs the first `kerbs` of them became */ first: number; at: (x: number, z: number) => [number, number] | null } {
  const out: Borders = { rings: [], kinds: [], rows: [] }, share = plot.old || !GARDENED.test(plot.kit.cc) ? 0 : SHARE[plot.kit.cc] ?? 0.4, grid = new Map<number, [number, number]>(), key = (x: number, z: number): number => Math.floor(x) * 8192 + Math.floor(z);
  const at = (x: number, z: number): [number, number] | null => grid.get(key(x, z)) ?? null;
  if (!share) return { ...out, at, first: kerbs };
  const by: Record<string, ReturnType<typeof sown>> = {}, P = k.p, p: number[] = [], runs: number[][] = [], [ex, ez] = plot.frame.corner;
  let count = 0;
  for (const [r, run] of k.runs.entries()) {
    if (r === kerbs) count = runs.length;
    const [first, n] = run, L: number[] = [0], q0 = first * POINT, put = (list: number[][], as: number[]): void => { if (!list.length) return; runs.push([p.length / POINT, list.length, ...as.slice(2)]); for (const v of list) p.push(...v); };
    for (let i = 1; i < n; i++) { const a = q0 + i * POINT; L.push(L[i - 1] + Math.hypot(P[a] - P[a - POINT], P[a + 1] - P[a - POINT + 1])); }
    const pt = (s: number): number[] => { // a point of the run, between those it has
      let i = 1;
      while (i < n - 1 && L[i] < s) i++;
      const t = Math.max(0, Math.min(1, (s - L[i - 1]) / Math.max(1e-6, L[i] - L[i - 1]))), a = q0 + (i - 1) * POINT, b = a + POINT, v: number[] = [];
      for (let e = 0; e < POINT; e++) v.push(e === 7 || e === 8 || e === 9 ? P[(t < 0.5 ? a : b) + e] : P[a + e] * (1 - t) + P[b + e] * t);
      const d = Math.hypot(v[2], v[3]) || 1; v[2] /= d; v[3] /= d;
      return v;
    };
    const stone = P[q0 + 5] > 0.05 || P[q0 + (n >> 1) * POINT + 5] > 0.05, streetOf = (v: number[]): string | null => { const q = (field.read(v[0], v[1]), field.ways[field.who]); if (!q?.kerbed) return null; const name = q.roads[0].r.name || String(q.seed); return dice(name, 'verge') > share ? null : name; };
    if (!stone) { put(Array.from({ length: n }, (_, i) => P.slice(q0 + i * POINT, q0 + (i + 1) * POINT)), run); continue; }
    // where there is room for one: broad enough, straight, and nothing crosses
    const ok = (s: number): boolean => { const a = pt(s), b = pt(Math.min(L[n - 1], s + 1)); return a[4] >= LEAST && a[5] > 0.08 && streetOf(a) !== null && a[2] * b[2] + a[3] * b[3] > 0.985 && ![0.3, 1.5, 3].some((d) => keep(a[0] + a[2] * d, a[1] + a[3] * d, a[2], a[3])); };
    const free: boolean[] = [], M = Math.floor(L[n - 1]);
    for (let s = 0; s <= M; s++) free.push(ok(s));
    const beds: [number, number][] = [], big = (SHORT.test(plot.kit.cc) || /new-york|brownstone|philadelphia|boston|chicago|baltimore/.test(plot.kit.id)) && plot.living === 'city', u0 = Math.round((P[q0] + ex) / 3), v0 = Math.round((P[q0 + 1] + ez) / 3);
    for (let s = 5 + Math.floor(3 * dice(u0, v0, 'from')), c = 0; s < M - 5; c++) {
      const want = big ? 3 + 3 * dice(u0, v0, c, 'long') : 5 + 7 * dice(u0, v0, c, 'long'), gap = big ? 4 + 4 * dice(u0, v0, c, 'gap') : 2.4 + 2.2 * dice(u0, v0, c, 'gap');
      while (s < M - 5 && !free[s]) s++;
      let e = s;
      while (e < Math.min(M - 5, s + want) && free[e + 1] && free[e + 2]) e++;
      if (e - s >= 2.6 && free[s]) beds.push([s + 0.3, e]);
      s = Math.ceil(Math.max(e, s) + gap);
    }
    if (!beds.length) { put(Array.from({ length: n }, (_, i) => P.slice(q0 + i * POINT, q0 + (i + 1) * POINT)), run); continue; }
    const between = (a: number, b: number): number[][] => [pt(a), ...L.flatMap((s, i) => (s > a + 0.05 && s < b - 0.05 ? [P.slice(q0 + i * POINT, q0 + (i + 1) * POINT)] : [])), pt(b)];
    let from = 0;
    beds.forEach(([a, b], c) => {
      const street = streetOf(pt((a + b) / 2)) ?? '', planted = (by[street] ??= sown(plot, street)), deep = Math.min(pt(a)[4], pt((a + b) / 2)[4], pt(b)[4]), D = Math.min(big ? 1.5 : 2.2, Math.max(1.2, Math.floor((deep - 3.1) * 2) / 2));
      put(between(from, a), run);
      const mid = between(a, b);
      put(mid.map((v) => { const w = v.slice(); w[4] = BAND; return w; }), run);
      put(mid.map((v) => { const w = v.slice(); w[0] += v[2] * (BAND + D); w[1] += v[3] * (BAND + D); w[4] = v[4] - BAND - D; return w; }), run.map((v, i) => (i === 12 ? 0 : v)));
      out.rings.push([...mid.flatMap((v) => [v[0] + v[2] * (BAND - 0.1), v[1] + v[3] * (BAND - 0.1)]), ...mid.slice().reverse().flatMap((v) => [v[0] + v[2] * (BAND + D + 0.1), v[1] + v[3] * (BAND + D + 0.1)])]);
      for (let s = a; s <= b; s += 0.5) { const v = pt(s); for (let d = -0.6; d <= D + 1; d += 0.5) grid.set(key(v[0] + v[2] * (BAND + d), v[1] + v[3] * (BAND + d)), [v[0] + v[2] * (BAND + D + 0.75), v[1] + v[3] * (BAND + D + 0.75)]); }
      planted(out, (s, d) => { const v = pt(a + s); return [v[0] + v[2] * (BAND + d), v[1] + v[3] * (BAND + d)]; }, b - a, D, c);
      from = b;
    });
    put(between(from, L[n - 1]), run);
  }
  if (kerbs >= k.runs.length) count = runs.length;
  k.p.length = 0; for (const v of p) k.p.push(v);
  k.runs.length = 0; k.runs.push(...runs);
  return { ...out, at, first: count };
}

/** And where the houses stand far back from a pavement of the usual breadth, what lies between is not all slabs either: lawn with a hedge along it, or shrubs in
 *  gravel where it is dry, broken by the ways to the doors. `free`: whether it is open ground there that nothing else is on. */
export function setbacks(k: Kerbs, runs: number, field: Field, plot: Plot, free: (x: number, z: number) => boolean, keep: (x: number, z: number, u: number, v: number) => boolean): Borders & { /** what each ring's ground is */ of: number[] } {
  const out: Borders & { of: number[] } = { rings: [], kinds: [], rows: [], of: [] }, share = plot.old ? 0 : SHARE[plot.kit.cc] ?? 0.4, P = k.p, [ex, ez] = plot.frame.corner, dry = plot.kit.biome === 13;
  if (!share || plot.living === 'country') return out;
  const by: Record<string, ReturnType<typeof sown>> = {};
  for (const [first, n] of k.runs.slice(0, runs)) {
    const spots: { o: number; at: number; room: number }[] = [];
    for (let i = 0, at = 0; i < n; i++) {
      const o = (first + i) * POINT, x = P[o], z = P[o + 1], u = P[o + 2], v = P[o + 3], w = P[o + 4];
      if (i) at += Math.hypot(x - P[o - POINT], z - P[o - POINT + 1]);
      let room = 0;
      if (P[o + 5] > 0.08 && w > 1.4 && Math.max(Math.abs(x), Math.abs(z)) < 300) while (room < 14 && free(x + u * (w + 0.3 + room), z + v * (w + 0.3 + room)) && !keep(x + u * (w + room), z + v * (w + room), u, v)) room += 0.5;
      spots.push({ o, at, room });
    }
    for (let a = 0, c = 0; a < n; ) {
      if (spots[a].room < 4.6) { a++; continue; }
      const u0 = Math.round((P[spots[a].o] + ex) / 3), v0 = Math.round((P[spots[a].o + 1] + ez) / 3), want = 7 + 9 * dice(u0, v0, c, 'back'), q = (field.read(P[spots[a].o], P[spots[a].o + 1]), field.ways[field.who]), name = q?.kerbed ? q.roads[0].r.name || String(q.seed) : '';
      let b = a;
      while (b + 1 < n && spots[b + 1].room >= 4.6 && spots[b + 1].at - spots[a].at < want && P[spots[b + 1].o + 2] * P[spots[a].o + 2] + P[spots[b + 1].o + 3] * P[spots[a].o + 3] > 0.985) b++;
      const long = spots[b].at - spots[a].at, D = Math.min(5.5, Math.min(...spots.slice(a, b + 1).map((s) => s.room)) - 2.4);
      if (name && long > 4 && dice(name, 'verge') <= share) {
        const near = 0.12, line = spots.slice(a, b + 1), spot = (o: number, d: number): number[] => [P[o] + P[o + 2] * (P[o + 4] + d), P[o + 1] + P[o + 3] * (P[o + 4] + d)];
        out.rings.push([...line.flatMap((s) => spot(s.o, near)), ...line.slice().reverse().flatMap((s) => spot(s.o, near + D))]);
        out.of.push(dry ? SOIL : GRASS);
        const at = (s: number, d: number): number[] => { let i = a + 1; while (i < b && spots[i].at - spots[a].at < s) i++; const t = (s - spots[i - 1].at + spots[a].at) / Math.max(1e-6, spots[i].at - spots[i - 1].at), p = spot(spots[i - 1].o, d), r = spot(spots[i].o, d); return [p[0] * (1 - t) + r[0] * t, p[1] * (1 - t) + r[1] * t]; }, planted = (by[name] ??= sown(plot, name));
        // (a hedge at the back of it, or here and there along the walk; in the desert bushes all over)
        if (dry) for (let d = 0.7, j = 0; d < D - 0.3; d += 1.5, j++) planted(out, (s, e) => at(s, d + e), long, 0.8, c * 7 + j);
        else { const front = dice(name, 'front') < 0.45; planted(out, (s, e) => at(s, front ? near + 0.15 + e : near + D - 1.1 + e), long, 0.95, c); }
      }
      // (and a way through to the doors)
      const to = spots[b].at + 2.6 + 1.6 * dice(u0, v0, c, 'way');
      a = b + 1; c++;
      while (a < n && spots[a].at < to) a++;
    }
  }
  return out;
}
