// Draws what people have with them: one mesh for each kind of thing and level of detail, filled again every frame with
// whichever are in reach. Nothing is made while it runs.
import * as THREE from 'three/webgpu';
import { PLATE, isPlate, numbered, readPlate } from './bike-plates';
import { solid } from './casters';
import { Fn, If, attribute, cameraPosition, clamp, cos, cross, faceDirection, float, floor, mix, mod, normalize, positionGeometry, positionWorld, property, select, sin, step, transformNormalToView, varying, vec3, vec4 } from './nodes';
import { indoors, lampLight } from './lamplight';
import { worn } from './worn';
import { GEAR, type Gear, type GearName } from './doings-props';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const unpack = (h: N): N => vec3(floor(h.div(65536)), floor(mod(h.div(256), 256)), mod(h, 256)).div(255);

function material(plates: THREE.DataTexture | null): THREE.MeshStandardNodeMaterial {
  const m = solid(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }));
  const at = attribute('at', 'vec4') as N, rot = attribute('rot', 'vec4') as N, more = attribute('more', 'vec4') as N, spin = attribute('spin', 'vec3') as N, stuff = varying(attribute('stuff', 'vec3')) as N;
  const turn = (v: N): N => v.add(cross(rot.xyz, cross(rot.xyz, v).add(v.mul(rot.w))).mul(2));
  // wheels and cranks go round by how far the thing has rolled
  const a = spin.z.mul(more.z), c = cos(a), s = sin(a), roll = (y: N, z: N): N => vec3(0, y.mul(c).sub(z.mul(s)), y.mul(s).add(z.mul(c)));
  m.positionNode = Fn(() => {
    const p = vec3(positionGeometry).add(attribute('to', 'vec3').mul(more.z)).toVar(), q = roll(p.y.sub(spin.x), p.z.sub(spin.y)).toVar();
    p.assign(select(spin.z.greaterThan(0), vec3(p.x, q.y.add(spin.x), q.z.add(spin.y)), p));
    p.z.mulAssign(more.w);
    return turn(p.mul(at.w)).add(at.xyz);
  })();
  const n = Fn(() => {
    const v = vec3(attribute('normal', 'vec3')).toVar(), q = roll(v.y, v.z).toVar();
    v.assign(select(spin.z.greaterThan(0), vec3(v.x, q.y, q.z), v));
    return turn(v);
  })();
  const nO = varying(attribute('normal', 'vec3')) as N, pO = varying(vec3(positionGeometry)) as N, skin = floor(stuff.y.add(0.02)).toVar(), metal = clamp(stuff.y.sub(skin), 0, 1), lie = property('vec3', 'gearLie') as N, col = property('vec3', 'gearOwn') as N, rough = property('float', 'gearRough') as N;
  m.normalNode = transformNormalToView(normalize(lie)).mul(faceDirection);
  // (its color is worked out at its corners: a card hands sixteen things on from there to a pixel and no more)
  const kind = attribute('stuff', 'vec3').z as N, one = unpack(more.x), two = unpack(more.y), own = step(kind, 0.5).add(step(3.5, kind)), second = step(1.5, kind).mul(step(kind, 2.5)), alight = step(2.5, stuff.z).mul(step(stuff.z, PLATE - 0.5));
  const coat = varying(numbered(vec3(attribute('paint', 'vec3')).mul(mix(mix(one.mul(one), two.mul(two), second), vec3(1), own)), mod(more.x, 1021), plates)) as N, flat = varying(vec4(n, at.x.mul(0.31).add(at.z.mul(0.17)))) as N;
  m.colorNode = Fn(() => {
    col.assign(coat); rough.assign(stuff.x); lie.assign(normalize(flat.xyz));
    // (boards, awnings and iron out in the street are worn as the street's own things are; nothing else says what it is of)
    If(skin.greaterThan(0.5), () => { const o = normalize(nO).toVar(); lie.addAssign(turn(worn(pO, o, flat.w, skin, positionWorld.sub(cameraPosition).length(), col, rough).sub(o))); });
    if (plates) If(isPlate(stuff.z), () => { col.assign(readPlate(plates, coat)); rough.assign(stuff.x); });
    return vec4(col, 1);
  })();
  m.roughnessNode = rough;
  m.metalnessNode = metal;
  m.emissiveNode = col.mul(float(1).sub(metal)).mul(lampLight(positionWorld)).mul(0.8).add(col.mul(alight).mul(indoors).mul(6));
  return m;
}

const HAND = 24, NEAR = 160, FAR = 640;
interface Kind { gear: Gear; near: Part; far: Part; hand: Part | null; parts: Part[] }
interface Part { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; most: number; n: number; buf: THREE.InstancedInterleavedBuffer; a: Float32Array }

/** Everything people have. Between `begin` and `end` each thing in use is put where it is. */
export class Things<K extends string = GearName> {
  readonly group = new THREE.Group();
  private readonly kinds = new Map<K, Kind>();
  private readonly list: Kind[] = [];
  private mat: THREE.Material | null = null;
  private readonly eye = new THREE.Vector3();
  private zoom = 1;
  private readonly frustum = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere();
  count = 0;

  constructor(private readonly shapes = GEAR as unknown as Record<K, () => Gear>, /** the number plates of those with a motor */ private readonly plates: THREE.DataTexture | null = null) {}

  /** Make ready to draw a kind, so that nothing has to be when it first comes into view. */
  need(name: K): Kind {
    let k = this.kinds.get(name);
    if (k) return k;
    this.mat ??= material(this.plates);
    const gear = this.shapes[name](), part = (base: THREE.BufferGeometry, most: number): Part => {
      const geo = new THREE.InstancedBufferGeometry();
      geo.index = base.index;
      for (const q of ['position', 'normal', 'paint', 'stuff', 'spin', 'to']) geo.setAttribute(q, base.getAttribute(q));
      const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(most * 12), 12, 1).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedInterleavedBuffer;
      // one buffer for the three: WebGPU takes no more than eight
      ['at', 'rot', 'more'].forEach((q, i) => geo.setAttribute(q, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
      geo.instanceCount = 0;
      const mesh = new THREE.Mesh(geo, this.mat!);
      mesh.name = name; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.visible = false; mesh.castShadow = gear.cast > 0;
      const p: Part = { mesh, geo, most, n: 0, buf, a: buf.array as Float32Array };
      this.group.add(mesh);
      return p;
    };
    const near = part(gear.near, NEAR), far = part(gear.far, FAR), hand = gear.hand ? part(gear.hand, HAND) : null;
    this.kinds.set(name, (k = { gear, near, far, hand, parts: hand ? [near, far, hand] : [near, far] }));
    this.list.push(k);
    return k;
  }

  begin(camera: THREE.PerspectiveCamera): void {
    this.eye.copy(camera.position);
    this.zoom = Math.min(3, Math.tan((25 * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360));
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    for (const k of this.list) for (const p of k.parts) p.n = 0;
    this.count = 0;
  }

  put(name: K, x: number, y: number, z: number, q: { x: number; y: number; z: number; w: number }, one = 0xffffff, two = 0xffffff, size = 1, roll = 0, stretch = 1): void {
    const k = this.kinds.get(name) ?? this.need(name), g = k.gear, e = this.eye, d = Math.hypot(x - e.x, y - e.y, z - e.z);
    if (d > g.reach[1] * this.zoom) return;
    this.ball.center.set(x, y + g.mid * size, z);
    this.ball.radius = g.r * size + 0.1;
    // what is out of view still throws its shadow in, if it is close
    if (!this.frustum.intersectsSphere(this.ball) && d > g.cast) return;
    const p = k.hand && d < g.arm * this.zoom && k.hand.n < HAND ? k.hand : d < g.reach[0] * this.zoom && k.near.n < NEAR ? k.near : k.far;
    if (p.n >= p.most) return;
    const o = p.n++ * 12, a = p.a;
    a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = size;
    a[o + 4] = q.x; a[o + 5] = q.y; a[o + 6] = q.z; a[o + 7] = q.w;
    a[o + 8] = one; a[o + 9] = two; a[o + 10] = roll; a[o + 11] = stretch;
    this.count++;
  }

  end(): void {
    for (const k of this.list) for (const p of k.parts) {
      p.mesh.visible = p.n > 0;
      p.geo.instanceCount = p.n;
      if (!p.n) continue;
      p.buf.clearUpdateRanges(); p.buf.addUpdateRange(0, p.n * 12); p.buf.needsUpdate = true;
    }
  }
}
