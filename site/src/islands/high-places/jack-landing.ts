// Where Jack stood for the stack photograph (hallstatt-apr-20250428-001), for his figure (touches/photographer.ts):
// his feet on the stone landing at the foot of the steps down the bank below Gosaumühlstraße, his tripod in the
// lake before him. Built only when he is on this island (photographerOn), so ?photographer=off leaves the island as
// it was.
//
// The evidence (the spots review, November 6; the photographer log's Spots section and the wis-spots notes): his
// setup photograph IMG_1917 (06:41, 22 minutes before the stack) looks down past his hand on the camera to the
// tripod's legs in clear shallow water, a concrete edge under him and a railing post at his right, the bushy bank
// beyond; he remembers it (October 8: "I went down like the steps all the way to the water. I had my tripod set up
// in the water"; November 6: "the legs were submerged in the water, and ... the bottom of the camera was about level
// with the water. And I was leaning down to take the picture"). The steps, the landing and the railing are the
// town's (water-stair.ts, hallstatt-town: they stand whether or not he is on): `waterStair(cut)` gives his feet on
// the landing, its top and his heading, and this hands them to spotOf (setSpot) and lays an unseen plate at the
// landing's top under his feet (`userData.stand`), so he stands on it whatever the town's mesh is called.
//
// Until the town's stair is in the tree, a plain stone landing stands in for it: from his feet across to his right,
// into the bank (heightAt rising over its top), its lake edge just ahead of his toes, no steps and no railing (the
// six steps of the first version rose up the bank into nothing: Jack's shot 17, November 6).
//
// `clears`: the survey's tree finder read the roof of the boathouse beside the spot (on the 2017 orthophoto, not in
// OpenStreetMap) as two 2.7 m trees (trees.bin 41054 and 41075), the bush his first figure stood in; the near field
// leaves out plants whose crown comes within CLEAR of his feet.
import * as THREE from 'three/webgpu';
import { photographerOn, setGround, setSpot, spotOf } from '../touches/photographer';
import type { IslandDescent } from '../types';
import { col, frame, Kit } from './boathouses-kit';
import { edgeMaterial, PART } from './boathouses-material';
import { BASE, type Cut } from './cut';
import type { Env } from './light';

/** The town's water stair (hallstatt-town, water-stair.ts): his feet on its landing (world x, z), the landing's top
 *  over the lake, and his heading (a compass bearing, degrees, as descent.ts TRIPOD.heading). */
export interface WaterStairSpot {
  feet: [number, number];
  top: number;
  heading: number;
}
// (an optional module: absent, the glob is empty and the stand-in landing is built)
const STAIR = Object.values(import.meta.glob<{ waterStair?: (cut: Cut) => WaterStairSpot | null }>('./water-stair.ts', { eager: true }))[0];

/** the stand-in landing's top over the lake (the town's, until the door's height is settled), m */
const TOP = 0.3;
/** the stand-in: how far its lake edge is ahead of his feet, how far it runs behind them, past his left, and into
 *  the bank on his right once the ground stands over its top; its foot under the bed */
const AHEAD = 0.32, BEHIND = 0.7, LEFT = 0.55, INTO = 0.6, REACH = 8, FOOT = -0.9;
/** the town's landing's lake edge ahead of his feet (water-stair.ts: 0.35 m), less a little */
const STAIR_EDGE = 0.33;
/** a near-field plant whose crown comes within this many metres of his feet is left out (the boathouse's roof) */
const CLEAR = 1.5;

export interface JackLanding {
  object: THREE.Object3D;
  /** whether the near field leaves out a plant standing at (x, z) with this crown radius (slab frame) */
  clears(x: number, z: number, r: number): boolean;
}

/** The town's landing as its stair file lays it (hallstatt-town, pipeline/island_high_places_stair.py: from its lake
 *  end to the bank's foot, map metres; half its width; its top over the lake), or null without the file */
type TownLanding = { from: [number, number]; to: [number, number]; half: number; top: number; poly?: [number, number][] };
async function townLanding(): Promise<TownLanding | null> {
  const res = await fetch(`${BASE}/bowl-village/inlay/stair.json`).catch(() => null);
  if (!res?.ok) return null;
  const doc = (await res.json().catch(() => null)) as { landing?: TownLanding } | null;
  return doc?.landing ?? null;
}

export async function createJackLanding(cut: Cut, env: Env, q: URLSearchParams, door: IslandDescent | undefined): Promise<JackLanding | null> {
  setSpot('high-places', null);
  setGround('high-places', null);
  if (!door || !photographerOn(q, 'high-places')) return null;
  // (his feet, his tripod's legs and his shadow on the ground as drawn: the engine's heightAt is the cut's 2 m file,
  // without the town's 1 m inlay or the lake bed's hollow round his tripod; November 6, the legs stood 10-15 cm over
  // the bed that is drawn)
  setGround('high-places', (x, z) => cut.drawnAt(x, z));
  const stair = STAIR?.waterStair?.(cut) ?? null;
  if (stair) {
    const [bx, bz] = cut.bearing(stair.heading);
    setSpot('high-places', { x: stair.feet[0], z: stair.feet[1], yaw: Math.atan2(bx, bz) });
  }
  const spot = spotOf('high-places', door);
  if (!spot) return null;
  const top = stair?.top ?? TOP;
  // his heading as a bearing on the map (the cut's frame may be turned)
  const [e0, n0] = cut.toMap(spot.x, spot.z);
  const [e1, n1] = cut.toMap(spot.x + Math.sin(spot.yaw), spot.z + Math.cos(spot.yaw));
  const f = frame([e0, n0], (Math.atan2(e1 - e0, n1 - n0) * 180) / Math.PI);
  const ground = (along: number, across: number): number => {
    const [x, z] = cut.fromMap(...f.at(along, across));
    return cut.heightAt(x, z);
  };
  const k = new Kit(cut);
  let mesh: THREE.Mesh;
  if (stair) {
    // the town builds the landing: an unseen plate at its top over the landing's own plan (water-stair.ts: its lake
    // end to the bank's foot and 5 cm past each, its full width), for the touch's stand: his feet, and the leg fit,
    // which keeps every tripod leg out from under it (November 6: a plate along his heading, 1.0 m behind his feet to
    // 0.33 ahead and 0.9 to either side, stood 0.55 m out over the water past the landing's lake end, and the fit
    // splayed a leg to 78 degrees round it, into the landing's stone). Without the stair file, round his feet as before.
    const L = await townLanding();
    const poly = L?.poly && L.poly.length >= 3 ? L.poly : null;
    if (poly) {
      // the outline as built (hallstatt-town 4d2dab13, `poly`: the corner on the camera's side cut square to his
      // heading 0.30 m ahead of his feet, so the lens stands 0.50 m from the stone; convex, so a fan): a plate at its top
      const pts = poly.map(([e, n]) => cut.fromMap(e, n));
      const pos: number[] = [];
      for (let i = 1; i + 1 < pts.length; i++) for (const p of [pts[0], pts[i], pts[i + 1]]) pos.push(p[0], L!.top, p[1]);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      mesh = new THREE.Mesh(g, new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }));
    } else {
      if (L) {
        const lb = (Math.atan2(L.to[0] - L.from[0], L.to[1] - L.from[1]) * 180) / Math.PI;
        const ll = Math.hypot(L.to[0] - L.from[0], L.to[1] - L.from[1]);
        k.box(frame(L.from, lb), ll / 2, 0, ll / 2 + 0.05, L.half, L.top - 0.02, L.top, PART.STONE, col(0xb3aea3));
      } else k.box(f, (STAIR_EDGE - 1.0) / 2, 0, (STAIR_EDGE + 1.0) / 2, 0.9, top - 0.02, top, PART.STONE, col(0xb3aea3));
      mesh = new THREE.Mesh(k.b.geometry(), new THREE.MeshBasicNodeMaterial());
    }
    mesh.visible = false;
  } else {
    // the stand-in: across from past his left to where the bank on his right stands over its top, and on into it
    let right = REACH;
    for (let a = 0.2; a <= REACH; a += 0.1) {
      if (Math.min(ground(AHEAD, a), ground(-BEHIND, a)) > top + 0.05) { right = a + INTO; break; }
    }
    const stone = col(0xb3aea3), pave = col(0xa8a49b);
    k.habit = [0.4, 99, 0.31];
    k.box(f, (AHEAD - BEHIND) / 2, (right - LEFT) / 2, (AHEAD + BEHIND) / 2, (right + LEFT) / 2, FOOT, top, PART.STONE, stone, [PART.PAVE, pave]);
    mesh = new THREE.Mesh(k.b.geometry(), edgeMaterial(env));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  }
  mesh.name = 'jack landing';
  mesh.userData.stand = true;
  return {
    object: mesh,
    clears: (x, z, r) => Math.hypot(x - spot.x, z - spot.z) - r < CLEAR,
  };
}
