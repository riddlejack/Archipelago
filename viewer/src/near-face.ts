// The rock within reach. Around the eye every square of a cliff's mesh is drawn again as a fine grid whose corners the grain lifts and sinks, so that
// ledges, cracks and pebbles stand out of the wall, hide one another and break its outline. Further off the lifting dies away and the plain mesh
// takes over; under the fine one it is sunk out of sight, and still casts the shadow.
import * as THREE from 'three/webgpu';
import {
  Fn, If, attribute, dot, float, int, ivec2, length, max, mix, normalize, positionLocal, positionGeometry, select, smoothstep, step, textureLoad, uniform, varyingProperty, vec2, vec3, vec4,
} from './nodes';
import { BROAD, sharp } from './stone';
import { REACH, type Grain } from './grain';
import type { Skin } from './cliffs';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const CUTS = [2, 4, 8, 16, 32, 64]; // a square cut into so many each way
const MOST = 4096; // squares drawn at once
const TRIANGLES = 300_000;
const ROW = 20; // texels a square: for each corner its place (w: which way the mesh faces), its normal, its colour and which way the wall looks; then how far each stands out (bulge.ts), which way the mesh faces with that, how sharply it bends there, and how fine it is cut
const pack = (G: Int8Array, v: number) => (G[v * 4] + 127) * 65536 + (G[v * 4 + 1] + 127) * 256 + G[v * 4 + 2] + 127;

export class NearFace {
  readonly group = new THREE.Group();
  /** squares in the last choice, and triangles they are cut into */
  squares = 0;
  triangles = 0;
  /** radians a pixel covers */
  private readonly pixel = uniform(0.001);
  private readonly tiles: { g: THREE.BufferGeometry }[] = [];
  private readonly rows = new Float32Array(ROW * 4 * MOST);
  private readonly tex: THREE.DataTexture;
  private readonly meshes: { mesh: THREE.Mesh; slot: THREE.InstancedBufferAttribute; ends: THREE.InstancedBufferAttribute }[] = [];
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
  add(g: THREE.BufferGeometry): void { this.tiles.push({ g }); }

  /** A tile has another mesh now (hew.ts). */
  swap(from: THREE.BufferGeometry, to: THREE.BufferGeometry): void {
    const t = this.tiles.find((q) => q.g === from);
    if (t) t.g = to;
    this.last.at.x = 1e9; // choose again
  }

  /** Where the plain mesh goes: under the fine one, as deep as that may sink. */
  sunk(nk: N): N {
    return Fn(() => {
      const p = vec3(positionLocal).toVar();
      return p.sub(normalize(nk.xyz).mul(this.grain.near(p).mul(this.grain.most).add(smoothstep(REACH, REACH * 0.9, length(p.sub(this.grain.eye))).mul(0.015))));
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
    this.pixel.value = (camera.fov * Math.PI) / 180 / tall;
    if (L.at.distanceTo(eye) < 0.12 && L.turn.angleTo(camera.quaternion) < 0.06 && Math.abs(L.fov - camera.fov) < 2) return;
    L.at.copy(eye);
    L.turn.copy(camera.quaternion);
    L.fov = camera.fov;
    (this.grain.eye.value as THREE.Vector3).copy(eye);
    this.choose(camera, tall);
  }

  private choose(camera: THREE.PerspectiveCamera, tall: number): void {
    const eye = camera.position, wide = new THREE.PerspectiveCamera(Math.min(150, camera.fov + 14), camera.aspect, 0.05, REACH * 2);
    wide.position.copy(eye);
    wide.quaternion.copy(camera.quaternion);
    wide.updateMatrixWorld();
    const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(wide.projectionMatrix, wide.matrixWorldInverse));
    const ball = new THREE.Sphere(), angle = (camera.fov * Math.PI) / 180 / tall;
    const found: { t: number; i: number; v: number[]; d: number; long: number; cut: number }[] = [];
    this.tiles.forEach((t, ti) => {
      const b = t.g.boundingSphere!;
      if (b.center.distanceTo(eye) > b.radius + REACH || !view.intersectsSphere(b)) return;
      const P = t.g.getAttribute('position').array as Float32Array, I = t.g.index!.array as Uint32Array;
      for (let i = 0; i < I.length; i += 6) {
        // a pair of triangles (a b c)(a c d) is the square a b c d
        const v = [I[i], I[i + 1], I[i + 2], I[i + 5]], a = v[0] * 3, c = v[2] * 3;
        const x = (P[a] + P[c]) / 2, y = (P[a + 1] + P[c + 1]) / 2, z = (P[a + 2] + P[c + 2]) / 2, r = Math.hypot(P[a] - x, P[a + 1] - y, P[a + 2] - z);
        const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
        if (d - r > REACH) continue;
        ball.center.set(x, y, z);
        ball.radius = r * 1.3 + this.grain.most;
        if (!view.intersectsSphere(ball)) continue;
        let long = 0;
        for (let e = 0; e < 4; e++) { const p = v[e] * 3, q = v[(e + 1) % 4] * 3; long = Math.max(long, Math.hypot(P[p] - P[q], P[p + 1] - P[q + 1], P[p + 2] - P[q + 2])); }
        found.push({ t: ti, i, v, d: Math.max(d - r, 0.15), long, cut: 0 });
      }
    });
    found.sort((p, q) => p.d - q.d);
    found.length = Math.min(found.length, MOST);
    // cut to a few pixels a side, and coarser all round if that is too much
    for (let px = 6; ; px *= 1.25) {
      let n = 0;
      for (const f of found) {
        const want = f.long / Math.max(f.d * angle * px, 0.006);
        f.cut = CUTS.findIndex((c) => c >= want);
        if (f.cut < 0) f.cut = CUTS.length - 1;
        n += 2 * CUTS[f.cut] ** 2;
      }
      this.triangles = n;
      if (n <= TRIANGLES || px > 60) break;
    }
    this.squares = found.length;
    // Corners are known by their place: tiles share them, but round them each in its own way, a fraction of a millimetre apart
    const cells = new Map<number, number[]>(), places: number[] = [], known = new Map<number, number>();
    const corner = (t: number, v: number): number => {
      const own = t * 4194304 + v, had = known.get(own);
      if (had !== undefined) return had;
      const P = this.tiles[t].g.getAttribute('position').array as Float32Array, q = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], c = q.map((x) => Math.floor(x * 32)), to = q.map((x, a) => (x * 32 - c[a] < 0.5 ? -1 : 1));
      const cell = (x: number, y: number, z: number) => ((x & 65535) * 65536 + (z & 65535)) * 65536 + (y & 65535);
      let id = -1;
      for (let k = 0; k < 8 && id < 0; k++) for (const w of cells.get(cell(c[0] + (k & 1 ? to[0] : 0), c[1] + (k & 2 ? to[1] : 0), c[2] + (k & 4 ? to[2] : 0))) ?? []) {
        if (Math.abs(places[w * 3] - q[0]) + Math.abs(places[w * 3 + 1] - q[1]) + Math.abs(places[w * 3 + 2] - q[2]) < 0.006) { id = w; break; }
      }
      if (id < 0) {
        id = places.length / 3;
        places.push(...q);
        const k = cell(c[0], c[1], c[2]), l = cells.get(k);
        if (l) l.push(id); else cells.set(k, [id]);
      }
      known.set(own, id);
      return id;
    };
    // each edge is cut as its coarser side is, and each corner bends as sharply, and is cut as coarse, as the sharpest and the coarsest square round it
    const edge = new Map<number, number>(), key = (a: number, b: number) => Math.min(a, b) * 1048576 + Math.max(a, b), bends: number[] = [], gaps: number[] = [];
    const ids = found.map((f) => {
      const g = this.tiles[f.t].g, P = g.getAttribute('position').array as Float32Array, H = g.getAttribute('bk').array as Int8Array, id = f.v.map((v) => corner(f.t, v));
      const apart = (A: ArrayLike<number>, w: number, a: number, b: number) => Math.hypot(A[a * w] - A[b * w], A[a * w + 1] - A[b * w + 1], A[a * w + 2] - A[b * w + 2]);
      let bend = 0;
      for (const [a, b] of [[f.v[0], f.v[2]], [f.v[1], f.v[3]]]) bend = Math.max(bend, apart(H, 4, a, b) / 127 / Math.max(apart(P, 3, a, b), 0.05));
      const gap = Math.max(apart(P, 3, f.v[0], f.v[1]), apart(P, 3, f.v[0], f.v[3])) / CUTS[f.cut];
      for (let e = 0; e < 4; e++) {
        const k = key(id[e], id[(e + 1) % 4]);
        edge.set(k, Math.min(CUTS[f.cut], edge.get(k) ?? 1e9));
        bends[id[e]] = Math.max(bends[id[e]] ?? 0, bend);
        gaps[id[e]] = Math.max(gaps[id[e]] ?? 0, gap);
      }
      return id;
    });
    const count = CUTS.map(() => 0), R = this.rows;
    found.forEach((f, s) => {
      const g = this.tiles[f.t].g, P = g.getAttribute('position').array as Float32Array, M = g.getAttribute('nk').array as Int8Array, C = g.getAttribute('paint').array as Uint8Array, G = g.getAttribute('gk').array as Int8Array, B = g.getAttribute('big').array as Float32Array, H = g.getAttribute('bk').array as Int8Array;
      const W = g.getAttribute('way')?.array as Int8Array | undefined;
      f.v.forEach((v, c) => {
        const o = (s * ROW + c * 4) * 4;
        for (let a = 0; a < 3; a++) R[o + a] = P[v * 3 + a];
        R[(s * ROW + 16) * 4 + c] = B[v];
        R[o + 3] = pack(G, v);
        R[(s * ROW + 17) * 4 + c] = pack(H, v);
        R[(s * ROW + 18) * 4 + c] = bends[ids[s][c]];
        R[(s * ROW + 19) * 4 + c] = gaps[ids[s][c]];
        for (let a = 0; a < 4; a++) { R[o + 4 + a] = M[v * 4 + a] / 127; R[o + 8 + a] = C[v * 4 + a] / 255; R[o + 12 + a] = W ? W[v * 4 + a] / 127 : 0; }
      });
      const m = this.meshes[f.cut], n = count[f.cut]++;
      const O = g.getAttribute('who')?.array as Float32Array | undefined;
      m.slot.setXYZW(n, s, CUTS[f.cut], O ? O[f.v[0] * 2] : 255, O ? O[f.v[0] * 2 + 1] : 255);
      const e = [0, 1, 2, 3].map((i) => edge.get(key(ids[s][i], ids[s][(i + 1) % 4])) ?? CUTS[f.cut]);
      m.ends.setXYZW(n, e[0], e[1], e[2], e[3]);
    });
    this.tex.needsUpdate = true;
    this.meshes.forEach((m, k) => {
      (m.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = count[k];
      m.mesh.visible = count[k] > 0;
      m.slot.needsUpdate = m.ends.needsUpdate = true;
    });
  }
}
