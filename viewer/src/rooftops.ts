// What stands on roofs: tanks, machines, vents, aerials, panels, gardens, washing. photocopy/rooftops.py says what and
// where, a line of twelve numbers each. Here every sort of thing is one shape drawn many times over, holding those that
// can be seen: big things from far, small ones only from near, and from down in the street only what looks over the edge.
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, attribute, cameraPosition, cos, dot, float, floor, fract, fwidth, length, max, mix, mod, normalize, oneMinus, positionGeometry, positionWorld, property, renderGroup, select, sin, smoothstep, step, texture,
  transformNormalToView, uniform, varying, vec2, vec3, vec4,
} from './nodes';
import { solid } from './casters';
import { GLOW, Shape, dish, leaves, type V3 } from './trimmings-shapes';
import { noiseTexture } from './noise';
import { indoors } from './lamplight';
import type { Source, WorldDoc } from './load';
import type { Sky } from './sky';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** numbers a thing in the world's list, and in ours: place and turn, size and tilt, colour and a number of its own */
const LINE = 12, EACH = 12, STEP = 6;
/** what a bit of surface is, after the few in GLOW */
const STUFF = { ...GLOW, timber: 5, glass: 6, leaf: 7, panel: 8, louvre: 9, cloth: 10, top: 11 };
const O: V3 = [0, 0, 0];

/** A drum on four legs with a ladder up it: boards held by iron hoops under a felt cone. Size is radius, height, radius. */
function tank(): THREE.BufferGeometry {
  const s = new Shape(), foot = 0.40, brim = 0.86;
  s.look(1, STUFF.dark);
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.box([x * 0.64, 0, z * 0.64], [x * 0.64, foot, z * 0.64], [-0.07, 0, -0.07], [0.07, 0, 0.07]);
  for (const y of [0.18, foot]) for (const e of [-1, 1]) {
    s.box([-0.66, y, e * 0.64], [0.66, y, e * 0.64], [0, -0.14, -0.05], [0, 0, 0.05]);
    s.box([e * 0.64, y, -0.66], [e * 0.64, y, 0.66], [-0.05, -0.14, 0], [0.05, 0, 0]);
  }
  s.look(0.6, STUFF.timber).box([-0.9, foot, -0.9], [0.9, foot, 0.9], [0, 0, 0], [0, 0.09, 0]);
  s.look(1, STUFF.timber).turned([[1, foot, 0.09], [0.965, brim, 0]], 16);
  s.look(1, STUFF.dark);
  for (const t of [0.04, 0.16, 0.30, 0.48, 0.70, 0.92]) { const y = foot + (brim - foot) * t, r = 1 - 0.035 * t + 0.008; s.turned([[r, y, 0.05], [r, y, 0.085]], 16); }
  s.look(0.35).turned([[1.05, brim, -0.05], [1.05, brim, 0.02], [0.03, 1, 0]], 16);
  s.look(1, STUFF.dark).box([-0.12, 0.05, 0.98], [-0.12, brim, 0.98], [-0.02, 0, 0], [0.02, 0, 0.04]).box([0.12, 0.05, 0.98], [0.12, brim, 0.98], [-0.02, 0, 0], [0.02, 0, 0.04]);
  for (let i = 0; i < 12; i++) s.box([-0.12, 0.08 + i * 0.065, 0.98], [0.12, 0.08 + i * 0.065, 0.98], [0, 0, 0.01], [0, 0.03, 0.03], false);
  return s.done();
}

const disc = (s: Shape, y: number, lift: number, r: number, n: number): void => { for (let i = 0; i < n; i++) { const p = (k: number): [V3, V3] => [[Math.cos((k / n) * 6.2832) * r, y, -Math.sin((k / n) * 6.2832) * r], [0, lift, 0]]; s.face([[[0, y, 0], [0, lift, 0]], p(i), p(i + 1)], [0, 1, 0]); } };

/** A condenser: louvres all round and a fan in the top. */
function fan(): THREE.BufferGeometry {
  const s = new Shape().look(1, STUFF.louvre).box([-0.5, 0, -0.5], [0.5, 1, 0.5]);
  s.look(1).turned([[0.44, 1, 0], [0.44, 1, 0.07], [0.40, 1, 0.07]], 12);
  s.look(1, STUFF.dark); disc(s, 1, 0.045, 0.4, 12);
  s.look(0.7); disc(s, 1, 0.06, 0.12, 6);
  for (let i = 0; i < 3; i++) { const a = i * 1.047, c = Math.cos(a) * 0.4, d = Math.sin(a) * 0.4, w = 0.012; s.face([[[-c, 1, -d], [d * w * 2.5, 0.075, -c * w * 2.5]], [[-c, 1, -d], [-d * w * 2.5, 0.075, c * w * 2.5]], [[c, 1, d], [-d * w * 2.5, 0.075, c * w * 2.5]], [[c, 1, d], [d * w * 2.5, 0.075, -c * w * 2.5]]], [0, 1, 0]); }
  return s.done();
}
/** The outdoor half of a split unit, standing on two feet. */
function split(): THREE.BufferGeometry {
  const s = new Shape().look(1).box([-0.5, 0, -0.5], [0.5, 1, 0.5]);
  const ring = (r: number, z: number): void => { for (let i = 0; i < 12; i++) { const p = (k: number): [V3, V3] => [[-0.13 + Math.cos((k / 12) * 6.2832) * r, 0.5 + Math.sin((k / 12) * 6.2832) * r * 1.15, 0.5], [0, 0, z]]; s.face([[[-0.13, 0.5, 0.5], [0, 0, z]], p(i), p(i + 1)], [0, 0, 1]); } };
  s.look(1, STUFF.dark); ring(0.33, 0.004); s.look(0.7); ring(0.1, 0.012);
  s.look(0.5, STUFF.metal).box([-0.4, 0, -0.6], [-0.34, 0, 0.6], [0, -0.12, 0], O).box([0.34, 0, -0.6], [0.4, 0, 0.6], [0, -0.12, 0], O);
  return s.done();
}
/** Sheet metal carrying air, with a flange every metre or so and feet under it. */
function duct(): THREE.BufferGeometry {
  const s = new Shape().look(1, STUFF.metal).box([-0.5, 0, -0.5], [0.5, 1, 0.5]);
  for (const x of [-0.5, -0.17, 0.17, 0.5]) s.look(0.75, STUFF.metal).box([x, 0, -0.5], [x, 1, 0.5], [-0.02, -0.03, -0.03], [0.02, 0.03, 0.03]);
  for (const x of [-0.35, 0.35]) s.look(0.5, STUFF.metal).box([x, 0, -0.45], [x, 0, 0.45], [-0.03, -0.6, 0], [0.03, 0, 0]);
  return s.done();
}
const cowl = (): THREE.BufferGeometry => new Shape().look(1, STUFF.metal).turned([[0.30, 0, 0], [0.30, 0.55, 0], [0.52, 0.56, 0], [0.56, 0.74, 0], [0.42, 0.9, 0], [0, 1, 0]], 9).done();
const flue = (): THREE.BufferGeometry => new Shape().look(1, STUFF.metal).turned([[2.2, 0, 0], [1.1, 0, 0.1], [0.6, 0, 0.12], [0.6, 1, -0.12], [1.05, 1, -0.10], [0.0, 1, 0]], 7).done();

/** A ridge of glass on a kerb. */
function skylight(): THREE.BufferGeometry {
  const s = new Shape(), k = 0.22, ridge: V3 = [0, 1, 0];
  s.look(1).box([-0.5, 0, -0.5], [0.5, 0, 0.5], O, [0, k, 0]);
  const at = (x: number, z: number): [V3, V3] => [[x, 0, z], [-Math.sign(x) * 0.05, k, -Math.sign(z) * 0.05]], top = (x: number): [V3, V3] => [[x, ridge[1], 0], [-Math.sign(x) * 0.05, k, 0]];
  s.look(1, STUFF.glass).face([at(-0.5, 0.5), at(0.5, 0.5), top(0.5), top(-0.5)]).face([at(0.5, -0.5), at(-0.5, -0.5), top(-0.5), top(0.5)]).face([at(0.5, 0.5), at(0.5, -0.5), top(0.5)]).face([at(-0.5, -0.5), at(-0.5, 0.5), top(-0.5)]);
  s.look(0.8).box([-0.5, 1, 0], [0.5, 1, 0], [0.03, k - 0.03, -0.04], [-0.03, k + 0.025, 0.04]);
  return s.done();
}
/** A mast with a comb for the television. */
function aerial(): THREE.BufferGeometry {
  const s = new Shape().look(1, STUFF.metal), w = 0.014;
  s.box([0, 0, 0], [0, 1, 0], [-w * 1.3, 0, -w * 1.3], [w * 1.3, 0, w * 1.3]).box([0, 1, 0], [0, 1, 0], [-0.7, -0.12, -w], [0.6, -0.12 + w * 2, w]);
  for (let i = 0; i < 9; i++) { const x = -0.66 + i * 0.15, l = 0.42 - i * 0.022; s.box([0, 1, 0], [0, 1, 0], [x - w / 2, -0.11, -l], [x + w / 2, -0.11 + w, l]); }
  s.box([0, 0.72, 0], [0, 0.72, 0], [-w, 0, -0.45], [w, w * 2, 0.45]);
  return s.done();
}
/** Panels side by side, seen as one sheet. */
const panel = (): THREE.BufferGeometry => new Shape().look(0.8, STUFF.metal).box([-0.5, 0, -0.5], [0.5, 0, 0.5], [0, -0.05, 0], [0, -0.004, 0]).look(1, STUFF.panel).face([[[-0.5, 0, 0.5], O], [[0.5, 0, 0.5], O], [[0.5, 0, -0.5], O], [[-0.5, 0, -0.5], O]], [0, 1, 0]).done();
/** A sun heater: two dark collectors leaning on a frame, a drum of water across their top. */
function heater(): THREE.BufferGeometry {
  const s = new Shape(), lo: V3 = [0, 0.16, 0.85], hi: V3 = [0, 1.18, -0.38];
  for (const [a, b] of [[-0.98, -0.02], [0.02, 0.98]]) {
    const p = (x: number, e: V3, u = 0): [V3, V3] => [O, [x, e[1] + u, e[2] + u * 0.8]];
    s.look(0.8, STUFF.metal).face([p(a, lo), p(b, lo), p(b, hi), p(a, hi)]);
    s.look(1, STUFF.panel).face([p(a + 0.05, [0, 0.21, 0.80], 0.012), p(b - 0.05, [0, 0.21, 0.80], 0.012), p(b - 0.05, [0, 1.14, -0.33], 0.012), p(a + 0.05, [0, 1.14, -0.33], 0.012)]);
    s.look(0.25).face([p(b, lo, -0.04), p(a, lo, -0.04), p(a, hi, -0.04), p(b, hi, -0.04)]);
  }
  s.look(1).bar([[-0.92, 1.38, -0.58], [-0.86, 1.38, -0.58], [0.86, 1.38, -0.58], [0.92, 1.38, -0.58]], 0.27, 10);
  for (const e of [-1, 1]) for (let i = 0; i < 10; i++) { const p = (k: number): [V3, V3] => [O, [e * 0.92, 1.38 + Math.sin((k / 10) * 6.2832) * 0.27, -0.58 + Math.cos((k / 10) * 6.2832) * 0.27 * -e]]; s.face([[O, [e * 0.92, 1.38, -0.58]], p(i), p(i + 1)], [e, 0, 0]); }
  s.look(0.6, STUFF.metal);
  for (const x of [-0.8, 0.8]) s.block(0.04, 1.2, 0.04, x, 0, -0.78).block(0.04, 1.1, 0.04, x, 0, -0.42).block(0.04, 0.04, 1.6, x, 0.02, -0.8).block(0.04, 0.2, 0.04, x, 0, 0.78);
  return s.done();
}
/** A drum of plastic or steel on blocks. */
function barrel(): THREE.BufferGeometry {
  const s = new Shape(), ribs: [number, number, number][] = [[0.94, 0, 0]];
  for (let i = 0; i < 4; i++) { const y = 0.12 + i * 0.18; ribs.push([1, y, 0], [1, y + 0.10, 0], [0.95, y + 0.12, 0], [0.95, y + 0.16, 0]); }
  ribs.push([0.90, 0.86, 0], [0.42, 0.95, 0], [0.42, 1, 0], [0, 1, 0.01]);
  s.look(1).turned(ribs, 14);
  s.look(0.8, STUFF.louvre).box([-0.9, 0, -0.9], [0.9, 0, 0.9], [0, -0.08, 0], O);
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.look(0.7).box([x * 0.8, 0, z * 0.8], [x * 0.8, 0, z * 0.8], [-0.08, -0.36, -0.08], [0.08, -0.08, 0.08]);
  return s.done();
}
const box = (): THREE.BufferGeometry => new Shape().look(1, STUFF.top).box([-0.5, 0, -0.5], [0.5, 1, 0.5]).done();
/** A table, four chairs, and over them a parasol; a width of nought folds it away. */
function parasol(): THREE.BufferGeometry {
  const s = new Shape();
  s.look(0.8, STUFF.timber).block(0.95, 0.04, 0.95, 0, 0.72, -0.475).look(0.5, STUFF.metal).block(0.06, 0.72, 0.06, 0, 0, -0.03);
  for (const [x, z] of [[-0.85, 0], [0.85, 0], [0, 0.85], [0, -0.85]]) {
    const bx = x ? Math.sign(x) * 0.2 : 0, bz = z ? Math.sign(z) * 0.2 : 0;
    s.look(0.7, STUFF.timber).block(0.44, 0.05, 0.44, x, 0.42, z - 0.22).block(x ? 0.04 : 0.42, 0.42, x ? 0.42 : 0.04, x + bx, 0.46, z + bz - (x ? 0.21 : 0.02));
    for (const [u, v] of [[-0.18, -0.18], [0.18, -0.18], [0.18, 0.18], [-0.18, 0.18]]) s.look(0.4, STUFF.metal).block(0.03, 0.42, 0.03, x + u, 0, z + v - 0.015);
  }
  s.look(1, STUFF.metal).box([0, 0, 0], [0, 3.05, 0], [-0.025, 0, -0.025], [0.025, 0, 0.025]);
  // (from the street one sees it from below over the edge of a roof: a flat one is a flying saucer)
  s.look(1, STUFF.cloth).turned([[1.38, 1.98, 0], [1.40, 2.14, 0], [0.0, 2.98, 0]], 8);
  s.look(0.55, STUFF.cloth).turned([[0.0, 2.94, 0], [1.38, 2.12, 0]], 8);
  return s.done();
}
/** Posts and two lines hung with washing. */
function cloth(): THREE.BufferGeometry {
  const s = new Shape();
  for (const e of [-0.5, 0.5]) s.look(0.8, STUFF.metal).box([e, 0, 0], [e, 1, 0], [-0.03, 0, -0.03], [0.03, 0.05, 0.03]).box([e, 1, 0], [e, 1, 0], [-0.025, 0, -0.45], [0.025, 0.05, 0.45]);
  for (const z of [-0.4, 0.4]) {
    s.look(0.5, STUFF.metal).box([-0.5, 1, 0], [0.5, 1, 0], [0, 0.02, z - 0.006], [0, 0.032, z + 0.006]);
    for (let i = 0, x = -0.46; i < 7 && x < 0.4; i++) {
      const w = 0.09 + (((i * 7 + (z > 0 ? 3 : 0)) % 5) / 5) * 0.12, h = 0.45 + (((i * 11 + (z > 0 ? 2 : 0)) % 7) / 7) * 0.75;
      if ((i + (z > 0 ? 1 : 0)) % 4 !== 3) s.look(0.1 + ((i * 3 + (z > 0 ? 1 : 0)) % 8) * 0.1, STUFF.cloth).face([[[x, 1, 0], [0, 0.02 - h, z + 0.05]], [[x + w, 1, 0], [0, 0.02 - h, z - 0.03]], [[x + w, 1, 0], [0, 0.03, z]], [[x, 1, 0], [0, 0.03, z]]], [0, 0, 1]);
      x += w + 0.015;
    }
  }
  return s.done();
}
/** A cooling tower: slats to the waist, a drum with a fan above. */
function tower(): THREE.BufferGeometry {
  const s = new Shape().look(1, STUFF.louvre).box([-0.5, 0, -0.5], [0.5, 0.7, 0.5], [0, 0.35, 0], O).look(1, STUFF.metal).turned([[0.44, 0.7, 0], [0.40, 0.82, 0], [0.43, 1, 0], [0.40, 1, 0]], 14);
  s.look(1, STUFF.dark); disc(s, 1, -0.12, 0.4, 14);
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.look(0.5, STUFF.metal).box([x * 0.45, 0, z * 0.45], [x * 0.45, 0, z * 0.45], [-0.06, 0, -0.06], [0.06, 0.35, 0.06]);
  return s.done();
}
/** The bars of a column, left standing. */
function rods(): THREE.BufferGeometry {
  const s = new Shape().look(1);
  for (const [x, z, h] of [[-0.5, -0.5, 1], [0.5, -0.5, 0.85], [0.5, 0.5, 0.95], [-0.5, 0.5, 0.7]]) s.box([x, 0, z], [x * 1.25, h, z * 1.2], [-0.011, 0, -0.011], [0.011, 0, 0.011]);
  return s.done();
}

// the same from far off, a few triangles each
const farTank = (): THREE.BufferGeometry => {
  const s = new Shape().look(1, STUFF.dark);
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.face([[[x * 0.64, 0, z * 0.64], [-0.1, 0, 0]], [[x * 0.64, 0, z * 0.64], [0.1, 0, 0]], [[x * 0.64, 0.4, z * 0.64], [0.1, 0, 0]], [[x * 0.64, 0.4, z * 0.64], [-0.1, 0, 0]]]);
  return s.look(0.85, STUFF.timber).turned([[1, 0.4, 0], [0.965, 0.86, 0]], 9).look(0.35).turned([[0, 0.4, 0], [1, 0.4, 0]], 9).turned([[1.05, 0.86, 0], [0, 1, 0]], 9).done();
};
const farBox = (): THREE.BufferGeometry => new Shape().look(0.8, STUFF.louvre).box([-0.5, 0, -0.5], [0.5, 1, 0.5]).done();
const farLeaves = (): THREE.BufferGeometry => new Shape().look(0.7, STUFF.leaf).turned([[0.36, 0, 0], [0.46, 0.45, 0], [0.3, 0.85, 0], [0, 1, 0]], 6).done();
const farBarrel = (): THREE.BufferGeometry => new Shape().look(0.9).turned([[0.98, -0.2, 0], [0.98, 0.84, 0], [0.42, 0.98, 0], [0, 1, 0]], 7).done();
const farHeater = (): THREE.BufferGeometry => new Shape().look(1, STUFF.panel).face([[O, [-0.95, 0.18, 0.84]], [O, [0.95, 0.18, 0.84]], [O, [0.95, 1.16, -0.36]], [O, [-0.95, 1.16, -0.36]]]).look(1).block(1.84, 0.46, 0.46, 0, 1.15, -0.81).done();
const farParasol = (): THREE.BufferGeometry => new Shape().look(1, STUFF.cloth).turned([[1.38, 2.05, 0], [0, 2.66, 0]], 8).look(0.7, STUFF.timber).block(0.95, 0.06, 0.95, 0, 0.7, -0.475).done();

/** In the order of KINDS in rooftops.py: the shape, how far off it is drawn, how high it stands where its size does not say, if the sun's map holds it; and a plainer shape for beyond so many metres. */
const KINDS: [string, () => THREE.BufferGeometry, number, number, boolean, (() => THREE.BufferGeometry)?, number?][] = [
  ['tank', tank, 1100, 0, true, farTank, 130], ['fan', fan, 300, 0, true, farBox, 70], ['split', split, 150, 0, false], ['duct', duct, 280, 0, true], ['pipe', box, 120, 0, false], ['cowl', cowl, 150, 0, false], ['skylight', skylight, 320, 0, true], ['aerial', aerial, 150, 0, false],
  ['dish', () => dish(0.6), 150, 0.6, false], ['panel', panel, 420, 0.5, false], ['heater', heater, 320, 1.6, true, farHeater, 70], ['barrel', barrel, 360, 0, true, farBarrel, 70], ['box', box, 320, 0, true], ['leaves', leaves, 200, 0, true, farLeaves, 45], ['parasol', parasol, 240, 2.6, true, farParasol, 80], ['cloth', cloth, 200, 1.75, false],
  ['tower', tower, 700, 0, true], ['flue', flue, 110, 0, false], ['rods', rods, 110, 0, false],
];

interface Kind { all: Float32Array; high: number; from: number; reach: number; mesh: THREE.Mesh; buf: THREE.InstancedInterleavedBuffer; tris: number }

export class Rooftops {
  readonly group = new THREE.Group();
  private readonly kinds: Kind[] = [];
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private readonly eye = uniform(new THREE.Vector3(1e9, 0, 0)).setGroup(renderGroup) as N;

  static async load(src: Source, doc: WorldDoc, sky: Sky): Promise<Rooftops> {
    const out = new Rooftops(), file = doc.buildings?.items;
    if (!file) return out;
    const A = new Float32Array(await src.bin(file)), n = A.length / LINE, count = KINDS.map(() => 0);
    for (let i = 0; i < n; i++) count[A[i * LINE]]++;
    // one paint for all of them: twenty kinds with one each took a second and a half to be put into words for the graphics card
    const paint = out.material(sky);
    KINDS.forEach(([name, shape, reach, high, shadow, plain, change], k) => {
      if (!count[k]) return;
      const all = new Float32Array(count[k] * EACH);
      let o = 0;
      for (let i = 0; i < n; i++) {
        const a = i * LINE;
        if (A[a] !== k) continue;
        const c = A[a + 9], q = (v: number): number => (v / 255) ** 2;
        all.set([A[a + 1], A[a + 2], A[a + 3], A[a + 4], A[a + 6], A[a + 7], A[a + 8], A[a + 5], q(Math.floor(c / 65536)), q(Math.floor(c / 256) % 256), q(c % 256), A[a + 10] * 0.99 + Math.min(A[a + 11], 30)], o);
        o += EACH;
      }
      const draw = (shape: () => THREE.BufferGeometry, near: number, far: number, casts: boolean): void => {
        const made = shape(), g = new THREE.InstancedBufferGeometry(), buf = new THREE.InstancedInterleavedBuffer(new Float32Array(all.length), EACH, 1);
        for (const a of ['position', 'anchor', 'normal', 'stuff']) g.setAttribute(a, made.attributes[a]);
        g.setIndex(made.index);
        buf.setUsage(THREE.DynamicDrawUsage);
        ['at', 'size', 'tint'].forEach((a, i) => g.setAttribute(a, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
        g.instanceCount = 0;
        const mesh = new THREE.Mesh(g, paint);
        mesh.userData.reach = reach;
        mesh.name = `rooftops ${name}${near ? ' far' : ''}`;
        mesh.frustumCulled = mesh.visible = false;
        mesh.receiveShadow = true;
        mesh.castShadow = casts;
        out.group.add(mesh);
        out.kinds.push({ all, high, from: near, reach: far, mesh, buf, tris: made.index!.count / 3 });
      };
      draw(shape, 0, plain ? change! : reach, shadow);
      if (plain) draw(plain, change!, reach, false);
    });
    return out;
  }

  get triangles(): number { return this.kinds.reduce((n, k) => n + k.tris * (k.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount, 0); }

  update(camera: THREE.PerspectiveCamera): void {
    const e = camera.position;
    this.eye.value.copy(e);
    if (this.last.distanceTo(e) < STEP) return;
    this.last.copy(e);
    for (const k of this.kinds) {
      const { all, high, from, reach } = k, to = k.buf.array as Float32Array, R = reach * reach, F = from * from;
      let n = 0;
      for (let i = 0; i < all.length; i += EACH) {
        const dx = all[i] - e.x, dy = all[i + 1] - e.y, dz = all[i + 2] - e.z, flat = dx * dx + dz * dz;
        if (flat + dy * dy >= R || flat + dy * dy < F) continue;
        // a roof's own edge hides what stands two steps behind it from whoever is well below
        if (dy > 4 && dy > (Math.sqrt(flat) + STEP) * ((high || all[i + 5]) / 2.2)) continue;
        for (let c = 0; c < EACH; c++) to[n + c] = all[i + c];
        n += EACH;
      }
      (k.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n / EACH;
      k.mesh.visible = n > 0;
      if (!n) continue;
      k.buf.clearUpdateRanges();
      k.buf.addUpdateRange(0, n);
      k.buf.needsUpdate = true;
    }
  }

  private material(sky: Sky): THREE.MeshStandardNodeMaterial {
    /** how far off its kind is seen, metres */
    const reach = (uniform as N)(100).onObjectUpdate((f: { object: THREE.Object3D }) => (f.object.userData.reach as number) ?? 100);
    const m = solid(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide })), at = attribute('at', 'vec4') as N, size = attribute('size', 'vec4') as N, anchor = attribute('anchor', 'vec3') as N;
    const cs = cos(at.w), sn = sin(at.w), ct = cos(size.w), st = sin(size.w);
    const turn = (v: N): N => vec3(v.x.mul(cs).add(v.z.mul(sn)), v.y, v.z.mul(cs).sub(v.x.mul(sn))), lean = (v: N): N => vec3(v.x, v.y.mul(ct).sub(v.z.mul(st)), v.y.mul(st).add(v.z.mul(ct)));
    const local = anchor.mul(size.xyz).add(positionGeometry), seen = oneMinus(smoothstep(reach.mul(0.86), reach, length(at.xyz.sub(this.eye))));
    m.positionNode = turn(lean(local).mul(seen)).add(at.xyz);
    const L = varying(local) as N, nl = varying(attribute('normal', 'vec3')) as N, nw = varying(turn(lean(attribute('normal', 'vec3') as N))) as N, tint = varying(attribute('tint', 'vec4')) as N, stuff = varying(attribute('stuff', 'vec2')) as N, S = varying(size.xyz) as N;
    const pN = property('vec3', 'rN'), pR = property('float', 'rR'), pM = property('float', 'rM'), pE = property('vec3', 'rE'), pA = property('float', 'rA');
    m.colorNode = Fn(() => {
      const p = positionWorld.toVar(), view = normalize(p.sub(cameraPosition)).toVar(), n = normalize(nw).toVar(), what = floor(stuff.y.add(0.5)).toVar(), seed = fract(tint.w).toVar(), extra = floor(tint.w).toVar();
      n.assign(n.mul(select(dot(view, n).greaterThan(0), float(-1), float(1))));
      const grime = texture(noiseTexture(), vec2(p.x.add(p.z).div(3.7), p.y.div(3.1).add(seed))).r, streak = texture(noiseTexture(), vec2(p.x.add(p.z).div(1.9).add(seed), p.y.div(17))).b;
      const col = tint.rgb.mul(stuff.x).toVar(), rough = float(0.75).toVar(), metal = float(0).toVar(), emit = vec3(0).toVar(), ao = float(1).toVar(), side = step(abs(nl.y), 0.5).toVar();
      const near = smoothstep(90, 25, length(p.sub(cameraPosition))).toVar(), along = select(abs(nl.x).greaterThan(0.5), L.z, L.x).toVar();
      const is = (k: number): N => what.equal(k);
      If(is(STUFF.dark), () => { col.assign(vec3(0.028)); rough.assign(0.7); });
      If(is(STUFF.metal), () => { rough.assign(0.5); metal.assign(0.25); });
      If(is(STUFF.timber), () => { // staves, weathered pale where the sun gets at them
        const around = fract(length(vec2(L.x, 0)).mul(3)).toVar(); around.assign(L.x.mul(nl.z).sub(L.z.mul(nl.x)).add(nl.x.mul(4)));
        col.mulAssign(fract(sin(floor(around.div(0.13)).mul(12.9).add(seed.mul(77))).mul(437.5)).mul(0.35).add(0.75)).mulAssign(streak.mul(0.5).add(0.72));
      });
      If(is(STUFF.louvre), () => { const s = fract(L.y.div(0.07)); col.mulAssign(mix(float(1), mix(float(0.62), mix(float(1.05), float(0.25), step(0.55, s)), near), side)); });
      If(is(STUFF.top), () => { // a box: boards if it is a floor of them, seams if it is a machine
        const planks = mod(extra, 2).toVar(), gap = smoothstep(0.012, 0.004, abs(fract(L.z.div(0.14)).sub(0.5)).sub(0.5).abs().mul(0.14)).mul(near), pick = fract(sin(floor(L.z.div(0.14)).mul(12.9).add(seed.mul(77))).mul(437.5));
        col.mulAssign(mix(float(1), pick.mul(0.3).add(0.8).mul(oneMinus(gap.mul(0.6))), planks));
        const lineUp = smoothstep(0.012, 0.004, abs(abs(fract(along.div(1.05)).sub(0.5)).sub(0.5)).mul(1.05)).mul(side).mul(oneMinus(planks)).mul(step(1.4, S.x)).mul(near);
        col.mulAssign(oneMinus(lineUp.mul(0.4)));
      });
      If(is(STUFF.cloth), () => { // the parasol's own colour; washing in any
        const t = fract(stuff.x.mul(7.7).add(seed.mul(3.1))), any = mix(mix(vec3(0.62, 0.61, 0.58), vec3(0.09, 0.14, 0.28), step(0.55, t)), mix(vec3(0.42, 0.07, 0.06), vec3(0.45, 0.42, 0.30), step(0.85, t)), step(0.7, t));
        col.assign(select(S.y.greaterThan(1.2), any, col));
        rough.assign(0.9);
        emit.addAssign(col.mul(sky.key).mul(max(dot(n.negate(), sky.sunDir), 0)).mul(0.09));
      });
      If(is(STUFF.bloom), () => { col.assign(mix(vec3(0.55, 0.08, 0.12), vec3(0.6, 0.55, 0.45), step(0.5, seed)).mul(stuff.x)); });
      const mirror = oneMinus(abs(dot(view, n))).pow(5).mul(0.93).add(0.06).toVar();
      If(is(STUFF.glass), () => {
        const bar = max(smoothstep(0.03, 0.02, abs(fract(L.x.div(0.6)).sub(0.5)).mul(0.6)), 0), lit = step(0.35, seed);
        emit.assign(vec3(0.02, 0.024, 0.024).mul(float(sky.day)).add(vec3(1, 0.78, 0.5).mul(indoors).mul(0.7).mul(lit)).mul(oneMinus(mirror)).mul(oneMinus(bar)));
        col.assign(mix(vec3(mirror), tint.rgb.mul(0.8), bar)); metal.assign(oneMinus(bar)); rough.assign(mix(float(0.08), float(0.6), bar));
      });
      If(is(STUFF.panel), () => { // cells in a silver net, each panel in its frame
        const wide = 1.05, w = max(fwidth(L.x), fwidth(L.z)).max(1e-3), rim = max(smoothstep(w.add(0.018), float(0.018), abs(abs(fract(L.x.sub(S.x.mul(0.5)).div(wide)).sub(0.5)).sub(0.5)).mul(wide)), smoothstep(w.add(0.018), float(0.018), S.z.mul(0.5).sub(abs(L.z)))).mul(step(1.05, S.z));
        const net = max(smoothstep(w.add(0.004), float(0.004), abs(abs(fract(L.x.div(0.17)).sub(0.5)).sub(0.5)).mul(0.17)), smoothstep(w.add(0.004), float(0.004), abs(abs(fract(L.z.div(0.17)).sub(0.5)).sub(0.5)).mul(0.17))).mul(near).mul(0.35);
        col.assign(mix(mix(vec3(0.014, 0.018, 0.035), vec3(0.20), net), vec3(0.42), rim).add(vec3(mirror.mul(0.35))));
        rough.assign(mix(float(0.12), float(0.5), rim)); metal.assign(0);
      });
      const plain = step(abs(what.sub(STUFF.glass)), 0.5).add(step(abs(what.sub(STUFF.panel)), 0.5)).min(1);
      col.mulAssign(mix(grime.mul(0.32).add(0.80).mul(mix(float(1), streak.mul(0.35).add(0.78), side)), float(1), plain));
      ao.mulAssign(mix(smoothstep(-0.05, 0.4, L.y).mul(0.35).add(0.65), float(1), plain)).mulAssign(mix(float(1), float(0.6), step(0.5, nl.y.negate())));
      pN.assign(n); pR.assign(rough); pM.assign(metal); pE.assign(emit); pA.assign(ao);
      return vec4(max(col, vec3(0)), 1);
    })();
    m.normalNode = transformNormalToView(pN);
    m.roughnessNode = pR; m.metalnessNode = pM; m.emissiveNode = pE; m.aoNode = pA;
    return m;
  }
}
