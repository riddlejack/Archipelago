// The shapes of what stands on a pavement, made in code. Each stands at its own origin with +z toward the road, and comes
// twice: as it looks from beside it, and from down the street.
import * as THREE from 'three/webgpu';

/** What a surface does when it is lit from within. Signal lamps are lit when the instance says so. */
export const GLOW = { none: 0, lamp: 1, red: 2, amber: 3, green: 4, wait: 5, walk: 6, tint: 7 };
export interface Prop { near: THREE.BufferGeometry; far: THREE.BufferGeometry; /** how far the near one reaches, and any of it at all */ reach: [number, number]; /** a ball round it */ mid: number; r: number }

export type V3 = [number, number, number];
const lin = new THREE.Color();

/** Collects painted pieces into one geometry. */
export class Kit {
  private p: number[] = []; private n: number[] = []; private c: number[] = []; private m: number[] = []; private i: number[] = [];
  private col: V3 = [0.5, 0.5, 0.5]; private rough = 0.6; private metal = 0; private glow = 0;
  constructor(readonly seg = 10) {}

  paint(hex: number, rough = 0.6, metal = 0, glow = 0): this {
    lin.set(hex);
    this.col = [lin.r, lin.g, lin.b]; this.rough = rough; this.metal = metal; this.glow = glow;
    return this;
  }
  protected put(g: THREE.BufferGeometry, m: THREE.Matrix4): this {
    const P = g.attributes.position, N = g.attributes.normal, b = this.p.length / 3, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m); this.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
      this.c.push(...this.col); this.m.push(this.rough, this.metal, this.glow);
    }
    const flip = m.determinant() < 0;
    const ix = g.index;
    if (ix) for (let i = 0; i < ix.count; i += 3) this.i.push(b + ix.getX(i), b + ix.getX(i + (flip ? 2 : 1)), b + ix.getX(i + (flip ? 1 : 2)));
    else for (let i = 0; i < P.count; i++) this.i.push(b + i);
    return this;
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): this {
    return this.put(new THREE.BoxGeometry(w, h, d), new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
  }
  /** A turned shape: pairs of radius and height, bottom to top. */
  turned(profile: [number, number][], x = 0, z = 0, seg = this.seg, twist = 0): this {
    return this.put(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg), new THREE.Matrix4().makeRotationY(twist).setPosition(x, 0, z));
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
    return this.put(g, new THREE.Matrix4());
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
  /** Half a drum along x, round side up. */
  drum(r: number, l: number, y: number, seg: number): this {
    return this.put(new THREE.CylinderGeometry(r, r, l, seg, 1, false, 0, Math.PI), new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(0, y, 0));
  }
  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('paint', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('stuff', new THREE.Float32BufferAttribute(this.m, 3)); g.setIndex(this.i);
    return g;
  }
}

export const both = (make: (k: Kit, near: boolean) => void, near: number, far: number, mid: number, r: number): Prop => {
  const a = new Kit(10), b = new Kit(5);
  make(a, true); make(b, false);
  return { near: a.done(), far: b.done(), reach: [near, far], mid, r };
};
const arc = (n: number, f: (t: number) => V3): V3[] => Array.from({ length: n + 1 }, (_, i) => f(i / n));

const GALV = 0x8d9296, IRON = 0x1d2220, GREEN = 0x1f3a2d;

// ---------------------------------------------------------------------------------------------------------------- lamps

export interface LampShape extends Prop { /** where its light is */ light: V3; /** how strong, and its colour */ lumen: number; tone: V3 }
const WARM: V3 = [1, 0.62, 0.27], WHITE: V3 = [1, 0.8, 0.55];

/** American: a tapered steel pole with a long bent arm and a flat drop-shaped head. */
const cobra = (): LampShape => ({
  ...both((k, near) => {
    k.paint(GALV, 0.5, 0.6);
    if (near) k.box(0.34, 0.05, 0.34, 0, 0.025, 0).turned([[0.15, 0.05], [0.15, 0.42], [0.112, 0.5]]);
    k.bar([[0, 0, 0], [0, 4, 0], [0, 8.1, 0]], 0.11, 0.065);
    k.bar(near ? arc(8, (t) => [0, 8.0 + Math.sin(t * Math.PI * 0.5) * 0.95, -0.02 + (1 - Math.cos(t * Math.PI * 0.5)) * 0.9 + t * 1.3]) : [[0, 8, 0], [0, 8.8, 0.7], [0, 8.95, 2.2]], 0.05, 0.032, near ? 8 : 4);
    k.paint(0x9a9ea1, 0.45, 0.5).ball(0.16, 0.085, 0.4, 0, 8.93, 2.55, near ? 12 : 6);
    if (near) k.box(0.16, 0.05, 0.16, 0, 9.02, 2.42);
    k.paint(0xe8dcc0, 0.3, 0, GLOW.lamp).ball(0.125, 0.075, 0.24, 0, 8.885, 2.62, near ? 12 : 6, Math.PI / 2, Math.PI / 2);
  }, 55, 350, 4.8, 5.4), light: [0, 8.75, 2.6], lumen: 1.15, tone: WARM,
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

const lantern = (k: Kit, near: boolean, y: number, z: number): void => {
  k.paint(IRON, 0.5, 0.35);
  if (near) for (const [x, w] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.bar([[x * 0.1, y, z + w * 0.1], [x * 0.165, y + 0.42, z + w * 0.165]], 0.011, 0.011, 4);
  k.turned([[0.03, y - 0.1], [0.15, y - 0.02], [0.15, y]], 0, z, 4, Math.PI / 4);
  k.turned([[0.26, y + 0.41], [0.25, y + 0.44], [0.12, y + 0.58], [0.05, y + 0.62], [0.05, y + 0.68], [0, y + 0.74]], 0, z, near ? 8 : 4, Math.PI / 4);
  k.paint(0xeee2c4, 0.25, 0, GLOW.lamp).turned([[0.125, y + 0.005], [0.215, y + 0.41]], 0, z, 4, Math.PI / 4);
};
/** For parks and old streets in Europe: a cast column with a four-sided lantern. */
const column = (): LampShape => ({
  ...both((k, near) => {
    k.paint(IRON, 0.5, 0.35).turned(near ? [[0.2, 0], [0.2, 0.12], [0.15, 0.18], [0.14, 0.6], [0.09, 0.72], [0.08, 0.95], [0.055, 1.05], [0.045, 3.0], [0.075, 3.04], [0.04, 3.1], [0.035, 3.32]] : [[0.18, 0], [0.13, 0.6], [0.05, 1], [0.035, 3.3]], 0, 0, near ? 12 : 5);
    if (near) k.bar([[-0.32, 3.0, 0], [0.32, 3.0, 0]], 0.014, 0.014, 6);
    lantern(k, near, 3.4, 0);
  }, 45, 300, 2, 2.4), light: [0, 3.6, 0], lumen: 0.5, tone: WARM,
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
export const LAMPS = { cobra, slim, acorn, column, wall, span, poled };
export type LampKind = keyof typeof LAMPS;

// -------------------------------------------------------------------------------------------------------------- signals

const lens = (k: Kit, near: boolean, x: number, y: number, z: number, glow: number, hood: number): void => {
  k.paint([0, 0, 0x5a1512, 0x5a3a0c, 0x0f4530, 0x59210f, 0xb8bcbc][glow], 0.3, 0, glow).plate(0.1, near ? 14 : 6, 0.02, x, y, z + 0.012);
  if (near) k.paint(hood, 0.6).hood(0.115, 0.2, x, y, z + 0.1);
};
/** Three lamps in a housing, hung by its top at the origin. `board` is a backing plate with a pale rim. */
export const head = (housing: number, board: boolean, across: boolean): Prop => both((k, near) => {
  const at = (i: number): [number, number] => (across ? [(1 - i) * 0.3 * -1, -0.18] : [0, -0.2 - i * 0.3]);
  k.paint(housing, 0.55);
  if (board) {
    k.paint(0xe9e9e4, 0.6).box(across ? 1.24 : 0.56, across ? 0.52 : 1.26, 0.012, 0, across ? -0.18 : -0.5, -0.03);
    k.paint(0x0d0e0f, 0.6).box(across ? 1.18 : 0.5, across ? 0.46 : 1.2, 0.018, 0, across ? -0.18 : -0.5, -0.028);
  }
  k.paint(housing, 0.55).box(across ? 0.96 : 0.3, across ? 0.32 : 0.96, 0.17, 0, across ? -0.18 : -0.5, 0.02);
  for (let i = 0; i < 3; i++) { const [x, y] = at(i); lens(k, near, x, y, 0.105, [GLOW.red, GLOW.amber, GLOW.green][i], housing); }
}, 70, 350, -0.5, 0.7);

/** A pole at the kerb with an arm over the lanes: everything beyond 0.4 m of z stretches with the arm. */
export const mast = (): Prop => both((k, near) => {
  k.paint(GALV, 0.5, 0.6);
  if (near) k.box(0.42, 0.05, 0.42, 0, 0.025, 0);
  k.bar([[0, 0, 0], [0, 3, 0], [0, 6.3, 0]], 0.13, 0.1).bar([[0, 5.75, 0], [0, 5.95, 0.4], [0, 6.08, 1.4]], 0.075, 0.045, near ? 8 : 4);
}, 70, 350, 3.2, 4);
/** A plain pole for heads that stand at the kerb. */
export const post = (h: number, hex: number): Prop => both((k, near) => {
  k.paint(hex, 0.5, 0.5).bar([[0, 0, 0], [0, h / 2, 0], [0, h, 0]], 0.055, 0.055, near ? 10 : 4);
  if (near) k.turned([[0.12, 0], [0.12, 0.03], [0.06, 0.08]]);
}, 40, 250, h / 2, h / 2 + 0.2);
/** For people: a hand and a figure in America, two figures elsewhere. */
export const walkHead = (america: boolean): Prop => both((k, near) => {
  if (america) {
    k.paint(0x17191a, 0.55).box(0.44, 0.44, 0.2, 0, -0.24, 0.05);
    k.paint(0x33170c, 0.4, 0, GLOW.wait).box(0.11, 0.12, 0.01, -0.09, -0.29, 0.156);
    if (near) for (let i = 0; i < 4; i++) k.box(0.022, 0.1 - Math.abs(i - 1.4) * 0.018, 0.01, -0.13 + i * 0.028, -0.18, 0.156);
    if (near) k.box(0.022, 0.08, 0.01, -0.03, -0.245, 0.156, 0, 0, -0.5);
    figure(k, near, 0.1, -0.24, 0.156, GLOW.walk, 0x3a3c3c);
  } else {
    k.paint(0x17191a, 0.55).box(0.28, 0.58, 0.16, 0, -0.31, 0.03);
    k.paint(0x090a0a, 0.5).plate(0.1, near ? 14 : 6, 0.01, 0, -0.18, 0.113).plate(0.1, near ? 14 : 6, 0.01, 0, -0.44, 0.113);
    figure(k, near, 0, -0.18, 0.12, GLOW.wait, 0x3d100d);
    figure(k, near, 0, -0.44, 0.12, GLOW.walk, 0x0d3a26);
  }
}, 35, 160, -0.3, 0.5);
function figure(k: Kit, near: boolean, x: number, y: number, z: number, glow: number, hex: number): void {
  k.paint(hex, 0.4, 0, glow).box(0.045, 0.07, 0.008, x, y + 0.01, z);
  if (!near) return;
  const w = glow === GLOW.walk ? 0.42 : 0.08;
  k.plate(0.017, 8, 0.008, x, y + 0.068, z).box(0.015, 0.075, 0.008, x - 0.013, y - 0.055, z, 0, 0, -w).box(0.015, 0.075, 0.008, x + 0.013, y - 0.055, z, 0, 0, w)
    .box(0.012, 0.065, 0.008, x - 0.03, y + 0.012, z, 0, 0, -w * 0.8).box(0.012, 0.065, 0.008, x + 0.03, y + 0.012, z, 0, 0, w * 0.8);
}

/** Red, eight-sided, four letters. */
export const stopSign = (): Prop => both((k, near) => {
  k.paint(0x7f8487, 0.5, 0.6).bar([[0, 0, 0], [0, 1.2, 0], [0, 2.85, 0]], 0.03, 0.03, near ? 6 : 3);
  k.paint(0xe6e6e2, 0.5).plate(0.4, 8, 0.012, 0, 2.5, 0.04, Math.PI / 8).paint(0xa3161a, 0.45).plate(0.375, 8, 0.012, 0, 2.5, 0.045, Math.PI / 8);
  k.paint(0x8d9295, 0.5, 0.6).plate(0.4, 8, 0.004, 0, 2.5, 0.031, Math.PI / 8);
  if (!near) { k.paint(0xe6e6e2, 0.5).box(0.44, 0.13, 0.005, 0, 2.5, 0.053); return; }
  k.paint(0xf0f0ec, 0.5);
  ['0111 1000 1000 0110 0001 0001 1110', '11111 00100 00100 00100 00100 00100 00100', '0110 1001 1001 1001 1001 1001 0110', '1110 1001 1001 1110 1000 1000 1000'].forEach((g, i) => g.split(' ').forEach((row, j) => [...row].forEach((b, c) => {
    if (b === '1') k.box(0.034, 0.034, 0.004, [-0.24, -0.075, 0.08, 0.215][i] + (c - (row.length - 1) / 2) * 0.032, 2.5 + (3 - j) * 0.033, 0.053);
  })));
}, 45, 200, 1.5, 1.6);
/** A white triangle on its point, red round the edge. */
export const giveWay = (): Prop => both((k, near) => {
  k.paint(0x7f8487, 0.5, 0.6).bar([[0, 0, 0], [0, 1.2, 0], [0, 2.75, 0]], 0.03, 0.03, near ? 6 : 3);
  k.paint(0xb01a1c, 0.45).plate(0.52, 3, 0.012, 0, 2.42, 0.045, 0).paint(0xededea, 0.45).plate(0.33, 3, 0.012, 0, 2.42, 0.05, 0).paint(0x8d9295, 0.5, 0.6).plate(0.52, 3, 0.004, 0, 2.42, 0.034, 0);
}, 45, 200, 1.5, 1.6);

// ------------------------------------------------------------------------------------------------------------ the rest

export const hydrant = (cc: string, rc: string): Prop => {
  if (cc === 'US' || cc === 'CA') {
    const [body, cap] = rc === 'US-NY' ? [0x15171a, 0x8f9496] : rc === 'US-CA' ? [0xd9d8d0, 0xd9d8d0] : [[0xb3271d, 0xd8d6cf], [0xd0a014, 0xd0a014], [0xb3271d, 0xb3271d]][rc.charCodeAt(3) % 3 || 0];
    return both((k, near) => {
      k.paint(body, 0.55, 0.1).turned(near ? [[0.17, 0], [0.17, 0.04], [0.115, 0.05], [0.105, 0.5], [0.15, 0.52], [0.15, 0.56], [0.12, 0.57]] : [[0.16, 0], [0.11, 0.06], [0.12, 0.57]], 0, 0, near ? 14 : 6);
      k.paint(cap, 0.5, 0.2).turned([[0.13, 0.57], [0.12, 0.65], [0.07, 0.72], [0.03, 0.74], [0.028, 0.8], [0, 0.8]], 0, 0, near ? 14 : 6);
      k.bar([[-0.19, 0.42, 0], [0.19, 0.42, 0]], 0.048, 0.048, near ? 10 : 4).bar([[0, 0.38, 0.05], [0, 0.38, 0.19]], 0.062, 0.062, near ? 10 : 4);
      if (near) k.bar([[-0.215, 0.42, 0], [-0.19, 0.42, 0]], 0.03, 0.03, 5).bar([[0.19, 0.42, 0], [0.215, 0.42, 0]], 0.03, 0.03, 5).ball(0.06, 0.06, 0.02, 0, 0.38, 0.19).ball(0.02, 0.048, 0.048, 0.19, 0.42, 0).ball(0.02, 0.048, 0.048, -0.19, 0.42, 0);
    }, 35, 130, 0.4, 0.5);
  }
  if (cc === 'GB' || cc === 'IE') return both((k) => { k.paint(0x9a9a92, 0.85).box(0.12, 0.75, 0.08, 0, 0.375, 0).paint(0xe0b512, 0.5).box(0.2, 0.26, 0.012, 0, 0.62, 0.046).paint(0x111111, 0.6).box(0.018, 0.13, 0.006, -0.04, 0.62, 0.054).box(0.018, 0.13, 0.006, 0.04, 0.62, 0.054).box(0.08, 0.018, 0.006, 0, 0.62, 0.054); }, 30, 80, 0.4, 0.5);
  const hue = cc === 'DE' || cc === 'AT' || cc === 'CH' ? 0x9d2b25 : 0xb0201b;
  return both((k, near) => {
    k.paint(hue, 0.5, 0.1).turned([[0.13, 0], [0.13, 0.03], [0.085, 0.06], [0.08, 0.72], [0.1, 0.75], [0.1, 0.94], [0.05, 1.02], [0, 1.04]], 0, 0, near ? 14 : 6);
    k.paint(0xa9adae, 0.4, 0.7).bar([[-0.17, 0.78, 0], [0.17, 0.78, 0]], 0.042, 0.042, near ? 10 : 4);
    if (near) k.bar([[0, 0.55, 0.05], [0, 0.55, 0.16]], 0.055, 0.055).ball(0.055, 0.055, 0.015, 0, 0.55, 0.16).ball(0.015, 0.042, 0.042, 0.17, 0.78, 0).ball(0.015, 0.042, 0.042, -0.17, 0.78, 0);
  }, 35, 130, 0.5, 0.6);
};

export const bench = (cc: string): Prop => both((k, near) => {
  const wood = cc === 'US' ? 0x4d5a3c : 0x604a35, n = near ? 4 : 1;
  k.paint(wood, 0.8);
  for (let i = 0; i < n; i++) k.box(1.7, 0.035, near ? 0.09 : 0.42, 0, 0.45, near ? -0.15 + i * 0.11 : 0.02).box(1.7, near ? 0.09 : 0.36, 0.03, 0, near ? 0.56 + i * 0.105 : 0.72, -0.23 - (near ? i : 1.5) * 0.028, -0.22);
  k.paint(IRON, 0.5, 0.4);
  for (const x of near ? [-0.72, 0, 0.72] : [-0.72, 0.72]) k.box(0.05, 0.44, 0.045, x, 0.22, 0.17).box(0.05, 0.92, 0.045, x, 0.46, -0.25, -0.12).box(0.05, 0.035, 0.46, x, 0.42, -0.02);
  if (near) for (const x of [-0.8, 0.8]) k.box(0.045, 0.035, 0.44, x, 0.66, 0, 0.05).box(0.04, 0.22, 0.04, x, 0.55, 0.19);
}, 35, 150, 0.45, 1);

export const bin = (cc: string): Prop => {
  if (cc === 'US' || cc === 'CA') return both((k, near) => { // a wire basket
    k.paint(GREEN, 0.5, 0.3);
    if (near) for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); k.box(0.022, 0.86, 0.006, s * 0.27, 0.45, c * 0.27, 0, a, 0); }
    k.turned([[0.23, 0.02], [0.24, 0.06], [0.24, 0.1]], 0, 0, 14).turned([[0.285, 0.8], [0.305, 0.84], [0.3, 0.9], [0.27, 0.9]], 0, 0, 14);
    k.paint(0x24292a, 0.9).turned([[0, 0.12], [0.225, 0.12], [0.245, 0.84], [0.2, 0.8], [0, 0.72]], 0, 0, near ? 12 : 6);
  }, 35, 130, 0.45, 0.6);
  const hex = cc === 'GB' || cc === 'IE' ? 0x15181a : cc === 'FR' ? 0x4a6b52 : cc === 'DE' ? 0xc9641a : 0x3f4a47;
  return both((k, near) => {
    k.paint(hex, 0.5, 0.2).turned([[0.2, 0.06], [0.235, 0.1], [0.24, 0.74], [0.2, 0.78]], 0, 0, near ? 14 : 6).paint(0x0b0c0c, 0.9).box(0.3, 0.11, 0.38, 0, 0.84, 0);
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
  k.paint(0x34393c, 0.45, 0.5);
  for (const x of [-1.85, 1.85]) for (const z of near ? [-0.6, 0.55] : [-0.6]) k.box(0.07, 2.4, 0.07, x, 1.2, z);
  k.box(4.0, 0.09, 1.65, 0, 2.44, 0, 0.03);
  if (near) k.box(3.7, 0.05, 0.05, 0, 0.35, -0.6).box(3.7, 0.05, 0.05, 0, 2.2, -0.6).box(0.045, 1.9, 0.045, -0.6, 1.25, -0.6).box(0.045, 1.9, 0.045, 0.65, 1.25, -0.6);
  k.paint(0x9a7a52, 0.7).box(2.0, 0.05, 0.36, -0.55, 0.48, -0.32).paint(0x34393c, 0.45, 0.5).box(0.06, 0.46, 0.3, -1.35, 0.23, -0.32).box(0.06, 0.46, 0.3, 0.25, 0.23, -0.32);
  k.paint(0x24282a, 0.45, 0.4).box(0.14, 1.95, 1.15, 1.85, 1.22, -0.02).paint(0xb9c4c6, 0.35, 0, GLOW.lamp).box(0.15, 1.65, 0.96, 1.85, 1.25, -0.02);
  k.paint(0xe8e6dc, 0.3, 0, GLOW.lamp).box(2.6, 0.02, 0.1, 0, 2.385, -0.1);
}, 60, 250, 1.3, 2.4);
export const shelterGlass = (): Prop => both((k) => { k.paint(0xa9bfc2, 0.06).box(3.6, 1.8, 0.01, 0, 1.25, -0.6).box(0.01, 1.8, 1.05, -1.85, 1.25, -0.03); }, 60, 200, 1.3, 2.2);
export const stopPole = (cc: string): Prop => both((k, near) => {
  k.paint(0x7f8487, 0.5, 0.6).bar([[0, 0, 0], [0, 1.4, 0], [0, 2.8, 0]], 0.032, 0.032, near ? 8 : 3);
  k.paint(cc === 'GB' ? 0xb31d22 : cc === 'DE' || cc === 'AT' ? 0xe0b81a : 0x1d4d86, 0.5).box(0.42, 0.42, 0.025, 0, 2.58, 0.04).paint(0xe8e8e4, 0.5).box(0.3, 0.42, 0.03, 0, 1.6, 0.045).box(0.26, 0.08, 0.03, 0, 2.6, 0.043);
}, 35, 130, 1.4, 1.5);

/** What a letter goes in. No names on any of them. */
export const letters = (cc: string): Prop => {
  if (cc === 'US') return both((k, near) => {
    const blue = 0x16407c;
    k.paint(blue, 0.45, 0.1).box(0.52, 0.9, 0.5, 0, 0.6, 0);
    k.drum(0.25, 0.52, 1.05, near ? 16 : 8);
    for (const x of [-0.2, 0.2]) for (const z of [-0.18, 0.18]) k.box(0.07, 0.16, 0.07, x, 0.08, z);
    if (near) k.paint(0x0f2f5e, 0.45, 0.1).box(0.42, 0.11, 0.03, 0, 1.08, 0.24, -0.35).paint(0xcfd4d6, 0.4, 0.6).box(0.18, 0.02, 0.03, 0, 1.03, 0.262).paint(0xdfe3e4, 0.5).box(0.26, 0.17, 0.006, 0, 0.78, 0.253);
  }, 40, 150, 0.7, 0.8);
  if (cc === 'GB' || cc === 'IE') return both((k, near) => { // a pillar
    const hue = cc === 'GB' ? 0xb3141a : 0x1f6b3a;
    k.paint(0x101112, 0.5).turned([[0.25, 0], [0.25, 0.14], [0.23, 0.16]], 0, 0, near ? 18 : 8).paint(hue, 0.4, 0.05).turned([[0.23, 0.16], [0.225, 1.3], [0.26, 1.34], [0.265, 1.42], [0.24, 1.46], [0.14, 1.55], [0, 1.58]], 0, 0, near ? 18 : 8);
    k.paint(0x08090a, 0.7).box(0.2, 0.035, 0.04, 0, 1.2, 0.215);
    if (near) k.paint(0xe4e4de, 0.5).box(0.12, 0.16, 0.01, 0, 0.98, 0.228).paint(hue, 0.4, 0.05).box(0.2, 0.55, 0.012, 0, 0.62, 0.226);
  }, 40, 150, 0.8, 0.9);
  const hue = ({ JP: 0xc3201d, IT: 0xb8201d, CA: 0xb8201d, PT: 0xb8201d, PL: 0xb8201d, CZ: 0xdc8a14, RU: 0x1d4c94, CN: 0x1d6b43, KR: 0xc3201d, NL: 0xd9701a, BE: 0xb8201d, NO: 0xb8201d, DK: 0xb8201d } as Record<string, number>)[cc] ?? 0xe2ad12;
  return both((k, near) => { // a box on a post
    k.paint(0x5a6063, 0.5, 0.4).box(0.09, 0.75, 0.09, 0, 0.375, 0).box(0.32, 0.03, 0.28, 0, 0.015, 0).paint(hue, 0.42, 0.05).box(0.44, 0.62, 0.34, 0, 1.02, 0);
    k.drum(0.17, 0.44, 1.33, near ? 14 : 6).paint(0x101112, 0.6).box(0.32, 0.035, 0.02, 0, 1.26, 0.166);
    if (near) k.paint(0xe8e8e2, 0.5).box(0.2, 0.14, 0.006, 0, 1.0, 0.173);
  }, 40, 150, 0.8, 0.8);
};
/** Three hoops along the kerb. */
export const racks = (): Prop => both((k, near) => {
  k.paint(0x767c80, 0.4, 0.7);
  for (const x of [-0.9, 0, 0.9]) k.bar(near ? [[x, 0, -0.34], [x, 0.62, -0.34], ...arc(6, (t): V3 => [x, 0.66 + Math.sin(t * Math.PI) * 0.16, -0.34 + t * 0.68]), [x, 0.62, 0.34], [x, 0, 0.34]] : [[x, 0, -0.34], [x, 0.8, -0.2], [x, 0.8, 0.2], [x, 0, 0.34]], 0.024, 0.024, near ? 7 : 3);
}, 35, 120, 0.4, 1.1);
/** Somebody's bicycle, leaning, along z. Its frame takes the instance's colour. */
export const bicycle = (): Prop => both((k, near) => {
  const n = near ? 20 : 8;
  k.paint(0x101112, 0.8);
  for (const z of [-0.52, 0.52]) k.ring(0.332, 0.018, 0, 0.355, z, n, Math.PI * 2, Math.PI / 2, near ? 6 : 3);
  if (near) { k.paint(0x9a9fa2, 0.35, 0.7); for (const z of [-0.52, 0.52]) for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI; k.box(0.003, 0.66, 0.003, 0, 0.35, z, a, 0, 0); } }
  k.paint(0xffffff, 0.35, 0.2, GLOW.tint);
  const S: V3 = [0, 0.78, -0.2], B: V3 = [0, 0.29, -0.08], H: V3 = [0, 0.82, 0.34], R: V3 = [0, 0.35, -0.52], F: V3 = [0, 0.35, 0.52];
  for (const [a, b] of [[S, B], [B, [0, 0.68, 0.37]], [S, H], [R, B], [R, S], [H, F]] as [V3, V3][]) k.bar([a, b], 0.015, 0.015, near ? 6 : 3);
  k.paint(0x141516, 0.7).box(0.13, 0.05, 0.25, 0, 0.93, -0.24).bar([S, [0, 0.92, -0.24]], 0.012, 0.012, 4).bar([H, [0, 0.98, 0.31]], 0.012, 0.012, 4).bar([[-0.29, 1.0, 0.2], [-0.2, 0.99, 0.32], [0.2, 0.99, 0.32], [0.29, 1.0, 0.2]], 0.012, 0.012, near ? 5 : 3);
  if (near) k.bar([[-0.09, 0.29, -0.2], [-0.09, 0.29, 0.02]], 0.02, 0.02, 4).bar([[0.09, 0.29, -0.16], [0.09, 0.27, 0.0]], 0.02, 0.02, 4);
}, 30, 110, 0.5, 1);

/** What carries the wires. Its arm lies across the line, so along z. */
export const pole = (wood: boolean, can: boolean, band = false): Prop => both((k, near) => {
  const h = wood ? 10.6 : 9.8;
  k.paint(wood ? 0x453c33 : 0xa9a69d, 0.9).bar([[0, 0, 0], [0, h / 2, 0], [0, h, 0]], wood ? 0.16 : 0.165, wood ? 0.11 : 0.105, near ? 12 : 5);
  k.paint(wood ? 0x40382f : 0x8d9296, 0.85, wood ? 0 : 0.5).box(0.1, 0.11, 2.3, 0.13, h - 0.45, 0);
  if (near) {
    k.paint(0x7f8487, 0.5, 0.6);
    for (const s of [-1, 1]) k.bar([[0.13, h - 0.48, s * 0.75], [0.08, h - 1.15, s * 0.08]], 0.014, 0.014, 4);
    k.paint(0x6b6f70, 0.35);
    for (const z of [-1.05, -0.45, 0.45, 1.05]) k.turned([[0.03, h - 0.4], [0.05, h - 0.34], [0.03, h - 0.3], [0.045, h - 0.25], [0, h - 0.21]], 0.13, z, 8);
    if (band) k.paint(0xb9a42a, 0.6).turned([[0.1665, 0.6], [0.165, 1.9]], 0, 0, 12);
    if (!wood) { k.paint(0x7f8487, 0.5, 0.6); for (let i = 0; i < 8; i++) k.bar([[-0.24, 2.4 + i * 0.75, 0], [0.24, 2.4 + i * 0.75, 0]], 0.009, 0.009, 4); }
  }
  if (can) k.paint(0x8e9497, 0.5, 0.3).turned([[0, h - 2.35], [0.21, h - 2.3], [0.22, h - 1.55], [0.17, h - 1.48], [0, h - 1.45]], -0.36, 0, near ? 14 : 6);
}, 45, 350, 5.3, 5.6);
/** Heights and offsets of its wires: three on the arm, then what the telephone uses. */
export const strings = (wood: boolean): [number, number, number][] => { // side, height, thickness
  const h = wood ? 10.6 : 9.8;
  return [[-1.05, h - 0.24, 0.007], [0.45, h - 0.24, 0.007], [1.05, h - 0.24, 0.007], [0.14, h - 2.6, 0.013], [-0.14, h - 3.6, 0.018], [0.16, h - 3.75, 0.024]];
};
