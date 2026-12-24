// STREETS IN THE MIDDLE. Whoever drew the streets and whoever drew the houses had different pictures of the same town before them, and the two lie a step or
// three apart: then a street of eight metres scrapes along one row of houses and leaves a yard before the other, and there seems to be room for a single lane.
// Here such streets are moved over, each of them sideways, gently, and a crossing with both of the streets that meet there.
import { type Shape, type Plot, roadClass } from './plot';
import { CARRIAGE, Houses, Line, inHouse } from './roads-net';

/** How far a street is moved at most, how much room on either side is enough, and how far one looks for a wall. */
const MOST = 2.6, ROOM = 5.6, LOOK = 14, REACH = 520;

/** Room a street needs to either side of its middle for something to drive there, how far it steps aside for it, and over what length. */
const PASS = 2.4, STEP = 4, EASE = 11;

export function centre(plot: Plot): number {
  const roads = (plot.map.segment ?? []).filter((s) => s.kind === 2 && s.props.subtype === 'road'), told = (s: Shape): string => `${String(s.props.road_flags ?? '')}${String(s.props.level_rules ?? '')}`;
  const drive = roads.filter((s) => CARRIAGE.has(roadClass(s)) && !/motorway|trunk/.test(roadClass(s)) && !/is_bridge|is_tunnel|"value":-?[1-9]/.test(told(s)) && s.p.some((p) => { for (let i = 0; i < p.length; i += 2) if (Math.max(Math.abs(p[i]), Math.abs(p[i + 1])) < REACH) return true; return false; }));
  if (!drive.length || !(plot.map.building ?? []).length) return 0;
  const houses = new Houses(plot.map.building ?? [], plot.reach);
  return shift(roads, drive, houses) + aside(roads, drive, houses);
}

function shift(roads: Shape[], drive: Shape[], houses: Houses): number {
  interface Spot { x: number; z: number; a: number; b: number; by: number }
  interface One { p: Float64Array; sign: number; key: string }
  const all: One[] = [], first = new Map<string, [number, number]>(), rooms = new Map<string, Spot[]>();
  drive.forEach((s) => s.p.forEach((p, k) => {
    if (p.length < 4) return;
    const name = typeof s.props['@name'] === 'string' ? (s.props['@name'] as string) : '', n = p.length, dx = p[n - 2] - p[0], dz = p[n - 1] - p[1];
    const key = name || `${s.id}/${k}`, was = first.get(key);
    if (!was) first.set(key, [dx, dz]);
    const sign = !was || dx * was[0] + dz * was[1] >= 0 ? 1 : -1, line = new Line(p), room = rooms.get(key) ?? [];
    rooms.set(key, room); all.push({ p, sign, key });
    for (let d = Math.min(7, line.length / 2); d < line.length - 3; d += 6) {
      const [x, z] = line.at(d), [u, v] = line.way(d);
      if (Math.max(Math.abs(x), Math.abs(z)) > REACH) continue;
      const a = Math.min(LOOK, houses.ray(x, z, -v, u, LOOK)), b = Math.min(LOOK, houses.ray(x, z, v, -u, LOOK));
      room.push(sign > 0 ? { x, z, a, b, by: 0 } : { x, z, a: b, b: a, by: 0 });
    }
  }));
  // how far off it runs is told by a block or two on either side, for the two pictures lie askew too
  const low = (v: number[]): number => { v.sort((a, b) => a - b); return v[Math.floor(0.12 * (v.length - 1))]; };
  let moved = 0;
  for (const spots of rooms.values()) for (const o of spots) {
    const by = spots.filter((q) => Math.hypot(q.x - o.x, q.z - o.z) < 65);
    if (by.length < 4) continue;
    const a = low(by.map((q) => q.a)), b = low(by.map((q) => q.b)), d = Math.max(0, Math.min(MOST, Math.abs(a - b) / 2, ROOM - Math.min(a, b)));
    if (d > 0.35) { o.by = a > b ? d : -d; moved++; } // to the left where there is more room
  }
  if (!moved) return 0;
  const over = (key: string, x: number, z: number): number => { let w = 0, s = 0; for (const q of rooms.get(key) ?? []) { const g = Math.exp(-((q.x - x) ** 2 + (q.z - z) ** 2) / 1800); w += g; s += g * q.by; } return w > 0.02 ? s / w : 0; };
  // where streets meet each of them has its say
  const at = (x: number, z: number): string => `${Math.round(x * 5)},${Math.round(z * 5)}`, nodes = new Map<string, number[]>();
  for (const { p, sign, key } of all) {
    for (let i = 0; i < p.length; i += 2) {
      const o = over(key, p[i], p[i + 1]) * sign, a = Math.max(0, i - 2), b = Math.min(p.length - 2, i + 2), dx = p[b] - p[a], dz = p[b + 1] - p[a + 1], d = Math.hypot(dx, dz) || 1, nx = -dz / d, nz = dx / d, k = at(p[i], p[i + 1]), q = nodes.get(k) ?? [0.04, 0, 0.04, 0, 0];
      q[0] += nx * nx; q[1] += nx * nz; q[2] += nz * nz; q[3] += nx * o; q[4] += nz * o;
      nodes.set(k, q);
    }
  }
  // (a path that starts at one of them comes along with its end)
  const by = (x: number, z: number): [number, number] | null => {
    const q = nodes.get(at(x, z));
    if (!q) return null;
    const det = q[0] * q[2] - q[1] * q[1], dx = (q[2] * q[3] - q[1] * q[4]) / det, dz = (q[0] * q[4] - q[1] * q[3]) / det, far = Math.hypot(dx, dz), most = far > MOST * 1.3 ? (MOST * 1.3) / far : 1;
    return [dx * most, dz * most];
  };
  for (const s of roads) for (const p of s.p) {
    const n = p.length, to = new Float64Array(n), ways: [at: number, x: number, z: number][] = [], run = [0];
    let some = false;
    for (let i = 0; i < n; i += 2) {
      if (i) run.push(run[run.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]));
      const o = by(p[i], p[i + 1]);
      if (!o) continue;
      some = true; to[i] = o[0]; to[i + 1] = o[1];
      // what a crossing goes along this street, for the sake of the other, its next bends go with it, or there would be a kink
      const a = Math.max(0, i - 2), b = Math.min(n - 2, i + 2), dx = p[b] - p[a], dz = p[b + 1] - p[a + 1], d = Math.hypot(dx, dz) || 1, on = (o[0] * dx + o[1] * dz) / d;
      if (Math.abs(on) > 0.05) ways.push([run[i / 2], (dx / d) * on, (dz / d) * on]);
    }
    if (!some) continue;
    for (let i = 0; i < n; i += 2) {
      const near = ways.find((w) => Math.abs(w[0] - run[i / 2]) < 0.01);
      let x = to[i], z = to[i + 1];
      if (!near) for (const [w, a, b] of ways) { const g = 1 - Math.abs(w - run[i / 2]) / 16; if (g > 0) { x += a * g; z += b * g; } }
      p[i] += x; p[i + 1] += z;
    }
  }
  return moved;
}

/** A single house that stands out into a street, or across its line, as in many an old town: the street goes round it, or it would end there for all who drive. */
function aside(roads: Shape[], drive: Shape[], houses: Houses): number {
  const at = (x: number, z: number): string => `${Math.round(x * 5)},${Math.round(z * 5)}`, moved = new Map<string, [number, number]>(), bent = new Map<Float64Array, Float64Array>();
  const clear = (x: number, z: number): boolean => houses.wall(x, z, PASS) >= PASS && !inHouse(houses, x, z);
  for (const s of drive) for (const p of s.p) {
    if (p.length < 4) continue;
    const line = new Line(p), n = Math.floor(line.length / 2), off = new Float32Array(n + 1);
    if (n < 6) continue;
    const spot = (i: number): number[] => { const d = (i / n) * line.length; return [...line.at(d), ...line.way(d)]; };
    let some = false;
    for (let i = 1; i < n; i++) {
      const tight = (k: number): boolean => { const [x, z] = spot(k); return Math.max(Math.abs(x), Math.abs(z)) < REACH && houses.wall(x, z, PASS) < PASS; };
      if (!tight(i)) continue;
      let j = i;
      while (j + 1 < n && tight(j + 1)) j++;
      // to the side where less will do; where neither is free the street stays
      let best: number[] | null = null, least = STEP + 0.1;
      for (const side of [1, -1]) {
        const o: number[] = [];
        for (let k = i; k <= j; k++) { const [x, z, u, v] = spot(k); let q = 0; while (q <= STEP && !clear(x - v * q * side, z + u * q * side)) q += 0.4; o.push(q * side); }
        const most = Math.max(...o.map(Math.abs));
        if (most < least) { least = most; best = o; }
      }
      if (best) { best.forEach((o, k) => { off[i + k] = o; }); some = true; }
      i = j;
    }
    if (!some) continue;
    const reach = Math.ceil((EASE * n) / line.length), by = (f: number): number => {
      let a = 0;
      for (let k = Math.max(0, Math.floor(f) - reach); k <= Math.min(n, Math.ceil(f) + reach); k++) if (off[k]) { const g = Math.min(1, 1.15 * (0.5 + 0.5 * Math.cos((Math.PI * Math.min(reach, Math.abs(k - f))) / reach))) * off[k]; if (Math.abs(g) > Math.abs(a)) a = g; }
      return a * Math.min(1, (Math.min(f, n - f) * line.length) / n / 7); // (its ends stay where the next street meets it)
    };
    const to: number[] = [];
    let run = 0, k = 1;
    for (let i = 0; i < p.length; i += 2) {
      if (i) {
        const next = run + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
        for (; (k / n) * line.length < next - 0.6 && k < n; k++) if ((k / n) * line.length > run + 0.6) { const o = by(k); if (o || by(k - 1) || by(k + 1)) { const [x, z, u, v] = spot(k); to.push(x - v * o, z + u * o); } }
        run = next;
      }
      const o = by((run / line.length) * n), [u, v] = line.way(run);
      to.push(p[i] - v * o, p[i + 1] + u * o);
      if (o) moved.set(at(p[i], p[i + 1]), [-v * o, u * o]);
    }
    bent.set(p, Float64Array.from(to));
  }
  for (const s of roads) s.p.forEach((p, k) => {
    const to = bent.get(p);
    if (to) s.p[k] = to;
    else for (let i = 0; i < p.length; i += 2) { const m = moved.get(at(p[i], p[i + 1])); if (m) { p[i] += m[0]; p[i + 1] += m[1]; } }
  });
  return bent.size;
}
