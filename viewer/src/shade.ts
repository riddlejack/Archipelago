// What stands between the land and the sun further off than the shadow maps reach: mountains, and the clouds.
//
// Mountains. For every point of the ground, the height below which the sun is hidden there: the highest line of shade
// that any ground toward the sun throws over it. Looking twice as far on every pass, ten passes see a thousand cells, so
// a whole range is done in the time of a few full-screen draws, and only when the sun has moved.
//
// Clouds. How much sun comes through them on its way to each place on their floor, in a picture that follows the wind.
//
// All of it lies in one texture, four squares to a side of two, because ground shaders are short of places to bind more.
import * as THREE from 'three/webgpu';
import { Fn, If, abs, clamp, float, max, mix, oneMinus, positionWorld, renderGroup, select, smoothstep, texture, uniform, vec2, vec4 } from './nodes';
import { SunLightNode } from 'three/addons/lights/SunLightNode.js';
import { KeptSunShadow } from './kept-shadow';
import { SunMaps } from './sun-maps';
import { laid, type Clouds } from './clouds';
import type { Terrain } from './terrain';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Metres from the middle of the cloud picture at which it has used up half its width. */
const KNEE = 8000;
/** Half the width of the sun as a slope: how fast the edge of a shadow softens with distance. */
const SOFT = 0.0047;
/** Which square of the texture holds what: the 8 m, 32 m and 256 m rings, and the clouds. */
const SQUARES: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];

/** The sun's light, with everything that stands in its way. */
export class ShadedSun extends SunLightNode {
  static get type(): string { return 'ShadedSun'; }
  setupShadowNode(): N {
    const light = (this as N).light as THREE.Light & { kept?: KeptSunShadow; shadow: unknown };
    return light.shadow instanceof SunMaps ? (light.kept = new KeptSunShadow(light)) : (super.setupShadowNode as () => N).call(this);
  }
  setupDirect(): N {
    const d = (super.setupDirect as () => N).call(this), s = ((this as N).light as { shade?: Shade }).shade;
    return s ? { ...d, lightColor: d.lightColor.mul(s.at(positionWorld)) } : d;
  }
}

type Lie = { cx: number; cz: number; half: number };
export class Shade {
  /** 0..1: how much of the clouds' shade is taken. */
  readonly clouds = uniform(1).setGroup(renderGroup);
  private readonly hills = uniform(1).setGroup(renderGroup);
  /** 0..1: what an even, closed sky leaves for single clouds to shade */
  under = 1;
  private readonly atlas: THREE.RenderTarget;
  private readonly pair: THREE.RenderTarget[];
  private readonly toSun = uniform(new THREE.Vector3(0, 1, 0)).setGroup(renderGroup);
  /** where the middle of the cloud picture has drifted to */
  private readonly middle = uniform(new THREE.Vector2()).setGroup(renderGroup);
  private readonly made = uniform(new THREE.Vector2());
  private readonly ahead = uniform(new THREE.Vector2());
  private readonly fall = uniform(0.1);
  private readonly quad: THREE.Mesh;
  private readonly cam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  private levels: { cx: number; cz: number; half: number; cell: number; made?: { lay: THREE.NodeMaterial; look: THREE.NodeMaterial[]; keep: THREE.NodeMaterial } }[] = [];
  private relief = 0;
  private readonly sky: THREE.NodeMaterial;
  private readonly was = { hills: new THREE.Vector3(), clouds: new THREE.Vector3(), key: -1, at: new THREE.Vector2(1e9, 0) };

  constructor(private readonly renderer: THREE.WebGPURenderer, private readonly low: Clouds, private readonly size: number) {
    const make = (n: number) => {
      const t = new THREE.RenderTarget(n, n, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
      t.texture.colorSpace = THREE.NoColorSpace;
      return t;
    };
    this.atlas = make(size * 2);
    this.pair = [make(size), make(size)];
    this.sky = this.material(Fn(() => {
      const p = this.local(3).mul(2).sub(1).toVar();
      const q = p.mul(KNEE).div(max(oneMinus(abs(p)), 0.002)).add(this.made);
      return vec4(this.low.through(q), 0, 0, 1);
    })());
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0), this.sky);
    this.quad.frustumCulled = false;
  }

  private material(node: N): THREE.NodeMaterial {
    const m = new THREE.NodeMaterial();
    m.fragmentNode = node;
    m.blending = THREE.NoBlending;
    m.depthTest = m.depthWrite = false;
    return m;
  }

  /** Where in its own square a pixel of the large texture is. */
  private local(k: number): N {
    return laid().mul(2).sub(vec2(...SQUARES[k]));
  }

  private square(k: number, at: N): N {
    const e = 0.75 / this.size;
    return clamp(at, e, 1 - e).add(vec2(...SQUARES[k])).mul(0.5);
  }

  /** On which squares the ground will lie, before there is any: what is drawn in the light asks no more than that (`at`). */
  lies(rings: Lie[]): void { this.levels = rings.map(({ cx, cz, half }) => ({ cx, cz, half, cell: (half * 2) / this.size })); }
  /** Whether what was made for those is right for these. */
  fits(rings: Lie[]): boolean { return rings.length === this.levels.length && rings.every((r, i) => (['cx', 'cz', 'half'] as const).every((k) => r[k] === this.levels[i][k])); }
  /** The ground whose shade this is. */
  over(t: Terrain): void {
    const rings = t.rings.slice(1, 4), n = this.size;
    this.levels = rings.map((r, k) => {
      const { cx, cz, half } = r.ring, cell = (half * 2) / n, mid = vec2(cx - half, cz - half);
      this.relief = Math.max(this.relief, r.ring.height.max);
      const lay = this.material(Fn(() => vec4(r.heightNode(laid().mul(half * 2).add(mid)), 0, 0, 1))());
      const look = this.pair.map((from) => this.material(Fn(() => {
        const here = texture(from.texture, laid()).level(0).toVar();
        const at = laid().add(this.ahead.div(half * 2)).toVar(), far = this.ahead.length().toVar();
        const there = texture(from.texture, at).level(0).toVar();
        If(max(abs(at.x.sub(0.5)), abs(at.y.sub(0.5))).greaterThan(0.499), () => {
          // past the edge the next ring out knows, and its shade is already whole
          if (rings[k + 1]) {
            const o = rings[k + 1].ring, w = at.mul(half * 2).add(mid).sub(vec2(o.cx - o.half, o.cz - o.half)).div(o.half * 2);
            there.assign(texture(this.atlas.texture, this.square(k + 1, w)).level(0));
          } else there.assign(vec4(-9000, 0, 0, 1));
        });
        const line = there.x.sub(far.mul(this.fall)).toVar();
        return select(line.greaterThan(here.x), vec4(line, there.y.add(far), 0, 1), here);
      })()));
      return { cx, cz, half, cell, made: { lay, look, keep: this.material(Fn(() => texture(this.pair[0].texture, this.local(k)).level(0))()) } };
    });
  }

  /** The share of the sun's light that reaches p. */
  at(p: N): N {
    return Fn(() => {
      const lit = float(1).toVar();
      if (this.levels.length) {
        const uv = vec2(0).toVar(), cell = float(0).toVar();
        for (let k = this.levels.length - 1; k >= 0; k--) {
          const l = this.levels[k], w = p.xz.sub(vec2(l.cx - l.half, l.cz - l.half)).div(l.half * 2).toVar();
          const inside = k === this.levels.length - 1 ? null : max(abs(w.x.sub(0.5)), abs(w.y.sub(0.5))).lessThan(0.49);
          const set = () => { uv.assign(this.square(k, w)); cell.assign(l.cell); };
          if (inside) If(inside, set); else set();
        }
        const s = texture(this.atlas.texture, uv).level(0).toVar();
        // the survey is coarse, so ground must stand well inside a shadow before it counts
        const w = s.y.mul(SOFT).add(cell.mul(0.22)).toVar();
        // (and where the coarse survey lies above the fine one the ground does not stand in its own shade: what is that near is in the shadow maps)
        const off = smoothstep(cell.mul(2), cell.mul(6), s.y);
        lit.assign(oneMinus(smoothstep(w.mul(-0.2), w.mul(1.8), s.x.sub(p.y).sub(cell.mul(0.18))).mul(this.hills).mul(off)));
      }
      const L = this.toSun, up = this.low.floor.sub(p.y).toVar();
      const q = p.xz.add(L.xz.mul(max(up, 0).div(max(L.y, 0.05)))).sub(this.middle).toVar();
      const c = texture(this.atlas.texture, this.square(3, q.div(abs(q).add(KNEE)).mul(0.5).add(0.5))).level(0).x;
      // a summit among the clouds has less of them over it
      return lit.mul(mix(float(1), c, this.clouds.mul(smoothstep(this.low.tall.negate(), 0, up))));
    })();
  }

  private pass(m: THREE.NodeMaterial, to: THREE.RenderTarget, k = -1): void {
    const r = this.renderer, old = r.getRenderTarget(), auto = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(to);
    this.quad.material = m;
    if (k < 0) { this.quad.position.set(0, 0, 0); this.quad.scale.set(1, 1, 1); } else { this.quad.position.set(SQUARES[k][0] / 2, (1 - SQUARES[k][1]) / 2, 0); this.quad.scale.set(0.5, 0.5, 1); }
    r.render(this.quad, this.cam);
    r.setRenderTarget(old);
    r.autoClear = auto;
  }

  /** Call when the light may have moved, before drawing. `sun` is toward whatever lights the land now. */
  update(sun: THREE.Vector3, lit: boolean): void {
    const W = this.was;
    this.toSun.value.copy(sun);
    this.hills.value = lit ? 1 : 0;
    if (lit && W.hills.angleTo(sun) > 0.0006 && (!this.levels.length || this.levels[0].made)) {
      W.hills.copy(sun);
      const flat = Math.hypot(sun.x, sun.z) || 1e-6;
      this.fall.value = Math.max(0.002, sun.y / flat);
      for (let k = this.levels.length - 1; k >= 0; k--) {
        const l = this.levels[k], m = l.made, far = (this.relief + 1500) / this.fall.value;
        if (!m) continue;
        this.pass(m.lay, this.pair[0]);
        let i = 0;
        // an even number of looks, so the answer always ends in the same place
        for (let step = l.cell; (step < far && step < l.half * 2) || i % 2; step *= 2, i++) {
          this.ahead.value.set((sun.x / flat) * step, (sun.z / flat) * step);
          this.pass(m.look[i % 2], this.pair[1 - (i % 2)]);
        }
        this.pass(m.keep, this.atlas, k);
      }
    }
    const now = this.low.offset;
    this.clouds.value = lit ? this.under * THREE.MathUtils.lerp(0.45, 1, THREE.MathUtils.smoothstep(sun.y, 0.03, 0.22)) : 0;
    if (W.clouds.angleTo(sun) > 0.002 || W.key !== this.low.form || W.at.distanceTo(now) > 400) {
      W.clouds.copy(sun);
      W.key = this.low.form;
      W.at.copy(now);
      this.made.value.copy(now);
      this.low.aim(sun);
      this.pass(this.sky, this.atlas, 3);
    }
    this.middle.value.copy(W.at).sub(now);
  }
}
