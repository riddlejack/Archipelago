// The ice's one shared crack network (Abisko, the ice-fishing and lake sub-sections). No DOM: the painter
// (paint.ts) reads it.
//
// - Every fracture (a click, a dwell, a drag) nucleates at a point, and its cracks propagate in steps of a
//   few pixels through a spatial hash of every live segment. A tip that meets another crack stops on it
//   (a T-junction); approaching one, it turns to meet it nearly square, as a crack running into a free
//   surface does; meeting one at a shallow angle, it may run alongside for a while and then hook into it.
//   Nothing crosses. The fragments between cracks are the plates.
// - Primaries run long and nearly straight: a slowly wandering curvature, small sudden kinks, now and then
//   an en-echelon step to one side; fast tips bifurcate at 20° to 50°. Secondaries start from points on
//   earlier cracks nearly square to them and mostly end on a neighbour, closing plates; hairlines are short.
//   Tips run fast and slow down, with occasional jumps.
// - Stress memory: every segment relieves a coarse field around it. A new fracture where the field is
//   relieved makes fewer and shorter primaries (most run into the network and stop), extends nearby tips,
//   or branches off the nearest crack. Seeds mix position, time and a counter, so no two are alike.
// - A dwell feeds energy: more primaries one after another, longer runs, then secondaries, hairlines, and
//   (read by the painter) feathering and a slowly clearing window of black ice.
// - Healing: a fracture left alone lingers, then heals; its segments leave the hash at once (welded ice can
//   be cracked again) and the painter frosts it over. Caps on segments and fractures heal the oldest early.

import { rng, mix, gauss, angDiff, type Rand } from './noise';

export interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  c: Crack;
}

export type Kind = 'click' | 'dwell' | 'trail';

export interface Crack {
  id: number;
  g: Group;
  /** 0 primary, 1 secondary, 2 hairline */
  rank: number;
  /** flat x, y (document px) */
  pts: number[];
  /** trace width and plane depth at each point, px */
  ws: number[];
  ds: number[];
  /** the plane's tilt off vertical at each point (a share of the depth, signed) */
  ts: number[];
  heading: number;
  turn: number;
  speed: number;
  v0: number;
  vmin: number;
  tau: number;
  budget: number;
  len: number;
  /** length carried over from the crack this one continues (en echelon), for the taper */
  lenOff: number;
  /** 0 growing, 1 stopped by its budget (a dwell may feed it), 2 dead (arrested, or out of the ice) */
  state: number;
  start: number;
  acc: number;
  next: number;
  /** while shorter than this, hits within ORIGIN_R of the origin, and on `skip`, do not count */
  ox: number;
  oy: number;
  skip: Crack | null;
  skipLen: number;
  follow: number;
  followA: number;
  followed: boolean;
  hook: boolean;
  w0: number;
  d0: number;
  lw: number;
  tilt0: number;
  tiltF: number;
  tiltP: number;
  stepLen: number;
  kinkP: number;
  echelonP: number;
  branchP: number;
  jumpP: number;
  wob: number;
  turnSig: number;
  turnMax: number;
  /** a dwell primary's share of the fracture's reach */
  share: number;
  segs: Seg[];
  r: Rand;
  /** the painter's state (stamped vertices, bounds, the heal path) */
  paint?: unknown;
}

export interface Group {
  id: number;
  kind: Kind;
  x: number;
  y: number;
  born: number;
  last: number;
  energy: number;
  relief: number;
  cracks: Crack[];
  prim: Crack[];
  r: Rand;
  nPrim: number;
  made: number;
  Lmax: number;
  /** heal progress 0..1; healAt is the sim time it started, −1 before */
  heal: number;
  healAt: number;
  healFast: boolean;
  secAcc: number;
  hairAcc: number;
  secMade: number;
  hairMade: number;
  ringLeft: number;
  ringAt: number;
  /** feathering levels reached (the painter stamps each once) */
  feather: number;
  /** black ice: its radius and how far it is open (0..1) */
  win: { R: number; open: number; shutAt: number } | null;
  /** a drag: the crack being pulled, and where it last stopped on another */
  cur: Crack | null;
  stopX: number;
  stopY: number;
  /** pinned for a debug capture: no healing */
  pinned: boolean;
  /** the ghost pointer's (components/room/ghost.ts): drawn at half strength, gone soon after the pointer */
  ghost: boolean;
}

const CELL = 24;
const RCELL = 32;
const ORIGIN_R = 7;
const MAX_SEGS = 3200;
const MAX_GROUPS = 20;
const LINGER: Record<Kind, number> = { click: 14, dwell: 11, trail: 9 };
export const HEAL_S = 6;
const FAST_S = 1.4;
/** a ghost's fracture (Jack, November 5, 2026: "a ghost crack that kind of vanishes quicker than a normal crack from
 *  someone would, or maybe it's at like half opacity"): it lingers GHOST_LINGER s after its last growth, not LINGER's
 *  9 to 14, and heals over GHOST_HEAL_S, not HEAL_S */
const GHOST_LINGER = 2.2;
const GHOST_HEAL_S = 2.4;
/** energy (s of dwell) at which each next primary appears */
const DWELL_PRIM = [0, 0.18, 0.5, 0.95, 1.5, 2.2, 3.1, 4.2];
/** feathering levels: by energy for a dwell, by seconds since birth for a click */
const DWELL_FEATHER = [2.2, 4.2, 6.6];
const CLICK_FEATHER = [0.5, 1.4];

export class Network {
  t = 0;
  S = 1;
  groups: Group[] = [];
  active: Crack[] = [];
  segTotal = 0;
  private hash = new Map<number, Seg[]>();
  private relief = new Float32Array(0);
  private rcols = 0;
  private rrows = 0;
  private bx0 = 0;
  private by0 = 0;
  private bx1 = 0;
  private by1 = 0;
  private nextId = 1;
  private counter = 0;
  /** the clock mixed into seeds (a debug capture fixes it) */
  seedClock: () => number = () => performance.now();
  /** fractures begun while this is set are the ghost pointer's (Group.ghost) */
  ghosting = false;

  /** The ice's extent (document px). Clears the network. */
  setBounds(x0: number, y0: number, x1: number, y1: number, S: number) {
    this.bx0 = x0;
    this.by0 = y0;
    this.bx1 = x1;
    this.by1 = y1;
    this.S = S;
    this.rcols = Math.ceil((x1 - x0) / RCELL) + 2;
    this.rrows = Math.ceil((y1 - y0) / RCELL) + 2;
    this.reset();
  }

  reset() {
    this.groups.length = 0;
    this.active.length = 0;
    this.hash.clear();
    this.segTotal = 0;
    this.relief = new Float32Array(this.rcols * this.rrows);
  }

  get busy() {
    return this.groups.length > 0;
  }

  // --- the spatial hash ---
  private key(cx: number, cy: number) {
    return cy * 2048 + cx;
  }
  private addSeg(s: Seg) {
    const x0 = Math.floor(Math.min(s.ax, s.bx) / CELL);
    const x1 = Math.floor(Math.max(s.ax, s.bx) / CELL);
    const y0 = Math.floor(Math.min(s.ay, s.by) / CELL);
    const y1 = Math.floor(Math.max(s.ay, s.by) / CELL);
    for (let cy = y0; cy <= y1; cy++)
      for (let cx = x0; cx <= x1; cx++) {
        const k = this.key(cx, cy);
        const l = this.hash.get(k);
        if (l) l.push(s);
        else this.hash.set(k, [s]);
      }
    this.segTotal++;
  }
  private removeSeg(s: Seg) {
    const x0 = Math.floor(Math.min(s.ax, s.bx) / CELL);
    const x1 = Math.floor(Math.max(s.ax, s.bx) / CELL);
    const y0 = Math.floor(Math.min(s.ay, s.by) / CELL);
    const y1 = Math.floor(Math.max(s.ay, s.by) / CELL);
    for (let cy = y0; cy <= y1; cy++)
      for (let cx = x0; cx <= x1; cx++) {
        const k = this.key(cx, cy);
        const l = this.hash.get(k);
        if (!l) continue;
        const i = l.indexOf(s);
        if (i >= 0) l.splice(i, 1);
        if (!l.length) this.hash.delete(k);
      }
    this.segTotal--;
  }
  private ignored(s: Seg, c: Crack) {
    if (s.c === c) return true;
    if (c.len < c.skipLen && s.c === c.skip) return true;
    return false;
  }
  /** The first segment the step a→b crosses, as the share u of the step, or null. */
  hit(ax: number, ay: number, bx: number, by: number, c: Crack): { u: number; s: Seg } | null {
    const x0 = Math.floor((Math.min(ax, bx) - 1) / CELL);
    const x1 = Math.floor((Math.max(ax, bx) + 1) / CELL);
    const y0 = Math.floor((Math.min(ay, by) - 1) / CELL);
    const y1 = Math.floor((Math.max(ay, by) + 1) / CELL);
    let best: { u: number; s: Seg } | null = null;
    const rx = bx - ax;
    const ry = by - ay;
    const young = c.len < 14 * this.S;
    for (let cy = y0; cy <= y1; cy++)
      for (let cx = x0; cx <= x1; cx++) {
        const l = this.hash.get(this.key(cx, cy));
        if (!l) continue;
        for (const s of l) {
          if (this.ignored(s, c)) continue;
          const sx = s.bx - s.ax;
          const sy = s.by - s.ay;
          const den = rx * sy - ry * sx;
          if (Math.abs(den) < 1e-9) continue;
          const qx = s.ax - ax;
          const qy = s.ay - ay;
          const u = (qx * sy - qy * sx) / den;
          const v = (qx * ry - qy * rx) / den;
          if (u < 0 || u > 1 || v < 0 || v > 1) continue;
          if (young) {
            const ix = ax + rx * u;
            const iy = ay + ry * u;
            if (Math.hypot(ix - c.ox, iy - c.oy) < ORIGIN_R * this.S) continue;
          }
          if (!best || u < best.u) best = { u, s };
        }
      }
    return best;
  }
  /** The nearest segment within rad of (x, y), with its closest point. */
  nearest(x: number, y: number, rad: number, c: Crack | null): { s: Seg; d: number; px: number; py: number } | null {
    const x0 = Math.floor((x - rad) / CELL);
    const x1 = Math.floor((x + rad) / CELL);
    const y0 = Math.floor((y - rad) / CELL);
    const y1 = Math.floor((y + rad) / CELL);
    let best: { s: Seg; d: number; px: number; py: number } | null = null;
    for (let cy = y0; cy <= y1; cy++)
      for (let cx = x0; cx <= x1; cx++) {
        const l = this.hash.get(this.key(cx, cy));
        if (!l) continue;
        for (const s of l) {
          if (c && this.ignored(s, c)) continue;
          const sx = s.bx - s.ax;
          const sy = s.by - s.ay;
          const L2 = sx * sx + sy * sy || 1;
          const k = Math.max(0, Math.min(1, ((x - s.ax) * sx + (y - s.ay) * sy) / L2));
          const px = s.ax + sx * k;
          const py = s.ay + sy * k;
          if (c && c.len < 14 * this.S && Math.hypot(px - c.ox, py - c.oy) < ORIGIN_R * this.S) continue;
          const d = Math.hypot(px - x, py - y);
          if (d <= rad && (!best || d < best.d)) best = { s, d, px, py };
        }
      }
    return best;
  }

  // --- stress memory ---
  private rIndex(x: number, y: number) {
    const cx = Math.floor((x - this.bx0) / RCELL) + 1;
    const cy = Math.floor((y - this.by0) / RCELL) + 1;
    if (cx < 0 || cy < 0 || cx >= this.rcols || cy >= this.rrows) return -1;
    return cy * this.rcols + cx;
  }
  private addRelief(x: number, y: number, k: number) {
    const i = this.rIndex(x, y);
    if (i < 0) return;
    const c = this.rcols;
    this.relief[i] += k;
    for (const j of [i - 1, i + 1, i - c, i + c]) if (j >= 0 && j < this.relief.length) this.relief[j] += k * 0.45;
  }
  /** How relieved the ice is around (x, y): about 0 untouched, 1 or more beside a fracture's node. */
  reliefAt(x: number, y: number) {
    const i = this.rIndex(x, y);
    if (i < 0) return 0;
    const c = this.rcols;
    let s = 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const j = i + dy * c + dx;
        if (j >= 0 && j < this.relief.length) s += this.relief[j] * (dx === 0 && dy === 0 ? 2 : 1);
      }
    return s / 10;
  }
  private reliefK(rank: number) {
    return rank === 0 ? 0.075 : rank === 1 ? 0.045 : 0.015;
  }

  // --- making ---
  private group(kind: Kind, x: number, y: number): Group {
    const seed = mix(x * 7.31, y * 3.17, this.seedClock() * 13, ++this.counter, kind.length);
    const g: Group = {
      id: this.nextId++,
      kind,
      x,
      y,
      born: this.t,
      last: this.t,
      energy: 0,
      relief: Math.min(1.2, this.reliefAt(x, y)),
      cracks: [],
      prim: [],
      r: rng(seed),
      nPrim: 0,
      made: 0,
      Lmax: 0,
      heal: 0,
      healAt: -1,
      healFast: false,
      secAcc: 0,
      hairAcc: 0,
      secMade: 0,
      hairMade: 0,
      ringLeft: 0,
      ringAt: 0,
      feather: 0,
      win: null,
      cur: null,
      stopX: NaN,
      stopY: NaN,
      pinned: false,
      ghost: this.ghosting,
    };
    this.groups.push(g);
    this.caps();
    return g;
  }

  private crack(g: Group, rank: number, x: number, y: number, heading: number, o: Partial<Crack> = {}): Crack {
    const S = this.S;
    const r = rng(mix(g.id, g.cracks.length, x * 5.1, y * 2.3));
    const c: Crack = {
      id: this.nextId++,
      g,
      rank,
      pts: [x, y],
      ws: [0],
      ds: [0],
      ts: [0],
      heading,
      turn: 0,
      speed: 600 * S,
      v0: 600 * S,
      vmin: 40 * S,
      tau: 0.5,
      budget: 100 * S,
      len: 0,
      lenOff: 0,
      state: 0,
      start: this.t,
      acc: 0,
      next: 0,
      ox: x,
      oy: y,
      skip: null,
      skipLen: 0,
      follow: 0,
      followA: 0,
      followed: false,
      hook: false,
      w0: rank === 0 ? 2.4 : rank === 1 ? 1.3 : 0.6,
      d0: (rank === 0 ? 13 : rank === 1 ? 6.5 : 2.4) * S,
      lw: (rank === 0 ? 240 : rank === 1 ? 90 : 30) * S,
      tilt0: (r() - 0.5) * 0.9,
      tiltF: (0.008 + r() * 0.02) / S,
      tiltP: r() * 6.28,
      stepLen: (rank === 0 ? 9 : rank === 1 ? 6.5 : 4.5) * S,
      kinkP: (rank === 0 ? 0.006 : rank === 1 ? 0.012 : 0.02) / S,
      echelonP: rank === 0 ? 0.0014 / S : 0,
      branchP: (rank === 0 ? 0.0032 : rank === 1 ? 0.004 : 0) / S,
      jumpP: rank === 0 ? 1.1 : 0.5,
      wob: rank === 0 ? 0.012 : rank === 1 ? 0.03 : 0.06,
      turnSig: rank === 0 ? 0.00025 : rank === 1 ? 0.0006 : 0.0012,
      turnMax: (rank === 0 ? 0.0035 : rank === 1 ? 0.008 : 0.016) / S,
      share: 1,
      segs: [],
      r,
      ...o,
    };
    c.next = c.stepLen * (0.7 + 0.6 * r());
    c.ws[0] = this.width(c, 0);
    c.ds[0] = this.depth(c, 0);
    c.ts[0] = this.tilt(c, 0);
    g.cracks.push(c);
    if (rank === 0) g.prim.push(c);
    this.active.push(c);
    return c;
  }
  private width(c: Crack, len: number) {
    return c.w0 * (0.26 + 0.74 * Math.exp(-(len + c.lenOff) / c.lw)) * (0.86 + 0.28 * c.r());
  }
  private depth(c: Crack, len: number) {
    return c.d0 * (0.3 + 0.7 * Math.exp(-(len + c.lenOff) / (c.lw * 1.4))) * (0.9 + 0.2 * c.r());
  }
  private tilt(c: Crack, len: number) {
    return c.tilt0 + 0.35 * Math.sin((len + c.lenOff) * c.tiltF + c.tiltP);
  }

  /** A click: an impact. A full star on untouched ice; beside a fracture, a few short cracks into it. */
  click(x: number, y: number): Group {
    const g = this.group('click', x, y);
    const S = this.S;
    const r = g.r;
    const rel = Math.min(1, g.relief);
    g.nPrim = Math.max(1, Math.round((5 + 3.4 * r()) * (1 - 0.74 * rel)));
    g.Lmax = (230 + 160 * r()) * S * (1 - 0.52 * rel);
    const a0 = r() * Math.PI * 2;
    for (let i = 0; i < g.nPrim; i++) {
      const a = a0 + (i / g.nPrim) * Math.PI * 2 + gauss(r) * 0.32;
      const v = (900 + 600 * r()) * S;
      this.crack(g, 0, x, y, a, {
        budget: g.Lmax * (0.42 + 0.58 * r()),
        speed: v,
        v0: v,
        vmin: 26 * S,
        tau: 0.32 + 0.25 * r(),
        start: this.t + (i < 2 ? 0 : 0.015 * i + r() * 0.1),
        w0: 3 + 1.6 * r(),
        d0: (14 + 8 * r()) * S,
        lw: (150 + 90 * r()) * S,
      });
    }
    g.ringLeft = Math.round((1 + 2.6 * r()) * (1 - 0.6 * rel));
    g.ringAt = this.t + 0.22 + r() * 0.1;
    g.win = { R: (88 + 46 * r()) * S * (1 - 0.3 * rel), open: 1, shutAt: -1 };
    // stress memory: beside the network the impact also wakes what is there
    if (rel > 0.12) {
      let woke = 0;
      for (const c of this.tipsNear(x, y, 130 * S)) {
        if (woke >= 2 || r() > 0.4 + 0.5 * rel) continue;
        c.budget = c.len + (40 + 110 * r()) * S;
        c.state = 0;
        c.speed = c.v0 = (350 + 300 * r()) * S;
        c.vmin = 24 * S;
        c.g.last = this.t;
        if (!this.active.includes(c)) this.active.push(c);
        woke++;
      }
    }
    const nb = this.nearest(x, y, 60 * S, null);
    if (nb && nb.d > 2 && r() < 0.55 + 0.35 * rel) {
      const a = Math.atan2(nb.py - y, nb.px - x) + gauss(r) * 0.4;
      this.crack(g, 1, nb.px, nb.py, a, { budget: (50 + 110 * r()) * S, speed: 500 * S, v0: 500 * S, skip: nb.s.c, skipLen: 12 * S });
    }
    return g;
  }

  private tipsNear(x: number, y: number, rad: number): Crack[] {
    const out: Crack[] = [];
    for (const g of this.groups) {
      if (g.healAt >= 0) continue;
      for (const c of g.cracks) {
        if (c.state !== 1 || c.rank > 1) continue;
        const n = c.pts.length;
        if (Math.hypot(c.pts[n - 2] - x, c.pts[n - 1] - y) < rad) out.push(c);
      }
    }
    return out;
  }

  /** A slow drag begins: the cracks are added by drag(). */
  trail(x: number, y: number): Group {
    return this.group('trail', x, y);
  }

  /** A resting pointer: a fracture fed for as long as the pointer stays. */
  dwell(x: number, y: number): Group {
    const g = this.group('dwell', x, y);
    const S = this.S;
    const r = g.r;
    const rel = Math.min(1, g.relief);
    g.nPrim = Math.max(2, Math.round((4.5 + 3.5 * r()) * (1 - 0.6 * rel)));
    g.Lmax = (300 + 140 * r()) * S * (1 - 0.45 * rel);
    g.win = { R: (64 + 34 * r()) * S * (1 - 0.3 * rel), open: 0, shutAt: -1 };
    return g;
  }

  feed(g: Group, dt: number) {
    g.energy += dt;
    g.last = this.t;
    const E = g.energy;
    if (E > 0.5) g.secAcc += dt * (E > 2 ? 1.7 : 0.8);
    if (E > 1.2) g.hairAcc += dt * (E > 3 ? 3.2 : 2);
  }

  /** A slow drag: the crack pulled behind the pointer. Returns false when the drag should begin anew. */
  drag(g: Group, x: number, y: number): boolean {
    const S = this.S;
    g.last = this.t;
    let c = g.cur;
    if (!c || c.state !== 0) {
      // stopped on another crack: begin again a little past it, once the pointer has moved on
      if (c && Math.hypot(x - g.stopX, y - g.stopY) < 12 * S) return true;
      const n = c ? c.pts.length : 0;
      const sx = c ? c.pts[n - 2] : x;
      const sy = c ? c.pts[n - 1] : y;
      const a = Math.atan2(y - sy, x - sx);
      const bx = c ? sx + Math.cos(a) * 4 * S : x;
      const by = c ? sy + Math.sin(a) * 4 * S : y;
      if (g.cracks.length > 70) return false;
      c = this.crack(g, 0, bx, by, a, { budget: Infinity, w0: 1.5 + 0.4 * g.r(), d0: 7.5 * S, lw: 900 * S, branchP: 0.007 / S, skip: g.cur, skipLen: 14 * S });
      // driven, not free-running
      this.active.splice(this.active.indexOf(c), 1);
      g.cur = c;
    }
    let guard = 0;
    while (c.state === 0 && guard++ < 24) {
      const n = c.pts.length;
      const tx = c.pts[n - 2];
      const ty = c.pts[n - 1];
      if (Math.hypot(x - tx, y - ty) < 16 * S) break;
      const want = Math.atan2(y - ty, x - tx);
      let da = angDiff(c.heading, want);
      da = Math.max(-0.7, Math.min(0.7, da));
      c.heading += (Math.abs(da) > 0.2 ? da : da * 0.3) + (c.r() - 0.5) * 0.3;
      this.advance(c, (11 + 7 * c.r()) * S, true);
      if (c.len > 1100 * S) return false;
    }
    if (c.state === 2) {
      const n = c.pts.length;
      g.stopX = c.pts[n - 2];
      g.stopY = c.pts[n - 1];
    }
    return true;
  }

  // --- growth ---
  step(dt: number) {
    this.t += dt;
    const t = this.t;
    for (const g of this.groups) {
      if (g.healAt >= 0) {
        g.heal = Math.min(1, (t - g.healAt) / (g.healFast ? FAST_S : g.ghost ? GHOST_HEAL_S : HEAL_S));
        continue;
      }
      this.spawn(g, dt);
      if (!g.pinned && t - g.last > (g.ghost ? GHOST_LINGER : LINGER[g.kind])) this.startHeal(g, false);
    }
    for (let i = 0; i < this.active.length; i++) {
      const c = this.active[i];
      if (c.state === 0) this.grow(c, dt);
    }
    if (this.active.some((c) => c.state !== 0)) this.active = this.active.filter((c) => c.state === 0);
  }

  private spawn(g: Group, dt: number) {
    const S = this.S;
    const r = g.r;
    const age = this.t - g.born;
    const rel = Math.min(1, g.relief);
    if (g.kind === 'click') {
      if (g.ringLeft > 0 && this.t >= g.ringAt) {
        g.ringLeft--;
        g.ringAt = this.t + 0.08 + r() * 0.16;
        this.ring(g);
      }
      if (age < 1.5) g.secAcc += dt * 3.4;
      if (age > 0.3 && age < 2.6) g.hairAcc += dt * 7;
      while (g.secAcc >= 1) {
        g.secAcc--;
        if (g.secMade < 7 * (1 - 0.5 * rel)) this.secondary(g, 1, 340 * S);
        g.secMade++;
      }
      while (g.hairAcc >= 1) {
        g.hairAcc--;
        if (g.hairMade < 18 * (1 - 0.4 * rel)) this.secondary(g, 2, 220 * S);
        g.hairMade++;
      }
      while (g.feather < CLICK_FEATHER.length && age >= CLICK_FEATHER[g.feather]) g.feather++;
    } else if (g.kind === 'dwell') {
      const E = g.energy;
      while (g.made < g.nPrim && E >= DWELL_PRIM[g.made]) {
        const a = g.made === 0 ? r() * Math.PI * 2 : this.gapAngle(g) + gauss(r) * 0.25;
        const share = 0.55 + 0.45 * r();
        const c = this.crack(g, 0, g.x, g.y, a, {
          budget: 14 * S,
          speed: 160 * S,
          v0: 160 * S,
          vmin: 70 * S,
          tau: 1.6,
          share,
          w0: (1.6 + 0.9 * r()) * (0.75 + 0.25 * Math.min(1, E / 2.5)),
          d0: (8 + 4 * r()) * S * (0.7 + 0.45 * Math.min(1, E / 3)),
          jumpP: 0.6,
        });
        c.skip = null;
        g.made++;
      }
      const reach = g.Lmax * (1 - Math.exp(-E / 3.4)) + 16 * S;
      for (const c of g.prim) {
        const b = reach * c.share;
        if (b > c.budget && c.state !== 2) {
          c.budget = b;
          if (c.state === 1) {
            c.state = 0;
            c.speed = Math.max(c.speed, 120 * S);
            this.active.push(c);
          }
        }
      }
      const capSec = Math.min(44, 4 + 5.5 * E);
      const capHair = Math.min(60, 7 * E);
      while (g.secAcc >= 1) {
        g.secAcc--;
        if (g.secMade < capSec) this.secondary(g, 1, 130 * S);
        g.secMade++;
      }
      while (g.hairAcc >= 1) {
        g.hairAcc--;
        if (g.hairMade < capHair) this.secondary(g, 2, 90 * S);
        g.hairMade++;
      }
      while (g.feather < DWELL_FEATHER.length && E >= DWELL_FEATHER[g.feather]) g.feather++;
      if (g.win) g.win.open = Math.min(1, Math.max(0, (E - 1.4) / 6.5));
    }
  }

  /** The middle of the widest gap between a dwell's primaries. */
  private gapAngle(g: Group): number {
    const as = g.prim.map((c) => ((c.heading % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)).sort((a, b) => a - b);
    if (!as.length) return 0;
    let best = 0;
    let at = 0;
    for (let i = 0; i < as.length; i++) {
      const a = as[i];
      const b = i + 1 < as.length ? as[i + 1] : as[0] + Math.PI * 2;
      if (b - a > best) {
        best = b - a;
        at = a + (b - a) / 2;
      }
    }
    return at;
  }

  /** A circumferential crack between two primaries of an impact: it closes a plate. */
  private ring(g: Group) {
    const S = this.S;
    const r = g.r;
    const ps = g.prim.filter((c) => c.len > 60 * S);
    if (ps.length < 2) {
      g.ringLeft++;
      g.ringAt = this.t + 0.06;
      if (this.t - g.born > 1.5) g.ringLeft = 0;
      return;
    }
    const p = ps[Math.floor(r() * ps.length)];
    const n = p.pts.length / 2;
    const i = Math.max(1, Math.min(n - 2, Math.floor(n * (0.3 + 0.4 * r()))));
    const x = p.pts[i * 2];
    const y = p.pts[i * 2 + 1];
    const h = Math.atan2(p.pts[i * 2 + 1] - p.pts[i * 2 - 1], p.pts[i * 2] - p.pts[i * 2 - 2]);
    const side = r() < 0.5 ? -1 : 1;
    this.crack(g, 1, x, y, h + side * (Math.PI / 2 + gauss(r) * 0.25), {
      budget: (70 + 140 * r()) * S,
      speed: 520 * S,
      v0: 520 * S,
      tau: 0.6,
      skip: p,
      skipLen: 10 * S,
      w0: 1.2 + 0.5 * r(),
      d0: (6 + 3 * r()) * S,
    });
  }

  /** A secondary (rank 1) or hairline (rank 2) from a point on an earlier crack, nearly square to it. */
  private secondary(g: Group, rank: number, v: number) {
    const S = this.S;
    const r = g.r;
    const pool = g.cracks.filter((c) => c.rank < rank && c.pts.length >= 8);
    if (!pool.length || g.cracks.length > (g.kind === 'dwell' ? 130 : 80)) return;
    // longer cracks carry more of them
    let tot = 0;
    for (const c of pool) tot += c.len;
    let pick = r() * tot;
    let p = pool[0];
    for (const c of pool) {
      pick -= c.len;
      if (pick <= 0) {
        p = c;
        break;
      }
    }
    const n = p.pts.length / 2;
    const i = 1 + Math.floor(r() * (n - 2));
    const x = p.pts[i * 2];
    const y = p.pts[i * 2 + 1];
    const h = Math.atan2(p.pts[i * 2 + 1] - p.pts[i * 2 - 1], p.pts[i * 2] - p.pts[i * 2 - 2]);
    const side = r() < 0.5 ? -1 : 1;
    const off = rank === 1 ? 0.95 + 0.55 * r() : 0.6 + 0.9 * r();
    this.crack(g, rank, x, y, h + side * off, {
      budget: (rank === 1 ? 28 + 110 * r() : 7 + 34 * r()) * S,
      speed: v,
      v0: v,
      vmin: 30 * S,
      tau: 0.7,
      skip: p,
      skipLen: 10 * S,
      w0: Math.min(p.ws[i] * 0.7, rank === 1 ? 1.4 : 0.6) * (0.8 + 0.4 * r()),
      d0: (rank === 1 ? 4.5 + 3 * r() : 1.6 + 1.4 * r()) * S,
    });
  }

  private grow(c: Crack, dt: number) {
    if (this.t < c.start) return;
    const S = this.S;
    let dist = c.speed * dt;
    if (c.r() < c.jumpP * dt) dist += (10 + 30 * c.r()) * S * (c.rank === 0 ? 1 : 0.5);
    c.speed = Math.max(c.vmin, c.speed * Math.exp(-dt / c.tau));
    c.acc += dist;
    let guard = 0;
    while (c.state === 0 && guard++ < 40) {
      const left = c.budget - c.len;
      if (left <= 0.5) {
        this.stopTip(c);
        break;
      }
      const want = Math.min(c.next, left);
      if (c.acc < want) break;
      c.acc -= want;
      this.advance(c, want, false);
      c.next = c.stepLen * (0.7 + 0.6 * c.r());
    }
  }

  private stopTip(c: Crack) {
    c.state = 1;
  }

  /** One step of a tip: heading dynamics, the network's pull, arrest. */
  private advance(c: Crack, step: number, driven: boolean) {
    const S = this.S;
    const r = c.r;
    const n = c.pts.length;
    const x = c.pts[n - 2];
    const y = c.pts[n - 1];
    let h = c.heading;
    if (!driven) {
      c.turn = Math.max(-c.turnMax, Math.min(c.turnMax, c.turn * 0.97 + gauss(r) * c.turnSig * Math.sqrt(step)));
      h += c.turn * step + gauss(r) * c.wob * Math.sqrt(step / 9);
      if (r() < c.kinkP * step) h += (r() < 0.5 ? -1 : 1) * (0.1 + 0.28 * r());
      // the network ahead
      const look = (c.rank === 0 ? 26 : 18) * S;
      const nb = this.nearest(x + Math.cos(h) * look * 0.55, y + Math.sin(h) * look * 0.55, look * 0.75, c);
      if (nb) {
        const sa = Math.atan2(nb.s.by - nb.s.ay, nb.s.bx - nb.s.ax);
        let inc = Math.abs(angDiff(h, sa));
        if (inc > Math.PI / 2) inc = Math.PI - inc;
        const toward = Math.atan2(nb.py - y, nb.px - x);
        if (c.follow <= 0 && !c.followed && inc < 0.36 && r() < 0.6) {
          c.followed = true;
          c.follow = (10 + 32 * r()) * S;
          c.followA = Math.abs(angDiff(h, sa)) < Math.PI / 2 ? sa : sa + Math.PI;
        } else if (c.follow <= 0) {
          // a crack running into a free surface turns to meet it square
          const k = 0.32 * (1 - nb.d / (look * 0.75));
          h += angDiff(h, toward) * Math.max(0, k);
        }
        if (c.hook) h += angDiff(h, toward) * 0.5;
      }
      if (c.follow > 0) {
        h += angDiff(h, c.followA) * 0.5;
        c.follow -= step;
        if (c.follow <= 0) c.hook = true;
      }
      // en echelon: the crack steps aside and carries on, overlapping a little
      if (c.echelonP && c.len > 30 * S && r() < c.echelonP * step && c.budget - c.len > 30 * S) {
        this.echelon(c, h);
        return;
      }
    }
    c.heading = h;
    let nx = x + Math.cos(h) * step;
    let ny = y + Math.sin(h) * step;
    let dead = false;
    // the edge of the ice
    if (nx < this.bx0 || nx > this.bx1 || ny < this.by0 || ny > this.by1) {
      nx = Math.max(this.bx0, Math.min(this.bx1, nx));
      ny = Math.max(this.by0, Math.min(this.by1, ny));
      dead = true;
    }
    const hit = this.hit(x, y, nx, ny, c);
    let u = 1;
    if (hit) {
      u = hit.u;
      nx = x + (nx - x) * u;
      ny = y + (ny - y) * u;
      dead = true;
    }
    const L = step * u;
    if (L > 0.2) {
      c.len += L;
      c.pts.push(nx, ny);
      c.ws.push(this.width(c, c.len));
      c.ds.push(this.depth(c, c.len));
      c.ts.push(this.tilt(c, c.len));
      const s: Seg = { ax: x, ay: y, bx: nx, by: ny, c };
      c.segs.push(s);
      this.addSeg(s);
      this.addRelief((x + nx) / 2, (y + ny) / 2, this.reliefK(c.rank) * (L / (9 * S)));
      c.g.last = this.t;
    }
    if (dead) {
      c.state = 2;
      return;
    }
    // dynamic branching: fast tips bifurcate
    if (!driven && c.rank < 2 && c.g.cracks.length < 120 && r() < c.branchP * step * Math.min(1.6, 0.35 + c.speed / c.v0)) {
      const side = r() < 0.5 ? -1 : 1;
      const a = h + side * (0.34 + 0.5 * r());
      c.heading -= side * 0.1;
      const rank = c.rank + 1;
      this.crack(c.g, rank, nx, ny, a, {
        budget: rank === 1 ? (c.budget - c.len) * (0.22 + 0.4 * r()) + 14 * S : (8 + 30 * r()) * S,
        speed: c.speed * 0.85,
        v0: c.speed * 0.85,
        vmin: 24 * S,
        tau: c.tau,
        skip: c,
        skipLen: 10 * S,
        w0: Math.min(c.ws[c.ws.length - 1] * 0.75, rank === 1 ? 1.5 : 0.6),
        d0: c.ds[c.ds.length - 1] * 0.55,
      });
    } else if (driven && c.rank === 0 && r() < c.branchP * step) {
      const side = r() < 0.5 ? -1 : 1;
      this.crack(c.g, r() < 0.4 ? 1 : 2, nx, ny, h + side * (0.5 + 0.7 * r()), {
        budget: (8 + 40 * r()) * S,
        speed: 260 * S,
        v0: 260 * S,
        vmin: 30 * S,
        skip: c,
        skipLen: 10 * S,
        w0: 0.8,
        d0: 3 * S,
      });
    }
    if (c.len >= c.budget - 0.5) this.stopTip(c);
  }

  private echelon(c: Crack, h: number) {
    const S = this.S;
    const r = c.r;
    const n = c.pts.length;
    const x = c.pts[n - 2];
    const y = c.pts[n - 1];
    const side = r() < 0.5 ? -1 : 1;
    const back = (4 + 5 * r()) * S;
    const aside = (3 + 3.5 * r()) * S;
    const sx = x - Math.cos(h) * back + Math.cos(h + (side * Math.PI) / 2) * aside;
    const sy = y - Math.sin(h) * back + Math.sin(h + (side * Math.PI) / 2) * aside;
    c.state = 2;
    const k = this.crack(c.g, c.rank, sx, sy, h, {
      budget: c.budget - c.len,
      speed: c.speed,
      v0: c.v0,
      vmin: c.vmin,
      tau: c.tau,
      lenOff: c.len + c.lenOff,
      w0: c.w0,
      d0: c.d0,
      lw: c.lw,
      tilt0: c.tilt0,
      tiltF: c.tiltF,
      tiltP: c.tiltP,
      skip: c,
      skipLen: 16 * S,
      share: c.share,
      jumpP: c.jumpP,
    });
    // a dwell keeps feeding the continuation
    const pi = c.g.prim.indexOf(c);
    if (pi >= 0 && k.rank === 0) {
      c.g.prim.splice(pi, 1);
      k.budget = c.budget - c.len;
    }
  }

  // --- healing ---
  startHeal(g: Group, fast: boolean) {
    if (g.healAt >= 0) {
      if (fast && !g.healFast) {
        // speed up what is left
        const left = 1 - g.heal;
        g.healFast = true;
        g.healAt = this.t - (1 - left) * FAST_S;
      }
      return;
    }
    g.healAt = this.t;
    g.healFast = fast;
    for (const c of g.cracks) {
      for (const s of c.segs) {
        this.removeSeg(s);
        this.addRelief((s.ax + s.bx) / 2, (s.ay + s.by) / 2, -this.reliefK(c.rank) * (Math.hypot(s.bx - s.ax, s.by - s.ay) / (9 * this.S)));
      }
      c.state = 2;
    }
    if (g.cur) g.cur = null;
    this.active = this.active.filter((c) => c.g !== g);
    for (let i = 0; i < this.relief.length; i++) if (this.relief[i] < 0) this.relief[i] = 0;
  }

  /** The ghost's fractures make way for the visitor's own: healed fast, and out of the way of new cracks at once. */
  clearGhosts() {
    for (const g of this.groups) if (g.ghost) this.startHeal(g, true);
  }

  /** Called by the painter once a healed fracture is gone from the screen. */
  drop(g: Group) {
    const i = this.groups.indexOf(g);
    if (i >= 0) this.groups.splice(i, 1);
  }

  private caps() {
    const alive = this.groups.filter((g) => g.healAt < 0);
    if (alive.length > MAX_GROUPS) this.startHeal(alive[0], true);
    if (this.segTotal > MAX_SEGS) {
      const old = this.groups.find((g) => g.healAt < 0);
      if (old) this.startHeal(old, true);
    }
  }
  /** Checked once a frame: the caps, and black ice (at most three windows open). */
  enforce() {
    if (this.segTotal > MAX_SEGS) this.caps();
    // past three, the oldest window frosts over; its cracks stay in the network
    const wins = this.groups.filter((g) => g.healAt < 0 && g.win && g.win.open > 0 && g.win.shutAt < 0);
    if (wins.length > 3) wins[0].win!.shutAt = this.t;
  }

  /** Growing, spawning or healing: anything that changes the picture. */
  get moving() {
    if (this.active.length) return true;
    for (const g of this.groups) {
      if (g.healAt >= 0) return true;
      if (g.kind === 'click' && this.t - g.born < 2.8) return true;
    }
    return false;
  }
}
