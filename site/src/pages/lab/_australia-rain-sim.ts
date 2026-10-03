// The water on the glass, simulated on the CPU (_australia-rain.ts draws it). Two things:
// - The field: for every CELL x CELL patch of the host, when the glass there was last cleared (by a wipe or a
//   running drop) and the smear a wipe left. Wetness is a function of the time since: the fine mist starts to
//   return DELAY seconds after a clear and is back in full after GATHER more. Nothing is stepped per frame;
//   only the rows on screen are read out each frame, into the texture the mist shader reads.
// - The drops: rain landing on the glass (fewer where it was wiped not long ago), growing slowly from the
//   mist, merging with any they touch (volume kept), and the heavy ones letting go: they run down in
//   irregular steps (stick, slip, a sideways drift that changes at each pin), sweep up the drops in their
//   way, leave small beads behind them and a cleared channel that mists over again.
// The glass settles into drizzle, not a downpour, however long it is watched: the small drops that land and the
// beads a run leaves do not grow and go back into the mist after BEAD_LIFE or so; the middling and large ones at
// rest are held to MAX_PER_MP and MAX_LARGE_PER_MP (the rain lands as small drops while they are full); a large
// one grows to its pin in about a minute and runs, and a run gives itself away as beads and a film along its
// channel until it stops, about middling again. (Measured headless over a 2000 x 1200 screen of glass, 8
// minutes: from the first minute on about 35 middling, 10 to 25 large, 100 to 150 small, two to five running;
// a run on screen 95% of the time.)
// No DOM here. Units: host px (CSS px from the host's top-left), seconds.

export const CELL = 8;
export const DELAY = 1.4;
export const GATHER = 26;
/** s: a wipe's smear fades with this time constant */
export const SMEAR_TAU = 1.5;
/** middling drops (2.4 to 5 px) at rest per CSS megapixel at most (their landings stop there) */
export const MAX_PER_MP = 14;
/** large drops (5 px and over) at rest per CSS megapixel at most (their landings stop there) */
export const MAX_LARGE_PER_MP = 5;
/** landings per CSS megapixel per second on fully wet glass */
export const LAND_PER_MP = 1.5;
/** s: a small drop, or a bead a run leaves, stays about this long before it goes back into the mist */
export const BEAD_LIFE = 18;
/** px/s a middling drop grows from the mist on fully wet glass (slower as it grows); a large one grows GROW_LARGE */
export const GROW = 0.01;
export const GROW_LARGE = 0.03;
/** the share of its volume a running drop leaves as a film along its channel, per px */
const FILM = 0.0008;
/** half the width of the wipe under the pointer, CSS px */
export const WIPE_HALF = 30;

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

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

export class Field {
  cols = 0;
  rows = 0;
  /** time the glass was last cleared here */
  clr = new Float32Array(0);
  /** time of the last smear here, its strength then, its direction (cos 2θ, sin 2θ) */
  smT = new Float32Array(0);
  smA = new Float32Array(0);
  smC = new Float32Array(0);
  /** 1 where the glass takes no water (a skipped photograph and a margin round it) */
  skip = new Uint8Array(0);
  /** how wet each row of the glass can be, 0..1 (the glass's soft top and foot, Sim.setProfile) */
  rowK = new Float32Array(0);

  constructor(w: number, h: number, clr0: number) {
    this.resize(w, h, clr0);
  }

  resize(w: number, h: number, clr0: number) {
    const cols = Math.ceil(w / CELL) + 2;
    const rows = Math.ceil(h / CELL) + 2;
    if (cols === this.cols && rows === this.rows) return;
    const n = cols * rows;
    const clr = new Float32Array(n).fill(clr0);
    const smT = new Float32Array(n).fill(-1e9);
    const smA = new Float32Array(n);
    const smC = new Float32Array(n * 2);
    // keep what there was where the columns agree (a taller host, images loading)
    if (cols === this.cols) {
      const m = Math.min(rows, this.rows) * cols;
      clr.set(this.clr.subarray(0, m));
      smT.set(this.smT.subarray(0, m));
      smA.set(this.smA.subarray(0, m));
      smC.set(this.smC.subarray(0, m * 2));
    }
    Object.assign(this, { cols, rows, clr, smT, smA, smC, skip: new Uint8Array(n), rowK: new Float32Array(rows).fill(1) });
  }

  wetOf(i: number, T: number) {
    if (this.skip[i]) return 0;
    return Math.min(1, Math.max(0, (T - this.clr[i] - DELAY) / GATHER));
  }

  /** wetness at a host point (nearest patch), within the glass's profile */
  wet(x: number, y: number, T: number) {
    const i = Math.round(x / CELL);
    const j = Math.round(y / CELL);
    if (i < 0 || j < 0 || i >= this.cols || j >= this.rows) return 0;
    return this.wetOf(j * this.cols + i, T) * this.rowK[j];
  }

  setSkip(rects: Rect[], margin: number) {
    this.skip.fill(0);
    for (const r of rects) {
      const i0 = Math.max(0, Math.floor((r.x - margin) / CELL));
      const i1 = Math.min(this.cols - 1, Math.ceil((r.x + r.w + margin) / CELL));
      const j0 = Math.max(0, Math.floor((r.y - margin) / CELL));
      const j1 = Math.min(this.rows - 1, Math.ceil((r.y + r.h + margin) / CELL));
      for (let j = j0; j <= j1; j++) this.skip.fill(1, j * this.cols + i0, j * this.cols + i1 + 1);
    }
  }

  /**
   * Clear the glass along a segment (a capsule of half-width `half`, soft at its edge). `keep` is how much
   * of the water stays in the core (0: clean). `smear` > 0 leaves a film along the stroke.
   */
  clear(ax: number, ay: number, bx: number, by: number, half: number, T: number, keep = 0, smear = 0, ageNow = 0) {
    const dx = bx - ax;
    const dy = by - ay;
    const L2 = dx * dx + dy * dy;
    const len = Math.sqrt(L2);
    const c2 = len > 1e-3 ? (dx * dx - dy * dy) / L2 : 1;
    const s2 = len > 1e-3 ? (2 * dx * dy) / L2 : 0;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - half) / CELL));
    const i1 = Math.min(this.cols - 1, Math.ceil((Math.max(ax, bx) + half) / CELL));
    const j0 = Math.max(0, Math.floor((Math.min(ay, by) - half) / CELL));
    const j1 = Math.min(this.rows - 1, Math.ceil((Math.max(ay, by) + half) / CELL));
    const t0 = T - ageNow;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const px = i * CELL;
        const py = j * CELL;
        const t = L2 > 1e-6 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / L2)) : 0;
        const d = Math.hypot(px - ax - dx * t, py - ay - dy * t);
        const k = (1 - smooth(half * 0.45, half, d)) * (1 - keep);
        if (k <= 0.004) continue;
        const idx = j * this.cols + i;
        const w = this.wetOf(idx, t0) * (1 - k);
        this.clr[idx] = w > 0 ? t0 - DELAY - w * GATHER : Math.max(this.clr[idx], t0);
        if (smear > 0) {
          const cur = this.smA[idx] * Math.exp(-(t0 - this.smT[idx]) / SMEAR_TAU);
          const nv = Math.max(cur, k * smear);
          if (nv > cur + 1e-3) {
            this.smA[idx] = nv;
            this.smT[idx] = t0;
            this.smC[idx * 2] = c2;
            this.smC[idx * 2 + 1] = s2;
          }
        }
      }
    }
  }

  /**
   * Read rows [j0, j0 + n) into an RGBA8 buffer for the mist shader. Returns whether anything there is still
   * changing (mist returning, a smear fading).
   */
  fill(out: Uint8Array, j0: number, n: number, T: number): boolean {
    let busy = false;
    const C = this.cols;
    for (let j = 0; j < n; j++) {
      const row = j0 + j;
      const o0 = j * C * 4;
      if (row < 0 || row >= this.rows) {
        out.fill(0, o0, o0 + C * 4);
        continue;
      }
      const rk = this.rowK[row];
      for (let i = 0; i < C; i++) {
        const idx = row * C + i;
        const o = o0 + i * 4;
        const w = this.wetOf(idx, T);
        if (w > 0 && w < 1 && rk > 0) busy = true;
        out[o] = Math.round(w * rk * 255);
        const a = this.smA[idx];
        if (a > 0) {
          const s = a * Math.exp(-(T - this.smT[idx]) / SMEAR_TAU);
          if (s < 0.004) {
            this.smA[idx] = 0;
            out[o + 1] = 0;
          } else {
            busy = true;
            out[o + 1] = Math.round(Math.min(1, s) * 255);
          }
          out[o + 2] = Math.round((this.smC[idx * 2] * 0.5 + 0.5) * 255);
          out[o + 3] = Math.round((this.smC[idx * 2 + 1] * 0.5 + 0.5) * 255);
        } else {
          out[o + 1] = 0;
          out[o + 2] = 128;
          out[o + 3] = 128;
        }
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
}

const cbrt = Math.cbrt;

export class Sim {
  drops: Drop[] = [];
  field: Field;
  /** the rain's clock, s: it runs only while the host is on screen */
  T: number;
  W: number;
  H: number;
  rnd: Rng;
  avoid: Rect[] = [];
  /** set when something visible changed since the last draw */
  changed = true;

  constructor(W: number, H: number, T0: number, seed = 1) {
    this.W = W;
    this.H = H;
    this.T = T0;
    this.rnd = rng(seed);
    this.field = new Field(W, H, 0);
  }

  resize(W: number, H: number) {
    this.W = W;
    this.H = H;
    // new glass is as wet as the glass has been for the whole visit
    this.field.resize(W, H, 0);
    this.setProfile(this.top, this.fadeTop, this.fadeFoot);
    this.changed = true;
  }

  /** the glass's top (host px) and the soft edges: dry above top - fadeTop, wet from top, dry again at the host's foot over fadeFoot */
  top = -1e9;
  fadeTop = 1;
  fadeFoot = 0;
  setProfile(top: number, fadeTop: number, fadeFoot: number) {
    this.top = top;
    this.fadeTop = Math.max(1, fadeTop);
    this.fadeFoot = fadeFoot;
    const f = this.field;
    for (let j = 0; j < f.rows; j++) f.rowK[j] = this.prof(j * CELL);
    for (const d of this.drops) if (this.prof(d.y) < 0.02) d.aTo = 0;
    this.changed = true;
  }

  /** how wet the glass can be at host y, 0..1 */
  prof(y: number) {
    return smooth(this.top - this.fadeTop, this.top, y) * (this.fadeFoot > 0 ? smooth(this.H, this.H - this.fadeFoot, y) : 1);
  }

  setAvoid(rects: Rect[]) {
    this.avoid = rects;
    this.field.setSkip(rects, CELL * 1.5);
    for (const d of this.drops) if (this.near(d.x, d.y, d.r + 8)) d.aTo = 0;
    this.changed = true;
  }

  near(x: number, y: number, m: number) {
    for (const r of this.avoid) if (x > r.x - m && x < r.x + r.w + m && y > r.y - m && y < r.y + r.h + m) return true;
    return false;
  }

  make(x: number, y: number, r: number, a = 0): Drop {
    const R = this.rnd;
    return {
      x, y, tx: x, ty: y, r: a > 0 ? r : r * 0.7, rTo: r, a, aTo: 1,
      pin: 6 + 2 * R(),
      run: false, hold: 0, left: 0, v: 0, dx: (R() - 0.5) * 0.3, trail: 0,
      st: 0, wob: r > 3.5 ? 0.02 + 0.03 * R() : 0.01 * R(), ph: R() * 6.283, dead: false, bead: false, life: 0,
    };
  }

  /** a bead: a small drop that does not grow and goes back into the mist after `life` s */
  bead(x: number, y: number, r: number, a: number, life: number): Drop {
    const b = this.make(x, y, r, a);
    b.pin = 99;
    b.bead = true;
    b.life = life;
    return b;
  }

  /** a landing raindrop's size: a little over half of them small, a third middling, one in seventeen heavy */
  size() {
    const R = this.rnd;
    const u = R();
    if (u < 0.06) return 4.8 + 4.4 * R();
    if (u < 0.44) return 2.4 + 2.6 * R();
    return 1.1 + 1.3 * Math.pow(R(), 1.4);
  }

  /**
   * Rain landing on the glass in a region, for dt seconds; k scales the rain and the most drops there can be. The
   * small ones are beads; the middling and large ones land while there are fewer than their most at rest there.
   */
  land(x0: number, y0: number, x1: number, y1: number, dt: number, k = 1) {
    const area = Math.max(0, x1 - x0) * Math.max(0, y1 - y0) * 1e-6;
    if (area <= 0 || k <= 0) return;
    let mid = 0;
    let large = 0;
    for (const d of this.drops) if (!d.bead && !d.run && !d.dead && d.x >= x0 && d.x <= x1 && d.y >= y0 && d.y <= y1) d.rTo < 5 ? mid++ : large++;
    const kk = Math.min(1, k);
    const fullMid = mid >= MAX_PER_MP * area * kk;
    const fullLarge = large >= MAX_LARGE_PER_MP * area * kk;
    const R = this.rnd;
    let m = LAND_PER_MP * area * dt * k;
    while (m > 0) {
      if (R() < m) {
        const x = x0 + R() * (x1 - x0);
        const y = y0 + R() * (y1 - y0);
        const r = this.size();
        const small = r < 2.4;
        const w = this.field.wet(x, y, this.T);
        // rain lands anywhere, but drops stay on (and grow on) wet glass: freshly cleared glass takes them back slowly
        if ((small || (r < 5 ? !fullMid : !fullLarge)) && R() < this.prof(y) * (0.5 + 0.5 * Math.pow(w, 1.5)) && !this.near(x, y, r + 10))
          this.drops.push(small ? this.bead(x, y, r, 0, BEAD_LIFE * (0.5 + R())) : this.make(x, y, r));
      }
      m -= 1;
    }
  }

  /** neighbours within reach, by a coarse grid */
  private grid(ds: Drop[]) {
    const B = 32;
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
      } else if (!d.run) d.rTo += dt * this.field.wet(d.x, d.y, T) * (d.rTo >= 5 ? GROW_LARGE : GROW / (1 + 0.15 * Math.min(d.rTo, 4)));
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
      // touching drops merge: the larger takes the smaller
      near(d.x, d.y, (o) => {
        if (o === d || o.dead || d.dead || o.aTo === 0 || d.aTo === 0) return;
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
        d.v = (50 + 150 * R()) * Math.min(2.2, heavy * heavy);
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
        born.push(this.bead(d.x + (R() - 0.5) * d.r * 0.5, d.y - d.r * (1.1 + 0.6 * d.st), rb, 1, BEAD_LIFE * (0.6 + 0.8 * R())));
        d.rTo = cbrt(Math.max(0.1, d.rTo ** 3 - rb ** 3));
      }
    }
    if (d.left <= 0) d.hold = 0.4 * (0.06 + 0.9 * R() * R()) * Math.min(2.2, 1 / (heavy * heavy));
    // it stops when it has given enough of itself away, about middling again
    if (d.rTo < Math.min(d.pin * 0.8, 5)) {
      d.run = false;
      d.st = 0.1;
      d.pin = Math.max(d.pin, d.rTo * 1.3);
    }
    // it leaves the glass at the host's foot or where the glass takes no water
    if (d.y - d.r > this.H || this.near(d.x, d.y + d.r, 6)) d.aTo = 0;
  }

  /** the pointer wipes from a to b */
  wipe(ax: number, ay: number, bx: number, by: number, half = WIPE_HALF) {
    this.field.clear(ax, ay, bx, by, half, this.T, 0, 0.9);
    const dx = bx - ax;
    const dy = by - ay;
    const L2 = Math.max(1e-6, dx * dx + dy * dy);
    for (const d of this.drops) {
      if (d.dead || d.aTo === 0) continue;
      const t = Math.min(1, Math.max(0, ((d.x - ax) * dx + (d.y - ay) * dy) / L2));
      const px = ax + dx * t;
      const py = ay + dy * t;
      const dist = Math.hypot(d.x - px, d.y - py);
      if (dist < half * 0.62 + d.r * 0.3) {
        d.aTo = 0;
        d.dead = d.a <= 0;
        d.run = false;
      } else if (dist < half + d.r) {
        // water at the stroke's edge is pushed aside, and some of it spread thin
        const k = (half + d.r * 0.7) / Math.max(dist, 1e-3);
        d.tx = px + (d.x - px) * k;
        d.ty = py + (d.y - py) * k;
        d.x = d.tx;
        d.y = d.ty;
        d.rTo *= 0.8;
      }
    }
    this.changed = true;
  }

  /**
   * A composed state for a region: what the glass looks like after a while in this rain (dev 0..1), as the
   * live rain settles it: small beads, middling and large drops at rest, and at full development a few runs,
   * each a cleared, partly misted channel with beads along it and the drop that made it at its foot. Used for
   * ?rain=heavy, for reduced motion and phones, and to fill glass the visitor has not yet seen.
   */
  scatter(x0: number, y0: number, x1: number, y1: number, dev: number) {
    const R = this.rnd;
    const T = this.T;
    const area = Math.max(0, x1 - x0) * Math.max(0, y1 - y0) * 1e-6;
    const placed: Drop[] = [];
    const free = (x: number, y: number, r: number) => {
      if (this.near(x, y, r + 10) || R() > this.prof(y)) return false;
      for (const o of placed) if ((o.x - x) ** 2 + (o.y - y) ** 2 < ((o.r + r) * 1.15 + 1.5) ** 2) return false;
      return true;
    };
    // the runs first, so the drops avoid their channels
    const runs = dev > 0.55 ? Math.round(area * 0.8 * dev + R() * 0.6) : 0;
    const channels: { x: number; y: number }[][] = [];
    for (let k = 0; k < runs; k++) {
      let x = x0 + 40 + R() * Math.max(0, x1 - x0 - 80);
      let y = y0 + R() * (y1 - y0) * 0.7;
      const L = 120 + R() * 420;
      const age = R() * GATHER * 0.9;
      const r = 5 + 2 * R();
      if (this.near(x, y, 20) || this.prof(y) < 0.9) continue;
      const path: { x: number; y: number }[] = [{ x, y }];
      let dx = (R() - 0.5) * 0.3;
      let gone = 0;
      let bead = 0;
      while (gone < L && y < y1 - 12) {
        const st = r * (1 + 3 * R());
        const nx = x + dx * st;
        const ny = y + st;
        if (this.near(nx, ny, r + 8)) break;
        this.field.clear(x, y, nx, ny, Math.max(CELL * 0.75, r * 0.95), T, 0, 0, age);
        bead += st;
        if (bead > r * (1.4 + 1.8 * R())) {
          bead = 0;
          if (R() < 0.75) placed.push(this.bead(nx + (R() - 0.5) * r * 0.5, ny - r * 1.2, r * (0.15 + 0.17 * R()), 1, BEAD_LIFE * (0.2 + 1.2 * R())));
        }
        x = nx;
        y = ny;
        gone += st;
        dx = Math.max(-0.5, Math.min(0.5, dx + (R() - 0.5) * 0.5));
        path.push({ x, y });
      }
      if (gone < 60) continue;
      const foot = this.make(x, y, r, 1);
      foot.pin = r * 1.35;
      foot.st = 0.12;
      placed.push(foot);
      channels.push(path);
    }
    const inChannel = (x: number, y: number, r: number) => {
      for (const p of channels) for (const q of p) if ((q.x - x) ** 2 + (q.y - y) ** 2 < (r + 9) ** 2) return true;
      return false;
    };
    // the large drops, merged from several and not yet run: irregular, at rest; then the middling ones; then the
    // small beads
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
    place(Math.round(area * MAX_LARGE_PER_MP * 0.9 * dev + R() * 0.5), () => 5 + 3 * R(), (x, y, r) => {
      const d = this.make(x, y, r, 1);
      d.pin = r * 1.3;
      d.wob = 0.035 + 0.035 * R();
      placed.push(d);
    });
    place(Math.round(area * MAX_PER_MP * 0.9 * dev), () => 2.4 + 2.6 * R(), (x, y, r) => {
      const d = this.make(x, y, r, 1);
      if (r > 3.5) d.wob = 0.02 + 0.04 * R();
      placed.push(d);
    });
    place(Math.round(area * 40 * dev), () => 1.1 + 1.3 * Math.pow(R(), 1.4), (x, y, r) => placed.push(this.bead(x, y, r, 1, BEAD_LIFE * (0.2 + R()))));
    this.drops.push(...placed);
    this.changed = true;
  }
}
