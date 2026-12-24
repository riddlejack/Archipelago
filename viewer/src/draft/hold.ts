// WALLS THAT HOLD A STREET ON ITS HILL. A street across a steep slope lies level from side to side on a shelf that somebody cut: above it a
// wall holds the hill back, below it another carries the street, with a parapet to keep the cars on it. Surveys from afar see neither, only
// the slope. Here the map says where the streets are, the ground how steep it is, and a house that stands there is a wall already.
import type { Land, Plot } from './plot';
import { builtOf, facing, type Quad } from './quays';
import type { Field } from './roads-field';
import { Files, type Houses, type Side, type Way } from './roads-net';

/** A wall along a way: its points in the order one drives, the way out from the street at each, the street's height there and the ground's beyond. */
export interface Hold { p: [number, number][]; out: [number, number][]; road: number[]; far: number[]; up: boolean; /** a terrace before shops: how far it stands back from the pavement, and between which points steps go up to it */ back?: number; steps?: number[] }

const STEP = 2.5, STONE = 1, CONCRETE = 2, MOST = 5.5, BACK = 2.2, FEW = 0.8, MANY = 2.2, PLASTER = [176, 161, 133]; // (the last: what such a wall is rendered in south of the Mediterranean, coded as quays.ts codes its colors)

/** Finds them, once the streets lie level, and makes the ground stand up behind them and fall away below. `was`: the ground before; `driven`: whether
 *  these are the ways of `field`, and no walks. */
export function shelves(plot: Plot, ways: readonly Way[], field: Field, houses: Houses, was: Float32Array, driven: boolean): Hold[] {
  const land = plot.lands[0], { h, n, cell, half } = land, out: Hold[] = [], wet = plot.shore?.wet, old: Land = { ...land, h: was };
  const cellOf = (x: number, z: number): number => { const i = Math.floor((x + half) / cell), j = Math.floor((z + half) / cell); return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i; };
  const read = (l: Land, x: number, z: number): number => { const u = Math.min(n - 1.001, Math.max(0, (x + half) / cell - 0.5)), v = Math.min(n - 1.001, Math.max(0, (z + half) / cell - 0.5)), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, o = j * n + i; return (l.h[o] * (1 - f) + l.h[o + 1] * f) * (1 - g) + (l.h[o + n] * (1 - f) + l.h[o + n + 1] * f) * g; };
  /** Between which of a terrace's points one goes up: before its shops, or in the middle of a long one that has none. */
  const flights = (all: { x: number; z: number; ox: number; oz: number }[]): number[] => {
    const to = new Set<number>(), put = (i: number): void => { if (i > 0 && i + 2 < all.length && ![...to].some((k) => Math.abs(k - i) < 4)) to.add(i); };
    all.forEach((g, i) => { if (i + 1 < all.length && open(g.x + g.ox * 6, g.z + g.oz * 6) && trades.near(g.x, g.z, 13).some((t) => Math.abs((t[0] - g.x) * g.oz - (t[1] - g.z) * g.ox) < STEP)) put(i); });
    for (let i = Math.min(2, all.length >> 1); i < all.length; i += 9) put(i);
    return [...to];
  };
  const strips: { w: Hold; edge: number[] }[] = [], trades = new Files<ArrayLike<number>>(16);
  // (before a shop nobody walls off the pavement over a step or two: its forecourt climbs to the door)
  for (const q of plot.map.place ?? []) if (q.kind === 1) trades.put(q.p[0], q.p[0][0], q.p[0][1]);
  const open = (x: number, z: number): boolean => trades.near(x, z, 13).some((q) => (q[0] - x) ** 2 + (q[1] - z) ** 2 < 170);
  const terrace = (cx: number, cz: number, ox: number, oz: number, e: number, me: number): { x: number; z: number; ox: number; oz: number; road: number; far: number } | null => {
    const x = cx + ox * (e + BACK), z = cz + oz * (e + BACK), free = houses.ray(cx, cz, ox, oz, e + 26);
    if (Math.max(Math.abs(x), Math.abs(z)) > half - 12 || free < e + BACK + 2 || !(free < Infinity || open(x + ox * 6, z + oz * 6))) return null;
    for (const t of [1.2, BACK + 1, BACK + 3]) { const c = cellOf(cx + ox * (e + t), cz + oz * (e + t)); if (c < 0 || wet?.[c]) return null; const d = field.read(cx + ox * (e + t), cz + oz * (e + t)); if (d < 1 || (field.who >= 0 && field.who !== me && d < 2.4)) return null; }
    const road = read(land, cx + ox * (e - 0.3), cz + oz * (e - 0.3)), to = Math.min(free - 0.8, e + BACK + 6), far = read(old, cx + ox * to, cz + oz * to), near = read(old, cx + ox * (e + BACK + 1), cz + oz * (e + BACK + 1));
    // (what is steeper than that is a hill, and what falls away again no terrace)
    return far - road < FEW * 0.7 || far - road > MANY || near > far + 0.3 || near - road < -0.2 ? null : { x, z, ox, oz, road, far };
  };
  ways.forEach((q, me) => {
    const L = q.line.length, m = Math.max(1, Math.round(L / STEP)), least = q.town ? 1 : 1.7, e = q.half + (q.kerbed ? 1.7 : driven ? 0.45 : 0.3);
    if (L < 8) return;
    for (const side of [-1, 1]) for (const back of q.town && q.kerbed ? [0, BACK] : [0]) {
      // (where a street's shops stand a metre or two above its pavement they stand on a terrace, with steps up to it from a strip as level as the street)
      const got: ({ x: number; z: number; ox: number; oz: number; road: number; far: number } | null)[] = [];
      for (let i = 0; i <= m; i++) {
        const s = (L * i) / m, [cx, cz] = q.line.at(s), w = q.line.way(s, 1.5), ox = -w[1] * side, oz = w[0] * side, x = cx + ox * e, z = cz + oz * e;
        got.push(null);
        if (back) { const g = terrace(cx, cz, ox, oz, e, me); if (g) got[i] = g; continue; }
        if (Math.max(Math.abs(x), Math.abs(z)) > half - 12 || houses.ray(cx, cz, ox, oz, e + 3.5) < Infinity) continue;
        const shut = q.town && houses.ray(cx, cz, ox, oz, e + 7) < Infinity; // (a house a few steps back has its door there)
        // (another street is there, or this one coming round a bend)
        const d = field.read(cx + ox * (e + 2.2), cz + oz * (e + 2.2));
        if (d < 1.2 || (field.who >= 0 && !(driven && field.who === me) && d < 2.4)) continue;
        const beyond = cellOf(cx + ox * (e + 2), cz + oz * (e + 2));
        if (beyond < 0 || wet?.[beyond]) continue;
        const road = read(land, cx + ox * (e - 0.3), cz + oz * (e - 0.3)), far = read(old, cx + ox * (e + 1.6), cz + oz * (e + 1.6));
        if (Math.abs(far - road) > least * 0.6 && (Math.abs(far - road) > 1.7 || !q.town || !shut && !open(x + ox * 6, z + oz * 6))) got[i] = { x, z, ox, oz, road, far };
      }
      for (const up of [true, false]) {
        let run: number[] = [];
        const done = (): void => {
          const all = run.map((i) => got[i]!), tall = all.filter((g) => Math.abs(g.far - g.road) > (back ? FEW : least)).length;
          run = [];
          if (all.length < 4 || tall < 3 || tall < all.length * 0.4) return;
          const soft = (v: number[], k: number): number[] => v.map((_, i) => { let a = 0, b = 0; for (let d = -k; d <= k; d++) if (v[i + d] !== undefined) { const f = k + 1 - Math.abs(d); a += v[i + d] * f; b += f; } return a / b; });
          const road = soft(all.map((g) => g.road), 1), far = soft(all.map((g) => g.road + Math.max(-MOST, Math.min(MOST, g.far - g.road))), 2);
          strips.push({ w: { p: all.map((g) => [g.x, g.z]), out: all.map((g) => [g.ox, g.oz]), road, far, up, ...(back ? { back, steps: flights(all) } : {}) }, edge: [] });
        };
        let gap = 0;
        got.forEach((g, i) => {
          if (g && g.far > g.road === up) { run.push(i); gap = 0; } else if (run.length && (gap++ > 0 || !g)) { done(); gap = 0; }
        });
        done();
      }
    }
  });
  for (const { w } of strips) {
    // the ground: level as far as the wall, and beyond it as it always was
    const m = w.p.length, less = w.back ?? 0;
    for (let i = 0; i + 1 < m; i++) {
      const [ax, az] = w.p[i], [bx, bz] = w.p[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      for (let j = Math.max(0, Math.floor((Math.min(az, bz) - 5 - less + half) / cell)); j <= Math.min(n - 1, (Math.max(az, bz) + 5 + less + half) / cell); j++) for (let c = Math.max(0, Math.floor((Math.min(ax, bx) - 5 - less + half) / cell)); c <= Math.min(n - 1, (Math.max(ax, bx) + 5 + less + half) / cell); c++) {
        const x = (c + 0.5) * cell - half, z = (j + 0.5) * cell - half, f = ((x - ax) * dx + (z - az) * dz) / l2;
        if (f < 0 || f > 1) continue;
        const t = (x - ax - dx * f) * (w.out[i][0] * (1 - f) + w.out[i + 1][0] * f) + (z - az - dz * f) * (w.out[i][1] * (1 - f) + w.out[i + 1][1] * f), o = j * n + c, road = w.road[i] * (1 - f) + w.road[i + 1] * f, far = w.far[i] * (1 - f) + w.far[i + 1] * f;
        if (t < -1.5 - less || t > (less ? 7 : 4) || field.read(x, z) < 0.2) continue;
        if (w.up) h[o] = t < 1.1 ? road : Math.max(far - 0.08, Math.min(was[o], far + (t - 1) * 1.1));
        else h[o] = t < 0.15 ? road : Math.min(far, was[o]);
      }
    }
    // nobody walks through one
    for (let i = 0; i + 1 < m; i++) { const t = w.up ? 0.1 : 0.7, s: Side = [w.p[i][0] + w.out[i][0] * t, w.p[i][1] + w.out[i][1] * t, w.p[i + 1][0] + w.out[i + 1][0] * t, w.p[i + 1][1] + w.out[i + 1][1] * t]; houses.edges.put(s, Math.min(s[0], s[2]), Math.min(s[1], s[3]), Math.max(s[0], s[2]), Math.max(s[1], s[3])); }
    out.push(w);
  }
  return out;
}

/** The walls themselves. */
export function hold(all: Hold[], cc: string, draw: Quad): number {
  const plain = /^(MA|DZ|TN|LY|EG)$/.test(cc), { face, cap, stuff, course: dressed } = plain ? { ...builtOf(cc), stuff: CONCRETE, face: PLASTER } : builtOf(cc), course = Math.min(dressed, 12); // (field stones, not the great blocks of a quay)
  let long = 0;
  for (const w of all) {
    const m = w.p.length, at = (i: number, t: number, y: number): number[] => [w.p[i][0] + w.out[i][0] * t, y, w.p[i][1] + w.out[i][1] * t], quad = facing(draw), water = -1e5;
    // its ends step down to the ground
    const top = w.road.map((r, i) => (w.back ? w.far[i] + 0.1 : w.up ? Math.max(r + 0.35, w.far[i] + 0.12) : r + 0.8)), [a, b] = w.up ? [0.1, 0.55] : [1.1, 0.72], foot = w.road.map((r, i) => (w.up ? r - 0.6 : w.far[i] - 1.2));
    for (let i = 0; i + 1 < m; i++) {
      const j = i + 1, out = [w.out[i][0], 0, w.out[i][1]], back = out.map((v) => -v);
      long += Math.hypot(w.p[j][0] - w.p[i][0], w.p[j][1] - w.p[i][1]);
      // the face one sees: from the street where it holds the hill, from below where it carries the street
      quad(w.up ? back : out, [at(i, a, foot[i]), at(i, a, top[i] - 0.12), at(j, a, top[j] - 0.12), at(j, a, foot[j])], water, stuff, face, course);
      if (!w.up) quad(back, [at(i, b, w.road[i] - 0.4), at(i, b, top[i] - 0.12), at(j, b, top[j] - 0.12), at(j, b, w.road[j] - 0.4)], water, stuff, face, course);
      else quad(out, [at(i, b, w.far[i] - 0.6), at(i, b, top[i] - 0.12), at(j, b, top[j] - 0.12), at(j, b, w.far[j] - 0.6)], water, stuff, face, course);
      const p = a + (w.up ? -0.05 : 0.05), q = b + (w.up ? 0.03 : -0.05);
      quad([0, 1, 0], [at(i, p, top[i]), at(i, q, top[i]), at(j, q, top[j]), at(j, p, top[j])], water, STONE, cap, 0);
      quad(w.up ? back : out, [at(i, p, top[i] - 0.13), at(i, p, top[i]), at(j, p, top[j]), at(j, p, top[j] - 0.13)], water, STONE, cap, 0);
      quad(w.up ? out : back, [at(i, q, top[i] - 0.13), at(i, q, top[i]), at(j, q, top[j]), at(j, q, top[j] - 0.13)], water, STONE, cap, 0);
      // the strip between the street and its parapet
      if (!w.up) quad([0, 1, 0], [at(i, -0.75, w.road[i] + 0.02), at(i, b, w.road[i] + 0.05), at(j, b, w.road[j] + 0.05), at(j, -0.75, w.road[j] + 0.02)], water, CONCRETE, cap, 0);
    }
    // the steps up to a terrace, out from its wall
    for (const i of w.steps ?? []) {
      const j = i + 1, up = (top[i] + top[j]) / 2, low = (w.road[i] + w.road[j]) / 2, n = Math.max(2, Math.ceil((up - low) / 0.17)), out = [w.out[i][0], 0, w.out[i][1]], front = out.map((v) => -v), along = [w.p[j][0] - w.p[i][0], 0, w.p[j][1] - w.p[i][1]];
      const spot = (f: number, t: number, y: number): number[] => { const p = at(i, t, y), q = at(j, t, y); return [p[0] + (q[0] - p[0]) * f, y, p[2] + (q[2] - p[2]) * f]; };
      for (let k = 0; k < n; k++) {
        const y = up - ((up - low) * k) / n, lower = k + 1 < n ? up - ((up - low) * (k + 1)) / n : low - 0.4, t0 = a - 0.3 * (k + 1), t1 = a - 0.3 * k + (k ? 0 : 0.02);
        quad([0, 1, 0], [spot(0.04, t0, y), spot(0.04, t1, y), spot(0.96, t1, y), spot(0.96, t0, y)], water, STONE, cap, 0);
        quad(front, [spot(0.04, t0, lower), spot(0.04, t0, y), spot(0.96, t0, y), spot(0.96, t0, lower)], water, STONE, cap, 0);
        for (const [f, s] of [[0.04, -1], [0.96, 1]]) quad(along.map((v) => v * s), [spot(f, t0, low - 0.4), spot(f, t0, y), spot(f, t1, y), spot(f, t1, low - 0.4)], water, STONE, cap, 0);
      }
    }
    for (const [i, k] of [[0, 1], [m - 1, m - 2]]) quad([w.p[i][0] - w.p[k][0], 0, w.p[i][1] - w.p[k][1]], [at(i, a, foot[i]), at(i, a, top[i]), at(i, b, top[i]), at(i, b, foot[i])], water, stuff, face, course);
  }
  return long;
}
