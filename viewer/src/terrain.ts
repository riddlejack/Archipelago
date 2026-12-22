// The ground: three rings of survey, near to horizon, drawn as patches that get finer toward the eye.
import * as THREE from 'three/webgpu';
import {
  Discard, Fn, If, abs, attribute, cameraPosition, cross, dot, float, floor, fract, int, ivec2, length, max, mix, normalize, oneMinus, positionLocal, positionWorld,
  property, select, smoothstep, step, texture, textureLoad, transformNormalToView, vec2, vec3, vec4,
} from './nodes';
import type { Ring, Source, WorldDoc } from './load';
import { noiseTexture } from './noise';
import { lampLight } from './lamplight';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const Q = 32; // quads along a patch
const MAX_PATCHES = 420;

/** metres one tile of each layer covers (the order is photocopy/surface.py's) */
export const TILE = [2.6, 2.2, 3.2, 3.0, 3.2, 3.0, 7.0, 1.6, 7.0, 6.0, 3.2, 3.0, 2.0, 1.8, 5.0, 1.2];

export interface Layers { albedo: THREE.DataArrayTexture; relief: THREE.DataArrayTexture }

class RingMesh {
  readonly mesh: THREE.Mesh;
  readonly slot: THREE.InstancedBufferAttribute;
  readonly geo: THREE.InstancedBufferGeometry;
  readonly heightTex: THREE.DataTexture;
  readonly classTex: THREE.DataTexture;
  count = 0;

  constructor(readonly ring: Ring, readonly h: Float32Array, readonly inner: Ring | null, colour: THREE.Texture, classes: Uint8Array, sky: ImageData | null, layers: Layers,
    marks: THREE.Texture | null, readonly index: number) {
    const n = ring.height.n;
    this.heightTex = new THREE.DataTexture(h, n, n, THREE.RedFormat, THREE.FloatType);
    this.heightTex.needsUpdate = true;
    this.classTex = new THREE.DataTexture(classes, ring.classes.n, ring.classes.n, THREE.RedFormat, THREE.UnsignedByteType);
    this.classTex.needsUpdate = true;

    this.geo = new THREE.InstancedBufferGeometry();
    const p: number[] = [], idx: number[] = [], m = Q + 3;
    for (let j = -1; j <= Q + 1; j++) for (let i = -1; i <= Q + 1; i++) {
      const edge = i < 0 || j < 0 || i > Q || j > Q;
      p.push(Math.min(Math.max(i, 0), Q) / Q, edge ? 1 : 0, Math.min(Math.max(j, 0), Q) / Q);
    }
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) {
      const a = j * m + i;
      idx.push(a, a + m, a + 1, a + 1, a + m, a + m + 1);
    }
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    this.geo.setIndex(idx);
    this.slot = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PATCHES * 3), 3);
    this.slot.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('cellAt', this.slot);
    this.geo.instanceCount = 0;

    const mat = new THREE.MeshStandardNodeMaterial();
    const patch = attribute('cellAt', 'vec3') as N;
    const xz = patch.xy.add(positionLocal.xz.mul(patch.z));
    mat.positionNode = Fn(() => {
      const w = vec2(xz).toVar();
      return vec3(w.x, this.heightNode(w).sub(positionLocal.y.mul(patch.z.mul(0.04).add(0.3))), w.y);
    })();
    groundMaterial(mat, this, colour, normals(h, n, ring.cell, sky), layers, marks);
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = index < 2;
  }

  /** Ground height at xz, as the mesh draws it. */
  heightNode(xz: N): N {
    const { cx, cz, half, cell } = this.ring, n = this.ring.height.n;
    const f = xz.sub(vec2(cx - half, cz - half)).div(cell).sub(0.5).clamp(0, n - 1.001).toVar();
    const i = ivec2(floor(f)).toVar(), t = fract(f).toVar();
    const at = (a: number, b: number) => textureLoad(this.heightTex, i.add(ivec2(a, b)), int(0)).r;
    return mix(mix(at(0, 0), at(1, 0), t.x), mix(at(0, 1), at(1, 1), t.x), t.y);
  }

  height(x: number, z: number): number {
    const { cx, cz, half, cell } = this.ring, n = this.ring.height.n;
    const u = Math.min(n - 1.001, Math.max(0, (x - cx + half) / cell - 0.5)), v = Math.min(n - 1.001, Math.max(0, (z - cz + half) / cell - 0.5));
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * n + i, h = this.h;
    return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + n] * (1 - a) + h[k + n + 1] * a) * b;
  }

  holds(x: number, z: number): boolean {
    const m = this.ring.cell;
    return Math.abs(x - this.ring.cx) < this.ring.half - m && Math.abs(z - this.ring.cz) < this.ring.half - m;
  }

  select(eye: THREE.Vector3, detail: number): void {
    const r = this.ring, out = this.slot.array as Float32Array, inner = this.inner;
    let n = 0;
    const visit = (x: number, z: number, s: number): void => {
      if (inner) {
        const m = inner.half - inner.cell * 3;
        if (x > inner.cx - m && z > inner.cz - m && x + s < inner.cx + m && z + s < inner.cz + m) return;
      }
      const dx = Math.max(x - eye.x, 0, eye.x - x - s), dz = Math.max(z - eye.z, 0, eye.z - z - s);
      const dy = Math.max(0, eye.y - this.height(x + s / 2, z + s / 2) - s * 0.5);
      const d = Math.hypot(dx, dz, dy);
      if (s / Q > r.cell * 0.99 && s > d * detail && n < MAX_PATCHES - 4) {
        const h = s / 2;
        visit(x, z, h); visit(x + h, z, h); visit(x, z + h, h); visit(x + h, z + h, h);
        return;
      }
      if (n >= MAX_PATCHES) return;
      out[n * 3] = x; out[n * 3 + 1] = z; out[n * 3 + 2] = s;
      n++;
    };
    visit(r.cx - r.half, r.cz - r.half, r.half * 2);
    this.count = n;
    this.geo.instanceCount = n;
    this.slot.needsUpdate = true;
  }
}

/** x and z of the ground's normal, and how much sky it sees. */
function normals(h: Float32Array, n: number, cell: number, sky: ImageData | null): THREE.DataTexture {
  const out = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    const gx = (h[j * n + Math.min(n - 1, i + 1)] - h[j * n + Math.max(0, i - 1)]) / (2 * cell), gz = (h[Math.min(n - 1, j + 1) * n + i] - h[Math.max(0, j - 1) * n + i]) / (2 * cell);
    const l = 1 / Math.hypot(gx, 1, gz);
    out[k * 4] = 127.5 - gx * l * 127.5;
    out[k * 4 + 1] = 127.5 - gz * l * 127.5;
    out[k * 4 + 2] = sky ? sky.data[k * 4] : 255;
    out[k * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(out, n, n);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** One close-up layer at a place: relative colour (1 = none) and tilt, looked up on the plane that faces the surface. */
export function sampleLayer(layers: Layers, uv: N, id: N): { tint: N; relief: N } {
  const k = int(id).toVar(); // held as a whole number: read twice, WebGPU was given it once as a float
  const a = texture(layers.albedo, uv).depth(k).rgb;
  const r = texture(layers.relief, uv).depth(k).rgb;
  return { tint: a.mul(a).mul(4), relief: vec3(r.xy.mul(2).sub(1), r.z) };
}

function groundMaterial(mat: THREE.MeshStandardNodeMaterial, g: RingMesh, colour: THREE.Texture, normal: THREE.DataTexture, L: Layers, marks: THREE.Texture | null): void {
  const { cx, cz, half } = g.ring, cn = g.ring.classes.n;
  const uvOf = (p: N) => p.sub(vec2(cx - half, cz - half)).div(half * 2);
  const tiles = new THREE.DataTexture(new Float32Array(TILE.flatMap((t) => [t, 0, 0, 0])), 16, 1, THREE.RGBAFormat, THREE.FloatType);
  tiles.needsUpdate = true;

  // the colour is worked out first and leaves the rest for the lighting to pick up
  const pN = property('vec3', 'gN'), pR = property('float', 'gR'), pS = property('float', 'gS'), pC = property('vec3', 'gC');
  mat.colorNode = Fn(() => {
    const p = positionWorld.toVar();
    const uv = uvOf(p.xz).toVar();
    if (g.inner) {
      const o = g.inner, m = o.half - o.cell * 1.5;
      If(max(abs(p.x.sub(o.cx)), abs(p.z.sub(o.cz))).lessThan(m), () => { Discard(); });
    }
    const nt = texture(normal, uv).toVar();
    const nx = nt.x.mul(2).sub(1), nz = nt.y.mul(2).sub(1);
    const n = normalize(vec3(nx, max(oneMinus(nx.mul(nx)).sub(nz.mul(nz)), 0.02).sqrt(), nz)).toVar();
    const dist = length(p.sub(cameraPosition)).toVar();

    // which two materials meet here, and where between them
    const f = uv.mul(cn).sub(0.5).toVar(), i0 = floor(f), t = fract(f).toVar();
    const id = (a: number, b: number) => floor(textureLoad(g.classTex, ivec2(i0).add(ivec2(a, b)).clamp(ivec2(0), ivec2(cn - 1)), int(0)).r.mul(255).add(0.5));
    const a = id(0, 0).toVar(), b = id(1, 0).toVar(), c = id(0, 1).toVar(), d = id(1, 1).toVar();
    const wa = oneMinus(t.x).mul(oneMinus(t.y)), wb = t.x.mul(oneMinus(t.y)), wc = oneMinus(t.x).mul(t.y), wd = t.x.mul(t.y);
    const main = select(t.y.lessThan(0.5), select(t.x.lessThan(0.5), a, b), select(t.x.lessThan(0.5), c, d)).toVar();
    const same = (q: N) => step(abs(q.sub(main)), 0.5);
    const w = wa.mul(same(a)).add(wb.mul(same(b))).add(wc.mul(same(c))).add(wd.mul(same(d))).toVar();
    const other = select(same(a).lessThan(0.5), a, select(same(b).lessThan(0.5), b, select(same(c).lessThan(0.5), c, d))).toVar();

    const near = smoothstep(420, 30, dist).toVar(), mid = smoothstep(3500, 300, dist).toVar();
    // rock and other steep ground is dressed from the side it faces
    const side = normalize(vec3(n.z, 0, n.x.negate()).add(vec3(1e-4, 0, 0)));
    const steep = smoothstep(0.80, 0.62, n.y).toVar();
    const wall = vec2(dot(p, side), p.y.negate());
    const flat = p.xz;
    const layer = (q: N) => {
      const s = textureLoad(tiles, ivec2(int(q), 0), int(0)).r;
      const cuv = mix(flat, wall, step(0.5, steep)).div(s);
      const A = sampleLayer(L, cuv, int(q));
      const B = sampleLayer(L, cuv.mul(0.137).add(0.31), int(q));
      const tint = mix(vec3(1), A.tint, near).mul(mix(vec3(1), B.tint, mid.mul(0.75)));
      const rel = A.relief.xy.mul(near).add(B.relief.xy.mul(mid).mul(0.7));
      return { tint, rel, rough: mix(float(0.9), A.relief.z, near) };
    };
    const M = layer(main), O = layer(other);
    const k = smoothstep(0.42, 0.58, oneMinus(w)).mul(step(w, 0.999)).toVar();
    const tint = mix(M.tint, O.tint, k), rel = mix(M.rel, O.rel, k).toVar();
    const rough = mix(M.rough, O.rough, k).toVar();

    const big = texture(noiseTexture(), p.xz.div(97)).r.sub(0.5).mul(0.22).add(texture(noiseTexture(), p.xz.div(23)).b.sub(0.5).mul(0.12)).mul(mid).add(1);
    const col = texture(colour, uv).rgb.mul(tint).mul(big).toVar();
    if (marks) {
      const m = texture(marks, uv).toVar();
      const worn = smoothstep(0.25, 0.65, texture(noiseTexture(), p.xz.div(3.1)).b).mul(0.5).add(0.5);
      col.assign(mix(col, vec3(0.62, 0.62, 0.60), m.r.mul(worn).mul(0.85)));
      col.assign(mix(col, vec3(0.60, 0.36, 0.05), m.g.mul(worn).mul(0.85)));
    }
    const up = n, tx = normalize(cross(up, vec3(0, 0, 1)).add(vec3(1e-5, 0, 0))), tz = cross(tx, up);
    const nn = mix(normalize(up.add(tx.mul(rel.x)).add(tz.mul(rel.y))), normalize(up.add(side.mul(rel.x)).add(vec3(0, -1, 0).mul(rel.y))), step(0.5, steep));
    pN.assign(nn);
    pR.assign(rough);
    pS.assign(nt.z);
    pC.assign(col);
    return vec4(col, 1);
  })();
  mat.normalNode = transformNormalToView(pN);
  mat.roughnessNode = pR;
  mat.aoNode = pS;
  mat.metalnessNode = float(0);
  if (!g.inner) mat.emissiveNode = pC.mul(lampLight(positionWorld));
}

export class Terrain {
  readonly group = new THREE.Group();
  readonly rings: RingMesh[] = [];
  private last = new THREE.Vector3(1e9, 0, 0);

  static async load(src: Source, doc: WorldDoc, layers: Layers): Promise<Terrain> {
    const t = new Terrain();
    const marks = doc.marks ? src.texture(doc.marks, false) : Promise.resolve(null);
    const parts = await Promise.all(doc.rings.map(async (r) => {
      const [h, colour, cls, sky] = await Promise.all([src.heights(r.height), src.texture(r.colour, true), src.bin(r.classes.file), r.sky ? src.bitmap(r.sky) : null]);
      let id: ImageData | null = null;
      if (sky) {
        const c = new OffscreenCanvas(sky.width, sky.height), g = c.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(sky, 0, 0);
        id = g.getImageData(0, 0, sky.width, sky.height);
      }
      return { r, h, colour, cls: new Uint8Array(cls), id };
    }));
    const mk = await marks;
    parts.forEach((p, i) => {
      const m = new RingMesh(p.r, p.h, i ? parts[i - 1].r : null, p.colour, p.cls, p.id, layers, i === 0 ? mk : null, i);
      t.rings.push(m);
      t.group.add(m.mesh);
    });
    return t;
  }

  height(x: number, z: number): number {
    for (const r of this.rings) if (r.holds(x, z)) return r.height(x, z);
    return this.rings[this.rings.length - 1].height(x, z);
  }

  /** Is this spot of the near ring a given material? */
  classAt(x: number, z: number): number {
    const r = this.rings[0], n = r.ring.classes.n;
    if (!r.holds(x, z)) return -1;
    const i = Math.floor(((x - r.ring.cx + r.ring.half) / (2 * r.ring.half)) * n), j = Math.floor(((z - r.ring.cz + r.ring.half) / (2 * r.ring.half)) * n);
    return (r.classTex.image.data as Uint8Array)[j * n + i];
  }

  update(eye: THREE.Vector3, detail = 1.1): void {
    if (this.last.distanceTo(eye) < 1.5) return;
    this.last.copy(eye);
    for (const r of this.rings) r.select(eye, detail);
  }

  /** Is the way toward d open, ground only? */
  clear(o: THREE.Vector3, d: THREE.Vector3): boolean {
    for (let t = 20; t < 60000; t *= 1.05) if (o.y + d.y * t < this.height(o.x + d.x * t, o.z + d.z * t)) return false;
    return true;
  }

  /** First ground along a ray. */
  hit(o: THREE.Vector3, d: THREE.Vector3, far = 60000): THREE.Vector3 | null {
    let t = 0.2, prev = 0;
    const p = new THREE.Vector3();
    while (t < far) {
      p.copy(o).addScaledVector(d, t);
      if (p.y < this.height(p.x, p.z)) {
        let a = prev, b = t;
        for (let i = 0; i < 20; i++) {
          const m = (a + b) / 2;
          p.copy(o).addScaledVector(d, m);
          if (p.y < this.height(p.x, p.z)) b = m; else a = m;
        }
        return p.copy(o).addScaledVector(d, b);
      }
      prev = t;
      t += Math.max(0.4, t * 0.012);
    }
    return null;
  }
}
