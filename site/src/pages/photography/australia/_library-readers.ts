// The readers as Jack photographed them (November 6, 2026; the proxy's WOW, site-qjq, on Jack's "There's always
// something magical that we can add to any given page" and his ledger's "about 65 readers / two left in the edit"):
// the people at the desks in Untitled-6, the room full as he shot it, placed at their seats on the 1912 plan, drawn in
// the plan's own ink as small figures from above. Once the visitor's hand has lit the room they get up and leave one by
// one, as his edit removed them, walking out through the room's doors with a trail of footsteps, until the two he kept
// are left: the reader at her table and the man in orange asleep (_library-passage.ts runs them; _library-ink.ts draws a
// chair at every seat taken).
//
// How they were placed (approximate, as the plan's About says). A pinhole camera was fitted to Untitled-6 (the 2,200 px
// derivative) from its lit shades against the plan's lamps: 16 picked by hand (the reader's table's four, the right-hand
// desk's eight, four on the dais) and the rest matched by nearest neighbour, 15 px RMS over 37 shades; the D7500's 30 mm
// on DX. People were found with YOLOX-S (OpenCV Zoo, Apache 2.0) over overlapping tiles at three scales, each head
// carried back through the camera to a seated head's height (1.2 m) and put at the nearest free chair within 1.3 m;
// then every desk side and table was checked by eye against the photograph and corrected (two detections of one
// person merged, a reader on the left-hand desk moved off the reader's table, the standing visitors at the back left
// out, the rows of the far desks spread in the order they sit along them). 64 readers at the desks besides the reader
// herself (the ledger's "about 65"); the man in orange is from Untitled-7, at his own table (PLACES.sleeper), outside
// Untitled-6's frame.
//
// A seat's name: `d<k><side><i>` the long desk on the ray 22.5° + k·45°, its side (+ toward the next desk round), seat i
// from the dais (0) out (12); `t<k><t><side><i>` the table t (0 the inner one on the wedge's centre line, 1 and 2 the
// outer ones) in the wedge whose centre line is k·45°, its side (+ the side its axis turns toward), seat i from the
// dais end (0) out (2).
import { G, PLACES, tables } from './_library-plan';

export const SEATED = [
  // the reader's table (the west wedge's inner one): the woman in white and the man beside her, across from the reader
  't60+0', 't60+1',
  // the long desk at the left of the photograph (247.5°): its near side, and one behind its screen
  'd5+1', 'd5+3', 'd5+5', 'd5+7', 'd5+9', 'd5-2',
  // the table at the photograph's left edge
  't50+1',
  // the long desk across the middle (202.5°), its near side
  'd4+0', 'd4+4',
  // the long desk across the top left (157.5°)
  'd3+0', 'd3+2', 'd3+3', 'd3+5', 'd3+6', 'd3+7', 'd3+9', 'd3+10', 'd3+12', 'd3-0', 'd3-1',
  // the tables beyond it, top left
  't40+0', 't41+2', 't41-2', 't32-0', 't30+0', 't30-2', 't31+2', 't31-2',
  // the long desk running up from the dais (112.5°), both sides, and the tables beyond it
  'd2+4', 'd2+6', 'd2+8', 'd2+10', 'd2+12', 'd2-3', 'd2-5', 'd2-7', 'd2-9', 'd2-11',
  't22+0', 't22+1', 't21+2', 't20-1',
  // the long desk to the top right (67.5°)
  'd1+0', 'd1+4', 'd1+7', 'd1+9', 'd1-0',
  // the long desk at the right of the photograph (292.5°), crowded on both sides
  'd6-2', 'd6-3', 'd6-4', 'd6-5', 'd6-6', 'd6-7', 'd6-8', 'd6-9', 'd6+2', 'd6+3', 'd6+4', 'd6+5', 'd6+6', 'd6+7',
  // the one at the photograph's right edge, by the dais (337.5°)
  'd7-1',
] as const;

const D = Math.PI / 180;
export interface Seat {
  id: string;
  /** the chair, plan units */
  x: number;
  y: number;
  /** unit vector the sitter faces (toward the desk) */
  fx: number;
  fy: number;
  kind: 'desk' | 'table';
  /** the wedge its side opens onto (centre line w·45°) */
  w: number;
  /** desks: the seat's distance along the ray; tables: the table's centre and axis */
  u: number;
  table?: { x: number; y: number; deg: number; t: number };
  side: 1 | -1;
}

/** Every seat on the plan by name (the chairs as _library-ink.ts draws them, before its own small jitter). */
export function seatAt(id: string): Seat | null {
  const m = /^d(\d)([+-])(\d+)$/.exec(id);
  if (m) {
    const k = +m[1];
    const s = (m[2] === '+' ? 1 : -1) as 1 | -1;
    const i = +m[3];
    const a = (22.5 + k * 45) * D;
    const u = G.seat0 + (i + 0.5) * G.seat;
    const off = s * (G.deskHalf + 0.018);
    return { id, x: Math.cos(a) * u - Math.sin(a) * off, y: Math.sin(a) * u + Math.cos(a) * off, fx: Math.sin(a) * s, fy: -Math.cos(a) * s, kind: 'desk', w: s > 0 ? (k + 1) % 8 : k, u, side: s };
  }
  const n = /^t(\d)(\d)([+-])(\d)$/.exec(id);
  if (!n) return null;
  const k = +n[1];
  const tt = +n[2];
  const s = (n[3] === '+' ? 1 : -1) as 1 | -1;
  const i = +n[4];
  const tb = tables().find((x) => x.k === k && x.t === tt)!;
  const a = tb.deg * D;
  const rc = Math.hypot(tb.x, tb.y);
  const along = rc - G.tableHalfLen + (i + 0.5) * ((2 * G.tableHalfLen) / 3);
  const off = s * (G.tableHalf + 0.018);
  return { id, x: Math.cos(a) * along - Math.sin(a) * off, y: Math.sin(a) * along + Math.cos(a) * off, fx: Math.sin(a) * s, fy: -Math.cos(a) * s, kind: 'table', w: k, u: along, table: { x: tb.x, y: tb.y, deg: tb.deg, t: tt }, side: s };
}

/** The two the edit kept, as figures: the reader at her table (facing it, from its north side) and the sleeper,
 *  head down on his table (PLACES). */
export const KEPT = {
  reader: { x: PLACES.reader.x, y: PLACES.reader.y, fx: 1, fy: 0 },
  sleeper: { x: PLACES.sleeper.x, y: PLACES.sleeper.y, fx: 0, fy: 1 },
};

// --- the way out ------------------------------------------------------------------------------------------------
// From the chair: back out of it, along the aisle behind the row (clear of the tables between the desks: the long
// desks' chairs end 0.07 from the desk's spine, a wedge's outer tables begin 0.14 from it), out to the room's wall
// and through the nearest door of the face the aisle opens onto: the four main faces (0°, 90°, 180°, 270°) a door in
// the middle, the four diagonal ones a door at each end (_library-ink.ts: between the thin wall, which ends 0.273
// along the face, and the corner pier at 0.32). The last stretch runs through the wall into the annulus, where the
// figure fades.
const onFace = (f: number, r: number, t: number): [number, number] => {
  const a = f * 45 * D;
  return [Math.cos(a) * r - Math.sin(a) * t, Math.sin(a) * r + Math.cos(a) * t];
};
const DIAG_DOOR = 0.2965;

export function wayOut(s: Seat): [number, number][] {
  const pts: [number, number][] = [[s.x, s.y]];
  const back = (d: number): [number, number] => [s.x - s.fx * d, s.y - s.fy * d];
  pts.push(back(0.03));
  const w = s.w;
  const main = w % 2 === 0;
  if (s.kind === 'desk') {
    // the aisle behind the row: 0.1 from the desk's spine, out to near the wall
    const k = /^d(\d)/.exec(s.id)![1];
    const a = (22.5 + +k * 45) * D;
    const lane = (u: number): [number, number] => [Math.cos(a) * u + s.fx * -0.1, Math.sin(a) * u + s.fy * -0.1];
    pts.push(lane(s.u));
    // (toward the corner the desk points at: the diagonal faces' door is right there; the main faces' in the middle)
    const tside = s.side > 0 ? -1 : 1;
    if (main) {
      pts.push(lane(0.8));
      pts.push(onFace(w, 0.945, tside * 0.17));
      pts.push(onFace(w, 0.96, 0));
      pts.push(onFace(w, 1.0, 0));
      pts.push(onFace(w, 1.14, 0));
    } else {
      pts.push(lane(0.86));
      pts.push(onFace(w, 0.97, tside * DIAG_DOOR));
      pts.push(onFace(w, 1.0, tside * DIAG_DOOR));
      pts.push(onFace(w, 1.12, tside * DIAG_DOOR));
    }
  } else {
    const tb = s.table!;
    const a = tb.deg * D;
    const e: [number, number] = [Math.cos(a), Math.sin(a)];
    const lat = (along: number, off: number): [number, number] => [e[0] * along - e[1] * off, e[1] * along + e[0] * off];
    const rc = Math.hypot(tb.x, tb.y);
    const off = s.side * (G.tableHalf + 0.05);
    pts.push(lat(s.u, off));
    pts.push(lat(rc + G.tableHalfLen + 0.03, off));
    if (tb.t === 0) {
      // the inner table: round its outer end to the corridor on the centre line, between the outer two
      pts.push(lat(rc + G.tableHalfLen + 0.06, 0));
      if (main) {
        pts.push(onFace(w, 1.0, 0));
        pts.push(onFace(w, 1.14, 0));
      } else {
        const ts = s.side > 0 ? 1 : -1;
        pts.push(onFace(w, 0.925, 0));
        pts.push(onFace(w, 0.965, ts * 0.18));
        pts.push(onFace(w, 0.98, ts * DIAG_DOOR));
        pts.push(onFace(w, 1.0, ts * DIAG_DOOR));
        pts.push(onFace(w, 1.12, ts * DIAG_DOOR));
      }
    } else {
      const ts = tb.t === 1 ? -1 : 1;
      if (main) {
        pts.push(onFace(w, 0.945, ts * 0.12));
        pts.push(onFace(w, 0.96, 0));
        pts.push(onFace(w, 1.0, 0));
        pts.push(onFace(w, 1.14, 0));
      } else {
        pts.push(onFace(w, 0.96, ts * 0.2));
        pts.push(onFace(w, 0.98, ts * DIAG_DOOR));
        pts.push(onFace(w, 1.0, ts * DIAG_DOOR));
        pts.push(onFace(w, 1.12, ts * DIAG_DOOR));
      }
    }
  }
  return pts;
}

// --- the figures, drawn ---------------------------------------------------------------------------------------------
// Each reader from above in the sheet's ink, as a draughtsman marks a person on a plan: the shoulders an oval across
// the chair, the head a small circle a little forward, the arms to the desk's edge; the sleeper's head down on his
// arms on the table. They are drawn in with the rest of the sheet, its last strokes (2.3 to 2.95 s of DRAW_S). Leaving,
// a reader stands back from the chair and walks out along wayOut() at an easy pace, a footstep left every stride that
// fades behind, and fades as it passes through the wall. They leave from the far side of the room in toward the
// reader (each one's distance from her, and a scatter), the first few a second apart, then quicker, the two at her own
// table last; the reader and the sleeper stay.
const INK = '236 228 210';
const STRIDE = 0.026; // plan units between footsteps (left, right)
const SPEED = 0.32; // plan units a second
const STAND_S = 0.5;
const STEP_FADE = 2.4; // seconds a footstep takes to fade

export interface ReadersLayout {
  cssW: number;
  cssH: number;
  cx: number;
  cy: number;
  apo: number;
  dpr: number;
}

interface Person {
  x: number;
  y: number;
  fx: number;
  fy: number;
  /** the way out, its points and the length along it to each */
  path: [number, number][];
  at: number[];
  len: number;
  /** drawing clock (s) its strokes are put down */
  d0: number;
  /** exit clock (s) it gets up; Infinity: stays */
  leave: number;
  kept?: 'reader' | 'sleeper';
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** The exit's schedule: when each of `n` leaves (s after the exit begins), the first a second apart, then quicker. */
export function leaveTimes(n: number): number[] {
  const out: number[] = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    out.push(t);
    t += 0.18 + 1.0 * Math.pow(0.86, i);
  }
  return out;
}

export function makeReaders(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  const R = rng(1912);
  const seats = SEATED.map((id) => seatAt(id)).filter((s): s is Seat => !!s);
  const people: Person[] = seats.map((s) => {
    const path = wayOut(s);
    const at = [0];
    for (let i = 1; i < path.length; i++) at.push(at[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    return { x: s.x, y: s.y, fx: s.fx, fy: s.fy, path, at, len: at[at.length - 1], d0: 2.3 + R() * 0.55, leave: Infinity };
  });
  // the order out: far from the reader first, scattered; her own table's two last
  const rd = KEPT.reader;
  const key = people.map((p, i) => ({ i, k: -Math.hypot(p.x - rd.x, p.y - rd.y) + (R() - 0.5) * 0.45 + (/^t60/.test(seats[i].id) ? 9 : 0) }));
  key.sort((a, b) => a.k - b.k);
  const times = leaveTimes(key.length);
  key.forEach(({ i }, n) => (people[i].leave = times[n]));
  const kept: Person[] = (['reader', 'sleeper'] as const).map((k) => ({ ...KEPT[k], path: [], at: [], len: 0, d0: k === 'reader' ? 2.5 : 2.6, leave: Infinity, kept: k }));
  const all = [...people, ...kept];
  const lastLeave = times[times.length - 1] ?? 0;
  const maxLen = Math.max(0, ...people.map((p) => p.len));
  /** exit clock by which everyone who leaves is gone and their steps have faded */
  const exitDone = lastLeave + STAND_S + maxLen / SPEED + STEP_FADE + 0.2;

  let L: ReadersLayout | null = null;
  const toS = (x: number, y: number): [number, number] => [L!.cx + x * L!.apo, L!.cy - y * L!.apo];

  /** where a leaver is on its way at exit clock `e`: plan point, heading, and how far along (null: still seated) */
  const where = (p: Person, e: number): { x: number; y: number; hx: number; hy: number; s: number } | null => {
    const u = e - p.leave;
    if (u <= 0) return null;
    // standing: back along the first stretch (the chair pushed out) in STAND_S, then walking at SPEED
    const first = p.at[1];
    const s = u < STAND_S ? first * (u / STAND_S) * (u / STAND_S) : first + (u - STAND_S) * SPEED;
    if (s >= p.len) return { x: p.path[p.path.length - 1][0], y: p.path[p.path.length - 1][1], hx: 0, hy: 0, s: p.len };
    let i = 1;
    while (i < p.at.length - 1 && p.at[i] < s) i++;
    const a = p.path[i - 1];
    const b = p.path[i];
    const f = (s - p.at[i - 1]) / Math.max(1e-6, p.at[i] - p.at[i - 1]);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dl = Math.hypot(dx, dy) || 1;
    // (getting up the reader still faces the desk; then the way it walks)
    const hx = s < first ? p.fx : dx / dl;
    const hy = s < first ? p.fy : dy / dl;
    return { x: a[0] + dx * f, y: a[1] + dy * f, hx, hy, s };
  };
  const pointAt = (p: Person, s: number): [number, number, number, number] => {
    let i = 1;
    while (i < p.at.length - 1 && p.at[i] < s) i++;
    const a = p.path[i - 1];
    const b = p.path[i];
    const f = (s - p.at[i - 1]) / Math.max(1e-6, p.at[i] - p.at[i - 1]);
    const dl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, (b[0] - a[0]) / dl, (b[1] - a[1]) / dl];
  };

  /** one figure from above at plan point x, y facing hx, hy; `grow` 0..1 the pen putting it down; `walk` a stride's
   *  phase while walking (null seated); `sleep` the sleeper's pose */
  const figure = (x: number, y: number, hx: number, hy: number, alpha: number, grow: number, walk: number | null, sleep = false) => {
    if (alpha <= 0.01 || grow <= 0) return;
    const k = L!.apo;
    const [sx, sy] = toS(x, y);
    // the figure's frame in screen px: forward (hx, hy) and across, y down on the screen
    const fx = hx;
    const fy = -hy;
    const ax = -fy;
    const ay = fx;
    const P = (along: number, across: number): [number, number] => [sx + (fx * along + ax * across) * k, sy + (fy * along + ay * across) * k];
    ctx.strokeStyle = `rgb(${INK} / ${(0.92 * alpha).toFixed(3)})`;
    ctx.fillStyle = `rgb(${INK} / ${(0.62 * alpha).toFixed(3)})`;
    ctx.lineWidth = 1;
    const sway = walk === null ? 0 : Math.sin(walk * Math.PI) * 0.0012;
    // the shoulders: an oval across
    const sc = P(0.003, sway);
    ctx.beginPath();
    ctx.ellipse(sc[0], sc[1], 0.0108 * k, 0.0054 * k, Math.atan2(ay, ax), 0, Math.PI * 2 * Math.min(1, grow * 1.6));
    ctx.stroke();
    if (grow < 0.35) return;
    // the arms: forward to the desk (seated), folded under the head (asleep), at the sides (walking)
    ctx.beginPath();
    for (const s of [-1, 1]) {
      if (walk !== null) {
        const sw = Math.sin(walk * Math.PI + (s > 0 ? 0 : Math.PI)) * 0.004;
        const a0 = P(0.003, s * 0.0098);
        const a1 = P(0.003 + sw, s * 0.0112);
        ctx.moveTo(a0[0], a0[1]);
        ctx.lineTo(a1[0], a1[1]);
      } else if (sleep) {
        const a0 = P(0.004, s * 0.0084);
        const a1 = P(0.017, s * 0.0068);
        const a2 = P(0.02, -s * 0.002);
        ctx.moveTo(a0[0], a0[1]);
        ctx.quadraticCurveTo(a1[0], a1[1], a2[0], a2[1]);
      } else {
        const a0 = P(0.0045, s * 0.0098);
        const a1 = P(0.0175, s * 0.006);
        ctx.moveTo(a0[0], a0[1]);
        ctx.lineTo(a1[0], a1[1]);
      }
    }
    ctx.stroke();
    if (grow < 0.6) return;
    // the head: a little forward of the shoulders (on the arms, asleep)
    const hc = P(sleep ? 0.0175 : 0.0062, sway);
    ctx.beginPath();
    ctx.arc(hc[0], hc[1], 0.0064 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };

  const draw = (dclock: number, eclock: number | null): boolean => {
    if (!L) return false;
    const { dpr, cssW, cssH } = L;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const e = eclock ?? -1;
    let moving = dclock < 3.2;
    for (const p of all) {
      const grow = Math.min(1, Math.max(0, (dclock - p.d0) / 0.22));
      if (grow <= 0) continue;
      const w = eclock === null || p.kept ? null : where(p, e);
      if (!w) {
        figure(p.x, p.y, p.fx, p.fy, 1, grow, null, p.kept === 'sleeper');
        continue;
      }
      // its footsteps so far, each fading from when it was put down
      const walked = Math.max(0, w.s - p.at[1]);
      const nSteps = Math.floor(walked / STRIDE);
      const tNow = e - p.leave - STAND_S;
      for (let n = 1; n <= nSteps; n++) {
        const sAt = p.at[1] + n * STRIDE;
        const age = tNow - (n * STRIDE) / SPEED;
        const fade = 1 - age / STEP_FADE;
        if (fade <= 0) continue;
        // (none past the wall's inner face: the last stretch is through the door)
        if (sAt > p.len - 0.13) break;
        const [x, y, hx, hy] = pointAt(p, sAt);
        const side = n % 2 ? 1 : -1;
        const [qx, qy] = toS(x - hy * side * 0.0048, y + hx * side * 0.0048);
        ctx.fillStyle = `rgb(${INK} / ${(0.62 * fade).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(qx, qy, 0.0048 * L.apo, 0.0024 * L.apo, Math.atan2(-hy, hx), 0, Math.PI * 2);
        ctx.fill();
      }
      if (w.s < p.len) {
        // fading out through the door
        const a = Math.min(1, (p.len - w.s) / 0.1);
        const walking = w.s >= p.at[1] ? (w.s - p.at[1]) / STRIDE : null;
        figure(w.x, w.y, w.hx, w.hy, a, 1, walking);
      }
      moving = true;
    }
    return moving || (eclock !== null && eclock < exitDone);
  };

  return {
    layout(lay: ReadersLayout) {
      L = lay;
      canvas.width = Math.round(lay.cssW * lay.dpr);
      canvas.height = Math.round(lay.cssH * lay.dpr);
      canvas.style.width = `${lay.cssW}px`;
      canvas.style.height = `${lay.cssH}px`;
    },
    /** the readers at drawing clock `dclock` and exit clock `eclock` (null before the exit); true while anything moves */
    draw,
    /** the photograph's edit: only the two kept */
    drawKept() {
      if (!L) return;
      ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
      ctx.clearRect(0, 0, L.cssW, L.cssH);
      ctx.lineCap = 'round';
      for (const p of kept) figure(p.x, p.y, p.fx, p.fy, 1, 1, null, p.kept === 'sleeper');
    },
    count: people.length,
    exitDone,
    /** how many are seated, walking and gone at exit clock `e` */
    tally(e: number | null) {
      let seated = 0;
      let walking = 0;
      let gone = 0;
      for (const p of people) {
        const w = e === null ? null : where(p, e);
        if (!w) seated++;
        else if (w.s >= p.len) gone++;
        else walking++;
      }
      return { seated, walking, gone, kept: kept.length };
    },
    /** the lamps by each reader's seat (indices into `lamps`): the shade on the reader's side at the nearest post */
    seatLamps(lamps: { x: number; y: number; dx: number; dy: number }[]): number[] {
      const out = new Set<number>();
      for (const s of seats) {
        let best = -1;
        let bd = Infinity;
        lamps.forEach((l, i) => {
          // the shade faces the sitter (its pool falls toward them)
          if (l.dx * -s.fx + l.dy * -s.fy < 0.5) return;
          const d = Math.hypot(l.x - s.x, l.y - s.y);
          if (d < bd) {
            bd = d;
            best = i;
          }
        });
        if (best >= 0 && bd < 0.09) out.add(best);
      }
      return [...out];
    },
    seatIds: () => seats.map((s) => s.id),
  };
}
