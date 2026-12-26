// Woody plants. Each is a set of tufts held where its kind holds them, wood that forks its way from the foot to every one of
// them, and light worked out from how much leaf lies between a tuft and the sky. All in metres, then brought to its own height.
import * as THREE from 'three/webgpu';
import { blossom, type Blossom } from './plant-blossom';
import { mulberry } from './noise';
import type { Great } from './plant-great';
import { GOLDEN, Plant, UP, V, dirOn, gauss, mixed, petal, scale, type C3, type R } from './plant-body';
import { BARK, BELLS, BIGLEAF, BLOT, BODY, BROAD, BROOM, BRUSH, CORYMB, CREO, GORSE, HEADS, HEATH, HEATHER, KNOT, LANCE, LAVENDER, LEATHER, LOBED, VINE, NARROW, NEEDLE, NET, OVATE, PANICLE, PEAS, PEASTEM, PETAL, PETALS, POSY, ROUND, SAGE, SAGE2, SALT, SMALL, SOLID, TASSEL, TWIG, WHORL, WINGS, onSheet } from './plant-sheet';

export interface Grown { plant: Plant; radius: number; tall: number }
type P3 = THREE.Vector3;
export interface Tuft { p: P3; /** the way it grows */ way: P3; len: number; dead?: boolean; inner?: boolean; /** it sits on a long shoot */ shoot?: boolean }

/** Leaf by leaf in a coarse grid: how much of the sky a point sees, and which way is out. */
export class Airy {
  private readonly at = new Map<number, number>();
  constructor(private readonly cell: number, private readonly thick: number) {}
  private key(x: number, y: number, z: number): number { return Math.floor(x / this.cell + 256) * 262144 + Math.floor(y / this.cell + 128) * 512 + Math.floor(z / this.cell + 256); }
  add(p: P3): void { const k = this.key(p.x, p.y, p.z); this.at.set(k, (this.at.get(k) ?? 0) + 1); }
  open(p: P3): number {
    let s = 0;
    for (let w = 0; w < 7; w++) {
      const a = w * 1.047, x = w ? Math.cos(a) * 0.72 : 0, z = w ? Math.sin(a) * 0.72 : 0, y = w ? 0.69 : 1;
      let deep = 0;
      for (let k = 0.8; k < 6; k++) deep += this.at.get(this.key(p.x + x * k * this.cell, p.y + y * k * this.cell, p.z + z * k * this.cell)) ?? 0;
      s += Math.exp(-deep * this.thick) * (w ? 1 : 2);
    }
    return s / 8;
  }
}

interface Knot { p: P3; from: number; way: P3; run: number; load: number }
/** Wood from a few feet to all `ends`: each end is reached from the wood that is already there and lies best for it, nearest ends first. */
export function limbs(r: R, feet: { p: P3; way: P3 }[], ends: P3[], o: { crook: number; step: number; hug: number }): Knot[] {
  const k: Knot[] = feet.map((f) => ({ p: f.p, way: f.way.clone().normalize(), from: -1, run: 0, load: 0 })), d = new V(), mid = new V(), q = new V();
  for (const e of [...ends].sort((a, b) => a.lengthSq() - b.lengthSq())) {
    let best = 0, least = 1e9;
    k.forEach((n, i) => {
      d.subVectors(e, n.p);
      const l = d.length() || 1e-6, cost = l * (1.6 - 0.8 * (d.dot(n.way) / l)) + n.run * o.hug;
      if (cost < least) { least = cost; best = i; }
    });
    const s = k[best], l = e.distanceTo(s.p), m = Math.max(1, Math.round(l / o.step));
    mid.copy(s.p).addScaledVector(s.way, l * 0.42).lerp(q.copy(s.p).lerp(e, 0.5), 0.35);
    let from = best, last = s.p;
    for (let i = 1; i <= m; i++) {
      const t = i / m, at = s.p.clone().multiplyScalar((1 - t) ** 2).addScaledVector(mid, 2 * t * (1 - t)).addScaledVector(e, t * t);
      if (i < m) at.add(dirOn(r, d).multiplyScalar(o.crook * o.step * (0.4 + r() * 0.8)));
      k.push({ p: at, from, way: at.clone().sub(last).normalize(), run: k[from].run + at.distanceTo(last), load: 0 });
      last = at;
      from = k.length - 1;
    }
    for (let i = from; i >= 0; i = k[i].from) k[i].load++;
  }
  return k;
}

/** Draw that wood: thick limbs as round bark, twigs as ribbons; the thickest goes last. */
export function wooden(g: Plant, k: Knot[], r: R, o: { tip: number; swell: number; most: number; bark: (load: number) => C3; dark: (p: P3) => number; keep?: number; round?: boolean }): void {
  const kids: number[][] = k.map(() => []), thick = (n: Knot) => Math.min(o.most, o.tip * Math.max(1, n.load) ** o.swell);
  k.forEach((n, i) => { if (n.from >= 0) kids[n.from].push(i); });
  const go = (start: number, first: number) => {
    const back = k[start].from, run = back >= 0 ? [k[back], k[start]] : [k[start]]; // it leaves from well inside what it grows on
    for (let i = first; i >= 0;) {
      run.push(k[i]);
      const next = kids[i].sort((a, b) => k[b].load - k[a].load);
      for (const c of next.slice(1)) go(i, c);
      i = next[0] ?? -1;
    }
    const w = run.map((n, i) => (i === run.length - 1 ? o.tip * 0.6 : i < (back >= 0 ? 2 : 1) && run[i + 1] ? Math.min(thick(n) * 0.92, thick(k[first]) * (back >= 0 ? 1 : 1.15)) : thick(n))), c = o.bark(k[first].load), fat = w[Math.min(1, w.length - 1)], rank = Math.max(0.02, Math.min(0.85, 0.10 * (o.tip * 14 / fat) ** 1.4)) * (o.keep ?? 1);
    // an even number of bends for a thin thing is plenty
    const every = fat < o.tip * 2.2 && run.length > 3 ? 2 : 1, pick = run.map((_, i) => i).filter((i) => i % every === 0 || i === run.length - 1), path = pick.map((i) => run[i].p), th = pick.map((i) => w[i]);
    g.group(rank, path[0]);
    const occ = -Math.max(0.12, o.dark(path[path.length >> 1]));
    if (o.round || fat > o.tip * 2) { const s = fat > o.tip * 7 ? 7 : o.round || fat > o.tip * 3.4 ? 5 : 3; g.limb(path, th, s, c, occ, s > 3 ? BARK : SOLID, (_, q) => (q === s ? 1 : 0.86 + 0.28 * ((q * 0.618) % 1))); }
    else { const a = r() * 6.283; g.strap(path, (t) => th[Math.round(t * (th.length - 1))], new V(Math.cos(a), 0.2, Math.sin(a)).normalize(), () => c, () => occ); }
  };
  k.forEach((n, i) => { if (n.from < 0) for (const c of kids[i]) go(i, c); });
}

/** What makes one kind of shrub look like itself. Lengths in metres. */
export interface Look {
  /** masses of its crown; how near the ground their undersides come, share of height; how even their tops */
  lobes: number; low: readonly [number, number]; even: number; rough: number;
  /** metres between tufts; sprays a tuft; how long; how wide for their length; which drawings */
  gap: number; cards: number; len: readonly [number, number]; aspect: number; cells: readonly number[];
  /** how much sprays rise, how much they face out, how much they stray */
  up: number; out: number; stray: number;
  /** share of its face that is open, share of tufts that are dead, tufts inside for each one outside */
  gaps: number; dead: number; inner: number;
  /** share of its shoots that have run ahead of the rest */
  lead?: number;
  /** this year's shoots, long and leafy, that stand out of its top: how many for a crown a metre from middle to edge, and how long the longest are, share of its height */
  shoots?: readonly [number, number];
  feet: number; spread: number; crook: number; tip: number; swell: number; most: number; wood: C3; grey?: C3; twigs: number;
  /** light: foot of a spray against its tip */
  foot: number; /** thin leaves let the sky through: how much lighter it is than its leaves lying flat */ light?: number; warm?: number; old?: readonly [number, C3];
  bloom?: { cell: number; share: number; len: number; aspect: number; up: number; above: number; tuft?: boolean; /** a picture of it from in front: it looks the way its twig grows */ face?: boolean; /** the flower is as round as a ball: its picture stands three times through its middle */ ball?: boolean; /** and it is a round head of many, seen as well from the side */ dome?: boolean; /** a great cup of stiff bracts round a pale cone */ cup?: boolean; /** built petal by petal (plant-blossom.ts) */ built?: Blossom };
  /** wands that stand above the crown, a square metre of it */
  wands?: { cell: number; n: number; len: readonly [number, number]; aspect: number; colours: readonly C3[]; /** how deep their feet stand in the leaves, share of their length; how far they stray from one another; the share of bushes that bear any */ sunk?: number; stray?: number; some?: number; /** they stand in bunches, and between those there are none: from -1, nearly everywhere, to 1, nowhere */ bunch?: number; /** they are its flowers, and stand out all round as far as this */ splay?: number; /** the colour of their stems, if the flowers stand at their ends alone */ stems?: C3 };
  /** its stems lean out from one foot, and its crown widens upward */
  vase?: number;
  /** how wide the ways it is grown are, in its own heights; how far each stem goes on its own from the foot */
  broad?: readonly number[]; hug?: number;
  /** it stands on arched roots, this many, its stem clear of the ground */
  stilts?: number;
  /** it is cut back every year to a head on one old stem, this share of its height above the ground */
  head?: number;
  /** so close that nothing is seen through it but its own dark */
  dense?: boolean;
  /** its outer sprays are built leaf by leaf, each of so many leaflets: how long one is, metres, and half how wide for its length; how many leaves a spray */
  each?: readonly [leaflets: number, long: number, half: number, leaves: number, cell?: number] | null;
}
const BROWN: C3 = [.105, .082, .060], DRAB: C3 = [.19, .17, .145], YELLOW: C3 = [.235, .185, .040]; // (no bush in the open is without leaves on the turn and a few bare twigs)
const PLAIN: Look = { lobes: 7, low: [.02, .10], even: .55, rough: .05, gap: .10, cards: 3, len: [.12, .20], aspect: .46, cells: [SMALL, BROAD, SMALL], up: .5, out: .7, stray: .42, gaps: .12, dead: .07, inner: .3, feet: 5, spread: .06, crook: .30, tip: .0022, swell: .46, most: .04, wood: BROWN, twigs: 110, foot: .72, old: [.08, YELLOW] };
export const LOOKS: Record<string, Look> = {
  sage: { ...PLAIN, old: [.06, [.17, .15, .085]], lobes: 0, low: [-.55, -.08], even: .42, rough: .11, gap: .080, cards: 4, len: [.085, .165], lead: .16, aspect: .47, cells: [SAGE, SAGE, SAGE2], up: 1.35, out: .42, stray: .26, gaps: .24, dead: .13, inner: .45, feet: 4, spread: .09, crook: .50, tip: .0023, swell: .54, most: .050, wood: [.150, .130, .110], grey: [.27, .255, .235], twigs: 130, foot: .74,
    wands: { cell: PANICLE, n: 215, len: [.17, .36], aspect: .25, sunk: .16, stray: .34, colours: [[.29, .275, .175], [.26, .262, .165], [.235, .245, .165], [.215, .20, .155]] } },
  shrub: { ...PLAIN, gaps: .22, lobes: 9, low: [0, .28], even: .42, rough: .10, gap: .098, cards: 4, len: [.11, .19], lead: .14, shoots: [20, .44], feet: 6, crook: .34 },
  cushion: { ...PLAIN, dense: true, broad: [1.0, .9], lobes: 6, low: [-1, -.6], even: .60, rough: .02, gap: .056, cards: 4, len: [.08, .13], cells: [HEATH, ROUND, HEATH], up: .8, out: .5, gaps: .03, inner: .35, twigs: 50, tip: .0016, bloom: { cell: PETALS, share: .30, len: .05, aspect: .5, up: .5, above: .3, tuft: true } },
  // a broom of upright green stems, all much of a height, each ending in a flat gold head
  rabbitbrush: { ...PLAIN, old: [.05, [.20, .17, .08]], lobes: 5, low: [.02, .26], even: .70, rough: .05, gap: .070, cards: 3, len: [.17, .27], aspect: .34, cells: [NARROW, BROOM, BROOM], up: .75, out: .45, stray: .22, gaps: .24, dead: .08, inner: .25, feet: 16, spread: .12, crook: .20, wood: [.17, .145, .105], grey: [.25, .23, .19], twigs: 190, foot: .50, vase: .55, lead: .10,
    wands: { cell: TASSEL, n: 215, len: [.26, .40], aspect: .44, colours: [], splay: .55, stems: [.20, .23, .135] } },
  heather: { ...PLAIN, broad: [1.05, .9], lobes: 9, low: [-1.2, -.7], even: .62, rough: .022, gap: .056, cards: 3, len: [.12, .20], aspect: .40, cells: [HEATHER], up: .95, out: .40, stray: .34, gaps: .16, dead: .06, inner: .35, feet: 7, spread: .16, crook: .4, tip: .0013, wood: [.12, .080, .058], twigs: 90, foot: .55, lead: .30, old: [.20, [.115, .085, .050]],
    bloom: { cell: BELLS, share: .58, len: .1, aspect: .4, up: 1, above: .30 } },
  gorse: { ...PLAIN, broad: [.8, .68], lobes: 8, low: [-.55, -.05], even: .50, rough: .06, gap: .088, cards: 4, len: [.11, .18], aspect: .47, cells: [GORSE], up: .55, out: .8, stray: .36, gaps: .12, dead: .02, inner: .25, wood: [.115, .088, .062], foot: .62, lead: .20, old: [.05, [.13, .095, .045]],
    bloom: { cell: PEAS, share: .34, len: .10, aspect: .46, up: .4, above: .15, tuft: true } },
  broom: { ...PLAIN, lobes: 6, low: [-.3, .05], even: .64, rough: .07, gap: .105, cards: 3, len: [.32, .50], aspect: .30, cells: [BROOM], up: .85, out: .35, stray: .24, gaps: .16, dead: 0, inner: .35, feet: 7, spread: .07, crook: .14, wood: [.115, .115, .058], twigs: 90, foot: .72, vase: .75, lead: .18,
    bloom: { cell: PEASTEM, share: .5, len: .1, aspect: .4, up: .6, above: .25 } },
  // roses, upright, thorny and open below
  rosebush: { ...PLAIN, broad: [.56, .50], lobes: 6, low: [.0, .25], even: .60, rough: .09, gap: .088, cards: 3, len: [.10, .16], aspect: .47, cells: [BROAD, SMALL, BROAD], up: .6, out: .65, stray: .42, gaps: .20, dead: 0, inner: .30, feet: 5, spread: .05, crook: .22, wood: [.085, .10, .045], twigs: 90, shoots: [12, .42],
    bloom: { cell: PETAL, share: .34, len: .088, aspect: .5, up: .9, above: .42, tuft: true, built: 'rose' } },
  // thin dark wands from one foot, leaning out, their leaves near the ends, and daylight between them
  creosote: { ...PLAIN, lobes: 9, low: [.10, .34], even: .50, rough: .16, gap: .125, cards: 2, len: [.13, .23], aspect: .48, cells: [CREO], up: .7, out: .55, stray: .40, gaps: .42, dead: .03, inner: .45, feet: 16, spread: .10, crook: .26, tip: .0026, swell: .36, most: .012, hug: .75, wood: [.082, .070, .058], grey: [.17, .16, .145], twigs: 170, foot: .80, vase: .55, lead: .25,
    bloom: { cell: PETALS, share: .22, len: .05, aspect: .4, up: .3, above: .3, tuft: true } },
  sclero: { ...PLAIN, broad: [.85, .7], lobes: 9, low: [-.30, .12], even: .52, rough: .045, gap: .088, cards: 4, len: [.09, .16], aspect: .47, cells: [ROUND, ROUND, SMALL], up: .45, out: .75, stray: .42, gaps: .16, dead: .02, inner: .30, wood: [.135, .115, .095], grey: [.22, .205, .185], foot: .55, lead: .10, shoots: [10, .20], old: [.10, [.115, .110, .035]] },
  lavender: { ...PLAIN, old: [.03, [.20, .175, .10]], dense: true, lobes: 9, low: [-1.2, -.8], even: .82, rough: .015, gap: .050, cards: 3, len: [.12, .18], aspect: .33, cells: [NARROW], up: .7, out: .6, stray: .20, gaps: .02, dead: .01, inner: .1, feet: 5, crook: .2, tip: .0015, wood: [.14, .12, .095], twigs: 36, foot: .62, vase: .8,
    wands: { cell: LAVENDER, n: 235, len: [.32, .46], aspect: .24, stray: .22, colours: [], splay: .85 } },
  dwarf: { ...PLAIN, dense: true, broad: [1.7, 1.3], lobes: 10, low: [-1.6, -1.0], even: .55, rough: .014, gap: .034, cards: 4, len: [.045, .078], aspect: .50, cells: [ROUND], up: .55, out: .5, stray: .95, gaps: .03, dead: .02, inner: .1, feet: 8, spread: .2, crook: .45, tip: .0012, wood: [.10, .062, .046], twigs: 50, foot: .62, lead: .15, old: [.05, [.115, .052, .018]] },
  krummholz: { ...PLAIN, broad: [1.5, 1.15], lobes: 10, low: [-.9, -.3], even: .46, rough: .06, gap: .105, cards: 4, len: [.15, .24], aspect: .46, cells: [NEEDLE], up: .75, out: .65, stray: .32, gaps: .12, dead: .03, inner: .25, feet: 6, spread: .12, crook: .55, tip: .004, most: .07, wood: [.105, .082, .066], grey: [.25, .235, .215], twigs: 90, foot: .50, lead: .22 },
  saltbush: { ...PLAIN, old: [.06, [.21, .18, .10]], broad: [.85, .7], lobes: 7, low: [-.8, -.4], even: .62, rough: .045, gap: .070, cards: 4, len: [.09, .15], aspect: .47, cells: [SALT], up: .6, out: .65, stray: .42, gaps: .20, dead: .12, inner: .2, crook: .4, wood: [.22, .195, .165], twigs: 90, foot: .66, lead: .12,
    wands: { cell: WINGS, n: 190, len: [.11, .25], aspect: .34, sunk: .10, stray: .5, some: .5, bunch: -.12, colours: [[.25, .21, .14], [.21, .215, .135], [.27, .23, .16], [.20, .165, .115]] } },
  mangrove: { ...PLAIN, broad: [.62, .55], lobes: 9, low: [.34, .46], even: .66, rough: .08, gap: .125, cards: 4, len: [.15, .23], aspect: .48, cells: [WHORL, WHORL, BROAD], up: .6, out: .7, stray: .35, gaps: .10, inner: .35, feet: 3, spread: .05, crook: .34, tip: .0036, most: .05, wood: [.125, .10, .080], twigs: 100, foot: .55, lead: .10, stilts: 18 },
  protea: { ...PLAIN, lobes: 7, low: [-.4, .05], even: .60, rough: .05, gap: .125, cards: 3, len: [.17, .24], aspect: .48, cells: [WHORL], up: .85, out: .5, stray: .22, gaps: .14, inner: .2, feet: 4, crook: .22, tip: .0036, wood: [.16, .125, .095], twigs: 90, foot: .60, vase: .3, lead: .12,
    bloom: { cell: LANCE, share: .20, len: .105, aspect: .5, up: .9, above: .35, tuft: true, cup: true } },
  // finger-long leaves in whorls, and brushes standing up among them, last year's grey beside this year's
  banksia: { ...PLAIN, lobes: 7, low: [-.4, .05], even: .60, rough: .06, gap: .095, cards: 4, len: [.10, .16], aspect: .48, cells: [WHORL, BROAD], up: .75, out: .6, stray: .30, gaps: .14, inner: .2, feet: 4, crook: .26, tip: .0036, wood: [.16, .125, .095], twigs: 90, foot: .60, vase: .3, lead: .12,
    bloom: { cell: BRUSH, share: .085, len: .135, aspect: .5, up: 1.6, above: .3, tuft: true } },
  // a grapevine: one old stem as thick as a wrist, and from its head at knee height the year's shoots, up and over and down again under their leaves
  vine: { ...PLAIN, lobes: 7, low: [.20, .42], even: .70, rough: .10, gap: .165, cards: 2, len: [.24, .36], aspect: .5, cells: [VINE, VINE], each: [1, .138, .5, 4, LOBED], shoots: [10, .32], up: .30, out: .8, stray: .5, gaps: .22, inner: .3, feet: 2, spread: .02, head: .34, crook: .32, most: .038, wood: [.115, .088, .068], twigs: 80, foot: .55, lead: .14 },
  broadshrub: { ...PLAIN, lobes: 8, low: [-.12, .20], even: .56, rough: .08, gap: .145, cards: 3, len: [.22, .34], aspect: .48, cells: [BIGLEAF, BIGLEAF, BROAD], each: [1, .098, .40, 4], shoots: [9, .30], up: .42, out: .75, stray: .44, gaps: .18, inner: .35, feet: 7, spread: .09, crook: .24, wood: [.125, .105, .082], twigs: 110, foot: .55, lead: .16,
    bloom: { cell: CORYMB, share: .30, len: .16, aspect: .52, up: .9, above: .25, tuft: true } },
};

// bushes of the same build with other flowers: wild roses, geraniums and lantanas in round heads, hibiscus
for (const [form, built, share, len] of [['briar', 'briar', .30, .078], ['geranium', 'head', .26, .078], ['hibiscus', 'hibiscus', .20, .125]] as const)
  LOOKS[form] = { ...LOOKS.rosebush, bloom: { ...LOOKS.rosebush.bloom!, share, len, built } };

/** What the library has for a species (photocopy/library/brush): how its bush differs from the usual of its form, and its flowers. */
export interface BrushDoc { file: string; look: Partial<Look> | Great; bloom?: { share: number; len: number; spike?: boolean; dome?: boolean } }
/** bushes whose flowers are drawn here unless the library brings some */
const OWN = ['rabbitbrush', 'protea', 'gorse', 'broom', 'lavender', 'rosebush', 'briar', 'geranium', 'hibiscus'];
/** Library shrubs whose leaves are not a hazel's: how theirs are built one by one (Look.each), or null where a leaf is itself of many leaflets and its pictures tell it better. */
const LEAVES: Record<string, Look['each']> = {
  rubus: [3, 0.066, 0.36, 2], 'rhododendron-ponticum': [1, 0.150, 0.17, 5, LEATHER], aucuba: [1, 0.145, 0.23, 4, LEATHER], coccoloba: [1, 0.135, 0.50, 4, LEATHER],
  calotropis: [1, 0.170, 0.29, 4, LEATHER], clerodendrum: [1, 0.200, 0.42, 3], 'rhus-typhina': null,
};
/** And those of tall shrubs that have no picture, by genus: under a flame of the forest nobody looks at a hazel's toothed leaf. */
const BLADES: Record<string, Look['each']> = {
  Butea: [3, 0.120, 0.42, 2, LEATHER], Calotropis: [1, 0.150, 0.29, 4, LEATHER], Piliostigma: [1, 0.100, 0.52, 4, LEATHER], Annona: [1, 0.110, 0.34, 4, LEATHER], Byrsonima: [1, 0.170, 0.28, 3, LEATHER],
  Curatella: [1, 0.170, 0.30, 3, LEATHER], Talipariti: [1, 0.120, 0.52, 3, LEATHER], Cordia: [1, 0.080, 0.40, 4, LEATHER], Clerodendrum: [1, 0.190, 0.42, 3],
};
/** a juniper's needles are no longer than a fingernail is wide, and stand off shoots that all turn up at the end; it was drawn with a pine's */
const JUNIPER: Partial<Look> = { cells: [HEATH], len: [.11, .19], aspect: .38, gap: .088, rough: .035, even: .60, up: .95, out: .55, stray: .24, gaps: .08, lead: .34, wood: [.120, .088, .068] };
/** Scrub of the north and of the tree line, by genus: birch, willow, alder and rowan on many thin stems that spread, small leaves one by one, and daylight between the twigs. In the build of any shrub, all upright tufts, they were taken for junipers. */
const SCRUB: Partial<Look> = { light: 1.1, lobes: 12, low: [-.55, -.10], even: .50, rough: .075, inner: .16, gap: .118, cards: 3, len: [.12, .20], up: .30, out: .80, stray: .52, gaps: .28, dead: .03, lead: .05, shoots: [16, .26], feet: 9, spread: .12, crook: .30, vase: .15, foot: .86, old: [.02, YELLOW], wood: [.150, .122, .108] };
const NORTH: Record<string, Partial<Look>> = {
  Betula: { each: [1, .046, .42, 5] }, Salix: { each: [1, .068, .20, 5], up: .45, wood: [.150, .128, .085] }, Alnus: { each: [1, .066, .44, 5] }, Sorbus: { each: [7, .046, .20, 2], gaps: .32 },
};
export const bladed = (form: string, latin = ''): Look | undefined => form === 'shrub' && NORTH[latin.split(' ')[0]] ? { ...LOOKS[form], ...SCRUB, ...NORTH[latin.split(' ')[0]] } : form === 'krummholz' && /^(Juniperus|Podocarpus)/.test(latin) ? { ...LOOKS[form], ...JUNIPER } : (form === 'broadshrub' && BLADES[latin.split(' ')[0]] ? { ...LOOKS[form], each: BLADES[latin.split(' ')[0]] } : undefined);

/** That, with `cells` its pictures' places: two twigs, and a truss if it has one. */
export function dressed(form: string, d: BrushDoc, cells: number[], H: number): Look {
  // a low bush has shorter twigs, and they are not all leaf
  const o = LOOKS[form] ?? PLAIN, look: Look = { ...o, ...(d.look as Partial<Look>) }, k = form === 'dwarf' ? Math.min(1, Math.max(0.6, (H / 0.2) ** 0.5)) : Math.min(1, Math.max(0.45, (H / 1.1) ** 0.5)); // (a creeping one is low by its kind, and its twigs are measured on low plants)
  const own = Object.keys(LEAVES).find((q) => d.file.includes(q)), each = own ? LEAVES[own] : look.each;
  return { ...look, each, len: [look.len[0] * k, look.len[1] * k], gap: look.gap * k, cells: cells.slice(0, 2),
    bloom: d.bloom && cells[2] && !o.wands ? { cell: d.file.includes('rubus') ? POSY : cells[2], share: d.bloom.share, len: d.bloom.len, aspect: 0.5, up: 0.5, above: 0.2, tuft: true, face: !d.bloom.spike, dome: d.bloom.dome } : OWN.includes(form) ? o.bloom : undefined };
}

/** One shrub, H metres tall and R of its own heights from its middle to its edge. */
export function shrubby(form: string, seed: number, leaf: C3, flower: C3 | null, H: number, R: number, own?: Look): Grown {
  const bloom = flower && petal(flower);
  const o = own ?? LOOKS[form] ?? LOOKS.shrub ?? PLAIN;
  if (o.light) leaf = scale(leaf, o.light);
  const r = mulberry(seed), g = new Plant(), rad = R * H, L: { c: P3; r: P3 }[] = [];
  // its masses: one in the middle, the rest round it, each as high as it likes
  const K = o.lobes || Math.round(4 + rad * 3), a0 = r() * 6.283, bald = r() * 6.283;
  for (let i = 0; i < K; i++) {
    const mid = i === 0, a = a0 + (i / (K - 1)) * 6.283 + (r() - 0.5) * 0.8, off = mid ? rad * 0.06 : rad * (0.46 + r() * 0.18), w = mid ? rad * 0.55 : (rad - off) * (0.92 + r() * 0.24), top = H * (1 - 0.45 * (o.shoots?.[1] ?? 0)) * (mid ? 0.96 : o.even + r() * (0.98 - o.even)), low = Math.min(top * 0.62, H * (o.low[0] + r() * (o.low[1] - o.low[0]) + (o.low[0] > -0.75 && Math.cos(a - bald) > 0.75 ? Math.abs(o.low[1]) : 0)));
    L.push({ c: new V(Math.cos(a) * off, (top + low) / 2, Math.sin(a) * off), r: new V(w * (0.88 + r() * 0.24), (top - low) / 2, w * (0.88 + r() * 0.24)) });
  }
  const deep = (p: P3, skip: number) => L.reduce((s, l, i) => (i === skip ? s : Math.min(s, ((p.x - l.c.x) / l.r.x) ** 2 + ((p.y - l.c.y) / l.r.y) ** 2 + ((p.z - l.c.z) / l.r.z) ** 2)), 9);
  const lumps = (p: P3, f: number, k: number) => Math.sin(p.x * f + k + Math.sin(p.z * f * 0.7 + k)) * Math.sin(p.y * f * 1.1 + k * 2.3) * Math.sin(p.z * f + k * 1.7 + Math.sin(p.x * f * 0.6));
  const face = L.map((l) => 4 * Math.PI * ((2 * (l.r.x * l.r.y) ** 1.6 + (l.r.x * l.r.z) ** 1.6) / 3) ** 0.625), gap = Math.max(o.gap, Math.sqrt(face.reduce((a, b) => a + b, 0) / 1500)), big = gap / o.gap;
  const tufts: Tuft[] = [], near = new Map<string, P3[]>(), f = new V(), n = new V(), way0 = new V();
  const crowded = (p: P3, d: number) => {
    const c = [p.x, p.y, p.z].map((v) => Math.floor(v / gap));
    for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const q of near.get(`${c[0] + x},${c[1] + y},${c[2] + z}`) ?? []) if (q.distanceToSquared(p) < d * d) return true;
    const k = c.join();
    near.get(k)?.push(p) ?? near.set(k, [p]);
    return false;
  };
  L.forEach((l, li) => {
    const N = Math.ceil((face[li] / gap ** 2) * (1.25 + o.inner)), ph = r() * 6.283;
    for (let i = 0; i < N; i++) {
      const v = 1 - (2 * (i + 0.5)) / N, s = Math.sqrt(1 - v * v), th = i * GOLDEN + ph, inner = r() < o.inner / (1 + o.inner), k = inner ? 0.45 + r() * 0.35 : 1;
      f.set(l.c.x + s * Math.cos(th) * l.r.x * k, l.c.y + v * l.r.y * k, l.c.z + s * Math.sin(th) * l.r.z * k);
      n.set((s * Math.cos(th)) / l.r.x, v / l.r.y, (s * Math.sin(th)) / l.r.z).normalize();
      if (n.y < -0.55 || (n.y < -0.15 && r() < 0.5)) continue;
      if (!inner && lumps(f, 7.5 / Math.max(0.6, big) / Math.min(1, 0.25 + 0.75 * H), seed) * 0.5 + 0.5 < o.gaps * (0.7 + r() * 0.6)) continue; // open here: the wood shows through
      if (!inner) f.addScaledVector(n, (lumps(f, 9, seed + 3) * 0.7 + lumps(f, 23, seed + 5) * 0.5 + gauss(r) * 0.5) * o.rough);
      if (!inner && n.y > 0.1 && r() < (o.lead ?? 0)) f.addScaledVector(way0.copy(n).multiplyScalar(0.4).addScaledVector(UP, 0.8), o.len[1] * big * (0.15 + r() * 0.45));
      if (f.y < 0.02 + 0.02 * r() || deep(f, li) < 0.72 || crowded(f.clone(), gap * 0.62)) continue;
      const way = n.clone().multiplyScalar(o.out).addScaledVector(UP, o.up).add(dirOn(r).multiplyScalar(o.stray * 0.5)).normalize();
      if (o.vase) way.lerp(f.clone().setY(f.y + 0.1 * H).normalize(), o.vase).normalize();
      tufts.push({ p: f.clone(), way, len: (o.len[0] + r() * (o.len[1] - o.len[0])) * big, dead: !inner && r() < o.dead, inner });
    }
  });
  // the long shoots leave its upper side, lean out a little as they go up, and hold their leaves the whole way
  const stems: { path: P3[]; dead: boolean }[] = [];
  if (o.shoots) {
    const from = tufts.filter((t) => !t.dead && !t.inner && t.way.y > 0.45 && t.p.y > 0.45 * H), many = Math.min(from.length, Math.round(3 + o.shoots[0] * rad * Math.min(1, rad / 0.5)));
    for (let i = 0; i < many; i++) {
      const t = from[Math.floor(r() * from.length)], far = H * o.shoots[1] * (0.30 + 0.70 * r() ** 1.6), way = new V(t.p.x, 0, t.p.z).multiplyScalar((0.15 + r() * 0.45) / rad).add(dirOn(r).multiplyScalar(0.22)).addScaledVector(UP, 1).normalize(), bend = dirOn(r).setY(-0.25).multiplyScalar(0.18 * r()), len = (o.len[0] * 0.55 + o.len[1] * 0.35) * Math.max(1, big * 0.8), n = Math.max(2, Math.ceil(far / (len * 0.50))), dead = r() < o.dead;
      const at = (q: number) => t.p.clone().addScaledVector(way, far * q).addScaledVector(bend, far * q * q), path = [t.p.clone().addScaledVector(way, -0.35 * far - 0.05)];
      for (let k = 0; k <= n; k++) {
        const q = k / n, p = at(q);
        path.push(p);
        if (k && !dead) tufts.push({ p, way: at(q + 0.02).sub(p).normalize().addScaledVector(dirOn(r), k === n ? 0.05 : 0.35).normalize(), len: len * (1.12 - 0.35 * q) * (0.85 + r() * 0.3), shoot: true });
      }
      stems.push({ path, dead });
    }
  }
  const air = new Airy(Math.max(gap, 0.07) * 1.15, 0.30);
  for (const t of tufts) if (!t.dead) air.add(t.p);
  const live = tufts.filter((t) => !t.dead), top = bloom && o.bloom && !o.bloom.tuft ? mixed(leaf, bloom, Math.min(1.1, o.bloom.share * 1.3)) : bloom && (o.bloom?.cell === CORYMB || o.bloom?.cell === HEADS) ? mixed(leaf, bloom, o.bloom.share * 0.6) : leaf;
  const wands = o.wands ? o.wands.colours[1] ?? bloom : null, showy = !!o.wands && !o.wands.colours.length;
  const dusty = Math.min(1, Math.max(0, (leaf[2] / leaf[1] - 0.52) / 0.2)); // (gray brush shows its bark and last year's leaves between this year's, near by as from far)
  g.shell(live, scale(mixed(scale(wands && !showy ? mixed(leaf, wands, 0.30) : leaf, 0.92), [.27, .215, .14], 0.24 * dusty), 1 + 0.22 * dusty), mulberry(seed + 1), wands ? mixed(top, wands, showy ? 0.75 : 0.45) : top, H); // (too far for its seed stalks to be told apart, their straw is in its colour)
  if (o.dense) g.heart(live, o.cells[0], Math.round(Math.min(260, 60 + 420 * rad)), o.len[1] * big, o.aspect, scale(mixed(leaf, o.wood, 0.25), 0.8), mulberry(seed + 2), 0.3, 0.86);
  // which way is out, felt from where the others stand
  const N = tufts.map((t) => {
    const m = new V(0, 0.35, 0);
    for (const q of live) { const d2 = q.p.distanceToSquared(t.p); if (d2 > 1e-6 && d2 < (4 * gap) ** 2) m.addScaledVector(f.subVectors(t.p, q.p), 1 / (d2 + gap * gap)); }
    return m.addScaledVector(UP, 0.12 / gap).normalize();
  });
  const ax = new V(), wd = new V(), tone = 0.93 + r() * 0.14;
  tufts.forEach((t, ti) => {
    const sky = Math.min(1, air.open(t.p) * 1.25), k = tone * (0.84 + r() * 0.32), going = r(), old = o.old && !o.each && going < o.old[0] ? mixed(leaf, o.old[1], 0.25 + 0.65 * (1 - going / o.old[0]) ** 2) : null; // (few leaves on a twig have gone brown at once)
    const put = (cell: number, len: number, aspect: number, dir: P3, rank: number, foot: C3, tip: C3, occ: number, sink = 0.55, base = 0.4) => {
      const b = r() * 6.283;
      wd.set(Math.cos(b), 0, Math.sin(b)).cross(dir).normalize().multiplyScalar(len * aspect);
      f.copy(t.p).addScaledVector(dir, -len * sink);
      if (f.y < -0.02) f.y = -0.02;
      g.group(rank, f);
      const m = N[ti].clone().addScaledVector(dir, 0.45).add(dirOn(r).multiplyScalar(0.24)).normalize();
      g.card(f, ax.copy(dir).multiplyScalar(len), wd, cell, m, foot, occ, tip, base);
    };
    if (t.dead) { put(TWIG, t.len * 1.5, 0.45, t.way, 0.3 + r() * 0.6, scale(o.grey ?? DRAB, 0.8 + r() * 0.5), scale(o.grey ?? DRAB, 0.8 + r() * 0.5), -Math.max(0.3, sky)); return; }
    const many = t.inner ? Math.max(1, o.cards - 2) : t.shoot ? Math.max(2, o.cards - 1) : o.cards;
    for (let c = 0; c < many; c++) {
      const q = c / Math.max(1, many - 1), dir = t.way.clone().add(dirOn(r).multiplyScalar(o.stray * (0.4 + q * 1.3))).normalize(), len = t.len * (1.12 - q * 0.34) * (0.86 + r() * 0.28), hue = (r() - 0.5) * 0.10 + (o.warm ?? 0);
      const lit = old ? scale(old, k) : scale(leaf, k * (0.90 + r() * 0.26), hue), foot = scale(old ?? leaf, k * o.foot, 0.05);
      const flowers = bloom && o.bloom && !o.bloom.tuft && !t.inner && t.p.y > o.bloom.above * H && r() < o.bloom.share;
      if (o.each && !flowers && !t.inner && (c || r() > 0.22)) { // each leaf by itself, held out flat from its twig to one side and the other, so that none is cut off where two sprays cross
        // (one twig in some is a picture of a whole spray, and those are the last to go: far off a bush was the dark sprays from its inside, for its leaves had gone one by one)
        const [leaflets, long, half, leaves, cell = OVATE] = o.each, side = dirOn(r).cross(dir).normalize(), face = N[ti].clone().addScaledVector(UP, 0.7).normalize();
        for (let k = 0; k < leaves; k++) {
          const u = (k + 0.4 + r() * 0.4) / leaves, stem = t.p.clone().addScaledVector(dir, len * (u - 0.5)), out = side.clone().multiplyScalar(k & 1 ? -1 : 1).addScaledVector(dir, 0.35 + u * 0.8).addScaledVector(UP, -0.10 - r() * 0.30).add(dirOn(r).multiplyScalar(0.25)).normalize(), size = long * (0.72 + r() * 0.5) * Math.min(1.25, big), turned = r();
          if (stem.y < 0.01) stem.y = 0.01;
          g.group(Math.min(0.999, 0.03 + ((c + (k + r()) / leaves) / many) * 0.96), stem);
          for (let q = 0; q < leaflets; q++) {
            const way = q ? out.clone().multiplyScalar(0.35).add(out.clone().cross(face).normalize().multiplyScalar(q & 1 ? 1 : -1)).normalize() : out, at = stem.clone().addScaledVector(out, leaflets > 1 ? size * (q ? 0.35 : 0.62) : size * 0.15), l = size * (q ? 0.82 : 1), flat = face.clone().add(dirOn(r).multiplyScalar(0.55)).normalize();
            g.leaf(at, way, flat, l, half, cell, scale(turned < (cell === LEATHER ? 0.012 : 0.05) ? mixed(lit, YELLOW, 0.25 + 12 * turned) : lit, (cell === LEATHER ? 0.70 : 0.80) + r() * (cell === LEATHER ? 0.26 : 0.40), (r() - 0.5) * 0.10), 0.12 + 0.88 * sky, 0.28 + r() * 0.42, leaflets > 1 ? 0.1 : 0.14 + r() * 0.2);
          }
        }
        continue;
      }
      put(flowers ? o.bloom!.cell : o.cells[Math.floor(r() * o.cells.length)], len, o.aspect, dir, Math.min(0.999, t.inner ? (o.each ? 0.10 : 0.35) + ((c + r()) / many) * (o.each ? 0.85 : 0.64) : ((c + r()) / many) * (o.each && !flowers ? 0.05 : 0.999)), foot, flowers ? scale(bloom!, 0.75 + r() * 0.5, (r() - 0.5) * 0.12 - (o.bloom!.cell === BELLS ? 0.16 : 0)) : lit, 0.12 + 0.88 * sky * (t.inner ? 0.6 : 1));
    }
    if (bloom && o.bloom?.tuft && !t.inner && t.p.y > o.bloom.above * H && r() < o.bloom.share) {
      const dir = t.way.clone().addScaledVector(UP, o.bloom.up).normalize(), len = o.bloom.len * (0.75 + r() * 0.5) * Math.min(1.4, big);
      const c = o.bloom.cell === BRUSH && r() < 0.35 ? scale([.150, .125, .100], 0.8 + r() * 0.4) : o.bloom.cell === HEADS && r() < 0.3 ? mixed(leaf, bloom, 0.35 + r() * 0.3) : scale(bloom, 0.75 + r() * 0.5, (r() - 0.5) * 0.10); // (a head in three is still in bud)
      if (o.bloom.built) {
        const l = len * 0.5; // (a flower is as large on a low bush as on a tall one)
        blossom(g, o.bloom.built, t.p.clone().addScaledVector(t.way, t.len * 0.42), dir.clone().addScaledVector(N[ti], 0.7).normalize(), l / Math.min(1.4, big), c, sky, 0.05 + r() * 0.80, r);
        return;
      }
      if (o.bloom.cup) {
        const x = new V(1, 0, 0).cross(dir).normalize(), z = dir.clone().cross(x), at = t.p.clone().addScaledVector(t.way, t.len * 0.30), open = 0.25 + r() * 0.45, rank = 0.02 + r() * 0.1;
        for (let q = 0; q < 26; q++) {
          const ring = q < 12 ? 0 : q < 20 ? 1 : 2, a = q * GOLDEN, d = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a)), l = len * [1, 1.02, 0.80][ring], way = dir.clone().addScaledVector(d, [open + 0.25, open, 0.12][ring]).normalize(), foot = at.clone().addScaledVector(d, len * [0.16, 0.12, 0.07][ring]), side = d.clone().cross(dir).normalize(), hue = ring === 2 ? [.62, .56, .46] as C3 : c;
          g.group(rank, at);
          g.card(foot, way.multiplyScalar(l), side.multiplyScalar(l * [0.24, 0.20, 0.13][ring]), LANCE, d.clone().multiplyScalar(0.8).addScaledVector(dir, 0.5).normalize(), scale(ring ? hue : mixed(leaf, hue, 0.6), 0.75), 0.7, scale(hue, 1.15), 0.7);
        }
        return;
      }
      if (o.bloom.ball) {
        const l = len * 0.5, at = t.p.clone().addScaledVector(t.way, t.len * 0.45 + l * 0.5), rank = 0.02 + r() * (o.bloom.cell === HEADS ? 0.2 : 0.7), spin = r() * 6.283;
        const ways: [P3, P3][] = [[new V(Math.cos(spin), 0.15, Math.sin(spin)), UP.clone()], [new V(-Math.sin(spin), -0.1, Math.cos(spin)), UP.clone()], [UP.clone(), new V(Math.cos(spin), 0, Math.sin(spin))]];
        for (const [see, y0] of ways) { // each lit as the side of the ball that it shows
          see.normalize();
          const y = y0.addScaledVector(see, -y0.dot(see)).normalize(), x = y.clone().cross(see).multiplyScalar(l);
          g.group(rank, at);
          g.card(at.clone().addScaledVector(y, -l), y.multiplyScalar(2 * l), x, o.bloom.cell, N[ti].clone().addScaledVector(UP, 0.8).normalize(), scale(c, 0.82), 0.45 + 0.55 * sky, c, 0.8);
        }
        return;
      }
      if (o.bloom.face) {
        const see = dir.clone().addScaledVector(N[ti], 0.6).normalize(), y = UP.clone().addScaledVector(see, -see.y).normalize().multiplyScalar(len), x = y.clone().cross(see).multiplyScalar(0.5);
        f.copy(t.p).addScaledVector(t.way, t.len * 0.42).addScaledVector(y, -0.5);
        g.group(0.02 + r() * 0.75, f);
        g.card(f, y, x, o.bloom.cell, see, c, 0.45 + 0.55 * sky, c, 1);
        if (o.bloom.dome) for (let q = 0; q < 2; q++) { // halves of it, standing on the twig
          const a = q * 1.571 + 0.7, w = y.clone().multiplyScalar(Math.sin(a) / len).addScaledVector(x, (2 * Math.cos(a)) / len), up = see.clone().multiplyScalar(len);
          g.card(f.clone().addScaledVector(y, 0.5).addScaledVector(up, -0.62), up, w.multiplyScalar(len * 0.5), o.bloom.cell, see, c, 0.45 + 0.55 * sky, c, 1);
        }
        return;
      }
      if (o.bloom.cell === CORYMB) { // a head has a top as well as a side
        f.copy(t.p).addScaledVector(dir, len * 0.62);
        const flat = dir.clone().multiplyScalar(0.5).addScaledVector(UP, 0.6).normalize(), x = new V(1, 0, 0).cross(flat).normalize(), z = flat.clone().cross(x), k = len * 0.46, turn = r() * 6.283, ux = x.clone().multiplyScalar(Math.cos(turn)).addScaledVector(z, Math.sin(turn)), uz = flat.clone().cross(ux);
        g.group(0.02 + r() * 0.16, f); // (they are what it is known by, so they go last)
        g.card(f.clone().addScaledVector(ux, -k), ux.multiplyScalar(2 * k), uz.multiplyScalar(k), HEADS, flat, c, 0.5 + 0.5 * sky, c, 1);
      }
      for (let q = 0; q < 2; q++) put(o.bloom.cell, len, o.bloom.aspect, dir.clone().add(dirOn(r).multiplyScalar(0.2)).normalize(), 0.05 + r() * 0.75, o.bloom.cell === CORYMB || o.bloom.cell === PANICLE ? mixed(leaf, c, 0.55) : c, c, 0.4 + 0.6 * sky, 0.12, 0.7);
    }
  });
  // wood, to as many of the tufts as show it
  const some = tufts.filter((t) => t.dead || (!t.inner && !t.shoot && t.p.y > 0.14 * H)), skip = Math.max(1, some.length / o.twigs), ends = some.filter((_, i) => Math.floor(i / skip) !== Math.floor((i - 1) / skip)).map((t) => t.p.clone().addScaledVector(t.way, -t.len * 0.2)), feet = Array.from({ length: o.feet }, (_, i) => {
    const a = (i / o.feet) * 6.283 + a0 + r(), q = o.spread * (0.4 + r() * 0.8);
    return { p: new V(Math.cos(a) * q, o.stilts ? 0.26 * H : o.head ? o.head * H : -0.04, Math.sin(a) * q), way: new V(Math.cos(a) * 0.9, 0.9, Math.sin(a) * 0.9) };
  });
  wooden(g, limbs(r, feet, ends, { crook: o.crook, step: Math.max(0.05, 0.085 * H), hug: o.hug ?? 0.22 }), r, { tip: o.tip * Math.max(1, big * 0.8), swell: o.swell, most: o.most * Math.max(0.6, H), bark: (n) => scale(o.grey && r() < 0.45 ? o.grey : o.wood, (n > 4 ? 1 : 0.8) * (0.8 + r() * 0.4)), dark: (p) => Math.min(0.95, 0.10 + air.open(p) * 0.9) });
  // and between its stems the bare twigs of other years, forking out to where the leaves begin: what is seen through a gap is wood and shade, not the lit ground beyond
  if (!o.dense && !o.stilts) {
    const inside = (from: P3, way: P3) => { let far = 0; for (let t = 0.06; t < 1.6 * Math.max(H, rad); t += 0.04) if (deep(f.copy(from).addScaledVector(way, t), -1) < 0.80) far = t; return far; };
    const many = Math.round((14 + 30 * Math.min(1.4, rad)) * Math.min(1, 0.4 + H));
    for (let i = 0; i < many * 2.4; i++) {
      const low = i < many, v = 0.10 + 0.88 * ((i * 0.618) % 1), a = i * GOLDEN + a0, s = Math.sqrt(1 - v * v), way = new V(Math.cos(a) * s, v, Math.sin(a) * s).add(dirOn(r).multiplyScalar(low ? 0.2 : 0.5)).normalize(), from = new V(Math.cos(a) * o.spread * 0.6, (o.head ?? 0) * H, Math.sin(a) * o.spread * 0.6);
      const far = inside(from, way);
      if (far < 0.12) continue;
      if (!low) from.addScaledVector(way, far * (0.25 + r() * 0.40));
      if (from.y < 0) from.y = 0;
      const len = low ? far * (0.80 + r() * 0.15) : Math.min(0.32, far * (0.35 + r() * 0.2)), side = dirOn(r).cross(way).normalize().multiplyScalar(len * (0.34 + r() * 0.12)), c = scale(o.grey && r() < 0.6 ? o.grey : o.wood, 0.7 + r() * 0.4), light = low ? 0.16 : 0.22 + 0.2 * r();
      g.group(0.04 + r() * 0.6, from);
      g.card(from, way.clone().multiplyScalar(len), side, TWIG, way.addScaledVector(UP, 0.4).normalize(), scale(c, 0.7), -light, c, 0.6);
    }
  }
  for (const { path, dead } of stems) {
    const a = r() * 6.283, c = scale(dead ? o.grey ?? DRAB : o.wood, 0.8 + r() * 0.5), w = o.tip * Math.max(1, big * 0.8);
    g.group(0.05 + r() * 0.5, path[0]);
    g.strap(path, (t) => w * (1.5 - t), new V(Math.cos(a), 0.2, Math.sin(a)).normalize(), () => c, () => -0.8);
  }
  if (o.head) { // the old stem: crooked, stringy, and thick again where every winter's cuts have healed
    const m = 6, lean = dirOn(r).setY(0).multiplyScalar(0.10 * H * r()), path = Array.from({ length: m + 1 }, (_, i) => { const t = i / m, way = Math.sin(t * Math.PI); return new V(lean.x * way + gauss(r) * 0.010 * way, -0.04 + (o.head! * H + 0.06) * t, lean.z * way + gauss(r) * 0.010 * way); }), w = o.most * (0.8 + r() * 0.3);
    g.group(0.004, path[0]);
    g.limb(path, path.map((_, i) => w * [1.25, 0.95, 0.88, 0.80, 0.84, 1.06, 0.80][i]), 7, scale(o.wood, 0.9 + r() * 0.3), -0.5, BARK, (_, q) => 0.80 + 0.36 * ((q * 0.618) % 1));
  }
  for (let i = 0; i < (o.stilts ?? 0); i++) { // each root leaves the stem in an arch, and some fork before they reach the mud
    const a = i * GOLDEN + r() * 0.5, y = H * (0.20 + r() * 0.26), far = H * (0.12 + r() * 0.38), t0 = 0.018 * Math.max(0.7, H / 2.2), at = (t: number, side: number) => new V(Math.cos(a + side) * far * Math.sin(t * 1.571) ** 0.8, y * (1 + 0.12 * Math.sin(t * 3.1)) * (1 - t ** 2.2) - 0.05 * t, Math.sin(a + side) * far * Math.sin(t * 1.571) ** 0.8), c = scale(o.wood, 0.8 + r() * 0.5);
    g.group(0.04 + r() * 0.25, at(0, 0));
    g.limb([0, 0.25, 0.5, 0.75, 1].map((t) => at(t, 0)), [t0, t0 * 0.85, t0 * 0.75, t0 * 0.7, t0 * 0.65], 5, c, -0.6);
    if (r() < 0.6) { g.group(0.3 + r() * 0.4, at(0.4, 0)); g.limb([at(0.4, 0), at(0.65, 0.12), at(0.85, 0.3), at(1, 0.42)], [t0 * 0.7, t0 * 0.6, t0 * 0.55, t0 * 0.5], 4, c, -0.6); }
  }
  // what stands over the crown when it has flowered
  if (o.wands && (bloom || !o.wands.splay) && (seed * 0.618) % 1 < (o.wands.some ?? 1)) {
    const lean = new V(gauss(r) * 0.14, 1, gauss(r) * 0.14), stand = live.map((t, i) => ({ t, n: N[i] })).filter(({ t }) => !t.inner && t.p.y > 0.45 * H && t.way.y > (o.wands!.splay ? 0.1 : 0.55)), W = o.wands;
    for (let i = 0; i < W.n * Math.PI * rad * rad && stand.length; i++) {
      const { t, n } = stand[Math.floor(r() * stand.length)];
      if (!W.splay && lumps(t.p, W.bunch === undefined ? 5 : 9, seed + 11) < (W.bunch ?? -0.32)) continue;
      const len = W.len[0] + (W.len[1] - W.len[0]) * r() ** 1.4, dir = lean.clone().addScaledVector(t.way, W.splay ?? 0.35).add(dirOn(r).multiplyScalar(W.stray ?? 0.16)).normalize(), b = r() * 6.283;
      f.copy(t.p).add(dirOn(r).multiplyScalar(gap * 0.4)).addScaledVector(dir, len * (0.05 - (W.sunk ?? 0)));
      g.group(W.cell === PANICLE ? 0.03 + r() * 0.55 : 0.15 + r() * 0.8, f); // (the pale stalks of a sagebrush are what one sees of it across a flat: its leaves go first)
      if (W.stems) { // (one in ten has gone to straw)
        const head = r() < 0.10 ? mixed(bloom!, [.34, .25, .12], 0.4 + r() * 0.4) : scale(bloom!, 0.72 + r() * 0.42, (r() - 0.5) * 0.08), l = len * Math.min(1, 0.35 + 0.6 * H);
        if (i % 6) { // near by each head is a round knot on a stem of its own; every sixth is a drawing of a whole spray, and those are the last to go
          for (let q = 0; q < 9; q++) {
            const way = dir.clone().add(dirOn(r).multiplyScalar(0.36)).normalize(), wide = 0.007 + r() * 0.011, neck = f.clone().addScaledVector(way, l * (0.24 + r() * 0.20)), c = scale(head, 0.85 + r() * 0.3, (r() - 0.5) * 0.06), a = r() * 6.283;
            g.group(0.32 + r() * 0.66, neck);
            g.strap([f.clone().addScaledVector(way, -0.32 * l), neck], () => 0.0010, new V(Math.cos(a), 0, Math.sin(a)), () => scale(W.stems!, 0.75 + r() * 0.4), (t) => 0.3 + 0.6 * t);
            g.spike(neck, way.clone().multiplyScalar(wide * 1.7), wide, KNOT, 1, 0, scale(c, 0.9), c, 0.95);
            const x = new V(Math.cos(a), 0, Math.sin(a)).cross(way).normalize(), z = way.clone().cross(x);
            g.card(neck.clone().addScaledVector(way, wide * 1.05).addScaledVector(z, -wide * 1.1), z.multiplyScalar(wide * 2.2), x.multiplyScalar(wide), KNOT, way.clone().addScaledVector(UP, 0.5).normalize(), c, 0.95, c, 1);
          }
          continue;
        }
        g.group(0.05 + r() * 0.3, f);
        g.stems(f.addScaledVector(dir, -0.42 * l), dir.clone().multiplyScalar(l), new V(Math.cos(b), 0, Math.sin(b)).multiplyScalar(l * W.aspect), W.cell, n.clone().addScaledVector(UP, 0.8).normalize(), scale(W.stems, 0.75 + r() * 0.4), head, 0.95, 0.57, 0.65);
        continue;
      }
      if (W.cell === LAVENDER && i % 4) { // near by each stalk is a stalk and each head is round; every fourth is a drawing of three, and those are the last to go
        for (let q = 0; q < 3; q++) {
          const way = dir.clone().add(dirOn(r).multiplyScalar(0.16)).normalize(), l = len * (0.80 + r() * 0.25), head = l * (0.24 + r() * 0.12), at = f.clone().add(dirOn(r).multiplyScalar(0.02)), neck = at.clone().addScaledVector(way, l - head), c = r() < 0.08 ? mixed(bloom!, [.30, .25, .17], 0.6) : scale(bloom!, 0.75 + r() * 0.5, (r() - 0.5) * 0.12), a = r() * 6.283;
          g.group(0.30 + r() * 0.68, at);
          g.strap([at, neck], () => 0.0009, new V(Math.cos(a), 0, Math.sin(a)), () => scale(mixed(leaf, [.16, .19, .11], 0.4), 0.9), (t) => 0.4 + 0.5 * t);
          g.spike(neck, way.multiplyScalar(head), 0.0062, LAVENDER, 0.10, 0.62, scale(c, 0.8), c, 0.95);
        }
        continue;
      }
      if (W.cell === LAVENDER) g.group(0.05 + r() * 0.25, f);
      g.card(f, dir.multiplyScalar(len), new V(Math.cos(b), 0, Math.sin(b)).multiplyScalar(len * W.aspect), W.cell, UP, W.splay ? mixed(leaf, bloom!, 0.25) : scale(W.colours[Math.floor(r() * W.colours.length)], 0.8 + r() * 0.4), W.splay ? 0.95 : -0.95, // (like wood, a wand stays as long as it is where others are left out: grown for them they were pale plates as large as a hand)
        W.splay ? scale(bloom!, 0.8 + r() * 0.5, (r() - 0.5) * 0.1) : undefined, 0.8);
    }
  }
  // as tall and as wide as its leaves came out
  const high = Math.max(...live.map((t) => t.p.y + t.way.y * t.len * 0.4)), wide = Math.max(...live.map((t) => Math.hypot(t.p.x, t.p.z) + t.len * 0.2));
  g.leafed = high / big; // (a wide bush has fewer sprays than it should, each larger)
  g.mat = wide / high > 1.15;
  return { plant: g.sized(high), radius: wide / high, tall: high };
}

/** A hedge's clipped face out of the library: the places of its two pictures, and how many metres one is across. */
export interface Face { cells: number[]; across: number }

/** A piece of clipped hedge, `long` by `broad` metres and H tall, to be set end to end with the next: leaves (`blade` long, metres, and set as photocopy/garden.py says) in short shoots on five sides, cut to one
 *  face, and dark within. `ragged`: how far a shoot stands out of the face, metres: little under the shears, a hand's breadth between fields. */
export function hedge(seed: number, leaf: C3, flower: C3 | null, H: number, [long, broad, ragged, blade = 0.02, twigs = 0]: readonly number[], own?: Face): Grown {
  if (own) leaf = [leaf[0] * 0.60, leaf[1] * 0.64, leaf[2] * 0.18]; // (so many small waxed leaves take light, and blue, from the sky)
  const r = mulberry(seed), g = new Plant(), hx = long / 2, hz = broad / 2, top = 2 * hx * 2 * hz, side = 2 * hx * H, end = 2 * hz * H, area = top + 2 * side + (own ? 0.55 : 0.7) * end, batter = 0.05;
  // a twig as long as its leaves ask for: a leaf is that share of its picture
  const [cell, share] = ([[SMALL, 0.13], [ROUND, 0.1], [BROAD, 0.17], [NEEDLE, 0.2]] as const)[twigs], shoot = Math.min(0.32, Math.max(0.1, blade / share)), gap = Math.max(own ? own.across * 0.35 : shoot / 3.4, Math.sqrt(area / 850));
  g.clings = true; // it is cut to follow the ground
  g.trim = g.faced = !!own;
  for (const c of own?.cells ?? [cell]) onSheet(c, 0, 0); // (the picture of many stands beside that of one, so that one comes first)
  const box = (out: number, rank: number, skin: number, dark: number) => { // the whole of it in fourteen faces: as many as a bush's (Plant.shell)
    const y0 = -0.05, y1 = H * (out > 1 ? 1 : own ? 0.95 : 0.96), X = hx * (out > 1 ? 1.02 : 1), quad = (a: P3, b: P3, c: P3, d: P3, n: P3, w: number, h: number, lo: number, hi: number) => {
      const u = r() * 0.5, v = [[-0.9 + u, 0.04], [-0.9 + u + w, 0.04], [-0.9 + u + w, 0.04 + h], [-0.9 + u, 0.04 + h]].map(([s, t], i) => { const p = [a, b, c, d][i], q = i < 2 ? lo : hi; return g.vert(p.x, p.y, p.z, n, ...onSheet(skin, Math.min(0.95, s), Math.min(0.96, t)), scale(leaf, dark * (0.8 + r() * 0.4)), -q); });
      g.tri(v[0], v[1], v[2], v[0], v[2], v[3]);
    };
    g.group(rank, new V(0, 0.12 * H, 0));
    const w = Math.min(0.62, long * 0.5), h = Math.min(0.9, H * 0.8);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const a = -X + (i * 2 * X) / 3, b = a + (2 * X) / 3, z = s * hz * out; quad(new V(a, y0, z), new V(b, y0, z), new V(b, y1, z * (1 - batter)), new V(a, y1, z * (1 - batter)), new V(0, 0.45, s).normalize(), w, h, 0.22, 0.75); }
    for (const s of [-1, 1]) quad(new V(s * X, y0, -hz * out), new V(s * X, y0, hz * out), new V(s * X, y1, hz * out * (1 - batter)), new V(s * X, y1, -hz * out * (1 - batter)), new V(s, 0.45, 0).normalize(), w, h, 0.2, 0.6);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const a = -X + (i * 2 * X) / 3, b = a + (2 * X) / 3, z = s * hz * out * (1 - batter); quad(new V(a, y1, 0), new V(b, y1, 0), new V(b, y1, z), new V(a, y1, z), UP, w, Math.min(0.5, broad * 0.6), 1, 0.85); }
  };
  g.solid = true;
  box(own ? 0.90 : 0.93, -1, BODY, own ? 0.55 : 0.85); // (behind the layer that never goes: a picture as wide as this has leaves as long as a hand)
  box(1.0, -1.2, NET, own ? 0.60 : 0.95);
  g.group(-2, new V());
  const o = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => g.vert(x * (hx + 0.12), 0, z * (hz + 0.16), UP, ...onSheet(BLOT, x, 0.5 + z * 0.5), [1, 1, 1], -1));
  g.tri(o[0], o[1], o[2], o[0], o[2], o[3]);
  g.group(0, new V()); // (0 keeps its size: grown for the others that went, it stood out through the leaves as a black box)
  // the dark inside, so that no light comes through between the leaves; narrower and lower toward its ends, or it would show past the next piece where the hedge turns
  const at = onSheet(SOLID, 0, 0.5), dark = scale(leaf, own ? 0.16 : 0.50), rows = [-1, -0.72, 0.72, 1].map((x) => {
    const k = Math.abs(x) === 1 ? 0.45 : 0.84, y1 = Math.abs(x) === 1 ? H * 0.74 : H - Math.max(0.03, H * 0.07);
    return [[-0.05, -k], [y1, -k], [y1, k], [-0.05, k]].map(([y, z]) => g.vert(x * hx * 0.98, y, z * hz, new V(x * 0.3, y > 0 ? 1 : 0.4, z).normalize(), ...at, dark, y > 0 ? -0.45 : -0.2));
  });
  for (let i = 0; i < 3; i++) for (let q = 0; q < 3; q++) { const [a, b, d, e] = [rows[i][q], rows[i + 1][q], rows[i + 1][q + 1], rows[i][q + 1]]; g.tri(a, b, d, a, d, e); }
  for (const e of [rows[0], rows[3]]) g.tri(e[0], e[1], e[2], e[0], e[2], e[3]);
  if (own) { // and before it a dim layer of the same leaves that never goes, so that however few of the outer ones are left there is no black between them
    const S = own.across * 1.4, lay = (at: P3, n: P3, i: number) => {
      const up = dirOn(r).projectOnPlane(n).normalize();
      g.group(0.012 + i * 1e-4, at);
      g.card(at.clone().addScaledVector(up, -S / 2), up.clone().multiplyScalar(S), new V().crossVectors(up, n).multiplyScalar(S / 2), own.cells[i & 1], n, scale(leaf, 0.36 + r() * 0.10), 0.6, undefined, 1);
      g.fixed(4); // (it is what is behind the others: turned to the eye it would leave a hole)
    }, over = (w: number, step = 0.62) => { const k = Math.max(1, Math.round(w / (S * step))); return Array.from({ length: k }, (_, i) => ((i + 0.5) / k - 0.5) * w); };
    let i = 0;
    for (const x of over(long)) {
      for (const y of over(H * 0.94)) for (const s of [-1, 1]) lay(new V(x, y + H * 0.46, s * hz * 0.88), new V(0, 0.12, s).normalize(), i++);
      for (const z of over(broad * 0.86)) lay(new V(x, H - Math.max(0.02, H * 0.045), z), UP.clone(), i++);
      for (const s of [-1, 1]) lay(new V(x, H * 0.955 - 0.01, s * hz * (0.86 - batter)), new V(0, 0.72, s * 0.70), i++); // (where the top turns into the side)
    }
    for (const z of over(broad * 0.8, 0.75)) for (const y of over(H * 0.9, 0.75)) for (const s of [-1, 1]) lay(new V(s * hx * 0.985, y + H * 0.45, z), new V(s, 0.12, 0).normalize(), i++);
  }
  if (own) for (let i = 0, k = Math.ceil((2 * long) / (own.across * 0.42)); i < k; i++) { // the shears round that edge a little, and shoots stand out of it
    const s = i & 1 ? 1 : -1, wide = own.across * (0.8 + r() * 0.3), n = new V((r() - 0.5) * 0.5, 0.72 + gauss(r) * 0.25, s * 0.70).normalize(), up = dirOn(r).projectOnPlane(n).normalize(), at = new V((((i + 0.5) / k - 0.5) * 2 + (r() - 0.5) * 0.04) * hx, H - wide * 0.10 + gauss(r) * 0.008, s * (hz * (1 - batter) - wide * 0.13));
    g.group(0.03 + ((i * 0.618) % 1) * 0.7, at);
    g.card(at.clone().addScaledVector(up, -wide * 0.5), up.clone().multiplyScalar(wide), new V().crossVectors(up, n).multiplyScalar(wide * 0.5), own.cells[i & 1], n, scale(leaf, 0.58 + r() * 0.26, (r() - 0.5) * 0.06), 0.9, undefined, 1);
  }
  const n = Math.round(area / gap ** 2), p = new V(), way = new V(), wd = new V(), wave = (x: number, y: number, z: number) => Math.sin(x * 5.1 + seed) * Math.sin(y * 4.3 + z * 3.7 + seed * 1.7);
  for (let i = 0; i < n; i++) {
    let q = ((i * 0.618034) % 1) * area, sky: number; // (spread evenly, or there are holes)
    const out = wave(p.x, p.y, p.z) * ragged * 0.6 + gauss(r) * (ragged * 0.55 + 0.006), u = (((i * 0.754878 + 0.3) % 1) + (r() - 0.5) * 0.06 - 0.5) * (own ? 2.12 : 2), v = Math.min(1, Math.max(0, ((i * 0.56984) % 1) + (r() - 0.5) * 0.06));
    if ((q -= top) < 0) { p.set(u * hx, H - gap * 0.4 + out, (v - 0.5) * 2 * hz * (1 - batter)); way.set(0, 1, 0); sky = 1; }
    else if ((q -= 2 * side) < 0) { const s = r() < 0.5 ? -1 : 1; p.set(u * hx, v * H, s * (hz * (1 - batter * v) - gap * 0.3 + out)); way.set(0, 0.35, s); sky = 0.38 + 0.5 * v; }
    else { const s = r() < 0.5 ? -1 : 1; p.set(s * (hx - gap * (own ? 0.7 : 0.3)), own ? 0.05 * H + v * H * 0.86 : v * H, u * hz * (own ? 0.72 : 1)); way.set(s, 0.35, 0); sky = 0.3 + 0.4 * v; }
    way.normalize();
    const face = way.clone().add(dirOn(r).multiplyScalar(0.55)).normalize(), dir = dirOn(r).addScaledVector(UP, 0.45).projectOnPlane(way).normalize().addScaledVector(way, (ragged < 0.05 ? 0.04 : 0.3) + r() * (ragged < 0.05 ? 0.22 : 0.35)).normalize(), len = shoot * (0.8 + r() * 0.4), k = 0.74 + r() * 0.52, young = r() < (own ? 0.14 : 0.25);
    wd.crossVectors(dir, way.clone().add(dirOn(r).multiplyScalar(0.6))).normalize().multiplyScalar(len * 0.48); // it lies in the face, more or less
    if (own) { // it is a picture of a piece of the face, looked at from in front: it lies in it any way round and flat, for on edge its leaves would be streaks
      const tip1 = way.y > 0.9 && i % 5 < 3; // (but its top is seen along itself, so small tips stand up out of that)
      const n = way.addScaledVector(dirOn(r), tip1 ? 0.85 : i % 3 ? 0.07 : 0.15).normalize(), up = dirOn(r).projectOnPlane(n).normalize(), wide = own.across * (tip1 ? 0.42 + r() * 0.16 : 0.92 + r() * 0.3);
      wd.crossVectors(up, n).multiplyScalar(wide * 0.5);
      g.group(0.03 + r() * 0.96, p.clone());
      g.card(p.clone().addScaledVector(up, -wide * 0.5), up.multiplyScalar(wide), wd, own.cells[i & 1], n, scale(young || (sky === 1 && r() < 0.5) ? mixed(leaf, [leaf[0] * 1.35, leaf[1] * 1.15, leaf[2]], 0.6) : [leaf[0], leaf[1] * 0.96, leaf[2] * 0.72], (sky === 1 ? 0.70 : 0.46) + r() * 0.26, (r() - 0.5) * 0.06), sky, undefined, 1); // (its top has the light and the new leaves)
      if (!tip1) g.fixed(4); // (cut to one face, it does not turn out of it to be looked at: that is a shard a hand long)
      if (flower && r() < 0.06) g.card(p.clone().addScaledVector(n, 0.01), up.multiplyScalar(0.3), wd.multiplyScalar(0.3), PETALS, n, petal(flower), sky);
      continue;
    }
    const foot = p.clone().addScaledVector(dir, -len * 0.55);
    g.group(0.03 + r() * 0.96, foot);
    const bloom = flower && r() < 0.06;
    g.card(foot, dir.multiplyScalar(len), wd, bloom ? PETALS : cell, face, scale(leaf, k * 0.55), sky, bloom ? petal(flower) : scale(young ? mixed(leaf, [leaf[0] * 1.4, leaf[1] * 1.18, leaf[2]], 0.7) : leaf, k, (r() - 0.5) * 0.08), 0.6);
  }
  return { plant: g.sized(H), radius: Math.hypot(hx, hz) / H, tall: H };
}
