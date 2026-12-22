// People on the street: each one a few numbers a frame, whatever they wear and however they walk. Shapes, poses and looks
// are three textures made when the world opens; a crowd at one distance is one draw.
import * as THREE from 'three/webgpu';
import { renderGroup, uniform } from './nodes';
import { ARMS, FRAMES, IDLES, IDLE_FRAMES, IDLE_SECONDS, TALL, bakePoses, cycleOf, type ArmStyle, type IdleStyle } from './person-gait';
import { buildShapes } from './person-body';
import { LOOK_TEXELS, contactMaterial, person, personMaterial, type Person } from './person-look';
import type { Sky } from './sky';

export interface PersonAt {
  x: number; y: number; z: number;
  /** radians, 0 faces +z, positive turns toward +x */
  yaw: number;
  /** metres a second, 0 stands */
  speed: number;
  /** metres walked so far: the feet are where this says, so it must grow by exactly the ground covered */
  phase: number;
  seed: number;
  /** the speed they walk at when nothing slows them: picks the length of their stride. Give it to anyone who stops and starts. */
  pace?: number;
  /** what the seed would otherwise decide */
  height?: number; female?: boolean; child?: boolean;
  /** 'photo' is taking a picture; or one of the ways of standing: 'phone', 'pockets', 'talk' ... */
  look?: string;
}

/** Levels: how far each reaches (m, at a 50 degree view) and how many of it are drawn at most. */
const REACH = [18, 70, 250], CAP = [48, 420, 900], SHADOW = 45, MOST = 1024;

interface Level { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; a: Float32Array; b: Float32Array; c: Float32Array; at: THREE.InstancedBufferAttribute[]; n: number; cast: number }
interface Known { who: Person; row: number; arm: ArmStyle; idle: IdleStyle; walk: number }

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class People {
  readonly group = new THREE.Group();
  private list: PersonAt[] = [];
  private readonly poses = bakePoses();
  private readonly looks = new Float32Array(MOST * LOOK_TEXELS * 4);
  private readonly looksTex: THREE.DataTexture;
  private readonly known = new Map<string, Known>();
  private readonly levels: Level[];
  private readonly contact: THREE.InstancedBufferGeometry;
  private readonly clock = uniform(0).setGroup(renderGroup);
  private readonly frustum = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere(new THREE.Vector3(), 1.3);

  /** warm: 0 deep winter, 1 high summer. */
  constructor(_sky: Sky, private readonly warm = 0.6) {
    this.looksTex = new THREE.DataTexture(this.looks, LOOK_TEXELS, MOST, THREE.RGBAFormat, THREE.FloatType);
    this.looksTex.needsUpdate = true;
    const shapes = buildShapes(), T = { shapes: shapes.texture, poses: this.poses.texture, looks: this.looksTex, clock: this.clock };
    this.levels = shapes.levels.map((base, i) => {
      // the middle one is drawn a second time for the near ones' shadows
      const cap = CAP[i] + (i === 1 ? CAP[0] + 200 : 0), geo = new THREE.InstancedBufferGeometry();
      geo.index = base.index;
      for (const k of ['position', 'at']) geo.setAttribute(k, base.getAttribute(k));
      const at = ['pa', 'pb', 'pc'].map((k) => {
        const q = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
        geo.setAttribute(k, q);
        return q;
      });
      geo.instanceCount = 0;
      const mesh = new THREE.Mesh(geo, personMaterial(T, i as 0));
      mesh.name = ['people near', 'people', 'people far'][i];
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.castShadow = i > 0;
      const L: Level = { mesh, geo, a: at[0].array as Float32Array, b: at[1].array as Float32Array, c: at[2].array as Float32Array, at, n: 0, cast: 0 };
      if (i) {
        mesh.onBeforeShadow = () => { geo.instanceCount = L.cast; };
        mesh.onAfterShadow = () => { geo.instanceCount = L.n; };
      }
      this.group.add(mesh);
      return L;
    });
    // the dark under the shoes, for the near and the middle ones that are in view
    const g = (this.contact = new THREE.InstancedBufferGeometry()), mid = this.levels[1];
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5], 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    ['pa', 'pb', 'pc'].forEach((k, i) => g.setAttribute(k, mid.at[i]));
    g.instanceCount = 0;
    const soft = new THREE.Mesh(g, contactMaterial(T));
    soft.name = 'people contact';
    soft.frustumCulled = false;
    soft.renderOrder = 2;
    this.group.add(soft);
  }

  /** Somebody in particular, standing. `look: 'photo'` holds a phone up to take a picture. */
  standing(o: { height: number; seed?: number; female?: boolean; look?: string; x?: number; y?: number; z?: number; yaw?: number }): PersonAt {
    return { x: o.x ?? 0, y: o.y ?? 0, z: o.z ?? 0, yaw: o.yaw ?? 0, speed: 0, phase: 0, seed: o.seed ?? 1, height: o.height, female: o.female, look: o.look ?? 'photo' };
  }

  /** Who a seed is, before they are placed: how tall, and whether a woman or old. */
  who(seed: number, wish: { female?: boolean; child?: boolean; look?: string } = {}): Person {
    return this.know({ x: 0, y: 0, z: 0, yaw: 0, speed: 0, phase: 0, seed, ...wish }).who;
  }

  set(list: PersonAt[]): void {
    this.list = list;
  }

  private know(p: PersonAt): Known {
    const key = `${p.seed}|${p.female ?? ''}|${p.child ?? ''}|${p.look ?? ''}`;
    let k = this.known.get(key);
    if (k) return k;
    const who = person(p.seed, this.warm, p), row = this.known.size % MOST, r = who.r, r2 = (r * 17.31) % 1, cold = this.warm < 0.45;
    this.looks.set(who.row, row * LOOK_TEXELS * 4);
    this.looksTex.needsUpdate = true;
    const carries = who.prop === 'handbag' || who.prop === 'shopping', strap = who.prop === 'backpack' || who.prop === 'tote';
    const arm: ArmStyle = carries ? 'bag' : who.prop === 'tote' ? 'strap' : strap && r < 0.35 ? 'strap' : who.child ? 'swing' : r < (cold ? 0.34 : 0.10) ? 'pockets' : r < (cold ? 0.44 : 0.20) ? 'pocket' : r > 0.86 ? 'phone' : 'swing';
    const ways: IdleStyle[] = carries ? ['bag'] : strap && r < 0.6 ? ['strap', 'phone'] : who.child ? ['left', 'right', 'left', 'right', 'behind', 'talk'] : ['left', 'right', 'pockets', 'phone', 'phone', 'crossed', 'clasped', 'talk', 'hip', 'behind', 'pockets'];
    const wish = p.look as IdleStyle, idle = IDLES.includes(wish) ? wish : ways[Math.floor(r2 * ways.length)];
    this.known.set(key, (k = { who, row, arm: ARMS.includes(wish as ArmStyle) ? (wish as ArmStyle) : arm, idle, walk: who.old ? 0 : -1 }));
    return k;
  }

  /** Writes one person into a level's row. */
  private put(L: Level, i: number, p: PersonAt, time: number): void {
    const k = this.know(p), s = (p.height ?? k.who.height) / TALL, f = k.who.female || k.who.child, o = i * 4;
    const pace = (p.pace ?? p.speed) / s, w = k.walk >= 0 ? k.walk : pace < 1.12 ? 1 : pace < 1.55 ? 2 : 3;
    const move = smooth(0.02, 0.45, p.speed), T = this.poses;
    // standing: a slow loop, each at their own point in it
    const t = ((time / IDLE_SECONDS + ((p.seed * 0.618) % 1) + 1) % 1) * IDLE_FRAMES, i0 = Math.floor(t) % IDLE_FRAMES, stand = T.idleRow(f, k.idle);
    let r0 = stand + i0, r1 = stand + ((i0 + 1) % IDLE_FRAMES), mix = t - Math.floor(t);
    if (move > 0) {
      const c = p.phase / (cycleOf(w) * s), u = (c - Math.floor(c)) * FRAMES, j = Math.floor(u) % FRAMES, row = T.walkRow(f, w, k.arm);
      r0 = row + j; r1 = row + ((j + 1) % FRAMES); mix = u - Math.floor(u);
    }
    L.a[o] = p.x; L.a[o + 1] = p.y; L.a[o + 2] = p.z; L.a[o + 3] = p.yaw;
    L.b[o] = r0; L.b[o + 1] = r1; L.b[o + 2] = mix; L.b[o + 3] = s;
    // each hand: open, round a phone, or closed on a strap or a handle
    const phone = move > 0.5 ? k.arm === 'phone' : k.idle === 'phone' || k.idle === 'photo', strap = move > 0.5 ? k.arm === 'strap' : k.idle === 'strap', bag = k.who.prop === 'handbag' || k.who.prop === 'shopping';
    const sex = f ? 3 : 0, left = sex + (strap ? 2 : 0), right = sex + (phone ? 1 : bag ? 2 : 0);
    L.c[o] = k.row; L.c[o + 1] = left + right * 8; L.c[o + 2] = stand + i0; L.c[o + 3] = move > 0 ? 1 - move : 0;
  }

  update(camera: THREE.PerspectiveCamera, time: number): void {
    this.clock.value = time;
    const e = camera.position, zoom = Math.tan((25 * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360);
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    const [near, mid, far] = this.levels, later: PersonAt[] = [];
    near.n = mid.n = far.n = 0;
    for (const p of this.list) {
      const d = Math.hypot(p.x - e.x, p.y + 0.9 - e.y, p.z - e.z);
      if (d > REACH[2] * zoom) continue;
      this.ball.center.set(p.x, p.y + 0.9, p.z);
      const seen = this.frustum.intersectsSphere(this.ball), level = !seen ? -1 : d < REACH[0] * zoom && near.n < CAP[0] ? 0 : d < REACH[1] * zoom && mid.n < CAP[1] ? 1 : 2;
      if (level === 2) { if (far.n < CAP[2]) this.put(far, far.n++, p, time); }
      else if (level === 1) this.put(mid, mid.n++, p, time);
      else {
        if (level === 0) this.put(near, near.n++, p, time);
        if (level === 0 || d < SHADOW) later.push(p);
      }
    }
    // after the middle ones, those that only throw a shadow: the near, then those just out of view
    mid.cast = mid.n;
    const seenOnes = later.length;
    for (let i = 0; i < seenOnes && mid.cast < mid.a.length / 4; i++) this.put(mid, mid.cast++, later[i], time);
    far.cast = far.n;
    this.contact.instanceCount = mid.cast;
    for (const L of this.levels) {
      const n = Math.max(L.n, L.cast);
      L.geo.instanceCount = L.n;
      L.mesh.visible = n > 0;
      if (n) for (const q of L.at) { q.clearUpdateRanges(); q.addUpdateRange(0, n * 4); q.needsUpdate = true; }
    }
  }
}

/** Metres a second someone walks at, from their seed: old people slower. */
export const paceOf = (seed: number, old = false) => (old ? 0.8 : 1.12 + ((seed * 0.7548) % 1) * 0.6);
