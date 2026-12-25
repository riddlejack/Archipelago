// A jet that stands straight up: a white core that climbs, slows and breaks at its head, and what falls back round it. Drawn as clumps of drops alone it was a
// bundle of flakes. Here it is one upright sheet that turns to the eye. Each spot of it holds water that left the pipe at two known moments, once on its way up and
// once on its way down, and the pattern is looked up by those, so that it climbs, slows, hangs and falls as thrown water does. A round of foam lies about its foot.
import * as THREE from 'three/webgpu';
import { Discard, Fn, If, attribute, cameraPosition, dFdy, dot, float, length, max, min, mix, normalize, oneMinus, positionGeometry, property, smoothstep, sqrt, texture, varying, vec2, vec3, vec4 } from './nodes';
import { noiseTexture } from './noise';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** Where it leaves, how fast, half its breadth there and how high it comes down. */
export interface Plume { from: [number, number, number]; up: number; wide: number; land: number }

const G = 9.81;

/** Does a jet stand, or as good as? */
export const stands = (j: number[]): boolean => j[4] > 1.8 && Math.hypot(j[3], j[5]) < j[4] * 0.09;
export const plumeOf = (j: number[]): Plume => ({ from: [j[0], j[1], j[2]], up: j[4], wide: j[6], land: j[7] });
const rise = (p: Plume): number => p.up ** 2 / (2 * G);
/** Half its breadth in all, with what falls beside it. */
const reach = (p: Plume): number => p.wide * 1.2 + rise(p) * 0.13;

/** What jumps up where it falls back: short jets, as the fountain's own are told. */
export function patter(p: Plume): number[][] {
  const r = reach(p) * 0.75, up = Math.min(1.7, 0.5 + p.up * 0.09);
  return Array.from({ length: 7 }, (_, i) => { const a = i * 2.39996, q = Math.sqrt((i + 0.5) / 7) * r; return [p.from[0] + Math.cos(a) * q, p.land + 0.02, p.from[2] + Math.sin(a) * q, Math.cos(a) * 0.22, up * (0.7 + ((i * 0.618) % 1) * 0.5), Math.sin(a) * 0.22, 0.008, p.land]; });
}

export function plumeMesh(all: Plume[], m: THREE.Material): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry(), upright = new THREE.PlaneGeometry(2, 1, 2, 12).translate(0, 0.5, 0), flat = new THREE.PlaneGeometry(2, 2).translate(0, 0, 1);
  const P = [...upright.attributes.position.array, ...flat.attributes.position.array], o = upright.attributes.position.count;
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex([...[...flat.index!.array].map((i) => i + o), ...upright.index!.array]);
  const put = (name: string, of: (p: Plume) => number[], size: number): void => { g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(all.flatMap(of)), size)); };
  put('source', (p) => [...p.from, p.land], 4); put('how', (p) => [p.up, p.wide, reach(p), (p.from[0] * 0.37 + p.from[2] * 0.71) % 1], 4);
  g.instanceCount = all.length;
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  return mesh;
}

/** `white`: what a cloud of drops at a place sends to the eye, from the sun and from the sky (fountains.ts). */
export function plumeLook(m: THREE.MeshLambertNodeMaterial, time: N, sun: N, wind: N, white: (P: N) => { sun: N; sky: N }): THREE.Material {
  const rest = property('vec3', 'vSkyOnPlume') as N, state = varying(vec4(0), 'vPlume') as N, own = varying(vec4(0), 'vPlumeOwn') as N, where = varying(vec3(0), 'vPlumeAt') as N, turned = varying(vec3(0), 'vPlumeSide') as N;
  (m as N).emissiveNode = rest;
  m.positionNode = Fn(() => {
    const from = attribute('source', 'vec4') as N, how = attribute('how', 'vec4') as N, q = positionGeometry as N, high = how.x.mul(how.x).div(2 * G).toVar();
    const eye = cameraPosition.sub(from.xyz).toVar(), side = normalize(vec3(eye.z, 0, eye.x.negate())).toVar(), y = q.y.mul(high).mul(1.04).toVar();
    // the wind takes hold of it the longer it is in the air
    const up = from.xyz.add(vec3(0, y, 0)).add(side.mul(q.x.mul(how.z))).add(vec3(wind.x, 0, wind.y).mul(y.div(high).mul(how.x.div(G)).pow(2)).mul(0.03));
    const disc = vec3(from.x.add(q.x.mul(how.z).mul(2.2)), from.w.add(0.025), from.z.add(q.y.mul(how.z).mul(2.2)));
    const p = mix(up, disc, q.z).toVar();
    state.assign(vec4(q.x, mix(y, q.y, q.z), q.z, high)); own.assign(how); where.assign(p); turned.assign(side);
    return p;
  })();
  m.colorNode = Fn(() => {
    const up = own.x, wide = own.y, out = own.z, seed = own.w, high = state.w, n = (x: N, y: N): N => (texture(noiseTexture(), vec2(x, y)) as N).r;
    const x = state.x.mul(out).toVar(), y = state.y.toVar(), h = y.div(high).toVar(), flat = state.z.greaterThan(0.5);
    const px = length(vec2(dFdy(where.y), dFdy(where.x).add(dFdy(where.z)))).toVar();
    // when the water that is here on its way up left the pipe, and when the water that is here on its way down
    const left = sqrt(max(up.mul(up).sub(y.mul(2 * G)), 0)).toVar(), rose = up.sub(left).div(G).toVar(), fell = up.add(left).div(G).toVar();
    const a = time.sub(rose).toVar(), b = time.sub(fell).toVar();
    // one pattern to the breadth of the core, whether it is a hand's breadth or a yard's
    const core = wide.mul(0.75).add(high.mul(0.012)).toVar(), k = float(0.068).div(core).toVar(), pace = up.mul(k).toVar();
    const sway = n(seed, a.mul(0.31)).sub(0.5).mul(h.mul(h)).mul(core).mul(1.8), at = x.add(sway).toVar(), r = core.mul(h.mul(h).mul(1.35).add(1)).toVar(), u = at.div(r).toVar();
    const strand = n(u.mul(0.11).add(seed), a.mul(pace).mul(0.16)).mul(0.5).add(n(u.mul(0.27).add(seed), a.mul(pace).mul(0.5)).mul(0.5)).toVar();
    const grain = n(u.mul(0.8).add(seed), a.mul(pace).mul(1.7)).toVar(), fine = n(u.mul(2.1).sub(seed), a.mul(pace).mul(4.3)).toVar(), lump = strand.add(grain.sub(0.5).mul(mix(float(0.3), float(0.6), h))).add(fine.sub(0.5).mul(mix(float(0.2), float(0.5), h))).toVar();
    // no two gulps of the pump go quite as high
    const top = high.mul(float(0.72).add(n(seed.add(0.5), a.mul(0.9)).mul(0.36))).toVar(), torn = smoothstep(0.25, 1, h).toVar(), edge = u.abs().toVar();
    const bar = mix(float(0.14), float(0.44), torn).add(edge.mul(edge).mul(0.36)).add(smoothstep(top.mul(0.86), top.mul(1.06), y).mul(0.5)).toVar();
    const body = smoothstep(bar, bar.add(mix(float(0.24), float(0.16), torn)), lump).toVar();
    // what falls back: loose drops, the farther out the longer they have been on their way
    const spread = core.mul(0.7).add(out.sub(core).mul(fell.mul(G).div(up.mul(2)))).toVar(), e = x.abs().div(spread).toVar();
    const drop = n(x.mul(k).mul(4.6).add(seed), b.mul(pace).mul(0.7)).mul(0.42).add(n(x.mul(k).mul(19).sub(seed), b.mul(pace).mul(4.4)).mul(0.58)).toVar();
    const need = float(0.52).add(e.mul(e).mul(0.22)).toVar(), near = oneMinus(smoothstep(0.006, 0.03, px)).toVar();
    const loose = mix(smoothstep(0.75, 0, e).mul(0.16), smoothstep(need, need.add(0.16), drop).mul(0.5), near).mul(smoothstep(high.mul(1.02), high.mul(0.86), y)).mul(oneMinus(smoothstep(0.85, 1, e))).toVar();
    // the foam about its foot
    const away = length(vec2(state.x, y)).toVar(), F = where.xz.mul(k.min(1)), froth = n(F.x.mul(1.7).add(time.mul(0.013)), F.y.mul(1.7)).mul(0.4).add(n(F.x.mul(6.1), F.y.mul(6.1).sub(time.mul(0.07))).mul(0.6)).toVar();
    const lies = smoothstep(away.mul(0.5).add(0.18), away.mul(0.5).add(0.46), froth).mul(smoothstep(1, 0.5, away)).mul(0.62).toVar();
    const alpha = flat.select(lies, max(body.mul(0.93), loose)).toVar();
    If(alpha.lessThan(0.01), () => { Discard(); });
    // it is round and full of air: bright where it stands proud, gray in its hollows and on the side from the sun
    const relief = lump.sub(bar).mul(1.5).add(fine.sub(0.5).mul(1.3)).add(0.12).clamp(0, 1).toVar(), W = white(where);
    const bright = flat.select(froth.mul(0.5).add(0.45), mix(float(0.5), mix(float(0.2), float(0.92), relief), body).mul(float(0.88).add(min(edge, 1).mul(u.sign()).mul(dot(turned, sun)).mul(0.3)))).toVar();
    rest.assign(W.sky.mul(bright.mul(0.8).add(0.18)));
    return vec4(vec3(W.sun.mul(bright)), alpha);
  })();
  return m;
}
