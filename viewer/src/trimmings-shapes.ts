// The shapes of what hangs on a facade, made in code, and the cut-out patterns of its rails, lace and washing.
// A shape is stretched to each place it is used in without its mouldings stretching too: every corner is an anchor, which
// is multiplied by the size asked for, and an offset in metres, which is not. x runs along the wall, y up, z out of it.
import * as THREE from 'three/webgpu';
import { distances } from './signs';

export type V3 = [number, number, number];

/** what a bit of surface does: 0 nothing, 1 lit at night, 2 takes the second colour (blossom), 3 dark whatever the colour, 4 bare metal */
export const GLOW = { none: 0, lamp: 1, bloom: 2, dark: 3, metal: 4 };

export class Shape {
  private p: number[] = []; private a: number[] = []; private n: number[] = []; private s: number[] = []; private i: number[] = [];
  private shade = 1; private glow = 0;
  look(shade: number, glow = 0): this { this.shade = shade; this.glow = glow; return this; }

  /** A flat face through its corners, anticlockwise from outside. Each corner is an anchor and an offset. */
  face(c: [V3, V3][], n?: V3): this {
    const at = c.map(([a, o]) => new THREE.Vector3(a[0] + o[0], a[1] + o[1], a[2] + o[2])), b = this.p.length / 3;
    const m = n ?? at[1].clone().sub(at[0]).cross(at[2].clone().sub(at[0])).normalize().toArray();
    for (const [a, o] of c) { this.a.push(...a); this.p.push(...o); this.n.push(...m); this.s.push(this.shade, this.glow); }
    for (let k = 2; k < c.length; k++) this.i.push(b, b + k - 1, b + k);
    return this;
  }
  /** A box between two corners, in anchors, moved by offsets. */
  box(l: V3, h: V3, lo: V3 = [0, 0, 0], ho: V3 = lo, back = true): this {
    const at = (x: number, y: number, z: number): [V3, V3] => [[x ? h[0] : l[0], y ? h[1] : l[1], z ? h[2] : l[2]], [x ? ho[0] : lo[0], y ? ho[1] : lo[1], z ? ho[2] : lo[2]]];
    this.face([at(0, 0, 1), at(1, 0, 1), at(1, 1, 1), at(0, 1, 1)], [0, 0, 1]).face([at(1, 0, 1), at(1, 0, 0), at(1, 1, 0), at(1, 1, 1)], [1, 0, 0]).face([at(0, 0, 0), at(0, 0, 1), at(0, 1, 1), at(0, 1, 0)], [-1, 0, 0]);
    this.face([at(0, 1, 1), at(1, 1, 1), at(1, 1, 0), at(0, 1, 0)], [0, 1, 0]).face([at(0, 0, 0), at(1, 0, 0), at(1, 0, 1), at(0, 0, 1)], [0, -1, 0]);
    return back ? this.face([at(1, 0, 0), at(0, 0, 0), at(0, 1, 0), at(1, 1, 0)], [0, 0, -1]) : this;
  }
  /** A box of fixed measure, standing on (x, y, z). */
  block(w: number, h: number, d: number, x: number, y: number, z: number): this {
    return this.box([0, 0, 0], [0, 0, 0], [x - w / 2, y, z], [x + w / 2, y + h, z + d]);
  }
  /** An outline of (out, up) shares, bottom to top, drawn along the wall in so many pieces, its ends closed. */
  moulding(line: [number, number][], pieces = 1): this {
    for (let k = 0; k + 1 < line.length; k++) {
      const [z0, y0] = line[k], [z1, y1] = line[k + 1];
      for (let j = 0; j < pieces; j++) {
        const u = j / pieces - 0.5, v = (j + 1) / pieces - 0.5, o: V3 = [0, 0, 0];
        this.face([[[u, y0, z0], o], [[v, y0, z0], o], [[v, y1, z1], o], [[u, y1, z1], o]]);
      }
    }
    for (const e of [-0.5, 0.5]) {
      const c = line.map(([z, y]): [V3, V3] => [[e, y, z], [0, 0, 0]]);
      this.face(e > 0 ? c.reverse() : c, [Math.sign(e), 0, 0]);
    }
    return this;
  }
  /** Turned on a lathe: radius (a share of the width), then height as an anchor and an offset. */
  turned(line: [number, number, number][], seg: number): this {
    const b = this.p.length / 3;
    line.forEach(([r, y, o], k) => {
      const [r0, y0, o0] = line[Math.max(0, k - 1)], [r1, y1, o1] = line[Math.min(line.length - 1, k + 1)];
      const dy = (y1 - y0) * 3 + o1 - o0, dr = (r1 - r0) * 0.1, l = Math.hypot(dy, dr) || 1;
      for (let j = 0; j <= seg; j++) {
        const t = (j / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
        this.a.push(c * r, y, s * r); this.p.push(0, o, 0); this.n.push((c * dy) / l, -dr / l, (s * dy) / l); this.s.push(this.shade, this.glow);
        if (k && j) { const q = b + k * (seg + 1) + j, w = q - seg - 1; this.i.push(w - 1, q - 1, q, w - 1, q, w); }
      }
    });
    return this;
  }
  /** A round bar through points, in metres. */
  bar(pts: V3[], r: number, seg = 5): this {
    const b = this.p.length / 3, t = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3(), q = pts.map((v) => new THREE.Vector3(...v));
    q.forEach((c, k) => {
      t.copy(q[Math.min(q.length - 1, k + 1)]).sub(q[Math.max(0, k - 1)]).normalize();
      u.set(1, 0, 0);
      if (Math.abs(t.x) > 0.9) u.set(0, 1, 0);
      u.addScaledVector(t, -u.dot(t)).normalize(); w.crossVectors(t, u);
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), n: V3 = [u.x * x + w.x * y, u.y * x + w.y * y, u.z * x + w.z * y];
        this.a.push(0, 0, 0); this.p.push(c.x + n[0] * r, c.y + n[1] * r, c.z + n[2] * r); this.n.push(...n); this.s.push(this.shade, this.glow);
        if (k && j) { const o = b + k * (seg + 1) + j, i = o - seg - 1; this.i.push(i - 1, i, o, i - 1, o, o - 1); }
      }
    });
    return this;
  }
  /** Rings of points round an axis that leans out of the wall, joined into a shell. */
  shell(rings: { r: number; at: V3 }[], ax: V3, seg: number): this {
    const n = new THREE.Vector3(...ax).normalize(), u = new THREE.Vector3(1, 0, 0), w = new THREE.Vector3().crossVectors(n, u), pt = (k: number, j: number): V3 => {
      const a = (j / seg) * Math.PI * 2, x = Math.cos(a) * rings[k].r, y = Math.sin(a) * rings[k].r, c = rings[k].at;
      return [c[0] + u.x * x + w.x * y, c[1] + u.y * x + w.y * y, c[2] + u.z * x + w.z * y];
    }, z: V3 = [0, 0, 0];
    for (let k = 0; k + 1 < rings.length; k++) for (let j = 0; j < seg; j++) {
      if (rings[k].r < 1e-4) this.face([[z, pt(k, j)], [z, pt(k + 1, j)], [z, pt(k + 1, j + 1)]]);
      else if (rings[k + 1].r < 1e-4) this.face([[z, pt(k, j)], [z, pt(k + 1, j)], [z, pt(k, j + 1)]]);
      else this.face([[z, pt(k, j)], [z, pt(k + 1, j)], [z, pt(k + 1, j + 1)], [z, pt(k, j + 1)]]);
    }
    return this;
  }

  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('anchor', new THREE.Float32BufferAttribute(this.a, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('stuff', new THREE.Float32BufferAttribute(this.s, 2));
    g.setIndex(this.i);
    return g;
  }
}

const L: V3 = [-0.5, 0, 0], H: V3 = [0.5, 1, 1];
/** Slabs, steps, posts and beams. */
export const box = (): THREE.BufferGeometry => new Shape().box(L, H).done();
/** The same against a wall: its back is never seen. */
export const ledge = (): THREE.BufferGeometry => new Shape().box(L, H, [0, 0, 0], [0, 0, 0], false).done();

const CORNICE: [number, number][] = [[0, 0], [0.32, 0.06], [0.40, 0.42], [0.86, 0.60], [1, 0.66], [1, 0.94], [0, 1]];
/** A moulded course: a hood over a window, the line between floors, the top of a shopfront. */
export const moulding = (): THREE.BufferGeometry => new Shape().moulding(CORNICE).done();
/** The same bent over an arched window. */
export const arch = (): THREE.BufferGeometry => new Shape().moulding([[0, 0], [0.62, 0.04], [0.68, 0.52], [1, 0.66], [1, 0.95], [0, 1]], 8).done();

/** A hood cut from one stone: low peak, square shoulders, and an ear hanging down at either end. */
export function peak(): THREE.BufferGeometry {
  const s = new Shape(), o: V3 = [0, 0, 0], ear = 0.15, drop = 0.24;
  const top = (z: number, x: number): [V3, V3] => [[x, x ? 0.6 : 1, z], o];
  s.face([[[-0.5, 0, 1], o], [[0.5, 0, 1], o], top(1, 0.5), top(1, 0), top(1, -0.5)], [0, 0, 1]);
  s.face([top(1, -0.5), top(1, 0), top(0, 0), top(0, -0.5)]).face([top(1, 0), top(1, 0.5), top(0, 0.5), top(0, 0)]);
  s.face([[[0.5, 0, 1], [0, -drop, 0]], [[0.5, 0, 0], [0, -drop, 0]], top(0, 0.5), top(1, 0.5)], [1, 0, 0]).face([[[-0.5, 0, 0], [0, -drop, 0]], [[-0.5, 0, 1], [0, -drop, 0]], top(1, -0.5), top(0, -0.5)], [-1, 0, 0]);
  s.box([-0.5, 0, 0], [0.5, 0, 1], [ear, 0, 0], [-ear, 0, 0], false);
  return s.box([-0.5, 0, 0], [-0.5, 0, 1], [0, -drop, 0], [ear, 0, 0], false).box([0.5, 0, 0], [0.5, 0, 1], [-ear, -drop, 0], [0, 0, 0], false).done();
}

/** A scrolled bracket, under a cornice, a hood or a balcony. */
export function bracket(): THREE.BufferGeometry {
  const line: [number, number][] = [[0, 0], [0.26, 0.03], [0.36, 0.16], [0.34, 0.34], [0.52, 0.55], [0.86, 0.66], [1, 0.80], [1, 1]];
  return new Shape().moulding(line).done();
}

/** A turned post or a slim iron column, foot and capital the same size however tall it is. */
export const post = (): THREE.BufferGeometry =>
  new Shape().turned([[1, 0, 0], [1, 0, 0.24], [0.72, 0, 0.30], [0.80, 0, 0.36], [0.62, 0, 0.44], [0.54, 1, -0.50], [0.76, 1, -0.45], [0.58, 1, -0.39], [0.70, 1, -0.25], [1.05, 1, -0.11], [1.05, 1, 0]], 8).done();
/** A pipe or a pole, straight up. */
export const pole = (): THREE.BufferGeometry => new Shape().turned([[1, 0, 0], [1, 1, 0]], 7).done();

/** An air conditioner in a window: its louvred back hangs out over the sill. */
export function windowUnit(): THREE.BufferGeometry {
  const s = new Shape(), w = 0.62, h = 0.40, d = 0.36;
  s.block(w, h, d, 0, 0.02, 0);
  // the coil behind a grille of thin fins, and vents down the sides
  s.look(1, GLOW.dark).face([[[0, 0, 0], [-w / 2 + 0.04, 0.06, d + 0.002]], [[0, 0, 0], [w / 2 - 0.04, 0.06, d + 0.002]], [[0, 0, 0], [w / 2 - 0.04, h - 0.02, d + 0.002]], [[0, 0, 0], [-w / 2 + 0.04, h - 0.02, d + 0.002]]]);
  s.look(0.42);
  for (let i = 0; i < 7; i++) { const y = 0.075 + i * 0.044; s.face([[[0, 0, 0], [-w / 2 + 0.04, y, d + 0.012]], [[0, 0, 0], [w / 2 - 0.04, y, d + 0.012]], [[0, 0, 0], [w / 2 - 0.04, y + 0.02, d + 0.004]], [[0, 0, 0], [-w / 2 + 0.04, y + 0.02, d + 0.004]]], [0, 0.35, 0.93]); }
  for (const e of [-1, 1]) for (let i = 0; i < 3; i++) {
    const x = (w / 2 + 0.002) * e, z = d - 0.05 - i * 0.05, c: [V3, V3][] = [[[0, 0, 0], [x, 0.12, z]], [[0, 0, 0], [x, 0.12, z - 0.025]], [[0, 0, 0], [x, h - 0.08, z - 0.025]], [[0, 0, 0], [x, h - 0.08, z]]];
    s.look(1, GLOW.dark).face(e > 0 ? c : c.reverse(), [e, 0, 0]);
  }
  // the boards that fill the window beside it, and the arm it rests on
  s.look(0.9).box([-0.5, 0, 0], [0.5, 0, 0], [0, 0.02, 0], [0, h * 0.96, 0.02], false);
  s.look(0.6, GLOW.metal).block(0.03, 0.03, d - 0.05, 0.2, -0.01, 0).block(0.03, 0.03, d - 0.05, -0.2, -0.01, 0);
  return s.done();
}

/** The outdoor half of a split unit: a box with a fan in it, on two arms. */
export function fanUnit(): THREE.BufferGeometry {
  const s = new Shape(), w = 0.80, h = 0.55, d = 0.28, z0 = 0.1, cx = -0.1, cy = h / 2 + 0.02, r = 0.21, o: V3 = [0, 0, 0];
  s.block(w, h, d, 0, 0.02, z0);
  const z = z0 + d, ring = (r0: number, r1: number, dz: number): void => {
    for (let j = 0; j < 14; j++) {
      const a = (j / 14) * Math.PI * 2, b = ((j + 1) / 14) * Math.PI * 2, at = (q: number, t: number): [V3, V3] => [o, [cx + Math.cos(t) * q, cy + Math.sin(t) * q, z + dz]];
      s.face(r0 ? [at(r0, a), at(r1, a), at(r1, b), at(r0, b)] : [at(0, 0), at(r1, a), at(r1, b)], [0, 0, 1]);
    }
  };
  s.look(1, GLOW.dark); ring(0, r, 0.002);
  s.look(0.75); ring(r * 0.93, r * 1.04, 0.012); ring(r * 0.60, r * 0.66, 0.012); ring(0, r * 0.26, 0.012);
  s.look(0.85).face([[o, [w / 2 - 0.15, 0.08, z + 0.004]], [o, [w / 2 - 0.05, 0.08, z + 0.004]], [o, [w / 2 - 0.05, h - 0.05, z + 0.004]], [o, [w / 2 - 0.15, h - 0.05, z + 0.004]]]);
  s.look(0.6, GLOW.metal).block(0.035, 0.035, z0 + d, -0.26, -0.015, 0).block(0.035, 0.035, z0 + d, 0.26, -0.015, 0).block(0.03, 0.3, 0.03, -0.26, -0.3, 0).block(0.03, 0.3, 0.03, 0.26, -0.3, 0);
  s.look(0.9).bar([[w / 2 - 0.02, 0.18, z0 + 0.1], [w / 2 + 0.07, 0.14, z0 + 0.08], [w / 2 + 0.08, 0.02, 0.05], [w / 2 + 0.08, -0.5, 0.025]], 0.018, 4);
  return s.done();
}

/** Cloth over a shopfront: falls from the wall to a bar, with a valance hanging from it and cheeks at the ends. */
export function awning(): THREE.BufferGeometry {
  const s = new Shape(), o: V3 = [0, 0, 0], v: V3 = [0, 0.22, 0];
  s.face([[[-0.5, 0, 1], v], [[0.5, 0, 1], v], [[0.5, 1, 0], o], [[-0.5, 1, 0], o]]);
  s.look(0.92).face([[[-0.5, 0, 1], o], [[0.5, 0, 1], o], [[0.5, 0, 1], v], [[-0.5, 0, 1], v]], [0, 0, 1]);
  s.look(0.85).face([[[-0.5, 0, 0], v], [[-0.5, 0, 1], v], [[-0.5, 1, 0], o]], [-1, 0, 0]).face([[[0.5, 0, 1], v], [[0.5, 0, 0], v], [[0.5, 1, 0], o]], [1, 0, 0]);
  return s.done();
}

/** A dish on a bent arm, looking up and out; on a roof it stands on a post. */
export function dish(post = 0): THREE.BufferGeometry {
  const s = new Shape(), ax = new THREE.Vector3(0.1, 0.55, 0.82).normalize(), c = new THREE.Vector3(0, 0.25, 0.32), rings = [0, 0.14, 0.26, 0.34], on = (d: number): V3 => c.clone().addScaledVector(ax, d).toArray() as V3;
  s.shell(rings.map((r) => ({ r, at: on(r * r * 0.75) })), ax.toArray() as V3, 14);
  s.look(0.6);
  s.shell(rings.map((r) => ({ r: r * 1.0, at: on(r * r * 0.75 - 0.012) })).reverse(), ax.toArray() as V3, 14);
  s.look(0.5, GLOW.metal).bar([[0, 0, 0], [0, 0, 0.2], [0, 0.24, 0.3]], 0.02, 5).bar([[0, 0.0, 0.42], [0.03, 0.12, 0.62], on(0.42)], 0.011, 4);
  if (post) s.look(0.7, GLOW.metal).bar([[0, 0, 0], [0, -post, 0]], 0.03, 6);
  s.look(0.9).shell([{ r: 0, at: on(0.46) }, { r: 0.035, at: on(0.46) }, { r: 0.03, at: on(0.38) }, { r: 0, at: on(0.38) }].reverse(), ax.toArray() as V3, 6);
  return s.done();
}

/** A lantern beside a door. */
export function lantern(): THREE.BufferGeometry {
  const s = new Shape(), up: V3 = [0, 1, 0], at = (y: number): V3 => [0, y, 0.17];
  s.look(1).block(0.09, 0.2, 0.02, 0, -0.1, 0).bar([[0, 0.02, 0.01], [0, 0.13, 0.07], [0, 0.18, 0.13], [0, 0.17, 0.17]], 0.011, 5);
  s.shell([{ r: 0.012, at: at(0.17) }, { r: 0.03, at: at(0.13) }, { r: 0.095, at: at(0.08) }, { r: 0.075, at: at(0.075) }].reverse(), up, 6);
  s.look(1, GLOW.lamp).shell([{ r: 0.045, at: at(-0.13) }, { r: 0.072, at: at(0.075) }], up, 6);
  s.look(1).shell([{ r: 0, at: at(-0.17) }, { r: 0.05, at: at(-0.13) }], up, 6);
  return s.done();
}
/** A lamp on a swan's neck, leaning over a sign. */
export function swanNeck(): THREE.BufferGeometry {
  const s = new Shape(), ax = new THREE.Vector3(0, 0.86, 0.5).normalize(), c = new THREE.Vector3(0, 0.02, 0.52), at = (d: number): V3 => c.clone().addScaledVector(ax, d).toArray() as V3;
  s.look(1).block(0.07, 0.07, 0.02, 0, -0.035, 0).bar([[0, 0, 0.01], [0, 0.12, 0.10], [0, 0.23, 0.26], [0, 0.25, 0.44], at(0.13)], 0.012, 5);
  s.shell([{ r: 0.13, at: at(-0.02) }, { r: 0.10, at: at(0.05) }, { r: 0.035, at: at(0.09) }, { r: 0.02, at: at(0.14) }], ax.toArray() as V3, 9);
  s.look(1, GLOW.lamp).shell([{ r: 0, at: at(-0.01) }, { r: 0.12, at: at(-0.01) }], ax.toArray() as V3, 9);
  return s.done();
}

/** Leaves and a few blossoms round a dark heart, filling the space they are given. */
export function leaves(): THREE.BufferGeometry {
  const s = new Shape(), r = (i: number, k: number): number => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); }, o: V3 = [0, 0, 0];
  const heart = (i: number, j: number): [V3, V3] => { const a = (i / 7) * Math.PI * 2, e = -0.9 + (j / 3) * 2.4, c = Math.cos(e) * 0.37; return [[Math.cos(a) * c, 0.45 + Math.sin(e) * 0.36, 0.5 - Math.sin(a) * c], o]; };
  s.look(0.32);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 7; i++) s.face([heart(i, j), heart(i + 1, j), heart(i + 1, j + 1), heart(i, j + 1)]);
  for (let i = 0; i < 150; i++) {
    const a = r(i, 4) * 6.283, up = r(i, 2) * 1.5 - 0.5, c = Math.sqrt(Math.max(0, 1 - up * up)), q = 0.34 + r(i, 3) * 0.16, d = new THREE.Vector3(Math.sin(a) * c, up, Math.cos(a) * c), bloom = i % 9 === 0, l = bloom ? 0.026 : 0.034 + r(i, 6) * 0.032, w = bloom ? 0.026 : l * 0.46;
    const f = d.clone().add(new THREE.Vector3(r(i, 7) - 0.5, r(i, 8) * 0.9 - 0.2, r(i, 9) - 0.5)).normalize(), t = new THREE.Vector3().crossVectors(f, d).normalize(), k: V3 = [d.x * q, 0.46 + d.y * q, 0.5 + d.z * q];
    const at = (u: number, v: number): [V3, V3] => [k, [f.x * u + t.x * v, f.y * u + t.y * v, f.z * u + t.z * v]], n = d.clone().multiplyScalar(0.9).add(new THREE.Vector3(r(i, 10) - 0.5, r(i, 11), r(i, 12) - 0.5).multiplyScalar(0.7)).normalize().toArray() as V3;
    s.look(0.6 + r(i, 13) * 0.55 * (0.7 + up * 0.4), bloom ? GLOW.bloom : 0);
    if (bloom) { s.face([at(-l, 0), at(0, w), at(l, 0), at(0, -w)], n); continue; }
    // a leaf: folded along its rib, widest near the stalk, its tip hanging
    const rib = (u: number, sag: number): [V3, V3] => { const [o0, e] = at(u, 0); return [o0, [e[0] - n[0] * sag, e[1] - n[1] * sag, e[2] - n[2] * sag]]; };
    for (const v of [1, -1]) {
      const m = t.clone().multiplyScalar(-0.35 * v).add(new THREE.Vector3(...n)).normalize().toArray() as V3, wide = at(-l * 0.25, w * v), mid = rib(l * 0.3, w * 0.35);
      for (const half of [[rib(-l, 0), wide, mid], [wide, rib(l, w * 0.9), mid]]) s.face(v > 0 ? half : half.reverse(), m);
    }
  }
  return s.done();
}

/** One flat face, for rails, lace and washing; `about` puts its foot at the middle instead of at the bottom. */
export function sheet(): THREE.BufferGeometry {
  const o: V3 = [0, 0, 0], s = new Shape(), K = 4;
  for (let i = 0; i < K; i++) s.face([[[i / K - 0.5, 0, 0], o], [[(i + 1) / K - 0.5, 0, 0], o], [[(i + 1) / K - 0.5, 1, 0], o], [[i / K - 0.5, 1, 0], o]], [0, 0, 1]);
  return s.done();
}
/** A sign board: writing on its face, and on its back for one that stands out from the wall. */
export const board = box;

// ------------------------------------------------------------------------------------------------------------- patterns

/** The cut-out patterns, and the metres of rail one picture of each covers. The numbers are layers of `patterns()`. */
export const CUT = { bars: 0, scroll: 1, turned: 2, boards: 3, spindles: 4, lace: 5, grating: 6, ladder: 7, glass: 8, filigree: 9, cross: 10, shirt: 11, trousers: 12, towel: 13, solid: 14 } as const;
export const TILE: [number, number][] = [[0.88, 1], [0.66, 0.95], [0.72, 0.8], [0.64, 0.95], [0.72, 0.95], [2, 0.9], [0.4, 0.4], [0.45, 0.3], [1.2, 1], [0.7, 0.95], [0.9, 0.95], [0.7, 0.75], [0.5, 0.95], [0.7, 0.9], [1, 1]];

type G = OffscreenCanvasRenderingContext2D;
const N = 256, EDGE = 32;

function draw(g: G, k: number): void {
  const [W, Hh] = TILE[k], bar = (x: number, y: number, w: number, h: number): void => g.fillRect(x, y, w, h);
  const hole = (f: () => void): void => { g.globalCompositeOperation = 'destination-out'; f(); g.globalCompositeOperation = 'source-over'; };
  const disc = (x: number, y: number, r: number): void => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }, ring = (x: number, y: number, r: number, w: number): void => { g.lineWidth = w; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); };
  const curl = (x: number, y: number, r: number, from: number, way: number, w = 0.014): void => { g.lineWidth = w; g.beginPath(); for (let i = 0; i <= 40; i++) { const t = i / 40, a = from + way * t * 8.2, q = r * (1 - t * 0.78); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.stroke(); };
  g.lineCap = 'round';
  switch (k) {
    case CUT.bars:
      for (let i = 0; i < 8; i++) bar(0.055 + i * 0.11 - 0.009, 0, 0.018, Hh);
      bar(0, 0.08, W, 0.03); bar(0, 0.96, W, 0.04);
      break;
    case CUT.scroll:
      for (let i = 0; i < 2; i++) {
        const x = 0.165 + i * 0.33, s = i ? -1 : 1;
        bar(i * 0.33 - 0.008, 0, 0.016, Hh);
        curl(x + 0.02 * s, 0.70, 0.115, -1.2 * s, s * 0.95); curl(x - 0.02 * s, 0.30, 0.115, 1.9 * s, s * 0.95);
        g.lineWidth = 0.015; g.beginPath(); g.moveTo(x + 0.11, 0.62); g.bezierCurveTo(x + 0.02, 0.52, x - 0.02, 0.48, x - 0.11, 0.38); g.moveTo(x - 0.11, 0.62); g.bezierCurveTo(x - 0.02, 0.52, x + 0.02, 0.48, x + 0.11, 0.38); g.stroke();
        disc(x, 0.5, 0.032);
      }
      bar(0, 0.05, W, 0.03); bar(0, 0.13, W, 0.014); bar(0, 0.845, W, 0.014); bar(0, 0.91, W, 0.04);
      for (let i = 0; i < 8; i++) ring(0.0412 + i * 0.0825, 0.885, 0.022, 0.009);
      break;
    case CUT.turned:
      for (let i = 0; i < 4; i++) {
        const x = 0.09 + i * 0.18, half: [number, number][] = [[0.05, 0.06], [0.05, 0.12], [0.022, 0.15], [0.036, 0.19], [0.055, 0.27], [0.052, 0.34], [0.026, 0.48], [0.022, 0.55], [0.038, 0.58], [0.024, 0.61], [0.05, 0.65], [0.05, 0.72]];
        g.beginPath(); half.forEach(([r, y]) => g.lineTo(x + r, y)); [...half].reverse().forEach(([r, y]) => g.lineTo(x - r, y)); g.fill();
      }
      bar(0, 0, W, 0.07); bar(0, 0.71, W, 0.09);
      break;
    case CUT.boards:
      bar(0, 0, W, Hh);
      hole(() => {
        for (let i = 0; i < 4; i++) {
          const x = i * 0.16;
          bar(x - 0.004, 0.06, 0.008, 0.83);
          for (const y of [0.3, 0.66]) { g.beginPath(); g.ellipse(x, y, 0.026, 0.07, 0, 0, 7); g.fill(); }
          const c = x + 0.08;
          disc(c - 0.018, 0.505, 0.021); disc(c + 0.018, 0.505, 0.021); g.beginPath(); g.moveTo(c - 0.037, 0.495); g.lineTo(c + 0.037, 0.495); g.lineTo(c, 0.44); g.fill();
          disc(c, 0.80, 0.014); disc(c, 0.17, 0.014);
        }
      });
      break;
    case CUT.spindles: // two tiers, as on the balconies of the Caucasus
      bar(0, 0, W, 0.06); bar(0, 0.655, W, 0.035); bar(0, 0.89, W, 0.06);
      for (let i = 0; i < 6; i++) {
        const x = 0.06 + i * 0.12, half: [number, number][] = [[0.021, 0.05], [0.021, 0.11], [0.011, 0.14], [0.02, 0.24], [0.022, 0.32], [0.012, 0.36], [0.02, 0.385], [0.012, 0.41], [0.022, 0.46], [0.019, 0.55], [0.011, 0.61], [0.021, 0.64], [0.021, 0.67]];
        g.beginPath(); half.forEach(([r, y]) => g.lineTo(x + r, y)); [...half].reverse().forEach(([r, y]) => g.lineTo(x - r, y)); g.fill();
      }
      for (let i = 0; i < 3; i++) {
        const x = 0.12 + i * 0.24;
        ring(x, 0.79, 0.072, 0.02); disc(x, 0.79, 0.024);
        g.lineWidth = 0.016; for (const e of [-1, 1]) { g.beginPath(); g.moveTo(x + 0.05 * e, 0.84); g.lineTo(x + 0.12 * e, 0.89); g.moveTo(x + 0.05 * e, 0.74); g.lineTo(x + 0.12 * e, 0.69); g.stroke(); }
      }
      break;
    case CUT.lace: { // one arch between two posts, sawn out of boards
      const edge = (t: number): number => { const x = Math.abs(t - 0.5) * 2; return 0.62 - 0.56 * x ** 3.4; };
      g.beginPath(); g.moveTo(0, Hh); g.lineTo(W, Hh); g.lineTo(W, 0.05);
      for (let i = 60; i >= 0; i--) g.lineTo((i / 60) * W, edge(i / 60));
      g.fill();
      for (let i = 1; i < 26; i++) disc((i / 26) * W, edge(i / 26) + 0.012, 0.03); // a scalloped edge
      hole(() => {
        for (let i = 1; i < 26; i++) disc((i / 26) * W, edge(i / 26) + 0.012, 0.012);
        for (let i = 0; i < 16; i++) { const x = ((i + 0.5) / 16) * W; g.beginPath(); g.ellipse(x, 0.755, 0.026, 0.05, 0, 0, 7); g.fill(); disc(x + W / 32, 0.755, 0.013); }
        for (const e of [0, 1]) {
          const X = (u: number): number => (e ? W - u : u);
          for (const [x, y, r] of [[0.10, 0.56, 0.05], [0.24, 0.60, 0.04], [0.09, 0.42, 0.035], [0.37, 0.64, 0.028], [0.19, 0.49, 0.026], [0.07, 0.30, 0.022], [0.49, 0.655, 0.02]]) disc(X(x), y, r);
        }
      });
      bar(0, 0.84, W, 0.06);
      break;
    }
    case CUT.grating:
      for (let i = 0; i < 5; i++) bar(0, i * 0.08 + 0.022, W, 0.036);
      bar(0.19, 0, 0.02, Hh);
      break;
    case CUT.ladder:
      bar(0, 0, 0.035, Hh); bar(W - 0.035, 0, 0.035, Hh); bar(0, 0.14, W, 0.022);
      break;
    case CUT.glass:
      bar(0, 0, 0.022, Hh); bar(W - 0.022, 0, 0.022, Hh); bar(0, 0.955, W, 0.045); bar(0, 0, W, 0.05);
      break;
    case CUT.filigree:
      for (let i = 0; i < 2; i++) {
        const x = 0.175 + i * 0.35;
        for (const [y, s] of [[0.27, 1], [0.66, -1]] as const) for (const e of [-1, 1]) { curl(x + 0.08 * e, y, 0.085, s > 0 ? 1.57 : -1.57, e * s, 0.017); disc(x + 0.08 * e, y, 0.02); }
        ring(x, 0.465, 0.05, 0.016); disc(x, 0.465, 0.02); g.lineWidth = 0.017;
        g.beginPath(); g.moveTo(x, 0.1); g.lineTo(x, 0.41); g.moveTo(x, 0.52); g.lineTo(x, 0.86); g.moveTo(x - 0.175, 0.465); g.lineTo(x - 0.05, 0.465); g.moveTo(x + 0.05, 0.465); g.lineTo(x + 0.175, 0.465); g.stroke();
        bar(i * 0.35 - 0.008, 0, 0.016, Hh);
      }
      bar(0, 0.05, W, 0.035); bar(0, 0.855, W, 0.02); bar(0, 0.91, W, 0.04);
      break;
    case CUT.cross:
      g.lineCap = 'butt'; g.lineWidth = 0.045;
      for (let i = 0; i < 2; i++) { const x = i * 0.45; g.beginPath(); g.moveTo(x, 0.09); g.lineTo(x + 0.45, 0.86); g.moveTo(x, 0.86); g.lineTo(x + 0.45, 0.09); g.stroke(); bar(x - 0.0275, 0, 0.055, Hh); }
      bar(0, 0.02, W, 0.07); bar(0, 0.86, W, 0.09);
      break;
    case CUT.shirt:
      g.beginPath(); for (const [x, y] of [[0.2, 0.02], [0.5, 0.02], [0.51, 0.5], [0.60, 0.38], [0.68, 0.44], [0.55, 0.70], [0.43, 0.74], [0.35, 0.70], [0.27, 0.74], [0.15, 0.70], [0.02, 0.44], [0.10, 0.38], [0.19, 0.5]]) g.lineTo(x, y); g.fill();
      break;
    case CUT.trousers:
      g.beginPath(); for (const [x, y] of [[0.06, 0.02], [0.21, 0.02], [0.25, 0.62], [0.29, 0.02], [0.44, 0.02], [0.43, 0.94], [0.07, 0.94]]) g.lineTo(x, y); g.fill();
      break;
    default:
      bar(k === CUT.towel ? 0.02 : -1, k === CUT.towel ? 0.03 : -1, k === CUT.towel ? W - 0.04 : 3, k === CUT.towel ? 0.9 : 3);
  }
}

/** All of them, a layer each: how far a point lies inside the pattern in red, and how much of a wider patch it fills in green. */
export function patterns(): THREE.DataArrayTexture {
  const M = N + EDGE * 2, cv = new OffscreenCanvas(M, M), g = cv.getContext('2d', { willReadFrequently: true })!, out = new Uint8Array(N * N * 2 * TILE.length);
  TILE.forEach(([w, h], k) => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, M, M);
    const once = k === CUT.lace || k >= CUT.shirt;
    // drawn over its own edges, so that it meets itself when it repeats
    for (const i of once ? [0] : [-1, 0, 1]) for (const j of k === CUT.grating || k === CUT.ladder ? [-1, 0, 1] : [0]) {
      g.setTransform(N / w, 0, 0, -N / h, EDGE + i * N, EDGE + N + j * N);
      g.save();
      g.beginPath(); g.rect(once ? -0.2 : 0, -0.2, once ? w + 0.4 : w, h + 0.4); g.clip();
      g.fillStyle = g.strokeStyle = '#000';
      draw(g, k);
      g.restore();
    }
    const a = g.getImageData(0, 0, M, M).data, d = distances(a, M, M, 8);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const s = (y + EDGE) * M + x + EDGE, t = (k * N * N + (N - 1 - y) * N + x) * 2;
      out[t] = d[s]; out[t + 1] = a[s * 4 + 3];
    }
  });
  const t = new THREE.DataArrayTexture(out, N, N, TILE.length);
  t.format = THREE.RGFormat;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
