// Trees: a few grown specimens, repeated by the thousand. Close ones are leaves on branches, far ones are pictures of
// the same trees taken from eight sides when the world opens, and every one stands where the bundle says it does.
import * as THREE from 'three/webgpu';
import {
  Fn, atan, attribute, cameraPosition, clamp, cos, dot, float, floor, int, ivec2, length, max, mix, mod, normalize, oneMinus,
  positionLocal, positionWorld, sin, smoothstep, step, texture, textureLoad, time, transformNormalToView, uv, varying, vec2, vec3, vec4, renderGroup, uniform,
} from './nodes';
import type { Source, WorldDoc } from './load';
import { mulberry, noiseTexture } from './noise';
import type { Sky } from './sky';
import { lampLight } from './lamplight';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type R = () => number;
const V = THREE.Vector3;

export const BROAD = 0, CONIFER = 1, PALM = 2, CYPRESS = 3, SHRUB = 4;

// ------------------------------------------------------------------------------------------------ foliage pictures

const CELL = 256;

/** Six sprays on one sheet: two broadleaf, two needle, a palm frond, a shrub sprig. rgb = light and hue, a = leaf. */
function foliageSheet(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = CELL * 3;
  cv.height = CELL * 2;
  const g = cv.getContext('2d')!, r = mulberry(4);
  const leaf = (x: number, y: number, a: number, len: number, wid: number, tone: number, warm: number) => {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    const v = 105 + tone * 105;
    const gr = g.createLinearGradient(0, -wid, 0, wid);
    gr.addColorStop(0, `rgb(${v * (0.92 + warm * 0.2)},${v},${v * 0.78})`);
    gr.addColorStop(0.5, `rgb(${v * 0.80},${v * 0.86},${v * 0.66})`);
    gr.addColorStop(1, `rgb(${v * 0.9},${v * 0.98},${v * 0.74})`);
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(len * 0.3, -wid, len * 0.75, -wid * 0.8, len, 0);
    g.bezierCurveTo(len * 0.75, wid * 0.8, len * 0.3, wid, 0, 0);
    g.fill();
    g.restore();
  };
  const cell = (i: number, draw: () => void) => {
    g.save();
    g.beginPath();
    g.rect((i % 3) * CELL + 2, Math.floor(i / 3) * CELL + 2, CELL - 4, CELL - 4);
    g.clip();
    g.translate((i % 3) * CELL + CELL / 2, Math.floor(i / 3) * CELL + CELL / 2);
    draw();
    g.restore();
  };
  for (const c of [0, 1]) cell(c, () => {
    for (let k = 0; k < 150; k++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * CELL * 0.40;
      const x = Math.cos(a) * d, y = Math.sin(a) * d * 0.92;
      leaf(x, y, a + (r() - 0.5) * 2.2, (c ? 21 : 27) * (0.7 + r() * 0.6), (c ? 7 : 8.5) * (0.7 + r() * 0.5), r() * (k / 150), r());
    }
  });
  for (const c of [2, 3]) cell(c, () => {
    g.lineCap = 'round';
    const twig = (x: number, y: number, a: number, len: number, w: number) => {
      const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
      g.strokeStyle = 'rgb(88,70,52)';
      g.lineWidth = w;
      g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
      for (let t = 0.05; t < 1; t += 2.1 / len) for (const s of [-1, 1]) {
        const px = x + (ex - x) * t, py = y + (ey - y) * t, b = a + s * (0.7 + r() * 0.5), l = 13 * (1.1 - t * 0.5) * (0.8 + r() * 0.4), v = 90 + r() * 115;
        g.strokeStyle = `rgb(${v * 0.84},${v},${v * 0.80})`;
        g.lineWidth = 2.1;
        g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(b) * l, py + Math.sin(b) * l); g.stroke();
      }
    };
    twig(-CELL * 0.46, 0, 0, CELL * 0.90, 4);
    for (let k = 0; k < 9; k++) for (const s of [-1, 1]) {
      const t = 0.04 + k * 0.095;
      twig(-CELL * 0.46 + CELL * 0.9 * t, 0, s * (0.75 + r() * 0.25), CELL * 0.40 * (1 - t * 0.85), 2.4);
    }
  });
  cell(4, () => { // half a frond along the cell
    for (let k = 0; k < 70; k++) for (const s of [-1, 1]) {
      const t = k / 70;
      leaf(-CELL * 0.48 + t * CELL * 0.93, 0, s * (1.15 - t * 0.75), CELL * 0.42 * Math.sin(Math.PI * (0.12 + t * 0.82)), 3.4, 0.35 + r() * 0.65, r());
    }
    g.strokeStyle = 'rgb(150,140,90)';
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(-CELL * 0.49, 0); g.lineTo(CELL * 0.45, 0); g.stroke();
  });
  cell(5, () => {
    for (let k = 0; k < 230; k++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * CELL * 0.42;
      leaf(Math.cos(a) * d, Math.sin(a) * d, a + (r() - 0.5) * 2, 13 * (0.7 + r() * 0.7), 4.6, r() * (k / 230), r());
    }
  });
  // spread the leaves' colour into the gaps, so mip levels don't darken their edges
  const im = g.getImageData(0, 0, cv.width, cv.height), d = im.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = 128; d[i + 1] = 138; d[i + 2] = 104; }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer), cv.width, cv.height) as unknown as THREE.CanvasTexture;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

// ------------------------------------------------------------------------------------------------ growing

/** Everything a tree is made of, in units of its own height (y) and crown radius (x, z). */
class Growth {
  p: number[] = []; n: number[] = []; u: number[] = []; k: number[] = []; idx: number[] = [];
  // k: 0 bark, 1 leaf; then occlusion, sway, tone

  tube(path: THREE.Vector3[], r0: number, r1: number, sides: number): void {
    const base = this.p.length / 3, t = new V(), a = new V(), b = new V();
    path.forEach((q, i) => {
      t.subVectors(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]).normalize();
      a.set(1, 0, 0);
      if (Math.abs(t.x) > 0.8) a.set(0, 0, 1);
      b.crossVectors(t, a).normalize();
      a.crossVectors(b, t);
      const f = i / (path.length - 1), r = r0 + (r1 - r0) * f;
      for (let s = 0; s <= sides; s++) {
        const w = (s / sides) * Math.PI * 2, c = Math.cos(w), d = Math.sin(w);
        const nx = a.x * c + b.x * d, ny = a.y * c + b.y * d, nz = a.z * c + b.z * d;
        this.p.push(q.x + nx * r, q.y + ny * r, q.z + nz * r);
        this.n.push(nx, ny, nz);
        this.u.push(s / sides, f * 4);
        this.k.push(0, 0.75, Math.max(0, q.y - 0.3) * 0.4, 0.5);
      }
    });
    const m = sides + 1;
    for (let i = 0; i < path.length - 1; i++) for (let s = 0; s < sides; s++) {
      const o = base + i * m + s;
      this.idx.push(o, o + 1, o + m, o + 1, o + m + 1, o + m);
    }
  }

  /** A square of leaves. `out` is the way the crown faces there, which is how it is lit. */
  card(c: THREE.Vector3, ax: THREE.Vector3, ay: THREE.Vector3, cell: number, out: THREE.Vector3, occ: number, tone: number, sway: number): void {
    const o = this.p.length / 3, u0 = (cell % 3) / 3, v0 = Math.floor(cell / 3) / 2;
    for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      this.p.push(c.x + ax.x * s + ay.x * t, c.y + ax.y * s + ay.y * t, c.z + ax.z * s + ay.z * t);
      this.n.push(out.x, out.y, out.z);
      this.u.push(u0 + ((s + 1) / 2) * (1 / 3 - 0.012) + 0.006, v0 + ((t + 1) / 2) * (1 / 2 - 0.018) + 0.009);
      this.k.push(1, occ, sway, tone);
    }
    this.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('grow', new THREE.Float32BufferAttribute(this.k, 4));
    g.setIndex(this.idx);
    return g;
  }
}

const rndDir = (r: R, v = new V()) => {
  const z = r() * 2 - 1, a = r() * 6.283, q = Math.sqrt(1 - z * z);
  return v.set(q * Math.cos(a), z, q * Math.sin(a));
};

/** A round-headed tree: boughs reach into lobes of leaf that together fill the crown. */
function broad(seed: number, cards: number, size: number): THREE.BufferGeometry {
  const r = mulberry(seed), g = new Growth();
  const clear = 0.20 + r() * 0.10, lobes: { c: THREE.Vector3; r: number }[] = [];
  const n = 9 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n, y = 0.36 + 0.50 * f, a = i * 2.4 + r() * 0.8, reach = Math.sin(Math.PI * (0.18 + 0.72 * f)) * (0.42 + r() * 0.24);
    lobes.push({ c: new V(Math.cos(a) * reach, y, Math.sin(a) * reach), r: 0.36 + r() * 0.16 });
  }
  lobes.push({ c: new V(0, 0.80, 0), r: 0.40 });
  const lean = new V((r() - 0.5) * 0.10, 0, (r() - 0.5) * 0.10);
  g.tube([new V(0, -0.03, 0), new V(lean.x * 0.3, clear * 0.5, lean.z * 0.3), new V(lean.x, clear, lean.z), new V(lean.x * 1.4, 0.58, lean.z * 1.4)], 0.062, 0.020, cards > 300 ? 7 : 4);
  if (cards > 200) for (const l of lobes) {
    const s = new V(lean.x, clear + (l.c.y - clear) * 0.25, lean.z), m = s.clone().lerp(l.c, 0.55);
    m.y -= 0.03;
    g.tube([s, m, l.c], 0.022, 0.006, 4);
  }
  const total = lobes.reduce((s, l) => s + l.r * l.r, 0), d = new V(), c = new V(), out = new V(), ax = new V(), ay = new V(), q = new THREE.Quaternion();
  for (const l of lobes) {
    const m = Math.round((cards * l.r * l.r) / total);
    for (let i = 0; i < m; i++) {
      rndDir(r, d);
      if (d.y < -0.35) d.y *= -0.6;
      const rad = l.r * (0.72 + 0.30 * r());
      c.set(l.c.x + d.x * rad, l.c.y + d.y * rad * 0.42, l.c.z + d.z * rad);
      const inner = lobes.some((o) => o !== l && Math.hypot(c.x - o.c.x, (c.y - o.c.y) / 0.42, c.z - o.c.z) < o.r * 0.62);
      if (inner && r() < 0.7) continue;
      out.copy(d).multiplyScalar(0.75).add(new V(c.x * 0.9, (c.y - 0.52) * 1.3, c.z * 0.9)).normalize();
      q.setFromUnitVectors(new V(0, 0, 1), rndDir(r).lerp(out, 0.45).normalize());
      const s = size * (0.75 + r() * 0.5);
      ax.set(s, 0, 0).applyQuaternion(q);
      ay.set(0, s, 0).applyQuaternion(q);
      ax.y *= 0.42; ay.y *= 0.42;
      const depth = Math.min(1, Math.hypot(c.x, (c.y - 0.58) * 2, c.z));
      g.card(c, ax, ay, r() < 0.5 ? 0 : 1, out, 0.30 + 0.70 * depth * (0.72 + 0.28 * Math.max(0, out.y)), r(), 0.3 + depth * 0.7);
    }
  }
  return g.geometry();
}

/** A spire of drooping tiers. */
function conifer(seed: number, tiers: number, per: number, full: number): THREE.BufferGeometry {
  const r = mulberry(seed), g = new Growth(), ax = new V(), ay = new V(), c = new V(), out = new V();
  g.tube([new V(0, -0.03, 0), new V(0, 0.5, 0), new V(0, 0.98, 0)], 0.055, 0.004, tiers > 12 ? 6 : 4);
  const start = 0.08 + r() * 0.08;
  for (let i = 0; i < tiers; i++) {
    const f = i / (tiers - 1), y = start + (0.985 - start) * f;
    const reach = (1 - f) ** 0.82 * full * (0.82 + r() * 0.3) + 0.03, k = Math.max(3, Math.round(per * (1 - f * 0.5)));
    for (let b = 0; b < k; b++) {
      const a = (b / k) * 6.283 + i * 1.7 + (r() - 0.5) * 0.5, L = reach * (0.75 + r() * 0.35), droop = 0.10 + 0.16 * (1 - f);
      const dx = Math.cos(a), dz = Math.sin(a);
      c.set(dx * L * 0.5, y - droop * L * 0.32, dz * L * 0.5);
      ax.set(dx * L * 0.52, -droop * L * 0.30, dz * L * 0.52);
      const w = L * (0.34 + r() * 0.12);
      ay.set(-dz * w, (r() - 0.5) * 0.02, dx * w);
      out.set(dx * 0.75, 0.62, dz * 0.75).normalize();
      g.card(c, ax, ay, r() < 0.5 ? 2 : 3, out, 0.55 + 0.45 * f, r(), 0.4);
      // the same bough seen edge on
      ay.set(0, w * 0.16, 0);
      g.card(c, ax, ay, 3, out, 0.45 + 0.45 * f, r(), 0.4);
    }
  }
  return g.geometry();
}

function palm(seed: number, fronds: number, segs: number): THREE.BufferGeometry {
  const r = mulberry(seed), g = new Growth(), top = new V((r() - 0.5) * 0.3, 0.80, (r() - 0.5) * 0.3);
  g.tube([new V(0, -0.02, 0), new V(top.x * 0.3, 0.3, top.z * 0.3), new V(top.x * 0.75, 0.6, top.z * 0.75), top], 0.075, 0.05, 7);
  for (let i = 0; i < fronds; i++) {
    const a = i * 2.4 + r() * 0.3, up = 0.95 - (i / fronds) * 1.35, dx = Math.cos(a), dz = Math.sin(a);
    const pt = (t: number) => new V(top.x + dx * t * 0.98, top.y + (up * t - 1.05 * t * t) * 0.24, top.z + dz * t * 0.98);
    for (let s = 0; s < segs; s++) {
      const A = pt(s / segs), B = pt((s + 1) / segs), o = g.p.length / 3, w = 0.24;
      for (const [q, side, t] of [[A, -1, s / segs], [A, 1, s / segs], [B, 1, (s + 1) / segs], [B, -1, (s + 1) / segs]] as [THREE.Vector3, number, number][]) {
        g.p.push(q.x - dz * w * side, q.y - 0.018, q.z + dx * w * side);
        g.n.push(dx * 0.3, 0.9, dz * 0.3);
        g.u.push(1 / 3 + t * (1 / 3 - 0.004) + 0.002, 0.5 + ((side + 1) / 2) * 0.49 + 0.005);
        g.k.push(1, 0.7 + 0.3 * t, 0.4 + t, r());
      }
      g.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
  }
  return g.geometry();
}

function shrub(seed: number, cards: number, size: number): THREE.BufferGeometry {
  const r = mulberry(seed), g = new Growth(), d = new V(), ax = new V(), ay = new V(), q = new THREE.Quaternion();
  for (let i = 0; i < cards; i++) {
    rndDir(r, d);
    d.y = Math.abs(d.y);
    const k = 0.72 + r() * 0.2, c = new V(d.x * k, 0.10 + d.y * 0.78 * k, d.z * k);
    q.setFromUnitVectors(new V(0, 0, 1), rndDir(r).lerp(d, 0.5).normalize());
    ax.set(size, 0, 0).applyQuaternion(q);
    ay.set(0, size, 0).applyQuaternion(q);
    ax.y *= 0.8; ay.y *= 0.8;
    g.card(c, ax, ay, 5, d.clone().setY(d.y + 0.25).normalize(), 0.45 + 0.55 * d.y, r(), 0.5);
  }
  return g.geometry();
}

interface Species { near: THREE.BufferGeometry[]; mid: THREE.BufferGeometry[] }

const grow = (): Species[] => [
  { near: [broad(11, 760, 0.120), broad(23, 760, 0.120), broad(37, 700, 0.125)], mid: [broad(11, 130, 0.27), broad(23, 130, 0.27), broad(37, 120, 0.28)] },
  { near: [conifer(5, 24, 9, 1.0), conifer(17, 26, 9, 0.95), conifer(29, 22, 9, 1.05)], mid: [conifer(5, 11, 6, 1.05), conifer(17, 11, 6, 1), conifer(29, 10, 6, 1.1)] },
  { near: [palm(3, 26, 6), palm(13, 24, 6), palm(9, 28, 6)], mid: [palm(3, 13, 3), palm(13, 12, 3), palm(9, 13, 3)] },
  { near: [conifer(41, 30, 10, 1.0), conifer(43, 30, 10, 1.0), conifer(47, 30, 10, 1.0)], mid: [conifer(41, 12, 6, 1), conifer(43, 12, 6, 1), conifer(47, 12, 6, 1)] },
  { near: [shrub(7, 120, 0.24), shrub(8, 120, 0.24), shrub(9, 110, 0.25)], mid: [shrub(7, 26, 0.45), shrub(8, 26, 0.45), shrub(9, 26, 0.45)] },
];

// ------------------------------------------------------------------------------------------------ standing them up

const VIEWS = 8, SHOT = 128, KINDS = 5, VARS = 3;

export class Trees {
  readonly group = new THREE.Group();
  count = 0;
  data!: Float32Array; // x y z h  crown kind variant spin  r g b -
  private tex!: THREE.DataTexture;
  private readonly batches: { mesh: THREE.Mesh; ids: THREE.InstancedBufferAttribute; cap: number; kind: number; vari: number; level: number }[] = [];
  private far!: { mesh: THREE.Mesh; ids: THREE.InstancedBufferAttribute };
  private last = new THREE.Vector3(1e9, 0, 0);
  private lastDir = new THREE.Vector3();
  private atlas!: THREE.RenderTarget;
  private readonly sheet = foliageSheet();
  private species = grow();
  private readonly eye = uniform(new THREE.Vector3()).setGroup(renderGroup);
  /** how far whole trees and simple trees reach, metres */
  reach: [number, number] = [70, 260];

  static async load(src: Source, doc: WorldDoc, sky: Sky, renderer: THREE.WebGPURenderer): Promise<Trees> {
    const t = new Trees();
    if (!doc.trees) return t;
    const raw = await src.bin(doc.trees.file), n = (t.count = doc.trees.count);
    const f = new Float32Array(raw), b = new Uint8Array(raw);
    // three rows of facts per tree, wrapped at 1023 trees a row
    const per = 1023, rows = Math.ceil(n / per), d = (t.data = new Float32Array(per * 3 * rows * 4));
    const lin = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    for (let i = 0; i < n; i++) {
      const o = i * 20, k = i * 12;
      d[k] = f[i * 5]; d[k + 1] = f[i * 5 + 1]; d[k + 2] = f[i * 5 + 2]; d[k + 3] = b[o + 12] / 3;
      d[k + 4] = b[o + 13] / 20; d[k + 5] = Math.min(b[o + 14], KINDS - 1); d[k + 6] = b[o + 15] % VARS; d[k + 7] = (b[o + 15] / 255) * 6.283;
      d[k + 8] = lin(b[o + 16]); d[k + 9] = lin(b[o + 17]); d[k + 10] = lin(b[o + 18]); d[k + 11] = b[o + 15] / 255;
    }
    t.tex = new THREE.DataTexture(d, per * 3, rows, THREE.RGBAFormat, THREE.FloatType);
    t.tex.needsUpdate = true;
    t.shoot(renderer);
    for (let kind = 0; kind < KINDS; kind++) for (let vari = 0; vari < VARS; vari++) for (const level of [0, 1]) {
      const cap = level ? 2600 : 420, src_ = level ? t.species[kind].mid[vari] : t.species[kind].near[vari];
      const g = new THREE.InstancedBufferGeometry();
      g.index = src_.index;
      for (const k of ['position', 'normal', 'uv', 'grow']) g.setAttribute(k, src_.getAttribute(k));
      const ids = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
      ids.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('tree', ids);
      g.instanceCount = 0;
      const mesh = new THREE.Mesh(g, t.material(sky, kind));
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.visible = false;
      t.group.add(mesh);
      t.batches.push({ mesh, ids, cap, kind, vari, level });
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const ids = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    ids.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('tree', ids);
    const mesh = new THREE.Mesh(g, t.farMaterial());
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    t.group.add(mesh);
    t.far = { mesh, ids };
    return t;
  }

  private facts(): { a: N; b: N; c: N } {
    const i = int(attribute('tree', 'float').add(0.5)), col = i.mod(1023).mul(3), row = i.div(1023);
    const at = (k: number) => textureLoad(this.tex, ivec2(col.add(k), row), int(0));
    return { a: at(0), b: at(1), c: at(2) };
  }

  /** Leaf colour and light, shared by near trees and by the pictures of them. */
  private leafy(mat: THREE.MeshStandardNodeMaterial | THREE.MeshBasicNodeMaterial, tint: N, kind: number): N {
    const gr = varying(attribute('grow', 'vec4')) as N, leaf = step(0.5, gr.x);
    const s = texture(this.sheet, uv());
    // keep the coverage of leaves as they shrink on screen
    const alpha = s.a.mul(1.25);
    void mat;
    const bark = mix(vec3(0.085, 0.065, 0.048), vec3(0.17, 0.145, 0.12), texture(noiseTexture(), uv().mul(vec2(1.4, 0.7))).b).mul(kind === PALM ? 1.4 : 1);
    const hue = mix(vec3(1.14, 1.04, 0.74), vec3(0.84, 0.97, 1.02), gr.w);
    const col = mix(bark, tint.mul(s.rgb.mul(1.95)).mul(hue).mul(gr.w.mul(0.45).add(0.78)), leaf);
    return { col, alpha: mix(float(1), alpha, leaf), leaf, occ: gr.y };
  }

  private material(sky: Sky, kind: number): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
    const { a, b, c } = this.facts();
    const gr = attribute('grow', 'vec4') as N, spin = b.w;
    const cs = cos(spin), sn = sin(spin);
    const turn = (v: N) => vec3(v.x.mul(cs).sub(v.z.mul(sn)), v.y, v.x.mul(sn).add(v.z.mul(cs)));
    m.positionNode = Fn(() => {
      const q = turn(positionLocal).toVar();
      const w = vec3(q.x.mul(b.x), q.y.mul(a.w), q.z.mul(b.x)).add(a.xyz).toVar();
      const ph = time.mul(1.1).add(a.x.mul(0.13)).add(a.z.mul(0.17)), gust = sin(ph).mul(0.6).add(sin(ph.mul(2.3).add(w.y)).mul(0.3)).add(sin(ph.mul(5.7).add(w.x.mul(2))).mul(0.12));
      const push = sky.wind.mul(0.012).mul(gr.z).mul(gust.add(0.5)).mul(q.y.mul(a.w).mul(0.09).add(0.2));
      return w.add(vec3(push.x, gust.mul(0.01).mul(gr.z), push.y));
    })();
    const f = this.leafy(m, varying(c.rgb), kind);
    const nW = varying(turn(attribute('normal', 'vec3')));
    m.colorNode = vec4(f.col.mul(mix(float(0.62), float(1), f.occ)), f.alpha);
    m.normalNode = transformNormalToView(normalize(nW));
    m.roughnessNode = mix(float(0.95), float(0.62), f.leaf);
    m.metalnessNode = float(0);
    m.aoNode = f.occ;
    m.alphaTest = 0.42;
    // light through the leaf, when the sun is behind it
    const v = normalize(positionWorld.sub(cameraPosition)), back = clamp(dot(v, sky.sunDir), 0, 1).pow(3).mul(0.55).add(0.10);
    m.emissiveNode = f.col.mul(vec3(1.05, 1.15, 0.45)).mul(sky.key).mul(back).mul(f.leaf).mul(f.occ.mul(f.occ)).mul(0.16).add(f.col.mul(f.occ).mul(lampLight(positionWorld, positionWorld.y.sub(varying(a.y)))));
    m.shadowSide = THREE.DoubleSide;
    return m;
  }

  /** Photograph each specimen from eight sides into one sheet: rgb = colour over the tree's own tint, a = there or not. */
  private shoot(renderer: THREE.WebGPURenderer): void {
    const W = VIEWS * SHOT, H = KINDS * VARS * SHOT;
    this.atlas = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    this.atlas.texture.colorSpace = THREE.NoColorSpace;
    const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(0, W, H, 0, -SHOT * 2, SHOT * 2);
    for (let k = 0; k < KINDS; k++) for (let v = 0; v < VARS; v++) for (let s = 0; s < VIEWS; s++) {
      const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false, toneMapped: false });
      const f = this.leafy(m, vec3(0.5), k);
      m.colorNode = vec4(f.col.mul(mix(float(0.35), float(1), f.occ)).min(1).sqrt(), 1);
      m.opacityNode = float(1);
      m.maskNode = f.alpha.greaterThan(0.42);
      const o = new THREE.Mesh(this.species[k].near[v], m);
      o.scale.set(SHOT * 0.40, SHOT * 0.96, SHOT * 0.40);
      o.rotation.y = (s / VIEWS) * Math.PI * 2;
      o.position.set((s + 0.5) * SHOT, (k * VARS + v) * SHOT + SHOT * 0.015, 0);
      o.frustumCulled = false;
      scene.add(o);
    }
    const old = renderer.getRenderTarget(), cc = new THREE.Color(), ca = renderer.getClearAlpha(), tm = renderer.toneMapping;
    renderer.getClearColor(cc as never);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(this.atlas);
    renderer.setClearColor(0x2c3318, 0);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(old);
    renderer.setClearColor(cc, ca);
    renderer.toneMapping = tm;
  }

  private farMaterial(): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
    const { a, b, c } = this.facts();
    const to = vec2(this.eye.x.sub(a.x), this.eye.z.sub(a.z)), l = max(length(to), 0.01), f = to.div(l), right = vec2(f.y, f.x.negate());
    m.positionNode = vec3(a.x.add(right.x.mul(positionLocal.x).mul(b.x).mul(1.25)), a.y.add(positionLocal.y.mul(a.w).mul(1.04)), a.z.add(right.y.mul(positionLocal.x).mul(b.x).mul(1.25)));
    // which of the eight pictures faces us
    const ang = atan(f.x, f.y).sub(b.w.negate()).div(6.28318).mul(VIEWS), view = varying(floor(mod(ang.negate().add(0.5).add(VIEWS * 4), VIEWS)));
    const row = varying(b.y.mul(VARS).add(b.z));
    const cell = uv().mul(vec2(0.94, 0.97)).add(vec2(0.03, 0.015));
    const st = vec2(view.add(cell.x).div(VIEWS), row.add(cell.y).div(KINDS * VARS));
    const s = texture(this.atlas.texture, st.flipY()).toVar();
    const rgb = s.rgb.mul(s.rgb).mul(2);
    m.colorNode = vec4(rgb.mul(varying(c.rgb)).mul(1.0), s.a);
    m.alphaTest = 0.38;
    // a crown is round though its picture is flat
    const x = uv().x.mul(2).sub(1), y = uv().y.mul(1.7).sub(0.75);
    const R3 = varying(vec3(right.x, 0, right.y)), F3 = varying(vec3(f.x, 0, f.y));
    const z = oneMinus(x.mul(x).add(y.mul(y)).mul(0.7)).max(0.08).sqrt();
    m.normalNode = transformNormalToView(normalize(R3.mul(x.mul(0.9)).add(vec3(0, 1, 0).mul(y.mul(0.9).add(0.25))).add(F3.mul(z))));
    m.roughnessNode = float(0.9);
    m.metalnessNode = float(0);
    m.aoNode = smoothstep(0.0, 0.7, uv().y).mul(0.5).add(0.5);
    m.emissiveNode = rgb.mul(varying(c.rgb)).mul(lampLight(positionWorld, positionWorld.y.sub(varying(a.y))));
    return m;
  }

  update(camera: THREE.PerspectiveCamera, force = false): void {
    if (!this.count) return;
    const e = camera.position, dir = camera.getWorldDirection(new THREE.Vector3());
    this.eye.value.copy(e);
    if (!force && this.last.distanceTo(e) < 3 && this.lastDir.dot(dir) > 0.985) return;
    this.last.copy(e);
    this.lastDir.copy(dir);
    const d = this.data, n = this.count, k = new Int32Array(this.batches.length), far = this.far.ids.array as Float32Array;
    const zoom = Math.tan((25 * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360);
    const r0 = this.reach[0] * zoom, r1 = this.reach[1] * zoom;
    // what lies well outside the view is left out, apart from what is near enough to throw a shadow into it
    const half = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * Math.hypot(1, camera.aspect)) + 0.25, cosH = Math.cos(Math.min(half, Math.PI));
    let m = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 12, dx = d[o] - e.x, dy = d[o + 1] + d[o + 3] * 0.5 - e.y, dz = d[o + 2] - e.z, L = Math.hypot(dx, dy, dz);
      if (L > 90 && dx * dir.x + dy * dir.y + dz * dir.z < cosH * L) continue;
      const level = L < r0 ? 0 : L < r1 ? 1 : 2;
      if (level < 2) {
        const b = (d[o + 5] * VARS + d[o + 6]) * 2 + level;
        if (k[b] < this.batches[b].cap) { (this.batches[b].ids.array as Float32Array)[k[b]++] = i; continue; }
        const b2 = b + 1;
        if (level === 0 && k[b2] < this.batches[b2].cap) { (this.batches[b2].ids.array as Float32Array)[k[b2]++] = i; continue; }
      }
      far[m++] = i;
    }
    this.batches.forEach((b, i) => {
      b.mesh.visible = k[i] > 0;
      (b.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = k[i];
      if (k[i]) b.ids.needsUpdate = true;
    });
    (this.far.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = m;
    this.far.ids.needsUpdate = true;
  }
}

