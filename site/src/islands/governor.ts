// The islands' quality governor: one tier for the whole island, set from measured frame times, never from the
// user agent. A port of the rooms' governor (components/room/governor.ts): the same half-second windows, the
// same display period taken from medians, two slow windows to step down, six comfortable ones to step up, and
// never back to a tier that has failed twice. What is new here is the rate: the island is one moving picture,
// so before any quality is given up a fast display is locked to a clean half of its rate.
//
//   0  full: the backing store at device pixels (capped at 2 per CSS px), 4096 shadows, every animation frame
//      on a display faster than 60 Hz, when the display's rate cannot be held: still tier 0, but drawn on every
//      second animation frame (120 Hz -> a clean 60), never alternating. After a long comfortable spell the
//      full rate is tried once more; if that fails the lock stays for the session.
//      Then, still at tier 0 and full pixels, on an island whose antialias is MSAA and that asks for it
//      (`def.antialiasStep`), the antialias step (`postAA`): the four samples a pixel given up for one and a post
//      pass (renderer.ts, the antialias), before any pixel is. The tiers below keep it once it is taken; it is
//      given back last on the way up, after six comfortable windows at tier 0, like any other step.
//   1  render scale 0.75
//   2  render scale 0.5
//   3  render scale 0.375, 1024 shadows, at the rate in force: the lowest tier holds 60, so its savings are pixels,
//      never frames (it halved the rate until October 9; measured then at the closest views, ms a frame at device
//      pixel ratio 2, 1, 0.75: Wyoming 27.1, 10.0, 8.2; Abisko 15.7, 8.1, 6.6; Australia 16.3, 7.3, 5.7)
//   4  a still: no drift; drawn only while the pointer moves the camera (render scale 0.5). Never reached by
//      stepping (THE FLOOR, below): only prefers-reduced-motion and ?tier=4.
//
// The loop calls tick() on every animation frame, saying whether it drew. Intervals between animation frames
// give the display's period (the typical interval of the fastest windows seen, two in a row, taken as a common
// refresh rate where it is within 6% of one; prime() gives it a head start from frames measured before the
// first draw). Intervals between drawn frames are judged against that period times the stride in force.
//
// A moment's load is not a slow machine (October 10, P2). The low flight over Australia drew most frames on time (the
// median 16.7 ms at 60 Hz, the GPU's median 11 ms) with bursts of late ones (7.5% over 25 ms), and the uneven test
// alone took it from tier 0 to 1 in a second and to 2 two seconds later, a quarter of the pixels for a picture whose
// median frame was on time. So the tests are now two. Heavy (most frames late: the median, or p75 with the mean)
// steps as before, after two windows. Uneven alone (one frame in twelve a period too long, the median on time) still
// locks a fast display to its half rate after two windows (the judder it was made for), but costs a tier only when
// it lasts UNEVEN_WINDOWS in a row (three seconds), and never more than one: below tier 1 only heavy windows step. A
// slow machine is still let down in a second, and one that judders for three seconds on end in a tier.
// ?steprule=old (lab): the rule before, uneven or heavy alike, two windows, any tier.
//
// For the page (types.ts, IslandHandle.governor): settled() is the tier once it has held four seconds of judged frames,
// and whether the governor is at its floor and still over budget there (a floor miss); onSettled(fn) tells it when
// either changes. A page that would put a still or a film in place of the island reads this, not the user agent.
//
// THE FLOOR (October 12, round seven; agreed with the ship thread). He asked that it run on any machine, however slow, ideally never frozen. The governor never steps to tier 4 on frame time: tier 3 (FLOOR_TIER) is the floor,
// however slow the machine, and the still is only for prefers-reduced-motion and ?tier=4. At the floor, while the
// frames stay heavy, the governor's own sheds are, in order: the antialias step (MSAA given up for the island's
// `antialiasStep`, else FLOOR_AA), where `aaFloor` allows it (an MSAA island, no ?aa=, and a reveal whose shaders were
// made quickly: the switch makes the scene's pipelines again, unseen, so it is offered only where that is short);
// then the floor lock: the drawn rate held to a clean fraction of the display's near 30 Hz (60 Hz -> 30, 120 -> 30,
// 144 -> 36), on any display. Then `floor` turns true (`onFloor(fn)` tells): the engine's parts and the islands shed
// their own weight with a line each (part B: the engine's own are the sea at half its steps, water/index.ts; the plant
// kit's budget halved and its far cards sooner, kit/plants; the gulls stood down, touches/gulls.ts; each read through
// floorShedOn, ?floorshed=water,kit,touches|none (lab); the near shadow maps are gone at tier 3 already, light.ts).
// Comfortable windows give the floor lock back first, then the tier;
// `floor` turns false when the tier climbs off the floor. ?floor=on (lab) holds `floor` true from the mount.
// A mount at the floor (the start rule's, or ?floor=on) makes what the floor hides in the reveal's compile: for that
// unseen frame every onFloor listener is told off, then on again (offForCompile, engine.ts compileAll), so rising off
// the floor later makes no pipeline in flight (r7-floorfix: the gulls, Wyoming's riders and elk made 1 to 3 there).
//
// THE START (round seven). Every machine used to start at tier 0 and be judged only after three seconds, so a weak
// laptop showed seconds of 100 ms frames first. startTierFor() picks the first tier from what the browser says before
// the first draw (the adapter's string, the drawing buffer's pixels, cores and memory), conservatively: a software
// renderer starts at the floor, an Intel or AMD integrated part or a small NVIDIA MX lower by its class and the pixels
// (a start at tier 2 or the floor, FLOOR_AA_START, takes the floor's antialias from the first frame, made at the
// reveal: those machines walk down to the floor, where the switch would cost a second of shader builds; part B), an Apple M-series base part over 3.5 MP at tier 1 (and Safari's
// masked "Apple GPU" so on a Mac, as mobile on a touch screen), anything else at tier 0 as before. A mount's `startTier` (types.ts, MountOptions: a number or 'floor') wins over the rule;
// ?starttier= (lab) wins over both; ?adapter=<string> (lab) puts a string in place of the browser's. Two very heavy
// windows in a row (median over 2.2 times the 60 Hz budget) step by two tiers at once, two past four times (under
// 15 fps) straight to the floor; inside the warm-up three such windows in a row are judged. A machine slower than 4 fps is judged: a
// window lasts until it has six drawn frames or 1.5 s, and an interval over 250 ms after another over 120 ms is a
// slow frame, not a gap.
//
// THE REPORT. report() is the compact history a stranger's screenshot or a copied line can carry: the start
// decision and its inputs, each change with time, reason and the frame stats that caused it, and per state held
// (tier, antialias step, stride) the drawn frames' median and p95 ms and the GPU's where the engine feeds gpu(ms)
// (WebGPU under ?diag or ?gputime: a frame's submission to the queue's completion, engine.ts; three's timestamp
// queries were tried and their passes overlap on Metal, so their sum is no frame time).
//
// THE SIXTY POLICY (October 28, 2026; the default; ?policy=old is everything above as it was). Jack: hold near 60 in motion, then all the quality the machine allows. The policy above held a fast display's full rate first
// and gave the rate up before quality, so a 120 Hz screen was judged first at 8.3 ms. Now:
//   - The rate. The island is drawn at the base rate: the clean fraction of the display's rate nearest 60 and not under
//     it (60 Hz: every frame; 120: every second, 60; 144: every second, 72; 240: every fourth, 60; 75 to 100 Hz: every
//     frame, the display's rate, the only even rate over 60 there). The budget is the base rate's period.
//   - The ladder, from the top: the boosts (below), tier 0 with MSAA, the antialias step, tiers 1 to 3, the floor's
//     sheds. Heavy windows step down a rung as before. A late frame is one over its slot by half a display period (at
//     the 60 lock on 120 Hz, a frame shown a vsync late at 25 ms was on the old line and never counted: the picture
//     could alternate 16.7 and 25 ms for good). An uneven picture costs a rung where the GPU is timed after two windows, at
//     any tier, when the GPU's p90 is within UNEVEN_GPU of the budget, and never when it is not (a late frame the GPU
//     did not make late is a main-thread hitch: fewer pixels would not cure it); untimed, at tier 0 as before. Steps down are judged on the frames' own times only: the GPU's
//     submit-to-done reads high wherever the GPU is shared (another tab, a video; October 28, headless beside other
//     Chromes: 27 ms medians under frames on time), so it only ever holds a step up back. Comfortable windows
//     step up a rung. Where the GPU is timed, its median times the rung's cost (pixels, with FIXED_COST of a frame that
//     does not follow them; MSAA_COST for the antialias back) foresees the step: a tier is not tried where that passes
//     TIER_VETO of the budget, a boost only where it stays under UP_HEADROOM (its p90 under UP_HEADROOM_P90).
//   - A rung that failed is tried again after RETRY_MS, then four times as long after each further fail, never "never
//     again for the session": a view or a surf that once cost a tier gives it back when it has passed. Past its wait it
//     is tried on comfortable frames where its foreseen cost is within TIER_NEAR of the budget.
//   - Never above the base rate (Jack, October 29: quality matters more to him than any rate past 60, which is enough; 72 on a 144 Hz screen stays, its even rate). Until then, above it at the top of the ladder
//     where the GPU's median and p90 fit the display's own period with the same headroom; ?fullrate=on (lab) gives that
//     back: every animation frame drawn there, frames that do not hold it back to the base rate and nothing else given
//     up; untimed (WebGL2), once after RETRY_WINDOWS comfortable windows, twice at most.
//   - The boosts: where the window is drawn at under 2 pixels per CSS px (a 1080p or 1440p screen at 100 or 125%,
//     an ultrawide), the scene pass is drawn over device pixels and brought down to them (renderer.ts, the render
//     scale), toward the density his screen draws at: each rung about twice the pixels of the last, at most 2 per CSS
//     px and BOOST_MAX_PX in all, only where the GPU is timed (WebGPU), so a boost is never a guess. Not a tier:
//     ctx.governor.tier stays 0 under a boost, and what an island sheds by tier is untouched. ?boost=<n> holds one (lab).
//   - The GPU's time is read on every WebGPU frame (engine.ts, onSubmittedWorkDone; ?gputime=off for none).
//   - The detail rungs (THE DETAIL RUNGS, below), above the boosts: the top of the ladder.
//   - THE SMALL STEPS (October 29): the resolution comes down before anything else, and in small steps. Jack, that
//     day: when a visitor moves fast, keep 60 while giving up neither much quality nor much frame rate. A step from tier 0 to 1 took 44% of the pixels at once (and the sea's fine detail and the
//     ground's anisotropy with them). Now inside tiers 0 and 1 the scene pass steps through SUB_SCALES (1, 0.875, 0.8;
//     0.75, 0.62), the tier and all its detail (the islands' tier hooks, the detail rungs) held, each step 12 to 32% of
//     the pixels; the way down is the boosts, then these, then the detail rungs, then the antialias step, then the
//     next tier (at its own first scale); the way up is these first, then MSAA, the boosts and the detail rungs. A fast
//     flight that costs a step costs a little of the picture's sharpness, which motion hides, and keeps what it shows.
//   The start rule, the very heavy steps, THE FLOOR and the report are as above.
//
// THE DETAIL RUNGS (October 28, 2026; the devices audit's call 4). At his window every island held 60 at tier 0 with
// its GPU 3 to 8 ms of the 16.7 (section 1.4), and Jack's answer was to spend that on detail: hold near 60 in motion, then all the quality the machine allows. Above tier 0 and its boosts are DETAIL_RUNGS rungs of
// detail, taken from the parts of max detail (detail.ts) that a visitor's frame can afford and that can change while
// the island runs: `ctx.governor.detail` (0 as before, 1, 2) and `ctx.governor.onDetail(fn)`; the engine's own are the
// ground's split (cdlod.ts) and, at 2, the slab's shadow map at 8192 (light.ts); each island adds its own (types.ts).
// A detail rung is a luxury, as a boost is: WebGPU only, under THE SIXTY POLICY only, stepped up to only where the
// GPU's median times its cost stays under UP_HEADROOM of the budget (its p90 under UP_HEADROOM_P90), so the island
// keeps holding 60; its cost is DETAIL_COST until it has been drawn, then what the GPU read there over the rung below
// (over DETAIL_LEARN windows after the step). Heavy or uneven windows give the top rung up first, a fail waits as any rung's
// (RETRY_MS, FAIL_BACKOFF), very heavy ones give them all up. Above 60 (the display's own rate) only once the detail
// rungs are all taken. ?detailrung=<n> holds one (0: none; lab); ?detail=max holds the top.
//
// Debug: ?tier=2 holds a tier (?detail=max holds 0: detail.ts) (and the rate as it stands, and the island's antialias);
// ?rate=60 forces the lock (under THE SIXTY POLICY: holds the base rate); ?governor logs each change.
// prefers-reduced-motion starts, and stays, at tier 4.

export const TIER_MAX = 4;
/** An adapter string that names a software renderer (class software, below). Also the islands page's: the film there
 *  (page/fallback.ts; Jack's call 7, October 28). This module imports nothing, so the page reads it without the engine. */
export const SOFTWARE = /swiftshader|llvmpipe|softpipe|lavapipe|basic render|microsoft basic|software|\bwarp\b/;
/** The lowest tier that moves: the floor, however slow the machine (THE FLOOR). Never stepped below. */
export const FLOOR_TIER = 3;
/** The floor's antialias for an MSAA island that names no `antialiasStep`: one post pass, the cheapest. */
export const FLOOR_AA = 'fxaa' as const;
/** The rule's start tier from which the floor's antialias is taken from the first frame, made by the reveal's compile
 *  (THE START): a part the rule starts at tier 2 or the floor (Intel Iris and UHD, an AMD APU before RDNA, an MX, a
 *  phone, software) will walk down to the floor, where the switch would remake every scene pipeline (about a second)
 *  and so is never offered after a reveal slower than 400 ms (engine.ts). Taken at the start it costs no pipeline. */
export const FLOOR_AA_START = 2;
/** The engine's own sheds at the floor (THE FLOOR, part B): the sea at half its steps (water/index.ts), the plant
 *  kit's budget and its far cards sooner (kit/plants), the gulls stood down (touches/gulls.ts). */
export type FloorShed = 'water' | 'kit' | 'touches';
/** Whether an engine shed is in force at the floor: all of them unless ?floorshed= names some (a comma list, or none). */
export function floorShedOn(q: URLSearchParams | null | undefined, name: FloorShed): boolean {
  const v = q?.get('floorshed');
  if (v === null || v === undefined || v === '' || v === 'all') return true;
  return v.split(',').includes(name);
}
/** A mount's first tier (types.ts, MountOptions.startTier): a tier, or the floor. */
export type StartTier = number | 'floor';
const WINDOW_MS = 500;
/** A window with fewer than six drawn frames is closed at this length (a machine under 4 fps is judged too). */
const LONG_WINDOW_MS = 1500;
const UP_WINDOWS = 6;
/** Comfortable windows at tier 0 under the lock before the full rate is tried once more (20 s). */
const RETRY_WINDOWS = 40;
/** Windows after a mount in which nothing is judged: textures are still arriving, shaders compiling, and the
 *  display's own period is still being read (seen on his screen: a 120 Hz display read as 100 Hz for the first
 *  second, three quarters of its frames counted late, and the island locked to 60 before it had drawn its fifth
 *  frame). Three seconds. Three windows under 15 fps in a row (after the first) are judged inside it (THE START). */
const WARM_WINDOWS = 6;
/** Uneven windows in a row (none heavy needed) before an uneven picture costs a tier (three seconds). */
const UNEVEN_WINDOWS = 6;
/** ms the tier must hold, judged, before the governor calls it settled (settled(), below). */
const SETTLED_MS = 4000;
/** Heavy windows in a row at the floor that make a floor miss (five seconds). */
const FLOOR_WINDOWS = 10;
/** Two windows in a row this many times the 60 Hz budget (or the period in force, if longer) step by two tiers;
 *  VERY_HEAVY_FLOOR times (under 15 fps), straight to the floor, judged inside the warm-up too. */
const VERY_HEAVY = 2.2;
const VERY_HEAVY_FLOOR = 4;
const THIRTY_ON = typeof location === 'undefined' || new URLSearchParams(location.search).get('thirty') !== 'off';
// (30 among them for A STEADY 30, below: once a 30 Hz display is taken, its windows must not read as a faster one,
// which displayPeriod's clamp to 60 made them; the period is only ever read faster from these, so 30 alone moves
// nothing)
const REFRESH_HZ = THIRTY_ON ? [30, 60, 72, 75, 90, 100, 120, 144, 165, 240] : [60, 72, 75, 90, 100, 120, 144, 165, 240];
/**
 * A STEADY 30 (November 10, 2026, the low-end plan's L5: docs/photography-run/islands/LOW-END-PLAN-2026-11-10.md).
 * The display's period was only ever read faster, so animation frames held to about 30 Hz (iOS in Low Power Mode,
 * a laptop's browser saving energy) read as a slow GPU at 60: every window heavy, and the island walked to the floor
 * (Holy Cities, frames held to 30 at a laptop's window: tier 0 to the floor in seconds, its GPU 6 to 12 ms a frame).
 * Two windows in a row of animation frames steady near 33.3 ms, while the GPU's p90 is well inside a 60 Hz frame
 * (THIRTY_GPU of it: the GPU is not what holds the rate), are taken as a 30 Hz display: its period becomes the
 * budget, so the island keeps its tier at 30 fps. A faster rate seen later is taken back as before. Read only where the
 * GPU is timed (WebGPU). ?thirty=off: as before.
 */
const THIRTY = THIRTY_ON;
const THIRTY_GPU = 0.75;

/** THE SIXTY POLICY, or the one before it (?policy=old). */
export type Policy = 'sixty' | 'old';
/** A rung that failed waits RETRY_MS times FAIL_BACKOFF to the power of its earlier fails before it is tried again: 3 s,
 *  12, 48, 192. (10 s first until October 28's call 12: at his window Wyoming's load-time fail kept it at 0.75 for 10 s
 *  where the old policy's retry after six windows took 3.5.) */
const RETRY_MS = 3000;
const FAIL_BACKOFF = 4;
/** A boost, or the display's full rate, where the GPU's median times its cost stays under this share of the budget and
 *  its p90 under UP_HEADROOM_P90 (a luxury: foreseen to fit with room). */
const UP_HEADROOM = 0.8;
const UP_HEADROOM_P90 = 0.95;
/** A tier or the antialias back is tried unless the GPU's median times its cost passes this share of the budget (it has
 *  held there before; a try that fails costs a second and waits its turn, RETRY_MS). */
const TIER_VETO = 1.05;
/** A rung that failed and whose wait (RETRY_MS) has passed is tried again on comfortable frames where its foreseen cost
 *  is within this share of the budget; a try that fails waits four times as long. (Until October 28's call 12, second
 *  part: under TIER_VETO and under 0.9 of the GPU's median when it failed. In an island's first seconds the GPU's time
 *  reads the load's own work, which no pixels follow: Wyoming read 11 to 15 ms at tier 1 while it loaded and 7 to 8 at
 *  tier 0 after it, so its way back waited 10 s on the forecast.) ?govnear=<share> (lab) sets it. */
const TIER_NEAR = 1.1;
/** The share of a frame's GPU cost that does not follow its pixels (a quarter of the pixels saved 40 to 65% on
 *  October 10: 0.35 to 0.6 of it fixed; 0.3 foresees a step's cost a little high). */
const FIXED_COST = 0.3;
/** Comfortable windows before a step up foreseen to fit easily (the GPU's median, times its cost, under EASY of the
 *  budget); else UP_WINDOWS. */
const EASY = 0.6;
const EASY_WINDOWS = 3;
/** MSAA given back for the antialias step's post pass, as a share of the frame's cost (4x MSAA at his window cost 0.8 to
 *  2.5 ms of 11 to 19; October 10's audit). */
const MSAA_COST = 1.3;
/** An uneven picture (late frames, by the frames' own times) costs a rung where the GPU's p90 is within this share of the
 *  budget: two windows, at any tier (timed); untimed, UNEVEN_WINDOWS at tier 0 as before. */
const UNEVEN_GPU = 0.85;
/** The boosts: offered where the top reaches this much over device pixels; the most pixels drawn: a 4K screen's. */
const BOOST_MIN = 1.15;
const BOOST_MAX_PX = 3840 * 2160;
/** THE DETAIL RUNGS: how many; a rung's GPU cost over the one below, foreseen until it has been drawn; the judged
 *  windows after the step over which the GPU says what it cost (five seconds, and their 75th percentile: an island's
 *  detail arrives over seconds, a chunk or a chooser's pick at a time, so the first windows read it low). */
export const DETAIL_RUNGS = 2;
const DETAIL_COST = 1.6;
const DETAIL_LEARN = 10;
/** The live governor's boosts (render scales over device pixels, smallest first), for the targets' ladder. */
let boostScales: number[] = [];

export interface TierSpec {
  /** Backing-store scale on top of the device pixel ratio. */
  scale: number;
  /** Shadow map side in texels. */
  shadow: number;
  /** A still frame: nothing moves by itself. */
  still: boolean;
}

const TIERS: TierSpec[] = [
  { scale: 1, shadow: 4096, still: false },
  { scale: 0.75, shadow: 4096, still: false },
  { scale: 0.5, shadow: 4096, still: false },
  { scale: 0.375, shadow: 1024, still: false },
  { scale: 0.5, shadow: 1024, still: true },
];
/** The render scales of the tiers the governor steps through on frame time (0 to FLOOR_TIER), largest first: the
 *  sizes whose scene-pass targets the frame keeps made ahead of a step (targets.ts). The still's 0.5 is tier 2's. */
export const TIER_SCALES: readonly number[] = [...new Set(TIERS.slice(0, FLOOR_TIER + 1).map((t) => t.scale))];
/** THE SMALL STEPS: the scene pass's scales inside a tier, by tier (the first is the tier's own; tiers past these have
 *  none). */
const SUB_SCALES: readonly (readonly number[])[] = [
  [1, 0.875, 0.8],
  [0.75, 0.62],
];
/** Whether the live governor takes THE SMALL STEPS (THE SIXTY POLICY), for the targets' ladder. */
let subsOn = false;
const SMALL_SCALES: readonly number[] = [...new Set([...SUB_SCALES.flat(), ...TIER_SCALES])].sort((a, b) => b - a);
/** The render scales a step may need, largest first: the live governor's boosts (THE SIXTY POLICY), then TIER_SCALES
 *  (with THE SMALL STEPS between them where they are taken). */
export function ladderScales(): readonly number[] {
  const own = subsOn ? SMALL_SCALES : TIER_SCALES;
  return boostScales.length ? [...boostScales.slice().reverse(), ...own] : own;
}

// ---- THE START: the first tier from what the browser says before the first draw

/** What the start rule reads (engine.ts fills it after the renderer is made, before the island is built). */
export interface DeviceInputs {
  /** The adapter as the browser names it: WebGL's renderer (unmasked where allowed), or WebGPU's vendor,
   *  architecture, device and description joined. */
  adapter: string;
  backend: 'webgpu' | 'webgl2';
  /** The drawing buffer's pixels at tier 0 (the window's CSS px times min(devicePixelRatio, 2), squared). */
  pixels: number;
  /** navigator.hardwareConcurrency, navigator.deviceMemory (GB), where the browser gives them. */
  cores: number | null;
  memory: number | null;
  /** WebGPU's fallback adapter (software). */
  fallback?: boolean;
  /** A touch screen (navigator.maxTouchPoints over 1). Read only where the adapter's name cannot tell a phone or a
   *  tablet from a computer: Safari's "Apple GPU". */
  touch?: boolean;
}

export interface StartDecision {
  tier: number;
  /** the class the rule read from the adapter: software, intel-hd, intel-iris, intel-arc-igpu, amd-igpu,
   *  amd-igpu-rdna, nvidia-mx, mobile, apple-base, strong (a part known as strong), unknown */
  class: string;
  why: string;
  /** who chose: the rule, the mount's startTier, ?starttier, ?tier or reduced motion */
  by: 'rule' | 'mount' | 'address' | 'forced';
  /** the floor's antialias taken from the first frame (a rule's start at the floor) */
  postAA: boolean;
  inputs: DeviceInputs;
}

/**
 * The start rule, conservative: only a part named weak starts below tier 0. Tiers are for a 1920x1080 drawing buffer
 * (2.1 MP); over 4.2 MP one more, under 1.2 MP one fewer; a weak part with four cores or fewer, or 4 GB or less, one
 * more. Pure (no DOM), so it can be run on strings alone (engine-r7's floor builder checked it so; types.ts, THE FLOOR).
 */
export function startTierFor(d: DeviceInputs): { tier: number; class: string; why: string } {
  const a = d.adapter.toLowerCase();
  const mp = d.pixels / 1e6;
  const px = `${mp.toFixed(1)} MP`;
  if (d.fallback || SOFTWARE.test(a))
    return { tier: FLOOR_TIER, class: 'software', why: 'a software renderer: the floor' };
  let base: number | null = null;
  let cls = 'unknown';
  if (/mali|adreno|powervr|img tec|apple a\d+ gpu|videocore/.test(a)) [base, cls] = [FLOOR_TIER, 'mobile'];
  else if (/intel/.test(a)) {
    if (/arc\(tm\) [ab]\d|arc [ab]\d|xe-hpg|\bdg2\b/.test(a)) cls = 'strong';
    else if (/arc\(tm\) graphics|arc graphics|xe-lpg/.test(a)) [base, cls] = [1, 'intel-arc-igpu'];
    else if (/iris|gen-1[12]/.test(a)) [base, cls] = [2, 'intel-iris'];
    else if (/u?hd graphics|gen-\d\b|gen-9|\bhd \d{3}/.test(a)) [base, cls] = [FLOOR_TIER, 'intel-hd'];
    else [base, cls] = [2, 'intel-igpu'];
  } else if (/amd|radeon|ati technologies/.test(a)) {
    if (/radeon\(tm\) (\d{3})m|radeon (\d{3})m\b/.test(a)) [base, cls] = [1, 'amd-igpu-rdna'];
    else if (/radeon\(tm\) graphics|radeon graphics|vega \d\b|radeon vega|radeon r\d graphics|radeon\(tm\) r\d/.test(a)) [base, cls] = [2, 'amd-igpu'];
    else cls = /radeon|rx |pro w/.test(a) ? 'strong' : 'unknown';
  } else if (/nvidia|geforce|quadro|rtx/.test(a)) {
    if (/\bmx ?\d{3}|geforce gt \d|geforce 9\d0m|geforce 8\d0m/.test(a)) [base, cls] = [2, 'nvidia-mx'];
    else cls = 'strong';
  } else if (/apple m\d+/.test(a)) {
    if (/apple m\d+ (pro|max|ultra)/.test(a)) cls = 'strong';
    else return mp > 3.5 ? { tier: 1, class: 'apple-base', why: `an Apple M-series base part at ${px}: tier 1` } : { tier: 0, class: 'apple-base', why: `an Apple M-series base part at ${px}` };
  } else if (/\bapple gpu\b|^apple( apple)*$/.test(a)) {
    // Safari's name for every Apple part, on a Mac, an iPhone or an iPad alike: WebKit masks WebGL's renderer as
    // "Apple GPU" and WebGPU's info says "apple" alone (WebKit 27.2: 'apple apple apple apple Apple GPU'). Read as
    // unknown, every iPad and every Mac in Safari started at tier 0 (browsers, November 6; a phone's live island asks
    // for the floor itself, page.ts). A touch screen is a phone or a tablet: mobile, as Android's are. A Mac is read as
    // most Macs are, a base M-series part, since the name cannot tell an Air from a Max (a strong one climbs back to
    // tier 0 after six comfortable windows).
    if (d.touch) [base, cls] = [FLOOR_TIER, 'mobile'];
    else return mp > 3.5 ? { tier: 1, class: 'apple-base', why: `Safari's Apple GPU, read as an M-series base part at ${px}: tier 1` } : { tier: 0, class: 'apple-base', why: `Safari's Apple GPU, read as an M-series base part at ${px}` };
  }
  if (base === null) return { tier: 0, class: cls, why: cls === 'unknown' ? 'not a part the rule knows: tier 0, as before' : 'a part the rule knows as strong: tier 0' };
  let tier = base;
  const why = [`${cls}: tier ${base} at 2.1 MP`];
  if (mp > 4.2) (tier++, why.push(`${px}: +1`));
  else if (mp < 1.2) (tier--, why.push(`${px}: -1`));
  if ((d.cores !== null && d.cores <= 4) || (d.memory !== null && d.memory <= 4)) (tier++, why.push(`${d.cores ?? '?'} cores, ${d.memory ?? '?'} GB: +1`));
  tier = Math.max(0, Math.min(FLOOR_TIER, tier));
  return { tier, class: cls, why: why.join(', ') };
}

/** A window's typical frame interval (ms) as a display period: a common refresh rate where it is near one. */
function displayPeriod(med: number): number {
  const hz = REFRESH_HZ.reduce((a, b) => (Math.abs(med * b - 1000) < Math.abs(med * a - 1000) ? b : a));
  return Math.abs(med * hz - 1000) < 60 ? 1000 / hz : Math.min(1000 / 60, Math.max(1000 / 240, med));
}

const median = (a: number[]): number => a.slice().sort((x, y) => x - y)[Math.floor(a.length * 0.5)];
const r1 = (x: number): number => Math.round(x * 10) / 10;

export type RateLock = 'off' | 'on' | 'session' | 'forced';
export interface GovernorChange {
  at: number;
  tier: number;
  lock: RateLock;
  /** the antialias step taken (MSAA given up for a post pass) */
  postAA: boolean;
  /** the floor lock: the drawn rate near 30 Hz (THE FLOOR) */
  floorLock?: boolean;
  /** the floor state an island sheds on (THE FLOOR) */
  floor?: boolean;
  /** the boost's render scale over device pixels, where one is drawn (THE SIXTY POLICY) */
  boost?: number;
  /** the detail rung, where one is taken (THE DETAIL RUNGS) */
  detail?: number;
  /** the scene pass's scale, at a small step inside the tier (THE SMALL STEPS) */
  scale?: number;
  why: string;
  /** the window that caused it: drawn frames' median, p75 and p95 ms, the share late, the GPU's median ms */
  stats?: WindowStats;
}
export interface WindowStats {
  med: number;
  p75: number;
  p95: number;
  late: number;
  gpu?: number;
  gpu90?: number;
}
/** The fails map's key for the antialias step: a failure there sends the island to tier 1. */
const AA_RUNG = 0.5;
/** The fails map's keys for the floor's own sheds: two failed give-backs keep a shed for the session. */
const FLOOR_LOCK_RUNG = FLOOR_TIER + 0.25;
const FLOOR_ON_RUNG = FLOOR_TIER + 0.5;
type Listener = (tier: number, g: IslandGovernor) => void;
/** What a page reads to choose on a measurement (types.ts, IslandHandle.governor). */
export interface SettledState {
  tier: number;
  /** the tier has held SETTLED_MS of judged frames without a step */
  settled: boolean;
  /** at the floor and still over budget: the floor tier heavy for FLOOR_WINDOWS windows */
  floorMiss: boolean;
  /** ?tier or reduced motion holds the tier: nothing is measured */
  forced: boolean;
  /** performance.now() ms of the last change (tier, rate lock, antialias step), or of the governor's making */
  since: number;
}

/** One state held (tier, antialias step, stride): its drawn frames and GPU ms, the last RING of each. */
interface Held {
  state: string;
  ms: number;
  frames: number;
  drawn: number[];
  gpu: number[];
}
const RING = 600;
const pct = (a: number[], f: number): number | null => {
  if (!a.length) return null;
  const s = a.slice().sort((x, y) => x - y);
  return r1(s[Math.min(s.length - 1, Math.floor(s.length * f))]);
};

/** governor.report() (THE REPORT). */
export interface GovernorReport {
  start: StartDecision | null;
  now: { policy: Policy; tier: number; boost: number; detail: number; sub: number; scale: number; postAA: boolean; lock: RateLock; stride: number; displayHz: number; floor: boolean; forced: boolean };
  /** THE SIXTY POLICY's boosts offered here (render scales over device pixels), smallest first */
  boosts: number[];
  floor: { tier: number; at: boolean; shed: string[]; miss: boolean };
  /** the last 24 changes, oldest first */
  changes: GovernorChange[];
  /** per state held, in the order first held: ms held, drawn frames, their interval's median and p95 ms, the GPU's */
  held: { state: string; ms: number; frames: number; median: number | null; p95: number | null; gpu: { median: number | null; p95: number | null; n: number } | null }[];
  /** where the GPU's ms come from: 'submit-to-done' (the engine fed gpu(ms)) or null */
  gpuTimer: string | null;
}

export class IslandGovernor {
  tier = 0;
  /** The tier held by ?tier or by reduced motion, or null when the governor is free. */
  readonly forced: number | null;
  /** off: every animation frame; on: every second one; session: locked for good; forced: ?rate=60. */
  lock: RateLock = 'off';
  /** The display's frame period, ms. */
  period = 1000 / 60;
  changes: GovernorChange[] = [];
  /** The antialias step is taken: MSAA given up for a post pass (only where `aaStep` or `aaFloor` allows it). */
  postAA = false;
  /** Whether the island has the antialias step at tier 0 (its antialias is MSAA, it names `antialiasStep`, and no
   *  ?aa= holds it); the engine says. */
  aaStep = false;
  /** Whether the floor may take the antialias step (an MSAA island, no ?aa=, a quick reveal); the engine says. */
  aaFloor = false;
  /** The floor lock: the drawn rate held near 30 Hz on any display (THE FLOOR). */
  floorLock = false;
  /** The start decision (THE START), set by the engine before the island is built. */
  start: StartDecision | null = null;
  /** THE SIXTY POLICY, or ?policy=old. */
  readonly policy: Policy;
  /** The boost drawn at tier 0: 0 none, n the nth of the boosts (THE SIXTY POLICY). */
  boost = 0;

  private log: boolean;
  /** ?boost=<n> (lab): a boost held, as ?tier holds a tier */
  private boostHeld: number | null;
  /** The detail rung taken: 0 none, 1 to DETAIL_RUNGS (THE DETAIL RUNGS). */
  detail = 0;
  /** THE SMALL STEPS: the step inside the tier (SUB_SCALES[tier][sub]); 0 the tier's own scale. */
  sub = 0;
  private subbed: TierSpec | null = null;
  /** ?detailrung=<n> (lab), or max detail's top: a detail rung held */
  private detailHeld: number | null;
  /** what each detail rung was read to cost over the one below (THE DETAIL RUNGS) */
  private detailCost = new Map<number, number>();
  /** a detail rung just stepped up to, the GPU's median below it, and the judged windows since */
  private detailLearn: { level: number; before: number; windows: number; gpu: number[] } | null = null;
  private detailListeners = new Set<(level: number, g: IslandGovernor) => void>();
  /** THE SIXTY POLICY's fails by rung (b1, b2, t0, t0aa, t1, t2, t3, full): how many and the last one's time */
  private rungFails = new Map<string, { n: number; at: number; gpu?: number }>();
  private boosted: TierSpec | null = null;
  private raw: number[] = [];
  private drawn: number[] = [];
  private sinceDraw = 0;
  private winStart = 0;
  private faster = 0;
  /** windows in a row of a steady 30 Hz cadence with the GPU well inside 60 (A STEADY 30) */
  private thirtyRun = 0;
  private settle = WARM_WINDOWS;
  private good = 0;
  private slowRun = 0;
  private heavyRun = 0;
  private veryRun = 0;
  private extremeRun = 0;
  private prevDt = 0;
  /** ?steprule=old: the rule before (any slow window, uneven or heavy, counts toward every step) */
  private oldRule: boolean;
  /** TIER_NEAR, or ?govnear=<share> (lab; ?near is the near shadow maps', light.ts) */
  private near: number;
  /** ?fullrate=on (lab): the step above the base rate at the top of the ladder (THE SIXTY POLICY; off since October 29) */
  private fullRate: boolean;
  /** THE SMALL STEPS taken (the sixty policy, unless ?steps=tiers) */
  private smallSteps: boolean;
  private retried = false;
  private fails = new Map<number, number>();
  private listeners = new Set<Listener>();
  private settledListeners = new Set<(s: SettledState) => void>();
  private floorListeners = new Set<(on: boolean, g: IslandGovernor) => void>();
  private floorOn = false;
  private floorHeld: boolean;
  private floorAAShed = false;
  private floorRun = 0;
  private judgedMs = 0;
  private since = typeof performance !== 'undefined' ? performance.now() : 0;
  private settledKey = '';
  private held = new Map<string, Held>();
  private heldNow: Held | null = null;
  private heldAt = 0;
  private gpuWin: number[] = [];
  private gpuSeen = false;
  private lastStats: WindowStats | undefined;
  private onVisibility = (): void => this.reset();

  constructor(search = typeof location !== 'undefined' ? location.search : '') {
    const q = new URLSearchParams(search);
    // max detail (detail.ts) holds tier 0: full pixels, the biggest shadow maps, nothing shed
    const t = q.get('tier') ?? (q.get('detail') === 'max' ? '0' : null);
    const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.forced = t !== null && /^[0-4]$/.test(t) ? Number(t) : reduced ? TIER_MAX : null;
    if (this.forced !== null) this.tier = this.forced;
    this.policy = q.get('policy') === 'old' ? 'old' : 'sixty';
    // THE SIXTY POLICY starts at the base rate (the lock on), the old one at the display's full rate
    if (this.policy === 'sixty') this.lock = 'on';
    if (q.get('rate') === '60') this.lock = 'forced';
    const b = q.get('boost');
    this.boostHeld = b !== null && /^[0-9]$/.test(b) ? Number(b) : null;
    const d = q.get('detailrung');
    this.detailHeld = d !== null && /^[0-9]$/.test(d) ? Math.min(Number(d), DETAIL_RUNGS) : q.get('detail') === 'max' ? DETAIL_RUNGS : null;
    if (this.detailHeld !== null) this.detail = this.detailHeld;
    this.log = q.has('governor');
    this.oldRule = q.get('steprule') === 'old';
    const near = Number(q.get('govnear'));
    this.near = q.has('govnear') && near > 0 && near < 4 ? near : TIER_NEAR;
    this.fullRate = q.get('fullrate') === 'on';
    // THE SMALL STEPS (the sixty policy's; ?steps=tiers in the lab: the tiers alone, as before October 29)
    this.smallSteps = this.policy === 'sixty' && q.get('steps') !== 'tiers';
    subsOn = this.smallSteps;
    this.floorHeld = q.get('floor') === 'on';
    this.floorOn = this.floorHeld;
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibility);
  }

  dispose(): void {
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibility);
    this.listeners.clear();
    this.settledListeners.clear();
    this.floorListeners.clear();
    this.detailListeners.clear();
  }

  /**
   * The first tier (THE START), before the island is built: `asked` (a mount's startTier) wins over the rule, and
   * ?starttier= over both; ?tier and reduced motion over all. `aaFloor` says whether the floor's antialias may be
   * taken from the first frame (it is, on a rule's start at FLOOR_AA_START or lower). Returns the decision, also kept as `start`.
   */
  setStart(inputs: DeviceInputs, asked: StartTier | null, address: string | null, aaFloor: boolean): StartDecision {
    const rule = startTierFor(inputs);
    const parse = (v: StartTier | string | null): number | null =>
      v === null || v === undefined || v === '' ? null : v === 'floor' ? FLOOR_TIER : Number.isFinite(Number(v)) ? Math.max(0, Math.min(FLOOR_TIER, Math.round(Number(v)))) : null;
    const fromAddress = parse(address);
    const fromMount = parse(asked);
    let d: StartDecision;
    if (this.forced !== null) d = { tier: this.forced, class: rule.class, why: '?tier or reduced motion holds the tier', by: 'forced', postAA: false, inputs };
    else if (fromAddress !== null) d = { tier: fromAddress, class: rule.class, why: `?starttier=${address}`, by: 'address', postAA: false, inputs };
    else if (fromMount !== null) d = { tier: fromMount, class: rule.class, why: `the mount asked ${asked}`, by: 'mount', postAA: false, inputs };
    else d = { tier: rule.tier, class: rule.class, why: rule.why, by: 'rule', postAA: rule.tier >= FLOOR_AA_START && aaFloor, inputs };
    this.start = d;
    if (this.forced === null) {
      this.tier = d.tier;
      if (d.postAA) this.postAA = true;
    }
    if (this.log) console.info(`island governor: start ${JSON.stringify(d)}`);
    return d;
  }

  /** Called with the new tier whenever the tier, the rate lock, the antialias step or the floor lock changes.
   *  Returns the way to stop listening. */
  onChange(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** fn(level) whenever the detail rung changes (THE DETAIL RUNGS). Returns the way to stop listening. */
  onDetail(fn: (level: number, g: IslandGovernor) => void): () => void {
    this.detailListeners.add(fn);
    return () => this.detailListeners.delete(fn);
  }

  /** The floor state an island sheds its own weight on (THE FLOOR): at the floor tier, heavy there, the governor's
   *  own sheds spent. */
  get floor(): boolean {
    return this.floorOn;
  }

  /** fn(on) whenever `floor` changes (THE FLOOR). Returns the way to stop listening. */
  onFloor(fn: (on: boolean, g: IslandGovernor) => void): () => void {
    this.floorListeners.add(fn);
    return () => this.floorListeners.delete(fn);
  }

  /** For a compile's unseen frame (engine.ts, compileAll; THE FLOOR): while `floor` is on, every onFloor listener is
   *  told it is off, so what the island draws off the floor (the gulls, Wyoming's riders and elk, Abisko's spindrift,
   *  High places' mist) is in that frame and its pipelines are made there, not in flight when a machine that mounted at
   *  the floor rises off it. Returns the way back (the listeners told it is on again), run as soon as the frame is drawn.
   *  Not a change: nothing is recorded in the report and nothing is logged. Off the floor it does nothing. */
  offForCompile(): () => void {
    if (!this.floorOn) return () => {};
    this.floorOn = false;
    for (const fn of this.floorListeners) fn(false, this);
    return () => {
      if (this.floorOn) return;
      this.floorOn = true;
      for (const fn of this.floorListeners) fn(true, this);
    };
  }

  /** The settled tier and a sustained miss at the floor (SettledState; types.ts, IslandHandle.governor). */
  settled(): SettledState {
    const forced = this.forced !== null;
    const floorMiss = !forced && this.tier === FLOOR_TIER && this.floorRun >= FLOOR_WINDOWS;
    return { tier: this.tier, settled: forced || this.judgedMs >= SETTLED_MS, floorMiss, forced, since: Math.round(this.since) };
  }

  /** fn(settled()) whenever its settled, tier or floorMiss changes. Returns the way to stop listening. */
  onSettled(fn: (s: SettledState) => void): () => void {
    this.settledListeners.add(fn);
    return () => this.settledListeners.delete(fn);
  }

  private tellSettled(): void {
    const st = this.settled();
    const key = `${st.tier} ${st.settled} ${st.floorMiss}`;
    if (key === this.settledKey) return;
    this.settledKey = key;
    if (this.log) console.info(`island governor: settled ${JSON.stringify(st)}`);
    for (const fn of this.settledListeners) fn(st);
  }

  /** What the present tier asks of the engine (a boost's render scale at tier 0, THE SIXTY POLICY). */
  get spec(): TierSpec {
    if (this.boost > 0 && this.tier === 0) {
      const scale = boostScales[this.boost - 1] ?? 1;
      if (this.boosted?.scale !== scale) this.boosted = { ...TIERS[0], scale };
      return this.boosted;
    }
    const sc = this.sub > 0 ? SUB_SCALES[this.tier]?.[this.sub] : undefined;
    if (sc !== undefined) {
      if (this.subbed?.scale !== sc || this.subbed.shadow !== TIERS[this.tier].shadow) this.subbed = { ...TIERS[this.tier], scale: sc };
      return this.subbed;
    }
    return TIERS[this.tier];
  }

  /** THE SMALL STEPS below the present one inside its tier (0 where none, or the policy takes none). */
  private subsBelow(tier = this.tier, sub = this.sub): number {
    return this.smallSteps ? Math.max(0, (SUB_SCALES[tier]?.length ?? 1) - 1 - sub) : 0;
  }

  /** The boosts offered (THE SIXTY POLICY), from the drawing buffer's pixels at tier 0 and its pixels per CSS px:
   *  toward 2 per CSS px, each about twice the last's pixels, at most BOOST_MAX_PX; none where `allowed` is false (the
   *  engine's: the GPU untimed, the canvas scaler) or under the old policy. Called at the mount and at each resize; a
   *  boost drawn whose scale changes is given up (the ladder climbs again). */
  setBoosts(pixels: number, ratio: number, allowed: boolean): void {
    const was = boostScales.join();
    boostScales = [];
    if (this.policy === 'sixty' && allowed && pixels > 0) {
      const top = Math.min(2 / Math.max(1, ratio), Math.sqrt(BOOST_MAX_PX / pixels));
      if (top >= BOOST_MIN) {
        const first = Math.min(Math.SQRT2, top);
        boostScales.push(Math.round(first * 1000) / 1000);
        if (top > first * 1.1) boostScales.push(Math.round(top * 1000) / 1000);
      }
    }
    if (this.log && boostScales.join() !== was) console.info(`island governor: boosts ${boostScales.join(', ') || 'none'}`);
    const held = this.boostHeld === null ? null : Math.min(this.boostHeld, boostScales.length);
    if (held !== null && held !== this.boost) this.set(this.tier, this.lock, `?boost=${this.boostHeld}`, this.postAA, this.floorLock, held);
    else if (held === null && this.boost > 0 && boostScales.join() !== was) this.set(this.tier, this.lock, 'the window changed: the boost again from none', this.postAA, this.floorLock, 0);
  }

  /** The animation frames per drawn frame at the base rate (THE SIXTY POLICY): the clean fraction of the display's rate
   *  nearest 60 Hz and not under it. */
  get baseStride(): number {
    return Math.max(1, Math.floor(this.displayHz / 60 + 0.01));
  }

  /** The display's refresh rate as measured, Hz. */
  get displayHz(): number {
    return Math.round(1000 / this.period);
  }

  /** Whether the display is fast enough for a clean half rate (90 Hz and up). */
  private get canLock(): boolean {
    return this.period < (1000 / 90) * 1.06;
  }

  /** Animation frames per drawn frame: 1, or 2 under the lock (a fast display held to a clean half); under the floor
   *  lock the clean fraction of the display's rate nearest 30 Hz, at least 2 (60 Hz: 2, 120: 4, 144: 4). */
  get stride(): number {
    if (this.floorLock) return Math.max(2, Math.floor(this.displayHz / 30 + 0.01));
    if (this.policy === 'sixty') return this.lock === 'off' ? 1 : this.baseStride;
    return this.lock !== 'off' && this.canLock ? 2 : 1;
  }

  /** Forget the current window (a hidden page, a pause, a resize). */
  reset(): void {
    // a second's grace after a hidden page, a pause or a resize
    this.settle = Math.max(this.settle, 2);
    this.raw.length = 0;
    this.drawn.length = 0;
    this.gpuWin.length = 0;
    this.sinceDraw = 0;
    this.winStart = 0;
    this.veryRun = 0;
    this.extremeRun = 0;
  }

  /** A head start for the display period: intervals between animation frames measured while nothing was drawn. */
  prime(intervals: number[]): void {
    const ok = intervals.filter((d) => d > 0 && d < 250);
    if (ok.length < 6) return;
    const seen = displayPeriod(median(ok));
    if (seen < this.period * 0.94) this.setPeriod(seen);
  }

  /** The GPU's ms for the last drawn frame (the engine's, ?diag or ?gputime on WebGPU): kept per state held
   *  for the report, and the window's median beside each change. */
  gpu(ms: number): void {
    if (!(ms > 0 && ms < 2000)) return;
    this.gpuSeen = true;
    this.gpuWin.push(ms);
    const h = this.heldNow;
    if (h) (h.gpu.push(ms), h.gpu.length > RING && h.gpu.shift());
  }

  private setPeriod(p: number): void {
    if (p === this.period) return;
    this.period = p;
    if (this.log) console.info(`island governor: display ${this.displayHz} Hz`);
  }

  /** The state held now, for the report: tier, antialias step, stride. */
  private holdState(now: number): Held {
    const key = `tier ${this.tier}${this.postAA ? ' post-aa' : ''}${this.boost > 0 && this.tier === 0 ? ` x${this.spec.scale}` : ''}${this.sub > 0 ? ` @${this.spec.scale}` : ''}${this.detail > 0 ? ` d${this.detail}` : ''} stride ${this.stride}`;
    const h0 = this.heldNow;
    if (h0 && h0.state === key) return h0;
    if (h0) h0.ms += now - this.heldAt;
    this.heldAt = now;
    let h = this.held.get(key);
    if (!h) this.held.set(key, (h = { state: key, ms: 0, frames: 0, drawn: [], gpu: [] }));
    this.heldNow = h;
    return h;
  }

  /** One animation frame: `dt` ms since the last one, at time `now` (ms); `drew` says whether a frame was drawn. */
  tick(dt: number, now: number, drew: boolean): void {
    // a gap (a hidden page, a pause, a stall) forgets the window; an interval over 250 ms after another over 120 ms
    // is a slow machine's frame, and is judged (THE START)
    // (THE SIXTY POLICY: a gap is over 10 s, not 2: a software renderer drew every frame in 2.4 to 3.2 s, so every
    // frame was a gap, nothing was judged and the floor's sheds never came; the devices audit, October 28)
    const gap = dt <= 0 || dt > (this.policy === 'sixty' ? 10000 : 2000) || (dt > 250 && this.prevDt <= 120);
    this.prevDt = dt;
    if (gap) {
      this.reset();
      return;
    }
    if (!this.winStart) this.winStart = now;
    this.raw.push(dt);
    this.sinceDraw += dt;
    if (drew) {
      this.drawn.push(this.sinceDraw);
      const h = this.holdState(now);
      h.frames++;
      h.drawn.push(this.sinceDraw);
      if (h.drawn.length > RING) h.drawn.shift();
      this.sinceDraw = 0;
    }
    const span = now - this.winStart;
    // the still draws only under the pointer, so there the animation frames themselves are what is judged
    const still = this.spec.still;
    // (THE SIXTY POLICY: a window under 2 fps stays open until it holds three drawn frames, the fewest judged; closed
    // at 1.5 s with one, a software renderer's windows were all dropped and its floor's sheds never came)
    if (span < WINDOW_MS || (!still && this.drawn.length < 6 && (span < LONG_WINDOW_MS || (this.policy === 'sixty' && this.drawn.length < 3)))) return;
    const raw = this.raw.slice();
    const s = (still ? raw : this.drawn).slice().sort((a, b) => a - b);
    const gpuMed = this.gpuWin.length ? median(this.gpuWin) : undefined;
    const gpu90 = this.gpuWin.length ? this.gpuWin.slice().sort((a, b) => a - b)[Math.min(this.gpuWin.length - 1, Math.floor(this.gpuWin.length * 0.9))] : undefined;

    this.raw.length = 0;
    this.drawn.length = 0;
    this.gpuWin.length = 0;
    this.winStart = now;
    // the display's frame period: two windows in a row faster than the period held, the slower of the two
    if (raw.length >= 6) {
      const seen = displayPeriod(median(raw));
      if (seen < this.period * 0.94) {
        if (this.faster) this.setPeriod(Math.max(seen, this.faster));
        this.faster = seen;
      } else this.faster = 0;
      // A STEADY 30 (above)
      if (THIRTY && gpu90 !== undefined && this.period < (1000 / 30) * 0.94) {
        const r = raw.slice().sort((a, b) => a - b);
        const q25 = r[Math.floor(r.length * 0.25)];
        const q75 = r[Math.floor(r.length * 0.75)];
        const steady = Math.abs(median(raw) - 1000 / 30) < 2.5 && q25 > 1000 / 30 - 4 && q75 < 1000 / 30 + 4;
        this.thirtyRun = steady && gpu90 < (1000 / 60) * THIRTY_GPU ? this.thirtyRun + 1 : 0;
        if (this.thirtyRun >= 2) {
          this.thirtyRun = 0;
          this.faster = 0;
          this.setPeriod(1000 / 30);
        }
      }
    }
    if (this.forced !== null) {
      this.tellSettled();
      return;
    }
    if (s.length < 3) return;
    const med = s[Math.floor(s.length * 0.5)];
    const p75 = s[Math.floor(s.length * 0.75)];
    const p95 = s[Math.min(s.length - 1, Math.floor(s.length * 0.95))];
    const mean = s.reduce((a, b) => a + b, 0) / s.length;
    const P = still ? this.period : this.period * this.stride;
    // very heavy (THE START): against the 60 Hz budget, or the period in force where that is longer
    const budget = Math.max(P, 1000 / 60);
    const veryHeavy = med > budget * VERY_HEAVY && p75 > budget * VERY_HEAVY;
    const extreme = med > budget * VERY_HEAVY_FLOOR && p75 > budget * VERY_HEAVY_FLOOR;
    this.extremeRun = extreme ? this.extremeRun + 1 : 0;
    if (this.settle > 0) {
      // the warm-up (WARM_WINDOWS), or a second's grace after a change; a picture under 15 fps is no warm-up: two
      // such windows in a row are judged, never the mount's first (its uploads)
      // (three inside the warm-up, not two: his Mac must never take a first second of uploads for a slow machine)
      if (this.settle === WARM_WINDOWS) this.extremeRun = 0;
      this.settle--;
      if (this.extremeRun < 3) return;
    }
    this.judgedMs += span;
    // slow: most frames late, or a quarter of them doubled; it takes two such windows in a row (a second) to
    // act, so one burst of work does not cost the island its quality
    // or uneven: one frame in twelve or more takes a period too long. Seen on his 120 Hz screen (October 8): a
    // fifth of the frames doubled, the median still on time, and the picture switching between 8.3 and 16.7 ms
    // four hundred times in twelve seconds, which judders worse than a steady 60 and which the two tests above
    // let through
    // late: over its slot by half a display period or more (at stride 1, 1.5 periods, as before; at the 60 lock on
    // 120 Hz, 20.8 ms: a frame shown one vsync late at 25 ms sat on the old line, P x 1.5, and was not counted)
    const late = s.filter((d) => d > (this.policy === 'sixty' && !still ? P + this.period * 0.5 : P * 1.5)).length / s.length;
    const heavy = med > P * 1.35 || (p75 > P * 1.6 && mean > P * 1.25);
    const slow = heavy || late >= 0.08;
    this.slowRun = slow ? this.slowRun + 1 : 0;
    this.heavyRun = heavy ? this.heavyRun + 1 : 0;
    this.veryRun = veryHeavy ? this.veryRun + 1 : 0;
    this.floorRun = heavy && this.tier === FLOOR_TIER ? this.floorRun + 1 : 0;
    this.lastStats = { med: r1(med), p75: r1(p75), p95: r1(p95), late: Math.round(late * 100) / 100, ...(gpuMed !== undefined ? { gpu: r1(gpuMed), gpu90: r1(gpu90 as number) } : {}) };
    this.tellSettled();
    const why = `median ${med.toFixed(1)} ms, p75 ${p75.toFixed(1)} ms, ${(late * 100).toFixed(0)}% late against ${P.toFixed(1)} ms${heavy ? '' : ', uneven'}`;
    if (this.policy === 'sixty') {
      this.judgeSixty(mean, p75, P, heavy, slow, why, gpuMed, gpu90);
      return;
    }
    const stepped = (): void => {
      this.slowRun = 0;
      this.heavyRun = 0;
      this.veryRun = 0;
      this.extremeRun = 0;
      this.good = 0;
      this.settle = 1;
    };
    // two very heavy windows above the floor step by two tiers, two under 15 fps straight to the floor (THE START);
    // a fast display is locked to its half rate with it
    if ((this.veryRun >= 2 || this.extremeRun >= 2) && this.tier < FLOOR_TIER) {
      const by = this.extremeRun >= 2 ? FLOOR_TIER - this.tier : Math.min(2, FLOOR_TIER - this.tier);
      const rung = this.tier === 0 && this.postAA ? AA_RUNG : this.tier;
      this.fails.set(rung, (this.fails.get(rung) ?? 0) + 1);
      stepped();
      this.set(this.tier + by, this.lock === 'off' && this.canLock ? (this.retried ? 'session' : 'on') : this.lock, `${why}, very heavy: ${by} tier${by > 1 ? 's' : ''}`);
      return;
    }
    // what may cost quality (the antialias, a tier): heavy windows, two in a row; or an uneven picture that lasts,
    // from tier 0 only (a moment's load, above)
    const stepping = this.oldRule ? this.slowRun >= 2 : this.heavyRun >= 2 || (this.slowRun >= UNEVEN_WINDOWS && this.tier === 0);
    if (slow && this.slowRun >= 2) {
      // first the rate: a fast display that cannot be held is locked to a clean half before any tier is lost
      if (this.lock === 'off' && this.canLock && !this.floorLock) {
        stepped();
        this.set(this.tier, this.retried ? 'session' : 'on', why);
        return;
      }
    }
    if (slow && stepping) {
      // then the antialias, at full pixels, before any pixel is given up
      if (this.tier === 0 && this.aaStep && !this.postAA) {
        stepped();
        this.fails.set(0, (this.fails.get(0) ?? 0) + 1);
        this.set(0, this.lock, why, true);
        return;
      }
      if (this.tier < FLOOR_TIER) {
        stepped();
        const rung = this.tier === 0 && this.postAA ? AA_RUNG : this.tier;
        this.fails.set(rung, (this.fails.get(rung) ?? 0) + 1);
        this.set(this.tier + 1, this.lock, why);
        return;
      }
      // THE FLOOR: never a still. Heavy frames at the floor take the floor's own sheds, in order: the antialias step,
      // the floor lock, then the floor state an island sheds on. Only heavy windows (an uneven one costs nothing here).
      if (heavy && this.tier === FLOOR_TIER) {
        if (this.aaFloor && !this.postAA) {
          stepped();
          this.floorAAShed = true;
          this.set(this.tier, this.lock, `${why}: the floor's antialias`, true);
          return;
        }
        if (!this.floorLock && (this.fails.get(FLOOR_LOCK_RUNG) ?? 0) < 2) {
          stepped();
          this.fails.set(FLOOR_LOCK_RUNG, (this.fails.get(FLOOR_LOCK_RUNG) ?? 0) + 1);
          this.set(this.tier, this.lock, `${why}: the floor lock`, this.postAA, true);
          return;
        }
        if (!this.floorOn) {
          stepped();
          this.fails.set(FLOOR_ON_RUNG, (this.fails.get(FLOOR_ON_RUNG) ?? 0) + 1);
          this.setFloor(true, `${why}: the islands' own sheds`);
          return;
        }
      }
    }
    if (mean < P * 1.08 && p75 < P * 1.15) this.good++;
    else this.good = 0;
    if (this.good < UP_WINDOWS) return;
    // up from the floor: the floor's sheds go back in the reverse order (the islands' first, then the floor lock),
    // each after UP_WINDOWS comfortable windows; then the tier
    if (this.tier === FLOOR_TIER && this.floorOn && !this.floorHeld) {
      if ((this.fails.get(FLOOR_ON_RUNG) ?? 0) < 2) {
        this.good = 0;
        this.settle = 1;
        this.setFloor(false, `${UP_WINDOWS} comfortable windows: the islands' sheds back`);
      }
      return;
    }
    if (this.floorLock) {
      if ((this.fails.get(FLOOR_LOCK_RUNG) ?? 0) < 2) {
        this.good = 0;
        this.settle = 1;
        this.set(this.tier, this.lock, `${UP_WINDOWS} comfortable windows: the floor lock off`, this.postAA, false);
      }
      return;
    }
    // (up from tier 1 lands on the antialias step when it is taken; MSAA comes back last)
    const upRung = this.tier === 1 && this.postAA ? AA_RUNG : this.tier - 1;
    if (this.tier > 0 && (this.fails.get(upRung) ?? 0) < 2) {
      this.good = 0;
      this.settle = 1;
      this.set(this.tier - 1, this.lock, `${UP_WINDOWS} comfortable windows`);
      return;
    }
    if (this.tier === 0 && this.postAA && (this.fails.get(0) ?? 0) < 2) {
      this.good = 0;
      this.settle = 1;
      this.floorAAShed = false;
      this.set(0, this.lock, `${UP_WINDOWS} comfortable windows: MSAA back`, false);
      return;
    }
    // one retry of the full rate, after a long comfortable spell at the full look
    if (this.good >= RETRY_WINDOWS && this.tier === 0 && this.lock === 'on' && !this.retried) {
      this.good = 0;
      this.settle = 1;
      this.retried = true;
      this.set(0, 'off', `${RETRY_WINDOWS} comfortable windows under the lock: the full rate once more`);
    }
  }

  /** THE SIXTY POLICY's rung name for the fails: b<n> a boost, t0 tier 0 with its antialias, t0aa with the antialias
   *  step, t<n> a tier. */
  private rungKey(tier = this.tier, postAA = this.postAA, boost = this.boost, detail = this.detail, sub = this.sub): string {
    return detail > 0 && tier === 0 ? `d${detail}${sub > 0 ? `s${sub}` : ''}` : boost > 0 && tier === 0 ? `b${boost}` : tier === 0 ? (postAA ? 't0aa' : 't0') + (sub > 0 ? `s${sub}` : '') : `t${tier}${sub > 0 ? `s${sub}` : ''}`;
  }

  private rungFailed(key: string, now: number): void {
    const f = this.rungFails.get(key) ?? { n: 0, at: 0 };
    f.n++;
    f.at = now;
    f.gpu = this.lastStats?.gpu;
    this.rungFails.set(key, f);
  }

  /** Whether a rung that failed may be tried again: RETRY_MS after its first fail, FAIL_BACKOFF times as long after each
   *  further one. The base rate's way up untimed (`full`, WebGL2) is tried twice at most. */
  private rungReady(key: string, now: number, timed: boolean): boolean {
    const f = this.rungFails.get(key);
    if (!f) return true;
    if (key === 'full' && !timed && f.n >= 2) return false;
    return now - f.at >= RETRY_MS * FAIL_BACKOFF ** (f.n - 1);
  }

  /** The next rung up from here (THE SIXTY POLICY's ladder; the floor's own sheds aside), and its cost against this
   *  rung's: pixels, or MSAA_COST for the antialias back. Null at the top. */
  private upRung(): { key: string; tier: number; postAA: boolean; boost: number; detail: number; sub: number; cost: number; luxury: boolean } | null {
    const scale = this.spec.scale;
    const px = (s: number): number => FIXED_COST + (1 - FIXED_COST) * s * s;
    // THE SMALL STEPS: up inside the tier first, the detail held
    if (this.smallSteps && this.sub > 0) {
      const s = this.sub - 1;
      const to = SUB_SCALES[this.tier][s];
      return { key: this.rungKey(this.tier, this.postAA, this.boost, this.detail, s), tier: this.tier, postAA: this.postAA, boost: this.boost, detail: this.detail, sub: s, cost: px(to) / px(scale), luxury: false };
    }
    if (this.tier > 0) {
      const t = this.tier - 1;
      // up from tier 1 lands on the antialias step where it is taken; MSAA comes back last; with THE SMALL STEPS, on the
      // smallest of the tier above's
      const s = this.smallSteps ? Math.max(0, (SUB_SCALES[t]?.length ?? 1) - 1) : 0;
      const to = SUB_SCALES[t]?.[s] ?? TIERS[t].scale;
      return { key: this.rungKey(t, this.postAA, 0, 0, s), tier: t, postAA: this.postAA, boost: 0, detail: 0, sub: s, cost: px(to) / px(scale), luxury: false };
    }
    if (this.postAA) return { key: 't0', tier: 0, postAA: false, boost: 0, detail: 0, sub: 0, cost: MSAA_COST, luxury: false };
    if (this.boostHeld === null && this.boost < boostScales.length) {
      const b = this.boost + 1;
      return { key: `b${b}`, tier: 0, postAA: false, boost: b, detail: 0, sub: 0, cost: px(boostScales[b - 1]) / px(scale), luxury: true };
    }
    // THE DETAIL RUNGS, above the boosts
    if (this.detailHeld === null && this.detail < DETAIL_RUNGS) {
      const d = this.detail + 1;
      return { key: `d${d}`, tier: 0, postAA: false, boost: this.boost, detail: d, sub: 0, cost: this.detailCost.get(d) ?? DETAIL_COST, luxury: true };
    }
    return null;
  }

  /** THE SIXTY POLICY's judgement of one judged window (tick has counted the runs and kept lastStats). */
  private judgeSixty(mean: number, p75: number, P: number, heavy: boolean, slow: boolean, why: string, gpuMed: number | undefined, gpu90: number | undefined): void {
    const now = performance.now();
    const timed = gpuMed !== undefined && gpu90 !== undefined;
    const gm = gpuMed ?? 0;
    const g9 = gpu90 ?? 0;
    const stepped = (): void => {
      this.slowRun = 0;
      this.heavyRun = 0;
      this.veryRun = 0;
      this.extremeRun = 0;
      this.good = 0;
      this.settle = 1;
    };
    const hz = (stride: number): string => `${Math.round(this.displayHz / stride)} Hz`;
    // a detail rung just taken: its cost over the rung below, from the GPU's median over DETAIL_LEARN windows
    const learn = this.detailLearn;
    if (learn && (this.detail !== learn.level || this.tier !== 0)) this.detailLearn = null;
    else if (learn && timed) {
      learn.gpu.push(gm);
      if (++learn.windows >= DETAIL_LEARN) {
        const p75 = learn.gpu.slice().sort((a, b) => a - b)[Math.floor(learn.gpu.length * 0.75)];
        this.detailCost.set(learn.level, Math.max(1, p75 / Math.max(learn.before, 0.5)));
        this.detailLearn = null;
      }
    }
    // above the base rate and not holding it: back to the base rate, nothing else given up
    if (this.lock === 'off' && this.slowRun >= 2) {
      stepped();
      this.rungFailed('full', now);
      this.set(this.tier, 'on', `${why}: back to ${hz(this.baseStride)}`);
      return;
    }
    // very heavy (THE START): two windows; the detail rungs and a boost go whole, else two tiers, or straight to the
    // floor under 15 fps
    if ((this.veryRun >= 2 || this.extremeRun >= 2) && (this.tier < FLOOR_TIER || this.boost > 0 || this.detail > 0)) {
      stepped();
      this.rungFailed(this.rungKey(), now);
      const freeDetail = this.detail > 0 && this.detailHeld === null;
      if (freeDetail || (this.boost > 0 && this.boostHeld === null)) {
        const what = [freeDetail ? 'the detail rungs' : '', this.boost > 0 && this.boostHeld === null ? 'the boost' : ''].filter(Boolean).join(' and ');
        this.set(0, this.lock, `${why}, very heavy: ${what}`, this.postAA, this.floorLock, this.boostHeld === null ? 0 : this.boost, freeDetail ? 0 : this.detail);
        return;
      }
      if (this.tier < FLOOR_TIER) {
        const by = this.extremeRun >= 2 ? FLOOR_TIER - this.tier : Math.min(2, FLOOR_TIER - this.tier);
        this.set(this.tier + by, this.lock, `${why}, very heavy: ${by} tier${by > 1 ? 's' : ''}`, this.postAA, this.floorLock, 0, 0, 0);
      }
      return;
    }
    // a rung down: heavy windows, two in a row; or an uneven picture that lasts, at tier 0, where the GPU is near its
    // budget (or is not timed)
    const unevenStep = timed ? this.slowRun >= 2 && g9 >= UNEVEN_GPU * P : this.slowRun >= UNEVEN_WINDOWS && this.tier === 0;
    if (slow && (this.heavyRun >= 2 || unevenStep)) {
      // the resolution first (the boosts, then THE SMALL STEPS), the detail held; then the detail rungs
      if (this.boost > 0 && this.boostHeld === null) {
        stepped();
        this.rungFailed(this.rungKey(), now);
        this.set(0, this.lock, `${why}: a boost down`, this.postAA, this.floorLock, this.boost - 1);
        return;
      }
      if (this.subsBelow() > 0 && this.boost === 0) {
        stepped();
        this.rungFailed(this.rungKey(), now);
        // as many small steps at once as the GPU's time says the frame needs to fit (frames decide that it steps; the
        // GPU only how far, and never past the tier's last small step), one where it is not read
        const px = (sc: number): number => FIXED_COST + (1 - FIXED_COST) * sc * sc;
        const subs = SUB_SCALES[this.tier];
        let s = this.sub + 1;
        if (timed) while (s < subs.length - 1 && (gm * px(subs[s])) / px(this.spec.scale) > P) s++;
        this.set(this.tier, this.lock, `${why}: a small step, ${SUB_SCALES[this.tier][s]}`, this.postAA, this.floorLock, 0, this.detail, s);
        return;
      }
      if (this.detail > 0 && this.detailHeld === null) {
        stepped();
        this.rungFailed(this.rungKey(), now);
        this.set(0, this.lock, `${why}: a detail rung down`, this.postAA, this.floorLock, this.boost, this.detail - 1);
        return;
      }
      if (this.tier === 0 && this.aaStep && !this.postAA) {
        stepped();
        this.rungFailed(this.rungKey(), now);
        this.set(0, this.lock, why, true);
        return;
      }
      if (this.tier < FLOOR_TIER) {
        stepped();
        this.rungFailed(this.rungKey(), now);
        this.set(this.tier + 1, this.lock, why, this.postAA, this.floorLock, 0, 0, 0);
        return;
      }
      // THE FLOOR, as before: the antialias step, the floor lock, then the islands' own sheds; heavy windows only
      if (heavy && this.tier === FLOOR_TIER) {
        if (this.aaFloor && !this.postAA) {
          stepped();
          this.floorAAShed = true;
          this.set(this.tier, this.lock, `${why}: the floor's antialias`, true);
          return;
        }
        if (!this.floorLock && (this.fails.get(FLOOR_LOCK_RUNG) ?? 0) < 2) {
          stepped();
          this.fails.set(FLOOR_LOCK_RUNG, (this.fails.get(FLOOR_LOCK_RUNG) ?? 0) + 1);
          this.set(this.tier, this.lock, `${why}: the floor lock`, this.postAA, true);
          return;
        }
        if (!this.floorOn) {
          stepped();
          this.fails.set(FLOOR_ON_RUNG, (this.fails.get(FLOOR_ON_RUNG) ?? 0) + 1);
          this.setFloor(true, `${why}: the islands' own sheds`);
          return;
        }
      }
    }
    if (mean < P * 1.08 && p75 < P * 1.15) this.good++;
    else this.good = 0;
    // up from the floor: its sheds back in the reverse order, each after UP_WINDOWS comfortable windows (their cost is
    // not pixels, so they are tried, as before)
    if (this.tier === FLOOR_TIER && this.floorOn && !this.floorHeld) {
      if (this.good >= UP_WINDOWS && (this.fails.get(FLOOR_ON_RUNG) ?? 0) < 2) {
        this.good = 0;
        this.settle = 1;
        this.setFloor(false, `${UP_WINDOWS} comfortable windows: the islands' sheds back`);
      }
      return;
    }
    if (this.floorLock) {
      if (this.good >= UP_WINDOWS && (this.fails.get(FLOOR_LOCK_RUNG) ?? 0) < 2) {
        this.good = 0;
        this.settle = 1;
        this.set(this.tier, this.lock, `${UP_WINDOWS} comfortable windows: the floor lock off`, this.postAA, false);
      }
      return;
    }
    // a rung up, where the GPU's time says it will fit (or, untimed, after UP_WINDOWS comfortable windows)
    const up = this.upRung();
    if (up) {
      if (!this.rungReady(up.key, now, timed)) return;
      const luxury = up.luxury;
      // a detail rung is never a guess: timed only (THE DETAIL RUNGS)
      if (up.detail > this.detail && !timed) return;
      const failed = this.rungFails.get(up.key);
      const foreseen = gm * up.cost;
      // a rung that failed is past its wait here (rungReady): within `near` of the budget it is tried on comfortable frames
      const vetoed = failed !== undefined ? foreseen > this.near * P : foreseen > TIER_VETO * P;
      if (timed && (luxury ? !(foreseen < UP_HEADROOM * P && g9 * up.cost < UP_HEADROOM_P90 * P) : vetoed)) return;
      const need = timed && gm * up.cost < EASY * P ? EASY_WINDOWS : UP_WINDOWS;
      if (this.good < need) return;
      const told = `${this.good} comfortable windows${timed ? `, GPU ${gm.toFixed(1)} ms x ${up.cost.toFixed(2)} against ${P.toFixed(1)} ms` : ''}`;
      this.good = 0;
      this.settle = 1;
      if (up.tier === 0 && this.postAA && !up.postAA) this.floorAAShed = false;
      if (up.detail > this.detail) this.detailLearn = { level: up.detail, before: gm, windows: 0, gpu: [] };
      this.set(up.tier, this.lock, `${told}: ${up.key}`, up.postAA, false, up.boost, up.detail, up.sub);
      return;
    }
    // the top: above the base rate (?fullrate=on only), where the display's own period fits (timed), or once after a
    // long comfortable spell
    if (this.fullRate && this.lock === 'on' && this.baseStride > 1 && this.rungReady('full', now, timed)) {
      const fits = timed ? gm < UP_HEADROOM * this.period && g9 < UP_HEADROOM_P90 * this.period && this.good >= UP_WINDOWS : this.good >= RETRY_WINDOWS;
      if (fits) {
        this.good = 0;
        this.settle = 1;
        this.set(this.tier, 'off', `the top, ${timed ? `GPU ${gm.toFixed(1)} ms against ${this.period.toFixed(1)} ms` : `${RETRY_WINDOWS} comfortable windows`}: ${hz(1)}`);
      }
    }
  }

  private name(t: number, l: RateLock, p: boolean, f: boolean, b = 0, d = 0, s = 0): string {
    return `tier ${t}${p ? ' post-aa' : ''}${b > 0 && t === 0 ? ` x${boostScales[b - 1] ?? '?'}` : ''}${s > 0 ? ` @${SUB_SCALES[t]?.[s] ?? '?'}` : ''}${d > 0 && t === 0 ? ` d${d}` : ''}${l === 'off' ? '' : ` (${l})`}${f ? ' floor-lock' : ''}`;
  }

  private set(tier: number, lock: RateLock, why: string, postAA = this.postAA, floorLock = this.floorLock, boost = this.boost, detail = this.detail, sub?: number): void {
    // a boost and a detail rung are drawn at tier 0 only, a detail rung with MSAA only (held ones aside); a small step
    // stays with its tier (a step of tier starts at the tier's own scale unless told), never under a boost
    if (tier > 0) boost = 0;
    if ((tier > 0 || postAA) && this.detailHeld === null) detail = 0;
    if (sub === undefined) sub = tier === this.tier ? this.sub : 0;
    if (!this.smallSteps || boost > 0) sub = 0;
    sub = Math.max(0, Math.min(sub, (SUB_SCALES[tier]?.length ?? 1) - 1));
    if (tier === this.tier && lock === this.lock && postAA === this.postAA && floorLock === this.floorLock && boost === this.boost && detail === this.detail && sub === this.sub) return;
    // a tier off the floor gives the floor's sheds back (the floor lock and the floor state: the antialias stays,
    // as it does on the way up from any tier)
    if (tier < FLOOR_TIER) floorLock = false;
    const from = this.name(this.tier, this.lock, this.postAA, this.floorLock, this.boost, this.detail, this.sub);
    const detailWas = this.detail;
    this.tier = tier;
    this.lock = lock;
    this.postAA = postAA;
    this.floorLock = floorLock;
    this.boost = boost;
    this.detail = detail;
    this.sub = sub;
    this.changes.push({ at: Math.round(performance.now()), tier, lock, postAA, floorLock, floor: this.floorOn, ...(boost > 0 ? { boost: this.spec.scale } : {}), ...(detail > 0 ? { detail } : {}), ...(sub > 0 ? { scale: this.spec.scale } : {}), why, stats: this.lastStats });
    this.since = performance.now();
    this.judgedMs = 0;
    if (tier !== FLOOR_TIER) this.floorRun = 0;
    if (this.log) console.info(`island governor: ${from} -> ${this.name(tier, lock, postAA, floorLock, boost, detail, sub)}: ${why}`);
    for (const fn of this.listeners) fn(tier, this);
    if (detail !== detailWas) for (const fn of this.detailListeners) fn(detail, this);
    if (tier < FLOOR_TIER && this.floorOn && !this.floorHeld) this.setFloor(false, 'off the floor');
    this.tellSettled();
  }

  private setFloor(on: boolean, why: string): void {
    if (on === this.floorOn) return;
    this.floorOn = on;
    this.changes.push({ at: Math.round(performance.now()), tier: this.tier, lock: this.lock, postAA: this.postAA, floorLock: this.floorLock, floor: on, why, stats: this.lastStats });
    if (this.log) console.info(`island governor: floor ${on ? 'on' : 'off'}: ${why}`);
    for (const fn of this.floorListeners) fn(on, this);
  }

  /** The compact history (THE REPORT; types.ts, IslandHandle.governor). */
  report(): GovernorReport {
    if (typeof performance !== 'undefined') this.holdState(performance.now());
    const now = typeof performance !== 'undefined' ? performance.now() : this.heldAt;
    const shed: string[] = [];
    if (this.floorAAShed && this.postAA) shed.push('antialias');
    if (this.floorLock) shed.push(`rate ${Math.round(this.displayHz / this.stride)} Hz`);
    if (this.floorOn) shed.push('islands');
    return {
      start: this.start,
      now: { policy: this.policy, tier: this.tier, boost: this.boost, detail: this.detail, sub: this.sub, scale: this.spec.scale, postAA: this.postAA, lock: this.lock, stride: this.stride, displayHz: this.displayHz, floor: this.floorOn, forced: this.forced !== null },
      boosts: boostScales.slice(),
      floor: { tier: FLOOR_TIER, at: this.tier === FLOOR_TIER, shed, miss: this.settled().floorMiss },
      changes: this.changes.slice(-24),
      held: [...this.held.values()].map((h) => ({
        state: h.state,
        ms: Math.round(h.ms + (h === this.heldNow ? now - this.heldAt : 0)),
        frames: h.frames,
        median: pct(h.drawn, 0.5),
        p95: pct(h.drawn, 0.95),
        gpu: h.gpu.length ? { median: pct(h.gpu, 0.5), p95: pct(h.gpu, 0.95), n: h.gpu.length } : null,
      })),
      gpuTimer: this.gpuSeen ? 'submit-to-done' : null,
    };
  }
}
