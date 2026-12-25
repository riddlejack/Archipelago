// The rock within reach. Around the eye every square of a cliff's mesh is drawn again as a fine grid whose corners the grain lifts and sinks, so that
// ledges, cracks and pebbles stand out of the wall, hide one another and break its outline. Further off the lifting dies away and the plain mesh
// takes over; where the fine one lies the plain one is left out, and only casts the shadow.
//
// Which squares, and how finely, is chosen anew at every hand's breadth the eye goes. What a square is by itself (how wide, how bent, which corners and
// edges it has in common with others) is worked out once and kept with its mesh (Sheet), as is its place in the list the card reads: a step beside
// a wall took 30 thousandths of a second when it was all done again, and takes 3.
import * as THREE from 'three/webgpu';
import { fine } from './cliff-sums';
import {
  Fn, If, attribute, dot, float, int, ivec2, length, max, mix, normalize, positionLocal, positionGeometry, renderGroup, select, smoothstep, step, textureLoad, uniform, varyingProperty, vec2, vec3, vec4,
} from './nodes';
import { BROAD, sharp } from './stone';
import { REACH, type Grain } from './grain';
import type { Skin } from './cliffs';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const CUTS = [2, 4, 8, 16, 32, 64]; // a square cut into so many each way
const MOST = 6144; // squares drawn at once
const TRIANGLES = 300_000;
const ROW = 20; // texels a square: for each corner its place (w: which way the mesh faces), its normal, its colour and which way the wall looks; then how far each stands out (bulge.ts), which way the mesh faces with that, how sharply it bends there, and how fine it is cut
const pack = (G: Int8Array, v: number) => (G[v * 4] + 127) * 65536 + (G[v * 4 + 1] + 127) * 256 + G[v * 4 + 2] + 127;

/** squares looked at together, numbers kept of each, and more of them than there will ever be */
const BLOCK = 64, FACTS = 7, SQUARES = 1 << 24;
/** the choice at hand: by how far, then which of whose, metres to it, and into how many it is cut (no two choose at once) */
let order = new Float64Array(16384);
const found = new Int32Array(MOST), far = new Float64Array(MOST), cut = new Uint8Array(MOST), whose: (Sheet | null)[] = Array<null>(MOST).fill(null);

/** What the squares of one mesh are by themselves. */
class Sheet {
  readonly count: number;
  readonly squares: Uint32Array;
  /** of each: the middle, how far its corners are from there, its longest side, how sharply it is bent, and the longer of the two sides at its first corner */
  readonly facts: Float64Array;
  /** the balls round so many of them together */
  readonly blocks: Float64Array;
  /** its four corners and four edges among those of all meshes, and the row it has in the card's list (-1: not known, none) */
  readonly ids: Int32Array;
  readonly row: Int32Array;
  known = 0;
  readonly who: Float32Array | undefined;
  constructor(readonly g: THREE.BufferGeometry) {
    const P = (this.at = g.getAttribute('position').array as Float32Array), I = (this.squares = fine(g)), H = g.getAttribute('bk').array as Int8Array, n = (this.count = I.length / 6), F = (this.facts = new Float64Array(n * FACTS));
    this.who = g.getAttribute('who')?.array as Float32Array | undefined;
    this.ids = new Int32Array(n * 8).fill(-1);
    this.row = new Int32Array(n).fill(-1);
    const apart = (A: ArrayLike<number>, w: number, a: number, b: number) => Math.hypot(A[a * w] - A[b * w], A[a * w + 1] - A[b * w + 1], A[a * w + 2] - A[b * w + 2]);
    const B = (this.blocks = new Float64Array(Math.ceil(n / BLOCK) * 4));
    for (let k = 0; k < B.length; k += 4) {
      const q0 = (k / 4) * BLOCK, q1 = Math.min(q0 + BLOCK, n);
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let q = q0; q < q1; q++) {
        // a pair of triangles (a b c)(a c d) is the square a b c d
        const i = q * 6, v0 = I[i], v1 = I[i + 1], v2 = I[i + 2], v3 = I[i + 5], a = v0 * 3, c = v2 * 3, f = q * FACTS;
        const x = (F[f] = (P[a] + P[c]) / 2), y = (F[f + 1] = (P[a + 1] + P[c + 1]) / 2), z = (F[f + 2] = (P[a + 2] + P[c + 2]) / 2);
        const ab = apart(P, 3, v0, v1), bc = apart(P, 3, v1, v2), cd = apart(P, 3, v2, v3), da = apart(P, 3, v3, v0);
        F[f + 3] = Math.hypot(P[a] - x, P[a + 1] - y, P[a + 2] - z);
        F[f + 4] = Math.max(ab, bc, cd, da);
        F[f + 5] = Math.max(apart(H, 4, v0, v2) / 127 / Math.max(apart(P, 3, v0, v2), 0.05), apart(H, 4, v1, v3) / 127 / Math.max(apart(P, 3, v1, v3), 0.05));
        F[f + 6] = Math.max(ab, da);
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z); x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z);
      }
      B[k] = (x0 + x1) / 2; B[k + 1] = (y0 + y1) / 2; B[k + 2] = (z0 + z1) / 2;
      for (let q = q0; q < q1; q++) { const f = q * FACTS; B[k + 3] = Math.max(B[k + 3], Math.hypot(F[f] - B[k], F[f + 1] - B[k + 1], F[f + 2] - B[k + 2]) + F[f + 3]); }
    }
  }
  readonly at: Float32Array;

  /** What the card reads of a square, but for what its neighbours have to say in it. */
  write(q: number, R: Float32Array, o0: number): void {
    const g = this.g, P = this.at, M = g.getAttribute('nk').array as Int8Array, C = g.getAttribute('paint').array as Uint8Array, G = g.getAttribute('gk').array as Int8Array, B = g.getAttribute('big').array as Float32Array, H = g.getAttribute('bk').array as Int8Array;
    const W = g.getAttribute('way')?.array as Int8Array | undefined;
    for (let c = 0; c < 4; c++) {
      const v = this.squares[q * 6 + (c === 3 ? 5 : c)], o = o0 + c * 16;
      for (let a = 0; a < 3; a++) R[o + a] = P[v * 3 + a];
      R[o0 + 64 + c] = B[v];
      R[o + 3] = pack(G, v);
      R[o0 + 68 + c] = pack(H, v);
      for (let a = 0; a < 4; a++) { R[o + 4 + a] = M[v * 4 + a] / 127; R[o + 8 + a] = C[v * 4 + a] / 255; R[o + 12 + a] = W ? W[v * 4 + a] / 127 : 0; }
    }
  }
}

/** Corners are known by their place: meshes share them, but round them each in its own way, a fraction of a millimetre apart. Edges by their two corners. */
class Corners {
  /** all is forgotten when there are too many, and named anew */
  age = 1;
  private cells = new Map<number, number[]>();
  private places: number[] = [];
  private edges = new Map<number, number>();
  /** by corner: the last choice that had it, how sharply it bends in it, and how coarsely it is cut; by edge: the same */
  when = new Int32Array(1 << 14); bend = new Float64Array(1 << 14); gap = new Float64Array(1 << 14);
  cutAt = new Int32Array(1 << 14); cuts = new Uint8Array(1 << 14);
  private turn = 0;

  begin(): number {
    if (this.places.length > 3 * 250_000) { this.age++; this.cells = new Map(); this.edges = new Map(); this.places = []; }
    return ++this.turn;
  }

  name(S: Sheet, q: number): void {
    const I = S.squares, J = S.ids, i = q * 6, o = q * 8;
    for (let c = 0; c < 4; c++) J[o + c] = this.corner(S.at, I[i + (c === 3 ? 5 : c)] * 3);
    for (let e = 0; e < 4; e++) {
      const a = J[o + e], b = J[o + ((e + 1) % 4)], key = Math.min(a, b) * 1048576 + Math.max(a, b);
      let k = this.edges.get(key);
      if (k === undefined) { this.edges.set(key, (k = this.edges.size)); if (k >= this.cutAt.length) { this.cutAt = twice(this.cutAt); this.cuts = twice(this.cuts); } }
      J[o + 4 + e] = k;
    }
  }

  private corner(P: Float32Array, o: number): number {
    const at = this.places, x = P[o], y = P[o + 1], z = P[o + 2], cx = Math.floor(x * 32), cy = Math.floor(y * 32), cz = Math.floor(z * 32), tx = x * 32 - cx < 0.5 ? -1 : 1, ty = y * 32 - cy < 0.5 ? -1 : 1, tz = z * 32 - cz < 0.5 ? -1 : 1;
    const cell = (x: number, y: number, z: number) => ((x & 65535) * 65536 + (z & 65535)) * 65536 + (y & 65535);
    for (let k = 0; k < 8; k++) {
      const has = this.cells.get(cell(cx + (k & 1 ? tx : 0), cy + (k & 2 ? ty : 0), cz + (k & 4 ? tz : 0)));
      if (has) for (const w of has) if (Math.abs(at[w * 3] - x) + Math.abs(at[w * 3 + 1] - y) + Math.abs(at[w * 3 + 2] - z) < 0.006) return w;
    }
    const id = at.length / 3, k = cell(cx, cy, cz), l = this.cells.get(k);
    at.push(x, y, z);
    if (l) l.push(id); else this.cells.set(k, [id]);
    if (id >= this.when.length) { this.when = twice(this.when); this.bend = twice(this.bend); this.gap = twice(this.gap); }
    return id;
  }
}
function twice<T extends Int32Array | Float64Array | Uint8Array>(a: T): T { const b = new (a.constructor as { new(n: number): T })(a.length * 2); b.set(a); return b; }

export class NearFace {
  readonly group = new THREE.Group();
  /** squares in the last choice, and triangles they are cut into */
  squares = 0;
  triangles = 0;
  /** radians a pixel covers */
  private readonly pixel = uniform(0.001);
  private readonly tiles: { g: THREE.BufferGeometry; sheet: Sheet | null }[] = [];
  private readonly rows = new Float32Array(ROW * 4 * MOST);
  private readonly tex: THREE.DataTexture;
  private readonly meshes: { mesh: THREE.Mesh; slot: THREE.InstancedBufferAttribute; ends: THREE.InstancedBufferAttribute }[] = [];
  /** which square each row is of, and the last choice that had it */
  private readonly whose: ({ sheet: Sheet; q: number } | null)[] = Array<null>(MOST).fill(null);
  private readonly kept = new Int32Array(MOST);
  private readonly corners = new Corners();
  private readonly last = { at: new THREE.Vector3(1e9, 0, 0), turn: new THREE.Quaternion(), fov: 0 };

  /** `px` is the pixel of the photographed stone on this wall, 0 for none. */
  constructor(private readonly grain: Grain, private readonly px: number, make: (s: Skin) => THREE.MeshStandardNodeMaterial, private readonly turf = 0) {
    this.tex = new THREE.DataTexture(this.rows, ROW * 16, MOST / 16, THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true;
    const nk = varyingProperty('vec4', 'nfN'), paint = varyingProperty('vec4', 'nfP'), way = varyingProperty('vec4', 'nfW'), who = varyingProperty('vec2', 'nfO'), at = varyingProperty('vec3', 'nfA'), p2 = varyingProperty('vec3', 'nfB'), n2 = varyingProperty('vec3', 'nfC'), s2 = varyingProperty('vec3', 'nfS'), gk = varyingProperty('vec3', 'nfG'), bk = varyingProperty('vec3', 'nfH');
    const mat = make({ nk, paint, way: px ? way : null, who: px ? who : null, gk: vec4(gk, 0), bk, at, now: p2, p2, n2: normalize(n2), s2: normalize(s2) });
    mat.positionNode = this.place(nk, paint, way, who, gk, bk, at, p2, n2, s2);
    for (const n of CUTS) {
      const p: number[] = [], idx: number[] = [], m = n + 1;
      for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) p.push(i / n, j / n, 0);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const a = j * m + i;
        // turned from one to the next, so that no slant runs through the whole
        idx.push(...((i + j) % 2 ? [a, a + 1, a + m, a + 1, a + m + 1, a + m] : [a, a + 1, a + m + 1, a, a + m + 1, a + m]));
      }
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setIndex(idx);
      const slot = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4), ends = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
      for (const q of [slot, ends]) q.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('nfSlot', slot);
      g.setAttribute('nfEnds', ends);
      g.instanceCount = 0;
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.renderOrder = -1; // first, so that what it hides is not worked out
      mesh.visible = false;
      this.group.add(mesh);
      this.meshes.push({ mesh, slot, ends });
    }
  }

  /** One tile of the plain mesh: its triangles in pairs, each pair a square (cliffs.ts). */
  add(g: THREE.BufferGeometry): void { this.tiles.push({ g, sheet: null }); }

  /** A tile has another mesh now (hew.ts). */
  swap(from: THREE.BufferGeometry, to: THREE.BufferGeometry): void {
    const t = this.tiles.find((q) => q.g === from);
    if (t) { this.whose.forEach((w, s) => { if (w && w.sheet === t.sheet) this.whose[s] = null; }); t.g = to; t.sheet = null; }
    this.last.at.x = 1e9; // choose again
  }

  /** Whether the fine one is drawn at a place, and the plain one is not. (That was sunk under it, as deep as its hollows may go. But on ledges thinner than that it came out again on
   *  their other side: great flat shards at the feet of whoever stood on such a rim. Sheets of a mesh that lie closer than they are moved can't be moved, so it is left out.)
   *  In the sun's maps and the water's mirror it is there, for those look at rock that the eye does not. */
  readonly instead = (uniform as N)(0).setGroup(renderGroup).onRenderUpdate((frame: N) => (frame.camera === this.camera && this.group.visible ? this.full : 0));
  private full = 0;
  private camera: THREE.Camera | null = null;

  /** Where the plain mesh casts its shadow from: so far under the fine one that it does not darken it all over. */
  sunk(nk: N): N {
    return Fn(() => {
      const p = vec3(positionLocal).toVar();
      return p.sub(normalize(nk.xyz).mul(this.grain.near(p).mul(Math.min(this.grain.most, 0.25))));
    })();
  }

  private place(nk: N, paint: N, way: N, who: N, gk: N, bk: N, at: N, p2: N, n2: N, s2: N): N {
    const slot = attribute('nfSlot', 'vec4') as N, ends = attribute('nfEnds', 'vec4') as N;
    return Fn(() => {
      const uv = vec2(positionGeometry.xy).toVar();
      // along an edge shared with a coarser square, corners go where that one has them
      const snap = (t: N, cuts: N) => t.mul(cuts).add(0.5).floor().div(cuts);
      If(uv.y.lessThan(1e-4), () => { uv.x.assign(snap(uv.x, ends.x)); }).ElseIf(uv.y.greaterThan(1 - 1e-4), () => { uv.x.assign(snap(uv.x, ends.z)); });
      If(uv.x.lessThan(1e-4), () => { uv.y.assign(snap(uv.y, ends.w)); }).ElseIf(uv.x.greaterThan(1 - 1e-4), () => { uv.y.assign(snap(uv.y, ends.y)); });
      const k = int(slot.x).toVar(), base = ivec2(k.mod(16).mul(ROW), k.div(16)).toVar();
      const get = (i: number) => textureLoad(this.tex, base.add(ivec2(i, 0)), int(0));
      const four = (o: number) => [0, 1, 2, 3].map((c) => get(c * 4 + o).toVar());
      const lay = (q: N[]) => mix(mix(q[0], q[1], uv.x), mix(q[3], q[2], uv.x), uv.y);
      const P = four(0), M = four(1), p = lay(P).xyz.toVar(), n4 = lay(M).toVar(), n = normalize(n4.xyz).toVar();
      // (moss lies over the rock's small steps like a blanket: as sharp as in bare rock they stuck out of it like combs)
      const much = this.grain.near(p).mul(1 - 0.92 * Math.min(1, Math.max(0, (this.turf - 0.35) / 0.35))).toVar();
      // rounded between its corners as their normals say, or metre-wide squares would show at the edge of a rock
      const pull = (c: number) => p.sub(normalize(M[c].xyz).mul(dot(p.sub(P[c].xyz), normalize(M[c].xyz))));
      const round = mix(mix(pull(0), pull(1), uv.x), mix(pull(3), pull(2), uv.x), uv.y);
      // (but not over a sharp corner, where that would raise a lip)
      const alike = smoothstep(0.76, 0.95, length(lay(M.map((q) => normalize(q.xyz)))));
      p.assign(mix(p, round, much.mul(0.6).mul(alike)));
      nk.assign(vec4(n, n4.w));
      paint.assign(lay(four(2)));
      const w = lay(four(3)).toVar();
      way.assign(w);
      who.assign(slot.zw);
      const open = (w: N) => vec3(w.div(65536).floor(), w.div(256).floor().mod(256), w.mod(256)).sub(127).toVar(), G = P.map((q) => open(q.w)), b = get(16).toVar(), h = get(17).toVar();
      const face = normalize(lay(G)).toVar(), turns = [h.x, h.y, h.z, h.w].map((q) => normalize(open(q)).toVar()), bent = normalize(lay(turns)).toVar(), big = lay([b.x, b.y, b.z, b.w].map((q, i) => G[i].div(127).mul(q))).toVar();
      gk.assign(face);
      bk.assign(bent);
      const dist = length(p.sub(this.grain.eye)).toVar();
      at.assign(p.sub(big)); // where it stood before its big forms were given it
      // (told corner by corner, as the bend below is: were each square to have its own, two of them would lift the edge they share by different amounts, and the
      // slit between them showed as a hairline drawn with a ruler)
      const of4 = (q: N) => lay([q.x, q.y, q.z, q.w]), gap = of4(get(19).toVar()).toVar();
      const seen = this.px ? sharp(float(this.px * BROAD), length(bent.xz)) : null, known = seen ? select(w.z.mul(seen.on).greaterThan(0.5), seen.px, float(0)) : float(0);
      // Relief goes out the way the stone now faces, and no further than its bends allow: pushed the way the survey's wall faced, the sides of a ledge or
      // a crack slid over one another and stood there as torn flakes
      const bend = of4(get(18).toVar()).toVar();
      much.mulAssign(float(0.4).div(max(bend.mul(this.grain.most), 0.4)));
      const turned = step(dot(bent, face), 0.7).toVar(), looks = normalize(mix(face, bent, turned)).toVar(); // (as grain.ts has it for the picture)
      const to = this.grain.lift(p, n, looks, normalize(mix(n, bent, smoothstep(0.98, 0.9, dot(bent, face)))), turned, dist.mul(this.pixel), gap, known, much);
      p2.assign(to.p2);
      // (its own relief was worked out for the wall as it was: the big forms turn it by as much as they turned that)
      n2.assign(normalize(to.n2.add(bent.sub(face))));
      s2.assign(normalize(to.s2.add(bent.sub(looks))));
      return to.p2.add(to.n2.mul(to.skin));
    })();
  }


  update(camera: THREE.PerspectiveCamera, tall: number): void {
    const eye = camera.position, L = this.last;
    this.camera = camera; // (or the plain mesh is never left out, and comes through every hollow of the fine one: from December 24 to 25 each wall within reach was patches of both)
    this.pixel.value = (camera.fov * Math.PI) / 180 / tall;
    const jumped = L.at.distanceTo(eye) > 3;
    if (L.at.distanceTo(eye) < 0.12 && L.turn.angleTo(camera.quaternion) < 0.06 && Math.abs(L.fov - camera.fov) < 2) return;
    L.at.copy(eye);
    L.turn.copy(camera.quaternion);
    L.fov = camera.fov;
    (this.grain.eye.value as THREE.Vector3).copy(eye);
    this.choose(camera, tall, jumped);
  }

  private choose(camera: THREE.PerspectiveCamera, tall: number, jumped: boolean): void {
    const eye = camera.position, wide = new THREE.PerspectiveCamera(Math.min(150, camera.fov + 14), camera.aspect, 0.05, REACH * 2);
    wide.position.copy(eye);
    wide.quaternion.copy(camera.quaternion);
    wide.updateMatrixWorld();
    const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(wide.projectionMatrix, wide.matrixWorldInverse));
    const angle = (camera.fov * Math.PI) / 180 / tall, planes = view.planes.flatMap(({ normal: n, constant }) => [n.x, n.y, n.z, constant]), most = this.grain.most;
    const seen = (x: number, y: number, z: number, r: number): boolean => { for (let k = 0; k < 24; k += 4) if (planes[k] * x + planes[k + 1] * y + planes[k + 2] * z + planes[k + 3] < -r) return false; return true; };
    // the nearest first: how far, to the thousandth of a millimetre, and which, in one number
    const near: Sheet[] = [], from: number[] = [];
    let n = 0, all = 0;
    for (const t of this.tiles) {
      const b = t.g.boundingSphere!;
      if (b.center.distanceTo(eye) > b.radius + REACH || !view.intersectsSphere(b)) continue;
      const S = (t.sheet ??= new Sheet(t.g)), F = S.facts;
      near.push(S); from.push(all);
      for (let k = 0; k < S.blocks.length; k += 4) {
        const B = S.blocks, r = B[k + 3];
        if (Math.hypot(B[k] - eye.x, B[k + 1] - eye.y, B[k + 2] - eye.z) - r > REACH || !seen(B[k], B[k + 1], B[k + 2], r * 1.3 + most)) continue;
        const q0 = (k / 4) * BLOCK, q1 = Math.min(q0 + BLOCK, S.count);
        for (let q = q0; q < q1; q++) {
          const f = q * FACTS, r = F[f + 3], d = Math.hypot(F[f] - eye.x, F[f + 1] - eye.y, F[f + 2] - eye.z);
          if (d - r > REACH || !seen(F[f], F[f + 1], F[f + 2], r * 1.3 + most)) continue;
          if (n === order.length) { const more = new Float64Array(n * 2); more.set(order); order = more; }
          order[n++] = Math.round(Math.max(d - r, 0.15) * 1e6) * SQUARES + all + q;
        }
      }
      all += S.count;
    }
    const sorted = order.subarray(0, n).sort(), N = Math.min(n, MOST);
    for (let i = 0, t = 0; i < N; i++) {
      const id = sorted[i] % SQUARES;
      if (!(id >= from[t] && id < from[t] + near[t].count)) { t = from.length - 1; while (from[t] > id) t--; }
      const S = near[t], q = (found[i] = id - from[t]), f = q * FACTS, F = S.facts;
      whose[i] = S;
      far[i] = Math.max(Math.hypot(F[f] - eye.x, F[f + 1] - eye.y, F[f + 2] - eye.z) - F[f + 3], 0.15);
    }
    // As far as all of them are among these the plain mesh is left out, and there the relief has died away. It comes back slowly, or it would swell and sink as the eye turns
    this.full = n > MOST ? far[N - 1] : REACH;
    const R0 = this.grain.reach.value as number;
    this.grain.reach.value = jumped ? this.full : Math.min(this.full, R0 * 1.03);
    // cut to a few pixels a side, and coarser all round if that is too much
    for (let px = 6; ; px *= 1.25) {
      let sum = 0;
      for (let i = 0; i < N; i++) {
        const want = whose[i]!.facts[found[i] * FACTS + 4] / Math.max(far[i] * angle * px, 0.006);
        let k = 0;
        while (k < CUTS.length - 1 && CUTS[k] < want) k++;
        cut[i] = k;
        sum += 2 * CUTS[k] ** 2;
      }
      this.triangles = sum;
      if (sum <= TRIANGLES || px > 60) break;
    }
    this.squares = N;
    // each edge is cut as its coarser side is, and each corner bends as sharply, and is cut as coarse, as the sharpest and the coarsest square round it
    const C = this.corners, turn = C.begin();
    for (let i = 0; i < N; i++) {
      const S = whose[i]!, q = found[i], f = q * FACTS, bend = S.facts[f + 5], c = CUTS[cut[i]], gap = S.facts[f + 6] / c;
      if (S.known !== C.age) { S.ids.fill(-1); S.known = C.age; }
      if (S.ids[q * 8] < 0) C.name(S, q);
      for (let e = 0; e < 4; e++) {
        const v = S.ids[q * 8 + e], k = S.ids[q * 8 + 4 + e];
        if (C.when[v] !== turn) { C.when[v] = turn; C.bend[v] = Math.max(0, bend); C.gap[v] = Math.max(0, gap); } else { if (bend > C.bend[v]) C.bend[v] = bend; if (gap > C.gap[v]) C.gap[v] = gap; }
        if (C.cutAt[k] !== turn) { C.cutAt[k] = turn; C.cuts[k] = c; } else if (c < C.cuts[k]) C.cuts[k] = c;
      }
    }
    // whoever has a row in the list keeps it, and the others get those of squares that are out of it
    const R = this.rows;
    for (let i = 0; i < N; i++) { const s = whose[i]!.row[found[i]]; if (s >= 0) this.kept[s] = turn; }
    for (let i = 0, free = 0; i < N; i++) {
      const S = whose[i]!, q = found[i];
      if (S.row[q] >= 0) continue;
      while (this.kept[free] === turn) free++;
      const had = this.whose[free];
      if (had) had.sheet.row[had.q] = -1;
      this.whose[free] = { sheet: S, q };
      this.kept[free] = turn;
      S.row[q] = free;
      S.write(q, R, free * ROW * 4);
    }
    const count = CUTS.map(() => 0);
    for (let i = 0; i < N; i++) {
      const S = whose[i]!, q = found[i], s = S.row[q], o = (s * ROW + 18) * 4, J = S.ids, O = S.who, a = S.squares[q * 6];
      for (let c = 0; c < 4; c++) { const v = J[q * 8 + c]; R[o + c] = C.bend[v]; R[o + 4 + c] = C.gap[v]; }
      const m = this.meshes[cut[i]], n = count[cut[i]]++;
      m.slot.setXYZW(n, s, CUTS[cut[i]], O ? O[a * 2] : 255, O ? O[a * 2 + 1] : 255);
      m.ends.setXYZW(n, C.cuts[J[q * 8 + 4]], C.cuts[J[q * 8 + 5]], C.cuts[J[q * 8 + 6]], C.cuts[J[q * 8 + 7]]);
    }
    this.tex.needsUpdate = true;
    this.meshes.forEach((m, k) => {
      (m.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = count[k];
      m.mesh.visible = count[k] > 0;
      if (count[k]) for (const q of [m.slot, m.ends]) { q.clearUpdateRanges(); q.addUpdateRange(0, count[k] * 4); q.needsUpdate = true; }
    });
  }
}
