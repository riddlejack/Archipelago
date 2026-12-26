// The houses of a great city that have no front of their own (photocopy/farhouses.py). From the air a town is its houses all the way out, and the nine thousand that
// are raised in full are used up within a mile or two of the middle of Manhattan. These are plain: four walls, a flat or a sloping roof, rows of
// windows that turn into their own mean as they grow too small to see, and light in some of them after dark. Two dozen bytes each, drawn a square kilometre at a time.
import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, float, floor, fract, fwidth, hash, max, mix, normalize, positionWorld, property, select, smoothstep, step, texture, transformNormalToView, varying, vec2, vec3, vec4 } from './nodes';
import { solid, stands } from './casters';
import type { Horizon } from './horizon';
import { indoors, lampLight } from './lamplight';
import type { Source } from './load';
import { noiseTexture } from './noise';
import { Skyline } from './skyline';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** `cells`: which square, its first house and how many, the lowest foot and the highest ridge in it */
export interface FarHousesDoc { file: string; n: number; base: number; step: number; fine: number; cell: number; cells: [number, number, number, number, number, number][] }

const COLUMNS = 12, DEEP = 2.5; // how far the walls go on under the ground
const ROOM = 6, WIDE = 1450; // metres, squares a side: how finely it is known for flying what stands where
const LIT = 0.42, GLOW = 0.32; // of all windows, those lit after dark, and how bright a room is seen from outside

/** One house: at each corner how far along and across (-1 to 1), and how high (0 foot, 1 eaves, 2 ridge); and which way its face looks (1 along, 2 across, 3 a slope of the roof; less than nothing the other way). */
function shape(): { corner: Float32Array; index: Uint16Array } {
  const out: number[] = [], index: number[] = [];
  const face = (c: number[][], look: number): void => {
    // (wound so that it is seen from outside)
    const at = c.map(([a, b, l]) => new THREE.Vector3(a, l * 0.6, b)), n = at[1].clone().sub(at[0]).cross(at[2].clone().sub(at[0])), s = Math.sign(look);
    const wrong = (Math.abs(look) === 1 ? n.x : Math.abs(look) === 2 ? n.z : n.y * s) * s < 0, first = out.length / 4;
    for (const q of wrong ? [...c].reverse() : c) out.push(...q, look);
    for (let i = 2; i < c.length; i++) index.push(first, first + i - 1, first + i);
  };
  for (const s of [-1, 1]) {
    face([[-1, s, 0], [1, s, 0], [1, s, 1], [-1, s, 1]], 2 * s);
    face([[s, -1, 0], [s, 1, 0], [s, 1, 1], [s, 0, 2], [s, -1, 1]], s);
    face([[-1, s, 1], [1, s, 1], [1, 0, 2], [-1, 0, 2]], 3 * s);
  }
  return { corner: new Float32Array(out), index: new Uint16Array(index) };
}

function material(d: FarHousesDoc): THREE.MeshStandardNodeMaterial {
  const mat = solid(new THREE.MeshStandardNodeMaterial({ metalness: 0 })), K = 65535;
  mat.name = 'far houses';
  const corner = attribute('corner', 'vec4') as N, A = (attribute('stands', 'vec4') as N).mul(K), B = (attribute('built', 'vec4') as N).mul(K), C = (attribute('looks', 'vec4') as N).mul(K);
  const turn = B.z.mul(Math.PI / K), along = vec2(turn.cos(), turn.sin()), across = vec2(turn.sin().negate(), turn.cos()), half = B.xy.mul(d.fine / 2), high = A.w.mul(d.fine), ridge = B.w.mul(d.fine), eaves = high.sub(ridge);
  const look = corner.w, way = look.sign(), level = corner.z;
  const y = select(level.lessThan(0.5), float(-DEEP), select(level.lessThan(1.5), eaves, high));
  mat.positionNode = Fn(() => {
    const p = A.xy.mul(d.step).sub(32768 * d.step).add(along.mul(corner.x.mul(half.x))).add(across.mul(corner.y.mul(half.y)));
    return vec3(p.x, A.z.mul(d.fine).add(d.base).add(y), p.y);
  })();
  const facing = varying(Fn(() => {
    const flat = select(abs(look).lessThan(1.5), along, across).mul(way), up = select(abs(look).greaterThan(2.5), half.y, float(0));
    return normalize(vec3(flat.x.mul(select(up.greaterThan(0), ridge, float(1))), up, flat.y.mul(select(up.greaterThan(0), ridge, float(1)))));
  })()) as N;
  const paint = (q: N): N => { const r = floor(q.div(2048)), g = floor(q.sub(r.mul(2048)).div(32)), b = q.sub(r.mul(2048)).sub(g.mul(32)), c = vec3(r.div(31), g.div(63), b.div(31)); return c.mul(c); };
  const wall = varying(paint(C.x)) as N, roof = varying(paint(C.y)) as N, own = C.z.div(K);
  // metres along the wall from its middle, metres over the ground, and which face it is
  const at = varying(vec3(select(abs(look).lessThan(1.5), corner.y.mul(half.y), corner.x.mul(half.x)), y, look)) as N;
  // the floors and bays it is laid out in, its eaves, and a number of its own
  const plan = varying(vec4(eaves.div(max(floor(eaves.div(high).mul(C.w).add(0.5)), 1)), mix(float(2.1), float(4.3), fract(own.mul(7.7))), eaves, own)) as N;
  const pN = property('vec3', 'fhN'), pR = property('float', 'fhR'), pE = property('vec3', 'fhE');
  mat.colorNode = Fn(() => {
    const p = positionWorld.toVar(), n = normalize(facing).toVar(), kind = abs(at.z).toVar(), seed = plan.w.toVar(), up = step(2.5, kind).toVar();
    const q = vec2(at.x.div(plan.y), at.y.div(plan.x)).toVar(), px = max(fwidth(q), vec2(1e-4)).toVar(), id = floor(q).toVar();
    const share = vec2(mix(float(0.34), float(0.62), fract(seed.mul(13.1))), mix(float(0.42), float(0.6), fract(seed.mul(5.3)))).toVar(); // of a bay and a floor that is glass
    // how much of this pixel is window: the square itself near by, its share of the wall where a pixel holds a whole one
    const f = abs(fract(q).sub(0.5)), part = smoothstep(px.mul(0.6).add(share.mul(0.5)), share.mul(0.5).sub(px.mul(0.6)), f), both = mix(part, share, smoothstep(0.45, 1.1, px));
    const glass = both.x.mul(both.y).mul(step(0.4, at.y)).mul(step(at.y, plan.z.sub(0.35))).mul(up.oneMinus()).toVar();
    // near by a window has a pale surround and sill, a bar across, and as often as not a blind or a curtain in it
    const near = smoothstep(0.35, 0.08, px.y).mul(up.oneMinus()).toVar(), rim = vec2(0.11, 0.13).div(vec2(plan.y, plan.x)), wide = smoothstep(px.mul(0.6).add(share.mul(0.5)).add(rim), share.mul(0.5).add(rim).sub(px.mul(0.6)), f);
    const own = hash(id.x.mul(31).add(id.y.mul(7)).add(at.z.mul(71)).add(floor(seed.mul(4096)).mul(3)).add(9e4)).toVar(), h = fract(q.y).sub(0.5).div(share.y).add(0.5).toVar();
    const bar = smoothstep(px.y.div(share.y).mul(0.6).add(0.035), 0.035, abs(h.sub(0.5))).mul(glass).mul(near), blind = step(0.42, own).mul(smoothstep(-0.03, 0.03, h.sub(own.mul(1.5).fract()))).mul(glass).mul(near).mul(0.55);
    const frame = max(wide.x.mul(wide.y).mul(step(0.4, at.y)).mul(step(at.y, plan.z.sub(0.35))).sub(glass), 0).mul(near).add(bar).toVar(), eaves = smoothstep(0.62, 0.5, plan.z.sub(at.y)).mul(up.oneMinus()).mul(smoothstep(0.5, 0.15, fwidth(at.y)));
    const spots = texture(noiseTexture(), p.xz.add(p.y).div(37)).toVar();
    const plain = mix(wall, roof, up).mul(fract(seed.mul(3.3)).mul(0.24).add(0.88)).mul(spots.g.sub(0.5).mul(mix(float(0.12), float(0.5), up)).add(1)).mul(mix(smoothstep(-1, 9, at.y).mul(0.25).add(0.75), float(1), up));
    const lit = step(hash(id.x.add(id.y.mul(57)).add(at.z.mul(131)).add(floor(seed.mul(4096)).mul(17)).add(5e4)), float(LIT)), light = mix(lit, float(LIT), smoothstep(0.5, 1.3, max(px.x, px.y))).toVar();
    pN.assign(n);
    pR.assign(mix(float(0.92), float(0.3), glass));
    pE.assign(vec3(1, 0.74, 0.44).mul(glass).mul(light).mul(indoors).mul(GLOW).add(plain.mul(glass.oneMinus()).mul(lampLight(p, at.y))));
    const trim = mix(vec3(0.62, 0.6, 0.56), plain.mul(0.62), step(0.6, fract(seed.mul(29.7)))).toVar();
    const pane = mix(vec3(0.06, 0.07, 0.082), vec3(0.42, 0.4, 0.36), blind);
    return vec4(mix(mix(mix(plain, trim, eaves.mul(0.7)), pane, glass.mul(0.9)), trim, frame), 1);
  })();
  mat.normalNode = transformNormalToView(pN);
  mat.roughnessNode = pR;
  mat.emissiveNode = pE;
  return mat;
}

const square = (x: number, z: number): number => { const i = Math.floor(x / ROOM + WIDE / 2), j = Math.floor(z / ROOM + WIDE / 2); return i >= 0 && j >= 0 && i < WIDE && j < WIDE ? j * WIDE + i : -1; };

export class FarHouses {
  readonly group = stands(new THREE.Group());
  /** the same by the block, the nearer houses and the landmarks with them (App.load) */
  readonly skyline = new Skyline();
  private tops: Int16Array | null = null; // decimetres, in squares of ROOM over the whole of it
  private readonly cells: { mesh: THREE.Mesh; box: THREE.Box3; big: Float32Array }[] = [];

  static async load(src: Source, d: FarHousesDoc | undefined): Promise<FarHouses> {
    const out = new FarHouses();
    if (!d) return out;
    const Q = new Uint16Array(await src.bin(d.file)), { corner, index } = shape(), mat = material(d), corners = new THREE.BufferAttribute(corner, 4), ix = new THREE.BufferAttribute(index, 1);
    out.tops = new Int16Array(WIDE * WIDE).fill(-32768);
    for (let o = 0; o + COLUMNS <= Q.length; o += COLUMNS) {
      const x = (Q[o] - 32768) * d.step, z = (Q[o + 1] - 32768) * d.step, a = (Q[o + 4] * d.fine) / 2, b = (Q[o + 5] * d.fine) / 2, t = (Q[o + 6] / 65535) * Math.PI, s = Math.sin(t), c = Math.cos(t), top = Math.round((d.base + (Q[o + 2] + Q[o + 3]) * d.fine) * 10);
      { const r = Math.hypot(a, b); out.skyline.take(x - r, z - r, x + r, z + r, top / 10); }
      const m = Math.ceil((2 * a) / 4) + 1, n = Math.ceil((2 * b) / 4) + 1;
      for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const u = a * ((2 * i) / (m - 1) - 1), v = b * ((2 * j) / (n - 1) - 1), k = square(x + u * c - v * s, z + u * s + v * c); if (k >= 0) out.tops[k] = Math.max(out.tops[k], top); }
    }
    for (const [i, j, first, n, lo, hi] of d.cells) {
      const g = new THREE.InstancedBufferGeometry(), big = new Float32Array(n), own = [0, 4, 8].map((c) => {
        const a = new Uint16Array(n * 4);
        for (let k = 0; k < n; k++) for (let b = 0; b < 4; b++) a[k * 4 + b] = Q[(first + k) * COLUMNS + c + b];
        return new THREE.InstancedBufferAttribute(a, 4, true);
      });
      // (they come with the largest first)
      for (let k = 0; k < n; k++) { const o = (first + k) * COLUMNS; big[k] = Math.cbrt(Q[o + 3] * Q[o + 4] * Q[o + 5]) * d.fine; }
      ['stands', 'built', 'looks'].forEach((name, k) => g.setAttribute(name, own[k]));
      g.setAttribute('corner', corners);
      g.setAttribute('position', corners);
      g.setIndex(ix);
      g.instanceCount = n;
      const box = new THREE.Box3(new THREE.Vector3(i * d.cell - 60, lo - DEEP, j * d.cell - 60), new THREE.Vector3((i + 1) * d.cell + 60, hi, (j + 1) * d.cell + 60));
      g.boundingBox = box;
      g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(g, mat);
      mesh.receiveShadow = true;
      out.cells.push({ mesh, box, big });
      out.group.add(mesh);
    }
    return out;
  }

  /** How high the house is that stands here: one flies over it, not into it. */
  over(x: number, z: number): number { const k = this.tops ? square(x, z) : -1, y = k < 0 ? -32768 : this.tops![k]; return y > -32768 ? y / 10 : -Infinity; }

  /** Leave out what the land and the nearer houses hide, and what is smaller than a pixel or so; `pixel`: metres across one, a metre off. */
  update(eye: THREE.Vector3, pixel: number, land: Horizon | null): void {
    for (const { mesh, box: { min: a, max: b }, big } of this.cells) {
      mesh.visible = !land?.hides(a.x, a.z, b.x, b.z, b.y);
      if (!mesh.visible) continue;
      const least = Math.hypot(Math.max(a.x - eye.x, 0, eye.x - b.x), Math.max(a.y - eye.y, 0, eye.y - b.y), Math.max(a.z - eye.z, 0, eye.z - b.z)) * pixel * 1.2;
      let lo = 0, hi = big.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (big[m] > least) lo = m + 1; else hi = m; }
      (mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = lo;
      mesh.visible = lo > 0;
    }
  }
}
