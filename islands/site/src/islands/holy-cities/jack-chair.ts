// The chair under Jack for "The façade before Mass" (rome-first-20250413-001, 09:12, Palm Sunday), now only behind
// ?chair=on (November 6's look). Jack, November 7 (M23): "I wasn't standing on a chair ... it looks ridiculous right now,
// the fact that there's a chair in the middle of the aisle ... I probably walked into the crowd and raised my camera
// over my head to take the shot, if we're saying that it had to be elevated. But I didn't drag a chair out into the
// middle of the aisle". So by default he stands on the paving in the aisle between the seat sectors and nothing is built
// here; his lens 1.77 m over the paving since November 29, the camera held up before his forehead (the figure's own pose).
//
// ?chair=on: one of the sectors' dark grey stacking chairs (probe-crowd.ts's chair, its seat 0.455 m up) under his
// place, as November 6 had it. Built only when he is on this island (photographerOn), so ?photographer=off leaves the
// island as it was.
//
// November 6's evidence for the chair (the spots review: "every variant of the fit puts his lens 2.6 to 2.9 m over the
// surveyed paving") was a fault of the model: the front's columns stood on the portico's floor where his stand on plinths
// about 0.95 m high, so every fit came out about a metre too high (pipeline/holy_cities_vantage step 8).
import { BoxGeometry, Group, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';
import { photographerOn, spotOf } from '../touches/photographer';
import type { IslandContext } from '../types';

/** the chair (probe-crowd.ts chair('near')): seat, back and four legs, metres, its front +z */
const SEAT = { w: 0.44, d: 0.42, top: 0.455, t: 0.035, z: 0.01 };
const BACK = { w: 0.42, h0: 0.46, h1: 0.86, t: 0.03, z: -0.23 };
const LEG = { s: 0.026, at: [[-0.19, 0.19], [0.19, 0.19], [-0.19, -0.21], [0.19, -0.21]] as [number, number][] };
const COLOUR = 0x3b3d41;

/** ?chair=on: the chair under him, as November 6 had it (the default since November 7: none, him on the paving) */
export const chairAsked = (q: URLSearchParams): boolean => q.get('chair') === 'on';

export function addJackChair(ctx: IslandContext): Mesh | null {
  const door = ctx.def.descent;
  if (!door || !chairAsked(ctx.query) || !photographerOn(ctx.query, 'holy-cities')) return null;
  const spot = spotOf('holy-cities', door);
  if (!spot) return null;
  const mat = new MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0, color: COLOUR });
  mat.name = 'jack chair';
  const seat = new Mesh(new BoxGeometry(SEAT.w, SEAT.t, SEAT.d), mat);
  seat.position.set(0, SEAT.top - SEAT.t / 2, SEAT.z);
  // the seat is what he stands on (photographer.ts finds a mesh under him carrying userData.stand)
  seat.name = 'jack chair seat';
  seat.userData.stand = true;
  const parts: Mesh[] = [seat];
  const back = new Mesh(new BoxGeometry(BACK.w, BACK.h1 - BACK.h0, BACK.t), mat);
  back.position.set(0, (BACK.h0 + BACK.h1) / 2, BACK.z);
  parts.push(back);
  for (const [x, z] of LEG.at) {
    const leg = new Mesh(new BoxGeometry(LEG.s, SEAT.top - SEAT.t, LEG.s), mat);
    leg.position.set(x, (SEAT.top - SEAT.t) / 2, z);
    parts.push(leg);
  }
  const chair = new Group();
  chair.name = 'jack chair';
  for (const p of parts) {
    p.castShadow = true;
    p.receiveShadow = true;
    chair.add(p);
  }
  // facing the way he faces (the rows face the basilica), its seat under his feet
  chair.position.set(spot.x, ctx.heightAt(spot.x, spot.z), spot.z);
  chair.rotation.y = spot.yaw;
  ctx.world.add(chair);
  ctx.onDispose(() => {
    for (const p of parts) p.geometry.dispose();
    mat.dispose();
  });
  return seat;
}
