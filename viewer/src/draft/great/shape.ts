// READING A GREAT BUILDING OFF ITS OUTLINE. The map gives a crooked ring of corners and seldom more. A mason would see at once: this is the long way, that is the
// front, here two arms stick out, there it ends in a round, these teeth are buttresses. This file sees the same by measuring: the way most of the walls run, the line about
// which the outline mirrors best, how wide it is at each step along that line. Everything after works in the building's own frame:
//   s  metres from the front (0) to the back (L)      t  metres to the right of the axis as one goes in
import { type P2 } from './work';
import { type Piece, type Ring, type Site } from './site';

export interface Frame { /** the front's middle, x z */ x: number; z: number; /** the way in */ ax: number; az: number; L: number }
/** (s, t) to x, z. The right hand of (ax, az) is (−az, ax). */
export const to = (f: Frame, s: number, t: number): P2 => [f.x + f.ax * s - f.az * t, f.z + f.az * s + f.ax * t];
export const from = (f: Frame, x: number, z: number): P2 => { const dx = x - f.x, dz = z - f.z; return [dx * f.ax + dz * f.az, dz * f.ax - dx * f.az]; };
export const pairs = (r: Ring): P2[] => { const o: P2[] = []; for (let i = 0; i < r.length; i += 2) o.push([r[i], r[i + 1]]); return o; };
export const area = (r: readonly P2[]): number => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };
export const inside = (r: readonly P2[], x: number, z: number): boolean => { let on = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) on = !on; return on; };
export const near = (r: readonly P2[], x: number, z: number): number => { let d = Infinity; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[j], b = r[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z)); } return d; };

/** Takes off corners that lie on a line between their neighbours, and short stitches. */
export function tidy(r: readonly P2[], tol = 0.12): P2[] {
  let q = r.filter((p, i) => { const n = r[(i + 1) % r.length]; return Math.hypot(p[0] - n[0], p[1] - n[1]) > 0.08; });
  for (let again = true; again && q.length > 4; ) { again = false; for (let i = 0; i < q.length && q.length > 4; i++) { const a = q[(i + q.length - 1) % q.length], b = q[i], c = q[(i + 1) % q.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, h = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / l; if (h < tol) { q = q.filter((_, k) => k !== i); again = true; i--; } } }
  return q;
}
/** A tooth on the outline: a buttress, a pier, a turret. Where on the wall it stood (middle of its foot), which way it points, its width and depth. */
export interface Tooth { x: number; z: number; nx: number; nz: number; wide: number; deep: number }
/** Takes the teeth off an outline (seen from above, x to z) and says where they were: small things that stand out from a wall which goes on behind them. */
export function shave(ring: readonly P2[], wide = 4.2, deep = 5, inward = false): { ring: P2[]; teeth: Tooth[] } {
  let q = [...ring]; const teeth: Tooth[] = [], sign = (Math.sign(area(q)) || 1) * (inward ? -1 : 1);
  for (let again = true, turns = 0; again && turns < 200 && q.length > 6; turns++) {
    again = false; const n = q.length;
    let best: { i: number; k: number; t: Tooth; cost: number } | null = null;
    for (let i = 0; i < n; i++) for (let k = 3; k <= Math.min(6, n - 4); k++) {
      const a = q[i], b = q[(i + k) % n], w = Math.hypot(b[0] - a[0], b[1] - a[1]); if (w > wide || w < 0.25) continue;
      const ux = (b[0] - a[0]) / w, uz = (b[1] - a[1]) / w, nx = uz * sign, nz = -ux * sign; let most = 0, ok = true;
      for (let m = 1; m < k; m++) { const p = q[(i + m) % n], o = (p[0] - a[0]) * nx + (p[1] - a[1]) * nz, u = (p[0] - a[0]) * ux + (p[1] - a[1]) * uz; most = Math.max(most, o); if (o < -0.15 || o > deep || u < -1.2 || u > w + 1.2) { ok = false; break; } }
      if (!ok || most < 0.35) continue;
      // the wall must go on behind it: the stretches before and after point much the same way as its foot
      const p0 = q[(i + n - 1) % n], p1 = q[(i + k + 1) % n], l0 = Math.hypot(a[0] - p0[0], a[1] - p0[1]) || 1, l1 = Math.hypot(p1[0] - b[0], p1[1] - b[1]) || 1, c0 = ((a[0] - p0[0]) * ux + (a[1] - p0[1]) * uz) / l0, c1 = ((p1[0] - b[0]) * ux + (p1[1] - b[1]) * uz) / l1;
      if (Math.max(c0, c1) < 0.7 || Math.min(c0, c1) < -0.35 || (l0 < 0.3 && l1 < 0.3)) continue;
      const cost = w + most * 0.3 + (2 - c0 - c1) * 2; if (!best || cost < best.cost) best = { i, k, cost, t: { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, nx, nz, wide: w, deep: most } };
    }
    if (best) { const { i, k } = best, gone = new Set(Array.from({ length: k - 1 }, (_, m) => (i + m + 1) % n)); q = q.filter((_, m) => !gone.has(m)); teeth.push(best.t); again = true; }
  }
  return { ring: tidy(q, 0.35), teeth };
}

/** A small tall thing over the rest: where it stands, how wide, how high. */
export interface Tower { s: number; t: number; /** half its width */ r: number; top: number; round: boolean; /** the way its sides run, against the axis, radians */ a: number; /** apart from the body */ alone?: boolean; roof?: string; ring: P2[] }
export interface Shape {
  frame: Frame; /** the outline in x, z, from left to right as seen from outside, its courts, and the same without its teeth */ ring: P2[]; holes: P2[][]; bare: P2[]; teeth: Tooth[];
  /** half widths of the body to the left and right of the axis, one for each metre of s */ left: Float32Array; right: Float32Array;
  /** half the usual width of the body between front and crossing */ half: number;
  /** the arms: from s0 to s1, reaching so far to the left and right */ arms?: { s0: number; s1: number; left: number; right: number };
  /** the round or many-sided end: where it begins, its half width, how many corners it has; `flat` a square end */ end: { s: number; r: number; round: boolean };
  /** how well both halves mirror, 0 to 1 */ even: number; /** long side over short side */ slim: number; /** how much of its box it fills */ full: number;
  towers: Tower[]; /** heights over the ground, from the map's pieces, one for each cell of a metre, if it has any */ high?: { at(s: number, t: number): number; top: number; body: number };
  area: number;
}

const roundness = (r: readonly P2[]): number => { let p = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) p += Math.hypot(r[i][0] - r[j][0], r[i][1] - r[j][1]); return (4 * Math.PI * Math.abs(area(r))) / (p * p || 1); };
/** The way most of its walls run, 0 to 90 degrees, as an angle. */
export function grain(r: readonly P2[]): number { let c = 0, s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const dx = r[i][0] - r[j][0], dz = r[i][1] - r[j][1], l = Math.hypot(dx, dz), a = 4 * Math.atan2(dz, dx); c += l ** 1.5 * Math.cos(a); s += l ** 1.5 * Math.sin(a); } return Math.atan2(s, c) / 4; }

/** A run of corners that turn evenly outward, half a round or nearly: an apse. Its middle, the way it points, half its chord. */
export interface Apse { x: number; z: number; ax: number; az: number; r: number; turn: number }
export function apses(r: readonly P2[]): Apse[] {
  const n = r.length, sign = Math.sign(area(r)) || 1, out: Apse[] = [], e = r.map((a, i) => { const b = r[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return { l, a: Math.atan2(b[1] - a[1], b[0] - a[0]) }; }), bend = (i: number): number => { let d = (e[(i + 1) % n].a - e[i % n].a) * sign; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  for (let i = 0; i < n; i++) {
    // corners i+1 .. i+k all bend the same way, none sharply
    if (!(bend(i) > 0.12 && bend(i) < 1.25) || (bend(i + n - 1) > 0.12 && bend(i + n - 1) < 1.25)) continue;
    let k = 0, sum = 0, len = 0; while (k < n && bend(i + k) > 0.12 && bend(i + k) < 1.25) { sum += bend(i + k); if (k) len = Math.max(len, e[(i + k) % n].l); k++; }
    if (k < 3 || sum < 1.9 || sum > 4.2) continue;
    const a = r[(i + 1) % n], b = r[(i + k) % n], w = Math.hypot(b[0] - a[0], b[1] - a[1]); if (w < 3 || len > w * 0.95) continue;
    const dx = (b[0] - a[0]) / w, dz = (b[1] - a[1]) / w; out.push({ x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, ax: dz * sign, az: -dx * sign, r: w / 2, turn: sum });
  }
  return out;
}

/** `way` says how to choose the front: 'east' for churches (the altar lies east unless the outline says otherwise), 'street' for what looks at a square. `mecca` a bearing the back must lie toward. */
export function read(site: Site, way: 'east' | 'street' | number): Shape {
  let ring = tidy(pairs(site.rings[0])); if (area(ring) < 0) ring = ring.reverse();
  const holes = site.rings.slice(1).map((h) => { const q = tidy(pairs(h)); return area(q) > 0 ? q.reverse() : q; }).filter((h) => h.length > 2 && Math.abs(area(h)) > 6);
  const g = grain(ring), A = Math.abs(area(ring));
  // both ways of the walls: how long, and about which line it mirrors best
  const look = [g, g + Math.PI / 2].map((a) => {
    const ax = Math.cos(a), az = Math.sin(a), st = ring.map((p): P2 => [p[0] * ax + p[1] * az, p[1] * ax - p[0] * az]); let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity; for (const [s, t] of st) { s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
    const step = Math.max(0.5, (s1 - s0) / 160), rows: [number, number][][] = [];
    for (let s = s0 + step / 2; s < s1; s += step) { const cut: number[] = []; for (let i = 0, j = st.length - 1; i < st.length; j = i++) if (st[i][0] > s !== st[j][0] > s) cut.push(st[j][1] + ((st[i][1] - st[j][1]) * (s - st[j][0])) / (st[i][0] - st[j][0])); cut.sort((p, q) => p - q); const row: [number, number][] = []; for (let i = 0; i + 1 < cut.length; i += 2) row.push([cut[i], cut[i + 1]]); rows.push(row); }
    let best = -1, mid = 0;
    for (let k = 0; k <= 60; k++) { const m = t0 + ((t1 - t0) * (12 + k * 0.6)) / 60; let both = 0, all = 0; for (const row of rows) for (const [a0, a1] of row) { all += a1 - a0; for (const [b0, b1] of row) both += Math.max(0, Math.min(a1, 2 * m - b0) - Math.max(a0, 2 * m - b1)); } const e = both / (all || 1); if (e > best) { best = e; mid = m; } }
    return { a, ax, az, s0, s1, t0, t1, even: best, mid, long: s1 - s0 };
  });
  const slim = Math.max(look[0].long, look[1].long) / Math.max(1, Math.min(look[0].long, look[1].long));
  // along the length if it is long; else about the line it mirrors best
  const score = (k: number): number => { const l = look[k], o = look[1 - k]; return l.even * 2.2 + (way === 'street' ? -0.5 : 1.1) * Math.log(l.long / o.long); };
  let L = way === 'street' && slim > 1.15 ? look[look[0].long > look[1].long ? 1 : 0] : score(0) >= score(1) ? look[0] : look[1];
  if (typeof way === 'number') { const m = ((way - 90) * Math.PI) / 180; const c = (l: (typeof look)[0]): number => Math.abs(Math.cos(l.a - m)); L = c(look[0]) > c(look[1]) ? look[0] : look[1]; }
  // which end is the front: of a church the one across from its apse, and the axis goes through that apse, whatever cloisters lean on it
  let flip = false, sure = false; const { ring: toothless, teeth } = shave(ring), bare = way === 'east' ? shave(toothless, Math.min(5.5, Math.sqrt(A) * 0.09), 7, true).ring : toothless; // (a slot between two piers of a front is no way in: the wall behind it is the church's)
  if (way === 'east') {
    const best = [...apses(bare), ...apses(tidy(bare, Math.sqrt(A) * 0.022))].map((p) => { const k = Math.abs(p.ax * look[0].ax + p.az * look[0].az) > 0.7 ? 0 : 1, l = look[k], d = p.ax * l.ax + p.az * l.az, t = p.z * l.ax - p.x * l.az; return { p, k, d, t, v: p.r / Math.sqrt(A) * 6 + p.ax * 0.8 + (l.long / look[1 - k].long - 1) * 0.7 - (Math.abs(t - l.mid) / (l.t1 - l.t0)) * 2.2 * l.even ** 3 }; }).filter((q) => Math.abs(q.d) > 0.94 && q.p.r > Math.sqrt(A) * (look[q.k].long < look[1 - q.k].long * 0.85 ? 0.13 : 0.055)).sort((a, b) => b.v - a.v)[0];
    if (best && best.v > -0.4) { L = look[best.k]; const e = (m: number): number => Math.abs(m - L.mid); if (e(best.t) > 1.2) L = { ...L, mid: best.t }; flip = best.d < 0; sure = true; }
  }
  if (!sure) { const st = ring.map((p): P2 => [p[0] * L.ax + p[1] * L.az, p[1] * L.ax - p[0] * L.az]), long = L.s1 - L.s0, wide = (s: number): number => { let a = Infinity, b = -Infinity; for (let i = 0, j = st.length - 1; i < st.length; j = i++) if (st[i][0] > s !== st[j][0] > s) { const t = st[j][1] + ((st[i][1] - st[j][1]) * (s - st[j][0])) / (st[i][0] - st[j][0]); a = Math.min(a, t); b = Math.max(b, t); } return b > a ? b - a : 0; };
    const taper = (k: number): number => { const s = (d: number): number => (k ? L.s1 - d : L.s0 + d); return (wide(s(long * 0.02)) + wide(s(long * 0.05))) / (2 * wide(s(long * 0.22)) || 1); }, corners = (k: number): number => st.filter((p) => (k ? L.s1 - p[0] : p[0] - L.s0) < long * 0.14 && Math.abs(p[1] - L.mid) < (L.t1 - L.t0) * 0.4).length;
    const streetAt = (k: number): number => { const d = k ? 1 : -1, px = L.ax * (k ? L.s1 : L.s0) - L.az * L.mid, pz = L.az * (k ? L.s1 : L.s0) + L.ax * L.mid; let v = 0; for (const w of site.ways) { const q = pairs(w.p); for (const m of [6, 14, 26, 40]) { const x = px + L.ax * d * m, z = pz + L.az * d * m; if ((w.area && inside(q, x, z)) || near(q, x, z) < 7) v += w.w / 3 / 4; } } for (const o of site.round) { const q = pairs(o.p); for (const m of [4, 10, 18, 30]) if (inside(q, px + L.ax * d * m, pz + L.az * d * m)) v -= 0.5; } return Math.max(-1.5, Math.min(1.5, v)); };
    const point = (k: number): number => 1 - Math.min(1, taper(k)); // the end that comes to a point or a round is the back of a church
    if (typeof way === 'number') flip = Math.cos(L.a - ((way - 90) * Math.PI) / 180) < 0;
    else if (way === 'east') flip = point(1) * 1.7 + Math.min(corners(1), 8) * 0.07 + L.ax * 0.75 - streetAt(1) * 0.35 < point(0) * 1.7 + Math.min(corners(0), 8) * 0.07 - L.ax * 0.75 - streetAt(0) * 0.35;
    else flip = streetAt(1) + 0.02 > streetAt(0); }
  const k = flip ? -1 : 1, ax = L.ax * k, az = L.az * k, mid = L.mid, s0 = flip ? -L.s1 : L.s0, len = L.s1 - L.s0;
  // (the axis in x z: s along (ax az), t to its right (−az ax))
  const T = mid * k, frame: Frame = { x: ax * s0 - az * T, z: az * s0 + ax * T, ax, az, L: len };
  const st = bare.map((p) => from(frame, p[0], p[1])), n = Math.max(2, Math.ceil(len)), left = new Float32Array(n), right = new Float32Array(n);
  for (let i = 0; i < n; i++) { const s = ((i + 0.5) * len) / n; let a = 0, b = 0; for (let q = 0, j = st.length - 1; q < st.length; j = q++) if (st[q][0] > s !== st[j][0] > s) { const t = st[j][1] + ((st[q][1] - st[j][1]) * (s - st[j][0])) / (st[q][0] - st[j][0]); a = Math.min(a, t); b = Math.max(b, t); } left[i] = -a; right[i] = b; }
  const mids = Array.from({ length: n }, (_, i) => Math.min(left[i], right[i])).slice(Math.floor(n * 0.12), Math.max(Math.floor(n * 0.12) + 1, Math.floor(n * 0.82))).sort((a, b) => a - b), half = Math.max(1.5, mids[Math.floor(mids.length * 0.45)] ?? 4);
  // the arms
  let arms: Shape['arms']; { const out = (i: number): boolean => Math.max(left[i], right[i]) > half * 1.13 + 0.8, runs: [number, number][] = []; for (let i = Math.floor(n * 0.2); i < n * 0.93; i++) if (out(i)) { const j0 = i; while (i < n && out(i)) i++; runs.push([j0, i]); }
    const good = runs.filter(([a, b]) => b - a > 3 && b - a < n * 0.42).sort((p, q) => { const w = ([a, b]: [number, number]): number => { let m = 0; for (let i = a; i < b; i++) m += Math.min(left[i], right[i]) * 2 + Math.max(left[i], right[i]) - 3 * half; return m; }; return w(q) - w(p); })[0];
    if (good) { const [a, b] = good, m = (r: Float32Array): number => [...r.slice(a, b)].sort((p, q) => p - q)[Math.floor((b - a) * 0.6)]; arms = { s0: (a * len) / n, s1: (b * len) / n, left: Math.max(half, m(left)), right: Math.max(half, m(right)) }; } }
  // the far end
  let e = n; { const lim = half * 0.92; while (e > n * 0.5 && Math.min(left[e - 1], right[e - 1]) < lim && !(arms && (e * len) / n <= arms.s1 + 1)) e--; }
  const last = st.filter((p) => p[0] > (e * len) / n - 1).length, end = { s: (e * len) / n, r: Math.min(half, Math.max(1.5, Math.min(left[Math.max(0, e - 2)], right[Math.max(0, e - 2)]))), round: n - e > 1 && last >= 4 };
  // its towers, and how high it is where, from the map's pieces
  const towers: Tower[] = []; let high: Shape['high']; const pieces = site.pieces.filter((p) => p.high > 1.5);
  if (pieces.length) {
    const rings = pieces.map((p) => { let q = tidy(pairs(p.rings[0])); if (area(q) < 0) q = q.reverse(); return { p, q, a: Math.abs(area(q)) }; }), at = (s: number, t: number): number => { const [x, z] = to(frame, s, t); let h = 0; for (const r of rings) if (r.p.high > h && inside(r.q, x, z)) h = r.p.high - r.p.rise * 0.5; return h; };
    const all: { h: number }[] = []; let top = 0; for (const r of rings) top = Math.max(top, r.p.high);
    for (let s = 0.5; s < len; s += Math.max(1, len / 60)) for (let t = -half; t <= half; t += Math.max(1, half / 12)) { const h = at(s, t); if (h > 0) all.push({ h }); }
    all.sort((a, b) => a.h - b.h); const body = all.length ? all[Math.floor(all.length * 0.62)].h : top * 0.5; if (all.length) high = { at, top, body };
    const tall = rings.filter((r) => r.p.high > body * 1.18 + 1.5 && r.a < Math.max(500, A * 0.2) && r.a > 1.2).sort((a, b) => b.a - a.a);
    for (const r of tall) { let x = 0, z = 0; for (const p of r.q) { x += p[0] / r.q.length; z += p[1] / r.q.length; } const own = towers.find((w) => { const [wx, wz] = to(frame, w.s, w.t); return Math.hypot(wx - x, wz - z) < w.r * 0.8 + 0.5; }); if (own) { own.top = Math.max(own.top, r.p.high); if (r.p.roof && !/flat/.test(r.p.roof)) own.roof = r.p.roof; continue; } const [s, t] = from(frame, x, z); towers.push({ s, t, r: Math.sqrt(r.a) / 2, top: r.p.high, round: roundness(r.q) > 0.88 && r.q.length > 6, a: grain(r.q) - Math.atan2(az, ax), roof: r.p.roof, ring: r.q }); }
  }
  const box = len * (L.t1 - L.t0);
  // from left to right as one sees it from outside: x to z with the inside on the right hand is the other way round
  return { frame, ring: [...ring].reverse(), holes: holes.map((h) => [...h].reverse()), bare: [...bare].reverse(), teeth, left, right, half, arms, end, even: L.even, slim, full: A / (box || 1), towers, high, area: A };
}
export type { Piece };
