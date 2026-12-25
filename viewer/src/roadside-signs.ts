// Which signs a street has and where they stand: who gives way, which way it goes, how fast, where not to stop, and its name
// at the corner. The rules are the country's; nothing on the map says where any of these are, so all of them are made up
// except the names and the ways that are one-way.
import * as THREE from 'three/webgpu';
import { along, hash, type Arm, type At, type Node, type Road } from './roads';
import { PRIORITY, paint } from './roadside-look';
import { nameBoards } from './name-boards';
import { SignAtlas } from './sign-atlas';
import { Edge, Plates, type Plate } from './sign-plates';
import { TALLEST, ownPost, signPost } from './roadside-shapes';
import type { Furniture, Spot } from './furniture';
import type { Hand } from './sign-letters';

const set = (s: string): Set<string> => new Set(s.split(' '));
/** where it says stop at every side road, and where at most of them; anywhere else a triangle is the rule */
const STOPS = set('MX GT HN SV NI CR PA CU DO AR UY PY BO PE EC CO VE BR CL US CA JP PR IL ZA NA BW LS SZ MZ PH TW KR JO SA AE OM QA BH KW');
/** arrows on boards for those who cross a one-way street, rather than a blue square for those who turn into it */
const ARROWS = set('MX GT HN SV NI CR PA CU DO AR UY PY BO PE EC CO VE BR CL US CA AU NZ JP DE AT PH');
const BARE = set('GB IE IM JE GG IN PK BD LK NP'); // small side roads whose paint says it all
const HAND: Hand = { bold: 14, narrow: 0.78 }, FREE: Hand = { bold: 12.5, narrow: 0.88 };
const wide = (n: Node): Arm[] => n.arms.filter((a) => a.road.rank > 0);
const dot = (a: { dx: number; dz: number }, b: { dx: number; dz: number }): number => a.dx * b.dx + a.dz * b.dz;

/** The arms of a junction without lights whose traffic waits, and whether everybody stops in turn. */
export function givers(n: Node, priority: string): { arms: Arm[]; all: boolean } {
  const real = wide(n);
  if (n.signal || n.byLights || real.length < 3) return { arms: [], all: false };
  const top = Math.max(...real.map((a) => a.road.rank)), into = real.filter((a) => a.road.lanes[a.end ? 0 : 1].length > 0), minor = into.filter((a) => a.road.rank < top);
  if (minor.length) return { arms: minor, all: false };
  if (priority === 'all_way_stop' && real.length > 2) return { arms: into, all: into.length > 1 };
  if (priority === 'right') return { arms: [], all: false };
  // among equals the one that ends here gives way; at a crossing of equals, the narrower
  const stem = real.filter((a) => !real.some((o) => o !== a && dot(a, o) < -0.8));
  if (stem.length && stem.length < real.length) return { arms: into.filter((a) => stem.includes(a)), all: false };
  const w = Math.max(...real.map((a) => a.road.w)), first = real.find((a) => a.road.w === w)!;
  return { arms: into.filter((a) => Math.abs(dot(a, first)) < 0.7), all: false };
}

const SHORT: [RegExp, string][] = [[/ Street$/, ' St'], [/ Avenue$/, ' Ave'], [/^Avenue /, 'Ave '], [/ Boulevard$/, ' Blvd'], [/ Place$/, ' Pl'], [/ Road$/, ' Rd'], [/ Drive$/, ' Dr'], [/ Lane$/, ' Ln'], [/ Court$/, ' Ct'], [/ Terrace$/, ' Ter'], [/ Parkway$/, ' Pkwy'], [/ Square$/, ' Sq'], [/ Highway$/, ' Hwy'], [/^(West) /, 'W '], [/^(East) /, 'E '], [/^(North) /, 'N '], [/^(South) /, 'S '], [/ Alley$/, ' Aly']];

/** metres round a sign that a photo shows, where nobody makes up another */
const ALONE = 12;

interface Stand { x: number; z: number; y: number; top: number; yaw: number; node: Node | null; /** which of the posts it is */ post: number }
const sink = (top: number): number => -Math.max(0, TALLEST - Math.max(1.25, top));

export class Signs {
  readonly atlas: SignAtlas;
  readonly plates: Plates;
  private readonly stands: Stand[] = [];
  private readonly p: At = { x: 0, z: 0, dx: 0, dz: 0 };
  private seed = 1;

  constructor(private readonly f: Furniture) {
    this.atlas = new SignAtlas(f.side);
    this.plates = new Plates(this.atlas);
    this.atlas.board('stickers');
  }

  /** The streets' own signs. After the lamps and signals are up, so that names can hang on them. */
  lay(): void {
    this.posted();
    for (const n of this.f.roads.nodes) this.junction(n);
    for (const r of this.f.roads.roads) this.street(r);
    for (const n of this.f.roads.nodes) this.names(n);
    this.crossings();
    if (this.f.doc.called) nameBoards(this, this.f, this.f.doc.called);
  }

  /** Those that a photo shows, each on its own post; none is made up beside them. */
  private posted(): void {
    (this.f.doc.posted ?? []).forEach((q, i) => {
      const y = this.f.ground.height(q.x, q.z), hue = parseInt(q.post.slice(1), 16), s = this.f.stock(`post ${q.post} ${q.broad}`, () => ownPost(hue, q.broad)), out = q.broad / 2 + 0.012;
      s.add(q.x, y, q.z, q.yaw, { stretch: q.y + q.h / 2 - 0.03 - TALLEST });
      this.f.take(q.x, q.z, 0.3);
      this.plates.face(this.atlas.picture(`photo ${i}`, q.face, q.out, q.w, q.h, 256), { x: q.x + Math.sin(q.yaw) * out, y: y + q.y, z: q.z + Math.cos(q.yaw) * out, yaw: q.yaw, seed: 0.02 });
      this.f.count.signs++;
    });
  }

  private luck(...n: number[]): number { return hash(n[0] * 131 + (n[1] ?? 0), 400 + (n[2] ?? 0)); }

  /** Posts of the country's kind; timber ones are for the open road, and towns that have them there use steel. */
  private steel(x: number, z: number): boolean { return this.f.side.signs.post === 'wood' && this.f.side.american && this.town(x, z); }
  private posts(x: number, z: number): ReturnType<Furniture['stock']> {
    const { f } = this, { side } = f;
    return this.steel(x, z) ? f.stock('town sign post', () => signPost({ ...side, signs: { ...side.signs, post: 'square_perforated', post_colour: 'steel' } })) : f.stock('sign post', () => signPost(side));
  }
  /** A post of that kind, its head `top` metres up. */
  post(x: number, y: number, z: number, yaw: number, top: number): number {
    const s = this.posts(x, z);
    s.add(x, y, z, yaw, { stretch: sink(top) });
    this.f.take(x, z, 0.2);
    return s.at.length / 4 - 1;
  }
  /** how far in front of its post's middle a board hangs */
  private out(x: number, z: number): number { const { post, post_colour } = this.f.side.signs; return this.steel(x, z) ? 0.055 : post === 'wood' || post_colour === 'wood' ? 0.076 : post === 'u_channel' ? 0.034 : post === 'square_perforated' ? 0.055 : 0.061; }

  /** One post with boards on it from the top down, the lowest of them `low` over the ground, and maybe one behind the first. */
  stand(at: { x: number; z: number }, dx: number, dz: number, faces: string[], low: number, node: Node | null = null, scale = 1, behind = ''): Stand {
    const id = this.seed++, knock = hash(id, 401) < 0.07 ? (hash(id, 402) - 0.5) * 0.8 : (hash(id, 402) - 0.5) * 0.12, yaw = Math.atan2(dx, dz) + knock, y = this.f.ground.height(at.x, at.z), boards = faces.map((n) => this.atlas.board(n)), roll = (hash(id, 403) - 0.5) * (hash(id, 404) < 0.1 ? 0.22 : 0.035);
    let h = low;
    const rows = boards.map((b) => ({ b, y: 0 })).reverse();
    for (const r of rows) { r.y = h + (r.b.h * scale) / 2; h += r.b.h * scale + 0.025; }
    const last = boards[0], top = h - 0.025 - (last.out === 'rect' ? -0.03 : last.out === 'up' || last.out === 'house' ? last.h * scale * 0.28 : last.out === 'diamond' ? last.h * scale * 0.15 : 0.03);
    const post = this.post(at.x, y, at.z, yaw, top), out = this.out(at.x, at.z);
    for (const r of rows) this.plates.face(r.b, { x: at.x + Math.sin(yaw) * out, y: y + r.y, z: at.z + Math.cos(yaw) * out, yaw, seed: hash(id, 405), roll: roll + (hash(id, 406) - 0.5) * 0.03 }, scale);
    if (behind) this.plates.face(this.atlas.board(behind), { x: at.x - Math.sin(yaw) * out, y: y + rows[rows.length - 1].y, z: at.z - Math.cos(yaw) * out, yaw: yaw + Math.PI, seed: hash(id, 407), roll: -roll }, scale);
    this.f.count.signs += faces.length + (behind ? 1 : 0);
    const s = { x: at.x, z: at.z, y, top: h, yaw, node, post };
    this.stands.push(s);
    return s;
  }

  /** Room for a post beside a road near s, on the pavement and clear of what is there; if it can be, with no pole before it for those who come from `to`. */
  room(r: Road, s: number, side: number, out = 0.5, r0 = 0.25, to: { dx: number; dz: number } | null = null): Spot | null {
    let any: Spot | null = null;
    const own = this.f.kerb(r, s, side, out);
    if (this.f.doc.posted?.some((q) => Math.hypot(q.x - own.x, q.z - own.z) < ALONE)) return null;
    for (const d of [0, 0.8, -0.8, 1.6, -1.6, 2.6, -2.6, ...(to ? [3.4, -3.4] : [])]) {
      const q = this.f.kerb(r, s + d, side, out);
      if (!this.f.open(q.x, q.z, r) || !this.f.clear(q.x, q.z, r0)) continue;
      // (nor where a shop's awning would hang about it)
      const back = this.f.kerb(r, s + d, side, out + 1.3), x = back.x, z = back.z;
      if (this.f.built.solid(x, z) && (this.f.built.boards?.(x, z) ?? -Infinity) > -Infinity) continue;
      if (!to || this.seen(q, to)) return q;
      any ??= q;
    }
    return any;
  }
  /** Nothing stands between a post here and a driver twenty metres off, a lane's width out from the kerb. */
  private seen(q: Spot, to: { dx: number; dz: number }): boolean {
    for (let d = 0.9; d < 9; d += 0.7) if (!this.f.clear(q.x + to.dx * d + Math.sin(q.yaw) * d * 0.17, q.z + to.dz * d + Math.cos(q.yaw) * d * 0.17, 0.3)) return false;
    return true;
  }
  private town(x: number, z: number): boolean { return this.f.built.density(x, z) > 0.03; }
  private low(town: boolean): number { return town ? (this.f.side.american ? 2.13 : 2.2) : 1.5; }

  // ---------------------------------------------------------------------------------------------------------- junctions

  private junction(n: Node): void {
    const { f } = this, { side, roads } = f, real = wide(n), town = this.town(n.x, n.z), sure = side.order, low = this.low(town);
    if (n.arms.length < 3 || n.gate) return;
    const { arms, all } = givers(n, side.priority), at = (a: Arm, back: number): number => (a.end ? a.road.line.len - a.cut - back : a.cut + back), near = (a: Arm): number => (a.end ? 1 : -1) * f.keep, id = n.id;
    for (const a of arms) {
      const r = a.road, stop = STOPS.has(side.cc) || this.luck(id, a.end, 1) < 0.14, share = BARE.has(side.cc) && r.rank < 3 ? 0.3 : side.american || !town ? 1 : sure;
      if (this.luck(id, r.id, 2) > share) continue;
      const k = this.room(r, at(a, 0.2), near(a), 0.55, 0.25, a);
      if (!k) continue;
      this.stand(k, a.dx, a.dz, stop && all && side.american ? ['stop', 'allway'] : [stop ? 'stop' : 'yield'], low, n);
    }
    // the yellow square that says the road goes first
    if (arms.length && !all && PRIORITY.has(side.cc)) for (const a of real) {
      if (arms.includes(a) || a.road.rank < 3 || !a.road.lanes[a.end ? 0 : 1].length || this.luck(id, a.road.id, 3) > (town ? 0.35 : 0.6)) continue;
      const k = this.room(a.road, at(a, town ? 6 : 40), near(a), town ? 0.5 : 1.3, 0.25, a);
      if (k) this.stand(k, a.dx, a.dz, ['priority'], low);
    }
    for (const a of real) {
      const r = a.road, way = a.end ? -r.oneway : r.oneway; // 1: it leads away from here
      if (!way || r.rank > 5 || r.line.len < 18) continue;
      if (way < 0) { // out of here comes traffic: nobody goes in
        for (const e of [near(a) * -1, near(a)]) {
          if (e === near(a) && (r.w < 6.5 || this.luck(id, r.id, 4) < 0.35) || this.luck(id, r.id, 5) > sure * 0.9) continue;
          const k = this.room(r, at(a, 1.4), e, 0.5, 0.25, { dx: -a.dx, dz: -a.dz });
          if (k) this.stand(k, -a.dx, -a.dz, ['noentry'], low);
        }
      } else if (ARROWS.has(side.cc)) {
        for (const o of real) if (o !== a && Math.abs(dot(a, o)) < 0.6 && o.road.lanes[o.end ? 0 : 1].length && this.luck(id, o.road.id, 6) < sure) {
          // beyond the crossing, before whoever comes along the arm o
          along(r.line, at(a, 0.6), this.p);
          const e = (-this.p.dz * o.dx + this.p.dx * o.dz) > 0 ? -1 : 1, k = this.room(r, at(a, 0.9), e, 0.5, 0.25, o);
          // a driver on o heads the other way than o points; their right hand is (-tz, tx)
          if (k) this.stand(k, o.dx, o.dz, [`oneway:${a.dx * o.dz - a.dz * o.dx > 0 ? 'R' : 'L'}`], low);
        }
      } else if (this.luck(id, r.id, 7) < sure) { const k = this.room(r, at(a, 1.8), -near(a), 0.5); if (k) this.stand(k, -a.dx, -a.dz, ['oneway:U'], low); }
    }
    // how fast, after joining a bigger road
    const big = real.filter((a) => a.road.rank >= 3).length >= 2 && real.length > 2;
    for (const a of real) {
      const r = a.road;
      if (!r.lanes[a.end ? 1 : 0].length || r.line.len < 45 || r.rank < (town ? 3 : 2) && !(side.american && this.luck(id, r.id, 8) < 0.16) || !big && town || this.luck(id, r.id, 9) > (town ? 0.4 : 0.8) * sure) continue;
      const k = this.room(r, at(a, town ? 13 : 30), -near(a), town ? 0.5 : 1.4, 0.25, { dx: -a.dx, dz: -a.dz });
      if (k) this.stand(k, -a.dx, -a.dz, [this.speed(r, town)], low);
    }
    if (!town && roads.roads.length) this.ways(n, real);
  }

  /** The limit on a road of this kind here. */
  private speed(r: Road, town: boolean): string {
    const { cc } = this.f.side, mph = this.f.side.signs.speed[1] === 'mph';
    // all of New York City, since November 2014
    const { doc } = this.f, { rc, county } = doc.place as { rc?: string; county?: string };
    if (town && rc === 'US-NY' && /^(New York|Kings|Queens|Bronx|Richmond) County/.test(county ?? '') && Date.parse(doc.time.utc) > Date.UTC(2014, 10, 7)) return 'speed:25';
    // what stands there by the map, which knows it as it is these years
    if (r.limit >= 20 && Date.parse(doc.time.utc) > Date.UTC(2012, 0)) {
      const n = mph ? Math.round(r.limit / 8.045) * 5 : Math.round(r.limit / 10) * 10;
      return (cc === 'GB' || cc === 'IM') && n >= 60 ? 'national' : `speed:${n}`;
    }
    // Britain knows only the round tens, 30 wherever there are lamps and 20 among houses; past the last ones a plain white ring with a bar
    if (cc === 'GB' || cc === 'IM') return town ? `speed:${r.rank >= 3 ? 30 : 20}` : 'national';
    if (town) return `speed:${mph ? (r.rank >= 5 ? 35 : r.rank >= 3 ? 30 : 25) : r.rank < 3 ? (cc === 'JP' || cc === 'NL' || cc === 'ES' ? 30 : 40) : cc === 'JP' ? 40 : cc === 'CL' || cc === 'BR' || cc === 'ZA' || cc === 'KR' || cc === 'AU' ? 60 : cc === 'IN' ? 40 : 50}`;
    return `speed:${mph ? (r.rank >= 5 ? 55 : r.rank >= 3 ? 45 : 35) : ({ JP: 50, NL: 60, SE: 70, NO: 80, FR: 80, DE: 70, IS: 90, AU: 100, NZ: 100, ZA: 100, NA: 100, CA: 80, IN: 60, TH: 80, RU: 70 } as Record<string, number>)[cc] ?? (r.rank >= 4 ? 90 : 70)}`;
  }

  /** In open country: where the roads go, on blades that point along them. */
  private ways(n: Node, real: Arm[]): void {
    const { f } = this, { side, doc } = f, named = real.filter((a) => a.road.rank >= 2);
    if (named.length < 3 || side.priority === 'none' && this.luck(n.id, 0, 10) < 0.6) return;
    const from = named.reduce((a, b) => (b.road.rank > a.road.rank ? b : a)), to: [Arm, string][] = [];
    for (const a of named) {
      let best = '', score = 1e9;
      for (const l of doc.labels) if (['city', 'town', 'village', 'hamlet', 'locality', 'place'].includes(l.kind)) {
        const dx = l.x - n.x, dz = l.z - n.z, d = Math.hypot(dx, dz), c = (dx * a.dx + dz * a.dz) / d;
        if (c > 0.6 && d > 400 && d / c < score) { score = d / c; best = `${l.name} ${Math.max(1, Math.round(d / (side.signs.speed[1] === 'mph' ? 1300 : 800)))}`; }
      }
      if (best) to.push([a, best]);
    }
    if (!to.length) return;
    const h = 0.3, hand: Hand = { bold: 14, narrow: 0.86 }, dress = (a: Arm): [number, number] => { const [g, ink] = side.signs.direction[a.road.rank >= 6 ? 'motorway' : a.road.rank >= 4 ? 'primary' : 'local'] ?? ['white', 'black']; return [paint(g), paint(ink)]; };
    // where signs are square, one board across the way of whoever comes up the smallest road, with arrows; elsewhere blades that point
    const come = named.reduce((a, b) => (b.road.rank < a.road.rank ? b : a)), at = side.american ? come : from, back = at.cut + (side.american ? Math.min(48, at.road.line.len * 0.4) : 3), k = this.room(at.road, at.end ? at.road.line.len - back : back, (at.end ? 1 : -1) * f.keep, side.american ? 2.1 : 1.6, 0.6);
    if (!k) return;
    const y = f.ground.height(k.x, k.z);
    if (side.american) {
      const rows = to.filter(([a]) => a !== at).map(([a, s]): [Arm, string] => { const right = -a.dx * at.dz + a.dz * at.dx > 0; return [a, dot(a, at) < -0.8 ? `↑ ${s}` : right ? `${s} →` : `← ${s}`]; }), yaw = Math.atan2(at.dx, at.dz), c = Math.cos(yaw), z = Math.sin(yaw);
      const words = rows.map(([, s]) => this.atlas.word(s, hand)), w = Math.max(...words.map((t) => t.long)) * 0.15 + 0.3;
      if (!rows.length) return;
      const out = this.out(k.x, k.z);
      for (const e of [-0.3, 0.3]) this.post(k.x + c * w * e, y, k.z - z * w * e, yaw, 1.5 + rows.length * (h + 0.02));
      rows.forEach(([a], i) => { const [g, ink] = dress(a); this.plates.words(words[i], { x: k.x + z * out, y: y + 1.5 + (rows.length - i - 0.5) * (h + 0.012), z: k.z + c * out, yaw, seed: this.luck(n.id, i, 30) }, w, h, 0.15, g, ink, Edge.line); f.count.signs++; });
      return;
    }
    this.post(k.x, y, k.z, 0, 1.5 + to.length * (h + 0.03));
    to.forEach(([a, s], i) => { const [g, ink] = dress(a); this.blade(s, k, y + 1.5 + (i + 0.5) * (h + 0.03), a, h, 0.135, g, ink, Edge.line, hand, 'point', 0.42); });
  }

  // ------------------------------------------------------------------------------------------------------------- streets

  private street(r: Road): void {
    const { f } = this, { side } = f, m = along(r.line, r.line.len / 2, this.p), town = this.town(m.x, m.z);
    if (r.rank < 1 || r.rank > 5 || r.deck || !town || r.line.len < 24 || r.w < 4.5) return; // (in a lane with no kerb a post would stand in the way; and nobody parks on a bridge)
    const [s0, s1] = f.span(r, 5), bays = r.bays[0] || r.bays[1], u = hash(r.id, 410), us = side.american;
    const kind = us ? (!bays ? 'nopark' : u < 0.3 ? 'nopark' : u < 0.75 ? 'nopark:B' : 'park') : u < 0.62 ? 'nopark' : u < 0.82 ? 'nopark:B' : 'park';
    const gap = us ? 31 : 55, share = us ? 0.85 : (bays ? 0.35 : 0.5) * side.order;
    if (hash(r.id, 411) < share) for (const e of [1, -1]) {
      const c = !r.oneway ? e * f.keep : r.oneway; // which way the traffic beside this kerb goes
      for (let s = s0 + 3 + hash(r.id, 412 + e) * 12, i = 0; s < s1; s += gap * (0.8 + hash(r.id * 7 + i, 413) * 0.5), i++) {
        const k = this.room(r, s, e, 0.42);
        if (!k) continue;
        along(r.line, s, this.p);
        // turned halfway to the kerb, so that it is read from the road and from the pavement
        const { dx, dz } = this.p, t = us ? 0.75 : 0.12, nx = -dx * c * Math.cos(t) + Math.sin(k.yaw) * Math.sin(t), nz = -dz * c * Math.cos(t) + Math.cos(k.yaw) * Math.sin(t);
        const mixed = us && hash(r.id * 13 + i, 414) < 0.3 ? [kind, kind === 'park' ? 'nopark:B' : 'park'] : [kind];
        this.stand(k, nx, nz, mixed, this.low(true) - (us ? 0.05 : 0), null, us ? 1 : 0.8);
      }
    }
  }

  /** Where people cross without lights. */
  private crossings(): void {
    const { f } = this, { side } = f;
    const bars = f.roads.doc.zebras;
    for (const c of f.roads.crosses) {
      if (bars) { const p = along(c.road.line, c.s, this.p); if (!bars.some(([x, z]) => Math.hypot(x - p.x, z - p.z) < 6)) continue; }
      if (c.made || c.node?.signal || c.road.rank < 2 || side.priority === 'none' && c.id % 3) continue;
      const r = c.road, arm = ([0, 1] as const).flatMap((e) => { const n = f.roads.nodes[e ? r.b : r.a], a = n.arms.find((o) => o.road === r && o.end === e); return a && n.arms.length > 2 && (e ? r.line.len - c.s : c.s) - a.cut < 8 ? [{ n, a }] : []; })[0];
      // where the traffic stops or gives way anyway there is no more to tell it, and at a corner it is told now and then
      if (arm && (arm.n.signal || givers(arm.n, side.priority).arms.includes(arm.a) || side.american && hash(c.id, 421) > 0.3)) continue;
      if (side.cc === 'GB' || side.cc === 'IE') { for (const e of [1, -1]) { const k = this.room(r, c.s + e * 1.7, e, 0.5); if (k) f.beacon(k, c.id * 2 + (e > 0 ? 1 : 0)); } continue; }
      for (const d of [1, -1]) { // each way it is driven
        if (r.oneway && r.oneway !== d || hash(c.id * 2 + d, 420) > 0.75 * side.order) continue;
        const k = this.room(r, c.s - d * 2.1, d * f.keep, 0.5);
        if (!k) continue;
        along(r.line, c.s, this.p);
        this.stand(k, -this.p.dx * d, -this.p.dz * d, side.american ? ['crossing', `arrow:${f.keep > 0 ? 'L' : 'R'}`] : ['crossing'], this.low(true));
      }
    }
  }

  // --------------------------------------------------------------------------------------------------------------- names

  /** What a street's sign says of its name. */
  shown(name: string): string {
    const { side } = this.f;
    let s = name.replace(/\s*[([].*?[)\]]\s*/g, ' ').trim();
    if (side.american || side.cc === 'AU' || side.cc === 'NZ') for (const [a, b] of SHORT) s = s.replace(a, b);
    return side.rc === 'US-CA' || ['GB', 'IE', 'IT', 'MT', 'GR', 'CY'].includes(side.cc) && !/\d/.test(s) || side.cc === 'NZ' ? s.toLocaleUpperCase() : s;
  }

  /** A board seen from both sides that points along `a`, set back to back with itself on a post at `at`. */
  private blade(s: string, at: { x: number; z: number }, y: number, a: { dx: number; dz: number }, h: number, cap: number, ground: number, ink: number, edge: Edge, hand: Hand, out: 'rect' | 'point' = 'rect', shift = 0): void {
    const t = this.atlas.word(s, hand), w = Math.max(h * 2.4, t.long * cap + h * (out === 'point' ? 1.1 : 0.55)), id = this.seed++, seed = hash(id, 430), turn = (hash(id, 431) - 0.5) * 0.12, dx = a.dx * Math.cos(turn) - a.dz * Math.sin(turn), dz = a.dz * Math.cos(turn) + a.dx * Math.sin(turn), o = shift ? (w / 2) * shift * 2 + 0.03 : 0;
    // the side whose right hand is the way it points comes first; behind it the blade is a mirror, its point the other way
    for (const e of [1, -1]) {
      const nx = -dz * e, nz = dx * e;
      this.plates.words(t, { x: at.x + dx * o + nx * 0.003, y, z: at.z + dz * o + nz * 0.003, yaw: Math.atan2(nx, nz), seed }, w, h, cap, ground, ink, edge, out === 'point' && e < 0 ? 'left' : out, false);
    }
    this.f.count.signs++;
  }

  private names(n: Node): void {
    const { f } = this, { side } = f, [g, i, where] = side.signs.street_name, ground = paint(g), ink = paint(i);
    if (n.arms.length < 3 || side.cc === 'JP' || side.priority === 'none' && this.luck(n.id, 0, 20) < 0.75) return;
    const streets = new Map<string, Arm>();
    for (const a of wide(n)) if (a.road.name && !streets.has(a.road.name)) streets.set(a.road.name, a);
    if (!streets.size || !this.town(n.x, n.z) && !side.american) return;
    if (where === 'wall') { for (const [name, a] of streets) this.onWall(n, name, a, ground, ink, g); return; }
    if (streets.size < 2) return;
    const two = [...streets].sort(([, a], [, b]) => b.road.rank - a.road.rank).slice(0, 2) as [string, Arm][], us = side.american || where === 'pole_corner';
    const h = us ? 0.23 : 0.2, cap = us ? 0.125 : 0.105, hand = us ? HAND : FREE, edge = us ? Edge.none : Edge.line;
    const lights = f.masts.filter((m) => m.node.signal !== null && m.node.signal === n.signal && Math.hypot(m.x - n.x, m.z - n.z) < 34);
    if (lights.length && where !== 'pole') { // on the poles the lights hang from, each blade beside its pole
      for (const m of lights.slice(0, 2)) two.forEach(([name, a], j) => { const s = Math.abs(dot(a, { dx: Math.sin(m.yaw), dz: Math.cos(m.yaw) })) < 0.5 ? -1 : 1; this.blade(this.shown(name), m, m.y + 3.9 + j * 0.02 + (j ? h + 0.04 : 0), { dx: a.dx * s, dz: a.dz * s }, h * 1.1, cap * 1.1, ground, ink, edge, hand, 'rect', 0.5); });
      return;
    }
    const own = this.stands.filter((s) => s.node === n);
    const under = own[Math.floor(this.luck(n.id, 0, 21) * own.length)];
    let at: { x: number; z: number; y: number; top: number } | undefined = under;
    if (under) this.posts(under.x, under.z).more[under.post * 4 + 1] = sink(under.top + 0.02); // the same post, taller
    else for (const a of [two[1][1], two[0][1]]) {
      const k = this.room(a.road, a.end ? a.road.line.len - a.cut - 0.4 : a.cut + 0.4, (a.end ? 1 : -1) * f.keep, 0.55);
      if (!k) continue;
      const top = where === 'pole' ? 2.75 : 2.6, y = f.ground.height(k.x, k.z);
      this.post(k.x, y, k.z, k.yaw, top + (where === 'pole' ? 0.02 : 0));
      at = { x: k.x, z: k.z, y, top: where === 'pole' ? top - h * 2 - 0.04 : top };
      break;
    }
    if (!at) return;
    const stand = at;
    two.forEach(([name, a], j) => this.blade(this.shown(name), stand, stand.y + stand.top + h * (j + 0.5) + 0.02 * (j + 1), a, h, cap, ground, ink, edge, hand, 'rect', where === 'pole' ? 0.5 : 0));
  }

  /** On the houses either side of a corner, at the height of a first-floor sill. */
  /** Words somebody has painted on a board, as large as it has room for. */
  painted(say: string, at: Plate, w: number, h: number, ground: number, ink: number): void {
    const t = this.atlas.word(say, FREE);
    this.plates.words(t, at, w, h, Math.min(h * 0.55, (w - 0.12) / t.long), ground, ink, Edge.none, 'rect', false);
  }

  private onWall(n: Node, name: string, a: Arm, ground: number, ink: number, colour: string): void {
    const { f } = this, s = this.shown(name), t = this.atlas.word(s, FREE), cap = this.f.side.cc === 'GB' ? 0.09 : 0.075, two = [1, -1];
    for (const e of two) {
      if (this.luck(n.id, a.road.id, e + 24) > 0.65) continue;
      for (const back of [1, 2, 3.2]) {
        const h = cap * 2.7, w = Math.max(0.42, t.long * cap + 0.14), up = 2.7 + this.luck(n.id, a.road.id, 27) * 0.7;
        const at = f.onWall(a.road, a.end ? a.road.line.len - a.cut - back : a.cut + back, e, 14, up + h / 2 + 0.15);
        if (!at) continue;
        const low = f.ground.height(at.x, at.z) + up;
        // (never on a shop's sign: over the shop then, if that is still a height to read it from)
        const over = f.built.boards?.(at.x, at.z) ?? -Infinity, y = over > low - 0.9 && over < low + 3 ? Math.max(low, over + 0.16 + h / 2) : low;
        this.plates.words(t, { x: at.x + Math.sin(at.yaw) * 0.03, y, z: at.z + Math.cos(at.yaw) * 0.03, yaw: at.yaw, seed: this.luck(n.id, a.road.id, 28) }, w, h, cap, ground, ink, f.side.cc === 'FR' && colour === 'blue' ? Edge.green : Edge.line);
        f.count.signs++;
        break;
      }
    }
  }

  build(): void {
    this.atlas.make();
    const back = this.f.side.signs.back_colour;
    this.plates.build(this.f.glow, back === 'black' ? 0x161616 : 0xa9adae);
    this.f.group.add(this.plates.group);
  }
  fill(e: THREE.Vector3, dir: THREE.Vector3, cosH: number, zoom: number): void { this.plates.fill(e, dir, cosH, zoom); }
}
