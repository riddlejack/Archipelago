// Water: rivers that run, lakes, and a sea with swell and surf. The builder says where it stands, which way it runs, how far
// the shore is and what colour the satellite saw; everything else here is light. One copy of the frame is taken after the
// solid world is drawn: the bed is seen through it, bent, and the far bank is mirrored by marching along it.
import * as THREE from 'three/webgpu';
import {
  Break, Discard, Fn, If, Loop, abs, attribute, cameraFar, cameraNear, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, dot, exp, float, floor, fract,
  interleavedGradientNoise, int, length, max, min, mix, normalize, oneMinus, positionGeometry, positionWorld, pow, reflect, renderGroup, screenCoordinate, screenUV, select, sin,
  smoothstep, sqrt, step, texture, time, uniform, uv, varying, vec2, vec3, vec4, viewportDepthTexture, viewportSharedTexture, atan,
} from './nodes';
import type { Source, WorldDoc } from './load';
import { noiseTexture } from './noise';
import { metres } from './photo';
import type { Sky } from './sky';
import { laceTile, rippleTile } from './water-waves';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** How far the ground at squared distance d2 falls below the origin's level (photocopy/geo.py `drop`). */
const FALL = (1 - 0.13) / (2 * 6371008.8);
const MW = 512, MH = 160, SWELLS = 7, G = 9.81;

export interface WaterDoc {
  bodies: { name: string | null; kind: string; level: number | null; area: number; back: number[]; takes: number[]; fetch: number }[];
  wind: number;
  position?: string; index?: string; body?: string;
  sea?: { level: number; back: number[]; takes: number[]; fetch: number; toward: number; swell: number };
  maps: ({ file: string; n: number } | null)[];
  reach: number;
}

interface Kind { sea: boolean; back: N; takes: N; fetch: N; runs: N }

export class Water {
  readonly group = new THREE.Group();
  private readonly mirror = new THREE.RenderTarget(MW, MH, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  private readonly painter: THREE.QuadMesh;
  private readonly ripple = rippleTile();
  private readonly lace = laceTile();
  private readonly frame = viewportSharedTexture() as N;
  private readonly depth: N;
  private readonly reversed = uniform(1);
  private readonly wind = uniform(new THREE.Vector2(3, 0)).setGroup(renderGroup);
  private readonly swells = Array.from({ length: SWELLS }, () => ({ k: uniform(new THREE.Vector2()), a: uniform(0), w: 0, p: uniform(0).setGroup(renderGroup) }));
  private readonly centre = uniform(new THREE.Vector2()).setGroup(renderGroup);
  private readonly maps: ({ t: THREE.DataTexture; cx: number; cz: number; half: number } | null)[] = [];
  private readonly meshes: { mesh: THREE.Mesh; full: THREE.Material; plain: THREE.Material }[] = [];
  private seaMesh: THREE.Mesh | null = null;
  private painted = { t: -1e9, sun: new THREE.Vector3() };
  private readonly clock0 = performance.now();

  /** The near ring's map, for whatever needs to know where water is without a shader. */
  get near0(): { wet(x: number, z: number): boolean; speed(x: number, z: number): number } | null {
    const m = this.maps[0];
    if (!m) return null;
    const n = m.t.image.width as number, px = m.t.image.data as Uint8Array;
    const at = (x: number, z: number) => {
      const i = Math.floor(((x - m.cx) / m.half * 0.5 + 0.5) * n), j = Math.floor(((z - m.cz) / m.half * 0.5 + 0.5) * n);
      return i < 0 || j < 0 || i >= n || j >= n ? -1 : (j * n + i) * 4;
    };
    return {
      wet: (x, z) => { const k = at(x, z); return k >= 0 && px[k + 2] > 1; },
      // the edge itself is always slow: what counts is how fast the water runs a few steps out
      speed: (x, z) => {
        let v = 0;
        for (const r of [0, 6, 15]) for (let a = 0; a < 8; a++) { const k = at(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r); if (k >= 0 && px[k + 2]) v = Math.max(v, Math.hypot(px[k] - 128, px[k + 1] - 128) / 31); }
        return v;
      },
    };
  }

  private constructor(private readonly doc: WorldDoc, private readonly sky: Sky, private readonly renderer: THREE.WebGPURenderer) {
    // the sky as the water sees it: round the horizon across, up from it as the square root, so the low sky is sharp
    const m = new THREE.NodeMaterial();
    m.fragmentNode = Fn(() => {
      const a = uv().x.mul(Math.PI * 2), e = uv().y.mul(uv().y).mul(Math.PI / 2);
      return vec4(min(sky.whole(vec3(cos(a).mul(cos(e)), max(sin(e), 0.0015), sin(a).mul(cos(e)))), vec3(60)), 1);
    })();
    m.depthTest = m.depthWrite = false;
    this.painter = new THREE.QuadMesh(m);
    this.mirror.texture.wrapS = THREE.RepeatWrapping;
    this.reversed.value = renderer.reversedDepthBuffer ? 1 : 0;
    // the copy must be of the frame's own kind of depth
    this.depth = viewportDepthTexture(screenUV, null, new THREE.DepthTexture(1, 1, renderer.reversedDepthBuffer ? THREE.FloatType : THREE.UnsignedIntType));
  }

  static async load(src: Source, doc: WorldDoc, sky: Sky, renderer: THREE.WebGPURenderer): Promise<Water> {
    const w = new Water(doc, sky, renderer), d = doc.water as WaterDoc | undefined;
    if (!d?.maps) return w;
    const maps = await Promise.all(d.maps.map(async (m) => {
      if (!m) return null;
      const p = new Uint8Array(await src.bin(m.file)), k = m.n * m.n, out = new Uint8Array(k * 4);
      for (let i = 0; i < k; i++) for (let c = 0; c < 4; c++) out[i * 4 + c] = p[c * k + i];
      const t = new THREE.DataTexture(out, m.n, m.n);
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      return t;
    }));
    doc.rings.forEach((r, i) => w.maps.push(maps[i] ? { t: maps[i]!, cx: r.cx, cz: r.cz, half: r.half } : null));
    if (d.position && d.index && d.body && d.bodies.length) {
      const [p, i, b] = await Promise.all([src.bin(d.position), src.bin(d.index), src.bin(d.body)]);
      const P = new Float32Array(p), who = new Uint8Array(b), n = P.length / 3, back = new Float32Array(n * 4), takes = new Float32Array(n * 4);
      for (let v = 0; v < n; v++) {
        const q = d.bodies[who[v]];
        back.set([...q.back, q.fetch], v * 4);
        takes.set([...q.takes, q.level === null ? 1 : 0], v * 4);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(P, 3));
      g.setAttribute('back', new THREE.BufferAttribute(back, 4));
      g.setAttribute('takes', new THREE.BufferAttribute(takes, 4));
      g.setIndex(new THREE.BufferAttribute(new Uint32Array(i), 1));
      const A = varying(attribute('back', 'vec4')) as N, B = varying(attribute('takes', 'vec4')) as N;
      w.add(g, { sea: false, back: A.xyz, takes: B.xyz, fetch: A.w, runs: B.w });
    }
    if (d.sea) {
      w.swell(d.sea, d.wind);
      w.seaMesh = w.add(disc(), { sea: true, back: vec3(...d.sea.back), takes: vec3(...d.sea.takes), fetch: float(Math.min(d.sea.fetch, 200)), runs: float(0) });
    }
    w.blow(d.wind);
    return w;
  }

  private add(g: THREE.BufferGeometry, k: Kind): THREE.Mesh {
    const full = this.material(k), plain = new THREE.MeshBasicNodeMaterial();
    if (k.sea) plain.positionNode = this.seaAt(false).at;
    plain.colorNode = vec4(k.back, 1);
    const cut = this.near(positionWorld.xz);
    plain.maskNode = cut.b.greaterThan(0.002);
    const mesh = new THREE.Mesh(g, full);
    mesh.frustumCulled = !k.sea;
    mesh.renderOrder = 5;
    this.meshes.push({ mesh, full, plain });
    this.group.add(mesh);
    return mesh;
  }

  private blow(speed: number): void {
    const v = this.sky.wind.value, l = Math.hypot(v.x, v.y) || 1;
    this.wind.value.set((v.x / l) * speed, (v.y / l) * speed);
  }

  /** The long waves: a swell from the open side, and the wind's own longest. Wave numbers follow deep water's law. */
  private swell(s: NonNullable<WaterDoc['sea']>, U: number): void {
    const wind = Math.atan2(this.sky.wind.value.y, this.sky.wind.value.x), from = ((s.toward - 90) * Math.PI) / 180;
    const F = Math.max(1, s.fetch) * 1000, wp = Math.max(22 * (G / U) * ((G * F) / U ** 2) ** -0.33, (0.855 * G) / U), windH = Math.min(0.0016 * Math.sqrt(F / G) * U, 0.21 * U * U / G);
    const set: [number, number, number][] = [ // height share, frequency, direction
      [s.swell * 0.62, 0.62, from], [s.swell * 0.42, 0.74, from + 0.16], [s.swell * 0.36, 0.55, from - 0.13], [s.swell * 0.22, 0.95, from - 0.3],
      [windH * 0.6, wp, wind], [windH * 0.45, wp * 1.22, wind + 0.42], [windH * 0.4, wp * 1.45, wind - 0.38],
    ];
    set.forEach(([H, w, a], i) => {
      const q = this.swells[i], k = (w * w) / G;
      q.k.value.set(Math.cos(a) * k, Math.sin(a) * k);
      q.a.value = Math.min(H / 2, 0.16 / k);
      q.w = w;
    });
  }

  // ---------------------------------------------------------------------------------------------- where

  /** The builder's map at xz: flow (r, g), root of the way in from the shore (b), rapids (a). Nothing where no water is near. */
  private near(xz: N): N {
    return Fn(() => {
      const out = vec4(0.502, 0.502, 0, 0).toVar(), found = float(0).toVar();
      this.maps.forEach((m, i) => {
        const r = this.doc.rings[i], uvm = xz.sub(vec2(r.cx - r.half, r.cz - r.half)).div(r.half * 2);
        const inside = step(max(abs(uvm.x.sub(0.5)), abs(uvm.y.sub(0.5))), 0.5 - 1.5 / r.classes.n);
        If(found.lessThan(0.5).and(inside.greaterThan(0.5)), () => {
          found.assign(1);
          if (m) out.assign(texture(m.t, uvm).level(0));
        });
      });
      return out;
    })();
  }

  /** The sea's surface under a vertex of the disc, and its slope there. */
  private seaAt(waves: boolean): { at: N } {
    const lvl = this.doc.water && (this.doc.water as WaterDoc).sea ? (this.doc.water as WaterDoc).sea!.level : 0;
    const at = Fn(() => {
      const p = positionGeometry.xz.add(this.centre).toVar(), y = float(lvl).sub(dot(p, p).mul(FALL)).toVar(), move = vec2(0).toVar();
      if (waves) {
        const far = length(positionGeometry.xz).toVar(), shore = this.shore(this.near(p).b).toVar(), calm = smoothstep(2, 45, shore).mul(0.9).add(0.1).toVar();
        for (const s of this.swells) {
          const k = length(s.k), ph = dot(s.k, p).sub(s.p), a = s.a.mul(calm).mul(oneMinus(smoothstep(1.2, 5, far.mul(k).mul(0.035)))).toVar();
          y.addAssign(sin(ph).mul(a));
          move.addAssign(s.k.div(max(k, 1e-5)).mul(cos(ph)).mul(a).mul(0.8));
        }
        const b = this.surf(p, shore).toVar();
        y.addAssign(b.x.mul(oneMinus(smoothstep(60, 260, far))));
      }
      return vec3(p.x.add(move.x), y, p.y.add(move.y));
    })();
    return { at };
  }

  private shore(b: N): N {
    return b.mul(b).mul((this.doc.water as WaterDoc).reach);
  }

  /** The surf `d` metres out: x how high the water stands, y how white it is. Waves come in sets, never quite straight. */
  private surf(p: N, d: N): N {
    const H = Math.min(1.6, 0.25 + ((this.doc.water as WaterDoc).sea?.swell ?? 0.4) * 1.1);
    return Fn(() => {
      const wob = texture(noiseTexture(), p.div(190)).level(0).r.sub(0.5).mul(1.6).add(texture(noiseTexture(), p.div(47)).level(0).r.sub(0.5).mul(0.35));
      const T = 8.2, q = d.div(d.mul(0.055).add(9)).add(wob).add(time.div(T)).toVar(), f = fract(q).toVar(), id = floor(q);
      const big = fract(sin(id.mul(91.7)).mul(437.5)).mul(0.7).add(0.45).mul(texture(noiseTexture(), p.div(120).add(id.mul(0.37))).level(0).r.add(0.45)).toVar();
      const zone = smoothstep(0.5, 6, d).mul(oneMinus(smoothstep(H * 20, H * 42, d))).toVar();
      // f runs 0 at the crest to 1 just ahead of the next one: steep toward the shore, long behind
      const back = exp(f.mul(-5.5)), face = smoothstep(0.90, 1, f);
      const crest = max(back, face).mul(big).mul(zone);
      const wash = sin(time.mul(6.2832 / T).add(wob.mul(6.2832)).add(d.mul(-0.22))).mul(0.5).add(0.5).mul(exp(d.div(-5))).mul(0.32 * H);
      const broke = oneMinus(smoothstep(H * 13, H * 26, d)).toVar();
      const white = max(exp(f.mul(-3.2)).mul(big).mul(1.5), face.mul(1.2)).mul(broke).mul(smoothstep(0.15, 1.2, d)).add(exp(d.div(-2.2)).mul(0.55)).add(face.mul(big).mul(zone).mul(0.5));
      return vec2(crest.mul(H * 0.62).add(wash), clamp(white, 0, 1.4));
    })();
  }

  // ---------------------------------------------------------------------------------------------- light

  /** The sky toward d, blurred as a rough surface blurs it. */
  private skyIn(d: N, rough: N): N {
    const u = atan(d.z, d.x).div(Math.PI * 2), v = sqrt(clamp(d.y, 0, 1).asin().div(Math.PI / 2));
    return texture(this.mirror.texture, vec2(fract(u.add(1)), clamp(v, 0.01, 0.99)).flipY()).level(rough.mul(5)).rgb;
  }

  private viewZ(at: N): N {
    return metres(this.depth.sample(at).r, cameraNear, cameraFar, this.reversed);
  }

  /** March from p (view space) along r until something stands in the way. xy: where on screen, z: how sure. */
  private march(p: N, r: N, tilt: N): N {
    const STEPS = 26;
    return Fn(() => {
      const out = vec3(0).toVar(), t = float(0).toVar(), last = float(0).toVar();
      const far = min(p.z.negate().mul(9).add(60), float(5000)).toVar(), j = interleavedGradientNoise(screenCoordinate.xy).toVar();
      const seen = (s: N) => {
        const q = p.add(r.mul(s)).toVar(), c = cameraProjectionMatrix.mul(vec4(q, 1)).toVar();
        const at = vec2(c.x.div(c.w).mul(0.5).add(0.5), float(0.5).sub(c.y.div(c.w).mul(0.5))).toVar();
        return { q, at };
      };
      Loop({ start: int(0), end: int(STEPS), type: 'int' }, ({ i }: N) => {
        const f = float(i).add(j).add(0.35).div(STEPS);
        t.assign(far.mul(f.mul(f).mul(f).mul(0.985).add(f.mul(0.015))));
        const { q, at } = seen(t);
        If(q.z.greaterThan(-0.2).or(at.x.lessThan(0)).or(at.x.greaterThan(1)).or(at.y.lessThan(0)).or(at.y.greaterThan(1)), () => { Break(); });
        const gap = q.z.negate().sub(this.viewZ(at)).toVar();
        If(gap.greaterThan(0), () => {
          // close in on where the ray went behind it
          const a = last.toVar(), b = t.toVar();
          for (let k = 0; k < 5; k++) {
            const m = a.add(b).mul(0.5).toVar(), s = seen(m);
            const over = step(this.viewZ(s.at), s.q.z.negate());
            b.assign(mix(b, m, over));
            a.assign(mix(m, a, over));
          }
          const s = seen(b), z = this.viewZ(s.at), g2 = s.q.z.negate().sub(z).toVar();
          const thick = b.sub(last).mul(0.12).add(z.mul(0.02)).add(0.4);
          If(g2.lessThan(thick), () => {
            const e = smoothstep(0, 0.07, s.at.x).mul(smoothstep(1, 0.93, s.at.x)).mul(smoothstep(0, 0.09, s.at.y));
            out.assign(vec3(s.at, e));
            Break();
          });
        });
        last.assign(t);
      });
      void tilt;
      return out;
    })();
  }

  /** Slope (xy) and the spread of slopes a pixel cannot show (z), from one tile laid `size` metres across and turned. */
  private chop(p: N, size: number, turn: number, drift: N, amp: N): N {
    const c = Math.cos(turn), s = Math.sin(turn);
    const q = p.sub(drift), t = texture(this.ripple, vec2(q.x.mul(c).add(q.y.mul(s)), q.y.mul(c).sub(q.x.mul(s))).div(size)).toVar();
    const m = vec2(t.x.mul(c).sub(t.y.mul(s)), t.x.mul(s).add(t.y.mul(c)));
    return vec3(m.mul(amp), max(t.z.sub(dot(t.xy, t.xy)), 0).mul(amp).mul(amp));
  }

  private material(K: Kind): THREE.NodeMaterial {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: true, side: THREE.DoubleSide });
    if (K.sea) m.positionNode = this.seaAt(true).at;
    const sky = this.sky;
    m.colorNode = Fn(() => {
      const P = positionWorld.toVar(), here = this.near(P.xz).toVar();
      If(here.b.lessThan(0.002), () => { Discard(); });
      const toEye = cameraPosition.sub(P).toVar(), dist = length(toEye).toVar(), V = toEye.div(dist).toVar();
      const zW = cameraViewMatrix.mul(vec4(P, 1)).z.negate().toVar(), shore = this.shore(here.b).toVar();
      const U = length(this.wind).toVar(), W = this.wind.div(max(U, 0.01)).toVar();

      // ---- the surface's shape
      const slope = vec2(0).toVar(), rough = float(0).toVar(), white = float(0).toVar(), lift = float(0).toVar();
      const put = (c: N) => { const v = c.toVar(); slope.addAssign(v.xy); rough.addAssign(v.z); };
      const wide = texture(noiseTexture(), P.xz.div(310).add(W.mul(time).mul(0.002))).r.toVar(), gust = wide.mul(1.1).add(0.45).toVar();
      const wa = (this.sky.wind.value as THREE.Vector2), dir = Math.atan2(wa.y, wa.x);
      if (!K.sea) {
        // running water carries its ripples; two copies take turns so none is stretched for long
        const flow = here.xy.sub(0.502).mul(255 / 31).mul(K.runs).toVar(), v = length(flow).toVar(), rapid = here.a.mul(K.runs).toVar();
        const T = 2.6, ph = time.div(T).add(texture(noiseTexture(), P.xz.div(61)).a.mul(0.15)).toVar(), f0 = fract(ph).toVar(), f1 = fract(ph.add(0.5)).toVar(), k0 = abs(f0.mul(2).sub(1)).toVar();
        const boil = texture(noiseTexture(), P.xz.sub(flow.mul(time).mul(0.35)).div(17)).r.toVar();
        const quick = v.mul(0.036).add(0.012).add(rapid.mul(0.16)).mul(boil.mul(1.5).add(0.25)).mul(smoothstep(0.1, 2.5, shore).mul(0.7).add(0.3)).mul(K.runs).toVar();
        for (const [f, w, o] of [[f0, oneMinus(k0), 0], [f1, k0, 7.3]] as [N, N, number][]) {
          const d = flow.mul(f.sub(0.5)).mul(T).add(o);
          for (const [size, turn, a] of [[6.1, 0.4, 0.8], [2.3, 2.2, 0.8], [0.83, 4.1, 0.65]]) put(this.chop(P.xz, size, turn, d, quick.mul(a).mul(w)));
        }
        // still water takes what the wind gives it over its own length
        const F = max(K.fetch, 0.02), blow = clamp(F.mul(3), 0, 1).sqrt().mul(oneMinus(K.runs).mul(0.85).add(0.15)).mul(smoothstep(0.2, 9, shore).mul(0.75).add(0.25)).mul(gust).toVar();
        const s = sqrt(U.mul(0.0021).add(0.0004)).mul(blow).toVar();
        put(this.chop(P.xz, 9.7, dir + 0.2, W.mul(time).mul(1.25), s.mul(clamp(F.mul(0.8), 0, 0.8))));
        put(this.chop(P.xz, 3.1, dir - 0.35, W.mul(time).mul(0.71), s.mul(0.8)));
        put(this.chop(P.xz, 1.07, dir + 0.55, W.mul(time).mul(0.42), s.mul(0.85)));
        const run = texture(this.lace, P.xz.sub(flow.mul(f0.sub(0.5)).mul(T)).div(3.7)).toVar(), run1 = texture(this.lace, P.xz.sub(flow.mul(f1.sub(0.5)).mul(T)).div(3.7).add(0.4)).toVar();
        const L = mix(run, run1, k0).toVar();
        white.assign(smoothstep(0.25, 0.95, rapid.mul(1.5).mul(boil.add(0.45)).add(L.g.mul(0.35)).sub(0.12)).mul(rapid.greaterThan(0.02).select(1, 0)));
      } else {
        for (const w of this.swells) {
          const k = length(w.k), ph = dot(w.k, P.xz).sub(w.p), a = w.a.mul(smoothstep(2, 45, shore).mul(0.9).add(0.1)), gone = smoothstep(0.25, 1.1, dist.mul(k).mul(0.0022).div(max(V.y, 0.02)));
          slope.addAssign(w.k.mul(cos(ph)).mul(a).mul(oneMinus(gone)));
          rough.addAssign(a.mul(k).pow(2).mul(0.5).mul(gone));
        }
        const s = sqrt(U.mul(0.0016).add(0.0006)).mul(gust.mul(0.6).add(0.5)).mul(smoothstep(0, 14, shore).mul(0.6).add(0.4)).toVar();
        put(this.chop(P.xz, 83, dir + 0.1, W.mul(time).mul(3.6), s.mul(0.72)));
        put(this.chop(P.xz, 29, dir - 0.45, W.mul(time).mul(2.1), s.mul(0.85)));
        put(this.chop(P.xz, 10.3, dir + 0.5, W.mul(time).mul(1.27), s));
        put(this.chop(P.xz, 3.7, dir - 0.2, W.mul(time).mul(0.76), s));
        put(this.chop(P.xz, 1.23, dir + 0.8, W.mul(time).mul(0.45), s.mul(0.9)));
        const b = this.surf(P.xz, shore).toVar(), e = 0.7;
        const near = oneMinus(smoothstep(160, 420, dist)).toVar();
        If(shore.lessThan(75).and(near.greaterThan(0)), () => {
          const bx = this.surf(P.xz.add(vec2(e, 0)), this.shore(this.near(P.xz.add(vec2(e, 0))).b)).x, bz = this.surf(P.xz.add(vec2(0, e)), this.shore(this.near(P.xz.add(vec2(0, e))).b)).x;
          slope.addAssign(vec2(bx.sub(b.x), bz.sub(b.x)).div(e).clamp(-0.9, 0.9).mul(near));
        });
        lift.assign(b.x);
        // foam: sheets where a wave breaks, thinning to lace, and scattered caps where the wind is up
        const l0 = texture(this.lace, P.xz.div(9.1).add(vec2(sin(time.mul(0.11)), time.mul(0.02)).mul(0.04))).toVar(), l1 = texture(this.lace, P.xz.div(2.7)).g;
        const lace = max(l0.g, l1.mul(0.8)).toVar(), cap = smoothstep(0.93, 1.12, texture(this.lace, vec2(dot(P.xz, vec2(W.y, W.x.negate())).mul(0.35), dot(P.xz, W).sub(time.mul(3.1))).div(41)).b.mul(0.62).add(texture(this.lace, P.xz.sub(W.mul(time).mul(1.7)).div(13)).b.mul(0.38)).add(smoothstep(5, 16, U).mul(0.42)).add(wide.sub(0.5).mul(0.3))).mul(smoothstep(5, 9, U)).mul(0.75);
        const w = b.y.add(cap.mul(lace)).toVar();
        white.assign(smoothstep(0.0, 0.42, w.sub(oneMinus(lace).mul(0.95)).add(w.mul(w).mul(0.35))));
      }
      white.assign(white.clamp(0, 1));

      // ---- what lies under: how much water is looked through, first straight, then where the light really comes from
      const straight = this.viewZ(screenUV).sub(zW).max(0).mul(dist.div(zW)).mul(V.y.abs()).toVar();
      const cover = smoothstep(0.0, 0.07, straight).toVar();
      slope.mulAssign(cover.mul(0.85).add(0.15));
      const Nn = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar(), nView = cameraViewMatrix.mul(vec4(Nn.sub(vec3(0, 1, 0)), 0)).xy;
      const bent = screenUV.add(nView.mul(vec2(1, -1)).mul(clamp(straight, 0, 2.5)).mul(0.22).div(max(zW, 1).mul(0.6).add(0.6))).clamp(0.001, 0.999).toVar();
      const zB = this.viewZ(bent).toVar();
      bent.assign(select(zB.lessThan(zW), screenUV, bent));
      const deep = select(zB.lessThan(zW), straight, zB.sub(zW).mul(dist.div(zW)).mul(V.y.abs())).toVar();
      const down = sqrt(oneMinus(oneMinus(V.y.mul(V.y)).div(1.777))), sunDown = sqrt(oneMinus(oneMinus(sky.sunDir.y.mul(sky.sunDir.y)).div(1.777)));
      const path = min(deep, float(400)).toVar(), T = exp(K.takes.negate().mul(path.div(down).add(path.div(sunDown).mul(0.75)))).toVar();
      const bed = this.frame.sample(bent).rgb.toVar();
      // light gathered by the ripples plays on a shallow bed
      const net = texture(this.lace, P.xz.sub(V.xz.mul(deep.mul(0.7))).div(2.9).add(time.mul(0.021))).r.min(texture(this.lace, P.xz.sub(V.xz.mul(deep.mul(0.7))).div(-3.7).add(time.mul(0.017))).r);
      bed.mulAssign(mix(float(1), net.mul(1.25).add(0.35), smoothstep(0.08, 0.5, deep).mul(exp(deep.mul(-0.55))).mul(oneMinus(smoothstep(20, 70, dist))).mul(smoothstep(0.02, 0.25, sky.sunDir.y)).mul(0.8)));
      const day = sky.key.mul(max(sky.sunDir.y, 0)).add(sky.clear(vec3(0.01, 1, 0)).mul(2.2)).div(Math.PI).toVar();
      // a wave with the light behind it glows
      const through = K.sea ? max(lift, 0).mul(pow(clamp(dot(V, sky.sunDir.negate()), 0, 1), 3)).mul(0.5) : float(0);
      const body = K.back.mul(day).mul(oneMinus(T)).mul(through.mul(vec3(1, 3, 2.4)).add(1));
      const under = bed.mul(T).add(body).toVar();

      // ---- what it mirrors
      const sigma = sqrt(rough.add(1e-5)).toVar(), c = clamp(dot(Nn, V), 0.0, 1).toVar();
      const F = float(0.02).add(pow(oneMinus(c), exp(sigma.mul(-2.69)).mul(5)).mul(0.98).div(sigma.pow(1.5).mul(22.7).add(1))).toVar();
      // seen low, the faces turned to the eye are the ones that show
      const lean = normalize(Nn.add(vec3(V.x, 0, V.z).mul(sigma).mul(oneMinus(V.y)).mul(0.9))).toVar();
      const R = reflect(V.negate(), lean).toVar();
      R.y.assign(max(R.y, 0.004));
      R.assign(normalize(R));
      const seen = this.skyIn(R, clamp(sigma.mul(2.4), 0, 0.8)).toVar();
      const hit = this.march(cameraViewMatrix.mul(vec4(P, 1)).xyz, cameraViewMatrix.mul(vec4(R, 0)).xyz, sigma).toVar();
      seen.assign(mix(seen, this.frame.sample(hit.xy).rgb, hit.z));

      // ---- the sun on it
      const H = normalize(V.add(sky.sunDir)), s2 = rough.mul(0.5).add(0.00006).toVar(), at = vec2(H.x, H.z).div(max(H.y, 0.05)).negate().sub(slope).toVar();
      const facing = exp(dot(at, at).div(s2.mul(-2))).div(s2.mul(Math.PI * 2));
      const fh = float(0.02).add(pow(oneMinus(clamp(dot(H, V), 0, 1)), 5).mul(0.98));
      const glint = sky.key.mul(fh).mul(facing).div(max(V.y, sigma.mul(0.5).add(0.02)).mul(4).mul(pow(max(H.y, 0.3), 4))).mul(oneMinus(hit.z)).mul(step(0.0, sky.sunDir.y)).min(vec3(400));

      const foam = day.mul(0.78).toVar();
      const col = mix(under, seen, F).add(glint).toVar();
      col.assign(mix(col, foam, white));
      return vec4(mix(this.frame.sample(screenUV).rgb, col, cover.max(white.mul(smoothstep(0, 0.02, straight)))), 1);
    })();
    return m;
  }

  // ---------------------------------------------------------------------------------------------- each frame

  /** `plain` draws it as a flat colour, for a camera that only wants to know what is where. */
  update(camera: THREE.PerspectiveCamera, plain = false): void {
    if (!this.meshes.length) return;
    for (const m of this.meshes) m.mesh.material = plain ? m.plain : m.full;
    if (this.seaMesh) this.centre.value.set(camera.position.x, camera.position.z);
    if (plain) return;
    const t = (performance.now() - this.clock0) / 1000;
    for (const s of this.swells) s.p.value = (Water.clock() * s.w) % (Math.PI * 2);
    const sun = this.sky.sunDir.value as THREE.Vector3;
    // the mirrored sky is painted again when the sun has moved or the cloud has drifted
    if (t - this.painted.t > 4 || sun.distanceToSquared(this.painted.sun) > 1e-6) {
      this.painted.t = t;
      this.painted.sun.copy(sun);
      const old = this.renderer.getRenderTarget(), tone = this.renderer.toneMapping, disc = this.sky.showDisc.value;
      this.sky.showDisc.value = 0;
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.renderer.setRenderTarget(this.mirror);
      this.painter.render(this.renderer);
      this.renderer.setRenderTarget(old);
      this.renderer.toneMapping = tone;
      this.sky.showDisc.value = disc;
    }
  }

  /** Seconds, the same the shaders' own clock runs on. */
  private static clock(): number {
    return performance.now() / 1000;
  }
}

/** The sea's grid: rings about the eye, close together near it and reaching past the horizon. */
function disc(): THREE.BufferGeometry {
  const A = 192, R = 170, p: number[] = [0, 0, 0], idx: number[] = [];
  for (let r = 0; r < R; r++) {
    const d = 0.4 * (130000 / 0.4) ** ((r / (R - 1)) ** 1.0);
    for (let a = 0; a < A; a++) p.push(Math.cos((a / A) * Math.PI * 2) * d, 0, Math.sin((a / A) * Math.PI * 2) * d);
  }
  for (let a = 0; a < A; a++) idx.push(0, 1 + ((a + 1) % A), 1 + a);
  for (let r = 0; r < R - 1; r++) for (let a = 0; a < A; a++) {
    const i = 1 + r * A + a, j = 1 + r * A + ((a + 1) % A);
    idx.push(i, j, i + A, j, j + A, i + A);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(idx);
  return g;
}
