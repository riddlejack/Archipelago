// TRAMS AND CABLE CARS: the tracks the map has in the streets, joined into runs, with the way cars go on each and the stops along it. The
// same as photocopy/trams.py; the viewer (../trams.ts) lays the rails and runs the cars.
import type { TramsDoc } from '../trams';
import type { Shape } from './plot';
import { Line } from './roads-net';

type Run = number[];
type Paint = NonNullable<TramsDoc['paint']>;
const CABLE = /^(hyde street|powell street|mason street|california street|jackson street|washington street|taylor street|columbus avenue)/i;
/** Country, town as the map calls it in English or its own words, how large a share of the cars are a hundred years old, and how the ones everybody knows are painted. */
const TOWNS: [cc: string, town: RegExp | null, old: number, paint?: Paint][] = [
  ['PT', /^lisb/i, 0.85, { old: ['yellow', 'white'], modern: ['yellow', 'white'] }], ['PT', /^(o)?porto$/i, 1, { old: ['#7a3b1e', 'cream'] }], ['PT', /^sintra/i, 1],
  ['US', /^new orleans/i, 1, { old: ['#4a5a34', '#8a3a22'] }], ['US', /^san francisco/i, 1, { old: ['green', 'cream'] }], ['US', /^memphis/i, 1], ['US', /^dallas/i, 0.8], ['US', /^philadelphia/i, 0.6],
  ['IT', /^milan/i, 0.35, { old: ['#d9a400', 'cream'], modern: ['green', 'white'] }], ['ES', /^s[óo]ller/i, 1], ['BR', /^rio de janeiro/i, 0.5, { old: ['yellow', 'cream'] }], ['IN', /^(kolkata|calcutta)/i, 1], ['GB', /^blackpool/i, 0.2],
  ['TR', /^([iİ]stanbul|beyo)/i, 0.3], ['HU', /^budapest/i, 0.15, { old: ['yellow', 'white'], modern: ['yellow', 'white'] }], ['CZ', /^(praha|prague)/i, 0.06, { old: ['red', 'cream'], modern: ['red', 'white'] }],
  ['CZ', null, 0, { old: ['red', 'cream'], modern: ['red', 'white'] }], ['AU', /^melbourne/i, 0.12, { old: ['#5b1f22', 'cream'], modern: ['white', '#6aa84a'] }], ['RO', /^bu(cure[șs]ti|charest)/i, 0.1],
  ['HK', null, 1, { old: ['green', 'cream'] }], ['CA', /^toronto/i, 0.03], ['CH', /^z[üu]rich/i, 0, { modern: ['#1f5fa8', 'white'] }], ['AT', /^(wien|vienna)/i, 0, { modern: ['red', 'white'] }],
];

const back = (p: Run): Run => { const o: Run = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]); return o; };
/** Which way a run leaves at its end, over its last few metres. */
const leaves = (p: Run): [number, number] => { const l = new Line(p), [x, z] = l.at(l.length), [a, b] = l.at(l.length - 8), d = Math.hypot(x - a, z - b) || 1; return [(x - a) / d, (z - b) / d]; };

/** Pieces that meet end to end, made one: at a set of points the straightest goes on, and the other begins or ends there. */
function join(pieces: Run[]): Run[] {
  const left = [...pieces].sort((a, b) => new Line(b).length - new Line(a).length), out: Run[] = [];
  for (let c = left.shift(); c; c = left.shift()) {
    for (let end = 0; end < 2; end++) {
      for (;;) {
        const [u, v] = leaves(c), x = c[c.length - 2], z = c[c.length - 1];
        let best = Math.cos((40 * Math.PI) / 180), who = -1, turned: Run = [];
        left.forEach((q, i) => { for (const r of [q, back(q)]) if (Math.hypot(r[0] - x, r[1] - z) < 0.4) { const [a, b] = leaves(back(r)), d = -(a * u + b * v); if (d > best) { best = d; who = i; turned = r; } } });
        if (who < 0) break;
        left.splice(who, 1);
        c = [...c, ...turned.slice(2)];
      }
      c = back(c); // and on from its other end; twice, so it lies as it did
    }
    out.push(c);
  }
  return out;
}

/** The track as rails can lie: the map draws a bend with a few straight pieces, and steel has no corners. Its two ends stay where they are. */
function bent(p: Run, sigma = 2.5): Run {
  const l = new Line(p), n = Math.max(8, Math.ceil(l.length)), step = l.length / n, k = Math.min(Math.ceil((3 * sigma) / step), n), at = Array.from({ length: n + 1 }, (_, i) => l.at(i * step));
  // turned about each end, so that the ends hold
  const get = (i: number, c: 0 | 1): number => (i < 0 ? 2 * at[0][c] - at[-i][c] : i > n ? 2 * at[n][c] - at[2 * n - i][c] : at[i][c]), out: Run = [];
  let sum = 0;
  const round = Array.from({ length: 2 * k + 1 }, (_, i) => { const w = Math.exp(-0.5 * (((i - k) * step) / sigma) ** 2); sum += w; return w; });
  for (let i = 0; i <= n; i++) { let x = 0, z = 0; round.forEach((w, j) => { x += w * get(i + j - k, 0); z += w * get(i + j - k, 1); }); out.push(x / sum, z / sum); }
  return thin(out, 0.015);
}
/** Without the points that lie on the line of the others to within so many metres. */
function thin(p: Run, near: number): Run {
  const n = p.length / 2, keep = new Uint8Array(n), open: [number, number][] = [[0, n - 1]];
  keep[0] = keep[n - 1] = 1;
  while (open.length) {
    const [a, b] = open.pop()!, dx = p[b * 2] - p[a * 2], dz = p[b * 2 + 1] - p[a * 2 + 1], d = Math.hypot(dx, dz) || 1;
    let far = near, at = -1;
    for (let i = a + 1; i < b; i++) { const o = Math.abs((p[i * 2] - p[a * 2]) * dz - (p[i * 2 + 1] - p[a * 2 + 1]) * dx) / d; if (o > far) { far = o; at = i; } }
    if (at > 0) { keep[at] = 1; open.push([a, at], [at, b]); }
  }
  return p.filter((_, i) => keep[i >> 1]);
}

/** Each run in the way its cars go. Lines are mostly drawn that way already; where another lies beside one, the side people drive on tells. */
function turned(runs: Run[], leftHand: boolean): Run[] {
  const lines = runs.map((r) => new Line(r));
  return runs.map((r, i) => {
    let vote = 0;
    for (let s = 6; s < lines[i].length - 6; s += 12) {
      const [x, z] = lines[i].at(s), [u, v] = lines[i].way(s);
      lines.forEach((o, j) => {
        if (j === i) return;
        const n = o.near(x, z);
        if (!(n.d > 2.2 && n.d < 5.5)) return;
        const [a, b] = o.way(n.s), [p, q] = o.at(n.s);
        if (Math.abs(a * u + b * v) > 0.95) vote += (p - x) * -v + (q - z) * u > 0 ? 1 : -1; // x runs east and z south: more than nought is to the right
      });
    }
    // who keeps to the right has the other track on the left
    return vote * (leftHand ? -1 : 1) > 2 ? back(r) : r;
  });
}

/** `trams` of world.json, and how many kilometres of rail that is; null where the map has none in the streets. */
export function trams(rails: Run[], stops: Shape[], streets: { name: string | null; p: ArrayLike<number> }[], cc: string, town: string, leftHand: boolean): { doc: TramsDoc; km: number } | null {
  if (rails.reduce((n, p) => n + new Line(p).length, 0) < 60) return null;
  const runs = turned(join(rails), leftHand).map((p) => new Line(bent(p))).filter((l) => l.length > 45);
  if (!runs.length) return null;
  const here = TOWNS.find(([c, t]) => c === cc && (!t || t.test(town))), old = here?.[2] ?? 0, sf = cc === 'US' && /^san francisco/i.test(town);
  const roped = sf ? streets.filter((s) => s.name && CABLE.test(s.name)).map((s) => new Line(s.p)) : [];
  const halts = stops.flatMap((s) => {
    const sort = String(s.props.class), exact = sort === 'stop_position';
    if (!exact && sort !== 'platform' && sort !== 'bus_stop') return [];
    let x = 0, z = 0;
    const p = s.p[0], n = p.length / 2;
    for (let i = 0; i < p.length; i += 2) { x += p[i] / n; z += p[i + 1] / n; }
    return [{ exact, x, z, name: typeof s.props['@name'] === 'string' ? s.props['@name'] : '' }];
  }).sort((a, b) => Number(b.exact) - Number(a.exact)); // where cars halt is known best where the map says it to the metre
  let km = 0;
  const tracks = runs.map((l) => {
    const at: [number, string][] = [];
    for (const h of halts) { const n = l.near(h.x, h.z); if (n.d < (h.exact ? 0.9 : 4.2) && n.s > 12 && n.s < l.length - 12 && at.every(([s]) => Math.abs(s - n.s) > 55)) at.push([+n.s.toFixed(1), h.name]); }
    let on = 0, of = 0;
    for (let s = 5; s < l.length; s += 40, of++) { const [x, z] = l.at(s); if (roped.some((r) => r.near(x, z).d < 4)) on++; }
    km += l.length / 1000;
    return { line: Array.from(l.x, (x, i): [number, number] => [+x.toFixed(2), +l.z[i].toFixed(2)]), stops: at.sort((a, b) => a[0] - b[0]), make: (on > 0.35 * of ? 'cable' : old >= 1 ? 'old' : old ? 'mixed' : 'modern') as TramsDoc['tracks'][number]['make'] };
  });
  return { doc: { tracks, old, left: leftHand, paint: here?.[3] ?? {} }, km };
}
