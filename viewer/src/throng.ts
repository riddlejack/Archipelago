// A square full of people: rows of chairs and a standing crowd behind barriers, for the hours something is on there
// (photocopy/gatherings.py says what, where and when). Tens of thousands cannot each be worked out in every frame, so
// they are laid out once, in squares of ground, and what one of these needs to be drawn is kept until the eye comes
// nearer or goes away. The nearest are drawn like everybody else in the street, those behind them in their far shape,
// and the rest as a few faces each in the colours of their clothes.
import * as THREE from 'three/webgpu';
import { Fn, attribute, cos, float, int, ivec2, mix, normalize, positionWorld, select, sin, smoothstep, step, textureLoad, transformNormalToView, varying, vec3, vec4 } from './nodes';
import { lampLight } from './lamplight';
import { Area, type Site } from './doings-site';
import { hash } from './roads';
import type { ThrongDoc } from './folk';
import type { People, PersonAt, Crowd } from './people';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** how far each way of drawing them reaches (m, at a 50 degree view), and how many of it at most */
const NEAR = 32, NEARS = 420, MID = 95, MIDS = 5200, FARS = 30000;
/** the squares they are kept in, metres; people as different from one another as a crowd has to be */
const CELL = 9, FACES = 420;
/** before it begins and after it ends, hours in which they come and go */
const COMING = 1.6, GOING = 0.7;
const FENCE = 2.3, CHAIR_REACH = 48;

/** One of the squares of ground and who is in it, those who come first first. */
interface Cell {
  x: number; y: number; z: number; n: number;
  /** x, y, z, yaw, which face, 1 on a chair, luck */
  who: Float32Array;
  /** what is drawn of them from further off, once worked out, and when that was */
  a?: Float32Array; b?: Float32Array; c?: Float32Array; t: number;
  /** themselves, once somebody has come close */
  people?: PersonAt[];
}
interface Held { doc: ThrongDoc; area: Area; cells: Cell[]; chairs: THREE.InstancedMesh | null; seats: Float32Array; fence: THREE.InstancedMesh | null; share: number; r: number }

const WHO = 7;

/** A few faces: legs, body with its arms, head and hair. `sat` is where each point goes on somebody sitting down, `of` what it is painted as. */
function figure(): THREE.BufferGeometry {
  const P: number[] = [], S: number[] = [], M: number[] = [], O: number[] = [], I: number[] = [];
  type Ring = [y: number, rx: number, rz: number, z: number, sy: number, sz: number, of: number];
  const tube = (n: number, cx: number, rings: Ring[]): void => {
    const v0 = P.length / 3;
    rings.forEach(([y, rx, rz, z, sy, sz, of]) => {
      for (let i = 0; i < n; i++) {
        const a = ((i + 0.5) / n) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
        P.push(cx + s * rx, y, z + c * rz); S.push(cx * 1.15 + s * rx, sy, sz + c * rz); M.push(s, 0, c); O.push(of);
      }
    });
    for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < n; i++) { const a = v0 + r * n + i, b = v0 + r * n + ((i + 1) % n), d = a + n, e = b + n; I.push(a, b, d, b, e, d); }
  };
  // from the ground up; 0 trousers, 1 top, 2 skin, 3 hair, 4 shoes
  for (const x of [-0.092, 0.092]) tube(4, x, [[0, 0.055, 0.12, 0.03, 0, 0.36, 4], [0.09, 0.06, 0.07, -0.02, 0.09, 0.30, 0], [0.50, 0.075, 0.08, 0, 0.50, 0.36, 0], [0.90, 0.10, 0.11, 0, 0.54, 0.0, 0]]);
  tube(6, 0, [[0.80, 0.19, 0.125, 0, 0.50, 0.0, 1], [1.12, 0.205, 0.125, 0, 0.72, -0.02, 1], [1.36, 0.245, 0.125, 0, 0.96, -0.03, 1], [1.46, 0.155, 0.09, -0.01, 1.06, -0.03, 1], [1.50, 0.06, 0.06, 0, 1.10, -0.02, 2]]);
  tube(6, 0, [[1.50, 0.055, 0.06, 0.0, 1.10, -0.01, 2], [1.58, 0.066, 0.082, 0.012, 1.18, 0.002, 2], [1.66, 0.078, 0.097, 0.0, 1.26, -0.01, 2.5], [1.725, 0.066, 0.082, -0.01, 1.325, -0.02, 3], [1.755, 0.02, 0.025, -0.01, 1.355, -0.02, 3]]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('sat', new THREE.Float32BufferAttribute(S, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(M, 3)); g.setAttribute('of', new THREE.Float32BufferAttribute(O, 1));
  g.setIndex(I);
  return g;
}

/** Boxes without the ends one never sees, merged. */
function boxes(l: [x: number, y: number, z: number, w: number, h: number, d: number, tilt?: number][]): THREE.BufferGeometry {
  const P: number[] = [], M: number[] = [], I: number[] = [];
  for (const [x, y, z, w, h, d, tilt = 0] of l) {
    const c = Math.cos(tilt), s = Math.sin(tilt), at = (i: number, j: number, k: number): number[] => { const v = (j * h) / 2, u = (k * d) / 2; return [x + (i * w) / 2, y + v * c - u * s, z + v * s + u * c]; };
    for (const [n, q] of [[[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]], [[0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]], [[1, 0, 0], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]]], [[-1, 0, 0], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]], [[0, 1, 0], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]]] as [number[], number[][]][]) {
      const v = P.length / 3;
      for (const p of q) { P.push(...at(p[0], p[1], p[2])); M.push(n[0], n[1] * c - n[2] * s, n[1] * s + n[2] * c); }
      I.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(M, 3)); g.setIndex(I);
  return g;
}
const seat = (): THREE.BufferGeometry => boxes([[0, 0.455, 0, 0.44, 0.025, 0.42], [0, 0.67, -0.235, 0.43, 0.30, 0.018, -0.18], ...[-1, 1].flatMap((s): [number, number, number, number, number, number][] => [[s * 0.205, 0.225, 0.19, 0.022, 0.45, 0.022], [s * 0.205, 0.30, -0.21, 0.022, 0.60, 0.022]])]);
/** What keeps a crowd in its place everywhere: a steel frame with bars, on two feet. */
const barrier = (): THREE.BufferGeometry => boxes([[0, 1.08, 0, 2.2, 0.032, 0.032], [0, 0.20, 0, 2.2, 0.028, 0.028], [-1.09, 0.56, 0, 0.032, 1.08, 0.032], [1.09, 0.56, 0, 0.032, 1.08, 0.032], [-0.85, 0.02, 0, 0.05, 0.03, 0.62], [0.85, 0.02, 0, 0.05, 0.03, 0.62], ...Array.from({ length: 13 }, (_, i): [number, number, number, number, number, number] => [-0.94 + i * 0.1567, 0.64, 0, 0.014, 0.88, 0.014])]);

export class Throng {
  readonly group = new THREE.Group();
  /** how many are here at this hour, and at the fullest */
  here = 0; size = 0;
  private readonly all: Held[] = [];
  private readonly mid: Crowd;
  private readonly far: { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; at: THREE.InstancedBufferAttribute[] };
  private readonly frustum = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private readonly was = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere();
  private frame = 0;
  private stale = true;
  /** The rows of the faces in this crowd, which are never given to anybody else. */
  private readonly faces: { stand: PersonAt; sit: PersonAt; row: number }[] = [];

  constructor(docs: ThrongDoc[], private readonly people: People, private readonly site: Site, hour: number) {
    this.mid = people.crowd(MIDS);
    for (let i = 0, k = 0; i < FACES; k++) {
      const seed = 90001 + k * 37;
      // nobody comes to this in bathing things
      if (k < FACES * 3 && /Bare|Swim/.test(people.who(seed).wears.top)) continue;
      i++;
      const one = (act?: PersonAt['act']): PersonAt => ({ x: 0, y: 0, z: 0, yaw: 0, speed: 0, phase: 0, seed, act, free: act ? true : undefined, child: hash(k, 7) < 0.06, same: true }), stand = one(), sit = one('sit');
      this.faces.push({ stand, sit, row: people.keep(stand) });
      people.keep(sit);
    }
    const base = figure(), geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    for (const k of ['position', 'sat', 'normal', 'of']) geo.setAttribute(k, base.getAttribute(k));
    const at = ['ta', 'tb'].map((k) => { const q = new THREE.InstancedBufferAttribute(new Float32Array(FARS * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute; geo.setAttribute(k, q); return q; });
    geo.instanceCount = 0;
    const mesh = new THREE.Mesh(geo, this.paint());
    mesh.name = 'a crowd, far off'; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = true;
    this.far = { mesh, geo, at };
    this.group.add(mesh);
    for (const d of docs) this.lay(d);
    this.hour(hour);
  }

  /** Those far off: cloth, skin and hair from the same row that the near ones are painted from. */
  private paint(): THREE.Material {
    const m = new THREE.MeshStandardNodeMaterial({ metalness: 0, roughness: 0.88 }), A = attribute('ta', 'vec4') as N, B = attribute('tb', 'vec4') as N, of = attribute('of', 'float') as N, turn = (v: N): N => vec3(v.x.mul(cos(A.w)).add(v.z.mul(sin(A.w))), v.y, v.z.mul(cos(A.w)).sub(v.x.mul(sin(A.w))));
    const p = mix(attribute('position', 'vec3'), attribute('sat', 'vec3'), B.y) as N;
    m.positionNode = turn(p.mul(B.z)).add(A.xyz);
    m.normalNode = transformNormalToView(normalize(varying(turn(attribute('normal', 'vec3').add(vec3(0, 0.25, 0)))))) as N;
    const look = (k: number): N => textureLoad(this.people.faces, ivec2(int(k), int(B.x.add(0.5))), int(0)), un = (h: N): N => vec3(h.mod(256), h.div(256).floor().mod(256), h.div(65536).floor()).div(255), sq = (v: N): N => v.mul(v);
    const c = varying(Fn(() => {
      const l2 = look(2).toVar(), l3 = look(3).toVar(), l4 = look(4).toVar(), hat = step(0.5, look(0).w).toVar();
      const legs = sq(un(l3.y)).toVar(), top = sq(un(l2.z)).toVar(), skin = sq(un(l2.x)).toVar(), hair = mix(sq(un(l2.y)), sq(un(l4.y)), hat).toVar(), shoe = sq(un(l3.z)).toVar();
      const q = select(of.lessThan(0.5), legs, select(of.lessThan(1.5), top, select(of.lessThan(2.25), skin, select(of.lessThan(2.75), mix(skin, hair, 0.6), select(of.lessThan(3.5), hair, shoe)))));
      // among so many little light comes down to their feet
      return q.mul(mix(float(0.30), float(1), smoothstep(0.15, 1.35, p.y.add(B.y.mul(0.35)))));
    })()) as N;
    m.colorNode = vec4(c, 1);
    m.emissiveNode = c.mul(lampLight(positionWorld)).mul(0.8);
    return m;
  }

  /** Find each one a place: sectors with barriers round them and ways between, chairs in rows toward the front, and behind them whoever stands. */
  private lay(doc: ThrongDoc): void {
    const area = new Area(doc.area), [fx, fz] = doc.toward, dx = fx - area.cx, dz = fz - area.cz, D = Math.hypot(dx, dz) || 1, ux = dx / D, uz = dz / D, { site } = this;
    // `a` metres back from what they look at, `b` to its left
    const at = (a: number, b: number): [number, number] => [fx - ux * a + uz * b, fz - uz * a - ux * b];
    let a1 = 0, b0 = 0, b1 = 0, a0 = Infinity;
    for (let i = 0; i < doc.area.length; i += 2) { const x = doc.area[i] - fx, z = doc.area[i + 1] - fz, a = -(x * ux + z * uz), b = x * uz - z * ux; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const big = area.size > 2500, clear = big ? 32 : 5, WIDE = 25, DEEP = 19, WAY = 3.2, MIDDLE = 6.5, seats = Math.round(doc.n * doc.seated);
    a0 = Math.max(a0, clear);
    const map = new Map<string, number[]>(), sat: number[] = [], posts: number[] = [], key = Math.round(area.size) % 997;
    const put = (x: number, z: number, y: number, on: boolean, k: number): void => {
      const c = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`, l = map.get(c) ?? map.set(c, []).get(c)!;
      l.push(x, y, z, Math.atan2(fx - x, fz - z) + (hash(k, 11) - 0.5) * (on ? 0.18 : 0.7), Math.floor(hash(k, 12) * FACES), on ? 1 : 0, Math.min(0.999, hash(k, 13)));
    };
    // where a sector lies, or a barrier: its rows run across, and a broad way goes up the middle
    const way = (b: number): boolean => { const c = Math.abs(b) - MIDDLE / 2; return big && (c < 0 || c % (WIDE + WAY) > WIDE); };
    let n = 0, k = key * 100000, block = 0;
    for (let a = a0; a < a1 && n < doc.n; block++) {
      const end = big ? Math.min(a1, a + DEEP) : a1, first = a, chairs = n < seats, deep = chairs ? 0.92 : 0.70, wide = chairs ? 0.56 : 0.62;
      for (let r = 0; a < end && n < doc.n; r++, a += deep) for (let b = b0 + (chairs || r % 2 ? 0 : wide / 2); b < b1 && n < doc.n; b += wide) {
        if (way(b)) continue;
        k++;
        const j = chairs ? 0.03 : 0.26, [x, z] = at(a + (hash(k, 14) - 0.5) * j, b + (hash(k, 15) - 0.5) * j);
        // toward the back and the sides there is more room
        if (!chairs && hash(k, 16) < 0.10 + 0.35 * Math.min(1, (a - a0) / 170)) continue;
        if (!area.has(x, z) || !site.free(x, z, 0.28, 0.5, true)) continue;
        const y = site.height(x, z);
        n++;
        if (chairs) sat.push(x, y, z, Math.atan2(ux, uz));
        put(x, z, y, chairs, k);
      }
      if (big) {
        // barriers along the front and the back of the sector, and beside the ways
        const post = (a: number, b: number, along: boolean): void => { const [x, z] = at(a, b); if (area.has(x, z) && site.free(x, z, 0.5, 0.5, true)) posts.push(x, site.height(x, z), z, Math.atan2(ux, uz) + (along ? Math.PI / 2 : 0)); };
        for (let b = b0; b < b1; b += FENCE) if (!way(b - FENCE / 2) && !way(b + FENCE / 2)) { post(first - 0.8, b, false); }
        for (let s = -1; s <= 1; s += 2) for (let i = 0; i < 12; i++) for (const e of [0.35, WIDE - 0.35]) { const b = s * (MIDDLE / 2 + i * (WIDE + WAY) + e); if (b > b0 && b < b1) for (let q = first; q < end - 1; q += FENCE) post(q + FENCE / 2, b, true); }
      }
      a = end + (big ? WAY : 0);
    }
    const cells: Cell[] = [];
    for (const l of map.values()) {
      const n = l.length / WHO, order = Array.from({ length: n }, (_, i) => i).sort((p, q) => l[p * WHO + 6] - l[q * WHO + 6]), who = new Float32Array(l.length);
      let x = 0, y = 0, z = 0;
      order.forEach((i, j) => { for (let q = 0; q < WHO; q++) who[j * WHO + q] = l[i * WHO + q]; x += l[i * WHO] / n; y += l[i * WHO + 1] / n; z += l[i * WHO + 2] / n; });
      cells.push({ x, y, z, n, who, t: -1 });
    }
    const steel = new THREE.MeshStandardNodeMaterial({ color: 0x9ba1a4, roughness: 0.42, metalness: 0.75 }), fence = posts.length ? new THREE.InstancedMesh(barrier(), steel, posts.length / 4) : null, turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
    if (fence) {
      for (let i = 0; i < posts.length / 4; i++) fence.setMatrixAt(i, this.m.compose(v.set(posts[i * 4], posts[i * 4 + 1], posts[i * 4 + 2]), turn.setFromAxisAngle(up, posts[i * 4 + 3]), one));
      fence.name = 'barriers'; fence.castShadow = fence.receiveShadow = true; fence.frustumCulled = false;
      this.group.add(fence);
    }
    const chairs = sat.length ? new THREE.InstancedMesh(seat(), new THREE.MeshStandardNodeMaterial({ color: 0x6d7880, roughness: 0.55 }), Math.min(sat.length / 4, 3000)) : null;
    if (chairs) { chairs.name = 'rows of chairs'; chairs.castShadow = chairs.receiveShadow = true; chairs.frustumCulled = false; chairs.count = 0; this.group.add(chairs); }
    this.size += n;
    this.all.push({ doc, area, cells, chairs, seats: new Float32Array(sat), fence, share: 0, r: CELL });
  }

  /** Move the clock: they come before it begins and are gone soon after it ends. */
  hour(h: number): void {
    this.here = 0;
    this.stale = true;
    for (const q of this.all) {
      const { from, to } = q.doc, t = h < from - 12 ? h + 24 : h, s = Math.min(1, Math.max(0, Math.min((t - from + COMING) / (COMING * 0.85), (to + GOING - t) / GOING)));
      q.share = s * s * (3 - 2 * s);
      if (q.fence) q.fence.visible = t > from - 5 && t < to + 3;
      if (q.chairs) q.chairs.visible = t > from - 5 && t < to + 3;
      for (const c of q.cells) this.here += this.count(c, q.share);
    }
  }
  /** How many of a square's people are here when such a share of them is. */
  private count(c: Cell, share: number): number {
    let lo = 0, hi = c.n;
    while (lo < hi) { const m = (lo + hi) >> 1; if (c.who[m * WHO + 6] < share) lo = m + 1; else hi = m; }
    return lo;
  }
  /** Whether a spot is in the thick of it, where nobody strolls. */
  holds(x: number, z: number): boolean { return this.all.some((q) => q.share > 0.04 && q.area.has(x, z)); }

  /** Work out the far shapes of a square's people, as they stand by now. */
  private pose(c: Cell, time: number): void {
    c.a ??= new Float32Array(c.n * 4); c.b ??= new Float32Array(c.n * 4); c.c ??= new Float32Array(c.n * 4);
    for (let i = 0; i < c.n; i++) {
      const o = i * WHO, w = c.who, f = this.faces[w[o + 4]], p = w[o + 5] ? f.sit : f.stand;
      p.x = w[o]; p.y = w[o + 1]; p.z = w[o + 2]; p.yaw = w[o + 3];
      this.people.write(c.a, c.b, c.c, i, p, time + w[o + 6] * 40);
    }
    c.t = time;
  }

  /** Choose how each is drawn. The nearest are added to `out`, to be drawn like everybody else. */
  show(camera: THREE.PerspectiveCamera, time: number, out: PersonAt[]): void {
    const { mid, far, frustum, ball } = this, e = camera.position, zoom = Math.max(0.4, Math.min(4, Math.tan((25 * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360)));
    const near: { d: number; c: Cell; i: number }[] = [], seen: { q: Held; c: Cell; d: number }[] = [];
    frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    const moved = this.stale || !this.m.equals(this.was);
    this.was.copy(this.m);
    for (const q of this.all) if (q.share > 0) for (const c of q.cells) {
      const d = Math.max(0, Math.hypot(c.x - e.x, c.y + 0.9 - e.y, c.z - e.z) - CELL * 0.7);
      ball.center.set(c.x, c.y + 0.9, c.z); ball.radius = CELL * 0.75 + 0.8;
      // those behind one's back still throw their shadows in
      if (!frustum.intersectsSphere(ball) && d > 12) continue;
      seen.push({ q, c, d });
      if (d < NEAR * zoom) for (let i = 0, n = this.count(c, q.share); i < n; i++) { const o = i * WHO, r = Math.hypot(c.who[o] - e.x, c.who[o + 1] + 0.9 - e.y, c.who[o + 2] - e.z); ball.center.set(c.who[o], c.who[o + 1] + 0.9, c.who[o + 2]); ball.radius = 1.2; if (r < NEAR * zoom && (r < 5 || frustum.intersectsSphere(ball))) near.push({ d: r, c, i }); }
    }
    near.sort((p, q) => p.d - q.d);
    near.length = Math.min(near.length, NEARS);
    const close = new Map<Cell, Set<number>>();
    for (const { c, i } of near) {
      const l = (c.people ??= Array.from({ length: c.n }, (_, i): PersonAt => { const o = i * WHO, w = c.who, f = this.faces[w[o + 4]], p = w[o + 5] ? f.sit : f.stand; return { ...p, x: w[o], y: w[o + 1], z: w[o + 2], yaw: w[o + 3] }; }));
      out.push(l[i]);
      (close.get(c) ?? close.set(c, new Set()).get(c)!).add(i);
    }
    // the rest stay as they are for as long as nothing has moved; now and then they shift their weight
    if (!moved && ++this.frame % 9) return;
    this.stale = false;
    seen.sort((p, q) => p.d - q.d);
    let m = 0, f = 0, chairs = 0;
    const [A, B] = far.at.map((q) => q.array as Float32Array);
    for (const { q, c, d } of seen) {
      const n = this.count(c, q.share), skip = close.get(c);
      if (d < MID * zoom && m + n <= MIDS) {
        if (!c.a || Math.abs(time - c.t) > 1.2 + hash(c.x, c.z) * 1.5) this.pose(c, time);
        if (skip) { for (let i = 0; i < n; i++) if (!skip.has(i)) { const o = i * 4, t = m++ * 4; for (let k = 0; k < 4; k++) { mid.a[t + k] = c.a![o + k]; mid.b[t + k] = c.b![o + k]; mid.c[t + k] = c.c![o + k]; } } }
        else { mid.a.set(c.a!.subarray(0, n * 4), m * 4); mid.b.set(c.b!.subarray(0, n * 4), m * 4); mid.c.set(c.c!.subarray(0, n * 4), m * 4); m += n; }
      } else for (let i = 0; i < n && f < FARS; i++, f++) {
        const o = i * WHO, w = c.who, t = f * 4, F = this.faces[w[o + 4]];
        A[t] = w[o]; A[t + 1] = w[o + 1]; A[t + 2] = w[o + 2]; A[t + 3] = w[o + 3];
        B[t] = F.row; B[t + 1] = w[o + 5]; B[t + 2] = 0.97 + (((w[o + 6] * 91.7) % 1) - 0.5) * 0.12;
      }
    }
    mid.draw(m);
    far.geo.instanceCount = f;
    far.mesh.visible = f > 0;
    if (f) for (const q of far.at) { q.clearUpdateRanges(); q.addUpdateRange(0, f * 4); q.needsUpdate = true; }
    for (const q of this.all) if (q.chairs?.visible) {
      const S = q.seats, turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), R = (CHAIR_REACH * zoom) ** 2, most = q.chairs.instanceMatrix.count;
      chairs = 0;
      for (let i = 0; i < S.length && chairs < most; i += 4) { const dx = S[i] - e.x, dz = S[i + 2] - e.z; if (dx * dx + dz * dz < R) q.chairs.setMatrixAt(chairs++, this.m.compose(v.set(S[i], S[i + 1], S[i + 2]), turn.setFromAxisAngle(up, S[i + 3]), one)); }
      q.chairs.count = chairs;
      q.chairs.instanceMatrix.needsUpdate = true;
    }
  }
}
