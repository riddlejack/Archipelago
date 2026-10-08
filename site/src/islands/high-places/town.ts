// The town: every building's walls and roof as the pipeline fits them to the laser survey
// (pipeline/island_high_places_town.py: OSM footprints, each roof's ridge, eave and kind fitted to the 1 m surface
// model). The file is in the island's map (x east, y north, z up from the lake); here it is turned into the cut's
// slab and each house is given a wall and a roof colour from the palette of the stack photograph's lakefront.
import * as THREE from 'three/webgpu';
import { BASE, type Cut } from './cut';
import type { Env } from './light';
import { townMaterial } from './town-material';

interface Block { name: string; type: 'f32' | 'u16' | 'u8' | 'u32'; items: number; offset: number; count: number }
interface TownDoc {
  layout: { blocks: Block[] };
  buildings: { i: number; osm: number; centroid: [number, number]; first_index: number; index_count: number; seed: number; building?: string }[];
}

// his lakefront: rendered walls in white, cream, ochre, rose and a pale green; slate, grey shingle, a few red tiles
const WALLS = [0xe9e4da, 0xe2dccf, 0xdcd6c6, 0xe6d6a6, 0xe3c98a, 0xd8b56a, 0xdcb7a2, 0xd3a48c, 0xb9c7a4, 0xcfc9bd, 0xc7b79a, 0xe0ddd2, 0xd9c7a1, 0xbfc9cb];
const ROOFS = [0x55524e, 0x4a4744, 0x3f4244, 0x5b5348, 0x6a5c4c, 0x4c4f50, 0x7a4b3d, 0x5d5a55, 0x675f54];
const TIMBER = [0x5b4634, 0x4a3a2c, 0x6b5440, 0x3f3229];

const rnd = (seed: number, k: number) => {
  let x = (seed ^ (k * 0x9e3779b9)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

async function load(name: string, cut: Cut, opts: TownOptions): Promise<THREE.BufferGeometry | null> {
  const [jr, br] = await Promise.all([fetch(`${BASE}/${name}.json`), fetch(`${BASE}/${name}.bin`)]);
  if (!jr.ok || !br.ok) return null;
  const doc = (await jr.json()) as TownDoc;
  const buf = await br.arrayBuffer();
  const block = (n: string) => doc.layout.blocks.find((b) => b.name === n)!;
  const f32 = (n: string) => new Float32Array(buf, block(n).offset, block(n).count * block(n).items);
  const P = f32('position'), N = f32('normal'), UV = f32('uv');
  const PT = new Uint8Array(buf, block('part').offset, block('part').count);
  const I = new Uint32Array(buf, block('index').offset, block('index').count);

  const inside = doc.buildings.map((b) => {
    const [x, z] = cut.fromMap(b.centroid[0], b.centroid[1]);
    return Math.abs(x) < cut.W / 2 - 6 && Math.abs(z) < cut.D / 2 - 6 && !opts.leaveOut?.(b.osm);
  });
  let count = 0;
  for (const b of doc.buildings) if (inside[b.i]) count += b.index_count;
  if (!count) return null;
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2);
  const part = new Float32Array(count), tint = new Float32Array(count * 3), habit = new Float32Array(count * 3);
  const [ox, oz] = cut.fromMap(0, 0);
  const [ex, ez] = cut.fromMap(1, 0), [nx, nz] = cut.fromMap(0, 1);
  const e = [ex - ox, ez - oz], n = [nx - ox, nz - oz];
  const c = new THREE.Color();
  let o = 0;
  for (const b of doc.buildings) {
    if (!inside[b.i]) continue;
    const wall = new THREE.Color(WALLS[Math.floor(rnd(b.seed, 1) * WALLS.length)]);
    const roof = new THREE.Color(ROOFS[Math.floor(rnd(b.seed, 2) * ROOFS.length)]);
    const wood = new THREE.Color(TIMBER[Math.floor(rnd(b.seed, 3) * TIMBER.length)]);
    const shade = 0.9 + 0.16 * rnd(b.seed, 4);
    // most gables here are boarded; some are rendered like the wall under them
    const boarded = rnd(b.seed, 5) < 0.7;
    const bare = !!opts.bare?.(b.osm);
    // of the houses, about a third are boarded above the ground floor and a third carry galleries
    const big = b.index_count > 60;
    const h0 = !bare && big && rnd(b.seed, 6) < 0.34 ? 1 : 0, h1 = !bare && big && rnd(b.seed, 7) < 0.38 ? 1 : 0, h2 = rnd(b.seed, 8);
    for (let k = 0; k < b.index_count; k++, o++) {
      const v = I[b.first_index + k];
      const px = P[v * 3], py = P[v * 3 + 1], pz = P[v * 3 + 2];
      pos[o * 3] = ox + px * e[0] + py * n[0];
      pos[o * 3 + 1] = pz;
      pos[o * 3 + 2] = oz + px * e[1] + py * n[1];
      nor[o * 3] = N[v * 3] * e[0] + N[v * 3 + 1] * n[0];
      nor[o * 3 + 1] = N[v * 3 + 2];
      nor[o * 3 + 2] = N[v * 3] * e[1] + N[v * 3 + 1] * n[1];
      uv[o * 2] = UV[v * 2];
      uv[o * 2 + 1] = UV[v * 2 + 1];
      let p = PT[v];
      if (p === 1 && !boarded) p = 6;
      if (p === 0 && bare) p = 6; // its windows are built (lakefront.ts), not painted
      part[o] = p;
      c.copy(p === 2 || p === 3 ? roof : p === 1 || p === 4 ? wood : wall).multiplyScalar(shade);
      tint[o * 3] = c.r; tint[o * 3 + 1] = c.g; tint[o * 3 + 2] = c.b;
      habit[o * 3] = h0; habit[o * 3 + 1] = h1; habit[o * 3 + 2] = h2;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('part', new THREE.BufferAttribute(part, 1));
  g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
  g.setAttribute('habit', new THREE.BufferAttribute(habit, 3));
  g.computeBoundingSphere();
  return g;
}

export interface TownOptions {
  /** buildings whose walls are left plain: their windows are modelled elsewhere */
  bare?: (osm: number) => boolean;
  /** buildings drawn elsewhere entirely */
  leaveOut?: (osm: number) => boolean;
}

export async function createTown(cut: Cut, env: Env, o: TownOptions = {}): Promise<{ object: THREE.Object3D } | null> {
  // one-sided: every fitted building is closed and wound outward, so its faces turned away (an eave's soffit
  // seen from above, a fascia's back) are never drawn to fight the face in front of them for the depth
  const mat = townMaterial(env, THREE.FrontSide);
  const group = new THREE.Group();
  group.name = 'town';
  // the 1 m window holds every building of the town and bowl cuts; the simpler far set is the whole lake's
  for (const name of cut.name === 'lake' ? ['buildings', 'buildings-far'] : ['buildings']) {
    const g = await load(name, cut, o).catch(() => null);
    if (g) group.add(new THREE.Mesh(g, mat));
  }
  return group.children.length ? { object: group } : null;
}
