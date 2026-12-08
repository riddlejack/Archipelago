// The Holy Cities island's trees and planted things on the plant kit (October 29, 2026; the species in
// plant-species.ts, the stands where trees.ts had them: square-dress.ts addSquareTrees). Grown at load in the kit's
// workers as twigs, leaves and wood; each stand takes the library tree of its species nearest in height and crown.
// The kit's frame is the island's world as it stands: its "east" is world x and its "north" world -z (as the cape's
// pines), so the sun and the wind are handed over in that frame. ?trees=old keeps trees.ts's card crowns.
//
// CLEAR OF THE WALLS (Jack, October 29: a tree beside the buildings clipped into them, at
// holy-cities 150.29,29.18,214.96 h100.9 p-25.2). The map's tree points stand outside every mapped building, but a
// crown is metres wide: ten of the seventy-five reached into a wall higher than their crown's foot (the planes along
// the Passetto, a pine and a plane by the Campo Santo's college, a plane by the south palace). Each such tree is
// moved off the wall by up to 2.5 m (the map's points are good to a metre or two), then its crown drawn narrower to
// clear it by 0.4 m (the kit takes a crown down to 0.75 of its own), and a pine leans its crown away from it.
import * as THREE from 'three/webgpu';
import { float, positionWorld, uniform } from 'three/tsl';
import { createTrees, type Placement, type Trees } from '../kit/plants/trees';
import type { TreeSpecies } from '../kit/plants/trees';
import { sceneSize } from '../renderer';
import { bearingToWorld } from '../sun';
import type { IslandContext, TslNode } from '../types';
import { MAP_MASSES } from './context-map';
import { AXIS_BEARING, SLAB } from './frame';
import { groundY } from './levels';
import { BOX_BALL, HOLM_OAK, OLIVE, OLIVE_BUSH, OLIVE_HEAP, PLANE, STONE_PINE, YOUNG_OLIVE, romeTreeLibrary } from './plant-species';
import type { Kind, Stand } from './trees';
import { windAt } from '../../pages/photography/holy-cities/_palms-wind';

const Z0 = -(SLAB.a0 + SLAB.a1) / 2;
const X0 = (SLAB.s0 + SLAB.s1) / 2;
const UP_BEARING = (AXIS_BEARING + 180) % 360;
const drawn = new THREE.Vector2();

/** Each kind of stand as a kit species. */
const SPECIES: Record<Kind, TreeSpecies> = { pine: STONE_PINE, plane: PLANE, oak: HOLM_OAK, olive: OLIVE, sapling: YOUNG_OLIVE, shrub: BOX_BALL, heap: OLIVE_HEAP, bush: OLIVE_BUSH };
/** a clipped ball's pot (square-dress.ts potMesh): the ball stands on its rim, 0.45 m up */
export const POT_RIM = 0.45;
/** THE DETAIL RUNGS (governor.ts): the trees chosen as if the picture were [0] times as tall, within [1] times their
 *  triangle budget (the cape's pines' rungs) */
const RUNGS: [number, number][] = [[1, 1], [1.5, 1.5], [2, 2.5]];
/** THE DETAIL RUNGS: the width of the cards of a tree drawn at its full count (kit uniforms.leafArea), by rung. The cost
 *  of a crown near the eye is its leaves' fill (the bench: about 7 ms at the planes' view, half of it gone with the
 *  cards' back faces culled): at rung 0 a crown within a hundred metres or so carries 0.45 of its leaves, at 1 0.75, at
 *  2 all of them; a far tree, thinned past six times its blades' size, keeps its cover at every rung */
const LEAF_AREA = [0.45, 0.75, 1];
/** the kit's triangle budget at rung 0 (foliage, wood and shade together) */
const BUDGET = 700_000;
/** metres toward the sun at which a tree reads the island's shadow map (THE SHADOW'S LOOKUP, below) */
const SHADOW_LIFT = 8;
/** the sky's light on a tree, against the fill's colours (THE SKY'S SHARE, below; set against the renders) */
const SKY_SHARE = Number(new URLSearchParams(typeof location === 'undefined' ? '' : location.search).get('treesky') ?? 0.55);

/** a crown's farthest twigs over its radius about its middle (CLEAR OF THE WALLS) */
const OUTER = 1.3;
/** the crown's radius a stand of a species is grown to, metres (the middle of its sizes) */
const reachOf = (S: TreeSpecies, h: number) => h * (S.sizes.reach[0] + S.sizes.reach[1]) / 2 + S.sizes.reachPlus;
const segDist = (px: number, py: number, ax: number, ay: number, bx: number, by: number): [number, number, number] => {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  const qx = ax + t * dx, qy = ay + t * dy;
  return [Math.hypot(px - qx, py - qy), qx, qy];
};
const inside = (a: number, s: number, v: readonly number[], ring: readonly number[]): boolean => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ai = v[ring[i] * 2], si = v[ring[i] * 2 + 1], aj = v[ring[j] * 2], sj = v[ring[j] * 2 + 1];
    if (si > s !== sj > s && a < ((aj - ai) * (s - si)) / (sj - si) + ai) c = !c;
  }
  return c;
};

/** The nearest wall to (a, s) of a mapped building taller than `over` metres: its distance, and the unit vector from
 *  the wall to the point (along, south); Infinity where the point is inside one. */
function nearestWall(a: number, s: number, over: number): { d: number; na: number; ns: number } {
  let best = { d: Infinity, na: 0, ns: 0 };
  for (const m of MAP_MASSES) {
    if (m.h <= over) continue;
    for (const ring of m.rings) {
      if (inside(a, s, m.v, ring)) return { d: -1, na: 0, ns: 0 };
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i] * 2, q = ring[(i + 1) % ring.length] * 2;
        const [d, qa, qs] = segDist(a, s, m.v[p], m.v[p + 1], m.v[q], m.v[q + 1]);
        if (d < best.d) best = { d, na: (a - qa) / (d || 1), ns: (s - qs) / (d || 1) };
      }
    }
  }
  return best;
}

export interface Clearance { moved: number; narrowed: number; leaned: number; worst: number }

/** A stand as a placement, kept clear of the walls (the head: CLEAR OF THE WALLS). */
function placementOf(st: Stand, clear: Clearance): Placement {
  const S = SPECIES[st.kind];
  let a = st.z - Z0, s = X0 - st.x, y = st.y, h = st.h, up = y;
  const p: Placement = { east: st.x, north: -st.z, species: S.name, height: h, up, yawDeg: (st.yaw * 180) / Math.PI };
  if (st.kind === 'shrub') { p.up = y + POT_RIM; p.height = h * 0.95; return p; }
  // (the stems of one bush one green: the kit tints each tree it places, by its colour against its kind's mean)
  if (st.kind === 'bush') p.colour = [88, 101, 84];
  if (st.kind !== 'pine' && st.kind !== 'plane' && st.kind !== 'oak') return p;
  // (the kit stretches a crown to a radius about its middle, sqrt(2) times its leaves' spread; its farthest twigs reach
  // about OUTER times that: the clearance is reckoned on the farthest)
  const R = reachOf(S, h) * OUTER, foot = h * (S.sizes.base[0] + S.sizes.base[1]) / 2, margin = 0.4;
  let w = nearestWall(a, s, foot);
  if (w.d < 0 || w.d >= R + margin) return p;
  // off the wall by up to 2.5 m, where that is not into another
  const step = Math.min(2.5, R + margin - w.d);
  const a2 = a + w.na * step, s2 = s + w.ns * step, w2 = nearestWall(a2, s2, foot);
  if (w2.d > w.d) {
    a = a2; s = s2; w = w2; clear.moved++;
    p.east = X0 - s; p.north = -(a + Z0); p.up = groundY(a, s);
  }
  if (w.d < R + margin) {
    p.radius = Math.max(R * 0.75, w.d - margin) / OUTER;
    clear.narrowed++;
    if (st.kind === 'pine') {
      // the crown leans away from the wall, as far as it still reaches into it (east = world x = -s, north = -a)
      const lean = Math.min(h * 0.2, R * 0.75 + margin - w.d);
      if (lean > 0.05) { p.lean = [-w.ns * lean, -w.na * lean]; p.yawDeg = undefined; clear.leaned++; }
    }
    clear.worst = Math.max(clear.worst, R * 0.75 + margin - w.d);
  }
  return p;
}

export interface RomeTreesInfo {
  stands: Record<string, number>;
  clearance: Clearance;
  stats: () => ReturnType<Trees['stats']>;
  /** every tree's draws (chosen for the island's camera: the screens' broadcast hides it for its own, broadcast.ts) */
  object: THREE.Object3D;
}

/** Every stand on the plant kit: the trees grown, set down, swayed in the hour's wind, held for the reveal. */
export function addRomeTrees(ctx: IslandContext, stands: Stand[], utc = '2025-04-13T08:15:00Z'): RomeTreesInfo {
  const clearance: Clearance = { moved: 0, narrowed: 0, leaned: 0, worst: 0 };
  const counts: Record<string, number> = {};
  const place = stands.map((st) => { counts[st.kind] = (counts[st.kind] ?? 0) + 1; return placementOf(st, clearance); });
  const sd = ctx.sunDirection;
  // the hour's wind (the fronds' record, _palms-wind.ts), toward world (dx, dz): from atan2(-dx, dz) in the kit's frame
  const blow = windAt(utc), [dx, , dz] = bearingToWorld(blow.from + 180, 0, UP_BEARING);
  const q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
  const trees: Trees = createTrees({
    library: romeTreeLibrary(),
    heightAt: (east, north) => groundY(-north - Z0, X0 - east),
    density: () => 0,
    wind: { speed: blow.speed, fromDeg: (((Math.atan2(-dx, dz) * 180) / Math.PI) + 360) % 360 },
    sun: [sd.x, -sd.z, sd.y],
    place,
    bounds: [Math.min(...place.map((p) => p.east)), Math.min(...place.map((p) => p.north)), Math.max(...place.map((p) => p.east)), Math.max(...place.map((p) => p.north))],
    // (MAX DETAIL, detail.ts: within 40M, every tree chosen as if the picture were 3x as tall, below)
    triangles: Number(q.get('treeTris') ?? (ctx.detailMax ? 40_000_000 : BUDGET)),
    // (the island's sun casts every shadow into its map, drawn once for the still world: the trees' go in it too, as
    // trees.ts's did, and not the kit's own shade on the ground, which would darken them twice)
    // (?treeshadow=0 the lab's: no map at all, the kit's own shade on the ground instead, as on the other islands)
    shadowMap: q.get('treeshadow') !== '0',
    groundShade: q.get('treeshadow') === '0',
  });
  ctx.onDispose(ctx.pending(() => trees.stats().pending));
  if (ctx.detailMax) {
    trees.debug.detail = 3;
    ctx.lifted('holy cities trees: chosen as if the picture were 3x as tall, within 40M triangles (was 1x, within 700k)');
  } else {
    // THE DETAIL RUNGS (governor.ts): as if the picture were 1.5x as tall at rung 1, within 1.05M triangles, and 2x at
    // 2, within 1.75M, taken up by the next frame's selection
    const rung = (level: number): void => {
      trees.debug.detail = RUNGS[level]?.[0] ?? 1;
      trees.budget.triangles = Math.round(BUDGET * (RUNGS[level]?.[1] ?? 1));
      trees.uniforms.leafArea.value = Number(q.get('leafarea') ?? LEAF_AREA[level] ?? 1);
    };
    rung(ctx.governor.detail);
    ctx.onDispose(ctx.governor.onDetail(rung));
  }
  // the light on the trees' ground shade: the key's share of key and fill, at most a half (as the bend's and the cape's)
  const sun = new THREE.Vector3().copy(sd);
  const share = () => {
    const key = ctx.sun.color.clone().multiplyScalar(ctx.sun.intensity * Math.max(0.05, sun.y));
    const fill = ctx.fill.color.clone().multiplyScalar(ctx.fill.intensity);
    const s = (k: 'r' | 'g' | 'b'): number => Math.min(0.5, key[k] / Math.max(1e-6, key[k] + fill[k]));
    trees.uniforms.sunShare.value.set(s('r'), s('g'), s('b'));
  };
  share();
  trees.uniforms.underCrown.value = 0.78;
  trees.object.name = 'holy cities trees (kit)';
  ctx.world.add(trees.object);
  ctx.onDispose(() => trees.dispose());
  ctx.hold(trees.ready.then(async () => {
    // THE SHADOW'S LOOKUP: the kit shades a crown from within (each blade by how deep it sits, the wood by its sky),
    // so the island's map would darken it twice, and its own thin cards and limbs fleck it with acne: the trunks went
    // black under their crowns. Each tree's map is read SHADOW_LIFT metres toward the sun from the point, past its
    // own crown, so a colonnade's or a palace's shadow still falls on it and its own does not.
    const lift = uniform(SHADOW_LIFT), toSun = uniform(sd);
    // the sky over the square as the fill's colours carry it (its intensity is 0: the stone's sky is the map's)
    const skyLight = uniform(new THREE.Color().copy(ctx.fill.color).lerp(ctx.fill.groundColor, 0.3).multiplyScalar(SKY_SHARE));
    const seen = new Set<THREE.Material>();
    trees.object.traverse((o) => {
      const mat = (o as THREE.Mesh).material as (THREE.Material & { receivedShadowPositionNode?: unknown }) | undefined;
      if (!(o as THREE.Mesh).isMesh || !mat || seen.has(mat)) return;
      seen.add(mat);
      mat.receivedShadowPositionNode = positionWorld.add(toSun.mul(lift));
      // THE SKY'S SHARE: the square's stone takes its sky from the environment map (def.ts, the palm hour's), which
      // the kit's Lambert materials do not read, and the island's fill is off; so wood turned from the sun was black
      // and the leaves took the sun alone. Each takes the sky as its own light here: its colour, by the kit's own
      // reckoning of how much sky reaches it (aoNode: a blade's depth in its crown, a limb's sky), times the sky.
      const lam = mat as THREE.MeshLambertNodeMaterial;
      // (the node materials' emissive slot, as the kit's own sprays set it: materials.ts sprayMaterial)
      if (SKY_SHARE > 0 && lam.isMeshLambertNodeMaterial && lam.colorNode) (lam as unknown as { emissiveNode: unknown }).emissiveNode = lam.colorNode.mul((lam.aoNode ?? float(1)) as TslNode).mul(skyLight);
      mat.needsUpdate = true;
    });
    // THE DRAW ORDER (the Rome façade lane, November 24, 2026: the cost). The kit puts its foliage and wood down before
    // anything opaque (trees/index.ts DRAW ORDER, -12): cut out by alpha to coverage, a tree's pixel is shaded before
    // its depth is known, so drawn first it spares what stands behind it. Here the trees mostly stand behind and among
    // opaque things (the sagrato's olive heaps and bays behind the crowd, the barriers and the stands, the olives by the
    // planters, the gardens past the colonnade), and drawn first every pixel of them is shaded, the hidden ones too.
    // After everything opaque (just over ctx.order.ground, under the water's), in the kit's own order among themselves,
    // a hidden pixel of a tree fails the depth test unshaded. The picture is the same (depth decides what shows); at his
    // spot on the laptop it is about 2 ms a frame less (in-page A/B, PATCH-STONE.md's Cost). The kit's ground shade
    // (?treeshadow=0, transparent) keeps its place among the transparent things.
    trees.object.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if ((o as THREE.Mesh).isMesh && m && !m.transparent && o.renderOrder < ctx.order.ground) o.renderOrder += ctx.order.ground + 13;
    });
    ctx.rig.frameTop = ctx.frame.top;
    ctx.rig.update(0);
    ctx.camera.updateMatrixWorld();
    const px = Math.round(window.innerHeight * Math.min(window.devicePixelRatio || 1, 2));
    for (let i = 0; i < 400; i++) {
      trees.update(0, 0, ctx.camera, px);
      if (trees.stats().pending === 0) break;
      await new Promise((r) => setTimeout(r, 0));
    }
    trees.forCompile();
    // (the map was drawn before the library had grown: again, with the trees in it)
    ctx.shadows.invalidate();
  }));
  ctx.onFrame((_dt, t) => {
    if (!sun.equals(sd)) { sun.copy(sd); trees.setSun(sd.x, -sd.z, sd.y); share(); }
    trees.update(0, t, ctx.camera, sceneSize(ctx.renderer, drawn).y);
  });
  const info: RomeTreesInfo = { stands: counts, clearance, stats: () => trees.stats(), object: trees.object };
  if (typeof window !== 'undefined') (window as unknown as { __romeTrees?: unknown }).__romeTrees = { trees, info, place };
  return info;
}
