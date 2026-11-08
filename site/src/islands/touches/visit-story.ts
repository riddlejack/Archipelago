// An island's story that takes Jack away from his camera for a while, as "Where I stood" (touches/visit.ts) and the
// island's own door ask it (November 7; the proxy review of the lane where-i-stood: a visit clicked while his family
// rode back, or while the dog sled brought him to his tripod, flew to an empty spot and he popped in at the step).
//
// Wyoming's ride (wyoming/jack-ride.ts) and Abisko's sled (abisko/jack-sled.ts) each register one (setVisitStory) in
// their build. The visit reads it at the click:
//   - he is at his camera: the visit as ever;
//   - the island has a watch (Wyoming): the flight goes to the watch's own stop, and on its first frame with nothing
//     of the story in view the story is put a little before its ending (hide(at)), in step with the flight, so the
//     visitor lands as his horse halts behind his spot, sees him get off, walk to it and raise his camera (the visit
//     leads the story's clock there, lead), and then goes on over his shoulder to his eye as ever;
//   - otherwise (Abisko; Wyoming under reduced motion or ?visitwatch=off): the story is put at its end, him at his
//     camera, on the first frame of the visit with none of it in view (hide()), so the hold has him there.
// Enter's descent does the same in each island's own file, on the first frame of the descent with none of it in view.
import type { IslandContext } from '../types';

type V3 = [number, number, number];

export interface VisitStory {
  /** he is away from his camera now (riding, getting off, walking to it; on the sled, setting up) */
  away(): boolean;
  /** if nothing of the story is in the eye's view, now and where it would be, set it at once: to its end (him at his
   *  camera), or to story seconds `at`; true if done, false (nothing changed) while any of it is in view */
  hide(at?: number): boolean;
  /** THE WATCH: the story's ending seen from a stop of its own (Wyoming's) */
  watch?: StoryWatch;
}

export interface StoryWatch {
  /** story seconds now */
  clock(): number;
  /** story seconds the watch opens at (the file a few metres from halting) */
  readonly from: number;
  /** story seconds at which he is at his camera, and at which he starts to raise it there */
  done(): number;
  raise(): number;
  /** the stop that sees it, world: the eye, the point it looks at, the fov (degrees, vertical) */
  view(): { eye: V3; target: V3; fov: number };
  /** the visit leads the story's clock (story seconds, each frame) until null, when the island's clock takes it on
   *  from there; `held`: the eye is held on the watch by the visit's lock (he may still change places out of view) */
  lead(at: number | null, held?: boolean): void;
  /** THE RIDE (November 7 evening, M25: a click mid-ride jumped the file the visitor had just seen, "speeds up the
   *  horses and then they kind of teleport"): the story was in the eye's view within the last few seconds, so it is
   *  not to be jumped */
  recent?(): boolean;
  /** an eye beside the story at story seconds `at` (the file riding, him in it), which the visit rides with at the
   *  story's own pace until the watch's opening, and then eases onto the watch's own stop */
  ride?(at: number): { eye: V3; target: V3; fov: number };
  /** THE RIDE OVER HIS SHOULDER (November 7 night): the ride's eye goes on through the halt and the watch itself
   *  (ride(at) past `from` too), so the visit sets it as it is instead of swinging onto view() */
  readonly rideOwn?: boolean;
  /** the visit will ride close: his figure into the saddle now (asked mid-flight); Abisko's: the team off now */
  seat?(): void;
}

const stories = new WeakMap<object, VisitStory>();

/** The island's story for the visit (its build, once). */
export function setVisitStory(ctx: IslandContext, story: VisitStory): void {
  stories.set(ctx, story);
  ctx.onDispose(() => stories.delete(ctx));
}

/** The island's story, if it has one. */
export function visitStoryOf(ctx: IslandContext): VisitStory | null {
  return stories.get(ctx) ?? null;
}

// THE FLOOR AND THE VISIT (November 8; the proxy's walk 4: at the governor's floor the touches stand down, so a visit
// at the floor, or one the floor reached on the way, rode 27 s over bare sage and ended on a tree alone). A touch the
// visit shows stands down through standDownAtFloor; the visit holds them up from its click until it is over.
const holds = new WeakMap<object, { on: boolean; fns: Set<() => void> }>();
const holdOf = (ctx: IslandContext): { on: boolean; fns: Set<() => void> } => {
  let h = holds.get(ctx);
  if (!h) { h = { on: false, fns: new Set() }; holds.set(ctx, h); }
  return h;
};
/** The visit holds the touches it shows up against the floor (true from its click, false once it is over). */
export function holdTouches(ctx: IslandContext, on: boolean): void {
  const h = holdOf(ctx);
  if (h.on === on) return;
  h.on = on;
  for (const f of h.fns) f();
}
/** A touch shown except at the floor, unless a visit holds it: `show(false)` stands it down. */
export function standDownAtFloor(ctx: IslandContext, show: (shown: boolean) => void): void {
  const h = holdOf(ctx);
  let floor = ctx.governor.floor;
  const apply = (): void => show(!floor || h.on);
  apply();
  h.fns.add(apply);
  ctx.onDispose(() => h.fns.delete(apply));
  ctx.onDispose(ctx.governor.onFloor((on) => { floor = on; apply(); }));
}
