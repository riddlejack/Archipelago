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
  [/^(TR|IL|AE|QA|TN|MA)$/, 60, 90, 0], [/^(ZA|TH|MY|PH|VN)$/, 90, 0, 0],
];
const LEAST = 3, OUT: Record<string, number> = { bin: 0.6, bench: 0.95, racks: 0.75 }, FAR = 260, MOST = 140;

/** `runs`: how many of the kerbs' runs are streets'. `trade`: shops by a hundred meters of a road. `keep`: whether something crosses the pavement there. `had`: what the map has. */
export function streetThings(k: Kerbs, runs: number, field: Field, plot: Plot, trade: (r: Road) => number, keep: (x: number, z: number, u: number, v: number) => boolean, had: Thing[]): Thing[] {
  const row = OFTEN.find(([cc]) => cc.test(plot.kit.cc)), out: Thing[] = [], P = k.p;
  if (!row || plot.living === 'country') return out;
  const want = (['bin', 'bench', 'racks'] as const).map((kind, i) => ({ kind, gap: row[i + 1] as number, mapped: had.filter((t) => t[0] === kind) }));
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
  }
  return out.sort((a, b) => Math.hypot(a[1], a[3]) - Math.hypot(b[1], b[3])).slice(0, MOST);
}
