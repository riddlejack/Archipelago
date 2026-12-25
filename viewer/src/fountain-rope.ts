// A thick jet, as a great statue or a fire pump throws it, holds together: a rope of water, clear and round where it leaves, drawn into strands on its way and torn
// into white where it comes down. photocopy tells it as a sheaf of thin jets from one mouth; drawn as drops alone the sheaf was a curtain of flakes. Here the sheaf
// is found again and gets one ribbon that always turns its face to the eye, with a pattern that travels with the water.
import * as THREE from 'three/webgpu';
import { Discard, Fn, If, attribute, cameraPosition, cross, dot, float, mix, normalize, oneMinus, positionGeometry, property, smoothstep, sqrt, texture, varying, vec2, vec3, vec4 } from './nodes';
import { noiseTexture } from './noise';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** One rope: where it leaves, its speed, half its breadth there, how fast it spreads across and along its arc, how long it falls and how high it lands. */
export interface Rope { from: [number, number, number]; go: [number, number, number]; wide: number; across: number; along: number; life: number; land: number; /** how fine its pattern is, 1 for a rope as thick as an arm */ fine: number; lone?: boolean }

const G = 9.81, LEAST = 6;

/** The sheaves among a fountain's jets, and in which of them a jet is. */
export function ropes(jets: number[][]): { ropes: Rope[]; bound: Map<number, Rope> } {
  const out: Rope[] = [], bound = new Map<number, Rope>();
  jets.forEach((j, i) => {
    if (bound.has(i)) return;
    const speed = Math.hypot(j[3], j[5]);
    if (speed < 1.5) return; // (what stands straight up is a plume, and falls back through itself)
    const kin = jets.map((_, k) => k).filter((k) => {
      const q = jets[k], v = Math.hypot(q[3], q[5]);
      return !bound.has(k) && Math.hypot(q[0] - j[0], q[1] - j[1], q[2] - j[2]) < 0.45 && v > 1.5 && (q[3] * j[3] + q[5] * j[5]) / (v * speed) > 0.93;
    });
    if (kin.length < LEAST) return;
    const mean = (c: number): number => kin.reduce((s, k) => s + jets[k][c], 0) / kin.length;
    const from: Rope['from'] = [mean(0), mean(1), mean(2)], go: Rope['go'] = [mean(3), mean(4), mean(5)], land = mean(7);
    const v = Math.hypot(go[0], go[2]), l = [-go[2] / v, go[0] / v], off = (f: (q: number[]) => number): number => Math.sqrt(kin.reduce((s, k) => s + f(jets[k]) ** 2, 0) / kin.length);
    const life = (go[1] + Math.sqrt(go[1] ** 2 + 2 * G * Math.max(from[1] - land, 0))) / G;
    if (life < 0.4) return;
    const most = (0.07 * Math.max(from[1] - land, v * life * 0.5)) / life; // a rope keeps together: it is no broader where it lands than some seventh of its fall
    const rope: Rope = {
      from, go, life, land, fine: 1, wide: Math.max(...kin.map((k) => Math.hypot(jets[k][0] - from[0], jets[k][1] - from[1], jets[k][2] - from[2]))) + mean(6) * 1.5,
      across: Math.min(1.6 * off((q) => (q[3] - go[0]) * l[0] + (q[5] - go[2]) * l[1]), most), along: Math.min(1.6 * Math.hypot(off((q) => Math.hypot(q[3], q[5]) - v), off((q) => q[4] - go[1])), most),
    };
    out.push(rope);
    kin.forEach((k) => bound.set(k, rope));
  });
  // a thin jet that flies in a bow, alone or one of a ring, holds together in the same way
  jets.forEach((j, i) => {
    const speed = Math.hypot(j[3], j[5]), life = (j[4] + Math.sqrt(j[4] ** 2 + 2 * G * Math.max(j[1] - j[7], 0))) / G;
    if (bound.has(i) || speed < 0.3 || speed < j[4] * 0.09 || life < 0.25) return;
    const loose = 0.1 + j[6] * 1.5, rope: Rope = { from: [j[0], j[1], j[2]], go: [j[3], j[4], j[5]], life, land: j[7], wide: j[6] * 0.85, across: loose, along: loose, fine: 4, lone: true };
    out.push(rope);
    bound.set(i, rope);
  });
  return { ropes: out, bound };
}

/** What it throws up where it lands: short jets, as the fountain's own are told. */
export function splash(r: Rope): number[][] {
  const out: number[][] = [], x = r.from[0] + r.go[0] * r.life, z = r.from[2] + r.go[2] * r.life, reach = r.wide + r.across * r.life;
  for (let i = 0; i < 22; i++) {
    const a = i * 2.39996, q = Math.sqrt((i + 0.5) / 22) * reach, up = 1.3 + ((i * 0.618) % 1) * 2.1;
    out.push([x + Math.cos(a) * q, r.land + 0.02, z + Math.sin(a) * q, Math.cos(a) * 0.7 + r.go[0] * 0.05, up, Math.sin(a) * 0.7 + r.go[2] * 0.05, 0.022, r.land]);
  }
  return out;
}

export function ropeMesh(all: Rope[], m: THREE.Material): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 1, 10, 40);
  g.setAttribute('position', q.attributes.position); g.setIndex(q.index);
  const put = (name: string, of: (r: Rope) => number[], size: number): void => { g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(all.flatMap(of)), size)); };
  put('source', (r) => [...r.from, r.life], 4); put('go', (r) => [...r.go, r.wide], 4); put('how', (r) => [r.across, r.along, r.from[0] * 0.37 + r.from[2] * 0.71, r.fine], 4);
  g.instanceCount = all.length;
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  return mesh;
}

/** `white`: what a cloud of drops at a place sends to the eye, from the sun and from the sky (fountains.ts). */
export function ropeLook(m: THREE.MeshLambertNodeMaterial, time: N, sun: N, white: (P: N) => { sun: N; sky: N }): THREE.Material {
  const rest = property('vec3', 'vSkyOnRope') as N, state = varying(vec4(0), 'vRope') as N, where = varying(vec3(0), 'vRopeAt') as N, turned = varying(vec3(0), 'vRopeSide') as N, pace = varying(float(1), 'vRopePace') as N;
  (m as N).emissiveNode = rest;
  m.positionNode = Fn(() => {
    const from = attribute('source', 'vec4') as N, go = attribute('go', 'vec4') as N, how = attribute('how', 'vec4') as N, G3 = vec3(0, G, 0);
    const s = (positionGeometry as N).x.toVar(), t = float(0.5).sub((positionGeometry as N).y).mul(from.w).toVar();
    const p = from.xyz.add(go.xyz.mul(t)).sub(G3.mul(t.mul(t).mul(0.5))).toVar(), way = normalize(go.xyz.sub(G3.mul(t))).toVar(), eye = normalize(cameraPosition.sub(p)).toVar();
    const side = normalize(cross(way, eye)).toVar(), l = normalize(vec3(go.z.negate(), 0, go.x)).toVar(), n = cross(way, l);
    // as broad as its sheaf looks from here
    const half = go.w.mul(oneMinus(smoothstep(0, 0.12, t).mul(0.25))).add(t.mul(sqrt(dot(side, l).mul(how.x).pow(2).add(dot(side, n).mul(how.y).pow(2)).add(1e-5)))).toVar();
    p.addAssign(side.mul(s.mul(half)));
    state.assign(vec4(s, t, t.div(from.w), how.z));
    where.assign(p); turned.assign(side); pace.assign(how.w);
    return p;
  })();
  m.colorNode = Fn(() => {
    const s = state.x.toVar(), t = state.y.toVar(), old = state.z.toVar(), own = state.w, clock = time.sub(t).mul(pace).toVar();
    const n = (x: N, y: N): N => (texture(noiseTexture(), vec2(x, y)) as N).r;
    // everything here goes with the water: what left at one moment stays side by side all the way down
    const sway = n(own, clock.div(pace).mul(0.21)).sub(0.5).mul(old).mul(0.5), x = s.add(sway).toVar();
    const strand = n(x.mul(0.33).add(own), clock.mul(0.62)).mul(0.55).add(n(x.mul(1.15).add(own), clock.mul(1.7)).mul(0.45)).toVar(), grain = n(x.mul(3.1).add(own), clock.mul(5.3)).toVar();
    const apart = smoothstep(0.22, 0.95, old).toVar(), edge = s.abs().toVar();
    const bar = mix(float(0.10), float(0.40), apart).add(edge.mul(edge).mul(edge).mul(mix(float(0.42), float(0.50), apart))).toVar();
    const lump = strand.add(grain.sub(0.5).mul(mix(float(0.10), float(0.42), apart))).toVar();
    const body = smoothstep(bar, bar.add(mix(float(0.16), float(0.20), apart)), lump).toVar(), clear = smoothstep(0.20, 0.03, old).toVar();
    const alpha = body.mul(mix(float(0.94), float(0.86), apart)).mul(oneMinus(clear.mul(oneMinus(edge.mul(edge))).mul(0.45))).toVar();
    If(alpha.lessThan(0.01), () => { Discard(); });
    // round, with a side to the sun and a side from it; what stands proud is lit and shades the hollows, which let one see into gray water
    const fine = n(x.mul(7.3).add(own), clock.mul(11.7)).toVar(), relief = lump.sub(bar).div(oneMinus(bar)).add(fine.sub(0.5).mul(0.35)).clamp(0, 1).toVar();
    const W = white(where), bright = mix(float(0.20), float(0.80), smoothstep(0.05, 0.62, relief)).mul(float(0.86).add(s.mul(dot(turned, sun)).mul(0.42))).toVar();
    rest.assign(W.sky.mul(bright.mul(0.75).add(0.22)));
    return vec4(vec3(W.sun.mul(bright)), alpha);
  })();
  return m;
}
