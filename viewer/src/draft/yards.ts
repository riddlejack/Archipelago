// WHERE PEOPLE LIVE ON LAWNS: which houses have a garage and on which of their walls, and what lies between a house and its street: the drive
// and the car on it, the strip of grass with the walk behind it. The map seldom says any of this; how common it is there does.
import { PAVING, area } from './roads-ground';
import { CONCRETE, POINT, SLABS, TAR, BLOCKS, type Kerbs } from './roads-kerbs';
import { LAWNED } from './ground';
import { PORCH } from './houses-fronts';
import { Files, luckOf } from './roads-net';
import { windowed } from './trade-words';
import type { Field } from './roads-field';
import { dice, roadClass, turn, type Plot, type Yards } from './plot';

/** how many houses have a garage that looks on the street, how many of those are for two cars, what drives are laid with: concrete, tar, blocks */
const HAVE: Record<string, [garage: number, two: number, stone: [number, number][]]> = {
  US: [0.86, 0.75, [[CONCRETE, 0.72], [TAR, 0.28]]], CA: [0.82, 0.7, [[CONCRETE, 0.35], [TAR, 0.5], [BLOCKS, 0.15]]], AU: [0.84, 0.72, [[CONCRETE, 0.8], [BLOCKS, 0.2]]], NZ: [0.84, 0.68, [[CONCRETE, 0.85], [TAR, 0.15]]], ZA: [0.8, 0.7, [[BLOCKS, 0.85], [CONCRETE, 0.15]]],
  GB: [0.42, 0.12, [[BLOCKS, 0.5], [TAR, 0.35], [CONCRETE, 0.15]]], IE: [0.4, 0.15, [[TAR, 0.5], [BLOCKS, 0.35], [CONCRETE, 0.15]]], FR: [0.5, 0.15, [[CONCRETE, 0.4], [TAR, 0.3], [BLOCKS, 0.3]]], DE: [0.35, 0.15, [[BLOCKS, 1]]], NL: [0.3, 0.05, [[BLOCKS, 1]]], BE: [0.6, 0.1, [[BLOCKS, 1]]],
  SE: [0.35, 0.3, [[TAR, 0.6], [BLOCKS, 0.4]]], NO: [0.35, 0.3, [[TAR, 0.8], [BLOCKS, 0.2]]], DK: [0.3, 0.2, [[BLOCKS, 0.8], [TAR, 0.2]]], FI: [0.3, 0.2, [[TAR, 0.7], [BLOCKS, 0.3]]], MX: [0.4, 0.3, [[CONCRETE, 1]]], CL: [0.4, 0.3, [[CONCRETE, 1]]],
};
/** of a hundred quiet streets there: with a strip of grass before the walk, and with no walk at all */
const WALKS: Record<string, [strip: number, none: number]> = { US: [0.52, 0.3], CA: [0.5, 0.25], AU: [0.85, 0.08], NZ: [0.85, 0.02], ZA: [0.6, 0.3], GB: [0.18, 0], IE: [0.3, 0] };
const QUIET = new Set(['residential', 'unclassified', 'living_street', 'tertiary']);
const HOME = /^(|house|detached|semidetached_house|residential|bungalow|farm|terrace|villa)$/;
const NEAR = 500;
/** how deep a porch is: none, over the door, all along */
export const PORCHED = [0, 1.4, 2.1];

interface Wall { x: number; z: number; dx: number; dz: number; L: number }
/** The long straight walls of an outline, points that say nothing left out; the way out is to the right of (dx, dz) as houses-raise.ts has it. */
function walls(p: ArrayLike<number>): Wall[] {
  const n = p.length / 2, way = turn(p) > 0 ? -1 : 1, out: Wall[] = [];
  for (let k = 0; k < n; k++) {
    const i = way > 0 ? k : (n - k) % n, j = (i + way + n) % n, x = p[i * 2], z = p[i * 2 + 1], ex = p[j * 2] - x, ez = p[j * 2 + 1] - z, L = Math.hypot(ex, ez), last = out[out.length - 1];
    if (L < 0.05) continue;
    if (last && Math.abs(last.dx * ez - last.dz * ex) / L < 0.05 && last.dx * ex + last.dz * ez > 0) { last.L = Math.hypot(p[j * 2] - last.x, p[j * 2 + 1] - last.z); continue; }
    out.push({ x, z, dx: ex / L, dz: ez / L, L });
  }
  return out;
}

/** Which houses have a garage on the street, and where: on the wing that comes nearest to it, or at one end of the front. */
export function yards(plot: Plot): Yards {
  const have = HAVE[plot.kit.cc], out: Yards = {};
  if (!have || plot.living === 'city') return out;
  const lines: [number, number, number, number][] = [], drives: number[][] = [];
  for (const s of plot.map.segment ?? []) if (s.kind === 2 && s.props.subtype === 'road') {
    const c = roadClass(s), list = QUIET.has(c) ? lines : c === 'service' ? drives : null;
    if (list) for (const p of s.p) for (let i = 0; i + 3 < p.length; i += 2) if (Math.min(Math.abs(p[i]), Math.abs(p[i + 2])) < NEAR + 80 && Math.min(Math.abs(p[i + 1]), Math.abs(p[i + 3])) < NEAR + 80) list.push([p[i], p[i + 1], p[i + 2], p[i + 3]]);
  }
  const cells = new Map<number, [number, number, number, number][]>(), C = 40, key = (x: number, z: number): number => Math.floor(x / C) * 4096 + Math.floor(z / C);
  for (const l of lines) { const d = Math.hypot(l[2] - l[0], l[3] - l[1]), n = Math.ceil(d / 30); const seen = new Set<number>(); for (let i = 0; i <= n; i++) for (const a of [-C, 0, C]) for (const b of [-C, 0, C]) { const k = key(l[0] + ((l[2] - l[0]) * i) / n + a, l[1] + ((l[3] - l[1]) * i) / n + b); if (!seen.has(k)) { seen.add(k); (cells.get(k) ?? (cells.set(k, []), cells.get(k)!)).push(l); } } }
  const nearest = (x: number, z: number): [number, number, number] => {
    let best = 60, px = 0, pz = 0;
    for (const [ax, az, bx, bz] of cells.get(key(x, z)) ?? []) { const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(ax + dx * t - x, az + dz * t - z); if (d < best) { best = d; px = ax + dx * t; pz = az + dz * t; } }
    return [px, pz, best];
  };
  // how many of the houses there have a porch, and all along the front (the beds and the walk begin where it ends, so it is settled here)
  let every = 0, some = 0, whole = 0;
  for (const h of plot.kit.houses) if (h.area < 400) { const [u, v] = PORCH[h.family] ?? [0, 0]; every += h.share; some += h.share * u; whole += h.share * u * v; }
  const shops = (plot.map.place ?? []).filter((s) => windowed(s)).map((s) => [s.p[0][0], s.p[0][1]]);
  for (const s of plot.map.building ?? []) {
    if (s.kind !== 3 || !HOME.test(String(s.props.class ?? '')) || (s.props.subtype && s.props.subtype !== 'residential')) continue;
    const p = s.p[0], size = Math.abs(turn(p)) / 2;
    if (size < 75 || size > 620 || Math.max(Math.abs(p[0]), Math.abs(p[1])) > NEAR || dice(s.id, 'garage') > have[0]) continue;
    let cx = 0, cz = 0;
    for (let i = 0; i < p.length; i += 2) { cx += p[i]; cz += p[i + 1]; }
    cx /= p.length / 2; cz /= p.length / 2;
    const [sx, sz, d] = nearest(cx, cz);
    if (d > 48) continue;
    // (between the shops of a main street nobody drives into the front of a house)
    if (shops.filter(([x, z]) => Math.hypot(x - cx, z - cz) < 40).length > 2) continue;
    const ux = (sx - cx) / (d || 1), uz = (sz - cz) / (d || 1), front = walls(p).filter((w) => w.L > 3.3 && -w.dz * ux + w.dx * uz > 0.75).map((w) => ({ w, to: nearest(w.x + (w.dx * w.L) / 2, w.z + (w.dz * w.L) / 2)[2] }));
    if (!front.length) continue;
    // the wing of a garage stands forward and is as wide as one: else it is one end of the longest wall
    const first = Math.min(...front.map((f) => f.to)), two = dice(s.id, 'cars') < have[1] * Math.min(1, size / 170), want = two ? 6.4 : 3.8;
    let best = -1e9, w = front[0].w;
    for (const f of front) { if (f.to > first + 9) continue; const v = (f.w.L >= 5.3 && f.w.L < 8.6 ? 3 : f.w.L > 9 ? 1.6 : 0) - 0.25 * (f.to - first) + 0.4 * dice(s.id, Math.round(f.w.L * 4)); if (v > best) { best = v; w = f.w; } }
    if (w.L < 7.4 && front.length === 1) continue; // a narrow house: whoever lives there leaves the car in the street, or behind it
    const wide = Math.min(w.L, w.L - want < 2.4 ? w.L : want), pair = wide >= 5.7, nx = -w.dz, nz = w.dx;
    // the end that a drive on the map comes to, else either
    let end = dice(s.id, 'end') < 0.5 ? 0 : w.L - wide;
    for (const q of [0, w.L - wide]) { const x = w.x + w.dx * (q + wide / 2) + nx * 4, z = w.z + w.dz * (q + wide / 2) + nz * 4; if (drives.some(([ax, az, bx, bz]) => { const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * t - x, az + dz * t - z) < 3.5; })) end = q; }
    const m = end + wide / 2;
    // the front door is in the bay beside the garage (houses-raise.ts has it there)
    const rest = end > 0 ? end : w.L - wide, off = rest / Math.max(1, Math.round(rest / 3)) / 2 + wide / 2;
    let door = rest > 1.2 ? (end > 0 ? -off : off) : undefined, back = 0;
    // (a garage that is a wing of its own: the door is in the nearest bay of the wall beside it, farther back)
    if (door === undefined) for (const { w: v } of front.filter((f) => f.w !== w && f.w.L > 2.6 && f.w.dx * w.dx + f.w.dz * w.dz > 0.97).sort((p_, q_) => q_.w.L - p_.w.L)) {
      const u0 = (v.x - w.x) * w.dx + (v.z - w.z) * w.dz - m, away = (w.x - v.x) * nx + (w.z - v.z) * nz, bay = v.L / Math.max(1, Math.round(v.L / 3)) / 2, at = u0 + v.L / 2 > 0 ? u0 + bay : u0 + v.L - bay;
      if (away > -2.5 && away < 9 && Math.abs(at) > wide / 2 + 0.5 && Math.abs(at) < wide / 2 + 9) { door = at; back = away; break; }
    }
    out[s.id] = { x: w.x + w.dx * m, z: w.z + w.dz * m, nx, nz, half: pair ? 2.45 : 1.3, a: -wide / 2, b: wide / 2, ...(door !== undefined ? { door, back } : {}), ...(LAWNED.test(plot.kit.cc) && plot.living === 'suburb' ? { ...(door !== undefined && dice(s.id, 'porch') * every < some ? { porch: dice(s.id, 'whole') * some < whole ? 2 as const : 1 as const } : {}), front: front.filter((f) => f.to < first + 9 && f.w.L > 2.4).map((f) => f.w) } : {}) };
  }
  return out;
}

/** What a quiet street has beside its kerb: a walk along it, a strip of grass and then the walk, or no walk. */
export function beside(q: { seed: number; cls: string; name: string | null }, plot: Plot): 'walk' | 'strip' | 'none' {
  const w = WALKS[plot.kit.cc];
  if (!w || plot.living === 'city' || !QUIET.has(q.cls)) return 'walk';
  // (all streets without a name have the same: each piece of one is a street of its own to the map, and the walk changed its place where two of them met)
  const u = luckOf(q.name ? +q.seed.toFixed(4) : 0.5)(21);
  return u < w[0] || (u < w[0] + w[1] && plot.walked?.has(+q.seed.toFixed(4))) ? 'strip' : u < w[0] + w[1] ? 'none' : 'walk';
}

/** the strip of grass, the walk, and how far in from its edge the ground under it is still a lawn's: grass hangs over the edge, and nothing grey shows beside it */
const STRIP = 1.7, WALK = 1.5, IN = 0.32; // (IN: the ground under a walk is paved only so far in, or its half metres show beside the slabs)
/** Kerbs whose pavement is moved back behind a strip of grass, or taken away: the kerb stone stays, and the walk is laid as a path of its own. */
export function strips(k: Kerbs, field: Field, plot: Plot, solid: (x: number, z: number) => boolean): number[][] {
  const P = k.p, rings: number[][] = [], shops = new Files<ArrayLike<number>>(16);
  for (const q of plot.map.place ?? []) if (q.kind === 1) shops.put(q.p[0], q.p[0][0], q.p[0][1]);
  // (before a row of shops a quiet street is paved like any other)
  const trading = (x: number, z: number): boolean => { let c = 0; for (const q of shops.near(x, z, 20)) if ((q[0] - x) ** 2 + (q[1] - z) ** 2 < 400 && ++c > 1) return true; return false; };
  for (const run of [...k.runs]) {
    const [first, n] = run, how: ('walk' | 'strip' | 'none')[] = [];
    for (let i = first; i < first + n; i++) {
      const o = i * POINT, q = (field.read(P[o], P[o + 1]), field.ways[field.who]);
      how.push(!q || P[o + 7] > 0.5 || trading(P[o], P[o + 1]) ? 'walk' : beside(q, plot));
    }
    for (let a = 0; a < n;) {
      let b = a;
      while (b < n && how[b] === how[a]) b++;
      if (how[a] !== 'walk' && b - a > 5) {
        const l: number[] = [], r: number[] = [];
        let c = 0;
        const done = (): void => { if (c >= 4) { k.runs.push([k.p.length / POINT - c, c, run[2] === SLABS ? SLABS : CONCRETE, run[3], run[4], run[5], ...run.slice(6, 12), 0, run[13]]); rings.push([...l, ...r]); } else k.p.length -= c * POINT; c = 0; l.length = r.length = 0; };
        for (let i = first + a; i < first + b; i++) {
          const o = i * POINT, was = P[o + 4], x = P[o] + P[o + 2] * STRIP, z = P[o + 1] + P[o + 3] * STRIP, ex = x + P[o + 2] * WALK, ez = z + P[o + 3] * WALK;
          P[o + 4] = Math.min(was, 0.2);
          for (const e of [5, 10]) if (P[o + e] > 0.09) P[o + e] *= 0.75; // (before a lawn a town pours a low kerb that a wheel rolls over)
          // the walk stops at another street's tar, at a wall, and where a corner folds it
          const free = how[a] === 'strip' && was > 1.6 && field.read(ex, ez) > STRIP + WALK - 0.8 && !solid(ex, ez) && !solid(x, z);
          if (!free) { done(); continue; }
          k.p.push(x, z, P[o + 2], P[o + 3], WALK, 0.028, P[o + 6], 0, 0, 0, 0); c++;
          l.push(x + P[o + 2] * IN, z + P[o + 3] * IN); r.unshift(ex - P[o + 2] * IN, ez - P[o + 3] * IN);
        }
        done();
      }
      a = b;
    }
  }
  return rings;
}

export interface Drives { /** where cars stand on them: x, z and which way they look */ cars: [number, number, number][]; /** where they come to the street */ mouths: [number, number][]; rings: number[][] }
/** The drives themselves, laid from the kerb to the garage; and the kerb let down for them. */
export function drives(plot: Plot, all: Yards, field: Field, k: Kerbs, sq: { at: number[]; index: number[] }, half: number, high: number, solid: (x: number, z: number) => boolean): Drives {
  const out: Drives = { cars: [], mouths: [], rings: [] }, stone = HAVE[plot.kit.cc]?.[2], P = k.p, near = new Map<number, number[]>(), key = (x: number, z: number): number => Math.floor(x / 4) * 4096 + Math.floor(z / 4);
  k.runs.forEach(([first, n]) => { for (let i = first; i < first + n; i++) if (P[i * POINT + 5] > 0.05) { const q = key(P[i * POINT], P[i * POINT + 1]), l = near.get(q); if (l) l.push(i * POINT); else near.set(q, [i * POINT]); } });
  const round = (x: number, z: number): number[] => { const l: number[] = []; for (const a of [-4, 0, 4]) for (const b of [-4, 0, 4]) l.push(...(near.get(key(x + a, z + b)) ?? [])); return l; };
  for (const [id, g] of Object.entries(all)) {
    if (!stone && !g.lane) continue;
    // out of the garage straight to the street
    let L = 0;
    const tx = -g.nz, tz = g.nx, w = g.half + 0.35, e = g.half - 0.1;
    for (let s = 1; s < 46; s += 0.25) {
      const x = g.x + g.nx * s, z = g.z + g.nz * s;
      if (Math.max(Math.abs(x), Math.abs(z)) > half - 8 || solid(x + tx * e, z + tz * e) || solid(x - tx * e, z - tz * e)) break;
      if (field.read(x, z) < 0.02) { L = s; break; }
    }
    const q = L ? field.ways[field.who] : undefined;
    if (L < 4) { if (!L || field.ways[field.who]?.cls !== 'service') delete all[id]; continue; } // (one that no car could come to is none)
    const u = dice(id, 'drive');
    let kind = g.lane ? (g.paved ? SLABS : TAR) : stone![0][0], v = u;
    if (!g.lane) for (const [s, n] of stone!) { v -= n; if (v < 0) { kind = s; break; } }
    const ex = g.x + g.nx * L, ez = g.z + g.nz * L, kerb = round(ex, ez).filter((o) => Math.hypot(P[o] - ex, P[o + 1] - ez) < w + 2.4), walk = kerb.length ? Math.max(...kerb.map((o) => P[o + 4])) : 0;
    for (const o of kerb) { const off = Math.abs((P[o] - ex) * tx + (P[o + 1] - ez) * tz); P[o + 5] = Math.min(P[o + 5], 0.02 + (P[o + 10] - 0.02) * Math.min(1, Math.max(0, (off - w) / 1.1))); if (P[o + 4] <= 0.2) P[o + 10] = P[o + 5]; } // (a bare kerb stone has no pavement behind it to stay up: its back stood on alone as a fin)
    // behind a walk along the kerb it comes down from that; with grass there it runs on to the kerb itself
    const to = walk > 0.5 ? L - walk + 0.05 : L - (kerb.length ? 0.14 : -0.1), tone = 0.8 + 0.3 * dice(id, 'tone'), tint = kind === TAR ? [0.128 * tone, 0.126 * tone, 0.124 * tone] : kind === BLOCKS ? (u * 7 % 1 < 0.5 ? [0.24 * tone, 0.17 * tone, 0.14 * tone] : [0.26 * tone, 0.245 * tone, 0.225 * tone]) : [0.36 * tone, 0.345 * tone, 0.32 * tone];
    if (to < 2) continue;
    // where the street's own ground begins the town has poured the mouth of it in concrete, whatever the rest is
    const mouth = kind !== CONCRETE && !g.paved && kerb.length && /^(US|CA|AU|NZ)$/.test(plot.kit.cc) ? Math.max(to * 0.5, to - 2.3) : to, lay = (from: number, till: number, of: number, [r, g_, b_]: number[]): void => {
      // (fine enough to follow the ground where it comes down to the road: a broad slab would let it through in shards)
      const m = Math.max(2, Math.round((2 * w) / 0.6)), wide_ = w + (kerb.length && walk < 0.5 ? 0.63 : 0), ends = Array.from({ length: m + 1 }, (_, c) => { // (each strip of it as far as the kerb lies there: on a bend, or where it comes in askew, one corner lay out on the tar)
        const t = wide_ * ((2 * c) / m - 1);
        for (let d = -2.4; d < 1.6; d += 0.12) if (field.read(g.x + g.nx * (L + d) + tx * t, g.z + g.nz * (L + d) + tz * t) < 0.02) return d;
        return 0;
      }), n = Math.max(2, Math.round((till - from) / 0.6)), first = sq.at.length / 9;
      for (let i = 0; i <= n; i++) {
        const s = from + ((till - from) * i) / n, flare = kerb.length && walk < 0.5 ? Math.max(0, s - (to - 1.4)) * 0.45 : 0, y = 0.042 + (walk > 0.5 ? (high + 0.012) * Math.max(0, 1 - (to - s) / 0.6) : 0);
        for (let c = 0; c <= m; c++) { const t = (w + flare) * ((2 * c) / m - 1), v = s + ends[c] * Math.max(0, 1 - Math.max(0, to - s) / 2.6); sq.at.push(g.x + g.nx * v + tx * t, g.z + g.nz * v + tz * t, y, v, t, of, r, g_, b_); }
        if (i) for (let c = 0; c < m; c++) { const a = first + (i - 1) * (m + 1) + c, b = a + 1, d = a + m + 1, e = d + 1; sq.index.push(a, b, d, b, e, d); }
      }
    };
    lay(g.lane ? -0.5 : 0, mouth, kind, tint); // (a lane that bends there leaves no gap)
    if (mouth < to) lay(mouth, to, CONCRETE, [0.36 * tone, 0.35 * tone, 0.325 * tone]);
    out.rings.push([-1, 1, 1, -1].flatMap((t, i) => { const s = i < 2 ? 0 : to; return [g.x + g.nx * s + tx * (w - IN) * t, g.z + g.nz * s + tz * (w - IN) * t]; }));
    // (from the front door a walk leads round to the drive, a bed's breadth from the wall)
    if (g.door !== undefined && to > 3.5 && /^(US|CA|AU|NZ)$/.test(plot.kit.cc)) {
      const c = -g.door, e = Math.sign(c), hue = [0.36 * tone, 0.35 * tone, 0.325 * tone], out_ = PORCHED[g.porch ?? 0], from = out_ - (g.back ?? 0), bed = Math.max(0.9, from + (out_ ? 0.35 : 0.9)) + 0.5 * dice(id, 'bed'), free = [from + 0.6, from + 1.4, bed + 1.2].every((s) => [-0.6, 0, 0.6].every((t) => !solid(g.x + g.nx * s + tx * (c + t), g.z + g.nz * s + tz * (c + t))));
      if (free) for (const [s0, s1, t0, t1] of [[from, bed + 0.02, c - 0.55, c + 0.55], [bed, bed + 1.1, Math.min(e * w, c + 0.55 * e), Math.max(e * w, c + 0.55 * e)]]) {
        const n = Math.max(1, Math.round((s1 - s0) / 0.6)), m = Math.max(1, Math.round((t1 - t0) / 0.6)), first = sq.at.length / 9;
        for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const s = s0 + ((s1 - s0) * i) / n, t = t0 + ((t1 - t0) * j) / m; sq.at.push(g.x + g.nx * s + tx * t, g.z + g.nz * s + tz * t, 0.045, s, t, CONCRETE, ...hue); if (i && j) { const d = first + i * (m + 1) + j, b = d - m - 1; sq.index.push(b - 1, b, d - 1, b, d, d - 1); } }
        out.rings.push([[s0, t0], [s0, t1], [s1, t1], [s1, t0]].flatMap(([s, t]) => [g.x + g.nx * s + tx * t, g.z + g.nz * s + tz * t]));
      }
    }
    out.mouths.push([ex, ez]);
    // (nobody parks across the walk, which may lie behind a strip of grass)
    const room = L - (walk > 0.5 ? walk : q && beside(q, plot) === 'strip' ? STRIP + WALK + 0.3 : 0);
    if (room > 5.5 && !g.lane) for (const c of g.half > 2 ? [-1.2, 1.2] : [0]) if (dice(id, 'car', c) < 0.42) { const s = 2.8 + Math.min(3, room - 5.5) * dice(id, 'back', c), out_ = dice(id, 'nose', c) < 0.75 ? -1 : 1; out.cars.push([g.x + g.nx * s + tx * c, g.z + g.nz * s + tz * c, Math.atan2(g.nx * out_, g.nz * out_)]); }
  }
  return out;
}
export const laid = (of: Uint8Array, rings: number[][], half: number, n: number): void => { for (const r of rings) area(of, [r], PAVING, half, n, (was) => was === 255); };
