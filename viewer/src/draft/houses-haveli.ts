// THE STREET FRONTS OF RAJASTHAN: Jaipur, Udaipur, Jaisalmer. Over the shops runs a shade of stone slabs (chajja), every window has a cusped head and a
// slab of its own over it, white lines are painted round every bay, and here and there a window stands out from the wall as a little house of its own
// (jharokha) under a curved roof. Until this, Italian cornices and iron scrolls stood there: the blind judge took the pink city for a town in Liguria.
import { BLANK, GILT, TRIM, WALL, type Mesh, type Pt } from './houses-mesh';
import { face } from './houses-fronts';
import { roll, type Edge, type Grid } from './houses-raise';

type V3 = [number, number, number];
export const HAVELI = /haveli$/;

/** The outline of a cusped arch, from the left springing over the middle to the right: `r` half its width, five foils, a cusp between every two. */
export function cusped(r: number, steps = 4): [number, number][] {
  const out: [number, number][] = [], n = 5 * steps;
  for (let i = 0; i <= n; i++) {
    const t = Math.PI * (1 - i / n), foil = Math.abs(Math.sin(5 * t)) ** 0.6, q = r * (0.8 + 0.19 * foil);
    out.push([i === 0 ? -r : i === n ? r : q * Math.cos(t), q * Math.sin(t)]);
  }
  return out;
}

/** `wide`, `tall`, `sill`: of the windows, as the page draws them with round heads. `from`, `span`: the part of the wall no neighbour hides. */
export function haveli(M: Mesh, e: Edge, from: number, span: number, g: Grid, n: number, wide: number, tall: number, sill: number, top: number, shops: boolean, room: number, seed: number, /** metres from where one arrives */ off: number): void {
  const close = off < 165;
  const nx = -e.dz, nz = e.dx, bw = span / n, L = e.L;
  const at = (u: number, o: number): Pt => [e.x + e.dx * u + nx * o, e.z + e.dz * u + nz * o], p3 = (u: number, y: number, o: number): V3 => { const [x, z] = at(u, o); return [x, y, z]; };
  const block = (u: number, half: number, out: number, y0: number, y1: number, kind = TRIM, under = false, o0 = 0): void => { const [x, z] = at(Math.min(L - half, Math.max(half, u)), o0 + out / 2); M.box(x, z, e.dx, e.dz, half, out / 2, y0, y1, kind, kind, under); };
  /** a slab that slopes away from the wall and throws the rain, and the shade, clear of it */
  const chajja = (a: number, b: number, y: number, out: number, fall: number, o0 = 0): void => {
    const s = Math.hypot(out, fall), up: V3 = [(nx * fall) / s, out / s, (nz * fall) / s], thick = 0.06;
    face(M, [p3(a, y, o0), p3(b, y, o0), p3(b, y - fall, o0 + out), p3(a, y - fall, o0 + out)], up, TRIM);
    face(M, [p3(a, y - thick, o0), p3(b, y - thick, o0), p3(b, y - fall - thick, o0 + out), p3(a, y - fall - thick, o0 + out)], [-up[0], -up[1], -up[2]], TRIM);
    face(M, [p3(a, y - fall - thick, o0 + out), p3(b, y - fall - thick, o0 + out), p3(b, y - fall, o0 + out), p3(a, y - fall, o0 + out)], [nx, 0, nz], TRIM);
    for (const [u, w] of [[a, -1], [b, 1]]) face(M, [p3(u, y - thick, o0), p3(u, y - fall - thick, o0 + out), p3(u, y - fall, o0 + out), p3(u, y, o0)], [e.dx * w, 0, e.dz * w], TRIM);
  };
  if (shops && g.floors > 0 && room > 0.9) chajja(0.02, L - 0.02, g.first + 0.12, Math.min(0.75, room - 0.3), 0.14);
  // the roof's own shade, and a cresting of small leaves over it
  if (top - g.first > 2 || g.floors < 1) chajja(0, L, top - 0.42, Math.min(0.55, Math.max(0.25, room - 0.4)), 0.12);
  if (close) for (let i = 0, m = Math.max(2, Math.round(L / 0.52)); i < m; i++) { const u = ((i + 0.5) * L) / m, w = (L / m) * 0.36; for (const o of [0, -0.12]) face(M, [p3(u - w, top, o), p3(u + w, top, o), p3(u + w, top + 0.2, o), p3(u, top + 0.42, o), p3(u - w, top + 0.2, o)], o ? [-nx, 0, -nz] : [nx, 0, nz], BLANK); }
  if (off > 210) return; // (from there on it is a white line and a shadow)
  const r = wide / 2, ring = cusped(r, close ? 3 : 1), jut = new Set<number>();
  // ---- the windows that stand out, one bay in three, on the first floor over the street
  if (close && g.floors > 0 && room > 1.0 && bw > 1.5 && roll(seed, 201) < 0.62) {
    const step = n < 4 ? n : 3, first = n < 3 ? 0 : n < 4 ? 1 : Math.floor(roll(seed, 202) * 3);
    for (let i = first; i < n; i += step) { jut.add(i); jharokha(from + (i + 0.5) * bw, Math.min(bw - 0.12, 2.1), g.first, Math.min(g.storey - 0.35, 2.75)); }
  }
  for (let k = 0; k < g.floors; k++) {
    const y0 = g.first + k * g.storey, y1 = Math.min(y0 + g.storey, top - 0.55);
    if (y1 - y0 < 1.9) break;
    if (k || !shops) M.ledge(at(0, 0), at(L, 0), y0 - 0.12, y0 + 0.02, 0.07);
    for (let i = 0; i < n; i++) {
      const u = from + (i + 0.5) * bw, foot = y0 + sill, head = foot + tall, spring = head - r;
      // lines of whitewash round the bay
      if (close) { const a = bw / 2 - 0.09, lo = y0 + 0.16, hi = y1 - 0.12; for (const s of [-1, 1]) block(u + s * a, 0.022, 0.012, lo, hi); block(u, a, 0.012, lo, lo + 0.045); block(u, a, 0.012, hi - 0.045, hi); }
      if (!k && jut.has(i)) continue;
      const high = Math.min(head + 0.16, y1 - 0.02), OUT = 0.055;
      for (let j = 0; j + 1 < ring.length; j++) { const [u0, h0] = ring[j], [u1, h1] = ring[j + 1]; if (u1 - u0 < 1e-4) continue; face(M, [p3(u + u0, spring + h0, OUT), p3(u + u1, spring + h1, OUT), p3(u + u1, high, OUT), p3(u + u0, high, OUT)], [nx, 0, nz], TRIM); }
      for (const s of [-1, 1]) block(u + s * (r + 0.05), 0.055, OUT, foot - 0.02, high);
      block(u, r + 0.17, 0.13, foot - 0.12, foot - 0.02);
      if (close && high + 0.12 < y1) chajja(u - r - 0.24, u + r + 0.24, high + 0.12, 0.34, 0.09);
    }
  }
  /** one of them: two stones to carry it, a parapet, three sides of windows, a shade and a roof bent like a bamboo hut's of Bengal */
  function jharokha(u: number, w: number, y: number, H: number): void {
    const deep = Math.min(0.72, room - 0.3), h = w / 2, wallAt = (a: Pt, b: Pt, bays: number): void => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); M.upright(a[0], a[1], b[0], b[1], y - 0.05, y + H, y + H, WALL, M.row(l, { ground: y - 0.05, first: y - 0.05, storey: H, floors: 1 }, bays, 0, -1, 0, 0, 0, a[0], a[1], dx / l, dz / l)); };
    const a = at(u - h, 0), b = at(u - h, deep), c = at(u + h, deep), d = at(u + h, 0);
    wallAt(a, b, 0); wallAt(b, c, w > 1.7 ? 2 : 1); wallAt(c, d, 0);
    M.level([[...a, ...b, ...c, ...d]], y - 0.05, TRIM, false);
    // (over a shop its corbels are flat, or they hang before the name)
    const d9 = shops ? 0.07 : 0.18; block(u, h * 0.86, deep * 0.78, y - 0.05 - d9, y - 0.05, TRIM, true); block(u, h * 0.66, deep * 0.5, y - 0.05 - 2 * d9, y - 0.05 - d9, TRIM, true); block(u, h * 0.4, deep * 0.24, y - 0.05 - 3 * d9, y - 0.05 - 2 * d9, TRIM, true);
    block(u, h + 0.05, deep + 0.05, y - 0.05, y + 0.06, TRIM, true);
    block(u, h + 0.03, 0.035, y + sill - 0.12, y + sill - 0.04, TRIM, true, deep);
    for (const s of w > 1.7 ? [-1, 0, 1] : [-1, 1]) block(u + s * (h - 0.05), 0.05, 0.05, y + 0.06, y + H, TRIM, false, deep);
    chajja(u - h - 0.22, u + h + 0.22, y + H + 0.02, deep + 0.3, 0.16);
    // the roof: a bow from side to side, its ends drawn down, and a finial of brass
    const N = 10, rise = Math.min(0.62, w * 0.3), bow = (t: number): number => y + H + 0.02 + rise * Math.cos((t * Math.PI) / 2) ** 0.8;
    for (let i = 0; i < N; i++) {
      const t0 = -1 + (2 * i) / N, t1 = -1 + (2 * (i + 1)) / N, u0 = u + t0 * (h + 0.06), u1 = u + t1 * (h + 0.06), q0 = bow(t0), q1 = bow(t1), l = Math.hypot(u1 - u0, q1 - q0), m: V3 = [(e.dx * (q0 - q1)) / l, (u1 - u0) / l, (e.dz * (q0 - q1)) / l];
      face(M, [p3(u0, q0, 0), p3(u1, q1, 0), p3(u1, q1, deep + 0.08), p3(u0, q0, deep + 0.08)], m, TRIM);
      face(M, [p3(u0, y + H - 0.06, deep + 0.08), p3(u1, y + H - 0.06, deep + 0.08), p3(u1, q1, deep + 0.08), p3(u0, q0, deep + 0.08)], [nx, 0, nz], BLANK);
    }
    block(u, 0.035, 0.07, y + H + rise, y + H + rise + 0.32, GILT, false, deep * 0.5);
  }
}
