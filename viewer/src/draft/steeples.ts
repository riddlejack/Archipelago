// THE TOWER OF A CHURCH OF WHICH THE MAP TELLS NOTHING. It was one square shaft with a board in each side and a pyramid on top, in Cusco as in Utrecht, and where a famous tower stood
// down the street it stood before it (every reviewer: "a plain street beats a false church"). Four kinds now, by country: in Spanish America a house of bells open on all four sides under a
// small dome; in Italy and the south arches under a low roof; in the north a stage of tall sounding boards, a dial and a spire that flares at its foot; and no more than a stump
// under a low roof wherever the map has a great tower near by.
import { BLANK, GILT, IRON, LOUVRE, PITCHED, SHEET, TRIM, type Mesh, type Pt } from './houses-mesh';
import { lancet, pinnacle } from './belfries';
import { clock } from './helms';
import { arch } from './venice';
import type { House } from './houses-raise';

export type Crown = 'open' | 'low' | 'spire' | 'stump';
/** What kind a town's are. Asked once its own towers are known. */
export function crowned(all: House[], cc: string): void {
  const own = all.filter((h) => h.use === 'church' && !h.ward), great = own.filter((h) => h.ground + h.eave + h.rise - h.base > 44 || (h.belfry && h.ground + h.eave - h.base > 34));
  for (const h of own) if (!h.towered && !h.belfry) {
    h.crown = great.some((t) => t !== h && Math.hypot(t.x - h.x, t.z - h.z) < 420) ? 'stump' : /^(PE|BO|EC|CO|MX|GT|HN|NI|SV|CR|PA|CU|DO|VE|AR|CL|PY|UY|BR|PH|ES|PT)$/.test(cc) ? 'open' : /^(IT|HR|SI|MT|SM|VA|GR|CY|AL|MK|ME|FR)$/.test(cc) && (cc !== 'FR' || h.kit.pitch < 0.62) ? 'low' : 'spire';
  }
}

const dome = (M: Mesh, x: number, z: number, r: number, y: number, up: number, n: number, kind: number): void => M.turned(x, z, [0, 1, 2, 3, 4, 5, 6].map((i) => [Math.cos((i * Math.PI) / 12) * r, y + Math.sin((i * Math.PI) / 12) * up] as Pt), n, kind);

/** Raises it: `w` half its breadth, `body` the ridge of the church beside it, `y` where its own top was to be. */
export function steeple(M: Mesh, h: House, x: number, z: number, dx: number, dz: number, w: number, body: number, y: number, slim: boolean, luck: (n: number) => number): void {
  const crown = h.crown ?? 'spire', fine = h.far === 0, near = h.far < 2, g = h.ground, t = Math.atan2(dz, dx) + Math.PI / 4, box = (q: number, y0: number, y1: number, kind = BLANK, open = false): void => M.box(x, z, dx, dz, q, q, y0, y1, kind, TRIM, open);
  const sides = ([[dx, dz], [-dx, -dz], [dz, -dx], [-dz, dx]] as const).map(([ux, uz]) => (q: number) => (u: number, o: number): Pt => [x + uz * (q + o) + ux * u, z - ux * (q + o) + uz * u]); // (its four walls, as far out as one asks)
  if (crown === 'stump') y = Math.min(y, Math.max(body + w * 0.7, g + h.eave + w * 1.4));
  const tall = Math.min(w * (crown === 'open' ? 2.1 : 1.9), (y - g) * 0.36), bell = y - tall, mid = g + (bell - g) * 0.55;
  box(w, h.foot, bell); if (near) { box(w + 0.18, h.foot, g + 0.9); for (const v of [mid, bell]) if (v > g + h.eave + 0.3) { box(w + 0.1, v - 0.18, v, TRIM, true); box(w + 0.22, v, v + 0.2, TRIM, true); } }
  if (near) for (const s of sides) { // narrow lights up the stair, and strips of dressed stone at the corners
    const p = s(w), slit = (v: number): void => { const a = p(-0.17, 0.02), b = p(0.17, 0.02); M.upright(a[0], a[1], b[0], b[1], v, v + 1.2, v + 1.2, LOUVRE); for (const k of [-1, 1]) { const c = p(k * 0.24, 0.05); M.box(c[0], c[1], dx, dz, 0.07, 0.07, v - 0.1, v + 1.3, TRIM); } };
    for (const v of [g + (mid - g) * 0.62, mid + (bell - mid) * 0.45]) if (v > g + h.eave + 0.4) slit(v);
    if (crown !== 'low') for (const k of [-1, 1]) for (const [y0, y1, q] of [[h.foot, mid - 0.18, 0.2], [mid + 0.2, bell - 0.18, 0.17]] as const) { const c = p(k * (w - w * q * 0.5), 0.05); M.box(c[0], c[1], dx, dz, w * q * 0.5, 0.09, y0, y1, h.pointed ? BLANK : TRIM); }
  }
  const q = w * 0.95, wide = w > 2.3;
  if (crown === 'open' || crown === 'low') {
    // ---- the bells' own house: arches on every side, a pier at each corner, and the sky between them
    const n = crown === 'low' && wide ? 2 : 1, W = (2 * q) / n, r = W * (n > 1 ? 0.3 : 0.27), sill = bell + 0.2 + tall * 0.12, spring = y - 0.55 - r;
    if (!near) box(q, bell, y); else {
      box(q, bell + 0.2, sill); for (const s of sides) for (let i = 0; i < n; i++) { const p = s(q); arch(M, p, -q + W * i, -q + W * (i + 1), -q + W * (i + 0.5), r, sill, spring, y, 0, q * 0.5, BLANK, false, fine ? 6 : 4); const back = (u: number, o: number): Pt => p(-u, -q * 0.5 - o); arch(M, back, -q * 0.5, q * 0.5, 0, Math.min(r, q * 0.42), sill, spring, y, 0, 0, BLANK, false, 4); }
      M.turned(x, z, [[r * 0.72, spring - r * 0.9], [r * 0.66, spring - r * 0.7], [r * 0.42, spring + r * 0.1], [r * 0.3, spring + r * 0.38], [0, spring + r * 0.45]], fine ? 12 : 6, IRON); // (the bell)
      if (crown === 'open') for (const s of sides) for (const k of [-1, 1]) { const c = s(q)(k * q * 0.8, 0.06); M.box(c[0], c[1], dx, dz, q * 0.1 + 0.06, q * 0.1 + 0.06, bell + 0.2, y - 0.2, TRIM); }
    }
    box(q + 0.14, y - 0.2, y, TRIM, true); box(q + 0.38, y, y + 0.32, TRIM, true);
    if (crown === 'open') {
      const r1 = q * 0.8, d = y + 0.3 + q * 0.42; M.turned(x, z, [[r1, y + 0.3], [r1, d], [r1 + 0.14, d], [r1 + 0.14, d + 0.14]], 8, BLANK, t); dome(M, x, z, r1, d + 0.14, r1 * 0.95, near ? 16 : 8, h.dome === 'dome' ? SHEET : BLANK);
      for (const a of [-1, 1]) for (const b of [-1, 1]) pinnacle(M, x + (dx * a - dz * b) * q * 0.94, z + (dz * a + dx * b) * q * 0.94, dx, dz, Math.max(0.16, q * 0.11), y + 0.32, q * 0.85);
      const e = d + 0.14 + r1 * 0.93, k = r1 * 0.2; M.turned(x, z, [[k, e], [k, e + k * 1.8], [k * 1.3, e + k * 1.9], [k * 1.1, e + k * 2.4], [0, e + k * 3.6]], 8, TRIM); M.box(x, z, dx, dz, 0.045, 0.045, e + k * 3.4, e + k * 3.4 + 1.3, IRON); M.box(x, z, dx, dz, 0.32, 0.04, e + k * 3.4 + 0.8, e + k * 3.4 + 0.89, IRON);
      return;
    }
    M.turned(x, z, [[(q + 0.4) * Math.SQRT2, y + 0.3], [0, y + 0.3 + w * 1.05]], 4, PITCHED, t); M.box(x, z, dx, dz, 0.04, 0.04, y + w, y + w * 1.05 + 1.6, IRON); M.box(x, z, dx, dz, 0.3, 0.04, y + w * 1.05 + 1.05, y + w * 1.05 + 1.13, IRON); return;
  }
  // ---- in the north: sounding boards in a pair of tall openings, a dial over or under them
  box(q, bell, y);
  if (near) for (const s of sides) { const p = s(q); for (const u of wide ? [-q * 0.4, q * 0.4] : [0]) if (h.pointed) lancet(M, p, u, Math.min(0.62, q * 0.22), bell + tall * 0.14, y - 0.5, true, fine); else { const l = Math.min(0.62, q * 0.24), a = p(u - l, 0.03), b = p(u + l, 0.03); M.upright(a[0], a[1], b[0], b[1], bell + tall * 0.16, y - 0.7, y - 0.7, LOUVRE); for (const k of [-1, 1]) { const c = p(u + k * (l + 0.08), 0.06); M.box(c[0], c[1], dx, dz, 0.09, 0.09, bell + tall * 0.14, y - 0.6, TRIM); } const c = p(u, 0.06); M.box(c[0], c[1], uz(p), ux(p), l + 0.17, 0.09, y - 0.7, y - 0.52, TRIM); } }
  if (near && crown === 'spire' && luck(57) < 0.6) for (const s of sides) clock(M, s(w), 0, bell - w * 0.75, w * 0.42);
  box(w + 0.1, y - 0.12, y + 0.05, TRIM, true); box(w + 0.26, y + 0.05, y + 0.28, TRIM, true);
  const up = crown === 'stump' ? w * 0.95 : w * (slim ? 3.7 + 1.5 * luck(53) : 1.1), eight = crown === 'spire' && slim && luck(59) < 0.45 && w > 2;
  if (eight) { // (an octagon on a square, a pinnacle on every corner)
    M.turned(x, z, [[w * 1.06, y + 0.28], [w * 0.52, y + 0.28 + up * 0.5], [0.05, y + 0.28 + up]], 8, PITCHED, t + Math.PI / 8); for (const a of [-1, 1]) for (const b of [-1, 1]) pinnacle(M, x + (dx * a - dz * b) * w * 0.86, z + (dz * a + dx * b) * w * 0.86, dx, dz, w * 0.13, y + 0.28, w * 1.05);
  } else if (slim && crown === 'spire') M.turned(x, z, [[(w + 0.42) * Math.SQRT2, y + 0.26], [w * 0.8 * Math.SQRT2, y + 0.26 + w * 0.5], [w * 0.68 * Math.SQRT2, y + 0.26 + w * 0.92], [0.05, y + 0.28 + up]], 4, PITCHED, t);
  else M.turned(x, z, [[(w + 0.35) * Math.SQRT2, y + 0.28], [0, y + 0.28 + up]], 4, PITCHED, t);
  M.turned(x, z, [[0, y + up + 0.1], [0.17, y + up + 0.3], [0, y + up + 0.5]], 6, GILT); M.box(x, z, dx, dz, 0.035, 0.035, y + up, y + up + 1.7, IRON); M.box(x, z, dx, dz, 0.33, 0.035, y + up + 1.05, y + up + 1.13, IRON);
}
const ux = (p: (u: number, o: number) => Pt): number => p(1, 0)[1] - p(0, 0)[1], uz = (p: (u: number, o: number) => Pt): number => p(1, 0)[0] - p(0, 0)[0];
