// Bridges: what carries them. photocopy/kit.py writes two things: a mesh of what is solid (stone, concrete, the plates of steel
// towers), and a list of members, each a straight piece with a width and a height. Every member is one instance here.
//
// THIN THINGS. A hanger a mile off is a twentieth of a pixel wide. Drawn as it is, it is hit in one frame and missed in the next,
// and comes out as a row of dots. So whatever is thinner than a pixel is drawn a pixel wide, and shows in as many of its pixels as
// its real width would fill (`dice`): temporal.ts takes the mean. Lacing, pickets and nets are let through the same way once
// their holes are smaller than a pixel, so a truss far off is a band of its true darkness. Ropes and cables, which stand against
// the sky, are blended by the exact share of each pixel they cover, and are smooth in a single frame.
import { raising, type Raising } from './byrule';
import * as THREE from 'three/webgpu';
import {
  Discard, Fn, If, abs, atan, attribute, cameraPosition, cameraProjectionMatrix, clamp, cos, cross, dFdx, dFdy, dot, float, floor, fract, fwidth, int, length, max, min, mix, mod, normalize, oneMinus, positionGeometry, positionWorld, property,
  renderGroup, screenSize, select, sin, smoothstep, sqrt, step, texture, transformNormalToView, uniform, varying, vec2, vec3, vec4,
} from './nodes';
import { solid } from './casters';
import type { Source, WorldDoc } from './load';
import type { Sky } from './sky';
import { sampleLayer, type Layers } from './terrain';
import { noiseTexture } from './noise';
import { soiled } from './soiled';
import { boulders, crusted, faced, hewn, oldBrick, onFace } from './oldstone';
import { tileSheet, tiled } from './tiles';
import { LINE, STRIPS, writing } from './writing';
import { flood, floodlit } from './floodlight';
import type { Lit } from './floodlight';
import { indoors, lampLight, overStreet } from './lamplight';
import { dice } from './pick';
import { FRONTS, front, frontTable } from './front';
import { Shine, away } from './shine';
import { Surfaces, type Surface } from './materials';
import type { Horizon } from './horizon';
import { FOR_KEPT, FOR_LIVE } from './sun-maps';

/** How high a flowering plant in low relief stands out of its panel, 0 to about 1: `x` is how far one is from the middle and `y` how far up, both in heights of the panel, `which` its kind. */
const flower = Fn(([x0, y, which]: N[]): N => {
  const x = x0.sub(which.sub(0.5).mul(0.16).mul(y).mul(y)).toVar(), rise = float(0).toVar();
  // stems that part from one root and bend outward, each ending in a flower; long leaves between them, and small ones up the stems
  const along = (bx: number, by: number, bend: number): { off: N; s: N } => { const t = y.sub(0.05).div(by - 0.05).clamp(0, 1).toVar(), steep = t.pow(bend - 1).mul(bx * bend / (by - 0.05)); return { off: x.sub(t.pow(bend).mul(bx)).div(steep.mul(steep).add(1).sqrt()).toVar(), s: t }; };
  const inside = smoothstep(0.03, 0.06, y);
  for (const [bx, by, size] of [[0, 0.83, 0.115], [-0.25, 0.70, 0.095], [0.26, 0.67, 0.095], [-0.45, 0.47, 0.08], [0.46, 0.45, 0.08]] as const) {
    const { off, s: t } = along(bx, by, 1.7), up = step(y, by);
    rise.assign(max(rise, smoothstep(0.013, 0.002, abs(off)).mul(0.55).mul(up).mul(inside)));
    for (const [at, side] of [[0.45, 1], [0.62, -1], [0.78, 1]] as const) { // a leaf that leaves its stem upward
      const h = t.sub(at).mul(by).toVar(), m = off.mul(side).sub(h.mul(0.75)).toVar(), wide = sin(h.div(0.13).clamp(0, 1).mul(Math.PI)).mul(0.020);
      rise.assign(max(rise, oneMinus(abs(m).div(wide.add(1e-4))).clamp(0, 1).sqrt().mul(0.6).mul(step(0.001, wide)).mul(up)));
    }
    const d = vec2(x.sub(bx), y.sub(by)).toVar(), l = length(d).toVar(), a = atan(d.y, d.x).add(which.mul(2)), petal = abs(cos(a.mul(which.greaterThan(0.5).select(float(3), float(2.5))))).toVar(), edge = petal.mul(0.42).add(0.58).mul(size).toVar();
    rise.assign(mix(rise, oneMinus(l.div(edge).pow(3)).clamp(0, 1).sqrt().mul(petal.mul(0.35).add(0.65)).mul(smoothstep(size * 0.22, size * 0.34, l).mul(0.6).add(0.4)).add(smoothstep(size * 0.24, size * 0.1, l).mul(0.35)), step(l, edge)));
  }
  for (const [bx, by, fat] of [[-0.34, 0.27, 0.036], [0.35, 0.25, 0.036], [-0.14, 0.36, 0.030], [0.15, 0.34, 0.030], [-0.52, 0.17, 0.028], [0.52, 0.16, 0.028]] as const) {
    const { off, s: t } = along(bx, by, 1.5), wide = sin(t.pow(0.7).mul(Math.PI)).mul(fat).toVar();
    rise.assign(max(rise, oneMinus(abs(off).div(wide.add(1e-4))).clamp(0, 1).sqrt().mul(0.75).sub(smoothstep(0.004, 0.001, abs(off)).mul(0.12)).mul(step(0.002, wide)).mul(step(y, by))));
  }
  const mound = oneMinus(abs(x).div(0.5)).clamp(0, 1).sqrt().mul(0.075).toVar();
  rise.assign(max(rise, smoothstep(0, 0.02, mound.sub(y)).mul(0.5)));
  return rise;
});

/** Vines curled into rounds, a flower or a small figure in each, 0 to about 1.1: `x` and `y` in rounds. */
const scroll = Fn(([x, y]: N[]): N => {
  const cx = floor(x).toVar(), cy = floor(y).toVar(), q = vec2(x.sub(cx), y.sub(cy)).sub(0.5).toVar(), hand = mod(cx.add(cy), 2).mul(2).sub(1).toVar(), r = length(q).toVar(), id = h2(cx.mul(0.37), cy.mul(0.53)).toVar(), turn = atan(q.y, q.x).toVar();
  const wave = abs(fract(r.mul(3.1).sub(atan(q.y, q.x.mul(hand)).div(Math.PI))).sub(0.5)), stem = smoothstep(0.30, 0.06, wave).mul(smoothstep(0.10, 0.2, r)).mul(smoothstep(0.62, 0.5, r));
  const leaves = smoothstep(0.10, 0.45, sin(turn.mul(11).add(r.mul(19).mul(hand)))).mul(smoothstep(0.26, 0.40, r)).mul(0.55), heart = smoothstep(0.24, 0.10, r.div(cos(turn.mul(id.greaterThan(0.5).select(float(5), float(3)))).mul(0.24).add(0.86))).mul(1.1);
  return max(max(stem, leaves), heart);
});

/** Walls carved with rows of blind arches, a course of plain sunk panels over every row: `x` and `y` in heights of an arch's panel, which is .62 wide; 1 is the face of the wall and 0 the ground of the arches. */
const arcade = Fn(([x, y]: N[]): N => {
  const a = abs(fract(x.div(0.62)).sub(0.5)).mul(0.62).toVar(), up = mod(y, 1.35).toVar(), soft = (d: N, w: number): N => smoothstep(-w, w, d);
  const frame = soft(max(a.sub(0.255), max(float(0.055).sub(up), up.sub(0.945))), 0.010); // round the panel
  const arch = select(up.lessThan(0.56), a.sub(0.195), length(vec2(a.add(0.117), up.sub(0.56))).sub(0.312)).toVar(), below = float(0.13).sub(up).toVar(), sunk = max(arch, below).toVar();
  const panel = max(soft(sunk, 0.012).mul(0.55), smoothstep(0.020, 0.008, abs(sunk.sub(0.022))).mul(0.8)); // the arch is cut deeper, with a bead round it
  const over = soft(max(a.sub(0.235), abs(up.sub(1.17)).sub(0.095)), 0.010).mul(0.6).add(0.4);
  return select(up.lessThan(1), max(frame, panel), over);
});

/** Strands of a twisted rope, half round: `along` in its own widths, `over` 0 to 1 across. */
const rope = Fn(([along, over]: N[]): N => {
  const q = over.mul(2).sub(1).toVar();
  return oneMinus(q.mul(q)).clamp(0, 1).sqrt().mul(abs(sin(along.mul(1.5).add(q.mul(0.42)).mul(Math.PI))).sqrt().mul(0.45).add(0.55));
});

// SHADOWS. The groups above are half a kilometre wide, for few draws. The sun's two near maps (sun-maps.ts) see 26 and 75 metres and
// are drawn in every frame: with those groups each of them drew all of the Brooklyn Bridge and Manhattan's behind it, 740,000
// triangles from wherever one stood. So what throws shadows into them is cut into squares of `CUT` metres, and only those in reach are drawn.

/** The corners of what is solid as they lie in the world's files, and behind them those of its great buildings, which are raised as it opens (byrule.ts). */
async function corners(src: Source, m: BridgesDoc['mesh'], great: Promise<Raising> | null): Promise<[{ vertices: number; fronts?: number[][] }, ...ArrayBuffer[]]> {
  const told = m ? [m.position, m.normal, m.stuff, m.colour, m.size, m.water, m.index, m.spans, ...(m.arc ? [m.arc] : [])] : [], [had, g] = await Promise.all([Promise.all(told.map((f) => src.bin(f))), great]);
  if (!g || !g.index.length) return [m ?? { vertices: 0 }, ...(m ? had : Array.from({ length: 8 }, () => new ArrayBuffer(0)))];
  const n = m?.vertices ?? 0, from = (had[6]?.byteLength ?? 0) / 4, index = g.index.map((k) => k + n), spans = g.spans.map((v, k) => (k % 8 ? v : v + from)), arc = had[8] ?? new Float32Array(n).fill(-1e6).buffer;
  const both = (a: ArrayBuffer | undefined, b: ArrayBufferView): ArrayBuffer => { const o = new Uint8Array((a?.byteLength ?? 0) + b.byteLength); if (a) o.set(new Uint8Array(a)); o.set(new Uint8Array(b.buffer, b.byteOffset, b.byteLength), a?.byteLength ?? 0); return o.buffer; };
  return [{ vertices: n + g.stuff.length, fronts: m?.fronts }, ...[g.position, g.normal, g.stuff, g.colour, g.size, g.water, index, spans].map((b, k) => both(had[k], b)), both(arc, g.arc)];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface BridgesDoc {
  /** what is solid: corners, which way they face, what they are of, colour, the size of its stones (cm/2), the water it stands in, how far round a shaft they are (under -1e5 on what is not round) */
  mesh?: { vertices: number; position: string; normal: string; stuff: string; colour: string; size: string; water: string; arc?: string; index: string; spans: string; fronts?: number[][] };
  /** 12 numbers a member (kit.py), and the groups they are drawn in */
  members?: { count: number; file: string; groups: string };
  /** monuments that are lit up after dark */
  lit?: Lit[];
  /** fences the map has (fences.py), as members too */
  fences?: { count: number; file: string; groups: string };
  /** the face of its stones, out of the library: rock-faced ones, then dressed ones */
  stone?: { steep: number; list: Surface[] };
  /** metres between the tides */
  tide: number;
}

const h1 = (n: N): N => fract(sin(n.mul(127.1)).mul(43758.5453));
const h2 = (a: N, b: N): N => fract(sin(a.mul(127.1).add(b.mul(311.7))).mul(43758.5453));
/** The light in an office after dark: on some floors nearly everybody is still in, on others the cleaners. */
const lateIn = (floor_: N, room: N, tower: N): N => {
  // (a firm has two or three floors, and goes home together: with every floor half lit alike a tower was one tan sheet from across the street)
  const busy = h2(floor_.mul(3.7), tower.add(3)).mul(0.35).add(h2(floor(floor_.div(2.6)).mul(5.3), tower.add(11)).mul(0.65)).pow(2.4).mul(1.05).add(0.03), on = step(h2(room.add(31), floor_.mul(1.3)), busy);
  return mix(vec3(1.0, 0.80, 0.56), vec3(0.88, 0.95, 1.0), h1(floor_.mul(7.1).add(tower))).mul(on.mul(h2(floor_, room).mul(0.30).add(0.22))).mul(indoors);
};
/** Share of a pixel of width w that lies within h of zero. */
const line = (x: N, h: N | number, w: N): N => clamp(min(x.add(w.mul(0.5)), h).sub(max(x.sub(w.mul(0.5)), float(h).negate())).div(w), 0, 1);
/** How far x is from the nearest whole number of `each`, with its sign. */
const off = (x: N, each: N | number): N => fract(x.div(each).add(0.5)).sub(0.5).mul(each);
const flag = (x: N, k: number): N => step(abs(x.sub(k)), 0.5);

// as in kit.py
const ROCK = 0, STONE = 1, CONCRETE = 2, PLATE = 3, SLATE = 4, METAL = 5, GOLD = 6, PANE = 7, WOOD = 8, BRICK = 9, RUBBLE = 10, PLASTER = 11, TILE = 12, GLAZING = 13, STOREYS = 14, PRECAST = 15, MIRROR = 16, STEEL = 17, MARBLE = 18, INLAY = 19, JALI = 20, CARVED = 21, LICHEN = 22, SOIL = 23, LIT = 24, FAIENCE = 25;
const BOX = 0, LACED = 1, OPEN = 2, ROLLED = 3, BAR = 4, ROPE = 5, CABLE = 6, RAIL = 7, NET = 8, FENCE = 9, PLANK = 10, ROD = 11, PIERCED = 12, HEWN = 13;

/** metres to a square of what throws shadows into the near maps */
const CUT = 80;
/** The numbers 0 to n - 1 sorted into squares by where each one is, in their old order within a square. */
function squares(n: number, x: (i: number) => number, z: (i: number) => number): number[][] {
  const of = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const k = Math.floor(x(i) / CUT) * 65536 + Math.floor(z(i) / CUT), l = of.get(k);
    if (l) l.push(i); else of.set(k, [i]);
  }
  return [...of.values()];
}

const TAKEN = new URLSearchParams(location.search).has('take');

interface Plain { mat: THREE.MeshStandardNodeMaterial; tide: N; blind: THREE.Mesh }

export class Bridges {
  readonly group = new THREE.Group();
  /** members of each group from the thickest, to leave off those too thin to matter from where one stands */
  private readonly lots: { mesh: THREE.Mesh; thick: Float32Array; box: THREE.Box3; hidden?: boolean }[] = [];
  /** what of the masonry and the decks the eye sees, in the same squares as throw its shadow */
  readonly parts: THREE.Mesh[] = [];
  /** the bars that lie level, of railings and fences: both ends of each, one after another */
  readonly bars: number[] = [];

  /** what polished steel mirrors, if the place has any */
  shine: Shine | null = null;

  /** What a town's plain bridges, walls and stairs are drawn with hangs on nothing in it: made before it is told of any (App.dawn), with one triangle of nothing that asks for the shaders. */
  static ahead(layers: Layers, sky: Sky): Plain {
    const tide = uniform(0) as N, mat = solidMaterial(layers, tide, null, sky, [], null, null, null), g = new THREE.BufferGeometry(), blind = new THREE.Mesh(g, mat);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    g.setAttribute('nk', new THREE.BufferAttribute(new Int8Array(12), 4, true));
    g.setAttribute('cz', new THREE.BufferAttribute(new Uint8Array(12), 4, true));
    g.setAttribute('foot', new THREE.BufferAttribute(new Float32Array(3), 1));
    g.setAttribute('arc', new THREE.BufferAttribute(new Float32Array(3), 1));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(3), 1));
    blind.receiveShadow = true; blind.frustumCulled = false; blind.renderOrder = -999;
    return { mat, tide, blind };
  }

  static async load(src: Source, doc: WorldDoc, layers: Layers, sky: Sky, plain: Plain | null = null): Promise<Bridges> {
    const out = new Bridges(), great = doc.great?.length ? raising(doc.great) : null, B = doc.bridges ?? (great ? { tide: 0.4 } : undefined);
    floodlit(B?.lit ?? []);
    if (!B) return out;
    if (B.mesh || great) await out.solid(src, B, layers, sky, plain, great);
    if (B.members) await out.frame(src, B.members, layers);
    // where a photo shows posts and rails they stand as it has them (sticks.ts), and the map's fence is not put up a second time
    const own = (doc.photos ?? []).flatMap((p) => p.unfold?.sticks?.each ?? []);
    if (B.fences) await out.frame(src, B.fences, layers, (x, z) => own.some((s) => Math.min(Math.hypot(s.a[0] - x, s.a[2] - z), Math.hypot(s.b[0] - x, s.b[2] - z)) < 10));
    return out;
  }

  private async solid(src: Source, B: BridgesDoc, layers: Layers, sky: Sky, plain: Plain | null, great: Promise<Raising> | null = null): Promise<void> {
    const [m, pos, nor, stuff, col, size, wet, idx, sp, round] = await corners(src, B.mesh, great), faces = B.stone ? await Surfaces.load(src, B.stone.list, B.stone.steep) : null;
    const n = m.vertices, n8 = new Int8Array(nor), s8 = new Uint8Array(stuff), c8 = new Uint8Array(col), z8 = new Uint8Array(size), w = new Float32Array(wet), arc = round ? new Float32Array(round) : new Float32Array(n).fill(-1e6), nk = new Int8Array(n * 4), cz = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      nk.set([n8[i * 3], n8[i * 3 + 1], n8[i * 3 + 2], s8[i] - 127], i * 4); // (a byte with a sign holds them all that way)
      cz.set([c8[i * 3], c8[i * 3 + 1], c8[i * 3 + 2], z8[i]], i * 4);
    }
    this.shine = polished(new Float32Array(pos), s8);
    const at = new THREE.BufferAttribute(new Float32Array(pos), 3), NK = new THREE.BufferAttribute(nk, 4, true), CZ = new THREE.BufferAttribute(cz, 4, true), W = new THREE.BufferAttribute(w, 1), A = new THREE.BufferAttribute(arc, 1), index = new Uint32Array(idx), S = new Float32Array(sp), letters = writing(s8.some((t, i) => t === INLAY && z8[i] < 100)), tiles = tileSheet(s8.includes(FAIENCE)), own = !plain || faces || m.fronts?.length || this.shine || letters || tiles;
    if (!own) plain!.tide.value = B.tide;
    const mat = own ? solidMaterial(layers, uniform(B.tide), faces, sky, m.fronts ?? [], this.shine, letters, tiles) : plain!.mat;
    for (let i = 0; i < S.length; i += 8) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', at); g.setAttribute('nk', NK); g.setAttribute('cz', CZ); g.setAttribute('foot', W); g.setAttribute('arc', A);
      g.setIndex(new THREE.BufferAttribute(index.slice(S[i], S[i] + S[i + 1]), 1));
      g.boundingBox = new THREE.Box3(new THREE.Vector3(S[i + 2], S[i + 3], S[i + 4]), new THREE.Vector3(S[i + 5], S[i + 6], S[i + 7]));
      g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
      // (whoever carries a world off takes each bridge in one)
      if (TAKEN) { const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; this.group.add(mesh); }
      this.group.add(this.caster(g, mat, FOR_KEPT));
      const xyz = at.array, of = index.subarray(S[i], S[i] + S[i + 1]), mean = (t: number, c: number) => (xyz[of[t * 3] * 3 + c] + xyz[of[t * 3 + 1] * 3 + c] + xyz[of[t * 3 + 2] * 3 + c]) / 3;
      for (const list of squares(of.length / 3, (t) => mean(t, 0), (t) => mean(t, 2))) {
        const part = new THREE.BufferGeometry(), idx = new Uint32Array(list.length * 3), box = new THREE.Box3(), v = new THREE.Vector3();
        list.forEach((t, j) => { for (let c = 0; c < 3; c++) { const q = (idx[j * 3 + c] = of[t * 3 + c]); box.expandByPoint(v.fromArray(xyz, q * 3)); } });
        for (const [q, a] of Object.entries(g.attributes)) part.setAttribute(q, a);
        part.setIndex(new THREE.BufferAttribute(idx, 1));
        part.boundingBox = box; part.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
        this.group.add(this.caster(part, mat, FOR_LIVE));
        if (TAKEN) continue;
        const mesh = new THREE.Mesh(part, mat);
        mesh.receiveShadow = true;
        this.parts.push(mesh);
        this.group.add(mesh);
      }
    }
  }

  /** Leave out what the land and the houses hide, or with null nothing: water may still mirror it. */
  behind(land: Horizon | null): void {
    const gone = (b: THREE.Box3): boolean => !!land?.hides(b.min.x, b.min.z, b.max.x, b.max.z, b.max.y);
    for (const m of this.parts) m.visible = !gone(m.geometry.boundingBox!);
    for (const q of this.lots) q.hidden = gone(q.box);
  }

  /** What only throws a shadow, into the maps that see `layer`. */
  private caster(g: THREE.BufferGeometry, mat: THREE.Material, layer: number): THREE.Mesh {
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    m.layers.set(layer);
    return m;
  }

  private async frame(src: Source, B: { file: string; groups: string }, layers: Layers, not?: (x: number, z: number) => boolean): Promise<void> {
    const [file, groups] = await Promise.all([src.bin(B.file), src.bin(B.groups)]);
    const M = new Float32Array(file), G = new Float32Array(groups), shapes = [boxShape(), ropeShape(), flatShape()], mats = [memberMaterial(0, layers), memberMaterial(1, layers), memberMaterial(2, layers)], dark = memberCaster(), heart = depthOnly();
    const solid: number[] = []; // all but nets and fences, which throw next to no shadow; railings do, on whoever walks beside them
    for (let i = 0; i < G.length; i += 9) {
      const first = G[i], k = G[i + 2];
      let n = G[i + 1];
      if (not) { // close up
        let to = first;
        for (let j = first; j < first + n; j++) if (!not((M[j * 12] + M[j * 12 + 4]) / 2, (M[j * 12 + 2] + M[j * 12 + 6]) / 2)) M.copyWithin(to++ * 12, j * 12, (j + 1) * 12);
        if (!(n = to - first)) continue;
      }
      const a = new Float32Array(n * 4), b = new Float32Array(n * 4), c = new Float32Array(n * 4), thick = new Float32Array(n);
      for (let j = 0; j < n; j++) {
        const o = (first + j) * 12;
        a.set(M.subarray(o, o + 4), j * 4); b.set(M.subarray(o + 4, o + 8), j * 4); c.set(M.subarray(o + 8, o + 12), j * 4);
        thick[j] = k === 2 ? 9 : Math.max(M[o + 3], M[o + 7]);
        const long = Math.hypot(M[o + 4] - M[o], M[o + 6] - M[o + 2]);
        if (thick[j] < 0.2 && long > 0.6 && long < 12 && Math.abs(M[o + 5] - M[o + 1]) < long * 0.6) this.bars.push(M[o], M[o + 1], M[o + 2], M[o + 4], M[o + 5], M[o + 6]);
      }
      const g = new THREE.InstancedBufferGeometry(), s = shapes[k];
      for (const q of ['position', 'normal']) g.setAttribute(q, s.attributes[q]);
      g.setIndex(s.index);
      g.setAttribute('ma', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('mb', new THREE.InstancedBufferAttribute(b, 4)); g.setAttribute('mc', new THREE.InstancedBufferAttribute(c, 4));
      g.instanceCount = n;
      const box = new THREE.Box3(new THREE.Vector3(G[i + 3], G[i + 4], G[i + 5]), new THREE.Vector3(G[i + 6], G[i + 7], G[i + 8]));
      g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(g, mats[k]);
      mesh.receiveShadow = true;
      if (k === 1 && thick[0] > 0.03) { // what is drawn blended leaves no depth, and the haze over it would be that of whatever lies behind: thick ones, from near, leave theirs
        const stout = thick.findIndex((t) => t <= 0.03), core = g.clone() as THREE.InstancedBufferGeometry;
        core.instanceCount = stout < 0 ? n : stout;
        core.boundingBox = box; core.boundingSphere = g.boundingSphere;
        const m = new THREE.Mesh(core, heart);
        m.renderOrder = 9;
        this.group.add(m);
      }
      if (k === 1) mesh.renderOrder = 8; // after water and falls (water.ts, falls.ts), which write their depth and would paint over them
      if (k !== 2) this.group.add(this.caster(g, dark, FOR_KEPT));
      for (let j = first; j < first + n; j++) if (k !== 2 || M[j * 12 + 8] === RAIL) solid.push(j);
      this.lots.push({ mesh, thick, box });
      this.group.add(mesh);
    }
    // ropes go in one draw with the rest, as square ones: a pixel of these maps is as wide as most of them
    for (const list of squares(solid.length, (i) => (M[solid[i] * 12] + M[solid[i] * 12 + 4]) / 2, (i) => (M[solid[i] * 12 + 2] + M[solid[i] * 12 + 6]) / 2)) {
      const g = new THREE.InstancedBufferGeometry(), box = new THREE.Box3(), v = new THREE.Vector3();
      for (const q of ['position', 'normal']) g.setAttribute(q, shapes[0].attributes[q]);
      g.setIndex(shapes[0].index);
      ['ma', 'mb', 'mc'].forEach((q, w) => {
        const part = new Float32Array(list.length * 4);
        list.forEach((i, j) => { const o = solid[i] * 12 + w * 4; part.set(M.subarray(o, o + 4), j * 4); if (w < 2) box.expandByPoint(v.fromArray(M, o)); });
        g.setAttribute(q, new THREE.InstancedBufferAttribute(part, 4));
      });
      g.instanceCount = list.length;
      g.boundingBox = box.expandByScalar(1); g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); // (half their own width more)
      this.group.add(this.caster(g, dark, FOR_LIVE));
    }
  }

  /** Leave off members that would fill less than a fiftieth of a pixel's width. `pixel` is metres to a pixel at one metre. */
  update(eye: THREE.Vector3, pixel: number): void {
    for (const { mesh, thick, box, hidden } of this.lots) {
      const least = box.distanceToPoint(eye) * pixel * 0.02;
      let a = 0, z = thick.length;
      while (a < z) { const m = (a + z) >> 1; if (thick[m] >= least) a = m + 1; else z = m; }
      (mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = a;
      mesh.visible = a > 0 && !hidden;
    }
  }
}

/** The thing made of polished steel nearest to the world's middle, and all of that within a bean's length of it. (Not the first: that may be a ball on a pole a mile off.) */
function polished(xyz: Float32Array, stuff: Uint8Array): Shine | null {
  let first = -1, least = Infinity;
  for (let i = 0; i < stuff.length; i++) if (stuff[i] === MIRROR) { const d = xyz[i * 3] ** 2 + xyz[i * 3 + 2] ** 2; if (d < least) { least = d; first = i; } }
  if (first < 0) return null;
  const box = new THREE.Box3(), v = new THREE.Vector3(), at = new THREE.Vector3().fromArray(xyz, first * 3);
  for (let i = 0; i < stuff.length; i++) if (stuff[i] === MIRROR && v.fromArray(xyz, i * 3).distanceTo(at) < 60) box.expandByPoint(v);
  return new Shine(box);
}

/** From -1/2 to 1/2 across and up, 0 to 1 along. */
/** A member's own axes, across, up and along, are a left-handed set, which turns every triangle about: turned beforehand, the near side counts as front. */
function mirrored(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const i = g.index!;
  for (let k = 0; k < i.count; k += 3) { const a = i.getX(k); i.setX(k, i.getX(k + 1)); i.setX(k + 1, a); }
  return g;
}
function boxShape(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1);
  g.translate(0, 0, 0.5);
  g.deleteAttribute('uv');
  return mirrored(g);
}
function ropeShape(sides = 10): THREE.BufferGeometry {
  const p: number[] = [], n: number[] = [], idx: number[] = [];
  for (let i = 0; i <= sides; i++) for (const z of [0, 1]) {
    const a = (i / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    p.push(c / 2, s / 2, z); n.push(c, s, 0);
  }
  for (let i = 0; i < sides; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  for (const z of [0, 1]) { // and its two ends: the roof beams of an adobe house stick out of its wall, and were seen to be hollow
    const at = p.length / 3;
    for (let i = 0; i < sides; i++) { const a = (i / sides) * Math.PI * 2; p.push(Math.cos(a) / 2, Math.sin(a) / 2, z); n.push(0, 0, z * 2 - 1); }
    for (let i = 1; i < sides - 1; i++) idx.push(at, z ? at + i : at + i + 1, z ? at + i + 1 : at + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(idx);
  return mirrored(g);
}
function flatShape(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, -0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

/** A course of smooth stone that lies in the uneven beds of the rough stone beside it says so by being this much higher (greats.py BESIDE). */
const BESIDE = 2, dressedIn = (stuff: N, size: N): N => flag(stuff, STONE).mul(step(BESIDE, size)).mul(step(size, 5.05));

/** Heads of rivets in a row: how a head tilts the light at (x, y) from the nearest one's middle, and whether there is one. */
const rivet = (x: N, y: N, r: number, px: N): { tilt: N; on: N; shade: N } => {
  const q = vec2(x, y).div(r).toVar(), l = length(q).toVar(), on = smoothstep(px.div(r).mul(0.5).add(1), float(1).sub(px.div(r).mul(0.5)), l).mul(smoothstep(r * 1.6, r * 0.5, px)).toVar();
  return { tilt: q.mul(on).mul(l.mul(0.55).add(0.32)), on, shade: smoothstep(1.9, 1.0, l).mul(oneMinus(on)).mul(smoothstep(r * 1.6, r * 0.5, px)) };
};

/** Paint on steel out of doors: a little uneven, chalky where the rain runs, dull where dirt gathers. That is the paint's own colour dulled: brown laid thinly over blue comes out purple. */
const weathered = (paint: N, p: N, u: N, seed: N, joint: N = float(0.5)): N => {
  const cloud = texture(noiseTexture(), vec2(u.div(11).add(seed), p.y.div(19))).r, run = texture(noiseTexture(), vec2(u.div(13).add(seed.mul(3)), p.y.div(150))).b, spot = texture(noiseTexture(), vec2(u, p.y).div(7.3).add(seed)).g;
  const dirt = smoothstep(0.74, 0.96, spot.mul(0.55).add(run.mul(0.45)));
  return mix(paint.mul(cloud.mul(0.16).add(0.92)).mul(run.mul(0.12).add(0.94)), paint.mul(vec3(0.60, 0.56, 0.53)).add(vec3(0.004, 0.003, 0.002)), dirt.mul(0.4).mul(joint).add(smoothstep(0.45, 0.8, spot).mul(smoothstep(0.55, 1, joint)).mul(0.35)));
};

function solidMaterial(L: Layers, tide: N, S: Surfaces | null, sky: Sky, fronts: number[][], shine: Shine | null, letters: THREE.Texture | null, tiles: THREE.DataArrayTexture | null): THREE.MeshStandardNodeMaterial {
  const mat = solid(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, shadowSide: THREE.BackSide }));
  const nk = varying(attribute('nk', 'vec4')) as N, cz = varying(attribute('cz', 'vec4')) as N, foot = varying(attribute('foot', 'float')) as N, arc = varying(attribute('arc', 'float')) as N;
  const pN = property('vec3', 'gN'), pR = property('float', 'gR'), pM = property('float', 'gM'), pA = property('float', 'gA'), pE = property('vec3', 'gE'), pS = property('float', 'gS'), table = fronts.length ? frontTable(fronts) : null;
  mat.colorNode = Fn(() => {
    const p = positionWorld.toVar(), n = normalize(nk.xyz).toVar(), stuff = floor(nk.w.mul(127).add(127.5)).toVar(), tone = cz.rgb.mul(cz.rgb).toVar(), size = cz.w.mul(255 / 50).toVar();
    // a shaft of few sides has flats, and its courses need a face to lie in; round a round one they run on
    const round = step(-1e5, arc).toVar();
    If(round.lessThan(0.5).and(max(max(fwidth(nk.x), fwidth(nk.y)), fwidth(nk.z)).greaterThan(2e-3)).and(stuff.lessThan(1.5)), () => { const g = normalize(cross(dFdx(p), dFdy(p))); n.assign(g.mul(select(dot(g, n).lessThan(0), float(-1), float(1)))); });
    const flat = step(mix(float(0.72), float(0.97), round), abs(n.y)).toVar(); // (a sloping ring of a round shaft is cut in stones like the shaft)
    const T = normalize(select(flat.greaterThan(0.5), vec3(1, 0, 0), select(stuff.equal(LICHEN).and(round.lessThan(0.5)).and(max(max(fwidth(nk.x), fwidth(nk.y)), fwidth(nk.z)).greaterThan(2e-3)), select(abs(n.x).greaterThan(abs(n.z)), vec3(0, 0, n.x.negate()), vec3(n.z, 0, 0)) /* a beast's back turns every way: taken along each spot's own face its stains would curl like marbled paper */, vec3(n.z, 0, n.x.negate())))).toVar(), B = cross(n, T).toVar(); // along the face, and up it
    const heap = step(foot, -5.9e4).mul(step(-7.9e4, foot)).mul(flag(stuff, LICHEN)).toVar(), stood = step(foot, -7.95e4).mul(flag(stuff, LICHEN)).toVar();
    const pent = step(foot, -1.0495e4).mul(step(-1.145e4, foot)).mul(flag(stuff, LICHEN)).toVar();
    const u = select(round.greaterThan(0.5), arc, dot(p, T)).toVar(), v = select(heap.greaterThan(0.5), select(flat.greaterThan(0.5), p.z, foot.negate().sub(6e4).mul(size)) /* a pyramid tells its courses, no two of a height */, select(foot.lessThan(-4.5e4), foot.negate().sub(5e4) /* a dome tells the way up its own curve */, select(flat.greaterThan(0.5), p.z, p.y.div(mix(float(1), sqrt(max(n.y.mul(n.y).oneMinus(), 0.06)), round.mul(step(0.3, abs(n.y))).mul(oneMinus(flag(stuff, ROCK)))))))).toVar(), px = max(max(abs(dFdx(u)), abs(dFdy(u))), max(abs(dFdx(v)), abs(dFdy(v)))).max(1e-4).toVar();
    const col = vec3(tone).toVar(), tilt = vec2(0).toVar(), rough = float(0.9).toVar(), metal = float(0).toVar(), ao = float(1).toVar(), glow = vec3(0).toVar(), sunny = float(1).toVar(), seam = float(0).toVar();
    const cloud = texture(noiseTexture(), vec2(u.div(17), v.div(23))).r.toVar(), blot = texture(noiseTexture(), vec2(u, v).div(5.3)).g.toVar();
    // where water runs down: here and there and not everywhere, never dead straight, and it gives out on the way. (Even and straight from top to foot it was the grain of sawn wood.)
    const run = select(flat.greaterThan(0.5), float(0.45), mix(float(0.45), texture(noiseTexture(), vec2(u.add(cloud.sub(0.5).mul(0.5)).div(2.7), v.div(75))).b, smoothstep(0.42, 0.68, texture(noiseTexture(), vec2(u.div(13), v.div(9)).add(0.37)).b))).toVar();
    const above = p.y.sub(foot).toVar();
    const lie = vec2(u, v.negate()).toVar(), gx = dFdx(lie).toVar(), gy = dFdy(lie).toVar();

    // boulders in mortar (things.py "fieldstone"): `foot` tells of which rock, and whether long stones stick out of its slopes
    const field = flag(stuff, RUBBLE).mul(step(foot, -1.595e4)).mul(step(-1.645e4, foot)).toVar();
    If(field.greaterThan(0.5), () => {
      const kind = foot.negate().sub(1.6e4).div(100).round().toVar();
      boulders({ p, n, px: max(px, length(dFdx(p)).max(length(dFdy(p))).mul(0.6)), tone, size, fire: step(kind.mod(2).sub(1).abs(), 0.5), studs: step(1.5, kind), sun: sky.sunDir }, { col, tilt, ao, rough, sunny });
      const on = onFace(p, n); T.assign(on.T); B.assign(on.B);
    }).ElseIf(heap.greaterThan(0.5).and(size.lessThan(0.3)), () => { // rock faced with small sawn blocks (sphinx.py)
      faced({ p, n, px: max(px, length(dFdx(p)).max(length(dFdy(p))).mul(0.6)), tone, high: size }, { col, tilt, ao, rough, sunny });
      const on = onFace(p, n); T.assign(on.T); B.assign(on.B);
    }).ElseIf(heap.greaterThan(0.5).and(size.greaterThan(5.03)), () => { // rock that was never cut in blocks
      hewn({ p, n, px: max(px, length(dFdx(p)).max(length(dFdy(p))).mul(0.6)), tone, hard: step(size, 5.08) }, { col, tilt, ao, rough, sunny });
      const on = onFace(p, n); T.assign(on.T); B.assign(on.B);
    }).ElseIf(stuff.equal(LICHEN).and(foot.greaterThan(-1.01e4)).and(dot(tone, vec3(0.2126, 0.7152, 0.0722)).lessThan(0.47)), () => { // cut stone as wet heat leaves it (things.py "weathered"); marble and pale limestone of drier lands go gray at the most, and are drawn further down
      const on = onFace(p, n), slope = oneMinus(round).mul(oneMinus(flat)).toVar();
      crusted({ u, v: mix(v, on.v, slope), px, tone, size, up: n.y, laid: step(size, 5.05) }, { col, tilt, ao, rough, sunny });
      B.assign(mix(B, on.B, slope));
    }).ElseIf(stuff.equal(BRICK).and(foot.lessThan(-1.95e4)), () => { // Rome's brick (arena.py)
      oldBrick({ p, u, v, px, tone, fresh: step(size, 0.068), under: foot.negate().sub(2e4).max(0), upright: oneMinus(flat) }, { col, tilt, ao, rough, sunny });
    }).ElseIf(stuff.lessThan(1.5).or(stuff.equal(BRICK)).or(stuff.equal(RUBBLE)).or(stuff.equal(LICHEN)), () => { // ------------------------------ stones laid in courses
      const rock = flag(stuff, ROCK).toVar(), brick = flag(stuff, BRICK).toVar(), rubble = flag(stuff, RUBBLE).toVar(), limed = brick.mul(step(foot, -1.2e4)).toVar(); // `limed`: big bricks in lime mortar as wide as a finger (greatwall.py)
      // sawn limestone comes from one bed after another of the same quarry: one colour, in courses as high as its slabs were
      const sawn = /limestone/.test(S?.list[1]?.id ?? '') ? oneMinus(max(rock, max(brick, max(rubble, flag(stuff, LICHEN))))).mul(step(size, 5.05)).toVar() : float(0);
      const old = step(foot, -1.15e4).mul(flag(stuff, LICHEN)).mul(oneMinus(max(heap, stood))).toVar(); // Roman stone (arena.py) and Khmer (khmer.py): no two courses or stones alike
      const beside = dressedIn(stuff, size).toVar(), uneven = max(rock, max(sawn, beside)), even = select(brick.greaterThan(0.5), mix(float(0.075), float(0.112), limed), max(size.sub(beside.mul(BESIDE)), 0.12)).toVar(), guess = floor(v.div(even)).toVar();
      // rough courses are as high as the quarry's blocks came: each bed lies a little over or under its even place
      const bed = (k: N): N => k.add(fract(k.mul(k).mul(0.381966).add(k.mul(0.2173)).add(0.41)).sub(0.5).mul(0.52).mul(max(max(max(rock, beside).mul(0.5), sawn), old.mul(0.8)))).mul(even), row = guess.sub(step(v, bed(guess))).add(step(bed(guess.add(1)), v)).toVar(), sill = bed(row).toVar(), high = bed(row.add(1)).sub(sill).toVar(), own = fract(row.mul(row).mul(0.2360679).add(row.mul(0.5449)).add(0.17)).toVar(); // (greats.py works out where each joint falls by these same two sums)
      const mean = even.mul(select(brick.greaterThan(0.5), float(3), mix(float(1.5), float(2.7), own))).toVar(), x = u.div(mean).add(select(brick.greaterThan(0.5), mod(row, 2).mul(0.5), own.mul(7.3))).toVar(), k0 = floor(x).toVar();
      const butt = (k: N): N => k.add(fract(k.mul(k).mul(0.381966).add(k.mul(0.7549)).add(row.mul(row).mul(0.2360679)).add(row.mul(0.3247))).sub(0.5).mul(0.56).mul(max(uneven, max(old, heap)))), k = k0.sub(step(x, butt(k0))).add(step(butt(k0.add(1)), x)).toVar(), from = butt(k).toVar(), long = butt(k.add(1)).sub(from).mul(mean).toVar();
      const id = h2(k.mul(0.37), row.mul(0.53)).toVar(), id2 = h1(id.mul(91.7)).toVar();
      const dx = x.sub(from).mul(mean).sub(long.mul(0.5)).toVar(), dy = v.sub(sill).sub(high.mul(0.5)).toVar(), ex = long.mul(0.5).sub(abs(dx)).toVar(), ey = high.mul(0.5).sub(abs(dy)).toVar(), edge = min(ex, ey).toVar();
      const laid = step(size, 5.05).toVar(), seen = smoothstep(high.mul(0.75), high.mul(0.16), px).mul(laid).toVar(), fit = smoothstep(0.28, 0.74, texture(noiseTexture(), vec2(u, v).div(1.9)).r).toVar(), wide = select(brick.greaterThan(0.5), mix(float(0.005), texture(noiseTexture(), vec2(u, v).div(2.3)).g.mul(0.011).add(texture(noiseTexture(), vec2(u, v).div(0.61)).b.mul(0.0045)).add(0.001), limed), mix(mix(mix(float(0.0028), float(0.0078), fit), float(0.026), smoothstep(0.012, 0.05, px)), mix(float(0.011), float(0.034), smoothstep(0.012, 0.05, px)), rock)).toVar(); // the joints of dressed stone are a hair here and wider there. From afar the shade that rough blocks throw into their joints counts too
      // `laid` is nought on a face that is one stone by itself (greats.py WHOLE)
      If(laid.lessThan(0.5), () => { id.assign(h1(tone.x.mul(911).add(tone.y.mul(377)))); id2.assign(h1(id.mul(91.7))); });
      const near = max(smoothstep(high.mul(0.30), high.mul(0.05), px).mul(0.6).add(0.4), smoothstep(0.012, 0.045, px).mul(rock).mul(0.9)).toVar(), afar = smoothstep(0.012, 0.045, px).mul(rock).mul(laid).toVar();
      // In the shade, and under a grey sky, nothing hangs out over a joint sharply enough to blacken it: the courses run together
      const sunny = smoothstep(0.02, 0.30, dot(n, sky.sunDir)).mul(smoothstep(0.98, 0.7, sky.cover)).toVar();
      run.assign(mix(run, float(0.45), afar.mul(0.7))); // (thin runs of rain are lost at that distance, and would only comb the stone)
      run.assign(mix(run, texture(noiseTexture(), vec2(u.div(12.7).add(0.37), v.div(31))).b, max(oneMinus(max(rock, rubble)), oneMinus(laid)).mul(0.78))); // (down a smooth wall they run together into broad ones: fine ones look like the grain of wood)
      // red sandstone that was carved where it stands, or left standing: its beds show as bands, from cream to plum, that swing up and down
      const living = oneMinus(laid).mul(oneMinus(max(brick, rubble))).mul(smoothstep(2.1, 2.9, tone.r.div(max(tone.b, 0.02)))).toVar();
      If(living.greaterThan(0.01), () => {
        // (one bedding goes through every part of a front that is cut from one cliff: it is told by where a spot lies, not by the face it lies on)
        const way = p.x.mul(0.83).add(p.z.mul(0.56)).toVar(), sway = texture(noiseTexture(), vec2(way.div(23), p.y.div(31))).rg.sub(0.5).toVar(), h = p.y.add(sway.x.mul(2.6)).add(p.x.add(p.z).mul(0.045)).toVar();
        const thick = texture(noiseTexture(), vec2(way.div(97), h.div(8.3))).r, thin = texture(noiseTexture(), vec2(way.div(61), h.div(2.1))).g, veins = texture(noiseTexture(), vec2(way.div(37), h.div(0.53))).b.sub(0.5).mul(smoothstep(0.08, 0.02, px));
        const band = thick.mul(0.5).add(thin.mul(0.5)).add(veins.mul(0.25)).toVar();
        col.mulAssign(mix(vec3(1), mix(vec3(0.72, 0.60, 0.60), vec3(1.16, 1.24, 1.26), smoothstep(0.34, 0.66, band)), living.mul(0.42)));
        // and it has not weathered evenly: patches as wide as a man is tall are paler or browner than what is round them, dust lies on what looks up, and dark water stains hang from the ledges
        const roof = smoothstep(0.35, 0.8, n.y.negate()).toVar(), patch_ = texture(noiseTexture(), vec2(way.div(9.7), p.y.div(7.9)).add(0.37)).toVar(), blot = texture(noiseTexture(), vec2(way.div(2.9), p.y.div(3.7)).add(0.13)).toVar(); // (`roof`: what looks down was never washed, and is black with soot and seepage in great patches)
        col.mulAssign(patch_.r.sub(0.5).mul(0.42).add(blot.g.sub(0.5).mul(0.16)).mul(living).add(1));
        col.assign(mix(col, col.dot(vec3(0.33)).mul(vec3(1.10, 0.98, 0.88)), smoothstep(0.42, 0.74, patch_.b.mul(0.6).add(blot.r.mul(0.4))).mul(0.34).mul(oneMinus(roof)).mul(living)));
        const hang = texture(noiseTexture(), vec2(way.div(5.3), p.y.div(43))).r.mul(0.7).add(texture(noiseTexture(), vec2(way.div(2.1), p.y.div(29)).add(0.4)).b.mul(0.3)).toVar();
        col.mulAssign(oneMinus(smoothstep(0.55, 0.72, hang).mul(smoothstep(0.35, 0.6, patch_.g)).mul(oneMinus(roof)).mul(0.20).mul(living)));
        const soot = texture(noiseTexture(), vec2(p.x.add(p.y.mul(0.7)).div(41), p.z.div(37)).add(0.21)).r.mul(0.8).add(texture(noiseTexture(), vec2(p.x.add(p.y.mul(0.7)).div(7.9), p.z.div(7.1)).add(0.6)).r.mul(0.2)).toVar();
        col.mulAssign(oneMinus(smoothstep(0.24, 0.74, soot).mul(0.45).mul(roof).mul(living)));
        run.assign(mix(run, float(0.45), living.mul(0.85)));
      });
      // From afar the upright joints of rough stone close up, and of the level ones only stretches show, where the course over them hangs out
      const dash = texture(noiseTexture(), vec2(u.div(14).add(row.mul(0.377)), row.mul(0.219))).r.mul(0.55).add(texture(noiseTexture(), vec2(u.div(7.3).add(row.mul(0.713)), row.mul(0.131))).r.mul(0.45)).toVar();
      const cut = (e: N): N => clamp(wide.sub(e).add(px.mul(0.5)).div(px), 0, 1), joint = max(cut(ey).mul(mix(float(1), smoothstep(0.44, 0.58, dash), afar)), cut(ex).mul(oneMinus(afar.mul(select(id2.greaterThan(0.45), float(0.05), float(0.5)))))).mul(seen).mul(near).mul(mix(float(1), smoothstep(0.30, 0.66, texture(noiseTexture(), vec2(u, v).div(2.7).add(0.41)).g).mul(0.75).add(0.35), oneMinus(max(rock, max(brick, rubble))).mul(smoothstep(0.03, 0.01, px)))).toVar();
      // every stone its own shade: some darker, some browner, some greyer. (Dressed stone came from one quarry: a step from block to block that shows from across a square is a patchwork.)
      const dressed = oneMinus(max(rock, max(brick, rubble))).toVar(), each = id.sub(0.5).mul(mix(mix(mix(float(0.46), float(0.13), laid.mul(dressed)), float(0.10), sawn), mix(float(0.52), mix(float(0.54), float(0.40), sunny), afar), max(rock, max(brick, rubble)))).add(1).mul(oneMinus(smoothstep(0.80, 0.90, h1(id.mul(57.3))).mul(rock).mul(afar.mul(-0.04).add(0.16)))).add(smoothstep(0.88, 0.92, h1(id.mul(57.3))).mul(dressed).mul(laid).mul(0.05)).sub(1).mul(oneMinus(old.mul(select(foot.lessThan(-1.5e4), float(0.85), float(0.5))))).add(1).toVar(); /* (travertine of one quarry: next to nothing apart) */ // and one rough block in seven black with age; among dressed ones a paler one now and then, put in later
      // out of the same kiln came gray ones, buff ones, a few browner and some burnt black
      const kiln = h1(id.mul(43.3)).toVar(), fired = mix(mix(vec3(0.80, 0.83, 0.86), vec3(1.10, 1.05, 0.96), smoothstep(0.1, 0.6, kiln)), vec3(1.20, 1.04, 0.86), smoothstep(0.92, 0.96, kiln)).mul(oneMinus(smoothstep(0.90, 0.94, h1(id2.mul(77.1))).mul(0.42)));
      col.mulAssign(mix(vec3(1), mix(mix(vec3(1.04, 1.0, 0.94), vec3(1.03, 1.0, 0.91), rock), vec3(0.98, 1.0, 1.015), id2.sub(0.5).mul(oneMinus(dressed.mul(laid).mul(0.6))).add(0.5)).mul(each).mul(mix(vec3(1), fired, limed)), seen.mul(0.85).mul(near.mul(0.5).add(0.5))));
      // four hundred years of rain and hands: a wall of such bricks is dark in broad patches, with runs down from its top
      col.mulAssign(oneMinus(smoothstep(0.46, 0.70, texture(noiseTexture(), vec2(u.div(4.7), v.div(2.9))).r.mul(0.65).add(texture(noiseTexture(), vec2(u.div(0.9), v.div(5.1)).add(0.3)).g.mul(0.35))).mul(0.34).mul(limed)));
      col.mulAssign(rock.mul(laid).mul(smoothstep(0.045, 0.012, px)).mul(-0.15).add(1)); // broken faces hold shade and soot in their pits: close by they are darker than smooth ones of the same granite
      // rock faces bulge from a cut margin; dressed ones are flat with a soft arris
      const rim = mix(float(0.018), high.mul(0.30), max(rock, rubble)).toVar(), slopeX = smoothstep(rim, 0, ex).mul(select(dx.greaterThan(0), float(1), float(-1))), slopeY = smoothstep(rim, 0, ey).mul(select(dy.greaterThan(0), float(1), float(-1)));
      const swell = mix(float(0.36), float(0.46), rock).toVar();
      tilt.assign(vec2(slopeX.mul(oneMinus(afar.mul(0.65))), slopeY.mul(oneMinus(afar.mul(0.25)))).mul(swell).add(vec2(id.sub(0.5), id2.sub(0.5)).mul(mix(float(0.06), float(0.22), max(rock, rubble)))).mul(seen));
      const lip = rock.mul(smoothstep(0.10, 0.02, px)).mul(laid).toVar(); // and near its joint a rough block falls away sharply
      tilt.addAssign(vec2(smoothstep(0.05, 0.004, ex).mul(select(dx.greaterThan(0), float(1), float(-1))), smoothstep(0.05, 0.004, ey).mul(select(dy.greaterThan(0), float(1), float(-1)))).mul(0.45).mul(lip));
      ao.mulAssign(oneMinus(smoothstep(0.05, 0.0, edge).mul(0.22).mul(lip)));
      // some stand prouder than the next: light catches along the top, and what hangs over at the foot, not all the way along, is dark
      const proud = smoothstep(0.35, 0.95, h1(id.mul(71.9))).mul(rock).mul(laid).toVar(), low = dy.add(high.mul(0.5)).toVar(), ragged = texture(noiseTexture(), vec2(u.div(17).add(row.mul(0.29)), row.mul(0.137))).r.toVar();
      const deepest = smoothstep(0.49, 0.64, dash).mul(ragged.mul(1.1).add(0.45)).mul(0.38).toVar(), bulge = dy.div(high).add(ragged.sub(0.5).mul(0.6)).toVar(), fallen = high.sub(low).max(0).toVar(), under = oneMinus(fallen.div(max(deepest.mul(1.5), px.mul(1.4)))).clamp(0, 1).mul(smoothstep(0.02, 0.10, deepest)).mul(smoothstep(high.mul(0.6), high.mul(0.12), px)).mul(afar).mul(smoothstep(0.20, 0.65, h1(id.mul(33.1))).mul(1.1).add(0.30)).mul(smoothstep(0.02, 0.16, ex)).toVar(); // under some blocks deep and short, under others next to nothing
      const stained = texture(noiseTexture(), vec2(u.div(23), v.div(9.1))).r.sub(0.5).mul(0.75).add(own.sub(0.5).mul(0.05)).add(texture(noiseTexture(), vec2(u.div(5.1), v.div(7.3))).b.sub(0.5).mul(0.36)).toVar(); // whole stretches of a tower are darker, by where water runs and which quarry its courses came from
      col.mulAssign(stained.mul(afar).mul(mix(float(0.45), float(0.62), rock)).add(1));
      // (and a tower that stands in tidal water is dark at its foot, up to where the spray goes: a third darker than above it, along no straight line)
      const wetted = above.add(texture(noiseTexture(), vec2(u.div(11), 0.31)).g.sub(0.5).mul(5)).toVar();
      col.mulAssign(mix(vec3(1), vec3(0.64, 0.66, 0.66), smoothstep(5.5, 2, wetted).mul(rock).mul(laid).mul(step(-4.4e4, foot))));
      col.mulAssign(bulge.mul(h1(id.mul(19.7)).mul(0.62).add(0.12)).mul(afar).mul(smoothstep(high.mul(0.8), high.mul(0.2), px)).add(1)); // what bulges is bright above and dark below: too small to light by itself from here
      tilt.addAssign(vec2(0, smoothstep(0.10, 0.02, high.sub(low)).mul(proud).mul(0.5).mul(seen)));
      if (S) If(px.lessThan(0.2), () => { // the face of the stone itself, cut out of a scan: each block from its own place in it
        const g = smoothstep(0.2, 0.05, px).toVar(), layer = int(rock.add(rubble).lessThan(0.5)), m = mix(float(S.metres[0]), float(S.metres[1]), float(layer)).mul(1.25).toVar();
        // turned about and drawn out by lot, and here from one place in it, there from another: or the one crack in the scan shows on every other block. Never the mean of two, which is soft
        const lot = (k: number): N => fract(id.mul(k).add(id2.mul(k * 0.618))), way = (a: N, b: N): N => vec2(select(a.greaterThan(0.5), float(1), float(-1)), select(b.greaterThan(0.5), float(1), float(-1)));
        const w1 = way(lot(13.7), lot(17.3)).toVar(), w2 = way(lot(37.1), lot(41.9)).toVar(), k1 = w1.mul(vec2(lot(29.1), lot(31.3)).mul(0.5).add(0.8)).div(m).toVar(), k2 = w2.mul(vec2(lot(43.7), lot(47.9)).mul(0.5).add(0.9)).div(m).toVar();
        const f1 = S.read(layer, lie.mul(k1).add(vec2(id, id2).mul(7)), gx.mul(k1), gy.mul(k1)), f2 = S.read(layer, lie.mul(k2).add(vec2(id2, id).mul(11)), gx.mul(k2), gy.mul(k2));
        const either = smoothstep(0.46, 0.54, texture(noiseTexture(), lie.div(1.7).add(vec2(id, id2).mul(3))).r).mul(rock).toVar();
        const both = mix(f1.slope.mul(w1), f2.slope.mul(w2), either).toVar(), slope = both.div(length(both).mul(mix(float(0), float(0.22), rock)).add(1)).toVar(), open = max(mix(f1.open, f2.open, either), 0.12).toVar(), most = select(brick.greaterThan(0.5), float(0.15), g).toVar();
        tilt.subAssign(slope.mul(most).mul(mix(float(0.24), float(1), rock)));
        // (split with wedges, a block breaks in a few planes as large as a hand or a plate, each leaning its own way: grain alone was a crust)
        const planes = (m: number, o: N): N => texture(noiseTexture(), lie.div(m).add(o)).grad(gx.div(m), gy.div(m)).rg.mul(9).floor().add(0.5).div(9).sub(0.5);
        tilt.addAssign(planes(2.3, vec2(id, id2).mul(19)).mul(0.9).add(planes(0.83, vec2(id2, id).mul(23)).mul(0.45)).mul(g).mul(rock).mul(laid));
        const lay2 = vec2(lie.x.mul(0.819).sub(lie.y.mul(0.574)), lie.x.mul(0.574).add(lie.y.mul(0.819))), g1 = texture(noiseTexture(), lie.div(0.61).add(vec2(id2, id).mul(9))).toVar(), g2 = texture(noiseTexture(), lay2.div(0.97).add(vec2(id, id2).mul(5))).toVar();
        const smooth = oneMinus(max(rock, rubble)).toVar(), sown = smoothstep(0.012, 0.002, px).mul(smooth).mul(/granite|portland/.test(S.list[1]?.id ?? 'granite') ? 1 : 0.22).toVar(); // dressed granite and Portland stone: pale and dark crystals, no two alike. Limestone and travertine have next to none
        col.mulAssign(smoothstep(0.62, 0.95, g1.a).mul(0.20).sub(smoothstep(0.70, 0.97, g2.a).mul(0.34)).add(g1.b.sub(0.5).mul(0.24)).mul(sown).add(1)); tilt.addAssign(vec2(g1.b.sub(0.5), g2.b.sub(0.5)).mul(0.20).mul(sown));
        col.mulAssign(texture(noiseTexture(), lie.div(3.7).add(vec2(id, id2).mul(13))).r.sub(0.5).mul(0.30).mul(smooth).add(1)); // and each has clouds of its own
        const carved = oneMinus(laid).mul(smooth).toVar(), pit = texture(noiseTexture(), lie.div(0.83).add(vec2(id2, id).mul(17))).toVar(), wash = texture(noiseTexture(), vec2(lie.x.div(1.1), lie.y.div(5.7)).add(id)).g.toVar(); // carved stone has the wall's own grain, pits, and grey crusts where rain doesn't reach
        col.mulAssign(mix(float(1), pit.b.sub(0.5).mul(0.42).add(1).mul(oneMinus(smoothstep(0.60, 0.80, pit.g).mul(0.22))).mul(wash.sub(0.5).mul(0.34).add(1)), carved.mul(smoothstep(0.03, 0.006, px)))); tilt.addAssign(vec2(pit.r.sub(0.5), pit.b.sub(0.5)).mul(0.22).mul(carved).mul(smoothstep(0.012, 0.003, px)));
        const plain = most.mul(mix(carved.mul(0.25).add(0.42), mix(float(1), float(0.55), rock), max(rock, rubble))).toVar(); // a dressed face is worked nearly flat (and a rough block shows its breaks more than its speckles)
        col.mulAssign(mix(vec3(1), max(mix(f1.tint, f2.tint, either), vec3(0.4)), plain));
        ao.mulAssign(mix(float(1), smoothstep(0.1, 0.55, open).mul(mix(float(0.55), float(0.28), rock)).add(mix(float(0.45), float(0.74), rock)), plain)); // (rough granite in the shade is hardly darker than the smooth stones beside it)
      }); else If(px.lessThan(0.09), () => {
        const g = smoothstep(0.09, 0.02, px).toVar(), big = sampleLayer(L, vec2(u, v.negate()).div(1.9).add(vec2(id, id2).mul(5)), int(3)), fine = sampleLayer(L, vec2(u, v.negate()).div(0.55).add(vec2(id2, id)), int(3));
        const bite = mix(float(0.22), float(1.0), max(rock, rubble));
        tilt.addAssign(big.relief.xy.mul(vec2(1, -1)).mul(0.75).add(fine.relief.xy.mul(vec2(1, -1)).mul(smoothstep(0.03, 0.006, px)).mul(0.5)).mul(bite).mul(g));
        col.mulAssign(mix(vec3(1), big.tint, g.mul(bite).mul(0.6))).mulAssign(mix(vec3(1), fine.tint, g.mul(0.35)));
        const speck = texture(noiseTexture(), vec2(u, v).div(0.13)).g; // crystals
        col.mulAssign(speck.sub(0.5).mul(0.34).mul(smoothstep(0.012, 0.002, px)).add(1));
      });
      seam.assign(joint);
      col.assign(mix(col, col.mul(mix(mix(mix(mix(float(0.72), float(0.60), dressed), mix(float(0.75), float(0.55), sunny), afar), float(0.74), lip), float(0.62), brick)), joint.mul(oneMinus(dressed.mul(oneMinus(rock)).mul(smoothstep(0.018, 0.045, px)).mul(0.7))).mul(oneMinus(limed))));
      col.assign(mix(col, vec3(0.50, 0.46, 0.39).mul(texture(noiseTexture(), vec2(u, v).div(1.9)).r.mul(0.7).add(texture(noiseTexture(), vec2(u, v).div(0.31)).b.mul(0.7)).add(0.18)), joint.mul(limed).mul(0.88))); // (past fifty metres one no longer sees the joints of cut stone, only that it is of stone: each block outlined was a drawing of a tower)
      col.mulAssign(oneMinus(under.mul(mix(float(0.16), float(0.62), sunny)).min(0.66)));
      tilt.mulAssign(oneMinus(joint.mul(dressed).mul(laid))); // mortar lies flat between two stones: the slope of their arrises carried on into it made two lines of one
      ao.mulAssign(oneMinus(smoothstep(rim.mul(0.5), 0, edge).mul(seen).mul(0.15).mul(max(rock, rubble))));
      // rain and soot: on dressed stone it starts under a joint that lets water through, and fades below it
      run.assign(mix(run, float(0.45), dressed.mul(laid).mul(0.55)));
      const under1 = high.sub(low).max(0).toVar(), leaks = smoothstep(0.48, 0.78, texture(noiseTexture(), vec2(u.div(7.1), row.mul(0.291))).r), streaks = smoothstep(0.30, 0.86, texture(noiseTexture(), vec2(u.div(2.3), row.mul(0.37).add(v.div(9)))).b);
      col.mulAssign(oneMinus(leaks.mul(oneMinus(sawn.mul(0.6))).mul(streaks.mul(under1.mul(-2.2).exp()).mul(0.32).add(under1.mul(-9).exp().mul(0.10))).mul(dressed).mul(laid).mul(smoothstep(0.05, 0.012, px))));
      const broad = texture(noiseTexture(), vec2(u.add(cloud.sub(0.5).mul(1.6)).div(9), v.div(43))).r, grime = max(smoothstep(0.42, 0.82, run.mul(0.6).add(cloud.mul(0.4))), smoothstep(0.52, 0.80, broad).mul(oneMinus(flat)).mul(oneMinus(dressed.mul(laid).mul(0.45))).mul(0.9)).toVar();
      col.mulAssign(oneMinus(grime.mul(oneMinus(sawn.mul(0.65))).mul(mix(float(0.20), float(0.16), rock) /* (one crust over many rough blocks made one stone of them) */))).mulAssign(cloud.sub(0.5).mul(float(0.3).sub(afar.mul(0.18))).add(1));
      col.assign(mix(col, col.mul(vec3(0.62, 0.60, 0.56)), smoothstep(0.55, 0.95, blot.mul(0.45).add(run.mul(0.55))).mul(oneMinus(rock.mul(0.6))).mul(0.42)));  // (from afar few and faint: crossed with the courses they would make a plaid)
      col.mulAssign(oneMinus(smoothstep(0.15, 0.75, n.y.negate()).mul(oneMinus(brick)).mul(0.42))); // rain never washes what hangs over: soot stays there
      rough.assign(mix(float(0.82), float(0.93), rock));
      // A great church (soot.py tells in `foot` how many metres below a ledge each place lies): black under every string course and sill where no rain comes, in tongues that
      // run down and give out, no two as long; washed pale where nothing hangs over it; gray with lichen on what faces the sky; and here and there a patch of new stone
      const aged = step(foot, -1.0199e4).mul(step(-1.03e4, foot)).mul(flag(stuff, STONE)).toVar();
      If(aged.greaterThan(0.5), () => {
        const part1 = floor(row.div(3)), fresh1 = step(h2(floor(u.div(2.3).add(h1(part1).mul(5))), part1.add(0.5)), 0.085).mul(laid).mul(oneMinus(flat)).toVar(), dirt = soiled(u, v, foot.negate().sub(1.02e4).max(0), n.y, fresh1, mix(float(1), float(0.5), smoothstep(0.52, 0.62, dot(tone, vec3(0.30, 0.59, 0.11))))); // (white marble is washed by its masons year after year)
        col.mulAssign(dirt.tint);
        rough.assign(max(rough, dirt.crust.mul(0.95)));
      });
      // Travertine in a dry town, two thousand years old (arena.py `under` tells in `foot` how many metres below a ledge each place lies). Its stain follows the water: a black
      // crust under every ledge where none comes, reaching down in tongues, pale again where it runs over; what stands out is washed. The stone itself lies in level beds, with rows of pits
      const roman = step(foot, -1.5e4).mul(flag(stuff, LICHEN)).mul(oneMinus(max(heap, stood))).toVar();
      If(roman.greaterThan(0.5), () => {
        const unrobbed = step(foot, -2.15e4).toVar() /* a later wall, whose clamps nobody dug out (ronda.py) */, under = foot.negate().sub(2e4).sub(unrobbed.mul(2e3)).toVar(), below = select(under.lessThan(0), under.add(4.4), under).toVar() /* over a row of brackets: the next ledge up is a cornice */, near = smoothstep(0.02, 0.004, px).toVar(), some = smoothstep(0.09, 0.02, px).toVar();
        // (every tile of noise is some metres wide: a small one shows as a weave from across the street)
        const at = (a: number, b: number, c: number): N => texture(noiseTexture(), vec2(u.div(a).add(c), v.div(b).add(c * 1.7)));
        // (its colour drifts over many blocks, right across their joints: told block by block it was a patchwork)
        const hold = seen.mul(0.12).toVar(), bu = u.sub(dx.mul(hold)).toVar(), bv = v.sub(dy.mul(hold)).toVar(), gu = vec2(dFdx(u), dFdy(u)).toVar(), gv = vec2(dFdx(v), dFdy(v)).toVar();
        const block = (a: number, b: number, c: number): N => texture(noiseTexture(), vec2(bu.div(a).add(c), bv.div(b).add(c * 1.7))).grad(vec2(gu.x.div(a), gv.x.div(b)), vec2(gu.y.div(a), gv.y.div(b)));
        const bay = at(37, 53, 0.1).r.toVar(), runs = at(13, 97, 0.3).b.toVar(), fine = at(5.7, 61, 0.7).b.toVar(), rag = at(4.7, 3.1, 0.2).b.sub(0.5).toVar();
        const reach = smoothstep(0.34, 0.72, runs.mul(0.55).add(bay.mul(0.45))).pow(1.5).mul(8).add(0.35).toVar();
        const crust = max(below.add(rag.mul(2.2)), 0).div(reach).negate().exp().mul(smoothstep(0.32, 0.62, bay.mul(0.65).add(runs.mul(0.35))).mul(0.8).add(0.2)).mul(fine.sub(0.5).mul(0.8).add(1)).clamp(0, 1).toVar();
        const washed = smoothstep(0.60, 0.80, fine).mul(crust).mul(smoothstep(0.5, 3, reach)).toVar();
        col.mulAssign(mix(vec3(1.03, 1.02, 1.0), vec3(1.0, 0.96, 0.905), smoothstep(0.40, 0.70, block(11, 7.3, 0.55).r)));
        // No two stretches of it weathered alike: white where rain runs over it, ochre and brown where it is sheltered, black under the ledges. Whole patches of stones share a tone, each
        // has a little of its own, and where rain has eaten the edges the joints gape (up close a finger wide and ragged)
        const gaping = smoothstep(0.42, 0.66, at(8.3, 5.9, 0.77).g).mul(laid).toVar(), gape = oneMinus(smoothstep(float(0.012).add(rag.mul(0.02)), max(gaping.mul(mix(float(0.024), float(0.075), smoothstep(0.006, 0.02, px))).add(0.014).add(rag.mul(0.03)), px.mul(1.1)), min(ey, ex.add(id2.mul(0.05))))).mul(gaping).mul(smoothstep(high.mul(0.6), high.mul(0.12), px)).toVar();
        const patch = block(21, 27, 0.47).r.sub(0.5).toVar(), warm = smoothstep(0.44, 0.66, block(15, 11.3, 0.91).g.mul(0.6).add(block(29, 41, 0.13).b.mul(0.4)).add(id2.sub(0.5).mul(0.03))).mul(0.55).toVar(), white = smoothstep(0.50, 0.70, at(17, 43, 0.29).r).mul(oneMinus(warm)).mul(smoothstep(0.2, 2.2, below)).toVar();
        col.mulAssign(patch.mul(0.46).add(1)).mulAssign(block(13.1, 7.9, 0.66).b.sub(0.5).mul(0.30).add(1)).mulAssign(h1(id.mul(41.3)).sub(0.5).mul(0.07).mul(seen).add(1));
        col.mulAssign(mix(vec3(1), vec3(1.0, 0.865, 0.685), warm)).assign(mix(col, vec3(col.dot(vec3(0.36, 0.40, 0.24))).mul(vec3(1.16, 1.15, 1.12)), white.mul(0.55)));
        col.assign(mix(col, col.mul(vec3(0.42, 0.39, 0.36)), gape.mul(0.34)));
        col.assign(mix(col, vec3(col.dot(vec3(0.33, 0.42, 0.25))).mul(vec3(1.06, 1.02, 0.95)), 0.22)); // (from across the lawn its skin is a pale gray cream)
        col.assign(mix(col, col.mul(vec3(0.27, 0.265, 0.26)), crust.mul(0.84)));
        col.assign(mix(col, vec3(0.50, 0.48, 0.43), washed.mul(0.40)));
        col.mulAssign(oneMinus(flat.mul(step(0, n.y)).mul(0.35))); // dust and moss on what faces the sky
        // travertine is full of holes left by reeds: a finger's breadth and less, strung out along some of its beds. They are hollows, not stains: only their shadow is dark
        const beds = texture(noiseTexture(), vec2(u.div(9.1).add(id.mul(5)), v.div(1.37).add(id2.mul(7)))).b.sub(0.5).toVar(), soft = at(1.9, 0.9, 0.62).r.sub(0.5).toVar();
        const nearer = smoothstep(0.006, 0.0015, px).toVar(), strung = smoothstep(0.50, 0.66, texture(noiseTexture(), vec2(u.div(3.7).add(id2.mul(5)), v.div(0.43).add(id.mul(3)))).b.mul(0.7).add(at(0.9, 0.7, 0.85).g.mul(0.3))).toVar();
        const pith = (du: number, dv: number): N => { const a = u.add(du), b = v.add(dv); return texture(noiseTexture(), vec2(a.div(0.23).add(id2), b.div(0.094).add(id))).b.mul(0.62).add(texture(noiseTexture(), vec2(a.div(0.13).add(id), b.div(0.061).add(id2))).b.mul(0.38)); };
        const sunk = (h: N): N => smoothstep(0.60, 0.72, h.add(strung.mul(0.15)).sub(0.135)); // 0 on the face, 1 at the bottom of a hole
        const pit = sunk(pith(0, 0)).toVar(), slopeU = sunk(pith(0.0025, 0)).sub(pit), slopeV = sunk(pith(0, 0.0025)).sub(pit);
        col.mulAssign(beds.mul(0.22).mul(some).add(1)).mulAssign(soft.mul(0.22).mul(near).add(1)).mulAssign(oneMinus(pit.mul(0.30).mul(nearer)));
        col.mulAssign(oneMinus(strung.mul(0.04).mul(near).mul(oneMinus(nearer)))); // (from further off only their shade is left)
        ao.mulAssign(oneMinus(pit.mul(0.55).mul(nearer)));
        tilt.addAssign(vec2(rag.mul(0.10), beds.mul(0.35)).mul(near)).addAssign(vec2(slopeU, slopeV).mul(0.9).mul(nearer));
        // Everywhere the bronze clamps between its stones were dug out: scooped holes, a finger to a hand wide, on the joints and beside them, in swarms. Their roofs are black and their floors catch the light. The small stones of the attic had fewer
        const upright = oneMinus(flat).mul(laid).mul(oneMinus(unrobbed)).mul(smoothstep(0.35, 1.3, below)).toVar(), swarm = smoothstep(0.36, 0.68, at(19, 23, 0.83).b.mul(0.55).add(at(11.7, 13.9, 0.21).g.mul(0.45))).mul(0.62).add(0.07).mul(upright).mul(smoothstep(0.42, 0.70, even).mul(0.72).add(0.28)).toVar();
        If(swarm.greaterThan(0.02).and(px.lessThan(0.2)), () => {
          const right = step(0, dx).toVar(), jid = h2(k.add(right).mul(0.53).add(0.17), row.mul(0.71)).toVar(), across = ex.mul(select(right.greaterThan(0.5), float(-1), float(1))).toVar(), rise = dy.add(high.mul(0.5)).toVar();
          const pits: { d: N; r: N; up: N }[] = [];
          const dug = (id_: N, x: N, y: N): void => { // one hole, so far from its middle
            const q = h1(id_.mul(17.3)).toVar(), r = q.mul(q).mul(q).mul(0.10).add(0.030).mul(step(h1(id_.mul(7.7)), swarm)).toVar(), a_ = atan(y, x).toVar();
            pits.push({ d: length(vec2(x.mul(0.78), y.mul(select(y.greaterThan(0), float(1.5), float(1.05))))).toVar(), r: r.mul(sin(a_.mul(2).add(id_.mul(40))).mul(0.10).add(sin(a_.mul(5).add(id_.mul(90))).mul(0.07)).add(1)).toVar(), up: y });
          };
          for (const [m, c] of [[3.1, 0.71], [5.9, 0.27]] as const) { const i_ = h1(jid.mul(m).add(c)).toVar(); dug(i_, across.sub(h1(i_.mul(29.1)).sub(0.5).mul(0.10)), rise.sub(high.mul(h1(i_.mul(11.9)).mul(0.86).add(0.07)))); }
          for (const [m, c] of [[13.7, 0.33], [21.3, 0.59]] as const) { const i_ = h1(id.mul(m).add(c)).toVar(); dug(i_, dx.sub(long.mul(h1(i_.mul(31.7)).sub(0.5).mul(0.8))), rise.sub(high.mul(h1(i_.mul(5.3)).mul(h1(i_.mul(5.3))).mul(0.8).add(0.06)))); }
          const depth = float(0).toVar(), sunlit = float(0).toVar();
          for (const { d, r, up } of pits) { depth.assign(max(depth, clamp(r.sub(d).div(px).add(0.5), 0, 1).mul(step(0.01, r)).mul(min(r.mul(1.6).div(px), 1)).mul(smoothstep(-0.95, 0.05, up.div(r.max(0.01))).mul(0.62).add(0.38)))); sunlit.assign(max(sunlit, clamp(r.mul(1.22).sub(d).div(px).add(0.5), 0, 1).mul(step(0.01, r)))); }
          col.mulAssign(sunlit.sub(depth).max(0).mul(0.22).mul(near).add(1)); col.assign(mix(col, col.mul(vec3(0.13, 0.115, 0.10)), depth.mul(0.92))); ao.mulAssign(oneMinus(depth.mul(0.6)));
        });
        rough.assign(0.92);
      });
      // Sandstone in the tropics (khmer.py tells in `foot` how many metres below a ledge each place lies): pale and warm where it is sheltered, black on what faces the sky and in
      // tongues down from every ledge, long ones beside short ones; rings of pale lichen on the black
      const khmer = old.mul(oneMinus(roman)).toVar();
      If(khmer.greaterThan(0.5), () => {
        const below = foot.negate().sub(1.2e4).max(0).toVar(), paved = step(foot, -1.35e4).toVar(), up = smoothstep(0.30, 0.75, n.y).toVar(), close = smoothstep(0.03, 0.006, px).toVar(), touch = smoothstep(0.006, 0.0015, px).toVar();
        const at = (a: number, b: number, c: number): N => texture(noiseTexture(), vec2(u.div(a).add(c), v.div(b).add(c * 1.7)));
        const bay = at(37, 31, 0.13).r.toVar(), runs = at(11, 91, 0.37).b.toVar(), fine = at(4.3, 57, 0.71).b.toVar(), rag = at(3.7, 2.9, 0.23).g.mul(0.62).add(at(1.1, 0.9, 0.67).g.mul(0.38)).sub(0.5).toVar(), tiny = at(0.37, 0.37, 0).r.sub(0.5).toVar(), dust = at(0.083, 0.083, 0.4).b.sub(0.5).toVar();
        const speck = tiny.mul(close).mul(0.9).add(dust.mul(touch).mul(0.7)).toVar();
        const reach = smoothstep(0.34, 0.66, runs.mul(0.45).add(fine.mul(0.33)).add(bay.mul(0.22))).pow(1.5).mul(4.6).add(0.24).toVar(), fall = below.add(rag.mul(0.8).mul(smoothstep(0, 0.9, below))).max(0).div(reach).toVar();
        const tongue = oneMinus(smoothstep(0.30, 1.60, fall.add(speck.mul(0.8)))).mul(fall.mul(-0.35).exp()).mul(oneMinus(up)).toVar();
        const aged = smoothstep(0.44, 0.70, bay.mul(0.55).add(at(13, 8.3, 0.53).r.mul(0.35)).add(rag.mul(0.22)).add(speck.mul(0.35))).mul(0.62).toVar(); // (whole stretches gone gray, tongues or none)
        const warm = smoothstep(0.42, 0.66, at(23, 13, 0.91).g.mul(0.7).add(h1(id.mul(41.3)).mul(0.30))).toVar();
        col.mulAssign(mix(vec3(0.98, 1.0, 1.0), vec3(1.10, 0.97, 0.82), warm.mul(oneMinus(paved.mul(0.7))))).mulAssign(h1(id.mul(23.9)).sub(0.5).mul(0.20).mul(seen).add(1));
        const crust = max(max(tongue, aged), up.mul(smoothstep(0.75, 0.25, at(9.1, 7.7, 0.61).r.add(speck.mul(0.4))).mul(0.35).add(0.62))).mul(oneMinus(paved)).toVar();
        col.assign(mix(col, col.mul(vec3(0.17, 0.16, 0.155)).add(vec3(0.007, 0.0065, 0.006)), crust.mul(0.90)));
        const ring = at(0.97, 0.97, 0.31).r, spot = smoothstep(0.57, 0.80, ring.mul(0.45).add(tiny.add(0.5).mul(0.32)).add(dust.add(0.5).mul(0.23))).mul(close.mul(0.7).add(0.12)).toVar();
        col.assign(mix(col, vec3(0.36, 0.37, 0.32), spot.mul(crust.mul(0.50).add(0.05)).mul(oneMinus(paved.mul(0.8)))));
        // the slabs people walk on: rubbed pale in the middle, each its own shade, sand trodden into joints a finger to a hand wide
        If(paved.greaterThan(0.5), () => {
          const gap = at(2.9, 2.3, 0.17).g.sub(0.36).max(0).mul(0.09).add(0.011).add(rag.mul(0.016)).toVar(), sand = oneMinus(smoothstep(gap.mul(0.7), gap.mul(1.2).add(px.mul(0.6)), min(ex, ey).add(tiny.mul(0.010)))).toVar(), drift = smoothstep(0.64, 0.80, at(7.9, 6.1, 0.45).r.add(speck.mul(0.20))).mul(0.55).toVar();
          const worn = smoothstep(0.02, 0.30, min(ex, ey)).toVar(); // the middle of a slab is rubbed, dirt sits along its rim
          col.mulAssign(h1(id.mul(67.3)).sub(0.5).mul(0.46).mul(seen).add(1)).mulAssign(mix(vec3(1), vec3(1.09, 0.98, 0.87), step(0.66, h1(id.mul(12.1))).mul(seen))).mulAssign(mix(float(0.80), float(1.05), worn));
          col.assign(mix(col, col.mul(vec3(0.60, 0.60, 0.60)), smoothstep(0.50, 0.72, at(5.3, 4.1, 0.83).b.add(speck.mul(0.3))).mul(0.40)));
          col.assign(mix(col, vec3(0.33, 0.245, 0.175), drift)); col.assign(mix(col, vec3(0.24, 0.175, 0.125), sand));
          ao.mulAssign(oneMinus(sand.mul(0.30)));
          tilt.mulAssign(oneMinus(max(sand, drift).mul(0.8))); tilt.addAssign(vec2(rag, at(1.9, 1.3, 0.55).b.sub(0.5)).mul(0.22).mul(smoothstep(0.03, 0.008, px)));
        });
        tilt.addAssign(vec2(tiny, dust).mul(0.42).mul(close));
        ao.mulAssign(oneMinus(smoothstep(0.35, 0.0, below).mul(oneMinus(up)).mul(oneMinus(paved)).mul(0.30)));
        rough.assign(0.95);
      });
      // The bare core of a pyramid (pyramid.py): blocks that were never meant to be seen. Each has its own colour and its own wear, some have come away and left a dark bed, their upper
      // edges are rounded off, and dust and chips lie on every ledge and against the foot of the course above it
      If(heap.greaterThan(0.5), () => {
        const up = smoothstep(0.35, 0.8, n.y).toVar(), face = oneMinus(up).toVar(), one = smoothstep(high.mul(0.9), high.mul(0.18), px).mul(laid).toVar() /* `laid` is nought on rock that was never cut in blocks */, close = smoothstep(0.05, 0.010, px).toVar(), touch = smoothstep(0.012, 0.003, px).toVar();
        const y = select(flat.greaterThan(0.5), p.z, p.y); // (the way up told by courses goes in steps of a centimetre: too coarse for the grain)
        const a = h1(id.mul(57.3).add(0.17)).toVar(), b = h1(id2.mul(83.1).add(0.31)).toVar(), c = h1(id.mul(23.9).add(id2.mul(71.7))).toVar();
        const field = texture(noiseTexture(), vec2(u.div(41), y.div(19))).rg.toVar(), rag = texture(noiseTexture(), vec2(u, y).div(1.37).add(vec2(id, id2).mul(5))).toVar(), grit = texture(noiseTexture(), vec2(u, y).div(0.31).add(vec2(id2, id).mul(7))).toVar();
        col.mulAssign(mix(vec3(1), mix(vec3(0.80, 0.77, 0.74), vec3(1.14, 1.15, 1.13), a).mul(mix(vec3(1.04, 1, 0.94), vec3(0.97, 1, 1.05), b)), one.mul(0.85)));
        // what is gone, or lies so far back that the sun does not reach it
        const gone = step(0.945, c).mul(one).mul(face).mul(smoothstep(0, 0.10, edge.add(rag.r.sub(0.5).mul(0.12)))).toVar(), rise = clamp(dy.div(high).add(0.5), 0, 1).toVar();
        col.mulAssign(mix(float(1), mix(float(0.62), float(0.34), rise), gone)); ao.mulAssign(mix(float(1), float(0.62), gone));
        const worn = smoothstep(0.24, 0.02, ey.add(rag.g.sub(0.5).mul(0.22))).mul(step(0, dy)).toVar(), side = smoothstep(0.20, 0.02, ex.add(rag.b.sub(0.5).mul(0.20))).toVar();
        tilt.addAssign(vec2(side.mul(select(dx.lessThan(0), float(-1), float(1))).mul(0.55), worn.mul(0.85)).mul(one).mul(face).mul(oneMinus(gone)));
        tilt.addAssign(vec2(rag.r.sub(0.5), rag.b.sub(0.5)).mul(1.5).mul(close).add(vec2(grit.g.sub(0.5), grit.r.sub(0.5)).mul(0.9).mul(touch)));
        col.mulAssign(rag.a.sub(0.5).mul(0.34).mul(smoothstep(0.12, 0.03, px)).add(1)).mulAssign(oneMinus(smoothstep(0.60, 0.80, grit.g).mul(0.34).mul(touch)));
        // the joints stand open a finger to a hand wide, and wider where a corner has broken off
        const crack = smoothstep(0.075, 0.012, edge.sub(rag.r.sub(0.45).max(0).mul(0.16))).mul(smoothstep(high.mul(0.45), high.mul(0.08), px)).mul(face).mul(laid).toVar();
        col.mulAssign(oneMinus(crack.mul(0.52))); ao.mulAssign(oneMinus(crack.mul(0.35)));
        const drift = smoothstep(0.30, 0.02, rise.add(rag.r.sub(0.5).mul(0.42)).add(field.g.sub(0.5).mul(0.5))).mul(face).mul(oneMinus(gone)).mul(0.7).mul(laid).add(up.mul(0.75)).toVar();
        col.assign(mix(col, vec3(tone).mul(vec3(1.16, 1.13, 1.06)).mul(grit.b.sub(0.5).mul(0.30).mul(close).add(1)), drift.mul(0.62)));
        col.mulAssign(mix(vec3(0.90, 0.89, 0.88), vec3(1.10, 1.09, 1.06), smoothstep(0.34, 0.66, field.r)));
        rough.assign(0.96);
      });
      // Stones set upright four or five thousand years ago (standing.py; `foot` tells how high above the grass): hard gray sandstone or dolerite with a skin of lichens that has grown since. Pale
      // gray crusts in rings that run together, sage-green tufts where the wind brings rain, dark algae at the foot and down the runnels, orange specks on the crowns, and pits as deep as a fist
      If(stood.greaterThan(0.5), () => {
        const tall = foot.negate().sub(8.001e4).max(0).toVar(), w3 = abs(n).pow(vec3(4)).toVar(); w3.divAssign(w3.x.add(w3.y).add(w3.z));
        // (seen from three sides at once: along one unrolled face the stains would stretch over its shoulders)
        const all = (m: number, o: number): N => texture(noiseTexture(), p.zy.div(m).add(o)).mul(w3.x).add(texture(noiseTexture(), p.xz.div(m).add(o + 0.31)).mul(w3.y)).add(texture(noiseTexture(), p.xy.div(m).add(o + 0.67)).mul(w3.z));
        const close = smoothstep(0.05, 0.010, px).toVar(), touch = smoothstep(0.012, 0.003, px).toVar(), some = smoothstep(0.2, 0.05, px).toVar();
        const big = all(19.3, 0.11).toVar(), mid = all(6.1, 0.43).toVar(), small = all(1.43, 0.77).toVar(), grain_ = all(0.31, 0.29).toVar(), up = smoothstep(0.1, 0.9, n.y).toVar();
        const wind = clamp(n.x.mul(-0.75).add(n.z.mul(0.45)).mul(0.5).add(0.5), 0, 1).toVar(); // rain comes out of the south-west there
        const stone_ = vec3(tone).mul(vec3(0.80, 0.80, 0.82)).mul(big.r.sub(0.5).mul(0.62).add(1)).mul(mid.g.sub(0.5).mul(0.40).mul(some).add(1)).mul(small.b.sub(0.5).mul(0.30).mul(some).add(1)).toVar();
        stone_.assign(mix(stone_, stone_.mul(vec3(1.05, 0.93, 0.74)), smoothstep(0.52, 0.72, big.b.mul(0.6).add(mid.a.mul(0.4))).mul(0.30))); // iron in it
        // runnels and the foot are dark with algae
        const runs = texture(noiseTexture(), vec2(u.div(4.3), v.div(41))).b.mul(0.6).add(mid.r.mul(0.4)).toVar(), wet = max(smoothstep(0.42, 0.76, runs).mul(0.44), smoothstep(0.5, 0.0, tall.add(mid.b.sub(0.5).mul(0.6))).mul(0.40)).mul(oneMinus(up.mul(0.6))).toVar();
        stone_.assign(mix(stone_, stone_.mul(vec3(0.42, 0.43, 0.42)), wet));
        // lichens, in specks that join, so that no patch has a line round it
        const ragged = small.r.sub(0.5).mul(0.42).mul(some).add(grain_.g.sub(0.5).mul(0.50).mul(close)).toVar();
        const pale = smoothstep(0.34, 0.78, mid.r.mul(0.45).add(small.a.mul(0.25)).add(big.g.mul(0.30)).add(up.mul(0.07)).add(ragged)).mul(oneMinus(wet.mul(0.7))).toVar();
        stone_.assign(mix(stone_, vec3(0.41, 0.41, 0.395).mul(small.g.sub(0.5).mul(0.3).add(1)), pale.mul(0.24)));
        const sage = smoothstep(0.46, 0.76, mid.b.mul(0.6).add(big.r.mul(0.4)).add(wind.mul(0.08)).add(ragged)).mul(smoothstep(0.3, 1.6, tall)).toVar();
        stone_.assign(mix(stone_, vec3(0.235, 0.265, 0.155).mul(small.b.sub(0.5).mul(0.5).add(1)), sage.mul(0.20)));
        // the crowns wear a dark one, that thins out downward
        stone_.assign(mix(stone_, stone_.mul(vec3(0.46, 0.47, 0.46)), max(up, smoothstep(0.62, 0.80, mid.g.mul(0.6).add(big.b.mul(0.4)))).mul(smoothstep(0.30, 0.62, small.r.mul(0.6).add(mid.b.mul(0.4)).add(ragged.mul(0.5)))).mul(0.26)));
        const gold = smoothstep(0.66, 0.74, mid.a.mul(0.5).add(small.a.mul(0.5)).add(up.mul(0.05))).mul(some).toVar();
        stone_.assign(mix(stone_, vec3(0.42, 0.27, 0.06), gold.mul(0.32)));
        const pit = smoothstep(0.27, 0.07, all(5.3, 0.53).b).mul(smoothstep(0.45, 0.70, big.g)).mul(close).toVar(), pock = smoothstep(0.24, 0.10, grain_.r).mul(touch).toVar();
        stone_.mulAssign(oneMinus(pit.mul(0.40))).mulAssign(oneMinus(pock.mul(0.35))).mulAssign(grain_.b.sub(0.5).mul(0.35).mul(touch).add(1));
        col.assign(stone_);
        tilt.assign(vec2(mid.r.sub(0.5), mid.b.sub(0.5)).mul(0.9).mul(some).add(vec2(small.r.sub(0.5), small.b.sub(0.5)).mul(0.95).mul(close)).add(vec2(grain_.r.sub(0.5), grain_.b.sub(0.5)).mul(0.6).mul(touch)));
        ao.assign(oneMinus(pit.mul(0.45)).mul(mix(float(1), smoothstep(-0.2, 0.7, tall).mul(0.35).add(0.65), oneMinus(up))));
        rough.assign(0.95);
      });
      // Marble cut for one building and set dry, stone by stone (hellas.py): `foot` tells which stone and how far up it. White when it was cut, the iron in it has turned it to honey where
      // rain runs, and city air has blackened it where none does; the stones of our own restorers are still white. It weathers along its grain, in fine cracks and lost flakes
      If(pent.greaterThan(0.5), () => {
        const told = foot.negate().sub(1.05e4).toVar(), stone = floor(told).toVar(), rise = fract(told).toVar(), wall = step(2.5, size).toVar(), tall = size.sub(wall.mul(2.5)).toVar(), upright = oneMinus(flat).toVar(), y = select(flat.greaterThan(0.5), p.z, p.y).toVar();
        const close = smoothstep(0.05, 0.010, px).toVar(), touch = smoothstep(0.012, 0.003, px).toVar(), some = smoothstep(0.16, 0.04, px).toVar();
        // a wall tells only its courses, and a floor nothing: the joints between their blocks are drawn
        const long = mix(tall.mul(2.4), float(1.22), flat).toVar(), lane = select(flat.greaterThan(0.5), floor(y.div(1.22)), stone).toVar(), across = u.div(long).add(lane.mul(0.5)).add(h1(lane.mul(0.71)).mul(0.14)).toVar(), nth = floor(across.add(0.5)).toVar();
        const which = h2(stone.mul(0.713).add(0.17), wall.mul(nth.mul(0.377).add(lane.mul(0.591)))).toVar(), which2 = h1(which.mul(71.3).add(0.19)).toVar();
        const ex = mix(float(9), abs(across.sub(nth)).sub(0.5).negate().mul(long), wall).toVar(), ey = select(flat.greaterThan(0.5), mix(float(9), min(fract(y.div(1.22)), oneMinus(fract(y.div(1.22)))).mul(1.22), wall), min(rise, oneMinus(rise)).mul(tall)).toVar();
        const field = texture(noiseTexture(), vec2(u.div(7.3), y.div(11.9)).add(which.mul(0.6))).toVar(), run_ = texture(noiseTexture(), vec2(u.div(1.13), y.div(9.7)).add(vec2(which2.mul(0.31), 0.2))).toVar(), rag = texture(noiseTexture(), vec2(u.mul(0.8).add(y.mul(0.6)), y.mul(0.8).sub(u.mul(0.6))).div(2.3).add(vec2(which, which2).mul(5))).toVar(), grit = texture(noiseTexture(), vec2(u, y).div(0.19).add(vec2(which2, which).mul(7))).toVar();
        const fresh = smoothstep(0.55, 0.66, tone.b).toVar(), aged = oneMinus(fresh.mul(0.85)).toVar();
        const marble = vec3(tone).toVar();
        // honey on the faces, in clouds and in runs; no two stones alike
        const honey = smoothstep(0.30, 0.72, field.r.mul(0.55).add(run_.g.mul(0.45)).add(which.sub(0.5).mul(0.22))).mul(aged).toVar();
        marble.mulAssign(mix(vec3(1.06, 1.08, 1.13), vec3(0.98, 0.87, 0.70), honey.mul(0.62))).mulAssign(which2.sub(0.5).mul(0.13).add(1));
        // black where rain never comes: under what hangs over, and in runs down from it
        const lee = smoothstep(0.05, 0.75, n.y.negate()).toVar(), soot = max(lee.mul(smoothstep(0.30, 0.62, field.g)).mul(0.75), smoothstep(0.56, 0.80, run_.r.mul(0.6).add(field.b.mul(0.4))).mul(upright).mul(0.55)).mul(aged).mul(rag.g.sub(0.5).mul(some).mul(0.9).add(1)).clamp(0, 1).toVar();
        marble.assign(mix(marble, marble.mul(vec3(0.42, 0.41, 0.40)), soot));
        // level tops hold dust and grey lichen
        const top = smoothstep(0.5, 0.9, n.y).toVar();
        marble.assign(mix(marble, marble.mul(vec3(0.80, 0.79, 0.77)), top.mul(smoothstep(0.35, 0.65, field.a).mul(0.6).add(0.25)).mul(oneMinus(fresh.mul(0.5)))));
        // the grain: thin gray lines a little off the upright, flakes gone between them, and sugar where the skin is lost
        const grain = texture(noiseTexture(), vec2(u.add(y.mul(0.13)).div(0.41).add(which.mul(3)), y.div(4.9))).toVar(), crack = smoothstep(0.030, 0.004, abs(grain.r.sub(0.5))).mul(smoothstep(0.45, 0.70, field.a)).mul(close).toVar();
        const lost = smoothstep(0.60, 0.68, rag.r.mul(0.7).add(grain.b.mul(0.3))).mul(aged).mul(some).toVar();
        marble.mulAssign(oneMinus(crack.mul(0.30))).mulAssign(grain.g.sub(0.5).mul(0.20).mul(close).add(1));
        marble.assign(mix(marble, marble.mul(vec3(1.10, 1.13, 1.18)), lost.mul(0.5)));
        marble.mulAssign(rag.b.sub(0.5).mul(0.22).mul(some).add(1)).mulAssign(grit.r.sub(0.5).mul(0.22).mul(touch).add(1)).mulAssign(oneMinus(smoothstep(0.66, 0.84, grit.g).mul(0.30).mul(touch).mul(aged)));
        tilt.assign(vec2(rag.r.sub(0.5), rag.b.sub(0.5)).mul(0.20).mul(some) /* (sawn flat: and with a tile smaller than a block the same dent came back five times on each) */.add(vec2(grit.b.sub(0.5), grit.r.sub(0.5)).mul(0.34).mul(touch)).mul(aged.mul(0.8).add(0.2)));
        // joints ground so true that only their chipped edges show
        const edge_ = min(ex, ey).toVar(), nick = rag.g.sub(0.52).max(0).mul(0.10).toVar(), joint_ = line(edge_.sub(nick).max(0), 0.0035, px).mul(smoothstep(0.10, 0.015, px)).mul(some).toVar();
        marble.mulAssign(oneMinus(joint_.mul(0.50)));
        col.assign(marble);
        ao.assign(oneMinus(lee.mul(0.18)).mul(oneMinus(joint_.mul(0.3))));
        rough.assign(mix(float(0.86), float(0.70), fresh));
      });
      If(stuff.equal(LICHEN).and(old.lessThan(0.5)).and(heap.lessThan(0.5)).and(pent.lessThan(0.5)).and(stood.lessThan(0.5)), () => { // centuries of rain and heat: a black crust on all that faces the sky, down from every ledge in tongues, and pale rings of lichen on it; what hangs over stays bare
        const field = texture(noiseTexture(), vec2(u.div(13), v.div(8.3))).r, tongue = texture(noiseTexture(), vec2(u.div(1.9), v.div(17))).b, rag = texture(noiseTexture(), vec2(u.mul(0.8).add(v.mul(0.6)).div(4.7), v.mul(0.8).sub(u.mul(0.6)).div(3.1))).r.mul(0.6).add(texture(noiseTexture(), vec2(u.div(1.7), v.div(1.1))).b.mul(0.4)).toVar(), course = h1(row.mul(0.417).add(0.63));
        const tiny = texture(noiseTexture(), vec2(u, v).div(0.37)).r, dust = texture(noiseTexture(), vec2(v, u).div(0.083).add(0.4)).b, close = smoothstep(0.03, 0.006, px).toVar(), touch = smoothstep(0.006, 0.0015, px).toVar();
        // it grows in specks that run together, so its rim is a scatter of dots and nowhere a line
        const fair = smoothstep(0.34, 0.46, tone.dot(vec3(0.21, 0.72, 0.07))).toVar();
        const lava = step(foot, -1.01e4).mul(step(-1.03e4, foot)).toVar(); // Java's temples (chandi.py): gray lava stone full of pores, block by block its own gray, here and there a tan one, darkened by rain all over and not in patches
        If(lava.greaterThan(0.5), () => {
          const g = tone.dot(vec3(0.33)).toVar();
          col.assign(mix(col, vec3(g).mul(vec3(1.02, 1.0, 0.96)), 0.35)).mulAssign(id.sub(0.5).mul(0.62).mul(seen).add(1));
          col.assign(mix(col, vec3(g).mul(vec3(1.62, 1.36, 0.98)), smoothstep(0.84, 0.90, id2).mul(seen).mul(0.62)));
          const pore = smoothstep(0.58, 0.72, texture(noiseTexture(), vec2(u.mul(0.8).add(v.mul(0.6)), v.mul(0.8).sub(u.mul(0.6))).div(0.31)).g.mul(0.5).add(texture(noiseTexture(), vec2(v.mul(0.94).sub(u.mul(0.34)), u.mul(0.94).add(v.mul(0.34))).div(0.197).add(0.7)).r.mul(0.5))).mul(touch).toVar(); // (from further off so small a tile shows as a lattice)
          col.mulAssign(oneMinus(pore.mul(0.55)));
        });
        const crust = smoothstep(0.34, 0.68, field.mul(0.42).add(tongue.mul(0.30)).add(rag.mul(0.28)).add(course.sub(0.5).mul(0.10)).add(n.y.mul(0.22)).add(tiny.sub(0.5).mul(close).mul(0.42)).add(dust.sub(0.5).mul(touch).mul(0.40))).toVar();
        col.assign(mix(col, col.mul(vec3(0.25, 0.25, 0.26)).add(vec3(0.006)), crust.mul(mix(mix(float(0.84), float(0.34), fair), float(0.46), lava))));  // (pale travertine in a drier town goes grey at the most)
        const ring = texture(noiseTexture(), vec2(u.mul(0.6).sub(v.mul(0.8)), v.mul(0.6).add(u.mul(0.8))).div(2.3).add(0.31)).b.mul(0.55).add(field.mul(0.45)), spot = smoothstep(0.56, 0.78, ring.mul(0.5).add(tiny.mul(0.32)).add(dust.mul(0.18))).mul(close.mul(0.7).add(0.15)).toVar();
        col.assign(mix(col, vec3(0.34, 0.35, 0.30), spot.mul(crust.mul(0.45).add(0.12)).mul(fair.mul(-0.75).add(1)).mul(oneMinus(lava.mul(0.72)))));  // (and has next to no lichen)
        tilt.addAssign(vec2(tiny.sub(0.5), dust.sub(0.5)).mul(0.40).mul(close));
        rough.assign(0.95);
      });
    }).ElseIf(stuff.equal(CONCRETE), () => { // ------------------------------------------ poured between boards, in lifts
      const lift = off(v, 2.4), seamU = off(u, 3.6), board = off(v, 0.15), sB = smoothstep(0.09, 0.02, px), s1 = smoothstep(0.7, 0.1, px);
      const id = h2(floor(u.div(3.6).add(0.5)), floor(v.div(2.4).add(0.5)));
      const seam = max(line(lift, 0.012, px), line(seamU, 0.008, px).mul(0.7)).mul(s1);
      col.mulAssign(id.sub(0.5).mul(0.14).mul(s1).add(1)).mulAssign(oneMinus(seam.mul(0.38))).mulAssign(oneMinus(line(board, 0.004, px).mul(sB).mul(0.2)));
      const wash = smoothstep(0.42, 0.85, run).mul(0.24), dark = smoothstep(0.45, 0.85, cloud.mul(0.5).add(blot.mul(0.5))).mul(0.26);
      col.mulAssign(oneMinus(wash)).mulAssign(oneMinus(dark));
      const f = sampleLayer(L, vec2(u, v).div(1.3), int(14)), g = smoothstep(0.05, 0.01, px);
      col.mulAssign(mix(vec3(1), f.tint, g.mul(0.6)));
      tilt.assign(f.relief.xy.mul(g).mul(0.35));
      rough.assign(0.92);
    }).ElseIf(stuff.equal(PLATE), () => { // ---------------------------------------------- plates of steel, riveted along their seams
      const U = 1.07, V = 3.3, r = 0.016, su = off(u, U).toVar(), sv = off(v, V).toVar();
      const idp = h2(floor(u.div(U)), floor(v.div(V)));
      // brushed on in coats, some patches later than others; what dirt there is starts under a joint and runs down with the rain
      const shine = float(0).toVar();
      const down = select(sv.lessThan(0), sv.negate(), float(V).sub(sv)).toVar(), below = floor(v.div(V).add(0.5)).add(step(0, sv)).toVar(), upright = oneMinus(flat).toVar();
      const sway = texture(noiseTexture(), vec2(v.div(2.3), below.mul(0.61))).g.sub(0.5).mul(0.05), fine = texture(noiseTexture(), vec2(u.add(sway).div(1.9), below.mul(0.37).add(v.div(17)))).b.mul(0.62).add(texture(noiseTexture(), vec2(u.add(sway).div(0.57), below.mul(0.73).add(v.div(11)))).r.mul(0.38)).toVar();
      const some = smoothstep(0.50, 0.68, texture(noiseTexture(), vec2(u.div(5.3), below.mul(0.29))).r).toVar(), drip = smoothstep(0.52, 0.78, fine).mul(down.mul(-2.1).exp()).mul(smoothstep(0.0, 0.10, down)).mul(some.mul(0.75).add(0.15)).mul(upright).mul(smoothstep(0.09, 0.02, px)).toVar(); // soft runs from under a joint, here more and there fewer
      const lap = smoothstep(0.0, 0.02, su).mul(su.mul(-14).exp()).mul(smoothstep(0.45, 0.75, cloud)).toVar(); // and gathers along the edge of a lapped plate
      const coat = smoothstep(0.60, 0.64, texture(noiseTexture(), vec2(u.div(3.1).add(0.2), v.div(4.3))).r).toVar();
      // rain draws the chalk of old paint down in upright runs, broad ones that show from a mile off and narrow ones on them; they begin and end at seams
      const strip = floor(v.div(V * 3)).toVar(), wideRun = texture(noiseTexture(), vec2(u.div(29).add(strip.mul(0.37)), v.div(211))).b.sub(0.5), midRun = texture(noiseTexture(), vec2(u.div(9.7).add(below.mul(0.61)), v.div(83))).b.sub(0.5), runs = wideRun.mul(0.9).add(midRun.mul(1.1)).mul(upright).toVar();
      const patch = h2(floor(u.div(U)).add(0.31), floor(v.div(V)).add(0.77)).toVar(), pu = abs(fract(u.div(U)).sub(h1(patch.mul(41)).mul(0.5).add(0.25))).toVar(), pv = abs(fract(v.div(V)).sub(h1(patch.mul(67)).mul(0.6).add(0.2))).toVar(), torn = texture(noiseTexture(), vec2(u.div(0.9), v.div(1.7))).g.sub(0.5).mul(0.10).toVar();
      const mended = step(0.80, patch).mul(smoothstep(0.015, 0.0, max(pu.add(torn).sub(h1(patch.mul(23)).mul(0.22).add(0.14)), pv.add(torn.mul(0.5)).sub(h1(patch.mul(31)).mul(0.14).add(0.08))))).toVar(); // here and there a fresh coat, brushed on in a patch with edges
      const by = smoothstep(0.03, 0.006, px).toVar(); // from afar the coats run together: a tower a hundred metres off is nearly one red
      const close = smoothstep(0.014, 0.003, px).toVar(); // within reach it is a hard coat with the sky in it, and no cloud
      col.mulAssign(runs.mul(by.mul(0.28).add(0.12)).mul(oneMinus(close.mul(0.85))).add(1)).mulAssign(oneMinus(close.mul(0.18)));
      col.assign(mix(col, col.mul(select(h1(patch.mul(83)).greaterThan(0.5), vec3(0.84, 0.80, 0.80), vec3(1.10, 1.16, 1.12))), mended.mul(by).mul(0.42)));
      col.mulAssign(cloud.mul(0.05).add(0.975)).mulAssign(idp.sub(0.5).mul(0.07).mul(smoothstep(0.03, 0.01, px)).add(1)).mulAssign(mix(vec3(1), mix(vec3(0.97), vec3(1.05, 1.10, 1.08), coat), oneMinus(close.mul(0.75)).mul(by.mul(0.7).add(0.3))));
      col.assign(mix(col, col.mul(vec3(0.55, 0.45, 0.42)).add(vec3(0.006, 0.004, 0.003)), drip.mul(0.80).add(lap.mul(0.35)).clamp(0, 0.8)));
      col.assign(mix(col, vec3(0.105, 0.042, 0.022), smoothstep(0.54, 0.68, fine).mul(down.mul(-7).exp()).mul(0.5).mul(some).mul(upright)));
      // steel left to itself: rust starts at seams and rivets, lifts the paint in flakes with edges, and runs down
      const rusty = step(0.5, size).toVar();
      If(rusty.greaterThan(0.5), () => {
        const flake = texture(noiseTexture(), vec2(u, v).div(1.31)).g.mul(0.6).add(texture(noiseTexture(), vec2(u, v).div(0.67)).b.mul(0.4)).toVar(), old = texture(noiseTexture(), vec2(u, v).div(9.7)).r.sub(0.5).mul(0.24), seamed = max(max(smoothstep(0.10, 0.0, abs(su)), smoothstep(0.10, 0.0, abs(sv))).mul(0.26), flat.mul(0.06)).add(old).toVar(), f = flake.add(seamed).toVar();
        const gone = smoothstep(1.0, 1.04, f), stain = smoothstep(0.70, 0.86, fine).mul(down.mul(-2.6).exp()).mul(upright).mul(0.45);
        col.assign(mix(mix(col, col.mul(vec3(0.86, 0.62, 0.45)), max(stain, smoothstep(0.86, 1.02, f).mul(0.5))), mix(vec3(0.135, 0.054, 0.024), vec3(0.060, 0.026, 0.016), smoothstep(1.04, 1.18, f)), gone.mul(0.88)));
      });
      // seams, which far off are next to nothing: what shows then is how the plates are folded
      const seam = max(line(su, 0.0025, px), line(sv, 0.003, px)).toVar(); // painted over: a crease and no gap
      col.mulAssign(oneMinus(seam.mul(mix(float(0.30), float(0.08), smoothstep(0.012, 0.05, px))))).mulAssign(oneMinus(max(line(su, 0.08, px), line(sv, 0.085, px)).mul(smoothstep(0.012, 0.03, px)).mul(smoothstep(0.14, 0.06, px)).mul(0.06))); // where heads are too small to draw, the band they make
      col.mulAssign(oneMinus(line(sv, 0.05, px).mul(smoothstep(0.03, 0.08, px)).mul(smoothstep(0.9, 0.3, px)).mul(upright).mul(0.15)));  // and of the level ones a faint line stays, as on photographs
      If(px.lessThan(0.034), () => {
        const rv = off(v, 0.1).toVar(), ru = off(u, 0.1).toVar(), a = rivet(abs(su).sub(0.042), rv, r, px), b = rivet(ru, abs(sv).sub(0.044), r, px); // close even rows either side of a seam, and nowhere else
        const ka = step(0.105, abs(off(v.sub(rv), V))), kb = step(0.09, abs(off(u.sub(ru), U))); // neither row runs on through the other's: by where a head's middle is, so that none is cut in two
        tilt.assign(a.tilt.mul(vec2(select(su.greaterThan(0), float(1), float(-1)), 1)).mul(ka).add(b.tilt.mul(vec2(1, select(sv.greaterThan(0), float(1), float(-1)))).mul(kb)));
        ao.mulAssign(oneMinus(max(a.shade.mul(ka), b.shade.mul(kb)).mul(0.45)));
        const heads = max(a.on.mul(ka), b.on.mul(kb)).toVar(), up = a.tilt.y.mul(ka).add(b.tilt.y.mul(kb)); // smooth and glossy, they gather the sky from all round
        col.mulAssign(up.mul(0.42).add(heads.mul(0.08)).add(1)); shine.assign(heads);
      });
      // thin plate buckles a little between its rivets, and a brush leaves its marks
      const lean = idp.sub(0.5).mul(2), bow = vec2(sin(su.mul(Math.PI * 2 / U)).mul(lean), sin(sv.mul(Math.PI * 2 / V * 2).add(idp.mul(6))).mul(0.7)).mul(0.030), dent = texture(noiseTexture(), vec2(u, v).div(3.1)).rg.sub(0.5).mul(mix(float(0.075), float(0.045), close)).mul(by.mul(0.85).add(0.15));
      const brush = texture(noiseTexture(), vec2(u.div(0.83), v.div(3.7))).b.sub(0.5).mul(smoothstep(0.012, 0.002, px));
      tilt.addAssign(bow.add(dent)).addAssign(vec2(brush.mul(0.05), 0));
      col.mulAssign(brush.mul(0.13).add(texture(noiseTexture(), vec2(u.div(2.7).add(0.4), v.div(3.9))).r.sub(0.5).mul(0.15)).mul(close).add(1)); // laid on by hand, thicker here than there
      col.assign(mix(col, col.add(vec3(0.06, 0.055, 0.05)), smoothstep(0.55, 0.8, fine).mul(down.mul(-5).exp()).mul(smoothstep(0.02, 0.07, down)).mul(upright).mul(close).mul(0.7))); // salt dries under a ledge
      // one plate laps over the next: its edge stands out by its thickness, and the paint has run thick into the corner under it
      const edgeU = smoothstep(0.010, 0.001, abs(su.sub(0.003))).mul(smoothstep(0.02, 0.004, px)).toVar(), edgeV = smoothstep(0.010, 0.001, abs(sv.add(0.003))).mul(smoothstep(0.02, 0.004, px)).toVar();
      tilt.addAssign(vec2(edgeU.mul(0.55), edgeV.mul(-0.55)));
      ao.mulAssign(oneMinus(smoothstep(0.025, 0.0, su).mul(step(0, su)).mul(0.14).add(smoothstep(0.025, 0.0, sv.negate()).mul(step(sv, 0)).mul(0.18)).mul(smoothstep(0.03, 0.006, px))));
      const thick = texture(noiseTexture(), vec2(u, v).div(0.61)).rg.sub(0.5).mul(0.03).add(vec2(texture(noiseTexture(), vec2(u.div(0.93), v.div(1.31))).b, texture(noiseTexture(), vec2(v.div(1.13), u.div(0.87))).b).sub(0.5).mul(0.025)).mul(smoothstep(0.012, 0.002, px)).toVar(); // ninety years of coats
      ao.mulAssign(oneMinus(smoothstep(0.10, -0.15, dot(n, sky.sunDir)).mul(close).mul(upright).mul(0.55))); // a face within reach that the sun never finds lies in a fold, and sees little of the sky
      tilt.addAssign(thick); col.mulAssign(thick.x.mul(0.5).add(1));
      col.mulAssign(brush.mul(0.04).add(1));
      rough.assign(mix(mix(float(0.44), float(0.68), cloud), mix(float(0.28), float(0.46), blot), close).add(drip.mul(0.2)).sub(shine.mul(mix(float(0.16), float(0.06), close))));
      If(px.lessThan(0.008), () => { // knocked off here and there, mostly along the edges: brown primer, and a rim of the coat before
        const hit = texture(noiseTexture(), vec2(u, v).div(0.79)).g.mul(0.55).add(texture(noiseTexture(), vec2(v, u).div(0.61)).b.mul(0.45)).add(max(abs(su).mul(-30).exp(), abs(sv).mul(-30).exp()).mul(0.20)).add(shine.mul(0.09)).sub(0.012).toVar(), g = smoothstep(0.008, 0.003, px);
        const rim = smoothstep(0.985, 0.995, hit).mul(g), bare = smoothstep(1.015, 1.025, hit).mul(g).toVar();
        col.assign(mix(mix(col, col.mul(vec3(1.25, 1.5, 1.4)), rim.mul(0.7)), vec3(0.070, 0.030, 0.022), bare)); rough.assign(mix(rough, float(0.8), bare));
      });
    }).ElseIf(stuff.equal(SLATE), () => {
      const row = floor(v.div(0.19)), x = u.div(0.27).add(mod(row, 2).mul(0.5)), id = h2(floor(x), row), s1 = smoothstep(0.2, 0.03, px), low = fract(v.div(0.19));
      col.mulAssign(id.sub(0.5).mul(0.5).mul(s1).add(1)).mulAssign(oneMinus(max(line(off(x.sub(0.5), 1).mul(0.27), 0.004, px), smoothstep(0.16, 0.0, low)).mul(s1).mul(0.5)));
      col.assign(mix(col, vec3(0.085, 0.095, 0.05), smoothstep(0.52, 0.86, run.mul(0.35).add(blot.mul(0.25)).add(texture(noiseTexture(), vec2(u, v).div(31)).g.mul(0.4))).mul(0.45))); // moss where the wet runs, on some stretches and not on others (one spot every three metres made the Louvre's domes dotted)
      tilt.assign(vec2(id.sub(0.5).mul(0.1), id.mul(0.1)).mul(s1));
      rough.assign(0.68);
    }).ElseIf(stuff.equal(PANE), () => { // leaded glass: small panes that each lean their own way
      const wide = select(size.greaterThan(0.1), size, float(0.17)).toVar(), high = select(size.greaterThan(0.1), float(9), float(0.21)).toVar(), bar = select(size.greaterThan(0.1), float(0.03), float(0.007)); // or plain sheets, `size` wide
      const id = h2(floor(u.div(wide).add(0.5)), floor(v.div(high).add(0.5))), s1 = smoothstep(wide.mul(0.6), wide.mul(0.12), px), lead = max(line(off(u, wide), bar, px), line(off(v, high), bar, px)).mul(s1);
      const lot1 = h1(id.mul(83)).toVar(); col.assign(mix(mix(vec3(0.035, 0.042, 0.048), vec3(0.080, 0.087, 0.088), smoothstep(0.62, 1.0, h1(id.mul(29))).mul(0.4)).mul(h1(id.mul(61)).mul(0.10).add(0.95).mul(h2(floor(u.div(2.6)), floor(v.div(3.1))).mul(0.7).add(0.6))), vec3(0.085), lead));
      // iron bars hold the lead up, and each sheet between them is dirty in its own way (facade.ts, leaded, says why)
      const small4 = select(size.greaterThan(0.1), float(0), float(1)), bar4 = line(off(v, float(0.76)), float(0.026), px).mul(small4), sheet4 = h2(floor(u.div(0.6)), floor(v.div(0.76).add(0.5)));
      col.mulAssign(mix(vec3(1), mix(vec3(0.84, 0.97, 1.12), vec3(1.12, 1.02, 0.82), h1(sheet4.mul(41))).mul(sheet4.mul(0.8).add(0.6)), small4)).mulAssign(oneMinus(bar4.mul(0.6)));
      tilt.assign(vec2(id.sub(0.5), h1(id.mul(37)).sub(0.5)).mul(select(size.greaterThan(0.1), float(0.012), float(0.016))).mul(s1));
      // it lies deep in its frame, before a dark room: most panes give back the stone across from them or the river, and only one here and there, leaning just so, the bright sky
      ao.assign(mix(float(0.36), float(0.44), smoothstep(0.35, 1.0, lot1).mul(s1)).mul(texture(noiseTexture(), vec2(u.div(3.1), v.div(4.7))).g.mul(0.6).add(0.6)));
      rough.assign(mix(float(0.09), float(0.6), lead)); metal.assign(oneMinus(lead).mul(lot1.mul(0.05).add(0.03))); col.assign(mix(col, vec3(0.75), metal));
    }).ElseIf(stuff.equal(PLASTER), () => { // a painted wall: next to flat, a little uneven, dirty where the rain runs
      col.mulAssign(cloud.sub(0.5).mul(0.10).add(1)).mulAssign(oneMinus(smoothstep(0.5, 0.9, run).mul(0.16))).mulAssign(oneMinus(smoothstep(0.6, 0.9, blot).mul(0.08)));
      const f = sampleLayer(L, vec2(u, v).div(0.9), int(14)), g = smoothstep(0.03, 0.005, px);
      tilt.assign(f.relief.xy.mul(g).mul(0.18)); col.mulAssign(mix(vec3(1), f.tint, g.mul(0.25)));
      rough.assign(0.86);
      // blue-green like this is no paint: it is copper that has stood in the rain for a century. Sheets a man could carry, riveted edge over edge, each beaten
      // and tanned a little otherwise; washed pale where the sky falls on it, brown-black still in the lee of every fold, and streaked from the one to the other
      const verd = step(tone.r.mul(1.55), tone.g).mul(step(tone.r.mul(1.3), tone.b)).mul(step(0.06, tone.g)).toVar();
      If(verd.greaterThan(0.5), () => {
        const tall5 = 1.32, wide5 = 1.74, wave5 = blot.sub(0.5).mul(0.05), r5 = p.y.add(wave5).div(tall5).toVar(), row5 = floor(r5).toVar(), c5 = u.add(wave5).div(wide5).add(h1(row5.mul(0.37).add(0.11)).mul(3)).toVar(), own5 = h2(floor(c5), row5).toVar();
        const ey5 = float(0.5).sub(abs(fract(r5).sub(0.5))).mul(tall5), ex5 = float(0.5).sub(abs(fract(c5).sub(0.5))).mul(wide5), edge5 = min(ex5, ey5).toVar(), seen5 = smoothstep(0.35, 0.05, px).toVar();
        const lap5 = smoothstep(max(px, 0.011).mul(1.5), 0.0, min(ey5, ex5.add(0.006))).mul(min(float(0.022).div(max(px, 0.022)), 1)).toVar(), nail5 = smoothstep(0.014, 0.008, vec2(edge5.sub(0.035), abs(fract(select(ex5.lessThan(ey5), p.y, u).div(0.11)).sub(0.5)).mul(0.11)).length()).mul(smoothstep(0.012, 0.004, px)).toVar();
        const fall5 = texture(noiseTexture(), vec2(u.div(1.15).add(0.3), p.y.div(23))).rg.toVar(), thin5 = texture(noiseTexture(), vec2(u.div(0.31), p.y.div(9)).add(0.7)).b.toVar(), lee5 = smoothstep(0.25, -0.35, n.y).toVar();
        const dark5 = smoothstep(0.50, 0.86, fall5.r.mul(0.55).add(thin5.mul(0.25)).add(lee5.mul(0.30))).toVar(), pale5 = smoothstep(0.05, 0.65, n.y.add(fall5.g.sub(0.5).mul(0.5))).toVar();
        col.mulAssign(own5.sub(0.5).mul(0.16).mul(seen5).add(1)).mulAssign(mix(vec3(1), mix(vec3(0.94, 1.0, 1.04), vec3(1.06, 1.0, 0.93), h1(own5.mul(31))), seen5));
        col.assign(mix(col, tone.g.mul(vec3(0.36, 0.41, 0.345)), dark5.mul(0.62)));
        col.assign(mix(col, tone.g.mul(vec3(0.80, 1.07, 0.94)), pale5.mul(0.45)));
        col.mulAssign(oneMinus(lap5.mul(0.30))).mulAssign(oneMinus(nail5.mul(0.25)));
        tilt.assign(tilt.mul(0.5).add(vec2(own5.sub(0.5), h1(own5.mul(57)).sub(0.5)).mul(0.07).mul(seen5)).add(vec2(blot.sub(0.5), cloud.sub(0.5)).mul(0.16).mul(smoothstep(0.2, 0.03, px))));
        rough.assign(mix(float(0.66), float(0.84), dark5));
      });
    }).ElseIf(stuff.equal(SOIL), () => { // dug earth, or bark on it: crumbs and lumps with dark between them, and paler where it has dried
      const g = smoothstep(0.05, 0.008, px), big = sampleLayer(L, vec2(u, v).div(1.7), int(10)), fine = sampleLayer(L, vec2(v, u).div(0.61).add(0.31), int(3));
      col.mulAssign(blot.sub(0.5).mul(0.35).add(1)).mulAssign(mix(vec3(1), big.tint.mul(fine.tint), g.mul(0.85)));
      tilt.assign(big.relief.xy.add(fine.relief.xy).mul(g).mul(0.7)); ao.assign(mix(float(1), big.relief.z.add(fine.relief.z).mul(0.5).add(0.45).clamp(0, 1), g.mul(0.6)));
      rough.assign(0.97);
    }).ElseIf(stuff.equal(PRECAST), () => { // smooth panels, half as tall as they are wide, hung edge to edge: `size` is how wide
      const wide = max(size, 0.3).toVar(), tall = wide.mul(0.5).toVar(), s1 = smoothstep(wide.mul(0.6), wide.mul(0.12), px).toVar(), seam = max(line(off(u, wide), 0.012, px), line(off(v, tall), 0.012, px)).mul(s1).toVar();
      const id = h2(floor(u.div(wide).add(0.5)), floor(v.div(tall).add(0.5))).toVar(), f = sampleLayer(L, vec2(u, v).div(1.3).add(id.mul(7)), int(14)), g = smoothstep(0.03, 0.005, px);
      col.mulAssign(id.sub(0.5).mul(0.10).mul(s1).add(1)).mulAssign(cloud.sub(0.5).mul(0.10).add(1)).mulAssign(oneMinus(seam.mul(0.42))).mulAssign(oneMinus(smoothstep(0.55, 0.95, run).mul(0.13)));
      col.mulAssign(mix(vec3(1), f.tint, g.mul(0.35))); tilt.assign(f.relief.xy.mul(g).mul(0.12)); rough.assign(0.82);
    }).ElseIf(stuff.equal(TILE), () => { // rows of half round tiles, running down the slope; `size` from one row to the next
      const each = max(size, 0.08).toVar(), w = max(abs(dFdx(arc)), abs(dFdy(arc))).max(1e-4).toVar(), x = arc.div(each).toVar(), s = fract(x).sub(0.5).mul(2).toVar(), seen = smoothstep(each.mul(0.7), each.mul(0.15), w).toVar();
      const down = p.y.div(each.mul(0.62)).toVar(), row = floor(down), lap = fract(down), id = h2(floor(x), row), rows = smoothstep(each.mul(0.5), each.mul(0.1), px).mul(seen).toVar();
      const slope = vec3(n.z, 0, n.x.negate()).toVar(), bow = smoothstep(0.62, 0.55, abs(s)).toVar(); // over the round of a tile, and the flat channel between two
      col.mulAssign(id.sub(0.5).mul(0.42).mul(rows).add(1)).mulAssign(oneMinus(oneMinus(bow).mul(0.62).mul(seen))).mulAssign(oneMinus(smoothstep(0.14, 0.0, lap).mul(rows).mul(0.55))).mulAssign(cloud.sub(0.5).mul(0.3).add(1)).mulAssign(mix(float(0.8), float(1), seen));
      tilt.assign(vec2(0));
      n.assign(normalize(n.add(normalize(slope.add(vec3(1e-4, 0, 0))).mul(s.div(0.62).mul(0.85).mul(bow).mul(seen)))));
      ao.mulAssign(mix(float(1), mix(float(0.45), float(1), bow), seen));
      rough.assign(mix(float(0.34), float(0.62), smoothstep(0.35, 0.75, blot)));
    }).ElseIf(stuff.equal(GLAZING), () => { // the skin of an office tower: tall sheets of glass between thin bars, a floor to a row, blinds down behind some of them
      const each = max(size, 0.4).toVar(), w = max(abs(dFdx(arc)), abs(dFdy(arc))).max(1e-4).toVar(), wy = max(abs(dFdx(p.y)), abs(dFdy(p.y))).max(1e-4).toVar(), x = arc.div(each).toVar(), storey = 3.8, y = p.y.div(storey).toVar();
      const id = h2(floor(x), floor(y)).toVar(), id2 = h1(id.mul(71.3)).toVar(), s1 = smoothstep(each.mul(0.9), each.mul(0.2), w).toVar(), s2 = smoothstep(storey * 0.9, storey * 0.2, wy).toVar();
      const bars = max(line(off(arc, each), 0.035, w).mul(s1), line(off(p.y, storey), 0.06, wy).mul(s2)).clamp(0, 1).toVar(), slab = mix(float(0.18), smoothstep(0.80, 0.84, fract(y)), s2).toVar();
      const look = normalize(cameraPosition.sub(p)), facing = abs(dot(look, n)).clamp(0, 1), glance = oneMinus(facing).pow(5).toVar();
      // a room has four sheets or so and one hand on its blinds; behind coated glass they are only a shade paler than the room
      const lot = h2(floor(x.div(4).add(h1(floor(y).mul(0.37)).mul(4))).add(17), floor(y)).toVar(), blind = mix(float(0.12), step(0.66, lot).mul(step(fract(y).oneMinus(), h1(lot.mul(53.7)).mul(0.6).add(0.25).add(id.sub(0.5).mul(0.05)))), s1.mul(s2)).toVar();
      // seen square on it gives back a third of the sky and lets one see the floors behind it; along the wall it is a mirror
      // coated glass takes most of the blue out again, or a tower would be bluer than the sky it stands before
      const grey = dot(tone, vec3(0.2126, 0.7152, 0.0722)).toVar();
      col.assign(mix(mix(vec3(grey), tone, 0.35).mul(vec3(0.42, 0.40, 0.36)).mul(id2.mul(0.3).mul(s1).mul(s2).add(0.85)), vec3(1), glance)); metal.assign(mix(float(0.84), float(1), glance));
      const room = max(blind.mul(0.45), slab.mul(0.62)).mul(0.75).mul(oneMinus(glance)).toVar();
      col.assign(mix(col, tone.mul(0.45), room)); metal.assign(metal.mul(oneMinus(room.mul(0.8))));
      rough.assign(mix(float(0.05), float(0.35), room));
      tilt.assign(vec2(id.sub(0.5), id2.sub(0.5)).mul(0.010).mul(s1).mul(s2)); // no two sheets hang quite alike
      col.assign(mix(col, vec3(0.30, 0.32, 0.34), bars.mul(0.8))); metal.assign(mix(metal, float(0.6), bars)); rough.assign(mix(rough, float(0.45), bars));
      glow.assign(lateIn(floor(y), floor(x.div(4).add(h1(floor(y).mul(0.37)).mul(4))), floor(p.x.add(p.z).div(400))).mul(mix(float(0.62), smoothstep(0.92, 0.80, fract(y)).mul(smoothstep(0.02, 0.14, fract(y))), s2)).mul(oneMinus(bars)).mul(oneMinus(glance)).mul(mix(float(1), float(0.55), blind)).mul(mix(float(1), id2.mul(0.6).add(0.55), s1)));
    }).ElseIf(stuff.equal(STOREYS), () => { // a pale skin with a row of windows to every floor, on walls that lean or bend
      const each = max(size, 1).toVar(), w = max(abs(dFdx(arc)), abs(dFdy(arc))).max(1e-4).toVar(), wy = max(abs(dFdx(p.y)), abs(dFdy(p.y))).max(1e-4).toVar(), storey = 3.7;
      const dx = off(arc, each).toVar(), dy = off(p.y, storey).toVar(), id = h2(floor(arc.div(each).add(0.5)), floor(p.y.div(storey).add(0.5))).toVar(), upright = oneMinus(flat).toVar();
      const inX = clamp(each.mul(0.33).sub(abs(dx)).div(w).add(0.5), 0, 1), inY = clamp(float(storey * 0.25).sub(abs(dy)).div(wy).add(0.5), 0, 1), far = smoothstep(each.mul(0.3), each.mul(0.9), max(w, wy)).toVar();
      const pane = mix(inX.mul(inY), float(0.33), far).mul(upright).toVar(), look = normalize(cameraPosition.sub(p)), glance = oneMinus(abs(dot(look, n)).clamp(0, 1)).pow(5).toVar(), blind = step(0.66, id).toVar();
      const joint = max(line(off(arc.add(each.mul(0.5)), each), 0.02, w), line(off(p.y.add(storey * 0.5), storey), 0.02, wy)).mul(oneMinus(far)).toVar();
      col.mulAssign(cloud.sub(0.5).mul(0.12).add(1)).mulAssign(oneMinus(smoothstep(0.5, 0.9, run).mul(0.14))).mulAssign(oneMinus(joint.mul(0.35)));
      const lit = mix(vec3(0.05, 0.06, 0.07), vec3(0.24, 0.23, 0.21), blind.mul(oneMinus(far))).toVar();
      col.assign(mix(col, mix(lit, vec3(0.6), glance), pane));
      metal.assign(pane.mul(glance.mul(0.7).add(0.12))); rough.assign(mix(float(0.85), float(0.12), pane.mul(oneMinus(far))));
      ao.mulAssign(oneMinus(clamp(dy.div(storey * 0.25), 0, 1).mul(inX).mul(inY).mul(0.4).mul(oneMinus(far)))); // the shade under a lintel
      glow.assign(lateIn(floor(p.y.div(storey).add(0.5)), floor(arc.div(each).add(0.5).div(3)), floor(p.x.add(p.z).div(400))).mul(pane).mul(oneMinus(glance)).mul(oneMinus(blind.mul(0.5))));
    }).ElseIf(stuff.greaterThan(FRONTS - 0.5), () => { // windows laid out by hand
      if (table) front({ table, stuff, p, n, T, B, arc, foot, sun: sky.sunDir, flat, cloud, run }, { col, tilt, rough, metal, ao, glow, sunny });
    }).ElseIf(stuff.equal(LIT), () => { // glass or paper with lamps behind it, brighter toward the middle of each piece
      rough.assign(0.28); glow.assign(tone.mul(uniform(0).setGroup(renderGroup).onRenderUpdate(() => ((sky.lamplit.value as number) * 0.6) / sky.exposure)).mul(cloud.mul(0.5).add(0.75)));
    }).ElseIf(stuff.equal(MIRROR), () => { // steel polished until there is no seam to be seen
      metal.assign(1); rough.assign(0.02);
      if (shine) {
        const d = normalize(p.sub(cameraPosition)).toVar(), m = n.mul(select(dot(n, d).greaterThan(0), float(-1), float(1))).toVar();
        glow.assign(shine.read(p, d.sub(m.mul(dot(d, m).mul(2))), vec3(-1)));
      } else glow.assign(vec3(-1));
      const there = step(0, glow.x).toVar(), steel = tone.mul(mix(float(0.78), float(1), oneMinus(abs(dot(normalize(cameraPosition.sub(p)), n))).pow(5))).toVar();
      glow.assign(glow.mul(steel).mul(there)); col.assign(steel.mul(oneMinus(there)));
    }).ElseIf(stuff.equal(STEEL), () => { // sheets of it, brushed
      const sheet = max(size, 0.5).toVar(), su = off(u, sheet).toVar(), sv = off(v, sheet.mul(1.6)).toVar(), id = h2(floor(u.div(sheet).add(0.5)), floor(v.div(sheet.mul(1.6)).add(0.5))).toVar(), g = smoothstep(0.3, 0.06, px).toVar();
      metal.assign(1); rough.assign(float(0.30).add(cloud.mul(0.10)).add(id.mul(0.05))); col.assign(tone.mul(cloud.mul(0.10).add(0.93)).mul(oneMinus(max(line(su, 0.006, px), line(sv, 0.006, px)).mul(g).mul(0.5))));
      tilt.assign(vec2(id.sub(0.5), h1(id.mul(71.3)).sub(0.5)).mul(0.035)); // no two sheets lie quite alike
    }).ElseIf(stuff.equal(GOLD), () => {
      rough.assign(0.38); metal.assign(0.78); col.mulAssign(cloud.mul(0.3).add(0.85)); // (leaf on beaten copper throws light about: as a mirror the walls of the Golden Temple were brown)
    }).ElseIf(stuff.equal(WOOD), () => {
      const w = sampleLayer(L, vec2(v, u).div(1.6), int(15)), g = smoothstep(0.12, 0.02, px);
      col.mulAssign(mix(vec3(1), w.tint, g)).mulAssign(cloud.mul(0.4).add(0.8)); tilt.assign(w.relief.yx.mul(g).mul(0.6)); rough.assign(0.85);
      If(size.greaterThan(0.05).and(flat.lessThan(0.5)), () => { // upright boards side by side, each cut from its own tree and grey in its own way
        const b = u.div(size), lot = h1(floor(b).mul(0.417).add(3.3)), gap = clamp(float(0.006).sub(float(0.5).sub(abs(fract(b).sub(0.5))).mul(size)).div(max(px, 1e-4)).add(0.5), 0, 1).mul(smoothstep(size.mul(0.5), size.mul(0.1), px));
        const grain = texture(noiseTexture(), vec2(u.div(0.11).add(lot.mul(7)), v.div(2.9).add(lot.mul(3)))).b.sub(0.5).mul(smoothstep(0.012, 0.002, px)), wet = texture(noiseTexture(), vec2(u.div(3.1), v.div(9))).r.sub(0.5);
        col.assign(vec3(tone).mul(lot.sub(0.5).mul(0.36).mul(smoothstep(size.mul(1.2), size.mul(0.3), px)).add(1)).mul(grain.mul(0.5).add(1)).mul(wet.mul(0.4).add(1)).mul(oneMinus(gap.mul(0.72))));
        tilt.assign(vec2(grain.mul(0.35), 0));
      });
    }).ElseIf(stuff.equal(MARBLE), () => { // sawn slabs of marble or fine sandstone, set close and rubbed smooth: `size` is a course's height; 2.5 more than that, and its joints are laid in black
      const dark = step(2.5, size).toVar(), each = max(size.sub(dark.mul(2.5)), 0.12).toVar(), row = floor(v.div(each)).toVar(), long = each.mul(mix(mix(float(2.1), float(1.35), flat.mul(smoothstep(0.6, 0.35, tone.g))), float(1.55), dark)).toVar(), x = u.div(long).add(mod(row, 2).mul(0.5)).add(h1(row.mul(0.37)).sub(0.5).mul(0.3).mul(oneMinus(dark))).toVar();
      const id = h2(floor(x).mul(0.37), row.mul(0.53)).toVar(), id2 = h1(id.mul(91.7)).toVar(), ex = fract(x).sub(0.5).abs().oneMinus().sub(0.5).mul(long).toVar(), ey = fract(v.div(each)).sub(0.5).abs().oneMinus().sub(0.5).mul(each).toVar(), seen = smoothstep(each.mul(1.3), each.mul(0.35), px).toVar();
      const pale = smoothstep(0.35, 0.6, tone.g).toVar(), wide = mix(mix(float(0.004), float(0.0016), pale), float(0.016), dark).add(flat.mul(oneMinus(pale)).mul(oneMinus(dark)).mul(0.008)) /* (what is walked on has lost its arrises) */, joint = clamp(wide.sub(min(ex, ey)).div(px).add(0.5), 0, 1).mul(min(wide.div(px).mul(2.2), 1)).mul(seen).toVar();
      // every slab from its own block: greyer, creamier, now and then a honey one; and the veins of each run their own way
      col.mulAssign(id.sub(0.5).mul(mix(float(0.34), float(0.18), pale)).mul(seen).add(1)).mulAssign(mix(vec3(1), mix(vec3(0.97, 0.99, 1.02), vec3(1.02, 1.0, 0.95), id2), seen.mul(0.9)));
      col.assign(mix(col, col.mul(vec3(0.99, 0.90, 0.74)), step(0.86, h1(id.mul(57.3))).mul(pale).mul(seen).mul(0.5)));
      // where a dome leans away and its courses are finer than a pixel, stones still run together in lighter and darker stretches: only the joints are gone
      const lost = oneMinus(seen).mul(pale).mul(oneMinus(flat)).mul(smoothstep(0.7, 0.25, px)).toVar();
      If(lost.greaterThan(0.01), () => { col.mulAssign(texture(noiseTexture(), vec2(u.div(each.mul(23)), v.div(each.mul(9)))).r.sub(0.5).mul(0.42).mul(lost).add(1)).mulAssign(mix(vec3(1), vec3(1.03, 1.0, 0.94), smoothstep(0.45, 0.65, texture(noiseTexture(), vec2(u.div(each.mul(31)), v.div(each.mul(13)))).b).mul(lost))); });
      // and red ones come from beds of every kind, plum, buff and grey, trodden pale in the middle and blotched with damp
      const lot = h1(id.mul(23.9)).toVar(), bare = oneMinus(pale).toVar(), damp = texture(noiseTexture(), vec2(u, v).div(5.1).add(id)).b.toVar(), grey = tone.dot(vec3(0.33)).toVar();
      col.assign(mix(col, select(lot.greaterThan(0.80), vec3(1.30, 1.42, 1.38), select(lot.greaterThan(0.62), vec3(1.55, 1.75, 1.55), vec3(0.72, 0.62, 0.66))).mul(grey), smoothstep(0.55, 0.60, lot).mul(bare).mul(seen).mul(0.55)));
      col.assign(mix(col, vec3(col.dot(vec3(0.33))).mul(vec3(1.18, 0.98, 0.84)).mul(0.86), bare.mul(0.42))); // (sandstone out of doors is a dusty red, not a brick's)
      col.mulAssign(mix(float(1), damp.sub(0.5).mul(0.6).add(1), bare.mul(smoothstep(0.12, 0.03, px)))).assign(mix(col, vec3(grey.mul(1.7)), smoothstep(0.60, 0.78, texture(noiseTexture(), vec2(u, v).div(7.7).add(0.4)).b).mul(bare).mul(flat).mul(0.40)));
      const a = id.mul(2.4).sub(0.4), q = vec2(u.mul(cos(a)).add(v.mul(sin(a))), v.mul(cos(a)).sub(u.mul(sin(a)))).add(vec2(id, id2).mul(31)).toVar(), warp = texture(noiseTexture(), q.div(2.7)).rg.sub(0.5).toVar();
      const v1 = texture(noiseTexture(), vec2(q.x.div(5.5), q.y.div(1.3)).add(warp.mul(0.22))).r.toVar(), v2 = texture(noiseTexture(), vec2(q.x.div(1.9), q.y.div(0.47)).add(warp.mul(0.3))).g.toVar();
      const vein = smoothstep(0.045, 0.0, abs(v1.sub(0.52))).mul(0.6).add(smoothstep(0.03, 0.0, abs(v2.sub(0.5))).mul(0.4).mul(smoothstep(0.03, 0.006, px))).mul(smoothstep(0.2, 0.03, px)).toVar(), soft = v1.sub(0.5).toVar();
      col.mulAssign(mix(vec3(1), mix(vec3(0.94, 0.90, 0.86), vec3(0.72, 0.755, 0.80), pale), vein.mul(mix(float(0.5), float(1), pale)))).mulAssign(soft.mul(mix(mix(float(0.34), float(0.10), flat), float(0.10), pale)).mul(smoothstep(0.5, 0.1, px)).add(1));
      col.mulAssign(cloud.sub(0.5).mul(0.14).add(1)).mulAssign(oneMinus(smoothstep(0.55, 0.95, run).mul(mix(float(0.20), float(0.12), pale)))); // rain, and four hundred years of dust
      col.mulAssign(mix(vec3(1), vec3(0.93, 0.88, 0.80), smoothstep(0.55, 0.85, blot).mul(0.35).mul(pale)));
      const speck = texture(noiseTexture(), vec2(u.mul(0.8).add(v.mul(0.6)), v.mul(0.8).sub(u.mul(0.6))).div(0.43)).b.add(texture(noiseTexture(), vec2(v, u).div(0.29)).b).sub(1).mul(0.7).mul(smoothstep(0.006, 0.001, px)).toVar(); // the crystals, from an arm's length (one small tile of them alone shows as a weave)
      col.mulAssign(speck.mul(0.16).add(1));
      col.assign(mix(col, col.mul(mix(vec3(0.42, 0.38, 0.34), mix(vec3(0.16, 0.16, 0.17), vec3(0.56, 0.55, 0.54), smoothstep(0.01, 0.05, px)), dark)), joint.mul(mix(float(1), float(0.55), smoothstep(0.04, 0.09, px).mul(pale)))));
      // (`foot` from -1.32e4 downwards: marble that nobody washes, and how far it lies under the ledge the rain runs down from (heaven.py). Black hangs from that ledge in tongues, most where a spout
      // is, white is left where the rain scours, and what looks up is grey with dust and lichen)
      const soiled = step(foot, -1.3199e4).mul(step(-1.345e4, foot)).toVar();
      If(soiled.greaterThan(0.5), () => {
        const drop = foot.negate().sub(1.32e4).max(0).toVar(), way = p.x.mul(0.79).add(p.z.mul(0.61)).toVar(), wide_ = texture(noiseTexture(), vec2(way.div(7.3), drop.div(23)).add(0.17)).toVar(), thin_ = texture(noiseTexture(), vec2(way.div(1.31), drop.div(9.1)).add(0.53)).toVar(), rag = texture(noiseTexture(), vec2(way, p.y).div(1.7)).toVar();
        const tongue = smoothstep(0.02, 0.22, wide_.r.mul(0.5).add(thin_.b.mul(0.5)).sub(0.47).sub(drop.mul(0.24)).add(rag.g.sub(0.5).mul(0.16))).mul(oneMinus(flat)).toVar(), lip = smoothstep(0.34, 0.05, drop.add(rag.r.sub(0.5).mul(0.3))).mul(0.55).toVar();
        const soot = max(tongue, lip).mul(rag.b.sub(0.5).mul(0.7).add(0.9)).clamp(0, 1).toVar();
        col.mulAssign(vec3(0.87, 0.88, 0.885)).mulAssign(wide_.g.sub(0.5).mul(0.16).add(1));
        col.assign(mix(col, col.mul(vec3(0.36, 0.355, 0.35)), soot.mul(0.60)));
        col.assign(mix(col, col.mul(vec3(0.86, 0.74, 0.56)), smoothstep(0.50, 0.72, thin_.r.mul(0.5).add(rag.a.mul(0.5))).mul(0.16)));
        col.assign(mix(col, vec3(0.30, 0.295, 0.27), smoothstep(0.5, 0.9, n.y).mul(smoothstep(0.35, 0.65, rag.r.mul(0.6).add(wide_.b.mul(0.4))).mul(0.45).add(0.15))));
      });
      tilt.assign(vec2(id.sub(0.5), id2.sub(0.5)).mul(0.028).mul(seen).add(vec2(speck, blot.sub(0.5)).mul(0.05)));
      rough.assign(mix(float(0.80), float(0.44), pale).add(joint.mul(0.3)).add(soiled.mul(0.38)).add(blot.mul(0.14)));
    }).ElseIf(stuff.equal(INLAY), () => { // dark stones let into pale ones, or marble into red sandstone. `size` says what: under 1 writing in a band twice so many metres wide, under 2 the same
      // running upward, under 4 vines with flowers, 2 more than their spread, and from 4 a cresting, 4 more than half its height. `arc` is how far across the band one is, or along the wall
      const kind = floor(size.add(0.005)).toVar(), k = max(size.sub(kind), 0.08).toVar(), pale = smoothstep(0.2, 0.42, tone.g).toVar(), along = dot(p, T).toVar();
      const ink = mix(vec3(0.62, 0.58, 0.51), vec3(0.030, 0.036, 0.034), pale).toVar(), on = float(0).toVar(), petal = float(0).toVar(), buff = float(0).toVar();
      col.mulAssign(cloud.sub(0.5).mul(0.12).add(1)).mulAssign(oneMinus(smoothstep(0.6, 0.95, run).mul(0.12)));
      If(kind.lessThan(1.5), () => {
        // The tops of the letters point away from the arch: up its right side the line is read upward, and down again on its left
        const tall = k.mul(2).toVar(), c = arc.toVar(), w = px.div(tall).toVar(), out = dFdx(c).mul(dFdx(along)).add(dFdy(c).mul(dFdy(along))).toVar(); // the band's height is one
        const s = select(kind.lessThan(0.5), along, select(out.greaterThan(0), p.y.negate(), p.y)).div(tall).toVar(), far = s.div(0.84 * LINE).toVar(), up = c.sub(0.08).div(0.84).clamp(0.01, 0.99).toVar(), strip = mod(floor(far), STRIPS).toVar(); // (read from right to left, so the next strip lies to the left)
        const frame = max(line(c.sub(0.03), 0.010, w), line(c.sub(0.97), 0.010, w)), body = step(0.08, c).mul(step(c, 0.92));
        const cut = letters ? texture(letters, vec2(far, up.add(strip).div(STRIPS))).grad(vec2(dFdx(far), dFdx(up).div(STRIPS)), vec2(dFdy(far), dFdy(up).div(STRIPS))).r.sub(mix(float(0.5), float(0.42), smoothstep(0.006, 0.03, w))).mul(clamp(float(0.84 / 256).div(w), 1, 5)).add(0.5).clamp(0, 1) : float(0); // (nearer than the picture is fine its edges stay sharp)
        on.assign(max(frame, cut.mul(mix(float(1), float(2.1), smoothstep(0.008, 0.045, w))).min(1).mul(oneMinus(smoothstep(0.03, 0.09, w).mul(0.65))).add(smoothstep(0.03, 0.09, w).mul(0.30)).mul(body))); // (from afar, where strokes run together, an even grey)
      }).ElseIf(kind.lessThan(3.5), () => {
        const each = size.sub(2).toVar(), g = vec2(abs(arc), p.y).div(each).toVar(), cell = floor(g).toVar(), q = fract(g).sub(0.5).toVar(), hand = mod(cell.x.add(cell.y), 2).mul(2).sub(1).toVar(), r = length(q).toVar(), w = px.div(each).toVar();
        const th = atan(q.y, q.x.mul(hand)).div(Math.PI * 2).toVar(), wave = r.mul(2.6).sub(th).toVar();
        const vine = clamp(float(0.021).sub(abs(fract(wave).sub(0.5)).div(2.75)).div(w).add(0.5), 0, 1).mul(step(0.10, r)).mul(step(r, 0.56)).toVar();
        const leaf = (at: N, rad: number, many: number): N => { const d = q.sub(at).toVar(), l = length(d).toVar(), a = atan(d.y, d.x); return clamp(cos(a.mul(many)).mul(0.36).add(0.64).mul(rad).sub(l).div(w).add(0.5), 0, 1); };
        const side = vec2(0.31, 0.20).mul(vec2(hand, 1)).toVar();
        petal.assign(max(leaf(vec2(0, 0), 0.115, 5), max(leaf(side, 0.085, 5), leaf(side.negate(), 0.085, 5))));
        const green = max(leaf(vec2(-0.13, 0.33).mul(vec2(hand, 1)), 0.082, 2), max(leaf(vec2(0.14, -0.33).mul(vec2(hand, 1)), 0.082, 2), leaf(vec2(-0.40, 0.04).mul(vec2(hand, 1)), 0.075, 3))).toVar();
        const s1 = smoothstep(0.16, 0.05, w).toVar();
        on.assign(mix(float(0.17), max(vine, green), s1)); petal.assign(mix(float(0.05), petal, s1));
      }).ElseIf(kind.greaterThan(4.5), () => {
        // Under a great dome, told in metres round it (`arc`) and up it: from below a fine line, a twisted rope, an arcade hung from round scallops with a flower in each, and a
        // chain of lozenges between two bands. It is always 4.9 m high, and its `size` is 5
        const y = above.toVar(), each = float(1.18), s = fract(arc.div(each)).sub(0.5).mul(each).toVar(), a = abs(s).toVar(), w = px.toVar(), top = float(4.9);
        const down = y.sub(top.sub(4.8)).toVar(); // (counted so that the chain ends where the band does)
        const round = select(down.greaterThan(3.02), abs(length(vec2(s, down.sub(3.02))).sub(0.50)), abs(a.sub(mix(float(0.50), float(0.59), smoothstep(3.02, 2.70, down))))).toVar();
        const t = down.sub(2.0).div(0.66).clamp(0, 1).toVar(), leg = abs(a.sub(t.mul(t).mul(0.52).add(0.07))).div(sqrt(t.mul(1.58).pow(2).add(1))).toVar();
        const arcade = max(line(round, 0.034, w).mul(step(2.68, down)).mul(step(down, 3.60)), line(leg, 0.034, w).mul(step(1.52, down)).mul(step(down, 2.66))).toVar();
        const drop = clamp(float(0.075).sub(length(vec2(a.sub(0.59), down.sub(2.72).mul(0.8)))).div(w).add(0.5), 0, 1);
        const bell = vec2(s, down.sub(2.86)).toVar(), flowerlet = clamp(cos(atan(bell.y, bell.x).mul(3).sub(Math.PI / 2)).mul(0.35).add(0.65).mul(0.21).sub(length(bell)).div(w).add(0.5), 0, 1);
        const c = down.sub(4.30).toVar(), loz = a.div(0.40).add(abs(c).div(0.31)).sub(1).mul(0.24).toVar(), four = length(vec2(s, c)).toVar();
        const chain = max(line(loz, 0.026, w), max(line(a.sub(0.555), 0.026, w).mul(step(abs(c), 0.24)), max(line(c.sub(0.43), 0.045, w), line(c.add(0.43), 0.045, w)))).mul(step(abs(c), 0.49));
        const quatre = clamp(abs(cos(atan(c, s).mul(2))).mul(0.45).add(0.55).mul(0.17).sub(four).div(w).add(0.5), 0, 1);
        const hem = max(max(line(down.sub(1.42), 0.026, w), line(down.sub(3.74), 0.02, w)), max(line(down.sub(0.44), 0.026, w), max(line(down.sub(0.08), 0.026, w), line(abs(fract(arc.div(0.59)).sub(0.5)).mul(0.59).div(0.24).add(abs(down.sub(0.26)).div(0.15)).sub(1).mul(0.12), 0.02, w))).mul(step(down, 0.47)));
        const twist = smoothstep(0.30, 0.42, abs(fract(arc.add(down.mul(0.8)).div(0.34)).sub(0.5))).mul(step(0.66, down)).mul(step(down, 1.26)).mul(smoothstep(0.34, 0.12, w));
        on.assign(max(max(arcade, drop), max(chain, hem)).mul(mix(float(0.86), float(1.45), smoothstep(0.05, 0.12, px))).min(1)); petal.assign(max(flowerlet, quatre).mul(0.9)); // (from afar the lines hold as a grey lace)
        col.mulAssign(h1(floor(arc.div(each)).mul(0.317)).sub(0.5).mul(0.10).add(0.95)).mulAssign(vec3(1.0, 0.985, 0.95));
        col.mulAssign(oneMinus(max(twist, step(0.66, down).mul(step(down, 1.26)).mul(smoothstep(0.12, 0.34, w)).mul(0.33)).mul(0.50)));
      }).Else(() => { // what runs round shafts and drums and along parapets, each its own
        const tall = k.mul(2).toVar(), s = select(arc.greaterThan(1.001), arc, along).div(tall.mul(0.5)).toVar(), c = select(arc.greaterThan(1.001), fract(above.div(tall)), arc).toVar(), w = px.div(tall).toVar();
        const shaft = arc.greaterThan(1.001), thin = k.lessThan(0.45), s1 = smoothstep(0.14, 0.04, w).toVar();
        If(shaft.and(thin), () => { // up a slender shaft run chevrons, dark, white and ochre by turns
          const each = tall.mul(0.62).toVar(), zig = abs(fract(arc.div(each)).sub(0.5)).mul(1.1).add(p.y.div(each)).mul(1.5).toVar(), wz = px.div(each).mul(1.5).max(1e-4), t = fract(zig).toVar(), row = mod(floor(zig), 2);
          const bar = clamp(float(0.20).sub(abs(t.sub(0.5))).div(wz).add(0.5), 0, 1).toVar(), s2 = smoothstep(0.7, 0.25, wz).toVar();
          on.assign(mix(float(0.10), bar.mul(mix(float(0.42), float(1), row)), s2).mul(mix(float(0.42), float(0.85), smoothstep(0.55, 0.7, texture(noiseTexture(), vec2(p.y.div(23), 0.37)).r)))); buff.assign(mix(float(0.12), bar.mul(row.oneMinus()), s2));
        }).ElseIf(shaft, () => { // round a drum a row of pointed leaves, one in the other, a bud between two, and a border of lozenges over them
          const u1 = abs(fract(s.mul(0.86)).sub(0.5)).div(1.72).toVar(), h1_ = c.sub(0.11).max(0).toVar(), leaf = (wide: number, high: number): N => float(wide).mul(oneMinus(h1_.div(high).pow(2.2))).sub(u1);
          const bud = vec2(u1.sub(0.29), c.sub(0.52)).toVar(), loz = abs(fract(s.mul(2.2)).sub(0.5)).div(2.2).add(abs(c.sub(0.865)).mul(0.9)).toVar();
          const lines = max(max(line(c.sub(0.02), 0.016, w), line(c.sub(0.76), 0.018, w)), max(line(c.sub(0.09), 0.012, w), line(c.sub(0.975), 0.018, w)));
          on.assign(mix(float(0.36), max(max(line(leaf(0.265, 0.60), 0.026, w), clamp(leaf(0.150, 0.40).div(w).add(0.5), 0, 1).mul(step(0.0, c.sub(0.11)))).mul(step(c, 0.75)), max(lines, clamp(float(0.075).sub(loz).div(w).add(0.5), 0, 1))), s1));
          buff.assign(mix(float(0.03), clamp(float(0.05).sub(length(bud.mul(vec2(1.5, 0.8)))).div(w).add(0.5), 0, 1), s1));
        }).Else(() => { // along a parapet a fine scroll, a flower at every turn, between two lines
          const t = s.mul(0.72).toVar(), turn = fract(t).sub(0.5).toVar(), hand = mod(floor(t), 2).mul(2).sub(1).toVar(), q = vec2(turn.div(0.72 * 2), c.sub(0.5).mul(hand)).toVar(), l = length(q).toVar(), th = atan(q.y, q.x).div(Math.PI * 2);
          const curl = line(fract(l.mul(4.3).sub(th)).sub(0.5).div(4.3), 0.016, w).mul(step(0.07, l)).mul(step(l, 0.33)), stem = line(c.sub(0.5).sub(sin(t.mul(Math.PI)).mul(0.33)), 0.018, w);
          const leaf = clamp(cos(atan(q.y, q.x).mul(3)).mul(0.4).add(0.6).mul(0.42).sub(l).div(w).add(0.5), 0, 1).mul(step(0.345, l));
          on.assign(mix(float(0.17), max(max(curl, stem), max(leaf, max(line(c.sub(0.03), 0.014, w), line(c.sub(0.97), 0.014, w)))), s1));
          petal.assign(mix(float(0.03), clamp(cos(atan(q.y, q.x).mul(5)).mul(0.3).add(0.7).mul(0.085).sub(l).div(w).add(0.5), 0, 1), s1));
        });
      });
      col.assign(mix(col, ink, on.mul(0.92)));
      col.assign(mix(col, vec3(0.40, 0.245, 0.10), buff.mul(0.85)));
      col.assign(mix(col, mix(vec3(0.42, 0.13, 0.055), vec3(0.24, 0.045, 0.025), blot), petal.mul(mix(float(0.35), float(0.9), pale))));
      rough.assign(mix(float(0.72), float(0.42), pale));
    }).ElseIf(stuff.equal(JALI), () => { // a screen pierced with a lattice of six-sided holes, `size` from one to the next
      const square = step(2.5, size).toVar(), each = max(size.sub(square.mul(2.5)), 0.03).toVar(), a = vec2(u, v).div(each).toVar(), rt = vec2(1, 1.7320508), h = rt.mul(0.5), g1 = mod(a, rt).sub(h).toVar(), g2 = mod(a.sub(h), rt).sub(h).toVar(), g = select(dot(g1, g1).lessThan(dot(g2, g2)), g1, g2).toVar();
      const d = max(abs(g.x), abs(g.x).mul(0.5).add(abs(g.y).mul(0.8660254))).toVar(), w = px.div(each).toVar(), pane = max(abs(fract(a.x).sub(0.5)), abs(fract(a.y).sub(0.5))).toVar(), hole = mix(mix(float(0.62), float(0.70), square), clamp(mix(float(0.40).sub(d), float(0.42).sub(pane), square).div(w).add(0.5), 0, 1), smoothstep(0.7, 0.2, w)).toVar(); // or, 2.5 more than that, of small square panes
      const lip = smoothstep(0.30, 0.41, mix(d, pane, square)).mul(smoothstep(0.25, 0.08, w)).toVar();
      col.mulAssign(cloud.mul(0.12).add(0.92)); col.assign(mix(col, col.mul(0.075), hole.mul(oneMinus(lip.mul(0.35)))));
      rough.assign(0.6);
    }).ElseIf(stuff.equal(CARVED), () => { // low relief cut all over a stone face: vines curled into rounds, a flower or a small figure in each, `size` from one to the next.
      // Or, told by a `foot` under -2.5e4, a panel of polished marble with one flowering plant in it: `arc` is how far across it one is from its middle, `foot` how far up, `size` how high it is
      const each = max(size, 0.15).toVar(), a = vec2(u, v).div(each).toVar();
      const worn = texture(noiseTexture(), vec2(u, v).div(each.mul(3.7))).g.toVar(), kept = smoothstep(0.78, 0.35, worn).mul(0.6).add(0.4).toVar(), high = float(0).toVar(), sees = smoothstep(each.mul(0.22), each.mul(0.05), px).toVar(), plant = step(foot, -2.5e4).toVar(), slope = vec2(0).toVar(), told = float(0).toVar();
      If(plant.greaterThan(0.5), () => {
        // (or, under -3.5e4, rows of blind arches, and under -4.2e4 a rope as broad as `size`)
        const kind = step(foot, -3.5e4).add(step(foot, -4.2e4)).toVar(), y = select(kind.greaterThan(1.5), foot.negate().sub(4.3e4), foot.negate().sub(kind.mul(1e4).add(3e4)).div(each)).toVar(), which = h1(floor(dot(p, T).sub(arc).mul(2).add(0.5)).mul(0.173)).toVar(), x = arc.div(each).toVar();
        // (its slope is measured by asking again a hair aside: the change from one dot of the screen to the next would show as steps)
        const hair = max(px.div(each).mul(0.7), 0.0015).toVar(), rise = float(0).toVar(), dx = float(0).toVar(), dy = float(0).toVar();
        const cut = (form: (x: N, y: N) => N, deep: number): void => { rise.assign(form(x, y)); dx.assign(form(x.add(hair), y).sub(rise).div(hair).mul(deep)); dy.assign(form(x, y.add(hair)).sub(rise).div(hair).mul(deep)); };
        If(kind.lessThan(0.5), () => cut((a, b) => flower(a, b, which), 0.030)).ElseIf(kind.lessThan(1.5), () => cut((a, b) => arcade(a, b), 0.030)).Else(() => cut((a, b) => rope(a, b), 0.22));
        const across = dFdx(arc).mul(dFdx(u)).add(dFdy(arc).mul(dFdy(u))).toVar(), over = dFdx(y).mul(dFdx(v)).add(dFdy(y).mul(dFdy(v))).toVar();
        slope.assign(vec2(dx.mul(select(across.lessThan(0), float(-1), float(1))), dy.mul(select(over.lessThan(0), float(-1), float(1)))));
        high.assign(rise.mul(each).mul(0.030)); sees.assign(select(kind.equal(1), smoothstep(0.045, 0.012, px) /* a hand's breadth of relief in white marble: from across the garden the wall is plain */, smoothstep(each.mul(mix(float(0.05), float(0.14), step(0.5, kind))), each.mul(mix(float(0.012), float(0.03), step(0.5, kind))), px))); told.assign(kind.min(1));
      }).Else(() => { // (asked again a hair aside too)
        const hair = max(px.div(each).mul(0.7), 0.004).toVar(), rise = scroll(a.x, a.y).toVar();
        high.assign(rise.mul(kept).mul(each).mul(0.085));
        slope.assign(vec2(scroll(a.x.add(hair), a.y).sub(rise), scroll(a.x, a.y.add(hair)).sub(rise)).div(hair).mul(kept).mul(0.085));
      });

      const lay = dot(p, T).toVar(), way = select(plant.greaterThan(0.5).and(dFdx(u).mul(dFdx(lay)).add(dFdy(u).mul(dFdy(lay))).lessThan(0)), float(-1), float(1)); // (a panel may be told from its far side)
      tilt.assign(clamp(slope.mul(vec2(way, 1)).negate(), vec2(-1.1), vec2(1.1)).mul(sees));
      const low = oneMinus(high.div(each.mul(mix(float(0.085), float(0.030), plant)))).clamp(0, 1).mul(mix(float(1), mix(float(0.4), float(0.75), told), plant)).toVar(), dirt = mix(float(1), float(0.3), plant).toVar();
      const wall = told.mul(step(foot, -3.5e4)).mul(step(-4.2e4, foot)).toVar(); ao.mulAssign(mix(mix(float(0.80), float(0.97), wall), oneMinus(low.mul(mix(float(0.45), float(0.22), wall))), sees)); col.mulAssign(mix(mix(float(0.86), float(0.98), wall), oneMinus(low.mul(mix(float(0.34), float(0.12), wall))), sees));
      col.mulAssign(cloud.sub(0.5).mul(0.24).mul(dirt).add(1)).mulAssign(oneMinus(smoothstep(0.45, 0.85, run).mul(0.30).mul(dirt))).mulAssign(blot.sub(0.5).mul(0.2).mul(dirt).add(1));
      const grain = texture(noiseTexture(), vec2(u, v).div(0.21)).r.sub(0.5).mul(dirt).mul(smoothstep(0.012, 0.002, px)).toVar(); col.mulAssign(grain.mul(0.3).add(1)); tilt.addAssign(vec2(grain, blot.sub(0.5)).mul(0.12));
      rough.assign(mix(float(0.9), float(0.45), plant));
    }).Else(() => { // painted, and smooth to look at
      col.assign(weathered(tone, p, u, float(0.7))); rough.assign(0.5);
    });
    // glazed tiles in brick (tiles.ts), only where a place has some
    if (tiles) If(stuff.equal(FAIENCE), () => tiled(tiles, { s: select(abs(arc).lessThan(1e-4), dot(p, T), arc), y: above, px, tone, size, run, cloud }, { col, tilt, ao, rough }));

    // what stands in water: black and wet as far as the tide comes, thin dark weed and barnacles above that, then a pale line of salt and silt
    If(above.lessThan(tide.add(4)).and(foot.greaterThan(-9e3)).and(stuff.lessThan(FRONTS - 0.5)).and(stuff.notEqual(INLAY)).and(stuff.notEqual(FAIENCE)), () => {
      const patch = texture(noiseTexture(), vec2(u.div(1.9), v.div(1.4))).b.sub(0.5), slow = texture(noiseTexture(), vec2(u.div(37), v.div(61).add(0.31))).g.sub(0.5), wav = slow.mul(0.7).add(blot.sub(0.5).mul(0.25)).add(patch.mul(0.18)), top = tide.add(0.35).toVar(), h = above.add(wav).toVar(); // (a line drawn by the water: with fingers in it, it was a row of grass)
      const band = min(top.mul(0.24), 0.85).toVar(), wet = smoothstep(top.sub(band.mul(0.75)), top.sub(band.mul(1.5)), h).toVar(), damp = smoothstep(top.add(0.14), top.sub(0.10), h).mul(oneMinus(wet)).toVar(), silt = smoothstep(top.add(1.1), top.add(0.1), h).mul(oneMinus(max(wet, damp)));
      // it covers half the stones there, holds best along the joints, and thins out upwards
      const grown = texture(noiseTexture(), vec2(u.div(7.3), v.div(3.7))).g.mul(0.55).add(texture(noiseTexture(), vec2(u.div(1.7).add(0.4), v.div(1.1))).b.mul(0.30)).add(texture(noiseTexture(), vec2(u.div(0.47), v.div(0.39).add(0.7))).b.mul(0.15)).add(seam.mul(0.22)).toVar(), weed = smoothstep(0.34, 0.72, grown.sub(smoothstep(top.sub(band.mul(0.6)), top.add(0.1), h).mul(0.16))).mul(damp).toVar();
      col.assign(mix(col, col.mul(vec3(0.72, 0.68, 0.58)), silt.mul(0.5)));
      col.assign(mix(col, col.mul(vec3(0.52, 0.51, 0.44)), damp.mul(0.85)));
      col.assign(mix(col, mix(vec3(0.010, 0.013, 0.006), vec3(0.024, 0.029, 0.012), patch.add(0.5).clamp(0, 1)), weed.mul(0.82)));
      col.assign(mix(col, col.mul(0.17).add(vec3(0.003, 0.004, 0.002)), wet));
      rough.assign(mix(rough, float(0.76), wet)); metal.mulAssign(oneMinus(wet)); tilt.mulAssign(oneMinus(wet.mul(0.6))); // (a film of water and slime lies level over the stones: in a low sun one that leans must not flash beside its neighbour)
    });
    pN.assign(normalize(n.add(T.mul(tilt.x)).add(B.mul(tilt.y).mul(select(B.y.lessThan(0), float(-1), float(1))))));
    pR.assign(rough); pM.assign(metal); pA.assign(ao); pS.assign(sunny);
    pE.assign(glow.add(col.mul(oneMinus(metal)).mul(lampLight(p.add(n.mul(1.2)), max(overStreet(p, n), 9) /* (the street's lamps had shone on the ninetieth floor as on the second) */))).add(col.mul(flood(p, n, pN)).mul(ao).mul(oneMinus(max(flag(stuff, GLAZING), step(FRONTS - 0.5, stuff))))));
    // a painted tower stands among its own sunlit steel and over a sunlit deck, and what they throw on its shaded side is as red as they are: without it, shade had only the blue of the sky
    // (what looks straight away from the sun looks at what is lit; and what looks down sees the deck and the water in the sun, as a ceiling over a sunlit walk does)
    const steel = step(PLATE - 0.5, stuff).mul(step(stuff, PLATE + 0.5)).toVar(), painted = max(steel, flag(stuff, PLASTER)), away1 = oneMinus(dot(n, sky.sunDir).clamp(-1, 1)).mul(0.5).toVar(), open1 = oneMinus(sky.cover.mul(0.8)).toVar(), down1 = max(n.y.negate(), 0).toVar();
    pE.addAssign(col.mul(sky.key).mul(open1).mul(mix(vec3(0.24), col.mul(min(float(0.3).div(max(max(col.x, col.y), max(col.z, 0.01))), 1)), 0.5).mul(away1.mul(away1.mul(0.6).add(0.4))).mul(oneMinus(flat)).mul(steel).mul(smoothstep(0.10, -0.15, dot(n, sky.sunDir)).mul(smoothstep(0.014, 0.003, px)).mul(1.8).add(0.6)).mul(oneMinus(down1.mul(0.8))).add(vec3(0.15, 0.135, 0.115).mul(down1).mul(max(sky.sunDir.y, 0)).mul(painted))).div(Math.PI));
    return vec4(max(col, vec3(0)), 1);
  })();
  mat.normalNode = transformNormalToView(pN);
  if (shine) mat.positionNode = positionGeometry.mul(select(away.greaterThan(0.5).and(abs(attribute('nk', 'vec4').w.mul(127).add(127 - MIRROR)).lessThan(0.5)), float(0), float(1))); // it is not in its own picture
  mat.receivedShadowNode = ((shade: N) => shade.mul(pS)) as never;
  mat.roughnessNode = pR; mat.metalnessNode = pM; mat.aoNode = pA; mat.emissiveNode = pE;
  return mat;
}

/** The numbers of a member, and how it lies: along, across, up, and how long it is. */
function member(): { a: N; b: N; c: N; lay: () => { d: N; r: N; u: N; long: N } } {
  const a = attribute('ma', 'vec4') as N, b = attribute('mb', 'vec4') as N, c = attribute('mc', 'vec4') as N;
  const lay = (): { d: N; r: N; u: N; long: N } => {
    const go = b.xyz.sub(a.xyz), long = length(go), d = go.div(max(long, 1e-4)), h = length(d.xz), r0 = select(h.lessThan(1e-3), vec3(1, 0, 0), vec3(d.z.negate(), 0, d.x).div(max(h, 1e-6))), u0 = cross(r0, d), cs = cos(c.z), sn = sin(c.z);
    return { d, long, r: r0.mul(cs).add(u0.mul(sn)), u: u0.mul(cs).sub(r0.mul(sn)) };
  };
  return { a, b, c, lay };
}

/**
 * Flat bars crossing between two angles, a plate at either end: `there`, the share of a pixel that is steel. s runs along, t across,
 * e is half the width, rest how far the nearer end is, and pt and q are how much of t, and of either, lies in a pixel.
 */
function lacing(s: N, t: N, e: N, rest: N, pt: N, q: N): { there: N; plate: N } {
  const lip = e.mul(0.36).clamp(0.03, 0.22).toVar(), inn = e.sub(lip).toVar(), step1 = inn.mul(2.3).toVar(), bar = e.mul(0.12).clamp(0.025, 0.075).toVar(), k = inn.mul(2).div(step1), run1 = sqrt(k.mul(k).add(1));
  const d1 = abs(off(s.sub(t.add(inn).div(k)), step1)).div(run1).mul(k), d2 = abs(off(s.add(t.add(inn).div(k)), step1)).div(run1).mul(k);
  const strap = max(line(d1, bar, q), line(d2, bar, q)), plate = max(smoothstep(e.mul(1.5).add(q), e.mul(1.5), rest), clamp(abs(t).sub(inn).div(pt).add(0.5), 0, 1));
  // once the holes are too small to see, what shows is their share
  const mean = clamp(bar.mul(4.2).div(step1).mul(1.3), 0, 0.8);
  return { there: max(mix(strap, mean, smoothstep(bar.mul(1.2), bar.mul(3.5), q)), plate), plate };
}

/** Depth alone, of round members that fill some pixels. */
function depthOnly(): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({ colorWrite: false, transparent: true, depthWrite: true }); // called transparent so that it comes after the sky
  const { a, b, lay } = member();
  mat.positionNode = Fn(() => {
    const f = lay(), g = positionGeometry, mid = mix(a.xyz, b.xyz, g.z).toVar(), px = length(mid.sub(cameraPosition)).mul(float(2).div(cameraProjectionMatrix.element(int(1)).element(int(1)).mul(screenSize.y))), w = float(a.w).mul(step(px.mul(5), a.w)); // nothing at all where it is thinner than five pixels
    return mid.add(f.r.mul(g.x.mul(w))).add(f.u.mul(g.y.mul(w)));
  })();
  return mat;
}

/**
 * Pickets between two rails, a post every few metres: the share of a pixel each of them fills. y runs up from the foot, h is the whole height.
 * They are drawn on a sheet, but are round. `aslant`: how many times its own width each hides of the row behind it, looked at along it.
 */
function pickets(s: N, y: N, h: N, each: N, px: N, py: N, aslant: N = float(1)): { pick: N; th: N; top: N; foot: N; stand: N; pk: N } {
  const pick = off(s, each).toVar(), post = off(s, 2.6), broad = step(0.16, each), th = mix(aslant.mul(0.0095), each.mul(0.23).add(aslant.sub(1).mul(0.011)), broad).toVar(), pk = mix(line(pick, th, px), min(th.mul(2).div(each), 1), smoothstep(each.mul(0.35), each.mul(0.8), px)).mul(step(0.1, y)).toVar();
  const deep = mix(float(0.035), float(0.06), broad), top = line(y.sub(h.sub(deep)), deep, py).toVar(), foot = line(y.sub(0.11), 0.022, py).toVar(), stand = line(post, aslant.mul(0.030), px).toVar();
  return { pick, th, top, foot, stand, pk };
}

/**
 * What members throw shadows as. Not their own material: that lets a member thinner than a pixel through in part, and reckons
 * the pixel with the camera, which here is the sun's; by its sums every beam was next to nothing, and threw next to no shadow.
 */
function memberCaster(): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, shadowSide: THREE.BackSide }), { a, b, c, lay } = member(), nor = attribute('normal', 'vec3') as N;
  mat.positionNode = Fn(() => {
    const f = lay(), g = positionGeometry;
    return mix(a.xyz, b.xyz, g.z).add(f.r.mul(g.x.mul(a.w))).add(f.u.mul(g.y.mul(b.w)));
  })();
  const wide = varying(vec4(lay().long, a.w, b.w, c.x)) as N, at = varying(positionGeometry) as N, face = varying(nor) as N, apart = varying(c.w) as N, over = varying(abs(b.y.sub(a.y)).mul(select(a.y.lessThan(b.y), positionGeometry.z, oneMinus(positionGeometry.z)))) as N;
  mat.maskShadowNode = Fn(() => {
    const sort = floor(wide.w.add(0.5)).toVar(), side = step(0.5, abs(face.x)).toVar(), s = at.z.mul(wide.x).toVar();
    const e = select(side.greaterThan(0.5), wide.z, wide.y).mul(0.5).toVar(), t = select(side.greaterThan(0.5), at.y.mul(wide.z), at.x.mul(wide.y)).toVar();
    const pt = max(fwidth(t), 1e-4).toVar(), q = max(max(fwidth(s), 1e-4), pt).toVar(), there = float(1).toVar();
    If(max(flag(sort, OPEN), flag(sort, LACED).mul(oneMinus(side))).mul(oneMinus(step(0.5, abs(face.z)))).greaterThan(0.5), () => { there.assign(lacing(s, t, e, min(s, wide.x.sub(s)), pt, q).there); });
    If(sort.equal(RAIL), () => {
      const each = max(apart, 0.05), px = max(fwidth(s), select(each.lessThan(0.16), each, float(1e-4))), py = max(fwidth(at.y.mul(wide.z)), 1e-4), k = pickets(s, at.y.add(0.5).mul(wide.z), wide.z, each, px, py); // thin bars throw a veil: the sun is wider than they are from a metre on, and stripes that fine turn to ripples
      there.assign(max(max(k.top, k.foot), max(k.stand, k.pk)).mul(side));
    });
    // The sun is half a degree wide. A rope as thin as a wrist hides all of it for a few metres only: its shadow pales towards nothing from there on up
    If(sort.equal(ROD).or(sort.equal(BAR)).and(wide.y.lessThan(0.16)).and(wide.x.lessThan(0.3)), () => { there.assign(0.12); }); // nor does a clamp's reach a wall
    If(sort.equal(ROD).and(wide.x.lessThan(0.1)).and(wide.y.greaterThan(0.3)), () => { there.assign(0); }); // and the flanges of a collar, three fingers high, are lost in the soft edge of the cable's
    If(sort.equal(ROPE), () => { there.assign(min(wide.y.div(max(over.sub(1.5), 0.01).mul(0.0125)), 1)); });
    return there.greaterThan(dice(5));
  })();
  return mat;
}

function memberMaterial(shape: 0 | 1 | 2, L: Layers): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial(shape === 2 ? { side: THREE.DoubleSide } : shape === 0 ? { side: THREE.DoubleSide, shadowSide: THREE.BackSide } : { transparent: true, depthWrite: false });
  const { a, b, c, lay } = member(), nor = attribute('normal', 'vec3') as N;
  mat.positionNode = Fn(() => {
    const f = lay(), g = positionGeometry, mid = mix(a.xyz, b.xyz, g.z).toVar(), w = float(a.w).toVar(), h = float(b.w).toVar();
    if (shape !== 2) { const e = length(mid.sub(cameraPosition)).mul(float(shape === 1 ? 2 : 2.2).div(cameraProjectionMatrix.element(int(1)).element(int(1)).mul(screenSize.y))); if (shape === 1) { w.addAssign(e.mul(1.5)); h.assign(w); } else { w.assign(max(w, e).add(flag(floor(c.x.add(0.5)), PLANK).mul(smoothstep(0.003, 0.007, e)).mul(0.0055))); h.assign(max(h, e)); } } // boards close up where the gaps between them are too fine to draw, or they beat against the pixels
    return mid.add(f.r.mul(g.x.mul(w))).add(f.u.mul(g.y.mul(h)));
  })();

  const f = lay();
  const wide = varying(vec4(f.long, a.w, b.w, c.w)) as N, look = varying(vec4(c.x, vec3(floor(c.y.div(65536)), floor(mod(c.y.div(256), 256)), mod(c.y, 256)).div(255).pow(2.2))) as N, // taken apart here: a colour in one number does not live through being interpolated
     at = varying(positionGeometry) as N, face = varying(nor) as N, seedV = varying(fract(a.x.mul(0.137).add(a.z.mul(0.071)).add(a.y.mul(0.31)))) as N;
  const R = varying(f.r) as N, U = varying(f.u) as N, D = varying(f.d) as N;
  /** the share of its drawn width that is really there */
  const share = varying(Fn(() => {
    if (shape !== 0) return float(1);
    const mid = mix(a.xyz, b.xyz, positionGeometry.z), to = mid.sub(cameraPosition), l = length(to), e = l.mul(float(2.2).div(cameraProjectionMatrix.element(int(1)).element(int(1)).mul(screenSize.y))), v = to.div(l);
    const kr = abs(dot(v, f.u)), ku = abs(dot(v, f.r)), real = a.w.mul(kr).add(b.w.mul(ku)), drawn = max(a.w, e).mul(kr).add(max(b.w, e).mul(ku));
    return min(real.div(max(drawn, 1e-5)), 1);
  })()) as N;
  const pN = property('vec3', 'mN'), pR = property('float', 'mR'), pA = property('float', 'mA'), pE = property('vec3', 'mE');

  mat.colorNode = Fn(() => {
    const p = positionWorld.toVar(), sort = floor(look.x.add(0.5)).toVar(), seed = floor(seedV.mul(8192).add(0.5)).div(8192).toVar(); // rounded: between corners it wavers in its last digit, and what is drawn from it by lot would waver with it
    const paint = look.yzw.toVar();
    const long = wide.x, s = at.z.mul(long).toVar(), Rn = normalize(R), Un = normalize(U), Dn = normalize(D);
    const n = normalize(Rn.mul(face.x).add(Un.mul(face.y)).add(Dn.mul(face.z))).toVar(), N0 = n.toVar(), alpha = float(share).toVar(), rough = float(0.62).toVar(), ao = float(1).toVar();
    const col = weathered(paint, p, s.add(dot(p.xz, vec2(1, 1))), seed, shape === 0 ? min(s, long.sub(s)).mul(-2.6).exp().mul(0.75).add(0.25) : float(0.5)).toVar();
    const px = max(fwidth(s), 1e-4).toVar();
    if (shape === 0) {
      If(step(0.5, wide.w).mul(oneMinus(flag(sort, PIERCED))).greaterThan(0.5), () => { // RUSTY in greats.py: bare along its edges and about its ends, brown runs below them
        const up = step(0.5, abs(face.x)), e = select(up.greaterThan(0.5), wide.z, wide.y).mul(0.5), t = select(up.greaterThan(0.5), at.y.mul(wide.z), at.x.mul(wide.y)), rim = e.sub(abs(t)).max(0), rest = min(s, long.sub(s)).max(0), sx = s.add(seed.mul(31)), ty = t.add(face.x.mul(0.37)).add(face.y.mul(0.71)).add(seed.mul(11));
        const flake = texture(noiseTexture(), vec2(sx.div(1.9), ty.div(1.17))).g.mul(0.55).add(texture(noiseTexture(), vec2(sx, ty).div(0.67)).b.mul(0.45)), old = texture(noiseTexture(), vec2(sx.div(13), seed)).r.sub(0.5).mul(0.30), lies = step(0.5, face.y).mul(rim.mul(-9).exp()).mul(0.07); // some stretches are older than others; and rain stands along the edges of what lies flat
        const more = rim.mul(-42).exp().mul(0.31).add(rest.mul(-9).exp().mul(0.18)).add(old).add(lies), f = flake.mul(0.8).add(more.mul(1.5)).toVar(); // from the edges and the ends inwards, never by itself in the middle of a plate
        const gone = smoothstep(1.0, 1.04, f), about = smoothstep(0.84, 1.02, f), runs = smoothstep(0.66, 0.90, texture(noiseTexture(), vec2(sx.div(0.9), ty.div(9))).b).mul(e.sub(t).max(0).mul(-5).exp()).mul(up).mul(0.42), wash = step(0.5, face.y).mul(smoothstep(0.50, 0.80, texture(noiseTexture(), vec2(sx.div(3.1), ty.div(1.3))).r)).mul(0.4);
        col.assign(mix(mix(col, col.mul(vec3(0.88, 0.64, 0.46)), max(max(about.mul(0.5), runs), wash)), mix(vec3(0.135, 0.054, 0.024), vec3(0.060, 0.026, 0.016), smoothstep(1.04, 1.18, f)), gone.mul(0.88)));
      });
      const side = step(0.5, abs(face.x)).toVar(), end = step(0.5, abs(face.z)).toVar(); // the sides stand along its height
      const e = select(side.greaterThan(0.5), wide.z, wide.y).mul(0.5).toVar(), t = select(side.greaterThan(0.5), at.y.mul(wide.z), at.x.mul(wide.y)).toVar(), across = select(side.greaterThan(0.5), Un, Rn).toVar();
      const pt = max(select(sort.equal(PLANK), fwidth(dot(p, across)), fwidth(t)), 1e-4).toVar(), q = max(px, pt).toVar(), rest = min(s, long.sub(s)).toVar(); // (t starts anew on every board: where a pixel is as wide as one, its own change says nothing)
      const open = max(flag(sort, OPEN), flag(sort, LACED).mul(oneMinus(side))).mul(oneMinus(end)).toVar();
      If(open.greaterThan(0.5), () => {
        const { there, plate } = lacing(s, t, e, rest, pt, q);
        alpha.mulAssign(there);
        ao.mulAssign(mix(float(0.78), float(1), plate));
      });
      If(flag(sort, PLANK).greaterThan(0.5), () => { // boards trodden grey, each cut from its own tree
        const w = sampleLayer(L, vec2(floor(seed.mul(97)).div(8).add(0.0625).add(t.div(e).mul(0.05)), s.div(1.6).add(seed.mul(17))), int(15)), g = smoothstep(0.03, 0.006, q), cut = s.sub(long.mul(floor(h1(seed.mul(29)).mul(3)).mul(0.22).add(0.28))).toVar(), butt = step(3.2, long).toVar(), piece = step(0, cut).mul(butt), id = h1(seed.mul(53).add(piece.mul(0.37))).toVar();
        const dirt = texture(noiseTexture(), p.xz.div(6.1)).r, stain = texture(noiseTexture(), p.xz.div(1.3)).g, fine = smoothstep(0.05, 0.008, pt).toVar(), aside = abs(at.z.sub(0.5)), worn = smoothstep(0.36, 0.13, aside.add(dirt.sub(0.5).mul(0.10))).mul(smoothstep(0.2, 0.6, dirt).mul(0.35).add(0.65)).toVar(), damp = smoothstep(0.36, 0.48, aside.add(stain.sub(0.5).mul(0.10))).toVar(); // trodden pale along the middle, dark and damp by the rails
        const grey = vec3(1.02, 1.0, 0.97).mul(dot(paint, vec3(0.33)));
        col.assign(mix(paint, grey, mix(float(0.25), id.mul(0.5), smoothstep(0.16, 0.05, pt))).mul(h1(id.mul(91)).sub(0.5).mul(smoothstep(0.20, 0.08, pt)).mul(0.56).add(0.99)).mul(worn.mul(0.25).add(0.90)).mul(mix(vec3(1), vec3(0.75, 0.74, 0.72), damp)).mul(oneMinus(smoothstep(0.58, 0.85, stain).mul(0.16))).mul(mix(vec3(1), w.tint, g)));
        // the grain stands out where feet and rain have taken the soft wood between: long streaks, some boards more than others, and never a patch with an edge (that was camouflage)
        const strip = texture(noiseTexture(), vec2(s.div(5.3).add(id.mul(7)), t.div(0.47).add(id.mul(3)))).b.sub(0.5), wear = texture(noiseTexture(), vec2(s.div(9.7).add(id.mul(11)), t.div(3.1).add(id.mul(5)))).g.sub(0.5);
        col.mulAssign(strip.mul(h1(id.mul(23)).mul(0.36).add(0.18)).mul(smoothstep(0.06, 0.015, pt)).add(1)).mulAssign(wear.mul(0.26).add(1));
        const nail = max(rivet(rest.sub(0.12), abs(t).sub(e.mul(0.55)), 0.006, q).on, max(rivet(off(s, 1.7), abs(t).sub(e.mul(0.55)), 0.006, q).on, rivet(abs(cut).sub(0.05), abs(t).sub(e.mul(0.55)), 0.006, q).on.mul(butt)));
        col.mulAssign(oneMinus(line(cut, 0.0035, q).mul(butt).mul(0.75))).mulAssign(oneMinus(clamp(float(0.007).sub(e.sub(abs(t))).div(pt).add(0.5), 0, 1).mul(smoothstep(0.13, 0.05, pt)).mul(0.92))); // the gap to the next, black: a finger wide, and to be read as far as a pixel holds less than a board
        col.mulAssign(oneMinus(nail.mul(0.6))).mulAssign(mix(float(0.97), smoothstep(0, 0.008, e.sub(abs(t))).mul(0.25).add(0.75), fine));
        N0.assign(normalize(n.add(across.mul(w.relief.x.mul(g).mul(0.4))).add(Dn.mul(w.relief.y.mul(g).mul(0.4))).add(across.mul(smoothstep(0.012, 0, e.sub(abs(t))).mul(fine).mul(select(t.greaterThan(0), float(0.6), float(-0.6)))))));
        rough.assign(0.88);
      });
      If(flag(sort, HEWN).greaterThan(0.5), () => { // a rail or a coping of stone: its grain and pits, a joint every so often, soot where rain doesn't reach
        const lie = select(end.greaterThan(0.5), at.xy.mul(wide.yz), vec2(s.add(seed.mul(31)), t)).toVar(), pits = sampleLayer(L, lie.div(1.3), int(14)), near = smoothstep(0.05, 0.008, q).toVar(), cloud = texture(noiseTexture(), vec2(lie.x.div(3.1), lie.y.div(2.3).add(seed))).toVar();
        const joint = line(off(s.add(seed.mul(1.4)), 1.5), 0.004, q).mul(oneMinus(end)).mul(smoothstep(0.06, 0.015, q)).toVar(), under = smoothstep(0.2, 0.8, n.y.negate());
        col.assign(paint.mul(cloud.r.sub(0.5).mul(0.24).add(1)).mul(cloud.b.sub(0.5).mul(0.14).add(1)).mul(mix(vec3(1), pits.tint, near.mul(0.45))).mul(oneMinus(joint.mul(0.45))).mul(oneMinus(under.mul(0.3))));
        N0.assign(normalize(n.add(Dn.mul(pits.relief.x.mul(near).mul(0.25))).add(across.mul(pits.relief.y.mul(near).mul(0.25)))));
        rough.assign(0.9);
      });
      If(flag(sort, PIERCED).mul(side).mul(oneMinus(end)).greaterThan(0.5), () => { // a quatrefoil in a lozenge, over and over, dark behind
        const h = e.mul(2).toVar(), n = max(floor(long.div(h.mul(0.82)).add(0.5)), 1), each = long.div(n).toVar(), x = off(s.sub(each.mul(0.5)), each).div(each).toVar(), y = t.div(h).toVar(), w = q.div(h).toVar();
        const frets = (x: N, y: N, more: number): N => {
          const ax = abs(x), ay = abs(y), leaf = length(vec2(ax, ay).sub(select(ax.greaterThanEqual(ay), vec2(0.17, 0), vec2(0, 0.17))));
          return max(max(line(leaf.sub(0.135), 0.026 + more, w), line(ax.add(ay).sub(0.44), 0.024 + more, w)), max(line(ay.sub(0.47), 0.04 + more, w), line(ax.sub(0.485), 0.022 + more, w)));
        };
        const on = frets(x, y, 0).toVar(), under = frets(x, y.add(0.035), 0.018).toVar(), heart = clamp(float(0.05).sub(length(vec2(x, y))).div(w).add(0.5), 0, 1);
        const ground = mix(vec3(0.052, 0.125, 0.185), paint.mul(0.45), step(0.5, wide.w)).mul(oneMinus(under.mul(0.5))).mul(texture(noiseTexture(), vec2(s, p.y).div(1.9)).r.mul(0.5).add(0.75)); // cast in one with a painted ground that it throws its shadow on
        const lace = mix(mix(ground, col, on), vec3(0.30, 0.028, 0.02), heart.mul(oneMinus(on)));
        col.assign(mix(lace, col.mul(0.44), smoothstep(0.10, 0.4, w)));
        ao.mulAssign(mix(float(0.75), float(1), max(on, smoothstep(0.1, 0.4, w))));
      });
      If(flag(sort, ROLLED).mul(side).mul(oneMinus(end)).greaterThan(0.5), () => { // the web lies back between two flanges
        const rim = clamp(abs(t).sub(e.sub(min(e.mul(0.16), 0.05))).div(pt).add(0.5), 0, 1);
        ao.mulAssign(mix(smoothstep(0, e.mul(0.7), e.sub(abs(t))).mul(0.3).add(0.56), float(1), rim));
      });
      If(q.lessThan(0.034).and(sort.lessThan(2.5)).and(e.greaterThan(0.09)), () => {
        // Old steel (RUSTY) is built up: an angle along either edge with close small heads, and every six metres a plate laid over the joint, riveted all over
        const old = step(0.5, wide.w).toVar(), k = mix(float(1), float(1.3), old).toVar(), each = mix(float(0.12), float(0.09), old).toVar(), rim = e.sub(abs(t)).toVar(), leg = min(e.mul(0.5), 0.085).toVar(), way = select(t.greaterThan(0), float(-1), float(1));
        const joint = off(s.add(seed.mul(3)), 6.1).toVar(), lap = old.mul(step(abs(joint), 0.36)).toVar();
        const h = rivet(rim.sub(select(old.greaterThan(0.5), leg.mul(0.52), min(e.mul(0.28), 0.075))).mul(k), off(s, each).mul(k), 0.019, q.mul(k)), bare = oneMinus(lap);
        const g = rivet(select(lap.greaterThan(0.5), off(joint.sub(0.045), 0.09), abs(joint).sub(select(old.greaterThan(0.5), float(9), float(0.16)))).mul(k), off(t, mix(float(0.11), float(0.09), old)).mul(k), 0.019, q.mul(k)), turn = select(lap.greaterThan(0.5).or(joint.greaterThan(0)), float(1), float(-1));
        N0.assign(normalize(n.add(across.mul(h.tilt.x.mul(way).mul(bare))).add(Dn.mul(h.tilt.y.mul(bare))).add(Dn.mul(g.tilt.x.mul(turn))).add(across.mul(g.tilt.y))));
        ao.mulAssign(oneMinus(max(h.shade.mul(bare), g.shade).mul(0.4)));
        col.mulAssign(oneMinus(line(abs(joint).sub(mix(float(0.32), float(0.36), old)), 0.004, q).mul(mix(float(0.4), float(0.6), old)))).mulAssign(oneMinus(line(rim.sub(leg), 0.003, q).mul(old).mul(bare).mul(0.4)));
        // some heads have lost their paint, with a brown ring round them and a run below; so have the edges of the plates
        const bad = old.mul(smoothstep(0.66, 0.80, h1(floor(s.div(each).add(0.5)).mul(0.0713).add(seed).add(way.mul(0.21))).mul(0.6).add(texture(noiseTexture(), vec2(s.div(17), seed)).r.mul(0.55)))).toVar(), heads = max(h.on.add(h.shade).min(1).mul(bare), g.on.add(g.shade).min(1).mul(lap).mul(0.7)).mul(bad);
        const run = line(off(s, each), 0.007, q).mul(rim.sub(leg.mul(0.52)).max(0).mul(-13).exp()).mul(step(0, t)).mul(side).mul(bad).mul(bare), seam = line(abs(joint).sub(0.366), 0.010, q).mul(old).mul(smoothstep(0.45, 0.65, texture(noiseTexture(), vec2(t.add(seed.mul(9)), joint.add(seed)).div(0.9)).g));
        col.assign(mix(col, vec3(0.150, 0.062, 0.028), max(max(heads.mul(smoothstep(0.38, 0.62, texture(noiseTexture(), vec2(s, t.add(seed)).div(0.43)).b)).mul(0.78), run.mul(0.45)), seam.mul(0.75))));
      });
    } else if (shape === 1) {
      const turn = atan(at.y, at.x).div(Math.PI * 2);
      // strands lie round a rope; a great cable is wound in wire, and painted over
      const w = wide.y, lie = select(sort.equal(CABLE), off(s, 0.02).div(0.02), fract(s.div(w.mul(9)).add(turn).mul(6)).sub(0.5)), vis = smoothstep(select(sort.equal(CABLE), float(0.012), w.mul(0.5)), w.mul(0.1), px).mul(oneMinus(flag(sort, ROD)));
      N0.assign(normalize(n.add(Dn.mul(lie.mul(select(sort.equal(CABLE), float(0.10), float(0.42))).mul(vis)))));
      col.mulAssign(oneMinus(smoothstep(0.30, 0.5, abs(lie)).mul(select(sort.equal(CABLE), float(0.10), float(0.50))).mul(vis)));
      const brown = flag(sort, ROPE).mul(vis).mul(smoothstep(0.35, 0.7, texture(noiseTexture(), vec2(s.div(5.3).add(seed.mul(7)), seed)).r).mul(0.6).add(0.4)).mul(smoothstep(0.12, 0.46, abs(lie))); // old wire rusts between its strands, on some lengths more than on others
      col.assign(mix(col, col.mul(vec3(1.0, 0.72, 0.50)), brown.mul(0.75)));
      const wire = off(s.div(w.mul(2.6)).sub(turn.mul(3)).mul(13), 1).toVar(), fine = smoothstep(w.mul(0.10), w.mul(0.02), px).mul(flag(sort, ROPE)); // and each strand is of wires, laid the other way
      col.mulAssign(oneMinus(smoothstep(0.22, 0.5, abs(wire)).mul(0.30).mul(fine))); N0.assign(normalize(N0.add(Dn.mul(wire.mul(0.30).mul(fine))))); // dark in the grooves between strands
      rough.assign(0.72);
      // how much of this pixel's width lies between its two edges
      const to = p.sub(cameraPosition).toVar(), l = length(to).toVar(), e = l.mul(float(2).div(cameraProjectionMatrix.element(int(1)).element(int(1)).mul(screenSize.y))).toVar(), side = normalize(cross(Dn, to)).toVar();
      alpha.assign(line(dot(Rn.mul(at.x).add(Un.mul(at.y)), side).mul(w.add(e.mul(1.5))), w.mul(0.5), e));
      // Of ropes that hang close together each says how far the next one is (`_beside` in greats.py), along its own up. So one knows how much of the sky a row of them hides from here
      const row = step(0.06, wide.w).toVar(), veil = w.div(max(wide.w.mul(abs(dot(Un, side))), 1e-3)).toVar(), hair = smoothstep(1.6, 0.6, w.div(e)).toVar();
      const lone = mix(float(0.56), float(1), max(smoothstep(0.35, 1.1, w.div(e)), smoothstep(0.24, 0.10, w.div(e)))); // an eye, and a lens that sharpens, keep more of a thin dark line before the sky than its share of a pixel. Not of the farthest: they hang one behind another there, and together would be a slab
      alpha.assign(alpha.pow(mix(lone, mix(float(0.8), float(1), smoothstep(0.03, 0.15, veil)), row)));
      alpha.mulAssign(mix(mix(float(0.78), float(1), smoothstep(0.08, 0.42, w.div(e))), float(1), max(row, max(flag(sort, CABLE), flag(sort, ROD)))));
      alpha.mulAssign(mix(float(1), min(mix(float(0.13), float(0.27), smoothstep(0.08, 0.4, w.div(e))).div(max(veil, 1e-3)), 1), row.mul(hair))); // lines with sky between them, never a sail: a photo shows a third of the sky or more through all four rows, and the farthest leave it nearly as bright as the open sky beside them
      alpha.mulAssign(mix(float(1), smoothstep(0.5, 1.6, w.div(e)), flag(sort, ROD).mul(step(w, 0.1)))); // small clamps are the first to go: too short for a pixel they would only sprinkle it
      col.mulAssign(mix(float(0.72), float(1), max(smoothstep(1.2, 5, w.div(e)), oneMinus(flag(sort, CABLE))))); // a round thing is dark along its edges and beneath, which a pixel holds along with its lit side
    } else {
      const h = wide.z, y = at.y.add(0.5).mul(h).toVar(), py = max(fwidth(y), 1e-4).toVar(), each = max(wide.w, 0.05);
      const gaze = normalize(p.sub(cameraPosition)).toVar(), aslant = min(length(vec2(dot(Dn, gaze), dot(n, gaze))).div(max(abs(dot(n, gaze)), 0.02)), 12).toVar();
      If(sort.equal(RAIL), () => {
        const { pick, th, top, foot, stand, pk } = pickets(s, y, h, each, px, py, aslant);
        alpha.mulAssign(max(max(top, foot), max(stand, pk)));
        N0.assign(normalize(n.add(Dn.mul(pick.div(th).clamp(-1, 1).mul(oneMinus(max(top, max(foot, stand)))).mul(smoothstep(0.02, 0.004, px))))));
      }).ElseIf(sort.equal(FENCE), () => { // rails and posts, open between
        const post = off(s, 2.2), k = floor(h.div(0.38).add(0.5)), bars = line(off(y.sub(0.03), h.sub(0.06).div(max(k, 1))), 0.026, py);
        alpha.mulAssign(max(line(post, aslant.mul(0.045), px), bars));
      }).Else(() => { // a net of wire
        const m = 0.1, w = max(px, py), wire = max(line(off(s.add(y), m), 0.0035, w), line(off(s.sub(y), m), 0.0035, w));
        alpha.mulAssign(mix(wire, float(0.13), smoothstep(0.02, 0.06, w)));
      });
    }
    if (shape !== 1) If(alpha.lessThan(0.999), () => { Discard(dice(5).greaterThanEqual(alpha)); });
    pN.assign(N0); pR.assign(rough); pA.assign(ao);
    pE.assign(col.mul(lampLight(p.add(n.mul(0.6)), float(9)).add(flood(p, N0, N0).mul(ao))));
    return vec4(max(col, vec3(0)), shape === 1 ? alpha : 1);
  })();
  mat.normalNode = transformNormalToView(pN);
  mat.roughnessNode = pR; mat.metalnessNode = float(0); mat.aoNode = pA; mat.emissiveNode = pE;
  return mat;
}
void BOX; void STONE; void METAL; void ROPE; void NET;
