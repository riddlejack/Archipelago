// Whoever goes along on two wheels: a bicycle, scooter or motorcycle whose wheels turn and which leans into bends, and somebody
// on it. Where they are is for traffic.ts to say; the bodies are the crowd's own (people.ts), dressed as the place dresses, in poses
// made to fit what they ride (person-acts.ts).
import * as THREE from 'three/webgpu';
import { platesOf } from './bike-plates';
import { Things } from './doings-gear';
import type { GearName } from './doings-props';
import type { WorldDoc } from './load';
import { smooth } from './doings-cast';
import { BIKE, haltsOn } from './person-acts';
import { TOPS } from './person-cloth';
import type { Doable } from './person-gait';
import type { People, PersonAt } from './people';
import { hash } from './roads';
import { FRAMES, TINTS, modelOf, modelsOf } from './scooters';
import type { Car } from './traffic';
import { PEDAL } from './vehicles';

type Row = readonly [cc: string, share: number];
const of = (rows: readonly Row[], cc: string, rest: number): number => rows.find(([c]) => c.split(' ').includes(cc))?.[1] ?? rest;
/** how many riders of motor scooters and motorcycles wear a helmet: WHO's road safety profiles, rounded */
const CRASH: readonly Row[] = [['VN TW RW JP KR AU NZ GB IE DE CH AT NL BE LU DK SE NO FI IS FR ES PT PL CZ CA', 0.97], ['ID MY IT CO CL UY', 0.85], ['US MX AR IN BR', 0.65], ['TH KH KE TR GR PH PE EC LK', 0.55], ['LA MM NP UG TZ ZA MA CN BD', 0.4], ['BJ TG BF NG GH ML CM SN CI DO HT BO PY PK EG', 0.2]];
/** and of those on bicycles, going by counts in the streets of a few cities */
const SHELL: readonly Row[] = [['AU NZ', 0.85], ['US CA IS', 0.55], ['GB IE CH NO SE', 0.5], ['DK FI DE AT', 0.38], ['FR ES BE', 0.25], ['NL', 0.03]];
/** somebody behind the one who rides: where a motorcycle is a taxi, or a family's car */
const BEHIND: readonly Row[] = [['KE UG TZ RW BI CD CM BJ TG NG GH BF ML', 0.45], ['IN BD PK NP LK', 0.4], ['VN KH LA MM ID TH PH MY', 0.28], ['CO DO HT PE BO PY BR MX GT HN NI SV VE CU', 0.25]];
/** women among those who ride a motor, and among those who pedal */
const SHE: readonly Row[] = [['VN TW TH KH LA ID MY', 0.42], ['ES IT GR PT FR', 0.25], ['KE UG TZ RW BI CD CM BJ TG NG GH BF ML IN BD PK NP EG', 0.06]], SHE_PEDALS: readonly Row[] = [['NL DK DE BE SE FI NO CH AT JP CN', 0.48], ['KE UG TZ RW BI CD CM BJ TG NG GH BF ML IN BD PK NP EG MA', 0.06]];
/** a bright vest: who carries people for money has to wear one there */
const VEST: readonly Row[] = [['RW', 0.7], ['KE UG TZ', 0.16], ['BJ TG CO', 0.3]];
/** trousers, or something else one can sit astride in */
const ASTRIDE = /Straight|Slim|Skinny|Wide|mDress|Jogger|Cargo|Shorts|Long|Salwar|Churi|SkiPants|Chino|Jean/;
/** what would get into the chain: wide legs, which hide the shoes besides */
const CHAIN = /Wide|Flare|mDress/;

interface Known { p: PersonAt; back: PersonAt | null; thing: GearName; ride: Doable; halt: Doable; pedals: boolean; size: number; one: number; seen: number }
const Z = new THREE.Vector3(0, 0, 1), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

/** told where the visitor's own bicycle is drawn */
export type Placed = (x: number, y: number, z: number, q: THREE.Quaternion, size: number) => void;
export class Riders {
  private readonly things: Things;
  private readonly known = new Map<number, Known>();
  private readonly cc: string;
  private readonly q = new THREE.Quaternion();
  private readonly r = new THREE.Quaternion();
  private turn = 0;
  private readonly year?: number;
  get group(): THREE.Group { return this.things.group; }

  constructor(private readonly people: People, private readonly doc: WorldDoc) {
    this.cc = (doc.place.cc ?? '').toUpperCase();
    this.things = new Things(undefined, platesOf(doc));
    this.year = doc.traffic?.year;
  }
  /** Have what they ride at hand before the first of them comes round the corner. */
  *fit(): Generator<void, void> { const b = this.doc.traffic?.bodies ?? {}; for (const k in b) if (b[k] > 0.004) for (const m of this.kinds(k)) { this.things.need(m); yield; } }

  /** Have it at hand before it is asked for. */
  ready(kind: string): void { for (const m of this.kinds(kind)) this.things.need(m); }
  private kinds(kind: string) { const t = Riders.thing(kind); return !t ? [] : t === 'scooter' ? modelsOf(this.cc, this.year) : [t]; }

  private static thing(kind: string): 'bicycle' | 'scooter' | 'motorcycle' | null { return PEDAL.has(kind) && kind !== 'cycle_rickshaw' ? 'bicycle' : kind === 'scooter' || kind === 'motorcycle' ? kind : null; }

  /** Somebody of that place who can sit astride. */
  private someone(seed: number, w: Partial<PersonAt>, pedals = false): PersonAt {
    const p: PersonAt = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, phase: 0, seed, child: false, free: false, same: true, ...w };
    for (let i = 0; i < 14; i++) {
      p.seed = 3e6 + Math.floor(hash(seed, 700 + i) * 1e6);
      const o = this.people.who(p.seed, { child: false, female: p.female, wear: p.wear, crash: p.crash, cover: p.cover, free: false }), top = TOPS[o.wears.top];
      if (!o.old && ASTRIDE.test(o.wears.bottom) && !(pedals && CHAIN.test(o.wears.bottom)) && (!top || top.hem > 0.6) && !/blanket|poncho|agbada|chasuble|surplice|shawl|pallu/.test(o.wears.drape)) break;
    }
    return p;
  }

  private who(c: Car): Known {
    let k = this.known.get(c.id);
    if (k) return k;
    const { cc } = this, thing = Riders.thing(c.kind)!, pedals = thing === 'bicycle', r = (n: number): number => hash(c.id, n);
    const vest = !pedals && r(682) < of(VEST, cc, 0), crash = vest || (!pedals && r(681) < of(CRASH, cc, 0.7)), shell = pedals && r(681) < of(SHELL, cc, 0.08);
    const p = this.someone(c.id, { female: r(683) < (pedals ? of(SHE_PEDALS, cc, 0.3) : of(SHE, cc, 0.1)), crash: crash || undefined, cover: shell ? 'helmet' : undefined, wear: vest ? 'hivis' : undefined }, pedals);
    p.height = Math.max(1.58, Math.min(1.86, this.people.who(p.seed, p).height));
    const own = this.doc.traffic?.livery?.[c.kind]?.length;
    k = { p, back: null, thing: thing === 'scooter' ? modelOf(cc, r(689), this.year) : thing, ride: thing, halt: `${thing}Halt`, pedals, size: this.people.scale(p), one: own ? c.colour : (pedals ? FRAMES : TINTS)[Math.floor(r(684) * (pedals ? FRAMES : TINTS).length)], seen: 0 };
    if (!pedals) k.one ^= Math.floor(r(690) * 512) & 0x107; // (its number goes by its colour, so no two are of quite the same: nobody sees this much)
    if (!pedals && r(685) < of(BEHIND, cc, 0.05)) { k.back = this.someone(c.id + 900001, { female: r(686) < 0.55, crash: (crash && r(687) < 0.8) || undefined }); k.back.height = p.height; k.back.act = 'pillion'; }
    this.known.set(c.id, k);
    return k;
  }

  begin(camera: THREE.PerspectiveCamera): void { this.things.begin(camera); this.turn++; }

  /** One of them where it is now, `a` of the way through a step of the traffic, and into `out` whoever is on it. */
  put(c: Car, a: number, at: { x: number; y: number; z: number; yaw: number; pitch: number; roll?: number }, time: number, out: PersonAt[], own?: Placed): void {
    const k = this.who(c), { p } = k, far = (c.came - c.v * 0.1 * (1 - a)) / k.size, down = c.odown + (c.down - c.odown) * a, roll = (at.roll ?? 0) * 0.3 + c.olean + (c.lean - c.olean) * a + (k.pedals ? 0.03 * haltsOn(far / BIKE.gear) : -0.015) * down;
    this.q.setFromAxisAngle(Y, at.yaw).multiply(this.r.setFromAxisAngle(X, -at.pitch)).multiply(this.r.setFromAxisAngle(Z, roll));
    this.things.put(k.thing, at.x, at.y, at.z, this.q, k.one, 0xffffff, k.size, far);
    if (own && k.pedals) { this.things.put('cockpit', at.x, at.y, at.z, this.q, k.one, 0xffffff, k.size); own(at.x, at.y, at.z, this.q, k.size); }
    const tilt: [number, number] = [roll, at.pitch];
    for (const o of k.back ? [p, k.back] : [p]) { o.x = at.x; o.y = at.y; o.z = at.z; o.yaw = at.yaw; o.tilt = tilt; out.push(o); }
    p.act = k.ride; p.turn = k.pedals ? far / BIKE.gear : undefined;
    p.next = k.halt; p.nextTurn = p.turn ?? time / 9 + hash(c.id, 688); p.over = smooth(0, 1, down);
  }

  end(): void { this.things.end(); }
}
