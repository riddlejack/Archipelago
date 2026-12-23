// Falling water: the sheets the builder let go over each brink (photocopy/falls.py), with the seconds since the lip at every
// point. Whatever is drawn at (across, seconds) moves with the water, slow and glassy at the brink, torn and quick below.
// Where it lands it throws up spray, which the wind takes, and which bends the sun into a bow when the sun is behind you.
import * as THREE from 'three/webgpu';
import {
  Fn, If, Discard, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, dot, exp, float, fract, length, max, min, mix, normalize, oneMinus, positionWorld,
  renderGroup, screenUV, smoothstep, texture, uniform, varying, varyingProperty, vec2, vec3, vec4,
} from './nodes';
import type { Source } from './load';
import { mulberry, noiseTexture } from './noise';
import type { Sky } from './sky';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface FallsDoc { verts: string; index: string; each: { name: string | null; foot: number[]; way: number[]; high: number; wide: number }[] }

export class Falls {
  readonly group = new THREE.Group();
  private readonly clock = uniform(0).setGroup(renderGroup);

  constructor(private readonly sky: Sky, private readonly viewZ: (at: N) => N) {}

  static async load(src: Source, d: FallsDoc, sky: Sky, viewZ: (at: N) => N): Promise<Falls> {
    const f = new Falls(sky, viewZ), [v, i] = await Promise.all([src.bin(d.verts), src.bin(d.index)]);
    const g = new THREE.BufferGeometry(), b = new THREE.InterleavedBuffer(new Float32Array(v), 8);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(b, 3, 0));
    g.setAttribute('sheet', new THREE.InterleavedBufferAttribute(b, 4, 3)); // metres across, seconds, in the air, in from the side
    g.setAttribute('along', new THREE.InterleavedBufferAttribute(b, 1, 7));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(i), 1));
    g.computeVertexNormals();
    const water = new THREE.Mesh(g, f.water());
    water.renderOrder = 6;
    f.group.frustumCulled = false; // whoever looks among the water's own meshes for a surface to float on passes this by
    f.group.add(water, f.spray(d));
    return f;
  }

  update(t: number): void { this.clock.value = t; }

  /** What a cloud of drops takes from the whole sky and the ground about it: paler than straight up, and never dark by day. */
  private round(): N {
    const up = this.sky.clear(vec3(0.01, 1, 0)).toVar(), low = this.sky.clear(normalize(vec3(0.8, 0.35, 0.5))).toVar();
    return mix(up, low, 0.5).mul(vec3(1.0, 0.96, 0.90)).mul(1.5).add(this.sky.key.mul(max(this.sky.sunDir.y, 0)).mul(0.05));
  }

  /** White water in the open: lit on both sides, since light goes in at one and comes out at the other. */
  private lit(P: N, n: N): N {
    const sky = this.sky, sunny = sky.shade ? sky.shade.at(P) : float(1), nl = dot(n, sky.sunDir);
    return sky.key.mul(sunny).mul(max(nl, nl.negate().mul(0.6)).mul(0.62).add(0.30)).mul(smoothstep(-0.02, 0.06, sky.sunDir.y)).add(this.round().mul(1.7)).div(Math.PI);
  }

  private water(): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const S = varying(attribute('sheet', 'vec4')) as N, down = varying(attribute('along', 'float')) as N, nor = varying(attribute('normal', 'vec3')) as N;
    // the rock behind is craggier than the survey the sheet was let down over: seen from here it is where it is, but a few metres nearer
    m.vertexNode = Fn(() => {
      const p = (attribute('position', 'vec3') as N).toVar(), to = cameraPosition.sub(p).toVar(), d = length(to).toVar();
      return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p.add(to.div(d).mul(min(d.mul(0.06), 5))), 1));
    })();
    m.colorNode = Fn(() => {
      const u = S.x.toVar(), t = S.y.toVar(), at = t.sub(this.clock).toVar(), n = (x: number, y: number, o: number) => texture(noiseTexture(), vec2(u.div(x).add(o), at.mul(y).add(o * 1.7))).toVar();
      // it goes over in tongues, comes apart into strands, and falls in bursts whose fronts are sharper than their tails
      const a = n(23, 0.21, 0.13), b = n(7.1, 0.47, 0.41), c = n(2.3, 0.9, 0.77);
      const strand = a.r.mul(0.30).add(b.g.mul(0.38)).add(c.b.mul(0.32)).toVar(), torn = smoothstep(0.05, 1.3, t).toVar();
      const rock = oneMinus(S.z).toVar();
      const side = smoothstep(0, 0.55, S.w.add(b.r.sub(0.5).mul(0.5))).toVar();
      const need = mix(float(0.12), float(0.34), torn).add(oneMinus(side).mul(0.35)).add(rock.mul(torn).mul(0.05));
      const body = smoothstep(need.sub(0.16), need.add(0.20), strand).mul(mix(float(0.75), float(0.97), torn)).toVar();
      const veil = side.mul(0.62).mul(torn);
      const alpha = max(body, veil).mul(smoothstep(0, 0.12, side)).mul(smoothstep(0, 0.02, down)).mul(smoothstep(1.0, 0.985, down)).toVar();
      If(alpha.lessThan(0.01), () => { Discard(); });
      const white = this.lit(positionWorld, normalize(nor)).mul(strand.mul(0.95).add(0.36).min(1.02)).mul(0.80).toVar();
      // whole water at the brink is dark and green, and shows the sky
      const glass = this.sky.clear(vec3(0.01, 1, 0)).mul(vec3(0.10, 0.17, 0.17));
      return vec4(mix(glass, white, smoothstep(0.02, 0.5, t.add(strand.sub(0.5).mul(0.6)))), alpha);
    })();
    return m;
  }

  private spray(d: FallsDoc): THREE.Object3D {
    const r = mulberry(5), at: number[] = [], how: number[] = [], seed: number[] = [];
    for (const f of d.each) {
      const might = Math.min(f.high, 90) * Math.sqrt(f.wide), many = Math.round(Math.min(46, Math.max(5, might / 7)));
      for (let k = 0; k < many; k++) {
        const c = (r() - 0.5) * f.wide;
        at.push(f.foot[0] - f.way[1] * c, f.foot[1], f.foot[2] + f.way[0] * c, Math.min(f.high, 70));
        how.push(f.way[0], f.way[1], Math.min(1, 0.25 + might / 260), 0);
        seed.push(r(), r(), r(), r());
      }
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
    g.setAttribute('how', new THREE.InstancedBufferAttribute(new Float32Array(how), 4));
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 4));
    g.instanceCount = seed.length / 4;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
    const q = varyingProperty('vec4', 'vSpray') as N, z = varyingProperty('vec4', 'vSprayZ') as N;
    m.vertexNode = Fn(() => {
      const A = attribute('at', 'vec4') as N, H = attribute('how', 'vec4') as N, s = attribute('seed', 'vec4') as N, p = (attribute('position', 'vec3') as N).xy;
      const span = s.y.mul(5).add(5), life = fract(this.clock.div(span).add(s.x)).toVar(), high = A.w;
      // thrown out and up as it lands, then carried off, spreading
      const out = oneMinus(exp(life.mul(-2.6))), up = oneMinus(exp(life.mul(-3))).mul(high.mul(0.30).mul(s.z.mul(0.9).add(0.35)));
      const c = A.xyz.add(vec3(H.x, 0, H.y).mul(out.mul(high.mul(0.32).add(2)))).add(vec3(this.sky.wind.x, 0, this.sky.wind.y).mul(life.mul(span).mul(0.30))).add(vec3(0, 1, 0).mul(up.add(high.mul(0.03)))).toVar();
      const size = high.mul(0.09).add(1.2).mul(life.mul(2.2).add(0.7)).mul(s.w.mul(0.6).add(0.7)).toVar();
      const v = cameraViewMatrix.mul(vec4(c, 1)).toVar();
      v.xy.addAssign(p.mul(size));
      q.assign(vec4(p, s.x.mul(7).add(s.w), smoothstep(0, 0.10, life).mul(oneMinus(life)).mul(H.z)));
      z.assign(vec4(c, v.z.negate()));
      return cameraProjectionMatrix.mul(v);
    })();
    const size = float(4);
    m.colorNode = Fn(() => {
      const soft = oneMinus(smoothstep(0.15, 1, length(q.xy))).toVar(), n = texture(noiseTexture(), q.xy.mul(0.17).add(vec2(q.z, q.z.mul(1.7))).add(vec2(0, this.clock.mul(-0.012)))).toVar();
      const there = smoothstep(0, 1, this.viewZ(screenUV).sub(z.w).div(size).add(0.5)), near = smoothstep(1, 9, z.w); // it thins against whatever stands in it, and clears about the eye
      const a = soft.mul(smoothstep(0.22, 0.75, n.r)).mul(q.w).mul(there).mul(near).mul(0.42).toVar();
      If(a.lessThan(0.002), () => { Discard(); });
      const sky = this.sky, sunny = sky.shade ? sky.shade.at(z.xyz) : float(1), ray = normalize(z.xyz.sub(cameraPosition)), c = dot(ray, sky.sunDir).toVar();
      // drops throw most light onward, so spray blazes with the sun behind it
      const glow = float(0.8).add(clamp(c, 0, 1).pow(6).mul(2.4)), day = sky.key.mul(sunny).mul(0.24).mul(glow).mul(smoothstep(-0.02, 0.06, sky.sunDir.y)).add(this.round().mul(0.55));
      // the bow: red at 42.4 degrees from the point opposite the sun, violet at 40.6, and brighter inside it than out
      const real = normalize(positionBow(z, q)), deg = real.dot(sky.sunDir.negate()).clamp(-1, 1).acos().mul(180 / Math.PI).toVar();
      const band = (at: number, w: number) => exp(deg.sub(at).div(w).pow(2).negate());
      const bow = vec3(band(42.3, 0.55), band(41.6, 0.55), band(40.8, 0.6)).mul(0.9).add(smoothstep(42.6, 39, deg).mul(0.05));
      return vec4(day.add(sky.key.mul(sunny).mul(bow).mul(0.20)), a);
    })();
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 7;
    return mesh;
  }
}

/** The way a pixel of spray really looks, not its cloud's middle: a bow is drawn across all of them alike. */
function positionBow(z: N, _q: N): N {
  const p = screenUV.mul(vec2(2, -2)).add(vec2(-1, 1)), v = vec3(p.x.div(cameraProjectionMatrix[0].x), p.y.div(cameraProjectionMatrix[1].y), -1);
  return cameraViewMatrix.transpose().mul(vec4(v, 0)).xyz.add(z.xyz.mul(0));
}
