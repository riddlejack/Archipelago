// Sand to sea island: the cape alive (November 6; Jack, November 5, late night, reviewing Mallorca: "it would be
// awesome if during the day ... there was the occasional car driving down the straight or down the windy road";
// "cars were parked all over when I was there"; "there should definitely be people kind of standing in the
// lighthouse area. It wasn't abandoned when I was there"; "the second that the person goes into the island, a cyclist
// should start from maybe the very edge or the very top of the hill and start cycling down"; his words in
// docs/ideation/2026-11-05-launch-day-recording-and-site-review.verbatim.md, section 9).
//
// WHAT. On the Ma-2210's last 1.7 km (road.ts's graded chain, a station a metre from the land cut to the lighthouse's
// car park):
//  - THE TRAFFIC: five small hatchbacks (life-models.ts) on one ten-minute cycle, each coming in over the land cut,
//    down the climb, over the top (station 243, 201 m), down the hairpins and up the last rise to the lighthouse, where
//    it finds the car park full and turns round in three moves at the road's end, and goes back the way it came and
//    out over the cut; about three are on the island at a time, spaced two minutes apart so none catches another.
//    They drive on the right, at a car's pace for each bend (the bend's radius from the road's own heading: at most
//    2.2 m/s2 across, 41 km/h on the straights, 1.2 m/s2 up to speed and 1.8 down, so they slow to about 15 km/h for
//    the hairpins), their brake lamps lit while they slow. A car that comes up behind the cyclist, another car going
//    down or one turning round at the end drops in 10 to 12 m behind it and follows at its pace (on the last climb a
//    queue forms behind him, as it does there), and makes the time up beyond the cut; the cyclist does the same behind a
//    car. Worked out each frame on the CPU: a lag a mover, five numbers sent up only when one changes (THE FOLLOWING).
//  - THE CYCLIST: one rider on a road bike, from the top of the hill (station 243) at the moment the visitor comes
//    onto the island (the intro film's hand-over, or the island's first frame without one) down the hairpins at a
//    cyclist's pace (to 45 km/h on the steep straights, about 16 km/h in the hairpins, freewheeling down and pedalling
//    on the flat and the last climb at 15 to 20 km/h), about three and a half minutes to the lighthouse, where he
//    pulls in beside the car park and stops, his left foot down on the road and the bike leaned onto it (THE STOP:
//    until November 6 he sat on it standing upright, both feet on the pedals). He leans into the bends (the lean of
//    a turn at his speed). Once. He is one of the crowd's figures (life-rider.ts; since November 6, in place of a
//    rider of boxes with a cube for a head): seated, the hands on the bars, in a jersey, shorts and a helmet, his legs
//    on the cranks by twelve frames of the rig mixed by the crank's angle, the cranks and pedals turned with them, and
//    a thirteenth, stopped, mixed in as he slows to stop. The bike's wheels turn with the way he has come.
//  - THE PARKED CARS: where OpenStreetMap has the parking (way 53922775, the car park, 28 places, the road's last 80 m
//    and its spur along the house's south-west side; way 1033772604, a parking lane of 10 on the road's loop below it)
//    and, as overflow, along the last hairpins' verges: half on the asphalt's edge and half on the verge, as cars
//    park on that road, on the ground as it is there (each sits on its outer wheels' ground; a verge steeper than a
//    car could stand on, a parapet, a terrace wall or the end's turning room is no place). Filled like a full
//    evening: most of the car park and the lane, some of the verges.
//  - THE PEOPLE: on the lighthouse's terraces (lighthouse-plan.json): at the balustrades of the house's terrace and the
//    walk below it, looking out, at the viewpoints OpenStreetMap marks, by the café (node 4680436189, outdoor
//    seating), and a few strolling up and down the terraces and stopping at either end: the Holy Cities crowd's
//    figures, dressed for the evening and walking (THE PEOPLE, below).
// All the motion is worked out once at the build, on the CPU (about a millisecond: the trips are stepped at 20 Hz),
// and baked into one float texture (the road's stations, and each mover's way along it four times a second); the
// vertex stage plays it back from the clock, as the gulls do (../touches/gulls.ts): a held clock shows the same
// moment, and each frame sends four numbers. The people's strolls and strides are worked out in the vertex stage from
// their two ends. The cars and the cyclist about 35,000 triangles in four draws (the 34 cars 29,000 of them: a car is
// about 860; the bike about 4,000, its rider about 2,000); the people in three more (THE PEOPLE).
//
// THE LOOK. Flat-shaded low-poly bodies under the island's own light (the standard material under its sun, fill and
// dome, the cliffs' shadows on them; the cape's share of the sky and its warm bounce, as the road's), coloured per
// instance: the cars mostly white, silver and grey as a rental fleet is, a few dark, a few colours. Each stands on a
// dark pad inside its outline (the shade under it; the bike on a soft shade of its own, THE BIKE'S SHADE). The people
// are under the same light (THE PEOPLE). The parked
// cars and the standing people cast their shadows into the island's maps (they do not move); the moving ones cast
// none (a moving caster would redraw the maps: light.ts, the movers' map, fits a team, not a road); the strollers lay
// soft shadows of their own on the ground.
// The cars' paint, glass and lamp lenses are glossy (carLook): a clear coat reflects the sky, so a dark car shows its
// shape by the sky on its roof, bonnet, shoulders and glass and not as a black slab (the island's environment is the
// dome at a tenth of its strength, DAY.env, which the standard material's own reflection takes too faintly to show).
// Added as light in the material: Schlick's fresnel of what the reflected direction sees (the dome over the horizon,
// at half its colour; under it the far horizon, the land and the road), with the sun (capeDaylight), the paint's own
// colour less what the coat takes. The fleet's paints are dealt in their shares (paintDealer).
//
// THE PEOPLE (November 6; the bar the Australia lookout's tourists, ../australia/lookout.ts THE PEOPLE). The Holy
// Cities crowd's MakeHuman figures (CC0): pipeline/sand_to_sea_people.py copies sixteen of them, the eight bodies at
// rest and with a phone held up, into /_islands/sand-to-sea/people.bin (840 KB), fetched here; the people are built
// the moment it arrives (45 to 140 ms in the headless checks), and the reveal waits for it (ctx.hold), so nothing is
// made at the intro's hand-over. life-people.ts dresses them (for 17 degrees and the wind at 7 pm in April: jackets and fleeces, jeans
// and chinos, three t-shirts, a pair of shorts, two caps, sunglasses on a third of them, from the island's seed after
// every place is drawn) and bakes them the Australia lookout's way: every person placed, turned, scaled and coloured
// on the CPU into one geometry a level of detail, near (about 1,500 triangles a figure), mid (400), low (150) and far
// (the crowd's one shape a pose, 58), one level of each group drawn at a time by the camera's distance to the
// nearest of its people (40, 140 and 520 m; 20, 80 and 320 at the governor's tiers 3 and 4; lifted under max detail),
// every level drawn once in the reveal's compile. The bodies are spread over the eight; four in ten of those
// standing hold a phone up to the sea or the lighthouse.
//  - The standing: at the balustrades with their toes 3 cm short of the plinth (a parapet's coping over a cliff), at
//    the viewpoints 0.7 m clear of every terrace wall; the crowd's head turn and weight shift on each one's own rates
//    (on the island's clock: the descent's time-lapse would spin them); cast into the shadow map. The two on the open
//    ground at OpenStreetMap's west viewpoint follow the ground's height as cdlod.ts's finer windows round the camera
//    come and go (as much as half a metre; the map drawn again when they move).
//  - The strollers: from the `rest` figures, all in one draw a level, each in its own frame, walked in the vertex stage
//    (life-people.ts, THE WALK: the legs about the hips, the shins about the knees, the feet kept level, the body
//    lowered by the stance leg's angle); their way 0.6 m clear of the walls and 0.9 m of everyone standing, its ends
//    1.4 m from the other strollers', A to B and back in each way's own time at 1.25 m/s, up to pace and down over
//    0.8 s, a pause of 3 to 9 s and the turn at each end. Not in the shadow map
//    (they move); a soft contact shadow under each and one thrown away from the sun (its length the body's height at
//    the sun's elevation, at most 4 m, fading as the sun's direct light goes), wyoming/riders.ts's way, one instanced
//    draw.
// Twenty-eight people at the island's seed (the car park's three strollers find no way between its parked cars, the
// café's third no room: info().placedAt), about
// 42,000 triangles near, 11,300 mid, 4,200 low, 1,600 far, in three draws (the standing, the strollers and their
// shadows).
//
// THE TIME-LAPSE (Jack: "when the animation plays, the time-lapse can play at the same speed, but it should be cars
// zipping down because it was basically their headlights"). The descent (descent-seam.ts) is a time-lapse from the
// evening to the night in 6.5 s; here the life's clock runs with it: from 0.18 to 0.5 of the descent four minutes go
// by (to about 115 times as fast), the cars' headlamps and tail lamps come on as the sun goes, and the moving cars
// and the strollers dissolve between 0.4 and 0.5, where the trails' zipping heads take over (descent-seam.ts, THE
// ZIPPING CARS). The flight back plays it backwards.
//
// THE LEAVING (November 7, M8; Jack: "by the time that happens, we're speeding up the time so that it's later at
// night, and all the cars parked on the road had vanished at that point, as you can see in the photo ... So we need to
// have those cars drive off"). His photograph has no car parked. In the descent the parked cars leave one by one, from
// 0.03 to 0.40 of it: each starts its engine (its lamps on, the brake lamps lit), pulls out onto the lane going down
// (one facing up turns round where it stood in three moves, or drives up to the road's end and turns there as the
// traffic does, or first backs up a metre and a half for room), and drives down the road and out over the land cut. Its
// own clock speeds up as the time-lapse does (12 times as fast as it pulls out, about 160 two seconds on), so each
// pull-out reads and then the car zips off; the last is off the island by 0.75, before the night's dark closes. The
// order is a shuffle, each car started at the first moment its outline, while it is slow enough to be seen as a car,
// crosses no other's, leaving or parked (so a car boxed in by the one in front waits for it to go): worked out at the
// build, about 20 ms. Everything is a function of the descent's progress, so a held descent shows the same cars and
// the flight back parks them again. Their shadows go with them (the descent draws the maps every frame).
// `?carsleave=old`: they stay through the descent, as until November 7. __capeLife.leaveAt(p) holds it at a progress
// from anywhere (null: the descent's own); info().leaving has the starts.
//
// THE TRAIL CAR (November 7, Jack's review of the leaving: "it'd be great if we could redo the lighting animation so
// that it's a car driving down, obviously sped up, which creates the illumination on the trail ... all the cars were
// gone, except for one or two that were at the top of the lighthouse, and then the one car basically drove down"). The
// two cars deepest in the car park stay (his photograph's white cars by the house); the highest of the rest whose way
// out is clear of them is the trail car; every other parked car leaves as above, earlier (starts from 0.03 to 0.38,
// all over the land cut by 0.49). At 0.49 the trail car's lamps come on (its brake lamps lit as it starts), it pulls
// out on its own clock (ten times as fast) and then speeds up by the 2.5th power of the time since, over the cut at
// 0.78, so the whole trail holds before the dark closes. Its lamps draw the long exposure (descent-seam.ts: its lane lit from where it came into it down to it), and
// where it stood its red flare stays, as the exposure kept its brake lamps (the red bloom by the house in 20250406-013).
// `?trail=old`: none of this (every car leaves by 0.72, the trails as before). info().leaving.trail has its numbers.
//
// THE HAND-OVER. The intro film was recorded without any of this. At its hand-over (page/intro.ts: the rig unlocked)
// all of it dissolves in over 0.9 s, on top of the film's own 0.5 s cross-fade, and the cyclist starts. On an island
// opened without the film (the lab, another island's arrow) it is there from the first frame.
//
// SOUND. The moving cars and the cyclist are one source in ../touches/sources.ts, 'cape-traffic': items 0 to 7 the
// cars (five by default; ?cars=), 8 the cyclist, each with its speed (m/s) and heading (radians from +z toward +x),
// written in the frame hook only while a sound listens; an item is on while it is on the island, shown and not
// dissolved by the descent.
//
// Switches: ?traffic=off (the cars, parked and moving, and the cyclist), ?carsleave=old (the parked cars stay through
// the descent), ?people=off, or ?touches=off; ?cars=<n> moving
// cars (0 to 8); ?cyclist=<s> starts the cyclist that many seconds into his ride (?ridestop=old his stop as it was
// until November 6, creeping the last half metre on his planted foot), ?lifeAt=<s> puts the life's own clock
// (the cars and the strollers) s ahead of the island's (for looking; ?t= holds both); ?carcoat=<k> scales the cars'
// coat reflection and ?carsat=<k> the share of the sky's colour in it (for looking). At the governor's floor
// (?floorshed=touches) the moving ones stand down; the parked cars and the standing people stay. window.__capeLife (the
// lab and the checks): info() (counts, the build's cost, where each mover is, the cyclist's ride, how many people each
// place took, the figures' triangles by level and the level shown), people() (each person: where now, figure, clothes,
// the ground under them, how far from a wall), where() (each mover's
// place and heading now), and lab({ life, ride }) (from the next frame the life's clock reads `life` and the cyclist is
// `ride` seconds into his ride, both running on).
import * as THREE from 'three/webgpu';
import {
  abs, asin, attribute, bool, cameraPosition, clamp, cos, cross, dot, float, floor, fract, int, ivec2, length, max,
  min, mix, normalize, normalLocal, normalView, normalWorld, positionLocal, positionViewDirection, positionWorld, pow,
  reflectVector, screenCoordinate, select, sin, smoothstep, sqrt, textureLoad, uniform, uniformArray, uv, vec2, vec3,
} from 'three/tsl';
import type { IslandContext } from '../types';
import { floorShedOn } from '../governor';
import { touchOn } from '../touches/switch';
import { dropSource, listening, soundSource } from '../touches/sources';
import { capeDaylight } from './cape-ground';
import { SECONDS as DESCENT_SECONDS } from './descent-seam';
import type { RoadDoc } from './road';
import { BIKE_RIG, CAR, CAR_SIZE, bikeGeometry, carGeometry, type CarModel } from './life-models';
import { RIDER_FRAMES, RIDER_STOP as STOPPED, loadRider, type RiderLook } from './life-rider';
import { KNEE_BEND, LEVELS, STEP, dressFolk, rigOf, standingLevel, strollingLevel, trianglesOf, type Placed, type Rig } from './life-people';
import { loadPeople } from '../holy-cities/people';
import plan from './lighthouse-plan.json';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface CapeLifeOptions {
  ctx: IslandContext;
  /** the road's chain in world metres (road.ts, `trails[0]`): road.json's stations, a metre apart from the land cut to
   *  the car park, each step halved on its curve (the even points are road.json's own stations) */
  road: [number, number, number][];
  /** road.json (its parapets and camber); null on an older bake */
  doc: RoadDoc | null;
  /** lighthouse-plan.json's frame to the world: x, a height in the survey's metres, z (lighthouse.ts's group) */
  fromPlan: (px: number, h: number, pz: number) => [number, number, number];
  /** the world's x, z to the plan's */
  toPlan: (x: number, z: number) => [number, number];
  /** the survey's sea over the island's (def.ts SEA): a plan height less this is the island's */
  sea: number;
  /** the lighthouse's kerbed beds in the plan's frame, [x, z, the crown's radius]: no car parks where it would keep
   *  the bed's tree out (`blocks`), so no bed stands empty under a car */
  beds?: [number, number, number][];
  /** the long exposure's light on the lighthouse, 0 to 1 (lamp2.ts, `?lamp2=1`): the people on its terraces take it too */
  exposed?: unknown;
}

export interface CapeLife {
  /** what a tree or a shrub must keep out of (world metres, the crown's radius): the parked cars, the lighthouse's
   *  house and annexes (a pine of the survey's stood in the house's south-west wall; Jack, November 5: "There's a tree
   *  poking through the side of the lighthouse") */
  blocks: (x: number, z: number, r: number) => boolean;
  info: () => Record<string, unknown>;
  /** the hand-over's dissolve, 0 to 1 (for the island's other new life: the extra gulls) */
  fade: { value: number };
  /** THE TRAIL CAR at a descent's progress (null: none, `?trail=old`): its station now, the station where it came
   *  into its lane (its lamps' streak runs from there down to it), whether it has set off */
  trail: { at: (p: number) => { s: number; laneS: number; going: boolean } } | null;
}

// ---- the numbers
/** the cycle every moving car keeps (s): one period for all, so their spacing holds for ever */
const CYCLE = 600;
/** where the cars turn round: the road's end along the house's south-west side (station), and their lanes' offset */
const TURN_AT = 1668, LANE = 1.3;
/** off the island: beyond the land cut (stations below 0 are the chain's first heading, straight on) */
const OFF = -45;
/** the cyclist: from the top of the hill (the chain's highest station) to where he pulls in, his line, and where he stops */
const RIDE_FROM = 243, RIDE_TO = 1656, RIDER_LINE = 1.9, RIDER_STOP = 3.9;
/** THE STOP: the speeds (m/s) between which he turns his cranks to the stopped frame's, and between which he puts his
 *  left foot down and the bike leans onto it (life-rider.ts RIDER_STOP, here STOPPED) */
const STOP_EASE = [3.5, 1.6] as const, STOP_FOOT = [1.6, 0.4] as const;
/** THE STOP's last metre and a half: from the last speed over STOP_IN m/s he brakes evenly to stand still at RIDE_TO.
 *  (Until November 6 the road's speed limit for a stop, looked up half a metre ahead, reached 0 half a metre short of
 *  it, so he crept the last 0.5 m at drive()'s floor of 0.25 m/s, his left foot already down below 0.4 m/s and
 *  sliding along the road with him; ?ridestop=old.) Now his foot is fully down 6 cm from where he stops. */
const STOP_IN = 2.0;
/** the texture's samples: four a second, at most a row's width */
const TW = 2048, TEX_DT = 0.3;
/** the step the trips are worked out at, s */
const SIM_DT = 0.1;
/** the time-lapse in the descent: how much of the life's time goes by from DESCENT_LAPSE[0] to [1] of it */
const LAPSE_S = 240, DESCENT_LAPSE = [0.18, 0.5] as const, DESCENT_GONE = [0.4, 0.5] as const;
/** the hand-over's dissolve, ms */
const FADE_MS = 900;
/** THE LEAVING (M8, Jack's review of November 7): the parked cars' drive-off in the descent. The cars start one by one
 *  between these two progresses, all on one clock (leaveClock): LEAVE_R0 times as fast as life through the departures,
 *  then faster by the cube of the time since, so each pull-out reads and then they all zip off down the road with the
 *  time-lapse, keeping their order and gaps, and are over the land cut by 0.72, before the night's dark closes. Their
 *  starts are worked out in the life's seconds so that no car's outline crosses another's, leaving or parked. */
const LEAVE_P = [0.03, 0.46] as const, LEAVE_R0 = 16;
/** THE TRAIL CAR (Jack's review of November 7: "a car driving down, obviously sped up, which creates the illumination
 *  on the trail"): the parked cars but three leave earlier, starting from LEAVE_P_TRAIL[0] to [1] and all over the cut
 *  by LEAVE_OFF_TRAIL; then the one car pulls out of the top of the car park at TRAIL_P[0] and is over the cut at
 *  TRAIL_P[1], its own clock TRAIL_R times as fast through its pull-out and then quicker by TRAIL_POW of the time since;
 *  two stay in the car park, and where it stood its red flare stays (the long exposure kept its brake lamps as it
 *  started: the red bloom by the house in his photograph 20250406-013) */
/** its pace (proxy walk 3's pick, approved November 7): its run down the hairpins in sight slower, about 0.9 s from
 *  under way to the foot of the frame where it was 0.6 s, the hold after it still a second: it starts a little earlier
 *  (the others gone a little sooner for it), is over the cut later, and its rise is steeper, putting its speed into
 *  the road out of sight (`?trailspeed=old` today's; `?trailstart=`, `?trailend=`, `?trailpow=` for looking) */
const _tq = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
const TRAIL_SPEED_OLD = _tq.get('trailspeed') === 'old';
const TRAIL_P = [TRAIL_SPEED_OLD ? 0.49 : Number(_tq.get('trailstart') ?? 0.46), TRAIL_SPEED_OLD ? 0.78 : Number(_tq.get('trailend') ?? 0.82)] as const,
  TRAIL_R = 10, TRAIL_POW = TRAIL_SPEED_OLD ? 2.5 : Number(_tq.get('trailpow') ?? 3.5), CAR_PARK_FROM = 1598, STAYS = 2;
const LEAVE_P_TRAIL = [0.03, 0.38] as const, LEAVE_OFF_TRAIL = TRAIL_P[0], LEAVE_OFF_OLD = 0.72;
/** THE TRAIL CAR's red flare where it stood (`?tailglow=` for looking; 0 none) */
const TAIL_GLOW = Number(typeof location !== 'undefined' ? new URLSearchParams(location.search).get('tailglow') ?? 1 : 1);
/** the sound's source (SOUND): eight cars' slots and the cyclist's, two values an item (speed, heading) */
const SOUND_N = 9, SOUND_K = 2;
/** the people's figures (life-people.ts), their levels of detail by the camera's distance to the nearest of them (m:
 *  near within, mid within, low within, else far; nearer at the governor's tiers 3 and 4), and the strollers' thrown
 *  shadow's longest (m) */
const PEOPLE_URL = `${((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/sand-to-sea/people.bin`;
const RIDER_URL = `${((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/sand-to-sea/rider.bin`;
const PEOPLE_LEVELS = [40, 140, 520], PEOPLE_LEVELS_LOW_TIER = [20, 80, 320], SHADOW_MAX = 7;
/** the cape's share of the sky's light and its warm bounce (road.ts, cape-ground.ts) */
const SKY_SHARE = 0.7, BOUNCE: [number, number, number] = [0.1, 0.075, 0.04];
/** what a car's gloss reflects under the horizon (THE LOOK): steeply down, the road round it (road.ts ASPHALT under
 *  the cape's sun and sky, about 0.4 of its albedo); nearer the horizon the land (def.ts DAY.bounce, the light the lit
 *  sand and stone throw back up: the lower half of the island's environment); at the horizon the far land and sea
 *  (this share of the sky at the horizon in that bearing) */
const ROAD_SEEN: [number, number, number] = [0.086, 0.084, 0.075], LAND_SEEN: [number, number, number] = [0.2, 0.13, 0.07];
const FAR_SHARE = 0.55;

const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lin = (c: [number, number, number]): [number, number, number] => c.map((v) => Math.pow(v / 255, 2.2)) as [number, number, number];

/** A rental fleet in April, as a Mallorca rental lot shows it (the shares by eye, not counted): a third white, silver
 *  and grey about another third, a tenth black, then dark blue and red, and the odd colour (a light blue, an orange, a
 *  sand, a pale green); linear albedo */
const PAINTS: [number, [number, number, number]][] = [
  [34, lin([228, 228, 224])], [16, lin([160, 164, 168])], [14, lin([96, 100, 104])], [10, lin([24, 25, 28])],
  [8, lin([28, 46, 88])], [7, lin([156, 22, 24])], [4, lin([112, 150, 182])], [2, lin([206, 92, 30])], [2, lin([186, 168, 136])],
  [2, lin([150, 188, 168])],
];
/** the two cars that stay in the car park: a white and a silver (his photograph 20250406-013) */
const STAY_PAINTS: [number, number, number][] = [PAINTS[0][1], PAINTS[1][1]];
/** skin (linear; the cyclist's is the second) */
const SKINS = [[232, 196, 170], [214, 172, 140], [190, 142, 108], [150, 106, 76], [110, 76, 56]].map((c) => lin(c as [number, number, number]));
/** The fleet's paints dealt in their shares (a dealer an island): the n-th car takes the paint at fract(0.5 + n times
 *  the golden ratio's fraction) along the shares' running total, so any run of cars holds each colour near its share
 *  (drawn by chance, the seed gave the car park eleven grey cars of 29 and five white). It still takes one number of
 *  the random stream a car, so whatever is placed after keeps its place. */
const paintDealer = () => {
  const total = PAINTS.reduce((s, [w]) => s + w, 0);
  let n = 0;
  return (r: () => number) => {
    r();
    let x = ((0.5 + n++ * 0.6180339887) % 1) * total;
    for (const [w, c] of PAINTS) if ((x -= w) <= 0) return c;
    return PAINTS[0][1];
  };
};

// ---- the road as stations
interface Road { n: number; x: Float32Array; y: Float32Array; z: Float32Array; tx: Float32Array; tz: Float32Array; grade: Float32Array; kappa: Float32Array; camber: number }

function stationsOf(halved: [number, number, number][], camber: number): Road {
  // road.json's stations (road.ts halves each step: its even points), so a station here is road.json's, parapets and all
  const line = halved.filter((_, i) => i % 2 === 0);
  const n = line.length;
  const r: Road = {
    n, camber, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), tx: new Float32Array(n), tz: new Float32Array(n),
    grade: new Float32Array(n), kappa: new Float32Array(n),
  };
  line.forEach(([x, y, z], i) => { r.x[i] = x; r.y[i] = y; r.z[i] = z; });
  const head = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    const dx = r.x[b] - r.x[a], dz = r.z[b] - r.z[a], m = Math.hypot(dx, dz) || 1;
    r.tx[i] = dx / m; r.tz[i] = dz / m;
    r.grade[i] = (r.y[b] - r.y[a]) / m;
    head[i] = Math.atan2(dz, dx);
  }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 4), b = Math.min(n - 1, i + 4);
    let d = head[b] - head[a];
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    r.kappa[i] = b > a ? d / (b - a) : 0;
  }
  return r;
}

/** A station's place (s may run off either end: on along the end's heading) and its frame. */
function roadAt(r: Road, s: number) {
  const sc = Math.min(r.n - 1.001, Math.max(0, s)), j = Math.floor(sc), f = sc - j;
  const L = (a: Float32Array) => a[j] + (a[j + 1] - a[j]) * f;
  let tx = L(r.tx), tz = L(r.tz);
  const m = Math.hypot(tx, tz) || 1;
  tx /= m; tz /= m;
  return { x: L(r.x) + tx * (s - sc), y: L(r.y), z: L(r.z) + tz * (s - sc), tx, tz, grade: L(r.grade), kappa: L(r.kappa) };
}

// ---- the trips (worked out once, at 10 Hz, into plain arrays)
/** A trip's samples at SIM_DT: its station, its offset right of the chain's way, its heading from the chain's way
 *  toward its left, the cyclist's crank, its lean, the brake lamps, its speed, and whether it is on the island. */
class Track {
  s: number[] = []; off: number[] = []; th: number[] = []; aux: number[] = []; roll: number[] = []; brake: number[] = []; v: number[] = []; vis: number[] = [];
  get n() { return this.s.length; }
  /** keep the first n samples */
  cut(n: number) {
    for (const a of [this.s, this.off, this.th, this.aux, this.roll, this.brake, this.v, this.vis]) a.length = n;
  }
  push(s: number, off: number, th: number, aux: number, roll: number, brake: number, v: number, vis = 1) {
    this.s.push(s); this.off.push(off); this.th.push(th); this.aux.push(aux); this.roll.push(roll); this.brake.push(brake); this.v.push(v); this.vis.push(vis);
  }
}

/** Each station's highest speed going one way (dir) toward `end` (where it stops; null: it runs on), a bend at most
 *  `alat` across and `dec` to slow; stations from OFF to the chain's last. */
function allowed(r: Road, lim: (k: number) => number, dir: 1 | -1, end: number | null, dec: number) {
  const n = r.n - OFF, a = new Float32Array(n);
  for (let k = OFF; k < r.n; k++) a[k - OFF] = lim(k);
  if (dir > 0) {
    if (end !== null) for (let k = Math.ceil(end); k < r.n; k++) a[k - OFF] = 0;
    for (let k = r.n - 2; k >= OFF; k--) a[k - OFF] = Math.min(a[k - OFF], Math.sqrt(a[k + 1 - OFF] ** 2 + 2 * dec));
  } else {
    if (end !== null) for (let k = OFF; k <= Math.floor(end); k++) a[k - OFF] = 0;
    for (let k = OFF + 1; k < r.n; k++) a[k - OFF] = Math.min(a[k - OFF], Math.sqrt(a[k - 1 - OFF] ** 2 + 2 * dec));
  }
  return (s: number) => {
    const sc = Math.min(r.n - 1.001, Math.max(OFF, s)), k = Math.floor(sc), f = sc - k;
    return a[k - OFF] + (a[Math.min(n - 1, k + 1 - OFF)] - a[k - OFF]) * f;
  };
}

/** Driven from `from` to `to` (stations), starting at v0, stopping at `to` if `stop`: each step at SIM_DT to `emit`
 *  (its station, speed and acceleration). */
function drive(r: Road, from: number, to: number, v0: number, stop: boolean, lim: (k: number) => number, acc: number, dec: number, emit: (s: number, v: number, a: number) => void) {
  const dir: 1 | -1 = to >= from ? 1 : -1;
  const ok = allowed(r, lim, dir, stop ? to : null, dec);
  let s = from, v = v0;
  for (let guard = 0; guard < 20000; guard++) {
    const nv = Math.min(v + acc * SIM_DT, Math.max(ok(s + dir * 0.5), stop ? 0.25 : 0.5));
    const a = (nv - v) / SIM_DT;
    v = nv;
    s += dir * v * SIM_DT;
    if (dir > 0 ? s >= to - (stop ? 0.06 : 0) : s <= to + (stop ? 0.06 : 0)) break;
    emit(s, v, a);
  }
  if (stop) emit(to, 0, 0);
}

/**
 * Three moves to turn round at the road's end (a bicycle model: 2.56 m between the axles, the wheels at 26.5 degrees,
 * so a 5.1 m turn), in the road's own frame at the end: x along it, y to its left, the heading from it toward the
 * left. Forward on full left lock until it faces 80 degrees across, back on full right lock to 145, forward on left
 * lock to 180; then straight to the other lane.
 */
function threePointTurn(y0 = -LANE, yEnd = LANE, holds = [0.8, 0.9, 0.9], pace = 1) {
  const out: { x: number; y: number; th: number }[] = [];
  const R = CAR_SIZE.wheelbase / Math.tan((26.5 * Math.PI) / 180);
  let x = 0, y = y0, th = 0;
  const step = (v: number, steerLeft: boolean, until: (t: number) => boolean) => {
    for (let g = 0; g < 2000 && !until(th); g++) {
      const w = (v / R) * (steerLeft ? 1 : -1);
      th += w * SIM_DT;
      x += v * Math.cos(th) * SIM_DT;
      y += v * Math.sin(th) * SIM_DT;
      out.push({ x, y, th });
    }
  };
  const hold = (secs: number) => { for (let k = 0; k < secs / SIM_DT; k++) out.push({ x, y, th }); };
  hold(holds[0]);
  step(1.6 * pace, true, (t) => t >= (80 * Math.PI) / 180);
  hold(holds[1]);
  step(-1.2 * pace, false, (t) => t >= (145 * Math.PI) / 180);
  hold(holds[2]);
  step(1.6 * pace, true, (t) => t >= Math.PI - 0.01);
  th = Math.PI;
  // straight on toward the cut, easing into the other lane
  y0 = y;
  const m = Math.round(3 / SIM_DT);
  for (let k = 1; k <= m; k++) {
    x -= 1.6 * SIM_DT * (0.6 + k / m);
    y = y0 + (yEnd - y0) * ss(0, 1, k / m);
    out.push({ x, y, th });
  }
  return out;
}

/** A car's round trip: in over the cut, down to the end, the turn, back out (the wait is the resampling's fill). */
function carTrip(r: Road, sigma: number, kturn: { x: number; y: number; th: number }[]) {
  const lim = (k: number) => {
    if (k < 0) return 11.5 * sigma;
    const kap = Math.abs(r.kappa[Math.min(r.n - 1, k)]);
    return Math.min(11.5 * sigma, Math.sqrt((2.2 * sigma) / Math.max(kap, 1e-4)));
  };
  const T = new Track();
  drive(r, OFF, TURN_AT, 11.5 * sigma, true, lim, 1.2, 1.8, (s, v, a) => T.push(s, LANE, 0, 0, 0, a < -0.35 || v < 0.3 ? 1 : 0, v));
  for (const k of kturn) T.push(TURN_AT + k.x, -k.y, k.th, 0, 0, 0, 1.4);
  drive(r, T.s[T.n - 1], OFF, 2.0, false, lim, 1.2, 1.8, (s, v, a) => T.push(s, -LANE, Math.PI, 0, 0, a < -0.35 ? 1 : 0, v));
  return T;
}

/**
 * THE LEAVING's trip for a parked car (M8): from its place (station s0, its centre o0 right of the chain's way, facing up
 * the chain or down it) out into the lane going down (-LANE) and down the road and out over the cut, in the life's
 * seconds at SIM_DT. A car facing down pulls out (an engine's start, then steered onto the lane at a walking pace, its
 * turn no tighter than its lock); a car facing up turns round where it stood in three moves (threePointTurn: toward
 * the road's middle first, so a car on the chain's left is the mirror of one on its right). Then driven as the traffic
 * is (carTrip's bends). `aux` is how far it has come from its place, 0 to 1 over its first 1.2 m: the vertex stage
 * goes from its place's own frame (the verge's tilt) to the road's over it.
 */
function leaveTrip(r: Road, s0: number, o0: number, up: boolean, sigma: number, viaEnd = false, back = 0) {
  const lim = (k: number) => {
    if (k < 0) return 11.5 * sigma;
    const kap = Math.abs(r.kappa[Math.min(r.n - 1, k)]);
    return Math.min(11.5 * sigma, Math.sqrt((2.2 * sigma) / Math.max(kap, 1e-4)));
  };
  const T = new Track();
  let path = 0, ps = s0, po = o0, thEnd = Math.PI;
  const put = (s: number, o: number, th: number, v: number, brake = 0) => {
    path += Math.hypot(s - ps, o - po); ps = s; po = o;
    T.push(s, o, th, Math.min(1, path / 1.2), 0, brake, v);
  };
  /** out of its place onto a lane at a walking pace, going `dir` along the chain (its turn no tighter than its lock) */
  const pullOut = (dir: 1 | -1, lane: number) => {
    const R = CAR_SIZE.wheelbase / Math.tan((26.5 * Math.PI) / 180), aim = dir > 0 ? 0 : Math.PI;
    let u = s0, o = o0, th = aim, v = 0;
    for (let g = 0; g < 400; g++) {
      v = Math.min(2.5, v + 1.5 * SIM_DT);
      // steer for the lane: along the way, leaning toward the lane by a share of how far off it is
      const dov = Math.max(-0.9, Math.min(0.9, (lane - o) * 0.6));
      let want = Math.atan2(-dov, dir) - th;
      while (want > Math.PI) want -= 2 * Math.PI;
      while (want < -Math.PI) want += 2 * Math.PI;
      const most = (v * SIM_DT) / R;
      th += Math.max(-most, Math.min(most, want));
      u += v * SIM_DT * Math.cos(th);
      o += -v * SIM_DT * Math.sin(th);
      put(u, o, th, v);
      if (Math.abs(o - lane) < 0.04 && Math.abs(Math.cos(th - aim) - 1) < 2e-4) break;
    }
    // (straightened onto the lane over the next metre and a half)
    const o1 = o, th1 = th;
    for (let k = 1; k <= 6; k++) put(u + dir * k * v * SIM_DT, o1 + (lane - o1) * (k / 6), th1 + (aim - th1) * (k / 6), v);
    return v;
  };
  for (let k = 0; k < 0.6 / SIM_DT; k++) put(s0, o0, up ? 0 : Math.PI, 0, 1);
  if (back > 0) {
    // (backed up `back` m first, at a metre a second, for room to swing out past the car in front)
    const dir = up ? -1 : 1, n = Math.round(back / SIM_DT);
    for (let k = 1; k <= n; k++) put(s0 + dir * back * ss(0, 1, k / n), o0, up ? 0 : Math.PI, 1, 1);
    for (let k = 0; k < 0.3 / SIM_DT; k++) put(s0 + dir * back, o0, up ? 0 : Math.PI, 0, 1);
    s0 += dir * back;
  }
  if (up && viaEnd) {
    // up the road to its end and round there in three moves, as the traffic turns (carTrip), and back down
    const v = pullOut(1, LANE);
    drive(r, T.s[T.n - 1], TURN_AT, Math.max(1.4, v), true, lim, 1.5, 1.8, (s, vv, a) => put(s, LANE, 0, vv, a < -0.35 || vv < 0.3 ? 1 : 0));
    for (const k of threePointTurn(-LANE, LANE, [0.3, 0.5, 0.5], 1.2)) put(TURN_AT + k.x, -k.y, k.th, 1.4);
  } else if (up) {
    // (threePointTurn's frame: y to the chain's left, so y = -o; a car on the chain's left turns the mirror way)
    const mirror = o0 < 0;
    // (a driver who knows the turn: shorter stops between the moves and a little quicker in them than at the road's end)
    const turn = threePointTurn(mirror ? o0 : -o0, mirror ? -LANE : LANE, [0.2, 0.4, 0.4], 1.35);
    for (const k of turn) put(s0 + k.x, mirror ? k.y : -k.y, mirror ? -k.th : k.th, 1.4);
    thEnd = mirror ? -Math.PI : Math.PI;
  } else pullOut(-1, -LANE);
  const vEnd = T.v[T.n - 1] || 1.4;
  drive(r, T.s[T.n - 1], OFF, Math.max(1.4, vEnd), false, lim, 1.5, 1.8, (s, v, a) => put(s, -LANE, thEnd, v, a < -0.35 ? 1 : 0));
  return T;
}

/** The cyclist's ride: from the top of the hill to where he pulls in, then still. */
function ride(r: Road, oldStop = false) {
  const at = (k: number, a: Float32Array) => a[Math.min(r.n - 1, Math.max(0, Math.floor(k)))];
  const vmaxAt = (k: number) => {
    const g = at(k, r.grade);
    const byGrade = g < -0.02 ? Math.min(12.5, 7.2 + 70 * (-g - 0.02)) : g > 0.02 ? Math.max(4.2, 7.2 - 55 * (g - 0.02)) : 7.2;
    return Math.min(byGrade, Math.sqrt(2.6 / Math.max(Math.abs(at(k, r.kappa)), 1e-4)));
  };
  const T = new Track();
  let crank = 0;
  const put = (s: number, v: number, a: number) => {
    const coasting = (at(s, r.grade) < -0.03 && v > 6) || a < -0.3;
    if (!coasting) crank += ((v * SIM_DT) / 6.6) * Math.PI * 2;
    // the last eleven metres: in to the side, slowing
    const k = ss(RIDE_TO - 11, RIDE_TO, s);
    const off = RIDER_LINE + (RIDER_STOP - RIDER_LINE) * k;
    const th = -Math.atan2(((RIDER_STOP - RIDER_LINE) * 6 * k * (1 - k)) / 11, 1);
    const lean = Math.max(-0.6, Math.min(0.6, Math.atan((v * v * -at(s, r.kappa)) / 9.81)));
    T.push(s, off, th, crank, lean, 0, v);
  };
  drive(r, RIDE_FROM, RIDE_TO, 1.5, true, vmaxAt, 0.5, 2.0, put);
  if (!oldStop) {
    // (THE STOP's last metre and a half) from the last sample at STOP_IN m/s or more, an even braking to rest at RIDE_TO
    let i1 = T.n - 1;
    while (i1 > 1 && T.v[i1 - 1] < STOP_IN) i1--;
    const s1 = T.s[i1 - 1], v1 = T.v[i1 - 1], d1 = RIDE_TO - s1;
    if (d1 > 0.05 && v1 > 0) {
      const dec = (v1 * v1) / (2 * d1);
      T.cut(i1);
      for (let t = SIM_DT; v1 - dec * t > 0; t += SIM_DT) put(s1 + v1 * t - (dec * t * t) / 2, v1 - dec * t, -dec);
      put(RIDE_TO, 0, 0);
    }
  }
  // (THE STOP) as he slows from STOP_EASE[0] to STOP_EASE[1] m/s he turns the cranks (back, if that is nearer: they
  // freewheel) to where his rider's stopped frame has them, the right pedal forward and up, and keeps them there
  let iA = T.n - 1;
  while (iA > 0 && T.v[iA - 1] < STOP_EASE[0]) iA--;
  let iB = iA;
  while (iB < T.n - 1 && T.v[iB] > STOP_EASE[1]) iB++;
  const c0 = T.aux[iA], d = (((STOPPED.crank - c0) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
  for (let i = iA; i < T.n; i++) T.aux[i] = c0 + d * (i >= iB ? 1 : ss(0, 1, (i - iA) / Math.max(1, iB - iA)));
  return T;
}

/** A track resampled to the texture's rate over `period` into two rows of the texture's data (A: station, offset,
 *  heading, crank; B: lean, brake, speed, on the island); past its end, `wait` (a car beyond the cut) or its last
 *  sample, still. */
function resampleInto(T: Track, period: number, n: number, data: Float32Array, rowA: number, wait: boolean) {
  const a = rowA * TW * 4, b = a + TW * 4;
  for (let i = 0; i < n; i++) {
    const k = (i * period) / n / SIM_DT, k0 = Math.floor(k), w = k - k0;
    const o = i * 4;
    if (k0 + 1 < T.n) {
      const L = (x: number[]) => x[k0] + (x[k0 + 1] - x[k0]) * w;
      data[a + o] = L(T.s); data[a + o + 1] = L(T.off); data[a + o + 2] = L(T.th); data[a + o + 3] = L(T.aux);
      data[b + o] = L(T.roll); data[b + o + 1] = Math.max(T.brake[k0], T.brake[k0 + 1]); data[b + o + 2] = L(T.v); data[b + o + 3] = T.vis[k0];
    } else if (wait) {
      data[a + o] = OFF; data[a + o + 1] = -LANE; data[a + o + 2] = Math.PI; data[a + o + 3] = 0;
      data[b + o] = 0; data[b + o + 1] = 0; data[b + o + 2] = 0; data[b + o + 3] = 0;
    } else {
      const e = T.n - 1;
      data[a + o] = T.s[e]; data[a + o + 1] = T.off[e]; data[a + o + 2] = T.th[e]; data[a + o + 3] = T.aux[e];
      data[b + o] = 0; data[b + o + 1] = 0; data[b + o + 2] = 0; data[b + o + 3] = 1;
    }
  }
}

// ---- the lighthouse's plan: its terraces, its buildings
type Pt = [number, number];
const inPoly = (p: Pt, poly: Pt[]) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};
interface Rect { cx: number; cz: number; ux: number; uz: number; hu: number; hv: number }
/** the house and its annexes as rectangles in the plan (their long axis' bearing offset from the plan's x) */
const BUILDINGS: Rect[] = (() => {
  const h = plan.house, a = (h.bearingOffsetDeg * Math.PI) / 180;
  const out: Rect[] = [{ cx: h.cx, cz: h.cz, ux: Math.cos(a), uz: Math.sin(a), hu: h.half, hv: h.half }];
  for (const x of plan.annexes as unknown as { cx: number; cz: number; long: number; short: number; longBearingOffsetDeg: number }[]) {
    const b = (x.longBearingOffsetDeg * Math.PI) / 180;
    out.push({ cx: x.cx, cz: x.cz, ux: Math.cos(b), uz: Math.sin(b), hu: x.long / 2, hv: x.short / 2 });
  }
  return out;
})();
/** a plan point within `margin` of the house or an annex */
const inBuilding = (p: Pt, margin: number) => BUILDINGS.some((b) => {
  const dx = p[0] - b.cx, dz = p[1] - b.cz;
  const u = dx * b.ux + dz * b.uz, v = -dx * b.uz + dz * b.ux;
  return Math.abs(u) < b.hu + margin && Math.abs(v) < b.hv + margin;
});
/** A crown of radius r (metres) whose trunk is at a plan point would stand in the lighthouse's walls (cape-trees.ts's
 *  crowns are drawn up to about 1.15 times their radius: its trunk within 0.6 of it, and half a metre, of a wall). */
export const blocksBuilding = (p: Pt, r: number) => inBuilding(p, 0.5 + 0.6 * r);
/** the lighthouse's road walls (lighthouse.ts draws them from plan.roadWalls, 0.5 m thick), as plan segments */
const ROAD_WALL_SEGS: [number, number, number, number][] = ((plan as any).roadWalls ?? []).flatMap((w: { pts: number[][] }) =>
  w.pts.slice(1).map((p, i) => [w.pts[i][0], w.pts[i][1], p[0], p[1]] as [number, number, number, number]));
const CAR_WALL_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('carwall') === 'old';
/** `?bedcar=old` a car parks on a kerbed bed as before (the proxy walk, night of November 6-7: a parked car stood in an
 *  empty bed in the car park, its tree left out for the car) */
const BED_CAR_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('bedcar') === 'old';
/** a segment that crosses or lies inside a convex quadrilateral (corners in order) */
function segHitsQuad([ax, az, bx, bz]: [number, number, number, number], q: [number, number][]): boolean {
  const side = (px: number, pz: number, i: number) => {
    const [x0, z0] = q[i], [x1, z1] = q[(i + 1) % 4];
    return (x1 - x0) * (pz - z0) - (z1 - z0) * (px - x0);
  };
  const inQ = (px: number, pz: number) => {
    const s0 = side(px, pz, 0);
    return [1, 2, 3].every((i) => side(px, pz, i) * s0 >= 0);
  };
  if (inQ(ax, az) || inQ(bx, bz)) return true;
  const cross = (p: number[], r: number[], a: number[], b: number[]) => {
    const d = (r[0] - p[0]) * (b[1] - a[1]) - (r[1] - p[1]) * (b[0] - a[0]);
    if (Math.abs(d) < 1e-9) return false;
    const t = ((a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0])) / d;
    const u = ((a[0] - p[0]) * (r[1] - p[1]) - (a[1] - p[1]) * (r[0] - p[0])) / d;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1;
  };
  return [0, 1, 2, 3].some((i) => cross([ax, az], [bx, bz], q[i], q[(i + 1) % 4]));
}
const TERRACES = plan.terraces as unknown as { name: string; level: number; cap: string; poly: Pt[]; edges: { drop: number; len: number }[] }[];
/** a plan point on (or within `margin` of) a flight of the steps between the terraces, its stringers included
 *  (lighthouse.ts: from 0.2 m before its foot to 0.3 m past its head, its width and 0.32 m each side) */
const onStairs = (p: Pt, margin: number) => ((plan as unknown as { stairs?: { from: number[]; to: number[]; width?: number }[] }).stairs ?? []).some((sw) => {
  const [lx, lz] = sw.from[2] <= sw.to[2] ? sw.from : sw.to, [hx, hz] = sw.from[2] <= sw.to[2] ? sw.to : sw.from;
  const run = Math.hypot(hx - lx, hz - lz);
  if (run < 0.5) return false;
  const ux = (hx - lx) / run, uz = (hz - lz) / run, dx = p[0] - lx, dz = p[1] - lz;
  const u = dx * ux + dz * uz, v = -dx * uz + dz * ux;
  return u > -0.2 - margin && u < run + 0.3 + margin && Math.abs(v) < (sw.width ?? 2.2) / 2 + 0.32 + margin;
});
/** the terraces' walls (an edge dropping more than half a metre), as plan segments */
const WALLS: [Pt, Pt][] = TERRACES.flatMap((t) => t.edges.map((e, i) => (e.drop > 0.5 ? [t.poly[i], t.poly[(i + 1) % t.poly.length]] as [Pt, Pt] : null)).filter((w): w is [Pt, Pt] => w !== null));
/** a plan point's distance from a segment */
const segDist = (p: Pt, A: Pt, B: Pt) => {
  const ex = B[0] - A[0], ez = B[1] - A[1], ll = ex * ex + ez * ez || 1;
  const k = Math.max(0, Math.min(1, ((p[0] - A[0]) * ex + (p[1] - A[1]) * ez) / ll));
  return Math.hypot(A[0] + ex * k - p[0], A[1] + ez * k - p[1]);
};
/** how far from a plan point along a unit direction before a terrace's wall (Infinity: none) */
const toWallAlong = (p: Pt, d: Pt) => {
  let best = Infinity;
  for (const [A, B] of WALLS) {
    const ex = B[0] - A[0], ez = B[1] - A[1], den = d[0] * ez - d[1] * ex;
    if (Math.abs(den) < 1e-9) continue;
    const wx = A[0] - p[0], wz = A[1] - p[1];
    const t = (wx * ez - wz * ex) / den, u = (wx * d[1] - wz * d[0]) / den;
    if (t > 0 && u >= 0 && u <= 1) best = Math.min(best, t);
  }
  return best;
};
/** the highest terrace over a plan point: its level (survey metres), or null */
const terraceAt = (p: Pt) => {
  let best: (typeof TERRACES)[number] | null = null;
  for (const t of TERRACES) if (inPoly(p, t.poly) && (!best || t.level > best.level)) best = t;
  return best;
};

// ---- the build
export function createCapeLife(o: CapeLifeOptions): CapeLife | null {
  const { ctx } = o;
  const q = ctx.query;
  const traffic = touchOn(q, 'traffic'), people = touchOn(q, 'people');
  if ((!traffic && !people) || o.road.length < 100) return null;
  const t0 = performance.now();
  const r = stationsOf(o.road, o.doc?.camber ?? 0);
  const parapets = o.doc?.roads?.[0]?.parapets ?? { left: [], right: [] };
  /** a wall stands past this side's edge (+1 the right of the chain's way, -1 its left) near station s */
  const walled = (side: number, s: number, reach = 3) => (side > 0 ? parapets.right : parapets.left).some(([a, b]) => s + reach >= a && s - reach <= b);
  /** the ground under a world point as the island draws it there: the engine's, or a terrace's top */
  const groundAt = (x: number, z: number) => {
    const t = terraceAt(o.toPlan(x, z));
    return Math.max(ctx.heightAt(x, z), t ? t.level - o.sea : -Infinity);
  };
  const rand = rng(20250406);
  const pickPaint = paintDealer();

  // -- the moving cars and the cyclist, worked out and written into the texture: the road's stations (rows 0 and 1)
  // and two rows a mover
  const kturn = threePointTurn();
  const nCars = traffic ? Math.max(0, Math.min(8, Math.round(Number(q.get('cars') ?? 5)))) : 0;
  const NS = Math.min(TW, Math.ceil(CYCLE / TEX_DT));
  const rideT = traffic ? ride(r, q.get('ridestop') === 'old') : null;
  const rideSecs = rideT ? rideT.n * SIM_DT : 0;
  const rideN = rideT ? Math.min(TW, Math.ceil((rideSecs + 2) / TEX_DT)) : 0;
  const rows = 2 + 2 * (nCars + (rideT ? 1 : 0));
  const data = new Float32Array(TW * rows * 4);
  for (let i = 0; i < r.n; i++) {
    data.set([r.x[i], r.y[i], r.z[i], 0], i * 4);
    data.set([r.tx[i], r.tz[i], r.grade[i], r.kappa[i]], (TW + i) * 4);
  }
  const movers: { kind: 'car' | 'cyclist'; row: number; n: number; period: number; phase: number; paint: [number, number, number] }[] = [];
  for (let i = 0; i < nCars; i++) {
    const sigma = 0.9 + 0.2 * rand();
    const trip = carTrip(r, sigma, kturn);
    const dur = trip.n * SIM_DT;
    if (dur > CYCLE - 30) console.warn(`cape life: a car's trip (${Math.round(dur)} s) leaves no wait in its cycle`);
    const row = 2 + 2 * movers.length;
    resampleInto(trip, CYCLE, NS, data, row, true);
    // two minutes apart, a little uneven; a trip is about 405 s of the 600
    const phase = (i * CYCLE) / Math.max(1, nCars) + (rand() - 0.5) * 30 + 60;
    movers.push({ kind: 'car', row, n: NS, period: CYCLE, phase, paint: pickPaint(rand) });
  }
  if (rideT) {
    const row = 2 + 2 * movers.length;
    resampleInto(rideT, rideN * TEX_DT, rideN, data, row, false);
    movers.push({ kind: 'cyclist', row, n: rideN, period: rideN * TEX_DT, phase: 0, paint: lin([30, 110, 200]) });
  }
  /** a mover's sample at a fraction of its row (wrapped, or held at the ends): station, offset, speed, on the island */
  const sampleAt = (m: (typeof movers)[number], f: number, wrap: boolean) => {
    const x = wrap ? (((f % 1) + 1) % 1) * m.n : Math.min(m.n - 1.001, Math.max(0, f * m.n));
    const k0 = Math.floor(x), k1 = wrap ? (k0 + 1) % m.n : k0 + 1, w = x - k0;
    const A = m.row * TW * 4, B = A + TW * 4;
    const L = (base: number, c: number) => data[base + k0 * 4 + c] + (data[base + k1 * 4 + c] - data[base + k0 * 4 + c]) * w;
    return { s: L(A, 0), off: L(A, 1), v: L(B, 2), vis: data[B + k0 * 4 + 3] > 0.5 && data[B + k1 * 4 + 3] > 0.5 };
  };
  const tex = new THREE.DataTexture(data, TW, rows, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;

  // -- the parked cars: along the car park and the lane, and over the last hairpins' verges
  interface Parked { x: number; y: number; z: number; F: THREE.Vector3; X: THREE.Vector3; Y: THREE.Vector3; paint: [number, number, number]; s: number; o: number; up: boolean }
  const parked: Parked[] = [];
  // (the turn's sweep in the world: every sixth sample's place)
  const kturnWorld: [number, number][] = [];
  for (let i = 0; i < kturn.length; i += 6) {
    const k = kturn[i], a = roadAt(r, TURN_AT + k.x);
    const off = -k.y; // right of the chain's way
    kturnWorld.push([a.x + -a.tz * off, a.z + a.tx * off]);
  }
  const STRETCHES: { from: number; to: number; fill: number }[] = [
    { from: 1598, to: 1662, fill: 0.92 }, // the car park: the road's last stretch and its spur
    { from: 1546, to: 1597, fill: 0.85 }, // the parking lane on the loop
    { from: 1420, to: 1545, fill: 0.4 }, // the last hairpins' verges
  ];
  /** why each place along the stretches was not taken (the lab's info) */
  const passed = { walled: 0, rider: 0, empty: 0, turn: 0, building: 0, terrace: 0, steep: 0, bed: 0 };
  const tTrips = performance.now();
  if (traffic) {
    for (const st of STRETCHES) for (const side of [1, -1]) {
      for (let s = st.from + rand() * 2; s <= st.to; s += 5.4 + rand() * 0.8) {
        if (walled(side, s)) { passed.walled++; continue; }
        if (side > 0 && s > RIDE_TO - 14 && s < RIDE_TO + 6) { passed.rider++; continue; } // where the cyclist pulls in
        if (rand() > st.fill) { passed.empty++; continue; }
        const a = roadAt(r, s);
        const rx = -a.tz, rz = a.tx; // the chain's right
        const o2 = side * (2.75 + CAR_SIZE.width / 2 - 0.27);
        const cx = a.x + rx * o2, cz = a.z + rz * o2;
        if (kturnWorld.some(([x, z]) => Math.hypot(x - cx, z - cz) < 4.2)) { passed.turn++; continue; }
        // the wheels: the inner pair on the asphalt's edge, the outer on the verge; each corner's ground
        const inner = a.y - r.camber * 2.6 + 0.01;
        const outerOff = side * (2.75 + CAR_SIZE.width - 0.4);
        let gOut = -Infinity, gLo = Infinity, ok = true, why: keyof typeof passed = 'steep';
        for (const along of [-1.6, 0, 1.6]) {
          const px = a.x + rx * outerOff + a.tx * along, pz = a.z + rz * outerOff + a.tz * along;
          const g = groundAt(px, pz);
          gOut = Math.max(gOut, g); gLo = Math.min(gLo, g);
          const pp = o.toPlan(px, pz);
          if (inBuilding(pp, 0.6)) { ok = false; why = 'building'; }
          const t = terraceAt(pp);
          if (t && Math.abs(t.level - o.sea - inner) > 0.35) { ok = false; why = 'terrace'; } // a terrace's wall
        }
        if (!ok || gOut - gLo > 0.4 || Math.abs(gOut - inner) > 0.45) { passed[why]++; continue; }
        const y = (inner + gOut) / 2;
        const roll = Math.atan2((gOut - inner) * side, CAR_SIZE.width - 0.2);
        // facing the way the traffic on that side goes, now and then the other
        const facing = (side > 0 ? 1 : -1) * (rand() < 0.15 ? -1 : 1);
        const F = new THREE.Vector3(a.tx * facing, a.grade * facing, a.tz * facing).normalize();
        let X = new THREE.Vector3(F.z, 0, -F.x).normalize();
        let Y = new THREE.Vector3().crossVectors(F, X);
        // the roll toward the verge (positive: the car's left down)
        const rr = roll * facing;
        const X2 = X.clone().multiplyScalar(Math.cos(rr)).addScaledVector(Y, -Math.sin(rr));
        Y = Y.clone().multiplyScalar(Math.cos(rr)).addScaledVector(X, Math.sin(rr));
        X = X2;
        const paint = pickPaint(rand);
        // none in the lighthouse's road walls (E11's check, night of November 6-7: one stood 1.2 m into the wall at the
        // loop's parking lane; road.json's parapets do not have them): the car's outline against the walls' lines, half
        // their thickness and a margin off (after the draws above, so the other cars stay as they were); ?carwall=old
        if (!CAR_WALL_OLD) {
          const hl = CAR_SIZE.length / 2 + 0.15, hw = CAR_SIZE.width / 2 + 0.65;   // (a wall's 0.56 m coping is on the road's side of its line)
          const corner = (u: number, v: number) => o.toPlan(cx + F.x * u + X.x * v, cz + F.z * u + X.z * v);
          const box4 = [corner(hl, hw), corner(hl, -hw), corner(-hl, -hw), corner(-hl, hw)];
          if (ROAD_WALL_SEGS.some((w) => segHitsQuad(w, box4))) { passed.walled++; continue; }
        }
        // none where it would keep a kerbed bed's tree out (`blocks` below, the same reach): the bed's place is not a car
        // space (after the draws, so the other cars stay as they were); ?bedcar=old as before
        if (!BED_CAR_OLD && o.beds?.length) {
          const [px, pz] = o.toPlan(cx, cz);
          if (o.beds.some(([bx, bz, br]) => Math.hypot(bx - px, bz - pz) < 2.5 + 0.6 * br + 0.3)) { passed.bed++; continue; }
        }
        parked.push({ x: cx, y, z: cz, F, X, Y, paint, s, o: o2, up: facing > 0 });
      }
    }
  }

  // -- THE LEAVING (M8): each parked car's trip out (leaveTrip) and its start in the descent (the order, below). Its
  // own random stream, so nothing else on the island moves. `?carsleave=old`: they stay through the descent, as before.
  const leaveOn = traffic && parked.length > 0 && q.get('carsleave') !== 'old';
  /** THE TRAIL CAR (`?trail=old`: none; every parked car leaves, by 0.72, and the trails are drawn as before) */
  const trailOn = leaveOn && q.get('trail') !== 'old' && parked.filter((c) => c.s >= CAR_PARK_FROM).length > STAYS;
  const leaveWin = trailOn ? LEAVE_P_TRAIL : LEAVE_P, leaveOff = trailOn ? LEAVE_OFF_TRAIL : LEAVE_OFF_OLD;
  /** (lab) the screen speed under which a leaving car counts (m/s), and the margins round a leaving and a parked car */
  const LEAVE_SEEN = Number(q.get('leaveseen') ?? Infinity), GROW_GO = Number(q.get('leavegrow') ?? 0.3), GROW_STILL = Number(q.get('leavestill') ?? 0.1);
  const leave = { order: [] as number[], start: new Float32Array(parked.length), offAt: new Float32Array(parked.length), waited: 0, close: 0, rows: 0, forced: [] as number[], viaEnd: 0, backFirst: 0, audit: [] as number[], ms: { plan: 0, slices: 0, atOnce: 0 } };
  let leaveData: Float32Array | null = null;
  let leaveC = 0, leaveT1 = 0;
  let leaveAudit: (() => void) | null = null;
  let leaveTimer: ReturnType<typeof setTimeout> | undefined;
  /** THE LEAVING's one clock (life seconds) at a descent's progress, and back */
  const leaveClock = (pp: number) => { const t = pp * DESCENT_SECONDS; return LEAVE_R0 * t + (t > leaveT1 ? leaveC * (t - leaveT1) ** 3 : 0); };
  /** THE TRAIL CAR: which parked car, its trip, the two that stay (one lit), and its own clock's shape */
  const trail = { car: -1, way: 0, stays: [] as number[], laneK: 0, pullS: 0, rate: TRAIL_R, C: 0, trip: null as Track | null, clear: true };
  /** its clock (life seconds into its trip) at a descent's progress: 0 before TRAIL_P[0], TRAIL_R times as fast through
   *  the pull-out, then quicker by TRAIL_POW of the time since, so it is over the cut at TRAIL_P[1] */
  const trailClock = (pp: number) => {
    const t = (pp - TRAIL_P[0]) * DESCENT_SECONDS;
    if (t <= 0 || !trail.trip) return 0;
    const tp = trail.pullS / trail.rate;
    return trail.rate * t + (t > tp ? trail.C * (t - tp) ** TRAIL_POW : 0);
  };
  const leaveP = (L: number) => { let a = 0, b = 2; for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (leaveClock(m) < L) a = m; else b = m; } return Math.round(a * 1000) / 1000; };
  // (the plan is worked out after the island is built, three milliseconds at a time, not in its build, where it took
  // 50 to 140 ms of the main thread; until it lands the cars stand in their places, and if the descent comes first the
  // rest is worked out then, at once: leaveStep)
  let leaveGen: Generator<void, void, void> | null = null, leavePlanned = !leaveOn, onLeavePlanned: (() => void) | null = null;
  if (leaveOn) {
    leaveData = new Float32Array(TW * 2 * parked.length * 4);
    leave.rows = 2 * parked.length;
    leave.start.fill(1e9);
    leaveGen = (function* () {
      const lr = rng(20251107);
      // each car's ways out: in its place's way (pullOut or a turn where it stood), and for one facing up with room to
      // the road's end, up to the end and round there (taken when its own turn would cross a parked car)
      // (one pace for all, so on the lane down no car gains on the one in front)
      const sig = parked.map(() => 1);
      const ways: ReturnType<typeof leaveTrip>[][] = [];
      for (let i = 0; i < parked.length; i++) {
        const c = parked[i];
        ways.push([leaveTrip(r, c.s, c.o, c.up, sig[i]), ...(c.up && c.s < TURN_AT - 8 ? [leaveTrip(r, c.s, c.o, true, sig[i], true)] : []),
          leaveTrip(r, c.s, c.o, c.up, sig[i], false, 1.5)]);
        yield;
      }
      const way = new Int8Array(parked.length);
      // (worked out in the life's seconds: every leaving car on the one clock, ONE CLOCK below)
      const lam = (tau: number) => tau;
      // each trip's world centre at its own real seconds, 1/60 s apart, until it is beyond the cut
      const HZ = 1 / SIM_DT;
      const pathOf = (T: Track) => {
        const xs: number[] = [], zs: number[] = [], fx: number[] = [], fz: number[] = [], on: boolean[] = [], moved: boolean[] = [], fast: number[] = [];
        for (let m = 0; m < T.n; m++) {
          const k = Math.min(T.n - 1, lam(m / HZ) / SIM_DT), k0 = Math.floor(k), k1 = Math.min(T.n - 1, k0 + 1), w = k - k0;
          const sv = T.s[k0] + (T.s[k1] - T.s[k0]) * w, ov = T.off[k0] + (T.off[k1] - T.off[k0]) * w, th = T.th[k0] + (T.th[k1] - T.th[k0]) * w;
          const a = roadAt(r, sv);
          // (a car only counts while it is off its place and slow enough to be seen as a car: under LEAVE_SEEN m/s on
          // the screen's clock; faster, the time-lapse has it past in a frame or two, as the lanes' streaks are, and in
          // its lane, clear of the verges)
          const seen = T.v[k0] + (T.v[k1] - T.v[k0]) * w;
          xs.push(a.x - a.tz * ov); zs.push(a.z + a.tx * ov);
          fx.push(a.tx * Math.cos(th) + a.tz * Math.sin(th)); fz.push(a.tz * Math.cos(th) - a.tx * Math.sin(th));
          moved.push(T.aux[k0] > 0.5);
          on.push(sv > 0 && T.aux[k0] > 0.5 && seen < LEAVE_SEEN);
          fast.push(seen);
          if (k0 >= T.n - 1) break;
        }
        // (checked only until it is 60 m down the road from its place: from there every car keeps the one pace on the
        // one clock, so none gains on another)
        let nCheck = xs.length;
        for (let m = 0; m < T.n; m++) if (T.s[m] < T.s[0] - 60) { nCheck = m; break; }
        // (each checked sample's parked cars within reach of it, where they stand: overlap's own 7 m)
        const nearStart = new Int32Array(nCheck + 1), nearIdx: number[] = [];
        for (let m = 0; m < nCheck; m++) {
          nearStart[m] = nearIdx.length;
          for (let j = 0; j < parked.length; j++) if (Math.abs(parked[j].x - xs[m]) + Math.abs(parked[j].z - zs[m]) <= 7) nearIdx.push(j);
        }
        nearStart[nCheck] = nearIdx.length;
        return { xs, zs, fx, fz, on, moved, fast, nCheck, nearStart, near: Int16Array.from(nearIdx) };
      };
      const wayPaths: ReturnType<typeof pathOf>[][] = [];
      for (const w of ways) { wayPaths.push(w.map(pathOf)); yield; }
      const paths = wayPaths.map((w) => w[0]);
      /** two cars' outlines (centre, forward; CAR_SIZE grown by `grow` m all round) overlap (separating axes) */
      const HL = CAR_SIZE.length / 2, HW2 = CAR_SIZE.width / 2;
      const overlap = (ax: number, az: number, afx: number, afz: number, bx: number, bz: number, bfx: number, bfz: number, grow: number) => {
        const dx = bx - ax, dz = bz - az;
        if (Math.abs(dx) + Math.abs(dz) > 7) return false;
        const hl = HL + grow, hw = HW2 + grow;
        for (const [ux, uz] of [[afx, afz], [-afz, afx], [bfx, bfz], [-bfz, bfx]]) {
          const ra = hl * Math.abs(afx * ux + afz * uz) + hw * Math.abs(-afz * ux + afx * uz);
          const rb = hl * Math.abs(bfx * ux + bfz * uz) + hw * Math.abs(-bfz * ux + bfx * uz);
          if (Math.abs(dx * ux + dz * uz) > ra + rb) return false;
        }
        return true;
      };
      // the order: a shuffle (the car park empties through the whole of it, not last), each car started at the next
      // moment it is clear (the first of the shuffle that is; else 1/40 s later): its outline, while it is seen (above),
      // never over a leaving car's (0.3 m to spare) nor a parked one's (0.1 m), so a car whose way out is blocked by the
      // car in front waits for it to go. After 0.2 s with none clear, the one over the fewest parked cars' goes.
      const pending = parked.map((_, i) => i);
      for (let i = pending.length - 1; i > 0; i--) { const k = Math.floor(lr() * (i + 1)); [pending[i], pending[k]] = [pending[k], pending[i]]; }
      const order: number[] = [];
      const startS = new Float64Array(parked.length).fill(Infinity);
      const pf = parked.map((c) => { const m = Math.hypot(c.F.x, c.F.z) || 1; return [c.F.x / m, c.F.z / m]; });
      if (trailOn) {
        // THE TRAIL CAR: the two deepest in the car park (nearest the house) stay (his photograph's white cars there);
        // the trail car is the highest of the rest whose way out is clear of those two (one facing down first: it pulls
        // straight out); none of the three is in the shuffle
        const inPark = parked.map((_, i) => i).filter((i) => parked[i].s >= CAR_PARK_FROM).sort((a, b) => parked[b].s - parked[a].s);
        trail.stays = inPark.slice(0, STAYS);
        const clearOfStays = (P: ReturnType<typeof pathOf>) => {
          for (let m = 0; m < P.nCheck; m++) {
            if (!P.on[m]) continue;
            for (const j of trail.stays) if (overlap(P.xs[m], P.zs[m], P.fx[m], P.fz[m], parked[j].x, parked[j].z, pf[j][0], pf[j][1], GROW_STILL)) return false;
          }
          return true;
        };
        const rest = inPark.slice(STAYS);
        for (const i of [...rest.filter((i) => !parked[i].up), ...rest.filter((i) => parked[i].up)]) {
          const w = wayPaths[i].findIndex(clearOfStays);
          if (w >= 0) { trail.car = i; trail.way = w; break; }
        }
        if (trail.car < 0) { trail.car = rest[0]; trail.clear = false; }
        way[trail.car] = trail.way;
        for (const i of [...trail.stays, trail.car]) pending.splice(pending.indexOf(i), 1);
        // its trip, the moment it is in its lane going down, and its clock's shape
        const T = ways[trail.car][trail.way];
        let k = 1;
        while (k < T.n - 1 && !(T.aux[k] >= 1 && Math.abs(T.off[k] + LANE) < 0.3 && Math.cos(T.th[k]) < -0.995)) k++;
        trail.trip = T;
        trail.laneK = k;
        trail.pullS = k * SIM_DT;
        // (a pull-out longer than 0.6 s at TRAIL_R, a turn where it stood, is played quicker)
        const tTot = (TRAIL_P[1] - TRAIL_P[0]) * DESCENT_SECONDS;
        trail.rate = Math.max(TRAIL_R, trail.pullS / 0.6);
        const tp = trail.pullS / trail.rate;
        trail.C = Math.max(0, (T.n * SIM_DT + 1 - trail.rate * tTot) / (tTot - tp) ** TRAIL_POW);
      }
      const span = (leaveWin[1] - leaveWin[0]) * DESCENT_SECONDS * LEAVE_R0, step = 0.2, every = span / Math.max(1, pending.length - 1);
      /** -1: over a leaving car; else how many of its samples lie over a parked car (from `limit` on, no more counted:
       *  `limit` 1 asks only whether it is clear). Each sample looks only at the parked cars within reach of it (pathOf's
       *  near) and the cars on the move in its window (the plan cost about 70 ms at the island's load looking at every
       *  car at every sample; the order and starts are the same) */
      const clash = (i: number, t0: number, P = paths[i], limit = Infinity) => {
        let hits = 0;
        const tEnd = t0 + P.nCheck / HZ, fly: number[] = [];
        for (let j = 0; j < parked.length; j++) if (j !== i && startS[j] <= tEnd && startS[j] + paths[j].xs.length / HZ >= t0) fly.push(j);
        for (let m = 0; m < P.nCheck; m++) {
          if (!P.on[m]) continue;
          const t = t0 + m / HZ;
          for (let e = P.nearStart[m]; e < P.nearStart[m + 1]; e++) {
            const j = P.near[e];
            if (j === i) continue;
            const Q = paths[j], mj = Math.round((t - startS[j]) * HZ);
            if (startS[j] > t || !Q.moved[Math.min(mj, Q.xs.length - 1)]) {
              const c = parked[j];
              if (overlap(P.xs[m], P.zs[m], P.fx[m], P.fz[m], c.x, c.z, pf[j][0], pf[j][1], GROW_STILL) && ++hits >= limit) return hits;
            }
          }
          for (const j of fly) {
            const Q = paths[j], mj = Math.round((t - startS[j]) * HZ);
            if (startS[j] > t || mj < 0 || mj >= Q.xs.length || !Q.moved[mj] || !Q.on[mj]) continue;
            if (overlap(P.xs[m], P.zs[m], P.fx[m], P.fz[m], Q.xs[mj], Q.zs[mj], Q.fx[mj], Q.fz[mj], GROW_GO)) return -1;
          }
        }
        return hits;
      };
      let t0 = leaveWin[0] * DESCENT_SECONDS * LEAVE_R0, stuck = 0;
      for (let guard = 0; pending.length && guard < 4000; guard++) {
        yield;
        // (a car's own way first; the other where that one is not clear and it is)
        const pick = new Int8Array(pending.length);
        // (the first car with a clear way, that way; only when none has been for a while, every car's least bad)
        let k = -1;
        for (let n = 0; n < pending.length && k < 0; n++) {
          const i = pending[n];
          for (let w = 0; w < wayPaths[i].length; w++) if (clash(i, t0, wayPaths[i][w], 1) === 0) { pick[n] = w; k = n; break; }
        }
        if (k < 0 && stuck >= 8) {
          const c = pending.map((i, n) => {
            let best = -1;
            for (let w = 0; w < wayPaths[i].length; w++) {
              const h = clash(i, t0, wayPaths[i][w]);
              if (h >= 0 && (best < 0 || h < best)) { best = h; pick[n] = w; }
            }
            return best;
          });
          let best = Infinity;
          c.forEach((h, n) => { if (h > 0 && h < best) { best = h; k = n; } });
          if (k >= 0) { leave.close++; leave.forced.push(pending[k]); }
        }
        if (k < 0) { t0 += step; stuck++; leave.waited++; continue; }
        stuck = 0;
        const i = pending[k];
        way[i] = pick[k]; paths[i] = wayPaths[i][pick[k]];
        pending.splice(k, 1);
        startS[i] = t0;
        leave.start[i] = t0;
        leave.offAt[i] = t0 + paths[i].xs.length / HZ;
        order.push(i);
        t0 += every * (0.6 + 0.8 * lr());
      }
      leave.order = order;
      // ONE CLOCK: every leaving car runs on the one time-lapse, LEAVE_R0 times as fast through the departures (to
      // leaveWin[1] of the descent) and then quicker by the cube of the time since, so that the last car is over the cut
      // by leaveOff (0.72; 0.49 with THE TRAIL CAR, before it sets off); the cars keep their order and their gaps on the lane, as traffic does, only faster
      {
        const t1 = leaveWin[1] * DESCENT_SECONDS, tEnd = leaveOff * DESCENT_SECONDS, need = Math.max(...leave.offAt) + 2;
        leaveC = Math.max(0, (need - LEAVE_R0 * tEnd) / (tEnd - t1) ** 3);
        leaveT1 = t1;
      }
      // THE AUDIT: every pair of cars, leaving or still in its place, 120 times a second of the descent, outlines as
      // they are drawn (no margin, no speed let off): the frames in which any two cross (info().leaving.audit). A check,
      // not the plan: run the first time info() asks (14 ms at the island's load before)
      leaveAudit = () => {
        leaveAudit = null;
        const T1 = Math.max(...leave.offAt);
        const at = (i: number, t: number) => {
          const P = paths[i], m = Math.round((t - startS[i]) * HZ);
          if (m < 0 || !P.moved[Math.min(Math.max(m, 0), P.xs.length - 1)]) return [parked[i].x, parked[i].z, pf[i][0], pf[i][1], 1];
          if (m >= P.xs.length) return null;
          return [P.xs[m], P.zs[m], P.fx[m], P.fz[m], 0];
        };
        for (let f = 0; f < T1 * HZ; f++) {
          const t = f / HZ;
          const now = parked.map((_, i) => at(i, t));
          let hit = false;
          for (let a = 0; a < now.length && !hit; a++) for (let b = a + 1; b < now.length && !hit; b++) {
            const A = now[a], B = now[b];
            if (!A || !B || (A[4] && B[4])) continue;
            if (overlap(A[0], A[1], A[2], A[3], B[0], B[1], B[2], B[3], 0)) { hit = true; leave.audit.push(t); }
          }
        }
      };
      leave.viaEnd = way.filter((w, i) => w === 1 && ways[i].length === 3).length;
      leave.backFirst = way.filter((w, i) => w === ways[i].length - 1).length;
      // the trips into rows of their own texture (A: station, offset, heading, how far from its place; B: -, brake, speed, on)
      ways.forEach((w, i) => {
        const T = w[way[i]];
        // (the whole row: past the trip's end it holds its last sample, beyond the cut)
        resampleInto(T, TW * TEX_DT, TW, leaveData!, 2 * i, false);
      });
    })();
  }
  const leaveStep = (budget: number) => {
    if (!leaveGen) return;
    const t = performance.now();
    let done = false;
    while (!(done = leaveGen.next().done === true) && performance.now() - t < budget);
    leave.ms.plan += performance.now() - t;
    leave.ms.slices++;
    if (budget === Infinity) leave.ms.atOnce++;
    if (done) { leaveGen = null; leavePlanned = true; onLeavePlanned?.(); }
  };
  if (leaveGen) {
    const tick = () => { leaveStep(3); if (leaveGen) leaveTimer = setTimeout(tick, 0); };
    leaveTimer = setTimeout(tick, 400);
  }

  const tSlots = performance.now();
  // -- the people
  interface Person { x: number; y: number; z: number; h: number; heading: number; u: number; walk?: { bx: number; bz: number; period: number; phase: number } }
  const folk: Person[] = [];
  /** how many were placed where, of how many asked (the lab's info: a place may have no room) */
  const placedAt: Record<string, [number, number]> = {};
  const dress = (p: Omit<Person, 'u'>): Person => {
    // (five draws, as the first figures' height and clothes took, so the places after them are drawn as they were; the
    // first is the person's height within their body's, life-people.ts dressFolk)
    const u = rand();
    for (let k = 0; k < 4; k++) rand();
    return { ...p, u };
  };
  if (people) {
    const at = (px: number, pz: number) => {
      const t = terraceAt([px, pz]);
      const [x, , z] = o.fromPlan(px, 0, pz);
      return { x, z, y: t ? t.level - o.sea : ctx.heightAt(x, z), terrace: t };
    };
    const headingOf = (dx: number, dz: number) => {
      // a plan direction to the world's: the two frames differ by a turn about the vertical only
      const [x0, , z0] = o.fromPlan(0, 0, 0), [x1, , z1] = o.fromPlan(dx, 0, dz);
      return Math.atan2(x1 - x0, z1 - z0);
    };
    /** clear of the road (3.6 m from its centre: a car's lane and a margin) and of the parked cars */
    const clearOfCars = (p: Pt) => {
      const [x, , z] = o.fromPlan(p[0], 0, p[1]);
      for (let k = 1400; k < r.n; k += 2) if (Math.hypot(r.x[k] - x, r.z[k] - z) < 3.6) return false;
      return !parked.some((c) => Math.hypot(c.x - x, c.z - z) < 2.6);
    };
    const free = (p: Pt) => !inBuilding(p, 0.7) && !onStairs(p, 0.35) && clearOfCars(p) && !folk.some((f) => { const [fx, fz] = o.toPlan(f.x, f.z); return Math.hypot(fx - p[0], fz - p[1]) < 1.6; });
    /** at least `m` from every terrace's walls (an edge dropping more than half a metre, from above or below), so a
     *  figure stands clear of a balustrade's plinth or a wall rising beside it */
    const clearOfWalls = (p: Pt, m: number) => WALLS.every(([A, B]) => segDist(p, A, B) >= m);
    // at the balustrades over the drops, looking out: the house's terrace and the walk below it
    for (const [name, count] of [['upper', 8], ['south-east walk', 5], ['south-east garden', 2]] as [string, number][]) {
      const t = TERRACES.find((x) => x.name === name);
      if (!t) continue;
      const edges = t.edges.map((e, i) => ({ e, i })).filter(({ e }) => e.drop > 0.8 && e.len > 2.2);
      let k = 0;
      for (let tries = 0; k < count && tries < 60 && edges.length; tries++) {
        const { i } = edges[Math.floor(rand() * edges.length)];
        const A = t.poly[i], B = t.poly[(i + 1) % t.poly.length];
        const u = 0.15 + rand() * 0.7, ex = B[0] - A[0], ez = B[1] - A[1], m = Math.hypot(ex, ez);
        let nx = -ez / m, nz = ex / m; // a normal; turned to point inside
        const mid: Pt = [A[0] + ex * u, A[1] + ez * u];
        if (!inPoly([mid[0] + nx * 0.5, mid[1] + nz * 0.5], t.poly)) { nx = -nx; nz = -nz; }
        // their toes 3 cm short of the balustrade's plinth (0.30 m deep inside the edge; lighthouse.ts) or the parapet's
        // coping over a cliff (0.53 m): a figure's toes are 0.33 m ahead of where it stands
        const back = t.cap === 'balustrade' && t.edges[i].drop <= 6 ? 0.66 : 0.9;
        const p: Pt = [mid[0] + nx * back, mid[1] + nz * back];
        if (!inPoly(p, t.poly) || !free(p)) continue;
        const g = at(p[0], p[1]);
        if (g.terrace?.name !== name) continue;
        folk.push(dress({ x: g.x, y: g.y, z: g.z, h: 0, heading: headingOf(-nx, -nz) + (rand() - 0.5) * 0.6 }));
        k++;
      }
      placedAt[`${name}, at the balustrades`] = [k, count];
    }
    // at OpenStreetMap's viewpoints (plan metres; its west one, 474019776's platform, and the information board south
    // of the road stand in the maquis on the model, so not those), by the café's outdoor tables
    const spots: [number, number, number][] = [[-9.7, 15.1, 3], [-34.4, -32.6, 2], [1.6, 8.5, 3]];
    for (const [px, pz, count] of spots) {
      let k = 0;
      for (let tries = 0; k < count && tries < 60; tries++) {
        const p: Pt = [px + (rand() - 0.5) * 3, pz + (rand() - 0.5) * 3];
        if (!free(p) || !clearOfWalls(p, 0.7)) continue;
        const g = at(p[0], p[1]);
        // facing out from the house, give or take
        folk.push(dress({ x: g.x, y: g.y, z: g.z, h: 0, heading: headingOf(p[0], p[1]) + (rand() - 0.5) * 1.6 }));
        k++;
      }
      placedAt[`viewpoint ${px}, ${pz}`] = [k, count];
    }
    // strolling: up and down a terrace, a pause at either end, the way 0.6 m clear of the walls and 0.9 m of everyone
    // standing (a stroller paused inside a standing woman on the upper terrace), its ends 1.4 m from the other
    // strollers' (more tries than the first figures had: the car park's strollers must find a way between the parked
    // cars)
    const standing = folk.map((f) => o.toPlan(f.x, f.z));
    const ends: Pt[] = [];
    const clearOfFolk = (p: Pt) => standing.every(([fx, fz]) => Math.hypot(fx - p[0], fz - p[1]) >= 0.9);
    for (const [name, count] of [['upper', 4], ['south-east walk', 2], ['car park', 3]] as [string, number][]) {
      const t = TERRACES.find((x) => x.name === name);
      if (!t) continue;
      const xs = t.poly.map((p) => p[0]), zs = t.poly.map((p) => p[1]);
      const box = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      const inside = (p: Pt) => inPoly(p, t.poly) && terraceAt(p)?.name === name && !inBuilding(p, 1.0) && !onStairs(p, 0.4) && clearOfCars(p);
      let k = 0;
      for (let tries = 0; k < count && tries < 800; tries++) {
        const A: Pt = [box[0] + rand() * (box[1] - box[0]), box[2] + rand() * (box[3] - box[2])];
        const B: Pt = [box[0] + rand() * (box[1] - box[0]), box[2] + rand() * (box[3] - box[2])];
        const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
        if (len < 6 || len > 22) continue;
        let ok = true;
        for (let j = 0; j <= 12 && ok; j++) ok = inside([A[0] + ((B[0] - A[0]) * j) / 12, A[1] + ((B[1] - A[1]) * j) / 12]);
        const nj = Math.ceil(len / 0.5);
        for (let j = 0; j <= nj && ok; j++) {
          const q: Pt = [A[0] + ((B[0] - A[0]) * j) / nj, A[1] + ((B[1] - A[1]) * j) / nj];
          ok = clearOfWalls(q, 0.6) && clearOfFolk(q);
        }
        if (!ok || !ends.every((e) => Math.hypot(e[0] - A[0], e[1] - A[1]) >= 1.4 && Math.hypot(e[0] - B[0], e[1] - B[1]) >= 1.4)) continue;
        ends.push(A, B);
        const ga = at(A[0], A[1]), gb = at(B[0], B[1]);
        const walk = len / 1.25, pause = 3 + rand() * 6;
        folk.push(dress({ x: ga.x, y: ga.y, z: ga.z, h: 0, heading: 0, walk: { bx: gb.x, bz: gb.z, period: 2 * (walk + pause), phase: rand() * 100 } }));
        k++;
      }
      placedAt[`${name}, strolling`] = [k, count];
    }
  }

  // their bodies, poses and clothes (life-people.ts), drawn after every place
  const dressed = dressFolk(folk.map((p) => !p.walk), folk.map((p) => p.u), rand);
  const tPeople = performance.now();
  // ---- the drawing
  const uT = uniform(0); // the life's own clock (the island's, with the descent's time-lapse)
  const uRide = uniform(0); // the cyclist's time since he set off
  const uFade = uniform(1); // the hand-over's dissolve
  const uGone = uniform(0); // the movers' dissolve into the descent's trails
  /** the moving cars' own: with THE LEAVING on, they go in the descent's first half second (0 to 0.08), before the
   *  first parked car pulls out, so the road in the descent is the leaving cars' alone (their departures are worked
   *  out against each other, and the traffic's places at a descent depend on the moment Enter is pressed: the proxy
   *  of November 7 saw leaving cars run through the traffic); without it, with the trails, as before */
  const uCarsGone = uniform(0);
  const uLamps = uniform(0); // the cars' lamps
  const uIdle = uniform(0); // the island's own clock (the standing people's idle motions)
  const uSun = uniform(new THREE.Vector3(0, 1, 0)); // toward the sun (the strollers' shadows)
  const hx = ctx.slab.width / 2, hz = ctx.slab.depth / 2;
  /** the hand-over's dissolve: a fixed screen pattern (interleaved gradient noise), each pixel in once */
  const dissolve = (k: N): N => fract(fract(screenCoordinate.x.mul(0.06711056).add(screenCoordinate.y.mul(0.00583715))).mul(52.9829189)).lessThan(k);
  const onSlab = (): N => abs(positionWorld.x).lessThan(hx).and(abs(positionWorld.z).lessThan(hz));

  const load = (i: N, row: N): N => textureLoad(tex, ivec2(vec2(i.add(0.25), row.add(0.25))));
  /** a mover's samples at its own time (a fraction of its row's n samples; wrapped or held) */
  const moverAt = (row: N, ft: N, n: N, wrap: boolean) => {
    const f: N = wrap ? fract(ft).mul(n) : clamp(ft.mul(n), 0, n.sub(1.001));
    const i0: N = floor(f), w: N = f.sub(i0), i1: N = wrap ? i0.add(1).mod(n) : i0.add(1);
    const A: N = mix(load(i0, row), load(i1, row), w).toVar();
    const B: N = mix(load(i0, row.add(1)), load(i1, row.add(1)), w).toVar();
    return { A, B };
  };
  /** the road at a station (on along the ends' heading past them) */
  const roadNode = (s: N) => {
    const sc: N = clamp(s, 0, r.n - 1.001), j: N = floor(sc), f: N = sc.sub(j);
    const P: N = mix(load(j, float(0)), load(j.add(1), float(0)), f);
    const T: N = mix(load(j, float(1)), load(j.add(1), float(1)), f);
    const t2: N = normalize(T.xy).toVar();
    const p: N = vec3(P.x.add(t2.x.mul(s.sub(sc))), P.y, P.z.add(t2.y.mul(s.sub(sc))));
    return { p, t2, grade: T.z };
  };
  /** a body's frame from a place on the road: F forward (pitched with the road), X its left, Y up, rolled by `roll` */
  const frameOn = (t2: N, grade: N, th: N, roll: N) => {
    const left: N = vec2(t2.y, t2.x.negate());
    const f2: N = t2.mul(cos(th)).add(left.mul(sin(th)));
    const F: N = normalize(vec3(f2.x, grade.mul(cos(th)), f2.y)).toVar();
    const X0: N = normalize(vec3(F.z, 0, F.x.negate()));
    const Y0: N = cross(F, X0);
    const X: N = X0.mul(cos(roll)).sub(Y0.mul(sin(roll))).toVar();
    const Y: N = Y0.mul(cos(roll)).add(X0.mul(sin(roll))).toVar();
    return { F, X, Y, X0, Y0 };
  };
  /** drawn a little nearer than it stands, as the road is (road.ts NEAR), so the asphalt never covers its wheels */
  const nearer = (p: N): N => {
    const toCam: N = cameraPosition.sub(p);
    return p.add(normalize(toCam).mul(float(0.03).add(length(toCam).mul(0.0012))));
  };
  const lit = (m: THREE.MeshStandardNodeMaterial, albedo: N) => {
    m.colorNode = albedo;
    m.aoNode = float(SKY_SHARE);
    m.emissiveNode = albedo.mul(vec3(...BOUNCE)).mul(capeDaylight);
  };
  /** (`?lamp2=1`) a person on the terraces gathers the exposure's light as the walls behind them do */
  const exposedTo = (m: THREE.MeshStandardNodeMaterial) => {
    if (o.exposed) m.emissiveNode = (m.emissiveNode as N).add((m.colorNode as N).mul(vec3(0.1, 0.115, 0.14)).mul(o.exposed as N).mul(smoothstep(168.6 - o.sea, 169.6 - o.sea, positionWorld.y)));
  };
  /** wrap the material's position setup: `place` assigns positionLocal and normalLocal (the gulls' way) */
  const placeWith = (m: THREE.Material, place: () => void) => {
    const mm = m as unknown as { setupPosition: (b: unknown) => unknown };
    const setup = mm.setupPosition.bind(m);
    mm.setupPosition = (b: unknown) => {
      place();
      return setup(b);
    };
  };
  const meshes: THREE.Object3D[] = [];
  const moving: THREE.Object3D[] = [];
  const disposers: (() => void)[] = [() => tex.dispose(), () => { clearTimeout(leaveTimer); leaveGen = null; }];
  let triangles = 0;
  let riderBytes = 0;

  // -- a car's colours by part (life-models.ts CAR; the paint from the instance): the paint, the glass, the tyres and
  // the wheel wells, the head lamps, the tail lamps, the shade, the trim, the plate, its EU strip, the hubs
  const carColour = (paint: N, part: N): N =>
    select(part.lessThan(0.5), paint,
      select(part.lessThan(1.5), vec3(0.03, 0.038, 0.048),
        select(part.lessThan(2.5), vec3(0.025, 0.025, 0.027),
          select(part.lessThan(3.5), LENS_OLD ? vec3(0.34, 0.35, 0.36) : vec3(0.5, 0.51, 0.52),
            select(part.lessThan(4.5), vec3(0.32, 0.03, 0.02),
              select(part.lessThan(5.5), vec3(0.008, 0.008, 0.008),
                select(part.lessThan(6.5), vec3(0.034, 0.035, 0.037),
                  select(part.lessThan(7.5), vec3(0.75, 0.75, 0.73),
                    select(part.lessThan(8.5), vec3(...lin([0, 51, 153])), LENS_OLD ? vec3(0.55, 0.56, 0.57) : vec3(0.62, 0.63, 0.64))))))))));
  const carRough = (part: N): N =>
    select(part.lessThan(0.5), float(0.35), select(part.lessThan(1.5), float(0.06), select(part.lessThan(2.5), float(0.9),
      select(part.lessThan(4.5), float(0.25), select(part.lessThan(6.5), float(0.75), select(part.lessThan(8.5), float(0.45), float(0.35)))))));
  const carMetal = (part: N): N => select(part.lessThan(0.5), float(0.1), select(part.greaterThan(8.5), float(LENS_OLD ? 0.3 : 0.55), float(0)));
  /** the gloss's share of the light at a graze: the paint's clear coat, the glass, the lamps' lenses (none elsewhere;
   *  less than a mirror's whole at a graze, as a car's faces are flat here where a car's are curved) */
  const carGloss = (part: N): N =>
    select(part.lessThan(0.5), float(0.4), select(part.lessThan(1.5), float(0.8), select(part.lessThan(2.5), float(0),
      select(part.lessThan(3.5), float(LENS_OLD ? 0.4 : 0.8), select(part.lessThan(4.5), float(0.4), float(0))))));
  /**
   * A car's material, the parked and the moving alike: its colours under the island's light (as `lit`: the cape's share
   * of the sky, the warm bounce) and, on the glossy faces, the clear coat's reflection (THE LOOK): Schlick's fresnel (4
   * per cent face on, up to the part's gloss at a graze) of what the reflected direction sees, the dome over the horizon
   * (ctx.sky.at) and the ground under it (ROAD_SEEN, LAND_SEEN), going with the sun as the bounce does (capeDaylight); the albedo
   * under the coat less that share. Light added in the material, no pass of its own. Returns the light it adds.
   */
  const carLook = (m: THREE.MeshStandardNodeMaterial, paint: N, part: N): N => {
    const albedo: N = carColour(paint, part);
    const gloss: N = carGloss(part);
    // (no branch round the normal: TSL makes a select an if, and the view normal, set where first used, would be set
    // in the glossy parts' branch alone, leaving every other part unlit)
    const facing: N = clamp(dot(normalView, positionViewDirection), 0, 1);
    // (the glass's own reflectance a little over the paint's: under the new look a window shows the sky over a dark
    // inside, as a car's glass does, and is not a flat grey; ?carlook=old as before)
    const F0: N = CAR_OLD ? gloss.min(0.04) : select(part.greaterThan(0.5).and(part.lessThan(LENS_OLD ? 1.5 : 3.5)).and(part.lessThan(1.5).or(part.greaterThan(2.5))), float(0.075), gloss.min(0.04));
    const F: N = F0.add(gloss.sub(F0).mul(pow(float(1).sub(facing), 5)));
    const R: N = reflectVector;
    const dome: N = ctx.sky.at(vec3(R.x, max(R.y, 0.02), R.z));
    const sky: N = mix(vec3(dot(dome, vec3(0.2126, 0.7152, 0.0722))), dome, COAT_SAT);
    const ground: N = mix(vec3(...ROAD_SEEN), vec3(...LAND_SEEN), smoothstep(-0.45, -0.15, R.y));
    const below: N = mix(ground, sky.mul(FAR_SHARE), smoothstep(-0.12, 0, R.y));
    const seenPaint: N = mix(below, sky, smoothstep(-0.01, 0.03, R.y));
    // (the glass, under the new look: a pane seen at a graze from beside the car, the windscreen from the side, mirrors
    // what stands beyond it, the hillside and the far sky, not the road under it, so it takes the sky's reflection down
    // to 17 degrees under the horizon; under the paint's it read as a black slot between the pillar and the window)
    const isPane: N = part.greaterThan(0.5).and(part.lessThan(1.5));
    // (site-8ud4, the proxy of November 7: a dark car's pillars, beltline and window band took the sky near white and
    // read white-topped. A car's side, near upright, mirrors the far land and sea and the haze over them, broken, not
    // the clear sky: the paint's reflection on a face turned less than about 55 degrees up, the shoulder over the door
    // and the pillars round the glass as well as the door, is about a third of the sky's; the bonnet and the roof keep
    // it whole. ?carside=old as before)
    // (and the low sun's glint: a car's shoulder is curved and takes the sun as a streak, where the flat face here took
    // it whole and the band over the door read white with the coat off; the paint on such a face rougher, 0.62 for
    // 0.35, so the glint spreads to a sheen)
    const upK: N = smoothstep(0.55, 0.92, normalWorld.y);
    const sideK: N = CAR_OLD || CAR_SIDE_OLD ? float(1) : mix(float(0.32), float(1), upK);
    // (the lamps' lenses too: the tail lamp's side face, turned to the low sun, was the brightest thing on a dark car)
    const isPaint: N = select(part.lessThan(0.5).or(part.greaterThan(2.5).and(part.lessThan(4.5))), float(1), float(0));
    const seen0: N = CAR_OLD ? seenPaint : select(isPane, mix(mix(vec3(...LAND_SEEN).mul(1.6), sky.mul(0.8), smoothstep(-0.3, -0.05, R.y)), sky, smoothstep(-0.05, 0.03, R.y)), seenPaint);
    const seen: N = mix(seen0.mul(sideK), seen0, select(isPane, float(1), float(0)));
    m.colorNode = albedo.mul(float(1).sub(F));
    m.aoNode = float(SKY_SHARE);
    m.roughnessNode = CAR_OLD || CAR_SIDE_OLD ? carRough(part) : mix(carRough(part), mix(float(0.62), float(0.35), upK), isPaint);
    m.metalnessNode = carMetal(part);
    const own: N = albedo.mul(vec3(...BOUNCE)).mul(capeDaylight).add(seen.mul(F).mul(capeDaylight).mul(COAT));
    m.emissiveNode = own;
    return own;
  };
  /** the coat's reflection (?carcoat= scales it, for looking) and the share of the sky's colour it keeps: the dome is
   *  the clear sky alone, where a car's coat mirrors that sky broken by the land, the haze and the clouds round it, and
   *  a flat face here takes one colour of it whole, so at the dome's full blue a black car read as a navy one (half;
   *  ?carsat=1 all of it) */
  const COAT = Number(q.get('carcoat') ?? 1), COAT_SAT = Number(q.get('carsat') ?? 0.5);
  /** `?carlook=old`: the cars as until November 7 (ten-sided wheels with flat hubs, flat-shaded panels, a black pad
   *  under each, the glass's reflectance the paint's) */
  const CAR_OLD = q.get('carlook') === 'old', CAR_SIDE_OLD = q.get('carside') === 'old';
  /** THE FITTINGS' lenses (life-models.ts): the head lamp's lens glass over a silver reflector, its F0 and gloss the
   *  windows', lighter under them (0.5 for 0.34), and the rings and hubs more metal (0.55 for 0.3); `?carlamps=old` as before */
  const LENS_OLD = CAR_OLD || q.get('carlamps') === 'old';
  const carBase = carGeometry(CAR_OLD);
  /**
   * THE MODELS (site-xzuf, November 7: life-models.ts THE MODELS): the parked cars a rental lot's mix, about a third of
   * them city cars (Fiat 500s) and the rest small hatchbacks (Ibizas, Polos); of the moving cars the second a camper van
   * and the fourth a city car, from their own random stream (nothing else moves). One draw for all of them: warpCar
   * moves the hatchback's vertices and adds none, so the city car's and the van's places and normals ride on the
   * hatchback's geometry, one interleaved buffer of twelve numbers a vertex, and each car takes its own by `aModel`
   * (0 the hatchback, 1 the city car, 2 the van) in the vertex stage; a draw a model cost a fifth more at his car view
   * in the shadow passes. `?carmodels=old`: every car the hatchback, as before (and under ?carlook=old).
   */
  const MODELS_OLD = CAR_OLD || q.get('carmodels') === 'old';
  const MODEL_ID: Record<CarModel, number> = { hatch: 0, city: 1, van: 2 };
  let modelVerts: THREE.InterleavedBuffer | null = null;
  if (!MODELS_OLD) {
    const c = carGeometry(false, 'city'), v = carGeometry(false, 'van'), n = carBase.getAttribute('position').count;
    const cp = c.getAttribute('position').array, cn = c.getAttribute('normal').array, vp = v.getAttribute('position').array, vn = v.getAttribute('normal').array;
    if (cp.length !== n * 3 || vp.length !== n * 3) throw new Error('cape life: a car model has other vertices than the hatchback');
    const a = new Float32Array(n * 12);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
      a[i * 12 + k] = cp[i * 3 + k]; a[i * 12 + 3 + k] = cn[i * 3 + k]; a[i * 12 + 6 + k] = vp[i * 3 + k]; a[i * 12 + 9 + k] = vn[i * 3 + k];
    }
    c.dispose(); v.dispose();
    modelVerts = new THREE.InterleavedBuffer(a, 12);
  }
  /** a car geometry's other models (on the hatchback's own geometry) */
  const withModels = (g: THREE.BufferGeometry) => {
    if (!modelVerts) return;
    g.setAttribute('pCity', new THREE.InterleavedBufferAttribute(modelVerts, 3, 0));
    g.setAttribute('nCity', new THREE.InterleavedBufferAttribute(modelVerts, 3, 3));
    g.setAttribute('pVan', new THREE.InterleavedBufferAttribute(modelVerts, 3, 6));
    g.setAttribute('nVan', new THREE.InterleavedBufferAttribute(modelVerts, 3, 9));
  };
  /** a car's own vertex and normal, its model's (weights, not a select: no branch round the local position) */
  const modelVN = (id: N): { v: N; n: N } => {
    if (!modelVerts) return { v: positionLocal, n: normalLocal };
    const wC: N = smoothstep(0.4, 0.6, id).mul(float(1).sub(smoothstep(1.4, 1.6, id))), wV: N = smoothstep(1.4, 1.6, id), wH: N = float(1).sub(wC).sub(wV);
    return {
      v: positionLocal.mul(wH).add((attribute('pCity', 'vec3') as N).mul(wC)).add((attribute('pVan', 'vec3') as N).mul(wV)),
      n: normalLocal.mul(wH).add((attribute('nCity', 'vec3') as N).mul(wC)).add((attribute('nVan', 'vec3') as N).mul(wV)),
    };
  };
  const modelRand = rng(20251107 ^ 0x5eed);
  const parkedModel: CarModel[] = parked.map(() => (MODELS_OLD ? 'hatch' : modelRand() < 0.34 ? 'city' : 'hatch'));
  /**
   * THE CARS' SHADE (November 7, M7): under the new look a car has no black pad (life-models.ts) but a soft shade on
   * the ground, darkest under its middle and at its tyres and gone 0.4 m outside its outline (the light the car keeps
   * from the ground under it), drawn after the ground and the cars, with their place. The cars' own shadows are the
   * shadow map's, as before.
   */
  const SHADE_X = CAR_SIZE.width / 2 + 0.4, SHADE_Z = CAR_SIZE.length / 2 + 0.45;
  const shadeBase = new THREE.PlaneGeometry(2 * SHADE_X, 2 * SHADE_Z).rotateX(-Math.PI / 2).translate(0, 0.02, 0);
  disposers.push(() => shadeBase.dispose());
  const carShade = (name: string, attrs: Record<string, THREE.BufferAttribute | THREE.InterleavedBufferAttribute>, count: number, pose: (() => N) | null, mask: N, matrices?: THREE.Matrix4[]) => {
    const g = new THREE.InstancedBufferGeometry();
    g.index = shadeBase.index;
    for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, shadeBase.attributes[k]);
    for (const [k, v] of Object.entries(attrs)) g.setAttribute(k, v);
    g.instanceCount = count;
    const sm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    sm.name = name;
    const qd: N = uv().sub(0.5).mul(vec2(2 * SHADE_X, 2 * SHADE_Z)).toVar(); // car-local metres across and along
    // a rounded box inside the outline (corner 0.3 m): its signed distance, the shade fading from 0.5 m inside it to
    // 0.4 m out; four blobs at the tyres
    const hb: N = vec2(CAR_SIZE.width / 2 - 0.1 - 0.3, CAR_SIZE.length / 2 - 0.15 - 0.3);
    const qq: N = abs(qd).sub(hb);
    const sd: N = length(max(qq, vec2(0))).add(min(max(qq.x, qq.y), 0)).sub(0.3);
    const body: N = float(1).sub(smoothstep(-0.5, 0.4, sd)).mul(0.62);
    const tyre: N = float(1).sub(smoothstep(0.05, 0.42, length(vec2(abs(qd.x).sub(CAR_SIZE.width / 2 - 0.13), abs(qd.y).sub(CAR_SIZE.wheelbase / 2))))).mul(0.5);
    sm.colorNode = vec3(0, 0, 0);
    sm.opacityNode = max(body, tyre);
    sm.maskNode = mask;
    // (placed by the vertex stage from the cars' own data; or, for cars that stand still (?carsleave=old), by their
    // instance matrices, a centimetre higher in place of `nearer`)
    if (pose) placeWith(sm, () => positionLocal.assign(nearer(pose())));
    const mesh = matrices ? new THREE.InstancedMesh(shadeBase.clone().translate(0, 0.012, 0), sm, count) : new THREE.Mesh(g, sm);
    if (matrices) {
      matrices.forEach((M, i) => (mesh as THREE.InstancedMesh).setMatrixAt(i, M));
      (mesh as THREE.InstancedMesh).instanceMatrix.needsUpdate = true;
      disposers.push(() => mesh.geometry.dispose());
    }
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = ctx.order.ground + 2;
    meshes.push(mesh);
    triangles += 2 * count;
    disposers.push(() => { g.dispose(); sm.dispose(); });
    return mesh;
  };
  const carTris = carBase.getAttribute('position').count / 3;
  disposers.push(() => carBase.dispose());

  const uLeave = uniform(0); // THE LEAVING's one clock (life seconds) at the descent's progress
  const uTrailT = uniform(0); // THE TRAIL CAR's own clock (life seconds into its trip)
  const uFlare = uniform(0); // its red flare where it stood (0 before its lamps come on)
  let leaveHeld: number | null = null;
  if (traffic && parked.length && leaveData) {
    // the parked cars, and THE LEAVING (M8): each car stands in its place (its own frame: the verge's tilt) until its
    // start on THE LEAVING's one clock (leaveClock), then takes its trip from the texture, going from its
    // place's frame to the road's over its first 1.2 m, its lamps lit. One draw; the same place written for the shadow
    // pass (castShadowPositionNode), so the island's maps, drawn once while they stand and every frame of the descent
    // (descent-seam.ts: the shadow follows the sun), have each car where it is.
    const ltex = new THREE.DataTexture(leaveData, TW, leave.rows, THREE.RGBAFormat, THREE.FloatType);
    ltex.minFilter = ltex.magFilter = THREE.NearestFilter;
    ltex.generateMipmaps = false;
    ltex.needsUpdate = true;
    disposers.push(() => ltex.dispose());
    const lload = (i: N, row: N): N => textureLoad(ltex, ivec2(vec2(i.add(0.25), row.add(0.25))));
    const g = new THREE.InstancedBufferGeometry();
    for (const name of Object.keys(carBase.attributes)) g.setAttribute(name, carBase.attributes[name]);
    const nP = parked.length;
    // one interleaved buffer an instance (a pipeline takes at most eight vertex buffers): its place and start, its
    // forward and left (its up is their cross), its paint, its row
    const inst = new Float32Array(nP * 16);
    parked.forEach((p, i) => inst.set([p.x, p.y, p.z, leave.start[i], p.F.x, p.F.y, p.F.z, p.X.x, p.X.y, p.X.z, ...p.paint, i, 0, MODEL_ID[parkedModel[i]]], i * 16));
    const ib = new THREE.InstancedInterleavedBuffer(inst, 16);
    // (the plan landed: each car's start, and its trip in the texture)
    onLeavePlanned = () => {
      parked.forEach((_, i) => { inst[i * 16 + 3] = leave.start[i]; inst[i * 16 + 14] = i === trail.car ? 1 : 0; });
      // (the two that stay are his photograph's two pale cars by the house: a white and a silver)
      if (trailOn) trail.stays.forEach((i, k) => { parked[i].paint = STAY_PAINTS[k % 2]; inst.set(STAY_PAINTS[k % 2], i * 16 + 10); });
      ib.needsUpdate = true;
      ltex.needsUpdate = true;
      ctx.requestFrame();
    };
    if (leavePlanned) onLeavePlanned();
    g.setAttribute('aAt', new THREE.InterleavedBufferAttribute(ib, 4, 0));
    g.setAttribute('aF', new THREE.InterleavedBufferAttribute(ib, 3, 4));
    g.setAttribute('aX', new THREE.InterleavedBufferAttribute(ib, 3, 7));
    g.setAttribute('aPaint', new THREE.InterleavedBufferAttribute(ib, 3, 10));
    g.setAttribute('aLeaveRow', new THREE.InterleavedBufferAttribute(ib, 1, 13));
    // (THE TRAIL CAR: 1 the trail car, on its own clock)
    g.setAttribute('aTrail', new THREE.InterleavedBufferAttribute(ib, 1, 14));
    // (THE MODELS: 0 the hatchback, 1 the city car)
    g.setAttribute('aModel', new THREE.InterleavedBufferAttribute(ib, 1, 15));
    withModels(g);
    g.instanceCount = nP;
    // (drawn when the road is in view: a sphere round every station)
    {
      const box = new THREE.Box3();
      for (let i = 0; i < r.n; i += 4) box.expandByPoint(new THREE.Vector3(r.x[i], r.y[i], r.z[i]));
      g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      g.boundingSphere.radius += 6;
    }
    const m = new THREE.MeshStandardNodeMaterial();
    const part: N = attribute('part', 'float') as N;
    const aAt: N = attribute('aAt', 'vec4') as N;
    const aTrail: N = attribute('aTrail', 'float') as N;
    const isTrail: N = aTrail.greaterThan(0.5);
    const going: N = isTrail.and(uTrailT.greaterThan(0)).or(isTrail.not().and(uLeave.greaterThan(aAt.w)));
    const lamT: N = select(isTrail, uTrailT, max(uLeave.sub(aAt.w), 0));
    const row: N = float(2).mul(attribute('aLeaveRow', 'float') as N);
    const fi: N = clamp(lamT.div(TEX_DT), 0, TW - 1.001);
    const j0: N = floor(fi), wj: N = fi.sub(j0);
    const LA: N = mix(lload(j0, row), lload(j0.add(1), row), wj).toVar();
    const LB: N = mix(lload(j0, row.add(1)), lload(j0.add(1), row.add(1)), wj).toVar();
    const w: N = select(going, LA.w, float(0)).toVar();
    const brake: N = select(going, LB.y, float(0)).toVarying('vLeaveBrake') as N;
    const lit: N = select(going, max(uLamps, float(0.12)), float(0)).toVarying('vLeaveLamps') as N;
    const own: N = carLook(m, attribute('aPaint', 'vec3') as N, part);
    const isHead: N = part.greaterThan(2.5).and(part.lessThan(3.5)), isTail: N = part.greaterThan(3.5).and(part.lessThan(4.5));
    m.emissiveNode = own.add(select(isHead, vec3(4.0, 3.5, 2.6).mul(lit), select(isTail, vec3(2.4, 0.12, 0.05).mul(lit.mul(0.6).add(brake.mul(1.6))), vec3(0))));
    m.maskNode = dissolve(uFade).and(onSlab());
    m.maskShadowNode = onSlab();
    /** a vertex in its place's frame and in the road's, mixed by how far it has come (no `nearer` in its place); `own`,
     *  the car's own model's vertex (the shade under it has its own) */
    const placed = (own = false) => {
      const { p, t2, grade } = roadNode(LA.x);
      const { F, X, Y } = frameOn(t2, grade, LA.z, float(0));
      const off: N = LA.y;
      const base: N = vec3(p.x.add(t2.y.negate().mul(off)), p.y.sub(abs(off).min(2.75).mul(r.camber)).add(0.01), p.z.add(t2.x.mul(off)));
      const { v, n } = own ? modelVN(attribute('aModel', 'float') as N) : { v: positionLocal as N, n: normalLocal as N };
      const aF: N = attribute('aF', 'vec3') as N, aX: N = attribute('aX', 'vec3') as N, aY: N = cross(aF, aX);
      const still: N = aAt.xyz.add(aX.mul(v.x)).add(aY.mul(v.y)).add(aF.mul(v.z));
      const road: N = base.add(X.mul(v.x)).add(Y.mul(v.y)).add(F.mul(v.z));
      const nStill: N = aX.mul(n.x).add(aY.mul(n.y)).add(aF.mul(n.z));
      const nRoad: N = X.mul(n.x).add(Y.mul(n.y)).add(F.mul(n.z));
      return { world: mix(still, road, w) as N, nrm: normalize(mix(nStill, nRoad, w) as N) as N };
    };
    placeWith(m, () => {
      const { world, nrm } = placed(true);
      const toCam: N = cameraPosition.sub(world);
      positionLocal.assign(world.add(normalize(toCam).mul(float(0.03).add(length(toCam).mul(0.0012))).mul(w)));
      normalLocal.assign(nrm);
    });
    m.castShadowPositionNode = placed(true).world;
    if (!CAR_OLD) carShade("cape life: the parked cars' shade", { aAt: g.getAttribute('aAt') as THREE.InterleavedBufferAttribute, aF: g.getAttribute('aF') as THREE.InterleavedBufferAttribute, aX: g.getAttribute('aX') as THREE.InterleavedBufferAttribute, aLeaveRow: g.getAttribute('aLeaveRow') as THREE.InterleavedBufferAttribute, aTrail: g.getAttribute('aTrail') as THREE.InterleavedBufferAttribute }, nP, () => placed().world, dissolve(uFade).and(onSlab()));
    m.name = 'cape life: parked cars';
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'cape life: parked cars';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.renderOrder = ctx.order.ground;
    meshes.push(mesh);
    triangles += (carBase.getAttribute('position').count / 3) * nP;
    disposers.push(() => { g.dispose(); m.dispose(); });
    if (trailOn) {
      // THE TRAIL CAR's red flare: his photograph's red bloom by the house where the lit road begins is the trail car's
      // own tail and brake lamps as it stood starting its engine, the long exposure keeping them: a soft red disc
      // facing the eye at its tail, lit as its lamps come on and kept after it has gone (placed when the plan lands)
      const sm = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      const d: N = length(uv().sub(0.5).mul(2));
      const core: N = float(1).sub(smoothstep(0, 0.12, d)), bloom: N = float(1).sub(smoothstep(0.03, 1, d)).pow(2.6);
      sm.colorNode = vec3(1.0, 0.1, 0.22).mul(bloom.mul(0.9)).add(vec3(1.0, 0.55, 0.5).mul(core.mul(1.2))).mul(uFlare).mul(TAIL_GLOW);
      sm.maskNode = dissolve(uFade);
      const glow = new THREE.Sprite(sm);
      glow.position.set(0, -1e4, 0);
      glow.scale.setScalar(12);
      const before = onLeavePlanned;
      onLeavePlanned = () => {
        before?.();
        const c = parked[trail.car], L = CAR_SIZE.length / 2 - 0.15;
        glow.position.set(c.x - c.F.x * L + c.Y.x * 0.8, c.y - c.F.y * L + c.Y.y * 0.8, c.z - c.F.z * L + c.Y.z * 0.8);
      };
      if (leavePlanned) onLeavePlanned();
      glow.name = 'cape life: the lit car\'s tail lamps\' glow';
      glow.renderOrder = ctx.order.afterWater + 1;
      glow.frustumCulled = false;
      meshes.push(glow);
      disposers.push(() => sm.dispose());
    }
  } else if (traffic && parked.length) {
    // the parked cars: an instanced mesh, still, casting their shadows (?carsleave=old: they stay through the descent)
    const g = carBase.clone();
    const paint = new Float32Array(parked.length * 3);
    parked.forEach((p, i) => paint.set(p.paint, i * 3));
    g.setAttribute('aPaint', new THREE.InstancedBufferAttribute(paint, 3));
    const m = new THREE.MeshStandardNodeMaterial();
    carLook(m, attribute('aPaint', 'vec3') as N, attribute('part', 'float') as N);
    m.maskNode = dissolve(uFade);
    m.maskShadowNode = bool(true);
    const mesh = new THREE.InstancedMesh(g, m, parked.length);
    const M = new THREE.Matrix4();
    parked.forEach((p, i) => { M.makeBasis(p.X, p.Y, p.F).setPosition(p.x, p.y, p.z); mesh.setMatrixAt(i, M); });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    if (!CAR_OLD) carShade("cape life: the parked cars' shade", {}, parked.length, null, dissolve(uFade),
      parked.map((p) => new THREE.Matrix4().makeBasis(p.X, p.Y, p.F).setPosition(p.x, p.y, p.z)));
    mesh.name = 'cape life: parked cars';
    m.name = mesh.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.renderOrder = ctx.order.ground;
    meshes.push(mesh);
    triangles += carTris * parked.length;
    disposers.push(() => { g.dispose(); m.dispose(); });
  }

  const carMovers = movers.filter((m) => m.kind === 'car');
  /** the moving cars' instances: (row, period, phase less its lag, samples); rewritten when a lag changes */
  const carInst = new Float32Array(Math.max(1, carMovers.length) * 4);
  carMovers.forEach((m, i) => carInst.set([m.row, m.period, m.phase, m.n], i * 4));
  let carAttr: THREE.InstancedBufferAttribute | null = null;
  /** THE MODELS: the moving cars' models (the second a camper van, the fourth a city car) */
  const moverModel: CarModel[] = carMovers.map((_, i) => (MODELS_OLD ? 'hatch' : i === 1 ? 'van' : i === 3 ? 'city' : 'hatch'));
  const cyclistRow = movers.findIndex((m) => m.kind === 'cyclist');
  if (carMovers.length) {
    // the moving cars: their way from the texture, placed in the vertex stage
    const g = new THREE.InstancedBufferGeometry();
    g.index = null;
    for (const name of Object.keys(carBase.attributes)) g.setAttribute(name, carBase.attributes[name]);
    const paint = new Float32Array(carMovers.length * 3);
    carMovers.forEach((m, i) => paint.set(m.paint, i * 3));
    carAttr = new THREE.InstancedBufferAttribute(carInst, 4);
    carAttr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aMover', carAttr);
    g.setAttribute('aPaint', new THREE.InstancedBufferAttribute(paint, 3));
    g.setAttribute('aModel', new THREE.InstancedBufferAttribute(new Float32Array(moverModel.map((k) => MODEL_ID[k])), 1));
    withModels(g);
    g.instanceCount = carMovers.length;
    const m = new THREE.MeshStandardNodeMaterial();
    const part: N = attribute('part', 'float') as N;
    const aM: N = attribute('aMover', 'vec4') as N;
    const { A, B } = moverAt(aM.x, uT.add(aM.z).div(aM.y), aM.w, true);
    const brake: N = B.y.toVarying('vCarBrake') as N;
    const own: N = carLook(m, attribute('aPaint', 'vec3') as N, part);
    // the lamps: headlamps warm white and tail lamps red as the light goes (and the tail lamps bright on the brake),
    // over their lenses' own light (the coat's reflection by day, as on the parked cars; added outside the select, so
    // the reflection's nodes are not first set inside one of its branches)
    const isHead: N = part.greaterThan(2.5).and(part.lessThan(3.5)), isTail: N = part.greaterThan(3.5).and(part.lessThan(4.5));
    m.emissiveNode = own.add(select(isHead, vec3(4.0, 3.5, 2.6).mul(uLamps), select(isTail, vec3(2.4, 0.12, 0.05).mul(uLamps.mul(0.6).add(brake.mul(1.6))), vec3(0))));
    m.maskNode = dissolve(uFade.mul(float(1).sub(uCarsGone))).and(onSlab());
    const moverPose = (own = false) => {
      const s: N = A.x, off: N = A.y, th: N = A.z;
      const { p, t2, grade } = roadNode(s);
      const o2: N = off;
      const { F, X, Y } = frameOn(t2, grade, th, float(0));
      const base: N = vec3(p.x.add(t2.y.negate().mul(o2)), p.y.sub(abs(o2).min(2.75).mul(r.camber)).add(0.01), p.z.add(t2.x.mul(o2)));
      const { v, n } = own ? modelVN(attribute('aModel', 'float') as N) : { v: positionLocal as N, n: normalLocal as N };
      return { world: base.add(X.mul(v.x)).add(Y.mul(v.y)).add(F.mul(v.z)) as N, nrm: X.mul(n.x).add(Y.mul(n.y)).add(F.mul(n.z)) as N };
    };
    placeWith(m, () => {
      const { world, nrm } = moverPose(true);
      positionLocal.assign(select(B.w.greaterThan(0.5), nearer(world), vec3(0, -1e4, 0)));
      normalLocal.assign(nrm);
    });
    if (!CAR_OLD) moving.push(carShade("cape life: the moving cars' shade", { aMover: carAttr! }, carMovers.length,
      () => select(B.w.greaterThan(0.5), moverPose().world, vec3(0, -1e4, 0)), dissolve(uFade.mul(float(1).sub(uCarsGone))).and(onSlab())));
    m.name = 'cape life: moving cars';
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'cape life: moving cars';
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = ctx.order.ground;
    meshes.push(mesh);
    moving.push(mesh);
    triangles += (carBase.getAttribute('position').count / 3) * carMovers.length;
    disposers.push(() => { g.dispose(); m.dispose(); });
  }

  if (cyclistRow >= 0) {
    // the cyclist: his ride from the texture; the bike (life-models.ts) with its cranks turned, and his rider, the
    // crowd's figure on it (life-rider.ts), his legs on the cranks by the frames in his own texture
    const row: N = float(movers[cyclistRow].row);
    const nS: N = float(rideN);
    /** the bike's place and frame on the road at the ride's time, and its crank's angle */
    const rideFrame = () => {
      const { A, B } = moverAt(row, uRide.div(rideN * TEX_DT), nS, false);
      const s: N = A.x, off: N = A.y, th: N = A.z, crank: N = A.w;
      // (THE STOP) stopping, his left foot goes down and the bike leans onto it
      const stopW: N = float(1).sub(smoothstep(STOP_FOOT[1], STOP_FOOT[0], B.z));
      const roll: N = B.x.add(stopW.mul(STOPPED.lean));
      const { p, t2, grade } = roadNode(s);
      const { F, X, Y, X0, Y0 } = frameOn(t2, grade, th, roll);
      const base0: N = vec3(p.x.add(t2.y.negate().mul(off)), p.y.sub(abs(off).min(2.75).mul(r.camber)).add(0.01), p.z.add(t2.x.mul(off)));
      return { base0, F, X, Y, X0, Y0, crank, s, stopW };
    };
    const oldPad = q.get('bikepad') === 'old';
    const base = bikeGeometry(oldPad);
    const g = new THREE.InstancedBufferGeometry();
    for (const name of Object.keys(base.attributes)) g.setAttribute(name, base.attributes[name]);
    g.instanceCount = 1;
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
    const part: N = attribute('part', 'float') as N;
    // (life-models.ts BIKE: the frame, the tyres, the alloy, the tape, the shade)
    const colour: N = select(part.lessThan(0.5), vec3(...lin([210, 210, 214])), select(part.lessThan(1.5), vec3(0.02, 0.02, 0.022),
      select(part.lessThan(2.5), vec3(...lin([74, 76, 80])), select(part.lessThan(3.5), vec3(0.012, 0.012, 0.013), vec3(0.008, 0.008, 0.008)))));
    lit(m, colour);
    m.roughnessNode = select(part.lessThan(0.5), float(0.35), select(part.lessThan(1.5), float(0.8), select(part.lessThan(2.5), float(0.4), float(0.75))));
    m.maskNode = dissolve(uFade.mul(float(1).sub(uGone))).and(onSlab());
    placeWith(m, () => {
      const { base0, F, X, Y, X0, Y0, crank, s } = rideFrame();
      // the cranks, in the bike's own plane (z along, y up): an arm turned about the bottom bracket, a pedal carried
      // round on its end and kept level; the wheels rolled about their hubs by the way come (a turn each 2 pi r)
      const j: N = attribute('joint', 'vec4') as N;
      const side: N = j.x, seg: N = j.y;
      const a: N = crank.negate().add(select(side.lessThan(0), float(Math.PI), float(0)));
      const ca: N = cos(a), sa: N = sin(a);
      const v: N = positionLocal, n: N = normalLocal;
      const bb: N = vec2(BIKE_RIG.bb[0], BIKE_RIG.bb[1]);
      const isArm: N = seg.greaterThan(2.5).and(seg.lessThan(3.5)), isPed: N = seg.greaterThan(3.5).and(seg.lessThan(4.5)), isWheel: N = seg.greaterThan(4.5);
      const armZY: N = bb.add(vec2(ca.mul(v.z).sub(sa.mul(v.y)), sa.mul(v.z).add(ca.mul(v.y))));
      const pedZY: N = bb.add(vec2(ca, sa).mul(BIKE_RIG.crank)).add(vec2(v.z, v.y));
      const turn: N = s.mod(Math.PI * 2 * BIKE_RIG.wheelR).div(BIKE_RIG.wheelR);
      const cw: N = cos(turn), sw: N = sin(turn);
      const hubZY: N = vec2(j.z, BIKE_RIG.wheelR);
      const rel: N = vec2(v.z, v.y).sub(hubZY);
      const wheelZY: N = hubZY.add(vec2(rel.x.mul(cw).add(rel.y.mul(sw)), rel.y.mul(cw).sub(rel.x.mul(sw))));
      const zy: N = select(isArm, armZY, select(isPed, pedZY, wheelZY));
      const lp: N = select(isArm.or(isPed).or(isWheel), vec3(v.x, zy.y, zy.x), v);
      const ln: N = select(isArm, vec3(n.x, sa.mul(n.z).add(ca.mul(n.y)), ca.mul(n.z).sub(sa.mul(n.y))),
        select(isWheel, vec3(n.x, n.y.mul(cw).sub(n.z.mul(sw)), n.z.mul(cw).add(n.y.mul(sw))), n));
      // (the shade pad stays flat on the road when the bike leans, in a bend or onto his foot: a leaned pad's edge
      // stood out of the asphalt as a black blade)
      const pad: N = part.greaterThan(6.5);
      const world: N = base0.add(select(pad, X0, X).mul(lp.x)).add(select(pad, Y0, Y).mul(lp.y)).add(F.mul(lp.z));
      positionLocal.assign(nearer(world));
      normalLocal.assign(X.mul(ln.x).add(Y.mul(ln.y)).add(F.mul(ln.z)));
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'cape life: the cyclist';
    m.name = mesh.name;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = ctx.order.ground;
    meshes.push(mesh);
    moving.push(mesh);
    triangles += base.getAttribute('position').count / 3;
    disposers.push(() => { base.dispose(); g.dispose(); m.dispose(); });

    if (!oldPad) {
      // THE BIKE'S SHADE (November 6, evening): a soft shade on the road under it, darkest where the tyres stand
      // (strollers' way, a decal faded by its own uv), flat on the road when the bike leans. Until then a black pad
      // 8 cm by 1.1 m, opaque and hard-edged, read from three quarters front and from the side as a black strip on
      // the asphalt beside the tyres, moving with him (the proxy's crops, site-5f4m); ?bikepad=old.
      const SH_W = 0.36, SH_L = 1.9, TYRE_W = 0.13, TYRE_L = 0.34;
      const decal = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
      const sm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
      sm.name = "cape life: the bike's shade";
      const qd: N = uv().sub(0.5).mul(2); // -1 to 1 across and along
      const body: N = float(1).sub(smoothstep(0.15, 1.0, length(qd)));
      const tyre = (z: number): N => float(1).sub(smoothstep(0.0, 1.0,
        length(vec2(qd.x.mul(SH_W / TYRE_W), qd.y.sub((2 * z) / SH_L).mul(SH_L / TYRE_L)))));
      sm.colorNode = vec3(0, 0, 0);
      sm.opacityNode = max(body.mul(0.28), max(tyre(BIKE_RIG.rearZ), tyre(BIKE_RIG.frontZ)).mul(0.45))
        .mul(uFade).mul(float(1).sub(uGone));
      sm.maskNode = onSlab();
      placeWith(sm, () => {
        const { base0, F, X0, Y0 } = rideFrame();
        const pl: N = positionLocal;
        positionLocal.assign(nearer(base0.add(X0.mul(pl.x.mul(SH_W))).add(F.mul(pl.z.mul(SH_L))).add(Y0.mul(0.02))));
      });
      const shade = new THREE.Mesh(decal, sm);
      shade.name = sm.name;
      shade.frustumCulled = false;
      shade.castShadow = false;
      shade.receiveShadow = false;
      shade.renderOrder = ctx.order.ground + 2;
      meshes.push(shade);
      moving.push(shade);
      triangles += 2;
      disposers.push(() => { decal.dispose(); sm.dispose(); });
    }

    // his rider (life-rider.ts): in the crowd's colours, a blue jersey, black shorts, white shoes and a white helmet
    const skin = lin([224, 188, 166]).map((c, i) => c * 0.72 + lin([107, 70, 54])[i] * 0.28) as [number, number, number];
    const look: RiderLook = {
      jersey: lin([30, 110, 200]), shorts: [0.015, 0.015, 0.018], skin, shoes: [0.7, 0.7, 0.7], hair: lin([42, 31, 24]),
      helmet: [0.75, 0.75, 0.74], trim: [0.03, 0.03, 0.034],
    };
    const rider = loadRider(RIDER_URL, look).then((rd) => {
      const rm = new THREE.MeshStandardNodeMaterial({ roughness: 0.82, metalness: 0 });
      lit(rm, attribute('rc', 'vec3') as N);
      rm.aoNode = float(SKY_SHARE).mul(attribute('ro', 'float') as N);
      rm.maskNode = dissolve(uFade.mul(float(1).sub(uGone))).and(onSlab());
      placeWith(rm, () => {
        const { base0, F, X, Y, crank, stopW } = rideFrame();
        // the legs: the two frames either side of the crank's angle, mixed, and the stopped frame over them as he
        // stops (the helmet, rv -1, is fixed)
        const rv: N = attribute('rv', 'float') as N;
        const has: N = rv.greaterThan(-0.5);
        const col: N = max(rv, 0).add(0.25);
        const fk: N = fract(crank.div(Math.PI * 2)).mul(RIDER_FRAMES);
        const k0: N = floor(fk), w: N = fk.sub(k0), k1: N = k0.add(1).mod(RIDER_FRAMES);
        const at = (k: N): N => textureLoad(rd.frames, ivec2(vec2(col, k.add(0.25))));
        const stop: N = float(rd.stopFrame);
        const off: N = (mix(mix(at(k0), at(k1), w), at(stop), stopW) as N).xyz;
        const nn: N = normalize((mix(mix(at(k0.add(rd.k)), at(k1.add(rd.k)), w), at(stop.add(rd.k)), stopW) as N).xyz);
        const lp: N = select(has, positionLocal.add(off), positionLocal);
        const ln: N = select(has, nn, normalLocal);
        const world: N = base0.add(X.mul(lp.x)).add(Y.mul(lp.y)).add(F.mul(lp.z));
        positionLocal.assign(nearer(world));
        normalLocal.assign(X.mul(ln.x).add(Y.mul(ln.y)).add(F.mul(ln.z)));
      });
      const rmesh = new THREE.Mesh(rd.geometry, rm);
      rmesh.name = 'cape life: the cyclist\'s rider';
      rm.name = rmesh.name;
      rmesh.frustumCulled = false;
      rmesh.castShadow = false;
      rmesh.receiveShadow = true;
      rmesh.renderOrder = ctx.order.ground;
      ctx.world.add(rmesh);
      moving.push(rmesh);
      triangles += rd.triangles;
      riderBytes = rd.bytes;
      disposers.push(() => { ctx.world.remove(rmesh); rd.geometry.dispose(); rd.frames.dispose(); rm.dispose(); });
    }).catch((e) => console.warn('cape life: the rider did not load', e));
    ctx.hold(rider);
  }

  // -- the people (THE PEOPLE): the crowd's figures, fetched; dressed and baked the moment they arrive, before the reveal
  const people$ = { triangles: { near: 0, mid: 0, low: 0, far: 0 } as Record<string, number>, draws: 0, ms: 0, bytes: 0, level: { standing: -1, strolling: -1 } };
  /** each one's place and clothes (the standing, and the strollers' two ends): for the baking, the levels and the lab */
  const placed: Placed[] = folk.map((p, i) => ({ x: p.x, y: p.y, z: p.z, heading: p.heading, walk: p.walk, d: dressed[i] }));
  /** each one's lift off where they were placed: the people off the terraces stand on the island's ground, whose finer
   *  heights (cdlod.ts's windows round the camera) arrive and leave after the build, by as much as half a metre */
  const lift = folk.map(() => 0);
  /** a stroll's place, facing and pace at the life's time (the vertex stage's; strollAtCpu below is the lab's) */
  const strollAt = (a: N, b: N) => {
    const A2: N = a.xz, B2: N = b.xy, period: N = b.z;
    const L2: N = max(length(B2.sub(A2)), 0.1), Tw: N = L2.div(1.25), Tp: N = period.mul(0.5).sub(Tw);
    const tau: N = fract(uT.add(a.w).div(period)).mul(period).toVar();
    const out: N = tau.lessThan(Tw), atB: N = tau.lessThan(Tw.add(Tp)), back: N = tau.lessThan(Tw.mul(2).add(Tp));
    const walking: N = out.or(atB.not().and(back));
    // each way in its own time (its length at 1.25 m/s), up to pace over its first 0.8 s and down over its last
    const tc: N = clamp(select(out, tau, tau.sub(Tw).sub(Tp)), 0, Tw).toVar();
    const ta: N = min(float(0.8), Tw.div(3)), vmax: N = L2.div(Tw.sub(ta)), acc: N = vmax.div(ta), tr: N = Tw.sub(tc);
    const along: N = select(tc.lessThan(ta), acc.mul(0.5).mul(tc.mul(tc)),
      select(tc.lessThan(Tw.sub(ta)), acc.mul(0.5).mul(ta.mul(ta)).add(vmax.mul(tc.sub(ta))), L2.sub(acc.mul(0.5).mul(tr.mul(tr)))));
    const pace: N = select(walking, select(tc.lessThan(ta), acc.mul(tc), select(tc.lessThan(Tw.sub(ta)), vmax, acc.mul(tr))), float(0));
    const f: N = clamp(along.div(L2), 0, 1);
    const u: N = select(out, f, select(atB, float(1), select(back, float(1).sub(f), float(0))));
    // facing the way it goes; at each end it turns round over its first second and a half
    const d: N = normalize(B2.sub(A2));
    const turnB: N = smoothstep(0, 1.5, tau.sub(Tw)), turnA: N = smoothstep(0, 1.5, tau.sub(Tw.mul(2)).sub(Tp));
    const ang: N = select(out, float(0), select(atB, turnB.mul(Math.PI), select(back, float(Math.PI), float(Math.PI).add(turnA.mul(Math.PI)))));
    const fx: N = d.x.mul(cos(ang)).sub(d.y.mul(sin(ang))), fz: N = d.x.mul(sin(ang)).add(d.y.mul(cos(ang)));
    const at: N = A2.add(B2.sub(A2).mul(u)), F: N = vec3(fx, 0, fz), X: N = vec3(fz, 0, fx.negate()), env: N = clamp(pace.div(vmax), 0, 1);
    return { at, F, X, dist: along, env };
  };
  if (folk.length) {
    const ready = loadPeople(PEOPLE_URL).then((file) => {
      const tb = performance.now();
      people$.bytes = file.bytes;
      const figs = new Map(file.figures.map((f) => [f.name, f]));
      const rigs = new Map<string, Rig>();
      for (const f of file.figures) if (f.pose === 'rest') rigs.set(f.name, rigOf(f));
      const standing = placed.filter((p) => !p.walk), strolling = placed.filter((p) => p.walk);
      const groups: THREE.Group[] = [], levelsOf: THREE.Mesh[][] = [], spots: Placed[][] = [];
      // the standing: placed in world metres on the CPU; the crowd's head turn and weight shift on each one's own rates
      // (the Australia lookout's: the turn held to 0.6 of the crowd's, they are looking at the view), on the island's
      // clock, not the life's (its time-lapse would spin them)
      if (standing.length) {
        const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 });
        const lk: N = attribute('lk', 'vec3') as N, ph: N = lk.x;
        // (the ground under those off the terraces, followed as its heights change)
        const lifts = uniformArray(new Array(standing.length).fill(0), 'float');
        const loose = placed.map((p, i) => ({ p, i })).filter(({ p }) => !p.walk).map((x, k) => ({ ...x, k })).filter(({ p }) => !terraceAt(o.toPlan(p.x, p.z)));
        ctx.onFrame(() => {
          let moved = false;
          for (const { p, i, k } of loose) {
            const d = ctx.heightAt(p.x, p.z) - p.y;
            if (Math.abs(d - lift[i]) > 0.004) { lift[i] = d; (lifts.array as number[])[k] = d; moved = true; }
          }
          if (moved) ctx.shadows.invalidate();
        });
        const turn: N = clamp(sin(uIdle.mul(ph.mul(0.17).add(0.19)).add(ph.mul(40))).mul(0.62)
          .add(sin(uIdle.mul(fract(ph.mul(7.3)).mul(0.06).add(0.07)).add(ph.mul(91))).mul(0.45)), -1, 1).mul(0.6);
        const shift: N = sin(uIdle.mul(fract(ph.mul(13.1)).mul(0.05).add(0.05)).add(ph.mul(57)));
        m.positionNode = positionLocal.add((attribute('mT', 'vec3') as N).mul(turn)).add((attribute('mS', 'vec3') as N).mul(shift))
          .add(vec3(0, (lifts as N).element(int(lk.z)), 0));
        lit(m, attribute('color', 'vec3') as N);
        exposedTo(m);
        m.aoNode = float(SKY_SHARE).mul(lk.y);
        m.maskNode = dissolve(uFade);
        m.maskShadowNode = bool(true);
        m.name = 'cape life: people standing';
        const grp = new THREE.Group();
        grp.name = m.name;
        const lv = LEVELS.map((level) => {
          const g = standingLevel(standing, figs, file.far, level);
          people$.triangles[level] += trianglesOf(g);
          const mesh = new THREE.Mesh(g, m);
          mesh.name = `${m.name} (${level})`;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.renderOrder = ctx.order.ground;
          mesh.visible = false;
          grp.add(mesh);
          disposers.push(() => g.dispose());
          return mesh;
        });
        disposers.push(() => m.dispose());
        groups.push(grp);
        levelsOf.push(lv);
        spots.push(standing);
        people$.draws += 1;
      }
      // the strollers: each in its own frame, walked here (life-people.ts, THE WALK); no shadow map (they move), their
      // own soft shadows on the ground instead
      if (strolling.length) {
        const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 });
        lit(m, attribute('color', 'vec3') as N);
        exposedTo(m);
        const j2: N = attribute('j2', 'vec4') as N;
        m.aoNode = float(SKY_SHARE).mul(j2.w);
        m.maskNode = dissolve(uFade.mul(float(1).sub(uGone)));
        placeWith(m, () => {
          const w0: N = attribute('w0', 'vec4') as N, w1: N = attribute('w1', 'vec4') as N;
          const j0: N = attribute('j0', 'vec4') as N, j1: N = attribute('j1', 'vec4') as N;
          const s = strollAt(w0, w1);
          const La: N = j2.z;
          const amp: N = asin(min(float(STEP / 2).div(max(La, 0.3)), 0.55)).mul(s.env);
          // the left leg's place in its stride (0 its heel down, to 0.5 in stance, to 1 in swing); the right's half a
          // stride on
          const fL: N = fract(s.dist.div(STEP * 2).add(w1.w)).toVar();
          const f: N = select(j0.x.lessThan(0), fract(fL.add(0.5)), fL);
          const stance: N = f.lessThan(0.5);
          const th: N = amp.mul(select(stance, float(1).sub(f.mul(4)), cos(f.sub(0.5).mul(Math.PI * 2)).negate())).add(j0.w);
          const ka: N = select(stance, float(0), sin(f.sub(0.5).mul(Math.PI * 2))).mul(KNEE_BEND).mul(s.env);
          const thV: N = abs(j0.x).mul(th), kaV: N = j0.y.mul(ka), alV: N = j0.z.mul(ka.sub(th));
          /** (y, z) turned by `an` about c: + carries a point under c forward */
          const rot = (p: N, c: N, an: N): N => {
            const dd: N = p.sub(c), ca: N = cos(an), sa: N = sin(an);
            return vec2(dd.x.mul(ca).add(dd.y.mul(sa)), dd.y.mul(ca).sub(dd.x.mul(sa))).add(c);
          };
          const v: N = positionLocal, n: N = normalLocal;
          // the foot about its ankle (kept level), the shin about its knee, the leg about its hip
          const p3: N = rot(rot(rot(vec2(v.y, v.z), j2.xy, alV), j1.zw, kaV.negate()), j1.xy, thV);
          const nyz: N = rot(vec2(n.y, n.z), vec2(0, 0), alV.sub(kaV).add(thV));
          // lowered by what the stance leg's angle takes off its height
          const thSt: N = amp.mul(float(1).sub(fract(fL.mul(2)).mul(2)));
          const bob: N = La.mul(float(1).sub(cos(thSt)));
          const world: N = vec3(s.at.x, w0.y.sub(bob), s.at.y).add(s.X.mul(v.x)).add(vec3(0, p3.x, 0)).add(s.F.mul(p3.y));
          positionLocal.assign(world);
          normalLocal.assign(s.X.mul(n.x).add(vec3(0, nyz.x, 0)).add(s.F.mul(nyz.y)));
        });
        m.name = 'cape life: people strolling';
        const grp = new THREE.Group();
        grp.name = m.name;
        const lv = LEVELS.map((level) => {
          const g = strollingLevel(strolling, figs, file.far, level, rigs);
          people$.triangles[level] += trianglesOf(g);
          const mesh = new THREE.Mesh(g, m);
          mesh.name = `${m.name} (${level})`;
          mesh.frustumCulled = false;
          mesh.castShadow = false;
          mesh.receiveShadow = true;
          mesh.renderOrder = ctx.order.ground;
          mesh.visible = false;
          grp.add(mesh);
          disposers.push(() => g.dispose());
          return mesh;
        });
        disposers.push(() => m.dispose());
        // their shadows (wyoming/riders.ts's way): a soft contact shadow under the feet, and one thrown away from the
        // sun, the body's height at the sun's elevation long (at most SHADOW_MAX, and short of the first terrace wall
        // it would cross from anywhere on the way: sC.z, worked out again when the sun moves), fading toward its end
        // and as the sun's direct light goes; one instanced draw, two a stroller
        const decal = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
        const sg = new THREE.InstancedBufferGeometry();
        sg.index = decal.index;
        sg.setAttribute('position', decal.attributes.position);
        sg.setAttribute('uv', decal.attributes.uv);
        const sA = new Float32Array(strolling.length * 8), sB = new Float32Array(strolling.length * 8), sC = new Float32Array(strolling.length * 8);
        strolling.forEach((p, i) => {
          const top = figs.get(`${p.d.body}-rest`)?.top ?? 1.7;
          for (let k = 0; k < 2; k++) {
            const o = (i * 2 + k) * 4;
            sA.set([p.x, p.y, p.z, p.walk!.phase], o);
            sB.set([p.walk!.bx, p.walk!.bz, p.walk!.period, 0], o);
            sC.set([k, top * p.d.scale, 0, 0], o);
          }
        });
        sg.setAttribute('sA', new THREE.InstancedBufferAttribute(sA, 4));
        sg.setAttribute('sB', new THREE.InstancedBufferAttribute(sB, 4));
        const sCa = new THREE.InstancedBufferAttribute(sC, 4);
        sg.setAttribute('sC', sCa);
        const sunWas = new THREE.Vector3();
        const reachAway = () => {
          const d = ctx.sunDirection, h = Math.hypot(d.x, d.z);
          if (h < 1e-3 || sunWas.dot(d) > 0.99996) return;
          sunWas.copy(d);
          const ax = -d.x / h, az = -d.z / h;
          strolling.forEach((p, i) => {
            const [x0, z0] = o.toPlan(p.x, p.z), [x1, z1] = o.toPlan(p.x + ax, p.z + az);
            const dir: Pt = [x1 - x0, z1 - z0];
            let free = Infinity;
            for (let k = 0; k <= 8; k++) {
              const u = k / 8;
              free = Math.min(free, toWallAlong(o.toPlan(p.x + (p.walk!.bx - p.x) * u, p.z + (p.walk!.bz - p.z) * u), dir));
            }
            sC[(i * 2 + 1) * 4 + 2] = Math.min(SHADOW_MAX, free - 0.15);
          });
          sCa.needsUpdate = true;
        };
        reachAway();
        ctx.onFrame(reachAway);
        sg.instanceCount = strolling.length * 2;
        const sm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
        sm.name = 'cape life: strollers shadows';
        const sc: N = attribute('sC', 'vec4') as N;
        const contact: N = sc.x.lessThan(0.5);
        const ring: N = float(1).sub(smoothstep(select(contact, float(0.3), float(0.45)), 1.0, length(uv().sub(0.5).mul(2))));
        const toTip: N = float(1).sub(uv().y);
        const direct: N = smoothstep(0.0, 0.1, uSun.y);
        sm.colorNode = vec3(0, 0, 0);
        sm.opacityNode = ring.mul(select(contact, float(0.42), float(0.55).mul(direct).mul(float(1).sub(toTip.mul(0.6)))))
          .mul(uFade).mul(float(1).sub(uGone));
        placeWith(sm, () => {
          const a: N = attribute('sA', 'vec4') as N;
          const s = strollAt(a, attribute('sB', 'vec4') as N);
          const sun2: N = vec2(uSun.x, uSun.z), across: N = max(length(sun2), 0.001);
          const away: N = sun2.div(across).negate();
          const len: N = max(min(sc.y.mul(across).div(max(uSun.y, 0.05)), sc.z), 0.3);
          const ax: N = select(contact, s.F.xz, away);
          const wide: N = select(contact, float(0.44), float(0.46)), long: N = select(contact, float(0.64), len);
          const c: N = select(contact, s.at, s.at.add(away.mul(len.mul(0.5).sub(0.08))));
          const pl: N = positionLocal;
          const xz: N = c.add(vec2(ax.y, ax.x.negate()).mul(pl.x.mul(wide))).add(ax.mul(pl.z.mul(long)));
          positionLocal.assign(nearer(vec3(xz.x, a.y.add(0.03), xz.y)));
        });
        const shadows = new THREE.Mesh(sg, sm);
        shadows.name = sm.name;
        shadows.frustumCulled = false;
        shadows.castShadow = false;
        shadows.receiveShadow = false;
        shadows.renderOrder = ctx.order.ground + 2;
        grp.add(shadows);
        disposers.push(() => { decal.dispose(); sg.dispose(); sm.dispose(); });
        groups.push(grp);
        levelsOf.push(lv);
        spots.push(strolling);
        moving.push(grp);
        if (floorShedOn(q, 'touches')) grp.visible = !ctx.governor.floor;
        people$.draws += 2;
      }
      for (const g of groups) ctx.world.add(g);
      for (const f of file.figures) for (const g of [f.near, f.mid, f.low]) g.dispose();
      for (const g of Object.values(file.far)) g.dispose();
      triangles += people$.triangles.near;
      if (standing.length) ctx.shadows.invalidate();

      // one level a group at a time, by the camera's distance to the nearest of its people (the Australia lookout's
      // levels; a tenth's give past a bound, so a camera resting on one does not flicker; far beyond the last)
      let reach = ctx.detailMax ? [200, 800, 1e9] : PEOPLE_LEVELS;
      if (ctx.detailMax) ctx.lifted('cape life people: the near figures within 200 m, the mid to 800 m, the low beyond (was 40, 140 and 520 m)');
      const onTier = (t: number) => { if (!ctx.detailMax) reach = t >= 3 ? PEOPLE_LEVELS_LOW_TIER : PEOPLE_LEVELS; };
      onTier(ctx.governor.tier);
      ctx.onDispose(ctx.governor.onChange((t) => onTier(t)));
      const shown = groups.map(() => -1);
      const cam = new THREE.Vector3();
      const nearest = (list: Placed[]) => {
        let d = Infinity;
        for (const p of list) {
          // (a stroller anywhere on its way: the nearest point of it)
          const ex = p.walk ? p.walk.bx - p.x : 0, ez = p.walk ? p.walk.bz - p.z : 0, ll = ex * ex + ez * ez;
          const t = ll > 0 ? Math.max(0, Math.min(1, ((cam.x - p.x) * ex + (cam.z - p.z) * ez) / ll)) : 0;
          d = Math.min(d, Math.hypot(p.x + ex * t - cam.x, p.y + 0.9 - cam.y, p.z + ez * t - cam.z));
        }
        return d;
      };
      ctx.onFrame(() => {
        ctx.camera.getWorldPosition(cam);
        groups.forEach((_, gi) => {
          const d = nearest(spots[gi]);
          let want = reach.findIndex((rr, i) => d < rr * (i === shown[gi] ? 1.1 : 1));
          if (want < 0) want = 3;
          if (want !== shown[gi]) {
            shown[gi] = want;
            levelsOf[gi].forEach((mm, i) => (mm.visible = i === want));
          }
        });
        people$.level.standing = standing.length ? shown[0] : -1;
        people$.level.strolling = strolling.length ? shown[groups.length - 1] : -1;
      });
      // the levels hidden until first sight are drawn once in the reveal's compile (types.ts, MOUNTING)
      ctx.forCompile(() => {
        const was = levelsOf.map((l) => l.map((mm) => mm.visible));
        levelsOf.forEach((l) => l.forEach((mm) => (mm.visible = true)));
        return () => levelsOf.forEach((l, gi) => l.forEach((mm, i) => (mm.visible = was[gi][i])));
      });
      people$.ms = performance.now() - tb;
    }).catch((e) => console.warn('cape life: the people did not load', e));
    ctx.hold(ready);
  }
  for (const mesh of meshes) ctx.world.add(mesh);
  if (parked.length) ctx.shadows.invalidate();
  ctx.onDispose(() => disposers.forEach((fn) => fn()));

  // ---- THE FLOOR: the moving ones stand down while the island is at its floor (governor.ts)
  if (floorShedOn(q, 'touches')) {
    const stand = (on: boolean): void => moving.forEach((mm) => (mm.visible = !on));
    stand(ctx.governor.floor);
    ctx.onDispose(ctx.governor.onFloor(stand));
  }

  // ---- the clock: the life's own time, the cyclist's start, the hand-over's dissolve, the descent
  const heldLife = q.has('t') ? Number(q.get('t')) : null;
  let lifeOff = Number(q.get('lifeAt') ?? 0), rideOff = Number(q.get('cyclist') ?? 0);
  let labNext: { life?: number; ride?: number } | null = null;
  let startT: number | null = null, startWall = 0, startFrame = 0, frames = 0, underFilm = false, lifeNow = 0, lastT = 0, lastLife = 0;
  /** THE FOLLOWING's lags (s of each one's own schedule), the cyclist's ride before his, and the seconds cars have
   *  spent held up (the lab's info) */
  const lag = new Float64Array(carMovers.length);
  let rideLag = 0, rideRaw = 0, held = 0;
  const lapse = (p: number) => LAPSE_S * (p <= DESCENT_LAPSE[0] ? 0 : p >= DESCENT_LAPSE[1] ? 1 : (() => {
    const x = (p - DESCENT_LAPSE[0]) / (DESCENT_LAPSE[1] - DESCENT_LAPSE[0]);
    return x * x * x * (x * (x * 6 - 15) + 10);
  })());
  ctx.onFrame((_dt, t) => {
    frames++;
    const p = ctx.descent;
    // the visitor comes onto the island: the first frame the rig is free. The intro film locks it right after the
    // island's first frame and frees it at its hand-over; a lock that early starts it over, and the life dissolves in.
    if (ctx.rig.locked && startT !== null && frames - startFrame < 12 && p === 0) {
      startT = null;
      underFilm = true;
      uFade.value = 0;
    }
    if (startT === null && !ctx.rig.locked) {
      startT = t;
      startFrame = frames;
      startWall = performance.now();
    }
    if (underFilm) uFade.value = startT === null ? 0 : Math.min(1, (performance.now() - startWall) / FADE_MS);
    lastT = t;
    if (labNext) {
      if (labNext.life !== undefined) lifeOff = labNext.life - (heldLife ?? t) - lapse(p);
      if (labNext.ride !== undefined && startT !== null) rideOff = labNext.ride - (t + lapse(p) - startT);
      labNext = null;
    }
    lifeNow = (heldLife ?? t) + lifeOff + lapse(p);
    uT.value = lifeNow;
    uIdle.value = heldLife ?? t;
    uSun.value.copy(ctx.sunDirection);
    rideRaw = startT === null ? 0 : Math.max(0, t + lapse(p) - startT + rideOff);
    uRide.value = Math.max(0, rideRaw - rideLag);
    uGone.value = ss(DESCENT_GONE[0], DESCENT_GONE[1], p);
    if (!leavePlanned && (p > 0 || leaveHeld !== null)) leaveStep(Infinity);
    uLeave.value = leaveClock(leaveHeld ?? p);
    uTrailT.value = trailClock(leaveHeld ?? p);
    uFlare.value = ss(TRAIL_P[0] - 0.005, TRAIL_P[0] + 0.03, leaveHeld ?? p);
    uCarsGone.value = leaveOn ? Math.max(ss(0, 0.08, p), leaveHeld !== null && leaveHeld > 0 ? 1 : 0) : uGone.value;
    // the lamps come on as the sun goes (and through the descent's dusk)
    const el = (Math.asin(Math.max(-1, Math.min(1, ctx.sunDirection.y))) * 180) / Math.PI;
    uLamps.value = Math.max(ss(3, -2, el), ss(0.25, 0.42, p));
    follow(lifeNow - lastLife);
    lastLife = lifeNow;
  });

  // ---- for the sound, and the lab
  const carState = (i: number, at: number, lagged = lag[i]) => sampleAt(carMovers[i], (at + carMovers[i].phase - lagged) / carMovers[i].period, true);
  const placeOf = (s: number, off: number, out: Float32Array | number[]) => {
    const a = roadAt(r, s);
    out[0] = a.x - a.tz * off; out[1] = a.y + 0.6; out[2] = a.z + a.tx * off;
    return Math.abs(out[0]) < hx && Math.abs(out[2]) < hz;
  };
  function rideState(lagged = rideLag) {
    return sampleAt(movers[cyclistRow], Math.max(0, rideRaw - lagged) / movers[cyclistRow].period, false);
  }

  // ---- THE FOLLOWING. The movers going down the right lane, front first: each keeps its gap behind the one ahead of it
  // (a car going down or turning round at the end, or the cyclist on his way) by running that much behind its own
  // schedule (its lag, in seconds of it); a car makes its lag up slowly as it drives (a twentieth of a second a second)
  // and quickly beyond the cut (three tenths); the cyclist keeps his.
  function follow(dt: number) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 600);
    type M = { car: number; s: number; v: number; ahead: boolean; follows: boolean; gap: number; vis: boolean };
    const list: M[] = [];
    carMovers.forEach((_, i) => {
      const c = carState(i, lifeNow);
      const turning = c.s > TURN_AT - 2;
      const down = c.off > 0.5 && !turning;
      list.push({ car: i, s: c.s, v: c.v, ahead: c.vis && (down || turning), follows: c.vis && down, gap: 11, vis: c.vis });
    });
    if (rideT && startT !== null) {
      const c = rideState();
      const on = c.off < 3 && c.s < RIDE_TO - 1;
      list.push({ car: -1, s: c.s, v: c.v, ahead: on, follows: on, gap: 7, vis: true });
    }
    list.sort((a, b) => b.s - a.s);
    let changed = false;
    for (let k = 0; k < list.length; k++) {
      const m = list[k];
      const get = (lg: number) => (m.car >= 0 ? carState(m.car, lifeNow, lg) : rideState(lg));
      let lg = m.car >= 0 ? lag[m.car] : rideLag;
      const leader = list.slice(0, k).reverse().find((x) => x.ahead && x.s > m.s);
      const limit = leader && m.follows ? leader.s - (leader.car < 0 ? 10 : m.gap) : Infinity;
      if (m.s > limit) {
        for (let it = 0; it < 3 && m.s > limit; it++) {
          lg += (m.s - limit) / Math.max(get(lg).v, 0.8);
          m.s = get(lg).s;
        }
      } else if (lg > 0 && m.car >= 0) {
        const less = Math.max(0, lg - dt * (m.vis ? 0.05 : 0.3));
        const s2 = get(less).s;
        if (!(m.follows && s2 > limit)) { lg = less; m.s = s2; }
      }
      if (m.car >= 0) { if (lag[m.car] !== lg) { lag[m.car] = lg; changed = true; } } else rideLag = lg;
    }
    if (changed && carAttr) {
      carMovers.forEach((mm, i) => { carInst[i * 4 + 2] = mm.phase - lag[i]; });
      carAttr.needsUpdate = true;
    }
    uRide.value = Math.max(0, rideRaw - rideLag);
    held += list.filter((m) => m.car >= 0 && lag[m.car] > 0 && m.vis).length * dt;
  }
  const shown = () => uGone.value < 1 && !(ctx.governor.floor && floorShedOn(q, 'touches'));
  const heard = soundSource('cape-traffic', SOUND_N, SOUND_K);
  heard.on.fill(0);
  ctx.onDispose(() => dropSource('cape-traffic'));
  const sp = [0, 0, 0];
  const hear = (k: number, c: { s: number; off: number; v: number; vis: boolean }, on: boolean) => {
    const at = on && c.vis && placeOf(c.s, c.off, sp);
    heard.on[k] = at ? 1 : 0;
    if (!at) return;
    heard.p[k * 3] = sp[0]; heard.p[k * 3 + 1] = sp[1]; heard.p[k * 3 + 2] = sp[2];
    const a = roadAt(r, c.s), back = c.off < 0;
    heard.v[k * SOUND_K] = c.v;
    heard.v[k * SOUND_K + 1] = Math.atan2(back ? -a.tx : a.tx, back ? -a.tz : a.tz);
  };
  ctx.onFrame((_dt, t) => {
    if (!listening()) return;
    const on = shown();
    carMovers.forEach((_, i) => hear(i, carState(i, lifeNow), on));
    for (let i = carMovers.length; i < SOUND_N - 1; i++) heard.on[i] = 0;
    if (rideT && startT !== null) hear(SOUND_N - 1, rideState(), on);
    else heard.on[SOUND_N - 1] = 0;
    heard.t = t;
    heard.at = performance.now();
  });

  const buildMs = performance.now() - t0;
  const keep: [number, number, number][] = parked.map((p) => [p.x, p.z, 2.5]);
  /** each mover's place, its heading (radians from +z toward +x: the camera's yaw to look along it) and its speed */
  const where = () => {
    const one = (c: { s: number; off: number; v: number; vis: boolean }, back: boolean) => {
      const out = [0, 0, 0];
      placeOf(c.s, c.off, out);
      const a = roadAt(r, c.s);
      const fx = back ? -a.tx : a.tx, fz = back ? -a.tz : a.tz;
      return { at: out, heading: Math.atan2(fx, fz), v: c.v, on: c.vis, s: c.s };
    };
    return {
      lifeT: lifeNow,
      cars: carMovers.map((_, i) => { const c = carState(i, lifeNow); return one(c, c.off < 0); }),
      cyclist: rideT ? one(rideState(), false) : null,
      ride: uRide.value,
    };
  };
  /** THE TRAIL CAR at a descent's progress, on the CPU (the descent's trails are drawn from it: descent-seam.ts) */
  const trailAt = (pp: number) => {
    if (!leavePlanned) leaveStep(Infinity);
    const T = trail.trip;
    if (!T) return { s: 0, laneS: 0, going: false };
    const L = trailClock(pp), k = Math.min(T.n - 1.001, L / SIM_DT), k0 = Math.floor(k), w = k - k0;
    return { s: T.s[k0] + (T.s[k0 + 1] - T.s[k0]) * w, laneS: T.s[trail.laneK], going: L > 0 };
  };
  const trailInfo = () => {
    const c = parked[trail.car], T = trail.trip!;
    const pAt = (L: number) => { let a = 0, b = 1; for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (trailClock(m) < L) a = m; else b = m; } return Math.round(a * 1000) / 1000; };
    return {
      car: trail.car, s: Math.round(c.s), at: [c.x, c.y, c.z].map((v) => Math.round(v * 10) / 10), up: c.up, way: trail.way, clearOfStays: trail.clear, laneS: Math.round(T.s[trail.laneK]),
      inLaneAt: pAt(trail.pullS), overCutAt: pAt((T.s.findIndex((x) => x < 0) + 1) * SIM_DT), tripS: Math.round(T.n * SIM_DT), rate: trail.rate,
      stays: trail.stays.map((i) => ({ i, s: Math.round(parked[i].s), at: [parked[i].x, parked[i].y, parked[i].z].map((v) => Math.round(v * 10) / 10) })),
    };
  };
  const life: CapeLife = {
    fade: uFade,
    trail: trailOn ? { at: trailAt } : null,
    blocks(x, z, rr) {
      if (blocksBuilding(o.toPlan(x, z), rr)) return true;
      return keep.some(([px, pz, pr]) => Math.hypot(px - x, pz - z) < pr + 0.6 * rr);
    },
    info: () => ({
      buildMs: Math.round(buildMs * 10) / 10, ms: { trips: Math.round(tTrips - t0), slots: Math.round(tSlots - tTrips), people: Math.round(tPeople - tSlots), drawing: Math.round(buildMs - (tPeople - t0)) }, passed,
      triangles, draws: meshes.length + people$.draws,
      leaving: leaveOn ? (leaveStep(Infinity), {
        first: leaveP(Math.min(...leave.order.map((i) => leave.start[i]))), last: leaveP(Math.max(...leave.order.map((i) => leave.start[i]))), allOffBy: leaveP(Math.max(...leave.offAt)), waited: leave.waited, overParked: leave.close, viaEnd: leave.viaEnd, backFirst: leave.backFirst, ms: leave.ms, audit: { frames: (leaveAudit?.(), leave.audit.length), at: leave.audit.slice(0, 12).map(leaveP) },
        forced: leave.forced.map((i) => ({ i, s: Math.round(parked[i].s), side: Math.sign(parked[i].o), up: parked[i].up, at: [parked[i].x, parked[i].z].map((v) => Math.round(v * 10) / 10), start: leaveP(leave.start[i]) })),
        starts: leave.order.map((i) => leaveP(leave.start[i])),
        trail: trailOn ? trailInfo() : null,
      }) : null,
      cityParked: parked.flatMap((c, i) => (parkedModel[i] === 'city' ? [[c.x, c.y, c.z, c.F.x, c.F.z].map((v) => Math.round(v * 10) / 10)] : [])).slice(0, 12),
      movingCars: carMovers.length, parked: parked.length, people: folk.length, strolling: folk.filter((p) => p.walk).length,
      placedAt, figures: { triangles: people$.triangles, level: people$.level, draws: people$.draws, ms: Math.round(people$.ms * 10) / 10, bytes: people$.bytes }, rider: { bytes: riderBytes, frames: RIDER_FRAMES },
      cycle: CYCLE, rideSeconds: Math.round(rideSecs), started: startT, underFilm, fade: uFade.value, lifeT: lifeNow, lastT,
      lags: [...lag].map((x) => Math.round(x * 10) / 10), rideLag: Math.round(rideLag * 10) / 10, heldSeconds: Math.round(held),
      cyclist: rideT ? { ...rideState(), at: (() => { const out = [0, 0, 0]; const c = rideState(); placeOf(c.s, c.off, out); return out; })() } : null,
      cars: carMovers.map((_, i) => { const c = carState(i, lifeNow); const out = [0, 0, 0]; placeOf(c.s, c.off, out); return { ...c, at: out }; }),
    }),
  };
  /** a stroller's place and heading at a life time (the vertex stage's strollAt, on the CPU) */
  const strollAtCpu = (p: Placed, t: number) => {
    const w = p.walk!;
    const L2 = Math.max(Math.hypot(w.bx - p.x, w.bz - p.z), 0.1), Tw = L2 / 1.25, Tp = w.period / 2 - Tw;
    const tau = ((((t + w.phase) / w.period) % 1) + 1) % 1 * w.period;
    const out = tau < Tw, atB = tau < Tw + Tp, back = tau < 2 * Tw + Tp;
    const tc = Math.min(Tw, Math.max(0, out ? tau : tau - Tw - Tp));
    const ta = Math.min(0.8, Tw / 3), vmax = L2 / (Tw - ta), acc = vmax / ta, tr = Tw - tc;
    const along = tc < ta ? 0.5 * acc * tc * tc : tc < Tw - ta ? 0.5 * acc * ta * ta + vmax * (tc - ta) : L2 - 0.5 * acc * tr * tr;
    const f = Math.min(1, Math.max(0, along / L2));
    const u = out ? f : atB ? 1 : back ? 1 - f : 0;
    const dx = (w.bx - p.x) / L2, dz = (w.bz - p.z) / L2;
    const ang = out ? 0 : atB ? ss(0, 1.5, tau - Tw) * Math.PI : back ? Math.PI : Math.PI + ss(0, 1.5, tau - 2 * Tw - Tp) * Math.PI;
    const fx = dx * Math.cos(ang) - dz * Math.sin(ang), fz = dx * Math.sin(ang) + dz * Math.cos(ang);
    return { at: [p.x + (w.bx - p.x) * u, p.y, p.z + (w.bz - p.z) * u], heading: Math.atan2(fx, fz), walking: out || (!atB && back) };
  };
  /** how far a plan point is from the nearest walled edge (a drop of more than half a metre) of the terrace it is on */
  const toWall = (x: number, z: number) => {
    const pp = o.toPlan(x, z), t = terraceAt(pp);
    if (!t) return null;
    let best = Infinity;
    t.edges.forEach((e, i) => {
      if (e.drop <= 0.5) return;
      const A = t.poly[i], B = t.poly[(i + 1) % t.poly.length];
      const ex = B[0] - A[0], ez = B[1] - A[1], ll = ex * ex + ez * ez || 1;
      const k = Math.max(0, Math.min(1, ((pp[0] - A[0]) * ex + (pp[1] - A[1]) * ez) / ll));
      best = Math.min(best, Math.hypot(A[0] + ex * k - pp[0], A[1] + ez * k - pp[1]));
    });
    return Math.round(best * 100) / 100;
  };
  (globalThis as any).__capeLife = Object.assign(Object.create(life), {
    where,
    /** every person: where (a stroller's now), figure, clothes, the ground under them and how far from a wall */
    people: () => placed.map((p, i) => {
      const now = p.walk ? strollAtCpu(p, lifeNow) : { at: [p.x, p.y + lift[i], p.z], heading: p.heading, walking: false };
      let wall = toWall(p.x, p.z);
      if (p.walk) for (let k = 0; k <= 20; k++) {
        const w = toWall(p.x + ((p.walk.bx - p.x) * k) / 20, p.z + ((p.walk.bz - p.z) * k) / 20);
        if (w !== null) wall = wall === null ? w : Math.min(wall, w);
      }
      return { i, fig: `${p.d.body}-${p.d.pose}`, scale: Math.round(p.d.scale * 1000) / 1000, look: p.d.look, at: now.at, heading: now.heading, walking: now.walking, from: [p.x, p.y + (lift[i] ?? 0), p.z],
        walk: p.walk ?? null, ground: Math.round(groundAt(now.at[0], now.at[2]) * 1000) / 1000, y: Math.round((p.y + lift[i]) * 1000) / 1000, terrace: terraceAt(o.toPlan(p.x, p.z))?.name ?? null, wall };
    }),
    lab(o: { life?: number; ride?: number }) { labNext = o; ctx.requestFrame(); },
    /** THE LEAVING held at a descent's progress (for looking from anywhere; null: the descent's own) */
    leaveAt(pp: number | null) { leaveStep(Infinity); leaveHeld = pp; uLeave.value = leaveClock(pp ?? ctx.descent); uTrailT.value = trailClock(pp ?? ctx.descent); uFlare.value = ss(TRAIL_P[0] - 0.005, TRAIL_P[0] + 0.03, pp ?? ctx.descent); ctx.shadows.invalidate(); ctx.requestFrame(); },
    /** the movers at a life time and a ride time, worked out on the CPU without a frame (for the checks' sweeps) */
    probe(lifeT: number, rideT: number) {
      const put = (c: { s: number; off: number; v: number; vis: boolean }) => { const out = [0, 0, 0]; placeOf(c.s, c.off, out); return { ...c, at: out }; };
      return {
        cars: carMovers.map((_, i) => put(carState(i, lifeT))),
        cyclist: rideT >= 0 && cyclistRow >= 0 ? put(sampleAt(movers[cyclistRow], rideT / movers[cyclistRow].period, false)) : null,
      };
    },
  });
  return life;
}

