// WHO SITS AND WHO SELLS IN THE STREET: tables before the places that serve food, and stalls and barrows where things are sold from the edge of the road. The
// habits are those of photocopy/folk_spots.py; what puts up the tables and works the stalls is the viewer's own (doings-lay.ts).
import type { Plot } from './plot';
import { ASPHALT, COBBLE, PAVING, SOIL } from './ground';
import { dice } from './plot';
import { Files as Filed } from './roads-net';

const among = (t: Record<string, number>, cc: string, or: number): number => { for (const [k, v] of Object.entries(t)) if (k.includes(cc)) return v; return or; };
/** how many places to eat and drink have tables outside: 1 all but a few */
const TABLES = { 'FR IT ES GR PT HR MT CY AL ME': 1, 'BE NL DE AT CH CZ HU DK SI SK LU AD MC SM RS BG TR IL LB BA MK XK': 0.75, 'PL SE NO FI GB IE EE LV LT RO UA GE AM RU IS BY MD AZ AR UY': 0.55, 'EG MA TN DZ JO PS SY IR': 0.6, 'VN TH MY ID KH LA PH SG MM TW CN KR': 0.45, 'AU NZ BR MX CO PE CL ZA CU PR CR': 0.5, 'US CA JP HK': 0.28, 'AE QA KW BH OM SA': 0.3, 'IN PK BD NP LK': 0.2 };
/** how much is sold from the street's edge */
const SELLS = { 'NG GH SN ML BF NE TG BJ CI CM GN SL LR GM GW TD CF CG CD GA AO KE TZ UG RW BI ET ER DJ SO SD SS ZM ZW MW MZ MG HT IN PK BD NP LK': 1, 'TH VN KH LA MM ID MY PH TL': 0.8, 'MX GT HN SV NI CR PA CO VE EC PE BO PY BR DO': 0.6, 'EG MA TN DZ LY JO SY IQ IR YE AF TR': 0.5, 'JM TT CU UZ TJ TM KG KZ MN GE AM AZ AL': 0.3, 'CL UY AR ZA BW NA SG IL CN HK TW': 0.14 };

interface Folk { out?: number; sit?: number }
/** `rows`, `first`: the walls of the houses, sixteen numbers each, those on a street before the rest (openings.ts, readWall); `shops` by the number a wall gives. `low` is 255 under a roof. */
export function outdoors(plot: Plot, folk: Folk, rows: Float32Array, first: number, shops: { n: string | null; k: number }[], classes: Uint8Array, low: Uint8Array, views: { x: number; z: number; yaw: number }[], bays: readonly (readonly [number, number, number, ...unknown[]])[] = []): unknown[] {
  const cc = plot.kit.cc, n = Math.round(Math.sqrt(classes.length)), H = 512, out: unknown[] = [], taken: number[][] = [], roll = (x: number, z: number, k: number): number => { const [ex, ez] = plot.frame.corner; return dice(Math.round((x - ex) * 2), Math.round((z - ez) * 2), k); };
  const cls = (x: number, z: number): number => (Math.max(Math.abs(x), Math.abs(z)) < H - 6 ? classes[Math.floor(((z + H) / (2 * H)) * n) * n + Math.floor(((x + H) / (2 * H)) * n)] : -1);
  // (nor among the cars before a row of shops, whose bays have no kerb round them there)
  const parked = new Filed<readonly [number, number, number, ...unknown[]]>(12);
  for (const b of bays) parked.put(b, b[0], b[1]);
  const bay = (x: number, z: number): boolean => parked.near(x, z, 3.6).some(([a, b, yaw]) => { const p = x - a, q = z - b, along = p * Math.sin(yaw) + q * Math.cos(yaw), aside = p * Math.cos(yaw) - q * Math.sin(yaw); return Math.abs(along) < 3.1 && Math.abs(aside) < 1.6; });
  const ok = (x: number, z: number): boolean => { const c = cls(x, z); return !bay(x, z) && (c === PAVING || c === COBBLE || c === SOIL) && low[Math.floor(z + H) * 1024 + Math.floor(x + H)] !== 255; };
  const tarred = (x: number, z: number, r: number): boolean => { for (let i = 0; i < 8; i++) if (cls(x + Math.cos(i * 0.7854) * r, z + Math.sin(i * 0.7854) * r) === ASPHALT) return true; return false; };
  const apart = (x: number, z: number, d: number): boolean => taken.every((t) => (t[0] - x) ** 2 + (t[1] - z) ** 2 > d * d);
  const tables = among(TABLES, cc, 0.3) * (folk.sit ?? 1), sells = among(SELLS, cc, 0) * (folk.out ?? 1) * (plot.living === 'city' ? 1 : plot.living === 'suburb' ? 0.35 : 0.5), stalls: number[][] = [], fronts: number[][] = [];
  for (let r = 0; r < first; r++) {
    const o = r * 16, code = Math.round(rows[o + 7]), L = rows[o + 1];
    if (code % 4 !== 3 || (code >> 2) % 4 !== 1) continue; // (a front with shops in it)
    const many = Math.max(1, code >> 5), dx = rows[o + 14], dz = rows[o + 15];
    for (let i = 0; i < many; i++) { const u = ((i + 0.5) * L) / many, x = rows[o + 12] + dx * u, z = rows[o + 13] + dz * u; if (Math.hypot(x, z) < 420) fronts.push([x, z, -dz, dx, shops[Math.round(rows[o + 11]) + i - first]?.k ?? 7, L / many, Math.round(rows[o + 11]) + i - first]); }
  }
  fronts.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2);
  let made = 0;
  for (const [x0, z0, u, v, kind, wide, id] of fronts) {
    if (kind < 3 && made < 60 && roll(x0, z0, 1) < Math.min(0.92, tables * [1.25, 1.6, 1.1][kind]) && tables > 0.08) {
      let from = 0.5, room = 0;
      while (from < 2.6 && !ok(x0 + u * from, z0 + v * from)) from += 0.25;
      const x = x0 + u * Math.max(from - 0.7, 0), z = z0 + v * Math.max(from - 0.7, 0);
      for (let d = 0.9; d < 5.5; d += 0.5) { if (!ok(x + u * d, z + v * d)) break; room = d; }
      if (room < 2.4 || !apart(x, z, 4.5)) continue;
      const at: number[] = [];
      for (let r = 0; r < (room > 4.4 ? 2 : 1); r++) for (let i = 0, m = Math.min(Math.max(1, Math.floor(wide / 1.75)), 2 + Math.floor(roll(x, z, 2 + r) * 3)); i < m; i++) {
        const o = (i - (m - 1) / 2) * 1.75 + (roll(x, z, 5 + i) - 0.5) * 0.2, d = 1.05 + 1.7 * r, cx = x + u * d - v * o, cz = z + v * d + u * o, two = [-1, 1].map((s) => [cx - v * 0.62 * s, cz + u * 0.62 * s, Math.atan2(v * s, -u * s)]);
        if (two.every((q) => ok(q[0], q[1]))) at.push(...two.flat());
      }
      if (at.length < 6) continue;
      taken.push([x, z]); made++;
      out.push({ do: 'cafe', n: +((at.length / 3) * 0.62).toFixed(1), hours: kind === 2 ? 'night' : 'meals', at: at.map((q) => +q.toFixed(2)), ...(shops[id]?.n ? { name: shops[id].n } : {}) });
    } else if (sells && stalls.length < 70 * sells && roll(x0, z0, 11) < 0.42 * sells / (1 + (Math.hypot(x0, z0) / 260) ** 2)) {
      // before a shop, its back to the wall, where somebody can still walk by
      const x = x0 + u * 1.3 - v * wide * 0.5, z = z0 + v * 1.3 + u * wide * 0.5;
      if ([0, 1.2, 2.2].every((d) => ok(x + u * d, z + v * d)) && apart(x, z, 3.2)) { stalls.push([x, z, Math.atan2(u, v)]); taken.push([x, z]); }
    }
  }
  // and by themselves along the edge of a road, where there is open ground beside it: most of them where one first looks
  if (sells) {
    const eyes = [[0, 0], ...views.flatMap((v) => { const a = (v.yaw * Math.PI) / 180; return [[v.x + Math.sin(a) * 22, v.z - Math.cos(a) * 22]]; })], edge: number[][] = [];
    for (const s of plot.map.segment ?? []) if (s.kind === 2 && /^(primary|secondary|tertiary|residential|unclassified|living_street|service|unknown)$/.test(String(s.props.class))) for (const p of s.p) for (let i = 0, left = 3; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], L = Math.hypot(dx, dz) || 1, u = dx / L, v = dz / L;
      for (; left < L; left += 4) {
        const cx = p[i] + u * left, cz = p[i + 1] + v * left, d = Math.min(...eyes.map(([x, z]) => Math.hypot(x - cx, z - cz)));
        if (d > 170 || roll(cx, cz, 21) > 0.75 * sells) continue;
        // (along both sides of the street one looks down)
        for (const side of d < 45 ? [1, -1] : [roll(cx, cz, 22) < 0.5 ? 1 : -1])
          for (let o = 2; o < 9; o += 0.4) { const x = cx - v * o * side, z = cz + u * o * side; if (cls(x, z) !== ASPHALT) { edge.push([x, z, Math.atan2(v * side, -u * side), d]); break; } }
      }
      left -= L;
    }
    // where one looks from a first view, 9 to 55 m ahead; and nobody sells right before one's feet
    const ahead = views.map((v) => { const a = (v.yaw * Math.PI) / 180, p = Math.sin(a), q = -Math.cos(a); return (x: number, z: number): [number, number] => [(x - v.x) * p + (z - v.z) * q, (z - v.z) * p - (x - v.x) * q]; });
    const seen = (x: number, z: number): number => ahead.findIndex((to) => { const [f, e] = to(x, z); return f > 9 && f < 55 && Math.abs(e) < 0.8 * f; }), near = (x: number, z: number): boolean => ahead.some((to) => { const [f, e] = to(x, z); return Math.hypot(f, e) < 6 || (f > 0 && f < 18 && Math.abs(e) < 3); });
    const put = ([x0, z0, yaw]: number[], gap: number): boolean => {
      const p = Math.sin(yaw), q = Math.cos(yaw);
      for (const back of [0.9, 1.4, 2, 2.8]) {
        const x = x0 - p * back, z = z0 - q * back;
        if (!ok(x, z) || !apart(x, z, 3.1 + gap * roll(x0, z0, 23)) || tarred(x, z, 1.1) || !ok(x - p * 1.6, z - q * 1.6) || !ok(x - q * 1.2, z + p * 1.2) || !ok(x + q * 1.2, z - p * 1.2) || near(x, z)) continue;
        stalls.push([x, z, yaw]); taken.push([x, z]);
        return true;
      }
      return false;
    };
    edge.sort((a, b) => a[3] - b[3]);
    const count = views.map((_, i) => stalls.filter(([x, z]) => seen(x, z) === i).length);
    for (const e of edge) { const i = seen(e[0], e[1]); if (i >= 0 && count[i] < 9 * sells && put(e, 2)) count[i]++; }
    const want = Math.min(80, stalls.length + 45 * sells);
    for (const e of edge) if (stalls.length >= want) break; else put(e, 5);
  }
  if (stalls.length) out.push({ do: 'stall', n: +(stalls.length * 0.85).toFixed(1), hours: sells > 0.4 ? 'street' : 'market', at: stalls.flat().map((q) => +q.toFixed(2)), kin: 'local' });
  return out;
}
