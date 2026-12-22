// The light street lamps throw, faked: one map of the near ring that anything can look its own light up in.
import * as THREE from 'three/webgpu';
import { max, renderGroup, texture, uniform, vec2 } from './nodes';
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
  const over = max(above.sub(6), 0).div(2.6);
  return e.div(over.mul(over).add(1));
}

export interface Light { x: number; y: number; z: number; ground: number; lumen: number; tone: [number, number, number] }

/** Work the map out for these lamps. */
export function castLamps(lights: Light[], ring: Ring): void {
  const cell = (ring.half * 2) / SIZE, sum = new Float32Array(SIZE * SIZE * 3), x0 = ring.cx - ring.half, z0 = ring.cz - ring.half;
  for (const l of lights) {
    const h = Math.max(2.5, l.y - l.ground), R = Math.min(26, h * 3.4), i0 = Math.max(0, Math.floor((l.x - R - x0) / cell)), i1 = Math.min(SIZE - 1, Math.ceil((l.x + R - x0) / cell));
    const j0 = Math.max(0, Math.floor((l.z - R - z0) / cell)), j1 = Math.min(SIZE - 1, Math.ceil((l.z + R - z0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d2 = (x0 + (i + 0.5) * cell - l.x) ** 2 + (z0 + (j + 0.5) * cell - l.z) ** 2, edge = 1 - d2 / (R * R);
      if (edge <= 0) continue;
      // a lamp straight above, its beam a little wider than a bare bulb's, faded to nothing at the edge
      const e = ((l.lumen * 81 * h) / (h * h + d2 * 0.8) ** 1.5 / 9) * edge, k = (j * SIZE + i) * 3;
      for (let c = 0; c < 3; c++) sum[k + c] += e * l.tone[c];
    }
  }
  const px = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) for (let c = 0; c < 3; c++) px[i * 4 + c] = Math.min(255, Math.sqrt(sum[i * 3 + c] / 2) * 255);
  const t = new THREE.DataTexture(px, SIZE, SIZE);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  map.value = t;
  frame.value.set(x0, z0, 1 / (ring.half * 2));
}

/** After the sky changes. A lamp's light on the ground is held to what the eye is open to, and is hardly seen while there is day left. */
export const lampPower = (sky: Sky): void => {
  power.value = (30 * sky.darkness.value ** 4) / sky.exposure;
  indoors.value = (1.35 * sky.darkness.value ** 1.5) / sky.exposure;
};
