// Rock faces: meshes grown by photocopy/cliffs.py out of the surveyed slope, dressed in rock looked at from the side.
import * as THREE from 'three/webgpu';
import {
  Fn, abs, attribute, cameraPosition, dot, float, int, length, mix, normalize, positionWorld, property, smoothstep, texture, transformNormalToView, varying, vec2, vec3, vec4,
} from './nodes';
import type { Source, WorldDoc } from './load';
import type { Relief } from './relief';
import { noiseTexture } from './noise';
import { TILE, sampleLayer, type Layers } from './terrain';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const ROCK = 6;

export interface CliffsDoc {
  /** 0 one mass of rock, 1 flat beds */
  bedded: number;
  /** the pile of beds, bottom to top: colour, and which way the rock leans; how many metres it covers, and how it dips to x and z */
  beds: string; pile: number; dip: [number, number];
  /** one per square of faces: its corner, the size of a step, and how much of the files is its own */
  tiles: { at: [number, number, number]; step: number; points: number; quads: number }[];
  position: string; normal: string; colour: string; quads: string;
}

export class Cliffs {
  readonly group = new THREE.Group();

  static async load(src: Source, doc: WorldDoc, layers: Layers, reliefs: Relief[] = []): Promise<Cliffs> {
    const c = new Cliffs(), d = doc.cliffs;
    if (!d) return c;
    const [pos, nor, col, quads, beds] = await Promise.all([d.position, d.normal, d.colour, d.quads, d.beds].map((f) => src.bin(f)));
    const P = new Uint8Array(pos), M = new Int8Array(nor), C = new Uint8Array(col), Q = new Int32Array(quads);
    const n = d.tiles.reduce((s, t) => s + t.points, 0), mat = rock(layers, d, new Uint8Array(beds), reliefs.find((q) => q.doc.ring === 1 && q.fine && q.doc.native < 4) ?? null);
    let v = 0, q = 0;
    for (const t of d.tiles) {
      const k = t.points, xyz = new Float32Array(k * 3), nk = new Int8Array(k * 4), rgba = new Uint8Array(k * 4);
      for (let a = 0; a < 3; a++) {
        let u = 0;
        for (let i = 0; i < k; i++) {
          const j = a * n + v + i;
          u = (u + (P[j] << 8) + P[3 * n + j]) & 65535;
          xyz[i * 3 + a] = t.at[a] + u * t.step;
        }
      }
      for (let a = 0; a < 4; a++) for (let i = 0; i < k; i++) { rgba[i * 4 + a] = C[a * n + v + i]; nk[i * 4 + a] = M[a * n + v + i]; }
      const idx = new Uint32Array(t.quads * 6), r = [0, 0, 0, 0];
      let u = 0;
      for (let i = 0; i < t.quads; i++) {
        for (let a = 0; a < 4; a++) r[a] = u += Q[q++];
        // cut each quad across its shorter diagonal, so that ledges stay sharp
        const far = (a: number, b: number) => (xyz[a * 3] - xyz[b * 3]) ** 2 + (xyz[a * 3 + 1] - xyz[b * 3 + 1]) ** 2 + (xyz[a * 3 + 2] - xyz[b * 3 + 2]) ** 2;
        const s = far(r[0], r[2]) <= far(r[1], r[3]) ? 0 : 1;
        idx.set([r[s], r[s + 1], r[s + 2], r[s], r[s + 2], r[(s + 3) % 4]], i * 6);
      }
      v += k;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
      g.setAttribute('nk', new THREE.BufferAttribute(nk, 4, true));
      g.setAttribute('paint', new THREE.BufferAttribute(rgba, 4, true));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat);
      m.castShadow = m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      c.group.add(m);
    }
    return c;
  }
}

function rock(L: Layers, d: CliffsDoc, pile: Uint8Array, finer: Relief | null): THREE.MeshStandardNodeMaterial {
  const strata = new THREE.DataTexture(pile, pile.length / 4, 1, THREE.RGBAFormat);
  strata.wrapS = THREE.RepeatWrapping;
  strata.magFilter = THREE.LinearFilter;
  strata.minFilter = THREE.LinearMipmapLinearFilter;
  strata.generateMipmaps = strata.needsUpdate = true;
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  const paint = varying(attribute('paint', 'vec4')) as N, nk = varying(attribute('nk', 'vec4')) as N;
  const pN = property('vec3', 'cN'), pR = property('float', 'cR'), pA = property('float', 'cA');
  mat.colorNode = Fn(() => {
    const p = positionWorld.toVar(), n = normalize(nk.xyz).toVar(), dist = length(p.sub(cameraPosition)).toVar();
    // far off the mesh is coarser than the survey, which then says how the rock is cut up
    const open = float(1).toVar();
    if (finer) {
      const known = finer.lay(p.xz, n, open, finer.within(p.xz).mul(smoothstep(250, 900, dist)).mul(0.8));
      open.assign(known.sky);
      n.assign(known.n);
    }
    const near = smoothstep(160, 12, dist).toVar(), mid = smoothstep(1400, 120, dist).toVar();
    // the grain is laid on from the two sides and from above, whichever the rock faces
    const w = abs(n).pow(vec3(4)).toVar();
    w.divAssign(w.x.add(w.y).add(w.z));
    const s = TILE[ROCK];
    const from = (uv: N, big: number) => sampleLayer(L, uv.div(s * big), int(ROCK));
    const X = vec2(p.z, p.y.negate()), Y = p.xz, Z = vec2(p.x, p.y.negate());
    const a = [from(X, 0.45), from(Y, 0.45), from(Z, 0.45)], b = [from(X, 2.7), from(Y, 2.7), from(Z, 2.7)];
    const sum = (q: { tint: N; relief: N }[], f: (t: { tint: N; relief: N }) => N) => f(q[0]).mul(w.x).add(f(q[1]).mul(w.y)).add(f(q[2]).mul(w.z));
    const tint = mix(vec3(1), sum(a, (q) => q.tint), near.mul(0.85)).mul(mix(vec3(1), sum(b, (q) => q.tint), mid.mul(0.6)));
    // each side's tilt, turned to lie along it
    const lean = (q: { relief: N }[]) => vec3(0, q[0].relief.y.negate(), q[0].relief.x).mul(w.x).add(vec3(q[1].relief.x, 0, q[1].relief.y).mul(w.y)).add(vec3(q[2].relief.x, q[2].relief.y.negate(), 0).mul(w.z));
    // beds thinner than the mesh can hold, printed plainer in some places than in others
    const plain = texture(noiseTexture(), vec2(dot(p.xz, vec2(0.7, 0.72)).div(170), p.y.div(90))).r.mul(1.5).add(0.1).clamp(0.25, 1).toVar();
    const bed = texture(strata, vec2(p.y.add(dot(p.xz, vec2(...d.dip))).add(nk.w.mul(1.1)).div(d.pile), 0.5)).toVar();
    n.y.addAssign(bed.a.sub(0.502).mul(2.6).mul(plain).mul(mid.mul(0.7).add(0.3)).mul(smoothstep(0.85, 0.5, abs(n.y))));
    n.assign(normalize(n));
    pN.assign(normalize(n.add(lean(a).mul(near.mul(0.75))).add(lean(b).mul(mid.mul(0.45)))));
    pR.assign(mix(float(0.92), sum(a, (q) => q.relief.z), near.mul(0.6)));
    pA.assign(paint.a.mul(open.mul(0.6).add(0.4)));
    return vec4(paint.rgb.mul(paint.rgb).mul(tint).mul(mix(vec3(1), bed.rgb.mul(255 / 128), plain)), 1);
  })();
  // a shadow map's cells grow with distance, as the steps of the rock do: ask a little way out from the face
  const off = length(positionWorld.sub(cameraPosition)).mul(0.006).add(0.12);
  mat.receivedShadowPositionNode = positionWorld.add(normalize(nk.xyz).mul(off)) as never;
  mat.normalNode = transformNormalToView(pN);
  mat.roughnessNode = pR;
  mat.aoNode = pA;
  mat.metalnessNode = float(0);
  return mat;
}
