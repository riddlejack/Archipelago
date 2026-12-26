// LIGHTHOUSES. The map seldom draws the tower: it has the keepers' house, "service, 434 square metres", and somebody's list of sights has a dot on it that says
// "Faro de Cap de Formentor, lighthouse". Without this the most famous lighthouse of Mallorca was a villa of four floors. A low white house, and out of it the
// tower: it narrows as it rises, a gallery with a rail stands out near its top, and over that is the lantern of glass under a cap.
import { ACCENT, BLANK, IRON, SHEET, TRIM, type Mesh, type Pt } from './houses-mesh';
import { inside, type House } from './houses-raise';
import type { Lot } from './houses';
import type { Plot, Shape } from './plot';

const GLASS = 11, RENDER = 18, FLAT = /^(ES|PT|GR|MA|DZ|TN|TR|CY|MT|IL|MX|EG|LY|CV|CU|DO|IT)$/, BANDED = /^(DE|NL|SE|NO|DK|PL|EE|LV|LT|FI|IS|RU)$/;
export const NAMED = /lighthouse|leuchtturm|vuurtoren|\bphare\b|\bfar(o|ol)?\b (de|del|di|do|da|des|d)\b|\bfaro\b|\bfarol\b|\bfyr(et|tårn|torn)?\b|\p{L}+fyr\b|majakka|latarnia morska|svjetionik|фар\b|маяк|φάρος|灯台|燈塔|灯塔|등대|deniz feneri|\bviti\b/iu;
/** a business that only calls itself so */
const HOUSE_OF = /hotel|hostal|hostel|restaurant|\bbar\b|caf[eé]|apart|museum shop|church|school|\binn\b|resort|parking|bus|camping|pizz/i;

/** Where it stands, how high over the ground, how wide at its foot, and whether there is nothing but the tower. */
export interface Light { x: number; z: number; high: number; r: number; alone: boolean; bands: boolean }

const gap = (p: ArrayLike<number>, x: number, z: number): number => {
  let least = Infinity;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const dx = p[i] - p[j], dz = p[i + 1] - p[j + 1], t = Math.max(0, Math.min(1, ((x - p[j]) * dx + (z - p[j + 1]) * dz) / (dx * dx + dz * dz || 1))); least = Math.min(least, Math.hypot(p[j] + dx * t - x, p[j + 1] + dz * t - z)); }
  return least;
};
const isOne = (s: Shape): boolean => s.props.class === 'lighthouse' || (String(s.props.basic_category ?? '') === 'lighthouse' && NAMED.test(String(s.props['@name'] ?? '')) && !HOUSE_OF.test(String(s.props['@name'] ?? '')));

/** Which houses are lighthouses. Each becomes a house of one floor, or the tower itself where the outline is no bigger than one. */
export function lights(all: Lot[], plot: Plot): void {
  const spots: { x: number; z: number; sure: boolean }[] = [];
  for (const s of plot.map.light ?? []) if (s.kind === 1 && s.p[0] && isOne(s)) spots.push({ x: s.p[0][0], z: s.p[0][1], sure: s.layer === 'infrastructure' });
  const mine = new Set<Lot>(), take = (l: Lot): void => {
    if (mine.has(l) || [...mine].some((m) => Math.hypot(m.x - l.x, m.z - l.z) < 90)) return;
    mine.add(l);
    const told = l.told > 7 && l.told < 75 ? l.told : 0, alone = l.area < 95 || (told > 14 && told > 1.6 * Math.sqrt(l.area)), size = Math.sqrt(l.area);
    const high = told || Math.min(26, Math.max(11, 12.5 + 0.46 * size)), p = l.rings[0];
    const r = alone ? Math.min(Math.sqrt(l.area / Math.PI), Math.max(1.5, high * 0.13)) : Math.min(3.4, Math.max(1.6, high * 0.105));
    // in the middle of the house, or as near to it as there is room
    let x = l.x, z = l.z;
    if (!alone && !(inside(p, x, z) && gap(p, x, z) > r)) {
      let best = -Infinity;
      for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) { const a = l.x + i * size * 0.11, b = l.z + j * size * 0.11; if (!inside(p, a, b)) continue; const v = Math.min(gap(p, a, b), r * 1.3) - 0.03 * Math.hypot(a - l.x, b - l.z); if (v > best) { best = v; x = a; z = b; } }
    }
    l.light = { x, z, high, r, alone, bands: BANDED.test(plot.kit.cc) && l.seed % 5 < 2 };
    l.use = 'civic'; l.part = false; l.open = false; l.from = 0;
    if (!alone) { l.told = 4.6; l.floors = 1; l.roof = FLAT.test(plot.kit.cc) ? 'flat' : 'hipped'; l.rise = l.roof === 'flat' ? 0 : Math.min(2.6, size * 0.16); }
    else { l.told = high; l.floors = 0; l.roof = 'flat'; l.rise = 0; }
  };
  for (const l of all) if (!l.part && l.area < 1200 && (l.s.props.class === 'lighthouse' || (NAMED.test(String(l.s.props['@name'] ?? '')) && !HOUSE_OF.test(String(l.s.props['@name'])) && l.area < 700 && l.use !== 'church'))) take(l);
  for (const q of spots) {
    // (a dot is set down some twenty metres off; and in the thick of a town a "Lighthouse" is a shelter, a chapel or a shop)
    const near = all.filter((l) => l.area > 9 && l.area < 1200 && Math.hypot(l.x - q.x, l.z - q.z) < 60 + Math.sqrt(l.area)), close = near.filter((l) => inside(l.rings[0], q.x, q.z) || gap(l.rings[0], q.x, q.z) < 28);
    if (!close.length || (!q.sure && near.length > 14)) continue;
    const worth = (l: Lot): number => (inside(l.rings[0], q.x, q.z) ? 0 : gap(l.rings[0], q.x, q.z)) - 0.5 * Math.sqrt(Math.min(l.area, 500)) - (l.told > 9 && l.told > 1.6 * Math.sqrt(l.area) ? 30 : 0);
    take(close.reduce((a, b) => (worth(b) < worth(a) ? b : a)));
  }
  // (its sheds and its keeper's second house are as low as it is, and no fisherman's row of three floors)
  for (const m of mine) for (const l of all) if (!l.light && !l.part && !l.told && !l.floors && l.area < 500 && Math.hypot(l.x - m.x, l.z - m.z) < 70 && !/^(church|civic)$/.test(l.use)) { l.floors = 1; if (l.area < 45) l.use = 'shed'; }
}

/** White from top to bottom. */
export function whitened(f: Float32Array, l: Light): void {
  const white = [0.7, 0.69, 0.65];
  for (const q of [0, 1, 2]) { f[q] = f[44 + q] = white[q]; f[8 + q] = white[q] * 1.03; f[12 + q] = [0.09, 0.12, 0.1][q]; f[16 + q] = l.bands ? [0.36, 0.045, 0.035][q] : [0.5, 0.51, 0.51][q]; }
  f[3] = RENDER; f[48] = 0.12;
}

/** The tower. What it rises to in the end. */
export function beacon(M: Mesh, h: House, l: Light, from: number): number {
  const { x, z, r } = l, near = Math.hypot(x, z) < 900, n = near ? 32 : 16, g = h.ground, lamp = Math.min(4, Math.max(2.1, r * 1.45)), y1 = g + l.high - lamp - r * 0.4, t = r * 0.77, y0 = l.alone ? h.foot : from - 0.3;
  const wide = (y: number): number => r + (t - r) * Math.max(0, Math.min(1, (y - y0) / (y1 - y0))), out = t * 1.55;
  if (l.alone) M.turned(x, z, [[r * 1.2, h.foot], [r * 1.2, g + 0.7], [r * 1.06, g + 0.95], [r, g + 1]], n, TRIM);
  else { // the square foot it stands on, out of the roof
    const w = r * 1.5, a = h.way, y = from + 1.5; M.box(x, z, a[0], a[1], w, w, y0 - 0.5, y, BLANK); M.box(x, z, a[0], a[1], w + 0.25, w + 0.25, y, y + 0.28, TRIM);
  }
  const bands = l.bands ? 5 : 1;
  for (let i = 0; i < bands; i++) { const a = y0 + ((y1 - r * 0.5 - y0) * i) / bands, b = y0 + ((y1 - r * 0.5 - y0) * (i + 1)) / bands; M.turned(x, z, [[wide(a), a], [wide(b), b]], n, i % 2 ? ACCENT : BLANK); }
  // slits up the stair
  if (near) for (let i = 1, k = Math.min(4, Math.floor((y1 - y0) / 4)); i <= k; i++) {
    const y = y0 + ((y1 - y0) * (i - 0.35)) / k, w = wide(y);
    for (const s of [-1, 1]) { const ux = -h.way[1] * s, uz = h.way[0] * s; for (const [half, d, kind, up] of [[0.42, 0.03, TRIM, 0.16], [0.26, 0.09, GLASS, 0]] as const) { const X = x + ux * (w + d), Z = z + uz * (w + d); M.upright(X - uz * -half, Z + ux * -half, X - uz * half, Z + ux * half, y - up, y + 1.15 + up, y + 1.15 + up, kind); } }
  }
  // the gallery on its corbel, with its rail
  M.turned(x, z, [[t, y1 - r * 0.55], [t * 1.14, y1 - r * 0.42], [t * 1.12, y1 - r * 0.3], [out * 0.97, y1 - 0.14], [out, y1 - 0.1], [out, y1 + 0.08], [0.01, y1 + 0.1]], n, TRIM);
  if (near) {
    for (const y of [0.4, 0.72, 1.04]) M.turned(x, z, [[out * 0.965, y1 + y], [out * 0.965, y1 + y + 0.045]], n, IRON);
    for (let i = 0; i < n / 2; i++) { const a = (i * 4 * Math.PI) / n; M.box(x + Math.cos(a) * out * 0.965, z + Math.sin(a) * out * 0.965, Math.cos(a), Math.sin(a), 0.045, 0.045, y1 + 0.05, y1 + 1.08, IRON); }
  }
  // the lantern: a low wall, panes between thin bars, a cap with a ball and a rod on it
  const q = t * 0.86, a = y1 + lamp * 0.24, b = y1 + lamp * 0.74, cap: Pt[] = [[q * 1.16, b], [q * 1.16, b + 0.1], [q * 0.98, b + lamp * 0.1], [q * 0.62, b + lamp * 0.2], [q * 0.2, b + lamp * 0.255], [0.16, b + lamp * 0.27], [0.24, b + lamp * 0.31], [0.05, b + lamp * 0.35], [0.03, b + lamp * 0.62]];
  M.turned(x, z, [[q, y1], [q, a]], n, TRIM); M.turned(x, z, [[q * 0.97, a], [q * 0.97, b]], near ? 16 : 10, GLASS); M.turned(x, z, cap, n, l.bands ? ACCENT : SHEET);
  if (near) for (let i = 0; i < 12; i++) { const c = (i * Math.PI) / 6; M.box(x + Math.cos(c) * q, z + Math.sin(c) * q, Math.cos(c), Math.sin(c), 0.06, 0.06, a, b, IRON); }
  return g + l.high;
}
