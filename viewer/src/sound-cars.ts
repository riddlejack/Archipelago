// What drives by: tyres, and the engine that turns them. The nearest few have a voice each, for as long as they are among the nearest.
import { Loop, type Desk, type Spot } from './sound-desk';
import { ENGINES } from './sound-town';
import { electric } from './sound-who';
import { hash } from './roads';

/** Something on wheels as street.ts has it: `speed` of a car that is drawn, `v` of one that is only driven. */
export interface Goer { x: number; y: number; z: number; yaw: number; kind: string; seed: number; brake: 0 | 1; speed?: number; v?: number }
/** Whoever knows where the ear is, how it moves and what stands between: fills in where something is heard, and gives the Doppler of it. */
export interface Ear { place(q: Spot, x: number, y: number, z: number, db: number, wide?: number): void; pitch(x: number, y: number, z: number, vx: number, vz: number): number }

/** engine; its firings a second standing, and at the most it is turned to; how loud it is standing and working hard, and its tyres at fifty (dB at ten metres) */
interface Make { engine: string; idle: number; top: number; low: number; high: number; tyres: number; gears: readonly number[] }
const CAR: Make = { engine: 'petrol', idle: 27, top: 95, low: 44, high: 62, tyres: 66, gears: [4.2, 8, 12.5, 18, 25] };
const MAKES: Record<string, Make> = {
  van: { ...CAR, engine: 'diesel', idle: 27, top: 85, low: 52, high: 67, tyres: 68 }, bus: { engine: 'diesel', idle: 30, top: 95, low: 60, high: 75, tyres: 71, gears: [3, 5.5, 9, 14, 20] },
  motorcycle: { engine: 'twin', idle: 18, top: 95, low: 56, high: 78, tyres: 56, gears: [5, 9, 14, 20, 28] }, scooter: { engine: 'single', idle: 15, top: 62, low: 52, high: 71, tyres: 54, gears: [99] },
  train: { engine: 'whine', idle: 0, top: 0, low: 40, high: 70, tyres: 86, gears: [99] }, bicycle: { engine: '', idle: 0, top: 0, low: 0, high: 0, tyres: 40, gears: [99] }, tram: { engine: 'whine', idle: 0, top: 0, low: 40, high: 66, tyres: 74, gears: [99] },
};
for (const k of ['pickup_big', 'minibus']) MAKES[k] = MAKES.van;
for (const k of ['truck', 'box_truck']) MAKES[k] = MAKES.bus;
for (const k of ['ebike', 'cargo_bike', 'cycle_rickshaw']) MAKES[k] = MAKES.bicycle;
MAKES.rickshaw = MAKES.scooter;
const makeOf = (kind: string): Make => MAKES[kind] ?? CAR;
const VOICES = 8;

class Voice {
  seed = -1; kind = ''; gear = 0; v = 0; was = 0; braked = 0; free = true; moved = false; plug = false; work = 0;
  readonly tyres: Loop; readonly engine: Loop; who: Goer | null = null;
  constructor(desk: Desk, i: number) { this.tyres = new Loop(desk, 'tyres', 1); this.engine = new Loop(desk, 'engine-petrol', 1 + (i % 2)); }
}

export class CarsHeard {
  private readonly voices: Voice[];
  private readonly best: (Goer | null)[] = new Array<Goer | null>(VOICES - 1).fill(null);
  private readonly off = new Float64Array(VOICES - 1);
  private readonly a: Spot = { gain: 0, pan: 0, cut: 20000, send: 0 };
  constructor(desk: Desk, private readonly ear: Ear, private readonly cc: string, private readonly year: number, private readonly sigh: (c: Goer) => void) { this.voices = Array.from({ length: VOICES }, (_, i) => new Voice(desk, i)); }

  /** The nearest, the loud ones counted as nearer. */
  private sort(list: readonly Goer[], x: number, y: number, z: number): void {
    const { best, off } = this, n = best.length;
    for (const c of list) {
      const m = makeOf(c.kind);
      let d = Math.hypot(c.x - x, c.z - z, c.y - y) / 10 ** ((Math.max(m.tyres, m.high) - 66) / 26);
      if (d > 260) continue;
      if (this.voices.some((v) => !v.free && v.seed === c.seed)) d *= 0.8; // whoever has a voice keeps it a while
      let i = n - 1;
      if (d >= off[i]) continue;
      for (; i > 0 && off[i - 1] > d; i--) { off[i] = off[i - 1]; best[i] = best[i - 1]; }
      off[i] = d; best[i] = c;
    }
  }

  update(lists: readonly (readonly Goer[])[], x: number, y: number, z: number, dt: number): void {
    this.best.fill(null); this.off.fill(1e9);
    for (const l of lists) this.sort(l, x, y, z);
    for (const v of this.voices) v.who = null;
    for (const c of this.best) {
      if (!c) continue;
      let v = this.voices.find((q) => q.seed === c.seed);
      if (!v && (v = this.voices.find((q) => q.free && q.seed < 0))) {
        const m = makeOf(c.kind);
        v.seed = c.seed; v.kind = c.kind; v.gear = 0; v.v = v.was = c.speed ?? c.v ?? 0; v.braked = 0; v.work = 0; v.moved = false;
        v.plug = hash(c.seed, 871) < electric(this.cc, this.year, c.kind);
        v.engine.as(v.plug || m.engine === 'whine' ? 'whine' : m.engine ? `engine-${m.engine === 'petrol' && hash(c.seed, 872) < 0.12 ? 'diesel' : m.engine}` : 'whine');
      }
      if (v) { v.who = c; v.free = false; }
    }
    for (const v of this.voices) this.hear(v, dt);
  }

  private hear(q: Voice, dt: number): void {
    const { a } = this, c = q.who;
    if (!c) { // gone out of hearing: fade, and be somebody else's
      if (q.seed < 0) return;
      a.gain = 0;
      q.tyres.set(a, 1, dt, 0.15); q.engine.set(a, 1, dt, 0.15);
      if ((q.braked -= dt) < -0.7) { q.seed = -1; q.free = true; }
      return;
    }
    q.braked = 0;
    const m = makeOf(q.kind), v = c.speed ?? c.v ?? 0, k = Math.min(1, dt * 5);
    const pull = (v - q.was) / Math.max(dt, 1e-3);
    q.was = v; q.v += (v - q.v) * k; q.work += (Math.max(0, Math.min(1, 0.35 + pull * 0.4)) - q.work) * Math.min(1, dt * 2.5);
    if (v > 3) q.moved = true; else if (q.moved && v < 0.5) { q.moved = false; if (m === MAKES.bus) this.sigh(c); }
    const fast = Math.max(q.v, 0.01), vx = Math.sin(c.yaw) * v, vz = Math.cos(c.yaw) * v, dop = this.ear.pitch(c.x, c.y, c.z, vx, vz);
    // tyres: thirty decibels for ten times the speed
    this.ear.place(a, c.x, c.y + 0.3, c.z, m.tyres + 32 * Math.log10(fast / 13.9));
    if (fast < 0.7) a.gain *= fast / 0.7;
    q.tyres.set(a, dop * (0.82 + 0.013 * Math.min(fast, 30)), dt);
    if (!m.engine) { a.gain = 0; q.engine.set(a, 1, dt); return; }
    if (q.plug || m.engine === 'whine') { this.ear.place(a, c.x, c.y + 0.5, c.z, (q.plug ? 40 : 50) + 8 * q.work); a.gain *= Math.min(1, fast / 1.5); q.engine.set(a, dop * (0.45 + fast * 0.085), dt); return; }
    while (q.gear < m.gears.length - 1 && fast > m.gears[q.gear]) q.gear++;
    while (q.gear > 0 && fast < m.gears[q.gear - 1] * 0.72) q.gear--;
    if (m === MAKES.bus && v > 3) q.gear = Math.max(q.gear, 1);
    const reach = m.gears[q.gear] === 99 ? 16 : m.gears[q.gear], turn = m.idle + (m.top * (0.52 + 0.2 * q.work) - m.idle) * Math.min(1.25, fast / reach) * (fast < 0.3 ? 0 : 1);
    const share = Math.min(1, (turn - m.idle) / (m.top - m.idle)), kind = m.engine;
    this.ear.place(a, c.x, c.y + 0.5, c.z, m.low + (m.high - m.low) * Math.min(1, share * 0.75 + (fast > 0.5 ? q.work * 0.3 : 0)));
    a.cut = Math.min(a.cut, (kind === 'diesel' ? 1700 : 1000) + 5200 * share + 2500 * q.work);
    q.engine.set(a, (dop * turn) / ENGINES[kind].fire, dt);
  }
  end(): void { for (const v of this.voices) { v.tyres.end(); v.engine.end(); } }
}
