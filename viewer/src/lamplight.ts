// The light street lamps throw, faked: one map of the near ring that anything can look its own light up in.
import * as THREE from 'three/webgpu';
import { Fn, If, clamp, dot, float, length, max, min, normalize, oneMinus, renderGroup, step, texture, uniform, vec2, vec3 } from './nodes';
import type { Ring } from './load';
import type { Sky } from './sky';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const SIZE = 1024;
const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
blank.needsUpdate = true;
const map = texture(blank) as N, frame = uniform(new THREE.Vector3(0, 0, 1e-9)).setGroup(renderGroup) as N, power = uniform(0).setGroup(renderGroup) as N;
/** Lamps indoors, after dark: a surface emitting its own colour times this looks well lit, whatever the eye is open to. */
export const indoors = uniform(0).setGroup(renderGroup) as N;

/** Light from lamps falling at p, which is `above` metres over the ground. Multiply by the colour of what it falls on. */
export function lampLight(p: N, above: N | null = null): N {
  const l = map.sample(vec2(p.x.sub(frame.x), p.z.sub(frame.y)).mul(frame.z)).level(0).rgb, e = l.mul(l).mul(power);
  if (!above) return e;
  // over the lamps it is dark
  const over = max(above.sub(4.5), 0).div(2.4);
  return e.div(over.mul(over).add(1));
}

/** The lamps themselves, as what is polished mirrors them: light that comes along d to p, which is `above` metres over the ground. They all hang at one height here. */
export function lampHeads(p: N, d: N, above: N, reach: N): N {
  const t = max(float(7).sub(above), 0.5).div(max(d.y, 0.05)).toVar(), l = map.sample(vec2(p.x.add(d.x.mul(t)).sub(frame.x), p.z.add(d.z.mul(t)).sub(frame.y)).mul(frame.z)).level(0);
  return l.rgb.mul(l.rgb).div(dot(l.rgb, l.rgb).add(1e-3)).mul(l.a.mul(l.a)).mul(step(t, min(reach, 70))).mul(power).mul(7);
}

/**
 * The same on something with a shape, somebody say, whose surface looks along n: the map is brighter toward a lamp, and how fast
 * tells how far aside it hangs. Lit from there, by what the ground throws back, and a little by everything round about.
 */
export const lampShape = (at0: N, n0: N, above0: N): N => (Fn as N)(() => {
  // worked out before the condition: what is first met inside one is nought to everybody outside it
  const p = vec3(at0).toVar(), n = vec3(n0).toVar(), above = float(above0).toVar();
  const at = (x: number, z: number): N => { const l = map.sample(vec2(p.x.add(x).sub(frame.x), p.z.add(z).sub(frame.y)).mul(frame.z)).level(0).rgb; return dot(l, l); };
  const lamp = vec3(0).toVar();
  If(power.greaterThan(0), () => {
    const e = at(0, 0).add(1e-4).toVar(), aside = vec2(at(0.9, 0).sub(at(-0.9, 0)), at(0, 0.9).sub(at(0, -0.9))).div(e.mul(1.8)).mul(2.2).toVar();
    aside.mulAssign(min(float(1), float(1.8).div(length(aside).max(1e-3))));
    const to = normalize(vec3(aside.x, 1, aside.y)).toVar(), front = clamp(dot(n, to).add(0.18).div(1.18), 0, 1).div(to.y);
    lamp.assign(lampLight(p, above).mul(front.mul(0.92).add(oneMinus(n.y).mul(0.10)).add(0.12)));
  });
  return lamp;
})();

export interface Light { x: number; y: number; z: number; ground: number; lumen: number; tone: [number, number, number] }

/** Work the map out for these lamps. */
export function castLamps(lights: Light[], ring: Ring): void {
  const cell = (ring.half * 2) / SIZE, sum = new Float32Array(SIZE * SIZE * 3), head = new Uint8Array(SIZE * SIZE), wide = Math.max(0.9, cell * 1.8), x0 = ring.cx - ring.half, z0 = ring.cz - ring.half;
  for (const l of lights) {
    const h = Math.max(2.5, l.y - l.ground), R = Math.min(26, h * 3.4), i0 = Math.max(0, Math.floor((l.x - R - x0) / cell)), i1 = Math.min(SIZE - 1, Math.ceil((l.x + R - x0) / cell));
    const j0 = Math.max(0, Math.floor((l.z - R - z0) / cell)), j1 = Math.min(SIZE - 1, Math.ceil((l.z + R - z0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d2 = (x0 + (i + 0.5) * cell - l.x) ** 2 + (z0 + (j + 0.5) * cell - l.z) ** 2, edge = 1 - d2 / (R * R);
      if (edge <= 0) continue;
      head[j * SIZE + i] = Math.max(head[j * SIZE + i], 255 * (1 - Math.sqrt(d2) / wide));
      // a lamp straight above, so that its light lies in a pool, faded to nothing at the edge
      const e = ((l.lumen * 81 * h) / (h * h + d2) ** 1.5 / 9) * edge, k = (j * SIZE + i) * 3;
      for (let c = 0; c < 3; c++) sum[k + c] += e * l.tone[c];
    }
  }
  const px = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) px[i * 4 + 3] = head[i];
  for (let i = 0; i < SIZE * SIZE; i++) for (let c = 0; c < 3; c++) px[i * 4 + c] = Math.min(255, Math.sqrt(sum[i * 3 + c] / 2) * 255);
  const t = new THREE.DataTexture(px, SIZE, SIZE);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  if (map.value !== blank) map.value.dispose();
  map.value = t;
  frame.value.set(x0, z0, 1 / (ring.half * 2));
}

/** After the sky changes. A lamp's light on the ground is held to what the eye is open to, and is hardly seen while there is day left. */
export const lampPower = (sky: Sky): void => {
  power.value = (15 * sky.darkness.value ** 4) / sky.exposure;
  indoors.value = (1.35 * sky.darkness.value ** 1.5) / sky.exposure;
};
