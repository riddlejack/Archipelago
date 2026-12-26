// WHAT KIND OF BRIDGE. A draft laid the same slab of concrete over every river. The map often says better: that a bridge is of wood and has a roof (Lucerne's
// Kapellbrücke, the covered bridges of Vermont), stands on arches of stone, or is a few planks for walkers. Here such a one is built as what it is; the rules are
// those of photocopy/bridges.py (_kind), the shapes those of photocopy/spans.py, both told in fewer words. What the map says nothing of stays a slab.
import { builtOf, facing, type Quad } from './quays';
import { told, within, type Plot, type Shape } from './plot';
import { Line } from './roads-net';
import type { Span } from './roads-decks';

const STONE = 1, SLATE = 4, WOOD = 8, BRICK = 9, DRY = -1e4;
const tone = (r: number, g: number, b: number): number[] => [r, g, b].map((v) => Math.round(Math.sqrt(v) * 255));
/** wood that has stood in the rain for a hundred years, the same under a roof, barn red and white; shingles, tiles gone brown */
const GREY = tone(0.17, 0.135, 0.1), DARK = tone(0.085, 0.06, 0.042), RED = tone(0.2, 0.035, 0.026), WHITE = tone(0.62, 0.6, 0.55), BARE = tone(0.24, 0.19, 0.14), SHINGLE = tone(0.1, 0.09, 0.08), TILES = tone(0.16, 0.085, 0.055);

export interface Kind { as: 'covered' | 'arches' | 'timber'; /** from one pier to the next */ span: number; /** how broad the map says it is */ width: number | null; brick: boolean; /** where its piers stand along it, if the map has them */ piers?: number[] }
interface Told { s: Shape; tags: Record<string, string> }

/** All that the map tells of bridges: their outlines, and the ways over them. */
export function toldOf(plot: Plot): Told[] {
  const out: Told[] = [];
  for (const s of plot.map.infrastructure ?? []) {
    if (s.kind === 1) continue;
    const tags = told<Record<string, string>>(s.props, 'source_tags') ?? {}, c = String(s.props.class ?? '');
    if (s.props.subtype === 'bridge' || tags.bridge || tags.man_made === 'bridge') out.push({ s, tags: { ...tags, name: String(s.props['@name'] ?? ''), class: c, surface: tags.surface ?? String(s.props.surface ?? '') } });
  }
  return out;
}

/** Whether that is said of a roof over the whole way: by its kind, or by what people call it. */
const roofed = (t: Record<string, string>): boolean => t.covered === 'yes' || /covered/.test(`${t.bridge ?? ''} ${t.class ?? ''} ${t['bridge:structure'] ?? ''}`) || /\bcovered bridge(?! (road|street|lane|rd|st)\b)|pont couvert|gedeckte.*br.cke|ponte coperto/i.test(`${t['bridge:name'] ?? ''} ${t.name ?? ''}`);
const TIMBER = /wood|timber/;
/** A covered bridge is often drawn as a house as well, right over the road. That house is the bridge: it is taken out, and the bridge told that it has a roof. */
export function unhoused(map: Plot['map']): Shape[] {
  const all = map.building ?? [], gone = new Set<Shape>();
  for (const s of map.infrastructure ?? []) {
    if (s.kind !== 2 || s.props.subtype !== 'bridge' || s.p.length !== 1) continue;
    const tags = told<Record<string, string>>(s.props, 'source_tags') ?? {}, known = roofed({ ...tags, class: String(s.props.class ?? '') }), l = new Line(s.p[0]);
    if ((!known && !TIMBER.test(`${tags.surface ?? ''} ${tags.material ?? ''}`)) || l.length < 5 || l.length > 300) continue;
    // (a house that holds all of its middle and is hardly broader than a road)
    const over = all.filter((b) => b.kind === 3 && b.p[0] && [0.3, 0.5, 0.7].every((f) => within(b.p, ...l.at(l.length * f))) && Math.abs(area(b.p[0])) < (l.length + 8) * 12);
    if (!over.length) continue;
    for (const b of over) gone.add(b);
    s.props = { ...s.props, source_tags: JSON.stringify({ ...tags, covered: 'yes' }) };
  }
  return gone.size ? all.filter((b) => !gone.has(b)) : all;
}
const area = (r: ArrayLike<number>): number => { let a = 0; for (let k = 0, j = r.length - 2; k < r.length; j = k, k += 2) a += r[j] * r[k + 1] - r[k] * r[j + 1]; return a / 2; };
/** The middles of those that stand there for certain, however little there is to go over: the survey often has the bridge itself for ground. */
export function certain(plot: Plot): (x: number, z: number) => boolean {
  const lines = toldOf(plot).filter((q) => q.s.kind === 2 && roofed(q.tags) && TIMBER.test(`${q.tags.surface} ${q.tags.material ?? ''} ${q.tags.class}`.replace('covered', 'wood'))).flatMap((q) => q.s.p);
  return (x, z) => lines.some((l) => off(l, x, z) < 1);
}

const off = (line: ArrayLike<number>, x: number, z: number): number => {
  let d = Infinity;
  for (let i = 0; i + 3 < line.length; i += 2) {
    const u = line[i + 2] - line[i], v = line[i + 3] - line[i + 1], k = Math.min(1, Math.max(0, ((x - line[i]) * u + (z - line[i + 1]) * v) / (u * u + v * v || 1)));
    d = Math.min(d, Math.hypot(x - line[i] - u * k, z - line[i + 1] - v * k));
  }
  return d;
};
/** The year it was begun, as the map writes it: 1882-05, 134, ~1450, C13. */
export function since(t: Record<string, string>): number | null {
  const s = t.start_date ?? '', m = /^\D{0,8}?(\d{3,4})(?!\d)/.exec(s), c = /\bC(\d{1,2})\b/.exec(s);
  return m ? +m[1] : c ? 100 * (+c[1] - 1) : /roman/.test(t['historic:civilization'] ?? '') ? 100 : null;
}

/** What the tags say it is, or null where they don't. `road`: cars go over it. `old`: in an old town. */
export function kindOf(t: Record<string, string>, b: { length: number; road: boolean; rail: boolean; wet: boolean; old: boolean; small: boolean }): Kind | null {
  const s = ['bridge:structure', 'structure', 'bridge', 'class'].map((k) => t[k] ?? '').join(' ').toLowerCase(), L = b.length, made = `${t.material ?? ''} ${t['bridge:material'] ?? ''}`.toLowerCase(), wood = /wood|timber/.test(`${t.surface ?? ''} ${made}`);
  const width = Number.parseFloat(t.width ?? ''), steel = /steel|iron|metal|concrete/.test(`${made} ${t.surface === 'metal' ? 'metal' : ''}`) || /eisern|\b(iron|steel|fer|ferro|hierro)\b/i.test(t.name ?? ''), kind = (as: Kind['as'], span: number): Kind => ({ as, span, width: width > 1 && width < 30 ? width : null, brick: /brick/.test(made) });
  if (b.rail || L < 4) return null;
  // (the roofed deck from a station over the street before it is of steel and glass)
  if (roofed(t) && !steel && L < 300 && (b.road || wood) && (wood || b.wet)) return kind('covered', b.road ? 30 : 8.5);
  if (/suspension|stayed|truss|cantilever|movable|swing|lift|bascule|trestle|floating|boardwalk|tied|bow/.test(s)) return null;
  const begun = since(t), listed = Object.keys(t).some((k) => /^(heritage|ref:mhs|listed)/.test(k)) || !!t.historic || (begun !== null && begun < 1900), blank = !s.replace(/yes|bridge|viaduct|\s/g, ''), arch = /arch|aqueduct|humpback/.test(s), masonry = /stone|brick|masonry|granite|limestone|sandstone/.test(made);
  if (!steel && !wood && L < 700) {
    if (masonry && (blank || arch)) return kind('arches', listed ? 17 : 14);
    if (begun !== null && begun < 1780 && (blank || arch)) return kind('arches', 17);
    if (arch && (listed || /humpback/.test(s) || (b.old && L < 120) || (L < 45 && b.road && b.small && begun === null))) return kind('arches', 17);
    if (blank && b.old && listed) return kind('arches', 17);
  }
  if (wood && !b.road && L < 90) return kind('timber', 8);
  return null;
}

/** Of every span what it is. A pavement that lies on a road's bridge has none of its own. */
export function kindsOf(all: readonly Span[], plot: Plot): (Kind | null)[] {
  const known = toldOf(plot), stands = (plot.map.infrastructure ?? []).filter((s) => s.props.class === 'bridge_support' && s.p[0]?.length).map(({ p: [p] }) => { let x = 0, z = 0; for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; } return [(2 * x) / p.length, (2 * z) / p.length]; });
  return all.map((b) => {
    if (!known.length || !b.side[0] || b.open[0] || b.open[1]) return null;
    const L = b.line.length, at = [0.25, 0.5, 0.75].map((f) => b.line.at(L * f)), [x, z] = at[1];
    if (plot.roadway?.(x, z) != null) return null; // (one that somebody has built by hand)
    let tags: Record<string, string> = {};
    const mine = known.filter(({ s }) => (s.kind === 3 ? at.every(([p, q]) => within(s.p, p, q)) : at.every(([p, q]) => s.p.some((l) => off(l, p, q) < 1))));
    for (const m of [...mine.filter((q) => q.s.kind === 3), ...mine.filter((q) => q.s.kind !== 3)]) tags = { ...tags, ...Object.fromEntries(Object.entries(m.tags).filter(([, v]) => v !== '')), ...(tags['bridge:structure'] && !m.tags['bridge:structure'] ? { 'bridge:structure': tags['bridge:structure'] } : {}) };
    const kind = mine.length ? kindOf(tags, { length: L, road: !!b.way, rail: !!b.road.rail, wet: b.wet, old: plot.old, small: !/^(motorway|trunk|primary)/.test(b.road.cls) }) : null;
    if (kind) {
      const s = stands.map(([p, q]) => b.line.near(p, q)).filter((q) => q.d < Math.max(...b.side) + 1 && q.s > 3 && q.s < L - 3).map((q) => q.s).sort((p, q) => p - q);
      kind.piers = s.filter((v, i) => !i || v - s[i - 1] > 3); // (a pier may be drawn as two posts side by side)
    }
    return kind;
  });
}

/** Where the bed or the water's top lies there. */
type Under = (x: number, z: number) => { low: number; water: number | null };

/** Builds it, and says how far it reaches to either side; or null, where it can't stand there as that. */
export function raise(k: Kind, b: Span, plot: Plot, draw: Quad, under: Under): [number, number] | null {
  let [hl, hr] = b.side;
  if (!b.way && k.width) hl = hr = Math.max(hl, Math.min(k.width / 2, k.as === 'arches' ? 8 : 3));
  if (k.as === 'covered') hl = hr = Math.max(hl, hr, b.way ? 2.4 : 1.35);
  const done = k.as === 'arches' ? arches(k, b, plot, draw, under, hl, hr) : k.as === 'covered' ? covered(k, b, plot, draw, under, hl) : timber(b, draw, under, hl, hr);
  return done ? [hl, hr] : null;
}

const stations = (line: Line, step: number): number[] => { const L = line.length, n = Math.max(1, Math.ceil(L / step)); return [...Array.from({ length: n + 1 }, (_, i) => (L * i) / n), ...line.s.subarray(1, line.n - 1)].sort((p, q) => p - q).filter((v, i, l) => !i || v - l[i - 1] > 0.15); };

/** The pens all three are drawn with: a bar along the bridge, an upright post, a leaning one. */
function tools(b: Span, draw: Quad) {
  const face = facing(draw), P = (s: number, t: number, y: number): number[] => { const [x, z] = b.line.at(s, t); return [x, b.deck(s) + y, z]; }, side = (s: number): [number, number] => { const [u, v] = b.line.way(s, 1); return [-v, u]; };
  /** from t0 to t1 across, y0 to y1 over the deck */
  const beam = (S: number[], t0: number, t1: number, y0: number, y1: number, stuff: number, col: number[], size = 0, ends = true): void => {
    for (let i = 0; i + 1 < S.length; i++) {
      const [a, c] = [S[i], S[i + 1]], n = side((a + c) / 2);
      face([-n[0], 0, -n[1]], [P(a, t0, y0), P(a, t0, y1), P(c, t0, y1), P(c, t0, y0)], DRY, stuff, col, size);
      face([n[0], 0, n[1]], [P(a, t1, y0), P(a, t1, y1), P(c, t1, y1), P(c, t1, y0)], DRY, stuff, col, size);
      face([0, 1, 0], [P(a, t0, y1), P(a, t1, y1), P(c, t1, y1), P(c, t0, y1)], DRY, stuff, col);
      face([0, -1, 0], [P(a, t0, y0), P(a, t1, y0), P(c, t1, y0), P(c, t0, y0)], DRY, stuff, col);
    }
    if (ends) for (const [s, d] of [[S[0], -1], [S[S.length - 1], 1]]) { const w = b.line.way(s, 1); face([w[0] * d, 0, w[1] * d], [P(s, t0, y0), P(s, t0, y1), P(s, t1, y1), P(s, t1, y0)], DRY, stuff, col); }
  };
  /** a square stake from foot to head, which need not stand over each other: places are x, height, z */
  const stake = (f: number[], h: number[], r: number, water: number, stuff: number, col: number[], w: [number, number]): void => {
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => [(p * w[0] - q * w[1]) * r, (p * w[1] + q * w[0]) * r]);
    for (let i = 0; i < 4; i++) { const p = c[i], q = c[(i + 1) % 4]; face([p[0] + q[0], 0, p[1] + q[1]], [[f[0] + p[0], f[1], f[2] + p[1]], [h[0] + p[0], h[1], h[2] + p[1]], [h[0] + q[0], h[1], h[2] + q[1]], [f[0] + q[0], f[1], f[2] + q[1]]], water, stuff, col); }
  };
  return { face, P, side, beam, stake };
}
/** the floor of planks, and its underside */
function planks(b: Span, draw: Quad, S: number[], w0: number, w1: number, thick: number, col = BARE): void {
  const { face, P } = tools(b, draw);
  for (let i = 0; i + 1 < S.length; i++) {
    face([0, 1, 0], [P(S[i], -w0, 0), P(S[i], w1, 0), P(S[i + 1], w1, 0), P(S[i + 1], -w0, 0)], DRY, WOOD, col);
    face([0, -1, 0], [P(S[i], -w0, -thick), P(S[i], w1, -thick), P(S[i + 1], w1, -thick), P(S[i + 1], -w0, -thick)], DRY, WOOD, DARK);
  }
}
/** the frames of piles it stands on */
function piles(b: Span, draw: Quad, under: Under, w: number, span: number, thick: number, legs: number, col: number[]): void {
  const { stake, P } = tools(b, draw), L = b.line.length, n = Math.floor(L / span);
  for (let i = 1; i <= n; i++) {
    const s = (L * i) / (n + 1), mid = b.line.at(s), { low, water } = under(...mid), top = b.deck(s) - thick, way = b.line.way(s, 1);
    if (top - low < 0.8) continue;
    for (let j = 0; j < legs; j++) {
      const t = legs < 2 ? 0 : (j / (legs - 1)) * 2 - 1, lean = Math.min(0.9, (top - low) * 0.12) * t, f = b.line.at(s, t * w * 0.92 + lean), h = b.line.at(s, t * w * 0.92);
      stake([f[0], low - 2, f[1]], [h[0], top, h[1]], 0.15, water ?? DRY, WOOD, col, way);
    }
    const a = P(s, -w - 0.25, 0), c = P(s, w + 0.25, 0), u = b.line.way(s, 1);
    // the beam that lies on them
    const { face } = tools(b, draw), h0 = top - 0.02, h1 = top - 0.34;
    for (const d of [-1, 1]) face([u[0] * d, 0, u[1] * d], [[a[0] + u[0] * 0.16 * d, h1, a[2] + u[1] * 0.16 * d], [a[0] + u[0] * 0.16 * d, h0, a[2] + u[1] * 0.16 * d], [c[0] + u[0] * 0.16 * d, h0, c[2] + u[1] * 0.16 * d], [c[0] + u[0] * 0.16 * d, h1, c[2] + u[1] * 0.16 * d]], DRY, WOOD, col);
    for (const [e, d] of [[a, -1], [c, 1]] as const) { const nn: [number, number] = [-u[1] * d, u[0] * d]; face([nn[0], 0, nn[1]], [[e[0] - u[0] * 0.16, h1, e[2] - u[1] * 0.16], [e[0] - u[0] * 0.16, h0, e[2] - u[1] * 0.16], [e[0] + u[0] * 0.16, h0, e[2] + u[1] * 0.16], [e[0] + u[0] * 0.16, h1, e[2] + u[1] * 0.16]], DRY, WOOD, col); }
  }
}

/** Boards to the breast and posts above them for walkers, as in Switzerland; for a road closed walls like a barn's, as in New England. Over both a steep roof. */
function covered(k: Kind, b: Span, plot: Plot, draw: Quad, under: Under, w: number): boolean {
  const { face, P, beam, stake } = tools(b, draw), L = b.line.length, S = stations(b.line, 6), road = !!b.way, lands = /^(US|CA)$/.test(plot.kit.cc), high = road ? 4.4 : 2.55, W = w + 0.12, thick = road ? 0.8 : 0.5;
  const luck = Math.abs(Math.round(b.line.x[0] * 7 + b.line.z[0] * 13)) % 5, wall = !road ? GREY : lands ? [RED, GREY, GREY, WHITE, RED][luck] : GREY, roof = lands ? SHINGLE : TILES, over = W + (road ? 0.55 : 0.75), ridge = high + W * (road ? 0.75 : 0.95), eaves = high - (ridge - high) * ((over - W) / W);
  const up = road ? high * (lands ? 0.86 : 0.6) : 1.12;
  planks(b, draw, S, w, w, thick);
  for (const e of [-1, 1]) {
    const t0 = e < 0 ? -W - 0.06 : W - 0.06, t1 = t0 + 0.12;
    beam(S, t0, t1, -thick, up, WOOD, wall, 9);
    beam(S, t0 - 0.05, t1 + 0.05, up, up + 0.09, WOOD, wall); // the rail on it
    beam(S, t0 - 0.03, t1 + 0.03, high - 0.26, high, WOOD, DARK);
    const n = Math.max(2, Math.round(L / 3));
    for (let i = 0; i <= n; i++) { const s = 0.12 + ((L - 0.24) * i) / n, a = P(s, (t0 + t1) / 2, up), c = P(s, (t0 + t1) / 2, high - 0.2); stake(a, c, 0.09, DRY, WOOD, wall, b.line.way(s, 1)); }
  }
  // the roof: two slopes, and their boards from below
  for (let i = 0; i + 1 < S.length; i++) for (const e of [-1, 1]) {
    const [a, c] = [S[i] - (i ? 0 : 0.5), S[i + 1] + (i + 2 < S.length ? 0 : 0.5)], R = (s: number, t: number, y: number): number[] => { const p = P(s, t, y), d = s < 0 ? s : s > L ? s - L : 0; if (!d) return p; const v = b.line.way(s < 0 ? 0 : L, 1); return [p[0] + v[0] * d, p[1], p[2] + v[1] * d]; }, [u, v] = b.line.way((S[i] + S[i + 1]) / 2, 1), out = [-v * e, u * e], q = [R(a, e * over, eaves), R(a, 0, ridge), R(c, 0, ridge), R(c, e * over, eaves)];
    face([out[0], 1, out[1]], q, DRY, SLATE, roof);
    face([-out[0], -1, -out[1]], q.map(([x, y, z]) => [x, y - 0.1, z]), DRY, WOOD, DARK);
    face([out[0], 0, out[1]], [q[0], q[3], [q[3][0], q[3][1] - 0.1, q[3][2]], [q[0][0], q[0][1] - 0.1, q[0][2]]], DRY, WOOD, wall);
  }
  // the gables, boarded down to the head of the way
  for (const [s, d] of [[0, -1], [L, 1]]) {
    const v = b.line.way(s, 1), head = road ? high * 0.84 : high - 0.1, look = [v[0] * d, 0, v[1] * d];
    for (const e of [1, -1]) { // from outside and from within
      const o = 0.04 * d * e, g = (t: number, y: number): number[] => { const p = P(s, t, y); return [p[0] + v[0] * o, p[1], p[2] + v[1] * o]; }, l = look.map((q) => q * e);
      face(l, [g(-W, head), g(-W, high), g(W, high), g(W, head)], DRY, WOOD, wall, 9);
      face(l, [g(-W, high), g(-W * 0.02, ridge - 0.05), g(W * 0.02, ridge - 0.05), g(W, high)], DRY, WOOD, wall, 9);
    }
  }
  if (!road) { piles(b, draw, under, W, k.span, thick, 4, GREY); return true; }
  // a road's one rests on stone: at its ends, and between them where it is long
  const built = builtOf(plot.kit.cc), n = Math.floor(L / k.span), at = k.piers?.length ? k.piers : Array.from({ length: n }, (_, i) => (L * (i + 1)) / (n + 1));
  for (const s of [0.5, ...at, L - 0.5]) {
    const { low, water } = under(...b.line.at(s)), top = b.deck(s) - thick;
    if (top - low > 0.4) block(b, draw, s, 0.7, -W - 0.3, W + 0.3, low - 2, top, water ?? DRY, STONE, built.stuff === STONE ? built.face : tone(0.25, 0.235, 0.21), 19);
  }
  return true;
}

/** a body of masonry under the deck: `r` to and fro along the bridge, from t0 to t1 across it */
function block(b: Span, draw: Quad, s: number, r: number, t0: number, t1: number, low: number, top: number, water: number, stuff: number, col: number[], size: number, nose = 0): void {
  const { face } = tools(b, draw), [u, v] = b.line.way(s, 1), m = b.line.at(s), at = (a: number, t: number): [number, number] => [m[0] + u * a - v * t, m[1] + v * a + u * t];
  // (against the stream and with it a pier of old comes to a point)
  const ring = nose ? [at(-r, t0), at(0, t0 - nose), at(r, t0), at(r, t1), at(0, t1 + nose), at(-r, t1)] : [at(-r, t0), at(r, t0), at(r, t1), at(-r, t1)];
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], n = [(p[0] + q[0]) / 2 - m[0], 0, (p[1] + q[1]) / 2 - m[1]]; face(n, [[p[0], low, p[1]], [p[0], top, p[1]], [q[0], top, q[1]], [q[0], low, q[1]]], water, stuff, col, size); });
  const [a, c, d, e] = nose ? [at(-r, t0), at(r, t0), at(r, t1), at(-r, t1)] : ring;
  face([0, 1, 0], [a, c, d, e].map((p) => [p[0], top, p[1]]), DRY, stuff, col);
  if (nose) for (const [x, y, z] of [[at(-r, t0), at(0, t0 - nose), at(r, t0)], [at(-r, t1), at(0, t1 + nose), at(r, t1)]]) { const h = [(x[0] + z[0]) / 2, (x[1] + z[1]) / 2], lift = Math.min(1.2, nose); for (const [p, q] of [[x, y], [y, z]]) face([(p[0] + q[0]) / 2 - h[0], 1, (p[1] + q[1]) / 2 - h[1]], [[p[0], top, p[1]], [h[0], top + lift, h[1]], [h[0], top + lift, h[1]], [q[0], top, q[1]]], DRY, stuff, col); }
}

/** Round arches of cut stone with a ring of their own, piers that come to a point in the water, solid parapets. */
function arches(k: Kind, b: Span, plot: Plot, draw: Quad, under: Under, hl: number, hr: number): boolean {
  const L = b.line.length, look = builtOf(plot.kit.cc), brick = k.brick || look.stuff === BRICK, stuff = brick ? BRICK : STONE, col = look.stuff === STONE || look.stuff === BRICK ? look.face : tone(0.42, 0.38, 0.31), cap = look.cap, size = brick ? 4 : 19, thick = 0.75 + 0.02 * Math.min(k.span, 40);
  // where there is room for them: from bank to bank, the deck stands well over the ground or the water
  const m = Math.max(4, Math.ceil(L / 0.7)), at = (i: number): number => (L * i) / m, down = Array.from({ length: m + 1 }, (_, i) => { const u = under(...b.line.at(at(i))); return u.water ?? u.low; }), room = down.map((y, i) => b.deck(at(i)) - thick - y);
  let i0 = 0, i1 = m;
  while (i0 < m && room[i0] < 0.9) i0++;
  while (i1 > i0 && room[i1] < 0.9) i1--;
  const a0 = Math.max(at(i0), 0.8), a1 = Math.min(at(i1), L - 0.8);
  if (a1 - a0 < 3) return false;
  // (by the map's own piers where it has them all, else as many as such a bridge has as a rule)
  const real = (k.piers ?? []).filter((s) => s > a0 + 2 && s < a1 - 2), gaps = [a0, ...real, a1].slice(1).map((v, i) => v - [a0, ...real][i]), sure = real.length > 0 && Math.min(...gaps) > (0.45 * (a1 - a0)) / gaps.length && Math.max(...gaps) < Math.min(45, 2.6 * ((a1 - a0) / gaps.length)), n = sure ? gaps.length : Math.max(1, Math.round((a1 - a0) / k.span)), each = (a1 - a0) / n, pier = n > 1 ? Math.min(3.4, 0.9 + each * 0.1) : 0;
  const cut = sure ? [a0, ...real, a1] : Array.from({ length: n + 1 }, (_, i) => a0 + each * i);
  const bays = Array.from({ length: n }, (_, i) => {
    const s0 = cut[i] + (i ? pier / 2 : 0), s1 = cut[i + 1] - (i + 1 < n ? pier / 2 : 0), mid = (s0 + s1) / 2, crown = b.deck(mid) - thick, foot = Math.min(...down.slice(Math.round((s0 / L) * m), Math.round((s1 / L) * m) + 1)), rise = Math.min((s1 - s0) / 2, Math.max(0.5, crown - foot - 0.15));
    return { s0, s1, mid, spring: crown - rise, rise };
  });
  if (bays.every((q) => q.rise < 0.9)) return false;
  /** the underside of the arches there, or null in a pier or a bank */
  const soffit = (s: number): number | null => { const q = bays.find((v) => s >= v.s0 && s <= v.s1); if (!q) return null; const x = (2 * (s - q.mid)) / (q.s1 - q.s0); return q.spring + q.rise * Math.sqrt(Math.max(0, 1 - x * x)); };
  const { face, side, beam } = tools(b, draw), S = [...new Set([...stations(b.line, 5), ...bays.flatMap((q) => Array.from({ length: 19 }, (_, i) => q.mid - ((q.s1 - q.s0) / 2) * Math.cos((Math.PI * i) / 18)))])].sort((p, q) => p - q), Y = (s: number, t: number, y: number): number[] => { const [x, z] = b.line.at(s, t); return [x, y, z]; };
  const low = (s: number): number => under(...b.line.at(s)).low - 2, wet = (s: number): number => under(...b.line.at(s)).water ?? DRY;
  for (let i = 0; i + 1 < S.length; i++) {
    const [a, c] = [S[i], S[i + 1]];
    if (c - a < 1e-3) continue;
    const mid = (a + c) / 2, open = soffit(mid) !== null, ya = open ? soffit(a) ?? soffit(a + 1e-3) ?? soffit(mid)! : low(mid), yc = open ? soffit(c) ?? soffit(c - 1e-3) ?? soffit(mid)! : low(mid), nn = side(mid), w = open ? DRY : wet(mid);
    for (const [t, e] of [[-hl, -1], [hr, 1]]) {
      face([nn[0] * e, 0, nn[1] * e], [Y(a, t, ya), Y(a, t, b.deck(a)), Y(c, t, b.deck(c)), Y(c, t, yc)], w, stuff, col, size);
      if (!open) continue;
      // its ring of wedges stands a little proud
      const q = bays.find((v) => mid >= v.s0 && mid <= v.s1)!, r = Math.min(0.55, thick * 0.72), out = (s: number): [number, number] => { const x = (2 * (s - q.mid)) / (q.s1 - q.s0), y = Math.sqrt(Math.max(0, 1 - x * x)), l = Math.hypot(x, y) || 1; return [s + (x / l) * r, q.spring + q.rise * y + (y / l) * r]; }, [oa, pa] = out(a), [oc, pc] = out(c), T = t + 0.05 * e;
      face([nn[0] * e, 0, nn[1] * e], [Y(a, T, ya), Y(oa, T, pa), Y(oc, T, pc), Y(c, T, yc)], DRY, stuff, cap);
      face([0, -1, 0], [Y(a, t, ya), Y(a, T, ya), Y(c, T, yc), Y(c, t, yc)], DRY, stuff, cap);
    }
    if (open) { const d = b.line.way(mid, 1), slope = (yc - ya) / (c - a); face([d[0] * slope, -1, d[1] * slope], [Y(a, -hl, ya), Y(a, hr, ya), Y(c, hr, yc), Y(c, -hl, yc)], DRY, stuff, col, size); }
  }
  // what stands between two arches, and the two banks' ends of them
  const foot = (s: number, r: number, top: number, nose: number): void => { const u = under(...b.line.at(s)); if (top > u.low) block(b, draw, s, r, -hl, hr, u.low - 2, top, u.water ?? DRY, stuff, col, size, nose); };
  for (let i = 1; i < n; i++) foot(cut[i], pier / 2, Math.max(bays[i - 1].spring, bays[i].spring) + 0.02, Math.min(hl + hr, pier) * 0.8);
  for (const [s, y] of [[bays[0].s0 - 0.3, bays[0].spring], [bays[n - 1].s1 + 0.3, bays[n - 1].spring]]) foot(s, 0.3, y + 0.02, 0);
  // the way over it, and its parapets with their coping
  const F = stations(b.line, 5), h = b.way ? 1.0 : 0.95, inner = 0.34;
  for (let i = 0; i + 1 < F.length; i++) face([0, 1, 0], [Y(F[i], -hl, b.deck(F[i])), Y(F[i], hr, b.deck(F[i])), Y(F[i + 1], hr, b.deck(F[i + 1])), Y(F[i + 1], -hl, b.deck(F[i + 1]))], DRY, stuff, cap, brick ? size : 30);
  if (b.way) { const r = b.way.half; if (hl - r > 0.7) beam(F, -hl, -r, 0, 0.13, stuff, cap, 30); if (hr - r > 0.7) beam(F, r, hr, 0, 0.13, stuff, cap, 30); }
  for (const [t0, t1] of [[-hl, -hl + inner], [hr - inner, hr]]) { beam(F, t0, t1, -0.02, h, stuff, col, size); beam(F, t0 - 0.07, t1 + 0.07, h, h + 0.13, STONE, cap); }
  return true;
}

/** A few planks on two beams, for walkers. */
function timber(b: Span, draw: Quad, under: Under, hl: number, hr: number): boolean {
  const { P, beam, stake } = tools(b, draw), L = b.line.length, S = stations(b.line, 6);
  planks(b, draw, S, hl, hr, 0.1);
  for (const t of [-hl * 0.66, hr * 0.66]) beam(S, t - 0.13, t + 0.13, -0.46, -0.08, WOOD, GREY);
  for (const [t0, t1] of [[-hl, -hl + 0.09], [hr - 0.09, hr]]) {
    beam(S, t0, t1, -0.16, 0.03, WOOD, GREY);
    beam(S, t0 - 0.02, t1 + 0.02, 0.98, 1.06, WOOD, GREY); beam(S, t0 + 0.02, t1 - 0.02, 0.5, 0.6, WOOD, GREY);
    const n = Math.max(1, Math.round(L / 1.9));
    for (let i = 0; i <= n; i++) { const s = 0.08 + ((L - 0.16) * i) / n; stake(P(s, (t0 + t1) / 2, -0.16), P(s, (t0 + t1) / 2, 1.0), 0.05, DRY, WOOD, GREY, b.line.way(s, 1)); }
  }
  piles(b, draw, under, (hl + hr) / 2, 8, 0.46, 2, GREY);
  return true;
}
