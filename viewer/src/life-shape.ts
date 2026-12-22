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
  head: { len: number; jaw: number; nose: number; wide: number; a: number; crown?: number };
  ear: { len: number; wide: number; out: number; up: number };
  fore: Leg; hind: Leg; /** metres out from the middle, fore and hind */ stance: P2; foreAt: number; hindAt: number;
  tail: { len: number; r: number; tip: number; a: number; droop: number };
  hoof: number; stride: number;
  /** the angle its trunk rears to when it looks up, and whether it leaps along */
  rear?: number; hop?: number;
  /** its head goes down only this far, 1 to the ground */
  graze?: number;
}

const D0 = { // a deer, one unit at the shoulder
  top: [[0, .80], [.05, .905], [.14, .955], [.26, .965], [.45, .945], [.62, .955], [.76, .995], [.86, .975], [.94, .915], [1, .80]] as P2[],
  low: [[0, .74], [.05, .67], [.14, .625], [.28, .60], [.5, .565], [.72, .545], [.84, .56], [.93, .615], [1, .72]] as P2[],
  wide: [[0, .05], [.05, .095], [.15, .125], [.3, .13], [.5, .15], [.66, .148], [.8, .125], [.92, .095], [1, .05]] as P2[],
};
/** A run of points moved and scaled in height about the belly line. */
const swell = (l: P2[], dy: number | ((t: number) => number)): P2[] => l.map(([t, v]) => [t, v + (typeof dy === 'number' ? dy : dy(t))]);
const bump = (at: number, wide: number, h: number) => (t: number) => h * Math.exp(-(((t - at) / wide) ** 2));

/** Legs of a hoofed beast, from how thick they are and how deep the thigh. Heights are shares of the shoulder's. */
const fore = (k: number, up = 1, y = .80): Leg => ({ joint: 4, ankle: 6, at: [
  [.0, y, .085 * up, .030], [.005, y - .10, .115 * up, .052], [-.01, y - .20, .085 * up, .050], [-.012, .465, .050 * k, .040 * k], [.004, .325, .033 * k, .031 * k], [.0, .23, .022 * k, .020 * k],
  [-.004, .112, .029 * k, .026 * k], [.014, .062, .022 * k, .023 * k], [.024, .036, .034 * k, .031 * k], [.030, .0, .044 * k, .036 * k]] });
const hind = (k: number, up = 1, y = .84): Leg => ({ joint: 4, ankle: 6, at: [
  [.0, y, .09 * up, .034], [-.005, y - .12, .135 * up, .066], [.015, y - .245, .106 * up, .062], [-.028, .50, .062 * k, .044 * k], [-.078, .395, .041 * k, .033 * k], [-.066, .27, .025 * k, .022 * k],
  [-.050, .118, .030 * k, .026 * k], [-.032, .064, .023 * k, .023 * k], [-.022, .037, .034 * k, .031 * k], [-.014, .0, .044 * k, .036 * k]] });

const DEER: Beast = {
  len: 1.06, ...D0, neck: { f: .84, y: .80, len: .54, a: [36, 66], deep: [.165, .078], wide: [.088, .050], ruff: .025 }, head: { len: .37, jaw: .082, nose: .041, wide: .060, a: -26 },
  ear: { len: .17, wide: .036, out: 52, up: 20 }, fore: fore(1), hind: hind(1), stance: [.075, .082], foreAt: .79, hindAt: .15, tail: { len: .11, r: .026, tip: .012, a: -112, droop: 14 }, hoof: 1, stride: .66,
};
const slim = (k: number): Pick<Beast, 'fore' | 'hind'> => ({ fore: fore(k, .92), hind: hind(k, .94) });
const HORSE: Beast = {
  len: 1.06, neck: { f: .84, y: .795, len: .60, a: [32, 52], deep: [.205, .098], wide: [.100, .054], mane: .04 }, head: { len: .42, jaw: .100, nose: .058, wide: .070, a: -44, crown: .9 },
  top: [[0, .78], [.05, .90], [.14, .965], [.26, .985], [.45, .955], [.62, .955], [.76, .995], [.86, .97], [.94, .90], [1, .78]],
  low: [[0, .72], [.05, .64], [.14, .585], [.28, .545], [.5, .51], [.72, .50], [.84, .515], [.93, .58], [1, .69]],
  wide: [[0, .06], [.05, .12], [.15, .165], [.3, .165], [.5, .175], [.66, .168], [.8, .15], [.92, .12], [1, .06]],
  ear: { len: .10, wide: .024, out: 16, up: 62 }, fore: fore(1.16, 1.12), hind: hind(1.16, 1.12), stance: [.085, .095], foreAt: .79, hindAt: .15, tail: { len: .60, r: .036, tip: .066, a: -116, droop: 26 }, hoof: 1.35, stride: .72,
};
const CATTLE: Beast = {
  len: 1.28, neck: { f: .87, y: .78, len: .36, a: [6, 16], deep: [.235, .145], wide: [.115, .078], ruff: .035 }, head: { len: .41, jaw: .122, nose: .084, wide: .096, a: -42, crown: .82 },
  top: [[0, .80], [.03, .955], [.10, .995], [.22, 1.0], [.45, .965], [.62, .965], [.78, 1.0], [.88, .975], [.95, .90], [1, .76]],
  low: [[0, .70], [.05, .58], [.14, .49], [.28, .42], [.5, .375], [.70, .375], [.84, .385], [.93, .43], [1, .58]],
  wide: [[0, .08], [.04, .155], [.12, .195], [.25, .205], [.5, .225], [.66, .205], [.8, .175], [.92, .135], [1, .07]], box: .86,
  ear: { len: .19, wide: .050, out: 84, up: -8 }, fore: fore(1.42, 1.1, .78), hind: hind(1.42, 1.15), stance: [.10, .115], foreAt: .80, hindAt: .13, tail: { len: .60, r: .018, tip: .034, a: -98, droop: 4 }, hoof: 1.3, stride: .64,
};
const GAZELLE: Beast = {
  ...DEER, len: 1.02, ...slim(.86), neck: { f: .85, y: .81, len: .48, a: [46, 70], deep: [.125, .058], wide: [.070, .040] }, head: { len: .30, jaw: .066, nose: .030, wide: .048, a: -30 },
  ear: { len: .17, wide: .030, out: 34, up: 44 }, tail: { len: .22, r: .014, tip: .020, a: -106, droop: 6 }, low: swell(D0.low, -.01),
};
const GOAT: Beast = {
  ...DEER, len: 1.12, low: swell(D0.low, -.075), top: swell(D0.top, bump(.8, .16, .012)), wide: D0.wide.map(([t, v]) => [t, v * 1.18]), fore: fore(1.24, 1.1), hind: hind(1.2, 1.05), neck: { f: .85, y: .79, len: .42, a: [30, 58], deep: [.165, .080], wide: [.090, .054], ruff: .02 },
  head: { len: .33, jaw: .082, nose: .042, wide: .056, a: -34, crown: .9 }, ear: { len: .14, wide: .030, out: 74, up: 4 }, tail: { len: .13, r: .026, tip: .014, a: -70, droop: -30 }, stride: .60,
};
const FORMS: Record<string, Beast> = {
  deer: DEER,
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
  sheep: { ...GOAT, len: 1.28, top: [[0, .76], [.03, .92], [.10, .985], [.24, 1.0], [.45, .985], [.65, .99], [.80, 1.0], [.90, .965], [.96, .88], [1, .74]], low: [[0, .62], [.05, .46], [.14, .38], [.28, .335], [.5, .315], [.72, .32], [.86, .35], [.94, .42], [1, .56]],
    wide: [[0, .10], [.04, .19], [.12, .235], [.25, .25], [.5, .262], [.68, .25], [.82, .22], [.93, .17], [1, .09]], box: .9, neck: { f: .89, y: .78, len: .34, a: [34, 52], deep: [.225, .150], wide: [.160, .118] }, head: { len: .43, jaw: .112, nose: .068, wide: .088, a: -40, crown: .8 },
    ear: { len: .16, wide: .042, out: 84, up: -8 }, fore: fore(1.35, .9, .70), hind: hind(1.35, .95, .74), stance: [.10, .12], tail: { len: .22, r: .036, tip: .03, a: -96, droop: 0 }, stride: .52 },
  horse: HORSE,
  zebra: { ...HORSE, len: 1.10, low: swell(HORSE.low, -.03), neck: { ...HORSE.neck, len: .50, a: [32, 50], mane: .045 }, ear: { len: .15, wide: .034, out: 24, up: 56 }, tail: { len: .46, r: .018, tip: .030, a: -102, droop: 6 }, head: { ...HORSE.head, len: .40, jaw: .096 } },
  cattle: CATTLE,
  zebu: { ...CATTLE, top: swell(CATTLE.top, bump(.80, .075, .13)), low: swell(CATTLE.low, .04), neck: { ...CATTLE.neck, a: [22, 34], len: .40, ruff: .08 }, ear: { len: .22, wide: .040, out: 78, up: -26 } },
  bison: { ...CATTLE, len: 1.16, top: [[0, .62], [.04, .74], [.12, .80], [.26, .82], [.42, .85], [.58, .95], [.72, 1.02], [.84, .98], [.93, .86], [1, .70]], low: [[0, .56], [.05, .52], [.14, .48], [.28, .44], [.5, .375], [.70, .34], [.84, .33], [.93, .37], [1, .50]],
    wide: [[0, .06], [.04, .115], [.12, .15], [.26, .16], [.5, .20], [.68, .225], [.82, .22], [.92, .18], [1, .09]], neck: { f: .86, y: .66, len: .30, a: [-6, -16], deep: [.250, .160], wide: [.145, .115], ruff: .08, mane: .05 }, head: { len: .33, jaw: .125, nose: .075, wide: .092, a: -52, crown: 1.2 },
    ear: { len: .08, wide: .03, out: 80, up: 0 }, fore: fore(1.15, 1.2, .70), hind: hind(1.05, .92, .70), tail: { len: .36, r: .014, tip: .030, a: -100, droop: 0 } },
  camel: { ...HORSE, len: .98, top: [[0, .74], [.05, .85], [.14, .90], [.28, .93], [.42, 1.04], [.52, 1.10], [.62, 1.03], [.76, .93], [.88, .90], [.95, .84], [1, .74]], low: swell(HORSE.low, .06), neck: { f: .88, y: .74, len: .72, a: [-8, 84], deep: [.130, .062], wide: [.080, .044] }, head: { len: .30, jaw: .062, nose: .046, wide: .050, a: -14 },
    ear: { len: .06, wide: .022, out: 40, up: 30 }, tail: { len: .32, r: .016, tip: .026, a: -98, droop: 0 }, graze: .5 },
  llama: { ...DEER, len: 1.04, low: swell(D0.low, -.05), wide: D0.wide.map(([t, v]) => [t, v * 1.2]), neck: { f: .88, y: .82, len: .56, a: [52, 82], deep: [.130, .066], wide: [.078, .048] }, head: { len: .26, jaw: .060, nose: .038, wide: .048, a: -14 }, ear: { len: .13, wide: .026, out: 14, up: 66 }, tail: { len: .20, r: .040, tip: .03, a: -90, droop: 10 } },
  giraffe: { ...HORSE, len: .66, top: [[0, .68], [.05, .76], [.14, .80], [.26, .83], [.45, .88], [.62, .93], [.76, .985], [.86, .975], [.94, .90], [1, .80]], low: [[0, .66], [.05, .61], [.14, .575], [.28, .565], [.5, .56], [.72, .555], [.84, .57], [.93, .63], [1, .72]], wide: D0.wide.map(([t, v]) => [t, v * .82]),
    neck: { f: .82, y: .86, len: .72, a: [54, 62], deep: [.125, .042], wide: [.062, .030], mane: .012 }, head: { len: .23, jaw: .044, nose: .022, wide: .034, a: -26 }, ear: { len: .07, wide: .018, out: 60, up: 20 }, fore: fore(.62, .72, .84), hind: hind(.62, .62, .74), stance: [.05, .055], tail: { len: .32, r: .008, tip: .022, a: -98, droop: 0 }, hoof: 1.1, stride: .6, graze: .12 },
  kangaroo: {
    len: .56, top: [[0, .40], [.06, .47], [.16, .53], [.32, .555], [.5, .535], [.68, .49], [.82, .45], [.92, .425], [1, .38]], low: [[0, .30], [.06, .24], [.16, .205], [.32, .21], [.5, .255], [.68, .29], [.82, .30], [.92, .315], [1, .35]],
    wide: [[0, .06], [.06, .10], [.18, .135], [.32, .135], [.5, .112], [.68, .088], [.82, .080], [.92, .066], [1, .035]], neck: { f: .84, y: .405, len: .20, a: [2, 34], deep: [.088, .050], wide: [.070, .040] }, head: { len: .165, jaw: .046, nose: .024, wide: .036, a: -22, crown: .8 },
    ear: { len: .10, wide: .024, out: 26, up: 56 }, stance: [.055, .095], foreAt: .84, hindAt: .20, hoof: 0, stride: 1.25, rear: 62, hop: 1, tail: { len: .62, r: .054, tip: .014, a: -126, droop: -46 },
    fore: { joint: 4, ankle: 6, at: [[0, .43, .038, .022], [0, .38, .036, .024], [-.004, .32, .027, .020], [-.012, .25, .019, .016], [-.018, .19, .015, .013], [-.008, .11, .013, .012], [.006, .045, .013, .012], [.014, .030, .014, .014], [.026, .014, .013, .014], [.040, .004, .008, .011]] },
    hind: { joint: 3, ankle: 6, at: [[0, .43, .085, .030], [.02, .35, .115, .050], [.065, .275, .092, .048], [.085, .205, .054, .034], [.02, .150, .034, .024], [-.045, .10, .024, .019], [-.085, .052, .022, .020], [-.03, .028, .020, .022], [.055, .020, .017, .022], [.145, .010, .008, .013]] },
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
  ram: { beam: [[0, 0, 0], [-.35, .28, .24], [-.72, .05, .42], [-.70, -.42, .52], [-.28, -.62, .60], [.10, -.42, .72], [.16, -.12, .80]], r: [.125, .022], tines: [], from: .12, ribs: 1 },
  cow: { beam: [[0, 0, .05], [-.02, .02, .30], [.02, .12, .52], [.08, .32, .62], [.06, .52, .56]], r: [.058, .010], tines: [], from: .03 },
  buffalo: { beam: [[0, 0, .05], [-.15, -.02, .42], [-.40, .06, .80], [-.70, .30, .95], [-.88, .58, .82]], r: [.080, .014], tines: [], from: .03 },
  knob: { beam: [[0, 0, 0], [-.06, .12, .02], [-.12, .24, .03], [-.17, .38, .04]], r: [.060, .055], tines: [], from: .12 },
};

/** How finely a body is netted: rings and sides of each piece. */
export interface Net { torso: P2; neck: P2; head: P2; leg: number; ear: P2; tail: P2; beam: P2; tine: P2; eye: number }
export const FINE: Net = { torso: [17, 18], neck: [9, 14], head: [11, 12], leg: 9, ear: [4, 6], tail: [6, 6], beam: [9, 6], tine: [3, 4], eye: 1 };
export const PLAIN: Net = { torso: [8, 9], neck: [4, 7], head: [5, 6], leg: 5, ear: [1, 3], tail: [2, 4], beam: [5, 3], tine: [1, 3], eye: 0 };
const TINES = 5;

export interface Dress { [part: string]: C3 }
/** Numbers the shader needs to move a body, four to a texel. */
export interface Body { flesh: Flesh; facts: number[] }

/** Where a neck of length L ends that bends evenly from angle a to angle b, and every point on its way. */
export function arc(L: number, a: number, b: number, t: number): [number, number, number] {
  const d = Math.abs(b - a) < 1e-3 ? 1e-3 : b - a, q = a + d * t;
  return [(L * (Math.sin(q) - Math.sin(a))) / d, (-L * (Math.cos(q) - Math.cos(a))) / d, q];
}

export function growBeast(form: string, dress: Dress, horns: string | undefined, net: Net, marks?: string): Body {
  const B = beastForm(form), f = new Flesh(), X = (q: number) => (q - .5) * B.len, top = line(B.top), low = line(B.low), wide = line(B.wide);
  const across = (n: number) => Array.from({ length: n }, (_, i) => i / (n - 1));

  // trunk: rings crowd toward its ends, where it turns quickest
  const T: Slice[] = across(net.torso[0]).map((q) => {
    const t = .5 - .5 * Math.cos(Math.PI * q) * (1 - .12 * Math.sin(Math.PI * q)), a = top(t), b = low(t), c = (a + b) / 2 + (a - b) * .04;
    return { x: X(t), y: c, a: 0, w: wide(t), up: a - c, dn: c - b };
  });
  const first = T[0], last = T[T.length - 1];
  f.loft([{ ...first, x: first.x - .012, w: .001, up: .001, dn: .001 }, { ...first, w: first.w * .8, up: first.up * .8, dn: first.dn * .8 }, ...T.slice(1, -1), { ...last, w: last.w * .8, up: last.up * .8, dn: last.dn * .8 }, { ...last, x: last.x + .012, w: .001, up: .001, dn: .001 }], net.torso[1], TORSO, B.box ?? .94);

  // neck
  const n = B.neck, a0 = n.a[0] * D, a1 = n.a[1] * D, nx = X(n.f) - .02, neckAt = (t: number) => arc(n.len, a0, a1, t);
  const N = across(net.neck[0]).map((t): Slice => {
    const [x, y, a] = neckAt(t), k = 1 - (1 - t) ** 1.7, h = mix(n.deep[0], n.deep[1], k), ruff = (n.ruff ?? 0) * Math.sin(Math.PI * Math.min(1, t * 1.05)) ** 2, mane = (n.mane ?? 0) * ease(.05, .3, t);
    return { x: nx + x, y: n.y + y, a, w: mix(n.wide[0], n.wide[1], k) + ruff * .3, up: h + mane, dn: h + ruff };
  });
  f.loft(N, net.neck[1], NECK, 1);

  // head: along its own line from the back of the skull to the nose, then set on the neck's end
  const h = B.head, ha = h.a * D, [ex, ey] = neckAt(1), px = nx + ex, py = n.y + ey, crown = h.crown ?? 1, back = h.jaw * .75;
  const hTop = line([[0, .62], [.12, .92 * crown], [.30, .98 * crown], [.46, .74], [.7, .48], [.9, .40], [1, .22]]), hLow = line([[0, .55], [.10, .95], [.26, 1.02], [.44, .74], [.7, .44], [.9, .42], [1, .24]]);
  const hWide = line([[0, .60], [.12, .92], [.30, 1], [.46, .78], [.7, .56], [.88, .60], [1, .30]]), deep = (t: number) => mix(h.jaw, h.nose / .41, ease(.45, .95, t));
  const headAt = (al: number, up: number): P2 => [px + Math.cos(ha) * (al - back) - Math.sin(ha) * up, py + Math.sin(ha) * (al - back) + Math.cos(ha) * up];
  const H = across(net.head[0]).map((q): Slice => { const t = q ** .92, c = headAt(t * h.len, 0); return { x: c[0], y: c[1], a: ha, w: h.wide * hWide(t), up: deep(t) * hTop(t), dn: deep(t) * hLow(t) }; });
  const cap = (s: Slice, d: number): Slice => ({ ...s, x: s.x + Math.cos(ha) * d, y: s.y + Math.sin(ha) * d, w: .001, up: .001, dn: .001 });
  f.loft([cap(H[0], -.03), ...H, cap(H[H.length - 1], h.nose * .32)], net.head[1], HEAD, .92);

  // eyes stand a little proud of the brow and catch the light
  if (net.eye) for (const s of [-1, 1]) {
    const c = headAt(h.len * .31, h.jaw * .34 * crown), r = h.len * .042, z = s * h.wide * .86;
    f.tube([-1, -.5, .2, .75, 1].map((k) => new V(c[0], c[1], z + s * r * k * .8)), (t) => r * Math.sqrt(Math.max(.0004, 1 - (t * 2 - 1) ** 2)), 7, EYE, s);
  }

  // ears: a leaf rolled along its middle
  for (const s of [-1, 1]) {
    const o = B.ear, c = headAt(h.len * .07, h.jaw * .70 * crown), z = s * h.wide * .62, up = o.up * D, out = o.out * D, dir = new V(-.35 * Math.cos(up) * Math.cos(out) - .12, Math.sin(up) + .12, s * Math.cos(up) * Math.sin(out)).normalize();
    const wid = new V(1, .1, 0).addScaledVector(dir, -dir.x).normalize(), nor = dir.clone().cross(wid).multiplyScalar(s);
    const row = net.ear[0], seg = net.ear[1], at = f.pts.length;
    f.tube(across(row + 2).map((t) => new V(c[0], c[1], z).addScaledVector(dir, o.len * t)), () => .01, seg, EAR, s);
    for (let i = 0; i < row + 2; i++) for (let k = 0; k < seg; k++) {
      const t = i / (row + 1), w = o.wide * Math.sin(Math.PI * Math.min(.985, .16 + .84 * t)) ** .7, q = (k / seg) * Math.PI * 2, p = f.pts[at + i * seg + k];
      // cupped, open to the front
      p.p.set(c[0], c[1], z).addScaledVector(dir, o.len * t).addScaledVector(wid, Math.cos(q) * w).addScaledVector(nor, Math.sin(q) * w * .16 - Math.cos(q) ** 2 * w * .35 * (1 - t));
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
  f.loft(across(net.tail[0] + 1).map((q): Slice => { const [x, y, a] = arc(t.len, ta, tb, q), r = q > .999 ? .002 : mix(t.r, t.tip, t.tip > t.r ? ease(.35, .8, q) : q) * (q > .85 && t.tip > t.r ? .7 : 1); return { x: tx + x, y: ty + y, a, w: r * .8, up: r, dn: r }; }), net.tail[1], TAIL);

  // legs
  const plant = (L: Leg, x: number, z: number, id: number) => {
    const at = L.at, use = net.eye ? at.map((_, i) => i) : [0, 2, 4, 6, 8, 9], sl: Slice[] = [];
    use.forEach((i) => {
      const q = at[i], p = at[Math.max(0, i - 1)], e = at[Math.min(at.length - 1, i + 1)], s = id & 1 ? 1 : -1;
      // the shoulder and thigh lie against the trunk; below the elbow a leg stands under it
      const y = q[1], cling = ease(.42, .80, y / at[0][1]), a = i >= at.length - 1 && !B.hop ? -Math.PI / 2 : Math.atan2(e[1] - p[1], e[0] - p[0]);
      const depth = B.hop && id > 1 && i >= 7 ? q[2] : q[2];
      sl.push({ x: x + q[0], y: Math.max(y, .0), z: s * z * (i === 0 ? .62 : i === 1 ? .80 : 1 + .04 * cling), a, w: q[3], up: depth, dn: depth });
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
  const kang = form === 'kangaroo', woolly = form === 'sheep';
  for (const p of f.pts) {
    let k: C3 = coat, occ = 1, mark = -1;
    const q = p.p.x / B.len + .5;
    if (p.part === TORSO) {
      const a = o.top(q), b = o.low(q), v = Math.min(1, Math.max(0, (p.p.y - b) / Math.max(.05, a - b)));
      k = tone(k, belly, ease(marks === 'flank' ? .36 : .34, marks === 'flank' ? .28 : .10, v));
      k = tone(k, neck, ease(.80, .97, q) * ease(.1, .5, v));
      // the patch round the tail
      k = tone(k, rump, ease(.115, .055, q) * ease(.12, .25, v) * ease(1.0, .9, v));
      if (form === 'pronghorn') k = tone(k, belly, ease(.55, .42, v) * ease(.22, .32, q) * ease(.82, .7, q));
      occ = mix(.42, 1, ease(-.9, .35, p.n.y)) * mix(.75, 1, ease(0, .3, v));
      mark = marks === 'stripe' ? stripeOnTrunk(q, p.p.y) : marks === 'flank' ? v : q;
    } else if (p.part === NECK) {
      k = tone(neck, face, ease(.80, 1.0, p.t) * .5);
      k = tone(k, coat, ease(.35, 0, p.t));
      if (p.v > .82 && (B.neck.mane ?? 0) > 0) k = mane;
      if (p.v < -.55) k = tone(k, white, .9 * ease(.1, .3, p.t));
      if (form === 'pronghorn' && p.v < 0 && (Math.abs(p.t - .45) < .1 || Math.abs(p.t - .8) < .08)) k = belly;
      occ = mix(.55, 1, ease(-1, .1, p.v));
      mark = p.t * B.neck.len * 11 + 40;
    } else if (p.part === HEAD) {
      k = tone(face, muz, ease(.84, .93, p.t));
      if (woolly) k = tone(k, coat, ease(.16, .04, p.t));
      if (c.mask && Math.abs(p.v) < .75 && p.v > -.45 && p.t > .22 && p.t < .86) k = tone(k, c.mask, .92);
      if (p.v < -.6 && p.t < .85) k = tone(k, c.throat ?? face, .6);
      occ = mix(.6, 1, ease(-1, 0, p.v));
      mark = p.t * 5 + 60;
    } else if (p.part === EYE) { k = dark; mark = -2; } else if (p.part === EAR) {
      k = p.v > .3 ? tone(face, belly, .45) : tone(face, p.t > .9 ? dark : coat, .55);
      occ = p.v > .3 ? mix(.35, .8, p.t) : 1;
    } else if (p.part === HORN) { k = tone(horn, [Math.min(1, horn[0] * 2.4), Math.min(1, horn[1] * 2.4), Math.min(1, horn[2] * 2.3)], p.t ** 2 * (B.head.crown && form !== 'moose' ? .2 : .55)); mark = -3; } else if (p.part === TAIL) {
      k = tone(tail, coat, ease(.3, 0, p.t) * (form === 'horse' ? .3 : 1));
      if (form === 'deer' || form === 'roe' || form === 'gazelle') k = tone(k, rump, p.v < 0 ? .8 : 0);
      mark = p.t * 6 + 90;
    } else {
      const y = p.p.y, hindleg = p.side > 1, high = hindleg ? .60 : .55;
      k = tone(leg, coat, ease(kang ? .12 : high - .20, kang ? .3 : high + .04, y));
      // the inside of a leg is paler, and in shade
      const inner = (p.side & 1 ? -1 : 1) * p.n.z;
      k = tone(k, belly, ease(.2, .9, inner) * ease(.25, .5, y) * .8);
      if (hindleg) k = tone(k, rump, ease(-.55, -.9, p.n.x) * ease(high - .12, high + .02, y) * (woolly || kang ? 0 : .85));
      if (woolly) k = tone(k, coat, ease(.36, .44, y));
      if (!kang && p.t > .95) k = hoof; else if (!kang && p.t > .85) k = tone(k, hoof, .6);
      occ = mix(1, .38, ease(.1, .9, inner) * ease(.3, .55, y));
      mark = y * 13 + 120;
    }
    p.colour = k; p.occ = occ; p.mark = mark;
  }
}
/** A zebra's stripes stand upright on its ribs and swing round to lie along its rump. */
const stripeOnTrunk = (q: number, y: number) => { const back = ease(.46, .10, q); return q * 11.5 * (1 - back * .8) + back * (1 - y) * 8.5 + 20; };
