// The plants' shade laid on the ground as the engine draws it (round seven, r7-shade). Jack, October 12, saw the plants' shadows hovering as flat boards, seemingly everywhere. Each plant's shade was one flat square on the tangent plane at its foot, wide enough to hold its whole
// shadow at a low sun (four times the plant's height at the cape's 12 degrees). Where the ground fell away from that
// plane (a crest, the road's cut, a cliff's brink) the square stood in the air and multiplied whatever lay behind it:
// the sky (pale blue boards) or the road below (dark sheets). Where the ground rose above it (a hollow) it was buried.
// Now, where an island passes the engine's ground (`ground: ctx`):
//  - the shade is a strip along the sun's bearing, from just behind the foot to the end of the shadow, the crown's
//    footprint wide (a tenth of the old square's area at the cape's sun), cut into a grid whose vertices take the
//    ground's height in the vertex stage (ctx.groundHeight: the patches' surface with its detail windows, so the GPU
//    and heightAt agree);
//  - a fragment that still stands more than a few centimetres above that ground (between vertices at a sharp crest,
//    or over a surface the ground does not know) fades out (groundKeep);
//  - a plant whose foot stands off the engine's ground (Australia's bank, on the cliff's own mesh) keeps the old
//    plane, as before (offGround, one flag a plant).
// Used by the kit's shrubs (materials.ts shadeMaterial) and trees (trees/materials.ts shadeMaterial). Without
// `ground` they draw the old square as before.
// Measured (r7-shade, headless at device pixels, both backends): sky pixels darkened over 8 levels by the shade at
// Sand to sea's proof pose 10,301 -> 16, at his screenshot 2's road 4,460 -> 56; the shade's own GPU time (hidden vs
// shown, WebGPU timestamps, tier 0) at Sand to sea's start view 0.94 -> 0.74 ms, at the road 2.82 -> 1.08, low toward
// the sun 2.84 -> 1.01, at Australia's start view 0.53 -> 0.62 (its 40,000 far shades now read the ground).
// Not here: Sand to sea's asphalt stands 6 to 35 cm over the heights the GPU reads (road.ts lays its own grade), so
// the shade under it is hidden by the road, and the fade removes what would stand over it: no plant lays shade on the
// road. A ground function that knew the road (or the road reading the shade) would put it there.
//
// ADOPTING IT in a copy of the kit's shade (Wyoming's sage and trees), in its shadeMaterial:
//   - position: build the grid's offset with sunStrip(U.sun, positionGeometry.x, positionGeometry.z, side, side, reach + side)
//     (shrubs) or keep the trees' own (along, cross1), then y = laid(ground, xz, oldY, flag, lift);
//   - colour: m.colorNode = mix(vec3(1), k, groundKeep(ground, vec3(x, y, z).toVarying(..), lift, flag));
//   - geometry: shadeGrid(SHRUB_GRID) / shadeGrid(TREE_GRID) in place of the square or the four-station strip, the
//     batch's index count from it (gridIndices); shrubs small on screen (under FINE_PX) in a second batch of
//     shadeGrid(COARSE_GRID), as the far level's (kit/plants/index.ts, the shade's two batches).
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { float, length, max, min, mix, normalize, select, smoothstep, vec2 } from 'three/tsl';
import { floorShedOn } from '../../governor';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The engine's ground as the kit reads it: an IslandContext fits (ground: ctx). In the plants' object frame,
 *  which must be the ground's (x east, y up, z south; every island mounts the kit so). */
/** The island's governor as the kit reads it (ctx.governor fits): THE FLOOR, governor.ts. */
export interface FloorSource {
  readonly floor: boolean;
  onFloor(fn: (on: boolean) => void): () => void;
}
export interface GroundSource {
  /** the island's governor (ctx.governor): the plant kit and the trees shed at its floor (floorOf, below) */
  governor?: FloorSource | null;
  /** the island's address (ctx.query), for ?floorshed= (governor.ts floorShedOn) */
  query?: URLSearchParams;
  /** world y at a world (x, z), in TSL (ctx.groundHeight); null: the old plane */
  groundHeight: ((xz: N) => N) | null;
  /** the same ground on the CPU (ctx.heightAt) */
  heightAt: (x: number, z: number) => number;
  /** the heights file alone, whatever detail windows are loaded (ctx.heightfield.baseHeightAt): a plant placed on the
   *  file's heights stands 0.3 to 1.5 m off heightAt once a finer window loads (Sand to sea's maquis under the cape's
   *  0.5 m window), and is still on the engine's ground */
  heightfield?: { baseHeightAt: (x: number, z: number) => number } | null;
}

const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
const labGrid = (name: string, dflt: Grid): Grid => {
  const v = Q?.get(name)?.split(',').map(Number);
  return v && v.length === 2 && v.every((x) => Number.isInteger(x) && x >= 1 && x <= 32) ? [v[0], v[1]] : dflt;
};
/** Lab: ?groundshade=plane draws the old square (shrubs) and four-station strip (trees) as before round seven. */
export const LAB_PLANE = Q?.get('groundshade') === 'plane';
/** Lab: ?shadekeep=0 leaves out the fade over the ground (the grid alone). */
const LAB_NOKEEP = Q?.get('shadekeep') === '0';
/** Lab (round nine, r9-cliff): ?groundshade=off draws no plant shade at all (the ablation of the cliff's grey). */
export const LAB_SHADE_OFF = Q?.get('groundshade') === 'off';
/** Lab: ?shadedrop=0 reads every shade as if the ground were level at the plant's foot (round seven's). */
const LAB_NODROP = Q?.get('shadedrop') === '0';
/** Lab: ?shadeface=0 takes level ground's share of sunlight for every shade, whichever way the ground faces. */
const LAB_NOFACE = Q?.get('shadeface') === '0';

/** A grid's cuts: [across, along]. Chosen by measurement (r7-shade): the cape's shrubs at a 0.5 m window. */
export type Grid = [number, number];
/** The shrubs' strip: two across (the footprint is 1 to 4 m wide), six along (its length 2 to 12 m at the cape's
 *  sun). Lab: ?shadegrid=<across>,<along>. */
export const SHRUB_GRID: Grid = labGrid('shadegrid', [2, 6]);
/** The strip of a shrub small on screen (its shade under FINE_PX long, and the far level's): two triangles, its four
 *  corners on the ground, held off the air between them by the fade alone. At the orbit's 28,000 cape shrubs the
 *  six-by-two grid was 0.6 M triangles of a few pixels each. Lab: ?coarseshadegrid=. */
export const COARSE_GRID: Grid = labGrid('coarseshadegrid', [1, 1]);
/** Device pixels long on screen from which a shrub's shade takes SHRUB_GRID rather than COARSE_GRID. Lab: ?shadefinepx=. */
export const FINE_PX = Number(Q?.get('shadefinepx') ?? 64);
/** The trees' strip: two across, twelve along (the cape's pines throw shadows 20 to 40 m long). Lab: ?treeshadegrid=. */
export const TREE_GRID: Grid = labGrid('treeshadegrid', [2, 12]);

/** The ground an option asks for, or null for the old plane (none passed, no heightfield, or ?groundshade=plane). */
export function groundOf(g: GroundSource | null | undefined): GroundSource | null {
  return !LAB_PLANE && g?.groundHeight ? g : null;
}
/** Metres a foot may lie off the engine's ground (CPU heightAt) and still be on it. Further, it stands on a mesh
 *  of its own, and its shade keeps the plane. */
export const OFF_GROUND = 0.3;
/** Metres over the ground (beyond the lift) at which a fragment of shade begins to fade, and is gone. */
export const KEEP: [number, number] = [0.05, 0.15];

/** 1 where a plant's foot at (x, z) (object frame) stands off the engine's ground: its shade keeps the plane. */
export function offGround(g: GroundSource | null | undefined, x: number, z: number, footY: number): number {
  if (!g?.groundHeight) return 0;
  if (Math.abs(footY - g.heightAt(x, z)) <= OFF_GROUND) return 0;
  const base = g.heightfield?.baseHeightAt(x, z);
  return base !== undefined && Math.abs(footY - base) <= OFF_GROUND ? 0 : 1;
}

/** The grid: (across + 1) x (along + 1) vertices at (u, 0, v), u from -1 to 1 across, v from 0 to 1 along. */
export function shadeGrid([across, along]: Grid): THREE.BufferGeometry {
  const p: number[] = [], ix: number[] = [];
  for (let j = 0; j <= along; j++) for (let i = 0; i <= across; i++) p.push((i / across) * 2 - 1, 0, j / along);
  const at = (i: number, j: number): number => j * (across + 1) + i;
  for (let j = 0; j < along; j++) for (let i = 0; i < across; i++) ix.push(at(i, j), at(i, j + 1), at(i + 1, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(ix), 1));
  return g;
}
/** Indices a grid draws (a batch's range), and its triangles. */
export const gridIndices = ([a, b]: Grid): number => a * b * 6;
export const gridTriangles = ([a, b]: Grid): number => a * b * 2;

/** The bearing a shadow runs along in the object's (x, z): away from the sun (east when the sun stands overhead). */
export function awayFromSun(sun: N): N {
  const level = length(sun.xz);
  return select(level.greaterThan(1e-4), normalize(sun.xz).negate(), vec2(1, 0));
}

/**
 * A strip vertex's offset from the foot, object (x, z): along the shadow's bearing from `back` behind the foot to
 * `reach` past it, `side` either side. (u, v) as shadeGrid lays them.
 */
export function sunStrip(sun: N, u: N, v: N, side: N, back: N, reach: N): N {
  const away = awayFromSun(sun);
  const along = mix(back.negate(), reach, v), across = u.mul(side);
  return vec2(away.x.mul(along).sub(away.y.mul(across)), away.y.mul(along).add(away.x.mul(across)));
}

/** A shade vertex's y at object (x, z): on the ground and `lift` over it; where `off` (1) the old plane's y. */
export function laid(g: GroundSource, xz: N, planeY: N, off: N, lift: number): N {
  return mix(g.groundHeight!(xz).add(lift), planeY, off);
}

/**
 * The fragment's share of the shade: 1 on the ground, fading out from KEEP[0] to KEEP[1] metres over it (beyond
 * the lift), so a sliver between vertices at a sharp crest, or over a surface the ground does not know, never
 * stands in the air. `p`: the fragment's object position (a varying of the vertex's). `off` (1): the old plane, kept.
 */
export function groundKeep(g: GroundSource, p: N, lift: number, off: N): N {
  if (LAB_NOKEEP) return float(1);
  const over = p.y.sub(g.groundHeight!(p.xz)).sub(lift);
  return max(float(1).sub(smoothstep(KEEP[0], KEEP[1], over)), off);
}

/**
 * THE SHADE ON A SLOPE (round eight, islands-load-r8). Jack, October 13, on Sand to sea's cliffs: pure black shadows, some with no visible caster. Laid on the
 * ground (above), a plant's shade was still read as if the ground were level at its foot: the strip drapes over a
 * brink and down the face below, and each point of it took the shade a level ground would have there, so a bush on
 * a ledge smeared its full shadow tens of metres down the cliff, and a pine at the top streaked the face with a
 * shade from no plant in sight. And it took away level ground's share of sunlight wherever it lay, also on faces the
 * sun does not reach, which the sun had already left to the sky's light: there it took most of that too (black).
 * Two corrections, both from the light's geometry:
 *  - the drop: a point of ground `drop` metres below the foot is shaded by what stands `drop` higher on the sun's
 *    ray than level ground would need (the read moves toward the sun by drop / tan(sun's height)); a few metres down
 *    a face that is out of the plant's footprint, so no shade; the shade under the crown (its sky) fades with the drop;
 *  - the face: the shade takes the sun's share of the light that the ground here gets (from its facet, the shade's
 *    own draped triangle): level ground's on the level, less as the ground turns from the sun, none on a face the sun
 *    does not reach; never more than level ground's, so no shade is darker than one on the level.
 */
/**
 * THE DROP ON A KEPT PLANE (Australia's cliff lane, wrap-up, November 21, 2026; Jack's yes to editing the kit that day).
 * A plant whose foot stands off the engine's ground keeps the old plane (offGround above), and its shade was read as if
 * that plane were level: on Australia's 60-degree bank (the bank's plants stand on the cliff's own mesh, tilted by
 * their slope probes) every shade ran its full level-ground length down the face, the dark squares and streaks under
 * the brow at his spot (the cliff lane's PROXY-REVIEW.md fault 4). The plane is the ground there, so it is read as the
 * engine's ground is: its drop under the foot moves the read toward the sun (dropBelow), and the shade fades where the
 * plane lies far under or over the foot (planeKeep: underKeep, which the engine's ground applies to the shade under the
 * crown, here to the whole shade). Read with the drop alone, a plane carried past the cliff's brink into the air kept
 * its shade's tail there: a dark wedge over the wall's top and a fan over the sea at his spot. On a level plane the drop
 * is 0 and nothing changes; a plant on the engine's ground is as before. Lab: ?shadeplanedrop=0 as before.
 */
const LAB_NOPLANEDROP = Q?.get('shadeplanedrop') === '0';
/** Metres the ground (or the kept plane) at a shade vertex lies below the plant's foot (above: negative). */
export function dropBelow(footY: N, groundY: N, off: N): N {
  if (LAB_NODROP) return float(0);
  return LAB_NOPLANEDROP ? footY.sub(groundY).mul(float(1).sub(off)) : footY.sub(groundY);
}
/** How much of a shade holds on a kept plane (`off` 1) `drop` metres off a plant `tall` metres high; 1 off it. */
export function planeKeep(drop: N, tall: N, off: N): N {
  if (LAB_NOPLANEDROP || LAB_NODROP) return float(1);
  return mix(float(1), underKeep(drop, tall), off);
}
/** How much of the shade under a crown (its sky) holds `drop` metres below or above a plant `tall` metres high. */
export function underKeep(drop: N, tall: N): N {
  return float(1).sub(smoothstep(tall.mul(0.5).add(0.2), tall.mul(1.5).add(0.5), drop.abs()));
}
/**
 * The sun's share of the light on the ground at fragment `p` (object frame, a varying), per channel: `share` (level
 * ground's) on the level, falling to 0 as the facet turns from the sun (`sun`: the unit vector to it, object frame).
 * Level ground gets D sin(e) of the sun to A of the sky (share = D sin e / (D sin e + A)); a facet turned to n gets
 * D max(n.sun, 0): so share' = R x / (R x + 1), R = share / (1 - share), x = max(n.sun, 0) / sin e, taken no higher
 * than share.
 */
export function sunShareHere(sun: N, share: N, p: N): N {
  if (LAB_NOFACE) return share;
  const T = TSL as N;
  const n0 = T.cross(T.dFdx(p), T.dFdy(p));
  // the ground's upper side: the strip is laid on a heightfield (its vertices at the ground's height), so its true
  // normal never points down; the screen's winding only flips the cross product's sign (round nine, in place of a
  // turn toward the eye: a matrix product a fragment)
  const n = normalize(n0.mul(select(n0.y.greaterThanEqual(0), float(1), float(-1))));
  const x = max(T.dot(n, sun), 0).div(max(sun.y, 0.05));
  const s = min(share, 0.98);
  const r = s.div(float(1).sub(s)).mul(x);
  return min(share, r.div(r.add(1)));
}

/**
 * THE FLOOR (governor.ts; engine-r7 part B). While the island's governor is at its floor, a plant kit (createPlants,
 * createTrees) draws within FLOOR_KIT.budget of its triangle budget and takes every plant at FLOOR_KIT.detail of its
 * size on screen: the near level keeps fewer blades and the far cards take over nearer, the bush under the eye kept
 * whole (lod.ts). The kit hears it through the engine's ground when that is the island's context (`ground: ctx`, as
 * every island mounts the kit); ?floorshed= without `kit` leaves it out. Nothing is built for it: the near level's
 * draws are all made at the reveal (forCompile), and the far cards are static.
 */
export const FLOOR_KIT = { budget: 0.5, detail: 0.7 };
export function floorOf(ground: GroundSource | null | undefined): { readonly on: boolean; stop(): void } {
  const g = ground?.governor;
  if (!g || typeof g.onFloor !== 'function' || !floorShedOn(ground?.query ?? Q, 'kit')) return { on: false, stop: () => {} };
  const st = { on: g.floor, stop: () => {} };
  st.stop = g.onFloor((on) => (st.on = on));
  return st;
}
