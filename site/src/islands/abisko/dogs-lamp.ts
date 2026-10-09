// The musher's headlamp: how a team is seen at night. A small bright warm point at his brow, and the light it
// throws forward over the dogs' backs: a soft-edged pool on the snow that travels with the team, a floor of it
// and a glint on bare ice, a warm side on every dog and on the snow the paws kick up.
//
// There is no light in the scene for it and no shadow map. The pool is drawn onto a loose sheet over the ground
// (dogs-ground.ts) in two passes that both work the lamp's beam out per pixel from where the lamp is and where
// it points: one multiplies what is already on the screen (so the snow's own grain, its drifts, its frayed
// edges and the black of the ice all come through it exactly as the ground drew them), one adds the little a
// lamp raises from clean ice, and its reflection in the ice toward the eye. The team's own shadows in the pool
// are four pairs of dogs and the sled, worked out as lines from the lamp. The figures and the spray take the
// same beam into their own materials (`glow`, `on`). So the whole costs two thin draws and a sprite, on both
// backends, and nothing can slide: every part reads the same two uniforms.
import * as THREE from 'three/webgpu';
import {
  abs, cameraPosition, cameraWorldMatrix, clamp, dot, exp, float, length, luminance, max, mix, mx_noise_float, normalize, positionGeometry,
  positionWorld, pow, smoothstep, uniform, uniformArray, uv, vec2, vec3, vec4,
} from 'three/tsl';
import type { Env } from './env';
import { groundSheet, snowNode } from './dogs-ground';
import { KEY_REF, OPEN } from './ground-light';
import type { Terrain } from './terrain';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface Lamp {
  object: THREE.Group;
  /** the lamp's light arriving at a world point, linear scene colour, before any surface */
  glow(p: N): N;
  /** the unit vector from a world point toward the lamp */
  toward(p: N): N;
  /** open snow's colour in the scene as the ground lights it this frame */
  snowNow: N;
  /** how far the lamp is on, 0..1 (its lens glows by it) */
  on: N;
  /** the lamp at `pos`, pointed at `aim`; strength 0 off .. 1 */
  set(pos: THREE.Vector3, aim: THREE.Vector3, strength: number): void;
  /** what stands in the beam: body k (0..3 the pairs from the wheel dogs forward, 4 the sled) is at x, z */
  body(k: number, x: number, z: number): void;
  triangles: number;
}

/** The beam's colour in the scene at full strength: a musher's LED headlamp, a neutral white of about 5000 K at the
 *  old amber's luminance. (It was 1.3, 0.47, 0.125, about 1900 K, a candle: it turned every coat brown.) */
const WARM: [number, number, number] = [0.69, 0.61, 0.53];
/** the beam: a flood and a spot inside it (degrees off its axis, outer and inner edge of each) */
const FLOOD = [42, 6];
const SPOT = [17, 4];
/** metres: the beam's strength halves in a little under this; it has gone between the last two */
const D0 = 11;
const R1 = 15;
const R2 = 25;
/** how far from the team's line the pool's sheet must reach */
const REACH = 14;
/** the engine's key is the aurora's light times this (def.ts KEY_GAIN) */
const KEY_GAIN = 3.2;
/** what clean black ice sends back of a lamp, beside snow */
const ICE_FLOOR = 0.04;
/** what the lamp raises from clean ice: its own white, a little cooler through the ice (it was an amber ember, from
 *  the candle-coloured lamp of night one) */
const EMBER: [number, number, number] = [0.6, 0.62, 0.64];
/** how much of the pool's multiplying the bare ice takes (what lies in the ice is lit; the ice itself is not) */
const ICE_TAKES = 0.1;

const cosd = (d: number) => Math.cos((d * Math.PI) / 180);

export function createLamp(
  terrain: Terrain, env: Env,
  line: { length: number; at(s: number, out: { x: number; z: number; hx: number; hz: number }): void },
  o: { lateral: number },
): Lamp {
  const object = new THREE.Group();
  const half = terrain.size / 2;
  const uPos = uniform(new THREE.Vector3(0, -50, 0));
  const uAxis = uniform(new THREE.Vector3(1, 0, 0));
  const uOn = uniform(0);
  const bodies = Array.from({ length: 5 }, () => new THREE.Vector2(1e4, 1e4));
  const uBodies = uniformArray(bodies, 'vec2');
  const warm = vec3(WARM[0], WARM[1], WARM[2]);

  /** the beam's strength at a world point: 0 .. about 1 */
  const beam = (p: N): N => {
    const v = p.sub(uPos);
    const d = max(length(v), 0.05).toVar();
    const c = dot(v.div(d), uAxis).toVar();
    const flood = smoothstep(cosd(FLOOD[0]), cosd(FLOOD[1]), c);
    const spot = smoothstep(cosd(SPOT[0]), cosd(SPOT[1]), c);
    const far = float(1).div(d.div(D0).mul(d.div(D0)).add(1)).mul(float(1).sub(smoothstep(R1, R2, d))).mul(smoothstep(0.4, 3.2, d));
    // what leaks round the lamp's rim lights his mitts, the bar and the snow at the sled's sides
    const spill = smoothstep(-0.35, 0.8, c).mul(float(1).div(d.mul(d).mul(0.3).add(1))).mul(smoothstep(0.25, 1.3, d)).mul(0.2);
    return pow(flood, 1.5).mul(0.45).add(spot.mul(0.55)).mul(far).add(spill).mul(uOn);
  };
  const glow = (p: N): N => warm.mul(beam(p));
  const toward = (p: N): N => normalize((uPos as N).sub(p));

  // ---- the pool ----
  const pts: { x: number; z: number }[] = [];
  {
    const pt = { x: 0, z: 0, hx: 1, hz: 0 };
    for (let s = -6; s <= line.length + 6; s += 1) { line.at(s, pt); pts.push({ x: pt.x, z: pt.z }); }
  }
  // (only the cells round the line are asked: a grown slab is 700 m a side)
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of pts) { box[0] = Math.min(box[0], p.x - REACH); box[1] = Math.min(box[1], p.z - REACH); box[2] = Math.max(box[2], p.x + REACH); box[3] = Math.max(box[3], p.z + REACH); }
  const sheet = groundSheet(terrain, 1.25, 0.03, (x, z) => {
    for (const p of pts) if ((p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) < REACH * REACH) return true;
    return false;
  }, box);

  // open snow as the ground lights it this frame (ground-light.ts: the photograph's snow under the reference
  // key, a fifth of it by starlight): the pool multiplies the screen, so dividing by this makes the lamp's
  // light on open snow the same whatever the sky is doing
  // (ground-light.ts OPEN: the cover's snow near the pine, which the land's open snow is fitted to; round A divided
  // by the old green palette snow, so the pool tinted the pale lake snow and the bare ice a reddish brown)
  const open = OPEN;
  const openLum = 0.2126 * open[0] + 0.7152 * open[1] + 0.0722 * open[2];
  const key = luminance(env.uSkyLight as N).mul(KEY_GAIN / KEY_REF);
  const snowNow = vec3(open[0], open[1], open[2]).mul(key.mul(0.8).add(0.2)).mul(1.12);

  /** the light the bodies in the beam keep off the ground at p: 1 lit .. 0 in their shadow */
  const shade = (p: N): N => {
    const toL = (uPos as N).xz.sub(p.xz).toVar();
    const D = max(length(toL), 0.01).toVar();
    const dir = toL.div(D).toVar();
    const H = max((uPos as N).y.sub(p.y), 0.1).toVar();
    let dark: N = float(0);
    for (let k = 0; k < 5; k++) {
      const rel = (uBodies.element(k) as N).sub(p.xz).toVar();
      const along = dot(rel, dir).toVar();
      const side = abs(rel.x.mul(dir.y).sub(rel.y.mul(dir.x)));
      // the ray from this point of the ground to the lamp, where it passes the body: how high it is there
      const rayH = H.mul(along.div(D));
      const before = smoothstep(0.1, 0.7, along).mul(smoothstep(0.0, 0.5, D.sub(along)));
      const blur = along.mul(0.03);
      const s = k < 4
        // two dogs, one to each side of the gangline, their backs 0.58 m up
        ? float(1).sub(smoothstep(float(0.06), blur.add(0.17), abs(side.sub(o.lateral)))).mul(float(1).sub(smoothstep(0.46, 0.68, rayH)))
        // the basket and the man sitting in it
        : float(1).sub(smoothstep(float(0.12), blur.mul(3).add(0.4), side)).mul(float(1).sub(smoothstep(0.85, 1.42, rayH))).mul(0.7);
      dark = max(dark, s.mul(before));
    }
    return float(1).sub(dark.mul(0.82));
  };

  const inside = (p: N): N => smoothstep(0, 0.02, float(half).sub(abs(p.x))).mul(smoothstep(0, 0.02, float(half).sub(abs(p.z))));

  const lit = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  lit.blending = THREE.CustomBlending;
  lit.blendSrc = THREE.DstColorFactor;
  lit.blendDst = THREE.OneFactor;
  lit.blendSrcAlpha = THREE.ZeroFactor;
  lit.blendDstAlpha = THREE.OneFactor;
  lit.colorNode = (() => {
    const p = positionWorld;
    const e = beam(p).mul(shade(p)).mul(inside(p));
    const takes = mix(float(ICE_TAKES), float(1), snowNode(terrain, p.xz));
    // (the screen is divided by the open snow's level, not its colour: the pool lies on the lake, whose thin
    // wind-packed snow is grey over the black ice, and divided by the land's blue-green it took the opposite tint)
    return vec4(warm.mul(e).mul(takes).div(luminance(snowNow)), 1);
  })();
  const pool = new THREE.Mesh(sheet.geometry, lit);
  pool.frustumCulled = false;
  pool.renderOrder = 160;
  object.add(pool);

  const raised = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  raised.blending = THREE.CustomBlending;
  raised.blendSrc = THREE.OneFactor;
  raised.blendDst = THREE.OneFactor;
  raised.blendSrcAlpha = THREE.ZeroFactor;
  raised.blendDstAlpha = THREE.OneFactor;
  raised.colorNode = (() => {
    const p = positionWorld;
    const ice = float(1).sub(snowNode(terrain, p.xz));
    const e = beam(p).mul(shade(p));
    // the lamp in the ice: its reflection toward the eye, drawn out toward the eye as on any wet road, and
    // broken by the ice's own unevenness; it is there from every side, since some of a lamp's light goes every way
    const toEye = normalize(cameraPosition.sub(p)).toVar();
    const toLamp = (uPos as N).sub(p).toVar();
    const dl = max(length(toLamp), 0.05).toVar();
    const tilt = vec2(mx_noise_float(p.xz.mul(5.3)), mx_noise_float(p.xz.mul(5.3).add(vec2(17.3, 5.1)))).mul(0.04);
    const n = normalize(vec3(tilt.x, 1, tilt.y));
    const h = normalize(toEye.add(toLamp.div(dl))).toVar();
    const nh = clamp(dot(n, h), 0.001, 1).toVar();
    const t2 = float(1).sub(nh.mul(nh)).div(nh.mul(nh));
    const lobe = exp(t2.mul(-1 / (0.085 * 0.085)));
    const fres = pow(clamp(float(1).sub(dot(toEye, h)), 0, 1), 5).mul(0.97).add(0.03);
    const c = dot(toLamp.div(dl).negate(), uAxis);
    const sent = smoothstep(-0.7, 0.9, c).mul(0.85).add(0.15);
    const near = float(1).div(dl.mul(dl).mul(0.012).add(1)).mul(float(1).sub(smoothstep(11, 19, dl)));
    const glint = lobe.mul(fres).mul(sent).mul(near).mul(uOn as N).mul(3.2);
    return vec4(vec3(EMBER[0], EMBER[1], EMBER[2]).mul(e.mul(ICE_FLOOR)).add(warm.mul(glint.mul(ice))).mul(inside(p)), 1);
  })();
  const sheen = new THREE.Mesh(sheet.geometry, raised);
  sheen.frustumCulled = false;
  sheen.renderOrder = 161;
  object.add(sheen);

  // ---- the beam in the air ----
  // The night air holds a little of the lamp's light: a cone from the lens down the beam, drawn additively,
  // brightest along its axis and soft at every edge (its sides fade as they turn edge-on to the eye, it fades
  // in over the first half metre so it never starts as a hard tip, falls away with distance as the pool does,
  // and fades out above the snow it lands on, so it never meets the ground in a line).
  const air = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  air.blending = THREE.CustomBlending;
  air.blendSrc = THREE.OneFactor;
  air.blendDst = THREE.OneFactor;
  air.blendSrcAlpha = THREE.ZeroFactor;
  air.blendDstAlpha = THREE.OneFactor;
  const uGroundY = uniform(0);
  {
    const p = positionWorld;
    const rel = p.sub(uPos).toVar();
    const along = max(dot(rel, uAxis), 0).toVar();
    const off = length(rel.sub((uAxis as N).mul(along))).div(along.mul(Math.tan((SPOT[0] * Math.PI) / 180)).add(0.01));
    const toEye = normalize(cameraPosition.sub(p));
    // the sheet's own slant to the eye: the middle of the cone as seen is the deepest air
    const n = normalize(rel.sub((uAxis as N).mul(along)));
    const deep = pow(float(1).sub(abs(dot(n, toEye))), 2.2).oneMinus().mul(smoothstep(1.05, 0.2, off));
    const fall = float(1).div(along.div(5).mul(along.div(5)).add(1)).mul(smoothstep(0.03, 0.6, along)).mul(smoothstep(9, 4, along));
    const above = smoothstep(uGroundY, (uGroundY as N).add(0.7), p.y);
    air.colorNode = vec4(warm.mul(deep.mul(fall).mul(above).mul(uOn).mul(0.05)).mul(inside(p)), 1);
  }
  const BEAM_L = 9;
  const coneGeo = new THREE.ConeGeometry(Math.tan((SPOT[0] * Math.PI) / 180) * BEAM_L * 1.15, BEAM_L, 28, 1, true).translate(0, -BEAM_L / 2, 0);
  const cone = new THREE.Mesh(coneGeo, air);
  cone.frustumCulled = false;
  cone.matrixAutoUpdate = false;
  cone.renderOrder = 205;
  object.add(cone);
  const qy = new THREE.Quaternion(), down = new THREE.Vector3(0, -1, 0), one = new THREE.Vector3(1, 1, 1);

  // ---- the glare at the lens ----
  // The lens itself is a lit disc on the housing (dogs-sled.ts, KIND.lamp). The glare round it is the eye's:
  // it keeps one size on the screen at any distance (no disc in the world to come close to), it is only seen
  // when the lens looks toward the eye, and it has no edge: a small hot core in a halo that falls away to
  // nothing well inside its square.
  const point = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  point.blending = THREE.CustomBlending;
  point.blendSrc = THREE.OneFactor;
  point.blendDst = THREE.OneFactor;
  point.blendSrcAlpha = THREE.ZeroFactor;
  point.blendDstAlpha = THREE.OneFactor;
  {
    const away = length(cameraPosition.sub(uPos));
    const size = away.mul(0.045).add(0.02);
    const right = cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz;
    const upv = cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz;
    const corner = (positionGeometry as N).xy;
    // a hair in front of the lens toward the eye, so the hood it sits on does not cut it
    const toEye = normalize(cameraPosition.sub(uPos));
    point.positionNode = (uPos as N).add(toEye.mul(0.03)).add(right.mul(corner.x.mul(size))).add(upv.mul(corner.y.mul(size)));
    const facing = dot(uAxis, toEye).toVarying();
    const r = length(uv().sub(0.5)).mul(2);
    const core = exp(r.mul(r).mul(-1 / (0.035 * 0.035)));
    const halo = exp(r.mul(-7)).mul(float(1).sub(smoothstep(0.55, 1, r)));
    const gain = pow(clamp(facing.mul(1.25).sub(0.15), 0, 1), 2);
    const colour = vec3(3.0, 2.8, 2.5).mul(core.mul(4)).add(warm.mul(halo.mul(0.55)));
    const inSlab = smoothstep(0, 0.3, float(half).sub(abs((uPos as N).x))).mul(smoothstep(0, 0.3, float(half).sub(abs((uPos as N).z))));
    point.colorNode = vec4(colour.mul(gain).mul(uOn as N).mul(inSlab), 1);
  }
  const star = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), point);
  star.frustumCulled = false;
  star.renderOrder = 210;
  object.add(star);

  return {
    object,
    glow,
    toward,
    snowNow,
    on: uOn,
    set(pos, aim, strength) {
      (uPos.value as THREE.Vector3).copy(pos);
      (uAxis.value as THREE.Vector3).subVectors(aim, pos).normalize();
      uOn.value = strength;
      uGroundY.value = aim.y;
      cone.visible = strength > 0.001;
      cone.matrix.compose(pos, qy.setFromUnitVectors(down, uAxis.value as THREE.Vector3), one);
      cone.matrixWorldNeedsUpdate = true;
    },
    body(k, x, z) {
      bodies[k].set(x, z);
    },
    triangles: sheet.triangles * 2 + 2 + 56,
  };
}
