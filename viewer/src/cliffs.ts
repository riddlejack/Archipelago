// Rock faces: meshes grown by photocopy/cliffs.py out of the surveyed slope, dressed in rock looked at from the side.
import * as THREE from 'three/webgpu';
import {
  Fn, abs, atan, attribute, cameraPosition, cos, dFdx, dFdy, dot, exp2, float, floor, fract, int, length, log2, max, mix, mod, normalize, oneMinus, positionWorld, property, sin, smoothstep, texture, transformNormalToView, uniformArray, varying, vec2, vec3, vec4,
} from './nodes';
import type { Source, WorldDoc } from './load';
import type { Relief } from './relief';
import { noiseTexture } from './noise';
import { TILE, sampleLayer, type Layers } from './terrain';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const ROCK = 6;
/** how many doublings lie between one size of broken rock and the next */
const STEP = 1.6;
/** directions a wall can be read from, over half a turn (photocopy/strata.py has the same) */
const WAYS = 8;

export interface CliffsDoc {
  /** 0 one mass of rock, 1 flat beds */
  bedded: number;
  /** the pile of beds, bottom to top: colour, and which way the rock leans; how many metres it covers, and how it dips to x and z */
  beds: string; pile: number; dip: [number, number];
  /** one per square of faces: its corner, the size of a step, and how much of the files is its own */
  tiles: { at: [number, number, number]; step: number; points: number; quads: number }[];
  position: string; normal: string; colour: string; quads: string;
  /** What photographs show of this rock (photocopy/strata.py): a picture of the face, whose rows keep their height, and its relief: tilt along
   *  and up the wall, and how open it lies. `px` is the metres each of its pixels covers, `way` is which way the wall looks at each point (x, z), and how much of it is bare stone. */
  stone?: { colour: string; relief: string; way: string; top: number; high: number; wide: number; px: number; slide: number[]; mean: [number, number, number] };
}

export class Cliffs {
  readonly group = new THREE.Group();

  static async load(src: Source, doc: WorldDoc, layers: Layers, reliefs: Relief[] = []): Promise<Cliffs> {
    const c = new Cliffs(), d = doc.cliffs;
    if (!d) return c;
    const [pos, nor, col, quads, beds] = await Promise.all([d.position, d.normal, d.colour, d.quads, d.beds].map((f) => src.bin(f)));
    const P = new Uint8Array(pos), M = new Int8Array(nor), C = new Uint8Array(col), Q = new Int32Array(quads);
    const S = d.stone;
    const [face, dents, ways] = S ? await Promise.all([src.texture(S.colour, true), src.texture(S.relief, false), src.bin(S.way)]) : [null, null, null];
    for (const t of [face, dents]) if (t) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.MirroredRepeatWrapping; t.anisotropy = 16; t.needsUpdate = true; }
    const W = ways && new Int8Array(ways);
    const n = d.tiles.reduce((s, t) => s + t.points, 0), mat = rock(layers, d, face && dents ? [face, dents] : null, new Uint8Array(beds), reliefs.find((q) => q.doc.ring === 1 && q.fine && q.doc.native < 4) ?? null);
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
      const wk = W && new Int8Array(k * 4);
      if (W && wk) for (let a = 0; a < 3; a++) for (let i = 0; i < k; i++) wk[i * 4 + a] = W[a * n + v + i];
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
      if (wk) g.setAttribute('way', new THREE.BufferAttribute(wk, 4, true));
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

function rock(L: Layers, d: CliffsDoc, seen: THREE.Texture[] | null, pile: Uint8Array, finer: Relief | null): THREE.MeshStandardNodeMaterial {
  const strata = new THREE.DataTexture(pile, pile.length / 4, 1, THREE.RGBAFormat);
  strata.wrapS = THREE.RepeatWrapping;
  strata.magFilter = THREE.LinearFilter;
  strata.minFilter = THREE.LinearMipmapLinearFilter;
  strata.generateMipmaps = strata.needsUpdate = true;
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  const paint = varying(attribute('paint', 'vec4')) as N, nk = varying(attribute('nk', 'vec4')) as N;
  const S = seen ? d.stone! : null, way = S ? varying(attribute('way', 'vec4')) as N : null;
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
    const mid = smoothstep(4000, 300, dist).toVar();
    // nearer than this the photographed face has nothing finer to show, and the grain of any such rock takes over
    const px = S ? S.px : 0.05, close = smoothstep(1400 * px, 120 * px, dist).toVar();
    // the photographed face, read along whichever two of eight directions run nearest to the wall
    const great = px >= 0.2; // seen from miles off: its stains are where they are
    const real = { on: float(0) as N, col: vec3(1) as N, tilt: vec3(0) as N, open: float(1) as N };
    if (S) {
      const slide = uniformArray(S.slide, 'float') as N;
      const f = fract(atan(way.y, way.x).div(Math.PI).add(1.5)).mul(WAYS).toVar(), k = floor(f), t = fract(f).sub(0.5).div(0.3).add(0.5).clamp(0, 1).toVar();
      const gx = dFdx(p).toVar(), gy = dFdy(p).toVar();
      const two = [0, 1].map((i) => {
        const m = mod(k.add(i), WAYS).toVar(), a = m.mul(Math.PI / WAYS), T = vec2(cos(a), sin(a)).toVar();
        const at = vec2(dot(p.xz, T).add(slide.element(int(m))).div(S.wide), float(S.top).sub(p.y).div(S.high)).toVar();
        const by = [gx, gy].map((q) => vec2(dot(q.xz, T).div(S.wide), q.y.negate().div(S.high)).toVar());
        const c = texture(seen![0], at).grad(by[0], by[1]).rgb, r = texture(seen![1], at).grad(by[0], by[1]).rgb.toVar();
        return { c, tilt: vec3(T.x, 0, T.y).mul(r.x.sub(0.502)).add(vec3(0, r.y.sub(0.502), 0)).mul(2), open: r.z };
      });
      const broad = texture(noiseTexture(), vec2(dot(p.xz, vec2(0.71, 0.70)).div(310), p.y.div(150))).rg.sub(0.5).toVar(); // no two bays quite alike
      real.on = way.z.clamp(0, 1).toVar();
      real.col = mix(two[0].c, two[1].c, t).div(vec3(...S.mean)).mul(broad.x.mul(great ? 0.08 : 0.35).add(1)).mul(vec3(broad.y.mul(great ? 0.03 : 0.14).add(1), 1, broad.y.mul(great ? -0.03 : -0.14).add(1))).toVar();
      real.tilt = mix(two[0].tilt, two[1].tilt, t).toVar();
      real.open = mix(two[0].open, two[1].open, t).toVar();
    }
    // the grain is laid on from the two sides and from above, whichever the rock faces
    const w = abs(n).pow(vec3(4)).toVar();
    w.divAssign(w.x.add(w.y).add(w.z));
    const s = TILE[ROCK];
    // rock is cut up alike at every size: the further off, the larger the blocks, so a wall two miles away is as broken as one at hand
    const far = log2(max(dist.div(22), 1)).div(STEP).toVar(), k0 = floor(far).toVar(), up = fract(far).toVar();
    const sides = [vec2(p.z, p.y.negate()), p.xz, vec2(p.x, p.y.negate())], dx = dFdx(p).toVar(), dy = dFdy(p).toVar();
    const sx = [vec2(dx.z, dx.y.negate()), dx.xz, vec2(dx.x, dx.y.negate())], sy = [vec2(dy.z, dy.y.negate()), dy.xz, vec2(dy.x, dy.y.negate())];
    const size = [exp2(k0.mul(STEP)).mul(s * 0.45).toVar(), exp2(k0.add(1).mul(STEP)).mul(s * 0.45).toVar()];
    // its lines wander, more so in the great blocks, or it would look laid by a mason
    const stray = size.map((q) => { const t = texture(noiseTexture(), vec2(p.x.add(p.z), p.y.add(p.x.sub(p.z).mul(0.6))).div(q.mul(2.6))).level(3); return vec2(t.r, t.g).sub(0.5).mul(0.07).toVar(); });
    const [a, b] = size.map((q, m) => sides.map((uv, i) => sampleLayer(L, uv.div(q).add(k0.add(m).mul(0.37)).add(stray[m]), int(ROCK), [sx[i].div(q), sy[i].div(q)])));
    const sum = (q: { tint: N; relief: N }[], f: (t: { tint: N; relief: N }) => N) => f(q[0]).mul(w.x).add(f(q[1]).mul(w.y)).add(f(q[2]).mul(w.z));
    const tint = mix(vec3(1), mix(sum(a, (q) => q.tint), sum(b, (q) => q.tint), up), S ? mix(mid.mul(0.45).add(0.35), close.mul(0.55), real.on) : mid.mul(0.45).add(0.35));
    // each side's tilt, turned to lie along it
    const lean = (q: { relief: N }[]) => vec3(0, q[0].relief.y.negate(), q[0].relief.x).mul(w.x).add(vec3(q[1].relief.x, 0, q[1].relief.y).mul(w.y)).add(vec3(q[2].relief.x, q[2].relief.y.negate(), 0).mul(w.z));
    // beds thinner than the mesh can hold, printed plainer in some places than in others
    const plain = texture(noiseTexture(), vec2(dot(p.xz, vec2(0.7, 0.72)).div(170), p.y.div(90))).r.mul(1.5).add(0.1).clamp(0.25, 1).mul(S ? oneMinus(real.on) : 1).toVar();
    const bed = texture(strata, vec2(p.y.add(dot(p.xz, vec2(...d.dip))).add(nk.w.mul(1.1)).div(d.pile), 0.5)).toVar();
    n.y.addAssign(bed.a.sub(0.502).mul(2.6).mul(plain).mul(mid.mul(0.7).add(0.3)).mul(smoothstep(0.85, 0.5, abs(n.y))));
    n.assign(normalize(S ? n.add(real.tilt.mul(real.on)) : n));
    pN.assign(normalize(n.add(mix(lean(a), lean(b), up).mul(S ? mix(mid.mul(0.25).add(0.55), close.mul(0.6), real.on) : mid.mul(0.25).add(0.55)))));
    pR.assign(mix(float(0.92), sum(a, (q) => q.relief.z), smoothstep(160, 12, dist).mul(0.6)));
    pA.assign(paint.a.mul(open.mul(0.6).add(0.4)).mul(S ? mix(float(1), real.open, real.on.mul(0.8)) : 1));
    return vec4(paint.rgb.mul(paint.rgb).mul(S ? mix(vec3(1), real.col, real.on) : vec3(1)).mul(tint).mul(mix(vec3(1), bed.rgb.mul(255 / 128), plain)), 1);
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
