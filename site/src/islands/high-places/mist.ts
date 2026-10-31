// The dawn mist. On the lake it lies in low banks that drift (his tripod photograph shows one along the far
// shore that morning); it is drawn as thin level sheets stacked through the first fourteen metres over the
// water, so that from above it is patches on the lake and from the water's edge it is a band along the far shore.
// It is also the arrival's cover: as the camera comes down to the tripod the banks thicken and a veil fills the
// window, so the last thing the island shows is mist, and the stack photograph is under it. The model is never
// held beside his photograph at the same view (ISLANDS.md, section 9).
//
// Each sheet stands for the 1.6 m of air between it and the next, and is as opaque as the path a ray takes
// through that air: 1 - exp(-k * 1.6 / |cos θ|), θ from the vertical. Seen from overhead a sheet is nearly clear,
// so the lake from above is water (Jack, October 8, found it coarse and blurred from above); seen along the
// water a ray runs hundreds of metres through each layer, and the banks close into the band. The path is held
// at the length a ray four degrees off level takes (C0), so that band, his photograph's, stays as it was, and
// the air over the band thins as the eye rises. The banks' finer structure, wisps drawn out down the drift, comes
// from the island's baked noise tile (env.n), two reads a sheet.
import * as THREE from 'three/webgpu';
import { abs, cameraPosition, clamp, Discard, dot, exp, float, Fn, If, max, mix, positionWorld, screenUV, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { Cut } from './cut';
import type { Env } from './light';
import type { TslNode } from '../types';

export interface Mist {
  object: THREE.Object3D;
  /** 0: the morning's own banks; 1: the window is mist */
  setArrive(p: number): void;
  /** keep the veil in front of the camera */
  follow(camera: THREE.PerspectiveCamera): void;
}

const SHEETS = 9, FIRST_M = 0.8, STEP_M = 1.6;
/** |cos θ| of a ray four degrees off level: below it the path through a layer is held, so the band along the
 *  water is what it was when the sheets did not depend on the view */
const C0 = Math.sin(THREE.MathUtils.degToRad(4));
/** a layer's opacity at that path, at its densest: the morning's own (0.05 as the sheets were, and a tenth more for
 *  what the wisps take out) and the arrival's */
const MORNING = 0.055, ARRIVAL = 0.38;
/** extinction per metre that gives those opacities along the held path */
const K_MORNING = -Math.log(1 - MORNING) * C0 / STEP_M, K_ARRIVAL = -Math.log(1 - ARRIVAL) * C0 / STEP_M;

export function createMist(cut: Cut, env: Env, order: number, lean = true): Mist {
  const uArrive = uniform(0);
  const group = new THREE.Group();
  group.name = 'mist';

  // pale, a little of the sky's blue in it, warmed where the sun has reached the water
  // (mist is thin: it greys what is behind it; white and thick it reads as cotton wool)
  const tone = (xz: TslNode) => mix(vec3(0.7, 0.74, 0.78), env.uSky as TslNode, 0.35).mul(mix(float(0.86), float(1.02), env.sunlit(xz)));

  const p = positionWorld;
  const time = env.uTime as TslNode;
  const drift = vec2(time.mul(0.9), time.mul(0.35)); // metres: a slow air off the land
  // soft-edged banks a few hundred metres long, broken finer inside; no hard rim anywhere
  const n1 = env.n(p.xz.add(drift).mul(0.006));
  const n2 = env.n(p.xz.sub(drift.mul(1.7)).mul(0.017));
  const n3 = env.n(p.xz.add(drift.mul(2.6)).mul(0.047));
  const wide = n1.r.mul(0.5).add(n2.g.mul(0.3)).add(n3.b.mul(0.2));
  // wisps a few metres across, drawn out down the drift, their lines bent by the banks' own noise (the two reads'
  // spare channels), so the tile's repeat does not show
  const q = p.xz.add(vec2(n2.r, n3.a).sub(0.5).mul(26));
  const down = vec2(0.932, 0.362), across = vec2(-0.362, 0.932); // the drift's direction, and across it
  const depth = texture(cut.cover, env.slabUv(p.xz)).a; // 0 on land, to 1 at 125 m
  // it lies where the cold air comes down off the land: along the shores, thin over the open lake
  const shore = float(1).sub(smoothstep(0.03, 0.4, depth));
  const want = wide.mul(0.8).add(shore.mul(0.3)).add(uArrive.mul(0.6));
  // only over the water, fading out at the shore, so no sheet is seen cutting the land
  const over = smoothstep(0.004, 0.03, depth);
  const low = p.y.div(-6.5).exp();
  const ray = p.sub(cameraPosition);
  const near = smoothstep(3.0, 45.0, ray.length()); // a sheet is never seen as a plane close by
  const uvS = env.slabUv(p.xz);
  const edge = smoothstep(0.0, 0.06, uvS.x).mul(smoothstep(1.0, 0.94, uvS.x)).mul(smoothstep(0.0, 0.06, uvS.y)).mul(smoothstep(1.0, 0.94, uvS.y));
  // the path through this sheet's layer of air, held at C0 near level
  const cosT = abs(ray.y).div(max(ray.length(), float(1e-3)));
  const path = float(STEP_M).div(max(cosT, float(C0)));
  const k = mix(float(K_MORNING), float(K_ARRIVAL), uArrive);
  // (the wisps and the tone are read only where a bank stands over the water: where `want` is under the bank's
  // threshold, or the sheet is over land, too near or at the slab's edge, its opacity is 0 whatever they say, and
  // the fragment is let go; hp3-A3, the nine sheets were three or four milliseconds a frame with the mirror)
  const shaded = Fn(() => {
    const out = vec4(0).toVar();
    const w = want.toVar(), o = over.mul(near).mul(edge).toVar();
    If(w.greaterThan(0.46).and(o.greaterThan(0)), () => {
      const w1 = env.n(vec2(dot(q, down).mul(0.085), dot(q, across).mul(0.29)).add(drift.mul(0.05)));
      const w2 = env.n(vec2(dot(q, down).mul(0.21), dot(q, across).mul(0.6)).sub(drift.mul(0.11)).add(13.7));
      const wisp = smoothstep(0.22, 0.82, w1.a.mul(0.62).add(w2.r.mul(0.38)));
      const bank = smoothstep(0.46, 0.92, w).mul(mix(float(0.55), float(1.3), wisp));
      const tau = bank.mul(over).mul(low).mul(k).mul(path);
      out.assign(vec4(tone(p.xz), clamp(float(1).sub(exp(tau.negate())), 0, 0.6).mul(near).mul(edge)));
    });
    If(out.a.lessThanEqual(0), () => {
      Discard();
    });
    return out;
  })();
  const sheet = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  sheet.colorNode = shaded;
  if (!lean) {
    // (?lean=0: every read at every fragment, as before hp3-A3, for comparing)
    const w1 = env.n(vec2(dot(q, down).mul(0.085), dot(q, across).mul(0.29)).add(drift.mul(0.05)));
    const w2 = env.n(vec2(dot(q, down).mul(0.21), dot(q, across).mul(0.6)).sub(drift.mul(0.11)).add(13.7));
    const bank = smoothstep(0.46, 0.92, want).mul(mix(float(0.55), float(1.3), smoothstep(0.22, 0.82, w1.a.mul(0.62).add(w2.r.mul(0.38)))));
    sheet.colorNode = tone(p.xz);
    sheet.opacityNode = clamp(float(1).sub(exp(bank.mul(over).mul(low).mul(k).mul(path).negate())), 0, 0.6).mul(near).mul(edge);
  }
  const geo = new THREE.PlaneGeometry(cut.W, cut.D).rotateX(-Math.PI / 2);
  for (let i = 0; i < SHEETS; i++) {
    const m = new THREE.Mesh(geo, sheet);
    m.position.y = FIRST_M + i * STEP_M;
    m.renderOrder = order + i;
    m.frustumCulled = false;
    group.add(m);
  }

  // the veil: it gathers in patches, low in the window first, and closes. Two layers of soft density drift across
  // it at their own pace and bearing, the finer bent by the coarser, so the closed window still moves as mist and
  // not as a flat pale field (screenUV is 0..1 both ways; the scales allow for a window wider than tall)
  const veilMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false });
  const t = time;
  const c1 = env.n(screenUV.mul(vec2(2.4, 1.5)).add(vec2(t.mul(0.15), t.mul(0.03))));
  const c2 = env.n(screenUV.mul(vec2(6.2, 3.9)).add(c1.rg.sub(0.5).mul(1.4)).sub(vec2(t.mul(0.6), t.mul(-0.1))));
  const thick = smoothstep(0.3, 0.72, c1.b.mul(0.6).add(c2.g.mul(0.4)));
  // (screenUV.y runs down the window: the foot of the window fills first)
  const from = thick.oneMinus().mul(0.5).add(screenUV.y.oneMinus().mul(0.22));
  veilMat.colorNode = tone(cameraPosition.xz).mul(1.22).mul(mix(float(0.72), float(1.05), thick));
  veilMat.opacityNode = smoothstep(from, from.add(0.42), uArrive.mul(1.5));
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), veilMat);
  veil.renderOrder = order + 50;
  veil.frustumCulled = false;
  veil.visible = false;
  group.add(veil);

  const gaze = new THREE.Vector3();
  return {
    object: group,
    setArrive(v) {
      uArrive.value = Math.min(1, Math.max(0, v));
      veil.visible = uArrive.value > 0.001;
    },
    follow(camera) {
      if (!veil.visible) return;
      const d = camera.near * 4;
      const hgt = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.3;
      camera.getWorldDirection(gaze);
      veil.position.copy(camera.position).addScaledVector(gaze, d);
      veil.quaternion.copy(camera.quaternion);
      veil.scale.set((hgt * camera.aspect) / 2, hgt / 2, 1);
    },
  };
}
