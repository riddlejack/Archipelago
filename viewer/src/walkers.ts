// People on foot, stepped with the traffic: along the walks, waiting at the kerb, crossing when they may, stepping round each other.
import { DT, byHour, type Traffic } from './traffic';
import { ASPHALT, Cells, along, hash, walkAt, type At, type Cross, type Ground, type Roads } from './roads';
import type { Walk, Walks } from './walks';
import type { FolkDoc } from './folk';

export interface Walker {
  id: number; /** how many go together */ size: number; walk: Walk; dir: 1 | -1; s: number; lat: number; keep: number; pace: number; v: number; came: number;
  /** the crossing it is on */ cross: Cross | null; stand: number;
  x: number; z: number; yaw: number; ox: number; oz: number; oyaw: number;
}
export interface Stander { x: number; z: number; yaw: number; seed: number; /** on a bridge, where there is one */ up: boolean }

const HOURS = [0.12, 0.07, 0.04, 0.02, 0.02, 0.05, 0.15, 0.4, 0.7, 0.7, 0.7, 0.8, 1, 0.95, 0.85, 0.85, 0.9, 1, 1, 0.85, 0.7, 0.5, 0.35, 0.2];

export class Walkers {
  readonly list: Walker[] = [];
  readonly standing: Stander[] = [];
  private readonly on: Walker[][];
  /** stretches of each walk nobody goes along, because a photo was taken across them */
  private readonly shut: [number, number][][];
  private rolls = 0;
  private readonly p: At = { x: 0, z: 0, dx: 0, dz: 0 };

  constructor(readonly walks: Walks, readonly roads: Roads, private readonly traffic: Traffic, ground: Ground, hour: number, folk?: FolkDoc, kept: (x: number, z: number, r?: number) => boolean = () => false, most = 3000) {
    const all = walks.walks, sum: number[] = [], h = byHour(folk?.hours.street ?? HOURS, hour) * (folk?.street ?? 1);
    this.on = all.map(() => []);
    this.shut = all.map((w) => {
      const l: [number, number][] = [];
      for (let s = 0; ; s = Math.min(w.len, s + 1)) {
        along(w, s, this.p);
        if (kept(this.p.x, this.p.z, w.half + 0.4)) { const e = l[l.length - 1]; if (e && e[1] >= s - 1.01) e[1] = s; else l.push([s, s]); }
        if (s >= w.len) return l;
      }
    });
    let total = 0;
    for (const w of all) sum.push((total += (w.len / 100) * w.busy));
    // most go alone, so 1.45 people to a party
    const n = Math.round(Math.min(most, total * h) / 1.45);
    for (let i = 0; i < n; i++) {
      const r = hash(i, 31) * total;
      let lo = 0, hi = sum.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (sum[m] < r) lo = m + 1; else hi = m; }
      const w = all[lo], u = hash(i, 32), s = hash(i, 33) * w.len, g = hash(i, 34);
      if (w.over.some((o) => s > o.s0 - 0.5 && s < o.s1 + 0.5) || this.shut[w.id].some(([a, b]) => s > a - 1.5 && s < b + 1.5)) continue;
      const size = g < 0.68 ? 1 : g < 0.92 ? 2 : g < 0.98 ? 3 : 4;
      const side = this.roads.left ? -1 : 1, slow = w.c === 'path' || w.busy < 0.6 ? 0.9 : 1;
      const k: Walker = { id: i, size, walk: w, dir: u < 0.5 ? 1 : -1, s, lat: 0, keep: side * (hash(i, 35) * 1.3 - 0.3), pace: (1.05 + hash(i, 36) * 0.5 - (size - 1) * 0.06) * slow, v: 0, came: hash(i, 37) * 40, cross: null, stand: 1 + hash(i, 38) * 1.3,
        x: 0, z: 0, yaw: 0, ox: 0, oz: 0, oyaw: 0 };
      k.v = k.pace;
      k.lat = this.fit(w, s, k.keep * w.half, k.dir);
      along(w, s, this.p);
      k.x = k.ox = this.p.x - this.p.dz * k.lat * k.dir;
      k.z = k.oz = this.p.z + this.p.dx * k.lat * k.dir;
      k.yaw = k.oyaw = Math.atan2(this.p.dx * k.dir, this.p.dz * k.dir);
      this.list.push(k);
      this.on[w.id].push(k);
    }
    this.idle(ground, h, new Set(folk?.spots.map((s) => s.do)), kept);
  }

  /** People who are not going anywhere: at bus stops, by benches, talking outside shops. */
  private idle(ground: Ground, h: number, told: Set<string>, kept: (x: number, z: number, r?: number) => boolean): void {
    const put = (x: number, z: number, yaw: number, seed: number, up = true): void => {
      if (!kept(x, z, 0.4) && ground.classAt(x, z) !== ASPHALT && !this.walks.built.solid(x, z)) this.standing.push({ x, z, yaw, seed, up });
    };
    this.roads.doc.things.forEach(([k, x, , z], i) => {
      // where the world itself says who waits and who sits, nobody is guessed
      if ((k !== 'stop' || told.has('wait')) && (k !== 'bench' || told.has('bench'))) return;
      const town = Math.min(1, this.walks.built.density(x, z) / 0.3), n = Math.round((k === 'stop' ? 5 : 0.8) * hash(i, 41) * h * (0.3 + town));
      const r = this.roads.beside(x, z, 14);
      for (let j = 0; j < n; j++) {
        if (k === 'stop' && r) {
          // a row under the shelter's roof, in front of its bench, and past its ends when it is full
          const row = (j - (n - 1) / 2) * 0.85 + (hash(i * 9 + j, 43) - 0.5) * 0.3, off = r.road.w / 2 + 0.8 + hash(i * 9 + j, 42) * 0.5, s = r.s + row + (Math.abs(row) > 1.45 ? Math.sign(row) * 0.7 : 0);
          along(r.road.line, s, this.p);
          put(this.p.x - this.p.dz * off * r.side, this.p.z + this.p.dx * off * r.side, Math.atan2(this.p.dz * r.side, -this.p.dx * r.side) + (hash(i * 9 + j, 44) - 0.5) * 1.6, 5000 + i * 9 + j);
        } else if (k === 'bench') put(x + (hash(i * 9 + j, 42) - 0.5) * 2.2, z + (hash(i * 9 + j, 43) - 0.5) * 2.2, hash(i * 9 + j, 44) * 6.28, 5000 + i * 9 + j);
      }
    });
    for (const w of this.walks.walks) {
      const at = along(w, w.len / 2, this.p), shops = this.walks.built.shops(at.x, at.z), n = Math.floor((w.len / 100) * w.busy * h * 0.06 * (0.5 + shops) + hash(w.id, 45));
      if (w.len < 9 || w.over.length || w.busy < 1) continue;
      for (let i = 0; i < n; i++) {
        const s = 2 + hash(w.id * 31 + i, 46) * (w.len - 4), side = hash(w.id * 31 + i, 47) < 0.5 ? 1 : -1, a = hash(w.id * 31 + i, 48) * 6.28, two = hash(w.id * 31 + i, 49) < 0.6;
        along(w, s, this.p);
        const x = this.p.x - this.p.dz * side * (w.half + 0.55), z = this.p.z + this.p.dx * side * (w.half + 0.55), q = 0.45;
        put(x, z, a, 9000 + w.id * 31 + i, w.deck);
        if (two) put(x + Math.sin(a) * 2 * q, z + Math.cos(a) * 2 * q, a + Math.PI + 0.2, 9500 + w.id * 31 + i, w.deck);
      }
    }
  }

  /** How far out to walk, kept off the walls on either side. */
  private fit(w: Walk, s: number, lat: number, dir: number): number {
    const i = Math.max(0, Math.min(w.free.length / 2 - 1, Math.round(s))) * 2;
    return Math.max(w.free[i], Math.min(w.free[i + 1], lat * dir)) * dir;
  }

  private may(c: Cross, width: number, time: number): boolean {
    const m = c.arm?.cross ?? c, g = m.node?.signal;
    if (g && m.arm) return m.cars === 0 && walkAt(g, m.arm.phase, width, time) === 1;
    m.want = 1;
    if (m.patience > 8 || m.cars) return false;
    if (!m.arm && this.traffic.near(m)) return false;
    if (!m.arm) for (const d of [0, 1] as const) for (const l of m.road.lanes[d]) for (const x of l.crosses) if (x.cross === m && this.traffic.threat(l, x.s)) return false;
    return true;
  }

  private steps = 0;
  /** what else stands about: tables, stalls, people in company. `empty` is quick, `free` looks at walls and roads too */
  round: { empty(x: number, z: number, r: number): boolean; free(x: number, z: number, r: number, steep: number): boolean } | null = null;

  step(time: number): void {
    if (this.steps++ % 3 === 0) { this.traffic.feet = new Cells(12); for (const k of this.list) this.traffic.feet.add(k.x, k.z, k); }
    for (const c of this.roads.crosses) {
      c.want = 0;
      // cars that have waited long enough get their turn
      if (c.patience > 8 && (c.patience += DT) > 14) c.patience = 0;
    }
    for (const k of this.list) {
      k.ox = k.x; k.oz = k.z; k.oyaw = k.yaw;
      this.one(k, time);
    }
  }

  private one(k: Walker, time: number): void {
    const w = k.walk;
    let want = w.c === 'steps' ? k.pace * 0.55 : k.pace;
    for (const o of w.over) {
      const near = k.dir > 0 ? o.s0 : o.s1, far = k.dir > 0 ? o.s1 : o.s0, d = (near - k.s) * k.dir, past = (k.s - far) * k.dir, m = o.cross.arm?.cross ?? o.cross;
      if (k.cross === m) {
        want = Math.max(want, 1.25);
        if (past > 0.2) { m.on--; k.cross = null; }
      } else if (past < 0 && d < k.stand && d > -0.6) {
        // the far half of a wide road is crossed in the same go
        if (k.cross || this.may(o.cross, o.s1 - o.s0, time)) { if (k.cross) k.cross.on--; k.cross = m; m.on++; } else want = 0;
      }
    }
    // where a photo looks, people turn back
    for (const [a, b] of this.shut[w.id]) {
      const d = k.dir > 0 ? a - k.s : k.s - b;
      if (d < 1 && d >= 0 && !k.cross) { k.dir = -k.dir as 1 | -1; k.lat = -k.lat; break; }
    }
    // keep off whoever is coming, and off the heels of whoever is slower
    let lat = k.keep * w.half;
    for (const o of this.on[w.id]) {
      if (o === k) continue;
      const d = (o.s - k.s) * k.dir;
      if (d < 0 || d > 2.6) continue;
      const side = o.lat * o.dir * k.dir - k.lat, room = 0.3 + 0.18 * (k.size + o.size);
      if (Math.abs(side) > room || (o.dir === k.dir && o.v >= k.v)) continue;
      lat = k.lat + (side > 0 ? -1 : 1) * room;
      if (o.dir === k.dir && d < 1.1) want = Math.min(want, o.v);
    }
    const lim = w.half + (w.half > 0.5 ? 0.2 : 0);
    lat = Math.max(-lim, Math.min(lim, lat));
    if (this.round && k.v > 0 && !k.cross) {
      // round a table or a party in the way, on whichever side is nearer
      along(w, k.s + k.dir * 1.6, this.p);
      const at = (l: number): [number, number] => [this.p.x - this.p.dz * l * k.dir, this.p.z + this.p.dx * l * k.dir], [x, z] = at(lat);
      if (!this.round.empty(x, z, 0.3)) for (const d of [0.5, -0.5, 1, -1, 1.5, -1.5, 2.1, -2.1]) { const [u, v] = at(lat + d); if (Math.abs(lat + d) < lim + 0.7 && this.round.free(u, v, 0.32, 1)) { lat += d; break; } }
    }
    lat = this.fit(w, k.s + k.dir * 1.1, lat, k.dir);
    k.lat += Math.max(-0.7 * DT, Math.min(0.7 * DT, lat - k.lat));
    k.v += Math.max(-2.5 * DT, Math.min(1.6 * DT, want - k.v));
    if (k.v < 0.02) k.v = 0;
    if (!k.v) return;
    // walk toward a point a stride ahead: corners round themselves off
    along(w, k.s + k.dir * 1.1, this.p);
    let tx = this.p.x, tz = this.p.z;
    const over = k.dir > 0 ? k.s + 1.1 - w.len : 1.1 - k.s;
    if (over > 0) { along(w, k.dir > 0 ? w.len : 0, this.p); tx = this.p.x + this.p.dx * k.dir * over * 0.2; tz = this.p.z + this.p.dz * k.dir * over * 0.2; }
    tx -= this.p.dz * k.lat * k.dir; tz += this.p.dx * k.lat * k.dir;
    const ex = tx - k.x, ez = tz - k.z, d = Math.hypot(ex, ez) || 1, go = k.v * DT;
    const yaw = Math.atan2(ex, ez), turn = Math.atan2(Math.sin(yaw - k.yaw), Math.cos(yaw - k.yaw));
    if (d > 0.15) k.yaw += Math.max(-4 * DT, Math.min(4 * DT, turn));
    k.x += (ex / d) * Math.min(go, d);
    k.z += (ez / d) * Math.min(go, d);
    k.came += go;
    k.s += k.dir * go * (d > 2 ? 0.4 : 1);
    if (k.dir > 0 ? k.s >= w.len : k.s <= 0) this.turn(k);
  }

  private turn(k: Walker): void {
    const w = k.walk, c = this.walks.corners[k.dir > 0 ? w.b : w.a], from = k.dir > 0 ? w.b : w.a;
    along(w, k.dir > 0 ? w.len : 0, this.p);
    const hx = this.p.dx * k.dir, hz = this.p.dz * k.dir;
    let sum = 0;
    const out = c.walks.map((o) => {
      const fwd = o.a === from;
      along(o, fwd ? 0 : o.len, this.p);
      const cos = (this.p.dx * hx + this.p.dz * hz) * (fwd ? 1 : -1), v = o === w && c.walks.length > 1 ? 0 : (o.busy + 0.03) * (1.25 + cos) + 1e-4;
      if (this.shut[o.id].some(([a, b]) => (fwd ? a < 1.5 : b > o.len - 1.5))) return 0;
      sum += v;
      return v;
    });
    let r = hash(this.rolls++, 88) * sum, i = sum ? 0 : c.walks.indexOf(w);
    while (sum && i < out.length - 1 && (r -= out[i]) > 0) i++;
    const o = c.walks[i], dir: 1 | -1 = o === w ? (-k.dir as 1 | -1) : o.a === from ? 1 : -1;
    const l = this.on[w.id];
    l.splice(l.indexOf(k), 1);
    this.on[o.id].push(k);
    k.walk = o; k.dir = dir; k.s = dir > 0 ? 0 : o.len;
    // a crossing drawn in pieces is still one crossing: nobody waits in the middle of a road
    if (!k.cross) return;
    const q = o.over.find((v) => (dir > 0 ? v.s0 : o.len - v.s1) < 1);
    k.cross.on--;
    k.cross = q ? q.cross.arm?.cross ?? q.cross : null;
    if (k.cross) k.cross.on++;
  }
}
