// TREES OF A DRAFT: those the map has one by one, and the rest sown where woods, scrub, gardens and streets are, in the kinds and sizes that
// the kit says grow there.
import { linear, saw } from './facts-put';
import { PORCH } from './houses-fronts';
import { tops, type Leaves } from './canopy';
import { ASPHALT, BED, FOREST, GRASS, LAWNED, PAVING, PITCH, SCRUB, SOIL, green, spot, type Grounds } from './ground';
import { RINGS, dice, within, type Kit, type Part, type Plot } from './plot';
import { Files } from './roads-net';
import { lumps } from './raster';
import { fill } from './roads-field';
import type { Seen } from './sat';

type Kind = Kit['trees']['kinds'][number];
const MOST = 210_000;

/** the spruce, the cypress and the juniper among the plain shapes (NAMES in photocopy/trees.py) */
const CONES = new Set([1, 3, 14]);
const PINE = 7;
/** (nobody plants one in a pavement: broad and leafy to the ground, it shuts a lane) */
const SHRUB = 4;
/** Countries whose towns in the wet tropics have grown solid: few yards are left for a palm. */
const DENSE = /^(SG|HK|MO|TW|JP|CN|US)$/;

/** What stands along streets and in gardens. What grew shut in by a wood has a ball of leaves on a bare pole: among houses stands the form that had room, or none
 *  (in Naperville one stood over the roofs). And where few yards have a pine, a whole street of them is nobody's street: the lots fall patch by patch. */
export function roomy(l: Kind[], w: Kind['where'], library: unknown): Kind[] {
  if (w === 'wood') return l;
  const lent = (k: Kind) => (k.kind >= 64 ? (library as { id?: string; look?: string }[] | undefined)?.[k.kind - 64] : undefined);
  const open = l.filter((k) => !/-crowded$/.test(lent(k)?.id ?? '')), sum = (q: Kind[]): number => q.reduce((a, k) => a + k.share, 0), pines = open.filter((k) => k.kind === PINE || lent(k)?.look === 'pine');
  if (!open.length) return l;
  return w === 'garden' && sum(pines) < 0.2 * sum(open) ? open.map((k) => (pines.includes(k) ? { ...k, share: k.share * 0.25 } : k)) : open;
}

/** Where trees were measured, x, z, height and crown, and how far out; and how far out by a laser, which misses none. */
export interface Stood { trees: number[][]; covers: number; laser?: number }
/** As tall as a street's tree may be, metres, that a map of crowns seen from space knows nothing of. */
const UNSEEN = 6;
/** How near a measured tree a row's may stand, metres. */
const BESIDE = 15;
/** The map of canopies has trees lower and slimmer than photos of 26 towns show them. */
const FULLER = 1.15;
/** Which of the trees that a draft has set still stand once those within `reach` have been measured. A map of crowns read from space misses the thin ones: a whole row of a street went, which the photo
 *  showed. So those the map tells of (`kept` 2) stay where a laser did not look and no measured tree stands in their place, no taller than such a one may be; and so do the rows of streets (1), which are a guess, where
 *  a measured one is near. (Without that a row stood before the camera on many an open road: over 266 photos of 26 towns no rows at all were nearer to what the photos show than all of them, and with these the same is true and more of the real trees are met.) */
export function outlasting<T extends { x: number; z: number; h: number; r: number }>(all: readonly T[], kept: (t: T) => 0 | 1 | 2, stood: Stood, reach: number): T[] {
  const S = 16, at = new Map<number, number[][]>(), key = (i: number, j: number): number => i * 65536 + j;
  for (const t of stood.trees) { const k = key(Math.floor(t[0] / S), Math.floor(t[1] / S)), l = at.get(k); if (l) l.push(t); else at.set(k, [t]); }
  const near = (t: T, far: (r: number) => number): boolean => {
    const i = Math.floor(t.x / S), j = Math.floor(t.z / S);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (at.get(key(i + a, j + b))?.some(([x, z, , r]) => Math.hypot(x - t.x, z - t.z) < far(r))) return true;
    return false;
  };
  return all.filter((t) => {
    const e = Math.max(Math.abs(t.x), Math.abs(t.z));
    if (e >= reach) return true;
    const k = kept(t);
    if (e < (stood.laser ?? 0) || !k || near(t, (r) => Math.min(S, Math.max(5, r + 2))) || (k === 1 && !near(t, () => BESIDE))) return false;
    if (t.h > UNSEEN) { t.r *= UNSEEN / t.h; t.h = UNSEEN; }
    return true;
  });
}

/** How high the lowest boughs hang over people and over cars, metres, and how much taller than measured a tree is drawn for that. */
const HEAD = 2.3, ROOF = 3.2, RAISED = 1.35;
/** A measured tree beside or over a street, as whoever looks after the street keeps it: `foot` is the share of its height that is bare stem. It is a little taller than was measured, if its boughs would hang into the
 *  way, and where that is not enough its crown ends a metre in over the tar, which begins `off` metres from it. (Read from space it is as low as it is broad, and one drawn so hung down to the bonnets of the cars.) */
export function trimmed(h: number, r: number, foot: number, off: number, walked: boolean): [h: number, r: number] {
  const over = off < r, need = over ? ROOF : walked ? HEAD : 0;
  if (h * foot >= need) return [h, r];
  const H = Math.min(h * RAISED, need / foot);
  return [H, over && H * foot < need - 0.01 ? Math.max(Math.min(r, off + 1), H * 0.16) : r];
}

/** What it asks of the ground. */
export type Soil = Pick<Grounds, 'classes' | 'low' | 'built'>;
export function trees(plot: Plot, on: Soil, sats: (Seen | null)[], barred: number[][][] = [], leaves: Leaves | null = null): Part & { count: number; /** how many stand where the map of canopies has one */ measured: number; /** x, z and how thick, of every trunk a street's length off */ trunks: number[][] } {
  // (in the towns of the tundra somebody keeps a birch or a larch alive here and there; nobody plants limes along the streets)
  const { kit, frame } = plot, polar = kit.biome === 11, homes = plot.living === 'suburb' && LAWNED.test(kit.cc), hot = kit.biome === 1 || kit.biome === 2 || kit.biome === 7;
  // (in the tropics no cone of dark needles stands in a yard, and no cherry that needs a winter to flower)
  const fits = (k: Kind, w: Kind['where']): boolean => { const l = k.kind >= 64 ? (kit.trees.library as unknown as { id?: string; look?: string; flute?: number }[] | undefined)?.[k.kind - 64] : undefined; if (w !== 'wood' && (l?.flute ?? 0) > 2) return false; /* (nor does a kapok put its buttresses into a pavement) */ return !hot || !(/^prunus-(yedo|avium|serr)/.test(l?.id ?? '') || (w !== 'wood' && (CONES.has(k.kind) || /spruce|cypress|cedar|fir|juniper/.test(l?.look ?? '')))); };
  // (and in a desert town what gives the street its look is what needs no hose: the broad crowns that lists of city trees are full of stand in few places)
  const thirsty = (k: Kind): boolean => kit.biome === 13 && k.kind >= 64 && /^(ulmus|acer|populus|platanus|quercus|fraxinus|tilia)/.test((kit.trees.library as unknown as { id?: string }[] | undefined)?.[k.kind - 64]?.id ?? '');
  // (no palm lives through a frost: the kit of a low town reaches up to the rim of the Grand Canyon, and in the Andes to Machu Picchu)
  const frosty = -plot.sea > (Math.abs(frame.lat) < 24 ? 1900 : 1500), frond = (k: Kind): boolean => frosty && k.kind >= 64 && (kit.trees.library as unknown as { look?: string }[] | undefined)?.[k.kind - 64]?.look === 'palm';
  const by = (w: Kind['where']) => roomy(kit.trees.kinds.filter((k) => k.where === w && k.share > 0 && !frond(k) && !(polar && w !== 'wood' && k.r > 0.3) && fits(k, w)), w, kit.trees.library).map((k) => (w !== 'wood' && thirsty(k) ? { ...k, share: k.share * 0.12 } : k));
  const wood = by('wood'), street = by('street').length ? by('street') : wood, garden = by('garden').length ? by('garden') : street, scrub = by('scrub').length ? by('scrub') : wood, lone = roomy(wood, 'street', kit.trees.library); // (lone: what stands on open grass had room as well)
  if (!kit.trees.kinds.length) return { files: {}, doc: {}, count: 0, measured: 0, trunks: [] };
  const T: { x: number; z: number; k: Kind; h: number; r: number; s: number; d: number; c: number }[] = [];
  // every tree is drawn by lot from where on Earth it stands, so that the drafts next to this one have the same
  const [ex, ez] = frame.corner;
  let seed = 0;
  const from = (a: number, b: number, c = 0): void => { seed = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 1442695041)) | 0; seed = Math.imul(seed ^ (seed >>> 13), 1274126177); }, here = (x: number, z: number): void => from(Math.round((x - ex) / 3), Math.round((z - ez) / 3), 1);
  const rnd = () => { seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) | 0; const t = Math.imul(seed ^ (seed >>> 13), 3266489917); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; };
  // (nobody plants a spruce in a pavement: it would keep its branches at everyone's knees; and few stand in small gardens, but where all the woods are of them)
  const look = kit.trees.library as unknown as { look?: string }[] | undefined, dark = (k: Kind): boolean => CONES.has(k.kind) || k.kind >= 64 && /spruce|cypress|cedar|fir/.test(look?.[k.kind - 64]?.look ?? ''), leafy = (l: Kind[]): Kind[] => { const f = l.filter((k) => !dark(k)); return f.length ? f : l; };
  const palm = (k: Kind): number => { const l = k.kind >= 64 ? (look?.[k.kind - 64] as { look?: string; h?: number } | undefined) : undefined; return l?.look === 'palm' && (l.h ?? 0) >= 12 ? Math.max(k.h[1], 0.8 * l.h!) : 0; };
  // (the villages of the wet tropics stand in a grove of their own: coconut palms, mangoes and frangipani in every yard, their crowns far over the roofs)
  const lush = kit.biome === 1 && (plot.living !== 'city' || on.built < 0.3) && !DENSE.test(kit.cc) && !plot.old;
  // (where its crown begins; what branches at one's knees is no street tree, and what stands in paving had its lower limbs taken off, or grew past them)
  const foot = (k: Kind): number => (k.kind >= 64 ? (kit.trees.library as unknown as { base?: number }[] | undefined)?.[k.kind - 64]?.base ?? 0.3 : 0.3);
  const planted = leafy(street).filter((k, _, l) => k.kind !== SHRUB || l.length === 1).map((k) => { const under = foot(k) * Math.max(6, Math.min(k.h[1], 12)); return under < 1.6 ? { ...k, share: k.share * 0.04 } : under < 2.2 ? { ...k, share: k.share * 0.4 } : k; }), tended = kit.biome === 5 || kit.biome === 6 ? garden : garden.map((k) => (dark(k) ? { ...k, share: k.share * 0.4 } : k));
  // (royal palms are for avenues and hotels: what a village has is the coconut)
  if (lush) for (const l of [planted, tended]) for (let i = 0; i < l.length; i++) if (/^royal palm$/.test((look?.[l[i].kind - 64] as { name?: string } | undefined)?.name ?? '')) l[i] = { ...l[i], share: l[i].share * 0.3 };
  // woods are not mixed evenly: one kind leads in each part of them
  const pick = (l: Kind[], x: number, z: number, size: number): Kind => {
    let all = 0;
    const w = l.map((k, i) => { const v = k.share * (0.25 + 2 * lumps(x - ex, z - ez, size, i + 5) ** 2); all += v; return v; });
    let t = rnd() * all;
    for (let i = 0; i < l.length; i++) { t -= w[i]; if (t <= 0) return l[i]; }
    return l[l.length - 1];
  };
  // nothing with a trunk grows far above the last trees, or on tundra; in a town somebody planted it and looks after it
  const line = kit.line ?? 1e4, last = line < 0 ? -1e4 : line + (plot.living === 'country' ? 150 : 900);
  const put = (x: number, z: number, k: Kind, size: number, gap: number, wide = 1) => {
    if (k.h[1] > 3 && plot.ground(x, z) - plot.sea > last) return;
    const [lo, hi] = k.h, wild = Math.max(1, (lo + (hi - lo) * (0.35 * rnd() + 0.65 * Math.sqrt(rnd()))) * size);
    // a forest giant stays small where its roots lie under a town's paving
    // (and what stands in a pavement was tall enough to walk under when it was planted there; a palm sends no roots under it, and in a street of palms they are what stands over the roofs)
    const paved = kit.kind !== 'wild' && pent(x, z), tall = kit.kind === 'wild' ? 0 : palm(k), h = tall ? Math.max(wild, tall * (lush ? 0.8 + 0.42 * rnd() : 0.52 + 0.33 * rnd())) : !paved ? wild : wild > 13 ? 13 + (wild - 13) * 0.3 : hi > 6 ? Math.min(Math.max(wild, 6.2 + 1.2 * rnd(), Math.min(12, 2.3 / foot(k))), Math.max(1.25 * hi, 7.4)) : wild;
    T.push({ x, z, k, h, r: h * k.r * (0.85 + 0.3 * rnd()) * wide, s: gap, d: x * x + z * z, c: 0.86 + 0.28 * rnd() });
  };
  const H = RINGS[0].half, near = on.classes[0], mid = on.classes[1], M = RINGS[1].half, cls = (x: number, z: number): number => { const e = Math.max(Math.abs(x), Math.abs(z)); return e < H ? near[Math.floor((z + H) * 2) * 2048 + Math.floor((x + H) * 2)] : e < M ? mid[Math.floor((z + M) / 8) * 1024 + Math.floor((x + M) / 8)] : BED; };
  const built = (x: number, z: number): boolean => Math.max(Math.abs(x), Math.abs(z)) < H && on.low[Math.floor(z + H) * 1024 + Math.floor(x + H)] === 255;
  // no crown through a wall (asked all round and half-way: a shed two metres wide slipped through between six spots)
  // (nor through a porch, which no map draws: where houses have them nothing grows closer than one is deep)
  const every = plot.kit.houses.reduce((a, h) => a + h.share, 0), porched = plot.kit.houses.reduce((a, h) => a + h.share * (PORCH[h.family]?.[0] ?? 0), 0) > 0.12 * every;
  const clear = (x: number, z: number, r: number): boolean => round(x, z, r) && (!porched || round(x, z, 3.1));
  const round = (x: number, z: number, r: number): boolean => { if (Math.max(Math.abs(x), Math.abs(z)) > H - 4) return true; for (let i = 0; i < 12; i++) if (built(x + Math.cos(i * 0.5236) * r, z + Math.sin(i * 0.5236) * r) || (i & 1 && built(x + Math.cos(i * 0.5236) * r * 0.5, z + Math.sin(i * 0.5236) * r * 0.5))) return false; return !built(x, z); };
  const pent = (x: number, z: number): boolean => { const q = cls(x, z); return q === PAVING || q === 12 || q === 3; };
  const taken = new Set<number>(), cell = (x: number, z: number) => Math.floor((x + 6000) / 4) * 4000 + Math.floor((z + 6000) / 4);

  // (the map knows where a tree stands, and a street's breadth is a guess: where the tar has come over its foot it stands at the kerb, and far out in the street none does)
  const tar = (x: number, z: number): boolean => cls(x, z) === 3, beside = (x: number, z: number): [number, number] | null => {
    if (Math.max(Math.abs(x), Math.abs(z)) > H - 8 || !tar(x, z)) return [x, z];
    for (let r = 0.5; r <= 3; r += 0.5) for (let i = 0; i < 16; i++) { const u = Math.cos(i * 0.3927), v = Math.sin(i * 0.3927); if (!tar(x + u * r, z + v * r) && !tar(x + u * (r + 0.7), z + v * (r + 0.7))) return [x + u * (r + 0.6), z + v * (r + 0.6)]; }
    return null;
  };

  // (nor does one grow out of the foot of a wall: maps are a step off here and there, the trees' or the houses')
  const free = (x: number, z: number): [number, number] | null => {
    if (clear(x, z, 1.5)) return [x, z];
    for (let r = 0.5; r <= 3.5; r += 0.5) for (let i = 0; i < 16; i++) { const a = x + Math.cos(i * 0.3927) * r, b = z + Math.sin(i * 0.3927) * r; if (clear(a, b, 1.5) && !tar(a, b)) return [a, b]; }
    return null;
  };

  // ---- the map's own
  const leaf = (s: { props: Record<string, unknown> }): Kind[] => { const t = String(s.props.source_tags ?? ''), need = /needleleaved/.test(t), l = [...street, ...garden, ...wood]; const f = need ? l.filter((k) => k.r < 0.26) : planted; return f.length ? f : street; };
  for (const s of plot.map.land ?? []) {
    const c = String(s.props.class);
    if (s.kind === 1 && c === 'tree') {
      const by = beside(s.p[0][0], s.p[0][1]), at_ = by && free(...by);
      if (!at_) continue;
      const [x, z] = at_;
      if (Math.max(Math.abs(x), Math.abs(z)) > plot.reach || built(x, z)) continue;
      const told = Number((/"height":\s*"?([\d.]+)/.exec(String(s.props.source_tags ?? '')) ?? [])[1]) || Number(s.props.height) || 0, k = (here(x, z), pick(leaf(s), x, z, 60)), open = clear(x, z, 2.2);
      put(x, z, k, open ? 1 : 0.75, 0, open ? 1 : 0.7);
      if (told > 1.5 && told < 60) { const t = T[T.length - 1]; t.r *= told / t.h; t.h = told; }
      taken.add(cell(x, z));
    } else if (s.kind === 2 && c === 'tree_row') {
      from(Math.floor(dice(s.id) * 1e9), 2);
      const k = pick(leaf(s), 0, 0, 200);
      for (const p of s.p) for (let i = 0; i + 3 < p.length; i += 2) { const d = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]), step = Math.max(4.5, k.h[1] * k.r * 1.3); for (let t = step / 2; t < d; t += step * (0.92 + 0.16 * rnd())) { const by = beside(p[i] + ((p[i + 2] - p[i]) * t) / d, p[i + 1] + ((p[i + 3] - p[i + 1]) * t) / d); const off = by && free(...by); if (!off) continue; const [x, z] = off; if (!built(x, z) && !taken.has(cell(x, z))) { put(x, z, k, 0.85, 0); taken.add(cell(x, z)); } } }
    }
  }
  const mapped = new Set(T);
  // (a street is left alone if somebody has mapped its trees)
  const known = new Map<number, number>(), patch = (x: number, z: number): number => Math.floor((x + 6000) / 12) * 1000 + Math.floor((z + 6000) / 12);
  for (const t of T) known.set(patch(t.x, t.z), 1 + (known.get(patch(t.x, t.z)) ?? 0));
  const told = (p: ArrayLike<number>): boolean => {
    let n = 0, all = 0;
    for (let i = 0; i + 3 < p.length; i += 2) { const d = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); all += d; for (let t = 6; t < d; t += 12) { const x = p[i] + ((p[i + 2] - p[i]) * t) / d, z = p[i + 1] + ((p[i + 3] - p[i + 1]) * t) / d; for (let a = -12; a <= 12; a += 12) for (let b = -12; b <= 12; b += 12) n += (known.get(patch(x + a, z + b)) ?? 0) / 3; } }
    return n > all / 45;
  };

  const alongside = new Set<(typeof T)[number]>();
  // ---- along the streets, where people plant them and the map is silent: fewer the narrower the street
  // (in the cities of the green half of North America nearly every street of homes has its row, thin as the crowns may look from space)
  const lined = /^(US|CA)$/.test(kit.cc) && (kit.biome === 4 || kit.biome === 5) && plot.living !== 'country';
  const s0 = sats[0] ?? sats[1], shy = { city: 0.55, town: 0.45, country: 0.12, wild: 0 }[kit.kind] ?? 0.3;
  if (shy) for (const s of plot.map.segment ?? []) {
    const c = String(s.props.class);
    if (s.kind !== 2 || !['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street'].includes(c)) continue;
    const w = (kit.sections[c]?.w ?? 7) / 2 + 1.6, luck = dice(s.id, 'trees'), gap = lined ? 8 + 4 * dice(s.id, 'gap') : 9 + 7 * dice(s.id, 'gap');
    // (as many streets as the satellite sees leaves along)
    let leaves = 0, seen = 0;
    if (s0 && plot.living !== 'country') for (const p of s.p) for (let i = 0; i + 3 < p.length; i += 2) { const n = Math.ceil(Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) / 14); for (let q = 0; q < n; q++, seen++) leaves += crowns(s0, p[i] + ((p[i + 2] - p[i]) * (q + 0.5)) / n, p[i + 1] + ((p[i + 3] - p[i + 1]) * (q + 0.5)) / n); }
    if (plot.old && (!seen || leaves / seen < 0.35)) continue; // (in an old town the map has the few there are, or it is an avenue one sees from above)
    const least = lush ? 0.85 : !lined || !seen ? 0.03 : leaves / seen < 0.04 ? 0.25 : c === 'residential' ? 0.85 : 0.6;
    if (luck * (polar ? 5 : 1) > (seen ? Math.min(0.95, Math.max(least, (leaves / seen - 0.06) * 4)) : (lush ? 0.45 : shy) * (c === 'residential' ? 1.2 : 1.35))) continue;
    from(Math.floor(dice(s.id) * 1e9), 3);
    const k = pick(planted, 0, 0, 300);
    for (const p of s.p) if (!told(p)) for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], d = Math.hypot(dx, dz);
      for (let t = gap / 2; t < d; t += gap) for (const e of [-1, 1]) {
        let x = p[i] + (dx * t) / d - (dz / d) * w * e, z = p[i + 1] + (dz * t) / d + (dx / d) * w * e, q = cls(x, z);
        // (the tar may be laid broader than such a street usually is, for a second row of parked cars: the tree stands behind the kerb there is. A whole quarter of Brooklyn had none)
        for (let o = 0; q === ASPHALT && o < 7; o++) { x -= (dz / d) * 0.5 * e; z += (dx / d) * 0.5 * e; q = cls(x - (dz / d) * 0.7 * e, z + (dx / d) * 0.7 * e); if (q !== ASPHALT) { x -= (dz / d) * 0.9 * e; z += (dx / d) * 0.9 * e; q = cls(x, z); } }
        // (in a suburb of lawns nobody plants in the sidewalk: the tree stands on the grass behind it)
        for (let o = 0; homes && q === PAVING && o < 9; o++) { x -= (dz / d) * 0.5 * e; z += (dx / d) * 0.5 * e; q = cls(x - (dz / d) * 0.8 * e, z + (dx / d) * 0.8 * e); if (q === GRASS) { x -= (dz / d) * 0.8 * e; z += (dx / d) * 0.8 * e; } }
        if (homes && q === PAVING) continue;
        here(x, z);
        if (Math.max(Math.abs(x), Math.abs(z)) > plot.reach || rnd() < 0.18 || ![PAVING, GRASS, SOIL, 12].includes(q) || !clear(x, z, 2) || taken.has(cell(x, z))) continue;
        { const n = T.length; put(x, z, lush ? pick(planted, x, z, 40) : k, 0.8, 0); if (T.length > n) alongside.add(T[n]); } taken.add(cell(x, z));
      }
    }
  }

  // ---- woods, scrub, gardens and parks, thinner the farther off
  const cold = Math.abs(frame.lat) > 60;
  let share = 0;
  for (let o = 0; o < mid.length; o += 97) if (mid[o] === FOREST) share++;
  share /= mid.length / 97;
  const far = Math.max(13, Math.sqrt((share * 6.7e7) / 90_000));
  // how far a crown reaches from its trunk, by the kinds there are
  const reach = (l: Kind[]): number => { let a = 0, b = 0; for (const k of l) { a += k.share * (0.4 * k.h[0] + 0.6 * k.h[1]) * k.r; b += k.share; } return b ? Math.max(1.6, a / b) : 3; }, broadG = reach(garden), broadW = reach(wood);
  const rows = (plot.map.land_use ?? []).filter((q) => q.props.class === 'vineyard'), sheets = rows.length ? [H, M].map((half) => { const on_ = new Uint8Array(1024 * 1024); for (const q of rows) fill(q.p, half, 1024, (j, a, e) => { on_.fill(1, j * 1024 + a, j * 1024 + e + 1); }); return on_; }) : null;
  const vined = (x: number, z: number): boolean => { if (!sheets) return false; const r = Math.max(Math.abs(x), Math.abs(z)) < H ? 0 : 1, half = [H, M][r]; return sheets[r][Math.floor(((z + half) / (2 * half)) * 1024) * 1024 + Math.floor(((x + half) / (2 * half)) * 1024)] === 1; };
  // (the lawn before a cathedral is kept open for the look at it, whatever its green is taken for: Pisa's stood in a wood. A tree the map tells of stays)
  const before: number[][] = [];
  for (const b of plot.map.building ?? []) if (b.kind === 3 && /^(cathedral|basilica|church|abbey|monastery|minster)$/.test(String(b.props.class ?? '')) && b.p[0]?.length > 7) {
    const o = b.p[0]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, a = 0;
    for (let i = 0, j = o.length - 2; i < o.length; j = i, i += 2) { x0 = Math.min(x0, o[i]); x1 = Math.max(x1, o[i]); z0 = Math.min(z0, o[i + 1]); z1 = Math.max(z1, o[i + 1]); a += o[j] * o[i + 1] - o[i] * o[j + 1]; }
    if (Math.abs(a / 2) > 1500 && Math.max(Math.abs(x0), Math.abs(z0)) < 1000) before.push([x0 - 60, z0 - 60, x1 + 60, z1 + 60]);
  }
  // one net of squares for all of them: farther off, only some of its squares count, always the same ones
  const NET = 5.2, i0 = Math.floor((-M - ex) / NET), i1 = Math.ceil((M - ex) / NET), j0 = Math.floor((-M - ez) / NET), j1 = Math.ceil((M - ez) / NET), thin = [1, (NET / 7.5) ** 2, (NET / far) ** 2];
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    from(i, j);
    const rare = rnd(), mx = Math.max(Math.abs((i + 0.5) * NET + ex), Math.abs((j + 0.5) * NET + ez)), ring = mx < 420 ? 0 : mx < 1100 ? 1 : 2, gap = [NET, 7.5, far][ring];
    if (rare > thin[ring] || mx > M - 24) continue;
    const X = (i + rnd() * 0.94) * NET + ex, Z = (j + rnd() * 0.94) * NET + ez;
    const c = cls(X, Z);
    // (behind the houses of a town trees stand in paved yards as well, clear of the streets; in a suburb of lawns what is paved is a drive or a walk)
    const yard = c === PAVING && !homes && (lush || (s0 !== null && plot.living !== 'country')) && mx < H - 8 && ![[5, 0], [-5, 0], [0, 5], [0, -5]].some(([a, b]) => cls(X + a, Z + b) === ASPHALT);
    if (c !== FOREST && c !== SCRUB && c !== GRASS && c !== SOIL && !yard) continue;
    if (c === SOIL && vined(X, Z)) continue; // (nothing shades a vine)
    const g = s0 ? green(s0, X, Z) : 0.5;
    if (yard && plot.old && s0 && crowns(s0, X, Z) < 0.45) continue; // (an open square may be far larger than what the map calls one)
    let l: Kind[], keep: number, size = 1, wide = 1;
    if (c === FOREST) { l = wood; keep = 0.93; wide = gap > 9 ? Math.min(1.7, gap / 8) : 1; size = 0.72 + 0.45 * lumps(X - ex, Z - ez, 70); }
    else if (c === SCRUB) { l = scrub; keep = (cold ? 0.05 : 0.13) * (0.3 + 1.6 * g) * (gap / 6); size = 0.8; }
    else {
      // gardens: where houses are near; open grass has a tree here and there, in clumps
      const lawn = plot.map.building?.length ? around(on, X, Z) : 0, kept = mx < H - 1 ? on.low[Math.floor(Z + H) * 1024 + Math.floor(X + H)] === 254 : on.built > 0.08;
      l = yard ? planted : lawn > 0.04 ? tended : lone;
      if (s0 && plot.living !== 'country' && (lawn > 0.04 || kept || yard)) {
        // in a town and its parks: as many as cover what the satellite shows under leaves, all of them on the ground that no house stands on
        let shade = Math.min(0.92, Math.max(0, crowns(s0, X, Z, lawn <= 0.04 && !yard) - (yard ? 0.12 : 0)) / (1 - 0.8 * Math.min(0.75, lawn)));
        if (lush && (yard || lawn > 0.04)) shade = Math.max(shade, 0.66);
        // (in a park they stand in groves, with open lawn between)
        if (lawn <= 0.04 && !yard) shade = Math.min(0.92, Math.max(0.02, 0.5 + 2.6 * (shade - 0.5 - 1.5 * (lumps(X - ex, Z - ez, 38, 11) - 0.5))));
        size = lawn > 0.04 && !lush ? 0.74 : 0.95; keep = Math.min(0.93, (-Math.log(1 - shade) * gap * gap) / (Math.PI * (size * (lawn > 0.04 ? broadG : broadW)) ** 2));
      } else {
        keep = lawn > 0.04 ? 0.05 + 0.3 * g : 0.012 + 0.06 * Math.max(0, lumps(X - ex, Z - ez, 130, 9) - 0.6) * g * 4;
        if (lush && (yard || lawn > 0.04)) keep = 0.34 + 0.3 * g; else if (c === SOIL) keep *= 0.4;
        keep *= Math.min(3, (gap / 6) ** 2); size = 0.8;
      }
    }
    if (before.length && c !== FOREST && before.some(([p, q, r, t]) => X > p && X < r && Z > q && Z < t)) keep = 0;
    if (!l.length || rnd() > keep || taken.has(cell(X, Z))) continue;
    const k = pick(l, X, Z, 90), r = lush && palm(k) ? 1.6 /* (a palm has its crown over the roofs, and stands close beside a wall) */ : k.h[1] * k.r * size;
    if (c !== FOREST && !clear(X, Z, plot.living === 'city' && !lush ? Math.min(4.4, Math.max(1.6, r * 0.85)) : homes ? Math.min(5, Math.max(3.2, r * 0.95)) : Math.min(lush ? 2.2 : 3, Math.max(lush ? 1.2 : 1.5, r * 0.6)))) continue; // (nobody lets a tall tree grow up against a shop; and a small one grew inside its wall, which is told only by the metre)
    if (c === FOREST && !clear(X, Z, 1.6)) continue;
    put(X, Z, k, size, c === FOREST ? gap : 0, wide);
  }
  // ---- and where somebody measured them, those that stand there and no others, as tall and as broad as they are
  // (those that the map of canopies shows, on the square where it is known which of it is a roof)
  const stood = leaves && { trees: tops(leaves, built).map(([x, z, h, r]) => [x, z, h * FULLER, r * FULLER]), covers: H - 8 };
  // (a map of crowns read from space misses the thin ones of a street: the whole row went, which the photo showed. What the map tells of and the rows of streets stay, no taller than such a one may be unseen)
  let found = 0;
  if (stood) {
    const C = Math.min(stood.covers, M - 24);
    const left = new Set(outlasting(T, (t) => (mapped.has(t) ? 2 : alongside.has(t) ? 1 : 0), stood, C));
    for (let i = T.length - 1; i >= 0; i--) if (!left.has(T[i])) { mapped.delete(T[i]); T[i] = T[T.length - 1]; T.pop(); }
    const shrubs = [...scrub, ...garden].filter((k) => k.h[1] < 5);
    for (const [x0, z0, h, r] of stood.trees) {
      const e = Math.max(Math.abs(x0), Math.abs(z0));
      if (e >= C || (e > 700 && h < 5)) continue;
      const at_ = e < H - 8 ? free(x0, z0) : [x0, z0] as [number, number], by = at_ && beside(...at_);
      if (!by) continue;
      const [x, z] = by, c = cls(x, z), lawn = around(on, x, z);
      here(x, z);
      const l = c === FOREST ? wood : h < 4 && shrubs.length ? shrubs : lawn > 0.04 ? tended : c === PAVING || c === ASPHALT ? planted : lone;
      if (!l.length) continue;
      // (how far off its nearest tar is; and where it hangs over people or cars it is sooner one with a high crown)
      let off = 99;
      if (e < H - 12 && c !== FOREST) for (let d = 1; d < r + 0.5 && off > 90; d++) for (let i = 0; i < 12; i++) if (tar(x + Math.cos(i * 0.5236) * d, z + Math.sin(i * 0.5236) * d)) { off = d; break; }
      const walked = c === PAVING || c === ASPHALT, need = off < r ? ROOF : HEAD, fit = walked || off < r ? l.map((k) => ({ ...k, share: k.share * Math.min(1, (h * foot(k)) / need) ** 2 })) : l;
      const k = l[fit.indexOf(pick(fit, x, z, c === FOREST ? 90 : 25))], [tall, wide] = trimmed(Math.min(h, 1.5 * Math.max(k.h[1], 8)), Math.min(Math.max(r, h * 0.16), h * Math.max(0.42, 1.2 * k.r)), foot(k), off, walked);
      const t = { x, z, k, h: tall, r: wide, s: 0, d: x * x + z * z, c: 0.86 + 0.28 * rnd() };
      T.push(t); mapped.add(t); found++;
    }
  }
  void PITCH;
  // (a street of earth is no tar on the map of the ground, and is driven on all the same: nothing grows in the middle of it)
  const lane = new Uint8Array(1024 * 1024);
  for (const s of plot.map.segment ?? []) if (s.kind === 2 && /^(motorway|trunk|primary|secondary|tertiary|residential|living_street|unclassified|service|track)$/.test(String(s.props.class))) {
    const w = Math.max(1, (kit.sections[String(s.props.class)]?.w ?? 3.4) / 2 - 0.2);
    for (const p of s.p) for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], d = Math.hypot(dx, dz); for (let t = 0; t < d; t += 0.9) for (let e = -w; e <= w; e += 0.8) { const a = Math.floor(p[i] + (dx * t - dz * e) / d + 512), b = Math.floor(p[i + 1] + (dz * t + dx * e) / d + 512); if (a >= 0 && b >= 0 && a < 1024 && b < 1024) lane[b * 1024 + a] = 1; } }
  }
  // (nor in the middle of an old town's lane where people walk: what leaves are seen there from above hang over a wall. One the map tells of stays)
  if (plot.old) for (const s of plot.map.segment ?? []) if (s.kind === 2 && /^(pedestrian|living_street|residential|service|unclassified)$/.test(String(s.props.class))) for (const p of s.p) for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], d = Math.hypot(dx, dz);
    for (let t = 0; t < d; t += 0.9) for (let e = -4; e <= 4; e += 0.8) { const a = Math.floor(p[i] + (dx * t - dz * e) / d + 512), b = Math.floor(p[i + 1] + (dz * t + dx * e) / d + 512); if (a >= 0 && b >= 0 && a < 1024 && b < 1024) lane[b * 1024 + a] = 2; }
  }
  // (nor on a footpath that people have to pass: by the river in York a trunk filled it from the grass to the wall)
  if (plot.living !== 'country') for (const s of plot.map.segment ?? []) if (s.kind === 2 && /^(footway|path|cycleway|steps)$/.test(String(s.props.class))) for (const p of s.p) for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], d = Math.hypot(dx, dz);
    for (let t = 0; t < d; t += 0.8) for (const e of [-0.8, 0, 0.8]) { const a = Math.floor(p[i] + (dx * t - dz * e) / d + 512), b = Math.floor(p[i + 1] + (dz * t + dx * e) / d + 512); if (a >= 0 && b >= 0 && a < 1024 && b < 1024) lane[b * 1024 + a] = 2; }
  }
  // (nor on its squares, but where from above there is nothing else than leaves: Piazza della Signoria had a row of planes before the palace)
  if (plot.old) for (const layer of ['land_use', 'land', 'infrastructure']) for (const s of plot.map[layer] ?? []) if (s.kind === 3 && /^(plaza|pedestrian|marketplace|square)$/.test(String(s.props.class ?? s.props.subtype ?? ''))) {
    const o = s.p[0], xs = o.filter((_, i) => !(i & 1)), zs = o.filter((_, i) => i & 1), x1 = Math.min(511, Math.max(...xs)), z1 = Math.min(511, Math.max(...zs));
    for (let x = Math.max(-512, Math.floor(Math.min(...xs))) + 0.5; x < x1; x++) for (let z = Math.max(-512, Math.floor(Math.min(...zs))) + 0.5; z < z1; z++) if (within(s.p, x, z) && !(s0 && crowns(s0, x, z) > 0.45)) lane[Math.floor(z + 512) * 1024 + Math.floor(x + 512)] = 2;
  }
  for (let i = T.length - 1; i >= 0; i--) { const { x, z } = T[i], by = Math.max(Math.abs(x), Math.abs(z)) < 512 ? lane[Math.floor(z + 512) * 1024 + Math.floor(x + 512)] : 0; if (by === 2 && !mapped.has(T[i]) || by && !T[i].s && cls(x, z) !== PAVING) { T[i] = T[T.length - 1]; T.pop(); } }
  // (nor does one stand in the curb: its trunk is most of a meter behind it, or as far as there is room. In Levittown one grew out of the stone)
  if (plot.living !== 'country') for (const t of T) if (t.d < 260 * 260) {
    let u = 0, v = 0;
    for (let i = 0; i < 12; i++) { const a = Math.cos(i * 0.5236), b = Math.sin(i * 0.5236); if (tar(t.x + a * 1.05, t.z + b * 1.05)) { u -= a; v -= b; } }
    const l = Math.hypot(u, v);
    if (l > 0.4) for (const o of [0.75, 0.5, 0.25]) { const x = t.x + (u / l) * o, z = t.z + (v / l) * o; if (!tar(x, z) && !tar(x + (u / l) * 0.5, z + (v / l) * 0.5) && clear(x, z, 1.2)) { t.x = x; t.z = z; break; } }
  }
  // Nobody builds a wall round a trunk: a tree whose foot is in one stands a step to the side it was on, or does not stand.
  const files = new Files<number[]>(8);
  for (const p of barred) for (let i = 0; i + 1 < p.length; i++) { const [a, b] = p[i], [c, d] = p[i + 1]; files.put([a, b, c, d], Math.min(a, c) - 1, Math.min(b, d) - 1, Math.max(a, c) + 1, Math.max(b, d) + 1); }
  const aside = (x: number, z: number): [number, number, number] => { // how near the nearest runs, and the way off it
    let near = 9, u = 0, v = 0;
    for (const [a, b, c, d] of files.at(x, z)) { const dx = c - a, dz = d - b, l = Math.hypot(dx, dz) || 1, f = Math.min(1, Math.max(0, ((x - a) * dx + (z - b) * dz) / (l * l))), e = Math.hypot(x - a - dx * f, z - b - dz * f); if (e < near) { const s = (x - a) * dz - (z - b) * dx < 0 ? -1 : 1; near = e; u = (dz / l) * s; v = (-dx / l) * s; } }
    return [near, u, v];
  };
  if (barred.length) for (let i = T.length - 1; i >= 0; i--) {
    const t = T[i], foot = 0.4 + Math.min(0.5, t.h * 0.025), [d, u, v] = t.d < 520 * 520 ? aside(t.x, t.z) : [9, 0, 0];
    if (d >= foot) continue;
    const x = t.x + u * (foot + 0.15 - d), z = t.z + v * (foot + 0.15 - d);
    if (aside(x, z)[0] >= foot && !tar(x, z) && clear(x, z, 1.2)) { t.x = x; t.z = z; } else { T[i] = T[T.length - 1]; T.pop(); }
  }
  // (what a photo shows to stand there, and nothing else where it looks: not even a crown that would hang into it)
  const shown = plot.facts, own: number[][] = [];
  if (shown?.trees) {
    for (let i = T.length - 1; i >= 0; i--) if (saw(shown.sight, T[i].x, T[i].z, Infinity, Math.max(4, T[i].r + 0.5))) { T[i] = T[T.length - 1]; T.pop(); }
    const all_ = kit.trees.kinds, usual = planted[0] ?? street[0] ?? all_[0];
    for (const q of shown.trees) {
      const like = q.kind === undefined ? usual : all_.find((k) => k.kind === Number(q.kind)), k = { ...(like ?? usual), kind: Number(q.kind ?? usual.kind), ...(like ? {} : { colour: usual.colour }) } as Kind;
      if (q.color) own.push([Math.fround(q.x), Math.fround(q.z), ...linear(q.color).map((v) => +v.toFixed(4))]);
      T.push({ x: q.x, z: q.z, k, h: q.h, r: q.r ?? q.h * k.r, s: 0, d: q.x * q.x + q.z * q.z, c: 1 });
    }
  }
  T.sort((a, b) => a.d - b.d);
  const n = Math.min(MOST, T.length), raw = new ArrayBuffer(n * 20), f = new DataView(raw);
  for (let i = 0; i < n; i++) {
    const t = T[i], o = i * 20;
    here(t.x, t.z);
    f.setFloat32(o, t.x, true); f.setFloat32(o + 4, plot.ground(t.x, t.z) - 0.05, true); f.setFloat32(o + 8, t.z, true);
    f.setUint8(o + 12, Math.min(255, Math.round(t.h * 3))); f.setUint8(o + 13, Math.min(255, Math.max(2, Math.round(t.r * 20)))); f.setUint8(o + 14, t.k.kind); f.setUint8(o + 15, Math.floor(rnd() * 256));
    for (let c = 0; c < 3; c++) f.setUint8(o + 16 + c, Math.min(255, Math.round(t.k.colour[c] * t.c)));
    f.setUint8(o + 19, Math.min(127, Math.round(t.s)));
  }
  return { files: { 'trees.gzb': raw }, doc: { trees: { file: 'trees.gzb', count: n, library: kit.trees.library as never, ...(own.length ? { own } : {}), ...(shown?.leaves ? { leaves: shown.leaves } : {}), ...(shown?.trees && shown.month ? { seen: shown.month } : {}) } }, count: n, measured: found, trunks: T.filter((t) => t.d < 570 * 570).map((t) => [t.x, t.z, t.h * 0.025, t.r, t.h]) };
}

/** How much of a town's ground lies under trees, by the satellite's colours: learnt from 16 towns on six continents, set against a map of crowns
 *  a metre fine (Meta and the World Resources Institute). Over 32 m the two go together at 0.7, in towns left out of the learning; among
 *  pastures and paddies it says nothing, for those are as dark and as green. `park`: all of it is green there, and only how dark it is tells
 *  trees from lawn. (Learnt when the pictures were read 1.423 times too bright.) */
function crowns(s: Seen, x: number, z: number, park = false): number {
  const seen = spot(s, x, z);
  if (seen[0] < 0) return 0.15;
  const [r, g, b] = seen.map((v) => Math.max(v, 0.002)), dark = Math.log(0.7115 * (r + g)), t = park ? -5.2 - 2.05 * dark : -4.47 + (4.128 * (2 * g - r - b)) / (r + g + b) - 1.42 * dark;
  return 1 / (1 + Math.exp(-t));
}

/** Whether houses stand round a spot: the share of a ring of points that are built on. */
function around(on: Soil, x: number, z: number): number {
  const H = RINGS[0].half;
  if (Math.max(Math.abs(x), Math.abs(z)) > H - 26) return on.built;
  let s = 0;
  for (let i = 0; i < 10; i++) { const r = i & 1 ? 12 : 24; if (on.low[Math.floor(z + H + Math.sin(i * 0.628) * r) * 1024 + Math.floor(x + H + Math.cos(i * 0.628) * r)] === 255) s++; }
  return s / 10;
}
