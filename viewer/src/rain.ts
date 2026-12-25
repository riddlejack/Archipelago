// RAIN. One pass over the world as it was drawn, before it is made into a picture: the ground is dark and wet and mirrors what stands
// on it, water gathers in the low places of streets and pavements and rings where drops fall, the drops themselves come down between
// here and things (the closed sky and the thick air are `Sky.rain`). No material knows of it, and while it is dry there is nothing of it at all:
// no shader, no texture, no pass.
//
// What is ground is asked of the terrain, not of the picture: a map of heights and kinds, a metre a cell, made when it first rains. What
// lies within a hand of that height and faces up is wet ground; what is higher (cars, people, sills) is left as it is.
// The mirror is of the picture itself (what is out of the frame cannot be mirrored: there the grey of the sky stands in).
import * as THREE from 'three/webgpu';
import type { Sky } from './sky';
import type { Street } from './street';
import type { Terrain } from './terrain';
import { glints } from './glint';
import { noiseTexture } from './noise';
import { Break, Fn, If, Loop, abs, atan, clamp, cross, dFdx, dFdy, dot, float, floor, fract, length, max, min, mix, normalize, pow, reflect, screenUV, select, sin, smoothstep, sqrt, texture, uniform, vec2, vec3, vec4 } from './nodes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const NAN = 1e6;
const STEPS = 26;

/** The sum of a square round each cell over its count: how high the ground is about there. */
function mean(h: Float32Array, n: number, r: number): Float32Array {
  const out = new Float32Array(n * n), t = new Float32Array(n * n), w = 2 * r + 1, at = (i: number): number => Math.max(0, Math.min(n - 1, i));
  for (let j = 0; j < n; j++) { let s = 0; for (let i = -r; i <= r; i++) s += h[j * n + at(i)]; for (let i = 0; i < n; i++) { t[j * n + i] = s / w; s += h[j * n + at(i + r + 1)] - h[j * n + at(i - r)]; } }
  for (let i = 0; i < n; i++) { let s = 0; for (let j = -r; j <= r; j++) s += t[at(j) * n + i]; for (let j = 0; j < n; j++) { out[j * n + i] = s / w; s += t[at(j + r + 1) * n + i] - t[at(j - r) * n + i]; } }
  return out;
}

export class Rain {
  /** how hard it rains, 0 to 1, as it is now: it comes and goes over some seconds, and the ground dries more slowly */
  readonly falling = uniform(0);
  readonly wet = uniform(0);
  private want = 0;
  private readonly time = uniform(0);
  private readonly unproject = uniform(new THREE.Matrix4());
  private readonly world = uniform(new THREE.Matrix4());
  private readonly clip = uniform(new THREE.Matrix4());
  private readonly eye = uniform(new THREE.Vector3());
  private readonly nf = uniform(new THREE.Vector2(0.1, 1e5));
  private readonly reversed = uniform(1);
  private readonly slant = uniform(new THREE.Vector2(0.08, 0.03));
  private readonly was = new THREE.Vector3(NAN, 0, 0);
  private target: THREE.RenderTarget | null = null;
  private quad: THREE.QuadMesh | null = null;

  constructor(private readonly pass: THREE.PassNode, private readonly renderer: THREE.WebGPURenderer, private readonly camera: THREE.PerspectiveCamera, private readonly sky: Sky, private readonly terrain: Terrain, private readonly streets: () => Street, private readonly ring: { half: number; cx: number; cz: number }) {
    // drawn as soon as the world has been, and before anything is made of it
    const p = pass as unknown as { updateBefore(f: unknown): unknown }, before = p.updateBefore.bind(p);
    p.updateBefore = (f) => { const r = before(f); if (!this.later) this.over(); return r; };
  }
  /** the world is drawn in pieces, and whoever does that says when it is whole (pieces.ts) */
  later = false;
  over(): void { if (this.wet.value > 0.002) this.draw();
  }

  get hard(): number { return this.want; }
  /** Let it rain so hard, or stop; `now` without waiting for it. `damp`: how wet the ground is all the same, after a shower or when snow melts;
   *  `white`: how much of open land, pavements and roads lies under snow, which is no mirror. */
  set(hard: number, now = false, damp = 0, white: [number, number, number] = [0, 0, 0]): void {
    this.want = hard;
    this.damp = damp;
    this.white.value.set(...white);
    if (now) { this.falling.value = hard; this.wet.value = Math.max(hard, damp); }
  }
  private damp = 0;
  private readonly white = uniform(new THREE.Vector3());

  /** Each frame. */
  step(dt: number, clock: number): void {
    const f = this.falling, w = this.wet, go = (v: number, to: number, s: number): number => { const n = to + (v - to) * Math.exp(-dt / s); return Math.abs(n - to) < 0.004 ? to : n; };
    f.value = go(f.value, this.want, 1.6);
    const aim = Math.max(Math.min(1, this.want * 1.6), this.damp);
    w.value = go(w.value, aim, aim > w.value ? 3.5 : 14);
    this.time.value = clock % 600;
    if (f.value <= 0) return;
    // to one who goes, drops come from ahead
    const p = this.camera.position, v = Number.isFinite(this.was.x) && this.was.x !== NAN && dt > 0 ? this.was.clone().sub(p).divideScalar(-dt) : new THREE.Vector3();
    if (v.length() < 40) this.slant.value.lerp(new THREE.Vector2(0.08 - v.x / 7.5, 0.03 - v.z / 7.5), 1 - Math.exp(-dt * 5));
    this.was.copy(p);
  }

  /** Heights, how low each spot lies among its neighbours, and how much of a mirror it can be. */
  private chart(): THREE.DataTexture {
    const { terrain } = this, street = this.streets(), { half, cx, cz } = this.ring, n = Math.min(1024, Math.round(half * 2)), c = (half * 2) / n, h = new Float32Array(n * n), kind = new Uint8Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = cx - half + (i + 0.5) * c, z = cz - half + (j + 0.5) * c, k = terrain.classAt(x, z);
      h[j * n + i] = street.footing(x, z, terrain.height(x, z));
      kind[j * n + i] = street.isRoad(k) ? 2 : street.isPaved(k) ? 1 : 0;
    }
    const about = mean(h, n, 4), px = new Uint16Array(n * n * 4), H = THREE.DataUtils.toHalfFloat, base = terrain.height(cx, cz);
    for (let i = 0; i < n * n; i++) { px[i * 4] = H(h[i] - base); px[i * 4 + 1] = H(Math.max(-1, Math.min(1, (about[i] - h[i]) * 8))); px[i * 4 + 2] = H(kind[i] / 2); px[i * 4 + 3] = H(1); }
    const t = new THREE.DataTexture(px, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.name = 'where rain gathers';
    t.needsUpdate = true;
    t.userData.kept = true;
    this.base.value = base;
    return t;
  }
  private readonly base = uniform(0);

  private make(): THREE.QuadMesh {
    const colour = this.pass.getTextureNode('output') as N, deep = this.pass.getTextureNode('depth') as N, map = this.chart(), noise = noiseTexture();
    const { half, cx, cz } = this.ring, lie = vec4(cx - half, cz - half, 1 / (half * 2), 0), { wet, falling, time } = this;
    /** metres from the eye along its axis */
    const metres = (at: N): N => { const d = deep.sample(at).x, near = this.nf.x, far = this.nf.y, r = near.mul(far).div(far.sub(near).mul(d).add(near)), p = near.mul(far).div(far.sub(far.sub(near).mul(d))); return select(this.reversed.greaterThan(0.5), r, p); };
    /** the world's way through a point of the picture, one metre along the eye's axis */
    const ray = (at: N): N => { const q = this.unproject.mul(vec4(at.x.mul(2).sub(1), float(1).sub(at.y.mul(2)), 0.5, 1)).toVar(), v = q.xyz.div(q.w).toVar(); return this.world.mul(vec4(v.div(v.z.negate()), 0)).xyz; };
    const hash = (p: N): N => fract(sin(p.dot(vec2(127.1, 311.7))).mul(43758.5453));
    /** where a point of the world is in the picture, and how far along the eye's axis */
    const where = (p: N): N => { const q = this.clip.mul(vec4(p, 1)).toVar(); return vec3(q.x.div(q.w).mul(0.5).add(0.5), float(0.5).sub(q.y.div(q.w).mul(0.5)), q.w); };

    const m = new THREE.NodeMaterial();
    m.name = 'rain';
    m.fragmentNode = Fn(() => {
      const at = screenUV.toVar(), was = colour.sample(at).toVar(), z = metres(at).toVar(), way = ray(at).toVar(), out = max(was.rgb, 0).toVar(), moves = was.a.toVar();
      const p = this.eye.add(way.mul(z)).toVar(), far = z.mul(length(way)).toVar(), look = normalize(way).toVar();
      const grey = this.sky.around(float(1)).mul(0.34).toVar(); // what falling water and a covered sky send from everywhere
      const l = p.xz.sub(lie.xy).mul(lie.z).toVar(), here = texture(map, l).toVar();
      const inside = l.x.greaterThan(0.002).and(l.y.greaterThan(0.002)).and(l.x.lessThan(0.998)).and(l.y.lessThan(0.998));
      const n0 = normalize(cross(dFdx(p), dFdy(p))).toVar(), up = abs(n0.y);
      If(inside.and(far.lessThan(420)), () => {
        const off = abs(p.y.sub(here.x).sub(this.base)), ground = oneLess(off, float(0.16).add(far.mul(0.0022))).mul(smoothstep(0.8, 0.93, up)).mul(wet).mul(float(1).sub(mix(mix(this.white.x, this.white.y, smoothstep(0.2, 0.5, here.z)), this.white.z, smoothstep(0.6, 0.95, here.z)))).toVar();
        If(ground.greaterThan(0.01), () => {
          const hard = smoothstep(0.2, 0.5, here.z), road = smoothstep(0.6, 0.95, here.z);
          const n1 = texture(noise, p.xz.mul(0.043)).r, n2 = texture(noise, p.xz.mul(0.31).add(0.37)).r;
          // water stands where the ground is low among its surroundings, and in shallow hollows nobody has measured
          const pool = smoothstep(0.56, 0.68, n1.mul(0.72).add(n2.mul(0.16)).add(here.y.mul(0.30)).add(mix(float(0.06), float(0.02), road)).add(wet.mul(0.05))).mul(hard).toVar();
          const film = mix(float(0.10), float(0.62), hard).toVar();
          out.mulAssign(mix(float(1), mix(float(0.74), mix(float(0.52), float(0.40), pool), hard), ground));
          // rings, two sets out of step
          const ring = vec2(0).toVar(), close = smoothstep(26, 7, far).mul(falling);
          If(close.greaterThan(0.01), () => {
            for (const [s, k] of [[2.6, 0], [3.7, 17.3]] as const) {
              const g = p.xz.mul(s).add(k), c = floor(g), r = hash(c), t = fract(time.mul(1.35).add(r)), o = vec2(hash(c.add(3.1)), hash(c.add(7.7))).sub(0.5).mul(0.5), d = fract(g).sub(0.5).sub(o), q = length(d);
              const wave = sin(q.sub(t.mul(0.46)).mul(46)).mul(smoothstep(0.09, 0, abs(q.sub(t.mul(0.46))))).mul(float(1).sub(t));
              ring.addAssign(d.div(max(q, 1e-3)).mul(wave));
            }
            ring.mulAssign(close);
          });
          // the road's own grain lies under the film and breaks the mirror, more the thinner the water; every frame throws anew and the frames are added up
          const seed = at.mul(vec2(1931.7, 1277.3)).add(fract(time.mul(7.13)).mul(91.7)), j1 = hash(seed).sub(0.5), j2 = hash(seed.add(19.19)).sub(0.5);
          const rough = mix(float(0.06), float(0.005), pool);
          const n = normalize(vec3(j1.mul(rough).mul(0.45).add(ring.x.mul(0.10).mul(mix(0.25, 1, pool))), 1, j2.mul(rough).add(ring.y.mul(0.10).mul(mix(0.25, 1, pool))))).toVar();
          const r = reflect(look, n).toVar();
          r.y.assign(abs(r.y));
          const cosv = clamp(dot(look.negate(), n), 0, 1), fresnel = float(0.025).add(pow(float(1).sub(cosv), 5).mul(0.975));
          const seen = grey.mul(mix(float(1.5), float(2.2), smoothstep(0, 0.5, r.y))).toVar(), d = float(0.25).toVar(), step = float(0.30).toVar(), hit = float(0).toVar(), prev = float(0).toVar();
          Loop(STEPS, () => {
            prev.assign(d);
            d.addAssign(step.mul(j2.mul(0.35).add(1)));
            step.mulAssign(1.235);
            const q = where(p.add(r.mul(d))).toVar();
            If(q.z.lessThan(0.05).or(q.x.lessThan(0)).or(q.x.greaterThan(1)).or(q.y.lessThan(0)).or(q.y.greaterThan(1)), () => { Break(); });
            const s = metres(q.xy).toVar();
            If(s.lessThan(q.z.sub(0.02)).and(s.greaterThan(q.z.sub(max(step.mul(1.6), 0.7)))), () => { hit.assign(1); Break(); });
          });
          If(hit.greaterThan(0.5), () => {
            const a = prev.toVar(), b = d.toVar();
            Loop(5, () => { const c = a.add(b).mul(0.5).toVar(), q = where(p.add(r.mul(c))).toVar(); If(metres(q.xy).lessThan(q.z.sub(0.02)), () => { b.assign(c); }).Else(() => { a.assign(c); }); });
            const q = where(p.add(r.mul(b))).toVar(), edge = min(min(q.x, float(1).sub(q.x)), min(q.y, float(1).sub(q.y)));
            // on a thin film each lamp is drawn out into a streak: a few looks up and down the picture for one
            const tall = rough.mul(b.div(b.add(far))).mul(0.55), sum = vec3(0).toVar();
            for (const k of [-1.0, -0.45, 0, 0.45, 1.0]) sum.addAssign(min(max(colour.sample(clamp(q.xy.add(vec2(0, tall.mul(k + 0.2).add(tall.mul(j1).mul(0.6)))), 0.001, 0.999)).rgb, 0), vec3(40)));
            seen.assign(mix(seen, sum.div(5), smoothstep(0, 0.06, edge)));
          }).Else(() => {
            // nothing in the way: the sky, if it is in the picture there
            const q = where(p.add(r.mul(4000))).toVar();
            If(q.z.greaterThan(0).and(q.x.greaterThan(0)).and(q.x.lessThan(1)).and(q.y.greaterThan(0)).and(q.y.lessThan(1)), () => { If(metres(q.xy).greaterThan(900), () => { seen.assign(mix(seen, max(colour.sample(q.xy).rgb, 0), smoothstep(0, 0.12, min(q.y, min(q.x, float(1).sub(q.x)))))); }); });
          });
          out.assign(mix(out, seen, fresnel.mul(mix(film, float(1), pool)).mul(ground)));
          // lamps and headlights are too small and too often out of the frame for the mirror: their streaks are reckoned
          out.addAssign(glints(p, normalize(vec3(ring.x.mul(0.05), 1, ring.y.mul(0.05))), float(1), this.eye, mix(float(0.15), float(0.055), pool)).mul(mix(film, float(1), pool)).mul(ground));
          moves.assign(select(pool.mul(close).mul(ground).greaterThan(0.25), min(moves, 0.3), moves));
        });
      });
      // the drops between here and there: on three round walls about the eye, each a sheet of short streaks
      If(falling.greaterThan(0.01), () => {
        const flat = length(look.xz), az = atan(look.x, look.z), tall = look.y.div(max(flat, 0.05));
        // (as long as the eye keeps a drop: a hand's breadth or two close by, where a longer one would stand across a third of the picture)
        for (const [r, w, fall, much, long] of [[1.6, 0.006, 7.6, 0.34, 0.13], [4.2, 0.013, 8.1, 0.44, 0.22], [10, 0.030, 8.6, 0.42, 0.34]] as const) {
          If(far.greaterThan(sqrt(float(1).add(tall.mul(tall))).mul(r)).and(abs(tall).lessThan(2.2)), () => {
            const side = vec2(look.z, look.x.negate()).div(max(flat, 0.05)), lean = dot(this.slant, side), y = tall.mul(r), u = az.mul(r).add(y.mul(lean)).div(w), col = floor(u), h1 = hash(vec2(col, r)), v = y.add(this.eye.y).add(time.mul(fall)).div(1.7).add(h1.mul(37)), row = floor(v), h2 = hash(vec2(col, row.add(r)));
            const a = abs(fract(u).sub(0.5)), b = fract(v), line = smoothstep(0.5, 0.12, a).mul(smoothstep(0, long * 0.25, b)).mul(smoothstep(long, long * 0.4, b)).mul(select(h2.lessThan(falling.mul(0.19)), 1, 0)).mul(smoothstep(2.2, 1.2, abs(tall)));
            // a drop shows what is behind it upside down, so against a bright sky it is dark and before a dark wall it is bright
            out.assign(mix(out, grey.mul(2.1).add(out.mul(0.4)), line.mul(much)));
            moves.assign(select(line.greaterThan(0.15), min(moves, 0.2), moves));
          });
        }
      });
      return vec4(out, moves);
    })();
    m.blending = THREE.NoBlending;
    m.depthTest = m.depthWrite = false;
    m.toneMapped = false;
    return new THREE.QuadMesh(m);
  }

  private draw(): void {
    const { renderer, camera, pass } = this, to = (pass as unknown as { renderTarget: THREE.RenderTarget }).renderTarget, w = to.width, h = to.height;
    if (!this.quad) this.quad = this.make();
    if (!this.target) this.target = new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    camera.updateMatrixWorld();
    this.unproject.value.copy(camera.projectionMatrixInverse);
    this.world.value.copy(camera.matrixWorld);
    this.clip.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.eye.value.setFromMatrixPosition(camera.matrixWorld);
    this.nf.value.set(camera.near, camera.far);
    this.reversed.value = renderer.reversedDepthBuffer ? 1 : 0;
    const back = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    this.quad.render(renderer);
    renderer.setRenderTarget(back);
    renderer.copyTextureToTexture(this.target.texture, to.texture);
  }
}
/** 1 well under `most`, 0 over it. */
const oneLess = (v: N, most: N): N => smoothstep(most, most.mul(0.6), v);
