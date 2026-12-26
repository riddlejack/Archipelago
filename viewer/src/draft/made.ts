// WHAT PEOPLE BUILT BY HAND, IN A ROUGH COPY. The map tells the Eiffel Tower as a dozen slabs that hang in the air, and the Opera House as a box. In the shared
// world (earth/) both stand as somebody made them after photos, and photocopy/teletowers.json has the great television towers. viewer/tools/made.py bakes them all once, each into
// a file of its own; here those that lie in a draft or stand on its horizon are fetched and put up among what carries its bridges (bridges.ts), and the map's own houses in
// their places go. The great bridges come from photocopy/farspans.json. What stands miles off comes without what is too small to be seen from here.
import { json, bytes } from '../ask';
import type { WorldDoc } from '../load';
import type { Frame } from './frame';
import { gunzip } from './pmtiles';
import type { Files, Plot, Shape } from './plot';

interface Row { id: string; at: [number, number]; top: number; /** metres from which it is seen for what it is; 0 for what is only of its own street */ far: number; corners: number; reach: number; /** it looks the same from everywhere */ one?: boolean }
/** One thing in a file: about its own spot, its foot on the ground there. */
interface Told {
  name: string; at: [number, number]; top: number; reach: number;
  /** the ground it takes where it stands instead of the map's own; `open` if one walks about under it */
  hull?: number[]; open?: boolean;
  /** circles where nobody can stand: x, z, how wide */
  way?: number[];
  /** a bridge stands on the water under it: spots along that, from its own */
  over?: number[];
  /** where its road begins and ends, how high over the water it lies and how broad it is */
  road?: number[];
  corners?: number; triangles?: number; spans?: number; low?: number[]; wide?: number[]; fronts?: number[][]; members?: number; groups?: number;
}
export interface Made extends Told { x: number; z: number; /** its hull, where it stands */ takes: number[] | null; part: { [K in typeof ORDER[number][0]]: Float32Array | Uint32Array | Uint16Array | Int8Array | Uint8Array };
  /** raised by rule (great/find.ts): its corners are plain metres and its triangles plain numbers; how high its floor lies, and how far its foundation goes down below that */ raw?: true; foot?: number; deep?: number }

/** In a file one after the other (made.py), so many numbers to a corner, a triangle, a member, a group or a span. */
const ORDER = [['arc', Float32Array, 'corners', 1], ['water', Float32Array, 'corners', 1], ['index', Uint32Array, 'triangles', 3], ['members', Float32Array, 'members', 12], ['groups', Float32Array, 'groups', 9], ['spans', Float32Array, 'spans', 8],
  ['position', Uint16Array, 'corners', 3], ['normal', Int8Array, 'corners', 3], ['stuff', Uint8Array, 'corners', 1], ['colour', Uint8Array, 'corners', 3], ['size', Uint8Array, 'corners', 1]] as const;
/** As far off as it is built with all it has, and what a copy bears of that: a whole downtown has a hundred of them. */
const NEAR = 1200, MOST = 1.2e6, FAR = 16, FRONTS = 32, MOST_FRONTS = 220, INLAY = 19, FAIENCE = 25;
let index: Promise<Row[]> | null = null;

/** What a file holds. */
export function read(b: ArrayBuffer, frame: Frame): Made[] {
  const u = new Uint8Array(b), end = u.indexOf(10), all = JSON.parse(new TextDecoder().decode(u.subarray(0, end))) as Told[], parts: Record<string, never>[] = all.map(() => ({}));
  let o = Math.ceil((end + 1) / 4) * 4;
  for (const [name, Kind, of, each] of ORDER) {
    for (const [i, t] of all.entries()) { const n = (t[of] ?? 0) * each; (parts[i] as Record<string, unknown>)[name] = new Kind(b, o, n); o += n * Kind.BYTES_PER_ELEMENT; }
    o = Math.ceil(o / 4) * 4;
  }
  return all.map((t, i) => { const [x, z] = frame.plan(...t.at); return { ...t, x, z, takes: t.hull ? t.hull.map((v, k) => v + (k % 2 ? z : x)) : null, part: parts[i] as unknown as Made['part'] }; });
}

/** What stands near a spot or on its horizon. Nothing where the site has no such files. */
export async function handmade(data: string, frame: Frame, reach: number): Promise<Made[]> {
  const all = await (index ??= json<Row[]>(`${data}tall/made/index.json`).catch(() => []));
  let much = 0;
  const seen = all.map((r) => { const [x, z] = frame.plan(...r.at); return { r, d: Math.hypot(x, z) }; }).filter(({ r, d }) => d < Math.max(r.far, reach + r.reach)).sort((a, b) => a.d / a.r.top - b.d / b.r.top);
  const near = seen.filter((q) => q.d < NEAR + q.r.reach), far = seen.filter((q) => q.d >= NEAR + q.r.reach && q.r.far).slice(0, FAR), got = await Promise.all([...near, ...far].map(async ({ r, d }) => {
    const full = d < NEAR + r.reach && (much += r.corners) < MOST;
    if (!full && !r.far) return []; // (a street's own fountain, and there is much else)
    return bytes(`${data}tall/made/${r.id}${full || r.one ? '' : d < 5000 ? '-2' : '-6'}.gz`).then(gunzip).then((b) => read(b, frame)).catch((e) => { console.warn('draft: not to be had', r.id, e); return []; });
  }));
  return got.flat();
}

/** How much of an outline lies in a hull, the corners of both in order: 0 to 1. */
function share(p: ArrayLike<number>, hull: number[]): number {
  let l = Array.from(p), sign = 0;
  const twice = (q: ArrayLike<number>): number => { let a = 0; for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) a += (q[j] - hull[0]) * (q[i + 1] - hull[1]) - (q[i] - hull[0]) * (q[j + 1] - hull[1]); return a; };
  const whole = Math.abs(twice(l));
  sign = Math.sign(twice(hull)) || 1;
  for (let i = 0, j = hull.length - 2; i < hull.length && l.length; j = i, i += 2) {
    const ax = hull[j], az = hull[j + 1], dx = hull[i] - ax, dz = hull[i + 1] - az, out: number[] = [], side = (x: number, z: number): number => sign * (dx * (z - az) - dz * (x - ax));
    for (let k = 0, m = l.length - 2; k < l.length; m = k, k += 2) {
      const a = side(l[m], l[m + 1]), b = side(l[k], l[k + 1]);
      if (a >= 0 !== b >= 0) { const t = a / (a - b); out.push(l[m] + (l[k] - l[m]) * t, l[m + 1] + (l[k + 1] - l[m + 1]) * t); }
      if (b >= 0) out.push(l[k], l[k + 1]);
    }
    l = out;
  }
  return whole > 0 && l.length ? Math.abs(twice(l)) / whole : 0;
}
const inside = (hull: number[], x: number, z: number): boolean => { let on = false; for (let i = 0, j = hull.length - 2; i < hull.length; j = i, i += 2) if (hull[i + 1] > z !== hull[j + 1] > z && x < ((hull[j] - hull[i]) * (z - hull[i + 1])) / (hull[j + 1] - hull[i + 1]) + hull[i]) on = !on; return on; };
const box = (p: ArrayLike<number>): [number, number, number, number] => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); c = Math.max(c, p[i]); b = Math.min(b, p[i + 1]); d = Math.max(d, p[i + 1]); } return [a, b, c, d]; };

/** The thing that stands in the place of an outline of the map's, if one does. */
export function instead(all: Made[], p: ArrayLike<number>): Made | undefined {
  const [a, b, c, d] = box(p);
  return all.find((t) => {
    if (!t.takes || Math.abs(t.x - (a + c) / 2) > t.reach + c - a || Math.abs(t.z - (b + d) / 2) > t.reach + d - b) return false;
    const s = share(p, t.takes);
    return s > (inside(t.takes, (a + c) / 2, (b + d) / 2) ? 0.35 : 0.5);
  });
}

/** The map's own houses there are not built. They stay on the map, for people know their names and walk round them; but for those that one walks about under, which are given back apart. */
export function cleared(all: Made[], map: Plot['map']): Shape[] {
  if (!all.some((t) => t.takes)) return [];
  const under: Shape[] = [];
  map.building_part = map.building_part?.filter((s) => !s.p[0] || !instead(all, s.p[0]));
  map.building = map.building?.filter((s) => {
    const t = s.p[0] && instead(all, s.p[0]);
    if (!t) return true;
    s.props.made = t.name; s.props.height = Math.max(...all.filter((q) => Math.hypot(q.x - t.x, q.z - t.z) < Math.max(20, t.reach)).map((q) => q.top));
    if (t.open) under.push(s);
    return !t.open;
  });
  return under;
}

/** How high its foot lies. */
export function footing(t: Made, ground: Plot['ground']): number {
  if (t.foot !== undefined) return t.foot;
  if (!t.over) return ground(t.x, t.z);
  let y = Infinity;
  for (let i = 0; i < t.over.length; i += 2) y = Math.min(y, ground(t.x + t.over[i], t.z + t.over[i + 1]));
  return y;
}

/** How high the road of a great bridge lies at a spot of it, as it was built (farspans.py); null off it. A copy's own piece of that road goes up there: the map tells no height, and the Golden Gate's ran down into the water. */
export function roadway(all: Made[], ground: Plot['ground']): ((x: number, z: number) => number | null) | null {
  const each = all.flatMap((t) => {
    if (!t.over || !t.road || Math.hypot(t.x, t.z) > 1000 + t.reach) return [];
    const [ax, az, bx, bz, deck, wide] = t.road, L = Math.hypot(bx - ax, bz - az), u = (bx - ax) / L, v = (bz - az) / L, n = t.over.length, s0 = (t.over[0] - ax) * u + (t.over[1] - az) * v, s1 = (t.over[n - 2] - ax) * u + (t.over[n - 1] - az) * v;
    return [{ x: t.x + ax, z: t.z + az, u, v, L, deck, wide, s0: Math.min(s0, s1), s1: Math.max(s0, s1), y: footing(t, ground) }];
  });
  return each.length ? (x, z) => {
    for (const b of each) {
      const s = (x - b.x) * b.u + (z - b.z) * b.v, t = Math.abs((z - b.z) * b.u - (x - b.x) * b.v);
      if (s < -5 || s > b.L + 5 || t > b.wide / 2 + 9) continue;
      return b.y + b.deck + 0.12 - Math.min(12, 0.2 * b.deck) * Math.max(0, (b.s0 - s) / Math.max(b.s0, b.L - b.s1, 1), (s - b.s1) / Math.max(b.s0, b.L - b.s1, 1));
    }
    return null;
  } : null;
}

/** They go in with what carries the bridges, each on the ground of its own spot. */
export function stood(all: Made[], files: Files, doc: Partial<WorldDoc>, ground: Plot['ground']): void {
  if (!all.length) return;
  const feet = all.map((t) => footing(t, ground)), had = doc.bridges?.mesh, own = <T>(k: string): T | null => (had ? ((had as unknown as Record<string, string>)[k] ? files[(had as unknown as Record<string, string>)[k]] : null) as T : null), n0 = had?.vertices ?? 0, i0 = own<Uint32Array>('index')?.length ?? 0;
  const n = all.reduce((s, t) => s + (t.corners ?? 0), n0), tri = all.reduce((s, t) => s + 3 * (t.triangles ?? 0), i0);
  if (n > n0) {
    const P = new Float32Array(n * 3), N = new Int8Array(n * 3), S = new Uint8Array(n), C = new Uint8Array(n * 3), Z = new Uint8Array(n), W = new Float32Array(n), A = new Float32Array(n).fill(-1e6), I = new Uint32Array(tri), spans = [...(own<Float32Array>('spans') ?? [])], fronts: number[][] = [...(had?.fronts ?? [])];
    for (const [k, a] of [['position', P], ['normal', N], ['stuff', S], ['colour', C], ['size', Z], ['water', W], ['arc', A], ['index', I]] as const) { const was = own<ArrayLike<number>>(k); if (was) a.set(was); }
    let v = n0, i = i0;
    for (const [j, t] of all.entries()) {
      const m = t.part, c = t.corners ?? 0, [lx, ly, lz] = t.low ?? [], [wx, wy, wz] = t.wide ?? [], y = feet[j], from = fronts.length, q = m.position, of = m.index;
      if (!c) continue;
      if (t.raw) {
        for (let k = 0; k < c * 3; k += 3) { P[v * 3 + k] = q[k] + t.x; P[v * 3 + k + 1] = q[k + 1] + y; P[v * 3 + k + 2] = q[k + 2] + t.z; }
        S.set(m.stuff, v); N.set(m.normal, v * 3); C.set(m.colour, v * 3); Z.set(m.size, v); A.set(m.arc, v); W.set(m.water, v);
        for (let k = 0; k < of.length; k++) I[i + k] = of[k] + v;
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; // (what is out of sight is not drawn, so each says where it stands)
        for (let k = 0; k < c * 3; k++) { const e = k % 3, a = P[v * 3 + k]; if (a < lo[e]) lo[e] = a; if (a > hi[e]) hi[e] = a; }
        spans.push(i, of.length, ...lo, ...hi);
        v += c; i += of.length;
        continue;
      }
      for (let k = 0; k < c; k++) {
        const o = (v + k) * 3;
        P[o] = t.x + lx + (q[k * 3] / 65535) * wx; P[o + 1] = y + ly + (q[k * 3 + 1] / 65535) * wy; P[o + 2] = t.z + lz + (q[k * 3 + 2] / 65535) * wz;
        const s = m.stuff[k]; // (rows of windows that somebody laid out are numbered through)
        S[v + k] = s < FRONTS || !from ? s : s - FRONTS + from < MOST_FRONTS ? s + from : 14;
      }
      N.set(m.normal, v * 3); C.set(m.colour, v * 3); Z.set(m.size, v); A.set(m.arc, v);
      for (let k = 0; k < c; k++) { const s = m.stuff[k], f = m.water[k]; W[v + k] = s >= FRONTS || ((s === INLAY || s === FAIENCE) && f > -9e3) ? f + y : f; } // (storeys are counted from the ground it stands on)
      for (let k = 0, at = 0; k < of.length; k++) { at = (at + of[k]) >>> 0; I[i + k] = at + v; }
      for (let k = 0; k < m.spans.length; k += 8) spans.push(m.spans[k] + i, m.spans[k + 1], m.spans[k + 2] + t.x, m.spans[k + 3] + y, m.spans[k + 4] + t.z, m.spans[k + 5] + t.x, m.spans[k + 6] + y, m.spans[k + 7] + t.z);
      if (t.fronts) fronts.push(...t.fronts.slice(0, Math.max(0, MOST_FRONTS - from)));
      v += c; i += of.length;
    }
    Object.assign(files, { 'br_position.gzb': P, 'br_normal.gzb': N, 'br_stuff.gzb': S, 'br_colour.gzb': C, 'br_size.gzb': Z, 'br_water.gzb': W, 'br_arc.gzb': A, 'br_index.gzb': I, 'br_spans.gzb': Float32Array.from(spans) });
    doc.bridges = { tide: 0.4, ...doc.bridges, mesh: { vertices: n, position: 'br_position.gzb', normal: 'br_normal.gzb', stuff: 'br_stuff.gzb', colour: 'br_colour.gzb', size: 'br_size.gzb', water: 'br_water.gzb', arc: 'br_arc.gzb', index: 'br_index.gzb', spans: 'br_spans.gzb', ...(fronts.length ? { fronts } : {}) } };
  }
  const count = all.reduce((s, t) => s + (t.members ?? 0), 0);
  if (count) {
    const M = new Float32Array(count * 12), G: number[] = [];
    let o = 0;
    for (const [j, t] of all.entries()) {
      const m = t.part.members, g = t.part.groups, y = feet[j];
      for (let k = 0; k < m.length; k++) { const e = k % 12; M[o * 12 + k] = m[k] + (e === 0 || e === 4 ? t.x : e === 1 || e === 5 ? y : e === 2 || e === 6 ? t.z : 0); }
      for (let k = 0; k < g.length; k += 9) G.push(g[k] + o, g[k + 1], g[k + 2], g[k + 3] + t.x, g[k + 4] + y, g[k + 5] + t.z, g[k + 6] + t.x, g[k + 7] + y, g[k + 8] + t.z);
      o += m.length / 12;
    }
    files['br_members.gzb'] = M; files['br_groups.gzb'] = Float32Array.from(G);
    doc.bridges = { tide: 0.4, ...doc.bridges, members: { count, file: 'br_members.gzb', groups: 'br_groups.gzb' } };
  }
  const way = all.flatMap((t) => { const l: [number, number, number][] = []; if (Math.hypot(t.x, t.z) < 700) for (let k = 0; k < (t.way?.length ?? 0); k += 3) l.push([+(t.way![k] + t.x).toFixed(1), +(t.way![k + 1] + t.z).toFixed(1), t.way![k + 2]]); return l; });
  if (way.length) doc.inTheWay = [...(doc.inTheWay ?? []), ...way];
}
