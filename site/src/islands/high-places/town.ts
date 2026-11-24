// The town: every building's walls and roof as the pipeline fits them to the laser survey
// (pipeline/island_high_places_town.py: OSM footprints, each roof's ridge, eave and kind fitted to the 1 m surface
// model). The file is in the island's map (x east, y north, z up from the lake); here it is turned into the cut's
// slab and each house is given a wall and a roof colour from the palette of the stack photograph's lakefront.
import * as THREE from 'three/webgpu';
import { BASE, type Cut } from './cut';
import type { Env } from './light';
import { eaveTops, townMaterial } from './town-material';

interface Block { name: string; type: 'f32' | 'u16' | 'u8' | 'u32'; items: number; offset: number; count: number }
interface TownDoc {
  layout: { blocks: Block[] };
  buildings: { i: number; osm: number; centroid: [number, number]; first_index: number; index_count: number; seed: number; building?: string; area?: number; eave?: number; ground?: number }[];
}

// his lakefront: rendered walls in white, cream, ochre, rose and a pale green; slate, grey shingle, a few red tiles
const WALLS = [0xe9e4da, 0xe2dccf, 0xdcd6c6, 0xe6d6a6, 0xe3c98a, 0xd8b56a, 0xdcb7a2, 0xd3a48c, 0xb9c7a4, 0xcfc9bd, 0xc7b79a, 0xe0ddd2, 0xd9c7a1, 0xbfc9cb];
const ROOFS = [0x55524e, 0x4a4744, 0x3f4244, 0x5b5348, 0x6a5c4c, 0x4c4f50, 0x7a4b3d, 0x5d5a55, 0x675f54];
const TIMBER = [0x5b4634, 0x4a3a2c, 0x6b5440, 0x3f3229];

// THE TOWERS ON A BANK (his H2, November 7 afternoon: "a house still buried in the mountain"): a small house the survey
// showed no roof for, drawn over a cliff's foot, stood as a tower to over its uphill ground (the Hallstatt Nord bus
// shelter 11 m, four storeys); the seat's bake (pipeline/island_high_places_seat.py) writes the metres it comes down to
// the height its footprint carries over its lowest ground (seats.json `lowered`), and cuts its bank back to its floor.
// Its roof and its walls' tops come down by that; `?tallhuts=old` as before.
const TALLHUTS_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('tallhuts') === 'old';

/** the seat's file for this cut's inlay (its floors, feet and lowered towers), or null where the inlay is not seated */
function seatsOf(cut: Cut) {
  return cut.inlay && (cut.inlay.heights === 'heights.bin' || cut.inlay.heights === 'heights-seated.bin') && cut.inlay.layers.includes('seats.json')
    ? fetch(`${cut.inlay.dir}/seats.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null) as Promise<{ floors?: Record<string, number>; feet?: Record<string, number>; lowered?: Record<string, number> } | null>
    : Promise.resolve(null);
}

/** THE TOWERS ON A BANK for a builder that reads buildings.bin itself (lakefront.ts): each lowered house's roof and
 *  walls' tops brought down in the file's own positions (everything over its walls' foot), in place */
export async function lowerTowers(cut: Cut, P: Float32Array, I: Uint32Array, buildings: { osm: number; first_index: number; index_count: number; eave?: number; ridge?: number }[]): Promise<void> {
  if (TALLHUTS_OLD) return;
  const low = (await seatsOf(cut))?.lowered;
  if (!low) return;
  for (const b of buildings) {
    const drop = low[String(b.osm)];
    if (!drop) continue;
    const vs = new Set<number>();
    for (let k = 0; k < b.index_count; k++) vs.add(I[b.first_index + k]);
    let zmin = Infinity;
    for (const v of vs) zmin = Math.min(zmin, P[v * 3 + 2]);
    for (const v of vs) if (P[v * 3 + 2] > zmin + 0.2) P[v * 3 + 2] -= drop;
    if (b.eave !== undefined) b.eave -= drop;
    if (b.ridge !== undefined) b.ridge -= drop;
  }
}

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
  // the collision check's split of this one mesh into its houses (tools/page-checks/collide.mjs: geometry.userData.pieces,
  // vertex ranges of this non-indexed geometry; floor the house's lowest storey, metres world y)
  const pieces: { id: string; name: string; start: number; count: number; floor: number }[] = [];
  // THE BANKS (cut.ts): a house's storeys are counted from its floor, the ground along its walls where it is lowest
  // (their lowest fifth), not from its wall's foot under the one lowest point (a corner over a lane below, the lake's
  // edge): on a slope the windows were counted from a metre or more under the ground along the rest of the downhill
  // wall. The wall's foot stays where it is, so it still reaches the lowest ground; nothing changes on level ground.
  // THE SEATS (November 7, his E1: "the houses are like sunk into the ground"): inside the town's inlay the ground round
  // each house is seated on its floor by the bake (pipeline/island_high_places_seat.py), which writes the floor it used
  // (seats.json); the storeys are counted from that floor. (Not under `?seat=0`, where the ground is as the streets left
  // it, nor in an inlay without the file: the floor is read off the drawn ground as before.)
  // (`feet`: THE STREETS BUILT, street-mesh.ts: where the paving runs to a house's wall below the wall's foot, the wall
  // goes down to it; only with the streets' mesh drawn)
  const seatDoc = await seatsOf(cut);
  const seats = seatDoc?.floors ?? null;
  const feet = cut.inlay?.streets ? seatDoc?.feet ?? null : null;
  const lowered = TALLHUTS_OLD ? null : seatDoc?.lowered ?? null;
  const floorAt = cut.inlay?.surface ? (bi: number, first: number, count: number, osm: number) => {
    let zmin = Infinity;
    for (let k = 0; k < count; k++) zmin = Math.min(zmin, P[I[first + k] * 3 + 2]);
    const seated = seats?.[String(osm)];
    if (seated !== undefined) return Math.min(4, Math.max(0, seated - (zmin + 0.5)));
    const gs: number[] = [];
    for (let t = 0; t < count; t += 3) {
      const vs = [I[first + t], I[first + t + 1], I[first + t + 2]];
      if (![0, 1, 4].includes(PT[vs[0]])) continue;
      const low = vs.filter((v) => Math.abs(P[v * 3 + 2] - zmin) < 0.02);
      if (low.length !== 2) continue;
      const [a, q] = low;
      const ne = N[a * 3], nn = N[a * 3 + 1];
      for (let s = 0.1; s < 1; s += 0.2) {
        const e = P[a * 3] + (P[q * 3] - P[a * 3]) * s + ne * 0.3, n = P[a * 3 + 1] + (P[q * 3 + 1] - P[a * 3 + 1]) * s + nn * 0.3;
        const [x, z] = cut.fromMap(e, n);
        gs.push(cut.drawnAt(x, z));
      }
    }
    if (gs.length < 4) return 0;
    gs.sort((x, y) => x - y);
    // (the wall's foot is WALL_SINK, 0.5 m, under the lowest ground)
    return Math.min(4, Math.max(0, gs[Math.floor(gs.length * 0.2)] - (zmin + 0.5)));
  } : null;
  for (const b of doc.buildings) {
    if (!inside[b.i]) continue;
    const lift = floorAt ? floorAt(b.i, b.first_index, b.index_count, b.osm) : 0;
    let zmin = Infinity;
    for (let k = 0; k < b.index_count; k++) zmin = Math.min(zmin, P[I[b.first_index + k] * 3 + 2]);
    // (THE SEATS: every wing's walls reach down to 0.5 m under the seated floor, as the lowest wing's do; a wing standing
    // higher up the slope had its foot over the apron cut to the floor. A wall's bottom corner is the lowest of the
    // wall vertices at its place with a higher one over it; it goes down, its texture's v with it)
    const seatedAt = seats?.[String(b.osm)];
    const footTo = seatedAt !== undefined ? Math.min(seatedAt - 0.5, feet?.[String(b.osm)] ?? Infinity) : -Infinity;
    const lowAt = new Map<string, [number, number]>();
    if (seatedAt !== undefined) {
      for (let k = 0; k < b.index_count; k++) {
        const v = I[b.first_index + k];
        if (![0, 1, 4].includes(PT[v])) continue;
        const key = `${P[v * 3].toFixed(2)},${P[v * 3 + 1].toFixed(2)}`;
        const m = lowAt.get(key), z = P[v * 3 + 2];
        lowAt.set(key, m ? [Math.min(m[0], z), Math.max(m[1], z)] : [z, z]);
      }
    }
    const sink = (v: number) => {
      if (seatedAt === undefined || ![0, 1, 4].includes(PT[v])) return 0;
      const z = P[v * 3 + 2];
      if (z <= footTo) return 0;
      const m = lowAt.get(`${P[v * 3].toFixed(2)},${P[v * 3 + 1].toFixed(2)}`);
      return m && z <= m[0] + 0.01 && m[1] - m[0] > 0.5 ? z - footTo : 0;
    };
    pieces.push({ id: `osm${b.osm}`, name: `${name} ${b.i}: osm ${b.osm}${b.building && b.building !== 'yes' ? ' ' + b.building : ''}`, start: o, count: b.index_count, floor: zmin + 0.5 + lift });
    const wall = new THREE.Color(WALLS[Math.floor(rnd(b.seed, 1) * WALLS.length)]);
    const roof = new THREE.Color(ROOFS[Math.floor(rnd(b.seed, 2) * ROOFS.length)]);
    const wood = new THREE.Color(TIMBER[Math.floor(rnd(b.seed, 3) * TIMBER.length)]);
    const shade = 0.9 + 0.16 * rnd(b.seed, 4);
    // most gables here are boarded; some are rendered like the wall under them
    const boarded = rnd(b.seed, 5) < 0.7;
    const bare = !!opts.bare?.(b.osm);
    // (THE BANKS: a small low building with no tag to say it is a house, under 20 m2 and its eave under 4 m over its
    // lowest ground, is a timber hut, not a house with windows: on a slope one read as a house sunk to its sills, half
    // its gable in the grass)
    const drop = lowered?.[String(b.osm)] ?? 0;
    const hut = !!floorAt && (!b.building || b.building === 'yes') && (b.area ?? 99) < 20 && (b.eave ?? 99) - drop - (b.ground ?? 0) < 4;
    // of the houses, about a third are boarded above the ground floor and a third carry galleries
    const big = b.index_count > 60;
    const h0 = !bare && big && rnd(b.seed, 6) < 0.34 ? 1 : 0, h1 = !bare && big && rnd(b.seed, 7) < 0.38 ? 1 : 0, h2 = rnd(b.seed, 8);
    for (let k = 0; k < b.index_count; k++, o++) {
      const v = I[b.first_index + k];
      // (THE TOWERS ON A BANK: everything over the walls' foot comes down; a wall's texture with it)
      const dl = drop && P[v * 3 + 2] > zmin + 0.2 ? drop : 0;
      const dz = sink(v) + dl;
      const px = P[v * 3], py = P[v * 3 + 1], pz = P[v * 3 + 2] - dz;
      pos[o * 3] = ox + px * e[0] + py * n[0];
      pos[o * 3 + 1] = pz;
      pos[o * 3 + 2] = oz + px * e[1] + py * n[1];
      nor[o * 3] = N[v * 3] * e[0] + N[v * 3 + 1] * n[0];
      nor[o * 3 + 1] = N[v * 3 + 2];
      nor[o * 3 + 2] = N[v * 3] * e[1] + N[v * 3 + 1] * n[1];
      uv[o * 2] = UV[v * 2];
      uv[o * 2 + 1] = UV[v * 2 + 1] - (PT[v] === 0 || PT[v] === 1 || PT[v] === 4 ? lift + dl : 0) - (dz - dl);
      let p = PT[v];
      if (p === 1 && !boarded) p = 6;
      if (p === 0 && bare) p = 6; // its windows are built (lakefront.ts), not painted
      if (hut && (p === 0 || p === 1 || p === 6)) p = 4;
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
  // THE EAVES (town-material.ts eaveTops): the eave or verge over each wall
  const eave = new Float32Array(count * 4);
  const eaved = eaveTops(pos, nor, part, 0, count, eave);
  if (eaved) g.setAttribute('eave', new THREE.BufferAttribute(eave, 4));
  g.computeBoundingSphere();
  g.userData.pieces = pieces;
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
  const inl = cut.inlay;
  const mat = townMaterial(env, THREE.FrontSide, inl?.surface ? { tex: inl.surface, x0: inl.rect[0], z0: inl.rect[1], W: inl.W, D: inl.D } : null);
  const group = new THREE.Group();
  group.name = 'town';
  // the 1 m window holds every building of the town and bowl cuts; the simpler far set is the whole lake's
  for (const name of cut.name === 'lake' ? ['buildings', 'buildings-far'] : ['buildings']) {
    const g = await load(name, cut, o).catch(() => null);
    if (g) group.add(new THREE.Mesh(g, mat));
  }
  return group.children.length ? { object: group } : null;
}
