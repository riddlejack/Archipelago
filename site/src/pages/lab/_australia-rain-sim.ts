// The water on the glass, simulated on the CPU (_australia-rain.ts draws it). The glass is a set of rectangles,
// the photographs it rained on, and nothing else: no water lands, grows, runs or is wiped anywhere outside them.
// Two things:
// - The field: for every CELL x CELL patch, when the glass there was last cleared (by a wipe or a running drop).
//   Wetness is a function of the time since: the fine mist starts to return DELAY seconds after a clear and is
//   back in full after GATHER more. Nothing is stepped per frame; only the patches under the canvas are read out
//   each frame, into the texture the mist shader reads. Outside the glass it is dry, always.
// - The drops: rain landing on the glass (fewer where it was wiped not long ago), growing slowly from the mist,
//   merging with any they touch (volume kept), and the heavy ones letting go: they run down in irregular steps
//   (stick, slip, a sideways drift that changes at each pin), sweep up the drops in their way, leave small beads
//   behind them and a cleared channel that mists over again, and leave the photograph at its foot.
// The glass settles into steady rain, not a flood, however long it is watched: the small drops and the beads a
// run leaves do not grow and go back into the mist after BEAD_LIFE or so; the middling and large ones at rest
// are held to MAX_PER_MP and MAX_LARGE_PER_MP (the rain lands as small drops while they are full); a large one
// grows to its pin in a quarter of a minute or so and runs, and a run gives itself away as beads and a film
// along its channel until it stops, about middling again.
// Sizes (radii, CSS px): small 1.6 to 4.2, middling MID to LARGE (9 to 18 px across), large LARGE and over
// (18 to 27 px across), letting go at 12 to 15.
// No DOM here. Units: host px (CSS px from the host's top-left), seconds.

export const CELL = 8;
export const DELAY = 1.2;
/** s: the mist comes back in full this long after DELAY */
export const GATHER = 18;
/** radius (CSS px) from which a drop is middling, and from which it is large */
export const MID = 4.5;
export const LARGE = 9;
/** middling drops at rest per CSS megapixel of glass at most (their landings stop there) */
export const MAX_PER_MP = 90;
/** large drops at rest per CSS megapixel of glass at most (their landings stop there) */
export const MAX_LARGE_PER_MP = 26;
/** landings per CSS megapixel of glass per second on fully wet glass */
export const LAND_PER_MP = 8;
/** s: a small drop, or a bead a run leaves, stays about this long before it goes back into the mist */
export const BEAD_LIFE = 16;
/** px/s a middling drop grows from the mist on fully wet glass (slower as it grows); a large one grows GROW_LARGE */
export const GROW = 0.04;
export const GROW_LARGE = 0.16;
/** the share of its volume a running drop leaves as a film along its channel, per px */
const FILM = 0.0008;
/** half the width of the wipe under the pointer, CSS px (clean within about half of it, soft beyond) */
export const WIPE_HALF = 56;

export type Rng = () => number;
export function rng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** a piece of glass: a wet photograph's rectangle, and its id (the drops on it carry the id) */
export interface Pane extends Rect {
  id: number;
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

export class Field {
  cols = 0;
  rows = 0;
  /** time the glass was last cleared here */
  clr = new Float32Array(0);
  /** 1 where there is glass (a wet photograph) */
  glass = new Uint8Array(0);

  constructor(w: number, h: number, clr0: number) {
    this.resize(w, h, clr0);
  }

  resize(w: number, h: number, clr0: number) {
    const cols = Math.ceil(w / CELL) + 2;
    const rows = Math.ceil(h / CELL) + 2;
    if (cols === this.cols && rows === this.rows) return;
    const n = cols * rows;
    const clr = new Float32Array(n).fill(clr0);
    // keep what there was where the columns agree (a taller host, images loading)
    if (cols === this.cols) clr.set(this.clr.subarray(0, Math.min(rows, this.rows) * cols));
    Object.assign(this, { cols, rows, clr, glass: new Uint8Array(n) });
  }

  wetOf(i: number, T: number) {
    if (!this.glass[i]) return 0;
    return Math.min(1, Math.max(0, (T - this.clr[i] - DELAY) / GATHER));
  }

  /** wetness at a host point (nearest patch) */
  wet(x: number, y: number, T: number) {
    const i = Math.round(x / CELL);
    const j = Math.round(y / CELL);
    if (i < 0 || j < 0 || i >= this.cols || j >= this.rows) return 0;
    return this.wetOf(j * this.cols + i, T);
  }

  /** the patches whose centres lie on a pane */
  setGlass(panes: Rect[]) {
    this.glass.fill(0);
    for (const r of panes) {
      const i0 = Math.max(0, Math.ceil(r.x / CELL));
      const i1 = Math.min(this.cols - 1, Math.floor((r.x + r.w) / CELL));
      const j0 = Math.max(0, Math.ceil(r.y / CELL));
      const j1 = Math.min(this.rows - 1, Math.floor((r.y + r.h) / CELL));
      for (let j = j0; j <= j1; j++) this.glass.fill(1, j * this.cols + i0, j * this.cols + i1 + 1);
    }
  }

  /** set a rectangle's wetness to `w` now (glass seen for the first time) */
  setWet(r: Rect, w: number, T: number) {
    const i0 = Math.max(0, Math.floor(r.x / CELL));
    const i1 = Math.min(this.cols - 1, Math.ceil((r.x + r.w) / CELL));
    const j0 = Math.max(0, Math.floor(r.y / CELL));
    const j1 = Math.min(this.rows - 1, Math.ceil((r.y + r.h) / CELL));
    const c = T - DELAY - Math.max(0, Math.min(1, w)) * GATHER;
    for (let j = j0; j <= j1; j++) this.clr.fill(c, j * this.cols + i0, j * this.cols + i1 + 1);
  }

  /**
   * Clear the glass along a segment (a capsule of half-width `half`, soft at its edge). `keep` is how much of the
   * water stays in the core (0: clean). Returns whether any water was there to clear.
   */
  clear(ax: number, ay: number, bx: number, by: number, half: number, T: number, keep = 0, ageNow = 0): boolean {
    const dx = bx - ax;
    const dy = by - ay;
    const L2 = dx * dx + dy * dy;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - half) / CELL));
    const i1 = Math.min(this.cols - 1, Math.ceil((Math.max(ax, bx) + half) / CELL));
    const j0 = Math.max(0, Math.floor((Math.min(ay, by) - half) / CELL));
    const j1 = Math.min(this.rows - 1, Math.ceil((Math.max(ay, by) + half) / CELL));
    const t0 = T - ageNow;
    let touched = false;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const idx = j * this.cols + i;
        if (!this.glass[idx]) continue;
        const px = i * CELL;
        const py = j * CELL;
        const t = L2 > 1e-6 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / L2)) : 0;
        const d = Math.hypot(px - ax - dx * t, py - ay - dy * t);
        const k = (1 - smooth(half * 0.5, half, d)) * (1 - keep);
        if (k <= 0.004) continue;
        const w0 = this.wetOf(idx, t0);
        if (w0 > 0.01) touched = true;
        const w = w0 * (1 - k);
        this.clr[idx] = w > 0 ? t0 - DELAY - w * GATHER : Math.max(this.clr[idx], t0);
      }
    }
    return touched;
  }

  /**
   * Read the patches [i0, i0 + nc) x [j0, j0 + nr) into an R8 buffer for the mist shader. Returns whether
   * anything there is still changing (mist returning).
   */
  fill(out: Uint8Array, i0: number, j0: number, nc: number, nr: number, T: number): boolean {
    let busy = false;
    const C = this.cols;
    for (let j = 0; j < nr; j++) {
      const row = j0 + j;
      const o0 = j * nc;
      if (row < 0 || row >= this.rows) {
        out.fill(0, o0, o0 + nc);
        continue;
      }
      for (let i = 0; i < nc; i++) {
        const col = i0 + i;
        if (col < 0 || col >= C) {
          out[o0 + i] = 0;
          continue;
        }
        const w = this.wetOf(row * C + col, T);
        if (w > 0 && w < 1) busy = true;
        out[o0 + i] = Math.round(w * 255);
      }
    }
    return busy;
  }
}

export interface Drop {
  x: number;
  y: number;
  /** where a merge is pulling it */
  tx: number;
  ty: number;
  r: number;
  /** the radius it is growing to (volume is kept on merges and when it leaves beads behind) */
  rTo: number;
  a: number;
  aTo: number;
  /** the radius at which it lets go and runs */
  pin: number;
  run: boolean;
  /** s left stuck, in a run */
  hold: number;
  /** px left in the current slip, and its speed */
  left: number;
  v: number;
  /** sideways drift per px of descent */
  dx: number;
  /** px since it last left a bead */
  trail: number;
  /** tail stretch now; irregularity and its phase */
  st: number;
  wob: number;
  ph: number;
  dead: boolean;
  /** a small drop or a bead a run left: it does not grow, and after its life (s) it goes back into the mist */
  bead: boolean;
  life: number;
  /** the pane it is on */
  g: number;
}

const cbrt = Math.cbrt;
/** a clearing time that keeps glass dry */
const DRY = 1e9;

export class Sim {
  drops: Drop[] = [];
  field: Field;
  /** the rain's clock, s: it runs only while a wet photograph is on screen */
  T: number;
  W: number;
  H: number;
  rnd: Rng;
  panes: Pane[] = [];
  /** set when something visible changed since the last draw */
  changed = true;

  constructor(W: number, H: number, T0: number, seed = 1) {
    this.W = W;
    this.H = H;
    this.T = T0;
    this.rnd = rng(seed);
    // dry everywhere until a pane is first seen (scatter wets it)
    this.field = new Field(W, H, DRY);
  }

  resize(W: number, H: number) {
    this.W = W;
    this.H = H;
    this.field.resize(W, H, DRY);
    this.field.setGlass(this.panes);
    this.changed = true;
  }

  /**
   * The panes of glass (the wet photographs' rectangles, host px). A pane that moved or changed size takes its
   * drops with it, scaled to its new size.
   */
  setPanes(panes: Pane[]) {
    for (const p of panes) {
      const o = this.panes.find((q) => q.id === p.id);
      if (!o || (o.x === p.x && o.y === p.y && o.w === p.w && o.h === p.h)) continue;
      const sx = p.w / Math.max(1, o.w);
      const sy = p.h / Math.max(1, o.h);
      for (const d of this.drops) {
        if (d.g !== p.id) continue;
        d.x = p.x + (d.x - o.x) * sx;
        d.y = p.y + (d.y - o.y) * sy;
        d.tx = p.x + (d.tx - o.x) * sx;
        d.ty = p.y + (d.ty - o.y) * sy;
      }
    }
    this.panes = panes.map((p) => ({ ...p }));
    this.field.setGlass(this.panes);
    for (const d of this.drops) if (!this.panes.some((p) => p.id === d.g)) d.aTo = 0;
    this.changed = true;
  }

  pane(id: number) {
    return this.panes.find((p) => p.id === id);
  }

  /** the pane under a point, at least m px inside it (null where there is no glass) */
  on(x: number, y: number, m = 0): Pane | null {
    for (const p of this.panes) if (x > p.x + m && x < p.x + p.w - m && y > p.y + m && y < p.y + p.h - m) return p;
    return null;
  }

  make(x: number, y: number, r: number, g: number, a = 0): Drop {
    const R = this.rnd;
    return {
      x, y, tx: x, ty: y, r: a > 0 ? r : r * 0.7, rTo: r, a, aTo: 1,
      pin: 12 + 3 * R(),
      run: false, hold: 0, left: 0, v: 0, dx: (R() - 0.5) * 0.3, trail: 0,
      st: 0, wob: r > MID * 1.4 ? 0.02 + 0.03 * R() : 0.01 * R(), ph: R() * 6.283, dead: false, bead: false, life: 0, g,
    };
  }

  /** a bead: a small drop that does not grow and goes back into the mist after `life` s */
  bead(x: number, y: number, r: number, g: number, a: number, life: number): Drop {
    const b = this.make(x, y, r, g, a);
    b.pin = 99;
    b.bead = true;
    b.life = life;
    return b;
  }

  /** a landing raindrop's size: about half of them small, two fifths middling, one in twelve large */
  size() {
    const R = this.rnd;
    const u = R();
    if (u < 0.08) return LARGE + 4.5 * R();
    if (u < 0.48) return MID + (LARGE - MID) * R();
    return 1.6 + 2.6 * Math.pow(R(), 1.4);
  }

  /**
   * Rain landing on a pane, in its rows [y0, y1], for dt seconds; k scales the rain and the most drops there can
   * be. The small ones are beads; the middling and large ones land while there are fewer than their most at rest.
   */
  land(p: Pane, y0: number, y1: number, dt: number, k = 1) {
    const a0 = Math.max(p.y, y0);
    const a1 = Math.min(p.y + p.h, y1);
    const area = p.w * Math.max(0, a1 - a0) * 1e-6;
    if (area <= 0 || k <= 0) return;
    let mid = 0;
    let large = 0;
    for (const d of this.drops) if (d.g === p.id && !d.bead && !d.run && !d.dead && d.y >= a0 && d.y <= a1) d.rTo < LARGE ? mid++ : large++;
    const kk = Math.min(1, k);
    const fullMid = mid >= MAX_PER_MP * area * kk;
    const fullLarge = large >= MAX_LARGE_PER_MP * area * kk;
    const R = this.rnd;
    let m = LAND_PER_MP * area * dt * k;
    while (m > 0) {
      if (R() < m) {
        const x = p.x + R() * p.w;
        const y = a0 + R() * (a1 - a0);
        const r = this.size();
        const small = r < MID;
        const w = this.field.wet(x, y, this.T);
        // rain lands anywhere on the glass, but drops stay on (and grow on) wet glass: freshly cleared glass takes
        // them back slowly
        if ((small || (r < LARGE ? !fullMid : !fullLarge)) && R() < 0.5 + 0.5 * Math.pow(w, 1.5) && this.on(x, y, r * 0.6))
          this.drops.push(small ? this.bead(x, y, r, p.id, 0, BEAD_LIFE * (0.5 + R())) : this.make(x, y, r, p.id));
      }
      m -= 1;
    }
  }

  /** neighbours within reach, by a coarse grid */
  private grid(ds: Drop[]) {
    const B = 40;
    const m = new Map<number, Drop[]>();
    for (const d of ds) {
      const key = Math.floor(d.x / B) * 65536 + Math.floor(d.y / B);
      const a = m.get(key);
      if (a) a.push(d);
      else m.set(key, [d]);
    }
    return (x: number, y: number, f: (o: Drop) => void) => {
      const i = Math.floor(x / B);
      const j = Math.floor(y / B);
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) m.get((i + di) * 65536 + j + dj)?.forEach(f);
    };
  }

  private absorb(big: Drop, small: Drop) {
    const V = big.rTo ** 3 + small.rTo ** 3;
    const wb = big.rTo ** 3 / V;
    big.rTo = cbrt(V);
    if (!big.run) {
      big.tx = big.x * wb + small.x * (1 - wb);
      big.ty = big.y * wb + small.y * (1 - wb);
    }
    big.wob = Math.min(0.07, big.wob + 0.03 * (1 - wb));
    // a bead that takes in a drop is a drop again
    if (big.bead && !small.bead) {
      big.bead = false;
      big.pin = small.pin;
    }
    small.dead = true;
    small.aTo = 0;
    this.changed = true;
  }

  /** advance the drops in rows [y0, y1] by dt seconds */
  step(dt: number, y0: number, y1: number) {
    const R = this.rnd;
    const T = this.T;
    const live = this.drops.filter((d) => d.y > y0 && d.y < y1);
    const near = this.grid(live);
    const born: Drop[] = [];
    for (const d of live) {
      if (d.dead) continue;
      // fade in or out
      if (d.a !== d.aTo) {
        d.a += Math.sign(d.aTo - d.a) * Math.min(Math.abs(d.aTo - d.a), dt * (d.aTo < d.a ? 7 : 4));
        this.changed = true;
        if (d.a <= 0 && d.aTo === 0) {
          d.dead = true;
          continue;
        }
      }
      // grow from the mist round it, slowly (a large one faster: it gathers more); a bead goes back into the mist
      if (d.bead) {
        d.life -= dt;
        if (d.life <= 0 && d.aTo > 0) {
          d.aTo = 0;
          this.changed = true;
        }
      } else if (!d.run) d.rTo += dt * this.field.wet(d.x, d.y, T) * (d.rTo >= LARGE ? GROW_LARGE : GROW / (1 + 0.1 * Math.min(d.rTo, 6)));
      const dr = (d.rTo - d.r) * Math.min(1, dt * 7);
      d.r += dr;
      if (Math.abs(dr) > 0.004) this.changed = true;
      // a merge's pull
      if (!d.run && (Math.abs(d.tx - d.x) > 0.02 || Math.abs(d.ty - d.y) > 0.02)) {
        const k = Math.min(1, dt * 8);
        d.x += (d.tx - d.x) * k;
        d.y += (d.ty - d.y) * k;
        this.changed = true;
      }
      d.wob += (Math.min(d.wob, 0.035) - d.wob) * Math.min(1, dt * 0.5);
      // touching drops on the same pane merge: the larger takes the smaller
      near(d.x, d.y, (o) => {
        if (o === d || o.dead || d.dead || o.aTo === 0 || d.aTo === 0 || o.g !== d.g) return;
        const reach = (d.r + o.r) * 0.78;
        if ((o.x - d.x) ** 2 + (o.y - d.y) ** 2 < reach * reach) {
          if (d.rTo >= o.rTo || d.run) this.absorb(d, o);
          else this.absorb(o, d);
        }
      });
      if (d.dead) continue;
      // the heavy ones let go
      if (!d.run && d.rTo > d.pin && d.aTo > 0) {
        d.run = true;
        d.hold = 0.1 + 0.4 * R();
        d.left = 0;
      }
      if (d.run) this.runStep(d, dt, born);
      // the target follows a running drop
      if (d.run) {
        d.tx = d.x;
        d.ty = d.y;
      }
    }
    for (const b of born) this.drops.push(b);
    if (this.drops.some((d) => d.dead)) this.drops = this.drops.filter((d) => !d.dead);
  }

  private runStep(d: Drop, dt: number, born: Drop[]) {
    const R = this.rnd;
    const heavy = d.rTo / d.pin;
    if (d.hold > 0) {
      d.hold -= dt;
      d.st += (0.12 - d.st) * Math.min(1, dt * 3);
      if (d.hold <= 0) {
        // a new slip: heavier drops go further and faster, and stick less
        d.left = d.r * (1 + 3.2 * R()) * Math.min(2.5, heavy);
        d.v = (60 + 170 * R()) * Math.min(2.2, heavy * heavy);
        d.dx = Math.max(-0.5, Math.min(0.5, d.dx + (R() - 0.5) * 0.55));
      }
      return;
    }
    const s = Math.min(d.left, d.v * dt);
    const ox = d.x;
    const oy = d.y;
    d.y += s;
    d.x += d.dx * s;
    d.left -= s;
    d.trail += s;
    // a film is left along the channel
    d.rTo *= Math.cbrt(Math.max(0, 1 - FILM * s));
    d.st += (Math.min(1.1, 0.25 + d.v / 260) - d.st) * Math.min(1, dt * 6);
    this.changed = true;
    // the channel it runs in is cleared
    this.field.clear(ox, oy - d.r * 0.6, d.x, d.y, Math.max(CELL * 0.75, d.r * 0.95), this.T);
    // it leaves beads behind it, losing volume
    if (d.trail > d.r * (1.3 + 1.8 * R())) {
      d.trail = 0;
      if (R() < 0.45) {
        const rb = d.r * (0.15 + 0.17 * R());
        born.push(this.bead(d.x + (R() - 0.5) * d.r * 0.5, d.y - d.r * (1.1 + 0.6 * d.st), rb, d.g, 1, BEAD_LIFE * (0.6 + 0.8 * R())));
        d.rTo = cbrt(Math.max(0.1, d.rTo ** 3 - rb ** 3));
      }
    }
    if (d.left <= 0) d.hold = 0.4 * (0.06 + 0.9 * R() * R()) * Math.min(2.2, 1 / (heavy * heavy));
    // it stops when it has given enough of itself away, about middling again
    if (d.rTo < Math.min(d.pin * 0.75, LARGE - 0.5)) {
      d.run = false;
      d.st = 0.1;
      d.pin = Math.max(d.pin, d.rTo * 1.3);
    }
    // it runs off the photograph at its foot, or off its side (the pane's edge cuts it as it goes)
    const p = this.pane(d.g);
    if (!p || d.y - d.r * 1.2 > p.y + p.h || d.x + d.r < p.x || d.x - d.r > p.x + p.w) d.aTo = 0;
  }

  /** the pointer wipes from a to b; returns whether there was any water there to wipe */
  wipe(ax: number, ay: number, bx: number, by: number, half = WIPE_HALF): boolean {
    let touched = this.field.clear(ax, ay, bx, by, half, this.T, 0);
    const dx = bx - ax;
    const dy = by - ay;
    const L2 = Math.max(1e-6, dx * dx + dy * dy);
    for (const d of this.drops) {
      if (d.dead || d.aTo === 0) continue;
      const t = Math.min(1, Math.max(0, ((d.x - ax) * dx + (d.y - ay) * dy) / L2));
      const px = ax + dx * t;
      const py = ay + dy * t;
      const dist = Math.hypot(d.x - px, d.y - py);
      if (dist < half * 0.6 + d.r * 0.3) {
        d.aTo = 0;
        d.dead = d.a <= 0;
        d.run = false;
        touched = true;
      } else if (dist < half + d.r * 0.7) {
        // water at the stroke's edge is pushed aside to it, some of it spread thin
        const k = (half + d.r * 0.7) / Math.max(dist, 1e-3);
        d.tx = px + (d.x - px) * k;
        d.ty = py + (d.y - py) * k;
        d.x = d.tx;
        d.y = d.ty;
        d.rTo *= 0.82;
        if (!this.on(d.x, d.y)) d.aTo = 0;
        touched = true;
      }
    }
    if (touched) this.changed = true;
    return touched;
  }

  /**
   * A composed state for a pane: what the glass looks like after a while in this rain (dev 0..1), as the live
   * rain settles it: the mist at that wetness, small beads, middling and large drops at rest, and from half
   * development a few runs, each a cleared, partly misted channel with beads along it and the drop that made it
   * at its foot. A few of the large drops are near their pin, so the first runs come within seconds of the glass
   * being seen. Used for ?rain=heavy, for reduced motion and phones, and for a pane seen for the first time.
   */
  scatter(p: Pane, dev: number) {
    const R = this.rnd;
    const T = this.T;
    const { x: x0, y: y0 } = p;
    const x1 = p.x + p.w;
    const y1 = p.y + p.h;
    const area = p.w * p.h * 1e-6;
    this.field.setWet(p, dev, T);
    const placed: Drop[] = [];
    const free = (x: number, y: number, r: number) => {
      if (!this.on(x, y, r * 0.6)) return false;
      for (const o of placed) if ((o.x - x) ** 2 + (o.y - y) ** 2 < ((o.r + r) * 1.15 + 1.5) ** 2) return false;
      for (const o of this.drops) if (o.g === p.id && (o.x - x) ** 2 + (o.y - y) ** 2 < ((o.r + r) * 1.15 + 1.5) ** 2) return false;
      return true;
    };
    // the runs first, so the drops avoid their channels
    const runs = dev > 0.5 ? Math.round(area * 1.6 * dev + R() * 0.6) : 0;
    const channels: { x: number; y: number }[][] = [];
    for (let k = 0; k < runs; k++) {
      let x = x0 + 30 + R() * Math.max(0, p.w - 60);
      let y = y0 + R() * p.h * 0.6;
      const L = 100 + R() * Math.min(420, p.h * 0.7);
      const age = R() * GATHER * 0.9;
      const r = MID + 2 + 2.5 * R();
      const path: { x: number; y: number }[] = [{ x, y }];
      let dx = (R() - 0.5) * 0.3;
      let gone = 0;
      let bead = 0;
      while (gone < L && y < y1 - r * 1.5) {
        const st = r * (1 + 3 * R());
        const nx = x + dx * st;
        const ny = y + st;
        if (!this.on(nx, ny, r)) break;
        this.field.clear(x, y, nx, ny, Math.max(CELL * 0.75, r * 0.95), T, 0, age);
        bead += st;
        if (bead > r * (1.4 + 1.8 * R())) {
          bead = 0;
          if (R() < 0.75) placed.push(this.bead(nx + (R() - 0.5) * r * 0.5, ny - r * 1.2, r * (0.15 + 0.17 * R()), p.id, 1, BEAD_LIFE * (0.2 + 1.2 * R())));
        }
        x = nx;
        y = ny;
        gone += st;
        dx = Math.max(-0.5, Math.min(0.5, dx + (R() - 0.5) * 0.5));
        path.push({ x, y });
      }
      if (gone < 50) continue;
      const foot = this.make(x, y, r, p.id, 1);
      foot.pin = r * 1.35;
      foot.st = 0.12;
      placed.push(foot);
      channels.push(path);
    }
    const inChannel = (x: number, y: number, r: number) => {
      for (const c of channels) for (const q of c) if ((q.x - x) ** 2 + (q.y - y) ** 2 < (r + 10) ** 2) return true;
      return false;
    };
    // the large drops, merged from several and not yet run: irregular, at rest, a few of them about to go; then
    // the middling ones; then the small beads
    const place = (n: number, size: () => number, add: (x: number, y: number, r: number) => void) => {
      for (let k = 0, tries = 0; k < n && tries < n * 8 + 20; tries++) {
        const x = x0 + R() * (x1 - x0);
        const y = y0 + R() * (y1 - y0);
        const r = size();
        if (!free(x, y, r) || inChannel(x, y, r)) continue;
        add(x, y, r);
        k++;
      }
    };
    place(Math.max(dev > 0.2 ? 1 : 0, Math.round(area * MAX_LARGE_PER_MP * 0.9 * dev + R() * 0.5)), () => LARGE + 4 * R(), (x, y, r) => {
      const d = this.make(x, y, r, p.id, 1);
      // its pin from just above it (it runs within seconds) to well above (half a minute and more)
      d.pin = Math.max(12, r) * (1.01 + 0.25 * R() * R());
      d.wob = 0.035 + 0.035 * R();
      placed.push(d);
    });
    place(Math.round(area * MAX_PER_MP * 0.9 * dev), () => MID + (LARGE - MID) * R(), (x, y, r) => {
      const d = this.make(x, y, r, p.id, 1);
      if (r > MID * 1.4) d.wob = 0.02 + 0.04 * R();
      placed.push(d);
    });
    place(Math.round(area * 50 * dev), () => 1.6 + 2.6 * Math.pow(R(), 1.4), (x, y, r) => placed.push(this.bead(x, y, r, p.id, 1, BEAD_LIFE * (0.2 + R()))));
    this.drops.push(...placed);
    this.changed = true;
  }
}
