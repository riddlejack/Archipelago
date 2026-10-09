// Hard edges where the rock breaks: a vertex is split wherever the faces round it turn by more than `deg` degrees, and
// each copy takes the normal of its own side only. So an arris between two faces, the lip of a ledge, the edge of a
// broken block shade as sharp edges, while a face that curves gently stays smooth (rounded soap edges came from one
// normal averaged over both sides of every corner). Used by stacks.ts and rubble.ts on their whole buffers.
import { BufferAttribute, BufferGeometry } from 'three/webgpu';
import type { Arrays } from './loft';

/** The creased buffers: every vertex split where its faces turn, each copy with its side's normal. */
export interface Creased { pos: Float32Array; nor: Float32Array; tint: Float32Array; shade: Float32Array; mark: Float32Array; index: Uint32Array }

export function creaseGeometry(a: Arrays, deg = 38): BufferGeometry {
  return geometryOf(creaseArrays(a, deg));
}

/** A BufferGeometry over creased buffers (live or read from the bake, stacks/bake.ts). */
export function geometryOf(c: Creased): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(c.pos, 3));
  geometry.setAttribute('normal', new BufferAttribute(c.nor, 3));
  geometry.setAttribute('tint', new BufferAttribute(c.tint, 3));
  geometry.setAttribute('shade', new BufferAttribute(c.shade, 4));
  geometry.setAttribute('mark', new BufferAttribute(c.mark, 4));
  geometry.setIndex(new BufferAttribute(c.index, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

export function creaseArrays(a: Arrays, deg = 38): Creased {
  const P = a.pos;
  const I = a.index;
  const nv = P.length / 3;
  const nt = I.length / 3;
  const fn = new Float32Array(nt * 3);
  const fu = new Float32Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const ia = I[3 * t] * 3;
    const ib = I[3 * t + 1] * 3;
    const ic = I[3 * t + 2] * 3;
    const ux = P[ib] - P[ia], uy = P[ib + 1] - P[ia + 1], uz = P[ib + 2] - P[ia + 2];
    const wx = P[ic] - P[ia], wy = P[ic + 1] - P[ia + 1], wz = P[ic + 2] - P[ia + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    fn[3 * t] = nx; fn[3 * t + 1] = ny; fn[3 * t + 2] = nz;
    const l = Math.hypot(nx, ny, nz);
    if (l > 1e-10) { fu[3 * t] = nx / l; fu[3 * t + 1] = ny / l; fu[3 * t + 2] = nz / l; }
  }
  const start = new Uint32Array(nv + 1);
  for (let k = 0; k < I.length; k++) start[I[k] + 1]++;
  for (let v = 0; v < nv; v++) start[v + 1] += start[v];
  const fill = start.slice(0, nv);
  const corner = new Uint32Array(I.length);
  for (let k = 0; k < I.length; k++) corner[fill[I[k]]++] = k;
  const cos = Math.cos((deg * Math.PI) / 180);
  const src: number[] = [];
  const nrm: number[] = [];
  const index = new Uint32Array(I.length);
  const gSeed: number[] = [];
  const gSum: number[] = [];
  for (let v = 0; v < nv; v++) {
    gSeed.length = 0;
    gSum.length = 0;
    const first = src.length;
    for (let q = start[v]; q < start[v + 1]; q++) {
      const k = corner[q];
      const t = (k / 3) | 0;
      let g = 0;
      const deg0 = fu[3 * t] === 0 && fu[3 * t + 1] === 0 && fu[3 * t + 2] === 0;
      if (!deg0) {
        g = -1;
        for (let h = 0; h < gSeed.length / 3; h++) {
          if (fu[3 * t] * gSeed[3 * h] + fu[3 * t + 1] * gSeed[3 * h + 1] + fu[3 * t + 2] * gSeed[3 * h + 2] >= cos) { g = h; break; }
        }
        if (g < 0) {
          g = gSeed.length / 3;
          gSeed.push(fu[3 * t], fu[3 * t + 1], fu[3 * t + 2]);
          gSum.push(0, 0, 0);
        }
        gSum[3 * g] += fn[3 * t]; gSum[3 * g + 1] += fn[3 * t + 1]; gSum[3 * g + 2] += fn[3 * t + 2];
      } else if (!gSeed.length) {
        gSeed.push(0, 0, 0);
        gSum.push(0, 0, 0);
      }
      index[k] = first + g;
    }
    const ng = Math.max(1, gSeed.length / 3);
    for (let g = 0; g < ng; g++) {
      src.push(v);
      const x = gSum[3 * g] ?? 0, y = gSum[3 * g + 1] ?? 0, z = gSum[3 * g + 2] ?? 0;
      const l = Math.hypot(x, y, z);
      if (l > 1e-12) nrm.push(x / l, y / l, z / l);
      else nrm.push(a.nor[3 * v], a.nor[3 * v + 1], a.nor[3 * v + 2]);
    }
  }
  const n = src.length;
  const gather = (from: number[], w: number): Float32Array => {
    const o = new Float32Array(n * w);
    for (let i = 0; i < n; i++) for (let c = 0; c < w; c++) o[i * w + c] = from[src[i] * w + c];
    return o;
  };
  return { pos: gather(P, 3), nor: new Float32Array(nrm), tint: gather(a.tint, 3), shade: gather(a.shade, 4), mark: gather(a.mark, 4), index };
}
