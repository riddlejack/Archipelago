// His family's trail ride along the river bend (round six, touches; Jack, October 9: his family riding round the river's bend; round seven, October 12: high on the bank's crest, where he took the photograph and where they rode, kept off the sand): a wrangler leading him and his family at a walk, in single file, along the top of the east
// bluff above the river, behind the place he stood for his cover, round the outside of the bend, and off the crest
// south across the sage flat.
//
// THE HORSE (round eight; Jack, October 13: the horses' motion and build needed work, being too stiff, and a ready-made horse could be used and recoloured) is
// "Horse_walking" by majidakbarimoganjogi (Sketchfab c6760202, CC BY 4.0): a rigged horse with its own walk, the best
// of eleven free rigged horses measured the same way (pipeline/wyoming_riders_horse.py). On the bake, against Henry S's
// walk until then: a four-beat lateral walk (the near hind down at 0.85 of the cycle, the near fore 0.10, the off hind
// 0.35, the off fore 0.60), each hoof down 56 to 58% of it (Henry's 21 to 69%, out of order); the head travelling 11.5
// cm and pitching 10.9 degrees over a stride (2.6, 1.5), the neck turning 11.8 (1.3), the withers 5.6 cm (3.1), the
// croup 7.0 (0.6), the barrel swinging 4.2 cm side to side (1.5); the stride 1.71 m (0.91); the planted hooves still to
// 2 to 4 cm/s (his near fore slid 1.5 m/s). It wears the western saddle, the bridle, the mane and the tail of "Horse"
// by Henry S (henry_7 on Sketchfab, CC BY 4.0), fitted to it in the bake; the tail's swish kept at 35% and its carriage
// let down to hang. Baked by pipeline/wyoming_riders.py into riders.bin: the horse and its tack 16,026 triangles
// (Henry's 16,169; the body 9,305, the mane and tail 2,441, the saddle 2,848, the bridle 1,432), 22,324 with the rider,
// set to a 15-hand ranch horse
// (1.52 m at the withers); its rig and walk are baked to a texture and skinned per instance (below). Each horse wears the
// coat of the horse its rider has in his frames (THE FILE below): the wrangler's buckskin, his mother's bay with a blaze,
// his brother's red bay with a wide blaze, his sister's near-black with a blaze, his father's chestnut paint; Jack's
// sorrel is not in a frame (kept). The coats share one texture: the model's own hair with its broad colour divided out
// (its fine light and dark) and a tobiano's white drawn over the body (the bake, pipeline/wyoming_riders_horse.py
// coat; Henry S's own paint and pink skin with ?walk=old).
//
// THE RIDERS (round eight, Jack, October 13: the riders, his family, to be improved too) are two
// MakeHuman figures from the bake (pipeline/wyoming_rider_figure.py: the CC0 hm08 base mesh through MPFB, MakeHuman's
// CC0 clothes, boots, eyes, brows and the woman's long hair and ponytail; SOURCES.md), a man's and a woman's, adult,
// seated: the hips over the seat, the legs by IK round the barrel to the stirrups, the hands over the horn round the
// reins; a collared long-sleeved shirt and jeans, boots, a face with eyes, brows and lips, the scalp's hair. Each
// rider draws one of them (Dress.woman: his mother and his sister the woman's; the other body's parts folded to a
// point after the skinner, makeMaterials' bodyFold), with that body's own hat, over-layer and sunglasses. Skinned the
// bake's way (the lower leg on its stirrup's bone by MakeHuman's own weights, the rest on the saddle's; the reins
// through the neck's bones to the head's). The seat goes with the horse's back (the saddle's bone follows the skin
// under it) and the body above it is kept upright over the back's roll and pitch (bakeWalk). Each is dressed from his
// frames (THE FILE): the shirt and its plaid (on the shirt's own pattern pieces, in metres), what
// is worn over it (a vest, or a shirt worn open), the hat, the hair (short, a ponytail, to the shoulders),
// sunglasses, short sleeves (the forearm's kind painted as skin). 6,263 triangles a rider with both bodies and what
// they may wear (round seven's lofted mannequin: 3,796; its file is kept as riders-r7.bin and ?figure=old loads it:
// either file runs with this code, the old one as one body for all).
//
// THE FILE (round seven, Jack, October 12: the order is in his photographs; read from his frames of
// 8 to 11 August 2025, wyoming-2025MMDD-NNN). Six ride, in this order: the wrangler, his mother, his brother, his
// sister, Jack, his father. What each frame shows:
//   0808-005  the family on foot: a young woman in a white top, his mother (dark felt hat, blonde), his father (black
//             hat), his sister (straw hat, blonde braid, teal plaid shirt), his brother (bare-headed, dark hair).
//   0809-003  from the saddle, the morning: the wrangler first (white hat, teal vest over a pale shirt, a buckskin),
//             a blonde with a braid in a grey sweatshirt on a dark bay, a black hat and a dark vest just ahead of Jack.
//   0809-006  the wrangler alone on the bluff's crest above the river (white hat, teal vest, the buckskin).
//   0809-015  the file ahead of Jack: the wrangler (white hat, pale check shirt, the buckskin), his mother (dark hat,
//             grey plaid, a bay), his brother (bare-headed, dark plaid flannel, a bay), his sister just ahead of Jack
//             (straw hat, long ponytail, teal plaid shirt).
//   0809-016  "Four riders", stopped abreast: his mother (dark hat, grey plaid over black, a bay with a blaze), his
//             brother (dark plaid flannel, a red bay with a wide blaze), his sister (teal shirt, blonde ponytail, her hat
//             off, a near-black with a blaze), his father (black hat, black T-shirt, a chestnut paint).
//   0809-019  the wrangler, his mother, his sister just ahead of Jack (straw hat, teal plaid).
//   0811-008, -009, -010, -011, -023, -025  a smaller ride: a white-hatted wrangler on a sorrel, his father (black hat,
//             pale shirt, the chestnut paint) just ahead of Jack; 0811-019, -020, -024 his mother on a bay with a blaze.
// So: the family ride of the 9th (all six in 016, the wrangler on the crest in 006) is the file; its order is 015's and
// 019's (the wrangler, his mother, his brother, his sister, Jack: Jack behind the camera in every frame from the saddle).
// His father is in none of the 9th's frames ahead of Jack but 003's black hat (taken his, the morning's order): he is put
// behind Jack, where the camera does not look (an inference; the 11th's file has him second, behind the wrangler). Dress
// from the same frames and 016: the wrangler's teal quilted vest over a pale check shirt (003, 006, 015), his mother's
// grey plaid shirt worn open over a black top and blonde hair to her shoulders under the dark hat, his brother's dark
// plaid flannel, his sister's teal plaid shirt, straw hat, long ponytail and sunglasses (015, 019), his father's black
// hat, sunglasses and black T-shirt (016). Jack's dress and horse: not in a frame, kept.
//
// THE PACE. A walk on the clock: the file's leader is a function of island time (a held clock, ?t=, holds them), every
// horse 5.5 m behind the one ahead (a horse's length and three metres, as a wrangler spaces a family ride), breathing
// a little in its spacing. The walk's clip is the model's own (a four-beat walk, one second a cycle at its own rate);
// its stride is 1.71 m a cycle at true size (the hind hooves' backward speed while planted; a 15-hand horse walks 1.3 to
// 1.8 m a stride). The file walks at 1.15 m/s (2.6 mph, a family trail ride's slow walk) and every horse's clip runs on
// the ground it covers (clip time = distance / the clip's stride per clip second), so no hoof slides: the legs turn
// over 0.67 times a second (Henry S's walk until round eight, 0.91 m a cycle, turned them over 1.26 times). The rider's
// upper body is kept upright over the seat: on each of the walk's phases the saddle's roll and pitch about their mean
// over the cycle are countered at the crown (CROWN), a displacement written into the bone texture's spare fourth row
// and weighted by COLOR_0.g (bakeWalk). ?walk=old: Henry S's horse, its walk and stride and the sway it had
// (riders-henry.bin, with the same riders; SWAY_SIDE, SWAY_FORE). MODELLED.
//
// THE TRAIL (data/riders.json, pipeline/wyoming_riders.py): 881 m from 34 m outside the north edge to 34 m outside the
// south edge, 678 m of it on the bluff's crest: on the sage terrace 4.0 m or more back from the bank's lip (6.4 m
// typical, as a wrangler keeps a file off the edge), round the trees and the head of the side ravine, 16 m or more from
// the water, no steeper than 20 degrees; it passes 4.8 m behind his cover's eye (the camera looks west over the river,
// the file walks at its back) and keeps 7.8 degrees or more outside the cover's last frame everywhere, so no horse is
// in Enter's last frame at any clock time; where the crest would come into that frame (round the outside of the bend)
// the trail leaves it south across the sage flat. The file walks it end to end, is gone for a minute, and comes in
// again from the north (a loop closed off the slab, 856 s). The slab's faces cut a horse that is half out
// (ctx.cutPlanes, a ClippingGroup).
//
// THE STORY (November 7, Jack's morning review: "the horses should come along, I should get off the horse, take the
// picture, and then the horses maybe stop there"; ride-story.ts): with him on the island (touches/photographer.ts
// photographerOn) the file walks as above until 8.6 s in, then every horse turns round where it is (ride-story.ts THE
// TURN WHERE THEY ARE, November 7 night; ?story=round: the wrangler's turn at 14 s and the lane back, as until then),
// it rides back past his start view to his spot and halts there with Jack's horse on the trail behind it, at 41.9 s
// (91.4 the old way), and stands (THE STAND); he gets off and
// goes to his camera (jack-ride.ts, which reads Jack's horse and its seat here, story.jack, and takes his rider out
// of the draw, story.setJack). ?ride=loop, ?photographer=off, live=1 or max detail (the recorders leave him out): the
// loop above, exactly as before. THE STAND: a halted horse's walk is held at the phase it stopped on, and the leg
// that was off the ground then is set down over STAND_S (each lifted leg's bones from its own mid-stance), so it
// stands square on all four; two rows of the bone texture a horse (the phase held, and stood), after the walk's.
// THE IDLE (November 7; the proxy review: "the horses are just statues once they stop"): stood, each horse lowers its
// head and neck a little and turns it, and swishes its tail, on a cycle of its own (IDLE_S, out of phase with the
// others), its rider swaying with it; four more rows a horse (the tail out, the stand again, the head down, the head
// down with the tail out), only the neck's and the tail's bones turned about their roots and the rider's crown moved,
// so no hoof moves; the shader blends them as it blends the walk's rows (idleRow below).
// The sound's footfalls go with the walk's rate (THE SOUND), nothing while the file stands.
//
// ENTER'S FLIGHT (round seven: pressed while the file passes his vantage, then about t 120 to 160 s of each loop, now
// about t 816 to 849 with T_SEEN 21 (a rider within 16 m of the cover's eye; at the reveal the nearest is 23 m off),
// the descent came in from the east at a rider's height, 3.4 m from one, a horse filling the lower right at progress 0.8).
// During a descent only (ctx.descent above 0, the flight back included), a rider's fragments near the moving eye drop
// out by a screen door: a dither (interleaved gradient noise on the pixel) on the fragment's distance to the eye, every
// one kept beyond FADE_FAR (16 m) and none inside FADE_NEAR (5 m), horse, rider, tack and their shadows alike (the
// shadows fade by opacity). At t 140 the eye closes on the nearest rider at about 1.8 m for each 1% of progress (13.7 m
// at 0.76, 6.6 m at 0.80, 0.9 m at 0.86: it passes through where a horse is), so the horse thins out over about 12
// frames (0.75 to 0.81) and none of it is drawn while the eye is within 5 m; at 12 m it took 8 frames, a blink. It comes on over the flight's first 8% and goes off over the flight back's last 8%, so a
// rider near the eye when Enter is pressed thins out rather than popping; outside a descent nothing changes.
//
// LIGHT. The slab's own (creek.ts lightOn: the sun, the sky and the ground's hemisphere, the cumulus' shadows from the
// hour's deck), as the drift wood on the bar takes it; no shadow map. Under each horse a soft contact shadow on the
// ground and its cast shadow thrown away from the sun (ctx.sunDirection), and a smaller one for its rider.
//
// HOW IT IS DRAWN (the gulls' way, touches/gulls.ts, and the crowd's, holy-cities/probe-crowd.ts). The walk is baked
// once at load into a float texture of bone matrices: the clip played by its own mixer at 100 phases of its cycle
// (every 10 ms of its 1 s, about four times its 24 frames), each phase a row of 44 bones x 4 columns (100 with
// ?walk=old). The seven parts are four draws (the body; the mane and tail; the saddle and bridle; the rider with its
// hat, ponytail, over-layer, long hair, sunglasses and reins), each one plain mesh of an instanced geometry, an
// instance a rider, and its vertex stage skins itself: its four bones' matrices at the two phases either side of its
// rider's, blended, then the rider's place on the trail (east, up, north, the heading and the slope). A rider's coat
// and dress are read by its index from a small texture; a part a rider does not wear (a hat, a ponytail, an over-layer,
// long hair, sunglasses) is folded to a point.
//
// COST. 4 instanced draws and 1 instanced shadow draw while a rider is in view and on the slab, none otherwise, 19,965
// triangles a rider drawn (17,757 before the finish's figure). MEASURED October 12 at his start view, ?t=40 ?tier=0,
// under the timing lock's quiet, GPU busy a frame (median of 120 serial frames, ABBA): riders on 16.12 ms against off
// 15.92 (0.20 ms for the six); the finish's figure against the one before, 16.11 against 16.14 (no difference).
// Round eight's horse against Henry S's (?walk=old), October 13 at his start view, ?t=21 ?tier=0, the same way, ABBA
// twice with no other headless Chrome running: 18.5 and 18.5 ms against 18.6 and 18.6, then 18.5 and 17.7 against 19.0
// and 17.2 (no difference beyond the runs' own spread); 22,324 triangles a rider against 22,478, 11,248 vertices for
// the horse and its tack against 11,908, 44 bones a phase against 100 (each
// rider is tested against the view and the slab every frame, 6 spheres; those out of either are left out of the
// instances). What is sent: while the clock runs, the drawn riders' places and phases (32 bytes each, at most 192) and
// the shadows' (32 bytes for each of three per rider on the slab, at most 576); while it is held and the view does not
// change who is drawn, nothing. No mixer runs after the bake. On by default; ?riders=off (or ?touches=off) leaves them out.
import {
  AnimationMixer, Bone, BufferAttribute, ClippingGroup, DataTexture, DoubleSide, DynamicDrawUsage, FloatType, Group,
  InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, MeshBasicNodeMaterial, NearestFilter,
  NoColorSpace, PlaneGeometry, Quaternion, RGBAFormat, SkinnedMesh, Vector3, type AnimationClip, type Texture,
} from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  Discard, Fn, If, attribute, cameraPosition, clamp, cos, dot, float, floor, fract, interleavedGradientNoise, ivec2, length, max, mix, mod,
  normalLocal, normalize, normalWorld, positionLocal, positionWorld, pow, screenCoordinate, select, sin, smoothstep, step, texture,
  textureLoad, uniform, uv, vec2, vec3,
} from 'three/tsl';
import type { IslandContext } from '../types';
import { dropSource, soundSource } from '../touches/sources';
import { lightOn, type Light } from './creek';
import trailDoc from './data/riders.json';
import { JACK, storyPath, type StoryPath } from './ride-story';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type RGB = [number, number, number];

/** the file: round eight's horse and its MakeHuman riders; with ?walk=old Henry S's horse and walk with the same riders
 *  (riders-henry.bin); with ?figure=old round seven's file, Henry S's horse and the lofted riders (riders-r7.bin). Each
 *  is kept beside it to compare; any of them runs with this code */
const QUERY = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
/** Henry S's horse (?walk=old or ?figure=old): its walk with the sway until round eight (bakeWalk) */
const WALK_OLD = QUERY?.get('walk') === 'old' || QUERY?.get('figure') === 'old';
export const RIDERS_URL = QUERY?.get('figure') === 'old' ? '/_islands/wyoming/riders-r7.bin'
  : QUERY?.get('walk') === 'old' ? '/_islands/wyoming/riders-henry.bin' : '/_islands/wyoming/riders.bin';

/** The file's bytes, fetched once as soon as they are asked for: bend.ts asks at the start of ground(), so the 1 MB
 *  arrives while the ground is laid out (as abisko/dogs-husky.ts teamFile). Handed out once. */
let pending: Promise<ArrayBuffer> | null = null;
export function prefetchRiders(): void {
  if (pending) return;
  const url = RIDERS_URL;
  pending = fetch(url).then((r) => {
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    return r.arrayBuffer();
  });
  pending.catch(() => {});
}
function takeFile(): Promise<ArrayBuffer> {
  prefetchRiders();
  const p = pending!;
  pending = null;
  return p;
}

/** sRGB 0..255 to linear */
const lin = (c: RGB): RGB => c.map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }) as RGB;

/** A horse's coat: the body, its points (mane and lower legs) and their share, the paint's white share, socks per leg
 *  (near fore, off fore, near hind, off hind: how far up the lower leg, 0..1), a blaze, the mane's colour. sRGB. In
 *  RIDERS' order: rider i rides COATS[i]. */
interface Coat { name: string; body: RGB; points: RGB; pointShare: number; paint: number; socks: [number, number, number, number]; blaze: number; mane: RGB }
const COATS: Coat[] = [
  { name: 'buckskin', body: [178, 138, 88], points: [28, 22, 18], pointShare: 1, paint: 0, socks: [0, 0, 0, 0], blaze: 0, mane: [26, 21, 18] },
  { name: 'bay', body: [104, 52, 28], points: [24, 19, 16], pointShare: 1, paint: 0, socks: [0, 0, 0, 0], blaze: 0.8, mane: [24, 19, 16] },
  { name: 'red bay', body: [126, 62, 32], points: [26, 20, 17], pointShare: 1, paint: 0, socks: [0, 0, 0, 0], blaze: 1, mane: [30, 22, 18] },
  { name: 'near-black', body: [36, 28, 24], points: [24, 20, 18], pointShare: 1, paint: 0, socks: [0.5, 0, 0, 0.6], blaze: 1, mane: [20, 17, 15] },
  { name: 'sorrel', body: [150, 78, 38], points: [150, 78, 38], pointShare: 0, paint: 0, socks: [0, 0, 0, 0.8], blaze: 0.8, mane: [170, 100, 55] },
  { name: 'chestnut paint', body: [128, 66, 34], points: [128, 66, 34], pointShare: 0, paint: 1, socks: [1, 1, 1, 0.7], blaze: 1, mane: [150, 120, 95] },
];
/** A rider: skin, shirt (its plaid's lines and their strength, or plain), jeans, boots, hat (null bare-headed), hair,
 *  whether the hair is tied in a ponytail (tail) or worn to the shoulders (long), what is worn over the shirt (a vest,
 *  or a shirt worn open with its sleeves), sunglasses, short sleeves. sRGB. */
interface Over { kind: 'vest' | 'shirt'; colour: RGB; plaid: [RGB, number] | null }
interface Dress {
  who: string; skin: RGB; shirt: RGB; plaid: [RGB, number] | null; jeans: RGB; boots: RGB; hat: RGB | null; hair: RGB;
  tail: boolean; long: boolean; over: Over | null; glasses: boolean; short: boolean;
  /** rides the woman's body (the bake's second figure; round seven's file has one body for all) */
  woman: boolean;
}
const SKIN: RGB = [205, 152, 120];
const JEANS: RGB = [58, 72, 104];
const BOOTS: RGB = [88, 58, 38];
const NONE = { tail: false, long: false, over: null, glasses: false, short: false, plaid: null, woman: false };
const RIDERS: Dress[] = [
  // 0809-006, -003: the teal quilted vest over a pale check shirt, the white straw hat; short light-brown hair
  { ...NONE, who: 'the wrangler', skin: [190, 138, 104], shirt: [214, 220, 206], plaid: [[158, 176, 158], 0.5], jeans: JEANS, boots: BOOTS, hat: [226, 220, 204], hair: [120, 92, 60],
    over: { kind: 'vest', colour: [22, 102, 122], plaid: null } },
  // 0809-016: a grey plaid shirt worn open over a black top, the dark felt hat, blonde hair to the shoulders
  { ...NONE, who: 'his mother', skin: SKIN, shirt: [30, 30, 32], jeans: [44, 50, 70], boots: BOOTS, hat: [50, 44, 40], hair: [196, 170, 120], long: true, woman: true,
    over: { kind: 'shirt', colour: [134, 132, 130], plaid: [[62, 62, 66], 0.7] } },
  // 0809-015, -016: bare-headed, a dark plaid flannel (black, grey and white)
  { ...NONE, who: 'his brother', skin: SKIN, shirt: [56, 56, 62], plaid: [[150, 150, 156], 0.6], jeans: JEANS, boots: [40, 30, 26], hat: null, hair: [74, 52, 36] },
  // 0809-015, -016, -019: the teal plaid western shirt, the straw hat, a long ponytail, sunglasses (019)
  { ...NONE, who: 'his sister', skin: SKIN, shirt: [56, 166, 182], plaid: [[150, 212, 224], 0.45], jeans: JEANS, boots: BOOTS, hat: [204, 166, 108], hair: [176, 140, 92], tail: true, glasses: true, woman: true },
  { ...NONE, who: 'Jack', skin: SKIN, shirt: [96, 104, 88], jeans: JEANS, boots: BOOTS, hat: null, hair: [74, 56, 40] },
  // 0809-016: the black hat, sunglasses, a black T-shirt (bare forearms)
  { ...NONE, who: 'his father', skin: SKIN, shirt: [30, 30, 33], jeans: JEANS, boots: [40, 30, 26], hat: [28, 27, 28], hair: [70, 55, 45], glasses: true, short: true },
];

/** metres per second, the file's walk */
export const SPEED = 1.15;
/** the trail at the middle of his start view (gate frame, east, north): the islands page opens on the view he set
 *  (page/starts.ts, October 12: "wyoming -100.80,-21.71,160.48 h7.5 p-7.9 f32", the eye at east -1619.5, north 1329.2,
 *  over the bluff south of his vantage, looking west over the bend), whose centre line crosses the trail 38 m out on
 *  the crest. Until then it was the def's own opening (heading 264 degrees from east -1496, north 1417), whose line of
 *  sight met the bank's top at east -1628, north 1403, and the file crossed his view only about three minutes in. */
const CREST_SEEN: [number, number] = [-1657.1, 1324.0];
/** island seconds at which the file's middle is at CREST_SEEN (round eight, Jack, October 13: his family to arrive sooner than 40 seconds, the lead horse first glimpsed past the pine at the right): at the reveal the leader is coming out through the spruce at the view's right, the file is across
 *  the middle at 21 s, then walks away along the view's left edge until about 180 s (100 to 190 m out). 40 until then
 *  (the leader out at 18 s). */
const T_SEEN = 21;
/** metres from one horse's station to the next behind it */
const SPACING = 5.5;
/** metres the file is away off the slab between passes */
const AWAY = 70;
/** phases of the walk's cycle baked (rows of the bone texture; after them, THE STAND's rows a horse: the phase held,
 *  stood, and THE IDLE's: the tail out, stood again, the head down, the head down and the tail out) */
const PHASES = 100;
const STAND_ROWS = 6;
/** THE IDLE: each horse's cycle (s) and its wait before the first; the neck's nod and turn and the tail's swing
 *  (degrees), and the rider's sway with them (m at the crown: across, forward) */
const IDLE_S = [11.2, 12.6, 10.6, 13.1, 11.8, 12.2];
const IDLE_WAIT = [0.9, 3.4, 2.1, 0.3, 4.2, 1.6];
const IDLE_NOD = 9;
const IDLE_TURN = 7;
const IDLE_TAIL = 15;
const IDLE_SWAY: [number, number] = [0.018, 0.012];
/** THE IDLE's place in a horse's stand rows (1 stood, 2 the tail out, 3 stood again, 4 the head down, 5 the head down
 *  and the tail out; between them the shader's blend) at u seconds after its stand: a swish, a rest, the head down,
 *  a swish with it down, the head up, a rest */
function idleRow(i: number, u: number): number {
  const T = IDLE_S[i % IDLE_S.length];
  const v = u - IDLE_WAIT[i % IDLE_WAIT.length];
  if (v <= 0) return 1;
  const t = v % T;
  const e = (a: number, b: number): number => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
  if (t < 1.0) return 1;
  if (t < 1.8) return 1 + 0.999 * e(1.0, 1.8);
  if (t < 2.7) return 1 + 0.999 * (1 - e(1.8, 2.7));
  if (t < 3.6) return 1;
  if (t < 6.0) return 3 + 0.999 * e(3.6, 6.0);
  if (t < 6.8) return 3.999;
  if (t < 7.5) return 4 + 0.999 * e(6.8, 7.5);
  if (t < 8.3) return 4 + 0.999 * (1 - e(7.5, 8.3));
  if (t < 10.3) return 3 + 0.999 * (1 - e(8.3, 10.3));
  return 1;
}
/** seconds over which a halted horse sets its lifted leg down (THE STAND), from STAND_AT after the halt */
const STAND_AT = 0.15;
const STAND_S = 0.7;
/** metres: a rider's sphere for the view and slab tests (horse, rider and the near shadow; centre 1.2 m up) */
const REACH = 4;
/** metres from the eye: during a descent a rider's fragments are all kept beyond FADE_FAR and none inside FADE_NEAR */
const FADE_FAR = 16;
const FADE_NEAR = 5;
/** progress over which the screen door comes on at a descent's start (and goes off at the flight back's end) */
const FADE_IN = 0.08;
/** metres: the walk's sway at a rider's crown until round eight (?walk=old), side to side and fore and aft */
const SWAY_SIDE = 0.028;
const SWAY_FORE = 0.012;
/** the coat's sheen: the sun's share a horse's summer coat gives back at the highlight's middle (makeMaterials) */
const SHEEN = 0.08;
/** metres over the seat at which COLOR_0.g reaches 1 (pipeline/wyoming_riders.py: g rises from 0.4 to 8.0 model units,
 *  0.04 to 0.70 m) */
const CROWN = 0.66;
/** metres from the eye: the reins (1.5 cm across, under a pixel beyond about 15 m) thin out by the screen door between */
const REIN_NEAR = 12;
const REIN_FAR = 20;
/** what a rider's row of the dress texture holds, in order (flags: has a hat, a ponytail, long hair, sunglasses;
 *  flags2: short sleeves, the woman's body) */
const KEYS = ['cBody', 'cPoints', 'cSocks', 'cMane', 'rSkin', 'rShirt', 'rJeans', 'rBoots', 'rHat', 'rHair', 'flags', 'rOver', 'rPlaid', 'rOPlaid', 'flags2'] as const;
type Key = (typeof KEYS)[number];
/** the draws and the bake's meshes each merges (a vertex's part, aPart, is its index here): the coat, the mane and tail,
 *  the tack (saddle, bridle), the rider (with the hat and the ponytail, folded away for riders without them) */
const DRAWS: [string, string[]][] = [['horse', ['horse']], ['hair', ['hair']], ['tack', ['saddle', 'bridle']],
  ['rider', ['rider', 'hat', 'ponytail', 'over', 'long', 'glasses', 'reins', 'rider_f', 'hat_f', 'over_f', 'glasses_f']]];
/** the rider's parts that fit the man's head and body (folded for a woman) and the woman's (folded for a man), by
 *  their index in DRAWS' rider; a file without the woman's (round seven's) has the one body for all */
const MAN_ONLY = [0, 1, 3, 5];
const WOMAN_FROM = 7;
/** THE SOUND (November 5, 2026; Jack: "If I'm next to the horses, I'd hear the horses moving ... as they're walking
 *  around the bend, I would expect them to get louder and then quieter as they kind of pass the original camera
 *  spot"): each horse for the sound's hooves (touches/sources.ts 'riders'; site/src/sound/scenes/wyoming-emitters.ts),
 *  written where place() puts it: its world place, on while it is on the slab and the riders are shown (the governor's
 *  floor hides them), and v = [the walk clip's phase 0..1, its rate in cycles per island second]. The clip's four
 *  hooves land at their phases of the cycle (the bake's: the near hind 0.85, near fore 0.10, off hind 0.35, off fore
 *  0.60), so the sound lays each footfall on the audio clock ahead of the frame that draws it. */
export const SOUND_K = 2;

export interface Riders {
  object: Group;
  /** resolves when the horses are in (or could not be): bend.ts holds the reveal for it */
  loaded: Promise<void>;
  /** world position of rider i's station now (for checks and for placing a camera) */
  where(i: number): Vector3 | null;
  /** checks: hold the riders at island time t (null lets go) and draw one frame */
  hold(t: number | null): void;
  /** checks: the file now; sentBytes what the last frame sent; hookMs the frame hook's mean ms since the last call */
  stats(): { horses: number; onSlab: number; drawn: number; triangles: number; sentBytes: number; hookMs: number; trailM: number; cycleS: number };
  /** THE STORY (with him on the island, but ?ride=loop): null for the loop */
  story: RideStory | null;
  dispose(): void;
}

/** What jack-ride.ts reads of the file and does to it. */
export interface RideStory {
  readonly path: StoryPath;
  /** the story's clock now (the island's, held or not, plus the jump) */
  clock(): number;
  /** story seconds at which the file has halted and stands (THE STAND done) */
  readonly end: number;
  /** Jack's horse now: its frame (the horse's own: x its left, y up, z ahead; metres) in the world, and his seat's
   *  point (the riders' hips over the saddle, as the walk's bones carry it) in that frame; false before the load */
  jack(horse: Matrix4, seat: Vector3): boolean;
  /** Jack's horse at the end, in the world (the same frame) */
  jackAtEnd(horse: Matrix4): boolean;
  /** Jack's horse at story seconds t, in the world (the same frame; the visit's ride with them, jack-ride.ts) */
  jackAt(t: number, horse: Matrix4): boolean;
  /** his rider in the file's draw: 1 drawn .. 0 out (a screen door between) */
  setJack(shown: number): void;
  /** any horse (its sphere) in the eye's view now; or, end: where the file stands at the end */
  seen(end?: boolean): boolean;
  /** any horse in the eye's view where the file is at story seconds t */
  seenAt(t: number): boolean;
  /** the story at its end at once, or at story seconds `at` if later (the jump under the door: jack-ride.ts) */
  jumpToEnd(at?: number): void;
  /** the story at story seconds `at` at once, earlier or later (the visit's cut nobody sees: jack-ride.ts hide) */
  jumpTo(at: number): void;
  /** the visit leads the story's clock: at story seconds `at` (each frame), until null, when the island's clock takes
   *  it on from there */
  lead(at: number | null): void;
}

export interface RidersOptions {
  ctx: IslandContext;
  light: Light;
  /** the ground mesh's height, gate frame (east, north) */
  heightAt: (e: number, n: number) => number;
  e0: number;
  n0: number;
  /** ?t= */
  frozen: number | null;
  /** THE STORY: the file turns back and halts at his spot (him on the island, not ?ride=loop) */
  story?: boolean;
}

export function createRiders(o: RidersOptions): Riders {
  const { ctx, light, heightAt, e0, n0 } = o;
  const group = new ClippingGroup();
  group.name = 'wyoming riders';
  group.clippingPlanes = ctx.cutPlanes;
  const heard = soundSource('riders', RIDERS.length, SOUND_K);

  // ---- the trail, as arc length
  const pts = (trailDoc as { points: number[][] }).points;
  const S = new Float64Array(pts.length);
  for (let i = 1; i < pts.length; i++) S[i] = S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const L = S[pts.length - 1];
  const at = (s: number, out: [number, number]): [number, number] => {
    const c = Math.min(Math.max(s, 0), L);
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= c) lo = m; else hi = m; }
    const f = (c - S[lo]) / Math.max(1e-6, S[hi] - S[lo]);
    out[0] = pts[lo][0] + (pts[hi][0] - pts[lo][0]) * f;
    out[1] = pts[lo][1] + (pts[hi][1] - pts[lo][1]) * f;
    return out;
  };
  const COUNT = RIDERS.length;
  const cycle = L + SPACING * COUNT + AWAY;
  // at the reveal the leader is coming out through the spruce at his start view's right; the file walks into the view
  // over the next 20 s and is across its middle at T_SEEN (?t=21: the file's middle at CREST_SEEN)
  let s0 = 0;
  {
    let best = 1e9;
    for (let i = 0; i < pts.length; i++) {
      const d = Math.hypot(pts[i][0] - CREST_SEEN[0], pts[i][1] - CREST_SEEN[1]);
      if (d < best) { best = d; s0 = S[i]; }
    }
    s0 += (SPACING * (COUNT - 1)) / 2 - SPEED * T_SEEN;
  }
  const ground = (e: number, n: number): number => {
    const ce = Math.min(Math.max(e, -2130), -1430), cn = Math.min(Math.max(n, 1080), 1780);
    return heightAt(ce, cn);
  };
  // THE STORY: the path after the turn and its clock (ride-story.ts); the jump adds to the clock
  const path: StoryPath | null = o.story ? storyPath(at, s0, SPEED, SPACING, COUNT, ctx.query.get('story') === 'round' ? 'round' : 'turn') : null;
  const storyEnd = path ? path.tHalt + STAND_AT + STAND_S + 0.05 : 0;
  let jumpBy = 0;
  /** the visit's lead on the story's clock (story.lead), or null */
  let led: number | null = null;
  /** rider i's path metres and the walk's own clock at story seconds t */
  const along = (t: number, i: number): number => path!.lead(t) - i * SPACING - 0.6 * Math.sin(path!.tau(t) * 0.05 + i * 1.7);
  /** each horse's walk phase as it halts (THE STAND), once the clip's stride is known */
  const haltPhase = (i: number): number => (((along(path!.tHalt + 1, i) / stride + ((i * 0.37) % 1)) % 1) + 1) % 1;

  // ---- Enter's flight: the screen door's strength, 0 outside a descent (set every frame from ctx.descent)
  const door = uniform(0);

  // ---- the shadows: a contact shadow under each horse, its cast shadow and its rider's, as soft ellipses on the ground
  const decal = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shadowMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  shadowMat.name = 'wyoming riders shadow';
  {
    const d = length(uv().sub(0.5).mul(2)) as N;
    shadowMat.colorNode = vec3(0, 0, 0);
    // (sB.z: which shadow, contact, body or rider)
    const k = (attribute('sB', 'vec4') as N).z;
    const strength = select(k.lessThan(0.5), float(0.42), select(k.lessThan(1.5), float(0.3), float(0.22)));
    shadowMat.opacityNode = float(1).sub(smoothstep(0.25, 1.0, d)).mul(strength).mul(nearEye(door));
    // each instance placed by its own attributes (sA: the place on the ground and the heading; sB: width, length)
    const lay = Fn(() => {
      const a = attribute('sA', 'vec4') as N, b = attribute('sB', 'vec4') as N;
      const pl = positionLocal.toVar() as N;
      const x = pl.x.mul(b.x), z = pl.z.mul(b.y), c = cos(a.w), sn = sin(a.w);
      positionLocal.assign(vec3(x.mul(c).add(z.mul(sn)), pl.y, x.negate().mul(sn).add(z.mul(c))).add(a.xyz));
    }, 'void') as unknown as () => void;
    const mm = shadowMat as unknown as { setupPosition: (builder: unknown) => unknown };
    const setup = mm.setupPosition.bind(shadowMat);
    mm.setupPosition = (builder: unknown) => { lay(); return setup(builder); };
  }
  const SH_PER = 3;
  const sA = new InstancedBufferAttribute(new Float32Array(COUNT * SH_PER * 4), 4).setUsage(DynamicDrawUsage);
  const sB = new InstancedBufferAttribute(new Float32Array(COUNT * SH_PER * 4), 4).setUsage(DynamicDrawUsage);
  const shGeo = new InstancedBufferGeometry();
  shGeo.index = decal.index;
  shGeo.setAttribute('position', decal.attributes.position);
  shGeo.setAttribute('uv', decal.attributes.uv);
  shGeo.setAttribute('sA', sA);
  shGeo.setAttribute('sB', sB);
  shGeo.instanceCount = 0;
  const shadows = new Mesh(shGeo, shadowMat);
  shadows.name = 'wyoming riders shadows';
  shadows.frustumCulled = false;
  shadows.renderOrder = ctx.order.ground + 2;
  shadows.visible = false;
  group.add(shadows);

  // ---- the riders' instances: a slot per drawn rider, shared by the seven parts' geometries (one buffer each)
  // iA: east-west x, up, north-south z (the group's frame), heading; iB: slope, the clip's phase 0..1, rider index
  /** each rider's station now: on the trail, place, heading, slope, the clip's phase (THE STAND: a stand row's place
   *  as a phase past 1, rows PHASES + 2i and the next, blended) */
  const st = Array.from({ length: COUNT }, () => ({ on: false, slab: false, at: new Vector3(), yaw: 0, pitch: 0, clip: 0 }));
  const iA = new InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(DynamicDrawUsage);
  const iB = new InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(DynamicDrawUsage);
  const meshes: Mesh[] = [];
  const geos: InstancedBufferGeometry[] = [];
  const textures: Texture[] = [];
  const materials: MeshBasicNodeMaterial[] = [];
  let triangles = 0;
  let unit = 0.0879;
  let stride = 0.91;
  let ready = false;
  // (the story's: the walk's bone rows on the CPU, the seat's bone and his seat's point in its bind)
  let seatBone = 0, boneCount = 0;
  let boneData: Float32Array | null = null;
  let seatBind: Vector3 | null = null;
  /** THE IDLE baked (the file's skeleton has a neck, a tail and a pelvis; ?idle=off: the stand held still) */
  let idle = false;
  /** his rider drawn (1) .. out (0) */
  let jackShown = 1;
  const loaded = takeFile().then((buf) => new GLTFLoader().parseAsync(buf, '/_islands/wyoming/')).then((gltf) => {
    const ex = (gltf.asset?.extras ?? {}) as { unit_m?: number; stride_m_per_clip_s?: number; triangles?: number };
    unit = ex.unit_m ?? unit;
    stride = ex.stride_m_per_clip_s ?? stride;
    triangles = ex.triangles ?? 0;
    const clip = gltf.animations[0] as AnimationClip;
    const src: Record<string, SkinnedMesh> = {};
    gltf.scene.traverse((m) => { if ((m as SkinnedMesh).isSkinnedMesh) src[m.name] = m as SkinnedMesh; });
    const bones = bakeWalk(gltf.scene, clip, unit, src.horse, src.rider, WALK_OLD, path ? st.map((_, i) => haltPhase(i)) : []);
    seatBone = bones.seat;
    boneData = bones.data;
    boneCount = bones.bones;
    seatBind = bones.seatAt;
    idle = bones.idle && QUERY?.get('idle') !== 'off';
    const dress = dressTexture();
    textures.push(bones.tex, dress);
    const mats = makeMaterials(light, e0, n0, src, bones.tex, dress, door);
    for (const [name, parts] of DRAWS) {
      const mat = mats[name];
      const g = partGeometry(parts.filter((n) => src[n]).map((n) => src[n]), iA, iB);
      const mesh = new Mesh(g, mat);
      mesh.name = `wyoming riders ${name}`;
      mesh.frustumCulled = false;
      mesh.renderOrder = ctx.order.ground + 3;
      mesh.visible = false;
      group.add(mesh);
      meshes.push(mesh);
      geos.push(g);
      materials.push(mat);
    }
    // the source meshes and their own materials are done with
    for (const sm of Object.values(src)) { sm.geometry.dispose(); (sm.material as { dispose?: () => void }).dispose?.(); }
    ready = true;
  }).catch((e) => { console.warn('wyoming: the riders did not load', e); });

  // ---- every frame
  const p0: [number, number] = [0, 0], p1: [number, number] = [0, 0], p2: [number, number] = [0, 0];
  const SA = sA.array as Float32Array, SB = sB.array as Float32Array;
  /** a shadow's height of origin (m), length, width, which */
  const SHADOWS: [number, number, number, number][] = [[0, 2.5, 0.9, 0], [0.95, 2.4, 0.95, 1], [1.9, 0.75, 0.6, 2]];
  const vp = new Vector3();
  const slots: number[] = [];
  let lastTime = Number.NaN;
  let lastSig = -1;
  let onSlab = 0;
  let drawn = 0;
  let sent = 0;
  let held: number | null = null;
  const hx = ctx.slab.width / 2 + REACH, hz = ctx.slab.depth / 2 + REACH;
  /** a rider's sphere against the camera's view (its four side planes, from the view space; a margin on the fov) */
  const inView = (p: Vector3): boolean => {
    const cam = ctx.camera;
    vp.set(p.x, p.y + 1.2, p.z).applyMatrix4(group.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
    if (vp.z > REACH) return false;
    const d = -vp.z;
    const ty = Math.tan((cam.fov * Math.PI) / 360) * 1.1 / cam.zoom, tx = ty * cam.aspect;
    return Math.abs(vp.y) <= d * ty + REACH * Math.hypot(1, ty) && Math.abs(vp.x) <= d * tx + REACH * Math.hypot(1, tx);
  };
  const place = (time: number): void => {
    const lead = (((s0 + SPEED * time) % cycle) + cycle) % cycle;
    // (the story: the path's metres, its walk's clock and speed; the stand's blend once halted)
    const tau = path ? path.tau(time) : time;
    const v = path ? path.speed(time) : SPEED;
    const stand = path ? Math.min(0.999, Math.max(0, (time - path.tHalt - STAND_AT) / STAND_S)) : 0;
    const standK = stand * stand * (3 - 2 * stand);
    const sun = ctx.sunDirection;
    const sy = Math.max(0.15, sun.y);
    const sx = -sun.x / sy, sz = -sun.z / sy; // the ground's offset of a shadow, per metre of height
    onSlab = 0;
    for (let i = 0; i < COUNT; i++) {
      const r = st[i];
      const s = path ? along(time, i) : lead - i * SPACING - 0.6 * Math.sin(time * 0.05 + i * 1.7);
      r.on = path ? true : s > 0 && s < L;
      r.slab = false;
      if (r.on) {
        if (path) { path.at(s, p0, i); path.at(s - 1.1, p1, i); path.at(s + 1.1, p2, i); }
        else { at(s, p0); at(s - 1.1, p1); at(s + 1.1, p2); }
        const x = p0[1] - n0, z = p0[0] - e0;
        const hb = ground(p1[0], p1[1]), hf = ground(p2[0], p2[1]);
        const dx = p2[1] - p1[1], dz = p2[0] - p1[0];
        r.at.set(x, (hb + hf) / 2, z);
        r.yaw = Math.atan2(dx, dz);
        r.pitch = Math.atan2(hf - hb, Math.hypot(dx, dz));
        // the walk on the ground covered: clip seconds = metres / the clip's stride per clip second
        r.clip = (((s / stride + ((i * 0.37) % 1)) % 1) + 1) % 1;
        // (halted: the stand's rows, PHASES + STAND_ROWS i blended toward the next by the stand; then THE IDLE)
        if (path && time > path.tHalt) {
          const u = time - path.tHalt - STAND_AT - STAND_S;
          r.clip = (PHASES + STAND_ROWS * i + (u > 0 && idle ? idleRow(i, u) : standK)) / PHASES;
        }
        vp.copy(r.at).applyMatrix4(group.matrixWorld);
        r.slab = Math.abs(vp.x) < hx && Math.abs(vp.z) < hz;
        // (THE SOUND: the world place, the clip's phase and its rate, d/dt of s over the stride)
        heard.p[i * 3] = vp.x; heard.p[i * 3 + 1] = vp.y; heard.p[i * 3 + 2] = vp.z;
        heard.v[i * SOUND_K] = r.clip;
        heard.v[i * SOUND_K] = r.clip % 1;
        heard.v[i * SOUND_K + 1] = path ? (v * (1 - 0.03 / SPEED * Math.cos(tau * 0.05 + i * 1.7))) / stride : (SPEED - 0.03 * Math.cos(time * 0.05 + i * 1.7)) / stride;
      }
      heard.on[i] = r.slab && group.visible ? 1 : 0;
      if (!r.slab) continue;
      // the shadows: contact under the hooves, the body's thrown off by the sun from 1 m up, the rider's from 1.9 m
      for (const [hgt, len, wid, k] of SHADOWS) {
        const j = (onSlab * SH_PER + k) * 4;
        const x = r.at.x + sx * hgt, z = r.at.z + sz * hgt;
        const stretch = 1 + Math.hypot(sx, sz) * (k === 0 ? 0 : 0.35);
        SA[j] = x; SA[j + 1] = ground(z + e0, x + n0) + 0.12; SA[j + 2] = z; SA[j + 3] = r.yaw;
        // (his rider's own shadow goes with him out of the draw: jack-ride.ts lays his)
        const w = k === 2 && i === JACK && path ? jackShown : 1;
        SB[j] = wid * stretch * w; SB[j + 1] = len * w; SB[j + 2] = k; SB[j + 3] = 0;
      }
      onSlab++;
    }
    heard.t = time;
    heard.at = performance.now();
    shGeo.instanceCount = onSlab * SH_PER;
    shadows.visible = onSlab > 0;
    if (onSlab > 0) { sA.needsUpdate = true; sB.needsUpdate = true; sent += onSlab * SH_PER * 32; }
  };
  const fill = (n: number): void => {
    const A = iA.array as Float32Array, B = iB.array as Float32Array;
    for (let k = 0; k < n; k++) {
      const r = st[slots[k]];
      A[k * 4] = r.at.x; A[k * 4 + 1] = r.at.y; A[k * 4 + 2] = r.at.z; A[k * 4 + 3] = r.yaw;
      B[k * 4] = r.pitch; B[k * 4 + 1] = r.clip; B[k * 4 + 2] = slots[k]; B[k * 4 + 3] = slots[k] === JACK && path ? 1 - jackShown : 0;
    }
    iA.needsUpdate = true;
    iB.needsUpdate = true;
    sent += n * 32;
  };
  const show = (n: number): void => {
    for (let k = 0; k < meshes.length; k++) { geos[k].instanceCount = n; meshes[k].visible = n > 0; }
  };
  const frame = (_dt: number, t: number): void => {
    // (the screen door: on over the flight's first FADE_IN of progress, off over the flight back's last; eased)
    const k = Math.min(1, ctx.descent / FADE_IN);
    door.value = k * k * (3 - 2 * k);
    islandT = held ?? o.frozen ?? t;
    if (!ready) return;
    const time = led ?? islandT + jumpBy;
    const moved = time !== lastTime;
    sent = 0;
    group.updateMatrixWorld();
    if (moved) { lastTime = time; place(time); }
    // who is drawn: on the slab and in the view
    ctx.camera.updateMatrixWorld();
    slots.length = 0;
    let sig = 0; // (which riders are drawn, a bit each)
    if (onSlab > 0) for (let i = 0; i < COUNT; i++) if (st[i].slab && inView(st[i].at)) { slots.push(i); sig |= 1 << i; }
    if (sig !== lastSig || (moved && slots.length > 0)) {
      if (slots.length > 0) fill(slots.length);
      show(slots.length);
      lastSig = sig;
    }
    drawn = slots.length;
  };
  let islandT = 0;
  // ---- THE STORY's hand for jack-ride.ts
  const ONE = new Vector3(1, 1, 1), AX = new Vector3(1, 0, 0), AY = new Vector3(0, 1, 0);
  const qY = new Quaternion(), qX = new Quaternion(), mSeat = new Matrix4(), vEnd = new Vector3();
  /** a station's frame in the world: the group's, the place, the heading about y, the slope about x (-pitch), as the
   *  skinner sets a rider on its place */
  const frameOf = (p: Vector3, yaw: number, pitch: number, out: Matrix4): Matrix4 => {
    qY.setFromAxisAngle(AY, yaw).multiply(qX.setFromAxisAngle(AX, -pitch));
    return out.compose(p, qY, ONE).premultiply(group.matrixWorld);
  };
  /** rider i's station at story seconds t (the story's end unless given: place, heading, slope), as place() puts it */
  const endStation = (i: number, out: Vector3, t = storyEnd): { yaw: number; pitch: number } => {
    const s = along(t, i);
    path!.at(s, p0, i); path!.at(s - 1.1, p1, i); path!.at(s + 1.1, p2, i);
    const hb = ground(p1[0], p1[1]), hf = ground(p2[0], p2[1]);
    const dx = p2[1] - p1[1], dz = p2[0] - p1[0];
    out.set(p0[1] - n0, (hb + hf) / 2, p0[0] - e0);
    return { yaw: Math.atan2(dx, dz), pitch: Math.atan2(hf - hb, Math.hypot(dx, dz)) };
  };
  const story: RideStory | null = path ? {
    path,
    end: storyEnd,
    clock: () => led ?? islandT + jumpBy,
    jack: (horse, seat) => {
      const r = st[JACK];
      if (!ready || !boneData || !seatBind || !r.on) return false;
      frameOf(r.at, r.yaw, r.pitch, horse);
      // (the seat's bone on the rider's phase, its two rows blended as the skinner blends them)
      const f = r.clip * PHASES, r0 = Math.floor(f), w = f - r0, r1 = r0 < PHASES ? (r0 + 1) % PHASES : r0 + 1;
      const e = mSeat.elements, a = (r0 * boneCount + seatBone) * 16, b = (r1 * boneCount + seatBone) * 16;
      for (let k = 0; k < 16; k++) e[k] = boneData[a + k] * (1 - w) + boneData[b + k] * w;
      e[3] = e[7] = e[11] = 0; e[15] = 1;
      seat.copy(seatBind).applyMatrix4(mSeat);
      return true;
    },
    jackAtEnd: (horse) => {
      if (!ready) return false;
      const { yaw, pitch } = endStation(JACK, vEnd);
      frameOf(vEnd, yaw, pitch, horse);
      return true;
    },
    jackAt: (t, horse) => {
      if (!ready) return false;
      const { yaw, pitch } = endStation(JACK, vEnd, t);
      frameOf(vEnd, yaw, pitch, horse);
      return true;
    },
    setJack: (v) => {
      if (v === jackShown) return;
      jackShown = v;
      // (this frame's draw too: the file's hook runs before jack-ride's, so without it the file's rider and his figure
      // were both in the saddle for a frame, or one frame of neither; a capture held on ?t= showed it)
      if (ready && Number.isFinite(lastTime)) {
        place(lastTime);
        if (slots.length > 0) fill(slots.length);
      }
      lastSig = -1;
      lastTime = Number.NaN;
      ctx.requestFrame();
    },
    seen: (end = false) => {
      ctx.camera.updateMatrixWorld();
      for (let i = 0; i < COUNT; i++) {
        if (end) endStation(i, vEnd);
        if ((end || st[i].on) && inView(end ? vEnd : st[i].at)) return true;
      }
      return false;
    },
    seenAt: (t) => {
      ctx.camera.updateMatrixWorld();
      for (let i = 0; i < COUNT; i++) {
        endStation(i, vEnd, t);
        if (inView(vEnd)) return true;
      }
      return false;
    },
    jumpToEnd: (to = storyEnd) => {
      jumpBy = Math.max(jumpBy, Math.max(storyEnd, to) - islandT);
      if (led !== null) led = Math.max(led, storyEnd, to);
      ctx.requestFrame();
    },
    jumpTo: (to) => {
      jumpBy = to - islandT;
      if (led !== null) led = to;
      ctx.requestFrame();
    },
    lead: (to) => {
      if (to === null) {
        if (led !== null) jumpBy = led - islandT;
        led = null;
      } else led = to;
      ctx.requestFrame();
    },
  } : null;
  // (the hook's own time, for checks: stats().hookMs, its mean since the last read)
  let hookSum = 0, hookN = 0;
  const offFrame = ctx.onFrame((dt, t) => { const a = performance.now(); frame(dt, t); hookSum += performance.now() - a; hookN++; });
  // every part drawn in the reveal's unseen compile: whatever is in view then, at least one instance of each part,
  // and the shadows (folded to nothing when no rider is on the slab)
  const offCompile = ctx.forCompile(() => {
    if (!ready) return;
    const shadowsWere = shadows.visible;
    if (onSlab === 0) { SA.fill(0, 0, 4); SB.fill(0, 0, 4); sA.needsUpdate = true; sB.needsUpdate = true; shGeo.instanceCount = 1; }
    shadows.visible = true;
    if (drawn > 0) return () => { shadows.visible = shadowsWere; };
    const was = slots.slice();
    slots.length = 0;
    slots.push(0);
    if (!st[0].on) st[0].at.set(0, 0, 0);
    fill(1);
    show(1);
    return () => {
      slots.length = 0;
      slots.push(...was);
      lastSig = -1;
      lastTime = Number.NaN;
      show(0);
      shadows.visible = shadowsWere;
      ctx.requestFrame();
    };
  });
  // the first frame's places before the reveal
  loaded.then(() => frame(0, 0));

  return {
    object: group,
    loaded: loaded.then(() => {}),
    where: (i) => (st[i]?.on ? st[i].at.clone() : null),
    hold: (t) => { held = t; ctx.requestFrame(); },
    story,
    stats: () => {
      const hookMs = hookN ? Math.round((hookSum / hookN) * 1e4) / 1e4 : 0;
      hookSum = 0; hookN = 0;
      return { horses: COUNT, onSlab, drawn, triangles: triangles * drawn, sentBytes: sent, hookMs, trailM: Math.round(L), cycleS: Math.round(cycle / SPEED) };
    },
    dispose: () => {
      offFrame();
      offCompile();
      dropSource('riders');
      decal.dispose();
      shGeo.dispose();
      shadowMat.dispose();
      for (const g of geos) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}

/** The walk baked: the clip by its own mixer at PHASES phases of its cycle, each phase a row of every bone's matrix
 *  (bone world x its inverse bind, in the horse's own frame at true size) as four RGBA texels, its columns. The first
 *  three columns' fourth values (unread by the skinning) carry the rider's upper body's displacement at the crown on
 *  that phase, the same in every bone's: the seat's roll and pitch about their mean over the cycle, countered, so the
 *  body above the seat stays upright while the seat goes with the horse's back; ?walk=old, the sway until round eight. */
function bakeWalk(scene: Group, clip: AnimationClip, unit: number, horse: SkinnedMesh, rider: SkinnedMesh | undefined, old: boolean, halts: number[]): { tex: DataTexture; bones: number; data: Float32Array; seat: number; seatAt: Vector3 | null; idle: boolean } {
  const root = new Group();
  root.add(scene);
  scene.scale.setScalar(unit);
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(clip).play();
  const sk = horse.skeleton;
  const nb = sk.bones.length;
  const rows = PHASES + STAND_ROWS * halts.length;
  const data = new Float32Array(nb * 16 * rows);
  // (THE STAND: the hooves, the four lowest of the bones with no bone below them, and each one's leg, the bones up
  // from it to where the skeleton branches; each hoof's height on every phase)
  scene.updateMatrixWorld(true);
  const leaves = sk.bones.filter((b) => !b.children.some((c) => (c as Bone).isBone));
  const hy = (b: Bone): number => new Vector3().setFromMatrixPosition(b.matrixWorld).y;
  const hooves = leaves.sort((a, b) => hy(a) - hy(b)).slice(0, 4);
  const legs = hooves.map((h) => {
    const set: number[] = [];
    let b: Bone | null = h;
    while (b && b.isBone) {
      set.push(sk.bones.indexOf(b));
      const up = b.parent as Bone | null;
      if (!up || !up.isBone || up.children.filter((c) => (c as Bone).isBone).length > 1) break;
      b = up;
    }
    return set;
  });
  const hoofY = hooves.map(() => new Float64Array(PHASES));
  // the seat's bone: the one the rider's figure rides most
  let seat = 0;
  if (rider) {
    const tot = new Float64Array(nb), si = rider.geometry.attributes.skinIndex, sw = rider.geometry.attributes.skinWeight;
    for (let i = 0; i < si.count; i++) for (let j = 0; j < 4; j++) tot[si.getComponent(i, j)] += sw.getComponent(i, j);
    seat = tot.indexOf(Math.max(...tot));
  }
  const seatQ: Quaternion[] = [];
  const pv = new Vector3(), sv = new Vector3();
  for (let k = 0; k < PHASES; k++) {
    mixer.setTime(k / PHASES);
    root.updateMatrixWorld(true);
    sk.update();
    data.set(sk.boneMatrices!.subarray(0, nb * 16), k * nb * 16);
    hooves.forEach((h, j) => { hoofY[j][k] = hy(h); });
    const q = new Quaternion();
    sk.bones[seat].matrixWorld.decompose(pv, q, sv);
    seatQ.push(q);
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(scene);
  // the rider's displacement at the crown, per phase
  const mean = new Quaternion(0, 0, 0, 0);
  for (const q of seatQ) { const g = mean.dot(q) < 0 ? -1 : 1; mean.set(mean.x + g * q.x, mean.y + g * q.y, mean.z + g * q.z, mean.w + g * q.w); }
  mean.normalize().invert();
  for (let k = 0; k < PHASES; k++) {
    let dx: number, dz: number;
    if (old) {
      const ph = (k / PHASES) * Math.PI * 2;
      dx = Math.sin(ph) * SWAY_SIDE;
      dz = Math.sin(ph * 2 + 0.6) * SWAY_FORE;
    } else {
      // the seat's turn from its mean as a rotation vector w; the crown's (-w) x (0, CROWN, 0) undoes its roll and pitch
      const d = seatQ[k].clone().multiply(mean);
      if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
      const sn = Math.sqrt(Math.max(1e-12, 1 - d.w * d.w)), a = (2 * Math.acos(Math.min(1, d.w))) / sn;
      dx = d.z * a * CROWN;
      dz = -d.x * a * CROWN;
    }
    for (let b = 0; b < nb; b++) { const at = (k * nb + b) * 16; data[at + 3] = dx; data[at + 7] = 0; data[at + 11] = dz; }
  }
  // THE IDLE's rows after a horse's stood row B (B + 1 .. B + 4: the tail out, stood, the head down, the head down and
  // the tail out): each bone of the neck (or the tail) turned with the neck's root about its joint, as the stood row
  // has it, in the horse's frame there (forward from the pelvis to the neck's root, level; up; across)
  const subtree = (re: RegExp): { set: number[]; root: number } | null => {
    const set = sk.bones.map((b, k) => (re.test(b.name) ? k : -1)).filter((k) => k >= 0);
    const root = set.find((k) => !set.includes(sk.bones.indexOf(sk.bones[k].parent as Bone)));
    return set.length && root !== undefined ? { set, root } : null;
  };
  const neckSet = subtree(/neck|head/i), tailSet = subtree(/tail/i);
  const pelvisAt = sk.bones.findIndex((b) => /pelvis/i.test(b.name));
  const idleOn = !!neckSet && !!tailSet && pelvisAt >= 0 && halts.length > 0;
  const bindAt = sk.boneInverses.map((m) => new Vector3().setFromMatrixPosition(new Matrix4().copy(m).invert()));
  const mT = new Matrix4(), mG = new Matrix4(), mR = new Matrix4(), vA = new Vector3(), vB = new Vector3();
  /** joint b's place in the row at `at` (its bind place by the bone's matrix, the crown columns out of it) */
  const jointAt = (at: number, b: number, out: Vector3): Vector3 => {
    mT.fromArray(data, at + b * 16);
    mT.elements[3] = mT.elements[7] = mT.elements[11] = 0;
    return out.copy(bindAt[b]).applyMatrix4(mT);
  };
  /** the bones of `set` in the row at `at` turned by `deg` about `axis` through joint `root` (as the row has it) */
  const turn = (at: number, sub: { set: number[]; root: number }, axis: Vector3, deg: number): void => {
    jointAt(at, sub.root, vA);
    mG.makeTranslation(vA.x, vA.y, vA.z).multiply(mR.makeRotationAxis(axis, (deg * Math.PI) / 180)).multiply(mT.makeTranslation(-vA.x, -vA.y, -vA.z));
    for (const b of sub.set) {
      const o = at + b * 16;
      const c3 = data[o + 3], c7 = data[o + 7], c11 = data[o + 11];
      mT.fromArray(data, o);
      mT.elements[3] = mT.elements[7] = mT.elements[11] = 0;
      mT.premultiply(mG).toArray(data, o);
      data[o + 3] = c3; data[o + 7] = c7; data[o + 11] = c11;
    }
  };
  /** the rider's crown moved by (across, forward) in a row: every bone's crown columns, as the walk's sway is */
  const sway = (at: number, dx: number, dz: number): void => {
    for (let b = 0; b < nb; b++) { data[at + b * 16 + 3] += dx; data[at + b * 16 + 11] += dz; }
  };
  const idleRows = (d: Float32Array, B: number, row: number, i: number): void => {
    for (let k = 1; k <= 4; k++) d.copyWithin(B + k * row, B, B + row);
    if (!idleOn) return;
    // (the horse's frame in the stood row: forward, level; up; across)
    jointAt(B, pelvisAt, vA);
    jointAt(B, neckSet!.root, vB);
    const fwd = new Vector3(vB.x - vA.x, 0, vB.z - vA.z).normalize();
    const up = new Vector3(0, 1, 0);
    const across = new Vector3().crossVectors(up, fwd).normalize();
    // (the nod's sign: the head's joint lower)
    const head = neckSet!.set[neckSet!.set.length - 1];
    const y0 = jointAt(B, head, vA).y;
    const T = B + row, H = B + 3 * row, HT = B + 4 * row;
    turn(H, neckSet!, across, IDLE_NOD);
    const nod = jointAt(H, head, vA).y < y0 ? 1 : -1;
    if (nod < 0) { d.copyWithin(H, B, B + row); turn(H, neckSet!, across, -IDLE_NOD); }
    const side = i % 2 ? 1 : -1;
    turn(H, neckSet!, up, side * IDLE_TURN);
    d.copyWithin(HT, H, H + row);
    turn(T, tailSet!, fwd, -side * IDLE_TAIL);
    turn(HT, tailSet!, fwd, side * IDLE_TAIL);
    // (the rider: a little across with the swish, forward with the head)
    const sx = across.x * IDLE_SWAY[0] * side, sz = across.z * IDLE_SWAY[0] * side;
    const fx = fwd.x * IDLE_SWAY[1], fz = fwd.z * IDLE_SWAY[1];
    sway(T, sx, sz);
    sway(H, fx, fz);
    sway(HT, fx - sx, fz - sz);
  };
  // THE STAND: for each halted horse, its phase as the shader blends it (row A), and the same with each leg that is
  // off the ground there (its hoof over 2 cm above its lowest) at its own mid-stance, the middle of its planted run
  // (row B)
  const row = nb * 16;
  const mid = hoofY.map((y) => {
    const lo = Math.min(...y);
    let best = 0, bestN = 0;
    for (let k = 0; k < PHASES; k++) {
      let n = 0;
      while (n < PHASES && y[(k + n) % PHASES] - lo < 0.01) n++;
      if (n > bestN) { bestN = n; best = (k + Math.floor(n / 2)) % PHASES; }
    }
    return { lo, at: best };
  });
  halts.forEach((p, i) => {
    const f = p * PHASES, r0 = Math.floor(f) % PHASES, r1 = (r0 + 1) % PHASES, w = f - Math.floor(f);
    const A = (PHASES + STAND_ROWS * i) * row, B = A + row;
    for (let e = 0; e < row; e++) data[A + e] = data[r0 * row + e] * (1 - w) + data[r1 * row + e] * w;
    data.copyWithin(B, A, A + row);
    hoofY.forEach((y, j) => {
      const now = y[r0] * (1 - w) + y[r1] * w;
      if (now - mid[j].lo < 0.02) return;
      for (const b of legs[j]) for (let e = 0; e < 16; e++) {
        // (the bone's matrix at the leg's mid-stance; the rider's crown columns kept as row A has them)
        if (e === 3 || e === 7 || e === 11) continue;
        data[B + b * 16 + e] = data[mid[j].at * row + b * 16 + e];
      }
    });
    idleRows(data, B, row, i);
  });
  // his seat's point in the bind (the story: jack-ride.ts): the middle of the rider's figure where its hips sit on the
  // saddle, the vertices the seat's bone carries 0.06 to 0.16 m over its lowest, within 0.16 m of the middle
  let seatAt: Vector3 | null = null;
  if (rider) {
    const g = rider.geometry.clone().applyMatrix4(rider.bindMatrix);
    const pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const m = new Matrix4().fromArray(data, seat * 16);
    const v = new Vector3(), sum = new Vector3(), bind = new Vector3();
    let lo = Infinity;
    const onSeat: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      let ws = 0;
      for (let j = 0; j < 4; j++) if (si.getComponent(i, j) === seat) ws += sw.getComponent(i, j);
      if (ws < 0.9) continue;
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      if (Math.abs(v.x) > 0.16) continue;
      onSeat.push(i);
      lo = Math.min(lo, v.y);
    }
    let n = 0;
    for (const i of onSeat) {
      v.fromBufferAttribute(pos, i);
      const y = v.clone().applyMatrix4(m).y;
      if (y < lo + 0.06 || y > lo + 0.16) continue;
      bind.add(v);
      n++;
    }
    if (n > 0) seatAt = sum.copy(bind).multiplyScalar(1 / n);
    g.dispose();
  }
  const tex = new DataTexture(data, nb * 4, rows, RGBAFormat, FloatType);
  tex.minFilter = tex.magFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return { tex, bones: nb, data, seat, seatAt, idle: idleOn };
}

/** Every rider's coat and dress (linear), a row per rider, a texel per KEYS entry. */
function dressTexture(): DataTexture {
  const W = KEYS.length;
  const data = new Float32Array(W * RIDERS.length * 4);
  RIDERS.forEach((d, i) => {
    const c = COATS[i % COATS.length];
    const v = (rgb: RGB, w = 0): number[] => [...lin(rgb), w];
    const row: Record<Key, number[]> = {
      cBody: v(c.body, c.paint), cPoints: v(c.points, c.pointShare), cSocks: [...c.socks], cMane: v(c.mane, c.blaze),
      rSkin: v(d.skin), rShirt: v(d.shirt), rJeans: v(d.jeans), rBoots: v(d.boots), rHat: v(d.hat ?? [0, 0, 0]), rHair: v(d.hair),
      flags: [d.hat ? 1 : 0, d.tail ? 1 : 0, d.long ? 1 : 0, d.glasses ? 1 : 0],
      rOver: v(d.over?.colour ?? [0, 0, 0], d.over ? (d.over.kind === 'vest' ? 1 : 2) : 0),
      rPlaid: v(d.plaid?.[0] ?? [0, 0, 0], d.plaid?.[1] ?? 0), rOPlaid: v(d.over?.plaid?.[0] ?? [0, 0, 0], d.over?.plaid?.[1] ?? 0),
      flags2: [d.short ? 1 : 0, d.woman ? 1 : 0, 0, 0],
    };
    KEYS.forEach((k, j) => data.set(row[k], (i * W + j) * 4));
  });
  const tex = new DataTexture(data, W, RIDERS.length, RGBAFormat, FloatType);
  tex.minFilter = tex.magFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** A part's geometry for the instanced draw: its vertices in the bind's frame (the bind matrix applied), its joints
 *  and weights as floats, the vertex's part (its index in parts: aPart, or COLOR_0's w where every part has COLOR_0,
 *  which keeps the rider's draw at WebGPU's eight vertex buffers with its TEXCOORD_0), and the shared per-rider
 *  attributes. */
export function partGeometry(parts: SkinnedMesh[], iA: InstancedBufferAttribute, iB: InstancedBufferAttribute): InstancedBufferGeometry {
  const inColour = parts.every((sm) => !!sm.geometry.attributes.color);
  const list = parts.map((sm, k) => {
    const c = sm.geometry.clone();
    c.applyMatrix4(sm.bindMatrix);
    const si = c.attributes.skinIndex, sw = c.attributes.skinWeight;
    const J = new Float32Array(si.count * 4), Wt = new Float32Array(sw.count * 4);
    for (let i = 0; i < si.count; i++) for (let j = 0; j < 4; j++) { J[i * 4 + j] = si.getComponent(i, j); Wt[i * 4 + j] = sw.getComponent(i, j); }
    c.deleteAttribute('skinIndex');
    c.deleteAttribute('skinWeight');
    c.setAttribute('aJoint', new BufferAttribute(J, 4));
    c.setAttribute('aWeight', new BufferAttribute(Wt, 4));
    if (inColour) {
      const col = c.attributes.color;
      const out4 = new Float32Array(col.count * 4);
      for (let i = 0; i < col.count; i++) { out4[i * 4] = col.getX(i); out4[i * 4 + 1] = col.getY(i); out4[i * 4 + 2] = col.getZ(i); out4[i * 4 + 3] = k; }
      c.setAttribute('color', new BufferAttribute(out4, 4));
    } else c.setAttribute('aPart', new BufferAttribute(new Float32Array(si.count).fill(k), 1));
    return c;
  });
  const g = list.length === 1 ? list[0] : mergeGeometries(list);
  if (!g) throw new Error(`the parts ${parts.map((p) => p.name).join(', ')} do not merge`);
  const out = new InstancedBufferGeometry();
  out.index = g.index;
  for (const name of ['position', 'normal', 'uv', 'color', 'aJoint', 'aWeight', 'aPart']) if (g.attributes[name]) out.setAttribute(name, g.attributes[name]);
  out.setAttribute('iA', iA);
  out.setAttribute('iB', iB);
  out.instanceCount = 0;
  return out;
}

/** The vertex stage of every part: skin by the baked walk at the rider's phase (the two phases either side, blended),
 *  fold the hat (part 1) and the ponytail (part 2) away for a rider without them (fold), then set it on the rider's place. */
function skinner(bones: DataTexture, dress: DataTexture, fold: boolean): () => void {
  return Fn(() => {
    const A = attribute('iA', 'vec4') as N, B = attribute('iB', 'vec4') as N;
    const f = (B.y as N).mul(PHASES).toVar() as N;
    const r0 = floor(f).toVar() as N, w = f.sub(r0).toVar() as N;
    // (THE STAND's rows, past the walk's: blended with the next row, not round the cycle)
    const r1 = select(r0.lessThan(PHASES - 0.5), mod(r0.add(1), PHASES), r0.add(1)).toVar() as N;
    const J = attribute('aJoint', 'vec4') as N, Wt = attribute('aWeight', 'vec4') as N;
    const p = positionLocal.toVar() as N, n = normalLocal.toVar() as N;
    const P0 = vec3(0).toVar() as N, P1 = vec3(0).toVar() as N, Nn = vec3(0).toVar() as N;
    const col = (j: N, k: number, r: N): N => textureLoad(bones, ivec2(vec2(j.add(k + 0.25), r.add(0.25)))) as N;
    let sway: N = null;
    for (const c of ['x', 'y', 'z', 'w']) {
      const j = (J[c] as N).mul(4).toVar() as N, wt = Wt[c] as N;
      const a0 = col(j, 0, r0), a1 = col(j, 1, r0), a2 = col(j, 2, r0), a3 = col(j, 3, r0);
      const b0 = col(j, 0, r1), b1 = col(j, 1, r1), b2 = col(j, 2, r1), b3 = col(j, 3, r1);
      // (the rider's displacement at the crown on the two phases: every bone's texels carry it, the first joint's read)
      if (fold && c === 'x') sway = mix(vec3(a0.w, a1.w, a2.w), vec3(b0.w, b1.w, b2.w), w);
      P0.addAssign(a0.xyz.mul(p.x).add(a1.xyz.mul(p.y)).add(a2.xyz.mul(p.z)).add(a3.xyz).mul(wt));
      P1.addAssign(b0.xyz.mul(p.x).add(b1.xyz.mul(p.y)).add(b2.xyz.mul(p.z)).add(b3.xyz).mul(wt));
      Nn.addAssign(mix(a0.xyz, b0.xyz, w).mul(n.x).add(mix(a1.xyz, b1.xyz, w).mul(n.y)).add(mix(a2.xyz, b2.xyz, w).mul(n.z)).mul(wt));
    }
    let sp = mix(P0, P1, w) as N;
    if (fold) {
      // the upper body kept upright over the seat (bakeWalk; ?walk=old: the sway until round eight), by COLOR_0's g:
      // 0 at the seat to 1 at the crown
      sp = sp.add(sway.mul((attribute('color', 'vec4') as N).y));
      const row = (B.z as N).add(0.25);
      const flags = textureLoad(dress, ivec2(vec2(float(KEYS.indexOf('flags') + 0.25), row))) as N;
      const over = textureLoad(dress, ivec2(vec2(float(KEYS.indexOf('rOver') + 0.25), row))) as N;
      const part = (attribute('color', 'vec4') as N).w;
      // the parts (DRAWS' rider): the figure, the hat, the ponytail, the over-layer, long hair, sunglasses, the reins
      const keep = select(part.lessThan(0.5), float(1), select(part.lessThan(1.5), flags.x, select(part.lessThan(2.5), flags.y,
        select(part.lessThan(3.5), step(0.5, over.w), select(part.lessThan(4.5), flags.z, select(part.lessThan(5.5), flags.w, float(1)))))));
      // (his rider out of the file's draw, the story: iB.w 1, folded; between, the material's screen door)
      sp = sp.mul(keep).mul(step(B.w as N, 0.999));
    }
    // the rider's place: the slope about x (Euler YXZ, x = -pitch), then the heading about y, then the station
    const ca = cos((B.x as N).negate()), sa = sin((B.x as N).negate()), cy = cos(A.w), sy = sin(A.w);
    const rot = (v: N): N => {
      const y1 = v.y.mul(ca).sub(v.z.mul(sa)), z1 = v.y.mul(sa).add(v.z.mul(ca));
      return vec3(v.x.mul(cy).add(z1.mul(sy)), y1, v.x.negate().mul(sy).add(z1.mul(cy)));
    };
    positionLocal.assign(rot(sp).add(A.xyz));
    normalLocal.assign(normalize(rot(Nn)));
  }, 'void') as unknown as () => void;
}

/** How much of a rider's fragment is kept: 1, or during a descent (door above 0) 0 inside FADE_NEAR of the eye rising
 *  to 1 at FADE_FAR. */
const nearEye = (door: N): N => mix(float(1), smoothstep(FADE_NEAR, FADE_FAR, length(positionWorld.sub(cameraPosition))), door);
/** The screen door on a part's colour: the fragment dropped where the dither on the pixel is above what is kept. */
const screenDoor = (door: N, colour: N, keep: N = float(1)): N => Fn(() => {
  If(nearEye(door).mul(keep).lessThan(interleavedGradientNoise(screenCoordinate.xy).clamp(0.02, 0.98)), () => {
    Discard();
  });
  return colour;
})();

function makeMaterials(L: Light, e0: number, n0: number, src: Record<string, SkinnedMesh>, bones: DataTexture, dressTex: DataTexture, door: N): Record<string, MeshBasicNodeMaterial> {
  // a rider's coat or dress, read by its index (iB.z, constant over an instance)
  const per = (k: Key): N => {
    const rid = (attribute('iB', 'vec4') as N).z;
    return textureLoad(dressTex, ivec2(vec2(float(KEYS.indexOf(k) + 0.25), rid.add(0.25))));
  };
  const P = vec3(positionWorld.z.add(e0), positionWorld.x.add(n0), positionWorld.y);
  const nW = normalize(normalWorld) as N;
  const nReal = vec3(nW.z, nW.x, nW.y);
  const lit = (albedo: N): N => screenDoor(door, albedo.mul(lightOn(L, P, nReal, float(1))));
  const mapOf = (name: string, raw: boolean): Texture | null => {
    const t = (src[name]?.material as { map?: Texture } | undefined)?.map ?? null;
    if (t && raw) { t.colorSpace = NoColorSpace; t.needsUpdate = true; }
    if (t) t.anisotropy = 4;
    return t;
  };
  // the two bodies (a file with the woman's figure): after the skinner, the parts of the body a rider does not have are
  // folded to a point, and the woman's hat, over-layer and sunglasses by her flags as the skinner folds the man's
  const twoBodies = !!src.rider_f;
  const bodyFold = Fn(() => {
    const part = (attribute('color', 'vec4') as N).w;
    const woman = (per('flags2') as N).y, flags = per('flags') as N, over = per('rOver') as N;
    const isMan = MAN_ONLY.map((k) => part.sub(k).abs().lessThan(0.5)).reduce((a: N, b: N) => a.or(b));
    const own = select(part.lessThan(WOMAN_FROM + 0.5), float(1), select(part.lessThan(WOMAN_FROM + 1.5), flags.x,
      select(part.lessThan(WOMAN_FROM + 2.5), step(0.5, over.w), flags.w)));
    const keep = select(part.lessThan(WOMAN_FROM - 0.5), select(isMan, float(1).sub(woman), float(1)), woman.mul(own));
    positionLocal.assign(positionLocal.mul(keep));
  }, 'void') as unknown as () => void;
  const skinned = (m: MeshBasicNodeMaterial, fold: boolean): void => {
    const place = skinner(bones, dressTex, fold);
    const mm = m as unknown as { setupPosition: (builder: unknown) => unknown };
    const setup = mm.setupPosition.bind(m);
    mm.setupPosition = (builder: unknown) => {
      place();
      if (fold && twoBodies) bodyFold();
      return setup(builder);
    };
  };
  const out: Record<string, MeshBasicNodeMaterial> = {};

  // the coat
  {
    const m = new MeshBasicNodeMaterial();
    m.name = 'wyoming riders coat';
    const tex = mapOf('horse', true);
    const T = (tex ? texture(tex, uv()) : vec3(0.5, 0, 0)) as N;
    const detail = clamp(T.x.mul(2), 0.35, 1.6);
    const white = T.y, pink = T.z;
    const col = attribute('color', 'vec4') as N;
    const down = col.x, legId = col.y, face = col.z;
    const cBody = per('cBody'), cPoints = per('cPoints'), cSocks = per('cSocks'), cMane = per('cMane');
    const WHITE = vec3(0.62, 0.6, 0.56);
    let a: N = cBody.xyz;
    a = mix(a, WHITE, white.mul(cBody.w));
    a = mix(a, vec3(0.55, 0.3, 0.28), pink.mul(cBody.w));
    // the points: black from the hoof over the knee and hock
    a = mix(a, cPoints.xyz, smoothstep(0.0, 0.25, down).mul(cPoints.w));
    // socks: white up the lower leg as far as each leg's own
    const sock = select(legId.lessThan(0.25), cSocks.x, select(legId.lessThan(0.5), cSocks.y, select(legId.lessThan(0.75), cSocks.z, cSocks.w)));
    a = mix(a, WHITE, smoothstep(float(1).sub(sock).sub(0.05), float(1).sub(sock).add(0.05), down).mul(step(0.01, legId)).mul(step(0.01, sock)));
    // a blaze down the face
    a = mix(a, WHITE, smoothstep(0.3, 0.6, face).mul(cMane.w));
    // the hooves' horn
    a = mix(a, vec3(0.05, 0.045, 0.04), smoothstep(0.88, 0.95, down));
    // a summer coat's sheen (round eight): a soft highlight of the sun on the hair, where the coat faces half way
    // between the sun and the eye, so the muscles' form shows in sun; none in a cloud's shadow
    const vW = normalize(cameraPosition.sub(positionWorld)) as N;
    const hR = normalize(vec3(vW.z, vW.x, vW.y).add(L.U.sun));
    const sheen = pow(max(dot(nReal, hR), 0), 10).mul(max(dot(nReal, L.U.sun), 0)).mul(L.air.deck(P).a).mul(SHEEN);
    m.colorNode = screenDoor(door, max(a.mul(detail), vec3(0.01)).mul(lightOn(L, P, nReal, float(1))).add(L.U.sunE.mul(sheen)));
    skinned(m, false);
    out.horse = m;
  }
  // the mane and tail: their strands as alpha
  {
    const m = new MeshBasicNodeMaterial({ side: DoubleSide, alphaTest: 0.35 });
    m.name = 'wyoming riders mane';
    const tex = mapOf('hair', true);
    const strand = (tex ? (texture(tex, uv()) as N).x : float(1)) as N;
    m.colorNode = lit((per('cMane') as N).xyz.mul(float(0.65).add(strand.mul(0.5))));
    m.opacityNode = strand;
    skinned(m, false);
    out.hair = m;
  }
  // the tack: the saddle's leather and the bridle's, each its own texture (by the vertex's part)
  {
    const m = new MeshBasicNodeMaterial();
    m.name = 'wyoming riders tack';
    const leather = (name: string): N => { const tex = mapOf(name, false); return tex ? (texture(tex, uv()) as N).xyz : vec3(0.2, 0.1, 0.05); };
    m.colorNode = lit(select((attribute('aPart', 'float') as N).lessThan(0.5), leather('saddle'), leather('bridle')));
    skinned(m, false);
    out.tack = m;
  }
  // the riders: COLOR_0 r the kind / 16 (pipeline/wyoming_riders.py KIND), b the sun's share under a hat's brim;
  // TEXCOORD_0 metres round and along a part, for the shirts' plaid
  {
    const C = attribute('color', 'vec4') as N;
    const kind = C.x.mul(16).round();
    const rSkin = per('rSkin'), rShirt = per('rShirt'), rJeans = per('rJeans'), rBoots = per('rBoots'), rHat = per('rHat'), rHair = per('rHair');
    const rOver = per('rOver'), rPlaid = per('rPlaid'), rOPlaid = per('rOPlaid'), flags = per('flags'), flags2 = per('flags2');
    const dist = length(positionWorld.sub(cameraPosition));
    // the plaid: bands across and along a 6.5 cm check, crossings full; beyond 5 m eased to its mean (no shimmer)
    const q = uv().div(0.065);
    const band = (x: N): N => smoothstep(0.27, 0.33, fract(x).sub(0.5).abs());
    const check = mix(band(q.x).add(band(q.y)).mul(0.5), float(0.38), smoothstep(5, 12, dist));
    const shirtC = mix(rShirt.xyz, rPlaid.xyz, check.mul(rPlaid.w));
    const overC = mix(rOver.xyz, rOPlaid.xyz, check.mul(rOPlaid.w));
    const sleeveC = select(rOver.w.greaterThan(1.5), overC, shirtC);
    const forearmC = select(flags2.x.greaterThan(0.5), rSkin.xyz, sleeveC);
    // the face's features go into the skin with distance (a pixel or two beyond 20 m)
    const feat = smoothstep(9, 22, dist);
    const eyeC = mix(vec3(0.012, 0.01, 0.009), rSkin.xyz, feat);
    const browC = mix(rHair.xyz.mul(0.5), rSkin.xyz, feat);
    const lipC = mix(rSkin.xyz.mul(vec3(0.72, 0.5, 0.48)), rSkin.xyz, feat);
    // (round eight's eyes: the iris dark, kind 9; the white round it, kind 15)
    const whiteC = mix(vec3(0.62, 0.6, 0.56), rSkin.xyz, feat);
    const cols: N[] = [rSkin.xyz, shirtC, rJeans.xyz, rBoots.xyz, rHat.xyz, rHair.xyz, overC, sleeveC, forearmC, eyeC, browC, lipC,
      vec3(0.01, 0.01, 0.012), vec3(0.06, 0.028, 0.012), rHat.xyz.mul(0.3), whiteC];
    let dress: N = cols[cols.length - 1];
    for (let k = cols.length - 2; k >= 0; k--) dress = select(kind.lessThan(k + 0.5), cols[k], dress);
    // the brim's shade on the face, the neck and the hair: only under a hat
    const sun = mix(float(1), C.z, flags.x);
    const rein = select(kind.greaterThan(12.5).and(kind.lessThan(13.5)), float(1).sub(smoothstep(REIN_NEAR, REIN_FAR, dist)), float(1));
    const m = new MeshBasicNodeMaterial();
    m.name = 'wyoming riders rider';
    m.colorNode = screenDoor(door, dress.mul(lightOn(L, P, nReal, sun)), rein.mul(float(1).sub((attribute('iB', 'vec4') as N).w)));
    skinned(m, true);
    out.rider = m;
  }
  return out;
}
