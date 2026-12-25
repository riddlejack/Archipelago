// Cars and everything else on wheels, parked and moving. The shapes are finished designs (vehicle-kit.ts), several to a kind; each
// is drawn at four levels of detail with one instanced draw a level, its wheels and its glass apart. The shader is in cars-material.ts,
// what paint mirrors in vehicle-street.ts, number plates in vehicle-plates.ts, and which car stands where in vehicle-choice.ts.
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, attribute, cameraFar, cameraNear, cameraPosition, cameraProjectionMatrix, cameraWorldMatrix, cos, cross, dFdx, dFdy, dot, exp, float, length, max, min, mix, normalize, oneMinus, positionView, positionWorld, screenUV, sin, smoothstep, sqrt, step, uniform, varying,
  vec2, vec3, vec4, viewportDepthTexture,
} from './nodes';
import { dialled } from './vehicle-names';
import { Herd, Shapes, joint, waited, type Lot } from './joint';
import { Kit, MAT, add, geometries, wheels, type Design, type Model, type Mould } from './vehicle-kit';
import type { Walls } from './vehicle-walls';
import { Choice, pickCar, type CarKind, type Look } from './vehicle-choice';
import { plateStyle, type PlateStyle } from './vehicle-plates';
import { carMaterial, glassMaterial, paneMaterial, shared, toCar, toWorld, wall, type Shared } from './cars-material';
import { adds } from './casters';
import { FOLLOWED } from './motion';
import { drop } from './vehicle-street';
import { FOR_FIRST, FOR_SECOND, MOVE_LAST, MOVE_THIRD, SunMaps } from './sun-maps';
import { breath } from './breath';
import { turn } from './side-by-side';
import { lampLight } from './lamplight';
import { metres } from './photo';
import type { Coming, WorldDoc } from './load';
import type { Sky } from './sky';

export { pickCar } from './vehicle-choice';
export type { CarKind } from './vehicle-choice';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface CarAt {
  x: number; y: number; z: number;
  /** radians; yaw 0 faces +z and turns toward +x, pitch is nose up, roll its left side up */
  yaw: number; pitch: number; roll?: number;
  kind: CarKind; colour: number; seed: number;
  /** engine running, so somebody is in it and its lamps are lit when it is dark */
  lights: 0 | 1; brake: 0 | 1;
  speed: number;
  /** how far the front wheels are turned, radians, to its right */
  steer?: number;
}

// ------------------------------------------------------------------------------------------------ drawing them

/** Metres to which each level reaches: far, middle, near, and a speck; at a field of view of fifty degrees. (The far one has flat, blotched flanks
 *  for anybody nearer than some sixty metres.) */
const REACH = [120, 65, 11, 600], SHADED = 260, LAMPS = 1500;
/** Parked cars drawn with the middle shape at most (20,000 triangles with its wheels): the nearest. A street has some sixty; an open garage has five
 *  hundred, one deck over the other, and was ten million triangles and as many again of shadow. `?garage=all` for every one within reach. */
const MIDDLE = 80;
const UNASKED = 2;
/** floats an instance: carA to carD of cars-material.ts */
const F = 16, NAMES = ['carA', 'carB', 'carC', 'carD'];

/** What a car throws its shadow with, by the sun's map it falls into: 2.5, 7, 21 and 70 cm a pixel. The middle shape has 15,000 triangles, the far one
 *  2,300, the speck 900; in the first map only those that lie in it throw the middle one's: from further off, an
 *  open garage up in the sun, it is the far one's. `?carshadow=all`: every car within reach into all
 *  four maps, with the middle shape or the far one, whichever is drawn next plainer than the one seen. */
const CAST = [1, 0, 3, 3], INTO = [FOR_FIRST, FOR_SECOND, MOVE_THIRD, MOVE_LAST];

const lin = new THREE.Color();
const frac = (v: number) => v - Math.floor(v);

/** A growing list of instances for one mesh, and for the glass drawn over it. The first `kept` are parked cars, which stay put between frames. */
class Slots {
  data = new Float32Array(0);
  buffer!: THREE.InstancedInterleavedBuffer;
  n = 0;
  kept = 0;
  /** which parked cars are in it, as a number that is different for others (`Cars.cast`) */
  who = 0;
  sent = -1;
  /** drawn jointly with others (joint.ts): there is no mesh of its own then */
  herd: Herd | null = null;
  lot!: Lot;
  clear: Lot | null = null;
  private drawn = 0;
  constructor(readonly mesh: THREE.Mesh | null, private readonly names: string[], readonly over: THREE.Mesh | null = null) {
    for (const m of [mesh, over]) if (m) { m.frustumCulled = false; m.visible = false; }
  }
  /** One of `herd` from now on. */
  joins(herd: Herd, lot: Lot, clear: Lot | null = null): this {
    this.herd = herd; this.lot = lot; this.clear = clear;
    herd.members.push(this);
    return this;
  }

  /** Room for this many; the meshes get new geometries when it has to grow. */
  room(cap: number): void {
    const f = this.names.length * 4;
    if (cap * f <= this.data.length) return;
    this.data = new Float32Array(cap * f);
    this.n = this.kept = 0;
    this.sent = -1;
    if (!this.mesh) return;
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, f, 1);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    const own = this.names.map((_, i) => new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4));
    for (const m of [this.mesh, this.over]) if (m) {
      const old = m.geometry, g = new THREE.InstancedBufferGeometry();
      g.index = old.index;
      for (const k of Object.keys(old.attributes)) if (!this.names.includes(k)) g.setAttribute(k, old.attributes[k]);
      this.names.forEach((k, i) => g.setAttribute(k, own[i]));
      g.instanceCount = 0;
      m.geometry = g;
    }
  }

  /** Send what changed, and draw `n` of them. */
  send(all: boolean, n = this.n): void {
    const f = this.names.length * 4, from = all ? 0 : this.kept * f, to = this.n * f;
    if (!this.mesh) {
      if (to > from || this.drawn !== n) this.herd!.changed = true;
      this.drawn = n;
      return;
    }
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
    this.mesh.visible = this.n > 0;
    if (this.over) { (this.over.geometry as THREE.InstancedBufferGeometry).instanceCount = n; this.over.visible = n > 0; }
    if (to <= from) return;
    // what an update before this one meant to send and no picture has fetched yet goes along
    const owed = this.buffer.updateRanges[0], start = Math.min(from, owed?.start ?? from), end = Math.max(to, owed ? owed.start + owed.count : to);
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(start, end - start);
    this.buffer.needsUpdate = true;
  }
}

/** how far under the road a finer car stands until the card can draw it */
const UNDER = 5000;
interface Fleet { info: Design; wheels: string[]; levels: Slots[] }
/** one that may throw a shadow: its design, the level it is drawn at, and where its record lies */
interface Thrower { f: Fleet; look: Look; l: number; from: Float32Array; o: number; at: CarAt; turn: number }

/** the models read by `Cars.ahead`, until a world takes them */
let stable: Promise<Kit> | null = null;

export class Cars {
  readonly group = new THREE.Group();
  readonly choice: Choice;
  private readonly k: Shared;
  private readonly plate: PlateStyle;
  /** the world's designs and wheels, by name */
  private readonly fleets = new Map<string, Fleet>();
  private readonly rims = new Map<string, Slots[]>();
  private readonly asked = new Map<string, Promise<void>>();
  /** the shapes and lists of those drawn jointly: by material, and one more of each for every map of the sun's */
  private readonly shapes = { wheel: new Shapes(1 << 18), far: new Shapes(1 << 18), middle: new Shapes(1 << 19), near: new Shapes(1 << 19) };
  private readonly herds = new Map<string, Herd>();
  private readonly paint: [THREE.Material, THREE.Material];
  private readonly rubber: THREE.Material;
  private readonly glass: THREE.Material;
  /** what tells how far a pane has gone */
  private readonly panes: THREE.Material | null;
  private parked: { at: CarAt; look: Look }[] = [];
  private facts = new Float32Array(0);
  private moving: CarAt[] = [];
  private readonly turn: number[] = [];
  private readonly patches: Slots;
  private readonly beams: Slots;
  private readonly halos: Slots;
  private readonly shade: N = uniform(new THREE.Vector2(1, 0));
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private readonly lastDir = new THREE.Vector3();
  private lastTime = 0;
  private lastFov = 0;
  private stale = true;
  /** which parked cars stand behind a house, as seen from there */
  /** which of the parked ones houses hide: 0 no, 1 yes, or not asked yet */
  private hid = new Uint8Array(0);
  private readonly from = new THREE.Vector3(1e9, 0, 0);
  private had = 0;
  /** how far the middle shape reaches where many cars stand together */
  private middle = Infinity;
  garage = new URLSearchParams(globalThis.location?.search ?? '').get('garage') === 'all';

  private constructor(sky: Sky, doc: WorldDoc, private readonly kit: Kit, private readonly walls: Walls) {
    const cc = (doc.place.cc ?? '').toUpperCase(), tar = doc.roads?.tar ?? [0.10, 0.098, 0.095];
    this.choice = new Choice(doc, kit.index);
    this.plate = { ...plateStyle(cc, doc.place.rc, doc.place.region, doc.roads?.plates, new Date(doc.time.utc).getUTCFullYear(), doc.place.locality), dial: dialled(doc.place.rc, doc.place.locality) };
    this.k = shared(sky, this.plate, 0.35 + 1.3 * (doc.traffic?.dirt ?? 0.3), tar, cc, doc.place.rc === 'US-NY' ? 4 : 0);
    this.paint = [carMaterial(this.k, false, true), carMaterial(this.k)];
    this.rubber = carMaterial(this.k, true);
    this.glass = glassMaterial(this.k);
    this.panes = FOLLOWED ? paneMaterial(this.k) : null;
    this.patches = new Slots(new THREE.Mesh(patchGeometry(), patchMaterial(this.shade)), ['carA', 'carB', 'carC', 'carD']);
    this.beams = new Slots(...beamMeshes(this.k));
    this.halos = new Slots(new THREE.Mesh(haloGeometry(), haloMaterial(this.k)), NAMES);
    this.patches.mesh!.renderOrder = 1;
    this.beams.mesh!.renderOrder = 2;
    if (this.beams.over) { this.beams.over.renderOrder = 2; this.group.add(this.beams.over); }
    this.halos.mesh!.renderOrder = 3;
    for (const m of [this.patches.mesh, this.beams.mesh, this.beams.over, this.halos.mesh]) if (m) turn(m, 'last');
    this.group.add(this.patches.mesh!, this.beams.mesh!, this.halos.mesh!);
  }

  /** `walls` says how far off the houses stand to a car's left and right, as cars-material.ts packs it. */
  static async load(sky: Sky, doc: WorldDoc, walls: Walls = { sides: () => [wall(60, 5), wall(60, 5)], hides: () => false }): Promise<Cars> {
    const kit = stable ?? Kit.open();
    stable = null;
    return new Cars(sky, doc, await kit, walls);
  }
  /** Read those that are common there before there is a street for them, in pieces between two frames (breath.ts). For one world: it goes on building on what was read. */
  static async ahead({ cc, folk, traffic }: Coming['life'], off: () => boolean): Promise<void> {
    if (!traffic) return;
    const kit = await (stable = Kit.open()), doc = { place: { cc }, traffic, folk } as unknown as WorldDoc, choice = new Choice(doc, kit.index), often = new Map<string, number>();
    for (let seed = 1; seed < 400; seed++) { const { design } = choice.look(pickCar(doc, seed).kind, seed); often.set(design, (often.get(design) ?? 0) + 1); }
    for (const [name] of [...often].sort((a, b) => b[1] - a[1]).slice(0, 24)) {
      if (off()) return;
      const { info } = await kit.get(name.replace('+', ''), choice.other, true);
      for (const w of new Set(info.wheels)) await kit.get(w, false, true);
    }
  }

  /** Resolves once everything these cars need is here. */
  async ready(list: { kind: CarKind; seed: number }[]): Promise<void> {
    await Promise.all([...new Set(list.map((c) => this.choice.look(c.kind, c.seed).design))].map((d) => this.fetch(d)));
  }

  /** Cars that stay where they are. */
  setParked(list: CarAt[]): void {
    const looks = this.choice.apart(list);
    this.home = null;
    this.parked = list.map((at, i) => ({ at, look: looks[i] }));
    this.facts = new Float32Array(list.length * F);
    this.from.set(1e9, 0, 0);
    this.parked.forEach(({ at, look }, i) => { void this.fetch(look.design); this.record(at, look, this.facts, i * F); });
    this.patches.room(list.length + 256);
    this.casts.forEach((s) => { s.sent = -1; });
    this.stale = true;
  }

  /** Cars that stand where they are only as long as the eye is near, beside those of `setParked`. */
  setAround(list: CarAt[]): void {
    const of = list.map((at) => { let look = this.around.get(at); if (!look) this.around.set(at, (look = this.choice.look(at.kind, at.seed))); return { at, look }; });
    this.home ??= { parked: this.parked, facts: this.facts };
    this.parked = [...this.home.parked, ...of];
    this.facts = new Float32Array(this.parked.length * F);
    this.facts.set(this.home.facts);
    this.from.set(1e9, 0, 0);
    of.forEach(({ at, look }, i) => { void this.fetch(look.design); this.record(at, look, this.facts, (this.home!.parked.length + i) * F); });
    this.casts.forEach((s) => { s.sent = -1; });
    this.stale = true;
  }
  private readonly around = new WeakMap<CarAt, Look>();
  private home: { parked: { at: CarAt; look: Look }[]; facts: Float32Array } | null = null;

  /** Cars on the move; read in place at the next update. */
  setMoving(list: CarAt[]): void {
    this.moving = list;
  }

  /** Have a design read and made ready to draw, with the wheels it may wear. */
  private fetch(name: string): Promise<void> {
    let p = this.asked.get(name);
    if (!p) this.asked.set(name, (p = (async () => {
      // a name that ends in a plus is that design with a taxi's sign on its roof
      const own = await this.kit.get(name.replace('+', ''), this.choice.other), m = { ...own, name };
      const had = [...new Set(m.info.wheels)].filter((w) => !this.rims.has(w));
      const rims = await Promise.all(had.map((v) => this.kit.get(v)));
      // (one design after another: a street's all come at about the same time, and each has a frame to itself or two)
      await (this.line = this.line.then(async () => {
        for (const w of rims) if (!this.rims.has(w.name)) this.rims.set(w.name, await this.build(w, true));
        this.fleets.set(name, { info: m.info, wheels: m.info.wheels, levels: await this.build(m, false) });
        this.stale = true;
      }).catch((e: unknown) => { console.warn(`no ${name}:`, e); }));
    })().catch((e: unknown) => console.warn(`no ${name}:`, e))));
    return p;
  }

  private line: Promise<void> = Promise.resolve();
  private async build(m: Model, wheel: boolean): Promise<Slots[]> {
    const one = (mo: Mould, level: number): Slots => {
      const close = level === 1 || level === 2;
      if (wheel && !close) return null as unknown as Slots;
      const full = wheel ? mo : this.fitted(m, mo, level);
      if (!close) full.solid.push(...full.clear.splice(0)); // one does not see through glass from there
      const [solid, clear] = geometries(full), paint = wheel ? this.rubber : this.paint[close ? 1 : 0];
      if (joint.on) {
        const at = this.shapes[wheel ? 'wheel' : level === 1 ? 'middle' : level === 2 ? 'near' : 'far'], j = new Slots(null, NAMES).joins(this.herd(paint), at.add(solid), clear && at.add(clear));
        j.room(32);
        return j;
      }
      const mesh = new THREE.Mesh(solid, paint);
      mesh.receiveShadow = true;
      this.group.add(mesh);
      let over: THREE.Mesh | null = null;
      if (clear) { over = new THREE.Mesh(clear, this.glass); over.renderOrder = 4; this.group.add(over); }
      const s = new Slots(mesh, NAMES, over);
      s.room(32);
      return s;
    }, levels: Slots[] = [];
    for (const [level, mo] of m.levels.entries()) { levels.push(one(mo, level)); await breath(); }
    return levels;
  }

  /** what draws the finer bodies, their wheels and their windows; whether the card has yet to do any of these for the first time */
  private readonly close: THREE.Object3D[] = [];
  private readonly shod: THREE.Object3D[] = [];
  private readonly glazed: THREE.Object3D[] = [];
  private waiting = false;
  /** Those that are drawn jointly in this material: for the eye, or for one of the sun's maps. */
  private herd(material: THREE.Material, map = -1): Herd {
    const key = `${material.uuid} ${map}`;
    let h = this.herds.get(key);
    if (!h) this.herds.set(key, (h = new Herd(NAMES, material, map < 0 ? this.panes ? [this.glass, this.panes] : [this.glass] : [], (m, glass) => {
      if (map >= 0) { m.castShadow = true; m.layers.set(INTO[map]); } else if (glass) { m.renderOrder = m.material === this.panes ? 4.5 : 4; if (waited.on && material === this.paint[1] && m.material === this.glass) { waited.for.add(m); this.glazed.push(m); } } else { m.receiveShadow = true; const of = material === this.paint[1] ? this.close : material === this.rubber ? this.shod : null; if (waited.on && of) { waited.for.add(m); of.push(m); } }
      this.group.add(m);
    })));
    return h;
  }

  /** What the page adds to a design: plates as the country has them, somebody to drive, and to the far one its wheels. */
  private fitted({ info: d, name }: Model, m: Mould, level: number): Mould {
    const { front, rear } = this.plate;
    let out = m;
    if (d.roof && (name.endsWith('+') || d.kind === 'taxi')) {
      const [z, y] = d.roof;
      out = add(out, new THREE.BoxGeometry(0.62, 0.035, 0.17).translate(0, y + 0.005, z), MAT.plastic, 0.8);
      for (const s of [1, -1]) out = add(out, new THREE.PlaneGeometry(0.58, 0.15).rotateY(s > 0 ? 0 : Math.PI).rotateX(s * -0.12).translate(0, y + 0.095, z + s * 0.075), MAT.sign, 0.9, true);
      out = add(out, new THREE.BoxGeometry(0.58, 0.146, 0.14).translate(0, y + 0.092, z), MAT.white, 0.85);
    }
    if (d.route) {
      const [y, z, w, h] = d.route;
      out = add(out, new THREE.PlaneGeometry(w, h * 1.1).translate(0, y, z - 0.01), MAT.gloss, 0.8);
      out = add(out, new THREE.PlaneGeometry(h * 3.4, h).translate(0, y, z), MAT.sign, 0.9, true, true);
    }
    if (d.routeBack) {
      const [y, z, w, h, x] = d.routeBack;
      out = add(out, new THREE.PlaneGeometry(w, h).rotateY(Math.PI).translate(x * (this.choice.other ? -1 : 1), y, z - 0.012), MAT.sign, 0.9, true, true);
    }
    if (level === 1 || level === 2) {
      [front, rear].forEach((f, i) => {
        const at = d.plates[i];
        if (!f || !at) return;
        const s = i ? -1 : 1, lay = (g: THREE.BufferGeometry, out: number): THREE.BufferGeometry => g.rotateY(i ? Math.PI : 0).rotateX(s * -at[2]).translate(0, at[0], at[1] + s * out);
        out = add(out, lay(new THREE.PlaneGeometry(f.w, f.h), 0.016), i ? MAT.plate_r : MAT.plate_f, 0.75, true);
        out = add(out, lay(new THREE.BoxGeometry(f.w + 0.018, f.h + 0.018, 0.012), 0.006), MAT.plastic, 0.6);
      });
      if (d.seat[1]) for (const [g, mat] of driver(level)) out = add(out, g.translate(d.seat[0] * (this.choice.other ? -1 : 1), d.seat[1], d.seat[2]), mat, 0.45);
    } else for (const [x, z, s] of d.axles[0] > d.zf ? [] : wheels(d, this.choice.other)) { // (none if it is on rails)
      const n = level ? 7 : 18, r = d.wheelR;
      out = add(out, new THREE.CylinderGeometry(r, r, d.wheelW, n, 1, true).rotateZ(Math.PI / 2).translate(x - (s * d.wheelW) / 2, r, z), MAT.rubber, 0.5);
      out = add(out, new THREE.RingGeometry(r * 0.64, r, n, 1).rotateY((s * Math.PI) / 2).translate(x, r, z), MAT.rubber, 0.6);
      out = add(out, new THREE.CircleGeometry(r * 0.64, n).rotateY((s * Math.PI) / 2).translate(x - s * 0.02, r, z), MAT.steel, 0.7);
    }
    return out;
  }

  private record(c: CarAt, look: Look, d: Float32Array, o: number): void {
    const [l, r] = this.walls.sides(c.x, c.z, c.yaw);
    lin.setHex(c.colour);
    d[o] = c.x; d[o + 1] = c.y; d[o + 2] = c.z; d[o + 3] = c.yaw;
    d[o + 4] = c.pitch; d[o + 5] = c.roll ?? 0; d[o + 6] = c.lights + 2 * c.brake; d[o + 7] = frac(c.seed * 0.61803399 + 0.137);
    d[o + 8] = lin.r; d[o + 9] = lin.g; d[o + 10] = lin.b; d[o + 11] = c.speed;
    d[o + 12] = look.second; d[o + 13] = l; d[o + 14] = r; d[o + 15] = c.lights;
  }

  /** What `steer` does to a front wheel: no further than leaves it in its arch, and drawn in by half of what its leading edge comes out. */
  private steered(d: Design, steer: number): [number, number] {
    const s = Math.max(-0.28, Math.min(0.28, steer));
    return [s, Math.abs(Math.sin(s)) * d.wheelR * 0.5];
  }

  private patch(d: Design, a: Float32Array, o: number, steer: number): void {
    const p = this.patches, q = p.n++ * F, [turn, inward] = this.steered(d, steer);
    for (let i = 0; i < 4; i++) p.data[q + i] = a[o + i];
    p.data[q + 4] = a[o + 4]; p.data[q + 5] = a[o + 5]; p.data[q + 6] = d.half; p.data[q + 7] = d.wheelX - d.wheelW / 2;
    p.data[q + 8] = d.zf; p.data[q + 9] = d.zr; p.data[q + 10] = d.three ? 99 : d.axles[0]; p.data[q + 11] = d.rolls ? 99 : d.axles[1]; // (no pair of tyres stands there)
    // the tyre itself, less its round shoulder; none where a wheel stands in the middle or runs on a rail
    p.data[q + 12] = turn; p.data[q + 13] = d.wheelR; p.data[q + 14] = d.wheelX - d.wheelW / 2 - inward; p.data[q + 15] = d.three || d.axles[0] > d.zf ? 0 : d.wheelW / 2 - 0.02;
  }

  /** The four wheels of a car in `level`, turned as far as it has come. */
  private roll(f: Fleet, look: Look, level: number, a: Float32Array, o: number, turn: number, steer: number, map = -1): void {
    const own = this.rims.get(f.wheels[look.wheel % f.wheels.length])!, s = map < 0 ? own[level] : this.shadeOf(own, map, level), d = f.info, [way, inward] = this.steered(d, steer);
    if (d.axles[0] > d.zf) return; // on rails
    for (const [x, z, e, i] of wheels(d, this.choice.other)) {
      if ((s.n + 1) * F > s.data.length) { this.more.add(s); return; }
      const q = s.n++ * F, t = s.data;
      s.who = (Math.imul(s.who, 31) + o / F + 1) | 0;
      for (let j = 0; j < 8; j++) t[q + j] = a[o + j];
      t[q + 8] = x - (i || d.three ? 0 : inward * e); t[q + 9] = d.wheelR; t[q + 10] = z; t[q + 11] = d.wheelR / 0.33;
      t[q + 12] = turn * e + look.wheel + i * 2 + e; t[q + 13] = i ? 0 : -way; t[q + 14] = d.wheelW / 0.215; t[q + 15] = 0;
      t[q + 6] = a[o + 11]; // it goes as fast as the car
    }
  }

  /** The list of those that throw the shape of one level into one of the sun's maps. */
  private shadeOf(levels: Slots[], map: number, level: number): Slots {
    let all = this.shades.get(levels);
    if (!all) this.shades.set(levels, (all = []));
    let s = all[map * 4 + level];
    if (!s) {
      const { mesh, herd, lot } = levels[level];
      if (!mesh) s = new Slots(null, NAMES).joins(this.herd(herd!.material, map), lot);
      else {
        const m = new THREE.Mesh(mesh.geometry, mesh.material);
        m.castShadow = true;
        m.layers.set(INTO[map]);
        this.group.add(m);
        s = new Slots(m, NAMES);
      }
      all[map * 4 + level] = s;
      s.room(16);
      this.casts.push(s);
    }
    return s;
  }
  castAll = new URLSearchParams(globalThis.location?.search ?? '').get('carshadow') === 'all';
  private readonly shades = new Map<Slots[], Slots[]>();
  private readonly casts: Slots[] = [];
  private readonly still: Thrower[] = [];
  private readonly going: Thrower[] = [];
  private went = new Float32Array(0);
  private readonly eye = new THREE.Vector3();

  /** Every car into the maps its shadow falls in, which change with each step and turn of the eye. */
  private cast(): void {
    const sun = this.k.sky.sun.shadow as unknown, maps = sun instanceof SunMaps ? sun : null;
    for (const s of this.casts) s.n = s.who = 0;
    const e = this.eye, near = maps ? maps.first + 6 : Infinity;
    const put = (list: Thrower[]) => list.forEach(({ f, look, l, from, o, at, turn }) => {
      const d = f.info, on = this.castAll ? 15 : maps ? maps.stands(at.x, at.y, at.z, d.high, Math.max(d.zf, -d.zr)) : 5;
      for (let m = 0; m < 4; m++) if (on & (1 << m)) {
        const shape = this.castAll ? Math.min(l, 1) : m ? CAST[m] : l && Math.hypot(at.x - e.x, at.y - e.y, at.z - e.z) < near ? 1 : 0, s = this.shadeOf(f.levels, m, shape);
        if ((s.n + 1) * F > s.data.length) { this.more.add(s); continue; }
        s.data.set(from.subarray(o, o + F), s.n++ * F);
        s.who = (Math.imul(s.who, 31) + o / F + 1) | 0;
        if (shape === 1) this.roll(f, look, 1, from, o, turn, at.steer ?? 0, m);
      }
    });
    put(this.still);
    // (the parked ones' records are on the card already as long as the same cars are in the list)
    const had = this.casts.map((s) => { s.kept = s.n; return s.who; });
    put(this.going);
    this.casts.forEach((s, i) => { const who = had[i] ?? 0; s.send(who !== s.sent); s.sent = who; });
    for (const h of this.herds.values()) h.gather();
  }

  /** lists that turned out too short: they grow before the next frame, which is drawn again whole */
  private readonly more = new Set<Slots>();

  /** Is a car on the move out of sight behind houses? Asked of each every fourth frame: the answer holds for a step of the eye and a car's length, and
   *  these are given anew when either has gone further, or another car has taken its place in the list. */
  private behind(e: THREE.Vector3, c: CarAt, i: number): boolean {
    const a = this.told, o = i * 6;
    if (a.length < o + 6) { this.told = new Float32Array((o + 6) * 2).fill(1e9); this.told.set(a); return this.behind(e, c, i); }
    this.round += i === 0 ? 1 : 0;
    const eye = Math.hypot(a[o] - e.x, a[o + 1] - e.y, a[o + 2] - e.z), car = Math.hypot(a[o + 3] - c.x, a[o + 4] - c.z);
    if (eye < 0.9 && car < 0.8 && (this.round + i) % 4) return a[o + 5] > 0;
    a[o] = e.x; a[o + 1] = e.y; a[o + 2] = e.z; a[o + 3] = c.x; a[o + 4] = c.z;
    a[o + 5] = this.walls.hides(e, c) ? 1 : 0;
    return a[o + 5] > 0;
  }
  private told = new Float32Array(0);
  private round = 0;

  /** Picks each car's level of detail. Parked cars are gone over again only when the camera has moved. */
  update(camera: THREE.PerspectiveCamera, time: number): void {
    this.k.unit.value = 0.32 / this.k.sky.exposure;
    // under an open sun most of the light is the sun's, and a car keeps only the sky's from the ground beside it
    this.shade.value.set(1 - 0.62 * Math.min(1, (this.k.sky.day.value as number) * (this.k.sky.sun.intensity > 1 ? 1 : 0)), 0);
    this.eye.copy(camera.position);
    const e = camera.position, dir = camera.getWorldDirection(new THREE.Vector3()), dt = Math.min(0.25, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    const zoom = Math.tan((25 * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360), [far, reach, near, end] = REACH.map((r) => r * zoom);
    let mid = Math.min(reach, this.middle);
    for (const s of this.more) { s.room((s.data.length / F) * 2); this.stale = true; }
    this.more.clear();
    // (each has a mesh only once a car has asked for it, and all of a kind have one shader)
    const not = (m: THREE.Object3D): boolean => waited.for.has(m), lacks = waited.on && (this.close.every(not) || [this.shod, this.glazed].some((l) => l.some((m) => m.visible) && l.every((m) => !m.visible || not(m))));
    if (lacks !== this.waiting) { this.waiting = lacks; this.stale = true; }
    const all = this.stale || this.last.distanceTo(e) > (this.last.y - e.y > 8 ? 4 : 1) || this.lastDir.dot(dir) < 0.995 || this.lastFov !== camera.fov;
    if (!all && !this.moving.length && !this.had) return void this.cast();
    const half = Math.min(Math.PI, Math.atan(Math.tan((camera.fov * Math.PI) / 360) * Math.hypot(1, camera.aspect)) + 0.14), cosH = Math.cos(half);
    /** which level a car gets, or -1 */
    const level = (x: number, y: number, z: number): number => {
      const dx = x - e.x, dy = y + 0.7 - e.y, dz = z - e.z, L = Math.hypot(dx, dy, dz);
      if (L > end || (L > 40 && dx * dir.x + dy * dir.y + dz * dir.z < cosH * L)) return -1;
      return L < near ? 2 : L < mid ? 1 : L < far ? 0 : 3;
    };
    const shaded = (x: number, z: number) => Math.hypot(x - e.x, z - e.z) < SHADED * zoom;
    this.patches.room(this.parked.length + this.moving.length + 256);
    this.beams.room(this.moving.length + 32);
    this.halos.room(this.moving.length + 32);

    const every = [...this.fleets.values()].flatMap((f) => f.levels).concat([...this.rims.values()].flatMap((r) => [r[1], r[2]]));
    const put = (at: CarAt, look: Look, from: Float32Array, o: number, turn: number, list: Thrower[]): void => {
      const f = this.fleets.get(look.design), l = f ? level(at.x, at.y, at.z) : -1;
      if (!f || l < 0) return;
      const s = f.levels[l];
      if ((s.n + 1) * F > s.data.length) { this.more.add(s); return; }
      s.data.set(from.subarray(o, o + F), s.n++ * F);
      if (l === 1 || l === 2) {
        this.roll(f, look, l, from, o, turn, at.steer ?? 0);
        // Until the card has the shaders of the finer body, of its wheels and of its windows, all three, the far one stands there, wheels and all: in a place just opened on a slow machine
        // there was a shadow in the road and no car, and then for a while cars without wheels. The finer body is asked for deep under the road, for it to become ready.
        // However long that takes. (It was given up after twelve seconds, and a slow Mac may be longer at opening a place than that.)
        const a = f.levels[0];
        if (this.waiting) {
          s.data[(s.n - 1) * F + 1] -= UNDER;
          if ((a.n + 1) * F > a.data.length) this.more.add(a); else a.data.set(from.subarray(o, o + F), a.n++ * F);
        }
      }
      if (l < 3) list.push({ f, look, l, from, o, at, turn });
      if (shaded(at.x, at.z)) this.patch(f.info, from, o, at.steer ?? 0);
    };
    if (all) {
      this.stale = false;
      this.last.copy(e);
      this.lastDir.copy(dir);
      this.lastFov = camera.fov;
      for (const s of every) s.n = 0;
      this.still.length = 0;
      if (this.last.distanceTo(this.from) > 0.01) {
        this.from.copy(e);
        if (this.hid.length !== this.parked.length) this.hid = new Uint8Array(this.parked.length);
        this.hid.fill(UNASKED);
      }
      this.patches.n = 0;
      // (whether a house hides it is asked of those alone that lie in the picture)
      const shown = (at: CarAt, i: number): boolean => {
        if (level(at.x, at.y, at.z) < 0) return false;
        if (this.hid[i] === UNASKED) this.hid[i] = this.walls.hides(e, at) ? 1 : 0;
        return !this.hid[i];
      };
      const close: number[] = [];
      mid = reach;
      if (!this.garage) this.parked.forEach(({ at }, i) => { const L = Math.hypot(at.x - e.x, at.y + 0.7 - e.y, at.z - e.z); if (L < reach && shown(at, i)) close.push(L); });
      this.middle = mid = close.length > MIDDLE ? close.sort((a, b) => a - b)[MIDDLE] : reach;
      this.parked.forEach(({ at, look }, i) => {
        if (shown(at, i)) put(at, look, this.facts, i * F, 0, this.still);
      });
      for (const s of every) s.kept = s.n;
      this.patches.kept = this.patches.n;
    } else {
      for (const s of every) s.n = s.kept;
      this.patches.n = this.patches.kept;
    }

    this.beams.n = this.halos.n = 0;
    const dark = this.k.sky.darkness.value as number;
    this.going.length = 0;
    if (this.went.length < this.moving.length * F) this.went = new Float32Array(this.moving.length * F * 2);
    this.moving.forEach((c, i) => {
      const look = this.choice.look(c.kind, c.seed), f = this.fleets.get(look.design);
      if (!f) { void this.fetch(look.design); return; }
      const sp = f.info;
      this.turn[i] = ((this.turn[i] ?? 0) + (c.speed * dt) / sp.wheelR) % (Math.PI * 2);
      this.record(c, look, this.went, i * F);
      if (level(c.x, c.y, c.z) >= 0 && !this.behind(e, c, i)) put(c, look, this.went, i * F, this.turn[i], this.going);
      const L = Math.hypot(c.x - e.x, c.y - e.y, c.z - e.z);
      if (!c.lights || dark < 0.02 || L > LAMPS * zoom) return;
      for (const g of L < (this.moving.length < 40 ? 900 : 220) * zoom ? // on an empty road at night the light on the road is all there is to see
        [this.halos, this.beams] : [this.halos]) {
        const o = g.n++ * 16, d = g.data;
        d[o] = c.x; d[o + 1] = c.y; d[o + 2] = c.z; d[o + 3] = c.yaw;
        d[o + 4] = c.pitch; d[o + 5] = sp.head[2]; d[o + 6] = sp.tail[2]; d[o + 7] = c.brake;
        d[o + 8] = sp.head[0]; d[o + 9] = sp.head[1]; d[o + 10] = sp.tail[0]; d[o + 11] = sp.tail[1];
      }
    });
    this.had = this.moving.length;

    for (const s of every) s.send(all);
    this.cast();
    this.patches.send(all);
    this.beams.send(true);
    this.halos.send(true);
    if (this.more.size) this.update(camera, time);
  }

  dispose(): void {
    this.k.sheet.dispose();
    this.group.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
  }
}

/** Head, hair, shoulders and arms, from the hip up: what shows of somebody at the wheel. */
function driver(level: number): [THREE.BufferGeometry, number][] {
  const n = level > 1 ? 14 : 7, ball = (r: [number, number, number], at: [number, number, number], tilt = 0) => new THREE.SphereGeometry(1, n, Math.ceil(n * 0.7)).scale(...r).rotateX(tilt).translate(...at);
  const arm = (s: number) => new THREE.CylinderGeometry(0.042, 0.05, 0.46, n, 1).rotateX(1.15).rotateY(s * -0.12).translate(s * 0.19, 0.30, 0.20);
  return [
    [ball([0.074, 0.112, 0.092], [0, 0.66, -0.02]), MAT.skin], [ball([0.081, 0.085, 0.098], [0, 0.705, -0.042]), MAT.hair], [ball([0.05, 0.08, 0.05], [0, 0.53, -0.04]), MAT.skin],
    [ball([0.205, 0.27, 0.115], [0, 0.27, -0.07], -0.2), MAT.cloth], [arm(1), MAT.cloth], [arm(-1), MAT.cloth],
  ];
}

// ------------------------------------------------------------------------------------------------ what lies round a car

const flat = (p: number[], idx: number[]): THREE.BufferGeometry => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(idx);
  return g;
};
const patchGeometry = () => flat([0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1], [0, 2, 1, 0, 3, 2]);
const boxGeometry = () => new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0.5).deleteAttribute('uv').deleteAttribute('normal');
/** Four squares: x and y are the corner, z says which lamp. */
const haloGeometry = () => flat([0, 1, 2, 3].flatMap((i) => [-1, -1, i, 1, -1, i, 1, 1, i, -1, 1, i]), [0, 1, 2, 3].flatMap((i) => [0, 1, 2, 0, 2, 3].map((v) => v + i * 4)));

/** Nudged toward the eye along its own line of sight, so it wins against the road without moving on screen. */
const nearer = (w: N, by: number): N => w.add(cameraPosition.sub(w).mul(by).add(normalize(cameraPosition.sub(w)).mul(0.02)));

/** The dark under a car, darkest at its tyres: how much of the sky the body hides from each spot of the road. */
function patchMaterial(open: N): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  m.userData.lies = true;
  const A = attribute('carA', 'vec4'), B = attribute('carB', 'vec4'), C = attribute('carC', 'vec4'), P = attribute('position', 'vec3'), pad = 1.1;
  const x = P.x.mul(2).sub(1).mul(B.z.add(pad)), z = mix(C.y.sub(pad), C.x.add(pad), P.z);
  // a road that dips or crowns under a car would swallow parts of a flat sheet: it wins by some seven centimetres of height
  const flatly = nearer(toWorld(vec3(x, 0.025, z), A.w, B.x, B.y).add(A.xyz), 0.004), up = normalize(cameraPosition.sub(flatly));
  const lifted = flatly.add(up.mul(float(0.07).div(up.y.clamp(0.2, 1))));
  m.positionNode = lifted;
  // in the car's own frame, its lean and all
  const upright = (w: N): N => { const p = toCar(w.sub(A.xyz), A.w, B.x), c = cos(B.y), s = sin(B.y); return vec3(p.x.mul(c).add(p.y.mul(s)), p.y.mul(c).sub(p.x.mul(s)), p.z); };
  const eye = varying(upright(cameraPosition)) as N, raised = varying(upright(lifted)) as N, wheel = varying(attribute('carD', 'vec4')) as N;
  const q = varying(vec2(x, z)) as N, box = varying(vec4(B.z, C.x, C.y, B.w)) as N, axles = varying(C.zw) as N;
  m.colorNode = Fn(() => {
    // how far outside a rounded box a spot is; below zero, inside
    const from = (at: N, half: N, r: number): N => { const d = abs(at).sub(half).add(r); return length(max(d, 0)).add(max(d.x, d.y).min(0)).sub(r); };
    const hidden = (d: N, h: N): N => oneMinus(d.div(sqrt(d.mul(d).add(h.mul(h))))).mul(0.5);
    const mid = box.y.add(box.z).mul(0.5), d = from(vec2(q.x, q.y.sub(mid)), vec2(box.x.sub(0.04), box.y.sub(box.z).mul(0.5).sub(0.10)), 0.35);
    // the body stands high beside the road and low over it
    const beside = hidden(d, float(0.75)).mul(open.x), body = mix(max(hidden(d.add(0.06), float(0.16)), beside), beside, smoothstep(0, 0.12, d));
    const tyre = (a: N): N => hidden(from(vec2(abs(q.x).sub(box.w), q.y.sub(a)), vec2(0.10, 0.10), 0.04).mul(2.1), float(0.09)).mul(1.15);
    const shut = oneMinus(oneMinus(body).mul(oneMinus(tyre(axles.x))).mul(oneMinus(tyre(axles.y))));
    const edge = drop(pad, pad * 0.55, d);
    // but it does not lie over the foot of a tyre that stands between it and the road: the line of sight, in the wheel's own
    // frame, is met with a drum on its side
    const hind = step(abs(raised.z.sub(axles.y)), abs(raised.z.sub(axles.x))).toVar(), steer = wheel.x.mul(oneMinus(hind)), c = cos(steer).toVar(), s = sin(steer).toVar();
    // a little small, since a road may stand higher than its foot
    const tight = wheel.y.sub(0.015);
    const own = (p: N): N => vec3(p.x.mul(c).add(p.z.mul(s)), p.y, p.z.mul(c).sub(p.x.mul(s)));
    const o = own(raised.sub(vec3(raised.x.sign().mul(mix(wheel.z, box.w, hind)), wheel.y.add(0.01), mix(axles.x, axles.y, hind)))).toVar(), v = own(normalize(raised.sub(eye))).toVar();
    const a = max(dot(v.yz, v.yz), 1e-4).toVar(), b = dot(o.yz, v.yz).div(a).toVar(), root = b.mul(b).sub(dot(o.yz, o.yz).sub(tight.mul(tight)).div(a)).toVar(), round = sqrt(max(root, 0)).toVar();
    const x = v.x.sign().mul(max(abs(v.x), 1e-4)).toVar(), amid = o.x.div(x).negate().toVar(), across = wheel.w.div(abs(x)).toVar();
    const foot = smoothstep(0, 0.012, min(round.sub(b), amid.add(across)).sub(max(b.add(round).negate(), amid.sub(across)))).mul(step(0, root));
    return vec4(0, 0, 0, shut.mul(oneMinus(foot)).mul(edge).min(0.97).mul(drop(300, 180, length(positionWorld.sub(cameraPosition)))));
  })();
  return m;
}

const additive = (): THREE.MeshBasicNodeMaterial => adds(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }));

/** `?beams=tall`: as they were, three metres high and with every spot of the picture behind them worked out. */
const LOW = new URLSearchParams(globalThis.location?.search ?? '').get('beams') !== 'tall';

/**
 * The boxes of the low beams, twice over the same list: from outside a box its near sides are drawn, where nothing stands before them, so what a
 * house or another car hides is never worked out; from inside, its far sides, and only where something stands before those.
 */
function beamMeshes(k: Shared): [THREE.Mesh, string[], THREE.Mesh | null] {
  const seen = viewportDepthTexture(screenUV, null, new THREE.DepthTexture(1, 1, THREE.FloatType));
  return [new THREE.Mesh(boxGeometry(), beamMaterial(k, seen, true)), NAMES, LOW ? new THREE.Mesh(boxGeometry(), beamMaterial(k, seen, false)) : null];
}

/**
 * What the low beams reach: a box ahead of the car, brightening whatever the frame already holds inside it. Multiplying
 * what is there keeps black tyres black and lane paint white without knowing the colour of anything.
 */
function beamMaterial(k: Shared, seen: N, within: boolean): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  const A = attribute('carA', 'vec4'), B = attribute('carB', 'vec4'), C = attribute('carC', 'vec4'), P = attribute('position', 'vec3');
  m.side = within ? THREE.BackSide : THREE.FrontSide;
  m.depthTest = LOW;
  m.depthFunc = within ? THREE.GreaterDepth : THREE.LessEqualDepth;
  // no light goes above the lamp's own height and a little, the red ones' above 1.6 m, nor further than 30 m
  const top = LOW ? max(C.y.add(0.4), 1.62) : float(3), ends = LOW ? B.y.add(30.1) : B.y.add(32), z0 = B.z.sub(6);
  const corner = toWorld(vec3(P.x.mul(18).sub(9), mix(float(-3), top, P.y), mix(z0, ends, P.z)), A.w, B.x).add(A.xyz);
  const eye = toCar(cameraPosition.sub(A.xyz), A.w, B.x), room = 1, inIt = step(abs(eye.x), 9 + room).mul(step(-3 - room, eye.y)).mul(step(eye.y, top.add(room))).mul(step(z0.sub(room), eye.z)).mul(step(eye.z, ends.add(room)));
  m.positionNode = LOW ? mix(A.xyz, corner, within ? inIt : oneMinus(inIt)) : corner;
  const at = varying(vec4(A.xyz, A.w)) as N, f = varying(vec4(B.y, B.z, C.x, B.w)) as N, more = varying(vec2(B.x, C.y)) as N;
  m.colorNode = Fn(() => {
    // the surface behind this pixel, in the car's own frame
    const far = metres(seen.r, cameraNear, cameraFar, step(-0.5, cameraProjectionMatrix.element(2).z)).toVar();
    const w = cameraPosition.add(positionWorld.sub(cameraPosition).mul(far.div(positionView.z.negate()))).toVar();
    const nW = normalize(cross(dFdx(w), dFdy(w))).toVar(), p = toCar(w.sub(at.xyz), at.w, more.x).toVar(), light = vec3(0).toVar();
    const inside = step(abs(p.x), 9).mul(step(abs(p.y), 3)).mul(step(far, 1000)).toVar();
    const shine = () => {
      const n = toCar(nW.mul(dot(nW, cameraPosition.sub(w)).sign()), at.w, more.x);
      const z = p.z.sub(f.x).toVar(), lobe = (s: number) => {
        const from = vec3(f.z.mul(s), more.y, 0), to = vec3(p.xy, z).sub(from), L = max(length(to), 0.5), e = to.x.div(z.mul(0.34).add(0.4));
        // dipped: nothing goes above the lamp, and what meets the road square on is lit most
        const cut = drop(0.012, -0.03, to.y.div(max(z, 0.5)));
        return exp(e.mul(e).negate()).mul(cut).mul(max(dot(n, to.div(L).negate()), 0).mul(0.79).add(0.015)).div(L.mul(L).mul(0.035).add(1));
      };
      const head = lobe(-1).add(lobe(1)).mul(smoothstep(0.3, 1.8, z)).mul(drop(30, 12, z)); // not on its own nose
      // so many times what lies there already: where boards and shop windows light the street, a dipped beam adds next to nothing
      const lit = dot(lampLight(w, p.y.max(0)), vec3(0.3, 0.6, 0.1)).div(k.unit).toVar(), much = min(float(0.85).div(lit.add(0.15)), 4);
      // the red ones behind throw most of theirs level and little down: the road is reddest a step or so behind the bumper, and hardly at that
      const b = f.y.sub(p.z).max(0).toVar(), red = (s: number) => {
        const to = p.sub(vec3(f.z.mul(s), 0.85, f.y)).toVar(), L = max(dot(to, to), 0.12).toVar(), r = sqrt(L).toVar();
        return (b.div(r) as N).pow(3).mul(max(dot(n, to.div(r)).negate(), 0)).div(L);
      }, tail = red(-1).add(red(1)).mul(drop(6, 3.5, b)).mul(drop(1.6, 0.9, p.y));
      light.assign(vec3(1, 0.90, 0.74).mul(head).add(vec3(1, 0.05, 0.035).mul(tail).mul(f.w.mul(0.9).add(0.2))).mul(much).mul(inside).mul(k.sky.lamplit));
    };
    if (LOW) If(inside.mul(step(p.y, max(more.y.add(0.4), 1.62))).mul(step(p.z, f.x.add(30.1))).mul(step(f.y.sub(6), p.z)).greaterThan(0), shine); else shine();
    return vec4(light, 0); // it hides nothing: markMoving takes the picture's alpha down by this one
  })();
  return m;
}

/** A glow round each lamp that never shrinks below a point of light. */
function haloMaterial(k: Shared): THREE.MeshBasicNodeMaterial {
  const m = additive(), A = attribute('carA', 'vec4'), B = attribute('carB', 'vec4'), C = attribute('carC', 'vec4'), P = attribute('position', 'vec3');
  const side = P.z.mod(2).mul(2).sub(1), rear = P.z.greaterThan(1.5).select(1, 0), at = mix(vec3(C.x.mul(side), C.y, B.y), vec3(C.z.mul(side), C.w, B.z), rear);
  const w = toWorld(at, A.w, B.x).add(A.xyz), to = cameraPosition.sub(w), L = max(length(to), 0.1), facing = dot(toWorld(vec3(0, 0, 1), A.w, B.x), to.div(L)).mul(mix(float(1), float(-1), rear));
  const size = max(mix(float(0.42), float(0.26), rear).add(L.mul(0.0025)), L.mul(0.0045));
  const right = cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz, upward = cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz;
  m.positionNode = w.add(to.div(L).mul(0.35)).add(right.mul(P.x).add(upward.mul(P.y)).mul(size));
  // lamps throw forward: from the side there is only a little glow
  const beam = max(smoothstep(-0.05, 0.25, facing).mul(mix(facing.max(0).pow(3).mul(0.85).add(0.15), float(1), rear)), smoothstep(-0.7, -0.1, facing).mul(0.12));
  const c = varying(P.xy) as N, tint = varying(mix(vec3(1, 0.92, 0.80).mul(3), vec3(1, 0.035, 0.025).mul(B.w.mul(2).add(1)), rear).mul(beam).mul(exp(L.div(-1800)))) as N;
  m.colorNode = Fn(() => {
    const r = length(c), g = exp(r.mul(r).mul(-28)).mul(1.6).add(exp(r.mul(-5)).mul(0.28)).mul(oneMinus(smoothstep(0.7, 1, r)));
    return vec4(tint.mul(g).mul(k.unit).mul(k.sky.darkness), 1);
  })();
  return m;
}
