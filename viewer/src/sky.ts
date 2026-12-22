// Sun, moon, sky, clouds, stars and the air between things.
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, acos, clamp, dot, exp, float, fract, length, max, mix, normalize, oneMinus, output, positionWorld, cameraPosition, pow, renderGroup, select, sign,
  smoothstep, sqrt, step, texture, time, uniform, vec2, vec3, vec4,
} from './nodes';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SunLightNode } from 'three/addons/lights/SunLightNode.js';
import { Atmosphere } from './atmosphere';
import { noiseTexture, smoothNoise } from './noise';
import type { WorldDoc } from './load';

/** Brightness of the sun above the air, in scene units. Everything lit in the scene follows from it. */
export const SUN = 20;
const W = 64, H = 96;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export function dirOf(alt: number, az: number, out = new THREE.Vector3()): THREE.Vector3 {
  const a = (alt * Math.PI) / 180, b = (az * Math.PI) / 180;
  return out.set(Math.cos(a) * Math.sin(b), Math.sin(a), -Math.cos(a) * Math.cos(b));
}

/** Cloud noise, by how much of it lies above: none, a tenth, two tenths and so on to all. */
const LEVELS = [1.02, 0.84, 0.78, 0.735, 0.695, 0.655, 0.615, 0.57, 0.52, 0.45, 0.12];

export class Sky {
  readonly sun = new SunLight(0xffffff, 1);
  readonly dome: THREE.Mesh;
  readonly sunDir = uniform(new THREE.Vector3(0, 1, 0)).setGroup(renderGroup);
  readonly moonDir = uniform(new THREE.Vector3(0, -1, 0)).setGroup(renderGroup);
  private readonly discLight = uniform(new THREE.Vector3()).setGroup(renderGroup);
  readonly key = uniform(new THREE.Vector3()).setGroup(renderGroup);
  private readonly ext = uniform(new THREE.Vector3()).setGroup(renderGroup);
  private readonly night = uniform(0).setGroup(renderGroup);
  private readonly townGlow = uniform(0).setGroup(renderGroup);
  private readonly moonLit = uniform(0).setGroup(renderGroup);
  readonly cover = uniform(0.3);
  /** the noise level that leaves that much of the sky covered */
  private readonly floor = uniform(0.72);
  readonly high = uniform(0.2);
  readonly wind = uniform(new THREE.Vector2(6, 2));
  readonly showDisc = uniform(1);
  private readonly table: THREE.DataTexture;
  private readonly envScene = new THREE.Scene();
  private readonly pmrem: THREE.PMREMGenerator;
  private env: THREE.RenderTarget | null = null;
  readonly groundColour = uniform(new THREE.Color(0.16, 0.15, 0.12));
  haze: number;
  exposure = 0.25;
  /** How much longer or shorter the photo's own camera held its shutter open than this eye would. */
  gain = 1;
  /** Daylight outside, 1 in full sun: how bright a room by a window is. */
  day = uniform(1).setGroup(renderGroup);
  /** 0 by day, 1 at night: what lamps and windows follow. */
  darkness = uniform(0).setGroup(renderGroup);

  constructor(readonly scene: THREE.Scene, renderer: THREE.WebGPURenderer, readonly doc: WorldDoc) {
    (renderer as unknown as { library: { addLight(n: unknown, l: unknown): void } }).library.addLight(SunLightNode, SunLight);
    this.pmrem = new THREE.PMREMGenerator(renderer as never);
    this.table = new THREE.DataTexture(new Uint16Array(W * H * 4), W, H, THREE.RGBAFormat, THREE.HalfFloatType);
    this.table.magFilter = this.table.minFilter = THREE.LinearFilter;

    const w = doc.weather;
    const low = w ? Math.max(w.cloud_cover_low ?? 0, (w.cloud_cover_mid ?? 0) * 0.8) / 100 : 0.28;
    this.cover.value = Math.min(1, low);
    const at = Math.min(0.999, this.cover.value) * (LEVELS.length - 1), i = Math.floor(at);
    this.floor.value = LEVELS[i] + (LEVELS[i + 1] - LEVELS[i]) * (at - i);
    this.high.value = w ? (w.cloud_cover_high ?? 0) / 100 : 0.25;
    const rh = w?.relative_humidity_2m ?? 55;
    this.haze = 1.6 + Math.max(0, rh - 40) ** 1.6 / 90 + (w?.precipitation ? 12 : 0);
    if (w?.wind_speed_10m !== undefined) {
      const a = ((w.wind_direction_10m + 180) * Math.PI) / 180;
      this.wind.value.set(Math.sin(a) * w.wind_speed_10m, -Math.cos(a) * w.wind_speed_10m);
    }
    this.townGlow.value = doc.buildings ? Math.min(1, doc.buildings.count / 5000) : 0;

    const s = this.sun.shadow;
    this.sun.castShadow = true;
    s.mapSize.set(2048, 2048);
    s.camera.near = 0.5;
    s.camera.far = 700;
    s.normalBias = 0.06;
    scene.add(this.sun);

    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false });
    m.colorNode = Fn(() => {
      const d = normalize(positionWorld.sub(cameraPosition)).toVar();
      return vec4(this.whole(d), 1);
    })();
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), m);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -1000;
    scene.add(this.dome);
    scene.fogNode = this.fog();
  }

  /** Clear sky radiance toward d. */
  clear(d: N): N {
    const sxz = normalize(vec2(this.sunDir.x, this.sunDir.z).add(1e-5));
    const h = normalize(vec2(d.x, d.z).add(1e-6));
    const a = acos(clamp(dot(h, sxz), -1, 1)).div(Math.PI);
    const el = float(d.y).clamp(-1, 1).asin().div(Math.PI / 2);
    const u = pow(a, 1 / 1.5), t = sign(el).mul(pow(abs(el), 1 / 3)).mul(0.5).add(0.5);
    return texture(this.table, vec2(u, t)).level(0).rgb.mul(SUN);
  }

  private glow(d: N): N {
    // what a dark sky still holds: airglow, and the town's lamps on its haze
    const y = max(d.y, 0);
    const base = mix(vec3(0.0016, 0.0024, 0.0052), vec3(0.0006, 0.0010, 0.0028), sqrt(y));
    const town = vec3(0.030, 0.019, 0.010).mul(exp(y.mul(-5))).mul(this.townGlow);
    return base.add(town).mul(this.night);
  }

  private stars(d: N): N {
    const p = d.mul(190), c = p.floor(), f = p.sub(c).sub(0.5);
    const h = fract(dot(c, vec3(12.9898, 78.233, 37.719)).sin().mul(43758.5453));
    const g = fract(h.mul(917.13));
    const o = vec3(fract(h.mul(31.7)), fract(h.mul(73.1)), fract(h.mul(141.3))).sub(0.5).mul(0.6);
    const s = smoothstep(0.11, 0.0, length(f.sub(o))).mul(step(0.986, h)).mul(pow(g, 6).mul(0.55).add(0.02));
    return mix(vec3(0.75, 0.85, 1.15), vec3(1.15, 0.95, 0.75), g).mul(s).mul(this.night).mul(smoothstep(0.02, 0.35, d.y));
  }

  /** How thick the cloud is over a point of the cloud floor: 0 none, 1 a full heap. */
  private cloudDepth(p: N, detail: number): N {
    const q = p.add(this.wind.mul(time));
    const big = smoothNoise(q.div(26000)).r, mid = smoothNoise(q.div(7300).add(0.37)).g;
    let shape = big.mul(0.55).add(mid.mul(0.45));
    if (detail > 0) shape = shape.add(smoothNoise(q.div(2100).add(vec2(0.13, 0.71))).g.sub(0.5).mul(0.22));
    if (detail > 1) shape = shape.add(smoothNoise(q.div(620)).g.sub(0.5).mul(0.10)).add(smoothNoise(q.div(170)).g.sub(0.5).mul(0.035));
    return clamp(shape.sub(this.floor).mul(2.6).add(0.04), 0, 1);
  }

  /** Low cloud seen toward d over radiance `back`: heaps on a level floor, found by sliding along the ray to where it meets them. */
  private clouds(d: N, back: N): N {
    return Fn(() => {
      const col = vec3(back).toVar();
      If(d.y.greaterThan(0.012), () => {
        const c0 = dot(d, this.sunDir);
        const phase = float(0.62).add(pow(clamp(c0, 0, 1), 9).mul(1.1)).toVar();
        const amb = this.clear(vec3(0.02, 1, 0)).mul(0.75).add(this.clear(vec3(d.x, 0.06, d.z)).mul(0.5)).add(this.glow(vec3(0, 0.1, 0)).mul(1.2)).toVar();
        const base = d.xz.div(d.y.add(0.045)).mul(1500).toVar(), lean = d.xz.div(d.y.add(0.30)).mul(700).toVar();
        const h0 = this.cloudDepth(base.add(lean.mul(0.5)), 1).toVar();
        const h1 = this.cloudDepth(base.add(lean.mul(oneMinus(h0))), 1).toVar();
        const p = base.add(lean.mul(oneMinus(h1.mul(0.7).add(h0.mul(0.3))))).toVar();
        const h = this.cloudDepth(p, 2).toVar();
        const s = this.sunDir.xz.div(max(this.sunDir.y, 0.25)).toVar();
        // cloud that stands higher toward the sun shades what is behind it
        const sh = max(this.cloudDepth(p.add(s.mul(260)), 1).sub(h.mul(0.75)), 0).add(max(this.cloudDepth(p.add(s.mul(800)), 1).sub(h.mul(0.6)), 0).mul(0.8)).add(h.mul(0.55));
        const lit = mix(this.key, vec3(dot(this.key, vec3(0.3333))), 0.35).mul(0.40).mul(phase).mul(exp(sh.mul(-1.7)).mul(0.92).add(0.08)).add(amb.mul(mix(float(0.92), float(0.55), h)));
        // thin at the rim, solid within
        const a = oneMinus(exp(h.mul(h).mul(-26).sub(h.mul(1.6)))).toVar();
        const trans = oneMinus(a);
        // edges glow where the sun is behind them
        const rim = a.mul(trans).mul(4).mul(pow(clamp(c0, 0, 1), 24)).mul(this.key).mul(0.7);
        // far cloud sinks into the horizon's haze
        const far = exp(float(-0.055).div(d.y));
        col.assign(mix(col, col.mul(trans).add(lit.mul(a)).add(rim), far));
        // high ice, thin and drawn out
        const q = d.xz.div(d.y.add(0.12)).mul(9000).add(this.wind.mul(time));
        const ice = smoothNoise(vec2(q.x.mul(0.35).add(q.y.mul(0.2)), q.y).div(42000)).r.mul(smoothNoise(vec2(q.x.mul(0.25), q.y.sub(q.x.mul(0.3))).div(16000)).g).mul(1.6);
        const ci = smoothstep(oneMinus(this.high).mul(0.7).add(0.12), 1.15, ice).mul(0.5).mul(smoothstep(0.02, 0.3, d.y)).mul(trans);
        col.assign(mix(col, this.key.mul(0.10).mul(phase.add(0.6)).add(this.clear(d)), ci));
      });
      return col;
    })();
  }

  /** Everything overhead. */
  whole(d: N): N {
    return Fn(() => {
      const col = this.clear(d).add(this.glow(d)).add(this.stars(d)).toVar();
      const c0 = dot(d, this.sunDir);
      const disc = smoothstep(0.9999891, 0.9999925, c0).mul(this.showDisc).mul(step(0, d.y));
      col.addAssign(this.discLight.mul(disc).mul(900));
      const m = dot(d, this.moonDir);
      const face = texture(noiseTexture(), d.xz.mul(22)).level(0).r.mul(0.5).add(0.6);
      col.addAssign(vec3(1, 0.96, 0.88).mul(smoothstep(0.9999891, 0.9999925, m)).mul(face).mul(this.moonLit).mul(mix(float(1.5), float(0.35), this.night)));
      return this.clouds(d, col);
    })();
  }

  /** Air: each colour fades on its own, blue first, into the horizon behind it. */
  private fog(): N {
    return Fn(() => {
      const v = positionWorld.sub(cameraPosition), dist = length(v), d = v.div(max(dist, 0.001));
      const hS = float(1500), a = cameraPosition.y.max(-200), b = positionWorld.y.max(-200), dy = b.sub(a);
      const ea = exp(a.max(0).div(hS).negate()), eb = exp(b.max(0).div(hS).negate());
      const mean = select(abs(dy).greaterThan(2), ea.sub(eb).mul(hS).div(select(abs(dy).greaterThan(2), dy, float(1))).abs(), ea).clamp(0, 1);
      const t = exp(this.ext.mul(dist).mul(mean).negate());
      const behind = this.clear(normalize(vec3(d.x, max(d.y, 0.012), d.z))).add(this.glow(vec3(d.x, 0.02, d.z)));
      return vec4(output.rgb.mul(t).add(behind.mul(oneMinus(t))), output.a);
    })();
  }

  /** Put the sun and moon somewhere and work the sky out again. */
  set(sun: { alt: number; az: number }, moon: { alt: number; az: number; lit: number }): void {
    const d = dirOf(sun.alt, sun.az), md = dirOf(moon.alt, moon.az);
    this.sunDir.value.copy(d);
    this.moonDir.value.copy(md);
    this.moonLit.value = moon.lit;
    const over = Math.max(0, this.cover.value - 0.55) / 0.45;
    const air = new Atmosphere({ haze: this.haze, altitude: Math.max(0, this.doc.anchor.elevation) });
    const t = air.table([d.x, d.y, d.z], W, H);
    // an overcast sky is bright and grey: blend the clear one toward its own mean
    const px = this.table.image.data as unknown as Uint16Array;
    let mr = 0, mg = 0, mb = 0;
    for (let i = (H / 2) * W * 4; i < t.length; i += 4) { mr += t[i]; mg += t[i + 1]; mb += t[i + 2]; }
    const n = (H / 2) * W, grey = ((mr + mg + mb) / 3 / n) * 1.25;
    for (let i = 0; i < t.length; i += 4) for (let c = 0; c < 3; c++) px[i + c] = THREE.DataUtils.toHalfFloat(t[i + c] * (1 - over * 0.85) + grey * [0.97, 1, 1.05][c] * over * 0.85);
    this.table.needsUpdate = true;
    const T = air.sunlight([d.x, d.y, d.z]);
    const veil = 1 - over * 0.94;
    this.discLight.value.set(T[0], T[1], T[2]).multiplyScalar(SUN);
    const k = 5.5e-6 * this.haze * 1.25;
    this.ext.value.set(5.8e-6 + k, 13.5e-6 + k, 33.1e-6 + k);

    const night = THREE.MathUtils.smoothstep(-d.y, 0.03, 0.2);
    this.night.value = night;
    this.darkness.value = THREE.MathUtils.smoothstep(-d.y, -0.09, 0.07);
    const L = Math.max(...T);
    if (L > 0.004) {
      this.sun.position.copy(d);
      this.sun.color.setRGB(T[0] / L, T[1] / L, T[2] / L);
      this.sun.intensity = SUN * L * veil;
      this.key.value.set(T[0], T[1], T[2]).multiplyScalar(SUN * veil);
    } else {
      this.sun.position.copy(md.y > 0.03 ? md : new THREE.Vector3(0.2, 1, 0.1).normalize());
      this.sun.color.setRGB(0.72, 0.82, 1);
      this.sun.intensity = md.y > 0.03 ? 0.05 * moon.lit * night : 0;
      this.key.value.set(0.036, 0.041, 0.05).multiplyScalar(moon.lit * night);
    }
    // the eye opens as the light goes, though not all the way: dusk should look like dusk
    let sky = 0;
    for (let j = H / 2; j < H; j++) {
      const q = ((j + 0.5) / H) * 2 - 1, el = q ** 3 * (Math.PI / 2);
      for (let i = 0; i < W; i++) sky += t[(j * W + i) * 4 + 1] * Math.sin(el) * Math.cos(el) * q * q * 3;
    }
    sky = (sky / ((H / 2) * W)) * 2 * Math.PI * (Math.PI / 2) * SUN;
    const E = this.sun.intensity * Math.max(0, this.sun.position.y) * 0.8 + sky + 0.012;
    this.day.value = Math.min(1.2, E / 17);
    this.exposure = 0.24 * this.gain * Math.pow(17 / E, 0.80);
  }

  /** Light from all round, taken from the dome itself with the ground's own colour under it. */
  bake(): void {
    if (!this.envScene.children.length) {
      const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
      m.colorNode = Fn(() => {
        const d = normalize(positionWorld.sub(cameraPosition)).toVar();
        const lit = this.key.mul(max(this.sunDir.y, 0)).add(this.clear(vec3(0.01, 1, 0)).mul(2.2)).div(Math.PI).mul(this.groundColour);
        return vec4(mix(lit, this.clouds(d, this.clear(d).add(this.glow(d))), smoothstep(-0.02, 0.01, d.y)), 1);
      })();
      this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), m));
    }
    this.env = this.pmrem.fromScene(this.envScene, 0, 0.1, 100, { renderTarget: this.env } as never) as unknown as THREE.RenderTarget;
    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = 1;
  }

  update(camera: THREE.PerspectiveCamera): void {
    this.dome.position.copy(camera.position);
    this.dome.scale.setScalar(camera.far * 0.95);
    this.dome.updateMatrixWorld();
  }
}
