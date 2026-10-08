// What the sled team needs to know of the ground it crosses: where snow lies on the lake and where the ice is
// bare (the ground piece's own rule for the lying snow, without its fraying, on the CPU and as a node), and a
// loose sheet lying just over the ground for whatever is drawn onto it (the headlamp's light).
import * as THREE from 'three/webgpu';
import { clamp, exp, float, max, smoothstep, texture } from 'three/tsl';
import type { Terrain } from './terrain';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** the ground piece's numbers (ground.ts, "the snow lying on the lake") */
const LYING_0 = 0.004;
const LYING_EDGE = 0.0025;
const LYING_BODY = 0.0035;

/** How much of the ground at (x, z) is snow: 0 bare ice .. 1 snow; land is all snow. */
export function snowAt(terrain: Terrain): (x: number, z: number) => number {
  const { n, size, meta } = terrain;
  const half = size / 2, cell = size / (n - 1);
  const cover = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) {
    if (meta[i * 4] > 128) { cover[i] = 1; continue; }
    const lying = meta[i * 4 + 3] / 255 - LYING_0;
    const e = Math.min(1, Math.max(0, lying / LYING_EDGE));
    cover[i] = e * e * (3 - 2 * e) * (1 - Math.exp(-Math.max(lying, 0) / LYING_BODY));
  }
  return (x, z) => {
    const fc = Math.min(n - 1.001, Math.max(0, (x + half) / cell)), fr = Math.min(n - 1.001, Math.max(0, (z + half) / cell));
    const c0 = Math.floor(fc), r0 = Math.floor(fr), tc = fc - c0, tr = fr - r0, i = r0 * n + c0;
    return (cover[i] * (1 - tc) + cover[i + 1] * tc) * (1 - tr) + (cover[i + n] * (1 - tc) + cover[i + n + 1] * tc) * tr;
  };
}

/** The same at a world x, z in a material. */
export function snowNode(terrain: Terrain, xz: N): N {
  const n = terrain.n;
  const uvM = clamp(xz.div(terrain.size).add(0.5), 0, 1).mul((n - 1) / n).add(0.5 / n);
  const m = texture(terrain.metaTex, uvM);
  const land = smoothstep(0.499, 0.507, m.x);
  const lying = m.w.sub(LYING_0);
  return max(land, smoothstep(0, LYING_EDGE, lying).mul(float(1).sub(exp(max(lying, 0).mul(-1 / LYING_BODY)))));
}

export interface Sheet {
  geometry: THREE.BufferGeometry;
  triangles: number;
}

/**
 * A coarse sheet over the slab wherever `wanted(x, z)` says, lying on the ground's high points: each of its
 * corners stands at the highest ground within a cell's diagonal of it, so the ground never comes through it,
 * and over the lake's flat ice it lies within a few centimetres. What is drawn on it reads the world's x and z.
 */
export function groundSheet(terrain: Terrain, cellM: number, lift: number, wanted: (x: number, z: number) => boolean): Sheet {
  const half = terrain.size / 2;
  const cells = Math.round(terrain.size / cellM);
  const cell = terrain.size / cells;
  const reach = cell * Math.SQRT2;
  const STEP = 0.3;
  const k = Math.ceil(reach / STEP);
  const index = new Int32Array((cells + 1) * (cells + 1)).fill(-1);
  const pos: number[] = [], idx: number[] = [];
  const corner = (i: number, j: number) => {
    const o = j * (cells + 1) + i;
    if (index[o] >= 0) return index[o];
    const x = -half + i * cell, z = -half + j * cell;
    let top = -1e9;
    for (let a = -k; a <= k; a++) for (let b = -k; b <= k; b++) {
      if (a * a + b * b > (k + 0.5) * (k + 0.5)) continue;
      const px = Math.min(half, Math.max(-half, x + a * STEP)), pz = Math.min(half, Math.max(-half, z + b * STEP));
      top = Math.max(top, terrain.heightAt(px, pz));
    }
    pos.push(x, top + lift, z);
    return (index[o] = pos.length / 3 - 1);
  };
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    if (!wanted(-half + (i + 0.5) * cell, -half + (j + 0.5) * cell)) continue;
    const a = corner(i, j), b = corner(i + 1, j), c = corner(i, j + 1), d = corner(i + 1, j + 1);
    idx.push(a, c, b, b, c, d);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setIndex(idx);
  return { geometry, triangles: idx.length / 3 };
}
