// Jack at his camera, small, where he stood for each island's photograph (Jack, November 5, late night, section 9 of
// docs/ideation/2026-11-05-launch-day-recording-and-site-review.verbatim.md: "it would be cool if we put a little version
// of me with my tripod in each of the spots in each of the worlds. I did not have a tripod with me in the Vatican. I
// didn't have one with me in Australia. I had one with me in Hallstatt, in Abisco, in Majorca, and that's it.
// Otherwise, I guess like a little me with a camera where the other pictures are taken").
//
// THE FIGURE (November 6, his ruling on the first one, a 340-triangle crowd figure: "These are like low-res wax
// figurines ... the camera should be ... almost modeled one-to-one ... It'd be great if the tripod wasn't just like basic
// sticks. Also, my outfit needs to make sense for where I am"; and of the third, his headshot on a fitted face: "so
// unbelievably creepy ... even if we make the face kind of less realistic and we don't make it look like me ... that's
// fine"): photographer-<island>.glb, by pipeline/photographer_figure.py, a generic MakeHuman man in the clothes of
// that place and day, in one of three looks (`?figure=`: clay, the default, a crafted figurine in matte flat colours,
// nothing drawn on the face, the lids closed, the hair one sculpted mass; model, the same in one warm off-white, as an
// architect's model figure; plain, MakeHuman's own skin and cloth; the others are photographer-<island>-<style>.glb),
// in his pose for that island (`hand`, the camera at his right eye; `tripod`, bent to its viewfinder, crouched over it
// at Hallstatt's water, stood back from it under Abisko's aurora), with a morph target for each motion the file names
// (`raise`: in hand the camera lowered to look at its screen, at the tripod stood up to watch the view; `turn`, at
// the tripod, his head round to his left from there, played either way; `look`, from there down to the camera's
// screen; `shift`, the weight on the other leg). Its root's extras give his kit, his eye, and the camera's frame at
// rest and under each motion. THE KIT: photographer-kit.glb,
// by pipeline/photographer_kit.py: his Nikon D7500 and its lens, and a tripod (a ball head, a column and spider, three
// legs hinged at the spider). The camera rides the figure's camera frame (with the hands under `raise`); the tripod
// stands upright under its socket, set as a photographer sets one (fitTripod): one leg under the lens and two back,
// him between those, each at the Befree's first stop and as long as the ground under it asks; in or out from there
// only where the ground or his body forces it.
//
// WHERE (PLACES below, one entry an island): he stands where the island's descent ends, which is his camera for the
// cover photograph as each island fitted it (the door's `position`, or `eye` over the ground, and its `target`, read at
// mount after the island's build, so a door that is refitted moves him with it): the camera's lens on the door's eye,
// facing along its line of sight, his feet on the ground under him, or on the highest mesh within STAND_REACH below the
// eye that is named /lookout|deck|platform|boardwalk|steps/ or carries userData.stand (Australia's lookout, built by
// its own thread: the deck under the door's eye is where he stands; looked for again on the first frame after the
// reveal, for a part the island holds for). Jack reviews the spots on the choices page (tools/choices,
// photographer-spots) before anything with him in it is recorded (November 6: Hallstatt's "isn't right").
//
// HOW HE MOVES. On the island's clock: a slow loop of looking through the camera and lowering it to look at its screen
// (the tripod: at the viewfinder, then stood up to watch the view, looking round and down to the screen now and then),
// the weight now and then on the other leg. He never turns to the viewer (November 6: "the fact that it follows
// around the camera with this creepy smile ... I'd rather have the version of me just kind of standing there looking
// at the camera"): his camera, its screen and the view are all he looks at.
//
// THE INTRO FILMS (page/intro.ts) were recorded without him and the live island takes over at their last frame, so he
// is not drawn until the rig has been unlocked for FADE_DELAY and then fades in by a screen door over FADE_IN: under a
// film the rig is locked from the reveal to the hand-over, so the hand-over's frame matches the film's and he comes in
// after its cross-fade (XFADE_MS 500). With no film (?intro=0, the checks) he fades in the same way after the reveal.
// Enter before he is in: the descent's lock holds his fade (one under way finishes; one not begun waits while he is
// in view), and the door finishes it, so on the way back he comes in with the door's fade as the eye leaves him and
// is never seen to fade in at his tripod.
// THE DOOR: his camera is where the descent's eye ends, so during a descent he drops out by the same screen door as
// the eye comes within DOOR_FAR of his eye (gone inside DOOR_NEAR), his shadow with him, so the cut's last frame is the
// photograph's; he comes back as the flight back leaves.
//
// AN ISLAND'S HAND (Photographer.drive, November 6; only Abisko's sled uses it, abisko/jack-sled.ts): an island may hold
// him out (`shown`, multiplied into his fade), move his body and his kit apart (`parts`, two groups in the root at
// identity as placed), fold the tripod (`fold`: each leg back along the column, its sections in, the column down; the
// camera's height over the feet, placed and folded, is `tripod`), set his motions in place of the loop,
// dim the photograph on the screen, and keep his shadow under his feet. A motion of his body's vertices (Abisko's walk)
// is handed over before he is made, as `world.userData.photographerBody`, a function of the morphed position.
//
// COST. The figure and the kit, one MeshStandardNodeMaterial each of theirs (made at the reveal with the island's:
// drawn at once, masked to nothing until he fades in, so the hand-over makes no pipeline), and one draw of two
// triangles for his shadow (a contact shadow and a short cast one away from the sun, as soft ellipses multiplied into
// the ground, the gulls' way): no shadow map. A few uniforms and morph weights a frame. Stands down at the floor.
// ?photographer=off (or ?touches=off) leaves him out; ?photographer=now skips the fade-in (captures on a held clock).
// Never in a recorded film until Jack has reviewed the spots (November 6: "I should review the locations of everything
// in the islands before we make any recordings of anything, if they're going to be visible in any recordings"): the
// recorders (tools/ship/flight-capture.mjs, fallback-capture.mjs, wyfilm-capture.mjs) load the live engine (live=1) or
// max detail, and he is left out of both unless asked for (?photographer=on or now).
import {
  AddEquation, Box3, BufferAttribute, BufferGeometry, CanvasTexture, CustomBlending, Frustum, Group, Matrix4, Mesh, MeshBasicNodeMaterial,
  MeshStandardNodeMaterial, OneFactor, OneMinusSrcAlphaFactor, Quaternion, Raycaster, Sphere, SrcColorFactor, SRGBColorSpace,
  Vector3, ZeroFactor,
  type Material, type MeshStandardMaterial, type Object3D,
} from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  diffuseColor, exp, float, interleavedGradientNoise, luminance, mix, normalWorld, output, positionLocal, pow,
  screenCoordinate, smoothstep, texture, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { maxDetail } from '../detail';
import { floorShedOn } from '../governor';
import type { IslandContext } from '../types';
import { standDownAtFloor } from './visit-story';
import { touchOn } from './switch';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type V3 = [number, number, number];

/** his looks (pipeline/photographer_figure.py STYLES), the default first: ?figure=<style> picks another */
export const FIGURE_STYLES = ['clay', 'model', 'plain'] as const;
export type FigureStyle = (typeof FIGURE_STYLES)[number];
export const figureStyle = (q: URLSearchParams): FigureStyle => {
  const f = q.get('figure') as FigureStyle | null;
  return f && FIGURE_STYLES.includes(f) ? f : FIGURE_STYLES[0];
};
export const figureUrl = (id: string, style: FigureStyle = FIGURE_STYLES[0]): string =>
  `/_islands/touches/photographer-${id}${style === FIGURE_STYLES[0] ? '' : `-${style}`}.glb`;
export const KIT_URL = '/_islands/touches/photographer-kit.glb';
/** the camera with the 18-300 in place of the 30 mm (its `camera` node alone) */
export const KIT_18_300_URL = '/_islands/touches/photographer-kit-18-300.glb';

export interface Place {
  /** his tripod (Hallstatt, Abisko, Mallorca: Jack, November 5) or the camera in his hands; the figure's file says
   *  the same (its pose is made for it) */
  kit: 'tripod' | 'hand';
  /** the lens on his D7500 for that photograph, from its EXIF (content/photography/content.json: photographer-kit.glb's
   *  `camera`, the Sigma 30mm F1.4 Art, or photographer-kit-18-300.glb's, the Nikkor 18-300mm f/3.5-5.6G; Abisko's cover
   *  has no lens in its EXIF and Wyoming's was taken on the phone: the D7500 had the 18-300 on both days) */
  lens: '30mm' | '18-300';
  /** metres to move him off the door's eye, along its line of sight (+ forward) and to its right (+), where the eye
   *  itself would put him in a wall or the water */
  nudge?: [number, number];
  /** his feet, world x and z, where the evidence puts him rather than under the door's eye (the spots review,
   *  November 6: pipeline/photographer_spots.json); his camera is then where his pose puts it, facing `heading` */
  feet?: [number, number];
  /** his heading, degrees about y as `at.heading` reads (0 along +z, 90 along +x), where it is not the door's line
   *  of sight */
  heading?: number;
  /** where his feet go: 'ground' (the default: a stand mesh under the eye, else the ground), or a world y */
  stand?: 'ground' | number;
  /** metres his lens is ahead of his feet along his heading, where his pose is not the kit's usual (LENS_AHEAD):
   *  Hallstatt's, bent down from the landing to the camera low over the water */
  ahead?: number;
  /** the saturation his lit colour keeps (default 1): where the island's light on a plain material is the drawn sky
   *  alone and far bluer than its own materials take it (Hallstatt's shore before the sun is on it) */
  grade?: number;
}

/** One entry an island, each spot picked from evidence on November 6 (the spots review: the evidence in full is
 *  pipeline/photographer_spots.json and the Spots section of the photographer-figure log; Jack's answers come back
 *  from the choices page, tools/choices photographer-spots). lensAboveFeet there is what each figure is posed to.
 *  His clothes are the figure file's (pipeline/photographer_figure.py OUTFITS). */
export const PLACES: Record<string, Place> = {
  // Mallorca, 6 April 2025, the hill above the lighthouse at dusk (mallorca-20250406-013, 15 s at f/4.5, 30 mm): under
  // the door's last pose (descent-path.ts end(), fitted to the photograph), on the open rock of the hilltop, facing the
  // lighthouse; nothing grows at his feet. The lens 1.33 m over the ground under it and 1.05 m over his feet, which are
  // upslope behind it: a travel tripod part extended, him stooped to it.
  'sand-to-sea': { kit: 'tripod', lens: '30mm' },
  // Abisko, March 2025, the aurora over the lone tree (abisko-20250324-012, no EXIF): under the door's eye (def.ts
  // PHOTO.eye), on the open snow of the shore, looking up 19 degrees into the curtains; footprints lead to him. The lens
  // 1.68 m over the snow, a tripod at standing height. (Not the phone, November 7: the archive original, IMG_1384, is
  // 6048 x 4024, a 24 MP full-frame size, and its stars, matched to a catalogue (102 of the 150 brightest, 0.59 px),
  // give a 14 mm lens, 102.5 degrees across, where October's door assumed 87: abisko/tree-trace.ts THE LENS, the
  // default since November 7, ?pine=model the old one; the door's eye, and so his lens, the same under either.
  // Neither is his D7500 with the 18-300 (5568 x 3712, 18 mm = 27 mm full-frame at its widest); asked of him.)
  abisko: { kit: 'tripod', lens: '18-300' },
  // Hallstatt, 28 April 2025, the stack photograph (hallstatt-apr-20250428-001, 07:03, 30 mm): his setup photograph
  // IMG_1917 (06:41) shows the tripod standing in clear shallow water, a concrete edge under him and a railing post at
  // his right, at the water's edge below Gosaumühlstraße beside a boathouse, the place of the door (descent.ts
  // TRIPOD; the phone's GPS lies 44 m off it inside its own 49 m error). Jack, November 6: "the legs were submerged in
  // the water, and ... the bottom of the camera was about level with the water. And I was leaning down", and his
  // photograph agrees: its waterline (the town's foot on its reflection, 12 columns) rules out the old 2.22 m eye and
  // the door's refit puts the lens 0.20 m over the lake (the wis-spots notes). He stands on the stone landing at the
  // foot of the steps down the bank (high-places/water-stair.ts, the town's; jack-landing.ts hands his feet on it to
  // spotOf), 0.8 m behind the lens and 0.10 m over it, bent down to the camera's flipped-out screen; the tripod's legs
  // stand in the lake.
  'high-places': { kit: 'tripod', lens: '30mm', ahead: 0.8 },
  // Australia, 17 March 2026, the Twelve Apostles from the lookout (australia-20260317-003): under the door's eye
  // (arrival.ts VANTAGE, solved from the four stacks), on the lookout's deck (lookout.ts, userData.stand) at its
  // seaward rail, where Jack marked it (November 5, "there's a little guard railing"). Camera in hand on the solved eye,
  // 1.218 m over the deck under his feet, framed on its screen before his chest (the figure's SCREEN_HOLD).
  australia: { kit: 'hand', lens: '30mm' },
  // The Vatican, 13 April 2025, "The façade before Mass" (rome-first-20250413-001, 09:12, Palm Sunday): under the
  // door's eye (pipeline/holy_cities_vantage step 8, November 29), in the south sector, standing on the paving among the
  // seated crowd, the camera held up in both hands before his forehead, the lens 1.77 m over his feet and looking 13 degrees
  // up, his eyes on its screen (Jack, November 7: "I didn't drag a chair out into the middle of the aisle ... I probably
  // walked into the crowd and raised my camera over my head", of a lens then solved at 2.6 m; the front stands on plinths
  // the model left out, and with them his lens is 1.79 +-0.12 m over the paving).
  // ?chair=on: on one of the sectors' chairs as November 6 had it (holy-cities/jack-chair.ts, its seat 0.455 m up).
  'holy-cities': { kit: 'hand', lens: '18-300' },
  // Wyoming, 8 August 2025, the river's bend from the bluff (wyoming-20250808-001, on the phone, heading 267.5 by its
  // compass): the cover's camera (bend.json pose, refined from the phone's fix on the Tetons and the first tree row),
  // feet on the bluff's top in the sage, looking west across the bend to the range; the sage keeps 0.6 m clear of his
  // feet (wyoming/sage/place.ts clear, from this spot). The lens 1.50 m over the ground, the phone at his chin.
  wyoming: { kit: 'hand', lens: '18-300', feet: [-51.995, 150.31], heading: -179.125 },
};

/** Whether he is on this island for this address: a place, the touch on, and left out of the recorders (live=1, max
 *  detail) unless asked for. The islands' own pieces for him (Hallstatt's landing, the Vatican's chair under ?chair=on,
 *  Wyoming's clearing in the sage) ask this, so ?photographer=off leaves each island exactly as it was. */
export function photographerOn(q: URLSearchParams, id: string): boolean {
  if (!PLACES[id] || !touchOn(q, 'photographer')) return false;
  const asked = q.get('photographer');
  return !((q.get('live') === '1' || maxDetail(q)) && asked !== 'on' && asked !== 'now');
}

/** how far ahead of his feet his lens is, metres, along his heading, as his pose has it (the figures of November 6:
 *  0.44 to 0.52 bent to a tripod, 0.25 to 0.31 with the camera at his eye); for a spot read off the door's eye */
const LENS_AHEAD = { tripod: 0.47, hand: 0.28 } as const;
/** where each island's figure puts his lens (the figure files' extras.lensFromFeet: metres ahead of his feet along
 *  his heading, and to his left; the same in every style), so that the lens sits on the door's eye: Abisko's stood back
 *  from his tripod (November 6: "I'm standing way too close to my camera ... I'm inside of it"), Hallstatt's crouched
 *  over a camera at the water, Mallorca's stood over his low camera on the ledge; in hand the camera at his right eye,
 *  a few centimetres to the right of his middle (the lead, November 6: the old LENS_AHEAD put the door's eye in his
 *  face on Wyoming and in his chest on Australia). build() warns where a file says otherwise. */
const LENS_FROM_FEET: Record<string, [number, number]> = {
  abisko: [0.856, 0.4], 'high-places': [0.806, 0], 'sand-to-sea': [0.606, 0],
  // (in hand, framing on the screen before his chest where the door's eye is well under his own: Australia's 1.32 m
  // over the deck, Jack's answer of November 6, and Wyoming's 1.50; the Vatican's held up before his forehead)
  australia: [0.375, -0.02], 'holy-cities': [0.439, -0.035], wyoming: [0.431, -0.02],
};
/** where PLACES gives his feet, how far the lens may land off the door's eye (in plan) and still be taken onto it: the
 *  spots work's feet were set for the figure of their day (Wyoming's, 0.2 m before his bent stance's lens); farther
 *  off, they put him off the door on purpose */
const FEET_TO_EYE = 0.3;

/** his spot as an island's build gives it (setSpot), which wins over PLACES and the door */
const GIVEN = new Map<string, { x: number; z: number; yaw: number }>();

/** An island's build hands in where he stands (world x, z, and his heading, radians about y: his front is +z turned
 *  by it), where it builds the ground under him itself (Hallstatt: the landing at the foot of the water stair);
 *  null takes it back. Read by spotOf, so the touch and the island's own pieces for him agree. */
export function setSpot(id: string, spot: { x: number; z: number; yaw: number } | null): void {
  if (spot) GIVEN.set(id, spot);
  else GIVEN.delete(id);
}

/** An island's ground as it is drawn, where the engine's heightfield is coarser than that (Hallstatt: the cut's 2 m
 *  file, while the town's 1 m inlay, and the lake bed's hollow round his tripod, are drawn over it), for his feet,
 *  his tripod's legs and his shadow; unset, ctx.heightAt (high-places/jack-landing.ts sets it) */
const GROUND = new Map<string, (x: number, z: number) => number>();
export function setGround(id: string, ground: ((x: number, z: number) => number) | null): void {
  if (ground) GROUND.set(id, ground);
  else GROUND.delete(id);
}

/**
 * Where he stands on an island: his feet's x and z and his heading (radians about y; his front is +z turned by it),
 * from PLACES and the island's door alone (no build, no figure), so an island can clear the ground for him before he
 * exists and the two cannot drift. An island's own spot (setSpot) first; `feet` where PLACES gives them; else under
 * the door's eye less his lens's reach ahead of him (`ahead`, else his kit's), and the nudge.
 */
export function spotOf(id: string, door: { position: [number, number, number]; target: [number, number, number] }): { x: number; z: number; yaw: number } | null {
  const place = PLACES[id];
  if (!place) return null;
  const given = GIVEN.get(id);
  if (given) return { ...given };
  let yaw: number;
  if (place.heading !== undefined) yaw = (place.heading * Math.PI) / 180;
  else yaw = Math.atan2(door.target[0] - door.position[0], door.target[2] - door.position[2]);
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  // (the lens ahead of his feet: PLACES' `ahead` where the spots work gives it, else his figure's pose's; and to his
  // left where his pose stands him beside it: his left is (fz, -fx))
  const [back0, left] = LENS_FROM_FEET[id] ?? [LENS_AHEAD[place.kit], 0];
  const back = place.ahead ?? back0;
  if (place.feet) {
    // (PLACES' feet, moved by what puts his lens on the door's eye where that is within FEET_TO_EYE of them)
    const lx = place.feet[0] + fx * back + fz * left, lz = place.feet[1] + fz * back - fx * left;
    const ex = door.position[0] - lx, ez = door.position[2] - lz;
    return Math.hypot(ex, ez) < FEET_TO_EYE ? { x: place.feet[0] + ex, z: place.feet[1] + ez, yaw } : { x: place.feet[0], z: place.feet[1], yaw };
  }
  const [ahead, right] = place.nudge ?? [0, 0];
  return {
    x: door.position[0] - fx * back + fx * ahead - fz * right - fz * left,
    z: door.position[2] - fz * back + fz * ahead + fx * right + fx * left,
    yaw,
  };
}

/** metres below the door's eye a stand mesh may be (a deck, steps) */
const STAND_REACH = 2.4;
const STAND_NAME = /lookout|deck|platform|boardwalk|steps/i;
/** the fade-in after the rig is unlocked (the intro's hand-over, or the reveal), s */
const FADE_DELAY = 0.7;
const FADE_IN = 1.4;
/** the door: metres from his eye at which he starts to drop out, and is gone */
const DOOR_FAR = 7;
const DOOR_NEAR = 2;
/** the loop's length on the island's clock, s, and where in it he lowers the camera and brings it back. In hand: at
 *  his eye, then lowered to look at its screen (both at the camera). At Abisko's tripod (`tripod`), stood back from
 *  it as his stance has it, he is mostly up watching the aurora: the shutter open while he looks at the sky, he
 *  looks to the camera to frame and check (from 15.2 s round to 1.5 s); stood up, he looks down to the camera's
 *  screen once (`look`), and round at the view either side of it. Where the tripod stands low (`low`: Mallorca,
 *  Hallstatt), he is at his camera (November 6, his review: "I was leaning down to take the picture"; the proxy's,
 *  the loop had him stood up 21 s of 30 on Mallorca and 25 of 40 on Hallstatt): bent to it, or stood over it
 *  watching its screen, as his stance has it, and stands up to look out at the view only for a glance (raise over
 *  half for about 4 s of 24), his head round one way, then the other way the next time. */
const LOOP = {
  hand: { s: 15, down: [7, 8.1], up: [11.2, 12.3], look: null, glance: false },
  tripod: { s: 18, down: [1.5, 3.1], up: [13.6, 15.2], look: [6.3, 7.2, 9.6, 10.5], glance: false },
  low: { s: 24, down: [15.4, 16.8], up: [19.6, 21.0], look: null, glance: true },
} as const;
/** the islands whose tripod stands low, where he is at his camera but for a glance (LOOP.low) */
const LOW_TRIPOD = new Set(['sand-to-sea', 'high-places']);
/** a tripod leg's angle from the vertical, rad: the Befree Advanced's first stop (its selector's three are 22, 54 and
 *  89 degrees, Manfrotto's specification), where a photographer sets each leg and finds its length by its sections;
 *  and how far in or out a leg may go from there where the ground or his body is in the way (a slope its sections
 *  cannot take up, a ledge's edge, his legs), the nearer the stop the better (November 6: at the first angle that
 *  reached the ground, a long leg on level ground stood splayed to about 46 degrees, past the ledge's lip) */
const LEG_STOP = (22 * Math.PI) / 180;
const LEG_MIN = 0.1, LEG_MAX = 1.48;
/** metres a leg's axis keeps from his body in every motion of his (the figure's vertices under its morphs) */
const LEG_CLEAR = 0.08;
/** the motions of his loop at the camera (bodyPoints: every combination) */
const LOOP_MOTIONS = ['raise', 'turn', 'look', 'shift'];
/** a story's poses at the open tripod (Abisko: framing at it, bent over it as its legs run out or in; bodyPoints:
 *  each alone) */
const AT_TRIPOD = ['frame', 'stoop'];
/** how far the legs may be turned about the column from one leg under the lens (rad, either way), the step, and the
 *  cost of a turn against a leg's angle off its stop (per radian of each) */
const SPIN_MAX = Math.PI / 3, SPIN_STEP = (5 * Math.PI) / 180, SPIN_COST = 0.3;
/** the camera's lens, in its frame (metres), where the door's eye goes, when the kit's file does not say */
const LENS_AT: V3 = [0, -0.0362, 0.12];
/** the photograph on his camera's screen: each island's cover (the room's, as the door lands on it); touches/visit.ts lays it over the window where the door names none of its own */
export const COVER: Record<string, string> = {
  'sand-to-sea': 'mallorca-20250406-013',
  abisko: 'abisko-20250324-012',
  'high-places': 'hallstatt-apr-20250428-001',
  australia: 'australia-20260317-003',
  'holy-cities': 'rome-first-20250413-001',
  wyoming: 'wyoming-20250808-001',
};
/** the screen's light (live view's, from inside: emissive, linear), and its tilt out from the body, rad, where he
 *  framed on it (Hallstatt: his setup photograph IMG_1917 shows it tilted up toward him over the low tripod) */
const SCREEN_GLOW = 0.55;
const SCREEN_TILT: Record<string, number> = { 'high-places': 1.1, abisko: 0.45, 'sand-to-sea': 0.9, australia: 1.0, wyoming: 1.0 };
/** islands whose drawn sky lights a plain material far bluer than the island lights its own (Hallstatt's dawn dome:
 *  November 6, "my skin on the Hallstatt island is completely blue"): there he takes the island's own sky light
 *  instead of the dome's (the colour it hands the engine's fill every frame, which its materials read as their sky:
 *  high-places/def.ts give()), from above and, darker, from below, and none of the drawn dome's */
const OWN_SKY = new Set(['high-places']);

/** a camera frame: origin and unit axes (x his left, y up, z along the lens) in the figure's frame */
export interface Frame { origin: V3; x: V3; y: V3; z: V3 }
interface FigureExtras { kit: 'hand' | 'tripod'; eye: V3; camera: Record<string, Frame>; motions?: string[] }
interface KitExtras {
  lensFront?: V3; lensAxisY?: number; lenses?: Record<string, { lensFront?: V3 }>;
  tripod?: { sectionSlide?: [number, number][]; columnTravel?: number };
}

const buffers = new Map<string, Promise<ArrayBuffer>>();
/** A file's bytes, fetched once a page; each island parses its own copy (its meshes are freed with it). */
function bytes(url: string): Promise<ArrayBuffer> {
  let p = buffers.get(url);
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return r.arrayBuffer();
    });
    p.catch(() => buffers.delete(url));
    buffers.set(url, p);
  }
  return p;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
/** a camera frame as a matrix (its columns the axes, its translation the origin) */
const frameMatrix = (f: Frame, m = new Matrix4()): Matrix4 => m.set(
  f.x[0], f.y[0], f.z[0], f.origin[0],
  f.x[1], f.y[1], f.z[1], f.origin[1],
  f.x[2], f.y[2], f.z[2], f.origin[2],
  0, 0, 0, 1,
);
const onFrame = (f: Frame, l: V3): V3 => add(add(add(f.origin, mul(f.x, l[0])), mul(f.y, l[1])), mul(f.z, l[2]));

/** The light from all round, where an island hands it over (`world.userData.aroundLight`, a colour node: Abisko's
 *  open snow this frame): the dome's share and its fall-off as abisko/figures.ts takes them (DOME, DOME_POW), and
 *  `self` for the sky and snow his own body hides from him (the musher's baked ao; his figure has none). */
const AROUND = { dome: 1.6, domePow: 0.5, self: 0.7 };

/** A glTF material as a node material of the same look, with his fade's screen door and the place's grade; lit by the
 *  island's light from all round where it hands one over (`around`), or by its own sky in place of the dome's
 *  (`sky`: uniforms of the island's sky colour above and below); `body`, an island's own motion of him. */
function asNode(m: Material, mask: N, grade: number, around: N | null, body: ((p: N) => N) | null = null, sky: { above: N; below: N } | null = null): MeshStandardNodeMaterial {
  const s = m as MeshStandardMaterial;
  const n = new MeshStandardNodeMaterial();
  n.name = `photographer ${s.name ?? ''}`.trim();
  n.color.copy(s.color);
  n.map = s.map ?? null;
  n.normalMap = s.normalMap ?? null;
  if (s.normalScale) n.normalScale.copy(s.normalScale);
  n.roughness = s.roughness ?? 0.85;
  n.roughnessMap = s.roughnessMap ?? null;
  n.metalness = s.metalness ?? 0;
  n.metalnessMap = s.metalnessMap ?? null;
  n.emissive.copy(s.emissive);
  n.emissiveMap = s.emissiveMap ?? null;
  n.aoMap = s.aoMap ?? null;
  n.vertexColors = s.vertexColors;
  n.side = s.side;
  n.maskNode = mask;
  if (s.alphaTest > 0 || s.transparent) {
    // his hair's cards (the file's alphaMode MASK): alpha to coverage about the file's cutoff, the strands' edges a
    // pixel-wide ramp (three: smoothstep(cutoff, cutoff + fwidth)); where the frame has one sample a pixel it cuts at
    // the cutoff itself (renderer.ts, COVERAGE). The colour replaces what is under it and the alpha is laid over what
    // is there (high-places/light.ts coverOver): the engine's canvas is see-through, and a rim's partial alpha shows
    // the page through it.
    n.alphaTest = s.alphaTest > 0 ? s.alphaTest : 0.4;
    n.alphaToCoverage = true;
    n.transparent = false;
    n.blending = CustomBlending;
    n.blendEquation = n.blendEquationAlpha = AddEquation;
    n.blendSrc = OneFactor;
    n.blendDst = ZeroFactor;
    n.blendSrcAlpha = OneFactor;
    n.blendDstAlpha = OneMinusSrcAlphaFactor;
  }
  if (around) {
    // the light from all round that the island gives its own people (abisko/figures.ts: the sky's dome on what is
    // turned up, the snow on what is turned down and sideways), less what his body keeps off himself
    const up = (normalWorld as N).y;
    const dome = pow(up.mul(0.5).add(0.5), AROUND.domePow).mul(AROUND.dome);
    const ground = float(0.5).sub(up.mul(0.5));
    n.emissiveNode = (diffuseColor as N).rgb.mul(around).mul(dome.add(ground)).mul(AROUND.self);
  }
  if (sky) {
    // (the drawn dome's light left out: no environment for this material; the island's sky in its place, from above
    // on what is turned up, from below on what is turned down, as its own surfaces take it under no dome)
    (n as unknown as { setupEnvironment: () => null }).setupEnvironment = () => null;
    const up = (normalWorld as N).y.mul(0.5).add(0.5);
    n.emissiveNode = (diffuseColor as N).rgb.mul(mix(sky.below, sky.above, up));
  }
  // an island's own motion of his body (Abisko's walk: world.userData.photographerBody), on the morphed position
  if (body) n.positionNode = body(positionLocal as N);
  if (grade !== 1) n.outputNode = vec4(mix(vec3(luminance((output as N).rgb)), (output as N).rgb, grade), (output as N).a);
  return n;
}

/** His photograph on the camera's screen (the kit's `screen`: the glass, its UVs 0-1 over the 4:3 display, its
 *  origin the hinge at its top edge): drawn 3:2 between black bars as the D7500 shows a frame, into a canvas the
 *  material is made with, so the photograph arriving later needs no new pipeline; lit from inside. */
function showCover(camera: Object3D, island: string, level: N): void {
  const screen = camera.getObjectByName('screen') as Mesh | undefined;
  const id = COVER[island];
  if (!screen?.isMesh || !id || Array.isArray(screen.material)) return;
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 480;
  const g = canvas.getContext('2d');
  if (!g) return;
  g.fillStyle = '#000';
  g.fillRect(0, 0, canvas.width, canvas.height);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  // (the glass's v runs up its face, and the canvas is uploaded top row first: unflipped it shows upright)
  tex.flipY = false;
  const n = screen.material as MeshStandardNodeMaterial;
  n.color.setRGB(0, 0, 0);
  n.map = null;
  n.roughness = 0.12;
  n.metalness = 0;
  n.emissiveNode = texture(tex).rgb.mul(SCREEN_GLOW).mul(level);
  screen.rotation.x += SCREEN_TILT[island] ?? 0;
  const img = new Image();
  img.decoding = 'async';
  img.src = `/photos/${id}/480.webp`;
  img.decode().then(
    () => {
      const h = Math.min(canvas.height, (canvas.width * img.naturalHeight) / img.naturalWidth);
      g.drawImage(img, 0, (canvas.height - h) / 2, canvas.width, h);
      tex.needsUpdate = true;
    },
    () => undefined,
  );
}

export interface Photographer {
  readonly root: Group;
  readonly triangles: number;
  /** where he stands (feet, world), the door's eye and where his lens is (at rest); for the checks */
  readonly at: { feet: V3; eye: V3; lens: V3; heading: number; on: string };
  /** 0..1 how much of him is drawn this frame */
  readonly shown: number;
  /** his look (?figure=) */
  readonly style: FigureStyle;
  /** for the checks: his motions held there (as ?jackpose=<raise>,<turn>,<shift>[,<look>]), or null for the loop */
  hold: number[] | null;
  /** An island's own hand on him, read every frame (Abisko's sled, abisko/jack-sled.ts); null, he stands at his camera
   *  as above. */
  drive: PhotographerDrive | null;
  /** the camera's origin over the tripod's lowest foot, metres: as it stands placed, and folded (for the drive's kit) */
  readonly tripod: { placed: number; folded: number };
  /** his file's motions and the camera's frame in each (his frame: feet at the origin, +z ahead): at the tripod all
   *  the camera as placed, but for the poses that carry it or bend to it (Abisko's story: the drive sets the kit by
   *  them, so it is in his hands) */
  readonly figure: { motions: string[]; camera: Record<string, Frame>; ride?: { D: number; hips: number[] } };
  /** the ground he and his kit stand on where no stand is (setGround's, else ctx.heightAt): for the checks */
  readonly groundAt: (x: number, z: number) => number;
  /** his body and his kit as the drive moves them (each a Group in the root, at identity where he stands as placed) */
  readonly parts: { body: Group; kit: Group };
  /** true while the visit holds the eye over his shoulder (touches/visit.ts): he eases to his camera (the loop's
   *  motions to rest) and stays there; let go, the loop takes him on from the start of its stretch at the camera */
  settle: boolean;
  /** the middle of his camera's screen, world, with his motions at rest (where the visit's shoulder stop looks) */
  readonly screenAt: () => Vector3 | null;
}

/** What an island may drive of him (Photographer.drive): every field is read each frame. */
export interface PhotographerDrive {
  /** 0..1, multiplied into his fade (the intro's latch and the door still apply on top): 0, nothing of him or his kit */
  shown: number;
  /** his body's transform in the root's frame (the root at his feet as placed, facing his heading); null: as placed */
  body: Matrix4 | null;
  /** the kit's (the camera with the tripod under it) in the root's frame; null: as placed */
  kit: Matrix4 | null;
  /** 0 the tripod stands as placed .. 1 folded: the legs in along the column, their sections in, the column down */
  fold: number;
  /** his motions in place of the loop: (raise, turn, shift[, look]), or a weight for each motion the file names
   *  (Abisko's story: sit, perch, rise, carry, walk0..3, stoop, frame, besides those; any left out 0); null: the loop's */
  pose: [number, number, number] | [number, number, number, number] | Record<string, number> | null;
  /** 0..1, the photograph on the camera's screen (0 dark) */
  screen: number;
  /** his feet in the world, for his shadow; null: where he was placed */
  feet: [number, number, number] | null;
  /** true while he is not at his camera (riding, walking, setting up, packing): a label over his spot or a visit to
   *  his view should wait for him (abisko/jack-sled.ts); the door's jump puts him there under a descent */
  away?: boolean;
}

/**
 * Jack on this island, if it has a place and a door; resolves once he is in the scene (masked out until his fade-in).
 * Called by the engine after the island's build (ctx.hold keeps the reveal for it, so he is compiled with the rest).
 */
export function addPhotographer(ctx: IslandContext): Promise<Photographer | null> | null {
  const place = PLACES[ctx.def.id];
  const door = ctx.def.descent;
  if (!place || !door || !photographerOn(ctx.query, ctx.def.id)) return null;
  const loader = new GLTFLoader();
  const parse = (url: string) => bytes(url).then((b) => loader.parseAsync(b, '/_islands/touches/'));
  return Promise.all([parse(figureUrl(ctx.def.id, figureStyle(ctx.query))), parse(KIT_URL), place.lens === '18-300' ? parse(KIT_18_300_URL) : null])
    .then(([fig, kit, zoom]) => build(ctx, place, fig.scene, kit.scene, zoom?.scene ?? null))
    .catch((e) => {
      console.warn(`island ${ctx.def.id}: no photographer`, e);
      return null;
    });
}

function build(ctx: IslandContext, place: Place, figScene: Group, kitScene: Group, zoomScene: Group | null): Photographer {
  const door = ctx.def.descent!;
  const q = ctx.query;
  const extras = (figScene.userData?.camera ? figScene.userData : figScene.children.find((c) => c.userData?.camera)?.userData) as FigureExtras;
  const kitX = (kitScene.userData ?? {}) as KitExtras;
  const tripod = place.kit === 'tripod';

  // ---- the materials: the island's light, his fade's screen door
  const uFade = uniform(0);
  // (an island's own clip of him, where he can ride off its stage: Abisko's sled, world.userData.photographerMask)
  const clip = (ctx.world.userData.photographerMask as N | undefined) ?? null;
  const fadeMask = (interleavedGradientNoise(screenCoordinate) as N).lessThan(uFade);
  const mask = clip ? fadeMask.and(clip) : fadeMask;
  // (where he takes the island's own sky, its colour needs no grade: PLACES' grade is for the dome's light)
  const ownSky = OWN_SKY.has(ctx.def.id) && q.get('jacksky') !== 'dome';
  const grade = q.has('jackgrade') ? Number(q.get('jackgrade')) : ownSky ? 1 : place.grade ?? 1;
  // (for the checks: ?jackpose=<raise>,<turn>,<shift>[,<look>] holds his motions there, the loop aside; or
  // ?jackpose=<motion>:<weight>,... any of the file's motions)
  const jp = q.get('jackpose') ?? '';
  const posed = jp.split(',').map(Number);
  const named = jp.includes(':') ? Object.fromEntries(jp.split(',').map((kv) => kv.split(':')).map(([k, v]) => [k, Number(v)])) as Record<string, number> : null;
  const pose = named ?? ((posed.length === 3 || posed.length === 4) && posed.every(Number.isFinite) ? posed : null);
  const around = (ctx.world.userData.aroundLight as N | undefined) ?? null;
  const skyAbove = uniform(new Vector3()), skyBelow = uniform(new Vector3());
  const readSky = (): void => {
    const f = ctx.fill;
    (skyAbove.value as Vector3).set(f.color.r, f.color.g, f.color.b);
    (skyBelow.value as Vector3).set(f.groundColor.r, f.groundColor.g, f.groundColor.b);
  };
  readSky();
  const sky = ownSky ? { above: skyAbove as N, below: skyBelow as N } : null;
  const made = new Map<Material, MeshStandardNodeMaterial>();
  const geos: BufferGeometry[] = [];
  let triangles = 0;
  const morphs: Mesh[] = [];
  // (an island's motion for his body alone, never the kit's: Abisko's walk)
  const bodyMotion = (ctx.world.userData.photographerBody as ((p: N) => N) | undefined) ?? null;
  const dress = (o: Object3D, body: ((p: N) => N) | null = null): void => o.traverse((c) => {
    const m = c as Mesh;
    if (!m.isMesh) return;
    const list = (Array.isArray(m.material) ? m.material : [m.material]).map((x) => {
      let n = made.get(x);
      if (!n) made.set(x, (n = asNode(x, mask, grade, around, body, sky)));
      return n;
    });
    m.material = Array.isArray(m.material) ? list : list[0];
    m.castShadow = false;
    m.receiveShadow = true;
    geos.push(m.geometry);
    triangles += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3;
    if (m.morphTargetDictionary && Object.keys(m.morphTargetDictionary).length) morphs.push(m);
  });
  dress(figScene, bodyMotion);

  // ---- the kit: the camera in its frame; the tripod's parts as they stand under it, upright
  kitScene.updateMatrixWorld(true);
  // (the 18-300's camera from its own file, its frame the same; the kit's is then left out)
  zoomScene?.updateMatrixWorld(true);
  const camera = zoomScene?.getObjectByName('camera') ?? kitScene.getObjectByName('camera') ?? new Group();
  const kitCamera = kitScene.getObjectByName('camera') ?? camera;
  const parts = ['tripod-head', 'tripod-column', 'tripod-leg-0', 'tripod-leg-1', 'tripod-leg-2'].map((n) => kitScene.getObjectByName(n) ?? null);
  const head = parts[0];
  const camInv = new Matrix4().copy(kitCamera.matrixWorld).invert();
  // the head's place in the camera frame (the socket), and each part's transform relative to the head
  const socketL = new Vector3().setFromMatrixPosition(head ? new Matrix4().multiplyMatrices(camInv, head.matrixWorld) : new Matrix4()).toArray() as V3;
  const headInv = head ? new Matrix4().copy(head.matrixWorld).invert() : new Matrix4();
  const rel = parts.map((p) => (p ? new Matrix4().multiplyMatrices(headInv, p.matrixWorld) : null));
  const cameraHolder = new Group();
  cameraHolder.name = 'photographer camera';
  camera.removeFromParent();
  camera.position.set(0, 0, 0);
  camera.quaternion.identity();
  camera.scale.set(1, 1, 1);
  cameraHolder.add(camera);
  dress(cameraHolder);
  const uScreen = uniform(1);
  showCover(camera, ctx.def.id, uScreen);
  // his strap hangs in its loop under the camera on the tripod; in his hands it would go round his neck, which the
  // figure does not carry, so there it is left off
  const strap = camera.getObjectByName('strap');
  if (strap) strap.visible = tripod;
  const stand = new Group();
  stand.name = 'photographer tripod';
  // (the column and the legs in a group of their own, turned about the column's axis under the head: the leg fit
  // turns the legs round under the camera, as the head pans on them)
  const spin = new Group();
  spin.name = 'photographer tripod legs';
  stand.add(spin);
  parts.forEach((p, i) => {
    if (!p) return;
    p.removeFromParent();
    rel[i]!.decompose(p.position, p.quaternion, p.scale);
    (i === 0 ? stand : spin).add(p);
  });
  if (tripod) dress(stand);

  const camRest = extras.camera.rest;
  const lff = (extras as { lensFromFeet?: [number, number] }).lensFromFeet;
  const table = LENS_FROM_FEET[ctx.def.id];
  if (lff && table && Math.hypot(lff[0] - table[0], lff[1] - table[1]) > 0.01) {
    console.warn(`island ${ctx.def.id}: the figure's lens is ${lff} from his feet, LENS_FROM_FEET says ${table}: his lens is off the door's eye`);
  }
  const front = Object.entries(kitX.lenses ?? {}).find(([k]) => k.includes(place.lens === '18-300' ? '18-300' : '30mm'))?.[1]?.lensFront ?? kitX.lensFront;
  const lens: V3 = front ? [front[0], kitX.lensAxisY ?? front[1], front[2] - 0.03] : LENS_AT;

  // ---- the door's eye and his spot (read now: an island sets its door in its build): spotOf, which the islands'
  // own pieces for him read too (Hallstatt's landing, the Vatican's chair, Wyoming's clearing)
  const eye: V3 = [door.position[0], door.eye !== undefined ? ctx.heightAt(door.position[0], door.position[2]) + door.eye : door.position[1], door.position[2]];
  const groundAt = GROUND.get(ctx.def.id) ?? ctx.heightAt;
  const spot = spotOf(ctx.def.id, door)!;
  // the figure faces +z: turned by `yaw` about y (local +z to his heading)
  const yaw = spot.yaw;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);

  const root = new Group();
  root.name = 'photographer';
  // his body and his kit, each in a group of its own that an island's drive may move (at identity, as placed)
  const bodyGroup = new Group();
  bodyGroup.name = 'photographer body';
  const kitGroup = new Group();
  kitGroup.name = 'photographer kit';
  bodyGroup.matrixAutoUpdate = kitGroup.matrixAutoUpdate = false;
  bodyGroup.add(figScene);
  kitGroup.add(cameraHolder);
  if (tripod) kitGroup.add(stand);
  root.add(bodyGroup, kitGroup);
  frameMatrix(camRest).decompose(cameraHolder.position, cameraHolder.quaternion, cameraHolder.scale);

  // ---- his shadow: under him (and the tripod), and the sun's off him, multiplied into the ground (touches/gulls.ts)
  const uSun = uniform(new Vector3(0, 1, 0));
  const uLit = uniform(1);
  const uFeet = uniform(new Vector3());
  const sGeo = new BufferGeometry();
  const sPos = new Float32Array(12);
  sGeo.setAttribute('position', new BufferAttribute(sPos, 3));
  sGeo.setIndex([0, 2, 1, 0, 3, 2]);
  const sMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  sMat.name = 'photographer shadow';
  sMat.blending = CustomBlending;
  sMat.blendSrc = ZeroFactor;
  sMat.blendDst = SrcColorFactor;
  sMat.fog = false;
  sMat.toneMapped = false;
  const wide = tripod ? 0.6 : 0.32;
  {
    const xz = varying((positionLocal as N).xz, 'vJackXZ') as N;
    const feet = (uFeet as N).xz;
    const sun = uSun as N;
    const d0 = xz.sub(feet);
    const under = exp(d0.dot(d0).div(wide * wide).mul(-2.2)).mul(0.42);
    // the body's shadow: from about 0.9 m up, as long as the sun's slant makes it, a soft ellipse along the sun
    const sh = sun.xz.negate().div(sun.y.max(0.22));
    const along = sh.length().max(1e-4);
    const dir = sh.div(along);
    const centre = feet.add(sh.mul(0.85));
    const d1 = xz.sub(centre);
    const a1 = d1.dot(dir).div(along.mul(0.85).max(0.25));
    const b1 = d1.dot(vec2(dir.y.negate(), dir.x)).div(0.2);
    const cast = exp(a1.mul(a1).add(b1.mul(b1)).mul(-1.6)).mul(0.48).mul(uLit).mul(smoothstep(0.02, 0.12, sun.y));
    sMat.colorNode = vec3(mix(float(1), float(1).sub(under).mul(float(1).sub(cast)), uFade));
  }
  const shadow = new Mesh(sGeo, sMat);
  shadow.name = 'photographer (shadow)';
  shadow.frustumCulled = false;
  shadow.renderOrder = ctx.order.ground + 2;

  ctx.world.add(root);
  ctx.world.add(shadow);
  ctx.onDispose(() => {
    for (const g of geos) g.dispose();
    for (const m of made.values()) m.dispose();
    sGeo.dispose();
    sMat.dispose();
  });

  // ---- placing him: his feet at his spot, on what is under them (his lens then where his pose puts it: on the
  // door's eye to a few centimetres where the spot is read off it; `at.lens` says where, for the checks)
  const lensF = onFrame(camRest, lens);
  const at = { feet: [0, 0, 0] as V3, eye, lens: [0, 0, 0] as V3, heading: (yaw * 180) / Math.PI, on: 'ground' };
  const ray = new Raycaster();
  const down = new Vector3(0, -1, 0);
  /** the meshes he may stand on (STAND_NAME, userData.stand) */
  const stands = (): Object3D[] => {
    const list: Object3D[] = [];
    ctx.world.traverse((o) => {
      const m = o as Mesh & { isInstancedMesh?: boolean };
      if (m.isMesh && !m.isInstancedMesh && o !== shadow && (o.userData?.stand === true || STAND_NAME.test(o.name))) list.push(o);
    });
    return list;
  };
  const standOf = (x: number, z: number, list: Object3D[]): { y: number; on: string } => {
    if (typeof place.stand === 'number') return { y: place.stand, on: 'given' };
    const ground = groundAt(x, z);
    if (list.length) {
      ray.set(new Vector3(x, eye[1] + 0.3, z), down);
      ray.far = STAND_REACH + 0.3;
      const hit = ray.intersectObjects(list, false).find((h) => h.point.y > ground + 0.05);
      if (hit) return { y: hit.point.y, on: hit.object.name || 'stand' };
    }
    return { y: ground, on: 'ground' };
  };
  const hinge = new Vector3(), axis = new Vector3(), out = new Vector3();
  const tq = new Quaternion();
  const restQ = parts.map((p) => p?.quaternion.clone() ?? null);
  const legLen = parts.map((p) => {
    if (!p) return 0;
    // the leg's length: how far below its hinge its lowest point hangs at rest
    let lo = 0;
    p.updateMatrixWorld(true);
    const inv = new Matrix4().copy(p.matrixWorld).invert();
    p.traverse((c) => {
      const g = (c as Mesh).geometry;
      if (!g) return;
      g.computeBoundingBox();
      const b = g.boundingBox!.clone().applyMatrix4(c.matrixWorld).applyMatrix4(inv);
      lo = Math.min(lo, b.min.y);
    });
    return -lo;
  });
  // the Befree's legs slide out of their twist locks (each section a child of the one above, `tripod-leg-N-sK`) and
  // its column rises out of the spider (`tripod-spider`, under `tripod-column`): set as one sets a tripod, not
  // stretched; only a leg asked for more than its sections give is stretched for the rest (kit extras: metres)
  const triX = kitX.tripod ?? {};
  const secs = parts.map((p) => (p ? [1, 2, 3].map((i) => p.getObjectByName(`${p.name}-s${i}`)).filter((o): o is Object3D => !!o) : []));
  const secRest = secs.map((l) => l.map((o) => o.position.y));
  const spider = parts[1]?.getObjectByName('tripod-spider') ?? null;
  const spiderRest = spider?.position.y ?? 0;
  const legRest = parts.map((p) => p?.position.y ?? 0);
  const extend = (k: number, len: number, L: number): void => {
    const d = len - L;
    const cap = secs[k].map((_, i) => Math.abs(triX.sectionSlide?.[i]?.[d < 0 ? 0 : 1] ?? 0));
    const total = cap.reduce((s, v) => s + v, 0);
    let got = 0;
    secs[k].forEach((o, i) => {
      const s = total > 0 ? Math.sign(d) * Math.min(Math.abs(d), total) * (cap[i] / total) : 0;
      o.position.y = secRest[k][i] - s;
      got += s;
    });
    parts[k]!.scale.y = len / (L + got);
  };
  const place_ = (): void => {
    // (placed as he stands: the drive's moves come back on after)
    bodyGroup.matrix.identity();
    kitGroup.matrix.identity();
    applyFold(0);
    const { x, z } = spot;
    const list = stands();
    const s = standOf(x, z, list);
    at.feet = [x, s.y, z];
    at.on = s.on;
    root.position.set(x, s.y, z);
    root.rotation.set(0, yaw, 0);
    at.lens = [x + lensF[0] * cy + lensF[2] * sy, s.y + lensF[1], z - lensF[0] * sy + lensF[2] * cy];
    // the tripod upright under the camera's socket, turned with the camera; each leg about its hinge to the ground
    if (tripod) fitTripod(list);
    root.updateMatrixWorld(true);
    keepPlaced();
    lay();
  };
  /** how far a leg's sections slide altogether from its full length, metres: in (0) and out (1) */
  const reach = (j: 0 | 1): number => (triX.sectionSlide ?? []).reduce((s, r) => s + Math.abs(r[j]), 0);
  /**
   * The tripod set as a photographer sets one (November 6: Jack at Abisko, "I'm standing way too close to my camera
   * ... I'm inside of it, and it's inside me, the legs"; at Mallorca, "the tripod looks like it's going to fall off the
   * cliff"): one leg forward under the lens and two back, him between those; each leg at the Befree's first stop
   * (LEG_STOP) and as long as the ground under its foot asks, its sections slid in or out (the column raised only as
   * far as a leg so set lacks length). A leg is brought in or splayed out from the stop only where the
   * stop will not do, the nearest angle that does: its sections cannot reach the ground there (a steep fall, or, as at
   * Hallstatt's low camera, a bed too near the hinge), its foot would stand on an edge (Mallorca's ledge), the leg
   * would pass under the ground or a stand on its way down (Hallstatt's landing), or it would come within LEG_CLEAR of
   * his body in any of his motions (bodyPoints). Where no angle does for the legs as they are turned, the legs are
   * turned round the column a little (SPIN_MAX), the smaller the turn the better.
   */
  const fitTripod = (list: Object3D[]): void => {
    const sock = onFrame(camRest, socketL);
    stand.position.set(sock[0], sock[1], sock[2]);
    stand.rotation.set(0, Math.atan2(camRest.z[0], camRest.z[2]), 0);
    spin.rotation.set(0, 0, 0);
    for (let k = 2; k < 5; k++) {
      const leg = parts[k];
      if (!leg) continue;
      leg.quaternion.copy(restQ[k]!);
      leg.scale.y = 1;
    }
    // the column down (the spider and the legs on it raised to the head); raised below only as far as the legs fall
    // short at their full length
    let rise = 0;
    const setRise = (r: number): void => {
      rise = r;
      if (spider) spider.position.y = spiderRest - r;
      for (let k = 2; k < 5; k++) if (parts[k]) parts[k]!.position.y = legRest[k] - r;
      root.updateMatrixWorld(true);
    };
    setRise(0);
    // his body in the world, near enough the tripod to matter (within its reach of the column, below the hinges)
    const col = stand.getWorldPosition(new Vector3());
    const topY = Math.max(...[2, 3, 4].map((k) => (parts[k] ? hinge.setFromMatrixPosition(parts[k]!.matrixWorld).y : -Infinity))) + LEG_CLEAR;
    const near: number[] = [];
    const rm = root.matrixWorld.elements, P = bodyPoints();
    for (let i = 0; i < P.length; i += 3) {
      const x = rm[0] * P[i] + rm[4] * P[i + 1] + rm[8] * P[i + 2] + rm[12];
      const y = rm[1] * P[i] + rm[5] * P[i + 1] + rm[9] * P[i + 2] + rm[13];
      const z = rm[2] * P[i] + rm[6] * P[i + 1] + rm[10] * P[i + 2] + rm[14];
      if (y < topY && Math.hypot(x - col.x, z - col.z) < 1.8) near.push(x, y, z);
    }
    /** the least distance from his body to a leg's axis, hinge to foot */
    const clearance = (h: Vector3, f: Vector3): number => {
      const dx = f.x - h.x, dy = f.y - h.y, dz = f.z - h.z, dd = dx * dx + dy * dy + dz * dz || 1;
      let best = Infinity;
      for (let i = 0; i < near.length; i += 3) {
        const px = near[i] - h.x, py = near[i + 1] - h.y, pz = near[i + 2] - h.z;
        const u = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / dd));
        const ex = px - dx * u, ey = py - dy * u, ez = pz - dz * u;
        best = Math.min(best, ex * ex + ey * ey + ez * ez);
      }
      return Math.sqrt(best);
    };
    const probe = new Vector3();
    /** a foot on solid footing: no drop under the ground round it (a stand's edge, a step) within a few centimetres */
    const solid = (f: Vector3, g: number): boolean => {
      for (let i = 0; i < 6; i++) {
        const t = (i / 6) * Math.PI * 2;
        if (g - standOf(f.x + Math.cos(t) * 0.05, f.z + Math.sin(t) * 0.05, list).y > 0.06) return false;
      }
      return true;
    };
    /** the leg's axis under the ground, or a stand, on its way down */
    const buried = (h: Vector3, f: Vector3): boolean => {
      for (const u of [0.15, 0.3, 0.45, 0.6, 0.75, 0.88]) {
        probe.lerpVectors(h, f, u);
        if (probe.y < standOf(probe.x, probe.z, list).y - 0.01) return true;
      }
      return false;
    };
    type Option = { a: number; len: number; cost: number };
    /** the best angle for leg k as the legs are turned now: its cost the angle off the stop, and the penalties */
    const fitLeg = (k: number): Option | null => {
      const leg = parts[k];
      const L = legLen[k];
      if (!leg || !L) return null;
      leg.updateMatrixWorld(true);
      hinge.setFromMatrixPosition(leg.matrixWorld);
      // outward: from the column's axis to the hinge, level
      out.set(hinge.x - col.x, 0, hinge.z - col.z);
      if (out.lengthSq() < 1e-8) out.set(Math.sin(yaw), 0, Math.cos(yaw));
      out.normalize();
      const foot = new Vector3();
      const footAt = (a: number, len: number): Vector3 => foot.copy(out).multiplyScalar(Math.sin(a) * len).add(hinge).setY(hinge.y - Math.cos(a) * len);
      // the sections' travel: from all the way in to the leg's full length (the Befree's), and the model's last
      // few centimetres out past it at a cost; beyond those, the leg is stretched
      const lo = triX.sectionSlide ? L - reach(0) : 0.45 * L;
      const hi = triX.sectionSlide ? L + reach(1) : 1.3 * L;
      const option = (a: number): Option => {
        let len = L, g = 0;
        // (a longer leg's foot lands farther out, on other ground: its length found a few times over; a leg that
        // would be shorter than its sections all the way in is left at that, its foot a little into the ground)
        for (let i = 0; i < 10; i++) {
          footAt(a, len);
          g = standOf(foot.x, foot.z, list).y;
          len = Math.max(lo, Math.min(1.6 * L, (hinge.y - g) / Math.cos(a)));
        }
        footAt(a, len);
        let cost = Math.abs(a - LEG_STOP);
        if (foot.y < g - 0.01) cost += 3 + (g - foot.y) * 60;
        if (len > L) cost += (len - L) * 4;
        if (len > hi) cost += 3 + (len - hi) * 30;
        if (foot.y > g + 0.02) cost += 3;
        if (!solid(foot, g)) cost += 2;
        if (buried(hinge, foot)) cost += 2;
        const c = clearance(hinge, foot);
        if (c < LEG_CLEAR) cost += 2 + (LEG_CLEAR - c) * 40;
        return { a, len, cost };
      };
      // the stop first, then out and in from it a step at a time, until no nearer angle can do better
      let best = option(LEG_STOP);
      for (let d = 0.02; d <= LEG_MAX - LEG_MIN && d < best.cost; d += 0.02) {
        for (const a of [LEG_STOP + d, LEG_STOP - d]) {
          if (a < LEG_MIN || a > LEG_MAX) continue;
          const o = option(a);
          if (o.cost < best.cost) best = o;
        }
      }
      return best;
    };
    // the legs turned round the column: none first, then a step either way at a time, until no smaller turn can do
    // better
    type Pick = { spin: number; legs: (Option | null)[]; cost: number };
    const search = (): Pick => {
      let best: Pick | null = null;
      for (let s = 0; s <= SPIN_MAX + 1e-6; s += SPIN_STEP) {
        if (best && SPIN_COST * s >= best.cost) break;
        for (const sp of s ? [s, -s] : [0]) {
          spin.rotation.y = sp;
          root.updateMatrixWorld(true);
          const legs = [2, 3, 4].map(fitLeg);
          const cost = SPIN_COST * s + legs.reduce((t, o) => t + (o ? o.cost : 0), 0);
          if (!best || cost < best.cost) best = { spin: sp, legs, cost };
        }
      }
      return best!;
    };
    let pick = search();
    // a leg longer than its full length: the column raised by what it lacks, and the legs fitted again (a few times:
    // each raise moves the hinges and the feet)
    for (let pass = 0; pass < 4 && spider && triX.columnTravel && rise < triX.columnTravel - 1e-4; pass++) {
      const lack = Math.max(0, ...pick.legs.map((o, i) => (o ? (o.len - legLen[i + 2]) * Math.cos(o.a) : 0)));
      if (lack < 0.005) break;
      setRise(Math.min(triX.columnTravel, rise + lack + 0.002));
      pick = search();
    }
    spin.rotation.y = pick.spin;
    root.updateMatrixWorld(true);
    pick.legs.forEach((o, i) => {
      const k = i + 2;
      const leg = parts[k];
      if (!o || !leg) return;
      hinge.setFromMatrixPosition(leg.matrixWorld);
      out.set(hinge.x - col.x, 0, hinge.z - col.z);
      if (out.lengthSq() < 1e-8) out.set(Math.sin(yaw), 0, Math.cos(yaw));
      out.normalize();
      axis.set(-out.z, 0, out.x);
      // the turn about the level axis across it (out x up: a positive turn swings the foot outward), in its parent's
      // frame, then the rest pose
      const inv = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(leg.parent!.matrixWorld)).invert();
      tq.setFromAxisAngle(axis.applyQuaternion(inv).normalize(), o.a);
      leg.quaternion.copy(tq).multiply(restQ[k]!);
      extend(k, o.len, legLen[k]);
    });
    fit = { spin: pick.spin, rise, legs: pick.legs.map((o) => (o ? { deg: (o.a * 180) / Math.PI, len: o.len, cost: o.cost } : null)) };
  };
  /** the fit as last made, for the checks (__photographer.fit) */
  let fit: { spin: number; rise: number; legs: ({ deg: number; len: number; cost: number } | null)[] } | null = null;
  /**
   * His body as points in the root's frame (his feet at the origin as placed), for the leg fit: the figure's vertices
   * under every motion of his loop, each motion at none, half and all (the turn either way as far as the loop takes
   * it), and each pose a story holds at the open tripod (Abisko's frame and stoop) at half and all on its own,
   * merged to one point a few centimetres, made once. (November 6: every one of Abisko's fourteen motions in every
   * combination was 3^14 states of 7223 points, 3.5e10 point moves before he could be placed; the story's other poses
   * are away from the tripod, where the drive moves him.)
   */
  let bodyCache: Float32Array | null = null;
  const bodyPoints = (): Float32Array => {
    if (bodyCache) return bodyCache;
    const VOX = 0.03;
    const seen = new Set<number>();
    const pts: number[] = [];
    const rootInv = new Matrix4().copy(root.matrixWorld).invert();
    const m = new Matrix4();
    figScene.updateMatrixWorld(true);
    figScene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const g = mesh.geometry;
      const P = g.getAttribute('position');
      if (!P) return;
      m.multiplyMatrices(rootInv, mesh.matrixWorld);
      const e = m.elements;
      const dict = mesh.morphTargetDictionary ?? {};
      const targets = g.morphAttributes.position ?? [];
      const rel_ = g.morphTargetsRelative;
      const all = Object.keys(dict).filter((n) => targets[dict[n]]);
      const names = [...all.filter((n) => LOOP_MOTIONS.includes(n)), ...all.filter((n) => AT_TRIPOD.includes(n))];
      const loopN = names.filter((n) => LOOP_MOTIONS.includes(n)).length;
      const levels = names.slice(0, loopN).map((n) => (n === 'turn' ? [-0.45, 0, 0.45] : [0, 0.5, 1]));
      const states: number[][] = [[]];
      levels.forEach((lv) => {
        const next: number[][] = [];
        for (const s of states) for (const v of lv) next.push([...s, v]);
        states.splice(0, states.length, ...next);
      });
      states.forEach((s) => s.push(...names.slice(loopN).map(() => 0)));
      for (let j = loopN; j < names.length; j++) {
        for (const v of [0.5, 1]) states.push(names.map((_, k) => (k === j ? v : 0)));
      }
      for (let i = 0; i < P.count; i++) {
        const bx = P.getX(i), by = P.getY(i), bz = P.getZ(i);
        for (const st of states) {
          let x = bx, y = by, z = bz;
          st.forEach((w, j) => {
            if (!w) return;
            const t = targets[dict[names[j]]];
            x += (rel_ ? t.getX(i) : t.getX(i) - bx) * w;
            y += (rel_ ? t.getY(i) : t.getY(i) - by) * w;
            z += (rel_ ? t.getZ(i) : t.getZ(i) - bz) * w;
          });
          const wx = e[0] * x + e[4] * y + e[8] * z + e[12], wy = e[1] * x + e[5] * y + e[9] * z + e[13], wz = e[2] * x + e[6] * y + e[10] * z + e[14];
          const key = (Math.round(wx / VOX) + 512) * 1048576 + (Math.round(wy / VOX) + 512) * 1024 + (Math.round(wz / VOX) + 512);
          if (seen.has(key)) continue;
          seen.add(key);
          pts.push(wx, wy, wz);
        }
      }
    });
    bodyCache = new Float32Array(pts);
    return bodyCache;
  };
  // ---- the tripod as placed, and folded (the drive's `fold`): each leg's turn, length and sections, the column
  const placedQ = parts.map((p) => p?.quaternion.clone() ?? null);
  const placedScale = parts.map(() => 1);
  const placedSec = secs.map((l) => l.map((o) => o.position.y));
  const placedLegY = parts.map((p) => p?.position.y ?? 0);
  let placedSpider = spiderRest;
  const heights = { placed: 0, folded: 0 };
  let folded = 0;
  const applyFold = (f: number): void => {
    folded = f;
    if (!tripod) return;
    for (let k = 2; k < 5; k++) {
      const leg = parts[k];
      if (!leg || !placedQ[k] || !restQ[k]) continue;
      leg.quaternion.slerpQuaternions(placedQ[k]!, restQ[k]!, f);
      leg.scale.y = placedScale[k] + (1 - placedScale[k]) * f;
      leg.position.y = placedLegY[k] + (legRest[k] - placedLegY[k]) * f;
      // (folded: each section slid all the way in, as the kit's travel gives it)
      secs[k].forEach((o, i) => {
        const shut = secRest[k][i] + Math.abs(triX.sectionSlide?.[i]?.[0] ?? 0);
        o.position.y = placedSec[k][i] + (shut - placedSec[k][i]) * f;
      });
    }
    if (spider) spider.position.y = placedSpider + (spiderRest - placedSpider) * f;
  };
  const box = new Box3();
  const keepPlaced = (): void => {
    if (!tripod) return;
    for (let k = 2; k < 5; k++) {
      const leg = parts[k];
      if (!leg) continue;
      placedQ[k] = leg.quaternion.clone();
      placedScale[k] = leg.scale.y;
      placedLegY[k] = leg.position.y;
      placedSec[k] = secs[k].map((o) => o.position.y);
    }
    placedSpider = spider?.position.y ?? spiderRest;
    // the camera's origin over the lowest foot, placed and folded (the root's y is his feet's)
    const camY = camRest.origin[1];
    for (const f of [1, 0]) {
      applyFold(f);
      root.updateMatrixWorld(true);
      box.setFromObject(stand, true);
      heights[f ? 'folded' : 'placed'] = camY - (box.min.y - root.position.y);
    }
  };
  const sunNow = new Vector3();
  let laidFeet: V3 = [NaN, NaN, NaN];
  const lay = (feet: V3 = at.feet): void => {
    laidFeet = [feet[0], feet[1], feet[2]];
    sunNow.copy(ctx.sunDirection).normalize();
    (uSun.value as Vector3).copy(sunNow);
    const [x, y, z] = feet;
    (uFeet.value as Vector3).set(x, y, z);
    const k = 1 / Math.max(sunNow.y, 0.22);
    const ox = -sunNow.x * k * 1.7, oz = -sunNow.z * k * 1.7;
    const x0 = Math.min(0, ox) - 1.2, x1 = Math.max(0, ox) + 1.2, z0 = Math.min(0, oz) - 1.2, z1 = Math.max(0, oz) + 1.2;
    const corners: [number, number][] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    corners.forEach(([cx, cz], i) => {
      const gy = at.on === 'ground' ? groundAt(x + cx, z + cz) : y;
      sPos.set([x + cx, Math.max(gy, y - 0.6) + 0.03, z + cz], i * 3);
    });
    (sGeo.getAttribute('position') as BufferAttribute).needsUpdate = true;
    // lit: the sun's ray from a metre over his feet clears the ground for 400 m (the gulls' test)
    let lit = 1;
    const L = sunNow, Lh = Math.hypot(L.x, L.z) || 1;
    const y0 = y + 1;
    for (let d = 1; d < 400 && lit && L.y < 0.999; d += 2) {
      const px = x + (L.x / Lh) * d, pz = z + (L.z / Lh) * d;
      if (Math.abs(px) > ctx.slab.width / 2 || Math.abs(pz) > ctx.slab.depth / 2) break;
      if (groundAt(px, pz) > y0 + (d * L.y) / Lh) lit = 0;
    }
    uLit.value = lit;
  };
  place_();

  // ---- the floor: he stands down with the other touches
  if (floorShedOn(q, 'touches')) {
    standDownAtFloor(ctx, (shown) => { root.visible = shown; shadow.visible = shown; });
  }

  // ---- each frame: the fade, the loop; the camera with his hands
  const now = q.get('photographer') === 'now';
  let shownLatch = now ? 1 : 0;
  let unlockedFor = 0;
  // (the latch under a locked flight: whether the rig has been let go once, the hand-over; whether it was locked last
  // frame; and whether a fade under way when it locked goes on)
  let handed = false, lockedBefore = true, goOn = false;
  const frustum = new Frustum(), pv = new Matrix4(), round = new Sphere();
  /** any of him in the eye's view (a sphere round him where he stands, or where the drive has his feet) */
  const inView = (): boolean => {
    const c = ctx.camera;
    c.updateMatrixWorld();
    pv.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    frustum.setFromProjectionMatrix(pv);
    const f = handle.drive?.feet ?? at.feet;
    round.center.set(f[0], f[1] + 0.9, f[2]);
    round.radius = 1.4;
    return frustum.intersectsSphere(round);
  };
  let lastReal = performance.now();
  let replaced = false;
  // the heightfield's detail windows as he was last placed on them: one that loads after the reveal changes the
  // ground under him (Mallorca's, about 0.2 s after it, lowers the slope in front of him by up to 0.3 m: his downhill
  // tripod leg, fitted to the file's coarser slope, stood that far short of the finer one), so he is placed again
  // when they change
  let laid: readonly unknown[] = ctx.heightfield ? ctx.heightfield.windows.slice() : [];
  const groundMoved = (): boolean => {
    const w = ctx.heightfield?.windows;
    if (!w) return false;
    let same = w.length === laid.length;
    for (let i = 0; same && i < w.length; i++) same = w[i] === laid[i];
    if (same) return false;
    laid = w.slice();
    return true;
  };
  let driven = false;
  const cam = new Vector3(), eyeW = new Vector3();
  // his motions as the file names them (MOTIONS in the pipeline), each eased to where the loop wants it
  const names = extras.motions ?? Object.keys(morphs[0]?.morphTargetDictionary ?? {});
  const w: Record<string, number> = Object.fromEntries(names.map((k) => [k, 0]));
  const loop = LOOP[!tripod ? 'hand' : LOW_TRIPOD.has(ctx.def.id) ? 'low' : 'tripod'];
  /** the loop's clock is the island's, less this (set as the visit lets him go: settle) */
  let loopFrom = 0;
  let settled = false;
  const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  const ramp = (t: number, a: number, b: number): number => smooth((t - a) / (b - a));
  // the camera's frame under the motions (the hand kit's camera goes with his hands): the rest frame plus each
  // motion's change, weighted, its axes made orthonormal again
  const C = extras.camera;
  const delta = (k: string): Frame => ({ origin: sub(C[k].origin, C.rest.origin), x: sub(C[k].x, C.rest.x), y: sub(C[k].y, C.rest.y), z: sub(C[k].z, C.rest.z) });
  const D = Object.fromEntries(names.filter((k) => C[k]).map((k) => [k, delta(k)])) as Record<string, Frame>;
  const ax = new Vector3(), ay = new Vector3(), az = new Vector3(), m4 = new Matrix4();
  const holdCamera = (): void => {
    if (tripod) return;
    const at_ = (v: 'origin' | 'x' | 'y' | 'z'): V3 => Object.entries(D).reduce((acc, [k, d]) => add(acc, mul(d[v], w[k] ?? 0)), C.rest[v]);
    const o = at_('origin');
    az.fromArray(at_('z')).normalize();
    ax.fromArray(at_('y')).cross(az).normalize(); // y x z = x
    ay.crossVectors(az, ax);
    m4.makeBasis(ax, ay, az).setPosition(o[0], o[1], o[2]);
    m4.decompose(cameraHolder.position, cameraHolder.quaternion, cameraHolder.scale);
  };
  // a still view draws no frames (the governor's still tiers): the lock is looked at here, and a frame asked for once
  // it is let go, until he has faded in
  const poke = window.setInterval(() => {
    if (shownLatch >= 1) clearInterval(poke);
    else if (!ctx.rig.locked) ctx.requestFrame();
  }, 200);
  ctx.onDispose(() => clearInterval(poke));
  ctx.onFrame((dt, t) => {
    const real = performance.now();
    const rdt = Math.min(0.25, (real - lastReal) / 1000);
    lastReal = real;
    // once, on the first frame after the reveal: a stand the island held the reveal for is in now; and again
    // whenever a detail window of the ground comes in or goes
    if (groundMoved() || !replaced) {
      replaced = true;
      place_();
    }
    if (Math.abs(ctx.sunDirection.x - sunNow.x) + Math.abs(ctx.sunDirection.y - sunNow.y) + Math.abs(ctx.sunDirection.z - sunNow.z) > 0.01) lay(driven ? laidFeet : at.feet);
    if (ownSky) readSky();
    // the door: out as the descending eye comes to his
    eyeW.set(...extras.eye).applyMatrix4(root.matrixWorld);
    cam.copy(ctx.camera.position);
    const dist = cam.distanceTo(eyeW);
    // the fade-in after the rig is let go (the intro's hand-over), latched once he is in. He is never seen to appear
    // (November 6: with Enter pressed within its 2.1 s, the descent's lock had set it back to nothing, and he faded in
    // at his tripod on the way back, in view): a lock after the hand-over (a descent, a locked flight) holds it where
    // it is; a fade under way when the lock came goes on (the hand-over's own, a moment more), one not begun waits
    // while he is in view; and a descent that takes the eye through his door, or holds at its end with the window
    // covered, finishes it, so he comes back with the door's own fade as the eye leaves him on the way back.
    if (shownLatch < 1) {
      const locked = ctx.rig.locked;
      if (locked && !lockedBefore) goOn = unlockedFor > FADE_DELAY;
      lockedBefore = locked;
      if (!locked) {
        handed = true;
        unlockedFor += rdt;
        // (frames for the fade even where a still view draws none: the governor's still tiers, a paused island)
        ctx.requestFrame();
      } else if (handed) {
        if (ctx.descent > 0 && (dist < DOOR_NEAR || ctx.descent >= 1)) unlockedFor = FADE_DELAY + FADE_IN;
        else if (goOn || !inView()) unlockedFor += rdt;
      }
      shownLatch = smooth((unlockedFor - FADE_DELAY) / FADE_IN);
    }
    const doorFade = ctx.descent > 0 ? smooth((dist - DOOR_NEAR) / (DOOR_FAR - DOOR_NEAR)) : 1;
    const drive = handle.drive;
    const fade = shownLatch * doorFade * (drive ? Math.max(0, Math.min(1, drive.shown)) : 1);
    if (uFade.value !== fade) uFade.value = fade;
    // the drive's moves: his body, the kit, the tripod's fold, the screen, his shadow under his feet
    if (drive || driven) {
      driven = !!drive;
      const bm = drive?.body ?? null, km = drive?.kit ?? null;
      if (bm) bodyGroup.matrix.copy(bm); else bodyGroup.matrix.identity();
      if (km) kitGroup.matrix.copy(km); else kitGroup.matrix.identity();
      bodyGroup.matrixWorldNeedsUpdate = kitGroup.matrixWorldNeedsUpdate = true;
      const f = drive ? Math.max(0, Math.min(1, drive.fold)) : 0;
      if (f !== folded) applyFold(f);
      const sc = drive ? drive.screen : 1;
      if (uScreen.value !== sc) uScreen.value = sc;
      const ft = drive?.feet ?? at.feet;
      if (Math.abs(ft[0] - laidFeet[0]) + Math.abs(ft[1] - laidFeet[1]) + Math.abs(ft[2] - laidFeet[2]) > 0.03) lay(ft);
    }
    if (fade <= 0) return;
    // the loop on the island's clock: at the camera, then stood back from it (in hand, the camera lowered to look at
    // its screen; at the tripod, up off it watching the view, looking round, and down to its screen once)
    // (the visit over his shoulder: at his camera, the loop's motions to rest, until it lets him go; then the loop
    // from the end of its last glance, so he is not seen to stand up the moment the eye is the visitor's again)
    const settle = handle.settle && !drive;
    if (settled && !settle) loopFrom = t - loop.up[1];
    settled = settle;
    const lt = (((t - loopFrom) % loop.s) + loop.s) % loop.s;
    const want: Record<string, number> = {};
    want.raise = ramp(lt, loop.down[0], loop.down[1]) * (1 - ramp(lt, loop.up[0], loop.up[1]));
    if (loop.look) {
      const [a0, a1, b0, b1] = loop.look;
      want.look = want.raise * ramp(lt, a0, a1) * (1 - ramp(lt, b0, b1));
      // (round at the view, either way, while up and not looking down)
      want.turn = want.raise * (1 - want.look) * 0.45 * Math.sin(((lt - loop.down[1]) / (loop.up[0] - loop.down[1])) * Math.PI * 2);
    } else if (loop.glance) {
      // (the glance: his head round one way while he is up, the other way the next time)
      const side = Math.floor((t - loopFrom) / loop.s) % 2 ? -1 : 1;
      want.turn = want.raise * side * 0.45 * Math.sin(Math.PI * Math.min(1, Math.max(0, (lt - loop.down[0]) / (loop.up[1] - loop.down[0]))));
    }
    if (settle) want.raise = want.turn = want.look = 0;
    want.shift = 0.5 + 0.5 * Math.sin((t / 23) * Math.PI * 2 + 1.3);
    const e = 1 - Math.exp(-Math.min(dt, 0.1) / 0.45);
    const es = 1 - Math.exp(-Math.min(dt, 0.1) / 1.2);
    for (const k of names) w[k] += ((want[k] ?? 0) - w[k]) * (k === 'shift' ? es : e);
    const held = drive?.pose ?? handle.hold ?? pose;
    if (held && !Array.isArray(held)) {
      // (a weight for each motion named; the rest 0)
      for (const k of names) w[k] = (held as Record<string, number>)[k] ?? 0;
    } else if (held) {
      // (?jackpose=<raise>,<turn>,<shift>[,<look>]; the story's motions, where the file has them, 0)
      for (const k of names) w[k] = 0;
      w.raise = held[0] ?? 0;
      if ('turn' in w) w.turn = held[1] ?? 0;
      w.shift = held[2] ?? 0;
      if ('look' in w) w.look = held[3] ?? 0;
    }
    for (const m of morphs) {
      const d = m.morphTargetDictionary!, inf = m.morphTargetInfluences!;
      for (const k of names) if (d[k] !== undefined) inf[d[k]] = w[k];
    }
    holdCamera();
  });

  const handle: Photographer = {
    groundAt,
    root,
    triangles,
    at,
    get shown() { return uFade.value as number; },
    style: figureStyle(q),
    hold: null,
    drive: null,
    tripod: heights,
    parts: { body: bodyGroup, kit: kitGroup },
    figure: { motions: names, camera: extras.camera, ride: (extras as { ride?: { D: number; hips: number[] } }).ride },
    settle: false,
    screenAt: () => {
      const scr = cameraHolder.getObjectByName('screen') as Mesh | undefined;
      if (!scr?.isMesh) return null;
      root.updateMatrixWorld(true);
      scr.geometry.computeBoundingBox();
      const mid = scr.geometry.boundingBox!.getCenter(new Vector3()).applyMatrix4(scr.matrixWorld);
      if (tripod || !C.rest) return mid;
      // (in hand the camera rides his hands: where it is with his motions at rest, his frame's rest camera)
      const toHolder = new Matrix4().copy(cameraHolder.matrixWorld).invert();
      mid.applyMatrix4(toHolder);
      const z = new Vector3().fromArray(C.rest.z).normalize();
      const x = new Vector3().fromArray(C.rest.y).cross(z).normalize();
      const y = new Vector3().crossVectors(z, x);
      const rest = new Matrix4().makeBasis(x, y, z).setPosition(C.rest.origin[0], C.rest.origin[1], C.rest.origin[2]);
      return mid.applyMatrix4(rest).applyMatrix4(cameraHolder.parent!.matrixWorld);
    },
  };
  // (for the checks: the tripod's fit as last made, its legs' angles and lengths and their turn round the column)
  Object.defineProperty(handle, 'fit', { get: () => fit });
  (window as unknown as { __photographer?: unknown }).__photographer = handle;
  return handle;
}
