// Vineyards from a stone's throw to a mile off. What one sees of them there is their rows: green lines a few steps apart, bright on the sunny side and dark on the other, turning at every parcel, with
// pale tracks between. As paint they went under in the ground's coarse picture and a hill of vines was a smooth green; as plants they would be a hundred thousand. So each row is one low wall that
// follows the ground, a few faces to every dozen metres. Near whoever looks it sinks away, where plants.ts sets the vines themselves (plant-trellis.ts).
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, float, length, max, mix, normalize, positionGeometry, positionWorld, sign, smoothstep, texture, transformNormalToView, varying, vec2, vec3 } from './nodes';
import { solid } from './casters';
import { LeafLight, through } from './leaf-light';
import type { PlantsDoc } from './load';
import { noiseTexture } from './noise';
import { GRASS, SCRUB, SOIL } from './plant-ground';
import { VINEWALL, strip } from './plant-sheet';
import type { Sky } from './sky';

const FIELD = 8;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type Vines = NonNullable<PlantsDoc['vines']>;
interface Land { classAt(x: number, z: number): number; height(x: number, z: number): number }

/** metres: from here on the rows stand, wholly from there on; how far out each row is there, and beyond that every other one, twice as broad; and the last */
export const FROM = 44, WHOLE = 62, EACH = 700, LAST = 1700;
const CELL = 8, TILE = 480, MOST = 62_000;

/** Which squares of CELL metres round the middle the map's own vineyards cover. */
function covered(all: Vines['parcels'], side: number): Uint8Array {
  const n = Math.ceil((2 * side) / CELL), on = new Uint8Array(n * n);
  for (const { p, wild } of all) if (!wild) for (let j = 0; j < n; j++) for (const [a, b] of spans(p, 1, 0, (j + 0.5) * CELL - side)) for (let i = Math.max(0, Math.floor((a + side) / CELL)); i < Math.min(n, Math.ceil((b + side) / CELL)); i++) on[j * n + i] = 1;
  return on;
}
/** Where a line lies inside a parcel: from and to along `(a, b)`, `d` metres to its side. */
export function spans(p: ArrayLike<number>[], a: number, b: number, d: number): [number, number][] {
  const at: number[] = [];
  for (const q of p) for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) {
    const v0 = q[j + 1] * a - q[j] * b - d, v1 = q[i + 1] * a - q[i] * b - d;
    if (v0 < 0 === v1 < 0) continue;
    const u0 = q[j] * a + q[j + 1] * b, u1 = q[i] * a + q[i + 1] * b;
    at.push(u0 + ((u1 - u0) * v0) / (v0 - v1));
  }
  at.sort((x, y) => x - y);
  return Array.from({ length: at.length >> 1 }, (_, i) => [at[2 * i], at[2 * i + 1]]);
}

/** One tile's rows: four corners to every step along a row, foot and top of each side. */
class Tile {
  p: number[] = []; way: number[] = []; own: number[] = []; idx: number[] = []; steps = 0;
  open = false;
  /** a row's end, closed: one looked into the dark between its sides */
  private cap(k: number): void { this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  end(): void { if (this.open) this.cap(this.p.length / 3 - 4); this.open = false; }
  station(x: number, y: number, z: number, a: number, b: number, half: number, foot: number, top: number, tone: number, on: boolean, near: boolean): void {
    const k = this.p.length / 3;
    for (const [s, up] of [[-1, 0], [-1, 1], [1, 1], [1, 0]]) {
      const w = s * half * (up ? 0.8 : 1), h = up ? top : foot;
      this.p.push(x - b * w, y + h, z + a * w);
      this.way.push(-b * s * 100, up ? 90 : 25, a * s * 100, 0);
      this.own.push(Math.min(255, h * 80), Math.min(255, tone * 120), up ? 255 : 70, near ? 255 : 0);
    }
    if (on) { if (!this.open) this.cap(k - 4); this.open = true; for (let i = 0; i < 3; i++) this.idx.push(k - 4 + i, k + i, k + i + 1, k - 4 + i, k + i + 1, k - 3 + i); this.steps++; }
  }
}

/** the leaves of a wall of vines, a pace and a quarter of them each way (as near by, plant-trellis.ts) */
const PACE = 1.25;
function leaves(): THREE.Texture {
  const t = new THREE.CanvasTexture(strip(VINEWALL) as unknown as HTMLCanvasElement);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.colorSpace = THREE.NoColorSpace;
  return t;
}

function look(leaf: readonly number[], bare: boolean, sky: Sky): THREE.MeshStandardNodeMaterial {
  const pic = bare ? null : leaves(), m = solid(new THREE.MeshStandardNodeMaterial({ metalness: 0, side: THREE.DoubleSide })), own = varying(attribute('own', 'vec4')) as N, way = varying(attribute('way', 'vec4')) as N;
  m.positionNode = Fn(() => {
    const at = (positionGeometry as N).toVar(), there = smoothstep(FROM, WHOLE, length(at.sub(cameraPosition))), foot = (attribute('own', 'vec4') as N).x.mul(255 / 80);
    return vec3(at.x, at.y.sub(foot.add(0.6).mul(there.oneMinus()).mul((attribute('own', 'vec4') as N).w)), at.z);
  })();
  // where on that picture: along the row, and up its side or across its top
  const seen = Fn(() => {
    const p = positionWorld as N, n = way.xz.div(max(length(way.xz), 0.02)).toVar(), s = n.mul(sign(n.x.add(n.y.mul(0.001)))).toVar();
    return texture(pic!, vec2(p.x.mul(s.y).sub(p.z.mul(s.x)), own.x.mul(255 / 80).add(p.x.mul(s.x)).add(p.z.mul(s.y))).div(PACE)).bias(-0.5);
  });
  m.colorNode = Fn(() => {
    const p = positionWorld as N, n1 = texture(noiseTexture(), p.xz.add(p.y.mul(0.7)).div(7.3)) as N, n2 = texture(noiseTexture(), p.xz.div(47)) as N;
    // (leaves in clumps, as long as they are more than a dot or two)
    const away = length(positionWorld.sub(cameraPosition)), fine = texture(noiseTexture(), p.xz.div(13).add(p.y.mul(vec2(0.031, 0.093)))) as N, near = smoothstep(90, 330, away).oneMinus();
    // (deep under its leaves a row is dark; its top is this year's shoots)
    const c = vec3(leaf[0], leaf[1], leaf[2]).mul(own.y.mul(255 / 120)).mul(mix(float(0.27), float(0.98), own.z)).mul(n1.g.sub(0.5).mul(0.9).add(1)).mul((pic ? mix(float(1), (seen() as N).r.mul(255 / 112), smoothstep(260, 90, away)).mul(fine.b.sub(0.5).mul(near).mul(1.2).add(1)).mul(mix(float(0.72), float(1), smoothstep(60, 260, away))) : fine.b.sub(0.5).mul(near).mul(2.6).add(1).max(0.2))).mul(n2.g.sub(0.5).mul(0.35).add(1));
    return mix(c, c.mul(vec3(1.35, 1.08, 0.9)), smoothstep(0.5, 0.75, n2.r).mul(0.6));
  })();
  // its top is no edge: shoots stand out of it by a hand's breadth here and there
  m.maskNode = Fn(() => { const p = positionWorld as N, by = length(p.sub(cameraPosition));
    if (pic) return own.z.lessThan(mix((seen() as N).r.mul(1.1).add(0.52), float(1.2), smoothstep(90, 200, by))).or(own.z.lessThan(0.8));
    return own.z.lessThan((texture(noiseTexture(), p.xz.div(9.1)) as N).b.mul(0.8).add(0.55).add(smoothstep(200, 400, by))); })();
  m.normalNode = transformNormalToView(normalize(way.xyz)) as N;
  m.roughnessNode = float(0.82);
  // (its leaves hang every way: a wall that shone as a whole was a paler, bluer green than the vines before it)
  if (!bare) m.setupLightingModel = () => new LeafLight(sky, through(vec3(leaf[0], leaf[1], leaf[2])).mul(own.z.mul(0.34)), 0.2) as never;
  return m;
}

/** The rows of all parcels about the middle, by tiles. `land`: what the ground is and how high; `near`: half the square in which plants.ts sets vines. */
export async function vineRows(doc: Vines, leaf: readonly number[], tall: number, bare: boolean, land: Land, near: number, sky: Sky, breath: () => Promise<unknown>): Promise<THREE.Group> {
  const group = new THREE.Group(), tiles = new Map<string, Tile>(), all = doc.parcels, side = LAST + 100, n = Math.ceil((2 * side) / CELL), mapped = covered(all, side), foot = bare ? 0.35 : tall * 0.33;
  let steps = 0, last = performance.now();
  group.name = 'vine rows';
  for (const { p, way: [a, b], tone, wild } of [...all].sort((u, v) => Math.hypot(u.p[0][0], u.p[0][1]) - Math.hypot(v.p[0][0], v.p[0][1]))) {
    if (steps > MOST) break;
    let d0 = 1e9, d1 = -1e9, x = 0, z = 0;
    const r = p[0], m = r.length / 2;
    for (let i = 0; i < r.length; i += 2) { const d = r[i + 1] * a - r[i] * b; d0 = Math.min(d0, d); d1 = Math.max(d1, d); x += r[i] / m; z += r[i + 1] / m; }
    const off = Math.hypot(x, z);
    if (off > LAST) continue;
    const far = off > EACH ? 2 : 1, apart = doc.apart * far, half = (bare ? 0.10 : 0.27) * (far > 1 ? 1.7 : 1), step = far > 1 ? 22 : 11, key = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`, tile = tiles.get(key) ?? new Tile();
    tiles.set(key, tile);
    const stands = (u: number, v: number): boolean => {
      if (wild && mapped[Math.floor((v + side) / CELL) * n + Math.floor((u + side) / CELL)]) return false;
      const c = land.classAt(u, v);
      return c === SOIL || (!wild && (c === GRASS || c === SCRUB || c === FIELD)); // (the satellite takes a vineyard with grass between its rows for a meadow; the map knows)
    };
    for (let v = Math.ceil((d0 + doc.edge) / apart); v * apart < d1 - doc.edge; v++) for (const [from, to] of spans(p, a, b, v * apart)) {
      const long = to - from - 2 * doc.edge, k = Math.max(1, Math.round(long / step));
      if (long < 4) continue;
      let was = false;
      for (let i = 0; i <= k; i++) {
        const u = from + doc.edge + (long * i) / k, X = u * a - v * apart * b, Z = u * b + v * apart * a, on = stands(X, Z), mid = (long / k) / 2;
        if (was && !stands(X - a * mid, Z - b * mid)) was = false; // (a bank or a lane between two steps)
        if (!on || !was) tile.end();
        if (on) { tile.station(X, land.height(X, Z), Z, a, b, half, foot, tall, tone, was, Math.max(Math.abs(X), Math.abs(Z)) < near); if (was) steps++; }
        was = on;
      }
      tile.end();
    }
    if (performance.now() - last > 8) { await breath(); last = performance.now(); }
  }
  const mat = look(leaf, bare, sky);
  for (const t of tiles.values()) {
    if (!t.steps) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(t.p), 3));
    g.setAttribute('way', new THREE.BufferAttribute(new Int8Array(t.way), 4, true));
    g.setAttribute('own', new THREE.BufferAttribute(new Uint8Array(t.own), 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(t.idx), 1));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
