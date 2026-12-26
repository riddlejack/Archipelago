// WHERE A DRAFT IS CROWDED: the famous squares and streets that photocopy/crush.py knows by name, and the shopping streets of any town, which are
// closed to cars and have a shop behind every door. How busy the other pavements are, the viewer works out from the street itself.
import { kerbless } from './carless';
import type { CrushDoc } from '../crush';
import type { WorldDoc } from '../load';
import type { Plot, Shape } from './plot';
import { windowed } from './trade-words';

/** The index's list of famous crowds: name, places (one, or a street's two ends) as lat, lon, metres round it, walking, standing, which clock, a crossing where all go at once. */
export type Famous = [string, number[], number, number, number, string, number[]?][];
export interface Crowds { clocks: Record<string, number[]>; places: Famous }

/** metres of street that are looked at in one, how far from its middle a shop belongs to it, how many of them make a street of shops */
/** Where a town's life is out in the street: shops stand open to it, and people walk, wait and sell all along it, whatever drives there. */
export const BUSTLE = /^(IN|PK|BD|NP|LK|MM|TH|VN|KH|LA|ID|PH|EG|SD|MA|DZ|TN|YE|IQ|SY|IR|AF|NG|GH|SN|CI|ML|BF|BJ|TG|NE|TD|CM|CD|AO|ET|ER|SO|KE|UG|TZ|RW|MZ|MG|HT|GT|HN|BO|PE|EC)$/;
const LANE = /^(residential|unclassified|living_street|tertiary|secondary)$/;
/** a main street anywhere else that cars drive through: it takes more shops to fill its pavements */
const MAIN = /^(residential|unclassified|living_street|tertiary|secondary|primary)$/, MANY = 7;
const RUN = 60, BESIDE = 24, FEW = 5, HALF = 520, MOST = 18;

export function crowds(plot: Plot, known: Crowds | undefined): CrushDoc[] {
  const strolled = kerbless(plot.frame.lat, plot.frame.lon); // (a village without cars lives in its street, however small it is: Wengen's stood empty)
  if (!known || (plot.living === 'country' && !strolled)) return [];
  const at = (q: number[]): number[] => { const o: number[] = []; for (let i = 0; i < q.length; i += 2) { const [x, z] = plot.frame.plan(q[i], q[i + 1]); o.push(+x.toFixed(1), +z.toFixed(1)); } return o; };
  const out: CrushDoc[] = [];
  for (const [name, where, r, walk, stand, clock, cross] of known.places) {
    if (Math.abs(where[0] - plot.frame.lat) > 0.03 || Math.abs(where[1] - plot.frame.lon) > 0.06) continue;
    const p = at(where);
    if (Math.min(Math.hypot(p[0], p[1]), Math.hypot(p[p.length - 2], p[p.length - 1])) > HALF + r) continue;
    out.push({ name, at: p, r, walk, stand, hours: known.clocks[clock], ...(cross ? { scramble: at(cross) as [number, number] } : {}) });
  }
  // ---- streets of shops: the more doors, the more people
  const shops = (plot.map.place ?? []).filter(windowed).map((s) => s.p[0]), runs: { c: CrushDoc; n: number }[] = [], untold = plot.old && shops.length < 15; // (in China hardly a shop is on the map)
  // (and in most of those hardly a stall is: there every fourth house keeps one)
  const bustle = plot.living === 'city' && BUSTLE.test(plot.kit.cc), few = bustle && shops.length < 400 ? (plot.map.building ?? []).filter((s) => s.kind === 3 && Math.max(Math.abs(s.p[0][0]), Math.abs(s.p[0][1])) < HALF).map((s) => s.p[0]) : [];
  const street = (s: Shape): boolean => s.kind === 2 && (((bustle || strolled) && LANE.test(String(s.props.class))) || s.props.class === 'pedestrian' || (plot.old && s.props.class === 'living_street')), main = (s: Shape): boolean => s.kind === 2 && !street(s) && MAIN.test(String(s.props.class));
  for (const s of plot.map.segment ?? []) if (street(s) || main(s)) for (const p of s.p) {
    let from = 0, gone = 0;
    for (let i = 0; i + 3 < p.length; i += 2) {
      gone += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
      if (gone < RUN && i + 5 < p.length) continue;
      const a = [p[from], p[from + 1], p[i + 2], p[i + 3]], dx = a[2] - a[0], dz = a[3] - a[1], L = Math.hypot(dx, dz), far = Math.max(...a.map(Math.abs));
      from = i + 2; gone = 0;
      if (far > HALF || L < 12) continue;
      let n = 0;
      const mx = (a[0] + a[2]) / 2, mz = (a[1] + a[3]) / 2, wide = L / 2 + BESIDE;
      for (const q of shops) { if (Math.abs(q[0] - mx) > wide || Math.abs(q[1] - mz) > wide) continue; const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dz) / (L * L))); if (Math.hypot(q[0] - a[0] - dx * t, q[1] - a[1] - dz * t) < BESIDE) n++; }
      if (few.length) { let m = 0; for (const q of few) { if (Math.abs(q[0] - mx) > wide || Math.abs(q[1] - mz) > wide) continue; const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dz) / (L * L))); if (Math.hypot(q[0] - a[0] - dx * t, q[1] - a[1] - dz * t) < BESIDE) m++; } n = Math.max(n, m / 4); }
      const thick = Math.max((n * RUN) / Math.max(L, RUN * 0.6), untold && s.props.class === 'pedestrian' ? 9 : 0);
      if (thick < (main(s) ? MANY : FEW) || out.some((c) => c.at.length === 2 && Math.hypot(c.at[0] - (a[0] + a[2]) / 2, c.at[1] - (a[1] + a[3]) / 2) < c.r)) continue;
      // (some four hundred an hour past six doors, two thousand past thirty)
      // (and where life is lived in the street two and three times that: a bazaar of Delhi's is full from wall to wall)
      const full = bustle ? 2.4 : 1, walk = (full * Math.min(2400, 45 * thick ** 1.12)) / 3600 / 1.15;
      // (of two such streets the one nearer to where a visitor begins: a dozen and a half is all there is room for)
      runs.push({ n: thick * Math.min(L, 160) * Math.exp(-Math.hypot((a[0] + a[2]) / 2, (a[1] + a[3]) / 2) / 240), c: { name: String(s.props['@name'] ?? 'the street'), at: a.map((v) => +v.toFixed(1)), r: 9, walk: +walk.toFixed(3), stand: +(full * Math.min(0.045, 0.012 + thick * 0.0012)).toFixed(3), hours: known.clocks[plot.old ? 'sights' : 'shops'], ...(bustle ? { bare: true } : {}) } });
    }
  }
  // (a famous street is known by its two ends, and bends between them: whatever bears its name is as full)
  const plain = (t: string): string => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
  for (const f of out) if (f.at.length === 4) { const word = plain(f.name).split(/[^a-z0-9]+/).sort((a, b) => b.length - a.length)[0] ?? ''; if (word.length > 4 && !/^(street|avenue|rue|shopping|market)$/.test(word)) for (const { c } of runs) if (plain(c.name).includes(word)) c.walk = Math.max(c.walk, +(0.8 * f.walk).toFixed(3)); }
  return [...out, ...runs.sort((a, b) => b.n - a.n).slice(0, Math.max(0, MOST - out.length)).map((q) => q.c)];
}

/** Nobody opens on an empty street: where the first views look along one in a town, a dozen people are on its pavements between ten and sixty metres off, and
 *  cars or whatever is driven there stand along its kerbs. What the shops say already is left alone where it says more. */
export function greeting(views: readonly { x: number; z: number; yaw: number }[], streets: WorldDoc['streets'], busy: CrushDoc[], plot: Plot, known: Crowds | undefined): void {
  const strolled = kerbless(plot.frame.lat, plot.frame.lon);
  if ((plot.living === 'country' && !strolled) || !known) return;
  const bustle = BUSTLE.test(plot.kit.cc), least = bustle ? 0.42 : 0.24;
  for (const [nth, v] of views.slice(0, 3).entries()) {
    const ux = Math.sin((v.yaw * Math.PI) / 180), uz = -Math.cos((v.yaw * Math.PI) / 180), want = nth ? least * 0.6 : least;
    // (the map cuts a street in pieces at every corner: those of one name are one street)
    interface Run { of: WorldDoc['streets'][number][]; a: [number, number]; b: [number, number]; near: number; far: number; long: number }
    const runs = new Map<string, Run>();
    for (const [k, s] of streets.entries()) if (/^(residential|unclassified|living_street|pedestrian|tertiary|secondary|primary|trunk)$/.test(s.c)) for (let i = 0; i + 5 < s.p.length; i += 3) { // (x, up, z)
      const x0 = s.p[i], z0 = s.p[i + 2], x1 = s.p[i + 3], z1 = s.p[i + 5], l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(l / 4)), key = s.n ?? `street ${k}`;
      for (let e = 0; e <= n; e++) {
        const x = x0 + ((x1 - x0) * e) / n, z = z0 + ((z1 - z0) * e) / n, f = (x - v.x) * ux + (z - v.z) * uz;
        if (f < 6 || f > 64 || Math.abs((x - v.x) * uz - (z - v.z) * ux) > 5 + 0.22 * f) continue;
        const r = runs.get(key) ?? { of: [], a: [x, z], b: [x, z], near: Infinity, far: -Infinity, long: 0 };
        if (f < r.near) { r.near = f; r.a = [x, z]; }
        if (f > r.far) { r.far = f; r.b = [x, z]; }
        r.long += l / (n + 1);
        if (!r.of.includes(s)) r.of.push(s);
        runs.set(key, r);
      }
    }
    const got = [...runs.values()].sort((p, q) => q.long - p.long)[0];
    if (!got || got.long < 10 || (plot.living !== 'city' && !plot.old && !strolled && !got.of.some((q) => (q.s ?? 0) > 0.2) && !busy.some((c) => Math.hypot(c.at[0] - v.x - ux * 30, c.at[1] - v.z - uz * 30) < 60))) continue; // (among gardens the street may be empty)
    const { a, b } = got, s = got.of[0], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    for (const q of got.of) if (!q.f && q.c !== 'pedestrian') q.s = Math.max(q.s ?? 0, bustle ? 0.85 : 0.65);
    // and somebody drives there, however small a street the map takes it for
    // (a street that changes its name half way down is still the street before one)
    for (const q of [...runs.values()].filter((r) => r === got || r.long > 12).flatMap((r) => r.of)) if (!q.f && !/^(pedestrian|living_street)$/.test(q.c)) q.k = Math.max(q.k ?? 0, (bustle ? 14 : 11) * (nth ? 0.7 : 1));
    let there = 0;
    for (const c of busy) { const [x, z, X = x, Z = z] = c.at, dx = X - x, dz = Z - z, t = Math.max(0, Math.min(1, ((mx - x) * dx + (mz - z) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(mx - x - dx * t, mz - z - dz * t) < c.r + 4) { c.walk = Math.max(c.walk, want); there++; } }
    if (!there) busy.push({ name: s.n ?? 'the street', at: [...a, ...b].map((q) => +q.toFixed(1)), r: 9, walk: want, stand: bustle ? 0.03 : 0.012, hours: known.clocks[plot.old ? 'sights' : 'shops'], ...(bustle ? { bare: true } : {}) });
  }
}
