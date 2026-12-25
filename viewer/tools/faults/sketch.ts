// A quick drawing of a find, made without a graphics card: plain shaded shapes, each kind of thing in its own color, and a ring where the
// fault is. Enough to see whether a find is true, in a second or so instead of a minute.
import type { App } from '../../src/app';
import type { Fault } from './index';
import type { Soup } from './soup';

const W = 720, H = 480;
type V = [number, number, number];

export function sketch(a: App, soup: Soup, f: Fault, floor: (x: number, z: number) => number, shown: (x: number, z: number) => number, top: (x: number, z: number) => number | null, cam?: { at: V; to: V; fov?: number }): string {
  const [fx, fy, fz] = f.at, far = Math.max(6, Math.min(45, f.size * 1.5 + 5));
  let eye: V = cam?.at ?? [fx + far, fy + 2, fz];
  if (!cam) {
    let best = 1e9;
    const high = fy - floor(fx, fz) > 8;
    for (const d of high ? [far * 1.5, far * 2.5, 40, 70] : [far, far * 1.6, far * 0.6]) for (let k = 0; k < 24; k++) {
      const x = fx + Math.cos(k * 0.2618) * d, z = fz + Math.sin(k * 0.2618) * d, low = Math.max(floor(x, z), top(x, z) ?? -1e9) + 1.7;
      for (const y of high ? [low, fy + 2] : [low]) { // (what is high up is looked at from the air if it can't be seen from the street)
        if (y < low || (a.street.plan?.solid(x, z) && a.street.plan.top(x, z) > y - 1)) continue;
        let shut = 0;
        for (let j = 0; j < 40; j++) { const q = j / 44, px = x + (fx - x) * q, py = y + (fy + 0.5 - y) * q, pz = z + (fz - z) * q; if (soup.touching(px, py, pz, 0.28) >= 0 || floor(px, pz) > py) shut++; }
        const s = shut * 5 + Math.abs(d - far) * 0.3 + (y > low + 1 ? 6 : 0);
        if (s < best) { best = s; eye = [x, y, z]; }
      }
    }
  }
  const to: V = cam?.to ?? [fx, fy + Math.min(2, f.size * 0.3), fz], sub = (p: V, q: V): V => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], cross = (p: V, q: V): V => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], one = (p: V): V => { const l = Math.hypot(...p) || 1; return [p[0] / l, p[1] / l, p[2] / l]; };
  const n = one(sub(to, eye)), r = one(cross(n, [0, 1, 0])), u = cross(r, n), zoom = H / 2 / Math.tan(((cam?.fov ?? 55) * Math.PI) / 360), px = new Uint8ClampedArray(W * H * 4), deep = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) px.set([205, 220, 235, 255], i * 4);
  const see = (x: number, y: number, z: number): V => { const d: V = [x - eye[0], y - eye[1], z - eye[2]]; return [d[0] * r[0] + d[1] * r[1] + d[2] * r[2], d[0] * u[0] + d[1] * u[1] + d[2] * u[2], d[0] * n[0] + d[1] * n[1] + d[2] * n[2]]; };
  const flat = (A: V, B: V, C: V, col: V): void => { // three corners as seen, all before the eye
    const ax = W / 2 + (A[0] / A[2]) * zoom, ay = H / 2 - (A[1] / A[2]) * zoom, bx = W / 2 + (B[0] / B[2]) * zoom, by = H / 2 - (B[1] / B[2]) * zoom, cx = W / 2 + (C[0] / C[2]) * zoom, cy = H / 2 - (C[1] / C[2]) * zoom, D = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(D) < 1e-6) return;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const v = ((x + 0.5 - ax) * (cy - ay) - (cx - ax) * (y + 0.5 - ay)) / D, w = ((bx - ax) * (y + 0.5 - ay) - (x + 0.5 - ax) * (by - ay)) / D;
      if (v < 0 || w < 0 || v + w > 1) continue;
      const q = (1 - v - w) / A[2] + v / B[2] + w / C[2], i = y * W + x;
      if (q <= deep[i]) continue;
      deep[i] = q; const fog = Math.min(0.7, 1 / q / 250); px[i * 4] = col[0] * (1 - fog) + 205 * fog; px[i * 4 + 1] = col[1] * (1 - fog) + 220 * fog; px[i * 4 + 2] = col[2] * (1 - fog) + 235 * fog;
    }
  };
  const NEAR = 0.15, tri = (A: V, B: V, C: V, col: V): void => {
    const e = one(cross(sub(B, A), sub(C, A))), light = 0.55 + 0.45 * Math.abs(e[0] * 0.48 + e[1] * 0.8 + e[2] * 0.36), c: V = [col[0] * light, col[1] * light, col[2] * light], S = [see(...A), see(...B), see(...C)], out: V[] = [];
    if (S.every((q) => q[2] < NEAR)) return;
    for (let i = 0; i < 3; i++) { const p = S[i], q = S[(i + 1) % 3]; if (p[2] >= NEAR) out.push(p); if (p[2] >= NEAR !== q[2] >= NEAR) { const k = (NEAR - p[2]) / (q[2] - p[2]); out.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, NEAR]); } }
    for (let i = 1; i + 1 < out.length; i++) flat(out[0], out[i], out[i + 1], c);
  };
  const box = (x: number, y: number, z: number, w: number, h: number, l: number, yaw: number, col: V): void => {
    const s = Math.sin(yaw), c = Math.cos(yaw), at = (i: number, j: number, k: number): V => [x + s * l * k + c * w * i, y + h * j, z + c * l * k - s * w * i], P = [at(-0.5, 0, -0.5), at(0.5, 0, -0.5), at(0.5, 0, 0.5), at(-0.5, 0, 0.5), at(-0.5, 1, -0.5), at(0.5, 1, -0.5), at(0.5, 1, 0.5), at(-0.5, 1, 0.5)];
    for (const [i, j, k, m] of [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]]) { tri(P[i], P[j], P[k], col); tri(P[i], P[k], P[m], col); }
  };
  const R = 130, near = (x: number, z: number, d = R): boolean => Math.abs(x - eye[0]) < d && Math.abs(z - eye[2]) < d;
  // the land, coarser further off, and still water
  for (const [step, from, till] of [[1, 0, 40], [4, 40, R]]) for (let i = Math.floor((eye[0] - till) / step); i * step < eye[0] + till; i++) for (let j = Math.floor((eye[2] - till) / step); j * step < eye[2] + till; j++) {
    const x = i * step, z = j * step; if (from && near(x + step / 2, z + step / 2, from - 0.1)) continue;
    const at = (p: number, q: number): V => [p, shown(p, q), q], A = at(x, z), B = at(x + step, z), C = at(x + step, z + step), D = at(x, z + step), k = a.terrain.classAt(x + step / 2, z + step / 2), col: V = k === 3 ? [105, 105, 110] : k === 4 || k === 12 ? [170, 160, 150] : k === 7 || k === 15 ? [186, 170, 128] : k === 6 ? [150, 130, 115] : [125, 155, 95];
    tri(A, B, C, col); tri(A, C, D, col);
    const w = top(x + step / 2, z + step / 2);
    if (w !== null) { tri([x, w, z], [x + step, w, z], [x + step, w, z + step], [70, 120, 190]); tri([x, w, z], [x + step, w, z + step], [x, w, z + step], [70, 120, 190]); }
  }
  for (const m of a.paving.group.children as unknown as { geometry: { attributes: Record<string, { array: ArrayLike<number> }>; index: { array: ArrayLike<number> } } }[]) {
    const G = m.geometry.attributes, P = G.position.array, ix = m.geometry.index.array, col: V = G.who ? [80, 80, 88] : G.kerbA ? [205, 195, 175] : G.tint ? [215, 185, 160] : [240, 240, 240];
    if (!G.who && !G.kerbA && !G.tint) continue;
    for (let t = 0; t < ix.length; t += 3) { const p = ix[t] * 3, q = ix[t + 1] * 3, s = ix[t + 2] * 3; if (near(P[p], P[p + 2])) tri([P[p], P[p + 1], P[p + 2]], [P[q], P[q + 1], P[q + 2]], [P[s], P[s + 1], P[s + 2]], col); }
  }
  const P = soup.P;
  for (let t = 0; t < soup.n; t++) { const o = t * 9; if (near(P[o], P[o + 2])) tri([P[o], P[o + 1], P[o + 2]], [P[o + 3], P[o + 4], P[o + 5]], [P[o + 6], P[o + 7], P[o + 8]], f.of?.has(t) ? [255, 70, 200] : soup.whose[t] < 0 ? [225, 190, 120] : [200, 198, 200]); }
  const T = a.trees.data;
  for (let i = 0; T && i < T.length; i += 12) if (near(T[i], T[i + 2])) { const h = T[i + 3], c = Math.abs(T[i + 4]), x = T[i], y = T[i + 1], z = T[i + 2]; if (h < 0.8) continue; box(x, y, z, 0.05 + h * 0.02, h * 0.6, 0.05 + h * 0.02, 0, [110, 75, 50]); // (its crown as a cage, so that what stands behind it is still seen)
    for (let k = 0; k < 10; k++) { const p = k * 0.6283, s = Math.sin(p) * c, q = Math.cos(p) * c; tri([x + s, y + h * 0.6, z + q], [x + s * 0.9, y + h * 0.66, z + q * 0.9], [x, y + h, z], [70, 130, 60]); } }
  for (const c of a.street.parked) if (near(c.x, c.z)) box(c.x, c.y, c.z, 1.8, 1.4, 4.3, c.yaw, [190, 60, 60]);
  for (const p of a.street.about) if (near(p.x, p.z)) box(p.x, p.y, p.z, 0.45, 1.7, 0.3, p.yaw, [250, 150, 40]);
  for (const q of a.life?.roll ?? []) if (near(q.at[0], q.at[2])) box(...q.at, 0.3, 0.5, 0.6, 0, [250, 240, 60]);
  if (/^(person|animal)/.test(f.kind)) box(fx, fy, fz, 0.5, 1.7, 0.35, 0, [255, 70, 200]);
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d')!, s = see(fx, fy + 0.2, fz);
  g.putImageData(new ImageData(px, W, H), 0, 0);
  if (!cam) { g.strokeStyle = '#f0f'; g.lineWidth = 2; g.beginPath(); g.arc(W / 2 + (s[0] / s[2]) * zoom, H / 2 - (s[1] / s[2]) * zoom, 26, 0, 7); g.stroke(); }
  g.fillStyle = '#000b'; g.fillRect(0, 0, W, 34); g.fillStyle = '#fff'; g.font = '12px sans-serif'; g.fillText(`${f.kind} [${f.at.map((v) => v.toFixed(0)).join(', ')}], ${f.from} m from a first view`, 6, 14); g.fillText(f.what.slice(0, 125), 6, 29);
  return canvas.toDataURL('image/jpeg', 0.86);
}
