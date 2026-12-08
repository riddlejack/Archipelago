// (the cliff lane, November 19; ?wallshape=1) What lets wall A's measured shape read in shade (L/PATCH-SHAPE.md).
//
// The scanned rock in its own shade takes the sky's light by the wall's horizontal outward normal (kit.ts, SOFT.env),
// and its ends turn their normal to the same (toFace): right for today's sheet, whose 2 to 20 m bends were the bake's
// and not his, but it flattens the measured lean, rib and step to one tone. With the switch on, the face file carries
// `shape` (make_face.py --shape measured), and over that stretch the normal the shade reads is the reshaped sheet's own,
// its offsets blurred SHAPE_N_SIG metres (so the scan's pieces never light by it, only the wall's form), taken in by the
// stretch's weight (the bake's ease in and out) and on the face's rows only. The band's turn off the sheet's bends
// (kit-lay.ts BAND.smooth, 8 stations) is taken to SHAPE_BAND stations in the stretch, so the rock bent onto the rib and
// the step keeps their light.
import { DataTexture, LinearFilter, RGBAFormat, UnsignedByteType } from 'three/webgpu';
import { step, texture, vec2 } from 'three/tsl';
import { FIELD as F, field, type FaceMeta, type Wall } from './face';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The sheet's blur for the shade's normal, metres along the wall and up. */
export const SHAPE_N_SIG = [2.5, 1.5];
/** The band's turn off the bends in the stretch (stations; BAND.smooth elsewhere). */
export const SHAPE_BAND = 3;

export interface ShapeInfo { ease_in: [number, number]; ease_out: [number, number] }
export interface ShapeN { texture: DataTexture; s0: number; ns: number; y0: number; dy: number; ny: number }

export const shapeOf = (meta: FaceMeta): ShapeInfo | null => ((meta as unknown as { shape?: ShapeInfo }).shape ?? null);

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** The stretch's weight at station s. */
export const shapeWeight = (S: ShapeInfo, s: number): number => smooth(S.ease_in[0], S.ease_in[1], s) * (1 - smooth(S.ease_out[0], S.ease_out[1], s));

/** The grid of the reshaped sheet's smoothed normals over the stretch on wall A (rgb the normal, a the weight). */
export function shapeNormals(walls: Wall[], S: ShapeInfo): ShapeN | null {
  const w = walls.find((x) => x.name === 'A');
  if (!w) return null;
  const s0 = Math.max(0, Math.floor(S.ease_in[0]) - 2);
  const s1 = Math.min(w.n - 1, Math.ceil(S.ease_out[1]) + 2);
  const ns = s1 - s0 + 1;
  const { y0, dy, n } = w.rows;
  const ny = n;
  // the offsets, the face's rows marked; blurred (normalised) over the face's rows only
  const O = new Float32Array(ns * ny);
  const M = new Float32Array(ns * ny);
  for (let i = 0; i < ns; i++) for (let r = 0; r < ny; r++) {
    O[i * ny + r] = w.off[(s0 + i) * n + r] * 0.01;
    M[i * ny + r] = w.kind[(s0 + i) * n + r] === 0 ? 1 : 0;
  }
  const blur = (X: Float32Array, W: Float32Array | null, along: boolean, sig: number): Float32Array => {
    const R = Math.ceil(sig * 2.5);
    const k = new Float32Array(2 * R + 1);
    for (let t = -R; t <= R; t++) k[t + R] = Math.exp((-t * t) / (2 * sig * sig));
    const out = new Float32Array(X.length);
    for (let i = 0; i < ns; i++) for (let r = 0; r < ny; r++) {
      let sum = 0;
      let wt = 0;
      for (let t = -R; t <= R; t++) {
        const ii = along ? i + t : i;
        const rr = along ? r : r + t;
        if (ii < 0 || ii >= ns || rr < 0 || rr >= ny) continue;
        const m = W ? W[ii * ny + rr] : 1;
        sum += X[ii * ny + rr] * k[t + R] * m;
        wt += k[t + R] * m;
      }
      out[i * ny + r] = wt > 1e-6 ? sum / wt : X[i * ny + r];
    }
    return out;
  };
  const Os = blur(blur(O, M, true, SHAPE_N_SIG[0]), M, false, SHAPE_N_SIG[1] / dy);
  const Ms = blur(blur(M, null, true, 1), null, false, 1 / dy);
  const data = new Uint8Array(ns * ny * 4);
  for (let i = 0; i < ns; i++) {
    const s = s0 + i;
    const im = Math.max(0, i - 1);
    const ip = Math.min(ns - 1, i + 1);
    // the point at (s, y) is (x, z) + n o; its derivatives along s (the station line's own and the offset's) and up
    const nx = field(w, s, F.nx);
    const nz = field(w, s, F.nz);
    const P = (ii: number, r: number): [number, number] => {
      const ss = s0 + ii;
      const o = Os[ii * ny + r];
      return [field(w, ss, F.x) + field(w, ss, F.nx) * o, field(w, ss, F.z) + field(w, ss, F.nz) * o];
    };
    const W = shapeWeight(S, s);
    for (let r = 0; r < ny; r++) {
      const rm = Math.max(0, r - 1);
      const rp = Math.min(ny - 1, r + 1);
      const a = P(ip, r);
      const b = P(im, r);
      const sx = a[0] - b[0];
      const sz = a[1] - b[1];
      const c = P(i, rp);
      const d = P(i, rm);
      const ux = c[0] - d[0];
      const uy = (rp - rm) * dy;
      const uz = c[1] - d[1];
      // (s x u), turned out to sea
      let cx = 0 * uz - sz * uy;
      let cy = sz * ux - sx * uz;
      let cz = sx * uy - 0 * ux;
      const l = Math.hypot(cx, cy, cz) || 1;
      const sg = cx * nx + cz * nz < 0 ? -1 / l : 1 / l;
      cx *= sg;
      cy *= sg;
      cz *= sg;
      const k = (r * ns + i) * 4;
      data[k] = Math.round((cx * 0.5 + 0.5) * 255);
      data[k + 1] = Math.round((cy * 0.5 + 0.5) * 255);
      data[k + 2] = Math.round((cz * 0.5 + 0.5) * 255);
      data[k + 3] = Math.round(W * Ms[i * ny + r] * 255);
    }
  }
  const t = new DataTexture(data, ns, ny, RGBAFormat, UnsignedByteType);
  t.name = 'australia cliff shape normals';
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return { texture: t, s0, ns, y0, dy, ny };
}

/** The shade's outward normal at wall A's (s, y): today's horizontal one, turned to the reshaped sheet's by its weight. */
export function shapeNormalAt(G: ShapeN, nOut: N, s: N, y: N): N {
  const u: N = s.sub(G.s0).add(0.5).div(G.ns);
  const v: N = y.sub(G.y0).div(G.dy).add(0.5).div(G.ny);
  const t: N = texture(G.texture, vec2(u, v));
  const inside: N = step(0, u).mul(step(u, 1)).mul(step(0, v)).mul(step(v, 1));
  const n: N = t.rgb.mul(2).sub(1);
  const a: N = t.a.mul(inside);
  return nOut.add(n.sub(nOut).mul(a)).normalize();
}
