// Parties who stay where they are: at cafe tables and on benches, on the beach and on the grass, at stalls and in queues,
// at work in a field, at prayer. Each doing has one function that finds room for a party and says how it passes the time.
import * as THREE from 'three/webgpu';
import type { FolkDoc, SpotDoc } from './folk';
import type { People, PersonAt } from './people';
import { HEEL, STAIR } from './person-acts';
import { cycleOf, type Doable } from './person-gait';
import { ASPHALT, PAVING, hash } from './roads';
import { BRIGHT, Cast, PALE, QUIET, live, pick, sit, smooth, steady, turnBy, wrap, type Hands, type Party, type Role } from './doings-cast';
import type { Things } from './doings-gear';
import type { GearName } from './doings-props';
import { Area, facing, type Site } from './doings-site';
import { Route, clearWay } from './doings-lines';

export interface Ctx { site: Site; people: People; things: Things; folk: FolkDoc; cc: string; /** which way the sun is, 0 faces +z */ sun: number }
type XZY = [x: number, z: number, yaw: number];
const TAU = Math.PI * 2, set = (s: string): Set<string> => new Set(s.split(' '));
/** woven seats and tablecloths; plastic chairs */
const SOUTH = set('GR CY TR IT ES PT MT HR AL ME LB IL MA TN DZ EG MX CR'), PLASTIC = set('VN TH KH LA ID PH MM IN BD LK NP PK NG GH KE UG TZ SN CI CM ET BR CO PE BO EC VE CN');

const need = (c: Ctx, ...n: GearName[]): void => n.forEach((k) => c.things.need(k));
/** How a cloth lies on the ground there. */
export function lie(site: Site, x: number, z: number, yaw: number, e = 0.7): THREE.Quaternion {
  const n = new THREE.Vector3((site.height(x - e, z) - site.height(x + e, z)) / (2 * e), 1, (site.height(x, z - e) - site.height(x, z + e)) / (2 * e)).normalize(), f = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), r = new THREE.Vector3().crossVectors(n, f).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, n, new THREE.Vector3().crossVectors(r, n)));
}
/** The nearest spot round about that will do. */
export function nudge(x: number, z: number, reach: number, ok: (x: number, z: number) => boolean): [number, number] | null {
  if (ok(x, z)) return [x, z];
  for (let r = 0.5; r <= reach; r += 0.5) for (let i = 0; i < 10; i++) { const a = i * 0.628 + r, u = x + Math.sin(a) * r, v = z + Math.cos(a) * r; if (ok(u, v)) return [u, v]; }
  return null;
}

/** Places for a spot's parties: its points in an order of their own, then round about them; or anywhere in its area. */
class Places {
  private readonly order: number[];
  readonly area: Area | null;
  get spot(): SpotDoc { return this.s; }
  constructor(private readonly s: SpotDoc, private readonly key: number) {
    const m = (s.at?.length ?? 0) / 3;
    this.order = Array.from({ length: m }, (_, i) => i).sort((a, b) => hash(a, key + 601) - hash(b, key + 601));
    this.area = s.area && s.area.length >= 6 ? new Area(s.area) : null;
  }
  get(i: number, gap: number, ok: (x: number, z: number) => boolean): XZY | null {
    const { at } = this.s, m = this.order.length;
    if (at && m) {
      const o = this.order[i % m] * 3, round = Math.floor(i / m), a = round * 2.4 + hash(o, this.key + 602) * 6, d = gap * Math.sqrt(round) * (0.9 + 0.3 * hash(i, this.key + 603));
      const p = nudge(at[o] + Math.sin(a) * d, at[o + 1] + Math.cos(a) * d, round ? 1.5 : 3, ok);
      return p && [p[0], p[1], at[o + 2]];
    }
    if (this.area) { const p = this.area.find(this.key * 31 + i, ok); return p && [p[0], p[1], hash(i, this.key + 604) * TAU]; }
    if (this.s.line && this.s.line.length > 3) { const l = this.s.line, k = Math.floor(hash(i, this.key + 605) * (l.length / 2 - 1)) * 2, t = hash(i, this.key + 606), p = nudge(l[k] + (l[k + 2] - l[k]) * t, l[k + 1] + (l[k + 3] - l[k + 1]) * t, 3, ok); return p && [p[0], p[1], facing(l[k + 3] - l[k + 1], l[k] - l[k + 2])]; }
    return null;
  }
}

type Make = (c: Ctx, cast: Cast, at: Places, i: number, seed: number, most: number) => Party | null;
const party = (x: number, z: number, r: number, people: PersonAt[], move: Party['move'], more: Partial<Party> = {}): Party => ({ x, z, r, people, move, ...more });
const place = (p: PersonAt, site: Site, x: number, z: number, yaw: number): PersonAt => { p.x = x; p.z = z; p.y = site.height(x, z); p.yaw = yaw; return p; };
const roles = (l: PersonAt[], calm: (p: PersonAt, i: number) => readonly Doable[], say?: (p: PersonAt, i: number) => readonly Doable[] | undefined): Role[] => l.map((p, i) => ({ p, seed: p.seed, calm: calm(p, i), say: say?.(p, i) }));

// ----------------------------------------------------------------------------------------------------- benches and tables

const bench: Make = (c, cast, at, i, seed, most) => {
  const p = at.get(i, 2.5, () => true);
  if (!p) return null;
  // the bench that stands there, wherever the furniture had to move it to
  let b = null as Site['benches'][number] | null, best = 4;
  for (const q of c.site.benches) { const d = Math.hypot(q.x - p[0], q.z - p[1]); if (d < best && c.site.empty(q.x, q.z, 0.05)) { best = d; b = q; } }
  if (!b || c.site.seen(b.x, b.z, 0.9)) return null;
  // (one that stands across a slope stays empty: at one end the soles would be in the ground, and over it at the other)
  for (const e of [-0.54, 0.54]) { const [u, v] = turnBy(b.yaw, e, 0.3); if (Math.abs(c.site.height(b.x + u, b.z + v) - b.y) > 0.1) return null; }
  c.site.take(b.x, b.z, 0.5);
  const l = cast.company(seed, Math.min(3, most), {}, 0.55), n = l.length, y = b.y, slot = n === 1 ? [pick([-0.48, 0, 0.45, 0.5], hash(seed, 610))] : n === 2 ? (hash(seed, 611) < 0.7 ? [-0.3, 0.3] : [-0.5, 0.5]) : [-0.54, 0, 0.54];
  l.forEach((q, k) => { const [u, v] = turnBy(b.yaw, slot[k], -0.10); q.x = b.x + u; q.z = b.z + v; q.yaw = b.yaw; });
  const R = roles(l, (q, k) => (q.child ? ['sitDangle'] : n === 1 ? pick([['sitPhone', 'sitPhone', 'sit'], ['sitRead'], ['sit', 'sitLean', 'sitCross'], ['sitArm', 'sit'], ['sitCross', 'sitPhone']], hash(q.seed, 612)) as Doable[] : k === 0 && slot[0] < -0.2 && hash(q.seed, 613) < 0.4 ? ['sitArm', 'sitCross'] : ['sit', 'sitCross', 'sitLean', 'sitPhone']), (q, k) => (q.child ? undefined : [k < n / 2 ? 'sitTalkL' : 'sitTalkR']));
  need(c, 'book');
  return party(b.x, b.z, 1, l, (t) => { live(R, t, n > 1 ? 8 : 26, seed); for (const q of l) sit(q, c.people, y, 0.4675); }, { show: (_, h) => l.forEach((q) => reading(q, h)) });
};
/** A book for whoever is reading one: between the hands, its back to them. */
function reading(q: PersonAt, h: Hands): void {
  if (q.act !== 'sitRead' && q.act !== 'lieRead' && q.act !== 'reclineRead' || (q.over ?? 0) > 0.5) return;
  const s = h.people.scale(q), l = h.grip(q, 0, L), r = h.grip(q, 1), low = q.act === 'lieRead';
  // the way the hands' fingers run is up the page
  U.set(0, -1, 0).applyQuaternion(h.q); W.copy(l).sub(r); W.addScaledVector(U, -W.dot(U)); N.crossVectors(W, U).normalize();
  h.things.put('book', (l.x + r.x) / 2, (l.y + r.y) / 2 + (low ? 0.01 : 0), (l.z + r.z) / 2, h.aim(low ? U.set(Math.sin(q.yaw), 0.25, Math.cos(q.yaw)) : U, N.y < 0 ? N.negate() : N), BRIGHT[q.seed % 10], undefined, s);
}
const L = new THREE.Vector3(), U = new THREE.Vector3(), W = new THREE.Vector3(), N = new THREE.Vector3(), RESTED = new THREE.Quaternion();

/** What somebody drinks from: in the hand while it is lifted, else where they put it down. */
class Mug {
  private readonly at = new THREE.Vector3(); private readonly was = new THREE.Quaternion(); private done = false;
  constructor(readonly p: PersonAt, readonly kind: GearName, readonly hue: number) {}
  show(h: Hands): void {
    const { p } = this;
    if (!this.done) {
      const { act, turn, over } = p;
      p.act = 'drink'; p.turn = 0; p.over = 0;
      h.grip(p, 1, this.at); this.was.copy(h.q).invert(); this.done = true;
      p.act = act; p.turn = turn; p.over = over;
    }
    if (p.act !== 'drink') { h.things.put(this.kind, this.at.x, this.at.y, this.at.z, h.flat(0), this.hue); return; }
    const g = h.grip(p, 1), k = 1 - smooth(0.15, 0.6, p.over ?? 0);
    h.things.put(this.kind, this.at.x + (g.x - this.at.x) * k, this.at.y + (g.y - this.at.y) * k, this.at.z + (g.z - this.at.z) * k, RESTED.copy(h.q).multiply(this.was).slerp(h.flat(0), 1 - k), this.hue);
  }
}

const cafe: Make = (c, cast, at, i, seed, most) => {
  const south = SOUTH.has(c.cc), cheap = PLASTIC.has(c.cc), house = cast.spot.n * 7 + (cast.spot.at?.[0] ?? 0), chair: GearName = cheap ? 'plastic' : south ? 'rush' : 'chair', table: GearName = south ? (hash(house, 620) < 0.55 ? 'cloth' : 'wood') : cheap ? 'wood' : 'bistro', half = table === 'bistro' ? 0.345 : 0.40;
  const m = (cast.spot.at?.length ?? 0) / 3, p = (() => {
    // tables in rows along the house front when there are more of them than points
    if (!m || i < m) return at.get(i, 2, (x, z) => c.site.free(x, z, 0.7, 0.14));
    const o = (i % m) * 3, k = Math.floor(i / m), yaw = cast.spot.at![o + 2], side = (k % 5) - 2, back = Math.floor(k / 5), [u, v] = turnBy(yaw, side * 1.95 + (hash(i, 621) - 0.5) * 0.3, back * 2.0 + (hash(i, 622) - 0.5) * 0.3), x = cast.spot.at![o] + u, z = cast.spot.at![o + 1] + v;
    return c.site.free(x, z, 0.7, 0.14) ? ([x, z, yaw] as XZY) : null;
  })();
  if (!p) return null;
  const [x, z, yaw] = p, y = c.site.height(x, z), l = cast.company(seed, Math.min(4, most), {}, 0.25), n = l.length, chairs = Math.max(2, n), a0 = yaw + Math.PI + (hash(seed, 623) - 0.5) * 0.5, R = half + 0.27;
  c.site.take(x, z, 1.22);
  const wood = pick([0x9a6b42, 0x6d4a30, 0xb98a58, 0x3f6f8f, 0x4f7a5a], hash(house, 624)), dye = cheap ? pick([0xc23a2e, 0x2f62a8, 0xe9e6df, 0x3f8f5a], hash(house, 625)) : south ? wood : pick([0x2f5f4a, 0x8c2f28, 0xd9d4c8, 0x2c3f5f, 0xc9a24a], hash(house, 625)), top = table === 'bistro' ? pick([0xe9e6df, 0x5a4636, 0x8f9498], hash(house, 626)) : table === 'cloth' ? pick([0xf1ede2, 0x2f62a8, 0xb53a30, 0xf1ede2], hash(house, 626)) : wood, shade = pick([[0xf1ece0, 0xf1ece0], [0xb5382c, 0xf1ece0], [0x2f5f4a, 0x2f5f4a], [0xe8ddc4, 0xc9b48c], [0x274b8a, 0xf1ece0]], hash(house, 627));
  const spin = n === 2 && hash(seed, 628) < 0.35 ? [0, Math.PI / 2] : n === 3 ? [0, 2.0, -2.1] : [0, Math.PI, Math.PI / 2, -Math.PI / 2];
  const seats = Array.from({ length: Math.min(4, chairs) }, (_, k) => { const a = a0 + (spin[k] ?? k * 1.57) + (hash(seed * 5 + k, 629) - 0.5) * 0.12, out = k < n ? R : R + (hash(seed * 5 + k, 630) - 0.3) * 0.12; return { x: x + Math.sin(a) * out, z: z + Math.cos(a) * out, yaw: a + Math.PI }; });
  l.forEach((q, k) => { q.x = seats[k].x; q.z = seats[k].z; q.yaw = seats[k].yaw; });
  const eats = l.map((q) => !q.child && hash(q.seed, 631) < 0.45), acts = roles(l, (q, k) => (q.child ? ['sitDangle'] : eats[k] ? ['eat', 'eat', 'tableListen', 'drink'] : n === 1 ? ['drink', 'sitPhone', 'tableListen', 'sitPhone'] : ['drink', 'tableListen', 'drink', 'tableListen']), (q) => (q.child ? undefined : ['tableTalk']));
  const mugs = l.map((q) => new Mug(q, hash(q.seed, 632) < 0.6 ? 'cup' : 'glass', pick([0xf1efe8, 0xf1efe8, 0xd9c8a0, 0x8a4a2a], hash(q.seed, 633)))), high = table === 'wood' || table === 'cloth' ? 0.748 : 0.747, under = c.folk.air.sun > 0.25 && c.folk.air.wind < 9 && hash(seed, 634) < 0.75, wine = hash(seed, 635) < (south ? 0.5 : 0.25);
  need(c, chair, table, 'cup', 'glass', 'plate', 'bottle', 'parasol');
  return party(x, z, 1.2, l, (t) => { live(acts, t, n > 1 ? 7.5 : 19, seed); for (const q of l) sit(q, c.people, y, 0.468); }, {
    stays: (_, h) => {
      h.put(table, x, y, z, a0, top, PALE[seed % 3]);
      for (const s of seats) h.put(chair, s.x, y, s.z, s.yaw, dye);
      if (under) h.put('parasol', x, y, z, a0 + 0.3, shade[0], shade[1]);
    },
    show: (_, h) => {
      l.forEach((q, k) => { if (q.child) return; mugs[k].show(h); if (eats[k]) h.put('plate', q.x + (x - q.x) * ((R - half + 0.17) / R), y + high, q.z + (z - q.z) * ((R - half + 0.17) / R), q.yaw + Math.PI, 0xffffff); });
      if (wine) h.put('bottle', x + 0.07, y + high, z - 0.05, a0, 0x24402a, 0xe9e2cf);
    },
  });
};

// --------------------------------------------------------------------------------------------------------- on their feet

const CALM: readonly Doable[] = ['left', 'right', 'crossed', 'pockets', 'clasped', 'hip', 'behind'], KID: readonly Doable[] = ['left', 'right', 'behind', 'talk'];

/** Standing in a ring, talking. */
const talk: Make = (c, cast, at, i, seed, most) => {
  const l = cast.company(seed, Math.min(5, Math.max(2, most)), { free: false }, 0), n = l.length, r = n === 2 ? 0.44 : 0.36 + n * 0.11, p = at.get(i, 2.6, (x, z) => c.site.free(x, z, r + 0.3));
  if (!p) return null;
  c.site.take(p[0], p[1], r + 0.4);
  // not a circle drawn with compasses: two may stand closer, and one a little back
  l.forEach((q, k) => { const a = p[2] + ((k + (hash(q.seed, 640) - 0.5) * 0.35) / n) * TAU, d = r * (0.88 + hash(q.seed, 641) * 0.35), x = p[0] + Math.sin(a) * d, z = p[1] + Math.cos(a) * d; place(q, c.site, x, z, a + Math.PI + (hash(q.seed, 642) - 0.5) * 0.4); });
  const R = roles(l, (q) => (q.child ? KID : CALM), () => ['talk']);
  return party(p[0], p[1], r + 0.5, l, (t) => live(R, t, 6.5, seed));
};
/** Alone, or a few in a row, waiting for something to come. */
const wait: Make = (c, cast, at, i, seed) => {
  const p = at.get(i, 0.9, (x, z) => c.site.free(x, z, 0.32));
  if (!p) return null;
  c.site.take(p[0], p[1], 0.36);
  const q = place(cast.one(seed, { free: false }), c.site, p[0], p[1], p[2] + (hash(seed, 643) - 0.5) * 1.1), R = roles([q], () => ['phone', 'phone', 'left', 'right', 'pockets', 'crossed']);
  return party(p[0], p[1], 0.5, [q], (t) => live(R, t, 17, seed));
};
/** One behind another, not quite in line, now and then all a step on. */
const queue: Make = (c, cast, at, i, seed, most) => {
  const p = at.get(i, 3, (x, z) => c.site.free(x, z, 0.3));
  if (!p) return null;
  const l: PersonAt[] = [], back = p[2] + Math.PI;
  let d = 0;
  for (let k = 0; k < most; k++) {
    const x = p[0] + Math.sin(back) * d + (hash(seed + k, 644) - 0.5) * 0.24, z = p[1] + Math.cos(back) * d + (hash(seed + k, 645) - 0.5) * 0.24;
    d += 0.62 + hash(seed + k, 646) * 0.35;
    if (!c.site.free(x, z, 0.26)) break;
    l.push(place(cast.one(seed + k, { free: false }), c.site, x, z, p[2] + (hash(seed + k, 647) - 0.5) * 0.5));
  }
  if (!l.length) return null;
  l.forEach((q) => c.site.take(q.x, q.z, 0.3));
  const R = roles(l, () => ['phone', 'left', 'right', 'crossed', 'clasped', 'hip'], (_, k) => (k % 3 === 1 ? ['talk'] : undefined));
  return party(p[0] + Math.sin(back) * d / 2, p[1] + Math.cos(back) * d / 2, d / 2 + 0.5, l, (t) => { for (let k = 0; k < l.length; k++) live([R[k]], t, 14, seed + k); });
};
/** Looking at the view: some lean out toward it, some point, some take its picture. */
const look: Make = (c, cast, at, i, seed, most) => {
  const l = cast.company(seed, Math.min(4, most), { free: false }, 0.35), p = at.get(i, 1.6, (x, z) => c.site.free(x, z, 0.5));
  if (!p) return null;
  c.site.take(p[0], p[1], 0.4 + l.length * 0.25);
  l.forEach((q, k) => { const [u, v] = turnBy(p[2], (k - (l.length - 1) / 2) * (0.62 + hash(q.seed, 648) * 0.2), (hash(q.seed, 649) - 0.5) * 0.4), f = c.site.free(p[0] + u, p[1] + v, 0.05); place(q, c.site, p[0] + (f ? u : u * 0.5), p[1] + (f ? v : v * 0.5), p[2] + (hash(q.seed, 650) - 0.5) * 0.7); });
  const R = roles(l, (q) => (q.child ? KID : ['photo', 'left', 'hip', 'shade', 'right', 'crossed', 'behind']), () => ['point', 'talk']);
  return party(p[0], p[1], 1.2, l, (t) => live(R, t, 11, seed));
};
/** One poses, one takes the picture; or somebody with a camera on three legs. */
const photo: Make = (c, cast, at, i, seed, most) => {
  const p = at.get(i, 2.2, (x, z) => c.site.free(x, z, 0.4));
  if (!p) return null;
  const back = 2.1 + hash(seed, 651) * 1.2, x = p[0] - Math.sin(p[2]) * back, z = p[1] - Math.cos(p[2]) * back, two = most > 1 && hash(seed, 652) < 0.6 && c.site.free(x, z, 0.35);
  c.site.take(p[0], p[1], 0.5);
  if (!two) {
    const q = place(cast.one(seed, { free: false }), c.site, p[0], p[1], p[2] + (hash(seed, 653) - 0.5) * 0.4), legs = hash(seed, 654) < 0.25, [u, v] = turnBy(q.yaw, 0.04, 0.42), y = c.site.height(p[0] + u, p[1] + v), R = roles([q], () => (legs ? ['clasped', 'left', 'behind', 'hip'] : ['photo', 'photo', 'phone', 'left']));
    need(c, 'tripod');
    return party(p[0], p[1], 0.8, [q], (t) => live(R, t, 13, seed), legs ? { show: (_, h) => h.put('tripod', p[0] + u, y, p[1] + v, q.yaw, 0xffffff) } : {});
  }
  c.site.take(x, z, 0.4);
  // the view is behind whoever is in the picture
  const l = cast.company(seed, Math.min(4, most), {}, 0), who = l.pop()!, n = l.length;
  l.forEach((q, k) => { const [u, v] = turnBy(p[2], (k - (n - 1) / 2) * 0.5, 0); place(q, c.site, p[0] + u, p[1] + v, p[2] + Math.PI + (hash(q.seed, 655) - 0.5) * 0.25); });
  place(who, c.site, x, z, p[2]);
  const R = roles(l, () => ['hip', 'left', 'clasped', 'right', 'hip', 'left', 'wave', 'danceUp']), T = roles([who], () => ['photo', 'photo', 'photo', 'phone']);
  return party((p[0] + x) / 2, (p[1] + z) / 2, back / 2 + 1, [...l, who], (t) => { live(R, t, 6, seed); live(T, t, 12, seed + 3); });
};
/** Sitting on whatever is there: on a step or the edge of a quay with the feet down, on a bank with the knees up, cross-legged on the flat. */
const sitting: Make = (c, cast, at, i, seed, most) => {
  const area = !!at.area, p = at.get(i, 1.5, (x, z) => c.site.free(x, z, 0.35, 1.2));
  if (!p) return null;
  const l = cast.company(seed, Math.min(area ? 4 : 3, most), { free: false }, area ? 0.25 : 0.4), n = l.length, H = c.site, yaw = p[2], base: number[] = [], low: boolean[] = [], out = new Set<PersonAt>();
  l.forEach((q, k) => {
    const [u, v] = turnBy(yaw, (k - (n - 1) / 2) * 0.62, (hash(q.seed, 667) - 0.5) * 0.15), ok = !k || H.free(p[0] + u, p[1] + v, 0.05, 1.2), x = p[0] + (ok ? u : 0), z = p[1] + (ok ? v : 0), way = yaw + (n > 1 ? ((n - 1) / 2 - k) * 0.25 : 0) + (hash(q.seed, 668) - 0.5) * 0.3;
    if (!ok) out.add(q);
    // the lip, if there is one within a step
    let d = 0; const y = H.height(x, z), drop = (e: number): number => y - H.height(x + Math.sin(way) * e, z + Math.cos(way) * e);
    while (d < 0.5 && drop(d + 0.3) < 0.25) d += 0.1;
    low[k] = d < 0.5; if (!low[k]) d = 0;
    place(q, H, x + Math.sin(way) * d, z + Math.cos(way) * d, way); base[k] = low[k] ? y - 0.468 : q.y;
  });
  const some = l.filter((q) => !out.has(q));
  c.site.take(p[0], p[1], 0.35 + some.length * 0.28);
  const steep = c.site.slope(p[0], p[1]) > 0.2, R = l.map((q, k) => ({ p: q, seed: q.seed, calm: (low[k] ? (q.child ? ['sitDangle'] : ['sit', 'sitLean', 'sitPhone', 'sitLean']) : steep ? ['kneesUp'] : pick([['tailor'], ['kneesUp', 'tailor'], ['legsOut', 'kneesUp'], ['tailor', 'kneesUp']], hash(q.seed, 669))) as Doable[], say: (n > 1 && !q.child ? [low[k] ? (k < n / 2 ? 'sitTalkL' : 'sitTalkR') : 'tailorTalk'] : undefined) as Doable[] | undefined })).filter((r) => some.includes(r.p));
  return party(p[0], p[1], 1.2, some, (t) => { live(R, t, n > 1 ? 9 : 24, seed); l.forEach((q, k) => { if (low[k]) sit(q, c.people, base[k], 0.468); }); });
};
/** What is taken on each flight of steps: the row, from where to where across it. */
const FLIGHTS = new WeakMap<Places, [row: number, from: number, to: number][]>();
/** On the broad steps of a square: companies side by side, the larger ones on two treads, with room for a back between one row and the next. A way up the middle stays free, and
 *  now and then somebody goes up or down it. A few stand at the top. */
const steps: Make = (c, cast, at, i, seed, most) => {
  const { flight, at: mid } = at.spot;
  if (!flight || !mid) return null;
  const [y, wide, n, up, run] = flight, yaw = mid[2], R = hash(seed, 671), way = wide > 6 ? 0.65 : 0, side = wide / 2 - 0.45;
  if (!FLIGHTS.has(at)) FLIGHTS.set(at, []);
  const taken = FLIGHTS.get(at)!;
  /** `a` metres to the left of the middle and `b` up from the front of the lowest tread */
  const spot = (a: number, b: number): [number, number] => { const [u, v] = turnBy(yaw, a, -b); return [mid[0] + u, mid[1] + v]; };
  if (way && i % 13 === 5) { // somebody on their way
    const p = cast.one(seed, { child: false, free: true }), s = c.people.scale(p), long = (n - 1) * run, go = 0.42 + 0.12 * R, rest = 14 + 40 * hash(seed, 672), T = 2 * (long / go + rest), a = (hash(seed, 673) - 0.5) * 0.5, [x, z] = spot(0, long / 2);
    return party(x, z, long / 2 + 1, [p], (t) => {
      const q = (((t / T + R) % 1) + 1) % 1 * T, half = T / 2, rises = q < half, w = rises ? q : q - half, d = Math.min(w * go, long), b = rises ? d : long - d, walks = d < long;
      [p.x, p.z] = spot(a + (rises ? 0.25 : -0.25), b); p.y = y + (b / run) * up; p.yaw = yaw + (rises === walks ? Math.PI : 0); p.speed = 0; p.over = 0;
      if (walks) { p.act = rises ? (up / run > 0.3 ? 'steep' : 'up') : up / run > 0.29 ? 'drop' : 'down'; p.turn = d / (cycleOf(2) * 0.8 * s); } else steady(p, rises ? 'hip' : 'left', t);
    }, { y: y + (n * up) / 2 });
  }
  const stands = i % 9 === 2, l = cast.company(seed, Math.min(5, most), stands ? {} : { free: false }, stands ? 0.4 : 0.2), m = l.length, rows = !stands && m > 3 ? 2 : 1, each = Math.ceil(m / rows), broad = each * 0.6;
  // every one sits so near the edge that the heels are clear of the tread behind them, and as many treads up as the legs are long
  const high = up > 0.42, legs = (q: PersonAt): [seat: number, treads: number, back: number] => {
    const s = c.people.scale(q), seat = (high ? (q.female || q.child ? 0.505 : 0.468) : STAIR) * s, heel = (high ? 0.385 : HEEL) * s, k = Math.max(1, Math.min(Math.round(seat / up), Math.floor((heel - 0.03) / run) + 1));
    return [seat, k, Math.max(0.03, Math.min(0.2, run * 0.5, heel - (k - 1) * run - 0.01))];
  }, foot = (a: number, row: number): number => c.site.height(...spot(a, row * run - 0.5));
  // the row they sit in, and where along it: tried a few times
  let row = 0, a = 0, ok = false;
  for (let k = 0; k < 14 && !ok; k++) {
    row = stands ? n - 1 : 1 + Math.floor(hash(seed + k * 31, 674) ** 1.15 * (n - 1 - (rows > 1 ? 2 : 0)));
    const free = side - way - broad / 2;
    if (free < 0) return null;
    a = way ? (way + broad / 2 + hash(seed + k * 31, 675) * (free - broad / 2)) * (hash(seed + k * 31, 676) < 0.5 ? -1 : 1) : (hash(seed + k * 31, 675) * 2 - 1) * Math.max(0, side - broad / 2);
    ok = Math.abs(a) + broad / 2 <= side + 0.01 && [row, ...(rows > 1 ? [row + 2] : [])].every((r) => taken.every(([q, from, to]) => Math.abs(q - r) * run > 0.95 || a + broad / 2 + 0.25 < from || a - broad / 2 - 0.25 > to))
      // before the lowest treads the feet are on the ground, which may lie higher or lower there
      && (stands || row >= Math.round(STAIR / up) || [-1, 1].every((e) => Math.abs(foot(a + (e * broad) / 2, row) - (y + (row - Math.round(STAIR / up)) * up)) < 0.09));
  }
  const [x, z] = spot(a, row * run);
  if (!ok || c.site.seen(x, z, broad / 2)) return null;
  for (let r = 0; r < rows; r++) taken.push([row + r * 2, a - broad / 2, a + broad / 2]);
  const base: number[] = [];
  l.forEach((q, k) => {
    const r = Math.floor(k / each), of = Math.min(each, m - r * each), u = a + ((k % each) - (of - 1) / 2) * 0.6 + (hash(q.seed, 677) - 0.5) * 0.08, b = (row + r * 2) * run + (stands ? run / 2 : legs(q)[2]);
    [q.x, q.z] = spot(u, b);
    q.yaw = yaw + (of > 1 ? -((k % each) - (of - 1) / 2) * 0.2 : 0) + (hash(q.seed, 678) - 0.5) * 0.35;
    const at_ = row + r * 2, top = y + at_ * up;
    if (stands) { q.y = base[k] = top; return; }
    const [seat, treads] = legs(q), under = at_ >= treads ? top - treads * up : foot(u, at_);
    q.y = base[k] = under + (top - under - seat) * (at_ >= treads ? 0.85 : 0.3);
  });
  const S: Role[] = l.map((q, k) => {
    const left = k % each > 0;
    if (stands) return { p: q, seed: q.seed, calm: q.child ? KID : ['photo', 'left', 'hip', 'right', 'crossed'], say: ['talk', 'point'] };
    return high ? { p: q, seed: q.seed, calm: ['sit', 'sitLean', 'sitPhone', 'sitLean'], say: q.child ? undefined : [left ? 'sitTalkR' : 'sitTalkL'] }
      : { p: q, seed: q.seed, calm: ['sitStair', 'sitStairLean', hash(q.seed, 679) < 0.5 ? 'sitStairPhone' : 'sitStairLean'], say: q.child ? undefined : [left ? 'sitStairTalkR' : 'sitStairTalkL'] };
  });
  return party(x, z, broad / 2 + 0.6, l, (t) => { live(S, t, m > 1 ? 8 : 22, seed); l.forEach((q, k) => { q.y = base[k]; }); }, { y: y + row * up });
};
/** Up on round terraces: some go up the stairs or come down, some walk along a balustrade, and most stand at it and look out, or back at what the terraces carry. */
const terrace: Make = (c, cast, at, i, seed, most) => {
  const { rings, ways, at: mid } = at.spot;
  if (!rings || !ways || !mid) return null;
  const [low, core, ...told] = rings, R = hash(seed, 681), TREAD = 0.335;
  let y = low;
  const tiers = told.flatMap((r, k) => (k % 2 ? [] : [{ r, high: told[k + 1], y: (y += told[k + 1]), foot: r + 0.08 + TREAD * Math.max(2, Math.round(told[k + 1] / 0.155)), in: told[k + 2] ?? core }]));
  const spot = (a: number, r: number, off = 0): [number, number] => [mid[0] + Math.sin(a) * r + Math.cos(a) * off, mid[1] + Math.cos(a) * r - Math.sin(a) * off];
  if (i % 10 < 3) { // on the stairs, from the ground to the top and down again
    // (most take the great ones)
    const some = [682, 695, 696].map((q) => 2 * Math.floor(hash(seed, q) * (ways.length / 2))), j = some.reduce((p, q) => (ways[q + 1] > ways[p + 1] ? q : p)), a = ways[j], wide = ways[j + 1], lane = wide >= 5 ? wide * 0.325 : wide * 0.24, l = cast.company(seed, wide >= 5 ? Math.min(2, most) : 1, { free: true }, 0.4);
    // corners of the way: how far out, how high, and how far one has come there
    const way: [r: number, y: number, d: number][] = [[tiers[0].foot + 4, low, 0]];
    const to = (r: number, h: number): void => { const [q, , d] = way[way.length - 1]; way.push([r, h, d + q - r]); };
    tiers.forEach((t) => { to(t.foot, t.y - t.high); to(t.r, t.y); });
    to(Math.max(tiers[tiers.length - 1].in + 1.5, tiers[tiers.length - 1].r - 5), y);
    const long = way[way.length - 1][2], go = 0.52 + 0.12 * R, rest = 15 + 45 * hash(seed, 683), T = 2 * (long / go + rest), mean = spot(a, (way[0][0] + way[way.length - 1][0]) / 2);
    return party(...mean, long / 2 + 2, l, (time) => {
      const q = (((time / T + R) % 1) + 1) % 1 * T, half = T / 2, rises = q < half, w = rises ? q : q - half, d = Math.min(w * go, long);
      l.forEach((p, k) => {
        const e = Math.max(0, Math.min(long, (rises ? d : long - d) + (d < long ? (rises ? -1 : 1) * k * 0.22 : 0))), n = Math.max(1, way.findIndex((v) => v[2] >= e)), [r0, y0, d0] = way[n - 1], [r1, y1, d1] = way[n], f = (e - d0) / (d1 - d0 || 1), climbs = y1 - y0 > 0.1;
        [p.x, p.z] = spot(a, r0 + (r1 - r0) * f, (rises ? lane : -lane) + (l.length > 1 ? (k - 0.5) * 0.62 : 0)); p.y = y0 + (y1 - y0) * f; p.over = 0;
        const walks = d < long;
        p.yaw = a + (rises === walks ? Math.PI : 0) + (walks ? 0 : (k - 0.5) * 0.5); p.speed = 0;
        if (!walks) { steady(p, k ? 'hip' : 'photo', time); return; }
        const s = c.people.scale(p);
        if (climbs) { p.act = rises ? 'steep' : 'drop'; p.turn = e / (cycleOf(2) * 0.8 * s) * (rises ? 1 : -1); } else { p.act = undefined; p.speed = go; p.pace = 1.3 * s; p.phase = d; }
      });
    }, { y: (low + y) / 2 });
  }
  // the rest keep between two of its stairs
  const k = Math.min(tiers.length - 1, Math.floor(hash(seed, 684) * (tiers.length + 0.4))), t = tiers[k], up = tiers[k + 1], edge = t.r - 0.72, turns = ways.flatMap((v, n) => (n % 2 ? [] : [[((v % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI), ways[n + 1]]])).sort((p, q) => p[0] - q[0]);
  const n = Math.floor(hash(seed, 685) * turns.length), [a0, w0] = turns[n], [a1, w1] = turns[(n + 1) % turns.length], from = a0 + (w0 / 2 + 0.9) / t.r, till = a1 + (n + 1 < turns.length ? 0 : 2 * Math.PI) - (w1 / 2 + 0.9) / t.r;
  if ((till - from) * t.r < 4) return null;
  if (i % 10 < 6) { // along the balustrade and back
    const l = cast.company(seed, Math.min(2, most), { free: false }, 0.4), inner = up ? up.r + 0.9 : t.in + 2.5, r = Math.min(edge - 1, inner + (edge - 1 - inner) * (0.35 + 0.65 * hash(seed, 686))), all = (till - from) * r, long = Math.min(all, 18 + 30 * hash(seed, 687)), start = from + ((all - long) * hash(seed, 688)) / r, v = 0.75 + 0.3 * hash(seed, 689), rest = 6 + 20 * hash(seed, 690), T = 2 * (long / v + rest);
    return party(...spot(start + long / 2 / r, r), long / 2 + 1, l, (time) => {
      const q = (((time / T + R) % 1) + 1) % 1 * T, half = T / 2, on = q < half, w = on ? q : q - half, d = Math.min(w * v, long), a = start + (on ? d : long - d) / r, walks = d < long;
      l.forEach((p, m) => {
        const s = c.people.scale(p);
        [p.x, p.z] = spot(a, r + (l.length > 1 ? (m - 0.5) * 0.66 : 0)); p.y = t.y; p.over = 0;
        p.yaw = walks ? a + (on ? Math.PI / 2 : -Math.PI / 2) : a + (m - 0.5) * 0.6; p.speed = walks ? v : 0;
        if (walks) { p.act = undefined; p.pace = 1.3 * s; p.phase = d; } else steady(p, m ? 'left' : 'photo', time);
      });
    }, { y: t.y });
  }
  const l = cast.company(seed, Math.min(4, most), { free: false }, 0.35), back = !up && hash(seed, 691) < 0.4, wide = l.length * 0.68;
  // a free piece of the balustrade
  if (!FLIGHTS.has(at)) FLIGHTS.set(at, []);
  const taken = FLIGHTS.get(at)!, room = (till - from) * t.r - wide;
  let a = 0, ok = false;
  for (let g = 0; g < 10 && !ok && room > 0; g++) { a = from + (wide / 2 + room * hash(seed + g * 31, 692)) / t.r; ok = taken.every(([q, p0, p1]) => q !== k || a * t.r + wide / 2 + 0.5 < p0 || a * t.r - wide / 2 - 0.5 > p1); }
  if (!ok) return null;
  taken.push([k, a * t.r - wide / 2, a * t.r + wide / 2]);
  l.forEach((p, m) => { const b = a + ((m - (l.length - 1) / 2) * 0.68) / t.r; [p.x, p.z] = spot(b, edge - hash(p.seed, 693) * 0.25); p.y = t.y; p.yaw = b + (back ? Math.PI : 0) + (hash(p.seed, 694) - 0.5) * 0.7; });
  const S = roles(l, (p) => (p.child ? KID : ['photo', 'left', 'hip', 'right', 'crossed', 'behind']), () => ['point', 'talk']);
  return party(...spot(a, edge), wide / 2 + 0.6, l, (time) => live(S, time, 12, seed), { y: t.y });
};
const guard: Make = (c, cast, at, i, seed) => {
  const p = at.get(i, 3, (x, z) => c.site.free(x, z, 0.35));
  if (!p) return null;
  c.site.take(p[0], p[1], 0.5);
  const q = place(cast.one(seed, { child: false }), c.site, p[0], p[1], p[2]);
  return party(p[0], p[1], 0.5, [q], (t) => steady(q, 'guard', t));
};
/** Behind a counter that is told in parts, whatever the ground's map says of the spot: it lies in a house. */
const keep: Make = (c, cast, _, i, seed) => {
  const at = cast.spot.at!, o = i * 3;
  if (o >= at.length) return null;
  const q = place(cast.one(seed, { child: false }), c.site, at[o], at[o + 1], at[o + 2] + (hash(seed, 685) - 0.5) * 0.4);
  q.y = cast.spot.floor ?? q.y;
  const R = roles([q], () => ['sell', 'clasped', 'sell', 'left', 'right']);
  return party(q.x, q.z, 0.5, [q], (t) => live(R, t, 9, seed));
};
/** At the rail of a stage that is told in parts, on a floor of its own: most look out over it, some point or take its picture. */
const rail: Make = (c, cast, _, i, seed, most) => {
  const at = cast.spot.at!, o = i * 3, y = cast.spot.floor;
  if (o >= at.length || y === undefined) return null;
  const l = cast.company(seed, Math.min(3, most), { free: false }, 0.35);
  l.forEach((q, k) => { const [u, v] = turnBy(at[o + 2], (k - (l.length - 1) / 2) * 0.64, -hash(q.seed, 693) * 0.25); place(q, c.site, at[o] + u, at[o + 1] + v, at[o + 2] + (hash(q.seed, 694) - 0.5) * 0.7); q.y = y; });
  const R = roles(l, (q) => (q.child ? KID : ['photo', 'left', 'hip', 'shade', 'right', 'crossed', 'behind']), () => ['point', 'talk']);
  return party(at[o], at[o + 1], 1.2, l, (t) => live(R, t, 11, seed), { y });
};
/** Somebody plays; the rest have stopped to listen, in half a ring. Where enough gather they stand all round, and it is a tale that is told. */
const perform: Make = (c, cast, at, i, seed, most) => {
  if (i) return null;
  const round = most > 10, p = at.get(i, 8, (x, z) => c.site.free(x, z, round ? 1.6 : 0.8));
  if (!p) return null;
  c.site.take(p[0], p[1], round ? 2 : 1.2);
  const q = place(cast.one(seed, { child: false, ...(round ? { female: false, wear: 'djellaba' as const } : {}) }), c.site, p[0], p[1], p[2]), l = [q], first = round ? 13 : 7;
  for (let k = 0, row = 0, j = 0, m = first; k < most - 1; k++, j++) {
    if (j >= m) { row++; j = 0; m = round ? first + row * 4 : 7; }
    // a gap or two is left where the next will push in
    const a = p[2] + (round ? ((j + (row % 2) / 2 + (hash(seed + k, 656) - 0.5) * 0.5) / m) * TAU : (j - 3 + (hash(seed + k, 656) - 0.5) * 0.8) * (0.36 - row * 0.03)), d = (round ? 3.1 + row * 0.75 : 3.0 + row) + hash(seed + k, 657) * (round ? 0.35 : 0.8), x = p[0] + Math.sin(a) * d, z = p[1] + Math.cos(a) * d;
    if (hash(seed + k, 662) < 0.07 || !c.site.free(x, z, 0.24)) continue;
    c.site.take(x, z, 0.24);
    l.push(place(cast.one(seed + 1 + k, { child: hash(seed + k, 658) < (row ? 0.05 : 0.2), free: false }), c.site, x, z, a + Math.PI + (hash(seed + k, 659) - 0.5) * 0.3));
  }
  if (round) {
    const R = l.slice(1).map((o) => roles([o], () => (o.child ? ['left', 'behind', 'squat', 'cheer'] : ['crossed', 'left', 'behind', 'clasped', 'right', 'hip', 'photo']))[0]), T = roles([q], () => pick([['talk', 'point', 'talk', 'wave'], ['dance', 'danceUp', 'dance'], ['talk', 'talk', 'point', 'squatTalk']] as Doable[][], hash(seed, 663))), y = c.site.height(p[0], p[1]), hue = pick([0x8c2f28, 0x2f5a4a, 0x7a4a2a, 0x274b7a], hash(seed, 664)), turn = hash(seed, 665) * TAU;
    need(c, 'mat', 'basket');
    return party(p[0], p[1], 5.5, l, (t) => {
      // round and round as the tale goes, each side having its turn at the face of whoever tells it
      const w = turn + t * 0.16 + 0.8 * Math.sin(t * 0.31 + seed), r = 1.15; q.x = p[0] + Math.sin(w) * r; q.z = p[1] + Math.cos(w) * r; q.y = c.site.height(q.x, q.z); q.yaw = w + 0.5 * Math.sin(t * 0.4);
      live(T, t, 5, seed); if (q.act === 'talk' || q.act === 'point') { q.next = q.act; q.nextTurn = q.turn; q.over = 0.35 * (1 - (q.over ?? 0)); q.act = undefined; q.speed = 0.45; q.pace = 0.6; q.phase = t * 0.3; } else q.speed = 0;
      R.forEach((r2, k) => live([r2], t, 14, seed + k));
    }, { show: (_, h) => { h.put('mat', p[0], y, p[1], turn, hue, 0xc9a86a, 1.9); h.put('basket', p[0] + 0.3, y, p[1] + 0.2, 1, 0x5a2030); } });
  }
  const R = l.slice(1).map((o) => roles([o], () => (o.child ? ['dance', 'left', 'danceUp', 'cheer'] : hash(o.seed, 660) < 0.12 ? ['dance', 'left', 'dance'] : ['crossed', 'left', 'hip', 'photo', 'clasped', 'right', 'phone']))[0]), hue = pick([0xb8742e, 0x8a4a22, 0xd9a55a, 0x2a2624], hash(seed, 661)), y = c.site.height(p[0], p[1]);
  need(c, 'guitar', 'basket');
  return party(p[0], p[1], 6, l, (t) => { steady(q, 'guitar', t); R.forEach((r, k) => live([r], t, 12, seed + k)); }, {
    show: (_, h) => {
      const b = h.people.bone(q, 1, h.time, L.set(-0.02, 1.10, 0.155), h.q), e = h.grip(q, 0, W);
      // its neck runs to the left hand
      U.copy(e).sub(b).normalize(); N.set(Math.sin(q.yaw), 0.12, Math.cos(q.yaw)); N.addScaledVector(U, -N.dot(U)).normalize();
      h.things.put('guitar', b.x, b.y, b.z, neck(U, N), hue, undefined, h.people.scale(q));
      h.put('basket', p[0] + Math.sin(p[2]) * 1.1, y, p[1] + Math.cos(p[2]) * 1.1, 1, 0x5a2030);
    },
  });
};
const M = new THREE.Matrix4(), NECK = new THREE.Quaternion(), UPS = new THREE.Vector3();
/** Turned so that +x runs along one direction and +z along the other. */
const neck = (x: THREE.Vector3, z: THREE.Vector3): THREE.Quaternion => NECK.setFromRotationMatrix(M.makeBasis(x, UPS.crossVectors(z, x), z));

/** At the edge of the water with a rod: most stand, some sit beside theirs. */
const fish: Make = (c, cast, at, i, seed, most) => {
  const p = at.get(i, 4.5, (x, z) => c.site.free(x, z, 0.4, 0.8));
  if (!p) return null;
  const w = c.site.shore(p[0], p[1], 14), yaw = w ? w.yaw : p[2];
  c.site.take(p[0], p[1], 1.4);
  const q = place(cast.one(seed, { child: false, female: hash(seed, 662) < 0.12 }), c.site, p[0], p[1], yaw), l = [q], mate = most > 1 && hash(seed, 663) < 0.3;
  // where the line goes in
  let far = 0;
  for (let d = 5; d < 17; d += 1) if (c.site.wet(p[0] + Math.sin(yaw) * d, p[1] + Math.cos(yaw) * d)) far = d;
  const X = p[0] + Math.sin(yaw) * far, Z = p[1] + Math.cos(yaw) * far, top = far ? c.site.top(X, Z) : 0, hue = pick([0x22405f, 0x1c1d1f, 0x7a2320, 0x2f5a3a], hash(seed, 664));
  const [sx, sz] = turnBy(yaw, 1.15, -0.35), [bx, bz] = turnBy(yaw, -0.7, -0.2), [ox, oz] = turnBy(yaw, -0.85, -0.65), sy = c.site.height(p[0] + sx, p[1] + sz);
  if (mate && c.site.free(p[0] + sx, p[1] + sz, 0.05, 0.8)) l.push(Object.assign(cast.one(seed + 1), { x: p[0] + sx, z: p[1] + sz, yaw: yaw - 0.3 }));
  const R = roles(l.slice(1), () => ['sit', 'sitLean', 'sitPhone', 'sitTalkR']), T = 95 + hash(seed, 665) * 60, off = hash(seed, 666) * T;
  need(c, 'rod', 'camp', 'cooler', 'bucket'); if (far) need(c, 'line', 'float');
  return party(p[0], p[1], 1.6, l, (t) => {
    // once in a while the line is wound in and thrown out again
    const u = (t + off) % T, cast_ = 3;
    if (u < cast_) { q.act = 'cast'; q.turn = u / cast_; q.next = 'fish'; q.nextTurn = 0; q.over = smooth(cast_ - 0.5, cast_, u); }
    else { q.act = 'fish'; q.turn = (u - cast_) / 16; q.next = 'cast'; q.nextTurn = 0; q.over = smooth(T - 0.6, T, u); }
    live(R, t, 22, seed); for (const o of l.slice(1)) sit(o, c.people, sy, 0.468);
  }, {
    show: (t, h) => {
      const s = h.people.scale(q), g = h.grip(q, 1), d = U.copy(h.to);
      if (d.x * Math.sin(yaw) + d.z * Math.cos(yaw) < 0 && q.act === 'fish') d.negate();
      const e = h.aim(d, h.to.set(0, 1, 0), RESTED), bx0 = g.x - d.x * 0.22 * s, by0 = g.y - d.y * 0.22 * s, bz0 = g.z - d.z * 0.22 * s;
      h.things.put('rod', bx0, by0, bz0, e, hue, undefined, s);
      if (far) {
        const tip = W.set(0, -0.10, 2.70).multiplyScalar(s).applyQuaternion(e).add(L.set(bx0, by0, bz0)), u = (t + off) % T, k = u < 3 ? (u < 1.4 ? 0 : smooth(1.4, 3.0, u)) : 1, sway = Math.sin(t * 0.7 + seed) * 0.12, fx = tip.x + (X + sway - tip.x) * k, fz = tip.z + (Z + sway * 0.6 - tip.z) * k, fy = k ? tip.y + (top + c.site.lift(X, Z, t) + 0.0 - tip.y) * k + 2.2 * Math.sin(k * Math.PI) * (k < 1 ? 1 : 0) : tip.y - 0.7;
        N.set(fx - tip.x, fy - tip.y, fz - tip.z); const len = N.length();
        h.things.put('line', tip.x, tip.y, tip.z, h.aim(N, h.to), 0xffffff, undefined, 1, 0, len);
        h.put('float', fx, fy - 0.025 + Math.sin(t * 2.3 + seed) * 0.006, fz, 0);
      }
      h.put('bucket', p[0] + bx, c.site.height(p[0] + bx, p[1] + bz), p[1] + bz, 0, 0xe9e6df); h.put('cooler', p[0] + ox, c.site.height(p[0] + ox, p[1] + oz), p[1] + oz, yaw + 0.4, 0x2f62a8);
      h.put('camp', p[0] + sx, sy, p[1] + sz, yaw - 0.3, 0x3f5a4a);
    },
  });
};

// ---------------------------------------------------------------------------------------------------------------- at stalls

const GOODS: readonly GearName[] = ['fruit', 'greens', 'textile', 'craft', 'fruit'];
/** where much of what is sold in the street is cooked there */
const COOKS = set('MA TN DZ EG SN GH NG CI BJ TG ML BF CM KE TZ UG ET IN PK BD LK NP TH VN KH LA MM ID MY PH CN TW KR MX GT PE BO EC CO BR TR IR IQ JO PS UZ KG');
/** A stall with somebody behind it and, as often as not, people at it. */
function booth(c: Ctx, cast: Cast, x: number, z: number, yaw: number, seed: number, most: number): Party | null {
  const at = (u: number, v: number): [number, number] => { const [a, b] = turnBy(yaw, u, v); return [x + a, z + b]; };
  for (const u of [-1.1, 0, 1.1]) for (const v of [-0.9, 0.3]) { const [a, b] = at(u, v); if (!c.site.free(a, b, 0.25, 0.25)) return null; }
  // (a pole stood between those six points, up through the counter and the roof, in Cairo)
  for (const u of [-1.1, -0.55, 0, 0.55, 1.1]) for (const v of [-1, -0.45, 0.1, 0.65]) { const [a, b] = at(u, v); if (!c.site.room(a, b, 0.2)) return null; }
  for (const u of [-0.8, 0.8]) { const [a, b] = at(u, -0.2); c.site.take(a, b, 1.0); }
  const y = c.site.height(x, z), cooks = COOKS.has(c.cc) && hash(seed, 669) < (cast.spot.hours === 'halqa' ? 0.75 : 0.28), goods: GearName = cooks ? 'kitchen' : pick(GOODS, hash(seed, 670)), dye = pick(BRIGHT, hash(seed, 671)), two = hash(seed, 672) < 0.7 ? 0xf3eee2 : pick(BRIGHT, hash(seed, 673));
  const [sx, sz] = at((hash(seed, 674) - 0.5) * 1.0, -0.62), s = place(cast.one(seed, { child: false }), c.site, sx, sz, yaw + (hash(seed, 675) - 0.5) * 0.3), l = [s], n = Math.min(most - 1, Math.floor(hash(seed, 676) * 3.4)), side = hash(seed, 677) < 0.5 ? -1 : 1;
  for (let k = 0; k < n; k++) { const [a, b] = at(side * ((k - (n - 1) / 2) * 0.72 + (hash(seed + k, 678) - 0.5) * 0.2), 0.98 + hash(seed + k, 679) * 0.12); if (c.site.free(a, b, 0.05)) l.push(place(cast.one(seed + 1 + k, { child: false, free: false }), c.site, a, b, yaw + Math.PI + (hash(seed + k, 680) - 0.5) * 0.5)); }
  const [fx, fz] = at(0, 1.1); c.site.take(fx, fz, 0.9);
  const R = roles(l, (_, k) => (k ? (cooks ? ['left', 'crossed', 'right', 'phone'] : ['browse', 'browse', 'left', 'right']) : cooks ? ['cook', 'cook', 'cook', 'sell'] : n ? ['sell'] : ['clasped', 'phone', 'crossed', 'left', 'sell']), (_, k) => (k ? ['talk'] : undefined));
  // a bulb or two under the roof, white in some and yellow in most
  const white = hash(seed, 683) < 0.3, [lx, lz] = at(0, 0.1), lamp = { x: lx, y: y + 1.85, z: lz, ground: y, lumen: 0.09 + hash(seed, 684) * 0.05, tone: (white ? [1, 0.93, 0.82] : [1, 0.72, 0.42]) as [number, number, number] };
  need(c, 'stall', 'bulbs', goods);
  return party(x, z, 1.8, l, (t) => { for (const r of R) live([r], t, 13, r.seed); }, { lamp, show: (_, h) => { h.put('stall', x, y, z, yaw, dye, two); h.put('bulbs', x, y, z, yaw, white ? 0xfff6e8 : 0xffdcae); h.put(goods, x, y, z, yaw); } });
}
const stall: Make = (c, cast, at, i, seed, most) => { const p = at.get(i, 3.4, (x, z) => c.site.free(x, z, 1.2, 0.25)); return p && booth(c, cast, p[0], p[1], p[2], seed, most); };
/** Rows of stalls, back to back, with a way between the fronts. */
const market: Make = (c, cast, at, i, seed, most) => {
  if (!at.area) return stall(c, cast, at, i, seed, most);
  const A = at.area, cols = Math.max(1, Math.floor((A.long - 2) / 2.9)), rows = Math.max(1, Math.floor((A.wide - 1) / 3.6)), k = i % (cols * rows);
  if (i >= cols * rows) return null;
  const col = k % cols, row = Math.floor(k / cols), u = (col - (cols - 1) / 2) * 2.9, v = (row - (rows - 1) / 2) * 3.6, x = A.cx + Math.sin(A.yaw) * u + Math.cos(A.yaw) * v, z = A.cz + Math.cos(A.yaw) * u - Math.sin(A.yaw) * v;
  if (!A.has(x, z) || hash(seed, 681) < 0.08) return null;
  return booth(c, cast, x, z, A.yaw + (row % 2 ? -1 : 1) * Math.PI / 2 + (hash(seed, 682) - 0.5) * 0.06, seed, most);
};

// ------------------------------------------------------------------------------------------------------------ on the ground

/** Lying in the sun: towels side by side with their feet to the water, a parasol, a bag, children digging. */
const sunbathe: Make = (c, cast, at, i, seed, most) => {
  const resort = hash(Math.round((cast.spot.area?.[0] ?? 0) * 3), 690) < 0.4, l = cast.company(seed, Math.min(5, most), { wear: cast.spot.wear ?? 'beach' }, 0.3), big = l.filter((q) => !q.child), kids = l.filter((q) => q.child), n = big.length, w = n * 1.05 + (kids.length ? 1.6 : 0.4), r = Math.max(1.2, w / 2);
  const p = at.get(i, r * 2 + 0.6, (x, z) => c.site.dry(x, z) && c.site.free(x, z, r * 0.8, 0.10) && c.site.slope(x, z, 1) < 0.09);
  if (!p) return null;
  const sea = c.site.shore(p[0], p[1], 70), yaw = (sea ? sea.yaw : c.sun) + (hash(seed, 691) - 0.5) * 0.35, bed = resort && hash(seed, 692) < 0.8;
  c.site.take(p[0], p[1], r + 0.5);
  const at2 = (u: number, v: number): [number, number, number] => { const [a, b] = turnBy(yaw, u, v), x = p[0] + a, z = p[1] + b; return [x, c.site.height(x, z), z]; };
  const spots = big.map((q, k) => { const u = (k - (n - 1) / 2) * (bed ? 1.0 : 1.02) + (hash(q.seed, 693) - 0.5) * 0.08 - (kids.length ? 0.6 : 0), [x, y, z] = at2(u, (hash(q.seed, 694) - 0.5) * 0.25); return { x, y, z, u, yaw: yaw + (hash(q.seed, 695) - 0.5) * 0.12 }; });
  // whichever way up they lie, their heads are away from the water
  const ways = big.map((q): { flip: boolean; acts: Doable[] } => (bed ? { flip: false, acts: hash(q.seed, 696) < 0.45 ? ['reclineRead'] : ['recline'] } : [{ flip: false, acts: ['lieBack', 'lieFlat'] as Doable[] }, { flip: true, acts: ['lieFront'] as Doable[] }, { flip: true, acts: ['lieRead'] as Doable[] }, { flip: false, acts: ['legsOut', 'kneesUp', 'tailor'] as Doable[] }, { flip: false, acts: ['lieFlat', 'lieBack'] as Doable[] }][Math.floor(hash(q.seed, 697) * 5)]));
  big.forEach((q, k) => { const s = spots[k], sits = ways[k].acts[0] === 'legsOut', [a, b] = turnBy(s.yaw, 0, sits ? -0.35 : 0); q.x = s.x + a; q.z = s.z + b; q.y = (c.site.height(q.x + Math.sin(yaw) * 0.6, q.z + Math.cos(yaw) * 0.6) + c.site.height(q.x - Math.sin(yaw) * 0.6, q.z - Math.cos(yaw) * 0.6)) / 2 + (bed ? 0 : 0.018); q.yaw = s.yaw + (ways[k].flip ? Math.PI : 0); });
  const R = roles(big, (_, k) => ways[k].acts), hues = big.map((q) => [pick(BRIGHT, hash(q.seed, 698)), hash(q.seed, 699) < 0.6 ? 0xf3eee2 : pick(QUIET, hash(q.seed, 700))]), sheets = spots.map((s) => lie(c.site, s.x, s.z, s.yaw)), shade = c.folk.air.sun > 0.2 && hash(seed, 701) < (bed ? 0.95 : 0.6), house = bed ? hash(Math.round((cast.spot.area?.[0] ?? 0) * 3), 702) : hash(seed, 702), straw = bed && house < 0.35, S = [pick(BRIGHT, house), 0xf3eee2];
  const [ux, uy, uz] = at2(bed ? spots[0].u + 0.5 : -(kids.length ? 0.6 : 0) + (n % 2 ? 0.52 : 0), -0.75), [kx, ky, kz] = at2((n / 2) * 1.02 + 0.5, 0.5), [gx, gy, gz] = at2((n / 2) * 1.02 + 0.15 - (kids.length ? 0.6 : 0), -0.7);
  kids.forEach((q, k) => { const a = k * 2.2 + hash(q.seed, 703), x = kx + Math.sin(a) * 0.62, z = kz + Math.cos(a) * 0.62; place(q, c.site, x, z, a + Math.PI); });
  const K = kids.map((q) => roles([q], () => ['weed', 'squat', 'weed', 'squatTalk'])[0]);
  need(c, bed ? 'lounger' : 'towel', straw ? 'thatch' : 'umbrella', 'bag', 'cooler', 'book'); if (kids.length) need(c, 'castle', 'bucket');
  return party(p[0], p[1], r + 0.8, l, (t) => { R.forEach((x) => live([x], t, 48, x.seed)); K.forEach((x) => live([x], t, 12, x.seed)); if (bed) big.forEach((q, k) => { q.y = spots[k].y + 0.315 * (1 - c.people.scale(q)); }); }, {
    show: (_, h) => {
      spots.forEach((s, k) => { if (!bed) h.things.put('towel', s.x, s.y, s.z, sheets[k], hues[k][0], hues[k][1]); });
      big.forEach((q) => reading(q, h));
      if (!bed && shade) h.put('umbrella', ux, uy, uz, c.sun, S[0], S[1]);
      h.put('bag', gx, gy, gz, yaw + 1, pick(QUIET, hash(seed, 704)), 0xcfc4ac); if (hash(seed, 705) < 0.35) h.put('cooler', gx + 0.35, gy, gz + 0.2, yaw + 0.3, pick(BRIGHT, hash(seed, 706)));
      if (kids.length) { h.put('castle', kx, ky, kz, 0, 0xc9b48c); h.put('bucket', kx + 0.5, ky, kz - 0.35, 0, 0xc8402f); }
    },
    stays: bed ? (_, h) => { spots.forEach((s) => h.put('lounger', s.x, s.y, s.z, s.yaw, S[0], 0xf3eee2)); if (shade) h.put(straw ? 'thatch' : 'umbrella', ux, uy, uz, c.sun, S[0], S[1]); } : undefined,
  });
};
/** Round a blanket on the grass, with something to eat. */
/** what no one spreads a blanket on: asphalt, paving, gravel, cobbles, a pitch */
const LAID = [ASPHALT, PAVING, 7, 12, 13];
const picnic: Make = (c, cast, at, i, seed, most) => {
  const l = cast.company(seed, Math.min(6, Math.max(2, most)), {}, 0.08), n = l.length, p = at.get(i, 5, (x, z) => c.site.dry(x, z) && !LAID.includes(c.site.terrain.classAt(x, z)) && c.site.free(x, z, 1.6, 0.12) && c.site.slope(x, z, 1) < 0.10);
  if (!p) return null;
  const [x, z] = p, yaw = hash(seed, 710) * TAU, y = c.site.height(x, z), q0 = lie(c.site, x, z, yaw, 1), hue = pick(BRIGHT, hash(seed, 711)), a0 = hash(seed, 712) * TAU;
  c.site.take(x, z, 2.1);
  // on its edges, all facing in; a couple side by side, looking the same way
  l.forEach((q, k) => {
    const side = n === 1 || (n === 2 && hash(seed, 713) < 0.55), a = side ? a0 : a0 + ((k + (hash(q.seed, 714) - 0.5) * 0.4) / n) * TAU, d = side ? 0.25 : 0.72 + hash(q.seed, 715) * 0.18, [u, v] = side ? turnBy(a0, (k - (n - 1) / 2) * 0.62, -d) : [Math.sin(a) * d, Math.cos(a) * d];
    place(q, c.site, x + u, z + v, side ? a0 + (k ? -0.15 : 0.15) : a + Math.PI + (hash(q.seed, 716) - 0.5) * 0.4); q.y += 0.02;
  });
  const R = roles(l, (q) => (q.child ? ['tailorEat', 'kneel', 'tailor', 'squat'] : pick([['tailor', 'tailorEat', 'tailorEat'], ['kneesUp', 'tailor', 'legsOut'], ['legsOut', 'legsOut', 'tailorEat'], ['tailor', 'kneesUp', 'tailorEat']] as Doable[][], hash(q.seed, 717))), () => ['tailorTalk']);
  const [bx, bz] = turnBy(a0, 0.12, 0.2), [cx, cz] = turnBy(a0, -1.15, -0.8);
  need(c, 'blanket', 'basket', 'cooler', 'plate', 'bottle', 'cup');
  return party(x, z, 1.6, l, (t) => live(R, t, 9, seed), {
    show: (_, h) => {
      h.things.put('blanket', x, y, z, q0, hue, 0xf3eee2); h.put('basket', x + bx, y + 0.02, z + bz, a0, hue); h.put('bottle', x + bx + 0.28, y + 0.02, z + bz - 0.05, 0, 0x24402a, 0xe9e2cf);
      if (n > 2) { h.put('plate', x - bx * 1.4, y + 0.022, z - bz * 0.6, a0); h.put('plate', x + bz, y + 0.022, z - bx - 0.1, a0 + 1); }
      if (hash(seed, 718) < 0.5) h.put('cooler', x + cx, c.site.height(x + cx, z + cz), z + cz, a0 + 0.5, pick(BRIGHT, hash(seed, 719)));
    },
  });
};
/** Tents, and chairs drawn up round a fire. */
const camp: Make = (c, cast, at, i, seed, most) => {
  const l = cast.company(seed, Math.min(4, most), { wear: cast.spot.wear ?? 'hike' }, 0.2), p = at.get(i, 8, (x, z) => c.site.dry(x, z) && c.site.free(x, z, 1.8, 0.16));
  if (!p) return null;
  const [x, z, yaw] = p, tents = l.length > 2 ? 2 : 1, y = c.site.height(x, z), T = Array.from({ length: tents }, (_, k) => { const a = yaw + Math.PI + (k ? 0.95 : -0.1), d = 3.3 + hash(seed + k, 720), X = x + Math.sin(a) * d, Z = z + Math.cos(a) * d; return { x: X, z: Z, y: c.site.height(X, Z), q: lie(c.site, X, Z, a + Math.PI, 1.2), hue: pick([0xd8743a, 0x4f7a5a, 0xc9a24a, 0x3f6f8f, 0x9a3f34], hash(seed + k, 721)), ok: c.site.free(X, Z, 1.3, 0.25) }; }).filter((q) => q.ok);
  c.site.take(x, z, 1.9); T.forEach((q) => c.site.take(q.x, q.z, 1.6));
  l.forEach((q, k) => { const a = yaw + (k - (l.length - 1) / 2) * 1.05 + (hash(q.seed, 722) - 0.5) * 0.3, X = x + Math.sin(a) * 1.35, Z = z + Math.cos(a) * 1.35; place(q, c.site, X, Z, a + Math.PI); });
  const base = l.map((q) => q.y), R = roles(l, (q) => (q.child ? ['sitDangle'] : ['sitLean', 'sit', 'sitCross', 'sitLean', 'drink']), (q, k) => (q.child ? undefined : [k < l.length / 2 ? 'sitTalkL' : 'sitTalkR'])), hue = pick([0x3f5a4a, 0x2f4f7a, 0x8a3a2c], hash(seed, 723));
  need(c, 'tent', 'camp', 'fire', 'cooler', 'cup');
  return party(x, z, 4.5, l, (t) => { live(R, t, 9, seed); l.forEach((q, k) => sit(q, c.people, base[k], 0.468)); }, {
    stays: (_, h) => { for (const q of T) h.things.put('tent', q.x, q.y, q.z, q.q, q.hue, 0xe0d8c4); h.put('fire', x, y, z, 0); },
    show: (_, h) => { l.forEach((q, k) => { h.put('camp', q.x, base[k], q.z, q.yaw, hue); if (q.act === 'drink') { h.grip(q, 1); h.things.put('cup', h.at.x, h.at.y, h.at.z, h.flat(0), 0x3f6f8f); } }); h.put('cooler', x + Math.sin(yaw + 2.2) * 1.7, c.site.height(x + Math.sin(yaw + 2.2) * 1.7, z + Math.cos(yaw + 2.2) * 1.7), z + Math.cos(yaw + 2.2) * 1.7, yaw, 0xb53a30); },
  });
};

// ------------------------------------------------------------------------------------------------------ at prayer, at work

/** Together and in time with each other; how depends on whose place it is. */
const pray: Make = (c, cast, at, i, seed, most) => {
  const kin = cast.kin(seed), f = kin?.cover.f ?? {}, m = kin?.cover.m ?? {}, w = kin?.wear, islam = (f.hijab ?? 0) + (f.niqab ?? 0) > 0.12 || (m.skullcap ?? 0) + (m.keffiyeh ?? 0) > 0.15, east = !!(w && ((w.m.monk ?? 0) + (w.f.sari ?? 0) + (w.f.sarong ?? 0) + (w.f.salwar ?? 0) + (w.m.chuba ?? 0) > 0.02)) || /^(TH|LA|KH|MM|LK|IN|NP|BT|JP|KR|CN|TW|VN|MN)$/.test(c.cc);
  const p = at.get(i, 2, (x, z) => c.site.free(x, z, 0.5, 0.15));
  if (!p) return null;
  if (islam) {
    const wide = Math.max(1, Math.round(Math.sqrt(most * 2.2))), l: PersonAt[] = [], key = Math.round(p[0] + p[1]), female = hash(seed, 730) < 0.2;
    for (let k = 0; k < most; k++) { const [u, v] = turnBy(p[2], ((k % wide) - (wide - 1) / 2) * 0.78 + (hash(seed + k, 731) - 0.5) * 0.06, -Math.floor(k / wide) * 1.35), x = p[0] + u, z = p[1] + v; if (c.site.free(x, z, 0.3, 0.1)) l.push(place(cast.one(seed + k, { child: false, female }), c.site, x, z, p[2])); }
    l.forEach((q) => c.site.take(q.x, q.z, 0.35));
    need(c, 'mat');
    const hue = l.map((q) => [pick([0x7a2a2a, 0x2f5a4a, 0x274b7a, 0x6a4a2a], hash(q.seed, 732)), pick([0xc9a86a, 0xd8cdb0], hash(q.seed, 733))]);
    // sitting, down with the forehead to the ground, sitting, hands open: all but at once, each a moment behind the first
    return l.length ? party(p[0], p[1], wide * 0.5 + 1, l, (t) => l.forEach((q) => { const T = 52, u = (((t + key - hash(q.seed, 734) * 0.7) % T) + T) % T; q.y = c.site.height(q.x, q.z) + 0.016; if (u < 40) { q.act = 'bow'; q.turn = u / 20; q.next = 'kneelPray'; q.nextTurn = 0; q.over = smooth(39, 40, u); } else { q.act = 'kneelPray'; q.turn = (u - 40) / 16; q.next = 'bow'; q.nextTurn = 0; q.over = smooth(T - 1, T, u); } }), { show: (_, h) => l.forEach((q, k) => h.put('mat', q.x + Math.sin(q.yaw) * 0.18, q.y - 0.014, q.z + Math.cos(q.yaw) * 0.18, q.yaw, hue[k][0], hue[k][1])) }) : null;
  }
  c.site.take(p[0], p[1], 0.5);
  const l = cast.company(seed, Math.min(3, most), {}, 0.55), kneels = east && hash(seed, 735) < 0.5;
  l.forEach((q, k) => { const [u, v] = turnBy(p[2], (k - (l.length - 1) / 2) * 0.7, 0); place(q, c.site, p[0] + u, p[1] + v, p[2] + (hash(q.seed, 736) - 0.5) * 0.2); });
  const R = roles(l, () => (kneels ? ['kneel', 'kneelPray'] : east ? ['pray', 'pray', 'clasped'] : ['clasped', 'pray', 'clasped']));
  return party(p[0], p[1], 1, l, (t) => R.forEach((r) => live([r], t, 24, r.seed)));
};
/** A few at work in a field, in a rough line across it: bent over it where the crop is rice, set out and cut by hand. */
const farm: Make = (c, cast, at, i, seed, most) => {
  const n = Math.min(most, 1 + Math.floor(hash(seed, 740) * 4)), p = at.get(i, 9, (x, z) => c.site.free(x, z, 0.6, 0.35));
  if (!p) return null;
  const yaw = at.area ? at.area.yaw + (hash(seed, 741) < 0.5 ? 0 : Math.PI) : p[2], what = pick<'hoe' | 'stoop' | 'weed'>(/^(ID|PH|VN|LK|MY|TH|KH|LA|MM|BD|IN|NP|CN|JP|KR|TW)$/.test(c.cc) ? ['stoop', 'weed', 'stoop', 'weed', 'weed', 'hoe'] : ['hoe', 'stoop', 'weed'], hash(seed, 742)), l: PersonAt[] = [];
  for (let k = 0; k < n; k++) { const [u, v] = turnBy(yaw, (k - (n - 1) / 2) * 2.1 + (hash(seed + k, 743) - 0.5) * 0.6, (hash(seed + k, 744) - 0.5) * 1.8), x = p[0] + u, z = p[1] + v; if (c.site.free(x, z, 0.4, 0.35)) l.push(place(cast.one(seed + k, { child: false, wear: cast.spot.wear ?? 'work' }), c.site, x, z, yaw + (hash(seed + k, 745) - 0.5) * 0.4)); }
  if (!l.length) return null;
  l.forEach((q) => c.site.take(q.x, q.z, 1));
  const R = l.map((q) => roles([q], () => (what === 'hoe' ? ['hoe'] : what === 'stoop' ? ['stoop'] : ['weed', 'squat', 'weed']))[0]), bx = l.map((q) => { const [u, v] = turnBy(q.yaw, 0.6, 0.25); return [q.x + u, c.site.height(q.x + u, q.z + v), q.z + v]; });
  need(c, 'hoe', 'load', 'sack');
  return party(p[0], p[1], n + 1, l, (t) => R.forEach((r) => (r.calm.length > 1 ? live([r], t, 16, r.seed) : steady(r.p, r.calm[0], t))), {
    show: (_, h) => l.forEach((q, k) => { if (what === 'hoe') h.tool('hoe', q, 0.08); else if (hash(q.seed, 746) < 0.7) h.put('load', bx[k][0], bx[k][1], bx[k][2], q.yaw); else h.put('sack', bx[k][0], bx[k][1] + 0.12, bx[k][2], q.yaw + 1); }),
  });
};
const dig: Make = (c, cast, at, i, seed) => {
  const p = at.get(i, 3, (x, z) => c.site.free(x, z, 0.6, 0.35));
  if (!p) return null;
  c.site.take(p[0], p[1], 1.1);
  const q = place(cast.one(seed, { child: false, wear: cast.spot.wear ?? 'work' }), c.site, p[0], p[1], p[2] + hash(seed, 747) * 2), what = pick<'dig' | 'sweep' | 'weed'>(['dig', 'dig', 'sweep', 'weed'], hash(seed, 748));
  need(c, 'spade', 'broom');
  return party(p[0], p[1], 1, [q], (t) => steady(q, what, t), { show: (_, h) => { if (what === 'dig') h.tool('spade', q, 0.03); else if (what === 'sweep') h.tool('broom', q, 0.08); } });
};
/** One with a crook, and what they look after spread out over the grass, heads down most of the time. */
const herd: Make = (c, cast, at, i, seed) => {
  const p = at.get(i, 30, (x, z) => c.site.free(x, z, 0.5, 0.5));
  if (!p) return null;
  const q = place(cast.one(seed, { child: false }), c.site, p[0], p[1], p[2]), kind = pick<'sheep' | 'goat' | 'cow'>(/^(IN|CH|AT|KE|TZ|ET|SN|ML|NE|NL|DK|AR|UY|CO|BR|US)$/.test(c.cc) ? ['cow', 'cow', 'goat'] : ['sheep', 'sheep', 'goat'], hash(seed, 750)), gap = kind === 'cow' ? 4.2 : 1.9, n = kind === 'cow' ? 8 : 22;
  const hues = { sheep: [0xe6dfcf, 0xded4be, 0xeae5d8, 0x6a5644], goat: [0x6a4a30, 0xd9d2c2, 0x2f2822, 0x9a6a42], cow: [0x7a4a2a, 0x2a2320, 0xd8cdb8, 0x9a5f38, 0x4a3426] }[kind], a0 = hash(seed, 751) * TAU;
  // all drift the same way, and look it
  const B = Array.from({ length: n }, (_, k) => { const a = k * 2.4 + a0, d = 3 + gap * Math.sqrt(k) * 1.15 + hash(seed + k, 752), x = p[0] + Math.sin(a0) * 4 + Math.sin(a) * d, z = p[1] + Math.cos(a0) * 4 + Math.cos(a) * d; return { x, z, y: 0, q: null as THREE.Quaternion | null, yaw: a0 + (hash(seed + k, 753) - 0.5) * 2.2, s: (hash(seed + k, 754) < 0.2 ? 0.68 : 0.92 + hash(seed + k, 755) * 0.16), hue: pick(hues, hash(seed + k, 756)), k }; }).filter((b) => c.site.free(b.x, b.z, 0.4, 0.5));
  for (const b of B) { b.y = c.site.height(b.x, b.z); b.q = lie(c.site, b.x, b.z, b.yaw, 0.5); c.site.take(b.x, b.z, 0.6); }
  q.yaw = a0;
  const R = roles([q], () => ['left', 'right', 'shade', 'hip']);
  need(c, kind, 'crook');
  return party(p[0] + Math.sin(a0) * 4, p[1] + Math.cos(a0) * 4, gap * Math.sqrt(n) * 1.3 + 4, [q], (t) => live(R, t, 20, seed), {
    show: (t, h) => { const [u, v] = turnBy(q.yaw, -0.36, 0.16); h.put('crook', q.x + u, q.y + 1.05, q.z + v, q.yaw); },
    stays: (t, h) => {
      // each lifts its head now and then, chews, and puts it down again
      for (const b of B) { const T = 17 + (b.k % 7) * 3, f = ((t + b.k * 5.3) % T) / T, up = smooth(0, 0.07, f) * (1 - smooth(0.24, 0.33, f)); h.things.put(kind, b.x, b.y, b.z, b.q!, b.hue, undefined, b.s, 1 - up + 0.03 * Math.sin(t * 2.2 + b.k) * (1 - up)); }
    },
  });
};
/** Slow forms or stretching, all facing one way, a breath apart. */
const exercise: Make = (c, cast, at, i, seed, most) => {
  const n = Math.min(most, 12), wide = Math.ceil(Math.sqrt(n * 1.6)), p = at.get(i, 9, (x, z) => c.site.free(x, z, 1, 0.15));
  if (!p) return null;
  const east = /^(CN|TW|HK|SG|VN|KR|JP|MY)$/.test(c.cc), act: Doable = east ? 'taichi' : 'stretch', l: PersonAt[] = [], key = hash(seed, 760);
  for (let k = 0; k < n; k++) { const [u, v] = turnBy(p[2], ((k % wide) - (wide - 1) / 2) * 1.7 + (Math.floor(k / wide) % 2) * 0.8 + (hash(seed + k, 761) - 0.5) * 0.4, -Math.floor(k / wide) * 1.8 + (hash(seed + k, 762) - 0.5) * 0.4), x = p[0] + u, z = p[1] + v; if (c.site.free(x, z, 0.5, 0.2)) l.push(place(cast.one(seed + k, { child: false, wear: cast.spot.wear ?? (east ? undefined : 'sport') }), c.site, x, z, p[2] + (hash(seed + k, 763) - 0.5) * 0.15)); }
  l.forEach((q) => c.site.take(q.x, q.z, 0.6));
  return l.length ? party(p[0], p[1], wide + 1, l, (t) => l.forEach((q) => steady(q, act, t, key - hash(q.seed, 764) * 0.035))) : null;
};
/** Someone swings, the others in the party stand off and watch. */
const golf: Make = (c, cast, at, i, seed, most) => {
  const n = Math.min(4, Math.max(1, most)), p = at.get(i, 60, (x, z) => c.site.free(x, z, 1.6, 0.2));
  if (!p) return null;
  c.site.take(p[0], p[1], 2.5);
  const yaw = at.area ? at.area.yaw : p[2], l = [place(cast.one(seed, { child: false }), c.site, p[0], p[1], yaw - Math.PI / 2)];
  for (let k = 1; k < n; k++) { const [u, v] = turnBy(yaw, -2.6 - hash(seed + k, 770) * 0.8, -1.2 + k * 0.8), x = p[0] + u, z = p[1] + v; if (c.site.free(x, z, 0.05)) l.push(place(cast.one(seed + k, { child: false }), c.site, x, z, yaw + 0.8)); }
  const R = roles(l.slice(1), () => ['crossed', 'hip', 'clasped', 'behind'], () => ['talk']), T = 9;
  need(c, 'club', 'golfball');
  return party(p[0], p[1], 4, l, (t) => { const u = ((t + seed) % (T * 3)) / T; if (u < 1) { l[0].act = 'golf'; l[0].turn = u; l[0].over = 0; } else { l[0].act = 'golf'; l[0].turn = 0; l[0].next = 'left'; l[0].nextTurn = t / 16; l[0].over = smooth(1, 1.12, u) * (1 - smooth(2.86, 3, u)); } live(R, t, 8, seed); }, {
    show: (t, h) => {
      if ((l[0].over ?? 0) < 0.5) h.tool('club', l[0], 0.07, 0xffffff, true);
      else { const g = h.grip(l[0], 1, L), k = c.people.scale(l[0]); U.set(Math.sin(l[0].yaw) * 0.3, -1, Math.cos(l[0].yaw) * 0.3).normalize(); h.things.put('club', g.x - U.x * 0.08, g.y - U.y * 0.08, g.z - U.z * 0.08, h.aim(U, W.set(Math.sin(l[0].yaw), 0, Math.cos(l[0].yaw))), 0xffffff, undefined, k * 0.93); }
      // on the ground before them until the club comes through, away to their left, and the next one is put down when they step up to it again
      const u = (t + seed) % (T * 3) - T * 0.63, s = c.people.scale(l[0]), away = Math.max(0, u), hold = u > T * 1.6;
      const [a, b] = turnBy(l[0].yaw, (-0.07 + (hold ? 0 : away * 41 * Math.exp(-away * 0.12))) * s, 0.77 * s), X = l[0].x + a, Z = l[0].z + b, y = c.site.height(l[0].x + 0.0, l[0].z), Y = hold || !away ? c.site.height(X, Z) + 0.021 : y + away * 15 - away * away * 4.9;
      if (hold || Y > y - 1) h.things.put('golfball', X, Y, Z, h.flat(0), undefined, undefined, 1);
    },
  });
};

/** Whoever brings it: from table to table with a tray, a word at each, by ways that are wide enough. */
function waiters(c: Ctx, spot: SpotDoc, tables: Party[], key: number): Party[] {
  const { site } = c, cast = new Cast(c.folk.kin, { ...spot, wear: 'smart' }), out: Party[] = [], left = [...tables];
  const ok = (x: number, z: number): boolean => !site.solid(x, z, 0.28) && !site.wet(x, z) && !site.seen(x, z, 0.3) && tables.every((q) => (q.x - x) ** 2 + (q.z - z) ** 2 > 0.92 ** 2);
  for (let i = 0; i < 4 && left.length > 2; i++) {
    const seed = key * 941 + i * 53, round: [number, number][] = [], faces: number[] = [];
    // the next table is the nearest that can be walked to
    let at: [number, number] | null = null;
    for (let k = 0; k < 6 && left.length; k++) {
      const order = left.map((q, j) => ({ q, j, d: at ? Math.hypot(q.x - at[0], q.z - at[1]) : j })).sort((a, b) => a.d - b.d).slice(0, 5);
      let got = false;
      for (const { q, j } of order) {
        for (let m = 0; m < 12 && !got; m++) { const a = m * 0.5236 + hash(seed + k, 780), p: [number, number] = [q.x + Math.sin(a) * 1.12, q.z + Math.cos(a) * 1.12]; if (ok(...p) && (!at || (at && Math.hypot(p[0] - at[0], p[1] - at[1]) < 14 && clearWay(at, p, ok)))) { round.push(p); faces.push(facing(q.x - p[0], q.z - p[1])); at = p; got = true; left.splice(j, 1); } }
        if (got) break;
      }
      if (!got) break;
    }
    if (round.length < 2) { left.shift(); continue; }
    // there and back the same way
    const way = [...round, ...round.slice(1, -1).reverse()], look = [...faces, ...faces.slice(1, -1).reverse()], R = new Route(way, way.map((_, k) => 5 + hash(seed + k, 781) * 11), 1.05), off = hash(seed, 782) * R.total, p = cast.one(seed, { child: false, wear: 'smart', age: 20 + hash(seed, 783) * 30 }), o = new Float64Array(6), mx = round.reduce((s, q) => s + q[0], 0) / round.length, mz = round.reduce((s, q) => s + q[1], 0) / round.length;
    need(c, 'plate', 'glass', 'cup');
    out.push(party(mx, mz, 2 + Math.max(...round.map((q) => Math.hypot(q[0] - mx, q[1] - mz))), [p], (t) => {
      R.at(t + off, o); const s = c.people.scale(p), go = smooth(0.05, 0.6, o[3]);
      p.x = o[0]; p.z = o[1]; p.y = site.height(p.x, p.z);
      const k = o[5], turn = o[3] > 0 ? 0 : 1; p.yaw = o[2] + (turn ? wrap(look[k] - o[2]) * Math.min(smooth(0, 0.8, R.since(t + off, k)), smooth(0, 0.8, R.left(t + off, k))) : 0);
      steady(p, 'push', t); p.turn = o[4] / (c.people.round('push') * s); p.next = hash(k + Math.floor((t + off) / R.total) * 7, 784) < 0.5 ? 'talk' : 'sell'; p.nextTurn = t / 13; p.over = 1 - go;
    }, { show: (_, h) => {
      if ((p.over ?? 0) > 0.55) return;
      const l = h.grip(p, 0, L), g = h.grip(p, 1), x = (l.x + g.x) / 2, y = (l.y + g.y) / 2 + 0.01, z = (l.z + g.z) / 2, full = Math.floor(o[4] / R.far * 2) % 2;
      h.put('plate', x, y, z, p.yaw, 0x8d9296, undefined, 1.7);
      if (full) { h.put('glass', x + 0.06, y + 0.02, z + 0.04, 0, 0xd9c8a0); h.put('cup', x - 0.07, y + 0.02, z - 0.02, 1, 0xf1efe8); }
    } }));
  }
  return out;
}

const MAKES: Partial<Record<SpotDoc['do'], Make>> = { bench, cafe, talk, wait, queue, look, photo, guard, keep, perform, rail, fish, stall, market, sunbathe, picnic, camp, sit: sitting, steps, terrace, pray, farm, dig, herd, exercise, golf };

/** Fill a spot with parties until as many are there as its busiest hour has. */
export function settle(c: Ctx, spot: SpotDoc, key: number): Party[] {
  const make = MAKES[spot.do], out: Party[] = [];
  if (!make) return out;
  const cast = new Cast(c.folk.kin, spot), at = new Places(spot, key);
  let left = Math.max(1, Math.ceil(spot.n)), fails = 0;
  for (let i = 0; left > 0 && fails < 12 && i < 900; i++) {
    const p = make(c, cast, at, i, key * 977 + i * 13 + 1, left);
    if (!p) { fails++; continue; }
    fails = 0;
    out.push(p);
    left -= p.people.length;
  }
  if (spot.do === 'cafe' && out.length > 2) out.unshift(...waiters(c, spot, out, key));
  return out;
}
