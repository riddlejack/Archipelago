// What a beast stands on where that is not the ground: a pavement a kerb high, or tar risen to its middle. The ground's own picture is let down under
// both (paving-sums.ts, `sunk`), so a cat that goes by that picture walks a hand's breadth inside the slabs. Here is how far to come up again, a small
// picture of just the patch its strolls lie in, and nothing at all for a herd on a meadow.
import * as THREE from 'three/webgpu';
import { clamp, float, floor, fract, int, ivec2, mix, step, textureLoad, vec2 } from './nodes';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- a node, as the other materials have it

const CELL = 0.5, MOST = 512, FAR = 130; // metres; cells a side; and past so many metres a hand's breadth is less than a pixel

/** Where strolls lie: x, z and how far round it. */
export type Stroll = [number, number, number];

export interface Lifted { x0: number; z0: number; nx: number; nz: number; up: Float32Array }

/** How far over the ground as it is shown one stands, in cells round the strolls; null if that is nowhere more than a finger. */
export function footing(strolls: Stroll[], eye: { x: number; z: number }, over: (x: number, z: number) => number): Lifted | null {
  const near = strolls.filter(([x, z, r]) => Math.hypot(x - eye.x, z - eye.z) < FAR + r);
  if (!near.length) return null;
  const least = (k: 0 | 1, e: number): number => Math.max(e - (MOST * CELL) / 2, Math.min(...near.map((q) => q[k] - q[2])) - CELL), most = (k: 0 | 1, e: number): number => Math.min(e + (MOST * CELL) / 2, Math.max(...near.map((q) => q[k] + q[2])) + CELL);
  const x0 = least(0, eye.x), z0 = least(1, eye.z), nx = Math.ceil((most(0, eye.x) - x0) / CELL), nz = Math.ceil((most(1, eye.z) - z0) / CELL);
  if (nx < 2 || nz < 2) return null;
  const up = new Float32Array(nx * nz), done = new Uint8Array(nx * nz);
  let any = false;
  for (const [x, z, r] of near) {
    const i0 = Math.max(0, Math.floor((x - r - x0) / CELL)), i1 = Math.min(nx - 1, Math.ceil((x + r - x0) / CELL)), j0 = Math.max(0, Math.floor((z - r - z0) / CELL)), j1 = Math.min(nz - 1, Math.ceil((z + r - z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * nx + i;
      if (done[k]) continue;
      done[k] = 1;
      up[k] = over(x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL);
      if (Math.abs(up[k]) > 0.01) any = true;
    }
  }
  return any ? { x0, z0, nx, nz, up } : null;
}

/** The same on the card: how far to come up at a point, and nothing outside the patch. */
export function footingNode({ x0, z0, nx, nz, up }: Lifted): (xz: N) => N {
  const t = new THREE.DataTexture(up, nx, nz, THREE.RedFormat, THREE.FloatType);
  t.needsUpdate = true;
  return (xz) => {
    const p = xz.sub(vec2(x0, z0)).div(CELL).sub(0.5).toVar(), q = clamp(p, vec2(0), vec2(nx - 1.001, nz - 1.001)).toVar(), i = ivec2(floor(q)).toVar(), f = fract(q).toVar();
    const at = (a: number, b: number): N => textureLoad(t, i.add(ivec2(a, b)), int(0)).r;
    const inside = step(p.sub(q).dot(p.sub(q)), float(1));
    return mix(mix(at(0, 0), at(1, 0), f.x), mix(at(0, 1), at(1, 1), f.x), f.y).mul(inside);
  };
}
