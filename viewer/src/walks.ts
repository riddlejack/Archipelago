// Where people walk: the footways the map has, and pavements beside the streets where it has none.
import type { WorldDoc } from './load';
import { ASPHALT, PAVING, along, beside, lengthOf, nearestOn, pathOf, weave, Cells, type At, type Built, type Cross, type Ground, type Path, type Road, type Roads } from './roads';

export interface Walk extends Path {
  id: number; a: number; b: number; c: string;
  /** how far either side of its middle people spread */
  half: number;
  /** people for each 100 m at the busiest hour */
  busy: number;
  /** stretches that lie on a carriageway */
  over: { s0: number; s1: number; cross: Cross }[];
  /** it runs over a bridge */
  deck: boolean;
  /** how far to its two sides one can go before a wall, less a shoulder: two numbers for every metre along it, the first below the second */
  free: Float32Array;
}
export interface Corner { x: number; z: number; walks: Walk[] }

const FOOT = new Set(['footway', 'pedestrian', 'path', 'steps', 'living_street', 'track', 'bridleway']);
const HALF: Record<string, number> = { footway: 0.75, pedestrian: 2.4, path: 0.45, steps: 0.7, living_street: 1.8, track: 0.9, bridleway: 0.6, pavement: 0.8 };
const BESIDE = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'trunk']);

export class Walks {
  readonly walks: Walk[] = [];
  readonly corners: Corner[] = [];

  constructor(doc: WorldDoc, roads: Roads, ground: Ground, readonly built: Built) {
    const src = doc.streets.filter((s) => FOOT.has(s.c));
    const lines = src.map((s) => { const q: number[] = []; for (let i = 0; i < s.p.length; i += 3) q.push(s.p[i], s.p[i + 2]); return q; }), names = src.map((s) => s.c), up = src.map((s) => !!s.b), halves = new Map<number, number>();

    // a footway drawn closer to the road's middle than its kerb is moved out to the pavement; what crosses the road is not
    const p0: At = { x: 0, z: 0, dx: 0, dz: 0 };
    lines.forEach((p, l) => {
      if (names[l] !== 'footway' && names[l] !== 'path') return;
      const q = pathOf(p, 4), m: number[] = [];
      for (let i = 0; i < q.n; i++) {
        let x = q.x[i], z = q.z[i];
        const b = roads.beside(x, z, 9);
        if (b && b.road.rank && b.road.deck === up[l] && b.d > b.road.w * 0.28 && b.d < b.road.w / 2 + 0.7) {
          along(b.road.line, b.s, p0);
          const o = Math.min(b.road.w / 2 + 0.8, b.road.walls - 0.6);
          if (o > b.d) { x = p0.x - p0.dz * o * b.side; z = p0.z + p0.dx * o * b.side; }
        }
        m.push(x, z);
      }
      lines[l] = m;
    });

    // pavements either side of a street, unless the map already has one there; their ends meet round each corner and across each arm
    const mapped = new Cells<{ x: number; z: number; dx: number; dz: number }>(8);
    lines.forEach((p, l) => {
      if (names[l] === 'living_street' || names[l] === 'track') return;
      for (let i = 2; i < p.length; i += 2) {
        const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], d = Math.hypot(dx, dz) || 1;
        for (let t = 0; t <= d; t += 4) mapped.add(p[i - 2] + (dx * t) / d, p[i - 1] + (dz * t) / d, { x: p[i - 2] + (dx * t) / d, z: p[i - 1] + (dz * t) / d, dx: dx / d, dz: dz / d });
      }
    });
    roads.cuts();
    const ends = new Map<string, [number, number]>(), at: At = { x: 0, z: 0, dx: 0, dz: 0 };
    for (const r of roads.roads) for (const side of [1, -1] as const) {
      if (!BESIDE.has(r.c)) continue;
      const na = roads.nodes[r.a].arms.find((a) => a.road === r && a.end === 0)!, nb = roads.nodes[r.b].arms.find((a) => a.road === r && a.end === 1)!;
      const s0 = Math.max(0.5, na.cut), s1 = r.line.len - Math.max(0.5, nb.cut);
      if (s1 - s0 < 6) continue;
      // a lane too narrow for pavements is walked down the middle
      const lane = r.walls < 1.9, room = Math.min(r.walls - 0.3, r.w / 2 + 2.5), strip = [Math.min(r.w / 2 + 0.85, r.w / 2 + 0.25 + Math.max(0, room - r.w / 2 - 0.25) * 0.3), room];
      if (lane && side < 0) continue;
      const p = beside(r.line, s0, s1, lane ? 0 : (side * (strip[0] + strip[1])) / 2);
      let has = 0, paved = 0, clear = 0, n = 0;
      for (let s = 0; s <= p.len; s += 4) {
        along(p, s, at);
        n++;
        let near = false;
        mapped.near(at.x, at.z, 5, (m) => { if (Math.hypot(m.x - at.x, m.z - at.z) < 5 && Math.abs(m.dx * at.dx + m.dz * at.dz) > 0.8) near = true; });
        if (near) has++;
        const c = ground.classAt(at.x, at.z);
        if (c === PAVING || (r.deck && roads.decks.paved(at.x, at.z)) || (c === ASPHALT && r.w < r.drawn)) paved++;
        // the strip between the halves of a divided road is nobody's pavement
        const o = roads.beside(at.x, at.z, 14);
        if (o && o.road !== r && o.d < o.road.w / 2 + 4 && o.s > 6 && o.s < o.road.line.len - 6) has++;
        if (!built.solid(at.x, at.z)) clear++;
      }
      if (has > n * 0.4 || paved < n * 0.6 || clear < n * 0.85) continue;
      const q: number[] = [];
      for (let i = 0; i < p.n; i += 3) q.push(p.x[i], p.z[i]);
      q.push(p.x[p.n - 1], p.z[p.n - 1]);
      halves.set(lines.length, lane ? 0.4 : Math.max(0.05, Math.min(0.8, (strip[1] - strip[0]) / 2 - 0.15)));
      up[lines.length] = r.deck;
      lines.push(q);
      names.push('pavement');
      for (const e of lane ? [1, -1] : [side]) {
        ends.set(`${r.id}:0:${e}`, [q[0], q[1]]);
        ends.set(`${r.id}:1:${e}`, [q[q.length - 2], q[q.length - 1]]);
      }
    }
    for (const n of roads.nodes) {
      if (n.arms.length < 2) continue;
      const round = [...n.arms].sort((a, b) => Math.atan2(a.dz, a.dx) - Math.atan2(b.dz, b.dx));
      round.forEach((a, i) => {
        // seen from the junction an arm's own right hand is its line's right only at the line's start
        const side = (arm: typeof a, right: 1 | -1): [number, number] | undefined => ends.get(`${arm.road.id}:${arm.end}:${arm.end ? -right : right}`);
        const b = round[(i + 1) % round.length], e = side(a, 1), f = side(b, -1);
        if (e && f && a !== b) {
          // round the corner of the two kerbs, not across it
          const D = a.dx * b.dz - a.dz * b.dx, u = Math.abs(D) > 0.3 ? ((f[0] - e[0]) * b.dz - (f[1] - e[1]) * b.dx) / D : 0, k = [e[0] + a.dx * u, e[1] + a.dz * u];
          const bent = Math.abs(D) > 0.3 && u < 0 && u > -30;
          lines.push(bent ? [...e, e[0] + (k[0] - e[0]) * 0.8, e[1] + (k[1] - e[1]) * 0.8, f[0] + (k[0] - f[0]) * 0.8, f[1] + (k[1] - f[1]) * 0.8, ...f] : [...e, ...f]);
          names.push('pavement');
        }
        const l = side(a, -1);
        if (e && l && n.arms.length > 2 && a.road.walls >= 1.9) { lines.push([...e, ...l]); names.push('pavement'); }
      });
      // a pavement the map stops drawing is taken up by ours
      for (const a of n.arms) for (const s of [1, -1]) {
        const e = ends.get(`${a.road.id}:${a.end}:${s}`);
        if (!e) continue;
        let best: { x: number; z: number } | null = null, bd = 9;
        mapped.near(e[0], e[1], 9, (m) => { const d = Math.hypot(m.x - e[0], m.z - e[1]); if (d < bd) { bd = d; best = m; } });
        if (best) { lines.push([...e, (best as At).x, (best as At).z]); names.push('pavement'); }
      }
    }

    const { strands, nodes } = weave(lines, 0.9, up);
    this.corners = nodes.map((n) => ({ x: n.x, z: n.z, walks: [] }));
    for (const s of strands) {
      if (lengthOf(s.p) < 0.3) continue;
      const c = names[s.from], path = pathOf(s.p, 1), w: Walk = { ...path, id: this.walks.length, a: s.a, b: s.b, c, half: halves.get(s.from) ?? HALF[c] ?? 0.7, busy: 0, over: [], deck: !!up[s.from], free: new Float32Array(0) };
      this.walks.push(w);
      this.corners[s.a].walks.push(w);
      this.corners[s.b].walks.push(w);
      this.across(w, roads);
      this.life(w);
      this.between(w);
    }
  }

  private across(w: Walk, roads: Roads): void {
    const at: At = { x: 0, z: 0, dx: 0, dz: 0 }, r0: At = { x: 0, z: 0, dx: 0, dz: 0 };
    let on: Road | null = null, s0 = 0, mid = 0, low = 0;
    const close = (s1: number): void => {
      if (on && low < on.w * 0.3 && s1 - s0 < 45) w.over.push({ s0, s1, cross: roads.addCross(on, mid, w.c === 'pavement') });
      on = null;
    };
    for (let s = 0; ; s = Math.min(w.len, s + 0.5)) {
      along(w, s, at);
      let best: Road | null = null, bs = 0, bd = 1e9;
      roads.find.near(at.x, at.z, 9, (f) => { const d = Math.hypot(f.x - at.x, f.z - at.z) / f.road.w; if (d < bd) { bd = d; best = f.road; } });
      if (best && (best as Road).deck === w.deck && (best as Road).c !== 'service' && (best as Road).c !== 'living_street') {
        const b = best as Road, q = nearestOn(b.line, at.x, at.z);
        along(b.line, q.s, r0);
        bs = q.s;
        const inside = q.d < b.w / 2 + 0.1 && q.s > 0.1 && q.s < b.line.len - 0.1 && Math.abs(r0.dx * at.dx + r0.dz * at.dz) < 0.8;
        if (inside && on !== b) { close(s); on = b; s0 = s; mid = bs; low = q.d; } else if (inside) { if (q.d < low) { low = q.d; mid = bs; } } else close(s);
      } else close(s);
      if (s >= w.len) break;
    }
    close(w.len);
  }

  /** The map draws many a pavement hard against the houses: people keep to the side of it that is free. */
  private between(w: Walk): void {
    const n = Math.ceil(w.len) + 1, f = (w.free = new Float32Array(n * 2)), at: At = { x: 0, z: 0, dx: 0, dz: 0 }, most = w.half + 0.9, STEP = 0.25, K = Math.ceil(most / STEP);
    for (let i = 0; i < n; i++) {
      f[i * 2] = -99; f[i * 2 + 1] = 99;
      if (w.deck) continue;
      along(w, Math.min(i, w.len), at);
      const open = (k: number): boolean => !this.built.solid(at.x - at.dz * k * STEP, at.z + at.dx * k * STEP);
      // from the free spot nearest its middle outward both ways
      let m = 0;
      while (m <= K && !open(m) && !open(-m)) m++;
      if (m > K) continue;
      if (!open(m)) m = -m;
      let a = m, b = m;
      while (a > -K && open(a - 1)) a--;
      while (b < K && open(b + 1)) b++;
      const lo = a > -K ? a * STEP + 0.2 : -99, hi = b < K ? b * STEP - 0.2 : 99;
      if (lo > hi) f[i * 2] = f[i * 2 + 1] = (lo + hi) / 2; else { f[i * 2] = lo; f[i * 2 + 1] = hi; }
    }
  }

  /** How many people use it: by what it is, what stands round it and what there is to buy. */
  private life(w: Walk): void {
    const at = along(w, w.len / 2, { x: 0, z: 0, dx: 0, dz: 0 }), town = Math.min(1, this.built.density(at.x, at.z) / 0.35), shops = this.built.shops(at.x, at.z);
    const wild = town < 0.015;
    const k = w.c === 'pedestrian' ? 7 : w.c === 'footway' || w.c === 'pavement' ? 2.6 : w.c === 'steps' || w.c === 'living_street' ? 1.6 : 0.8;
    w.busy = wild ? (w.c === 'track' || w.c === 'bridleway' ? 0 : 0.02) : k * (0.12 + town * 0.7 + town * town * 0.6) * (1 + 2.2 * shops);
  }
}
