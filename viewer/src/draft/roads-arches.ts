// ARCHES: a street that crosses a canal or a small river in an old town does it on a bridge of brick or stone, not on a beam of concrete. It stands on
// both banks, opens in one arch over a narrow water and in three or five over a broader one, and has the parapet of its country: iron rails in
// Holland and Flanders, a wall of the same stone elsewhere.
import type { Plot } from './plot';
import { builtOf, facing, type Quad } from './quays';
import type { Span } from './roads-decks';
import type { Road } from './roads-net';

const STONE = 1, METAL = 5, HALF = 512, N = 1024, PLAIN = 255; // (`PLAIN`: a block with no joints of its own)
/** Who builds so, whatever the age of the town, and who did it in the old ones. */
const CANALS = /^(NL|BE)$/, MASONS = /^(NL|BE|FR|MC|IT|SM|MT|ES|PT|GB|IE|DE|AT|CH|LU|LI|CZ|SK|PL|HU|SI|HR|BA|RS|ME|MK|AL|BG|RO|GR|CY|TR|DK|SE|NO|FI|EE|LV|LT)$/, BIG = /^(motorway|trunk)/;
/** The broadest water one crosses so: past that every country has its own great bridges, and nobody can guess them. */
const BROAD = 34, IRON = [44, 48, 46];

export interface Vaults { /** each from where to where */ each: [number, number][]; water: number; /** how high its underside stands at a place, or nothing where it is solid */ under: (s: number) => number | null }

/** Whether a street crosses narrow water so in this town. */
export const masoned = (plot: Plot, road: Road): boolean => { const cc = plot.kit.cc ?? ''; return MASONS.test(cc) && (plot.old || (CANALS.test(cc) && plot.living === 'city')) && !BIG.test(road.cls); };
/** How much higher than the water such a street climbs if it can: room for a boat, and for the stones over the vault. */
export const CLIMB = 1.9;

/** What this bridge opens in, if it is one of those. */
export function vaults(b: Span, plot: Plot): Vaults | null {
  const S = plot.shore;
  if (!S || !b.way || !b.wet || !masoned(plot, b.road)) return null;
  const L = b.line.length, [hl, hr] = b.side;
  let from = Infinity, to = -Infinity, water = NaN, least = Infinity;
  for (let s = 0; s <= L; s += 0.5) for (const t of [-hl * 0.9, 0, hr * 0.9]) {
    const [x, z] = b.line.at(s, t), o = Math.floor(z + HALF) * N + Math.floor(x + HALF);
    if (Math.max(Math.abs(x), Math.abs(z)) >= HALF || !S.wet[o]) continue;
    from = Math.min(from, s); to = Math.max(to, s);
    if (Number.isFinite(S.level[o])) water = Number.isFinite(water) ? Math.max(water, S.level[o]) : S.level[o];
  }
  const wide = to - from;
  if (!(wide > 2.5) || wide > BROAD || !Number.isFinite(water)) return null;
  for (let s = from; s <= to; s += 0.5) least = Math.min(least, b.deck(s) - water);
  if (least < 0.6) return null;
  // (it stands a hand's breadth out from either bank, and its piers are a metre thick)
  const many = wide < 13 ? 1 : wide < 24 ? 3 : 5, a = from + 0.25, room = wide - 0.5 - (many - 1), each: [number, number][] = [];
  // the middle one is the broadest: that is where the boats go
  const parts = Array.from({ length: many }, (_, i) => 1 - 0.13 * Math.abs(i - (many - 1) / 2)), all = parts.reduce((p, q) => p + q, 0);
  let s = a;
  for (const p of parts) { const w = (room * p) / all; each.push([s, s + w]); s += w + 1; }
  const under = (q: number): number | null => {
    const e = each.find(([p, r]) => q >= p && q <= r);
    if (!e) return null;
    const m = (e[0] + e[1]) / 2, r = (e[1] - e[0]) / 2, crown = Math.min(b.deck(m) - Math.min(0.5, Math.max(0.26, (b.deck(m) - water) * 0.3)), water + 0.12 + r * 1.05), spring = Math.min(water + 0.1, crown - 0.3);
    return spring + (crown - spring) * Math.sqrt(Math.max(0, 1 - ((q - m) / r) ** 2));
  };
  return { each, water, under };
}

/** Its body, all but what one goes on: walls, vaults, their rings, the course of stone at the height of the street, and what keeps people from falling in. */
export function arched(b: Span, v: Vaults, plot: Plot, quad: Quad): void {
  const cc = plot.kit.cc ?? '', { face, cap, stuff, course } = builtOf(cc), draw = facing(quad), L = b.line.length, iron = CANALS.test(cc), [hl, hr] = b.side, foot = v.water;
  const at = (s: number, t: number, y: number): number[] => { const p = b.line.at(s, t); return [p[0], y, p[1]]; };
  // where it is cut: finely over the arches, coarsely elsewhere, and wherever one begins or ends
  const cuts = [0, L];
  for (const [p, q] of v.each) { const n = Math.max(10, Math.ceil((q - p) / 0.45)); for (let i = 0; i <= n; i++) cuts.push(p + ((q - p) * (1 - Math.cos((Math.PI * i) / n))) / 2); } // (closer where it springs, for it is steepest there)
  for (let s = 3; s < L; s += 3) if (!v.each.some(([p, q]) => s > p - 0.5 && s < q + 0.5)) cuts.push(s);
  cuts.sort((p, q) => p - q);
  const run = cuts.filter((s, i) => !i || s - cuts[i - 1] > 1e-4), way = (s: number): [number, number] => b.line.way(s, 1);
  const bed = v.water - 2.6, wall = iron ? 0 : 0.92;
  for (let i = 0; i + 1 < run.length; i++) {
    const p = run[i], q = run[i + 1], m = (p + q) / 2, open = v.under(m) !== null, lp = open ? v.under(p) ?? v.water : bed, lq = open ? v.under(q) ?? v.water : bed, [dx, dz] = way(m), dp = b.deck(p), dq = b.deck(q);
    if (open) draw([0, -1, 0], [at(p, -hl, lp), at(p, hr, lp), at(q, hr, lq), at(q, -hl, lq)], foot, stuff, face, course);
    for (const side of [-1, 1] as const) {
      if (b.open[side < 0 ? 0 : 1]) continue; // (the other half of the street lies there)
      const h = side < 0 ? -hl : hr, out = [-dz * side, 0, dx * side], o = (y: number): number => h + side * y;
      draw(out, [at(p, h, lp), at(p, h, dp + wall), at(q, h, dq + wall), at(q, h, lq)], foot, stuff, face, course);
      // the course of stone at the height of the street
      draw(out, [at(p, o(0.06), dp - 0.1), at(p, o(0.06), dp + 0.1), at(q, o(0.06), dq + 0.1), at(q, o(0.06), dq - 0.1)], foot, STONE, cap, PLAIN);
      draw([0, 1, 0], [at(p, o(0.06), dp + 0.1), at(p, h, dp + 0.1), at(q, h, dq + 0.1), at(q, o(0.06), dq + 0.1)], foot, STONE, cap, PLAIN);
      draw([0, -1, 0], [at(p, o(0.06), dp - 0.1), at(p, h, dp - 0.1), at(q, h, dq - 0.1), at(q, o(0.06), dq - 0.1)], foot, STONE, cap, PLAIN);
      const top = iron ? 0.13 : wall, back = iron ? 0.3 : 0.32;
      if (iron) draw(out, [at(p, h, dp), at(p, h, dp + top), at(q, h, dq + top), at(q, h, dq)], foot, STONE, cap, PLAIN);
      // (a wall has a coping that stands out over both its faces)
      const lip = iron ? 0 : 0.05, up = iron ? 0 : 0.14;
      if (up) for (const [t, d] of [[o(lip), 1], [o(-back - lip), -1]] as const) draw(out.map((e) => e * d), [at(p, t, dp + top), at(p, t, dp + top + up), at(q, t, dq + top + up), at(q, t, dq + top)], foot, STONE, cap, PLAIN);
      draw([0, 1, 0], [at(p, o(lip), dp + top + up), at(p, o(-back - lip), dp + top + up), at(q, o(-back - lip), dq + top + up), at(q, o(lip), dq + top + up)], foot, STONE, cap, PLAIN);
      draw(out.map((e) => -e), [at(p, o(-back), dp), at(p, o(-back), dp + top), at(q, o(-back), dq + top), at(q, o(-back), dq)], foot, iron ? STONE : stuff, iron ? cap : face, iron ? PLAIN : course);
    }
  }
  // the ring of each arch, stone by stone, and a keystone that stands out of it
  for (const [p, q] of v.each) {
    const m = (p + q) / 2, r = (q - p) / 2, y0 = Math.min(v.under(p + 1e-6) ?? 0, v.under(q - 1e-6) ?? 0), rise = (v.under(m) ?? 0) - y0, n = Math.max(9, Math.round((r + rise) * 2.6) | 1), deep = Math.min(0.42, 0.24 + r * 0.03);
    const spot = (k: number, d: number): [number, number] => { const a = Math.PI * (k / n), nx = Math.cos(a) * rise, ny = Math.sin(a) * r, l = Math.hypot(nx, ny) || 1; return [m - Math.cos(a) * r - (nx / l) * d, y0 + Math.sin(a) * rise + (ny / l) * d]; };
    for (const side of [-1, 1] as const) {
      if (b.open[side < 0 ? 0 : 1]) continue;
      const h = side < 0 ? -hl : hr, [dx, dz] = way(m), out = [-dz * side, 0, dx * side];
      for (let k = 0; k < n; k++) {
        const key = k === n >> 1, d = key ? deep + 0.1 : deep, s = side * (key ? 0.07 : 0.03), e = key ? 0 : 0.03, shade = 0.93 + 0.14 * Math.abs(Math.sin(k * 12.9898 + p * 3.1) * 43758.5453 % 1), hue = cap.map((c) => Math.round(Math.min(255, c * shade)));
        const c = [spot(k + e, 0), spot(k + e, d), spot(k + 1 - e, d), spot(k + 1 - e, 0)].map(([a, y]) => at(a, h + s, Math.min(y, b.deck(a) - 0.1)));
        draw(out, c, foot, STONE, hue, PLAIN);
      }
    }
  }
  if (iron) for (const side of [-1, 1] as const) if (!b.open[side < 0 ? 0 : 1]) rails(b, side < 0 ? -hl + 0.15 : hr - 0.15, draw);
}

/** Posts a stride apart, a round knob on each, two thin bars and a stouter one to lean on. `up`: how high over the deck they stand. */
export function rails(b: Span, t: number, draw: ReturnType<typeof facing>, up = 0.13): void {
  const L = b.line.length, n = Math.max(2, Math.round(L / 1.7)), at = (s: number, o: number, y: number): number[] => { const p = b.line.at(s, t + o); return [p[0], b.deck(s) + up + y, p[1]]; };
  for (let i = 0; i < n; i++) {
    const p = (L * i) / n, q = (L * (i + 1)) / n, [dx, dz] = b.line.way((p + q) / 2, 1);
    for (const [y, r] of [[0.34, 0.013], [0.64, 0.013], [0.94, 0.024]]) {
      for (const e of [-1, 1]) draw([-dz * e, 0, dx * e], [at(p, e * r, y - r), at(p, e * r, y + r), at(q, e * r, y + r), at(q, e * r, y - r)], -99, METAL, IRON, 0);
      draw([0, 1, 0], [at(p, -r, y + r), at(p, r, y + r), at(q, r, y + r), at(q, -r, y + r)], -99, METAL, IRON, 0);
    }
  }
  for (let i = 0; i <= n; i++) {
    const s = Math.min(L - 0.05, Math.max(0.05, (L * i) / n)), [dx, dz] = b.line.way(s, 1), c = at(s, 0, 0);
    const ring = (r: number, y: number): number[][] => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([u, v]) => [c[0] + (dx * u - dz * v) * r, c[1] + y, c[2] + (dz * u + dx * v) * r]);
    const tube = (r0: number, y0: number, r1: number, y1: number): void => { const a = ring(r0, y0), e = ring(r1, y1); for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; draw([(a[k][0] + a[j][0]) / 2 - c[0], 0, (a[k][2] + a[j][2]) / 2 - c[2]], [a[k], e[k], e[j], a[j]], -99, METAL, IRON, 0); } };
    tube(0.028, 0, 0.028, 0.97); tube(0.028, 0.97, 0.05, 1.02); tube(0.05, 1.02, 0.02, 1.08);
  }
}
