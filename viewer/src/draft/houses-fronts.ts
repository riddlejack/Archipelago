// WHAT STANDS BEFORE A HOUSE'S WALL AND MAKES IT ONE OF ITS COUNTRY: the timbers of a half-timbered front, the porch of an American or an
// Australian one, the small roof over a Japanese ground floor, the stepped and curved gables of the Low Countries and the Hanse. As
// photocopy/carpentry.py and photocopy/gevels.py build them for full worlds; what each kind of house has is told here by its family.
import { BLANK, GILT, IRON, TIMBER, TRIM, WALL, type Mesh, type Pt } from './houses-mesh';
import { FRONT, roll, type Edge, type Grid } from './houses-raise';

type V3 = [number, number, number];
/** A flat piece of so many corners, facing n whichever way round they are told. */
export function face(M: Mesh, p: readonly V3[], n: V3, kind: number): void {
  const [a, b, c] = p, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const back = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2] < 0, q = back ? [...p].reverse() : p, o = M.K.n;
  // (along the wall as the page counts it, or all of a stone's grain is drawn out into stripes: the undersides of Arequipa's arches)
  const h = Math.hypot(n[0], n[2]) || 1;
  for (const [x, y, z] of q) M.corner(x, y, z, n[0], n[1], n[2], (x * n[2] - z * n[0]) / h, 0, kind, 0);
  for (let i = 1; i + 1 < q.length; i++) M.tri(o, o + i, o + i + 1);
}

/** How often a house of these kinds shows the frame it is built on: the rest had it covered with render. */
export const FRAMED: Record<string, number> = { 'half timbered': 0.86, 'alsatian house': 0.95, 'thatched cottage': 0.4, 'basque house': 0.35, 'ottoman house': 0.3 };

/** The frame of a half-timbered wall, as carpentry.py has it: a sill along every floor, heavy posts at the corners, a post on either side of each window with a rail
 *  under and over it, no more than an arm's span from one post to the next, and braces that run from a sill to a post, where no shutter covers them. No two timbers are
 *  of one tone or quite straight. `top`: the wall's height along it; `peak`: its highest; `shops`: the frame begins over the ground floor. */
export function timbers(M: Mesh, e: Edge, g: Grid, n: number, f: ArrayLike<number>, top: (u: number) => number, peak: number, seed: number, shops: boolean, /** the bay its door is in, or -1 */ door: number, sketch: boolean, /** metres from post to post at the most */ apart = 1.35): void {
  // (in France post stands by post, a hand or two of plaster between them, and hardly a rail; a field broader than it is high is German)
  const tight = apart < 0.8;
  const L = e.L, nx = -e.dz, nz = e.dx, OFF = 0.02;
  let count = 0;
  const bar = (U0: number, Y0: number, U1: number, Y1: number, wide: number, off = OFF): void => {
    const own = 500 + ((L * 10) | 0) * 7 + count++, stands = Math.abs(U1 - U0) < Math.abs(Y1 - Y0), edge = Math.min(U0, U1) < 0.2 || Math.max(U0, U1) > L - 0.2;
    // (hewn with an axe and settled since: a post leans by a thumb or two, a rail sags by one, and either end has its own width)
    const lean = (k: number): number => (sketch || (stands && edge) ? 0 : (roll(seed, own + k) - 0.5) * (stands ? 0.055 : 0.03));
    const u0 = stands ? U0 + lean(9000) : U0, u1 = stands ? U1 + lean(12000) : U1, y0 = stands ? Y0 : Y0 + lean(9000), y1 = stands ? Y1 : Y1 + lean(12000), l = Math.hypot(u1 - u0, y1 - y0);
    if (l < 0.05) return;
    const w0 = wide * (0.37 + 0.27 * roll(seed, own)), w1 = w0 * (0.86 + 0.28 * roll(seed, own + 3000)), su = -(y1 - y0) / l, sy = (u1 - u0) / l, at = (u: number, y: number): [number, number, number] => [e.x + e.dx * u + nx * off, y, e.z + e.dz * u + nz * off];
    M.flat4([at(u0 - su * w0, y0 - sy * w0), at(u1 - su * w1, y1 - sy * w1), at(u1 + su * w1, y1 + sy * w1), at(u0 + su * w0, y0 + sy * w0)], nx, 0, nz, TRIM, 700.5 + 99 * roll(seed, own + 6000));
  };
  const eave = Math.min(top(0), top(L)) - 0.1, foot = g.ground + 0.35, floors = Array.from({ length: g.floors }, (_, i) => g.first + i * g.storey).filter((y) => y < eave - 0.8);
  // (a house of one row of windows has its ground floor at `first`)
  const levels = shops || (floors[0] ?? Infinity) - foot < 1 ? floors : [foot, ...floors];
  if ((!levels.length && !shops) || L < 1.6) return;
  levels.push(Math.min(eave, g.first + g.floors * g.storey));
  const m = Math.max(n, 1), bw = L / m, end = Math.min(0.16, L * 0.06), half = n ? Math.min(Math.min(f[20], bw - 0.36) * 0.5 + 0.11, bw / 2 - end) /* (as wide as the page cuts it: taken for too broad, a window had a brace across its panes. Stratford) */ : 9, glazed = half * 2 < bw - 0.1, leaf = f[19] > 0.5 ? f[20] * 0.5 : 0, posts = [end, L - end];
  if (sketch) for (let i = 1, k = n ? m : Math.max(1, Math.round(L / 2)); i < k; i++) posts.push((L * i) / k);
  else if (glazed) {
    for (let i = 0; i < m; i++) posts.push((i + 0.5) * bw - half, (i + 0.5) * bw + half);
    // (and between two windows as many more as it takes)
    for (let i = 0; i <= m; i++) { const a = i ? (i - 0.5) * bw + half : end, b = i < m ? (i + 0.5) * bw - half : L - end, k = Math.ceil((b - a) / apart); for (let j = 1; j < k; j++) posts.push(a + ((b - a) * j) / k); }
  } else for (let i = 1, k = Math.round(L / (tight ? apart : 1.2)); i < k; i++) posts.push((L * i) / k);
  posts.sort((a, b) => a - b);
  // (nobody steps over a beam to his own door)
  const gate = !shops && door >= 0 && levels[0] === foot ? [(door + 0.5) * bw - 0.6, (door + 0.5) * bw + 0.6] : null;
  for (const y of levels) if (gate && y === foot) { if (gate[0] > 0.1) bar(0, y, gate[0], y, 0.23); if (gate[1] < L - 0.1) bar(gate[1], y, L, y, 0.23); } else bar(0, y, L, y, 0.23);
  if (sketch) for (const u of posts) bar(u, levels[0], u, levels[levels.length - 1], 0.18);
  for (let k = 0; k + 1 < levels.length && !sketch; k++) {
    const y0 = levels[k], y1 = levels[k + 1], own = roll(seed, 80 + k);
    if (y1 - y0 < 0.8) continue;
    posts.forEach((u, i) => bar(u, y0, u, y1, i && i < posts.length - 1 ? (tight ? 0.13 : 0.18) : 2 * end));
    // (one long brace leans to either corner, over the posts)
    if (tight && own < 0.6 && (n ? bw / 2 - half - leaf : L / 2) > 0.75 && L > 3) for (const s of [0, 1]) { const o = Math.min(1.3, n ? bw / 2 - half - leaf : 1.3), at = (v: number): number => (s ? L - v : v); if (!gate || k) bar(at(o), y0 + 0.08, at(end), Math.min(y1 - 0.2, y0 + o * 1.7), 0.14, OFF + 0.005); }
    const sill = (y0 === foot ? g.ground : y0) + f[22] - 0.08, head = sill + 0.16 + f[21], panes = (a: number, b: number): boolean => glazed && Math.abs((((a + b) / 2 / bw) % 1) - 0.5) < 0.03 && Math.abs(b - a - 2 * half) < 0.02;
    for (let i = 0; i + 1 < posts.length; i++) {
      const a = posts[i], b = posts[i + 1], W = b - a;
      if (W < 0.34 || (gate && k === 0 && b > gate[0] + 0.12 && a < gate[1] - 0.12)) continue;
      if (panes(a, b)) {
        if (sill - y0 > 0.35) bar(a, sill, b, sill, 0.15);
        if (y1 - head > 0.2) bar(a, head, b, head, 0.15);
        // (what fills the field under a window: a cross, or two short feet that lean on the posts)
        if (sill - y0 > 0.5 && own < 0.34) { bar(a + 0.05, y0 + 0.1, b - 0.05, sill - 0.06, 0.11); bar(a + 0.05, sill - 0.06, b - 0.05, y0 + 0.1, 0.11, OFF + 0.004); }
        else if (tight) { for (let j = 1, q = Math.ceil(W / apart); j < q && sill - y0 > 0.35; j++) bar(a + (W * j) / q, y0, a + (W * j) / q, sill, 0.12); }
        else if (sill - y0 > 0.5 && own < 0.62) { bar((a + b) / 2 - 0.05, y0 + 0.1, a + 0.07, sill - 0.12, 0.12); bar((a + b) / 2 + 0.05, y0 + 0.1, b - 0.07, sill - 0.12, 0.12); }
        continue;
      }
      if (tight) continue;
      // what an open shutter leaves bare of the field
      const hidL = i && panes(posts[i - 1], a) ? leaf - 0.06 : 0, hidR = i + 2 < posts.length && panes(b, posts[i + 2]) ? leaf - 0.06 : 0, bare = W - Math.max(0, hidL) - Math.max(0, hidR), outer = !i || i + 2 === posts.length;
      if (bare < 0.5) { if (sill - y0 > 0.35) bar(a, sill, b, sill, 0.14); continue; }
      const mid = y0 + (y1 - y0) * 0.5;
      if (outer || roll(seed, 200 + k * 31 + i) < 0.4) { // from the foot of the inner post up to the outer one, and the rail that holds them there
        const left = a + b < L, high = y0 + Math.min((y1 - y0) * 0.78, Math.max(0.9, W * 1.9)), from = left ? b : a, to = left ? a : b;
        bar(from, y0 + 0.1, to, high, 0.17);
        if (y1 - high > 0.5) bar(a, high + 0.1, b, high + 0.1, 0.13);
      } else bar(a, sill - y0 > 0.35 ? sill : mid, b, sill - y0 > 0.35 ? sill : mid, 0.14);
    }
  }
  if (peak - eave < 1.5) return;
  // the gable: a rafter under either edge of the roof, collar beams from one to the other, and posts between them that keep clear of a window in the middle
  const y = levels[levels.length - 1];
  let ridge = L / 2;
  for (let i = 0; i <= 200; i++) if (top((L * i) / 200) > top(ridge) + 1e-3) ridge = (L * i) / 200;
  const run = Math.max(peak - top(0), peak - top(L)) / Math.max(1, L / 2), down = 0.1 * Math.hypot(1, run) + 0.03;
  if (peak - top(0) > 1) bar(0.02, top(0) - down, ridge, peak - down, 0.18, OFF + 0.006);
  if (peak - top(L) > 1) bar(ridge, peak - down, L - 0.02, top(L) - down, 0.18, OFF + 0.006);
  if (sketch) return;
  for (const s of [-1, 1]) for (let u = ridge + s * 0.62; u > 0.3 && u < L - 0.3; u += s * (tight ? apart * 1.1 : 1.13)) if (top(u) - y > 0.7) bar(u, y, u, top(u) - down, tight ? 0.13 : 0.16);
  for (let q = y + 1.75; q < peak - 0.9; q += 1.6) { // (as long as the roof lets it be, and no longer)
    const span = (from: number, to: number): number => { let a = from, b = to; for (let i = 0; i < 18; i++) { const c = (a + b) / 2; if (top(c) > q + down) b = c; else a = c; } return b; };
    if (top(ridge) > q + down) bar(span(0, ridge), q, span(L, ridge), q, 0.16);
  }
}

/** The floors over the street stand out over the one at the street: its wall lies back by `deep` under the ends of the beams, between two piers of stone that carry the
 *  corners. `prev`, `next`: how far the walls round the corners lie back, 0 where they do not. Gives where along the front the wall between begins and ends. */
export function jetty(M: Mesh, e: Edge, g: Grid, deep: number, foot: number, prev: number, next: number, beams: boolean): [number, number] {
  const pier = Math.min(0.32, e.L * 0.06), u0 = prev || pier, u1 = e.L - (next || pier), y = g.first - 0.02, at = (u: number, o: number): Pt => [e.x + e.dx * u + e.dz * o, e.z + e.dz * u - e.dx * o], wall = (a: Pt, b: Pt): void => M.upright(a[0], a[1], b[0], b[1], foot, y, y, BLANK);
  if (!prev) { wall(at(0, 0), at(pier, 0)); wall(at(pier, 0), at(pier, deep)); } else { const c = at(0.17, 0.17); M.box(c[0], c[1], e.dx, e.dz, 0.13, 0.13, foot, y, TRIM); }
  if (!next) { wall(at(e.L - pier, 0), at(e.L, 0)); wall(at(e.L - pier, deep), at(e.L - pier, 0)); }
  const [a, b, c, d] = [at(0, deep), at(e.L, deep), at(e.L, 0), at(0, 0)];
  M.flat4([[a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [d[0], y, d[1]]], 0, -1, 0, TRIM, 730);
  M.ledge([e.x, e.z], [e.x + e.dx * e.L, e.z + e.dz * e.L], y - 0.02, y + 0.23, 0.045, 0, TRIM);
  if (beams) for (let i = 0, n = Math.max(2, Math.round((u1 - u0) / 0.72)); i <= n; i++) { const [x, z] = at(u0 + 0.12 + ((u1 - u0 - 0.24) * i) / n, deep / 2 - 0.03); M.box(x, z, e.dx, e.dz, 0.085, deep / 2 + 0.03, y - 0.19, y, TRIM, TRIM, true); }
  return [u0, u1];
}

// ------------------------------------------------------------------------------------------------------------ porches

/** How many houses of these kinds have a porch, and how many of those have it all along the front. */
export const PORCH: Record<string, readonly [number, number]> = {
  'nordland house': [0.25, 0.1], 'falu cottage': [0.4, 0.15], 'forest cottage': [0.45, 0.05], 'village villa': [0.4, 0.05], 'coral house': [0.35, 0.6], 'stilt house': [0.7, 0.6], 'javanese house': [0.5, 0.6], 'new england house': [0.3, 0.4], 'shingle cottage': [0.25, 0.6],
  'fort house': [0.35, 0.8], 'craftsman bungalow': [0.95, 0.85], 'southern porch house': [0.95, 0.95], adobe: [0.35, 0.7], 'florida block': [0.25, 0.4], 'prairie brick': [0.5, 0.6], 'suburb house': [0.5, 0.22], 'suburb brick': [0.4, 0.12], 'caribbean cottage': [0.8, 0.9], queenslander: [1, 1], 'federation brick': [0.8, 0.55],
};

/** A roof on posts along a stretch of the front, u0 to u1, or over the door only, which is in the middle of the stretch's bay `door` of `n`. */
export function porch(M: Mesh, e: Edge, g: Grid, u0: number, u1: number, door: number, n: number, foot: number, top: number, whole: boolean, seed: number, rail: boolean): void {
  const L = u1 - u0;
  if (L < 2.6 || e.room < 1.3) return;
  const nx = -e.dz, nz = e.dx, deep = Math.min(e.room - 0.3, whole ? 2.1 : 1.4), way = u0 + ((Math.max(door, 0) + 0.5) * L) / Math.max(n, 1), a = whole ? u0 + 0.05 : Math.max(u0 + 0.05, way - 1.1), b = whole ? u1 - 0.05 : Math.min(u1 - 0.05, way + 1.1);
  const at = (u: number, o: number): Pt => [e.x + e.dx * u + nx * o, e.z + e.dz * u + nz * o], y = g.ground;
  const high = Math.min(g.floors ? g.first + (g.first - g.ground > 1.9 ? 0.1 : g.storey - 0.1) : top - 0.05, y + 3.6);
  let fall = whole ? 0.3 : 0.55, low = high - deep * fall;
  if (low - y < 1.95) { low = y + 1.95; fall = (high - low) / deep; }
  if (fall < 0.06) return;
  // the floor of boards
  const q = [at(a, 0), at(b, 0), at(b, deep), at(a, deep)];
  for (const [s, t] of [[3, 2], [0, 3], [2, 1]]) M.upright(q[s][0], q[s][1], q[t][0], q[t][1], foot, y + 0.1, y + 0.1, TIMBER);
  M.level([q.flat() as number[]], y + 0.1, TIMBER);
  const k = Math.max(1, Math.round((b - a) / 2.5)), [mx, mz] = at((a + b) / 2, deep - 0.12);
  for (let i = 0; i <= k; i++) { const [x, z] = at(a + 0.1 + ((b - a - 0.2) * i) / k, deep - 0.12); M.box(x, z, e.dx, e.dz, 0.065, 0.065, y + 0.1, low - 0.05, TRIM); }
  M.box(mx, mz, e.dx, e.dz, (b - a) / 2, 0.06, low - 0.22, low - 0.02, TRIM, TRIM, true);
  // a rail, open where the steps come up
  if (whole && (y - foot > 0.9 || roll(seed, 64) < 0.5)) for (const [s, t] of [[a + 0.1, way - 0.7], [way + 0.7, b - 0.1]]) {
    if (t - s < 0.5) continue;
    const [cx, cz] = at((s + t) / 2, deep - 0.12);
    for (const h of [0.3, 0.95]) M.box(cx, cz, e.dx, e.dz, (t - s) / 2, 0.035, y + h, y + h + 0.07, TRIM, TRIM, true);
    if (rail) for (let u = s + 0.15; u < t; u += 0.16) { const l = at(u - 0.018, deep - 0.12), r = at(u + 0.018, deep - 0.12); M.upright(l[0], l[1], r[0], r[1], y + 0.35, y + 0.97, y + 0.97, TRIM); }
  }
  eave(M, e, a - 0.22, b + 0.22, deep + 0.22, high, fall, 0.1);
}

/** A small roof that leans on the wall: its tiles, what is seen of it from under, and the boards round it. */
function eave(M: Mesh, e: Edge, a: number, b: number, deep: number, high: number, fall: number, thick: number): void {
  const nx = -e.dz, nz = e.dx, at = (u: number, o: number): Pt => [e.x + e.dx * u + nx * o, e.z + e.dz * u + nz * o], r = [at(a, 0), at(b, 0), at(b, deep), at(a, deep)], A = -fall * nx, B = -fall * nz, C = high - A * e.x - B * e.z, h = (p: Pt): number => A * p[0] + B * p[1] + C;
  M.slope(r.flat() as number[], A, B, C);
  face(M, r.map((p) => [p[0], h(p) - thick, p[1]]), [0, -1, 0], TRIM);
  for (const [s, t] of [[3, 2], [0, 3], [2, 1]]) { const p = r[s], q = r[t]; M.upright(p[0], p[1], q[0], q[1], h(p) - thick, h(p) + 0.01, h(q) + 0.01, TRIM, 0, 0, h(q) - thick); }
}

/** How far the small roof over the ground floor comes out, on houses that have one all along the front. */
export const SKIRT: Record<string, number> = { machiya: 0.95, 'machiya plaster': 0.95 };
export function skirt(M: Mesh, e: Edge, g: Grid): void {
  const deep = Math.min(SKIRT.machiya, e.room - 0.3);
  if (e.L > 2 && deep > 0.4) eave(M, e, 0, e.L, deep, g.first + 0.42, 0.38, 0.08);
}

// ------------------------------------------------------------------------------------------------------------ gables

type Ends = 'step' | 'neck' | 'bell' | 'spout' | 'tier';
/** How many of a family's street gables are built up past the roof, and what they end in. */
const HABITS: Record<string, [number, [Ends, number][]]> = {
  'canal house': [0.95, [['neck', 4], ['bell', 3.5], ['spout', 2], ['step', 1.5]]],
  'dutch town house': [0.92, [['step', 3], ['neck', 2.5], ['spout', 2.5], ['bell', 2]]],
  'flemish house': [0.98, [['step', 6.5], ['spout', 2], ['bell', 0.8], ['tier', 0.7]]],
  'guild house': [1, []],
  'guild house of antwerp': [1, []],
  'guild house in brick': [1, []],
  'hanse brick house': [0.8, [['step', 7], ['spout', 1.5], ['bell', 1]]],
  'town of the middle': [0.3, [['bell', 3], ['spout', 2], ['step', 2]]],
};
/** The orders on a guild's front: a pilaster between every two windows, floor by floor, each floor with its own beam and cornice, capitals gilded on some, and a gilded
 *  vase on the gable's tip. `top`: where the wall ends under the gable; `tip`: the middle and the height of the gable, where it has one. */
export function orders(M: Mesh, e: Edge, /** the part of it no neighbor hides, where its windows are */ from: number, wideAll: number, g: Grid, n: number, wide: number, top: number, tip: readonly [number, number] | null, seed: number, /** a window's foot over its floor, and its height */ [sill, tall]: readonly [number, number] = [0, 0]): void {
  const nx = -e.dz, nz = e.dx, m = Math.max(n, 1), bw = wideAll / m, half = Math.min(0.19, (bw - wide) / 2 - 0.06), rich = roll(seed, 151) < 0.55, cross = tall > 1.6 && roll(seed, 173) < 0.6, a: Pt = [e.x, e.z], b: Pt = [e.x + e.dx * e.L, e.z + e.dz * e.L];
  if (half < 0.07) return;
  const block = (u: number, w: number, out: number, y0: number, y1: number, kind = TRIM): void => { const c = Math.min(e.L - w, Math.max(w, u)); M.box(e.x + e.dx * c + (nx * out) / 2, e.z + e.dz * c + (nz * out) / 2, e.dx, e.dz, w, out / 2, y0, y1, kind); };
  for (let k = 0; k < g.floors; k++) {
    const y0 = g.first + k * g.storey, y1 = Math.min(y0 + g.storey, top);
    if (y1 - y0 < 2) break;
    M.ledge(a, b, y0 - 0.34, y0 - 0.1, 0.1); M.ledge(a, b, y0 - 0.1, y0 + 0.03, 0.24);
    // (the cross of stone in every window, two low lights over two tall ones)
    if (cross) for (let i = 0; i < m; i++) { const u = from + (i + 0.5) * bw, y = y0 + sill; block(u, 0.055, 0.03, y, y + tall); block(u, wide / 2, 0.028, y + tall * 0.6, y + tall * 0.6 + 0.11); }
    for (let i = 0; i <= m; i++) {
      const u = from + i * bw;
      block(u, half + 0.05, 0.17, y0 + 0.03, y0 + 0.34);
      block(u, half, 0.12, y0 + 0.34, y1 - 0.62);
      block(u, half + 0.03, 0.15, y1 - 0.62, y1 - 0.5, rich ? GILT : TRIM); block(u, half + 0.07, 0.19, y1 - 0.5, y1 - 0.34, rich && k === g.floors - 1 ? GILT : TRIM);
    }
  }
  M.ledge(a, b, top - 0.34, top - 0.1, 0.1); M.ledge(a, b, top - 0.1, top + 0.06, 0.3);
  if (!tip) return;
  // (one more row of windows stands in the gable, between pilasters of its own)
  const high = tip[1] - top, H = Math.min(3.3, high * 0.62), w = Math.min(e.L * 0.44, high > 4.5 ? 3.3 : 1.7), l = Math.max(half, 0.1);
  if (H > 1.8 && w > 1.1) {
    const u0 = tip[0] - w / 2, y0 = top + 0.07, o = 0.05, [x, z] = [a[0] + e.dx * u0 + nx * o, a[1] + e.dz * u0 + nz * o];
    M.upright(x, z, x + e.dx * w, z + e.dz * w, y0, y0 + H, y0 + H, WALL, M.row(w, { ground: y0, first: y0, storey: H, floors: 1 }, w > 2.6 ? 2 : 1, FRONT, -1, 0, 0, 0, x, z, e.dx, e.dz));
    for (const u of [u0 - l * 0.4, u0 + w + l * 0.4]) { block(u, l, 0.17, y0, y0 + H - 0.24); block(u, l + 0.05, 0.22, y0 + H - 0.24, y0 + H - 0.04); }
    M.ledge([a[0] + e.dx * (u0 - 0.3), a[1] + e.dz * (u0 - 0.3)], [a[0] + e.dx * (u0 + w + 0.3), a[1] + e.dz * (u0 + w + 0.3)], y0 + H - 0.04, y0 + H + 0.14, 0.3);
  }
  const foot = tip[1], cx = e.x + e.dx * tip[0] - nx * 0.12, cz = e.z + e.dz * tip[0] - nz * 0.12, vase: Pt[] = [[0.13, 0], [0.13, 0.14], [0.05, 0.2], [0.2, 0.5], [0.22, 0.66], [0.1, 0.78], [0.13, 0.86], [0.02, 1.12]], sides = 8;
  for (let j = 0; j + 1 < vase.length; j++) for (let s = 0; s < sides; s++) {
    const [r0, h0] = vase[j], [r1, h1] = vase[j + 1], t0 = (s * 2 * Math.PI) / sides, t1 = t0 + (2 * Math.PI) / sides, t = (t0 + t1) / 2, l = Math.hypot(h1 - h0, r1 - r0) || 1, up = (r0 - r1) / l, flat_ = (h1 - h0) / l, p = (r: number, q: number, h: number): V3 => [cx + Math.cos(q) * r, foot + h, cz + Math.sin(q) * r];
    face(M, [p(r0, t0, h0), p(r0, t1, h0), p(r1, t1, h1), p(r1, t0, h1)], [Math.cos(t) * flat_, up, Math.sin(t) * flat_], rich ? GILT : TRIM);
  }
}
/** What a whole row under one roof has over its middle instead of gables: the arc of a great pediment on a low attic, and vases along the cornice (the Dukes of Brabant, Brussels). */
export function fronton(M: Mesh, e: Edge, top: number, seed: number): void {
  const nx = -e.dz, nz = e.dx, c = e.L / 2, w = Math.min(9, e.L * 0.17), foot = top + 0.06, attic = foot + 1.1, rise = w * 0.42, N = 12, OUT = 0.1, BACK_ = -1.1, dir: V3 = [e.dx, 0, e.dz];
  const at = (s: number, y: number, o: number): V3 => [e.x + e.dx * s + nx * o, y, e.z + e.dz * s + nz * o], flat = (s: number, o: number): Pt => [e.x + e.dx * s + nx * o, e.z + e.dz * s + nz * o];
  const R = (w * w + rise * rise) / (2 * rise), high = (s: number): number => attic + Math.sqrt(Math.max(0, R * R - (s - c) * (s - c))) - (R - rise);
  for (let i = 0; i < N; i++) {
    const s0 = c - w + (2 * w * i) / N, s1 = c - w + (2 * w * (i + 1)) / N, y0 = high(s0), y1 = high(s1), a = flat(s0, OUT), b = flat(s1, OUT), p = flat(s1, BACK_), q = flat(s0, BACK_), k = Math.hypot(s1 - s0, y1 - y0), up: V3 = [(e.dx * (y0 - y1)) / k, (s1 - s0) / k, (e.dz * (y0 - y1)) / k];
    M.upright(a[0], a[1], b[0], b[1], foot, y0, y1, BLANK);
    M.upright(p[0], p[1], q[0], q[1], foot, y1, y0, BLANK);
    for (const [lo, hi, o] of [[-0.02, 0.2, 0.42], [-0.3, -0.02, 0.24]]) { // (the cornice bends over it in two steps)
      face(M, [at(s0, y0 + lo, o), at(s1, y1 + lo, o), at(s1, y1 + hi, o), at(s0, y0 + hi, o)], [nx, 0, nz], TRIM);
      face(M, [at(s0, y0 + hi, o), at(s1, y1 + hi, o), at(s1, y1 + hi, BACK_ - 0.05), at(s0, y0 + hi, BACK_ - 0.05)], up, TRIM);
      face(M, [at(s0, y0 + lo, OUT), at(s1, y1 + lo, OUT), at(s1, y1 + lo, o), at(s0, y0 + lo, o)], [-up[0], -up[1], -up[2]], TRIM);
    }
  }
  for (const s of [-1, 1]) { const a = flat(c + s * w, s > 0 ? OUT : BACK_), b = flat(c + s * w, s > 0 ? BACK_ : OUT); M.upright(a[0], a[1], b[0], b[1], foot, attic + 0.2, attic + 0.2, BLANK); }
  M.ledge(flat(c - w - 0.1, OUT), flat(c + w + 0.1, OUT), attic - 0.12, attic + 0.08, 0.2);
  // a shield in the middle of it, and the vases
  const boss = (rad: number, o: number): void => { const y = attic + rise * 0.48; face(M, Array.from({ length: 14 }, (_, k): V3 => at(c + Math.cos((k * Math.PI) / 7) * rad * 0.8, y + Math.sin((k * Math.PI) / 7) * rad, o)), [nx, 0, nz], roll(seed, 153) < 0.7 && rad < 0.8 ? GILT : TRIM); };
  boss(rise * 0.34, OUT + 0.04); boss(rise * 0.24, OUT + 0.09);
  for (let s = 1.2; s < e.L - 0.8; s += 4.4) if (Math.abs(s - c) > w + 0.8) { const [x, z] = flat(s, 0); M.box(x, z, dir[0], dir[2], 0.24, 0.24, foot - 0.02, foot + 0.55, TRIM); M.box(x, z, dir[0], dir[2], 0.17, 0.17, foot + 0.55, foot + 1.0, TRIM); M.box(x, z, dir[0], dir[2], 0.08, 0.08, foot + 1.0, foot + 1.3, TRIM); }
}
/** Along a square no guild built what its neighbor had: they take turns. */
const TURNS: Ends[] = ['tier', 'step', 'neck', 'tier', 'bell', 'step'];
/** What the gable of this front ends in, or nothing. `nth`: which house of its row it is. `peak`: where its tip is along it, and how high; `eave`: where its roof begins. */
export function gable(family: string, L: number, peak: readonly [number, number], eave: number, ground: number, seed: number, nth = 0): Ends | null {
  const habit = HABITS[family];
  // (a guild's front ends in its gable however broad it is: two of six windows in Antwerp stood under bare triangles of brick)
  const guild = /^guild house/.test(family), broad = guild || family === 'flemish house';
  if (!habit || L < 3.2 || L > (guild ? 22 : broad ? 17 : 12) || peak[1] - ground > (guild ? 34 : 27) || Math.abs(peak[0] / L - 0.5) > (broad ? 0.36 : 0.2) || peak[1] - eave < 1.3 || roll(seed, 66) > habit[0]) return null;
  if (broad && (L > 12 || Math.abs(peak[0] / L - 0.5) > 0.2)) return 'step';
  if (guild) { const t = TURNS[((nth % 6) + 6) % 6]; return (t === 'neck' && L > 8) || (t === 'bell' && L > 7.5) ? 'tier' : t; }
  let u = roll(seed, 67) * habit[1].reduce((s, q) => s + q[1], 0);
  const kind = habit[1].find((q) => (u -= q[1]) < 0)?.[0] ?? 'step';
  // (a bell is three windows wide. Over five of them, in Delft, it was a barn's; and where the ridge stands off the middle its two halves did not meet)
  return (kind === 'neck' && L > 8.5) || (kind === 'bell' && L > 7.5) ? 'step' : (kind === 'neck' || kind === 'bell') && Math.abs(peak[0] / L - 0.5) > 0.08 ? 'spout' : kind;
}
/** One half of its outline, metres from the house's edge and height, from the edge to the middle. H: half its width; e, r: eave and ridge. */
function side(kind: Ends, H: number, e: number, r: number): Pt[] {
  const h = r - e;
  if (kind === 'step') {
    const n = Math.min(9, Math.max(3, Math.round(h / 0.75))), w = Math.min(0.55, 0.3 * H), out: Pt[] = [[0, e]];
    for (let k = 0; k < n; k++) { const y = e + ((h + 0.25) * (k + 1)) / n; out.push([((H - w) * k) / n, y], [((H - w) * (k + 1)) / n, y]); }
    return [...out, [H - w, r + 0.85], [H, r + 0.85]];
  }
  if (kind === 'neck') { const s = H - Math.min(1.7, Math.max(0.95, 0.44 * H)); return [[0, e], [0, e + 0.12], [s, e + (h * s) / H + 0.12], [s, r + 0.3], [H, r + 0.3]]; }
  if (kind === 'bell') return [[0, e], [0, e + 0.22], ...([[0.08, 0.1], [0.16, 0.27], [0.23, 0.46], [0.31, 0.66], [0.4, 0.83], [0.5, 0.945], [0.62, 1.005], [0.7, 1.02]] as Pt[]).map(([x, y]): Pt => [x * H, Math.max(e + 0.22, e + h * y + 0.12)]), [0.7 * H, r + 0.32], [H, r + 0.32]];
  if (kind === 'tier') { const s1 = 0.34 * H, s2 = H - Math.max(0.8, 0.34 * H), y = e + Math.max(0.72 * h, ((s2 + 0.1) / H) * h); return [[0, e], [0, e + 0.15], [s1, e + (h * s1) / H + 0.12], [s1, y], [s2, y], [s2, r + 0.35], [H, r + 0.35]]; }
  const s = H - 0.42;
  return [[0, e], [0, e + 0.5], [0.5, e + 0.5], [s, e + (h * s) / H + 0.38], [s, r + 0.78], [H, r + 0.78]];
}
/** The whole edge of the wall, left to right, never under the roof behind it. */
export function outline(kind: Ends, L: number, [m, r]: readonly [number, number], e: number): Pt[] {
  const roof = (s: number): number => (s < m ? e + ((r - e) * s) / m : r - ((r - e) * (s - m)) / (L - m)), all = [...side(kind, m, e, r), ...side(kind, L - m, e, r).reverse().map(([s, y]): Pt => [L - s, y])];
  return all.map(([s, y]) => [s, Math.max(y, roof(s) + (y > e ? 0.05 : 0))]);
}
/** What makes a gable of the wall that goes up to that outline: its back, its coping, scrolls and crest, and the beam things are hoisted by. The wall itself is the house's. */
export function crowned(M: Mesh, e_: Edge, kind: Ends, line: readonly Pt[], [m, r]: readonly [number, number], e: number, hoist: boolean, /** a guild's, with obelisks on its steps */ grand = false): void {
  const THICK = 0.32, STONE = 0.11, L = e_.L, nx = -e_.dz, nz = e_.dx, N: V3 = [nx, 0, nz], K: V3 = [-nx, 0, -nz], at = (s: number, y: number, o = 0): V3 => [e_.x + e_.dx * s + nx * o, y, e_.z + e_.dz * s + nz * o], flat = (s: number, o = 0): Pt => [e_.x + e_.dx * s + nx * o, e_.z + e_.dz * s + nz * o];
  const roof = (s: number): number => (s < m ? e + ((r - e) * s) / m : r - ((r - e) * (s - m)) / (L - m)), slant = (s0: number, y0: number, s1: number, y1: number, way = 1): V3 => { const k = Math.hypot(s1 - s0, y1 - y0) || 1, a = ((y0 - y1) / k) * way, b = ((s1 - s0) / k) * way; return [e_.dx * a, b, e_.dz * a]; };
  const less = (v: V3): V3 => [-v[0], -v[1], -v[2]];
  for (let i = 0; i + 1 < line.length; i++) {
    let [s0, y0] = line[i], [s1, y1] = line[i + 1];
    if (s1 - s0 > 0.01) {
      const p = flat(s1, -THICK), q = flat(s0, -THICK), low = Math.min(roof(s0), roof(s1)) - 0.3, level = Math.abs(y1 - y0) < 0.02, out = 0.07, back = -THICK - 0.05;
      M.upright(p[0], p[1], q[0], q[1], low, y1, y0, BLANK);
      const up = slant(s0, y0, s1, y1);
      if (level) { s0 -= 0.05; s1 += 0.05; } // (a level one laps over the ends of its step)
      const a = y0 + STONE, b = y1 + STONE;
      y0 -= 0.02; y1 -= 0.02;
      face(M, [at(s0, y0, out), at(s1, y1, out), at(s1, b, out), at(s0, a, out)], N, TRIM);
      face(M, [at(s0, a, out), at(s1, b, out), at(s1, b, back), at(s0, a, back)], up, TRIM);
      face(M, [at(s1, y1, back), at(s0, y0, back), at(s0, a, back), at(s1, b, back)], K, TRIM);
      face(M, [at(s0, y0), at(s1, y1), at(s1, y1, out), at(s0, y0, out)], less(up), TRIM);
      if (level) { face(M, [at(s0, y0, back), at(s0, y0, out), at(s0, a, out), at(s0, a, back)], [-e_.dx, 0, -e_.dz], TRIM); face(M, [at(s1, y1, out), at(s1, y1, back), at(s1, b, back), at(s1, b, out)], [e_.dx, 0, e_.dz], TRIM); }
    } else if (Math.abs(y1 - y0) > 0.02) { const up = y1 > y0, p = flat(s0, up ? -THICK : 0), q = flat(s0, up ? 0 : -THICK), hi = Math.max(y0, y1); M.upright(p[0], p[1], q[0], q[1], Math.min(y0, y1), hi, hi, BLANK); }
  }
  const boss = (s: number, y: number, R: number, o: number): void => {
    for (const [q, out, was] of [[R, o, 0], [R * 0.45, o + 0.05, o]]) {
      const ring = Array.from({ length: 12 }, (_, k): V3 => at(s + Math.cos((k * Math.PI) / 6) * q, y + Math.sin((k * Math.PI) / 6) * q, out));
      face(M, ring, N, TRIM);
      for (let k = 0; k < 12; k++) { const a = (k * Math.PI) / 6, b = a + Math.PI / 6, c = Math.cos(a + 0.26), v = Math.sin(a + 0.26); face(M, [ring[(k + 1) % 12], ring[k], at(s + Math.cos(a) * q, y + Math.sin(a) * q, was), at(s + Math.cos(b) * q, y + Math.sin(b) * q, was)], [e_.dx * c, v, e_.dz * c], TRIM); }
    }
  };
  /** The small pediment on top, a triangle or the segment of a circle. */
  const crest = (w: number, y: number, h: number, peaked: boolean): void => {
    const f = (a: number): Pt => [Math.sin(a) / Math.sin(1.25), (Math.cos(a) - Math.cos(1.25)) / (1 - Math.cos(1.25))], rim = (peaked ? [[-1, 0], [0, 1], [1, 0]] as Pt[] : Array.from({ length: 11 }, (_, i) => f(-1.25 + i * 0.25))).map(([x, v]): Pt => [m + x * w, y + v * h]), in_ = rim.map(([s, v]): Pt => [m + (s - m) * 0.76, y + (v - y) * 0.7 + 0.02]);
    face(M, in_.map(([s, v]) => at(s, v, 0.02)).reverse(), N, TRIM);
    face(M, rim.map(([s, v]) => at(s, v, -THICK)), K, TRIM);
    for (let i = 0; i + 1 < rim.length; i++) {
      const [s0, y0] = rim[i], [s1, y1] = rim[i + 1], [a0, b0] = in_[i], [a1, b1] = in_[i + 1], up = slant(s0, y0, s1, y1);
      face(M, [at(a0, b0, 0.13), at(a1, b1, 0.13), at(s1, y1, 0.13), at(s0, y0, 0.13)], N, TRIM);
      face(M, [at(s0, y0, 0.13), at(s1, y1, 0.13), at(s1, y1, -THICK), at(s0, y0, -THICK)], up, TRIM);
      face(M, [at(a1, b1, 0.13), at(a0, b0, 0.13), at(a0, b0, 0.02), at(a1, b1, 0.02)], less(up), TRIM);
    }
  };
  /** A slab of carved stone that fills the corner between the slope and the neck: a hollow curve that rolls up at its foot. */
  const wing = (edge: number, neck: number, way: number, lo = e + 0.28, hi = r - 0.12): void => {
    const a = edge + way * 0.1, p = Array.from({ length: 11 }, (_, i): Pt => { const t = i / 10, s = a + (neck - a) * t; return [s, Math.max(lo + (hi - lo) * (t < 1 ? 1 - Math.sqrt(Math.max(1 - t ** 2.2, 0)) * 0.92 : 1), roof(s) + 0.2 + 0.42 * Math.max(0, Math.sin(Math.PI * t)) ** 0.8)]; });
    for (let i = 0; i < 10; i++) {
      const [s0, y0] = p[i], [s1, y1] = p[i + 1], up = slant(s0, y0, s1, y1, way);
      for (const [o, thick, n] of [[0.05, 0, N], [0.12, 0.13, N], [-0.16, 0, K]] as [number, number, V3][]) face(M, [at(s0, thick ? y0 - thick : roof(s0) - 0.15, o), at(s1, thick ? y1 - thick : roof(s1) - 0.15, o), at(s1, y1, o), at(s0, y0, o)], n, TRIM);
      face(M, [at(s0, y0, 0.12), at(s1, y1, 0.12), at(s1, y1, -0.16), at(s0, y0, -0.16)], up, TRIM);
      face(M, [at(s0, y0 - 0.13, 0.05), at(s1, y1 - 0.13, 0.05), at(s1, y1 - 0.13, 0.12), at(s0, y0 - 0.13, 0.12)], less(up), TRIM);
    }
    boss(edge + way * 0.34, lo + 0.12, 0.24, 0.15); boss(neck - way * 0.2, hi - 0.16, 0.17, 0.15);
  };
  const obelisk = (s: number, y: number): void => { const [x, z] = flat(s, -0.12); M.turned(x, z, [[0.2, y - 0.03], [0.2, y + 0.16], [0.13, y + 0.2], [0.045, y + 1.05], [0, y + 1.16]], 4); };
  const peak = Math.max(...line.map((q) => q[1])) + STONE;
  if (grand && kind === 'step') for (let j = 1; j + 1 < line.length; j++) if (line[j + 1][0] - line[j][0] > 0.01 && Math.abs(line[j + 1][1] - line[j][1]) < 0.01 && line[j][1] < r + 0.5) obelisk((line[j][0] + line[j + 1][0]) / 2, line[j][1] + STONE);
  if (kind === 'neck') {
    const w = m - line.find((q) => q[1] > r + 0.2)![0];
    wing(0, m - w, 1); wing(L, m + w, -1);
    crest(w + 0.1, peak, L < 6 ? 0.42 : 0.55, L % 1 < 0.5);
    M.ledge(flat(m - w), flat(m + w), r + 0.02, r + 0.16, 0.1);
  } else if (kind === 'tier') {
    // (two storeys of scrolls, an obelisk on every shoulder, and a pediment over the upper one)
    const at1 = line.findIndex((q, j) => j > 1 && q[1] > line[j - 1][1] + 0.4 && Math.abs(q[0] - line[j - 1][0]) < 0.01), s1 = line[at1][0], y = line[at1][1], s2 = line[at1 + 1][0], w = m - s2;
    for (const [edge, way, half] of [[0, 1, m], [L, -1, L - m]] as const) {
      const a = edge + way * (s1 / m) * half, b = m - way * w * (half / m);
      wing(edge, a, way, e + 0.28, y - 0.2); wing(a + way * 0.5, b, way, y + 0.2, r - 0.05);
      obelisk(a + way * 0.24, y + STONE); if (half > 2) obelisk(edge + way * 0.24, e + 0.62);
    }
    M.ledge(flat(m - (m - s1)), flat(m + (L - m) * (1 - s1 / m)), y - 0.16, y, 0.14);
    crest(w + 0.1, peak, 0.55, L % 1 < 0.6); M.ledge(flat(m - w), flat(m + w), r + 0.05, r + 0.2, 0.12);
  } else if (kind === 'bell') { crest(0.3 * m + 0.08, peak, 0.34, false); boss(0.24, e + 0.3, 0.25, 0.1); boss(L - 0.24, e + 0.3, 0.25, 0.1); }
  else if (kind === 'spout') M.ledge(flat(m - 0.42), flat(m + 0.42), r + 0.3, r + 0.4, 0.06);
  if (hoist) { // the beam and its hook
    const y = Math.min(Math.max(e + 2.05, r - 0.95), r - 0.25), [x, z] = flat(m, 0.42), [hx, hz] = flat(m, 0.8);
    M.box(x, z, e_.dx, e_.dz, 0.085, 0.5, y, y + 0.2, TIMBER, TIMBER, true);
    M.box(hx, hz, e_.dx, e_.dz, 0.018, 0.018, y - 0.22, y, IRON); M.box(hx, hz, e_.dx, e_.dz, 0.07, 0.018, y - 0.25, y - 0.21, IRON);
  }
}
/** The wall up to that outline, between two spots of it. */
export function walled(M: Mesh, e: Edge, line: readonly Pt[], from: number, u0: number, u1: number, kind: number, row: number): void {
  for (let i = 0; i + 1 < line.length; i++) {
    const [s0, y0] = line[i], [s1, y1] = line[i + 1], a = Math.max(s0, u0), b = Math.min(s1, u1);
    if (s1 - s0 < 0.01 || b - a < 0.005) continue;
    const y = (s: number): number => y0 + ((y1 - y0) * (s - s0)) / (s1 - s0);
    M.upright(e.x + e.dx * a, e.z + e.dz * a, e.x + e.dx * b, e.z + e.dz * b, from, y(a), y(b), kind ?? WALL, row, a - u0);
  }
}

// ------------------------------------------------------------------------------------------------------------ covered walks

/** Towns whose houses stand over their pavements: a box of the world, how many of the houses with shops do, how deep the walk is and whether it has arches. The
 *  five-foot ways of the Straits, the qilou of Taiwan and the south of China, the porticoes of Bologna, the Lauben of Bern, the portales round the squares of
 *  Mexico and Peru, and the shaded sidewalks of Arizona. */
const WALKS: [cc: string, south: number, north: number, west: number, east: number, share: number, deep: number, arched: boolean][] = [
  ['TW', 21, 26, 119, 123, 0.9, 2.9, false], ['MY', 0, 8, 99, 120, 0.88, 1.9, false], ['SG', 1, 2, 103, 105, 0.8, 1.9, false], ['ID', 3.5, 3.7, 98.6, 98.75, 0.6, 1.9, false], ['TH', 7.6, 8.2, 98.2, 98.6, 0.6, 1.9, true],
  ['CN', 18, 25.2, 106, 119, 0.6, 2.7, false], ['MO', 22, 23, 113, 114, 0.6, 2.2, false], ['HK', 22, 23, 113, 115, 0.3, 2.4, false],
  ['IT', 44.485, 44.505, 11.325, 11.36, 0.92, 3, true], ['IT', 45.4, 45.415, 11.87, 11.885, 0.7, 2.8, true], ['IT', 45.06, 45.076, 7.675, 7.695, 0.45, 3.2, true], ['CH', 46.946, 46.95, 7.438, 7.462, 0.95, 2.8, true], ['CH', 46.9465, 46.949, 7.449, 7.46, 0.95, 2.8, true],
  ['US', 33.411, 33.419, -111.845, -111.818, 0.8, 2.7, false], ['US', 33.3, 33.307, -111.846, -111.836, 0.7, 2.7, false], ['US', 33.489, 33.497, -111.93, -111.918, 0.6, 2.4, false], ['US', 35.6845, 35.69, -105.942, -105.932, 0.55, 2.4, false],
  ['MX', 17.0595, 17.0625, -96.7265, -96.7235, 0.8, 3, true], ['MX', 19.0415, 19.045, -98.2, -98.196, 0.8, 3, true], ['MX', 19.7005, 19.704, -101.196, -101.19, 0.8, 3, true],
  ['PE', -13.518, -13.5155, -71.9808, -71.9765, 1, 3, true], ['PE', -16.4, -16.3972, -71.538, -71.5353, 0.9, 3.2, true],
];
type Walk = { share: number; deep: number; arched: boolean };
/** By where a house stands (metres east and south of the spot): some towns have them round one square only. */
export function walks(cc: string, lat: number, lon: number): (x: number, z: number) => Walk | null {
  const w = WALKS.filter((q) => q[0] === cc && lat > q[1] - 0.02 && lat < q[2] + 0.02 && lon > q[3] - 0.03 && lon < q[4] + 0.03);
  return (x, z) => {
    if (!w.length) return null;
    const a = lat - z / 111320, o = lon + x / (111320 * Math.cos((lat * Math.PI) / 180)), q = w.find((r) => a > r[1] && a < r[2] && o > r[3] && o < r[4]);
    return q ? { share: q[5], deep: q[6], arched: q[7] } : null;
  };
}
/** The walk under a house, along one front: `beam` is the underside of what carries the wall over it. The house's wall there stands `deep` metres back; its piers
 *  stand in the line of the front, one to a shop. */
export function walkway(M: Mesh, e: Edge, g: Grid, deep: number, beam: number, units: number, arched: boolean, from: number, to: number): void {
  const nx = -e.dz, nz = e.dx, L = e.L, at = (u: number, o: number): Pt => [e.x + e.dx * u - nx * o, e.z + e.dz * u - nz * o], thick = 0.36, floor = Math.max(e.ga, e.gb) + 0.03, low = Math.min(e.ga, e.gb) - 0.4;
  // the floor, a step up where the street falls, and the ceiling
  const q = [at(0, 0), at(L, 0), at(to, deep), at(from, deep)];
  M.level([q.flat() as number[]], floor, TRIM); M.upright(q[0][0], q[0][1], q[1][0], q[1][1], low, floor, floor, TRIM);
  M.level([q.flat() as number[]], g.first - 0.14, TRIM, false);
  M.upright(...at(L, thick), ...at(0, thick), beam, g.first - 0.14, g.first - 0.14, BLANK); face(M, [at(0, 0), at(L, 0), at(L, thick), at(0, thick)].map(([x, z]): V3 => [x, beam, z]), [0, -1, 0], BLANK);
  const n = Math.max(1, Math.round(L / Math.max(2.6, Math.min(5.2, L / Math.max(1, units))))), half = Math.min(0.24, L / n / 7);
  for (let i = 0; i <= n; i++) { const u = Math.min(L - half, Math.max(half, (L * i) / n)), [x, z] = at(u, thick / 2); M.box(x, z, e.dx, e.dz, half, thick / 2 - 0.002, low, beam, BLANK); M.box(x, z, e.dx, e.dz, half + 0.03, thick / 2 + 0.03, low, floor + 0.35, TRIM); if (arched) M.box(x, z, e.dx, e.dz, half + 0.05, thick / 2 + 0.05, beam - Math.min(L / n / 2 - half, 1.5) - 0.14, beam - Math.min(L / n / 2 - half, 1.5), TRIM, TRIM, true); }
  if (!arched) return;
  // arches: what fills the corners between piers and beam, its face, its back and the round underside
  for (let i = 0; i < n; i++) {
    const a = i ? (L * i) / n + half : half * 2, b = i < n - 1 ? (L * (i + 1)) / n - half : L - half * 2, r = (b - a) / 2, rise = Math.min(r, 1.5), m = 8, pt = (k: number): [number, number] => { const t = Math.PI * (1 - k / m); return [a + r + r * Math.cos(t), beam - rise + rise * Math.sin(t)]; };
    for (let k = 0; k < m; k++) {
      const [u0, y0] = pt(k), [u1, y1] = pt(k + 1), P = (u: number, o: number, y: number): V3 => { const [x, z] = at(u, o); return [x, y, z]; }, l = Math.hypot(u1 - u0, y1 - y0) || 1, s = (y1 - y0) / l, c = (u1 - u0) / l;
      if (Math.min(y0, y1) < beam - 0.004) for (const [o, w] of [[0.004, 1], [thick, -1]]) face(M, [P(u0, o, y0), P(u1, o, y1), P(u1, o, beam), P(u0, o, beam)], [nx * w, 0, nz * w], BLANK);
      face(M, [P(u0, 0, y0), P(u1, 0, y1), P(u1, thick, y1), P(u0, thick, y0)], [e.dx * s, -c, e.dz * s], BLANK);
    }
  }
}
/** The parapet of a house of the River Plate and its like: a rail on little turned posts between piers, and a ball or a vase on some. It hides a flat roof. */
export function balustrade(M: Mesh, e: Edge, from: number, span: number, n: number, top: number, seed: number, /** seen from so near that one looks between its posts */ close: boolean): void {
  const nx = -e.dz, nz = e.dx, back = 0.14, at = (s: number, o = -back): Pt => [e.x + e.dx * s + nx * o, e.z + e.dz * s + nz * o], m = Math.max(2, Math.round(n / (span / Math.max(n, 1) < 2.4 ? 2 : 1))), w = (span - 0.3) / m, foot = top - 0.02, H = 0.72, urns = roll(seed, 211) < 0.35;
  const block = (s: number, half: number, thick: number, y0: number, y1: number): void => { const [x, z] = at(s); M.box(x, z, e.dx, e.dz, half, thick, y0, y1, TRIM); };
  block(from + span / 2, span / 2, 0.12, foot, foot + 0.13); block(from + span / 2, span / 2, 0.13, foot + H - 0.1, foot + H);
  for (let i = 0; i <= m; i++) {
    const s = from + 0.15 + i * w;
    block(s, 0.15, 0.14, foot + 0.12, foot + H - 0.09); block(s, 0.18, 0.17, foot + H - 0.02, foot + H + 0.06);
    if (urns) { const [x, z] = at(s); M.turned(x, z, [[0.09, foot + H + 0.05], [0.05, foot + H + 0.14], [0.16, foot + H + 0.32], [0.17, foot + H + 0.42], [0.08, foot + H + 0.5], [0.1, foot + H + 0.56], [0, foot + H + 0.7]], close ? 8 : 5); }
    if (i === m) break;
    if (!close) { block(s + w / 2, w / 2 - 0.15, 0.03, foot + 0.12, foot + H - 0.09); continue; }
    const k = Math.max(2, Math.round((w - 0.3) / 0.2));
    for (let j = 0; j < k; j++) { const [x, z] = at(s + 0.15 + ((w - 0.3) * (j + 0.5)) / k); M.turned(x, z, [[0.045, foot + 0.12], [0.07, foot + 0.27], [0.03, foot + 0.46], [0.05, foot + H - 0.09]], 4); }
  }
}
