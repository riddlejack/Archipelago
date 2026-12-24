// The town past the near mile: blocks with a roof, each in the place, the size and the direction of a real house (draft/afield.ts says where
// they come from). Sixteen numbers and one draw for a square kilometre of them; nearer than this the houses are facade.ts's.
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraViewMatrix, floor, float, fract, fwidth, mix, normalize, positionGeometry, select, sin, smoothstep, step, vec2, vec3, vec4, varying } from './nodes';
import { solid } from './casters';
import { indoors } from './lamplight';
import type { Source } from './load';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const EACH = 16, CELL = 1024;

/** The foot, the eaves and the ridge are 0, 1 and 2 up; along the ridge is x. A wall says 0 and the roof 1 in `uv`. */
function house(): THREE.BufferGeometry {
  const p: number[] = [], n: number[] = [], k: number[] = [], ix: number[] = [];
  const face = (roof: number, nx: number, nz: number, ...c: number[][]): void => {
    const o = p.length / 3;
    for (const v of c) { p.push(...v); n.push(nx, 0, nz); k.push(roof, 0); }
    ix.push(o, o + 1, o + 2);
    if (c.length > 3) ix.push(o, o + 2, o + 3);
  };
  face(0, 0, 1, [-1, 0, 1], [1, 0, 1], [1, 1, 1], [-1, 1, 1]);
  face(0, 0, -1, [1, 0, -1], [-1, 0, -1], [-1, 1, -1], [1, 1, -1]);
  face(0, 1, 0, [1, 0, 1], [1, 0, -1], [1, 1, -1], [1, 1, 1]);
  face(0, -1, 0, [-1, 0, -1], [-1, 0, 1], [-1, 1, 1], [-1, 1, -1]);
  face(0, 1, 0, [1, 1, 1], [1, 1, -1], [1, 2, 0]);
  face(0, -1, 0, [-1, 1, -1], [-1, 1, 1], [-1, 2, 0]);
  face(1, 0, 1, [-1, 1, 1], [1, 1, 1], [1, 2, 0], [-1, 2, 0]);
  face(1, 0, -1, [1, 1, -1], [-1, 1, -1], [-1, 2, 0], [1, 2, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(k, 2)); g.setIndex(ix);
  return g;
}

function material(): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0 });
  solid(m);
  const at = attribute('at', 'vec4') as N, size = attribute('size', 'vec4') as N, wall = attribute('wall', 'vec4') as N, top = attribute('top', 'vec4') as N; // x ground z own; half length, half depth, eaves, ridge; colours, and the way it lies
  const p = positionGeometry as N, n = attribute('normal', 'vec3') as N, roof = attribute('uv', 'vec2').x as N;
  const U = vec3(wall.w, 0, top.w) as N, V = vec3(top.w.negate(), 0, wall.w) as N;
  const up = select(p.y.lessThan(0.5), float(-1.5), select(p.y.lessThan(1.5), size.z, size.z.add(size.w))) as N;
  m.positionNode = at.xyz.add(U.mul(p.x.mul(size.x))).add(V.mul(p.z.mul(size.y))).add(vec3(0, up, 0));
  const slope = normalize(V.mul(n.z.mul(size.w)).add(vec3(0, size.y, 0))) as N;
  m.normalNode = normalize(cameraViewMatrix.mul(vec4(varying(select(roof.greaterThan(0.5), slope, U.mul(n.x).add(V.mul(n.z)))), 0)).xyz);

  // windows by the bay and the floor while they can be told apart, and after that the share of the wall they take
  const run = varying(select(abs(n.x).greaterThan(0.5), p.z.mul(size.y), p.x.mul(size.x))) as N, high = varying(up) as N, on = varying(roof) as N, own = varying(at.w) as N, c = vec2(run.div(3.1), high.sub(0.6).div(3.3)) as N;
  const f = fract(c).sub(0.5) as N, seen = smoothstep(0.75, 0.3, fwidth(c.x).max(fwidth(c.y))) as N, pane = step(abs(f.x), 0.2).mul(step(abs(f.y), 0.27)).mul(step(1.5, varying(size.z.sub(up)))) as N, glass = mix(float(0.21), pane, seen).mul(on.oneMinus()).mul(step(2.2, varying(size.z))).mul(step(0, at.w)) as N; // (what is lower than a storey is a bridge)
  const foot = mix(float(0.55), float(1), smoothstep(-1, 9, high)) as N; // (little of the sky reaches down into a street)
  m.colorNode = mix(mix(varying(wall.xyz).mul(foot), vec3(0.035, 0.04, 0.046), glass), varying(top.xyz), on);
  const room = fract(sin(floor(c).dot(vec2(12.9898, 78.233)).add(own.mul(91.7))).mul(43758.5453)) as N;
  // (behind a lit window are cloth and walls, not a lamp: as bright as the rooms of facade.ts come out from across a street, some much dimmer)
  m.emissiveNode = vec3(1, 0.74, 0.44).mul(glass).mul(mix(float(0.075), step(0.7, room).mul(fract(room.mul(37)).pow(2).mul(0.55).add(0.07)), seen)).mul(indoors);
  return m;
}

export class Afield {
  readonly group = new THREE.Group();
  /** blocks there are */
  count = 0;

  static async load(src: Source, file: string | undefined): Promise<Afield> {
    const out = new Afield();
    out.group.name = 'afield';
    if (!file) return out;
    const d = new Float32Array(await src.bin(file)), n = (out.count = d.length / EACH), cells = new Map<string, number[]>();
    for (let i = 0; i < n; i++) { const k = `${Math.floor(d[i * EACH] / CELL)}:${Math.floor(d[i * EACH + 2] / CELL)}`; const l = cells.get(k); if (l) l.push(i); else cells.set(k, [i]); }
    const base = house(), mat = material();
    for (const list of cells.values()) {
      const at = new Float32Array(list.length * 4), size = new Float32Array(list.length * 4), wall = new Float32Array(list.length * 4), top = new Float32Array(list.length * 4), box = new THREE.Box3(), a = new THREE.Vector3();
      list.forEach((i, q) => {
        const o = i * EACH, r = Math.hypot(d[o + 3], d[o + 4]);
        at.set([d[o], d[o + 1], d[o + 2], d[o + 15]], q * 4); size.set(d.subarray(o + 3, o + 7), q * 4);
        wall.set([d[o + 9], d[o + 10], d[o + 11], d[o + 7]], q * 4); top.set([d[o + 12], d[o + 13], d[o + 14], d[o + 8]], q * 4);
        box.expandByPoint(a.set(d[o] - r, d[o + 1] - 2, d[o + 2] - r)).expandByPoint(a.set(d[o] + r, d[o + 1] + d[o + 5] + d[o + 6], d[o + 2] + r));
      });
      const g = new THREE.InstancedBufferGeometry();
      g.index = base.index;
      for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, base.attributes[k]);
      for (const [k, v] of Object.entries({ at, size, wall, top })) g.setAttribute(k, new THREE.InstancedBufferAttribute(v, 4));
      g.instanceCount = list.length;
      g.boundingBox = box;
      g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      out.group.add(new THREE.Mesh(g, mat));
    }
    return out;
  }
}
