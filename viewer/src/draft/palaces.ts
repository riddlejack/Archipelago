// WHAT STANDS OVER THE ROOFS OF AN OLD TOWN: its palaces with their one tall tower, and its great domes. The map tells little of them. Often the only height it
// has of a palace is its tower's, and then the whole of Palazzo Vecchio stood in Florence as a block of offices 94 metres high.
import { BLANK, GILT, LOUVRE, PITCHED, SHEET, TRIM, type Mesh, type Pt } from './houses-mesh';
import { roll, type House } from './houses-raise';
import type { Lot } from './houses';
import { machicoulis, overhang, walk, wayOf, within, type Way } from './moots';
import type { KitHouse, Plot } from './plot';

/** `body`: a town hall of the Middle Ages, with battlements; `tower`: slender, with a gallery on brackets and a smaller stage on top, up to `tip` metres over its ground;
 *  `chapel`: open on every free side, at the foot of one. `way`: how they built there (moots.ts); `rock`: which picture
 *  the region's rough stone has (facts 56 to 59). */
export interface Fort { is: 'body' | 'tower' | 'chapel'; tip: number; toothed: boolean; /** a family's tower: nothing on it but a parapet */ plain?: boolean; way?: Way; rock?: number[] }

const EUROPE = /^(IT|SM|VA|ES|PT|AD|FR|MC|BE|NL|LU|DE|AT|CH|LI|CZ|SK|PL|HU|SI|HR|MT|GB|IE|DK|SE|EE|LV|LT|RO)$/;
/** Where a tower has teeth and a gallery on brackets; farther north it has a tall roof, which the map tells, or a flat one. */
const TOOTHED = /^(IT|SM|VA)$/;
/** What towns between Bologna and Orvieto built in the thirteenth and fourteenth century for those who ruled them. */
const MOOT = /\b(palazzo (pubblico|vecchio|comunale|dei priori|del popolo|del podest|pretorio|dei consoli|della signoria|dei capitani|del capitano|del broletto|dei trecento|ducale|re enzo|d['’]accursio|dei notai|spini|davanzati|degli anziani|del governatore)|bargello|broletto|salone del(la)? podest|castello|rocca|cassero)/i;
/** And the houses of Siena's great families, that had to have the same windows as its town hall: a law of 1297. */
const LIKE_IT = /^palazzo (sansedoni|buonsignori|tolomei|chigi[- ]saracini|salimbeni|marescotti)\b/i;
const PALACE = /^(palazz[oi]|palais|palacio|palau|pal[áa]cio|h[ôo]tel (de|d')|pal[aá]c|pałac|palais|residenz|schloss|ratusz|rathaus|stadhuis|ayuntamiento|bargello)\b/i;
const BRICK_LANDS = /^IT-(45|25|34|21|36)$/;

const nameOf = (l: Lot): string => String(l.s.props['@name'] ?? '');
/** How high the walls of a palace, or of a church's nave, stand that nobody has measured. */
export const guess = (area: number, holy: boolean): number => (holy ? Math.min(24, 5 + 0.42 * Math.sqrt(area)) : Math.min(21, 11 + 0.14 * Math.sqrt(area)));

/** How high the walls of a house stand that nobody has measured, beside a tower so high: a town's hall is told from that (Florence's stands to 0.45 of it, Siena's to a third). */
export const untold = (whole: Lot, tower: number, old: boolean): number => (old && tower > 45 && whole.area > 600 && MOOT.test(nameOf(whole)) ? 0.41 * tower : guess(whole.area, whole.use === 'church' || whole.use === 'mosque'));

/** How high the house itself is where the only parts that reach the ground are towers: not as high as they. Nothing where that is no riddle. */
export function bodied(whole: Lot, low: Lot[], old: boolean): number {
  const known = low.filter((q) => q.s.props.height), high = Math.min(...(known.length ? known : low).map((q) => q.told)); // (one nobody measured has been given what its house has, and tells nothing)
  if (!low.length || high < 24 || low.some((q) => q.area > 0.16 * whole.area || q.told < 1.6 * Math.sqrt(q.area))) return 0;
  if (whole.told && whole.told < 0.8 * high) return whole.told;
  const by = whole.floors ? whole.floors * (old ? (MOOT.test(nameOf(whole)) ? 6.4 : 4.4) : 3.5) + 1 : untold(whole, high, old);
  return Math.min(by, 0.7 * high);
}

/** Tells the towers of an old town's palaces from the palaces, and says which of them are forts. `most`: how high the town's own houses are. */
export function towered(all: Lot[], plot: Plot, most: number): void {
  const cc = plot.kit.cc, toothed = TOOTHED.test(cc);
  if (!plot.old || !EUROPE.test(cc)) return;
  const more: Lot[] = [], moot = new Set<string>();
  const way = wayOf(plot.frame.lat, plot.frame.lon), hall = (l: Lot): boolean => MOOT.test(nameOf(l)) || (way === 'siena' && LIKE_IT.test(nameOf(l)));
  for (const l of all) if (!l.from && l.use !== 'church' && toothed && l.area > 260 && hall(l)) {
    moot.add(l.group); l.fort = { is: 'body', tip: 0, toothed, way };
    if (!l.told && !l.floors) l.told = Math.min(1.35 * guess(l.area, false), Math.max(13, 1.7 * most)); // (it stands over the houses round it, though nobody has said by how much)
  }
  chapels(all);
  // the belfries of Flanders: square for two thirds of their height, eight-sided above (Bruges, Ghent, Lille, Kortrijk)
  for (const l of all) if (/^(BE|NL|FR|LU)$/.test(cc) && l.part && /\b(belfort|beffroi|belfry|halletoren)\b/i.test(nameOf(l)) && l.told > 40 && l.area > 40 && l.area < 400 && (!l.roof || l.roof === 'flat')) {
    const tip = l.told, r = 0.43 * Math.sqrt(l.area) / Math.cos(Math.PI / 8), p = l.rings[0], turn = Math.atan2(p[3] - p[1], p[2] - p[0]) + Math.PI / 8;
    l.told = 0.66 * tip; l.rise = 0;
    more.push({ ...l, rings: [Array.from({ length: 8 }, (_, i) => [l.x + r * Math.cos(turn - (i * Math.PI) / 4), l.z + r * Math.sin(turn - (i * Math.PI) / 4)]).flat()], area: 0.62 * l.area, around: 6.1 * r, from: l.told - 0.5, told: tip, seed: l.seed });
  }
  // (what rises over the middle of one is of it, and has teeth of its own)
  for (const l of all) if (l.part && !l.fort && moot.has(l.group) && l.area > 120 && l.told - l.from < 1.6 * Math.sqrt(l.area)) l.fort = { is: 'body', tip: 0, toothed, way };
  // towers of families stand alone and plain, and where a town still has several of them on the map without a height it is known by them (San Gimignano)
  const halls = all.filter((l) => l.fort && l.area > 260), hosts = all.filter((l) => toothed && !l.part && /^torre\b/i.test(nameOf(l)) && l.area > 18 && l.area < 150);
  for (const l of hosts) {
    if (!l.told && hosts.filter((q) => Math.hypot(q.x - l.x, q.z - l.z) < 260).length > 3) l.told = (4.4 + 1.6 * roll(l.seed, 90)) * Math.sqrt(l.area);
    if (l.told > 3 * Math.sqrt(l.area) && l.told > 18) { l.fort = { is: 'tower', tip: l.told, toothed, plain: true, way }; l.part = true; }
  }
  // (a church has one, or two before it: eight needles told alike are the corners of something else)
  const spires = new Map<string, number>();
  for (const l of all) if (l.part && l.use === 'church' && l.told > 45 && l.area < 110) spires.set(l.group, (spires.get(l.group) ?? 0) + 1);
  const gone = new Set<Lot>();
  for (const l of all) {
    if (gone.has(l) || l.open || l.fort || l.use === 'church' && !(l.part && l.told > 45 && l.area < 110 && (l.from < 1 || moot.has(l.group)) && toothed && spires.get(l.group)! < 3) || l.use === 'mosque' || l.use === 'temple') continue;
    // a tower the map has drawn: on the ground or from the roof of its palace up
    if (l.part && l.s.props.height && (moot.has(l.group) || l.use === 'church' || /\b(torre|tower|tour|turm|toren)\b/i.test(nameOf(l))) && l.area > 14 && l.area < 260 && l.told - l.from > 2 * Math.sqrt(l.area) && l.told > Math.max(26, 3.2 * Math.sqrt(l.area)) && (!l.roof || l.roof === 'flat' || l.roof === 'gabled')) {
      l.fort = { is: 'tower', tip: l.told, toothed, plain: !moot.has(l.group) && !halls.some((q) => Math.hypot(q.x - l.x, q.z - l.z) < 0.5 * Math.sqrt(q.area) + 25), way };
      // (the stages of its crown, where somebody drew them one by one as plain boxes: it gets its own, as high as they reach, but for the rod on top. Siena's stood three white crates one on another)
      if (toothed && !l.fort.plain) for (const q of all) if (q !== l && q.part && q.from > 5 && q.told > l.told && q.area < 0.9 * l.area && within(l.rings[0], q.x, q.z)) { gone.add(q); if (q.area > 0.15 * l.area && q.from > 0.6 * l.told) l.fort.tip = l.told = q.told; }
      continue;
    }
    if (l.part || l.floors || l.from) continue;
    const palace = PALACE.test(nameOf(l));
    // one told as high as its tower, all over
    if ((palace || l.use === 'civic') && l.area > 700 && l.told > 38) {
      const tip = l.told, own = guess(l.area, false), half = Math.min(4.6, Math.max(2.6, 0.055 * tip)), at = seat(l, half);
      l.told = own; l.roof = null; l.rise = 0;
      if (!at) continue;
      const [x, z, ux, uz] = at, r = [[-1, -1], [-1, 1], [1, 1], [1, -1]].flatMap(([s, t]) => [x + ux * s * half - uz * t * half, z + uz * s * half + ux * t * half]);
      more.push({ ...l, rings: [r], x, z, area: 4 * half * half, around: 8 * half, told: tip, from: own - 1, roof: 'flat', part: true, fort: { is: 'tower', tip, toothed, way } });
      l.part = true;
    } else if (palace && !l.fort && most && l.told > 1.2 * most + 1 && l.told < 38) l.told = 1.2 * most + 1; // (counted from the foot of the hill it stands on, or with its lantern: it is one of its town's houses, and none of an office's)
  }
  if (gone.size) keep(all, gone);
  all.push(...more);
}

const keep = (all: Lot[], gone: Set<Lot>): void => { const left = all.filter((l) => !gone.has(l)); all.length = 0; for (const l of left) all.push(l); };

/** A small chapel built against such a hall is open to the square, for those who sold there to hear mass at their stalls (Siena's, of 1352): what the map draws of it in
 *  parts is one hall of arches. */
function chapels(all: Lot[]): void {
  const halls = all.filter((l) => l.fort?.is === 'body');
  if (!halls.length) return;
  const gone = new Set<Lot>();
  /** metres between it and the nearest hall */
  const apart = (o: ArrayLike<number>): number => {
    let near = Infinity;
    for (const h of halls) for (const [p, q] of [[o, h.rings[0]], [h.rings[0], o]]) for (let i = 0; i < p.length; i += 2) for (let j = 0, k = q.length - 2; j < q.length; k = j, j += 2) {
      const dx = q[j] - q[k], dz = q[j + 1] - q[k + 1], t = Math.min(1, Math.max(0, ((p[i] - q[k]) * dx + (p[i + 1] - q[k + 1]) * dz) / (dx * dx + dz * dz || 1)));
      near = Math.min(near, Math.hypot(p[i] - q[k] - dx * t, p[i + 1] - q[k + 1] - dz * t));
    }
    return near;
  };
  for (const l of all) {
    // (a strip three metres deep along its front is the slope of its foot, and no row of shops: Bologna's Palazzo d'Accursio)
    if (!l.fort && !nameOf(l) && !l.told && l.around > 36 && l.area < 2.2 * l.around && l.area < 260 && apart(l.rings[0]) < 1) { gone.add(l); continue; }
    if (l.use !== 'church' || l.from >= 1 || l.area > 130 || l.area < 14 || l.rings[0].length > 16 || !/chapel/.test(String(l.s.props.class ?? '')) || apart(l.rings[0]) > 2.5) continue;
    for (const q of all) if (q !== l && q.group === l.group) { l.told = Math.max(l.told, q.told); gone.add(q); }
    l.told = Math.min(14, Math.max(l.told, 7)); l.roof = 'flat'; l.rise = 0; l.part = true;
    l.fort = { is: 'chapel', tip: l.told, toothed: false };
  }
  if (gone.size) keep(all, gone);
}

/** Where a tower stands in its palace: behind the middle of its longest wall, as far in as there is room. x, z and the way of that wall. */
function seat(l: Lot, half: number): [number, number, number, number] | null {
  const p = l.rings[0], n = p.length, walls: [number, number][] = [];
  for (let i = 0; i < n; i += 2) walls.push([i, Math.hypot(p[(i + 2) % n] - p[i], p[(i + 3) % n] - p[i + 1])]);
  walls.sort((a, b) => b[1] - a[1]);
  const within = (x: number, z: number): boolean => { let is = false; for (const r of l.rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) is = !is; return is; };
  for (const [i, L] of walls.slice(0, 6)) {
    if (L < 3 * half) continue;
    const ux = (p[(i + 2) % n] - p[i]) / L, uz = (p[(i + 3) % n] - p[i + 1]) / L;
    for (const u of [0.5, 0.35, 0.65]) for (const s of [1, -1]) {
      const x = p[i] + ux * L * u + uz * s * (half + 1.2), z = p[i + 1] + uz * L * u - ux * s * (half + 1.2);
      if ([[-1, -1], [-1, 1], [1, 1], [1, -1]].every(([a, b]) => within(x + (ux * a - uz * b) * half, z + (uz * a + ux * b) * half))) return [x, z, ux, uz];
    }
  }
  return null;
}

/** The kit's house a fort is built as: the region's own, in brick or cut stone, with tall floors, few windows under round arches, no shutters and no shops. */
export function castled(k: KitHouse, kit: Plot['kit'], fort: Fort): KitHouse {
  if (fort.is === 'chapel') { const f = [...k.facts], c = [0.6, 0.56, 0.48]; for (const q of [0, 1, 2]) { f[q] = f[44 + q] = c[q]; f[8 + q] = c[q] * 1.1; f[4 + q] = 0.24; f[16 + q] = [0.26, 0.23, 0.18][q]; } f[3] = 19; f[7] = 14; f[15] = 0; f[28] = 0; f[37] = 1; f[48] = 0.2; f[62] = 0; return { ...k, facts: f, roof: 'flat', items: [] }; }
  if (!fort.toothed) return k;
  const near = kit.houses.filter((q) => /^(house|shop|flats)$/.test(q.use) && q.where === 'centre'), rough = near.find((q) => q.facts[3] === 24 && q.facts[56] > 0), bricks = near.find((q) => q.facts[3] === 16 && !/tower/.test(q.family)) ?? near.find((q) => q.facts[3] === 16), own = (fort.way === 'stone' ? rough : null) ?? bricks ?? rough ?? near[0];
  if (!own) return k;
  fort.rock = rough?.facts.slice(56, 60);
  const f = [...own.facts], brick = fort.way === 'siena' || (fort.way !== 'stone' && (BRICK_LANDS.test(kit.rc) || near.filter((q) => q.facts[3] === 16).reduce((a, q) => a + q.share, 0) > 0.4)), wall = brick ? [0.4, 0.225, 0.145] : [0.43, 0.32, 0.195], pale = brick ? [0.58, 0.53, 0.44] : [0.42, 0.33, 0.215], tower = fort.is === 'tower';
  for (const q of [0, 1, 2]) { f[q] = f[44 + q] = wall[q]; f[8 + q] = pale[q]; }
  if (!brick && rough) f[57] *= 1.6; // (in blocks half a metre high)
  if (!tower) { f[16] = 0.2; f[17] = 0.095; f[18] = 0.06; if (fort.way === 'siena') for (const q of [0, 1, 2]) f[8 + q] = [0.66, 0.61, 0.52][q]; }
  f[3] = brick ? 16 : rough ? 24 : 19; f[11] = 0; f[19] = 0; f[20] = tower ? 0.6 : brick ? 2.7 : 2.1; f[21] = tower ? 1.7 : 3.5; f[22] = 1.5; f[23] = tower ? 1 : 2; f[24] = tower ? 1 : brick ? 3 : 2; f[25] = 1; for (const q of [0, 1, 2]) f[12 + q] = 0.85 * pale[q]; // (two or three lights under one arch)
  f[26] = 0.35; f[27] = 1; f[28] = 0; f[29] = 0.7; f[31] = 6.2; f[37] = 1; f[38] = 0; f[48] = 0.2; f[51] = 0.15;
  return { ...own, family: brick ? 'palace of brick' : 'palace of stone', use: 'civic', facts: f, roof: 'flat', bay: tower ? 40 : 5.4, storey: tower ? 11 : 6.4, first: 7, crown: 1.2, upstand: 0.4, front: [3, 0, 0, 0, 0], side: [2, 0, 0, 0, 0], back: [1, 0, 0, 0, 0], items: [] };
}

/** Teeth along the top of a wall, over what carries them. */
function teeth(M: Mesh, ring: ArrayLike<number>, y: number, wide: number, tall: number, thick: number): void {
  const n = ring.length;
  for (let i = 0; i < n; i += 2) {
    const x = ring[i], z = ring[i + 1], X = ring[(i + 2) % n], Z = ring[(i + 3) % n], L = Math.hypot(X - x, Z - z);
    if (L < wide * 1.6) continue;
    const dx = (X - x) / L, dz = (Z - z) / L, m = Math.max(1, Math.round((L - wide) / (wide * 1.9))), step = (L - wide) / m;
    M.upright(x, z, X, Z, y, y + tall * 0.35, y + tall * 0.35, BLANK);
    for (let q = 0; q <= m; q++) { const u = wide / 2 + step * q; M.box(x + dx * u + dz * thick * 0.5, z + dz * u - dx * thick * 0.5, dx, dz, wide / 2, thick / 2, y, y + tall, BLANK, TRIM); }
  }
}
/** An outline moved outward by so much, corner by corner. */
function wider(p: ArrayLike<number>, by: number): number[] {
  const n = p.length, out: number[] = [];
  for (let i = 0; i < n; i += 2) {
    const a = (i + n - 2) % n, b = (i + 2) % n, l0 = Math.hypot(p[i] - p[a], p[i + 1] - p[a + 1]) || 1, l1 = Math.hypot(p[b] - p[i], p[b + 1] - p[i + 1]) || 1, x0 = -(p[i + 1] - p[a + 1]) / l0, z0 = (p[i] - p[a]) / l0, x1 = -(p[b + 1] - p[i + 1]) / l1, z1 = (p[b] - p[i]) / l1, c = Math.max(0.35, (1 + x0 * x1 + z0 * z1) / 2);
    out.push(p[i] + ((x0 + x1) / 2 / c) * by, p[i + 1] + ((z0 + z1) / 2 / c) * by);
  }
  return out;
}
/** A ring of wall from one outline to another over it. */
function flare(M: Mesh, a: ArrayLike<number>, b: ArrayLike<number>, y0: number, y1: number, kind: number): void {
  const n = a.length;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n, L = Math.hypot(a[j] - a[i], a[j + 1] - a[i + 1]) || 1, nx = -(a[j + 1] - a[i + 1]) / L, nz = (a[j] - a[i]) / L, out = (b[i] - a[i]) * nx + (b[i + 1] - a[i + 1]) * nz, l = Math.hypot(out, y1 - y0) || 1, ny = -out / l, nr = (y1 - y0) / l;
    const o = M.corner(a[i], y0, a[i + 1], nx * nr, ny, nz * nr, 0, y0, kind, 0);
    M.corner(a[j], y0, a[j + 1], nx * nr, ny, nz * nr, L, y0, kind, 0); M.corner(b[j], y1, b[j + 1], nx * nr, ny, nz * nr, L, y1, kind, 0); M.corner(b[i], y1, b[i + 1], nx * nr, ny, nz * nr, 0, y1, kind, 0);
    M.quad(o);
  }
}
/** Where a fort's own walls end: a tower keeps a quarter of its height for its gallery and its bells. */
export const shaft = (fort: Fort, area: number): number => (fort.is === 'tower' ? fort.tip - (fort.plain ? 0.8 : fort.toothed ? Math.min(0.26 * fort.tip, 2.9 * Math.sqrt(area)) : 0.2) : 0);

/** What stands on a fort's walls, from `top` up. */
export function embattled(M: Mesh, h: House, fort: Fort, top: number): number {
  const p = h.rings[0], s = Math.sqrt(h.area);
  if (fort.is === 'body') {
    if (h.far > 1) return top;
    const on = overhang(h);
    if (on) {
      const w = wider(p, 1.05), y = top - on, a = wider(w, 0.3);
      if (h.far < 1) machicoulis(M, p, w, 1.02, y, 2, 1.75);
      M.level([w], y, TRIM, false); walk(M, w, y, top + 0.6, h.far < 1); M.level([w], top - 0.3, TRIM); flare(M, w, a, top + 0.3, top + 0.6, TRIM);
      teeth(M, w, top + 0.6, 1.5, 1.8, 0.6);
      return top + 2.4;
    }
    const q = wider(p, 0.5), y = top - 0.2;
    if (h.far < 1) machicoulis(M, p, q, 0.48, y, 1.2);
    M.level([q], y, TRIM, false); flare(M, q, q, y, y + 1.1, BLANK); M.level([q], y + 0.35, TRIM);
    teeth(M, q, y + 1.1, 1.25, 1.35, 0.5);
    return y + 2.4;
  }
  if (fort.plain) { flare(M, p, p, top - 0.1, top + 0.8, BLANK); M.level([p], top + 0.12); return top + 0.8; }
  if (!fort.toothed) { const q = wider(p, 0.35); M.level([q], top - 0.3, TRIM, false); flare(M, q, q, top - 0.3, top + 0.1, TRIM); M.level([q], top + 0.1, TRIM); if (h.far < 2) { flare(M, q, q, top + 0.1, top + 1.1, TRIM); M.level([q], top + 1.1, TRIM); } return top + 1.1; }
  // the gallery: out on brackets, a floor of its own, teeth round it
  const rest = shaftless(fort, h.area), out = 0.17 * s, a = wider(p, out), up = rest * 0.09, floor = top + up, wall = floor + rest * 0.24;
  const head = fort.way === 'stone' ? BLANK : TRIM;
  if (h.far < 1) { machicoulis(M, p, a, out, floor, Math.max(1.3, rest * 0.12), 0.19 * s, head); M.level([a], floor, TRIM, false); } else flare(M, p, a, top - rest * 0.02, floor, TRIM);
  flare(M, a, a, floor, wall, head); M.level([a], wall - 0.6, TRIM);
  teeth(M, a, wall, 0.13 * s + 0.35, 0.1 * s + 0.6, 0.45);
  // the bells: a smaller stage, open on every side, with teeth of its own under a low roof
  const b = wider(p, -0.2 * s), high = wall + rest * 0.37, w = 0.17 * s, n = b.length;
  flare(M, b, b, wall - 0.6, high, BLANK);
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n, L = Math.hypot(b[j] - b[i], b[j + 1] - b[i + 1]);
    if (L < 2.2 * w) continue;
    const dx = (b[j] - b[i]) / L, dz = (b[j + 1] - b[i + 1]) / L, x = (b[i] + b[j]) / 2 - dz * 0.05, z = (b[i + 1] + b[j + 1]) / 2 + dx * 0.05, y = wall + rest * 0.27;
    M.upright(x - dx * w, z - dz * w, x + dx * w, z + dz * w, wall + 0.6, y, y, LOUVRE);
  }
  const c = wider(b, 0.07 * s);
  flare(M, b, c, high - 0.35, high, TRIM); flare(M, c, c, high, high + 0.5, TRIM); M.level([c], high + 0.3, TRIM);
  teeth(M, c, high + 0.5, 0.09 * s + 0.2, 0.06 * s + 0.4, 0.3);
  const tip = Math.max(high + 1.6, h.ground + fort.tip);
  M.turned(h.x, h.z, [[0.24 * s, high + 0.3], [0, tip]], 4, SHEET, Math.PI / 4 + Math.atan2(h.way[1], h.way[0]));
  M.box(h.x, h.z, 1, 0, 0.05, 0.05, tip - 0.1, tip + 2.2, GILT);
  return tip;
}
const shaftless = (fort: Fort, area: number): number => fort.tip - shaft(fort, area);

/** A great dome: over an outline of few corners it has as many faces, with ribs of stone where they meet, a pointed line and a lantern that carries a ball. Where its
 *  tiles are told they lie on it, or else its lead. What it rises to in the end. */
export function vault(M: Mesh, h: House, top: number, tiled: boolean): number {
  const p = h.rings[0], n = p.length / 2, far = Math.sqrt(h.area / Math.PI), tall = h.rise || far * 1.25, cut = 0.12, lit = far > 3.2 && tall > 0.95 * far; // (a low one is a shell, and open or closed in the middle)
  // (a height told to the tip of its cross has the lantern in it)
  const rise = tall > 1.45 * far ? Math.max(1.05 * far, Math.min(tall * 0.62, 1.3 * far)) : tall * (lit ? 0.84 : 1), c = Math.max(0, ((rise / far) ** 2 - 1) / 2), steps = h.far ? 5 : 9, end = Math.acos((c + (lit ? cut : 0)) / (1 + c));
  const line: Pt[] = Array.from({ length: steps + 1 }, (_, i) => { const t = (end * i) / steps; return [(1 + c) * Math.cos(t) - c, ((1 + c) * Math.sin(t) * rise) / Math.sqrt(1 + 2 * c)]; });
  const faces = n <= 12 && n > 4, sides = faces ? n : h.far ? 16 : 32, kind = tiled ? PITCHED : SHEET, at = (i: number): Pt => (faces ? [p[(i % n) * 2] - h.x, p[(i % n) * 2 + 1] - h.z] : [Math.cos((-i * 2 * Math.PI) / sides) * far, Math.sin((-i * 2 * Math.PI) / sides) * far]);
  M.level(h.rings, top + 0.02, TRIM);
  const eaves = wider(p, Math.min(0.9, 0.05 * far));
  flare(M, p, eaves, top - 0.06 * far, top, TRIM); flare(M, eaves, eaves, top, top + 0.02 * far, TRIM);
  let run = 0;
  for (let s = 0; s < steps; s++) {
    const [r0, y0] = line[s], [r1, y1] = line[s + 1], len = Math.hypot((r1 - r0) * far, y1 - y0);
    for (let i = 0; i < sides; i++) {
      const [ax, az] = at(i), [bx, bz] = at(i + 1), L = Math.hypot(bx - ax, bz - az), one = (x: number, z: number, t: number): [number, number, number] => { const l = Math.hypot(x, z) || 1, w = (end * t) / steps; return [(x / l) * Math.cos(w), Math.sin(w), (z / l) * Math.cos(w)]; };
      const mx = (ax + bx) / 2, mz = (az + bz) / 2, turn = (x: number, z: number, t: number): [number, number, number] => (faces ? one(mx, mz, s + 0.5) : one(x, z, t));
      const n0 = turn(ax, az, s), n1 = turn(bx, bz, s), n2 = turn(bx, bz, s + 1), n3 = turn(ax, az, s + 1), v = 400 - run, g0 = (L * (1 - r0)) / 2, g1 = (L * (1 - r1)) / 2;
      const o = M.corner(h.x + ax * r0, top + y0, h.z + az * r0, ...n0, 80 + g0, v, kind, 0);
      M.corner(h.x + bx * r0, top + y0, h.z + bz * r0, ...n1, 80 + L - g0, v, kind, 0); M.corner(h.x + bx * r1, top + y1, h.z + bz * r1, ...n2, 80 + L - g1, v - len, kind, 0); M.corner(h.x + ax * r1, top + y1, h.z + az * r1, ...n3, 80 + g1, v - len, kind, 0);
      M.quad(o);
    }
    run += len;
  }
  // its ribs, broad at the foot
  if (lit && h.far < 2 && (faces || far > 6)) for (let i = 0; i < (faces ? n : 8); i++) {
    const [ax, az] = faces ? at(i) : at((i * sides) / 8), l = Math.hypot(ax, az), ux = ax / l, uz = az / l;
    for (let s = 0; s < steps; s++) {
      const w = (t: number): number => (0.034 - (0.016 * t) / steps) * far, [r0, y0] = line[s], [r1, y1] = line[s + 1], hi = 0.028 * far, dy = (y1 - y0), dr = (r1 - r0) * l, q = Math.hypot(dy, dr), ny = -dr / q, nr = dy / q;
      const pt = (r: number, y: number, side: number, lift: number): [number, number, number] => [h.x + ux * (r * l + nr * lift) - uz * side, top + y + ny * lift, h.z + uz * (r * l + nr * lift) + ux * side];
      const [a, b] = [w(s), w(s + 1)];
      M.flat4([pt(r0, y0, a, hi), pt(r0, y0, -a, hi), pt(r1, y1, -b, hi), pt(r1, y1, b, hi)], ux * nr, ny, uz * nr, TRIM);
      M.flat4([pt(r0, y0, a, -0.2), pt(r0, y0, a, hi), pt(r1, y1, b, hi), pt(r1, y1, b, -0.2)], -uz, 0, ux, TRIM);
      M.flat4([pt(r0, y0, -a, hi), pt(r0, y0, -a, -0.2), pt(r1, y1, -b, -0.2), pt(r1, y1, -b, hi)], uz, 0, -ux, TRIM);
    }
  }
  if (!lit) return top + rise;
  const y = top + line[steps][1], r = cut * far, body = Math.max(2.4 * r, 0.62 * (tall - rise)), tip = y + body + Math.max(1.7 * r, 0.3 * (tall - rise));
  M.turned(h.x, h.z, [[r * 1.25, y - 0.25 * r], [r * 1.25, y + 0.2 * r], [r * 0.8, y + 0.25 * r], [r * 0.8, y + body * 0.86], [r * 1.05, y + body * 0.9], [r * 1.05, y + body], [0, tip]], 8, TRIM, Math.PI / 8);
  if (h.far < 2) for (let i = 0; i < 8; i++) { const t = (i * Math.PI) / 4, x = Math.cos(t), z = Math.sin(t), d = r * 0.8 * Math.cos(Math.PI / 8) + 0.04, w = r * 0.17; M.upright(h.x + x * d - z * w, h.z + z * d + x * w, h.x + x * d + z * w, h.z + z * d - x * w, y + body * 0.18, y + body * 0.72, y + body * 0.72, LOUVRE); }
  const ball = Math.max(0.25, r * 0.3);
  M.turned(h.x, h.z, [-1, -0.6, 0, 0.6, 1].map((q) => [Math.sqrt(Math.max(0, 1 - q * q)) * ball, tip + ball * (q + 0.8)] as Pt), 10, GILT);
  M.box(h.x, h.z, 1, 0, 0.06, 0.06, tip + ball * 1.7, tip + ball * 4, GILT); M.box(h.x, h.z, 1, 0, ball * 0.7, 0.06, tip + ball * 2.9, tip + ball * 2.9 + 0.12, GILT);
  return tip + ball * 4;
}
