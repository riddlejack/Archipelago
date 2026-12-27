// Where people walk: the footways the map has, and pavements beside the streets where it has none.
import type { WorldDoc } from './load';
import { strips } from './axis';
import { BARE, crushAt, sight, type CrushDoc } from './crush';
import { STEP_ON } from './decks';
import { ASPHALT, along, beside, hash, lengthOf, nearestOn, pathOf, shores, stony, weaving, Cells, type At, type Built, type Cross, type Ground, type Path, type Road, type Roads } from './roads';

export interface Walk extends Path {
  id: number; a: number; b: number; c: string;
  /** how far either side of its middle people spread */
  half: number;
  /** people for each 100 m at the busiest hour */
  busy: number;
  /** stretches that lie on a carriageway */
  over: { s0: number; s1: number; cross: Cross }[];
  /** at each metre, how far to the left and to the right of its middle somebody can be before they are at a wall or in the road; less than nought on the side they must keep off */
  room: [Float32Array, Float32Array];
  /** the metres where there is no getting by a house or a pond */
  walled: Set<number>;
  /** people on it to 100 m at the busiest hour where there is always a crowd (crush.ts), and which one */
  crush?: { n: number; by: CrushDoc };
  /** along the axis of a sight, where the map has no way: before a first view it is kept clear like a usual one */
  axis?: boolean;
  /** it runs over a bridge */
  deck: boolean;
  /** the way along it on which one sees the traffic coming, where one walks at the edge of a road */
  face?: 1 | -1;
}
export interface Corner { x: number; z: number; walks: Walk[]; /** out on the tar, where the map ends a footway at a crossing: nobody waits there */ tar?: boolean }

const FOOT = new Set(['footway', 'pedestrian', 'path', 'steps', 'living_street', 'track', 'bridleway']);
const HALF: Record<string, number> = { footway: 0.75, pedestrian: 2.4, path: 0.45, steps: 0.7, shoulder: 0.3, gutter: 0.25, jay: 0.5, living_street: 1.8, track: 0.9, bridleway: 0.6, pavement: 0.8 };
const BESIDE = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'trunk']);

const NONE = new Float32Array(0);

export class Walks {
  readonly walks: Walk[] = [];
  corners: Corner[] = [];
  /** steps up to the doors of houses (stoops.ts), which stand out into the way */
  private readonly stairs = new Cells<{ x: number; z: number; r: number }>(4);

  constructor(readonly built: Built, private readonly wet: (x: number, z: number) => boolean = () => false, private readonly raised: (x: number, z: number) => number = () => 0,
    /** in the middle of something that a place file told: a broad flight of steps, a monument */ private readonly amid: (x: number, z: number) => boolean = () => false,
    /** surely neither wet nor amid anything, anywhere in the square of two metres round a spot */ private readonly bare: (x: number, z: number) => boolean = () => false) {}

  private readonly plain = new Map<number, boolean>();
  /** Nothing to find but walls and tar in the square of two metres a spot is in: no water, no steps, no edge. Every street of a town is asked for a million
   *  spots as it opens, and hardly one lies where there is any of that. */
  private open(ground: Ground, x: number, z: number): boolean {
    const i = Math.floor(x / 2), j = Math.floor(z / 2), key = (i + 32768) * 65536 + j + 32768;
    let is = this.plain.get(key);
    if (is === undefined) {
      is = ground.even(x, z) && this.bare(i * 2 + 1, j * 2 + 1);
      if (is) this.stairs.near(i * 2 + 1, j * 2 + 1, 4.1, () => { is = false; });
      this.plain.set(key, is);
    }
    return is;
  }

  /** Paved on the map of the ground, or a floor that stands on it. */
  private paved(ground: Ground, x: number, z: number): boolean { const c = ground.classAt(x, z); return stony(c) || (c !== ASPHALT && this.raised(x, z) > 0.1); }

  /** Find them all; it can be put down at every `yield` (breath.ts). */
  *find(doc: WorldDoc, roads: Roads, ground: Ground, stairs: [x: number, z: number, r: number][] = []): Generator<void, void> {
    for (const [x, z, r] of stairs) this.stairs.add(x, z, { x, z, r });
    const src = doc.streets.filter((s) => FOOT.has(s.c));
    const lines = src.map((s) => { const q: number[] = []; for (let i = 0; i < s.p.length; i += 3) q.push(s.p[i], s.p[i + 2]); return q; }), names = src.map((s) => s.c), up = src.map((s) => !!s.b), halves = new Map<number, number>();

    // a footway drawn closer to the road's middle than its kerb is moved out to the pavement; what crosses the road is not
    const p0: At = { x: 0, z: 0, dx: 0, dz: 0 };
    for (const [l, p] of lines.entries()) {
      yield;
      if (names[l] !== 'footway' && names[l] !== 'path') continue;
      const q = pathOf(p, 4), m: number[] = [];
      for (let i = 0; i < q.n; i++) {
        let x = q.x[i], z = q.z[i];
        const b = roads.beside(x, z, 9);
        if (b && b.road.rank && b.road.deck === up[l] && b.d > b.road.w * 0.28 && b.d < b.road.w / 2 + 0.7) {
          along(b.road.line, b.s, p0);
          const o = Math.min(b.road.w / 2 + 0.8, b.road.walls - 0.6);
          if (o > b.d) { x = p0.x - p0.dz * o * b.side; z = p0.z + p0.dx * o * b.side; }
        }
        m.push(x, z);
      }
      lines[l] = m;
    }

    // the walk over a known bridge, which a map may have as a cycleway
    const sights = new Set<number>();
    for (const { p, foot } of doc.decks ?? []) {
      if (!foot) continue;
      const mid: number[] = [], v = (foot[0] + foot[1]) / 2;
      for (let i = 0; i < p.length; i += 4) {
        const i0 = Math.max(0, i - 4), i1 = Math.min(p.length - 4, i + 4), dx = p[i1] - p[i0], dz = p[i1 + 2] - p[i0 + 2], d = Math.hypot(dx, dz) || 1;
        mid.push(p[i] - (dz / d) * v, p[i + 2] + (dx / d) * v);
      }
      const q = pathOf(mid, 20), near: At = { x: 0, z: 0, dx: 0, dz: 0 };
      let has = 0, n = 0;
      for (let s = 10; s < q.len; s += 20) { n++; along(q, s, near); const { x, z } = near; if (lines.some((l, k) => up[k] && nearestOn(pathOf(l, 20), x, z).d < 5)) has++; }
      if (has > n / 2) continue;
      sights.add(lines.length); halves.set(lines.length, Math.max(0.4, (foot[1] - foot[0]) / 2 - 0.5)); up[lines.length] = true; lines.push(mid); names.push('footway');
    }

    // pavements either side of a street, unless the map already has one there; their ends meet round each corner and across each arm
    const mapped = new Cells<{ x: number; z: number; dx: number; dz: number }>(8);
    lines.forEach((p, l) => {
      if (names[l] === 'living_street' || names[l] === 'track') return;
      for (let i = 2; i < p.length; i += 2) {
        const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], d = Math.hypot(dx, dz) || 1;
        for (let t = 0; t <= d; t += 4) mapped.add(p[i - 2] + (dx * t) / d, p[i - 1] + (dz * t) / d, { x: p[i - 2] + (dx * t) / d, z: p[i - 1] + (dz * t) / d, dx: dx / d, dz: dz / d });
      }
    });
    roads.cuts();
    // where there is no pavement: along the edge, on whichever share of the roads people of that country do so
    const law = doc.traffic?.rules && doc.traffic, faces = new Map<number, 1 | -1>();
    const edge = (r: Road, side: 1 | -1, s0: number, s1: number): void => {
      if (!law || r.deck || r.rank > 5 || r.rank < 2 || r.walls < r.w / 2 + 0.2) return;
      const luck = hash([...(r.name ?? `${r.id}`)].reduce((q, c) => (q * 31 + c.charCodeAt(0)) | 0, 7), 91);
      if (luck > (r.town ? Math.max(law.walk_in_road, law.open_shoulder_walk) : law.open_shoulder_walk)) return;
      const c = r.town ? 'gutter' : 'shoulder', p = beside(r.line, s0, s1, side * (roads.kerb(r, side) + (r.town ? -0.35 : 0.35))), q: number[] = [];
      for (let i = 0; i < p.n; i += 3) q.push(p.x[i], p.z[i]);
      q.push(p.x[p.n - 1], p.z[p.n - 1]);
      // whoever keeps right walks on the left, so as to see what comes
      faces.set(lines.length, (side * (roads.left ? 1 : -1)) as 1 | -1);
      lines.push(q); names.push(c);
      ends.set(`${r.id}:0:${side}`, [q[0], q[1]]);
      ends.set(`${r.id}:1:${side}`, [q[q.length - 2], q[q.length - 1]]);
    };
    const ends = new Map<string, [number, number]>(), at: At = { x: 0, z: 0, dx: 0, dz: 0 }, trodden = (doc.folk?.crush ?? []).filter((c) => c.bare);
    for (const r of roads.roads) for (const side of [1, -1] as const) {
      if (!BESIDE.has(r.c)) continue;
      yield;
      const na = roads.nodes[r.a].arms.find((a) => a.road === r && a.end === 0)!, nb = roads.nodes[r.b].arms.find((a) => a.road === r && a.end === 1)!;
      const s0 = Math.max(0.5, na.cut), s1 = r.line.len - Math.max(0.5, nb.cut);
      if (s1 - s0 < 6) continue;
      // a lane too narrow for pavements is walked down the middle, tar or not
      const lane = r.walls < 1.9, kerb = roads.kerb(r, side), room = r.deck ? kerb + 2.2 : Math.min(r.walls - 0.3, kerb + 2.5), strip = [Math.min(kerb + 0.85, kerb + 0.25 + Math.max(0, room - kerb - 0.25) * 0.3), room];
      if (lane && side < 0) continue;
      const p = beside(r.line, s0, s1, lane ? 0 : (side * (strip[0] + strip[1])) / 2);
      let has = 0, paved = 0, clear = 0, n = 0;
      for (let s = 0; s <= p.len; s += 4) {
        along(p, s, at);
        n++;
        let near = false;
        mapped.near(at.x, at.z, 5, (m) => { if (Math.hypot(m.x - at.x, m.z - at.z) < 5 && Math.abs(m.dx * at.dx + m.dz * at.dz) > 0.8) near = true; });
        if (near) has++;
        const c = ground.classAt(at.x, at.z);
        if (stony(c) || (c === BARE && trodden.length && crushAt(trodden, at.x, at.z, 'walk')) || (r.deck && (roads.decks.walked(at.x, at.z) ?? roads.decks.paved(at.x, at.z))) || (c === ASPHALT && (r.w < r.drawn || (lane && r.town && r.w < 3.3)))) paved++;
        // the strip between the halves of a divided road is nobody's pavement
        const o = roads.beside(at.x, at.z, 14);
        if (o && o.road !== r && o.d < o.road.w / 2 + 4 && o.s > 6 && o.s < o.road.line.len - 6) has++;
        if (!this.built.solid(at.x, at.z)) clear++;
      }
      if (has <= n * 0.4 && paved < n * 0.4 && clear >= n * 0.85 && !lane) edge(r, side, s0, s1);
      if (has > n * 0.4 || paved < n * 0.6 || clear < n * 0.85) continue;
      const q: number[] = [];
      for (let i = 0; i < p.n; i += 3) q.push(p.x[i], p.z[i]);
      q.push(p.x[p.n - 1], p.z[p.n - 1]);
      halves.set(lines.length, lane ? 0.4 : Math.max(0.05, Math.min(0.8, (strip[1] - strip[0]) / 2 - 0.15)));
      up[lines.length] = r.deck;
      lines.push(q);
      names.push('pavement');
      for (const e of lane ? [1, -1] : [side]) {
        ends.set(`${r.id}:0:${e}`, [q[0], q[1]]);
        ends.set(`${r.id}:1:${e}`, [q[q.length - 2], q[q.length - 1]]);
      }
    }
    for (const n of roads.nodes) {
      if (n.arms.length < 2) continue;
      const round = [...n.arms].sort((a, b) => Math.atan2(a.dz, a.dx) - Math.atan2(b.dz, b.dx));
      round.forEach((a, i) => {
        // seen from the junction an arm's own right hand is its line's right only at the line's start
        const side = (arm: typeof a, right: 1 | -1): [number, number] | undefined => ends.get(`${arm.road.id}:${arm.end}:${arm.end ? -right : right}`);
        const b = round[(i + 1) % round.length], e = side(a, 1), f = side(b, -1);
        if (e && f && a !== b) {
          // round the corner of the two kerbs, not across it
          const D = a.dx * b.dz - a.dz * b.dx, u = Math.abs(D) > 0.3 ? ((f[0] - e[0]) * b.dz - (f[1] - e[1]) * b.dx) / D : 0, k = [e[0] + a.dx * u, e[1] + a.dz * u];
          const bent = Math.abs(D) > 0.3 && u < 0 && u > -30;
          lines.push(bent ? [...e, e[0] + (k[0] - e[0]) * 0.8, e[1] + (k[1] - e[1]) * 0.8, f[0] + (k[0] - f[0]) * 0.8, f[1] + (k[1] - f[1]) * 0.8, ...f] : [...e, ...f]);
          names.push('pavement');
        }
        const l = side(a, -1);
        if (e && l && n.arms.length > 2 && a.road.walls >= 1.9) { lines.push([...e, ...l]); names.push('pavement'); }
      });
      // a pavement the map stops drawing is taken up by ours
      for (const a of n.arms) for (const s of [1, -1]) {
        const e = ends.get(`${a.road.id}:${a.end}:${s}`);
        if (!e) continue;
        let best: { x: number; z: number } | null = null, bd = 9;
        mapped.near(e[0], e[1], 9, (m) => { const d = Math.hypot(m.x - e[0], m.z - e[1]); if (d < bd) { bd = d; best = m; } });
        if (best) { lines.push([...e, (best as At).x, (best as At).z]); names.push('pavement'); }
      }
    }

    yield;
    const axes = new Set<number>();
    for (const c of doc.folk?.crush ?? []) if (c.at.length === 4 && c.stand >= 0.05) for (const q of this.axis(c, lines, ground, roads)) { axes.add(lines.length); lines.push(q); names.push('footway'); }

    yield;
    if (law) this.jay(lines, names, roads, ground, law.jaywalk, Math.min(100, law.rules!.use_crossing));

    yield;
    const { strands, nodes } = yield* weaving(lines, 0.9, up);
    this.corners = nodes.map((n) => ({ x: n.x, z: n.z, walks: [] }));
    for (const s of strands) {
      yield;
      if (lengthOf(s.p) < 0.3) continue;
      const c = names[s.from], path = pathOf(s.p, 1), w: Walk = { ...path, id: this.walks.length, a: s.a, b: s.b, c, half: halves.get(s.from) ?? HALF[c] ?? 0.7, busy: 0, over: [], deck: !!up[s.from], room: [NONE, NONE], walled: new Set(), face: faces.get(s.from) };
      if (axes.has(s.from)) w.axis = true;
      this.walks.push(w);
      this.corners[s.a].walks.push(w);
      this.corners[s.b].walks.push(w);
      yield* this.across(w, roads);
      if (!w.deck && w.c !== 'living_street') this.middle(w, roads, ground);
      this.life(w);
      // people come from far away for these
      if (sights.has(s.from)) w.busy = 22;
    }
    for (const w of this.walks) if (w.over.length) for (const e of [0, 1]) {
      const o = w.over[e ? w.over.length - 1 : 0], c = this.corners[e ? w.b : w.a], b = (e ? w.len - o.s1 : o.s0) < 1 ? roads.beside(c.x, c.z, 14) : null;
      if (b && b.d < roads.kerb(b.road, b.side as 1 | -1) - 0.2) c.tar = true;
    }
    this.bridges(doc);
    yield;
    yield* this.squares(ground, roads);
    yield;
    this.views(doc);
    for (const c of doc.folk?.crush ?? []) if (c.scramble) this.scramble(c, c.scramble, ground, roads);
    for (const w of this.walks) this.throng(w, doc.folk?.crush ?? []);
    this.share();
    for (const w of this.walks) { yield; yield* this.widen(w, ground, roads); this.falls(w, ground, roads); if (w.c === 'living_street') this.mouth(w, roads); }
    this.floors(ground, roads);
  }

  /** What is paved beside the axis of a sight and has no way on the map (axis.ts). */
  private axis(c: CrushDoc, lines: number[][], ground: Ground, roads: Roads): number[][] {
    const old = new Cells<{ x: number; z: number }>(6), a: At = { x: 0, z: 0, dx: 0, dz: 0 };
    for (const l of lines) { const w = pathOf(l, 2); for (let s = 0; s <= w.len; s += 2) { along(w, s, a); old.add(a.x, a.z, { x: a.x, z: a.z }); } }
    const tar = (x: number, z: number): boolean => { const o = roads.beside(x, z, 14); return !!o && o.road.rank > 0 && o.d < o.road.w / 2 + 0.2; };
    return strips(c.at, c.r, {
      dry: (x, z) => !this.built.solid(x, z) && !this.wet(x, z),
      paved: (x, z) => this.paved(ground, x, z) && !tar(x, z),
      way: (x, z, r) => { let best: [number, number] | null = null, bd = r; old.near(x, z, r, (o) => { const d = Math.hypot(o.x - x, o.z - z); if (d < bd) { bd = d; best = [o.x, o.z]; } }); return best; },
    });
  }

  /** Where people run over between the crossings: from pavement to pavement, some way from the next crossing and from the corner. */
  private jay(lines: number[][], names: string[], roads: Roads, ground: Ground, share: number, far: number): void {
    const all = new Cells<At>(6), p: At = { x: 0, z: 0, dx: 0, dz: 0 }, q: At = { x: 0, z: 0, dx: 0, dz: 0 };
    lines.forEach((l, i) => { if (names[i] !== 'steps' && names[i] !== 'living_street') { const w = pathOf(l, 1); for (let s = 0; s <= w.len; s++) { along(w, s, q); all.add(q.x, q.z, { ...q }); } } });
    for (const r of roads.roads) {
      if (r.deck || !r.town || r.rank < 2 || r.rank > 4 || r.w > 17 || r.line.len < 50) continue;
      for (let k = 0, s = 20 + hash(r.id, 92) * 22; s < r.line.len - 20; s += 48, k++) {
        if (hash(r.id * 61 + k, 93) > share) continue;
        along(r.line, s, p);
        // a crossing close by is one to use
        let near = false;
        const get = Math.max(12, far);
        all.near(p.x, p.z, get, (o) => { const u = o.x - p.x, v = o.z - p.z; if (Math.abs(u * p.dx + v * p.dz) < get && Math.abs(v * p.dx - u * p.dz) < r.w / 2 - 0.5) near = true; });
        if (near) continue;
        const e = ([1, -1] as const).map((side) => {
          let best: At | null = null, bd = 1e9;
          const kerb = roads.kerb(r, side);
          all.near(p.x - p.dz * kerb * side, p.z + p.dx * kerb * side, 5, (o) => { const u = o.x - p.x, v = o.z - p.z, off = (v * p.dx - u * p.dz) * side, d = off + Math.abs(u * p.dx + v * p.dz) * 2; if (off > kerb && off < kerb + 4.5 && Math.abs(o.dx * p.dx + o.dz * p.dz) > 0.85 && d < bd) { bd = d; best = o; } });
          return best as At | null;
        });
        if (!e[0] || !e[1] || Math.abs((e[0].x - e[1].x) * p.dx + (e[0].z - e[1].z) * p.dz) > 2.5) continue;
        if ([0.1, 0.9].some((t) => this.built.solid(e[1]!.x + (e[0]!.x - e[1]!.x) * t, e[1]!.z + (e[0]!.z - e[1]!.z) * t)) || ground.classAt(p.x, p.z) !== ASPHALT) continue;
        lines.push([e[0].x, e[0].z, e[1].x, e[1].z]); names.push('jay');
      }
    }
  }

  /** A way that ends at a square goes on over it: from each such end to the others in sight, and to wherever else one can go from there. */
  private *squares(ground: Ground, roads: Roads): Generator<void, void> {
    const ends = this.corners.map((c, i) => ({ c, i })).filter(({ c }) => c.walks.length === 1 && c.walks[0].c !== 'steps'), all = new Cells<number>(40), done = new Set<string>(), old = this.walks.length;
    this.corners.forEach((c, i) => { if (c.walks.length) all.add(c.x, c.z, i); });
    const tar = (x: number, z: number): boolean => { const o = roads.beside(x, z, 14); return !!o && o.road.rank > 0 && o.d < o.road.w / 2 + 0.2; };
    const open = (x: number, z: number): boolean => stony(ground.classAt(x, z)) && !this.built.solid(x, z) && !tar(x, z) && !this.wet(x, z);
    for (const { c, i } of ends) {
      if (this.walks.length > old + 160) break;
      yield;
      // it must be wide open here, not a gap between two houses
      let wide = 0;
      for (let k = 0; k < 12; k++) if (open(c.x + Math.sin(k * 0.524) * 7, c.z + Math.cos(k * 0.524) * 7)) wide++;
      if (wide < 7) continue;
      const to: { j: number; d: number; a: number }[] = [];
      all.near(c.x, c.z, 170, (j) => { const o = this.corners[j], d = Math.hypot(o.x - c.x, o.z - c.z); if (j !== i && d > 9 && d < 170) to.push({ j, d: d * (o.walks.length === 1 ? 0.45 : 1), a: Math.atan2(o.x - c.x, o.z - c.z) }); });
      to.sort((p, q) => p.d - q.d || p.j - q.j);
      const ways: number[] = [];
      for (const t of to) {
        if (ways.length > 3) break;
        const o = this.corners[t.j], key = i < t.j ? `${i} ${t.j}` : `${t.j} ${i}`;
        if (ways.some((a) => Math.cos(a - t.a) > 0.88) || done.has(key)) continue;
        const n = Math.ceil(Math.hypot(o.x - c.x, o.z - c.z)), dx = (o.x - c.x) / n, dz = (o.z - c.z) / n, l = Math.hypot(dx, dz);
        let ok = true;
        for (let k = 1; k < n && ok; k++) ok = open(c.x + dx * k, c.z + dz * k) && (k < 3 || k > n - 3 || (open(c.x + dx * k + (dz / l) * 1.2, c.z + dz * k - (dx / l) * 1.2) && open(c.x + dx * k - (dz / l) * 1.2, c.z + dz * k + (dx / l) * 1.2)));
        if (!ok) continue;
        ways.push(t.a); done.add(key);
        // nobody goes dead straight over a square
        const off = (((i * 7919 + t.j * 104729) % 97) / 97 - 0.5) * 0.14 * n, mid: [number, number] = [(c.x + o.x) / 2 + (dz / l) * off, (c.z + o.z) / 2 - (dx / l) * off], bent = open(...mid) && open((mid[0] + c.x) / 2, (mid[1] + c.z) / 2) && open((mid[0] + o.x) / 2, (mid[1] + o.z) / 2);
        const w: Walk = { ...pathOf(bent ? [c.x, c.z, ...mid, o.x, o.z] : [c.x, c.z, o.x, o.z], 1), id: this.walks.length, a: i, b: t.j, c: 'square', half: 2.6, busy: 0, over: [], deck: false, room: [NONE, NONE], walled: new Set() };
        w.busy = Math.max(c.walks[0].busy, 1.6) * 0.8;
        this.walks.push(w); c.walks.push(w); o.walks.push(w);
      }
    }
  }

  /** Over a junction where everybody goes at once: from each corner of it straight to every other. */
  private scramble(c: CrushDoc, [x, z]: [number, number], ground: Ground, roads: Roads): void {
    const tar = (u: number, v: number): boolean => ground.classAt(u, v) === ASPHALT, ends: number[] = [], far = (i: number): number => Math.hypot(this.corners[i].x - x, this.corners[i].z - z);
    const all = this.corners.map((_, i) => i).filter((i) => { const q = this.corners[i]; return far(i) < 42 && q.walks.length > 0 && !tar(q.x, q.z) && !this.built.solid(q.x, q.z) && q.walks.some((w) => w.over.length); }).sort((p, q) => far(p) - far(q));
    for (const i of all) if (ends.every((j) => Math.hypot(this.corners[i].x - this.corners[j].x, this.corners[i].z - this.corners[j].z) > 9)) ends.push(i);
    ends.length = Math.min(ends.length, 8);
    for (const i of ends) for (const j of ends) {
      if (j <= i) continue;
      const p = this.corners[i], q = this.corners[j], d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < 9 || d > 70) continue;
      let s0 = -1, s1 = -1, on = 0, n = 0, ok = true;
      for (let s = 0; s <= d; s += 0.5, n++) { const u = p.x + ((q.x - p.x) * s) / d, v = p.z + ((q.z - p.z) * s) / d; if (this.built.solid(u, v)) ok = false; if (tar(u, v)) { if (s0 < 0) s0 = s; s1 = s + 0.5; on++; } }
      if (!ok || on < n * 0.6) continue;
      const w: Walk = { ...pathOf([p.x, p.z, q.x, q.z], 1), id: this.walks.length, a: i, b: j, c: 'footway', half: 2.6, busy: p.walks[0].busy, over: [], deck: false, room: [NONE, NONE], walled: new Set(), crush: { n: c.walk * 260, by: c } };
      const at = (s: number): At => ({ ...along(w, s, { x: 0, z: 0, dx: 0, dz: 0 }) }), cross = roads.addInner(at(s0), at(s1));
      if (!cross) continue;
      w.over.push({ s0, s1, cross });
      this.walks.push(w); p.walks.push(w); q.walks.push(w);
    }
  }

  /** Where there is always a crowd it fills the pavement from the wall to the kerb. */
  private throng(w: Walk, all: CrushDoc[]): void {
    if (!all.length || w.crush || w.c === 'jay' || w.c === 'track' || w.c === 'bridleway') return;
    const at = along(w, w.len / 2, { x: 0, z: 0, dx: 0, dz: 0 }), c = crushAt(all, at.x, at.z, 'walk');
    if (c && c.n > 0.05) w.crush = { n: c.n * 100 * (w.c === 'steps' || w.c === 'path' ? 0.5 : w.c === 'square' ? 0.7 : 1), by: c.by };
  }

  /** So many people come by in an hour, whichever way they take: over a square with something to see, crossed by twenty paths, go no more than
   *  along a street with two pavements. In a district as round Times Square every pavement has its own stream. */
  private share(): void {
    const metres = new Map<CrushDoc, number>();
    for (const w of this.walks) if (w.crush) metres.set(w.crush.by, (metres.get(w.crush.by) ?? 0) + (w.len * w.crush.n) / 100 / w.crush.by.walk);
    for (const w of this.walks) if (w.crush && sight(w.crush.by)) {
      const { at: [ax, az, bx = ax, bz = az], r } = w.crush.by;
      w.crush.n *= Math.min(1, (3 * (Math.hypot(bx - ax, bz - az) + 2 * r)) / metres.get(w.crush.by)!);
    }
  }

  private steps(x: number, z: number): boolean { let on = false; this.stairs.near(x, z, 3, (t) => { if ((t.x - x) ** 2 + (t.z - z) ** 2 < t.r ** 2) on = true; }); return on; }

  /** How much of its width there is. A street given over to walkers is used from wall to wall. */
  private *widen(w: Walk, ground: Ground, roads: Roads): Generator<void, void> {
    const n = Math.ceil(w.len) + 1, most = w.c === 'pedestrian' || w.c === 'living_street' ? 7 : w.crush && w.half > 0.5 ? 4.5 : w.half + 0.3, at: At = { x: 0, z: 0, dx: 0, dz: 0 };
    w.room = [new Float32Array(n), new Float32Array(n)];
    if (w.deck) {
      // what is under a bridge is in nobody's way on it; they keep to the pavement of the deck, in from its two railings
      const side = [0, 1].map(() => [] as number[]), CLEAR = 0.85, run = (i: number): [number, number] | null => {
        along(w, Math.min(w.len, i), at);
        const on = (o: number): boolean => roads.decks.paved(at.x - at.dz * o, at.z + at.dx * o);
        let o0 = NaN;
        for (let o = 0; o < 1.7 && o0 !== o0; o += 0.2) o0 = on(o) ? o : on(-o) ? -o : NaN;
        if (o0 !== o0) return null;
        let a = o0, b = o0;
        while (a > -4 && on(a - 0.2)) a -= 0.2;
        while (b < 4 && on(b + 0.2)) b += 0.2;
        return [a, b];
      };
      // a line on the map may lie anywhere across it: down the middle, but for where it goes on over solid ground
      const mids = Array.from(w.x, (_, i) => { const r = run(i * w.step); return r ? (r[0] + r[1]) / 2 : 0; }), solid = [w.a, w.b].map((c) => this.corners[c].walks.some((o) => !o.deck));
      const moved = mids.map((_, i) => {
        let m = 0, k = 0;
        for (let j = Math.max(0, i - 2); j <= Math.min(w.n - 1, i + 2); j++) { m += mids[j]; k++; }
        const s = i * w.step, o = (m / k) * Math.min(1, solid[0] ? s / 6 : 1, solid[1] ? Math.max(0, w.len - s) / 6 : 1);
        along(w, Math.min(w.len, s), at);
        return [at.x - at.dz * o, at.z + at.dx * o];
      });
      moved.forEach(([x, z], i) => { w.x[i] = x; w.z[i] = z; });
      for (let i = 0; i < n; i++) {
        const r = run(i);
        for (const k of [0, 1]) {
          let o = r ? (r[1] - r[0] < 2 * CLEAR ? (k ? 1 : -1) * (r[0] + r[1]) / 2 : k ? r[1] - CLEAR : -r[0] - CLEAR) : 0;
          if (!r) { const y = roads.decks.height(at.x, at.z); if (y !== null) for (const e = k ? 1 : -1; o < 2.4; o += 0.2) { const h = roads.decks.height(at.x - at.dz * (o + 0.6) * e, at.z + at.dx * (o + 0.6) * e); if (h === null || Math.abs(h - y) > 0.06) break; } o = Math.max(w.half, o); }
          // wide open, as on the pier round a tower: then the map's line is the way
          w.room[k][i] = Math.min(r && r[1] - r[0] > 6 ? 0.8 : 2.4, o); side[k].push(w.room[k][i]);
        }
      }
      const s = side[0].map((v, i) => Math.min(v, side[1][i])).sort((p, q) => p - q);
      w.half = Math.max(w.half, s[n >> 2]);
      for (const k of [0, 1]) for (let i = 1; i < n; i++) { w.room[k][i] = Math.min(w.room[k][i], w.room[k][i - 1] + 0.6); const j = n - 1 - i; w.room[k][j] = Math.min(w.room[k][j], w.room[k][j + 1] + 0.6); }
      return;
    }
    // behind the top of a quay wall the ground under the flagstones goes down in a ramp: whoever took its height would sink to the waist
    const falls = (x: number, z: number): boolean => w.c !== 'steps' && Math.hypot(ground.height(x + 0.3, z) - ground.height(x - 0.3, z), ground.height(x, z + 0.3) - ground.height(x, z - 0.3)) > 0.5;
    // no head goes through a bridge that comes down to the street, and nobody climbs out of the side of it: there the way is shut
    const { decks } = roads, low = (u: number, v: number): boolean => decks.any && decks.low(u, v, ground.height(u, v)), stood = (x: number, z: number): number => { const g = ground.height(x, z), d = decks.height(x, z); return d !== null && d - g < STEP_ON ? d : g; };
    const climbs = (): boolean => { if (!decks.any || w.c === 'steps') return false; const e = 0.4, y = stood(at.x - at.dx * e, at.z - at.dz * e); return Math.abs(stood(at.x + at.dx * e, at.z + at.dz * e) - y) > 0.45 && decks.height(at.x, at.z) !== null; };
    for (let i = 0; i < n; i++) {
      yield;
      along(w, Math.min(w.len, i), at);
      if (low(at.x, at.z) || climbs()) { w.walled.add(i); continue; }
      const road = ground.classAt(at.x, at.z) === ASPHALT, bad = (o: number): boolean => { const u = at.x - at.dz * o, v = at.z + at.dx * o; return this.built.solid(u, v) || low(u, v) || (!road && ground.classAt(u, v) === ASPHALT) || (!!w.axis && !this.paved(ground, u, v)) || (!this.open(ground, u, v) && (this.wet(u, v) || this.amid(u, v) || this.steps(u, v) || falls(u, v))); };
      // where a line on the map clips a house, or the edge of a quay, round it
      let mid = 0;
      if (bad(0) || (bad(0.4) && bad(-0.4))) { mid = NaN; for (let o = 0.5; o < 3.1 && mid !== mid; o += 0.25) for (const e of [1, -1]) if (mid !== mid && !bad(o * e) && !bad((o + 0.4) * e) && !bad((o - 0.3) * e)) mid = o * e; }
      if (mid !== mid) { if (this.built.solid(at.x, at.z) || this.wet(at.x, at.z) || this.amid(at.x, at.z)) w.walled.add(i); continue; }
      for (const k of [0, 1]) {
        const e = k ? 1 : -1;
        let o = 0;
        while (o < (road && w.crush ? Math.min(most, 2.8) : most) && !bad(mid + (o + 0.5) * e)) o += 0.25;
        w.room[k][i] = Math.min(o + mid * e, most);
      }
    }
    if (most > w.half + 1 && n > 3) { const s = [...w.room[0]].map((v, i) => Math.min(v, w.room[1][i])).sort((p, q) => p - q); w.half = Math.max(Math.min(w.half, 1), Math.min(5, s[n >> 1] - 0.3)); }
    // not even a crowd has more than one to every two square metres on their way
    if (w.crush && n > 1) { let wide = 0; for (let i = 0; i < n; i++) wide += (w.room[0][i] + w.room[1][i] + 0.6) / n; w.crush.n = Math.min(w.crush.n, 50 * Math.max(0.6, wide)); }
    // in and out of doorways and past corners by degrees
    for (const k of [0, 1]) for (let i = 1; i < n; i++) { w.room[k][i] = Math.min(w.room[k][i], w.room[k][i - 1] + 0.6); const j = n - 1 - i; w.room[k][j] = Math.min(w.room[k][j], w.room[k][j + 1] + 0.6); }
  }

  /** How high somebody on this way stands there. */
  private stood(w: Walk, x: number, z: number, ground: Ground, { decks }: Roads): number {
    const g = ground.height(x, z), d = decks.any ? decks.height(x, z) : null;
    return d !== null && (w.deck || d - g < STEP_ON) ? d : g;
  }
  /** Nor from one way to another that only meets it on the map: of those that come together somewhere the ones on the floor that most of them are on stay open. */
  private floors(ground: Ground, roads: Roads): void {
    if (!roads.decks.any) return;
    const at: At = { x: 0, z: 0, dx: 0, dz: 0 };
    this.corners.forEach((c, id) => {
      if (!c.walks.some((w) => w.deck) || c.walks.every((w) => w.deck)) return;
      const ends = c.walks.flatMap((w) => [w.a === id ? 0 : -1, w.b === id ? w.len : -1].filter((s) => s >= 0).map((s) => { along(w, s, at); return { w, s, y: this.stood(w, at.x, at.z, ground, roads) }; }));
      const level = (y: number) => ends.filter((e) => Math.abs(e.y - y) <= 0.6), main = ends.map((e) => level(e.y)).reduce((p, q) => (q.length > p.length ? q : p));
      for (const e of ends) if (!main.includes(e)) e.w.walled.add(Math.round(e.s));
    });
  }
  /** Nobody goes up or down a wall: where the map's line runs over the edge of a quay, off the side of a bridge or on past its end, the way is shut, and to
   *  either side there is room only as far as one could step. (Chicago's streets lie on two floors, and people sank ten metres into the lower one.) */
  private falls(w: Walk, ground: Ground, roads: Roads): void {
    const at: At = { x: 0, z: 0, dx: 0, dz: 0 }, n = w.room[0].length, most = w.c === 'steps' ? 1.1 : 0.6, SIDE = 0.5, stood = (x: number, z: number): number => this.stood(w, x, z, ground, roads);
    let was = NaN;
    const before = [[], []] as number[][];
    for (let i = 0; i < n; i++) {
      along(w, Math.min(w.len, i), at);
      const mid = stood(at.x, at.z), wall = Math.abs(mid - was) > most;
      if (wall) for (const o of [-2, -1, 0, 1]) w.walled.add(i + o);
      for (const k of [0, 1]) {
        const e = k ? 1 : -1, now: number[] = [];
        let y = mid;
        for (let o = SIDE, m = 0; o < w.room[k][i] + SIDE; o += SIDE, m++) {
          const h = stood(at.x - at.dz * o * e, at.z + at.dx * o * e);
          if (Math.abs(h - y) > most * SIDE + 0.15 || (!wall && Math.abs(h - before[k][m]) > most)) { w.room[k][i] = Math.max(0, o - SIDE); break; }
          now.push(y = h);
        }
        before[k] = now;
      }
      was = mid;
    }
    for (const r of w.room) for (let i = 1; i < n; i++) { r[i] = Math.min(r[i], r[i - 1] + 0.6); const j = n - 1 - i; r[j] = Math.min(r[j], r[j + 1] + 0.6); }
  }

  /** A lane for walkers and cars alike ends at the edge of the street it runs into, for those on foot. */
  private mouth(w: Walk, roads: Roads): void {
    const at: At = { x: 0, z: 0, dx: 0, dz: 0 };
    for (let s = 0; s <= Math.ceil(w.len); s++) {
      along(w, Math.min(s, w.len), at);
      if (w.over.some((o) => s > o.s0 - 1 && s < o.s1 + 1)) continue;
      roads.find.near(at.x, at.z, 9, (f) => { if (f.road.rank > 1 && f.road.c !== 'living_street' && f.road.deck === w.deck && Math.hypot(f.x - at.x, f.z - at.z) < f.road.w / 2 + 0.4) w.walled.add(s); });
    }
  }

  private *across(w: Walk, roads: Roads): Generator<void, void> {
    const at: At = { x: 0, z: 0, dx: 0, dz: 0 }, r0: At = { x: 0, z: 0, dx: 0, dz: 0 };
    let on: Road | null = null, s0 = 0, mid = 0, low = 0;
    const close = (s1: number): void => {
      if (on && low < on.w * 0.3 && s1 - s0 < 45) w.over.push({ s0, s1, cross: roads.addCross(on, mid, w.c === 'pavement' || w.c === 'jay', w.c === 'jay') });
      on = null;
    };
    for (let s = 0, n = 0; ; s = Math.min(w.len, s + 0.5)) {
      if (!(++n % 64)) yield;
      along(w, s, at);
      let best: Road | null = null, bs = 0, bd = 1e9;
      roads.find.near(at.x, at.z, 9, (f) => { const d = Math.hypot(f.x - at.x, f.z - at.z) / f.road.w; if (d < bd) { bd = d; best = f.road; } });
      if (best && (best as Road).deck === w.deck && (best as Road).c !== 'service' && (best as Road).c !== 'living_street') {
        const b = best as Road, q = nearestOn(b.line, at.x, at.z);
        along(b.line, q.s, r0);
        bs = q.s;
        const inside = q.d < b.w / 2 + 0.1 && q.s > 0.1 && q.s < b.line.len - 0.1 && Math.abs(r0.dx * at.dx + r0.dz * at.dz) < 0.92;
        if (inside && on !== b) { close(s); on = b; s0 = s; mid = bs; low = q.d; } else if (inside) { if (q.d < low) { low = q.d; mid = bs; } } else close(s);
      } else close(s);
      if (s >= w.len) break;
    }
    close(w.len);
    yield;
  }

  /** What is left of it that lies on tar by a junction: the middle, between the arms, where no road's own crossing is. */
  private middle(w: Walk, roads: Roads, ground: Ground): void {
    const at: At = { x: 0, z: 0, dx: 0, dz: 0 }, end: At = { x: 0, z: 0, dx: 0, dz: 0 };
    for (let s = 0, s0 = -1; ; s = Math.min(w.len, s + 0.5)) {
      along(w, s, at);
      const b = s < w.len && ground.classAt(at.x, at.z) === ASPHALT && !w.over.some((o) => s > o.s0 - 0.6 && s < o.s1 + 0.6) ? roads.beside(at.x, at.z, 14) : null;
      const on = !!b && !b.road.deck && b.road.rank > 0 && b.d < b.road.w / 2 + 1 && [b.road.a, b.road.b].some((n) => Math.hypot(roads.nodes[n].x - at.x, roads.nodes[n].z - at.z) < b.road.w + 8);
      if (on && s0 < 0) s0 = s;
      if (!on && s0 >= 0) {
        // a corner of tar before a crossing is part of it: there is nowhere to stand between them
        const by = s - s0 < 8 && w.over.find((o) => (o.s0 >= s - 0.1 && o.s0 - s < 1.6) || (o.s1 <= s0 + 0.1 && s0 - o.s1 < 1.6));
        if (by) { by.s0 = Math.min(by.s0, s0); by.s1 = Math.max(by.s1, s); } else if (s - s0 > 1.4 && s - s0 < 40) { along(w, s0, end); const cross = roads.addInner(end, at); if (cross) w.over.push({ s0, s1: s, cross }); }
        s0 = -1;
      }
      if (s >= w.len) break;
    }
    w.over.sort((p, q) => p.s0 - q.s0);
  }

  /** Over water nothing stands round a way, but those who cross a bridge come from its ends; and a long one is worth the walk for itself. */
  private bridges(doc: WorldDoc): void {
    // those people come to for the bridge's own sake (`sight`, from bridges.py), or that have a way of their own for them, as Brooklyn's boards
    const sights = (doc.decks ?? []).filter((d) => d.sight || d.walk);
    const seen = new Set<Walk>();
    for (const w0 of this.walks) {
      if (!w0.deck || seen.has(w0)) continue;
      const all = [w0];
      let town = 0;
      seen.add(w0);
      for (let i = 0; i < all.length; i++) for (const c of [all[i].a, all[i].b]) for (const o of this.corners[c].walks) {
        if (o.deck) { if (!seen.has(o)) { seen.add(o); all.push(o); } continue; }
        for (const x of [o.a, o.b]) town = Math.max(town, Math.min(1, this.built.density(this.corners[x].x, this.corners[x].z) / 0.35));
      }
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const w of all) for (const c of [w.a, w.b]) { const p = this.corners[c]; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
      const far = Math.hypot(x1 - x0, z1 - z0);
      // an end past the edge of what is built here says nothing: the town along the way does
      for (const w of all) for (const s of [0, 0.5, 1]) { const p = along(w, w.len * s, { x: 0, z: 0, dx: 0, dz: 0 }); town = Math.max(town, Math.min(1, this.built.density(p.x, p.z) / 0.35)); }
      // its middle lies on one of them
      const sight = sights.length > 0 && all.some((w) => {
        const m = along(w, w.len / 2, { x: 0, z: 0, dx: 0, dz: 0 });
        return sights.some(({ p }) => {
          for (let i = 4; i < p.length; i += 4) {
            const u = p[i] - p[i - 4], v = p[i + 2] - p[i - 2], t = Math.max(0, Math.min(1, ((m.x - p[i - 4]) * u + (m.z - p[i - 2]) * v) / (u * u + v * v || 1)));
            if (Math.hypot(p[i - 4] + u * t - m.x, p[i - 2] + v * t - m.z) < p[i + 3] + 6) return true;
          }
          return false;
        });
      });
      const own = far > 180 ? (sight ? 7 + 32 * town : 3 + 11 * town) : 2.6 * (0.12 + town * 0.7 + town * town * 0.6);
      for (const w of all) if (FOOT.has(w.c) || w.c === 'pavement') w.busy = Math.max(w.busy, own);
    }
  }

  /** Where people stop to look and take pictures, others are on their way there or back: on the path round a harbour more than in most of its streets. */
  private views(doc: WorldDoc): void {
    const f = doc.folk, stops = (f?.spots ?? []).filter((s) => (s.do === 'photo' || s.do === 'look') && s.at && s.n > 0.8).map((s) => ({ x: s.at![0], z: s.at![1], n: s.n }));
    if (!f || !stops.length) return;
    const at = { x: 0, z: 0, dx: 0, dz: 0 };
    for (const w of this.walks) {
      if (w.deck || !(FOOT.has(w.c) || w.c === 'pavement')) continue;
      let n = 0;
      along(w, w.len / 2, at);
      for (const s of stops) n += s.n * Math.max(0, 1 - Math.hypot(s.x - at.x, s.z - at.z) / 130);
      w.busy = Math.max(w.busy, Math.min(7, 0.9 * n) / Math.max(1, f.street));
    }
  }

  /** How many people use it: by what it is, what stands round it and what there is to buy. */
  private life(w: Walk): void {
    const at = along(w, w.len / 2, { x: 0, z: 0, dx: 0, dz: 0 }), town = Math.min(1, (w.deck ? shores(this.built, at.x, at.z) : this.built.density(at.x, at.z)) / 0.35), shops = this.built.shops(at.x, at.z);
    const wild = town < 0.015;
    const k = w.c === 'pedestrian' ? 7 : w.c === 'footway' || w.c === 'pavement' ? 2.6 : w.c === 'steps' || w.c === 'living_street' ? 1.6 : w.c === 'jay' ? 0.35 : 0.8;
    w.busy = wild ? (w.c === 'track' || w.c === 'bridleway' ? 0 : 0.02) : k * (0.12 + town * 0.7 + town * town * 0.6) * (1 + 2.2 * shops);
  }
}
