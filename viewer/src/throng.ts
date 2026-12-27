// A square full of people: rows of chairs and a standing crowd behind barriers, for the hours something is on there
// (photocopy/gatherings.py says what, where and when). Tens of thousands cannot each be worked out in every frame, so
// they are laid out once, in squares of ground, and what one of these needs to be drawn is kept until the eye comes
// nearer or goes away. The nearest are drawn like everybody else in the street, those behind them in their far shape,
// and the rest as a few faces each in the colours of their clothes.
import { solid } from './casters';
import { CROWD_WHOLE, FOR_FIRST, FOR_SECOND, FOR_THIRD, MOVE_THIRD, NEARBY, SunMaps } from './sun-maps';
import * as THREE from 'three/webgpu';
import { Fn, If, attribute, cos, dot, faceDirection, float, floor, fract, int, ivec2, length, max, mix, normalWorld, normalize, oneMinus, positionWorld, renderGroup, select, sin, smoothstep, step, textureLoad, transformNormalToView, uniform, varying, vec2, vec3, vec4 } from './nodes';
import { lampLight } from './lamplight';
import { Area, type Site } from './doings-site';
import { Cells, along, hash, type At } from './roads';
import { GRAVEL, SAND } from './plant-ground';
import { byHour } from './traffic';
import { sight, thick, BARE, EDGE, crushAt, type CrushDoc } from './crush';
import type { Walk } from './walks';
import { TOP } from './brolly';
import { Leaflets } from './leaflets';
import { opens } from './person-dress';
import { thicket } from './person-look';
import { rest } from './doings-cast';
import type { Style, ThrongDoc } from './folk';
import type { People, PersonAt, Crowd } from './people';
import { PEOPLE_FULL } from './person-body';
import type { Doable } from './person-gait';
import { LAYINGS } from './person-rig';
import { Weave } from './person-weave';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** how far each way of drawing them reaches (m, at a 50 degree view), and how many of it at most */
const NEAR = 32, NEARS = 420, MID = PEOPLE_FULL ? 95 : 62, MIDS = 4200, FARS = 14000, LAST = 140, LASTS = 60000,
  /** where there are no more than these, all but the farthest have arms and legs that do something */ FEW = 600;
/** the squares they are kept in, metres; people as different from one another as a crowd has to be */
const CELL = 9, FACES = 420, CAST = 60;
/** before it begins and after it ends, hours in which they come and go */
const COMING = 1.6, GOING = 0.7;
const FENCE = 2.3, CHAIR_REACH = 48, CHAIRS = 4000;
/** What somebody there does, by number: 0 stands as they always would, then the ways of sitting, then what else those do who stand. */
const SITS: Doable[] = ['sit', 'sitFold', 'sitKnees', 'sitLean', 'sitPhone', 'sitCross', 'sitRead', 'sitTalkL', 'sitTalkR', ...LAYINGS.map((how) => `sit${how}` as const)], STANDS: Doable[] = ['photo', 'shade', 'clasped', 'talk', 'crossed', 'wave', 'behind', 'photoHigh', 'pray', 'phone', 'hip', 'point', 'left', 'right', 'pockets'], WAYS = [undefined, ...SITS, ...STANDS];
const sits = (w: number): boolean => w > 0 && w <= SITS.length, way = (a: Doable): number => WAYS.indexOf(a);
/** one of these by weight */
const weigh = <T>(l: [T, number][], q: number): T => { let t = q * l.reduce((s, [, w]) => s + w, 0); for (const [a, w] of l) if ((t -= w) < 0) return a; return l[0][0]; };
const SITTING = SITS.slice(0, 7).map((a, i): [number, number] => [way(a), [2.4, 2.4, 3.4, 1.4, 0.9, 1.8, 0.3][i]]), STANDING: [number, number][] = [[0, 54], ...STANDS.map((a, i): [number, number] => [way(a), [6, 3, 6, 4, 3, 0.7, 4, 7][i] ?? 0])];
/** how each looks about (PersonAt.glance): not with a phone before their eyes, and with a number of their own */
const BUSY = new Set((['photo', 'photoHigh', 'shade', 'phone', 'pray', 'point', 'talk', 'sitPhone', 'sitTalkL', 'sitTalkR'] as Doable[]).map(way)), looks = (what: number, luck: number): number => (BUSY.has(what) ? 0 : 2 + (luck * 7.31 % 1 > 0.8 ? 1 : 0)) + 4 * (Math.floor(luck * 9173) & 255);
/** and before everybody's eyes */
const GRAVE: [number, number][] = [[way('sit'), 2.4], [way('sitFold'), 3], [way('sitKnees'), 1.4], [way('sitCross'), 2.4], [way('sitLean'), 0.8], [way('sitRead'), 0.8]];
/** What those have on who sit at the head of the steps. Among priests there are bishops, and clergy who only attend. */
export const stageWear = (docs: readonly ThrongDoc[]): Style[] => [...new Set(docs.flatMap((d) => d.stage?.wear ?? []).flatMap((w): Style[] => (w === 'vestment' ? ['vestment', 'bishop', 'choir'] : [w])))];
/** in robes: as they were laid */
const ROBED: [number, number][] = LAYINGS.map((how) => [way(`sit${how}`), /Clasp/.test(how) ? 1.5 : 1]);
/** hands flat, hands folded, or turned to somebody: the same in the mirror */
const KIND = WAYS.map((a) => (/^sit(Lap|Rest)/.test(a ?? '') ? 1 : /^sitClasp/.test(a ?? '') ? 2 : /^sitTurn/.test(a ?? '') ? 3 : 0));
/** Each way takes a row of its own in the table of looks, so nobody knows more than four of the eight. */
const knows = (face: number): [number, number][] => ROBED.filter((_, i) => [0, 3, 5, 6].includes((i + face) % ROBED.length));

/** the same for one in a row: now and then a word with whoever sits beside */
const pairs = (luck: number, seat: number, own: number): number => (luck < 0.10 ? way(seat & 1 ? 'sitTalkR' : 'sitTalkL') : weigh(GRAVE, own));

/** Where people only stand about: alone, with somebody, before a camera. Few let both arms hang: a row of those looks like dolls. */
const ALONE: [number, number][] = ([['phone', 40], ['photo', 20], ['photoHigh', 5], ['pockets', 12], ['left', 4], ['right', 3], ['crossed', 7], ['hip', 6], ['behind', 5], ['shade', 3]] as [Doable, number][]).map(([a, n]) => [way(a), n]);
const HEAR: [number, number][] = ([['left', 7], ['right', 6], ['pockets', 18], ['hip', 13], ['crossed', 16], ['behind', 8], ['phone', 20], ['clasped', 9]] as [Doable, number][]).map(([a, n]) => [way(a), n]);
const SHOW: [number, number][] = ([['photo', 32], ['photoHigh', 6], ['point', 12], ['left', 6], ['right', 5], ['pockets', 10], ['crossed', 7], ['hip', 9], ['shade', 4], ['phone', 14]] as [Doable, number][]).map(([a, n]) => [way(a), n]);
const POSE: [number, number][] = ([['hip', 5], ['left', 4], ['wave', 2], ['clasped', 3], ['right', 3]] as [Doable, number][]).map(([a, n]) => [way(a), n]);

/** Patterns one notices from across a street: two alike side by side look like the same person twice. */
const LOUD = new Set<number>([Weave.STRIPES, Weave.CHECK, Weave.DOTS, Weave.FLOWERS, Weave.LEAVES]);
/** and how many of these companies are on the move */
const ABOUT = { busy: 0.65, move: 0.2 };
const smoothly = (a: number, b: number, v: number): number => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** One of the squares of ground and who is in it, those who come first first. */
interface Cell {
  x: number; y: number; z: number; n: number;
  /** x, y, z, yaw, which face, what they do (WAYS), luck, and how thick they stand round them (PersonAt.thick) */
  who: Float32Array;
  /** what is drawn of them from further off, once worked out, and when that was */
  a?: Float32Array; b?: Float32Array; c?: Float32Array; t: number;
  /** what their shadows are drawn from: where, which way, and whether they sit */
  ta?: Float32Array; tb?: Float32Array;
  /** themselves, once somebody has come close; and as they are under umbrellas */
  people?: PersonAt[]; under?: (PersonAt | undefined)[];
}
interface Held { doc: ThrongDoc; area: Area; cells: Cell[]; chairs: THREE.InstancedMesh | null; seats: Float32Array; /** the same as matrices, once they are wanted */ places: Float32Array; fence: THREE.InstancedMesh | null; flags: THREE.Mesh | null; share: number; /** people who only stand about: the hours of their place */ loose?: number[]; /** they are in everybody's sight, so they are drawn well from further off */ front?: boolean; /** and between them and the rest nobody goes */ shut?: (x: number, z: number) => boolean }

interface Part { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; at: THREE.InstancedBufferAttribute[]; most: number; /** how much of the shape there is before its umbrella */ dry: number }

const WHO = 8, SAID = 7;

/** A few faces: legs, body with its arms, head and hair. `sat` is where each point goes on somebody sitting down, `of` what it is painted as. */
function figure(plain: boolean): THREE.BufferGeometry {
  const P: number[] = [], S: number[] = [], M: number[] = [], O: number[] = [], I: number[] = [];
  type Ring = [y: number, rx: number, rz: number, z: number, sy: number, sz: number, of: number];
  const tube = (n: number, cx: number, rings: Ring[]): void => {
    const v0 = P.length / 3;
    rings.forEach(([y, rx, rz, z, sy, sz, of]) => {
      for (let i = 0; i < n; i++) {
        const a = ((i + 0.5) / n) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
        P.push(cx + s * rx, y, z + c * rz); S.push(cx * 1.15 + s * rx, sy, sz + c * rz); M.push(s, 0, c); O.push(c < 0.1 && y > 1.55 && of >= 2 ? 3 : of); // (from behind a head is all hair)
      }
    });
    for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < n; i++) { const a = v0 + r * n + i, b = v0 + r * n + ((i + 1) % n), d = a + n, e = b + n; I.push(a, b, d, b, e, d); }
  };
  // where they are a dozen pixels tall a few sides will do
  if (plain) {
    // (but two legs with light between them, or those who stand look like bollards)
    for (const x of [-0.105, 0.105]) tube(3, x, [[0, 0.062, 0.085, 0.01, 0, 0.32, 4], [0.86, 0.105, 0.12, 0, 0.50, 0.10, 0]]);
    tube(4, 0, [[0.84, 0.22, 0.15, 0, 0.50, 0, 1], [1.40, 0.27, 0.15, 0, 1.0, -0.03, 1], [1.50, 0.06, 0.07, 0, 1.10, -0.02, 2], [1.62, 0.09, 0.11, 0, 1.22, -0.01, 2.5], [1.75, 0.055, 0.07, -0.01, 1.35, -0.02, 3]]);
  } else {
  // from the ground up; 0 trousers, 1 top, 2 skin, 3 hair, 4 shoes
  for (const x of [-0.102, 0.102]) tube(4, x, [[0, 0.055, 0.12, 0.03, 0, 0.36, 4], [0.09, 0.054, 0.066, -0.02, 0.09, 0.30, 0], [0.50, 0.066, 0.076, 0, 0.50, 0.36, 0], [0.90, 0.10, 0.11, 0, 0.54, 0.0, 0]]);
  tube(6, 0, [[0.80, 0.19, 0.125, 0, 0.50, 0.0, 1], [1.12, 0.205, 0.125, 0, 0.72, -0.02, 1], [1.36, 0.245, 0.125, 0, 0.96, -0.03, 1], [1.46, 0.155, 0.09, -0.01, 1.06, -0.03, 1], [1.50, 0.06, 0.06, 0, 1.10, -0.02, 2]]);
  tube(6, 0, [[1.50, 0.055, 0.06, 0.0, 1.10, -0.01, 2], [1.58, 0.066, 0.082, 0.012, 1.18, 0.002, 2], [1.66, 0.078, 0.097, 0.0, 1.26, -0.01, 2.5], [1.725, 0.066, 0.082, -0.01, 1.325, -0.02, 3], [1.755, 0.02, 0.025, -0.01, 1.355, -0.02, 3]]);
  }
  // last of all an umbrella, from above and from below, which is left out while it is dry
  const dry = I.length, n = plain ? 6 : 8, low = (p: readonly number[]): number[] => [p[0], p[1] - 0.40, p[2] - 0.02];
  for (const below of [false, true]) {
    const v = P.length / 3, rings = plain || below ? 1 : 2, up = below ? -1 : 1;
    P.push(...TOP); S.push(...low(TOP)); M.push(0, up, 0); O.push(below ? 7 : 6);
    for (let r = 1; r <= rings; r++) for (let i = 0; i < n; i++) {
      const q = r / rings, a = (i / n) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), R = 0.49 * Math.sin(q * 1.22) / Math.sin(1.22), p = [TOP[0] + s * R, TOP[1] + 0.235 * (Math.cos(q * 1.22) - 1) / (1 - Math.cos(1.22)), TOP[2] + c * R];
      P.push(...p); S.push(...low(p)); M.push(s * 0.8 * q * up, 1.05 * up - q * 0.35 * up, c * 0.8 * q * up); O.push(below ? 7 : 6);
    }
    for (let i = 0; i < n; i++) {
      const a = v + 1 + i, b = v + 1 + ((i + 1) % n);
      if (below) I.push(v, b, a); else I.push(v, a, b);
      if (rings > 1) I.push(a, a + n, b, b, a + n, b + n);
    }
  }
  const g = new THREE.BufferGeometry();
  g.userData.dry = dry;
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('sat', new THREE.Float32BufferAttribute(S, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(M, 3)); g.setAttribute('what', new THREE.Float32BufferAttribute(O, 1));
  g.setIndex(I);
  return g;
}

/** Boxes without the ends one never sees, merged. */
function boxes(l: [x: number, y: number, z: number, w: number, h: number, d: number, tilt?: number][]): THREE.BufferGeometry {
  const P: number[] = [], M: number[] = [], I: number[] = [];
  for (const [x, y, z, w, h, d, tilt = 0] of l) {
    const c = Math.cos(tilt), s = Math.sin(tilt), at = (i: number, j: number, k: number): number[] => { const v = (j * h) / 2, u = (k * d) / 2; return [x + (i * w) / 2, y + v * c - u * s, z + v * s + u * c]; };
    for (const [n, q] of [[[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]], [[0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]], [[1, 0, 0], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]]], [[-1, 0, 0], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]], [[0, 1, 0], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]]] as [number[], number[][]][]) {
      const v = P.length / 3;
      for (const p of q) { P.push(...at(p[0], p[1], p[2])); M.push(n[0], n[1] * c - n[2] * s, n[1] * s + n[2] * c); }
      I.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(M, 3)); g.setIndex(I);
  return g;
}
/** A chair to stack: a shell for the seat, one for the back that is bent round whoever leans on it, a gap between them, and four legs of tube. */
function seat(): THREE.BufferGeometry {
  const legs = boxes([-1, 1].flatMap((s): [number, number, number, number, number, number, number][] => [[s * 0.205, 0.222, 0.185, 0.022, 0.445, 0.022, 0.05], [s * 0.205, 0.222, -0.205, 0.022, 0.46, 0.022, -0.10], [s * 0.196, 0.56, -0.238, 0.024, 0.26, 0.016, -0.20]]));
  const P = [...(legs.getAttribute('position').array as Float32Array)], M = [...(legs.getAttribute('normal').array as Float32Array)], I = [...(legs.index!.array as Uint16Array)], W = 6;
  const shell = (rows: number, at: (u: number, v: number) => [number, number, number]): void => {
    const v0 = P.length / 3, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let r = 0; r <= rows; r++) for (let i = 0; i <= W; i++) {
      const u = (i / W) * 2 - 1, v = r / rows, e = 0.02;
      P.push(...at(u, v));
      a.set(...at(u + e, v)).sub(c.set(...at(u - e, v))); b.set(...at(u, v + e)).sub(c.set(...at(u, v - e))); a.cross(b).normalize();
      M.push(a.x, a.y, a.z);
    }
    for (let r = 0; r < rows; r++) for (let i = 0; i < W; i++) { const k = v0 + r * (W + 1) + i, d = k + W + 1; I.push(k, k + 1, d, k + 1, d + 1, d); }
  };
  // the front edge rolls down, and so do the corners of the back
  shell(4, (u, v) => [u * 0.218, 0.452 - 0.020 * (1 - u * u) - 0.045 * Math.max(0, 1 - v * 4) ** 2 + 0.03 * Math.max(0, v * 4 - 3) ** 2, 0.225 - v * 0.435]);
  shell(4, (u, v) => [u * 0.222 * (1 - 0.16 * Math.max(0, v * 2 - 1) ** 2), 0.575 + v * 0.262 - 0.045 * Math.abs(u) ** 4 * v, -0.222 - v * 0.058 - 0.030 * (1 - u * u)]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(M, 3)); g.setIndex(I);
  return g;
}
/** What keeps a crowd in its place everywhere: a steel frame with bars, on two feet. */
const barrier = (): THREE.BufferGeometry => boxes([[0, 1.08, 0, 2.2, 0.032, 0.032], [0, 0.20, 0, 2.2, 0.028, 0.028], [-1.09, 0.56, 0, 0.032, 1.08, 0.032], [1.09, 0.56, 0, 0.032, 1.08, 0.032], [-0.85, 0.02, 0, 0.05, 0.03, 0.62], [0.85, 0.02, 0, 0.05, 0.03, 0.62], ...Array.from({ length: 13 }, (_, i): [number, number, number, number, number, number] => [-0.94 + i * 0.1567, 0.64, 0, 0.014, 0.88, 0.014])]);

/** Flags on poles held over heads, moving with the wind: bands of plain colours. */
function flags(l: number[][], which: string[], clock: N, eye: N, sun: N, light: N): THREE.Mesh {
  const geo = new THREE.InstancedBufferGeometry(), pole = boxes([[0, 1.95, 0, 0.022, 1.9, 0.022]]), cloth = new THREE.PlaneGeometry(1, 1, 18, 8).translate(0.5, -0.5, 0), n = pole.getAttribute('position').count, P: number[] = [...(pole.getAttribute('position').array as Float32Array)], M: number[] = [...(pole.getAttribute('normal').array as Float32Array)], U: number[] = new Array(n * 2).fill(-1);
  P.push(...(cloth.getAttribute('position').array as Float32Array)); M.push(...(cloth.getAttribute('normal').array as Float32Array));
  for (let i = 0; i < cloth.getAttribute('position').count; i++) U.push(cloth.getAttribute('position').getX(i), -cloth.getAttribute('position').getY(i));
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(M, 3)); geo.setAttribute('what', new THREE.Float32BufferAttribute(U, 2));
  geo.setIndex([...(pole.index!.array as Uint16Array), ...[...(cloth.index!.array as Uint16Array)].map((i) => i + n)]);
  const kinds = which.map((k) => { const c = k.slice(2).split(',').map((h) => new THREE.Color(`#${h}`)), three = c.length > 2 ? c : [c[0], c[0], c[c.length - 1]]; return { bands: c.length, up: k[0] === 'v' ? 1 : 0, c: three.flatMap((q) => [q.r, q.g, q.b]) }; });
  const F = new Float32Array(l.length * 4), G = new Float32Array(l.length * 12);
  // the bands' colours one after another, and in the fourth of each whether they stand upright and how many there are
  l.forEach((q, i) => { F.set(q.slice(0, 4), i * 4); const k = kinds[q[4] % kinds.length]; for (let j = 0; j < 3; j++) G.set([...k.c.slice(j * 3, j * 3 + 3), j === 0 ? k.up : j === 1 ? k.bands : q[5]], i * 12 + j * 4); });
  geo.setAttribute('ta', new THREE.InstancedBufferAttribute(F, 4));
  const buf = new THREE.InstancedInterleavedBuffer(G, 12, 1);
  ['fa', 'fb', 'fc'].forEach((k, j) => geo.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, 4, j * 4)));
  geo.instanceCount = l.length;
  const m = solid(new THREE.MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0, side: THREE.DoubleSide })), A = attribute('ta', 'vec4') as N, a = attribute('fa', 'vec4') as N, b = attribute('fb', 'vec4') as N, c = attribute('fc', 'vec4') as N, of = attribute('what', 'vec2') as N, on = step(-0.5, of.x);
  m.userData.snow = false;
  // in so little wind a flag half hangs: folds run down from the corner that is held, deeper toward the free end, and it reaches less far for them
  const t = clock.mul(2.1).add(c.w.mul(40)), slack = fract(c.w.mul(29)).mul(0.5).add(0.35) as N, run = of.x.add(of.y.mul(0.42)) as N, turnOf = run.mul(8.5).sub(t) as N, deep = of.x.mul(oneMinus(of.y.mul(0.25))).mul(slack) as N;
  const wave = sin(turnOf).mul(0.115).add(sin(turnOf.mul(2.3).add(of.y.mul(3))).mul(0.035)).mul(deep) as N, slope = cos(turnOf).mul(8.5 * 0.115).add(cos(turnOf.mul(2.3).add(of.y.mul(3))).mul(2.3 * 8.5 * 0.035)).mul(deep) as N;
  const big = fract(c.w.mul(17)).mul(0.4).add(0.68) as N, lean = sin(clock.mul(0.7).add(c.w.mul(30))).mul(0.06).add(fract(c.w.mul(53)).sub(0.5).mul(0.62)), p = attribute('position', 'vec3') as N, q = mix(p, vec3(of.x.mul(oneMinus(slack.mul(0.42))).mul(big), float(2.80).sub(of.y.mul(0.68).mul(big)).sub(of.x.mul(of.x).mul(slack).mul(0.62).mul(big)), wave), on) as N;
  const turn = (v: N): N => vec3(v.x.mul(cos(A.w)).add(v.z.mul(sin(A.w))), v.y, v.z.mul(cos(A.w)).sub(v.x.mul(sin(A.w))));
  // held right before one's eyes it would hide everything
  m.positionNode = turn(vec3(q.x.add(q.y.sub(1).mul(lean)), q.y.add(c.w.mul(0.4)), q.z.add(0.22)).mul(smoothstep(5, 11, length(A.xyz.sub(eye))))).add(A.xyz);
  m.normalNode = transformNormalToView(normalize(varying(turn(mix(attribute('normal', 'vec3'), vec3(slope.negate(), slope.mul(-0.42), 1), on))))).mul(faceDirection) as N;
  const uv = varying(of) as N, k = varying(vec2(a.w, b.w)) as N, r = mix(uv.y, uv.x, k.x), first = varying(a.xyz) as N, second = varying(b.xyz) as N, third = varying(c.xyz) as N;
  // two bands share it in halves
  const col = select(k.y.lessThan(2.5), mix(first, third, step(0.5, r)), mix(mix(first, second, step(0.3333, r)), third, step(0.6667, r))) as N;
  const cloth_ = step(-0.5, uv.x) as N, fold = varying(cos(turnOf).mul(deep)) as N;
  m.colorNode = vec4(mix(vec3(0.42, 0.36, 0.28), col.mul(0.80).mul(fold.mul(0.42).add(0.86).clamp(0.4, 1.15)), cloth_), 1);
  // thin cloth: what falls on one side of it comes out on the other
  m.emissiveNode = col.mul(cloth_).mul(light).mul(max(0, dot(normalWorld, sun).negate()).mul(0.30 / Math.PI));
  const mesh = new THREE.Mesh(geo, m);
  mesh.name = 'flags in the crowd'; mesh.frustumCulled = false; mesh.receiveShadow = true; // it throws none: folds this fine would be striped by their own
  return mesh;
}

/** So many are in a list now. */
function fill(p: Part, n: number): void {
  p.geo.instanceCount = n;
  p.mesh.visible = n > 0;
  if (n) for (const q of p.at) { q.clearUpdateRanges(); q.addUpdateRange(0, n * 4); q.needsUpdate = true; }
}

export class Throng {
  readonly group = new THREE.Group();
  /** how many are here at this hour, and at the fullest */
  here = 0; size = 0;
  private readonly all: Held[] = [];
  private readonly mid: Crowd;
  private far!: Part; private last!: Part;
  /** What throws the crowd's shadows: its plainest figures, for each of the sun's maps those who stand where it is used. The third map is kept from frame to frame
   *  (kept-shadow.ts), so that one is chosen anew only when the eye has gone some way or turned. In the fourth nobody is broader than a pixel. */
  private casts: Part[] = [];
  private readonly maps: SunMaps | null;
  private readonly stood = { at: new THREE.Vector3(1e9, 0, 0), way: new THREE.Vector3(), shape: -1 };
  /** goes up when others throw shadows into the third map */
  settled = 0;
  private readonly frustum = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private readonly was = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere();
  private readonly clock = uniform(0).setGroup(renderGroup);
  private readonly eye = uniform(new THREE.Vector3()).setGroup(renderGroup);
  /** where the sun is and how strong, for what light goes through */
  private readonly sunAt = uniform(new THREE.Vector3(0, 1, 0)).setGroup(renderGroup);
  private readonly sunlight = uniform(new THREE.Vector3()).setGroup(renderGroup);
  private frame = 0;
  private readonly leaflets: Leaflets | null;
  private stale = true;
  /** The rows of the faces in this crowd, which are never given to anybody else. */
  private readonly faces: { as: PersonAt[]; row: number; full: boolean; /** what one would know their top by again */ loud: string; /** what is on their head, told by kind and colour */ hat: string; /** the same in the rain, how hard it has to fall for that, and whether under an umbrella */ wet: number; opens: number; brolly: boolean; /** standing and sitting under it */ under?: [PersonAt, PersonAt] }[] = [];
  private hard = 0; private worn = 0;
  private readonly seats: boolean;
  /** which of them are dressed for a place of their own, and from where on */
  private readonly cast = new Map<Style, number>();

  /** how many of them are here for something, and how many only stand about */
  bidden = 0; loose = 0;

  constructor(private readonly docs: ThrongDoc[], private readonly people: People, private readonly site: Site, private readonly sun?: THREE.Light & { shadow?: unknown }, /** whether most of those in a square go about in it */ private readonly life: 'busy' | 'move' = 'move') {
    this.seats = docs.length > 0;
    this.leaflets = this.seats ? new Leaflets(people) : null;
    if (this.leaflets) this.group.add(this.leaflets.mesh);
    this.maps = sun?.shadow instanceof SunMaps ? sun.shadow : null;
    this.mid = people.crowd(MIDS);
  }

  /** Dress them and find each a place; it can be put down at every `yield` (breath.ts). */
  *gather(hour: number, crush: CrushDoc[] = [], walks: Walk[] = []): Generator<void, void> {
    const { docs, people } = this;
    for (let i = 0, k = 0; i < FACES; k++) {
      const seed = 90001 + k * 37;
      // nobody comes to this in bathing things
      if (k < FACES * 3 && /Bare|Swim/.test(people.who(seed).wears.top)) continue;
      i++;
      const child = hash(k, 7) < 0.10;
      // a bag across the chest, for a third of them: one comes for hours
      this.face({ seed, child, strap: !child && i % 3 === 0 });
      yield;
    }
    for (const wear of stageWear(docs)) {
      this.cast.set(wear, this.faces.length);
      for (let i = 0; i < CAST; i++) this.face({ seed: 70001 + i * 41, wear, cover: 'none', female: wear === 'vestment' || wear === 'bishop' ? false : wear === 'choir' ? hash(i, 9) < 0.3 : undefined, child: false, age: wear === 'bishop' ? 47 + hash(i, 8) * 33 : 34 + hash(i, 8) * 44, free: true });
    }
    const mat = this.paint();
    const parts = [FARS, LASTS, ...(CROWD_WHOLE ? [] : this.maps ? [NEARS * 4, FARS, LASTS] : [LASTS])].map((most, i): Part => {
      const base = figure(i > 0), geo = new THREE.InstancedBufferGeometry();
      geo.index = base.index;
      for (const k of ['position', 'sat', 'normal', 'what']) geo.setAttribute(k, base.getAttribute(k));
      const at = ['ta', 'tb'].map((k) => { const q = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute; geo.setAttribute(k, q); return q; });
      geo.instanceCount = 0;
      geo.setDrawRange(0, base.userData.dry);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = ['a crowd, far off', 'a crowd, farthest'][i] ?? `a crowd, shadow ${i - 1}`; mesh.frustumCulled = mesh.visible = false; mesh.receiveShadow = i < 2; mesh.castShadow = i > 1 || (CROWD_WHOLE && !i);
      if (i > 1) mesh.layers.set([FOR_FIRST, FOR_SECOND, FOR_THIRD][i - 2]);
      if (i > 1 && !this.maps) mesh.layers.enable(MOVE_THIRD);
      this.group.add(mesh);
      return { mesh, geo, at, most, dry: base.userData.dry };
    });
    [this.far, this.last] = parts;
    this.casts = parts.slice(2);
    yield;
    for (const d of docs) { this.lay(d); yield; }
    this.bidden = this.size;
    if (crush.some((c) => c.stand > 0)) yield* this.mill(crush, walks);
    this.loose = this.size - this.bidden;
    yield;
    this.hour(hour);
  }

  /** What the chairs are made of. The sky gets at little of one that stands among people. */
  private plastic(): THREE.Material {
    const m = solid(new THREE.MeshStandardNodeMaterial({ roughness: 0.52, metalness: 0, side: THREE.DoubleSide })), p = attribute('position', 'vec3') as N, steel = step(0.0, varying(p.y).sub(0.40).negate()) as N;
    m.receivedShadowPositionNode = positionWorld.add(normalWorld.mul(0.035));
    m.colorNode = vec4(mix(vec3(0.098, 0.110, 0.126), vec3(0.24, 0.25, 0.26), steel).mul(varying(smoothstep(0.25, 0.86, p.y)).mul(0.80).add(0.20)), 1);
    return m;
  }

  /** Those far off: cloth, skin and hair from the same row that the near ones are painted from. */
  private paint(): THREE.Material {
    const m = solid(new THREE.MeshStandardNodeMaterial({ metalness: 0, roughness: 0.88 })), A = attribute('ta', 'vec4') as N, B = attribute('tb', 'vec4') as N, of = attribute('what', 'float') as N, turn = (v: N): N => vec3(v.x.mul(cos(A.w)).add(v.z.mul(sin(A.w))), v.y, v.z.mul(cos(A.w)).sub(v.x.mul(sin(A.w))));
    m.userData.snow = false;
    // an umbrella goes up when it rains hard enough for the one who has it
    const code = textureLoad(this.people.faces, ivec2(int(15), int(B.x.add(0.5))), int(0)).y as N, has = select(floor(code).mod(10).equal(7), smoothstep(fract(code), fract(code).add(0.07), this.people.rain), float(0)) as N, on = select(of.greaterThan(5.5), has, float(1)) as N;
    const p = mix(attribute('position', 'vec3'), attribute('sat', 'vec3'), B.y) as N, top = vec3(...TOP);
    m.positionNode = turn(mix(top, p, on).mul(B.z)).add(A.xyz);
    m.normalNode = transformNormalToView(normalize(varying(turn(attribute('normal', 'vec3').add(vec3(0, 0.25, 0)))))) as N;
    const look = (k: number): N => textureLoad(this.people.faces, ivec2(int(k), int(B.x.add(0.5))), int(0)), un = (h: N): N => vec3(h.mod(256), h.div(256).floor().mod(256), h.div(65536).floor()).div(255), sq = (v: N): N => v.mul(v);
    const c = varying(Fn(() => {
      const l2 = look(2).toVar(), l3 = look(3).toVar(), l4 = look(4).toVar(), hat = step(0.5, look(0).w).toVar();
      const legs = sq(un(l3.x)).toVar(), top = sq(un(l2.z)).toVar(), skin = sq(un(l2.x)).toVar(), hair = mix(sq(un(l2.y)), sq(un(l4.y)), hat).toVar(), shoe = sq(un(l3.z)).toVar();
      // below shorts and skirts there are legs, and a dress goes on as far as its hem
      If(of.lessThan(0.5).or(of.equal(4)), () => {
        const y = attribute('position', 'vec3').y, bare = select(l4.z.lessThan(0), skin, sq(un(l4.z.max(0)))).toVar(), end = fract(look(11).z).mul(2).toVar(), long = look(7).x.toVar();
        legs.assign(select(y.add(0.06).greaterThan(long), top, select(y.add(0.06).greaterThan(end), legs, bare)));
        shoe.assign(select(end.min(long).greaterThan(0.25), mix(shoe, bare, 0.6), mix(shoe, legs, 0.5)));
      });
      If(of.greaterThan(5.5), () => { top.assign(sq(un(l4.x)).mul(select(of.lessThan(6.5), float(1), float(0.45)))); });
      const q = select(of.lessThan(0.5).or(of.greaterThan(5.5)), select(of.lessThan(0.5), legs, top), select(of.lessThan(1.5), top, select(of.lessThan(2.25), skin, select(of.lessThan(2.75), mix(skin, hair, 0.6), select(of.lessThan(3.5), hair, shoe))))).toVar();
      // snow on heads, shoulders and umbrellas, but not under those
      const lies = this.people.snow.mul(smoothstep(0.30, 0.85, attribute('normal', 'vec3').y)).mul(select(of.greaterThan(5.5), float(0.9), smoothstep(1.0, 1.35, p.y.add(B.y.mul(0.35))).mul(oneMinus(has)).mul(0.65)));
      q.assign(mix(q, vec3(0.78, 0.82, 0.88), lies));
      // among so many little light comes down to their feet
      return q.mul(thicket(B.w, p.y, attribute('normal', 'vec3').y).mul(0.86).add(0.14)).mul(mix(float(0.75), float(1), smoothstep(0.0, 0.8, p.y))).mul(this.under(of, has));
    })()) as N;
    m.colorNode = vec4(c, 1);
    m.emissiveNode = c.mul(lampLight(positionWorld)).mul(0.8);
    return m;
  }

  /** It is darker under an umbrella. */
  private under(of: N, has: N): N { return select(of.lessThan(5.5), mix(float(1), float(0.72), has), float(1)) as N; }

  /** Somebody who is here many times over, in everything they might be doing. */
  private face(wish: Partial<PersonAt> & { seed: number }): void {
    const who = this.people.who(wish.seed, wish), robe = /vestment|bishop|choir/.test(wish.wear ?? '');
    const as = WAYS.map((act, w): PersonAt => ({ x: 0, y: 0, z: 0, yaw: 0, speed: 0, phase: 0, ...wish, act, free: wish.free || (sits(w) ? who.prop !== 'crossbody' || undefined : undefined), laid: robe ? LAYINGS.find((how) => act === `sit${how}`) : undefined, same: true }));
    if (this.seats) for (const w of robe ? knows(this.faces.length) : [[way('sit')]]) this.people.keep(as[w[0]]);
    this.faces.push({ as, row: this.people.keep(as[0]), full: /handbag|shopping|umbrella|tote/.test(who.prop), loud: LOUD.has(who.row[22]) ? `${who.row[22]}` : '', hat: who.wears.hat === 'none' ? '' : `${who.wears.hat} ${who.row[17]}`, wet: -1, opens: opens(wish.seed), brolly: false });
  }

  /** Find each one a place: sectors with barriers round them and ways between, chairs in rows toward the front, and behind them whoever stands. */
  private lay(doc: ThrongDoc): void {
    const area = new Area(doc.area), [fx, fz] = doc.toward, dx = fx - area.cx, dz = fz - area.cz, D = Math.hypot(dx, dz) || 1, ux = dx / D, uz = dz / D, { site } = this;
    // `a` metres back from what they look at, `b` to its left
    const at = (a: number, b: number): [number, number] => [fx - ux * a + uz * b, fz - uz * a - ux * b];
    let a1 = 0, b0 = 0, b1 = 0, a0 = Infinity;
    for (let i = 0; i < doc.area.length; i += 2) { const x = doc.area[i] - fx, z = doc.area[i + 1] - fz, a = -(x * ux + z * uz), b = x * uz - z * ux; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const big = area.size > 2500, clear = big ? 32 : 5, WIDE = 25, DEEP = 19, WAY = 3.2, MIDDLE = 6.5, seats = Math.round(Math.min(doc.n, area.size * 1.4) * doc.seated);
    a0 = Math.max(a0, clear);
    const map = new Map<string, number[]>(), sat: number[] = [], posts: number[] = [], key = Math.round(area.size) % 997;
    const put = (x: number, z: number, y: number, what: number, k: number, back = false): void => {
      const c = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`, l = map.get(c) ?? map.set(c, []).get(c)!, on = sits(what), q = hash(k, 17), f = Math.floor(hash(k, 12) * FACES);
      // most look ahead, some to whoever is with them, and a few for somebody behind
      const off = (hash(k, 11) - 0.5) * (q < (on ? 0.12 : 0.24) ? (on ? 1.2 : 3.6) : q > 0.93 && !on ? 6.2 : on ? 0.22 : 0.6);
      l.push(x, y, z, Math.atan2(fx - x, fz - z) + (back ? Math.PI + (hash(k, 11) - 0.5) * 2.4 : off), f, !on && this.faces[f].full ? 0 : what, Math.min(0.999, hash(k, 13)));
    };
    // people come in twos and threes and stand together, so there is room here and none there
    const thin = (x: number, z: number): number => { const u = x / 2.6, v = z / 2.6, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, h = (p: number, q: number): number => hash(p * 7.3 + 5000, q * 3.1 + 900); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; };
    // where a sector lies, or a barrier: its rows run across, and a broad way goes up the middle
    const aisle = (b: number): boolean => { const c = Math.abs(b) - MIDDLE / 2; return big && (c < 0 || c % (WIDE + WAY) > WIDE); };
    // nobody stands or sits in a barrier
    const railed = (b: number): boolean => { const c = (Math.abs(b) - MIDDLE / 2) % (WIDE + WAY); return big && (c < 0.80 || c > WIDE - 0.80); };
    let n = 0, k = key * 100000, block = 0;
    for (let a = a0; a < a1 && n < doc.n; block++) {
      const end = big ? Math.min(a1, a + DEEP) : a1, first = a, chairs = n < seats, deep = chairs ? 0.92 : 0.68, wide = chairs ? 0.56 : 0.60;
      for (let r = 0; a < end && n < doc.n; r++, a += deep) for (let b = b0 + (chairs || r % 2 ? 0 : wide / 2); b < b1 && n < doc.n; b += wide) {
        if (aisle(b) || railed(b)) continue;
        k++;
        const j = chairs ? 0.05 : 0.32, [x, z] = at(a + (hash(k, 14) - 0.5) * j, b + (hash(k, 15) - 0.5) * j);
        // toward the back and the sides there is more room
        if (!chairs && hash(k, 16) < 0.75 * Math.max(0, thin(x, z) - 0.42) + 0.05 + 0.33 * Math.min(1, (a - a0) / 170)) continue;
        if (!area.has(x, z) || !site.free(x, z, 0.28, 0.5, true)) continue;
        const y = site.height(x, z);
        n++;
        if (chairs) {
          const col = Math.round((b - b0) / wide), pair = hash(key + r * 191 + block * 7919, col >> 1), q = hash(k, 18);
          sat.push(x, y, z, Math.atan2(ux, uz) + (hash(k, 19) - 0.5) * 0.08);
          // one in fifteen is away or has not come; some stand up before their chair to see or to take a picture
          if (q < 0.065) continue;
          if (q < 0.155) put(x + ux * 0.34, z + uz * 0.34, y, q < 0.082 ? way('photoHigh') : q < 0.100 ? way('photo') : q < 0.104 ? way('wave') : q < 0.135 ? way('talk') : 0, k, q > 0.104);
          else put(x, z, y, pair < 0.24 ? way(col & 1 ? 'sitTalkR' : 'sitTalkL') : weigh(SITTING, hash(k, 20)), k);
        } else put(x, z, y, weigh(STANDING, hash(k, 20)), k);
      }
      if (big) {
        // barriers along the front and the back of the sector, and beside the ways
        const post = (a: number, b: number, along: boolean): void => { const [x, z] = at(a, b); if (area.has(x, z) && site.free(x, z, 0.5, 0.5, true)) posts.push(x, site.height(x, z), z, Math.atan2(ux, uz) + (along ? Math.PI / 2 : 0)); };
        for (let b = b0; b < b1; b += FENCE) if (!aisle(b - FENCE / 2) && !aisle(b + FENCE / 2)) { post(first - 0.8, b, false); }
        for (let s = -1; s <= 1; s += 2) for (let i = 0; i < 12; i++) for (const e of [0.35, WIDE - 0.35]) { const b = s * (MIDDLE / 2 + i * (WIDE + WAY) + e); if (b > b0 && b < b1) for (let q = first; q < end - 1; q += FENCE) post(q + FENCE / 2, b, true); }
      }
      a = end + (big ? WAY : 0);
    }
    if (big) n += this.between(doc, area, map, at, [ux, uz], [a0, Math.min(a1, a0 + 150), b0, b1], [MIDDLE, WIDE, WAY, DEEP], k);
    this.hold(doc, area, map, sat, posts, n);
    if (doc.stage) this.front(doc);
  }

  /** In the ways between the sectors: some who have stopped there, in twos and threes, and some on their way up or down. */
  private between(doc: ThrongDoc, area: Area, map: Map<string, number[]>, at: (a: number, b: number) => [number, number], [ux, uz]: [number, number], [a0, a1, b0, b1]: number[], [MIDDLE, WIDE, WAY, DEEP]: number[], key: number): number {
    const { site } = this, ahead = Math.atan2(ux, uz), ways: { from: [number, number]; to: [number, number]; half: number; many: number }[] = [];
    // the broad one up the middle, those beside it, and those across
    ways.push({ from: [a1, 0], to: [a0 - 4, 0], half: MIDDLE / 2 - 0.7, many: 0.26 });
    for (const s of [-1, 1]) for (let i = 1; i < 6; i++) { const b = s * (MIDDLE / 2 + i * (WIDE + WAY) - WAY / 2); if (b > b0 && b < b1) ways.push({ from: [a1, b], to: [a0, b], half: WAY / 2 - 0.6, many: 0.10 }); }
    for (let a = a0 + DEEP + WAY / 2; a < a1; a += DEEP + WAY) ways.push({ from: [a, b0], to: [a, b1], half: WAY / 2 - 0.6, many: 0.12 });
    const open = ([a, b]: [number, number]): boolean => { const [x, z] = at(a, b); return area.has(x, z) && site.free(x, z, 0.45, 0.5, true); };
    let n = 0, k = key + 1;
    const stand = (x: number, z: number, yaw: number, what: number): void => {
      if (!site.free(x, z, 0.25, 0.5, true)) return;
      const c = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`, f = Math.floor(hash(++k, 12) * FACES);
      (map.get(c) ?? map.set(c, []).get(c)!).push(x, site.height(x, z), z, yaw, f, this.faces[f].full && what !== way('talk') ? 0 : what, Math.min(0.999, hash(k, 13)));
      n++;
    };
    for (const { from, to, half, many } of ways) {
      const len = Math.hypot(to[0] - from[0], to[1] - from[1]), on = (s: number, q: number): [number, number] => { const t = s / len, da = (to[0] - from[0]) / len, db = (to[1] - from[1]) / len; return [from[0] + (to[0] - from[0]) * t - db * q, from[1] + (to[1] - from[1]) * t + da * q]; };
      // where nothing stands in the way
      let begin = -1;
      for (let s = 0; s <= len + 1; s += 1) {
        const free = s <= len && open(on(s, 0)) && open(on(s, half)) && open(on(s, -half));
        if (free && begin < 0) begin = s;
        if (free || begin < 0) continue;
        const run = s - 1 - begin;
        if (run > 7) {
          for (let i = 0, m = Math.round(run * many); i < m; i++) {
            const q = (hash(++k, 51) * 2 - 1) * half, [x0, z0] = at(...on(begin, q)), [x1, z1] = at(...on(begin + run, q)), pair = hash(k, 52) < 0.45 ? 2 : 1, goes = 0.55 + hash(k, 53) * 0.6, off = hash(k, 54) * run * 2;
            for (let j = 0; j < pair; j++) {
              const f = this.faces[Math.floor(hash(k * 3 + j, 55) * FACES)], p: PersonAt = { ...f.as[0], act: undefined, speed: goes, pace: goes, same: true };
              this.strolls.push({ doc, p, f, x0, z0, x1, z1, len: run, goes, off, beside: (j - (pair - 1) / 2) * 0.62, luck: hash(k, 56) });
            }
          }
          for (let q = begin + 1 + hash(++k, 57) * 6; q < s - 2; q += 5 + hash(++k, 58) * 13) {
            const side = hash(k, 59) < 0.5 ? -1 : 1, [x, z] = at(...on(q, side * (half - 0.15))), m = hash(k, 60) < 0.3 ? 1 : hash(k, 60) < 0.75 ? 2 : 3, turn = hash(k, 61) * Math.PI * 2, r = m === 2 ? 0.38 : 0.46;
            if (m === 1) { stand(x, z, ahead + (hash(k, 62) - 0.5) * 0.8, weigh(ALONE, hash(k, 63))); continue; }
            for (let i = 0, w = k; i < m; i++) { const a = turn + (i / m) * Math.PI * 2 + (hash(w + i, 64) - 0.5) * 0.5; stand(x + Math.sin(a) * r, z + Math.cos(a) * r, a + Math.PI + (hash(w + i, 65) - 0.5) * 0.5, i === 0 ? way('talk') : weigh(HEAR, hash(w + i, 66))); }
          }
        }
        begin = -1;
      }
    }
    return n;
  }

  /** nobody goes about: those on their way stand where they are, turned to whoever they are with */
  still = false;
  /** Those on their way are where the clock has them: up one way and down again, turning round at its ends. */
  private stroll(e: THREE.Vector3, far: number, time: number, out: PersonAt[]): void {
    const { ball, frustum } = this;
    this.drift.length = 0;
    for (const w of this.strolls) {
      const { share, loose } = w.held!;
      if (w.luck > share || (share < 0.3 && !loose)) continue;
      const mx = (w.x0 + w.x1) / 2, mz = (w.z0 + w.z1) / 2;
      if (Math.hypot(mx - e.x, mz - e.z) - w.len / 2 > (loose ? LAST * 1.5 : far)) continue;
      const gone = w.off + time * w.goes, s = gone % (2 * w.len), back = s > w.len, d = back ? 2 * w.len - s : s, t = d / w.len, dx = (w.x1 - w.x0) / w.len, dz = (w.z1 - w.z0) / w.len, p = w.p;
      // a turn takes a few steps
      const end = Math.min(d, w.len - d), round = end < 0.5 ? (0.5 - end) * Math.PI * (d < 0.5 === back ? 1 : -1) : 0;
      p.x = w.x0 + (w.x1 - w.x0) * t + dz * w.beside; p.z = w.z0 + (w.z1 - w.z0) * t - dx * w.beside;
      const r = Math.hypot(p.x - e.x, p.z - e.z);
      if ((r > far && !loose) || r < 1.8) continue;
      p.y = this.site.height(p.x, p.z);
      ball.center.set(p.x, p.y + 0.9, p.z); ball.radius = 1.2;
      if (r > 6 && !frustum.intersectsSphere(ball)) continue;
      p.yaw = Math.atan2(back ? -dx : dx, back ? -dz : dz) + round;
      if (r > far) { this.drift.push(p.x, p.y, p.z, p.yaw, w.f.row); continue; }
      p.phase = gone; p.speed = w.goes; p.act = undefined;
      if (this.still) { p.speed = 0; p.phase = 0; p.act = rest(p.seed, w.beside !== 0); if (w.beside) p.yaw = Math.atan2(-dz * w.beside, dx * w.beside) + (hash(p.seed, 49) - 0.5) * 0.9; else p.yaw += (hash(p.seed, 49) - 0.5) * 3; }
      out.push(p);
    }
  }
  /** those of them too far off for their steps to be seen, where they are by now: x, y, z, yaw, row */
  private readonly drift: number[] = [];
  private readonly strolls: { doc: ThrongDoc; held?: Held; p: PersonAt; f: { full: boolean; row: number }; x0: number; z0: number; x1: number; z1: number; len: number; goes: number; off: number; beside: number; luck: number }[] = [];

  /** Where there is always a crowd (photocopy/crush.py): people in ones, twos and small companies all over the open ground, talking, taking each
   *  other's picture, looking up, waiting for somebody; fewer where others are on their way. */
  private *mill(crush: CrushDoc[], walks: Walk[]): Generator<void, void> {
    const MOST_THERE = 0.8 + 1.8 + 0.8 * 0.6; // (what `p` below comes to at most, for an `n` of 1)
    const { site } = this, G = 1.3, ways = new Cells<{ x: number; z: number; r: number }>(4), a: At = { x: 0, z: 0, dx: 0, dz: 0 };
    yield;
    for (const w of walks) if (w.crush) for (let s = 0; s <= w.len; s += 0.8) { along(w, s, a); ways.add(a.x, a.z, { x: a.x, z: a.z, r: Math.min(1.5, Math.max(0.5, w.half * 0.6)) }); }
    const noise = (x: number, z: number, m: number): number => { const u = x / m, v = z / m, i = Math.floor(u), j = Math.floor(v), s = (t: number): number => t * t * (3 - 2 * t), a = s(u - i), b = s(v - j), h = (p: number, q: number): number => hash(p * 7.3 + 5000, q * 3.1 + 900 + m); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; };
    const level = (x: number, z: number): boolean => { const y = site.terrain.height(x, z); return Math.abs(site.terrain.height(x + 1, z) - y) < 0.35 && Math.abs(site.terrain.height(x, z + 1) - y) < 0.35; };
    const off = crush.flatMap((c) => c.off ?? []).map((q) => new Area(q));
    const bare = crush.some((c) => c.bare), room = (x: number, z: number): boolean => { const c = site.terrain.classAt(x, z); return (site.stone(x, z) || ((c === SAND || c === GRAVEL || (c === BARE && bare)) && level(x, z))) && !site.plan.solid(x, z) && site.footing(x, z); }; // (or trodden sand, as before the Treasury at Petra)
    const open = (x: number, z: number): boolean => !off.some((q) => q.has(x, z)) && room(x, z);
    const maps = new Map<CrushDoc, { doc: ThrongDoc; map: Map<string, number[]>; n: number }>(), done = new Set<string>(), stood = new Cells<{ x: number; z: number }>(5);
    for (const c of crush) {
      const R = c.r + EDGE * 2, xs = [c.at[0], c.at[2] ?? c.at[0]], zs = [c.at[1], c.at[3] ?? c.at[1]];
      // round one thing to see that stands in the open they gather in knots, right under it, and the rest of the square is loosely dotted
      let round = 0;
      if (c.at.length === 2 && sight(c)) for (let q = 0; q < 8; q++) if (open(xs[0] + Math.sin(q * 0.785) * 16, zs[0] + Math.cos(q * 0.785) * 16)) round++;
      const knot = (x: number, z: number): number => (round < 5 ? 1 : 0.4 + 2.4 * Math.exp(-((Math.hypot(x - xs[0], z - zs[0]) / Math.max(14, c.r * 0.3)) ** 2)));
      // of the others only those that reach into this one's square have a say in it
      const box = (d: CrushDoc, r: number): number[] => [Math.min(d.at[0], d.at[2] ?? d.at[0]) - r, Math.max(d.at[0], d.at[2] ?? d.at[0]) + r, Math.min(d.at[1], d.at[3] ?? d.at[1]) - r, Math.max(d.at[1], d.at[3] ?? d.at[1]) + r];
      const own = box(c, R + G * 2), near = crush.filter((d) => { const b = box(d, d.r + EDGE * 4); return b[0] <= own[1] && b[1] >= own[0] && b[2] <= own[3] && b[3] >= own[2]; });
      for (let i = Math.floor((Math.min(...xs) - R) / G); i <= (Math.max(...xs) + R) / G; i++) for (let j = Math.floor((Math.min(...zs) - R) / G), from = j; j <= (Math.max(...zs) + R) / G; j++) {
        if (((j - from) & 31) === 0) yield;
        const k = Math.abs(i * 7919 + j * 104729) % 9999991, x = (i + (hash(k, 14) - 0.5) * 0.8) * G, z = (j + (hash(k, 15) - 0.5) * 0.8) * G, own_ = c.stand * thick(c, x, z), much = own_ * knot(x, z);
        // (most of a square is ruled out by its number alone: there never are more than three times as many as `n` says)
        if (own_ < 0.004 || hash(k, 16) > ((much * MOST_THERE) / 2.5) * G * G || crushAt(near, x, z, 'stand')?.by !== c || done.has(`${i},${j}`) || !open(x, z)) continue;
        done.add(`${i},${j}`);
        // room there and none here, by the way people gather; nobody stops in a passage, and those on their way have a lane
        let wide = 0;
        for (let q = 0; q < 16; q++) if (room(x + Math.sin(q * 0.785) * (q < 8 ? 2.2 : 4.4), z + Math.cos(q * 0.785) * (q < 8 ? 2.2 : 4.4))) wide++; // (nobody stops close by polished steel, but it is no wall at anybody's back)
        let lane = 1;
        ways.near(x, z, 1.6, (w) => { const d = Math.hypot(w.x - x, w.z - z); if (d < w.r) lane = Math.min(lane, 0.12); });
        const p = much * (0.8 + 1.8 * noise(x, z, 5) ** 1.4 + 0.8 * (noise(x, z, 23) - 0.4)) * smoothly(5, 14, wide) * lane;
        if (hash(k, 16) > (p / 2.5) * G * G) continue;
        // companies keep apart, the further the fewer there are: people who stand in an even row look like a fence
        const gap = Math.min(5, 0.8 / Math.sqrt(much));
        let alone = true;
        stood.near(x, z, gap, (o) => { if (Math.hypot(o.x - x, o.z - z) < gap) alone = false; });
        if (!alone) continue;
        stood.add(x, z, { x, z });
        const held = maps.get(c) ?? maps.set(c, { doc: { name: c.name, area: [], toward: [0, 0], from: 0, to: 24, n: 0, seated: 0 }, map: new Map(), n: 0 }).get(c)!;
        if (hash(k, 44) < ABOUT[this.life] && this.wander(held.doc, x, z, k, open)) continue;
        held.n += this.company(c, x, z, k, held.map);
      }
    }
    for (const [c, { doc, map, n }] of maps) {
      const xs = [c.at[0], c.at[2] ?? c.at[0]], zs = [c.at[1], c.at[3] ?? c.at[1]], R = c.r + EDGE * 2, x0 = Math.min(...xs) - R, x1 = Math.max(...xs) + R, z0 = Math.min(...zs) - R, z1 = Math.max(...zs) + R, area = [x0, z0, x1, z0, x1, z1, x0, z1];
      this.hold(Object.assign(doc, { area, toward: [(x0 + x1) / 2, (z0 + z1) / 2], n }), new Area(area), map, [], [], n, c.hours);
    }
  }

  /** Or they go about, up and down the square on a line through that spot, as long as there is room for one; nobody else stands on it after that. */
  private wander(doc: ThrongDoc, x: number, z: number, k: number, open: (x: number, z: number) => boolean): boolean {
    const { site } = this, turn = hash(k, 45) * Math.PI, size = hash(k, 46) < 0.42 ? 1 : hash(k, 46) < 0.85 ? 2 : 3, wide = 0.28 + (size - 1) * 0.3, clear = (u: number, v: number): boolean => open(u, v) && site.free(u, v, wide);
    let best = 0, from = 0, dx = 0, dz = 0;
    for (let q = 0; q < 8; q++) {
      const a = turn + (q / 8) * Math.PI, sx = Math.sin(a), sz = Math.cos(a), far = [0, 0];
      for (const w of [0, 1]) while (far[w] < 26 && clear(x + sx * (w ? -1 : 1) * (far[w] + 0.9), z + sz * (w ? -1 : 1) * (far[w] + 0.9))) far[w] += 0.9;
      if (far[0] + far[1] > best) { best = far[0] + far[1]; from = -far[1]; dx = sx; dz = sz; }
    }
    if (best < 11) return false;
    const x0 = x + dx * from, z0 = z + dz * from, goes = 0.75 + hash(k, 47) * 0.55 - (size - 1) * 0.06, off = hash(k, 48) * best * 2, luck = hash(k, 33) * 0.985;
    for (let s = 0; s <= best; s += 1) site.take(x0 + dx * s, z0 + dz * s, wide * 0.8);
    for (let j = 0; j < size; j++) {
      const f = this.faces[Math.floor(hash(k * 3 + j, 55) * FACES)], p: PersonAt = { ...f.as[0], act: undefined, speed: goes, pace: goes, same: true };
      this.strolls.push({ doc, p, f, x0, z0, x1: x0 + dx * best, z1: z0 + dz * best, len: best, goes, off, beside: (j - (size - 1) / 2) * 0.62, luck });
    }
    return true;
  }

  /** One, two or a few who have stopped together at a spot; how many found room. */
  private company(c: CrushDoc, x: number, z: number, k: number, map: Map<string, number[]>): number {
    const { site } = this, u = hash(k, 30), size = u < 0.20 ? 1 : u < 0.58 ? 2 : u < 0.81 ? 3 : u < 0.94 ? 4 : 5, kind = hash(k, 31), turn = hash(k, 32) * Math.PI * 2, luck = hash(k, 33) * 0.985;
    // where there is one thing to see they turn to it, and have their picture taken before it
    const mx = c.at.length > 2 ? x : c.at[0], mz = c.at.length > 2 ? z : c.at[1], see = c.hours[11] > 0.9 && Math.hypot(mx - x, mz - z) > 4 && hash(k, 34) < 0.6 ? Math.atan2(mx - x, mz - z) + (hash(k, 35) - 0.5) * 0.7 : turn;
    const who: [x: number, z: number, yaw: number, what: number][] = [], put = (r: number, a: number, yaw: number, what: number): void => { who.push([x + Math.sin(a) * r, z + Math.cos(a) * r, yaw, what]); };
    const line = (n: number, yaw: number, acts: [number, number][], ox = 0, oz = 0): void => { for (let i = 0; i < n; i++) { const b = (i - (n - 1) / 2) * 0.54; who.push([x + ox + Math.cos(yaw) * b, z + oz - Math.sin(yaw) * b, yaw - b * 0.12 + (hash(k + i, 36) - 0.5) * 0.35, weigh(acts, hash(k + i * 17, 37))]); } };
    if (size === 1) put(0, 0, see, weigh(ALONE, hash(k, 37)));
    else if (kind < 0.24) { // one takes the picture of the others
      const far = 1.7 + hash(k, 38) * 1.3;
      line(size - 1, see + Math.PI, POSE);
      who.push([x + Math.sin(see + Math.PI) * far, z + Math.cos(see + Math.PI) * far, see, way('photo')]);
    } else if (kind < 0.46) line(size, see, SHOW); // all look the same way
    else { const r = size === 2 ? 0.40 : size === 3 ? 0.50 : size === 4 ? 0.60 : 0.72, says = Math.floor(hash(k, 39) * size); for (let i = 0; i < size; i++) { const a = turn + (i / size) * Math.PI * 2 + (hash(k + i, 40) - 0.5) * 0.4; put(r * (0.92 + hash(k + i, 41) * 0.2), a, a + Math.PI + (hash(k + i, 42) - 0.5) * 0.5, i === says ? way('talk') : weigh(HEAR, hash(k + i * 17, 43))); } }
    const fit = who.filter(([u, v]) => site.free(u, v, 0.24, 0.4));
    if (fit.length < who.length && (fit.length < 2 || kind < 0.24)) { if (!fit.length) return 0; fit.length = 1; fit[0][3] = weigh(ALONE, hash(k, 37)); }
    fit.forEach(([u, v, yaw, what], i) => {
      let f = Math.floor(hash(k * 5 + i, 12) * FACES);
      // whoever holds a bag can do nothing else: not too many of those
      for (let t = 0; t < 3 && this.faces[f].full && what !== way('talk'); t++) f = (f + 41) % FACES;
      const key = `${Math.floor(u / CELL)},${Math.floor(v / CELL)}`;
      (map.get(key) ?? map.set(key, []).get(key)!).push(u, site.height(u, v), v, yaw, f, this.faces[f].full && what !== way('talk') ? 0 : what, luck + hash(k * 5 + i, 13) * 0.012);
    });
    for (const [u, v] of fit) site.take(u, v, 0.24);
    return fit.length;
  }

  /** At the head of the steps: chairs on either side, turned to the middle, whoever serves there, and ushers along the edge. */
  private front(doc: ThrongDoc): void {
    const { area: ring, at: [ax, az], wear } = doc.stage!, area = new Area(ring), dx = doc.toward[0] - ax, dz = doc.toward[1] - az, D = Math.hypot(dx, dz) || 1, ux = dx / D, uz = dz / D, { site } = this, map = new Map<string, number[]>(), sat: number[] = [];
    // `a` metres on toward what all look at, `b` to the left of it
    const at = (a: number, b: number): [number, number] => [ax + ux * a + uz * b, az + uz * a - ux * b];
    let a0 = Infinity, a1 = -Infinity, half = 0, n = 0, k = 7100000 + Math.round(area.size);
    for (let i = 0; i < ring.length; i += 2) { const x = ring[i] - ax, z = ring[i + 1] - az, a = x * ux + z * uz; a0 = Math.min(a0, a); a1 = Math.max(a1, a); half = Math.max(half, Math.abs(x * uz - z * ux)); }
    /** which of the faces the one is who comes by the number `i` */
    const one = (wear: Style, i = k): number => this.cast.get(wear)! + Math.floor(hash(i, 12) * CAST);
    const put = (a: number, b: number, yaw: number, what: number, face: Style, chair: boolean): void => {
      const [x, z] = at(a, b);
      if (!area.has(x, z) || !site.free(x, z, 0.3, 0.5, true)) return;
      const y = site.height(x, z), c = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
      k++;
      if (chair) sat.push(x, y, z, yaw);
      if (chair && hash(k, 18) < 0.05) return;
      n++;
      (map.get(c) ?? map.set(c, []).get(c)!).push(x, y, z, yaw + (hash(k, 11) - 0.5) * 0.2, one(face), what, Math.min(0.999, hash(k, 13)));
    };
    // blocks of chairs with ways between them, each turned half to the middle and half to the square; bishops have the first, whoever only attends the last
    const TURNED = 0.62, SEATS = 11, ROWS = 6, SEAT = 0.64, ROW = 1.08, co = Math.cos(TURNED), si = Math.sin(TURNED);
    for (const s of [-1, 1]) {
      const yaw = Math.atan2(-ux * si - uz * co * s, -uz * si + ux * co * s), clergy = wear[s < 0 ? 0 : wear.length - 1] === 'vestment';
      for (let i = 0, b = Math.min(15, half * 0.45); b < half - 2; i++, b += 9.6) for (let j = 0, a = a0 + 5.4; a < a1 - 5; j++, a += 9.8) {
        const face = !clergy ? wear[wear.length - 1] : i + j < 2 ? 'bishop' : i < 4 && hash(i * 7 + j, 26) < 0.8 ? 'vestment' : 'choir';
        const was: number[] = [], robed = (f: Style): boolean => /vestment|bishop|choir/.test(f);
        // the first row is the one nearest to the middle
        for (let r = 0; r < ROWS; r++) for (let q = 0; q < SEATS; q++) {
          const v = (r - (ROWS - 1) / 2) * ROW, u = (q - (SEATS - 1) / 2) * SEAT;
          let what = robed(face) ? weigh(knows(one(face, k + 1)), hash(k, 20)) : pairs(hash(k >> 1, 27), q, hash(k, 20));
          for (let t = 1; t < 5 && !robed(face) && (what === was[q] || what === was[q - 1]); t++) what = weigh(GRAVE, hash(k, 20 + t * 40));
          // in robes none sits like those beside, before and behind
          if (robed(face)) {
            const like = (a: number, b: number | undefined): number => (b === undefined ? 0 : a === b ? 3 : KIND[a] === KIND[b] ? 1 : 0), cost = (a: number): number => 2 * like(a, was[q - 1]) + like(a, was[q - 2]) + 2 * like(a, was[q]) + like(a, was[q + 1]);
            for (const [a] of knows(one(face, k + 1))) if (cost(a) < cost(what)) what = a;
          }
          was[q] = what;
          put(a + u * co + v * si, s * (b + v * co - u * si), yaw, what, face, true);
        }
      }
    }
    const out = Math.atan2(-ux, -uz);
    // those who serve stand on either side of the middle, those who have a part in it sit behind, where there is that much room
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) put(a0 + 2.4 + i * 1.3, s * (5.6 + i * 0.5), out - s * 0.5, way(i % 3 ? 'clasped' : 'pray'), wear[0], false);
    if (a1 > 24) for (let r = 0; r < 3; r++) for (let b = 2.2; b < 9.5; b += 0.62) for (const s of [-1, 1]) put(15 + r * 1.05, s * b, out, weigh(wear[0] === 'vestment' ? knows(one(wear[0], k + 1)) : GRAVE, hash(k, 20)), wear[0], true);
    for (let b = -half + 4; b < half - 3; b += 7.5) if (Math.abs(b) > 8) put(a0 + 2.2, b, out, way(hash(k, 9) < 0.5 ? 'behind' : 'clasped'), wear[wear.length - 1], false);
    this.hold({ ...doc, area: ring, flags: undefined }, area, map, sat, [], n);
    const held = this.all[this.all.length - 1], low = Math.hypot(ax - doc.area[0], az - doc.area[1]);
    held.front = true;
    held.shut = (x, z) => { const a = (x - ax) * ux + (z - az) * uz, b = (x - ax) * uz - (z - az) * ux; return a > -Math.min(low, 60) && a < a1 && Math.abs(b) < half + 4; };
  }

  /** Keep them by squares of ground, with what stands about them. */
  private hold(doc: ThrongDoc, area: Area, map: Map<string, number[]>, sat: number[], posts: number[], n: number, hours?: number[]): void {
    const cells: Cell[] = [];
    // no two near one another in the same hat or the same stripes, for there are more kinds of them than are kept here
    const hats = new Cells<{ x: number; z: number; f: number; hat: string; loud: string }>(9);
    // (where they stand shoulder to shoulder it goes by hats alone: there are not as many people in here)
    const worn = (f: number, x: number, z: number): boolean => { const { hat, loud } = this.faces[f]; let same = false; if (hours || hat) hats.near(x, z, 9, (o) => { same ||= ((!!hat && o.hat === hat) || (!!hours && (o.f === f || (!!loud && o.loud === loud)))) && Math.hypot(o.x - x, o.z - z) < 9; }); return same; };
    for (const l of map.values()) for (let i = 0; i < l.length; i += SAID) {
      let f = l[i + 4];
      if (f < FACES) { for (let t = 0; t < 24 && worn(f, l[i], l[i + 2]); t++) f = (f + 53) % FACES; if (f !== l[i + 4]) { l[i + 4] = f; if (!sits(l[i + 5]) && this.faces[f].full) l[i + 5] = 0; } }
      if (hours || this.faces[f].hat) hats.add(l[i], l[i + 2], { x: l[i], z: l[i + 2], f, hat: this.faces[f].hat, loud: this.faces[f].loud });
    }
    const round = new Cells<{ x: number; z: number; low: boolean }>(1.4);
    for (const l of map.values()) for (let i = 0; i < l.length; i += SAID) round.add(l[i], l[i + 2], { x: l[i], z: l[i + 2], low: sits(l[i + 5]) });
    const thick = (x: number, z: number): number => { let low = 0, high = 0; round.near(x, z, 1.4, (o) => { if (Math.hypot(o.x - x, o.z - z) < 1.4) o.low ? low++ : high++; }); return low + high < 4 ? 0 : low > high ? 1 : high > 8 ? 3 : 2; };
    for (const l of map.values()) {
      const n = l.length / SAID, order = Array.from({ length: n }, (_, i) => i).sort((p, q) => l[p * SAID + 6] - l[q * SAID + 6]), who = new Float32Array(n * WHO);
      let x = 0, y = 0, z = 0;
      order.forEach((i, j) => { for (let q = 0; q < SAID; q++) who[j * WHO + q] = l[i * SAID + q]; who[j * WHO + 7] = thick(l[i * SAID], l[i * SAID + 2]); x += l[i * SAID] / n; y += l[i * SAID + 1] / n; z += l[i * SAID + 2] / n; });
      cells.push({ x, y, z, n, who, t: -1 });
    }
    const steel = solid(new THREE.MeshStandardNodeMaterial({ color: 0x9ba1a4, roughness: 0.42, metalness: 0.75 })), fence = posts.length ? new THREE.InstancedMesh(barrier(), steel, posts.length / 4) : null, turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
    if (fence) {
      for (let i = 0; i < posts.length / 4; i++) fence.setMatrixAt(i, this.m.compose(v.set(posts[i * 4], posts[i * 4 + 1], posts[i * 4 + 2]), turn.setFromAxisAngle(up, posts[i * 4 + 3]), one));
      fence.name = 'barriers'; fence.castShadow = fence.receiveShadow = true; if (!CROWD_WHOLE) fence.layers.set(NEARBY); // (thinner than a pixel of the far maps)
      fence.frustumCulled = false;
      this.group.add(fence);
    }
    const chairs = sat.length ? new THREE.InstancedMesh(seat(), this.plastic(), Math.min(sat.length / 4, CHAIRS)) : null;
    if (chairs) { chairs.name = 'rows of chairs'; chairs.castShadow = chairs.receiveShadow = true; if (!CROWD_WHOLE) chairs.layers.set(NEARBY); chairs.frustumCulled = false; chairs.count = 0; this.group.add(chairs); }
    this.size += n;
    // whoever has a flag holds it up
    const held: number[][] = [], brought = doc.flags;
    if (brought) for (const c of cells) for (let i = 0; i < c.n; i++) { const o = i * WHO, w = c.who, k = Math.floor(w[o] * 13 + w[o + 2] * 7919); if (hash(k, 21) < brought[0]) held.push([w[o], w[o + 1] - (sits(w[o + 5]) ? 0.35 : 0), w[o + 2], hash(k, 22) * 0.7 + 0.4, Math.floor(hash(k, 23) * brought[1].length), hash(k, 24)]); }
    const waved = held.length ? flags(held, brought![1], this.clock, this.eye, this.sunAt, this.sunlight) : null;
    if (waved) this.group.add(waved);
    this.all.push({ doc, area, cells, chairs, seats: new Float32Array(sat), places: new Float32Array(sat.length * 4), fence, flags: waved, share: 0, loose: hours });
    for (const w of this.strolls) if (!w.held && w.doc === doc) w.held = this.all[this.all.length - 1];
  }

  /** It rains so hard now. Umbrellas go up one after another, each when whoever has it has had enough of getting wet; what else they were at has to wait. */
  rain(): void {
    const hard = this.people.rain.value as number;
    if (this.worn !== this.people.worn) {
      this.worn = this.people.worn;
      this.stale = true;
      for (const f of this.faces) { f.full = /handbag|shopping|umbrella|tote/.test(this.people.has(f.row)); if (f.wet >= 0) f.brolly = this.people.holds(f.wet); }
    }
    if (hard === this.hard) return;
    if (!this.hard !== !hard) for (const p of [this.far, this.last]) p.geo.setDrawRange(0, hard ? Infinity : p.dry);
    this.hard = hard;
    if (hard && this.faces.length && this.faces[0].wet < 0) for (const f of this.faces) {
      const up: PersonAt = { ...f.as[0], free: undefined };
      f.wet = this.people.keep(up, true);
      f.brolly = this.people.holds(f.wet); f.under = [up, { ...up, act: 'sitBrolly' }];
    }
    this.stale = true;
  }
  /** Whether a face is under an umbrella by now. */
  private wet(f: number): boolean { const q = this.faces[f]; return q.brolly && this.hard > q.opens; }

  /** how many of those who only stand about are out in weather like this, beside the day the world was made for */
  usual = 1;
  /** Move the clock: they come before it begins and are gone soon after it ends. */
  hour(h: number): void {
    this.here = 0;
    this.stale = true;
    for (const q of this.all) {
      // nobody only stands about where all the rest have come for something
      if (q.loose) { q.share = this.all.some((o) => !o.loose && o.share > 0.04 && o.doc.n > 5000 && o.area.x0 < q.area.x1 && o.area.x1 > q.area.x0 && o.area.z0 < q.area.z1 && o.area.z1 > q.area.z0) ? 0 : Math.min(1, byHour(q.loose, h) * this.usual); for (const c of q.cells) this.here += this.count(c, q.share); continue; }
      const { from, to } = q.doc, t = h < from - 12 ? h + 24 : h, s = Math.min(1, Math.max(0, Math.min((t - from + COMING) / (COMING * 0.85), (to + GOING - t) / GOING)));
      q.share = s * s * (3 - 2 * s);
      if (q.fence) q.fence.visible = t > from - 5 && t < to + 3;
      if (q.chairs) q.chairs.visible = t > from - 5 && t < to + 3;
      if (q.flags) q.flags.visible = q.share > 0.6;
      for (const c of q.cells) this.here += this.count(c, q.share);
    }
  }
  /** How many of a square's people are here when such a share of them is. */
  private count(c: Cell, share: number): number {
    let lo = 0, hi = c.n;
    while (lo < hi) { const m = (lo + hi) >> 1; if (c.who[m * WHO + 6] < share) lo = m + 1; else hi = m; }
    return lo;
  }
  /** Whether a spot is in the thick of it, where nobody strolls. */
  holds(x: number, z: number): boolean { return this.all.some((q) => !q.loose && q.share > 0.04 && (q.area.has(x, z) || !!q.shut?.(x, z))); }

  /** Work out the far shapes of a square's people, as they stand by now. */
  private pose(c: Cell, time: number): void {
    c.a ??= new Float32Array(c.n * 4); c.b ??= new Float32Array(c.n * 4); c.c ??= new Float32Array(c.n * 4);
    for (let i = 0; i < c.n; i++) {
      const o = i * WHO, w = c.who, f = this.faces[w[o + 4]], p = this.wet(w[o + 4]) ? f.under![sits(w[o + 5]) ? 1 : 0] : f.as[w[o + 5]];
      p.x = w[o]; p.y = w[o + 1]; p.z = w[o + 2]; p.yaw = w[o + 3]; p.glance = looks(w[o + 5], w[o + 6]); p.thick = w[o + 7];
      this.people.write(c.a, c.b, c.c, i, p, time + w[o + 6] * 40);
    }
    c.t = time;
  }

  /** One of a square's people under their umbrella. */
  private raised(c: Cell, i: number): PersonAt {
    const o = i * WHO, w = c.who;
    return ((c.under ??= [])[i] ??= { ...this.faces[w[o + 4]].under![sits(w[o + 5]) ? 1 : 0], x: w[o], y: w[o + 1], z: w[o + 2], yaw: w[o + 3], thick: w[o + 7] });
  }

  /** Choose who throws a shadow into which of the sun's maps; whoever is in `close` has one of their own there (people.ts). */
  private shade(camera: THREE.PerspectiveCamera, close: Map<Cell, Set<number>>): void {
    const { maps, casts, stood } = this, n = casts.map(() => 0), way = camera.getWorldDirection(new THREE.Vector3());
    const again = !maps || stood.shape !== maps.shape || stood.at.distanceTo(camera.position) > 6 || stood.way.dot(way) < 0.985;
    if (again) { stood.at.copy(camera.position); stood.way.copy(way); stood.shape = maps?.shape ?? 0; this.settled++; }
    for (const q of this.all) if (q.share > 0) for (const c of q.cells) {
      // whoever is in the third list stays there until the next time, so it takes in what the eye may yet come to see
      const live = maps ? maps.stands(c.x, c.y, c.z, 2, CELL * 0.75) & 3 : 0, on = live | (again && (!maps || maps.touches(c.x, c.y + 1, c.z, CELL * 0.75 + 1, 7, 0.2) & 4) ? 4 : 0);
      if (!on) continue;
      if (!c.ta) {
        c.ta = new Float32Array(c.n * 4); c.tb = new Float32Array(c.n * 4);
        for (let i = 0; i < c.n; i++) { const o = i * WHO, w = c.who; c.ta.set([w[o], w[o + 1], w[o + 2], w[o + 3]], i * 4); c.tb!.set([0, sits(w[o + 5]) ? 1 : 0, 0.97 + (((w[o + 6] * 91.7) % 1) - 0.5) * 0.12, 0], i * 4); }
      }
      const here = this.count(c, q.share), skip = close.get(c);
      casts.forEach((p, k) => {
        if (!(on & (maps ? 1 << k : 4))) return;
        const [A, B] = p.at.map((q) => q.array as Float32Array);
        if (skip && k < 2) { for (let i = 0; i < here && n[k] < p.most; i++) if (!skip.has(i)) { const t = n[k]++ * 4; for (let j = 0; j < 4; j++) { A[t + j] = c.ta![i * 4 + j]; B[t + j] = c.tb![i * 4 + j]; } } return; }
        const m = Math.min(here, p.most - n[k]);
        A.set(c.ta!.subarray(0, m * 4), n[k] * 4); B.set(c.tb!.subarray(0, m * 4), n[k] * 4);
        n[k] += m;
      });
    }
    casts.forEach((p, k) => { if (k < 2 && maps ? true : again) fill(p, n[k]); });
  }

  /** Choose how each is drawn. The nearest are added to `out`, to be drawn like everybody else. */
  show(camera: THREE.PerspectiveCamera, time: number, out: PersonAt[]): void {
    const { mid, far, last, frustum, ball } = this, e = camera.position, zoom = Math.max(0.4, Math.min(4, Math.tan((25 * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360)));
    this.clock.value = time;
    this.eye.value.copy(e);
    if (this.sun) { this.sunAt.value.copy(this.sun.position).normalize(); this.sunlight.value.set(this.sun.color.r, this.sun.color.g, this.sun.color.b).multiplyScalar(this.sun.intensity); }
    const near: { d: number; c: Cell; i: number }[] = [], seen: { q: Held; c: Cell; d: number }[] = [];
    frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    const moved = this.stale || !this.m.equals(this.was);
    this.was.copy(this.m);
    for (const q of this.all) if (q.share > 0) for (const c of q.cells) {
      const d = Math.max(0, Math.hypot(c.x - e.x, c.y + 0.9 - e.y, c.z - e.z) - CELL * 0.7);
      ball.center.set(c.x, c.y + 0.9, c.z); ball.radius = CELL * 0.75 + 0.8;
      // those behind one's back still throw their shadows in
      if (!frustum.intersectsSphere(ball) && d > 12) continue;
      seen.push({ q, c, d: q.front ? d / 1.9 : d });
      if (d < NEAR * zoom) for (let i = 0, n = this.count(c, q.share); i < n; i++) { const o = i * WHO, r = Math.hypot(c.who[o] - e.x, c.who[o + 1] + 0.9 - e.y, c.who[o + 2] - e.z); ball.center.set(c.who[o], c.who[o + 1] + 0.9, c.who[o + 2]); ball.radius = 1.2; if (r < NEAR * zoom && (r < 5 || frustum.intersectsSphere(ball))) near.push({ d: r, c, i }); }
    }
    this.stroll(e, 110 * zoom, time, out);
    near.sort((p, q) => p.d - q.d);
    near.length = Math.min(near.length, NEARS);
    const close = new Map<Cell, Set<number>>();
    for (const { c, i } of near) {
      const l = (c.people ??= Array.from({ length: c.n }, (_, i): PersonAt => { const o = i * WHO, w = c.who, p = this.faces[w[o + 4]].as[w[o + 5]]; return { ...p, x: w[o], y: w[o + 1], z: w[o + 2], yaw: w[o + 3], glance: looks(w[o + 5], w[o + 6]), thick: w[o + 7] }; }));
      const p = this.wet(c.who[i * WHO + 4]) ? this.raised(c, i) : l[i];
      p.x = c.who[i * WHO]; p.y = c.who[i * WHO + 1]; p.z = c.who[i * WHO + 2]; // (they may have made room for the eye, street.ts)
      out.push(p);
      (close.get(c) ?? close.set(c, new Set()).get(c)!).add(i);
    }
    // the rest stay as they are for as long as nothing has moved; now and then they shift their weight
    if (!moved && ++this.frame % 9) return;
    this.stale = false;
    this.leaflets?.show(near.map(({ d, c, i }) => ({ d, p: c.people![i] })), time);
    seen.sort((p, q) => p.d - q.d);
    let m = 0, chairs = 0;
    const n2 = [0, 0], into = [far, last].map((q) => q.at.map((q) => q.array as Float32Array));
    for (const { q, c, d } of seen) {
      const n = this.count(c, q.share), skip = close.get(c);
      if ((d < MID * zoom && m + n <= MIDS) || (d < LAST * zoom && m + n <= FEW)) {
        if (!c.a || Math.abs(time - c.t) > 1.2 + hash(c.x, c.z) * 1.5) this.pose(c, time);
        if (skip) { for (let i = 0; i < n; i++) if (!skip.has(i)) { const o = i * 4, t = m++ * 4; for (let k = 0; k < 4; k++) { mid.a[t + k] = c.a![o + k]; mid.b[t + k] = c.b![o + k]; mid.c[t + k] = c.c![o + k]; } } }
        else { mid.a.set(c.a!.subarray(0, n * 4), m * 4); mid.b.set(c.b!.subarray(0, n * 4), m * 4); mid.c.set(c.c!.subarray(0, n * 4), m * 4); m += n; }
      } else {
        const k = d < LAST * zoom && n2[0] + n <= FARS ? 0 : 1, [A, B] = into[k];
        for (let i = 0; i < n && n2[k] < (k ? LASTS : FARS); i++) {
          const o = i * WHO, w = c.who, t = n2[k]++ * 4;
          const f = this.faces[w[o + 4]], down = sits(w[o + 5]), wet = this.hard > 0 && this.wet(w[o + 4]);
          A[t] = w[o]; A[t + 1] = w[o + 1]; A[t + 2] = w[o + 2]; A[t + 3] = w[o + 3];
          B[t] = wet ? f.wet : f.row; B[t + 1] = down ? 1 : 0; B[t + 2] = 0.97 + (((w[o + 6] * 91.7) % 1) - 0.5) * 0.12; B[t + 3] = w[o + 7];
        }
      }
    }
    for (let i = 0, [A, B] = into[0]; i < this.drift.length && n2[0] < FARS; i += 5) { const t = n2[0]++ * 4; for (let k = 0; k < 4; k++) A[t + k] = this.drift[i + k]; B[t] = this.drift[i + 4]; B[t + 1] = 0; B[t + 2] = 0.97; B[t + 3] = 1; }
    mid.draw(m);
    fill(far, n2[0]);
    fill(last, n2[1]);
    if (!CROWD_WHOLE) this.shade(camera, close);
    for (const q of this.all) if (q.chairs?.visible) {
      const S = q.seats, P = q.places, reach = CHAIR_REACH * zoom * (q.front ? 2.2 : 1), to = q.chairs.instanceMatrix, most = to.count, rings = new Uint32Array(64), here: number[] = [];
      if (!P[15]) { const turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), m = new THREE.Matrix4(); for (let i = 0; i < S.length; i += 4) m.compose(v.set(S[i], S[i + 1], S[i + 2]), turn.setFromAxisAngle(up, S[i + 3]), one).toArray(P, i * 4); }
      ball.radius = 0.9;
      for (let i = 0; i < S.length; i += 4) {
        const r = Math.hypot(S[i] - e.x, S[i + 2] - e.z);
        if (r >= reach || (r > 12 && !frustum.intersectsSphere((ball.center.set(S[i], S[i + 1] + 0.5, S[i + 2]), ball)))) continue;
        here.push(i); rings[Math.floor((r / reach) * 64)]++;
      }
      // the nearest first: nobody close by may sit on nothing
      let last = 0;
      for (let n = 0; last < 64 && (n += rings[last]) <= most; last++);
      chairs = 0;
      for (const i of here) if (Math.hypot(S[i] - e.x, S[i + 2] - e.z) < (last / 64) * reach) (to.array as Float32Array).set(P.subarray(i * 4, i * 4 + 16), chairs++ * 16);
      q.chairs.count = chairs;
      to.clearUpdateRanges(); to.addUpdateRange(0, chairs * 16);
      q.chairs.instanceMatrix.needsUpdate = true;
    }
  }
}
