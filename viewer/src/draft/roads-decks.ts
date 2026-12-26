// BRIDGES OF A DRAFT: a plain slab of concrete from bank to bank, with a parapet on both sides and legs where it is long. Where the map
// tells of wood, a roof or arches of stone, bridges.ts builds that instead; photocopy/bridges.py knows of many more kinds.
import { NOT, piersOf, tagOf } from './water';
import type { WorldDoc } from '../load';
import type { Files } from './plot';
import { within, type Plot } from './plot';
import { boats } from './boats';
import { certain, kindsOf, raise } from './bridges';
import { arched, masoned, rails, vaults } from './roads-arches';
import { facing, quays, type Quad } from './quays';
import type { Field } from './roads-field';
import { BIG, CARRIAGE, Files as Filed, Line, type Road, type Way } from './roads-net';

/** Whether open water lies there. */
export function wetness(plot: Plot, half: number): (x: number, z: number) => boolean {
  const by = new Filed<Float64Array[]>(64);
  for (const s of plot.map.water ?? []) if (s.kind === 3 && !NOT.has(tagOf(s)) && !NOT.has(String(s.props.class))) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < s.p[0].length; i += 2) { x0 = Math.min(x0, s.p[0][i]); x1 = Math.max(x1, s.p[0][i]); z0 = Math.min(z0, s.p[0][i + 1]); z1 = Math.max(z1, s.p[0][i + 1]); }
    if (x1 > -half && x0 < half && z1 > -half && z0 < half) by.put(s.p, Math.max(x0, -half), Math.max(z0, -half), Math.min(x1, half), Math.min(z1, half));
  }
  const piers = piersOf(plot);
  return (x, z) => by.at(x, z).some((p) => within(p, x, z)) && !piers.some((p) => within(p, x, z));
}

/** How high the water stands over the ground there, and where its top is. */
function over(plot: Plot, x: number, z: number): { deep: number; top: number } | null {
  const S = plot.shore, { half, n, h } = plot.lands[0], i = Math.floor(x + half), j = Math.floor(z + half);
  if (!S || i < 0 || j < 0 || i >= n || j >= n || !S.wet[j * n + i] || !Number.isFinite(S.level[j * n + i])) return null;
  return { deep: S.level[j * n + i] - h[j * n + i], top: S.level[j * n + i] };
}

/** A way that the map leads out over the water, and says nothing of a bridge or a pier: people walk there on something. Such stretches are
 *  cut out of their roads and put up in the air, with a step of the bank at either end. */
export function ashore(roads: Road[], plot: Plot): Road[] {
  if (!plot.shore) return roads;
  const ends = roads.filter((r) => r.up).flatMap((r) => [[r.p[0], r.p[1]], r.p.slice(-2)]), bridged = (x: number, z: number): boolean => ends.some(([a, b]) => Math.hypot(a - x, b - z) < 1);
  return roads.flatMap((r) => {
    if (r.up || r.deep || r.rail) return [r];
    const l = new Line(r.p), m = Math.max(1, Math.round(l.length)), at = (i: number): number => (l.length * i) / m;
    const wet = Array.from({ length: m + 1 }, (_, i) => (over(plot, ...l.at(at(i)))?.deep ?? 0) > 0.35);
    // (a brook that one steps over is none, but where a bridge ends short of its bank the last step goes over water too; and a gap of a few steps between two is no ground)
    for (let a = 0; a <= m; a++) if (wet[a]) { let b = a; while (b < m && wet[b + 1]) b++; if (b - a < 2 && !(!a && bridged(...l.at(0))) && !(b === m && bridged(...l.at(l.length)))) wet.fill(false, a, b + 1); a = b; }
    if (!wet.includes(true)) return [r];
    for (let a = 1; a <= m; a++) if (!wet[a] && wet[a - 1]) { let b = a; while (b <= m && !wet[b]) b++; if (b <= m && b - a < 5) wet.fill(true, a, b); a = b; }
    const out: Road[] = [], piece = (a: number, b: number, up: boolean): void => {
      if (b - a < 0.5) return;
      const p = [...l.at(a)];
      for (let i = 0; i < l.n; i++) if (l.s[i] > a + 0.05 && l.s[i] < b - 0.05) p.push(l.x[i], l.z[i]);
      p.push(...l.at(b));
      out.push({ ...r, p, up, joins: r.joins.filter((q) => q.at >= a && q.at <= b).map((q) => ({ ...q, at: q.at - a })) });
    };
    let from = 0;
    for (let a = 0; a <= m; a++) if (wet[a]) {
      let b = a; while (b < m && wet[b + 1]) b++;
      const s = a ? Math.max(from, at(a) - 1.5) : 0, e = b < m ? Math.min(l.length, at(b) + 1.5) : l.length;
      piece(from, s, false); piece(s, e, true);
      from = e; a = b;
    }
    piece(from, l.length, false);
    return out;
  });
}

/** What lies between two places along a road. */
export function piece(r: Road, l: Line, s: number, e: number): Road {
  const p = [...l.at(s)];
  for (let i = 0; i < l.n; i++) if (l.s[i] > s + 0.05 && l.s[i] < e - 0.05) p.push(l.x[i], l.z[i]);
  p.push(...l.at(e));
  return { ...r, p, joins: r.joins.filter((q) => q.at >= s && q.at <= e).map((q) => ({ ...q, at: q.at - s })) };
}

/** A hiker's path does not run straight down a cliff: the survey and the map lie some metres apart, and it was painted on the rock like a stripe. What falls more
 *  steeply than anyone climbs without a ladder is left out, and so is what is left of the path between two such places. */
export function climbable(roads: Road[], ground: Plot['ground']): Road[] {
  return roads.flatMap((r) => {
    if (r.up || r.deep || r.rail || r.alley || !(['path', 'track', 'bridleway'].includes(r.cls) || (r.cls === 'footway' && r.country))) return [r];
    const l = new Line(r.p), m = Math.round(l.length);
    if (m < 4) return [r];
    const at = (i: number): number => (l.length * i) / m, h = Array.from({ length: m + 1 }, (_, i) => ground(...l.at(at(i)))), sheer = h.map((_, i) => Math.abs(h[Math.min(m, i + 1)] - h[Math.max(0, i - 1)]) > 2.4);
    if (!sheer.includes(true)) return [r];
    const out: Road[] = [];
    for (let a = 0; a <= m; a++) if (!sheer[a]) {
      let b = a; while (b < m && !sheer[b + 1]) b++;
      const s = at(a), e = at(b);
      if (e - s > 10) out.push(piece(r, l, s, e));
      a = b;
    }
    return out;
  });
}

export interface Span { line: Line; /** how far it reaches to its left and to its right */ side: [number, number]; /** another deck lies right beside it there */ open: [boolean, boolean]; road: Road; deck: (s: number) => number; /** its way, if cars go over it */ way: Way | null; wet: boolean }

/** Which pieces said to be up in the air really are: the others are put back on the ground (`up` false), so that they have one. */
export function settle(roads: Road[], plot: Plot, wet: (x: number, z: number) => boolean): void {
  // pieces that follow each other are one bridge
  const ends = new Map<string, Road[]>(), key = (x: number, z: number) => `${Math.round(x * 2)},${Math.round(z * 2)}`, up = roads.filter((r) => r.up);
  for (const r of up) for (const i of [0, r.p.length - 2]) { const k = key(r.p[i], r.p[i + 1]), l = ends.get(k); if (l) l.push(r); else ends.set(k, [r]); }
  const seen = new Set<Road>(), sure = certain(plot);
  for (const r of up) {
    if (seen.has(r)) continue;
    const lot = [r];
    seen.add(r);
    for (let i = 0; i < lot.length; i++) for (const k of [0, lot[i].p.length - 2]) for (const o of ends.get(key(lot[i].p[k], lot[i].p[k + 1])) ?? []) if (!seen.has(o)) { seen.add(o); lot.push(o); }
    let gap = 0, water = false;
    for (const q of lot) { const l = new Line(q.p), a = plot.ground(...l.at(0)), b = plot.ground(...l.at(l.length)); for (let s = 1; s < l.length; s += 2) { const p = l.at(s); gap = Math.max(gap, a + ((b - a) * s) / l.length - plot.ground(p[0], p[1])); water ||= wet(p[0], p[1]); } }
    if (gap < 1.2 && !water && !lot.some((q) => sure(...new Line(q.p).at(new Line(q.p).length / 2)))) for (const q of lot) q.up = false;
  }
}

/** Two one-way roads side by side on a bridge are no wider than leaves room for the other. */
export function slim(roads: Road[]): void {
  const up = roads.filter((r) => r.up && r.one && CARRIAGE.has(r.cls)), lines = new Map(up.map((r) => [r, new Line(r.p)]));
  for (const r of up) {
    const a = lines.get(r)!, m = a.at(a.length / 2), u = a.way(a.length / 2, 3);
    for (const o of up) if (o !== r) { const b = lines.get(o)!, n = b.near(m[0], m[1]), v = b.way(n.s, 3); if (n.s > 1 && n.s < b.length - 1 && Math.abs(u[0] * v[0] + u[1] * v[1]) > 0.97 && n.d > 4 && n.d < (r.w + o.w) / 2 + 1) r.w = Math.min(r.w, +n.d.toFixed(2)); }
  }
}

/** A street along the water is no wider than the bank leaves it: the map knows its middle and the water's edge, and the width was guessed. */
export function shy(roads: Road[], plot: Plot): void {
  if (!plot.shore) return;
  for (const r of roads) if (!r.up && !r.deep && !r.rail && CARRIAGE.has(r.cls)) {
    const l = new Line(r.p), n = Math.max(2, Math.round(l.length / 3)), room: number[] = [], most = r.w / 2 + 0.7;
    for (let i = 0; i < n; i++) {
      const s = ((i + 0.5) / n) * l.length, [x, z] = l.at(s), [u, v] = l.way(s, 2);
      if (over(plot, x, z)) continue; // (a ford, or a brook in its pipe)
      for (const e of [-1, 1]) for (let d = 1; d < most; d += 0.5) if ((over(plot, x - v * d * e, z + u * d * e)?.deep ?? 0) > 0.35) { room.push(d); break; }
    }
    if (room.length < 3) continue; // (nine metres of it: less is where it comes to a bridge)
    room.sort((a, b) => a - b);
    r.w = Math.min(r.w, Math.max(2.6, 2 * (room[Math.floor(room.length * 0.15)] - 0.7)));
  }
}

/** And where it still comes to the brink, for a part of its way, the wall of the quay stands out in the water by as much as the street and somebody beside it need: its
 *  pavement hung down over the wall like a cloth. The map knows a bank to a metre or two at best. */
export function yielding(roads: Road[], plot: Plot): void {
  const S = plot.shore, { half, n, h } = plot.lands[0];
  if (!S?.walls.length) return;
  const by = new Filed<[Road, Line]>(16), cell = (x: number, z: number): number => { const i = Math.floor(x + half), j = Math.floor(z + half); return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i; };
  for (const r of roads) if (!r.up && !r.deep && !r.rail && CARRIAGE.has(r.cls)) {
    const l = new Line(r.p), far = r.w / 2 + 6;
    let a = [Infinity, Infinity, -Infinity, -Infinity];
    for (let s = 0, m = Math.max(1, Math.ceil(l.length / 40)); s <= m; s++) { const [x, z] = l.at((l.length * s) / m), was = a; a = [x, z, x, z]; if (s) by.put([r, l], Math.min(was[0], x) - far, Math.min(was[1], z) - far, Math.max(was[2], x) + far, Math.max(was[3], z) + far); }
  }
  for (const w of S.walls) {
    const m = w.p.length, unit = w.n.map(([u, v]) => { const l = Math.hypot(u, v) || 1; return [u / l, v / l]; });
    const ask = w.p.map(([x, z], i) => {
      const [u, v] = unit[i];
      let most = 0;
      for (const [r, l] of by.at(x, z)) {
        const q = l.near(x, z), way = l.way(q.s, 3), mid = l.at(q.s), in_ = (mid[0] - x) * u + (mid[1] - z) * v;
        // (one that leads over the water, or ends at it, needs a bridge and no broader bank)
        if (q.s < 1 || q.s > l.length - 1 || Math.abs(way[0] * u + way[1] * v) > 0.5 || in_ < 0.5 || S.wet[cell(...mid)]) continue;
        most = Math.max(most, r.w / 2 + (/^(service|track|unknown)$/.test(r.cls) || r.country ? 1.6 : 2.6) - in_);
      }
      if (most < 0.15) return 0;
      let wide = 1; while (wide < 12) { const o = cell(x - u * wide, z - v * wide); if (o < 0 || (!S.wet[o] && wide > 1.5)) break; wide++; }
      return Math.min(most, 3, wide * 0.3);
    });
    if (!ask.some((v) => v > 0.15)) continue;
    const out = ask.map((_, i) => { let s = 0, c = 0; for (let k = -3; k <= 3; k++) { let b = 0; for (let e = -3; e <= 3; e++) b = Math.max(b, ask[i + k + e] ?? 0); if (ask[i + k] !== undefined) { s += b; c++; } } return s / c; });
    for (let i = 0; i < m; i++) for (let f = 0; f < 1; f += 0.25) {
      const j = Math.min(m - 1, i + 1), at = (k: number, t: number): [number, number] => [w.p[k][0] - unit[k][0] * t, w.p[k][1] - unit[k][1] * t], top = w.top[i] * (1 - f) + w.top[j] * f;
      for (let t = -1.5; t < 1; t += 0.125) { const g = Math.max(0, t), a = at(i, t < 0 ? t : g * out[i]), b = at(j, t < 0 ? t : g * out[j]), o = cell(a[0] * (1 - f) + b[0] * f, a[1] * (1 - f) + b[1] * f); if (o >= 0 && S.wet[o] && Math.max(out[i], out[j]) > 0.15) { S.wet[o] = 0; h[o] = top; if (S.firm) S.firm[o] = 1; } }
    }
    w.p = w.p.map(([x, z], i) => [x - unit[i][0] * out[i], z - unit[i][1] * out[i]]);
  }
}

/** Heights of the decks: from bank to bank, with room below for what goes under. */
export function spans(ways: Way[], walks: Road[], ground: Way[], plot: Plot, wet: (x: number, z: number) => boolean): Span[] {
  const all: { line: Line; side: [number, number]; open: [boolean, boolean]; with: number; road: Road; way: Way | null; y: [number, number]; at: [string, string]; bump: number; wet: boolean }[] = [], key = (p: [number, number]) => `${Math.round(p[0])},${Math.round(p[1])}`;
  for (const q of ways) all.push({ line: q.line, side: [q.half + (q.town ? 1.7 : 0.6), q.half + (q.town ? 1.7 : 0.6)], open: [false, false], with: -1, road: q.roads[0].r, way: q, y: [0, 0], at: ['', ''], bump: 0, wet: false });
  for (const r of walks) { const line = new Line(r.p); all.push({ line, side: [Math.max(1, r.w / 2), Math.max(1, r.w / 2)], open: [false, false], with: -1, road: r, way: null, y: [0, 0], at: ['', ''], bump: 0, wet: false }); }
  // what runs beside a road on the same bridge: its pavement, or the road the other way
  all.forEach((a, i) => {
    for (let j = 0; j < all.length && a.with < 0; j++) {
      const b = all[j];
      if (i === j || !b.way || b.with >= 0 || (a.way && j > i)) continue;
      let t = 0, ok = true, n = 0;
      for (const f of [0.1, 0.3, 0.5, 0.7, 0.9]) { const [x, z] = a.line.at(a.line.length * f), v = b.line.near(x, z); if (v.s < 0.5 || v.s > b.line.length - 0.5) { n++; continue; } if (v.d > b.way.half + (a.way ? a.way.half + 1.2 : 4)) ok = false; t += v.t / 5; }
      if (!ok || n > 2) continue;
      a.with = j;
      const k = t > 0 ? 1 : 0;
      if (!a.way) { b.side[k] = Math.max(b.side[k], Math.abs(t) * 5 / (5 - n) + a.side[0]); continue; }
      const d = (Math.abs(t) * 5) / (5 - n), u = a.line.way(a.line.length / 2, 3), v = b.line.way(b.line.near(...a.line.at(a.line.length / 2)).s, 3), mine = u[0] * v[0] + u[1] * v[1] > 0 ? 1 - k : k;
      b.side[k] = d - a.way.half; b.open[k] = true;
      if (b.side[k] < b.way.half) b.side[k] = b.way.half;
      a.side[mine] = a.way.half; a.open[mine] = true;
    }
  });
  // (the end of a landing stage stands over the water, not on its bed)
  const clear = (x: number, z: number): number => { const w = over(plot, x, z); return w && w.deep > 0.35 ? w.top + 1.1 : -Infinity; };
  // an end that only other decks share hangs between them
  const nodes = new Map<string, { y: number; fast: boolean; of: { b: string; l: number }[]; x: number; z: number }>();
  for (const a of all) {
    const p = [a.line.at(0), a.line.at(a.line.length)] as const;
    a.at = [key(p[0]), key(p[1])];
    p.forEach(([x, z], i) => { const w = a.line.way(i ? a.line.length : 0, 1), d = i ? 1 : -1, out = [2, 5, 9].map((e) => plot.ground(x + w[0] * e * d, z + w[1] * e * d)).sort((p, q) => p - q)[1], k = a.at[i], own = plot.ground(x, z), room = !a.way && plot.ground(...a.line.at(a.line.length / 2)) < own - 12 ? 25 : 6 /* (over a gorge the map's line may begin well below the brink: one end of the Marienbrücke hung 19 m lower than the other) */, v = nodes.get(k) ?? { y: Math.max(clear(x, z), own, Math.min(out, own + room)), fast: true, of: [], x, z }; v.of.push({ b: a.at[1 - i], l: Math.max(a.line.length, 1) }); nodes.set(k, v); });
  }
  // (a great bridge lies as high as it was built, wherever the edge of the copy cuts it: made.ts)
  const built = new Map<string, number>();
  if (plot.roadway) for (const [k, v] of nodes) { const y = plot.roadway(v.x, v.z); if (y !== null && plot.ground(v.x, v.z) < y - 6) { v.y = y; built.set(k, y); } }
  const lands = new Set<string>();
  for (const q of ground) for (const s of [0, q.line.length]) lands.add(key(q.line.at(s)));
  for (const [k, v] of nodes) v.fast = built.has(k) || v.of.length < 2 || lands.has(k) || (Math.max(Math.abs(v.x), Math.abs(v.z)) > 508 && !wet(v.x, v.z));
  for (let i = 0; i < 60; i++) for (const v of nodes.values()) if (!v.fast) { let a = 0, b = 0; for (const o of v.of) { a += nodes.get(o.b)!.y / o.l; b += 1 / o.l; } v.y = a / b; }
  // the highest water each goes over, where that is more than a brook: neither of its ends lies lower than somebody could step on it with dry feet
  const tops = all.map((a) => { const t: number[] = []; for (let s = 1; s < a.line.length; s += 2) { const w = over(plot, ...a.line.at(s)); if (w && w.deep > 0.35) t.push(w.top); } return t.length > 2 ? Math.max(...t) : null; }), lifted = new Set<string>();
  all.forEach((a, i) => { const t = tops[i]; if (t !== null) for (const k of a.at) { const v = nodes.get(k)!; if (!built.has(k) && v.y < t + 0.8) { v.y = t + 0.8; lifted.add(k); } } });
  const got: Span[] = all.map((a, i) => {
    const L = a.line.length, y0 = nodes.get(a.at[0])!.y, y1 = nodes.get(a.at[1])!.y;
    const high = plot.roadway && (built.has(a.at[0]) || built.has(a.at[1])) ? (s: number): number | null => plot.roadway!(...a.line.at(s)) : null, m = high?.(L / 2);
    if (high && m !== null && m !== undefined) { // (and comes down to its ends where those lie lower)
      const h = (s: number): number => high(s) ?? m, d0 = y0 - h(0), d1 = y1 - h(L), k = Math.min(60, L / 2);
      return { line: a.line, side: a.side, open: a.open, road: a.road, way: a.way, wet: true, deck: (s) => h(s) + d0 * Math.max(0, 1 - s / k) + d1 * Math.max(0, 1 - (L - s) / k) };
    }
    let bump = 0;
    const mason = !!a.way && L < 60 && masoned(plot, a.road);
    for (let s = 2; s < L - 2; s += 2) {
      const [x, z] = a.line.at(s), u = s / L, g = plot.ground(x, z), w = wet(x, z), under = ground.some((q) => BIG.has(q.cls) && q.line.near(x, z).d < q.half && Math.min(s, L - s) > q.half + 4 /* (else it comes down beside it) */);
      a.wet ||= w;
      if (!under && !w && (u < 0.12 || u > 0.88)) continue; // the bank itself
      if (w && !under && Math.min(s, L - s) < Math.min(8, L * 0.2)) continue; // (nor is what laps at it)
      const free = under ? g + 5.2 : w ? tops[i] === null ? g + 1.6 : tops[i]! + 0.6 + (a.way ? 1.9 : 0.8) * Math.min(1, 4 * u * (1 - u)) : g + 0.15;
      bump = Math.max(bump, (free - (y0 + (y1 - y0) * u)) / (4 * u * (1 - u)));
    }
    bump = Math.min(Math.max(bump, 0.004 * L), Math.max(mason ? Math.min(0.7, 0.035 * L) : 0, 0.5, 0.025 * L)); // nobody drives over a hump
    return { line: a.line, side: a.side, open: a.open, road: a.road, way: a.way, wet: a.wet, deck: (s) => { const u = Math.min(1, Math.max(0, s / L)); return y0 + (y1 - y0) * u + bump * 4 * u * (1 - u); } };
  });
  all.forEach((a, i) => { if (a.with >= 0) { const o = got[a.with], l = got[i].line; got[i].deck = (s) => o.deck(o.line.near(...l.at(s)).s) + (a.way ? 0 : 0.13); } });
  // the ground is brought up to where a bridge begins
  const { h, n, cell, half } = plot.lands[0];
  got.forEach((b, i) => { if (all[i].with < 0) for (const [s, d, k] of [[0, -1, all[i].at[0]], [b.line.length, 1, all[i].at[1]]] as const) {
    if (!b.way && !(lifted.has(k) && lands.has(k))) continue;
    const [x, z] = b.line.at(s), w = b.line.way(s, 1), y = b.deck(s), far = Math.max(...b.side) + 1;
    for (let j = Math.max(0, Math.floor((z - 18 + half) / cell)); j <= Math.min(n - 1, Math.floor((z + 18 + half) / cell)); j++) for (let c = Math.max(0, Math.floor((x - 18 + half) / cell)); c <= Math.min(n - 1, Math.floor((x + 18 + half) / cell)); c++) {
      const ox = (c + 0.5) * cell - half - x, oz = (j + 0.5) * cell - half - z, e = (ox * w[0] + oz * w[1]) * d, t = Math.abs(oz * w[0] - ox * w[1]);
      if (e < -0.6 || e > 14 || t > far + 1.5) continue;
      const k = Math.min(1, (far + 1.5 - t) / 1.5) * Math.min(1, (14 - e) / 6), o = j * n + c;
      if (h[o] < y - 0.03) h[o] += (y - 0.03 - h[o]) * k;
    }
  } });
  return got.filter((_, i) => all[i].way || all[i].with < 0 || ((got[i].side = [0, 0]), true));
}

/** Their bodies, and what world.json says of them. */
export function decks(all: Span[], plot: Plot, field: Field, more?: (draw: Quad) => void): { doc: Pick<WorldDoc, 'decks' | 'bridges'>; files: Files; boats: number } {
  const P: number[] = [], N: number[] = [], C: number[] = [], W: number[] = [], S_: number[] = [], Z: number[] = [], T: number[][] = [], out: NonNullable<WorldDoc['decks']> = [], grey = [0.36, 0.35, 0.325].map((v) => Math.round(Math.sqrt(v) * 255));
  const quad: Quad = (p, water, stuff = 2, tone = grey, size = 0, nor) => {
    const [a, b, c, d] = p, u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [d[0] - b[0], d[1] - b[1], d[2] - b[2]], m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(m[0], m[1], m[2]);
    if (l < 1e-6) return;
    const o = P.length / 3;
    for (const [k, q] of p.entries()) { P.push(...q); N.push(...(nor?.[k] ?? m.map((e) => e / l)).map((e) => Math.round(e * 127))); C.push(...tone); W.push(water); S_.push(stuff); Z.push(size); }
    T.push([o, o + 1, o + 2], [o, o + 2, o + 3]);
  };
  const roofed = (plot.map.building ?? []).filter((q) => q.kind === 3 && q.p[0]?.length >= 8 && q.props.is_underground !== true).map((q) => { const r = q.p[0]; let a = Infinity, c = -Infinity, e = Infinity, f = -Infinity; for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); c = Math.max(c, r[i]); e = Math.min(e, r[i + 1]); f = Math.max(f, r[i + 1]); } return { r, a, c, e, f }; });
  const inside = (b: Span): boolean => [0.1, 0.3, 0.5, 0.7, 0.9].filter((f) => { const [x, z] = b.line.at(b.line.length * f); return roofed.some((q) => x > q.a && x < q.c && z > q.e && z < q.f && within([q.r], x, z)); }).length > 2;
  const kinds = kindsOf(all, plot), under = (x: number, z: number): { low: number; water: number | null } => { const w = over(plot, x, z); return { low: plot.ground(x, z), water: w && w.deep > 0.2 ? w.top : null }; };
  for (const [i, b] of all.entries()) {
    if (!b.side[0]) continue; // the pavement of a road that has it
    if (!b.way && b.wet && inside(b)) continue; // (the ways over a bridge that is a building, houses-spans.ts: they ran through the Rialto's arch at the height of the water)
    // what the map says it is; a street over a canal is left to roads-arches.ts, which knows those better
    const kind = kinds[i], as = kind && !(kind.as === 'arches' && vaults(b, plot)) ? raise(kind, b, plot, quad, under) : null;
    if (as) b.side = as;
    const L = b.line.length, n = Math.max(1, Math.ceil(L / 6)), S = [...Array.from({ length: n + 1 }, (_, i) => (L * i) / n), ...b.line.s.subarray(1, b.line.n - 1)].sort((p, q) => p - q).filter((v, i, l) => !i || v - l[i - 1] > 0.2), [hl, hr] = b.side, thick = b.way ? Math.min(1.5, Math.max(0.55, L / 26)) : 0.35, foot = -1e4, road = b.way?.half ?? 0, lip = 0.13, rail = 0.95, wide = 0.22, vault = as ? null : vaults(b, plot), mid = (hr - hl) / 2, half = (hl + hr) / 2;
    if (!as) {
      // across it, from the left hand to the right: the outer face of one parapet and so on, and home along its underside; each a face from one corner to the next
      // (a bridge of brick or stone has a body of its own, roads-arches.ts: here only what one goes on, between its parapets)
      const edge = (h: number, open: boolean): [number, number][] => (vault ? [[h, 0], ...(open ? [] : [[h - 0.3, 0], [h - 0.3, lip], ...(h - road > 0.7 ? [[road, lip], [road, 0]] : [[h - 0.3, 0]])] as [number, number][])] : open || !b.way ? [[h, -thick], [h, 0]] : [[h, -thick], [h, rail], [h - wide, rail], [h - wide, lip], ...(b.way && h - road > 0.7 ? [[road, lip], [road, 0]] as [number, number][] : [[h - wide, 0]] as [number, number][])]);
      const ring: [number, number][] = [...edge(hl, b.open[0]).map(([t, y]): [number, number] => [-t, y]), ...edge(hr, b.open[1]).reverse(), [mid + half * 0.55, -thick - 0.25], [mid - half * 0.55, -thick - 0.25]];
      const at = (s: number, [t, y]: [number, number]): number[] => { const p = b.line.at(s, t); return [p[0], b.deck(s) + y, p[1]]; };
      const rim = vault ? ring.length - 3 : ring.length, own: [number?, number[]?, number?] = vault ? [1, grey.map((v) => Math.round(v * 0.9)), 20] : [];
      for (let i = 0; i + 1 < S.length; i++) ring.forEach((a, j) => { if (j >= rim) return; const c = ring[(j + 1) % ring.length]; quad([at(S[i], a), at(S[i], c), at(S[i + 1], c), at(S[i + 1], a)], foot, ...own); });
      // (over a path there is no wall of concrete but a rail)
      if (!b.way && L > 1) for (const [i, t] of [-hl + 0.06, hr - 0.06].entries()) if (!b.open[i]) rails(b, t, facing(quad), 0);
      if (vault) arched(b, vault, plot, quad);
      else for (const [s, turn] of [[0, 1], [L, -1]] as const) { const f = [[-hl, 0], [hr, 0], [hr, -thick], [-hl, -thick]].map((q) => at(s, q as [number, number])); quad(turn > 0 ? f : f.reverse(), foot); }
      // legs, where nobody drives
      const k = vault ? 0 : Math.floor(L / 27);
      for (let i = 1; i <= k; i++) {
        let s = (L * i) / (k + 1);
        const free = (v: number): boolean => { const p = b.line.at(v); return field.read(p[0], p[1]) > 1.2; };
        if (!free(s)) { const o = [3, -3, 6, -6, 9, -9].find((d) => s + d > 4 && s + d < L - 4 && free(s + d)); if (o === undefined) continue; s += o; }
        const top = b.deck(s) - thick, [x, z] = b.line.at(s), low = Math.min(plot.ground(x, z), top) - 2.5;
        if (top - low < 4) continue;
        const w = half * 0.6, e = b.way ? 0.6 : 0.3, c = [[-e, -w], [e, -w], [e, w], [-e, w]].map(([d, t]) => { const q = b.line.at(s + d, mid + t); return q; }), water = b.wet && plot.sea > low ? plot.sea : foot;
        for (let j = 0; j < 4; j++) { const p = c[j], q = c[(j + 1) % 4]; quad([[p[0], low, p[1]], [p[0], top, p[1]], [q[0], top, q[1]], [q[0], low, q[1]]], water); }
      }
    }
    const p: number[] = [];
    for (const s of S) { const [x, z] = b.line.at(s, mid); p.push(+x.toFixed(2), +b.deck(s).toFixed(2), +z.toFixed(2), +half.toFixed(2)); }
    out.push({ p, road: b.way ? [+(-road - mid).toFixed(2), +(road - mid).toFixed(2)] : null, strips: b.way ? b.way.x.map(([a, z, use, d]) => [+(a - mid).toFixed(2), +(z - mid).toFixed(2), 0, use, d >= 0 ? 1 : 0, d <= 0 ? 1 : 0]) : [[+(-half + 0.15).toFixed(2), +(half - 0.15).toFixed(2), 0, 'foot', 1, 1]] });
  }
  more?.(quad);
  const bridged = (x: number, z: number): boolean => all.some((b) => b.line.near(x, z).d < Math.max(...b.side) + 0.6);
  quays(plot, quad, bridged, (x, z) => field.read(x, z) < 0.6);
  const moored = boats(plot, quad, bridged);
  if (!P.length) return { doc: {}, files: {}, boats: 0 };
  // drawn in squares of the plan
  const by = new Map<string, number[][]>();
  for (const t of T) { const k = `${Math.floor(P[t[0] * 3] / 480)},${Math.floor(P[t[0] * 3 + 2] / 480)}`, l = by.get(k); if (l) l.push(t); else by.set(k, [t]); }
  const index: number[] = [], spans_: number[] = [], n = P.length / 3;
  for (const l of by.values()) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], first = index.length;
    for (const t of l) for (const v of t) { index.push(v); for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], P[v * 3 + c]); hi[c] = Math.max(hi[c], P[v * 3 + c]); } }
    spans_.push(first, index.length - first, ...lo, ...hi);
  }
  return {
    boats: moored,
    doc: { decks: out, bridges: { mesh: { vertices: n, position: 'br_position.gzb', normal: 'br_normal.gzb', stuff: 'br_stuff.gzb', colour: 'br_colour.gzb', size: 'br_size.gzb', water: 'br_water.gzb', index: 'br_index.gzb', spans: 'br_spans.gzb' }, tide: 0.4 } },
    files: { 'br_position.gzb': new Float32Array(P), 'br_normal.gzb': new Int8Array(N), 'br_stuff.gzb': new Uint8Array(S_), 'br_colour.gzb': new Uint8Array(C), 'br_size.gzb': new Uint8Array(Z), 'br_water.gzb': new Float32Array(W), 'br_index.gzb': new Uint32Array(index), 'br_spans.gzb': new Float32Array(spans_) },
  };
}
