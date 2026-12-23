// The sky after dark: the stars where they stood at that hour, the Milky Way, and the aurora where it is to be seen.
import * as THREE from 'three/webgpu';
import {
  Fn, Loop, abs, asin, atan, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, dot, exp, float, max, min, mix, normalize, oneMinus, positionGeometry, pow, renderGroup,
  screenUV, select, sign, sin, smoothstep, sqrt, texture, time, uniform, varyingProperty, vec2, vec3, vec4,
} from './nodes';
import { place, reach, toward, type Clouds } from './clouds';
import { noiseTexture } from './noise';
import type { Source, WorldDoc } from './load';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const R = Math.PI / 180;

/** Side of the aurora's picture of the whole sky, and how many frames one round of drawing it takes. */
const SIDE = 512, ROUND = 16;
/** How many places along a ray are asked for aurora, between LOW and HIGH kilometres up. */
const STEPS = 44, LOW = 94, HIGH = 330;

const GALAXY = new THREE.Matrix4().set(-0.0548755604, -0.8734370902, -0.4838350155, 0, 0.4941094279, -0.44482963, 0.7469822445, 0, -0.867666149, -0.1980763734, 0.4559837762, 0, 0, 0, 0, 1);

/** Where the Earth's magnetic field has its pole, and how far round from it a place is. South of the equator, the southern one. */
function magnetic(lat: number, lon: number): { lat: number; toPole: number } {
  const s = lat < 0 ? -1 : 1, p = 80.8 * R * s, q = (s > 0 ? -72.7 : 107.3) * R, a = lat * R, b = lon * R;
  const c = Math.sin(a) * Math.sin(p) + Math.cos(a) * Math.cos(p) * Math.cos(q - b);
  return { lat: Math.asin(Math.min(1, Math.abs(c))) / R, toPole: Math.atan2(Math.sin(q - b) * Math.cos(p), Math.cos(a) * Math.sin(p) - Math.sin(a) * Math.cos(p) * Math.cos(q - b)) };
}

export class Night {
  readonly stars = new THREE.Mesh();
  /** 0..1: how much aurora there is overhead or on the horizon, before the sun and the cloud have their say */
  readonly aurora = uniform(0).setGroup(renderGroup);
  /** how dark it is, and what of that the moon and the town leave */
  private readonly dark = uniform(0).setGroup(renderGroup);
  private readonly deep = uniform(0).setGroup(renderGroup);
  private readonly turn = uniform(new THREE.Matrix4()).setGroup(renderGroup);
  private readonly toGalaxy = uniform(new THREE.Matrix4()).setGroup(renderGroup);
  private readonly pixel = uniform(new THREE.Vector2(0.001, 0.001)).setGroup(renderGroup);
  private readonly blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  private readonly milk = texture(this.blank);
  private readonly picture: THREE.RenderTarget;
  private readonly tile: THREE.Mesh;
  private readonly cam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  private readonly clock = uniform(0);
  private readonly pole = uniform(new THREE.Vector2(0, -1));
  /** kilometres toward the pole to the middle of the oval, how much is going on, and how far the field leans */
  private readonly arc = uniform(new THREE.Vector3(0, 0.5, 0.2));
  private at = 0;
  private drawn = false;
  private readonly size = new THREE.Vector2();

  constructor(private readonly renderer: THREE.WebGPURenderer, private readonly doc: WorldDoc, private readonly low: Clouds, private readonly held: boolean) {
    this.blank.needsUpdate = true;
    this.picture = new THREE.RenderTarget(SIDE, SIDE, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
    this.picture.texture.colorSpace = THREE.NoColorSpace;
    const m = new THREE.NodeMaterial();
    m.fragmentNode = this.curtains();
    m.blending = THREE.NoBlending;
    m.depthTest = m.depthWrite = false;
    this.tile = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0), m);
    this.tile.frustumCulled = false;
    this.stars.visible = false;
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -999;

    this.like();
  }

  /** As much aurora as a night photo shows, or without one as much as the night's own unrest brings here. */
  like(glow?: number): void {
    const { doc } = this;
    // the oval lies nearer the equator the more the field is disturbed; where nobody measured it, a quiet ordinary night
    const { lat, lon } = doc.anchor, g = magnetic(lat, lon), kp = doc.kp ?? 2.3, middle = 68 - 1.6 * kp;
    this.pole.value.set(Math.sin(g.toPole), -Math.cos(g.toPole));
    this.arc.value.set((middle - g.lat) * 111, Math.min(1, 0.25 + 0.14 * kp), 1 / (2 * Math.tan(g.lat * R)));
    this.aurora.value = 1 - THREE.MathUtils.smoothstep(Math.abs(middle - g.lat), 3.5, 7);
    if (glow !== undefined) {
      if (this.aurora.value < 0.9) this.arc.value.x = 0;
      this.arc.value.y = 0.3 + 0.7 * glow;
      this.aurora.value = Math.min(1, glow * 4);
    }
    this.drawn = false;
  }

  async load(src: Source): Promise<void> {
    const [raw, milk] = await Promise.all([fetch(src.url('night/stars.bin')).then((r) => r.arrayBuffer()), src.texture('night/milkyway.webp', false)]);
    milk.wrapS = THREE.RepeatWrapping;
    this.milk.value = milk;
    const v = new DataView(raw), n = v.byteLength >> 3, way = new Float32Array(n * 4), tint = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = (v.getUint16(i * 8, true) / 65536) * 2 * Math.PI, z = (v.getUint16(i * 8 + 2, true) / 65535) * 2 - 1, c = Math.sqrt(1 - z * z);
      way.set([c * Math.cos(a), c * Math.sin(a), z, (v.getUint8(i * 8 + 4) - 50) / 25], i * 4);
      for (let k = 0; k < 3; k++) tint[i * 3 + k] = v.getUint8(i * 8 + 5 + k) / 255;
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('way', new THREE.InstancedBufferAttribute(way, 4));
    g.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3));
    g.instanceCount = n;
    this.stars.geometry = g;
    this.stars.material = this.points();
  }

  /** Each star a small round spot some pixels wide, whatever the lens; the bright ones wider, not only brighter. */
  private points(): THREE.NodeMaterial {
    const m = new THREE.NodeMaterial();
    const w = attribute('way', 'vec4') as N, at = positionGeometry.xy, d = this.turn.mul(vec4(w.xyz, 0)).xyz;
    const light = pow(float(10), w.w.mul(-0.4));
    // worked out at the star's corners and handed on by name: WebGPU will not have a picture that is read there measured from the pixels
    const seen = varyingProperty('float', 'vStarSeen') as N;
    m.vertexNode = Fn(() => {
      const y = max(d.y, 0.01), shiver = sin(time.mul(9).add(w.x.mul(7000)).add(sin(time.mul(5.3).add(w.y.mul(9000))).mul(2)));
      // the air near the horizon takes most of a star and shakes what it leaves
      seen.assign(exp(float(-0.22).div(y)).mul(this.low.at(d).a).mul(shiver.mul(clamp(float(0.10).div(y), 0.05, 0.4)).add(1)).mul(clamp(pow(light, 0.78).mul(0.42), 0.0022, 0.9)));
      const to = d.toVar(), c = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(cameraPosition.add(to.mul(100000)), 1)).toVar();
      const wide = clamp(pow(light, 0.3).mul(2.3), 1.15, 4.2);
      const q = c.xy.add(at.mul(wide).mul(this.pixel).mul(c.w));
      return select(to.y.lessThan(0.004), vec4(9, 9, 9, 1), vec4(q, c.z, c.w));
    })();
    // a bright sky drowns the faint ones and leaves the few that everybody knows
    m.colorNode = Fn(() => {
      const r2 = dot(at, at);
      return vec4(mix(vec3(1), attribute('tint', 'vec3') as N, 0.8).mul(exp(r2.mul(-3.2))).mul(max(seen.sub(oneMinus(this.deep).mul(0.07)), 0)).mul(this.dark).mul(this.deep.mul(0.6).add(0.4)), 1);
    })();
    m.fog = false;
    m.transparent = true;
    m.blending = THREE.AdditiveBlending;
    m.depthWrite = false;
    return m;
  }

  /** What the far sky sends from d: the Milky Way, and the aurora before it. */
  far(d: N): N {
    return Fn(() => {
      const g = this.toGalaxy.mul(vec4(d, 0)).xyz.toVar();
      const uv = vec2(float(0.5).sub(atan(g.y, g.x).div(2 * Math.PI)), float(0.5).sub(asin(clamp(g.z, -1, 1)).div(R * 120)));
      const v = texture(this.milk, uv).level(0).r.toVar();
      // countless stars too faint to tell apart leave it grainy
      const dust = texture(noiseTexture(), uv.mul(vec2(72, 24))).b, b = pow(v, 2.3).mul(dust.mul(dust).mul(1.6).add(0.6));
      return mix(vec3(0.62, 0.78, 1.15), vec3(1.12, 0.96, 0.78), smoothstep(0.35, 0.9, v)).mul(b).mul(0.005).mul(this.dark).mul(this.deep).mul(smoothstep(0.0, 0.3, d.y)).add(this.shine(d));
    })();
  }

  shine(d: N): N {
    return texture(this.picture.texture, place(normalize(vec3(d.x, max(d.y, 0), d.z)))).level(0).rgb.mul(this.dark).mul(this.aurora).mul(smoothstep(-0.01, 0.06, d.y));
  }

  /**
   * The aurora: sheets of light hanging along the Earth's field, lit where a folded line on the ground plan of the upper
   * air says so. Green from 100 km up, red far above it, a violet hem where it is strongest.
   */
  private curtains(): N {
    return Fn(() => {
      const d = toward(screenUV).toVar(), sum = vec3(0).toVar(), noise = noiseTexture(), t = this.clock;
      const y = max(d.y, 0.012), flat = normalize(vec2(d.x, d.z).add(vec2(1e-6, 0))).mul(sqrt(oneMinus(y.mul(y)))).toVar();
      const P = this.pole, east = vec2(P.y.negate(), P.x);
      const last = reach(y, LOW * 1000).div(1000).toVar(), was = float(0).toVar();
      // the light of a sheet between one step and the next, summed exactly, so that steps never show
      const sheet = (a: N, b: N, w: number) => {
        const whole = (e: N) => oneMinus(exp(abs(e).div(-w))).mul(sign(e)), gone = b.sub(a), far = abs(gone).greaterThan(0.05);
        return select(far, whole(b).sub(whole(a)).mul(w).div(select(far, gone, float(1))), exp(abs(b).div(-w)));
      };
      Loop(STEPS, ({ i }: { i: N }) => {
        const s = float(i).add(1).div(STEPS), h = mix(float(LOW), float(HIGH), pow(s, 1.6)).toVar();
        const x = reach(y, h.mul(1000)).div(1000).toVar(), step = x.sub(last).toVar();
        last.assign(x);
        // down the field line to the sheet's hem
        const p = flat.mul(x).add(P.mul(h.sub(100).mul(this.arc.z))).toVar();
        const u = dot(p, east).toVar(), v = dot(p, P).toVar();
        const w1 = texture(noise, vec2(u, v.mul(0.6)).div(2600).add(vec2(t.mul(0.00035), t.mul(0.0002)))).level(0).rg.sub(0.5).toVar();
        const w2 = texture(noise, vec2(u, v).div(760).add(vec2(t.mul(-0.0011), 0.37))).level(0).rg.sub(0.5).toVar();
        const U = u.add(w1.y.mul(260)).add(w2.y.mul(70)).toVar(), V = v.sub(this.arc.x).add(w1.x.mul(520)).add(w2.x.mul(95)).toVar();
        was.assign(select(i.equal(0), V, was));
        const lit = float(0).toVar(), hem = float(0).toVar();
        for (const [k, off, much] of [[0, 0, 1], [1, 74, 0.55], [2, -118, 0.7], [3, 215, 0.35]] as const) {
          const patch = texture(noise, vec2(U.div(900).add(k * 0.31), t.mul(0.0016).add(k * 0.17))).level(0).r;
          const rays = texture(noise, vec2(U.div(150).add(k * 0.23).add(t.mul(0.002)), t.mul(0.004).add(k * 0.41))).level(0).r;
          const on = smoothstep(oneMinus(this.arc.y).mul(0.62), 0.85, patch).mul(much).toVar();
          const line = sheet(was.sub(off), V.sub(off), 3).add(sheet(was.sub(off), V.sub(off), 34).mul(0.05)).toVar();
          lit.addAssign(line.mul(on).mul(rays.mul(rays).mul(2.6).add(0.12)));
          hem.addAssign(line.mul(on).mul(on));
        }
        was.assign(V);
        const up = h.sub(107);
        const green = select(up.lessThan(0), exp(up.mul(up).div(-55)), exp(up.div(-30)));
        const red = smoothstep(150, 235, h).mul(exp(h.sub(235).max(0).div(-60))).mul(0.07), violet = exp(h.sub(98).mul(h.sub(98)).div(-22)).mul(0.5);
        const some = min(step, 40).mul(lit);
        sum.addAssign(vec3(0.09, 1.0, 0.17).mul(green).add(vec3(1.0, 0.10, 0.22).mul(red)).mul(some));
        sum.addAssign(vec3(0.62, 0.12, 1.0).mul(violet).mul(min(step, 40)).mul(hem));
      });
      // far down the sky it is seen through a great deal of air
      const c = sum.mul(this.arc.y.mul(0.0042)).mul(exp(float(-0.03).div(y)));
      return vec4(c, 1);
    })();
  }

  /** Turn the sky to an hour. */
  when(ms: number): void {
    const { lat, lon } = this.doc.anchor, days = ms / 86400000 + 2440587.5 - 2451545;
    const L = (280.46061837 + 360.98564736629 * days + lon) * R, a = lat * R, c = Math.cos(L), s = Math.sin(L), sl = Math.sin(a), cl = Math.cos(a);
    // from right ascension and declination to east, up and south
    this.turn.value.set(-s, c, 0, 0, cl * c, cl * s, sl, 0, sl * c, sl * s, -cl, 0, 0, 0, 0, 1);
    this.toGalaxy.value.copy(GALAXY).multiply(this.turn.value.clone().transpose());
  }

  /** `dark`: 0 by day to 1 when the sun is well down. `deep`: what moon and lamps leave of the faint things. */
  set(dark: number, deep: number): void {
    this.dark.value = dark;
    this.deep.value = deep;
    this.stars.visible = dark > 0.001;
    if (this.shows && !this.drawn) this.draw(0, 0, 1);
  }

  get shows(): boolean {
    return (this.dark.value as number) > 0.001 && (this.aurora.value as number) > 0.001;
  }

  /** The aurora's light on the ground from all the sky, as a share of its strength: green. */
  get cast(): number {
    return (this.dark.value as number) * (this.aurora.value as number) * this.arc.value.y;
  }

  private draw(x: number, y: number, w: number): void {
    const r = this.renderer, old = r.getRenderTarget(), auto = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(this.picture);
    this.tile.position.set(x, y, 0);
    this.tile.scale.set(w, w, 1);
    r.render(this.tile, this.cam);
    r.setRenderTarget(old);
    r.autoClear = auto;
    this.drawn = true;
  }

  /** Call each frame, before drawing. */
  update(): void {
    this.renderer.getDrawingBufferSize(this.size);
    this.pixel.value.set(2 / this.size.x, 2 / this.size.y).multiplyScalar(Math.max(1, this.size.y / 900));
    if (!this.shows || this.held) return;
    const i = this.at++ % ROUND;
    if (i === 0) this.clock.value = performance.now() / 1000;
    this.draw((i % 4) / 4, (i >> 2) / 4, 0.25);
  }
}
