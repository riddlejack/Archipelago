// Cars, parked and moving: a few kinds of body, each drawn at three levels of detail with one instanced draw a level.
// Shapes are in cars-body.ts, what is painted on them in cars-paint.ts, the shader in cars-material.ts.
import * as THREE from 'three/webgpu';
import {
  Fn, abs, attribute, cameraFar, cameraNear, cameraPosition, cameraProjectionMatrix, cameraWorldMatrix, cross, dFdx, dFdy, dot, exp, float, length, max, mix, normalize, oneMinus, positionView, positionWorld, screenUV, smoothstep, step, varying,
  vec2, vec3, vec4, viewportDepthTexture,
} from './nodes';
import { SPECS, Shape, carGeometry, type Level } from './cars-body';
import type { PlateStyle } from './cars-paint';
import { paintSheet, trimSheet, type Sheet } from './cars-sheet';
import { carMaterial, shared, toCar, toWorld, type Shared } from './cars-material';
import { mulberry } from './noise';
import { metres } from './photo';
import type { Sky } from './sky';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export type CarKind = keyof typeof SPECS;
export interface CarAt {
  x: number; y: number; z: number;
  /** radians; yaw 0 faces +z and turns toward +x, pitch is nose up */
  yaw: number; pitch: number;
  kind: CarKind; colour: number; seed: number;
  /** engine running, so somebody is in it and its lamps are lit when it is dark */
  lights: 0 | 1; brake: 0 | 1;
  speed: number;
}

// ------------------------------------------------------------------------------------------------ what is driven where

const RHD = 'GB IE JP AU NZ IN PK BD LK NP BT TH MY SG ID HK MO ZA KE UG TZ ZM ZW MZ NA BW SZ LS MW MT CY JM TT BB BS GY SR FJ PG BN TL MU MV SC'.split(' ');
const EUROPE = 'AL AD AT BY BE BA BG HR CY CZ DK EE FI FR DE GR HU IS IE IT XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB VA TR MA DZ TN'.split(' ');
const MARKET: Record<string, Partial<Record<CarKind, number>>> = {
  america: { suv: 42, sedan: 26, pickup: 16, hatch: 5, minivan: 5, van: 5, taxi: 1 },
  europe: { hatch: 41, suv: 26, sedan: 14, van: 12, minivan: 5, taxi: 2 },
  japan: { minivan: 34, hatch: 33, sedan: 13, suv: 12, van: 6, taxi: 2 },
  asia: { sedan: 34, suv: 32, hatch: 15, minivan: 8, van: 8, taxi: 3 },
  south: { hatch: 32, sedan: 24, suv: 23, pickup: 11, van: 7, taxi: 3 },
};
const market = (c: string) => MARKET[['US', 'CA', 'PR', 'MX'].includes(c) ? 'america' : EUROPE.includes(c) ? 'europe' : c === 'JP' ? 'japan'
  : ['BR', 'AR', 'CL', 'CO', 'PE', 'UY', 'PY', 'BO', 'EC', 'ZA', 'AU', 'NZ', 'TH', 'KE', 'NG', 'EG'].includes(c) ? 'south' : 'asia'];

const PAINTS: [number, number[]][] = [ // share, and a few of each
  [27, [0xeceded, 0xe4e4df, 0xf1f1ef]], [21, [0x0b0c0e, 0x111317, 0x15161a]], [19, [0x4a4e53, 0x34383d, 0x5d6166, 0x3e434b]], [12, [0x8d9296, 0x9b9fa2, 0x7f858b]],
  [9, [0x1c3660, 0x27497d, 0x17233d, 0x46698f]], [6, [0x8c1218, 0x6d0f16, 0xa5201c]], [3, [0x2b3a30, 0x4c5746, 0x6a7466]], [2, [0x8b7d68, 0x4e3a2c, 0xb5a88f]], [1, [0xb4551c, 0xd1a21d]],
];
const TAXI: Record<string, number> = { US: 0xf2ae08, CA: 0xf2ae08, MX: 0xd9437a, GB: 0x0c0d0f, DE: 0xe5dcc3, AT: 0xe5dcc3, FR: 0x121317, JP: 0x17203a, HK: 0xb81c1c, TR: 0xf2b20c, IN: 0xf0f0ee, SG: 0x1c4fa0, CN: 0x2a5da8, BR: 0xeeeeec, AR: 0x15161a, EG: 0xf0f0ee, GR: 0xf0c419, TH: 0xd2487a };

function draw<T>(list: [number, T][], r: number): T {
  let t = r * list.reduce((s, [w]) => s + w, 0);
  for (const [w, v] of list) if ((t -= w) < 0) return v;
  return list[0][1];
}

/** A car such as might stand in a street of that country. */
export function pickCar(country: string, seed: number): { kind: CarKind; colour: number } {
  const c = country.toUpperCase(), r = mulberry(Math.floor(seed * 7919) ^ 0x5bd1e995);
  const kind = draw(Object.entries(market(c)).map(([k, w]) => [w, k as CarKind]), r()), shades = draw(PAINTS, r());
  if (kind === 'taxi') return { kind, colour: TAXI[c] ?? 0xf0f0ee };
  if (kind === 'van' && r() < 0.66) return { kind, colour: 0xeeeeec };
  return { kind, colour: shades[Math.floor(r() * shades.length)] };
}

function plates(c: string): PlateStyle {
  const eu = { w: 0.52, h: 0.11, front: '#eceeed', rear: '#eceeed', ink: '#101216', band: '#1b3f94' };
  if (c === 'GB') return { ...eu, rear: '#f1c40f', text: '@@## @@@' };
  if (c === 'NL' || c === 'LU') return { ...eu, front: '#f1b90f', rear: '#f1b90f', text: '@@-###-@' };
  if (c === 'FR' || c === 'IT' || c === 'GE' || c === 'ES') return { ...eu, text: c === 'ES' ? '#### @@@' : '@@-###-@@' };
  if (EUROPE.includes(c)) return { ...eu, band: ['CH', 'TR', 'RU', 'BY'].includes(c) ? undefined : eu.band, text: '@@ ### @@' };
  if (c === 'JP') return { w: 0.33, h: 0.165, front: '#eef0ee', rear: '#eef0ee', ink: '#1c5a36', text: '##-##', head: '### @' };
  if (c === 'CN') return { w: 0.44, h: 0.14, front: '#17489c', rear: '#17489c', ink: '#f2f4f6', text: '@·#@###' };
  if (c === 'HK') return { w: 0.52, h: 0.11, front: '#f0f0ee', rear: '#f1c40f', ink: '#101216', text: '@@ ####' };
  if (c === 'IN') return { w: 0.5, h: 0.12, front: '#eeeeec', rear: '#eeeeec', ink: '#101216', text: '@@##@@####' };
  if (c === 'IL') return { w: 0.52, h: 0.11, front: '#f3c81a', rear: '#f3c81a', ink: '#101216', band: '#1b3f94', text: '###-##-###' };
  if (['US', 'CA', 'MX', 'PR'].includes(c)) return { w: 0.305, h: 0.152, front: '#eceeef', rear: '#eceeef', ink: '#1d2f63', text: '#@@@###' };
  if (['AU', 'NZ', 'PH', 'KR', 'SA', 'AE'].includes(c)) return { w: 0.37, h: 0.13, front: '#eceeed', rear: '#eceeed', ink: '#14161c', text: '@@@-##@' };
  return { w: 0.46, h: 0.12, front: '#eceeed', rear: '#eceeed', ink: '#101216', text: '@@ ####' };
}

// ------------------------------------------------------------------------------------------------ drawing them

/** Metres to which each level reaches, at a field of view of fifty degrees. */
const REACH = [500, 90, 25], SHADED = 260, LAMPS = 1500;
/** floats an instance: carA, carB, carC of cars-material.ts */
const F = 12;

const lin = new THREE.Color();
const frac = (v: number) => v - Math.floor(v);

/** A growing list of instances for one mesh. The first `kept` are parked cars, which stay put between frames. */
class Slots {
  data = new Float32Array(0);
  buffer!: THREE.InstancedInterleavedBuffer;
  n = 0;
  kept = 0;
  constructor(readonly mesh: THREE.Mesh, private readonly names: string[]) {
    mesh.frustumCulled = false;
    mesh.visible = false;
  }

  /** Room for this many; the mesh gets a new geometry when it has to grow. */
  room(cap: number): void {
    const f = this.names.length * 4;
    if (cap * f <= this.data.length) return;
    const old = this.mesh.geometry, g = new THREE.InstancedBufferGeometry();
    g.index = old.index;
    for (const k of Object.keys(old.attributes)) if (!this.names.includes(k)) g.setAttribute(k, old.attributes[k]);
    this.data = new Float32Array(cap * f);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, f, 1);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    this.names.forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    g.instanceCount = 0;
    this.mesh.geometry = g;
    this.n = this.kept = 0;
  }

  /** Send what changed, and draw `n` of them. */
  send(all: boolean, n = this.n): void {
    const f = this.names.length * 4, from = all ? 0 : this.kept * f, to = this.n * f;
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
    this.mesh.visible = this.n > 0;
    if (to <= from) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(from, to - from);
    this.buffer.needsUpdate = true;
  }
}

interface Fleet { shape: Shape; levels: Slots[] }

export class Cars {
  readonly group = new THREE.Group();
  private readonly k: Shared;
  private readonly fleets = new Map<CarKind, Fleet>();
  private readonly sheets = new Map<string, Sheet>();
  private parked: CarAt[] = [];
  private facts = new Float32Array(0);
  private moving: CarAt[] = [];
  private readonly turn: number[] = [];
  private readonly patches: Slots;
  private readonly beams: Slots;
  private readonly halos: Slots;
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private readonly lastDir = new THREE.Vector3();
  private lastTime = 0;
  private lastFov = 0;
  private stale = true;
  private had = 0;

  constructor(sky: Sky, country: string) {
    const c = country.toUpperCase(), style = plates(c);
    this.k = shared(sky, trimSheet(style), style, RHD.includes(c));
    this.patches = new Slots(new THREE.Mesh(patchGeometry(), patchMaterial()), ['carA', 'carB']);
    this.beams = new Slots(new THREE.Mesh(boxGeometry(), beamMaterial(this.k)), ['carA', 'carB', 'carC', 'carD']);
    this.halos = new Slots(new THREE.Mesh(haloGeometry(), haloMaterial(this.k)), ['carA', 'carB', 'carC', 'carD']);
    this.patches.mesh.renderOrder = 1;
    this.beams.mesh.renderOrder = 2;
    this.halos.mesh.renderOrder = 3;
    this.group.add(this.patches.mesh, this.beams.mesh, this.halos.mesh);
  }

  /** Cars that stay where they are. */
  setParked(list: CarAt[]): void {
    this.parked = list;
    this.facts = new Float32Array(list.length * F);
    const count = new Map<CarKind, number>();
    list.forEach((c, i) => {
      this.record(c, 0, this.facts, i * F);
      count.set(c.kind, (count.get(c.kind) ?? 0) + 1);
    });
    for (const [kind, n] of count) this.fleet(kind, n + 64);
    this.patches.room(list.length + 256);
    this.stale = true;
  }

  /** Cars on the move; read in place at the next update. */
  setMoving(list: CarAt[]): void {
    this.moving = list;
  }

  /** Cars of these kinds will come: have them painted, so that the first of each is not blank. */
  expect(kinds: Iterable<CarKind>): void { for (const k of new Set(kinds)) this.sheet(k); }

  private sheet(kind: CarKind): Sheet {
    const art = kind === 'taxi' ? 'sedan' : kind, sheet = this.sheets.get(art) ?? paintSheet(art, this.k.rhd);
    this.sheets.set(art, sheet);
    return sheet;
  }

  private fleet(kind: CarKind, cap: number): Fleet {
    let f = this.fleets.get(kind);
    if (!f) {
      const shape = new Shape(SPECS[kind]), sheet = this.sheet(kind);
      const levels = ([0, 1, 2] as Level[]).map((level) => {
        const mesh = new THREE.Mesh(carGeometry(shape, level), carMaterial(shape, sheet, this.k, level));
        mesh.castShadow = level === 1;
        mesh.receiveShadow = true;
        this.group.add(mesh);
        return new Slots(mesh, ['carA', 'carB', 'carC']);
      });
      // near cars throw the middle level's shadow: they follow the middle ones in its buffer and are drawn only then
      const mid = levels[1], geo = () => mid.mesh.geometry as THREE.InstancedBufferGeometry;
      let shown = 0;
      mid.mesh.onBeforeShadow = () => { shown = geo().instanceCount; geo().instanceCount = mid.n; };
      mid.mesh.onAfterShadow = () => { geo().instanceCount = shown; };
      this.fleets.set(kind, (f = { shape, levels }));
    }
    if (cap * F > f.levels[0].data.length) {
      for (const s of f.levels) s.room(cap);
      this.stale = true;
    }
    return f;
  }

  private record(c: CarAt, turn: number, d: Float32Array, o: number): void {
    lin.setHex(c.colour);
    d[o] = c.x; d[o + 1] = c.y; d[o + 2] = c.z; d[o + 3] = c.yaw;
    d[o + 4] = c.pitch; d[o + 5] = turn; d[o + 6] = c.lights + 2 * c.brake; d[o + 7] = frac(c.seed * 0.61803399 + 0.137);
    d[o + 8] = lin.r; d[o + 9] = lin.g; d[o + 10] = lin.b; d[o + 11] = c.speed;
  }

  private patch(f: Fleet, d: Float32Array, o: number): void {
    const p = this.patches, q = p.n++ * 8, s = f.shape.spec;
    for (let i = 0; i < 4; i++) p.data[q + i] = d[o + i];
    p.data[q + 4] = d[o + 4]; p.data[q + 5] = s.wheelX + 0.1; p.data[q + 6] = s.zFront - 0.1; p.data[q + 7] = s.zRear + 0.1;
  }

  /** Picks each car's level of detail. Parked cars are gone over again only when the camera has moved. */
  update(camera: THREE.PerspectiveCamera, time: number): void {
    this.k.unit.value = 0.32 / this.k.sky.exposure;
    const e = camera.position, dir = camera.getWorldDirection(new THREE.Vector3()), dt = Math.min(0.25, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    const zoom = Math.tan((25 * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360), far = REACH[0] * zoom, mid = REACH[1] * zoom, near = REACH[2] * zoom;
    const again = this.stale || this.last.distanceTo(e) > 1.5 || this.lastDir.dot(dir) < 0.995 || this.lastFov !== camera.fov;
    if (!again && !this.moving.length && !this.had) return;
    const half = Math.min(Math.PI, Math.atan(Math.tan((camera.fov * Math.PI) / 360) * Math.hypot(1, camera.aspect)) + 0.14), cosH = Math.cos(half);
    /** which level a car gets, or -1 */
    const level = (x: number, y: number, z: number): number => {
      const dx = x - e.x, dy = y + 0.7 - e.y, dz = z - e.z, L = Math.hypot(dx, dy, dz);
      if (L > far || (L > 40 && dx * dir.x + dy * dir.y + dz * dir.z < cosH * L)) return -1;
      return L < near ? 2 : L < mid ? 1 : 0;
    };
    const shaded = (x: number, z: number) => Math.hypot(x - e.x, z - e.z) < SHADED * zoom;

    // room first: growing a buffer empties it
    const count = new Map<CarKind, number>();
    for (const c of this.moving) count.set(c.kind, (count.get(c.kind) ?? 0) + 1);
    for (const [kind, n] of count) {
      const parked = this.fleets.has(kind) ? this.parked.reduce((s, c) => s + (c.kind === kind ? 1 : 0), 0) : 0;
      if (!this.fleets.has(kind) || (n + parked) * F > this.fleets.get(kind)!.levels[0].data.length) this.fleet(kind, parked + n + 64);
    }
    this.patches.room(this.parked.length + this.moving.length + 256);
    this.beams.room(this.moving.length + 32);
    this.halos.room(this.moving.length + 32);

    const all = again || this.stale;
    if (all) {
      this.stale = false;
      this.last.copy(e);
      this.lastDir.copy(dir);
      this.lastFov = camera.fov;
      for (const f of this.fleets.values()) for (const s of f.levels) s.n = 0;
      this.patches.n = 0;
      const d = this.facts;
      this.parked.forEach((c, i) => {
        const o = i * F, l = level(d[o], d[o + 1], d[o + 2]);
        if (l < 0) return;
        const f = this.fleets.get(c.kind)!, s = f.levels[l];
        s.data.set(d.subarray(o, o + F), s.n++ * F);
        if (shaded(d[o], d[o + 2])) this.patch(f, d, o);
      });
      for (const f of this.fleets.values()) for (const s of f.levels) s.kept = s.n;
      this.patches.kept = this.patches.n;
    } else {
      for (const f of this.fleets.values()) for (const s of f.levels) s.n = s.kept;
      this.patches.n = this.patches.kept;
    }

    this.beams.n = this.halos.n = 0;
    const dark = this.k.sky.darkness.value as number;
    this.moving.forEach((c, i) => {
      const f = this.fleets.get(c.kind)!, sp = f.shape.spec;
      this.turn[i] = ((this.turn[i] ?? 0) + (c.speed * dt) / sp.wheelRadius) % (Math.PI * 2);
      const L = Math.hypot(c.x - e.x, c.y - e.y, c.z - e.z), l = level(c.x, c.y, c.z);
      if (l >= 0) {
        const s = f.levels[l], o = s.n++ * F;
        this.record(c, this.turn[i], s.data, o);
        if (shaded(c.x, c.z)) this.patch(f, s.data, o);
      }
      if (!c.lights || dark < 0.02 || L > LAMPS * zoom) return;
      const h = sp.front.lamp, t = sp.rear.lamp;
      for (const g of L < (this.moving.length < 40 ? 900 : 220) * zoom ? // on an empty road at night the light on the road is all there is to see
        [this.halos, this.beams] : [this.halos]) {
        const o = g.n++ * 16, d = g.data;
        d[o] = c.x; d[o + 1] = c.y; d[o + 2] = c.z; d[o + 3] = c.yaw;
        d[o + 4] = c.pitch; d[o + 5] = sp.zFront; d[o + 6] = sp.zRear; d[o + 7] = c.brake;
        d[o + 8] = (h.inner[0] + Math.min(h.outer[0], sp.wheelX)) / 2; d[o + 9] = (h.inner[1] + h.inner[2]) / 2; d[o + 10] = (t.inner[0] + Math.min(t.outer[0], sp.wheelX + 0.05)) / 2; d[o + 11] = (t.inner[1] + t.inner[2]) / 2;
      }
    });
    this.had = this.moving.length;

    for (const f of this.fleets.values()) {
      const [lo, md, hi] = f.levels, shown = md.n;
      // the near cars again, for their shadows
      md.data.set(hi.data.subarray(0, Math.min(hi.n * F, md.data.length - shown * F)), shown * F);
      md.n = Math.min(shown + hi.n, md.data.length / F);
      lo.send(all);
      hi.send(all);
      md.send(all, shown);
    }
    this.patches.send(all);
    this.beams.send(true);
    this.halos.send(true);
  }

  dispose(): void {
    for (const s of this.sheets.values()) s.texture.dispose();
    this.k.trim.dispose();
    this.group.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
  }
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

/** The dark under a car. */
function patchMaterial(): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  const A = attribute('carA', 'vec4'), B = attribute('carB', 'vec4'), P = attribute('position', 'vec3'), pad = 0.45;
  const x = P.x.mul(2).sub(1).mul(B.y.add(pad)), z = mix(B.w.sub(pad), B.z.add(pad), P.z);
  m.positionNode = nearer(toWorld(vec3(x, 0.03, z), A.w, B.x).add(A.xyz), 0.004);
  const q = varying(vec2(abs(x), z)) as N, box = varying(vec3(B.y, B.z, B.w)) as N;
  m.colorNode = Fn(() => {
    // signed distance from the body's plan; soft outside it, all but black beneath
    const ax = abs(q.x).sub(box.x), az = max(q.y.sub(box.y), box.z.sub(q.y)), d = length(max(vec2(ax, az).add(0.35), 0)).add(max(ax, az).add(0.35).min(0)).sub(0.35);
    return vec4(0, 0, 0, smoothstep(0.42, -0.45, d).pow(1.5).mul(0.9).mul(smoothstep(300, 180, length(positionWorld.sub(cameraPosition)))));
  })();
  return m;
}

const additive = (): THREE.MeshBasicNodeMaterial => new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });

/**
 * What the low beams reach: a box ahead of the car, brightening whatever the frame already holds inside it. Multiplying
 * what is there keeps black tyres black and lane paint white without knowing the colour of anything.
 */
function beamMaterial(k: Shared): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  const A = attribute('carA', 'vec4'), B = attribute('carB', 'vec4'), C = attribute('carC', 'vec4'), P = attribute('position', 'vec3');
  m.side = THREE.BackSide;
  m.depthTest = false;
  m.positionNode = toWorld(vec3(P.x.mul(18).sub(9), P.y.mul(6).sub(3), mix(B.z.sub(6), B.y.add(32), P.z)), A.w, B.x).add(A.xyz);
  const at = varying(vec4(A.xyz, A.w)) as N, f = varying(vec4(B.y, B.z, C.x, B.w)) as N, more = varying(vec2(B.x, C.y)) as N;
  const seen = viewportDepthTexture(screenUV, null, new THREE.DepthTexture(1, 1, THREE.FloatType));
  m.colorNode = Fn(() => {
    // the surface behind this pixel, in the car's own frame
    const far = metres(seen.r, cameraNear, cameraFar, step(-0.5, cameraProjectionMatrix.element(2).z));
    const w = cameraPosition.add(positionWorld.sub(cameraPosition).mul(far.div(positionView.z.negate()))).toVar();
    const nW = normalize(cross(dFdx(w), dFdy(w))), n = toCar(nW.mul(dot(nW, cameraPosition.sub(w)).sign()), at.w, more.x), p = toCar(w.sub(at.xyz), at.w, more.x).toVar();
    const z = p.z.sub(f.x).toVar(), lobe = (s: number) => {
      const from = vec3(f.z.mul(s), more.y, 0), to = vec3(p.xy, z).sub(from), L = max(length(to), 0.5), e = to.x.div(z.mul(0.42).add(0.35));
      // dipped: nothing goes above the lamp, and what meets the road square on is lit most
      const cut = smoothstep(0.012, -0.03, to.y.div(max(z, 0.5)));
      return exp(e.mul(e).negate()).mul(cut).mul(max(dot(n, to.div(L).negate()), 0).mul(0.75).add(0.05)).div(L.mul(L).mul(0.035).add(1));
    };
    const head = lobe(-1).add(lobe(1)).mul(smoothstep(0.05, 1.5, z)).mul(smoothstep(32, 20, z));
    const b = f.y.sub(p.z), e = p.x.div(1.4), tail = exp(e.mul(e).negate()).mul(smoothstep(-0.1, 0.4, b)).mul(exp(b.max(0).div(-1.3))).mul(smoothstep(1.4, 0.5, p.y));
    const inside = step(abs(p.x), 9).mul(step(abs(p.y), 3)).mul(step(far, 1000));
    return vec4(vec3(1, 0.90, 0.74).mul(head).mul(11).add(vec3(1, 0.04, 0.03).mul(tail).mul(f.w.mul(3).add(1.2))).mul(inside).mul(k.sky.darkness), 1);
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
