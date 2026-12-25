// People on the street: each one a few numbers a frame, whatever they wear and however they walk. Shapes, poses and looks
// are three textures made when the world opens; a crowd at one distance is one draw.
import * as THREE from 'three/webgpu';
import { renderGroup, uniform } from './nodes';
import { ABREAST, ARMS, BONE, BONES, FRAMES, HALTED, IDLES, IDLE_FRAMES, IDLE_SECONDS, TALL, between, cycleOf, layPoses, type ArmStyle, type Doable, type IdleStyle } from './person-gait';
import { PEOPLE_FULL, HANDS, NAMES, Set as Kind, Shapes, stock } from './person-body';
import type { Kit } from './person-kit';
import { LAYINGS } from './person-rig';
import { ClearUmbrellas, TOP } from './brolly';
import { BRIGHTER, LOOK_TEXELS, anyplace, loudness, opens, otherwise, person, unlike, type Person, type Place, type Wish } from './person-dress';
import { contactMaterial, personMaterial } from './person-look';
import { BOTTOMS, TOPS } from './person-cloth';
import type { AirDoc, Cover, SpotDoc, Style } from './folk';
import { aside, later } from './aside';
import { PHONES } from './person-past';
import { Horizon } from './horizon';
import { beat } from './motion';
import type { Sky } from './sky';
import { CROWD_WHOLE, FOR_FIRST, FOR_SECOND, MOVE_THIRD, SunMaps } from './sun-maps';

export interface PersonAt {
  x: number; y: number; z: number;
  /** radians, 0 faces +z, positive turns toward +x */
  yaw: number;
  /** metres a second, 0 stands */
  speed: number;
  /** metres walked so far: the feet are where this says, so it must grow by exactly the ground covered */
  phase: number;
  seed: number;
  /** the speed they walk at when nothing slows them: picks the length of their stride. Give it to anyone who stops and starts. */
  pace?: number;
  /** what the seed would otherwise decide */
  height?: number; female?: boolean; child?: boolean;
  /** 'photo' is taking a picture; or one of the ways of standing: 'phone', 'pockets', 'talk' ... */
  look?: string;
  /** which of the world's kinds of people they are (folk.ts), and the way of dressing that what they do asks for */
  kin?: string; wear?: Style; cover?: Cover;
  /** whoever has the same number goes about together and is of one kind; of one blood they are a family, and look it */
  clan?: number; nth?: number; blood?: boolean;
  /** years, and a side's shirt (person-dress.ts), when they matter */
  age?: number; kit?: Wish['kit'];
  /** at a stand with one foot before the other: how far round a short step */ halted?: number;
  /** what they hold is put into their hands by whoever moves them (`Party.show`): they keep to the pose it was put there in */ held?: boolean;
  /** what the whole body does instead of walking or standing about, and how far round it they are (by the clock when left out) */
  act?: Doable; turn?: number;
  /** what they are going over into, where in it, and how far they have got: 0 to 1 */
  next?: Doable; nextTurn?: number; over?: number;
  /** how far they turn their heads this way and that, 0 to 3, and four times a number of their own up to 255; left out, by what they are at */
  glance?: number;
  /** how others stand round them: 0 nobody does, 1 most of them sit, 2 a few, 3 a throng (thicket in person-look.ts) */
  thick?: number;
  /** how they stand where the ground is not level (doings.ts) */
  brace?: Doable;
  /** going along on wheels: how far it leans to its right and how far its nose is up, radians */
  tilt?: readonly [roll: number, pitch: number];
  /** a motorcyclist's helmet */ crash?: boolean;
  /** no bags: both hands and the back are free for something else. False: nothing in the hands, but maybe on the back */
  free?: boolean;
  /** a bag on a strap across the chest */
  strap?: boolean;
  /** how they sit, for a robe that is to lie as it does on somebody who sits like that */
  laid?: Wish['laid'];
  /** whether an umbrella is over them when it rains, where who goes with whom decides it (person-dress.ts) */
  brolly?: boolean;
  /** these stay the same person for as long as this object lives, so they need looking up only once */
  same?: boolean;
}

/** Levels: how far each reaches (m, at a 50 degree view) and how many of it are drawn at most. */
const REACH = [PEOPLE_FULL ? 18 : 22, 70, 250], CAP = [36, 640, 900], SHADOW = 45, MOST = 2048;
/** From so many metres on whoever has the middle shape has a lighter one of the same points (`afar` in person-body.ts). `?walkers=whole`: nobody does. */
const AFAR = new URLSearchParams(globalThis.location?.search ?? '').get('walkers') === 'whole' ? Infinity : 38;
/** whose shadows are thrown by the middle shape, metres */
const CAST_WELL = 16;
/** Of the first, those beyond so many metres are drawn in the light shape, and so many at most. */
const LIGHT = PEOPLE_FULL ? Infinity : 6, SECOND = PEOPLE_FULL ? 84 : 160;

interface Level { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; a: Float32Array; b: Float32Array; c: Float32Array; t: Float32Array; m: Float32Array; at: THREE.InstancedBufferAttribute[]; n: number; cast: number }
interface Known { who: Person; /** what was asked of them, by which they are dressed again when the weather is another */ seed: number; ask: Wish; row: number; arm: ArmStyle; idle: IdleStyle; /** what else their arms may do while they stand there */ calm: IdleStyle[]; walk: number; key: string; asked: Asked; stays?: boolean; /** as they are in the rain, and how hard it has to fall for that */ wet: boolean; opens: number;
  /** where they were in the last frame but this (p) and in this one */
  /** seen to that nobody close by has the same colour on */
  apart?: boolean;
  went?: { no: number; x: number; y: number; z: number; yaw: number; u: number; had: number; px: number; py: number; pz: number; pyaw: number; pu: number } }
/** More people in their far shape than the street has, written by whoever asked for them (throng.ts). */
export interface Crowd { a: Float32Array; b: Float32Array; c: Float32Array; draw(n: number): void }
/** Where in a row (person-dress.ts) the numbers of shapes stand, and which set each is from. */
const SHAPES: [at: number, set: Kind][] = [[0, Kind.TOP], [2, Kind.HAIR], [3, Kind.HAT], [4, Kind.SHOE], [5, Kind.PROP], [36, Kind.BOTTOM], [37, Kind.DRAPE]];
/** What some of those here have on, and why the shapes for it are made ready. */
export type Worn = Pick<SpotDoc, 'wear' | 'cover' | 'kin'>;
/** what is laid as cloth over whoever sits in it (robes.py) */
const ROBES = /^(vestment|bishop|choir)$/;
/** what is done with hands laid flat, on something or against one another */
const FLAT = /^(sit|sitStair|sitStairLean|sitFold|sitLapW?|sitRestW?|sitTurnW?|sitKnees|sitLean|tailor|kneel|kneelPray|bow|lieBack|lieFront|legsOut|recline|pray|prayOpen|shade|wave|taichi|crawl|breast|tread|float|prone|surf)$/;
/** what leaves one free to look about */
const LOOKS = /^(sit|sitStair|sitFold|sitLapW?|sitRestW?|sitTurnW?|sitKnees|sitCross|clasped|crossed|behind|hip|left|right|tailor|legsOut|lean)$/;
/** ways of standing with both hands empty and open, any of which may follow any other */
const CALM = new Set<string>(['left', 'right', 'pockets', 'crossed', 'clasped', 'hip', 'behind']);
/** whom an unchanging person turned out to be */
const FOUND = Symbol('known');
/** from how much colour on a top is noticed (of 255), and how many metres it is to be from the next like it */
const LOUD = 60, APART = 30;
type Marked = PersonAt & { [FOUND]?: Known };
/** What decides, beside the seed, who somebody is: all that goes into the key they are known by. */
const ASKED = ['female', 'child', 'look', 'free', 'kin', 'wear', 'cover', 'clan', 'nth', 'blood', 'age', 'kit', 'crash', 'strap', 'laid'] as const;
type Asked = Pick<PersonAt, (typeof ASKED)[number]>;
const asked = ({ female, child, look, free, kin, wear, cover, clan, nth, blood, age, kit, crash, strap, laid }: PersonAt): Asked => ({ female, child, look, free, kin, wear, cover, clan, nth, blood, age, kit, crash, strap, laid });
/** Whether that is the same as before; written out, for it is asked some thousand times in a frame. */
const alike = (a: Asked, p: PersonAt): boolean => a.nth === p.nth && a.clan === p.clan && a.female === p.female && a.child === p.child && a.look === p.look && a.free === p.free && a.kin === p.kin && a.wear === p.wear && a.cover === p.cover
  && a.blood === p.blood && a.age === p.age && a.kit === p.kit && a.crash === p.crash && a.strap === p.strap && a.laid === p.laid;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

let laid: Promise<Float32Array> | null = null;
/** The poses are the same in every world: ask for them as soon as it is known that somebody lives in this one. */
export function posesAhead(): void { laid ??= aside('bakePoses', undefined); }

/** Every pose there is, worked out aside, as a picture and as its numbers. */
function posed(): { texture: THREE.DataTexture; data: Float32Array } {
  const { rows } = layPoses(), tall = Math.ceil(rows / ABREAST), data = new Float32Array(tall * ABREAST * BONES * 8), texture = new THREE.DataTexture(data, BONES * 2 * ABREAST, tall, THREE.RGBAFormat, THREE.FloatType);
  posesAhead();
  later(laid!.then((d) => { data.set(d); texture.needsUpdate = true; }), true);
  laid = null;
  return { texture, data };
}

export class People {
  readonly group = new THREE.Group();
  private list: PersonAt[] = [];
  private readonly poses = { ...layPoses(), ...posed() };
  private readonly looks = new Float32Array(MOST * LOOK_TEXELS * 4);
  private readonly looksTex: THREE.DataTexture;
  private readonly known = new Map<string, Known>();
  private readonly rows: (Known | undefined)[] = [];
  private last = 0;
  private readonly levels: Level[];
  /** the robes of those near by, and of those close by */
  private readonly robes: Level[];
  /** whoever is close by, but not within arm's reach or not among the first: a lighter shape */
  private readonly second: Level;
  /** whoever is too far off for the middle shape and too near for the far one */
  private readonly afar: Level;
  private readonly shades: Level[];
  private readonly maps: SunMaps | null;
  /** the dark under the shoes: of the near and the middle ones, and of those far off */
  private readonly contacts: { geo: THREE.InstancedBufferGeometry; of: Level; lean: THREE.InstancedBufferAttribute }[];
  /** the bodies alone, without the dark under their shoes */
  get bodies(): THREE.Object3D[] { return [...this.levels, this.second, this.afar, ...this.robes].map((l) => l.mesh); }
  /** how the ground rises to the east and to the south under each of them, which the dark under the shoes lies on */
  /** how high the ground is, for those who come with one */
  ground: ((x: number, z: number) => number) | null = null;
  /** how high the grass about somebody's shoes is, metres: the dark under them lies on it and not in it */
  turf: ((x: number, z: number) => number) | null = null;
  private readonly clock = uniform(0).setGroup(renderGroup);
  private readonly frustum = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere(new THREE.Vector3(), 1.3);

  private readonly shapes: Shapes;
  readonly place: Place;
  /** Goes up when everybody has changed clothes. */
  worn = 0;
  /** everybody as they will be in the weather to come, as far as that is worked out */
  private change: { air: AirDoc; went: number; who: Map<Known, Person>; planned: boolean } | null = null;
  /** The weather is being told from outside, so what the world was made with no longer counts. */
  private told = false;

  /** `kit`: heads and hands, from `loadKit`; `place`: the air and the kinds of people there are (or 0 deep winter .. 1 high summer, and anybody); `spots`: what they may be found doing. */
  constructor(private readonly sky: Sky, kit: Kit, place: Place | number = 0.6, private readonly spots: readonly Worn[] = []) {
    this.place = typeof place === 'number' ? anyplace(place * 34 - 6) : place;
    this.looksTex = new THREE.DataTexture(this.looks, LOOK_TEXELS, MOST, THREE.RGBAFormat, THREE.FloatType);
    this.looksTex.needsUpdate = true;
    const shapes = (this.shapes = new Shapes(kit, People.wanted(spots, this.place), this.room(spots))), T = { kit, shapes: shapes.texture, poses: this.poses.texture, looks: this.looksTex, clock: this.clock, rain: this.rain, snow: this.snow, sun: sky?.sunDir };
    const make = (base: THREE.BufferGeometry, cap: number, material: THREE.Material, name: string, casts: boolean): Level => {
      const geo = new THREE.InstancedBufferGeometry();
      geo.index = base.index;
      for (const k of ['position', 'at']) geo.setAttribute(k, base.getAttribute(k));
      const at = ['pa', 'pb', 'pc', 'pt', 'pm'].map((k, j) => {
        const q = new THREE.InstancedBufferAttribute(new Float32Array(cap * (j === 3 ? 3 : 4)), j === 3 ? 3 : 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
        geo.setAttribute(k, q);
        return q;
      });
      geo.instanceCount = 0;
      const mesh = new THREE.Mesh(geo, material);
      mesh.name = name;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.castShadow = casts;
      this.group.add(mesh);
      return { mesh, geo, a: at[0].array as Float32Array, b: at[1].array as Float32Array, c: at[2].array as Float32Array, t: at[3].array as Float32Array, m: at[4].array as Float32Array, at, n: 0, cast: 0 };
    };
    this.levels = shapes.levels.map((base, i) => make(base, CAP[i] + (i === 1 ? CAP[0] + SECOND + 200 : 0), personMaterial(T, i as 0), ['people near', 'people', 'people far'][i], CROWD_WHOLE && i > 1));
    this.robes = shapes.robes.map((base, i) => make(base, i ? SECOND : CAP[0], this.levels[0].mesh.material as THREE.Material, ['robes near', 'robes close by'][i], false));
    this.second = make(shapes.close, SECOND, this.levels[0].mesh.material as THREE.Material, 'people close by', false);
    this.afar = make(shapes.afar, CAP[1], this.levels[1].mesh.material as THREE.Material, 'people from afar', false);
    // the shadows of the near and the middle ones, and of those just out of view: the middle shape where a pixel of the map is a finger's breadth, further off the far one, once for each of the sun's maps they fall into (sun-maps.ts)
    const maps = sky?.sun.shadow as unknown;
    this.maps = maps instanceof SunMaps ? maps : null;
    this.brollies.push({ geo: this.levels[2].geo, dry: shapes.dry });
    this.shades = [[FOR_FIRST, ...(this.maps ? [] : [MOVE_THIRD])], [FOR_SECOND], [MOVE_THIRD], ...(this.maps && !CROWD_WHOLE ? [[FOR_FIRST]] : [])].map((on, i) => {
      const from = this.levels[i && this.maps && !CROWD_WHOLE ? 2 : 1], geo = new THREE.InstancedBufferGeometry(), cap = CAP[0] + SECOND + CAP[1] + CAP[2] + 200;
      geo.index = from.geo.index;
      for (const k of ['position', 'at']) geo.setAttribute(k, from.geo.getAttribute(k));
      const at = ['pa', 'pb', 'pc', 'pt', 'pm'].map((k, j) => {
        const q = new THREE.InstancedBufferAttribute(new Float32Array(cap * (j === 3 ? 3 : 4)), j === 3 ? 3 : 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
        geo.setAttribute(k, q);
        return q;
      });
      geo.instanceCount = 0;
      if (from === this.levels[2]) geo.setDrawRange(0, shapes.dry);
      const mesh = new THREE.Mesh(geo, from.mesh.material);
      mesh.name = `people, shadow ${i + 1}`;
      mesh.frustumCulled = mesh.visible = false;
      mesh.castShadow = true;
      on.forEach((l, k) => (k ? mesh.layers.enable(l) : mesh.layers.set(l)));
      this.group.add(mesh);
      return { mesh, geo, a: at[0].array as Float32Array, b: at[1].array as Float32Array, c: at[2].array as Float32Array, t: at[3].array as Float32Array, m: at[4].array as Float32Array, at, n: 0, cast: 0 };
    });
    // the dark under the shoes, for everybody in view
    const under = contactMaterial(T);
    this.contacts = [this.levels[1], this.levels[2], this.afar].map((of, i) => {
      const geo = new THREE.InstancedBufferGeometry(), lean = new THREE.InstancedBufferAttribute(new Float32Array((of.a.length / 4) * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5], 3));
      geo.setIndex([0, 2, 1, 0, 3, 2]);
      ['pa', 'pb', 'pc'].forEach((k, j) => geo.setAttribute(k, of.at[j]));
      geo.setAttribute('lean', lean);
      geo.instanceCount = 0;
      const soft = new THREE.Mesh(geo, under);
      soft.name = ['people contact', 'people contact, far off', 'people contact, from afar'][i];
      soft.frustumCulled = false;
      soft.renderOrder = 2;
      this.group.add(soft);
      return { geo, of, lean };
    });
    this.group.add(this.clear.mesh);
  }

  /** Make those shapes before there is a world to walk about in, in pieces between two frames (breath.ts): `place` as it will be. */
  static *ahead(kit: Kit, place: Place): Generator<void, void> { yield* stock(kit, People.wanted([], place)); }

  /** The shapes a crowd here is likely to have on, those of most of them first. */
  private static wanted(spots: readonly Worn[], place: Place, sure?: Iterable<Person>, share = 1): Partial<Record<Kind, number[]>> {
    const count = new Map<Kind, Map<number, number>>(), see = (w: Wish, n: number, from: number, much: number): void => {
      for (let i = 0; i < n; i++) { add(person(from + i * 7, place, { ...w, child: i % 8 === 7 }).row, much); }
    }, add = (row: number[], much: number): void => { for (const [at, set] of SHAPES) { const m = count.get(set) ?? count.set(set, new Map()).get(set)!; m.set(row[at], (m.get(row[at]) ?? 0) + much); } };
    if (sure) for (const { row } of sure) add(row, 3);
    see({}, Math.round(240 * share), 1, 1);
    see({ rain: true }, Math.round(60 * share), 1, 0.3);
    const seen = new Set<string>();
    for (const s of spots) { const k = `${s.wear}|${s.cover}|${s.kin}`; if (s.wear && !seen.has(k)) { seen.add(k); see({ kin: s.kin, wear: s.wear, cover: s.cover, free: true }, Math.round(24 * share), 5000 + seen.size * 100, 0.7); if (ROBES.test(s.wear)) for (const laid of LAYINGS) see({ wear: s.wear, cover: 'none', female: false, laid }, 8, 5000 + seen.size * 100, 0.7); } }
    // nothing at all comes first: the shaders know it as nought
    return Object.fromEntries(SHAPES.map(([, set]) => { const m = count.get(set)!, l = [...m.entries()].sort((a, b) => b[1] - a[1]).map((q) => q[0]); return [set, NAMES[set][0] === 'none' ? [0, ...l.filter((q) => q)] : l]; }));
  }

  /** How many of each kind of shape a crowd here has on at most, in any weather. */
  private room(spots: readonly Worn[]): Partial<Record<Kind, number>> {
    const most: Partial<Record<Kind, number>> = {};
    for (const feels of [-14, -2, 7, 16, 28]) for (const [s, l] of Object.entries(People.wanted(spots, { ...this.place, air: { feels, wind: 2, wet: feels < 0 ? 0.5 : 0, sun: 0.6, snow: feels < 0 } }, undefined, 0.5))) most[Number(s) as Kind] = Math.max(most[Number(s) as Kind] ?? 0, l!.length);
    return most;
  }

  /** Somebody in particular, standing. `look: 'photo'` holds a phone up to take a picture. */
  standing(o: { height: number; seed?: number; female?: boolean; look?: string; x?: number; y?: number; z?: number; yaw?: number }): PersonAt {
    return { x: o.x ?? 0, y: o.y ?? 0, z: o.z ?? 0, yaw: o.yaw ?? 0, speed: 0, phase: 0, seed: o.seed ?? 1, height: o.height, female: o.female, look: o.look ?? 'photo' };
  }

  /** Who a seed is, before they are placed: how tall, and whether a woman or old. */
  who(seed: number, wish: Wish = {}): Person {
    return this.know({ x: 0, y: 0, z: 0, yaw: 0, speed: 0, phase: 0, seed, ...wish }).who;
  }

  set(list: PersonAt[]): void {
    this.list = list;
  }

  /** How hard it rains, 0 to 1. A world that was made for a day of rain has them ready for it from the start. */
  readonly rain = uniform(0).setGroup(renderGroup);
  /** How much snow lies on whoever is out in it, 0 to 1. */
  readonly snow = uniform(0).setGroup(renderGroup);
  /** Rain or, when the air says so, snow comes down so hard. */
  raining(hard: number): void { const { air } = this.place; this.snow.value = air.snow ? smooth(0.02, 0.5, hard) : 0; this.rain.value = Math.max(hard, !this.told && !air.snow && air.wet > 0.2 ? 0.6 : 0); for (const g of this.brollies) g.geo.setDrawRange(0, this.rain.value ? Infinity : g.dry); }
  private readonly clear = new ClearUmbrellas();
  private readonly top = new THREE.Vector3(); private readonly held = new THREE.Quaternion();
  /** the shapes for those far off, whose umbrellas come last in them and are left out while it is dry; and how much comes before those */
  private readonly brollies: { geo: THREE.BufferGeometry; dry: number }[] = [];

  private readonly seeds = new Map<number, Known>();
  private know(p: PersonAt, hard = this.rain.value as number): Known {
    const found = (p as Marked)[FOUND];
    if (found && p.same && this.rows[found.row] === found && found.wet === hard > found.opens) return found;
    // whoever had this seed last is nearly always who is meant, and in the rain it hangs on what their hands do too
    const last = this.seeds.get(p.seed);
    if (last && !last.wet && this.rows[last.row] === last && hard <= last.opens && alike(last.asked, p)) { if (p.same) (p as Marked)[FOUND] = last; return last; }
    const at = opens(p.seed), wet = hard > at;
    const key = `${p.seed}|${p.female ?? ''}|${p.child ?? ''}|${p.look ?? ''}|${p.free ?? ''}|${p.kin ?? ''}|${p.wear ?? ''}|${p.cover ?? ''}|${p.clan ?? ''}|${p.nth ?? ''}|${p.blood ?? ''}|${p.age ?? ''}|${p.kit ?? ''}|${p.crash ?? ''}|${p.strap ?? ''}|${p.laid ?? ''}${wet ? `|wet${p.brolly ?? ''}${this.busy(p) ? 'b' : ''}` : ''}`;
    let k = this.known.get(key);
    if (k) { this.seeds.set(p.seed, k); if (p.same) (p as Marked)[FOUND] = k; return k; }
    const ask: Wish = { female: p.female, child: p.child, look: p.look, free: p.free, kin: p.kin, wear: p.wear, cover: p.cover, clan: p.clan, nth: p.nth, blood: p.blood, age: p.age, kit: p.kit, crash: p.crash, strap: p.strap, laid: this.shapes.robed ? p.laid : undefined, ...(wet ? { rain: true, brolly: this.busy(p) ? false : p.brolly } : {}) }, who = this.dress(p.seed, ask, this.place);
    for (let n = 0; n < MOST && this.rows[this.last % MOST]?.stays; n++) this.last++;
    const row = this.last++ % MOST, gone = this.rows[row];
    // the longest known makes room
    if (gone) { this.robbed = true; this.known.delete(gone.key); if (this.seeds.get(gone.seed) === gone) this.seeds.delete(gone.seed); }
    this.known.set(key, (k = { who, seed: p.seed, ask, row, ...this.manner(who, ask), key, asked: asked(p), wet, opens: at }));
    this.seeds.set(p.seed, k);
    this.enter(k);
    this.rows[row] = k;
    if (p.same) (p as Marked)[FOUND] = k;
    return k;
  }

  /** Somebody as the weather of a place has them dressed. */
  private dress(seed: number, ask: Wish, place: Place): Person {
    const who = person(seed, place, ask);
    // what hangs from a hand would be waved about with it
    if (ask.free || (ask.free === false && (who.prop === 'handbag' || who.prop === 'shopping' || who.prop === 'umbrella'))) { who.prop = 'none'; who.row[5] = who.row[61] = 0; }
    return who;
  }
  /** What they do with their arms, walking and standing, in what they have on. */
  private manner(who: Person, ask: Wish): Pick<Known, 'arm' | 'idle' | 'calm' | 'walk'> {
    const r = who.r, r2 = (r * 17.31) % 1, cold = this.place.air.feels < 12, umbrella = who.prop === 'umbrella';
    const carries = who.prop === 'handbag' || who.prop === 'shopping', strap = /pack|tote/.test(who.prop);
    // hands go behind the back or into pockets only where a garment lets them
    const caped = /blanket|poncho|agbada|chasuble|surplice|shawl/.test(who.wears.drape), pockets = !caped && !/Legs|Sari|Sarong|Wrap|Lungi|Chima|Skirt|Corte|Kit|Brief|Trunks/.test(who.wears.bottom);
    const arm: ArmStyle = umbrella ? 'strap' : ask.free ? 'swing' : carries ? 'bag' : who.prop === 'tote' ? 'strap' : strap && r < 0.35 ? 'strap' : who.child || caped ? 'swing' : pockets && r < (cold ? 0.34 : 0.10) ? 'pockets' : pockets && r < (cold ? 0.44 : 0.20) ? 'pocket' : r > 0.80 && !ask.nth ? 'phone' : 'swing'; // of those out together, only the first looks at a phone
    const ways: IdleStyle[] = umbrella ? ['strap'] : ask.free ? ['left', 'right', 'hip', 'behind'] : carries ? ['bag'] : strap && r < 0.6 ? ['strap', 'phone'] : who.child ? ['left', 'right', 'left', 'right', 'behind', 'talk'] : ['left', 'right', 'pockets', 'phone', 'phone', 'crossed', 'clasped', 'talk', 'hip', 'behind', 'pockets'].filter((w) => (pockets || w !== 'pockets') && (!caped || !/hip|behind|crossed/.test(w)) && (!/agbada|chasuble|surplice/.test(who.wears.drape) || /left|right/.test(w))) as IdleStyle[];
    const wish = ask.look as IdleStyle, idle = this.then(IDLES.includes(wish) ? wish : ways[Math.floor(r2 * ways.length)]) as IdleStyle;
    return { arm: this.then(ARMS.includes(wish as ArmStyle) ? (wish as ArmStyle) : arm) as ArmStyle, idle, calm: ways.filter((w) => CALM.has(w)), walk: who.old ? 0 : -1 };
  }
  /** which other colour somebody was given, by their key: 0 for their own */
  private readonly settled = new Map<string, number>();
  /** Whoever comes into the picture in a loud top that somebody near has on already wears another. Black, gray, navy and white may meet. */
  private apart(k: Known, p: PersonAt): void {
    k.apart = true;
    if (k.stays || p.same || !k.who.chose || loudness(k.who) < LOUD) return;
    // (whoever had to make room for others and is back has on what they had)
    const own = k.key.split('|wet')[0], had = this.settled.get(own);
    if (had !== undefined) { if (had) { k.who = otherwise(k.who, had, k.seed); this.enter(k); } return; }
    const near: [who: Person, far: number][] = [];
    for (const q of this.rows) if (q && q !== k && q.apart && q.went && loudness(q.who) >= LOUD) { const d = Math.hypot(q.went.x - p.x, q.went.z - p.z); if (d < APART) near.push([q.who, d]); }
    let best = k.who, most = -1, which = 0;
    for (let n = 0; n <= BRIGHTER + 1 && most < APART; n++) {
      const who = n ? otherwise(k.who, n, k.seed) : k.who;
      let clear = APART;
      if (n <= BRIGHTER) for (const [q, d] of near) if (d < clear && unlike(who, q) < 0.12) clear = d;
      if (clear > most) { most = clear; best = who; which = n; }
    }
    if (this.settled.size > 20000) this.settled.clear();
    this.settled.set(own, which);
    if (best !== k.who) { k.who = best; this.enter(k); }
  }
  /** What the card is to know of them. */
  private enter(k: Known): void {
    this.looks.set(k.who.row, k.row * LOOK_TEXELS * 4);
    for (const [at, set] of SHAPES) this.looks[k.row * LOOK_TEXELS * 4 + at] = this.shapes.slot(set, k.who.row[at]);
    this.looksTex.needsUpdate = true;
  }

  /** Another day's weather: everybody is dressed for it, being who they were. That is worked out a little in each frame and shown all at once when it is done; `now`: at once. */
  weather(air: AirDoc, now = false): void {
    this.told = true;
    const was = this.change?.air ?? this.place.air;
    // nobody goes home to change for a degree or two
    if (Math.abs(was.feels - air.feels) < 2.5 && was.snow === air.snow && was.sun > 0.45 === air.sun > 0.45 && was.wet > 0.2 === air.wet > 0.2) { was.wet = air.wet; was.wind = air.wind; if (now) this.changing(Infinity); return; }
    this.change = { air: { ...air }, went: 0, who: new Map(), planned: false };
    if (now) this.changing(Infinity);
  }
  /** Whether everybody is in what the weather asks for. */
  get dressed(): boolean { return !this.change; }
  /** Whether nothing is left to be made for them. */
  get ready(): boolean { return !this.change && this.shapes.whole; }
  private changing(ms: number): void {
    const c = this.change;
    if (!c) return;
    const t0 = performance.now(), place = { ...this.place, air: c.air };
    for (; c.went < MOST; c.went++) { if (performance.now() - t0 > ms) return; const k = this.rows[c.went]; if (k) c.who.set(k, this.dress(k.seed, k.ask, place)); }
    if (!c.planned) { this.shapes.change(People.wanted(this.spots, place, c.who.values(), 0.5)); c.planned = true; return ms === Infinity ? this.changing(ms) : undefined; }
    if (!this.shapes.ahead(ms)) return;
    this.shapes.turn();
    this.place.air = c.air;
    this.change = null;
    this.settled.clear();
    for (const k of this.rows) if (k) { k.who = c.who.get(k) ?? this.dress(k.seed, k.ask, this.place); Object.assign(k, this.manner(k.who, k.ask)); k.apart = false; this.enter(k); }
    this.worn++;
  }

  /** Whether somebody has an umbrella up. */
  shelters(p: PersonAt): boolean { return this.know(p).who.prop === 'umbrella'; }

  /** Both hands are needed for what they do, so none is left for an umbrella. */
  private busy(p: PersonAt): boolean { return !!p.act && !/^(steep|up|down|drop|sitBrolly)$/.test(p.act); }

  /** Before there were telephones to look at, or to take pictures with, hands did something else. */
  private then(a: string): string {
    return (this.place.year ?? 9999) >= PHONES ? a : a === 'photo' || a === 'photoHigh' ? 'hip' : a === 'phone' ? 'crossed' : a;
  }

  /** Nobody in a skirt to the knee sits on the ground with knees up or apart: they kneel. */
  private acts(a: Doable, k: Known): Doable {
    a = this.then(a) as Doable;
    if (/^lean(Phone|Talk)?$/.test(a) && (k.who.old || BOTTOMS[k.who.wears.bottom]?.skirt)) return 'leanRest'; // (no shoe up on the wall)
    if (a === 'shade' && !(this.place.air.sun > 0.45)) return 'hip'; // no hand before the eyes without sun
    // nor does anybody in a robe or a skirt to the shoes cross their legs: it would part
    if (a === 'sitCross' && ((TOPS[k.who.wears.top]?.hem ?? 1) < 0.3 || (BOTTOMS[k.who.wears.bottom]?.skirt?.hem ?? 1) < 0.3)) return 'sit';
    return (a === 'kneesUp' || a.startsWith('tailor')) && (/Pollera|Knee|Pencil|Pleated/.test(k.who.wears.bottom) || /fDress|fShift|cDress/.test(k.who.wears.top)) ? 'kneel' : a;
  }

  /** Which rows of the poses somebody is between: into `at` as two rows, how far between, a third and how much of it. */
  private frame(p: PersonAt, k: Known, s: number, time: number): Float64Array {
    const at = this.at, T = this.poses, small = k.who.female || k.who.child;
    if (p.act) {
      const A = T.loops[this.acts(p.act, k)], r = A.row[small ? 1 : 0];
      let u = p.turn ?? (A.metres ? 0 : time / A.length + ((p.seed * 0.618) % 1));
      u = (u - Math.floor(u)) * A.frames;
      const j = Math.floor(u) % A.frames;
      at[0] = r + j; at[1] = r + ((j + 1) % A.frames); at[2] = u - Math.floor(u); at[3] = r; at[4] = 0;
    } else if (p.halted !== undefined) {
      // (a pose of its own, and not half a walk: hands on the hips and hands that swing have nothing between them)
      const u = p.halted * FRAMES, j = Math.floor(u) % FRAMES, row = T.walkRow(small, HALTED, k.arm);
      at[0] = at[3] = row + j; at[1] = row + ((j + 1) % FRAMES); at[2] = u - Math.floor(u); at[4] = 0;
    } else {
      const move = smooth(0.02, 0.45, p.speed);
      // standing: a slow loop, each at their own point in it
      const t = ((time / IDLE_SECONDS + ((p.seed * 0.618) % 1) + 1) % 1) * IDLE_FRAMES, i0 = Math.floor(t) % IDLE_FRAMES, stand = T.idleRow(small, k.idle);
      at[0] = at[3] = stand + i0; at[1] = stand + ((i0 + 1) % IDLE_FRAMES); at[2] = t - Math.floor(t); at[4] = 0;
      if (move > 0) {
        const pace = (p.pace ?? p.speed) / s, w = k.walk >= 0 ? k.walk : pace < 1.12 ? 1 : pace < 1.55 ? 2 : 3, c = p.phase / (cycleOf(w) * s), u = (c - Math.floor(c)) * FRAMES, j = Math.floor(u) % FRAMES, row = T.walkRow(small, w, k.arm);
        at[0] = row + j; at[1] = row + ((j + 1) % FRAMES); at[2] = u - Math.floor(u); at[4] = 1 - move;
      }
    }
    if (p.next && p.over && p.over > at[4]) { const B = T.loops[p.next], v = p.nextTurn ?? 0; at[3] = B.row[small ? 1 : 0] + (Math.round((v - Math.floor(v)) * B.frames) % B.frames); at[4] = p.over; }
    return at;
  }
  private readonly at = new Float64Array(5);

  /** Where a bone of somebody has got to: how it is turned and where a point of it is, the point given as in the modelled body. World metres. */
  bone(p: PersonAt, b: number, time: number, point: THREE.Vector3, turned: THREE.Quaternion): THREE.Vector3 {
    const k = this.know(p), s = (p.height ?? k.who.height) / TALL;
    between(this.poses.data, this.frame(p, k, s, time), b, k.who.female || k.who.child, point, turned).multiplyScalar(s);
    const c = Math.cos(p.yaw), n = Math.sin(p.yaw), x = point.x * c + point.z * n;
    point.set(x + p.x, point.y + p.y, point.z * c - point.x * n + p.z);
    turned.premultiply(this.spin.set(0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2)));
    return point;
  }
  private readonly spin = new THREE.Quaternion();
  /** How long one round of an act is: seconds, or metres for someone of the usual height. */
  round(a: Doable): number { return this.poses.loops[a].length; }
  /** How big they are against the body the poses are for. */
  scale(p: PersonAt): number { return (p.height ?? this.know(p).who.height) / TALL; }

  /** Writes one person into a level's row. */
  private put(L: Pick<Level, 'a' | 'b' | 'c'> & { t?: Float32Array; m?: Float32Array }, i: number, p: PersonAt, time: number, shade = false): void {
    const o = i * 4, { row } = this;
    if (this.laid !== p) { this.lay(p, time); this.laid = p; }
    L.a[o] = p.x; L.a[o + 1] = p.y; L.a[o + 2] = p.z; L.a[o + 3] = p.yaw;
    if (L.t) { const t = i * 3, lean = p.tilt; L.t[t] = lean ? lean[0] : 0; L.t[t + 1] = lean ? lean[1] : 0; L.t[t + 2] = this.went[4]; }
    if (L.m) for (let j = 0; j < 4; j++) L.m[o + j] = this.went[j];
    L.b[o] = row[0]; L.b[o + 1] = row[1]; L.b[o + 2] = row[2]; L.b[o + 3] = row[3];
    L.c[o] = row[4]; L.c[o + 1] = row[5] + (shade ? 2048 : 0); L.c[o + 2] = row[6]; L.c[o + 3] = row[7];
  }
  /** what was last written, and of whom: most are written two to four times, for the eye and for each of the sun's maps */
  private readonly row = new Float64Array(8);
  private laid: PersonAt | null = null;
  /** How far they went since the last frame: metres along x, y and z, how far round, and how many rows of the poses. */
  private readonly went = new Float64Array(5);
  /** By where they were in the last frame, or if that isn't known by how fast they go. */
  private step(p: PersonAt, k: Known, s: number, at: Float64Array): void {
    if (!k.apart) this.apart(k, p);
    const { went } = this, w = (k.went ??= { no: -1, x: 0, y: 0, z: 0, yaw: 0, u: 0, had: -1, px: 0, py: 0, pz: 0, pyaw: 0, pu: 0 }), u = at[0] + at[2];
    if (w.no !== beat.no) { w.had = w.no; w.px = w.x; w.py = w.y; w.pz = w.z; w.pyaw = w.yaw; w.pu = w.u; w.no = beat.no; w.x = p.x; w.y = p.y; w.z = p.z; w.yaw = p.yaw; w.u = u; }
    went.fill(0);
    if (!beat.dt) return;
    const x = p.x - w.px, y = p.y - w.py, z = p.z - w.pz;
    // (two of the same looks may be about: whoever seems to have leapt is the other one)
    if (w.had === beat.no - 1 && x * x + y * y + z * z < Math.min(0.5, 25 * beat.dt) ** 2) {
      let du = u - w.pu;
      if (du < -FRAMES / 2 && !p.act && p.speed) du += FRAMES;
      went[0] = x; went[1] = y; went[2] = z; went[3] = Math.atan2(Math.sin(p.yaw - w.pyaw), Math.cos(p.yaw - w.pyaw)); went[4] = Math.abs(du) < 4 ? du : 0;
    } else if (p.speed) { const d = p.speed * beat.dt; went[0] = Math.sin(p.yaw) * d; went[2] = Math.cos(p.yaw) * d; if (!p.act) went[4] = (d / (cycleOf(k.walk >= 0 ? k.walk : 2) * s)) * FRAMES; }
  }
  /** Works out what is written of somebody: their pose, their clothes, and what their hands and head do. */
  private lay(p: PersonAt, time: number): void {
    const { row } = this, k = this.know(p), s = (p.height ?? k.who.height) / TALL, sex = k.who.female || k.who.child ? HANDS.length : 0, at = this.frame(p, k, s, time);
    this.step(p, k, s, at);
    row[0] = at[0]; row[1] = at[1]; row[2] = at[2]; row[3] = s;
    let left: number, right: number;
    const doing = p.act && this.acts(p.act, k), steps = p.speed > 0.23 || p.halted !== undefined, talks = doing ? /talk/i.test(doing) : p.speed < 0.1 && !steps && k.idle === 'talk';
    if (doing) {
      [left, right] = this.poses.loops[doing].hands;
      if (doing === 'point') right = 4;
      else if (FLAT.test(doing)) { const own = /Lap|Rest|Turn/.test(doing) ? p.seed * 7 + Math.round((p.x + p.z) * 31) : 0; if (!left && own % 5 < 2) left = 3; if (!right && own % 7 < 3) right = 3; } // (on a robe most hands lie easy)
    }
    else {
      // each hand: open, round a phone, or closed on a strap or a handle
      const phone = steps ? k.arm === 'phone' : k.idle === 'phone' || k.idle === 'photo', strap = steps ? k.arm === 'strap' : k.idle === 'strap', bag = k.who.prop === 'handbag' || k.who.prop === 'shopping';
      left = strap ? 2 : 0; right = phone ? 1 : bag ? 2 : 0;
    }
    row[4] = k.row; row[5] = sex + left + (sex + right) * 32 + (talks ? 1024 : 0) + 4096 * (p.glance ?? (doing ? (LOOKS.test(doing) ? 2 : 0) : p.speed > 0.23 ? 1 : right === 1 || talks ? 0 : 2) + 4 * (p.seed & 255)) + 4194304 * (p.thick ?? 0); row[6] = at[3]; row[7] = at[4];
    if (this.alone) this.leave(p, k);
  }

  /** whether whoever is written now is not seen to again until the eye moves */
  private alone = false;
  /** Nobody who only stands or sits there is worked out again from frame to frame, and yet nobody is a statue: the shader goes on with their loop by its own clock, and now and then
   *  has them do something else with their arms (`goesOn` in person-look.ts). Here it is told which loop, and what else. */
  private leave(p: PersonAt, k: Known): void {
    const { row, poses: T } = this, sex = k.who.female || k.who.child ? 1 : 0, own = Math.floor(((p.seed * 0.618) % 1) * 997);
    if (p.held || p.turn !== undefined || p.speed > 0.02) return;
    if (p.halted !== undefined) {
      // (one foot stays before the other: only the arms are another's)
      const other: ArmStyle | null = k.arm === 'pockets' ? 'swing' : k.arm === 'swing' && k.calm.includes('pockets') ? 'pockets' : null, j = Math.round(p.halted * FRAMES) % FRAMES;
      if (other) { row[0] = row[1] = T.walkRow(!!sex, HALTED, k.arm) + j; row[2] = 0; row[6] = T.walkRow(!!sex, HALTED, other) + j; row[7] = -1; }
      return;
    }
    const act = p.next && (p.over ?? 0) > 0.5 ? p.next : p.act ? this.acts(p.act, k) : k.idle, A = T.loops[act];
    if (A.metres) return;
    row[0] = A.row[sex]; row[1] = -(A.frames + 256 * Math.round(A.length * 8)); row[2] = (p.seed * 0.618) % 1; row[6] = row[0]; row[7] = 0;
    if (!CALM.has(act)) return;
    const others = k.calm.filter((w) => w !== act);
    if (others.length) { row[6] = T.loops[others[own % others.length]].row[sex]; row[7] = -1; }
  }

  /** Somebody who is to keep their row for good, as they are or as they will be in the rain; which one it is. */
  keep(p: PersonAt, wet = false): number { const k = this.know(p, wet ? 1 : 0); k.stays = true; return k.row; }
  /** What whoever has a row carries, and whether that is an umbrella. */
  has(row: number): string { return this.rows[row]?.who.prop ?? 'none'; }
  holds(row: number): boolean { return this.has(row) === 'umbrella'; }
  /** What the shaders read the clothes and skin of a row from. */
  get faces(): THREE.DataTexture { return this.looksTex; }
  /** Room for so many more, drawn as those far off are. */
  crowd(most: number): Crowd {
    const from = this.levels[2], geo = new THREE.InstancedBufferGeometry();
    geo.index = from.geo.index;
    for (const k of ['position', 'at']) geo.setAttribute(k, from.geo.getAttribute(k));
    const at = ['pa', 'pb', 'pc'].map((k) => { const q = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute; geo.setAttribute(k, q); return q; });
    for (const [k, n] of [['pt', 3], ['pm', 4]] as const) geo.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(most * n), n)); // nobody in a crowd leans, or goes far
    geo.instanceCount = 0;
    this.brollies.push({ geo, dry: this.shapes.dry });
    const mesh = new THREE.Mesh(geo, from.mesh.material);
    mesh.name = 'a crowd'; mesh.frustumCulled = mesh.visible = false; mesh.receiveShadow = true; mesh.castShadow = CROWD_WHOLE; // (throng.ts has simpler ones throw its shadows)
    this.group.add(mesh);
    return { a: at[0].array as Float32Array, b: at[1].array as Float32Array, c: at[2].array as Float32Array, draw(n) {
      geo.instanceCount = n;
      mesh.visible = n > 0;
      if (n) for (const q of at) { q.clearUpdateRanges(); q.addUpdateRange(0, n * 4); q.needsUpdate = true; }
    } };
  }
  /** Writes one of a crowd. */
  write(a: Float32Array, b: Float32Array, c: Float32Array, i: number, p: PersonAt, time: number): void { this.laid = null; this.put({ a, b, c }, i, p, time); }

  private readonly close: number[] = [];
  /** They look about them, though nothing else of them stirs. */
  look(time: number): void { this.clock.value = time; }
  /** what was drawn of those who stand, when they and the eye were last seen to: how many there were, rows of each level, those near by, and how near one had to be for the best shapes */
  private stood: { stand: number; rows: number[]; later: PersonAt[]; best: number; last: number } | null = null;
  /** somebody had to give up their row of clothes since then */
  private robbed = false;
  /** `time`: how far they are with what they do; `now`: with looking about, which goes on when all else is at a stand. `stand`: so many at the head of the list are at a stand;
   *  `only`: neither they nor the eye have moved since the last time, so that only the others need writing. */
  update(camera: THREE.PerspectiveCamera, time: number, now = time, stand = 0, only = false): void {
    this.clock.value = now;
    const held = only && !this.robbed && !this.rain.value && this.stood?.stand === stand ? this.stood : null;
    this.laid = null;
    this.changing(3);
    this.shapes.more();
    const e = camera.position, zoom = Math.tan((25 * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360);
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    const [near, mid, far] = this.levels, next = this.second, { afar } = this, later: PersonAt[] = held ? held.later.slice() : [];
    const every = [...this.levels, next, afar, ...this.robes, ...this.shades], first = held?.rows ?? every.map(() => 0);
    every.forEach((L, i) => { L.n = first[i]; });
    if (!held) { this.robbed = false; this.stood = null; this.clear.begin(); }
    // how much broader they are for the sun than for the eye: half a pixel of the map, and from 12 m on what makes up for a shadow lying so flat to the eye
    // that a leg's is a quarter of a pixel high and the body's stands apart from the shoes
    const day = (this.sky?.sunDir.value.y ?? 0) > 0, stout = this.shades.map((_, i) => !day ? 0 : Math.min(0.1, smooth(0.03, 0.06, this.maps?.texels[i % 3] ?? 0) * 0.6 * (this.maps?.texels[i % 3] ?? 0)));
    const shade = (p: PersonAt, inside: boolean): void => {
      const on = this.maps ? this.maps.stands(p.x, p.y, p.z, 2) : 1;
      // in the first map only those close by have the middle shape: in a crowd they are the most expensive thing there is
      const plain = this.shades.length > 3 && Math.hypot(p.x - e.x, p.z - e.z) > CAST_WELL * zoom;
      const broad = day ? 0.12 * smooth(12, 40, Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z) / zoom) : 0;
      this.shades.forEach((s, i) => { if ((i === 3 ? plain && on & 1 : !(plain && i === 0) && on & (1 << i)) && s.n < s.a.length / 4) { this.put(s, s.n++, p, time, inside); s.t[s.n * 3 - 1] = Math.max(stout[i], broad); } });
    };
    // of more than can be drawn at their best, the nearest are; and a face, or whoever stands up among those who sit, counts for more than the back of a head
    const rank = (p: PersonAt, d: number): number => { const to = (Math.sin(p.yaw) * (e.x - p.x) + Math.cos(p.yaw) * (e.z - p.z)) / (d || 1); return d < 2.5 ? d : d * (to > 0.15 ? 0.6 : p.thick && !p.act?.startsWith('sit') ? 0.65 : 1.1); };
    const close = this.close;
    close.length = 0;
    if (!held) for (const p of this.list) { const d = Math.hypot(p.x - e.x, p.y + 0.9 - e.y, p.z - e.z); this.ball.center.set(p.x, p.y + 0.9, p.z); if (d < REACH[0] * zoom && this.frustum.intersectsSphere(this.ball)) close.push(rank(p, d)); }
    close.sort((a, b) => a - b);
    const whole = Math.min(CAP[0], close.findIndex((d) => d > LIGHT * zoom) >>> 0), best = held?.best ?? Math.min(close[CAP[0]] ?? Infinity, LIGHT * zoom), last = held?.last ?? close[whole + SECOND] ?? Infinity, land = Horizon.now, { list } = this;
    for (let at = held ? stand : 0; at <= list.length; at++) {
      if (at === stand && stand && !held) this.stood = { stand, rows: every.map((L) => L.n), later: later.slice(), best, last };
      const p = list[at];
      if (!p) break;
      this.alone = at < stand && !this.rain.value;
      const d = Math.hypot(p.x - e.x, p.y + 0.9 - e.y, p.z - e.z);
      if (d > REACH[2] * zoom || (d > 45 && land?.lost(p.x, p.z, p.y + 2.2, 2.5))) continue;
      this.ball.center.set(p.x, p.y + 0.9, p.z);
      const seen = this.frustum.intersectsSphere(this.ball), by = d < REACH[0] * zoom, r = by ? rank(p, d) : d, level = !seen ? -1 : by && r < best && near.n < CAP[0] ? 0 : by && r < last && next.n < SECOND ? 0.5 : d < REACH[1] * zoom && mid.n + afar.n < CAP[1] ? 1 : 2;
      if (level >= 0 && level < 2 && this.rain.value) { const k = this.know(p); if (k.who.row[61] > 16.5 && k.who.row[61] < 18) this.clear.add(this.bone(p, BONE.CHEST, time, this.top.fromArray(TOP), this.held), this.held, this.scale(p), smooth(k.opens, k.opens + 0.07, this.rain.value as number)); }
      if (level === 2) { if (far.n < CAP[2]) { this.put(far, far.n++, p, time); if (!CROWD_WHOLE) shade(p, false); } }
      else if (level === 1) { const L = d > AFAR * zoom ? afar : mid; this.put(L, L.n++, p, time); shade(p, false); }
      else {
        if (level === 0) this.put(near, near.n++, p, time); else if (level > 0) this.put(next, next.n++, p, time);
        const robe = p.laid && level >= 0 ? this.robes[level ? 1 : 0] : undefined;
        if (robe) this.put(robe, robe.n++, p, time);
        if (level >= 0 || d < SHADOW) { later.push(p); shade(p, true); }
      }
    }
    if (!held) this.clear.end();
    // after the middle ones, for the dark under their shoes: the near, then those just out of view
    mid.cast = mid.n;
    const seenOnes = later.length;
    for (let i = 0; i < seenOnes && mid.cast < mid.a.length / 4; i++) this.put(mid, mid.cast++, later[i], time, true);
    far.cast = far.n;
    afar.cast = afar.n;
    const { ground, turf } = this;
    for (const { geo, of, lean } of this.contacts) {
      const n = (geo.instanceCount = of.cast), to = lean.array as Float32Array, at = of.a;
      if (!n) continue;
      const from = first[every.indexOf(of)];
      for (let i = from; i < n; i++) {
        const x = at[i * 4], y = at[i * 4 + 1], z = at[i * 4 + 2], R = 0.4;
        let u = 0, v = 0;
        // far off it is too small to be seen lying askew; and who is up on something stands level
        if (ground && Math.hypot(x - e.x, z - e.z) < 40 * zoom && Math.abs(ground(x, z) - y) < 0.1) { u = (ground(x + R, z) - ground(x - R, z)) / (2 * R); v = (ground(x, z + R) - ground(x, z - R)) / (2 * R); if (Math.abs(u) > 0.7 || Math.abs(v) > 0.7) u = v = 0; }
        const lawn = turf ? turf(x, z) : 0;
        to[i * 3] = u; to[i * 3 + 1] = v; to[i * 3 + 2] = lawn && ground && Math.abs(ground(x, z) - y) < 0.1 ? lawn : 0;
      }
      renew(lean, from, n);
    }
    for (const s of this.shades) s.cast = s.n;
    every.forEach((L, i) => {
      const n = Math.max(L.n, L.cast);
      L.geo.instanceCount = L.n;
      L.mesh.visible = n > 0;
      for (const q of L.at) renew(q, first[i], n);
    });
  }
}

/** Rows `from` to `to` have been written and go to the card. What was to go there before and has not gone yet still does. */
function renew(q: THREE.BufferAttribute, from: number, to: number): void {
  if (to <= from) return;
  if (!from || q.updateRanges.length > 40) { q.clearUpdateRanges(); from = 0; }
  q.addUpdateRange(from * q.itemSize, (to - from) * q.itemSize);
  q.needsUpdate = true;
}

/** Metres a second someone walks at, from their seed: old people slower. */
export const paceOf = (seed: number, old = false) => (old ? 0.8 : 1.12 + ((seed * 0.7548) % 1) * 0.6);
