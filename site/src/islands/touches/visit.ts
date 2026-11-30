// "Where I stood" on every island (November 6; Jack, of Australia's, shot 16 of his morning review: "this whole thing
// with the where I stood is really really freaking cool. The fact that when you click on me, it brings me to my
// perspective exactly ... it's the actual picture itself inside of the camera ... it's really cool how when you hover
// over it, it lights up ... every single island should have this where I stood white thing"). Australia's lookout
// visit (australia/lookout-visit.ts, November 6 early) is the spec; this is the same visit made from data, so each
// island gives only what is its own (where the stop stands, what lights on hover). Australia's file drives it with
// its decks and its stop, and its frames are the same as before (the build's evidence, visit/NOTES.md).
//
// WHAT A VISITOR MEETS
//   the label   while his spot is in view (not hidden by the ground, by what the camera never enters, the island's
//               colliders, or by its houses, and not under the page's words or strip), a small chip in the site's type
//               over him, "Where I stood", on a short stem down to it (the key caps' white and ink: lab/islands.astro,
//               .keys kbd). A press on it, or a click on him or the ground or what he stands on near him, starts the
//               visit.
//   hovering    him, or the ground (or the stand: a deck, a landing, his chair) round his feet: a warm light on what
//               is round his feet, as if a little sun had come out on it (one extra draw, additive, only while hovered:
//               the stand's own mesh again, or a disc laid over the ground), the chip lifts, and the pointer is a hand.
//   the offer   (?visit=offer, the default) a few seconds after the island is the visitor's, while the label is not on
//               screen (his spot behind the camera, or hidden), the same words wait at the lower right, over the islands
//               strip, "Where I stood ->", until the first visit (or the label is on screen). Where his spot is in the
//               start view the offer never shows there: it waits for a visitor who has turned away from him.
//
// THE VISIT. Every move is the rig's own flight (camera.ts beginFlight, fly, endFlight), as the descent's is:
//   1. from wherever the eye is to a stop a few metres behind him and to one side, a little over his eye, looking where
//      he looks, in the descent's 3.5 s (an island with its own way in, descent.path, flies that way, its end eased onto
//      the stop: Hallstatt's out over the water and round, never through a house); the eye is the visitor's again if
//      they take it (press, wheel, a fly key) on the way;
//   2. a short hold: him at his camera, his view beyond; where the island has a shoulder stop (SHOULDER below: Mallorca,
//      Hallstatt, the Vatican, Wyoming) the stop is over his shoulder at his camera, its screen showing his photograph
//      and his view beyond it, held for a beat (he is held at his camera from the click to the step back: settle);
//   3. a step to his eye (up and forward over his shoulder, round to a hand's breadth in front of his lens, where all of
//      him is behind the picture, and back into it, so nothing of him is ever in the frame close up), landing on the
//      door's own last frame: his photograph's crop for this window, his lens's distortion and its roll, the horizon
//      dipped for his height (engine.ts horizonDip, from the rig's frameRamp), exactly as Enter lands (engine.ts
//      vantage, shotSpec, cutFrame, read the same way from the island's def.descent at the click);
//   4. his photograph over the window (the cut's own crop; on an island whose door ends on a colour, Sand to sea's,
//      covering the window about its middle, as the About panel's match lays it), held a moment, then dissolved into the
//      live island. The proof that this is the spot;
//   5. the same step flown back, so the lens eases out and he comes back into the frame from the side, and the eye is
//      the visitor's at the stop, free to look round.
//   From step 2 to 5 (about six seconds) the rig is locked, as under the descent; a press, the wheel or a fly key
//   hurries it to its end (three times as fast). Escape (from the visit or from the stop) flies back to where the
//   visitor was when they clicked; R is the page's, back to the start view, and ends any of it; Enter's descent and the
//   About panel's match start from the camera as it is (camera.ts, settleFlight) and end it. Reduced motion and the
//   still tier: the same stops, cut to instead of flown.
//
// WHERE HE IS, read at run time, never written here: his feet and his lens from his figure (touches/photographer.ts,
// `__photographer` when it stands in this island's world), else his spot (spotOf, PLACES) on what is under it; his
// eye and his line of sight are the door's (def.descent: his camera for the cover photograph), read at the click,
// since the islands lay their doors in their builds and Sand to sea keeps its last pose fitted to the window. Abisko's
// sled and Wyoming's ride take him away from his camera at times: the label stays over his spot, and a click while he
// is away meets him there (THE STORY, touches/visit-story.ts, November 7):
//   Wyoming   THE WATCH: the flight goes to the ride's own stop (jack-ride.ts WATCH), its view held as the island's
//             way in has it until the story is put WATCH_LEAD seconds before the halt on the first frame with none of
//             it in view (in step with the flight: the visitor lands as his horse halts behind his spot), then turned
//             to the watch; there (locked; a hand hurries it) he gets off, walks to his spot and raises his camera,
//             and as he raises it the eye goes on over his shoulder (ON_S) to the hold with his photograph on its
//             screen, and on to his eye as ever. Clicked at story clock 10 to 100 from his start view: about 3.5 s
//             of flight, 13.5 s of watch, 1.8 s on, then the visit as before.
//             THE RIDE (M25; below) where the file was seen lately: no jump; since November 7 night the ride's eye
//             is over his shoulder in the saddle and steps out beside his horse at the halt (jack-ride.ts, rideOwn),
//             ?rideeye=high the eye 7 m up and the swing onto the watch.
//   Abisko    THE SLED RIDE (November 7 night, abisko/jack-sled.ts): with the team seen lately, the flight chases the
//             eye on the runners behind the sled (chasePath), which rides with it at its own pace and steps
//             off to watch him get off and stand the tripod up, then on to the stop as he frames; not seen lately,
//             the watch from beside the basket, the team put just pulled up unseen on the way. ?visitride=off, as
//             before: the story put at its end (him at his tripod, the team at its stop) at the click if none of it
//             is in view, else on the first frame of the flight with none of it in view; then at the stop the view
//             turns down to him (TURN_S) and holds on him.
//   either    nothing could be hidden on the way: no hold on his empty spot; the step at once, where the story is put
//             at its end as the eye comes to his (JUMP_NEAR in the island's file), and the view down to him after.
//
// THE STOP is the island's (SITES below): metres back from his eye along his line of sight, to his left (negative: his
// right), up, and how far its view dips and turns toward him. At the click it is checked against the ground there: an
// eye at least `over` metres over the ground, the stand or the water under it, not out over a fall (the ground more
// than `drop` under his feet: Mallorca's cliff), not in the water where nothing stands (Hallstatt's lake), not inside
// a collider, with the ground clear between it and him; else the same stop on his other side, then nearer him.
//
// COST. Nothing drawn until hovered. A frame: one projection and a march of the line of sight over heightAt for the
// label (only while the spot is in front of the camera and within LABEL_FAR), and the colliders' boxes on that line;
// where the island's buildings hide him (TOPS: Hallstatt's houses), a march over a grid of their tops made once (about
// 20 ms of reading the town's triangles, 2 ms a frame, the first time the label would show), a few microseconds a frame;
// while the pointer moves, one ray against him, the ground's heights, the buildings' grid and the few meshes he stands
// on. The photograph is fetched at the click.
//
// Lab: ?visitskip=on, the offer to skip a ride or a watch (SKIP_WORDS). ?visit=offer (the default) | label (the label and hover, no offer) | hover (nothing until the pointer is over
// him or the ground at his feet: then the warm light and the label) | off. Never in a recorded picture unless asked for
// (live=1 or max detail: the photographer's rule). ?visitstop=shoulder (the shoulder stop on every island that has one)
// | old (the stops as they were before it, everywhere) | <back>,<left>,<up>[,<dip>,<turn>] moves the stop (as given,
// unchecked); ?visitpath=rig flies the rig's own flight to the stop where the island has its own way in.
// window.__visit: state(), start(), back(), at() (the stop, his eye, his feet), hit(x, y), stepped(on), step(s),
// path(n) (the step's poses, for the checks).
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Mesh, MeshBasicNodeMaterial, Raycaster, Vector3, type Object3D,
} from 'three/webgpu';
import { float, length, normalLocal, positionLocal, positionWorld, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import type { EyePose, FlightPose, Vantage, Bounds } from '../camera';
import type { IslandContext } from '../types';
import { WIDTHS as SHOT_WIDTHS, shotIndex } from '../shot-width';
import { maxDetail } from '../detail';
import { COVER, spotOf } from './photographer';
import { holdTouches, visitStoryOf, type StoryWatch, type VisitStory } from './visit-story';

type V2 = [number, number];
type V3 = [number, number, number];
type Mode = 'offer' | 'label' | 'hover' | 'off';
const MODES: readonly Mode[] = ['offer', 'label', 'hover', 'off'];
const DEFAULT_MODE: Mode = 'offer';

/** The words a visitor reads (the label over the spot and the offer at the lower right: one term for the one place). */
const WORDS = 'Where I stood';
/** ?visitskip=on (off by default; November 8, orchestrator-8 for Jack): while a visit rides with or watches the island's
 *  story, the lower right offers these words; a press leaves the story to go on by itself, flies on to the stop along
 *  his line of sight (nothing of the story in view) and steps to his eye, the story put at its end unseen as the eye
 *  comes to his (the away route: arriveWatch's, JUMP_NEAR in the island's file). The ride itself is untouched. */
const SKIP_WORDS = 'Skip to the photograph';

/** Leg 1: the descent's seconds (at most FLY_S), or this many from close by (within NEAR_START metres of the stop). */
const FLY_S = 3.5;
const FLY_NEAR_S = 2;
const NEAR_START = 25;
/** The hold at the stop, the step to his eye, the step back, s. */
const STAND_S = 0.7;
const STEP_S = 1.6;
const BACK_S = 1.4;
/** His photograph: in, held, dissolved into the live island, then a breath before the step back, ms. */
const PHOTO_IN_MS = 300;
const PHOTO_HOLD_MS = 900;
const PHOTO_OUT_MS = 1800;
const PHOTO_REST_MS = 250;
/** The longest the match waits for his photograph to decode, ms (then the step back without it). */
const PHOTO_WAIT_MS = 2500;
/** A hand on the locked part of the visit runs it this many times as fast. */
const HURRY = 3;
/** THE WATCH (an island's story with one: touches/visit-story.ts, Wyoming's ride): the flight to its stop holds the
 *  view the island's way in has until the story is put before its ending unseen, then turns to the watch over the rest
 *  of the flight, from no sooner than W_TURN_MIN of it and no later than W_TURN_MAX; a story that could not be put
 *  there unseen is watched as it is if it is within W_WAIT seconds of the watch's opening; the flight on from the
 *  watch to the stop over his shoulder begins as he starts to raise his camera, and takes ON_S. */
const W_TURN_MIN = 0.35;
const W_TURN_MAX = 0.6;
const W_WAIT = 4;
const ON_S = 1.8;
/** the same from a ride's own eye (rideOwn), which comes from farther round */
const ON_RIDE_S = 3;
/** THE RIDE (visit-story.ts ride; M25, November 7 evening: a click mid-ride with the file in view jumped it, "speeds up
 *  the horses and then they kind of teleport"): where the story was in the eye's view in the last few seconds and is
 *  more than W_WAIT from the watch's opening, nothing is jumped: the flight goes to an eye beside the file, the visit
 *  rides with it at the story's own pace, and over the last RIDE_BLEND story seconds before the watch's opening the
 *  eye eases onto the watch's stop; the watch as ever from there. A hand on the way gives the eye back (the visit
 *  ends, the ride goes on; a hurry would be the speed-up he saw). ?visitride=off: jumped unseen as before. */
const RIDE_BLEND = 4;
/** A ride's own eye (rideOwn): the flight to it takes long enough that its own turn stays under this (rad/s, the ease's peak
 *  1.5 x the mean: a click during the family's U-turn turned 175 degrees in 3.5 s, peaking at 148 degrees/s), at most
 *  RIDE_FLY_MAX s; the story goes on at its own pace meanwhile, so this costs the photograph nothing. */
const RIDE_TURN_RATE = (45 * Math.PI) / 180;
const RIDE_FLY_MAX = 6;
/** The label: shown from this far off and no nearer than this to his eye (at the stop he is right there), m. */
const LABEL_FAR = 1500;
const LABEL_NEAR = 9;
/** The label's stem, CSS px, and its anchor over his feet, m (a little over his head), and over his camera. */
const STEM_PX = 16;
const ANCHOR_UP = 1.95;
const ANCHOR_OVER_LENS = 0.35;
/** The offer: this long after the rig is let go, s. */
const OFFER_DELAY = 2.5;
/** At the stop, him no farther across from the middle of the frame than this share of its half-width. */
const FRAME_X = 0.55;
/** On him within this radius, m. */
const HIM_R = 0.5;
/** The warm light: how fast it warms and cools (s), and its light (linear). */
const WARM_TAU = 0.12;
const WARM_RGB: V3 = [0.56, 0.33, 0.11];
/** A press that travels farther than this is a drag, not a click, CSS px (camera.ts PICK_SLOP). */
const SLOP = 5;
/** Escape works from the stop until the eye has gone this far from it, m. */
const STOP_KEEP = 6;
/** The keys that fly the eye (camera.ts FLY_KEYS): one of them during the visit is a hand on it. */
const FLY_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyQ', 'Space', 'ShiftLeft', 'ShiftRight']);
/** the warm light's material (never a stand) */
const WARM_NAME = 'visit warm light';
/** the meshes he may stand on (photographer.ts STAND_NAME, userData.stand) */
const STAND_NAME = /lookout|deck|platform|boardwalk|steps/i;

const RAD = Math.PI / 180;

/** Where he is this frame, world metres: his feet, the top of him, and the axis a press on him is tested about. */
export interface Him {
  feet: Vector3;
  /** the top of what a press on him counts on (over his head, or his raised camera) */
  top: number;
  /** the upright line a press on him is tested about, and its radius (him and his tripod) */
  axis: Vector3;
  r: number;
  /** whether he is at his spot this frame (Abisko's sled takes him away) */
  shown: boolean;
}

/** One island's visit: what is its own. */
export interface VisitSite {
  /** The stop: metres from his eye (the door's) back along his line of sight, to his left (negative: his right), up. */
  stop: V3;
  /** Degrees the stop's view dips under his photograph's frame, and turns toward him. */
  dip: number;
  turn: number;
  /** The least height of the stop's eye over what is under it (the ground, a stand, the water), m: 0 leaves the stop
   *  as given (Australia's, over the steps' edge). */
  over?: number;
  /** The stop is not taken over a fall: the ground under it this far under his feet, m. */
  drop?: number;
  /** A stop the ground under it raises more than this over its own height is passed over for the next (a hillside
   *  behind him: the view would tip down to him and lose his view), m. */
  lift?: number;
  /** Where he is, if not the figure's (Australia: his feet on the deck under the door's eye). */
  him?: (eye: Vector3) => Him;
  /** What else a press or a hover counts on near him (Australia's decks); left out, the ground and his stand within
   *  hotR of his feet. `clear(s)`: the ground does not stand in front of the point at s along the ray. */
  hot?: (o: Vector3, d: Vector3, feet: Vector3, clear: (s: number) => boolean) => boolean;
  /** metres from his feet a press on the ground counts (the default `hot`) */
  hotR?: number;
  /** The hover's warm light: 'stand' (one more draw of what he stands on), 'ground' (a disc over the ground's heights),
   *  or both; `mesh` names one mesh to draw again (Australia's deck). Its radius about his feet, m. `light`: its
   *  strength as a share of the light added to Australia's boards (left out, 1), toned to the island's own light, so
   *  it reads as a warm light on that ground and not a flare (Abisko's night snow takes a small share). */
  warm: { stand?: boolean; ground?: boolean; mesh?: string; r: number; light?: number };
  /** The island's colliders hide the label as the ground does. */
  hide?: boolean;
  /** The island's buildings, which are not in its heights (Hallstatt's houses), hide the label as the ground does:
   *  the meshes whose name (or, unnamed, whose parent's) this matches, read once into a grid of their tops about him
   *  (TOPS below). */
  tops?: RegExp;
  /** The descent's own way in (descent.path) for the flight to the stop, where the island has one. */
  ownPath?: boolean;
  /** At most this share of the half-height under the middle of the frame his head sits at the stop: the stop's view
   *  is dipped further where his view climbs (Abisko's aurora, the Vatican's façade), so he is in the frame with it. */
  frameHim?: number;
  /** The label, and the hover's warm light, only within this many metres of him (LABEL_FAR elsewhere): where he is
   *  lost in a crowd further off, a chip over him would float over no one you can make out (the Vatican's start view,
   *  95 m out over the pilgrims: the proxy review of November 7); the offer at the lower right is the way in there. */
  labelFar?: number;
}

/** Each island's stop and light (the build's evidence: where-i-stood-2026-11-06/visit/NOTES.md). Australia's is its
 *  own file's (lookout-visit.ts). */
export const SITES: Record<string, VisitSite> = {
  // Mallorca: the hill above the lighthouse; behind him and to his right, up the hill (the cliff is ahead of him).
  'sand-to-sea': { stop: [2.4, -1.4, 0.55], dip: 3, turn: 8, over: 1.6, drop: 1.2, warm: { ground: true, r: 2.4, light: 0.6 }, hide: true, ownPath: true , frameHim: 0.5 },
  // Abisko: on the snow behind his tripod and to its right; his view climbs into the aurora, so the stop looks lower.
  // Its warm light a quarter of Australia's: the night snow is dim, and the full light was a flare on it.
  abisko: { stop: [3.0, -0.9, 0.35], dip: 3, turn: 8, over: 1.55, drop: 1.5, warm: { ground: true, r: 2.4, light: 0.25 }, hide: true, ownPath: true , frameHim: 0.5 },
  // Hallstatt: on the landing behind him and up its steps, never out over the lake.
  // Its houses, churches and boathouses (town.ts, lakefront.ts, heroes.ts, maria.ts, boathouses.ts) hide the label.
  'high-places': { stop: [4.2, 0.9, 0.4], dip: 4, turn: 8, over: 1.6, drop: 1.5, warm: { stand: true, ground: true, r: 2.2, light: 0.6 }, hide: true, ownPath: true, hotR: 4, frameHim: 0.8, tops: /^(town|lakefront|churches|maria am berg|water's edge)$/ },
  // The Vatican: over the crowd's heads behind him (he stands in the aisle, his camera held up before his forehead).
  'holy-cities': { stop: [3.2, -0.9, 0.45], dip: 4, turn: 8, over: 2.6, drop: 1.5, warm: { stand: true, ground: true, r: 1.8, light: 0.8 }, hide: true, ownPath: true, hotR: 3, frameHim: 0.5, labelFar: 35 },
  // Wyoming: in the sage on the bluff, behind him and to his right.
  wyoming: { stop: [2.9, -0.8, 0.5], dip: 3, turn: 8, over: 1.6, drop: 1.5, warm: { ground: true, r: 2.4, light: 0.6 }, hide: true, ownPath: true , frameHim: 0.5 },
};

/** THE SHOULDER STOP (?visitstop=shoulder|old; the default where SHOULDER_DEFAULT has the island): the stop over his
 *  shoulder at his camera, its screen with his photograph on it and his view beyond (the proxy review, November 6: the
 *  screen "reads beautifully" over his shoulder, but no stop showed it, and Mallorca's and Hallstatt's stops cropped
 *  his camera out), held for a beat before the step to his eye. */
export interface ShoulderSite {
  /** The eye about the middle of his camera's screen (his motions at rest): metres back along his line of sight, to
   *  his left (negative: his right), up. */
  at: V3;
  /** Where the frame puts the screen (NDC: `sx` across, toward the side away from the eye's; `sy` up) and his line
   *  of sight, the photograph's middle (`ay`, up): the stop's view is pitched, and its fov chosen within `fov`
   *  (degrees), to put both there. */
  sx: number;
  sy: number;
  ay: number;
  fov: [number, number];
  /** The least height of the eye over what is under it (the ground, a stand, the water), m. */
  over: number;
  /** The beat held there, s, before the step to his eye. */
  hold: number;
}
/** Each island's shoulder stop (the build's evidence: where-i-stood-2026-11-06/polish/NOTES.md). Abisko has none:
 *  he stands back from his tripod there and the sled carries him and his camera away; nor Australia (below). */
export const SHOULDER: Record<string, ShoulderSite> = {
  // Mallorca: he stands over the low camera watching its screen, so from behind him he hides it; from his left, beside
  // him, the camera on its legs and its screen, him over it, the slope and the sea.
  'sand-to-sea': { at: [1.4, 1.4, 0.5], sx: 0.15, sy: -0.5, ay: 0.35, fov: [24, 40], over: 0.6, hold: 1.2 },
  // Hallstatt: crouched at the landing's edge over the camera at the water (over his shoulder, from above, is all his
  // back); low behind him on the landing to his right, him leaning down to it, the lake and the town beyond.
  'high-places': { at: [2.2, -1.0, 0.95], sx: 0.12, sy: -0.55, ay: 0.4, fov: [26, 46], over: 0.6, hold: 1.4 },
  // The Vatican: past his head on his right, his camera held up before it (November 29: 1.77 m over the paving, where it was
  // over his head at 2.2), its screen with the façade on it, the steps and the canopy beyond (`over`: clear of the seated
  // crowd's heads at about 1.3 m).
  'holy-cities': { at: [1.15, -0.35, 0.4], sx: 0.12, sy: -0.62, ay: 0.1, fov: [24, 42], over: 2.0, hold: 1.8 },
  // Wyoming: over his right shoulder, the camera before his chest and its screen, the bend and the Tetons beyond.
  wyoming: { at: [1.2, -0.45, 0.35], sx: 0.12, sy: -0.55, ay: 0.4, fov: [24, 36], over: 1.2, hold: 1.8 },
  // (Australia none: his camera before his chest is under his arms and his back from every eye behind him tried; his
  // visit stays as he praised it, shot 16)
};
/** Where the shoulder stop is the default; elsewhere it is ?visitstop=shoulder's. */
const SHOULDER_DEFAULT = new Set(['sand-to-sea', 'high-places', 'holy-cities', 'wyoming']);

/** Smoothstep's smoother cousin: 0 to 1 with no speed at either end. */
const ease = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * c * (c * (c * 6 - 15) + 10);
};

/** The heading (radians, camera.ts's: 0 toward -z, positive to the left) and pitch from p toward t. */
function facing(p: Vector3, t: Vector3): [number, number] {
  const dx = t.x - p.x;
  const dy = t.y - p.y;
  const dz = t.z - p.z;
  return [Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz))];
}
/** The unit line of sight for a heading and pitch (radians). */
function sight(h: number, p: number, out = new Vector3()): Vector3 {
  const c = Math.cos(p);
  return out.set(-Math.sin(h) * c, Math.sin(p), -Math.cos(h) * c);
}

interface Figure {
  root: Object3D;
  at: { feet: V3; lens: V3; eye: V3 };
  shown: number;
  /** an island's hand on him (Abisko's sled, abisko/jack-sled.ts): `away` while he is not at his tripod */
  drive?: { away?: boolean } | null;
  /** held at his camera while the visit is over his shoulder (photographer.ts Photographer.settle) */
  settle?: boolean;
  /** his camera's screen, world, his motions at rest */
  screenAt?: () => Vector3 | null;
}

/** The door as Enter lands on it (engine.ts: cut, lensK1, shotSpec, cutFrame, vantage), read now. */
interface Door {
  eye: Vector3;
  axisAt: Vector3;
  fov: number;
  roll: number;
  cut: boolean;
  k1: number;
  photo: { id: string; size: V2 | null; k: number | null; centre: V2 | null; position: V2 } | null;
}

/**
 * The visit on this island, from its site (SITES, or the island's own: Australia's). Call it in the island's build;
 * nothing is drawn or shown until the island is the visitor's.
 */
export function addVisit(ctx: IslandContext, site: VisitSite | undefined = SITES[ctx.def.id]): void {
  const q = ctx.query;
  const asked = q.get('visit');
  // Never in a recorded picture unless asked for: the recorders (tools/ship/flight-capture.mjs, fallback-capture.mjs)
  // load the live engine (live=1) or max detail and show every element under #island, so the label and the offer
  // would be in the intro film, the poster and the loops (the photographer's rule, touches/photographer.ts).
  const recording = q.get('live') === '1' || maxDetail(q);
  const mode: Mode = MODES.includes(asked as Mode) ? (asked as Mode) : asked === '0' || recording ? 'off' : DEFAULT_MODE;
  if (mode === 'off' || !site) return;
  const def = ctx.def;
  const door = def.descent;
  const canvas = ctx.renderer.domElement as HTMLCanvasElement;
  if (!door) return;
  /** the island's host, the canvas's parent: the engine puts the canvas in it after the build, so the label, the offer
   *  and the photograph go in on the first drawn frame (mountDom) */
  let host: HTMLElement | null = null;
  const rig = ctx.rig;
  const camera = ctx.camera;

  // ---- the door, as the engine reads it when Enter is pressed (engine.ts, at the mount and in vantage())
  const literal = q.get('descent') === 'literal';
  const arrivalAsked = q.get('arrival');
  const cut = !literal && (arrivalAsked === 'cut' || (arrivalAsked !== 'cover' && (door.arrival ?? (door.cover && door.colour ? 'cover' : 'cut')) === 'cut'));
  const k1Asked = q.get('k1') !== null && Number.isFinite(Number(q.get('k1'))) ? Number(q.get('k1')) : null;
  const camFov = def.camera?.fov ?? 32;
  const readDoor = (): Door => {
    const [x, y, z] = door.position;
    const eye = new Vector3(x, door.eye !== undefined ? ctx.heightAt(x, z) + door.eye : y, z);
    const p = door.photo;
    // the cut's photograph and his camera for it (shotSpec): the def's own, else the island's cover (the room's, which
    // the page offers at Enter); on a door that ends on a colour, the cover over the window about its middle (match lay)
    const id = p?.id ?? COVER[def.id] ?? null;
    const k1 = cut && q.get('lens') !== 'off' && p && p.id === id ? (k1Asked ?? p.k1 ?? 0) : 0;
    return {
      eye,
      axisAt: new Vector3(...door.target),
      fov: door.fov ?? camFov,
      roll: door.roll ?? 0,
      cut,
      k1: Number.isFinite(k1) ? k1 : 0,
      photo: id ? { id, size: cut ? (p?.size ?? null) : null, k: cut ? (p?.k ?? null) : null, centre: cut ? (p?.centre ?? null) : null, position: cut ? (p?.position ?? [0.5, 0.5]) : [0.5, 0.5] } : null,
    };
  };
  let D = readDoor();

  // ---- him: the figure's when it stands in this world, else his spot
  const figure = (): Figure | null => {
    const ph = (window as unknown as { __photographer?: Figure }).__photographer;
    let o: Object3D | null | undefined = ph?.root;
    while (o && o !== ctx.world) o = o.parent;
    return o === ctx.world ? ph! : null;
  };
  const ray3 = new Raycaster();
  const down = new Vector3(0, -1, 0);
  /** the meshes he may stand on near him (photographer.ts's rule), found once the island stands: within STAND_NEAR of
   *  the door's eye and no bigger than a building's (Wyoming's sky layer is called a "deck") */
  let standList: Mesh[] | null = null;
  const STAND_NEAR = 30;
  const stands = (): Mesh[] => {
    if (standList) return standList;
    const list: Mesh[] = [];
    const c = new Vector3();
    ctx.world.traverse((o) => {
      const m = o as Mesh & { isInstancedMesh?: boolean };
      if (!m.isMesh || m.isInstancedMesh || (m.material as { name?: string }).name === WARM_NAME || !(o.userData?.stand === true || STAND_NAME.test(o.name))) return;
      m.geometry.computeBoundingSphere();
      const s = m.geometry.boundingSphere;
      if (!s) return;
      m.updateWorldMatrix(true, false);
      c.copy(s.center).applyMatrix4(m.matrixWorld);
      const r = s.radius * m.matrixWorld.getMaxScaleOnAxis();
      if (r < 150 && c.distanceTo(D.eye) - r < STAND_NEAR) list.push(m);
    });
    standList = list;
    return list;
  };
  /** the height of what is under (x, z): the ground, a stand within reach under `from`, the still water */
  const water = def.water && q.get('water') !== 'off' ? def.water.level : null;
  const underAt = (x: number, z: number, from: number): { y: number; on: 'ground' | 'stand' | 'water' } => {
    const g = ctx.heightAt(x, z);
    let best: { y: number; on: 'ground' | 'stand' | 'water' } = { y: g, on: 'ground' };
    const list = stands();
    if (list.length) {
      ray3.set(new Vector3(x, from, z), down);
      ray3.far = Math.max(0.1, from - g + 0.2);
      const hit = ray3.intersectObjects(list, false)[0];
      if (hit && hit.point.y > best.y) best = { y: hit.point.y, on: 'stand' };
    }
    if (water !== null && water > best.y) best = { y: water, on: 'water' };
    return best;
  };
  /** his feet and lens where he was last shown at his spot (Abisko's sled takes him off it: the label stays there) */
  let lastAt: { feet: V3; lens: V3 } | null = null;
  const himOf = (): Him => {
    if (site.him) return site.him(D.eye);
    const f = figure();
    if (f) {
      const there = f.shown > 0.5 && !f.drive?.away;
      if (there || !lastAt) lastAt = { feet: [...f.at.feet], lens: [...f.at.lens] };
      const feet = new Vector3(...lastAt.feet);
      const lens = new Vector3(...lastAt.lens);
      const axis = new Vector3((feet.x + lens.x) / 2, 0, (feet.z + lens.z) / 2);
      return { feet, top: Math.max(feet.y + 1.8, lens.y + 0.25), axis, r: HIM_R + Math.hypot(feet.x - lens.x, feet.z - lens.z) / 2, shown: there };
    }
    const s = spotOf(def.id, door);
    const x = s ? s.x : D.eye.x;
    const z = s ? s.z : D.eye.z;
    const y = underAt(x, z, D.eye.y + 0.3).y;
    return { feet: new Vector3(x, y, z), top: Math.max(y + 1.8, D.eye.y + 0.25), axis: new Vector3(x, 0, z), r: HIM_R, shown: false };
  };
  let him = himOf();

  // ---- the frame he looks along (his line of sight, level), and the stop in it
  let axisH = 0;
  let axisP = 0;
  const fwd = new Vector3();
  const left = new Vector3();
  const frameFrom = (): void => {
    [axisH, axisP] = facing(D.eye, D.axisAt);
    fwd.set(-Math.sin(axisH), 0, -Math.cos(axisH));
    left.set(-fwd.z, 0, fwd.x).negate(); // right is (cos h, 0, -sin h); left its opposite
  };
  frameFrom();
  const inHisFrame = (f: number, l: number, u: number, out = new Vector3()): Vector3 => out.copy(D.eye).addScaledVector(fwd, f).addScaledVector(left, l).add(new Vector3(0, u, 0));

  const stopAsk = (q.get('visitstop') ?? '').split(',').map(Number);
  const asked3 = stopAsk.length >= 3 && stopAsk.every(Number.isFinite);
  const stopDip = asked3 && stopAsk.length >= 4 ? stopAsk[3] : site.dip;
  const askedTurn = asked3 && stopAsk.length >= 5 ? stopAsk[4] : null;
  // the shoulder stop: ?visitstop=shoulder on every island with one, =old the stops as they were, else SHOULDER_DEFAULT
  const stopWord = q.get('visitstop');
  const sh = SHOULDER[def.id];
  const shoulderOn = !!sh && !asked3 && stopWord !== 'old' && (stopWord === 'shoulder' || SHOULDER_DEFAULT.has(def.id));
  /** this visit's shoulder stop: his camera's screen (world), or null for the stop as it was */
  let screen: Vector3 | null = null;
  /** his camera's screen, where the shoulder stop is on and he is at his camera */
  const screenNow = (): Vector3 | null => {
    if (!shoulderOn) return null;
    const f = figure();
    if (!f?.screenAt || f.shown <= 0.5 || f.drive?.away) return null;
    return f.screenAt();
  };
  /** the stop as taken: where, its offsets in his frame (as flown), and why */
  let stop = new Vector3();
  let stopIn: V3 = [...site.stop];
  let stopWhy = 'as given';
  const colliderAt = (p: Vector3, pad = 0.3): boolean => {
    for (const c of def.camera?.colliders ?? []) {
      if ('box' in c) {
        const b = c.box;
        if (p.x > b[0] - pad && p.x < b[3] + pad && p.y > b[1] - pad && p.y < b[4] + pad && p.z > b[2] - pad && p.z < b[5] + pad) return true;
      } else if ('sphere' in c) {
        const s = c.sphere;
        if (Math.hypot(p.x - s[0], p.y - s[1], p.z - s[2]) < s[3] + pad) return true;
      }
    }
    return false;
  };
  /** Whether one of the island's meshes stands between two points (not him, his stand, the warm light, an instanced
   *  crowd or plant): the meshes near him (blockers, once a click) whose bounds meet the segment, at most MESH_TRIS
   *  triangles each, and no more than MESH_MS of it a click (then the line is taken as clear). */
  const MESH_NEAR = 25;
  const MESH_TRIS = 250_000;
  const MESH_MS = 25;
  let blockers: { m: Mesh; c: Vector3; r: number }[] | null = null;
  let meshSpent = 0;
  const findBlockers = (): void => {
    const f = figure();
    const own = new Set<Object3D>([...stands(), ...warmMeshes]);
    const list: { m: Mesh; c: Vector3; r: number }[] = [];
    ctx.world.traverse((o) => {
      const m = o as Mesh & { isInstancedMesh?: boolean; isBatchedMesh?: boolean };
      if (!m.isMesh || m.isInstancedMesh || m.isBatchedMesh || !m.visible || own.has(m)) return;
      for (let p: Object3D | null = o; p; p = p.parent) if (p === f?.root) return;
      const g = m.geometry;
      const tris = (g.index ? g.index.count : (g.getAttribute('position')?.count ?? 0)) / 3;
      if (tris > MESH_TRIS || tris === 0) return;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const bs = g.boundingSphere;
      if (!bs) return;
      m.updateWorldMatrix(true, false);
      const c = bs.center.clone().applyMatrix4(m.matrixWorld);
      const r = bs.radius * m.matrixWorld.getMaxScaleOnAxis();
      if (r > 400 || c.distanceTo(him.feet) - r > MESH_NEAR) return;
      list.push({ m, c, r });
    });
    blockers = list;
    meshSpent = 0;
  };
  const seg = new Vector3();
  const meshBetween = (a: Vector3, b: Vector3): boolean => {
    if (!blockers) findBlockers();
    const d = seg.subVectors(b, a);
    const len = d.length();
    if (len < 0.4 || meshSpent > MESH_MS) return false;
    d.divideScalar(len);
    const t0 = performance.now();
    // the meshes whose bounding sphere meets the segment
    const near = blockers!.filter(({ c, r }) => {
      const along = Math.min(len, Math.max(0, (c.x - a.x) * d.x + (c.y - a.y) * d.y + (c.z - a.z) * d.z));
      return Math.hypot(a.x + d.x * along - c.x, a.y + d.y * along - c.y, a.z + d.z * along - c.z) < r;
    }).map(({ m }) => m);
    let hit = false;
    if (near.length) {
      ray3.set(a, d);
      ray3.far = len - 0.3;
      try {
        hit = ray3.intersectObjects(near, false).length > 0;
      } catch {
        hit = false;
      }
    }
    meshSpent += performance.now() - t0;
    return hit;
  };

  // ---- TOPS: the island's buildings (site.tops) as a grid of their highest points about his feet, so a house between
  // the eye and him hides the label as the ground does. The houses are not in heightAt, and a ray against the town
  // every frame is far too dear (one hung the page), so their triangles are read once, a few ms a frame from the
  // first frame the label would show (it waits for the grid that once, then a new grid is made beside the old when
  // the meshes change: the town loading in), each laid on the cells it covers at its highest; a frame's test is then
  // a march along the line of sight over those cells, as the ground's over heightAt.
  const TOPS_R = 260;
  const TOPS_CELL = 1;
  const TOPS_N = Math.round((2 * TOPS_R) / TOPS_CELL);
  const TOPS_MS = 2;
  const TOPS_LOOK_MS = 2000;
  /** samples a triangle's edge at no more than this share of a cell apart */
  const TOPS_PITCH = 0.7;
  /** the march starts this far from the eye, m */
  const TOPS_SKIP = 2.5;
  /** and tests the line to his head, this far over his feet, m (the label's anchor is over his head: a house that hides
   *  him but not the air over him hides the label) */
  const TOPS_HEAD = 1.5;
  interface Tops { x0: number; z0: number; h: Float32Array; key: string; todo: { m: Mesh; at: number }[]; ms: number; tris: number }
  /** the grid tested (done), and one being made (a first, or one for meshes that have changed) */
  let tops: Tops | null = null;
  let topsNext: Tops | null = null;
  let topsLooked = -1e9;
  const topsStats = { frames: 0, us: 0, usSum: 0, usMax: 0, builds: 0, lookMs: 0, lookMsMax: 0, workMsMax: 0 };
  const topsMeshes = (): { list: Mesh[]; key: string } => {
    const list: Mesh[] = [];
    const re = site.tops;
    if (re)
      ctx.world.traverseVisible((o) => {
        const m = o as Mesh & { isInstancedMesh?: boolean; isBatchedMesh?: boolean };
        if (!m.isMesh || m.isInstancedMesh || m.isBatchedMesh || !m.geometry?.getAttribute('position')) return;
        if (re.test(m.name || m.parent?.name || '')) list.push(m);
      });
    const key = list.map((m) => `${m.id}:${m.geometry.id}:${m.geometry.getAttribute('position').count}`).join(',');
    return { list, key };
  };
  const newTops = (list: Mesh[], key: string): Tops => {
    const h = new Float32Array(TOPS_N * TOPS_N).fill(-1e9);
    for (const m of list) m.updateWorldMatrix(true, false);
    return { x0: him.feet.x - TOPS_R, z0: him.feet.z - TOPS_R, h, key, todo: list.map((m) => ({ m, at: 0 })), ms: 0, tris: 0 };
  };
  /** Lay triangles on the grid for at most `budget` ms; true when it is done. */
  const topsWork = (t: Tops, budget: number): boolean => {
    const t0 = performance.now();
    const h = t.h;
    const span = TOPS_N * TOPS_CELL;
    const v = new Float32Array(9);
    let since = 0;
    while (t.todo.length) {
      const job = t.todo[0];
      const g = job.m.geometry;
      const P = g.getAttribute('position') as BufferAttribute;
      const I = g.index;
      const raw = !(P as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute && !P.normalized && P.itemSize === 3 ? P.array : null;
      const E = job.m.matrixWorld.elements;
      const count = I ? I.count : P.count;
      for (; job.at + 2 < count; job.at += 3) {
        if (++since >= 256 && ((since = 0), performance.now() - t0 > budget)) {
          t.ms += performance.now() - t0;
          return false;
        }
        for (let k = 0; k < 3; k++) {
          const i = I ? I.getX(job.at + k) : job.at + k;
          const x = raw ? raw[i * 3] : P.getX(i);
          const y = raw ? raw[i * 3 + 1] : P.getY(i);
          const z = raw ? raw[i * 3 + 2] : P.getZ(i);
          v[k * 3] = E[0] * x + E[4] * y + E[8] * z + E[12];
          v[k * 3 + 1] = E[1] * x + E[5] * y + E[9] * z + E[13];
          v[k * 3 + 2] = E[2] * x + E[6] * y + E[10] * z + E[14];
        }
        const ax = v[0] - t.x0, ay = v[1], az = v[2] - t.z0;
        const bx = v[3] - t.x0, by = v[4], bz = v[5] - t.z0;
        const cx = v[6] - t.x0, cy = v[7], cz = v[8] - t.z0;
        if (Math.max(ax, bx, cx) < 0 || Math.min(ax, bx, cx) >= span || Math.max(az, bz, cz) < 0 || Math.min(az, bz, cz) >= span) continue;
        t.tris++;
        const edge = Math.max(Math.hypot(bx - ax, bz - az), Math.hypot(cx - ax, cz - az), Math.hypot(cx - bx, cz - bz));
        const n = Math.max(1, Math.min(64, Math.ceil(edge / (TOPS_CELL * TOPS_PITCH))));
        for (let i = 0; i <= n; i++) {
          for (let j = 0; j <= n - i; j++) {
            const u = i / n;
            const w = j / n;
            const x = ax + (bx - ax) * u + (cx - ax) * w;
            const z = az + (bz - az) * u + (cz - az) * w;
            if (x < 0 || z < 0 || x >= span || z >= span) continue;
            const y = ay + (by - ay) * u + (cy - ay) * w;
            const c = Math.floor(z / TOPS_CELL) * TOPS_N + Math.floor(x / TOPS_CELL);
            if (y > h[c]) h[c] = y;
          }
        }
      }
      t.todo.shift();
    }
    t.ms += performance.now() - t0;
    return true;
  };
  /** The grid as this frame can have it: begun, carried on, or begun again for meshes that have changed (or for his
   *  feet moved off its middle); null until a first one is done. */
  const topsNow = (): Tops | null => {
    if (!site.tops) return null;
    const now = performance.now();
    const drift = tops ? Math.hypot(him.feet.x - (tops.x0 + TOPS_R), him.feet.z - (tops.z0 + TOPS_R)) > TOPS_R * 0.25 : false;
    if (!topsNext && (now - topsLooked > TOPS_LOOK_MS || drift)) {
      topsLooked = now;
      const t0 = performance.now();
      const { list, key } = topsMeshes();
      topsStats.lookMs = performance.now() - t0;
      topsStats.lookMsMax = Math.max(topsStats.lookMsMax, topsStats.lookMs);
      if (!tops || key !== tops.key || drift) topsNext = newTops(list, key);
    }
    if (topsNext) {
      const w0 = performance.now();
      const done = topsWork(topsNext, TOPS_MS);
      topsStats.workMsMax = Math.max(topsStats.workMsMax, performance.now() - w0);
      if (done) {
        tops = topsNext;
        topsNext = null;
        topsStats.builds++;
      }
    }
    return tops;
  };
  /** Whether a building's top stands in front of the point at distance s along the ray (a march over the grid);
   *  `why` (the checks) is given the first cell that does. */
  const topsFirst = (o: Vector3, d: Vector3, s: number, t: Tops | null = tops, why?: (at: number[]) => void): boolean => {
    if (!t) return false;
    // the stretch of the ray from TOPS_SKIP past the eye (a cell under the eaves beside it is not in front of it) to
    // 1.5 m short of the point, clipped to the grid's square
    let u0 = TOPS_SKIP;
    let u1 = s - 1.5;
    const span = TOPS_N * TOPS_CELL;
    for (const [oa, da, lo] of [[o.x, d.x, t.x0], [o.z, d.z, t.z0]] as const) {
      if (Math.abs(da) < 1e-9) {
        if (oa < lo || oa >= lo + span) return false;
        continue;
      }
      let ta = (lo - oa) / da;
      let tb = (lo + span - oa) / da;
      if (ta > tb) [ta, tb] = [tb, ta];
      u0 = Math.max(u0, ta);
      u1 = Math.min(u1, tb);
    }
    if (u1 <= u0) return false;
    const flat = Math.hypot(d.x, d.z);
    const du = flat > 1e-6 ? Math.min(u1 - u0, (TOPS_CELL * 0.5) / flat) : u1 - u0;
    const h = t.h;
    for (let u = u0; ; u += du) {
      if (u > u1) u = u1;
      const x = Math.min(TOPS_N - 1, Math.max(0, Math.floor((o.x + d.x * u - t.x0) / TOPS_CELL)));
      const z = Math.min(TOPS_N - 1, Math.max(0, Math.floor((o.z + d.z * u - t.z0) / TOPS_CELL)));
      if (h[z * TOPS_N + x] > o.y + d.y * u + 0.2) {
        why?.([t.x0 + (x + 0.5) * TOPS_CELL, t.z0 + (z + 0.5) * TOPS_CELL, h[z * TOPS_N + x], o.y + d.y * u, u, s]);
        return true;
      }
      if (u >= u1) return false;
    }
  };
  /** The shoulder stop, checked as the stop is (THE STOP, above; and the screen in sight of it): the site's, else on
   *  his other side, a little nearer and higher, or farther; false where none is clear (the stop as it was then). */
  const placeShoulder = (S: Vector3, o: ShoulderSite): boolean => {
    const [b0, l0, u0] = o.at;
    const tries: [V3, string][] = [
      [[b0, l0, u0], 'over his shoulder'],
      [[b0, -l0, u0], 'over his other shoulder'],
      [[b0 * 0.8, l0, u0 + 0.15], 'over his shoulder, nearer'],
      [[b0 * 0.8, -l0, u0 + 0.15], 'over his other shoulder, nearer'],
      [[b0 * 1.3, l0, u0], 'over his shoulder, farther'],
      [[b0 * 1.3, -l0, u0], 'over his other shoulder, farther'],
    ];
    const drop = site.drop ?? 1.5;
    const chest = new Vector3(him.feet.x, him.feet.y + 1.2, him.feet.z);
    for (const [[b, l, u], why] of tries) {
      const p = S.clone().addScaledVector(fwd, -b).addScaledVector(left, l).add(new Vector3(0, u, 0));
      const under = underAt(p.x, p.z, Math.max(p.y, D.eye.y) + 2.5);
      const y = Math.max(p.y, under.y + o.over);
      if (y - p.y > 0.3) continue;
      const at = new Vector3(p.x, y, p.z);
      if (under.on === 'water') continue;
      if (under.y < him.feet.y - drop) continue;
      if (colliderAt(at, 0.2)) continue;
      const dir = S.clone().sub(at);
      const s = dir.length();
      if (s > 0.01 && groundFirst(at, dir.normalize(), s)) continue;
      if (meshBetween(at, S) || meshBetween(at, chest)) continue;
      stop = at;
      const rel = at.clone().sub(D.eye);
      stopIn = [-rel.dot(fwd), rel.dot(left), rel.y];
      stopWhy = why;
      return true;
    }
    return false;
  };
  /** Where the stop stands: the site's, checked against the ground under it (THE STOP, above). */
  const placeStop = (): void => {
    blockers = null;
    if (screen && sh && placeShoulder(screen, sh)) return;
    screen = null;
    const [b0, l0, u0] = asked3 ? (stopAsk.slice(0, 3) as V3) : site.stop;
    const over = asked3 ? 0 : (site.over ?? 0);
    if (!over) {
      stop = inHisFrame(-b0, l0, u0);
      stopIn = [b0, l0, u0];
      stopWhy = asked3 ? 'asked' : 'as given';
      return;
    }
    const tries: [V3, string][] = [
      [[b0, l0, u0], 'as given'],
      [[b0, -l0, u0], 'his other side'],
      [[b0 * 0.7, l0, u0], 'nearer'],
      [[b0 * 0.7, -l0, u0], 'nearer, his other side'],
      [[b0 * 0.45, l0 * 1.3, u0], 'nearer still'],
      [[b0 * 0.45, -l0 * 1.3, u0], 'nearer still, his other side'],
      [[b0 * 0.6, l0 * 2, u0], 'beside him'],
      [[b0 * 0.6, -l0 * 2, u0], 'beside him, his other side'],
    ];
    const drop = site.drop ?? 1.5;
    const lift = site.lift ?? 0.6;
    let first: [Vector3, V3, string] | null = null;
    /** the clear stop raised least, where every clear one is raised more than `lift` (a hillside behind him) */
    let least: [Vector3, V3, string, number] | null = null;
    for (const [[b, l, u], why] of tries) {
      const p = inHisFrame(-b, l, u);
      const under = underAt(p.x, p.z, Math.max(p.y, D.eye.y) + 2.5);
      const y = Math.max(p.y, under.y + over);
      const at = new Vector3(p.x, y, p.z);
      const off: V3 = [b, l, y - D.eye.y];
      if (!first) first = [at, off, why];
      if (under.on === 'water') continue;
      if (under.y < him.feet.y - drop) continue;
      if (colliderAt(at)) continue;
      // the ground clear between the stop and him (his chest), and the island's own meshes (a house, a wall, the
      // steps' side): one ray each to his chest and to his eye, at the click only
      const chest = new Vector3(him.feet.x, him.feet.y + 1.2, him.feet.z);
      const dir = chest.clone().sub(at);
      const s = dir.length();
      if (s > 0.01 && groundFirst(at, dir.normalize(), s)) continue;
      if (meshBetween(at, chest) || meshBetween(at, D.eye)) continue;
      const raised = y - p.y;
      if (raised > lift) {
        if (!least || raised < least[3]) least = [at, off, `${why} (raised ${raised.toFixed(2)} m)`, raised];
        continue;
      }
      stop = at;
      stopIn = off;
      stopWhy = why;
      return;
    }
    if (least) [stop, stopIn, stopWhy] = [least[0], least[1], least[2]];
    else [stop, stopIn, stopWhy] = first ? [first[0], first[1], 'as given (no other is clear)'] : [inHisFrame(-b0, l0, u0), [b0, l0, u0], 'as given'];
  };

  /** His photograph's crop for a window of this aspect as tangents about his principal point (engine.ts cutFrame). */
  let photoDims: V2 | null = null;
  const crop = (a: number): Bounds | null => {
    const s = D.photo;
    if (!s || !D.cut) return null;
    const dims = s.size ?? photoDims;
    if (!dims) return null;
    const [pw, ph] = dims;
    const k = s.k ?? ph / 2 / Math.tan((D.fov * Math.PI) / 360);
    const [cx, cy] = s.centre ?? [pw / 2, ph / 2];
    let w = pw;
    let h = ph;
    if (pw / ph > a) w = ph * a;
    else h = pw / a;
    const x0 = (pw - w) * s.position[0];
    const y0 = (ph - h) * s.position[1];
    return [(x0 - cx) / k, (x0 + w - cx) / k, (cy - y0 - h) / k, (cy - y0) / k];
  };

  /** The stop's view: where his photograph's frame looks at this window's aspect (its centre's ray about his axis),
   *  the site's dip lower and turned toward him. */
  const stopView = (plain = false): [number, number] => {
    if (screen && sh && !plain) return shoulderView(screen, sh).view;
    const b = crop(Math.max(0.2, (canvas.clientWidth || 16) / (canvas.clientHeight || 10)));
    const tx = b ? (b[0] + b[1]) / 2 : 0;
    const ty = b ? (b[2] + b[3]) / 2 : 0;
    // (away: his own line of sight, his spot under the frame, so the island's story may put him there unseen)
    if (plain) return [axisH - Math.atan(tx), axisP + Math.atan(ty)];
    const turn = askedTurn ?? -Math.sign(stopIn[1] || -1) * site.turn;
    let pitch = axisP + Math.atan(ty) - stopDip * RAD;
    if (site.frameHim !== undefined && !asked3) {
      // his head (or his raised camera) no lower in the frame than frameHim of the half-height under its middle
      const head = Math.max(him.top - 0.25, him.feet.y + 1.5);
      const headP = Math.atan2(head - stop.y, Math.hypot(him.feet.x - stop.x, him.feet.z - stop.z));
      const half = (stopFov() / 2) * RAD;
      pitch = Math.min(pitch, headP + site.frameHim * half);
      // and across: him no farther from the middle than FRAME_X of the half-width (a stop his other side, or nearer,
      // turned his photograph's way, can leave him out past the edge: Mallorca's, on the slope's far side)
      let heading = axisH - Math.atan(tx) + turn * RAD;
      const halfW = Math.atan(Math.tan(half) * Math.max(0.2, (canvas.clientWidth || 16) / (canvas.clientHeight || 10)));
      const [toHim] = facing(stop, him.axis.clone().setY(him.feet.y));
      const off = Math.atan2(Math.sin(toHim - heading), Math.cos(toHim - heading));
      const lim = FRAME_X * halfW;
      if (Math.abs(off) > lim) heading += off - Math.sign(off) * lim;
      return [heading, pitch];
    }
    return [axisH - Math.atan(tx) + turn * RAD, pitch];
  };

  /** The shoulder stop's view and fov: pitched and of the fov (within the site's) that puts the screen at `sy` and his
   *  line of sight at `ay`, turned to put the screen at `sx` across, away from the eye's side. */
  const shoulderView = (S: Vector3, o: ShoulderSite): { view: [number, number]; fov: number } => {
    const d = S.clone().sub(stop);
    const hs = Math.atan2(-d.x, -d.z);
    const ps = Math.atan2(d.y, Math.hypot(d.x, d.z));
    const gap = axisP - ps;
    // tan of the half fov, t: atan(-sy t) + atan(ay t) = gap
    let lo = 0.01;
    let hi = 3;
    for (let k = 0; k < 40; k++) {
      const m = (lo + hi) / 2;
      if (Math.atan(-o.sy * m) + Math.atan(o.ay * m) < gap) lo = m;
      else hi = m;
    }
    const fov = Math.min(o.fov[1], Math.max(o.fov[0], (2 * Math.atan((lo + hi) / 2)) / RAD));
    const tn = Math.tan((fov / 2) * RAD);
    const aspect = Math.max(0.2, (canvas.clientWidth || 16) / (canvas.clientHeight || 10));
    const side = Math.sign(stopIn[1] || 1);
    return { view: [hs - side * Math.atan(o.sx * tn * aspect), ps + Math.atan(-o.sy * tn)], fov };
  };

  // ---- the step: over his shoulder and round in front of his lens, then back into it
  /** The step's path, a cubic from the stop to his eye: up and forward past his shoulder, round to a hand's breadth in
   *  front of his lens, where all of him is behind the picture, and back into the lens (australia/lookout-visit.ts:
   *  a first path at the lens's height 0.6 m to his side cut through his arm). Control points in his frame: metres
   *  along his line of sight, to his left (the stop's side), up. */
  const stepPath = (from: [number, number]) => {
    const sl = stopIn[1];
    const su = stopIn[2];
    const side = Math.sign(sl || 1);
    const c1 = inHisFrame(-1.0, side * Math.max(0.9, Math.abs(sl)), Math.max(0.85, su + 0.3));
    const c2 = inHisFrame(0.35, side * 0.25, 0.15);
    const s0 = stop.clone();
    const e3 = D.eye.clone();
    return (p: number): FlightPose => {
      const e = ease(p);
      const u = 1 - e;
      const at = new Vector3()
        .addScaledVector(s0, u * u * u)
        .addScaledVector(c1, 3 * u * u * e)
        .addScaledVector(c2, 3 * u * e * e)
        .addScaledVector(e3, e * e * e);
      // the view eased from the stop's to his axis (the rig puts the frame's crop and lens on it)
      const h = from[0] + (axisH - from[0]) * e;
      const pt = from[1] + (axisP - from[1]) * e;
      const t = sight(h, pt).multiplyScalar(300).add(at);
      return { position: at.toArray() as V3, target: t.toArray() as V3 };
    };
  };
  /** The door's last frame as Enter's flight lands on it (engine.ts vantage), with the step's path. */
  const stepVantage = (): Vantage => ({
    position: D.eye.toArray() as V3,
    target: D.axisAt.toArray() as V3,
    fov: D.fov,
    roll: D.roll,
    ...(D.cut && D.photo ? { frame: (aspect: number) => crop(aspect), k1: D.k1 } : {}),
    path: stepPath(stopView(away)),
  });

  // ---- what the visitor sees: the label, the offer, his photograph, the warm light
  const style = document.createElement('style');
  style.textContent = `
.visit-label{position:absolute;left:0;top:0;z-index:2;display:flex;flex-direction:column;align-items:center;pointer-events:none;opacity:0;transition:opacity 260ms ease;will-change:transform}
.visit-label[data-on]{opacity:1}
.visit-label[data-on] .visit-chip{pointer-events:auto}
.visit-chip{appearance:none;margin:0;padding:6px 11px 7px;border:1px solid rgb(0 0 0 / 0.16);border-radius:999px;background:var(--over-ink,#fbfaf7);box-shadow:0 1px 2px rgb(0 0 0 / 0.38);color:var(--g12,#1d1c1a);font:500 var(--t-label,13px)/1 var(--sans,ui-sans-serif,system-ui,sans-serif);letter-spacing:0.01em;white-space:nowrap;cursor:pointer;transition:transform 180ms ease,box-shadow 180ms ease}
.visit-chip:focus-visible{outline:2px solid var(--g12,#1d1c1a);outline-offset:2px}
.visit-label[data-hot] .visit-chip,.visit-chip:hover{transform:translateY(-2px);box-shadow:0 3px 8px rgb(0 0 0 / 0.34)}
.visit-stem{width:1.5px;height:${STEM_PX}px;background:var(--over-ink,#fbfaf7);box-shadow:0 0 1.5px rgb(0 0 0 / 0.55)}
.visit-offer{position:absolute;right:32px;z-index:2;opacity:0;pointer-events:none;transition:opacity 600ms ease}
.visit-offer[data-on]{opacity:1;pointer-events:auto}
.visit-offer .visit-chip{padding:8px 13px 9px}
.visit-photo{position:fixed;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 50%;pointer-events:none;opacity:0;z-index:1;will-change:opacity}
`;
  const label = document.createElement('div');
  label.className = 'visit-label';
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = 'visit-chip';
  chip.textContent = WORDS;
  chip.setAttribute('aria-label', 'Where I stood for the photograph: go there');
  const stem = document.createElement('div');
  stem.className = 'visit-stem';
  label.append(chip, stem);
  const offer = document.createElement('div');
  offer.className = 'visit-offer';
  const offerChip = document.createElement('button');
  offerChip.type = 'button';
  offerChip.className = 'visit-chip';
  offerChip.textContent = `${WORDS} →`;
  offerChip.setAttribute('aria-label', 'Where I stood for the photograph: go there');
  offer.appendChild(offerChip);
  const skipOn = q.get('visitskip') === 'on';
  const skipOffer = document.createElement('div');
  skipOffer.className = 'visit-offer';
  const skipChip = document.createElement('button');
  skipChip.type = 'button';
  skipChip.className = 'visit-chip';
  skipChip.textContent = `${SKIP_WORDS} →`;
  skipOffer.appendChild(skipChip);
  const mountDom = (): boolean => {
    if (host) return true;
    host = canvas.parentElement;
    if (!host) return false;
    // (the island stands now: what he stands on is looked for again)
    standList = null;
    host.append(style, label);
    if (mode === 'offer') host.appendChild(offer);
    if (skipOn) host.appendChild(skipOffer);
    return true;
  };

  // the warm light: what he stands on drawn again (lifted a centimetre), and a disc laid over the ground's heights,
  // adding a warm light that falls off from his feet over warm.r, on what faces up only
  const warm = uniform(0);
  const uFeet = uniform(new Vector3().copy(him.feet));
  const warmR = site.warm.r;
  const warmMat = new MeshBasicNodeMaterial();
  warmMat.name = WARM_NAME;
  warmMat.transparent = true;
  warmMat.depthWrite = false;
  warmMat.blending = AdditiveBlending;
  warmMat.fog = false;
  warmMat.positionNode = positionLocal.add(vec3(0, 0.012, 0));
  // (Australia's deck: the fall-off about his feet as it was, a constant; elsewhere his feet as they are)
  const feetXZ = site.him ? vec2(him.feet.x, him.feet.z) : (uFeet as unknown as { xz: ReturnType<typeof vec2> }).xz;
  const fall = smoothstep(float(warmR), float(warmR * 0.2), length(positionWorld.xz.sub(feetXZ)));
  // (the island's share of Australia's light; a uniform, for the checks' __visit.warmLight)
  const warmShare = site.warm.light;
  const uShare = uniform(warmShare ?? 1);
  const warmRGB = warmShare === undefined ? vec3(...WARM_RGB) : vec3(...WARM_RGB).mul(uShare);
  warmMat.colorNode = warmRGB.mul(fall).mul(smoothstep(float(0.6), float(0.9), normalLocal.y)).mul(warm);
  const warmMeshes: Mesh[] = [];
  const warmUp: (() => void)[] = [];
  let warmMade = false;
  /** The warm light's meshes, made at the first hover (the stands are in by then). */
  const makeWarm = (): void => {
    if (warmMade) return;
    warmMade = true;
    /** one more draw of a mesh: as its child (its own place), or, for the site's named mesh, beside it in its parent
     *  as Australia's warm boards were made (lookout-visit.ts, November 6 early) */
    const again = (m: Mesh, beside: boolean): void => {
      const w = new Mesh(m.geometry as BufferGeometry, warmMat);
      // (not a name photographer.ts stands him on: /lookout|deck|.../ ; Australia's keeps its own)
      w.name = beside ? 'lookout visit warm boards' : 'visit warm light';
      w.renderOrder = (m.renderOrder ?? 0) + 1;
      w.frustumCulled = m.frustumCulled;
      w.castShadow = false;
      w.receiveShadow = false;
      w.visible = false;
      if (beside) (m.parent ?? ctx.world).add(w);
      else m.add(w);
      warmMeshes.push(w);
    };
    if (site.warm.mesh) {
      const m = ctx.world.getObjectByName(site.warm.mesh) as Mesh | undefined;
      if (m?.isMesh) again(m, true);
    }
    if (site.warm.stand) {
      for (const m of stands()) {
        m.geometry.computeBoundingSphere();
        const c = m.geometry.boundingSphere!.center.clone().applyMatrix4(m.matrixWorld);
        const r = m.geometry.boundingSphere!.radius;
        if (Math.hypot(c.x - him.feet.x, c.z - him.feet.z) - r < warmR) again(m, false);
      }
    }
    if (site.warm.ground) {
      // a disc over the ground's heights about his feet, 3 cm over it (the ground's own detail stands through it)
      const n = 28;
      const geo = new BufferGeometry();
      const pos = new Float32Array((n + 1) * (n + 1) * 3);
      const nor = new Float32Array((n + 1) * (n + 1) * 3);
      const idx: number[] = [];
      const lay = (): void => {
        const f = him.feet;
        for (let j = 0; j <= n; j++) {
          for (let i = 0; i <= n; i++) {
            const x = f.x + ((i / n) * 2 - 1) * warmR;
            const z = f.z + ((j / n) * 2 - 1) * warmR;
            const k = (j * (n + 1) + i) * 3;
            pos[k] = x;
            pos[k + 1] = ctx.heightAt(x, z) + 0.03;
            pos[k + 2] = z;
            nor[k] = 0;
            nor[k + 1] = 1;
            nor[k + 2] = 0;
          }
        }
        (geo.getAttribute('position') as BufferAttribute | undefined)?.copyArray(pos);
        if (geo.getAttribute('position')) (geo.getAttribute('position') as BufferAttribute).needsUpdate = true;
        geo.computeBoundingSphere();
      };
      geo.setAttribute('position', new BufferAttribute(pos, 3));
      geo.setAttribute('normal', new BufferAttribute(nor, 3));
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const a = j * (n + 1) + i;
          idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
        }
      }
      geo.setIndex(idx);
      lay();
      const disc = new Mesh(geo, warmMat);
      disc.name = 'visit warm ground';
      disc.renderOrder = ctx.order.ground + 3;
      disc.frustumCulled = false;
      disc.visible = false;
      ctx.world.add(disc);
      warmMeshes.push(disc);
      warmUp.push(lay);
      ctx.onDispose(() => geo.dispose());
    }
  };
  if (site.warm.mesh) makeWarm();
  ctx.onDispose(() => warmMat.dispose());

  // ---- state
  type Phase = 'idle' | 'fly' | 'watch' | 'onward' | 'stand' | 'step' | 'photo' | 'back' | 'turn' | 'free' | 'return';
  /** THE AWAY ROUTE (the story has him off his camera at the click and could not put him there yet). The stop looks
   *  along his own line of sight, his spot under the frame; if the story puts him at his camera on the way, the view
   *  turns down to him there and holds; else there is no hold, and the locked step brings the eye within the story's
   *  reach of his (JUMP_NEAR) with none of it in view, so the story puts him at his camera unseen; after the step back
   *  the view turns down to him over TURN_S. Where the story cannot (the team in view), his spot is empty, as it was:
   *  nothing appears. */
  let away = false;
  const TURN_S = 1.1;
  /** THE STORY (touches/visit-story.ts): the island's, this visit's watch (null: none, or he was at his camera), the
   *  story put where the visit wants it unseen (or found there), the flight's turn to the watch (a share of the leg),
   *  the watch's story seconds, and the hold to be skipped (nothing of him to hold on: the step at once) */
  let story: VisitStory | null = null;
  let watch: StoryWatch | null = null;
  let hidden = false;
  let wTurn = W_TURN_MAX;
  let wClock = 0;
  /** THE RIDE: this visit rides with the story to the watch (RIDE_BLEND) */
  let riding = false;
  let noHold = false;
  /** after the turn down to him: the hold (the story put him there on the way) or the eye the visitor's */
  let turnThen: 'stand' | 'free' = 'free';
  /** re-place the stop at the hold (a cut, where the story put him at his camera at the click) */
  let restop = false;
  let phase: Phase = 'idle';
  let t = 0;
  let speed = 1;
  let legS = FLY_S;
  let pre: EyePose | null = null;
  let iLocked = false;
  let visited = false;
  let unlockedFor = 0;
  let hot = 0;
  let hotWanted = false;
  let labelShown = false;
  let photo: { img: HTMLImageElement; ready: Promise<boolean>; decoded: boolean; laid: boolean; out: boolean } | null = null;
  let pointer: { x: number; y: number } | null = null;
  /** the checks' stepped clock (null: the drawn frames' own) */
  let stepped: number | null = null;
  let chipHover = false;
  let cursorOurs = false;
  /** Escape during the locked part: the step back first, then home */
  let backAfter = false;
  let press: { id: number; x: number; y: number } | null = null;
  const reduced = (): boolean => ctx.governor.spec.still || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let cuts = false;

  const lock = (on: boolean): void => {
    if (on && !rig.locked) {
      rig.locked = true;
      iLocked = true;
    } else if (!on && iLocked) {
      iLocked = false;
      if (ctx.descent === 0) rig.locked = false;
    }
  };

  /** His photograph, the cut's own rendition: the least width that covers the window's device pixels. */
  const loadPhoto = (): void => {
    const spec = D.photo;
    if (photo || !host || !spec) return;
    const img = document.createElement('img');
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.decoding = 'async';
    img.className = 'visit-photo';
    img.style.objectPosition = `${spec.position[0] * 100}% ${spec.position[1] * 100}%`;
    const cssW = canvas.clientWidth || window.innerWidth;
    const cssH = canvas.clientHeight || window.innerHeight;
    const wide = spec.size ? spec.size[0] / spec.size[1] : 1.5;
    const need = cssW * Math.min(window.devicePixelRatio || 1, 2) * Math.max(1, wide / (cssW / cssH));
    let listed: number[] | undefined;
    try {
      listed = (JSON.parse(document.querySelector('[data-photo-widths]')?.textContent || '{}') as Record<string, number[]>)[spec.id];
    } catch {
      listed = undefined;
    }
    const widths = listed?.length ? [...listed].sort((a, b) => a - b) : [...SHOT_WIDTHS];
    const base = (import.meta.env.BASE_URL ?? '/').replace(/\/$/, '');
    const one = { img, ready: Promise.resolve(false), decoded: false, laid: false, out: false };
    one.ready = new Promise<boolean>((done) => {
      const at = (j: number): void => {
        img.src = `${base}/photos/${spec.id}/${widths[j]}.webp`;
        img.decode().then(
          () => {
            one.decoded = true;
            if (img.naturalWidth > 0) photoDims = [img.naturalWidth, img.naturalHeight];
            done(true);
          },
          () => (j > 0 && photo === one ? at(j - 1) : done(false)),
        );
      };
      at(shotIndex(widths, need));
    });
    host.appendChild(img);
    photo = one;
  };
  const dropPhoto = (ms: number): void => {
    const p = photo;
    photo = null;
    if (!p) return;
    if (!ms || !p.laid) {
      p.img.remove();
      return;
    }
    p.img.style.transition = `opacity ${ms}ms ease`;
    p.img.style.opacity = '0';
    setTimeout(() => p.img.remove(), ms + 60);
  };

  const poseAt = (at: Vector3, view: [number, number], fov: number): EyePose => ({
    eye: at.toArray() as V3,
    heading: view[0] / RAD,
    pitch: view[1] / RAD,
    fov,
  });
  const stopFov = (): number => (screen && sh ? shoulderView(screen, sh).fov : (pre?.fov ?? rig.pose().fov));
  const stopPose = (plain = false): EyePose => poseAt(stop, stopView(plain), stopFov());
  /** the island's own way in (descent.path) to the stop, as the engine's vantage() hands it to the rig */
  const ownPath = (): Vantage['path'] | undefined => {
    const path = door.path;
    if (!site.ownPath || !path || q.get('visitpath') === 'rig') return undefined;
    const from = rig.flightFrom();
    return (p: number) => path(p, ctx, from);
  };

  /** THE WATCH's flight: the island's way in (`base`) with its end moved onto the watch's stop, its view held as the
   *  way in has it until the story is put before its ending unseen (wTurn, set as the flight goes), then turned to the
   *  watch's over the rest of the flight; its last pose the watch's exactly (so the rig adds nothing at the end). */
  const watchPath = (base: NonNullable<Vantage['path']>, v: { eye: V3; target: V3; fov: number }): NonNullable<Vantage['path']> => {
    const eyeW = new Vector3(...v.eye);
    const tgtW = new Vector3(...v.target);
    const dEnd = eyeW.clone().sub(new Vector3(...base(1).position));
    const [hW, pW] = facing(eyeW, tgtW);
    const dist = Math.max(1, eyeW.distanceTo(tgtW));
    const at = new Vector3();
    const look = new Vector3();
    return (p: number): FlightPose => {
      const q = base(p);
      at.fromArray(q.position);
      const [hb, pb] = facing(at, look.fromArray(q.target));
      at.addScaledVector(dEnd, ease(p));
      const k = p >= 1 ? 1 : ease((p - wTurn) / (1 - wTurn));
      const h = hb + Math.atan2(Math.sin(hW - hb), Math.cos(hW - hb)) * k;
      const pt = pb + (pW - pb) * k;
      const tg = sight(h, pt, look).multiplyScalar(dist).add(at);
      return {
        position: at.toArray() as V3,
        target: tg.toArray() as V3,
        ...(q.fov !== undefined ? { fov: q.fov + (v.fov - q.fov) * k } : {}),
        roll: (q.roll ?? 0) * (1 - k),
      };
    };
  };
  /** A ride's own eye's flight (visit-story.ts rideOwn: Wyoming's shoulder, Abisko's runners): from the eye's pose at
   *  the click onto the ride's eye as it is on each frame, eased,
   *  a little up over the way, the view's heading and pitch eased onto the ride's, so the last frame is the ride's
   *  exactly wherever the team has got to. */
  const chasePath = (from: EyePose, w: StoryWatch, seconds: number): NonNullable<Vantage['path']> => {
    const a = new Vector3(...from.eye);
    const h0 = from.heading * RAD, p0 = from.pitch * RAD;
    const at = new Vector3(), look = new Vector3(), b = new Vector3(), tg = new Vector3();
    const vEnd = w.ride!(w.clock() + seconds);
    const [hEnd] = facing(new Vector3(...vEnd.eye), new Vector3(...vEnd.target));
    const dEnd = Math.atan2(Math.sin(hEnd - h0), Math.cos(hEnd - h0));
    return (p: number): FlightPose => {
      const v = w.ride!(w.clock());
      b.fromArray(v.eye);
      const e = ease(p);
      at.lerpVectors(a, b, e);
      at.y += Math.sin(Math.PI * p) * Math.min(12, 0.15 * a.distanceTo(b));
      const [h1, p1] = facing(b, tg.fromArray(v.target));
      // (the turn aimed at the heading it will land on, the short way once, and only its last part following the ride's
      // eye as it is: aimed at the ride's eye as it turned, through the family's U-turn, it went the long way round)
      const late = Math.atan2(Math.sin(h1 - hEnd), Math.cos(h1 - hEnd)) * e * e * e;
      const h = h0 + dEnd * e + late, pt = p0 + (p1 - p0) * e;
      sight(h, pt, look).multiplyScalar(30).add(at);
      return { position: at.toArray() as V3, target: look.toArray() as V3, fov: from.fov + (v.fov - from.fov) * e };
    };
  };
  /** The story's clock let go to the island's (the watch's lead off). */
  let wLeading = false;
  const wEye = new Vector3();
  const letStoryGo = (): void => {
    if (wLeading) watch?.lead(null);
    wLeading = false;
  };
  /** The flight to the watch, at p: the story put WATCH's way before its ending on the first frame with none of it in
   *  view, in step with the flight (so the visitor lands as the watch opens), and led on the flight's clock from then;
   *  the turn to the watch from then (no sooner than W_TURN_MIN of the flight; no later than W_TURN_MAX anyway). */
  const flyWatch = (p: number): void => {
    const w = watch!;
    const want = w.from - (1 - p) * legS;
    if (!hidden) {
      if (Math.abs(w.clock() - want) < 0.05) hidden = true;
      else if (story!.hide(want)) {
        hidden = true;
        if (p < wTurn) wTurn = Math.max(p, W_TURN_MIN);
      }
    }
    if (hidden) {
      wLeading = true;
      w.lead(want);
    }
  };
  /** At the watch's stop: the watch (the story there, or on its own way there within W_WAIT); else on to the stop
   *  behind him along his line of sight and the step at once (the story put at its end in it unseen, as before). */
  /** THE RIDE: the eye beside the file at the watch's story seconds, easing onto the watch's stop before its opening */
  let arcWas: number | null = null;
  const setRide = (): void => {
    const w = watch!;
    if (w.rideOwn) {
      // (THE RIDE OVER HIS SHOULDER: the ride's own eye all the way, through the halt and the step out to the near side)
      const a = w.ride!(wClock);
      wEye.fromArray(a.eye);
      const [h, p] = facing(wEye, new Vector3(...a.target));
      rig.setPose({ eye: a.eye, heading: h / RAD, pitch: p / RAD, fov: a.fov });
      return;
    }
    const a = w.ride!(wClock), b = w.view();
    const k = ease((wClock - (w.from - RIDE_BLEND)) / RIDE_BLEND);
    // (the eye swung round the watch's own point on a level arc, its distance and height eased, so it goes round the
    // file to the watch's side rather than over it; the view eased from the file's way onto the watch's point)
    const c = b.target;
    const ra = Math.hypot(a.eye[0] - c[0], a.eye[2] - c[2]), rb = Math.hypot(b.eye[0] - c[0], b.eye[2] - c[2]);
    const ta = Math.atan2(a.eye[2] - c[2], a.eye[0] - c[0]), tb = Math.atan2(b.eye[2] - c[2], b.eye[0] - c[0]);
    // (the way round latched: near half a circle the short way flips from one frame to the next as the file moves)
    let dt = Math.atan2(Math.sin(tb - ta), Math.cos(tb - ta));
    if (arcWas !== null) { while (dt - arcWas > Math.PI) dt -= 2 * Math.PI; while (dt - arcWas < -Math.PI) dt += 2 * Math.PI; }
    arcWas = dt;
    const th = ta + dt * k, rr = ra + (rb - ra) * k;
    // (a little higher on the way round, over the riders' heads)
    const eye: V3 = [c[0] + Math.cos(th) * rr, a.eye[1] + (b.eye[1] - a.eye[1]) * k + 2 * Math.sin(Math.PI * k), c[2] + Math.sin(th) * rr];
    wEye.fromArray(eye);
    // (looking from where the eye is at the point eased from the ride's onto the watch's)
    const [h, p] = facing(wEye, new Vector3(a.target[0] + (c[0] - a.target[0]) * k, a.target[1] + (c[1] - a.target[1]) * k, a.target[2] + (c[2] - a.target[2]) * k));
    rig.setPose({ eye, heading: h / RAD, pitch: p / RAD, fov: a.fov + (b.fov - a.fov) * k });
  };
  const arriveWatch = (): void => {
    const w = watch!;
    if (riding) {
      // (the story on its own clock all the way: led from where it is, no jump)
      arcWas = null;
      wClock = w.clock();
      wLeading = true;
      w.lead(wClock, true);
      lock(true);
      setRide();
      t = 0;
      phase = 'watch';
      return;
    }
    const v = w.view();
    wEye.fromArray(v.eye);
    const [h, p] = facing(wEye, new Vector3(...v.target));
    rig.setPose({ eye: v.eye, heading: h / RAD, pitch: p / RAD, fov: v.fov });
    const now = w.clock();
    t = 0;
    if (hidden || now >= w.from - W_WAIT) {
      wClock = hidden ? w.from : now;
      wLeading = true;
      w.lead(wClock, true);
      lock(true);
      phase = 'watch';
      return;
    }
    letStoryGo();
    watch = null;
    away = true;
    screen = null;
    placeStop();
    onward(stopPose(true), true);
  };
  /** On from the watch to a stop (the eye's pose there), locked, straight and eased (the rig's own flight arcs up over
   *  the ground and swings about the orbit's centre: a climb of metres for a step of ten); `skip`: no hold there, the
   *  step at once. */
  let onS = ON_S;
  const onward = (to: EyePose, skip: boolean, seconds = watch?.rideOwn ? ON_RIDE_S : ON_S): void => {
    lock(true);
    const from = rig.pose();
    const a = new Vector3(...from.eye);
    const b = new Vector3(...to.eye);
    const h0 = from.heading * RAD;
    const dh = Math.atan2(Math.sin(to.heading * RAD - h0), Math.cos(to.heading * RAD - h0));
    const at = new Vector3();
    const look = new Vector3();
    const path = (p: number): FlightPose => {
      const e = ease(p);
      at.lerpVectors(a, b, e);
      sight(h0 + dh * e, (from.pitch + (to.pitch - from.pitch) * e) * RAD, look).multiplyScalar(60).add(at);
      return { position: at.toArray() as V3, target: look.toArray() as V3, fov: from.fov + (to.fov - from.fov) * e };
    };
    onS = seconds;
    rig.beginFlight({ position: to.eye, target: sight(to.heading * RAD, to.pitch * RAD).multiplyScalar(60).add(b).toArray() as V3, fov: to.fov, path }, onS);
    noHold = skip;
    phase = 'onward';
    t = 0;
  };

  /** ?visitskip=on: out of the story to his eye (SKIP_WORDS). */
  const skipStory = (): void => {
    if (!watch || (phase !== 'fly' && phase !== 'watch')) return;
    letStoryGo();
    watch = null;
    riding = false;
    away = true;
    screen = null;
    placeStop();
    onward(stopPose(true), true, ON_RIDE_S);
  };
  /** Start the visit from wherever the eye is. */
  const start = (): boolean => {
    if (phase !== 'idle' && phase !== 'free') return false;
    if (rig.locked || ctx.descent > 0) return false;
    const now = rig.pose();
    if (phase === 'idle' || !pre) pre = now;
    // the door and him as they are now (an island may have refitted its door; Sand to sea's last pose is the window's)
    D = readDoor();
    frameFrom();
    cuts = reduced();
    // THE STORY: an island's that has him away from his camera now is watched to its end (Wyoming's ride: the flight
    // to the watch's stop), or put at its end, him at his camera, now if none of it is in view, else on the first frame
    // of the flight with none of it in view (touches/visit-story.ts)
    holdTouches(ctx, true);
    story = site.him ? null : visitStoryOf(ctx);
    const storyAway = !!story && story.away();
    // (at the governor's floor no ride and no watch: the short visit, the story put at its end unseen)
    watch = storyAway && story!.watch && !cuts && !ctx.governor.floor && q.get('visitwatch') !== 'off' ? story!.watch : null;
    riding = !!watch && !!watch.ride && !!watch.recent?.() && watch.clock() < watch.from - W_WAIT && q.get('visitride') !== 'off';
    hidden = false;
    noHold = false;
    turnThen = 'free';
    wTurn = W_TURN_MAX;
    if (storyAway && !watch) hidden = story!.hide();
    him = himOf();
    away = storyAway ? !watch && !hidden : !site.him && !him.shown && figure() !== null;
    // (a story put at its end just now has his figure at his camera from the island's next frame: the shoulder stop is
    // placed at the hold on a cut; flown, the stop as it was)
    restop = hidden && cuts && shoulderOn;
    screen = away || watch || hidden ? null : screenNow();
    placeStop();
    visited = true;
    speed = 1;
    t = 0;
    loadPhoto();
    setHot(false);
    const here = new Vector3(...now.eye);
    if (watch) {
      // (riding: the eye beside the file where it will be as the flight lands, the story on its own clock meanwhile)
      const v0 = riding ? watch.ride!(watch.clock() + FLY_S) : watch.view();
      const far = here.distanceTo(new Vector3(...v0.eye));
      const base = far < NEAR_START ? undefined : ownPath();
      legS = far < NEAR_START ? FLY_NEAR_S : base ? (door.seconds ?? FLY_S) : Math.min(FLY_S, door.seconds ?? FLY_S);
      if (riding && watch.rideOwn) {
        const [h1] = facing(new Vector3(...v0.eye), new Vector3(...v0.target));
        const h0 = now.heading * RAD;
        legS = Math.min(RIDE_FLY_MAX, Math.max(legS, (1.5 * Math.abs(Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0)))) / RIDE_TURN_RATE));
      }
      const v = riding ? watch.ride!(watch.clock() + legS) : v0;
      if (riding) wTurn = W_TURN_MIN;
      const chase = riding && watch.rideOwn ? chasePath(now, watch, legS) : null;
      rig.beginFlight({ position: v.eye, target: v.target, fov: v.fov, ...(chase ? { path: chase } : base ? { path: watchPath(base, v) } : {}) }, legS, ctx.heightAt);
      phase = 'fly';
      ctx.requestFrame();
      return true;
    }
    const far = here.distanceTo(stop);
    if (far < 0.3 || cuts) {
      rig.setPose(stopPose(away));
      // (him not at his camera: nothing to hold on; the step at once, the story put at its end in it unseen)
      noHold = away;
      phase = 'stand';
    } else {
      const path = far < NEAR_START ? undefined : ownPath();
      legS = far < NEAR_START ? FLY_NEAR_S : path ? (door.seconds ?? FLY_S) : Math.min(FLY_S, door.seconds ?? FLY_S);
      const [h, p] = stopView(away);
      rig.beginFlight({ position: stop.toArray() as V3, target: sight(h, p).multiplyScalar(300).add(stop).toArray() as V3, fov: stopFov(), ...(path ? { path } : {}) }, legS, ctx.heightAt);
      phase = 'fly';
    }
    ctx.requestFrame();
    return true;
  };

  /** Back to where the visitor was when they clicked (Escape). */
  const goBack = (): boolean => {
    if (!pre || phase === 'idle' || phase === 'return') return false;
    if (phase === 'step' || phase === 'photo' || phase === 'back') {
      // the step first, fast, so the lens eases out and the eye is the stop's; then home
      speed = HURRY;
      backAfter = true;
      return true;
    }
    if (phase === 'fly' || phase === 'stand' || phase === 'turn' || phase === 'watch' || phase === 'onward') rig.setPose(rig.pose());
    letStoryGo();
    flyHome();
    return true;
  };
  const flyHome = (): void => {
    const p = pre;
    if (!p) {
      phase = 'idle';
      return;
    }
    const at = new Vector3(...p.eye);
    const here = new Vector3(...rig.pose().eye);
    if (cuts || here.distanceTo(at) < 0.3) {
      rig.setPose(p);
      end();
      return;
    }
    const tgt = sight(p.heading * RAD, p.pitch * RAD).multiplyScalar(Math.max(50, at.distanceTo(D.eye))).add(at);
    legS = here.distanceTo(at) < NEAR_START ? FLY_NEAR_S : Math.min(FLY_S, door.seconds ?? FLY_S);
    rig.beginFlight({ position: p.eye, target: tgt.toArray() as V3, fov: p.fov }, legS, ctx.heightAt);
    phase = 'return';
    t = 0;
    speed = 1;
  };
  const end = (): void => {
    letStoryGo();
    watch = null;
    riding = false;
    away = false;
    phase = 'idle';
    pre = null;
    backAfter = false;
    lock(false);
    dropPhoto(250);
  };
  /** Someone else took the camera (R's setPose, the descent, the About panel's match): forget the visit, touch
   *  nothing of the rig's but the lock this took. */
  const abort = (): void => {
    letStoryGo();
    watch = null;
    riding = false;
    away = false;
    if (ctx.descent > 0 || (rig.locked && !iLocked)) iLocked = false;
    phase = 'idle';
    pre = null;
    backAfter = false;
    lock(false);
    dropPhoto(0);
  };

  // ---- the hand during the visit (before the rig sees it: capture on the window)
  const hand = (): void => {
    if (iLocked && (phase === 'stand' || phase === 'turn')) {
      // (the hold after a watch is in the locked part)
      speed = HURRY;
    } else if (phase === 'fly' || phase === 'stand' || phase === 'turn' || phase === 'return') {
      // the eye is theirs where it is (a flight's last frame on this leg has no photograph's crop: the pose is exact)
      if (rig.flying) rig.setPose(rig.pose());
      end();
    } else if (phase === 'watch' && riding && watch && wClock < watch.from) {
      // (riding with the file: the eye theirs where it is, the ride goes on)
      rig.setPose(rig.pose());
      end();
    } else if (phase === 'step' || phase === 'photo' || phase === 'back' || phase === 'watch' || phase === 'onward') {
      speed = HURRY;
    }
  };
  const visiting = (): boolean => phase !== 'idle' && phase !== 'free';
  const onDownCapture = (e: PointerEvent): void => {
    if (!visiting() || e.target !== canvas) return;
    hand();
  };
  const onWheelCapture = (e: WheelEvent): void => {
    if (!visiting() || e.target !== canvas) return;
    hand();
  };
  const onKeyCapture = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape') return;
    if (visiting() && (FLY_CODES.has(e.code) || (rig.arrows && /^Arrow(Up|Down)$/.test(e.code)))) hand();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (phase === 'idle' || phase === 'return') return;
    if (phase === 'free' && new Vector3(...rig.pose().eye).distanceTo(stop) > STOP_KEEP) return;
    if (goBack()) e.preventDefault();
  };
  window.addEventListener('pointerdown', onDownCapture, true);
  window.addEventListener('wheel', onWheelCapture, { capture: true, passive: true });
  window.addEventListener('keydown', onKeyCapture, true);
  window.addEventListener('keydown', onKey);

  // ---- hover and click on the island
  const ray = { o: new Vector3(), d: new Vector3() };
  /** The line of sight through a client point. */
  const rayAt = (cx: number, cy: number): void => {
    const r = canvas.getBoundingClientRect();
    ray.o.setFromMatrixPosition(camera.matrixWorld);
    ray.d.set(((cx - r.left) / r.width) * 2 - 1, 1 - ((cy - r.top) / r.height) * 2, 0.5).unproject(camera).sub(ray.o).normalize();
  };
  /** Whether the ground stands in front of the point at distance s along the ray (a march over heightAt). */
  function groundFirst(o: Vector3, d: Vector3, s: number): boolean {
    const n = Math.min(48, Math.max(8, Math.ceil(s / 6)));
    for (let k = 1; k < n; k++) {
      const u = (s * k) / n;
      if (s - u < 1.5) break;
      const y = o.y + d.y * u;
      if (ctx.heightAt(o.x + d.x * u, o.z + d.z * u) > y + 0.2) return true;
    }
    return false;
  }
  /** Whether a collider stands in front of the point at distance s along the ray (its boxes and spheres). */
  const colliderFirst = (o: Vector3, d: Vector3, s: number): boolean => {
    const reach = s - 1.5;
    if (reach <= 0) return false;
    for (const c of def.camera?.colliders ?? []) {
      if ('box' in c) {
        const b = c.box;
        let t0 = 0;
        let t1 = reach;
        let hit = true;
        for (let a = 0; a < 3 && hit; a++) {
          const oa = a === 0 ? o.x : a === 1 ? o.y : o.z;
          const da = a === 0 ? d.x : a === 1 ? d.y : d.z;
          const lo = b[a];
          const hi = b[a + 3];
          if (Math.abs(da) < 1e-9) {
            if (oa < lo || oa > hi) hit = false;
          } else {
            let ta = (lo - oa) / da;
            let tb = (hi - oa) / da;
            if (ta > tb) [ta, tb] = [tb, ta];
            t0 = Math.max(t0, ta);
            t1 = Math.min(t1, tb);
            if (t0 > t1) hit = false;
          }
        }
        if (hit) return true;
      } else if ('sphere' in c) {
        const [x, y, z, r] = c.sphere;
        const px = x - o.x;
        const py = y - o.y;
        const pz = z - o.z;
        const along = px * d.x + py * d.y + pz * d.z;
        if (along > 0 && along < reach && px * px + py * py + pz * pz - along * along < r * r) return true;
      }
    }
    return false;
  };
  const hotR = site.hotR ?? 5;
  /** The default `hot`: the ground within hotR of his feet (a march over heightAt about the ray's nearest approach to
   *  him), and the stands near him (a ray against their few meshes). */
  const hotGround = (o: Vector3, d: Vector3, feet: Vector3, clear: (s: number) => boolean): boolean => {
    // the stands
    const near = stands().filter((m) => {
      m.geometry.computeBoundingSphere();
      const c = m.geometry.boundingSphere!.center.clone().applyMatrix4(m.matrixWorld);
      return Math.hypot(c.x - feet.x, c.z - feet.z) - m.geometry.boundingSphere!.radius < hotR;
    });
    if (near.length) {
      ray3.set(o, d);
      ray3.far = Infinity;
      const h = ray3.intersectObjects(near, false)[0];
      if (h && Math.hypot(h.point.x - feet.x, h.point.z - feet.z) < hotR && clear(h.distance)) return true;
    }
    // the ground: where the ray first goes under it near him
    const fx = feet.x - o.x;
    const fy = feet.y - o.y;
    const fz = feet.z - o.z;
    const s0 = fx * d.x + fy * d.y + fz * d.z;
    if (s0 <= 0) return false;
    const span = hotR * 3 + 4;
    const a = Math.max(0.5, s0 - span);
    const b = s0 + span;
    const n = 64;
    for (let k = 0; k <= n; k++) {
      const s = a + ((b - a) * k) / n;
      const x = o.x + d.x * s;
      const z = o.z + d.z * s;
      if (ctx.heightAt(x, z) >= o.y + d.y * s) {
        if (Math.hypot(x - feet.x, z - feet.z) > hotR) return false;
        return clear(s);
      }
    }
    return false;
  };
  const hotTest = site.hot ?? hotGround;
  /** What a pointer at a client point is over: him, the ground or the stand near him, or nothing. */
  const hitAt = (cx: number, cy: number): 'him' | 'deck' | null => {
    if (camera.position.distanceTo(him.feet) > labelFar) return null;
    rayAt(cx, cy);
    const { o, d } = ray;
    // him: a ray against an upright cylinder about him (and his tripod), from under his feet to over his head
    const ax = him.axis;
    const ox = o.x - ax.x;
    const oz = o.z - ax.z;
    const a = d.x * d.x + d.z * d.z;
    const b = 2 * (ox * d.x + oz * d.z);
    const c = ox * ox + oz * oz - him.r * him.r;
    const disc = b * b - 4 * a * c;
    if (a > 1e-9 && disc >= 0 && (him.shown || site.him)) {
      const s = (-b - Math.sqrt(disc)) / (2 * a);
      const y = o.y + d.y * s;
      if (s > 0 && y > him.feet.y - 0.1 && y < him.top && !groundFirst(o, d, s) && !topsFirst(o, d, s)) return 'him';
    }
    if (Math.abs(d.y) < 1e-6) return null;
    return hotTest(o, d, him.feet, (s) => !groundFirst(o, d, s) && !topsFirst(o, d, s)) ? 'deck' : null;
  };
  const onMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch' || e.buttons !== 0) {
      pointer = null;
      return;
    }
    pointer = { x: e.clientX, y: e.clientY };
  };
  const onLeave = (): void => {
    pointer = null;
  };
  const onDown = (e: PointerEvent): void => {
    if (e.button !== 0 || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const onUp = (e: PointerEvent): void => {
    const p = press;
    press = null;
    if (!p || p.id !== e.pointerId || Math.hypot(e.clientX - p.x, e.clientY - p.y) > SLOP) return;
    if (phase !== 'idle' && phase !== 'free') return;
    if (rig.locked || ctx.descent > 0) return;
    if (hitAt(e.clientX, e.clientY)) start();
  };
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
  const onChip = (e: MouseEvent): void => {
    e.preventDefault();
    // the chip gives its focus back: page.ts's Enter passes over a focused button, so Enter after a click on the label
    // or the offer did nothing, at the stop or mid-flight (wis-proxy, November 6, all six islands)
    (e.currentTarget as HTMLElement | null)?.blur();
    start();
  };
  chip.addEventListener('click', onChip);
  offerChip.addEventListener('click', onChip);
  skipChip.addEventListener('click', (e) => { e.preventDefault(); (e.currentTarget as HTMLElement | null)?.blur(); skipStory(); });
  chip.addEventListener('pointerenter', () => (chipHover = true));
  chip.addEventListener('pointerleave', () => (chipHover = false));
  function setHot(on: boolean): void {
    hotWanted = on;
    if (on !== cursorOurs) {
      cursorOurs = on;
      canvas.style.cursor = on ? 'pointer' : '';
    }
  }

  ctx.onDispose(() => {
    window.removeEventListener('pointerdown', onDownCapture, true);
    window.removeEventListener('wheel', onWheelCapture, { capture: true } as EventListenerOptions);
    window.removeEventListener('keydown', onKeyCapture, true);
    window.removeEventListener('keydown', onKey);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerleave', onLeave);
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointerup', onUp);
    if (cursorOurs) canvas.style.cursor = '';
    label.remove();
    offer.remove();
    skipOffer.remove();
    style.remove();
    photo?.img.remove();
    photo = null;
  });

  // ---- the label's place
  const anchor = new Vector3();
  // (?labelreach=all: as before November 7, every island's label from LABEL_FAR, over the door's eye)
  const reachAll = q.get('labelreach') === 'all';
  const labelFar = reachAll ? LABEL_FAR : (site.labelFar ?? LABEL_FAR);
  const placeAnchor = (): void => {
    // over his camera as his figure holds it (him.top: a quarter metre over his lens), else over the door's eye: the
    // Vatican's figure holds the camera 0.46 m under the door's fitted eye, and the chip hung 0.8 m over it
    const over = site.him ? -Infinity : figure() && !reachAll ? him.top + ANCHOR_OVER_LENS - 0.25 : D.eye.y + ANCHOR_OVER_LENS;
    anchor.set(him.feet.x, Math.max(him.feet.y + ANCHOR_UP, over), him.feet.z);
  };
  placeAnchor();
  const ndc = new Vector3();
  const inView = new Vector3();
  const toSpot = new Vector3();
  const toHead = new Vector3();
  /** Where the label stands this frame (CSS px), or null: not in view, too near or far, hidden. */
  const labelAt = (): [number, number] | null => {
    const camAt = camera.position;
    const dist = camAt.distanceTo(anchor);
    if (dist < LABEL_NEAR || dist > labelFar) return null;
    toSpot.subVectors(anchor, camAt).divideScalar(dist);
    // behind the eye: not shown (E22, November 7). The islands draw with a reversed depth buffer (renderer.ts), whose
    // projection gives a point behind the eye a small negative depth (about -0.001 to -0.06, inside the old -1..1 test),
    // and x and y divided by a negative w: his spot behind the camera came out mirrored, as a label floating mid-screen
    // over the far bank in Wyoming and one that "chases you around the island" on Mallorca as the view turned. The
    // test is made in the camera's own space, so it holds for every depth buffer.
    inView.copy(anchor).applyMatrix4(camera.matrixWorldInverse);
    if (inView.z > -camera.near) return null;
    ndc.copy(anchor).project(camera);
    if (Math.abs(ndc.x) > 0.96 || Math.abs(ndc.y) > 0.96) return null;
    const r = canvas.getBoundingClientRect();
    const x = (ndc.x * 0.5 + 0.5) * r.width;
    const y = (0.5 - ndc.y * 0.5) * r.height;
    // under the page's band of words, or over its strip at the foot: not shown
    if (y - STEM_PX - 30 < ctx.frame.top) return null;
    if (y > footTop() - 8) return null;
    if (groundFirst(camAt, toSpot, dist)) return null;
    if (site.hide && colliderFirst(camAt, toSpot, dist)) return null;
    if (site.tops) {
      const t = topsNow();
      if (!t) return null;
      const t0 = performance.now();
      toHead.set(him.feet.x, him.feet.y + TOPS_HEAD, him.feet.z).sub(camAt);
      const hs = toHead.length();
      const behind = topsFirst(camAt, toHead.divideScalar(hs), hs, t);
      const us = (performance.now() - t0) * 1000;
      topsStats.frames++;
      topsStats.us = us;
      topsStats.usSum += us;
      topsStats.usMax = Math.max(topsStats.usMax, us);
      if (behind) return null;
    }
    return [x, y];
  };
  /** The top of the page's strip at the foot of the window (CSS px; the islands page's [data-strip] or its foot). */
  let footAt = { ms: -1e9, y: 0 };
  const footTop = (): number => {
    const now = performance.now();
    if (now - footAt.ms < 500) return footAt.y;
    let y = canvas.getBoundingClientRect().bottom;
    for (const el of document.querySelectorAll<HTMLElement>('[data-strip], .frame-foot')) {
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.top > window.innerHeight * 0.5) y = Math.min(y, r.top);
    }
    footAt = { ms: now, y };
    return y;
  };

  // ---- every drawn frame
  /** his figure's feet as last read (a sled run, a spot moved by the island, the detail ground coming in) */
  let feetKey = '';
  ctx.onFrame((frameDt) => {
    // (the checks' stepped clock: __visit.step(s) advances the visit by s on the next drawn frame, and nothing else does)
    const dt = stepped === null ? frameDt : stepped;
    if (stepped !== null) stepped = 0;
    if (!mountDom()) return;
    holdTouches(ctx, phase !== 'idle');
    if (rig.locked && !iLocked) unlockedFor = 0;
    else unlockedFor += dt;

    // where he is (outside the visit: the figure may be placed again on the ground as its detail comes in)
    if (!site.him && !visiting()) {
      him = himOf();
      const key = `${him.feet.x.toFixed(2)},${him.feet.y.toFixed(2)},${him.feet.z.toFixed(2)}`;
      if (key !== feetKey) {
        feetKey = key;
        D = readDoor();
        placeAnchor();
        (uFeet.value as Vector3).copy(him.feet);
        for (const f of warmUp) f();
      }
    }

    // someone else took the camera
    if (visiting()) {
      const flyingNow = phase === 'fly' || phase === 'onward' || phase === 'step' || phase === 'photo' || phase === 'back' || phase === 'turn' || phase === 'return';
      if (ctx.descent > 0 || (rig.locked && !iLocked) || (flyingNow && !rig.flying)) abort();
      else if (phase === 'stand' && new Vector3(...rig.pose().eye).distanceTo(stop) > 0.05) abort();
      else if (phase === 'watch' && new Vector3(...rig.pose().eye).distanceTo(wEye) > 0.05) abort();
    }

    // him at his camera while the eye is over his shoulder (the flight in, the beat, the step and back)
    if (shoulderOn) {
      const f = figure();
      const want = !!screen && (phase === 'fly' || phase === 'onward' || phase === 'stand' || phase === 'step' || phase === 'photo' || phase === 'back');
      if (f && f.settle !== undefined && f.settle !== want) f.settle = want;
    }

    // the visit
    if (visiting()) {
      ctx.requestFrame();
      t += dt * speed;
      if (phase === 'fly') {
        const p = Math.min(1, t / legS);
        rig.fly(p);
        // (riding close: his figure into the saddle mid-flight, the eye moving fast)
        if (watch && riding && p >= 0.4) watch.seat?.();
        if (watch && !riding) flyWatch(p);
        else if (story && away && !hidden) hidden = story.hide();
        if (p >= 1) {
          if (watch) arriveWatch();
          else if (away && hidden && !cuts) {
            // the story put him at his camera on the way: the view down to him, then the hold
            rig.setPose(stopPose(true));
            away = false;
            const [h, pt] = stopView();
            rig.beginFlight({ position: stop.toArray() as V3, target: sight(h, pt).multiplyScalar(300).add(stop).toArray() as V3, fov: stopFov() }, TURN_S);
            turnThen = 'stand';
            phase = 'turn';
            t = 0;
          } else {
            rig.setPose(stopPose(away));
            // (him not at his camera: nothing to hold on; the step at once, the story put at its end in it unseen)
            noHold = away;
            phase = 'stand';
            t = 0;
          }
        }
      } else if (phase === 'watch' || phase === 'onward') {
        // THE WATCH: the story's clock the visit's (a hand hurries it), his horse halting, him getting off and walking
        // to his spot; as he starts to raise his camera, on over his shoulder; let go once he is at it
        const w = watch;
        if (w && wLeading) {
          wClock += dt * speed;
          w.lead(wClock, phase === 'watch');
          if (riding && phase === 'watch') setRide();
          if (wClock >= w.done() + 0.05) {
            letStoryGo();
            wLeading = false;
          }
        }
        if (phase === 'watch' && (!w || !wLeading || wClock >= w.raise())) {
          him = himOf();
          D = readDoor();
          frameFrom();
          const f = figure();
          screen = shoulderOn && f?.screenAt ? f.screenAt() : null;
          placeStop();
          onward(stopPose(), false);
        } else if (phase === 'onward') {
          const p = Math.min(1, t / onS);
          rig.fly(p);
          if (p >= 1) {
            rig.setPose(stopPose(away));
            phase = 'stand';
            t = 0;
          }
        }
      } else if (phase === 'stand') {
        if (restop && !figure()?.drive) {
          // (a cut, the story put at its end at the click: the stop over his shoulder now he is at his camera)
          restop = false;
          screen = screenNow();
          placeStop();
          rig.setPose(stopPose());
        }
        // (a photograph with no size of its own: its frame waits for it, at most PHOTO_WAIT_MS)
        const hold = noHold ? 0 : screen && sh ? sh.hold : STAND_S;
        const waiting = D.cut && D.photo && !D.photo.size && !photoDims && photo && !photo.decoded && t < hold + PHOTO_WAIT_MS / 1000;
        if (t >= hold && !waiting) {
          lock(true);
          rig.beginFlight(stepVantage(), STEP_S);
          if (cuts) rig.fly(1);
          phase = 'step';
          t = 0;
        }
      } else if (phase === 'step') {
        const p = cuts ? 1 : Math.min(1, t / STEP_S);
        rig.fly(p);
        if (p >= 1) {
          phase = 'photo';
          t = 0;
        }
      } else if (phase === 'photo') {
        // held on his frame (again each frame: a resize changes the window's crop)
        rig.fly(1);
        const ms = t * 1000;
        const ph_ = photo;
        if (!ph_) {
          if (ms > PHOTO_REST_MS) {
            phase = 'back';
            t = 0;
          }
        } else if (!ph_.laid) {
          if (ph_.decoded) {
            ph_.laid = true;
            t = 0;
          } else if (ms > PHOTO_WAIT_MS) dropPhoto(0);
        }
        if (photo?.laid) {
          // in, held, dissolved into the live island (the opacity is this clock's, so a hand hurries it)
          const k = t * 1000;
          const o = cuts
            ? k < PHOTO_IN_MS + PHOTO_HOLD_MS + PHOTO_OUT_MS / 2 ? 1 : 0
            : k < PHOTO_IN_MS ? ease(k / PHOTO_IN_MS)
              : k < PHOTO_IN_MS + PHOTO_HOLD_MS ? 1
                : 1 - ease((k - PHOTO_IN_MS - PHOTO_HOLD_MS) / PHOTO_OUT_MS);
          photo.out = k > PHOTO_IN_MS + PHOTO_HOLD_MS;
          photo.img.style.opacity = o.toFixed(4);
          if (k > PHOTO_IN_MS + PHOTO_HOLD_MS + PHOTO_OUT_MS + PHOTO_REST_MS) {
            dropPhoto(0);
            phase = 'back';
            t = 0;
          }
        }
      } else if (phase === 'back') {
        const p = cuts ? 0 : Math.max(0, 1 - t / BACK_S);
        rig.fly(p);
        if (p <= 0) {
          rig.endFlight();
          lock(false);
          if (backAfter) {
            backAfter = false;
            flyHome();
          } else if (away && !cuts) {
            // the view down to him (at his tripod now, unless the story could not)
            const [h, pt] = stopView();
            rig.beginFlight({ position: stop.toArray() as V3, target: sight(h, pt).multiplyScalar(300).add(stop).toArray() as V3, fov: stopFov() }, TURN_S);
            phase = 'turn';
            t = 0;
          } else {
            if (away) rig.setPose(stopPose());
            phase = 'free';
            t = 0;
            speed = 1;
          }
        }
      } else if (phase === 'turn') {
        const p = Math.min(1, t / TURN_S);
        rig.fly(ease(p));
        if (p >= 1) {
          rig.setPose(stopPose());
          away = false;
          phase = turnThen;
          turnThen = 'free';
          t = 0;
          if (phase === 'free') speed = 1;
        }
      } else if (phase === 'return') {
        const p = Math.min(1, t / legS);
        rig.fly(p);
        if (p >= 1) {
          if (pre) rig.setPose(pre);
          end();
        }
      }
    } else if (phase === 'free' && new Vector3(...rig.pose().eye).distanceTo(stop) > STOP_KEEP) {
      // gone from the stop by the hand: Escape is no longer a way back
      phase = 'idle';
      pre = null;
    }

    // the pointer over him or the ground at his feet (once a frame, only while it moves or the view does)
    const can = !visiting() && !rig.locked && ctx.descent === 0;
    let over = false;
    if (can && pointer) over = hitAt(pointer.x, pointer.y) !== null;
    setHot(can && (over || chipHover));
    if (hotWanted) makeWarm();
    hot += ((hotWanted ? 1 : 0) - hot) * (1 - Math.exp(-Math.min(0.1, dt) / WARM_TAU));
    if (!hotWanted && hot < 0.002) hot = 0;
    warm.value = hot;
    for (const w of warmMeshes) w.visible = hot > 0;
    if (hot > 0 && hot < 1) ctx.requestFrame();

    // the label
    const at = can && (mode !== 'hover' || hotWanted || hot > 0.05) ? labelAt() : null;
    if (at) {
      label.style.transform = `translate3d(${at[0].toFixed(1)}px, ${at[1].toFixed(1)}px, 0) translate(-50%, -100%)`;
      if (!labelShown) {
        labelShown = true;
        label.dataset.on = '';
      }
    } else if (labelShown) {
      labelShown = false;
      delete label.dataset.on;
    }
    if (hotWanted) label.dataset.hot = '';
    else delete label.dataset.hot;

    // the offer
    if (mode === 'offer') {
      const show = can && !visited && phase === 'idle' && unlockedFor > OFFER_DELAY && !labelShown;
      if (show) offer.style.bottom = `${Math.max(16, window.innerHeight - footTop() + 16)}px`;
      if (show !== offer.hasAttribute('data-on')) {
        if (show) offer.dataset.on = '';
        else delete offer.dataset.on;
      }
    }
    if (skipOn) {
      const show = !!watch && (phase === 'fly' || phase === 'watch');
      if (show) skipOffer.style.bottom = `${Math.max(16, window.innerHeight - footTop() + 16)}px`;
      if (show !== skipOffer.hasAttribute('data-on')) {
        if (show) skipOffer.dataset.on = '';
        else delete skipOffer.dataset.on;
      }
    }
  });

  // checks
  (window as unknown as { __visit?: unknown }).__visit = {
    state: () => ({ mode, phase, t, speed, pre, hot, away, label: labelShown, offer: offer.hasAttribute('data-on'), skip: skipOffer.hasAttribute('data-on'), photo: photo ? { laid: photo.laid, out: photo.out, decoded: photo.decoded, opacity: getComputedStyle(photo.img).opacity } : null, locked: rig.locked, iLocked, pose: rig.pose(), stopWhy, stopIn }),
    start,
    back: goBack,
    at: () => {
      if (phase === 'idle') {
        D = readDoor();
        frameFrom();
        him = himOf();
        screen = screenNow();
        placeStop();
      }
      return { stop: stop.toArray(), eye: D.eye.toArray(), feet: him.feet.toArray(), anchor: anchor.toArray(), stopPose: stopPose(), stopIn, stopWhy, cut: D.cut, photo: D.photo, shown: him.shown, shoulder: screen ? { screen: screen.toArray(), hold: sh?.hold } : null };
    },
    hit: (x: number, y: number) => hitAt(x, y),
    /** The warm light's share (an island with warm.light), for the checks. */
    warmLight: (v?: number) => {
      if (v !== undefined && warmShare !== undefined) uShare.value = v;
      return warmShare === undefined ? null : uShare.value;
    },
    /** The buildings' grid (TOPS) on a line from a to b: the first cell over it, or null; and `n` tests timed. */
    topsLine: (a: V3, b: V3, n = 0) => {
      const o = new Vector3(...a);
      const d = new Vector3(...b).sub(o);
      const s = d.length();
      d.divideScalar(s);
      let at: number[] | null = null;
      topsFirst(o, d, s, tops, (w) => (at = w));
      const t0 = performance.now();
      for (let i = 0; i < n; i++) topsFirst(o, d, s);
      return { at, us: n ? ((performance.now() - t0) * 1000) / n : null };
    },
    /** the grid's heights over a square about (x, z): (2r + 1)^2 cells, row by row from -z */
    topsAround: (x: number, z: number, r: number) => {
      const t = tops;
      if (!t) return null;
      const out: number[] = [];
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        const cx = Math.floor((x + i * TOPS_CELL - t.x0) / TOPS_CELL);
        const cz = Math.floor((z + j * TOPS_CELL - t.z0) / TOPS_CELL);
        out.push(cx < 0 || cz < 0 || cx >= TOPS_N || cz >= TOPS_N ? -1e9 : +t.h[cz * TOPS_N + cx].toFixed(2));
      }
      return out;
    },
    /** The buildings' grid (TOPS): made or not, its cost, and the last frame's test (µs). */
    tops: () => {
      let cells = 0;
      if (tops) for (const v of tops.h) if (v > -1e8) cells++;
      return { on: !!site.tops, done: !!tops, making: !!topsNext, buildMs: tops?.ms ?? null, tris: tops?.tris ?? 0, cells, meshes: tops?.key.split(',').filter(Boolean).length ?? 0, ...topsStats };
    },
    /** The step's path at n + 1 points (positions and views), for the checks of what it passes. */
    path: (n = 40) => {
      const f = stepPath(stopView());
      return Array.from({ length: n + 1 }, (_, i) => f(i / n));
    },
    /** The checks' stepped clock: on, the visit (and the warm light, the offer's delay) move only by step(s). */
    stepped: (on: boolean) => {
      stepped = on ? 0 : null;
    },
    step: (s: number) => {
      stepped = (stepped ?? 0) + s;
      ctx.requestFrame();
    },
  };
}
