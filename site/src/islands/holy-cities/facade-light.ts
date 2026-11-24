// The façade's depth from light (the Rome façade lane, round 2, November 24, 2026). Jack, on round 1 at his spot: "The
// depth of the real photo is so much better". In his cover (DSC_6834, overcast) every column and pilaster leaves a soft
// dark strip on the wall beside it, the window reveals, the doors and the gates go deep, and every ledge, cornice and
// balcony leaves a grey band under it, the light falling a little from the left (the deck brighter on the sun's side,
// south-east). The round-1 shelter was one number per vertex of the wall's 0.8 x 0.5 m cells: too coarse for a strip,
// and blocky where it was strong.
//
// HOW. When the façade is built, its relief is drawn into a height field in the basilica's own frame (basilica-kit.ts
// SETB: x out of the façade toward the square, y over the floor, z south): for each 12.5 cm cell of the façade's face,
// how far out the front-most stone stands there (the wall, the columns and pilasters, every moulding, ledge and
// balcony, the openings' backs). Then, as a horizon-based occlusion over that field (eight ways round in the façade's
// plane, nine steps out to 3.6 m, nearer relief counting more), the share of the sky each cell cannot see, the ways up
// and to the south weighted as the palm hour's deck is brighter there. Blurred a little, kept in one RGBA texture: R the
// occlusion, G the front-most stone's place (so the material knows a point that stands behind it: the wall behind a
// column, a door's depths). Geometry only, no photograph; the material (materials.ts travertine) reads it at the
// surface's own place in the façade's frame, so it is the same from every side.
//
// About 1.5 MB on the GPU (944 x 400 RGBA, no mips), nothing over the wire; baked once at build, about 150 ms (node,
// cold: the drawing 60, the occlusion 80).
import { ClampToEdgeWrapping, DataTexture, LinearFilter, RGBAFormat, UnsignedByteType } from 'three/webgpu';
import type { Mat4 } from './geom';

/** The field: cells of 12.5 cm over the façade's face, z (south) from -Z, y from Y0; G spans x from X0 over XS m. */
export const LIGHT = { cell: 0.125, z0: -59, y0: -3, nz: 944, ny: 400, x0: 131.1, xs: 10 } as const;

const tex = new DataTexture(new Uint8Array(LIGHT.nz * LIGHT.ny * 4), LIGHT.nz, LIGHT.ny, RGBAFormat, UnsignedByteType);
tex.magFilter = LinearFilter;
tex.minFilter = LinearFilter;
tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
tex.generateMipmaps = false;
tex.name = 'holy-cities façade light';
/** The texture the material reads (zeros until the façade is baked: no occlusion, everything at the field's back). */
export const facadeLightTexture = (): DataTexture => tex;
export const FACADE_LIGHT = { ms: 0, raster: 0, occ: 0 };

/** Draws one mesh (positions and triangle indices in the basilica's frame, through `m` when given) into the height
 *  field, keeping the front-most x of each cell. */
function draw(H: Float32Array, p: ArrayLike<number>, nrm: ArrayLike<number>, idx: ArrayLike<number>, m?: Mat4): void {
  const { cell, z0, y0, nz, ny, x0 } = LIGHT;

  // (the vertices into the façade's frame once, in cells; a vertex whose normal faces into the building is marked: a
  // triangle all of whose corners face in lies behind a face that faces out)
  const nv = p.length / 3, X = new Float32Array(nv), Z = new Float32Array(nv), Yc = new Float32Array(nv), back = new Uint8Array(nv);
  for (let v = 0; v < nv; v++) {
    const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
    X[v] = m ? m[0] * x + m[4] * y + m[8] * z + m[12] : x;
    Yc[v] = ((m ? m[1] * x + m[5] * y + m[9] * z + m[13] : y) - y0) / cell;
    Z[v] = ((m ? m[2] * x + m[6] * y + m[10] * z + m[14] : z) - z0) / cell;
    const n = m ? m[0] * nrm[v * 3] + m[4] * nrm[v * 3 + 1] + m[8] * nrm[v * 3 + 2] : nrm[v * 3];
    back[v] = n < -0.1 ? 1 : 0;
  }
  for (let t = 0; t < idx.length; t += 3) {
    const A = idx[t], B = idx[t + 1], C = idx[t + 2];
    if ((X[A] < x0 && X[B] < x0 && X[C] < x0) || (back[A] && back[B] && back[C])) continue;
    // (in the face's plane only: z and y, in cells)
    const e = Math.max(Math.abs(Z[B] - Z[A]) + Math.abs(Yc[B] - Yc[A]), Math.abs(Z[C] - Z[A]) + Math.abs(Yc[C] - Yc[A]), Math.abs(Z[C] - Z[B]) + Math.abs(Yc[C] - Yc[B]));
    const n = Math.max(1, Math.ceil(e * 0.9));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const u = i / n, w = j / n;
      const x = X[A] + (X[B] - X[A]) * u + (X[C] - X[A]) * w;
      if (x < x0) continue;
      const zi = Math.floor(Z[A] + (Z[B] - Z[A]) * u + (Z[C] - Z[A]) * w), yi = Math.floor(Yc[A] + (Yc[B] - Yc[A]) * u + (Yc[C] - Yc[A]) * w);
      if (zi < 0 || yi < 0 || zi >= nz || yi >= ny) continue;
      const q = yi * nz + zi;
      if (x > H[q]) H[q] = x;
    }
  }
}

/** The meshes of the façade (its stone and its openings in the basilica's frame) and the pieces set down many times
 *  (each a mesh and its matrices): bakes the field into the texture. */
export function bakeFacadeLight(meshes: { p: ArrayLike<number>; n: ArrayLike<number>; i: ArrayLike<number> }[], placed: { p: ArrayLike<number>; n: ArrayLike<number>; i: ArrayLike<number>; at: Mat4[] }[]): void {
  const t0 = performance.now();
  const { cell, nz, ny, x0, xs } = LIGHT;
  const H = new Float32Array(nz * ny).fill(x0);
  for (const m of meshes) draw(H, m.p, m.n, m.i);
  for (const q of placed) for (const at of q.at) draw(H, q.p, q.n, q.i, at);
  // a cell no triangle reached inside a filled neighbourhood (a sliver between samples) takes its neighbours' front
  for (let y = 1; y < ny - 1; y++) for (let z = 1; z < nz - 1; z++) {
    const q = y * nz + z;
    if (H[q] > x0) continue;
    const m = Math.min(H[q - 1], H[q + 1], H[q - nz], H[q + nz]);
    if (m > x0) H[q] = m;
  }
  const t0r = performance.now();
  // the occlusion: eight ways round, the ways up and toward the south (the sun's side) brighter
  // (each way's steps as cell offsets, their distances and falloff, precomputed)
  const D = [0.15, 0.3, 0.5, 0.75, 1.05, 1.45, 2.0, 2.7, 3.6], REACH = 4.2;
  const steps: { dz: number; dy: number; d2: number; f: number }[][] = [], wts: number[] = [];
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4, cz = Math.cos(a), cy = Math.sin(a);
    wts.push(1 + 0.9 * Math.max(0, cy) + 0.5 * Math.max(0, cz));
    steps.push(D.map((d) => ({ dz: Math.round((cz * d) / cell), dy: Math.round((cy * d) / cell), d2: d * d, f: 1 - d / REACH })));
  }
  const wsum = wts.reduce((s, w) => s + w, 0);
  const R = new Float32Array(nz * ny);
  for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) {
    const h0 = H[y * nz + z];
    let occ = 0;
    for (let k = 0; k < 8; k++) {
      let best = 0;
      for (const st of steps[k]) {
        const zi = z + st.dz, yi = y + st.dy;
        if (zi < 0 || yi < 0 || zi >= nz || yi >= ny) break;
        const dh = H[yi * nz + zi] - h0;
        if (dh <= 0) continue;
        const s = (dh / Math.sqrt(dh * dh + st.d2)) * st.f;
        if (s > best) best = s;
      }
      occ += best * wts[k];
    }
    R[y * nz + z] = occ / wsum;
  }
  const t1 = performance.now();
  // softened: two passes of a 3 x 3 box (about 25 cm), so a strip has no hard edge
  const tmp = new Float32Array(nz * ny);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) {
      let s = 0, c = 0;
      for (let dz = -1; dz <= 1; dz++) { const zi = z + dz; if (zi < 0 || zi >= nz) continue; s += R[y * nz + zi]; c++; }
      tmp[y * nz + z] = s / c;
    }
    for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) {
      let s = 0, c = 0;
      for (let dy = -1; dy <= 1; dy++) { const yi = y + dy; if (yi < 0 || yi >= ny) continue; s += tmp[yi * nz + z]; c++; }
      R[y * nz + z] = s / c;
    }
  }
  const data = tex.image.data as Uint8Array;
  for (let q = 0; q < nz * ny; q++) {
    data[q * 4] = Math.round(Math.min(1, R[q]) * 255);
    data[q * 4 + 1] = Math.round(Math.min(1, Math.max(0, (H[q] - x0) / xs)) * 255);
    data[q * 4 + 2] = 0;
    data[q * 4 + 3] = 255;
  }
  tex.needsUpdate = true;
  FACADE_LIGHT.ms = performance.now() - t0;
  FACADE_LIGHT.raster = t0r - t0;
  FACADE_LIGHT.occ = t1 - t0r;
}
