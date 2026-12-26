// WHAT AGE AND CORNERS DO TO STONE. A model of one even color looks like plaster of Paris; a real church is dark under its cornices, in its corners and behind its buttresses,
// streaked below every ledge where rain runs off, green and brown at its foot, pale where the rain washes it. This is baked into the colors of the corners once, when a building is made:
// how much sky each spot sees, felt out in a coarse grid of what is solid, and streaks that hang from what stands out above. Big faces are cut up first so that shade has corners to live in.
import { METAL, PANE, SLATE, TILE, GOLD, type Work } from './work';

const hash = (x: number, z: number): number => { let h = (x * 374761393 + z * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const soft = (x: number, z: number): number => { const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };

/** `age` 0 new, 1 centuries of rain and soot. */
export function wear(w: Work, age = 0.6): void {
  const many = w.triangles, step = (w.fine === 2 ? 2.9 : w.fine ? 4.5 : 9) * (many > 120000 ? 1.35 : 1); split(w, step);
  const n = w.S.n, P = w.P.a, N = w.N.a, C = w.C.a, S = w.S.a, I = w.I.a, m = w.I.n; if (!n) return;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity; for (let i = 0; i < n * 3; i += 3) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); }
  // the grid: a bit for each cell some face goes through
  const span = Math.max(x1 - x0, z1 - z0, 8), h = Math.max(0.55, span / 150, (y1 - y0) / 130), nx = Math.ceil((x1 - x0) / h) + 3, ny = Math.ceil((y1 - y0) / h) + 3, nz = Math.ceil((z1 - z0) / h) + 3, G = new Uint8Array(nx * ny * nz), at = (x: number, y: number, z: number): number => Math.floor((x - x0) / h + 1) + nx * (Math.floor((y - y0) / h + 1) + ny * Math.floor((z - z0) / h + 1));
  for (let t = 0; t < m; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ab = Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]), ac = Math.hypot(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]); if (ab * ac < 0.02) continue; const p = Math.max(1, Math.ceil(ab / h)), q = Math.max(1, Math.ceil(ac / h)); for (let i = 0; i <= p; i++) for (let j = 0; j <= q; j++) { const u = i / p, v = j / q; if (u + v > 1.001) continue; G[at(P[a] + (P[b] - P[a]) * u + (P[c] - P[a]) * v, P[a + 1] + (P[b + 1] - P[a + 1]) * u + (P[c + 1] - P[a + 1]) * v, P[a + 2] + (P[b + 2] - P[a + 2]) * u + (P[c + 2] - P[a + 2]) * v)] = 1; } }
  // sixteen ways over the half round, each felt along five steps
  const dirs = new Float32Array(54); for (let i = 0; i < 18; i++) { const y = -0.12 + (1.1 * (i + 0.5)) / 18, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996; dirs[i * 3] = Math.cos(a) * r; dirs[i * 3 + 1] = y; dirs[i * 3 + 2] = Math.sin(a) * r; } const far = [1.7, 2.9, 4.6, 7.2, 11.5, 18];
  const size = 1 << Math.ceil(Math.log2(n * 1.6)), mask = size - 1, keys = new Float64Array(size).fill(-1), vals = new Float32Array(size), old = age * 0.55, tone = [0.93, 0.9, 0.84];
  for (let i = 0; i < n; i++) {
    const e = i * 3, x = P[e], y = P[e + 1], z = P[e + 2], a = N[e] / 127, b = N[e + 1] / 127, c = N[e + 2] / 127, o = at(x + a * h * 0.9, y + b * h * 0.9, z + c * h * 0.9), key = o * 27 + (Math.round(a * 1.2) + 1) * 9 + (Math.round(b * 1.2) + 1) * 3 + Math.round(c * 1.2) + 1; let slot = Math.imul(key % 4294967291, 2654435761) >>> 7 & mask; while (keys[slot] !== -1 && keys[slot] !== key) slot = (slot + 1) & mask; let s = vals[slot];
    if (keys[slot] === -1) { let open = 0, all = 0; const px = x + a * h * 1.1, py = y + b * h * 1.1, pz = z + c * h * 1.1; for (let q = 0; q < 54; q += 3) { const dx = dirs[q], dy = dirs[q + 1], dz = dirs[q + 2], d = dx * a + dy * b + dz * c; if (d < 0.08) continue; all += d; let free = 1; for (let g = 0; g < 6; g++) { const f = far[g], X = px + dx * f * h, Y = py + dy * f * h, Z = pz + dz * f * h; if (Y < y0 - 0.1) { free = f > 6 ? 0.55 : 0.4; break; } if (X < x0 - h || X >= x1 + h || Z < z0 - h || Z >= z1 + h || Y >= y1 + h) break; if (G[at(X, Y, Z)]) { free = f < 2 ? 0.1 : f < 5 ? 0.22 : f < 8 ? 0.4 : 0.6; break; } } open += d * free; } s = all ? open / all : 1; keys[slot] = key; vals[slot] = s; }
    const k = S[i], hard = k === PANE || k === GOLD; let v = 0.5 + 0.5 * Math.min(1, s * 1.12); if (hard) v = 0.75 + 0.25 * s;
    if (!hard && old) { const wall = Math.abs(b) < 0.4, u = x * c - z * a; if (wall && k !== METAL) { // streaks that hang down, a stained foot, washed heights
        const run = soft(u * 1.7 + 31, y * 0.09 + 7), run2 = soft(u * 0.45, y * 0.05 + 77); let under = 0; for (let j = 1; j <= 5; j++) if (G[at(x + a * h * 0.95, Math.min(y1, y + j * h * 1.1), z + c * h * 0.95)]) { under = 1 - j * 0.16; break; } v *= 1 - old * (0.3 * run * run + 0.16 * run2 + 0.22 * under); v *= 1 - old * 0.28 * Math.max(0, 1 - (y - y0) / 2.2) * (0.5 + soft(u, 3)); }
      else if (k === TILE || k === SLATE || k === METAL) v *= 1 - old * 0.3 * soft(x * 0.35, z * 0.35); else if (b > 0.5) v *= 1 - old * 0.45 * (0.4 + 0.6 * soft(x * 1.3, z * 1.3)); }
    const g = Math.sqrt(Math.max(0.05, v)), dirt = (1 - v) * 0.6; C[e] = C[e] * g * (1 - dirt * (1 - tone[0])); C[e + 1] = C[e + 1] * g * (1 - dirt * (1 - tone[1])); C[e + 2] = C[e + 2] * g * (1 - dirt * (1 - tone[2]));
  }
}
/** Cuts the long edges of big faces in half until none is longer than `far` (edges shared by corners stay shared). */
function split(w: Work, far: number): void {
  const lim = far * far; for (let turn = 0; turn < 6; turn++) {
    const m = w.I.n, P0 = w.P.a, I0 = w.I.a, out: number[] = [], kept = new Map<number, number>(); let hit = 0; const long = (a: number, b: number): number => { a *= 3; b *= 3; return (P0[a] - P0[b]) ** 2 + (P0[a + 1] - P0[b + 1]) ** 2 + (P0[a + 2] - P0[b + 2]) ** 2; }, half = (a: number, b: number): number => { const key = a < b ? a * 4194304 + b : b * 4194304 + a; let v = kept.get(key); if (v !== undefined) return v; v = w.halve(a, b); kept.set(key, v); return v; };
    const size = (a: number, b: number, c: number): number => { a *= 3; b *= 3; c *= 3; const ux = P0[b] - P0[a], uy = P0[b + 1] - P0[a + 1], uz = P0[b + 2] - P0[a + 2], vx = P0[c] - P0[a], vy = P0[c + 1] - P0[a + 1], vz = P0[c + 2] - P0[a + 2]; return (uy * vz - uz * vy) ** 2 / lim + (uz * vx - ux * vz) ** 2 / lim + (ux * vy - uy * vx) ** 2 / lim; };
    const old = I0.slice(0, m), S = w.S.a; w.I.n = 0; const put = (a: number, b: number, c: number): void => { out.push(a, b, c); };
    for (let t = 0; t < m; t += 3) { const a = old[t], b = old[t + 1], c = old[t + 2]; if (S[a] === PANE) { put(a, b, c); continue; } const x = long(a, b), y = long(b, c), z = long(c, a), q = Math.max(x, y, z); if (q <= lim || size(a, b, c) < lim * 0.045) { put(a, b, c); continue; } hit++; if (q === x) { const d = half(a, b); put(a, d, c); put(d, b, c); } else if (q === y) { const d = half(b, c); put(a, b, d); put(a, d, c); } else { const d = half(c, a); put(a, b, d); put(d, b, c); } }
    w.I.room(out.length); w.I.a.set(out); w.I.n = out.length; if (!hit) break;
  }
}
