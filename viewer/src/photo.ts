// The photo itself, laid over the world: exact from where it was taken, and stuck to what it saw from anywhere else.
import { depthOnly } from './casters';
import { NEARBY } from './sun-maps';
import { plain } from './palette';
import * as THREE from 'three/webgpu';
import { Break, Fn, If, Loop, abs, clamp, dFdy, dot, exp2, float, floor, int, ivec2, length, normalize, max, min, mix, oneMinus, screenUV, smoothstep, step, texture, texture3D, textureLoad, uniform, vec2, vec3, vec4 } from './nodes';
import { noiseTexture } from './noise';
import { SCALE, SHIFT, UNTOUCHED, table } from './swatches';
import type { PhotoDoc, Pose, Source } from './load';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const NOTHING = 1e8;
/** Nothing closer to the lens than this many metres is drawn. */
export const NEAR = 0.3;
/** So many pixels of the photo to a metre of a wall, and the photo has nothing more to say of it than the front made up for it, which is sharp; and so many, and it has the last word. */
const BLURRED = 4, CLEAR = 5;
const EMPTY = 0.3; // so much of a pixel of the photo has to be a thing for the thing to be met there
const STEPS = 110, LEVELS = 6; // of the search along a line of sight, and of the squares it goes by: 1, 2, 4 … 32 pixels wide
/** How far the patches in which the photo wears away move over with every metre up a wall. */
const UPHILL = vec2(0.73, 0.41);

export function aim(camera: THREE.PerspectiveCamera, p: Pose, aspect = camera.aspect): void {
  camera.position.set(...p.position);
  camera.rotation.set((p.pitch * Math.PI) / 180, (-p.yaw * Math.PI) / 180, (-p.roll * Math.PI) / 180, 'YXZ');
  camera.fov = p.vfov;
  camera.aspect = aspect;
  camera.near = p.clear ?? NEAR;
  slide(camera, p.slide);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

/**
 * A look up at a tower the way it is photographed: the camera stays nearly level and its lens rises, so that houses at the sides stand upright instead of
 * leaning in over the street. The picture reaches as far up and down as before.
 */
export function upright(p: Pose): Pose {
  if (p.pitch <= 5 || p.pitch + p.vfov / 2 > 78) return p;
  const R = Math.PI / 180, pitch = 5 + (p.pitch - 5) * 0.2, off = p.pitch - pitch;
  const top = Math.tan((off + p.vfov / 2) * R), foot = Math.tan((off - p.vfov / 2) * R), tall = top - foot;
  return { ...p, pitch, vfov: (2 * Math.atan(tall / 2)) / R, slide: [0, -(top + foot) / 2 / tall] };
}

/** Hold the picture plane off centre, as a rising lens does. */
export function slide(camera: THREE.PerspectiveCamera, by: [number, number] | undefined): void {
  const h = 1000, w = h * camera.aspect;
  if (by && (Math.abs(by[0]) > 1e-4 || Math.abs(by[1]) > 1e-4)) camera.setViewOffset(w, h, by[0] * h, by[1] * h, w, h);
  else if (camera.view?.enabled) camera.clearViewOffset();
}

/**
 * Between which distances (one over them) the photo's surface lies in every square of 1, 2, 4 … 32 pixels: single pixels on the left, the
 * wider squares in a column beside them. A pixel reaches half way to those beside it that belong to the same surface, so that
 * no line of sight slips through between two of them; and 1.5 % beyond itself, so that a post is not as thin as paper.
 */
function squares(q: Float32Array, w: number, h: number): THREE.DataTexture {
  const top = 2 ** (LEVELS - 1), W = Math.ceil(w / top) * top, H = Math.ceil(h / top) * top, S = W * 1.5, NONE = 60000;
  const out = new Uint16Array(S * H * 2).fill(0), half = THREE.DataUtils.toHalfFloat;
  let hi = new Float32Array(W * H), lo = new Float32Array(W * H).fill(NONE);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = q[y * w + x];
    if (!v) continue;
    let a = v, b = v;
    const beside = (n: number) => { if (Math.abs(n / v - 1) < 0.06) { a = Math.max(a, (v + n) / 2); b = Math.min(b, (v + n) / 2); } };
    if (x) beside(q[y * w + x - 1]);
    if (x < w - 1) beside(q[y * w + x + 1]);
    if (y) beside(q[(y - 1) * w + x]);
    if (y < h - 1) beside(q[(y + 1) * w + x]);
    hi[y * W + x] = a;
    lo[y * W + x] = b * (1 - Math.min(0.015, Math.max(0.002, (2 * (a - b)) / v))); // leaves are thick enough to be met; a smooth post no thicker than it is, or its side is stairs
  }
  for (let l = 0, cw = W, ch = H, x0 = 0, y0 = 0; l < LEVELS; l++) {
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const o = ((y0 + y) * S + x0 + x) * 2; out[o] = half(hi[y * cw + x]); out[o + 1] = half(lo[y * cw + x]); }
    if (l) y0 += ch; else x0 = W;
    const nw = cw / 2, nh = ch / 2, a = new Float32Array(nw * nh), b = new Float32Array(nw * nh);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      const i = y * 2 * cw + x * 2;
      a[y * nw + x] = Math.max(hi[i], hi[i + 1], hi[i + cw], hi[i + cw + 1]);
      b[y * nw + x] = Math.min(lo[i], lo[i + 1], lo[i + cw], lo[i + cw + 1]);
    }
    hi = a; lo = b; cw = nw; ch = nh;
  }
  const t = new THREE.DataTexture(out, S, H, THREE.RGFormat, THREE.HalfFloatType);
  t.needsUpdate = true;
  return t;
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

const NONE = new THREE.DataTexture(new Uint8Array(4), 1, 1);
NONE.needsUpdate = true;

export class PhotoLayer {
  /** 0 the world, 1 the photo */
  readonly fade = uniform(0);
  /** The copier's lamp: where it is across the window (0 left, 1 right), and how bright. */
  readonly lamp = uniform(new THREE.Vector2(-1, 0));
  /** What shows ahead of the lamp and behind it: 1 photo, 0 world. */
  readonly ahead = uniform(1);
  readonly behind = uniform(1);
  /** How far the photo's own sky stands in for the world's: all the way at its own hour, less as the clock moves off. */
  readonly match = uniform(0);
  /** 1 to show the photo, on its own spot too, as it was before anybody edited it */
  readonly truth = uniform(0);
  /** How high the sun stood, in degrees: by night the light itself is coloured, by lamps and northern lights, and no satellite has measured by it. */
  readonly sun = uniform(90);
  /** 1 on the photo's own spot, where it needs no distances and is laid on last, at the window's full sharpness (`print`); 0 a step away */
  private readonly exact = uniform(0);
  /** the camera as it stands, where `proj` may be that camera moved about within a pixel (temporal.ts) */
  private readonly plain = uniform(new THREE.Vector4(1, 1, 0, 0));
  /** 1 to leave the people of the photo standing where they stood */
  readonly people = uniform(1);
  /** 1 to stand up what the photo shows, at its own distance, once one leaves the spot */
  readonly up = uniform(1);
  /** whether houses keep the fronts it has of them when it is put away; not where somebody has said what they are, and they are built so */
  readonly fronts = uniform(1);
  /** What is left of the light they were taken in: 1 at the photo's own hour, little at night. */
  readonly dim = uniform(1);
  current: PhotoDoc | null = null;

  private readonly shot = new THREE.PerspectiveCamera(50, 1, 0.3, 160000);
  private readonly depth: THREE.RenderTarget;
  private readonly picture: N;
  private readonly who: N;
  /** how far over the photo's own spot the eye is */
  private readonly rise = uniform(0);
  /** the photo's distances once more, for `strike`: the nearest and the farthest in every square, for squares of 1, 2, 4 … pixels */
  private readonly steps: N;
  private readonly sheet = uniform(new THREE.Vector2(1, 1));
  /** for each lot of people, from the back: how far off they stand, how far down the frame the ground is there, whether there are any, and their number in the near texture, 0 for everybody */
  private readonly stand = [0, 1, 2, 3].map(() => uniform(new THREE.Vector4(2, 1, 0, 0)));
  /** one over the distance of every pixel of the photo, and whether it is ground; its size, and whether there is one */
  private readonly near: N;
  /** how much of each of the photo's own pixels belongs to what stands up there (photocopy/unfold.py cut_out) */
  private readonly cut: N;
  private readonly sawing = uniform(0);
  private readonly fold = uniform(new THREE.Vector3(1, 1, 0));
  /** the photo's width in pixels */
  private readonly wide = uniform(1);
  private readonly flat = new THREE.DataTexture(new Uint16Array(4), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType);
  private readonly solid = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  private readonly blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  private readonly toShot = uniform(new THREE.Matrix4());
  private readonly focal = uniform(new THREE.Vector2(1, 1));
  private readonly centre = uniform(new THREE.Vector2());
  private readonly nf = uniform(new THREE.Vector2(0.3, 160000));
  private readonly reversed = uniform(1);
  private readonly moved = uniform(0);
  private readonly world = uniform(new THREE.Matrix4());
  private readonly proj = uniform(new THREE.Vector4(1, 1, 0, 0));
  /** what still lies between the world's sky and the photo's, sky by sky */
  private readonly rest = texture(NONE);
  private readonly rests = new Map<PhotoDoc, THREE.Texture>();
  /** the edit taken off: what to add to each colour of the photo to have the place's own */
  private readonly undo = texture3D(UNTOUCHED);
  private readonly undone = new Map<PhotoDoc, THREE.Data3DTexture>();
  private readonly cache = new Map<string, Promise<THREE.Texture>>();

  constructor(private readonly src: Source) {
    this.depth = new THREE.RenderTarget(1024, 768, { depthTexture: new THREE.DepthTexture(1024, 768, THREE.FloatType), type: THREE.UnsignedByteType });
    this.picture = texture(this.blank);
    this.who = texture(this.blank);
    this.near = texture(this.flat);
    this.steps = texture(this.flat);
    this.cut = texture(this.solid);
    this.solid.needsUpdate = this.blank.needsUpdate = this.flat.needsUpdate = true;
  }

  load(d: PhotoDoc): Promise<THREE.Texture> {
    let t = this.cache.get(d.file);
    if (!t) this.cache.set(d.file, (t = this.src.texture(d.file, false).then((x) => ((x.generateMipmaps = x.userData.kept = true), (x.minFilter = THREE.LinearMipmapLinearFilter), x))));
    return t;
  }

  private async unfolded(u: NonNullable<PhotoDoc['unfold']>, apart?: string): Promise<THREE.DataTexture> {
    const b = new Uint8Array(await this.src.bin(u.file)), k = u.width * u.height, out = new Uint16Array(k * 4), q = new Float32Array(k), one = THREE.DataUtils.toHalfFloat(1), two = THREE.DataUtils.toHalfFloat(2), log = THREE.DataUtils.toHalfFloat(3);
    for (let r = 0; r < u.height; r++) for (let c = 0, v = 0; c < u.width; c++) {
      const i = r * u.width + c;
      v = (v + (b[i] << 8) + b[k + i]) & 65535;
      out[i * 4] = THREE.DataUtils.toHalfFloat((q[i] = ((v >> 1) / 32767) * u.top));
      out[i * 4 + 1] = v & 1 ? (b[2 * k + i] === 2 ? log : b[2 * k + i] ? two : one) : 0;
    }
    // a dashboard, a wall or somebody's sleeve cut off the bottom of the frame: how far down each column the photo goes
    const last = new Float32Array(u.width).fill(1);
    for (let x = 0; x < u.width; x++) { let y = u.height - 1; while (y > 0 && !out[(y * u.width + x) * 4]) y--; if (y > 0 && y < u.height * 0.99) last[x] = (y + 1) / u.height; }
    const wide = Math.round(u.width * 0.03);
    for (let x = 0; x < u.width; x++) {
      let least = 1, sum = 0, n = 0;
      for (let j = Math.max(0, x - wide); j <= Math.min(u.width - 1, x + wide); j++) { least = Math.min(least, last[j]); sum += last[j]; n++; }
      const v = THREE.DataUtils.toHalfFloat((least + sum / n) / 2);
      for (let y = 0; y < u.height; y++) out[(y * u.width + x) * 4 + 2] = v;
    }
    if (apart) { // who of them each pixel belongs to
      const g = new OffscreenCanvas(u.width, u.height).getContext('2d', { willReadFrequently: true })!;
      g.imageSmoothingEnabled = false;
      g.drawImage(await this.src.bitmap(apart), 0, 0, u.width, u.height);
      const p = g.getImageData(0, 0, u.width, u.height).data;
      for (let i = 0; i < k; i++) out[i * 4 + 3] = THREE.DataUtils.toHalfFloat(p[i * 4]);
    }
    const t = new THREE.DataTexture(out, u.width, u.height, THREE.RGBAFormat, THREE.HalfFloatType);
    t.userData.q = q;
    t.needsUpdate = true;
    return t;
  }

  /** Make a photo the one that is laid over the world, and see what of the world it could see. */
  async use(d: PhotoDoc, renderer: THREE.WebGPURenderer, scene: THREE.Scene, before: (c: THREE.PerspectiveCamera) => void, ground: (x: number, z: number) => number): Promise<void> {
    const u = d.unfold;
    const [pic, who, near, cut] = await Promise.all([this.load(d), d.people ? this.src.texture(d.people.file, false) : null, u ? this.unfolded(u, d.people?.apart?.file).catch(() => null) : null, u?.cut ? this.src.texture(u.cut, false) : null]);
    if (this.cut.value !== this.solid) this.cut.value.dispose();
    this.cut.value = cut ?? this.solid;
    this.sawing.value = cut ? 1 : 0;
    if (this.near.value !== this.flat) this.near.value.dispose();
    this.near.value = near ?? this.flat;
    if (this.steps.value !== this.flat) this.steps.value.dispose();
    this.steps.value = near ? squares(near.userData.q as Float32Array, u!.width, u!.height) : this.flat;
    this.sheet.value.set(near ? this.steps.value.image.width / 1.5 : 1, near ? this.steps.value.image.height : 1);
    if (near) near.userData.q = null;
    this.wide.value = d.width;
    this.fronts.value = d.fronts === false ? 0 : 1;
    this.fold.value.set(u?.width ?? 1, u?.height ?? 1, near ? 1 : 0);
    this.picture.value = pic;
    this.who.value = who ?? this.blank;
    this.current = d;
    aim(this.shot, d.pose, d.width / d.height);
    const p = this.shot.projectionMatrix.elements, s = d.pose.shift ?? [0, 0];
    this.focal.value.set(p[0] / 2, p[5] / 2);
    this.centre.value.set(0.5 + s[0], 0.5 + s[1]);
    this.toShot.value.copy(this.shot.matrixWorldInverse);
    this.reversed.value = renderer.reversedDepthBuffer ? 1 : 0;
    const lots = d.people && near && d.people.apart ? d.people.apart.distances.map((D, i) => [D, i + 1]).sort((a, b) => b[0] - a[0]) : d.people ? [[d.people.distance, 0]] : [];
    this.stand.forEach((v, i) => {
      if (!lots[i]) return void (v.value.z = 0);
      // their feet are where the ground is, however the frame cut them off
      const D = lots[i][0], y = (d.pose.yaw * Math.PI) / 180, [x, h, z] = d.pose.position, t = Math.tan((-d.pose.pitch * Math.PI) / 180);
      const foot = (h - ground(x + Math.sin(y) * D, z - Math.cos(y) * D)) / D;
      v.value.set(D, this.centre.value.y + Math.max(0, foot - t) * this.focal.value.y, 1, lots[i][1]);
    });
    const k = 1280 / Math.max(d.width, d.height);
    this.depth.setSize(Math.round(d.width * k), Math.round(d.height * k));
    if (s[0] || s[1]) this.shot.setViewOffset(d.width, d.height, -s[0] * d.width, -s[1] * d.height, d.width, d.height);
    else this.shot.clearViewOffset();
    this.shot.layers.enable(NEARBY); // bushes stand before what is behind them; who only passes by does not
    before(this.shot);
    const old = renderer.getRenderTarget();
    renderer.setRenderTarget(this.depth);
    renderer.clear();
    depthOnly(renderer, () => renderer.render(scene, this.shot));
    renderer.setRenderTarget(old);
  }

  /** Call each frame, before drawing. */
  update(camera: THREE.PerspectiveCamera): void {
    const p = camera.projectionMatrix.elements;
    this.plain.value.set(p[0], p[5], p[8], p[9]);
    this.proj.value.copy(this.plain.value);
    this.world.value.copy(camera.matrixWorld);
    this.nf.value.set(camera.near, camera.far);
    this.moved.value = camera.position.distanceTo(this.shot.position);
    this.rise.value = camera.position.y - this.shot.position.y;
    this.exact.value = this.truth.value > 0 ? 0 : 1 - THREE.MathUtils.smoothstep(this.moved.value, 0, 0.03);
  }

  /** The camera has since been moved within the pixel: what is laid on the world goes with it. */
  shifted(camera: THREE.PerspectiveCamera): void {
    const p = camera.projectionMatrix.elements;
    this.proj.value.set(p[0], p[5], p[8], p[9]);
  }

  get distance(): number {
    return this.moved.value;
  }

  /** Where a line of sight, given in the photo camera's own axes, first meets something the photo shows: its place on the photo, how far along, and 1 if at all. */
  private strike(o: N, r: N): N {
    const lo = float(1.4), hi = float(310);
    const rz = r.z.abs().lessThan(1e-4).select(float(-1e-4), r.z).toVar();
    const ta = lo.add(o.z).div(rz.negate()).toVar(), tb = hi.add(o.z).div(rz.negate()).toVar();
    const t0 = max(min(ta, tb), 0.05).toVar(), t1 = min(max(ta, tb), 600).toVar();
    // on the photo the line of sight is straight, and one over its distance runs evenly along it
    const put = (t: N) => { const p = o.add(r.mul(t)), k = float(1).div(max(p.z.negate(), 1e-3)); return vec4(this.centre.x.add(p.x.mul(k).mul(this.focal.x)), this.centre.y.sub(p.y.mul(k).mul(this.focal.y)), k, t.mul(k)); };
    const a = put(t0).toVar(), b = put(max(t1, t0.add(1e-3))).toVar(), run = b.sub(a).toVar();
    const safe = (v: N) => v.abs().lessThan(1e-7).select(float(1e-7), v);
    const e0 = float(0).sub(a.xy).div(vec2(safe(run.x), safe(run.y))).toVar(), e1 = float(1).sub(a.xy).div(vec2(safe(run.x), safe(run.y))).toVar();
    const s0 = max(0, max(min(e0.x, e1.x), min(e0.y, e1.y))).toVar(), s1 = min(1, min(max(e0.x, e1.x), max(e0.y, e1.y))).toVar();
    const hit = vec4(0).toVar(), ok = t1.greaterThan(t0).and(s1.greaterThan(s0)).toVar();
    If(ok, () => {
      // from square to square of the photo, by great strides where nothing in a large square is as far off as the line of sight is there,
      // down to the single pixel where something is: a post twelve pixels wide is met as surely as a mountain
      const from = a.xy.mul(this.fold.xy).toVar(), way = run.xy.mul(this.fold.xy).toVar(), over = vec2(safe(way.x), safe(way.y)).toVar();
      const nudge = float(0.02).div(max(max(way.x.abs(), way.y.abs()), 20)).toVar(), s = s0.add(nudge).toVar(), level = float(3).toVar();
      Loop(STEPS, () => {
        If(s.greaterThanEqual(s1), () => { Break(); });
        const size = exp2(level).toVar(), cell = floor(from.add(way.mul(s)).div(size)).toVar();
        const edge = cell.add(step(vec2(0), way)).mul(size).sub(from).div(over).toVar(), next = clamp(min(edge.x, edge.y), s.add(nudge.mul(0.01)), s1).toVar();
        const k0 = a.z.add(run.z.mul(s)).toVar(), k1 = a.z.add(run.z.mul(next)).toVar();
        // the first level fills the left of the sheet, the others stand in a column beside it
        const at = cell.add(vec2(step(0.5, level).mul(this.sheet.x), step(0.5, level).mul(this.sheet.y).mul(oneMinus(exp2(level.negate().add(1))))));
        const v = textureLoad(this.steps, ivec2(int(at.x), int(at.y)), int(0)).rg.toVar();
        const met = v.x.greaterThanEqual(min(k0, k1)).and(v.y.lessThanEqual(max(k0, k1))).toVar();
        // round what stands lies a rim of its distance with nothing in it, for the cut to fall in: what is behind shows through that, and through
        // what is mostly empty too, or the soft edge of a rail hides the post behind it
        const found = vec4(0).toVar();
        If(met.and(level.lessThan(0.5)), () => {
          const m = mix(s, next, clamp(v.x.add(v.y).mul(0.5).sub(k0).div(safe(k1.sub(k0))), 0, 1)).toVar(), w = a.add(run.mul(m)).toVar();
          found.assign(vec4(w.xy, w.w.div(max(w.z, 1e-6)), 1));
          const g = texture(this.near, cell.add(0.5).div(this.fold.xy)).level(0).g.toVar();
          met.assign(max(g, texture(this.cut, w.xy).level(0).r).greaterThan(EMPTY).and(g.lessThan(2.5))); // (a post that stands in the world is met there)
        });
        If(met, () => {
          If(level.lessThan(0.5), () => {
            hit.assign(found);
            Break();
          });
          level.subAssign(1);
        }).Else(() => {
          s.assign(next.add(nudge));
          level.assign(min(level.add(1), LEVELS - 1));
        });
      });
    });
    return hit;
  }

  /**
   * The finished picture: `shown` is the world after its tone curve, `raw` the raw depth under a pixel. `heaven` lays
   * the photo's own sky, its edit taken off, toward a direction over a colour, and past its edges what the colour lacks. Its alpha is how much of
   * the pixel is the photo's. `print` comes after it.
   */
  over(shown: N, raw: N, heaven?: (d: N, own: N, lacks: N, bare: (c: N) => N) => N): N {
    return Fn(() => {
      const at = screenUV, z = metres(raw, this.nf.x, this.nf.y, this.reversed).toVar();
      const sky = step(NOTHING * 0.5, z).toVar();
      const far = min(z, this.nf.y.mul(0.9));
      const view = vec3(at.x.mul(2).sub(1).add(this.proj.z).div(this.proj.x).mul(far), oneMinus(at.y.mul(2)).add(this.proj.w).div(this.proj.y).mul(far), far.negate());
      // The world is lit as the place was at that hour and takes no colour from the photo. A photo is a camera's taste and often
      // somebody's edit: it is shown as it was shot on its own spot only, and a few steps off its edit comes off, so that it lies on the
      // place as if the place had been painted with it. By night the light itself is coloured, and there the photo is the one that knows
      const by = smoothstep(-9, -3, this.sun).toVar(), real = max(max(this.truth, oneMinus(this.fade)), smoothstep(0.4, 14, this.moved)).mul(by).toVar();
      // at dusk what is bright and warm is a lamp, a lit window or a car gone by, and keeps its own colour
      const lamp = (c: N) => smoothstep(0.62, 0.85, c.r).mul(smoothstep(0.14, 0.34, c.r.sub(c.b))).mul(oneMinus(smoothstep(-1, 3, this.sun)));
      // (a wall in the blue shade of a sunrise must not come out violet: an edit taken off leaves no colour much stronger than it was)
      const grown = (c: N, k: N) => {
        const v = c.add(this.undo.sample(c.mul(SCALE).add(SHIFT)).level(0).rgb.mul(k)).clamp(0, 1).toVar(), l = vec3(v.dot(vec3(0.3, 0.6, 0.1)));
        const span = (q: N) => max(max(q.r, q.g), q.b).sub(min(min(q.r, q.g), q.b));
        return mix(l, v, min(span(c).mul(1.2).add(0.05).div(max(span(v), 1e-4)), 1));
      };
      // (what a photo has in its deepest shade is mostly noise and tint, a violet hollow under every bush: there only the dark itself is kept)
      const bare = (c: N, k: N) => { const v = grown(c, k).toVar(), l = v.dot(vec3(0.3, 0.6, 0.1)); return mix(v, vec3(l), smoothstep(0.24, 0.08, l).mul(k).mul(0.85)); }, plainly = (c: N) => bare(c, real.mul(lamp(c).oneMinus()));
      const own = shown.toVar();

      // where the photo's camera sees this point; what lies in the sky keeps its direction however far one walks
      const w = this.world.mul(vec4(view, sky.oneMinus())).toVar();
      // at its own hour the photo's sky is the sky
      if (heaven) If(sky.mul(this.match).greaterThan(0), () => {
        own.assign(mix(own, heaven(normalize(w.xyz), own, this.rest, (c) => bare(c, by)), min(this.match.mul(1.43), 1)));
      });
      const q = this.toShot.mul(w).toVar(), qz = q.z.negate().toVar();
      const uv = vec2(this.centre.x.add(q.x.div(max(qz, 1e-4)).mul(this.focal.x)), this.centre.y.sub(q.y.div(max(qz, 1e-4)).mul(this.focal.y))).toVar();
      const rim = min(min(uv.x, oneMinus(uv.x)), min(uv.y, oneMinus(uv.y)));
      const away = smoothstep(0.05, 1.5, this.moved).toVar();
      // from beside the spot the frame's edge would lie on the ground like the edge of a rug: let it wear away in patches
      const wear = (at2: N, edge: N) => smoothstep(0, 0.035, edge.sub(texture(noiseTexture(), at2.div(9)).level(0).r.mul(0.09).add(texture(noiseTexture(), at2.div(2.3)).level(0).b.mul(0.05))));
      // ground comes nearer row by row down the photo. A front does not, and fades out like an old poster
      const steep = (at2: N) => {
        const row = (dy: number) => texture(this.near, floor(at2.mul(this.fold.xy).add(vec2(0, dy))).add(0.5).div(this.fold.xy)).level(0).r, up = row(-4).toVar(), down = row(4).toVar();
        return oneMinus(smoothstep(0.35, 0.7, down.div(max(up, 1e-5)).sub(1).abs().mul(this.fold.y).div(8))).mul(step(1e-4, min(up, down)));
      };
      // how many pixels the photo gave each metre of a wall, across it: far off or edge on, few
      const fine = (at2: N) => {
        const col = (dx: number) => texture(this.near, floor(at2.mul(this.fold.xy).add(vec2(dx, 0))).add(0.5).div(this.fold.xy)).level(0).r;
        const q = max(col(0), 1e-5).toVar(), x = at2.x.sub(this.centre.x).div(this.focal.x).toVar(), a = col(-4).toVar(), b = col(4).toVar();
        const slope = b.sub(a).mul(this.fold.x).mul(this.focal.x).div(8).mul(step(1e-5, min(a, b))).toVar(); // one over the distance runs evenly along a flat wall
        const square = q.div(max(length(vec2(slope, q.sub(x.mul(slope)))).mul(x.mul(x).add(1).sqrt()), 1e-6));
        return q.mul(this.focal.x).mul(this.wide).mul(min(square, 1));
      };
      const low = (at2: N) => mix(float(1), texture(this.near, at2).level(0).b, this.fold.z);
      const inside = step(0, rim).mul(mix(float(1), mix(wear(w.xz.add(UPHILL.mul(w.y)), min(rim, low(uv).sub(uv.y))), smoothstep(0, 0.045, rim), max(sky, steep(uv))), away)).mul(step(1e-3, qz)).toVar();
      const saw = metres(texture(this.depth.depthTexture as THREE.Texture, uv).r, this.nf.x, this.nf.y, this.reversed).toVar();
      // (a blade of grass hides half a metre of the lawn behind it: what hides ground nearby by no more than a hand's height belongs to that ground)
      const under = this.world.mul(vec4(0, 0, 0, 1)).y.sub(this.rise).sub(w.y).toVar(), lift = abs(saw.sub(qz)).div(max(qz, 1)).mul(under);
      const grass = oneMinus(smoothstep(0.12, 0.25, lift)).mul(step(0.5, under)).mul(oneMinus(smoothstep(40, 60, qz)));
      const same = mix(max(oneMinus(smoothstep(0.012, 0.03, abs(saw.sub(qz)).sub(0.25).div(max(qz, 1)))), grass), step(NOTHING * 0.5, saw), sky);
      // what the photo shows nearer than this point hides it
      const q0 = texture(this.near, uv).level(0).r.toVar(), much = this.up.mul(this.fold.z).mul(away).toVar();
      // the rim of a tree belongs to neither the tree nor the mountain behind it, and must not stay on the mountain when one steps aside
      const beside = (dx: number, dy: number) => texture(this.near, uv.add(vec2(dx, dy).div(this.fold.xy))).level(0).r;
      const rimmed = max(max(beside(3, 0), beside(-3, 0)), max(beside(0, 3), beside(0, -3)));
      const agree = mix(step(200, qz).mul(step(rimmed.mul(qz), 2.5)), oneMinus(smoothstep(0.12, 0.25, abs(qz.mul(q0).sub(1)))), step(1e-4, q0));
      const seen = inside.mul(mix(float(1), same, away)).mul(mix(float(1), max(agree, sky), much));

      // once one has left the spot, what the photo saw in the sky is no longer there
      const stays = mix(float(1), oneMinus(smoothstep(0.5, 4, this.moved)), sky);
      const side = smoothstep(-0.0015, 0.0015, at.x.sub(this.lamp.x));
      // the people: a print of them, cut out and stood up at their own distance, its margin showing once one steps aside
      // (all of these are read in more than one If, so they have to be worked out before the first)
      const ray = view.div(far).toVar(), o = this.toShot.mul(vec4(this.world.mul(vec4(0, 0, 0, 1)).xyz, 1)).xyz.toVar(), r = this.toShot.mul(vec4(this.world.mul(vec4(ray, 0)).xyz, 0)).xyz.toVar();
      const step1 = max(abs(dFdy(ray.y)), 1e-6).toVar(); // how far apart two of our own pixels look, a metre away
      const off = smoothstep(0.15, 0.8, this.moved).toVar(), back = step(0, r.z).toVar(); // from behind, the bare side of the paper
      for (const lot of this.stand) If(lot.z.mul(this.people).greaterThan(0), () => {
        const t = lot.x.negate().sub(o.z).div(r.z.abs().lessThan(1e-5).select(float(1e-5), r.z)).toVar();
        const h = o.add(r.mul(t)), pu = this.centre.x.add(h.x.div(lot.x).mul(this.focal.x)).toVar(), pv = this.centre.y.sub(h.y.div(lot.x).mul(this.focal.y)).toVar();
        const cut = texture(this.who, vec2(pu, min(pv, 0.998))).level(0).toVar(), whose = texture(this.near, vec2(pu, min(pv, 0.998))).level(0).a;
        // on the photo's own spot nothing stood before them, whatever the world has grown there
        const here = step(0.02, t).mul(max(step(t, z.add(0.05)), step(0.5, off).oneMinus())).mul(step(0, pu)).mul(step(pu, 1)).mul(step(0, pv)).mul(step(pv, lot.y)).mul(max(step(lot.w, 0.5), step(abs(whose.sub(lot.w)), 0.5)));
        const them = smoothstep(0.55, 0.95, cut.a).mul(step(pv, 1)).toVar(), paper = smoothstep(0.12, 0.4, cut.a).mul(off);
        own.assign(mix(own, mix(vec3(0.93, 0.925, 0.90), cut.rgb, them.mul(oneMinus(back))).mul(this.dim), max(them, paper).mul(here)));
      });
      const k = seen.mul(stays).mul(this.fade).mul(mix(this.behind, this.ahead, side)).mul(oneMinus(this.exact)).toVar();
      const col = mix(own, plainly(texture(this.picture, uv).rgb), k).toVar();
      // the photo unfolded: everything in it stood up at its own distance, as far round as the picture will bear
      // and with the photo put away, on the spot too, whatever stands there that no map knows of: a gate, a pine, a bank of sage
      const some = max(much, this.up.mul(this.fold.z).mul(oneMinus(this.fade))).toVar();
      If(some.greaterThan(0.001), () => {
        const hit = this.strike(o, r).toVar();
        const p = o.add(r.mul(hit.z)).toVar();
        const turn = smoothstep(0.42, 0.62, dot(normalize(r), normalize(p))).toVar();
        // a guess of the world's that stands where the photo saw nothing gives way
        const clear = inside.mul(step(qz.mul(q0), 0.9)).mul(sky.oneMinus());
        const first = max(step(hit.z, z.mul(1.03).add(0.4)), clear);
        const spot = this.world.mul(vec4(ray.mul(hit.z), 1)).xyz, down = spot.xz.add(UPHILL.mul(spot.y));
        const lies = oneMinus(smoothstep(0.05, 0.14, abs(hit.z.div(max(z, 0.1)).sub(1)))); // on our ground, not standing over it
        const edge = min(min(hit.x, oneMinus(hit.x)), low(hit.xy).sub(hit.y));
        const worn = wear(down, edge).toVar(); // (a bush the frame cut through leaves off as raggedly as the ground, and the world's own go on)
        const whole = mix(mix(float(1), worn, smoothstep(0.045, 0.02, min(hit.x, oneMinus(hit.x)))), mix(worn, smoothstep(0, 0.045, edge), steep(hit.xy)), lies);
        // trees some way off grow in the world as well: only from about where the photo was taken is its picture of them better than they are
        const near = smoothstep(0.82, 0.94, hit.z.mul(length(r)).div(max(length(p), 0.1))).mul(smoothstep(0.985, 0.997, dot(normalize(r), normalize(p))));
        turn.mulAssign(mix(float(1), near, smoothstep(25, 45, length(p)).mul(oneMinus(lies))));
        // seen from above, a row of trees is no wall with trees painted on it
        turn.mulAssign(mix(oneMinus(smoothstep(0.1, 0.24, abs(this.rise).div(max(hit.z, 1)))), float(1), lies));
        const known = texture(this.near, floor(hit.xy.mul(this.fold.xy)).add(0.5).div(this.fold.xy)).level(0).g.toVar(); // 1 ground or a house, which the world has; 2 a front the photo shows clean and whole; 3 a post or a rail, which stands in the world (sticks.ts)
        const ours = step(0.5, known).toVar(), wall = steep(hit.xy).toVar();
        // a house keeps such a front when the photo is put away, and no other has any of the photo then (far off, its distances are only written down to a metre or two)
        const front = step(1.5, known).mul(this.fronts).mul(oneMinus(smoothstep(0.7, 1.4, abs(hit.z.sub(z)).sub(z.mul(0.012))))).toVar(), grain = fine(hit.xy).toVar();
        // and walked up to, till each of the photo's pixels would cover several of ours, it gives way to the wall as it is drawn, whose bricks and frames are sharp
        const plenty = smoothstep(BLURRED, CLEAR, grain).mul(smoothstep(0.24, 0.42, grain.mul(step1).mul(hit.z))).toVar();
        // (what grows within a few steps hides the ground it grows on, and lies as near as that does; and ground of ours the photo sees past is not there)
        const close = oneMinus(smoothstep(9, 13, hit.z)).mul(oneMinus(ours)).toVar();
        const stands = oneMinus(max(lies.mul(oneMinus(close)), ours)).mul(max(step(hit.z.mul(mix(float(1.12), float(0.8), close)), z), clear.mul(close))).mul(smoothstep(2.6, 3.4, hit.z)).mul(oneMinus(smoothstep(60, 90, hit.z)));
        // and the ground below its lens as far off as the photo still has a line or two for every quarter of a metre of it
        const drop = this.world.mul(vec4(0, 0, 0, 1)).y.sub(this.rise).sub(spot.y).toVar();
        const lawn = ours.mul(lies).mul(oneMinus(wall)).mul(mix(float(1), texture(this.cut, hit.xy).level(0).b, this.sawing)).mul(smoothstep(2, 4, this.focal.x.mul(this.wide).mul(max(drop, 0)).div(max(hit.z.mul(hit.z), 1)))).mul(away);
        const cut = texture(this.cut, hit.xy).level(0).toVar();
        // what the frame has sawn through is whole only to somebody who stands where it was taken
        // (and with the photo put away it is left out even there: half a bush hangs over the river, a thistle has no foot. The place grows its own)
        const sawn = step(0.25, cut.g).mul(max(smoothstep(0.1, 0.28, this.moved.div(max(hit.z, 1))), oneMinus(this.fade))).mul(this.sawing).mul(oneMinus(ours));
        const share = hit.w.mul(max(ours, smoothstep(EMPTY, 0.75, cut.r))).mul(oneMinus(sawn)).mul(turn).mul(first).mul(whole).mul(mix(max(max(stands, front), lawn), oneMinus(ours.mul(wall).mul(oneMinus(this.fronts))), away.mul(this.fade))).mul(mix(float(1), plenty, front)).mul(some).toVar();
        col.assign(mix(col, plainly(texture(this.picture, hit.xy).level(0).rgb).mul(this.dim), share));
        k.assign(max(k, share));
      });
      return vec4(col, k);
    })();
  }

  /**
   * Last of all, on the finished picture: the photo, where one stands on its own spot, and the lamp. There nothing has to be known of the
   * world to lay the photo right, so it is not built up over frames with it, and is as sharp as the window.
   */
  print(shown: N): N {
    return Fn(() => {
      const at = screenUV, col = vec3(shown).toVar(), side = smoothstep(-0.0015, 0.0015, at.x.sub(this.lamp.x));
      const ray = vec3(at.x.mul(2).sub(1).add(this.plain.z).div(this.plain.x), oneMinus(at.y.mul(2)).add(this.plain.w).div(this.plain.y), -1);
      const q = this.toShot.mul(vec4(this.world.mul(vec4(ray, 0)).xyz, 0)).toVar(), qz = q.z.negate().toVar();
      const uv = vec2(this.centre.x.add(q.x.div(max(qz, 1e-4)).mul(this.focal.x)), this.centre.y.sub(q.y.div(max(qz, 1e-4)).mul(this.focal.y))).toVar();
      const inside = step(0, min(min(uv.x, oneMinus(uv.x)), min(uv.y, oneMinus(uv.y)))).mul(step(1e-3, qz));
      col.assign(mix(col, texture(this.picture, uv).rgb, inside.mul(this.exact).mul(this.fade).mul(mix(this.behind, this.ahead, side))));
      // the lamp: a hard bright line, and its light spilling on the page
      const d = abs(at.x.sub(this.lamp.x));
      const glow = smoothstep(0.004, 0.0008, d).mul(1.2).add(smoothstep(0.10, 0, d).pow(2).mul(0.45)).mul(this.lamp.y);
      return vec4(col.add(vec3(0.72, 1.0, 0.94).mul(glow)), 1);
    })();
  }

  /** Whether the photo has something close to the lens, a person or a car's window frame, where the ground is `far` metres off. */
  hides(u: number, v: number, far: number): boolean {
    const t = this.near.value as THREE.DataTexture;
    if (t === this.flat) return false;
    const { data, width, height } = t.image, i = Math.floor(v * height) * width + Math.floor(u * width);
    const q = THREE.DataUtils.fromHalfFloat((data as unknown as Uint16Array)[i * 4]);
    // what was taken for the inside of a car, or somebody's shoulder, is left out of the picture of distances altogether
    return (q > 1 / 12 && q * far > 2) || (q === 0 && far < 40);
  }

  /** Bring back what `fit` found for the photo in hand. */
  refit(): void {
    this.rest.value = (this.current && this.rests.get(this.current)) ?? NONE;
    this.undo.value = (this.current && this.undone.get(this.current)) ?? UNTOUCHED;
  }

  /** How much brighter the photo is than the world, as light on the sensor: the ground decides, the sky has a say. In `isSky`, 1 is sky, 0 is
   *  not, and 2 is what the photographer had before the lens, which is no part of the place. */
  brighter(world: Uint8Array, isSky: Uint8Array, photo: Uint8ClampedArray): number {
    const lin = (v: number) => (v / 255) ** 2.2, mid = (im: ArrayLike<number>, s: number) => {
      const a: number[] = [];
      for (let i = 0; i < isSky.length; i++) if (isSky[i] === s) a.push(0.2126 * lin(im[i * 4]) + 0.7152 * lin(im[i * 4 + 1]) + 0.0722 * lin(im[i * 4 + 2]));
      a.sort((x, y) => x - y);
      return { n: a.length, v: Math.max(0.004, a[a.length >> 1] ?? 0.2) };
    };
    let sum = 0, w = 0;
    for (const s of [0, 1]) { const a = mid(world, s), b = mid(photo, s), k = a.n * (s ? 0.6 : 1); if (a.n > isSky.length * 0.04) { sum += Math.log(b.v / a.v) * k; w += k; } }
    return w ? Math.exp(sum / w) : 1;
  }

  /** Find the photo's edit, from small copies of the world and the photo seen from the same spot. `near` is 1 on land near by and 2 on water. */
  fit(world: Uint8Array, isSky: Uint8Array, photo: Uint8ClampedArray, near: Uint8Array): void {
    const of = (im: ArrayLike<number>, i: number) => [0, 1, 2].map((c) => im[i * 4 + c] / 255), mine: number[][] = [], its: number[][] = [];
    // how blue a sea or a river was that day the world does not know so well, and what stood before the lens it never saw
    for (let i = 0; i < isSky.length; i++) if (isSky[i] !== 2 && near[i] !== 2) { mine.push(of(world, i)); its.push(of(photo, i)); }
    const undo = plain(its, mine, !['low', 'none'].includes(this.current?.fit?.confidence ?? ''));
    this.undone.get(this.current!)?.dispose();
    this.undone.set(this.current!, (this.undo.value = table(undo)));
    const told = this.current?.sky;
    if (told && told.kind !== 'dusk') this.leave(world, isSky, photo, (this.sun.value as number) > -6 ? undo : (c) => c); // a scrap is too little to go by
  }

  /** What is still missing between the world's sky and the photo's, smoothed: carried on past the photo's edges, it hides them. */
  private leave(world: Uint8Array, isSky: Uint8Array, photo: Uint8ClampedArray, undo: (c: number[]) => number[]): void {
    const W = 96, H = isSky.length / W, v = new Float32Array(W * H * 4);
    for (let i = 0; i < W * H; i++) if (isSky[i] === 1) {
      undo([0, 1, 2].map((c) => photo[i * 4 + c] / 255)).forEach((x, c) => { v[i * 4 + c] = x - world[i * 4 + c] / 255; });
      v[i * 4 + 3] = 1;
    }
    const line = new Float32Array(Math.max(W, H) * 4), R = 6;
    for (let pass = 0; pass < 3; pass++) for (const [n, m, along, over] of [[W, H, 4, W * 4], [H, W, W * 4, 4]]) for (let j = 0; j < m; j++) {
      for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) {
        let s = 0;
        for (let k = Math.max(0, i - R); k <= Math.min(n - 1, i + R); k++) s += v[j * over + k * along + c];
        line[i * 4 + c] = s / (Math.min(n - 1, i + R) - Math.max(0, i - R) + 1);
      }
      for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) v[j * over + i * along + c] = line[i * 4 + c];
    }
    const px = new Uint16Array(W * H * 4);
    for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) px[i * 4 + c] = THREE.DataUtils.toHalfFloat(Math.min(0.3, Math.max(-0.3, v[i * 4 + c] / Math.max(v[i * 4 + 3], 0.04))));
    const t = new THREE.DataTexture(px, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    this.rests.get(this.current!)?.dispose();
    this.rests.set(this.current!, t);
    this.rest.value = t;
  }
}
