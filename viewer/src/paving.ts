// Kerbs, pavements and the paint on the road. photocopy/paving.py gives them as lines: along each kerb a row of points with
// how broad the pavement is and how high, and for the paint a list of strips. Pavements are laid along their street, as
// they are built: the joints run with the kerb and square to it, not with the compass.
import * as THREE from 'three/webgpu';
import {
  Discard, Fn, abs, attribute, cameraPosition, dFdx, dFdy, dot, float, floor, fract, fwidth, int, length, max, min, mix, normalize, oneMinus, positionWorld, property, select, sign, sin, smoothstep, step, texture, uniformArray,
  transformNormalToView, vec2, vec3, vec4,
} from './nodes';
import { lampLight } from './lamplight';
import { noiseTexture } from './noise';
import { sampleLayer, type Layers, type Terrain } from './terrain';
import { CROWN, clear, layPaint, layRoad, smear, type CarriageDoc } from './carriage';
import { Surfaces, type Surface } from './materials';
import type { Ground } from './roads';
import type { Ring, Source, WorldDoc } from './load';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface PavingDoc { carriage?: CarriageDoc; skins?: { steep: number; list: Surface[] }; /** the library's material for each kind of pavement */ laid?: (string | null)[]; points: number; kerbs: string; strips: number; paint: string; /** first point, how many, surface, tint, the kerb's two colours, length of a painted band, a number of its own */ runs: number[][] }

const POINT = 8, TILE = 128;
/** the kerb stone's width, and the channel water runs in before it */
const STONE = 0.15, CHANNEL = 0.32;
/** plain concrete among the close-up layers */
const FINE = 23;

/** Triangles gathered by where they are, so that what is behind one's back is not drawn. */
class Tiles {
  private readonly m = new Map<string, { v: Record<string, number[]>; index: number[]; n: number }>();
  constructor(private readonly names: [string, number][]) {}
  at(x: number, z: number): { v: Record<string, number[]>; index: number[]; n: number } {
    const k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`;
    let t = this.m.get(k);
    if (!t) this.m.set(k, (t = { v: Object.fromEntries(this.names.map(([n]) => [n, []])), index: [], n: 0 }));
    return t;
  }
  meshes(mat: THREE.Material): THREE.Mesh[] {
    return [...this.m.values()].map((t) => {
      const g = new THREE.BufferGeometry();
      for (const [n, size] of this.names) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(t.v[n]), size));
      g.setIndex(t.index);
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      return m;
    });
  }
}

export class Paving {
  readonly group = new THREE.Group();
  private up: Uint8Array | null = null;
  private road: Float32Array | null = null;
  private readonly n = 2048;
  private ring!: Ring;

  static async load(src: Source, doc: WorldDoc, terrain: Terrain, layers: Layers): Promise<Paving> {
    const p = new Paving(), d = doc.paving;
    p.ring = doc.rings[0];
    if (!d) return p;
    const c = doc.roads ? d.carriage : undefined;
    const [kerbs, paint, road, index, S] = await Promise.all([src.bin(d.kerbs), src.bin(d.paint), c && src.bin(c.at), c && src.bin(c.index), d.skins && Surfaces.load(src, d.skins.list, d.skins.steep)]);
    p.up = new Uint8Array(p.n * p.n);
    if (c && S) {
      const r = layRoad(new Float32Array(road!), new Uint32Array(index!), c, terrain, doc.roads!, S, layers);
      p.group.add(...r.meshes);
      p.rise(r.rise, r.index);
      terrain.sink((x, z) => p.under(x, z), 0.14);
    }
    if (d.points) p.lay(new Float32Array(kerbs), d.runs, terrain, layers, S ?? null, d.laid ?? []);
    if (d.strips && S) p.group.add(...layPaint(new Float32Array(paint), (x, z) => terrain.height(x, z) + p.crown(x, z), S));
    return p;
  }

  /** How far the pavement stands over the ground here, or the road, which is never more than CROWN. */
  lift(x: number, z: number): number {
    if (!this.up) return 0;
    const { cx, cz, half } = this.ring, s = this.n / (half * 2), i = Math.floor((x - cx + half) * s), j = Math.floor((z - cz + half) * s);
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? 0 : this.up[j * this.n + i] / 500 || this.crown(x, z);
  }

  private lay(P: Float32Array, runs: number[][], ground: Ground, layers: Layers, S: Surfaces | null, skins: (string | null)[]): void {
    const tiles = new Tiles([['position', 3], ['normal', 3], ['at', 4], ['kerbA', 4], ['kerbB', 4], ['tint', 4]]);
    const up = this.up!, { cx, cz, half } = this.ring, cells = this.n / (half * 2);
    const mark = (x: number, z: number, h: number): void => {
      const i = Math.floor((x - cx + half) * cells), j = Math.floor((z - cz + half) * cells);
      if (i >= 0 && j >= 0 && i < this.n && j < this.n) up[j * this.n + i] = Math.max(up[j * this.n + i], Math.round(h * 500));
    };
    for (const [first, count, surface, r, g, b, kr, kg, kb, lr, lg, lb, band, seed] of runs) {
      // a lane paved from wall to wall, or across a square, has neither kerb nor channel
      let flat = true;
      for (let i = first; i < first + count && flat; i++) flat = P[i * POINT + 5] < 0.05;
      for (let i = first; i < first + count - 1; i++) {
        const o = i * POINT, q = o + POINT, t = tiles.at(P[o], P[o + 1]), base = t.n, more = Math.max(1, Math.ceil(Math.max(P[o + 4], P[q + 4]) / 1.8)), row = 8 + more + 1;
        for (const e of [o, q]) {
          const x = P[e], z = P[e + 1], nx = P[e + 2], nz = P[e + 3], wide = P[e + 4], high = P[e + 5], s = P[e + 6], wall = P[e + 7];
          const end = Math.max(wide, STONE + 0.1), open = wall > 0.5 ? end : Math.max(STONE + 0.05, end - 0.5);
          // the ground's own lie here, which the pavement keeps
          const slope = (ax: number, az: number): number => (ground.height(x + nx * 0.3 + ax, z + nz * 0.3 + az) - ground.height(x + nx * 0.3 - ax, z + nz * 0.3 - az)) / 1.6;
          const ux = -slope(0.8, 0), uz = -slope(0, 0.8), l = Math.hypot(ux, 1, uz);
          const put = (off: number, h: number, part: number, face = false): void => {
            const px = x + nx * off, pz = z + nz * off;
            t.v.position.push(px, ground.height(px, pz) + h, pz);
            if (face) t.v.normal.push(-nx, 0, -nz); else t.v.normal.push(ux / l, 1 / l, uz / l);
            t.v.at.push(s, off, part, surface);
            t.v.kerbA.push(kr, kg, kb, band);
            t.v.kerbB.push(lr, lg, lb, seed);
            t.v.tint.push(r, g, b, wall > 0.5 ? end - off : 9);
            t.n++;
          };
          put(-CHANNEL, 0.006, 0); put(0, 0.022, 0);
          put(0, 0.01, 1, true); put(0.015, high, 1, true);
          put(0.015, high, 2); put(STONE, high, 2);
          for (let m = 0; m <= more; m++) { const off = STONE + ((open - STONE) * m) / more; put(off, high + Math.min(0.05, (off - STONE) * 0.012) - (m ? 0 : 0.004), 3); }
          put(open, high + Math.min(0.05, (open - STONE) * 0.012), 3); put(end, wall > 0.5 ? high + Math.min(0.05, (end - STONE) * 0.012) : -0.05, 3);
        }
        // strips between the two rows; the last is nothing where a wall ends it
        for (const k of [...(flat ? [] : [0, 2, 4]), ...Array.from({ length: more }, (_, m) => 6 + m), 7 + more]) t.index.push(base + k, base + k + row, base + k + 1, base + k + 1, base + k + row, base + k + row + 1);
        const W = P[o + 4], H = P[o + 5], len = Math.hypot(P[q] - P[o], P[q + 1] - P[o + 1]);
        for (let f = 0; f < 1; f += 0.4 / Math.max(len, 0.4)) for (let w = 0.05; w < W; w += 0.4) mark(P[o] + (P[q] - P[o]) * f + P[o + 2] * w, P[o + 1] + (P[q + 1] - P[o + 1]) * f + P[o + 3] * w, H);
      }
    }
    this.group.add(...tiles.meshes(stoneMaterial(layers, S, skins)));
  }

  /** How high the road rises toward its middle, for all who drive on it. */
  private rise(R: Float32Array, index: Uint32Array): void {
    const { cx, cz, half } = this.ring, n = this.n, k = n / (half * 2), road = (this.road = new Float32Array(n * n));
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3];
      const ax = (R[a] - cx + half) * k - 0.5, az = (R[a + 1] - cz + half) * k - 0.5, bx = (R[b] - cx + half) * k - 0.5, bz = (R[b + 1] - cz + half) * k - 0.5, qx = (R[c] - cx + half) * k - 0.5, qz = (R[c + 1] - cz + half) * k - 0.5;
      const det = (bx - ax) * (qz - az) - (qx - ax) * (bz - az);
      if (Math.abs(det) < 1e-6) continue;
      for (let j = Math.max(0, Math.ceil(Math.min(az, bz, qz))); j <= Math.min(n - 1, Math.max(az, bz, qz)); j++) for (let m = Math.max(0, Math.ceil(Math.min(ax, bx, qx))); m <= Math.min(n - 1, Math.max(ax, bx, qx)); m++) {
        const u = ((m - ax) * (qz - az) - (qx - ax) * (j - az)) / det, v = ((bx - ax) * (j - az) - (m - ax) * (bz - az)) / det;
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) road[j * n + m] = R[a + 2] + (R[b + 2] - R[a + 2]) * u + (R[c + 2] - R[a + 2]) * v;
      }
    }
  }

  /** Does the road lie over the ground here, and all round? */
  private under(x: number, z: number): boolean {
    if (!this.road) return false;
    const { cx, cz, half } = this.ring, n = this.n, k = n / (half * 2), i = Math.floor((x - cx + half) * k), j = Math.floor((z - cz + half) * k), r = this.road;
    if (i < 2 || j < 2 || i >= n - 2 || j >= n - 2) return false;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (!(r[(j + a) * n + i + b] > 0)) return false;
    return true;
  }

  /** How far the road stands over the ground here, between the kerbs. */
  crown(x: number, z: number): number {
    if (!this.road) return 0;
    const { cx, cz, half } = this.ring, n = this.n, k = n / (half * 2), u = (x - cx + half) * k - 0.5, v = (z - cz + half) * k - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, r = this.road;
    if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return 0;
    return Math.min(CROWN, (r[j * n + i] * (1 - a) + r[j * n + i + 1] * a) * (1 - b) + (r[(j + 1) * n + i] * (1 - a) + r[(j + 1) * n + i + 1] * a) * b);
  }
}

/** How far one is into the joint between slabs of this size, 0 to 1, and a number for the slab one stands on. `bond` shifts every other row by half. */
const slabs = (p: N, size: N, gap: N, bond: N): { joint: N; id: N } => {
  const row = floor(p.y.div(size.y)), q = vec2(p.x.div(size.x).add(row.mul(bond)), p.y.div(size.y)), f = fract(q), w = fwidth(p).toVar();
  const near = min(f, oneMinus(f)).mul(size), soft = max(w, 0.002);
  const line = (d: N, s: N) => oneMinus(smoothstep(gap.sub(s.mul(0.5)).max(0), gap.add(s), d)).mul(gap.mul(2).div(max(s, gap.mul(2))).min(1));
  return { joint: max(line(near.x, soft.x), line(near.y, soft.y)), id: fract(sin(dot(floor(q), vec2(127.1, 311.7))).mul(43758.5453)) };
};

function stoneMaterial(layers: Layers, S: Surfaces | null, skins: (string | null)[]): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  mat.positionNode = clear(0);
  const pN = property('vec3', 'pvN'), pR = property('float', 'pvR'), pC = property('vec3', 'pvC'), pE = property('vec3', 'pvE');
  mat.colorNode = Fn(() => {
    const at = attribute('at', 'vec4').toVar(), tint = attribute('tint', 'vec4').toVar(), ka = attribute('kerbA', 'vec4').toVar(), kb = attribute('kerbB', 'vec4').toVar();
    const p = positionWorld, s = at.x, t = at.y, part = floor(at.z.add(0.5)), kind = floor(at.w.add(0.5)).toVar(), dist = length(p.sub(cameraPosition)).toVar();
    const is = (k: number) => step(abs(kind.sub(k)), 0.5);
    const flat = select(abs(part.sub(1)).lessThan(0.5), vec2(s, p.y), p.xz).toVar(); // a kerb's face stands up
    const n1 = texture(noiseTexture(), flat.div(3.7)).b, n2 = texture(noiseTexture(), p.xz.div(17)).b, n3 = texture(noiseTexture(), flat.div(0.9)).r;
    const fine = sampleLayer(layers, flat.div(1.7), int(FINE)), rock = sampleLayer(layers, vec2(s, t).div(1.1), int(3));
    // size of a slab, along the street and across it: concrete bays, flagstones, small squares, setts, tar, blocks, stone
    const size = vec2(1.52, 1.52).mul(is(0)).add(vec2(0.9, 0.6).mul(is(1))).add(vec2(0.4, 0.4).mul(is(2))).add(vec2(0.105, 0.105).mul(is(3))).add(vec2(1e4, 1e4).mul(is(4))).add(vec2(0.2, 0.1).mul(is(5))).add(vec2(0.75, 0.5).mul(is(6))).toVar();
    const gap = is(0).mul(0.005).add(is(1).mul(0.004)).add(is(2).mul(0.0035)).add(is(3).mul(0.008)).add(is(5).mul(0.003)).add(is(6).mul(0.005)).add(1e-4).toVar();
    const wob = vec2(n3, n1).sub(0.5).mul(is(3).mul(0.03));
    const J = slabs(vec2(s, t.sub(STONE)).add(wob), size, gap, is(1).add(is(5)).add(is(6)).mul(0.5));
    const vary = is(0).mul(0.10).add(is(1).mul(0.16)).add(is(2).mul(0.12)).add(is(3).mul(0.34)).add(is(5).mul(0.22)).add(is(6).mul(0.2)), shown = smoothstep(130, 25, dist);
    // here and there a slab was taken up and laid again
    const tar = is(4);
    const base = mix(tint.rgb, vec3(0.085, 0.085, 0.087), tar);
    // the library's own slabs, setts and blocks, laid along the street
    const T = { tint: vec3(1).toVar(), slope: vec2(0).toVar(), rough: float(0.86).toVar(), on: 0 };
    if (S && skins.some((q) => q && S.at(q) >= 0)) {
      const which = (uniformArray(Array.from({ length: 7 }, (_, i) => Math.max(0, S.at(skins[i] ?? ''))), 'float') as N).element(int(kind)).toVar(), m = S.fact(S.metres, which).toVar(), q = vec2(s, t.sub(STONE)).div(m).toVar();
      const r = S.read(which, q, dFdx(q), dFdy(q));
      T.tint.assign(r.tint); T.slope.assign(r.slope); T.rough.assign(S.fact(S.rough, which)); T.on = 1;
    }
    const ruled = T.on ? is(0) : float(1); // concrete is poured, and only ruled into squares
    const mended = step(0.93, fract(J.id.mul(17.3))).mul(is(0).add(is(1)).add(is(6)).min(1)).mul(T.on ? is(0) : 1).mul(0.22);
    const walk = base.mul(J.id.sub(0.5).mul(vary).mul(ruled).mul(mix(float(0.35), float(1), shown)).add(1).sub(mended)).mul(oneMinus(J.joint.mul(0.55).mul(ruled)))
      .mul(T.on ? T.tint : mix(mix(vec3(1), fine.tint, 0.8), rock.tint, tar)).toVar();
    // trodden dark, dirt gathered along walls, and old gum
    const gum = smoothstep(0.91, 0.96, texture(noiseTexture(), p.xz.div(9.7)).a).mul(smoothstep(25, 5, dist)).mul(is(0).add(is(1)).add(is(2)).min(1));
    walk.mulAssign(n2.sub(0.5).mul(0.36).add(n1.sub(0.5).mul(0.22)).add(1).mul(oneMinus(gum.mul(0.3))).mul(mix(float(0.72), float(1), smoothstep(0, 0.45, tint.w))));
    // kerb stones a metre long, some painted in bands and the paint worn at the edge
    const stone = slabs(vec2(s, float(0.5)), vec2(mix(float(0.95), float(2.4), is(0)), float(1)), float(0.004), float(0));
    const banded = step(0.01, ka.w), second = step(0.5, fract(s.div(max(ka.w, 0.01).mul(2)))), coat = smoothstep(0.30, 0.52, n3.mul(0.5).add(n1.mul(0.5))).mul(banded);
    const paint_ = mix(ka.rgb.mul(1.35), kb.rgb, second);
    const kerb = mix(ka.rgb.mul(stone.id.sub(0.5).mul(0.24).add(1)).mul(fine.tint), paint_, coat.mul(0.85)).mul(oneMinus(stone.joint.mul(0.5))).mul(n1.sub(0.5).mul(0.3).add(0.98)).toVar();
    kerb.mulAssign(mix(float(1), float(0.72), step(part, 1.5))); // the face takes the splashes
    // the channel: concrete by an American kerb, else the road's own tar under a line of silt
    const silt = smoothstep(-0.22, 0, t.add(n1.sub(0.5).mul(0.2)));
    const channel = mix(vec3(0.082, 0.082, 0.084).mul(rock.tint), vec3(0.24, 0.235, 0.22).mul(fine.tint), is(0)).mul(oneMinus(silt.mul(0.42))).mul(n2.sub(0.5).mul(0.3).add(1));
    const col = select(part.lessThan(0.5), channel, select(part.lessThan(2.5), kerb, walk)).toVar();
    const n = normalize(attribute('normal', 'vec3')).toVar(), rel = mix(fine.relief, rock.relief, tar).xy.mul(smoothstep(60, 6, dist)).mul(0.7);
    // which way the street runs here, and which way is over the pavement
    const px = dFdx(p), py = dFdy(p), sx = dFdx(s), sy = dFdy(s), tx = dFdx(t), ty = dFdy(t), hand = sign(sx.mul(ty).sub(sy.mul(tx)));
    const A = normalize(px.mul(ty).sub(py.mul(tx)).mul(hand).add(vec3(1e-7, 0, 0))), B = normalize(py.mul(sx).sub(px.mul(sy)).mul(hand).add(vec3(0, 0, 1e-7)));
    const lean = A.mul(T.slope.x.negate()).add(B.mul(T.slope.y)).mul(smoothstep(40, 4, dist).mul(0.8).add(0.1)), foot = step(2.5, part).mul(T.on);
    pN.assign(normalize(n.add(mix(vec3(rel.x, 0, rel.y), lean, foot))));
    pR.assign(select(part.lessThan(0.5), float(0.9), select(part.greaterThan(2.5), T.on ? T.rough : float(0.86).sub(is(6).mul(0.22)).sub(is(2).mul(0.06)), float(0.82))));
    Discard(part.lessThan(0.5).and(kind.greaterThan(0.5)).and(float(T.on).greaterThan(0.5))); // only beside poured kerbs is the channel poured too; elsewhere the tar runs up to the stone
    pE.assign(smear(p, oneMinus(pR).mul(1.4)));
    pC.assign(col);
    return vec4(col, 1);
  })();
  mat.normalNode = transformNormalToView(pN);
  mat.roughnessNode = pR;
  mat.emissiveNode = pC.mul(lampLight(positionWorld)).add(pE);
  mat.side = THREE.DoubleSide;
  mat.shadowSide = THREE.FrontSide;
  return mat;
}
