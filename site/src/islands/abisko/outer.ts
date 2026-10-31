// A grown cut's ground round the inset (GROWTH.md C.2): one instanced patch of 32 x 32 quads drawn once for each tile
// of a quadtree over the slab, chosen by size on screen, after Wyoming's ground (wyoming/ground.ts, without its
// remap). Every vertex reads its height in the vertex stage from the grown cut's rasters (ground.ts outerHeight:
// the inset's own heights inside it, then the band's, then the lake's), so the mesh sets only the silhouette; the
// normals and the shoreline are the material's, per pixel.
//
// LEVEL OF DETAIL. A tile at level L is the slab's side / 2^L across, its samples g = side / 32 apart. It is drawn
// when no part of it is nearer than the distance at which its children's samples (g / 2) would stand `tau` device
// pixels apart; nearer, it is split, down to the data's own cell (the band's 0.25 m on land, a metre on the open
// lake). Within a level every vertex slides onto the next coarser lattice over the last fifth of the level's reach
// (no pop), so neighbours a level apart share their edge vertices; every tile hangs a short flange from its edges
// for the T-junctions left where a neighbour is of another level. Tiles wholly inside the inset are not drawn, and
// the material drops what of the others lies inside it (the inset's own top is there). A view that asks for more
// than BUDGET triangles is asked again with a larger tau.
import * as THREE from 'three/webgpu';
import { abs, attribute, clamp, fract, length, select as pick, sign, uniform, vec2, vec3 } from 'three/tsl';
import type { Env } from './env';
import type { Terrain } from './terrain';
import { outerHeight } from './ground';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const PATCH = 32;
const SHEET_TRIANGLES = PATCH * PATCH * 2;
const PATCH_TRIANGLES = SHEET_TRIANGLES + PATCH * 4 * 2;
const MAX_TILES = 4096;
/** device pixels between samples before a tile splits; and the triangles a view may ask for before tau is raised */
const TAU = 5;
const BUDGET = 600_000;
/** MAX DETAIL (detail.ts): a sample every TAU_MAX device pixels, no triangle budget, and up to MAX_TILES_MAX tiles (their
 *  list is 16 bytes a tile: 256 kB) */
const TAU_MAX = 2;
const MAX_TILES_MAX = 16384;
/** the finest sample spacing over land (the band's cell) and over open lake (its raster's), metres */
const FINE_LAND = 0.25;
const FINE_LAKE = 1;

export interface OuterStats {
  tiles: number;
  triangles: number;
  tau: number;
  ms: number;
}
export interface OuterGround {
  mesh: THREE.Mesh;
  /** the last frame's choice */
  stats(): OuterStats;
  dispose(): void;
}

function patchGeometry(maxTiles: number): THREE.InstancedBufferGeometry {
  const P = PATCH;
  const row = P + 1;
  const sheet = row * row;
  const verts = sheet + 4 * row;
  const pos = new Float32Array(verts * 3);
  for (let j = 0; j < row; j++) {
    for (let i = 0; i < row; i++) {
      pos[(j * row + i) * 3] = i;
      pos[(j * row + i) * 3 + 1] = j;
    }
  }
  // the flange: a second copy of each edge vertex, marked 1 in z (edges j = 0, j = P, i = 0, i = P)
  const edge = (e: number, k: number): [number, number] => (e === 0 ? [k, 0] : e === 1 ? [k, P] : e === 2 ? [0, k] : [P, k]);
  for (let e = 0; e < 4; e++) {
    for (let k = 0; k < row; k++) {
      const o = (sheet + e * row + k) * 3;
      const [i, j] = edge(e, k);
      pos[o] = i;
      pos[o + 1] = j;
      pos[o + 2] = 1;
    }
  }
  const nor = new Float32Array(verts * 3);
  for (let k = 1; k < nor.length; k += 3) nor[k] = 1;
  const idx = new Uint32Array(PATCH_TRIANGLES * 3);
  let o = 0;
  // x of a vertex is world x, y is world z: (a, c, b) faces up (+y = +z x +x)
  for (let j = 0; j < P; j++) {
    for (let i = 0; i < P; i++) {
      const a = j * row + i;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      idx[o++] = a; idx[o++] = c; idx[o++] = b;
      idx[o++] = b; idx[o++] = c; idx[o++] = d;
    }
  }
  for (let e = 0; e < 4; e++) {
    // each strip faces out of its tile
    const flip = e === 1 || e === 2;
    for (let k = 0; k < P; k++) {
      const [i0, j0] = edge(e, k);
      const [i1, j1] = edge(e, k + 1);
      const t0 = j0 * row + i0;
      const t1 = j1 * row + i1;
      const b0 = sheet + e * row + k;
      const b1 = b0 + 1;
      if (flip) {
        idx[o++] = t0; idx[o++] = b0; idx[o++] = t1;
        idx[o++] = t1; idx[o++] = b0; idx[o++] = b1;
      } else {
        idx[o++] = t0; idx[o++] = t1; idx[o++] = b0;
        idx[o++] = t1; idx[o++] = b1; idx[o++] = b0;
      }
    }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  const tile = new THREE.InstancedBufferAttribute(new Float32Array(maxTiles * 4), 4);
  tile.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('tile', tile);
  g.instanceCount = 0;
  return g;
}

/**
 * The outer ground for a grown terrain, in `material` (ground.ts groundMaterial with { outer: true }): its vertex
 * stage is set here. The tiles are chosen in the mesh's onBeforeRender, for the camera and the frame being drawn.
 */
export function createOuter(t: Terrain, material: THREE.Material, env?: Env): OuterGround {
  const o = t.outer;
  if (!o) throw new Error('abisko: createOuter on a cut that has not grown');
  const size = t.size;
  const half = size / 2;
  // MAX DETAIL (detail.ts): the tiles split down to TAU_MAX pixels between samples, never coarsened for a budget
  const maxTiles = env?.max ? MAX_TILES_MAX : MAX_TILES;
  const budget = env?.max ? Infinity : BUDGET;
  const tauBase = env?.max ? TAU_MAX : TAU;
  if (env?.max) env.lifted(`abisko outer ground: a sample every ${TAU_MAX} device px, no triangle budget, up to ${MAX_TILES_MAX} tiles (was ${TAU} px, ${BUDGET} triangles, ${MAX_TILES} tiles)`);
  const geo = patchGeometry(maxTiles);
  const tileAttr = geo.getAttribute('tile') as THREE.InstancedBufferAttribute;
  const uCam = uniform(new THREE.Vector3());
  const uLodK = uniform(1000);

  // ---- the vertex stage: lattice, slide, height, flange
  const m = material as THREE.MeshBasicNodeMaterial;
  const grid = attribute('position', 'vec3') as N;
  const tile = attribute('tile', 'vec4') as N;
  const g = tile.z.div(PATCH);
  const lat0 = tile.xy.add(grid.xy.mul(g));
  const dCam = length(vec3(lat0.x.sub(uCam.x), uCam.y, lat0.y.sub(uCam.z)));
  const slide = clamp(dCam.div(g.mul(uLodK)).sub(0.8).mul(5), 0, 1);
  const odd = fract(grid.xy.mul(0.5)).mul(2);
  const latS = clamp(lat0.sub(odd.mul(g).mul(slide)), vec2(-half), vec2(half)).toVar();
  // (a vertex inside the inset goes to the nearest point of its border, where the inset's own heights are read: the
  // two grounds then meet on the border at the inset's edge, and nothing of a tile reaches in under the inset)
  const hiI = o.inset.size / 2;
  const loc = latS.sub(vec2(o.at[0], o.at[1])).toVar();
  const gapX = abs(loc.x).sub(hiI).negate();
  const gapZ = abs(loc.y).sub(hiI).negate();
  const inI = gapX.greaterThan(0).and(gapZ.greaterThan(0));
  const toX = vec2(sign(loc.x).mul(hiI), loc.y);
  const toZ = vec2(loc.x, sign(loc.y).mul(hiI));
  const lat = pick(inI, pick(gapX.lessThan(gapZ), toX, toZ).add(vec2(o.at[0], o.at[1])), latS).toVar();
  const hang = g.mul(0.5).add(0.05).mul(grid.z);
  const y = outerHeight(t, lat, true).sub(hang);
  m.positionNode = vec3(lat.x, y, lat.y);

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'abisko outer';
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.userData.abiskoTop = true;

  // ---- choosing the tiles
  const ys: [number, number] = [-0.2, (o.doc.max_m ?? 3) + 0.5];
  const hi = o.inset.size / 2;
  const [ax, az] = o.at;
  /** a tile's finest spacing: the band's cell where it meets a band rect, else the lake's */
  const fine = (x0: number, z0: number, s: number): number =>
    o.rects.some((r) => x0 < r.x1 && x0 + s > r.x0 && z0 < r.z1 && z0 + s > r.z0) ? FINE_LAND : FINE_LAKE;
  const frustum = new THREE.Frustum();
  const vp = new THREE.Matrix4();
  const box = new THREE.Box3();
  const sel = new Float32Array(maxTiles * 4);
  const camP = new THREE.Vector3();
  const drawn = new THREE.Vector2();
  let tauScale = 1;
  let lastKey = '';
  let stats: OuterStats = { tiles: 0, triangles: 0, tau: tauBase, ms: 0 };

  const select = (lodK: number): number => {
    let count = 0;
    const visit = (x0: number, z0: number, s: number): void => {
      if (count >= maxTiles) return;
      // wholly inside the inset: its own top is there
      if (x0 >= ax - hi && x0 + s <= ax + hi && z0 >= az - hi && z0 + s <= az + hi) return;
      box.min.set(x0, ys[0], z0);
      box.max.set(x0 + s, ys[1], z0 + s);
      if (!frustum.intersectsBox(box)) return;
      const g = s / PATCH;
      const dx = Math.max(x0 - camP.x, 0, camP.x - (x0 + s));
      const dz = Math.max(z0 - camP.z, 0, camP.z - (z0 + s));
      const dy = Math.max(ys[0] - camP.y, 0, camP.y - ys[1]);
      const d = Math.hypot(dx, dy, dz);
      if (d < (g / 2) * lodK && g / 2 >= fine(x0, z0, s) * 0.999) {
        const h = s / 2;
        visit(x0, z0, h);
        visit(x0 + h, z0, h);
        visit(x0, z0 + h, h);
        visit(x0 + h, z0 + h, h);
        return;
      }
      sel[count * 4] = x0;
      sel[count * 4 + 1] = z0;
      sel[count * 4 + 2] = s;
      sel[count * 4 + 3] = 0;
      count++;
    };
    visit(-half, -half, size);
    return count;
  };

  mesh.onBeforeRender = (renderer, _scene, camera) => {
    const cam = camera as THREE.PerspectiveCamera;
    if (!cam.isPerspectiveCamera) return;
    const t0 = performance.now();
    const target = (renderer as unknown as THREE.WebGPURenderer).getRenderTarget();
    const rows = target ? target.height : (renderer as unknown as THREE.WebGPURenderer).getDrawingBufferSize(drawn).y;
    const pxPerRad = rows / 2 / Math.tan((cam.fov * Math.PI) / 360);
    vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const key = `${vp.elements.join(',')}|${rows}`;
    if (key === lastKey) return;
    lastKey = key;
    frustum.setFromProjectionMatrix(vp);
    camP.setFromMatrixPosition(cam.matrixWorld);
    let count = 0;
    let tau = tauBase;
    for (let pass = 0; pass < 12; pass++) {
      tau = tauBase * tauScale;
      count = select(pxPerRad / tau);
      const asked = count * PATCH_TRIANGLES;
      if ((asked > budget || count >= maxTiles) && pass < 11) tauScale *= Math.max(1.05, Math.min(1.5, Math.sqrt(asked / Math.min(budget, maxTiles * PATCH_TRIANGLES))));
      else {
        if (asked < budget * 0.7 && tauScale > 1) tauScale = Math.max(1, tauScale / 1.05);
        break;
      }
    }
    uLodK.value = pxPerRad / tau;
    // (the slide's distance is to the camera, its height taken over the lake's ice)
    uCam.value.copy(camP);
    (tileAttr.array as Float32Array).set(sel.subarray(0, count * 4));
    tileAttr.needsUpdate = true;
    geo.instanceCount = count;
    stats = { tiles: count, triangles: count * PATCH_TRIANGLES, tau, ms: performance.now() - t0 };
  };

  return {
    mesh,
    stats: () => stats,
    dispose() {
      geo.dispose();
    },
  };
}
