// PAVEMENTS AND WHATEVER IS LAID IN STONE: photocopy/paving.py and squares.py, for the draft. Kerbs run along the edge of the tar,
// lanes in old towns are paved from wall to wall, squares from edge to edge.
import { sides } from './facts-put';
import { Field, clipped, fill } from './roads-field';
import { BIG, Files, LOOSE, Line, WALK, lengthOf, type Habit, type Houses, type Knot, type Road, type Way } from './roads-net';
import { turn } from './turn';
import { within, type Plot, type Shape } from './plot';

export const CONCRETE = 0, SLABS = 1, SMALL = 2, SETTS = 3, TAR = 4, BLOCKS = 5, STONE = 6, /** stones as they were found */ COBBLES = 8, /** hewn ones on a street, where a pavement's are a mosaic */ ROWS = 9;
const small = (stone: number): boolean => stone === SETTS || stone === COBBLES || stone === ROWS;
/** The color of small stones, where they have their own. */
const hue = (stone: number, h: Habit): number[] | null => (stone === BLOCKS && h.brick ? h.brick : stone === COBBLES ? h.cobble ?? [0.2, 0.185, 0.163] : small(stone) ? h.sett : null);
/** What color a stone is laid in: small ones are dyed red as easily as grey, but nobody dyes a poured slab. */
export const dyed = (stone: number, t: number[]): number[] => (stone !== CONCRETE || t[0] < 1.45 * t[2] ? t : t.map((c) => 0.88 * ((t[0] + t[1] + t[2]) / 3 + 0.09) + 0.12 * c - 0.012));
export const LAID: Record<string, number> = { paving_stones: BLOCKS, sett: SETTS, cobblestone: SETTS, unhewn_cobblestone: COBBLES, 'cobblestone:flattened': SETTS, pebblestone: SETTS, concrete_plates: CONCRETE, concrete: CONCRETE, 'concrete:plates': CONCRETE, bricks: BLOCKS, brick: BLOCKS, stone: STONE, marble: STONE, granite: STONE, tiles: STONE };
const SMALL_STONES = new Set('IT VA SM CZ SK PL AT DE HU LU BE DK SE LV LT EE PT'.split(' '));
const STEP = 1.1;

/** x, z, the way out over the pavement, how broad, how high, metres along, 1 where a wall ends it, which way its slabs lie, how far off their first joint is, how high it is behind a kerb let down */
export const POINT = 11;
export interface Kerbs { p: number[]; runs: number[][]; mats: number[][] }

export function pick<T>(options: [T, number][], u: number): T {
  const total = options.reduce((a, q) => a + q[1], 0);
  for (const [v, n] of options) { u -= n / total; if (u < 0) return v; }
  return options[options.length - 1][0];
}
const median = (v: number[]): number => { const s = [...v].sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };
/** The least and then the greatest of five about each: what is narrower than that goes. */
function opened(v: number[], ring: boolean): number[] {
  const n = v.length, at = (i: number) => (ring ? (i + n) % n : Math.min(n - 1, Math.max(0, i)));
  const slide = (a: number[], f: (...q: number[]) => number) => a.map((_, i) => f(a[at(i - 2)], a[at(i - 1)], a[i], a[at(i + 1)], a[at(i + 2)]));
  return slide(slide(v, Math.min), Math.max);
}

/** A bite of a few metres between two corners, where the ends of two streets don't quite cover each other (at the nose of an island most of all): nobody builds a kerb into it and
 *  out again. It runs straight on from corner to corner, if that way is all tar. Moves the points of the edge (`ox`, `oz`: from the tar to the pavement; `read`: how far off the tar,
 *  below 0 on it) and hands back how far out on the tar each may then lie. */
export function bitten(x: number[], z: number[], ox: number[], oz: number[], closed: boolean, step: number, read: (x: number, z: number) => number): Float32Array {
  const n = x.length, over = new Float32Array(n).fill(0.6), most = Math.min(n >> 1, Math.round(12 / step)), w = (i: number): number => (closed ? (i + n) % n : Math.min(n - 1, Math.max(0, i)));
  const corner = x.map((_, i) => {
    if (!closed && (i < 2 || i > n - 3)) return false;
    const a = w(i - 2), b = w(i + 2), ux = x[i] - x[a], uz = z[i] - z[a], vx = x[b] - x[i], vz = z[b] - z[i], k = Math.hypot(ux, uz) || 1, l = Math.hypot(vx, vz) || 1;
    return (vx / l - ux / k) * ox[i] + (vz / l - uz / k) * oz[i] > 0.4;
  });
  for (let i = 0; i < n; i++) if (corner[i]) for (let k = most; k > 2; k--) {
    const j = w(i + k);
    if (!corner[j] || (!closed && i + k >= n)) continue;
    const dx = x[j] - x[i], dz = z[j] - z[i], l = Math.hypot(dx, dz) || 1, side = Math.sign(-dz * (ox[i] + ox[j]) + dx * (oz[i] + oz[j])), nx = (-dz / l) * side, nz = (dx / l) * side;
    let deep = 0, back = 0, tar = true;
    for (let c = 1; c < k; c++) { const o = w(i + c), d = (x[o] - x[i]) * nx + (z[o] - z[i]) * nz; deep = Math.max(deep, d); back = Math.min(back, d); if (read(x[i] + (dx * c) / k, z[i] + (dz * c) / k) > 0.5) tar = false; } // (a corner is rounder than what one reads there)
    if (!tar || l > (deep < 2 ? 8.5 : 6.6) || deep < 0.25 || deep > 3.5 || back < -1.2) continue;
    for (let c = 1; c < k; c++) { const o = w(i + c), d = (x[o] - x[i]) * nx + (z[o] - z[i]) * nz; if (d > 0) { x[o] -= nx * d; z[o] -= nz * d; over[o] = 3.6; } } // (what stands out past that way stays: the corner's own roundness)
    break;
  }
  return over;
}

/** A line along which the tar ends as the kerb is to run on it: a point every step, and which way the pavement lies from each. */
export type Drawn = [x: ArrayLike<number>, z: ArrayLike<number>, ox: ArrayLike<number>, oz: ArrayLike<number>];
/** Most of the work on a kerb, and all of it hangs on the streets' own edges alone: so it can be done by several at once. Null for a line too short for one. */
export function drawn(line: ArrayLike<number>, field: Field): Drawn | null {
  const L = lengthOf(line), closed = line[0] === line[line.length - 2] && line[1] === line[line.length - 1];
  if (L < 14) return null;
  const n = Math.max(8, Math.round(L / STEP)), x: number[] = [], z: number[] = [], path = new Line(line), step = closed ? L / n : L / (n - 1);
  for (let i = 0; i < n; i++) { const q = path.at(i * step); x.push(q[0]); z.push(q[1]); }
  const w = (i: number) => (closed ? (i >= 0 && i < n ? i : (i + n) % n) : Math.min(n - 1, Math.max(0, i)));
  // the grid's own small steps are taken out
  for (let k = 0; k < 2; k++) { const a = [...x], b = [...z]; for (let i = 0; i < n; i++) { x[i] = (a[w(i - 1)] + 2 * a[i] + a[w(i + 1)]) / 4; z[i] = (b[w(i - 1)] + 2 * b[i] + b[w(i + 1)]) / 4; } }
  const ox: number[] = [], oz: number[] = [];
  for (let i = 0; i < n; i++) { const dx = x[w(i + 1)] - x[w(i - 1)], dz = z[w(i + 1)] - z[w(i - 1)], l = Math.hypot(dx, dz) || 1; ox.push(dz / l); oz.push(-dx / l); }
  let turned = 0;
  for (let i = 0; i < n; i += 7) turned += field.read(x[i] + ox[i] * 0.4, z[i] + oz[i] * 0.4) > field.read(x[i] - ox[i] * 0.4, z[i] - oz[i] * 0.4) ? 1 : -1;
  if (turned < 0) { x.reverse(); z.reverse(); ox.reverse(); oz.reverse(); for (let i = 0; i < n; i++) { ox[i] = -ox[i]; oz[i] = -oz[i]; } }
  // (and smoothing has cut the corners: back to where the tar ends)
  for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) { const d = field.read(x[i], z[i]); if (Math.abs(d) < 0.7) { x[i] -= ox[i] * d; z[i] -= oz[i] * d; } }
  const over = bitten(x, z, ox, oz, closed, step, (a, b) => field.read(a, b));
  // where a street is a hand broader from one piece of the map to the next, or a crossing leaves a nick in its edge, its kerb would jump: drawn out like
  // a string that may leave the edge towards the tar, never more than a step, and never towards the pavement
  if (n > 12) {
    const out = (): void => { for (let i = 0; i < n; i++) { const dx = x[w(i + 1)] - x[w(i - 1)], dz = z[w(i + 1)] - z[w(i - 1)], l = Math.hypot(dx, dz) || 1; ox[i] = dz / l; oz[i] = -dx / l; } };
    // (the row with two more at each end, so that nobody asks who comes after the last)
    const a = new Float64Array(n + 4), b = new Float64Array(n + 4), first = closed ? 0 : 2, last = closed ? n : n - 2, copy = (): void => { for (let i = 0; i < n; i++) { a[i + 2] = x[i]; b[i + 2] = z[i]; } for (const e of [-2, -1, n, n + 1]) { a[e + 2] = x[w(e)]; b[e + 2] = z[w(e)]; } };
    for (let k = 0; k < 24; k++) {
      copy();
      for (let i = first; i < last; i++) {
        x[i] = (a[i] + 2 * a[i + 1] + 2 * a[i + 2] + 2 * a[i + 3] + a[i + 4]) / 8;
        z[i] = (b[i] + 2 * b[i + 1] + 2 * b[i + 2] + 2 * b[i + 3] + b[i + 4]) / 8;
      }
      copy();
      for (let i = 0; i < n; i++) { const dx = a[i + 3] - a[i + 1], dz = b[i + 3] - b[i + 1], l = Math.hypot(dx, dz) || 1; ox[i] = dz / l; oz[i] = -dx / l; }
      for (let i = 0; i < n; i++) { const e = field.read(x[i], z[i]), d = e > 0 ? Math.min(e, 1.5) : e < -over[i] ? Math.max(e + over[i], -1.5) : 0; x[i] -= ox[i] * d; z[i] -= oz[i] * d; }
    }
    copy();
    for (let i = 0; i < n; i++) { x[i] = (a[i + 1] + 2 * a[i + 2] + a[i + 3]) / 4; z[i] = (b[i + 1] + 2 * b[i + 2] + b[i + 3]) / 4; }
    out();
  }
  return [x, z, ox, oz];
}

/** What it takes to draw some of the lines somewhere else: the streets, no more of them than a field asks for (roads-field.ts), and the lines. */
export interface EdgesAsk { ways: { p: Float64Array; half: number; out: [number, number] }[]; knots: { x: number; z: number }[]; lines: Float64Array[] }
export const edgesAsk = (ways: Way[], knots: Knot[]): Omit<EdgesAsk, 'lines'> => ({ ways: ways.map(({ line, half, out }) => ({ p: line.points(), half, out })), knots: knots.filter((k) => k.arms.length > 2).map(({ x, z }) => ({ x, z })) });
export const edgesOf = async ({ ways, knots, lines }: EdgesAsk): Promise<(Drawn | null)[]> => {
  const field = new Field(ways.map(({ p, ...q }) => ({ ...q, line: new Line(p) }) as unknown as Way), knots.map((k) => ({ ...k, arms: [0, 0, 0] }) as unknown as Knot));
  return lines.map((l) => drawn(l, field)?.map((v) => Float64Array.from(v)) as Drawn | undefined ?? null);
};
/** The same with whoever is free: this one begins with the first of them, the others with the last, and what has not come back when it gets there it does itself. */
export async function shared(lines: number[][], field: Field, ask: Omit<EdgesAsk, 'lines'>, free: () => number, lend: (o: EdgesAsk) => Promise<(Drawn | null)[]>): Promise<(Drawn | null)[]> {
  const size = lines.map(lengthOf), all = size.reduce((a, v) => a + v, 0), parts: number[][] = [[]], out: (Drawn | null)[] = [], there = new Set<number>(), hands = all > 4000 ? Math.min(3, free()) : 0;
  for (let l = 0, sum = 0; l < lines.length; l++) { parts[parts.length - 1].push(l); if ((sum += size[l]) > all / (4 * hands + 4)) { parts.push([]); sum = 0; } }
  let from = 0, to = parts.length;
  const give = (): void => {
    if (from >= to - 1) return;
    const k = --to;
    void lend({ ...ask, lines: parts[k].map((l) => Float64Array.from(lines[l])) }).then((got) => { if (there.has(k)) return; there.add(k); parts[k].forEach((l, i) => { out[l] = got[i]; }); give(); }, () => undefined);
  };
  for (let i = 0; i < hands; i++) give();
  for (; from < parts.length; from++) {
    if (!there.has(from)) { there.add(from); for (const l of parts[from]) out[l] = drawn(lines[l], field); }
    if (hands) await turn();
  }
  return out;
}

/** Kerbs along the edge of the tar, `lines` as the field's contours give them. `goes`: whether the road goes on there, over a bridge or into a tunnel. `gardens`: houses have one before them, however small.
 *  `malls`: streets for people on foot; one that runs down the middle between two carriageways is one pavement with those beside it.
 *  `tarry`: whether a street without kerbs is of tar, so that the kerb of a street it comes into turns the corner and ends a step inside.
 *  Hands back at which point and with which run each line's begin: no line asks after another. */
export function kerbs(lines: number[][], field: Field, houses: Houses, h: Habit, half: number, out: Kerbs, gardens: boolean, tarry: (q: Way) => boolean, goes: (x: number, z: number, ox: number, oz: number) => boolean, malls: Way[] = [], ready?: readonly (Drawn | null)[]): [points: number, runs: number][] {
  const mall = new Files<Way>(16);
  for (const q of malls) for (let s = 0; s <= q.line.length; s += 6) { const [x, z] = q.line.at(s); mall.put(q, x - 14, z - 14, x + 14, z + 14); }
  const axis = (x: number, z: number, ox: number, oz: number): number => {
    let best = 0;
    for (const q of new Set(mall.at(x, z))) {
      let d = 9, at = 0;
      for (let s = 1.5; s < 13; s += 0.5) { const v = q.line.near(x + ox * s, z + oz * s).d; if (v < d) { d = v; at = s; } }
      const v = q.line.near(x + ox * at, z + oz * at), [ux, uz] = q.line.way(v.s, 1);
      if (d > 0.4 || Math.abs(ux * ox + uz * oz) > 0.3 || houses.room(x + ox * 0.35, z + oz * 0.35, ox, oz, at) < at) continue;
      let beyond = false, before = false;
      for (let s = 1; s < 2 * at + 6; s += 0.6) if (field.read(x + ox * s, z + oz * s) < 0) { if (s < at) before = true; else beyond = true; break; }
      if (beyond && !before && (!best || at < best)) best = at;
    }
    return best;
  };
  /** whether such a promenade begins there: it runs on straight ahead, with a carriageway on either hand */
  const head = (x: number, z: number, ox: number, oz: number): boolean => {
    for (const q of new Set(mall.at(x, z))) {
      const v = q.line.near(x + ox * 8, z + oz * 8), [ux, uz] = q.line.way(v.s, 1);
      if (v.d > 7 || Math.abs(ux * ox + uz * oz) < 0.9) continue;
      const [cx, cz] = q.line.at(v.s);
      if ([-1, 1].every((d) => { for (let s = 2; s < 15; s += 0.7) if (field.read(cx - uz * d * s, cz + ux * d * s) < 0) return true; return false; })) return true;
    }
    return false;
  };
  const from: [number, number][] = [];
  for (const [l, line] of lines.entries()) {
    from.push([out.p.length / POINT, out.runs.length]);
    const L = lengthOf(line), closed = line[0] === line[line.length - 2] && line[1] === line[line.length - 1], got = L < 14 ? null : ready?.[l] ?? drawn(line, field);
    if (!got) continue;
    const [x, z, ox, oz] = got.map((v) => Array.from(v)), n = x.length, step = closed ? L / n : L / (n - 1), w = (i: number) => (closed ? (i >= 0 && i < n ? i : (i + n) % n) : Math.min(n - 1, Math.max(0, i)));
    const wide: number[] = [], wall: number[] = [], good: boolean[] = [], whose: number[] = [], room: number[] = [], held: boolean[] = [];
    const near = x.map((_, i) => { field.read(x[i], z[i]); return field.who; }), turns = [...near];
    for (const d of [-1, 1]) for (let i = 0; i < n; i++) {
      const from = near[w(i + d)], q = field.ways[near[i]];
      if (w(i + d) === i || !field.ways[from]?.kerbed || !q || q.kerbed || !tarry(q)) continue;
      for (let k = 0, more = 2; k * step < 5; k++) { // as far as it turns, and two steps on
        const o = w(i - d * k), v = q.line.near(x[o], z[o]), [ax, az] = q.line.way(v.s, 1);
        if (near[o] !== near[i] || (Math.abs(ox[o] * ax + oz[o] * az) < 0.2 && !more--)) break;
        turns[o] = from;
      }
    }
    for (let i = 0; i < n; i++) {
      const who = turns[i], q = field.ways[who];
      whose.push(who);
      if (!q?.kerbed || Math.max(Math.abs(x[i]), Math.abs(z[i])) > half - 6 || (houses.close(x[i], z[i]) < 0.12 && houses.count(x[i], z[i], 55) < (BIG.has(q.cls) ? 2 : 4)) || goes(x[i], z[i], ox[i], oz[i])) { good.push(false); wide.push(0); wall.push(0); room.push(0); continue; }
      const o = q.roads[0].r.told;
      if (o?.walk) { // (as broad as somebody saw it, on this side of the street)
        const n = q.line.near(x[i], z[i]), [ux, uz] = q.line.way(n.s, 1), w = sides(o.walk, o.turned)[ux * oz[i] - uz * ox[i] > 0 ? 1 : 0], room_ = 0.35 + houses.room(x[i] + ox[i] * 0.35, z[i] + oz[i] * 0.35, ox[i], oz[i], 9), v = o.to_wall && w > 0 && room_ < 9 ? room_ + 0.12 : Math.min(w, room_ + 0.12);
        let hit = Infinity, off = false;
        for (let s = 0.45; s < v; s += 0.45) { if (field.read(x[i] + ox[i] * s, z[i] + oz[i] * s) > 0) off = true; else if (off || s > 2) { hit = off ? s : 0.9; break; } }
        const is = v > 0 || !!o.kerb;
        good.push(is); wide.push(is ? Math.min(Math.max(v, 0.46), hit / 2 + 0.02) : 0); wall.push(o.to_wall && v > w ? 1 : 0); room.push(hit / 2); held[i] = true;
        continue;
      }
      const most = (WALK[q.cls] ?? 2.6) * h.wide, reach = gardens ? most + 0.9 : Math.max(most * 1.5 + 2.5, houses.close(x[i], z[i]) > 0.36 ? 9 : 0); // (but not over front gardens) paved to the wall, where one stands not much farther back; in the thick of a town in any case
      // (the next street, not the rest of its own: where the kerb was drawn straight a step inside the tar's edge, half a pavement was laid there and a trench of tar left behind it)
      let hit = Infinity, off = false;
      for (let s = 0.45; s < reach; s += 0.45) { if (field.read(x[i] + ox[i] * s, z[i] + oz[i] * s) > 0) off = true; else if (off || s > 2) { hit = off ? s : 0.9; break; } }
      const d = 0.35 + houses.room(x[i] + ox[i] * 0.35, z[i] + oz[i] * 0.35, ox[i], oz[i], reach - 0.35);
      const stands = d < (hit < Infinity ? Math.min(most, hit / 2) : reach);
      wall.push(stands ? 1 : 0); room.push(hit / 2);
      wide.push(stands ? d + 0.12 : Math.min(most, hit / 2 + 0.02));
      good.push(true);
    }
    // between houses that stand apart a pavement does not run up to each of them
    const row = Math.round(14 / step), lined = wall.map((_, i) => { let a = 0; for (let d = -row; d <= row; d++) a += wall[w(i + d)]; return a / (2 * row + 1); });
    for (let i = 0; i < n; i++) if (good[i] && !held[i] && lined[i] < 0.75) { const most = (WALK[field.ways[whose[i]].cls] ?? 2.6) * h.wide; if (wide[i] > most) { wide[i] = most; wall[i] = 0; } }
    // and where they stand side by side it takes no notice of the gap between two
    for (let i = 0, was = [...wide], stood = [...wall]; i < n; i++) if (good[i] && !held[i] && !stood[i] && lined[i] >= 0.75) { let a = 0, b = 0; for (let d = -5; d <= 5; d++) if (stood[w(i + d)]) { a += was[w(i + d)]; b++; } if (b && a / b < room[i]) wide[i] = Math.max(wide[i], a / b); }
    const flat = opened(wide, closed);
    for (let i = 0; i < n; i++) { wide[i] = Math.min(wide[i], flat[i] + 0.15); if (wide[i] <= 0.45) good[i] = false; }
    if (good.filter(Boolean).length < 4) continue;
    // (nor does a broad one end within a step: its last slab leaned from the broad edge to the narrow one, over whatever slope lay between. Before a house the corner is hidden, but not by the edge of a quay or a shelf)
    const edge = wide.map((v, i) => good[i] && houses.ray(x[i], z[i], ox[i], oz[i], v + 0.6) > v + 0.6);
    for (const e of [1, -1]) for (let k = 0, m = closed ? 2 * n : n; k < m; k++) { const i = w(e > 0 ? k % n : n - 1 - (k % n)), o = w(i - e); if (o !== i && good[i] && good[o] && (!wall[i] || edge[o])) { if (wide[o] + step < wide[i]) { wide[i] = wide[o] + step; edge[i] = edge[o]; } } }
    // a promenade down the middle: paved from here to its axis, and from the other side as well, and at its end so far in that no gap is left between the three
    const under = new Uint8Array(n);
    if (malls.length) {
      const to = x.map((_, i) => (good[i] && !wall[i] ? axis(x[i], z[i], ox[i], oz[i]) : 0)), all = opened(to, closed);
      for (let i = 0; i < n; i++) if (to[i] && all[i]) { wide[i] = Math.max(wide[i], to[i] - 0.03); wall[i] = 2; } else if (good[i] && !wall[i] && head(x[i], z[i], ox[i], oz[i])) { wide[i] += 3; wall[i] = 2; under[i] = 1; }
    }
    const whole = closed && good.every(Boolean), cut: [number, number][] = [];
    if (whole) cut.push([0, n + 1]);
    else {
      const j = closed ? good.indexOf(false) : 0;
      for (let a = 0; a < n;) { if (!good[(a + j) % n]) { a++; continue; } let b = a; while (b < n && good[(b + j) % n]) b++; if (b - a >= 4) cut.push([a + j, b + j]); a = b; }
    }
    for (const [a, b] of cut) {
      const first = out.p.length / POINT, count = new Map<number, number>();
      for (let k = a; k < b; k++) {
        const i = k % n, along = (k - a) * step, end = Math.min(along, (b - 1 - k) * step);
        out.p.push(x[i], z[i], ox[i], oz[i], wide[i], (whole ? h.high : h.high * Math.min(1, end / 2 + 0.1)) - 0.004 * under[i], along, wall[i], 0, 0, 0);
        count.set(whose[i], (count.get(whose[i]) ?? 0) + 1);
      }
      const u = field.ways[[...count].sort((p, q) => q[1] - p[1])[0][0]].seed, painted = h.kerb2 !== null && (u * 7.3) % 1 < h.painted;
      const stone = pick(h.walk, (u * 3.7) % 1);
      out.runs.push([first, b - a, stone, ...dyed(stone, h.tint[Math.floor(u * 97) % h.tint.length]), ...h.kerb, ...(painted ? h.kerb2! : h.kerb), painted ? h.band : 0, +u.toFixed(3)]);
    }
  }
  return from;
}
/** The kerbs of all `lines`, those drawn `again` in place of what there was. `from` and `fresh` say where each line's begin (`kerbs`). */
export function mended(was: Kerbs, from: [number, number][], again: number[], now: Kerbs, fresh: [number, number][]): Kerbs {
  const out: Kerbs = { p: [], runs: [], mats: [] }, nth = new Map(again.map((l, i) => [l, i]));
  from.forEach((_, l) => {
    const i = nth.get(l), [k, at, j] = i === undefined ? [was, from, l] as const : [now, fresh, i] as const, [p, r] = at[j], [q, e] = at[j + 1] ?? [k.p.length / POINT, k.runs.length], base = out.p.length / POINT - p;
    for (let o = p * POINT; o < q * POINT; o++) out.p.push(k.p[o]);
    for (let o = r; o < e; o++) out.runs.push([k.runs[o][0] + base, ...k.runs[o].slice(1)]);
  });
  return out;
}

/** The kerbs without those that stand where `gone` says. */
export function without(k: Kerbs, gone: (x: number, z: number) => boolean): Kerbs {
  const out: Kerbs = { p: [], runs: [], mats: k.mats };
  for (const [first, many, ...rest] of k.runs) {
    let from = -1;
    for (let i = first; i <= first + many; i++) {
      const keep = i < first + many && !gone(k.p[i * POINT], k.p[i * POINT + 1]);
      if (keep && from < 0) from = i;
      if (!keep && from >= 0) { if (i - from > 2 || i - from === many) { out.runs.push([out.p.length / POINT, i - from, ...rest]); for (let o = from * POINT; o < i * POINT; o++) out.p.push(k.p[o]); } from = -1; }
    }
  }
  return out;
}

/** Where the lanes between the houses are of tar like any street. */
const TARRED = /^(JP|KR|TW|US|CA|AU|NZ)$/;
/** What a street with no kerb is laid with from wall to wall, or null if it is none of those. */
export function bareStone(r: Road, h: Habit, cc = ''): number | null {
  const loose = [...r.said].some((v) => LOOSE.has(v)), narrow = ['residential', 'unclassified', 'living_street', 'service', 'tertiary', 'secondary'].includes(r.cls) && r.w < 6.5;
  if (r.country || r.up || r.deep || r.rail || loose || !(r.cls === 'pedestrian' || r.alley || (narrow && !r.kerbed))) return null;
  const said = [...r.said].find((v) => v in LAID);
  if (said) return laidIn(said, h, cc);
  if (r.alley && TARRED.test(cc) && r.seed < 0.97) return TAR;
  return r.cls === 'pedestrian' || r.alley || (r.seed * 5.3) % 1 < h.shared * (r.cls === 'living_street' ? 1.5 : 1) ? pick(h.foot, r.seed) : TAR;
}

/** Those streets, written as `kerbs` writes a pavement. `taken`: ground that is a road with kerbs or an open square already. Hands back what of them it laid, and where. */
export function lanes(walks: Way[], stones: number[], taken: (x: number, z: number) => boolean, houses: Houses, h: Habit, half: number, out: Kerbs, solid: (x: number, z: number) => boolean, bands: Kerbs, flag: number, tints: (number[] | undefined)[] = []): { way: number; stone: number; ring: number[] }[] {
  const shapes: { way: number; stone: number; ring: number[] }[] = [], ways = new Files<number>(4);
  walks.forEach((q, k) => { for (let s = 0; s <= q.line.length; s += 2) ways.put(k, ...q.line.at(s)); });
  walks.forEach((q, k) => {
    const stone = stones[k], L = q.line.length;
    if (L < 6) return;
    // the stretches of it that are free
    const free: [number, number][] = [], m = Math.max(2, Math.ceil(L / 0.35));
    let from = -1;
    for (let i = 0; i <= m; i++) { const s = (L * i) / m, [x, z] = q.line.at(s), ok = Math.max(Math.abs(x), Math.abs(z)) < half - 6 && !taken(x, z); if (ok && from < 0) from = s; if ((!ok || i === m) && from >= 0) { if (s - from >= 5) free.push([from, s]); from = -1; } }
    // (tar from wall to wall is laid along all of a lane or, where walls stand by less than half of it, not at all: the rest would have no edge)
    const stood = stone === TAR && free.length > 1 ? free.map(([s0, s1]) => { let c = 0, w = 0; for (let i = 0; i < 9; i++) { const s = s0 + ((s1 - s0) * (i + 0.5)) / 9, [x, z] = q.line.at(s), [dx, dz] = q.line.way(s); c += houses.count(x, z, 40); if (Math.min(houses.room(x, z, dz, -dx, q.half + 2.2), houses.room(x, z, -dz, dx, q.half + 2.2)) < Infinity) w++; } return [s1 - s0, c >= 22 && w >= 4]; }) as [number, boolean][] : null;
    const all = stood ? stood.reduce((a, [l, ok]) => a + (ok ? l : -l), 0) > 0 : false;
    if (stood && !all) return;
    for (const [s0, s1] of free) {
      const n = Math.max(5, Math.round((s1 - s0) / 1.4) + 1), step = (s1 - s0) / (n - 1), at = Array.from({ length: n }, (_, i) => q.line.at(s0 + i * step));
      let close = 0;
      for (const [x, z] of at) close += Math.max(houses.count(x, z, 40), q.cls === 'pedestrian' && houses.wall(x, z, 14) < 14 ? 3 : 0); // (a quay has houses on one side only, and great ones)
      if (close / n < 2.5 && !all) continue;
      const way = at.map((_, i) => { // softened round bends
        let dx = 0, dz = 0;
        for (let d = -3; d <= 3; d++) { const a = at[Math.min(n - 1, Math.max(0, i + d - 1))], b = at[Math.min(n - 1, Math.max(0, i + d + 1))], g = Math.exp((-d * d) / 2.9); dx += (b[0] - a[0]) * g; dz += (b[1] - a[1]) * g; }
        const l = Math.hypot(dx, dz) || 1;
        return [dz / l, -dx / l] as const;
      });
      const hw = q.half, far = hw + (stone === TAR ? 2.2 : 7), good = at.map(([x, z]) => !solid(x, z)), sides: number[][] = [], walls: boolean[][] = [];
      for (const d of [-1, 1]) {
        const hit = at.map(([x, z], i) => houses.room(x, z, way[i][0] * d, way[i][1] * d, far)), wall = hit.map((v) => v < Infinity), some = hit.filter((v) => v < Infinity), rest = some.length > 0.15 * n ? median(some) : hw + 0.3, wide = hit.map((v) => (v < Infinity ? v : rest)), flat = opened(wide, false);
        // (between two walls its edge runs straight from one to the other, or the stones would end in a notch at each house's corner)
        let edge = wide.map((v, i) => Math.min(v, flat[i] + 0.1));
        for (let c = 0; c < 16; c++) edge = edge.map((v, i) => (wall[i] ? v : ((edge[i - 1] ?? edge[i + 1] ?? v) + (edge[i + 1] ?? edge[i - 1] ?? v)) / 2));
        sides.push(edge.map((v, i) => v + (wall[i] ? 0.2 : 0)));
        walls.push(wall);
      }
      if (stone === TAR && !all && walls[0].filter((v, i) => v || walls[1][i]).length < 0.4 * n) continue; // a drive or a yard, better left to the ground
      const u = q.seed, tint = stone === TAR ? [0.128, 0.126, 0.124] : tints[k] ?? hue(stone, h) ?? dyed(stone, h.tint[Math.floor(u * 97) % h.tint.length]);
      // (a tarred lane ends where a paved one passes: that lies on top)
      const high = stone === TAR ? 0.013 + (k % 5) * 0.0022 : 0.026 + (k % 5) * 0.004; // (below 0.05, which tells a lane from a pavement in `joints` and in the viewer)
      for (let a = 0; a < n;) {
        if (!good[a]) { a++; continue; }
        let b = a;
        while (b < n && good[b]) b++;
        if (b - a >= 4) {
          const first = out.p.length / POINT, l: number[] = [], r: number[] = [];
          // (inside a bend an edge would run on past the other arm's and back in a loop, the stones folded over each other: there it waits in the corner)
          const held: ([number, number] | null)[] = [null, null], edge = (i: number, e: 0 | 1): [number, number] => {
            const w = sides[e][i], d = e ? w : -w, x = at[i][0] + way[i][0] * d, z = at[i][1] + way[i][1] * d, k = Math.ceil(w / step) + 2, was = held[e];
            if (was) for (let j = Math.max(a, i - k); j <= Math.min(b - 1, i + k); j++) if (Math.hypot(x - at[j][0], z - at[j][1]) < w - 0.1) return was;
            return (held[e] = [x, z]);
          };
          for (let i = a; i < b; i++) {
            const [ox, oz] = way[i], p = edge(i, 0), q = edge(i, 1), dx = q[0] - p[0], dz = q[1] - p[1], w = Math.hypot(dx, dz), ok = w > 0.1;
            out.p.push(p[0], p[1], ok ? dx / w : ox, ok ? dz / w : oz, w, high, (i - a) * step, walls[1][i] ? 1 : 0, 0, 0, 0);
            l.push(...p); r.unshift(...q);
          }
          out.runs.push([first, b - a, stone, ...tint, ...h.kerb, ...h.kerb, 0, +u.toFixed(3)]);
          shapes.push({ way: k, stone, ring: [...l, ...r] });
          if (stone !== TAR && stone !== COBBLES && flag >= 0) gutter(bands, h, flag, stone, high + 0.012, tint, at, way, sides, a, b, step, u, (x, z) => ways.near(x, z, 3.4).some((v) => v !== k));
        }
        a = b;
      }
    }
  });
  return shapes;
}

/** Where the rain runs off such a street: a line of flat stones down its middle, or in a broad one two of them, a few steps from the houses on either hand. They keep
 * straight, and stop where another street comes in. `flag`: the stone they are of. */
function gutter(out: Kerbs, h: Habit, flag: number, stone: number, high: number, tint: number[], at: number[][], way: (readonly [number, number])[], sides: number[][], a: number, b: number, step: number, u: number, meets: (x: number, z: number) => boolean): void {
  const mid = [0, 1].map((k) => median(sides[k].slice(a, b))), all = mid[0] + mid[1];
  if (all < 2.6 || all > 17) return;
  const shade = (tint[0] + tint[1] + tint[2]) / 3, pale = shade > 0.26 ? [0.2, 0.197, 0.19] : [0.35, 0.342, 0.325].map((v) => v * (shade > 0.16 ? 0.62 : 0.5)) /* (among Rome's black setts so pale a line looks like a driver's dash) */, lines = all < 5.6 ? [(mid[1] - mid[0]) / 2] : [-mid[0] + Math.min(2.6, all * 0.24), mid[1] - Math.min(2.6, all * 0.24)], w = all < 5.6 ? 0.3 : 0.4;
  // (and a broad one is laid in three: its lane down the middle as the carts once had it, and before the houses on either hand a walk of flat slabs a shade lighter.
  //  Where slabs are the town's stone it is the lane that is of setts, north of the Alps; Italy and France lay theirs alike from wall to wall. Holland has bricks on either hand too, grayer ones)
  const walks = all <= 7.4 ? [] : stone === flag ? (h.carts ? [{ t: (lines[0] + lines[1]) / 2, W: lines[1] - lines[0] - w, laid: SETTS, hue: h.sett ?? tint.map((v) => v * 0.78) }] : []) : lines.map((t, d) => { const wide = Math.min(3.4, (d ? mid[1] - t : mid[0] + t) - w / 2 - 0.55); return { t: t + (d ? 1 : -1) * (w / 2 + wide / 2), W: wide, laid: h.brick ? BLOCKS : flag, hue: h.brick ? [0.172, 0.139, 0.12] : tint.map((v) => Math.min(0.46, v * 1.22 + 0.015)) }; }).filter((q) => q.W > 0.9);
  for (const { t, W, laid, hue } of [...walks, ...lines.map((t) => ({ t, W: w, laid: flag, hue: walks.length ? [0.2, 0.197, 0.19] : pale }))]) for (let i = a; i < b;) {
    const fits = (k: number): boolean => t - W / 2 > -sides[0][k] + 0.5 && t + W / 2 < sides[1][k] - 0.5 && !meets(at[k][0], at[k][1]);
    if (!fits(i)) { i++; continue; }
    let e = i;
    while (e < b && fits(e)) e++;
    if (e - i >= 6 && (e - i - 1) * step > (laid === flag && W === w ? 18 : 0)) { // (a few steps of it lie there like a dash of paint)
      const first = out.p.length / POINT;
      for (let k = i; k < e; k++) { // (as high as the lane there, whose stones rise a little from one side to the other: paving.ts, `rise`)
        const [x, z] = at[k], [ox, oz] = way[k], y = high + Math.min(0.05, Math.max(0, sides[0][k] + t - 0.15) * 0.012);
        out.p.push(x + ox * (t - W / 2), z + oz * (t - W / 2), ox, oz, W, y, (k - i) * step, 0, 8, 0, y);
      }
      out.runs.push([first, e - i, laid, ...hue, ...hue, ...hue, 0, +u.toFixed(3)]);
    }
    i = e;
  }
}

/** What the rain falls into: a grate in such a line of flat stones every ten to fifteen metres. */
export function grates(p: number[], from: number, n: number, seed: number): number[] {
  const out: number[] = [], long = p[(from + n - 1) * POINT + 6];
  if (p[from * POINT + 4] > 0.45) return out; // (a walk beside it)
  for (let s = 3 + seed * 6, i = 0; s < long - 2; s += 10 + ((seed * 7.3 + out.length * 0.618) % 1) * 5) {
    while (i < n - 2 && p[(from + i + 1) * POINT + 6] < s) i++;
    const o = (from + i) * POINT, t = (s - p[o + 6]) / (p[o + POINT + 6] - p[o + 6]), at = (k: number): number => p[o + k] + (p[o + POINT + k] - p[o + k]) * t, w = at(4) / 2;
    out.push(+(at(0) + at(2) * w).toFixed(2), +(at(1) + at(3) * w).toFixed(2), +at(2).toFixed(3), +at(3).toFixed(3));
  }
  return out;
}

/** Between kerbs, a carriageway the map calls paved with stones. */
/** `tarred`: how far a spot lies inside the tar of a street that crosses one's way there. A lane's setts end where they come to that. */
export function setts(ways: Way[], h: Habit, half: number, out: Kerbs, tarred: (x: number, z: number, dx: number, dz: number) => number, cast = false): void {
  ways.forEach((q, k) => {
    const L = q.line.length, end = (from: number, to: number): number => { let s = 0; while (s < 14 && tarred(...q.line.at(from + to * s), ...q.line.way(from + to * s)) > 0) s += 0.25; return s < 14 ? s : 0; }, a = end(0, 1), len = L - a - end(L, -1);
    if (len < 5) return;
    const hw = q.half + 0.08 /* (up to the kerb's foot and a little under it: a hand's breadth short, and bare ground ran along it like a black ribbon) */, n = Math.max(5, Math.round(len / 1.4) + 1), first = out.p.length / POINT;
    let c = 0;
    // (inside a bend its edge would run on past the other arm's and back in a loop, the stones folded over each other: there it waits in the corner)
    const edge: ([number, number] | null)[] = [null, null], held = (e: 0 | 1, x: number, z: number): [number, number] => (edge[e] && q.line.near(x, z).d < hw - 0.1 ? edge[e] : (edge[e] = [x, z]));
    for (let i = 0; i < n; i++) {
      const s = a + (len * i) / (n - 1), [dx, dz] = q.line.way(s), [x, z] = held(0, ...q.line.at(s, hw)), [u, v] = held(1, ...q.line.at(s, -hw)), wide = Math.hypot(u - x, v - z);
      if (Math.max(Math.abs(x), Math.abs(z)) > half - 6) { if (c) break; continue; }
      out.p.push(x, z, wide > 0.1 ? (u - x) / wide : dz, wide > 0.1 ? (v - z) / wide : -dx, wide, 0.02 + (k % 4) * 0.003, s, 0, 0, 0, 0); c++;
    }
    if (c < 4) { out.p.length = first * POINT; return; }
    const said = q.roads[0].r.said, stone = said.has('unhewn_cobblestone') ? COBBLES : said.has('sett') || (h.setts === COBBLES && said.has('paving_stones')) ? h.hewn ?? SETTS : cast && said.has('paving_stones') ? BLOCKS /* (cast ones: Ubud's street had come out in the setts of Prague) */ : h.brick ? BLOCKS : h.setts;
    out.runs.push([first, c, stone, ...(hue(stone, h) ?? (small(stone) ? [0.27, 0.265, 0.255] : stone === BLOCKS ? [0.215, 0.208, 0.196] : h.tint[0])), ...h.kerb, ...h.kerb, 0, +q.seed.toFixed(3)]);
  });
}

/** Which way the slabs lie at every point, and where their first joint is: with the straight pieces of a kerb; in a lane with the longest front beside it. */
export function joints(k: Kerbs, houses: Houses): void {
  const P = k.p;
  const near = (a: number, b: number) => a - Math.PI * 2 * Math.round((a - b) / (Math.PI * 2));
  for (const [first, n] of k.runs) {
    const way: number[] = [], loose = P[first * POINT + 5] < 0.05 && P[(first + (n >> 1)) * POINT + 5] < 0.05;
    for (let i = 0; i < n; i++) { const o = (first + i) * POINT, a = Math.atan2(-P[o + 2], P[o + 3]); way.push(i ? near(a, way[i - 1]) : a); P[o + 10] = P[o + 5]; }
    // straight pieces; a bend goes half to the one before and half to the one after
    const own = new Int32Array(n), lean = loose ? 1 : 0.24, least = loose ? 12 : 5;
    let c = 0, start = 0, mean = way[0];
    const from = [0], to: number[] = [];
    for (let i = 1; i < n; i++) { if (Math.abs(near(way[i] - mean, 0)) > lean) { to.push(i - 1); from.push(i); c++; start = i; mean = way[i]; } else mean += near(way[i] - mean, 0) / (i - start + 1); own[i] = c; }
    to.push(n - 1);
    const long = from.map((a, j) => Math.hypot(P[(first + to[j]) * POINT] - P[(first + a) * POINT], P[(first + to[j]) * POINT + 1] - P[(first + a) * POINT + 1])), bar = Math.min(least, Math.max(...long)), ok = from.map((_, j) => j).filter((j) => long[j] >= bar);
    for (let i = 0; i < n; i++) { let b = ok[0], d = Infinity; for (const j of ok) { const e = Math.max(from[j] - i, i - to[j], 0); if (e < d) { d = e; b = j; } } own[i] = b; }
    for (const j of ok) {
      const at: number[] = [];
      for (let i = 0; i < n; i++) if (own[i] === j) at.push((first + i) * POINT);
      let a = median(at.map((_, i) => way[(at[i] / POINT) - first]));
      const mx = at.reduce((s, o) => s + P[o], 0) / at.length, mz = at.reduce((s, o) => s + P[o + 1], 0) / at.length;
      if (!loose && at.length > 2) {
        let xy = 0, dd = 0;
        for (const o of at) { const u = P[o] - mx, v = P[o + 1] - mz, p = u * Math.cos(a) + v * Math.sin(a), q = v * Math.cos(a) - u * Math.sin(a); xy += 2 * p * q; dd += p * p - q * q; }
        a += 0.5 * Math.atan2(xy, dd);
      }
      if (loose) {
        let best = 0, lie = 0;
        const reach = Math.max(...at.map((o) => P[o + 4]));
        for (const o of at.filter((_, i) => i % 4 === 0)) {
          const x = P[o] + (P[o + 2] * P[o + 4]) / 2, z = P[o + 1] + (P[o + 3] * P[o + 4]) / 2;
          for (const [ax, az, bx, bz] of houses.fronts.near(x, z, reach / 2 + 6)) { const l = Math.hypot(bx - ax, bz - az); if (l > best && Math.hypot((ax + bx) / 2 - x, (az + bz) / 2 - z) - l / 2 < reach / 2 + 6) { best = l; lie = Math.atan2(bz - az, bx - ax); } }
        }
        if (best) a = lie + (Math.round((a - lie) / (Math.PI / 2)) * Math.PI) / 2;
      }
      const off = median(at.map((o) => P[o] * -Math.sin(a) + P[o + 1] * Math.cos(a)));
      for (const o of at) { P[o + 8] = a; P[o + 9] = off; }
    }
  }
}

/** Lets the kerb down at both ends of a crossing and lays the studs there that tell the blind; and the bars they follow along broad pavements. */
export function ramps(k: Kerbs, spots: [Way, number][], h: Habit): void {
  const P = k.p, by = new Files<number>(4), run: number[] = [], taken: [number, number][] = [];
  k.runs.forEach(([first, n], r) => { for (let i = first; i < first + n; i++) { run[i] = r; if (P[i * POINT + 5] > 0.05) by.put(i, P[i * POINT], P[i * POINT + 1]); } });
  for (const [q, at] of spots) {
    if ((q.seed * 11.7 + at * 0.0137) % 1 > h.ramps) continue;
    for (const side of [-1, 1]) {
      const p = q.line.at(at, side * q.half);
      let i = -1, far = 3.2;
      for (const j of by.near(p[0], p[1], 3.2)) { const d = Math.hypot(P[j * POINT] - p[0], P[j * POINT + 1] - p[1]); if (d < far) { far = d; i = j; } }
      if (i < 0 || taken.some((e) => Math.hypot(e[0] - p[0], e[1] - p[1]) < 2.6)) continue;
      taken.push(p);
      const o = i * POINT, tx = -P[o + 3], tz = P[o + 2], f = Math.min(0.7, Math.max(-0.7, (p[0] - P[o]) * tx + (p[1] - P[o + 1]) * tz)), cx = P[o] + tx * f, cz = P[o + 1] + tz * f;
      for (const j of new Set(by.near(cx, cz, 3.4))) if (run[j] === run[i] && Math.hypot(P[j * POINT] - cx, P[j * POINT + 1] - cz) < 3.4) {
        const e = j * POINT, off = Math.abs((P[e] - cx) * tx + (P[e + 1] - cz) * tz);
        P[e + 5] = Math.min(P[e + 5], 0.018 + (P[e + 10] - 0.018) * Math.min(1, Math.max(0, (off - 0.85) / 1.05)));
      }
      if (h.mat && P[o + 4] > 1.2) k.mats.push([cx, cz, P[o + 2], P[o + 3], 1.5, 0.61, 0.2, h.mat, 0]);
    }
  }
  if (h.guide) for (const r of k.runs) if ((r[r.length - 1] * 13.7) % 1 < h.guide) for (let i = r[0]; i < r[0] + r[1] - 1; i++) {
    const a = i * POINT, b = a + POINT, w = Math.min(P[a + 4], P[b + 4]), off = w / 2;
    if (w <= 2.2 || P[a + 5] <= 0.05) continue;
    const px = P[a] + P[a + 2] * off, pz = P[a + 1] + P[a + 3] * off, dx = P[b] + P[b + 2] * off - px, dz = P[b + 1] + P[b + 3] * off - pz, l = Math.hypot(dx, dz);
    if (l > 0.3 && l < 1.6) k.mats.push([px + dx / 2 - (dz / l) * 0.15, pz + dz / 2 + (dx / l) * 0.15, dz / l, -dx / l, l, 0.3, 0, h.mat, 1]);
  }
}

// ------------------------------------------------------------------------------------------------ squares

const OPEN = new Set(['plaza', 'pedestrian', 'marketplace', 'square', 'courtyard', 'forecourt']);
const GREEN = new Set(['grass', 'garden', 'park', 'flowerbed', 'fountain', 'water', 'pond', 'swimming_pool', 'playground', 'pitch', 'wood', 'forest', 'scrub', 'shrub', 'basin', 'reflecting_pool']);
/** What a map means by it. (Paving stones are blocks of concrete in most countries, round the Adriatic slabs of trachyte or limestone, and in an old town the stone it is all laid in.) */
/** Where an old street of Europe is told to be of concrete, those are the slabs of artificial stone it was laid anew with, cut like the town's own (Dijon): seen from the pavement they are that. */
const RELAID = /^(FR|IT|ES|PT|DE|AT|CH|BE|NL|LU|CZ|PL|HU|SI|SK|HR|GR|MT|GB|IE|DK|SE|NO|FI|EE|LV|LT)$/;
const laidIn = (said: string, h: Habit, cc: string): number => (h.brick && said === 'paving_stones' ? BLOCKS : h.one && LAID[said] === CONCRETE && RELAID.test(cc) ? h.foot.find((q) => q[0] !== TAR)?.[0] ?? STONE : h.setts === COBBLES && /^(cobble|pebble)stone$/.test(said) ? COBBLES : said !== 'paving_stones' ? (LAID[said] === SETTS ? h.hewn ?? SETTS : LAID[said]) : h.setts === COBBLES ? h.hewn ?? SETTS : h.told && h.foot.some((q) => q[0] === STONE) ? STONE : h.one ? h.foot.find((q) => q[0] !== TAR)?.[0] ?? BLOCKS : /^(IT|SM|VA|MT|HR|ME)$/.test(cc) ? STONE : BLOCKS);
const UNLAID = new Set(['asphalt', 'gravel', 'grass', 'dirt', 'sand', 'wood', 'compacted', 'fine_gravel', 'unpaved', 'ground']);
const kindOf = (s: Shape): string => String(s.props.class ?? s.props.subtype ?? '');
const areaOf = (p: ArrayLike<number>): number => { let a = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1]; return Math.abs(a) / 2; };

/** Strips of another stone that run out from one spot (its latitude and longitude) like the ribs of a shell: the bearing of the first, how far apart, how many. */
interface Ribs { at: [number, number]; from: number; step: number; many: number; wide: number; tint: number[] }
export interface Square { /** strips of stone across it, from a spot in metres */ ribs?: Ribs; p: Float64Array[]; stone: number; area: number; /** its colour and the way its courses run, once it is laid */ tint?: number[]; way?: number; /** its colour is known by name */ told?: boolean; /** which of the points are its own */ span?: [number, number] }
/** Squares that are known by what they are laid with, and of which the map says only that it is stone: a spot on each, the kind, its colour. */
const RENOWNED: [lat: number, lon: number, kind: number, tint: number[], ribs?: Ribs][] = [
  [43.31844, 11.33170, BLOCKS, [0.27, 0.155, 0.105], { at: [43.318195, 11.331811], from: 245, step: 20, many: 8, wide: 0.75, tint: [0.43, 0.39, 0.32] }], // the shell of Siena's Campo: bricks on edge in nine fields, one for each of the Nine who ruled
  [43.76975, 11.25560, SLABS, [0.255, 0.258, 0.256]], // Piazza della Signoria, Florence: gray-blue stone of the hills in large slabs
  [44.49380, 11.34300, SLABS, [0.4, 0.38, 0.35]], // Piazza Maggiore, Bologna: pale granite
  [43.46774, 11.04300, BLOCKS, [0.25, 0.165, 0.12]], // Piazza del Duomo, San Gimignano: bricks on edge
  [43.11205, 12.38900, SLABS, [0.36, 0.335, 0.3]], // Piazza IV Novembre, Perugia
];
/** The open places the map has an outline for, the nearest first. */
export function squares(plot: Plot, h: Habit, half: number): Square[] {
  const famed = RENOWNED.filter(([la, lo]) => Math.abs(la - plot.frame.lat) < 0.01 && Math.abs(lo - plot.frame.lon) < 0.02).map(([la, lo, kind, tint, ribs]) => [...plot.frame.plan(la, lo), kind, tint, ribs && { ...ribs, at: plot.frame.plan(...ribs.at) }] as const);
  const out: Square[] = [], cc = plot.kit.cc ?? '', slabbed = h.foot.filter((q) => q[0] !== TAR && q[0] !== COBBLES); // (the squares of a cobbled town were what it had slabs for)
  for (const layer of ['land_use', 'land', 'infrastructure']) for (const s of plot.map[layer] ?? []) {
    const said = String(s.props.surface ?? '');
    if (s.kind !== 3 || !OPEN.has(kindOf(s)) || UNLAID.has(said)) continue;
    const [x, z] = s.p[0], area = areaOf(s.p[0]);
    let far = Infinity;
    for (let i = 0; i < s.p[0].length; i += 2) far = Math.min(far, Math.max(Math.abs(s.p[0][i]), Math.abs(s.p[0][i + 1])));
    if (far > half || area < 12) continue;
    const luck = (Math.abs(x) * 0.0137 + Math.abs(z) * 0.0291) % 1;
    const is = famed.find(([x, z]) => area < 9000 && within(s.p, x, z));
    out.push(is ? { p: s.p, area, stone: is[2], tint: is[3], ribs: is[4] } : { p: s.p, area, stone: said in LAID ? laidIn(said, h, cc) : SMALL_STONES.has(cc) ? SETTS : pick(slabbed.length ? slabbed : h.foot, luck) });
  }
  return out.sort((a, b) => a.area - b.area);
}

/** What grows or stands in water on a square of that size and is not paved over. */
export const greens = (plot: Plot, half: number): { p: Float64Array[]; area: number }[] => ['land_use', 'land', 'water', 'infrastructure'].flatMap((l) => plot.map[l] ?? []).filter((s) => s.kind === 3 && GREEN.has(kindOf(s)) && Math.min(...[0, 1].map((k) => Math.abs(s.p[0][k]))) < half + 200).map((s) => ({ p: s.p, area: areaOf(s.p[0]) }));

/** Lays them: points (x, z, how high, along the courses, across them, stone, colour) and triangles. `solid`: is a house there. */
export function pave(all: Square[], green: { p: Float64Array[]; area: number }[], field: Field, houses: Houses, h: Habit, half: number, k: Kerbs, own: Uint16Array, n: number, solid: (x: number, z: number) => boolean): { at: number[]; index: number[] } {
  const at: number[] = [], index: number[] = [], C = 2, cells = n / (2 * half), stand = new Files<number>(16);
  for (let i = 0; i < k.p.length; i += POINT) if (k.p[i + 10] > 0.05) stand.put(i, k.p[i], k.p[i + 1]);
  const edgesOf = (rings: ArrayLike<number>[]): Files<[number, number, number, number]> => {
    const f = new Files<[number, number, number, number]>(4);
    for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const l = Math.max(1, Math.ceil(Math.hypot(r[i] - r[j], r[i + 1] - r[j + 1]) / 4)), seen = new Set<string>(); for (let c = 0; c <= l; c++) { const x = r[j] + ((r[i] - r[j]) * c) / l, z = r[j + 1] + ((r[i + 1] - r[j + 1]) * c) / l; for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const u = Math.floor(x / 4) + a, v = Math.floor(z / 4) + b, key = `${u},${v}`; if (!seen.has(key)) { seen.add(key); f.put([r[j], r[j + 1], r[i], r[i + 1]], u * 4 + 2, v * 4 + 2); } } } }
    return f;
  };
  let laid = 0;
  all.forEach((q, number) => {
    if (laid > 160000) return;
    // whose each square metre is: the smaller lies on the greater, and what is planted on either stays
    const size = q.area, cut = green.filter((g) => g.area < size * 0.6), box = [1e9, 1e9, -1e9, -1e9];
    for (let i = 0; i < q.p[0].length; i += 2) { box[0] = Math.min(box[0], q.p[0][i]); box[1] = Math.min(box[1], q.p[0][i + 1]); box[2] = Math.max(box[2], q.p[0][i]); box[3] = Math.max(box[3], q.p[0][i + 1]); }
    const mine = cut.filter((g) => { let hit = false; for (let i = 0; i < g.p[0].length && !hit; i += 2) hit = g.p[0][i] > box[0] && g.p[0][i] < box[2] && g.p[0][i + 1] > box[1] && g.p[0][i + 1] < box[3]; return hit; });
    const edges = edgesOf(q.p), rims = mine.length ? edgesOf(mine.flatMap((g) => g.p)) : null;
    fill(q.p, half, n, (row, a, b) => { for (let i = a; i <= b; i++) if (!own[row * n + i]) own[row * n + i] = number + 1; });
    for (const g of mine) fill(g.p, half, n, (row, a, b) => { for (let i = a; i <= b; i++) if (own[row * n + i] === number + 1) own[row * n + i] = 65535; });
    const code = number + 1, is = (x: number, z: number): boolean => { const i = Math.floor((x + half) * cells), j = Math.floor((z + half) * cells); return i >= 0 && j >= 0 && i < n && j < n && own[j * n + i] === code; };
    const other = (x: number, z: number): boolean => { const i = Math.floor((x + half) * cells), j = Math.floor((z + half) * cells), v = i >= 0 && j >= 0 && i < n && j < n ? own[j * n + i] : 0; return v > 0 && v < code; };
    const rim = (f: Files<[number, number, number, number]>, x: number, z: number): number => { let d = 9; for (const [ax, az, bx, bz] of f.at(x, z)) { const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); const ox = ax + dx * t - x, oz = az + dz * t - z; d = Math.min(d, ox * ox + oz * oz); } return Math.sqrt(d); };
    // more than nothing where it is laid: metres to the nearest of whatever ends it
    const room = (x: number, z: number): number => { const e = Math.min(rim(edges, x, z), rims ? rim(rims, x, z) : 3); return Math.min((e < 0.8 ? within(q.p, x, z) && !mine.some((g) => within(g.p, x, z)) && !other(x, z) : is(x, z)) ? e : -e, field.read(x, z) - 0.02); };
    // the courses run with the longest front that stands on it
    let best = 8, line: number[] | null = null;
    for (const s of new Set(houses.fronts.near((box[0] + box[2]) / 2, (box[1] + box[3]) / 2, Math.max(box[2] - box[0], box[3] - box[1]) / 2 + 9))) {
      const l = Math.hypot(s[2] - s[0], s[3] - s[1]), mx = (s[0] + s[2]) / 2, mz = (s[1] + s[3]) / 2;
      if (l > best && [2, 5, 8].some((d) => { const ex = ((s[3] - s[1]) / l) * d, ez = (-(s[2] - s[0]) / l) * d; return is(mx + ex, mz + ez) || is(mx - ex, mz - ez); })) { best = l; line = s; }
    }
    if (!line) for (let i = 0, j = q.p[0].length - 2, l = 0; i < q.p[0].length; j = i, i += 2) { const d = Math.hypot(q.p[0][i] - q.p[0][j], q.p[0][i + 1] - q.p[0][j + 1]); if (d > l) { l = d; line = [q.p[0][j], q.p[0][j + 1], q.p[0][i], q.p[0][i + 1]]; } }
    const way = Math.atan2(line![3] - line![1], line![2] - line![0]), co = Math.cos(way), si = Math.sin(way), off = line![0] * -si + line![1] * co, tint = q.tint ?? hue(q.stone, h) ?? h.tint[Math.floor(((Math.abs(box[0]) * 0.0137 + Math.abs(box[1]) * 0.0291) % 1) * 97) % h.tint.length];
    q.told = !!q.tint; q.tint = tint as number[]; q.way = way;
    const first = at.length / 9;
    const known = new Map<number, number>(), put = (x: number, z: number): number => {
      const key = Math.round((x + 2048) * 100) * 524288 + Math.round((z + 2048) * 100);
      let v = known.get(key);
      if (v === undefined) {
        let d = 196;
        for (const i of stand.near(x, z, 14)) { const a = k.p[i] - x, b = k.p[i + 1] - z; d = Math.min(d, a * a + b * b); }
        d = Math.sqrt(d);
        const near = Math.min(1, Math.max(0, (14 - d) / 8));
        known.set(key, (v = at.length / 9));
        at.push(x, z, 0.012 + (h.high + 0.025) * near * near * (3 - 2 * near), x * co + z * si, -x * si + z * co - off, q.stone, tint[0], tint[1], tint[2]);
      }
      return v;
    };
    const tri = (a: number[], b: number[], c: number[]): void => { const t = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(t) < 1e-4) return; laid += Math.abs(t) / 2; const u = put(a[0], a[1]), v = put(b[0], b[1]), w = put(c[0], c[1]); if (t < 0) index.push(u, v, w); else index.push(u, w, v); };
    const lim = half - 6;
    for (let z = Math.floor(Math.max(box[1], -lim) / C) * C; z < Math.min(box[3], lim); z += C) for (let x = Math.floor(Math.max(box[0], -lim) / C) * C; x < Math.min(box[2], lim); x += C) {
      const m = room(x + 1, z + 1);
      if (m < -1.5) continue;
      if (solid(x + 1, z + 1) && solid(x, z) && solid(x + C, z) && solid(x, z + C) && solid(x + C, z + C)) continue;
      if (m > 1.5) { tri([x, z], [x, z + C], [x + C, z + C]); tri([x, z], [x + C, z + C], [x + C, z]); continue; }
      const N = 2, e = C / N, f: number[] = [];
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) f.push(room(x + i * e, z + j * e));
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const w = N + 1, c = [j * w + i, j * w + i + 1, j * w + w + i + 1, j * w + w + i], pt = c.map((v) => [x + (v % w) * e, z + Math.floor(v / w) * e]);
        const g = clipped(pt, c.map((v) => f[v]));
        for (let v = 1; v + 1 < g.length; v++) tri(g[0], g[v], g[v + 1]);
      }
    }
    q.span = [first, at.length / 9];
    if (q.ribs) for (let i = 0; i < q.ribs.many; i++) {
      const { at: [cx, cz], from, step, wide, tint: c } = q.ribs, a = ((from + step * i) * Math.PI) / 180, dx = Math.sin(a), dz = -Math.cos(a), w = wide / 2;
      let last = -1;
      for (let d = 2.4 / Math.sin((step * Math.PI) / 360) / 2; d < 120; d++) {
        const x = cx + dx * d, z = cz + dz * d;
        if (!is(x, z) || rim(edges, x, z) < 0.6 || field.read(x, z) < 1) { last = -1; if (d > 40) break; continue; }
        const v = at.length / 9;
        for (const e of [-w, w]) at.push(x - dz * e, z + dx * e, 0.034, d, e, SLABS, c[0], c[1], c[2]);
        if (last >= 0) index.push(last, last + 1, v, last + 1, v + 1, v);
        last = v;
      }
    }
  });
  return { at, index };
}

/** The colour of the great squares as the satellite measured it, instead of what the country's are like (from_orbit in photocopy/paving.py). A dot of its picture is ten metres
 *  wide: only what lies well clear of the houses counts, no lawn or crown, and of the rest the lighter half, for the other lies in some house's shade. Hands back the colour the
 *  whole town's paving has by them, where there is enough of it. */
export function fromOrbit(open: Square[], at: number[], own: Uint16Array, solid: ArrayLike<number>, half: number, n: number, seen: { half: number; n: number; rgb: Float32Array }): number[] | null {
  const STEP_ = 2.5, CLEAR = 5, got = new Map<number, number[][]>(), all = new Map<number, number>(), of = (x: number, z: number): number => {
    const i = Math.floor(((x + half) * n) / (2 * half)), j = Math.floor(((z + half) * n) / (2 * half)), o = j * n + i;
    return i >= 0 && j >= 0 && i < n && j < n && !solid[o] && own[o] < 65535 ? own[o] : 0;
  };
  for (let z = -half + CLEAR; z < half - CLEAR; z += STEP_) for (let x = -half + CLEAR; x < half - CLEAR; x += STEP_) {
    const k = of(x, z);
    if (!k) continue;
    let clear = true;
    for (let a = 0; a < 8 && clear; a++) clear = of(x + CLEAR * Math.cos(a * 0.7854), z + CLEAR * Math.sin(a * 0.7854)) > 0;
    if (!clear) continue;
    all.set(k, (all.get(k) ?? 0) + 1);
    const i = Math.floor(((x + seen.half) * seen.n) / (2 * seen.half)), j = Math.floor(((z + seen.half) * seen.n) / (2 * seen.half)), o = (j * seen.n + i) * 3, [r, g, b] = [seen.rgb[o], seen.rgb[o + 1], seen.rgb[o + 2]];
    if (!(r >= 0) || g > 1.04 * r || r + g + b < 0.2) continue;
    if (!got.has(k)) got.set(k, []);
    got.get(k)!.push([r, g, b]);
  }
  const town = [0, 0, 0];
  let much = 0;
  for (const [k, c] of got) {
    const q = open[k - 1], room = c.length * STEP_ * STEP_;
    if (!q || room < 400 || c.length < 0.4 * all.get(k)!) continue;
    const light = (v: number[]): number => v[0] + v[1] + v[2], mid = (v: number[]): number => v.sort((a, b) => a - b)[v.length >> 1], m = mid(c.map(light)), up = c.filter((v) => light(v) >= m), tint = [0, 1, 2].map((b) => Math.min(0.55, Math.max(0.04, mid(up.map((v) => v[b])))));
    much += q.area;
    for (let b = 0; b < 3; b++) town[b] += tint[b] * q.area;
    if (q.told || !q.span) continue;
    q.tint = tint;
    for (let i = q.span[0]; i < q.span[1]; i++) for (let b = 0; b < 3; b++) at[i * 9 + 6 + b] = tint[b];
  }
  return much > 1500 ? town.map((v) => v / much) : null;
}

/** The length of kerb laid, metres. */
export const kerbed = (k: Kerbs): number => k.runs.reduce((a, [first, n]) => a + (k.p[first * POINT + 5] > 0.05 || k.p[(first + (n >> 1)) * POINT + 5] > 0.05 ? k.p[(first + n - 1) * POINT + 6] : 0), 0);
