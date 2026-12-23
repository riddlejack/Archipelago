// FALLS OF A DRAFT: where a stream of the map comes to a brink its water is let go, a strip at a time: thrown out by the speed it had, drawn down,
// slid along whatever rock it meets and thrown out again where that drops away (photocopy/falls.py has the same with its reasons). What falls.ts
// draws is the sheet of those paths, with the seconds since the lip at each point.
import type { FallsDoc } from '../falls';
import { dice, type Plot } from './plot';

export interface Stream { p: Float64Array; w: number; /** a river, and no mere stream */ big: boolean }
export interface Named { x: number; z: number; name: string | null }
interface Fall { verts: number[]; tris: number[]; name: string | null; foot: number[]; way: number[]; high: number; wide: number }
interface Drop { lip: number[]; foot: number[]; high: number; big: boolean; ring: number }

const MOST = 24, NEAR = 505, STEP = 0.5;
const mid = (v: number[]): number => { const s = [...v].sort((a, b) => a - b), n = s.length; return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : 0; };
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
/** Each one the weighted mean of its neighbours, `s` places round. */
function soft(v: number[], s: number): number[] {
  const r = Math.ceil(s * 3);
  if (s < 0.2) return v;
  return v.map((_, i) => { let a = 0, b = 0; for (let k = -r; k <= r; k++) { const f = Math.exp((-k * k) / (2 * s * s)); a += f * v[clamp(i + k, 0, v.length - 1)]; b += f; } return a / b; });
}
/** A value of `v` at a place between its numbers. */
const read = (v: ArrayLike<number>, at: number): number => { const i = clamp(Math.floor(at), 0, v.length - 2), t = clamp(at - i, 0, 1); return v[i] * (1 - t) + v[i + 1] * t; };

/** Where a stream comes down as good as sheer. */
function drops(plot: Plot, lines: Stream[], named: Named[]): Drop[] {
  const out: Drop[] = [];
  for (const { p, big } of lines) for (const ring of [0, 1]) {
    const ds = ring ? 4 : 1, look = ring ? 5 : 7, far = plot.lands[1].half - 24;
    let run: [number, number, number][] = [], left = 0;
    const tell = (): void => {
      const h = run, n = h.length - look;
      run = [];
      if (n < 6) return;
      if (h[h.length - 1][2] > h[0][2] + 5) h.reverse(); // (drawn the wrong way)
      const fall = Array.from({ length: n }, (_, i) => (h[i][2] - h[i + look][2]) / (look * ds)), known = fall.map((_, i) => named.some((q) => Math.hypot(q.x - h[i][0], q.z - h[i][1]) < 70)), wide = Math.round(5 / ds);
      const steep = fall.map((v, i) => v > (known[i] ? 0.3 : 0.7));
      for (let i = 0; i < n; i++) if (!steep[i]) { let j = i; while (j < n && !steep[j]) j++; if (i && j < n && j - i <= wide * 2) steep.fill(true, i, j); i = j; } // a ledge on its way
      for (let i = 0; i < n; i++) {
        if (!steep[i]) continue;
        let j = i, sheer = false, said = false;
        while (j < n && steep[j]) { sheer ||= fall[j] > (known[j] ? 0.55 : 1) * (ring ? 0.75 : 1); said ||= known[j]; j++; }
        const b = Math.min(j - 1 + look, h.length - 1), top = Math.max(...h.slice(i, i + 3).map((q) => q[2])), foot = Math.min(...h.slice(Math.max(i, b - 3), b + 1).map((q) => q[2]));
        if (sheer && top - foot >= (said ? 4 : 8) * (ring ? 2.5 : 1)) out.push({ lip: h[i], foot: h[b], high: top - foot, big, ring });
        i = j;
      }
    };
    for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], L = Math.hypot(dx, dz);
      let s = left;
      for (; s < L; s += ds) {
        const x = p[i] + (dx * s) / L, z = p[i + 1] + (dz * s) / L, m = Math.max(Math.abs(x), Math.abs(z));
        if (ring ? m > NEAR && m < far : m < NEAR) run.push([x, z, plot.ground(x, z)]); else tell();
      }
      left = s - L;
    }
    tell();
  }
  const kept: Drop[] = [];
  for (const t of out.sort((a, b) => b.high - a.high)) if (kept.length < MOST && kept.every((q) => Math.hypot((t.lip[0] + t.foot[0] - q.lip[0] - q.foot[0]) / 2, (t.lip[1] + t.foot[1] - q.lip[1] - q.foot[1]) / 2) > 12 + 0.2 * q.high)) kept.push(t);
  return kept;
}

function sheet(plot: Plot, { lip, foot, high, big, ring }: Drop, broad: (x: number, z: number, nx: number, nz: number) => number): Fall | null {
  // straight down the hill, as the slope about it lies; the mapped line only says where
  const cell = plot.lands[ring].cell, mx = (lip[0] + foot[0]) / 2, mz = (lip[1] + foot[1]) / 2, reach = Math.max(4 * cell, 6);
  let gx = 0, gz = 0;
  for (let a = -4; a <= 4; a++) for (const s of [-1, 1]) { gx += s * plot.ground(mx + s * reach, mz + (a / 4) * reach); gz += s * plot.ground(mx + (a / 4) * reach, mz + s * reach); }
  const dx = foot[0] - lip[0], dz = foot[1] - lip[1], g = Math.hypot(gx, gz) || 1e-6, d = Math.hypot(dx, dz) || 1e-6;
  let wx = -gx / g + (0.35 * dx) / d, wz = -gz / g + (0.35 * dz) / d;
  const l = Math.hypot(wx, wz) || 1e-6;
  wx /= l; wz /= l;
  const nx = -wz, nz = wx, over = Math.max(...[4, 10, 18].map((b) => broad(lip[0] - wx * b, lip[1] - wz * b, nx, nz))), under = Math.max(...[12, 25, 40].map((b) => broad(foot[0] + wx * b, foot[1] + wz * b, nx, nz)));
  const wide = over || under ? clamp(Math.max(over, 0.45 * under), 2, 160) : (big ? 6.5 : 3) * (1 + Math.min(high, 160) / 120);
  const cols = clamp(Math.round(wide / (ring ? 3 : 1.2)), 3, 40) + 1, gap = wide / (cols - 1), c = Array.from({ length: cols }, (_, i) => -wide / 2 + i * gap);
  const s0 = -18 - 2 * cell, m = Math.ceil((Math.max(dx * wx + dz * wz, 0) + 30 + 2 * cell - s0) / STEP), along = (s: number): number => (s - s0) / STEP, off = ring ? 2 : 0.9;
  const H = c.map((q) => Float32Array.from({ length: m }, (_, j) => plot.ground(lip[0] + nx * q + wx * (s0 + j * STEP), lip[1] + nz * q + wz * (s0 + j * STEP))));
  // each strip's own lip: where it first turns steep, near where the middle one does
  const k = Math.round((ring ? 8 : 3) / STEP), at0 = Math.round(along(0)), low = Math.min(...H.map((h) => h[at0])) - 0.35 * high;
  const edge = H.map((h) => { let best = -1; for (let j = 0; j + k < m; j++) if ((h[j] - h[j + k]) / (k * STEP) > (ring ? 0.5 : 0.75) && h[j] > low) { if (!ring) return j; if (best < 0 || Math.abs(j - at0) < Math.abs(best - at0)) best = j; } return best; });
  if (edge.filter((e) => e >= 0).length < Math.max(2, 0.4 * cols)) return null;
  for (let i = 0; i < cols; i++) if (edge[i] < 0) { let b = -1; for (let j = 0; j < cols; j++) if (edge[j] >= 0 && (b < 0 || Math.abs(j - i) < Math.abs(b - i))) b = j; edge[i] = edge[b]; }
  const cut = edge.map((_, i) => clamp(Math.round(mid([edge[Math.max(0, i - 1)], edge[i], edge[Math.min(cols - 1, i + 1)]])), 2, m - 4)), brim = H.map((h, i) => h[cut[i] - 1]);
  const level = [...brim].sort((a, b) => a - b)[Math.floor(0.3 * (cols - 1))] + 0.25, wet = brim.map((v) => v < level + (ring ? 3 : 0.9));
  if (wet.filter(Boolean).length < 2) return null;
  const of = (v: number[]): number[] => v.filter((_, i) => wet[i]), crest = mid(of(brim)), bottom = Math.max(mid(of(H.map((h, i) => { let y = Infinity; for (let j = cut[i]; j < m; j++) y = Math.min(y, h[j]); return y; }))), crest - high * 1.35), drop = crest - bottom;
  if (drop < 2.5) return null;

  // let it go. Water comes to a brink in one smooth line, however the survey's cells step along it
  const lot = (i: number, w: string): number => dice(Math.round(lip[0] + plot.frame.corner[0]), Math.round(lip[1] + plot.frame.corner[1]), i, w), r = Math.ceil(1.2 / gap);
  const S = soft(cut.map((_, i) => { let v = -Infinity; for (let j = -r; j <= r; j++) v = Math.max(v, s0 + (cut[clamp(i + j, 0, cols - 1)] - 1) * STEP); return v; }), 2.5 / gap), start = [...S], Y = brim.map((b) => Math.max(Math.min(b, level), b - 0.1) + 0.12);
  const rush = soft(cut.map((_, i) => 0.6 + 0.8 * lot(i, 'fast')), Math.max(1, 2 / gap)), V: number[][] = [], dt = 0.04;
  for (let i = 0; i < cols; i++) {
    let s = S[i], y = Y[i], vs = (1.6 + 0.25 * Math.sqrt(Math.min(wide, 40))) * rush[i], vy = 0, t = 0, air = 0;
    const path: number[][] = [[s, y, 0, 0]], h = H[i], end = s0 + (m - 1) * STEP;
    for (let q = 0; q < 700; q++) {
      vy -= 9.81 * dt * (1 - Math.min(Math.hypot(vs, vy) / 30, 1) ** 2); vs *= 1 - 0.25 * dt;
      s += vs * dt; y += vy * dt; t += dt;
      const clear = clamp((s - start[i]) / 4, 0.1, 1) * off, rock = read(h, along(s)) + clear, hit = y < rock;
      if (hit) { const a = clamp(read(h, along(s + 0.5)) + clear - rock, -4, 0.3) / 0.5, fast = Math.hypot(vs, vy) * (1 - 0.7 * dt), L = Math.hypot(1, a); vs = Math.max(fast / L, 1.2); vy = (fast * a) / L; y = rock; }
      air = hit ? 0 : air + dt;
      path.push([s, y, t, clamp(air / 0.4, 0, 1)]);
      // it has come down once the ground runs level again
      if (y <= bottom + 0.25 || s >= end - 1 || (hit && y < bottom + 0.3 * drop && read(h, along(s)) - read(h, along(s + 5)) < 1.1)) break;
    }
    V.push(path.flat());
  }
  // a strip let go beside the hollow the water has worn would only run down its corner
  const past = V.map((p) => { let b = 0, n = Infinity; for (let j = 0; j < p.length; j += 4) { const e = Math.abs(p[j + 1] - (bottom + 0.3 * drop)); if (e < n) { n = e; b = p[j]; } } return b; }), usual = mid(of(past)), keep = [...wet];
  for (const order of [1, -1]) for (let i = order > 0 ? 0 : cols - 1; i >= 0 && i < cols && !(wet[i] && past[i] - usual <= Math.max(3, 0.07 * drop)); i += order) keep[i] = false;
  if (keep.filter(Boolean).length >= Math.max(2, 0.4 * wet.filter(Boolean).length)) keep.forEach((v, i) => { wet[i] = v; });

  const rows = clamp(Math.round(drop / (ring ? 4 : 1.2)), 8, 44) + 1, verts: number[] = [], shift = lot(0, 'weave') * 50, much = wet.filter(Boolean).length;
  const side = wet.map((v, i) => { if (!v) return 0; let a = 0, b = 0; while (wet[i - a - 1]) a++; while (wet[i + b + 1]) b++; return Math.min(a, b) / Math.max(1, much / 2); });
  const grid = V.map((p) => {
    const far = [0];
    for (let j = 4; j < p.length; j += 4) far.push(far[far.length - 1] + Math.hypot(p[j] - p[j - 4], p[j + 1] - p[j - 3]));
    const all = far[far.length - 1], line: number[][] = [];
    for (let q = 0, j = 0; q < rows; q++) { const w = all * (q / (rows - 1)) ** 1.35; while (j < far.length - 2 && far[j + 1] < w) j++; const f = clamp((w - far[j]) / (far[j + 1] - far[j] || 1), 0, 1); line.push([0, 1, 2, 3].map((a) => p[j * 4 + a] * (1 - f) + p[j * 4 + 4 + a] * f).concat(all ? w / all : 0)); }
    return line;
  });
  // real water drags what falls beside it along: the seconds are alike across it
  for (let q = 1; q < rows; q++) { const even = soft(grid.map((v) => v[q][2]), Math.max(1, 5 / gap)); grid.forEach((v, i) => { v[q][2] = Math.max(v[q - 1][2], 0.25 * v[q][2] + 0.75 * even[i]); }); }
  grid.forEach((line, i) => line.forEach(([s, y, t, a, f], q) => verts.push(lip[0] + nx * c[i] + wx * s, y - (q === rows - 1 ? Math.min(1.5, 0.05 * drop) : 0), lip[1] + nz * c[i] + wz * s, c[i] + shift, t, a, side[i], f)));
  const tris: number[] = [], air = of(grid.map((v) => v.reduce((a, q) => a + q[3], 0) / rows));
  for (let i = 0; i + 1 < cols; i++) if (wet[i] || wet[i + 1]) for (let q = 0; q + 1 < rows; q++) { const a = i * rows + q; tris.push(a, a + 1, a + rows, a + rows, a + 1, a + rows + 1); }
  const last = (j: number): number => mid(of(c.map((_, i) => verts[(i * rows + rows - 1) * 8 + j]))), y = last(1), tall = mid(of(c.map((_, i) => verts[i * rows * 8 + 1]))) - y;
  if (tall < (ring ? 8 : 2.5) || air.reduce((a, b) => a + b, 0) / air.length < 0.04) return null; // (a stream running quickly over boulders)
  return { verts, tris, name: null, foot: [last(0), y, last(2)].map((v) => +v.toFixed(2)), way: [+wx.toFixed(3), +wz.toFixed(3)], high: +tall.toFixed(1), wide: +((much / cols) * wide).toFixed(1) };
}

/** All of them, for water.ts. `broad`: how wide the water is that lies across a spot, 0 where there is none. */
export function falls(plot: Plot, lines: Stream[], named: Named[], broad: (x: number, z: number, nx: number, nz: number) => number, files: Record<string, unknown>): FallsDoc | null {
  const all = drops(plot, lines, named).flatMap((d) => sheet(plot, d, broad) ?? []), verts: number[] = [], tris: number[] = [];
  if (!all.length) return null;
  for (const f of all) {
    const n = verts.length / 8;
    for (const v of f.verts) verts.push(v);
    for (const t of f.tris) tris.push(t + n);
    let d = 60 + f.high;
    for (const q of named) { const e = Math.hypot(q.x - f.foot[0], q.z - f.foot[2]); if (e < d) { d = e; f.name = q.name; } }
  }
  files['w_falls.gzb'] = new Float32Array(verts); files['w_falls_i.gzb'] = new Uint32Array(tris);
  return { verts: 'w_falls.gzb', index: 'w_falls_i.gzb', each: all.map(({ name, foot, way, high, wide }) => ({ name, foot, way, high, wide, flow: 1 })) };
}
