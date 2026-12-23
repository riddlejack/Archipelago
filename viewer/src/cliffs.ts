// Rock faces: meshes grown by photocopy/cliffs.py out of the surveyed slope, dressed in rock looked at from the side.
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, dFdx, dFdy, dot, exp2, float, floor, Fn, fract, int, length, log2, max, mix, normalize, oneMinus, positionWorld, property, select, smoothstep, texture, transformNormalToView, varying, vec2, vec3, vec4 } from './nodes';
import type { Source, WorldDoc } from './load';
import type { Relief } from './relief';
import { noiseTexture } from './noise';
import { loadStone, readStone, type StoneDoc } from './stone';
import { chance, dice } from './pick';
import { SHADE, TILE, sampleLayer, type Layers } from './terrain';
import type { Horizon } from './horizon';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const ROCK = 6;
/** how many doublings lie between one size of broken rock and the next */
const STEP = 1.6;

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
  stone?: StoneDoc & { way: string };
}

export class Cliffs {
  readonly group = new THREE.Group();
  private readonly tiles: THREE.Mesh[] = [];

  /** Leave out the tiles that the land hides. They still throw their shadows. */
  behind(land: Horizon): void {
    for (const m of this.tiles) {
      const b = m.geometry.boundingBox!;
      m.layers.set(land.hides(b.min.x, b.min.z, b.max.x, b.max.z, b.max.y) ? SHADE : 0);
    }
  }

  static async load(src: Source, doc: WorldDoc, layers: Layers, reliefs: Relief[] = []): Promise<Cliffs> {
    const c = new Cliffs(), d = doc.cliffs;
    if (!d) return c;
    const [pos, nor, col, quads, beds] = await Promise.all([d.position, d.normal, d.colour, d.quads, d.beds].map((f) => src.bin(f)));
    const P = new Uint8Array(pos), M = new Int8Array(nor), C = new Uint8Array(col), Q = new Int32Array(quads);
    const S = d.stone;
    const [seen, ways] = S ? await Promise.all([loadStone(src, S), src.bin(S.way)]) : [null, null];
    const W = ways && new Int8Array(ways);
    const n = d.tiles.reduce((s, t) => s + t.points, 0), mat = rock(layers, d, seen, new Uint8Array(beds), reliefs.find((q) => q.doc.ring === 1 && q.fine && q.doc.native < 4) ?? null);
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
      g.computeBoundingBox();
      const m = new THREE.Mesh(g, mat);
      m.castShadow = m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      c.group.add(m);
      c.tiles.push(m);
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
    const px = S?.px ?? 0.05, close = smoothstep(1400 * px, 120 * px, dist).toVar();
    // the photographed face, read along whichever two of eight directions run nearest to the wall
    const great = px >= 0.2; // seen from miles off: its stains are where they are
    const real = { on: float(0) as N, col: vec3(1) as N, tilt: vec3(0) as N, open: float(1) as N };
    if (S) {
      const face = readStone(S, seen!, p, way.xy);
      const broad = texture(noiseTexture(), vec2(dot(p.xz, vec2(0.71, 0.70)).div(310), p.y.div(150))).rg.sub(0.5).toVar(); // no two bays quite alike
      real.on = way.z.clamp(0, 1).toVar();
      real.col = face.col.mul(broad.x.mul(great ? 0.08 : 0.35).add(1)).mul(vec3(broad.y.mul(great ? 0.03 : 0.14).add(1), 1, broad.y.mul(great ? -0.03 : -0.14).add(1))).toVar();
      real.tilt = face.tilt;
      real.open = face.open;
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
    const wander = (q: N) => { const t = texture(noiseTexture(), vec2(p.x.add(p.z), p.y.add(p.x.sub(p.z).mul(0.6))).div(q.mul(2.6))).level(3); return vec2(t.r, t.g).sub(0.5).mul(0.07).toVar(); };
    let grain: { tint: N; lean: N; rough: N };
    if (chance.on) {
      // one side and one size of the six, by their weights (pick.ts)
      const r = dice(0), x = r.lessThan(w.x).toVar(), y = r.lessThan(w.x.add(w.y)).toVar(), large = dice(1).lessThan(up).toVar();
      const of = (q: N[]) => select(x, q[0], select(y, q[1], q[2])).toVar(), q = select(large, size[1], size[0]).toVar();
      const s = sampleLayer(L, of(sides).div(q).add(k0.add(select(large, float(1), float(0))).mul(0.37)).add(wander(q)), int(ROCK), [of(sx).div(q), of(sy).div(q)]);
      const t = s.relief.toVar();
      grain = { tint: s.tint.toVar(), rough: t.z, lean: select(x, vec3(0, t.y.negate(), t.x), select(y, vec3(t.x, 0, t.y), vec3(t.x, t.y.negate(), 0))).toVar() };
    } else {
      const stray = size.map(wander);
      const [a, b] = size.map((q, m) => sides.map((uv, i) => sampleLayer(L, uv.div(q).add(k0.add(m).mul(0.37)).add(stray[m]), int(ROCK), [sx[i].div(q), sy[i].div(q)])));
      const sum = (q: { tint: N; relief: N }[], f: (t: { tint: N; relief: N }) => N) => f(q[0]).mul(w.x).add(f(q[1]).mul(w.y)).add(f(q[2]).mul(w.z));
      // each side's tilt, turned to lie along it
      const lean = (q: { relief: N }[]) => vec3(0, q[0].relief.y.negate(), q[0].relief.x).mul(w.x).add(vec3(q[1].relief.x, 0, q[1].relief.y).mul(w.y)).add(vec3(q[2].relief.x, q[2].relief.y.negate(), 0).mul(w.z));
      grain = { tint: mix(sum(a, (q) => q.tint), sum(b, (q) => q.tint), up), lean: mix(lean(a), lean(b), up), rough: sum(a, (q) => q.relief.z) };
    }
    const tint = mix(vec3(1), grain.tint, S ? mix(mid.mul(0.45).add(0.35), close.mul(0.55), real.on) : mid.mul(0.45).add(0.35));
    // beds thinner than the mesh can hold, printed plainer in some places than in others
    const plain = texture(noiseTexture(), vec2(dot(p.xz, vec2(0.7, 0.72)).div(170), p.y.div(90))).r.mul(1.5).add(0.1).clamp(0.25, 1).mul(S ? oneMinus(real.on) : 1).toVar();
    const bed = texture(strata, vec2(p.y.add(dot(p.xz, vec2(...d.dip))).add(nk.w.mul(1.1)).div(d.pile), 0.5)).toVar();
    n.y.addAssign(bed.a.sub(0.502).mul(2.6).mul(plain).mul(mid.mul(0.7).add(0.3)).mul(smoothstep(0.85, 0.5, abs(n.y))));
    n.assign(normalize(S ? n.add(real.tilt.mul(real.on)) : n));
    pN.assign(normalize(n.add(grain.lean.mul(S ? mix(mid.mul(0.25).add(0.55), close.mul(0.6), real.on) : mid.mul(0.25).add(0.55)))));
    pR.assign(mix(float(0.92), grain.rough, smoothstep(160, 12, dist).mul(0.6)));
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
