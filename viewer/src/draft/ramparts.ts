// TOWN WALLS. The map has them round Ávila, York, Carcassonne, Dubrovnik and the Alhambra: as a line, as the outline of the wall itself with its towers, or as the outline of all
// they shut in. Each becomes a wall of the country's stone as high as such walls are there, with teeth toward the open side and an arch wherever a street goes through.
import { cut } from './houses-mesh';
import { turn, within, type Plot, type Shape } from './plot';
import { builtOf, facing, type Quad } from './quays';
import type { Road } from './roads-net';

const STONE = 1, BRICK = 9, RENDERED = 11, FAR = 1400, TEETH = 700;
/** How high and how broad a wall is in a country, metres; whether it was built for bows (teeth) or for guns. */
const HIGH: [RegExp, high: number, broad: number, teeth: boolean][] = [
  [/^(CN|TW)$/, 10.5, 6, true], [/^KR$/, 5.5, 2.5, true], [/^(MA|DZ|TN)$/, 7.5, 1.6, true], [/^(TR|IL|PS|SY|EG|JO)$/, 11, 2.6, true], [/^(GB|IE)$/, 4.6, 1.9, true], [/^(ES|PT|FR|IT|GR|CY)$/, 8.5, 2.2, true],
  [/^(EE|LV|LT|PL|DE|CH|AT|CZ|SK|HU|RO)$/, 7, 1.6, false], [/^(HR|ME|BA|MT)$/, 12, 3, false], [/^(IN|PK|NP|AF|UZ|IR)$/, 9, 2.4, true],
];
const HIGHER: [RegExp, number][] = [[/Ávila/, 11.5], [/Xi.?an|西安/, 12]];
const code = (hex: string): number[] => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return Math.round(Math.sqrt(v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * 255); });
type P2 = [number, number];
/** A face of a wall: from one corner to the next, the way out, how high it stands at both. */
interface Face { a: P2; b: P2; ya: number; yb: number; out: P2; teeth: boolean }
interface Gate { c: P2; d: P2; w: number; foot: number; t0: number; t1: number }

/** Built of earth: red in Marrakech and round the Alhambra. */
function clothed(plot: Plot): { face: number[]; cap: number[]; stuff: number; course: number } {
  const { cc } = plot.kit, { lat } = plot.frame;
  if (cc === 'MA') return { face: code('#bf8a66'), cap: code('#c79a78'), stuff: RENDERED, course: 0 };
  if (cc === 'ES' && lat < 38.3) return { face: code('#b28a68'), cap: code('#bb9a7a'), stuff: RENDERED, course: 0 };
  if (cc === 'CN') return { face: code('#7f7c77'), cap: code('#8f8c86'), stuff: BRICK, course: 7 };
  return { ...builtOf(cc), ...(builtOf(cc).stuff === STONE ? {} : { stuff: STONE, course: 19, face: code('#99917f'), cap: code('#aaa392') }) };
}
const points = (p: ArrayLike<number>, closed: boolean): P2[] => {
  const q: P2[] = [];
  for (let i = 0; i < p.length; i += 2) if (!q.length || Math.hypot(p[i] - q[q.length - 1][0], p[i + 1] - q[q.length - 1][1]) > 0.3) q.push([p[i], p[i + 1]]);
  while (closed && q.length > 2 && Math.hypot(q[0][0] - q[q.length - 1][0], q[0][1] - q[q.length - 1][1]) < 0.3) q.pop();
  return q;
};

const WALL = /^(city_wall|castle_wall)$/, TOWER = /^(alcazaba|(torre|torres|torreón|puerta|porta|porte|tour|bab|bastión|bastion|baluarte|cubo|kula|vrata)\b|.*(turm|tor|poort|gate|bar|tower)$)/i, PLAIN = /^(gate|gatehouse|tower|castle|fort|fortress|city_gate|ruins|entertainment|)$/;
const long = (p: ArrayLike<number>): number => { let l = 0; for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return l; };
/** The outline of all that a wall shuts in, and none of the wall itself. */
const circuit = (s: Shape): boolean => s.kind === 3 && !s.cut && (2 * (Math.abs(turn(s.p[0])) / 2 - s.p.slice(1).reduce((a, q) => a + Math.abs(turn(q)) / 2, 0))) / long(s.p[0]) > 11;
/** Takes the towers and gates of such a wall out of the map's houses, for whoever builds the wall (they had sash windows and front doors), and tells what stands in a castle's ring that it is of the castle's stuff. */
export function bastions(map: Plot['map'], cc: string, lat: number): Shape[] {
  const walls = (map.infrastructure ?? []).filter((s) => s.kind > 1 && WALL.test(String(s.props.class)));
  if (!walls.length) return [];
  const out = new Set<Shape>(), twice = new Set<Shape>(), parted = new Set((map.building_part ?? []).map((s) => String(s.props.building_id ?? ''))), rings = walls.filter((s) => circuit(s) && Math.abs(turn(s.p[0])) / 2 < 250000 && /castle|fort/.test(String(s.props.source_tags ?? '')));
  const by = (x: number, z: number, r: number): boolean => walls.some((s) => s.p.some((p) => { for (let i = 2; i < p.length; i += 2) { const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], f = Math.min(1, Math.max(0, ((x - p[i - 2]) * dx + (z - p[i - 1]) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(p[i - 2] + dx * f - x, p[i - 1] + dz * f - z) < r) return true; } return false; }));
  for (const s of map.building ?? []) {
    if (s.kind !== 3 || !(s.p[0]?.length >= 8)) continue;
    const p = s.p[0], area = Math.abs(turn(p)) / 2, name = String(s.props['@name'] ?? ''), n = p.length / 2;
    // (the wall itself once more: Ávila's stood there as a mile of brick flats)
    const thin = (2 * area) / long(p) < 11 && long(p) > 120;
    if (thin && (/mura|rempart|enceinte|mauer|city wall|town wall/i.test(name) || !(Number(s.props.num_floors) > 2))) {
      let on = 0;
      for (let i = 0; i < p.length; i += 2) if (by(p[i], p[i + 1], 3.5)) on++;
      if (on > 0.6 * n) { twice.add(s); continue; }
    }
    let x = 0, z = 0;
    for (let i = 0; i < p.length; i += 2) { x += p[i] / n; z += p[i + 1] / n; }
    const known = TOWER.test(name), inside = rings.some((q) => within(q.p, x, z));
    if (!parted.has(String(s.props.id ?? '')) && PLAIN.test(String(s.props.class ?? '')) && !(Number(s.props.num_floors) > 2) && (known ? area < 6000 && (inside || by(x, z, Math.sqrt(area) * 0.6 + 6)) : !name && area > 14 && area < 180 && by(x, z, Math.sqrt(area) * 0.4 + 1))) { out.add(s); continue; }
    if (inside && cc === 'ES' && lat < 38.3 && !/church|cathedral/.test(String(s.props.class))) s.props.facade_color ??= '#b8926f';
  }
  if (out.size + twice.size) map.building = map.building.filter((s) => !out.has(s) && !twice.has(s));
  return [...out];
}

export function ramparts(plot: Plot, roads: readonly Road[], draw: Quad): void {
  const mine = (plot.map.infrastructure ?? []).filter((s) => s.kind > 1 && WALL.test(String(s.props.class)) && Math.hypot(s.p[0][0], s.p[0][1]) < FAR + 1500);
  if (!mine.length) return;
  const { cc } = plot.kit, [, high, broad, bows] = HIGH.find(([r]) => r.test(cc)) ?? [0, 7, 2, false] as const, as = clothed(plot), shown = facing(draw), to = (x: number, z: number): boolean => Math.hypot(x, z) < FAR;
  // the middle of what they shut in: teeth stand on the other side
  let mx = 0, mz = 0, n = 0;
  for (const s of mine) for (let i = 0; i < s.p[0].length; i += 2) { mx += s.p[0][i]; mz += s.p[0][i + 1]; n++; }
  mx /= n; mz /= n;
  const ways: { a: P2; b: P2; w: number }[] = [];
  for (const r of roads) if (!r.deep) for (let i = 0; i + 3 < r.p.length; i += 2) ways.push({ a: [r.p[i], r.p[i + 1]], b: [r.p[i + 2], r.p[i + 3]], w: Math.max(1.3, Math.min(4.5, r.w / 2 + 0.3)) });

  const wall = (faces: Face[]): void => {
    if (!faces.length) return;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const f of faces) { x0 = Math.min(x0, f.a[0], f.b[0]); x1 = Math.max(x1, f.a[0], f.b[0]); z0 = Math.min(z0, f.a[1], f.b[1]); z1 = Math.max(z1, f.a[1], f.b[1]); }
    // where streets go through
    const gates: Gate[] = [];
    for (const w of ways) {
      if (Math.max(w.a[0], w.b[0]) < x0 || Math.min(w.a[0], w.b[0]) > x1 || Math.max(w.a[1], w.b[1]) < z0 || Math.min(w.a[1], w.b[1]) > z1) continue;
      const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], L = Math.hypot(dx, dz);
      if (L < 0.1) continue;
      for (const f of faces) {
        const ex = f.b[0] - f.a[0], ez = f.b[1] - f.a[1], den = dx * ez - dz * ex;
        if (Math.abs(den) < 0.35 * L * Math.hypot(ex, ez)) continue; // (it runs along the wall)
        const u = ((f.a[0] - w.a[0]) * ez - (f.a[1] - w.a[1]) * ex) / den, v = ((f.a[0] - w.a[0]) * dz - (f.a[1] - w.a[1]) * dx) / den;
        if (u < 0 || u > 1 || v < 0 || v > 1) continue;
        const c: P2 = [w.a[0] + dx * u, w.a[1] + dz * u], old = gates.find((g) => Math.hypot(g.c[0] - c[0], g.c[1] - c[1]) < 13);
        if (old) { const t = (c[0] - old.c[0]) * old.d[0] + (c[1] - old.c[1]) * old.d[1]; old.t0 = Math.min(old.t0, t); old.t1 = Math.max(old.t1, t); old.w = Math.max(old.w, w.w); } else gates.push({ c, d: [dx / L, dz / L], w: w.w, foot: plot.ground(...c), t0: 0, t1: 0 });
      }
    }
    const curve = (g: Gate, u: number): number => { const spring = g.foot + (g.w > 2.2 ? 3.1 : 1.9); return spring + 0.95 * Math.sqrt(Math.max(0, g.w * g.w - u * u)); }; // (`u`: metres from the middle of the way)
    const reach = gates.map(() => [new Array<number>(), new Array<number>()]);
    for (const f of faces) {
      const ex = f.b[0] - f.a[0], ez = f.b[1] - f.a[1], L = Math.hypot(ex, ez), at = (s: number): P2 => [f.a[0] + (ex * s) / L, f.a[1] + (ez * s) / L], top = (s: number): number => f.ya + ((f.yb - f.ya) * s) / L;
      if (L < 0.05 || !to(...f.a)) continue;
      const pane = (s0: number, s1: number, y0: number, y1: number, h0: number, h1: number): void => { if (s1 - s0 < 0.02) return; const p = at(s0), q = at(s1); shown([f.out[0], 0, f.out[1]], [[p[0], y0, p[1]], [p[0], h0, p[1]], [q[0], h1, q[1]], [q[0], y1, q[1]]], -1e4, as.stuff, as.face, as.course); };
      const open: [number, number, Gate, (s: number) => number][] = [];
      gates.forEach((g, k) => {
        const u0 = (f.a[0] - g.c[0]) * -g.d[1] + (f.a[1] - g.c[1]) * g.d[0], u1 = (f.b[0] - g.c[0]) * -g.d[1] + (f.b[1] - g.c[1]) * g.d[0], along = (s: number): number => { const p = at(s); return (p[0] - g.c[0]) * g.d[0] + (p[1] - g.c[1]) * g.d[1]; };
        if (Math.abs(u1 - u0) < 0.3 * L) return;
        const s0 = ((-g.w - u0) / (u1 - u0)) * L, s1 = ((g.w - u0) / (u1 - u0)) * L, lo = Math.max(0, Math.min(s0, s1)), hi = Math.min(L, Math.max(s0, s1));
        if (hi - lo < 0.02 || along((lo + hi) / 2) < g.t0 - 4 || along((lo + hi) / 2) > g.t1 + 4 || top(lo) < g.foot + 2.6) return;
        [s0, s1].forEach((s, i) => { if (s >= -0.01 && s <= L + 0.01) reach[k][i].push(along(s)); });
        open.push([lo, hi, g, (s) => u0 + ((u1 - u0) * s) / L]);
      });
      open.sort((a, b) => a[0] - b[0]);
      const m = Math.max(1, Math.round(L / 5)), base = (s: number): number => { const p = at(s); return Math.min(plot.ground(p[0] + f.out[0] * 0.5, p[1] + f.out[1] * 0.5), plot.ground(...p)) - 0.7; };
      let from = 0;
      const plain = (a: number, b: number): void => { const k = Math.max(1, Math.round(((b - a) / L) * m)); for (let i = 0; i < k; i++) { const s = a + ((b - a) * i) / k, e = a + ((b - a) * (i + 1)) / k; pane(s, e, base(s), base(e), top(s), top(e)); } };
      for (const [a, b, g, u] of open) { if (a > from) plain(from, a); const k = 8; for (let i = 0; i < k; i++) { const s = a + ((b - a) * i) / k, e = a + ((b - a) * (i + 1)) / k; pane(s, e, Math.min(curve(g, u(s)), top(s) - 0.3), Math.min(curve(g, u(e)), top(e) - 0.3), top(s), top(e)); } from = Math.max(from, b); }
      if (from < L) plain(from, L);
      if (!f.teeth || L < 0.6) continue;
      // the parapet, and its teeth where somebody can make them out
      const block = (s0: number, s1: number, h: number, low = 0): void => {
        const p = at(s0), q = at(s1), i = 0.42, p_: P2 = [p[0] - f.out[0] * i, p[1] - f.out[1] * i], q_: P2 = [q[0] - f.out[0] * i, q[1] - f.out[1] * i], a = top(s0), b = top(s1), d: P2 = [ex / L, ez / L];
        shown([f.out[0], 0, f.out[1]], [[p[0], a + low, p[1]], [p[0], a + h, p[1]], [q[0], b + h, q[1]], [q[0], b + low, q[1]]], -1e4, as.stuff, as.face, as.course);
        shown([-f.out[0], 0, -f.out[1]], [[p_[0], a + low, p_[1]], [p_[0], a + h, p_[1]], [q_[0], b + h, q_[1]], [q_[0], b + low, q_[1]]], -1e4, as.stuff, as.face, as.course);
        shown([0, 1, 0], [[p[0], a + h, p[1]], [q[0], b + h, q[1]], [q_[0], b + h, q_[1]], [p_[0], a + h, p_[1]]], -1e4, as.stuff, as.cap, 0);
        if (low) for (const [e, e_, y, k] of [[p, p_, a, -1], [q, q_, b, 1]] as const) shown([d[0] * k, 0, d[1] * k], [[e[0], y + low, e[1]], [e[0], y + h, e[1]], [e_[0], y + h, e_[1]], [e_[0], y + low, e_[1]]], -1e4, as.stuff, as.face, as.course);
      };
      const near = Math.hypot(...f.a) < TEETH, count = bows && near ? Math.floor(L / 1.9) : 0;
      block(0, L, bows ? (near ? 0.55 : 1.1) : 1.05);
      for (let i = 0; i < count; i++) { const c = ((i + 0.5) * L) / count; block(c - 0.55, c + 0.55, 1.45, 0.55); }
    }
    // the way through, vaulted
    gates.forEach((g, k) => {
      const [l, r] = reach[k];
      if (l.length < 2 || r.length < 2) return;
      const n: P2 = [-g.d[1], g.d[0]], ends = [l, r].map((v) => [Math.min(...v), Math.max(...v)]), at = (u: number, e: 0 | 1): P2 => { const f = (u + g.w) / (2 * g.w), t = ends[0][e] * (1 - f) + ends[1][e] * f; return [g.c[0] + n[0] * u + g.d[0] * t, g.c[1] + n[1] * u + g.d[1] * t]; };
      if (Math.max(ends[0][1] - ends[0][0], ends[1][1] - ends[1][0]) > 26) return;
      for (const s of [-1, 1]) { const p = at(s * g.w, 0), q = at(s * g.w, 1), y = curve(g, g.w), b = g.foot - 1.2; shown([-n[0] * s, 0, -n[1] * s], [[p[0], b, p[1]], [p[0], y, p[1]], [q[0], y, q[1]], [q[0], b, q[1]]], -1e4, as.stuff, as.face, as.course); }
      for (let i = 0; i < 8; i++) { const u = -g.w + (g.w * i) / 4, v = u + g.w / 4, a = at(u, 0), b = at(v, 0), c = at(v, 1), d = at(u, 1), m = (u + v) / 2; shown([-n[0] * m, -1.2, -n[1] * m], [[a[0], curve(g, u), a[1]], [b[0], curve(g, v), b[1]], [c[0], curve(g, v), c[1]], [d[0], curve(g, u), d[1]]], -1e4, as.stuff, as.face, as.course); }
    });
  };

  /** How high its top is at each point: over what it stands on, one line and no ragged one. */
  const crown = (p: P2[], H: number, side: number, closed: boolean): number[] => {
    const raw = p.map((q, i) => { const a = p[i ? i - 1 : closed ? p.length - 1 : 0], b = p[(i + 1) % p.length] ?? q, dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, g = [-side, 0, side].map((o) => plot.ground(q[0] - (dz / l) * o, q[1] + (dx / l) * o)); return Math.max((g[0] + g[1] + g[2]) / 3 + H, Math.max(...g) + 1.3); });
    return raw.map((_, i) => { let s = 0, w = 0; for (let k = -3; k <= 3; k++) { const j = closed ? (i + k + p.length) % p.length : i + k; if (raw[j] === undefined || Math.hypot(p[j][0] - p[i][0], p[j][1] - p[i][1]) > 22) continue; s += raw[j]; w++; } return s / w; });
  };
  /** A line that is a wall's middle. */
  const along = (line: P2[], closed: boolean, H: number, t: number): void => {
    const p: P2[] = [];
    for (let i = 0; i < line.length - (closed ? 0 : 1); i++) { const a = line[i], b = line[(i + 1) % line.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(L / 8)); for (let j = 0; j < k; j++) p.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]); }
    if (!closed) p.push(line[line.length - 1]);
    const m = p.length, y = crown(p, H, t + 1.4, closed), off = p.map((q, i): P2 => {
      const a = p[i - 1] ?? (closed ? p[m - 1] : null), b = p[i + 1] ?? (closed ? p[0] : null), e = (u: P2, v: P2): P2 => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1; return [-(v[1] - u[1]) / l, (v[0] - u[0]) / l]; }, n0 = a ? e(a, q) : e(q, b!), n1 = b ? e(q, b) : n0, k = Math.max(0.35, 1 + n0[0] * n1[0] + n0[1] * n1[1]);
      return [((n0[0] + n1[0]) / k) * t, ((n0[1] + n1[1]) / k) * t];
    }), faces: Face[] = [];
    for (let i = 0; i < m - (closed ? 0 : 1); i++) {
      const j = (i + 1) % m, dx = p[j][0] - p[i][0], dz = p[j][1] - p[i][1], l = Math.hypot(dx, dz) || 1, N: P2 = [-dz / l, dx / l], out = (p[i][0] - mx) * N[0] + (p[i][1] - mz) * N[1] > 0 ? 1 : -1, s = (k: number, o: number): P2 => [p[k][0] + off[k][0] * o, p[k][1] + off[k][1] * o];
      if (!to(...p[i])) continue;
      for (const o of [1, -1]) faces.push({ a: s(i, o), b: s(j, o), ya: y[i], yb: y[j], out: [N[0] * o, N[1] * o], teeth: o === out || cc === 'CN' });
      const q = [s(i, 1), s(j, 1), s(j, -1), s(i, -1)];
      shown([0, 1, 0], [[q[0][0], y[i], q[0][1]], [q[1][0], y[j], q[1][1]], [q[2][0], y[j], q[2][1]], [q[3][0], y[i], q[3][1]]], -1e4, as.stuff, as.cap, 0);
    }
    if (!closed) for (const [i, k] of [[0, 1], [m - 1, m - 2]]) { const d: P2 = [p[i][0] - p[k][0], p[i][1] - p[k][1]], l = Math.hypot(...d) || 1; faces.push({ a: [p[i][0] + off[i][0], p[i][1] + off[i][1]], b: [p[i][0] - off[i][0], p[i][1] - off[i][1]], ya: y[i], yb: y[i], out: [d[0] / l, d[1] / l], teeth: false }); }
    wall(faces);
  };
  for (const s of mine) {
    const H = Number(s.props.height) > 1.5 ? Number(s.props.height) : HIGHER.find(([r]) => r.test(String(s.props['@name'] ?? '')))?.[1] ?? high, t = Math.min(broad, H * 0.45) / 2;
    if (s.kind === 2) { for (const p of s.p) { const q = points(p, false); if (q.length > 1) { const shut = q.length > 3 && Math.hypot(q[0][0] - q[q.length - 1][0], q[0][1] - q[q.length - 1][1]) < 0.4; along(shut ? q.slice(0, -1) : q, shut, H, t); } } continue; }
    // (the outline of all that they shut in: the wall runs along it)
    if (circuit(s)) { for (const p of s.p) { const q = points(p, true); if (q.length > 2) along(q, true, H, t); } continue; }
    solid(s, H);
  }
  for (const s of plot.map.bastion ?? []) if (to(s.p[0][0], s.p[0][1])) solid(s, Math.max(high + 2.4, Number(s.props.height) || 0), true);

  /** The outline of the wall itself, with its towers. */
  function solid(s: Shape, H: number, alone = false): void {
    const faces: Face[] = [], rings = s.p.map((p) => points(p, true)).filter((q) => q.length > 2).map((q) => q.flatMap((a, i): P2[] => { const b = q[(i + 1) % q.length], k = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10)); return Array.from({ length: k }, (_, j): P2 => [a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]); })), flat: number[] = [], tops: number[] = [], holes: number[] = [];
    rings.forEach((p, k) => {
      const own = crown(p, H, 0, true), most = Math.max(...own), y = alone ? own.map(() => most) : own, way = (turn(p.flat()) > 0) === (k === 0) ? 1 : -1;
      if (k) holes.push(flat.length / 2);
      p.forEach((q, i) => { flat.push(...q); tops.push(y[i]); });
      p.forEach((a, i) => { const j = (i + 1) % p.length, b = p[j], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, out: P2 = [((b[1] - a[1]) / l) * way, (-(b[0] - a[0]) / l) * way]; faces.push({ a, b, ya: y[i], yb: y[j], out, teeth: alone || (a[0] - mx) * out[0] + (a[1] - mz) * out[1] > 0 || cc === 'CN' }); });
    });
    wall(faces);
    const at = (i: number): number[] => [flat[i * 2], tops[i], flat[i * 2 + 1]];
    for (const [a, b, c] of cut(flat, holes, true)) if (to(flat[a * 2], flat[a * 2 + 1])) shown([0, 1, 0], [at(a), at(a), at(b), at(c)], -1e4, as.stuff, as.cap, 0);
  }
}
