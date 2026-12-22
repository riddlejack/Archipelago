// Hex-stochastic sampling (Heitz and Neyret 2018, offsets only): a texture read three times about the three
// corners of the triangle lattice cell a point lies in, each corner shifting the texture by its own hashed offset,
// the three blended by the point's barycentric weights and the blend's variance put back (the variance-preserving
// sum, GROW-SPEC.md: sum w_i (s_i - mean) / sqrt(sum w_i^2) + mean). No rotation (the wind's grain keeps its line)
// and no mirror. Used outside a grown cut's inset (GROWTH.md C.3), where a tile laid straight would repeat.
import { dFdx, dFdy, float, floor, fract, select, sqrt, texture, uint, vec2, vec4 } from 'three/tsl';
import type * as THREE from 'three/webgpu';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const SQRT3 = Math.sqrt(3);

/** two numbers 0..1 for a lattice corner (integer ids), the same for that corner for good */
export function hash2(id: N, salt: number): N {
  const x = id.x.add(65536).toUint();
  const y = id.y.add(65536).toUint();
  const s = x.mul(uint(0x9e3779b1)).bitXor(y.mul(uint(0x85ebca6b))).add(uint((salt * 0x27d4eb2f) >>> 0));
  const s2 = s.mul(uint(747796405)).add(uint(2891336453));
  const w = s2.shiftRight(s2.shiftRight(uint(28)).add(uint(4))).bitXor(s2).mul(uint(277803737));
  const r = w.shiftRight(uint(22)).bitXor(w);
  return vec2(r.bitAnd(uint(65535)).toFloat(), r.shiftRight(uint(16)).toFloat()).div(65535);
}

/** The triangle lattice of unit spacing about `p` (lattice units): its three corners' ids and places, and the weights. */
export function hexTaps(p: N): { ids: N[]; at: N[]; w: N[] } {
  const s = vec2(p.x.sub(p.y.div(SQRT3)), p.y.mul(2 / SQRT3)).toVar();
  const b = floor(s).toVar();
  const f = fract(s).toVar();
  const z = float(1).sub(f.x).sub(f.y).toVar();
  const up = z.greaterThan(0);
  const ids = [select(up, b, b.add(vec2(1, 1))), select(up, b.add(vec2(0, 1)), b.add(vec2(1, 0))), select(up, b.add(vec2(1, 0)), b.add(vec2(0, 1)))].map((v) => v.toVar());
  // (in the upper triangle the corner b + (1, 0) weighs 1 - f.y and b + (0, 1) weighs 1 - f.x: each corner's weight
  // falls to zero on the edge across from it, so the blend is continuous over every edge of the lattice)
  const w = [select(up, z, z.negate()), select(up, f.y, float(1).sub(f.y)), select(up, f.x, float(1).sub(f.x))].map((v) => v.toVar());
  // a corner (i, j) of the lattice stands at i (1, 0) + j (1/2, sqrt 3 / 2)
  const at = ids.map((v) => vec2(v.x.add(v.y.mul(0.5)), v.y.mul(SQRT3 / 2)));
  return { ids, at, w };
}

/** The variance-preserving blend of three samples about `mean` by weights w. */
export function vpBlend(s: N[], w: N[], mean = 0.5): N {
  const k = float(1).div(sqrt(w[0].mul(w[0]).add(w[1].mul(w[1])).add(w[2].mul(w[2]))));
  return s[0].sub(mean).mul(w[0]).add(s[1].sub(mean).mul(w[1])).add(s[2].sub(mean).mul(w[2])).mul(k).add(mean);
}

/** The variance-preserving blend of two (the inset's border, GROW-SPEC.md): w on a, 1 - w on b. */
export function vpMix(a: N, b: N, w: N, mean = 0.5): N {
  const v = float(1).sub(w);
  return a.sub(mean).mul(w).add(b.sub(mean).mul(v)).div(sqrt(w.mul(w).add(v.mul(v)))).add(mean);
}

/**
 * A wrapping tile read hex-stochastically: `uv` in tile units, the lattice `cell` tiles a side. The mip level is
 * the straight read's (the gradients of uv), so the three reads filter as one.
 */
export function hexTile(tex: THREE.Texture, uv: N, cell: number, salt: number): N {
  const gx = dFdx(uv);
  const gy = dFdy(uv);
  const T = hexTaps(uv.div(cell));
  const s = T.ids.map((id) => texture(tex, uv.add(hash2(id, salt))).grad(gx, gy));
  return vpBlend(s, T.w);
}

/**
 * A field that does not wrap (a patch `patch` metres a side, made by the same generator as the inset's), read
 * hex-stochastically at the place `xz` (metres): each lattice corner (`cell` metres apart) takes a window of the
 * patch about its own hashed point, held inside the patch, so no read crosses its edge.
 */
export function hexPatch(tex: THREE.Texture, n: number, xz: N, patch: number, cell: number, salt: number): N {
  const gx = dFdx(xz).div(patch);
  const gy = dFdy(xz).div(patch);
  const T = hexTaps(xz.div(cell));
  // (a corner's reads lie within a cell of it; the window keeps a cell and a texel of margin)
  const r = cell / patch + 1.5 / n;
  const s = T.ids.map((id, i) => {
    const o = hash2(id, salt).mul(1 - 2 * r).add(r);
    return texture(tex, xz.sub(T.at[i].mul(cell)).div(patch).add(o)).grad(gx, gy);
  });
  return vpBlend(s, T.w);
}

/** A neutral read (every channel at its mean), for a field the outer ground does not have. */
export const neutral = (): N => vec4(0.5, 0.5, 0.5, 0.5);
