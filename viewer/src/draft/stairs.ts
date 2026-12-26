// FLIGHTS OF STEPS: in a hill town half the streets are stairs. Where the map says `steps` and the ground really climbs, treads are laid up it,
// each as high as the ground under its upper edge, with a handrail along one side of a long flight.
import { dice, type Plot } from './plot';
import type { Quad } from './quays';
import { piece } from './roads-decks';
import { Line, type Houses, type Road, type Way } from './roads-net';

const STONE = 1, CONCRETE = 2, METAL = 5, MOST = 7000;

/** Where the ground jumps along a line, by more than `sharp` within a metre: from which place to which it has to be dug for the line to climb no steeper than `slope`, in at most `long` metres, and how high it lies at both. As much of
 *  that lies above the jump as below, as far as there is room. `shut`: nothing is dug there. */
function jumps(l: Line, plot: Plot, sharp: number, slope: number, long: number, shut: (x: number, z: number) => boolean): { from: number; to: number; a: number; b: number }[] {
  const m = Math.round(l.length * 2), half = plot.lands[0].half, at = (i: number): number => (l.length * i) / m, out: { from: number; to: number; a: number; b: number }[] = [];
  if (m < 8) return out;
  const y = Array.from({ length: m + 1 }, (_, i) => plot.ground(...l.at(at(i)))), rise = (a: number, b: number): number => Math.abs(y[b] - y[a]);
  let no: boolean[] | null = null;
  for (let i = 1; i < m; i++) {
    if (rise(i - 1, i + 1) <= sharp) continue;
    no ??= y.map((_, j) => { const [x, z] = l.at(at(j)); return Math.max(Math.abs(x), Math.abs(z)) > half - 8 || shut(x, z); });
    if (no[i]) continue;
    let a = i - 1, b = i + 1;
    while (b < m && rise(b - 1, b + 1) > sharp) b++;
    // (it may begin or end where nothing is dug: what is left of it is)
    while (no[a]) a++;
    while (no[b]) b--;
    while (rise(a, b) > slope * (at(b) - at(a)) && at(b) - at(a) < long) { const c = a > 0 && !no[a - 1], d = b < m && !no[b + 1]; if (c) a--; if (d) b++; if (!c && !d) break; }
    const last = out[out.length - 1];
    if (rise(a, b) <= 1.25 * slope * (at(b) - at(a)) && rise(a, b) > 0.8 * sharp && !no[a] && !no[b] && !(last && last.to >= at(a))) out.push({ from: at(a), to: at(b), a: y[a], b: y[b] });
    i = Math.max(i, b);
  }
  return out;
}

/** Digs the ground to one slope along a line, `wide` metres to either side, and over `soft` more it goes back to what it was. */
function dig(line: Line, plot: Plot, a: number, b: number, wide: number, soft: number, shut: (x: number, z: number) => boolean): void {
  const { h, n, cell, half } = plot.lands[0], far = wide + soft, box = (v: Float64Array | number[]): [number, number] => [Math.max(0, Math.floor((Math.min(...v) - far + half) / cell)), Math.min(n - 1, Math.floor((Math.max(...v) + far + half) / cell))], [i0, i1] = box(line.x), [j0, j1] = box(line.z);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = (i + 0.5) * cell - half, z = (j + 0.5) * cell - half, q = line.near(x, z);
    if (q.d >= far || shut(x, z)) continue;
    const k = q.d <= wide ? 1 : 1 - (q.d - wide) / soft, o = j * n + i;
    h[o] += (a + ((b - a) * Math.min(line.length, Math.max(0, q.s))) / line.length - h[o]) * k;
  }
}

/** Where a path goes up or down a bank that no path climbs at a walk, somebody has built a flight of steps: the ground is dug to its slope there, and the road is parted in three. (The map often says
 *  so, and as often it doesn't: such a path went over the edge of the wall that holds the street up.) */
export function flights(all: Road[], plot: Plot, shut: (x: number, z: number) => boolean): void {
  for (let k = all.length - 1; k >= 0; k--) {
    const r = all[k];
    if (r.up || r.deep || r.rail || r.alley || r.sub || !['footway', 'path'].includes(r.cls)) continue;
    const l = new Line(r.p), got = jumps(l, plot, 0.8, 0.6, 15, shut);
    if (!got.length) continue;
    const parts: Road[] = [];
    let from = 0;
    for (const g of got) {
      const way = piece(r, l, g.from, g.to);
      if (g.from - from > 1) parts.push(piece(r, l, from, g.from));
      parts.push({ ...way, cls: 'steps' }); from = g.to;
      dig(new Line(way.p), plot, g.a, g.b, Math.min(3.2, Math.max(1.3, r.w || 2)) / 2 + 0.75, 0, shut);
    }
    if (l.length - from > 1) parts.push(piece(r, l, from, l.length));
    all.splice(k, 1, ...parts);
  }
}

/** Where a path still goes straight over a wall or a crag after that, there was no room for steps: it ends at the brink, and another begins at the foot (aside.py does so in finished places).
 *  What is left between two such edges and is no longer than a few steps goes. `house`: floors in there are nobody's business. */
export function ended(all: Road[], plot: Plot, house: (x: number, z: number) => boolean): void {
  const half = plot.lands[0].half - 3, WALL = 1.05, LEAST = 3;
  for (let k = all.length - 1; k >= 0; k--) {
    const r = all[k];
    if (r.up || r.deep || r.rail || !['footway', 'path', 'cycleway', 'bridleway'].includes(r.cls)) continue;
    const l = new Line(r.p), m = Math.max(3, Math.round(l.length * 2)), step = l.length / m, one = Math.max(1, Math.round(1 / step)), at = Array.from({ length: m + 1 }, (_, i) => l.at(i * step)), y = at.map(([x, z]) => plot.ground(x, z)), cuts: [number, number][] = [];
    for (let i = one; i <= m; i++) {
      const [x, z] = at[i], [u, v] = at[i - one];
      if (Math.abs(y[i] - y[i - one]) <= WALL || Math.max(Math.abs(x), Math.abs(z)) > half || (house(x, z) && house(u, v))) continue;
      const last = cuts[cuts.length - 1];
      if (last && i - one <= last[1] + 1) last[1] = i; else cuts.push([i - one, i]);
    }
    if (!cuts.length) continue;
    const parts: Road[] = [];
    let from = 0;
    for (const [a, b] of [...cuts, [m, m]]) {
      if ((a - from) * step > (from > 0 && a < m ? LEAST : 1)) parts.push(piece(r, l, from * step, a * step));
      from = b;
    }
    all.splice(k, 1, ...parts);
  }
}

/** A drive that leaves the shelf of a greater street, or comes to its pavement from below, does so on a ramp: it went over the edge there. `shut`: where nothing is dug for the way with this number. */
export function ramped(ways: readonly Way[], plot: Plot, shut: (x: number, z: number, way: number, near: number) => boolean): void {
  ways.forEach((q, i) => {
    if (q.cls !== 'service' || q.kerbed) return;
    const no = (x: number, z: number): boolean => shut(x, z, i, 2.8), own = (x: number, z: number): boolean => shut(x, z, i, 1.9);
    // (steeper where there is no length for that: a drive like that is bad to climb, but a drop is none)
    for (const slope of [0.26, 0.36]) for (const g of jumps(q.line, plot, 0.42, slope, 26, no)) dig(new Line(piece(q.roads[0].r, q.line, g.from, g.to).p), plot, g.a, g.b, q.half + 0.6, 2.5, own);
  });
}

/** How many metres of climbing it laid. */
export function stairs(all: Road[], plot: Plot, houses: Houses, draw: Quad, half: number, /** where cars drive, or people walk along beside them: no flight reaches out there, though the map's line ends in the middle of the street */ street: (x: number, z: number) => boolean): number {
  const box = (p: number[][], look: number[], stuff: number, tone: number[], size = 0): void => {
    const [q, r, s, t] = p, u = [s[0] - q[0], s[1] - q[1], s[2] - q[2]], v = [t[0] - r[0], t[1] - r[1], t[2] - r[2]];
    draw((u[1] * v[2] - u[2] * v[1]) * look[0] + (u[2] * v[0] - u[0] * v[2]) * look[1] + (u[0] * v[1] - u[1] * v[0]) * look[2] < 0 ? [...p].reverse() : p, -1e4, stuff, tone, size);
  };
  const flights = all.filter((r) => r.cls === 'steps' && !r.up && !r.deep).map((r) => { const line = new Line(r.p), m = line.at(line.length / 2); return { r, line, away: Math.hypot(m[0], m[1]) }; }).sort((a, b) => a.away - b.away);
  let laid = 0, climbed = 0;
  for (const { r, line, away } of flights) {
    const L = line.length, n = Math.max(2, Math.ceil(L / 0.1));
    if (L < 1.5 || laid > MOST || r.p.some((v) => Math.abs(v) > half - 4)) continue;
    // how high it is along its middle, and how far it can reach to either side
    const y: number[] = [], g = Array.from({ length: Math.ceil(L) + 1 }, (_, i) => { const [x, z] = line.at(Math.min(L, i)); return plot.ground(x, z); });
    for (let i = 0; i <= n; i++) { const s = (L * i) / n, k = Math.min(g.length - 2, Math.floor(s)), t = Math.min(1, s - k); y.push((g[k] ?? g[0]) * (1 - t) + (g[k + 1] ?? g[k]) * t); }
    const fall = Math.max(...y) - Math.min(...y);
    if (fall < 0.4 || fall / L < 0.06) continue;
    const u = dice(r.name ?? '', Math.round(r.p[0] / 5), 'steps'), rise = Math.max(away < 240 ? 0.165 : 0.33, (0.21 * fall) / L), wide = Math.min(3.2, Math.max(1.3, r.w || 2)) / 2, side = [-1, 1].map((d) => { let w = wide; for (const f of [0.2, 0.5, 0.8]) { const [x, z] = line.at(L * f), a = line.way(L * f, 1), h = houses.room(x, z, -a[1] * d, a[0] * d, wide + 1); w = Math.min(w, h < Infinity ? h + 0.02 : wide); } return Math.max(0.5, w); });
    const tone = [0.3, 0.29, 0.27].map((v) => Math.round(Math.sqrt(v * (0.85 + 0.3 * u)) * 255)), at = (s: number, t: number, h: number): number[] => { const [x, z] = line.at(s, t); return [x, h, z]; };
    const low = Math.min(...y), step = (v: number): number => Math.floor((v - low) / rise + 1e-6), stuff = u < 0.6 ? STONE : CONCRETE;
    // where the survey has a rock face the map's line is out by a few metres, or a ladder hangs there: no flight of steps goes up that
    const per = n / L, sheer = (i: number): boolean => { const a = Math.max(0, Math.round(i - 1.5 * per)), b = Math.min(n, Math.round(i + 1.5 * per)); return Math.abs(y[b] - y[a]) > 1.35 * ((b - a) / per); };
    const onStreet = y.map((_, i) => street(...line.at((L * i) / n)));
    // `line.at(s, t)` lies t to the right; the foot of each tread is where the ground passes the next step
    for (let i = 0; i < n && laid < MOST;) {
      if (sheer(i) || onStreet[i]) { i++; continue; }
      let j = i;
      const k = step(y[i]);
      while (j < n && !onStreet[j] && step(y[j]) === k && (j - i) * (L / n) < 6) j++;
      const a = (L * i) / n, b = (L * j) / n, h = low + (k + 1) * rise + 0.045, w = line.way((a + b) / 2, 0.5), deep = Math.min(y[i], y[j]) - 0.45;
      const [l0, r0, l1, r1] = [at(a, -side[0], h), at(a, side[1], h), at(b, -side[0], h), at(b, side[1], h)], down = (p: number[]): number[] => [p[0], deep, p[2]];
      box([l0, r0, r1, l1], [0, 1, 0], stuff, tone);
      box([l0, l1, down(l1), down(l0)], [w[1], 0, -w[0]], stuff, tone);
      box([r0, r1, down(r1), down(r0)], [-w[1], 0, w[0]], stuff, tone);
      const front = (p: number[], q: number[], s: number): void => box([p, q, [q[0], h - rise * 1.6, q[2]], [p[0], h - rise * 1.6, p[2]]], [w[0] * s, 0, w[1] * s], stuff, tone.map((v) => v * 0.97));
      if (i === 0 || step(y[i - 1]) < k) front(l0, r0, -1);
      if (j === n || step(y[j]) < k) front(l1, r1, 1);
      laid++;
      i = Math.max(j, i + 1);
    }
    climbed += fall;
    if (fall < 1.4 || away > 240 || L < 3) continue;
    // a rail on the side that has room, or in the middle of nothing at all
    const s = side[0] < side[1] ? 1 : 0, t = (s ? 1 : -1) * (side[s] - 0.09), m = Math.max(1, Math.round(L / 1.7)), iron = [0.035, 0.037, 0.04].map((v) => Math.round(Math.sqrt(v) * 255)), top = (q: number): number => low + (step(y[Math.round((q / L) * n)]) + 1) * rise + 0.95;
    const bar = (p: number[], q: number[], e: number): void => {
      const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(d[0], d[1], d[2]) || 1, flat = Math.hypot(d[0], d[2]), a = flat > 0.01 ? [-d[2] / flat, 0, d[0] / flat] : [1, 0, 0], c = [(d[1] * a[2] - d[2] * a[1]) / l, (d[2] * a[0] - d[0] * a[2]) / l, (d[0] * a[1] - d[1] * a[0]) / l];
      const corner = (o: number[], i: number): number[] => { const f = i === 0 || i === 3 ? -e : e, k = i < 2 ? -e : e; return [0, 1, 2].map((v) => o[v] + a[v] * f + c[v] * k); };
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, look = [0, 1, 2].map((v) => corner(p, i)[v] + corner(p, j)[v] - 2 * p[v]); box([corner(p, i), corner(p, j), corner(q, j), corner(q, i)], look, METAL, iron); }
    };
    let was: number[] | null = null;
    for (let i = 0; i <= m; i++) { const q = Math.min(L - 0.02, (L * i) / m), p = at(q, t, top(q)); if (sheer(q * per) || onStreet[Math.round(q * per)]) { was = null; continue; } bar([p[0], p[1] - 1.1, p[2]], p, 0.018); if (was) bar(was, p, 0.022); was = p; }
  }
  return climbed;
}
