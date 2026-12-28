// What gives a facade its depth: sills and hoods, balconies, fire escapes, steps, awnings, signs, machines and washing.
// trimmings-lay.ts says what hangs on a wall. Here every sort of thing is one mesh drawn many times over, holding those
// near the eye. Each grows out of its wall as it comes into reach, so nothing pops, and the lists are made again bit by
// bit, one part a frame, as the eye moves.
import { flat } from './flat';
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, attribute, cameraPosition, clamp, cos, dot, float, floor, fract, fwidth, int, length, max, min, mix, mod, normalize, oneMinus, positionGeometry, positionWorld, property, renderGroup, select, sin, smoothstep, step,
  texture, transformNormalToView, uniform, varying, vec2, vec3, vec4,
} from './nodes';
import { adds, solid } from './casters';
import * as S from './trimmings-shapes';
import { EACH, Layout, PARTS, SIGN, SKIN, asidesOf, faceOf, type Part, type Place } from './trimmings-lay';
import { row } from './told-walls';
import { GHOSTS } from './sign-words';
import { Lettering, REACH, TALL, WIDE, shown } from './signs';
import { sampleLayer, type Layers } from './terrain';
import { noiseTexture } from './noise';
import { lampLight, thrownLight } from './lamplight';
import { Thrown } from './thrown';
import type { Buildings } from './facade';
import type { WorldDoc } from './load';
import type { Sky } from './sky';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** a square of walls worked out together; how far off anything is seen; how far the eye goes before the lists are made again */
const CELL = 24, FAR = 150, STEP = 4, /** balconies and fire escapes shape a front from farther off: they alone are laid beyond FAR */ SIGHT = 250;
/** how many of each at most: the nearest squares come first, so what is left out is the farthest */
const MOST: Record<Part, number> = {
  box: 12000, ledge: 26000, moulding: 9000, arch: 900, peak: 400, bracket: 5000, post: 5000, pole: 500, windowUnit: 900, fanUnit: 700, awning: 260, blind: 260, dish: 200, lantern: 200, swanNeck: 500, leaves: 1500, sheet: 6000, board: 520, ghost: 90, pool: 700,
};
const SHADOWS: Part[] = ['box', 'awning', 'blind', 'sheet'];

interface Square { x: number; z: number; walls: number[]; parts: Record<Part, Float32Array> | null; /** only its balconies and fire escapes are laid */ bare: boolean; d: number }
/** not laid yet, or come so near that the rest of it shows */
const wants = (s: Square): boolean => !s.parts || (s.bare && s.d < FAR + 2 * STEP);
interface Kind { part: Part; mesh: THREE.Mesh; buf: THREE.InstancedInterleavedBuffer; data: Float32Array; tris: number }

export class Trimmings {
  readonly group = new THREE.Group();
  /** What here was made up, for the world's receipt. */
  readonly notes: WorldDoc['receipt'] = [];
  private readonly squares = new Map<string, Square>();
  /** by square, the boxes that a photo shows */
  private readonly seen = new Map<string, number[]>();
  private readonly near: Square[] = [];
  private readonly kinds: Kind[] = [];
  private readonly dirty = new Set<Part>();
  private layout!: Layout;
  private letters!: Lettering;
  /** when it was last asked, milliseconds */
  private asked = 0;
  private readonly eye = uniform(new THREE.Vector3(1e9, 0, 0)).setGroup(renderGroup) as N;
  private readonly time = uniform(0).setGroup(renderGroup) as N;
  /** how bright a lamp has to be to look like one, whatever the eye is used to */
  private readonly screen = uniform(1).setGroup(renderGroup) as N;
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private started = false;
  private thrown: Thrown | null = null;

  /** `still` works everything out at once, for pictures; otherwise a little each frame. */
  constructor(doc: WorldDoc, b: Buildings, ground: Place, solid: (x: number, z: number) => boolean, layers: Layers, private readonly sky: Sky, private readonly still = false, tops?: (x: number, z: number) => number) {
    if (!doc.buildings?.rows || !b.rows) return;
    const R = b.rows, F = b.facts, ring = doc.rings[0];
    this.thrown = new Thrown(ring, b, doc.buildings.shop_row, sky);
    this.layout = new Layout(doc, R, F, b.stride, ground, solid, tops);
    for (let r = 0; r < doc.buildings.shop_row; r++) {
      const o = r * EACH;
      if (R[o + 1] < 0.9 || F[R[o] * b.stride + 35] < 0.5) continue;
      const x = R[o + 12] + (R[o + 14] * R[o + 1]) / 2, z = R[o + 13] + (R[o + 15] * R[o + 1]) / 2;
      if (Math.abs(x - ring.cx) > ring.half || Math.abs(z - ring.cz) > ring.half) continue;
      const i = Math.floor(x / CELL), j = Math.floor(z / CELL), k = `${i}:${j}`;
      let s = this.squares.get(k);
      if (!s) this.squares.set(k, (s = { x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, walls: [], parts: null, bare: false, d: 0 }));
      s.walls.push(r);
    }
    for (const q of doc.told?.put.solids ?? []) {
      const it = row(q, (x, z) => ground.height(x, z)), i = Math.floor(q.x / CELL), j = Math.floor(q.z / CELL), k = `${i}:${j}`;
      if (!it) continue;
      if (!this.squares.has(k)) this.squares.set(k, { x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, walls: [], parts: null, bare: false, d: 0 });
      this.seen.set(k, [...(this.seen.get(k) ?? []), ...it]);
    }
    const shops = doc.buildings.shops;
    // (after the names come the small words beside them, trimmings-lay.ts)
    const small = asidesOf(doc), old = b.facts.length / b.stride > doc.buildings.count ? GHOSTS : [];
    this.letters = new Lettering([...shops.map((s) => (s.n ? shown(s.n) : null)), ...small.map((a) => a.text), ...old.flat()], Uint8Array.from([...shops.map((s, i) => faceOf(s.k, i)), ...small.map((a, i) => faceOf(shops[a.shop].k, a.up ? a.shop + 977 * (i + 1) : a.shop)), ...old.flatMap((_, i) => [i % 3 === 1 ? 5 : 1, 5])]));

    this.notes.push({ part: 'balconies, fire escapes, awnings and signs', how: 'invented', source: 'Photocopy', detail: 'hung where such buildings have them; the names on the signs are the map\'s, their boards and lettering are not' });

    const wall = this.solid(layers, true, false), shape = this.solid(layers, false, false), thing = this.solid(layers, false, true), cloth = this.solid(layers, false, false, true), sheet = this.sheets(), board = this.boards(), ghost = this.ghosts(), pool = this.pools();
    const mats: Record<Part, THREE.Material> = { box: wall, ledge: wall, moulding: shape, arch: shape, peak: shape, bracket: shape, post: shape, pole: shape, windowUnit: thing, fanUnit: thing, awning: cloth, blind: cloth, dish: thing, lantern: thing, swanNeck: thing, leaves: cloth, sheet, board, ghost, pool };
    for (const part of PARTS) {
      const shapeOf = part === 'pool' || part === 'ghost' ? S.sheet() : S[part](), g = new THREE.InstancedBufferGeometry(), data = new Float32Array(MOST[part] * EACH), buf = new THREE.InstancedInterleavedBuffer(data, EACH, 1);
      for (const k of ['position', 'anchor', 'normal', 'stuff']) g.setAttribute(k, shapeOf.attributes[k]);
      g.setIndex(shapeOf.index);
      buf.setUsage(THREE.DynamicDrawUsage);
      ['at', 'size', 'tint', 'more'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
      g.instanceCount = 0;
      const mesh = new THREE.Mesh(g, mats[part]);
      mesh.name = `trimmings ${part}`;
      mesh.frustumCulled = mesh.visible = false;
      mesh.receiveShadow = part !== 'pool';
      mesh.castShadow = SHADOWS.includes(part);
      mesh.renderOrder = part === 'pool' ? 2 : part === 'sheet' || part === 'ghost' ? 1 : 0;
      this.group.add(mesh);
      this.kinds.push({ part, mesh, buf, data, tris: shapeOf.index!.count / 3 });
    }
  }

  /** What is drawn now, for whoever counts. */
  get count(): Record<string, number> { return Object.fromEntries(this.kinds.map((k) => [k.part, (k.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount])); }
  get triangles(): number { return this.kinds.reduce((n, k) => n + k.tris * (k.mesh.visible ? (k.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount : 0), 0); }

  // -------------------------------------------------------------------------------------------------------- each frame

  update(camera: THREE.PerspectiveCamera, time: number): void {
    this.thrown?.update(this.still);
    if (!this.kinds.length) return;
    const e = camera.position, night = this.sky.darkness.value > 0.02;
    this.eye.value.copy(e);
    this.time.value = time;
    this.screen.value = 1 / this.sky.exposure;
    const pools = this.kinds[this.kinds.length - 1], moved = this.last.distanceTo(e), jump = this.still || !this.started || moved > 60;
    if (moved > STEP) {
      this.last.copy(e);
      this.near.length = 0;
      for (const s of this.squares.values()) {
        s.d = Math.hypot(Math.max(0, Math.abs(s.x - e.x) - CELL / 2), Math.max(0, Math.abs(s.z - e.z) - CELL / 2));
        if (s.d < SIGHT + 2 * STEP) this.near.push(s); else if (s.d > FAR * 2.5) s.parts = null;
      }
      this.near.sort((a, b) => a.d - b.d);
      for (const k of this.kinds) this.dirty.add(k.part);
    }
    if (jump && (moved > STEP || !this.started)) { // all of it, at once
      this.started = true;
      for (const s of this.near) if (wants(s)) this.work(s);
      for (const k of this.kinds) this.gather(k, e);
      if (this.still) { while (this.letters.next()); for (const p of ['board', 'ghost']) this.gather(this.kinds.find((k) => k.part === p)!, e); }
      else while (this.letters.send(400));
      this.dirty.clear();
    } else if (!this.still) { // or one thing a frame, and more where frames are slow: 20 s after it had opened on a slow Mac, Times Square had shops without names
      const from = performance.now(), gap = from - this.asked, spare = Math.min(60, gap * 0.05);
      this.asked = from;
      do {
        const s = this.near.find(wants);
        if (s) { this.work(s); if (!this.near.some(wants)) for (const k of this.kinds) this.dirty.add(k.part); }
        else if (this.dirty.size) { const p = this.dirty.values().next().value as Part; this.dirty.delete(p); this.gather(this.kinds.find((k) => k.part === p)!, e); }
        else if (this.letters.fresh > 4 || (this.letters.fresh && !this.letters.waiting)) { this.letters.fresh = 0; this.dirty.add('board').add('ghost'); }
        else if (!this.letters.send(gap)) break;
      } while (performance.now() - from < spare);
    }
    pools.mesh.visible = night && (pools.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount > 0;
  }

  /** The awnings one can stand under within `r` metres: the middle of each where it meets its wall, which way it looks, how wide and how deep it is. Those of squares not worked out yet are left out. */
  awnings(x: number, z: number, r: number, each: (x: number, y: number, z: number, yaw: number, wide: number, deep: number) => void): void {
    for (const s of this.near) {
      // (those over windows high up are of no use to anybody down here)
      for (const a of [s.parts?.awning, s.parts?.blind]) if (a) for (let i = 0; i < a.length; i += EACH) if (Math.hypot(a[i] - x, a[i + 2] - z) < r && a[i + 15] < 256 * 14) each(a[i], a[i + 1], a[i + 2], a[i + 3], a[i + 4], a[i + 6]);
    }
  }

  private work(s: Square): void {
    const c = Layout.cell();
    for (const v of this.seen.get(`${Math.floor(s.x / CELL)}:${Math.floor(s.z / CELL)}`) ?? []) c.box.push(v);
    s.bare = s.d > FAR + 2 * STEP;
    for (const r of s.walls) this.layout.dress(r, c, s.bare);
    s.parts = Object.fromEntries(PARTS.map((p) => [p, new Float32Array(c[p])])) as Record<Part, Float32Array>;
  }

  /** Fill one part's list with what is in reach. */
  private gather(k: Kind, e: THREE.Vector3): void {
    const { data, part } = k, most = MOST[part], order = part === 'sheet' ? this.order : null, signs = part === 'board' || part === 'ghost';
    let n = 0;
    if (order) order.length = 0;
    if (part === 'board') this.letters.begin(); // (what is painted on walls comes after it, and asks for more)
    for (const s of this.near) {
      const a = s.parts?.[part];
      if (!a) continue;
      for (let i = 0; i < a.length && n < most; i += EACH) {
        const dx = a[i] - e.x, dy = a[i + 1] - e.y, dz = a[i + 2] - e.z, r = (a[i + 15] % 256) + STEP * 1.5, d = dx * dx + dy * dy + dz * dz;
        if (d > r * r) continue;
        if (order) { order.push({ d, a, i }); n++; continue; }
        const o = n++ * EACH;
        for (let c = 0; c < EACH; c++) data[o + c] = a[i + c];
        if (!signs || a[i + 14] < 0) continue;
        // the name, if it has been drawn: which layer, how much of it, and how big it can be
        const it = this.letters.find(a[i + 14], d), up = a[i + 10] >= SIGN.upright, room = (up ? a[i + 5] : a[i + 4]) * 0.95;
        if (!it) { data[o + 7] = 0; continue; }
        const wide = a[i + 11] * it.long, fit = Math.min(1, room / wide);
        data[o + 7] = wide * fit; data[o + 11] = a[i + 11] * fit; data[o + 12] = it.used; data[o + 14] = it.layer;
      }
    }
    // cut-outs are blended, so the farthest go first
    if (order) { order.sort((p, q) => q.d - p.d); order.forEach((q, j) => { for (let c = 0; c < EACH; c++) data[j * EACH + c] = q.a[q.i + c]; }); }
    (k.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
    k.mesh.visible = n > 0;
    if (!n) return;
    k.buf.clearUpdateRanges();
    k.buf.addUpdateRange(0, n * EACH);
    k.buf.needsUpdate = true;
  }
  private readonly order: { d: number; a: Float32Array; i: number }[] = [];

  // ------------------------------------------------------------------------------------------------------------- shaders

  /** Where a corner of a part goes. `whole` things grow from nothing; the rest grow out of the wall. */
  private place(whole: boolean, sway = false): { at: N; size: N; tint: N; more: N; local: N; world: N; n: N; T: N; above: N; seen: N } {
    const at = attribute('at', 'vec4') as N, size = attribute('size', 'vec4') as N, tint = attribute('tint', 'vec4') as N, more = attribute('more', 'vec4') as N, anchor = attribute('anchor', 'vec3') as N, normal = attribute('normal', 'vec3') as N;
    const cs = cos(at.w), sn = sin(at.w), turn = (v: N): N => vec3(v.x.mul(cs).add(v.z.mul(sn)), v.y, v.z.mul(cs).sub(v.x.mul(sn)));
    const reach = mod(more.w, 256), seen = oneMinus(smoothstep(reach.mul(0.82), reach, length(at.xyz.sub(this.eye)))) as N, ct = cos(more.x), st = sin(more.x);
    const lean = (v: N): N => vec3(v.x, v.y.mul(ct).sub(v.z.mul(st)), v.y.mul(st).add(v.z.mul(ct)));
    const local = Fn(() => {
      const p = sway ? vec3(anchor.x.mul(size.x), anchor.y.mul(size.y), 0).toVar() : anchor.mul(size.xyz).add(positionGeometry).toVar();
      if (sway) { // washing moves in the wind, held by its top
        const free = oneMinus(anchor.y).mul(step(31.5, tint.w)), t = this.time;
        p.z.addAssign(sin(t.mul(1.7).add(at.x.mul(3)).add(anchor.x.mul(3))).mul(0.055).add(sin(t.mul(2.9).add(at.z.mul(5)).add(anchor.x.mul(5))).mul(0.03)).add(0.03).mul(free));
      }
      return p;
    })();
    const world = Fn(() => {
      const p = vec3(local).toVar();
      p.y.addAssign(size.w.mul(p.x));
      p.assign(lean(p));
      p.z.addAssign(more.y);
      if (whole) p.mulAssign(seen); else if (!sway) p.z.mulAssign(seen);
      return turn(p).add(at.xyz);
    })();
    const n = turn(lean(vec3(normal.x.sub(size.w.mul(normal.y)), normal.y, normal.z)));
    return { at, size, tint, more, local, world, n, T: vec3(cs, 0, sn.negate()), above: varying(floor(more.w.div(256)).mul(0.25).add(local.y)), seen };
  }

  /** Everything solid. `cubic` things are boxes: their edges are eased, and they are cut from stone, timber or iron. */
  private solid(L: Layers, cubic: boolean, whole: boolean, both = false): THREE.MeshStandardNodeMaterial {
    const m = solid(new THREE.MeshStandardNodeMaterial(both ? { side: THREE.DoubleSide } : {})), q = this.place(whole), anchor = attribute('anchor', 'vec3') as N, dark = this.sky.darkness as N;
    // an arch's pieces drop toward its ends as the head of the window does
    m.positionNode = Fn(() => {
      const p = vec3(q.world).toVar();
      if (!cubic && !whole && !both) {
        const k = min(abs(anchor.x).mul(2).mul(q.size.x.div(max(q.size.x.sub(0.28), 0.1))), 1), k2 = k.mul(k), low = mix(float(1), float(0.6), anchor.y);
        // over a round head it runs the whole half circle, as wide at its feet as at the crown
        const turn = anchor.x.mul(Math.PI), r = q.more.z.negate(), band = anchor.y.mul(q.size.y).add(r), round = q.T.mul(sin(turn).mul(band).sub(anchor.x.mul(q.size.x))).add(vec3(0, 1, 0).mul(cos(turn).mul(band).sub(r).sub(anchor.y.mul(q.size.y))));
        p.addAssign(select(q.more.z.lessThan(0), round, vec3(0, k2.mul(q.more.z).mul(low).negate(), 0)));
      }
      return p;
    })();
    const size = varying(q.size.xyz) as N, local = varying(q.local) as N, side = varying(anchor.mul(vec3(2, 2, 2)).sub(vec3(0, 1, 1))) as N, tint = varying(q.tint.rgb) as N, code = varying(q.tint.w) as N, second = varying(q.more.z) as N;
    const bent = !cubic && !whole && !both ? select(q.more.z.lessThan(0), q.n.add(q.T.mul(sin(anchor.x.mul(Math.PI))).add(vec3(0, 1, 0).mul(cos(anchor.x.mul(Math.PI)).sub(1))).mul(attribute('normal', 'vec3').y)), q.n) : q.n;
    const nl = varying(attribute('normal', 'vec3')) as N, nw = varying(bent) as N, T = varying(q.T) as N, stuff = varying(attribute('stuff', 'vec2')) as N, seed = varying(fract(q.at.x.mul(0.731).add(q.at.z.mul(0.417)))) as N;
    const pN = property('vec3', 'tN'), pR = property('float', 'tR'), pM = property('float', 'tM'), pE = property('vec3', 'tE'), pA = property('float', 'tA');
    m.colorNode = Fn(() => {
      const p = positionWorld.toVar(), dist = length(p.sub(cameraPosition)).toVar(), skin = floor(code.add(0.5)).toVar(), col = vec3(tint).mul(stuff.x).toVar(), n = normalize(nw).toVar();
      if (both) n.assign(n.mul(select(dot(p.sub(cameraPosition), n).greaterThan(0), float(-1), float(1))));
      const rough = float(0.72).toVar(), metal = float(0).toVar(), emit = vec3(0).toVar(), ao = float(1).toVar(), what = floor(stuff.y.add(0.5)).toVar();
      const grime = texture(noiseTexture(), vec2(p.x.add(p.z).div(5.3), p.y.div(4.1).add(seed))).r;
      const B = vec3(0, 1, 0), O = vec3(T.z.negate(), 0, T.x); // out of the wall
      if (cubic) {
        const is = (k: number): N => skin.equal(k);
        If(dist.lessThan(30), () => { // worn edges, which catch the light
          const d = oneMinus(abs(side)).mul(size).mul(0.5), r = min(min(size.x, min(size.y, size.z)).mul(0.28), 0.014), e = oneMinus(clamp(d.div(r), 0, 1)).mul(oneMinus(abs(nl))).mul(smoothstep(0.6, 2, r.div(dist.mul(0.0013))));
          n.assign(normalize(n.add(T.mul(e.x.mul(side.x.sign()))).add(B.mul(e.y.mul(side.y.sign()))).add(O.mul(e.z.mul(side.z.sign())))));
        });
        const ax = abs(nl), rubble = is(SKIN.rubble), at = select(rubble, vec2(dot(p, select(ax.z.greaterThan(0.5), T, O)), p.y), select(ax.z.greaterThan(0.5), local.xy, select(ax.x.greaterThan(0.5), local.zy, local.xz)).add(vec2(seed.mul(7), seed.mul(13)))); // (masonry runs on from one step of a flight to the next)
        const wood = is(SKIN.timber), lay = select(wood, float(15), select(is(SKIN.stucco), float(18), select(is(SKIN.brick), float(16), select(rubble, float(24), float(23)))));
        const s = sampleLayer(L, select(wood, select(size.x.greaterThan(size.y), at.yx, at), at).div(select(wood, float(1.1), float(1.7))), int(lay.add(0.5))), amt = select(skin.greaterThan(0.5).and(skin.lessThan(2.5)).or(skin.greaterThan(4.5).and(skin.lessThan(9.5))).or(rubble), float(0.9), float(0)).mul(smoothstep(60, 15, dist)).toVar();
        col.mulAssign(mix(vec3(1), s.tint, amt));
        rough.assign(mix(rough, s.relief.z, amt));
        const deep = amt.mul(select(wood.or(is(SKIN.brick)), float(0.6), select(rubble, float(0.9), float(0.14)))); // sills and bands are of rubbed stone or smooth render
        n.assign(normalize(n.add(T.mul(s.relief.x.mul(deep))).sub(B.mul(s.relief.y.mul(deep)))));
        If(is(SKIN.iron), () => { rough.assign(0.48); });
        // a shutter: slats in a frame, each with its lower edge out, and the dark between them
        If(is(SKIN.slats).and(ax.z.greaterThan(0.5)), () => {
          const v = local.y.toVar(), wv = max(fwidth(v), 1e-4).toVar(), edge = min(min(size.x.mul(0.5).sub(abs(local.x)), min(v, size.y.sub(v))), abs(v.sub(size.y.mul(0.48))).add(0.02)).toVar();
          const inset = smoothstep(0.045, 0.055, edge).toVar(), s1 = fract(v.div(0.058)).toVar(), fine = smoothstep(0.030, 0.008, wv).toVar();
          const gap = smoothstep(0.80, 0.97, s1).mul(fine).add(oneMinus(fine).mul(0.17)).mul(inset);
          col.mulAssign(oneMinus(gap.mul(0.82)).mul(mix(float(0.93), float(1.06), grime)));
          n.assign(normalize(n.add(B.mul(mix(float(0.18), s1.mul(0.25).add(0.45), fine)).mul(inset))));
          rough.assign(0.58);
        });
        // a glazed gallery: boards to the elbow, small panes over them, a row of coloured ones at the top
        If(is(SKIN.gallery).and(ax.y.lessThan(0.5)), () => {
          const front = ax.z.greaterThan(0.5), u = select(front, local.x.add(size.x.mul(0.5)), local.z).toVar(), wide = select(front, size.x, size.z), v = local.y.toVar(), w = max(fwidth(u), fwidth(v)).max(1e-4).toVar();
          const band = (x: N, h: N | number): N => clamp(float(h).sub(abs(x)).div(w).add(0.5), 0, 1), bay = wide.div(max(floor(wide.div(1.7).add(0.5)), 1)), fu = mod(u, bay), pu = min(fu, bay.sub(fu)), leaf = bay.div(max(floor(bay.div(0.46).add(0.5)), 1)), cu = abs(fract(u.div(leaf).add(0.5)).sub(0.5)).mul(leaf);
          const H = size.y, head = H.sub(0.42), row = head.sub(0.95).div(3), cv = select(v.greaterThan(head), min(v.sub(head), H.sub(v)), abs(fract(v.sub(0.95).div(row).add(0.5)).sub(0.5)).mul(row));
          const solid = step(v, float(0.95)), frame = max(solid, max(band(pu, 0.055), max(band(cu, 0.02), max(band(cv, 0.02), max(band(v.sub(head), 0.035), band(H.sub(v), 0.09)))))).toVar();
          const panel = band(max(abs(cu.sub(leaf.mul(0.5))).sub(leaf.mul(0.32)), abs(v.sub(0.48)).sub(0.3)), 0).mul(solid);
          const pane = fract(sin(floor(u.div(leaf)).mul(12.9).add(floor(v.div(row)).mul(7.7)).add(seed.mul(91))).mul(43758.5)), gem = select(pane.lessThan(0.3), vec3(0.5, 0.05, 0.03), select(pane.lessThan(0.55), vec3(0.05, 0.16, 0.45), select(pane.lessThan(0.8), vec3(0.55, 0.36, 0.04), vec3(0.05, 0.32, 0.12))));
          const view = normalize(p.sub(cameraPosition)), f = oneMinus(abs(dot(view, n))).pow(5).mul(0.94).add(0.06), top = step(head, v), lit = step(0.45, fract(seed.mul(37.3)));
          const glass = oneMinus(frame).toVar();
          emit.addAssign(mix(vec3(1, 0.62, 0.32), gem.mul(1.6), top.mul(0.8).mul(step(0.45, fract(seed.mul(53.1))))).mul(lit).mul(dark).mul(0.07).mul(mix(float(0.7), float(1), pane)).mul(glass));
          // by day a dim room, here and there a curtain, and the colours of the top row where the house has them
          const gems = top.mul(step(0.45, fract(seed.mul(53.1)))), cloth = step(0.62, fract(sin(floor(u.div(bay)).mul(7.3).add(seed.mul(41))).mul(917.1))).mul(sin(u.mul(60)).mul(0.12).add(0.88)).mul(step(v, head));
          emit.addAssign(mix(mix(vec3(0.05, 0.045, 0.04), vec3(0.5, 0.48, 0.42), cloth), gem.mul(1.1), gems).mul(float(this.sky.day).mul(0.10)).mul(glass));
          const rims = band(max(abs(cu.sub(leaf.mul(0.5))).sub(leaf.mul(0.32)), abs(v.sub(0.48)).sub(0.3)), 0.012).mul(solid);
          col.assign(mix(col.mul(mix(float(1), float(0.85), panel)).mul(oneMinus(rims.mul(0.45))), vec3(f), glass));
          metal.assign(glass);
          rough.assign(mix(float(0.6), float(0.05), glass));
          n.assign(normalize(n.add(T.mul(pane.sub(0.5).mul(0.02)).mul(glass)).add(B.mul(fract(pane.mul(7.7)).sub(0.5).mul(0.02)).mul(glass))));
        });
        // darker close under and against the wall
        ao.assign(mix(float(1), smoothstep(-0.05, 0.25, local.z), select(size.z.greaterThan(0.3), float(0.45), float(0.15))).mul(mix(float(1), float(0.72), step(0.5, nl.y.negate()))));
      } else if (both) {
        // cloth on a frame, faded and striped, or leaves; both let light through from behind
        const stripe = step(0.5, fract(local.x.div(0.44))), cloth = step(7.5, skin);
        col.assign(mix(col, mix(col, vec3(0.66, 0.64, 0.58), stripe.mul(step(8.5, skin))).mul(mix(float(0.86), float(1.06), grime)), cloth));
        // seams where one width of cloth is sewn to the next
        col.mulAssign(oneMinus(smoothstep(0.018, 0.006, abs(fract(local.x.div(0.88).add(0.5)).sub(0.5)).mul(0.88)).mul(cloth).mul(0.25)));
        const petal = vec3(floor(second.div(65536)), floor(mod(second.div(256), 256)), mod(second, 256)).div(255);
        col.assign(mix(col, petal.mul(petal).mul(stuff.x), what.equal(S.GLOW.bloom).select(float(1), float(0))));
        rough.assign(0.85);
        const through = max(dot(n.negate(), this.sky.sunDir), 0);
        emit.addAssign(col.mul(this.sky.key).mul(through).mul(mix(float(0.05), float(0.10), oneMinus(cloth))));
        ao.assign(mix(float(0.75), float(1), smoothstep(-0.6, 0.6, n.y)));
      } else {
        const s = sampleLayer(L, vec2(local.x.add(local.z).add(seed.mul(7)), local.y).div(1.7), int(23)), amt = step(0.5, skin).mul(step(skin, 1.5)).mul(smoothstep(40, 10, dist)).mul(0.7);
        col.mulAssign(mix(vec3(1), s.tint, amt));
        rough.assign(select(skin.equal(SKIN.iron), float(0.42), float(0.68)));
        ao.assign(mix(float(1), float(0.7), step(0.5, nl.y.negate())));
        If(what.equal(S.GLOW.dark), () => { col.assign(vec3(0.02)); ao.assign(0.6); });
        If(what.equal(S.GLOW.metal), () => { col.assign(vec3(0.09)); rough.assign(0.5); });
        If(what.equal(S.GLOW.lamp), () => { col.assign(vec3(0.55, 0.50, 0.40)); rough.assign(0.25); emit.assign(vec3(1, 0.66, 0.34).mul(dark).mul(1.5).mul(this.screen)); });
      }
      col.mulAssign(mix(float(0.80), float(1.06), grime));
      const lamp = lampLight(p.add(n.mul(0.6)), q.above).mul(n.y.mul(0.35).add(0.65)).add(thrownLight(p, n, q.above).mul(ao));
      pN.assign(n); pR.assign(rough); pM.assign(metal); pA.assign(ao);
      pE.assign(emit.add(col.mul(oneMinus(metal)).mul(lamp)));
      return vec4(max(col, vec3(0)), 1);
    })();
    m.normalNode = transformNormalToView(pN);
    m.roughnessNode = pR; m.metalnessNode = pM; m.emissiveNode = pE; m.aoNode = pA;
    return m;
  }

  /** Rails, lace, gratings and washing: flat pictures cut out by distance, their thickness seen from the side. */
  private sheets(): THREE.MeshStandardNodeMaterial {
    const m = flat(new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })), q = this.place(false, true), map = S.patterns(), anchor = attribute('anchor', 'vec3') as N;
    m.positionNode = q.world;
    const uv = varying(vec2(anchor.x.add(0.5).mul(q.size.z), anchor.y.mul(q.more.z))) as N, k = varying(q.tint.w) as N, tint = varying(q.tint.rgb) as N, nw = varying(q.n) as N, T = varying(q.T) as N, seen = varying(q.seen) as N;
    const tile = varying(vec2(q.size.x.div(q.size.z), q.size.y.div(q.more.z))) as N, U = varying(vec3(0, cos(q.more.x), 0).add(vec3(sin(q.at.w), 0, cos(q.at.w)).mul(sin(q.more.x)))) as N;
    const alpha = property('float', 'sA'), pN = property('vec3', 'sN'), pE = property('vec3', 'sE');
    const layer = int(mod(k, 32).add(0.5)), look = (at: N): N => texture(map, at).depth(layer).rg;
    m.colorNode = Fn(() => {
      const p = positionWorld, view = normalize(p.sub(cameraPosition)).toVar(), n = normalize(nw).toVar(), face = dot(view, n).toVar(), id = floor(mod(k, 32).add(0.5)).toVar();
      const px = uv.mul(256), wide = length(vec2(fwidth(px.x), fwidth(px.y))).mul(0.7).max(0.7).toVar(), far = smoothstep(2.5, 7, wide).toVar();
      const cut = (t: N): N => clamp(t.r.mul(255).sub(127.5).div(127.5).mul(8).div(wide).add(0.5), 0, 1);
      const slant = vec2(dot(view, T), dot(view, U)).div(abs(face).max(0.12)).toVar(), thick = select(id.equal(S.CUT.bars).or(id.equal(S.CUT.scroll)).or(id.equal(S.CUT.grating)).or(id.equal(S.CUT.ladder)), float(0.02), select(id.equal(S.CUT.turned), float(0.07), select(id.greaterThan(10.5), float(0), float(0.035))));
      const a = look(uv).toVar(), step1 = slant.mul(thick).div(tile), b = look(uv.add(step1.mul(0.5))), c = look(uv.add(step1)), front = cut(a).toVar(), rest = max(front, max(cut(b), cut(c))).toVar();
      // from far off only how much of it is solid is left, more of it seen aslant
      const filled = clamp(a.g.mul(oneMinus(a.g).mul(thick).mul(length(slant)).mul(9).add(1)), 0, 1);
      const linen = step(10.5, id).mul(step(id, 13.5)).toVar(); // washing is whole however far: nobody sees through a shirt
      alpha.assign(mix(rest, mix(filled, front, linen), far));
      const grime = texture(noiseTexture(), vec2(p.x.add(p.z).div(3.3), p.y.div(3.1))).r;
      const col = tint.mul(mix(float(0.50), float(1), max(front, far))).mul(mix(float(0.82), float(1.08), grime)).toVar();
      // it hangs in folds from its pegs, deeper toward the hem
      const hem = oneMinus(fract(uv.y.min(0.999))).mul(0.8).add(0.2), wave = uv.x.mul(23).add(sin(uv.y.mul(5).add(q.at.x)).mul(1.3)).add(q.at.z.mul(9)), fold = sin(wave).add(sin(wave.mul(2.3).add(1)).mul(0.4)).mul(hem).mul(linen).toVar();
      col.mulAssign(fold.mul(0.13).add(oneMinus(linen.mul(0.08))));
      // glass between posts
      const pane = id.equal(S.CUT.glass).select(float(1), float(0)), f = oneMinus(abs(face)).pow(5).mul(0.9).add(0.05), body = pane.mul(oneMinus(alpha));
      col.assign(mix(col, vec3(0.16, 0.21, 0.21), body));
      alpha.assign(max(alpha, pane.mul(f.add(0.16))).mul(seen));
      pN.assign(normalize(n.mul(select(face.greaterThan(0), float(-1), float(1))).add(T.mul(cos(wave).mul(hem).mul(linen).mul(0.45)))));
      const cloth = step(10.5, id).mul(step(id, 13.5)), through = max(dot(pN.negate(), this.sky.sunDir), 0).mul(cloth);
      pE.assign(col.mul(lampLight(p.add(pN.mul(0.5)), q.above).mul(0.8).add(thrownLight(p, pN, q.above))).add(col.mul(this.sky.key).mul(through).mul(0.12)));
      return vec4(col, alpha);
    })();
    m.normalNode = transformNormalToView(pN);
    m.emissiveNode = pE;
    m.roughnessNode = float(0.6);
    // the sun's map keeps the bars themselves
    (m as unknown as { maskShadowNode: N }).maskShadowNode = look(uv).r.greaterThan(0.47).and(seen.greaterThan(0.5));
    return m;
  }

  /** Signs: a board and the name on it. */
  private boards(): THREE.MeshStandardNodeMaterial {
    const m = solid(new THREE.MeshStandardNodeMaterial()), at = attribute('at', 'vec4') as N, size = attribute('size', 'vec4') as N, tint = attribute('tint', 'vec4') as N, more = attribute('more', 'vec4') as N, anchor = attribute('anchor', 'vec3') as N, normal = attribute('normal', 'vec3') as N;
    const cs = cos(at.w), sn = sin(at.w), turn = (v: N): N => vec3(v.x.mul(cs).add(v.z.mul(sn)), v.y, v.z.mul(cs).sub(v.x.mul(sn))), reach = mod(more.w, 256), seen = oneMinus(smoothstep(reach.mul(0.85), reach, length(at.xyz.sub(this.eye)))), blade = step(7.5, tint.z);
    const p0 = anchor.mul(size.xyz).add(vec3(0, 0, more.y));
    m.positionNode = turn(vec3(p0.x.mul(mix(float(1), seen, blade)), p0.y.sub(size.y.mul(0.5)).mul(mix(float(1), seen, blade)).add(size.y.mul(0.5)), p0.z.mul(seen))).add(at.xyz);
    const open = (h: N): N => { const c = vec3(floor(h.div(65536)), floor(mod(h.div(256), 256)), mod(h, 256)).div(255); return c.mul(c); };
    const back = varying(open(tint.x)) as N, ink = varying(open(tint.y)) as N, kind = varying(tint.z) as N, words = varying(vec4(size.w, tint.w, more.x, more.z)) as N, box = varying(size.xy) as N, nl = varying(normal) as N, nw = varying(turn(normal)) as N, T = varying(vec3(cs, 0, sn.negate())) as N;
    const q = varying(vec2(anchor.x.mul(size.x).mul(select(normal.z.lessThan(-0.5), float(-1), float(1))), anchor.y.sub(0.5).mul(size.y))) as N, above = varying(floor(more.w.div(256)).mul(0.25));
    const map = this.letters.texture, dark = this.sky.darkness as N, pE = property('vec3', 'gE'), pN = property('vec3', 'gN'), pR = property('float', 'gR');
    m.colorNode = Fn(() => {
      const how = floor(mod(kind, 8).add(0.5)).toVar(), upright = step(15.5, kind), face = step(0.5, abs(nl.z)), p = positionWorld;
      const s = mix(q, vec2(q.y, q.x.negate()), upright).toVar(), tall = words.y, wide = max(words.x, 0.01), dist = length(p.sub(cameraPosition)), has = step(0.02, words.x).mul(face);
      const uvOf = (v: N): N => vec2(v.x.div(wide).add(0.5).mul(words.z), v.y.div(tall).add(0.5)), uv = uvOf(s).toVar(), inside = step(abs(s.x), wide.mul(0.5)).mul(step(abs(s.y), tall.mul(0.5)));
      const px = vec2(uv.x.mul(WIDE), uv.y.mul(TALL)), w = length(vec2(fwidth(px.x), fwidth(px.y))).mul(0.62).max(0.5).toVar(), layer = int(words.w.add(0.5));
      // pixels inside a letter's edge
      const deep = (v: N): N => texture(map, v).depth(layer).r.mul(255).sub(127.5).div(127.5).mul(REACH), d = deep(uv).toVar(), over = has.mul(inside).mul(smoothstep(36, 14, w)).toVar();
      const ink1 = clamp(d.div(w).add(0.5), 0, 1).mul(over).toVar(), near = smoothstep(60, 15, dist);
      const grime = texture(noiseTexture(), vec2(p.x.add(p.z).div(2.7), p.y.div(1.9))).r, col = back.mul(mix(float(0.86), float(1.05), grime)).toVar(), n = normalize(nw).toVar(), emit = vec3(0).toVar(), rough = float(0.5).toVar();
      // a thin line round the board
      const edge = min(box.x.mul(0.5).sub(abs(q.x)), box.y.mul(0.5).sub(abs(q.y))), ew = max(fwidth(edge), 1e-4), rim = clamp(float(0.012).sub(abs(edge.sub(0.045))).div(ew).add(0.5), 0, 1).mul(face).mul(near);
      const is = (k: number): N => step(abs(how.sub(k)), 0.5), raised = max(is(SIGN.raised), is(SIGN.halo)), lit = is(SIGN.lit), neon = is(SIGN.neon), painted = is(SIGN.painted);
      col.assign(mix(col, ink, rim.mul(painted).mul(0.8)));
      // letters that stand off the board throw a shadow on it, and their edges catch the light
      const drop = clamp(deep(uvOf(s.add(vec2(-0.012, 0.022)))).div(w.add(3)).add(0.5), 0, 1).mul(over).mul(raised).mul(near);
      col.mulAssign(oneMinus(drop.mul(0.55)));
      const g = vec2(deep(uvOf(s.add(vec2(0.006, 0)))).sub(d), deep(uvOf(s.add(vec2(0, 0.006)))).sub(d)), rimmed = raised.mul(ink1).mul(near).mul(smoothstep(2.0, 0.7, d)); // cut letters are flat, with a narrow worn edge
      n.assign(normalize(n.sub(T.mul(g.x.mul(0.35).mul(rimmed))).sub(vec3(0, 1, 0).mul(g.y.mul(0.35).mul(rimmed)))));
      // a neon tube runs down the middle of each stroke, or as near as it can
      const tube = clamp(float(1.5).sub(abs(d.sub(2.6))).div(w).add(0.5), 0, 1).mul(over), mist = smoothstep(-REACH, 2, d).mul(over);
      const letters = mix(ink1, tube, neon);
      col.assign(mix(col, mix(ink, vec3(0.7).mul(ink.add(0.3)), neon), letters));
      rough.assign(mix(float(0.6), float(0.4), raised.mul(ink1)));
      const S = this.screen, on = dark;
      emit.addAssign(col.mul(lit).mul(face).mul(on).mul(0.55).mul(S)); // a lit box shines through what is not ink
      const back2 = is(SIGN.halo).mul(on);
      col.mulAssign(oneMinus(ink1.mul(back2).mul(0.75)));
      emit.addAssign(vec3(1, 0.84, 0.62).mul(mist.pow(2.6)).mul(oneMinus(ink1)).mul(back2).mul(0.75).mul(S));
      emit.addAssign(ink.mul(tube).mul(neon).mul(on.mul(1.7).add(0.10)).mul(S)).addAssign(ink.mul(mist.mul(mist)).mul(neon).mul(on).mul(0.22).mul(S));
      emit.addAssign(ink.mul(ink1).mul(is(SIGN.raised)).mul(on).mul(0.35).mul(S).mul(smoothstep(0.3, 0.6, max(ink.x, ink.y, ink.z)))); // (black letters don't shine)
      const lamp = lampLight(p.add(n.mul(0.6)), above).add(thrownLight(p, n, above));
      pE.assign(emit.add(col.mul(lamp))); pN.assign(n); pR.assign(rough);
      return vec4(col, 1);
    })();
    m.normalNode = transformNormalToView(pN);
    m.emissiveNode = pE;
    m.roughnessNode = pR;
    return m;
  }

  /** Paint a hundred years old on bare brick: gone from the joints, worn through in patches, and washed down the wall. */
  private ghosts(): THREE.MeshStandardNodeMaterial {
    const m = solid(new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })), at = attribute('at', 'vec4') as N, size = attribute('size', 'vec4') as N, tint = attribute('tint', 'vec4') as N, more = attribute('more', 'vec4') as N, anchor = attribute('anchor', 'vec3') as N;
    const cs = cos(at.w), sn = sin(at.w), out = more.y;
    m.positionNode = vec3(anchor.x.mul(size.x).mul(cs).add(out.mul(sn)), anchor.y.mul(size.y), out.mul(cs).sub(anchor.x.mul(size.x).mul(sn))).add(at.xyz);
    const open = (h: N): N => { const c = vec3(floor(h.div(65536)), floor(mod(h.div(256), 256)), mod(h, 256)).div(255); return c.mul(c); };
    const ink = varying(mix(open(tint.y), open(tint.x), step(0.5, tint.z))) as N, field = varying(step(0.5, tint.z)) as N, words = varying(vec4(size.w, tint.w, more.x, more.z)) as N, q = varying(vec2(anchor.x.mul(size.x), anchor.y.sub(0.5).mul(size.y))) as N, box = varying(size.xy) as N;
    const nw = varying(vec3(sn, 0, cs)) as N, seen = varying(oneMinus(smoothstep(mod(more.w, 256).mul(0.8), mod(more.w, 256), length(at.xyz.sub(this.eye))))) as N, above = varying(floor(more.w.div(256)).mul(0.25)) as N, map = this.letters.texture, pE = property('vec3', 'hE');
    m.colorNode = Fn(() => {
      const wide = max(words.x, 0.01), uv = vec2(q.x.div(wide).add(0.5).mul(words.z), q.y.div(max(words.y, 0.01)).add(0.5)).toVar(), px = vec2(uv.x.mul(WIDE), uv.y.mul(TALL)), w = length(vec2(fwidth(px.x), fwidth(px.y))).mul(0.62).max(0.5).toVar();
      const p = positionWorld, d = texture(map, uv).depth(int(max(words.w, 0).add(0.5))).r.mul(255).sub(127.5).div(127.5).mul(REACH), inside = step(abs(q.x), wide.mul(0.5)).mul(step(abs(q.y), words.y.mul(0.5))).mul(step(0.02, words.x));
      const letter = clamp(d.div(w).add(0.5), 0, 1).mul(inside), edge = min(box.x.mul(0.5).sub(abs(q.x)), box.y.mul(0.5).sub(abs(q.y))), panel = smoothstep(0, 0.03, edge);
      const along = p.x.mul(nw.z).sub(p.z.mul(nw.x)), n1 = texture(noiseTexture(), vec2(along.div(5.1), p.y.div(4.3))).r, n2 = texture(noiseTexture(), vec2(along.div(0.9), p.y.div(0.55))).b, run = texture(noiseTexture(), vec2(along.div(1.4), p.y.div(17))).g;
      // whole bricks have lost it, and all the joints
      const brick = texture(noiseTexture(), vec2(floor(along.div(0.215)).mul(0.137), floor(p.y.div(0.075)).mul(0.071))).level(0).g, near = smoothstep(45, 12, length(p.sub(cameraPosition)));
      const joint = mix(float(0.86), smoothstep(0.0, 0.16, abs(fract(p.y.div(0.075)).sub(0.5)).mul(2).oneMinus()).mul(0.55).add(0.45), near);
      const kept = smoothstep(0.16, 0.62, n1.mul(0.45).add(n2.mul(0.25)).add(run.mul(0.2)).add(brick.mul(0.22))).toVar();
      const alpha = mix(letter.mul(0.70), panel.mul(0.52), field).mul(kept).mul(joint).mul(seen), col = ink.mul(mix(float(0.82), float(1.06), n2));
      pE.assign(col.mul(lampLight(p.add(nw.mul(0.6)), above).add(thrownLight(p, nw, above))));
      return vec4(col, alpha);
    })();
    m.normalNode = transformNormalToView(normalize(nw));
    m.emissiveNode = pE;
    m.roughnessNode = float(0.92);
    return m;
  }

  /** The light a lantern or a sign's lamp lays on the wall. Nothing really shines, the wall is painted lighter. */
  private pools(): THREE.MeshBasicNodeMaterial {
    const m = adds(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false })), q = this.place(false), anchor = attribute('anchor', 'vec3') as N;
    m.positionNode = q.world;
    const s = varying(anchor.xy.sub(vec2(0, 0.5)).mul(2)) as N, wall = varying(q.tint.rgb) as N, cone = varying(q.more.z) as N;
    const round = oneMinus(length(s.mul(vec2(1, 0.9)).add(vec2(0, -0.15)))).max(0), fall = oneMinus(clamp(oneMinus(s.y).mul(0.5), 0, 1)), beam = oneMinus(clamp(abs(s.x).div(mix(float(0.95), float(0.35), fall)), 0, 1)).mul(smoothstep(0, 0.12, oneMinus(fall))).mul(fall.add(0.25));
    m.colorNode = vec4(mix(wall, vec3(0.5), 0.15).mul(vec3(1, 0.68, 0.36)).mul(mix(round.mul(round).mul(0.85), beam.mul(0.9), step(0.5, cone))).mul(this.sky.darkness).mul(this.screen).mul(varying(q.seen)), 1);
    return m;
  }
}
