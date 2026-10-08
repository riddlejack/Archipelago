// The neighbours' fronts: what turns a mass into a Roman palace, block by block. Each wall of a palace or a palazzo
// is built here whole: the plaster field with its window openings cut through it, each opening's reveal back to the
// glass 0.2 m in, the glass with its white casement (a frame, a mullion, a transom), the travertine surround standing
// out of the wall, the head over it (a cap, a triangular or a segmental pediment), shutters (persiane) folded back
// on the wall or closed in the opening, doors on the street, the plinth, a string course at a floor's line and flat
// pilaster strips at the bay lines. What each block has is its style record (neighbours-style.ts, which says what
// each is drawn from); the number of floors and their heights are fitted to the wall's height in the LiDAR (the
// record's storeys scaled by at most a fifth either way, its repeated floor added or dropped to fit). Plain buffers
// (types.ts).
//
// ESTIMATED (not from a source): the glass's depth in the wall (0.2 m, inside the 0.15 to 0.25 m of a Roman
// window), the surround's projection (8 cm), the casement's bars (7 and 6 cm), the head's cornice (22 cm high,
// 12 cm past the surround), a pediment's rise (a fifth of its width; a segment's a quarter), the string course
// (28 cm high, 14 cm out). The bays are spread evenly along each wall rather than placed where the real windows are;
// which windows have shutters, and which stand open, is a hash of the block, the wall and the window.
import { Mesh, type V3 } from './geom';
import { site } from './frame';
import { groundY } from './levels';
import type { Floor, Head, Shutters, Style } from './neighbours-style';

const DEPTH = 0.2; // the glass, back from the wall's face
const PROUD = 0.08; // the surround, out of the wall
const CASE = 0.07; // the casement's frame; the mullion and the transom are a centimetre less
const BAND = { out: 0.14, tall: 0.28 };
const LESENE_OUT = 0.05;

/** One wall run in site coordinates: from (a0, s0) to (a1, s1), its outward normal (na, ns); the street at its middle
 *  (the floor lines are reckoned from it), the wall's foot at each end (under the paving, or on a lower roof), the
 *  top of its field (under the cornice), and what the wall is. */
export interface Run {
  a0: number; s0: number; a1: number; s1: number;
  na: number; ns: number;
  foot: number;
  foot0: number; foot1: number;
  free: number;
  /** standing on a lower roof: a set-back storey, a wing raised over its neighbour */
  onRoof: boolean;
  /** no openings (a party wall standing less than a storey or two over its neighbour's roof) */
  blank: boolean;
  /** on the ground and facing out: doors */
  street: boolean;
  /** the wall's texture offset along the building (context.ts) and a number of its own for the hashes */
  u0: number;
  seed: number;
}

export interface FrontMeshes {
  wall: Mesh;
  stone: Mesh;
  glass: Mesh;
  green: Mesh;
  brown: Mesh;
}

/** A small hash in [0, 1). */
export const hash = (...k: number[]): number => {
  let h = 2166136261;
  for (const v of k) {
    h ^= Math.floor(v * 7919) | 0;
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
  }
  return ((h >>> 0) % 100003) / 100003;
};

interface Row {
  y: number; // the floor line
  h: number;
  f: Floor | null;
  s: number; // the vertical scale
  ground: boolean;
}

/** The floors on a wall from the street: the ground floor and the record's floors, its repeated floor added or dropped
 *  so that the whole stands nearest the wall's height, then scaled to it (at most a fifth either way). */
function floorsFrom(st: Style, y: number, H: number): Row[] {
  const base = st.floors, rep = Math.min(st.repeat, base.length - 1);
  const lists: Floor[][] = [];
  for (let k = 0; k <= 14; k++) lists.push([...base.slice(0, rep + 1), ...Array(k).fill(base[rep]), ...base.slice(rep + 1)]);
  // dropped: the repeated one first, then from the top down, the first floor last
  const order = [rep, ...base.map((_, i) => base.length - 1 - i).filter((i) => i !== rep && i !== 0), 0].filter((v, i, a) => a.indexOf(v) === i);
  for (let d = 1; d <= base.length; d++) {
    const gone = new Set(order.slice(0, d));
    lists.push(base.filter((_, i) => !gone.has(i)));
  }
  let best: Floor[] = [], bestScore = Infinity, bestS = 1;
  for (const l of lists) {
    const tot = st.ground.h + l.reduce((a, f) => a + f.h, 0);
    const s = H / tot;
    const score = Math.abs(Math.log(s)) + (s < 0.8 ? 4 : 0);
    if (score < bestScore) { bestScore = score; best = l; bestS = s; }
  }
  const s = Math.min(1.2, Math.max(0.8, bestS));
  if (st.ground.h * s > H + 0.5) return [];
  const rows: Row[] = [{ y, h: st.ground.h * s, f: st.ground.win, s, ground: true }];
  let at = y + st.ground.h * s;
  for (const f of best) {
    if (at + f.h * s > y + H + 0.3) break;
    rows.push({ y: at, h: f.h * s, f, s, ground: false });
    at += f.h * s;
  }
  return rows;
}

/** How high a window's head stands over the surround. */
const headHeight = (head: Head, w: number, frame: number): number => {
  if (head === 'none') return 0;
  const cap = 0.22, span = w + 2 * frame + 0.24;
  return head === 'cap' ? cap : cap + span * (head === 'pediment' ? 0.2 : 0.25);
};

/** Builds one wall run whole (the plaster field with its openings, and everything on it). Returns its windows. */
export function front(st: Style, r: Run, m: FrontMeshes): number {
  const da = r.a1 - r.a0, ds = r.s1 - r.s0, len = Math.hypot(da, ds);
  const ua = da / len, us = ds / len;
  const P = (t: number, out: number, y: number): V3 => {
    const [x, z] = site(r.a0 + ua * t + r.na * out, r.s0 + us * t + r.ns * out);
    return [x, y, z];
  };
  const [nx, nz] = site(r.na, r.ns);
  const N: V3 = [nx, 0, nz];
  const [tx, tz] = site(ua, us);
  const T: V3 = [tx, 0, tz], mT: V3 = [-tx, 0, -tz];
  const up: V3 = [0, 1, 0], down: V3 = [0, -1, 0];
  const q = (mesh: Mesh, a: V3, b: V3, c: V3, d: V3, n: V3, u0: number, u1: number) => {
    const i = mesh.vert(a, n, r.u0 + u0, a[1]);
    mesh.vert(b, n, r.u0 + u1, b[1]);
    mesh.vert(c, n, r.u0 + u1, c[1]);
    mesh.vert(d, n, r.u0 + u0, d[1]);
    mesh.quad(i, i + 1, i + 2, i + 3);
  };
  // a flat rectangle on the wall's plane (or parallel to it), facing out
  const face = (mesh: Mesh, t0: number, t1: number, y0: number, y1: number, out: number) =>
    q(mesh, P(t0, out, y0), P(t1, out, y0), P(t1, out, y1), P(t0, out, y1), N, t0, t1);
  // a band along [t0, t1]: front, top and underside
  const band = (t0: number, t1: number, y: number, out: number, tall: number, mesh: Mesh) => {
    face(mesh, t0, t1, y, y + tall, out);
    q(mesh, P(t0, 0, y + tall), P(t1, 0, y + tall), P(t1, out, y + tall), P(t0, out, y + tall), up, t0, t1);
    q(mesh, P(t0, 0, y), P(t1, 0, y), P(t1, out, y), P(t0, out, y), down, t0, t1);
  };

  // the floors
  let rows: Row[] = [];
  const footTop = Math.max(r.foot0, r.foot1);
  if (!r.blank && len >= 2.5) {
    if (r.onRoof) {
      const H = r.free - footTop, f = st.upper;
      const n = Math.max(1, Math.round(H / f.h));
      const s = H / (n * f.h);
      if (H > f.h * 0.75 && s <= 1.4) for (let k = 0; k < n; k++) rows.push({ y: footTop + k * f.h * s, h: f.h * s, f, s: Math.min(1.2, s), ground: false });
    } else {
      rows = floorsFrom(st, r.foot, r.free - r.foot);
    }
  }

  // the bays
  const edge = 0.6;
  const nb = Math.max(1, Math.round((len - 2 * edge) / st.bay));
  const step = (len - 2 * edge) / nb;
  const centre = (k: number) => edge + step * (k + 0.5);
  const doorPhase = Math.floor(hash(r.seed, 7) * st.ground.doorEvery);
  const isDoor = (row: Row, k: number) => row.ground && r.street && st.ground.doorEvery > 0 && (k + doorPhase) % st.ground.doorEvery === 0 && nb > 1;

  // the openings of each row: [y0, y1] and the windows' spans
  interface Opening { t0: number; t1: number; k: number }
  const holes: { row: Row; y0: number; y1: number; f: Floor; open: Opening[] }[] = [];
  for (const row of rows) {
    const f = row.f;
    if (!f) continue;
    if (f.w + 2 * f.frame > step - 0.3) continue;
    const sill = f.sill * row.s;
    const head = headHeight(f.head, f.w, f.frame);
    const room = row.h - sill - f.frame - head - 0.35;
    const wh = Math.min(f.wh * row.s, room);
    if (wh < 0.55) continue;
    const y0 = row.y + sill, y1 = y0 + wh;
    if (y0 - f.frame < footTop + 0.1 || y1 + f.frame + head > r.free - 0.1) continue;
    const open: Opening[] = [];
    for (let k = 0; k < nb; k++) {
      if (isDoor(row, k)) continue;
      const c = centre(k);
      open.push({ t0: c - f.w / 2, t1: c + f.w / 2, k });
    }
    if (open.length) holes.push({ row, y0, y1, f, open });
  }

  // the wall's field, cut round the openings: bands between the rows, piers between the windows
  let below = -1; // -1: the wall's foot (sloped)
  const fieldBand = (yTop: number) => {
    if (below < 0) {
      q(m.wall, P(0, 0, r.foot0), P(len, 0, r.foot1), P(len, 0, yTop), P(0, 0, yTop), N, 0, len);
    } else if (yTop > below + 0.001) face(m.wall, 0, len, below, yTop, 0);
    below = yTop;
  };
  for (const h of holes) {
    fieldBand(h.y0);
    let t = 0;
    for (const o of h.open) {
      if (o.t0 > t + 0.001) face(m.wall, t, o.t0, h.y0, h.y1, 0);
      t = o.t1;
    }
    if (len > t + 0.001) face(m.wall, t, len, h.y0, h.y1, 0);
    below = h.y1;
  }
  fieldBand(r.free);

  // the plinth, the string courses and the pilaster strips
  if (!r.onRoof && st.base.h > 0) {
    const yt = r.foot + st.base.h, o = st.base.out;
    q(m.stone, P(0, o, r.foot0), P(len, o, r.foot1), P(len, o, yt), P(0, o, yt), N, 0, len);
    q(m.stone, P(0, 0, yt), P(len, 0, yt), P(len, o, yt), P(0, o, yt), up, 0, len);
  }
  for (const row of rows) if (!row.ground && row.f?.course) band(0, len, row.y - BAND.tall, BAND.out, BAND.tall, m.stone);
  const widest = holes.reduce((a, h) => Math.max(a, h.f.w + 2 * h.f.frame), 0);
  if (st.lesene > 0 && rows.length && step - widest >= st.lesene + 0.4) {
    const y0 = r.onRoof ? footTop : r.foot + st.base.h, y1 = r.free;
    for (let k = 1; k < nb; k++) {
      const t = edge + step * k, t0 = t - st.lesene / 2, t1 = t + st.lesene / 2;
      face(m.wall, t0, t1, y0, y1, LESENE_OUT);
      q(m.wall, P(t0, 0, y0), P(t0, LESENE_OUT, y0), P(t0, LESENE_OUT, y1), P(t0, 0, y1), mT, 0, LESENE_OUT);
      q(m.wall, P(t1, LESENE_OUT, y0), P(t1, 0, y0), P(t1, 0, y1), P(t1, LESENE_OUT, y1), T, 0, LESENE_OUT);
    }
  }

  // a head over a surround: a cap, and over it a triangular or a segmental pediment
  const crown = (t0: number, t1: number, cy: number, head: Head, k: number) => {
    if (head === 'none') return;
    const c0 = t0 - 0.12, c1 = t1 + 0.12, ct = 0.22, co = PROUD + 0.14;
    face(m.stone, c0, c1, cy, cy + ct, co);
    q(m.stone, P(c0, 0, cy), P(c1, 0, cy), P(c1, co, cy), P(c0, co, cy), down, c0, c1);
    q(m.stone, P(c0, co, cy), P(c0, 0, cy), P(c0, 0, cy + ct), P(c0, co, cy + ct), mT, 0, co);
    q(m.stone, P(c1, 0, cy), P(c1, co, cy), P(c1, co, cy + ct), P(c1, 0, cy + ct), T, 0, co);
    const kind = head === 'alt' ? (k % 2 === 0 ? 'pediment' : 'segment') : head === 'altS' ? (k % 2 === 0 ? 'segment' : 'pediment') : head;
    const py = cy + ct;
    if (kind === 'cap') {
      q(m.stone, P(c0, 0, py), P(c1, 0, py), P(c1, co, py), P(c0, co, py), up, c0, c1);
      return;
    }
    // the profile of the pediment's top, left to right
    const span = c1 - c0, mid = (c0 + c1) / 2;
    const pts: [number, number][] = [];
    if (kind === 'pediment') pts.push([c0, py], [mid, py + span * 0.2], [c1, py]);
    else {
      const rise = span * 0.25, R = (span * span / 4 + rise * rise) / (2 * rise), cyc = py + rise - R, a = Math.asin(span / 2 / R);
      for (let i = 0; i <= 8; i++) {
        const th = -a + (2 * a * i) / 8;
        pts.push([mid + R * Math.sin(th), cyc + R * Math.cos(th)]);
      }
    }
    // its face: a fan from the middle of its foot
    const ic = m.stone.vert(P(mid, co, py), N, mid, py);
    const ids = pts.map(([t, y]) => m.stone.vert(P(t, co, y), N, t, y));
    for (let i = 0; i + 1 < ids.length; i++) m.stone.tri(ic, ids[i], ids[i + 1]);
    // its slopes, back to the wall
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ta, ya] = pts[i], [tb, yb] = pts[i + 1];
      const l = Math.hypot(tb - ta, yb - ya);
      const n: V3 = [(-(yb - ya) / l) * T[0], (tb - ta) / l, (-(yb - ya) / l) * T[2]];
      q(m.stone, P(ta, 0, ya), P(ta, co, ya), P(tb, co, yb), P(tb, 0, yb), n, 0, l);
    }
  };

  // the windows
  let count = 0;
  for (const h of holes) {
    const { f, y0, y1 } = h;
    const fr = f.frame, out = fr > 0 ? PROUD : 0, rev = fr > 0 ? m.stone : m.wall;
    const sh: Shutters | null = f.shut !== undefined ? f.shut : st.shutters;
    const pier = step - f.w - 2 * fr;
    for (const o of h.open) {
      const { t0, t1, k } = o;
      count++;
      // the reveal, from the surround's face (or the wall's) back to the glass
      q(rev, P(t0, -DEPTH, y0), P(t1, -DEPTH, y0), P(t1, out, y0), P(t0, out, y0), up, t0, t1);
      q(rev, P(t0, out, y1), P(t1, out, y1), P(t1, -DEPTH, y1), P(t0, -DEPTH, y1), down, t0, t1);
      q(rev, P(t0, -DEPTH, y0), P(t0, out, y0), P(t0, out, y1), P(t0, -DEPTH, y1), T, y0, y1);
      q(rev, P(t1, out, y0), P(t1, -DEPTH, y0), P(t1, -DEPTH, y1), P(t1, out, y1), mT, y0, y1);
      // the surround: four strips standing out of the wall, the sill's underside, and the head
      if (fr > 0) {
        face(m.stone, t0 - fr, t1 + fr, y0 - fr, y0, PROUD);
        face(m.stone, t0 - fr, t1 + fr, y1, y1 + fr, PROUD);
        face(m.stone, t0 - fr, t0, y0, y1, PROUD);
        face(m.stone, t1, t1 + fr, y0, y1, PROUD);
        q(m.stone, P(t0 - fr, 0, y0 - fr), P(t1 + fr, 0, y0 - fr), P(t1 + fr, PROUD, y0 - fr), P(t0 - fr, PROUD, y0 - fr), down, t0, t1);
        crown(t0 - fr, t1 + fr, y1 + fr, f.head, k);
      }
      // shutters: closed in the opening, or open, folded back on the wall either side
      let closed = false;
      if (sh && hash(r.seed, h.row.y, k, 1) < sh.share) {
        const mesh = sh.colour === 'green' ? m.green : m.brown;
        const openHere = hash(r.seed, h.row.y, k, 2) < sh.open && pier >= f.w + 0.15;
        if (openHere) {
          const so = out + 0.025, half = f.w / 2;
          face(mesh, t0 - fr - 0.03 - half, t0 - fr - 0.03, y0, y1, so);
          face(mesh, t1 + fr + 0.03, t1 + fr + 0.03 + half, y0, y1, so);
        } else {
          closed = true;
          const gap = 0.012, mid = (t0 + t1) / 2;
          face(mesh, t0, mid - gap, y0, y1, -0.05);
          face(mesh, mid + gap, t1, y0, y1, -0.05);
          face(m.glass, mid - gap, mid + gap, y0, y1, -0.06);
        }
      }
      if (closed) continue;
      // the glass, and the casement over it: its frame, a mullion, and a transom on a tall window
      const g = -DEPTH, c = g + 0.02;
      face(m.glass, t0, t1, y0, y1, g);
      const mid = (t0 + t1) / 2, cw = CASE, bw = CASE - 0.01;
      face(m.stone, t0, t1, y0, y0 + cw, c);
      face(m.stone, t0, t1, y1 - cw, y1, c);
      face(m.stone, t0, t0 + cw, y0 + cw, y1 - cw, c);
      face(m.stone, t1 - cw, t1, y0 + cw, y1 - cw, c);
      const tall = y1 - y0 > 1.3;
      const ty = y0 + (y1 - y0) * 0.74;
      if (tall) face(m.stone, t0 + cw, t1 - cw, ty - bw / 2, ty + bw / 2, c);
      face(m.stone, mid - bw / 2, mid + bw / 2, y0 + cw, (tall ? ty - bw / 2 : y1 - cw), c);
    }
  }

  // the doors on the street: a dark leaf in a travertine surround, standing on the paving where it is
  for (const row of rows) {
    if (!row.ground) continue;
    for (let k = 0; k < nb; k++) {
      if (!isDoor(row, k)) continue;
      const c = centre(k), [dw0, dh0] = st.ground.door;
      const dw = Math.min(dw0, step - 1.0);
      if (dw < 1.0) continue;
      const [ga, gs] = [r.a0 + ua * c, r.s0 + us * c];
      const yb = groundY(ga, gs) - 0.05, dh = Math.min(dh0, row.h - 0.9 - (yb - r.foot));
      if (dh < 2.0) continue;
      const t0 = c - dw / 2, t1 = c + dw / 2, fr = 0.3;
      face(m.brown, t0, t1, yb, yb + dh, 0.03);
      face(m.stone, t0 - fr, t0, yb, yb + dh, PROUD);
      face(m.stone, t1, t1 + fr, yb, yb + dh, PROUD);
      face(m.stone, t0 - fr, t1 + fr, yb + dh, yb + dh + fr, PROUD);
      q(m.stone, P(t0 - fr, PROUD, yb), P(t0 - fr, 0, yb), P(t0 - fr, 0, yb + dh + fr), P(t0 - fr, PROUD, yb + dh + fr), mT, 0, PROUD);
      q(m.stone, P(t1 + fr, 0, yb), P(t1 + fr, PROUD, yb), P(t1 + fr, PROUD, yb + dh + fr), P(t1 + fr, 0, yb + dh + fr), T, 0, PROUD);
      crown(t0 - fr, t1 + fr, yb + dh + fr, 'cap', k);
    }
  }
  return count;
}
