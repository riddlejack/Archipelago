// What grows near the eye. Grass and stones follow the eye in tiles (plant-sward.ts); brush, flowers and reeds stand in
// squares of ground sown once each, always the same way, from the builder's list of what grows here.
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, clamp, cos, dot, float, length, mix, pow, renderGroup, sin, smoothstep, step, texture, time, transformNormalToView, uniform, uv, varyingProperty, vec3, vec4,
} from './nodes';
import type { Source, WorldDoc } from './load';
import { mulberry } from './noise';
import { GRAVEL, GRASS, MOWN, OPEN, PlantGround, ROCK } from './plant-ground';
import { growPlant, sprays, type Bloom } from './plant-grow';
import { Sward, shared, stoneSkin, thin, type Shared } from './plant-sward';
import type { Sky } from './sky';
import type { Layers, Terrain } from './terrain';
import type { Water } from './water';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const PLOT = 16, FACTS = 6; // metres along a sown square; numbers a plant: x y z height spin width
/** The share of a plant's sprays each level draws, and how far (in its own heights) before it starts to thin. */
const SHARES = [1, 0.36, 0.12, 0.022], WHOLE = 4.2, FALL = 0.95, NEAR = 2.5; // within NEAR metres nothing thins sooner than that, however crowded the view
const BUDGET = 300000; // triangles all of them may take; past it every plant thins sooner
const CLEAR = 1.2; // metres left open where the photographer stood

interface Kind {
  form: string; per: Float32Array; most: number; h: readonly [number, number]; wide: number; bush: boolean; wet: readonly [number, number] | null; slope: number;
  drift: number; reach: number; clear: number;
  /** the quickest water it stands beside, metres a second */
  still: number;
  /** it is tall enough for the laser to have met it: where a scan flew, it stands only where the scan says */
  seen: boolean; seed: number;
  levels: { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; a: THREE.InstancedBufferAttribute; b: THREE.InstancedBufferAttribute; n: number }[];
}

const lattice = (i: number, j: number, s: number) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Smooth noise over the ground, 0 to 1. */
function drifts(x: number, z: number, s: number): number {
  const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  return (lattice(i, j, s) * (1 - u) + lattice(i + 1, j, s) * u) * (1 - v) + (lattice(i, j + 1, s) * (1 - u) + lattice(i + 1, j + 1, s) * u) * v;
}

export class Plants {
  readonly group = new THREE.Group();
  private ground!: PlantGround;
  private shared!: Shared;
  private sward!: Sward;
  private scanned = false;
  private readonly kinds: Kind[] = [];
  private readonly plots = new Map<number, Float32Array[]>();
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private readonly lastTurn = new THREE.Quaternion(9, 0, 0, 0);
  private lastFov = 0;
  private readonly view = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere();
  private reach = 0;
  /** how much sooner than usual plants thin, so that a thicket costs no more than a meadow */
  private readonly strain = uniform(1).setGroup(renderGroup);

  static async load(src: Source, doc: WorldDoc, sky: Sky, terrain: Terrain, layers: Layers, water: Water): Promise<Plants> {
    const p = new Plants(), d = doc.plants;
    if (!d) return p;
    const [colour, low] = await Promise.all([src.bitmap(doc.rings[0].colour), d.low ? src.bin(d.low.file) : null]);
    p.ground = new PlantGround(terrain, doc, colour, low ? new Uint8Array(low) : null, water.near0);
    p.scanned = d.scanned;
    p.shared = shared(p.ground, sky, d);
    p.sward = new Sward(d, p.shared, layers);
    p.group.add(p.sward.group);
    const leafy = p.material(sky), rock = p.rock(layers);
    d.bushes.forEach((b, i) => p.kind(b.form, growPlant(b.form, 31 + i * 17, b.leaf, b.bloom), leafy, { per: b.per, h: b.h, wide: b.wide, wet: b.wet, slope: b.slope, reach: 100 }));
    d.flowers.forEach((f, i) => p.kind(f.form, growPlant(f.form, 91 + i * 13, f.colour, null, f as Bloom), leafy, { per: f.per, h: f.h, drift: 1, reach: f.form === 'thistle' ? 50 : 32, clear: 0.9, shades: f.form === 'thistle' ? 1 : 0 }));
    if (d.edge) {
      const all = (v: number) => Object.fromEntries([GRASS, GRAVEL, 0, 2, 6, 10, 11].map((c) => [c, v]));
      if (d.edge.sedge) p.kind('sedge', growPlant('sedge', 5, d.edge.leaf, null), leafy, { per: all(d.edge.sedge), h: [0.35, 0.75], wet: [0.3, 5], drift: 0.6, reach: 60, shades: 0, still: 0.7 });
      if (d.edge.reed) p.kind('reed', growPlant('reed', 6, d.edge.leaf, null), leafy, { per: all(d.edge.reed), h: d.edge.h, wet: [-1.6, 1.2], drift: 0.8, reach: 100, shades: 1, still: 0.25 });
    }
    p.kind('boulder', growPlant('boulder', 8, [1, 1, 1], null), rock, { per: { [ROCK]: 0.02, [GRAVEL]: 0.002 }, h: [0.25, 1.1], reach: 110, slope: 50, shades: 1, one: true });
    return p;
  }

  private kind(form: string, plant: ReturnType<typeof growPlant>, mat: THREE.Material,
    o: { per: Record<string, number>; h: readonly [number, number]; wide?: number; wet?: readonly [number, number] | null; slope?: number; drift?: number; reach: number; clear?: number; shades?: number; one?: boolean; still?: number }): void {
    const per = new Float32Array(17);
    for (const k of Object.keys(o.per)) per[+k] = o.per[k];
    const { geometry, counts } = plant.build(o.one ? [1] : SHARES), cap = [160, 700, 2600, 6000];
    const levels = counts.map((c, i) => {
      const geo = new THREE.InstancedBufferGeometry(), n = o.one ? 900 : cap[i];
      for (const k of Object.keys(geometry.attributes)) geo.setAttribute(k, geometry.getAttribute(k));
      geo.setIndex(new THREE.BufferAttribute(geometry.index!.array.slice(0, c), 1));
      const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
      a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('stands', a); geo.setAttribute('looks', b);
      geo.instanceCount = 0;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.receiveShadow = true;
      mesh.castShadow = i < (o.shades ?? 2);
      this.group.add(mesh);
      return { mesh, geo, a, b, n: 0 };
    });
    const bush = !!o.wide;
    this.kinds.push({ form, per, most: per.reduce((s, v) => Math.max(s, v), 0), h: o.h, wide: o.wide ?? 1, wet: o.wet ?? null, slope: Math.tan(((o.slope ?? 38) * Math.PI) / 180), drift: o.drift ?? 0, still: o.still ?? 9,
      reach: o.reach, clear: o.clear ?? CLEAR, bush, seen: bush && o.h[1] > 0.6 && form !== 'fern', seed: this.kinds.length * 101 + 7, levels });
    this.reach = Math.max(this.reach, o.reach);
  }

  /** Sow one square of ground: a list for each kind, the same whenever it is asked for. */
  private sow(i: number, j: number): Float32Array[] {
    const g = this.ground, x0 = g.x0 + i * PLOT, z0 = g.z0 + j * PLOT, out: number[][] = this.kinds.map(() => []);
    const put = (k: number, x: number, z: number, h: number, r: () => number) => {
      const K = this.kinds[k], c = g.classAt(x, z);
      if (c < 0 || Math.hypot(x, z) < K.clear + (K.wide > 1 ? 0.25 : 0) * h || g.slope(x, z) > K.slope) return;
      out[k].push(x, g.height(x, z) - 0.02 * h, z, h, r() * 6.283, 0.85 + r() * 0.35);
    };
    this.kinds.forEach((K, k) => {
      const r = mulberry((i * 73856093) ^ (j * 19349663) ^ (K.seed * 83492791));
      if (this.scanned && K.seen) return;
      const n = K.most * PLOT * PLOT * (K.drift ? 2.4 : 1.35), m = Math.floor(n) + (r() < n % 1 ? 1 : 0);
      for (let q = 0; q < m; q++) {
        const x = x0 + r() * PLOT, z = z0 + r() * PLOT, a = r(), s = r(), c = g.classAt(x, z);
        if (c < 0 || !K.per[c] || g.built(x, z) || (K.bush && g.mark(x, z) === OPEN)) continue;
        const w = g.nearWater(x, z);
        if (K.wet ? w < K.wet[0] || w > K.wet[1] || (K.still < 9 && g.runs(x, z) > K.still) : w < 0.6) continue;
        const d = drifts(x / (K.drift ? 8 : 13), z / (K.drift ? 8 : 13), K.seed), t = Math.min(1, Math.max(0, (d - 0.5) / 0.22));
        const like = K.drift ? (1 - K.drift) * 0.4 + t * t * (3 - 2 * t) * K.drift : 0.3 + 0.7 * d;
        if (a * K.most > K.per[c] * like) continue;
        put(k, x, z, K.h[0] + (K.h[1] - K.h[0]) * (s * s * 0.6 + d * 0.4), r);
      }
    });
    if (this.scanned) {
      // where the laser met something low, stand a bush that tall
      const r = mulberry((i * 73856093) ^ (j * 19349663) ^ 4242);
      for (let b = 0; b < PLOT; b++) for (let a = 0; a < PLOT; a++) {
        const x = x0 + a + 0.5, z = z0 + b + 0.5, v = g.mark(x, z);
        if (v < 28 || v > 250) continue;
        let top = true;
        for (let q = -1; q <= 1 && top; q++) for (let p = -1; p <= 1; p++) if (p || q) { const w = g.mark(x + p, z + q); if (w <= 250 && (w > v || (w === v && (q > 0 || (q === 0 && p > 0))))) { top = false; break; } }
        if (!top && !(v > 60 && lattice(Math.floor(x), Math.floor(z), 3) > 0.62)) continue;
        const c = g.classAt(x, z), water = g.nearWater(x, z);
        if (c < 0 || water < 0.2 || c === MOWN && v < 60) continue;
        let sum = 0, pick = -1;
        const roll = r();
        for (const pass of [0, 1]) {
          let s = 0;
          for (let k = 0; k < this.kinds.length; k++) {
            const K = this.kinds[k];
            if (!K.seen || (K.wet && (water < K.wet[0] || water > K.wet[1] * 2.5))) continue;
            // the species whose height this is, on the ground it likes
            const w = (K.per[c] + 0.004) * (K.wet ? 3 : 1) * Math.exp(-9 * Math.max(0, v / 100 - K.h[1] * 1.1) ** 2);
            if (pass === 0) sum += w; else if (pick < 0 && (s += w) >= roll * sum) pick = k;
          }
        }
        if (pick >= 0) put(pick, x + (r() - 0.5) * 0.7, z + (r() - 0.5) * 0.7, Math.min(v / 100, this.kinds[pick].h[1] * 1.45) * (0.95 + r() * 0.2), r);
      }
    }
    return out.map((v) => Float32Array.from(v));
  }

  private place(): { p: N; n: N; keep: N; at: N; h: N } {
    const at = attribute('stands', 'vec4') as N, look = attribute('looks', 'vec2') as N, hub = attribute('hub', 'vec4') as N, pos = attribute('position', 'vec3') as N, c = cos(look.x), s = sin(look.x);
    const away = length(this.shared.eye.sub(at.xyz)).toVar(), far = away.div(max1(at.w)).mul(mix(float(1), this.strain, clamp(away.sub(NEAR).div(NEAR * 4), 0, 1))), keep = clamp(pow(far.div(WHOLE), -FALL), 0.02, 1);
    // a spray leaves by shrinking, and those that stay grow to cover for it
    const size = smoothstep(keep, keep.mul(0.82), hub.w.mul(0.985)).mul(pow(keep, -0.33));
    const q = hub.xyz.add(pos.sub(hub.xyz).mul(size)).toVar(), k = at.w.mul(vec3(look.y, 1, look.y)), v = attribute('normal', 'vec3') as N;
    const turn = (a: N) => vec3(a.x.mul(c).sub(a.z.mul(s)), a.y, a.x.mul(s).add(a.z.mul(c)));
    return { p: turn(q.mul(k)), n: turn(v), keep, at, h: q.y };
  }

  private material(sky: Sky): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide }), S = this.shared, sheet = sprays();
    const vCol = varyingProperty('vec3', 'vPlantCol') as N, vNor = varyingProperty('vec3', 'vPlantNor') as N, vOcc = varyingProperty('vec3', 'vPlantOcc') as N;
    m.positionNode = Fn(() => {
      const { p, n, at, h } = this.place(), tint = attribute('tint', 'vec4') as N;
      const blow = length(sky.wind).add(0.01), gust = S.gust(at.xz), sway = h.max(0).pow(1.6).mul(at.w).mul(blow.min(12).mul(0.006));
      const w = sky.wind.div(blow).mul(gust.add(0.15)).mul(sway).add(vec2sin(p, at).mul(sway).mul(0.35));
      const lum = dot(S.ground.colourNode(at.xz), vec3(0.3, 0.6, 0.1));
      vCol.assign(tint.rgb.mul(mix(float(1), clamp(lum.div(0.11), 0.6, 1.5), 0.3)));
      vNor.assign(n);
      vOcc.assign(vec3(tint.w.abs(), step(0, tint.w), 0));
      return at.xyz.add(p).add(vec3(w.x, 0, w.y));
    })();
    const s = texture(sheet, uv()).bias(-1.8), base = vCol.mul(s.rgb.mul(2)).mul(mix(float(0.32), float(1.05), vOcc.x));
    const f = thin(sky, S.eye, vNor, vec3(0, 1, 0), base, vOcc.y.mul(vOcc.x.mul(0.6).add(0.4)), float(0.5), vOcc.y.mul(0.8), 0.45);
    m.colorNode = vec4(f.col, s.a.mul(1.2));
    m.alphaTest = 0.4;
    m.normalNode = transformNormalToView(f.normal);
    m.roughnessNode = float(0.85);
    m.specularIntensityNode = float(0.25); // felted and matt: a plain surface this rough turns white against the sun
    m.metalnessNode = float(0);
    m.aoNode = vOcc.x;
    m.shadowSide = THREE.DoubleSide;
    return m;
  }

  private rock(layers: Layers): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshStandardNodeMaterial(), vCol = varyingProperty('vec3', 'vRockCol') as N, vNor = varyingProperty('vec3', 'vRockNor') as N, vOcc = varyingProperty('float', 'vRockOcc') as N;
    m.positionNode = Fn(() => {
      const at = attribute('stands', 'vec4') as N, look = attribute('looks', 'vec2') as N, c = cos(look.x), s = sin(look.x), v = attribute('position', 'vec3') as N, n = attribute('normal', 'vec3') as N;
      const turn = (a: N) => vec3(a.x.mul(c).sub(a.z.mul(s)), a.y, a.x.mul(s).add(a.z.mul(c)));
      vCol.assign(this.shared.ground.colourNode(at.xz).mul(look.y.mul(0.9)));
      vNor.assign(turn(n));
      vOcc.assign((attribute('tint', 'vec4') as N).w.abs());
      return at.xyz.add(turn(v.mul(vec3(look.y, 1, look.y))).mul(at.w));
    })();
    stoneSkin(m, layers, vCol.mul(vOcc.mul(0.4).add(0.6)), vNor, float(0));
    m.aoNode = vOcc;
    return m;
  }

  update(camera: THREE.PerspectiveCamera, force = false): void {
    if (!this.ground) return;
    const e = camera.position, tan = Math.tan((camera.fov * Math.PI) / 360);
    this.shared.eye.value.copy(e);
    this.shared.px.value = innerHeight / (2 * tan);
    if (!force && this.last.distanceToSquared(e) < 0.16 && Math.abs(this.lastTurn.dot(camera.quaternion)) > 0.99996 && this.lastFov === camera.fov) return;
    this.last.copy(e);
    this.lastTurn.copy(camera.quaternion);
    this.lastFov = camera.fov;
    camera.updateMatrixWorld();
    this.view.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    this.sward.select(e, this.view);
    const zoom = Math.min(1, Math.max(0.3, tan / 0.466)); // a long lens sees far plants large
    for (let i = 0; i < (force ? 5 : 1); i++) {
      this.stand(e, force);
      let n = 0;
      for (const K of this.kinds) for (const l of K.levels) n += (l.n * l.geo.index!.count) / 3;
      const s = this.strain.value, want = Math.min(8, Math.max(zoom, s * (n / BUDGET) ** 0.9));
      // it settles over a few views, and holds still once it is near enough
      if (Math.abs(want / s - 1) < 0.12 || (n < BUDGET && s === zoom)) break;
      this.strain.value = force ? want : s + (want - s) * 0.5;
      if (!force) { this.last.x = 1e9; break; }
    }
  }

  /** Hand the graphics card the plants in view, each at the level its size on screen asks for. */
  private stand(e: THREE.Vector3, force: boolean): void {
    const g = this.ground, side = Math.floor((g.half * 2) / PLOT), ci = Math.floor((e.x - g.x0) / PLOT), cj = Math.floor((e.z - g.z0) / PLOT), R = Math.ceil(this.reach / PLOT);
    for (const K of this.kinds) for (const l of K.levels) l.n = 0;
    let sown = 0;
    for (let ring = 0; ring <= R; ring++) for (let j = -ring; j <= ring; j++) for (let i = -ring; i <= ring; i += Math.abs(j) === ring || ring === 0 ? 1 : ring * 2) {
      const a = ci + i, b = cj + j;
      if (a < 0 || b < 0 || a >= side || b >= side) continue;
      const x = g.x0 + (a + 0.5) * PLOT, z = g.z0 + (b + 0.5) * PLOT, d = Math.hypot(x - e.x, z - e.z) - PLOT * 0.71;
      if (d > this.reach) continue;
      this.ball.center.set(x, g.height(x, z) + 0.5, z);
      this.ball.radius = PLOT * 0.95;
      // what is just out of sight still throws its shadow in
      if (d > 6 && !this.view.intersectsSphere(this.ball)) continue;
      const key = b * side + a;
      let plot = this.plots.get(key);
      if (!plot) {
        if (sown >= 8 && !force && this.plots.size > 60) { this.last.x = 1e9; continue; } // the rest next frame
        sown++;
        this.plots.set(key, (plot = this.sow(a, b)));
      }
      for (let k = 0; k < this.kinds.length; k++) {
        const K = this.kinds[k], p = plot[k], one = K.levels.length === 1;
        if (d > K.reach) continue;
        for (let q = 0; q < p.length; q += FACTS) {
          const L = Math.hypot(p[q] - e.x, p[q + 1] - e.y, p[q + 2] - e.z), h = p[q + 3], far = (L / h) * (1 + (this.strain.value - 1) * Math.min(1, Math.max(0, (L - NEAR) / (NEAR * 4)))), out = K.reach * Math.min(1, 0.45 + h * 0.6);
          if (L > out) continue;
          // the level that still holds every spray the shader keeps at this distance
          const keep = Math.min(1, (far / WHOLE) ** -FALL);
          let l = one ? 0 : keep > SHARES[1] ? 0 : keep > SHARES[2] ? 1 : keep > SHARES[3] ? 2 : 3;
          while (l < K.levels.length && K.levels[l].n >= K.levels[l].a.count) l++;
          if (l >= K.levels.length) continue;
          const V = K.levels[l], A = V.a.array as Float32Array, B = V.b.array as Float32Array, n = V.n++;
          A[n * 4] = p[q]; A[n * 4 + 1] = p[q + 1]; A[n * 4 + 2] = p[q + 2]; A[n * 4 + 3] = h * Math.min(1, (out - L) / (out * 0.12));
          B[n * 2] = p[q + 4]; B[n * 2 + 1] = p[q + 5] * K.wide;
        }
      }
    }
    if (this.plots.size > 1400) this.plots.clear();
    for (const K of this.kinds) for (const l of K.levels) {
      l.geo.instanceCount = l.n;
      l.mesh.visible = l.n > 0;
      if (l.n) l.a.needsUpdate = l.b.needsUpdate = true;
    }
  }

  /** What is being drawn, for checking the budget. */
  stats(): { draws: number; triangles: number; by: Record<string, number> } {
    const by: Record<string, number> = {};
    let draws = 0, triangles = 0;
    const add = (name: string, n: number) => { if (n) { by[name] = Math.round(n); draws++; triangles += n; } };
    if (this.ground) {
      this.sward.tiles.forEach((t, i) => add(`tiles${i}`, t.triangles));
      add('turf', this.sward.turf.triangles);
      for (const [k, K] of this.kinds.entries()) K.levels.forEach((l, i) => add(`${K.form}${k}.${i} x${l.n}`, (l.n * l.geo.index!.count) / 3));
    }
    return { draws, triangles: Math.round(triangles), by };
  }
}

const max1 = (v: N): N => v.max(0.01);
/** A small flutter, out of step from plant to plant. */
const vec2sin = (p: N, at: N): N => vec3(sin(time.mul(3.1).add(at.x.mul(1.7)).add(p.y.mul(2))), sin(time.mul(2.3).add(at.z.mul(1.3)).add(p.x)), 0).xy;
