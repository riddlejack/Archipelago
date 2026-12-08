// THE HOUSES' SHADOWS (November 24, 2026; the town's light's follow-up: "houses casting shadows on each other once
// the sun reaches the town later in the morning"). The island's sun is gated by light.png alone, the bare terrain's
// horizon: once the Sarstein lets the sun onto the town (the church at 07:29) every wall, roof and lane facing it was
// lit, whatever house stood between it and the sun.
//
// The houses' tops as a height raster (houseHeights: every face of a building turned up, a roof's slates, a flat
// roof, a dormer's, laid on a HOUSE_CELL grid over the town at load), and a fragment of a house walks it toward the
// sun (houseLit): from a point CLEAR metres off its own surface along the sun's line (so its own eave and roof are
// behind it), a tap at each step, the ray's height against the roofs' there. Near the steps are half a metre on the
// raster as it is; further out they lengthen, each on a coarser level whose cell is the step and holds the highest
// of its own cells and its neighbours' (so a step never jumps a house, and a far house's shadow is a little wide,
// which its penumbra is anyway). Out to about 64 m: a 16 m roof's shadow at 14 degrees of sun. The lanes, lawns and
// ground of the town (light.ts shade) take the same shadows. The march runs only where
// the sun can reach the fragment at all (light.png and its facing), so at his tripod at 07:03, all in the
// mountain's shadow, it costs nothing. `?houseshadow=0`: none, as before.
import * as THREE from 'three/webgpu';

/** the raster's cell, metres */
export const HOUSE_CELL = 1;
/** levels 0..3: cells of 1, 2, 4, 8 m */
export const HOUSE_LEVELS = 4;
/** the taps: [metres from the start along the sun's run, level]. On level 0 a step is at most 1.5 cells; on a
 *  coarser level each cell holds its neighbours' highest too, so a tap answers for a cell either side of its own and
 *  the steps can be as long as 1.5 of its cells without a gap (to 7 m on 1 m cells, 13 on 2, 23 on 4, 57 on 8). */
export const HOUSE_TAPS: readonly (readonly [number, number])[] = [
  [0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5.5, 0], [7, 0],
  [9.5, 1], [12.5, 1],
  [17, 2], [23, 2],
  [33, 3], [45, 3], [57, 3],
];
/** how far off a house's own surface its point starts its walk, metres: past the deepest eave (0.7 m) and a cell;
 *  the ground's, which has no eave over it, HOUSE_CLEAR_GROUND */
export const HOUSE_CLEAR = 1.9;
export const HOUSE_CLEAR_GROUND = 0.3;
/** the town's extent: the 100 m blocks holding at least this much roof, m2 (the scattered houses round the bowl
 *  beyond them cast none) */
const BLOCK = 100;
const BLOCK_ROOF = 400;

export interface HouseHeights {
  /** R: the highest roof over each cell, metres above `base` (0 where no house) */
  tex: THREE.DataTexture;
  x0: number;
  z0: number;
  W: number;
  D: number;
  base: number;
  /** what it took to lay, ms */
  ms: number;
}

/** The houses' tops over the town: every face turned up (normal y over 0.05) of the given objects' meshes, rasterised
 *  at its cells' centres, the highest kept; with its coarser levels (each cell the highest of its four and then of its
 *  neighbours) as the texture's mip levels. Null when there is nothing to lay. */
export function houseHeights(objects: THREE.Object3D[]): HouseHeights | null {
  const t0 = performance.now();
  const meshes: THREE.Mesh[] = [];
  for (const o of objects) {
    o.updateMatrixWorld(true);
    o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh && m.geometry?.getAttribute('position')) meshes.push(m); });
  }
  if (!meshes.length) return null;
  const v = new THREE.Vector3();
  // the town's extent (the blocks with BLOCK_ROOF of roof) and its lowest point
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, base = Infinity;
  const world: Float32Array[] = [];
  const roof = new Map<number, number>();
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position');
    const P = new Float32Array(pos.count * 3);
    const id = m.matrixWorld.equals(IDENTITY);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (!id) v.applyMatrix4(m.matrixWorld);
      P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z;
    }
    world.push(P);
    const index = m.geometry.index?.array;
    const tris = index ? index.length / 3 : P.length / 9;
    for (let t = 0; t < tris; t++) {
      const a = index ? index[t * 3] : t * 3, b = index ? index[t * 3 + 1] : t * 3 + 1, c = index ? index[t * 3 + 2] : t * 3 + 2;
      const area = Math.abs((P[b * 3] - P[a * 3]) * (P[c * 3 + 2] - P[a * 3 + 2]) - (P[b * 3 + 2] - P[a * 3 + 2]) * (P[c * 3] - P[a * 3])) / 2;
      if (area < 1e-6) continue;
      const k = (Math.floor(P[a * 3] / BLOCK) + 1024) * 4096 + Math.floor(P[a * 3 + 2] / BLOCK) + 1024;
      roof.set(k, (roof.get(k) ?? 0) + area);
    }
  }
  for (const [k, area] of roof) {
    if (area < BLOCK_ROOF) continue;
    const bx = Math.floor(k / 4096) - 1024, bz = (k % 4096) - 1024;
    x0 = Math.min(x0, bx * BLOCK); x1 = Math.max(x1, (bx + 1) * BLOCK); z0 = Math.min(z0, bz * BLOCK); z1 = Math.max(z1, (bz + 1) * BLOCK);
  }
  if (!Number.isFinite(x0)) return null;
  for (const P of world) for (let i = 0; i < P.length; i += 3) {
    if (P[i] >= x0 && P[i] <= x1 && P[i + 2] >= z0 && P[i + 2] <= z1 && P[i + 1] < base) base = P[i + 1];
  }
  // a margin of empty cells round it at every level (the coarsest level's cell and its neighbour: 32 m)
  const step = 1 << (HOUSE_LEVELS - 1);
  const pad = 4 * step * HOUSE_CELL;
  x0 -= pad; z0 -= pad;
  const nx = Math.ceil((x1 + pad - x0) / HOUSE_CELL / step) * step;
  const nz = Math.ceil((z1 + pad - z0) / HOUSE_CELL / step) * step;
  const H = new Float32Array(nx * nz);
  for (let k = 0; k < meshes.length; k++) {
    const g = meshes[k].geometry, P = world[k];
    const index = g.index?.array;
    const tris = index ? index.length / 3 : P.length / 9;
    for (let t = 0; t < tris; t++) {
      const a = index ? index[t * 3] : t * 3, b = index ? index[t * 3 + 1] : t * 3 + 1, c = index ? index[t * 3 + 2] : t * 3 + 2;
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
      const bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2];
      const cx = P[c * 3], cy = P[c * 3 + 1], cz = P[c * 3 + 2];
      // its facing, from its corners (either winding: a face whose plane is within 87 degrees of level)
      const ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx - ax, wy = cy - ay, wz = cz - az;
      const nx_ = uy * wz - uz * wy, ny_ = uz * wx - ux * wz, nz_ = ux * wy - uy * wx;
      const len = Math.hypot(nx_, ny_, nz_);
      if (len < 1e-9 || Math.abs(ny_) / len < 0.05) continue;
      const det = ux * wz - uz * wx; // the triangle in xz: barycentric by its two edges
      if (Math.abs(det) < 1e-9) continue;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / HOUSE_CELL - 0.5));
      const i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx, cx) - x0) / HOUSE_CELL - 0.5));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / HOUSE_CELL - 0.5));
      const j1 = Math.min(nz - 1, Math.ceil((Math.max(az, bz, cz) - z0) / HOUSE_CELL - 0.5));
      for (let j = j0; j <= j1; j++) {
        const pz = z0 + (j + 0.5) * HOUSE_CELL - az;
        for (let i = i0; i <= i1; i++) {
          const px = x0 + (i + 0.5) * HOUSE_CELL - ax;
          const s = (px * wz - pz * wx) / det, r = (ux * pz - uz * px) / det;
          if (s < -1e-6 || r < -1e-6 || s + r > 1 + 1e-6) continue;
          const y = ay + s * uy + r * wy - base;
          const at = j * nx + i;
          if (y > H[at]) H[at] = y;
        }
      }
    }
  }
  // the levels: each cell the highest of its four, then (level 1 on) of its neighbours as well
  const levels: { data: Float32Array; width: number; height: number }[] = [{ data: H, width: nx, height: nz }];
  for (let l = 1; l < HOUSE_LEVELS; l++) {
    const up = levels[l - 1], w = up.width >> 1, h = up.height >> 1;
    const pooled = new Float32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const a = (j * 2) * up.width + i * 2;
      pooled[j * w + i] = Math.max(up.data[a], up.data[a + 1], up.data[a + up.width], up.data[a + up.width + 1]);
    }
    const grown = new Float32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      let m = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const jj = j + dj, ii = i + di;
        if (jj >= 0 && jj < h && ii >= 0 && ii < w && pooled[jj * w + ii] > m) m = pooled[jj * w + ii];
      }
      grown[j * w + i] = m;
    }
    levels.push({ data: grown, width: w, height: h });
  }
  const half = levels.map((l) => {
    const d = new Uint16Array(l.data.length);
    // (most cells hold no house: 0 is 0 in half too)
    for (let i = 0; i < d.length; i++) { const x = l.data[i]; if (x !== 0) d[i] = THREE.DataUtils.toHalfFloat(x); }
    return { data: d, width: l.width, height: l.height };
  });
  const tex = new THREE.DataTexture(half[0].data, nx, nz, THREE.RedFormat, THREE.HalfFloatType);
  tex.mipmaps = half as unknown as THREE.DataTexture['mipmaps'];
  tex.name = 'houses: their tops';
  tex.minFilter = THREE.LinearMipmapNearestFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return { tex, x0, z0, W: nx * HOUSE_CELL, D: nz * HOUSE_CELL, base, ms: performance.now() - t0 };
}

const IDENTITY = new THREE.Matrix4();
