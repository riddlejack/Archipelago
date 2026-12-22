// The photo itself, laid over the world: exact from where it was taken, and stuck to what it saw from anywhere else.
import * as THREE from 'three/webgpu';
import { Fn, abs, float, max, min, mix, oneMinus, screenUV, smoothstep, step, texture, uniform, vec2, vec3, vec4 } from './nodes';
import type { PhotoDoc, Pose, Source } from './load';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const NOTHING = 1e8;

export function aim(camera: THREE.PerspectiveCamera, p: Pose, aspect = camera.aspect): void {
  camera.position.set(...p.position);
  camera.rotation.set((p.pitch * Math.PI) / 180, (-p.yaw * Math.PI) / 180, (-p.roll * Math.PI) / 180, 'YXZ');
  camera.fov = p.vfov;
  camera.aspect = aspect;
  slide(camera, p.slide);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

/** Hold the picture plane off centre, as a rising lens does. */
export function slide(camera: THREE.PerspectiveCamera, by: [number, number] | undefined): void {
  const h = 1000, w = h * camera.aspect;
  if (by && (Math.abs(by[0]) > 1e-4 || Math.abs(by[1]) > 1e-4)) camera.setViewOffset(w, h, by[0] * h, by[1] * h, w, h);
  else if (camera.view?.enabled) camera.clearViewOffset();
}

/** Where to stand to see a photo whole in a window of this shape. */
export function standing(d: PhotoDoc, aspect: number, fill = false): Pose {
  const vfov = fovFor(d, aspect, fill), s = d.pose.shift ?? [0, 0];
  const tall = Math.tan((d.pose.vfov * Math.PI) / 360) / Math.tan((vfov * Math.PI) / 360); // the photo's height in window heights
  return { ...d.pose, vfov, slide: [-s[0] * tall * (d.width / d.height), -s[1] * tall] };
}

/** The field of view that shows a whole photo, edge to edge, in a window of another shape. */
export function fovFor(d: PhotoDoc, aspect: number, fill = false): number {
  const t = Math.tan((d.pose.vfov * Math.PI) / 360), a = d.width / d.height;
  const wide = a > aspect !== fill;
  return (Math.atan(wide ? (t * a) / aspect : t) * 360) / Math.PI;
}

/** Metres along the view axis from a raw depth, whichever way round the buffer runs. */
export function metres(d: N, near: N, far: N, reversed: N): N {
  const r = near.mul(far).div(far.sub(near).mul(d).add(near)), p = near.mul(far).div(far.sub(far.sub(near).mul(d)));
  const none = reversed.greaterThan(0.5).select(d.lessThanEqual(1e-7), d.greaterThanEqual(1 - 1e-7));
  return none.select(float(NOTHING), reversed.greaterThan(0.5).select(r, p));
}

export class PhotoLayer {
  /** 0 the world, 1 the photo */
  readonly fade = uniform(0);
  /** The copier's lamp: where it is across the window (0 left, 1 right), and how bright. */
  readonly lamp = uniform(new THREE.Vector2(-1, 0));
  /** What shows ahead of the lamp and behind it: 1 photo, 0 world. */
  readonly ahead = uniform(1);
  readonly behind = uniform(1);
  /** How far the world's own picture is pulled to the photo's colours. */
  readonly match = uniform(0);
  /** 1 to leave the people of the photo standing where they stood */
  readonly people = uniform(1);
  /** What is left of the light they were taken in: 1 at the photo's own hour, little at night. */
  readonly dim = uniform(1);
  current: PhotoDoc | null = null;

  private readonly shot = new THREE.PerspectiveCamera(50, 1, 0.3, 160000);
  private readonly depth: THREE.RenderTarget;
  private readonly picture: N;
  private readonly who: N;
  /** how far off the people stand, how far down the frame the ground is there, and whether there are any */
  private readonly stand = uniform(new THREE.Vector3(2, 1, 0));
  private readonly blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  private readonly toShot = uniform(new THREE.Matrix4());
  private readonly focal = uniform(new THREE.Vector2(1, 1));
  private readonly centre = uniform(new THREE.Vector2());
  private readonly nf = uniform(new THREE.Vector2(0.3, 160000));
  private readonly reversed = uniform(1);
  private readonly moved = uniform(0);
  private readonly world = uniform(new THREE.Matrix4());
  private readonly proj = uniform(new THREE.Vector4(1, 1, 0, 0));
  private readonly gain = [uniform(new THREE.Vector3(1, 1, 1)), uniform(new THREE.Vector3(1, 1, 1))];
  private readonly lift = [uniform(new THREE.Vector3()), uniform(new THREE.Vector3())];
  private readonly cache = new Map<string, Promise<THREE.Texture>>();

  constructor(private readonly src: Source) {
    this.depth = new THREE.RenderTarget(1024, 768, { depthTexture: new THREE.DepthTexture(1024, 768, THREE.FloatType), type: THREE.UnsignedByteType });
    this.picture = texture(this.blank);
    this.who = texture(this.blank);
    this.blank.needsUpdate = true;
  }

  load(d: PhotoDoc): Promise<THREE.Texture> {
    let t = this.cache.get(d.file);
    if (!t) this.cache.set(d.file, (t = this.src.texture(d.file, false).then((x) => ((x.generateMipmaps = true), (x.minFilter = THREE.LinearMipmapLinearFilter), x))));
    return t;
  }

  /** Make a photo the one that is laid over the world, and see what of the world it could see. */
  async use(d: PhotoDoc, renderer: THREE.WebGPURenderer, scene: THREE.Scene, before: (c: THREE.PerspectiveCamera) => void, ground: (x: number, z: number) => number): Promise<void> {
    const [pic, who] = await Promise.all([this.load(d), d.people ? this.src.texture(d.people.file, false) : null]);
    this.picture.value = pic;
    this.who.value = who ?? this.blank;
    this.current = d;
    aim(this.shot, d.pose, d.width / d.height);
    const p = this.shot.projectionMatrix.elements, s = d.pose.shift ?? [0, 0];
    this.focal.value.set(p[0] / 2, p[5] / 2);
    this.centre.value.set(0.5 + s[0], 0.5 + s[1]);
    this.toShot.value.copy(this.shot.matrixWorldInverse);
    this.reversed.value = renderer.reversedDepthBuffer ? 1 : 0;
    if (d.people) { // their feet are where the ground is, however the frame cut them off
      const D = d.people.distance, y = (d.pose.yaw * Math.PI) / 180, [x, h, z] = d.pose.position, t = Math.tan((-d.pose.pitch * Math.PI) / 180);
      const foot = (h - ground(x + Math.sin(y) * D, z - Math.cos(y) * D)) / D;
      this.stand.value.set(D, this.centre.value.y + Math.max(0, foot - t) * this.focal.value.y, 1);
    } else this.stand.value.z = 0;
    const k = 1280 / Math.max(d.width, d.height);
    this.depth.setSize(Math.round(d.width * k), Math.round(d.height * k));
    if (s[0] || s[1]) this.shot.setViewOffset(d.width, d.height, -s[0] * d.width, -s[1] * d.height, d.width, d.height);
    else this.shot.clearViewOffset();
    before(this.shot);
    const old = renderer.getRenderTarget();
    renderer.setRenderTarget(this.depth);
    renderer.clear();
    renderer.render(scene, this.shot);
    renderer.setRenderTarget(old);
  }

  /** Call each frame, before drawing. */
  update(camera: THREE.PerspectiveCamera): void {
    const p = camera.projectionMatrix.elements;
    this.proj.value.set(p[0], p[5], p[8], p[9]);
    this.world.value.copy(camera.matrixWorld);
    this.nf.value.set(camera.near, camera.far);
    this.moved.value = camera.position.distanceTo(this.shot.position);
  }

  get distance(): number {
    return this.moved.value;
  }

  /** The finished picture: `shown` is the world after its tone curve, `depthAt` reads the raw depth under a pixel. */
  over(shown: N, raw: N): N {
    return Fn(() => {
      const at = screenUV, z = metres(raw, this.nf.x, this.nf.y, this.reversed).toVar();
      const sky = step(NOTHING * 0.5, z).toVar();
      const far = min(z, this.nf.y.mul(0.9));
      const view = vec3(at.x.mul(2).sub(1).add(this.proj.z).div(this.proj.x).mul(far), oneMinus(at.y.mul(2)).add(this.proj.w).div(this.proj.y).mul(far), far.negate());
      const own = mix(shown, shown.mul(mix(this.gain[0], this.gain[1], sky)).add(mix(this.lift[0], this.lift[1], sky)), this.match).clamp(0, 1).toVar();

      // where the photo's camera sees this point; what lies in the sky keeps its direction however far one walks
      const w = this.world.mul(vec4(view, sky.oneMinus())).toVar();
      const q = this.toShot.mul(w).toVar(), qz = q.z.negate().toVar();
      const uv = vec2(this.centre.x.add(q.x.div(max(qz, 1e-4)).mul(this.focal.x)), this.centre.y.sub(q.y.div(max(qz, 1e-4)).mul(this.focal.y))).toVar();
      const rim = min(min(uv.x, oneMinus(uv.x)), min(uv.y, oneMinus(uv.y)));
      const away = smoothstep(0.05, 1.5, this.moved).toVar();
      const inside = step(0, rim).mul(mix(float(1), smoothstep(0, 0.03, rim), away)).mul(step(1e-3, qz));
      const saw = metres(texture(this.depth.depthTexture as THREE.Texture, uv).r, this.nf.x, this.nf.y, this.reversed).toVar();
      const same = mix(oneMinus(smoothstep(0.012, 0.03, abs(saw.sub(qz)).sub(0.25).div(max(qz, 1)))), step(NOTHING * 0.5, saw), sky);
      const seen = inside.mul(mix(float(1), same, away));

      // once one has left the spot, what the photo saw in the sky is no longer there
      const stays = mix(float(1), oneMinus(smoothstep(0.5, 4, this.moved)), sky);
      const side = smoothstep(-0.0015, 0.0015, at.x.sub(this.lamp.x));
      // the people: a print of them, cut out and stood up at their own distance, its margin showing once one steps aside
      const ray = view.div(far), o = this.toShot.mul(vec4(this.world.mul(vec4(0, 0, 0, 1)).xyz, 1)).xyz, r = this.toShot.mul(vec4(this.world.mul(vec4(ray, 0)).xyz, 0)).xyz;
      const t = this.stand.x.negate().sub(o.z).div(r.z.abs().lessThan(1e-5).select(float(1e-5), r.z)).toVar();
      const h = o.add(r.mul(t)), pu = this.centre.x.add(h.x.div(this.stand.x).mul(this.focal.x)), pv = this.centre.y.sub(h.y.div(this.stand.x).mul(this.focal.y));
      const cut = texture(this.who, vec2(pu, min(pv, 0.998))).toVar(), off = smoothstep(0.15, 0.8, this.moved);
      const here = step(0.02, t).mul(step(t, z.add(0.05))).mul(step(0, pu)).mul(step(pu, 1)).mul(step(0, pv)).mul(step(pv, this.stand.y)).mul(this.stand.z).mul(this.people);
      const them = smoothstep(0.55, 0.95, cut.a).mul(step(pv, 1)).toVar(), paper = smoothstep(0.12, 0.4, cut.a).mul(off);
      const back = step(0, r.z); // from behind, the bare side of the paper
      own.assign(mix(own, mix(vec3(0.93, 0.925, 0.90), cut.rgb, them.mul(oneMinus(back))).mul(this.dim), max(them, paper).mul(here)));
      const k = seen.mul(stays).mul(this.fade).mul(mix(this.behind, this.ahead, side));
      const col = mix(own, texture(this.picture, uv).rgb, k).toVar();
      // the lamp: a hard bright line, and its light spilling on the page
      const d = abs(at.x.sub(this.lamp.x));
      const glow = smoothstep(0.004, 0.0008, d).mul(1.2).add(smoothstep(0.10, 0, d).pow(2).mul(0.45)).mul(this.lamp.y);
      return vec4(col.add(vec3(0.72, 1.0, 0.94).mul(glow)), 1);
    })();
  }

  graded(): number[] {
    return [...this.gain, ...this.lift].flatMap((u) => u.value.toArray());
  }

  regrade(v: number[]): void {
    [...this.gain, ...this.lift].forEach((u, i) => u.value.fromArray(v, i * 3));
  }

  /** How much brighter the photo is than the world, as light on the sensor: the ground decides, the sky has a say. */
  brighter(world: Uint8Array, isSky: Uint8Array, photo: Uint8ClampedArray): number {
    const lin = (v: number) => (v / 255) ** 2.2, mid = (im: ArrayLike<number>, s: number) => {
      const a: number[] = [];
      for (let i = 0; i < isSky.length; i++) if ((isSky[i] ? 1 : 0) === s) a.push(0.2126 * lin(im[i * 4]) + 0.7152 * lin(im[i * 4 + 1]) + 0.0722 * lin(im[i * 4 + 2]));
      a.sort((x, y) => x - y);
      return { n: a.length, v: Math.max(0.004, a[a.length >> 1] ?? 0.2) };
    };
    let sum = 0, w = 0;
    for (const s of [0, 1]) { const a = mid(world, s), b = mid(photo, s), k = a.n * (s ? 0.6 : 1); if (a.n > isSky.length * 0.04) { sum += Math.log(b.v / a.v) * k; w += k; } }
    return w ? Math.exp(sum / w) : 1;
  }

  /** Lean the world's light and warmth toward the photo's, ground and sky apart, from small copies of both seen from the same spot. */
  fit(world: Uint8Array, isSky: Uint8Array, photo: Uint8ClampedArray): void {
    const hold = (v: number, r: number) => Math.min(1 + r, Math.max(1 / (1 + r), v));
    for (const s of [0, 1]) {
      const lum: [number[], number[]] = [[], []], sum = [[0, 0, 0], [0, 0, 0]];
      for (let i = 0; i < isSky.length; i++) if ((isSky[i] ? 1 : 0) === s) [world, photo].forEach((im, k) => {
        const [r, g, b] = [im[i * 4] / 255, im[i * 4 + 1] / 255, im[i * 4 + 2] / 255];
        lum[k].push(0.2126 * r + 0.7152 * g + 0.0722 * b);
        sum[k][0] += r; sum[k][1] += g; sum[k][2] += b;
      });
      this.gain[s].value.set(1, 1, 1);
      this.lift[s].value.set(0, 0, 0);
      if (lum[0].length < isSky.length * 0.04) continue;
      const [u, v] = lum.map((a) => a.sort((x, y) => x - y)), q = (a: number[], f: number) => a[Math.floor((a.length - 1) * f)];
      // tone: the spread and the middle; a print is never far off, and what is far off is a different thing in view
      const g = hold((q(v, 0.85) - q(v, 0.15) + 0.1) / (q(u, 0.85) - q(u, 0.15) + 0.1), s ? 0.1 : 0.2), l = Math.min(0.06, Math.max(-0.06, q(v, 0.5) - q(u, 0.5) * g));
      // warmth: the balance of the channels, with brightness taken out
      const [a, b] = sum.map((c) => c.map((x) => x / (c[0] + c[1] + c[2] + 1e-6)));
      this.gain[s].value.set(...([0, 1, 2].map((c) => g * hold((b[c] + 0.02) / (a[c] + 0.02), 0.06)) as [number, number, number]));
      this.lift[s].value.set(l, l, l);
    }
  }
}
