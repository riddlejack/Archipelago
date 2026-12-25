// The water of fountains: photocopy/fountains.py says where each jet leaves and how fast, which rims water runs over and where it
// lies; here it is thrown. A jet is a few hundred clumps of drops, each sent off, spread and brought down again by the sums any
// thrown thing follows, so nothing is kept from frame to frame. Drops are white in the sun, whitest with it behind them.
import * as THREE from 'three/webgpu';
import {
  Discard, Fn, If, attribute, cameraPosition, cameraViewMatrix, clamp, cos, cross, dFdx, dFdy, dot, exp, float, fract, length, lights, max, mix, normalize, oneMinus,
  positionGeometry, positionWorld, pow, property, reflect, renderGroup, sin, smoothstep, texture, uniform, varying, vec2, vec3, vec4,
} from './nodes';
import { type Rope, ropeLook, ropeMesh, ropes, splash } from './fountain-rope';
import { type Plume, patter, plumeLook, plumeMesh, plumeOf, stands } from './fountain-plume';
import { type Light, lampLight } from './lamplight';
import type { WorldDoc } from './load';
import { noiseTexture } from './noise';
import type { Sky } from './sky';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** Each jet is x, y, z, its speed along x, y, z, its breadth and the height it lands at; each veil a radius, a height and where that lands. */
export interface FountainDoc { at: [number, number, number]; r: number; jets: number[][]; veils: number[][]; pools: { y: number; r?: number; line?: [number, number][] }[] }

/** Nobody stands in a fountain's basin or on its rim: whether a spot is in one, and whether any lies within a square round it. */
export function basins(doc: { fountains?: FountainDoc[] }): { in: (x: number, z: number) => boolean; by: (x: number, z: number, r: number) => boolean } {
  const RIM = 0.9, all = (doc.fountains ?? []).flatMap((f) => f.pools.map((p) => p.line ?? (p.r ? Array.from({ length: 12 }, (_, i): [number, number] => [f.at[0] + p.r! * Math.cos(i * Math.PI / 6), f.at[2] + p.r! * Math.sin(i * Math.PI / 6)]) : [])))
    .filter((l) => l.length > 2).map((l) => ({ l, x0: Math.min(...l.map((q) => q[0])) - RIM, x1: Math.max(...l.map((q) => q[0])) + RIM, z0: Math.min(...l.map((q) => q[1])) - RIM, z1: Math.max(...l.map((q) => q[1])) + RIM }));
  return {
    in: (x, z) => all.some(({ l, x0, x1, z0, z1 }) => {
      if (x < x0 || x > x1 || z < z0 || z > z1) return false;
      let on = false;
      for (let i = 0, j = l.length - 1; i < l.length; j = i++) {
        const [ax, az] = l[i], [bx, bz] = l[j], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        if ((ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2 < RIM * RIM) return true;
        if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) on = !on;
      }
      return on;
    }),
    by: (x, z, r) => all.some((q) => x > q.x0 - r && x < q.x1 + r && z > q.z0 - r && z < q.z1 + r),
  };
}

const G = 9.81, SEEN = 260;

/** Lamps under the water, which every city lights at dusk. */
export function fountainLights(all: FountainDoc[] | undefined): Light[] {
  return (all ?? []).filter((f) => f.r > 1.6).map((f) => ({ x: f.at[0], y: f.at[1] + 0.8, z: f.at[2], ground: f.at[1], lumen: Math.min(f.r, 9) * 0.45, tone: [1, 0.86, 0.62] }));
}

export class Fountains {
  readonly group = new THREE.Group();
  private readonly time = uniform(0).setGroup(renderGroup) as N;
  private readonly each: { at: THREE.Vector3; r: number; group: THREE.Group }[] = [];

  constructor(doc: WorldDoc, private readonly sky: Sky) {
    if (!doc.fountains?.length) return;
    const drops = this.drops(), veil = this.veil(), pool = this.pool(), sheaf = doc.fountains.map((f) => ropes(f.jets));
    const rope = sheaf.some((q) => q.ropes.length) ? ropeLook(this.sunlit(new THREE.MeshLambertNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })), this.time, this.sky.sunDir, (P) => this.white(P)) : null;
    const standing = doc.fountains.map((f, i) => f.jets.map((j, k): Plume | null => (!sheaf[i].bound.has(k) && stands(j) ? plumeOf(j) : null)));
    const plume = standing.some((q) => q.some(Boolean)) ? plumeLook(this.sunlit(new THREE.MeshLambertNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })), this.time, this.sky.sunDir, this.sky.wind, (P) => this.white(P)) : null;
    doc.fountains.forEach((f, i) => {
      const g = new THREE.Group();
      this.pools(f, g, pool);
      if (f.veils.length) this.veils(f, g, veil);
      if (f.jets.length) this.jets(f, g, drops, sheaf[i], standing[i]);
      if (rope && sheaf[i].ropes.length) g.add(ropeMesh(sheaf[i].ropes, rope));
      const up = standing[i].filter((p) => p !== null);
      if (plume && up.length) g.add(plumeMesh(up, plume));
      for (const m of g.children) m.receiveShadow = true;
      this.group.add(g);
      this.each.push({ at: new THREE.Vector3(...f.at), r: f.r, group: g });
    });
  }

  update(camera: THREE.Camera, time: number): void {
    this.time.value = time;
    for (const f of this.each) f.group.visible = f.at.distanceTo(camera.position) < SEEN + f.r * 20;
  }

  private jets(f: FountainDoc, to: THREE.Group, m: THREE.Material, sheaf: { ropes: Rope[]; bound: Map<number, Rope> }, standing: (Plume | null)[]): void {
    const from: number[] = [], go: number[] = [], how: number[] = [];
    // (of a sheaf that is drawn as one rope, and of a jet that stands, only a few fine drops are left, which fly beside it)
    [...f.jets, ...sheaf.ropes.filter((r) => !r.lone).flatMap(splash), ...standing.flatMap((p) => (p ? patter(p) : []))].forEach(([x, y, z, ax, ay, az, whole, land], j) => {
      const tied = sheaf.bound.get(j), fine = !!tied || !!standing[j], wide = fine ? whole * (standing[j] ? 0.12 : tied!.lone ? 0.3 : 0.22) : whole, [vx, vy, vz] = tied ? [ax, ay, az].map((v, c) => v + (tied.go[c] - v) * 0.6) : [ax, ay, az];
      const life = (vy + Math.sqrt(vy * vy + 2 * G * Math.max(y - land, 0))) / G, way = Math.max(life * vy, Math.hypot(life * vx, life * vz, y - land)), n = Math.round(Math.min(260, Math.max(20, way / (wide * 1.7)) * (fine ? 0.35 : 1)));
      for (let k = 0; k < n; k++) { from.push(x, y, z, life); go.push(vx, vy, vz, wide); how.push((k + 0.5) / n, ((j * 0.618 + k * 0.7549) % 1), j); }
    });
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1);
    g.setAttribute('position', q.attributes.position); g.setIndex(q.index);
    g.setAttribute('source', new THREE.InstancedBufferAttribute(new Float32Array(from), 4)); g.setAttribute('go', new THREE.InstancedBufferAttribute(new Float32Array(go), 4)); g.setAttribute('how', new THREE.InstancedBufferAttribute(new Float32Array(how), 3));
    g.instanceCount = how.length / 3;
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 8;
    to.add(mesh);
  }

  private veils(f: FountainDoc, to: THREE.Group, m: THREE.Material): void {
    const P: number[] = [], A: number[] = [], I: number[] = [], n = 48, rows = 7;
    for (const [r, y, land] of f.veils) {
      const last = Math.sqrt((2 * (y - land)) / G), o = P.length / 3;
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2, t = (j / rows) * last, q = r + 0.03 + t * 0.35; // it leaves the lip with a little way on it
        P.push(f.at[0] + Math.cos(a) * q, y - (G * t * t) / 2, f.at[2] + Math.sin(a) * q);
        A.push(a * r, t, j / rows, a);
      }
      for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const k = o + j * (n + 1) + i; I.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('fall', new THREE.Float32BufferAttribute(A, 4)); g.setIndex(I);
    const mesh = new THREE.Mesh(g, m);
    mesh.renderOrder = 7;
    to.add(mesh);
  }

  private pools(f: FountainDoc, to: THREE.Group, m: THREE.Material): void {
    const fall = f.jets.map((j) => { const t = (j[4] + Math.sqrt(j[4] * j[4] + 2 * G * Math.max(j[1] - j[7], 0))) / G; return [j[0] + j[3] * t, j[7], j[2] + j[5] * t]; });
    for (const p of f.pools) {
      const g = p.r ? new THREE.CircleGeometry(p.r, 48) : new THREE.ShapeGeometry(new THREE.Shape(p.line!.map(([x, z]) => new THREE.Vector2(x, -z))));
      g.rotateX(-Math.PI / 2);
      g.translate(p.r ? f.at[0] : 0, p.y, p.r ? f.at[2] : 0);
      // how near the falling water each point lies: it is broken and white there. The ring under a veil, and wherever a jet comes down
      const at = g.attributes.position, stir = new Float32Array(at.count * 4);
      const land = f.veils.find((v) => Math.abs(v[2] - p.y) < 0.25), mine = fall.filter((q) => Math.abs(q[1] - p.y) < 0.4), mean = mine.length ? mine.reduce((s, q) => s + Math.hypot(q[0] - f.at[0], q[2] - f.at[2]), 0) / mine.length : -9;
      for (let i = 0; i < at.count; i++) stir.set([f.at[0], f.at[2], land ? land[0] + 0.03 + Math.sqrt((2 * (land[1] - land[2])) / G) * 0.35 : -9, mean], i * 4);
      g.setAttribute('stir', new THREE.BufferAttribute(stir, 4));
      const mesh = new THREE.Mesh(g, m);
      to.add(mesh);
    }
  }

  /** Only the sun lights it, from wherever it looks: so the shadows of houses fall on the water too (kept-shadow.ts), and what else shines is added. */
  private sunlit(m: THREE.MeshLambertNodeMaterial): THREE.MeshLambertNodeMaterial {
    m.lightsNode = lights([this.sky.sun]);
    m.normalNode = normalize(cameraViewMatrix.mul(vec4(this.sky.sunDir, 0)).xyz);
    return m;
  }

  /** What a cloud of drops at P sends to the eye, white: how much of the sun goes through it and off it, and what comes from the sky, and from lamps after dark. */
  private white(P: N): { sun: N; sky: N } {
    const sky = this.sky, all = sky.around(float(0.35)).toVar(), grey = vec3(dot(all, vec3(0.2126, 0.7152, 0.0722)));
    const on = dot(normalize(P.sub(cameraPosition)), sky.sunDir).toVar();
    const through = float(0.62).add(pow(clamp(on, 0, 1), 6).mul(1.9)).add(oneMinus(on.abs()).mul(0.12));
    // light that has been through a hundred drops comes from all sides, so a low sun colors them less than it does a wall
    const key = sky.key.toVar(), plain = mix(vec3(1), vec3(dot(key, vec3(0.2126, 0.7152, 0.0722))).div(max(key, 1e-4)).clamp(0.6, 1.6), 0.55);
    return { sun: plain.mul(through).mul(0.92), sky: mix(all, grey, 0.85).mul(1.25).add(lampLight(P, float(0.6)).mul(0.6)).mul(0.92) };
  }

  private drops(): THREE.Material {
    const m = this.sunlit(new THREE.MeshLambertNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })), rest = property('vec3', 'vSkyOnWater') as N;
    (m as N).emissiveNode = rest;
    const q = varying((positionGeometry as N).xy) as N, state = varying(vec4(0), 'vJet') as N, where = varying(vec3(0), 'vJetAt') as N;
    m.positionNode = Fn(() => {
      const from = attribute('source', 'vec4') as N, go = attribute('go', 'vec4') as N, how = attribute('how', 'vec3') as N, life = from.w;
      const turn = this.time.div(life).add(how.x).toVar(), t = fract(turn).mul(life).toVar(), seed = fract(how.y.add(turn.floor().mul(0.381))).toVar();
      // no two clumps leave quite alike, nor does the pump push evenly
      const a = seed.mul(6.2832 * 7), off = vec3(cos(a), 0, sin(a)).mul(fract(seed.mul(17.3)).mul(go.w.mul(1.6).add(0.20))), push = float(1).sub(fract(seed.mul(41.7)).pow(2).mul(0.24)).add(sin(this.time.mul(2.3).add(how.z)).mul(0.012));
      const v0 = go.xyz.mul(push).add(off).toVar(), v = v0.sub(vec3(0, G, 0).mul(t)).toVar(), blow = vec3(this.sky.wind.x, 0, this.sky.wind.y).mul(t.mul(t)).mul(0.022);
      const p = from.xyz.add(v0.mul(t)).sub(vec3(0, G / 2, 0).mul(t).mul(t)).add(blow).toVar();
      const old = t.div(life).toVar(), wide = go.w.mul(t.mul(1.3).add(1)).mul(fract(seed.mul(23.1)).mul(0.7).add(0.75)).toVar(), long = wide.mul(1.3).add(length(v).mul(0.016)).toVar();
      const way = normalize(v).toVar(), eye = normalize(cameraPosition.sub(p)).toVar(), side = normalize(cross(way, eye)).toVar(), up = normalize(cross(eye, side));
      const facing = (positionGeometry as N).xy.toVar();
      p.addAssign(side.mul(facing.x).mul(wide.mul(2))).addAssign(up.mul(facing.y).mul(long.mul(2)));
      state.assign(vec4(old, seed, wide, t));
      where.assign(p);
      return p;
    })();
    m.colorNode = Fn(() => {
      const old = state.x, seed = state.y, d = length(q.mul(2)).toVar();
      If(d.greaterThan(1), () => { Discard(); });
      // whole at the pipe, then strings, then a loose handful of drops
      const uv = vec2(q.x.mul(0.20), q.y.mul(0.13)).mul(3.0).add(vec2(seed.mul(7.1), seed.mul(3.7))).toVar(), px = max(length(dFdx(where)), length(dFdy(where))).toVar();
      const lumps = texture(noiseTexture(), uv).r, fine = texture(noiseTexture(), uv.mul(3.1).add(0.37)).r, grain = lumps.mul(0.6).add(fine.mul(0.4)).toVar(), loose = smoothstep(0.02, 0.45, old).toVar();
      const cut = smoothstep(mix(float(0.2), float(0.76), loose), mix(float(0.45), float(0.80), loose), grain.add(oneMinus(d).mul(0.22))).toVar();
      const far = smoothstep(0.01, 0.06, px); // from far a handful of drops is a faint white blur
      const body = mix(cut, mix(float(0.3), float(0.02), loose), far).mul(smoothstep(1, 0.35, d)).toVar();
      const alpha = body.mul(mix(float(0.85), float(0.85), loose)).mul(smoothstep(1, 0.93, old)).toVar();
      If(alpha.lessThan(0.01), () => { Discard(); });
      const W = this.white(where), some = mix(float(0.45), float(1.05), fract(seed.mul(61.3)).mul(0.6).add(grain.sub(0.45).mul(2.4)).clamp(0, 1)).toVar(); // each clump is lit by the drops about it: some white, some gray
      rest.assign(W.sky.mul(some));
      return vec4(vec3(W.sun.mul(some)), alpha);
    })();
    return m;
  }

  private veil(): THREE.Material {
    const m = this.sunlit(new THREE.MeshLambertNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })), rest = property('vec3', 'vSkyOnWater') as N;
    (m as N).emissiveNode = rest;
    const F = varying(attribute('fall', 'vec4')) as N;
    m.colorNode = Fn(() => {
      const u = F.x, t = F.y.toVar(), when = this.time.sub(t).toVar(), P = positionWorld;
      const n = (x: N, y: N): N => (texture(noiseTexture(), vec2(x, y)) as N).r;
      // it finds the same low places in the rim always, and leaves the rest dry; and it comes in beads
      const sway = n(u.mul(0.31), when.mul(0.12)).sub(0.5).mul(t).mul(0.35), string = n(u.add(sway).mul(0.95), float(0.33).add(when.mul(0.015))).mul(0.6).add(n(u.add(sway).mul(3.3), float(0.71)).mul(0.4)).toVar();
      const beads = n(u.mul(1.7), when.mul(1.35)).mul(0.6).add(n(u.mul(5.1), when.mul(3.1)).mul(0.4)).toVar(), apart = smoothstep(0.05, 0.5, t).toVar();
      const body = smoothstep(0.43, 0.68, string.add(beads.sub(0.5).mul(mix(float(0.15), float(0.8), apart)))).toVar(), alpha = body.mul(mix(float(0.42), float(0.66), apart)).mul(smoothstep(1, 0.9, F.z)).toVar();
      If(alpha.lessThan(0.01), () => { Discard(); });
      const W = this.white(P), some = beads.sub(0.3).mul(1.6).clamp(0.7, 1.05).toVar();
      rest.assign(W.sky.mul(some));
      return vec4(vec3(W.sun.mul(some)), alpha);
    })();
    return m;
  }

  private pool(): THREE.Material {
    const m = this.sunlit(new THREE.MeshLambertNodeMaterial()), rest = property('vec3', 'vSkyOnWater') as N, S = varying(attribute('stir', 'vec4')) as N, sky = this.sky;
    (m as N).emissiveNode = rest;
    m.colorNode = Fn(() => {
      const P = positionWorld, from = P.xz.sub(S.xy).toVar(), d = length(from).toVar(), T = this.time;
      const n = (x: N, y: N): N => (texture(noiseTexture(), vec2(x, y)) as N).r;
      // rings run out from where the water comes down, crossed by the chop that a full basin never loses
      const near = exp(d.sub(S.z).abs().mul(-3)).add(exp(d.sub(S.w).abs().mul(-2.2))).min(1).toVar(), px = max(length(dFdx(P)), length(dFdy(P))).toVar(), seen = smoothstep(0.12, 0.02, px);
      const chop = (q: N): N => n(q.x.mul(0.52).add(T.mul(0.10)), q.y.mul(0.52)).add(n(q.x.mul(0.61), q.y.mul(0.61).sub(T.mul(0.13)))).add(n(q.x.mul(1.7).sub(T.mul(0.31)), q.y.mul(1.7)).mul(0.45));
      const e = 0.03, h0 = chop(P.xz).toVar(), slope = vec2(chop(P.xz.add(vec2(e, 0))).sub(h0), chop(P.xz.add(vec2(0, e))).sub(h0)).mul(near.mul(1.1).add(0.45)).mul(seen).toVar();
      slope.addAssign(from.div(d.max(0.05)).mul(sin(d.mul(17).sub(T.mul(9))).mul(0.05).mul(seen)));
      const nor = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar(), eye = normalize(cameraPosition.sub(P)).toVar(), c = clamp(dot(nor, eye), 0.02, 1), fres = pow(oneMinus(c), 5).mul(0.98).add(0.02).toVar();
      const ray = reflect(eye.negate(), nor).toVar();
      ray.y.assign(ray.y.abs().max(0.03));
      const glint = pow(clamp(dot(ray, sky.sunDir), 0, 1), 900).mul(60).toVar();
      // through it the stained stone of the bottom, with the light the ripples gather playing on it
      const lit = sky.around(float(1)).mul(0.8).add(lampLight(P, float(0.4)).mul(1.5)).toVar(), play = pow(clamp(oneMinus(h0.sub(1.2).abs().mul(2.6)), 0, 1), 3).mul(0.55).add(0.75);
      const bottom = vec3(0.20, 0.27, 0.25).mul(play).toVar(), foam = pow(near, 2.2).mul(smoothstep(0.44, 0.66, n(P.x.mul(1.7).add(P.z.mul(0.9)).add(T.mul(0.2)), P.z.mul(1.7).sub(P.x.mul(0.9))).mul(0.5).add(n(P.x.mul(2.3).sub(P.z.mul(3.1)), P.z.mul(2.3).add(P.x.mul(3.1)).sub(T.mul(0.4))).mul(0.5)))).mul(0.6);
      const W = this.white(P);
      rest.assign(mix(mix(bottom.mul(lit), sky.clear(ray), fres), W.sky, foam));
      return mix(bottom.mul(max(sky.sunDir.y, 0)).mul(oneMinus(fres)).add(glint.mul(fres).mul(Math.PI)), vec3(W.sun), foam);
    })();
    return m;
  }
}
