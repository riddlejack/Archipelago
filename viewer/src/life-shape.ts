// The bodies of animals. Two plans, a beast that walks on four legs and a bird, each a fixed net of rings round a spine that
// numbers pull into any species. Every body of a plan has the same points in the same order, so one draw can hold them all.
import * as THREE from 'three/webgpu';

export type C3 = readonly [number, number, number];
type P2 = readonly [number, number];
const V = THREE.Vector3, D = Math.PI / 180;
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export const tone = (a: C3, b: C3, t: number): C3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** A smooth line through points that never overshoots them. */
export function line(pts: readonly P2[]): (t: number) => number {
  const n = pts.length, s = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / (p[0] - pts[i][0]));
  const m = pts.map((_, i) => (i === 0 ? s[0] : i === n - 1 ? s[n - 2] : s[i - 1] * s[i] <= 0 ? 0 : (2 * s[i - 1] * s[i]) / (s[i - 1] + s[i])));
  return (t) => {
    if (t <= pts[0][0]) return pts[0][1];
    let i = 0;
    while (i < n - 2 && t > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], u = Math.min(1, (t - pts[i][0]) / h), u2 = u * u, u3 = u2 * u;
    return pts[i][1] * (2 * u3 - 3 * u2 + 1) + m[i] * h * (u3 - 2 * u2 + u) + pts[i + 1][1] * (3 * u2 - 2 * u3) + m[i + 1] * h * (u3 - u2);
  };
}

/** One slice across a spine that lies in the body's own middle plane: its centre, the way the spine runs there, and how far it reaches. */
export interface Slice { x: number; y: number; z?: number; a: number; w: number; up: number; dn: number }
export interface Point { p: THREE.Vector3; n: THREE.Vector3; part: number; t: number; /** round the ring: 1 top, -1 bottom */ v: number; side: number; local: [number, number, number, number]; mark: number; colour: C3; occ: number }

/** What a body is built up in. x runs forward, y up, z to its right; the unit is its own size. */
export class Flesh {
  /** how long the hair is at each point, 0 to 1 */
  pile?: number[];
  readonly pts: Point[] = [];
  readonly idx: number[] = [];

  add(x: number, y: number, z: number, part: number, t: number, v: number, side: number): number {
    this.pts.push({ p: new V(x, y, z), n: new V(), part, t, v, side, local: [x, y, z, 0], mark: 0, colour: [1, 0, 1], occ: 1 });
    return this.pts.length - 1;
  }

  /** Close a new piece: turn its faces outward and work out its normals. */
  private seal(from: number, tri: number[], flip: boolean | null = null): void {
    const a = new V(), b = new V(), c = new V(), P = this.pts;
    if (flip === null) {
      let vol = 0;
      for (let i = 0; i < tri.length; i += 3) vol += P[tri[i]].p.dot(a.copy(P[tri[i + 1]].p).cross(P[tri[i + 2]].p));
      flip = vol < 0;
    }
    for (let i = 0; i < tri.length; i += 3) {
      if (flip) [tri[i + 1], tri[i + 2]] = [tri[i + 2], tri[i + 1]];
      b.subVectors(P[tri[i + 1]].p, P[tri[i]].p); c.subVectors(P[tri[i + 2]].p, P[tri[i]].p); a.crossVectors(b, c);
      for (let k = 0; k < 3; k++) P[tri[i + k]].n.add(a);
      this.idx.push(tri[i], tri[i + 1], tri[i + 2]);
    }
    for (let i = from; i < P.length; i++) if (P[i].n.lengthSq() < 1e-14) P[i].n.set(0, 1, 0); else P[i].n.normalize();
  }

  /** Move the points from `from` on, a piece just made, and work out how they face anew; its closed ends keep the way they had. */
  mould(from: number, by: (p: THREE.Vector3) => void): void {
    const P = this.pts, a = new V(), b = new V(), c = new V(), open = (p: Point) => p.t > 0 && p.t < 1;
    for (let i = from; i < P.length; i++) { by(P[i].p); P[i].local = [P[i].p.x, P[i].p.y, P[i].p.z, 0]; if (open(P[i])) P[i].n.set(0, 0, 0); }
    for (let i = 0; i < this.idx.length; i += 3) {
      const t = [this.idx[i], this.idx[i + 1], this.idx[i + 2]];
      if (Math.min(...t) < from) continue;
      a.crossVectors(b.subVectors(P[t[1]].p, P[t[0]].p), c.subVectors(P[t[2]].p, P[t[0]].p));
      for (const k of t) if (open(P[k])) P[k].n.add(a);
    }
    for (let i = from; i < P.length; i++) P[i].n.normalize();
  }

  /** Skin over a row of slices. `box` below 1 squares the section off. */
  loft(s: Slice[], seg: number, part: number, box = 1, side = 0): number {
    const from = this.pts.length, tri: number[] = [], pw = (v: number) => Math.sign(v) * Math.abs(v) ** box;
    s.forEach((q, i) => {
      const ux = -Math.sin(q.a), uy = Math.cos(q.a);
      for (let k = 0; k < seg; k++) {
        const f = ((k + 0.5) / seg) * Math.PI * 2, c = pw(Math.cos(f)), h = pw(Math.sin(f)), u = h * (h > 0 ? q.up : q.dn);
        this.add(q.x + ux * u, q.y + uy * u, (q.z ?? 0) + c * q.w, part, i / (s.length - 1), h, side);
      }
    });
    for (let i = 0; i < s.length - 1; i++) for (let k = 0; k < seg; k++) {
      const a = from + i * seg + k, b = from + i * seg + ((k + 1) % seg);
      tri.push(a, b, a + seg, b, b + seg, a + seg);
    }
    this.seal(from, tri);
    // a ring closed to a point has no way of its own to face but along the spine
    for (const [i, d] of [[0, -1], [s.length - 1, 1]] as P2[]) if (s[i].w < 0.004) for (let k = 0; k < seg; k++) this.pts[from + i * seg + k].n.set(Math.cos(s[i].a) * d, Math.sin(s[i].a) * d, 0);
    return from;
  }

  /** A round limb along any path in space, closed at its tip. */
  tube(path: THREE.Vector3[], r: (t: number) => number, seg: number, part: number, side = 0, flat = 1): number {
    const from = this.pts.length, tri: number[] = [], m = path.length - 1, t = new V(), a = new V(), b = new V(), hint = new V(0.13, 0.31, 0.94);
    path.forEach((q, i) => {
      t.subVectors(path[Math.min(i + 1, m)], path[Math.max(i - 1, 0)]);
      if (t.lengthSq() < 1e-12) t.set(0, 1, 0);
      t.normalize();
      a.crossVectors(t, hint).normalize(); b.crossVectors(t, a);
      for (let k = 0; k < seg; k++) {
        const f = (k / seg) * Math.PI * 2, c = Math.cos(f) * r(i / m), s = Math.sin(f) * r(i / m) * flat;
        this.add(q.x + a.x * c + b.x * s, q.y + a.y * c + b.y * s, q.z + a.z * c + b.z * s, part, i / m, s, side);
      }
    });
    for (let i = 0; i < m; i++) for (let k = 0; k < seg; k++) {
      const c = from + i * seg + k, e = from + i * seg + ((k + 1) % seg);
      tri.push(c, e, c + seg, e, e + seg, c + seg);
    }
    this.seal(from, tri);
    return from;
  }

  /** A sheet of rows by columns, given by a function; two sheets back to back when `thick`. */
  sheet(rows: number, cols: number, at: (r: number, c: number) => readonly [number, number, number], part: number, side = 0): number {
    const from = this.pts.length, tri: number[] = [];
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) { const q = at(r / rows, c / cols); this.add(q[0], q[1], q[2], part, r / rows, c / cols, side); }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const a = from + r * (cols + 1) + c;
      tri.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1);
    }
    this.seal(from, tri, false);
    return from;
  }

  /** Let `limb`s shade as if they grew out of the trunk where they meet it, so no seam shows. */
  graft(trunk: (p: Point) => boolean, limb: (p: Point) => number): void {
    const T = this.pts.filter(trunk), n = new V(), d = new V();
    for (const q of this.pts) {
      const reach = limb(q);
      if (reach <= 0) continue;
      let sum = 0, out = 0;
      n.set(0, 0, 0);
      for (const p of T) {
        const e = d.subVectors(q.p, p.p).lengthSq(), w = Math.exp(-e / 0.0035) + 1e-12;
        sum += w; out += w * d.dot(p.n); n.addScaledVector(p.n, w);
      }
      const w = 1 - ease(0, reach, out / sum);
      if (w > 0) q.n.lerp(n.normalize(), w * 0.92).normalize();
    }
  }
}

// ------------------------------------------------------------------------------------------------------------ beasts

export const TORSO = 0, NECK = 1, HEAD = 2, EAR = 3, HORN = 4, TAIL = 5, LEG = 6, EYE = 7; // LEG's side says which: 0 left fore, 1 right fore, 2 left hind, 3 right hind

/** A leg as points down its middle: x, y, half depth, half width. Shoulder or hip first; `joint` and `ankle` are the ones that bend. */
type Leg = { at: readonly (readonly [number, number, number, number])[]; joint: number; ankle: number };

export interface Beast {
  /** torso: length, then lines along it from tail (0) to chest (1): the back, the belly, half its width */
  len: number; top: P2[]; low: P2[]; wide: P2[]; box?: number;
  /** neck: where it leaves (along the torso, height), length, angle at each end, half depth and half width at each end */
  neck: { f: number; y: number; len: number; a: P2; deep: P2; wide: P2; ruff?: number; mane?: number };
  /** head: length, half depth of jaw, half depth of nose, half width, angle at rest; `crown` lifts the brow */
  head: { len: number; jaw: number; nose: number; wide: number; a: number; crown?: number; /** a round skull with a small muzzle, for what has paws and a short face */ snub?: 1; /** and a blunt one, its eyes set to the front: a cat's */ blunt?: 1; /** broad across the muzzle, as cattle are */ square?: 1; /** how far a beard hangs from its chin */ beard?: number; /** how much thicker its forehead is with hair */ mop?: number };
  ear: { len: number; wide: number; out: number; up: number; /** a broad foot and a point */ peak?: 1 };
  fore: Leg; hind: Leg; /** metres out from the middle, fore and hind */ stance: P2; foreAt: number; hindAt: number;
  tail: { len: number; r: number; tip: number; a: number; droop: number; /** thick with hair from near the root to a rounded end */ brush?: 1 };
  hoof: number; stride: number; /** it walks on its whole sole, thick-legged, its shoulders and thighs under the skin of its flanks */ sole?: 1;
  /** the angle its trunk rears to when it looks up, and whether it leaps along */
  rear?: number; hop?: number;
  /** its head goes down only this far, 1 to the ground */
  graze?: number;
}

const D0 = { // a deer, one unit at the shoulder
  top: [[0, .80], [.05, .905], [.14, .955], [.26, .965], [.45, .945], [.62, .955], [.76, .995], [.86, .975], [.94, .915], [1, .80]] as P2[],
  low: [[0, .74], [.05, .67], [.14, .62], [.28, .585], [.5, .54], [.68, .51], [.80, .51], [.90, .57], [1, .72]] as P2[],
  wide: [[0, .05], [.05, .095], [.15, .125], [.3, .13], [.5, .15], [.66, .148], [.8, .125], [.92, .095], [1, .05]] as P2[],
};
/** A run of points moved and scaled in height about the belly line. */
const swell = (l: P2[], dy: number | ((t: number) => number)): P2[] => l.map(([t, v]) => [t, v + (typeof dy === 'number' ? dy : dy(t))]);
const bump = (at: number, wide: number, h: number) => (t: number) => h * Math.exp(-(((t - at) / wide) ** 2));

/** Legs of a hoofed beast, from how thick they are and how deep the thigh. Heights are shares of the shoulder's. */
const fore = (k: number, up = 1, y = .80): Leg => ({ joint: 4, ankle: 6, at: [
  [.0, y, .085 * up, .030], [.005, y - .10, .122 * up, .052], [-.01, y - .20, .098 * up, .050], [-.012, Math.min(.465, y - .27), .050 * k, .040 * k], [.004, .325, .033 * k, .031 * k], [.0, .23, .022 * k, .020 * k],
  [-.004, .112, .029 * k, .026 * k], [.014, .062, .022 * k, .023 * k], [.024, .036, .034 * k, .031 * k], [.030, .0, .044 * k, .036 * k]] });
const hind = (k: number, up = 1, y = .84): Leg => ({ joint: 4, ankle: 6, at: [
  [-.01, y, .115 * up, .034], [-.005, y - .12, .158 * up, .066], [.022, y - .245, .128 * up, .062], [-.022, Math.min(.50, y - .32), .070 * k, .046 * k], [-.078, Math.min(.395, y - .41), .041 * k, .033 * k], [-.066, .27, .025 * k, .022 * k],
  [-.050, .118, .030 * k, .026 * k], [-.032, .064, .023 * k, .023 * k], [-.022, .037, .034 * k, .031 * k], [-.014, .0, .044 * k, .036 * k]] });

const DEER: Beast = {
  len: 1.06, ...D0, neck: { f: .84, y: .80, len: .54, a: [36, 66], deep: [.165, .078], wide: [.088, .050], ruff: .025 }, head: { len: .37, jaw: .082, nose: .041, wide: .060, a: -26 },
  ear: { len: .17, wide: .036, out: 52, up: 20 }, fore: fore(1), hind: hind(1), stance: [.075, .082], foreAt: .79, hindAt: .15, tail: { len: .11, r: .026, tip: .012, a: -112, droop: 14 }, hoof: 1, stride: .66,
};
const slim = (k: number): Pick<Beast, 'fore' | 'hind'> => ({ fore: fore(k, .92), hind: hind(k, .94) });
const HORSE: Beast = {
  len: 1.06, neck: { f: .84, y: .785, len: .56, a: [32, 50], deep: [.225, .112], wide: [.108, .060], mane: .05 }, head: { len: .42, jaw: .100, nose: .058, wide: .070, a: -44, crown: .9 },
  top: [[0, .78], [.05, .90], [.14, .965], [.26, .985], [.45, .955], [.62, .955], [.76, .995], [.86, .97], [.94, .90], [1, .78]],
  low: [[0, .72], [.05, .63], [.14, .565], [.28, .515], [.5, .475], [.72, .465], [.84, .495], [.93, .57], [1, .69]],
  wide: [[0, .06], [.05, .12], [.15, .165], [.3, .165], [.5, .175], [.66, .168], [.8, .15], [.92, .12], [1, .06]],
  ear: { len: .10, wide: .024, out: 16, up: 62 }, fore: fore(1.16, 1.12), hind: hind(1.16, 1.12), stance: [.085, .095], foreAt: .79, hindAt: .15, tail: { len: .60, r: .036, tip: .066, a: -116, droop: 26 }, hoof: 1.35, stride: .72,
};
const CATTLE: Beast = {
  len: 1.24, neck: { f: .82, y: .725, len: .48, a: [14, 24], deep: [.235, .122], wide: [.150, .078], ruff: .075 }, head: { len: .385, jaw: .118, nose: .076, wide: .092, a: -42, crown: .84, square: 1 },
  top: [[0, .84], [.03, .965], [.08, .985], [.20, .995], [.32, .972], [.45, .960], [.62, .962], [.76, .985], [.84, .955], [.92, .87], [1, .72]],
  low: [[0, .72], [.05, .62], [.12, .56], [.20, .500], [.30, .445], [.42, .395], [.56, .380], [.70, .395], [.80, .400], [.88, .42], [.95, .50], [1, .62]],
  wide: [[0, .08], [.04, .165], [.12, .205], [.20, .215], [.28, .195], [.5, .235], [.64, .215], [.76, .190], [.84, .165], [.92, .105], [1, .04]], box: .84,
  ear: { len: .130, wide: .046, out: 82, up: -4 }, fore: fore(1.42, 1.06, .78), hind: hind(1.42, 1.10), stance: [.10, .115], foreAt: .80, hindAt: .13, tail: { len: .60, r: .018, tip: .034, a: -98, droop: 4 }, hoof: 1.3, stride: .64,
};
const GAZELLE: Beast = {
  ...DEER, len: 1.02, ...slim(.86), neck: { f: .85, y: .81, len: .48, a: [46, 70], deep: [.125, .058], wide: [.070, .040] }, head: { len: .30, jaw: .066, nose: .030, wide: .048, a: -30 },
  ear: { len: .17, wide: .030, out: 34, up: 44 }, tail: { len: .22, r: .014, tip: .020, a: -106, droop: 6 }, low: swell(D0.low, -.01),
};
const GOAT: Beast = {
  ...DEER, len: 1.12, low: swell(D0.low, -.075), top: swell(D0.top, bump(.8, .16, .012)), wide: D0.wide.map(([t, v]) => [t, v * 1.18]), fore: fore(1.24, 1.1), hind: hind(1.2, 1.05), neck: { f: .85, y: .79, len: .42, a: [30, 58], deep: [.165, .080], wide: [.090, .054], ruff: .02 },
  head: { len: .33, jaw: .082, nose: .042, wide: .056, a: -34, crown: .9 }, ear: { len: .14, wide: .030, out: 74, up: 4 }, tail: { len: .13, r: .026, tip: .014, a: -70, droop: -30 }, stride: .60,
};
/** A leg that ends in a paw: `y` where it joins the trunk, `k` how thick. Knees and elbows sit lower than a deer's, and the foot lies flat. */
const paw = (y: number, k: number, up: number, long = 1): Leg => ({ joint: 4, ankle: 6, at: [
  [0, y, .10 * up, .034], [.005, y - .12, .125 * up, .056], [-.01, y - .24, .085 * up, .050], [-.018, .44, .052 * k, .042 * k], [-.012, .33, .042 * k, .036 * k], [.004, .20, .034 * k, .031 * k],
  [.012, .105, .034 * k, .033 * k], [.024, .062, .034 * k, .038 * k], [.040 * long, .034, .036 * k, .043 * k], [.078 * long, .004, .026 * k, .036 * k]] });
const haunch = (y: number, k: number, up: number, long = 1): Leg => ({ joint: 4, ankle: 6, at: [
  [0, y, .11 * up, .040], [.02, y - .13, .155 * up, .068], [.05, y - .27, .115 * up, .060], [.012, .46, .070 * k, .048 * k], [-.075, .33, .046 * k, .036 * k], [-.088, .22, .034 * k, .030 * k],
  [-.070, .105, .034 * k, .033 * k], [-.055, .060, .034 * k, .037 * k], [-.030 * long, .034, .037 * k, .043 * k], [.020 * long, .004, .026 * k, .036 * k]] });
/** A heavy leg that ends in a flat foot, sole down from the heel: bears and what walks like them. */
const bulk = (y: number, k: number, up: number, rear = 0): Leg => ({ joint: 4, ankle: 6, at: [
  [0, y, .115 * up, .040], [.01, y * .84, .150 * up, .070], [rear ? .03 : -.01, y * .66, .115 * up, .066], [rear ? .015 : -.02, y * .52, .062 * k, .046 * k], [rear ? -.030 : -.014, y * .38, .050 * k, .042 * k], [rear ? -.035 : .0, y * .24, .042 * k, .038 * k],
  [rear ? -.030 : .008, .105, .040 * k, .038 * k], [rear ? -.010 : .022, .064, .042 * k, .041 * k], [.035, .036, .046 * k, .045 * k], [.085, .004, .030 * k, .038 * k]] });
/** What goes on paws and hunts: a level back, a deep chest, a waist. */
const DOG: Beast = {
  len: 1.22, top: [[0, .80], [.04, .905], [.12, .955], [.26, .955], [.45, .945], [.62, .955], [.77, .985], [.87, .965], [.95, .90], [1, .78]], low: [[0, .74], [.05, .69], [.14, .655], [.28, .625], [.5, .53], [.70, .455], [.84, .465], [.93, .54], [1, .70]],
  wide: [[0, .05], [.05, .095], [.15, .125], [.3, .118], [.5, .132], [.66, .145], [.8, .130], [.92, .100], [1, .05]],
  neck: { f: .87, y: .79, len: .36, a: [38, 58], deep: [.175, .125], wide: [.105, .088], ruff: .03 }, head: { len: .39, jaw: .124, nose: .058, wide: .102, a: -9 }, ear: { len: .15, wide: .064, out: 44, up: 34 },
  fore: paw(.80, 1.05, 1), hind: haunch(.82, 1.05, 1), stance: [.078, .085], foreAt: .81, hindAt: .13, tail: { len: .62, r: .036, tip: .030, a: -118, droop: -26 }, hoof: 0, stride: .62, graze: .55,
};
/** Small, and forever crouched: the back is a bow and the hind legs fold under it. */
const HARE: Beast = {
  len: 1.72, top: [[0, .56], [.06, .80], [.16, 1.02], [.30, 1.13], [.46, 1.10], [.62, .98], [.76, .90], [.87, .86], [.95, .80], [1, .68]], low: [[0, .44], [.06, .32], [.16, .25], [.30, .23], [.5, .25], [.70, .28], [.84, .34], [.93, .44], [1, .58]],
  wide: [[0, .10], [.06, .22], [.16, .31], [.30, .335], [.46, .30], [.62, .25], [.78, .21], [.92, .16], [1, .08]], box: 1,
  neck: { f: .90, y: .72, len: .22, a: [34, 52], deep: [.27, .19], wide: [.21, .150] }, head: { len: .54, jaw: .190, nose: .05, wide: .155, a: -20, snub: 1 }, ear: { len: .56, wide: .095, out: 14, up: 72 },
  fore: { joint: 4, ankle: 6, at: [[0, .62, .13, .05], [0, .52, .13, .07], [-.01, .42, .10, .065], [-.02, .32, .07, .055], [-.01, .24, .055, .048], [0, .16, .05, .046], [.01, .10, .05, .048], [.03, .06, .052, .052], [.07, .035, .052, .055], [.15, .006, .035, .045]] },
  hind: { joint: 3, ankle: 6, at: [[0, .66, .22, .07], [.05, .54, .30, .11], [.14, .42, .25, .11], [.20, .29, .14, .085], [.04, .20, .09, .065], [-.11, .13, .07, .058], [-.20, .075, .062, .056], [-.06, .05, .055, .060], [.14, .035, .052, .062], [.32, .008, .035, .050]] },
  stance: [.12, .22], foreAt: .84, hindAt: .24, tail: { len: .14, r: .085, tip: .06, a: 150, droop: -20 }, hoof: 0, stride: 1.9, hop: 1, rear: 14, graze: .8,
};
/** Thick in the skin and low on its legs: marmots and their kind. */
const MARMOT: Beast = {
  ...HARE, len: 2.0, top: swell(HARE.top, bump(.3, .3, -.12)), low: swell(HARE.low, -.06), head: { len: .50, jaw: .185, nose: .05, wide: .170, a: -10, snub: 1 }, ear: { len: .09, wide: .06, out: 50, up: 30 },
  tail: { len: .62, r: .07, tip: .10, a: 176, droop: 8, brush: 1 }, stride: 1.3, rear: 48,
};
const FORMS: Record<string, Beast> = {
  dog: DOG,
  fox: { ...DOG, len: 1.42, low: swell(DOG.low, .02), neck: { ...DOG.neck, len: .32, a: [30, 48], ruff: .05 }, head: { len: .43, jaw: .118, nose: .034, wide: .110, a: -9 }, ear: { len: .22, wide: .068, out: 22, up: 62 },
    fore: paw(.78, .95, .95), hind: haunch(.80, .95, .95), tail: { len: 1.0, r: .045, tip: .098, a: -128, droop: -38, brush: 1 } },
  jackal: { ...DOG, len: 1.24, head: { len: .39, jaw: .104, nose: .040, wide: .090, a: -9 }, ear: { len: .22, wide: .066, out: 24, up: 60 }, tail: { len: .68, r: .036, tip: .068, a: -112, droop: -12, brush: 1 } },
  // round-headed and short in the muzzle, close to the ground, and out in the open it carries its tail up
  cat: { ...DOG, len: 1.27, top: swell(DOG.top, bump(.5, .3, -.03)), low: swell(DOG.low, bump(.45, .45, -.10)), wide: DOG.wide.map(([t, v]) => [t, v * 1.16]), neck: { f: .88, y: .78, len: .23, a: [30, 44], deep: [.190, .165], wide: [.125, .130], ruff: .03 }, head: { len: .285, jaw: .172, nose: .098, wide: .182, a: -8, snub: 1, blunt: 1 },
    ear: { len: .155, wide: .088, out: 26, up: 70, peak: 1 }, fore: paw(.78, 1.42, 1.08), hind: haunch(.80, 1.42, 1.2), tail: { len: 1.02, r: .056, tip: .050, a: 146, droop: -52 }, stride: .7 },
  monkey: { ...DOG, len: 1.02, top: swell(DOG.top, bump(.35, .3, .04)), low: swell(DOG.low, -.06), wide: DOG.wide.map(([t, v]) => [t, v * 1.15]), neck: { f: .90, y: .84, len: .20, a: [30, 44], deep: [.14, .11], wide: [.095, .085], ruff: .05 }, head: { len: .30, jaw: .140, nose: .04, wide: .118, a: -22, snub: 1 },
    ear: { len: .08, wide: .046, out: 84, up: 12 }, tail: { len: .52, r: .030, tip: .022, a: 150, droop: 50 }, graze: .8 },
  // hauled out, it lies: a spindle with two hands at its front and two at its end, that goes nowhere
  seal: { ...DOG, len: 4.1, top: [[0, .20], [.05, .27], [.15, .46], [.32, .80], [.5, 1.00], [.66, 1.06], [.80, 1.01], [.91, .90], [.97, .80], [1, .70]], low: [[0, .04], [.05, -.01], [.15, -.06], [.32, -.09], [.5, -.10], [.66, -.08], [.80, .02], [.91, .20], [.97, .32], [1, .44]],
    wide: [[0, .10], [.05, .14], [.15, .24], [.32, .46], [.5, .58], [.66, .60], [.80, .53], [.91, .42], [1, .24]], neck: { f: .92, y: .62, len: .40, a: [20, 26], deep: [.38, .25], wide: [.39, .245], ruff: .02 }, head: { len: .64, jaw: .235, nose: .085, wide: .235, a: -4, snub: 1 }, ear: { len: .008, wide: .006, out: 60, up: 20 },
    fore: { joint: 4, ankle: 6, at: [[0, .34, .10, .05], [.01, .28, .12, .05], [.02, .23, .13, .045], [.02, .18, .13, .04], [.02, .14, .13, .035], [.01, .11, .13, .03], [-.02, .08, .13, .03], [-.08, .055, .12, .03], [-.18, .035, .10, .03], [-.32, .02, .04, .03]] },
    hind: { joint: 4, ankle: 6, at: [[0, .22, .08, .05], [-.02, .20, .08, .05], [-.05, .18, .08, .045], [-.09, .16, .08, .04], [-.14, .14, .08, .04], [-.20, .12, .09, .035], [-.27, .10, .10, .03], [-.35, .08, .11, .03], [-.44, .06, .11, .03], [-.54, .05, .06, .03]] },
    stance: [.40, .10], foreAt: .76, hindAt: .04, tail: { len: .12, r: .04, tip: .02, a: 180, droop: 0 }, stride: 0, graze: 0 },
  // on flat feet like a man, thick all through, a hump of muscle over the shoulders and the head hung low
  bear: { ...DOG, len: 1.58, top: [[0, .62], [.04, .79], [.12, .895], [.26, .925], [.45, .90], [.60, .925], [.74, 1.0], [.84, .985], [.93, .90], [1, .74]], low: [[0, .52], [.05, .43], [.14, .375], [.28, .345], [.5, .325], [.70, .325], [.84, .35], [.93, .43], [1, .56]],
    wide: [[0, .11], [.05, .19], [.15, .25], [.3, .265], [.5, .275], [.66, .265], [.8, .24], [.92, .19], [1, .10]], neck: { f: .87, y: .71, len: .34, a: [-4, 0], deep: [.265, .185], wide: [.205, .160], ruff: .06 }, head: { len: .56, jaw: .182, nose: .044, wide: .178, a: -22, snub: 1, crown: 1.08 }, sole: 1,
    ear: { len: .085, wide: .058, out: 54, up: 42 }, fore: bulk(.72, 2.15, 1.22), hind: bulk(.74, 2.1, 1.45, 1), stance: [.150, .155], foreAt: .79, hindAt: .15, tail: { len: .05, r: .04, tip: .02, a: -120, droop: 0 }, stride: .56, graze: .9 },
  // raccoons and coatis: high behind, low before, a ringed brush of a tail
  raccoon: { ...DOG, len: 1.72, top: swell(DOG.top, (t) => .13 * Math.exp(-(((t - .28) / .26) ** 2)) - .03), low: swell(DOG.low, -.17), wide: DOG.wide.map(([t, v]) => [t, v * 1.75]), neck: { f: .89, y: .74, len: .26, a: [14, 24], deep: [.20, .165], wide: [.16, .15], ruff: .05 },
    head: { len: .50, jaw: .165, nose: .035, wide: .185, a: -16, snub: 1 }, ear: { len: .15, wide: .080, out: 46, up: 48 }, fore: bulk(.70, 1.15, .95), hind: bulk(.76, 1.2, 1.35, 1), stance: [.11, .13], sole: 1, tail: { len: 1.0, r: .085, tip: .100, a: -152, droop: -30, brush: 1 }, stride: .60, graze: .95 },
  coati: { ...DOG, len: 1.62, top: swell(DOG.top, (t) => .10 * Math.exp(-(((t - .30) / .26) ** 2)) - .03), low: swell(DOG.low, -.12), wide: DOG.wide.map(([t, v]) => [t, v * 1.45]), neck: { f: .89, y: .75, len: .28, a: [12, 20], deep: [.18, .13], wide: [.13, .11], ruff: .03 },
    head: { len: .56, jaw: .120, nose: .038, wide: .110, a: -14 }, ear: { len: .08, wide: .050, out: 56, up: 40 }, fore: bulk(.70, 1.1, .95), hind: bulk(.76, 1.15, 1.25, 1), stance: [.10, .115], sole: 1, tail: { len: 1.75, r: .072, tip: .042, a: 118, droop: -30 }, stride: .62 },
  boar: { ...CATTLE, len: 1.42, top: [[0, .66], [.04, .82], [.12, .90], [.26, .935], [.45, .955], [.62, .985], [.76, 1.0], [.88, .95], [.95, .86], [1, .72]], low: [[0, .56], [.05, .47], [.14, .42], [.28, .385], [.5, .355], [.70, .36], [.84, .38], [.93, .43], [1, .54]], box: .95,
    wide: CATTLE.wide.map(([t, v]) => [t, v * .80]), neck: { f: .90, y: .70, len: .20, a: [-8, -14], deep: [.255, .200], wide: [.150, .125], mane: .05 }, head: { len: .58, jaw: .185, nose: .072, wide: .108, a: -30, crown: .85 }, ear: { len: .15, wide: .060, out: 44, up: 46 },
    fore: fore(1.05, .85, .66), hind: hind(1.05, .95, .74), tail: { len: .30, r: .016, tip: .024, a: -104, droop: 0 }, stride: .5 },
  hare: HARE,
  rabbit: { ...HARE, len: 1.60, ear: { len: .40, wide: .090, out: 16, up: 70 }, head: { ...HARE.head, len: .50 }, tail: { ...HARE.tail, r: .10, tip: .08 } },
  marmot: MARMOT,
  // on the bank, wet and round-backed, with a bare rope of a tail
  coypu: { ...MARMOT, len: 2.15, top: swell(HARE.top, bump(.35, .35, -.06)), wide: HARE.wide.map(([t, v]) => [t, v * 1.08]), head: { len: .62, jaw: .215, nose: .085, wide: .185, a: -12, snub: 1 }, ear: { len: .07, wide: .055, out: 60, up: 36 }, tail: { len: 1.25, r: .065, tip: .022, a: 184, droop: -4 }, rear: 10 },
  agouti: { ...HARE, len: 1.62, top: swell(HARE.top, bump(.25, .25, -.06)), low: swell(HARE.low, .10), wide: HARE.wide.map(([t, v]) => [t, v * .82]), head: { len: .50, jaw: .150, nose: .055, wide: .125, a: -20 }, ear: { len: .12, wide: .070, out: 44, up: 50 }, tail: { len: .02, r: .012, tip: .01, a: 170, droop: 0 }, rear: 8 },
  // a barrel on short legs, its head a box
  capybara: { ...CATTLE, len: 1.78, top: [[0, .62], [.04, .80], [.12, .915], [.26, .985], [.45, 1.0], [.62, .985], [.76, .965], [.88, .92], [.95, .84], [1, .70]], low: [[0, .50], [.05, .37], [.14, .29], [.28, .25], [.5, .235], [.70, .25], [.84, .29], [.93, .37], [1, .52]], box: .95,
    wide: CATTLE.wide.map(([t, v]) => [t, v * 1.12]), neck: { f: .89, y: .72, len: .34, a: [18, 26], deep: [.265, .200], wide: [.180, .140] }, head: { len: .58, jaw: .190, nose: .118, wide: .150, a: -7, crown: .85 }, ear: { len: .08, wide: .045, out: 62, up: 40 },
    fore: bulk(.58, 1.3, .95), hind: bulk(.62, 1.35, 1.25, 1), stance: [.13, .15], hoof: 0, sole: 1, tail: { len: .02, r: .012, tip: .01, a: -110, droop: 0 }, stride: .46, graze: 1 },
  gopher: { ...MARMOT, len: 2.1, low: swell(HARE.low, .02), wide: HARE.wide.map(([t, v]) => [t, v * .78]), tail: { len: 1.0, r: .05, tip: .10, a: 178, droop: 4, brush: 1 }, rear: 60 },
  // hunched over what it holds, the thigh one with the body, and the tail up its own back and out at the top
  squirrel: { ...HARE, len: 1.5, top: swell(HARE.top, bump(.30, .30, .05)), low: swell(HARE.low, .02), wide: HARE.wide.map(([t, v]) => [t, v * .84]), head: { len: .43, jaw: .175, nose: .04, wide: .150, a: -20, snub: 1 }, ear: { len: .17, wide: .07, out: 24, up: 64 },
    hind: { joint: 3, ankle: 6, at: [[0, .70, .26, .08], [.06, .55, .36, .13], [.16, .40, .32, .13], [.20, .26, .19, .10], [.05, .17, .10, .07], [-.08, .11, .07, .058], [-.15, .07, .062, .056], [-.05, .048, .055, .060], [.12, .035, .052, .062], [.27, .008, .035, .050]] },
    tail: { len: 1.55, r: .11, tip: .25, a: 122, droop: -34, brush: 1 }, stride: 1.7, rear: 40 },
  deer: DEER,
  // the great deer: deep in the chest, thick in the neck and maned
  elk: { ...DEER, len: 1.08, low: swell(D0.low, -.055), wide: D0.wide.map(([t, v]) => [t, v * 1.14]), neck: { f: .84, y: .77, len: .50, a: [38, 64], deep: [.205, .098], wide: [.105, .060], ruff: .05 }, head: { len: .36, jaw: .088, nose: .049, wide: .063, a: -24 },
    ear: { len: .165, wide: .042, out: 50, up: 34 }, fore: fore(1.12, 1.06), hind: hind(1.12, 1.06), stance: [.085, .092], tail: { len: .08, r: .026, tip: .014, a: -116, droop: 14 } },
  mule: { ...DEER, len: 1.02, neck: { ...DEER.neck, wide: [.096, .056], deep: [.172, .086] }, ear: { len: .275, wide: .056, out: 56, up: 24 }, tail: { len: .155, r: .017, tip: .020, a: -100, droop: 8 } },
  roe: { ...DEER, len: 1.0, top: swell(D0.top, bump(.25, .2, .025)), ear: { len: .18, wide: .040, out: 40, up: 40 }, tail: { len: .03, r: .02, tip: .01, a: -110, droop: 0 }, ...slim(.92) },
  reindeer: { ...DEER, len: 1.18, low: swell(D0.low, -.06), wide: D0.wide.map(([t, v]) => [t, v * 1.15]), neck: { f: .86, y: .79, len: .46, a: [14, 26], deep: [.175, .095], wide: [.09, .058], ruff: .07 }, head: { len: .36, jaw: .078, nose: .050, wide: .058, a: -32 },
    ear: { len: .11, wide: .032, out: 74, up: 6 }, fore: fore(1.18), hind: hind(1.18), hoof: 1.35 },
  moose: { ...DEER, len: 1.08, top: swell(D0.top, bump(.8, .13, .055)), low: swell(D0.low, .03), neck: { f: .87, y: .84, len: .36, a: [10, 18], deep: [.180, .110], wide: [.09, .066], ruff: .05 }, head: { len: .42, jaw: .088, nose: .070, wide: .062, a: -36, crown: .7 },
    ear: { len: .16, wide: .036, out: 58, up: 30 }, tail: { len: .04, r: .02, tip: .01, a: -110, droop: 0 }, graze: .55, stride: .74 },
  pronghorn: { ...DEER, len: 1.10, low: swell(D0.low, -.05), wide: D0.wide.map(([t, v]) => [t, v * 1.12]), ...slim(.86), neck: { f: .85, y: .80, len: .43, a: [40, 60], deep: [.145, .078], wide: [.08, .050] }, head: { len: .33, jaw: .078, nose: .040, wide: .054, a: -30 }, ear: { len: .15, wide: .032, out: 30, up: 48 }, tail: { len: .08, r: .024, tip: .012, a: -115, droop: 0 } },
  gazelle: GAZELLE,
  antelope: { ...GAZELLE, len: 1.12, low: swell(D0.low, -.06), wide: D0.wide.map(([t, v]) => [t, v * 1.2]), fore: fore(1.05, 1.08), hind: hind(1.05, 1.05), neck: { f: .85, y: .80, len: .46, a: [28, 48], deep: [.175, .085], wide: [.085, .052], mane: .02 }, head: { len: .36, jaw: .078, nose: .042, wide: .056, a: -40 },
    ear: { len: .13, wide: .034, out: 62, up: 20 }, tail: { len: .42, r: .016, tip: .036, a: -102, droop: 6 } },
  wildebeest: { ...GAZELLE, len: 1.10, top: [[0, .74], [.05, .85], [.14, .895], [.26, .905], [.45, .92], [.62, .96], [.76, 1.02], [.86, .985], [.94, .91], [1, .78]], low: swell(D0.low, -.055), wide: D0.wide.map(([t, v]) => [t, v * 1.15]), fore: fore(1.0, 1.12), hind: hind(1.0, .95, .79),
    neck: { f: .86, y: .79, len: .38, a: [16, 26], deep: [.180, .100], wide: [.085, .056], mane: .045, ruff: .05 }, head: { len: .43, jaw: .082, nose: .060, wide: .062, a: -48, crown: .9 }, ear: { len: .13, wide: .030, out: 78, up: 0 }, tail: { len: .56, r: .022, tip: .046, a: -100, droop: 4 } },
  goat: GOAT,
  // a coat a hand deep over a small beast: a round back that falls away behind, a full belly, wool down to the hocks and up to the ears, and thin legs below it
  sheep: { ...GOAT, len: 1.22, top: [[0, .70], [.03, .84], [.09, .93], [.20, .985], [.38, 1.005], [.60, 1.0], [.78, 1.01], [.90, .985], [.96, .91], [1, .78]], low: [[0, .60], [.05, .47], [.14, .39], [.28, .335], [.46, .30], [.64, .305], [.80, .335], [.91, .40], [.97, .50], [1, .60]],
    wide: [[0, .10], [.04, .19], [.12, .245], [.25, .265], [.45, .285], [.64, .275], [.80, .24], [.92, .185], [1, .10]], box: 1, neck: { f: .84, y: .76, len: .43, a: [30, 58], deep: [.265, .148], wide: [.205, .118], ruff: .03 }, head: { len: .335, jaw: .100, nose: .060, wide: .082, a: -42, crown: .86 },
    ear: { len: .17, wide: .040, out: 86, up: -14 }, fore: fore(1.02, .95, .62), hind: hind(1.05, 1.05, .70), stance: [.115, .13], tail: { len: .22, r: .046, tip: .034, a: -112, droop: 14 }, stride: .52 },
  // (its neck and head, and the sheep's, lie as those of the modelled ones do: life-near.ts, viewer/tools/life)
  horse: { ...HORSE, neck: { ...HORSE.neck, len: .58, a: [36, 56] }, head: { ...HORSE.head, len: .405, a: -46 } },
  zebra: { ...HORSE, len: 1.10, low: swell(HORSE.low, -.03), neck: { ...HORSE.neck, len: .50, a: [32, 50], mane: .045 }, ear: { len: .15, wide: .034, out: 24, up: 56 }, tail: { len: .46, r: .018, tip: .030, a: -102, droop: 6 }, head: { ...HORSE.head, len: .40, jaw: .096 } },
  cattle: CATTLE,
  zebu: { ...CATTLE, top: swell(CATTLE.top, bump(.80, .075, .13)), low: swell(CATTLE.low, .04), neck: { ...CATTLE.neck, a: [22, 34], len: .40, ruff: .08 }, ear: { len: .22, wide: .040, out: 78, up: -26 } },
  // half of it stands before its forelegs: a hump over the shoulders, a head as long as its neck and leg together hung below it, all of that in
  // long hair down to the knees and the chin, and behind it a narrow short-haired rump. Traced from photographs side on
  bison: { ...CATTLE, len: 1.28, top: [[0, .70], [.04, .81], [.12, .86], [.28, .905], [.45, .94], [.61, .985], [.74, 1.0], [.86, .965], [.95, .87], [1, .74]], low: [[0, .58], [.05, .50], [.14, .455], [.26, .42], [.40, .36], [.60, .345], [.78, .275], [.92, .29], [1, .42]], box: .92,
    wide: [[0, .06], [.04, .12], [.12, .155], [.26, .155], [.45, .19], [.62, .21], [.76, .215], [.88, .195], [.95, .16], [1, .09]], neck: { f: .90, y: .63, len: .25, a: [4, -8], deep: [.30, .235], wide: [.185, .150], ruff: .03, mane: .03 },
    head: { len: .45, jaw: .165, nose: .085, wide: .128, a: -60, crown: 1.12, beard: .17, mop: .5 }, ear: { len: .10, wide: .034, out: 84, up: -14 },
    fore: { joint: 4, ankle: 6, at: [[0, .66, .12, .034], [0, .54, .15, .062], [-.01, .44, .122, .070], [-.015, .35, .102, .068], [-.005, .27, .086, .062], [0, .195, .066, .050], [0, .112, .038, .034], [.014, .062, .031, .030], [.024, .036, .040, .036], [.030, 0, .048, .040]] },
    hind: hind(1.2, 1.0, .74), stance: [.105, .10], foreAt: .74, hindAt: .15, tail: { len: .42, r: .014, tip: .040, a: -104, droop: 8 } },
  camel: { ...HORSE, len: .98, top: [[0, .74], [.05, .85], [.14, .90], [.28, .93], [.42, 1.04], [.52, 1.10], [.62, 1.03], [.76, .93], [.88, .90], [.95, .84], [1, .74]], low: swell(HORSE.low, .06), neck: { f: .88, y: .74, len: .72, a: [-8, 84], deep: [.130, .062], wide: [.080, .044] }, head: { len: .30, jaw: .062, nose: .046, wide: .050, a: -14 },
    ear: { len: .06, wide: .022, out: 40, up: 30 }, tail: { len: .32, r: .016, tip: .026, a: -98, droop: 0 }, graze: .5 },
  llama: { ...DEER, len: 1.04, low: swell(D0.low, -.05), wide: D0.wide.map(([t, v]) => [t, v * 1.2]), neck: { f: .88, y: .82, len: .56, a: [52, 82], deep: [.130, .066], wide: [.078, .048] }, head: { len: .26, jaw: .060, nose: .038, wide: .048, a: -14 }, ear: { len: .13, wide: .026, out: 14, up: 66 }, tail: { len: .20, r: .040, tip: .03, a: -90, droop: 10 } },
  giraffe: { ...HORSE, len: .66, top: [[0, .68], [.05, .76], [.14, .80], [.26, .83], [.45, .88], [.62, .93], [.76, .985], [.86, .975], [.94, .90], [1, .80]], low: [[0, .66], [.05, .61], [.14, .575], [.28, .565], [.5, .56], [.72, .555], [.84, .57], [.93, .63], [1, .72]], wide: D0.wide.map(([t, v]) => [t, v * .82]),
    neck: { f: .82, y: .86, len: .92, a: [54, 64], deep: [.125, .042], wide: [.062, .030], mane: .012 }, head: { len: .23, jaw: .044, nose: .022, wide: .034, a: -26 }, ear: { len: .07, wide: .018, out: 60, up: 20 }, fore: fore(.62, .72, .84), hind: hind(.62, .62, .74), stance: [.05, .055], tail: { len: .32, r: .008, tip: .022, a: -98, droop: 0 }, hoof: 1.1, stride: .6, graze: .12 },
  // drawn after photographs side on: it sits up on long shins with its heels down, a deep haunch and a chest hardly wider than its neck, and its tail lies on the ground behind it
  kangaroo: {
    len: .56, top: [[0, .40], [.06, .46], [.16, .51], [.32, .53], [.5, .515], [.68, .485], [.82, .455], [.92, .43], [1, .38]], low: [[0, .31], [.06, .265], [.16, .235], [.32, .235], [.5, .262], [.68, .29], [.82, .298], [.92, .315], [1, .35]],
    wide: [[0, .06], [.06, .10], [.18, .130], [.32, .128], [.5, .108], [.68, .086], [.82, .080], [.92, .068], [1, .035]], neck: { f: .84, y: .395, len: .20, a: [18, 56], deep: [.100, .052], wide: [.076, .042] }, head: { len: .165, jaw: .048, nose: .026, wide: .038, a: -24, crown: .95 },
    ear: { len: .115, wide: .034, out: 26, up: 58 }, stance: [.080, .100], foreAt: .84, hindAt: .20, hoof: 0, stride: 1.25, rear: 56, hop: 1, tail: { len: .66, r: .062, tip: .017, a: -112, droop: -72 },
    fore: { joint: 3, ankle: 6, at: [[0, .43, .052, .026], [0, .38, .054, .034], [-.004, .33, .044, .033], [-.012, .265, .032, .028], [-.018, .20, .026, .022], [-.008, .11, .020, .018], [.006, .05, .016, .015], [.014, .030, .019, .017], [.028, .010, .018, .016], [.046, -.006, .010, .011]] },
    hind: { joint: 3, ankle: 6, at: [[0, .43, .085, .030], [.02, .39, .118, .052], [.07, .345, .102, .052], [.115, .295, .064, .042], [.085, .21, .043, .032], [.045, .12, .030, .025], [.012, .050, .025, .022], [.05, .026, .020, .025], [.13, .018, .017, .025], [.215, .010, .009, .015]] },
  },
};
export const beastForm = (name: string): Beast => FORMS[name] ?? DEER;

/** Horns and antlers in head lengths from the crown: x forward, y up, z out. Tines leave the beam at t. */
interface Horn { beam: [number, number, number][]; r: P2; tines: [number, [number, number, number], number][]; from?: number; ribs?: number; palm?: number }
const HORNS: Record<string, Horn> = {
  elk: { beam: [[0, 0, 0], [-.28, .30, .34], [-.62, .75, .70], [-.90, 1.28, .84], [-.92, 1.80, .72], [-1.0, 2.15, .76]], r: [.080, .024], tines: [[.04, [.85, .30, .25], .70], [.14, [.80, .55, .35], .62], [.36, [.65, .95, .10], .60], [.62, [.70, 1.0, .1], .74], [.82, [.6, 1.1, -.2], .42]] },
  fork: { beam: [[0, 0, 0], [-.20, .42, .28], [-.18, .88, .62], [.10, 1.25, .80], [.42, 1.48, .66]], r: [.055, .016], tines: [[.10, [.3, 1.0, -.1], .28], [.46, [-.1, 1.0, .1], .62], [.72, [-.05, 1.0, .0], .46]] },
  spike: { beam: [[0, 0, 0], [-.05, .22, .06], [-.10, .45, .12], [-.12, .68, .16]], r: [.042, .010], tines: [[.55, [.7, .8, 0], .2]] },
  reindeer: { beam: [[0, 0, 0], [-.50, .40, .30], [-.95, 1.0, .60], [-.90, 1.75, .85], [-.45, 2.35, .80], [.05, 2.65, .62]], r: [.050, .020], tines: [[.05, [1.0, .15, -.1], .80], [.16, [.9, .7, .1], .75], [.52, [-.8, .4, 0], .3], [.80, [.1, 1.0, 0], .5], [.92, [-.1, 1.0, .1], .42]] },
  moose: { beam: [[0, 0, 0], [-.04, .05, .36], [-.10, .20, .78], [-.24, .46, 1.12], [-.40, .74, 1.24]], r: [.060, .05], palm: .22, tines: [[.34, [.95, .3, .5], .42], [.55, [.7, .8, .7], .34], [.76, [.3, 1.0, .6], .34], [.98, [-.2, 1.0, .4], .30]] },
  prong: { beam: [[0, 0, 0], [.04, .32, .10], [.02, .62, .16], [-.10, .82, .12], [-.24, .84, .06]], r: [.072, .014], tines: [[.40, [.9, .5, 0], .26]], from: .26 },
  lyre: { beam: [[0, 0, 0], [-.12, .32, .10], [-.32, .68, .26], [-.42, 1.0, .30], [-.36, 1.30, .22]], r: [.058, .012], tines: [], from: .22, ribs: 1 },
  spear: { beam: [[0, 0, 0], [-.35, .55, .05], [-.72, 1.1, .11], [-1.05, 1.65, .16], [-1.36, 2.2, .20]], r: [.048, .010], tines: [], from: .16, ribs: 1 },
  hook: { beam: [[0, 0, 0], [.02, .30, .05], [.02, .58, .09], [-.08, .74, .11], [-.22, .66, .12]], r: [.036, .010], tines: [], from: .20 },
  ibex: { beam: [[0, 0, 0], [-.12, .55, .10], [-.55, 1.05, .22], [-1.15, 1.25, .34], [-1.65, 1.05, .42], [-1.90, .72, .44]], r: [.095, .018], tines: [], from: .16, ribs: 1 },
  // what the females of wild goats and wild sheep wear, and both sexes of the mountain goat: short, plain, bent back
  nanny: { beam: [[0, 0, 0], [-.06, .24, .05], [-.18, .46, .09], [-.34, .62, .12]], r: [.052, .012], tines: [], from: .14, ribs: 1 },
  ram: { beam: [[0, 0, 0], [-.35, .28, .24], [-.72, .05, .42], [-.70, -.42, .52], [-.28, -.62, .60], [.10, -.42, .72], [.16, -.12, .80]], r: [.125, .022], tines: [], from: .12, ribs: 1 },
  cow: { beam: [[0, 0, .05], [-.02, .02, .24], [.02, .06, .36], [.09, .15, .41], [.15, .25, .38]], r: [.056, .012], tines: [], from: .03 },
  // a zebu's: thick, smooth, out from the side of the poll and up, hardly longer than its face
  zebu: { beam: [[0, 0, .05], [-.05, .12, .24], [-.10, .34, .40], [-.12, .58, .46], [-.06, .80, .40]], r: [.074, .014], tines: [], from: .05 },
  // short and thick, out of the hair at the side of the head and straight up, the tips a little in
  bison: { beam: [[0, 0, .05], [0, .00, .26], [-.03, .06, .38], [-.10, .17, .43], [-.19, .30, .39]], r: [.080, .012], tines: [], from: .22 },
  buffalo: { beam: [[0, 0, .05], [-.15, -.02, .42], [-.40, .06, .80], [-.70, .30, .95], [-.88, .58, .82]], r: [.080, .014], tines: [], from: .03 },
  ewe: { beam: [[0, 0, .04], [-.16, .13, .24], [-.40, .04, .42], [-.44, -.20, .50], [-.24, -.34, .56]], r: [.105, .022], tines: [], from: .13, ribs: 1 },
  knob: { beam: [[0, 0, 0], [-.06, .12, .02], [-.12, .24, .03], [-.17, .38, .04]], r: [.060, .055], tines: [], from: .12 },
};

/** How finely a body is netted: rings and sides of each piece. */
/** How finely a body is made. Bodies drawn together share their triangles, so nothing here may depend on the form. */
export interface Net { torso: P2; neck: P2; head: P2; leg: number; ear: P2; tail: P2; beam: P2; tine: P2; eye: number }
export const FINE: Net = { torso: [17, 18], neck: [9, 14], head: [11, 12], leg: 9, ear: [4, 6], tail: [12, 6], beam: [9, 6], tine: [3, 4], eye: 1 };
export const PLAIN: Net = { torso: [8, 9], neck: [4, 7], head: [5, 6], leg: 5, ear: [1, 3], tail: [4, 4], beam: [5, 3], tine: [1, 3], eye: 0 };
const TINES = 5;

export interface Dress { [part: string]: C3 }
/** Numbers the shader needs to move a body, four to a texel. */
export interface Body { flesh: Flesh; facts: number[] }

/** Where a neck of length L ends that bends evenly from angle a to angle b, and every point on its way. */
export function arc(L: number, a: number, b: number, t: number): [number, number, number] {
  const d = Math.abs(b - a) < 1e-3 ? 1e-3 : b - a, q = a + d * t;
  return [(L * (Math.sin(q) - Math.sin(a))) / d, (-L * (Math.cos(q) - Math.cos(a))) / d, q];
}

/** How long a coat is beside the beast that wears it: a horse shines, a bear is shaggy. Those not named are shaggy. */
const PILE: Record<string, number> = { cattle: .26, zebu: .16, horse: .08, zebra: .08, giraffe: .08, wildebeest: .2, gazelle: .14, antelope: .14, pronghorn: .25, deer: .25, elk: .3, mule: .3, roe: .3, moose: .45, camel: .5, kangaroo: .45, sheep: .7, dog: .5, jackal: .5, cat: .5, seal: .15, capybara: .6 };

export function growBeast(form: string, dress: Dress, horns: string | undefined, net: Net, marks?: string): Body {
  const B = beastForm(form), f = new Flesh(), X = (q: number) => (q - .5) * B.len, top = line(B.top), low = line(B.low), wide = line(B.wide);
  const across = (n: number) => Array.from({ length: n }, (_, i) => i / (n - 1));

  // trunk: rings crowd toward its ends, where it turns quickest
  const T: Slice[] = across(net.torso[0]).map((q) => {
    const t = .5 - .5 * Math.cos(Math.PI * q) * (1 - .12 * Math.sin(Math.PI * q)), a = top(t), b = low(t), c = (a + b) / 2 + (a - b) * .04;
    return { x: X(t), y: c, a: 0, w: wide(t), up: a - c, dn: c - b };
  });
  const first = T[0], last = T[T.length - 1];
  const trunk = f.loft([{ ...first, x: first.x - .012, w: .001, up: .001, dn: .001 }, { ...first, w: first.w * .8, up: first.up * .8, dn: first.dn * .8 }, ...T.slice(1, -1), { ...last, w: last.w * .8, up: last.up * .8, dn: last.dn * .8 }, { ...last, x: last.x + .012, w: .001, up: .001, dn: .001 }], net.torso[1], TORSO, B.box ?? .94);
  // what lies under the skin of a hoofed beast: the shoulder blade, the hip, the thigh's root, and the hollows behind the ribs and before the hip
  const cow = form === 'cattle' || form === 'zebu';
  if (net.eye && B.hoof && form !== 'sheep') f.mould(trunk, (p) => {
    const q = p.x / B.len + .5, v = (p.y - low(q)) / Math.max(.05, top(q) - low(q)), spot = (a: number, b: number, w: number, h: number) => Math.exp(-(((q - a) / w) ** 2) - ((v - b) / h) ** 2);
    p.z *= 1 + .16 * spot(.82, .62, .075, .36) + .15 * spot(.13, .66, .075, .30) - .15 * spot(.30, .62, .085, .24) - .10 * spot(.68, .74, .05, .26) + .05 * spot(.50, .36, .14, .28) - .06 * spot(.90, .80, .04, .2);
    p.y += .008 * spot(.17, 1, .05, .3) - .007 * spot(.27, 1, .06, .3);
    if (!cow) return;
    // a cow is hung on her bones: a ridge of spine, the hooks of the hips out to the side and the hollow before them, a barrel widest below, a loose brisket, and the bag
    const s = Math.sign(p.z), side = Math.abs(p.z), out = ease(.03, .11, side);
    p.y -= .020 * ease(.02, .16, side) * ease(.72, .95, v) * ease(.12, .24, q) * ease(.98, .80, q);
    p.y += .026 * out * spot(.185, .97, .035, .16); p.z += s * out * (.020 * spot(.185, .88, .04, .16) - .030 * spot(.285, .76, .055, .17) + .016 * spot(.46, .34, .16, .24) - .016 * spot(.71, .52, .03, .5));
    p.y -= .030 * spot(.90, .05, .07, .25);
    const bag = Math.exp(-(((q - .235) / .062) ** 2)) * ease(.42, .02, v);
    p.y -= .115 * bag * ease(.17, .05, side); p.z *= 1 - .25 * bag;
  });

  // wool lies in tufts and never quite even
  const tuft = (p: THREE.Vector3) => 1 + (.055 * Math.sin(p.x * 11 + p.y * 5) * Math.sin(p.y * 13 - p.z * 9 + 1) + .035 * Math.sin(p.x * 23 - p.y * 17 + 2) * Math.cos(p.z * 21 + p.y * 8)) * ease(1.02, .72, Math.abs(p.x));
  if (form === 'sheep') f.mould(trunk, (p) => { const k = tuft(p); p.y = .66 + (p.y - .66) * k; p.z *= k; });

  // neck
  const n = B.neck, a0 = n.a[0] * D, a1 = n.a[1] * D, nx = X(n.f) - .02, neckAt = (t: number) => arc(n.len, a0, a1, t);
  // a neck thicker than its head draws in behind the ears, or it ends in an open collar
  const nape = Math.min(1, (B.head.jaw * (B.head.mop ? 1.2 : .98)) / (n.deep[1] + (n.mane ?? 0) * .5)), draw = (t: number) => mix(1, nape, ease(.62, 1, t));
  const N = across(net.neck[0]).map((t): Slice => {
    const [x, y, a] = neckAt(t), k = 1 - (1 - t) ** 1.7, h = mix(n.deep[0], n.deep[1], k), ruff = (n.ruff ?? 0) * Math.sin(Math.PI * Math.min(1, t * 1.05)) ** 2, mane = (n.mane ?? 0) * ease(.05, .3, t);
    return { x: nx + x, y: n.y + y, a, w: (mix(n.wide[0], n.wide[1], k) + ruff * .3) * draw(t), up: (h + mane) * draw(t), dn: (h + ruff) * draw(t) };
  });
  f.loft(N, net.neck[1], NECK, 1);

  // head: along its own line from the back of the skull to the nose, then set on the neck's end
  const h = B.head, ha = h.a * D, [ex, ey] = neckAt(1), px = nx + ex, py = n.y + ey, crown = h.crown ?? 1, back = h.jaw * .75;
  const hTop = h.blunt ? line([[0, .60], [.14, .94], [.34, 1.0], [.52, .92], [.66, .70], [.84, .56], [.95, .46], [1, .24]]) : h.snub ? line([[0, .60], [.14, .94 * crown], [.34, 1.0 * crown], [.54, .84], [.72, .52], [.9, .36], [1, .16]]) : line([[0, .62], [.12, .92 * crown], [.28, .98 * crown], [.42, .83], [.58, .64], [.76, .51], [.92, .43], [1, .26]]), hLow = h.blunt ? line([[0, .45], [.14, .80], [.38, .95], [.6, .94], [.78, .88], [.92, .72], [1, .34]]) : h.snub ? line([[0, .45], [.14, .80], [.38, .95], [.6, .86], [.78, .66], [.92, .48], [1, .20]]) : line([[0, .55], [.10, .95], [.24, 1.06], [.38, .92], [.54, .66], [.72, .50], [.88, .47], [.97, .40], [1, .26]]);
  const hWide = h.blunt ? line([[0, .55], [.14, .92], [.36, 1], [.55, .95], [.70, .74], [.84, .60], [.95, .48], [1, .22]]) : h.snub ? line([[0, .55], [.14, .92], [.36, 1], [.55, .92], [.72, .64], [.9, .42], [1, .18]]) : line([[0, .60], [.12, .92], [.28, 1], [.42, .86], [.58, .67], [.74, .57], [.90, .58], [.97, .50], [1, .34]]), broad = line([[0, .60], [.10, .94], [.26, 1], [.40, .92], [.56, .76], [.72, .70], [.86, .76], [.95, .72], [1, .46]]), deep = (t: number) => h.snub ? h.jaw : mix(h.jaw, h.nose / .41, ease(.45, .95, t));
  const headAt = (al: number, up: number): P2 => [px + Math.cos(ha) * (al - back) - Math.sin(ha) * up, py + Math.sin(ha) * (al - back) + Math.cos(ha) * up];
  const H = across(net.head[0]).map((q): Slice => { const t = q ** .92, c = headAt(t * h.len, 0); return { x: c[0], y: c[1], a: ha, w: h.wide * (h.square ? broad(t) : hWide(t)), up: deep(t) * hTop(t), dn: deep(t) * hLow(t) }; });
  const cap = (s: Slice, d: number): Slice => ({ ...s, x: s.x + Math.cos(ha) * d, y: s.y + Math.sin(ha) * d, w: .001, up: .001, dn: .001 });
  const skull = f.loft([cap(H[0], -.03), ...H, cap(H[H.length - 1], h.nose * .32)], net.head[1], HEAD, .92);
  if (h.mop) f.mould(skull, (p) => { // a round of curls between the horns, over brow and poll
    const dx = p.x - px, dy = p.y - py, al = (Math.cos(ha) * dx + Math.sin(ha) * dy + back) / h.len, up = (-Math.sin(ha) * dx + Math.cos(ha) * dy) / h.jaw;
    const k = h.mop! * h.jaw * Math.exp(-(((al - .06) / .20) ** 2)) * ease(-.2, .5, up);
    p.x -= Math.sin(ha) * k * .55; p.y += Math.cos(ha) * k * .55 + k * .5; p.z *= 1 + k / h.jaw * .35;
  });
  if (h.beard) {
    let i = skull;
    const drop = f.pts.slice(skull).map((p) => h.beard! * Math.exp(-(((p.t - .64) / .13) ** 2)) * ease(-.25, -.85, p.v));
    f.mould(skull, (p) => { const d = drop[i++ - skull]; p.y -= d; p.x -= d * .1; p.z *= 1 - d / h.beard! * .45; });
  }

  // eyes stand a little proud of the brow and catch the light
  if (net.eye) for (const s of [-1, 1]) {
    const c = h.blunt ? headAt(h.len * .60, h.jaw * .34) : h.snub ? headAt(h.len * .53, h.jaw * .30) : headAt(h.len * .31, h.jaw * .34 * crown), r = h.len * (form === 'bear' ? .034 : h.snub ? .068 : .042), z = s * h.wide * (h.blunt ? .76 : h.snub ? .82 : .86);
    f.tube([-1, -.5, .2, .75, 1].map((k) => new V(c[0], c[1], z + s * r * k * .8)), (t) => r * Math.sqrt(Math.max(.0004, 1 - (t * 2 - 1) ** 2)), 7, EYE, s);
  }

  // ears: a leaf rolled along its middle
  for (const s of [-1, 1]) {
    const o = B.ear, c = headAt(h.len * (h.snub ? .20 : .07), h.jaw * .70 * crown), z = s * h.wide * .62, up = o.up * D, out = o.out * D, dir = new V(-.35 * Math.cos(up) * Math.cos(out) - .12, Math.sin(up) + .12, s * Math.cos(up) * Math.sin(out)).normalize();
    // its hollow side faces forward and out
    const nor = new V(.80, .05, s * .60).addScaledVector(dir, -(dir.x * .80 + dir.y * .05 + dir.z * s * .60)).normalize(), wid = nor.clone().cross(dir).normalize();
    const row = net.ear[0], seg = net.ear[1], at = f.pts.length;
    f.tube(across(row + 2).map((t) => new V(c[0], c[1], z).addScaledVector(dir, o.len * t)), () => .01, seg, EAR, s);
    for (let i = 0; i < row + 2; i++) for (let k = 0; k < seg; k++) {
      const t = i / (row + 1), w = o.wide * (o.peak ? Math.max(.03, 1 - t) ** .85 : Math.sin(Math.PI * Math.min(.985, .16 + .84 * t)) ** .7), q = (k / seg) * Math.PI * 2, p = f.pts[at + i * seg + k];
      // cupped, open to the front
      p.p.set(c[0], c[1], z).addScaledVector(dir, o.len * t).addScaledVector(wid, Math.cos(q) * w).addScaledVector(nor, Math.sin(q) * w * .16 + Math.cos(q) ** 2 * w * .55 * (1 - t * .7));
      p.n.copy(nor).multiplyScalar(Math.sin(q)).addScaledVector(wid, Math.cos(q) * .6).normalize();
      p.v = Math.sin(q);
    }
  }

  // horns: always the same net, folded away into the skull when there are none
  const horn = horns ? HORNS[horns] : undefined;
  for (const s of [-1, 1]) {
    const c = headAt(h.len * (horn?.from ?? .10), h.jaw * .72 * crown), root = new V(c[0], c[1], s * h.wide * .42);
    // set in the head's own frame, less its tilt: antlers stand up from a head held level
    const set = (p: readonly number[]) => { const u = ha * .55, x = p[0] * h.len, y = p[1] * h.len; return new V(root.x + Math.cos(u) * x - Math.sin(u) * y, root.y + Math.sin(u) * x + Math.cos(u) * y, root.z + s * p[2] * h.len); };
    const curve = horn ? new THREE.CatmullRomCurve3(horn.beam.map(set), false, 'catmullrom', .5) : null, r0 = (horn?.r[0] ?? 0) * h.len, r1 = (horn?.r[1] ?? 0) * h.len;
    const at = f.pts.length;
    f.tube(across(net.beam[0]).map((t) => (curve ? curve.getPoint(t) : root)), (t) => (curve ? (t > .999 ? r1 * .25 : mix(r0, r1, t ** .8) * (1 + (horn!.ribs && net.eye ? .09 * Math.sin(t * 60) : 0))) : 0), net.beam[1], HORN, s);
    if (horn?.palm) for (let i = 0; i < net.beam[0]; i++) for (let k = 0; k < net.beam[1]; k++) {
      const t = i / (net.beam[0] - 1), m = curve!.getPoint(t), p = f.pts[at + i * net.beam[1] + k].p.sub(m);
      p.x += Math.sign(p.x) * horn.palm * h.len * Math.sin(Math.PI * Math.min(1, t * 1.02)) ** 2 * ease(.3, .6, t) * Math.min(1, Math.abs(p.x) / (r1 + 1e-6)); p.y *= .6; p.add(m);
    }
    for (let i = 0; i < TINES; i++) {
      const q = horn?.tines[i];
      if (q && curve) {
        const b = curve.getPoint(q[0]), d = new V(q[1][0], q[1][1], s * q[1][2]).normalize(), L = q[2] * h.len;
        // a tine starts along its own way and then turns up
        f.tube(across(net.tine[0] + 1).map((t) => b.clone().addScaledVector(d, L * t).add(new V(0, L * .28 * t * t, 0))), (t) => mix(r0, r1, q[0]) * mix(.80, .22, t), net.tine[1], HORN, s);
      } else f.tube(across(net.tine[0] + 1).map(() => root), () => 0, net.tine[1], HORN, s);
    }
  }

  // tail
  const t = B.tail, tx = X(.018), ty = top(.03) - .045, ta = t.a * D, tb = (t.a + t.droop) * D;
  f.loft(across(net.tail[0] + 1).map((q): Slice => { const [x, y, a] = arc(t.len, ta, tb, q), r = q > .999 ? .002 : t.brush ? mix(t.r, t.tip, ease(0, .38, q)) * Math.sqrt(1 - ease(.62, 1.02, q) ** 1.6) : mix(t.r, t.tip, t.tip > t.r ? ease(.35, .8, q) : q) * (q > .85 && t.tip > t.r ? .7 : 1); return { x: tx + x, y: ty + y, a, w: r * .8, up: r, dn: r }; }), net.tail[1], TAIL);

  // legs
  // a hoofed beast's shoulder and thigh lie on its ribs, just under the skin: how far out its trunk is at a height
  const flank = (x: number, y: number) => { const q = Math.min(1, Math.max(0, x / B.len + .5)), a = top(q), b = low(q), c = (a + b) / 2 + (a - b) * .04, v = (y - c) / (y > c ? a - c : c - b); return wide(q) * Math.sqrt(Math.max(0, 1 - v * v)); };
  const plant = (L: Leg, x: number, z: number, id: number) => {
    const at = L.at, use = net.eye ? at.map((_, i) => i) : [0, 2, 4, 6, 8, 9], sl: Slice[] = [];
    use.forEach((i) => {
      const q = at[i], p = at[Math.max(0, i - 1)], e = at[Math.min(at.length - 1, i + 1)], s = id & 1 ? 1 : -1;
      // the shoulder and thigh lie against the trunk; below the elbow a leg stands under it
      const y = q[1], cling = ease(.42, .80, y / at[0][1]), a = i >= at.length - 1 && !B.hop ? -Math.PI / 2 : Math.atan2(e[1] - p[1], e[0] - p[0]);
      const depth = B.hop && id > 1 && i >= 7 ? q[2] : q[2];
      let out = z * (i === 0 ? .62 : i === 1 ? .80 : 1 + .04 * cling);
      if ((B.hoof || B.sole) && form !== 'sheep' && i < 4) out = Math.max(out, flank(x + q[0], y) - q[3] + [-.012, .006, .012, 0][i]);
      sl.push({ x: x + q[0], y: Math.max(y, .0), z: s * out, a, w: q[3], up: depth, dn: depth });
    });
    const from = f.loft(sl, net.leg, LEG, 1, id), seg = net.leg;
    for (let i = 0; i < use.length; i++) for (let k = 0; k < seg; k++) {
      const p = f.pts[from + i * seg + k], j = use[i], half = (c: number) => (j < c ? 0 : j === c ? .5 : 1);
      p.local[3] = half(L.joint) + half(L.ankle);
      p.t = j / (at.length - 1);
    }
    // close the sole
    if (net.eye) {
      const b = from + (use.length - 1) * seg;
      for (let k = 1; k < seg - 1; k++) f.idx.push(b, b + k, b + k + 1);
    }
  };
  const fx = X(B.foreAt), hx = X(B.hindAt);
  plant(B.fore, fx, B.stance[0], 0); plant(B.fore, fx, B.stance[0], 1); plant(B.hind, hx, B.stance[1], 2); plant(B.hind, hx, B.stance[1], 3);

  f.graft((p) => p.part === TORSO, (p) => (p.part === LEG ? (p.t < .36 ? .07 : 0) : p.part === NECK ? (p.t < .55 ? .07 : 0) : p.part === TAIL ? (p.t < .3 ? .03 : 0) : 0));
  f.graft((p) => p.part === NECK && p.t > .6, (p) => (p.part === HEAD && p.t < .22 ? .02 : 0));

  // how low the neck must go for the lips to reach the grass
  const headDown = -78 * D, reach = (a: number) => n.y + arc(n.len, a, a - 18 * D, 1)[1] + Math.sin(headDown) * (h.len - back + h.nose * .3);
  let lo = -88 * D, hi = 60 * D;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (reach(m) > .035) hi = m; else lo = m; }
  const g = B.graze ?? 1, ga = mix(a0, hi, g), gb = mix(a1, hi - 18 * D, g), gh = mix(ha, headDown, g);

  // each piece in its own frame, for the shader to set where it goes
  for (const p of f.pts) {
    const L = p.local;
    if (p.part === NECK) {
      const [x, y, a] = neckAt(p.t), dx = p.p.x - nx - x, dy = p.p.y - n.y - y;
      L[0] = p.t; L[1] = -Math.sin(a) * dx + Math.cos(a) * dy; L[2] = p.p.z; L[3] = 0;
      turn(p.n, -a);
    } else if (p.part === HEAD || p.part === EAR || p.part === HORN || p.part === EYE) {
      const dx = p.p.x - px, dy = p.p.y - py;
      L[0] = Math.cos(ha) * dx + Math.sin(ha) * dy; L[1] = -Math.sin(ha) * dx + Math.cos(ha) * dy; L[2] = p.p.z;
      L[3] = p.part === EAR ? p.side * p.t : 0;
      turn(p.n, -ha);
    } else if (p.part === TAIL) {
      const [x, y, a] = arc(t.len, ta, tb, p.t), dx = p.p.x - tx - x, dy = p.p.y - ty - y;
      L[0] = p.t; L[1] = -Math.sin(a) * dx + Math.cos(a) * dy; L[2] = p.p.z;
      turn(p.n, -a);
    } else { L[0] = p.p.x; L[1] = p.p.y; L[2] = p.p.z; }
  }
  paintBeast(f, B, dress, form, marks, { X, top, low });
  f.pile = f.pts.map((p) => form === 'sheep' && p.part !== TORSO && p.part !== NECK ? .2 : PILE[form] ?? 1);
  const J = (l: Leg, x: number) => [x + l.at[1][0], l.at[1][1], x + l.at[l.joint][0], l.at[l.joint][1]], F = (l: Leg, x: number) => [x + l.at[l.ankle][0], l.at[l.ankle][1]];
  return { flesh: f, facts: [
    ...J(B.fore, fx), ...J(B.hind, hx), ...F(B.fore, fx), ...F(B.hind, hx),
    nx, n.y, n.len, B.hop ?? 0, a0, a1, ha, (B.rear ?? 0) * D, ga, gb, gh, B.stride,
    tx, ty, t.len, ta, tb, B.len, B.hop ? .62 : .70, form === 'horse' || form === 'cattle' || form === 'zebu' || form === 'zebra' || form === 'wildebeest' ? 1 : .35,
  ] };
}
const turn = (v: THREE.Vector3, a: number) => v.set(v.x * Math.cos(a) - v.y * Math.sin(a), v.x * Math.sin(a) + v.y * Math.cos(a), v.z);

function paintBeast(f: Flesh, B: Beast, c: Dress, form: string, marks: string | undefined, o: { X: (q: number) => number; top: (t: number) => number; low: (t: number) => number }): void {
  const has = (k: string, d: C3): C3 => c[k] ?? d, coat = has('coat', [.3, .2, .1]), belly = has('belly', coat), rump = has('rump', coat), neck = has('neck', coat), face = has('face', coat), leg = has('leg', coat), muz = has('muzzle', [.02, .015, .012]);
  const mane = has('mane', neck), tail = has('tail', coat), horn = has('horn', [.1, .07, .04]), white = has('throat', neck), hoof: C3 = [.022, .018, .015], dark: C3 = [.006, .005, .005];
  const kang = form === 'kangaroo', woolly = form === 'sheep', paws = B.hoof === 0 && !kang;
  for (const p of f.pts) {
    let k: C3 = coat, occ = 1, mark = -1;
    const q = p.p.x / B.len + .5;
    if (p.part === TORSO) {
      const a = o.top(q), b = o.low(q), v = Math.min(1, Math.max(0, (p.p.y - b) / Math.max(.05, a - b)));
      k = tone(k, belly, ease(marks === 'flank' ? .36 : kang ? .50 : .34, marks === 'flank' ? .28 : kang ? .22 : .10, v));
      k = tone(k, neck, kang ? 0 : ease(form === 'elk' ? .72 : .80, .97, q) * ease(.1, .5, v));
      // the patch round the tail
      k = tone(k, rump, (form === 'mule' ? ease(.075, .030, q) : ease(.115, .055, q)) * ease(.12, .25, v) * ease(1.0, .9, v));
      if (form === 'pronghorn') k = tone(k, belly, ease(.55, .42, v) * ease(.22, .32, q) * ease(.82, .7, q));
      // a bison's cape: tan curls over hump and shoulders, near black below them
      if (form === 'bison') k = tone(k, tone(neck, mane, ease(.42, .72, v + (q - .74) * -.35)), ease(.50, .64, q + (v - .5) * .10));
      if (form === 'cattle') k = tone(k, [.52, .33, .26], .7 * ease(.075, .03, Math.abs(q - .235)) * ease(.0, -.10, v)); // bare skin
      occ = mix(.42, 1, ease(-.9, .35, p.n.y)) * mix(.75, 1, ease(0, .3, v));
      mark = marks === 'stripe' || marks === 'tabby' ? stripeOnTrunk(q, p.p.y) : marks === 'flank' ? v : q;
    } else if (p.part === NECK) {
      k = tone(neck, face, form === 'monkey' ? 0 : ease(.80, 1.0, p.t) * .5);
      k = tone(k, coat, B.sole ? ease(.75, .15, p.t) : B.head.square ? ease(.80, .30, p.t) * ease(-.8, .2, p.v) : ease(.35, 0, p.t));
      if (form === 'bison') k = tone(neck, mane, ease(-.1, .5, p.v) * ease(.75, .15, p.t));
      else if (p.v > .82 && (B.neck.mane ?? 0) > 0) k = mane;
      if (p.v < -.55) k = tone(k, white, .9 * (form === 'mule' || form === 'deer' ? ease(.58, .74, p.t) : ease(.1, .3, p.t))); // a deer's bib is at the top of its throat
      if (form === 'pronghorn' && p.v < 0 && (Math.abs(p.t - .45) < .1 || Math.abs(p.t - .8) < .08)) k = belly;
      if (kang) k = tone(coat, neck, ease(0, .5, p.t)), k = tone(k, white, .9 * ease(-.35, -.8, p.v)); // no edge where it runs into the chest, whose front is pale down to the arms
      occ = mix(B.head.square ? mix(.80, .55, ease(.2, .8, p.t)) : kang ? .75 : .55, 1, ease(-1, .1, p.v));
      mark = p.t * B.neck.len * 11 + 40;
    } else if (p.part === HEAD) {
      k = form === 'bear' ? tone(tone(face, muz, ease(.62, .74, p.t)), dark, ease(.92, .97, p.t)) : tone(face, muz, ease(.84, .93, p.t));
      if (woolly) { // wool to the brow; below it short hair, darker down the nose and in the hollow of the cheek, and bare skin round nostrils and lips
        k = tone(k, coat, Math.max(ease(.16, .04, p.t), ease(.34, .20, p.t) * ease(.1, .6, p.v)));
        k = tone(k, muz, .34 * ease(.30, .80, p.t) + .16 * Math.exp(-(((p.t - .36) / .10) ** 2)) * ease(.9, .3, Math.abs(p.v)));
      }
      if (B.head.square) { // cattle: a pale ring above a bare wet nose, and dusk round the eyes
        k = tone(k, c.lip ?? belly, (c.lip ? .9 : .55) * ease(.72, .80, p.t) * ease(.93, .88, p.t));
        k = tone(k, muz, ease(.88, .92, p.t));
        k = tone(k, dark, .22 * Math.exp(-(((p.t - .33) / .10) ** 2)) * ease(.2, .8, Math.abs(p.v)));
      }
      if (form === 'monkey') k = tone(k, coat, Math.max(ease(.50, .40, p.t), ease(.62, .80, Math.abs(p.v)) * ease(.80, .62, p.t))); // a bare face in a hood of fur
      if (form === 'raccoon') k = tone(tone(k, [.42, .39, .35], ease(.60, .68, p.t) * ease(.92, .86, p.t)), c.mask ?? k, ease(.20, .13, Math.abs(p.t - .50)) * ease(.85, .6, p.v) * ease(-.9, -.6, p.v)); // spectacles, and a pale muzzle
      else if (c.mask && Math.abs(p.v) < .75 && p.v > -.45 && p.t > .22 && p.t < .86) k = tone(k, c.mask, .92);
      if (p.v < -.6 && p.t < .85) k = tone(k, c.throat ?? face, .6);
      occ = mix(.6, 1, ease(-1, 0, p.v));
      mark = p.t * 5 + 60;
    } else if (p.part === EYE) { k = dark; mark = -2; } else if (p.part === EAR) {
      k = p.v > .3 ? tone(c.ear ?? face, c.lip ?? belly, c.lip || c.ear ? .5 : .45) : c.ear ?? tone(face, p.t > .9 ? dark : coat, .55);
      occ = p.v > .3 ? mix(.35, .8, p.t) : 1;
    } else if (p.part === HORN) { k = tone(horn, [Math.min(1, horn[0] * 2.4), Math.min(1, horn[1] * 2.4), Math.min(1, horn[2] * 2.3)], p.t ** 2 * (B.head.crown && form !== 'moose' ? .2 : .55)); mark = -3; } else if (p.part === TAIL) {
      k = tone(tail, coat, ease(.3, 0, p.t) * (form === 'horse' ? .3 : 1));
      if (form === 'deer' || form === 'elk' || form === 'roe' || form === 'gazelle') k = tone(k, rump, p.v < 0 ? .8 : 0);
      if (c.ring) k = p.t > .93 ? c.ring : tone(k, c.ring, .9 * ease(.35, .65, .5 + .5 * Math.cos(p.t * (form === 'coati' ? 7 : 5.2) * Math.PI * 2 / 2)));
      if (c.tag) k = tone(k, c.tag, form === 'rabbit' ? (p.v < .2 ? .95 : 0) : ease(.80, .90, p.t)); // a fox's white tip, a rabbit's white scut
      mark = p.t * 6 + 90;
    } else {
      const y = p.p.y, hindleg = p.side > 1, high = B.sole ? .44 : hindleg ? .60 : .55;
      const a = o.top(q), b = o.low(q), v = Math.min(1, Math.max(0, (y - b) / Math.max(.05, a - b))), side = tone(tone(coat, belly, ease(.34, .10, v)), neck, ease(.80, .97, q) * ease(.1, .5, v)), on = kang ? 0 : ease(0, .3, v);
      k = tone(leg, kang ? coat : tone(coat, side, on), ease(kang ? (hindleg ? .24 : .20) : high - .20, kang ? .36 : high + .04, y));
      // the inside of a leg is paler, and in shade
      const inner = (p.side & 1 ? -1 : 1) * p.n.z;
      k = tone(k, belly, ease(.2, .9, inner) * ease(.25, .5, y) * .8);
      if (hindleg) k = tone(k, rump, ease(-.55, -.9, p.n.x) * ease(high - .12, high + .02, y) * (woolly || kang || form === 'mule' ? 0 : .85));
      if (woolly) k = tone(k, coat, ease(.36, .44, y));
      if (form === 'bison' && !hindleg) k = tone(neck, leg, ease(.22, .12, y));
      if (paws) { if (p.t > .95) k = tone(k, dark, .35); } else if (kang && !hindleg) k = tone(k, muz, ease(.84, .95, p.t)); else if (!kang && p.t > .95) k = hoof; else if (!kang && p.t > .85) k = tone(k, hoof, .6);
      occ = mix(1, .38, ease(.1, .9, inner) * ease(.3, .55, y)) * mix(1, mix(.75, 1, on), kang ? 0 : ease(high - .1, high + .1, y));
      mark = y * 13 + 120;
    }
    p.colour = k; p.occ = occ; p.mark = mark;
  }
}
/** A zebra's stripes stand upright on its ribs and swing round to lie along its rump. */
const stripeOnTrunk = (q: number, y: number) => { const back = ease(.46, .10, q); return q * 11.5 * (1 - back * .8) + back * (1 - y) * 8.5 + 20; };
