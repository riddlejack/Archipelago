// Rock faces: meshes grown by photocopy/cliffs.py out of the surveyed slope, dressed in rock looked at from the side.
import * as THREE from 'three/webgpu';
import {
  Fn, abs, attribute, cameraPosition, dFdx, dFdy, dot, exp2, float, floor, fract, int, length, log2, max, mix, normalize, oneMinus, positionWorld, pow, property, select, smoothstep, step, texture, transformNormalToView, varying, vec2, vec3, vec4,
} from './nodes';
import type { Source, WorldDoc } from './load';
import type { Afar } from './afar';
import { BigWall } from './bigwall';
import type { Relief } from './relief';
import { noiseTexture } from './noise';
import { loadStone, loadWalls, readStone, readWalls, type StoneDoc } from './stone';
import { chance, dice } from './pick';
import { SHADE, TILE, sampleLayer, type Layers } from './terrain';
import type { Horizon } from './horizon';
import type { Grain, Spot } from './grain';
import { coat, type CoatDoc } from './coat';
import { bulge, namer } from './bulge';
import { NearFace } from './near-face';
import { Hew, type HewDoc } from './hew';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const ROCK = 6;
/** how many doublings lie between one size of broken rock and the next */
const STEP = 1.6;

export interface CliffsDoc extends HewDoc {
  /** 0 one mass of rock, 1 flat beds */
  bedded: number;
  /** the pile of beds, bottom to top: colour, and which way the rock leans; how many metres it covers, and how it dips to x and z */
  beds: string; pile: number; dip: [number, number];
  /** which way the top of a bed looks, where they stand on end */
  lie?: [number, number, number];
  /** one per square of faces: its corner, the size of a step, and how much of the files is its own */
  tiles: { at: [number, number, number]; step: number; points: number; quads: number }[];
  position: string; normal: string; colour: string; quads: string;
  /** What photographs show of this rock (photocopy/strata.py): a picture of the face, whose rows keep their height, and its relief: tilt along
   *  and up the wall, and how open it lies. `px` is the metres each of its pixels covers, `way` is which way the wall looks at each point (x, z), and how much of it is bare stone. */
  stone?: StoneDoc & { way: string };
  /** the kind of rock it is, among the world's `materials` */
  kind?: string;
  /** what grows on it, if much does */
  coat?: CoatDoc;
}

/** What a point of a face carries: which way the survey has it look (w: how far the beds are swayed there), its colour with how open it lies, which way the
 *  wall looks on the whole with how much of it is bare stone, which two photographed walls show it (`who`), which way the mesh itself faces, and where it was before the grain moved it. */
export interface Skin { nk: N; paint: N; way: N | null; who: N | null; gk: N; at: N; p2?: N; n2?: N; s2?: N }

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
  /** the faces within reach of the eye, drawn with their true relief */
  near: NearFace | null = null;
  /** what cuts the faces near the eye finer than they came (?hew=off: nothing) */
  hew: Hew | null = null;
  /** walls that were scanned from the ground */
  great: BigWall[] = [];

  static async load(src: Source, doc: WorldDoc, layers: Layers, reliefs: Relief[] = [], grain: Grain | null = null, sun: N | null = null, afar: Afar | null = null, moss: Grain | null = null): Promise<Cliffs> {
    const c = new Cliffs(), d = doc.cliffs;
    c.great = await Promise.all((doc.bigwalls ?? []).map((q) => BigWall.load(src, q, grain, sun, afar)));
    for (const q of c.great) c.group.add(q.group);
    if (!d) return c;
    const [pos, nor, col, quads, beds] = await Promise.all([d.position, d.normal, d.colour, d.quads, d.beds].map((f) => src.bin(f)));
    const P = new Uint8Array(pos), M = new Int8Array(nor), C = new Uint8Array(col), Q = new Int32Array(quads);
    const S = d.stone;
    const [seen, ways] = S ? await Promise.all([loadStone(src, S), src.bin(S.way)]) : [null, null];
    const W = ways && new Int8Array(ways);
    const [photo, whose] = S?.walls ? await Promise.all([loadWalls(src, S.walls), src.bin(S.walls.who)]) : [null, null];
    const O = whose && new Uint8Array(whose);
    const n = d.tiles.reduce((s, t) => s + t.points, 0), pile = new Uint8Array(beds), finer = reliefs.find((q) => q.doc.ring === 1 && q.fine && q.doc.native < 4) ?? null;
    const own: Skin = { nk: varying(attribute('nk', 'vec4')), paint: varying(attribute('paint', 'vec4')), way: seen ? varying(attribute('way', 'vec4')) : null, who: photo ? (varying(attribute('who', 'vec2')) as N).setInterpolation('flat') : null, gk: grain || afar ? varying(attribute('gk', 'vec4')) : null, at: grain ? positionWorld.sub(varying((attribute('gk', 'vec4') as N).xyz.mul(attribute('big', 'float')))) : positionWorld };
    if (grain) c.near = new NearFace(grain, seen ? (d.stone!.px ?? 0.05) : 0, (s) => rock(layers, d, seen, photo, pile, finer, s, grain, sun, null, moss));
    const mat = rock(layers, d, seen, photo, pile, finer, own, grain, sun, afar, moss);
    if (c.near) mat.positionNode = c.near.sunk(attribute('nk', 'vec4'));
    let v = 0, q = 0;
    const made: THREE.BufferGeometry[] = [];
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
      if (W && wk) for (let a = 0; a < W.length / n; a++) for (let i = 0; i < k; i++) wk[i * 4 + a] = W[a * n + v + i];
      const ok = O && new Uint8Array(k * 2);
      if (O && ok) for (let a = 0; a < 2; a++) for (let i = 0; i < k; i++) ok[i * 2 + a] = O[a * n + v + i];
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
      if (ok) g.setAttribute('who', new THREE.BufferAttribute(new Float32Array(ok), 2));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.computeBoundingSphere();
      g.computeBoundingBox();
      if (grain) made.push(g);
      c.near?.add(g);
      const m = new THREE.Mesh(g, mat);
      m.castShadow = m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      c.group.add(m);
      c.tiles.push(m);
    }
    faces(made, afar);
    if (grain) {
      const free = room(doc.water?.falls ? new Float32Array(await src.bin(doc.water.falls.verts)) : null);
      bulge(made, grain.broad(), free);
      made.forEach(tuck);
      if (d.weak && new URLSearchParams(location.search).get('hew') !== 'off') {
        c.hew = new Hew(d, free, (a, b) => c.near?.swap(a, b));
        for (const m of c.tiles) c.hew.add(m, (m.geometry.userData as { far: Float32Array }).far);
      }
    }
    if (c.near) c.group.add(c.near.group);
    return c;
  }

  update(camera: THREE.PerspectiveCamera, tall: number): void {
    this.hew?.update(camera.position);
    this.near?.update(camera, tall);
    for (const q of this.great) q.update(camera, tall);
  }
}

/** Where the skin of a coarse wall ends it goes under: the ground beside it is drawn in steps as wide, and a corner of the one may stand clear of the other. */
function tuck(g: THREE.BufferGeometry): void {
  const P = g.getAttribute('position').array as Float32Array, G = g.getAttribute('gk').array as Int8Array, I = g.index!.array as Uint32Array, far = (g.userData as { far: Float32Array }).far, deep = new Float32Array(far.length);
  for (let i = 0; i < I.length; i += 3) for (let e = 0; e < 3; e++) {
    const a = I[i + e] * 3, b = I[i + ((e + 1) % 3)] * 3, d = Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]);
    deep[a / 3] = Math.max(deep[a / 3], d); deep[b / 3] = Math.max(deep[b / 3], d);
  }
  for (let k = 0; k < far.length; k++) if (far[k] === 0 && deep[k] > 1.5) {
    const d = Math.min(deep[k] - 1.5, 5) * 0.45;
    for (let a = 0; a < 3; a++) P[k * 3 + a] -= (G[k * 4 + a] / 127) * d;
    P[k * 3 + 1] -= d * 0.6;
  }
}

/** How far a wall may stand out at a place, metres: nothing where water falls down it, or at the photographer's elbow. `falls` has eight numbers a corner. */
function room(falls: Float32Array | null): (x: number, y: number, z: number) => number {
  const off = new URLSearchParams(location.search).get('bulge') === '0', wet = new Set<number>(), key = (x: number, z: number) => Math.round(x / 3) * 65536 + Math.round(z / 3);
  if (falls) for (let i = 0; i < falls.length; i += 8) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) wet.add(key(falls[i] + a * 3, falls[i + 2] + b * 3));
  return (x, _y, z) => (off || wet.has(key(x, z)) ? 0 : Math.max(0, Math.hypot(x, z) - 9) * 0.4);
}

/** Gives every corner the way the mesh itself faces there, `gk`. The survey's `nk` is finer, and says how the light falls; but stone laid on by it
 *  is drawn out wherever the two part. Corners on a tile's rim count the faces of its neighbours too. */
function faces(tiles: THREE.BufferGeometry[], afar: Afar | null): void {
  const rim: number[][] = [], names = namer(), sums = tiles.map((g) => {
    const P = g.getAttribute('position').array as Float32Array, I = g.index!.array as Uint32Array, sum = new Float32Array(P.length), uses = new Uint8Array(P.length / 3);
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      for (const k of [a, b, c]) for (let e = 0; e < 3; e++) sum[k + e] += n[e];
    }
    for (let i = 0; i < I.length; i += 6) for (const k of [I[i], I[i + 1], I[i + 2], I[i + 5]]) uses[k]++;
    return { P, sum, uses };
  });
  const who = sums.map(({ P, sum, uses }) => uses.reduce((of, u, k) => {
    if (u >= 4) return of;
    const id = names.of(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]), t = (rim[id] ??= [0, 0, 0]);
    for (let e = 0; e < 3; e++) t[e] += sum[k * 3 + e];
    return of.set(k, id);
  }, new Map<number, number>()));
  tiles.forEach((g, m) => {
    const { P, sum, uses } = sums[m], M = g.getAttribute('nk').array as Int8Array, out = new Int8Array(uses.length * 4);
    for (let k = 0; k < uses.length; k++) {
      const s = uses[k] < 4 ? rim[who[m].get(k)!] : [sum[k * 3], sum[k * 3 + 1], sum[k * 3 + 2]], o = k * 4, long = Math.hypot(s[0], s[1], s[2]); // not turned to the survey's side corner by corner, or it would swing right round between two of them
      for (let e = 0; e < 3; e++) out[o + e] = long ? Math.round((s[e] / long) * 127) : M[o + e];
      if (afar?.column) out[o + 3] = Math.round(afar.lay(P[k * 3], P[k * 3 + 2]) * 2);
    }
    g.setAttribute('gk', new THREE.BufferAttribute(out, 4, true));
  });
}

function rock(L: Layers, d: CliffsDoc, seen: THREE.Texture[] | null, own: THREE.Texture[] | null, pile: Uint8Array, finer: Relief | null, skin: Skin, G: Grain | null, sun: N | null, afar: Afar | null, moss: Grain | null): THREE.MeshStandardNodeMaterial {
  const strata = new THREE.DataTexture(pile, pile.length / 4, 1, THREE.RGBAFormat);
  strata.wrapS = THREE.RepeatWrapping;
  strata.magFilter = THREE.LinearFilter;
  strata.minFilter = THREE.LinearMipmapLinearFilter;
  strata.generateMipmaps = strata.needsUpdate = true;
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  const { paint, nk, way, who } = skin;
  const S = seen ? d.stone! : null;
  const pN = property('vec3', 'cN'), pR = property('float', 'cR'), pA = property('float', 'cA'), pL = property('float', 'cL');
  mat.colorNode = Fn(() => {
    const p = vec3(skin.at).toVar(), n = normalize(nk.xyz).toVar(), dist = length(p.sub(cameraPosition)).toVar();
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
      const face = own ? readWalls(S, seen!, own, p, way.xy, who, way.w) : readStone(S, seen!, p, way.xy);
      const broad = texture(noiseTexture(), vec2(dot(p.xz, vec2(0.71, 0.70)).div(310), p.y.div(150))).rg.sub(0.5).toVar(); // no two bays quite alike
      real.on = way.z.clamp(0, 1).toVar();
      real.col = face.col.mul(broad.x.mul(great ? 0.08 : 0.35).add(1)).mul(vec3(broad.y.mul(great ? 0.03 : 0.14).add(1), 1, broad.y.mul(great ? -0.03 : -0.14).add(1))).toVar();
      real.tilt = face.tilt;
      real.open = face.open;
    }
    const dx = dFdx(p).toVar(), dy = dFdy(p).toVar();
    const moved = skin.p2 ? { p2: skin.p2, n2: skin.n2, s2: skin.s2, d2: [dFdx(skin.p2).toVar(), dFdy(skin.p2).toVar()] as [N, N] } : {};
    const laid = G ? kindred(G, { p, n: normalize(nk.xyz).toVar(), g: normalize(skin.gk.xyz).toVar(), ...moved }, dx, dy, real.on, S ? px : 0, sun) : blocks(L, p, n, dx, dy, dist, mid, close, S ? real.on : null);
    // beds thinner than the mesh can hold, printed plainer in some places than in others
    const plain = texture(noiseTexture(), vec2(dot(p.xz, vec2(0.7, 0.72)).div(170), p.y.div(90))).r.mul(1.5).add(0.1).clamp(0.25, 1).mul(S ? oneMinus(real.on) : 1).toVar();
    const bed = texture(strata, vec2((d.lie ? dot(p, vec3(...d.lie)) : p.y.add(dot(p.xz, vec2(...d.dip)))).add(nk.w.mul(1.1)).div(d.pile), 0.5)).toVar();
    n.y.addAssign(bed.a.sub(0.502).mul(2.6).mul(plain).mul(G ? smoothstep(4, 60, dist).mul(0.7).add(0.3) : 1).mul(mid.mul(0.7).add(0.3)).mul(smoothstep(0.85, 0.5, abs(n.y))));
    n.assign(normalize(S ? n.add(real.tilt.mul(real.on)) : n));
    const far = afar?.read(p, n, skin.gk.w.mul(63.5), dx, dy, float(1), S ? real.on.oneMinus() : float(1));
    const looks = normalize(far ? n.add(laid.lean).sub(far.grad) : n.add(laid.lean)).toVar(), lies = laid.open.mul(far ? far.open : 1).toVar();
    // (the mesh knows its hollows from corner to corner; close by, the stone's own cracks are what is dark)
    const hollow = (G ? pow(max(paint.a, 0.02), smoothstep(3, 45, dist).mul(0.7).add(0.3)) : paint.a).mul(open.mul(0.6).add(0.4)).mul(S ? mix(float(1), real.open, real.on.mul(0.8)) : 1);
    const col = paint.rgb.mul(paint.rgb).mul(far ? far.tint : vec3(1)).mul(S ? mix(vec3(1), real.col, real.on) : vec3(1)).mul(laid.tint).mul(mix(vec3(1), bed.rgb.mul(255 / 128), plain)).toVar();
    pR.assign(laid.rough);
    pL.assign(laid.lit);
    if (d.coat && moss) {
      const foot = max(length(dx), length(dy)).mul(0.5).add(length(dx).min(length(dy)).mul(0.5)), c = coat(d.coat, moss, p, looks, normalize(nk.xyz), moved, lies.mul(paint.a), dx, dy, foot), on = (S ? c.on.mul(real.on.oneMinus()) : c.on).toVar();
      col.assign(mix(col, c.colour, on));
      // a cushion rounds off what is smaller than itself, and lies over the ledges and hollows that are greater
      const wide = smoothstep(0.008, 0.05, foot).mul(0.6).add(0.4).toVar();
      looks.assign(normalize(mix(looks, normalize(n.add(laid.lean.mul(wide.mul(1.15))).sub(c.grad)), on)));
      lies.assign(mix(lies, mix(float(1), lies, wide).mul(c.open), on));
      pR.assign(mix(pR, 0.97, on));
      pL.assign(mix(pL, pL.mul(0.5).add(0.5), on));
    }
    pN.assign(looks);
    pA.assign(hollow.mul(lies));
    return vec4(col, 1);
  })();
  // a shadow map's cells grow with distance, as the steps of the rock do: ask a little way out from the face
  const off = length(positionWorld.sub(cameraPosition)).mul(0.006).add(0.12);
  mat.receivedShadowPositionNode = positionWorld.add(normalize(nk.xyz).mul(off)) as never;
  mat.normalNode = transformNormalToView(pN);
  mat.roughnessNode = pR;
  mat.aoNode = pA;
  mat.metalnessNode = float(0);
  if (G && sun) mat.receivedShadowNode = ((shade: N) => shade.mul(pL)) as never;
  return mat;
}

interface Laid { tint: N; lean: N; rough: N; open: N; lit: N }

/** The very kind of rock it is, down to its crystals (grain.ts). Where a photograph shows the wall, only what is finer than its pixels. */
function kindred(G: Grain, at: Spot, dx: N, dy: N, on: N, px: number, sun: N | null): Laid {
  const foot = max(length(dx), length(dy)).mul(0.5).add(length(dx).min(length(dy)).mul(0.5)).toVar();
  const g = G.lay(at, dx, dy, foot, step(0.5, on).mul(px), sun);
  // only what turns it aside: the part along its own normal does nothing
  return { tint: g.tint, lean: g.grad.sub(at.n.mul(dot(g.grad, at.n))).negate(), rough: g.rough, open: g.open, lit: g.lit };
}

/** Rock of no kind in particular, for worlds that do not say. */
function blocks(L: Layers, p: N, n: N, dx: N, dy: N, dist: N, mid: N, close: N, on: N | null): Laid {
  // the grain is laid on from the two sides and from above, whichever the rock faces
  const w = abs(n).pow(vec3(4)).toVar();
  w.divAssign(w.x.add(w.y).add(w.z));
  const s = TILE[ROCK];
  // rock is cut up alike at every size: the further off, the larger the blocks, so a wall two miles away is as broken as one at hand
  const far = log2(max(dist.div(22), 1)).div(STEP).toVar(), k0 = floor(far).toVar(), up = fract(far).toVar();
  const sides = [vec2(p.z, p.y.negate()), p.xz, vec2(p.x, p.y.negate())];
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
  return {
    tint: mix(vec3(1), grain.tint, on ? mix(mid.mul(0.45).add(0.35), close.mul(0.55), on) : mid.mul(0.45).add(0.35)),
    lean: grain.lean.mul(on ? mix(mid.mul(0.25).add(0.55), close.mul(0.6), on) : mid.mul(0.25).add(0.55)),
    rough: mix(float(0.92), grain.rough, smoothstep(160, 12, dist).mul(0.6)), open: float(1), lit: float(1),
  };
}
