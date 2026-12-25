// Trams and cable cars (`trams` in world.json; photocopy/trams.py joins the map's tracks into runs and finds the stops). The rails are laid
// on the road as it lies. Cars go along them in the same steps as the traffic (street.ts): they halt at their stops and at red lights,
// hold back for whoever is in the way, and what drives sees them (`heavy` in traffic.ts). Where the map has a track end in the street a
// cable car is turned round on its table and goes back up the other track. Drawn by the materials of trains.ts.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, length, positionWorld, renderGroup, uniform, varying, vec3 } from './nodes';
import { solid } from './casters';
import { lampLight } from './lamplight';
import { wires, type Glow, type Wire } from './instances';
import { along, hash, lampsAt, nearestOn, pathOf, type At, type Cells, type Path, type Roads, type Signal } from './roads';
import { DT, byHour, type Car, type Heavy } from './traffic';
import { F, List, carMaterial, glassMaterial, type Shared } from './trains';
import { ABOARD, SIZE, shapes, type Colours, type Make } from './trams-shapes';
import { hex } from './vehicle-choice';
import type { PersonAt } from './people';
import type { WorldDoc } from './load';
import type { Sky } from './sky';
import type { Walls } from './vehicle-walls';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** Runs of track, x and z point by point the way cars go; stops by how far along and by name; what runs on each, and how it is painted. */
export interface TramsDoc { tracks: { line: [number, number][]; stops: [number, string][]; make: Make | 'mixed' }[]; old: number; left: boolean; paint?: Partial<Record<Make, [body: string, second: string]>> }

const GAUGE = 1.435, WIRE = 5.44, LEN: Record<Make, number> = { cable: 8.4, old: 8.6, modern: SIZE.modern.reduce((a, b) => a + b) };
/** metres a second: the rope under San Francisco runs at nine and a half miles an hour, day and night */
const PACE: Record<Make, number> = { cable: 4.25, old: 7.5, modern: 10.5 }, HALT: Record<Make, number> = { cable: 7, old: 10, modern: 17 };
/** metres between two that follow each other, where a line is busy */
const APART: Record<Make, number> = { cable: 330, old: 380, modern: 520 };
const GO = 0.9, BRAKE = 1.0, TURN = 13, NEAR = 60, END = 1500, SHADED = 260;

interface Track {
  id: number; path: Path; len: number; make: Make | 'mixed'; stops: number[]; names: string[]; /** lights: where to stand, and what shows */ lights: { s: number; g: Signal; phase: 0 | 1 }[];
  /** how fast one may be at each metre, so as to be slow enough in the next bend */ cap: Float32Array;
  /** where it goes on: into another track, or by a turntable onto the start of one */ next: { to: Track; s: number; table: boolean } | null;
  /** tracks that begin on this one */ off: { s: number; to: Track }[];
  /** nothing leads here: cars come from outside, or from out of sight */ open: boolean;
}
interface Tram {
  id: number; make: Make; len: number; t: Track; s: number; os: number; v: number;
  /** the track its tail may still be on, and how far along that nought of this one is */ was: Track | null; join: number;
  /** seconds it still stands, the last stop it stood at, and for how long something has been in its way */ wait: number; done: number; stuck: number;
  /** takes this branch, when it comes to it */ branch: number;
  /** on a turntable: how far round, 0 to 1 */ table: number; otable: number;
  /** not here: comes in again after so many seconds */ away: number;
  y: number; crowd: PersonAt[]; full: number;
}

export class Trams {
  readonly group = new THREE.Group();
  /** for sound-cars.ts, and what a bell was rung on since somebody last listened */
  readonly heard: { x: number; y: number; z: number; yaw: number; kind: string; seed: number; brake: 0 | 1; speed: number }[] = [];
  readonly rung: { x: number; y: number; z: number; cable: boolean }[] = [];
  readonly spots: { x: number; z: number }[] = [];
  readonly cable: boolean;
  private readonly k: Shared;
  private readonly tracks: Track[] = [];
  private list: Tram[] = [];
  private readonly bodies: Partial<Record<Make, { near: List; far: List }[]>> = {};
  private readonly tint: Partial<Record<Make, THREE.Color>> = {};
  private readonly busy: number;
  private readonly at: At = { x: 0, z: 0, dx: 0, dz: 0 };
  private turned = 0;

  constructor(private readonly doc: WorldDoc, sky: Sky, roads: Roads, private readonly footing: (x: number, z: number, by: number) => number, private readonly walls: Walls | null, private readonly eyes: [number, number][]) {
    const d = doc.trams!, when = new Date(doc.time.utc), hour = (when.getUTCHours() + when.getUTCMinutes() / 60 + doc.time.offset_h + 24) % 24;
    this.k = { sky, unit: uniform(4).setGroup(renderGroup), tar: uniform(new THREE.Vector3(...(doc.roads?.tar ?? [0.10, 0.098, 0.095]))) };
    this.busy = byHour([0.3, 0.1, 0.05, 0.05, 0.15, 0.35, 0.6, 0.95, 1, 0.85, 0.8, 0.85, 0.9, 0.9, 0.9, 0.95, 1, 1, 0.95, 0.9, 0.8, 0.7, 0.6, 0.45], hour);
    this.cable = d.tracks.some((t) => t.make === 'cable');
    d.tracks.forEach((t, id) => {
      if (t.line.length < 2) return;
      const path = pathOf(Float32Array.from(t.line.flat()), 1), stops = t.stops.map(([s]) => s * (path.len / Math.max(1, t.line.reduce((a, p, i) => (i ? a + Math.hypot(p[0] - t.line[i - 1][0], p[1] - t.line[i - 1][1]) : 0), 0))));
      this.tracks.push({ id, path, len: path.len, make: t.make, stops, names: t.stops.map(([, n]) => n), lights: this.lights(path, roads), cap: this.bends(path), next: null, off: [], open: true });
    });
    this.link();
    this.dress(d);
    this.lay();
    this.reset();
  }

  // ------------------------------------------------------------------------------------------------------ the tracks

  /** How fast one may go at each metre: slow through bends, and slowing down before them. */
  private bends(p: Path): Float32Array {
    const n = Math.ceil(p.len) + 1, cap = new Float32Array(n), a = { ...this.at }, b = { ...this.at };
    for (let i = 0; i < n; i++) { along(p, Math.max(0, i - 4), a); along(p, Math.min(p.len, i + 4), b); const turn = Math.abs(Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz)) / 8; cap[i] = Math.sqrt(0.65 / Math.max(turn, 0.001)); }
    for (let i = n - 2; i >= 0; i--) cap[i] = Math.min(cap[i], Math.sqrt(cap[i + 1] ** 2 + 2 * 0.7));
    return cap;
  }
  private lights(p: Path, roads: Roads): Track['lights'] {
    const out: Track['lights'] = [], a = this.at;
    for (const n of roads.nodes) {
      if (!n.signal) continue;
      const { s, d } = nearestOn(p, n.x, n.z);
      if (d > 8 || s < 4 || s > p.len - 1) continue;
      along(p, s, a);
      let from = null, best = -0.75;
      for (const q of n.arms) { const c = q.dx * a.dx + q.dz * a.dz; if (c < best) { best = c; from = q; } }
      if (from) out.push({ s: s - from.cut - 1.2, g: n.signal, phase: from.phase });
    }
    return out.sort((x, y) => x.s - y.s);
  }
  private link(): void {
    const a = { ...this.at }, b = { ...this.at }, edge = (x: number, z: number): boolean => Math.max(Math.abs(x), Math.abs(z)) > 610;
    for (const t of this.tracks) {
      along(t.path, t.len, a);
      if (!edge(a.x, a.z)) for (const o of this.tracks) if (o !== t) { const { s, d } = nearestOn(o.path, a.x, a.z); along(o.path, s, b); if (d < 1.6 && s < o.len - 12 && a.dx * b.dx + a.dz * b.dz > 0.6) { t.next = { to: o, s, table: false }; if (s < 3) o.open = false; break; } }
      along(t.path, 0, a);
      if (!edge(a.x, a.z)) for (const o of this.tracks) if (o !== t) { const { s, d } = nearestOn(o.path, a.x, a.z); along(o.path, s, b); if (d < 1.6 && s > 12 && s < o.len - 3 && a.dx * b.dx + a.dz * b.dz > 0.6) { o.off.push({ s, to: t }); t.open = false; break; } }
    }
    // the end of a line: over to where the nearest track begins, which a cable car reaches by a turn of its table
    for (const t of this.tracks) {
      along(t.path, t.len, a);
      if (t.next || edge(a.x, a.z)) continue;
      let best = 16, to: Track | null = null;
      for (const o of this.tracks) if (o !== t && o.open) { along(o.path, 0, b); const d = Math.hypot(a.x - b.x, a.z - b.z); if (d < best && !edge(b.x, b.z)) { best = d; to = o; } }
      if (to && (t.make === 'cable' || t.make === 'old')) { t.next = { to, s: 0, table: true }; to.open = false; }
    }
  }

  /** The paint, and one draw for each piece of each make, near and far. */
  private dress(d: TramsDoc): void {
    const makes = new Set<Make>(d.tracks.flatMap((t): Make[] => (t.make === 'mixed' ? ['old', 'modern'] : [t.make]))), own = (this.doc.traffic?.livery?.tram ?? []).map(([, b, s]): [string, string] => [b, s || b]), mat = carMaterial(this.k), glass = glassMaterial(this.k);
    const usual: Record<Make, [string, string]> = { cable: ['maroon', 'cream'], old: ['green', 'cream'], modern: ['red', 'white'] };
    for (const m of makes) {
      const [b, s] = m === 'cable' ? usual.cable : d.paint?.[m] ?? (m === 'old' ? own.find(([, q]) => q === 'cream' || q === 'white') : own[0]) ?? usual[m], c: Colours = { body: hex(b), second: hex(s) };
      this.bodies[m] = shapes(m, c).map((q) => ({ near: new List(40, this.group, [q.near, mat], [q.glass, glass]), far: new List(80, this.group, [q.far, mat]).shades() }));
      this.tint[m] = new THREE.Color(m === 'modern' ? 0xffa21a : 0xff1406);
    }
  }

  /** Rails with the groove beside each, as they lie in a street, and for the cable cars the slot in the middle that the grip goes down through. */
  private lay(): void {
    const P: number[] = [], C: number[] = [], I: number[] = [], a = this.at, half = GAUGE / 2;
    // across the track: from, to (metres right of its middle), how bright, how rough, how much of a metal
    const strip = (out: number[][], x0: number, x1: number, c: number, rough: number, metal: number): void => { out.push([x0, x1, c, rough, metal]); };
    for (const t of this.tracks) {
      const s: number[][] = [];
      for (const e of [1, -1]) {
        const put = (u: number, v: number, c: number, r: number, m: number): void => strip(s, Math.min(e * u, e * v), Math.max(e * u, e * v), c, r, m);
        put(half - 0.052, half - 0.038, 0.16, 0.6, 0.6); put(half - 0.038, half, 0.012, 0.95, 0); put(half, half + 0.056, 0.52, 0.24, 0.92); put(half + 0.056, half + 0.075, 0.02, 0.95, 0);
      }
      if (t.make === 'cable') { strip(s, -0.075, -0.011, 0.20, 0.42, 0.8); strip(s, -0.011, 0.011, 0.004, 1, 0); strip(s, 0.011, 0.075, 0.20, 0.42, 0.8); }
      const n = Math.max(2, Math.ceil(t.len / 1.25) + 1);
      let by = 1e9;
      for (let i = 0; i < n; i++) {
        along(t.path, (i / (n - 1)) * t.len, a);
        const rx = -a.dz, rz = a.dx, h = [half, -half, 0].map((o) => this.footing(a.x + rx * o, a.z + rz * o, by === 1e9 ? this.footing(a.x, a.z, 1e9) : by));
        by = h[2];
        for (const [x0, x1, c, r, m] of s) {
          const y = Math.abs(x0) < 0.2 ? h[2] : x0 > 0 ? h[0] : h[1], v = P.length / 3;
          P.push(a.x + rx * x0, y + 0.012, a.z + rz * x0, a.x + rx * x1, y + 0.012, a.z + rz * x1);
          C.push(c, r, m, c, r, m);
          if (i) { const w = v - s.length * 2; I.push(w, v, w + 1, w + 1, v, v + 1); }
        }
      }
    }
    const g = new THREE.BufferGeometry(), m = solid(new THREE.MeshStandardNodeMaterial()), at = attribute('position', 'vec3') as N, how = varying(attribute('how', 'vec3')) as N, off = cameraPosition.sub(at);
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('how', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
    g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    // drawn a hair nearer than it is, so that the road under it does not come through
    // (and lifted with the road, which is drawn higher the farther it is: `clear` in carriage.ts)
    m.positionNode = at.add(off.div(length(off).max(0.01)).mul(length(off).mul(0.004).min(0.5))).add(vec3(0, length(off).mul(0.0008), 0));
    m.side = THREE.DoubleSide;
    m.colorNode = vec3(1, 0.97, 0.93).mul(how.x); m.roughnessNode = how.y; m.metalnessNode = how.z;
    m.emissiveNode = vec3(1, 0.97, 0.93).mul(how.x).mul(float(1).sub(how.z.mul(0.5))).mul(lampLight(positionWorld));
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'tram rails';
    this.group.add(mesh);
  }

  /** The wire over each track that has one, hung from the houses, or from a post where there is none. */
  hang(glow: Glow, solidAt: (x: number, z: number) => boolean, paved: (x: number, z: number) => boolean): void {
    const list: Wire[] = [], posts: [number, number, number][] = [], a = this.at, seen: [number, number][] = [];
    for (const t of this.tracks) {
      if (t.make === 'cable') continue;
      const n = Math.max(1, Math.round(t.len / 28));
      let last: [number, number, number] | null = null;
      for (let i = 0; i <= n; i++) {
        along(t.path, (i / n) * t.len, a);
        const y = this.footing(a.x, a.z, 1e9) + WIRE, p: [number, number, number] = [a.x, y, a.z];
        if (last) {
          // in a bend the wire goes from one short chord to the next
          const m = 4; let q = last;
          for (let j = 1; j <= m; j++) { along(t.path, ((i - 1 + j / m) / n) * t.len, a); const w: [number, number, number] = [a.x, last[1] + (y - last[1]) * (j / m), a.z]; list.push({ a: q, b: w, sag: 0.015, r: 0.006 }); q = w; }
        }
        last = p;
        along(t.path, (i / n) * t.len, a);
        if (seen.some(([x, z]) => Math.hypot(x - a.x, z - a.z) < 12)) continue; // the other track's spans carry this one too
        seen.push([a.x, a.z]);
        const ends = [1, -1].map((e): [number, number, number] | null => {
          const rx = -a.dz * e, rz = a.dx * e;
          for (let o = 1.6; o < 15; o += 0.4) { const x = a.x + rx * o, z = a.z + rz * o; if (solidAt(x, z)) return [x, y + 0.9, z]; }
          let from = 1.8; // a post stands outside all the tracks, never between two
          for (let o = 1.8; o < 9; o += 0.4) if (this.fouls(a.x + rx * o, a.z + rz * o, 0.5) && nearestOn(t.path, a.x + rx * o, a.z + rz * o).d > 1.5) from = o + 0.4;
          for (let o = from; o < 12; o += 0.3) { const x = a.x + rx * o, z = a.z + rz * o; if (paved(x, z)) { const q = [x + rx * 0.45, z + rz * 0.45]; posts.push([q[0], this.footing(q[0], q[1], 1e9), q[1]]); return [q[0], y + 0.9, q[1]]; } }
          return null;
        });
        if (ends[0] && ends[1]) list.push({ a: ends[0], b: ends[1], sag: 0.9 - 0.02 + (ends[0][1] + ends[1][1]) / 2 - y - 0.9, r: 0.005 });
      }
    }
    if (list.length) this.group.add(wires(list, glow));
    if (!posts.length) return;
    const mat = solid(new THREE.MeshStandardNodeMaterial({ color: 0x2b322f, roughness: 0.55, metalness: 0.2 })), im = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055, 0.085, 7, 10), mat, posts.length), q = new THREE.Matrix4();
    mat.emissiveNode = vec3(0.024, 0.031, 0.028).mul(lampLight(positionWorld));
    posts.forEach(([x, y, z], i) => im.setMatrixAt(i, q.makeTranslation(x, y + 3.5, z)));
    im.castShadow = im.receiveShadow = true;
    this.group.add(im);
  }

  /** Does something standing there stand in the way of the cars? */
  fouls(x: number, z: number, wid: number): boolean { return this.tracks.some((t) => { const n = nearestOn(t.path, x, z); return n.d < 1.25 + wid / 2 && n.s > 0 && n.s < t.len; }); }

  // ------------------------------------------------------------------------------------------------------ running

  /** The place s metres along whatever it is on, back over the joint behind it. */
  private on(c: Tram, s: number): At { return s < 0 && c.was ? along(c.was.path, s + c.join, this.at) : along(c.t.path, s, this.at); }

  /** the moment of the last step */
  private last = -Infinity;
  /** Begin again, as the street does; but not from under the feet of a visitor who rides along. */
  reset(): void {
    if (this.guest) return;
    this.last = -Infinity;
    this.list = [];
    let id = 0;
    const put = (t: Track, s: number): void => {
      const seed = 9000 + id, make: Make = t.make === 'mixed' ? (hash(seed, 901) < this.doc.trams!.old ? 'old' : 'modern') : t.make, len = LEN[make];
      const c: Tram = { id: id++, make, len, t, s, os: s, v: 0, was: null, join: 0, wait: 0, done: -1, stuck: 0, branch: -1, table: 0, otable: 0, away: 0, y: 1e9, crowd: [], full: Math.min(0.95, 0.25 + 0.75 * this.busy * (0.5 + 0.7 * hash(seed, 902))) };
      c.v = Math.min(PACE[make], t.cap[Math.max(0, Math.min(t.cap.length - 1, Math.floor(s)))]);
      this.plan(c);
      this.list.push(c);
    };
    // one is about to come by where the world is looked at from first
    let met: { t: Track; s: number; d: number } | null = null;
    for (const [x, z] of this.eyes) { for (const t of this.tracks) { const n = nearestOn(t.path, x, z); if (n.d < 90 && (!met || n.d < met.d - 1)) met = { t, ...n }; } if (met) break; }
    for (const t of this.tracks) {
      const make = t.make === 'mixed' ? 'modern' : t.make, apart = APART[make] / Math.max(0.15, this.busy), by = this.eyes[0] ? nearestOn(t.path, ...this.eyes[0]) : null;
      // but where one stands right beside the rails it has just gone by, on either track: a car's side a few metres off hides the street (Seville)
      const first = by && by.d < 14 ? (by.s + LEN[make] + 30) % apart : met?.t === t ? Math.max(LEN[make] / 2, met.s - 45) % apart : hash(t.id, 903) * apart;
      if (t.len < 90 && met?.t !== t) continue;
      for (let s = first; s < t.len - 5; s += apart * (0.85 + 0.3 * hash(t.id * 31 + Math.floor(s), 904))) if (this.list.every((o) => { const p = along(t.path, s, this.at), x = p.x, z = p.z, q = this.on(o, o.s); return Math.hypot(q.x - x, q.z - z) > 60; })) put(t, s);
    }
    this.turned = 0;
  }
  /** Whoever takes a first look at the street from right beside the rails sees it, and not the side of a car: those there, or there within six seconds, come in again later. */
  aside(eye: { x: number; z: number }): void {
    if (this.guest) return;
    for (const c of this.list) {
      if (c.away > 0 || c.table) continue;
      for (const [t, s] of [[c.t, c.s], [c.was, c.s + c.join]] as [Track | null, number][]) {
        const n = t && nearestOn(t.path, eye.x, eye.z);
        if (n && n.d < 9 && s > n.s - PACE[c.make] * 6 - c.len / 2 - 6 && s < n.s + c.len / 2 + 14) c.away = 10 + 10 * hash(c.id * 7 + this.turned++, 909);
      }
    }
  }
  /** Which way it will take where the track parts. */
  private plan(c: Tram): void { c.branch = -1; c.t.off.forEach((o, i) => { if (o.s > c.s && c.branch < 0 && hash(c.id * 17 + this.turned++, 905) < 0.45) c.branch = i; }); }

  /** One step of all of them, after the cars' (traffic.ts). `eye` is where one looks from: nothing comes or goes near it. */
  step(time: number, cars: readonly Car[], riders: readonly Car[], feet: Cells<{ x: number; z: number; v: number }>, eye: { x: number; z: number }): void {
    if (time <= this.last) return;
    this.last = time;
    for (const c of this.list) {
      c.os = c.s; c.otable = c.table;
      if (c.away > 0) { this.enter(c, eye); continue; }
      if (c.table) { this.turnround(c); continue; }
      const { t } = c, half = c.len / 2, nose = c.s + half, cap = t.cap[Math.max(0, Math.min(t.cap.length - 1, Math.round(nose)))] ?? 9;
      let want = Math.min(PACE[c.make], cap), gap = 1e9;
      const stop = (d: number): void => { gap = Math.min(gap, d); };
      // the end of the line, unless it goes on
      if (t.next?.table || (!t.next && !this.leaves(t))) stop(t.len - 0.6 - (t.next ? c.s : nose));
      for (const [i, s] of t.stops.entries()) if (i > c.done && s + Math.min(half, 7) > nose - 1.5) {
        const d = s + Math.min(half, 7) - nose;
        if (c.wait <= 0 && d < 0.5 && c.v < 0.3) c.wait = HALT[c.make] * (0.7 + 0.6 * hash(c.id * 13 + i, 906));
        else if (c.wait > 0 && (c.wait -= DT) <= 0) { c.done = i; c.wait = 0; this.ring(c); }
        stop(d);
        break;
      }
      for (const l of t.lights) { const d = l.s - nose; if (d < -1 || d > 60) continue; if (lampsAt(l.g, l.phase, time) && d > (c.v * c.v) / 3.4 - 0.5) stop(d); break; }
      const clear = this.ahead(c, nose, 8 + c.v * 1.5 + (c.v * c.v) / (2 * BRAKE), cars, riders, feet);
      if (clear < 1e8) {
        c.stuck += c.v < 0.3 ? DT : 0;
        if (c.stuck > 1.5 && c.stuck - DT <= 1.5) this.ring(c);
        // a street that has seized up is one nobody can look at: after a good while it creeps on
        if (c.stuck < 25) stop(clear); else if (c.stuck > 31) c.stuck = 0; else want = Math.min(want, 1.5);
      } else if (c.v > 1) c.stuck = 0;
      const safe = gap <= 0.02 ? 0 : Math.sqrt(2 * BRAKE * 0.85 * Math.max(0, gap));
      want = Math.min(want, safe);
      c.v = want > c.v ? Math.min(want, c.v + GO * DT) : Math.max(want, c.v - (gap < (c.v * c.v) / (2 * BRAKE) ? 3 : BRAKE) * DT, 0);
      c.s += Math.min(c.v * DT, Math.max(0, gap));
      this.over(c);
    }
  }
  /** Whether its end is the edge of what is shown, where cars go on out of the world. */
  private leaves(t: Track): boolean { const a = along(t.path, t.len, this.at); return Math.max(Math.abs(a.x), Math.abs(a.z)) > 610; }
  /** Onto the next track, off along a branch, or away. */
  private over(c: Tram): void {
    const { t } = c, half = c.len / 2, go = (to: Track, s: number, from: number): void => { c.was = t; c.join = from - s; const k = c.s - from; c.os += s - from; c.s = s + k; c.t = to; c.done = -1; to.stops.forEach((q, i) => { if (q < c.s + 6) c.done = i; }); this.plan(c); };
    const b = c.branch >= 0 ? t.off[c.branch] : null;
    if (b && c.s + half * 0.72 >= b.s && c.s + half * 0.72 < b.s + 3) { const s = c.s - b.s; c.was = t; c.join = b.s; c.os += s - c.s; c.s = s; c.t = b.to; c.done = -1; this.plan(c); return; }
    if (t.next && !t.next.table && c.s > t.len) { go(t.next.to, t.next.s, t.len); return; }
    if (t.next?.table && c.v < 0.05 && c.s > t.len - 1) { c.table = 1e-4; return; }
    if (!t.next && (this.leaves(t) ? c.s - half > t.len + 6 : c.v < 0.05 && c.s + half > t.len - 1.2)) c.away = 6 + 14 * hash(c.id * 7 + this.turned++, 907);
  }
  private turnround(c: Tram): void {
    const n = c.t.next!;
    if ((c.table += DT / TURN) < 1) return;
    c.table = c.otable = 0; c.t = n.to; c.s = c.os = 0; c.was = null; c.done = -1; c.wait = 0; c.v = 0;
    this.plan(c); this.ring(c);
  }
  /** Back in from outside, where a track begins that nothing leads to, once there is room and nobody sees it come. */
  private enter(c: Tram, eye: { x: number; z: number }): void {
    if ((c.away -= DT) > 0) return;
    const ways = this.tracks.filter((t) => t.open && t.len > 60 && (t.make === c.make || t.make === 'mixed')), t = ways[Math.floor(hash(c.id * 5 + this.turned++, 908) * ways.length)];
    c.away = 3;
    if (!t) return;
    const a = along(t.path, 0, this.at), x = a.x, z = a.z, out = Math.max(Math.abs(x), Math.abs(z)) > 610, s = out ? -c.len / 2 - 6 : c.len / 2;
    if (!out && Math.hypot(x - eye.x, z - eye.z) < 160) return;
    if (this.list.some((o) => { if (o === c || o.away > 0) return false; const q = this.on(o, o.s); return Math.hypot(q.x - x, q.z - z) < 90; })) return;
    c.away = 0; c.t = t; c.s = c.os = s; c.was = null; c.done = -1; c.wait = 0; c.stuck = 0; c.v = out ? PACE[c.make] * 0.7 : 0; c.y = 1e9;
    this.plan(c);
  }
  /** How far it is to whatever is on the track in front of it, or a very long way. */
  private ahead(c: Tram, nose: number, reach: number, cars: readonly Car[], riders: readonly Car[], feet: Cells<{ x: number; z: number; v: number }>): number {
    const p0 = this.on(c, nose), hx = p0.x, hz = p0.z;
    let best = 1e9;
    const near: [number, number, number, number, number][] = []; // x, z, half as wide, the way it points
    for (const l of [cars, riders]) for (const o of l) if (o.s > -1e5 && Math.abs(o.x - hx) < reach + 8 && Math.abs(o.z - hz) < reach + 8) { const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw), h = o.len / 2 - 0.3; for (const k of [-h, 0, h]) near.push([o.x + fx * k, o.z + fz * k, o.wid / 2, fx, fz]); }
    for (const o of this.list) if (o !== c && !(o.away > 0)) { const q = this.on(o, o.s); if (Math.abs(q.x - hx) < reach + 40 && Math.abs(q.z - hz) < reach + 40) for (let k = -o.len / 2; k <= o.len / 2; k += 2.5) { const w = this.on(o, o.s + k); near.push([w.x, w.z, 0.9, w.dx, w.dz]); } }
    for (let d = 0; d < reach; d += 1.6) {
      const a = this.on(c, nose + d), { x, z, dx, dz } = a;
      for (const [ox, oz, w, fx, fz] of near) {
        const ex = ox - x, ez = oz - z, f = ex * dx + ez * dz, c0 = fx * dx + fz * dz;
        if (f > -0.4 && f < 1.4 && c0 > -0.6 && Math.abs(-ex * dz + ez * dx) < 1.32 + Math.abs(c0) * w) best = Math.min(best, d + f - 1.3);
      }
      if (d < 14) feet.near(x, z, 1.5, (o) => { const ex = o.x - x, ez = o.z - z, f = ex * dx + ez * dz; if (o.v && f > -0.4 && f < 1.4 && Math.abs(-ex * dz + ez * dx) < 1.35) best = Math.min(best, d + f - 1.2); });
      if (best < 1e8) break;
    }
    return best;
  }
  private ring(c: Tram): void { const p = this.on(c, c.s); if (this.rung.length < 6) this.rung.push({ x: p.x, y: (c.y > 1e8 ? 0 : c.y) + 3, z: p.z, cable: c.make === 'cable' }); }

  /** Points along each, for those who drive to see. */
  mark(into: Cells<Heavy>): void {
    for (const c of this.list) if (!(c.away > 0)) for (let k = -c.len / 2 + 0.6; k <= c.len / 2 - 0.5; k += 2.2) {
      const a = this.on(c, c.s + (c.table ? 0 : k));
      into.add(a.x, a.z, { x: a.x, z: a.z, dx: a.dx, dz: a.dz, v: c.v, r: 1.25 });
    }
  }

  get count(): number { return this.list.length; }
  /** Leave the cars out of the next drawings, but not the rails. */
  empty(yes: boolean): void { this.gone = yes; if (yes) for (const l of Object.values(this.bodies).flat()) for (const q of [l.near, l.far]) { q.n = 0; q.send(); } }
  private gone = false;

  // ------------------------------------------------------------------------------------------------------ drawing them

  private readonly one = new Float32Array(F);
  /** One of the short ones, on its two axles or trucks, or on its way round on the table. */
  private stand(c: Tram, back: number): { x: number; y: number; z: number; yaw: number; pitch: number } {
    const s = c.s - (c.s - c.os) * back, table = c.table - (c.table - c.otable) * back, g = SIZE[c.make === 'cable' ? 'cable' : 'old'].axle, a = { ...this.on(c, s + g) }, b = { ...this.on(c, s - g) };
    let x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, yaw = Math.atan2(a.x - b.x, a.z - b.z);
    if (table && c.t.next) {
      const w = table * table * (3 - 2 * table), n = along(c.t.next.to.path, 0, this.at), to = Math.atan2(n.dx, n.dz), turn = ((((to - yaw) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      x += (n.x - x) * w; z += (n.z - z) * w; yaw += turn * w;
    }
    const by = c.y > 1e8 ? 1e9 : c.y, fx = Math.sin(yaw) * g, fz = Math.cos(yaw) * g, ha = this.footing(x + fx, z + fz, by), hb = this.footing(x - fx, z - fz, by);
    c.y = (ha + hb) / 2 + 0.012;
    return { x, y: c.y, z, yaw, pitch: Math.atan2(ha - hb, 2 * g) };
  }
  /** `back` is how far back from the last step the time is (street.ts); into `out` goes whoever rides outside. */
  update(camera: THREE.PerspectiveCamera, back: number, out: PersonAt[] | null): void {
    const { one, k: { sky } } = this, e = camera.position, zoom = Math.tan((25 * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360), all = Object.values(this.bodies).flatMap((l) => l.flatMap((q) => [q.near, q.far])), later: [List, Float32Array][] = [];
    this.k.unit.value = 0.32 / sky.exposure;
    for (const l of all) l.n = 0;
    this.heard.length = this.spots.length = 0;
    for (const c of this.list) {
      if (c.away > 0 || this.gone) continue;
      const s = c.s - (c.s - c.os) * back, tint = this.tint[c.make]!, kinds = this.bodies[c.make]!, luck = hash(c.id, 909);
      let x = 0, y = 0, z = 0, yaw = 0, pitch = 0, close = 1e9;
      const draw = (kind: number, back2: boolean, lamps: number): void => {
        const L = Math.hypot(x - e.x, y + 1.6 - e.y, z - e.z);
        close = Math.min(close, L);
        if (L > END * zoom) return;
        const [wl, wr] = this.walls?.sides(x, z, yaw) ?? [560, 560];
        one[0] = x; one[1] = y; one[2] = z; one[3] = back2 ? yaw + Math.PI : yaw; one[4] = back2 ? -pitch : pitch; one[5] = Math.sin(s * 0.23 + luck * 6 + kind) * 0.004 * Math.min(1, c.v / 5); one[6] = 0; one[7] = lamps;
        one[8] = tint.r; one[9] = tint.g; one[10] = tint.b; one[11] = luck; one[12] = back2 ? wr : wl; one[13] = back2 ? wl : wr; one[14] = 0; one[15] = c.full;
        const q = kinds[kind];
        if (L < NEAR * zoom) { q.near.add(one); if (L < SHADED * zoom) later.push([q.far, one.slice()]); } else q.far.add(one);
      };
      if (c.make === 'modern') {
        // it hangs together at its joints, and each of those is over the track
        const J: [number, number, number][] = [];
        let u = s + c.len / 2;
        for (let i = 0; i <= SIZE.modern.length; i++) { const a = this.on(c, u); J.push([a.x, c.y = this.footing(a.x, a.z, c.y > 1e8 ? 1e9 : c.y), a.z]); u -= SIZE.modern[i] ?? 0; }
        SIZE.modern.forEach((_, i) => {
          const [a, b] = [J[i], J[i + 1]], last = i === SIZE.modern.length - 1;
          x = (a[0] + b[0]) / 2; y = (a[1] + b[1]) / 2 + 0.012; z = (a[2] + b[2]) / 2; yaw = Math.atan2(a[0] - b[0], a[2] - b[2]); pitch = Math.atan2(a[1] - b[1], Math.hypot(a[0] - b[0], a[2] - b[2]));
          this.spots.push({ x, z });
          draw([0, 1, 2, 1, 0][i], last, i === 0 ? 1 : last ? 2 : 0);
        });
      } else {
        ({ x, y, z, yaw, pitch } = this.stand(c, back));
        this.spots.push({ x, z });
        draw(0, false, 1);
        if (c.make === 'cable' && out && close < 150) this.carry(c, x, y, z, yaw, pitch, out);
      }
      if (c.make !== 'cable') this.heard.push({ x, y: y + 0.6, z, yaw, kind: 'tram', seed: 710000 + c.id, brake: 0, speed: c.v });
    }
    const shown = new Map(all.map((l) => [l, l.n]));
    for (const [l, d] of later) l.add(d);
    for (const l of all) l.send(shown.get(l)!);
  }

  // ------------------------------------------------------------------------------------------------------ riding along

  /** The visitor's place on a cable car. */
  private guest: { c: Tram; place: number } | null = null;
  /** Take the place at the second post, on the side of the pavement, of the cable car nearest to a spot, if one runs here. */
  board(x: number, z: number): boolean {
    let best = 1e9, to: Tram | null = null;
    for (const c of this.list) if (c.make === 'cable' && !(c.away > 0) && !c.table) { const p = this.on(c, c.s); if (Math.max(Math.abs(p.x), Math.abs(p.z)) > 430) continue; const d = Math.hypot(p.x - x, p.z - z) + (c.t.len - c.s < 150 ? 400 : 0); if (d < best) { best = d; to = c; } }
    if (!to) return false;
    const e = this.doc.trams!.left ? 1 : -1, place = ABOARD.map((p, i) => ({ p, i })).filter(({ p }) => p.holds && Math.sign(p.x) === e).sort((a, b) => b.p.z - a.p.z)[1].i;
    this.alight();
    this.guest = { c: to, place };
    if (to.crowd[place]) to.crowd[place] = { seed: -1 } as PersonAt;
    return true;
  }
  alight(): void { this.guest = null; }
  /** Where the visitor's eyes are, the way the car goes and how it stands, how fast it goes and the next stop; or nothing once it has gone out of the world. */
  aboard(back: number): { x: number; y: number; z: number; yaw: number; pitch: number; v: number; side: number; next: string } | null {
    const g = this.guest;
    if (!g || g.c.away > 0) return null;
    const { c } = g, q = ABOARD[g.place], w = this.stand(c, back), h = q.y + 1.6, sy = Math.sin(w.yaw), cy = Math.cos(w.yaw), sp = Math.sin(w.pitch), cp = Math.cos(w.pitch), f = (q.z + 0.12) * cp - h * sp * 0.4, out = q.x * 1.15; // one hangs out a little, at arm's length from the post
    const i = c.t.stops.findIndex((s, k) => k > c.done && s > c.s - 8);
    return { x: w.x + cy * out + sy * f, y: w.y + h * cp + q.z * sp, z: w.z - sy * out + cy * f, yaw: w.yaw, pitch: w.pitch, v: c.v, side: Math.sign(q.x), next: i < 0 ? '' : c.t.names[i] };
  }
  /** Have its bell rung. */
  bell(): void { if (this.guest) this.ring(this.guest.c); }

  /** Those on the benches, on the running boards and on the platform behind: people like all the others here (people.ts). */
  private carry(c: Tram, x: number, y: number, z: number, yaw: number, pitch: number, out: PersonAt[]): void {
    if (!c.crowd.length) c.crowd = ABOARD.map((p, i): PersonAt | null => {
      if (this.guest?.c === c && this.guest.place === i) return null;
      if (!p.crew && hash(c.id * 41 + i, 910) > (p.sits ? 0.35 + c.full * 0.7 : c.full * 0.75)) return null;
      const seed = 64000 + c.id * 97 + i, sits: PersonAt['act'][] = ['sit', 'sitLean', 'sitPhone', 'sit', 'sitTalkL', 'sitTalkR'], stands = ['clasped', 'hip', 'pockets', 'crossed', 'talk', 'pockets', 'hip', 'photo', 'phone'];
      return { x: 0, y: 0, z: 0, yaw: 0, speed: 0, phase: 0, seed, child: false, free: true, same: true, ...(p.sits ? { act: sits[Math.floor(hash(seed, 911) * sits.length)] } : p.holds && hash(seed, 913) < 0.85 ? { act: 'pole' } : { look: p.crew ? 'hip' : stands[Math.floor(hash(seed, 912) * stands.length)] }) } as PersonAt;
    }).map((p, i) => p ?? ({ seed: -1 - i } as PersonAt));
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    c.crowd.forEach((p, i) => {
      if (p.seed < 0) return;
      const q = ABOARD[i], f = q.z * cp - q.y * sp, h = q.y * cp + q.z * sp;
      p.x = x + cy * q.x + sy * f; p.z = z - sy * q.x + cy * f; p.y = y + h; p.yaw = yaw + q.yaw;
      p.tilt = [-pitch * Math.sin(q.yaw), pitch * Math.cos(q.yaw)];
      out.push(p);
    });
  }
}
