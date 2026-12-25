// CHURCHES FACED WITH MARBLE: white from Carrara, and laid into it in frames or in stripes the dark green of Prato or black stone. Hardly thirty stand in the
// world, all but a few of them between Genoa and Orvieto, and every one of them is the picture its town is known by. No map tells it: Florence's dome
// stood on a drum of bare plaster.
import { ACCENT, IRON, TRIM, type Mesh, type Pt } from './houses-mesh';
import type { Edge, House } from './houses-raise';

/** `framed`: oblongs one beside another over bands; `striped`: a dark course to every light one or two; `plain`: no more than thin lines. */
export type Marble = 'framed' | 'striped' | 'plain';
const GREEN = [0.055, 0.088, 0.068], BLACK = [0.06, 0.066, 0.064];
/** latitude, longitude, how far round it in metres, how it is laid, how high a course is, of what */
const FACED: readonly (readonly [number, number, number, Marble, number, readonly number[]])[] = [
  [43.7731, 11.2564, 112, 'framed', 0, GREEN], [43.3177, 11.329, 62, 'striped', 1.35, BLACK], [42.717, 12.1133, 60, 'striped', 0.9, BLACK], [43.7232, 10.3959, 130, 'plain', 0, BLACK],
  [43.882, 11.0977, 45, 'striped', 1.6, GREEN], [43.9334, 10.9177, 45, 'striped', 1.3, GREEN], [44.4077, 8.9313, 50, 'striped', 1.1, BLACK], [43.8406, 10.5059, 45, 'plain', 0, GREEN],
];

/** Tells the churches that are faced so, and lets them be white. */
export function marbled(all: House[], lat: number, lon: number): void {
  const k = 111195 * Math.cos((lat * Math.PI) / 180);
  for (const [a, b, r, how, course, dark] of FACED) {
    const x = (b - lon) * k, z = (lat - a) * 111195;
    if (Math.abs(x) > 3000 || Math.abs(z) > 3000) continue;
    for (const h of all) if (h.use === 'church' && Math.hypot(h.x - x, h.z - z) < r) {
      h.marble = { how, course };
      h.towered = true;
      const f = h.facts;
      f[0] = 0.62; f[1] = 0.6; f[2] = 0.545; f[3] = 19; f[8] = 0.66; f[9] = 0.63; f[10] = 0.57; f[16] = dark[0]; f[17] = dark[1]; f[18] = dark[2];
    }
  }
}

/** Its inlay on one wall, from `y0` up to `y1`, and higher under a gable (`top`). The windows are cut here too, so that a frame never runs through one. */
export function inlaid(M: Mesh, h: House, e: Edge, y0: number, y1: number, top: (u: number) => number, front: boolean): void {
  const { how, course } = h.marble!, L = e.L, H = y1 - y0, fine = h.far === 0, o = 0.025;
  if (L < 0.5 || H < 0.8 || h.far > 1) return;
  const at = (u: number, out: number): Pt => [e.x + e.dx * u - e.dz * out, e.z + e.dz * u + e.dx * out];
  const strip = (u0: number, u1: number, v0: number, v1: number, kind = ACCENT, out = o): void => { if (u1 - u0 < 0.05 || v1 - v0 < 0.03) return; const a = at(u0, out), b = at(u1, out); M.upright(a[0], a[1], b[0], b[1], v0, v1, v1, kind); };
  const frame = (u0: number, u1: number, v0: number, v1: number, w: number): void => { strip(u0, u1, v0, v0 + w); strip(u0, u1, v1 - w, v1); strip(u0, u0 + w, v0 + w, v1 - w); strip(u1 - w, u1, v0 + w, v1 - w); };
  /** between which two points of the wall there is wall at this height: a gable grows narrower */
  const reach = (v: number): [number, number] => { let a = 0, b = L; if (v > y1) { const n = 40; while (a < L && top(a) < v) a += L / n; while (b > a && top(b) < v) b -= L / n; } return [a, b]; };
  const peak = Math.max(y1, top(L / 2)), dome = h.roof === 'dome', drum = dome && L > 7 && H > 5, R = drum ? Math.min(2.7, H * 0.24, L * 0.17) : 0, eye = y1 - Math.min(H * 0.5, R * 1.32 + 2.6);
  if (how === 'striped') {
    for (let v = y0 + course; v < peak - 0.3; v += course * 2) { const [a, b] = reach(v + course); strip(a, b, v, v + course); }
  } else {
    // ---- storeys, a moulding and a dark band at each; and in each a row of oblongs
    const n = Math.max(1, Math.round(H / (how === 'framed' ? 6.4 : 5))), S = H / n, m = Math.max(1, Math.round(L / (dome ? 3.3 : 2.9))), W = L / m, w = Math.min(0.24, W * 0.08);
    for (let s = 0; s < n; s++) {
      const v0 = y0 + S * s, v1 = v0 + S;
      strip(0, L, v1 - 0.95, v1 - 0.6);
      if (L > 1.2) M.ledge(at(0, 0), at(L, 0), v1 - 0.5, v1 - 0.12, s + 1 === n ? 0.32 : 0.2);
      if (how === 'plain' || front) continue;
      for (let i = 0; i < m; i++) {
        const u0 = W * i + 0.16, u1 = W * (i + 1) - 0.16, lo = v0 + 0.3, hi = v1 - 1.15;
        if (u1 - u0 < 0.7 || hi - lo < 0.9) continue;
        if (R && Math.abs((u0 + u1) / 2 - L / 2) < R * 1.35 + (u1 - u0) / 2 && hi > eye - R * 1.35 && lo < eye + R * 1.35) continue;
        frame(u0, u1, lo, hi, w);
        if (fine && u1 - u0 > 1.7 && hi - lo > 2.6) frame(u0 + w * 2.4, u1 - w * 2.4, lo + w * 2.4, hi - w * 2.4, w * 0.45);
      }
    }
    if (peak > y1 + 1) for (let v = y1 + 0.8; v < peak - 0.6; v += 2.2) { const [a, b] = reach(v + 0.4); strip(a + 0.3, b - 0.3, v, v + 0.4); }
  }
  // ---- a round window in the drum, else tall pointed ones
  if (R) {
    const n = fine ? 28 : 16, mid = L / 2, ring = (r0: number, r1: number, out: number, kind: number): void => {
      for (let i = 0; i < n; i++) {
        const p = (r: number, k: number): [number, number, number] => { const t = (k * 2 * Math.PI) / n, q = at(mid + r * Math.cos(t), out); return [q[0], eye + r * Math.sin(t), q[1]]; };
        M.flat4([p(r0, i), p(r1, i), p(r1, i + 1), p(r0, i + 1)], -e.dz, 0, e.dx, kind);
      }
    };
    ring(0, R * 0.8, 0.03, IRON); ring(R * 0.8, R * 0.94, 0.17, TRIM); ring(R * 0.94, R * 1.08, 0.06, ACCENT); ring(R * 1.08, R * 1.22, 0.11, TRIM); ring(R * 1.22, R * 1.32, 0.05, ACCENT);
  }
}
