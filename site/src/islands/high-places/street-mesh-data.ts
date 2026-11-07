// The streets' own mesh as baked (pipeline/island_high_places_street_mesh.py, bowl-village/inlay/street-mesh.bin), read
// for cut.ts (the ground's refinement under it, heightAt on it) and street-mesh.ts (what is drawn). Kept apart from
// street-mesh.ts so cut.ts never imports the ground's material.
import type { Cut } from './cut';

export const streetMeshOn = (q: URLSearchParams) => q.get('streetmesh') !== '0';

export interface StreetMeshData {
  /** map east, north, y per vertex */
  position: Float32Array;
  index: Uint32Array;
  kind: Uint8Array;
  trim: Uint8Array;
  /** cm to the paving's edge */
  edge: Uint8Array;
  /** cm to a joint between two pavings (255 none near; all 255 when the bake wrote none) */
  joint: Uint8Array;
  /** east, north, y, against a house; each ring closed, the paving on its left */
  ring: Float32Array;
  ringOffset: Uint32Array;
  /** metres along the nearest edge and the nearest joint (the rows of setts), modulo `alongP`; null when not baked */
  alongE: Float32Array | null;
  alongJ: Float32Array | null;
  alongP: number;
  spot: { at: [number, number]; m: number };
}

/** The baked mesh, when the inlay has one and the address wants it. */
export async function loadStreetMesh(dir: string, layers: string[], q: URLSearchParams): Promise<StreetMeshData | null> {
  if (!streetMeshOn(q) || !layers.includes('street-mesh.bin')) return null;
  try {
    const [doc, bin] = await Promise.all([
      fetch(`${dir}/street-mesh.json`).then((r) => r.json()),
      fetch(`${dir}/street-mesh.bin`).then((r) => r.arrayBuffer()),
    ]);
    const A = doc.arrays as Record<string, { offset: number; bytes: number }>;
    const f32 = (k: string) => new Float32Array(bin, A[k].offset, A[k].bytes / 4);
    const u32 = (k: string) => new Uint32Array(bin, A[k].offset, A[k].bytes / 4);
    const u8 = (k: string) => new Uint8Array(bin, A[k].offset, A[k].bytes);
    const P = (doc.along_p as number) ?? 0;
    const along = (k: string) => (A[k] ? Float32Array.from(new Uint16Array(bin, A[k].offset, A[k].bytes / 2), (u) => (u / 65535) * 2 * P) : null);
    return {
      position: f32('position'), index: u32('index'), kind: u8('kind'), trim: u8('trim'), edge: u8('edge'),
      joint: A.joint ? u8('joint') : new Uint8Array(A.position.bytes / 12).fill(255),
      ring: f32('ring'), ringOffset: u32('ring_offset'), spot: doc.spot,
      alongE: along('along_e'), alongJ: along('along_j'), alongP: P,
    };
  } catch {
    return null;
  }
}

/** The street's surface height over a grid of lattice points (the inlay's): NaN off the paving. For heightAt. */
export function streetLattice(data: StreetMeshData, cut: Pick<Cut, 'fromMap'>, rect: [number, number, number, number], w: number, h: number) {
  const [x0, z0, x1, z1] = rect;
  const sx = (w - 1) / (x1 - x0), sz = (h - 1) / (z1 - z0);
  const out = new Float32Array(w * h).fill(NaN);
  const P = data.position, I = data.index;
  const X = new Float32Array(P.length / 3), Z = new Float32Array(P.length / 3);
  for (let v = 0; v < X.length; v++) {
    const [x, z] = cut.fromMap(P[v * 3], P[v * 3 + 1]);
    X[v] = (x - x0) * sx;
    Z[v] = (z - z0) * sz;
  }
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const ax = X[a], az = Z[a], bx = X[b], bz = Z[b], cx = X[c], cz = Z[c];
    const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 1e-4)), i1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) + 1e-4));
    const j0 = Math.max(0, Math.ceil(Math.min(az, bz, cz) - 1e-4)), j1 = Math.min(h - 1, Math.floor(Math.max(az, bz, cz) + 1e-4));
    if (i1 < i0 || j1 < j0) continue;
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-9) continue;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const l1 = ((bz - cz) * (i - cx) + (cx - bx) * (j - cz)) / d;
      const l2 = ((cz - az) * (i - cx) + (ax - cx) * (j - cz)) / d;
      const l3 = 1 - l1 - l2;
      if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
      out[j * w + i] = l1 * P[a * 3 + 2] + l2 * P[b * 3 + 2] + l3 * P[c * 3 + 2];
    }
  }
  return out;
}


/** Is a world point on the streets' paving (its nearest lattice sample under it)? For the trees (trees.ts,
 *  near-field.ts): none stands in a street; the proxy's walk of November 7 found a trunk in the lane by his view 1. */
export function onStreet(cut: Pick<Cut, 'inlay'>, x: number, z: number, r = 0): boolean {
  const inl = cut.inlay;
  const sy = inl?.streetY;
  if (!inl || !sy) return false;
  const [x0, z0, x1, z1] = inl.rect;
  const fi = ((x - x0) / (x1 - x0)) * (inl.w - 1), fj = ((z - z0) / (z1 - z0)) * (inl.h - 1);
  const k = Math.max(0, Math.ceil(r * 0.5));
  for (let b = -k; b <= k; b++) for (let a = -k; a <= k; a++) {
    const i = Math.round(fi) + a, j = Math.round(fj) + b;
    if (i >= 0 && j >= 0 && i < inl.w && j < inl.h && !Number.isNaN(sy[j * inl.w + i])) return true;
  }
  return false;
}
