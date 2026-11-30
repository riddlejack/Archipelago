// The chair under Jack for "The façade before Mass" (rome-first-20250413-001, 09:12, Palm Sunday), now only behind
// ?chair=on (November 6's look). Jack, November 7 (M23): "I wasn't standing on a chair ... it looks ridiculous right now,
// the fact that there's a chair in the middle of the aisle ... I probably walked into the crowd and raised my camera
// over my head to take the shot, if we're saying that it had to be elevated. But I didn't drag a chair out into the
// middle of the aisle". So by default he stands on the paving in the aisle between the seat sectors, the camera raised
// over his head at full stretch (his figure's own overhead pose: the lens 2.19 m over his feet), and nothing is built
// here. Of his two readings (seated, or the camera raised over the crowd) the fit below takes the raised one: seated,
// the lens would be about 1.2 m over the paving, 1.5 m under the fit's; raised, 0.6 m under it (the door's eye stays the
// fit's, as solved again on November 29, so the visit's step to his eye ends that much over his raised camera).
//
// ?chair=on: one of the sectors' dark grey stacking chairs (probe-crowd.ts's chair, its seat 0.455 m up) under his
// place, as November 6 had it. Built only when he is on this island (photographerOn), so ?photographer=off leaves the
// island as it was.
//
// The evidence (the spots review, November 6; the log's Spots section): every variant of the fit to the model
// (pipeline/holy_cities_vantage, holy-cities-log.md) puts his lens 2.6 to 2.9 m over the surveyed paving, and holding
// it to 1.75 m costs 20 px on the columns, where the lens's distortion moves those points by about 3. No one holds a
// camera 2.6 m up standing on the paving; on a chair in the seat sectors, the camera raised over the crowd's heads
// (about 2.2 m over the seat for a man of 1.80 m), it is 2.64.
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
