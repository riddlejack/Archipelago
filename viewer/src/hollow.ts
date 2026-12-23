// How much of the sky a place sees.
//
// Under an arch, a deck, a crown or a parked van it is dark because the sky is hidden there. The picture alone cannot tell: what hides
// the sky mostly stands outside it. So the world is drawn, depth only, from fifteen places in the sky, as the sun's shadow
// map is drawn from the sun: once finely for the ground close by, once coarsely for what stands further off. A point that lies deeper than
// one of these maps says is shut off from that part of the sky. The sixteenth looks from the sun, to tell which of a point's light is the
// sun's own: that light is none of the sky's, and what hides the sky takes nothing from it.
//
// What the hidden part would have sent is not all lost. In its place stands a wall or a vault with some light on it, the less, the more shut in it is itself.
//
// The maps are drawn one or two a frame, and only when the eye has gone some way: nothing they hold ever moves.
import * as THREE from 'three/webgpu';
import { abs, dot, float, fract, int, ivec2, max, min, mix, renderGroup, smoothstep, textureLoad, uniform, uniformArray, vec2, vec3 } from './nodes';
import { FOR_KEPT, FOR_THIRD } from './sun-maps';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Rings of the sky: how high each stands, degrees, how many look from it, and what share of the sky each of these stands for. */
const RINGS = [[12, 6, 0.407 / 6], [36, 5, 0.359 / 5], [64, 4, 0.234 / 4]];
const SIDE = 4, COUNT = SIDE * SIDE, SUN = COUNT - 1;
/** Metres from the middle to the edge of the fine maps and the coarse ones, and how far up toward the light they look for something in the way. */
const LEVELS = [{ half: 36, deep: 260 }, { half: 230, deep: 620 }];

export class Hollow {
  /** 0 for none of it, as by night, when lamps light what the sky does not */
  readonly amount = uniform(1).setGroup(renderGroup);
  /** what the sky sends, the ground, and the sun: the same three that light everything */
  readonly sky = uniform(new THREE.Vector3()).setGroup(renderGroup);
  readonly ground = uniform(new THREE.Vector3()).setGroup(renderGroup);
  readonly sun = uniform(new THREE.Vector3()).setGroup(renderGroup);
  /** draw all that is out of date at once, for a still */
  whole = false;
  /** how many maps have been drawn, for checking */
  drawn = 0;
  private readonly to: THREE.RenderTarget;
  private readonly cam = new THREE.OrthographicCamera();
  private readonly right: THREE.Vector4[] = [];
  private readonly up: THREE.Vector4[] = [];
  /** the way to each part of the sky, and its share */
  private readonly way: THREE.Vector4[] = [];
  /** the middle of each map; w is 1 once it holds something */
  private readonly mid: THREE.Vector4[] = [];
  private readonly uRight: N;
  private readonly uUp: N;
  private readonly uWay: N;
  private readonly uMid: N;
  private readonly reversed = uniform(0);
  private readonly stale = new Set<number>();
  private readonly eye = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3();

  constructor(private readonly size = 512) {
    const d = new THREE.DepthTexture(size * SIDE * LEVELS.length, size * SIDE);
    d.minFilter = d.magFilter = THREE.NearestFilter;
    this.to = new THREE.RenderTarget(size * SIDE * LEVELS.length, size * SIDE, { format: THREE.RedFormat, depthTexture: d });
    let turn = 0.4;
    for (const [high, many, share] of RINGS) {
      for (let i = 0; i < many; i++) {
        const a = turn + (i / many) * Math.PI * 2, e = (high * Math.PI) / 180;
        this.way.push(new THREE.Vector4(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e), share));
      }
      turn += 0.7;
    }
    this.way.push(new THREE.Vector4(0, 1, 0, 0));
    for (let i = 0; i < COUNT; i++) { this.right.push(new THREE.Vector4()); this.up.push(new THREE.Vector4()); this.face(i); }
    for (let i = 0; i < COUNT * LEVELS.length; i++) this.mid.push(new THREE.Vector4());
    const list = (v: THREE.Vector4[]) => (uniformArray as N)(v, 'vec4').setGroup(renderGroup);
    [this.uRight, this.uUp, this.uWay, this.uMid] = [list(this.right), list(this.up), list(this.way), list(this.mid)];
  }

  private face(i: number): void {
    const d = this.way[i], r = new THREE.Vector3(d.z, 0, -d.x);
    if (r.lengthSq() < 1e-6) r.set(1, 0, 0);
    r.normalize();
    const u = new THREE.Vector3(d.x, d.y, d.z).cross(r);
    this.right[i].set(r.x, r.y, r.z, 0);
    this.up[i].set(u.x, u.y, u.z, 0);
  }

  /** Say where the eye and the sun are. */
  aim(camera: THREE.Camera, sun: THREE.Vector3): void {
    const w = this.way[SUN];
    if (Math.abs(w.x * sun.x + w.y * sun.y + w.z * sun.z) < 0.99996) {
      w.set(sun.x, sun.y, sun.z, 0);
      this.face(SUN);
      LEVELS.forEach((_, l) => this.stale.add(l * COUNT + SUN));
    }
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.ahead.setFromMatrixColumn(camera.matrixWorld, 2).negate();
    this.ahead.y *= 0.3;
    LEVELS.forEach(({ half }, l) => {
      const c = this.eye.clone().addScaledVector(this.ahead, half * 0.6);
      for (let i = 0; i < COUNT; i++) { const m = this.mid[l * COUNT + i]; if (!m.w || c.distanceTo(m as unknown as THREE.Vector3) > half * 0.25) this.stale.add(l * COUNT + i); }
    });
  }

  /** What stands there has changed. */
  again(): void { for (let i = 0; i < COUNT * LEVELS.length; i++) this.stale.add(i); }

  /** Draw what is out of date; called while the sun's own maps are drawn, when every material is set to say only how deep it lies. `clear` is a sheet at the greatest depth. */
  draw(renderer: THREE.WebGPURenderer, scene: THREE.Scene, clear: THREE.Scene, flat: THREE.Camera): void {
    if (!this.stale.size || !this.amount.value) return;
    const { cam, to, size } = this, back = renderer.getRenderTarget(), how = renderer.getRenderObjectFunction(), reversed = !!renderer.reversedDepthBuffer;
    this.reversed.value = reversed ? 1 : 0;
    cam.layers.set(0);
    cam.layers.enable(FOR_KEPT);
    cam.layers.enable(FOR_THIRD);
    renderer.setRenderTarget(to);
    if (!this.drawn) renderer.clear();
    // the first time round they are all wanted, and then the fine ones before the coarse
    const now = [...this.stale].sort((a, b) => a - b).slice(0, this.whole || this.drawn < COUNT * LEVELS.length ? undefined : 1);
    for (const k of now) {
      const l = Math.floor(k / COUNT), i = k % COUNT, { half, deep } = LEVELS[l], d = this.way[i], r = this.right[i], u = this.up[i], m = this.mid[k];
      const c = this.eye.clone().addScaledVector(this.ahead, half * 0.6), texel = (2 * half) / size;
      // on a grid of its own pixels, so that nothing crawls when it is drawn again
      const x = Math.round((c.x * r.x + c.y * r.y + c.z * r.z) / texel) * texel, y = Math.round((c.x * u.x + c.y * u.y + c.z * u.z) / texel) * texel, z = c.x * d.x + c.y * d.y + c.z * d.z;
      m.set(r.x * x + u.x * y + d.x * z, r.y * x + u.y * y + d.y * z, r.z * x + u.z * y + d.z * z, 1);
      cam.position.set(m.x + d.x * deep, m.y + d.y * deep, m.z + d.z * deep);
      cam.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r as unknown as THREE.Vector3, u as unknown as THREE.Vector3, d as unknown as THREE.Vector3));
      cam.left = cam.bottom = -half;
      cam.right = cam.top = half;
      cam.near = 0;
      cam.far = deep * 2;
      cam.coordinateSystem = renderer.coordinateSystem;
      (cam as unknown as { _reversedDepth: boolean })._reversedDepth = reversed;
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      to.viewport.set(((i % SIDE) + l * SIDE) * size, Math.floor(i / SIDE) * size, size, size);
      renderer.setRenderObjectFunction(null);
      renderer.render(clear, flat);
      renderer.setRenderObjectFunction(how);
      renderer.render(scene, cam);
      this.stale.delete(k);
      this.drawn++;
    }
    renderer.setRenderTarget(back);
  }

  /** 1 where p, lifted off its face n, sees that part of the sky, 0 where something stands before it. Past the maps nothing is known, and it does. */
  private sees(i: number, p: N, n: N, noise: N): N {
    const d = this.uWay.element(i).xyz, r = this.uRight.element(i).xyz, u = this.uUp.element(i).xyz;
    const [fine, coarse] = LEVELS.map(({ half, deep }, l) => {
      const texel = (2 * half) / this.size, m = this.uMid.element(l * COUNT + i), q = p.add(n.mul(texel * 1.3)).sub(m.xyz).toVar();
      const at = vec2(dot(q, r), dot(q, u)).add(noise.sub(0.5).mul(texel)).div(half).toVar();
      return { at, w: dot(q, d).toVar(), out: max(abs(at.x), abs(at.y)), deep, l };
    });
    const near = fine.out.lessThan(0.985).toVar(), at = near.select(fine.at, coarse.at).toVar();
    const uv = vec2(at.x.mul(0.5).add(0.5).add((i % SIDE)).add(near.select(0, SIDE)), at.y.mul(-0.5).add(0.5).add(Math.floor(i / SIDE))).mul(this.size).toVar();
    const raw = textureLoad(this.to.depthTexture!, ivec2(int(uv.x), int(uv.y)), int(0)).r, deep = mix(raw, float(1).sub(raw), this.reversed);
    const w = near.select(fine.w, coarse.w), far = near.select(float(fine.deep), float(coarse.deep));
    return max(w.greaterThan(far.sub(deep.mul(far).mul(2)).sub(0.04)).select(1, 0), smoothstep(0.85, 0.97, coarse.out));
  }

  /**
   * For a place p with its face toward n: what is `left` of its light, and what comes `back` off the walls in place of the sky they hide.
   * `noise` is two numbers of the pixel's own.
   */
  over(p: N, n: N, noise: N): { left: N; back: N } {
    const all = float(0).toVar(), open = float(0).toVar(), most = float(0).toVar(), round = float(0).toVar();
    // what faces down is lit off the ground, and how light the ground is there is asked from a little way below
    const from = p.add(vec3(0, min(n.y, 0).mul(1.2), 0)).toVar(), down = smoothstep(-0.2, -0.6, n.y).toVar();
    for (let i = 0; i < SUN; i++) {
      const d = this.uWay.element(i), c = dot(n, d.xyz).toVar(), s = this.sees(i, from, n, fract(noise.add(vec2(i * 0.7549, i * 0.5698)))).toVar();
      all.addAssign(max(c, 0).mul(d.w));
      open.addAssign(max(c, 0).mul(d.w).mul(s));
      const g = d.y.mul(d.w).mul(max(smoothstep(0, 0.15, c), down));
      most.addAssign(g);
      round.addAssign(g.mul(s));
    }
    const seen = open.div(max(all, 1e-3)).toVar(), about = round.div(max(most, 1e-3)).toVar(), up = n.y.mul(0.5).add(0.5);
    const lum = (v: N) => dot(v, vec3(0.2126, 0.7152, 0.0722));
    const S = lum(this.sky).mul(up).toVar(), G = lum(this.ground).mul(up.oneMinus()).toVar();
    const way = this.uWay.element(SUN).xyz, straight = lum(this.sun).div(Math.PI).mul(max(dot(n, way), 0)).toVar();
    straight.mulAssign(this.sees(SUN, p, n, noise));
    const left = S.mul(seen).add(G.mul(about)).add(straight).div(max(S.add(G).add(straight), 1e-6));
    return { left: mix(float(1), left, this.amount), back: this.ground.mul(up.mul(seen.oneMinus()).mul(about)).mul(this.amount) };
  }
}
