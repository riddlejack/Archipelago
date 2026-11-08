// Jack off his horse and to his camera (November 7; Jack's morning review, section 3: "either we need to have the
// horses come up and then I get off the horse and then take the picture, which might have happened given that the
// shrubbery is in the shot ... presumably, like the horses should come along, I should get off the horse, take the
// picture, and then the horses maybe stop there for the where I stood thing").
//
// The file's story (ride-story.ts, riders.ts THE STORY) brings his family back along the crest and halts it with his
// horse on the trail behind the place he stood. He rides in the file as one of its riders (riders.ts draws him) until
// his horse is first out of the eye's view after the island is the visitor's (never under the intro film, a descent or
// a locked flight); from then the photographer's figure (touches/photographer.ts, driven here through
// Photographer.drive, as abisko/jack-sled.ts drives him) rides in the saddle in his place (story.setJack(0)), its seat
// on the horse's back as the walk's bones carry it (story.jack), so nothing of him changes in view. SETTLE after the
// halt he gets off on the near side (photographer-wyoming.glb's ride poses, pipeline/photographer_figure.py RIDE: up
// in the near stirrup with his left hand on the horn, the right leg back over the croup, down onto his right foot,
// the left out of the stirrup), walks the few metres to his spot with the camera before his chest (walk0..walk3 from
// `raise`), turns to the view and lifts the camera to his eye: from there he is the photographer as before (the drive
// let go: his loop). His family stays mounted and the horses stand.
//
// Everything after the swap is a function of the story's clock (riders.ts story.clock: the island's, held or not), so
// ?t= and __riders.hold show him where the story has him then; an address that opens past the halt (?t=120) has him
// in the saddle's place from the first frame (nothing of the file's rider was seen).
//
// THE DOOR AND THE VISIT. Enter's descent and the "Where I stood" visit end at his camera's eye. Enter: on the first
// frame of the descent with none of the story in view (the file where it is and where it stands at the end, him where
// he is and his spot), it is at its end at once: the file standing, him at his camera (hide): a cut nobody sees, as
// Abisko's sled's; failing that, when the eye comes within JUMP_NEAR of his eye with none of it in view. The visit
// (touches/visit.ts, touches/visit-story.ts) watches the ending instead (November 7, his words: "the horses should
// come along, I should get off the horse, take the picture"; "I like the idea that I get off and I walk over"): on the
// first frame of its flight with none of the story in view, the story is put WATCH_LEAD seconds before the halt in step
// with the flight, which lands on THE WATCH's stop (WATCH below: behind him and to his right, up over the sage,
// looking along the crest at his horse's halt and his spot), and the visit leads the story's clock from there through
// his getting off and his walk to his camera, then flies on over his shoulder.
//
// THE FILM. The intro film was recorded with the file and without him: he rides in it, and does here until the swap,
// which waits for the rig to be let go, so the film's last frame is the island's first.
//
// Without the ride's poses (?figure= a file made before them) he is put down beside his horse at the halt by a short
// screen door (CROSS) where his horse is out of view, or after WAIT_SEEN where it is not, and walks from there.
import { Frustum, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { IslandContext } from '../types';
import type { Photographer, PhotographerDrive } from '../touches/photographer';
import { setVisitStory } from '../touches/visit-story';
import type { RideStory } from './riders';

/** story seconds after the halt before he gets off */
const SETTLE = 1.2;
/** the dismount: seconds from one pose to the next (astride, lift, swing, over, clear, reach, down, raise: RIDE in the
 *  pipeline; `reach` the poses worker's of November 7, 22d3c77d: the right foot reaching for the ground; `swing` and
 *  `clear` that evening's, the middles of the right leg's arcs up over the croup and down past it; 3.5 s in all, as
 *  before). ?dismount=keys: the old five keys, each pair joined half straight and half eased (files without swing and
 *  clear do the same). */
const KEYS_ARC: [string, number][] = [['astride', 0], ['lift', 0.85], ['swing', 0.38], ['over', 0.37], ['clear', 0.33], ['reach', 0.32], ['down', 0.55], ['raise', 0.7]];
const KEYS_OLD: [string, number][] = [['astride', 0], ['lift', 0.85], ['over', 0.75], ['reach', 0.65], ['down', 0.55], ['raise', 0.7]];
/** his walk to his spot: pace (m/s) and step (m: the file's walk keys, ride_feet half x 2), the turns at either end;
 *  THE TURN WHERE THEY ARE (ride-story.ts, the default since November 7 night) sits SETTLE_TURN and walks PACE_TURN
 *  (an ordinary walk, two steps a second; the story's every second counts toward the photograph) */
const PACE = 0.9;
const SETTLE_TURN = 0.7;
const PACE_TURN = 1.15;
const STEP = 0.56;
const TURN_IN = 0.6;
const TURN_OUT = 0.7;
/** at his spot: the camera up from his chest to his eye, s */
const UP = 0.9;
/** the swap: the rig let go this long first; the fallback's crossing and its wait while his horse is in view */
const UNLOCKED = 0.3;
const CROSS = 0.6;
const WAIT_SEEN = 4;
/** metres his hips (the ride poses' `hips`, the hip joints' middle) sit over his seat's point (riders.ts: the middle of
 *  the riders' figure 0.06 to 0.16 m over the saddle, 1.438 m over the ground on the sorrel, measured November 7) */
const SEAT_UP = 0.1;
/** the jump under the door: the eye within this of his eye */
const JUMP_NEAR = 3;
/** THE WATCH: the story's seconds before the halt at which the visit lands; its stop, from his feet in his own frame
 *  (metres behind him along his heading, to his right, up), the height it keeps over the ground, and its fov (frames
 *  of November 7, the visit-fix worker's cand/: the file comes up the crest toward it, a rider passing close at the
 *  left, his horse halts mid-frame with its near side to the eye, he gets off, walks right to his spot by the bank
 *  and raises the camera in profile, the cut bank at the right) */
const WATCH_LEAD = 2.5;
/** THE RIDE (visit-story.ts ride): the file seen within RECENT_MS of the click is ridden with, not jumped; the eye
 *  RIDE_BACK metres behind his horse's way, RIDE_SIDE inland of it (away from the bank, behind where he will stand),
 *  RIDE_UP over its ground (and at least RIDE_CLEAR over the ground under the eye), looking RIDE_AHEAD ahead of him a
 *  little over his saddle; his horse's place and way smoothed over RIDE_SMOOTH story seconds either side, so the eye
 *  swings round the file's turn instead of whipping */
const RECENT_MS = 10000;
const RIDE_BACK = 8;
const RIDE_SIDE = 8;
const RIDE_UP = 7;
const RIDE_CLEAR = 5;
const RIDE_AHEAD = 2.5;
const RIDE_SMOOTH = 3;
const RIDE_FOV = 40;
/** THE RIDE OVER HIS SHOULDER (November 7 night; the proxy's wow, orchestrator-8 for Jack: "the ride's eye over his
 *  shoulder at saddle height, instead of 7 m up"): the eye in his horse's frame (x its left, the near side, toward his
 *  spot; up; z ahead), over his left shoulder a little higher than his hat (SH_EYE), looking SH_LOOK metres ahead and
 *  SH_LEFT degrees left of his horse's way (the river and the range past his father's back), the way smoothed over
 *  SH_SMOOTH story seconds either side and the horizon level; from SH_OUT_AT seconds of the halt (before it, as the horse slows) it steps out to the near side
 *  over SH_OUT_S, to SH_OUT (from his feet in his own frame, as WATCH: behind him, to his right, up: abeam his horse's
 *  flank on its near side), from where he is seen to get off toward the eye, walk to his spot, the head going with him,
 *  and raise his camera; then the visit goes on over his shoulder to
 *  his eye as ever. The figure is in the saddle from the visit's flight (seat()). ?rideeye=high: 7 m up behind the file
 *  and the swing onto WATCH, as until then. */
const SH_EYE: V3 = [0.6, 2.95, -1.95];
const SH_LOOK = 22;
const SH_LOOK_UP = 1.6;
const SH_LEFT = 12;
const SH_SMOOTH = 1.6;
const SH_FOV = 46;
const SH_OUT_AT = -1.2;
const SH_OUT_S = 2.6;
const SH_OUT: V3 = [-2.0, -3.5, 2.2];
const SH_OUT_FOV = 46;
const WATCH: [number, number, number] = [3.1, 8.77, 4.47];
const WATCH_OVER = 2.5;
const WATCH_FOV = 38;

type V3 = [number, number, number];

export interface JackRide {
  update(dt: number): void;
}

const ease = (x: number): number => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const angleTo = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const yawOf = (m: Matrix4): number => Math.atan2(m.elements[8], m.elements[10]);

export function createJackRide(ctx: IslandContext, story: RideStory): JackRide {
  let ph: Photographer | null = null;
  const findHim = (): Photographer | null => {
    if (ph) return ph;
    const p = (globalThis as unknown as { __photographer?: Photographer }).__photographer;
    let o = p?.root as { parent?: unknown } | undefined;
    while (o && o !== ctx.world) o = o.parent as { parent?: unknown } | undefined;
    if (p && o === ctx.world) { ph = p; keysFor(p); }
    return ph;
  };
  const drive: PhotographerDrive = { shown: 0, body: new Matrix4(), kit: new Matrix4(), fold: 0, pose: {}, screen: 1, feet: [0, 0, 0], away: true };

  // ---- what the eye sees
  const frustum = new Frustum(), pv = new Matrix4(), sphere = { center: new Vector3(), radius: 1 };
  const inView = (v: Vector3, r: number): boolean => {
    const cam = ctx.camera;
    cam.updateMatrixWorld();
    pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    frustum.setFromProjectionMatrix(pv);
    sphere.center.copy(v);
    sphere.radius = r;
    return frustum.intersectsSphere(sphere as never);
  };

  // ---- THE RIDE: when the file was last in the eye's view (ms), and the eye beside it at a story time
  let seenMs = -Infinity;
  const shoulder = ctx.query.get('rideeye') !== 'high';
  const ra = Number(ctx.query.get('rideat') ?? NaN);
  let rideAt: number | null = Number.isFinite(ra) && ra >= 0 ? ra : null;
  const hA = new Matrix4(), hP = new Vector3(), cP = new Vector3(), dP = new Vector3(), qP = new Vector3();
  const horseAt = (t: number, out: Vector3): Vector3 => { story.jackAt(Math.max(0, t), hA); return out.setFromMatrixPosition(hA); };
  const rideView = (at: number): { eye: V3; target: V3; fov: number } => {
    const p = findHim();
    // (his horse's place, smoothed, and its way over the same span; the way held as it was where the file stands)
    cP.set(0, 0, 0);
    for (let k = -RIDE_SMOOTH; k <= RIDE_SMOOTH; k++) cP.add(horseAt(at + k, hP));
    cP.divideScalar(2 * RIDE_SMOOTH + 1);
    // (its way: the unit tangents over the same span summed, so it turns with the file round the turn, where its place
    // a few seconds either side is the same spot)
    const tw = Math.min(at, story.path.tHalt - 0.5);
    dP.set(0, 0, 0);
    for (let k = -RIDE_SMOOTH; k <= RIDE_SMOOTH; k += 0.5) {
      const tk = Math.min(tw + k, story.path.tHalt - 0.5);
      horseAt(tk + 0.25, hP).sub(horseAt(tk - 0.25, qP));
      hP.y = 0;
      const l = hP.length();
      if (l > 1e-4) dP.addScaledVector(hP, 1 / l);
    }
    if (dP.lengthSq() < 1e-6) { story.jackAt(at, hA); dP.set(hA.elements[8], 0, hA.elements[10]); }
    dP.normalize();
    // (inland: behind where he will stand, away from the river)
    const e = p?.root.matrixWorld.elements;
    const bx = e ? -e[8] : 0, bz = e ? -e[10] : 1, bl = Math.hypot(bx, bz) || 1;
    // (inland less as the file itself heads inland, round its turn: else behind it and inland were one place, over it)
    const side = RIDE_SIDE * (1 - Math.max(0, (dP.x * bx + dP.z * bz) / bl));
    const ex = cP.x - dP.x * RIDE_BACK + (bx / bl) * side, ez = cP.z - dP.z * RIDE_BACK + (bz / bl) * side;
    const g = p ? p.groundAt(ex, ez) : cP.y;
    const ey = Math.max(cP.y + RIDE_UP, g + RIDE_CLEAR);
    return { eye: [ex, ey, ez], target: [cP.x + dP.x * RIDE_AHEAD, cP.y + 1.3, cP.z + dP.z * RIDE_AHEAD], fov: RIDE_FOV };
  };

  /** THE RIDE OVER HIS SHOULDER at story seconds `at` (above) */
  const yawAt = (t: number): number => { story.jackAt(Math.max(0, t), hA); return Math.atan2(hA.elements[8], hA.elements[10]); };
  const fromFeet = (p: Photographer, o: V3): V3 => {
    // (his frame: +z his heading, +x his left; o behind him, to his right, up)
    const e = p.root.matrixWorld.elements;
    const fx = e[8], fz = e[10], lx = e[0], lz = e[2];
    const fl = Math.hypot(fx, fz) || 1, ll = Math.hypot(lx, lz) || 1;
    const f0 = p.at.feet;
    const ex = f0[0] - (fx / fl) * o[0] - (lx / ll) * o[1], ez = f0[2] - (fz / fl) * o[0] - (lz / ll) * o[1];
    return [ex, Math.max(f0[1] + o[2], p.groundAt(ex, ez) + 1.6), ez];
  };
  const shoulderView = (at: number): { eye: V3; target: V3; fov: number } => {
    const p = findHim();
    const tHalt = story.path.tHalt;
    const tr = Math.min(at, tHalt);
    // (his horse's way, smoothed: the unit headings summed over the span, the halt's held past it)
    let sx = 0, sz = 0;
    for (let k = -4; k <= 4; k++) { const y = yawAt(Math.min(tr + (k / 4) * SH_SMOOTH, tHalt)); sx += Math.sin(y); sz += Math.cos(y); }
    const yaw = Math.atan2(sx, sz);
    horseAt(tr, cP);
    const fx = Math.sin(yaw), fz = Math.cos(yaw), lx = fz, lz = -fx;
    const ex = cP.x + lx * SH_EYE[0] + fx * SH_EYE[2], ez = cP.z + lz * SH_EYE[0] + fz * SH_EYE[2];
    const g = p ? p.groundAt(ex, ez) : cP.y;
    const ey = Math.max(cP.y + SH_EYE[1], g + 1.6);
    const ly = yaw + SH_LEFT * (Math.PI / 180);
    const ride = { eye: [ex, ey, ez] as V3, target: [ex + Math.sin(ly) * SH_LOOK, cP.y + SH_LOOK_UP, ez + Math.cos(ly) * SH_LOOK] as V3, fov: SH_FOV };
    const k = ease((at - tHalt - SH_OUT_AT) / SH_OUT_S);
    if (k <= 0 || !p) return ride;
    // (stepped out to the near side: the eye eased there on a straight line, the view from the way ahead onto the middle
    // between his halted horse and his spot, a metre up)
    const out = fromFeet(p, SH_OUT);
    const f0 = p.at.feet;
    const tx = new Vector3(f0[0], f0[1] + 1.1, f0[2]);
    if (story.jackAtEnd(endHorse)) { w.setFromMatrixPosition(endHorse); tx.x = (tx.x + w.x) / 2; tx.z = (tx.z + w.z) / 2; }
    // (as he walks to his spot the head goes with him, so the turn on over his shoulder is the smaller)
    const kw = ease((at - tWalkNow - 0.3) / 3.2);
    tx.x += (f0[0] - tx.x) * kw; tx.y += (f0[1] + 1.3 - tx.y) * kw; tx.z += (f0[2] - tx.z) * kw;
    const eye: V3 = [ride.eye[0] + (out[0] - ride.eye[0]) * k, ride.eye[1] + (out[1] - ride.eye[1]) * k, ride.eye[2] + (out[2] - ride.eye[2]) * k];
    // (the view's heading and pitch eased, not its point: the point ahead swings through the riders otherwise)
    const h0 = Math.atan2(ride.target[0] - ride.eye[0], ride.target[2] - ride.eye[2]);
    const p0 = Math.atan2(ride.target[1] - ride.eye[1], Math.hypot(ride.target[0] - ride.eye[0], ride.target[2] - ride.eye[2]));
    const h1 = Math.atan2(tx.x - out[0], tx.z - out[2]);
    const p1 = Math.atan2(tx.y - out[1], Math.hypot(tx.x - out[0], tx.z - out[2]));
    const h = h0 + angleTo(h0, h1) * k, pt = p0 + (p1 - p0) * k;
    const cp = Math.cos(pt);
    return { eye, target: [eye[0] + Math.sin(h) * cp * 10, eye[1] + Math.sin(pt) * 10, eye[2] + Math.cos(h) * cp * 10], fov: SH_FOV + (SH_OUT_FOV - SH_FOV) * k };
  };

  // ---- the story's times (story seconds)
  const brisk = story.path.kind === 'turn';
  const pace = brisk ? PACE_TURN : PACE;
  const tOff = story.path.tHalt + (brisk ? SETTLE_TURN : SETTLE);
  // (the arc's keys where his file has them; read when he is first found, KEYS until then)
  let KEYS = KEYS_OLD;
  let arcs = false;
  const keysFor = (p: Photographer): void => {
    const m = (p.figure as { motions?: string[] }).motions ?? [];
    arcs = ctx.query.get('dismount') !== 'keys' && m.includes('swing') && m.includes('clear');
    KEYS = arcs ? KEYS_ARC : KEYS_OLD;
  };
  /** the keys' times from the first (s) */
  const keyAt = (k: number): number => { let t = 0; for (let i = 1; i <= k; i++) t += KEYS[i][1]; return t; };
  const dismount = KEYS_OLD.reduce((s, [, d]) => s + d, 0);
  const tWalk = tOff + dismount;

  const horse = new Matrix4(), seat = new Vector3(), endHorse = new Matrix4(), hold = new Matrix4();
  const bodyW = new Matrix4(), rootInv = new Matrix4(), q = new Quaternion(), Y = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1);
  const v = new Vector3(), w = new Vector3(), from = new Vector3(), to = new Vector3(), feetW = new Vector3(), mT = new Matrix4();
  /** the frame beside the horse (the figure's ride poses' frame: his horse's, moved by his seat against the poses'
   *  hips), in the world */
  const frameF = new Matrix4();
  /** the photographer's figure has his place (latched); the story's clock when it took it, if late (in view: by the
   *  screen door, after WAIT_SEEN); when he gets off, and when he starts his walk */
  let seated = false, first = true, unlocked = 0, seenFor = 0, seatedAt = -1;
  let atCamera = false, shown = 0;
  let tOffNow = tOff, tWalkNow = tWalk;
  /** the visit holds the eye on its watch (the swap may happen under its lock, out of view, as when unlocked) */
  let watching = false;
  const rideOf = (p: Photographer): { D: number; hips: number[] } | null => (p.figure as { ride?: { D: number; hips: number[] } }).ride ?? null;
  const frameAt = (ride: { D: number; hips: number[] } | null, lift: number): void => {
    const h = ride?.hips ?? [-0.62, seat.y, 0];
    mT.makeTranslation(seat.x - h[0], (seat.y + SEAT_UP - h[1]) * (1 - lift), seat.z - h[2]);
    frameF.multiplyMatrices(horse, mT);
  };
  /** his walk from the frame beside the horse to his spot: its length and the time it takes */
  const walkOf = (p: Photographer): { len: number; T: number } => {
    from.setFromMatrixPosition(frameF);
    to.set(p.at.feet[0], p.at.feet[1], p.at.feet[2]);
    const len = Math.hypot(to.x - from.x, to.z - from.z);
    return { len, T: TURN_IN + len / pace + TURN_OUT };
  };
  /** the walk to his spot and the camera up to his eye, u seconds from his stepping off, into bodyW and pose */
  const walkPose = (p: Photographer, u: number, wk: { len: number; T: number }, pose: Record<string, number>): void => {
    const yF = yawOf(frameF), yR = yawOf(p.root.matrixWorld);
    const dir = Math.atan2(to.x - from.x, to.z - from.z);
    // (the turn toward his way, the steps, the turn to the view)
    const tw = wk.len / pace;
    const s = Math.min(1, Math.max(0, (u - TURN_IN * 0.5) / tw));
    v.lerpVectors(from, to, s);
    const yaw = u < TURN_IN ? yF + angleTo(yF, dir) * ease(u / TURN_IN)
      : u < TURN_IN + tw ? dir : dir + angleTo(dir, yR) * ease((u - TURN_IN - tw) / TURN_OUT);
    const walking = ease(u / 0.4) * ease((TURN_IN * 0.5 + tw + 0.3 - u) / 0.4);
    v.y = p.groundAt(v.x, v.z);
    bodyW.compose(v, q.setFromAxisAngle(Y, yaw), one);
    // (the camera before his chest while he walks; up to his eye at his spot)
    pose.raise = 1 - ease((u - wk.T) / UP);
    if (walking > 0.01) {
      const ph4 = ((((2 * wk.len * s) / STEP) % 4) + 4) % 4;
      const i = Math.floor(ph4), f = ph4 - i;
      pose[`walk${i}`] = (pose[`walk${i}`] ?? 0) + walking * (1 - f);
      pose[`walk${(i + 1) % 4}`] = (pose[`walk${(i + 1) % 4}`] ?? 0) + walking * f;
    }
  };
  /** story seconds at which he is at his camera (for the jump: from where his horse stands at the end); `raise`: at
   *  which he starts to lift it to his eye there */
  const endT = (p: Photographer, raise = false): number => {
    if (!story.jackAtEnd(endHorse)) return story.end;
    hold.copy(horse);
    horse.copy(endHorse);
    frameAt(rideOf(p), 1);
    const T = (rideOf(p) ? tWalkNow : Math.max(tOff, seatedAt) + CROSS) + walkOf(p).T + (raise ? 0 : UP + 0.1);
    horse.copy(hold);
    return T;
  };

  /** THE HIDE: the story at story seconds `to` (its end, him at his camera, if not given) at once, if none of it is
   *  in view: the file where it is and where it will be, him where he is, and his spot where the end has him at it */
  const spotW = new Vector3();
  const hide = (p: Photographer, at?: number): boolean => {
    const to = at ?? Math.max(story.end, endT(p));
    if (story.seen() || story.seenAt(to)) return false;
    feetW.setFromMatrixPosition(bodyW);
    feetW.y += 0.9;
    if (seated && shown > 0 && inView(feetW, 1.4)) return false;
    // (his spot: not once the eye is at his under the door or the visit's step, where all of him is behind it)
    spotW.set(...p.at.eye);
    const atEye = (ctx.descent > 0 || ctx.rig.locked) && ctx.camera.position.distanceTo(spotW) < JUMP_NEAR;
    spotW.set(p.at.feet[0], p.at.feet[1] + 0.9, p.at.feet[2]);
    if (to >= tWalk && !atEye && inView(spotW, 1.4)) return false;
    story.jumpTo(to);
    seated = true;
    seatedAt = -1;
    tOffNow = tOff;
    tWalkNow = tWalk;
    return true;
  };

  /** the visit will ride close (THE RIDE OVER HIS SHOULDER): his figure into the saddle now, by the screen door where
   *  his horse is in view (asked mid-flight, the eye moving fast) */
  let seatAsked = false;
  const update = (dt: number): void => {
    const p = findHim();
    if (!p) { story.setJack(1); return; }
    if (ctx.descent === 0 && story.seen()) seenMs = performance.now();
    // (?rideat=<s>, for his review: the story at that second once, on the island's own clock from there, so a click on
    // Where I stood meets the ride at that point; ?t= holds the clock instead)
    if (rideAt !== null && story.jack(horse, seat)) { story.jumpTo(rideAt); rideAt = null; }
    if ((ctx.rig.locked && !watching) || ctx.descent > 0) unlocked = 0;
    else unlocked += dt;
    if (!story.jack(horse, seat)) return;
    const ride = rideOf(p);

    // ---- the jump under the door: Enter's descent, on its first frame with none of the story in view; a locked
    // flight (the visit's step, when its flight could not) as the eye comes to his
    v.set(...p.at.eye);
    const arriving = ctx.descent > 0 || (ctx.rig.locked && !watching && ctx.camera.position.distanceTo(v) < JUMP_NEAR);
    if (arriving && !atCamera && story.clock() < endT(p) && hide(p)) story.jack(horse, seat);
    const T = story.clock();

    // ---- the swap: the photographer's figure takes his place in the saddle where his horse is out of view (never
    // under the film, a descent or a locked flight); at once on an address that opens past the halt; by the screen
    // door after the halt where his horse has been in view WAIT_SEEN
    w.copy(seat).applyMatrix4(horse);
    const horseSeen = inView(w, 2.6);
    seenFor = horseSeen ? seenFor + dt : 0;
    if (!seated) {
      if (first && T >= story.path.tHalt) seated = true;
      else if (seatAsked && !horseSeen) seated = true;
      else if (seatAsked) { seated = true; seatedAt = T; }
      else if (unlocked > UNLOCKED && !horseSeen) seated = true;
      else if (unlocked > UNLOCKED && T >= tOff + WAIT_SEEN) { seated = true; seatedAt = T; }
      if (seatedAt >= 0) { tOffNow = Math.max(tOff, seatedAt + CROSS + 0.3); tWalkNow = tOffNow + dismount; }
    }
    first = false;
    const cross = seatedAt >= 0 ? ease((T - seatedAt) / CROSS) : 1;

    // ---- where he is on the story's clock
    const pose: Record<string, number> = {};
    atCamera = false;
    if (!seated) {
      shown = 0;
      story.setJack(1);
    } else if (T < tOffNow && ride) {
      // in the saddle, his seat on the horse's back
      frameAt(ride, 0);
      bodyW.copy(frameF);
      pose.astride = 1;
    } else if (T < tWalkNow && ride) {
      // getting off: pose to pose, the frame let down onto the ground over the first (up in the near stirrup)
      const u = T - tOffNow;
      let at = 0, k = 0;
      while (k < KEYS.length - 1 && u > at + KEYS[k + 1][1]) { at += KEYS[k + 1][1]; k++; }
      const lin = k < KEYS.length - 1 ? Math.min(1, Math.max(0, (u - at) / KEYS[k + 1][1])) : 1;
      if (arcs && k < KEYS.length - 1) {
        // THE ARCS: the keys joined by a curve through them (a Hermite segment a pair, each key's tangent the line
        // from the key before to the key after over their time apart; at rest at astride and at raise), so he moves
        // without a stop or a turn at any key: weights over four keys that sum to one (the morph targets are deltas
        // from his base, so their blend is the same curve through his poses)
        const n = KEYS.length - 1, d = KEYS[k + 1][1], s2 = lin, s3 = s2 * s2 * s2, sq = s2 * s2;
        const h00 = 2 * s3 - 3 * sq + 1, h10 = s3 - 2 * sq + s2, h01 = -2 * s3 + 3 * sq, h11 = s3 - sq;
        const a = k > 0 ? (h10 * d) / (keyAt(k + 1) - keyAt(k - 1)) : 0;
        const b = k + 1 < n ? (h11 * d) / (keyAt(k + 2) - keyAt(k)) : 0;
        const put = (i: number, w: number): void => { const nm = KEYS[Math.max(0, Math.min(n, i))][0]; pose[nm] = (pose[nm] ?? 0) + w; };
        put(k - 1, -a); put(k, h00 - b); put(k + 1, h01 + a); put(k + 2, b);
        frameAt(ride, k > 0 ? 1 : ease(lin));
        bodyW.copy(frameF);
      } else {
        // (half linear, half eased: he no longer stops dead at every key)
        const f = 0.5 * (lin + ease(lin));
        frameAt(ride, k > 0 ? 1 : f);
        bodyW.copy(frameF);
        const a = KEYS[k][0], b = KEYS[Math.min(k + 1, KEYS.length - 1)][0];
        pose[a] = 1 - f;
        pose[b] = (pose[b] ?? 0) + f;
      }
    } else {
      // (without the ride's poses he is down beside his horse, by the screen door, from the halt)
      frameAt(ride, 1);
      const wk = walkOf(p);
      const u = T - (ride ? tWalkNow : Math.max(tOff, seatedAt) + CROSS);
      if (u < 0) { bodyW.copy(frameF); pose.raise = 1; }
      else if (u < wk.T + UP) walkPose(p, u, wk, pose);
      else atCamera = true;
    }
    if (seated) {
      shown = ride || T >= tOff ? cross : 0;
      story.setJack(1 - shown);
    }
    if (atCamera) {
      // at his camera: the drive let go, his loop on from here
      if (p.drive === drive) p.drive = null;
      return;
    }
    if (!p.drive) p.drive = drive;
    rootInv.copy(p.root.matrixWorld).invert();
    drive.shown = shown;
    drive.body = (drive.body ?? new Matrix4()).multiplyMatrices(rootInv, bodyW);
    drive.kit = drive.body;
    drive.pose = pose;
    drive.screen = 1;
    drive.away = true;
    feetW.setFromMatrixPosition(bodyW);
    drive.feet = [feetW.x, p.groundAt(feetW.x, feetW.z), feetW.z];
  };

  // ---- for the visit (touches/visit-story.ts)
  setVisitStory(ctx, {
    away: () => { const p = findHim(); return !!p && story.clock() < endT(p) - 0.05; },
    hide: (at) => { const p = findHim(); return !!p && hide(p, at); },
    watch: {
      clock: () => story.clock(),
      from: story.path.tHalt - WATCH_LEAD,
      done: () => { const p = findHim(); return p ? endT(p) : story.end; },
      raise: () => { const p = findHim(); return p ? endT(p, true) : story.end; },
      view: () => {
        const p = findHim();
        const r = p?.root.matrixWorld ?? new Matrix4();
        const e = r.elements;
        // (his frame: +z his heading, +x his left; the stop behind him, to his right, up)
        const fx = e[8], fz = e[10], lx = e[0], lz = e[2];
        const fl = Math.hypot(fx, fz) || 1, ll = Math.hypot(lx, lz) || 1;
        const f0 = p?.at.feet ?? [0, 0, 0];
        const ex = f0[0] - (fx / fl) * WATCH[0] - (lx / ll) * WATCH[1];
        const ez = f0[2] - (fz / fl) * WATCH[0] - (lz / ll) * WATCH[1];
        const g = p ? p.groundAt(ex, ez) : 0;
        const ey = Math.max(f0[1] + WATCH[2], g + WATCH_OVER);
        // (looking at the middle between his horse where it halts and his spot, a metre up)
        const tx = new Vector3(f0[0], f0[1] + 1, f0[2]);
        if (story.jackAtEnd(endHorse)) { w.setFromMatrixPosition(endHorse); tx.x = (tx.x + w.x) / 2; tx.z = (tx.z + w.z) / 2; }
        return { eye: [ex, ey, ez], target: tx.toArray() as [number, number, number], fov: WATCH_FOV };
      },
      lead: (at, held = false) => {
        story.lead(at);
        watching = at !== null && held;
      },
      recent: () => performance.now() - seenMs < RECENT_MS,
      ride: (at) => (shoulder ? shoulderView(at) : rideView(at)),
      rideOwn: shoulder,
      seat: () => { seatAsked = true; },
    },
  });

  // for the checks: window.__ride
  if (typeof window !== 'undefined') {
    (window as unknown as { __ride?: unknown }).__ride = {
      state: () => ({ T: +story.clock().toFixed(2), seat: seat.toArray().map((x) => +x.toFixed(3)), seated, atCamera, shown, tHalt: +story.path.tHalt.toFixed(2), tOff: +tOffNow.toFixed(2), tWalk: +tWalkNow.toFixed(2), end: +story.end.toFixed(2), pose: drive.pose }),
      times: () => ({ tU: story.path.tU, tHalt: story.path.tHalt, tOff, tWalk, end: story.end, atCamera: ph ? endT(ph) : null }),
    };
  }
  return { update };
}
