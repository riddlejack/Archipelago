// The ground: three rings of survey, near to horizon, drawn as patches that get finer toward the eye.
import * as THREE from 'three/webgpu';
import {
  Discard, Fn, If, abs, atan, attribute, cameraPosition, clamp, cos, cross, dFdx, dFdy, dot, exp2, float, floor, fract, int, ivec2, length, log2, max, min, mix, mod, normalize, oneMinus, pow, positionLocal, positionWorld,
  property, select, sin, smoothstep, step, strewn, texture, textureLoad, transformNormalToView, uniform, uniformArray, vec2, vec3, vec4,
} from './nodes';
import { Source, type Ring, type WorldDoc } from './load';
import { noiseTexture } from './noise';
import { chance, dice } from './pick';
import { Horizon, MOVE } from './horizon';
import type { Relief } from './relief';
import { bedded, body } from './body';
import { downhill, glades, patches, scree, scrub, slabs, turf, type Afar, type ColumnDoc } from './afar';
import { yonder } from './yonder';
import type { Grain } from './grain';
import { FOR_KEPT, FOR_LIVE, FOR_MIRROR, SunMaps } from './sun-maps';
import { hollowed, lampLight, thrownLight } from './lamplight';
import { fill as buried, walked } from './snow';
import { ABOVE, WALKED, patches as lawns, worn, type Floor } from './floor';
import { GroundLight } from './leaf-light';
import { reuse } from './reuse';
import { loadStone, readStone, type StoneDoc } from './stone';
import { aside } from './aside';
import { ASKED, EDGE, FINE, SIDEWALK, TIMES } from './outskirt-sums';
import type { Turn, Yard } from './season-sums';
import { solid } from './casters';
import { Q, type Ground } from './ground-sums';
import { Raised } from './raised';
import type { Sheet } from './paving-sums';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** ?less=yonder,scrub: the ground without these, to see what each costs the graphics card (tools/mac/draw.py "queries") */
const LESS = new Set((new URLSearchParams(location.search).get('less') ?? '').split(',')), has = (part: string): boolean => !LESS.has(part);

export { SIDEWALK };
const MAX_PATCHES = 1500, MAX_CAST = 500;
export const SHADE = 11; // the layer of what is drawn only into the sun's shadow maps
const SHADE_REACH = 900;

/** metres one tile of each layer covers (the order is photocopy/surface.py's) */
export const TILE = [1.8, 2.2, 3.2, 1.3, 3.2, 3.0, 3.4, 1.0, 7.0, 6.0, 3.2, 3.0, 2.0, 1.8, 5.0, 1.2];

export interface Layers { albedo: THREE.DataArrayTexture; relief: THREE.DataArrayTexture; crag: THREE.Texture }

type Square = Pick<Ring, 'half' | 'cx' | 'cz' | 'cell'> & { /** how many metres before its edge the ring round it takes over, if not only its last squares */ ends?: number };
/** In a town the near ring's own tar, slabs and kerbs end so many metres before its edge (paving.py, `Plan.box`). From there the ring round it shows, whose streets
 *  have clean lines (Streets): between the two lay a strip of bare squares, darker than either, with teeth where both grounds were drawn in one place. */
const LAID = 6;
const upto = (o: Square): number => o.half - (o.ends ?? o.cell * 1.5);

/** A town's streets past the near ring (outskirt-sums.ts). They lie behind the ring's classes in one texture, whose rows are longer then: another texture would be one too many.
 *  Nothing waits for them: until they are laid there are none. */
export class Streets {
  readonly both: THREE.DataTexture;
  private readonly n: number;
  private laid = false;
  /** when it is laid, or never will be */
  readonly there: Promise<void>;
  get here(): boolean { return this.laid; }
  constructor(private readonly ring: Ring, classes: Uint8Array, readonly tar: readonly number[], sheet: Promise<Uint8Array>) {
    const cn = ring.classes.n, all = new Uint8Array(cn * cn * (1 + TIMES * TIMES)).fill(255);
    this.n = cn * TIMES;
    all.set(classes.subarray(0, cn * cn));
    this.both = new THREE.DataTexture(all, this.n, this.n + cn / TIMES, THREE.RedFormat, THREE.UnsignedByteType);
    this.there = sheet.then((s) => { all.set(s, cn * cn); this.both.needsUpdate = true; this.laid = true; }, () => undefined);
  }
  static lay(src: Source, ring: Ring, classes: Uint8Array, tar: readonly number[]): Streets | null {
    const s = ring.streets;
    if (!s || ring.classes.n % TIMES) return null;
    return new Streets(ring, classes, tar, Promise.all([src.bin(s.runs), src.bin(s.corners), s.uses ? src.bin(s.uses) : null]).then(([a, b, c]) => aside('streetSheet', { runs: new Uint16Array(a), corners: new Int16Array(b), uses: c && new Uint8Array(c), step: s.step, n: ring.classes.n * TIMES, half: ring.half })));
  }
  /** where in the texture the class of a square lies */
  square(q: N): N { const v = q.toVar(); return ivec2(v.x.add(v.y.mod(TIMES).mul(this.n / TIMES)), v.y.div(TIMES)); }
  /** How many metres `uv` of the ring lies from the edge of the nearest street's tar, less than nothing on it; a dozen and more where none is near. */
  edge(uv: N): N {
    const n = this.n, f = uv.mul(n).sub(0.5).toVar(), i = floor(f), t = fract(f).toVar();
    const v = (a: number, b: number) => textureLoad(this.both, ivec2(i).add(ivec2(a, b)).clamp(ivec2(0), ivec2(n - 1)).add(ivec2(0, n / TIMES ** 2)), int(0)).r;
    return mix(mix(v(0, 0), v(1, 0), t.x), mix(v(0, 1), v(1, 1), t.x), t.y).mul(255).sub(EDGE).mul(FINE);
  }
  /** The same on the page's side. */
  from(x: number, z: number): number {
    const n = this.n, { half, cx, cz } = this.ring, at = (v: number): number => Math.floor((v / (2 * half)) * n), i = at(x - cx + half), j = at(z - cz + half);
    return !this.laid || i < 0 || j < 0 || i >= n || j >= n ? 1e3 : ((this.both.image.data as Uint8Array)[(n / TIMES) ** 2 + j * n + i] - EDGE) * FINE;
  }
}

/** Squares of ground, all one shape, each laid where and as large as it is told. */
class Patches {
  readonly geo = new THREE.InstancedBufferGeometry();
  /** x, z, size, and how far off its ground may be */
  readonly slot: THREE.InstancedBufferAttribute;
  count = 0;

  constructor(readonly most: number) {
    const p: number[] = [], idx: number[] = [], m = Q + 3;
    for (let j = -1; j <= Q + 1; j++) for (let i = -1; i <= Q + 1; i++) {
      const edge = i < 0 || j < 0 || i > Q || j > Q;
      p.push(Math.min(Math.max(i, 0), Q) / Q, edge ? 1 : 0, Math.min(Math.max(j, 0), Q) / Q);
    }
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) {
      const a = j * m + i;
      idx.push(a, a + m, a + 1, a + 1, a + m, a + m + 1);
    }
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    this.geo.setIndex(idx);
    this.slot = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
    this.slot.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('cellAt', this.slot);
    this.geo.instanceCount = 0;
  }
}

const NONE = new Float32Array(0);

class RingMesh {
  readonly mesh: THREE.Mesh;
  /** the same ground, coarser, for the sun's shadow maps */
  readonly cast: THREE.Mesh[] = [];
  h: Float32Array;
  readonly heightTex: THREE.DataTexture;
  readonly classTex: THREE.DataTexture;
  private readonly normal: THREE.DataTexture;
  /** which kind of ground the bed of its water is */
  readonly bed: N;
  /** how wrong each patch would be, by level: straight up, and square to the ground, which is what shows on a slope */
  private off: Float32Array[];
  private shows: Float32Array[];
  /** the lowest and highest of each patch, by level */
  private spans: Float32Array[];
  /** how high the middle of each patch lies, by level, as far as anybody has asked */
  private readonly middles: Float64Array[] = [];
  private readonly seen = new Patches(MAX_PATCHES);
  /** for the kept maps, and for the live ones (sun-maps.ts), which take less ground */
  private readonly shade = new Patches(MAX_CAST);
  private readonly shadeNear = new Patches(MAX_CAST);
  /** for the water's mirror */
  private readonly below = new Patches(MAX_PATCHES);
  readonly glass: THREE.Mesh;

  get count(): number { return this.seen.count; }

  /** The class of a square of the ring, by its column and row. */
  classNode(at: N): N {
    const cn = this.skin.classes.n, q = ivec2(at).clamp(ivec2(0), ivec2(cn - 1));
    return floor(textureLoad(this.classTex, this.streets ? this.streets.square(q) : q, int(0)).r.mul(255).add(0.5));
  }

  /** `skin` is the ring whose colours and materials this one wears, when it has none of its own; `lie`: null while nobody knows how it lies (`fit`) */
  constructor(public ring: Ring, lie: Ground | null, readonly inner: readonly Square[], colour: THREE.Texture, classes: Uint8Array, layers: Layers,
    marks: THREE.Texture | null, readonly index: number, bed: number, finer: Relief | null = null, crisp = false, public skin: Ring = ring, stone: Stone | null = null, afar: Afar | null = null, floor_: Floor | null = null, grain: Grain | null = null, readonly streets: Streets | null = null, /** false: its classes are still on their way, and come into the same list */ filled = true) {
    const n = ring.height.n;
    this.h = NONE; this.off = this.shows = this.spans = [];
    this.heightTex = new THREE.DataTexture(null, n, n, THREE.RedFormat, THREE.FloatType);
    this.normal = normals(n);
    this.bed = uniform(bed);
    if (lie) this.known(lie);
    this.classTex = streets?.both ?? new THREE.DataTexture(classes, ring.classes.n, ring.classes.n, THREE.RedFormat, THREE.UnsignedByteType);
    if (streets || filled) this.classTex.needsUpdate = true;

    const mat = new THREE.MeshStandardNodeMaterial();
    mat.userData.snow = 'open';
    mat.name = `ground${index}${ring === skin ? '' : 'sheet'}`; // (what tools/limits.mjs and the graphics card's own complaints call it)
    const patch = attribute('cellAt', 'vec4') as N;
    const xz = patch.xy.add(positionLocal.xz.mul(patch.z));
    mat.positionNode = Fn(() => {
      const w = vec2(xz).toVar(), h = this.heightNode(w).toVar();
      // behind a wall whose hollows are drawn as deep as they are, it draws back by as much, or it looks out of them; not at the brink, where a gap would show
      if (grain) {
        const much = grain.near(vec3(w.x, h, w.y)).toVar();
        If(much.greaterThan(0), () => {
          const s = Math.max(1, ring.cell), up = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([a, b]) => this.heightNode(w.add(vec2(a * s, b * s)))).reduce((a, b) => max(a, b)).sub(h).div(s).toVar();
          h.subAssign(much.mul(smoothstep(1.4, 2.2, up)).mul(min(up, 6)).mul(uniform(grain.most)));
        });
      }
      return vec3(w.x, h.sub(positionLocal.y.mul(patch.z.mul(0.04).add(0.3))), w.y);
    })();
    // (what lies on the ground goes one ring further out than it did, but not beside the photographed stone, or a finer sheet with colours of its own: that would be more than sixteen textures. Beside any other finer sheet it must stay, or the soil there is a blur)
    groundMaterial(mat, this, colour, this.normal, layers, marks, this.bed, finer, crisp, index > 0 ? stone : null, index > 0 ? afar : null, index > 1 || (index === 1 && (stone || (finer?.fine && finer.doc.colour))) ? null : floor_, index < 3 ? grain : null, afar, index < 2 ? floor_ : null);
    this.mesh = new THREE.Mesh(this.seen.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.glass = new THREE.Mesh(this.below.geo, mat);
    this.glass.frustumCulled = false;
    this.glass.receiveShadow = true;
    this.glass.layers.set(FOR_MIRROR);
    if (index > 1) return;
    const dark = new THREE.MeshBasicNodeMaterial();
    dark.positionNode = Fn(() => {
      const w = vec2(xz).toVar();
      // sunk by as much as it may be wrong, so that rough ground never shades itself
      return vec3(w.x, this.heightNode(w).sub(patch.w).sub(positionLocal.y.mul(patch.z.mul(0.04).add(0.3))), w.y);
    })();
    for (const [p, layer] of [[this.shade, FOR_KEPT], [this.shadeNear, FOR_LIVE]] as const) {
      const c = new THREE.Mesh(p.geo, dark);
      c.frustumCulled = false;
      c.castShadow = true;
      c.layers.set(layer);
      this.cast.push(c);
    }
  }

  private known({ h, top, off, shows, spans, normal }: Ground): void {
    this.h = h; this.off = off; this.shows = shows; this.spans = spans; this.middles.length = 0;
    this.heightTex.image.data = top ?? h; this.heightTex.needsUpdate = true;
    this.normal.image.data = normal; this.normal.needsUpdate = true;
  }
  /** Made before anybody knew how its ground lies: now it is known. `filled`: whether its classes are in the list already. */
  fit(ring: Ring, lie: Ground, classes: Uint8Array, bed: number, filled: boolean): void {
    this.ring = this.skin = ring;
    this.known(lie);
    this.classTex.image.data = classes as Uint8Array<ArrayBuffer>;
    if (filled) this.classTex.needsUpdate = true;
    this.bed.value = bed;
    for (const p of [this.seen, this.shade, this.shadeNear, this.below]) p.count = p.geo.instanceCount = 0;
  }

  /** Ground height at xz, as the mesh draws it. */
  heightNode(xz: N): N {
    const { cx, cz, half, cell } = this.ring, n = this.ring.height.n;
    const f = xz.sub(vec2(cx - half, cz - half)).div(cell).sub(0.5).clamp(0, n - 1.001).toVar();
    const i = ivec2(floor(f)).toVar(), t = fract(f).toVar();
    const at = (a: number, b: number) => textureLoad(this.heightTex, i.add(ivec2(a, b)), int(0)).r;
    return mix(mix(at(0, 0), at(1, 0), t.x), mix(at(0, 1), at(1, 1), t.x), t.y);
  }

  height(x: number, z: number, h: ArrayLike<number> = this.h): number {
    const { cx, cz, half, cell } = this.ring, n = this.ring.height.n;
    const u = Math.min(n - 1.001, Math.max(0, (x - cx + half) / cell - 0.5)), v = Math.min(n - 1.001, Math.max(0, (z - cz + half) / cell - 0.5));
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * n + i;
    return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + n] * (1 - a) + h[k + n + 1] * a) * b;
  }

  /** One square of nothing, for whoever wants its shaders before there is any ground. */
  blind(): void { for (const p of [this.seen, this.shade, this.shadeNear, this.below]) p.geo.instanceCount = 1; }

  /** Show the ground at other heights, let down where something else lies over it: `height` still says where it was. */
  sink(h: Float32Array): void {
    this.heightTex.image.data = h;
    this.heightTex.needsUpdate = true;
  }
  /** Ground height at xz as it is shown, let down or not: what `heightNode` says on the card. */
  shown(x: number, z: number): number { return this.height(x, z, this.heightTex.image.data as unknown as Float32Array); }

  holds(x: number, z: number): boolean {
    const m = this.ring.cell;
    return Math.abs(x - this.ring.cx) < this.ring.half - m && Math.abs(z - this.ring.cz) < this.ring.half - m;
  }

  /** Lay out patches so that no ground in view stands further than `slip` radians from where the survey has it. */
  select(eye: THREE.Vector3, slip: number, view: THREE.Frustum, land: Horizon, maps: SunMaps | null): void {
    for (let k = 0, q = slip; k < 8 && !this.lay(this.seen, eye, q, Math.min(0.04, this.ring.cell * 0.06), view, Infinity, land); k++) q *= 1.4;
    if (!this.cast.length) return;
    for (let k = 0, q = 0.004; k < 8 && !this.lay(this.shade, eye, q, 0.08, null, SHADE_REACH); k++) q *= 1.4;
    if (maps) for (let k = 0, q = 0.004; k < 8 && !this.lay(this.shadeNear, eye, q, 0.08, null, SHADE_REACH, null, maps); k++) q *= 1.4;
  }

  /** The same for the water's mirror: what stands over `level` in its view, at a pixel or so of its small picture. */
  mirror(eye: THREE.Vector3, view: THREE.Frustum, level: number, slip: number): void {
    for (let k = 0, q = slip; k < 8 && !this.lay(this.below, eye, q, 0.08, view, Infinity, null, null, level); k++) q *= 1.4;
  }

  private lay(to: Patches, eye: THREE.Vector3, slip: number, least: number, view: THREE.Frustum | null, reach: number, land: Horizon | null = null, maps: SunMaps | null = null, over = -Infinity): boolean {
    const r = this.ring, out = to.slot.array as Float32Array, inner = this.inner, left = r.cx - r.half + r.cell / 2, top = r.cz - r.half + r.cell / 2; // (the corners of its squares lie on the survey's points. Half a square off them each corner was the mean of four, and a hump a metre wide was drawn 13 cm too low, with its grass on air)
    let n = 0, full = false;
    const errors = view ? this.shows : this.off;
    const visit = (x: number, z: number, s: number, level: number): void => {
      if (full) return;
      for (const o of inner) {
        const m = upto(o) - o.cell * 1.5;
        if (x > o.cx - m && z > o.cz - m && x + s < o.cx + m && z + s < o.cz + m) return;
      }
      if (view || maps) {
        const g = this.spans[level], w = Math.round(Math.sqrt(g.length / 2)), k = (Math.min(w - 1, Math.round((z - top) / s)) * w + Math.min(w - 1, Math.round((x - left) / s))) * 2;
        // (no shadow of it falls into the maps that are drawn anew: the ball round it, and what the eye may move and turn till it is asked again)
        if (maps && !(maps.touches(x + s / 2, (g[k] + g[k + 1]) / 2, z + s / 2, Math.hypot(s * 0.71, (g[k + 1] - g[k]) / 2), MOVE, 0.06) & 3)) return;
        box.min.set(x, g[k] - 5, z);
        box.max.set(x + s, g[k + 1], z + s);
        if (g[k + 1] < over || (view && (!view.intersectsBox(box) || land?.hides(x, z, x + s, z + s, g[k + 1])))) return;
      }
      let e = 0;
      if (level > 0 || reach < Infinity) {
        const dx = Math.max(x - eye.x, 0, eye.x - x - s), dz = Math.max(z - eye.z, 0, eye.z - z - s);
        const g = errors[level], w = Math.round(Math.sqrt(g.length)), k = Math.min(w - 1, Math.round((z - top) / s)) * w + Math.min(w - 1, Math.round((x - left) / s)), M = (this.middles[level] ??= new Float64Array(g.length).fill(NaN));
        if (M[k] !== M[k]) M[k] = this.height(x + s / 2, z + s / 2);
        const d = Math.hypot(dx, dz, Math.max(0, eye.y - M[k] - s * 0.5));
        e = g[k];
        if (d > reach) return;
        if (level > 0 && (e > d * slip + least || s > d * 4)) {
          const h = s / 2;
          visit(x, z, h, level - 1); visit(x + h, z, h, level - 1); visit(x, z + h, h, level - 1); visit(x + h, z + h, h, level - 1);
          return;
        }
      }
      if (n >= to.most) { full = true; return; }
      out[n * 4] = x; out[n * 4 + 1] = z; out[n * 4 + 2] = s; out[n * 4 + 3] = e;
      n++;
    };
    visit(left, top, r.half * 2, this.off.length - 1);
    to.count = to.geo.instanceCount = n;
    if (n) { to.slot.clearUpdateRanges(); to.slot.addUpdateRange(0, n * 4); to.slot.needsUpdate = true; }
    return !full;
  }
}

const box = new THREE.Box3();

function normals(n: number): THREE.DataTexture {
  const t = new THREE.DataTexture(null, n, n);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  return t;
}

/** One close-up layer at a place: relative colour (1 = none) and tilt, looked up on the plane that faces the surface. */
export function sampleLayer(layers: Layers, uv: N, id: N, slope?: [N, N]): { tint: N; relief: N } {
  const at = int(float(id).add(0)); // a chosen value loses its cast the second time it is used, and WebGPU minds
  const read = (t: THREE.DataArrayTexture) => { const q = texture(t, uv).depth(at); return (slope ? q.grad(slope[0], slope[1]) : q).rgb; };
  const a = read(layers.albedo), r = read(layers.relief);
  return { tint: a.mul(a).mul(4), relief: vec3(r.xy.mul(2).sub(1), r.z) };
}

/** How green the satellite saw a place, over 1 for leaves. Rock in the shade is greener than red too, but bluer than green. */
const green = (seen: N): N => seen.g.div(max(max(seen.r, seen.b), 0.004));

/** Slope across, slope down and depth of the crags at a place, laid in the direction the ground falls. (Down it they are told by the metres one climbs as well as by those on the map: by the
 *  map alone each of them ran on unchanged from the brink of a wall to its foot, and all of Half Dome's great face hung in folds like a curtain.) */
function crags(map: THREE.Texture, p: N, n: N): N {
  const S = 16;
  const turn = atan(n.z, n.x).div(Math.PI * 2).mul(S).toVar(); // which way is down, in sixteenths
  // an even and an odd direction, each changed only while it does not show
  const even = floor(turn.mul(0.5).add(0.5)).mul(2).toVar(), odd = floor(turn.mul(0.5)).mul(2).add(1).toVar();
  const w = abs(turn.sub(even)).clamp(0, 1);
  const lay = (k: N) => {
    const a = k.mul((Math.PI * 2) / S), c = cos(a), s = sin(a);
    const uv = vec2(dot(p.xz, vec2(s, c.negate())), dot(p.xz, vec2(c, s)).sub(p.y));
    const at = (size: number) => texture(map, uv.div(size).add(mod(k.add(S), S).mul(0.37))).rgb.sub(0.5);
    return at(1300).add(at(290));
  };
  return mix(lay(even), lay(odd), w).mul(vec3(2, 2, 2));
}

/** metres: how deep the look goes into short grass */
const FLEECE = 0.055;

function groundMaterial(mat: THREE.MeshStandardNodeMaterial, g: RingMesh, colour: THREE.Texture, normal: THREE.DataTexture, L: Layers, marks: THREE.Texture | null, bed: N, finer: Relief | null, crisp: boolean, stone: Stone | null, afar: Afar | null, lying: Floor | null, grain: Grain | null, wild: Afar | null, sward = lying): void {
  const { half } = g.skin, cn = g.skin.classes.n;
  const uvIn = (r: Ring) => (p: N) => p.sub(vec2(r.cx - r.half, r.cz - r.half)).div(r.half * 2);
  const uvOf = uvIn(g.skin), own = uvIn(g.ring);
  const tiles = uniformArray(TILE, 'float') as N; // a texture would be one too many: a stage may have sixteen

  // the colour is worked out first and leaves the rest for the lighting to pick up
  const pN = property('vec3', 'gN'), pR = property('float', 'gR'), pS = property('float', 'gS'), pM = property('float', 'gM'), pC = property('vec3', 'gC');
  // (not where a finer ring lies in it: the same is asked in the colour, which has the place at hand)
  const { cx, cz, ends } = g.ring as Square, over: N = ends ? max(abs(positionWorld.x.sub(cx)), abs(positionWorld.z.sub(cz))).greaterThan(upto(g.ring) + 0.1) : null;
  solid(mat, g.inner.map((o) => max(abs(positionWorld.x.sub(o.cx)), abs(positionWorld.z.sub(o.cz))).greaterThanEqual(upto(o))).concat(over ? [over.not()] : []).reduce<N>((a, b) => (a ? a.and(b) : b), null));
  mat.colorNode = Fn(() => {
    const p = positionWorld.toVar();
    const uv = uvOf(p.xz).toVar();
    for (const o of g.inner) {
      If(max(abs(p.x.sub(o.cx)), abs(p.z.sub(o.cz))).lessThan(upto(o)), () => { Discard(); });
    }
    if (ends) If(max(abs(p.x.sub(cx)), abs(p.z.sub(cz))).greaterThan(upto(g.ring) + 0.1), () => { Discard(); });
    const lies = g.skin === g.ring ? uv : own(p.xz).toVar(), nt = texture(normal, lies).toVar();
    const nx = nt.x.mul(2).sub(1), nz = nt.y.mul(2).sub(1);
    const flat = normalize(vec3(nx, max(oneMinus(nx.mul(nx)).sub(nz.mul(nz)), 0.02).sqrt(), nz)).toVar();
    const known = finer?.fine ? finer.within(p.xz).toVar() : float(0); // where a finer survey says which way the ground faces
    const laid_ = finer ? finer.lay(p.xz, flat, nt.z, known) : { n: flat, sky: nt.z };
    const n = laid_.n.toVar(), open = laid_.sky.toVar();
    const dist = length(p.sub(cameraPosition)).toVar();

    // which two materials meet here, and where between them
    // (grass creeps over soil and gravel spills into grass; only what is laid by hand keeps its line)
    // (a pace this way or that shows only near by: the rings past four kilometres have none)
    const stray = g.index > 1 ? vec2(0) : vec2(texture(noiseTexture(), p.xz.div(5.3)).b, texture(noiseTexture(), p.xz.div(5.3).add(0.37)).b).sub(0.5).add(vec2(texture(noiseTexture(), p.xz.div(1.1)).b, texture(noiseTexture(), p.xz.div(1.1).add(0.61)).b).sub(0.5).mul(0.14));
    const here = g.classNode(floor(uv.mul(cn))).toVar();
    const laid = max(max(step(abs(here.sub(3.5)), 0.6), step(abs(here.sub(12.5)), 0.6)), step(13.5, here));
    // (and where a square of the map is wide, as wide as that, or its steps show from miles away)
    const step_ = (half * 2) / cn, far_ = (by: number, at: number) => { const q = p.xz.div(step_ * by).add(at); return vec2(texture(noiseTexture(), q.div(8)).r, texture(noiseTexture(), q.div(8).add(0.43)).g).sub(0.5); };
    const loose_ = step_ > 3 ? far_(5.7, 0.2).mul(step_ * 2.2).add(far_(1.9, 0.7).mul(step_ * 1.3)).mul(oneMinus(laid)) : vec2(0);
    const astray = stray.mul(mix(float(1.4), float(0.25), laid)).add(loose_).div(half * 2).toVar();
    const f = uv.add(astray).mul(cn).sub(0.5).toVar(), i0 = floor(f), t = fract(f).toVar();
    const id = (a: number, b: number) => g.classNode(ivec2(i0).add(ivec2(a, b)));
    const a = id(0, 0).toVar(), b = id(1, 0).toVar(), c = id(0, 1).toVar(), d = id(1, 1).toVar();
    const wa = oneMinus(t.x).mul(oneMinus(t.y)), wb = t.x.mul(oneMinus(t.y)), wc = oneMinus(t.x).mul(t.y), wd = t.x.mul(t.y);
    const main = select(t.y.lessThan(0.5), select(t.x.lessThan(0.5), a, b), select(t.x.lessThan(0.5), c, d)).toVar();
    const same = (q: N) => step(abs(q.sub(main)), 0.5);
    const w = wa.mul(same(a)).add(wb.mul(same(b))).add(wc.mul(same(c))).add(wd.mul(same(d))).toVar();
    const other = select(same(a).lessThan(0.5), a, select(same(b).lessThan(0.5), b, select(same(c).lessThan(0.5), c, d))).toVar();
    // a town's streets go on past the near ring: tar as far as its edge, then a sidewalk. (The square of tar that the map has for them is eight metres wide)
    const px = g.streets && length(dFdx(p.xz)).add(length(dFdy(p.xz))).mul(0.5).toVar(), edge = g.streets && g.streets.edge(uv).toVar();
    if (px && edge) {
      If(edge.lessThan(ASKED), () => {
        const pave = (q: N) => q.assign(select(abs(q.sub(3)).lessThan(0.5), float(4), q));
        pave(main); pave(other);
        If(edge.lessThan(SIDEWALK / 2), () => {
          const on = edge.lessThan(0);
          main.assign(select(on, float(3), float(4)));
          other.assign(select(on, float(4), float(3)));
          w.assign(abs(edge).div(max(px, 0.08)).add(0.5).min(1));
        }).ElseIf(edge.lessThan(SIDEWALK), () => {
          other.assign(main);
          main.assign(4);
          w.assign(float(SIDEWALK).sub(edge).div(max(px, 0.3)).add(0.5).min(1));
        });
        here.assign(main);
      });
    }

    const near = smoothstep(420, 30, dist).toVar(), mid = smoothstep(3500, 300, dist).toVar();
    // what is steep is dressed from the side: north to south or east to west, whichever faces it
    const side = normalize(vec3(n.z, 0, n.x.negate()).add(vec3(1e-4, 0, 0)));
    const rag = g.index > 1 ? float(0) : texture(noiseTexture(), p.xz.add(p.y.mul(0.7)).div(2.3)).b.sub(0.5).toVar(), ax = abs(n.x), az = abs(n.z);
    // (a step of a foot or two in a lawn is a bank of turf, which only a survey finer than the ring's own shows as steep: no rock lies open in it)
    const leans = mix(n.y, max(n.y, flat.y), step(abs(here.sub(1)), 0.5)); // 1: GRASS
    const wall = smoothstep(0.84, 0.70, leans.add(rag.mul(0.12))).toVar(), east = step(az.add(rag.mul(0.12)), ax).toVar();
    const up_ = (q: N) => mix(vec2(q.x, q.y.negate()), vec2(q.z, q.y.negate()), east);
    const dx = dFdx(p).toVar(), dy = dFdy(p).toVar();
    const spots = [p.xz, up_(p)].map((q) => q.toVar()), sx = [dx.xz, up_(dx)].map((q) => q.toVar()), sy = [dy.xz, up_(dy)].map((q) => q.toVar());
    // where only one of the two is seen the other is not looked up
    const k = smoothstep(0.3, 0.7, oneMinus(w)).mul(step(w, 0.999)).toVar();
    if (g.index === 0) { const trod = (q: N): N => max(step(abs(q.sub(3.5)), 0.6), step(abs(q.sub(7)), 0.5)); walked.assign(mix(trod(main), trod(other), k)); } // tar, paving and gravel, where there is a path at all
    if (g.index === 0) { // What the houses hide of the sky the finish takes from all that lies between them. Said here too, bare paving in an alley was ten times as dark as the slabs and the tar beside it.
      const hard = (q: N): N => max(step(abs(q.sub(3.5)), 0.6), step(abs(q.sub(12)), 0.5));
      open.assign(mix(open, float(1), mix(hard(main), hard(other), k).mul(hollowed)));
    }
    const near_ = smoothstep(90, 25, dist).toVar(), shaded = smoothstep(50, 12, dist).toVar(), both = near_.mul(k).mul(oneMinus(k)).greaterThan(0.003).toVar(), ray = normalize(p.sub(cameraPosition)).toVar();
    // (from the side the shade between the blades is behind the next one; whoever looks down sees the turf's own top, and past the thick of the tufts there is nothing else to see)
    const over_ = smoothstep(0.05, 0.18, dot(ray, n).negate()).mul(smoothstep(2, 9, dist).mul(0.5).add(0.5)).mul(ABOVE).toVar();
    // (one side of the two by its weight, pick.ts, or both)
    const steep = chance.on ? step(dice(0), wall).toVar() : wall;
    // (beyond the near ring what lies on the ground is looked up only about the eye: most of it is seen from far off)
    const still = float(1).toVar(), by = (is: N): N => (g.index === 0 ? is : is.and(still.greaterThan(0.001)));
    if (g.index > 0) still.assign(smoothstep(260, 120, dist));
    // the gravel of a road's shoulder is crushed fine
    const wayside = float(0).toVar();
    if (lying?.verges && g.index < 2) If(max(step(abs(main.sub(7)), 0.5), step(abs(other.sub(7)), 0.5)).mul(near_).greaterThan(0.003), () => {
      for (let q = 0; q < 8; q += g.index ? 2 : 1) { // (out there a square of the map is eight metres wide, and the next one is near enough)
        const r = g.index ? 8 : q % 2 ? 4 : 2, at = uv.add(vec2(Math.cos(q * 0.785) * r, Math.sin(q * 0.785) * r).div(half * 2));
        wayside.assign(max(wayside, step(abs(textureLoad(g.classTex, ivec2(floor(at.mul(cn))).clamp(ivec2(0), ivec2(cn - 1)), int(0)).r.mul(255).sub(3)), 0.5)));
      }
      if (!lying.lanes) return;
      const shore = float(0).toVar();
      for (let q = 0; q < 16; q++) {
        const r = q % 2 ? 24 : 12, at = uv.add(vec2(Math.cos(q * 0.393) * r, Math.sin(q * 0.393) * r).div(half * 2));
        shore.assign(max(shore, step(abs(textureLoad(g.classTex, ivec2(floor(at.mul(cn))).clamp(ivec2(0), ivec2(cn - 1)), int(0)).r.mul(255).sub(11)), 0.5)));
      }
      wayside.assign(max(wayside, oneMinus(shore)));
    });
    const layer = (cls: N, on: N) => {
      const tint = vec3(0).toVar(), rel = vec4(0).toVar(), rough = float(0).toVar(), high = float(0.5).toVar(), self = vec4(0).toVar();
      If(on, () => {
        const q = select(abs(cls.sub(11)).lessThan(0.5), bed, cls).toVar(); // a bed is the sand or the stones of its shore
        const s = tiles.element(int(q)).toVar();
        const old = (i: number, share: N) => {
          if (g.index > 1 ? grain : g.index > 0 && lying && grain) { // (rock, snow and what lies on the ground have taken the two places these would need: no more than a speckle is left for roads and squares out there)
            // (two sizes, turned against each other: one alone, less than a pace wide, came back in rows, and the ground was a quilt as far as one could see)
            const q = spots[i], fine = texture(noiseTexture(), vec2(q.x.mul(0.8).sub(q.y.mul(0.6)), q.x.mul(0.6).add(q.y.mul(0.8))).div(2.3)).rgb, wide = texture(noiseTexture(), q.div(7.9)).rgb;
            // (and close by its grit, gone again before anybody could see that it comes back)
            const grit = texture(noiseTexture(), q.div(0.71)).a.sub(0.5).mul(smoothstep(22, 5, dist)), still_ = select(abs(cls.sub(3.5)).lessThan(1), float(0.5), float(1)); // (what was laid is evener than what lies there)
            tint.addAssign(fine.g.sub(0.5).mul(0.4).add(wide.b.sub(0.5).mul(0.2)).mul(near).mul(still_).add(grit.mul(0.7)).add(1).mul(share));
            rough.addAssign(share.mul(0.9));
            return;
          }
          // (what is seen from too far off to show is not looked up: the finer look ends at 420 metres, the coarser at 3,500)
          const cuv = spots[i].div(s), gx = sx[i].div(s), gy = sy[i].div(s), t = vec3(1).toVar(), r = vec2(0).toVar(), matt = float(0.9).toVar();
          If(mid.greaterThan(0.002), () => {
            const B = sampleLayer(L, cuv.mul(0.137).add(0.31), int(q), [gx.mul(0.137), gy.mul(0.137)]);
            // (what was laid has one size: slabs, setts or boards seven times as large over the real ones are a dark net, and a flat yard looks like cloth)
            const wild = mid.mul(min(abs(q.sub(4)), min(abs(q.sub(12)), abs(q.sub(15)))).min(1)).toVar();
            t.assign(mix(vec3(1), B.tint, wild.mul(0.6)));
            r.assign(B.relief.xy.mul(wild).mul(0.28));
            If(near.greaterThan(0.002), () => {
              const A = sampleLayer(L, cuv, int(q), [gx, gy]);
              t.mulAssign(mix(vec3(1), A.tint, near));
              r.addAssign(A.relief.xy.mul(near));
              matt.assign(mix(float(0.9), A.relief.z, near));
            });
          });
          const lean = r.mul(share).mul(i ? select(q.lessThan(0.5), float(0.45), float(1)) : 1); // (a bank of earth is smoothed by every rain)
          tint.addAssign(t.mul(share));
          rel.addAssign(i ? vec4(0, 0, lean) : vec4(lean, 0, 0));
          rough.addAssign(matt.mul(share));
        };
        If(oneMinus(steep).greaterThan(0.004), () => {
          if (!lying) return old(0, oneMinus(steep));
          If(by(lying.lies(q).greaterThan(0.5)), () => {
            const e = lying.verges ? lying.verge(q, wayside).toVar() : q, g = lying.read(e, p.xz, dx.xz, dy.xz, ray), share = oneMinus(steep);
            tint.addAssign(mix(vec3(1), g.tint.mul(mix(vec3(0.42, 0.46, 0.55), vec3(1), g.lit)).mul(mix(float(1), lying.shade(q), shaded.mul(oneMinus(over_)))), still).mul(share)); // (what the sun cannot reach has the sky)
            rel.addAssign(vec4(g.lean.mul(share).mul(still), 0, 0));
            rough.addAssign(g.rough.mul(share));
            high.assign(g.high);
            self.assign(vec4(g.own, lying.say(q).mul(near_).mul(share)));
          }).Else(() => old(0, oneMinus(steep)));
        });
        If(steep.greaterThan(0.004), () => {
          if (!lying) return old(1, steep);
          // earth is earth on a bank too; what lies loose on it does not stay there
          const e = lying.bank(q).toVar();
          If(by(lying.lies(e).greaterThan(0.5)), () => {
            const g = lying.read(e, spots[1], sx[1], sy[1], vec3(0, -1, 0));
            tint.addAssign(mix(vec3(1), g.tint, still).mul(steep));
            rel.addAssign(vec4(0, 0, g.lean.mul(steep).mul(0.7).mul(still)));
            rough.addAssign(g.rough.mul(steep));
            self.assign(mix(self, vec4(g.own, lying.say(e).mul(near_)), steep));
          }).Else(() => old(1, steep));
        });
      });
      return { tint, rel, rough, high, self };
    };
    // and one kind of the two, but where the eye is near enough to see which lies on top
    const M = layer(chance.on ? select(both.not().and(dice(1).lessThan(k)), other, main) : main, w.greaterThanEqual(0)), O = layer(other, chance.on ? both : k.greaterThan(0.002));
    if (chance.on) k.assign(select(both, k, float(0)));
    if (lying) k.assign(clamp(k.add(O.high.sub(M.high).mul(k.mul(oneMinus(k)).mul(2.4)).mul(near_)), 0, 1)); // the higher of the two lies on top
    const tint = mix(M.tint, O.tint, k).toVar(), rel = mix(M.rel, O.rel, k).toVar();
    const rough = mix(M.rough, O.rough, k).toVar(), hides = float(1).toVar(), turns = vec3(0).toVar();

    // (with its height in it, twice over and each time another way: laid out on the map alone, a patch on a wall is a stripe from its brink to its foot)
    const big = texture(noiseTexture(), p.xz.add(p.y.mul(vec2(0.8, -0.6))).div(97)).r.sub(0.5).mul(0.22).add(texture(noiseTexture(), p.xz.add(p.y.mul(vec2(0.5, 0.8))).div(23)).b.sub(0.5).mul(0.12)).mul(mid).add(1);
    // (its rim gives up its finer grain in patches, so that no line shows where the next ring takes over)
    const rim = g.index === 0 ? smoothstep(110, 10, float(half).sub(max(abs(p.x.sub(g.skin.cx)), abs(p.z.sub(g.skin.cz)))).add(texture(noiseTexture(), p.xz.div(61)).b.sub(0.5).mul(130))) : float(0);
    const seen = texture(colour, uv.add(astray)).bias(rim.mul(2.4)).rgb.toVar(); // the colour goes with its kind of ground, whichever way that has crept
    if (afar?.column && g.ring.cell <= 8) {
      // Red rock ends at pale rubble within a pace. In the colours it is a glow some metres wide, for what sees from above blurs the two; here each side takes its own as far as a ragged line.
      // (`hue`: how red a colour is, whatever light it has)
      const hue = (c: N): N => c.r.sub(c.b).div(c.r.add(c.g).add(c.b).max(0.01)), by = (v: N): N => (texture(colour, uv.add(astray).add(v.div(half * 2))) as N).level(0).rgb, d = 5;
      If(dist.lessThan(2600), () => {
        const lean = vec2(hue(by(vec2(d, 0))).sub(hue(by(vec2(-d, 0)))), hue(by(vec2(0, d))).sub(hue(by(vec2(0, -d))))).toVar(), much = length(lean).toVar();
        If(much.greaterThan(0.05), () => {
          const way = lean.div(much).mul(d * 1.3).toVar(), more = by(way).toVar(), less = by(way.negate()).toVar(), lo = hue(less).toVar(), wander = texture(noiseTexture(), p.xz.div(29)).g.sub(0.5).mul(0.9).add(texture(noiseTexture(), p.xz.div(5.3)).r.sub(0.5).mul(0.6));
          const at = hue(seen).sub(lo).div(max(hue(more).sub(lo), 0.02)).add(wander).toVar(), soft = smoothstep(0.3, 3, length(dx).max(length(dy))).mul(0.4).add(0.06);
          seen.assign(mix(seen, mix(less, more, smoothstep(float(0.5).sub(soft), float(0.5).add(soft), at)), smoothstep(0.05, 0.1, much)));
        });
      });
    }
    const lain = vec4(seen, 1).toVar(), gully = float(0).toVar(); // as it was seen, with its snow
    // (what is laid, wooded or under water has no such patches)
    const open_ = (q: number) => step(abs(main.sub(q)), 0.5), wintry = open_(0).add(open_(1)).add(open_(6)).add(open_(7)).add(open_(9)).add(open_(10)).min(1).toVar();
    if (wild?.snow) {
      const off = smoothstep(60, 260, dist).mul(wintry).toVar();
      seen.assign(patches(wild.snow, p, seen, float(0), float(1), float(0), float(1), off).bare);
    }
    const built = grain && has('grain') && has('body') && grain.sun && bedded(grain.nature) ? grain.nature : undefined;
    if (grain && has('grain')) {
      // bare rock, and whatever is too steep to be anything else, is the stone of the place, but for what was seen to be green
      // (and near by, where the builder could tell a bank of earth from rock, earth stays earth)
      const is = (q: number) => step(abs(main.sub(q)), 0.5), wood = g.index === 0 ? max(is(2), is(9)).max(is(0)) : max(is(2), is(9));
      const at = texture(noiseTexture(), p.xz.div(9)).g.sub(0.5).mul(0.1), grown = smoothstep(1.02, 1.12, green(seen));
      const on = max(is(6), smoothstep(0.80, 0.68, n.y.add(at)).mul(oneMinus(wood)).mul(oneMinus(grown))).mul(oneMinus(laid)).toVar();
      If(on.greaterThan(0.02), () => {
        const foot = max(length(dx), length(dy)).mul(0.5).add(length(dx).min(length(dy)).mul(0.5)).toVar();
        // A picture of a wall is right on what is steep. Laid on a slope it was clay with streaks combed along it: there the beds themselves come up, one after another, as ledges (body.ts)
        const slack = built ? smoothstep(0.62, 0.8, n.y).toVar() : undefined, B = built && body(p, n, foot, built, grain.sun, on.mul(slack!)), stands = B?.n ?? n;
        const r = grain.lay({ p, n: stands, ground: true, built: slack }, dx, dy, foot, float(0), null);
        if (B) { r.tint.mulAssign(B.tint.mul(mix(vec3(0.42, 0.46, 0.55), vec3(1), B.lit))); r.open.mulAssign(B.open); } // (what the sun cannot reach has the sky)
        tint.assign(mix(tint, r.tint, on));
        rel.mulAssign(oneMinus(on));
        rough.assign(mix(rough, r.rough, on));
        hides.assign(mix(float(1), r.open, on));
        turns.assign(r.grad.sub(stands.mul(dot(r.grad, stands))).add(n.sub(stands)).mul(on));
      });
    }
    // over a wood the picture from above shows crowns; what lies beneath them has a colour of its own
    const base = (finer ? finer.colour(p.xz, seen) : seen).toVar();
    if (px && edge) {
      // Between a town's houses the picture from above has mixed ten metres of slabs, roofs and lawns to one olive, and the ground was mud from wall to wall. Where it leans to green (bare soil: nearly everywhere) there is a lawn,
      // with an edge; the rest is laid, and grey; and what one walks on is paler than either.
      const bare = step(abs(here), 0.5).toVar(), court = step(abs(here.sub(4)), 0.5).add(bare).mul(clamp(edge.sub(SIDEWALK).div(max(px, 0.3)).add(0.5), 0, 1)).toVar(), light = seen.dot(vec3(0.3, 0.6, 0.1)).toVar();
      const ragged = texture(noiseTexture(), p.xz.div(31)).b.sub(0.5).mul(0.07), lawn = smoothstep(1.075, 1.1, seen.g.div(seen.r.add(seen.b).mul(0.5).max(0.004)).add(ragged).add(bare.mul(0.05)));
      base.assign(mix(base, mix(vec3(1.2, 1.17, 1.1), vec3(0.42, 0.52, 0.27), lawn).mul(light), court.mul(0.85)));
      base.assign(mix(base, vec3(0.235, 0.226, 0.208).mul(light.mul(2).add(0.7)), clamp(float(SIDEWALK).sub(edge).div(max(px, 0.08)).add(0.5), 0, 1).mul(0.8)));
      // worn tar: its lanes paler than the gutter, and here and there a patch that is newer
      const old = texture(noiseTexture(), p.xz.div(41)).b.sub(0.5).mul(0.2).add(smoothstep(-0.2, -1.8, edge).mul(0.16)).add(0.88).sub(smoothstep(0.71, 0.74, texture(noiseTexture(), p.xz.div(67).add(0.31)).r).mul(0.14)).mul(mid).add(oneMinus(mid));
      base.assign(mix(base, vec3(...(g.streets!.tar as [number, number, number])).mul(old), clamp(float(0.5).sub(edge.div(max(px, 0.08))), 0, 1)));
    }
    const col = (lying ? mix(mix(base, M.self.rgb, M.self.a), mix(base, O.self.rgb, O.self.a), k) : base).mul(tint).mul(big).toVar();
    // too far off for tufts it has their colour all the same
    // (and where nothing lies on the ground for want of textures too, or the near square stands in the land like a lawn with ruled edges)
    if (sward) {
      const off = smoothstep(95, 215, dist).max(over_.max(smoothstep(0.004, 0.05, dot(ray, n).negate()).mul(smoothstep(6, 14, dist)).mul(ABOVE) /* (a mown lawn has no tufts beyond a few steps, however flat one looks along it) */).mul(sward.closes(main))).max(sward.gone(main, min(length(dx), length(dy))).mul(ABOVE)).mul(smoothstep(0.35, 0.62, n.y)).toVar();
      If(off.greaterThan(0.004), () => { col.assign(mix(col, col.mul(sward.clothed(main, seen, dot(ray, n).negate()).div(max(seen, vec3(0.002)))), off)); });
    }
    // Short grass is a fleece: the look goes down through its tips a few steps at a time and stops at the first blade that stands in its way, so tips are light, the gaps between them dark, and all of it stands up.
    // (as tufts beyond a few paces it was dashes on a sheet, and as a picture lying flat it was the sheet)
    if (lying && g.index === 0) {
      const fleece = same(float(1)).mul(smoothstep(75, 30, dist)).mul(smoothstep(0.03, 0.10, dot(ray, n).negate())).mul(smoothstep(0.35, 0.62, n.y)).mul(ABOVE).toVar();
      If(fleece.greaterThan(0.01), () => {
        // its grain is two or three dots wide however far off it lies, and as high as it is wide: coarser for every doubling of the way, one size going over into the next (one size for all of it was a smear across the slope from ten steps on)
        const away = log2(max(min(length(dx), length(dy)).mul(90), 0.5)).toVar(), fine = floor(away).toVar(), over = smoothstep(0.15, 0.85, away.sub(fine)).toVar(), wide = pow(float(2), fine).toVar();
        const flat = length(ray.xz).max(0.02), lie = ray.xz.div(flat).mul(min(flat.div(max(abs(ray.y), 0.05)).mul(FLEECE), 0.17)).mul(wide.mul(over.add(1))).toVar(), left = float(1).toVar(), lit = float(0).toVar(), steps = 6;
        for (let i = 0; i < steps; i++) {
          const h = 1 - (i + 0.5) / steps, q = p.xz.sub(lie.mul(h)).toVar();
          const tip = mix(texture(noiseTexture(), q.div(wide)).level(1).b, texture(noiseTexture(), q.div(wide.mul(2))).level(1).b, over).sub(0.5).mul(1.9).add(0.52);
          const hit = smoothstep(h - 0.12, h + 0.12, tip).mul(left).toVar();
          lit.addAssign(hit.mul(0.40 + 1.15 * h)); left.subAssign(hit);
        }
        const tuft = texture(noiseTexture(), p.xz.div(2.3).add(0.61)).rg.toVar(), clump = tuft.g.sub(0.5).mul(0.26).add(texture(noiseTexture(), p.xz.div(3.7).add(0.61)).r.sub(0.5).mul(0.30)).add(1);
        // a hand's breadth or two of it is yellower than the next, and some blades are straw
        col.mulAssign(mix(vec3(1), mix(vec3(0.95, 1.01, 0.97), vec3(1.10, 1.0, 0.87), smoothstep(0.25, 0.75, tuft.r)), fleece));
        col.mulAssign(mix(float(1), lit.add(left.mul(0.34)).div(0.95).mul(clump), fleece));
      });
    }
    // worn turf shows the earth that feet have dried, paler and browner than what lies in the dark under a closed one
    if (lying) {
      const walked = same(float(1)).mul(shaded).mul(smoothstep(0.95, 1.10, seen.g.div(max(seen.r, 0.004)))).toVar();
      If(walked.greaterThan(0.01), () => {
        const n1 = texture(noiseTexture(), p.xz.div(WALKED.wide).add(WALKED.on)), n2 = texture(noiseTexture(), p.xz.div(WALKED.fine)), on = worn(n1, n2).mul(walked).mul(over_.mul(-0.88).add(1));
        col.mulAssign(mix(vec3(1), lawns(n1, n2).mul(1.32), over_));
        col.assign(mix(col, vec3(1.32, 0.98, 0.66).mul(col.dot(vec3(0.3, 0.6, 0.1)).mul(1.7).clamp(0.05, 0.13)), on.mul(0.85)));
      });
    }
    // gravel is stone, whatever little grows in it that the picture from the air has mixed with it: green in it goes grey,
    // while the warm rubble of a sandstone or an ochre limestone keeps its rock's own hue
    const stones = step(abs(here.sub(7)), 0.5).toVar();
    col.assign(mix(col, vec3(1.01, 1, 0.985).mul(col.dot(vec3(0.3, 0.6, 0.1))), stones.mul(near).mul(smoothstep(1.20, 1.07, col.r.div(max(col.g, 0.004)))).mul(0.7)));
    // and past the last one drawn by itself they are still told apart, as light and dark no broader than a pixel or two. The eye looks
    // along the ground, so a pixel is long and narrow: as wide as it is narrow is how fine they are, and three looks go down its length
    const told = stones.mul(smoothstep(16, 45, dist)).mul(smoothstep(900, 350, dist)).toVar();
    // the open slopes of a dry land have rubble and single bushes on them for as far as one can see, here close and there thin: without them they are suede
    if (afar?.column) told.assign(max(told, smoothstep(180, 500, dist).mul(smoothstep(14000, 7000, dist)).mul(smoothstep(0.70, 0.84, n.y)).mul(smoothstep(0.25, 0.75, texture(noiseTexture(), p.xz.div(410)).g).mul(0.7).add(0.35))));
    If(told.greaterThan(0.01), () => {
      const flat = length(dx.xz).lessThan(length(dy.xz)), slim = select(flat, dx.xz, dy.xz), long = select(flat, dy.xz, dx.xz).toVar();
      const wide = log2(clamp(length(slim).mul(1.1), 0.03, afar?.column ? 3.5 : 1.2)).toVar(), whole = floor(wide).toVar();
      const at = (l: N) => { const t = exp2(l).mul(256), look = (k: number) => texture(noiseTexture(), p.xz.add(long.mul(k)).div(t)).level(0).a; return look(-0.33).add(look(0)).add(look(0.33)).div(3).sub(0.5); };
      const grain = mix(at(whole), at(whole.add(1)), fract(wide)).toVar();
      col.mulAssign(min(grain, grain.mul(2.9)).add(0.04).mul(told).add(1)); // what shows is the dark between them, more than any bright stone
    });
    if (px && edge) { // the kerb, a hand wide, and the gutter that lies in its shade
      const by = smoothstep(0.35, 0.12, px).toVar(), line = (a: number, b: number) => smoothstep(a - 0.05, a + 0.03, edge).mul(smoothstep(b + 0.05, b - 0.03, edge)).mul(by);
      col.assign(mix(col, vec3(0.34, 0.33, 0.31), line(0, 0.16).mul(0.8)));
      col.mulAssign(oneMinus(line(-0.22, 0).mul(0.45)));
    }
    if (marks) {
      const m = texture(marks, uv).mul(crisp ? smoothstep(120, 190, dist) : float(1)).toVar(); // near by it is laid as strips (paving.ts)
      const worn = smoothstep(0.25, 0.65, texture(noiseTexture(), p.xz.div(3.1)).b).mul(0.5).add(0.5);
      col.assign(mix(col, vec3(0.62, 0.62, 0.60), m.r.mul(worn).mul(0.85)));
      col.assign(mix(col, vec3(0.60, 0.36, 0.05), m.g.mul(worn).mul(0.85)));
    }
    const up = n.toVar(), chute = float(0).toVar(), opens = float(0).toVar(), timber = same(float(2)).toVar();
    if (g.index > 0 && !(stone && grain) && has('crags')) { // (the photographed stone takes its place among sixteen textures)
      // the survey has a point every 8 to 30 metres; between them, steep ground is cut by gullies that run the way it falls
      const cut = smoothstep(0.97, 0.80, n.y).mul(select(same(float(2)).greaterThan(0.5), float(0.3), float(1))).mul(known.mul(-0.75).add(1)).mul(afar?.massive ? smoothstep(0.25, 0.7, n.y) : float(1)).toVar(); // woods hide most of it (and a wall of one stone has none: what cuts it are its clefts, afar.ts)
      If(n.y.lessThan(0.97), () => {
        const c = crags(L.crag, p, n).toVar();
        up.assign(normalize(n.sub(side.mul(c.x).add(normalize(cross(side, n)).mul(c.y)).mul(cut.mul(0.9)))));
        col.mulAssign(c.z.mul(cut).mul(0.8).add(1));
        gully.assign(c.z.mul(cut).negate());
        chute.assign(c.z.negate().mul(smoothstep(0.97, 0.80, n.y)));
      });
    }
    if (stone && has('stone')) {
      // a wall too far off to have a mesh of its own (cliffs.ts) is the same rock as those that have one
      const S = stone.doc, broad = texture(normal, lies).level(Math.max(0, Math.log2((25 * (S.px ?? 0.05)) / g.ring.cell))).rg.sub(0.5);
      const on = smoothstep(0.76, 0.52, n.y).mul(select(same(float(2)).greaterThan(0.5), float(0.25), float(1))).mul(smoothstep(1.12, 1.02, green(seen))).toVar();
      If(on.greaterThan(0.004), () => {
        const face = readStone(S, stone.seen, p, broad, n, [dx, dy]);
        col.mulAssign(mix(vec3(1), face.col, on));
        up.assign(normalize(up.add(face.tilt.mul(on))));
        open.mulAssign(mix(float(1), face.open, on.mul(0.8)));
      });
    }
    if (afar && has('afar')) {
      // (a steep bank under grass is no wall: no cleft runs through it, or it is a black hole in a green hill)
      // (nor through a knob of a few paces on a slope: a wall is steep over a hundred metres and more)
      const sod = smoothstep(1.15, 1.4, seen.g.div(max(seen.r, 0.004))).mul(smoothstep(0.42, 0.55, n.y)), wall = smoothstep(0.38, 0.58, length(texture(normal, lies).level(Math.log2(130 / g.ring.cell)).rg.sub(0.5)).mul(2));
      const bare = smoothstep(0.86, 0.66, n.y).mul(afar.massive ? sod.oneMinus().mul(wall) : 1).toVar(), on = smoothstep(0.96, 0.86, n.y).mul(select(same(float(2)).greaterThan(0.5), float(0.25), float(1))).mul(smoothstep(60, 220, dist));
      const far = afar.read(p, n, nt.w.mul(255).sub(128).mul(afar.reach / 127), dx, dy, bare, on);
      col.mulAssign(far.tint);
      up.assign(normalize(up.sub(far.grad)));
      open.mulAssign(far.open);
    }
    if (wild && !wild.whole && g.ring.cell <= 8 && !built && has('slabs')) { // bare rock one can walk on is a beach from afar, unless its beds and joints are drawn
      const foot = max(length(dx), length(dy)).mul(0.5).add(length(dx).min(length(dy)).mul(0.5));
      const flat = slabs(p, n, foot, same(float(6)).mul(smoothstep(0.66, 0.8, n.y)).mul(smoothstep(16, 55, dist)).mul(smoothstep(1.12, 1.02, green(seen))));
      col.mulAssign(flat.tint);
      up.assign(normalize(up.add(flat.tilt)));
      open.mulAssign(flat.open);
    }
    // which way the slope falls on the whole, over a hundred metres and more, and how far this spot lies in a hollow of it
    const whole = texture(normal, lies).level(Math.max(0, Math.log2(130 / g.ring.cell))).toVar(), sunk = texture(normal, lies).level(3).z.sub(nt.z).toVar(), down = g.index > 0 ? downhill(p.xz, vec3(whole.x.sub(0.5), 0, whole.y.sub(0.5))) : undefined;
    if (afar && !afar.column && has('turf')) { // the green on a mountain wall has edges
      const foot = max(length(dx), length(dy)).mul(0.5).add(length(dx).min(length(dy)).mul(0.5)), on = smoothstep(150, 420, dist).mul(smoothstep(0.93, 0.82, n.y)).mul(same(float(2)).oneMinus()).mul(wintry);
      col.assign(turf(p, col, n.y.sub(up.y), up.y, gully.add(sunk), foot, on, down));
    }
    // a snowy mountainside is lit by the snow across from it too: a fifth of what a slope faces is other white slopes, and that adds up to 1 / (1 - 0.82 / 5)
    const drifts = wild?.snow ? vec3(...wild.snow.white).mul(mix(float(1), float(1.2), smoothstep(0.97, 0.85, n.y))) : null;
    if (wild?.snow) {
      const off = smoothstep(60, 260, dist).mul(wintry).toVar(), foot = max(length(dx), length(dy)).mul(0.5).add(length(dx).min(length(dy)).mul(0.5));
      const lies_ = patches(wild.snow, p, lain.rgb, n.y.sub(up.y), up.y, gully.add(sunk), foot, off, down);
      col.assign(mix(col, drifts!, lies_.snow));
      up.assign(normalize(mix(up, n, lies_.snow.mul(0.7)))); // it fills the cracks it lies in
      open.assign(mix(open, open.max(0.93), lies_.snow)); // (and white hollows light themselves)
    }
    if (wild && has('glades') && g.index === 2 && !['tropic', 'desert'].includes(wild.climate) && !afar?.column) { // (a rainforest has no holes, and the bare ground of layered rock has its layers' colours)
      const foot = max(length(dx), length(dy)).mul(0.5).add(length(dx).min(length(dy)).mul(0.5));
      const among = same(float(1)).add(same(float(10))).min(1).toVar(), about = texture(colour, uv).level(4).rgb.toVar();
      const beside = smoothstep(0.105, 0.055, about.dot(vec3(0.3, 0.6, 0.1))).mul(smoothstep(0.95, 0.72, about.b.div(max(about.g, 0.002)))); // (land that is dark all about is wooded, unless it is blue and the sea)
      const w = glades(p, col, lain.rgb, among, chute.add(sunk), foot, max(same(float(2)), among.mul(beside)).mul(smoothstep(0.98, 0.92, n.y)).mul(smoothstep(0.55, 0.68, n.y)), down!, wild.snow);
      const stand = max(same(float(2)), among).toVar();
      opens.assign(w.opens);
      col.assign(mix(col, mix(w.wood, mix(w.ground, drifts ?? w.ground, w.snow), opens), stand));
      timber.assign(stand.mul(step(opens, texture(noiseTexture(), p.xz.div(67)).b.mul(1.2).sub(0.1).clamp(0.08, 0.92)))); // (toward a glade the trees stand further and further apart)
    }
    if (wild && g.index === 2 && has('yonder')) {
      const y = yonder(p, up, cameraPosition, wild.sun, min(length(dx), length(dy)), timber.mul(step(wild.clings ? 0.27 : 0.55, n.y)), same(float(4)).mul(step(0.8, n.y)), col); // (nothing so large stands on a rock face, but in a wet land: photocopy/steepwood.py)
      col.assign(y.col);
      up.assign(y.n);
      open.mulAssign(y.open);
    }
    if (wild && g.index === 1 && has('yonder')) { // where trees of their own stand, what is between them in a wood is more of it, lower and in their shade: painted ground there was green felt with tufts on it
      const y = yonder(p, up, cameraPosition, wild.sun, min(length(dx), length(dy)), timber.mul(step(0.27, n.y)).mul(step(420, dist)), null, col), far = smoothstep(420, 700, dist).toVar();
      col.assign(mix(col, y.col.mul(0.85), far));
      up.assign(normalize(mix(up, y.n, far)));
      open.mulAssign(mix(float(1), y.open, far));
    }
    if (wild && has('scrub')) {
      const foot = max(length(dx), length(dy)).mul(0.5).add(length(dx).min(length(dy)).mul(0.5));
      const fell = scree(wild.sun, p, n, cameraPosition, foot, same(float(7)).mul(smoothstep(0.965, 0.92, n.y)).mul(smoothstep(40, 130, dist)).mul(strewn));
      col.mulAssign(fell.tint);
      up.assign(normalize(mix(up, fell.n, fell.on)));
      const green = smoothstep(0.82, 1.08, seen.g.div(max(seen.r, 0.004)));
      const b = scrub(wild.climate, wild.brush, wild.sun, p, n, cameraPosition, foot, main, green, smoothstep(110, 260, dist).mul(smoothstep(5200, 3000, dist)));
      col.mulAssign(b.tint);
      col.assign(mix(col, wild.brush.now.colour.mul(b.lit).mul(texture(noiseTexture(), p.xz.div(29)).g.mul(0.9).add(0.55)), b.on));
      up.assign(normalize(mix(up, b.n, b.on)));
    }
    // and all grass, seen from too far for its tufts, is mottled by what grows in it: here clover, there bents, there last year's
    // (dry ground keeps the hue it was seen to have)
    const fresh = smoothstep(0.95, 1.12, seen.g.div(max(seen.r, 0.004))).toVar();
    const grassy = same(float(1)).add(same(float(10)).mul(0.7)).add(same(float(13)).mul(0.4)).min(1).mul(smoothstep(18, 60, dist)).toVar();
    If(grassy.greaterThan(0.01), () => {
      const a = texture(noiseTexture(), p.xz.div(7.7)).rgb, b = texture(noiseTexture(), p.xz.div(31).add(0.3)).rgb, c = texture(noiseTexture(), p.xz.div(1.9).add(0.6)).g;
      // (a square of two metres laid over a whole hillside is a woven cloth: from far off its place is taken by one that lies askew and is told apart in patches)
      const wide = smoothstep(110, 320, dist).toVar(), d = texture(noiseTexture(), vec2(p.x.mul(0.81).add(p.z.mul(0.59)), p.z.mul(0.81).sub(p.x.mul(0.59))).div(11.9).add(b.xy.mul(0.35))).g;
      col.mulAssign(mix(a.r, d, wide.mul(0.6)).sub(0.5).mul(0.5).add(mix(c, d, wide).sub(0.5).mul(0.6)).add(b.g.sub(0.5).mul(0.4)).mul(grassy).add(1).max(0.4));
      col.mulAssign(mix(vec3(1), vec3(1.16, 1.02, 0.86), b.r.sub(0.45).mul(2.4).clamp(-0.6, 1).mul(grassy).mul(fresh).mul(0.7)));
    });
    // a steep pasture is all steps a foot or two high, trodden level by sheep or slipped so of itself, and between them it is mossy or worn
    // (each runs nearly level, for some paces, and gives out: when they rose and fell by a man's height and never ended, the bank was sand with ripples in it)
    const turfy = same(float(1)).add(same(float(10)).mul(0.6)).min(1).mul(smoothstep(0.95, 0.84, n.y)).mul(smoothstep(0.42, 0.6, n.y)).toVar();
    If(turfy.greaterThan(0.01), () => {
      const n3 = texture(noiseTexture(), p.xz.div(19)).toVar(), at = p.y.add(n3.r.mul(0.7)).add(n3.g.mul(0.25)).div(0.62).toVar(), ends = smoothstep(0.4, 0.62, texture(noiseTexture(), vec2(p.x.add(p.z.mul(0.6)).div(6.7), at.floor().mul(0.381966).add(p.z.sub(p.x.mul(0.6)).div(13)))).level(1).g), fine = smoothstep(0.55, 0.12, max(abs(dx.y), abs(dy.y)).div(0.62));
      const f = fract(at), tread = smoothstep(0.0, 0.25, f).mul(smoothstep(1.0, 0.6, f)).sub(0.5).mul(fine).mul(smoothstep(0.35, 0.6, n3.b)).mul(ends).mul(turfy).toVar();
      col.mulAssign(tread.mul(0.34).add(1));
      up.assign(normalize(up.add(vec3(0, tread.mul(0.5), 0))));
      col.assign(mix(col, col.mul(vec3(1.34, 1.02, 0.80)), smoothstep(0.48, 0.66, texture(noiseTexture(), p.xz.add(p.y).div(71)).g.mul(0.6).add(n3.b.mul(0.4))).mul(turfy).mul(fresh).mul(0.75)));
    });
    const nn = normalize(up.add(vec3(rel.x, 0, rel.y)).add(mix(vec3(1, 0, 0), vec3(0, 0, 1), east).mul(rel.z)).sub(vec3(0, rel.w, 0)).sub(turns));
    pN.assign(nn);
    pR.assign(rough);
    // leaning ground turns its face from part of the sky, which the lighting knows; only what else hides it counts here
    // living and loose ground is matt; paving and rock shine a little
    pM.assign(select(main.lessThan(2.5).or(abs(main.sub(8)).lessThan(0.5)).or(abs(main.sub(10)).lessThan(0.5)).or(abs(main.sub(13)).lessThan(0.5)), float(0.22), mix(float(0.8), float(0.35), smoothstep(0.12, 0.4, pR))));
    // (a hollow that is more than a pixel wide from hundreds of metres off is lit by its own other side: it is dark, never black)
    pS.assign(max(open.mul(max(hides, buried)), smoothstep(80, 400, dist).mul(0.2)).div(n.y.mul(0.5).add(0.5)).min(1));
    pC.assign(col);
    return vec4(col, 1);
  })();
  mat.normalNode = transformNormalToView(pN);
  mat.roughnessNode = pR;
  mat.aoNode = pS;
  mat.metalnessNode = float(0);
  mat.setupLightingModel = () => new GroundLight(pM) as never;
  if (g.index === 0) mat.emissiveNode = pC.mul(lampLight(positionWorld).add(thrownLight(positionWorld, vec3(0, 1, 0), float(0))));
  const within = g.inner.map((o) => max(abs(positionWorld.x.sub(o.cx)), abs(positionWorld.z.sub(o.cz))).lessThan(upto(o))).concat(over ? [over] : []).reduce<N>((a, b) => (a ? a.or(b) : b), null);
  reuse(mat, { colour: pC, facing: pN, rough: pR, open: pS, light: pM }, within);
}

interface Stone { doc: StoneDoc; seen: THREE.Texture[] }

export interface Lands { near: Promise<Ground> | null; rings: Promise<Ground>[]; sheets: (Promise<Ground> | null)[] }

export class Terrain {
  readonly group = new THREE.Group();
  readonly rings: RingMesh[] = [];
  /** the picture from above of each ring, as it was taken, and the texture that shows it */
  private readonly seen: { was: ImageBitmap; shows: THREE.Texture; classes: Uint8Array; n: number }[] = [];
  /** the ground close to the photographer, laid into the first ring */
  close: RingMesh | null = null;
  /** all of them, the finest first, with the finer sheets that lie between the rings (relief.ts) */
  readonly all: RingMesh[] = [];
  /** the land's own colour, all in all, for the light it throws back */
  readonly mean = new THREE.Color(0.16, 0.15, 0.12);
  /** what lies on it, and which grass it wears far off */
  lying: Floor | null = null;
  private last = new THREE.Vector3(1e9, 0, 0);
  private slip = 0;
  /** what the land hides from the eye (?horizon=off: nothing) */
  readonly horizon = new Horizon();
  /** when the near ground has its picture, and it is known what lies there: before that nobody may see it, or ask what lies where */
  there: Promise<void> = Promise.resolve();
  /** how many times it has been looked at */
  looks = 0;
  readonly hiding = new URLSearchParams(location.search).get('horizon') !== 'off';
  private readonly wide = new THREE.PerspectiveCamera(1);
  private readonly view = new THREE.Frustum();
  private readonly clip = new THREE.Matrix4();

  /** What the ground is drawn from: the rings, the ground close to the photographer, and the finer sheets by their place among `doc.reliefs`. */
  static survey(src: Source, doc: WorldDoc, column: ColumnDoc | null): Lands {
    const square = ({ half, cx, cz }: Square) => ({ half, cx, cz });
    // `over`: the ring whose woods and roofs it is raised to. `beds`: whether it shows where its rock was laid down, which close by it does not
    const lie = async (r: Pick<Ring, 'height' | 'sky' | 'cell' | 'half' | 'cx' | 'cz'>, beds: boolean, over: Ring | null = null): Promise<Ground> => {
      const [file, sky, cls] = await Promise.all([src.bin(r.height.file), r.sky ? src.bitmap(r.sky) : null, over ? src.bin(over.classes.file) : null]), { min, max, n } = r.height, { cell, half, cx, cz } = r;
      const g = await aside('ground', { file, min, max, n, cell, half, cx, cz, sky, column: beds ? column : null, woods: over && cls ? { classes: new Uint8Array(cls), n: over.classes.n, of: square(over), inner: square(doc.rings[1]) } : null }, sky ? [file, sky] : [file]);
      src.lands.set(r.height.file, g.h);
      return g;
    };
    const out: Lands = {
      near: doc.close ? lie({ ...doc.rings[0], ...doc.close }, false) : null,
      // (the third, and the finer sheet in it, are drawn at the height of their woods and roofs: yonder.ts)
      rings: doc.rings.map((r, i) => lie(r, i > 0, i === 2 ? r : null)),
      sheets: (doc.reliefs ?? []).map((q) => (q.height ? lie({ ...q, height: q.height, sky: q.sky ?? null }, q.ring > 0, q.ring === 2 ? doc.rings[2] : null) : null)),
    };
    for (const p of [out.near, ...out.rings, ...out.sheets]) p?.catch(() => undefined); // whoever waits for it hears of it
    return out;
  }

  static async load(src: Source, doc: WorldDoc, lands: Lands, layers: Layers, reliefs: Relief[] = [], afar: Afar | null = null, floor_: Floor | null = null, grain: Grain | null = null, early: Terrain | null = null): Promise<Terrain> {
    const t = early ?? new Terrain();
    t.lying = floor_;
    const marks = doc.marks ? src.texture(doc.marks, false) : Promise.resolve(null);
    const parts = await Promise.all(doc.rings.map(async (r, i) => {
      // (THE PICTURE OF THE NEAR GROUND IS PAINTED LAST in a rough copy, once its yards are laid, and all that stands on the ground waited for it: 0.6 s on Jack's MacBook, 2026-12-25. So the near ring is
      // made without, and `there` says when it has it. Its height is known, and all the rest hangs on that)
      if (i === 0 && src.missing(r.colour) && src.missing(r.classes.file)) {
        const { is: colour, there } = src.blank(r.colour, true, early?.wears[i]), cls = new Uint8Array(r.classes.n ** 2);
        return { r, land: await lands.rings[i], colour, cls, late: Promise.all([there, src.bin(r.classes.file).then((b) => cls.set(new Uint8Array(b)))]) };
      }
      const [land, colour, cls] = await Promise.all([lands.rings[i], src.texture(r.colour, true, early?.wears[i]), src.bin(r.classes.file)]);
      return { r, land, colour, cls: new Uint8Array(cls), late: null };
    }));
    Raised.note('rings');
    const sheets = await Promise.all(reliefs.filter((q) => q.doc.height).map(async (q) => ({ q, land: (await lands.sheets[doc.reliefs!.indexOf(q.doc)])! })));
    const S = doc.cliffs?.stone, stone = S ? { doc: S, seen: await loadStone(src, S) } : null;
    t.seen.push(...parts.map((p) => ({ was: p.colour.image as ImageBitmap, shows: p.colour, classes: p.cls.slice(), n: p.r.classes.n })));
    const mk = await marks, k = parts[Math.min(1, parts.length - 1)], g = new OffscreenCanvas(32, 32).getContext('2d', { willReadFrequently: true })!;
    g.drawImage(k.colour.image as CanvasImageSource, 0, 0, 32, 32);
    const px = g.getImageData(0, 0, 32, 32).data, lin = [0, 0, 0];
    for (let i = 0; i < px.length; i++) if (i % 4 < 3) lin[i % 4] += (px[i] / 255) ** 2.2 / 1024;
    t.mean.setRGB(lin[0], lin[1], lin[2]);
    Raised.note('mean');
    const bed = doc.ocean ? 5 : 7, add = (m: RingMesh): RingMesh => t.add(m);
    if (early) {
      early.rings.forEach((m, i) => m.fit(parts[i].r, parts[i].land, parts[i].cls, bed, !parts[i].late));
      t.hears(parts[0]);
      return t;
    }
    const fine: Ring | null = doc.close ? { ...parts[0].r, ...doc.close } : null;
    if (fine) {
      const q = (await lands.near)!, p = parts[0];
      t.close = add(new RingMesh(fine, q, [], p.colour, p.cls, layers, mk, 0, bed, null, !!doc.paving, p.r, null, null, floor_, null, null, !p.late));
    }
    const inside: Square[] = fine ? [fine] : [], outer = parts[1] ? Streets.lay(src, parts[1].r, parts[1].cls, doc.roads?.tar ?? [0.125, 0.122, 0.118]) : null;
    if (outer) parts[0].r = Object.assign({}, parts[0].r, { ends: LAID });
    parts.forEach((p, i) => {
      const f = reliefs.find((q) => q.doc.ring === i), own = sheets.find((o) => o.q === f);
      if (own) {
        add(new RingMesh({ ...p.r, ...own.q.doc, colour: p.r.colour, sky: null, height: own.q.doc.height! }, own.land, [...inside], p.colour, p.cls, layers, null, i, bed, f, false, p.r, stone, afar, floor_, grain, i === 1 ? outer : null, !p.late));
        inside.push(own.q.doc);
      }
      t.rings.push(add(new RingMesh(p.r, p.land, [...inside], p.colour, p.cls, layers, i === 0 ? mk : null, i, bed, own ? null : f, !!doc.paving, p.r, stone, afar, floor_, grain, i === 1 ? outer : null, !p.late)));
      inside.push(p.r);
    });
    t.hears(parts[0]);
    return t;
  }
  private add(m: RingMesh): RingMesh {
    this.group.add(m.mesh, m.glass, ...m.cast);
    this.all.push(m);
    return m;
  }
  /** The near ring's picture and classes may be the last to come. */
  private hears({ late, colour, cls }: { late: Promise<unknown> | null; colour: THREE.Texture; cls: Uint8Array }): void {
    if (!late) return;
    this.there = late.then(() => {
      for (const m of this.all) if (m.classTex.image.data === cls) m.classTex.needsUpdate = true;
      Object.assign(this.seen[0], { was: colour.image, classes: cls.slice() });
    });
    this.there.catch(() => undefined); // (whoever waits for it hears of it)
  }

  /** The pictures its rings will wear, where it was made before they were. */
  private readonly wears: THREE.Texture[] = [];
  /** THE GROUND OF A ROUGH COPY BEFORE ANYBODY KNOWS HOW IT LIES (App.dawn): its rings are the same everywhere, and what covers them the region tells. So its shaders, four of the longest there
   *  are, can be written while the maps are on their way, and `load` fills in the rest. */
  static ahead(rings: Ring[], layers: Layers, afar: Afar | null, lying: Floor | null, grain: Grain | null): Terrain {
    const t = new Terrain(), inside: Square[] = [];
    rings.forEach((r, i) => {
      const picture = Source.empty(true);
      t.wears.push(picture);
      t.rings.push(t.add(new RingMesh(r, null, [...inside], picture, new Uint8Array(0), layers, null, i, 7, null, true, r, null, afar, lying, grain, null, false)));
      inside.push(r);
    });
    for (const m of t.all) m.blind();
    return t;
  }
  /** Whether it is the ground of this place, all but for what `load` fills in. */
  fits(doc: WorldDoc): boolean {
    const same = (a: Ring, b: Ring): boolean => (['cx', 'cz', 'half', 'cell'] as const).every((k) => a[k] === b[k]) && a.height.n === b.height.n && a.classes.n === b.classes.n && !b.streets;
    return !doc.marks && !doc.close && !doc.reliefs?.length && !doc.cliffs?.stone && !!doc.paving && doc.rings.length === this.rings.length && doc.rings.every((r, i) => same(this.rings[i].ring, r));
  }

  /** Show the land as it is so much later or earlier in the year (season-sums.ts); all zeros: as it was taken. `yard`: what more is known of the near ring. Returns the near ring's picture. */
  async turn(by: Turn, yard: Yard): Promise<ImageBitmap> {
    const now = await Promise.all(this.seen.map((s, i) => (Object.values(by).every((v) => Math.abs(v) < 0.02) && (i || !yard.leaves || Math.abs(yard.leaves.now - yard.leaves.was) < 0.02) ? s.was : aside('turnedPicture', { image: s.was, classes: s.classes, n: s.n, by, yard: i ? null : yard }))));
    this.seen.forEach((s, i) => {
      if (s.shows.image !== s.was && s.shows.image !== now[i]) (s.shows.image as ImageBitmap).close();
      s.shows.image = now[i];
      s.shows.needsUpdate = true;
    });
    return now[0];
  }

  /** Another month's grass, for where it is seen from too far for tufts. */
  grown(sward: number[][]): void { this.lying?.grown(sward); }

  private lies = new Float64Array(0);
  private heights: ArrayLike<number>[] = [];

  height(x: number, z: number): number {
    // (asked some fifty thousand times in a frame while the eye flies, so the rings' own `holds` and `height` stand here once more, on one short list)
    if (this.lies.length !== this.all.length * 7) { this.lies = Float64Array.from(this.all.flatMap(({ ring: r }) => [r.cx, r.cz, r.half - r.cell, r.half, r.cell, r.height.n, r.height.n - 1.001])); this.heights = this.all.map((r) => r.h); }
    const L = this.lies;
    for (let o = 0, k = 0; o < L.length; o += 7, k++) if (Math.abs(x - L[o]) < L[o + 2] && Math.abs(z - L[o + 1]) < L[o + 2]) {
      const n = L[o + 5], most = L[o + 6], u = Math.min(most, Math.max(0, (x - L[o] + L[o + 3]) / L[o + 4] - 0.5)), v = Math.min(most, Math.max(0, (z - L[o + 1] + L[o + 3]) / L[o + 4] - 0.5));
      const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, q = j * n + i, h = this.heights[k];
      return (h[q] * (1 - a) + h[q + 1] * a) * (1 - b) + (h[q + n] * (1 - a) + h[q + n + 1] * a) * b;
    }
    return this.rings[this.rings.length - 1].height(x, z);
  }

  private readonly evens = new Map<number, boolean>();
  /** Whether the ground surely differs by less than 35 cm within half a metre of a spot: known for squares of two metres, so that who asks for every
   *  step of every pavement seldom needs the heights themselves. False says nothing. */
  even(x: number, z: number): boolean {
    const i = Math.floor(x / 2), j = Math.floor(z / 2), key = (i + 32768) * 65536 + j + 32768, was = this.evens.get(key);
    if (was !== undefined) return was;
    const x0 = i * 2 - 0.5, x1 = x0 + 3, z0 = j * 2 - 0.5, z1 = z0 + 3;
    let even = false;
    for (const { ring: r, h } of this.all) {
      const in_ = r.half - r.cell;
      if (x1 <= r.cx - in_ || x0 >= r.cx + in_ || z1 <= r.cz - in_ || z0 >= r.cz + in_) continue; // (none of it is this one's)
      if (x0 <= r.cx - in_ || x1 >= r.cx + in_ || z0 <= r.cz - in_ || z1 >= r.cz + in_) break; // (some of it is, and some the next one's)
      const n = r.height.n, at = (v: number, c: number) => Math.min(n - 2, Math.max(0, Math.floor((v - c + r.half) / r.cell - 0.5)));
      let low = Infinity, high = -Infinity;
      for (let b = at(z0, r.cz); b <= at(z1, r.cz) + 1; b++) for (let a = at(x0, r.cx); a <= at(x1, r.cx) + 1; a++) { const y = h[b * n + a]; low = Math.min(low, y); high = Math.max(high, y); }
      even = high - low < 0.35;
      break;
    }
    this.evens.set(key, even);
    return even;
  }

  /** The heights that `height` reads within so far of a spot, for sums done aside. */
  sheets(x: number, z: number, far: number): Sheet[] {
    const k = this.all.findIndex((r) => [-far, far].every((d) => r.holds(x + d, z + d)));
    return this.all.slice(0, k < 0 ? undefined : k + 1).map(({ ring: { cx, cz, half, cell, height }, h }) => ({ cx, cz, half, cell, n: height.n, h }));
  }
  /** what is let down under a road that lies over it (paving.ts): the near ground */
  get sinks(): RingMesh[] { return this.close ? [this.close, this.rings[0]] : [this.rings[0]]; }

  /** Is this spot of the near ring a given material? */
  classAt(x: number, z: number): number {
    const r = this.rings[0], n = r.ring.classes.n;
    if (!r.holds(x, z)) return -1;
    const i = Math.floor(((x - r.ring.cx + r.ring.half) / (2 * r.ring.half)) * n), j = Math.floor(((z - r.ring.cz + r.ring.half) / (2 * r.ring.half)) * n);
    return (r.classTex.image.data as Uint8Array)[j * n + i];
  }

  /** Let the sun's shadow maps see what is there only for them. */
  shadeFor(shadow: unknown): void {
    for (const c of (shadow as { _cameras: THREE.Camera[] })._cameras) c.layers.enable(SHADE);
    this.maps = shadow instanceof SunMaps ? shadow : null;
  }
  private maps: SunMaps | null = null;
  private shape = -1;

  /** when that was last gone over, ms */
  private since = 0;
  /** `slip` is how far off, in radians, ground may be drawn: a pixel's worth behind a photo, a little more on the move. */
  update(camera: THREE.PerspectiveCamera, slip = 0.0009): void {
    const eye = camera.position, wide = this.wide;
    const turned = wide.quaternion.angleTo(camera.quaternion) > 0.05 || camera.fov > wide.fov - 12 || Math.abs(camera.aspect - wide.aspect) > 0.01;
    const step = this.last.distanceTo(eye), H = this.horizon;
    // Whoever rides comes past that every third frame, and each look over the land and the houses is a tenth of all the page does in one (GitHub's Mac, Dumbo, 2026-12-25).
    // So a look is made to last them for half a second of the way, and the last one, when they have stopped, is as close as ever
    const now = performance.now(), going = step < 120 ? Math.min(5, (step / Math.max(1, now - this.since)) * 500) : 0, on = H.move > MOVE && H.move <= 5 && now - this.since < 400;
    // (how coarse the ground may be goes by the speed, so it is another number in every frame of a ride: that is no reason to look again, and a tenth of it none to choose anew)
    const other = this.shape !== (this.maps?.shape ?? -1);
    if (step < MOVE && !turned && (H.move === MOVE || on) && (slip === this.slip || (slip > 0.0009 && Math.abs(slip - this.slip) <= this.slip * 0.1)) && !other && H.within(eye)) return;
    this.since = now;
    this.shape = this.maps?.shape ?? -1;
    this.slip = slip;
    this.last.copy(eye);
    // a little more than is in view, so small turns need nothing new
    wide.position.copy(eye);
    wide.quaternion.copy(camera.quaternion);
    wide.fov = Math.min(150, camera.fov + 16);
    wide.aspect = camera.aspect;
    wide.near = 0.1;
    wide.far = 1e6;
    wide.updateProjectionMatrix();
    wide.updateMatrixWorld();
    this.view.setFromProjectionMatrix(this.clip.multiplyMatrices(wide.projectionMatrix, wide.matrixWorldInverse));
    // (what the land hides is looked over with room for the next frames where the eye flies, and once more when it has come to rest)
    const move = Math.max(Horizon.ahead(step, MOVE), step < MOVE * 0.7 ? 0 : going);
    if (other || !H.holds(wide, move) || (move === MOVE && H.move > MOVE && !on)) {
      H.move = move;
      this.looks++;
      if (this.hiding) H.look(wide, (x, z) => this.height(x, z));
    }
    for (const r of this.all) r.select(eye, slip, this.view, this.horizon, this.maps);
  }

  /** Choose the ground that the water's mirror is about to draw. */
  mirror(camera: THREE.PerspectiveCamera, m: { view: THREE.Frustum; level: number }, full: boolean): void {
    for (const r of this.all) r.mirror(camera.position, m.view, full ? -Infinity : m.level, full ? 0.0009 : 0.0035);
  }
  /** what the mirror is not to draw: it has patches of its own */
  get own(): THREE.Object3D[] { return this.all.map((r) => r.mesh); }

  /** Is the way toward d open, ground only? */
  clear(o: THREE.Vector3, d: THREE.Vector3): boolean {
    return this.reach(o, d) === Infinity;
  }

  /** Roughly how far one sees that way before there is ground. */
  reach(o: THREE.Vector3, d: THREE.Vector3): number {
    for (let t = 20; t < 60000; t *= 1.05) if (o.y + d.y * t < this.height(o.x + d.x * t, o.z + d.z * t)) return t;
    return Infinity;
  }

  /** First ground along a ray. */
  hit(o: THREE.Vector3, d: THREE.Vector3, far = 60000): THREE.Vector3 | null {
    let t = 0.2, prev = 0;
    const p = new THREE.Vector3();
    while (t < far) {
      p.copy(o).addScaledVector(d, t);
      if (p.y < this.height(p.x, p.z)) {
        let a = prev, b = t;
        for (let i = 0; i < 20; i++) {
          const m = (a + b) / 2;
          p.copy(o).addScaledVector(d, m);
          if (p.y < this.height(p.x, p.z)) b = m; else a = m;
        }
        return p.copy(o).addScaledVector(d, b);
      }
      prev = t;
      t += Math.max(0.4, t * 0.012);
    }
    return null;
  }
}
