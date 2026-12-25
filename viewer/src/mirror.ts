// What still water mirrors, drawn once more from under it: the world as the eye's own image below the surface sees it, cut off at the
// water's level. A march along the picture on screen (water.ts) can only find what the picture shows; the top of a hill whose foot is
// in view, a wall that faces away, all that stands beside the frame, are only here.
//
// It is drawn small, and not every frame. A ray from the water is followed into it by its depth, a few steps toward where it lands, so
// the picture holds for waves, for water a little above or below the level, and for an eye that has moved on a bit since.
//
// It used to cost as much as the frame itself, in every third frame on the move. So the ground has patches of its own for it, coarser,
// only where the mirror looks, and none of the bed (terrain.ts `glass`), and grass, which stands lower than a wave is wide, is left out.
import * as THREE from 'three/webgpu';
import { alike } from './alike';
import { FOR_MIRROR, MOVERS, NEARBY } from './sun-maps';
import { Break, Fn, If, Loop, atan, dot, cameraPosition, float, int, length, renderGroup, select, texture, uniform, uniformArray, vec2, vec3, vec4 } from './nodes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** What a camera sees beside its own view: left on `camera.userData.also` for whatever chooses what to draw. */
export interface Also { dir: THREE.Vector3; cos: number; view: THREE.Frustum }

/** Is a ball in the mirror's view? `x, y, z` from the eye, which is near enough: what is far off looks the same from both. */
export const alsoSeen = (a: Also | undefined, x: number, y: number, z: number, far: number, r: number): boolean => !!a && x * a.dir.x + y * a.dir.y + z * a.dir.z > a.cos * far - r;

/** pixels, at most, a side */
const MOST = 1100;
/** how far past the view it reaches, as a share of it, for turns of the head and for waves */
const ROOM = 0.14;
/** above this the water is a map */
const HIGH = 700;

export class Mirror {
  private readonly target = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 0, depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  private readonly camera = new THREE.PerspectiveCamera();
  private readonly way = uniform(new THREE.Matrix4()).setGroup(renderGroup) as N;
  private readonly back = uniform(new THREE.Matrix4()).setGroup(renderGroup) as N;
  /** 1 while there is a picture to look in */
  readonly on = uniform(0).setGroup(renderGroup) as N;
  readonly level = uniform(0).setGroup(renderGroup) as N;
  private readonly half = uniform(1).setGroup(renderGroup) as N; // half its height, as a tangent
  private readonly slim = uniform(1).setGroup(renderGroup) as N; // its height over its width
  private readonly was = { p: new THREE.Vector3(1e9, 0, 0), q: new THREE.Quaternion(), fov: 0, t: -1e9, frame: -1e9 };
  private readonly also: Also = { dir: new THREE.Vector3(), cos: 1, view: new THREE.Frustum() };
  private readonly tan = new THREE.Vector2(1, 1);
  private frame = 0;
  private due = false;
  /** how far above what still water would mirror it reaches, radians: a ripple's face leans back, and between towers finds a wall there and no sky */
  over = 0.10;
  private readonly m = new THREE.Matrix4();
  private readonly plane = new THREE.Vector4();
  private readonly tops: N;

  /** `tops`: how high the land stands over the water, round the compass (water-waves.ts) */
  constructor(private readonly renderer: THREE.WebGPURenderer, tops: THREE.Vector4[]) {
    this.tops = (uniformArray as N)(tops, 'vec4').setGroup(renderGroup);
    this.target.texture.anisotropy = 8;
    const d = (this.target.depthTexture = new THREE.DepthTexture(1, 1));
    d.type = renderer.reversedDepthBuffer ? THREE.FloatType : THREE.UnsignedIntType;
    this.camera.updateProjectionMatrix = () => this.project();
    for (const l of [MOVERS, NEARBY, FOR_MIRROR]) this.camera.layers.enable(l); // people, cars, the plants close by, and the ground as it is drawn here
  }

  /** Before anything chooses what to draw: whether the mirror will be drawn this frame, and where it looks. `level` is null with no water in view. */
  plan(eye: THREE.PerspectiveCamera, level: number | null, still: boolean): void {
    this.frame++;
    const h = level === null ? -1 : eye.position.y - level;
    if (level === null || h < 0.03 || h > HIGH || !this.aim(eye, level, h)) { this.on.value = 0; this.was.t = -1e9; eye.userData.also = undefined; this.due = false; return; }
    eye.userData.also = this.also;
    // a step that shows is one of a few hundredths of the way to what is mirrored, and that is seldom nearer than the eye is high
    const w = this.was, now = performance.now(), moved = w.p.distanceTo(eye.position), turned = w.q.angleTo(eye.quaternion);
    const stale = moved > Math.max(0.3, h * 0.12) || turned > 0.05 || Math.abs(w.fov - eye.fov) > 0.4 || now - w.t > 700 || this.level.value !== level;
    this.due = still || (stale && (this.frame - w.frame > 2 || turned > 0.12 || moved > Math.max(3, h)));
    if (!this.due) return;
    w.p.copy(eye.position); w.q.copy(eye.quaternion); w.fov = eye.fov; w.t = now; w.frame = this.frame;
    this.level.value = level;
  }

  /** Point it at what the water in view can mirror. False if no water is. */
  private aim(eye: THREE.PerspectiveCamera, level: number, h: number): boolean {
    eye.updateMatrixWorld();
    const c = this.camera, P = eye.projectionMatrix.elements, d = new THREE.Vector3(), all: THREE.Vector3[] = [];
    let low = 9, high = -9, x = 0, z = 0;
    const S = 8, dip = 0.02 + Math.min(0.03, Math.sqrt(h) * 4e-4);
    for (let i = 0; i <= S; i++) for (let j = 0; j <= S; j++) {
      const u = ((i / S) * 2 - 1) * (1 + ROOM), v = ((j / S) * 2 - 1) * (1 + ROOM);
      d.set((u + P[8]) / P[0], (v + P[9]) / P[5], -1).transformDirection(eye.matrixWorld);
      if (d.y > dip) continue;
      const e = Math.min(1.25, Math.max(-0.01, Math.asin(-d.y))), l = Math.hypot(d.x, d.z);
      if (l < 1e-3) continue;
      for (const up of [e, e + this.over]) all.push(new THREE.Vector3((d.x / l) * Math.cos(up), Math.sin(up), (d.z / l) * Math.cos(up)));
      low = Math.min(low, e); high = Math.max(high, e + this.over); x += d.x / l; z += d.z / l;
    }
    const l = Math.hypot(x, z);
    if (all.length < 6 || l < 1e-3) return false;
    const mid = (low + high) / 2;
    c.position.set(eye.position.x, 2 * level - eye.position.y, eye.position.z);
    c.up.set(0, 1, 0);
    c.lookAt(d.set((x / l) * Math.cos(mid), Math.sin(mid), (z / l) * Math.cos(mid)).add(c.position));
    c.near = eye.near; c.far = eye.far;
    c.updateMatrixWorld();
    let a = 0.05, b = 0.05;
    for (const q of all) { q.transformDirection(c.matrixWorldInverse); const w = Math.max(0.2, -q.z); a = Math.max(a, Math.abs(q.x) / w); b = Math.max(b, Math.abs(q.y) / w); }
    this.tan.set(Math.min(a, 3.5), Math.min(b, 3.5));
    this.half.value = this.tan.y;
    c.fov = (Math.atan(this.tan.y) * 360) / Math.PI;
    c.aspect = this.tan.x / this.tan.y;
    this.plane.set(0, 1, 0, 0).applyMatrix4(this.m.copy(c.matrixWorldInverse).setPosition(0, 0, 0));
    this.plane.w = c.position.y - level + 0.12;
    c.coordinateSystem = eye.coordinateSystem;
    (c as unknown as { _reversedDepth: boolean })._reversedDepth = eye.reversedDepth;
    c.updateProjectionMatrix();
    this.also.dir.set(0, 0, -1).transformDirection(c.matrixWorld);
    this.also.cos = Math.cos(Math.min(Math.PI, Math.atan(Math.hypot(this.tan.x, this.tan.y)) + 0.05));
    this.also.view.setFromProjectionMatrix(this.m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, c.reversedDepth);
    return true;
  }

  /** Straight ahead, with the water for its near plane. */
  private project(): void {
    const c = this.camera, { x, y } = this.tan, n = c.near, M = c.projectionMatrix;
    M.makePerspective(-x * n, x * n, y * n, -y * n, n, c.far, c.coordinateSystem, c.reversedDepth);
    if (c.reversedDepth) {
      // depth 1 on the plane, falling away from it, and still above 0 at the frame's farthest corner
      const q = this.plane, k = 0.98 / Math.max(0.02, Math.abs(q.x) * x + Math.abs(q.y) * y - q.z), e = M.elements;
      e[2] = -k * q.x; e[6] = -k * q.y; e[10] = -1 - k * q.z; e[14] = -k * q.w;
    }
    c.projectionMatrixInverse.copy(M).invert();
  }

  /** What it is about to see, and from which level up; null in a frame that does not draw it. */
  get sees(): { view: THREE.Frustum; level: number } | null { return this.due ? { view: this.also.view, level: this.level.value } : null; }

  /** Draw it, if it is due. `with_` is the way the frame's own pass sees materials, so that none is built twice. */
  draw(scene: THREE.Scene, hide: THREE.Object3D[], height: number, clear: THREE.Color, with_: unknown): void {
    if (!this.due) return;
    this.due = false;
    const r = this.renderer , c = this.camera, shown = hide.map((o) => o.visible);
    const H = Math.max(64, Math.min(MOST, Math.round(height * 0.6))), W = Math.min(MOST * 1.6, Math.round(H * Math.min(3, Math.max(0.5, c.aspect))));
    if (Math.abs(this.target.width - W) > 24 || Math.abs(this.target.height - H) > 24) this.target.setSize(W, H);
    this.slim.value = this.tan.y / this.tan.x;
    this.way.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    this.back.value.copy(this.way.value).invert();
    const lights: { shadow: THREE.LightShadow; auto: boolean }[] = [];
    // the shadows are the frame's own: they are where they are, whoever looks
    scene.traverseVisible((o) => { const s = (o as THREE.DirectionalLight).shadow; if ((o as THREE.Light).isLight && s) { lights.push({ shadow: s, auto: s.autoUpdate }); s.autoUpdate = false; } });
    const old = r.getRenderTarget(), context = r.contextNode, bg = scene.background;
    for (const o of hide) o.visible = false;
    scene.background = clear;
    if (with_) r.contextNode = with_ as typeof context;
    r.setRenderTarget(this.target);
    alike(r, this.target, () => r.render(scene, c));
    r.setRenderTarget(old);
    r.contextNode = context;
    scene.background = bg;
    hide.forEach((o, i) => { o.visible = shown[i]; });
    for (const l of lights) l.shadow.autoUpdate = l.auto;
    this.on.value = 1;
  }

  /** Does anything stand where a ray from p toward d would come, near, farther or far off? 1 or 0, for three looks, where `find` takes nine. */
  any(p: N, d: N): N {
    const reversed = this.renderer.reversedDepthBuffer;
    return Fn(() => {
      const yes = float(0).toVar();
      Loop({ start: int(0), end: int(3), type: 'int', name: 'n' }, ({ n }: N) => {
        const q = this.way.mul(vec4(p.add(d.mul(float(60).mul(float(9).pow(float(n))))), 1)).toVar(), s = q.xy.div(q.w).toVar();
        If(q.w.greaterThan(0).and(s.x.abs().lessThan(0.998)).and(s.y.abs().lessThan(0.998)), () => {
          const raw = texture(this.target.depthTexture!, vec2(s.x.mul(0.5).add(0.5), float(0.5).sub(s.y.mul(0.5)))).r.toVar();
          If(reversed ? raw.greaterThan(1e-7) : raw.lessThan(1 - 1e-7), () => { yes.assign(1); Break(); });
        });
      });
      return yes;
    })();
  }

  /** What the ray from p toward d meets: its colour, and 1; or 0 where that is the sky or out of the picture. `far` is where to look first,
   *  metres, and is left at where it was found. The ray stands for all within `wide` of it, radians across and up and down:
   *  a wall of windows far behind the water is then one gray, and a pile's foot at the waterline as sharp as it is. From water far off (`yon`) what stands
   *  within a few metres of it is less than a pixel away, and fewer looks do. */
  find(p: N, d: N, far: N, wide: N, yon = false): N {
    const reversed = this.renderer.reversedDepthBuffer, gl = !!(this.renderer.backend as unknown as { isWebGLBackend?: boolean }).isWebGLBackend;
    return Fn(() => {
      const at = vec2(0).toVar(), raw = float(0).toVar(), sure = float(0).toVar(), out = vec4(0).toVar();
      const none = (v: N) => (reversed ? v.lessThanEqual(1e-7) : v.greaterThanEqual(1 - 1e-7));
      const there = () => ((w: N) => w.xyz.div(w.w))(this.back.mul(vec4(at.x.mul(2).sub(1), float(1).sub(at.y.mul(2)), gl && !reversed ? raw.mul(2).sub(1) : raw, 1))), along = () => dot(there().sub(p), d);
      // The nearest thing the ray runs into comes first: looked for from the far end alone, the broad foot of a pier is passed over for the sky
      // that stands above it. So a few looks outward, each some twice as far as the last, before it is followed in.
      const met = float(0).toVar();
      Loop({ start: int(0), end: int(yon ? 4 : 6), type: 'int', name: 'n' }, ({ n }: N) => {
        const f = float(yon ? 11 : 4).mul(float(yon ? 3.1 : 2.3).pow(float(n))).toVar(), q = this.way.mul(vec4(p.add(d.mul(f)), 1)).toVar(), s = q.xy.div(q.w).toVar();
        If(q.w.greaterThan(0).and(s.x.abs().lessThan(0.998)).and(s.y.abs().lessThan(0.998)), () => {
          at.assign(vec2(s.x.mul(0.5).add(0.5), float(0.5).sub(s.y.mul(0.5))));
          raw.assign(texture(this.target.depthTexture!, at).r); // (no .level(): three 0.186 takes four numbers from it for one)
          met.assign(along());
          If(none(raw).not().and(met.greaterThan(0.3)).and(met.lessThan(f)), () => { far.assign(met); Break(); });
        });
      });
      const last = yon ? 1 : 2;
      for (let k = 0; k <= last; k++) {
        const q = this.way.mul(vec4(p.add(d.mul(far)), 1)).toVar(), s = q.xy.div(q.w).toVar();
        at.assign(vec2(s.x.mul(0.5).add(0.5), float(0.5).sub(s.y.mul(0.5))));
        sure.assign(q.w.greaterThan(0).and(s.x.abs().lessThan(0.998)).and(s.y.abs().lessThan(0.998)).select(1, 0));
        raw.assign(texture(this.target.depthTexture!, at).r);
        if (k === last) break;
        const w = this.back.mul(vec4(s, gl && !reversed ? raw.mul(2).sub(1) : raw, 1)).toVar();
        far.assign(none(raw).select(float(2e4), dot(w.xyz.div(w.w).sub(p), d).max(0.02)));
      }
      // Where the water stands a little over the mirror's own level, a bar on the way there shows from below. It is no part of what is
      // mirrored: look where the ray goes in the end, and if the bar stands there too just over it.
      If(far.lessThan(0.03).or(sure.lessThan(0.5)), () => {
        const q = this.way.mul(vec4(p.add(d.mul(400)), 1)).toVar(), s = q.xy.div(q.w).toVar();
        sure.assign(q.w.greaterThan(0).and(s.x.abs().lessThan(0.998)).and(s.y.abs().lessThan(0.998)).select(1, 0));
        at.assign(vec2(s.x.mul(0.5).add(0.5), float(0.5).sub(s.y.mul(0.5))));
        raw.assign(texture(this.target.depthTexture!, at).r);
        Loop({ start: int(0), end: int(4), type: 'int' }, () => {
          If(none(raw).or(along().greaterThan(0)), () => { Break(); });
          at.y.subAssign(float(0.011).div(this.half));
          raw.assign(texture(this.target.depthTexture!, at).r);
        });
      });
      // A wave's steep side looks up higher than the picture goes. Where a wall stands at its upper edge that wall goes on, a hill's as high as the survey
      // has it: before a cliff the pool shone with a sky nobody could see from it, and the white of a fall was lost in that.
      If(sure.lessThan(0.5).and(d.y.greaterThan(0)), () => {
        const flat = length(d.xz).max(0.02).toVar(), q = this.way.mul(vec4(p.add(d.mul(400)), 1)).toVar(), s = q.xy.div(q.w).toVar(), e = this.way.mul(vec4(p.add(vec3(d.x, 0, d.z).div(flat).mul(400)), 1)).toVar(), x = e.x.div(e.w).toVar();
        If(e.w.greaterThan(0).and(x.abs().lessThan(1.6)).and(q.w.lessThan(0).or(s.y.greaterThan(0.998))), () => {
          at.assign(vec2(x.clamp(-0.995, 0.995).mul(0.5).add(0.5), 0.004));
          raw.assign(texture(this.target.depthTexture!, at).r);
          If(none(raw).not(), () => {
            const off = length(there().xz.sub(p.xz)).toVar(), way = atan(d.z, d.x).div(Math.PI * 2).add(1).fract().mul(64).toVar(), part = int(way.floor().min(63)), v = this.tops.element(part.div(4)), k = part.mod(4);
            const top = select(k.equal(0), v.x, select(k.equal(1), v.y, select(k.equal(2), v.z, v.w)));
            If(off.mul(d.y).lessThan(top.mul(flat)).or(q.w.greaterThan(0).and(s.y.lessThan(2.5)).and(x.abs().lessThan(0.998))), () => { far.assign(off.div(flat)); sure.assign(1); });
          });
        });
      });
      const size = far.div(far.add(length(p.sub(cameraPosition)))).div(this.half.mul(2)).toVar();
      If(sure.greaterThan(0.5).and(none(raw).not()), () => { out.assign(vec4(texture(this.target.texture, at).grad(vec2(wide.x.mul(size).mul(this.slim), 0), vec2(0, wide.y.mul(size))).rgb.min(vec3(60)), 1)); });
      // in the picture, but nothing there: that is the sky, and no reason to look elsewhere
      out.w.assign(out.w.add(sure.mul(2)));
      return out;
    })();
  }

  dispose(): void { this.target.dispose(); }
}
