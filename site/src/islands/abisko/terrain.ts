// The island's ground as data: one of the two cuts written by pipeline/island_abisko.py, read into heights (metres above
// the lake's ice), the meta raster, a ground geometry, and the cut faces' skirts. No materials here.
import * as THREE from 'three/webgpu';

export type CutName = 'shore' | 'fells';

export interface CutDoc {
  cut: CutName;
  n: number;
  size_m: number;
  min_m: number;
  max_m: number;
  vantage: { x: number; z: number };
  wind_local_deg: number;
  back_deg: number;
  ice_share: number;
}

export interface Terrain {
  doc: CutDoc;
  n: number;
  size: number;
  /** metres above the ice, row 0 at z = -size/2 */
  heights: Float32Array;
  /** RGBA8 per cell: shore distance, squeeze scale, real elevation, snow depth (see pipeline/island_abisko.py) */
  meta: Uint8Array;
  heightTex: THREE.DataTexture;
  metaTex: THREE.DataTexture;
  ground: THREE.BufferGeometry;
  /** the four cut faces as one geometry; attribute `face`: x = top height (m), y = 1 land / 0 ice, z = distance along the face (m) */
  skirt: THREE.BufferGeometry;
  /** depth of the slab below the ice, metres */
  depth: number;
  heightAt(x: number, z: number): number;
  /** signed distance to the shore in metres, land positive */
  shoreAt(x: number, z: number): number;
}

export async function loadTerrain(binUrl: string, doc: CutDoc, depth = 7): Promise<Terrain> {
  const buf = await (await fetch(binUrl)).arrayBuffer();
  const n = doc.n;
  const size = doc.size_m;
  const raw = new Uint16Array(buf, 0, n * n);
  const meta = new Uint8Array(buf, n * n * 2, n * n * 4);
  const heights = new Float32Array(n * n);
  const span = doc.max_m - doc.min_m;
  for (let i = 0; i < n * n; i++) heights[i] = doc.min_m + (raw[i] / 65535) * span;

  const heightTex = new THREE.DataTexture(heights, n, n, THREE.RedFormat, THREE.FloatType);
  heightTex.magFilter = heightTex.minFilter = THREE.LinearFilter;
  heightTex.wrapS = heightTex.wrapT = THREE.ClampToEdgeWrapping;
  heightTex.needsUpdate = true;
  const metaTex = new THREE.DataTexture(meta, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  metaTex.magFilter = metaTex.minFilter = THREE.LinearFilter;
  metaTex.wrapS = metaTex.wrapT = THREE.ClampToEdgeWrapping;
  metaTex.needsUpdate = true;

  const half = size / 2;
  const cell = size / (n - 1);
  const pos = new Float32Array(n * n * 3);
  const uv = new Float32Array(n * n * 2);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const i = r * n + c;
      pos[i * 3] = -half + c * cell;
      pos[i * 3 + 1] = heights[i];
      pos[i * 3 + 2] = -half + r * cell;
      uv[i * 2] = c / (n - 1);
      uv[i * 2 + 1] = r / (n - 1);
    }
  }
  const idx = new Uint32Array((n - 1) * (n - 1) * 6);
  let k = 0;
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const a = r * n + c;
      idx[k++] = a; idx[k++] = a + n; idx[k++] = a + 1;
      idx[k++] = a + 1; idx[k++] = a + n; idx[k++] = a + n + 1;
    }
  }
  const ground = new THREE.BufferGeometry();
  ground.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  ground.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  ground.setIndex(new THREE.BufferAttribute(idx, 1));
  ground.computeVertexNormals();

  // The cut faces: along each edge a strip from the ground's top down to the slab's foot.
  const sp: number[] = [];
  const sn: number[] = [];
  const sf: number[] = [];
  const si: number[] = [];
  const edge = (cells: (j: number) => number, nx: number, nz: number, flip: boolean) => {
    const base = sp.length / 3;
    for (let j = 0; j < n; j++) {
      const i = cells(j);
      const x = pos[i * 3];
      const y = pos[i * 3 + 1];
      const z = pos[i * 3 + 2];
      const land = meta[i * 4] > 128 ? 1 : 0;
      for (const yy of [y, -depth]) {
        sp.push(x, yy, z);
        sn.push(nx, 0, nz);
        sf.push(y, land, j * cell);
      }
    }
    for (let j = 0; j < n - 1; j++) {
      const a = base + j * 2;
      if (flip) si.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      else si.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  };
  edge((j) => j, 0, -1, true); // back, z = -half
  edge((j) => (n - 1) * n + j, 0, 1, false); // front
  edge((j) => j * n, -1, 0, false); // left
  edge((j) => j * n + n - 1, 1, 0, true); // right
  const skirt = new THREE.BufferGeometry();
  skirt.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  skirt.setAttribute('normal', new THREE.Float32BufferAttribute(sn, 3));
  skirt.setAttribute('face', new THREE.Float32BufferAttribute(sf, 3));
  skirt.setIndex(si);

  const sampleGrid = (get: (i: number) => number) => (x: number, z: number) => {
    const fc = Math.min(n - 1.001, Math.max(0, (x + half) / cell));
    const fr = Math.min(n - 1.001, Math.max(0, (z + half) / cell));
    const c0 = Math.floor(fc);
    const r0 = Math.floor(fr);
    const tc = fc - c0;
    const tr = fr - r0;
    const i = r0 * n + c0;
    return (get(i) * (1 - tc) + get(i + 1) * tc) * (1 - tr) + (get(i + n) * (1 - tc) + get(i + n + 1) * tc) * tr;
  };
  return {
    doc, n, size, heights, meta, heightTex, metaTex, ground, skirt, depth,
    heightAt: sampleGrid((i) => heights[i]),
    shoreAt: sampleGrid((i) => ((meta[i * 4] - 128) / 127) * 32),
  };
}
