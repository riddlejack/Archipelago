// THE GROUND UNDER THE STREETS: laid level across them (paving.py, _grade), and what each half metre of it is made of (surface.py, _roads).
import { blur } from './raster';
import { fill, type Field } from './roads-field';
import { CARRIAGE, LOOSE, Line, WALK, type Road, type Way } from './roads-net';
import { overland, type Land, type Plot } from './plot';

const ASPHALT = 3, PAVING = 4, GRAVEL = 7, SOIL = 0, COBBLE = 12;
/** How far beside a broad street, in metres, a narrow one that comes into it still leans as that climbs. */
const MOUTH = 6, /** and what of that is its pavement, which goes with it */ WALKED = 2.2;

/** How much a way has to say in the height of what it crosses: as much as it is broad, and what is only walked on next to nothing. (A drive has less than a street that is hardly broader:
 *  one that ran beside a street up to a yard two metres higher took the half of the street's tar up with it.) */
export const might = (q: Way): number => (CARRIAGE.has(q.cls) ? q.half * (q.cls === 'service' ? 0.8 : 1) : Math.min(q.half, 1));

/** Where an alley comes into a street that climbs, the street keeps its slope and the alley's mouth is twisted to meet it: what is narrower has no say in
 *  the tar of a broader street, and little beside it. (Each lying level across itself, they met in a step as high as the street climbs in the alley's
 *  breadth.) `beside` how far from a street half as broad as `broadest` each cell lies. */
export interface Sway { broadest: Float32Array<ArrayBuffer>; beside: Float32Array<ArrayBuffer>; /** the same of the streets less broad than that */ second: Float32Array<ArrayBuffer>; next: Float32Array<ArrayBuffer> }
function sway(ways: Way[], land: Land): Sway {
  const { n, cell, half } = land, broadest = new Float32Array(n * n), beside = new Float32Array(n * n).fill(MOUTH);
  // (and of the streets less broad than the broadest there, which an alley minds as well: where the broadest one's reach ended, the ground made a step)
  const second = new Float32Array(n * n), next = new Float32Array(n * n).fill(MOUTH);
  for (const q of ways.filter((v) => CARRIAGE.has(v.cls) && v.half > (v.cls === 'service' ? 2 : 1.7)).sort((a, b) => b.half - a.half)) {
    const m = Math.max(2, Math.ceil(q.line.length / 6) + 1), far = q.half + MOUTH;
    for (let i = 0; i + 1 < m; i++) {
      const [ax, az] = q.line.at((q.line.length * i) / (m - 1)), [bx, bz] = q.line.at((q.line.length * (i + 1)) / (m - 1)), dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, long = Math.sqrt(l2);
      const i0 = Math.max(0, Math.ceil((Math.min(ax, bx) - far + half) / cell - 0.5)), i1 = Math.min(n - 1, Math.floor((Math.max(ax, bx) + far + half) / cell - 0.5)), j0 = Math.max(0, Math.ceil((Math.min(az, bz) - far + half) / cell - 0.5)), j1 = Math.min(n - 1, Math.floor((Math.max(az, bz) + far + half) / cell - 0.5));
      for (let j = j0; j <= j1; j++) for (let c = i0; c <= i1; c++) {
        const x = (c + 0.5) * cell - half - ax, z = (j + 0.5) * cell - half - az, f = (x * dx + z * dz) / l2, g = Math.min(1, Math.max(0, f)), d2 = (x - dx * g) ** 2 + (z - dz * g) ** 2, o = j * n + c;
        if (d2 >= far * far) continue;
        // (past its end it soon has no more say: a round shelf lay there, and the street that ran on narrower fell off it)
        const d = Math.max(0, Math.sqrt(d2) - q.half) + ((i === 0 && f < 0) || (i === m - 2 && f > 1) ? Math.abs(f - g) * long * 1.5 : 0);
        if (q.half > broadest[o] - 0.4) { if (!broadest[o]) broadest[o] = q.half; if (d < beside[o]) beside[o] = d; } else { if (!second[o]) second[o] = q.half; if (d < next[o]) next[o] = d; }
      }
    }
  }
  return { broadest, beside, second, next };
}
/** ... and how much say something of such `might` has in a cell, from 0 to 1. */
export const yields = ({ broadest, beside, second, next }: Sway) => (o: number, h: number): number => (h < broadest[o] - 0.8 ? some(beside[o]) * (h < second[o] - 0.8 ? some(next[o]) : 1) : 1);
const some = (d: number): number => { const t = d > WALKED ? (d - WALKED) / (MOUTH - WALKED) : 0; return t * t * (3 - 2 * t); };

/** A way as it is laid: points two metres apart, which way is right there, and how high it runs. */
type Laid = { q: Way; step: number; p: [number, number][]; r: [number, number][]; up: number[]; /** how much it leans to the right and to the left of its middle, in metres a metre to the right */ lean: [Float32Array, Float32Array] };
/** How steeply a street may lean where another climbs across it, and where one only comes into it from the side; and how fast a lane is brought to the
 *  height of the street it meets. */
const LEAN = 0.16, SIDE = 0.07, RAMP = 0.06;
/** Metres of height between two that meet, from which on one runs over the other; and between two that run on side by side, from which on one lies above the other along a wall.
 *  (A lane on a quay by the Eiffel Tower sank to the road into the tunnel beside it, by up to five metres.) */
const OVER = 3, APART = 1.5;

/** Where streets meet, the ground is one plane: each leans as the other climbs. (Each lying level across itself, the corner between two that climb had
 *  half the height of both, and the street that ran on fell off the broad one's edge in a step.) What is narrower is then brought up or down to the
 *  broader one, over a length that suits the difference. */
export function crossings(laid: Laid[]): void {
  const cell = 4, at = new Map<number, number[]>(), key = (x: number, z: number) => Math.floor(x / cell) * 65536 + Math.floor(z / cell), ease = (t: number) => (t <= 0 ? 1 : t >= 1 ? 0 : 1 - t * t * (3 - 2 * t));
  const drives = (a: Laid) => CARRIAGE.has(a.q.cls) && a.q.half > (a.q.cls === 'service' ? 2 : 1.7);
  laid.forEach((a, w) => { if (drives(a)) a.p.forEach(([x, z], i) => { const k = key(x, z), l = at.get(k); if (l) l.push(w, i); else at.set(k, [w, i]); }); });
  type Meet = { i: number; a: number; k: number; d: number };
  const meets = laid.map((b, w) => {
    const out: Meet[] = [], last = new Map<number, Meet>();
    b.p.forEach(([x, z], i) => {
      for (let dx = -cell; dx <= cell; dx += cell) for (let dz = -cell; dz <= cell; dz += cell) {
        const l = at.get(key(x + dx, z + dz));
        if (l) for (let e = 0; e < l.length; e += 2) if (l[e] !== w) {
          const [ax, az] = laid[l[e]].p[l[e + 1]], d = Math.hypot(ax - x, az - z), was = last.get(l[e]);
          if (d > 1.7 || Math.abs(laid[l[e]].up[l[e + 1]] - b.up[i]) > OVER) continue;
          if (was && i - was.i < 7) { if (d < was.d) { was.i = i; was.k = l[e + 1]; was.d = d; } } else { const m = { i, a: l[e], k: l[e + 1], d }; last.set(l[e], m); out.push(m); }
        }
      }
    });
    return out;
  });
  const rise = laid.map(({ up, step }) => up.map((_, i) => { const a = Math.max(0, i - 2), b = Math.min(up.length - 1, i + 2); return (up[b] - up[a]) / ((b - a) * step); }));
  const leans = laid.map((a, w) => {
    const wants: { i: number; side: number; lean: number; long: number }[] = [];
    if (drives(a)) for (const m of meets[w]) {
      const b = laid[m.a], out = Math.max(1, Math.ceil((a.q.half + 4) / b.step)), [rx, rz] = a.r[m.i];
      for (const e of [-1, 1]) {
        const to = m.k + e * out;
        if (to < 0 || to >= b.p.length) continue;
        const x = b.p[to][0] - b.p[m.k][0], z = b.p[to][1] - b.p[m.k][1], l = Math.hypot(x, z) || 1, cross = (x * rx + z * rz) / l, along = (x * rz - z * rx) / l;
        if (Math.abs(cross) < 0.5) continue;
        wants.push({ i: m.i, side: cross > 0 ? 1 : 0, lean: (((b.up[to] - b.up[m.k]) / l - rise[w][m.i] * along) / cross) * Math.min(1, b.q.half / (a.q.half * 0.6)) * (b.q.cls === 'service' ? 0.5 : 1), long: b.q.half + 1 });
      }
    }
    const lean: Laid['lean'] = [new Float32Array(a.p.length), new Float32Array(a.p.length)];
    for (const side of [0, 1]) {
      const mine = wants.filter((v) => v.side === side).map((v) => { const through = wants.some((u) => u.side !== side && Math.abs(u.i - v.i) * a.step < 6 && u.lean * v.lean > 0), most = through ? LEAN : SIDE; return { ...v, lean: Math.min(most, Math.max(-most, v.lean)) }; });
      if (mine.length) for (let i = 0; i < a.p.length; i++) { let s = 0, t = 0; for (const v of mine) { const f = ease((Math.abs(i - v.i) * a.step - v.long) / 9); s += v.lean * f; t += f; } lean[side][i] = s / Math.max(1, t); }
    }
    return lean;
  });
  laid.forEach((a, w) => { a.lean = leans[w]; });
  for (const w of laid.map((_, i) => i).sort((a, b) => might(laid[b].q) - might(laid[a].q))) {
    const b = laid[w], n = b.p.length, sum = new Float32Array(n), all = new Float32Array(n);
    for (const m of meets[w]) {
      const a = laid[m.a];
      if (might(b.q) >= a.q.half - 0.8) continue;
      const reach = a.q.half + (WALKED + MOUTH) / 2;
      // (reckoned from the nearest point of the street as it goes on: from the one where they meet, what met it in a bend climbed with the arm it doesn't touch)
      let c = m.k;
      const off2 = (i: number, k: number): number => (k < 0 || k >= a.p.length ? Infinity : (b.p[i][0] - a.p[k][0]) ** 2 + (b.p[i][1] - a.p[k][1]) ** 2);
      const high = (i: number): number | null => {
        for (const e of [-1, 1]) while (off2(i, c + e) < off2(i, c)) c += e;
        const [rx, rz] = a.r[c], x = b.p[i][0] - a.p[c][0], z = b.p[i][1] - a.p[c][1], off = x * rx + z * rz, past = (x * rz - z * rx) / a.step, tip = c === (past < 0 ? 0 : a.p.length - 1);
        if (tip ? Math.abs(off) > reach || Math.abs(past) > 1 : off2(i, c) > reach * reach) return null;
        const most = tip ? 1 : 0.5, f = c + Math.min(most, Math.max(-most, past)), k = Math.min(a.p.length - 2, Math.max(0, Math.floor(f))), g = f - k;
        const l = a.lean[off > 0 ? 1 : 0];
        return a.up[k] * (1 - g) + a.up[k + 1] * g + (l[k] * (1 - g) + l[k + 1] * g) * off;
      };
      for (const e of [-1, 1]) {
        let i = m.i, more = 0, any = false;
        c = m.k;
        const mouth = (a.q.half + MOUTH) / b.step, told: number[] = [];
        let apart = false;
        for (; i >= 0 && i < n; i += e) {
          const y = high(i);
          if (y === null) break;
          if ((apart = Math.abs(y - b.up[i]) > APART && told.length > mouth)) break;
          told.push(y - b.up[i]); any = true;
        }
        if (!any) continue;
        // (they run on side by side, but on two levels: it is let go where they begin to part)
        if (apart) while (told.length - 1 > mouth && Math.abs(told[told.length - 1]) > APART / 3) { told.pop(); i -= e; }
        told.forEach((v, c) => { if (c || e > 0) { sum[m.i + c * e] += v * 50; all[m.i + c * e] += 50; } });
        more = told[told.length - 1];
        const far = Math.min(40, Math.max(8, Math.abs(more) / RAMP));
        for (let c = 1; i >= 0 && i < n && c * b.step < far; i += e, c++) { const f = ease((c * b.step) / far); sum[i] += more * f; all[i] += f; }
      }
    }
    for (let i = 0; i < n; i++) if (all[i]) b.up[i] += sum[i] / Math.max(1, all[i]);
  }
  // Two that are as broad as each other give way to neither, and one of them may have been brought to a third since: where they meet, they meet half-way. (Two that forked lay a metre apart, with a heap between them. With more than that between two, one runs above the other along a wall.)
  for (let round = 0; round < 2; round++) for (const [w, b] of laid.entries()) if (drives(b)) for (const m of meets[w]) {
    const a = laid[m.a], more = a.up[m.k] - b.up[m.i];
    if (m.a < w || Math.abs(more) < 0.05 || Math.abs(more) > APART || might(b.q) < a.q.half - 0.8 || might(a.q) < b.q.half - 0.8) continue;
    const far = Math.min(40, Math.max(8, Math.abs(more) / 2 / RAMP));
    for (const [q, at, by] of [[a, m.k, -more / 2], [b, m.i, more / 2]] as const) for (let i = Math.max(0, Math.ceil(at - far / q.step)); i < q.up.length && (i - at) * q.step < far; i++) q.up[i] += by * ease((Math.abs(i - at) * q.step) / far);
  }
}

/** On a slope a house stands on a shelf that was dug for it: level a step or two round its walls, with a bank behind it and another below. (Laid on the survey as it is,
 *  the huts over Wengen stood in the meadow up to their eaves.) `free`: how much of a cell may be moved, from 0 to 1: nothing under a street, nor where a town is houses wall to wall. (In Chefchaouen it heaped earth two meters high in the lanes.) */
function shelves(houses: ArrayLike<number>[][], land: Land, free: (o: number) => number, near: Float32Array): void {
  const { n, cell, half, h } = land, REACH = 4.5, best = new Float32Array(n * n).fill(REACH), goal = new Float32Array(n * n);
  for (const rings of houses) {
    const p = rings[0];
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
    if (x1 - x0 > 45 || z1 - z0 > 45 || x0 < 8 - half || z0 < 8 - half || x1 > half - 8 || z1 > half - 8) continue;
    const own: number[] = []; let loose = 0;
    fill(rings, half, n, (j, a, b) => { for (let i = a; i <= b; i++) { own.push(h[j * n + i]); loose += free(j * n + i); } });
    // (a broad one that lies as it was itself gets none: there was a ditch along its wall)
    if (own.length < 6 || loose < own.length / 2) continue;
    own.sort((a, b) => a - b);
    // (what goes down a steep hill in steps is left to do so)
    const fall = own[Math.floor(own.length * 0.95)] - own[Math.floor(own.length * 0.05)], y = own[own.length >> 1];
    if (fall < 0.7 || fall > 6) continue;
    for (let j = Math.floor((z0 - REACH + half) / cell); j <= (z1 + REACH + half) / cell; j++) for (let i = Math.floor((x0 - REACH + half) / cell); i <= (x1 + REACH + half) / cell; i++) {
      const x = (i + 0.5) * cell - half, z = (j + 0.5) * cell - half, o = j * n + i;
      let d2 = REACH * REACH, in_ = false;
      for (let a = 0, b = p.length - 2; a < p.length; b = a, a += 2) {
        const dx = p[a] - p[b], dz = p[a + 1] - p[b + 1], t = Math.min(1, Math.max(0, ((x - p[b]) * dx + (z - p[b + 1]) * dz) / (dx * dx + dz * dz || 1))), u = x - p[b] - dx * t, v = z - p[b + 1] - dz * t;
        d2 = Math.min(d2, u * u + v * v);
        if (p[a + 1] > z !== p[b + 1] > z && x < p[b] + ((z - p[b + 1]) / dz) * dx) in_ = !in_;
      }
      const d = in_ ? 0 : Math.sqrt(d2);
      if (d >= best[o]) continue;
      const may = 0.12 + Math.max(0, d - 1.3) * 0.95;
      best[o] = d; goal[o] = Math.min(y + may, Math.max(y - may, h[o]));
    }
  }
  // (nor is it banked up against the pavement in front, or dug out behind it: each step away from that it may stand half a step higher. `foot`: the nearest cell of a street, of those a few steps off)
  const foot = new Int32Array(n * n).fill(-1), apart = (o: number, e: number): number => Math.hypot((o % n) - (e % n), ((o / n) | 0) - ((e / n) | 0)) * cell;
  for (let o = 0; o < n * n; o++) if (near[o] > 0.5) foot[o] = o;
  for (const [from, by, beside] of [[n + 1, 1, [-1, -n, -n - 1, 1 - n]], [n * n - n - 2, -1, [1, n, n + 1, n - 1]]] as const) for (let o = from; o > n && o < n * n - n - 1; o += by) if (foot[o] !== o) for (const e of beside) { const f = foot[o + e]; if (f >= 0 && apart(o, f) < 6 && (foot[o] < 0 || apart(o, f) < apart(o, foot[o]))) foot[o] = f; }
  for (let o = 0; o < n * n; o++) if (best[o] < REACH && foot[o] >= 0) { const y = h[foot[o]], most = 0.2 + Math.max(0, apart(o, foot[o]) - 1) * 0.5; goal[o] = Math.min(Math.max(h[o], y + most), Math.max(Math.min(h[o], y - most), goal[o])); }
  for (let o = 0; o < n * n; o++) if (best[o] < REACH) { const more = goal[o] - h[o], t = Math.min(1, (REACH - best[o]) / 1.2) * free(o); h[o] += Math.min(3, Math.max(-3, more)) * t; }
}

/** The ground without whatever stands out of it and is narrower than 2r + 1 squares: the lowest within r of each, and of those the highest. A slope stays as it is. */
function opened(h: Float32Array, n: number, r: number): Float32Array {
  let from: Float32Array = h, to: Float32Array = new Float32Array(n * n);
  for (const [lowest, step, line] of [[true, 1, n], [true, n, 1], [false, 1, n], [false, n, 1]] as const) {
    for (let j = 0; j < n; j++) for (let i = 0, o = j * line; i < n; i++, o += step) {
      let v = from[o];
      for (let d = -Math.min(r, i), e = Math.min(r, n - 1 - i); d <= e; d++) { const u = from[o + d * step]; if (lowest ? u < v : u > v) v = u; }
      to[o] = v;
    }
    const spare = from === h ? new Float32Array(n * n) : from; from = to; to = spare;
  }
  return from;
}

/** How far behind the edge of the water the ground is the quay's own, metres (quays.ts, `embank`). */
const QUAY = 4;
/** Hands back where a square was laid. Streets climb along their length and hardly at all across it, whatever a survey makes of the foot of the walls. */
function level(ways: Way[], land: Land, ground: Plot['ground'], houses: ArrayLike<number>[][], squares: ArrayLike<number>[][], say: ReturnType<typeof yields>, walk: Map<Way, number>, loose: boolean, wet: Uint8Array | null): Uint8Array<ArrayBuffer> {
  const { n, cell, half, h } = land, sum = new Float32Array(n * n), all = new Float32Array(n * n), less = new Float32Array(n * n), few = new Float32Array(n * n), told = new Float32Array(n * n), near = new Float32Array(n * n), off = new Float32Array(n * n).fill(99), soft = 2.5;
  const roof = new Float32Array(houses.length ? n * n : 0);
  for (const r of houses) fill(r, half, n, (j, a, b) => { roof.fill(1, j * n + a, j * n + b + 1); });
  /** How far a town's pavement goes on level beyond the usual three metres: to the walls, where they stand no more than ten back on ground about as high. */
  const broad = (x: number, z: number, rx: number, rz: number, y: number, from: number): number => {
    for (let o = from; o < from + 8; o += 0.5) {
      const i = Math.floor((x + rx * o + half) / cell), j = Math.floor((z + rz * o + half) / cell);
      if (i < 0 || j < 0 || i >= n || j >= n) return from;
      if (roof[j * n + i]) return Math.abs(ground(x + rx * (o - 0.6), z + rz * (o - 0.6)) - y) < 0.9 ? o + 0.3 : from;
    }
    return from;
  };
  const kept = new Uint8Array(n * n); // what carriages go on: a square ends there, and a path beside it has no say in how high it lies
  const mark = new Uint8Array(squares.length ? n * n : 0);
  for (const r of squares) fill(r, half, n, (j, a, b) => { if (j > 0 && j < n - 1) mark.fill(1, j * n + Math.max(1, a), j * n + Math.min(n - 2, b) + 1); });
  const across = (q: Way): boolean => { let c = 0; for (let k = 0; k < 9; k++) { const [x, z] = q.line.at((q.line.length * (k + 0.5)) / 9), i = Math.floor((x + half) / cell), j = Math.floor((z + half) / cell); if (i >= 0 && j >= 0 && i < n && j < n && mark[j * n + i]) c++; } return c > 4; };
  const laid: Laid[] = [];
  for (const q of ways) {
    if (squares.length && !CARRIAGE.has(q.cls) && across(q)) continue; // (it is part of the square, and lies as that does)
    const L = q.line.length, m = Math.max(3, Math.round(L / 2) + 1), wide = q.town ? (q.half < 3.2 ? 6 : 3.5) : 5, y: number[] = [], p: [number, number][] = [], r: [number, number][] = [];
    for (let i = 0; i < m; i++) {
      const s = (L * i) / (m - 1), v = [-1, 0, 1].map((t) => ground(...q.line.at(s, t))).sort((a, b) => a - b), w = q.line.way(s, 0.75);
      p.push(q.line.at(s)); y.push(v[1]); r.push([-w[1], w[0]]);
    }
    // smoothed along it; its ends stay where the next street begins
    const k = Math.min(m - 1, Math.ceil(wide * 2.6)), at = (i: number) => (i < 0 ? 2 * y[0] - y[-i] : i >= m ? 2 * y[m - 1] - y[2 * (m - 1) - i] : y[i]), up = y.map((_, i) => { let a = 0, b = 0; for (let d = -k; d <= k; d++) { const g = Math.exp((-d * d) / (1.125 * wide * wide)); a += at(i + d) * g; b += g; } return a / b; });
    laid.push({ q, step: L / (m - 1), p, r, up, lean: [new Float32Array(m), new Float32Array(m)] });
  }
  crossings(laid);
  // Two streets in one bank, metres apart in height, have nothing to do with each other: shaded into one another, the upper one's tar hung down to the lower like
  // a cloth. There the nearest alone says how high it lies, with those that lie about as high. (first: who that is, and where they differ so much)
  const low = new Float32Array(n * n).fill(1e9), high = new Float32Array(n * n).fill(-1e9), brink = new Float32Array(n * n).fill(99), its = new Float32Array(n * n), firm = new Uint8Array(n * n);
  const lay = (torn: Uint8Array | null): void => { for (const { q, p, r, up, lean } of laid) {
    const street = CARRIAGE.has(q.cls), m = p.length, reach = q.half + (q.kerbed ? Math.max(3.2, walk.get(q) ?? 0) /* (all its pavement: the last metre of a broad one bent up into the lawn in Levittown) */ : 1.6), strong = might(q), out = q.half + MOUTH, paved = q.kerbed ? 2.4 : 0.5, /** (the shelf a street lies on is broader than its tar, or the foot of the bank is) */ rim = q.half + (street ? 1 : 0), true_ = p.map(([x, z], i) => street && Math.abs(up[i] - ground(x, z)) < 1.5);
    const wider = [-1, 1].map((e) => { if (!q.kerbed || !q.town || !roof.length) return null; const w = p.map(([x, z], i) => broad(x, z, r[i][0] * e, r[i][1] * e, up[i], reach)); return w.map((_, i) => { let a = 0, b = 0; for (let d = -3; d <= 3; d++) if (w[i + d]) { a += w[i + d]; b++; } return a / b; }); });
    for (let i = 0; i + 1 < m; i++) {
      const [ax, az] = p[i], dx = p[i + 1][0] - ax, dz = p[i + 1][1] - az, l2 = dx * dx + dz * dz, far = Math.max(reach, ...wider.map((w) => (w ? Math.max(w[i], w[i + 1]) : 0))) + soft;
      if (l2 < 1e-6) continue;
      const i0 = Math.max(0, Math.ceil((Math.min(ax, ax + dx) - far + half) / cell - 0.5)), i1 = Math.min(n - 1, Math.floor((Math.max(ax, ax + dx) + far + half) / cell - 0.5)), j0 = Math.max(0, Math.ceil((Math.min(az, az + dz) - far + half) / cell - 0.5)), j1 = Math.min(n - 1, Math.floor((Math.max(az, az + dz) + far + half) / cell - 0.5));
      const past = (i === 0 ? 1 : 0) + (i === m - 2 ? 2 : 0), [rx, rz] = r[i], near_ = q.half + 1.2, [left, right] = wider, f2 = far * far, u0 = up[i], u1 = up[i + 1], l0 = left ? left[i] : 0, l1 = left ? left[i + 1] : 0, r0 = right ? right[i] : 0, r1 = right ? right[i + 1] : 0;
      for (let j = j0; j <= j1; j++) {
        const z = (j + 0.5) * cell - half - az, zz = z * dz;
        for (let c = i0, o = j * n + i0; c <= i1; c++, o++) {
          const x = (c + 0.5) * cell - half - ax, f = (x * dx + zz) / l2, g = f < 0 ? 0 : f > 1 ? 1 : f, ox = x - dx * g, oz = z - dz * g, d2 = ox * ox + oz * oz;
          if (d2 >= f2 || (torn && !torn[o]) || (!street && kept[o])) continue;
          const side = ox * rx + oz * rz, over = side > 0, ends = over ? (right ? r0 * (1 - g) + r1 * g : reach) : left ? l0 * (1 - g) + l1 * g : reach, d = Math.sqrt(d2), t_ = (ends + soft - d) / soft;
          if (t_ <= 0) continue;
          const t = t_ < 1 ? t_ : 1, e = d > 0.5 ? d : 0.5, own = say(o, strong);
          if (own < 0.001) continue;
          let w = (t / (e * e * e) / (1 + 4 * Math.abs(f - g))) * own; const l = lean[over ? 1 : 0], v = (f < 0 && past & 1) || (f > 1 && past & 2) ? f : g, y = u0 * (1 - v) + u1 * v + (l[i] * (1 - g) + l[i + 1] * g) * Math.min(out, Math.max(-out, side));
          if (torn) { const like = 2.5 - Math.abs(y - its[o]); if (like <= 0) continue; if (like < 1) w *= like; }
          else { if (y < low[o]) low[o] = y; if (y > high[o]) high[o] = y; if (d - rim < brink[o]) { brink[o] = d - rim; its[o] = y; } if (street && d < q.half + paved && firm[o] !== 1) firm[o] = true_[i] && true_[i + 1] ? 1 : 2; }
          // (what gives way to a broader street is reckoned by itself, and shaded into the other: weighed together, whichever ran nearer won, and there was a step)
          // (and on its own ground only: one that ran by ten steps off had as much of a say in the middle of the broader street as in its own, and a heap stood there)
          if (own > 0.999) { sum[o] += y * w; all[o] += w; } else { less[o] += y * w; few[o] += w; const say_ = own * Math.min(1, Math.max(0, (q.half + 3.5 - d) / 3)); if (say_ > told[o]) told[o] = say_; }
          if (t > near[o]) near[o] = t; if (t > 0.98 && d < near_ && street) kept[o] = 1; if (d < off[o]) off[o] = d;
        }
      }
    }
  } };
  lay(null);
  const torn = new Uint8Array(n * n); let tears = 0;
  // (only where the survey has a bank, too, of more than two steps in ten: broad streets side by side on an even slope lie as far apart, each level across itself, and there they do go over into one another)
  const bank = (o: number): boolean => { const i = o % n, j = (o / n) | 0; let a = h[o], b = a; for (let d = -6; d <= 6; d++) for (const y of [h[j * n + Math.min(n - 1, Math.max(0, i + d))], h[Math.min(n - 1, Math.max(0, j + d)) * n + i]]) { if (y < a) a = y; if (y > b) b = y; } return b - a > 2.7 * cell; };
  for (let o = 0; o < n * n; o++) if (high[o] - low[o] > 1.5 && bank(o)) { torn[o] = 1; tears++; sum[o] = all[o] = less[o] = few[o] = told[o] = 0; }
  if (tears) lay(torn);
  const goal = new Float32Array(n * n).fill(NaN), left: number[] = [];
  for (let o = 0; o < n * n; o++) if (all[o] > 0 || few[o] > 0) {
    const a = all[o] > 0 ? sum[o] / all[o] : 0, b = few[o] > 0 ? less[o] / few[o] : a, h_ = h[o], more = (all[o] > 0 ? a + (b - a) * told[o] : b) - h[o], keep = Math.min(0.15, Math.max(-0.15, more * 0.15)), t = near[o], steep = off[o] * 1.1, most = 1.6 + steep, sure = firm[o] === 1 || (firm[o] === 2 && torn[o]), same = Math.min(1, Math.max(0, (4 + steep - Math.abs(more)) / 2)); // (on a hillside its edge is cut in, or built up, by as much as it is wide)
    // (where the middle of a street lies as the survey has it, all of it does: its edge in the survey's picture of a cliff or a wall was left lying metres below it, or above)
    h[o] += sure ? more - keep : Math.min(most, Math.max(-most, more - keep)) * t * t * (3 - 2 * t) * same;
    if (t > 0.98) { goal[o] = h_ + more; if (Math.abs(goal[o] - h[o]) > 0.4) left.push(o); }
  }
  // (a street does not leave its own level for a few steps: where the survey has a heap too high to be cut, or two streets lie in one bank, a ridge stood across the tar)
  const lone = left.filter((o) => {
    const i = o % n, j = (o / n) | 0; let m = 0, bad = 0;
    for (let b = Math.max(0, j - 4); b <= Math.min(n - 1, j + 4); b++) for (let a = Math.max(0, i - 4); a <= Math.min(n - 1, i + 4); a++) { const e = b * n + a; if (goal[e] === goal[e]) { m++; if (Math.abs(goal[e] - h[e]) > 0.4) bad++; } }
    return bad < 0.35 * m;
  });
  for (const o of lone) h[o] = goal[o];
  if (!houses.length) return new Uint8Array(0);
  // Between houses a survey is guesswork: what it saw of stoops, sunk yards and walls is left as humps. People have made it even there.
  const thick = roof.slice(), even = h.slice() as Float32Array, over = Math.round(6 / cell);
  blur(thick, n, Math.round(9 / cell));
  // (the bed of a river has no say in how high its quay lies: York's street along the Ouse sank half a meter between the walk and the houses, and its cobbles hung in there like a cloth)
  const dry = wet && Float32Array.from(wet, (v) => (v ? 0 : 1));
  if (dry) for (let o = 0; o < n * n; o++) even[o] *= dry[o];
  blur(even, n, over);
  if (dry) { blur(dry, n, over); for (let o = 0; o < n * n; o++) even[o] = dry[o] > 0.05 ? even[o] / dry[o] : h[o]; }
  // (and a heap no broader than a few steps is no hill: a wall, the edge of a terrace, half a house the survey forgot to take away. In Grindelwald one stood before a shop's window)
  const flat = opened(wet ? h.map((y, o) => (wet[o] ? Math.max(y, even[o]) : y)) : h, n, Math.round(2.5 / cell));
  for (let o = 0; o < n * n; o++) if (thick[o] > 0.05 && h[o] > flat[o] + 0.35) h[o] += (flat[o] + 0.35 - h[o]) * Math.min(1, (thick[o] - 0.05) / 0.08) * (1 - near[o] * near[o]);
  for (let o = 0; o < n * n; o++) if (thick[o] > 0.08) {
    const more = even[o] - h[o], t = Math.min(1, (thick[o] - 0.08) / 0.17) * (1 - near[o] * near[o]);
    h[o] += more * t * Math.min(1, Math.max(0, (1.8 - Math.abs(more)) / 0.9));
  }
  // (half a cell beyond a street's corner is still under its tar: a third of a shelf two metres high was a bump in it, so all of that is let alone)
  if (loose) shelves(houses, land, (o) => (thick[o] > 0.42 ? 0 : Math.max(0, 1 - 2 * near[o])), near);
  // A square is laid from the streets on one side to the walls on the other as evenly as they lie: a skin stretched between them. What the survey saw
  // inside it was trees, awnings and a statue. (One on a hillside is a slope then, and no heap.)
  // (and to its quay, whose edge lies as high as it was built: stretched on over the water it sagged to the bed, and the pavement of Cape Town's harbor ended in a ditch before the edge stones)
  const shore = new Uint8Array(wet && mark.length ? n * n : 0), brim = Math.ceil(QUAY / cell);
  if (shore.length) for (let o = 0; o < n * n; o++) if (wet![o] && [o - 1, o + 1, o - n, o + n].some((e) => mark[e] || (wet![e] === 0 && e >= 0 && e < n * n))) {
    const i = o % n, j = (o / n) | 0;
    for (let b = Math.max(0, j - brim); b <= Math.min(n - 1, j + brim); b++) for (let a = Math.max(0, i - brim); a <= Math.min(n - 1, i + brim); a++) if ((a - i) ** 2 + (b - j) ** 2 <= brim * brim) shore[b * n + a] = 1;
  }
  const inner: number[] = [];
  for (let o = 0; o < mark.length; o++) if (mark[o] && !kept[o] && !shore[o]) inner.push(o); else mark[o] = 0;
  // (its outline is drawn a step or two from the kerb: what lies between goes with it)
  let rim = inner.slice();
  for (let k = 0; k < 7; k++) { const next: number[] = []; for (const o of rim) for (const e of [o - 1, o + 1, o - n, o + n]) if (e > n && e < n * (n - 1) && !mark[e] && !kept[e] && !shore[e] && !roof[e] && near[e] > 0.3) { mark[e] = 1; next.push(e); inner.push(e); } rim = next; }
  if (!inner.length || inner.length > 4e5) return new Uint8Array(0);
  // (coarse steps first, or a broad square would take thousands of rounds)
  const four = new Int32Array(inner.length * 4), ways_ = [-1, 1, -n, n];
  for (const step of [16, 8, 4, 2, 1]) {
    // (who its four neighbors are is the same in every round)
    inner.forEach((o, q) => { for (let w = 0; w < 4; w++) { let e = o; for (let m = 0; m < step && mark[e]; m++) e += ways_[w]; four[q * 4 + w] = e; } });
    for (let k = 0; k < (step > 1 ? 24 : 30); k++) for (let q = k & 1 ? inner.length - 1 : 0; q >= 0 && q < inner.length; q += k & 1 ? -1 : 1) {
      const o = inner[q], l = four[q * 4], r = four[q * 4 + 1], u = four[q * 4 + 2], v = four[q * 4 + 3], a = o - l, b = r - o, c = (o - u) / n, d = (v - o) / n;
      h[o] = (h[l] / a + h[r] / b + h[u] / c + h[v] / d) / (1 / a + 1 / b + 1 / c + 1 / d);
    }
  }
  return mark;
}

/** All that hangs on, fit to be sent to another worker (helper.ts), for the kerbs are drawn meanwhile. `ways`: first the `low` carriageways, then who goes on foot; `lands`: the near square and the one round it. */
export interface LevelAsk { ways: (Pick<Way, 'cls' | 'half' | 'kerbed' | 'town'> & { p: Float64Array; walk: number })[]; low: number; lands: Land[]; houses: ArrayLike<number>[][]; squares: ArrayLike<number>[][]; /** a village of houses that stand each by itself, and no old town, whose lanes run right along the walls */ loose: boolean; /** the near square's water */ wet: Uint8Array | null }
/** ... and what comes back: the near square's heights, and the cells in which a square was laid. */
export interface Level extends Sway { h: Float32Array<ArrayBuffer>; laid: Uint8Array<ArrayBuffer> }
export const levelAsk = (low: Way[], onFoot: Way[], lands: Land[], houses: ArrayLike<number>[][], squares: ArrayLike<number>[][], wide: number, loose: boolean, wet: Uint8Array | null = null): LevelAsk =>
  ({ ways: [...low, ...onFoot].map(({ line, cls, half, kerbed, town }) => ({ p: line.points(), cls, half, kerbed, town, walk: kerbed ? (WALK[cls] ?? 2.6) * wide + 0.8 : 0 })), low: low.length, lands: lands.slice(0, 2), houses, squares, loose, wet });
export async function levelOf({ ways, low, lands, houses, squares, loose, wet }: LevelAsk): Promise<Level> {
  // (done by the maker itself, it is not to alter the ground before that is asked for)
  const near = { ...lands[0], h: Float32Array.from(lands[0].h) }, all = ways.map(({ p, ...q }) => ({ ...q, line: new Line(p) }) as unknown as Way), s = sway(all.slice(0, low), near), laid = level(all, near, overland([near, ...lands.slice(1)]), houses, squares, yields(s), new Map(all.map((q, i) => [q, ways[i].walk])), loose, wet);
  return { ...s, h: near.h, laid };
}

/** The ground under lanes that are paved from wall to wall, level across all their breadth: the stones lie on it, and a hump would come through.
 *  `lanes`: along each, a point of its left edge, the way across and how broad it is. `mights`: that of the street each belongs to. */
export function even(lanes: number[][][], land: Land, ground: Plot['ground'], say: ReturnType<typeof yields>, mights: number[]): void {
  const { n, cell, half, h } = land, sum = new Map<number, [number, number, number]>(), rim = 0.8, soft = 1.6;
  for (const [k, p] of lanes.entries()) {
    const raw = p.map(([x, z, ox, oz, w]) => { const y = [0.12, 0.3, 0.5, 0.7, 0.88].map((t) => ground(x + ox * w * t, z + oz * w * t)).sort((a, b) => a - b); return (y[1] + y[2] + y[3]) / 3; });
    const up = raw.map((_, i) => { let a = 0, b = 0; for (let d = -2; d <= 2; d++) if (raw[i + d] !== undefined) { const f = 3 - Math.abs(d); a += raw[i + d] * f; b += f; } return a / b; });
    // (where it comes into a street it goes over into that one's slope: level to its last stone, it stood across it as a step)
    const mid = p.map(([x, z, ox, oz, w]) => [x + (ox * w) / 2, z + (oz * w) / 2]), run = [0]; for (let i = 1; i < p.length; i++) run.push(run[i - 1] + Math.hypot(mid[i][0] - mid[i - 1][0], mid[i][1] - mid[i - 1][1]));
    for (let i = 0; i + 1 < p.length; i++) {
      const [q, r] = [p[i], p[i + 1]], ax = q[0] + (q[2] * q[4]) / 2, az = q[1] + (q[3] * q[4]) / 2, bx = r[0] + (r[2] * r[4]) / 2, bz = r[1] + (r[3] * r[4]) / 2, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, len = run[i + 1] - run[i], far = Math.max(q[4], r[4]) / 2 + rim + soft;
      for (let j = Math.max(0, Math.floor((Math.min(az, bz) - far + half) / cell)); j <= Math.min(n - 1, (Math.max(az, bz) + far + half) / cell); j++) for (let c = Math.max(0, Math.floor((Math.min(ax, bx) - far + half) / cell)); c <= Math.min(n - 1, (Math.max(ax, bx) + far + half) / cell); c++) {
        const x = (c + 0.5) * cell - half - ax, z = (j + 0.5) * cell - half - az, f = (x * dx + z * dz) / l2, g = Math.min(1, Math.max(0, f)), d = Math.hypot(x - dx * g, z - dz * g), wide = (q[4] * (1 - g) + r[4] * g) / 2, o = j * n + c, in_ = Math.min(run[i] + f * len, run[p.length - 1] - run[i] - f * len), t = Math.min(1, (wide + rim + soft - d) / soft) * Math.min(1, Math.max(0, (in_ + 1) / 3)) * say(o, mights[k]);
        if (t <= 0.001) continue;
        const w = t / (0.5 + d) ** 2, e = sum.get(o), y = up[i] * (1 - g) + up[i + 1] * g;
        if (e) { e[0] += y * w; e[1] += w; if (t > e[2]) e[2] = t; } else sum.set(o, [y * w, w, t]);
      }
    }
  }
  for (const [o, [y, w, t]] of sum) { const more = y / w - h[o]; h[o] += more * t * t * (3 - 2 * t) * Math.min(1, Math.max(0, (5 - Math.abs(more)) / 2)); }
}

/** How far each way the straightedge reaches, in cells, how often it goes over the whole, and how far it may move a stone in all. */
const REACHES = 3, ROUNDS = 4, FAR = 0.45;
/** Stones are laid by a line: over a few steps a paved street is as good as flat, however it climbs. Where lanes meet and squares begin, each laid by a rule of its own, the
 *  ground was left in waves a hand high, and the joints ran over them like the weave of a cloth. Each cell of `mine` goes to the plane through those about it; one
 *  marked 2 stays as it is, but has its say. What lies more than a bank higher or lower has none. */
export function raked({ h, n }: Land, mine: Uint8Array): void {
  const was = h.slice(), R = REACHES, off: number[] = [], g: number[] = [], di: number[] = [], dj: number[] = [], most: number[] = [];
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const d = Math.hypot(i, j); if (d < R + 0.5) { off.push(j * n + i); di.push(i); dj.push(j); g.push(1 - (d / (R + 0.7)) ** 2); most.push(0.3 + 0.3 * d); } }
  const cells = new Int32Array(n * n); let many = 0;
  for (let j = R; j < n - R; j++) for (let i = R; i < n - R; i++) if (mine[j * n + i] === 1) cells[many++] = j * n + i;
  const to = new Float32Array(many), size = off.length;
  for (let k = 0; k < ROUNDS; k++) {
    for (let c = 0; c < many; c++) {
      const o = cells[c], y = h[o]; let w = 0, x = 0, z = 0, xx = 0, zz = 0, xz = 0, v = 0, vx = 0, vz = 0;
      for (let q = 0; q < size; q++) {
        const e = o + off[q];
        if (!mine[e]) continue;
        const d = h[e] - y;
        if (d > most[q] || d < -most[q]) continue;
        const f = g[q], fi = f * di[q], fj = f * dj[q];
        w += f; x += fi; z += fj; xx += fi * di[q]; zz += fj * dj[q]; xz += fi * dj[q]; v += f * d; vx += fi * d; vz += fj * d;
      }
      // (how high the plane that fits them best is over the cell itself)
      const a = xx * zz - xz * xz, b = x * zz - z * xz, r = x * xz - z * xx, det = w * a - x * b + z * r;
      const more = det > 0.02 * w * w * w ? (v * a - vx * b + vz * r) / det : 0;
      to[c] = Math.min(was[o] + FAR, Math.max(was[o] - FAR, y + more));
    }
    // (what lies even already is not gone over again)
    let left = 0;
    for (let c = 0; c < many; c++) { const o = cells[c], more = to[c] - h[o]; h[o] = to[c]; if (more > 0.002 || more < -0.002) cells[left++] = o; }
    many = left;
  }
}

/** What a road is made of, where the map says or by what such roads are: a drive with one way in and another out is no farm track. */
export function madeOf(r: Road): number {
  const said = [...r.said], loose = said.find((v) => LOOSE.has(v)), stone = said.find((v) => /sett|cobble|pebble/.test(v)), hard = said.some((v) => v === 'paved' || v === 'asphalt' || v === 'concrete');
  const told = stone ? COBBLE : said.some((v) => /paving|plates|brick|stone|tiles/.test(v)) ? PAVING : loose ? (['dirt', 'ground', 'earth', 'mud', 'grass'].includes(loose) || (loose === 'unpaved' && !r.country) ? SOIL : GRAVEL) : hard ? ASPHALT : -1;
  if (r.rail) return GRAVEL;
  if (CARRIAGE.has(r.cls) || r.cls === 'cycleway') return told >= 0 ? told : r.country && !r.one && (r.cls === 'service' || r.cls === 'unknown') ? GRAVEL : ASPHALT;
  if (['track', 'path', 'bridleway'].includes(r.cls)) return told >= 0 && told !== ASPHALT ? told : r.country && r.cls === 'path' ? SOIL : GRAVEL;
  return told >= 0 && told !== ASPHALT ? told : r.country && r.cls === 'footway' ? GRAVEL : PAVING; // (nobody lays slabs through a wood)
}

const NOISE = 256;
/** Numbers about nought that change over so many cells, to look up. */
function noise(over: number, seed: number): Float32Array {
  const m = Math.round(NOISE / over), g = new Float32Array(m * m), out = new Float32Array(NOISE * NOISE);
  let a = seed;
  for (let i = 0; i < g.length; i++) { a = Math.imul(a ^ (a >>> 15), 2246822507) + 0x9e3779b9 | 0; g[i] = ((a >>> 8) & 0xffff) / 32768 - 1; }
  const s = (t: number) => t * t * (3 - 2 * t);
  for (let j = 0; j < NOISE; j++) for (let i = 0; i < NOISE; i++) {
    const u = (i * m) / NOISE, v = (j * m) / NOISE, a0 = Math.floor(u), b0 = Math.floor(v), f = s(u - a0), h = s(v - b0), at = (x: number, y: number) => g[(y % m) * m + (x % m)];
    out[j * NOISE + i] = (at(a0, b0) * (1 - f) + at(a0 + 1, b0) * f) * (1 - h) + (at(a0, b0 + 1) * (1 - f) + at(a0 + 1, b0 + 1) * f) * h;
  }
  return out;
}

/** The class of every half metre a road lies on, 255 where none does. `drawn`: streets without a kerb in a town, whose tar is a mesh with a clean edge:
 * the ground's own tar stays a foot inside it, or its steps of half a metre show along the paving. */
export function surface(roads: Road[], field: Field, sheet: Float32Array, tars: (q: Way) => boolean, drawn: Set<Road>, half: number, n: number, /** nobody sows or paves beside the streets */ worn = false): Uint8Array {
  const of = new Uint8Array(n * n).fill(255), cell = (2 * half) / n, edge = noise(3, 11), wild = noise(5, 29);
  // along a line, so far each way; `wear`: how much its edge crumbles; `when`: only where that says so
  const stroke = (p: number[], hw: number, cls: number, wear: number, when: ((o: number, k: number) => boolean) | null = null): void => {
    const l = new Line(p), far = hw + wear;
    for (let i = 0; i + 1 < l.n; i++) {
      const ax = l.x[i], az = l.z[i], dx = l.x[i + 1] - ax, dz = l.z[i + 1] - az, l2 = dx * dx + dz * dz, open0 = i === 0, open1 = i + 2 === l.n;
      const j0 = Math.max(0, Math.ceil((Math.min(az, az + dz) - far + half) / cell - 0.5)), j1 = Math.min(n - 1, Math.floor((Math.max(az, az + dz) + far + half) / cell - 0.5));
      for (let j = j0; j <= j1; j++) {
        const z = (j + 0.5) * cell - half - az;
        // the stretch of this row that can be near
        let lo = Math.min(0, dx) - far, hi = Math.max(0, dx) + far;
        if (Math.abs(dz) > 1e-3) { const reach = (far * Math.sqrt(l2)) / Math.abs(dz), mid = (z * dx) / dz; lo = Math.max(lo, mid - reach); hi = Math.min(hi, mid + reach); }
        for (let c = Math.max(0, Math.ceil((lo + ax + half) / cell - 0.5)), e = Math.min(n - 1, Math.floor((hi + ax + half) / cell - 0.5)); c <= e; c++) {
          const x = (c + 0.5) * cell - half - ax, f = (x * dx + z * dz) / l2;
          if ((f < 0 && open0) || (f > 1 && open1)) continue;
          const g = f < 0 ? 0 : f > 1 ? 1 : f, k = (j % NOISE) * NOISE + (c % NOISE), r = hw + wear * edge[k], ox = x - dx * g, oz = z - dz * g;
          if (ox * ox + oz * oz < r * r) { const o = j * n + c; if (!when || when(o, k)) of[o] = cls; }
        }
      }
    }
  };
  const ground = roads.filter((r) => !r.up && !r.deep);
  // where few streets have kerbs, people walk, park and trade along the others, and nothing grows beside them
  if (worn) for (const r of ground) if (!r.kerbed && !r.rail && CARRIAGE.has(r.cls)) stroke(r.p, r.w / 2 + (r.country ? 1.1 : 2), SOIL, 1.4);
  for (const r of ground) if (r.kerbed && !r.lawn) stroke(r.p, r.w / 2 + 2.4, PAVING, 0.06);
  // beside a road through open country the ground is bare a little way
  for (const r of ground) if (r.country && !r.rail && CARRIAGE.has(r.cls) && madeOf(r) === ASPHALT) stroke(r.p, r.w / 2 + 0.35, SOIL, 0.3, (_, k) => wild[k] > -0.2);
  for (const r of ground) if (r.rail && r.cls !== 'tram' && r.cls !== 'subway' && r.cls !== 'monorail') stroke(r.p, 1.7, GRAVEL, 0.3);
  for (const r of ground) if (r.rail && r.sub === 'median') stroke(r.p, 1.7, PAVING, 0);
  // (the greater street runs on where a lesser one comes into it: no lane's setts reach to the middle of a high street)
  const GREAT = ['service', 'living_street', 'unclassified', 'residential', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway'], order = (r: Road) => (CARRIAGE.has(r.cls) ? 2 + Math.max(0, GREAT.indexOf(r.cls)) / 5 + r.w / 500 + (madeOf(r) === ASPHALT ? 0.1 : 0) : 1); // (nor the setts of a lane into a street as great that is tarred)
  for (const r of ground.filter((q) => !q.rail).sort((a, b) => order(a) - order(b))) {
    const m = madeOf(r), clean = m === ASPHALT && drawn.has(r);
    stroke(r.p, Math.max(r.w / 2 - (clean ? 0.35 : 0), 0.45), m, clean ? 0 : m === PAVING || m === COBBLE || (m === ASPHALT && !r.country) ? 0.06 : 0.3);
    if (r.country && (m === GRAVEL || m === SOIL) && r.cls !== 'path' && r.w < 6 && r.w > 2.4) stroke(r.p, 0.42, 255, 0.2, (_, k) => wild[k] > -0.1); // grass between the wheels
  }
  // the rounded corners of the tar
  for (let o = 0; o < n * n; o++) if (sheet[o] < 0 && of[o] !== ASPHALT && of[o] !== COBBLE) {
    const i = o % n, j = (o - i) / n;
    const deep = field.read((i + 0.5) * cell - half, (j + 0.5) * cell - half), q = field.who >= 0 ? field.ways[field.who] : null;
    if (q && tars(q) && (deep < -0.35 || q.kerbed || !q.town)) of[o] = ASPHALT;
  }
  return of;
}

/** Paints an area over it. */
export function area(of: Uint8Array, rings: ArrayLike<number>[], cls: number, half: number, n: number, over: (was: number) => boolean = () => true): void {
  fill(rings, half, n, (j, a, b) => { for (let i = a; i <= b; i++) if (over(of[j * n + i])) of[j * n + i] = cls; });
}
export { ASPHALT, PAVING, GRAVEL, SOIL, COBBLE };
