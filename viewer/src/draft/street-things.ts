// WHAT STANDS ON A SHOPPING STREET'S PAVEMENT: litter bins, benches, hoops for bicycles. In one town the map has every one of them, in the next none, and
// a pavement five meters broad with nothing on it looks like a drawing of a street. Where the map is silent they stand as often as the country has them.
import { POINT, type Kerbs } from './roads-kerbs';
import type { Field } from './roads-field';
import type { Road } from './roads-net';
import { dice, type Plot } from './plot';

export type Thing = [kind: string, x: number, y: number, z: number];

/** meters between two bins, two benches, two racks on one side of a street full of shops; 0: hardly ever seen there. A guess at each country's habit, not a count. */
const OFTEN: [RegExp, bin: number, bench: number, racks: number][] = [
  [/^(NL|DK)$/, 60, 80, 24], [/^(DE|AT|CH|BE|SE|NO|FI|LU)$/, 45, 70, 38], [/^(GB|IE)$/, 45, 75, 65], [/^(FR|ES|PT|IT|HR|SI|GR)$/, 40, 60, 75], [/^(PL|CZ|SK|HU|RO|BG|RS|LT|LV|EE|UA)$/, 42, 65, 60],
  [/^(US|CA)$/, 50, 85, 45], [/^(AU|NZ)$/, 50, 60, 60], [/^(JP|KR|TW)$/, 0, 0, 0], [/^(SG|HK|MO|CN)$/, 50, 90, 0], [/^(BR|AR|UY|CL|MX|CO|CR|PA)$/, 60, 100, 0], [/^(PE|EC|BO)$/, 80, 90, 0],
  [/^(TR|IL|AE|QA|TN|MA)$/, 60, 90, 0], [/^(ZA|TH|MY|PH|VN)$/, 90, 0, 0], [/^(EG|JO|LB|KE|UG|TZ|RW|GH|NG|SN|IN|LK|ID)$/, 130, 0, 0],
];
/** meters between two rows of short posts at the kerb that keep cars off the pavement; guessed the same way */
const POSTS: [RegExp, number][] = [[/^(EG|MA|TN|JO|LB|TR|IL)$/, 75], [/^(NL|BE|FR|IT|ES|PT|MT)$/, 85], [/^(KE|UG|TZ|RW|GH|NG|SN|ZA|AR|UY|BR|CL|MX|CO|PE|EC|BO|CR|PA)$/, 95], [/^(GB|PL|CZ|SK|HU|HR|SI|RO|BG|RS|LT|LV|EE|GR)$/, 120], [/^(IN|LK|PH|TH|VN|ID|MY)$/, 140]];
const LEAST = 3, OUT: Record<string, number> = { bin: 0.6, bench: 0.95, racks: 0.75, bollard: 0.42 }, FAR = 260, MOST = 140, ROW = 1.7;

/** `runs`: how many of the kerbs' runs are streets'. `trade`: shops by a hundred meters of a road. `keep`: whether something crosses the pavement there. `had`: what the map has. */
export function streetThings(k: Kerbs, runs: number, field: Field, plot: Plot, trade: (r: Road) => number, keep: (x: number, z: number, u: number, v: number) => boolean, had: Thing[]): Thing[] {
  const row = OFTEN.find(([cc]) => cc.test(plot.kit.cc)), out: Thing[] = [], P = k.p;
  if (!row || plot.living === 'country') return out;
  const want = (['bin', 'bench', 'racks'] as const).map((kind, i) => ({ kind, gap: row[i + 1] as number, mapped: had.filter((t) => t[0] === kind) }));
  const rows = POSTS.find(([cc]) => cc.test(plot.kit.cc))?.[1] ?? 0, line: Thing[] = [];
  const shops = new Map<Road, number>(), busy = (r: Road): number => { let n = shops.get(r); if (n === undefined) shops.set(r, (n = trade(r))); return n; };
  for (const [first, n] of k.runs.slice(0, runs)) {
    const L = [0];
    for (let i = 1; i < n; i++) { const o = (first + i) * POINT; L.push(L[i - 1] + Math.hypot(P[o] - P[o - POINT], P[o + 1] - P[o - POINT + 1])); }
    const long = L[n - 1];
    if (long < 14) continue;
    for (const { kind, gap, mapped } of want) if (gap) {
      const id = Math.round(P[first * POINT] * 3) * 31 + Math.round(P[first * POINT + 1] * 3);
      let i = 1;
      for (let s = 6 + gap * 0.8 * dice(id, kind), c = 0; s < long - 6; s += gap * (0.7 + 0.6 * dice(id, kind, c++))) {
        while (i < n - 1 && L[i] < s) i++;
        const a = (first + i - 1) * POINT, b = a + POINT, t = Math.min(1, Math.max(0, (s - L[i - 1]) / Math.max(1e-6, L[i] - L[i - 1]))), at = (e: number): number => P[a + e] * (1 - t) + P[b + e] * t;
        const u = at(2), v = at(3), x = at(0) + u * OUT[kind], z = at(1) + v * OUT[kind];
        if (at(4) < LEAST || at(5) < 0.08 || Math.max(Math.abs(x), Math.abs(z)) > FAR || [-1.4, 0, 1.4].some((e) => keep(x - v * e, z + u * e, u, v))) continue;
        const q = (field.read(at(0), at(1)), field.ways[field.who]);
        if (!q?.kerbed || busy(q.roads[0].r) < 1.2) continue;
        if (mapped.some((m) => Math.hypot(m[1] - x, m[3] - z) < gap * 0.6) || out.some((m) => Math.hypot(m[1] - x, m[3] - z) < 2.4)) continue;
        out.push([kind, +x.toFixed(2), +plot.ground(x, z).toFixed(2), +z.toFixed(2)]);
      }
    }
    if (rows) {
      const id = Math.round(P[first * POINT] * 3) * 17 + Math.round(P[first * POINT + 1] * 3);
      for (let s = 8 + rows * dice(id, 'row'), c = 0; s < long - 8; s += rows * (0.6 + 0.8 * dice(id, 'row', c++))) for (let j = 0, m = 4 + Math.floor(dice(id, 'long', c) * 5), i = 1; j < m && s + j * ROW < long - 6; j++) {
        const w = s + j * ROW;
        while (i < n - 1 && L[i] < w) i++;
        const a = (first + i - 1) * POINT, b = a + POINT, t = Math.min(1, Math.max(0, (w - L[i - 1]) / Math.max(1e-6, L[i] - L[i - 1]))), at = (e: number): number => P[a + e] * (1 - t) + P[b + e] * t;
        const u = at(2), v = at(3), x = at(0) + u * OUT.bollard, z = at(1) + v * OUT.bollard;
        if (at(4) < 2.2 || at(5) < 0.08 || Math.max(Math.abs(x), Math.abs(z)) > FAR * 0.7 || [-0.6, 0.6].some((e) => keep(x - v * e, z + u * e, u, v))) continue;
        const q = (field.read(at(0), at(1)), field.ways[field.who]);
        if (!q?.kerbed || busy(q.roads[0].r) < 1.2) break;
        if (had.some((m) => Math.hypot(m[1] - x, m[3] - z) < 1.5) || out.some((m) => Math.hypot(m[1] - x, m[3] - z) < 1.2)) continue;
        line.push(['bollard', +x.toFixed(2), +plot.ground(x, z).toFixed(2), +z.toFixed(2)]);
      }
    }
  }
  const nearest = (l: Thing[], most: number): Thing[] => l.sort((a, b) => Math.hypot(a[1], a[3]) - Math.hypot(b[1], b[3])).slice(0, most);
  return [...nearest(out, MOST), ...nearest(line, MOST)];
}

/** What lies nearest to whoever arrives is a pavement, and a bare one fills a third of the picture: a bin and a few posts stand at its kerb there, as they do farther on. */
export function nearby(k: Kerbs, runs: number, plot: Plot, views: readonly { x: number; z: number; yaw: number }[], keep: (x: number, z: number, u: number, v: number) => boolean, had: readonly Thing[]): Thing[] {
  const cc = plot.kit.cc, [, bins, benches, racks] = OFTEN.find(([c]) => c.test(cc)) ?? [null, 0, 0, 0], posts = POSTS.some(([c]) => c.test(cc)), out: Thing[] = [], P = k.p;
  if ((!bins && !posts) || plot.living === 'country') return out;
  for (const v of views.slice(0, 3)) {
    const a = (v.yaw * Math.PI) / 180, p = Math.sin(a), q = -Math.cos(a), spots: { on: number; off: number; x: number; z: number; u: number; w: number; wide: number }[] = [];
    for (const [first, n] of k.runs.slice(0, runs)) for (let i = 1; i < n; i++) {
      const o = (first + i) * POINT, b = o - POINT, long = Math.hypot(P[o] - P[b], P[o + 1] - P[b + 1]);
      if (Math.hypot(P[o] - v.x, P[o + 1] - v.z) > 24 + long) continue;
      for (let s = 0.2; s < long; s += 0.4) {
        const t = s / long, at = (e: number): number => P[b + e] * (1 - t) + P[o + e] * t, u = at(2), w = at(3), x = at(0) + u * OUT.bollard, z = at(1) + w * OUT.bollard, on = (x - v.x) * p + (z - v.z) * q, off = (z - v.z) * p - (x - v.x) * q;
        // (the kerb whose pavement the eye stands over, alongside and not across)
        if (on > 5.5 && on < 19 && Math.abs(off) > 0.95 && Math.abs(off) < 5 && at(4) > 2.2 && at(5) > 0.08 && Math.abs(u * p + w * q) < 0.4 && (v.x - at(0)) * u + (v.z - at(1)) * w > -0.8) spots.push({ on, off, x, z, u, w, wide: at(4) });
      }
    }
    spots.sort((c, d) => c.on - d.on);
    const near = (x: number, z: number, d: number, kind?: string): boolean => [...had, ...out].some((t) => (!kind || t[0] === kind) && Math.hypot(t[1] - x, t[3] - z) < d);
    const put = (kind: string, c: (typeof spots)[0], more = 0): void => { const x = c.x + c.u * more, z = c.z + c.w * more; out.push([kind, +x.toFixed(2), +plot.ground(x, z).toFixed(2), +z.toFixed(2)]); };
    const open = (c: (typeof spots)[0], r: number): boolean => ![-r, 0, r].some((e) => keep(c.x - c.w * e, c.z + c.u * e, c.u, c.w));
    let from = 6.5 + 2 * dice(Math.round(v.x * 3), Math.round(v.z * 3), 'near');
    // (a bin no nearer than nine steps and not in every town: the same one stood before the eye in thirteen of forty)
    if (bins && dice(Math.round(v.x * 3), Math.round(v.z * 3), 'bin') < 0.5) { const c = spots.find((c) => c.on > from + 3.5 && open(c, 1)); if (c && !near(c.x, c.z, 14, 'bin')) { put('bin', c, OUT.bin - OUT.bollard); from = c.on + 1.6; } } // (posts go on behind it)
    // (and a rack with its bicycles or a bench, whichever the country has: with a bin alone the first ten steps were an empty stage)
    const rest = racks && (!benches || dice(Math.round(v.x * 3), Math.round(v.z * 3), 'rack') < 0.6) ? 'racks' : benches ? 'bench' : null;
    if (rest) for (const more of [OUT[rest] - OUT.bollard, 3]) { // (on a broad pavement it may stand out in the middle, between those who walk by the shops and those by the kerb)
      const c = spots.find((c) => c.on > Math.max(from, 7.5) + 0.8 && c.wide > more + 2.4 && Math.abs(c.off + more * (c.w * p - c.u * q)) > 1.3 && open(c, 1.5) && !near(c.x + c.u * more, c.z + c.w * more, 2.4));
      if (!c || near(c.x, c.z, 9, rest)) continue;
      put(rest, c, more);
      if (more < 1) from = Math.max(from, c.on + 2.2);
      break;
    }
    if (posts && !spots.some((c) => near(c.x, c.z, 1.5, 'bollard'))) for (let i = 0; i < 6; i++) { const c = spots.find((c) => c.on >= from); if (!c) break; if (open(c, 0.6) && !near(c.x, c.z, 1.2)) put('bollard', c); from = c.on + ROW; }
  }
  return out;
}
