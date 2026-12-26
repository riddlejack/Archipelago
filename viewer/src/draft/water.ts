// WATER OF A DRAFT: the sea, lakes and rivers of the map, each with a level out of the ground round it, a bed cut under it, and the maps that
// water.ts reads: which way it runs, how far the shore is. Has to be done before anything else stands on the ground.
import { Earcut } from 'three/src/extras/Earcut.js';
import type { WaterDoc } from '../water';
import { banked, brim, mouths, quantile, shored, terraced } from './brims';
import { falls, type Named, type Stream } from './falls';
import { drop } from './frame';
import type { Files, Part, Plot, Rgb, Shape, Shore } from './plot';
import { roadClass, told, turn, within } from './plot';
import { at, blur, distance } from './raster';
import { fill } from './roads-field';
import type { Seen } from './sat';

/** metres from shore the map can say */
const FAR = 160;
/** up to so many metres from its middle to its bank running water is a brook, and goes down with the ground it lies on */
const BROOK = 3;
const PURE = [0.35, 0.06, 0.02], CLEAR: Record<string, Rgb> = { sea: [0.006, 0.022, 0.04], lake: [0.012, 0.034, 0.034], river: [0.0075, 0.0135, 0.0118], pool: [0.02, 0.16, 0.22] };
/** A canal's, a dock's and a moat's: still, warm and full of green life, olive and never clear. The satellite can't see so narrow a water, or sees the shade of the houses in it. */
const CANAL: Rgb = [0.023, 0.034, 0.021], DUG = /^(canal|dock|basin|harbou?r|moat|lock|ditch)$/;
const RUNS = new Set(['river', 'stream', 'canal', 'tidal_channel', 'ditch', 'drain', 'brook']);
/** what the map calls water and is none: a strait or a bay is a name laid over sea and town alike */
export const NOT = new Set(['physical', 'spring', 'waterfall', 'wastewater', 'human_made/fish_pass']);

/** A draft's water as far as the middle square. `far`: that square's banks, and how high its water stands; `wet`: a ring's cells that lie under water, the near two's; `files`: what is done of it;
 *  `held`: all that `waterAfar` has to know to go on from there. */
export interface Water { shore: Shore | null; far: Pick<Shore, 'banks' | 'wet' | 'level'> | null; wet: (Uint8Array | null)[]; falls: WaterDoc['falls'] | null; line: string; files: Files; held: Held }
/** The state of the work, nothing in it that one worker can't send to another. */
export interface Held {
  /** what stands in the water, as the map draws it, and square by square of the near ground */ piers: Float64Array[][]; stands: Uint8Array | null;
  bodies: Body[]; named: Named[]; lines: Stream[]; known: Map<string, Body>; sea: boolean; wet: (Uint8Array | null)[]; doc: WaterDoc;
  runLevel: (Float32Array | null)[]; seaCells: (Uint8Array | null)[]; fresh: boolean[]; whose: (string | number)[]; stillLevel: Float32Array[];
}

/** From the colour seen looking down: what the deep water sends back, and what a metre of it takes (water.py's `optics`). */
function optics(seen: ArrayLike<number>): { back: number[]; takes: number[] } {
  const low = [0.0015, 0.003, 0.003], top = [0.22, 0.24, 0.24], sky = [0.006, 0.009, 0.011], R = [0, 1, 2].map((i) => Math.min(top[i], Math.max(low[i], seen[i] - sky[i]))), b = (2 * R[0] * PURE[0]) / (1 - 2 * R[0]);
  return { back: R.map((v) => +v.toFixed(4)), takes: R.map((v, i) => +(Math.min(3, Math.max(b / (2 * v) - b, PURE[i])) + 6 * b).toFixed(4)) };
}

const median = (a: number[]): number => a.sort((p, q) => p - q)[a.length >> 1] ?? 0;
export const tagOf = (s: Shape): string => String(s.props.subtype ?? s.props.class ?? 'water');
/** A town's drinking water, kept up on a hill in a tank with a lid: the map has it as a lake, and nobody there sees any water. */
export function lidded(plot: Plot, s: Shape): boolean {
  if (s.kind !== 3) return false;
  const tags = told<Record<string, string>>(s.props, 'source_tags') ?? {}, reservoir = /^(reservoir|water_storage)$/;
  if (/^(yes|roof)$/.test(tags.covered ?? '') || tags.location === 'underground') return true;
  if (plot.living === 'country' || !(reservoir.test(String(s.props.class ?? '')) || reservoir.test(tags.water ?? ''))) return false;
  const p = s.p[0];
  let x = 0, z = 0;
  for (let i = 0; i < p.length; i += 2) { x += p[i] / (p.length / 2); z += p[i + 1] / (p.length / 2); }
  if (Math.abs(turn(p)) / 2 > 3e4 || Math.max(Math.abs(x), Math.abs(z)) > plot.lands[1].half * 0.8) return false;
  const rim: number[] = [], round: number[] = [];
  for (let i = 0; i < p.length; i += 2) { const l = Math.hypot(p[i] - x, p[i + 1] - z) || 1, out = 1 + 80 / l; rim.push(plot.ground(p[i], p[i + 1])); round.push(plot.ground(x + (p[i] - x) * out, z + (p[i + 1] - z) * out)); }
  return median(rim) - median(round) > 2.5; // (a pond lies in a dip)
}
/** Piers, moles and landings broad enough to build and drive on: the map draws them over its water, and they are ground. */
export function piersOf(plot: Plot): Float64Array[][] {
  const out: Float64Array[][] = [];
  for (const l of ['infrastructure', 'land_use', 'land']) for (const s of plot.map[l] ?? []) {
    if (s.kind !== 3 || !/^(pier|jetty|quay|mole|wharf|dock|breakwater|groyne)$/.test(String(s.props.class ?? '')) || !s.p[0]?.some((v) => Math.abs(v) < HALF)) continue;
    const p = s.p[0], area = Math.abs(turn(p)) / 2;
    let round = 0;
    for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; round += Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]); }
    if (area > 60 && (2 * area) / round > 2.5) out.push(s.p); // (a pontoon a step or two wide is no ground)
  }
  return out;
}
/** How broad a stream is that the map has as a line. */
const BROAD: Record<string, number> = { river: 14, canal: 9, stream: 2.4, brook: 1.8, tidal_channel: 5, ditch: 1.3, drain: 1.3 };

const english = (names: unknown): string | undefined => { try { return (JSON.parse(String(names)) as { common?: { en?: string } }).common?.en; } catch { return undefined; } };
interface Body { /** people dug it: a canal, a dock, a moat */ dug?: boolean; /** a stream, or a river that is but a line on the map: how many steps from its middle its banks are. It lies as low as the lower of them */ thin?: number; /** all of it lies in another water of the map: drawn once is enough */ twice?: boolean; name: string | null; /** as English has it */ en?: string; kind: string; runs: boolean; sea: boolean; parts: { p: Float64Array[]; ring: number }[]; area: number; level: number }

/** `layers`: the map's water, near, middle and far. */
/** The tools both steps work with: `gather` takes a ring's map in, `likeRivers` tells rivers from lakes, `ring` lays a ring's water. */
function works(plot: Plot, S: Held, files: Files): { gather(list: Shape[], r: number): void; likeRivers(): void; ring(r: number): void } {
  const { lands } = plot, { bodies, named, lines, known, wet, doc, runLevel, seaCells, fresh, whose, stillLevel } = S, seaAt = plot.sea;
  const gather = (list: Shape[], r: number): void => {
    const half = lands[r].half, inner = r ? lands[r - 1].half : 0;
    for (const s of list) {
      const kind = tagOf(s), cls = String(s.props.class ?? kind);
      if (s.kind === 1 && r < 2 && (kind === 'waterfall' || cls === 'waterfall')) named.push({ x: s.p[0][0], z: s.p[0][1], name: (s.props['@name'] as string) ?? null });
      if (NOT.has(kind) || NOT.has(cls) || s.props.is_intermittent === true && s.kind !== 3) continue;
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const p of s.p) for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
      if (x0 > half || x1 < -half || z0 > half || z1 < -half) continue;
      if (s.kind === 2) { if (r < 2 && RUNS.has(cls) && s.props.is_underground !== true) for (const p of s.p) lines.push({ p, w: BROAD[cls] ?? 2, big: cls === 'river' }); continue; }
      if (s.kind !== 3) continue;
      if (r && Math.max(Math.abs(x0), Math.abs(x1), Math.abs(z0), Math.abs(z1)) < inner) continue; // (the nearer ring has it)
      const ocean = kind === 'ocean' || cls === 'ocean' || cls === 'sea', area = Math.abs(turn(s.p[0])) / 2;
      if (area < [3, 260, 40000, 1e6][r]) continue;
      if (ocean) S.sea = true;
      const id = ocean ? 'sea' : `${r}/${s.id}`;
      let b = known.get(id);
      if (!b) { known.set(id, (b = { name: (s.props['@name'] as string) ?? null, en: english(s.props.names), kind: ocean ? 'sea' : cls === 'swimming_pool' ? 'pool' : RUNS.has(cls) || RUNS.has(kind) ? 'river' : 'lake', runs: RUNS.has(cls) || RUNS.has(kind), dug: DUG.test(cls) || DUG.test(kind), sea: ocean, parts: [], area: 0, level: NaN })); bodies.push(b); }
      // (the hole a jetty or a bridge's foot makes in a river would be an islet of sand on the coarser ground)
      const least = [0, 1500, 4e4, 1e6][r], way = Math.sign(turn(s.p[0]));
      b.parts.push({ p: r ? s.p.filter((q, i) => !i || Math.sign(turn(q)) === way || Math.abs(turn(q)) / 2 > least) : s.p, ring: r });
      b.area += area;
    }
  };
  // what runs in or out of a wide piece of water nobody named a river makes it one: long and narrow, with a river's line down it
  const likeRivers = (): void => {
    for (const b of bodies) if (!b.runs && !b.sea && b.kind === 'lake') for (const { p } of b.parts) {
      let round = 0;
      for (let i = 0; i < p[0].length; i += 2) { const j = (i + 2) % p[0].length; round += Math.hypot(p[0][j] - p[0][i], p[0][j + 1] - p[0][i + 1]); }
      if (b.area < round * 45 && round > 900 && lines.some((l) => l.w > 8 && crosses(l.p, p[0]))) b.runs = true;
    }
  };
  const ring = (r: number): void => {
    // (near by only the near map counts: the coarser one has the same banks a metre or two out, and streets sank along canals)
    const l = lands[r], n = l.n, mine = bodies.flatMap((b) => b.parts.filter((q) => q.ring === r || (q.ring < r && r === 1 && b.area > 600)).map((q) => ({ b, p: q.p })));
    if (!mine.length) return;
    const of = new Uint16Array(n * n), num = new Map<Body, number>();
    for (const { b, p } of mine.sort((a, c) => c.b.area - a.b.area)) {
      let k = num.get(b);
      if (!k) num.set(b, (k = num.size + 1));
      if (k > 65000) break;
      fill(p, l.half, n, (j, a, e) => { of.fill(k!, j * n + a, j * n + e + 1); });
    }
    const piers = r ? [] : S.piers.map((p) => { const mine: number[] = []; fill(p, l.half, n, (j, a, e) => { for (let o = j * n + a; o <= j * n + e; o++) if (of[o]) { mine.push(o); of[o] = 0; } }); return mine; });
    const list = [...num.keys()], on = new Uint8Array(n * n), lev = new Float32Array(n * n), own = new Uint8Array(n * n), run = new Uint8Array(n * n);
    let any = false;
    const sums: number[][] = list.map(() => []);
    for (let o = 0; o < n * n; o++) {
      const k = of[o];
      if (!k) continue;
      any = true;
      const b = list[k - 1];
      on[o] = 1;
      if (b.sea) own[o] = 1; else if (b.runs) { run[o] = 1; fresh[r] = true; } else { fresh[r] = true; const s = sums[k - 1], x = ((o % n) + 0.5) * l.cell - l.half, z = (Math.floor(o / n) + 0.5) * l.cell - l.half; if (s.length < 4000) s.push(l.h[o] + drop(x, z)); }
    }
    if (!any) return;
    // (a lake that reaches out of the nearer square is as high here as there: each measured by its own cells, Moraine Lake had two surfaces a man's height apart)
    const prior = r ? wet[r - 1] : null, before = stillLevel[r - 1];
    if (prior && before) {
      const m = lands[r - 1], seen: number[][] = list.map(() => []);
      for (let o = 0; o < n * n; o++) {
        const k = of[o];
        if (!k || list[k - 1].runs || list[k - 1].sea || !Number.isNaN(list[k - 1].level)) continue;
        const x = ((o % n) + 0.5) * l.cell - l.half, z = (Math.floor(o / n) + 0.5) * l.cell - l.half, i = Math.floor((x + m.half) / m.cell), j = Math.floor((z + m.half) / m.cell);
        if (i < 0 || j < 0 || i >= m.n || j >= m.n || !prior[j * m.n + i]) continue;
        seen[k - 1].push(before[j * m.n + i] + drop(x, z));
      }
      list.forEach((b, i) => { if (seen[i].length > 3) b.level = +median(seen[i]).toFixed(2); });
    }
    const low = (b: Body): number => Math.min(...b.parts.filter((q) => q.ring === 0).map(({ p }) => brim(p, l.h, l.half, n) + drop(p[0][0], p[0][1])));
    list.forEach((b, i) => { if (!b.runs && !b.sea && sums[i].length && Number.isNaN(b.level)) b.level = +Math.min(quantile(sums[i], 0.25), r || b.area > 2e4 ? Infinity : low(b)).toFixed(2); });
    // (a creek's mouth that the map has as a water of its own lies as high as the lake it opens into: at Rainbow Bridge it stood on the brink of a cliff, sixteen meters over Lake Powell)
    if (!r && plot.living === 'country') for (const [b, k] of num) if (!b.runs && !b.sea && !b.name && b.kind === 'lake' && b.area < 5000) {
      const to = new Map<number, number>();
      for (const { p, ring } of b.parts) if (!ring) fill(p, l.half, n, (j, a, e) => { for (let o = j * n + a; o <= j * n + e; o++) if (of[o] === k) for (const q of [o - 2, o + 2, o - 2 * n, o + 2 * n]) { const w = of[q], c = w && w !== k ? list[w - 1] : null; if (c && !c.runs && c.area > 5 * b.area) to.set(w, (to.get(w) ?? 0) + 1); } });
      const [w, m] = [...to].sort((p, q) => q[1] - p[1])[0] ?? [0, 0], y = w ? (list[w - 1].sea ? seaAt : list[w - 1].level) : NaN;
      if (m > 5 && y < b.level) b.level = y;
    }
    // (a basin the map has twice, or a pond told again inside its lake, gets no cell of its own)
    for (const [b, k] of num) if (!b.runs && !b.sea && Number.isNaN(b.level)) { let own = 0, all = 0; for (const { p } of b.parts.filter((q) => q.ring <= r)) fill(p, l.half, n, (j, a, e) => { for (let o = j * n + a; o <= j * n + e; o++) { all++; if (!of[o] || of[o] === k) own++; } }); b.twice = all > 0 && !own; }
    if (!r && plot.living === 'city') evened(list.filter((b) => !b.runs && !b.sea && b.kind !== 'pool' && b.area < (S.sea ? 2e6 : 4e5) && sums[num.get(b)! - 1].length), S.sea ? seaAt : NaN);
    if (!r) for (const b of list) if (!b.runs && !b.sea && b.area < 3000 && Number.isFinite(b.level)) b.level = +Math.min(b.level, low(b)).toFixed(2); // (a fountain's basin is no part of a canal)
    for (const b of list) if (b.runs && !b.sea) b.thin ??= Math.max(...b.parts.map(({ p }) => { let round = 0; for (const q of p) round += long([...q, q[0], q[1]]); const w = Math.abs(turn(p[0])) / round; return w < SLIM ? stepsTo(w) : 99; }));
    const d = distance((o) => !on[o], n, l.cell, 400);
    // a river's surface: the lowest of the ground across it, made even along it
    if (run.some(Boolean)) {
      const surface = (across: number, along: number): Float32Array => {
        const low = new Float32Array(n * n), sum = new Float32Array(n * n), reach = Math.max(1, Math.round(across / l.cell)), wide = Math.max(1, Math.round(along / l.cell));
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
          const o = j * n + i;
          if (!run[o]) continue;
          let m = l.h[o];
          for (const [a, b] of [[-reach, 0], [reach, 0], [0, -reach], [0, reach], [-1, -1], [1, 1]]) { const q = Math.min(n - 1, Math.max(0, j + b)) * n + Math.min(n - 1, Math.max(0, i + a)); if (run[q]) m = Math.min(m, l.h[q]); }
          low[o] = m; sum[o] = 1;
        }
        blur(low, n, wide); blur(sum, n, wide);
        for (let o = 0; o < n * n; o++) low[o] = sum[o] > 0.002 ? low[o] / sum[o] : NaN;
        return low;
      };
      const f = surface(r ? 24 : 7, r ? 60 : 16);
      // (a brook a few steps wide goes down its hill with the ground: held level over a river's length it lay in a slit up to nine metres deep, below the Alhambra)
      if (!r) {
        const slim = new Uint8Array(n * n), R = Math.ceil(BROOK / l.cell);
        let some = false;
        for (let j = R; j < n - R; j++) for (let i = R; i < n - R; i++) {
          const o = j * n + i;
          if (!run[o]) continue;
          let half = 0;
          for (let b = -R; b <= R; b += 2) for (let a = -R; a <= R; a += 2) half = Math.max(half, d[o + b * n + a]);
          if (half < BROOK) { slim[o] = 1; some = true; }
        }
        if (some) { const g = surface(2, 4); for (let o = 0; o < n * n; o++) if (slim[o]) f[o] = Math.max(f[o], g[o]); }
      }
      // (and no higher than the lower of its two banks)
      if (!r) banked(f, l.h, n, (o) => { const t = run[o] ? (list[of[o] - 1]?.thin ?? 99) : 99; return t < 99 ? t : 0; });
      if (!r && plot.living !== 'city') mouths(f, l.h, n, l.cell, (o) => run[o] === 1, (o) => (!on[o] || run[o] ? NaN : own[o] ? seaAt : list[of[o] - 1].level));
      runLevel[r] = f;
      if (S.sea) for (let o = 0; o < n * n; o++) f[o] = Math.max(f[o], seaAt - 0.02 - 0);
    }
    for (let o = 0; o < n * n; o++) if (on[o]) { const b = list[of[o] - 1], x = ((o % n) + 0.5) * l.cell - l.half, z = (Math.floor(o / n) + 0.5) * l.cell - l.half; lev[o] = b.sea ? seaAt - drop(x, z) : b.runs ? runLevel[r]![o] : b.level - drop(x, z); }
    wet[r] = on; seaCells[r] = own; stillLevel[r] = lev;
    // a pier is as high as the quay it goes out from, or stands well clear of the water
    const stands = new Uint8Array(piers.length ? n * n : 0);
    for (const mine of piers) for (const o of mine) stands[o] = 1;
    for (const mine of piers) {
      let water = -1e9;
      const quay: number[] = [];
      for (const o of mine) for (const k of [1, -1, n, -n]) { const q = o + k; if (on[q]) water = Math.max(water, lev[q]); else if (q >= 0 && q < n * n && !stands[q]) quay.push(l.h[q + 3 * k] ?? l.h[q]); }
      if (water < -1e8) continue; // (all of it lies on land after all)
      const up = Math.min(water + 3.2, Math.max(water + (S.sea ? 1.5 : 0.7), quay.length ? quantile(quay, 0.5) : -1e9));
      for (const o of mine) l.h[o] = up;
      (S.stands ??= new Uint8Array(n * n)); for (const o of mine) S.stands[o] = 1;
    }

    // ---- the bed under it, and a shore that is not lower than the water
    const dl = distance((o) => on[o] === 1, n, l.cell, 60);
    for (let o = 0; o < n * n; o++) {
      if (on[o]) {
        const b = list[of[o] - 1], [steep, most] = b.sea ? [0.07, 26] : b.kind === 'pool' ? [1.2, 1.6] : b.runs ? [0.22, Math.min(4.5, 0.5 + Math.sqrt(b.area) / 90)] : [0.16, Math.min(14, 0.6 + Math.sqrt(b.area) / 60)];
        l.h[o] = Math.min(l.h[o], lev[o] - Math.max(l.cell * 0.05, Math.min(most, (d[o] - l.cell * 0.5) * steep) + 0.12));
      }
    }
    // (a bank next to it stands a hand's breadth out of it at least)
    const N4 = [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1];
    for (let o = n + 1; o < n * n - n - 1; o++) if (!on[o] && dl[o] < l.cell * 1.6) { let up = -1e9; for (const k of N4) if (on[o + k]) up = Math.max(up, lev[o + k]); if (up > -1e8 && l.h[o] < up + 0.12) l.h[o] = up + 0.12; }

    if (!r) shored(l.h, lev, n, (o) => on[o] === 1, (o) => !own[o] && (!run[o] || (list[of[o] - 1].thin ?? 99) === 99));
    if (!r) for (const b of list) if (!b.runs && !b.sea && (b.kind === 'pool' || b.area < 3000) && Number.isFinite(b.level)) for (const q of b.parts) if (q.ring === 0) terraced(q.p, b.level - drop(q.p[0][0], q.p[0][1]), l.h, l.half, n, b.kind === 'pool', (o) => on[o] === 1);

    // ---- the map: which way it flows, how far the shore is
    const m = new Uint8Array(n * n * 4).fill(128, 0, n * n * 2);
    for (let o = 0; o < n * n; o++) if (on[o]) m[2 * n * n + o] = Math.max(1, Math.min(255, 1 + 254 * Math.sqrt(Math.min(FAR, Math.max(0, d[o] - l.cell * 0.5)) / FAR))); else if (dl[o] < Math.max(6, l.cell * 1.6) || (r === 0 && S.sea && dl[o] < 40 && l.h[o] < seaAt + 1.4 && nearSea(own, o, n))) m[2 * n * n + o] = 1;
    if (r < 2 && lines.length && fresh[r]) flow(m, lines, run, runLevel[r], l.h, n, l.half);
    files[`w_map${r}.gzb`] = m;
    const other = fresh[r], mineSea = own.some(Boolean);
    let tell: string | number = mineSea ? 1 : 0;
    if (mineSea && other) { const near = distance((o) => own[o] === 1, n, l.cell, 60), out = distance((o) => on[o] === 1 && !own[o], n, l.cell, 60), t = new Uint8Array(n * n); for (let o = 0; o < n * n; o++) t[o] = near[o] <= out[o] ? 255 : 0; files[`w_sea${r}.gzb`] = t; tell = `w_sea${r}.gzb`; }
    doc.maps[r] = { file: `w_map${r}.gzb`, n };
    whose[r] = tell;
  };
  return { gather, likeRivers, ring };
}

/** The near square's water and the middle one's (`layers`). The far ones' map takes as long to come as all the rest and nothing near the spot waits for it: `waterAfar` does
 *  their water when it is there, and the papers of it all. So nothing far off changes what lies near. */
export function water(plot: Plot, layers: Shape[][], wind: number): Water {
  const files: Files = {}, wet: (Uint8Array | null)[] = plot.lands.map(() => null), bodies: Body[] = [], named: Named[] = [], lines: Stream[] = [];
  const held: Held = { piers: piersOf(plot), stands: null, bodies, named, lines, known: new Map(), sea: false, wet, doc: { bodies: [], wind, maps: [], reach: FAR }, runLevel: [null, null, null], seaCells: [null, null, null], fresh: [false, false, false], whose: [], stillLevel: [] };
  const { gather, likeRivers, ring } = works(plot, held, files), { stillLevel } = held;
  layers.forEach(gather);
  likeRivers();
  // (no lake lies on a slope: what is long and slender there is a creek, whatever the map calls it)
  for (const b of bodies) if (!b.runs && !b.sea && !b.name && b.kind === 'lake' && b.area < 2e4) {
    const { n, half, h } = plot.lands[0], s: number[] = [];
    let round = 0;
    for (const { p, ring } of b.parts) if (!ring) { round += long([...p[0], p[0][0], p[0][1]]); fill(p, half, n, (j, a, e) => { for (let o = j * n + a; o <= j * n + e; o++) s.push(h[o]); }); }
    if (s.length > 60 && (4 * b.area) / round < 14 && quantile(s, 0.9) - quantile(s, 0.1) > 3) { b.runs = true; b.kind = 'river'; }
  }
  // where they come to a brink they fall
  const brinks = bodies.filter((b) => b.runs).flatMap((b) => b.parts), broad = (x: number, z: number, u: number, v: number): number => {
    for (const { p } of brinks) if (within(p, x, z)) { let w = 1; for (const s of [-1, 1]) for (let d = 1; d < 90 && within(p, x + u * d * s, z + v * d * s); d++) w++; return w; }
    return 0;
  }, sheer = lines.length ? falls(plot, lines, named, broad, files) : null;
  // streams that are lines get two banks
  // (nor where the map has the water itself as well as the line down its middle)
  const over = lines.length ? covered(plot) : null;
  if (over) for (const b of bodies) if (b.kind !== 'pool') for (const q of b.parts) if (q.ring === 0) fill(q.p, HALF, N, (j, a, e) => { over.fill(1, j * N + a, j * N + e + 1); });
  const gentle = (x: number, z: number): boolean => { const e = 12; return Math.hypot(plot.ground(x + e, z) - plot.ground(x - e, z), plot.ground(x, z + e) - plot.ground(x, z - e)) < 0.6 * 2 * e; };
  const brooks: Float64Array[] = [];
  for (const { p, w } of lines) for (const q of over ? open_(p, over, gentle) : [p]) {
    const ring = strip(finer(q, 4), w / 2, over);
    if (ring && w > 3) brooks.push(ring);
    if (ring) bodies.push({ name: null, kind: 'river', runs: true, sea: false, thin: stepsTo(w), parts: [{ p: [ring], ring: 0 }], area: w * long(q), level: NaN });
  }
  if (sheer) held.doc.falls = sheer;
  // which cells are wet, whose they are, and at what level
  for (const r of layers.keys()) ring(r);

  const banks = bodies.flatMap((b) => (b.kind === 'pool' || b.area < (b.runs ? 40 : 400) ? [] : b.parts.filter((q) => q.ring === 0).flatMap((q) => q.p))), shore = wet[0] && banks.length ? { banks: [...banks, ...(held.stands ? held.piers.map((p) => p[0]) : [])], wet: wet[0], level: stillLevel[0], firm: null, walls: [], brooks, ...(held.stands ? { piers: held.stands } : {}) } : null;
  const outer = bodies.flatMap((b) => (b.kind === 'pool' || b.area < 4000 ? [] : b.parts.filter((q) => q.ring === 1).flatMap((q) => q.p))), far = wet[1] && outer.length ? { banks: outer, wet: wet[1], level: stillLevel[1] } : null;
  const still = bodies.filter((b) => !b.sea).sort((a, b) => b.area - a.area);
  // (told while the draft is made: what one can walk to, not the lakes beyond the hills)
  const near = (b: Body) => b.parts.some((q) => q.ring < 2), names = [...new Set([bodies.some((b) => b.sea && near(b)) ? 'The sea' : null, ...still.filter((b) => b.name && b.kind !== 'pool' && near(b)).map((b) => b.en ?? b.name)].filter(Boolean))].slice(0, 2), few = still.filter(near).length;
  const line = names.length ? names.join(', ') : few ? `${few} without a name` : bodies.length ? 'None close by' : '';
  return { wet, shore, far, falls: sheer, line, files, held };
}

/** Goes on where `water` ended, with the map of the far rings (`beyond`) and what the satellite saw near and far: their files and the papers of all the water. */
export function waterAfar(plot: Plot, held: Held, beyond: Shape[][], sats: (Seen | null)[]): Part {
  const files: Files = {}, { lands } = plot, { bodies, wet, doc, runLevel, seaCells, whose, stillLevel } = held, seaAt = plot.sea, { gather, likeRivers, ring } = works(plot, held, files), first = lands.length - beyond.length;
  const pos: number[] = [], idx: number[] = [], who: number[] = [];
  beyond.forEach((list, k) => gather(list, first + k));
  likeRivers();
  const { sea } = held;
  if (!bodies.length && !doc.falls) return { files, doc: {} };
  const still = bodies.filter((b) => !b.sea).sort((a, b) => b.area - a.area);
  for (let r = first; r < 3; r++) ring(r);
  if (sea) for (const [r, m] of doc.maps.entries()) if (m) m.sea = whose[r];
  for (let r = 0; r < lands.length; r++) doc.maps[r] ??= null;
  const l3 = lands[3], out = new Uint8Array(l3.n * l3.n);
  for (const b of bodies) if (b.sea || b.area > 4e6) for (const q of b.parts) if (q.ring === 3) fill(q.p, l3.half, l3.n, (j, a, e) => { out.fill(1, j * l3.n + a, j * l3.n + e + 1); });
  wet[3] = out;
  if (sea) for (let o = 0; o < out.length; o++) if (out[o]) l3.h[o] = Math.min(l3.h[o], seaAt - drop(((o % l3.n) + 0.5) * l3.cell - l3.half, (Math.floor(o / l3.n) + 0.5) * l3.cell - l3.half) - 30);

  // the lakes past the third square, and ponds too small for a cell: as high as the ground they lie in (left unsaid, they hung at the visitor's own height)
  for (const b of still) if (!b.runs && Number.isNaN(b.level)) {
    const s: number[] = [], far = b.parts.filter((q) => q.ring === 3), cells: number[] = [];
    for (const { p } of far) fill(p, l3.half, l3.n, (j, a, e) => { for (let i = a; i <= e; i++) cells.push(j * l3.n + i); });
    const x = (o: number): number => ((o % l3.n) + 0.5) * l3.cell - l3.half, z = (o: number): number => (Math.floor(o / l3.n) + 0.5) * l3.cell - l3.half;
    for (const o of cells) s.push(l3.h[o] + drop(x(o), z(o)));
    const [u, v] = b.parts[0].p[0];
    b.level = +(s.length ? quantile(s, 0.25) : plot.ground(u, v) + drop(u, v)).toFixed(2);
    for (const o of cells) l3.h[o] = Math.min(l3.h[o], b.level - drop(x(o), z(o)) - 6);
  }

  // ---- a sheet for each, in pieces small enough to bend with a river
  /** The colour the satellite saw a water in, or null where too little of it was seen. */
  const told = (b: Body): number[] | null => {
    const got: number[][] = [[], [], []];
    for (const s of sats) {
      if (!s || got[0].length > 30 || b.area < 9000) continue;
      // (runs of its cells without the two at either end, where the shore's colour is in the picture too)
      for (const { p } of b.parts) fill(p, s.half, s.n, (j, a, e) => {
        const z = ((j + 0.5) * 2 * s.half) / s.n - s.half, c = (2 * s.half) / s.n;
        for (let i = a + 2, step = Math.max(1, (e - a) >> 5); i <= e - 2 && got[0].length < 4000; i += step) { const o = (j * s.n + i) * 3, x = (i + 0.5) * c - s.half; if (s.rgb[o] >= 0 && within(p, x, z - 2 * c) && within(p, x, z + 2 * c)) for (let k = 0; k < 3; k++) got[k].push(s.rgb[o + k]); }
      });
    }
    return got[0].length > 12 ? got.map(median) : null;
  };
  const green = (c: number[] | null): number[] => (c ? c.map((v, i) => Math.max(v, CANAL[i])) : [...CANAL]);
  const near0 = (b: Body): number => Number(b.parts.some((q) => q.ring === 0));
  const look = (b: Body): { back: number[]; takes: number[] } => (b.kind === 'pool' ? { back: [0.016, 0.115, 0.15], takes: [0.35, 0.05, 0.02] } : optics(b.dug ? green(told(b)) : told(b) ?? (plot.living !== 'country' && near0(b) ? CANAL : CLEAR[b.kind] ?? CLEAR.lake)));
  // Running water is one body, and has the colour of what flows here, not of a broader river two valleys on. A brook's bed of pale stones, as bright as mud and gray, is not its water; and where
  // none was seen, one beside a lake that is milky from a glacier is as turquoise as the lake.
  const milky = (c: number[]): boolean => c[1] > 0.032 && c[1] > 2 * c[0] && c[2] > 1.8 * c[0];
  // What a glacier ground hangs in it, and nobody sees the floor of such a river past two meters. Nor is it as blue as the satellite has it, whose blue lies nearer to green than the eye's and whose
  // red is a deep one, where water is darkest: with its colors taken as they came, the Aare was a harbor's teal and not the pale green turquoise that everybody there has a picture of.
  const murk = (c: number[]): { back: number[]; takes: number[] } => { if (!milky(c)) return optics(c); const q = optics([c[0] + 0.18 * (c[1] - c[0]), c[1], c[2] * 0.82]); return { back: q.back, takes: q.takes.map((v) => Math.max(v, 0.6)) }; };
  const flows = (rivers: Body[]): { back: number[]; takes: number[] } => {
    if (rivers[0]?.dug) {
      const lagoon = bodies.find((q) => q.sea), c = lagoon ? told(lagoon) : null; // (Venice's canals are as turquoise as the lagoon they belong to)
      return optics(c && milky(c) ? c : green(rivers.filter((b) => b.dug).map(told).find(Boolean) ?? null));
    }
    for (const b of rivers) { const c = told(b); if (c && !(b.area < 2e5 && c[0] > 0.035 && c[1] < 1.17 * c[0] && c[2] > 0.76 * c[0])) return murk(c); }
    for (const b of still) if (!b.runs && b.kind !== 'pool' && b.area > 2e5 && b.parts.some((q) => q.ring < 2)) { const c = told(b); if (c && milky(c)) return murk(c); }
    return optics(CLEAR.river);
  };
  const runs = (x: number, z: number): number => {
    let y = NaN;
    for (let r = Math.max(Math.abs(x), Math.abs(z)) < lands[0].half - 4 ? 0 : 1; r < 3 && !Number.isFinite(y); r++) {
      const f = runLevel[r], { n, half, cell } = lands[r], o = Math.floor((z + half) / cell) * n + Math.floor((x + half) / cell);
      if (f) y = calm(f, n, half, x, z);
      if (!Number.isFinite(y) && wet[r]?.[o]) y = stillLevel[r][o] - 0.03; // (where the map draws it on into its lake)
    }
    return Number.isFinite(y) ? y : plot.ground(x, z) - 0.05;
  };
  const running = still.filter((b) => b.runs),
    // (there is room for so many: what lies before one's feet comes before the lakes of the next province)
    lakes = still.filter((b) => !b.runs && !b.twice).sort((a, b) => near0(b) - near0(a) || b.area - a.area).slice(0, 230).sort((a, b) => b.area - a.area), sheet = (b: Body, k: number): void => {
    for (const { p, ring } of b.parts) {
      const l = lands[Math.min(2, ring)], inner = ring ? lands[ring - 1].half : 0, side = b.runs ? (ring ? 128 : (b.thin ?? 99) < 99 ? 6 : 24) : inner || 600; // (pieces that end where the nearer square does, or a lake lay there twice)
      tiles(p, side, l.half, inner, (tri) => {
        if (b.runs && ring < 2) bent(tri, runs, ring ? 12 : 3, ring ? 0.4 : 0.12);
        const o = pos.length / 3;
        for (let i = 0; i < tri.v.length; i += 2) {
          const x = tri.v[i], z = tri.v[i + 1];
          let y = b.level - drop(x, z);
          if (b.runs) y = runs(x, z);
          pos.push(x, y, z); who.push(k);
        }
        for (let i = 0; i < tri.i.length; i += 3) {
          const [a, c, e] = [tri.i[i], tri.i[i + 1], tri.i[i + 2]], s = (tri.v[c * 2] - tri.v[a * 2]) * (tri.v[e * 2 + 1] - tri.v[a * 2 + 1]) - (tri.v[c * 2 + 1] - tri.v[a * 2 + 1]) * (tri.v[e * 2] - tri.v[a * 2]);
          if (s > 0) idx.push(o + a, o + e, o + c); else idx.push(o + a, o + c, o + e);
        }
      });
    }
  };
  if (running.length) { const ringOf = (b: Body): number => Math.min(...b.parts.map((q) => q.ring)), big = running[0], here = [...running].sort((p, q) => ringOf(p) - ringOf(q) || q.area - p.area).slice(0, 12); doc.bodies.push({ name: big.name, kind: 'river', level: null, area: Math.round(running.reduce((s, b) => s + b.area, 0)), ...flows(here), fetch: Math.min(3, Math.sqrt(big.area) / 1000) }); for (const b of running) sheet(b, 0); }
  for (const b of lakes) { doc.bodies.push({ name: b.name, kind: b.kind === 'pool' ? 'human_made' : 'lake', level: b.level, area: Math.round(b.area), ...look(b), fetch: +(Math.min(12, Math.sqrt(b.area) / 1000) * 0.7).toFixed(4) }); sheet(b, doc.bodies.length - 1); }
  if (pos.length) { doc.position = 'w_pos.gzb'; doc.index = 'w_idx.gzb'; doc.body = 'w_body.gzb'; files['w_pos.gzb'] = new Float32Array(pos); files['w_idx.gzb'] = new Uint32Array(idx); files['w_body.gzb'] = new Uint8Array(who); }
  if (sea) {
    const o = open(plot, seaCells), b = bodies.find((q) => q.sea)!, c = look(b);
    doc.sea = { level: +seaAt.toFixed(2), back: c.back, takes: c.takes, ...o, surf: null };
  }
  return { files, doc: { water: doc, ocean: sea ? { level: +seaAt.toFixed(2) } : null } };
}

const nearSea = (own: Uint8Array, o: number, n: number): boolean => { const i = o % n, j = Math.floor(o / n); for (const r of [6, 16, 30]) for (const [a, b] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]]) { const q = i + a, k = j + b; if (q >= 0 && k >= 0 && q < n && k < n && own[k * n + q]) return true; } return false; };

/** The level of running water at a spot, from what cells round it know one. */
function calm(f: Float32Array, n: number, half: number, x: number, z: number): number {
  const c = (2 * half) / n, i = Math.floor((x + half) / c), j = Math.floor((z + half) / c);
  let s = 0, w = 0;
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = i + a, k = j + b; if (q < 0 || k < 0 || q >= n || k >= n) continue; const v = f[k * n + q]; if (Number.isFinite(v)) { s += v; w++; } }
  return w ? s / w : NaN;
}

function crosses(line: Float64Array, ring: Float64Array): boolean {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < ring.length; i += 2) { x0 = Math.min(x0, ring[i]); x1 = Math.max(x1, ring[i]); z0 = Math.min(z0, ring[i + 1]); z1 = Math.max(z1, ring[i + 1]); }
  let yes = 0;
  for (let i = 0; i < line.length; i += 2) if (line[i] > x0 && line[i] < x1 && line[i + 1] > z0 && line[i + 1] < z1) {
    let inn = false;
    for (let a = 0, m = ring.length, b = m - 2; a < m; b = a, a += 2) if (ring[a + 1] > line[i + 1] !== ring[b + 1] > line[i + 1] && line[i] < ((ring[b] - ring[a]) * (line[i + 1] - ring[a + 1])) / (ring[b + 1] - ring[a + 1]) + ring[a]) inn = !inn;
    if (inn && ++yes > 2) return true;
  }
  return false;
}

const HALF = 512, N = 1024, BROADLY: Record<string, number> = { motorway: 11, trunk: 8, primary: 7, secondary: 6, tertiary: 4.5, residential: 3.6, unclassified: 3, living_street: 3, pedestrian: 3.5, service: 2, footway: 0.8, steps: 0.8, path: 0.6, cycleway: 1 };
/** Where a street with no bridge, or a house, lies on the ground, metre by metre: a stream the map draws there runs in a pipe under it. */
function covered(plot: Plot): Uint8Array {
  const g = new Uint8Array(N * N), put = (r: ArrayLike<number>[]): void => fill(r, HALF, N, (j, a, b) => { g.fill(1, j * N + a, j * N + b + 1); });
  for (const s of plot.map.building ?? []) if (s.kind === 3) put(s.p);
  for (const s of plot.map.segment ?? []) {
    const h = BROADLY[roadClass(s)];
    if (s.kind !== 2 || !h || s.props.subtype !== 'road') continue;
    const free = (told<{ values?: string[]; between?: [number, number] | null }[]>(s.props, 'road_flags') ?? []).filter((f) => f.values?.some((v) => v === 'is_bridge' || v === 'is_tunnel')).map((f) => f.between ?? [0, 1]);
    for (const p of s.p) {
      let L = 0, at = 0;
      for (let i = 0; i + 3 < p.length; i += 2) L += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
      for (let i = 0; i + 3 < p.length; i += 2) {
        const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], l = Math.hypot(dx, dz) || 1e-6, n = Math.ceil(l / 4), ox = (-dz / l) * h, oz = (dx / l) * h;
        for (let k = 0; k < n; k++) {
          const a = k / n, b = (k + 1) / n, m = (at + ((a + b) / 2) * l) / (L || 1);
          if (free.some(([u, v]) => m > (u ?? 0) - 3 / L && m < (v ?? 1) + 3 / L)) continue;
          const [x, z, u, v] = [p[i] + dx * a, p[i + 1] + dz * a, p[i] + dx * b, p[i + 1] + dz * b];
          if (Math.max(Math.abs(x), Math.abs(z)) < HALF + 8) put([[x + ox, z + oz, u + ox, v + oz, u - ox, v - oz, x - ox, z - oz]]);
        }
        at += l;
      }
    }
  }
  return g;
}
/** What of a line runs in the open: its stretches of twelve metres and more that nothing covers. On a cliff it is a thread of water at most, and no sheet lies there nor on its ledges. */
function open_(p: Float64Array, over: Uint8Array, gentle: (x: number, z: number) => boolean): Float64Array[] {
  const out: Float64Array[] = [], hid = (x: number, z: number): boolean => { const i = Math.floor(x + HALF), j = Math.floor(z + HALF); return (i >= 0 && j >= 0 && i < N && j < N && over[j * N + i] === 1) || (!gentle(x, z) && (steep = true)); };
  let steep = false, run: number[] = [], long = 0, any = false, lx = 0, lz = 0;
  const end = (): void => { if (run.length && (run[run.length - 2] !== lx || run[run.length - 1] !== lz)) run.push(lx, lz); if (long >= (steep ? 70 : 12)) out.push(Float64Array.from(run)); run = []; long = 0; };
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 1.5));
    for (let k = i ? 1 : 0; k <= n; k++) {
      const x = p[i] + (dx * k) / n, z = p[i + 1] + (dz * k) / n;
      if (hid(x, z)) { any = true; end(); continue; }
      if (run.length) long += Math.hypot(x - lx, z - lz);
      if (!run.length || k === n) run.push(x, z); // (its own corners, and where it comes out and goes in)
      lx = x; lz = z;
    }
  }
  end();
  return any ? out : [p];
}

/** A town's canals are one water, which the map cuts up at every bridge: pieces that all but touch stand at one level.
 *  By the sea they are docks and marinas, which are the sea's own water. */
function evened(list: Body[], seaAt: number): void {
  const done = new Set<Body>(), at = list.map((b) => b.parts.filter((q) => q.ring === 0).flatMap((q) => { const o: number[] = [], p = q.p[0]; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, d = Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]), n = Math.max(1, Math.ceil(d / 8)); for (let k = 0; k < n; k++) o.push(p[i] + ((p[j] - p[i]) * k) / n, p[i + 1] + ((p[j + 1] - p[i + 1]) * k) / n); } return o; }));
  const touch = (a: number[], b: number[]): boolean => { for (let i = 0; i < a.length; i += 2) for (let j = 0; j < b.length; j += 2) if (Math.abs(a[i] - b[j]) < 28 && Math.abs(a[i + 1] - b[j + 1]) < 28) return true; return false; };
  for (const first of list) {
    if (done.has(first)) continue;
    const all = [first];
    done.add(first);
    for (let k = 0; k < all.length; k++) list.forEach((b, i) => { if (!done.has(b) && Math.abs(b.level - all[k].level) < 1.8 && touch(at[list.indexOf(all[k])], at[i])) { done.add(b); all.push(b); } });
    // (what stands too high was measured off bridges and boats)
    const l = all.map((b) => [b.level, Math.sqrt(b.area)]).sort((a, b) => a[0] - b[0]);
    let left = l.reduce((s, q) => s + q[1], 0) * 0.35;
    const level = l.find((q) => (left -= q[1]) <= 0)![0];
    for (const b of all) b.level = Math.abs(level - seaAt) < 1.8 ? +seaAt.toFixed(2) : level;
  }
}

/** How long a line is, in metres. */
const SLIM = 9;
/** From the middle of a stream so many meters wide to its bank, in cells of a meter. */
const stepsTo = (w: number): number => Math.min(8, Math.max(2, Math.ceil(w / 2) + 1));
const long = (p: ArrayLike<number>): number => { let s = 0; for (let i = 0; i + 3 < p.length; i += 2) s += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); return s; };
/** Two banks for a line. */
function strip(p_: Float64Array, h: number, over: Uint8Array | null = null): Float64Array | null {
  const p = over && h > 1.5 ? finer(p_, 5) : p_, n = p.length / 2, L: number[] = [], R: number[] = [], room: [number, number][] = [], at: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = p[b * 2] - p[a * 2], dz = p[b * 2 + 1] - p[a * 2 + 1], d = Math.hypot(dx, dz);
    if (d < 0.01) continue;
    const w = h * (0.8 + 0.4 * Math.abs(Math.sin(i * 1.7 + p[0]))), ux = -dz / d, uz = dx / d;
    // (a river that is but a line on the map is as wide as such rivers are, unless a street or a house stands nearer: Granada's Darro ran over the street beside it)
    const free = (way: number): number => { if (over) for (let s = 0.8; s < w + 0.8; s += 0.5) { const x = Math.floor(p[i * 2] + ux * way * s + HALF), z = Math.floor(p[i * 2 + 1] + uz * way * s + HALF); if (x >= 0 && z >= 0 && x < N && z < N && over[z * N + x]) return Math.max(0.6, s - 0.8); } return w; };
    room.push([free(1), free(-1)]); at.push([i, ux, uz]);
  }
  for (const [k, [i, ux, uz]] of at.entries()) {
    const near = [room[k - 1] ?? room[k], room[k], room[k + 1] ?? room[k]], l = Math.min(...near.map((q) => q[0])), r = Math.min(...near.map((q) => q[1]));
    L.push(p[i * 2] + ux * l, p[i * 2 + 1] + uz * l); R.unshift(p[i * 2] - ux * r, p[i * 2 + 1] - uz * r);
  }
  if (L.length < 4) return null;
  const out = Float64Array.from([...L, ...R]);
  if (turn(out) < 0) { for (let i = 0, j = out.length - 2; i < j; i += 2, j -= 2) { [out[i], out[j]] = [out[j], out[i]]; [out[i + 1], out[j + 1]] = [out[j + 1], out[i + 1]]; } }
  return out;
}
/** The same line with no step longer than so many meters. */
function finer(p: Float64Array, step: number): Float64Array {
  const out = [p[0], p[1]];
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / step));
    for (let k = 1; k <= n; k++) out.push(p[i] + (dx * k) / n, p[i + 1] + (dz * k) / n);
  }
  return Float64Array.from(out);
}

/** An area cut along a grid and each piece in triangles; nothing outside `half`, nor well inside `inner`. */
function tiles(rings: Float64Array[], side: number, half: number, inner: number, out: (t: { v: number[]; i: number[] }) => void): void {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  const p = rings[0];
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
  x0 = Math.max(x0, -half); x1 = Math.min(x1, half); z0 = Math.max(z0, -half); z1 = Math.min(z1, half);
  const cutAt = (q: number[], axis: 0 | 1, v: number, less: boolean): number[] => {
    const o: number[] = [], m = q.length;
    for (let i = 0; i < m; i += 2) { const j = (i + 2) % m, a = q[i + axis], b = q[j + axis], ia = less ? a <= v : a >= v, ib = less ? b <= v : b >= v; if (ia) o.push(q[i], q[i + 1]); if (ia !== ib) { const t = (v - a) / (b - a); o.push(q[i] + (q[j] - q[i]) * t, q[i + 1] + (q[j + 1] - q[i + 1]) * t); } }
    return o;
  };
  for (let a = Math.floor(z0 / side); a * side < z1; a++) {
    const strip = rings.map((q) => cutAt(cutAt([...q], 1, a * side, false), 1, (a + 1) * side, true)).filter((q, i) => i === 0 || q.length >= 6);
    if (strip[0].length < 6) continue;
    for (let b = Math.floor(x0 / side); b * side < x1; b++) {
      const lo = [b * side, a * side], hi = [lo[0] + side, lo[1] + side];
      if (inner && Math.max(Math.abs(lo[0]), Math.abs(hi[0]), Math.abs(lo[1]), Math.abs(hi[1])) <= inner) continue;
      const bits = strip.map((q) => cutAt(cutAt(q, 0, lo[0], false), 0, hi[0], true)).filter((q, i) => i === 0 || q.length >= 6);
      if (bits[0].length < 6) continue;
      const v: number[] = [], holes: number[] = [];
      bits.forEach((q, i) => { if (i) holes.push(v.length / 2); for (const c of q) v.push(c); });
      const i = Earcut.triangulate(v, holes, 2);
      if (i.length) out({ v, i });
    }
  }
}

/** A river's sheet goes over rapids and falls as its level does: pieces of twenty-four meters lay straight across, up to five meters over the bank below Niagara. An edge whose middle
 *  lies off the level (`off`) is cut there, however often, down to `least` meters; whoever shares an edge cuts it alike. */
function bent(t: { v: number[]; i: number[] }, level: (x: number, z: number) => number, least: number, off: number): void {
  const { v } = t, y: number[] = [];
  for (let i = 0; i < v.length; i += 2) y.push(level(v[i], v[i + 1]));
  for (let round = 0; round < 5; round++) {
    const mid = new Map<number, number>(), next: number[] = [], cut = (a: number, b: number): number => {
      const key = Math.min(a, b) * 1e6 + Math.max(a, b), had = mid.get(key);
      if (had !== undefined) return had;
      let m = -1;
      if (Math.hypot(v[a * 2] - v[b * 2], v[a * 2 + 1] - v[b * 2 + 1]) > least) {
        const x = (v[a * 2] + v[b * 2]) / 2, z = (v[a * 2 + 1] + v[b * 2 + 1]) / 2, h = level(x, z);
        if (Math.abs(h - (y[a] + y[b]) / 2) > off) { m = y.length; v.push(x, z); y.push(h); }
      }
      mid.set(key, m);
      return m;
    };
    for (let i = 0; i < t.i.length; i += 3) {
      let [a, b, c] = [t.i[i], t.i[i + 1], t.i[i + 2]], [p, q, r] = [cut(a, b), cut(b, c), cut(c, a)];
      for (let k = 0; k < 2 && (p < 0 || (q < 0 && r >= 0)); k++) [a, b, c, p, q, r] = [b, c, a, q, r, p]; // (turned until the first edge is cut, and the second if two are)
      if (p < 0) next.push(a, b, c); else if (q < 0) next.push(a, p, c, p, b, c); else if (r < 0) next.push(p, b, q, a, p, q, a, q, c); else next.push(a, p, r, p, b, q, r, q, c, p, q, r);
    }
    const done = next.length === t.i.length;
    t.i = next;
    if (done) return;
  }
}

/** Which way and how fast the water goes: along the map's lines of rivers, which are drawn downstream, spread to the cells round them. */
function flow(m: Uint8Array, lines: { p: Float64Array; w: number }[], run: Uint8Array, level: Float32Array | null, h: Float32Array, n: number, half: number): void {
  const S = 128, k = n / S, fx = new Float32Array(S * S), fz = new Float32Array(S * S), w = new Float32Array(S * S), c = (2 * half) / S;
  for (const { p, w: broad } of lines) for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], d = Math.hypot(dx, dz);
    if (d < 0.01) continue;
    for (let s = 0; s < d; s += c * 0.7) { const a = Math.floor((p[i] + (dx * s) / d + half) / c), b = Math.floor((p[i + 1] + (dz * s) / d + half) / c); if (a >= 0 && b >= 0 && a < S && b < S) { const o = b * S + a; fx[o] += (dx / d) * broad; fz[o] += (dz / d) * broad; w[o] += broad; } }
  }
  // outward, a cell a turn
  for (let t = 0; t < 26; t++) {
    const add: number[] = [];
    for (let o = 0; o < S * S; o++) if (!w[o]) { const i = o % S; let x = 0, z = 0, q = 0; for (const e of [i ? o - 1 : -1, i < S - 1 ? o + 1 : -1, o - S, o + S]) if (e >= 0 && e < S * S && w[e]) { x += fx[e] / w[e]; z += fz[e] / w[e]; q++; } if (q) add.push(o, x / q, z / q); }
    if (!add.length) break;
    for (let i = 0; i < add.length; i += 3) { fx[add[i]] = add[i + 1]; fz[add[i]] = add[i + 2]; w[add[i]] = 1; }
  }
  for (let o = 0; o < S * S; o++) if (w[o]) { fx[o] /= w[o]; fz[o] /= w[o]; }
  blur(fx, S, 1); blur(fz, S, 1);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = j * n + i;
    if (!m[2 * n * n + o] || (!run[o] && m[2 * n * n + o] > 1)) continue;
    const x = (i + 0.5) / k - 0.5, z = (j + 0.5) / k - 0.5, X = ((i + 0.5) * 2 * half) / n - half, Z = ((j + 0.5) * 2 * half) / n - half, vx = at(fx, S, half, X, Z), vz = at(fz, S, half, X, Z), l = Math.hypot(vx, vz);
    if (l < 0.05) continue;
    // its fall, from the levels some way up and down it
    let fall = 0.0006;
    if (level) { const a = calm(level, n, half, X - (vx / l) * 40, Z - (vz / l) * 40), b = calm(level, n, half, X + (vx / l) * 40, Z + (vz / l) * 40); if (Number.isFinite(a - b)) fall = Math.min(0.1, Math.max(0.0002, (a - b) / 80)); }
    const deep = level && Number.isFinite(level[o]) ? Math.max(0.15, level[o] - h[o]) : 0.5, rough = Math.min(0.25, Math.max(0.032, 0.32 * fall ** 0.38 * deep ** -0.16)), v = Math.min(3.5, Math.max(0.12, (deep ** (2 / 3) * Math.sqrt(fall)) / rough));
    m[o] = Math.max(1, Math.min(255, 128 + (vx / l) * v * 31)); m[n * n + o] = Math.max(1, Math.min(255, 128 + (vz / l) * v * 31));
    m[3 * n * n + o] = Math.max(0, Math.min(1, (fall - 0.002) / 0.014)) * 63;
    void x; void z;
  }
}

/** How far the sea is open round the shore here, and which way the swell comes in (water.py's `_open_sea`). */
function open(plot: Plot, own: (Uint8Array | null)[]): { fetch: number; toward: number; swell: number; period: number } {
  const l = plot.lands[2], s = own[2];
  if (!s) return { fetch: 5, toward: 0, swell: 0.2, period: 5 };
  let near = -1, d = Infinity;
  for (let o = 0; o < s.length; o += 1) if (s[o]) { const x = (o % l.n) - l.n / 2, z = Math.floor(o / l.n) - l.n / 2, q = x * x + z * z; if (q < d) { d = q; near = o; } }
  if (near < 0) return { fetch: 5, toward: 0, swell: 0.2, period: 5 };
  const runs = (o: number): number[] => Array.from({ length: 48 }, (_, k) => {
    const a = (k * 7.5 * Math.PI) / 180, i = o % l.n, j = Math.floor(o / l.n);
    for (let t = 2; t < 1000; t++) { const x = Math.round(i + Math.sin(a) * t), z = Math.round(j - Math.cos(a) * t); if (x < 0 || z < 0 || x >= l.n || z >= l.n) return 32; if (!s[z * l.n + x]) return (t * l.cell) / 1000; }
    return 32;
  });
  const wide = (r: number[]) => r.map((v) => Math.min(1, Math.max(0, (v - 4) / 24)));
  let best = runs(near), sum = wide(best).reduce((a, b) => a + b, 0);
  for (let k = 0; k < 40; k++) { const a = k * 2.4, r = 20 + k * 4, x = Math.round((near % l.n) + Math.sin(a) * r), z = Math.round(Math.floor(near / l.n) + Math.cos(a) * r); if (x < 0 || z < 0 || x >= l.n || z >= l.n || !s[z * l.n + x]) continue; const q = runs(z * l.n + x), t = wide(q).reduce((p, c) => p + c, 0); if (t > sum + 0.3) { sum = t; best = q; } }
  const w = wide(best), vx = w.reduce((q, v, k) => q + v * Math.sin((k * 7.5 * Math.PI) / 180), 0), vy = w.reduce((q, v, k) => q + v * Math.cos((k * 7.5 * Math.PI) / 180), 0), mean = sum / 48, { lat, lon } = plot.frame;
  const inner = lat > 30 && lat < 46 && lon > -6 && lon < 36.5 ? 0.16 : 1, big = Math.min(1, mean * 2) ** 2 * inner, most = 1.5 + 0.9 * Math.min(1, Math.max(0, (Math.abs(lat) - 28) / 12)) * (inner === 1 ? 1 : 0), top = Math.max(...best);
  return { fetch: +(Math.max(1, top) * (top > 28 ? 4 : 1)).toFixed(1), toward: +(((Math.atan2(vx, vy) * 180) / Math.PI + 540) % 360).toFixed(1), swell: +(0.15 + most * big).toFixed(2), period: +(4 + 5.5 * big ** 0.6).toFixed(1) };
}
