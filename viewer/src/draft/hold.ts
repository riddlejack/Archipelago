// WALLS THAT HOLD A STREET ON ITS HILL. A street across a steep slope lies level from side to side on a shelf that somebody cut: above it a
// wall holds the hill back, below it another carries the street, with a parapet to keep the cars on it. Surveys from afar see neither, only
// the slope. Here the map says where the streets are, the ground how steep it is, and a house that stands there is a wall already.
import type { Land, Plot } from './plot';
import { builtOf, facing, type Quad } from './quays';
import type { Field } from './roads-field';
import { POINT, type Kerbs } from './roads-kerbs';
import { Files, type Houses, type Side, type Way } from './roads-net';

/** A wall along a way: its points in the order one drives, the way out from the street at each, the street's height there and the ground's beyond. */
export interface Hold { p: [number, number][]; out: [number, number][]; road: number[]; far: number[]; up: boolean; /** a terrace before houses: between which of its points steps go up to it */ steps?: number[]; /** it stands between two streets whose tar meets */ cut?: boolean }

/** A wall that carries a street: its outer face and its inner, metres out from the street's edge, and how far the ground goes on level. The ground is
 *  told metre by metre and falls from one point to the next: where the last level one lay inside the edge, the tar hung down the wall. */
const BELOW = [1.55, 1.17], LEVEL = 0.9;
/** One that holds the hill back, from its face to its back, and how far the ground is level under it: slantwise across the squares the ground is told in
 *  it begins to rise a metre and a half before the first that lies high, and came up through the pavement at the wall's foot. */
const ABOVE = [0.3, 0.75], FOOT = 1.45, /** a terrace's, which goes with the pavement */ TERRACE = [0.1, 0.55], /** and how far it lies low behind that one's face: under its row of slabs, for the same reason (gray spikes stood along the foot of a wall in Chefchaouen) */ UNDER = 1.55;
/** How far out from the street's edge the middle of one stands. */
export const middle = (w: Hold): number => { const [a, b] = !w.up ? BELOW : w.steps ? TERRACE : ABOVE; return (a + b) / 2; };
const STEP = 2.5, STONE = 1, CONCRETE = 2, RENDERED = 11, DEEP = 2.2, MOST = 5.5, PLASTER = [181, 171, 154]; // (the last: what such a wall is rendered in south of the Mediterranean, coded as quays.ts codes its colors)

/** How high the ground lies at a spot. */
function heightAt(l: Land, x: number, z: number): number {
  const { n, cell, half } = l;
  const u = Math.min(n - 1.001, Math.max(0, (x + half) / cell - 0.5)), v = Math.min(n - 1.001, Math.max(0, (z + half) / cell - 0.5)), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, o = j * n + i; return (l.h[o] * (1 - f) + l.h[o + 1] * f) * (1 - g) + (l.h[o + n] * (1 - f) + l.h[o + n + 1] * f) * g;
}

/** Finds them, once the streets lie level, and makes the ground stand up behind them and fall away below. `was`: the ground before; `driven`: whether
 *  these are the ways of `field`, and no walks; `walks`: what people go on on foot, who need a way through. */
export function shelves(plot: Plot, ways: readonly Way[], field: Field, houses: Houses, was: Float32Array, driven: boolean, walks: readonly Way[]): Hold[] {
  const land = plot.lands[0], { h, n, cell, half } = land, out: Hold[] = [], wet = plot.shore?.wet, old: Land = { ...land, h: was };
  const cellOf = (x: number, z: number): number => { const i = Math.floor((x + half) / cell), j = Math.floor((z + half) / cell); return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i; };
  const read = heightAt;
  const strips: { w: Hold; edge: number[] }[] = [], trades = new Files<ArrayLike<number>>(16);
  // (before a shop nobody walls off the pavement over a step or two: its forecourt climbs to the door)
  for (const q of plot.map.place ?? []) if (q.kind === 1) trades.put(q.p[0], q.p[0][0], q.p[0][1]);
  const open = (x: number, z: number): boolean => trades.near(x, z, 13).some((q) => (q[0] - x) ** 2 + (q[1] - z) ** 2 < 170);
  // where a path goes through one there is none, and the path climbs as the ground does
  const gaps = new Files<[Way, number, number, number, number]>(8);
  for (const q of walks) for (let s = 0; s <= q.line.length; s += 0.8) { const [x, z] = q.line.at(s); gaps.put([q, x, z, ...(q.line.way(s, 1) as [number, number])], x, z); }
  const through = (me: Way, x: number, z: number, ox: number, oz: number): boolean => gaps.near(x, z, 6).some(([q, a, b, u, v]) => q !== me && Math.abs(ox * u + oz * v) > 0.5 && Math.hypot(a - x, b - z) < q.half + STEP / 2 + 0.6);
  ways.forEach((q, me) => {
    const L = q.line.length, m = Math.max(1, Math.round(L / STEP)), least = q.town ? 1 : 1.7, e = q.half + (q.kerbed ? 1.7 : driven ? 0.95 : 0.3); // (the edge of an open road crumbles half a metre out)
    if (L < 8) return;
    for (const side of [-1, 1]) {
      const got: ({ x: number; z: number; ox: number; oz: number; road: number; far: number } | null)[] = [];
      for (let i = 0; i <= m; i++) {
        const s = (L * i) / m, [cx, cz] = q.line.at(s), w = q.line.way(s, 1.5), ox = -w[1] * side, oz = w[0] * side, x = cx + ox * e, z = cz + oz * e;
        got.push(null);
        if (Math.max(Math.abs(x), Math.abs(z)) > half - 12 || houses.ray(cx, cz, ox, oz, e + 3.5) < Infinity || through(q, x + ox * 0.8, z + oz * 0.8, ox, oz)) continue;
        // (nor does one stand on the pavement of a broader street that runs beside)
        const by = field.read(x, z);
        if (by < 2.2 && field.who >= 0 && !(driven && field.who === me) && (!driven || field.ways[field.who].half > q.half + 0.8)) continue;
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
          // (on the inner side of a sharp bend its line would double back on itself, and what lies beside the fold sank to the height of its corner)
          const all: NonNullable<(typeof got)[number]>[] = [];
          for (const i of run) { const g = got[i]!, a = all[all.length - 1]; if (!a || ((g.x - a.x) * (g.oz + a.oz) - (g.z - a.z) * (g.ox + a.ox)) * side > 0.8 * STEP) all.push(g); }
          const tall = all.filter((g) => Math.abs(g.far - g.road) > least).length;
          run = [];
          if (all.length < 4 || tall < 3 || tall < all.length * 0.4) return;
          const soft = (v: number[], k: number): number[] => v.map((_, i) => { let a = 0, b = 0; for (let d = -k; d <= k; d++) if (v[i + d] !== undefined) { const f = k + 1 - Math.abs(d); a += v[i + d] * f; b += f; } return a / b; });
          const road = soft(all.map((g) => g.road), 1), far = soft(all.map((g) => g.road + Math.max(-MOST, Math.min(MOST, g.far - g.road))), 2);
          strips.push({ w: { p: all.map((g) => [g.x, g.z]), out: all.map((g) => [g.ox, g.oz]), road, far, up }, edge: [] });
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
    const m = w.p.length;
    for (let i = 0; i + 1 < m; i++) {
      const [ax, az] = w.p[i], [bx, bz] = w.p[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      for (let j = Math.max(0, Math.floor((Math.min(az, bz) - 5 + half) / cell)); j <= Math.min(n - 1, (Math.max(az, bz) + 5 + half) / cell); j++) for (let c = Math.max(0, Math.floor((Math.min(ax, bx) - 5 + half) / cell)); c <= Math.min(n - 1, (Math.max(ax, bx) + 5 + half) / cell); c++) {
        const x = (c + 0.5) * cell - half, z = (j + 0.5) * cell - half, r = ((x - ax) * dx + (z - az) * dz) / l2, next = w.p[i + 2];
        // (outside a bend there is a wedge that lies beside neither piece: it goes with the corner)
        if (r < 0 || (r > 1 && !(next && (x - bx) * (next[0] - bx) + (z - bz) * (next[1] - bz) < 0))) continue;
        const f = Math.min(1, r);
        const t = (x - ax - dx * f) * (w.out[i][0] * (1 - f) + w.out[i + 1][0] * f) + (z - az - dz * f) * (w.out[i][1] * (1 - f) + w.out[i + 1][1] * f), o = j * n + c, road = w.road[i] * (1 - f) + w.road[i + 1] * f, far = w.far[i] * (1 - f) + w.far[i + 1] * f;
        if (t < -1.5 || t > 4 || field.read(x, z) < 0.2) continue;
        if (w.up) h[o] = t < FOOT ? road : Math.max(far - 0.08, Math.min(was[o], far + (t - 1) * 1.1));
        else h[o] = t < LEVEL ? road : Math.min(far, was[o]);
      }
    }
    // (where it goes round a bend, the ground about each of its corners is its own)
    if (!w.up) w.p.forEach(([x, z], i) => { for (let j = Math.max(0, Math.floor((z + half) / cell) - 1); j <= Math.min(n - 1, (z + half) / cell + 1); j++) for (let c = Math.max(0, Math.floor((x + half) / cell) - 1); c <= Math.min(n - 1, (x + half) / cell + 1); c++) if (Math.hypot((c + 0.5) * cell - half - x, (j + 0.5) * cell - half - z) < LEVEL && field.read((c + 0.5) * cell - half, (j + 0.5) * cell - half) >= 0.2) h[j * n + c] = Math.max(h[j * n + c], w.road[i]); });
    // nobody walks through one, or paves a lane farther than to the step before its parapet
    for (let i = 0; i + 1 < m; i++) { const t = w.up ? 0.1 : -0.5, s: Side = [w.p[i][0] + w.out[i][0] * t, w.p[i][1] + w.out[i][1] * t, w.p[i + 1][0] + w.out[i + 1][0] * t, w.p[i + 1][1] + w.out[i + 1][1] * t]; houses.edges.put(s, Math.min(s[0], s[2]), Math.min(s[1], s[3]), Math.max(s[0], s[2]), Math.max(s[1], s[3])); }
    out.push(w);
  }
  return out;
}

/** How far out from its first line the cut between two streets stands, and how far on either side of that nothing is tarred. */
const CUT = 1.05, BARE = 0.75;
/** Two streets the map lays side by side so close that their tar meets, one metres above the other: the wall that stands between them, on the upper one's edge. */
export function parting(plot: Plot, ways: readonly Way[], field: Field, houses: Houses): Hold[] {
  const land = plot.lands[0], out: Hold[] = [], TALL = 1.3, /** how low it gets where the two come together, and over how many steps */ LOW = 0.6, TAPER = 4;
  ways.forEach((q, me) => {
    const L = q.line.length, m = Math.max(1, Math.round(L / STEP));
    if (L < 8) return;
    for (const side of [-1, 1]) {
      let run: { c: [number, number]; out: [number, number]; t: number; road: number; far: number }[] = [], gap = 0;
      const done = (): void => {
        const tall = run.flatMap((g, i) => (g.road - g.far > TALL ? [i] : [])), all = tall.length < 2 ? [] : run.slice(Math.max(0, tall[0] - TAPER), tall[tall.length - 1] + TAPER + 1), soft = (v: number[], k: number): number[] => v.map((_, i) => { let a = 0, b = 0; for (let d = -k; d <= k; d++) if (v[i + d] !== undefined) { const f = k + 1 - Math.abs(d); a += v[i + d] * f; b += f; } return a / b; });
        run = []; gap = 0;
        if (all.length < 3) return;
        const t = soft(all.map((g) => g.t), 2), p = all.map((g, i): [number, number] => [g.c[0] + g.out[0] * (t[i] - CUT), g.c[1] + g.out[1] * (t[i] - CUT)]);
        // (inside a sharp bend it would double back)
        const some = all.map((_, i) => i).filter((i) => !i || (p[i][0] - p[i - 1][0]) * all[i].out[1] * side - (p[i][1] - p[i - 1][1]) * all[i].out[0] * side > 0.3 * STEP), of = <T>(v: T[]): T[] => some.map((i) => v[i]);
        if (some.length < 3) return;
        out.push({ p: of(p), out: of(all.map((g) => g.out)), road: soft(of(all.map((g) => g.road)), 1), far: soft(of(all.map((g) => g.far)), 1), up: false, cut: true });
      };
      for (let i = 0; i <= m; i++) {
        const s = (L * i) / m, [cx, cz] = q.line.at(s), w = q.line.way(s, 1.5), o: [number, number] = [-w[1] * side, w[0] * side], at = (t: number): number => heightAt(land, cx + o[0] * t, cz + o[1] * t);
        let best = LOW, t = 0;
        for (let u = Math.max(0.6, q.half - 2.5); u < q.half + 2; u += 0.25) { const fall = at(u - 0.6) - at(u + 0.6); if (fall > best) { best = fall; t = u; } }
        // (tar on both sides of it, and the lower another street's)
        const low = t ? field.read(cx + o[0] * (t + 1), cz + o[1] * (t + 1)) : 9, whose = field.who;
        if (t && low < 0.3 && whose !== me && at(0) - at(t + 1) > LOW && Math.max(Math.abs(cx), Math.abs(cz)) < land.half - 12) { run.push({ c: [cx, cz], out: o, t, road: at(t - 0.8), far: at(t + 0.9) }); gap = 0; } else if (run.length && gap++ > 0) done();
      }
      done();
    }
  });
  // The ground falls away under it, from under the strip along its parapet to its face: it is told metre by metre, and what fell beyond that stood as a row of teeth at its foot.
  const { h, n, cell, half } = land, near = new Map<number, [number, number]>();
  for (const w of out) for (let i = 0; i + 1 < w.p.length; i++) {
    const [ax, az] = w.p[i], [bx, bz] = w.p[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, R = 3;
    for (let j = Math.max(0, Math.floor((Math.min(az, bz) - R + half) / cell)); j <= Math.min(n - 1, (Math.max(az, bz) + R + half) / cell); j++) for (let c = Math.max(0, Math.floor((Math.min(ax, bx) - R + half) / cell)); c <= Math.min(n - 1, (Math.max(ax, bx) + R + half) / cell); c++) {
      const x = (c + 0.5) * cell - half - ax, z = (j + 0.5) * cell - half - az, g = (x * dx + z * dz) / l2, f = Math.max(0, Math.min(1, g)), u = x - dx * f, v = z - dz * f, d = Math.hypot(u, v), t = u * (w.out[i][0] * (1 - f) + w.out[i + 1][0] * f) + v * (w.out[i][1] * (1 - f) + w.out[i + 1][1] * f), o = j * n + c;
      if ((g < 0 && i === 0) || (g > 1 && i + 2 === w.p.length) || d >= (near.get(o)?.[0] ?? R)) continue;
      const road = w.road[i] * (1 - f) + w.road[i + 1] * f, far = w.far[i] * (1 - f) + w.far[i + 1] * f;
      near.set(o, [d, t > CUT - 0.55 ? Math.min(h[o], far) : Math.max(h[o], road - 0.1)]);
    }
  }
  for (const [o, [, y]] of near) h[o] = y;
  for (const w of out) for (let i = 0; i + 1 < w.p.length; i++) { const s: Side = [w.p[i][0] + w.out[i][0] * CUT, w.p[i][1] + w.out[i][1] * CUT, w.p[i + 1][0] + w.out[i + 1][0] * CUT, w.p[i + 1][1] + w.out[i + 1][1] * CUT]; houses.edges.put(s, Math.min(s[0], s[2]), Math.min(s[1], s[3]), Math.max(s[0], s[2]), Math.max(s[1], s[3])); }
  return out;
}

/** Where such walls stand, for whoever lays the tar. */
export const cuts = (walls: readonly Hold[]): { lines: Float64Array; bare: number } | undefined => {
  const lines = walls.filter((w) => w.cut).flatMap((w) => w.p.slice(1).flatMap((_, i) => [i, i + 1].flatMap((k) => [w.p[k][0] + w.out[k][0] * CUT, w.p[k][1] + w.out[k][1] * CUT])));
  return lines.length ? { lines: Float64Array.from(lines), bare: BARE } : undefined;
};
export function offCut({ lines }: { lines: Float64Array }, x: number, z: number): number {
  let d = 99;
  for (let o = 0; o < lines.length; o += 4) { const ax = lines[o], az = lines[o + 1], dx = lines[o + 2] - ax, dz = lines[o + 3] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t)); }
  return d;
}
/** No tar runs up such a wall. */
export function bared(walls: readonly Hold[], of: Uint8Array, half: number, n: number, cls: number): void {
  const k = n / (2 * half);
  for (const w of walls) if (w.cut) for (let i = 0; i + 1 < w.p.length; i++) {
    const many = Math.ceil(Math.hypot(w.p[i + 1][0] - w.p[i][0], w.p[i + 1][1] - w.p[i][1]) / 0.25);
    for (let a = 0; a <= many; a++) for (let t = CUT - BARE; t <= CUT + BARE; t += 0.25) {
      const f = a / many, [x, z] = [0, 1].map((e) => (w.p[i][e] + w.out[i][e] * t) * (1 - f) + (w.p[i + 1][e] + w.out[i + 1][e] * t) * f), c = Math.floor((x + half) * k), j = Math.floor((z + half) * k);
      if (c >= 0 && j >= 0 && c < n && j < n) of[j * n + c] = cls;
    }
  }
}

/** The walls themselves. */
export function hold(all: Hold[], cc: string, draw: Quad): number {
  const pale = (c: number[]): number[] => { const g = (c[0] + c[1] + c[2]) / 3; return c.map((v) => Math.round(v * 0.45 + g * 0.55)); }, plain = /^(MA|DZ|TN|LY|EG)$/.test(cc), { face, cap: cope, stuff, course: dressed } = plain ? { ...builtOf(cc), stuff: RENDERED, face: PLASTER } : builtOf(cc), course = Math.min(dressed, 12), cap = pale(cope); // (field stones, not the great blocks of a quay)
  let long = 0;
  for (const w of all) {
    const m = w.p.length, at = (i: number, t: number, y: number): number[] => [w.p[i][0] + w.out[i][0] * t, y, w.p[i][1] + w.out[i][1] * t], quad = facing(draw), water = -1e4;
    // one that carries a street stands on a broad foot, as they do: behind it the ground comes down from the last cell that is level to the next, slantwise across the
    // squares it is told in, and before a face straight up and down it came out in a row of teeth half as high as the wall
    const wide = w.out.map(([x, z], i) => (w.up ? 0 : Math.max(0.1, (w.cut ? CUT - 0.55 : LEVEL) + (Math.abs(x) + Math.abs(z)) * 1.02 - BELOW[0]) * Math.min(1, Math.max(0, w.road[i] - w.far[i]) / 1.2)));
    // its ends step down to the ground
    const top = w.road.map((r, i) => (w.steps ? w.far[i] + 0.09 : w.up ? Math.max(r + 0.35, w.far[i] + 0.12) : r + 0.8)), [a, b] = !w.up ? BELOW : w.steps ? TERRACE : ABOVE, foot = w.road.map((r, i) => (w.up ? r - 0.6 : w.far[i] - 1.2));
    for (let i = 0; i + 1 < m; i++) {
      const j = i + 1, out = [w.out[i][0], 0, w.out[i][1]], back = out.map((v) => -v);
      long += Math.hypot(w.p[j][0] - w.p[i][0], w.p[j][1] - w.p[i][1]);
      // the face one sees: from the street where it holds the hill, from below where it carries the street
      if (w.up) quad(back, [at(i, a, foot[i]), at(i, a, top[i] - 0.12), at(j, a, top[j] - 0.12), at(j, a, foot[j])], water, stuff, face, course);
      else {
        const tall = Math.max(0.5, (w.road[i] - w.far[i] + w.road[j] - w.far[j]) / 2);
        quad(out, [at(i, a, w.road[i] - 0.1), at(i, a, top[i] - 0.12), at(j, a, top[j] - 0.12), at(j, a, w.road[j] - 0.1)], water, stuff, face, course);
        quad([out[0], (wide[i] + wide[j]) / 2 / tall, out[2]], [at(i, a + wide[i], w.far[i]), at(i, a, w.road[i] - 0.1), at(j, a, w.road[j] - 0.1), at(j, a + wide[j], w.far[j])], water, stuff, face, course);
        quad(out, [at(i, a + wide[i], foot[i]), at(i, a + wide[i], w.far[i]), at(j, a + wide[j], w.far[j]), at(j, a + wide[j], foot[j])], water, stuff, face, course);
      }
      if (!w.up) quad(back, [at(i, b, w.road[i] - 0.4), at(i, b, top[i] - 0.12), at(j, b, top[j] - 0.12), at(j, b, w.road[j] - 0.4)], water, stuff, face, course);
      else if (!w.steps) quad(out, [at(i, b, w.far[i] - 0.6), at(i, b, top[i] - 0.12), at(j, b, top[j] - 0.12), at(j, b, w.far[j] - 0.6)], water, stuff, face, course);
      const p = a + (w.up ? -0.05 : 0.05), q = w.steps ? DEEP : b + (w.up ? 0.03 : -0.05); // (a terrace has a row of slabs along its edge)
      quad([0, 1, 0], [at(i, p, top[i]), at(i, q, top[i]), at(j, q, top[j]), at(j, p, top[j])], water, STONE, cap, 0);
      quad(w.up ? back : out, [at(i, p, top[i] - 0.13), at(i, p, top[i]), at(j, p, top[j]), at(j, p, top[j] - 0.13)], water, STONE, cap, 0);
      quad(w.up ? out : back, [at(i, q, top[i] - 0.13), at(i, q, top[i]), at(j, q, top[j]), at(j, q, top[j] - 0.13)], water, STONE, cap, 0);
      // the strip between the street and its parapet, a low step up from it: laid level with the pavement, whichever was higher by a finger's breadth
      // showed, and the edge between them was as ragged as torn paper
      if (!w.up) {
        quad([0, 1, 0], [at(i, -0.6, w.road[i] + 0.07), at(i, b, w.road[i] + 0.08), at(j, b, w.road[j] + 0.08), at(j, -0.6, w.road[j] + 0.07)], water, CONCRETE, cap, 0);
        quad(back, [at(i, -0.6, w.road[i] - 0.35), at(i, -0.6, w.road[i] + 0.07), at(j, -0.6, w.road[j] + 0.07), at(j, -0.6, w.road[j] - 0.35)], water, CONCRETE, cap, 0);
      }
    }
    // the steps up to a terrace, out from its wall
    for (const i of w.steps ?? []) {
      const j = i + 1, up = (top[i] + top[j]) / 2, low = (w.road[i] + w.road[j]) / 2, n = Math.max(2, Math.ceil((up - low) / 0.175)), out = [w.out[i][0], 0, w.out[i][1]], front = out.map((v) => -v), along = [w.p[j][0] - w.p[i][0], 0, w.p[j][1] - w.p[i][1]];
      const spot = (f: number, t: number, y: number): number[] => { const p = at(i, t, y), q = at(j, t, y); return [p[0] + (q[0] - p[0]) * f, y, p[2] + (q[2] - p[2]) * f]; };
      for (let k = 0; k < n; k++) {
        const y = up - ((up - low) * k) / n, lower = k + 1 < n ? up - ((up - low) * (k + 1)) / n : low - 0.4, t0 = a - 0.28 * (k + 1), t1 = a - 0.28 * k + (k ? 0 : 0.02);
        quad([0, 1, 0], [spot(0.04, t0, y), spot(0.04, t1, y), spot(0.96, t1, y), spot(0.96, t0, y)], water, STONE, cap, 0);
        quad(front, [spot(0.04, t0, lower), spot(0.04, t0, y), spot(0.96, t0, y), spot(0.96, t0, lower)], water, STONE, cap, 0);
        for (const [f, s] of [[0.04, -1], [0.96, 1]]) quad(along.map((v) => v * s), [spot(f, t0, low - 0.4), spot(f, t0, y), spot(f, t1, y), spot(f, t1, low - 0.4)], water, STONE, cap, 0);
      }
    }
    for (const [i, k] of [[0, 1], [m - 1, m - 2]]) quad([w.p[i][0] - w.p[k][0], 0, w.p[i][1] - w.p[k][1]], [at(i, a + wide[i], foot[i]), at(i, a, top[i]), at(i, b, top[i]), at(i, b, foot[i])], water, stuff, face, course);
  }
  return long;
}

/** TERRACES. Where houses stand a metre or two above their pavement nobody pours a slope of concrete down to it: there is a strip as level as the pavement, a low wall, and
 *  steps up to a level forecourt. It goes with the pavement's edge, round corners too. `of`: what the ground is made of (`n` a side), `solid`: where houses stand. */
export function terraces(k: Kerbs, of: Uint8Array, n: number, solid: Uint8Array, plot: Plot, houses: Houses, paved: number): Hold[] {
  const SET = 1.9, FEW = 0.5, MANY = 1.9, land = plot.lands[0], { h, n: m, cell, half } = land, wet = plot.shore?.wet, out: Hold[] = [], trades: [number, number][] = (plot.map.place ?? []).filter((q) => q.kind === 1).map((q) => [q.p[0][0], q.p[0][1]]);
  const cellOf = (x: number, z: number): number => { const i = Math.floor((x + half) / cell), j = Math.floor((z + half) / cell); return i < 0 || j < 0 || i >= m || j >= m ? -1 : j * m + i; };
  const made = (x: number, z: number): number => { const i = Math.floor(((x + half) / (2 * half)) * n), j = Math.floor(((z + half) / (2 * half)) * n); return i < 0 || j < 0 || i >= n || j >= n ? -1 : solid[j * n + i] ? -2 : of[j * n + i]; }, open = (q: number): boolean => q === 255 || q === paved;
  // the pavements, which stay as they lie: a terrace ends where the next street's begins
  const walk = new Uint8Array(m * m);
  for (let o = 0; o < k.p.length; o += POINT) for (let d = 0; d < k.p[o + 4] + 0.6; d += cell * 0.5) { const c = cellOf(k.p[o] + k.p[o + 2] * d, k.p[o + 1] + k.p[o + 3] * d); if (c >= 0) walk[c] = 1; }
  /** where the kerb's point is and the way out from it, how wide its pavement is, how far off the house stands, and how high the street and the house */
  type Spot = { x: number; z: number; ox: number; oz: number; w: number; free: number; road: number; far: number; /** a house stands behind it, near enough for its door to be what the steps are for */ door: boolean };
  for (const [first, count] of k.runs) {
    let run: Spot[] = [], gap = 0;
    const done = (): void => {
      // (as far back from the pavement as the narrowest forecourt near by leaves room for two metres of terrace)
      const raw = run, soft = (v: number[], k: number): number[] => v.map((_, i) => { let a = 0, b = 0; for (let d = -k; d <= k; d++) if (v[i + d] !== undefined) { const f = k + 1 - Math.abs(d); a += v[i + d] * f; b += f; } return a / b; });
      run = []; gap = 0;
      if (raw.length < 5 || raw.filter((q) => q.door).length < raw.length * 0.6) return; // (a wall before a yard with nobody's door on it holds nothing up that anyone would build it for)
      const set = soft(raw.map((_, i) => Math.min(SET, ...raw.slice(Math.max(0, i - 4), i + 5).map((q) => q.free - q.w - 2.1))), 3), road = soft(raw.map((q) => q.road), 3), far = soft(raw.map((q) => q.far), 6), all: { p: [number, number]; out: [number, number]; road: number; far: number; door: boolean }[] = [];
      for (const [i, q] of raw.entries()) {
        const d = q.w + set[i], p: [number, number] = [q.x + q.ox * d, q.z + q.oz * d], last = all[all.length - 1]?.p, old = all[all.length - 2]?.p;
        if (last) { const a = p[0] - last[0], b = p[1] - last[1]; if (Math.hypot(a, b) < 1.9 || (old && a * (last[0] - old[0]) + b * (last[1] - old[1]) < 0)) continue; } // (inside a bend it would double back)
        all.push({ p, out: [q.ox, q.oz], road: road[i], far: far[i], door: q.door });
      }
      const tall = all.filter((g) => g.far - g.road > FEW).length;
      if (all.length < 4 || tall < 3 || tall < all.length * 0.5) return;
      const steps: number[] = [], put = (i: number): void => { if (i > 0 && i + 2 < all.length && all[i].door && all[i + 1].door && all[i].far - all[i].road > 0.2 && steps.every((q) => Math.abs(q - i) > 3)) steps.push(i); };
      // (steps before each shop, and here and there where there is none)
      all.forEach((g, i) => { if (trades.some(([x, z]) => { const a = x - g.p[0], b = z - g.p[1], f = a * g.out[0] + b * g.out[1]; return f > 0 && f < 14 && Math.abs(a * g.out[1] - b * g.out[0]) < 1.3; })) put(i); });
      for (let i = Math.min(2, all.length >> 1); i < all.length; i += 9) put(i);
      out.push({ p: all.map((g) => g.p), out: all.map((g) => g.out), road: all.map((g) => g.road), far: all.map((g) => g.far), up: true, steps });
    };
    for (let i = 0; i < count; i++) {
      const o = (first + i) * POINT, x = k.p[o], z = k.p[o + 1], ox = k.p[o + 2], oz = k.p[o + 3], w = k.p[o + 4], last = run[run.length - 1];
      if (last && Math.hypot(x - last.x, z - last.z) > 6) done();
      const at = ((): Spot | null => {
        if (Math.max(Math.abs(x), Math.abs(z)) > half - 24) return null;
        let free = 0, door = false;
        for (let d = w + 0.3; d < w + 16; d += 0.4) { const q = made(x + ox * d, z + oz * d), c = cellOf(x + ox * d, z + oz * d); if (q === -2 || (c >= 0 && walk[c] && d > w + 1.6)) { free = d; door = q === -2 && d < w + 9; break; } if (!open(q) || c < 0 || wet?.[c]) return null; }
        // (what is steeper than that is a hill, and a gentle rise is a slope one walks up)
        const road = heightAt(land, x + ox * (w - 0.3), z + oz * (w - 0.3)), to = Math.min(free + 0.2, w + 8), far = heightAt(land, x + ox * to, z + oz * to);
        return free < w + 2.4 || far - road < Math.max(FEW * 0.7, 0.08 * (to - w)) || far - road > MANY ? null : { x, z, ox, oz, w, free, road, far, door };
      })();
      if (at) { run.push(at); gap = 0; } else if (run.length && gap++ > 2) done();
    }
    done();
  }
  const was = h.slice(), near = new Map<number, [number, number]>();
  for (const w of out) for (let i = 0; i + 1 < w.p.length; i++) {
    const [ax, az] = w.p[i], [bx, bz] = w.p[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, R = 10;
    for (let j = Math.max(0, Math.floor((Math.min(az, bz) - R + half) / cell)); j <= Math.min(m - 1, (Math.max(az, bz) + R + half) / cell); j++) for (let c = Math.max(0, Math.floor((Math.min(ax, bx) - R + half) / cell)); c <= Math.min(m - 1, (Math.max(ax, bx) + R + half) / cell); c++) {
      const x = (c + 0.5) * cell - half, z = (j + 0.5) * cell - half, g = ((x - ax) * dx + (z - az) * dz) / l2, f = Math.max(0, Math.min(1, g)), q = made(x, z), o = j * m + c;
      if ((g < 0 && i === 0) || (g > 1 && i + 2 === w.p.length) || !(open(q) || q === -2) || walk[o]) continue;
      const u = x - ax - dx * f, v = z - az - dz * f, d = Math.hypot(u, v), t = u * (w.out[i][0] * (1 - f) + w.out[i + 1][0] * f) + v * (w.out[i][1] * (1 - f) + w.out[i + 1][1] * f) < 0 ? -d : d;
      if (t < -SET || t > 9.5 || d >= (near.get(o)?.[0] ?? 1e9)) continue;
      const road = w.road[i] * (1 - f) + w.road[i + 1] * f, far = w.far[i] * (1 - f) + w.far[i + 1] * f;
      near.set(o, [d, t < UNDER ? road : Math.max(far, Math.min(was[o], far + (t - 1) * 0.4))]);
    }
    const s: Side = [ax + w.out[i][0] * 0.1, az + w.out[i][1] * 0.1, bx + w.out[i + 1][0] * 0.1, bz + w.out[i + 1][1] * 0.1];
    houses.edges.put(s, Math.min(s[0], s[2]), Math.min(s[1], s[3]), Math.max(s[0], s[2]), Math.max(s[1], s[3]));
  }
  for (const [o, [, y]] of near) h[o] = y;
  return out;
}
