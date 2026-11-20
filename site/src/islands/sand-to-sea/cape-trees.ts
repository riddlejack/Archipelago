// Sand to sea island: the cape's pines and the maquis' shrubs as objects, near the camera.
// Where they stand, how tall and how wide, and their colour from above are the real place's (cape-trees.json,
// pipeline/island_sand_to_sea_cape.py ground): the trees are the 2024 survey's crowns over 3.5 m (Aleppo pines on the
// cape); the shrubs are the maquis' clumps as the 2024 orthophoto shows them, packed as circles into its cover (the
// survey's canopy misses most of the low maquis), each as tall as the survey sees it or, where it sees nothing, 0.45 of
// its width. The ground's own surface (cape-ground.ts) carries the same maquis from the orbit; these stand on it as the
// camera comes within a few hundred metres, rising out of it over the last quarter of that reach, so nothing pops.
// They lean in the record's wind at Formentor (6 April, 19:00: from 283 degrees, 18.9 mph, gusting 25.7).
// Geometry is drawn here (no third-party model): a shrub is a lumpy dome, a pine an irregular, open umbrella of three
// to four clumps on a leaning trunk.
// ?trees=kit (round four, builder kit-trees-C): the pines are the plant kit's Aleppo pine instead (kit/plants/trees,
// the species in cape-trees/species.ts), grown at load in a worker as twigs, needle brushes and wood, and placed from
// the same crowns: where the survey has them, as tall and as wide, tinted by the crown's colour from above, leaning
// as the record says (fields 9 and 10, once the cut's bake writes them; else the species' own lean, any bearing).
// The four or five survey "trees" over 10 m with crowns of 2.25 m or less are left out (cliff edges or masts: the
// species spec). The shrubs stay as they are. ?trees=old, the default: today's pines.
// ?plants=kit (round five, s2s-plants): the kit's pines as ?trees=kit, the shrub crowns the survey measures 2.2 m or
// taller as the kit's pine scrub beside them, and the maquis as the kit's six species (cape-trees/maquis-kit.ts) in
// place of today's domes; the default from October 10 (his pick). ?plants=old: round four's shrubs and pines (?trees=kit
// still swaps the pines alone).
import * as THREE from 'three/webgpu';
import {
  attribute, cameraPosition, dFdx, dFdy, float, hash, length, max, mix, normalWorld, normalize, positionLocal, positionWorld, sin,
  smoothstep, transformNormalToView, uniform, vec3,
} from 'three/tsl';
import { createTrees, type Placement, type Trees } from '../kit/plants/trees';
import type { PlantRecord } from '../kit/plants';
import type { IslandContext } from '../types';
import { capeDaylight } from './cape-ground';
import { FLORA, MAQUIS_KIT, SCRUB_OVER, measured, mountKitMaquis, warmMaquis, type MaquisCrown } from './cape-trees/maquis-kit';
import { LEDGE_OUTLINE } from './goats-ledge';
import { ALEPPO_PINE, ALEPPO_SCRUB, capeLean } from './cape-trees/species';
import { noiseTaps } from './sand';
import { sceneSize } from '../renderer';
/** the picture's size as the scene pass draws it (a governor step shrinks it, not the canvas: renderer.ts sceneSize) */
const drawn = new THREE.Vector2();
const _q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
/** whose plants: the plant kit's ('kit', the default from October 10, his pick, the new plants over the old)
 *  or round four's ('old', `?plants=old`) */
const PLANTS: 'kit' | 'old' = _q.get('plants') === 'old' ? 'old' : 'kit';
const TREES: 'kit' | 'old' = _q.get('trees') === 'kit' || PLANTS === 'kit' ? 'kit' : 'old';
// (the maquis' library begins growing in the kit's workers as the island's code loads, beside the ground's work)
if (PLANTS === 'kit' && typeof window !== 'undefined') warmMaquis();
const OLD = _q.get('capelook') === 'b6';
const triple = (k: string, d: number[]) => { const v = (_q.get(k) ?? '').split(',').map(Number); return v.length === 3 && v.every(Number.isFinite) ? v : d; };
/** The crowns' colour from above (the orthophoto's, a blue-grey green through the flight's haze) turned to his maquis'
 *  olive (009: the lit crowns 99 107 88, the darks 22 34 26), linear */
const LEAF_GRADE = triple('leafg', OLD ? [1, 1, 1] : [0.9, 0.95, 0.5]);
/** the leaves' share of the sky's light, and the light given back in their own colour (cape-ground.ts's bounce) */
const LEAF_SKY = Number(_q.get('leafsky') ?? (OLD ? 1 : 0.75));
const LEAF_BOUNCE = triple('leafbounce', OLD ? [0, 0, 0] : [0.14, 0.16, 0.06]);
/** The shrubs are circles packed into the maquis' patches, and circles leave gaps: on layout t they covered 73% of the
 *  maquis (29,000 m2 of shrubs and 3,400 of pines on 44,300 of cover over half). A clump fills its patch, so each is
 *  drawn 1.15 times as wide (the area 1.32 times): the maquis whole, as from his hill (round three, B7) */
const SHRUB_FILL = Number(_q.get('shrubfill') ?? (OLD ? 1 : 1.15));

export interface CapeTreesOptions {
  crowns: number[][];
  toWorld: (xs: number, zs: number) => [number, number];
  heightAt: (x: number, z: number) => number;
  noise: THREE.Texture;
  /** unit vector (world x, z) the wind blows toward, and its speed, m/s */
  windTo: [number, number];
  windMs: number;
  /** how far from the camera they stand (metres); beyond it the ground's surface carries them */
  reach?: number;
  /** the island's context: the kit's pines (?trees=kit) take its sun, hold the reveal and are compiled with it */
  ctx?: IslandContext;
  /** where a kit maquis plant may stand (world x, z): none on the lighthouse's paving */
  keepPlant?: (x: number, z: number) => boolean;
  /** more of the kit's maquis plants, as records (the goats' ledge's grass: goats-ledge.ts ledgeTufts) */
  extraPlants?: PlantRecord[];
}

/** (?flora=1) The lighthouse in slab metres (meta.json `lighthouse`), and how far round it the shrub crowns are grown
 *  as before whatever their height: the hill is already a little barer than his footage (PLANTS.md section 3), and
 *  seen from his tripod (346 m) the tussocks would be under the kit's grass cut where today's lentisks are dark dots */
const LIGHTHOUSE_SLAB: [number, number] = [551.08, 610.85];
const FLORA_HILL = Number(_q.get('floraHill') ?? 160);
/** (?flora=1) A survey shrub crown on the goats' ledge packed from the north cliff's shade in the 2024 orthophoto: inside
 *  the ledge's outline and coloured as shadow from above (dark, bluer than green: the ledge's four are 26-29, 31-35,
 *  40-45). His frames (1663 over the ledge, his D7500 009 and 010) show turf, rosettes and silver Helichrysum there and
 *  no shrub mass. The ledge's own lentisks and pines (goats-ledge.ts ledgeCrowns: 58, 70, 52) are green and stay. */
const ledgeShadow = (x: number, z: number, c: number[]): boolean => {
  const r = c[5] ?? 82, g = c[6] ?? 88, b = c[7] ?? 83;
  return b > g && 0.2126 * r + 0.7152 * g + 0.0722 * b < 50 && insideLedge(x, z);
};
function insideLedge(x: number, z: number): boolean {
  let inside = false;
  const P = LEDGE_OUTLINE;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, zi] = P[i], [xj, zj] = P[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** A survey "tree" that is not one: over 10 m with a crown of 2.25 m or less (cliff edges or masts, the spec) */
const FALSE_TREE = (h: number, r: number) => h > 10 && r <= 2.25;
/** under this height a kind-1 crown is the stunted scrub, not the tree (cape-trees/species.ts) */
const SCRUB_UNDER = 3.5;
/** THE DETAIL RUNGS (governor.ts): the kit's pines by rung: chosen as if the picture were [0] times as tall, within
 *  [1] times their triangle budget */
const PINE_RUNGS: [number, number][] = [[1, 1], [1.5, 1.5], [2, 2.5]];

/**
 * The cape's pines as the plant kit's Aleppo pine (?trees=kit), placed from the crowns. The kit's frame is the
 * island's world as it stands (its "east" is world x, its "north" world -z: on layout t that is bearing 45 and 315,
 * not the compass), so the sun and the wind are handed over in that frame too, and a slab lean turns as toWorld
 * turns the slab (capeLean). Held for the reveal: dressed, the opening view's trees chosen, every draw shown for the
 * compile (as the bend holds its trees).
 */
function mountKitPines(o: CapeTreesOptions, ctx: IslandContext, parent: THREE.Group, shrubScrub: number[][] = []) {
  const pines = o.crowns.filter((c) => c[4] === 1);
  // (?plants=kit: the shrub crowns the survey measures as tall as the scrub stand here as the scrub)
  const kept = [...pines.filter((c) => !FALSE_TREE(c[2], c[3])), ...shrubScrub];
  const scrub = kept.some((c) => c[2] < SCRUB_UNDER);
  // the slab's axes in the world: layout 'a' turns slab x to world x, 'b' to world -z (ground.ts slabToWorld)
  const [ox] = o.toWorld(0, 0), [ax] = o.toWorld(1, 0);
  const orient: 'a' | 'b' = Math.abs(ax - ox) > 0.5 ? 'a' : 'b';
  const place: Placement[] = kept.map((c) => {
    const [x, z] = o.toWorld(c[0], c[1]);
    const lean = c.length > 9 && Number.isFinite(c[8]) && Number.isFinite(c[9]) ? capeLean(orient, c[8], c[9]) : undefined;
    return {
      east: x, north: -z, species: c[2] < SCRUB_UNDER ? ALEPPO_SCRUB.name : ALEPPO_PINE.name, height: c[2], radius: c[3],
      // (the foot a little into the ground, as today's: a slope's downhill side would show it standing on air)
      up: o.heightAt(x, z) - 0.15,
      colour: [c[5], c[6], c[7]], ...(lean ? { lean } : {}),
    };
  });
  const sd = ctx.sunDirection;
  const [wx, wz] = o.windTo;
  const trees: Trees = createTrees({
    library: { seed: 9, entries: [{ species: ALEPPO_PINE, count: 8 }, ...(scrub ? [{ species: ALEPPO_SCRUB, count: 6 }] : [])] },
    heightAt: (east, north) => o.heightAt(east, -north),
    density: () => 0,
    // blowing toward world (wx, wz), that is (wx, -wz) in the kit's (east, north): from the bearing atan2(-wx, wz) there
    wind: { speed: o.windMs, fromDeg: (((Math.atan2(-wx, wz) * 180) / Math.PI) + 360) % 360 },
    sun: [sd.x, -sd.z, sd.y],
    place,
    // (the records only: the field's own cells are empty here, and scanning the view's 4,800 of them cost 5 ms a move)
    bounds: place.length ? [Math.min(...place.map((p) => p.east)), Math.min(...place.map((p) => p.north)), Math.max(...place.map((p) => p.east)), Math.max(...place.map((p) => p.north))] : [0, 0, 0, 0],
    // (MAX DETAIL, detail.ts: within 40M, every pine chosen as if the picture were 3x as tall, below)
    triangles: Number(_q.get('treeTris') ?? (ctx.detailMax ? 40_000_000 : 600_000)),
    ground: ctx, // (the shade laid on the engine's ground: kit/plants/ground-shade.ts)
  });
  ctx.onDispose(ctx.pending(() => trees.stats().pending));
  if (ctx.detailMax) {
    trees.debug.detail = 3;
    ctx.lifted('sand to sea pines: chosen as if the picture were 3x as tall, within 40M triangles (was 1x, within 600k)');
  } else {
    // THE DETAIL RUNGS (governor.ts): chosen as if the picture were 1.5x as tall at rung 1, within 900k triangles, and
    // 2x at 2, within 1.5M (was 1x, within 600k; the budget the kit's, kit/plants/trees, so the far pines are not
    // cut to pay for the near ones), taken up by the next frame's selection (trees.update)
    const tris = trees.budget.triangles;
    const rung = (level: number): void => {
      trees.debug.detail = PINE_RUNGS[level]?.[0] ?? 1;
      trees.budget.triangles = Math.round(tris * (PINE_RUNGS[level]?.[1] ?? 1));
    };
    rung(ctx.governor.detail);
    ctx.onDispose(ctx.governor.onDetail(rung));
  }
  // the light on the trees' ground shade: the key's share of key and fill, at most a half (as the bend)
  const sun = new THREE.Vector3().copy(sd);
  const share = () => {
    const key = ctx.sun.color.clone().multiplyScalar(ctx.sun.intensity * Math.max(0.05, sun.y));
    const fill = ctx.fill.color.clone().multiplyScalar(ctx.fill.intensity);
    const s = (k: 'r' | 'g' | 'b'): number => Math.min(0.5, key[k] / Math.max(1e-6, key[k] + fill[k]));
    trees.uniforms.sunShare.value.set(s('r'), s('g'), s('b'));
  };
  share();
  trees.uniforms.underCrown.value = 0.78;
  trees.object.name = 'cape pines (kit)';
  parent.add(trees.object);
  ctx.onDispose(() => trees.dispose());
  ctx.hold(trees.ready.then(async () => {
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
  }));
  const update = (camera: THREE.Camera, t: number) => {
    if (!sun.equals(sd)) { sun.copy(sd); trees.setSun(sd.x, -sd.z, sd.y); share(); }
    trees.update(0, t, camera, sceneSize(ctx.renderer, drawn).y);
  };
  const info = { records: pines.length, placed: kept.length, dropped: pines.length + shrubScrub.length - kept.length, scrub: kept.filter((c) => c[2] < SCRUB_UNDER).length, fromShrubs: shrubScrub.length, orient, lean: place.filter((p) => p.lean).length };
  if (typeof window !== 'undefined') (window as unknown as { __capeKitTrees?: unknown }).__capeKitTrees = { trees, info, stats: () => trees.stats(), heightAt: o.heightAt };
  return { trees, update, info };
}

/** An icosphere with its vertices shared (three's is one triangle at a time, so its normals came out per face: the
 *  facets that showed on every shrub at 120 m). */
function smoothSphere(detail: number) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const key = new Map<string, number>(), P: number[] = [], index: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
    let n = key.get(k);
    if (n === undefined) { n = P.length / 3; key.set(k, n); P.push(x, y, z); }
    index.push(n);
  }
  g.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  out.setIndex(index);
  return out;
}

/** A maquis clump of unit radius and height (base at y = 0): several rounded lobes grown together, as mastic, wild olive
 *  and rosemary stand in his 009, with a ragged leafy edge. One surface: each direction from the middle goes out to the
 *  farthest lobe it meets, so the lobes meet in soft creases, and its normals are shared, so no facet shows. */
function clumpGeometry(seed: number) {
  // (162 vertices: at 642 the cape at 120 m cost 23.9 ms against 7.6, its triangles a pixel across under 4x MSAA)
  const g = smoothSphere(2);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  // a middle lobe, so every direction meets one, and four to six round it, the higher ones nearer the middle
  const lobes: [number, number, number, number][] = [[0, 0.38, 0, 0.5]];
  const n = 5 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.8, d = 0.45 + rnd() * 0.3, r = 0.26 + rnd() * 0.18;
    lobes.push([Math.cos(a) * d, 0.12 + (0.75 - d) * 0.7 + rnd() * 0.3, Math.sin(a) * d, r]);
  }
  // and two or three crowning the middle, so the top is lumpy too
  for (let i = 0; i < 2 + Math.floor(rnd() * 2); i++) {
    const a = rnd() * Math.PI * 2, d = 0.15 + rnd() * 0.2;
    lobes.push([Math.cos(a) * d, 0.62 + rnd() * 0.2, Math.sin(a) * d, 0.24 + rnd() * 0.12]);
  }
  const v = new THREE.Vector3();
  let top = 0, wide = 0;
  const P = new Float32Array(pos.count * 3), crease = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let t = 0, t2 = 0;
    for (const [cx, cy, cz, r] of lobes) {
      const b = v.x * cx + v.y * cy + v.z * cz, c = cx * cx + cy * cy + cz * cz - r * r, disc = b * b - c;
      if (disc < 0) continue;
      const hit = b + Math.sqrt(disc);
      if (hit > t) { t2 = t; t = hit; } else if (hit > t2) t2 = hit;
    }
    // where two lobes meet the leaves are in each other's shade: a crease, dark (the colour reads it)
    crease[i] = Math.max(0, 1 - (t - t2) / 0.14);
    // the leaves' clusters break the edge: a few sizes of lumps, a tenth of the radius at most
    t *= 1 + 0.07 * Math.sin(v.x * 9.1 + seed * 3.1) * Math.sin(v.y * 8.3 - seed) * Math.sin(v.z * 10.7 + seed * 1.7)
      + 0.05 * Math.sin(v.x * 17.3 + v.z * 13.1 + seed * 5.3) * Math.cos(v.y * 15.7 - v.x * 4.1);
    let y = v.y * t;
    // the underside pressed to the ground: it spreads a little at the foot
    if (y < 0) y *= 0.12;
    P[i * 3] = v.x * t * (y < 0.05 ? 1.06 : 1); P[i * 3 + 1] = y; P[i * 3 + 2] = v.z * t * (y < 0.05 ? 1.06 : 1);
    top = Math.max(top, y); wide = Math.max(wide, Math.hypot(v.x * t, v.z * t));
  }
  // unit radius and height, the foot a few centimetres under the ground's level
  const yMin = P.reduce((m, val, i) => (i % 3 === 1 ? Math.min(m, val) : m), 0);
  for (let i = 0; i < pos.count; i++) {
    P[i * 3] /= wide; P[i * 3 + 2] /= wide; P[i * 3 + 1] = (P[i * 3 + 1] - yMin) / (top - yMin);
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('crease', new THREE.BufferAttribute(crease, 1));
  g.computeVertexNormals();
  return g;
}

/** An Aleppo pine of unit height: a leaning trunk and an open crown of four clumps over its upper half. */
function pineGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.016, 0.03, 0.72, 6, 1, true);
  trunk.translate(0, 0.36, 0);
  trunk.rotateZ(0.08);
  parts.push(trunk);
  const clumps: [number, number, number, number, number][] = [
    [0.02, 0.84, 0.0, 0.34, 0.16], [0.17, 0.74, 0.1, 0.24, 0.13], [-0.14, 0.7, -0.08, 0.22, 0.12], [0.05, 0.66, -0.17, 0.2, 0.11],
  ];
  for (const [x, y, z, r, h] of clumps) {
    const c = new THREE.IcosahedronGeometry(1, 1);
    const pos = c.getAttribute('position') as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const lump = 1 + 0.18 * Math.sin(v.x * 6.3 + x * 40) * Math.cos(v.z * 5.1 + z * 30);
      pos.setXYZ(i, x + v.x * r * lump, y + v.y * h * lump * (v.y < 0 ? 0.6 : 1), z + v.z * r * lump);
    }
    parts.push(c);
  }
  // one buffer: every part made non-indexed, so the trunk and the clumps share a draw
  const flat = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  const n = flat.reduce((a, p) => a + p.getAttribute('position').count, 0);
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), K = new Float32Array(n);
  let o = 0;
  flat.forEach((p, k) => {
    p.computeVertexNormals();
    P.set(p.getAttribute('position').array as Float32Array, o * 3);
    N.set(p.getAttribute('normal').array as Float32Array, o * 3);
    K.fill(k === 0 ? 1 : 0, o, o + p.getAttribute('position').count);
    o += p.getAttribute('position').count;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('bark', new THREE.BufferAttribute(K, 1));
  return g;
}

export function createCapeTrees(o: CapeTreesOptions) {
  const group = new THREE.Group();
  group.name = 'cape trees and maquis';
  // (MAX DETAIL, detail.ts: no reach; the old meshes drawn at every distance)
  const reach = o.reach ?? (o.ctx?.detailMax ? 1e6 : 650);
  const U = { time: uniform(0), reach: uniform(reach) };
  const noise = noiseTaps(o.noise);
  const [wx, wz] = o.windTo;

  /** The vertex: risen out of the ground with distance (`base` is the instance's foot, `size` its height), leaning in
   * the wind by the square of the height up it. Instancing has placed the vertex already. */
  const place = (stiff: number) => {
    const base = attribute('base', 'vec3'), size = attribute('size', 'float');
    const d = cameraPosition.sub(base).length();
    const k = smoothstep(U.reach, U.reach.mul(0.72), d);
    const up = positionLocal.y.sub(base.y).div(max(size, 0.3)).clamp(0, 1.2);
    const phase = hash(base.x.mul(0.37).add(base.z.mul(1.91))).mul(6.283);
    const gust = sin(U.time.mul(1.7).add(phase)).mul(0.6).add(sin(U.time.mul(0.63).add(phase.mul(1.7))).mul(0.4)).add(0.8);
    const lean = up.mul(up).mul(size).mul(gust).mul(o.windMs * 0.0016 / stiff);
    return base.add(positionLocal.sub(base).mul(k)).add(vec3(wx, 0, wz).mul(lean));
  };

  // the leaves: the crown's own colour from above, in clumps lit on their crowns and dark in their hollows and at
  // their foot; the colour from the orthophoto is the canopy's top as the flight saw it at noon, so the sides and the
  // foot go darker than it. (Round three, B7: the foot was 0.35 of the crown and a hollow 0.55 again, under the dome's
  // blue sky light: near-black navy domes. Now the foot is half the crown, a hollow two thirds, the leaves take 0.75
  // of the sky's light, and the light through the leaves and off the stone round them is given back in their own
  // green, going with the sun as the ground's bounce does: cape-ground.ts, capeDaylight.)
  const leafMaterial = (pine: boolean) => {
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
    const tint = attribute('tint', 'vec3');
    const base = attribute('base', 'vec3'), size = attribute('size', 'float');
    const p = positionWorld;
    const c1 = noise.solid(p, 0.45, 0.4, 0.13, 0.57), c2 = noise.solid(p, 1.3, 1.1, 0.71, 0.21);
    // the leaves' own clusters, a hand across, let go before they are under a few pixels (no crawl)
    const reach = max(length(dFdx(p)), length(dFdy(p)));
    const leafy = smoothstep(0.05, 0.015, reach);
    const c0 = noise.solid(p, 0.13, 0.11, 0.37, 0.83).mul(leafy);
    const up = p.y.sub(base.y).div(max(size, 0.3)).clamp(0, 1);
    const clump = c1.mul(0.6).add(c2.mul(0.4)).mul(0.5).add(0.5);
    const crease = pine ? float(0) : attribute('crease', 'float');
    const shade = mix(float(0.5), float(1.05), smoothstep(0.0, 0.85, up)).mul(mix(float(0.66), float(1.15), clump))
      .mul(float(1).add(c0.mul(0.35))).mul(float(1).sub(crease.mul(0.5)));
    m.colorNode = tint.mul(shade);
    // the clumps in the normal, so the light breaks on them, and the leaves' clusters close by
    const bump = vec3(c1.sub(c2), c2.mul(0.3), c2.sub(c1.mul(0.7))).mul(pine ? 0.55 : 0.45)
      .add(vec3(c0, c0.mul(0.4).negate(), c0.mul(-0.7)).mul(0.5));
    m.normalNode = transformNormalToView(normalize(normalWorld.add(bump)));
    m.positionNode = place(pine ? 1.0 : 1.6);
    m.aoNode = float(LEAF_SKY);
    m.emissiveNode = tint.mul(shade).mul(vec3(...LEAF_BOUNCE)).mul(capeDaylight);
    return m;
  };
  const shrubMat = leafMaterial(false);
  const pineMat = leafMaterial(true);
  // the pine's trunk: a grey-brown bark under the leaves' colour (one material, chosen by the vertex's `bark`)
  {
    const bark = attribute('bark', 'float');
    pineMat.colorNode = mix(pineMat.colorNode as any, vec3(0.085, 0.07, 0.055), bark);
  }

  // (chunks of about 120 m: the order the shapes are dealt in)
  const CH = 120;
  const chunks = new Map<string, { shrubs: number[][]; pines: number[][] }>();
  for (const c of o.crowns) {
    const [wxp, wzp] = o.toWorld(c[0], c[1]);
    const key = `${Math.floor(wxp / CH)},${Math.floor(wzp / CH)}`;
    const ch = chunks.get(key) ?? { shrubs: [], pines: [] };
    (c[4] === 1 ? ch.pines : ch.shrubs).push([wxp, wzp, ...c.slice(2)]);
    chunks.set(key, ch);
  }
  const shrubGeos = [0.3, 1.7, 3.1, 4.6].map((s) => clumpGeometry(s));
  const pineGeo = pineGeometry();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), tp = new THREE.Vector3(), yAxis = new THREE.Vector3(0, 1, 0);
  const meshes: { mesh: THREE.InstancedMesh; centre: THREE.Vector3; radius: number }[] = [];
  const srgb = new THREE.Color();
  const build = (list: number[][], geo: THREE.BufferGeometry, mat: THREE.Material, pine: boolean) => {
    if (!list.length) return;
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    const base = new Float32Array(list.length * 3), size = new Float32Array(list.length), tint = new Float32Array(list.length * 3);
    const centre = new THREE.Vector3();
    list.forEach((c, i) => {
      const [x, z, h, r] = c;
      // the foot a little into the ground: the mesh is 2 m, the plant stands on the half-metre ground under it
      const y = o.heightAt(x, z) - (pine ? 0.4 : 0.25);
      const yaw = (Math.sin(x * 12.9898 + z * 78.233) * 43758.5453 % 1) * Math.PI * 2;
      q.setFromAxisAngle(yAxis, yaw);
      if (pine) sc.set(h, h, h);
      else sc.set(r * SHRUB_FILL, Math.max(0.4, h), r * SHRUB_FILL * (0.85 + 0.3 * Math.abs(Math.sin(x * 3.7 + z))));
      // a pine's crown is about as wide as the survey says; its model is 0.34 of its height in radius
      if (pine) sc.set(Math.max(h * 0.75, r / 0.34 * 0.8), h, Math.max(h * 0.75, r / 0.34 * 0.8));
      m4.compose(tp.set(x, y, z), q, sc);
      inst.setMatrixAt(i, m4);
      base.set([x, y, z], i * 3);
      size[i] = h;
      srgb.setRGB((c[5] ?? 40) / 255, (c[6] ?? 48) / 255, (c[7] ?? 34) / 255, THREE.SRGBColorSpace);
      // (the orthophoto's crown is its sunlit top through a midday haze; held within what a leaf can be)
      tint.set([Math.min(srgb.r * LEAF_GRADE[0], 0.09), Math.min(srgb.g * LEAF_GRADE[1], 0.105), Math.min(srgb.b * LEAF_GRADE[2], 0.07)], i * 3);
      centre.x += x; centre.y += y; centre.z += z;
    });
    centre.divideScalar(list.length);
    inst.geometry = geo.clone();
    inst.geometry.setAttribute('base', new THREE.InstancedBufferAttribute(base, 3));
    inst.geometry.setAttribute('size', new THREE.InstancedBufferAttribute(size, 1));
    inst.geometry.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3));
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.name = pine ? 'cape pines' : 'cape shrubs';
    group.add(inst);
    meshes.push({ mesh: inst, centre: inst.boundingSphere ? inst.boundingSphere.center.clone() : centre, radius: inst.boundingSphere?.radius ?? CH });
  };
  // One instanced mesh for each shape over the whole cape (four draws). It was one for each shape in each chunk, 93
  // meshes: each its own pipelines, 197 of them and 0.7 s of shader building at the reveal. Each plant still rises out
  // of the ground by its own distance (the vertex stage), so nothing beyond the reach is drawn bigger than a point.
  const byShape: number[][][] = shrubGeos.map(() => []);
  const pines: number[][] = [];
  let n = 0;
  for (const ch of chunks.values()) {
    // four clump shapes, dealt round each chunk's list so neighbours differ (as when each chunk had its own)
    ch.shrubs.forEach((c, i) => byShape[i % shrubGeos.length].push(c));
    pines.push(...ch.pines);
    n += ch.shrubs.length + ch.pines.length;
  }
  // (?plants=kit: the kit's maquis in place of today's domes, and the tall crowns as the kit's scrub)
  const plantsKit = PLANTS === 'kit' && !!o.ctx;
  if (!plantsKit) for (let s = 0; s < shrubGeos.length; s++) build(byShape[s], shrubGeos[s], shrubMat, false);
  const shrubCrowns: MaquisCrown[] = [];
  const shrubScrub: number[][] = [];
  if (plantsKit) {
    // (?flora=1: the lighthouse's hill as before, FLORA_HILL; FLORA in maquis-kit.ts)
    const [hx, hz] = o.toWorld(LIGHTHOUSE_SLAB[0], LIGHTHOUSE_SLAB[1]);
    for (const c of o.crowns) {
      if (c[4] !== 0) continue;
      const [x, z] = o.toWorld(c[0], c[1]);
      if (FLORA && ledgeShadow(x, z, c)) continue;
      const scrub = measured(c[2], c[3]) && c[2] >= SCRUB_OVER;
      if (scrub) shrubScrub.push(c);
      // (the ledge's own crowns, goats-ledge.ts ledgeCrowns, grow as before: one of them, 0.9 m on r 1, reads as unmeasured)
      const tussock = FLORA && !measured(c[2], c[3]) && Math.hypot(x - hx, z - hz) > FLORA_HILL && !insideLedge(x, z);
      shrubCrowns.push({ x, z, r: c[3], h: c[2], rgb: [c[5] ?? 82, c[6] ?? 88, c[7] ?? 83], scrub, ...(tussock ? { tussock } : {}) });
    }
  }
  const maquis = plantsKit ? mountKitMaquis(shrubCrowns, { heightAt: o.heightAt, windTo: o.windTo, windMs: o.windMs, keep: o.keepPlant, extra: o.extraPlants }, o.ctx!, group) : null;
  // (?trees=kit: the kit's pines in place of today's, placed from the same crowns)
  const kit = TREES === 'kit' && o.ctx ? mountKitPines(o, o.ctx, group, shrubScrub) : null;
  if (!kit) build(pines, pineGeo, pineMat, true);
  shrubGeos.forEach((g) => g.dispose());
  pineGeo.dispose();

  /** Draw them only while the reach takes in some of them (each frame, before the draw). */
  const update = (camera: THREE.Camera, t: number) => {
    U.time.value = t;
    for (const m of meshes) m.mesh.visible = camera.position.distanceTo(m.centre) < U.reach.value + m.radius;
    kit?.update(camera, t);
    maquis?.frame(0, t);
  };
  if (maquis && typeof window !== 'undefined') (window as unknown as { __capeKitMaquis?: unknown }).__capeKitMaquis = { info: maquis.info, records: maquis.records, stats: () => maquis.stats(), cuts: MAQUIS_KIT, plants: maquis.plants };
  return Object.assign(group, { update, uniforms: U, count: n, kit: kit?.info ?? null, maquis: maquis?.info ?? null });
}
