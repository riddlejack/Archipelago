// The neighbours' fronts: what turns a mass into a Roman palace. A plinth, a string course at every floor, the window
// rhythm (each window a dark glazed panel set back inside a travertine surround, so the surround's inner faces are the
// reveal), a cap over the piano nobile's windows, and on the Apostolic Palace the alternating pediments of Sixtus V's
// front. Used by context.ts on every wall long and tall enough; plain buffers (types.ts).
//
// DRAWN FROM WHAT
//  - The palace (context-map.ts kind 'palace': the Apostolic Palace and its ranges): Letarouilly, Le Vatican et la
//    basilique de Saint-Pierre, vol. 2, Palais pontifical pl. 28 (Internet Archive 00817079.31124.emory.edu, leaf n205),
//    "Détails de la façade du palais de Sixte-Quint": three storeys of windows over the base, each window in a moulded
//    surround under its pediment (triangular on the upper two, segmental on corbels on the lowest; drawn here as low
//    triangles), a string course under each storey, and the great cornice with its frieze. The number of window
//    storeys and their height come from the wall's height in the LiDAR, not from the plate.
//  - The palazzi (kind 'palazzo': the Borgo, the Sant'Uffizio, the Propylaea, the Teutonic college): the common Roman
//    pattern of Jack's frames (DSC_7086's palace at the mouth of the square; DSC_7159 from the dome): a taller ground
//    floor with small high windows, upper floors of about 3.9 m, a window to every bay of about 3.7 m, travertine
//    surrounds and string courses on plaster.
//  - A wall that another building stands against (the LiDAR's roof 2 m outside it is more than 3 m over the street)
//    has no windows below that roof: a party wall is blank.
//
// ESTIMATED (by eye on the plate and his frames, not measured): every dimension in KINDS below; the bays are spread
// evenly along each wall rather than placed where the real windows are.
import { Mesh, type V3 } from './geom';
import { site } from './frame';

export interface FrontKind {
  /** the ground floor's height, and the height of each floor above it */
  ground: number;
  storey: [number, number];
  /** the bay along the wall */
  bay: number;
  /** window width, and height as a share of the storey; sill above the floor line */
  win: [number, number];
  sill: number;
  /** windows of the ground floor: width, height, sill */
  low: [number, number, number];
  /** how many upper storeys at most, and which carry a pediment (palace) or a cap (palazzo) */
  most: number;
  pediment: boolean;
}

export const KINDS: Record<'palace' | 'palazzo', FrontKind> = {
  palace: { ground: 8.5, storey: [5.2, 7.5], bay: 5.6, win: [2.0, 0.5], sill: 1.1, low: [1.4, 1.3, 5.6], most: 3, pediment: true },
  palazzo: { ground: 4.6, storey: [3.6, 4.4], bay: 3.7, win: [1.25, 0.56], sill: 0.95, low: [1.0, 1.4, 2.2], most: 6, pediment: false },
};

const FRAME = 0.24; // the surround's width
const PROUD = 0.12; // how far the surround stands out of the wall
const GLASS = 0.03; // the glazed panel's place, out of the wall
const BAND = { out: 0.14, tall: 0.28 };

/** One wall run in site coordinates: from (a0, s0) to (a1, s1), its outward normal (na, ns), its foot and the height up
 *  to which it is free to carry windows, and the height below which another building stands against it. */
export interface Run {
  a0: number; s0: number; a1: number; s1: number;
  na: number; ns: number;
  foot: number;
  free: number;
  blank: number;
}

/** Adds one run's front to three meshes: the stone (travertine), the glass (opening) and nothing to the plaster. */
export function front(kind: FrontKind, r: Run, stone: Mesh, glass: Mesh): number {
  const da = r.a1 - r.a0, ds = r.s1 - r.s0, len = Math.hypot(da, ds);
  if (len < 4) return 0;
  const ua = da / len, us = ds / len;
  const P = (t: number, out: number, y: number): V3 => {
    const [x, z] = site(r.a0 + ua * t + r.na * out, r.s0 + us * t + r.ns * out);
    return [x, y, z];
  };
  const [nx, nz] = site(r.na, r.ns);
  const N: V3 = [nx, 0, nz];
  const [tx, tz] = site(ua, us);
  const T: V3 = [tx, 0, tz];
  const up: V3 = [0, 1, 0], down: V3 = [0, -1, 0];
  const q = (m: Mesh, a: V3, b: V3, c: V3, d: V3, n: V3, u0: number, u1: number) => {
    const i = m.vert(a, n, u0, a[1]);
    m.vert(b, n, u1, b[1]);
    m.vert(c, n, u1, c[1]);
    m.vert(d, n, u0, d[1]);
    m.quad(i, i + 1, i + 2, i + 3);
  };
  // a band along the whole run: front, top and underside
  const band = (y: number, out: number, tall: number) => {
    q(stone, P(0, out, y), P(len, out, y), P(len, out, y + tall), P(0, out, y + tall), N, 0, len);
    q(stone, P(0, 0, y + tall), P(len, 0, y + tall), P(len, out, y + tall), P(0, out, y + tall), up, 0, len);
    q(stone, P(0, 0, y), P(len, 0, y), P(len, out, y), P(0, out, y), down, 0, len);
  };
  // a window: the glass, the surround's four strips and their inner faces, and over it a cap or a pediment
  let count = 0;
  const window = (t: number, y0: number, w: number, h: number, head: 'none' | 'cap' | 'pediment' | 'low') => {
    const t0 = t - w / 2, t1 = t + w / 2, y1 = y0 + h, f = FRAME;
    q(glass, P(t0, GLASS, y0), P(t1, GLASS, y0), P(t1, GLASS, y1), P(t0, GLASS, y1), N, t0, t1);
    q(stone, P(t0 - f, PROUD, y0 - f), P(t1 + f, PROUD, y0 - f), P(t1 + f, PROUD, y0), P(t0 - f, PROUD, y0), N, t0, t1);
    q(stone, P(t0 - f, PROUD, y1), P(t1 + f, PROUD, y1), P(t1 + f, PROUD, y1 + f), P(t0 - f, PROUD, y1 + f), N, t0, t1);
    q(stone, P(t0 - f, PROUD, y0), P(t0, PROUD, y0), P(t0, PROUD, y1), P(t0 - f, PROUD, y1), N, t0, t1);
    q(stone, P(t1, PROUD, y0), P(t1 + f, PROUD, y0), P(t1 + f, PROUD, y1), P(t1, PROUD, y1), N, t0, t1);
    // the reveal: the surround's inner faces, back to the glass
    q(stone, P(t0, GLASS, y0), P(t1, GLASS, y0), P(t1, PROUD, y0), P(t0, PROUD, y0), up, t0, t1);
    q(stone, P(t0, GLASS, y1), P(t1, GLASS, y1), P(t1, PROUD, y1), P(t0, PROUD, y1), down, t0, t1);
    q(stone, P(t0, GLASS, y0), P(t0, GLASS, y1), P(t0, PROUD, y1), P(t0, PROUD, y0), T, y0, y1);
    q(stone, P(t1, GLASS, y0), P(t1, GLASS, y1), P(t1, PROUD, y1), P(t1, PROUD, y0), [-T[0], 0, -T[2]], y0, y1);
    // the sill
    q(stone, P(t0 - f, PROUD, y0 - f), P(t1 + f, PROUD, y0 - f), P(t1 + f, 0, y0 - f), P(t0 - f, 0, y0 - f), down, t0, t1);
    if (head === 'none' || head === 'low') { count++; return; }
    // the cap: a little cornice over the surround
    const c0 = t0 - f - 0.12, c1 = t1 + f + 0.12, cy = y1 + f, ct = 0.22, co = PROUD + 0.16;
    q(stone, P(c0, co, cy), P(c1, co, cy), P(c1, co, cy + ct), P(c0, co, cy + ct), N, c0, c1);
    q(stone, P(c0, 0, cy), P(c1, 0, cy), P(c1, co, cy), P(c0, co, cy), down, c0, c1);
    if (head === 'cap') {
      q(stone, P(c0, 0, cy + ct), P(c1, 0, cy + ct), P(c1, co, cy + ct), P(c0, co, cy + ct), up, c0, c1);
    } else {
      // a pediment: a low triangle over the cap, its two slopes back to the wall
      const py = cy + ct, rise = (c1 - c0) * 0.2, mid = (c0 + c1) / 2;
      const a = P(c0, co, py), b = P(c1, co, py), c = P(mid, co, py + rise);
      const i = stone.vert(a, N, c0, py);
      stone.vert(b, N, c1, py);
      stone.vert(c, N, mid, py + rise);
      stone.tri(i, i + 1, i + 2);
      const sl = Math.hypot(rise, (c1 - c0) / 2);
      const nL: V3 = [-T[0] * (rise / sl), (c1 - c0) / 2 / sl, -T[2] * (rise / sl)];
      const nR: V3 = [T[0] * (rise / sl), (c1 - c0) / 2 / sl, T[2] * (rise / sl)];
      q(stone, P(c0, 0, py), P(c0, co, py), P(mid, co, py + rise), P(mid, 0, py + rise), nL, 0, sl);
      q(stone, P(mid, 0, py + rise), P(mid, co, py + rise), P(c1, co, py), P(c1, 0, py), nR, 0, sl);
    }
    count++;
  };

  // the floors: the ground floor, then as many upper storeys as fit under the free height
  const room = r.free - r.foot - kind.ground - 1.2;
  const n = Math.min(kind.most, Math.max(0, Math.floor(room / kind.storey[0])));
  const sh = n > 0 ? Math.min(kind.storey[1], room / n) : 0;
  const bays = Math.max(1, Math.round(len / kind.bay));
  const step = len / bays;
  // the plinth
  band(r.foot - 1.5, 0.06, 2.4);
  for (let k = 0; k < n; k++) {
    const floor = r.foot + kind.ground + k * sh;
    if (floor + sh > r.free) break;
    band(floor - BAND.tall, BAND.out, BAND.tall);
    if (floor + kind.sill < r.blank) continue;
    const h = Math.min(sh * kind.win[1] * (k === 0 ? 1.12 : 1), sh - kind.sill - 0.9);
    const head = kind.pediment ? 'pediment' : k === 0 ? 'cap' : 'none';
    for (let b = 0; b < bays; b++) window(step * (b + 0.5), floor + kind.sill, kind.win[0], h, head);
  }
  // the ground floor's windows, set high
  if (r.foot + kind.low[2] > r.blank && r.free - r.foot > kind.ground + 1) {
    for (let b = 0; b < bays; b++) window(step * (b + 0.5), r.foot + kind.low[2], kind.low[0], kind.low[1], 'low');
  }
  return count;
}
