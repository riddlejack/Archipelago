// The finished vehicles in public/vehicles/, made by library/make/vehicles.py: what there is, and each unpacked as it is asked for.
//
// A design has four levels. Every point of it says what it is made of (MAT) and how much of the sky it sees, so all vehicles
// share one shader and none has a picture of its own. Only the left half of a body is kept.
import * as THREE from 'three/webgpu';
import { between } from './breath';
import { packed } from './load';
import { BOARDS } from './vehicle-names';
import { bytes, json } from './ask';
import { ordered } from './order';

/** What a surface can be; the list in library/make/vehicles_mats.py, in its order. */
export const MATS = ('paint paint2 gloss plastic rubber chrome alloy gap trim liner seat glass tinted lens reflector beam drl tail tail_lit amber reverse '
  + 'under disc skin cloth sign mirror steel plate_f plate_r white dash hair box screen seam cloth2 cloth3 canvas').split(' ');
export const MAT = Object.fromEntries(MATS.map((m, i) => [m, i])) as Record<string, number>;
const CLEAR = new Set([MAT.glass, MAT.tinted, MAT.lens]);

export interface Design {
  kind: string; /** when it was new */ year: number; /** and when the last of them was, if it was made for long */ till?: number; /** the countries it is made for, if not all */ where?: string; /** how common beside others of its kind and age */ share: number; /** its second colour, where a livery names none */ second?: string;
  zf: number; zr: number; half: number; high: number; floor: number;
  axles: number[]; wheelR: number; wheelW: number; wheelX: number; wheels: string[];
  /** x, y, z of a lamp on the left */
  head: number[]; tail: number[];
  /** height, place along the car and lean of the number plates */
  plates: (number[] | null)[];
  /** the driver's hip; where a roof sign stands [z, y] */
  seat: number[]; roof: number[] | null;
  /** height, place, width and height of the lit number a bus shows ahead */ route?: number[]; /** and behind, with how far off the middle */ routeBack?: number[]; /** one wheel ahead and two behind */ three?: boolean; /** where each of its wheels stands, if not in pairs: x of its outer face, and z */ rolls?: number[][]; /** fleets of cabs were bought of it */ cab?: boolean;
}
interface Block { lod: 0 | 1 | 2 | 3; half: boolean; verts: number; tris: number; pos: number; nor: number; mat: number; idx: number; wide: boolean }

/** Points of one level: place, normal and light, material and place on a picture; and the triangles, see-through ones apart. */
export interface Mould { at: Float32Array; nor: Int16Array; part: Uint8Array; solid: number[]; clear: number[] }
export interface Model { name: string; info: Design; levels: [far: Mould, middle: Mould, near: Mould, speck: Mould] }

/** Its wheels: x of the outer face, z, which side that faces, and which axle's it is. */
export function wheels(d: Design, other = false): [x: number, z: number, out: 1 | -1, axle: number][] {
  if (d.rolls) return d.rolls.map(([x, z]) => { const s = other ? -1 : 1, X = x * s; return [X, z, X > 0 ? 1 : -1, z === d.axles[0] ? 0 : 1]; });
  return d.axles.flatMap((z, i): ReturnType<typeof wheels> => (d.three && !i ? [[d.wheelW / 2, z, 1, 0]] : [[d.wheelX, z, 1, i], [-d.wheelX, z, -1, i]]));
}

const mould = (n: number): Mould => ({ at: new Float32Array(n * 3), nor: new Int16Array(n * 4), part: new Uint8Array(n * 4), solid: [], clear: [] });

export class Kit {
  private readonly got = new Map<string, Promise<Model>>();
  private constructor(readonly index: Record<string, Design & { wheel?: boolean }>, private readonly base: string) {}

  static async open(base = 'vehicles/'): Promise<Kit> {
    return new Kit(await json(packed[`${base}index.json`] ?? `${base}index.json`), base);
  }

  /** `other` puts what a car has one of on the other side: it is driven on the left. */
  get(name: string, other = false, easy = false): Promise<Model> {
    let m = this.got.get(name);
    if (!m) this.got.set(name, (m = this.read(name, other, easy)));
    return m;
  }

  /** `easy`: nobody waits for it yet, so a frame goes by after each of its shapes */
  private async read(name: string, other: boolean, easy: boolean): Promise<Model> {
    let b = await bytes(packed[`${this.base}${name}.bin`] ?? `${this.base}${name}.bin`);
    // some servers unpack it on the way
    if (new Uint8Array(b, 0, 2)[0] === 0x1f && new Uint8Array(b, 0, 2)[1] === 0x8b) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const n = new DataView(b).getUint32(0, true), info = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) as Design & { blocks: Block[]; unit: number };
    const levels: Mould[] = [];
    for (const lod of [0, 1, 2, 3]) {
      const own = info.blocks.filter((k) => k.lod === lod), out = mould(own.reduce((s, k) => s + k.verts * (k.half ? 2 : 1), 0));
      let v = 0;
      for (const k of own) for (const side of k.half ? [1, -1] : [other ? -1 : 1]) { this.lay(b, 4 + n, k, info.unit, side, out, v); v += k.verts; }
      levels.push(out);
      if (easy) await between(function* () { yield; }());
    }
    const board = Object.keys(BOARDS).indexOf(name) + 1; // it may bear a firm's name: which of the places for one is told in the last number of its paint
    const front = Object.keys(BOARDS).indexOf(`${name}/front`) + 1;
    if (board) for (const m of levels) for (let i = 0; i < m.part.length; i += 4) if (m.part[i] === MAT.paint || m.part[i] === MAT.box || m.part[i] === MAT.white) m.part[i + 3] = front && m.nor[i + 2] > 16000 ? front : board;
    return { name, info, levels: levels as Model['levels'] };
  }

  private lay(b: ArrayBuffer, o: number, k: Block, unit: number, side: number, out: Mould, v: number): void {
    const n = k.verts, P = new Int16Array(b, o + k.pos, n * 3), O = new Int16Array(b, o + k.nor, n * 2), M = new Uint8Array(b, o + k.mat, n * 2), I = k.wide ? new Int32Array(b, o + k.idx, k.tris * 3) : new Int16Array(b, o + k.idx, k.tris * 3);
    for (let i = 0, x = 0, y = 0, z = 0, s = 0, t = 0; i < n; i++) {
      x += P[i]; y += P[n + i]; z += P[2 * n + i]; s += O[i]; t += O[n + i];
      const j = v + i, u = s / 2047, w = t / 2047, q = 1 - Math.abs(u) - Math.abs(w), f = Math.max(-q, 0), a = u - (u >= 0 ? f : -f), c = w - (w >= 0 ? f : -f), l = Math.hypot(a, c, q) || 1;
      out.at[j * 3] = (x / unit) * side; out.at[j * 3 + 1] = y / unit; out.at[j * 3 + 2] = z / unit;
      out.nor[j * 4] = (a / l) * side * 32767; out.nor[j * 4 + 1] = (c / l) * 32767; out.nor[j * 4 + 2] = (q / l) * 32767; out.nor[j * 4 + 3] = M[n + i] * 128;
      out.part[j * 4] = M[i];
    }
    for (let i = 0, a = 0; i < k.tris; i++) {
      const p = (a += I[i * 3]), q = (a += I[i * 3 + 1]), r = (a += I[i * 3 + 2]), to = CLEAR.has(M[p]) ? out.clear : out.solid;
      if (side > 0) to.push(v + p, v + q, v + r); else to.push(v + p, v + r, v + q);
    }
  }
}

// ------------------------------------------------------------------------------------------------ what the page adds to them

/** A three.js shape as part of a mould: `uv` keeps its own, for a picture, and `second` takes the next one along. */
export function add(m: Mould, g: THREE.BufferGeometry, mat: number, ao = 0.7, uv = false, second = false): Mould {
  const P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv?.array, n0 = m.at.length / 3, n = P.length / 3, out = mould(n0 + n), { at, nor, part } = out;
  at.set(m.at); nor.set(m.nor); part.set(m.part); out.solid = m.solid; out.clear = m.clear;
  at.set(P, n0 * 3);
  for (let i = 0, a = n0 * 4; i < n; i++, a += 4) {
    nor[a] = N[i * 3] * 32767; nor[a + 1] = N[i * 3 + 1] * 32767; nor[a + 2] = N[i * 3 + 2] * 32767; nor[a + 3] = ao * 32767;
    part[a] = mat; part[a + 1] = uv ? U[i * 2] * 255 : 0; part[a + 2] = uv ? U[i * 2 + 1] * 255 : 0; part[a + 3] = second ? 255 : 0;
  }
  const I = g.index;
  for (let i = 0; i < (I ? I.count : n); i++) out.solid.push(n0 + (I ? I.getX(i) : i));
  return out;
}

/** Two meshes' geometry over the same points: what is solid, and what one sees through. */
export function geometries(m: Mould): [THREE.BufferGeometry, THREE.BufferGeometry | null] {
  const at = new THREE.BufferAttribute(m.at, 3), nor = new THREE.BufferAttribute(m.nor, 4, true), part = new THREE.BufferAttribute(m.part, 4, true);
  const make = (list: number[], solid = false) => {
    const n = m.at.length / 3, ix = n > 65535 ? new Uint32Array(list) : new Uint16Array(list);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', at); g.setAttribute('nor', nor); g.setAttribute('part', part);
    g.setIndex(new THREE.BufferAttribute(solid ? ordered(ix, n) : ix, 1));
    return g;
  };
  return [make(m.solid, true), m.clear.length ? make(m.clear) : null];
}
