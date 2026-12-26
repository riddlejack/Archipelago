// The shapes of what stands on a pavement, made in code. Each stands at its own origin with +z toward the road, and comes
// twice: as it looks from beside it, and from down the street.
import * as THREE from 'three/webgpu';
import { SKIN } from './worn';

/** What a surface does when it is lit from within. Signal lamps are lit when the instance says so. */
export const GLOW = { none: 0, lamp: 1, red: 2, amber: 3, green: 4, wait: 5, walk: 6, tint: 7, /** the bars of two figures counting down, seven and seven */ count: 8 };
export interface Prop { near: THREE.BufferGeometry; far: THREE.BufferGeometry; /** how far the near one reaches, and any of it at all */ reach: [number, number]; /** a ball round it */ mid: number; r: number }

export type V3 = [number, number, number];
const lin = new THREE.Color();
/** What is thicker than this, metres from its middle, is seen from as far as it is drawn. */
const THIN = 0.2;

/** Collects painted pieces into one geometry. */
export class Kit {
  private p: number[] = []; private n: number[] = []; private c: number[] = []; private m: number[] = []; private i: number[] = [];
  private col: V3 = [0.5, 0.5, 0.5]; private rough = 0.6; private metal = 0; private glow = 0; private of = 0; private all = 0;
  /** `slim`: posts and bars say how thin they are, in the fraction of their glow, for whoever draws them to keep them whole from afar (instances.ts). */
  constructor(readonly seg = 10, private readonly slim = false) {}

  paint(hex: number, rough = 0.6, metal = 0, glow = 0): this {
    lin.set(hex);
    this.col = [lin.r, lin.g, lin.b]; this.rough = rough; this.metal = Math.min(metal, 0.95); this.glow = glow; this.of = this.all;
    return this;
  }
  /** What the pieces after it are made of, until the next paint: it says how they wear (worn.ts). */
  made(of: keyof typeof SKIN): this { this.of = SKIN[of]; return this; }
  /** What everything after it is made of, whatever it is painted. */
  wears(of: keyof typeof SKIN): this { this.all = this.of = SKIN[of]; return this; }
  /** What follows turns round this axle as the thing rolls along, where whoever draws it can have it so (doings-props.ts). */
  turns(_y = 0, _z = 0, _rate = 0): this { return this; }
  /** `thin`: the radius at each corner of a round thing, metres. */
  protected put(g: THREE.BufferGeometry, m: THREE.Matrix4, thin?: (i: number) => number): this {
    const P = g.attributes.position, N = g.attributes.normal, b = this.p.length / 3, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m); this.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
      this.c.push(...this.col); const r = this.slim && thin ? thin(i) : 0; this.m.push(this.rough, this.metal + this.of, this.glow + (r > 0.004 && r < THIN ? r : 0));
    }
    const flip = m.determinant() < 0;
    const ix = g.index;
    if (ix) for (let i = 0; i < ix.count; i += 3) this.i.push(b + ix.getX(i), b + ix.getX(i + (flip ? 2 : 1)), b + ix.getX(i + (flip ? 1 : 2)));
    else for (let i = 0; i < P.count; i++) this.i.push(b + i);
    return this;
  }
  /** A shape made elsewhere, as it lies. */
  shape(g: THREE.BufferGeometry): this { return this.put(g, new THREE.Matrix4()); }
  box(w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): this {
    return this.put(new THREE.BoxGeometry(w, h, d), new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
  }
  /** A flat sheet that says at each of its corners, in place of a colour, where on it that corner lies: from the left, from the top. */
  pane(w: number, h: number, x: number, y: number, z: number, rx = 0, ry = 0): this {
    const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv, from = this.c.length;
    this.put(g, new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0)).setPosition(x, y, z));
    for (let i = 0; i < 4; i++) { this.c[from + i * 3] = uv.getX(i); this.c[from + i * 3 + 1] = 1 - uv.getY(i); this.c[from + i * 3 + 2] = 0; }
    return this;
  }
  /** A turned shape: pairs of radius and height, bottom to top. */
  turned(profile: [number, number][], x = 0, z = 0, seg = this.seg, twist = 0): this {
    return this.put(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg), new THREE.Matrix4().makeRotationY(twist).setPosition(x, 0, z), (i) => profile[i % profile.length][0]);
  }
  /** A round bar through points, thick to thin. */
  bar(pts: V3[], r0: number, r1 = r0, seg = this.seg): this {
    const p = pts.map((q) => new THREE.Vector3(...q)), n = p.length, pos: number[] = [], nor: number[] = [], idx: number[] = [];
    const t = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3();
    let up = new THREE.Vector3(0, 0, 1);
    if (Math.abs(p[1].clone().sub(p[0]).normalize().z) > 0.8) up = new THREE.Vector3(1, 0, 0);
    for (let i = 0; i < n; i++) {
      t.copy(p[Math.min(n - 1, i + 1)]).sub(p[Math.max(0, i - 1)]).normalize();
      u.copy(up).addScaledVector(t, -up.dot(t)).normalize(); w.crossVectors(t, u);
      const r = r0 + ((r1 - r0) * i) / (n - 1);
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), nx = u.x * c + w.x * s, ny = u.y * c + w.y * s, nz = u.z * c + w.z * s;
        pos.push(p[i].x + nx * r, p[i].y + ny * r, p[i].z + nz * r); nor.push(nx, ny, nz);
      }
      if (i) for (let j = 0; j < seg; j++) { const a = (i - 1) * (seg + 1) + j, b = i * (seg + 1) + j; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
    return this.put(g, new THREE.Matrix4(), (i) => r0 + ((r1 - r0) * Math.floor(i / (seg + 1))) / (n - 1));
  }
  ball(rx: number, ry: number, rz: number, x: number, y: number, z: number, seg = this.seg, from = 0, to = Math.PI): this {
    return this.put(new THREE.SphereGeometry(1, seg, Math.max(3, seg >> 1), 0, Math.PI * 2, from, to), new THREE.Matrix4().makeScale(rx, ry, rz).setPosition(x, y, z));
  }
  /** A flat round or many-sided plate facing +z. */
  plate(r: number, sides: number, thick: number, x: number, y: number, z: number, turn = 0): this {
    return this.put(new THREE.CylinderGeometry(r, r, thick, sides), new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.PI / 2, 0, turn, 'ZXY')).setPosition(x, y, z));
  }
  ring(r: number, thick: number, x: number, y: number, z: number, seg = 14, arc = Math.PI * 2, ry = 0, tube = 5): this {
    return this.put(new THREE.TorusGeometry(r, thick, tube, seg, arc), new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z));
  }
  /** An open tube along z, over a signal's lamp. */
  hood(r: number, l: number, x: number, y: number, z: number): this {
    return this.put(new THREE.CylinderGeometry(r, r, l, 12, 1, true, Math.PI * 0.42, Math.PI * 1.16), new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(x, y, z));
  }
  /** A skin over ovals strung along a line that runs in the plane of y and z: each has its middle, half its width and half its depth. */
  loft(rows: [y: number, z: number, w: number, h: number][], seg = this.seg, square = 2.6): this {
    const pos: number[] = [], idx: number[] = [], n = rows.length, g = new THREE.BufferGeometry();
    rows.forEach(([y, z, w, h], i) => {
      const a = rows[Math.max(0, i - 1)], b = rows[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ny = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l;
      for (let j = 0; j < seg; j++) {
        const t = (j / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), u = Math.sign(c) * Math.abs(c) ** (2 / square) * w, v = Math.sign(s) * Math.abs(s) ** (2 / square) * h;
        pos.push(u, y + ny * v, z + nz * v);
      }
      if (i) for (let j = 0; j < seg; j++) { const p = (i - 1) * seg + j, q = (i - 1) * seg + ((j + 1) % seg); idx.push(p, p + seg, q, q, p + seg, q + seg); }
    });
    for (const [e, y, z] of [[0, rows[0][0], rows[0][1]], [n - 1, rows[n - 1][0], rows[n - 1][1]]]) {
      const m = pos.length / 3;
      pos.push(0, y, z);
      for (let j = 0; j < seg; j++) { const p = e * seg + j, q = e * seg + ((j + 1) % seg); if (e) idx.push(p, m, q); else idx.push(m, p, q); }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    // whichever way the rows ran, the skin looks outward
    const P = g.attributes.position, N = g.attributes.normal, k = Math.floor(n / 2) * seg;
    if (N.getX(k) * Math.sign(P.getX(k)) < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]; g.setIndex(idx); g.computeVertexNormals(); }
    return this.put(g, new THREE.Matrix4());
  }
  /** Leans all of it over on its feet, toward +x. */
  lean(a: number): this {
    const c = Math.cos(a), s = Math.sin(a);
    for (const v of [this.p, this.n]) for (let i = 0; i < v.length; i += 3) { const x = v[i], y = v[i + 1]; v[i] = x * c + y * s; v[i + 1] = y * c - x * s; }
    return this;
  }
  /** A round piece with both its ends, along x, y or z: a cap, a nut (`seg` 5 or 6), a bolt's head. */
  stub(r0: number, r1: number, l: number, x: number, y: number, z: number, way: 'x' | 'y' | 'z' = 'y', seg = this.seg): this {
    const m = way === 'x' ? new THREE.Matrix4().makeRotationZ(-Math.PI / 2) : way === 'z' ? new THREE.Matrix4().makeRotationX(Math.PI / 2) : new THREE.Matrix4();
    return this.put(new THREE.CylinderGeometry(r1, r0, l, seg), m.setPosition(x, y, z));
  }
  /** A plate bent round an upright drum of radius r, standing `out` from it, from one angle to another (0 faces +z) and from y0 to y1. */
  bent(r: number, out: number, a0: number, a1: number, y0: number, y1: number, seg = 8, x = 0, z = 0): this {
    const g = new THREE.BufferGeometry(), p: number[] = [], n: number[] = [], ix: number[] = [], R = r + out;
    const quad = (a: V3[], b: V3[]): void => { const o = p.length / 3; for (const v of a) p.push(...v); for (const v of b) n.push(...v); ix.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    const at = (q: number, a: number, y: number): V3 => [Math.sin(a) * q, y, Math.cos(a) * q], up: V3 = [0, 1, 0], down: V3 = [0, -1, 0];
    for (let i = 0; i < seg; i++) {
      const a = a0 + ((a1 - a0) * i) / seg, b = a0 + ((a1 - a0) * (i + 1)) / seg, na = at(1, a, 0), nb = at(1, b, 0);
      quad([at(R, a, y0), at(R, b, y0), at(R, b, y1), at(R, a, y1)], [na, nb, nb, na]);
      quad([at(R, a, y1), at(R, b, y1), at(r, b, y1), at(r, a, y1)], [up, up, up, up]);
      quad([at(r, a, y0), at(r, b, y0), at(R, b, y0), at(R, a, y0)], [down, down, down, down]);
    }
    const l: V3 = [-Math.cos(a0), 0, Math.sin(a0)], q: V3 = [Math.cos(a1), 0, -Math.sin(a1)];
    quad([at(r, a0, y0), at(R, a0, y0), at(R, a0, y1), at(r, a0, y1)], [l, l, l, l]);
    quad([at(R, a1, y0), at(r, a1, y0), at(r, a1, y1), at(R, a1, y1)], [q, q, q, q]);
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix);
    return this.put(g, new THREE.Matrix4().setPosition(x, 0, z));
  }
  /** Half a drum along x, round side up. */
  drum(r: number, l: number, y: number, seg: number): this {
    return this.put(new THREE.CylinderGeometry(r, r, l, seg, 1, false, 0, Math.PI), new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(0, y, 0));
  }
  /** One small flat piece, seen from +z before it is turned about the upright: holes, slots, labels. */
  tile(w: number, h: number, x: number, y: number, z: number, ry = 0): this {
    return this.put(new THREE.PlaneGeometry(w, h), new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z));
  }
  /** A flat top of any convex outline, its corners going round as the sun does not. */
  lid(p: [number, number][], y: number): this {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p.flatMap(([x, z]) => [x, y, z]), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.flatMap(() => [0, 1, 0]), 3));
    g.setIndex(Array.from({ length: p.length - 2 }, (_, i) => [0, i + 1, i + 2]).flat());
    return this.put(g, new THREE.Matrix4());
  }
  /** A full sack of thin plastic knotted at the neck: it hangs on what is in it, and is creased all over. */
  sack(r: number, h: number, x: number, y: number, z: number, seed: number, n: number): this {
    const F: [number, number][] = [[0, 0.86], [0.03, 0.99], [0.18, 1.05], [0.38, 1], [0.58, 0.84], [0.74, 0.58], [0.86, 0.27], [0.94, 0.09], [0.98, 0.07], [1.05, 0.15], [1.12, 0.21]];
    const rows = n > 12 ? n >> 1 : 7, lean = Math.sin(seed * 2.3) * r * 0.4, over = Math.cos(seed * 3.1) * r * 0.4, p: number[] = [], ix: number[] = [];
    const of = (i: number): number => { const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453; return v - Math.floor(v); };
    const wide = (t: number): number => { const i = Math.min(F.length - 2, Math.max(0, F.findIndex((q) => q[0] >= t) - 1)), [t0, w0] = F[i], [t1, w1] = F[i + 1], u = Math.min(1, Math.max(0, (t - t0) / (t1 - t0))); return w0 + (w1 - w0) * u * u * (3 - 2 * u); };
    const ridge = (v: number): number => 1 - 2 * Math.abs(Math.sin(v)); // sharp along the crest, round between
    const full = Array.from({ length: 7 }, (_, i) => [of(i) * 6.283, 0.12 + 0.55 * of(i + 10), 0.1 + 0.14 * of(i + 20), 0.35 + 0.35 * of(i + 30)]); // the boxes and bottles it is full of
    for (let i = 0; i <= rows; i++) {
      const u = i / rows, t = 1.12 * (u < 0.7 ? u : u + 0.1 * Math.sin((u - 0.7) / 0.3 * Math.PI)), neck = Math.min(1, Math.max(0, (t - 0.45) / 0.45)), body = Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.06));
      for (let j = 0; j < n; j++) {
        const a = (j / n) * Math.PI * 2; let out = 1 + 0.09 * Math.sin(a * 2 + seed * 1.7 + t * 2) + 0.05 * Math.sin(a * 3 + seed * 4.1 - t * 5);
        for (const [a0, t0, much, size] of full) { const d = Math.atan2(Math.sin(a - a0), Math.cos(a - a0)), e = (t - t0) * 1.5; out += much * Math.exp(-((d * d + e * e) / (size * size)) * 1.6) - much * 0.14; }
        if (n > 12) out += body * (0.05 * ridge(a * 2.5 + t * 6 + 1.3 * Math.sin(a + seed) + seed) + 0.035 * ridge(a * 4 - t * 9 + Math.sin(a * 2 + seed * 3) + seed * 2) + 0.02 * ridge(a * 7 + t * 17 + seed * 5));
        out *= 1 + (n > 12 ? 0.2 : 0.1) * neck * ridge(a * 4.5 + seed + 0.6 * Math.sin(t * 8 + seed));
        const R = r * wide(t) * out, up = Math.min(1, t) ** 2, sag = i && i < rows ? 0.05 * Math.sin(a + seed * 5) * body + 0.03 * Math.sin(a * 4 + seed) * body : 0;
        p.push(x + Math.cos(a) * R + lean * up, y + Math.max(0.004, h * (t + sag)), z + Math.sin(a) * R + over * up);
      }
      if (i) for (let j = 0; j < n; j++) { const a = (i - 1) * n + j, b = (i - 1) * n + ((j + 1) % n); if ((j + i) % 2) ix.push(a, a + n, b, b, a + n, b + n); else ix.push(a, a + n, b + n, a, b + n, b); }
    }
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals();
    if (n > 12) { // film breaks into small flats: each catches the light by itself
      g = g.toNonIndexed(); const P = g.attributes.position, N = g.attributes.normal, q = [0, 1, 2].map(() => new THREE.Vector3()), f = new THREE.Vector3(), v = new THREE.Vector3();
      for (let i = 0; i < P.count; i += 3) { q.forEach((c, k) => c.fromBufferAttribute(P, i + k)); f.crossVectors(q[1].sub(q[0]), q[2].sub(q[0])).normalize(); for (let k = 0; k < 3; k++) { v.fromBufferAttribute(N, i + k).lerp(f, 0.32).normalize(); N.setXYZ(i + k, v.x, v.y, v.z); } }
    }
    return this.put(g, new THREE.Matrix4());
  }
  /** Four flat sides going from one size at y0 to another at y1. */
  taper(w0: number, d0: number, w1: number, d1: number, y0: number, y1: number, x = 0, z = 0): this {
    const p: number[] = [], n: number[] = [], ix: number[] = [], face = (q: V3[], m: V3): void => { const b = p.length / 3; for (const v of q) { p.push(v[0] + x, v[1], v[2] + z); n.push(...m); } ix.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    const a = w0 / 2, b = d0 / 2, c = w1 / 2, d = d1 / 2;
    face([[-a, y0, b], [a, y0, b], [c, y1, d], [-c, y1, d]], [0, 0, 1]); face([[a, y0, -b], [-a, y0, -b], [-c, y1, -d], [c, y1, -d]], [0, 0, -1]);
    face([[a, y0, b], [a, y0, -b], [c, y1, -d], [c, y1, d]], [1, 0, 0]); face([[-a, y0, -b], [-a, y0, b], [-c, y1, d], [-c, y1, -d]], [-1, 0, 0]); face([[-c, y1, d], [c, y1, d], [c, y1, -d], [-c, y1, -d]], [0, 1, 0]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix);
    return this.put(g, new THREE.Matrix4());
  }
  /** One of a pair of legs that draw together toward the top, z0 out at the foot and z1 at the head. */
  leg(w: number, d: number, h: number, z0: number, z1: number): this {
    const a = Math.atan2(z1 - z0, h);
    return this.box(w, Math.hypot(h, z1 - z0), d, 0, h / 2, (z0 + z1) / 2, a);
  }
  /** Bands winding up a pole, `wide` tall and one every `every` metres. */
  spiral(r: (y: number) => number, y0: number, y1: number, wide: number, every: number, seg = 20, climb = every * 2): this {
    const p: number[] = [], n: number[] = [], ix: number[] = [], held = (y: number): number => Math.max(y0, Math.min(y1, y));
    for (let y = y0 - climb; y < y1; y += every) for (let j = 0; j <= seg; j++) {
      // two steps up in one turn, so that it meets the band above
      const a = (j / seg) * Math.PI * 2, u = Math.sin(a), v = Math.cos(a), lift = (climb * j) / seg, b = p.length / 3, l = held(y + lift), t = held(y + lift + wide);
      p.push(u * r(l), l, v * r(l), u * r(t), t, v * r(t)); n.push(u, 0, v, u, 0, v);
      if (j < seg) ix.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix);
    return this.put(g, new THREE.Matrix4());
  }
  /** The visor of a signal's lamp: a sleeve open at the foot and cut back toward it, seen from both sides. */
  visor(r: number, l: number, x: number, y: number, z: number, seg = 14, open = 0.72): this {
    const p: number[] = [], n: number[] = [], ix: number[] = [], most = Math.PI * open;
    for (const s of [1, -1]) for (let i = 0; i <= seg; i++) {
      const a = -most + (2 * most * i) / seg, u = Math.sin(a), v = Math.cos(a), R = s > 0 ? r : r - 0.005, long = l * (0.62 + 0.38 * v), b = p.length / 3;
      p.push(x + u * R, y + v * R, z, x + u * R, y + v * R, z + long); n.push(u * s, v * s, 0, u * s, v * s, 0);
      if (i < seg) { if (s > 0) ix.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); else ix.push(b, b + 2, b + 1, b + 2, b + 3, b + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix);
    return this.put(g, new THREE.Matrix4());
  }
  /** A shallow lens facing +z. */
  dome(r: number, deep: number, x: number, y: number, z: number, seg = 16): this {
    return this.put(new THREE.SphereGeometry(1, seg, 4, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.Matrix4().makeRotationX(Math.PI / 2).premultiply(new THREE.Matrix4().makeScale(r, r, deep)).setPosition(x, y, z));
  }
  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('paint', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('stuff', new THREE.Float32BufferAttribute(this.m, 3)); g.setIndex(this.i);
    return g;
  }
}

export const both = (make: (k: Kit, near: boolean) => void, near: number, far: number, mid: number, r: number): Prop => {
  const a = new Kit(10, true), b = new Kit(5, true);
  make(a, true); make(b, false);
  return { near: a.done(), far: b.done(), reach: [near, far], mid, r };
};
export const arc = (n: number, f: (t: number) => V3): V3[] => Array.from({ length: n + 1 }, (_, i) => f(i / n));

export const GALV = 0x8d9296;
const IRON = 0x1d2220, GREEN = 0x1f3a2d;

// ---------------------------------------------------------------------------------------------------------------- lamps

export interface LampShape extends Prop { /** where its light is */ light: V3; /** how strong, and its colour */ lumen: number; tone: V3 }
const WARM: V3 = [1, 0.62, 0.27], WHITE: V3 = [1, 0.85, 0.66]; // as a camera sees them that has set its white between them and the evening

/** American: a tapered steel pole with a long bent arm. At its end a flat drop-shaped head with a glass bowl, or since the change to diodes a thin slab. */
const cobra = (led: boolean) => (): LampShape => ({
  ...both((k, near) => {
    k.paint(GALV, 0.5, 0.6);
    if (near) {
      k.box(0.34, 0.03, 0.34, 0, 0.016, 0).turned([[0.15, 0.03], [0.15, 0.4], [0.112, 0.5]], 0, 0, 14).paint(0x5d6163, 0.5, 0.6); for (const x of [-0.13, 0.13]) for (const z of [-0.13, 0.13]) k.bar([[x, 0.03, z], [x, 0.08, z]], 0.013, 0.013, 6);
      k.paint(0x4b4f51, 0.6, 0.4).box(0.09, 0.16, 0.012, 0, 0.75, -0.105).paint(0xc9c7bc, 0.6).tile(0.04, 0.12, 0, 1.9, 0.103).paint(GALV, 0.5, 0.6);
    }
    k.bar([[0, 0, 0], [0, 4, 0], [0, 8.1, 0]], 0.105, 0.065, near ? 14 : 5);
    k.bar(near ? arc(10, (t) => [0, 8.0 + Math.sin(t * Math.PI * 0.5) * 0.95, -0.02 + (1 - Math.cos(t * Math.PI * 0.5)) * 0.9 + t * 1.3]) : [[0, 8, 0], [0, 8.8, 0.7], [0, 8.95, 2.2]], 0.05, 0.032, near ? 8 : 4);
    if (led) {
      k.paint(0x83888b, 0.5, 0.4).box(0.26, 0.055, 0.56, 0, 8.945, 2.5).box(0.12, 0.09, 0.24, 0, 8.96, 2.18);
      if (near) { for (let i = -4; i < 5; i++) k.box(0.008, 0.028, 0.34, i * 0.026, 8.985, 2.5); k.turned([[0.04, 8.97], [0.04, 9.05], [0, 9.06]], 0, 2.22, 8); }
      k.paint(0xf0eee6, 0.25, 0, GLOW.lamp).box(0.19, 0.01, 0.34, 0, 8.913, 2.55);
    } else {
      k.paint(0x9a9ea1, 0.45, 0.5).ball(0.16, 0.085, 0.4, 0, 8.93, 2.55, near ? 14 : 6);
      if (near) k.box(0.16, 0.05, 0.16, 0, 9.02, 2.42);
      k.paint(0xe8dcc0, 0.3, 0, GLOW.lamp).ball(0.125, 0.075, 0.24, 0, 8.885, 2.62, near ? 12 : 6, Math.PI / 2, Math.PI / 2);
    }
  }, 50, 350, 4.8, 5.4), light: [0, 8.75, 2.6], lumen: 1.15, tone: led ? WHITE : WARM,
});
/** Most of the world: a straight steel pole with a short arm that rises, and a long head on it. */
const bracket = (led: boolean) => (): LampShape => ({
  ...both((k, near) => {
    k.paint(0x868c8f, 0.5, 0.55);
    for (const [y0, y1, r] of near ? [[0, 1.5, 0.085], [1.5, 5, 0.065], [5, 7.9, 0.048]] : [[0, 7.9, 0.06]]) k.bar([[0, y0, 0], [0, y1, 0]], r, r, near ? 12 : 4);
    if (near) k.turned([[0.13, 0.002], [0.13, 0.03], [0.088, 0.07]], 0, 0, 12).paint(0x5b6164, 0.6, 0.4).box(0.085, 0.36, 0.012, 0, 0.8, -0.081).paint(0x868c8f, 0.5, 0.55);
    k.bar(near ? arc(6, (t) => [0, 7.8 + Math.sin(t * Math.PI * 0.5) * 0.42, t * t * 0.5 + t * 0.85]) : [[0, 7.8, 0], [0, 8.12, 0.55], [0, 8.22, 1.35]], 0.034, 0.028, near ? 8 : 3);
    k.paint(led ? 0x4c5255 : 0x9fa4a5, 0.45, 0.35);
    if (led) k.box(0.24, 0.05, 0.6, 0, 8.24, 1.62, -0.08); else k.loft([[8.2, 1.25, 0.05, 0.045], [8.225, 1.45, 0.105, 0.065], [8.25, 1.75, 0.125, 0.07], [8.25, 2.02, 0.08, 0.045]], near ? 12 : 6);
    k.paint(0xeae2cc, 0.3, 0, GLOW.lamp); if (led) k.box(0.17, 0.012, 0.36, 0, 8.215, 1.7, -0.08); else k.ball(0.1, 0.075, 0.22, 0, 8.205, 1.78, near ? 12 : 6, Math.PI / 2, Math.PI / 2);
  }, 50, 350, 4.3, 4.8), light: [0, 8.05, 1.75], lumen: 1, tone: led ? WHITE : WARM,
});

/** European: a slim cone of a pole with a flat bright head. */
const slim = (): LampShape => ({
  ...both((k, near) => {
    k.paint(0x6d7276, 0.45, 0.55).bar([[0, 0, 0], [0, 3.6, 0], [0, 7.4, 0]], 0.078, 0.04);
    if (near) k.turned([[0.13, 0], [0.13, 0.03], [0.085, 0.06]]).box(0.09, 0.34, 0.012, 0, 0.75, -0.074);
    k.bar([[0, 7.3, 0], [0, 7.46, 0.3], [0, 7.5, 0.7]], 0.032, 0.028, near ? 8 : 4);
    k.paint(0x3f4448, 0.4, 0.5).box(0.26, 0.055, 0.62, 0, 7.52, 0.95, -0.06);
    if (near) for (let i = -3; i < 4; i++) k.box(0.012, 0.03, 0.34, i * 0.03, 7.56, 0.9, -0.06);
    k.paint(0xf0eee6, 0.25, 0, GLOW.lamp).box(0.2, 0.012, 0.4, 0, 7.484, 1.0, -0.06);
  }, 50, 350, 4, 4.4), light: [0, 7.4, 1.0], lumen: 0.95, tone: WHITE,
});

/** For parks and old streets in America: a fluted iron post with a glass acorn. */
const acorn = (): LampShape => ({
  ...both((k, near) => {
    k.paint(IRON, 0.55, 0.3);
    if (near) k.turned([[0.23, 0], [0.23, 0.1], [0.19, 0.16], [0.17, 0.55], [0.13, 0.66], [0.1, 0.78], [0.075, 0.92], [0.062, 2.2], [0.05, 3.3], [0.085, 3.36], [0.05, 3.42], [0.11, 3.52], [0.16, 3.56]], 0, 0, 12);
    else k.turned([[0.2, 0], [0.16, 0.6], [0.07, 0.9], [0.05, 3.4], [0.15, 3.56]]);
    k.paint(0xf2ead8, 0.35, 0, GLOW.lamp).turned([[0.13, 3.56], [0.2, 3.72], [0.21, 3.86], [0.17, 4.04], [0.11, 4.16]], 0, 0, near ? 14 : 6);
    k.paint(IRON, 0.5, 0.3).turned([[0.125, 4.15], [0.1, 4.22], [0.03, 4.27], [0.02, 4.38], [0, 4.4]], 0, 0, near ? 10 : 4);
  }, 45, 300, 2.2, 2.6), light: [0, 3.88, 0], lumen: 0.5, tone: WARM,
});

/** Along American river walks and in parks: a white glass globe on a plain dark post, on a square foot of concrete. */
const globe = (): LampShape => ({
  ...both((k, near) => {
    k.paint(0xb9b3a7, 0.9, 0).box(0.44, 0.34, 0.44, 0, 0.17, 0);
    k.paint(IRON, 0.55, 0.3);
    if (near) k.turned([[0.16, 0.34], [0.16, 0.42], [0.12, 0.48], [0.105, 0.86], [0.075, 0.96], [0.06, 1.1], [0.055, 3.62], [0.085, 3.66], [0.06, 3.72], [0.12, 3.82], [0.125, 3.87]], 0, 0, 12);
    else k.turned([[0.15, 0.34], [0.07, 0.95], [0.055, 3.65], [0.12, 3.87]]);
    k.paint(0xf6f3ea, 0.25, 0, GLOW.lamp).turned([[0.1, 3.86], [0.17, 3.93], [0.215, 4.03], [0.23, 4.13], [0.215, 4.23], [0.16, 4.33], [0.08, 4.385], [0, 4.4]], 0, 0, near ? 18 : 8);
  }, 45, 300, 2.2, 2.6), light: [0, 4.13, 0], lumen: 0.5, tone: WARM,
});

/** Downtown Chicago and other American centres: a tall cast post, and on each end of its scrolled crosspiece a glass acorn. The crosspiece lies across the street. */
const twin = (): LampShape => ({
  ...both((k, near) => {
    const n = near ? 14 : 5;
    k.paint(0x17191a, 0.45, 0.3).turned(near ? [[0.27, 0], [0.27, 0.08], [0.235, 0.12], [0.22, 0.2], [0.2, 0.95], [0.225, 1.0], [0.225, 1.06], [0.15, 1.16], [0.125, 1.32], [0.105, 1.5], [0.095, 4.3], [0.13, 4.36], [0.13, 4.44], [0.085, 4.5], [0.08, 4.86], [0.1, 4.92], [0.05, 5.02], [0.06, 5.1], [0, 5.24]] : [[0.25, 0], [0.2, 0.95], [0.12, 1.2], [0.09, 4.4], [0.07, 4.9], [0, 5.2]], 0, 0, n);
    if (near) for (let i = 0; i < 10; i++) { const t = i * Math.PI / 5; k.bar([[Math.cos(t) * 0.118, 1.36, Math.sin(t) * 0.118], [Math.cos(t) * 0.094, 4.28, Math.sin(t) * 0.094]], 0.013, 0.01, 4); } // its flutes
    for (const z of [1, -1]) {
      k.paint(0x17191a, 0.45, 0.3).bar(near ? arc(12, (t): V3 => [0, 4.42 - Math.sin(t * Math.PI) * 0.1 + t * t * 0.2, z * (0.08 + t * 0.55)]) : [[0, 4.42, z * 0.08], [0, 4.42, z * 0.4], [0, 4.62, z * 0.63]], 0.034, 0.028, near ? 7 : 3);
      if (near) k.bar(arc(12, (t): V3 => { const q = t * Math.PI * 1.7, r = 0.11 * (1 - t * 0.55); return [0, 4.62 + Math.sin(q) * r, z * (0.24 + Math.cos(q) * r)]; }), 0.014, 0.009, 5);
      k.turned([[0.03, 4.58], [0.05, 4.62], [0.12, 4.72], [0.15, 4.78]], 0, z * 0.63, n);
      k.paint(0xf2ead8, 0.35, 0, GLOW.lamp).turned([[0.13, 4.78], [0.19, 4.93], [0.2, 5.06], [0.165, 5.24], [0.11, 5.36]], 0, z * 0.63, near ? 14 : 6);
      k.paint(0x17191a, 0.45, 0.3).turned([[0.125, 5.35], [0.1, 5.42], [0.03, 5.47], [0.02, 5.58], [0, 5.6]], 0, z * 0.63, near ? 10 : 4);
    }
  }, 50, 320, 2.8, 3), light: [0, 5.08, 0], lumen: 0.9, tone: WHITE,
});

/** American campuses since the sixties: a plain dark post with a wide shallow bowl of frosted glass on it, under a flat lid. */
const saucer = (): LampShape => ({
  ...both((k, near) => {
    k.paint(0x2b2622, 0.5, 0.35).bar([[0, 0, 0], [0, 3.72, 0]], 0.057, 0.057, near ? 16 : 5);
    if (near) k.turned([[0.13, 0], [0.13, 0.02], [0.07, 0.035]], 0, 0, 16).paint(0x1c1a18, 0.6, 0.3).box(0.055, 0.15, 0.01, 0, 0.55, -0.056);
    k.paint(0x231f1c, 0.5, 0.3).turned([[0.057, 3.62], [0.075, 3.66], [0.08, 3.78], [0.135, 3.82], [0.14, 3.88], [0.12, 3.885]], 0, 0, near ? 18 : 6);
    k.paint(0xe9dfc4, 0.42, 0, GLOW.lamp).turned([[0.13, 3.86], [0.33, 3.875], [0.4, 3.93], [0.405, 3.99], [0.385, 4.14]], 0, 0, near ? 28 : 9);
    k.paint(0x3a3633, 0.55, 0.3).turned([[0.395, 4.135], [0.4, 4.165], [0.3, 4.2], [0, 4.225]], 0, 0, near ? 28 : 9);
  }, 45, 300, 2.2, 2.6), light: [0, 4.0, 0], lumen: 0.55, tone: WARM,
});

// capitals in strokes on a field 1 wide and 1.4 high, for what a smith writes into a lamp's arm
const STROKES: Record<string, number[][]> = {
  A: [[0, 0, 0.5, 1.4, 1, 0], [0.2, 0.5, 0.8, 0.5]], B: [[0, 0, 0, 1.4, 0.7, 1.35, 0.8, 1.05, 0.6, 0.76, 0, 0.72], [0.6, 0.76, 1, 0.4, 0.75, 0.04, 0, 0]], C: [[1, 1.15, 0.6, 1.4, 0.15, 1.2, 0, 0.7, 0.15, 0.2, 0.6, 0, 1, 0.25]],
  D: [[0, 0, 0, 1.4, 0.6, 1.3, 1, 0.7, 0.6, 0.1, 0, 0]], E: [[1, 1.4, 0, 1.4, 0, 0, 1, 0], [0, 0.7, 0.7, 0.7]], F: [[1, 1.4, 0, 1.4, 0, 0], [0, 0.7, 0.7, 0.7]], G: [[1, 1.15, 0.6, 1.4, 0.15, 1.2, 0, 0.7, 0.15, 0.2, 0.6, 0, 1, 0.2, 1, 0.65, 0.6, 0.65]],
  H: [[0, 0, 0, 1.4], [1, 0, 1, 1.4], [0, 0.7, 1, 0.7]], I: [[0.5, 0, 0.5, 1.4], [0.22, 0, 0.78, 0], [0.22, 1.4, 0.78, 1.4]], J: [[0.8, 1.4, 0.8, 0.3, 0.5, 0, 0.15, 0.2]], K: [[0, 0, 0, 1.4], [1, 1.4, 0, 0.6], [0.3, 0.85, 1, 0]], L: [[0, 1.4, 0, 0, 1, 0]],
  M: [[0, 0, 0, 1.4, 0.5, 0.5, 1, 1.4, 1, 0]], N: [[0, 0, 0, 1.4, 1, 0, 1, 1.4]], O: [[0.5, 0, 0.1, 0.25, 0, 0.7, 0.1, 1.15, 0.5, 1.4, 0.9, 1.15, 1, 0.7, 0.9, 0.25, 0.5, 0]], P: [[0, 0, 0, 1.4, 0.8, 1.35, 1, 1.05, 0.8, 0.7, 0, 0.65]],
  Q: [[0.5, 0, 0.1, 0.25, 0, 0.7, 0.1, 1.15, 0.5, 1.4, 0.9, 1.15, 1, 0.7, 0.9, 0.25, 0.5, 0], [0.6, 0.35, 1, -0.1]], R: [[0, 0, 0, 1.4, 0.8, 1.35, 1, 1.05, 0.8, 0.7, 0, 0.65], [0.5, 0.67, 1, 0]], S: [[0.95, 1.2, 0.5, 1.4, 0.05, 1.1, 0.5, 0.72, 0.95, 0.35, 0.5, 0, 0.05, 0.2]],
  T: [[0, 1.4, 1, 1.4], [0.5, 1.4, 0.5, 0]], U: [[0.1, 1.4, 0.1, 0.35, 0.3, 0.05, 0.7, 0.05, 0.9, 0.35, 0.9, 1.4], [-0.1, 1.4, 0.3, 1.4], [0.7, 1.4, 1.1, 1.4]], V: [[0, 1.4, 0.5, 0, 1, 1.4]], W: [[0, 1.4, 0.25, 0, 0.5, 1, 0.75, 0, 1, 1.4]], X: [[0, 0, 1, 1.4], [0, 1.4, 1, 0]], Y: [[0, 1.4, 0.5, 0.7, 1, 1.4], [0.5, 0.7, 0.5, 0]], Z: [[0, 1.4, 1, 1.4, 0, 0, 1, 0]],
};
/** A cast post bent over like a shepherd's crook, scrollwork in the bend (with initials, if its owner has them there), and a glass bowl hung from it under a brim. */
export const crook = (colour = 0x1d2220, letters = '') => (): LampShape => ({
  ...both((k, near) => {
    const n = near ? 16 : 5, x = 0, R = 0.37, top = 5.27;
    k.paint(colour, 0.42, 0.25);
    if (near) {
      k.turned([[0.155, 0], [0.155, 0.05], [0.125, 0.09], [0.112, 0.14], [0.105, 1.02], [0.125, 1.05], [0.125, 1.1], [0.1, 1.14], [0.115, 1.2], [0.1, 1.27], [0.062, 1.36], [0.056, 3.2], [0.066, 3.22], [0.066, 3.27], [0.054, 3.3], [0.05, 4.42], [0.085, 4.5], [0.09, 4.56], [0.06, 4.62], [0.075, 4.7], [0.044, 4.76]], 0, 0, n);
      for (let i = 0; i < 12; i++) { const t = (i * Math.PI) / 6; k.bar([[Math.cos(t) * 0.112, 0.15, Math.sin(t) * 0.112], [Math.cos(t) * 0.104, 1.0, Math.sin(t) * 0.104]], 0.011, 0.01, 4); } // its flutes
      k.bar([[-0.18, 3.245, 0], [0.18, 3.245, 0]], 0.012, 0.012, 6); // where the ladder leans
    } else k.turned([[0.14, 0], [0.105, 0.15], [0.105, 1.2], [0.056, 1.36], [0.05, 4.4], [0.08, 4.56], [0.044, 4.76]], 0, 0, n);
    k.bar([[0, 4.7, 0], ...arc(near ? 18 : 5, (t): V3 => [0, top + Math.sin(t * Math.PI) * R, R - Math.cos(t * Math.PI) * R]), [0, 5.1, 2 * R]], 0.036, 0.03, near ? 10 : 4);
    if (near) {
      const curl = (y: number, z: number, r: number, from: number, turns: number): void => { k.bar(arc(16, (t) => { const q = from + t * turns * Math.PI * 2, s = r * (1 - t * 0.72); return [x, y + Math.sin(q) * s, z + Math.cos(q) * s]; }), 0.012, 0.008, 5); };
      k.bar(arc(14, (t) => [x, 5.2 - Math.sin(t * Math.PI) * 0.17 - t * 0.02, 0.05 + t * 0.62]), 0.013, 0.01, 5);
      curl(5.48, 0.3, 0.09, 0, 1.3); curl(5.46, 0.47, 0.075, Math.PI, -1.3); curl(5.06, 0.11, 0.065, Math.PI / 2, 1.25); curl(4.98, 0.24, 0.055, Math.PI, 1.25); curl(5.12, 0.62, 0.05, 0, -1.2);
      if (!letters) { curl(5.27, 0.24, 0.1, 0, 1.4); curl(5.27, 0.5, 0.1, Math.PI, -1.4); }
      const tall = 0.235, wide = 0.15, gap = 0.055, all = letters.length * wide + (letters.length - 1) * gap;
      [...letters].forEach((c, i) => { const z0 = R - all / 2 + i * (wide + gap); for (const s of STROKES[c] ?? []) k.bar(Array.from({ length: s.length / 2 }, (_, j): V3 => [x, 5.13 + (s[j * 2 + 1] / 1.4) * tall, z0 + s[j * 2] * wide]), 0.014, 0.014, 5); });
    }
    k.turned([[0.225, 4.905], [0.23, 4.92], [0.13, 4.965], [0.085, 5.01], [0.08, 5.06], [0.045, 5.1], [0.045, 5.14], [0, 5.15]], 0, 2 * R, near ? 22 : 7);
    k.paint(0xece4cd, 0.35, 0, GLOW.lamp).turned([[0, 4.655], [0.06, 4.665], [0.125, 4.73], [0.155, 4.82], [0.165, 4.905]], 0, 2 * R, near ? 20 : 7);
    k.paint(colour, 0.42, 0.25).turned([[0, 4.62], [0.028, 4.635], [0.03, 4.665]], 0, 2 * R, near ? 8 : 4);
  }, 45, 320, 3, 3.2), light: [0, 4.8, 0.74], lumen: 0.6, tone: WARM,
});

const lantern = (k: Kit, near: boolean, y: number, z: number, x0 = 0): void => {
  k.paint(IRON, 0.5, 0.35);
  if (near) for (const [x, w] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.bar([[x0 + x * 0.1, y, z + w * 0.1], [x0 + x * 0.165, y + 0.42, z + w * 0.165]], 0.011, 0.011, 4);
  k.turned([[0.03, y - 0.1], [0.15, y - 0.02], [0.15, y]], x0, z, 4, Math.PI / 4);
  k.turned([[0.26, y + 0.41], [0.25, y + 0.44], [0.12, y + 0.58], [0.05, y + 0.62], [0.05, y + 0.68], [0, y + 0.74]], x0, z, near ? 8 : 4, Math.PI / 4);
  k.paint(0xeee2c4, 0.25, 0, GLOW.lamp).turned([[0.125, y + 0.005], [0.215, y + 0.41]], x0, z, 4, Math.PI / 4);
};
/** For parks and old streets in Europe: a cast column with a four-sided lantern. */
const column = (): LampShape => ({
  ...both((k, near) => {
    k.paint(IRON, 0.5, 0.35).turned(near ? [[0.2, 0], [0.2, 0.12], [0.15, 0.18], [0.14, 0.6], [0.09, 0.72], [0.08, 0.95], [0.055, 1.05], [0.045, 3.0], [0.075, 3.04], [0.04, 3.1], [0.035, 3.32]] : [[0.18, 0], [0.13, 0.6], [0.05, 1], [0.035, 3.3]], 0, 0, near ? 12 : 5);
    if (near) k.bar([[-0.32, 3.0, 0], [0.32, 3.0, 0]], 0.014, 0.014, 6);
    lantern(k, near, 3.4, 0);
  }, 45, 300, 2, 2.4), light: [0, 3.6, 0], lumen: 0.5, tone: WARM,
});
/** For the great squares of Europe: a cast column on a stone foot, four scrolled arms and a lantern on each, one more on top. */
const candelabrum = (): LampShape => ({
  ...both((k, near) => {
    const n = near ? 16 : 6;
    k.paint(0xb9ae9b, 0.8, 0).turned([[0.62, 0], [0.62, 0.16], [0.5, 0.18], [0.5, 0.42], [0.42, 0.46]], 0, 0, 8, Math.PI / 8);
    k.paint(IRON, 0.5, 0.35).turned(near ? [[0.36, 0.46], [0.36, 0.56], [0.27, 0.64], [0.24, 1.15], [0.3, 1.24], [0.29, 1.32], [0.16, 1.44], [0.13, 1.7], [0.17, 1.78], [0.115, 1.86], [0.085, 3.9], [0.15, 3.98], [0.15, 4.06], [0.09, 4.16], [0.12, 4.5], [0.07, 4.72], [0.055, 5.15], [0.1, 5.2], [0.1, 5.24]] : [[0.36, 0.46], [0.25, 1.2], [0.13, 1.5], [0.085, 3.9], [0.12, 4.4], [0.06, 5.24]], 0, 0, n);
    if (near) for (let i = 0; i < 10; i++) { const t = i * Math.PI / 5; k.bar([[Math.cos(t) * 0.112, 1.9, Math.sin(t) * 0.112], [Math.cos(t) * 0.084, 3.88, Math.sin(t) * 0.084]], 0.013, 0.01, 4); } // its flutes
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      k.paint(IRON, 0.5, 0.35).bar(near ? arc(12, (t) => { const r = 0.08 + t * 0.92, y = 4.12 - Math.sin(t * Math.PI) * 0.3 + t * t * 0.12; return [x * r, y, z * r]; }) : [[x * 0.08, 4.12, z * 0.08], [x * 0.55, 3.86, z * 0.55], [x, 4.24, z]], 0.034, 0.022, near ? 7 : 3);
      if (near) k.bar(arc(12, (t) => { const q = t * Math.PI * 1.7, r = 0.16 * (1 - t * 0.55); return [x * (0.5 + Math.cos(q) * r), 4.12 + Math.sin(q) * r, z * (0.5 + Math.cos(q) * r)]; }), 0.016, 0.01, 5);
      lantern(k, near, 4.34, z, x);
    }
    lantern(k, near, 5.34, 0);
  }, 60, 400, 3, 3.4), light: [0, 4.9, 0], lumen: 1.1, tone: WARM,
});
/** On the wall of a street too narrow for posts. The wall is behind it, at z = 0. */
const wall = (): LampShape => ({
  ...both((k, near) => {
    k.paint(IRON, 0.5, 0.35);
    if (near) k.box(0.1, 0.5, 0.03, 0, 4.2, 0.015).bar(arc(8, (t) => [0, 4.05 + Math.sin(t * Math.PI) * 0.1 + t * 0.35, 0.03 + t * 0.62]), 0.015, 0.012, 6).ring(0.12, 0.009, 0, 4.12, 0.2, 10, Math.PI * 1.6, Math.PI / 2, 4);
    k.bar([[0, 4.4, 0], [0, 4.45, 0.68]], 0.018, 0.014, near ? 6 : 3);
    lantern(k, near, 3.72, 0.68);
  }, 40, 250, 4.1, 1), light: [0, 3.9, 0.68], lumen: 0.45, tone: WARM,
});
/** Hung over the middle of a street from a wire between the houses. */
const span = (): LampShape => ({
  ...both((k, near) => {
    k.paint(0x33383b, 0.5, 0.4).turned([[0.27, 5.72], [0.26, 5.78], [0.1, 5.9], [0.05, 6.0], [0.04, 6.1]], 0, 0, near ? 14 : 6);
    k.paint(0xeee2c4, 0.3, 0, GLOW.lamp).turned([[0, 5.64], [0.14, 5.66], [0.24, 5.73]], 0, 0, near ? 14 : 6);
  }, 40, 300, 5.8, 0.5), light: [0, 5.66, 0], lumen: 0.6, tone: WARM,
});
/** A small lamp on the arm of a utility pole, as in Japan. The pole is its own thing. */
const poled = (): LampShape => ({
  ...both((k, near) => {
    k.paint(0xb4b7b6, 0.5, 0.5).bar([[0, 5.1, 0.12], [0, 5.35, 0.5], [0, 5.42, 0.95]], 0.03, 0.026, near ? 6 : 3);
    k.paint(0xd9dbd8, 0.5, 0).box(0.17, 0.07, 0.52, 0, 5.45, 1.15);
    k.paint(0xf4f4ee, 0.3, 0, GLOW.lamp).box(0.14, 0.03, 0.46, 0, 5.405, 1.15);
  }, 40, 300, 5.3, 1.3), light: [0, 5.35, 1.15], lumen: 0.5, tone: WHITE,
});
export const LAMPS = { cobra: cobra(false), led: cobra(true), bracket: bracket(false), blade: bracket(true), slim, acorn, globe, twin, saucer, crook: crook(), column, candelabrum, wall, span, poled };
export type LampKind = keyof typeof LAMPS;

// ------------------------------------------------------------------------------------------------------------ the rest

export const hydrant = (cc: string, rc: string): Prop => {
  if (cc === 'US' || cc === 'CA') {
    const [body, cap] = rc === 'US-NY' ? [0x15171a, 0x8f9496] : rc === 'US-CA' ? [0xd9d8d0, 0xd9d8d0] : [[0xb3271d, 0xd8d6cf], [0xd0a014, 0xd0a014], [0xb3271d, 0xb3271d]][rc.charCodeAt(3) % 3 || 0];
    return both((k, near) => {
      if (!near) { k.paint(body, 0.55, 0.1).turned([[0.15, 0], [0.105, 0.07], [0.105, 0.46], [0.145, 0.50], [0.13, 0.55]], 0, 0, 7).paint(cap, 0.5, 0.2).turned([[0.13, 0.55], [0.10, 0.67], [0.04, 0.73], [0.028, 0.79], [0, 0.79]], 0, 0, 7).bar([[-0.20, 0.40, 0], [0.20, 0.40, 0]], 0.058, 0.058, 5).bar([[0, 0.36, 0.05], [0, 0.36, 0.20]], 0.075, 0.075, 5); return; }
      // cast iron, in the parts it is bolted together from: a foot with its flange, the barrel, a second flange, the bonnet with its ribs, and three mouths under caps with a nut in five sides
      const barrel = () => k.paint(body, 0.5, 0.08).made('iron'), other = () => k.paint(cap, 0.46, 0.12).made('iron'), ring = (n: number, r: number, f: (x: number, z: number, a: number) => void): void => { for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI * 2; f(Math.sin(a) * r, Math.cos(a) * r, a); } };
      barrel().turned([[0.118, 0], [0.116, 0.035], [0.160, 0.040], [0.163, 0.046], [0.163, 0.066], [0.158, 0.072], [0.124, 0.076], [0.110, 0.095], [0.104, 0.13], [0.104, 0.25], [0.108, 0.28], [0.122, 0.33], [0.124, 0.40], [0.116, 0.445], [0.120, 0.462], [0.152, 0.466], [0.155, 0.472], [0.155, 0.492], [0.150, 0.497]], 0, 0, 26);
      ring(8, 0.142, (x, z) => k.stub(0.0125, 0.0125, 0.016, x, 0.080, z, 'y', 6)); ring(8, 0.137, (x, z) => k.stub(0.0115, 0.0115, 0.075, x, 0.482, z, 'y', 6));
      other().turned([[0.150, 0.497], [0.153, 0.502], [0.153, 0.517], [0.147, 0.522], [0.128, 0.526], [0.126, 0.56], [0.118, 0.605], [0.098, 0.652], [0.068, 0.687], [0.046, 0.700], [0.044, 0.722], [0.050, 0.727], [0.050, 0.738], [0.030, 0.744], [0, 0.746]], 0, 0, 26);
      ring(8, 0, (_, __, a) => k.bar(arc(5, (t) => { const b = t * 1.18, r = 0.130 * Math.cos(b) + 0.004, y = 0.545 + 0.150 * Math.sin(b); return [Math.sin(a) * r, y, Math.cos(a) * r]; }), 0.0085, 0.006, 5));
      k.stub(0.025, 0.020, 0.05, 0, 0.768, 0, 'y', 5);
      const mouth = (way: 'x' | 'z', s: number, r: number, y: number, at: number): void => {
        const put = (r0: number, r1: number, l: number, d: number, seg: number): void => { if (way === 'x') k.stub(s > 0 ? r0 : r1, s > 0 ? r1 : r0, l, s * d, y, 0, 'x', seg); else k.stub(r0, r1, l, 0, y, d, 'z', seg); };
        barrel(); put(r * 0.92, r * 0.92, 0.07, at - 0.03, 18); put(r * 1.18, r * 1.18, 0.016, at + 0.002, 18);
        other(); put(r * 1.08, r * 1.05, 0.034, at + 0.026, 20); put(r * 1.05, r * 0.72, 0.012, at + 0.049, 20); put(0.021, 0.018, 0.030, at + 0.068, 5);
        for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.5, c = Math.cos(a) * r * 1.1, q = Math.sin(a) * r * 1.1; if (way === 'x') k.box(0.03, 0.02, 0.02, s * (at + 0.026), y + q, c); else k.box(0.02, 0.02, 0.03, c, y + q, at + 0.026); }
      };
      mouth('x', 1, 0.050, 0.385, 0.150); mouth('x', -1, 0.050, 0.385, 0.150); mouth('z', 1, 0.074, 0.365, 0.156);
      k.paint(0x6d7072, 0.45, 0.8).made('iron'); // the chains the caps hang on
      for (const s of [-1, 1]) k.bar(arc(7, (t) => [s * (0.185 - t * 0.085), 0.335 - Math.sin(t * Math.PI) * 0.095 - t * 0.02, 0.02 + t * 0.055]), 0.0045, 0.0045, 5);
      k.bar(arc(7, (t) => [0.03 + t * 0.03, 0.285 - Math.sin(t * Math.PI) * 0.09, 0.185 - t * 0.075]), 0.0045, 0.0045, 5);
    }, 24, 130, 0.4, 0.5);
  }
  // Japan's lie under a lid in the road; what one sees is the round red board above it on its pole
  if (cc === 'JP') return both((k, near) => {
    const n = near ? 20 : 8;
    k.paint(0xb9bcbb, 0.45, 0.5).bar([[0, 0, 0], [0, 3.0, 0]], 0.03, 0.03, near ? 8 : 4);
    k.paint(0xc4231f, 0.5).ball(0.29, 0.29, 0.008, 0, 2.72, 0.036, n).paint(0xf2f0ea, 0.5).ball(0.262, 0.262, 0.011, 0, 2.72, 0.036, n).paint(0xc4231f, 0.5).ball(0.232, 0.232, 0.014, 0, 2.72, 0.036, n);
  }, 45, 160, 1.6, 0.4);
  if (cc === 'GB' || cc === 'IE') return both((k) => { k.paint(0x9a9a92, 0.85).box(0.12, 0.75, 0.08, 0, 0.375, 0).paint(0xe0b512, 0.5).box(0.2, 0.26, 0.012, 0, 0.62, 0.046).paint(0x111111, 0.6).box(0.018, 0.13, 0.006, -0.04, 0.62, 0.054).box(0.018, 0.13, 0.006, 0.04, 0.62, 0.054).box(0.08, 0.018, 0.006, 0, 0.62, 0.054); }, 30, 80, 0.4, 0.5);
  const hue = cc === 'DE' || cc === 'AT' || cc === 'CH' ? 0x9d2b25 : 0xb0201b;
  return both((k, near) => {
    k.paint(hue, 0.5, 0.1).made('iron').turned([[0.13, 0], [0.13, 0.03], [0.085, 0.06], [0.08, 0.72], [0.1, 0.75], [0.1, 0.94], [0.05, 1.02], [0, 1.04]], 0, 0, near ? 14 : 6);
    k.paint(0xa9adae, 0.4, 0.7).bar([[-0.17, 0.78, 0], [0.17, 0.78, 0]], 0.042, 0.042, near ? 10 : 4);
    if (near) k.bar([[0, 0.55, 0.05], [0, 0.55, 0.16]], 0.055, 0.055).ball(0.055, 0.055, 0.015, 0, 0.55, 0.16).ball(0.015, 0.042, 0.042, 0.17, 0.78, 0).ball(0.015, 0.042, 0.042, -0.17, 0.78, 0);
  }, 35, 130, 0.5, 0.6);
};

export const bench = (cc: string): Prop => both((k, near) => {
  const wood = cc === 'US' ? 0x4d5a3c : 0x604a35, n = near ? 4 : 1;
  k.paint(wood, 0.8).made('boardX');
  for (let i = 0; i < n; i++) k.box(1.7, 0.035, near ? 0.09 : 0.42, 0, 0.45, near ? -0.15 + i * 0.11 : 0.02).box(1.7, near ? 0.09 : 0.36, 0.03, 0, near ? 0.56 + i * 0.105 : 0.72, -0.23 - (near ? i : 1.5) * 0.028, -0.22);
  k.paint(IRON, 0.5, 0.4);
  for (const x of near ? [-0.72, 0, 0.72] : [-0.72, 0.72]) k.box(0.05, 0.44, 0.045, x, 0.22, 0.17).box(0.05, 0.92, 0.045, x, 0.46, -0.25, -0.12).box(0.05, 0.035, 0.46, x, 0.42, -0.02);
  if (near) for (const x of [-0.8, 0.8]) k.box(0.045, 0.035, 0.44, x, 0.66, 0, 0.05).box(0.04, 0.22, 0.04, x, 0.55, 0.19);
}, 35, 150, 0.45, 1);

export const bin = (cc: string): Prop => {
  if (cc === 'US' || cc === 'CA') return both((k, near) => { // a wire basket
    k.paint(GREEN, 0.5, 0.3);
    if (near) for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); k.box(0.022, 0.86, 0.006, s * 0.27, 0.45, c * 0.27, 0, a, 0); }
    k.turned([[0.23, 0], [0.24, 0.04], [0.24, 0.1]], 0, 0, 14).turned([[0.285, 0.8], [0.305, 0.84], [0.3, 0.9], [0.27, 0.9]], 0, 0, 14);
    k.paint(0x24292a, 0.9).turned([[0, 0.12], [0.225, 0.12], [0.245, 0.84], [0.2, 0.8], [0, 0.72]], 0, 0, near ? 12 : 6);
  }, 35, 130, 0.45, 0.6);
  if (/^(FR|MA|TN|DZ|SN)$/.test(cc)) return both((k, near) => { // a clear bag hung in a ring, so that one sees what is in it
    k.paint(0x5d6a60, 0.45, 0.4).bar([[0, 0, -0.2], [0, 1.02, -0.2]], 0.03, 0.03, near ? 8 : 4).turned([[0.2, 0.86], [0.225, 0.87], [0.225, 0.92], [0.2, 0.93]], 0, 0, near ? 16 : 7);
    k.paint(0x8fae97, 0.3).turned([[0, 0.17], [0.13, 0.18], [0.19, 0.32], [0.2, 0.6], [0.205, 0.9]], 0, 0, near ? 13 : 6).paint(0x5f6358, 0.9).turned([[0.196, 0.34], [0.2, 0.5], [0, 0.55]], 0, 0, near ? 9 : 5);
  }, 35, 130, 0.45, 0.6);
  if (/^(DE|AT|CH|IT|PT|HR|SI|AR|UY|BR|CL|CO|PE|EC|BO|MX|PL|CZ|SK|HU|RO|BG|RS|TR|GR|IL)$/.test(cc)) return both((k, near) => { // a bucket on a post, in the town's color
    const hue = cc === 'DE' ? 0xc9641a : /^(BR|CO|MX|PE|EC|BO)$/.test(cc) ? 0x55606a : /^(IT|PT|HR|SI|GR)$/.test(cc) ? 0x2e4a3a : /^(PL|CZ|SK|HU|RO|BG|RS)$/.test(cc) ? 0x4a4d50 : /^(AR|UY|CL)$/.test(cc) ? 0x3b3f43 : 0x7a8184;
    k.paint(0x54595c, 0.45, 0.5).bar([[0, 0, -0.17], [0, 1.15, -0.17]], 0.028, 0.028, near ? 8 : 4);
    k.paint(hue, 0.55).turned([[0, 0.42], [0.14, 0.42], [0.185, 0.92], [0.195, 0.93], [0.17, 0.94], [0.16, 0.8], [0, 0.78]], 0, 0, near ? 14 : 6);
    if (near) k.box(0.05, 0.16, 0.05, 0, 0.62, -0.165).box(0.05, 0.05, 0.05, 0, 0.86, -0.165);
  }, 35, 130, 0.45, 0.6);
  if (/^(ES|NL|BE|DK|SE|NO|FI|LU|SG|HK|MO|CN|KR|TW|AU|NZ)$/.test(cc)) return both((k, near) => { // a box with a slot under its roof
    const hue = /^(AU|NZ)$/.test(cc) ? 0x2f4a3c : /^(CN|SG|HK|MO|TW)$/.test(cc) ? 0x8b9093 : cc === 'ES' ? 0x6f7577 : 0x3b4043;
    k.paint(hue, 0.42, 0.35).box(0.44, 0.8, 0.4, 0, 0.41, 0).box(0.44, 0.17, 0.05, 0, 0.9, -0.17).box(0.47, 0.05, 0.43, 0, 1.0, 0, 0.05).paint(0x101212, 0.9).box(0.36, 0.02, 0.32, 0, 0.822, 0);
    if (near) k.paint(hue, 0.42, 0.35).box(0.03, 0.17, 0.35, -0.2, 0.9, 0).box(0.03, 0.17, 0.35, 0.2, 0.9, 0).paint(0xc9cdc8, 0.5).box(0.16, 0.16, 0.004, 0, 0.55, 0.202);
  }, 35, 130, 0.5, 0.6);
  if (/^(EG|JO|LB|KE|UG|TZ|RW|GH|NG|IN|LK|ID|TH|MY|PH|VN|LA|KH|ZA)$/.test(cc)) return both((k, near) => { // an oil drum, painted once
    const hue = /^(IN|LK)$/.test(cc) ? 0x2f5f8a : /^(KE|UG|TZ|RW)$/.test(cc) ? 0x35613f : /^(ID|TH|MY|PH|VN|LA|KH)$/.test(cc) ? 0x2f6b56 : 0x5c6268;
    k.paint(hue, 0.7, 0.1).turned([[0.27, 0], [0.275, 0.02], [0.27, 0.05], [0.27, 0.27], [0.28, 0.285], [0.27, 0.3], [0.27, 0.55], [0.28, 0.565], [0.27, 0.58], [0.27, 0.83], [0.28, 0.85], [0.262, 0.85], [0.26, 0.6]], 0, 0, near ? 18 : 7).paint(0x2b2a27, 0.95).turned([[0.262, 0.62], [0, 0.66]], 0, 0, near ? 12 : 6);
  }, 35, 130, 0.5, 0.6);
  const hex = cc === 'GB' || cc === 'IE' ? 0x15181a : cc === 'FR' ? 0x4a6b52 : cc === 'DE' ? 0xc9641a : 0x3f4a47;
  return both((k, near) => {
    k.paint(hex, 0.5, 0.2).turned([[0.215, 0], [0.235, 0.05], [0.24, 0.74], [0.2, 0.78]], 0, 0, near ? 14 : 6).paint(0x0b0c0c, 0.9).box(0.3, 0.11, 0.38, 0, 0.84, 0);
    k.paint(hex, 0.5, 0.2).turned([[0.245, 0.9], [0.24, 0.96], [0.12, 1.04], [0, 1.06]], 0, 0, near ? 14 : 6);
    for (const x of [-0.2, 0.2]) k.box(0.05, 0.16, 0.08, x, 0.83, 0);
  }, 35, 130, 0.5, 0.6);
};

export const bollard = (cc: string): Prop => both((k, near) => {
  k.paint(cc === 'US' ? 0x3a3f41 : IRON, 0.5, 0.35).turned([[0.095, 0], [0.09, 0.05], [0.065, 0.09], [0.06, 0.72], [0.078, 0.74], [0.078, 0.79], [0.05, 0.8], [0.06, 0.86], [0.04, 0.93], [0, 0.95]], 0, 0, near ? 12 : 5);
  if (near) k.paint(0xdedede, 0.4).turned([[0.0625, 0.6], [0.0625, 0.67]], 0, 0, 12);
}, 30, 110, 0.45, 0.5);

/** Where a bus stops: a roof on four posts and a bench, open toward the road. The glass is drawn apart. */
export const shelter = (): Prop => both((k, near) => {
  const frame = () => k.paint(0x3a4043, 0.36, 0.6).made('paint');
  frame(); for (const x of [-1.85, 1.85]) for (const z of near ? [-0.6, 0.55] : [-0.6]) { k.box(0.07, 2.4, 0.07, x, 1.2, z); if (near) { k.box(0.17, 0.014, 0.17, x, 0.012, z); for (const [a, b] of [[-1, -1], [1, 1]]) k.stub(0.010, 0.010, 0.016, x + a * 0.062, 0.026, z + b * 0.062, 'y', 6); } }
  if (near) k.box(4.06, 0.012, 1.70, 0, 2.478, 0, 0.03).box(4.06, 0.105, 0.022, 0, 2.418, 0.85).box(4.06, 0.105, 0.022, 0, 2.462, -0.85).box(0.022, 0.105, 1.70, -2.02, 2.44, 0, 0.03).box(0.022, 0.105, 1.70, 2.02, 2.44, 0, 0.03).paint(0xb8bcba, 0.7).made('paint').box(4.0, 0.012, 1.66, 0, 2.400, 0, 0.03);
  else k.box(4.0, 0.09, 1.65, 0, 2.44, 0, 0.03);
  if (near) {
    frame().box(3.7, 0.05, 0.05, 0, 0.35, -0.6).box(3.7, 0.05, 0.05, 0, 2.2, -0.6).box(0.045, 1.9, 0.045, -0.6, 1.25, -0.6).box(0.045, 1.9, 0.045, 0.65, 1.25, -0.6);
    for (const x of [-1.2, 0.05, 1.3]) for (const y of [0.42, 2.12]) k.stub(0.017, 0.017, 0.022, x, y, -0.588, 'z', 10); // what holds the panes
    // the times, in their case, and a dotted band across the panes that says there is glass
    k.box(0.52, 0.74, 0.035, 0.03, 1.50, -0.575).paint(0xe6e5de, 0.35).made('clean').box(0.46, 0.68, 0.004, 0.03, 1.50, -0.556).paint(0x1f4f86, 0.4).made('clean').box(0.46, 0.09, 0.002, 0.03, 1.795, -0.553).paint(0x3a3b3d, 0.6).made('clean');
    for (let i = 0; i < 13; i++) for (let j = 0; j < 4; j++) if ((i * 7 + j * 3) % 5) k.box(0.062, 0.007, 0.001, -0.135 + j * 0.108, 1.71 - i * 0.040, -0.553);
    k.paint(0xd4d9d8, 0.5).made('clean'); for (let i = 0; i < 44; i++) k.box(0.022, 0.022, 0.001, -1.78 + i * 0.081, 1.42, -0.592);
  }
  // three boards to sit on
  k.paint(0x8a6a44, 0.72).made('boardX'); if (near) for (let i = 0; i < 3; i++) k.box(2.0, 0.034, 0.108, -0.55, 0.483, -0.44 + i * 0.120); else k.box(2.0, 0.05, 0.36, -0.55, 0.48, -0.32);
  frame().box(0.05, 0.46, 0.05, -1.35, 0.23, -0.32).box(0.05, 0.46, 0.05, 0.25, 0.23, -0.32); if (near) for (const x of [-1.35, 0.25]) k.box(0.05, 0.030, 0.34, x, 0.452, -0.32).box(0.14, 0.012, 0.14, x, 0.012, -0.32);
  // a poster behind glass, lit from behind when it is dark: a sun over hills, whatever it is for
  k.paint(0x202427, 0.36, 0.5).made('paint').box(0.14, 1.95, 1.15, 1.85, 1.22, -0.02);
  for (const s of near ? [-1, 1] : [-1]) {
    const X = 1.85 + s * 0.071, at = (hex: number, w: number, h: number, y: number, z: number, o = 0) => k.paint(hex, 0.22, 0, GLOW.lamp).box(0.004 + o * 0.002, h, w, X, y, z);
    at(0xd9e3df, 0.96, 1.65, 1.25, -0.02);
    if (near) { at(0xe08a3c, 0.96, 0.95, 1.60, -0.02, 1); k.paint(0xf4e3b4, 0.22, 0, GLOW.lamp).stub(0.21, 0.21, 0.010, X, 1.66, 0.10, 'x', 28); at(0x2f6f78, 0.96, 0.34, 1.08, -0.02, 3); at(0x1d4650, 0.96, 0.16, 0.99, -0.02, 4); at(0x1d2a33, 0.60, 0.050, 0.78, -0.16, 1); at(0x1d2a33, 0.42, 0.030, 0.70, -0.25, 1); at(0x1d2a33, 0.50, 0.018, 0.62, -0.21, 1); at(0x1d2a33, 0.46, 0.018, 0.585, -0.23, 1); }
  }
  k.paint(0xe8e6dc, 0.3, 0, GLOW.lamp).box(2.6, 0.02, 0.1, 0, 2.385, -0.1);
}, 40, 250, 1.3, 2.4);
export const shelterGlass = (): Prop => both((k) => { k.paint(0xa9bfc2, 0.06).box(3.6, 1.8, 0.01, 0, 1.25, -0.6).box(0.01, 1.8, 1.05, -1.85, 1.25, -0.03); }, 60, 200, 1.3, 2.2);
export const stopPole = (cc: string): Prop => both((k, near) => {
  k.paint(0x7f8487, 0.5, 0.6).bar([[0, 0, 0], [0, 1.4, 0], [0, 2.8, 0]], 0.032, 0.032, near ? 8 : 3);
  k.paint(cc === 'GB' ? 0xb31d22 : cc === 'DE' || cc === 'AT' ? 0xe0b81a : 0x1d4d86, 0.5).box(0.42, 0.42, 0.025, 0, 2.58, 0.04).paint(0xe8e8e4, 0.5).box(0.3, 0.42, 0.03, 0, 1.6, 0.045).box(0.26, 0.08, 0.03, 0, 2.6, 0.043);
}, 35, 130, 1.4, 1.5);

/** What a letter goes in. No names on any of them. */
export const letters = (cc: string): Prop => {
  if (cc === 'US') return both((k, near) => {
    const blue = 0x14386e, coat = () => k.paint(blue, 0.38, 0.06).made('paint');
    coat().box(0.52, 0.88, 0.5, 0, 0.60, 0).drum(0.25, 0.52, 1.04, near ? 22 : 8);
    k.made('iron'); for (const x of [-0.215, 0.215]) for (const z of [-0.205, 0.205]) k.box(0.055, 0.17, 0.055, x, 0.085, z); k.made('paint');
    if (!near) return;
    for (const x of [-0.264, 0.264]) k.bar([[x, 0.17, 0.252], [x, 1.04, 0.252], ...arc(12, (t): V3 => [x, 1.04 + Math.sin(t * Math.PI) * 0.252, Math.cos(t * Math.PI) * 0.252]), [x, 0.17, -0.252]], 0.0065, 0.0065, 6);
    for (const x of [-0.215, 0.215]) for (const z of [-0.205, 0.205]) k.box(0.085, 0.012, 0.085, x, 0.012, z);
    // the drawer one pulls down, its handle, the door the carrier opens, rivets down the sides, a white notice
    k.box(0.43, 0.20, 0.012, 0, 1.115, 0.243, -0.34).paint(0x050607, 0.95).made('clean').box(0.44, 0.008, 0.012, 0, 1.012, 0.2505); k.paint(0xa9aeb0, 0.35, 0.7).bar([[-0.10, 1.045, 0.262], [-0.10, 1.045, 0.288], [0.10, 1.045, 0.288], [0.10, 1.045, 0.262]], 0.007, 0.007, 7);
    k.paint(0x070b12, 0.9).made('clean').box(0.414, 0.434, 0.004, 0, 0.47, 0.2505); coat().box(0.402, 0.422, 0.012, 0, 0.47, 0.2525); k.paint(0xb9bdbe, 0.3, 0.8).stub(0.015, 0.014, 0.012, 0.16, 0.50, 0.262, 'z', 12); coat(); for (const s of [-1, 1]) for (let i = 0; i < 7; i++) k.ball(0.0055, 0.0055, 0.0055, s * 0.261, 0.22 + i * 0.125, 0.225, 6).ball(0.0055, 0.0055, 0.0055, s * 0.261, 0.22 + i * 0.125, -0.225, 6);
    k.paint(0xe2e4e2, 0.3).made('paint').box(0.27, 0.17, 0.004, 0, 0.835, 0.2515).paint(0x24407a, 0.5).made('clean').box(0.27, 0.030, 0.001, 0, 0.904, 0.2540).paint(0x2b2c2f, 0.6).made('clean'); for (let i = 0; i < 6; i++) k.box([0.20, 0.13, 0.18, 0.10, 0.19, 0.15][i], 0.006, 0.001, -(0.21 - [0.20, 0.13, 0.18, 0.10, 0.19, 0.15][i]) / 2, 0.872 - i * 0.021, 0.2540);
  }, 28, 150, 0.7, 0.8);
  if (cc === 'GB' || cc === 'IE') return both((k, near) => { // a pillar
    const hue = cc === 'GB' ? 0xa9100f : 0x1c5f35, red = () => k.paint(hue, 0.34, 0.04).made('iron'), black = () => k.paint(0x0d0e0f, 0.45, 0.05).made('iron');
    if (!near) { black().turned([[0.26, 0], [0.26, 0.2], [0.235, 0.24]], 0, 0, 9); red().turned([[0.23, 0.24], [0.225, 1.28], [0.275, 1.36], [0.28, 1.43], [0.25, 1.47], [0.14, 1.54], [0, 1.56]], 0, 0, 9); k.paint(0x08090a, 0.7).made('clean').bent(0.225, 0.02, -0.5, 0.5, 1.15, 1.185, 2).paint(0xe4e4de, 0.5).bent(0.225, 0.014, -0.32, 0.32, 0.9, 1.08, 2); return; }
    const R = 0.228;
    black().turned([[0.262, 0], [0.262, 0.165], [0.258, 0.176], [0.246, 0.184], [0.246, 0.205], [0.250, 0.212], [0.250, 0.226], [0.240, 0.236], [R, 0.240]], 0, 0, 40);
    red().turned([[R, 0.240], [R, 1.262], [0.236, 1.266], [0.240, 1.276], [0.236, 1.286], [0.234, 1.296], [0.242, 1.318], [0.262, 1.336], [0.279, 1.344], [0.281, 1.352], [0.281, 1.428], [0.285, 1.434], [0.285, 1.446], [0.276, 1.454], [0.258, 1.470], [0.215, 1.503], [0.150, 1.532], [0.075, 1.549], [0, 1.554]], 0, 0, 40);
    // the rim under its cap is cast in small upright beads all the way round; the door has its frame, hinges and lock
    for (let i = 0; i < 44; i++) { const a = (i / 44) * Math.PI * 2; k.box(0.0135, 0.056, 0.012, Math.sin(a) * 0.283, 1.390, Math.cos(a) * 0.283, 0, a, 0); }
    k.paint(0x1c0403, 0.9).made('clean').bent(R, 0.0014, -0.885, 0.885, 0.294, 1.058, 16); red();
    k.bent(R, 0.011, -0.86, 0.86, 0.300, 1.052, 16);
    for (const [a0, a1, y0, y1] of [[-0.86, -0.80, 0.300, 1.052], [0.80, 0.86, 0.300, 1.052], [-0.80, 0.80, 0.300, 0.314], [-0.80, 0.80, 1.038, 1.052]]) k.bent(R + 0.011, 0.005, a0, a1, y0, y1, a1 - a0 > 1 ? 16 : 1);
    for (const y of [0.42, 0.93]) { k.bar([0, 1].map((t): V3 => [Math.sin(-0.915) * (R + 0.010), y - 0.045 + t * 0.09, Math.cos(-0.915) * (R + 0.010)]), 0.0105, 0.0105, 8); k.bent(R, 0.013, -0.90, -0.72, y - 0.028, y + 0.028, 2); }
    k.paint(0x9b7a33, 0.35, 0.8).stub(0.017, 0.015, 0.012, Math.sin(0.70) * (R + 0.017), 0.70, Math.cos(0.70) * (R + 0.017), 'z', 12); black().box(0.004, 0.013, 0.004, Math.sin(0.70) * (R + 0.026), 0.70, Math.cos(0.70) * (R + 0.026), 0, 0.7, 0);
    // the mouth: a raised surround, the slot, and a lip over it that keeps the rain out
    k.paint(0x2a0504, 0.9).made('clean').bent(R, 0.0012, -0.615, 0.615, 1.086, 1.236, 12); red().bent(R, 0.013, -0.60, 0.60, 1.090, 1.232, 12); k.paint(0x030303, 0.95).made('clean').bent(R + 0.0132, 0.0012, -0.47, 0.47, 1.136, 1.178, 10);
    red().bent(R + 0.013, 0.021, -0.52, 0.52, 1.178, 1.192, 10).bent(R + 0.013, 0.010, -0.52, -0.47, 1.128, 1.178, 1).bent(R + 0.013, 0.010, 0.47, 0.52, 1.128, 1.178, 1).bent(R + 0.013, 0.010, -0.52, 0.52, 1.120, 1.134, 10);
    // the hours of collection, on white enamel in a frame, and a small tab beside them
    red().bent(R + 0.011, 0.008, -0.42, 0.42, 0.742, 1.008, 9); k.paint(0xe9e8e0, 0.22).made('paint').bent(R + 0.019, 0.0015, -0.37, 0.37, 0.756, 0.994, 9); k.paint(hue, 0.3).made('clean').bent(R + 0.0205, 0.0008, -0.37, 0.37, 0.952, 0.994, 9);
    k.paint(0x2a2a2c, 0.6).made('clean'); for (let i = 0; i < 9; i++) { const y = 0.930 - i * 0.0185, w = [0.60, 0.44, 0.52, 0.30, 0.58, 0.50, 0.34, 0.55, 0.25][i]; k.bent(R + 0.0205, 0.0006, -0.32, -0.32 + w * (i % 3 ? 0.62 : 1), y - 0.0035, y + 0.0035, 3); if (i % 3) k.bent(R + 0.0205, 0.0006, 0.16, 0.30, y - 0.0035, y + 0.0035, 1); }
    red(); // a wreath cast into the door, for the arms that are there
    k.bent(R + 0.011, 0.006, -0.05, 0.05, 0.560, 0.584, 1); for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2, x = Math.sin(a) * 0.052, y = 0.505 + Math.cos(a) * 0.052, b = x / R; k.ball(0.0085, 0.0085, 0.006, Math.sin(b) * (R + 0.012), y, Math.cos(b) * (R + 0.012), 6); }
  }, 26, 150, 0.8, 0.9);
  const hue = ({ JP: 0xc3201d, IT: 0xb8201d, CA: 0xb8201d, PT: 0xb8201d, PL: 0xb8201d, CZ: 0xdc8a14, RU: 0x1d4c94, CN: 0x1d6b43, KR: 0xc3201d, NL: 0xd9701a, BE: 0xb8201d, NO: 0xb8201d, DK: 0xb8201d } as Record<string, number>)[cc] ?? 0xe2ad12;
  return both((k, near) => { // a box on a post
    const coat = () => k.paint(hue, 0.36, 0.04).made('paint'), n = near ? 20 : 6;
    k.paint(0x5a6063, 0.5, 0.4).box(0.09, 0.75, 0.09, 0, 0.375, 0).box(0.32, 0.03, 0.28, 0, 0.015, 0);
    coat().box(0.44, 0.60, 0.34, 0, 1.01, 0).drum(0.17, 0.44, 1.31, n);
    if (!near) { k.paint(0x101112, 0.6).box(0.32, 0.035, 0.02, 0, 1.26, 0.166); return; }
    for (const [x, z] of [[-0.12, 0.1], [0.12, 0.1], [-0.12, -0.1], [0.12, -0.1]]) k.paint(0x5a6063, 0.5, 0.4).stub(0.011, 0.011, 0.012, x, 0.036, z, 'y', 6);
    // a rolled edge at each end, the lid over the slot, the door in its joint, a lock, and the times on white enamel
    coat(); for (const x of [-0.221, 0.221]) k.bar([[x, 0.71, 0.171], [x, 1.31, 0.171], ...arc(12, (t): V3 => [x, 1.31 + Math.sin(t * Math.PI) * 0.171, Math.cos(t * Math.PI) * 0.171]), [x, 0.71, -0.171]], 0.0075, 0.0075, 6);
    k.box(0.45, 0.014, 0.35, 0, 0.713, 0).paint(0x060606, 0.95).made('clean').box(0.35, 0.040, 0.008, 0, 1.262, 0.1705); coat().box(0.375, 0.012, 0.034, 0, 1.290, 0.182, 0.35).box(0.375, 0.010, 0.012, 0, 1.236, 0.174);
    k.paint(0x15130e, 0.9).made('clean').box(0.384, 0.434, 0.004, 0, 0.965, 0.1695); coat().box(0.374, 0.424, 0.010, 0, 0.965, 0.1715); for (const y of [0.82, 1.11]) k.bar([[-0.190, y - 0.03, 0.176], [-0.190, y + 0.03, 0.176]], 0.007, 0.007, 7);
    k.paint(0xa8acae, 0.3, 0.8).stub(0.013, 0.012, 0.010, 0.155, 0.965, 0.180, 'z', 12).paint(0xe9e8e0, 0.22).made('paint').box(0.200, 0.150, 0.004, -0.02, 1.075, 0.178); k.paint(0x2a2a2c, 0.6).made('clean'); for (let i = 0; i < 6; i++) k.box([0.15, 0.10, 0.13, 0.08, 0.14, 0.11][i], 0.006, 0.001, -0.02 - (0.16 - [0.15, 0.10, 0.13, 0.08, 0.14, 0.11][i]) / 2, 1.130 - i * 0.020, 0.1805);
    coat().ring(0.032, 0.0055, -0.02, 0.88, 0.179, 18).box(0.055, 0.010, 0.007, 0.025, 0.905, 0.179, 0, 0, 0.5);
  }, 28, 150, 0.8, 0.8);
};
/** Three hoops along the kerb. */
export const racks = (): Prop => both((k, near) => {
  k.paint(0x767c80, 0.4, 0.7);
  for (const x of [-0.9, 0, 0.9]) k.bar(near ? [[x, 0, -0.34], [x, 0.62, -0.34], ...arc(6, (t): V3 => [x, 0.66 + Math.sin(t * Math.PI) * 0.16, -0.34 + t * 0.68]), [x, 0.62, 0.34], [x, 0, 0.34]] : [[x, 0, -0.34], [x, 0.8, -0.2], [x, 0.8, 0.2], [x, 0, 0.34]], 0.024, 0.024, near ? 7 : 3);
}, 35, 120, 0.4, 1.1);
/**
 * Somebody's bicycle, along z. Its frame takes the instance's colour. `roadster`: upright, with a low curved tube to step over,
 * mudguards, a carrier and bars swept back, as they stand by the dozen in Holland and Flanders. The bars are of steel with black
 * grips: all black, wide and at one height, those of a row ran together from afar into a plank lying on it.
 */
const bicycles = (roadster: boolean) => (): Prop => both((k, near) => {
  const n = near ? 20 : 8, t = near ? 6 : 3;
  k.paint(0x101112, 0.8);
  for (const z of [-0.52, 0.52]) k.ring(0.332, 0.018, 0, 0.355, z, n, Math.PI * 2, Math.PI / 2, near ? 6 : 3);
  if (near) { k.paint(0x9a9fa2, 0.35, 0.7); for (const z of [-0.52, 0.52]) for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI; k.box(0.003, 0.66, 0.003, 0, 0.35, z, a, 0, 0); } }
  k.paint(0xffffff, 0.35, 0.2, GLOW.tint);
  const S: V3 = roadster ? [0, 0.74, -0.24] : [0, 0.78, -0.2], B: V3 = [0, 0.29, -0.08], H: V3 = [0, roadster ? 0.88 : 0.82, 0.34], R: V3 = [0, 0.35, -0.52], F: V3 = [0, 0.35, 0.52];
  for (const q of [[S, B], roadster ? [B, [0, 0.40, 0.13], [0, 0.58, 0.29], [0, 0.76, 0.36]] : [B, [0, 0.68, 0.37]], ...(roadster ? [] : [[S, H]]), [R, B], [R, S], [H, F]] as V3[][]) k.bar(q, 0.015, 0.015, t);
  const steel = (): Kit => k.paint(0xa9adb0, 0.35, 0.75), black = (): Kit => k.paint(0x141516, 0.7);
  if (roadster) {
    // guards over both wheels, the case round the chain, and a carrier
    black(); for (const z of [-0.52, 0.52]) k.bar(arc(near ? 9 : 4, (u): V3 => { const a = (z > 0 ? 0.35 : -0.05) + u * 2.2; return [0, 0.355 + Math.sin(a) * 0.375, z + Math.cos(a) * 0.375]; }), 0.017, 0.017, near ? 4 : 3);
    k.box(0.03, 0.085, 0.46, 0.05, 0.32, -0.29).box(0.13, 0.015, 0.34, 0, 0.765, -0.53);
    if (near) for (const x of [-0.055, 0.055]) k.bar([[x, 0.76, -0.62], [x * 0.9, 0.36, -0.53]], 0.005, 0.005, 3);
    k.paint(0x4a3020, 0.6).box(0.19, 0.05, 0.12, 0, 0.90, -0.34).box(0.11, 0.045, 0.08, 0, 0.90, -0.24).box(0.05, 0.04, 0.08, 0, 0.90, -0.16);
    steel().bar([S, [0, 0.88, -0.28]], 0.012, 0.012, 4).bar([H, [0, 1.07, 0.29]], 0.012, 0.012, 4).bar([[-0.265, 1.05, 0.06], [-0.24, 1.085, 0.18], [-0.13, 1.09, 0.29], [0.13, 1.09, 0.29], [0.24, 1.085, 0.18], [0.265, 1.05, 0.06]], 0.010, 0.010, near ? 5 : 3).box(0.05, 0.06, 0.05, 0, 0.90, 0.42);
    black(); for (const x of [-1, 1]) k.bar([[x * 0.268, 1.046, 0.05], [x * 0.275, 1.03, -0.05]], 0.016, 0.016, near ? 6 : 3);
  } else {
    black().box(0.145, 0.045, 0.10, 0, 0.93, -0.31).box(0.09, 0.04, 0.08, 0, 0.93, -0.22).box(0.045, 0.035, 0.09, 0, 0.93, -0.135);
    steel().bar([S, [0, 0.92, -0.24]], 0.012, 0.012, 4).bar([H, [0, 0.98, 0.31]], 0.012, 0.012, 4).bar([[-0.18, 0.995, 0.31], [0.18, 0.995, 0.31]], 0.011, 0.011, near ? 5 : 3);
    black(); for (const x of [-1, 1]) k.bar([[x * 0.18, 0.995, 0.31], [x * 0.275, 1.0, 0.27]], 0.016, 0.016, near ? 6 : 3);
  }
  if (near) black().bar([[-0.09, 0.29, -0.2], [-0.09, 0.29, 0.02]], 0.02, 0.02, 4).bar([[0.09, 0.29, -0.16], [0.09, 0.27, 0.0]], 0.02, 0.02, 4);
}, 30, 110, 0.5, 1);
export const bicycle = bicycles(false), roadster = bicycles(true);
