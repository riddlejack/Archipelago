// What the sun does to a lens: a bloom of light round it, and the faint star its blades draw. Gone when something stands before it.
import * as THREE from 'three/webgpu';
import { Fn, If, abs, atan, clamp, cos, dot, float, max, min, normalize, oneMinus, pow, renderGroup, rtt, select, smoothstep, sqrt, uniform, varying, vec2, vec3, vec4 } from './nodes';
import { metres } from './photo';
import type { Clouds } from './clouds';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export class Glare {
  readonly amount = uniform(1).setGroup(renderGroup);
  private readonly light = uniform(new THREE.Vector3()).setGroup(renderGroup);
  private readonly way = uniform(new THREE.Vector3(0, 1, 0)).setGroup(renderGroup);
  private readonly inView = uniform(new THREE.Vector3(0, 0, 1)).setGroup(renderGroup);
  private readonly proj = uniform(new THREE.Vector4(1, 1, 0, 0)).setGroup(renderGroup);
  private readonly nf = uniform(new THREE.Vector3(0.3, 160000, 1)).setGroup(renderGroup);

  constructor(private readonly low: Clouds) {}

  /** `colour` is linear light before the tone curve, `depth` the scene's raw depth as a texture node. */
  over(colour: N, at: N, depth: N): N {
    // how much of the sun shows: asked once a frame, not once a pixel
    const shows = rtt(Fn(() => {
      const s = this.inView, z = max(s.z.negate(), 1e-3), mid = vec2(s.x.div(z).mul(this.proj.x).sub(this.proj.z), s.y.div(z).mul(this.proj.y).sub(this.proj.w).negate()).mul(0.5).add(0.5).toVar();
      const sum = float(0).toVar();
      for (let i = 0; i < 16; i++) {
        const r = 0.0052 * Math.sqrt((i + 0.5) / 16) * 0.5, a = i * 2.399963;
        const q = mid.add(vec2(this.proj.x.mul(Math.cos(a) * r), this.proj.y.mul(Math.sin(a) * r)));
        sum.addAssign(select(metres(depth.sample(clamp(q, 0.001, 0.999)).r, this.nf.x, this.nf.y, this.nf.z).greaterThan(5e7), 1, 0).div(16));
      }
      const out = max(abs(mid.x.sub(0.5)), abs(mid.y.sub(0.5)));
      return vec4(sum.mul(this.low.at(this.way).a).mul(smoothstep(0.62, 0.5, out)).mul(select(s.z.lessThan(0), 1, 0)), 0, 0, 1);
    })(), 1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    // read at the corners of the screen: the pass that shows the world is at the limit of sixteen pictures a pixel (WebGPU)
    const part = varying(shows.sample(vec2(0.5)).level(0).r) as N;
    return Fn(() => {
      const c = vec4(colour).toVar(), sun = part.mul(this.amount).toVar();
      If(sun.greaterThan(0.0001), () => {
      const x = at.x.mul(2).sub(1).add(this.proj.z).div(this.proj.x), y = oneMinus(at.y.mul(2)).add(this.proj.w).div(this.proj.y);
      const d = normalize(vec3(x, y, -1)), a2 = max(oneMinus(dot(d, this.inView)).mul(2 * 57.3 * 57.3), 0).toVar(); // degrees from the sun, squared
      const z = max(this.inView.z.negate(), 1e-3), turn = atan(y.sub(this.inView.y.div(z)), x.sub(this.inView.x.div(z)));
      const star = pow(abs(cos(turn.mul(3).add(0.35))), 90).mul(0.7).add(pow(abs(cos(turn.mul(7).add(1.1))), 40).mul(0.18));
      const veil = float(0.34).div(a2.add(0.25)).add(float(0.012).div(sqrt(a2).add(1))).add(star.mul(float(0.16).div(a2.add(sqrt(a2)).add(0.4))));
      c.rgb.addAssign(this.light.mul(min(veil, 2)).mul(sun));
      });
      return c;
    })();
  }

  /** Call each frame, before drawing. */
  update(camera: THREE.PerspectiveCamera, sun: THREE.Vector3, light: THREE.Vector3, reversed: boolean): void {
    const p = camera.projectionMatrix.elements;
    this.proj.value.set(p[0], p[5], p[8], p[9]);
    this.nf.value.set(camera.near, camera.far, reversed ? 1 : 0);
    this.way.value.copy(sun);
    this.inView.value.copy(sun).transformDirection(camera.matrixWorldInverse);
    this.light.value.copy(light);
  }
}
