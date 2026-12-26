// Which vehicle stands or drives where: by what the country's registers and streets say (doc.traffic, written by
// photocopy/traffic_tables.py), its colours and liveries, how old its cars are, and the year the world shows.
import type { WorldDoc } from './load';
import type { TrafficLook } from './road-doc';
import { mulberry } from './noise';
import type { Design } from './vehicle-kit';

/** Everything that may be on the road; photocopy/traffic_tables.py has the same names. */
export const KINDS = ['city', 'hatch', 'sedan', 'wagon', 'suv_small', 'suv', 'minivan', 'pickup', 'pickup_big', 'van', 'box_truck', 'truck', 'bus', 'minibus', 'taxi', 'kei', 'keivan', 'rickshaw', 'motorcycle', 'scooter', 'bicycle', 'cargo_bike', 'ebike', 'cycle_rickshaw', 'tram'] as const;
export type CarKind = (typeof KINDS)[number];
/** Length and width on the road, metres. */
export const SIZES: Record<CarKind, [number, number]> = {
  city: [3.6, 1.64], hatch: [4.25, 1.8], sedan: [4.8, 1.86], wagon: [4.75, 1.84], suv_small: [4.55, 1.87], suv: [4.95, 1.98], minivan: [5.05, 1.98], pickup: [5.35, 1.88], pickup_big: [5.85, 2.05], van: [5.95, 2.05], box_truck: [7.4, 2.4], truck: [9.5, 2.5], bus: [12, 2.55], minibus: [7.1, 2.1],
  taxi: [4.8, 1.86], kei: [3.4, 1.48], keivan: [3.4, 1.48], rickshaw: [2.7, 1.35], motorcycle: [2.1, 0.8], scooter: [1.85, 0.7], bicycle: [1.8, 0.6], cargo_bike: [2.4, 0.8], ebike: [1.8, 0.65], cycle_rickshaw: [2.7, 1.1], tram: [27, 2.45],
};

/** For a world that says nothing about its traffic. */
const ANY: Record<string, number> = { sedan: 0.28, hatch: 0.2, suv_small: 0.22, suv: 0.1, minivan: 0.05, van: 0.07, pickup: 0.05, taxi: 0.03 };
const COLOURS: Record<string, number> = { white: 0.28, black: 0.2, grey: 0.18, silver: 0.12, blue: 0.09, red: 0.07, green: 0.02, beige: 0.02, brown: 0.02 };
/** What still counts as the same thing where a design is missing. */
const KIN: Partial<Record<CarKind, CarKind[]>> = {
  city: ['hatch', 'kei'], wagon: ['hatch', 'sedan'], suv: ['suv_small'], suv_small: ['suv'], minivan: ['suv', 'van'], pickup: ['pickup_big'], pickup_big: ['pickup'], box_truck: ['van'], truck: ['box_truck', 'van'], minibus: ['van', 'bus'], kei: ['city', 'hatch'], keivan: ['van', 'kei'], hatch: ['suv_small', 'sedan'],
};

/** Paint as it leaves the works: a few of each. */
const PAINTS: Record<string, number[]> = {
  white: [0xdedfdd, 0xd9d9d3, 0xe2e2df, 0xd3d5d4], black: [0x0b0c0e, 0x101215, 0x0f1520, 0x1b1816, 0x1f2226, 0x141a1a], grey: [0x474b50, 0x32363b, 0x5a5e63, 0x3c4148, 0x6b7074], silver: [0x9fa3a6, 0xa9adb0, 0x8d9195, 0xb4b7b8], blue: [0x1c3660, 0x27497d, 0x17233d, 0x3d6290, 0x5f86a8], red: [0x8c1218, 0x6d0f16, 0xa5201c, 0x7a1a20],
  green: [0x2b3a30, 0x3f5244, 0x5d6b58, 0x1f3a2c], brown: [0x4e3a2c, 0x5e4a3a, 0x3c2a24], beige: [0xb5a88f, 0xc7bca4, 0x9d8f76], yellow: [0xd8a21c, 0xe0b52a], orange: [0xb4551c, 0xc9641a],
};
/** What the colour words of a livery mean; HEX in traffic_tables.py. */
const LIVERY: Record<string, number> = {
  white: 0xeceded, black: 0x111317, grey: 0x5a5e63, silver: 0xa9adb0, blue: 0x27497d, red: 0xa5201c, green: 0x2f6b45, brown: 0x4e3a2c, beige: 0xcdbf9f, yellow: 0xf0ab12, orange: 0xdd6a1c, cream: 0xe5dcc3, pink: 0xd9437a, gold: 0xb99a4a, turquoise: 0x2a9d9a, purple: 0x4b2a55, lightblue: 0x7db2d6, indigo: 0x17203a, maroon: 0x5c1a22, lime: 0x8fbf2f,
};
/** What one of its words means; or a number of six digits after a #. */
export const hex = (n: string): number => LIVERY[n] ?? (n.startsWith('#') ? parseInt(n.slice(1), 16) : 0x8d9296);

export interface Look { design: string; /** which of its wheels */ wheel: number; /** the second colour of a livery, or -1 */ second: number }

function draw(list: [string, number][], r: number): string {
  let t = r * list.reduce((s, [, w]) => s + w, 0);
  for (const [v, w] of list) if ((t -= w) < 0) return v;
  return list[list.length - 1][0];
}
const dice = (seed: number, salt: number): (() => number) => mulberry(Math.floor(seed * 7919) ^ salt);
/** what works for its living and has changed little */
const HEAVY = new Set<CarKind>(['box_truck', 'truck', 'bus', 'minibus', 'tram', 'rickshaw']);
/** what a country has its own of */
const LOCAL = new Set<CarKind>(['taxi', 'minibus', 'rickshaw']);
/** private cars, one as good as another to whoever parks */
const KERB = new Set<CarKind>(['city', 'hatch', 'sedan', 'wagon', 'suv_small', 'suv', 'minivan']);
const T = (doc: WorldDoc): Partial<TrafficLook> => doc.traffic ?? {};
/** Vehicles that drive and park like cars; two wheels are placed by scooters.ts, trams run on rails. */
export const FOUR = new Set<string>(['city', 'hatch', 'sedan', 'wagon', 'suv_small', 'suv', 'minivan', 'pickup', 'pickup_big', 'van', 'box_truck', 'truck', 'bus', 'minibus', 'taxi', 'kei', 'keivan', 'rickshaw']);

type Livery = [share: number, body: string, second: string];
/** The same seed wears the same one, whoever asks. */
const livery = (own: Livery[], seed: number): Livery => own[Number(draw(own.map((l, i) => [String(i), l[0]]), dice(seed, 0x1b873593)()))];

/** What colour one of that kind is there: the trade's own, white for what works for its living, or what people buy. */
export function colourOf(doc: WorldDoc, kind: CarKind, seed: number): number {
  const r = dice(seed, 0x2c1b3c6d), t = T(doc), own = t.livery?.[kind];
  if (own?.length) return hex(livery(own, seed)[1]);
  if (['van', 'box_truck', 'truck', 'minibus'].includes(kind) && r() < 0.7) return PAINTS.white[Math.floor(r() * 4)];
  const shades = PAINTS[draw(Object.entries(t.colours ?? COLOURS), r())] ?? PAINTS.grey;
  return shades[Math.floor(r() * shades.length)];
}

/** A car such as might stand in a street of that place. */
export function pickCar(doc: WorldDoc, seed: number): { kind: CarKind; colour: number } {
  const mix = Object.entries(T(doc).bodies ?? ANY).filter(([k]) => FOUR.has(k)), kind = draw(mix.length ? mix : Object.entries(ANY), dice(seed, 0x5bd1e995)()) as CarKind;
  return { kind, colour: colourOf(doc, kind, seed) };
}

export class Choice {
  /** driven on the left, by somebody who sits on the right */
  readonly other: boolean;
  private readonly by = new Map<CarKind, [string, number][]>();
  private readonly seen = new Map<number, Look>();

  constructor(private readonly doc: WorldDoc, private readonly index: Record<string, Design & { wheel?: boolean }>) {
    const cc = (doc.place.cc ?? '').toUpperCase();
    this.other = doc.traffic ? doc.traffic.wheel_right > 0.5 : ['GB', 'IE', 'JP', 'AU', 'NZ', 'IN', 'ZA', 'TH', 'HK', 'SG', 'MY'].includes(cc);
  }

  /** The designs of a kind that are about, and how common each is: by the year, and by how old the cars there are. */
  private designs(kind: CarKind): [string, number][] {
    let l = this.by.get(kind);
    if (l) return l;
    const cc = (this.doc.place.cc ?? '').toUpperCase(), year = T(this.doc).year ?? this.doc.era ?? 2025, old = T(this.doc).old_share ?? 0.14, all = Object.entries(this.index).filter(([, d]) => !d.wheel);
    if (kind === 'taxi' && !all.some(([, d]) => d.kind === 'taxi' && (!d.where || d.where.split(' ').includes(cc)))) {
      // nothing made for the trade there: an ordinary car with a sign on its roof, and of those the one that fleets bought while it was about
      const rank = ([n, w]: [string, number]): number => (this.index[n].cab && year < 2012 ? 9 : 1) * w;
      l = ((year < 2008 ? [['sedan', 0.95], ['minivan', 0.05]] : [['sedan', 0.6], ['suv_small', 0.33], ['minivan', 0.07]]) as [CarKind, number][]).flatMap(([k, w]) => { const own = this.designs(k).slice().sort((a, b) => rank(b) - rank(a)).slice(0, 1); return own.map(([n]) => [`${n}+`, w] as [string, number]); });
      this.by.set(kind, l);
      return l;
    }
    // a kind nobody made yet gives way to its kin of that time; only of what has no such kin is the oldest there is taken
    const kin = [kind, ...(KIN[kind] ?? []), 'sedan' as CarKind], tries = kin.map((k): [CarKind, boolean] => [k, HEAVY.has(kind)]);
    for (const [k, any] of [...tries, ...kin.map((k): [CarKind, boolean] => [k, true])]) {
      const own = all.filter(([, d]) => d.kind === k && (!d.where || d.where.split(' ').includes(cc)));
      // a cab, a bus or a three-wheeler made for that country is the one it uses
      const local = LOCAL.has(kind) ? own.filter(([, d]) => d.where) : [], from = local.length ? local : own;
      if (!from.length) continue;
      l = from.map(([n, d]) => {
        const age = year - Math.max(d.year, Math.min(year, d.till ?? 0));
        // (where most cars are old, as in Havana, those of our grandfathers are still about)
        return [n, d.share * (age < (d.till ? 0 : -3) ? 0 : age > 38 && old > 0.6 ? (age > 60 ? 5 : 1.2) : age > 60 ? 0.0005 : age > 38 ? 0.03 * old : age > 18 ? 0.35 * old + 0.02 : age > 9 ? 0.55 + old : 1)] as [string, number];
      });
      if (!l.some(([, w]) => w > 0)) { if (!any) continue; l = [[from.reduce((a, b) => (a[1].year < b[1].year ? a : b))[0], 1]]; }
      break;
    }
    this.by.set(kind, (l ??= [[all[0][0], 1]]));
    return l;
  }

  /** A design of some other kind that takes up as much of the kerb, by what is about. */
  private kindred(kind: CarKind, r: () => number): string | null {
    const long = SIZES[kind][0], mix = Object.entries(T(this.doc).bodies ?? ANY).filter(([k]) => k !== kind && KERB.has(k as CarKind) && SIZES[k as CarKind][0] < long + 0.25 && SIZES[k as CarKind][0] > long - 0.7);
    return mix.length ? draw(this.designs(draw(mix, r()) as CarKind), r()) : null;
  }

  look(kind: CarKind, seed: number): Look {
    let k = this.seen.get(seed);
    if (!k) {
      const r = dice(seed, 0x2f0b4c47), own = T(this.doc).livery?.[kind];
      let design = draw(this.designs(kind), r());
      const which = own?.length ? livery(own, seed) : null, wheel = Math.floor(r() * 64);
      // where there is but one design of a kind, half of them are of another kind as long, or a street of 1995 is a row of one estate car
      if (this.designs(kind).length < 2 && KERB.has(kind) && r() < 0.5) design = this.kindred(kind, r) ?? design;
      this.seen.set(seed, (k = { design, wheel, second: which?.[2] ? hex(which[2]) : -1 }));
      this.own(k);
      if (this.seen.size > 4000) this.seen.clear();
    }
    return k;
  }

  private own(k: Look): Look { const s = this.index[k.design]?.second; if (s && k.second < 0) k.second = hex(s); return k; }

  /** The looks of cars that stand: one whose like stands within sight of it already draws again, a few times over, since chance alone puts
   *  twins side by side far more often than anybody believes. A cab or a bus stays what it is. */
  apart(list: { kind: CarKind; seed: number; x: number; z: number }[], sight = 30): Look[] {
    const cells = new Map<string, { x: number; z: number; design: string }[]>(), cell = (x: number, z: number): string => `${Math.floor(x / sight)},${Math.floor(z / sight)}`;
    return list.map((c) => {
      const near = [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => cells.get(cell(c.x + i * sight, c.z + j * sight)) ?? [])).filter((o) => Math.hypot(o.x - c.x, o.z - c.z) < sight);
      const look = this.look(c.kind, c.seed), first = look.design, from = this.designs(c.kind), like = (d: string): number => near.reduce((n, o) => n + (o.design === d ? 1 : 0), 0);
      if (from.length > 1 && !HEAVY.has(c.kind) && c.kind !== 'taxi') {
        const r = dice(c.seed, 0x3c6ef372);
        for (let i = 0; i < 6 && like(look.design); i++) { const d = draw(from, r()); if (like(d) < like(look.design)) look.design = d; }
      }
      // of some kinds there was one design in those years: then another kind that takes up as much of the kerb, by what is about
      if (like(look.design) && KERB.has(c.kind)) {
        const r = dice(c.seed, 0x51ed270b);
        for (let i = 0; i < 8 && like(look.design); i++) { const d = this.kindred(c.kind, r); if (d && like(d) < like(look.design)) look.design = d; }
      }
      const at = cell(c.x, c.z);
      if (look.design !== first && this.index[first]?.second) look.second = -1;
      this.own(look);
      if (!cells.has(at)) cells.set(at, []);
      cells.get(at)!.push({ x: c.x, z: c.z, design: look.design });
      return look;
    });
  }
}
