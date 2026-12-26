// THE FRONT OF A CHURCH: the end that looks west, or stands farthest out on the street, with its door in steps of carved stone, a rose or a
// tall window over it, piers at its corners and a moulding or two. The map gives a church as an outline and at best a height: left at that,
// the lane that ends at one in every old town ended at a blank wall.
import { IRON, TIMBER, TRIM, type Mesh } from './houses-mesh';
import { face } from './houses-fronts';
import { roll, type Edge, type House } from './houses-raise';

/** Where the old churches have pointed arches; elsewhere they are round. */
export const POINTED = /^(FR|BE|NL|LU|DE|GB|IE|DK|SE|NO|PL|CZ|AT|CH|EE|LV|LT)$/;
type P2 = readonly [number, number];

/** Which of its walls is the front, or -1. */
export function westward(h: House, peaks: { has(i: number): boolean } | null | undefined): number {
  if (h.use !== 'church' || h.hung || h.open || h.far > 1 || h.area < 45 || h.eave < 4.5) return -1;
  let far = -Infinity, near = Infinity, best = -1, most = 0;
  for (const e of h.edges) { far = Math.max(far, -e.x); near = Math.min(near, -e.x); }
  h.edges.forEach((e, i) => {
    if (e.L < 3.6 || e.wet || e.beside > h.ground || e.gap < 2.4 || Math.abs(e.ga - e.gb) > 1.6) return;
    // (its way out is -dz, dx: west is -x)
    const west = e.dz, out = (-(e.x + (e.dx * e.L) / 2) - near) / Math.max(far - near, 1), s = 1.5 * west + 1.4 * out + Math.min(e.L, 14) / 14 + (peaks?.has(i) ? 0.8 : 0) + (e.face === 3 ? 0.5 : 0);
    if (s > most) { most = s; best = i; }
  });
  return best >= 0 && (h.area > 90 || h.edges[best].dz > 0.5) && most > 1.6 ? best : -1;
}
/** How many windows the shader lays in that wall: none in a narrow one, else one to either side of the middle. */
export const beside = (e: Edge): number => (e.L > 24 ? 2 : 0);

/** An opening's outline from its left foot over its arch to its right foot, all with as many points. */
function arch(w: number, spring: number, pointed: boolean): P2[] {
  const p: P2[] = [[-w, 0], [-w, spring]], n = 7, r = pointed ? 2 * w : w, c = pointed ? w : 0, end = pointed ? Math.PI * (2 / 3) : Math.PI / 2;
  for (let i = 1; i <= n; i++) { const a = Math.PI - ((Math.PI - end) * i) / n; p.push([c + r * Math.cos(a), spring + r * Math.sin(a)]); }
  return [...p, ...p.slice(0, -1).reverse().map(([x, y]) => [-x, y] as const)];
}

/** What stone is carved with on one wall: outlines as bands with a depth, as faces, and bars from a point to another. `u` runs along the wall, `y` up from `y0`, `o` out of it. */
function carver(M: Mesh, e: Edge, y0: number) {
  const nx = -e.dz, nz = e.dx;
  const at = (u: number, y: number, o: number): [number, number, number] => [e.x + e.dx * u + nx * o, y0 + y, e.z + e.dz * u + nz * o], n3: [number, number, number] = [nx, 0, nz];
  /** a band of stone between two outlines, its face so far out, and the reveal inside it that goes back to `back` */
  const ring = (a: readonly P2[], b: readonly P2[], u: number, y: number, o: number, back: number, outer = false): void => {
    for (let k = 0; k + 1 < a.length; k++) {
      const [ax, ay] = a[k], [bx, by] = a[k + 1], [cx, cy] = b[k + 1], [dx, dy] = b[k];
      face(M, [at(u + ax, y + ay, o), at(u + bx, y + by, o), at(u + cx, y + cy, o), at(u + dx, y + dy, o)], n3, TRIM);
      for (const [[px, py], [qx, qy], s] of outer ? [[[dx, dy], [cx, cy], 1], [[ax, ay], [bx, by], -1]] as const : [[[dx, dy], [cx, cy], 1]] as const) {
        // (which way the thickness faces: into the opening, or on the outermost, away from it)
        const l = Math.hypot(qx - px, qy - py); if (l < 1e-3) continue;
        const sx = (s * (qy - py)) / l, sy = (-s * (qx - px)) / l;
        face(M, [at(u + px, y + py, o), at(u + qx, y + qy, o), at(u + qx, y + qy, s > 0 ? back : 0), at(u + px, y + py, s > 0 ? back : 0)], [e.dx * sx, sy, e.dz * sx], TRIM);
      }
    }
  };
  const fill = (a: readonly P2[], u: number, y: number, o: number, kind: number): void => face(M, a.map(([x, v]) => at(u + x, y + v, o)), n3, kind);
  const bar = (u: number, y: number, v: number, w: number, wide: number, o: number, kind = TRIM): void => {
    const l = Math.hypot(v - u, w - y) || 1, a = (-(w - y) / l) * wide * 0.5, b = ((v - u) / l) * wide * 0.5;
    face(M, [at(u + a, y + b, o), at(u - a, y - b, o), at(v - a, w - b, o), at(v + a, w + b, o)], n3, kind);
  };
  return { at, ring, fill, bar };
}

export function churchfront(M: Mesh, h: House, i: number, top: (u: number) => number, where = 0.5): void {
  const e = h.edges[i], L = e.L, mid = L * where, y0 = (e.ga + e.gb) / 2, H = Math.min(top(0.2), top(L - 0.2)) - y0, crown = top(mid) - y0;
  if (H < 4) return;
  const pointed = !!h.pointed, proud = Math.min(1, Math.max(0.35, (e.room - 0.6) / 1.2)), close = Math.hypot(h.x, h.z) < 320;
  const n3: [number, number, number] = [-e.dz, 0, e.dx];
  const { at, ring, fill, bar } = carver(M, e, y0);

  // ---- the door, in arches one within another
  const broad = h.gothic ? Math.min(4.4, Math.max(1.6, L * 0.3), H * 0.3) : Math.min(3.4, Math.max(1.25, L * 0.17)), W = Math.min(broad, L * 0.36), steps = W > 3 ? 6 : W > 1.9 ? 4 : W > 1.35 ? 3 : 2, thick = Math.min(0.34, W * 0.13), rise = pointed ? Math.sqrt(3) : 1;
  const spring = Math.max(1.5, Math.min(W * 1.5, H * 0.62 - W * rise)), foot = 0.02;
  const line = Array.from({ length: steps + 1 }, (_, k) => arch(W - k * thick, spring, pointed)), deep = 0.2 * proud, last = line[steps], half = W - steps * thick;
  for (let k = 0; k < steps; k++) ring(line[k], line[k + 1], mid, foot, 0.06 + deep * (steps - k), k + 1 < steps ? 0.06 + deep * (steps - k - 1) : 0.03, k === 0);
  fill(last, mid, foot, 0.03, TRIM);
  const lintel = Math.min(spring, 3.6), leaf = half - 0.05;
  fill([[-leaf, 0], [-leaf, lintel], [leaf, lintel], [leaf, 0]], mid, foot, 0.05, TIMBER);
  // (its two leaves, their boards and the iron they hang by)
  for (const s of [-1, 1]) {
    for (const t of [0.3, 0.72]) bar(mid + s * leaf * 0.12, foot + lintel * t, mid + s * leaf * 0.94, foot + lintel * t, 0.07, 0.066, IRON);
    if (close) for (const t of [0.33, 0.66]) bar(mid + s * leaf * t, foot + 0.05, mid + s * leaf * t, foot + lintel - 0.05, 0.018, 0.062, IRON);
  }
  if (half > 1.25) bar(mid, foot, mid, foot + lintel, 0.3, 0.09); else bar(mid, foot, mid, foot + lintel, 0.03, 0.064, IRON);
  bar(mid - half, foot + lintel + 0.12, mid + half, foot + lintel + 0.12, 0.26, 0.09);
  if (proud > 0.4) { const c = at(mid, 0, 0.55 + deep * steps * 0.5); M.box(c[0], c[2], e.dx, e.dz, W + 0.35, 0.55 + deep * steps * 0.5, Math.min(e.ga, e.gb) - 0.4, y0 + 0.15, TRIM); }

  if (h.gothic) return; // (what stands over it is cathedral.ts's)
  // ---- over it a rose where there is room for one, else a tall window
  const over = foot + spring + W * rise + 0.7, room = Math.min(crown - 0.9, L > 6 ? crown - 0.9 : H + 0.4) - over, R = Math.min(room * 0.46, L * (beside(e) ? 0.13 : L > 13 ? 0.19 : 0.24), 3.6);
  if (R > 0.85 && (L > 9 || roll(h.seed, 121) < 0.5)) {
    const round = (r: number): P2[] => Array.from({ length: 25 }, (_, k) => [-r * Math.cos((k * Math.PI) / 12), r * Math.sin((k * Math.PI) / 12)] as const), y = over + Math.min(room * 0.5, R * 1.35), outer = round(R * 1.2);
    fill(round(R).slice(0, 24), mid, y, 0.025, IRON);
    ring(outer, round(R), mid, y, 0.16, 0.03, true);
    const n = R > 1.6 ? 12 : 8;
    for (let k = 0; k < n; k++) { const a = (k * 2 * Math.PI) / n + 0.13; bar(mid + Math.cos(a) * R * 0.3, y + Math.sin(a) * R * 0.3, mid + Math.cos(a) * R, y + Math.sin(a) * R, R * 0.07, 0.07); }
    ring(round(R * 0.34), round(R * 0.24), mid, y, 0.08, 0.03);
    if (R > 1.4) ring(round(R * 0.7), round(R * 0.63), mid, y, 0.075, 0.03);
  } else if (room > 2.2) {
    const w = Math.min(1.1, L * 0.13, room * 0.2), tall = Math.min(room - w * rise, w * 5.5), y = over + Math.max(0, (room - tall - w * rise) * 0.35);
    fill(arch(w, tall, pointed), mid, y, 0.025, IRON);
    ring(arch(w + 0.2, tall, pointed), arch(w, tall, pointed), mid, y, 0.12, 0.03, true);
    bar(mid - w - 0.32, y - 0.09, mid + w + 0.32, y - 0.09, 0.18, 0.18);
    if (w > 0.45) { bar(mid, y, mid, y + tall + w * rise * 0.8, 0.1, 0.06); for (let v = 0.9; v < tall; v += 0.9) bar(mid - w, y + v, mid + w, y + v, 0.035, 0.05); }
  }

  // ---- a broad front that ends in a level line has a gable over the nave, a row of small arches under its cornice and a pinnacle on every corner (Dijon's was the end of a box)
  if (pointed && crown - H < 0.6 && L > 9 && H > 9) {
    const w = L > 13 ? L * 0.27 : L * 0.42, tip = w * 1.15, T = 0.5, a = at(mid - w, 0, 0.1), b = at(mid, 0, 0.1), c = at(mid + w, 0, 0.1), A = at(mid - w, 0, -T), B = at(mid, 0, -T), D = at(mid + w, 0, -T), y = y0 + H - 0.05;
    M.upright(a[0], a[2], b[0], b[2], y, y + 0.1, y + tip); M.upright(b[0], b[2], c[0], c[2], y, y + tip, y + 0.1); M.upright(D[0], D[2], B[0], B[2], y, y + 0.1, y + tip); M.upright(B[0], B[2], A[0], A[2], y, y + tip, y + 0.1);
    for (const s of [-1, 1]) {
      const k = Math.hypot(w, tip), up: [number, number, number] = [(s * e.dx * tip) / k, w / k, (s * e.dz * tip) / k], f = (u: number, v: number, o: number): [number, number, number] => at(mid + s * u, H + v, o);
      face(M, [f(w + 0.15, 0, 0.26), f(0, tip + 0.15, 0.26), f(0, tip + 0.42, 0.26), f(w + 0.15, 0.28, 0.26)], n3, TRIM); face(M, [f(w + 0.15, 0.28, 0.26), f(0, tip + 0.42, 0.26), f(0, tip + 0.42, -T - 0.1), f(w + 0.15, 0.28, -T - 0.1)], up, TRIM);
      face(M, [f(w + 0.15, 0, 0.1), f(0, tip + 0.15, 0.1), f(0, tip + 0.15, 0.26), f(w + 0.15, 0, 0.26)], [-up[0], -up[1], -up[2]], TRIM);
    }
    const q = Math.min(w * 0.3, 1.5), t = arch(q * 0.62, q * 0.9, true); fill(t, mid, H + tip * 0.2, 0.125, IRON); ring(arch(q * 0.62 + 0.18, q * 0.9, true), t, mid, H + tip * 0.2, 0.22, 0.13, true);
    const cross = at(mid, H + tip, -0.2); M.box(cross[0], cross[2], e.dx, e.dz, 0.09, 0.09, cross[1], cross[1] + 1.5, TRIM); M.box(cross[0], cross[2], e.dx, e.dz, 0.42, 0.09, cross[1] + 0.85, cross[1] + 1.03, TRIM);
    for (const u of L > 13 ? [0.55, L * 0.25, L * 0.75, L - 0.55] : [0.55, L - 0.55]) { const p = at(u, H, -0.25); M.box(p[0], p[2], e.dx, e.dz, 0.5, 0.5, p[1] - 0.1, p[1] + 1.7, TRIM); M.box(p[0], p[2], e.dx, e.dz, 0.6, 0.6, p[1] + 1.55, p[1] + 1.75, TRIM); M.turned(p[0], p[2], [[0.62, p[1] + 1.75], [0.1, p[1] + 4.3], [0.17, p[1] + 4.45], [0, p[1] + 4.8]], 4, TRIM, Math.atan2(e.dz, e.dx) + Math.PI / 4); }
    const n = Math.max(6, Math.round(L / 1.15)), bw = L / n, r = bw * 0.36, high = 1.5;
    M.ledge([at(0, 0, 0)[0], at(0, 0, 0)[2]], [at(L, 0, 0)[0], at(L, 0, 0)[2]], y0 + H - 0.3, y0 + H + 0.05, 0.34); M.ledge([at(0, 0, 0)[0], at(0, 0, 0)[2]], [at(L, 0, 0)[0], at(L, 0, 0)[2]], y0 + H - 3.1, y0 + H - 2.9, 0.2);
    for (let i = 0; i < n; i++) { const u = (i + 0.5) * bw, o = arch(r, high, true); fill(o, u, H - 2.85, 0.02, TRIM); ring(arch(r + 0.1, high, true), o, u, H - 2.85, 0.16, 0.02, true); }
  }

  // ---- a moulding over the door's storey, and a pier at either corner where the wall is broad enough
  const band = over - 0.35;
  // (not across the tall windows beside the door. Dijon)
  if (H > 9 && band < H - 2) for (const [u, v] of beside(e) ? [[0, L / 4 - 1.1], [L / 4 + 1.1, (3 * L) / 4 - 1.1], [(3 * L) / 4 + 1.1, L]] : [[0, L]]) if (v - u > 0.6) { const p = at(u, 0, 0), q = at(v, 0, 0); M.ledge([p[0], p[2]], [q[0], q[2]], y0 + band, y0 + band + 0.24, 0.16); }
  if (L > 7.5 && proud > 0.6 && H > 6) for (const s of L > 13 && !beside(e) ? [0, 0.25, 0.75, 1] : [0, 1]) { // (and one at either side of the nave, where the aisles begin)
    const w = Math.min(0.75, L * 0.05), u = Math.min(L - w, Math.max(w, s * L)), d = 0.3 + 0.35 * proud, y = Math.max(H * 0.55, Math.min(band, H * 0.8)), low = Math.min(e.ga, e.gb) - 0.4;
    const post = (o: number, to: number, from: number): void => { const c = at(u, 0, o / 2); M.box(c[0], c[2], e.dx, e.dz, w, o / 2, from, y0 + to, TRIM); };
    post(d, y * 0.62, low); post(d * 0.62, y + (H - y) * 0.55, low);
  }
}

/** How many bays of tall windows a church's long wall has, or none: only where churches are built with piers against their walls, and where there is something to see of it. */
export function bays(h: House, e: Edge, high: number): number {
  return h.use === 'church' && !h.hung && !h.open && h.area > 150 && high > 5 && e.L > 7 && e.beside < h.ground + high * 0.3 && e.gap > 1.4 && Math.hypot(h.x, h.z) < 420 ? Math.max(1, Math.round(e.L / Math.min(6, Math.max(4.2, high * 0.5)))) : 0;
}
/** The long wall of a nave or an aisle: a pier between every two windows that steps back as it rises, windows as tall as the wall lets them be, a foot and a cornice of
 *  stone. Without them it was twenty meters of plaster with slits (Troyes, Dijon). */
export function aisle(M: Mesh, h: House, e: Edge, n: number, high: number): void {
  const y0 = Math.max(e.ga, e.gb), low = Math.min(e.ga, e.gb) - 0.4, H = high - (y0 - h.ground), L = e.L, bw = L / n, { at, ring, fill, bar } = carver(M, e, y0), out = Math.min(0.95, Math.max(0.2, (e.room - 0.5) * 0.5));
  if (H < 4.5) return;
  // (south of the Alps and overseas the wall is the thing: one small round-headed window high up in each bay. Two rows of a house's windows made Cusco's La Merced a factory)
  const gothic = !!h.pointed, w = gothic ? Math.min(1.25, bw * 0.22, H * 0.13) : Math.min(0.7, bw * 0.13), rise = gothic ? Math.sqrt(3) : 1, y = gothic ? Math.max(1.9, H * 0.27) : H * 0.6, tall = gothic ? H * 0.87 - y - w * rise : Math.min(1.9, H * 0.16), close = Math.hypot(e.x, e.z) < 160;
  const p = at(0, 0, 0), q = at(L, 0, 0), a = [p[0], p[2]] as const, b = [q[0], q[2]] as const;
  M.ledge([...a], [...b], low, y0 + 0.7, 0.12); if (gothic) M.ledge([...a], [...b], y0 + y - 0.42, y0 + y - 0.24, 0.13); M.ledge([...a], [...b], y0 + H - 0.42, y0 + H - 0.2, 0.14); M.ledge([...a], [...b], y0 + H - 0.2, y0 + H + 0.02, 0.28);
  if (tall > (gothic ? 1.2 : 0.7)) for (let i = 0; i < n; i++) {
    const u = (i + 0.5) * bw;
    fill(arch(w, tall, gothic), u, y, 0.025, IRON);
    ring(arch(w + 0.24, tall, gothic), arch(w, tall, gothic), u, y, 0.13, 0.03, true);
    bar(u - w - 0.3, y - 0.08, u + w + 0.3, y - 0.08, 0.2, 0.2);
    if (!gothic) { bar(u, y, u, y + tall + w, 0.04, 0.05); bar(u - w, y + tall * 0.55, u + w, y + tall * 0.55, 0.04, 0.05); continue; }
    // (two or three lights, their heads, and a ring in the point)
    const m = w > 0.85 ? 3 : 2, l = (2 * w) / m;
    for (let k = 1; k < m; k++) bar(u - w + k * l, y, u - w + k * l, y + tall + (m === 2 ? 0.2 : 0), 0.1, 0.07);
    for (let k = 0; k < m; k++) { const c = u - w + (k + 0.5) * l, t = l / 2 - 0.05; ring(arch(t + 0.05, 0, true).map(([x, v]) => [x, v + tall - t] as const), arch(t - 0.03, 0, true).map(([x, v]) => [x, v + tall - t] as const), c, y, 0.07, 0.03); }
    if (w > 0.5) { const R = w * 0.42, c = tall + w * 0.86, round = (r: number): P2[] => Array.from({ length: 17 }, (_, k) => [-r * Math.cos((k * Math.PI) / 8), c + r * Math.sin((k * Math.PI) / 8)] as const); ring(round(R), round(R - 0.09), u, y, 0.07, 0.03); }
    if (close) for (let v = 0.8; v < tall; v += 0.8) bar(u - w, y + v, u + w, y + v, 0.03, 0.045);
  }
  for (let i = 0; i <= n; i++) {
    const half = Math.min(0.42, bw * 0.09), u = Math.min(L - half, Math.max(half, i * bw)), step = (o: number, from: number, to: number): void => {
      const c = at(u, 0, o / 2), s0 = at(u - half, to, 0), s1 = at(u + half, to, 0), f0 = at(u - half, to, o), f1 = at(u + half, to, o), t0: [number, number, number] = [s0[0], s0[1] + o * 1.1, s0[2]], t1: [number, number, number] = [s1[0], s1[1] + o * 1.1, s1[2]], k = Math.hypot(1, 1.1);
      M.box(c[0], c[2], e.dx, e.dz, half, o / 2, from, y0 + to, TRIM);
      face(M, [f0, f1, t1, t0], [(-e.dz * 1.1) / k, 1 / k, (e.dx * 1.1) / k], TRIM); face(M, [s0, f0, t0], [-e.dx, 0, -e.dz], TRIM); face(M, [f1, s1, t1], [e.dx, 0, e.dz], TRIM); // (its sloping top, that throws the rain off)
    };
    if (!gothic) { const c = at(u, 0, 0.09); M.box(c[0], c[2], e.dx, e.dz, half, 0.09, low, y0 + H - 0.42, TRIM); continue; } // (a flat strip up to the cornice)
    step(out, low, H * 0.42); if (out > 0.45) step(out * 0.6, y0 + H * 0.42, H * 0.78);
  }
}
