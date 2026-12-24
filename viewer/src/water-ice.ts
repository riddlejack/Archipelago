// Water that has frozen: snow the wind has packed and combed into ridges, and between the drifts bare dark ice with its
// cracks and bubbles. A solid thing, lit and shaded with the ground.
import * as THREE from 'three/webgpu';
import {
  Discard, Fn, If, abs, cameraPosition, clamp, dFdx, dFdy, dot, float, length, max, mix, normalize, oneMinus, positionWorld, property, smoothstep, texture, transformNormalToView, vec2, vec3, vec4,
} from './nodes';
import { noiseTexture } from './noise';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** `mapped`: how far in from the shore, 0 where there is no water. `snow`: the share of it under snow. `dir`: the way the wind blows, radians from east to south. */
export function iceMaterial(mapped: (xz: N) => N, snow: N, dir: number): THREE.Material {
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  mat.userData.snow = 'open';
  const along = vec2(Math.cos(dir), Math.sin(dir)), across = vec2(-Math.sin(dir), Math.cos(dir));
  const pN = property('vec3', 'iN'), pR = property('float', 'iR');
  const noise = (q: N) => texture(noiseTexture(), q);
  mat.colorNode = Fn(() => {
    const p = positionWorld.xz.toVar();
    If(mapped(p).lessThan(0.014), () => { Discard(); });
    const dist = length(positionWorld.sub(cameraPosition)).toVar(), px = max(length(dFdx(p)), length(dFdy(p))).toVar();
    // drifts lie along the wind, three times as long as they are broad, and curl where they meet
    const s = vec2(dot(p, along), dot(p, across)).toVar(), curl = noise(s.div(190)).rg.sub(0.5).mul(11).toVar();
    const lie = s.add(curl).mul(vec2(0.32, 1)).toVar();
    const high = (d: N) => {
      const q = lie.add(d.mul(vec2(0.32, 1)));
      return noise(q.div(71)).r.mul(0.62).add(noise(q.div(17).add(0.37)).r.mul(0.28)).add(noise(q.div(4.3).add(0.71)).g.mul(0.10));
    };
    const e = max(px, 0.12).toVar(), h = high(vec2(0)).toVar(), dx = high(vec2(e, 0)).sub(h).div(e).toVar(), dz = high(vec2(0, e)).sub(h).div(e).toVar();
    const cut = mix(float(0.72), float(0.24), snow).toVar(), soft = float(0.012).add(px.mul(0.004)).min(0.2).toVar();
    const cover = smoothstep(cut.sub(soft), cut.add(soft), h).toVar();

    // the snow: crusted, a little blue in its hollows, sparkling near the eye
    const near = oneMinus(smoothstep(3, 14, dist)).toVar(), grain = noise(p.div(0.9)).toVar();
    const hollow = smoothstep(cut, cut.add(0.35), h);
    const white = mix(vec3(0.70, 0.765, 0.83), vec3(0.83, 0.85, 0.87), hollow).mul(grain.b.sub(0.5).mul(0.10).mul(oneMinus(smoothstep(8, 40, dist))).add(1));
    // the ice: clear and dark, whitened by bubbles and by the cracks that run through it
    const line = (by: number, o: number, w: number) => {
      const q = p.div(by).add(o), n = noise(q.add(noise(q.mul(2.3)).rg.mul(0.05))).r, wide = px.div(by).mul(2.2).add(w);
      return oneMinus(smoothstep(0, wide, abs(n.sub(0.5)))).mul(clamp(float(w).div(wide).mul(1.6), 0, 1));
    };
    const cracks = max(line(47, 0.13, 0.0035), max(line(19, 0.57, 0.0030).mul(0.7), line(6.1, 0.31, 0.0040).mul(0.4))).toVar();
    const milk = smoothstep(0.56, 0.80, noise(p.div(29)).g).mul(0.32), bubble = smoothstep(0.70, 0.86, noise(p.div(1.7)).b).mul(smoothstep(0.5, 0.66, noise(p.div(11)).r)).mul(0.35).mul(near.mul(0.6).add(0.4));
    const clear = mix(vec3(0.010, 0.034, 0.046), vec3(0.30, 0.42, 0.47), clamp(cracks.mul(0.75).add(milk).add(bubble), 0, 1));
    // what blows across it leaves a dust
    const dust = smoothstep(cut.sub(0.16), cut, h).mul(0.35);

    const steep = float(0.8), n = vec2(along.x.mul(dx).add(across.x.mul(dz)), along.y.mul(dx).add(across.y.mul(dz))).mul(steep).mul(cover).toVar();
    n.addAssign(grain.rg.sub(0.5).mul(0.20).mul(near).mul(cover));
    pN.assign(normalize(vec3(n.x.negate(), 1, n.y.negate())));
    pR.assign(mix(mix(float(0.09), float(0.5), dust.add(cracks.mul(0.3))), float(0.88), cover));
    return vec4(mix(mix(clear, white, dust), white, cover), 1);
  })();
  mat.normalNode = transformNormalToView(pN);
  mat.roughnessNode = pR;
  mat.metalnessNode = float(0);
  return mat;
}
