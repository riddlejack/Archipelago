// The ground a Wyoming cut draws itself (creek.ts latticeMesh: the bend's and the creek's slab), for the plants'
// shade to lie on (the kit's ground-shade.ts; round seven, r7-wyshade). Jack, October 12: the plants' shade hung midair like flat cards, all over. The bend does not draw the engine's
// ground (ctx.groundHeight is not its surface), so the sage's and trees' shade is laid on the slab's own: its vertex
// heights (the mesh's y, read from its geometry) in a float texture, read with textureLoad (no filter, no sampler),
// and each cell cut along the same diagonal as the mesh's two triangles, so a shade vertex lies exactly on what is
// drawn, not on a bilinear surface a few centimetres off it on a crest.
//
// In the plants' frame (sage/ and trees/: x east, y up, z south, so z = -north; the bend turns their object onto
// its own x north - n0, z east - e0). heightAt on the CPU is the same triangles.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { GroundSource } from '../../kit/plants/ground-shade';

/* eslint-disable @typescript-eslint/no-explicit-any */
const { cameraPosition, clamp, float, floor, int, ivec2, length, min, modelWorldMatrixInverse, select, textureLoad, vec4 } = TSL as any;

/**
 * How far a shade vertex is drawn toward the eye along its own sight line (towardEye), as a share of its distance
 * from the eye, at most SHADE_PULL_MOST metres. The slab is 1 m triangles and a tree's shade strip has its vertices 2
 * to 4 m apart (the kit's TREE_GRID over a 20 to 40 m shadow), so on the bluff's rough face the strip's edges between
 * vertices pass under the ground and the depth test cut them into hard triangles of no shade (r7-wyshade: the bluff
 * from across the river). Moved along its sight line a vertex lands on the same pixel, so the shade's picture is
 * unchanged and only its depth comes nearer: what lies under the ground by less than this is drawn. What stands over
 * the ground is still faded by groundKeep (on the vertex's own place). A share of the distance, not metres: near the
 * eye a pull of 0.5 m drew the shade over the foot of a rock or a bush standing in it, as a dark band (0.6% leaves
 * none at 10 to 20 m; 0.25 m, at 40 m and over, smooths the bluff's face). Only the trees' shade (trees/materials.ts):
 * a pulled shade also darkens what stands in it within the pull, and on the sage's own shade (short strips on a fine
 * grid, which have no holes to mend) that only darkened the feet of the bushes. Lab: ?shadepull=<share>
 * ?shadepullmost=<m>.
 */
const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
export const SHADE_PULL = Number(Q?.get('shadepull') ?? 0.006);
export const SHADE_PULL_MOST = Number(Q?.get('shadepullmost') ?? 0.6);

/** p (the object's frame) drawn toward the eye along its sight line by `k` of its distance, at most `most` metres. */
export function towardEye(p: any, k = SHADE_PULL, most = SHADE_PULL_MOST): any {
  if (!(k > 0)) return p;
  const to = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz.sub(p);
  const dist = length(to);
  return p.add(to.div(dist.max(1e-3)).mul(min(float(most), dist.mul(k))));
}

export interface LatticeGround extends GroundSource {
  groundHeight: (xz: any) => any;
  dispose(): void;
}

/**
 * The surface of a lattice mesh (creek.ts latticeMesh) over `rect` at `step` metres: vertex (i north, j east) at
 * j * nx + i, each cell's two triangles (i, j) (i, j + 1) (i + 1, j) and (i + 1, j) (i, j + 1) (i + 1, j + 1).
 */
export function latticeGround(geo: THREE.BufferGeometry, rect: { west: number; south: number; east: number; north: number }, step = 1): LatticeGround {
  const nx = Math.round((rect.north - rect.south) / step) + 1;
  const nz = Math.round((rect.east - rect.west) / step) + 1;
  const pos = geo.getAttribute('position');
  if (pos.count !== nx * nz) throw new Error(`latticeGround: ${pos.count} vertices for a ${nx} x ${nz} lattice`);
  const h = new Float32Array(nx * nz);
  for (let k = 0; k < h.length; k++) h[k] = pos.getY(k);
  const tex = new THREE.DataTexture(h, nx, nz, THREE.RedFormat, THREE.FloatType);
  tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  const { west, south } = rect;
  // (i, j, a, b): the cell and the place in it, a north and b east, 0..1
  const cellOf = (fn: number, fe: number): [number, number, number, number] => {
    const i = Math.max(0, Math.min(Math.floor(fn), nx - 2)), j = Math.max(0, Math.min(Math.floor(fe), nz - 2));
    return [i, j, Math.min(1, Math.max(0, fn - i)), Math.min(1, Math.max(0, fe - j))];
  };
  return {
    groundHeight(xz: any): any {
      const fe = xz.x.sub(west).div(step), fn = xz.y.negate().sub(south).div(step);
      const i = clamp(floor(fn), 0, nx - 2), j = clamp(floor(fe), 0, nz - 2);
      const a = clamp(fn.sub(i), 0, 1), b = clamp(fe.sub(j), 0, 1);
      const at = (di: number, dj: number): any => textureLoad(tex, ivec2(int(i.add(di)), int(j.add(dj)))).r;
      const h00 = at(0, 0), h01 = at(1, 0), h10 = at(0, 1), h11 = at(1, 1);
      const lower = h00.add(h01.sub(h00).mul(a)).add(h10.sub(h00).mul(b));
      const upper = h11.add(h10.sub(h11).mul(float(1).sub(a))).add(h01.sub(h11).mul(float(1).sub(b)));
      return select(a.add(b).lessThanEqual(1), lower, upper);
    },
    heightAt(x: number, z: number): number {
      const [i, j, a, b] = cellOf((-z - south) / step, (x - west) / step);
      const h00 = h[j * nx + i], h01 = h[j * nx + i + 1], h10 = h[(j + 1) * nx + i], h11 = h[(j + 1) * nx + i + 1];
      return a + b <= 1 ? h00 + (h01 - h00) * a + (h10 - h00) * b : h11 + (h10 - h11) * (1 - a) + (h01 - h11) * (1 - b);
    },
    dispose(): void {
      tex.dispose();
    },
  };
}
