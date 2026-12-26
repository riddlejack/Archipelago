// ONE HOUSE, FROM THE GROUND UP: walls with their floors and bays, and a roof over any outline (houses-skeleton.ts). What a wall
// is told in its row and a house in its record follows photocopy/buildings.py; what is flat on a wall is the shader's affair.
import { Mesh, ACCENT, BLANK, BRICKS, GILT, IRON, LEVEL, LOUVRE, PITCHED, SHEET, TIMBER, TRIM, WALL, type Pt } from './houses-mesh';
import { skeleton, type Skeleton } from './houses-skeleton';
import { HAVELI, haveli } from './houses-haveli';
import { FRAMED, PORCH, SKIRT, balustrade, crowned, fronton, gable, jetty, orders, outline, porch, skirt, timbers, walled, walkway } from './houses-fronts';
import { beside, churchfront, westward, aisle, bays as aisles } from './houses-church';
import { porticoed, rotunda, type Capitol } from './capitols';
import { beacon, type Light } from './lighthouse';
import { raiseCross, spain, type Cross, type Spain } from './spain';
import { arcades as walks, venice, type Venice, arcaded } from './venice';
import { embattled, headOf, vault, type Fort } from './palaces';
import { arcade, pier, type Span } from './houses-spans';
import { campanile, inlaid, leaned, type Marble } from './marble';
import { dressed, zigzag, type Gothic } from './cathedral';
import { raiseWest, type West } from './westfront';
import { raiseTwin, type Twin } from './twins';
import { raiseFront, type Front } from './harmonic';
import { HOOD, belfry as known, type Belfry } from './belfries';
import { steeple, type Crown } from './steeples';
import { rampart, wardtower, type Ward } from './wardtowers';
import { botteghe, extra, floorsOf, hallwall, overhang, openchapel, towerwall } from './moots';
import { pale } from './moots-heads';
import { GALLERIES, type Garage, type KitHouse } from './plot';

export const BACK = 1, SIDE = 2, FRONT = 3;
const GARAGE = 2, LOBBY = 3, TALL = 27, PANEL = 9, PARASOL = 14;

export type RoofShape = 'flat' | 'gabled' | 'hipped' | 'mansard' | 'pyramidal' | 'dome' | 'onion' | 'skillion';
/** One edge of an outline: its start, its way, its length, what stands beside it. */
export interface Edge { x: number; z: number; dx: number; dz: number; L: number; face: number; /** the roof of whatever touches it, or nothing */ beside: number; /** the ground at its ends */ ga: number; gb: number; /** metres free before it, up to a street */ room: number; /** and up to the next house */ gap: number; shops: number; shop: number; /** stands in water */ wet?: boolean; /** what of it can be seen, where a house next door stands farther out and covers an end of it: from and to, and who covers which */ seen?: [number, number, number, number]; /** what stands before this wall or in it: from here to there along it, and from what height to what (halls of moots.ts only) */ hid?: [number, number, number, number][] }
export interface House {
  rings: number[][]; edges: Edge[]; x: number; z: number; area: number;
  /** the lowest ground at its corners and what it counts its height from; where its walls end over that, and how much roof there is at most */
  base: number; ground: number; eave: number; rise: number; foot: number; hung: boolean;
  floors: number; roof: RoofShape; kit: KitHouse; facts: Float32Array; seed: number;
  /** 0 with all it has, 1 plainer, 2 far */
  far: 0 | 1 | 2;
  use: string;
  /** what rises over a big church's middle where the map draws nothing */
  dome: '' | 'dome' | 'onion' | 'cone';
  /** it stands over the pavement: how deep the walk under it is (houses-fronts.ts) */
  walk?: { deep: number; arched: boolean };
  /** part of a bridge that the map draws as a building (houses-spans.ts) */
  span?: { of: Span; body: boolean; first: boolean };
  /** a tower of a Gothic church (belfries.ts) */
  belfry?: Belfry;
  /** a piece of a great Gothic church (cathedral.ts) */
  gothic?: Gothic; /** the front it carries, if it is the nave of a cathedral with two towers (westfront.ts) */ west?: West;
  /** its tower, where the map draws none, wears a curved hood of slate */
  hooded?: boolean;
  /** faced with marble, white and dark (marble.ts) */
  marble?: { how: Marble; course: number; /** no front of its own: an arm of a cross */ arm?: boolean; /** round things that stand before its walls: where, how wide, how high */ hides?: [number, number, number, number][] };
  /** how far it leans, east and south, to a metre of height */
  lean?: [number, number];
  /** Pisa's tower itself */
  leaning?: boolean;
  /** one of the two towers of a cathedral, raised from one drawing (twins.ts) */
  twin?: Twin;
  /** a whole front with its two flat towers (harmonic.ts) */
  front?: Front;
  /** the map draws its towers: it gets none that nobody recorded */
  towered?: boolean;
  /** what its tower ends in, where the map knows of none (steeples.ts) */
  crown?: Crown;
  /** an old palace with battlements, or its tower (palaces.ts) */
  fort?: Fort;
  /** a piece of a capitol: its walls, or the dome over them (capitols.ts) */
  capitol?: Capitol;
  /** a lighthouse: the tower over it, or all of it (lighthouse.ts) */
  light?: Light;
  /** a tower of the town's old wall (wardtowers.ts) */
  ward?: Ward;
  /** of Saint Mark's square (venice.ts) */
  venice?: Venice;
  /** a cathedral of Spain, or a wing of one (spain.ts) */
  spain?: Spain;
  /** the front of its transept, before lower pieces */
  cross?: Cross;
  /** its dome is of tiles */
  clay?: boolean;
  /** in a hill town of stone, whose shops have no fronts of glass (moots.ts, `botteghe`) */
  stony?: boolean;
  /** no window, door or shop: a column, or a temple of the ancients */
  blind?: boolean;
  /** no walls: a roof on posts */
  open: boolean;
  /** a roof out on the water stands on a pontoon: the water's level there */
  afloat: number | null;
  /** its garage; null where the plot tells who has one and it has none, undefined where nobody has said */
  garage?: Garage | null;
  /** how many of the pitched roofs there have a chimney */
  stacks: number;
  /** and how one is built there: pots on it, how long and how wide it is, metres */
  stack?: [number, number, number];
  /** near by, where every house on its lawn has a gutter along its eaves and a pipe down each corner of its front */
  guttered?: boolean;
  /** no roof there rises more than this over its eaves, however deep the house */
  most?: number;
  /** metres between the posts of its timber frame, where they stand closer than a German carpenter sets them */
  posts?: number;
  /** how many of such houses have windows in little houses of their own on the roof, and whether those are broad ones at the eaves (France) or small ones halfway up (Franconia) */
  dormers?: [number, boolean];
  /** how many carpenters' houses there show the street a gable, where that is not as usual */
  fronted?: number;
  /** its eaves run along the street, and no gable stands there */
  eaved?: boolean;
  /** a church of a country where they built with pointed arches */
  pointed?: boolean;
  /** the way the front runs, left to right */
  way: [number, number];
}
export interface Grid { ground: number; first: number; storey: number; floors: number }

/** A number from 0 to 1 for the n-th question about a house. */
export const roll = (seed: number, n: number): number => {
  let h = Math.imul(seed ^ (n * 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

/** Where the floors of a wall lie. */
export function storeys(k: KitHouse, facts: ArrayLike<number>, ground: number, eave: number, crown: number, told: number): Grid {
  const H = Math.max(eave - ground, 1), use = Math.max(H - crown, 1), fh = Math.max(k.storey, k.use === 'civic' ? 3.7 : 2.3), gh = facts[31] > 1 ? facts[31] : 0;
  let n = gh ? Math.max(1, Math.round((use - gh) / fh + ((use - gh) / fh < 0.5 && use > 5 ? 0.14 : 0)) + 1) : Math.max(1, Math.round(use / fh)); // (two meters of blank wall over a shop are a low second floor)
  if (told && H / told > 2.4 && H / told < (told === 1 ? 4.6 : 5.6)) n = told;
  const whole = gh ? gh + (n - 1) * fh : n * fh, slack = use - whole, q = !facts[37] && slack > 0 && slack < 0.55 * fh ? 1 : use / whole;
  if (n === 1 && gh) return { ground, first: ground + (q === 1 ? gh : use), storey: fh, floors: 0 };
  return { ground, first: ground + gh * q, storey: fh * q, floors: gh ? n - 1 : n };
}

/** A church has one row of tall windows, or two where it is very high. */
function tiers(ground: number, top: number): Grid {
  const H = Math.max(top - ground - 0.8, 2), n = H > 19 ? 2 : 1;
  return { ground, first: ground, storey: H / n, floors: n };
}

/** A ring with each of its edges moved its own distance outward; the corners where they meet again. */
export function offset(p: number[], out: (i: number) => number): number[] {
  const n = p.length / 2, q: number[] = [];
  const nor = (i: number): [number, number] => { const j = (i + 1) % n, dx = p[j * 2] - p[i * 2], dz = p[j * 2 + 1] - p[i * 2 + 1], l = Math.hypot(dx, dz) || 1; return [-dz / l, dx / l]; };
  let a = nor(n - 1);
  for (let i = 0; i < n; i++) {
    const b = nor(i), j = (i + n - 1) % n, oa = out(j), ob = out(i), det = a[0] * b[1] - a[1] * b[0];
    if (Math.abs(det) < 0.15) { const [m, o] = ob > oa ? [b, ob] : [a, oa]; q.push(p[i * 2] + m[0] * o, p[i * 2 + 1] + m[1] * o); }
    else q.push(p[i * 2] + (oa * b[1] - ob * a[1]) / det, p[i * 2 + 1] + (ob * a[0] - oa * b[0]) / det);
    a = b;
  }
  return q;
}

type V3 = readonly [number, number, number];
/** What a hall, its tower or its chapel has on it of marble, copper and plaster: records of their own, for one house has one stone. */
function adorned(M: Mesh, h: House, f: Float32Array, top: number, fort: NonNullable<House['fort']>): void {
  for (const clock of [false, true]) {
    M.begin();
    const c = pale(M, h, top, fort.hall, fort.bells, fort.is === 'tower' && fort.toothed && !fort.plain ? headOf(fort) : undefined, h.ground + fort.tip, clock);
    if (!c) continue;
    const q = Float32Array.from(f);
    for (const i of [0, 1, 2]) { q[i] = q[44 + i] = c.wall[i]; q[8 + i] = c.trim[i]; q[4 + i] = 0.5 * c.wall[i]; if (c.sheet) q[16 + i] = c.sheet[i]; if (c.accent) q[12 + i] = c.accent[i]; }
    if (!c.brick) { q[3] = c.bare ? 18 : 19; q[56] = q[57] = q[58] = q[59] = 0; }
    q[33] = Math.max(top, h.ground + fort.tip); q[48] = 0.12; M.end(q, h.base, q[33]);
  }
}

/** What a roof does to the walls under it: which edges are gables, and how far along and how high their peak is. */
interface Roofed { peak: Map<number, [number, number]>; over: (i: number) => number }

export function raise(M: Mesh, h: House): boolean {
  const { facts: f, kit: k, rings, edges } = h, near = h.far < 2, close = h.far === 0;
  const c = Math.round(f[28]), tall = f[37] > 0.5 ? (Math.floor(c / 100) % 1000) / 100 : 0, out = f[37] > 0.5 ? (c % 100) / 100 : 0;
  const flat = h.roof === 'flat', top = h.ground + h.eave;
  let shape = h.roof, sk: Skeleton | null = null;
  M.begin();
  M.glass = (h.gothic || h.belfry) && f[0] < 0.13 ? ACCENT : IRON;
  if (M.glass === ACCENT) [f[16], f[17], f[18]] = [0.004, 0.003, 0.002];
  const from = M.P.n;
  M.lie = [h.x, h.z, h.way[0], h.way[1]];
  if (h.span?.body) { pier(M, h.span.of, rings[0], edges, h.span.first); f[33] = top; f[37] = 1; f[28] = 0; return M.end(f, h.span.of.water - 1.5, top + 1); }
  if (h.leaning) { f[33] = campanile(M, h); f[37] = 1; f[28] = 0; leaned(M, h, from); return M.end(f, h.base, f[33]); }
  if (h.front) { f[33] = raiseFront(M, h, h.front); f[37] = 1; f[28] = 0; return M.end(f, h.base, f[33]); }
  if (h.twin) { f[33] = raiseTwin(M, h, h.twin); f[37] = 1; f[28] = 0; return M.end(f, h.base, f[33]); }
  if (h.capitol?.is === 'dome') { f[33] = rotunda(M, h, h.capitol); f[37] = 1; f[28] = 0; return M.end(f, h.base, f[33]); }
  if (h.spain) { const tip = spain(M, h, h.spain); f[33] = tip; f[37] = 1; f[28] = 0; return M.end(f, h.base, tip); }
  if (h.venice) { const tip = venice(M, h, h.venice); if (tip !== null) { f[33] = tip; f[37] = 1; f[28] = 0; return M.end(f, h.base, tip); } }
  if (h.light?.alone) { f[33] = beacon(M, h, h.light, h.foot); f[37] = 1; f[28] = 0; return M.end(f, h.base, f[33]); }
  if (h.ward && !h.ward.wall) { const tip = wardtower(M, h, h.ward, (n) => roll(h.seed, n)); f[33] = tip; f[37] = 1; f[28] = 0; return M.end(f, h.base, tip); }
  if (h.belfry) { known(M, h, h.belfry); f[33] = top; f[37] = 1; f[28] = 0; return M.end(f, h.base, top); }
  if (h.open) {
    for (const r of rings) for (let i = 0, n = r.length; i < n; i += 2) M.upright(r[i], r[i + 1], r[(i + 2) % n], r[(i + 3) % n], top, top + 0.35, top + 0.35, TRIM);
    M.level(rings, top + 0.35);
    M.level(rings, top, TRIM, false);
    if (h.afloat !== null) {
      for (const r of rings) for (let i = 0, n = r.length; i < n; i += 2) M.upright(r[i], r[i + 1], r[(i + 2) % n], r[(i + 3) % n], h.afloat - 0.6, h.afloat + 0.75, h.afloat + 0.75, TRIM);
      M.level(rings, h.afloat + 0.75, TRIM);
    }
    if (near) for (const e of edges) { // a post at each corner, and between them where they are far apart
      const n = Math.max(1, Math.round(e.L / 7)), at = (u: number): Pt => [e.x + e.dz * 0.35 + e.dx * u, e.z - e.dx * 0.35 + e.dz * u];
      if (e.L > 1.5) for (let i = 0; i < n; i++) M.box(...at(0.35 + ((e.L - 0.7) * i) / n), e.dx, e.dz, 0.11, 0.11, h.afloat ?? h.base - 0.3, top, TRIM);
    }
    f[33] = top; f[37] = 1; f[28] = 0;
    return M.end(f, h.base, top);
  }
  if (h.fort?.extra) { const tip = near ? extra(M, h, h.fort.extra) : top; f[33] = tip; f[37] = 1; return M.end(f, h.base, tip); }
  if (h.fort?.is === 'chapel' && near) { const tip = openchapel(M, h, top); f[33] = top; f[37] = 1; const stands = M.end(f, h.base, tip); adorned(M, h, f, top, h.fort); return stands; }
  if (f[15] > 2.5 && f[15] < 3.5) { // a church's windows are as tall as its walls let them be, and high up
    const t = tiers(h.ground, top).storey;
    f[21] = Math.min(8, Math.max(1.2, t * 0.5)); f[22] = Math.min(9, t * 0.32); f[20] = Math.min(1.9, Math.max(0.7, f[21] * 0.32));
  }
  const corners = rings.reduce((a, r) => a + r.length / 2, 0);
  if (shape === 'gabled' || shape === 'hipped' || shape === 'mansard') {
    const turned = shape === 'mansard' ? null : fronted(h);
    if (turned) shape = 'gabled';
    sk = corners > 90 ? null : turned ?? skeleton(rings, shape === 'mansard' ? 1.15 : Infinity);
    if (!sk || (shape === 'mansard' && !sk.left.length)) shape = 'flat';
  }
  const upstand = shape !== 'flat' ? 0 : !near ? 0 : h.area < 14 || !flat ? 0.2 : tall > 0.45 ? 0.9 : 0.45;
  const crown = !near ? 0.3 : flat ? Math.max(tall, 0.2) : 0.12;
  const roof = sk ? slopes(h, sk, shape, top, k) : null;

  // ---- walls
  const style = [0, 1, 2, 3, 4, 5].map((i) => roll(h.seed, 20 + i));
  // (one number of floors for the whole house: counted wall by wall, the side over the shops came out with none, a bare wall above them. Plaza Serrano)
  const whole = storeys(k, f, h.ground, top + upstand, crown, h.floors), levels = whole.floors + (f[31] > 1 ? 1 : 0);
  // (all its timbers near by, as far as somebody may step out in these streets; beyond them a post between every two windows; and further off none, for they run into one)
  const off = Math.hypot(h.x, h.z), framed = off < 330 && roll(h.seed, 62) < (FRAMED[k.family] ?? 0);
  let door = false;
  // which fronts stand on piers over the pavement: those with houses' walls square to them at both ends, long enough to give up so much of their ground floor
  const under = edges.map((e, i) => {
    if (!h.walk || !close || h.hung || h.garage || h.span || e.face !== FRONT || e.wet || e.L < 5.6 || Math.abs(e.ga - e.gb) > 1.05 || h.eave > 60 || e.beside > h.ground + 1) return null;
    const p = edges[(i + edges.length - 1) % edges.length], q = edges[(i + 1) % edges.length], g = storeys(k, f, Math.max(e.ga, e.gb), top + upstand, crown, h.floors);
    if (g.first - g.ground < (g.floors < 1 ? 3.2 : 2.7) || Math.hypot(p.x + p.dx * p.L - e.x, p.z + p.dz * p.L - e.z) > 0.1 || Math.hypot(e.x + e.dx * e.L - q.x, e.z + e.dz * e.L - q.z) > 0.1) return null;
    // (both corners stand out from the house)
    return [p, q].every((o) => o.L > h.walk!.deep + 3 && Math.abs(o.dx * e.dx + o.dz * e.dz) < 0.4) && p.dx * e.dz - p.dz * e.dx < 0 && e.dx * q.dz - e.dz * q.dx < 0 ? { deep: h.walk.deep, beam: g.first - (h.walk.arched ? 0.3 : 0.5) } : null;
  });
  // which fronts of a timbered house stand out over the street from the first floor up, and how far
  const out_ = (h.posts ? 0.3 : 0.26) + (h.posts ? 0.28 : 0.2) * roll(h.seed, 76), jut = edges.map((e, i) => {
    if (!framed || !close || f[3] !== 18 || shape === 'flat' || h.hung || h.garage || h.span || h.walk || e.wet || e.face !== FRONT || e.L < 3 || e.seen || e.beside > h.ground + 1 || roof?.ends.has(i) || Math.abs(e.ga - e.gb) > (e.shops ? 0.3 : 1) || roll(h.seed, 77) > 0.8) return 0;
    const g = storeys(k, f, Math.max(e.ga, e.gb), top + upstand, crown, h.floors);
    return g.floors > 0 && g.first - g.ground > 2.35 && g.first - g.ground < 4.6 ? out_ : 0;
  });
  // the town halls of Siena stand on a foot of another stone (moots.ts)
  const footed = (h.fort?.plain ? !!h.fort.hall?.foot : h.fort?.is === 'body' && (h.fort.way === 'siena' || !!h.fort.hall?.foot)) && near && !h.hung && h.eave > 9.6;
  // a chalet's long balconies look down the valley, to the sun, and on many a house to a third side, wherever the road runs
  const terraces = new Set<number>(), west = near && !(h.marble && (edges.length > 9 || h.marble.arm)) ? (h.gothic ? h.gothic.door ?? -1 : westward(h, roof?.peak)) : -1;
  if (near && !h.hung && /chalet|^alpine|salzkammergut$/.test(k.family)) {
    let valley = -1, least = Math.min(...edges.filter((e) => e.face === FRONT).map((e) => (e.ga + e.gb) / 2), Infinity) - 0.4;
    const open = edges.map((e) => e.L > 5 && e.gap > 4 && e.beside < h.ground);
    edges.forEach((e, i) => { const g = (e.ga + e.gb) / 2; if (open[i] && g < least) { least = g; valley = i; } });
    if (valley >= 0 && roll(h.seed, 72) < 0.8) terraces.add(valley);
    edges.forEach((e, i) => { if (open[i] && roll(h.seed, 73 + i) < (-e.dx > 0.5 ? 0.75 : 0.25)) terraces.add(i); });
  }
  if (near && h.west) raiseWest(M, h.west);
  if (near && h.cross) raiseCross(M, h.cross, h);
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i], wallTop = top + upstand + (roof?.lift(i) ?? 0);
    if (e.L < 0.03) continue;
    const ax = e.x, az = e.z, bx = e.x + e.dx * e.L, bz = e.z + e.dz * e.L, peak = roof?.peak.get(i);
    const party = e.beside > wallTop - 2.2, ends = roof?.ends.get(i), line = ends && peak ? outline(ends, e.L, peak, wallTop) : null;
    // (its own front stands on piers, or the walk goes out through this wall at one end of it)
    const walk = under[i], before = under[(i + edges.length - 1) % edges.length], after = under[(i + 1) % edges.length];
    const put = (kind: number, row: number, from: number, u0 = 0, u1 = e.L, zero = u0): void => {
      if (from === h.foot && walk) { put(kind, row, walk.beam, u0, u1, zero); return; }
      if (from === h.foot && ((before && u0 < before.deep) || (after && u1 > e.L - after.deep)) && !line) {
        const a = before ? Math.max(u0, before.deep) : u0, b = after ? Math.min(u1, e.L - after.deep) : u1;
        if (a > u0) put(kind, row, before!.beam, u0, a, zero);
        put(kind, row, from - 1e-4, a, b, zero);
        if (b < u1) put(kind, row, after!.beam, b, u1, zero);
        return;
      }
      if (line && kind === WALL) { walled(M, e, line, from, u0, u1, kind, row); return; }
      if (u0 > 0 || u1 < e.L) { // a stretch of it, under whatever part of the gable is over that
        const top = (u: number): number => (!peak || peak[1] <= wallTop + 0.05 ? wallTop : u < peak[0] ? wallTop + ((peak[1] - wallTop) * u) / peak[0] : peak[1] - ((peak[1] - wallTop) * (u - peak[0])) / (e.L - peak[0]));
        const cuts = peak && peak[0] > u0 && peak[0] < u1 ? [u0, peak[0], u1] : [u0, u1];
        for (let c = 0; c + 1 < cuts.length; c++) M.upright(ax + e.dx * cuts[c], az + e.dz * cuts[c], ax + e.dx * cuts[c + 1], az + e.dz * cuts[c + 1], from, top(cuts[c]), top(cuts[c + 1]), kind, row, cuts[c] - zero);
      } else if (peak && peak[1] > wallTop + 0.05) {
        const mx = ax + e.dx * peak[0], mz = az + e.dz * peak[0];
        M.upright(ax, az, mx, mz, from, wallTop, peak[1], kind, row, 0);
        M.upright(mx, mz, bx, bz, from, peak[1], wallTop, kind, row, peak[0]);
      } else M.upright(ax, az, bx, bz, from, wallTop, wallTop, kind, row);
    };
    if ((h.fort?.plain || h.fort?.bells) && near) { towerwall(M, h, e, wallTop, footed ? 'over' : ''); continue; }
    if (h.fort?.is === 'body' && near) { hallwall(M, h, e, wallTop, footed ? 'over' : ''); continue; }
    if (h.span && !party) { put(BLANK, 0, h.foot); arcade(M, h.span.of, e, wallTop); continue; }
    // (where it stands far over the roof next door it is told of as a wall, for the pipes and small windows that such walls have: trimmings-lay.ts, `flank`)
    if (party && near && f[15] < 0.5 && e.L > 4.2 && e.beside > -1e8 && wallTop - e.beside > 3.4) { const at = Math.min(e.ga, e.gb); M.row(e.L, storeys(k, f, at, wallTop, crown, h.floors), 0, SIDE, -1, 0, 0, 0, ax, az, e.dx, e.dz); }
    // (and its carpenter's frame shows there as on any other wall)
    if (party && framed && f[3] === 18 && shape !== 'flat' && e.L > 2 && Math.max(wallTop, peak?.[1] ?? 0) - Math.max(e.beside, h.ground) > 2) {
      const at = Math.min(e.ga, e.gb), g = storeys(k, f, at, wallTop, crown, h.floors), under = Math.max(0, Math.min(g.floors, Math.ceil((e.beside - g.first) / g.storey - 0.1)));
      timbers(M, e, { ...g, first: g.first + under * g.storey, floors: g.floors - under }, 0, f, rim(peak, wallTop, e.L), peak ? peak[1] : wallTop, h.seed, true, -1, off > 250, h.posts);
    }
    if (h.marble && near) inlaid(M, h, e, Math.max(h.hung ? h.foot : Math.max(e.ga, e.gb) + 0.6, e.beside > -1e8 && !h.hung ? e.beside : -1e9), wallTop, rim(peak, wallTop, e.L), i === west);
    if (party) { if (near) put(BLANK, 0, h.foot); else if (e.beside < wallTop + 0.2 || peak) put(BLANK, 0, e.beside - 0.6); continue; }
    const ground = h.hung ? h.foot : Math.min(Math.max(e.ga, e.gb), Math.min(e.ga, e.gb) + 1.3);
    const nave = f[15] > 2.5 && f[15] < 3.5, g = nave ? tiers(ground, wallTop) : h.fort?.is === 'body' ? floorsOf(h.ground, top - overhang(h)) : storeys(k, f, ground, wallTop, crown, h.floors || (Math.abs(ground - h.ground) < 1.1 ? levels : 0)), street = e.face === FRONT, high = h.eave > TALL, over = e.beside > h.foot + 0.55 * (wallTop - h.foot), punched = f[15] < 0.5;
    // (where the house next door stands farther out it hides an end of this wall: its windows, its shops and their boards share what is left)
    const [seen0, seen1] = e.seen && punched && near ? e.seen : [0, e.L], seenL = seen1 - seen0;
    let n = e.L > 1.5 ? Math.max(1, Math.round(seenL / (nave ? 5.2 : k.bay || 3))) : 0;
    if (over && punched && !street) n = 0;
    else if (e.face === SIDE && punched && near && !high && n) n = ((e.beside > -1e8 && (e.L < 12 || e.beside > h.foot + 0.5 * (wallTop - h.foot))) || (e.gap < 2 && e.L < 12)) && style[5] < 0.6 ? 0 : Math.max(1, Math.round(e.L / ((k.bay || 3) * 1.5)));
    if (i === west) n = beside(e);
    const piers = i !== west && near && !h.marble && !h.gothic && !h.towered ? aisles(h, e, wallTop - h.ground) : 0;
    if (piers) n = 0;
    if (h.marble && (shape === 'dome' || (h.marble.how === 'striped' && i !== west) || (h.marble.how === 'arcaded' && edges.length > 9))) n = 0;
    if ((h.gothic && near) || h.blind || arcaded(h, e)) n = 0;
    if (belfry(h, top)) n = 0; // (a tower has its own lights, cut by `towers`: laid over a nave's windows they stood across them. Rouen)
    const own = street ? k.front : e.face === SIDE ? k.side : k.back;
    const G = h.garage, gu = G && near && Math.abs((G.x - ax) * -e.dz + (G.z - az) * e.dx) < 0.7 && e.dx * G.nz - e.dz * G.nx > 0.9 ? (G.x - ax) * e.dx + (G.z - az) * e.dz : -1;
    const garaged = !!G && gu > G.half && gu < e.L - G.half;
    let low = 0, units = 0, shop = 0, way = -1, dress = own ? own[2] & 31 : 0, mask = 0;
    if (terraces.has(i) && !street && n) dress = k.front[2] & 7;
    if (street && n && near && !garaged) {
      const was = (k.front[0] >> 2) & 3;
      // (what hangs over the ground, the upper part of a great house, has neither door nor shop, or a flight of steps would climb four floors to it)
      if (h.hung || h.fort) low = 0;
      else if (e.shops && e.L > 2.6 && g.first - g.ground > 2.2) { low = 1; units = e.shops; shop = 1 + e.shop; }
      else if (was === LOBBY || (high && f[31] > 4)) low = LOBBY;
      else if (was === GARAGE && e.L > 5.2 && h.garage === undefined) low = GARAGE;
      if (!e.wet && !h.hung && (e.L > 2.4 || !door) && !(door && ONE_DOOR.test(k.family) && h.area < 420)) { way = h.garage ? ((h.garage.x - ax) * e.dx + (h.garage.z - az) * e.dz < e.L / 2 ? 0 : n - 1) : n < 5 ? (style[1] < 0.5 ? 0 : n - 1) : n >> 1; door = true; }
      if (g.floors < 1 && (dress & 7) !== 5) dress &= ~7;
      if (low) dress &= ~8;
      if ((k.front[2] >= 32 || (/^(painted )?tenement$/.test(k.family) && roll(h.seed, 71) < 0.85)) && g.floors >= 3 && g.floors <= 7 && e.L > 4.5) dress += 32 * (1 + (n >> 1));
      const hall = GALLERIES[k.family], deep = hall && roll(h.seed, 67) < hall[2] && !h.hung && !e.wet && g.floors > 0 && g.floors < 5 && e.L > 3 && g.first - g.ground > 2.4 ? (e.room > 1.4 ? Math.min(GALLERIES[k.family][0], e.room - 0.5) : GALLERIES[k.family][1] && e.gap > 4.5 && e.face === FRONT ? 1 : 0) : 0; // (over a narrow walk it hangs from the wall, with no posts in the street)
      if (walk) dress &= 23;
      else if (deep > 0.9) { dress &= 24; gallery(M, e, g, deep, GALLERIES[k.family][1], h.far < 1 && Math.hypot(h.x, h.z) < 170, deep > 1 && roll(h.seed, 61) < 0.55, deep > 1); }
      else if (hall && low === 1 && close && e.room > 1.8 && roll(h.seed, 68) < 0.75) { // a slab of concrete cast with the floor over the shop, against sun and rain, held by nothing
        const out = Math.min(1.3, e.room - 0.6), [cx, cz] = [ax + (e.dx * e.L + e.dz * -out) / 2, az + (e.dz * e.L + e.dx * out) / 2];
        M.box(cx, cz, e.dx, e.dz, e.L / 2 - 0.03, out / 2, g.first - 0.04, g.first + 0.1, TRIM, TRIM, true);
      } else if (close && k.front[3] >= 1 && g.floors >= 1 && e.L > 4.2 && g.first - g.ground > 2.2 && e.room > 2.5) mask = bays(M, e, g, n, way, wallTop);
    } else if (street && !garaged) dress = 0;
    // (a house between two streets has a door on either: seen from the lane behind, a row of twenty windows had no way in. Delft)
    else if (e.face === BACK && n > 1 && near && punched && !h.hung && !h.fort && !e.wet && e.gap > 4.5 && EUROPE.test(h.kit.family) && roll(h.seed, 99) < 0.85) way = roll(h.seed, 100) < 0.5 ? 0 : n - 1;
    const lift = peak && !nave ? peak[1] - wallTop : 0, loft_ = lift > 2.3 && !(line && /^guild/.test(k.family)) ? 16 : 0; // (a guild's gable has windows of its own: orders; and a church has no attic)
    if (garaged) {
      // the garage is a wall of its own, with a door as wide as it and no other; the rest of the front goes on beside it
      const a = gu + G!.a < 1.2 ? 0 : gu + G!.a, b = gu + G!.b > e.L - 1.2 ? e.L : gu + G!.b, part = (u0: number, u1: number, own_: number, door_: number): void => {
        const L = u1 - u0, m = Math.max(1, Math.round(L / (k.bay || 3)));
        put(WALL, M.row(L, g, m, FRONT + 4 * own_, door_ < 0 ? m - 1 : door_ > 0 ? 0 : -1, own_ ? 0 : dress & ~7, 0, 0, ax + e.dx * u0, az + e.dz * u0, e.dx, e.dz), h.foot, u0, u1);
      };
      if (a > 0) part(0, a, 0, -1); // (the door in the bay beside the garage, where the walk from the drive comes to: yards.ts)
      part(a, b, GARAGE, 0);
      if (b < e.L) part(b, e.L, 0, a === 0 ? 1 : 0);
      if (a > 0 || b < e.L) door = true;
    } else if (walk && n) {
      const u0 = before?.deep ?? 0, u1 = e.L - (after?.deep ?? 0), W = u1 - u0, x = ax + e.dz * walk.deep + e.dx * u0, z = az - e.dx * walk.deep + e.dz * u0, level = { ...g, ground: Math.max(g.ground, e.ga, e.gb) + 0.03 }, m = Math.max(1, Math.round((n * W) / e.L)), all = FRONT + 4 * low + 32 * units;
      // the wall at the back of the walk with its shops, and the front over it (door -2: goods.ts and wares.ts leave it alone; -3: signs do)
      M.upright(x, z, x + e.dx * W, z + e.dz * W, h.foot, g.first - 0.1, g.first - 0.1, WALL, M.row(W, { ...level, floors: 0 }, m, all, low === 1 ? -3 : Math.min(m - 1, Math.max(0, way)), 0, 0, shop, x, z, e.dx, e.dz));
      put(WALL, M.row(e.L, low === 1 ? g : { ...g, ground: walk.beam }, n, all, -2, dress, 0, shop, ax, az, e.dx, e.dz), h.foot);
      walkway(M, e, g, walk.deep, walk.beam, units || Math.round(e.L / 4), h.walk!.arched, u0, u1);
    } else if (low === 1 && h.stony && !mask && !line && close && g.first - g.ground < 6) {
      // its shops are behind the arches of the old workshops, and their names on small boards over them
      if (seen0) put(BLANK, 0, h.foot, 0, seen0);
      if (seen1 < e.L) put(BLANK, 0, h.foot, seen1, e.L);
      const least = Math.min(g.first, Math.max(e.ga, e.gb) + 2.6), first = Math.max(least, g.first - 0.1);
      botteghe(M, h, e, seen0, seen1, units, first, wallTop);
      put(WALL, M.row(seenL, { ...g, ground: g.ground }, n, FRONT + 4 + loft_ + 32 * units, -2, dress & 23, 0, shop, ax + e.dx * seen0, az + e.dz * seen0, e.dx, e.dz), first, seen0, seen1);
    } else if (jut[i] && n) {
      const deep = jut[i], [u0, u1] = jetty(M, e, g, deep, h.foot, jut[(i + edges.length - 1) % edges.length], jut[(i + 1) % edges.length], off < 130), W = u1 - u0, x = ax + e.dz * deep + e.dx * u0, z = az - e.dx * deep + e.dz * u0, m = Math.max(1, Math.round((n * W) / e.L));
      // the wall under it has the door and the shops; the one over it only windows
      M.upright(x, z, x + e.dx * W, z + e.dz * W, h.foot, g.first, g.first, WALL, M.row(W, { ...g, first: g.first - 0.22, floors: 0 }, m, FRONT + 4 * low + 32 * units, Math.min(m - 1, way), 0, 0, shop, x, z, e.dx, e.dz));
      put(WALL, M.row(e.L, { ...g, ground: g.first - 0.06 }, n, FRONT + loft_, -2, dress, 0, 0, ax, az, e.dx, e.dz), g.first - 0.02);
    } else if (low === 1 && Math.abs(e.ga - e.gb) > 0.3 && !mask) {
      // on a slope every shop has its own floor, so far down as the street is before it
      // (and a gable over them is one wall again, with the windows of its loft)
      const w = seenL / units, m = Math.max(1, Math.round(n / units)), whole = lift > 2.3 && g.floors > 0 && seenL === e.L;
      for (let q = 0; q < units; q++) {
        const at = (u: number): number => e.ga + ((e.gb - e.ga) * (seen0 + u * w)) / e.L, own_ = Math.min(g.first - 2.4, Math.max(at(q), at(q + 1)));
        if (whole) {
          const [x, z, X, Z] = [ax + e.dx * w * q, az + e.dz * w * q, ax + e.dx * w * (q + 1), az + e.dz * w * (q + 1)];
          M.upright(x, z, X, Z, h.foot, g.first, g.first, WALL, M.row(w, { ...g, ground: own_, first: g.first - 0.02, floors: 0 }, m, FRONT + 4 + 32, -1, 0, 0, shop + q, x, z, e.dx, e.dz));
        } else put(WALL, M.row(w, { ...g, ground: own_ }, m, FRONT + 4 + 32, -1, dress & 23, 0, shop + q, ax + e.dx * (seen0 + w * q), az + e.dz * (seen0 + w * q), e.dx, e.dz), h.foot, seen0 + w * q, seen0 + w * (q + 1));
      }
      if (whole) put(WALL, M.row(e.L, { ...g, ground: g.first - 0.06 }, n, FRONT + (line && /^guild/.test(k.family) ? 0 : 16), -2, dress & 23, 0, 0, ax, az, e.dx, e.dz), g.first);
      if (seen0) put(BLANK, 0, h.foot, 0, seen0);
      if (seen1 < e.L) put(BLANK, 0, h.foot, seen1, e.L);
    } else if (seenL < e.L && !line && !mask) {
      put(WALL, M.row(seenL, g, n, e.face + 4 * low + loft_ + 32 * units, way, dress, 0, shop, ax + e.dx * seen0, az + e.dz * seen0, e.dx, e.dz), h.foot, seen0, seen1);
      if (seen0) put(BLANK, 0, h.foot, 0, seen0);
      if (seen1 < e.L) put(BLANK, 0, h.foot, seen1, e.L);
    } else {
      const row = M.row(e.L, g, n, e.face + 4 * low + loft_ + 32 * units, way, dress, mask, shop, ax, az, e.dx, e.dz);
      put(WALL, row, h.foot);
    }
    if (!near) continue;
    // ---- what stands out from it
    if (h.gothic) dressed(M, h, i, wallTop, rim(peak, wallTop, e.L), i === west);
    if (i === west) for (const u of h.gothic && e.L > 26 ? [0.18, 0.5, 0.82] : [0.5]) churchfront(M, h, i, rim(peak, wallTop, e.L), u);
    if (piers) aisle(M, h, e, piers, wallTop - h.ground);
    if (line) crowned(M, e, ends!, line, peak!, wallTop, off < 200 && ((k.family === 'canal house' && style[5] < 0.85) || (k.family === 'dutch town house' && style[5] < 0.1)), /^guild/.test(k.family));
    // (where a Dutch front has no gable it ends in a white frieze and a deep wooden cornice with the gutter in it)
    if (street && !line && !peak && !h.hung && GABLED.test(k.family) && e.L > 2.4 && off < 260) {
      const p: Pt = [ax, az], q: Pt = [ax + e.dx * e.L, az + e.dz * e.L];
      M.ledge(p, q, wallTop - 0.62, wallTop - 0.54, 0.1); M.ledge(p, q, wallTop - 0.54, wallTop - 0.2, 0.05); M.ledge(p, q, wallTop - 0.2, wallTop - 0.08, 0.26); M.ledge(p, q, wallTop - 0.08, wallTop + 0.08, 0.36);
    }
    // (its windows as the wall before it has them: on a slope each shop's stretch has its own, and a wall under a gable or beside a mask is laid out over all its length.
    // Pillars stood in the middle of the windows on the Grand-Place)
    const sloped = low === 1 && Math.abs(e.ga - e.gb) > 0.3 && !mask && !walk && !jut[i], whole_ = sloped ? lift > 2.3 && g.floors > 0 && seenL === e.L : !!(walk || jut[i] || line || mask), across = sloped && !whole_ ? units * Math.max(1, Math.round(n / units)) : n;
    if (street && n && /^guild house/.test(k.family) && !h.hung && g.floors > 0) orders(M, e, whole_ ? 0 : seen0, whole_ ? e.L : seenL, g, across, f[20], wallTop, line ? [peak![0], Math.max(...line.map((q) => q[1])) + (ends === 'neck' || ends === 'tier' ? 0.6 : 0.42)] : null, h.seed, [f[22], f[21]]);
    if (street && n && /^guild house/.test(k.family) && !h.hung && g.floors > 0 && !line && !lift && e.L > 24) fronton(M, e, wallTop, h.seed);
    // (two old houses of three there end in a balustrade, not in a bare edge. Buenos Aires)
    if (street && n && k.family === 'river plate house' && !peak && !h.hung && !h.span && e.beside < wallTop + 0.3 && e.L > 3.5 && off < 260 && g.floors < 4 && roll(h.seed, 210) < 0.66) balustrade(M, e, 0, e.L, n, wallTop, h.seed, off < 85);
    if (street && n && HAVELI.test(k.family) && !h.hung && !e.wet && !walk && e.L > 2.2 && off < 420) haveli(M, e, seen0, seenL, g, n, f[20], f[21], f[22], wallTop, low === 1, e.gap > 6 ? Math.max(e.room, 1.05) : e.room, h.seed, off);
    if (street && n && close && !nave && !h.hung && !e.wet && !mask && !high && !walk && e.L > 2.6) {
      const [some, all] = PORCH[k.family] ?? [0, 0], G0 = garaged ? gu + G!.a : 0, G1 = garaged ? gu + G!.b : 0, left = !garaged || G0 > 2.6, u0 = left ? 0 : G1, u1 = garaged && left ? G0 : e.L, m = garaged ? Math.max(1, Math.round((u1 - u0) / (k.bay || 3))) : n;
// (on lawns yards.ts has said which houses have one, for the beds and the walk to the door begin where it ends: on the wall with the door)
      const told = h.garage?.front ? h.garage : null, px = told ? told.x + told.nz * told.door! - told.nx * (told.back ?? 0) - ax : 0, pz = told ? told.z - told.nx * told.door! - told.nz * (told.back ?? 0) - az : 0, along = px * e.dx + pz * e.dz, own = !told || (!!told.porch && Math.abs(pz * e.dx - px * e.dz) < 0.4 && along > 0 && along < e.L);
      if (low !== 1 && low !== GARAGE && low !== LOBBY && u1 - u0 > 2.6 && own && (told || roll(h.seed, 63) < some)) porch(M, e, g, u0, u1, garaged ? (left ? m - 1 : 0) : way, m, h.foot, wallTop, told ? told.porch === 2 : roll(h.seed, 65) < all, h.seed, off < 130);
      if (SKIRT[k.family] && g.floors > 0 && !garaged) skirt(M, e, g);
    }
    if (framed && !nave && !garaged && f[3] === 18 && shape !== 'flat' && !line && (off < 130 || street || peak)) timbers(M, e, g, n, f, rim(peak, wallTop, e.L), peak ? peak[1] : wallTop, h.seed, low === 1 || jut.some((q) => q > 0), low ? -1 : way, off > (street || peak ? 250 : 130), h.posts);
    const a: Pt = [ax, az], b: Pt = [bx, bz];
    if (shape === 'flat' && flat && out > 0.02 && e.L > 1 && (street || (e.face === SIDE && style[4] < 0.25 && !over)) && h.far < 1) {
      if (out > 0.3 && Math.hypot(h.x, h.z) < 260) {
        for (const [s, t, o] of [[0, 0.1, 0.14], [0.15, 0.55, 0.07], [0.55, 0.6, 0.26], [0.6, 0.66, 0.4], [0.66, 0.86, 0.86]]) M.ledge(a, b, wallTop - tall * (1 - s), wallTop - tall * (1 - t), out * o);
        M.ledge(a, b, wallTop - tall * 0.14, wallTop + 0.04, out, 0.3);
      } else M.ledge(a, b, wallTop - tall * (out > 0.3 ? 0.4 : 1), wallTop + 0.04, out, 0.3);
    }
    if (close && street && !nave && f[29] >= 0.7 && f[29] < 1.5 && g.floors >= 2 && e.L > 2) M.ledge(a, b, g.first - 0.22, g.first, 0.16);
  }
  if (h.hung && h.foot > h.base + 2) M.level(rings, h.foot, TRIM, false);

  // ---- the roof
  let peak = top;
  if (roof) { peak = roof.lay(M); if (h.gothic?.tiled) zigzag(M, h, top, peak); if (close && GABLETS[k.family]) gablets(M, h, roof, top); if (near && (k.family === 'cape cod house' || h.dormers)) dormers(M, h, roof, top); }
  else if (shape === 'dome' && h.use === 'church' && h.area > 12) peak = vault(M, h, top, !!h.clay);
  else if (shape === 'pyramidal' || shape === 'dome' || shape === 'onion') peak = round(M, h, shape, top);
  else if (shape === 'skillion') peak = lean(M, h, top);
  else {
    M.level(rings, top + (near && upstand > 0.25 ? 0 : upstand));
    if (near && upstand > 0.25) for (const r of rings) {
      const q = offset(r, () => -0.24), n = r.length / 2, y = top + upstand;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, [px, pz, rx, rz, Px, Pz, Rx, Rz] = [r[i * 2], r[i * 2 + 1], r[j * 2], r[j * 2 + 1], q[i * 2], q[i * 2 + 1], q[j * 2], q[j * 2 + 1]];
        if (Math.hypot(rx - px, rz - pz) < 0.3 || (rx - px) * (Rx - Px) + (rz - pz) * (Rz - Pz) <= 0) continue;
        M.flat4([[px, y, pz], [rx, y, rz], [Rx, y, Rz], [Px, y, Pz]], 0, 1, 0, TRIM);
        M.upright(Rx, Rz, Px, Pz, top, y, y, BLANK);
      }
    }
  }
  if (h.capitol) porticoed(M, h, h.capitol, top);
  if (h.light) beacon(M, h, h.light, top);
  if (h.ward) rampart(M, h);
  if (h.venice) walks(M, h, h.venice);
  if (h.fort) peak = embattled(M, h, h.fort, top);
  if (near) {
    if (!h.fort) above(M, h, shape, top, upstand, sk, roof);
    if (!h.fort && (h.use === 'church' || h.use === 'mosque')) towers(M, h, shape, top, peak);
  }
  // the table says where the wall ends: at a gable, at its peak
  f[33] = roof?.peak.size ? Math.max(...[...roof.peak.values()].map((p) => p[1])) : top;
  f[37] = shape === 'flat' ? 1 : 0;
  if (h.lean) leaned(M, h, from);
  const stands = M.end(f, h.base, f[33]);
  if (h.fort && near) adorned(M, h, f, top, h.fort);
  if (!footed) return stands;
  // (its foot is of another stone, and a house here is of one: so it is a house of its own)
  const q = Float32Array.from(f), told = h.fort?.hall?.foot, low = told ? h.ground + told.to : floorsOf(h.ground, top - overhang(h)).first;
  for (const [i, v] of (told?.wall ?? [0.56, 0.505, 0.42]).entries()) { q[i] = q[44 + i] = v; q[8 + i] = v * 1.12; q[16 + i] = 0.045; }
  const rock = told && !h.fort?.hall?.smooth ? h.fort?.rock : undefined; // (Siena's is of sawn travertine)
  q[3] = rock ? 24 : 19; for (const i of [0, 1, 2, 3]) q[56 + i] = rock?.[i] ?? 0;
  q[33] = low; q[48] = 0.3;
  M.begin();
  for (const e of edges) if (h.fort?.plain) towerwall(M, h, e, low, 'foot'); else hallwall(M, h, e, top + upstand, 'foot');
  return M.end(q, h.base, low);
}

/** How high a wall is along it, with the gable it ends in. */
function rim(peak: [number, number] | null | undefined, top: number, L: number): (u: number) => number {
  return (u) => (!peak || peak[1] <= top + 0.05 ? top : u < peak[0] ? top + ((peak[1] - top) * u) / peak[0] : peak[1] - ((peak[1] - top) * (u - peak[0])) / (L - peak[0]));
}

// ------------------------------------------------------------------------------------------------------------ slopes

interface Slopes extends Roofed { /** what the gables on its fronts end in */ ends: Map<number, NonNullable<ReturnType<typeof gable>>>; lift(i: number): number; lay(M: Mesh): number; /** how steep it is, and how deep the slope over an edge runs back at a spot along it before it meets another */ steep: number; back(i: number, u: number): number; /** how high the roof is at a spot, near enough */ at(x: number, z: number): number }

/** Carpenters' towns turn their gables to the street, also where the house is broader than it is deep: left to the outline alone, half of Rothenburg's Herrngasse showed
 *  the street an eave. How many do, by the kind of house. */
const FRONTED: [RegExp, number][] = [[/^guild house/, 1], [/^franconian/, 0.9], [/^(flemish|canal|dutch town) house/, 0.55], [/^half timbered/, 0.55], [/^alsatian/, 0.4]];

/** The skeleton of a house of four walls whose ridge runs from the street to the yard; null where it is none. */
function fronted(h: House): Skeleton | null {
  const { edges } = h, usual = FRONTED.find(([k]) => k.test(h.kit.family))?.[1] ?? 0, share = usual && (h.fronted ?? usual);
  if (edges.length !== 4 || h.rings.length !== 1 || h.far > 1 || h.hung || /^(church|temple|mosque|civic|shed)$/.test(h.use) || roll(h.seed, 52) > share) return null;
  const i = edges.reduce((a, e, j) => (e.face === FRONT && (a < 0 || e.L > edges[a].L) ? j : a), -1);
  if (i < 0) return null;
  const f = edges[i], l = edges[(i + 3) % 4], r = edges[(i + 1) % 4], b = edges[(i + 2) % 4], depth = Math.min(l.L, r.L);
  if (f.L < 4.5 || f.L > 15.5 || depth < 0.45 * f.L || f.dx * b.dx + f.dz * b.dz > -0.95) return null;
  // where the slopes beside a wall meet over it, and how far in from the eaves that is
  const tip = (e: Edge, p: Edge, q: Edge): [number, number, number] | null => {
    const sp = p.dz * e.dx - p.dx * e.dz, sq = e.dz * q.dx - e.dx * q.dz, t = (e.L * sq) / (sp + sq);
    return sp > 0.85 && sq > 0.85 ? [e.x + e.dx * t, e.z + e.dz * t, t * sp] : null;
  };
  const A = tip(f, l, r), B = tip(b, r, l);
  if (!A || !B) return null;
  const at = (t: number): number[] => A.map((a, j) => a + (B[j] - a) * t), nodes = edges.flatMap((e) => [e.x, e.z, 0]), faces: number[][] = [[], [], [], []];
  nodes.push(...at(0.25), ...at(0.75));
  faces[i] = [4]; faces[(i + 2) % 4] = [5]; faces[(i + 1) % 4] = [5, 4]; faces[(i + 3) % 4] = [4, 5];
  return { nodes, faces, left: [] };
}

/** whose back walls stand on lanes as often as on yards */
/** A family's own house has one front door, however many walls look at the street. Naperville had two. */
const ONE_DOOR = /^(suburb (house|brick)|us house|ranch|cape cod house|new england house|craftsman|prairie brick|split level)/;
const EUROPE = /^(dutch town|flemish|canal|french town|burgundian town|old french|half timbered|brussels|franconian|alsatian|sienese|luccan|florentine)/;
/** Whose gables are one narrow house wide: what is broader ends in a straight cornice there. */
const GABLED = /^(canal|dutch town) house$/;
/** The planes over a skeleton: hips where nothing else is said, gables on the edges that suit one. */
function slopes(h: House, sk: Skeleton, shape: RoofShape, top: number, k: KitHouse): Slopes {
  const { edges } = h, N = sk.nodes, n = edges.length, near = h.far < 2;
  let deep = 0;
  for (let i = 2; i < N.length; i += 3) deep = Math.max(deep, N[i]);
  const pitch = shape === 'mansard' ? 2.6 : Math.min((k.pitch > 0.05 ? k.pitch : 0.42) * (0.92 + 0.16 * roll(h.seed, 31)), (h.rise || 7) / Math.max(deep, 0.5));
  const steep = h.rise && shape !== 'mansard' ? Math.min(1.8, h.rise / Math.max(deep, 0.5)) : /^(church|temple|mosque|civic|shed)$/.test(h.use) ? pitch : Math.min(pitch, (h.most ?? Math.min(1.7 * Math.max(h.eave - h.ground, 2.2) /* (nor is a roof twice as tall as the wall it lies on. Troyes) */, pitch > 0.9 ? (deep > 8.5 ? 5.2 /* (a block as broad as a palace under one point looked a mountain at the end of the street. Dijon) */ : 7.5) : 4.4)) / Math.max(deep, 0.5));
  // (what is broad has no roof as high as itself: a hall of shops lies under a low one, and shows the street an eave and not one gable over them all)
  const hall = !/^(church|temple|mosque|civic|shed)$/.test(h.use);
  const next: number[] = [], prev: number[] = [];
  let o = 0;
  for (const r of h.rings) { const m = r.length / 2; for (let i = 0; i < m; i++) { next[o + i] = o + (i + 1) % m; prev[o + (i + 1) % m] = o + i; } o += m; }
  // (no roof hangs farther over than 1.1 m, nor so low that somebody on the ground under it would have to stoop: in Wengen one came down to a walker's head)
  const clear = (e: Edge): number => Math.max(0.15, (top - Math.max(e.ga, e.gb) - 2.5) / steep);
  const eaves = near && shape !== 'mansard' ? Math.min(Math.max(k.eaves, 0), /^(half timbered|alsatian|franconian)/.test(k.family) ? 0.3 /* (a hand of tile past the wall: with the overhang of the floors counted in, the gables of Rothenburg had the eaves of chalets) */ : 1.1) : 0, ends = new Map<number, NonNullable<ReturnType<typeof gable>>>(), air = (e: Edge): number => (h.hung ? e.room : e.beside > -1e8 ? 0 : Math.max(e.room, e.gap * 0.42)) /* (what hangs over up there is in nobody's way: only the house across the lane sets it a limit. Florence had no eaves at all where people walk from wall to wall) */, over = (i: number): number => (ends.has(i) ? 0 : edges[i].beside > top - 2.2 || air(edges[i]) < 0.6 ? (near && peak.has(i) && edges[i].beside < top - 0.35 ? Math.min(0.09, eaves) : 0) /* (a gable over a lower roof next door still has its edge) */ : Math.min(eaves, air(edges[i]) - 0.25, peak.has(i) ? Infinity : clear(edges[i])));
  // gables: an edge whose slope runs up to a single point can stand up straight to it instead
  const peak = new Map<number, [number, number]>(), apex = new Map<number, [number, number, number, number, number]>();
  if (shape === 'gabled') {
    const fit: [number, number][] = [], ring0 = h.rings[0].length / 2;
    for (let i = 0; i < ring0; i++) {
      const e = edges[i], a = edges[prev[i]], b = edges[next[i]], face = sk.faces[i];
      if (hall && (e.L > (GABLED.test(k.family) ? 8.2 : 15) || h.eaved) && e.face === FRONT) continue;
      if (e.L < 2 || a.dx * e.dz - a.dz * e.dx < 0.85 || e.dx * b.dz - e.dz * b.dx < 0.85) { if (!(a.dx * e.dz - a.dz * e.dx < -0.85 && e.dx * b.dz - e.dz * b.dx < -0.85) || e.L < 2) continue; }
      const c = face[face.length >> 1], t = (N[c * 3] - e.x) * e.dx + (N[c * 3 + 1] - e.z) * e.dz;
      // a square's four slopes nearly meet; its slope is a gable's if its own top is short
      const wide = face.length < 2 ? 0 : Math.hypot(N[face[0] * 3] - N[face[face.length - 1] * 3], N[face[0] * 3 + 1] - N[face[face.length - 1] * 3 + 1]);
      if (face.length > 3 || wide > 0.12 * e.L || Math.abs(t / e.L - 0.5) > 0.2) continue;
      fit.push([e.L * (e.beside > top - 2.2 ? 0.45 : 1) * (e.L < edges[prev[i]].L && e.L < edges[next[i]].L ? 0.8 : 1.25), i]);
    }
    for (const [, i] of fit.sort((a, b) => a[0] - b[0])) {
      if (peak.has(prev[i]) || peak.has(next[i])) continue;
      const e = edges[i], face = sk.faces[i], c = face[face.length >> 1], ep = edges[prev[i]], eq = edges[next[i]];
      // (its tip is where the two slopes beside it meet over this wall. Straight out from the point where the ridge ended, one of them rose past the other where the
      // walls are not quite square, half a metre in Colmar, with the sky between them)
      const sp = ep.dz * e.dx - ep.dx * e.dz, sq = e.dz * eq.dx - e.dx * eq.dz, fair = sp > 0.8 && sq > 0.8, t = fair ? (e.L * sq) / (sp + sq) : (N[c * 3] - e.x) * e.dx + (N[c * 3 + 1] - e.z) * e.dz, d = fair ? t * sp : N[c * 3 + 2];
      const ax = e.x + e.dx * t, az = e.z + e.dz * t, rx = ax - N[c * 3], rz = az - N[c * 3 + 1], out = rx * -e.dz + rz * e.dx;
      peak.set(i, [t, top + steep * d]);
      apex.set(i, [ax, az, d, ...(fair && out > 0.3 && Math.hypot(rx, rz) < 1.12 * out ? [rx / out, rz / out] : [-e.dz, e.dx]) as [number, number]]);
      const up = near && !h.hung && (e.face === FRONT || e.gap > 7) && e.beside < top - 2.2 ? gable(k.family, e.L, peak.get(i)!, top, h.ground, h.seed, Math.floor((e.x * e.dx + e.z * e.dz) / Math.max(5, e.L))) : null;
      if (up) ends.set(i, up);
    }
  }
  const lift = (): number => 0;
  const at = (x: number, z: number): number => {
    let d = Infinity;
    for (let i = 0; i < n; i++) { if (peak.has(i)) continue; const e = edges[i], s = Math.min(e.L, Math.max(0, (x - e.x) * e.dx + (z - e.z) * e.dz)); d = Math.min(d, Math.hypot(x - e.x - e.dx * s, z - e.z - e.dz * s)); }
    return top + steep * Math.min(d, deep);
  };
  const lay = (M: Mesh): number => {
    let high = top;
    // (what hangs out far is borne by rafters: a sheet of paper stood in the sky over Wengen's street)
    const thick = Math.max(k.thick, eaves > 0.6 ? (h.eaved ? 0.11 : 0.22) : 0.06), edge = thick < 0.12 ? PITCHED : TRIM;
    for (let i = 0; i < n; i++) {
      if (peak.has(i)) continue;
      const e = edges[i], a = steep * e.dz, b = -steep * e.dx, c = top - a * e.x - b * e.z, oi = over(i), p = prev[i], q = next[i], ring: number[] = [];
      const add = (x: number, z: number): void => { const m = ring.length; if (!m || Math.hypot(ring[m - 2] - x, ring[m - 1] - z) > 0.02) ring.push(x, z); };
      const nx = -e.dz, nz = e.dx, ex = e.x + e.dx * e.L, ez = e.z + e.dz * e.L;
      /** the corner of the eaves at one end, given how the neighbour edge runs and hangs over */
      const past = (x: number, z: number, m: Edge, om: number): [number, number] => {
        const mx = -m.dz, mz = m.dx, det = nx * mz - nz * mx;
        if (Math.abs(det) < 0.15) return [x + nx * oi, z + nz * oi];
        // (at a keen corner the two edges meet far out, and what hung there stood in the sky like a blade)
        const px = (oi * mz - om * nz) / det, pz = (om * nx - oi * mx) / det, s = Math.min(1, (1.5 * Math.max(oi, om)) / (Math.hypot(px, pz) || 1));
        return [x + px * s, z + pz * s];
      };
      const A = past(e.x, e.z, edges[p], over(p)), B = past(ex, ez, edges[q], over(q));
      const face = sk.faces[i], G = apex.get(q), H = apex.get(p), eq = edges[q], ep = edges[p];
      // (past a gable the edge of the roof runs straight from its eaves to its ridge; by way of the wall's corner it had a black notch in it. Wengen)
      if (!(H && over(p) > 0)) add(e.x, e.z);
      if (oi > 0 || over(p) > 0) add(A[0], A[1]);
      if (oi > 0 || over(q) > 0) add(B[0], B[1]);
      if (!(G && over(q) > 0)) add(ex, ez);
      // (the ridge runs on out over the wall the way it came)
      const verge = (g: readonly number[], o_: number): [number, number] => [g[0] + g[3] * o_, g[1] + g[4] * o_];
      const V = G && verge(G, over(q)), W = H && verge(H, over(p));
      if (V) add(V[0], V[1]);
      for (const j of face) { if ((G || H) && face.length === 1 && G && H) break; add(N[j * 3], N[j * 3 + 1]); high = Math.max(high, top + steep * N[j * 3 + 2]); }
      if (W) add(W[0], W[1]);
      for (const g of [G, H]) if (g) high = Math.max(high, top + steep * g[2]);
      if (ring.length < 6) continue;
      M.slope(ring, a, b, c);
      if (h.far > 1) continue;
      // the board along the edge, and the boards under it
      const y = (x: number, z: number): number => a * x + b * z + c;
      if (oi > 0) {
        const ya = y(A[0], A[1]), yb = y(B[0], B[1]);
        M.upright(A[0], A[1], B[0], B[1], ya - thick, ya + 0.01, yb + 0.01, edge, 0, 80, yb - thick);
        if (h.far < 1) M.flat4([[e.x, top - 0.1, e.z], [ex, top - 0.1, ez], [B[0], yb - thick, B[1]], [A[0], ya - thick, A[1]]], 0, -1, 0, k.eaves > 0.6 ? TIMBER : TRIM);
        // (the rafters that bear it, two hands apart from each other, stop short of its edge. Florence, Lucca)
        if (h.far < 1 && k.eaves > 0.6 && oi > 0.45 && e.L > 1 && Math.hypot(h.x, h.z) < 170) {
          const m = Math.max(1, Math.round(e.L / 0.58)), r1 = oi * 0.86, fall = (ya - thick - (top - 0.1)) / oi;
          for (let j = 0; j < m; j++) {
            const u = ((j + 0.5) * e.L) / m, q = (v: number, o: number, y_: number): [number, number, number] => [e.x + e.dx * v + nx * o, y_, e.z + e.dz * v + nz * o], y0 = top - 0.1, y1 = y0 + fall * r1, w = 0.05, d = 0.14;
            M.flat4([q(u - w, 0, y0 - d), q(u + w, 0, y0 - d), q(u + w, r1, y1 - d), q(u - w, r1, y1 - d)], 0, -1, 0, TIMBER);
            M.flat4([q(u - w, 0, y0 - d), q(u - w, r1, y1 - d), q(u - w, r1, y1), q(u - w, 0, y0)], -e.dx, 0, -e.dz, TIMBER);
            M.flat4([q(u + w, r1, y1 - d), q(u + w, 0, y0 - d), q(u + w, 0, y0), q(u + w, r1, y1)], e.dx, 0, e.dz, TIMBER);
            M.flat4([q(u - w, r1, y1 - d), q(u + w, r1, y1 - d), q(u + w, r1, y1), q(u - w, r1, y1)], nx, 0, nz, TIMBER);
          }
        }
        // and its end, where nothing hangs over beside it, is closed by a board
        if (h.far < 1 && !H && !(over(p) > 0)) M.upright(e.x, e.z, A[0], A[1], top - 0.1, top + 0.01, ya + 0.01, edge, 0, 80, ya - thick);
        if (h.far < 1 && !G && !(over(q) > 0)) M.upright(B[0], B[1], ex, ez, yb - thick, yb + 0.01, top + 0.01, edge, 0, 80, top - 0.1);
        if (h.guttered && Math.abs(ya - yb) < 0.08 && e.L > 1.2) {
          const foot = Math.min(ya, yb) - 0.115;
          M.ledge(A, B, foot, foot + 0.115, 0.12);
          // down from it: slanting back to the wall under the eaves, then along the corner, with a shoe that throws the water off
          if (e.face === FRONT && e.L > 4) for (const [u, on, floor] of [[0.16, edges[p].face !== FRONT || e.L > 6, e.ga], [e.L - 0.16, edges[q].face !== FRONT || e.L > 6, e.gb]] as const) {
            if (!on) continue;
            const at = (v: number, o: number): Pt => [e.x + e.dx * v + nx * o, e.z + e.dz * v + nz * o], w = 0.04, d = 0.06, bend = Math.min(foot, top) - 0.32 - oi * 0.35;
            if (bend - floor < 1.2) continue;
            const [l0, r0, l1, r1] = [at(u - w, oi + 0.07), at(u + w, oi + 0.07), at(u - w, d), at(u + w, d)], up = foot + 0.02;
            M.flat4([[l1[0], bend, l1[1]], [r1[0], bend, r1[1]], [r0[0], up, r0[1]], [l0[0], up, l0[1]]], nx * 0.7, -0.7, nz * 0.7, TRIM);
            for (const [v, s_] of [[u - w, -1], [u + w, 1]] as const) { const a0 = at(v, oi + 0.07), a1 = at(v, oi), b0 = at(v, d), b1 = at(v, 0); const four: [number, number, number][] = [[b1[0], bend + 0.05, b1[1]], [b0[0], bend, b0[1]], [a0[0], up, a0[1]], [a1[0], up, a1[1]]]; M.flat4(s_ < 0 ? four : four.reverse(), e.dx * s_, 0, e.dz * s_, TRIM); }
            M.ledge(at(u - w, 0), at(u + w, 0), floor + 0.14, bend + 0.03, d);
            M.ledge(at(u - w, 0), at(u + w, 0), floor + 0.06, floor + 0.15, 0.26);
          }
        }
      }
      const rake = (g: [number, number], s: [number, number], m: Edge, o_: number, left: boolean): void => {
        if (o_ <= 0) return;
        const ys = y(s[0], s[1]), yg = y(g[0], g[1]), [P, Q, yp, yq] = left ? [g, s, yg, ys] : [s, g, ys, yg];
        M.upright(P[0], P[1], Q[0], Q[1], yp - thick, yp + 0.01, yq + 0.01, edge, 0, 80, yq - thick);
        if (h.far < 1) { const ix = m.dz * o_, iz = -m.dx * o_; M.flat4([[P[0] + ix, yp - thick, P[1] + iz], [Q[0] + ix, yq - thick, Q[1] + iz], [Q[0], yq - thick, Q[1]], [P[0], yp - thick, P[1]]], 0, -1, 0, k.eaves > 0.6 ? TIMBER : TRIM); }
      };
      if (V) rake(V, B, eq, over(q), false);
      if (W) rake(W, A, ep, over(p), true);
    }
    // (where a gable's slope had a short edge of its own at the top, that piece of roof still wants closing)
    for (const [i, g] of apex) {
      const face = sk.faces[i], o_ = over(i), A: V3 = [g[0] + g[3] * o_, top + steep * g[2], g[1] + g[4] * o_], at = (j: number): V3 => [N[j * 3], top + steep * N[j * 3 + 2], N[j * 3 + 1]];
      for (let j = 0; j + 1 < face.length; j++) {
        const b = at(face[j]), c = at(face[j + 1]), det = (b[0] - A[0]) * (c[2] - A[2]) - (c[0] - A[0]) * (b[2] - A[2]);
        if (Math.abs(det) < 0.01) continue;
        const fx = ((b[1] - A[1]) * (c[2] - A[2]) - (c[1] - A[1]) * (b[2] - A[2])) / det, fz = ((b[0] - A[0]) * (c[1] - A[1]) - (c[0] - A[0]) * (b[1] - A[1])) / det;
        if (Math.hypot(fx, fz) < 3) M.slope([A[0], A[2], b[0], b[2], c[0], c[2]], fx, fz, A[1] - fx * A[0] - fz * A[2]);
      }
    }
    if (sk.left.length) {
      const y = top + steep * N[sk.left[0][0] * 3 + 2], rings = sk.left.map((r) => r.flatMap((j) => [N[j * 3], N[j * 3 + 1]])).map((r) => ({ r, a: r.reduce((s, _, i) => (i % 2 ? s : s + r[i] * r[(i + 3) % r.length] - r[(i + 2) % r.length] * r[i + 1]), 0) }));
      for (const { r, a } of rings) if (a < 0) M.level([r, ...rings.filter((q) => q.a > 0 && inside(r, q.r[0], q.r[1])).map((q) => q.r)], y, LEVEL);
      high = y;
    }
    return high;
  };
  const back = (i: number, u: number): number => {
    let d = 0;
    for (const j of sk.faces[i]) d = Math.max(d, N[j * 3 + 2]);
    return Math.min(d, peak.has(prev[i]) ? Infinity : u, peak.has(next[i]) ? Infinity : edges[i].L - u);
  };
  return { peak, over, ends, lift, lay, at, steep, back };
}

export function inside(p: ArrayLike<number>, x: number, z: number): boolean {
  let yes = false;
  for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) yes = !yes;
  return yes;
}

/** Domes, onions and spires: the outline drawn together toward its middle as it rises. */
function round(M: Mesh, h: House, shape: RoofShape, top: number): number {
  const p = h.rings[0], n = p.length / 2, far = Math.sqrt(h.area / Math.PI), rise = h.rise || (shape === 'pyramidal' ? far * 0.9 : shape === 'onion' ? far * 2.2 : far);
  const line: Pt[] = shape === 'pyramidal' ? [[1, 0], [0, 1]] : shape === 'onion' ? [[0.9, 0], [1.12, 0.14], [1.16, 0.28], [1, 0.45], [0.62, 0.62], [0.28, 0.76], [0.1, 0.9], [0, 1]]
    : (h.far ? [0, 0.3, 0.6, 0.85, 1] : [0, 0.14, 0.28, 0.42, 0.56, 0.7, 0.84, 1]).map((t) => [Math.cos((t * Math.PI) / 2), Math.sin((t * Math.PI) / 2)] as Pt);
  // round enough to be turned on a wheel: smooth all round
  const even = n > 7 && p.every((_, i) => i % 2 === 1 || Math.abs(Math.hypot(p[i] - h.x, p[i + 1] - h.z) / far - 1) < 0.16);
  if (shape !== 'pyramidal') M.level(h.rings, top);
  if (even && shape !== 'pyramidal') { M.turned(h.x, h.z, line.map(([r, y]) => [r * far, top + y * rise] as Pt), h.far ? 12 : 24, SHEET); return top + rise; }
  for (let s = 0; s + 1 < line.length; s++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, at = (q: number, [r, y]: Pt): [number, number, number] => [h.x + (p[q * 2] - h.x) * r, top + y * rise, h.z + (p[q * 2 + 1] - h.z) * r];
    const a = at(i, line[s]), b = at(j, line[s]), c = at(j, line[s + 1]), d = at(i, line[s + 1]), ux = b[0] - a[0], uz = b[2] - a[2], vx = d[0] - a[0] || c[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = -uz * vy, ny = uz * vx - ux * vz, nz = ux * vy;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    if (ny < 0 && shape === 'pyramidal') { nx = -nx; ny = -ny; nz = -nz; }
    const L = Math.hypot(ux, uz), kind = shape === 'pyramidal' ? PITCHED : SHEET, o = M.corner(a[0], a[1], a[2], nx, ny, nz, 80, 80 + rise * 1.2, kind, 0);
    M.corner(b[0], b[1], b[2], nx, ny, nz, 80 + L, 80 + rise * 1.2, kind, 0);
    M.corner(c[0], c[1], c[2], nx, ny, nz, 80 + L / 2, 80, kind, 0);
    if (line[s + 1][0] > 0) { M.corner(d[0], d[1], d[2], nx, ny, nz, 80, 80, kind, 0); M.quad(o); } else M.tri(o, o + 1, o + 2);
  }
  return top + rise;
}

/** One slope over it all, down toward the street, on walls that go up to it. */
function lean(M: Mesh, h: House, top: number): number {
  const p = h.rings[0], [dx, dz] = h.way, nx = -dz, nz = dx;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < p.length; i += 2) { const t = p[i] * nx + p[i + 1] * nz; lo = Math.min(lo, t); hi = Math.max(hi, t); }
  const s = Math.min(0.35, (h.rise || 0.18 * (hi - lo)) / Math.max(hi - lo, 0.5)), a = -s * nx, b = -s * nz, c = top + s * hi;
  M.slope(p, a, b, c);
  const n = p.length / 2;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, y = (q: number) => a * p[q * 2] + b * p[q * 2 + 1] + c; if (Math.max(y(i), y(j)) > top + 0.02) M.upright(p[i * 2], p[i * 2 + 1], p[j * 2], p[j * 2 + 1], top - 0.02, y(i), y(j), BLANK, 0, 0); }
  return top + s * (hi - lo);
}

// ------------------------------------------------------------------------------------------------------------ on the walls and on the roof

/** Balconies as wide as the front on every floor, one over another. */
function gallery(M: Mesh, e: Edge, g: Grid, deep: number, iron: boolean, close: boolean, over: boolean, posted: boolean): void {
  const nx = -e.dz, nz = e.dx, L = e.L, at = (u: number, o: number): Pt => [e.x + e.dx * u + nx * o, e.z + e.dz * u + nz * o], posts = Math.max(1, Math.round(L / (iron ? 2.7 : 3.6))), kind = iron ? IRON : TRIM, thick = iron ? 0.12 : 0.2, eave = g.first + g.floors * g.storey - 0.35;
  const [mx, mz] = at(L / 2, deep / 2), lines: [Pt, Pt][] = [[at(0.03, deep - 0.05), at(L - 0.03, deep - 0.05)], [at(0.05, 0), at(0.05, deep - 0.05)], [at(L - 0.05, deep - 0.05), at(L - 0.05, 0)]];
  for (let f = 0; f < g.floors; f++) {
    const y = g.first + f * g.storey, up = f + 1 < g.floors ? y + g.storey - thick : over ? eave : 0;
    M.box(mx, mz, e.dx, e.dz, L / 2 - 0.02, deep / 2, y - thick, y, iron ? TIMBER : TRIM, iron ? TIMBER : TRIM, true);
    for (const [a, b] of lines) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, p = (t: number): Pt => [a[0] + ux * t, a[1] + uz * t], [cx, cz] = p(l / 2);
      M.box(cx, cz, ux, uz, l / 2, iron ? 0.022 : 0.06, y + (iron ? 0.94 : 0.86), y + (iron ? 0.99 : 0.98), kind);
      if (iron) {
        M.box(cx, cz, ux, uz, l / 2, 0.014, y + 0.09, y + 0.12, kind);
        // bars, and between them the scrolls that were cast by the yard: from the pavement, a net of slanting strokes
        const step = close ? 0.15 : 0.3, m = Math.max(1, Math.round(l / step)), s = l / m, slant = (t0: number, y0: number, t1: number, y1: number): void => { const [ax, az] = p(t0), [bx, bz] = p(t1); M.flat4([[ax, y0, az], [bx, y1, bz], [bx, y1 + 0.024, bz], [ax, y0 + 0.024, az]], -uz, 0, ux, kind); M.flat4([[ax, y0 + 0.024, az], [bx, y1 + 0.024, bz], [bx, y1, bz], [ax, y0, az]], uz, 0, -ux, kind); };
        for (let i = 0; i <= m; i++) { const q = p(Math.min(l - 0.01, i * s)); M.upright(q[0] - ux * 0.008, q[1] - uz * 0.008, q[0] + ux * 0.008, q[1] + uz * 0.008, y + 0.1, y + 0.95, y + 0.95, kind); M.upright(q[0] + ux * 0.008, q[1] + uz * 0.008, q[0] - ux * 0.008, q[1] - uz * 0.008, y + 0.1, y + 0.95, y + 0.95, kind); }
        if (close) for (let i = 0; i < m; i++) { slant(i * s, y + 0.3, (i + 1) * s, y + 0.52); slant(i * s, y + 0.52, (i + 1) * s, y + 0.3); slant(i * s, y + 0.62, (i + 1) * s, y + 0.8); slant(i * s, y + 0.8, (i + 1) * s, y + 0.62); }
        // and a border of the same under the floor above
        if (close && up) { M.box(cx, cz, ux, uz, l / 2, 0.014, up - 0.42, up - 0.39, kind); for (let i = 0; i < m; i++) { slant(i * s, up - 0.4, (i + 1) * s, up - 0.05); slant(i * s, up - 0.05, (i + 1) * s, up - 0.4); } }
      } else for (let i = 0, m = Math.max(1, Math.round(l / 0.24)), s = l / m; i < m; i++) { const [x, z] = p((i + 0.5) * s); M.box(x, z, ux, uz, 0.05, 0.05, y, y + 0.88, kind); }
    }
    if (up && posted) for (let i = 0; i <= posts; i++) { const [x, z] = at(Math.min(L - 0.08, Math.max(0.08, (L * i) / posts)), deep - 0.08); M.box(x, z, e.dx, e.dz, iron ? 0.035 : 0.11, iron ? 0.035 : 0.11, y, up, kind); }
  }
  if (over && g.floors) M.box(mx, mz, e.dx, e.dz, L / 2 + 0.05, deep / 2 + 0.08, eave, eave + 0.1, iron ? SHEET : TRIM, iron ? SHEET : TRIM, true);
  // without posts it lies on brackets
  if (!posted) for (let i = 0; i <= posts; i++) { const [x, z] = at(Math.min(L - 0.08, Math.max(0.08, (L * i) / posts)), deep * 0.45); for (let f = 0; f < g.floors; f++) M.box(x, z, nx, nz, deep * 0.43, 0.025, g.first + f * g.storey - thick - 0.14, g.first + f * g.storey - thick, kind); }
  else for (let i = 0; i <= posts; i++) { const [x, z] = at(Math.min(L - 0.08, Math.max(0.08, (L * i) / posts)), deep - 0.08); M.box(x, z, e.dx, e.dz, iron ? 0.045 : 0.14, iron ? 0.045 : 0.14, Math.min(e.ga, e.gb) - 0.2, g.first - thick, kind); }
}
/** Bay windows up a front. Returns which window bays they cover, a bit each. */
function bays(M: Mesh, e: Edge, g: Grid, n: number, door: number, top: number): number {
  const bw = e.L / n, nx = -e.dz, nz = e.dx;
  const cols = n < 3 ? [[n > 1 && !door ? 1 : 0]] : n < 6 ? (door === 0 ? [[n - 2, n - 1]] : door === n - 1 ? [[0, 1]] : [[0], [n - 1]]) : Array.from({ length: Math.ceil((n - 1) / (n % 3 !== 1 ? 3 : 4)) }, (_, i) => { const c = i * (n % 3 !== 1 ? 3 : 4); return [c, c + 1]; });
  let mask = 0;
  for (const c of cols) {
    if (c[c.length - 1] > 22) break;
    for (const i of c) mask |= 1 << i;
    const w = Math.min(c.length * bw - 0.25, 3.7), u = ((c[0] + c[c.length - 1] + 1) / 2) * bw, deep = Math.min(0.95, w * 0.32), at = (s: number, o: number): Pt => [e.x + e.dx * s + nx * o, e.z + e.dz * s + nz * o];
    const q = [at(u - w / 2, 0), at(u - w / 2 + deep, deep), at(u + w / 2 - deep, deep), at(u + w / 2, 0)], y0 = g.first - 0.3, y1 = top - 0.02;
    for (let i = 0; i < 3; i++) {
      const a = q[i], b = q[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
      M.upright(a[0], a[1], b[0], b[1], y0, y1, y1, WALL, M.row(l, { ...g, ground: g.first }, l > 2.6 ? 2 : 1, FRONT, -1, 0, 0, 0, a[0], a[1], dx / l, dz / l));
      for (let s = 1; s < g.floors; s++) M.ledge(a, b, g.first + s * g.storey - 0.13, g.first + s * g.storey + 0.05, 0.05, 0, TRIM, false);
      M.ledge(a, b, y0, y0 + 0.24, 0.07, 0, TRIM, false);
      M.ledge(a, b, y1 - 0.32, y1, 0.16, 0.05, TRIM, false);
    }
    M.level([q.flat() as number[]], y0, TRIM, false);
    M.level([q.flat() as number[]], y1, LEVEL);
  }
  return mask;
}

/** Chimneys, dormers, and what the kit's house has standing on its roof. */
function above(M: Mesh, h: House, shape: RoofShape, top: number, upstand: number, sk: Skeleton | null, roof: Slopes | null): void {
  const { kit: k, rings, edges } = h, out = rings[0], sound = (x: number, z: number, m: number): boolean => {
    if (!inside(out, x, z)) return false;
    for (let i = 1; i < rings.length; i++) if (inside(rings[i], x, z)) return false;
    for (const e of edges) { const s = Math.min(e.L, Math.max(0, (x - e.x) * e.dx + (z - e.z) * e.dz)); if (Math.hypot(x - e.x - e.dx * s, z - e.z - e.dz * s) < m) return false; }
    return true;
  };
  if (roof && sk && shape !== 'mansard' && h.use !== 'shed' && h.use !== 'church' && h.use !== 'temple' && h.area > 38 && !h.hung && roll(h.seed, 41) < h.stacks) {
    // on the ridge: its highest node, drawn a little along it
    const N = sk.nodes;
    let best = 0;
    for (let i = 3 * edges.length; i < N.length; i += 3) if (!best || N[i + 2] > N[best + 2] - 0.05 * roll(h.seed, i)) best = i;
    // (a second one at the ridge's other end, where the rooms on that side have their hearths)
    let other = 0;
    if (h.stacks > 0.8 && h.area > 60 && roll(h.seed, 98) < 0.7) for (let i = 3 * edges.length; i < N.length; i += 3) if (N[i + 2] > 0.7 * N[best + 2] && Math.hypot(N[i] - N[best], N[i + 1] - N[best + 1]) > Math.max(2.2, other ? Math.hypot(N[other] - N[best], N[other + 1] - N[best + 1]) : 0)) other = i;
    for (const top of [best, other]) if (top) {
      const [dx, dz] = [-h.way[1], h.way[0]], x = N[top] + dx * 0.25, z = N[top + 1] + dz * 0.25, y = roof.at(N[top], N[top + 1]), thin = h.area < 60, [pots, long, broad] = h.stack ?? [2, 0.5, 0.32], l = thin ? Math.min(0.5, long * 0.7) : long, w = thin ? broad * 0.9 : broad, up = thin ? 0.85 : 1.1, set = thin ? Math.ceil(pots / 2) : pots;
      if (sound(x, z, 0.8)) {
        M.box(x, z, dx, dz, l, w, y - 1.1, y + up, h.facts[3] === 18 || h.facts[3] === 19 ? BLANK : BRICKS);
        M.box(x, z, dx, dz, l + 0.06, w + 0.06, y + up - 0.15, y + up + 0.02, thin ? BRICKS : TRIM);
        if (!h.far) for (let i = 0; i < set; i++) M.turned(x + (dx * ((2 * i + 1) / set - 1) * (l - 0.08)), z + (dz * ((2 * i + 1) / set - 1) * (l - 0.08)), [[0.12, y + up], [0.09, y + up + 0.35], [0, y + up + 0.35]], 6, BRICKS);
      }
    }
  }
  // (in France a stack goes up along the wall between two houses, halfway down the slope, and must stand over the ridge to draw: that is what a street sees of its
  // chimneys, those on the ridge are hidden behind the eaves. Dijon had none for whoever walked there)
  if (roof && sk && !h.far && !h.hung && h.area > 45 && /^(french|burgundian|old french|parisian|brussels|flemish)/.test(k.family)) {
    let ridge = 0, put = 0;
    for (let i = 3 * edges.length + 2; i < sk.nodes.length; i += 3) ridge = Math.max(ridge, sk.nodes[i]);
    const front = edges.reduce((a, e) => (e.face === FRONT && e.L > a.L ? e : a), { L: 0, x: 0, z: 0, dx: 1, dz: 0 } as Edge);
    if (front.L) edges.forEach((e, i) => {
      if (put > 1 || e.L < 5 || Math.abs(e.dx * front.dx + e.dz * front.dz) > 0.5 || roll(h.seed, 180 + i) > 0.62) return;
      const s = Math.min(e.L - 1, Math.max(1, e.L * (0.3 + 0.12 * roll(h.seed, 190 + i)))), near_ = Math.hypot(e.x - front.x - front.dx * front.L * 0.5, e.z - front.z - front.dz * front.L * 0.5) < Math.hypot(e.x + e.dx * e.L - front.x - front.dx * front.L * 0.5, e.z + e.dz * e.L - front.z - front.dz * front.L * 0.5), u = near_ ? s : e.L - s;
      const l = 0.45 + 0.35 * roll(h.seed, 200 + i), w = 0.24, x = e.x + e.dx * u + e.dz * (w + 0.06), z = e.z + e.dz * u - e.dx * (w + 0.06), y = roof.at(x, z), up = Math.min(Math.max(ridge + 0.35, y + 1.1), y + 3.4);
      if (!inside(out, x + e.dx * l, z + e.dz * l) || !inside(out, x - e.dx * l, z - e.dz * l) || (e.beside > up - 0.6)) return;
      put++;
      M.box(x, z, e.dx, e.dz, l, w, y - 1.3, up, roll(h.seed, 210) < 0.45 ? BRICKS : BLANK);
      M.box(x, z, e.dx, e.dz, l + 0.07, w + 0.07, up - 0.16, up + 0.03, TRIM);
      const n = l > 0.62 ? 4 : 3;
      for (let j = 0; j < n; j++) { const t = ((2 * j + 1) / n - 1) * (l - 0.08); M.turned(x + e.dx * t, z + e.dz * t, [[0.12, up], [0.09, up + 0.38], [0, up + 0.38]], 6, BRICKS); }
    });
  }
  if (shape === 'mansard' && !h.far) for (const e of edges) {
    if (e.face !== FRONT || e.L < 4) continue;
    const n = Math.max(1, Math.round(e.L / (k.bay || 3))), nx = -e.dz, nz = e.dx, y = top + 0.39, hh = 1.75;
    for (let c = 0; c < n; c++) {
      const u = ((c + 0.5) * e.L) / n, at = (s: number, o: number): Pt => [e.x + e.dx * (u + s) - nx * o, e.z + e.dz * (u + s) - nz * o], a = at(-0.62, 0.22), b = at(0.62, 0.22), A = at(-0.62, 1.5), B = at(0.62, 1.5);
      M.upright(a[0], a[1], b[0], b[1], y, y + hh, y + hh, WALL, M.row(1.24, { ground: y + 0.1, first: y + 0.1, storey: hh - 0.1, floors: 1 }, 1, FRONT, -1, 0, 0, 0, a[0], a[1], e.dx, e.dz));
      M.upright(A[0], A[1], a[0], a[1], y, y + hh, y + hh, PITCHED, 0, 80);
      M.upright(b[0], b[1], B[0], B[1], y, y + hh, y + hh, PITCHED, 0, 80);
      M.level([[...at(-0.7, 0.12), ...at(0.7, 0.12), ...at(0.7, 1.5), ...at(-0.7, 1.5)]], y + hh + 0.02, PITCHED);
    }
  }
  if (h.far || shape === 'dome' || shape === 'pyramidal' || shape === 'onion' || Math.hypot(h.x, h.z) > 520) return;
  let wide = 0, deep = 0;
  for (let i = 0; i < out.length; i += 2) { wide = Math.max(wide, Math.abs((out[i] - h.x) * h.way[0] + (out[i + 1] - h.z) * h.way[1])); deep = Math.max(deep, Math.abs((out[i + 1] - h.z) * h.way[0] - (out[i] - h.x) * h.way[1])); }
  const [dx, dz] = h.way, sx = (2 * wide) / Math.max(k.wide, 1), sz = (2 * deep) / Math.max(k.deep, 1), was = k.roof === 'flat';
  // (a fan sits on the cabinet it belongs to: where that found no room on this roof, neither does the fan, or it hangs in the sky)
  const stood: (typeof k.items)[number][] = [];
  for (const q of [...k.items].sort((a, b) => a[2] - b[2])) {
    if (was !== (shape === 'flat')) break;
    if (shape === 'flat' && q[2] > 0.7 && !stood.some((p) => Math.hypot(p[1] - q[1], p[3] - q[3]) < Math.max(p[6], p[8]) / 2 + 0.1 && Math.abs(p[2] + p[7] - q[2]) < 0.25)) continue;
    if (q[0] === PARASOL && upstand < 0.7) continue; // (nobody has lunch on a roof without a parapet)
    const u = q[1] * sx, v = q[3] * sz, x = h.x + u * dx - v * dz, z = h.z + u * dz + v * dx, size = Math.max(q[6], q[8]) / 2;
    if (!sound(x, z, Math.min(size, 2) + (upstand > 0.25 ? 0.35 : 0.2))) continue;
    if (q[0] === PANEL && shape !== 'flat') { // (sheets on a slope lie on the slope this roof has, and none reaches over its edge)
      if (!roof) continue;
      const y = roof.at(x, z), gx = (roof.at(x + 0.2, z) - roof.at(x - 0.2, z)) / 0.4, gz = (roof.at(x, z + 0.2) - roof.at(x, z - 0.2)) / 0.4, s = Math.hypot(gx, gz);
      if (!(s > 0.1 && s < 1.4)) continue;
      const fx = -gx / s, fz = -gz / s, deep = (q[8] / 2 + 0.15) / Math.hypot(1, s), lies = (w: number): boolean => [-1, -0.5, 0, 0.5, 1].every((a) => [-1, 1].every((b) => {
        const u_ = x + fz * a * w + fx * b * deep, v_ = z - fx * a * w + fz * b * deep;
        return sound(u_, v_, 0.1) && Math.abs(roof.at(u_, v_) - y - gx * (u_ - x) - gz * (v_ - z)) < 0.06;
      }));
      let n = q[11];
      while (n > 2 && !lies(n * 0.525 + 0.15)) n--;
      if (!lies((n ? n * 1.05 : q[6]) / 2 + 0.15)) continue;
      M.items.push(q[0], x, y + (n ? 0.12 : 0.05), z, (Math.atan2(fx, fz) + 4 * Math.PI) % (2 * Math.PI), Math.atan(s), n ? n * 1.05 : q[6], q[7], q[8], q[9], q[10], n);
      continue;
    }
    stood.push(q);
    M.items.push(q[0], x, shape === 'flat' ? top + Math.max(0, q[2]) : (roof?.at(x, z) ?? top) - 0.05, z, (q[4] - Math.atan2(dz, dx) + 4 * Math.PI) % (2 * Math.PI), ...q.slice(5, 12));
  }
}

const belfry = (h: House, top: number): boolean => h.use === 'church' && Math.sqrt(h.area) < 13 && top - h.foot > 5 && top - h.ground > 1.6 * Math.sqrt(h.area) && top - h.ground > 13;
/** A church's tower, a mosque's dome and minaret, where the map draws none. */
function towers(M: Mesh, h: House, shape: RoofShape, top: number, peak: number): void {
  // (a tower the map does know, or a storey of one: where its bells hang there are openings on every side, and narrow lights up the stair)
  const body = top - h.foot, across = Math.sqrt(h.area);
  if (h.towered) return; // (nor do bells hang in its buttresses and gables: Cologne had boards all over its south side)
  if (belfry(h, top)) {
    const high = Math.min(6.5, body * 0.32, across * 0.9), y1 = top - Math.max(0.7, high * 0.22);
    for (const e of h.edges) {
      if (e.L < 1.5) continue;
      const lights = e.L > 7 ? 3 : e.L > 3.4 ? 2 : 1, l = Math.min(0.75, (e.L / lights) * 0.24), at = (s: number): Pt => [e.x + e.dx * s - e.dz * 0.03, e.z + e.dz * s + e.dx * 0.03];
      const cut = (s: number, w: number, y0: number, y: number): void => { const p = at(s - w), q = at(s + w); M.upright(p[0], p[1], q[0], q[1], y0, y, y, LOUVRE); };
      for (let i = 0; i < lights; i++) cut(e.L / 2 + (i - (lights - 1) / 2) * l * 3.1, l, y1 - high, y1);
      for (let y = y1 - high - 4.5; y > h.foot + 5 && y > h.ground + 5; y -= 6.5) cut(e.L / 2, 0.2, y - 1.5, y);
    }
    return;
  }
  if (h.hung || h.area < 130 || shape === 'dome' || shape === 'onion') return;
  const front = h.edges.filter((e) => e.face === FRONT).sort((a, b) => b.L - a.L)[0] ?? h.edges[0], w = Math.min(3.4, Math.max(1.6, Math.sqrt(h.area) * 0.1)), left = roll(h.seed, 51) < 0.5;
  const s = left ? w + 0.1 : front.L - w - 0.1, inX = front.dz, inZ = -front.dx, x = front.x + front.dx * s + inX * (w + 0.1), z = front.z + front.dz * s + inZ * (w + 0.1);
  if (h.use === 'mosque' && h.dome === 'cone') { // a Moorish one: square, with a parapet, and a lantern on it a third as broad
    const q = Math.min(2.1, Math.max(1.3, w * 0.75)), y = h.ground + Math.max(16, h.eave * 2.3), a = front.dx, b = front.dz;
    if (!inside(h.rings[0], x, z)) return;
    M.box(x, z, a, b, q, q, h.foot, y, BLANK, TRIM); M.box(x, z, a, b, q + 0.12, q + 0.12, y - 3.1, y - 2.8, TRIM); M.box(x, z, a, b, q + 0.14, q + 0.14, y - 0.2, y + 0.75, TRIM);
    for (const [ux, uz] of [[a, b], [-a, -b], [b, -a], [-b, a]]) { const cx = x - uz * (q + 0.02), cz = z + ux * (q + 0.02), l = q * 0.4; M.upright(cx - ux * l, cz - uz * l, cx + ux * l, cz + uz * l, y - 7, y - 4.2, y - 4.2, LOUVRE); }
    M.box(x, z, a, b, q * 0.45, q * 0.45, y + 0.7, y + 4.2, BLANK, TRIM);
    M.turned(x, z, [0, 0.25, 0.5, 0.75, 1].map((t) => [Math.cos(t * 1.5708) * q * 0.45, y + 4.2 + Math.sin(t * 1.5708) * q * 0.5] as Pt), 12, TRIM);
    return;
  }
  if (h.use === 'mosque') {
    const r = Math.min(8, Math.sqrt(h.area) * 0.24);
    if (inside(h.rings[0], h.x, h.z)) { M.turned(h.x, h.z, [[r, top - 0.3], [r, top + r * 0.35]], 24, TRIM); M.turned(h.x, h.z, [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => [Math.cos(t * 1.5708) * r, top + r * 0.35 + Math.sin(t * 1.5708) * r] as Pt), 24, SHEET); }
    const y = h.ground + Math.max(18, h.eave * 2.2), q = Math.min(1.5, w * 0.6);
    M.turned(x, z, [[q, h.foot], [q * 0.85, y * 0.72 + h.ground * 0.28], [q * 1.5, y * 0.74 + h.ground * 0.26], [q * 1.5, y * 0.77 + h.ground * 0.23], [q * 0.7, y * 0.77 + h.ground * 0.23], [q * 0.65, y]], 12, TRIM);
    M.turned(x, z, [[q * 0.75, y], [0, y + q * 4]], 12, SHEET);
    return;
  }
  if (h.dome && inside(h.rings[0], h.x, h.z)) cupola(M, h, h.dome, top, peak);
  if (front.L < w * 2 + 0.2 || !inside(h.rings[0], x, z)) return;
  const y = Math.max(peak + w * 2.2, h.ground + h.eave * 1.45), bell = y - w * 1.9;
  if (!h.hooded) { steeple(M, h, x, z, front.dx, front.dz, w, peak, y, k0(h), (n) => roll(h.seed, n)); return; }
  M.box(x, z, front.dx, front.dz, w, w, h.foot, bell, BLANK, TRIM);
  M.box(x, z, front.dx, front.dz, w + 0.15, w + 0.15, bell, bell + 0.25, TRIM);
  M.box(x, z, front.dx, front.dz, w * 0.96, w * 0.96, bell + 0.25, y, BLANK, TRIM);
  for (const [ux, uz] of [[front.dx, front.dz], [-front.dx, -front.dz], [front.dz, -front.dx], [-front.dz, front.dx]]) {
    const cx = x - uz * (w * 0.96 + 0.02), cz = z + ux * (w * 0.96 + 0.02), l = w * 0.42;
    M.upright(cx - ux * l, cz - uz * l, cx + ux * l, cz + uz * l, bell + 0.6, y - 0.5, y - 0.5, LOUVRE);
  }
  M.box(x, z, front.dx, front.dz, w + 0.2, w + 0.2, y, y + 0.3, TRIM);
  const t = Math.atan2(front.dz, front.dx) + Math.PI / 4;
  const q = (w + 0.15) * Math.SQRT2, up = w * (3.4 + 1.2 * roll(h.seed, 53)); M.turned(x, z, HOOD.map(([r, v]) => [r * q, y + 0.3 + v * up] as Pt), 4, PITCHED, t); M.box(x, z, front.dx, front.dz, 0.05, 0.05, y + up, y + up + 1.7, IRON); M.box(x, z, front.dx, front.dz, 0.4, 0.05, y + up + 1.05, y + up + 1.15, IRON);
}
/** A dome on its drum over the middle, with windows round the drum and a lantern on top. */
function cupola(M: Mesh, h: House, kind: 'dome' | 'onion' | 'cone', top: number, peak: number): void {
  const r = Math.min(9.5, Math.max(1.8, Math.sqrt(h.area) * 0.16)), n = h.far < 1 ? 24 : 16, y = peak + r * (kind === 'dome' ? 0.95 : 1.9), rise = r * (kind === 'dome' ? 1.12 : kind === 'cone' ? 1.75 : 2.6);
  M.turned(h.x, h.z, [[r, top - 1], [r, y]], n, BLANK);
  M.turned(h.x, h.z, [[r, y], [r + 0.35, y + 0.1], [r + 0.35, y + 0.45], [r * 0.98, y + 0.5]], n, TRIM);
  if (h.far < 2) for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.atan2(h.way[1], h.way[0]), ux = -Math.sin(a), uz = Math.cos(a), l = r * 0.13, c = r + 0.03, x = h.x + Math.cos(a) * c, z = h.z + Math.sin(a) * c, y0 = peak + (y - peak) * 0.3, y1 = y - r * 0.14;
    M.upright(x + ux * l, z + uz * l, x - ux * l, z - uz * l, y0, y1, y1, LOUVRE);
  }
  const prof: Pt[] = kind === 'cone' ? [[r * 1.02, 0], [0, 1]] : kind === 'onion' ? [[0.96, 0], [1.14, 0.1], [1.2, 0.2], [1.1, 0.33], [0.8, 0.47], [0.42, 0.6], [0.17, 0.76], [0, 1]].map(([a, b]) => [a * r, b] as Pt) : [0, 1, 2, 3, 4, 5, 6].map((i) => [Math.cos(i * 0.235) * r * 0.98, Math.sin(i * 0.235)] as Pt);
  M.turned(h.x, h.z, prof.map(([a, b]) => [a, y + 0.5 + b * rise] as Pt), n, SHEET);
  let tip = y + 0.5 + rise;
  if (kind === 'dome') { // the lantern
    const q = r * 0.17;
    M.turned(h.x, h.z, [[q, tip - r * 0.12], [q, tip + q * 1.9], [q * 1.25, tip + q * 1.95], [q * 1.2, tip + q * 2.2], [0, tip + q * 3.6]], 8, TRIM);
    tip += q * 3.5;
  }
  const c = Math.max(0.5, r * 0.14), [dx, dz] = h.way;
  M.box(h.x, h.z, dx, dz, 0.07, 0.07, tip - 0.1, tip + c * 2.2, GILT);
  M.box(h.x, h.z, dx, dz, c * 0.7, 0.07, tip + c * 1.35, tip + c * 1.35 + 0.14, GILT);
}
/** Kinds of house with a small gable or two on the slope over the front, of a hundred: over the garage, over the room that stands out, over the door. American suburbs since
 *  the fifties are full of them, and a roof without one is a tent over a box. */
const GABLETS: Record<string, number> = { 'suburb house': 0.85, 'suburb brick': 0.8, 'texas brick': 0.85, 'prairie brick': 0.6, 'us house': 0.55, 'new england house': 0.3, 'shingle cottage': 0.4, 'ranch stucco': 0.6, 'florida block': 0.6 };
function gablets(M: Mesh, h: House, roof: Slopes, top: number): void {
  if (roll(h.seed, 81) > GABLETS[h.kit.family] || h.eave > 9 || h.hung) return;
  const G = h.garage;
  h.edges.forEach((e, i) => {
    if (e.face !== FRONT || roof.peak.has(i) || e.L < 5.4 || e.beside > top - 2.2) return;
    const inX = e.dz, inZ = -e.dx, oi = roof.over(i), spans: [number, number][] = [];
    const gu = G && Math.abs((G.x - e.x) * -e.dz + (G.z - e.z) * e.dx) < 0.7 ? (G.x - e.x) * e.dx + (G.z - e.z) * e.dz : -1, garaged = !!G && gu > G.half && gu < e.L - G.half;
    if (garaged && roll(h.seed, 82) < 0.7) spans.push([Math.max(0, gu + G!.a), Math.min(e.L, gu + G!.b)]);
    const w = Math.min(e.L * 0.42, 3.4 + 2.6 * roll(h.seed, 83)), left = garaged ? gu > e.L / 2 : roll(h.seed, 84) < 0.5, u0 = left ? 0.25 + 0.12 * e.L * roll(h.seed, 85) : e.L - w - 0.25 - 0.12 * e.L * roll(h.seed, 85);
    if (!spans.length || (e.L > 13 && roll(h.seed, 86) < 0.6)) if (!spans.some(([a, b]) => u0 < b + 0.6 && u0 + w > a - 0.6)) spans.push([u0, u0 + w]);
    for (const [a, b] of spans) {
      const half = (b - a) / 2, mid = (a + b) / 2, s = Math.min(1.1, Math.max(roof.steep, 0.55), (roof.steep * roof.back(i, mid) * 0.96) / half), up = s * half, far = up / roof.steep;
      if (half < 1.2 || up < 0.75 || s < 0.38) continue;
      const at = (u: number, o: number): Pt => [e.x + e.dx * u - inX * o, e.z + e.dz * u - inZ * o], out = Math.max(oi, 0.12), low = roof.steep * oi, reach = low / s, thick = 0.14;
      const F = [at(a, 0.02), at(mid, 0.02), at(b, 0.02)];
      M.upright(F[0][0], F[0][1], F[1][0], F[1][1], top - 0.05, top - 0.05, top + up, BLANK); M.upright(F[1][0], F[1][1], F[2][0], F[2][1], top - 0.05, top + up, top - 0.05, BLANK);
      // its two slopes, from the edge of the big roof's eaves up to its ridge, and back to where that runs into the big roof
      const R = at(mid, -far), P = at(mid, out);
      for (const t of [-1, 1]) {
        const E = at(t < 0 ? a - reach : b + reach, oi), A = -t * s * e.dx, B = -t * s * e.dz, C = top + up - A * P[0] - B * P[1], E1 = at(t < 0 ? a - reach : b + reach, out), y0 = top - low;
        M.slope([...E, ...E1, ...P, ...R], A, B, C);
        const [p, q, yp, yq] = t < 0 ? [E1, P, y0, top + up] : [P, E1, top + up, y0];
        M.upright(p[0], p[1], q[0], q[1], yp - thick, yp + 0.01, yq + 0.01, TRIM, 0, 80, yq - thick);
        const K = at(t < 0 ? a : b, 0), Q = at(mid, 0);
        M.flat4([[E1[0], y0 - thick, E1[1]], [P[0], top + up - thick, P[1]], [Q[0], top + up - thick, Q[1]], [K[0], top - thick, K[1]]], 0, -1, 0, TRIM);
      }
      if (up > 1.3) { const c = at(mid, 0.04); M.box(c[0], c[1], e.dx, e.dz, 0.26, 0.03, top + up * 0.34, top + up * 0.34 + 0.55, TRIM); const l = at(mid - 0.2, 0.08), r = at(mid + 0.2, 0.08); M.upright(l[0], l[1], r[0], r[1], top + up * 0.34 + 0.06, top + up * 0.34 + 0.49, top + up * 0.34 + 0.49, LOUVRE); }
    }
  });
}
/** The windows of the rooms under a steep roof, each in a little house of its own that stands a step back from the eaves: two on a cape, one or three on a few. */
function dormers(M: Mesh, h: House, roof: Slopes, top: number): void {
  const old = h.dormers, small = !!old && !old[1];
  if ((!old && h.eave > 5.6) || h.hung || roof.steep < 0.7 || roll(h.seed, 91) > (old ? old[0] : 0.86)) return;
  h.edges.forEach((e, i) => {
    if (e.face !== FRONT || roof.peak.has(i) || e.L < (old ? 3.4 : 6.4) || e.beside > top - 1) return;
    const inX = e.dz, inZ = -e.dx, n = old ? Math.max(1, Math.min(4, Math.round(e.L / (3.1 + 1.6 * roll(h.seed, 92))))) : e.L > 11.5 && roll(h.seed, 92) < 0.25 ? 3 : e.L < 7.6 || roll(h.seed, 92) > 0.88 ? 1 : 2, half = small ? 0.46 : old ? 0.6 : 0.72, set = small ? 1.5 : old ? 0.3 : 0.75, tall = small ? 0.8 : old ? 1.35 : 1.22, s = old ? 1.05 : 0.9, up = s * half, out = 0.14, wide = half + 0.14;
    const y0 = top + roof.steep * set, y1 = y0 + tall, ridge = y1 + up, deep = (y: number): number => (y - top) / roof.steep;
    for (let c = 0; c < n; c++) {
      const mid = e.L * (old ? (c + 0.5) / n : n === 1 ? 0.5 : 0.5 + (c - (n - 1) / 2) * (n === 2 ? 0.46 : 0.31)), at = (u: number, o: number): Pt => [e.x + e.dx * (mid + u) + inX * o, e.z + e.dz * (mid + u) + inZ * o];
      if (roof.back(i, mid) < deep(ridge) + 0.15 || roof.back(i, mid - wide) < deep(y1) || roof.back(i, mid + wide) < deep(y1)) continue;
      const a = at(-half, set), b = at(half, set), m = at(0, set), A = at(-half, deep(y1)), B = at(half, deep(y1));
      M.upright(a[0], a[1], b[0], b[1], y0 - 0.1, y1, y1, WALL, M.row(2 * half, { ground: y0 - 0.12, first: y0 - 0.12, storey: tall + 0.1, floors: 1 }, 1, FRONT, -1, 0, 0, 0, a[0], a[1], e.dx, e.dz));
      M.upright(a[0], a[1], m[0], m[1], y1, y1, ridge, BLANK); M.upright(m[0], m[1], b[0], b[1], y1, ridge, y1, BLANK);
      M.upright(A[0], A[1], a[0], a[1], y1, y1 + 0.01, y1 + 0.01, BLANK, 0, 0, y0 - 0.1); M.upright(b[0], b[1], B[0], B[1], y0 - 0.1, y1 + 0.01, y1 + 0.01, BLANK, 0, 0, y1);
      // its own small roof: from the edges, a hand over the sides, up to a ridge that runs back into the big one
      const low = ridge - s * wide, R = at(0, deep(ridge)), P = at(0, set - out);
      for (const t of [-1, 1]) {
        const E1 = at(t * wide, set - out), E = at(t * wide, deep(low)), a_ = -t * s * e.dx, b_ = -t * s * e.dz, c_ = ridge + 0.03 - a_ * P[0] - b_ * P[1];
        M.slope([...E, ...E1, ...P, ...R], a_, b_, c_);
        const [p, q, yp, yq] = t < 0 ? [E1, P, low, ridge] : [P, E1, ridge, low];
        M.upright(p[0], p[1], q[0], q[1], yp - 0.1, yp + 0.04, yq + 0.04, TRIM, 0, 80, yq - 0.1);
      }
    }
  });
}
/** Steep where the snow is and roofs are; low where they are laid with round tiles. */
const k0 = (h: House): boolean => h.kit.pitch > 0.62 || h.facts[7] !== 20;
