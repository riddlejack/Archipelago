// Jack, the sled and his tripod (November 6; Jack's review N51: "I'm supposed to be on the sled, right? And I am on the
// sled, but then once you click the ice, or even when you just look at me, I vanish, but my camera is still floating on
// the sled, and then I just randomly appear on the ice ... maybe we could have like the dog sled pause at a certain
// point, and then my person appears and I set up the tripod and I take a picture"; October 8: "the dog sled pulls up
// near that location. I get up, quickly walk to that spot or get off the sled, and then snap the photo ... If I got off
// of the dog sled, that would be pretty cool because it would tie together those elements").
//
// He is in one place at a time, his camera with him: in the basket with it at his eye (figures.ts, dogs-sled.ts), or
// off the sled with his own camera and tripod (touches/photographer.ts, driven here through Photographer.drive). Two
// ways, by ?sled=:
//
// - stop (the default; ?sled=b): the island tells it. A few seconds after the island is the visitor's, the team sets off
//   with him aboard from its rest on the ice, where the intro film leaves it, comes round and goes over the ice to the
//   route's way in (dogs.ts findOver; Jack, November 7: "barely on screen here on the ice and then they go over") and
//   pulls up on the ice beside his spot. (?teamway=round, as before: the line's own run off the near edge, and round
//   the lake along its shore, dogs.ts findRoute.) He swings his legs out over the basket's side, stands up with the folded
//   tripod and the camera on it, walks up the bank with it, stands it up behind its place, opens its legs with his
//   hands on them and straightens as they run out, frames on its screen, opens the shutter and steps back, to the
//   camera's right, clear of the legs, while the exposure runs; then the photograph lights on its screen, and after a
//   while he steps in for the next. The team waits on the ice with the musher. A click on the ice is the call to go: he
//   steps in, folds the tripod, carries it back down, sits on the basket's edge and swings his legs in, and the team
//   runs on along the shore and off the near edge, comes round again and pulls up for him again.
// - swap (?sled=a): he is never seen to change places. He rides in the basket until the sled and his spot are both out
//   of the eye's view (or his spot is under the door, the eye inside his own), and then he is at his tripod, standing
//   back from it, and stays there; the team waits on its rest. A click sends the team as ever: with him in it while he
//   rides, else the musher takes the dogs round and they come back to wait for him.
//
// THE DOOR AND THE VISIT. Enter's descent and the "Where I stood" visit end at his camera's eye. If the story has him
// anywhere but at his tripod on a frame of the descent with none of it in view (the team where it is and at its stop,
// him where he is, his spot; November 7: the first such frame, not only as the eye comes within JUMP_NEAR of his, so
// the way down meets him at his tripod), he is at his tripod at once and the team waits at its stop: a cut nobody sees,
// so the way back finds him where the photograph was taken. The visit (touches/visit.ts, visit-story.ts) asks the same
// at its click and on every frame of its flight until it is done, so its hold has him at his tripod; failing that, the
// eye coming within JUMP_NEAR of his under its locked step, as before.
//
// THE FILM. The intro film was recorded without the photographer (photographerOn: live=1, max detail): he rides in the
// basket there, and does here until the rig is let go (the hand-over), so the film's last frame is the island's first.
// The film's Jack (the sled's own, figures.ts) gives the basket to the photographer's figure where nobody can tell: off
// the slab, or on the way over out of the eye's view or a few pixels in it (or, failing those, as it slows for the stop).
// Without the photographer (?photographer=off, the recorders) he rides, and a click sends the team as before.
//
// HIS MOTION (photographer-abisko.glb, pipeline/photographer_figure.py STORY): besides his motions at the tripod, the
// file has poses this story blends between, each with the camera's frame in his hands (Photographer.figure.camera):
// `sit` in the basket as the sled's own seated Jack sits, the folded tripod stood on the skin between his knees and
// its camera at his eye; `perch` turned out on the basket's edge, his feet on the ice, his hand on the camera of the
// tripod stood beside him; `rise` half up; `carry` stood, the folded tripod upright in his right hand; `walk0`..`walk3`
// the keys of a walk from it; `stoop` over the folded tripod at its place, his hands at it; `frame` at the camera on
// its open legs, his hands on it. So he swings his legs out over the basket's side, stands up with the tripod, walks
// up the shore with it, stands it up where it goes, opens its legs with his hands on it and straightens as they run
// out, frames on its screen, and steps back; and all of it the other way. The sled's own Jack (figures.ts, from
// figures.bin, in the film) rides until the team is first off the slab, or on the way over until the swap above; from
// then the photographer's figure rides in the basket in his place (`seated`), so the basket and the shore are never
// both his, and nothing of him changes in view. On the sled he is clipped to the island's stage as the team is (world.userData.photographerMask).
import { Box3, Frustum, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { IslandContext } from '../types';
import type { Photographer, PhotographerDrive } from '../touches/photographer';
import { setVisitStory } from '../touches/visit-story';
import { onStage, type Dogs } from './dogs';
import type { Terrain } from './terrain';

type V3 = [number, number, number];

export type SledWay = 'stop' | 'swap';
/** ?sled=stop|b (the default) or swap|a */
export function sledWay(q: URLSearchParams | null): SledWay {
  const v = q?.get('sled');
  return v === 'swap' || v === 'a' ? 'swap' : 'stop';
}

/** seconds after the rig is let go (the intro's hand-over) before the team sets off with him */
const SET_OFF = 3.2;
/** seconds the team stands at the stop before he gets off; and the screen door's crossing where the sled's own Jack
 *  still has the seat at the stop (a jump under the door before the team was first off the slab) */
const SETTLE = 1.4;
const CROSS = 0.8;
/** his walking pace on the snow (m/s), and his stride (m: the file's walk keys, STORY walk.stride) */
const PACE = 0.9;
const STRIDE = 0.56;
// (where he stands back from the tripod: the figure's own Abisko stance, 0.86 m behind the lens and 0.40 m to its side,
// at his spot as placed)
const BACK: [number, number] = [0, 0];
/** getting off: his legs swung out over the side, then up off the basket's edge (perch to rise, rise to stood), s */
const SWING = 1.1;
const RISE = 0.75;
const STAND = 0.75;
/** the basket (the sled's frame: x forward, y up, z to its right): his seat (the file's origin under the sit, its hips
 *  0.25 m behind it: on the skin at x -0.045 as the sled's own Jack sits), and where he sits on its edge, facing out,
 *  his feet on the ice (the file's origin under the perch: its hips 0.42 m behind it, over the bag's edge) */
const SEAT_X = 0.205;
const PERCH: [number, number] = [0.05, 0.6];
/** the set-up: the folded tripod from his hand to its place, its legs out and run out, folding: s */
const PUT = 1.1;
const OPEN = 2.8;
const FOLD = 2.4;
/** at the camera: framing (live view on the screen), then the shutter; the exposure; after it, watching */
const FRAME = 2.6;
const EXPOSE = 9;
const WATCH = 16;
/** the jump under the door: the eye within this of his eye */
const JUMP_NEAR = 3;
/** THE SLED RIDE (November 7 night; orchestrator-8 for Jack, after Wyoming's M25: a "Where I stood" click jumped the
 *  team out of view and had him at his tripod 4.6 s later, so nobody saw him get off the sled: "I like the idea that I
 *  get off and I walk over", his morning review). With the team seen in the last RIDE_RECENT_MS the visit rides with
 *  it at its own pace, never sped up and never jumped: the eye on the runners behind the basket where the musher
 *  stands, over his right shoulder (RUNNERS: in the sled's frame, x ahead, up, z its right), RUN_LOOK metres ahead past him and the dogs,
 *  the sled's heading smoothed over RUN_TAU seconds and the horizon level; the team sets off at once if it was still
 *  resting. When it has pulled up and he swings his legs out, the eye steps off over STEP_OFF_S to OFFSIDE (beside the
 *  basket's front on the ice, across from the shore: metres ahead, out, up), looking at the middle between the basket and his
 *  tripod's place, and watches him get off, walk up the shore and stand the tripod up; as he frames, the visit goes on
 *  to its stop and his eye as ever. With the team not seen lately, the flight goes to OFFSIDE as the watch, and on its
 *  first frame with none of the story in view the team is at its stop with him in the basket, just pulled up (hide at
 *  PULLED), a cut nobody sees; he gets off as the eye lands. ?visitride=off: the jump to his tripod as before. */
const RIDE_RECENT_MS = 10000;
const RUNNERS: V3 = [-2.9, 2.55, 0.6];
const RUN_LOOK = 16;
const RUN_LOOK_UP = 0.4;
const RUN_FOV = 50;
const RUN_TAU = 0.5;
const STEP_OFF_S = 2.6;
const OFFSIDE: V3 = [1.2, 5.5, 2.4];
const OFFSIDE_FOV = 46;
/** the watch's story seconds as the team has just pulled up (a clock of the watch's own, far past any the story has
 *  run: the visit leads it from the cut) */
const PULLED = 100000;
/** on the way over: the sled's Jack gives the seat to his figure once a seated man is under this share of the window's
 *  half height (about 21 CSS px of a 1200 px window), or the sled is this near its stop, m */
const SWAP_NDC = 0.035;
const SWAP_STOP = 5;
/** the door's own reach (photographer.ts DOOR_NEAR): inside it, he is not drawn */
const DOOR_NEAR = 2;
/** the file's poses that carry the kit (or bend to it at its place), whose camera frames set it */
const HELD = ['sit', 'perch', 'rise', 'carry', 'stoop', 'frame'] as const;
type Held = (typeof HELD)[number];

type Act =
  | 'ride' | 'cross' | 'swing' | 'rise' | 'stand' | 'up' | 'put' | 'open' | 'frame' | 'back' | 'expose' | 'watch'
  | 'toset' | 'fold' | 'lift' | 'down' | 'sitdown' | 'perch' | 'swingin';

export interface JackSled {
  readonly way: SledWay;
  update(dt: number, t: number): void;
  /** a click on the ice; true if the team was sent at once */
  click(): boolean;
}

/** Before the photographer touch makes him (def.ts build): his clip to the island's stage, as the team's (dogs.ts
 *  onStage), for the rides he takes in the basket out over the slab's edge. */
export function prepareSeat(world: { userData: Record<string, unknown> }, half: number): { clipped: true } {
  world.userData.photographerMask = onStage(half);
  return { clipped: true };
}

type M4 = Matrix4;
const ease = (x: number): number => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const angleTo = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export function createJackSled(ctx: IslandContext, terrain: Terrain, team: Dogs, way0: SledWay, _prep: { clipped: true }): JackSled {
  // (the stop needs the team's route: without one, as on a grown cut, he is swapped out of view)
  const way: SledWay = way0 === 'stop' && team.stopMatrix ? 'stop' : 'swap';
  let ph: Photographer | null = null;
  const findHim = (): Photographer | null => {
    if (ph) return ph;
    const p = (globalThis as unknown as { __photographer?: Photographer }).__photographer;
    let o = p?.root as { parent?: unknown } | undefined;
    while (o && o !== ctx.world) o = o.parent as { parent?: unknown } | undefined;
    if (p && o === ctx.world) ph = p;
    return ph;
  };
  const drive: PhotographerDrive = { shown: 0, body: new Matrix4(), kit: new Matrix4(), fold: 0, pose: {}, screen: 1, feet: [0, 0, 0] };

  // ---- what the eye sees
  const frustum = new Frustum(), pv = new Matrix4(), sphere = { center: new Vector3(), radius: 1 };
  let frustumAt = -1;
  const inView = (x: number, y: number, z: number, r: number): boolean => {
    const cam = ctx.camera;
    if (frustumAt !== frameNo) {
      frustumAt = frameNo;
      cam.updateMatrixWorld();
      pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      frustum.setFromProjectionMatrix(pv);
    }
    sphere.center.set(x, y, z);
    sphere.radius = r;
    return frustum.intersectsSphere(sphere as never);
  };
  const vS = new Vector3();
  /** the team seen: its sled, its middle and its leaders, each a sphere round them */
  const teamSeen = (m: Matrix4): boolean => {
    for (const x of [0, 4.5, 9]) {
      vS.set(x, 0.8, 0).applyMatrix4(m);
      if (inView(vS.x, vS.y, vS.z, 1.9)) return true;
    }
    return false;
  };
  /** the basket so small in the window that the sled's own Jack and his figure, both seated with the camera at the
   *  eye, are one (a seated man under SWAP_NDC of the window's half height); and the sled within SWAP_STOP of its stop */
  const vB = new Vector3(), vT = new Vector3();
  const basketSmall = (m: Matrix4): boolean => {
    vB.set(0.2, 0.9, 0).applyMatrix4(m);
    const d = ctx.camera.position.distanceTo(vB);
    return (1.3 * ctx.camera.projectionMatrix.elements[5]) / Math.max(0.1, d) < SWAP_NDC;
  };
  const nearStop = (m: Matrix4): boolean => {
    const st = team.stopMatrix;
    if (!st) return false;
    vB.setFromMatrixPosition(m);
    vT.setFromMatrixPosition(st);
    return Math.hypot(vB.x - vT.x, vB.z - vT.z) < SWAP_STOP;
  };
  /** his spot seen: in view, and not under the door (the eye inside his own: nothing of him is drawn there), under a
   *  descent or a locked flight (the "Where I stood" visit's last step ends at his eye as Enter's does) */
  const eyeW = new Vector3();
  const spotSeen = (p: Photographer): boolean => {
    const [x, y, z] = p.at.feet;
    eyeW.set(...p.at.eye);
    if ((ctx.descent > 0 || ctx.rig.locked) && ctx.camera.position.distanceTo(eyeW) < DOOR_NEAR) return false;
    return inView(x, y + 0.9, z, 1.3);
  };

  // ---- frames: the photographer's root (his feet as placed at the origin, +z his heading, +x his left), the sled's
  const rootInv = new Matrix4();
  const toRoot = (p: Photographer, w: Vector3): Vector3 => { rootInv.copy(p.root.matrixWorld).invert(); return w.applyMatrix4(rootInv); };
  const toWorld = (p: Photographer, l: Vector3): Vector3 => l.applyMatrix4(p.root.matrixWorld);
  const Y = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1);
  /** his body in the sled's frame, the file's origin at (x, 0, z) facing `yaw` (0 along the sled's z), into the root's */
  const onSled = (p: Photographer, sledM: M4, x: number, z: number, yaw: number, out: M4): M4 => {
    out.compose(new Vector3(x, 0, z), new Quaternion().setFromAxisAngle(Y, yaw), one);
    rootInv.copy(p.root.matrixWorld).invert();
    return out.premultiply(sledM).premultiply(rootInv);
  };
  /** which side of the basket the shore is on (+1 its right, -1 its left), at the stop */
  const shoreSide = (sledM: M4): number => {
    const a = new Vector3(0.25, 0, 0.95).applyMatrix4(sledM), b = new Vector3(0.25, 0, -0.95).applyMatrix4(sledM);
    return terrain.shoreAt(a.x, a.z) > terrain.shoreAt(b.x, b.z) ? 1 : -1;
  };

  // ---- the file's frames for the kit: the camera in each pose, in his frame; at rest it stands as placed
  const frames = new Map<string, Matrix4>();
  const frameOf = (p: Photographer, k: string): Matrix4 | null => {
    let m = frames.get(k);
    if (m) return m;
    const f = p.figure.camera[k];
    if (!f) return null;
    m = new Matrix4().set(
      f.x[0], f.y[0], f.z[0], f.origin[0],
      f.x[1], f.y[1], f.z[1], f.origin[1],
      f.x[2], f.y[2], f.z[2], f.origin[2],
      0, 0, 0, 1,
    );
    frames.set(k, m);
    return m;
  };
  /** where he stands at the camera to frame it (and stoops to stand it up): his feet (root frame) and heading, so
   *  that the file's `frame` camera, in his frame, is the camera as placed */
  const frameAt = (p: Photographer): { x: number; z: number; yaw: number } | null => {
    const r = p.figure.camera.rest, f = p.figure.camera.frame;
    if (!r || !f) return null;
    const yaw = Math.atan2(r.z[0], r.z[2]) - Math.atan2(f.z[0], f.z[2]);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return { x: r.origin[0] - (f.origin[0] * c + f.origin[2] * s), z: r.origin[2] - (-f.origin[0] * s + f.origin[2] * c), yaw };
  };

  // ---- THE SLED RIDE (above): the story's own clock (the visit may lead it), when the team was last seen, when he
  // came to frame, the sled's smoothed heading, and whether the visit asked the team off
  let storyT = 0;
  let ledT: number | null = null;
  let seenMs = -Infinity;
  let tFrame = Infinity;
  let runYaw: number | null = null;
  /** the watch's cut: he waits in the basket until the watch opens (the story's clock at PULLED) */
  let pulledWait = false;
  /** the story's clock as the eye began to step off the runners (-1: not yet) */
  let stepAt = -1;

  // ---- the story's state
  let act: Act = 'ride';
  let since = 0;
  let unlocked = 0;
  let setOff = false;
  let leave = false;
  let frameNo = 0;
  /** the photographer's figure has the basket (from the team's first time off the slab): the sled's own Jack is gone */
  let seated = false;
  /** the shore's side of the basket at this stop */
  let side = 1;
  // his body (root frame): place and heading; the kit's blend from his hands (0) to its place (1); the tripod's fold
  const at = new Vector3(), from = new Vector3(), to = new Vector3(), stood = new Vector3();
  let yaw = 0, yaw0 = 0, kitOn = 0, kitOn0 = 0, fold = 1, fold0 = 1, shown = 0, screen = 1;
  let strideAt = 0, walking = 0;
  let cycle = 0;
  /** his poses this frame (the file's motions): the story's, and at the tripod his loop's raise, turn, look, shift */
  const w: Record<string, number> = {};
  const w0: Record<string, number> = {};
  const setPose = (o: Record<string, number>): void => { for (const k of Object.keys(w)) delete w[k]; Object.assign(w, o); };
  /** seconds the team has stood at its stop */
  let stopFor = 0;
  const go = (a: Act): void => {
    act = a;
    since = 0;
    if (a === 'frame' && tFrame === Infinity) tFrame = storyT;
    // (the eye's step off the runners runs from his swing, or his rise where the screen door had the seat, on its own clock)
    if (a === 'ride') stepAt = -1;
    else if ((a === 'swing' || a === 'rise') && stepAt < 0) stepAt = storyT;
    if (a === 'toset' || a === 'fold' || a === 'swing' || a === 'cross') tFrame = Infinity;
    from.copy(at);
    yaw0 = yaw;
    kitOn0 = kitOn;
    fold0 = fold;
    for (const k of Object.keys(w0)) delete w0[k];
    Object.assign(w0, w);
  };
  /** the pose from where the act began (w0) toward `o`, by u (0..1) */
  const blendTo = (o: Record<string, number>, u: number): void => {
    const keys = new Set([...Object.keys(w0), ...Object.keys(o)]);
    const out: Record<string, number> = {};
    for (const k of keys) out[k] = (w0[k] ?? 0) * (1 - u) + (o[k] ?? 0) * u;
    setPose(out);
  };
  /** a walk from `from` to `to`: true when there; his heading along it, turning to `face` over the last half metre */
  const walkTo = (dt: number, face: number | null): boolean => {
    const d = to.clone().sub(from);
    const len = Math.hypot(d.x, d.z);
    const T = Math.max(0.6, len / PACE);
    const u = Math.min(1, since / T);
    // (easing in and out of the stride over its first and last 0.4 s)
    const k = ease(since / 0.4) * ease((T - since) / 0.4);
    at.lerpVectors(from, to, u * u * (3 - 2 * u) * 0.25 + u * 0.75);
    walking = len > 0.05 ? k : 0;
    strideAt += (dt * PACE * walking * Math.PI) / STRIDE;
    const along = Math.atan2(d.x, d.z);
    const left = Math.max(0, len * (1 - u));
    const want = face === null || left > 0.5 ? along : face;
    yaw += angleTo(yaw, len > 0.05 ? want : face ?? yaw) * Math.min(1, dt * 5);
    if (u >= 1 && face !== null) yaw += angleTo(yaw, face) * Math.min(1, dt * 8);
    return u >= 1 && (face === null || Math.abs(angleTo(yaw, face)) < 0.03);
  };

  const atTripod = (): boolean => act === 'frame' || act === 'back' || act === 'expose' || act === 'watch';
  /** THE HIDE: him at his tripod at once, the team at its stop, if none of it is in view (the team where it is and at
   *  its stop, him where he is unless the door has him out, his spot) */
  const hideNow = (p: Photographer): boolean => {
    if (atTripod()) return true;
    frustumAt = -1;
    eyeW.set(...p.at.eye);
    if (spotSeen(p) || teamSeen(team.sledMatrix) || (way === 'stop' && team.stopMatrix && teamSeen(team.stopMatrix))) return false;
    const inDoor = (ctx.descent > 0 || ctx.rig.locked) && ctx.camera.position.distanceTo(eyeW) < DOOR_NEAR;
    const f = drive.feet;
    if (shown > 0 && f && !inDoor && inView(f[0], f[1] + 0.9, f[2], 1.3)) return false;
    if (way === 'stop' && !team.phase().stop) team.park();
    standBack();
    leave = false;
    return true;
  };
  /** at his tripod now, standing back from it with the photograph on its screen (the swap, and the jump) */
  const standBack = (): void => {
    at.set(BACK[0], 0, BACK[1]);
    yaw = 0; kitOn = 1; fold = 0; shown = 1; screen = 1; walking = 0; seated = false;
    setPose({ raise: 1 });
    go('watch');
  };

  const bodyM = new Matrix4(), kitM = new Matrix4(), q = new Quaternion();
  const handK = new Matrix4(), placedK = new Matrix4(), mix = new Matrix4(), restInv = new Matrix4();
  const feetW = new Vector3();
  const pa = new Vector3(), pb = new Vector3(), qa = new Quaternion(), qb = new Quaternion(), sc = new Vector3();
  const ax = new Vector3(), ay = new Vector3(), az = new Vector3(), o3 = new Vector3();
  const seatM = new Matrix4(), perchM = new Matrix4();
  /** the camera's frame in his hands: the held poses' frames, weighted by their share of his pose, into a matrix */
  const heldFrame = (p: Photographer, out: M4): boolean => {
    let sum = 0;
    o3.set(0, 0, 0); ay.set(0, 0, 0); az.set(0, 0, 0);
    for (const k of HELD as readonly Held[]) {
      const wk = w[k] ?? 0;
      const f = wk > 0 ? frameOf(p, k) : null;
      if (!f) continue;
      const e = f.elements;
      o3.x += e[12] * wk; o3.y += e[13] * wk; o3.z += e[14] * wk;
      ay.x += e[4] * wk; ay.y += e[5] * wk; ay.z += e[6] * wk;
      az.x += e[8] * wk; az.y += e[9] * wk; az.z += e[10] * wk;
      sum += wk;
    }
    if (sum < 1e-4) return false;
    o3.multiplyScalar(1 / sum);
    az.normalize();
    ax.crossVectors(ay, az).normalize();
    ay.crossVectors(az, ax);
    out.makeBasis(ax, ay, az).setPosition(o3);
    return true;
  };
  /** the hand-held kit (bodyM x the held frame x the camera as placed, inverted) blended toward its place by u */
  const kitBetween = (p: Photographer, u: number): void => {
    const H = p.tripod;
    placedK.makeTranslation(0, -(H.placed - H.folded) * fold, 0);
    if (!heldFrame(p, mix)) { kitM.copy(placedK); return; }
    restInv.copy(frameOf(p, 'rest') ?? new Matrix4()).invert();
    handK.multiplyMatrices(bodyM, mix).multiply(restInv);
    if (u <= 0) { kitM.copy(handK); return; }
    if (u >= 1) { kitM.copy(placedK); return; }
    handK.decompose(pa, qa, sc);
    placedK.decompose(pb, qb, sc);
    kitM.compose(pa.lerp(pb, u), qa.slerp(qb, u), one);
  };
  /** the walk's keys at his stride's phase, on what he is doing (`base`: carry, or nothing) */
  const walkKeys = (base: Record<string, number>): Record<string, number> => {
    const o = { ...base };
    if (walking <= 0) return o;
    const ph4 = (((strideAt / (Math.PI / 2)) % 4) + 4) % 4;
    const i = Math.floor(ph4), u = ph4 - i;
    o[`walk${i}`] = (o[`walk${i}`] ?? 0) + walking * (1 - u);
    o[`walk${(i + 1) % 4}`] = (o[`walk${(i + 1) % 4}`] ?? 0) + walking * u;
    return o;
  };

  const update = (dt: number, t: number): void => {
    void t;
    frameNo++;
    const p = findHim();
    if (!p) {
      // no photographer: he rides
      team.seat(0);
      return;
    }
    if (!p.drive) p.drive = drive;
    const story = !!p.figure.camera.sit && !!frameAt(p);
    // (the eye the visitor's: not under the film, a descent or a locked flight)
    if (ctx.rig.locked || ctx.descent > 0) unlocked = 0;
    else unlocked += dt;
    since += dt;
    const sledM = team.sledMatrix;
    const ph_ = team.phase();
    storyT = ledT ?? storyT + dt;
    if (ctx.descent === 0 && teamSeen(sledM)) seenMs = performance.now();
    {
      const e = sledM.elements, y = Math.atan2(e[0], e[2]);
      runYaw = runYaw === null ? y : runYaw + angleTo(runYaw, y) * (1 - Math.exp(-dt / RUN_TAU));
    }
    // (his wait in the basket ends SETTLE before the watch opens, so he swings out as the eye lands: seen from the side,
    // the seated pose's legs lie out over the load)
    if (pulledWait && storyT >= PULLED - SETTLE) pulledWait = false;
    stopFor = ph_.stop && ph_.state === 'rest' && !pulledWait ? stopFor + dt : 0;
    const FA = frameAt(p) ?? { x: 0, z: 0, yaw: 0 };

    // the jump under the door (both ways): Enter's descent, on its first frame with none of the story in view; a locked
    // flight (the visit's step, where its flight could not) as the eye comes to his
    eyeW.set(...p.at.eye);
    const arriving = ctx.descent > 0 || (ctx.rig.locked && ctx.camera.position.distanceTo(eyeW) < JUMP_NEAR);
    if (arriving && !atTripod()) hideNow(p);

    // where he is on the sled: seated, or on the basket's edge facing the shore
    let onBasket: 'seat' | 'edge' | 'swing' | null = null;
    if (way === 'swap' && act === 'ride') {
      // in the basket until neither it nor his spot is in view (and never under the film)
      if (unlocked > 0.3 && !spotSeen(p) && !teamSeen(sledM)) standBack();
    } else {
      switch (act) {
        case 'ride':
          // (the sled's own Jack, the film's, has the seat until the team is first off the slab, or on its way over
          // (dogs.ts findOver) until the sled is out of the eye's view or too small in it to tell the two apart, at the
          // latest as it slows for the stop; then the photographer's figure, in the same pose)
          if (!seated && story && (ph_.state === 'away' || (ph_.over && (!teamSeen(sledM) || basketSmall(sledM) || nearStop(sledM))))) seated = true;
          shown = seated ? 1 : 0;
          kitOn = 0; fold = 1; walking = 0;
          setPose({ sit: 1 });
          onBasket = 'seat';
          if (!setOff && unlocked > SET_OFF && ph_.state === 'rest' && !ph_.stop) setOff = team.go();
          if (stopFor > SETTLE) {
            side = shoreSide(sledM);
            if (seated) go('swing');
            else {
              // (the sled's Jack still has the seat: he crosses to the basket's edge by the screen door)
              setPose({ perch: 1 });
              onBasket = 'edge';
              go('cross');
            }
          }
          break;
        case 'cross':
          shown = ease(since / CROSS);
          setPose({ perch: 1 });
          onBasket = 'edge';
          if (since >= CROSS) { shown = 1; go('rise'); }
          break;
        case 'swing':
          // his legs out over the basket's side, turned out to the shore, onto its edge
          blendTo({ perch: 1 }, ease(since / SWING));
          onBasket = 'swing';
          if (since >= SWING) go('rise');
          break;
        case 'rise':
          blendTo({ rise: 1 }, ease(since / RISE));
          onBasket = 'edge';
          if (since >= RISE) go('stand');
          break;
        case 'stand':
          blendTo({ carry: 1 }, ease(since / STAND));
          onBasket = 'edge';
          if (since >= STAND) { to.set(FA.x, 0, FA.z); go('up'); }
          break;
        case 'up':
          if (leave) { to.copy(stood); go('down'); break; }
          setPose(walkKeys({ carry: 1 }));
          if (walkTo(dt, FA.yaw)) go('put');
          break;
        case 'put':
          // the folded tripod down to its place, his hands on it, bent over it
          kitOn = kitOn0 + (1 - kitOn0) * ease(since / PUT);
          blendTo({ stoop: 1 }, ease(since / (PUT * 0.85)));
          if (leave) { go('lift'); break; }
          if (since >= PUT) go('open');
          break;
        case 'open':
          // the legs out and run out, the camera rising into his hands as he straightens to it
          fold = fold0 * (1 - ease(since / OPEN));
          blendTo({ frame: 1 }, ease((since - OPEN * 0.15) / (OPEN * 0.85)));
          if (leave) { go('fold'); break; }
          if (since >= OPEN) go('frame');
          break;
        case 'frame':
          setPose({ frame: 1 });
          // live view while he frames, then the shutter: the screen goes dark for the exposure
          screen = since < FRAME ? 1 : 0;
          if (since >= FRAME) { to.set(BACK[0], 0, BACK[1]); cycle++; go('back'); }
          break;
        case 'back': {
          // a step back from it to his stand, his hands off the camera, looking up into the sky
          screen = 0;
          const u = ease(since / 1.1);
          const done = walkTo(dt, 0);
          setPose(walkKeys({ frame: (w0.frame ?? 0) * (1 - u), raise: u }));
          if (done && since > 1.1) go('expose');
          break;
        }
        case 'expose':
          screen = 0;
          setPose({ raise: 1 });
          if (leave) { to.set(FA.x, 0, FA.z); go('toset'); break; }
          if (since >= EXPOSE) go('watch');
          break;
        case 'watch':
          // the photograph, lit on the screen; he watches the sky, looking round and down to it
          screen = 1;
          setPose({ raise: 1, turn: way === 'stop' ? 0.25 * Math.sin(since * 0.35) : 0, look: 0.5 - 0.5 * Math.cos(Math.min(1, Math.max(0, (since - 6) / 4)) * Math.PI * 2), shift: 0.5 + 0.5 * Math.sin(since * 0.21) });
          if (leave) { to.set(FA.x, 0, FA.z); go('toset'); break; }
          if (since >= WATCH) { to.set(FA.x, 0, FA.z); go('toset'); }
          break;
        case 'toset': {
          // in to the camera (for the next frame, or to fold it)
          screen = 1;
          const u = ease(since / 1.1);
          const done = walkTo(dt, FA.yaw);
          setPose(walkKeys({ raise: (w0.raise ?? 0) * (1 - u), frame: u }));
          if (done && since > 1.1) go(leave ? 'fold' : 'frame');
          break;
        }
        case 'fold':
          // the legs in, the camera coming down in his hands as he bends with it
          fold = fold0 + (1 - fold0) * ease(since / FOLD);
          blendTo({ stoop: 1 }, ease(since / (FOLD * 0.9)));
          if (since >= FOLD) go('lift');
          break;
        case 'lift':
          kitOn = kitOn0 * (1 - ease(since / PUT));
          blendTo({ carry: 1 }, ease((since - PUT * 0.15) / (PUT * 0.85)));
          if (since >= PUT) { to.copy(stood); go('down'); }
          break;
        case 'down':
          // back down to the basket, turning to sit on its edge
          setPose(walkKeys({ carry: 1 }));
          if (walkTo(dt, perchYaw(p, sledM))) go('sitdown');
          break;
        case 'sitdown':
          blendTo({ rise: 1 }, ease(since / STAND));
          onBasket = 'edge';
          if (since >= STAND) go('perch');
          break;
        case 'perch':
          blendTo({ perch: 1 }, ease(since / RISE));
          onBasket = 'edge';
          if (since >= RISE) go('swingin');
          break;
        case 'swingin':
          blendTo({ sit: 1 }, ease(since / SWING));
          onBasket = 'swing';
          if (since >= SWING) {
            seated = true;
            leave = false;
            go('ride');
            team.go();
          }
          break;
      }
    }

    // ---- his body: on the basket (seated, on its edge, or swinging between), or on the snow
    const off = act !== 'ride';
    const perchYawNow = perchYaw(p, sledM);
    if (onBasket) {
      // the seat and the edge in the root's frame; between, about his hips (the file's hips: the sit's 0.25 m and the
      // perch's 0.42 m behind its origin), turned from along the sled to facing out
      onSled(p, sledM, SEAT_X, 0, Math.PI / 2, seatM);
      onSled(p, sledM, PERCH[0], side * PERCH[1], side > 0 ? 0 : Math.PI, perchM);
      if (onBasket === 'seat') bodyM.copy(seatM);
      else if (onBasket === 'edge') bodyM.copy(perchM);
      else {
        const u = Math.min(1, Math.max(0, (w.perch ?? 0) / Math.max(1e-4, (w.perch ?? 0) + (w.sit ?? 0))));
        const back = 0.25 + (0.42 - 0.25) * u;
        // (the hips' point in the sled's frame, and his heading in it, each between)
        const hx = -0.045 + (PERCH[0] - -0.045) * u, hz = side * (PERCH[1] - 0.42) * u;
        const yS = Math.PI / 2, yP = side > 0 ? 0 : Math.PI;
        const yw = yS + angleTo(yS, yP) * u;
        const ox = hx - Math.sin(yw) * -back, oz = hz - Math.cos(yw) * -back;
        onSled(p, sledM, ox, oz, yw, bodyM);
      }
      // (his place on the snow when he steps off: where the edge stands him, read back into the root's frame)
      if (onBasket === 'edge') {
        stood.setFromMatrixPosition(perchM).setY(0);
        if (act !== 'sitdown' && act !== 'perch') { at.copy(stood); yaw = perchYawNow; }
      }
    } else {
      q.setFromAxisAngle(Y, yaw);
      const yl = terrain.heightAt(...xzOf(toWorld(p, feetW.copy(at)))) - p.at.feet[1];
      bodyM.compose(new Vector3(at.x, yl, at.z), q, one);
    }
    drive.body = bodyM;

    // ---- to the figure, the kit and the basket
    team.seat(way === 'swap' ? (off ? 1 : 0) : seated || off ? 1 : 0);
    drive.shown = way === 'swap' ? (off ? 1 : 0) : shown;
    // the kit: in his hands (the held poses' frames), or at its place, lowered by its fold
    kitBetween(p, kitOn);
    drive.kit = kitM;
    drive.fold = fold;
    drive.pose = { ...w };
    drive.screen = screen;
    drive.away = !atTripod();
    feetW.setFromMatrixPosition(bodyM);
    toWorld(p, feetW);
    drive.feet = [feetW.x, onBasket ? terrain.heightAt(feetW.x, feetW.z) : feetW.y, feetW.z];
  };
  const xzOf = (v: Vector3): [number, number] => [v.x, v.z];
  /** his heading (root frame) sat on the basket's edge, facing out to the shore */
  const perchYaw = (p: Photographer, sledM: M4): number => {
    onSled(p, sledM, PERCH[0], side * PERCH[1], side > 0 ? 0 : Math.PI, perchM);
    const e = perchM.elements;
    return Math.atan2(e[8], e[10]);
  };

  // ---- THE SLED RIDE's eyes (above): on the runners now; stepped off to the side once he gets off; OFFSIDE itself
  const vR = new Vector3(), vT2 = new Vector3(), vO = new Vector3();
  /** OFFSIDE from the sled's stop: the eye and the point it looks at (the basket and his tripod's place, between) */
  const offside = (p: Photographer, m: M4): { eye: V3; target: V3; fov: number } => {
    const sd = shoreSide(m);
    vO.set(OFFSIDE[0], 0, -sd * OFFSIDE[1]).applyMatrix4(m);
    const g = terrain.heightAt(vO.x, vO.z);
    const FA = frameAt(p) ?? { x: 0, z: 0, yaw: 0 };
    vT2.set(FA.x, 0, FA.z);
    toWorld(p, vT2);
    vR.set(0.2, 0, 0).applyMatrix4(m);
    const tx = (vT2.x + vR.x) / 2, tz = (vT2.z + vR.z) / 2;
    return { eye: [vO.x, Math.max(g + OFFSIDE[2], p.at.feet[1] + 1.2), vO.z], target: [tx, terrain.heightAt(tx, tz) + 0.9, tz], fov: OFFSIDE_FOV };
  };
  const rideEye = (): { eye: V3; target: V3; fov: number } => {
    const p = findHim();
    const m = team.sledMatrix;
    const e = m.elements;
    const yaw = runYaw ?? Math.atan2(e[0], e[2]);
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
    const sx = e[12], sz = e[14], sy = terrain.heightAt(sx, sz);
    const ex = sx + fx * RUNNERS[0] + rx * RUNNERS[2], ez = sz + fz * RUNNERS[0] + rz * RUNNERS[2];
    const ey = Math.max(sy + RUNNERS[1], terrain.heightAt(ex, ez) + 1.5);
    const run = { eye: [ex, ey, ez] as V3, target: [ex + fx * RUN_LOOK, sy + RUN_LOOK_UP, ez + fz * RUN_LOOK] as V3, fov: RUN_FOV };
    // (stepped off: from his swing out over the basket's side, eased to OFFSIDE; the view's heading and pitch eased)
    const k = stepAt >= 0 ? ease((storyT - stepAt) / STEP_OFF_S) : 0;
    if (k <= 0 || !p) return run;
    const o = offside(p, team.stopMatrix ?? m);
    const eye: V3 = [run.eye[0] + (o.eye[0] - run.eye[0]) * k, run.eye[1] + (o.eye[1] - run.eye[1]) * k, run.eye[2] + (o.eye[2] - run.eye[2]) * k];
    const h0 = Math.atan2(run.target[0] - run.eye[0], run.target[2] - run.eye[2]);
    const p0 = Math.atan2(run.target[1] - run.eye[1], Math.hypot(run.target[0] - run.eye[0], run.target[2] - run.eye[2]));
    const h1 = Math.atan2(o.target[0] - o.eye[0], o.target[2] - o.eye[2]);
    const p1 = Math.atan2(o.target[1] - o.eye[1], Math.hypot(o.target[0] - o.eye[0], o.target[2] - o.eye[2]));
    const h = h0 + angleTo(h0, h1) * k, pt = p0 + (p1 - p0) * k, cp = Math.cos(pt);
    return { eye, target: [eye[0] + Math.sin(h) * cp * 10, eye[1] + Math.sin(pt) * 10, eye[2] + Math.cos(h) * cp * 10], fov: RUN_FOV + (o.fov - RUN_FOV) * k };
  };
  /** the watch's cut (hide at PULLED, the team not seen lately): the team at its stop with him in the basket, just
   *  pulled up, if none of it is in view */
  const pullUp = (p: Photographer, at: number): boolean => {
    frustumAt = -1;
    if (way !== 'stop' || !team.stopMatrix) return false;
    if (act !== 'ride' && act !== 'cross') return false;
    if (spotSeen(p) || teamSeen(team.sledMatrix) || teamSeen(team.stopMatrix)) return false;
    team.park();
    setOff = true;
    seated = true;
    shown = 1;
    pulledWait = true;
    storyT = at;
    return true;
  };

  // for the visit (touches/visit-story.ts)
  const rideOn = way === 'stop' && !!team.stopMatrix && ctx.query.get('visitride') !== 'off';
  setVisitStory(ctx, {
    away: () => { const p = findHim(); return !!p && p.drive === drive && !atTripod(); },
    hide: (at) => { const p = findHim(); return !!p && (at === undefined ? hideNow(p) : pullUp(p, at)); },
    ...(rideOn ? {
      watch: {
        clock: () => storyT,
        from: PULLED,
        done: () => tFrame,
        raise: () => tFrame,
        view: () => { const p = findHim(); return p ? offside(p, team.stopMatrix ?? team.sledMatrix) : rideEye(); },
        lead: (at: number | null) => { ledT = at; if (at !== null) storyT = at; },
        recent: () => performance.now() - seenMs < RIDE_RECENT_MS,
        ride: () => rideEye(),
        rideOwn: true,
        rideNow: true,
        seat: () => {
          // (the visit rides now: the team off at once if it still rests where the film left it)
          const ph_ = team.phase();
          if (!setOff && ph_.state === 'rest' && !ph_.stop) setOff = team.go();
        },
      },
    } : {}),
  });

  // for the checks: window.__sled
  if (typeof window !== 'undefined') {
    (window as unknown as { __sled?: unknown }).__sled = {
      way,
      state: () => ({ act, since: +since.toFixed(2), leave, cycle, seated, shown: +shown.toFixed(2), fold: +fold.toFixed(2), kitOn: +kitOn.toFixed(2), screen, walking: +walking.toFixed(2), pose: Object.fromEntries(Object.entries(w).map(([k, v]) => [k, +v.toFixed(2)])), at: at.toArray().map((v) => +v.toFixed(3)), team: team.phase() }),
      /** his body's place and the tripod's legs, in the world: for the distances of him to the legs */
      world: () => {
        const p = findHim();
        if (!p) return null;
        const wv = new Vector3().setFromMatrixPosition(bodyM);
        toWorld(p, wv);
        const legs: number[] = [];
        p.parts.kit.traverse((o) => {
          if (!/^tripod-leg-\d$/.test(o.name)) return;
          const h = new Vector3(); o.getWorldPosition(h);
          const b = new Box3().setFromObject(o, true);
          const f = new Vector3((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2);
          let least = Infinity;
          for (let i = 0; i <= 20; i++) { const u = i / 20; least = Math.min(least, Math.hypot(h.x + (f.x - h.x) * u - wv.x, h.z + (f.z - h.z) * u - wv.z)); }
          legs.push(+least.toFixed(3));
        });
        const lens = new Vector3(...p.at.lens);
        return { feet: wv.toArray().map((v) => +v.toFixed(3)), legs, lensFromFeet: +Math.hypot(lens.x - wv.x, lens.z - wv.z).toFixed(3), frameAt: frameAt(p) };
      },
      seen: () => { const p = findHim(); return p ? { spot: spotSeen(p), team: teamSeen(team.sledMatrix), stop: team.stopMatrix ? teamSeen(team.stopMatrix) : null } : null; },
      leave: () => { leave = true; },
      /** the team at its stop at once (the checks: the story from his getting off) */
      park: () => team.park(),
      /** the photographer's figure in the basket now (the checks: as after the team's first time off the slab) */
      seat: () => { seated = true; },
      /** at his tripod now, standing back (the checks: the figure as the photograph has him) */
      stand: () => { standBack(); },
    };
  }

  return {
    way,
    update,
    click() {
      const p = findHim();
      if (!p || way === 'swap' || act === 'ride') return team.run();
      // off the sled: the call to go; he packs up first, and the team goes once he is aboard
      if (act !== 'down' && act !== 'sitdown' && act !== 'perch' && act !== 'swingin') leave = true;
      return false;
    },
  };
}
