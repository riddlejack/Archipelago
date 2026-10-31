// The climb (High places room, the drawn night) and the dusk that leads into it: the view from the emergency
// staircase beside the Salzbergbahn at Hallstatt on the evening and night of 27 April 2025, ending on the
// framing of the Milky Way photograph. Markup and styles in _HighPlacesClimb.astro; the drawing in
// _high-places-climb-gl.ts and -glsl.ts; the records in atmosphere/records/generated/high-places/
// (pipeline/high_places_climb.py).
//
// REAL
//   - every catalogued star's place and brightness (HYG v4.4 to V 9.5; 16,316 in the part of the sky looked
//     at), and its colour from its B-V
//   - the sky's turning: the stars are placed for the instant shown, through the dusk from 19:51 CEST (the
//     alpenglow photograph's own time) and through the climb from 23:22 CEST (the "Going up" clip's own
//     time) to 00:42 CEST (the photograph), at the top station's latitude and longitude
//   - the sun in the dusk: its altitude and bearing at the foot of the stairs that evening, minute by minute
//     (Astronomy Engine): 2.3 degrees up on bearing 288 at 19:51:59, set at 20:11:46, civil dusk 20:45:53,
//     nautical 21:28:14, astronomical 22:16:17, 24.4 degrees down at 23:22:56. The time the reading shows is
//     the sun's own for the height it is drawn at
//   - which faces the sun's last light reaches: for every cell of the ground, the skyline of the mountains to
//     the west along the sun's bearing (Copernicus GLO-30, the whole tile, 32 km out), so the wall is lit where
//     the sun still stands over that skyline, and loses the light from the foot upward as the sun sinks
//   - the pink of that light, the wall's grey in shade and the forest's green (measured in the alpenglow
//     photograph, the camera's own frame of DSC_7365)
//   - the Milky Way's shape and colour (ESA Gaia DR2's map of 1.7 billion stars): where its lanes and its
//     star clouds lie, to about a twelfth of a degree
//   - the ridge and every slope (Copernicus GLO-30), seen from the camera's real place on the track at each height
//   - the track, its two heights (1,680 and 2,770 ft) and where it runs (OpenStreetMap's Salzbergbahn, the
//     relief record's profile)
//   - the streets (Lahn's under the stairs, the market town's, Obertraun's across the lake): their lines,
//     which are tagged lit or unlit, which is the main road; and the lake's outline (OpenStreetMap)
//   - the view at the top: the photograph's plate-solved pointing (azimuth 53.6, altitude 19.4, rolled 1.1
//     degrees) and its 30 mm lens on the D7500 (41.7 degrees across)
//   - the spruce's outline at the top (traced from the camera's own frame of that exposure) and the night
//     sky's colours (measured in the photograph and in the camera's unedited frame)
// DRAWN
//   - how fast he climbed: the height runs evenly across the eighty minutes (he did not log it), eased over
//     the first and last two seconds of the loop
//   - how the dusk is spread along the page: the sun's height is set by the scroll, slowly while it is
//     still up, faster once it is down; the evening sky's colours (the first a little deeper than the
//     photograph's pale exposure, then the pink band opposite the sunset, the blue hour, the town's glow
//     coming up low); when the lamps come on (the street lamps together a little after sunset, the windows
//     one by one); when the torch comes on; how the first stars come (as the sky lets them, brightest first,
//     until the lamps hold all but the brightest)
//   - the faint stars: the field under HYG's limit, to about magnitude 12, is not a catalogue. Each star of
//     it is placed by a number, thickly where Gaia's map shows a star cloud, thinly in the plain band, almost
//     none in a dust lane. The fine ragged edge of each lane and the grain of the band are drawn too
//   - how the town's light dims the stars and how it leaves the sky with height; how the stars twinkle; how
//     bright the Milky Way stands. While the title is over the sky the band is held under the level at which
//     white type reads and the faint field is dim; when the title has gone the band may stand twice as bright
//     and the faint field comes up (and goes down again while the swan's names are shown). The photograph
//     below is brighter still
//   - where each lamp stands along its street (OpenStreetMap maps no lamps here; they are set at uneven gaps), which
//     side streets are lit at all (the main road is, whole; LAMPS in _high-places-climb-gl.ts),
//     which houses show a light, the lamps' colours and powers, and the light on the streets' surface (summed
//     from those lamps). The town's houses are not drawn at all, and the ground round the lamps is black
//   - the valley floor by the foot of the stairs: the surface model carries the town's roofs there as lumps,
//     so the floor is drawn as its own smooth fan, falling nine metres from the stairs' foot to the shore
//   - the staircase: its planks, their grain and knots, its rails and the torch on them (their slope and
//     bearing are the track's; the view of them is from about forty-five feet beside the stairs; the rate its treads pass at is drawn, a time-lapse's;, since from on
//     them they are below the frame, and they keep their place in the frame while the view turns out over
//     the town)
//   - the camera before the top: at the valley station it looks east-north-east (bearing 78 degrees), 15
//     degrees above level, 80 degrees across, over the lake to the Sarstein's wall and Obertraun. In the
//     first sixth of the climb it turns out over the town (bearing 114, 5.5 degrees below level, so Obertraun's
//     lamps pass under the title's lines and not through them); from a
//     quarter of the way up it lifts, turns north and tightens in one move, to end on the photograph's
//     framing. (Along the photograph's own bearing the mountain's shoulder hides the market town from the
//     stairs until the top, and there it is 30 degrees under the frame.)
//   - the lake's ripple and what it does to the sky and the slopes mirrored in it (in the evening it shows
//     more sky than a mirror would, as rough water does)
//   - on the slopes: the beds, ledges and joints of the rock, its streaks, the forest's crowns, where the
//     last snow lies; where each spruce stands (these slopes are spruce forest; the trees are set on a
//     lattice: every one round the track but none in its cutting, which is drawn 120 m wide each side, across the lake only those on a slope that
//     turns from the eye, none on the far ridge, none where it would stand into the photograph's frame); the
//     warm edge on the crests at night; how the spruce at the top comes in
//
// The dusk: a passage 1.6 screens long directly above the climb, on the same canvas and from the same place.
// It is anchored to the page: the picture is a function of the scroll position alone (no clock, nothing
// eased in time; its ripple and shimmer are frozen), from the alpenglow photograph's instant when the stage
// is half in view to the climb's first instant a little before the dusk's foot. Its last frame is the
// climb's first: the same camera, the same instant, every evening term at nothing.
//
// The loop: 10.5 s of climb, 7.5 s held at the top (21 and 15 with ?climbpace=1x, the pace until October 28, 2026),
// then the first seconds of the next climb under a slow fade
// of the top's last frame. It runs on its own clock; scroll only decides whether it is on screen, and the
// clock stops while it is off screen or the page is hidden, so leaving and returning carries on. Reached from
// the dusk it starts at the foot (the dusk's last frame); reached any other way the first arrival is a third
// of the way up. Scrolled back up into the dusk, the climb's frame fades over the dusk's in 0.7 s.
//
// Off screen: no frame is drawn. More than a screen and a half away: the textures and vertex buffers are
// given back and the canvas shrinks to one pixel; within a screen and a half they are taken again and one
// frame is drawn before any of it can be seen.
//
// A page may run the band on past its own stretch (handle.setRest(px): the room does, to the foot of its page;
// off unless called, and the lab page never calls it). The stage then stays held in the window for that run
// as a still backdrop: when the band's own foot meets the foot of the window the picture as it stands fades,
// in REST.settle seconds, to the top of the climb as the still has it (the photograph's framing, the stars
// where they stood at 00:42) without the spruce, and nothing more is drawn. It quietens under a veil by the scroll alone
// (--climb-settle on the band, 0..1 over REST.over of a screen; the page says how far with --climb-veil).
// Scrolled back up into the scene, the backdrop's frame fades over the scene's in 0.7 s and the loop's clock
// carries on. For such a page the handle also says what the evening sky is doing (evening, edgeAltitude) and
// what height the reading shows (heightFt).
//
// Such a page is being scrolled while the scene loads, so it may also ask for the set-up a step at a time
// (ClimbOptions.gentle: the shaders one a frame from two and a half screens off, the textures and buffers a few
// milliseconds a frame from a screen and a half off), and for its titles' time on a fling (titleHold).
//
// Still (reduced motion, below 960 px, the governor's last tier, ?climb=still): the top of the climb, drawn
// once; the dusk has no band.
// The governor's tiers: 1 a canvas 0.82 as large each way, 2 and 3 0.66, the ground at one point per cell
// instead of two and no spruces across the lake, 3 every other frame, 4 the still. The faint field is thinned
// with them (1.1 million numbers tried at tier 0, 380,000 at tier 3).
// Debug: ?climb=<0..1> pins the climb; ?climb=top; ?climb=still; ?dusk=<0..1> pins the dusk; ?swan=1 holds
// the constellation on; ?cap=<megapixels> caps the canvas (default 5); ?at=<seconds> starts the loop's clock
// there; ?climblog collects frame times on window.__climb; ?tier=0..4 holds the governor's tier;
// ?cam=<bearing>,<tilt>,<field> tries another camera at the valley station; ?town=<bearing>,<tilt> another
// look over the town; ?stair=<right>,<forward>,<up> another place for the stairs; ?notitle hides the type
// (and shows the sky as it stands once the title has gone).
import { governor, TIER_MAX } from '../../components/room/governor';
import { horizonMatrix, julianDate, radecToVec, starColour, apply, type Mat3 } from '../../atmosphere/sky/sky';
import { ClimbRenderer, DUSK_ALT, type Assets, type ClimbRecord, type Frame, type Segment, type Step, type Vec3 } from './_high-places-climb-gl';
import recordUrl from '../../atmosphere/records/generated/high-places/climb.json?url';
import starsUrl from '../../atmosphere/records/generated/high-places/climb-stars.json?url';
import terrainUrl from '../../atmosphere/records/generated/high-places/climb-terrain.png?url';
import lakeUrl from '../../atmosphere/records/generated/high-places/climb-lake.png?url';
import lightUrl from '../../atmosphere/records/generated/high-places/climb-light.png?url';
import milkywayUrl from '../../atmosphere/records/generated/high-places/climb-milkyway.webp?url';
import spruceUrl from '../../atmosphere/records/generated/high-places/climb-spruce.webp?url';

const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
const nums = (key: string, n: number) => {
  const v = Q.get(key)?.split(',').map(Number);
  return v && v.length === n && v.every(Number.isFinite) ? v : null;
};
/** ?cam=<bearing>,<tilt>,<field>, ?town=<bearing>,<tilt>, ?stair=<right>,<forward>,<up> (debug). */
const cam0 = nums('cam', 3);
const town0 = nums('town', 2);
const stair0 = nums('stair', 3);

/** How fast the loop runs: twice the October 5 pace since October 28, 2026 (Jack asked for the whole section to run faster; friends shown the room did not see why the screen changed, nor scroll far enough to see
 *  it all). ?climbpace=1x is the pace before (the room's band is as long as it was then too: _Night.astro). */
export const CLIMB_PACE = Q.get('climbpace') === '1x' ? 1 : 2;
/** ...and how much shorter the room's band is in scroll at that pace: two thirds as long (at half as long the titles
 *  lost their time on a fling and, on a page just loaded, the scene was not ready before the climb's stretch was by) */
export const CLIMB_SCROLL = CLIMB_PACE === 2 ? 1.5 : 1;

export const CLIMB = {
  /** seconds: the climb, the hold at the top, the fade into the next round */
  // (the climb was 45 s until October 5, when Jack asked for double the speed; 21 s
  // until October 28, and 10.5 s since)
  climb: 21 / CLIMB_PACE,
  hold: 15 / CLIMB_PACE,
  fade: 3 / CLIMB_PACE,
  /** seconds of easing at each end of the climb */
  ease: 1.5 / CLIMB_PACE,
  /** where the loop's clock stands on the first arrival (unless the dusk hands it over) */
  enter: 6.5 / CLIMB_PACE,
  /** the camera at the valley station: field across, tilt and bearing, degrees */
  hfov0: cam0?.[2] ?? 80,
  pitch0: cam0?.[1] ?? 15,
  az0: cam0?.[0] ?? 78,
  /** the look out and down over the town, reached a sixth of the way up */
  azTown: town0?.[0] ?? 114,
  pitchTown: town0?.[1] ?? -5.5,
  /** megapixels */
  cap: 5,
  /** the title holds while the band has scrolled less than this share of a screen past the top. At twice the pace
   *  the climb's stretch is 0.8 of a screen and its title came in over the first fifth of the half it had, so a slow
   *  scroll read it for 0.25 of a screen (preflight's mark 0.45; 0.7 at the old pace): 0.65 gives it about half a
   *  screen again, and still goes before the stage comes to rest at 0.8 */
  titleUntil: CLIMB_PACE === 2 ? 0.65 : 0.5,
  /** and at least this long after an arrival, seconds */
  titleFor: 2.6,
  stillBelow: 960,
};

export const DUSK = {
  /** the scroll, in screens from the passage's top, at which the dusk starts and (before its foot) ends (the room's
   *  passage is shorter at twice the climb's pace, CLIMB_SCROLL, and so is all of this) */
  from: -0.5 / CLIMB_SCROLL,
  beforeFoot: 0.12 / CLIMB_SCROLL,
  /** its title stands until the passage has scrolled this share of a screen past the top (as long at twice the pace) */
  titleUntil: 0.5,
  /** seconds: the climb's frame over the dusk's, when the page is scrolled back up into the dusk */
  back: 0.7,
  /** the clock the dusk's ripple, shimmer and lamps are frozen at */
  t0: 7.3,
  /** The passage opens after sunset, at this geometric altitude: the lit wall is Jack's own photograph above
   *  it (DSC_7365), and the drawn wall in daylight looked rendered beside that (the orchestrator, October 4).
   *  From here down everything is silhouette, afterglow and lamps. */
  startGeo: -4.6,
  /** the sun's geometric altitude along the passage: share of the passage, degrees (the foot is the record's) */
  sun: [
    [0.3, -6.5],
    [0.6, -10.5],
    [0.85, -16.0],
  ] as [number, number][],
};

/** Only for a page that runs the band on past its own stretch (handle.setRest): the stage as a still backdrop. */
export const REST = {
  /** seconds: the scene's picture as it stands, fading to the top's */
  settle: 0.8,
  /** the backdrop quietens over this share of a screen of scroll past the stretch's foot (--climb-settle) */
  over: 0.45,
};

const DEG = Math.PI / 180;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const smoother = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The climb's progress, 0..1, from the loop's clock: even, eased over the first and last seconds. */
export function progressAt(u: number): number {
  const T = CLIMB.climb;
  const a = CLIMB.ease;
  if (u >= T) return 1;
  const v = 1 / (T - a);
  if (u < a) return (v * u * u) / (2 * a);
  if (u > T - a) return 1 - (v * (T - u) * (T - u)) / (2 * a);
  return v * (u - a / 2);
}

const fmtFt = (ft: number) => (Math.round(ft / 10) * 10).toLocaleString('en-US');
const clockOf = (ms: number, offsetHours: number) => {
  const d = new Date(ms + offsetHours * 3600000);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};
/** "2,140 ft · 00:07 CEST" */
export function readingAt(rec: Pick<ClimbRecord, 'time' | 'track'>, p: number, atMs?: number): string {
  const m = lerp(rec.track.valley_m, rec.track.top_m, p);
  const ms = atMs ?? lerp(Date.parse(rec.time.start_utc), Date.parse(rec.time.end_utc), p);
  return `${fmtFt(m / 0.3048)} ft · ${clockOf(ms, rec.time.utc_offset_hours)} CEST`;
}

const img = (url: string) =>
  new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.decoding = 'async';
    i.onload = () => res(i);
    i.onerror = () => rej(new Error(`climb: ${url} did not load`));
    i.src = url;
  });

/** A picture decoded off the main thread, its pixels as the file has them (the gentle set-up); the picture itself if that cannot be had. */
const decoded = async (url: string): Promise<TexImageSource> => {
  try {
    // (from the file's bytes, so the decoding is not the main thread's)
    const blob = await (await fetch(url)).blob();
    return await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'none' });
  } catch {
    return img(url);
  }
};

let loading: Promise<Assets> | null = null;
function load(gentle = false): Promise<Assets> {
  const pic: (url: string) => Promise<TexImageSource> = gentle && typeof createImageBitmap === 'function' ? decoded : img;
  loading ??= (async () => {
    const [record, starFile, terrain, lake, light, milkyway, spruce] = await Promise.all([
      fetch(recordUrl).then((r) => r.json() as Promise<ClimbRecord>),
      fetch(starsUrl).then((r) => r.json() as Promise<{ count: number; data: number[] }>),
      pic(terrainUrl),
      pic(lakeUrl),
      pic(lightUrl),
      pic(milkywayUrl),
      pic(spruceUrl),
    ]);
    const n = starFile.count;
    const stars = new Float32Array(n * 7);
    for (let i = 0; i < n; i++) {
      const d = starFile.data;
      const v = radecToVec(d[i * 4] / 1e4, d[i * 4 + 1] / 1e4);
      const bv = d[i * 4 + 3] === 9999 ? null : d[i * 4 + 3] / 100;
      // its colour, a little deeper than the eye gives a point of light (the photograph's stars are coloured)
      const c = starColour(bv).map((x) => x / 255);
      const mean = (c[0] + c[1] + c[2]) / 3;
      const k = c.map((x) => Math.min(1, Math.max(0, mean + (x - mean) * 1.7)));
      stars.set([v[0], v[1], v[2], d[i * 4 + 2] / 100, k[0], k[1], k[2]], i * 7);
    }
    return { record, stars, terrain, lake, light, milkyway, spruce };
  })();
  loading.catch(() => (loading = null));
  return loading;
}

/** The camera at progress p, for a canvas w by h (px). */
function cameraAt(rec: ClimbRecord, p: number, w: number, h: number) {
  const top = rec.camera_top;
  const pts = rec.track.points;
  const x = p * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(x));
  const t = x - i;
  const eye: Vec3 = [lerp(pts[i][0], pts[i + 1][0], t), lerp(pts[i][1], pts[i + 1][1], t), lerp(pts[i][2], pts[i + 1][2], t)];
  // the photograph's framing at the top: its width fills the canvas, or its height where the canvas is the taller shape
  const fTop = Math.max(w * top.f_over_width, h * top.f_over_height);
  // two moves, each eased at both ends: out over the town, then up to the photograph's framing
  const k1 = smoother(0, 0.17, p);
  const k2 = smoother(0.25, 1, p);
  const hfov = lerp(CLIMB.hfov0, top.hfov_deg, k2);
  const focal = (fTop * Math.tan((top.hfov_deg * DEG) / 2)) / Math.tan((hfov * DEG) / 2);
  const alt = (CLIMB.pitch0 + (CLIMB.pitchTown - CLIMB.pitch0) * k1 + (top.alt_deg - CLIMB.pitchTown) * k2) * DEG;
  const az = (CLIMB.az0 + (CLIMB.azTown - CLIMB.az0) * k1 + (top.az_deg - CLIMB.azTown) * k2) * DEG;
  const roll = top.roll_deg * DEG * smooth(0.3, 1, p);
  const fwd: Vec3 = [Math.cos(alt) * Math.sin(az), Math.cos(alt) * Math.cos(az), Math.sin(alt)];
  const r0: Vec3 = [Math.cos(az), -Math.sin(az), 0];
  const u0: Vec3 = [r0[1] * fwd[2] - r0[2] * fwd[1], r0[2] * fwd[0] - r0[0] * fwd[2], r0[0] * fwd[1] - r0[1] * fwd[0]];
  const c = Math.cos(roll);
  const s = Math.sin(roll);
  const right: Vec3 = [r0[0] * c - u0[0] * s, r0[1] * c - u0[1] * s, r0[2] * c - u0[2] * s];
  const up: Vec3 = [u0[0] * c + r0[0] * s, u0[1] * c + r0[1] * s, u0[2] * c + r0[2] * s];
  return { eye, fwd, right, up, focal, az, hfov };
}

// --- the dusk ------------------------------------------------------------------------------------

/** A monotone curve through points (x rising): Fritsch and Carlson's cubic, so nothing overshoots. */
function monotone(pts: [number, number][]): (x: number) => number {
  const n = pts.length;
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  const m: number[] = [d[0]];
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  m.push(d[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return (x: number) => {
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0;
    while (x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0];
    const t = (x - pts[i][0]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * pts[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

/** A colour (or any row of numbers) along a list of [x, row] stops, x falling or rising; linear between. */
function along(stops: [number, number[]][], x: number): number[] {
  const up = stops[0][0] < stops[stops.length - 1][0];
  const s = up ? stops : [...stops].reverse();
  if (x <= s[0][0]) return s[0][1];
  for (let i = 0; i + 1 < s.length; i++) {
    if (x <= s[i + 1][0]) {
      const t = (x - s[i][0]) / (s[i + 1][0] - s[i][0]);
      return s[i][1].map((v, k) => lerp(v, s[i + 1][1][k], t));
    }
  }
  return s[s.length - 1][1];
}

// The evening sky by the sun's geometric altitude: five colours, at 58, 30, 14, 6 and 0 degrees up (sRGB). The
// first is the alpenglow photograph's own sky (its pale blue at 18, 14 and 11 degrees, the camera's frame,
// held a little deeper than that frame's exposure has it); the rest are drawn: the pink band opposite the
// sunset with the earth's shadow under it, the blue hour, and the town's glow coming up low as the blue goes.
const SKY_AT: [number, number[]][] = [
  [2.3, [150, 190, 236, 184, 214, 244, 214, 233, 248, 232, 240, 246, 238, 240, 240]],
  [0, [124, 166, 224, 156, 190, 232, 200, 212, 236, 228, 212, 220, 226, 210, 212]],
  [-3, [82, 122, 192, 108, 142, 200, 160, 158, 198, 198, 164, 180, 152, 150, 178]],
  [-6, [40, 66, 134, 52, 80, 144, 76, 96, 150, 100, 104, 146, 92, 98, 132]],
  [-9, [22, 36, 84, 28, 44, 92, 42, 54, 98, 68, 64, 94, 82, 70, 88]],
  [-12, [15, 22, 50, 22, 28, 58, 36, 38, 66, 84, 70, 76, 110, 86, 74]],
  [-17, [13, 18, 37, 21, 29, 50, 40, 40, 58, 96, 78, 70, 120, 92, 72]],
];
// The sky's light on the ground, as a share of the photograph's (its shaded rock, 90 93 102, on rock of 0.6).
const AMBIENT_AT: [number, number[]][] = [
  [2.3, [0.76, 0.79, 0.87]],
  [0, [0.6, 0.64, 0.74]],
  [-3, [0.34, 0.38, 0.5]],
  [-6, [0.14, 0.17, 0.26]],
  [-9, [0.05, 0.062, 0.1]],
  [-12, [0.014, 0.018, 0.03]],
  [-15, [0, 0, 0]],
];

/** The evening sky's five colours for the sun's geometric altitude (the table above): sRGB 0..255, fifteen
 *  numbers, top first, at the altitudes DUSK_ALT. For a page that lays its own sky above the stage. */
export function eveningSky(geo: number): number[] {
  return along(SKY_AT, geo);
}
/** That sky's colour at an altitude (degrees), mixed as the shader mixes it (duskSky in the GLSL): sRGB 0..255. */
export function skyAtAltitude(sky: number[], alt: number): [number, number, number] {
  const c: [number, number, number] = [sky[0], sky[1], sky[2]];
  for (let k = 0; k < 4; k++) {
    const t = clamp01((DUSK_ALT[k] - alt) / Math.max(DUSK_ALT[k] - DUSK_ALT[k + 1], 1e-3));
    const s = t * t * (3 - 2 * t);
    for (let i = 0; i < 3; i++) c[i] += (sky[(k + 1) * 3 + i] - c[i]) * s;
  }
  return c;
}

interface SunTable {
  sec: Float64Array;
  geo: Float64Array;
  app: Float64Array;
  az: Float64Array;
  startMs: number;
}
function sunTable(rec: ClimbRecord): SunTable {
  const d = rec.dusk.data;
  const n = d.length / 4;
  const t: SunTable = { sec: new Float64Array(n), geo: new Float64Array(n), app: new Float64Array(n), az: new Float64Array(n), startMs: Date.parse(rec.dusk.start_utc) };
  for (let i = 0; i < n; i++) {
    t.sec[i] = d[i * 4];
    t.geo[i] = d[i * 4 + 1] / 100;
    t.app[i] = d[i * 4 + 2] / 100;
    t.az[i] = d[i * 4 + 3] / 100;
  }
  return t;
}
/** The instant the sun stands at this geometric altitude that evening (it only sinks), and where it is then. */
function sunAtGeo(t: SunTable, geo: number): { ms: number; geo: number; app: number; az: number } {
  const n = t.geo.length;
  let lo = 0;
  let hi = n - 1;
  if (geo >= t.geo[0]) hi = 0;
  else if (geo <= t.geo[n - 1]) lo = n - 1;
  else {
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (t.geo[mid] >= geo) lo = mid;
      else hi = mid;
    }
  }
  const k = lo === hi ? 0 : (t.geo[lo] - geo) / (t.geo[lo] - t.geo[hi]);
  return { ms: t.startMs + lerp(t.sec[lo], t.sec[hi], k) * 1000, geo, app: lerp(t.app[lo], t.app[hi], k), az: lerp(t.az[lo], t.az[hi], k) };
}

/** Everything the evening adds to a frame; at the dusk's end every term is nothing and the frame is the climb's first. */
interface Evening {
  ms: number;
  duskSky: Float32Array;
  dusk: number;
  ambient: Vec3;
  sunCol: Vec3;
  sunDir: Vec3;
  sunApp: number;
  sunGeo: number;
  sunAzK: number;
  /** the lamps' share of the night: the wash on the sky and the stars, the glow on the slopes */
  lamps: number;
  limit: number;
  torch: number;
}
const NO_SKY = new Float32Array(15);
const NIGHT_EVENING: Omit<Evening, 'ms' | 'limit'> = {
  duskSky: NO_SKY,
  dusk: 0,
  ambient: [0, 0, 0],
  sunCol: [0, 0, 0],
  sunDir: [0, 0, -1],
  sunApp: -30,
  sunGeo: -30,
  sunAzK: 1,
  lamps: 1,
  torch: 1,
};

// --- the staircase -----------------------------------------------------------------------------
// Its slope and bearing are the track's (70.9 percent, toward 341 degrees). It is seen from about forty-five feet (twenty until October 5)
// to its west, looking across it toward the lake: from on the stairs themselves nothing of them is inside
// this frame. As the clips have it: planks of weathered pale wood on two steel stringers, nothing between
// one plank and the next, a flat steel rail each side on posts. Drawn in flat tones and lines: each plank
// one tone (its own grey, and the torch's light at its middle), its edges, grain and knots as lines; the
// rail a band with a line of light along its top. The torch is the climber's phone, held at the chest and
// pointed up the stair: hard, cold white, gone within a few treads. Where it does not reach, the stair is
// a black shape; in the dusk the sky lights it.
const STAIR = {
  grade: Math.atan(0.709),
  /** the stair's centre line where the torch is, from the eye: metres right, forward and up, along the bearing the climb starts on */
  // (October 5, Jack: steps too big, and too few of them passing by. The stair
  // stood 27 ft off and showed three lit treads a hand wide each; it stands about 45 ft off now, in the same
  // place in the frame, its treads the clips' own size (a shoe and a bit deep, under three shoes wide), and the
  // torch carries a dozen of them)
  at: (stair0 ?? [-6.2, 12.1, -1.7]) as Vec3,
  /** and where it stands once the view has turned out over the town (the eye a little higher over it) */
  atTown: [-5.7, 10.4, -4.7] as Vec3,
  half: 0.38,
  step: 0.31,
  plank: 0.24,
  thick: 0.045,
  rail: 0.98,
  railH: 0.075,
  mid: 0.52,
  post: 1.7,
  from: -10.5,
  to: 9.5,
  /** the torch: this far up the stair from the centre, toward the lake, above the treads */
  torch: [-2.2, 0.0, 1.1] as Vec3,
  reach: 3.2,
  /** Metres of stair passed per second: seven treads a second, a time-lapse of a climb, each tread still seen
   *  (a sixth of a tread a frame at 60 Hz). The real pace of this climb, 28 m of stair a second, would be ninety
   *  treads a second and no stair at all; so the stair's pace is drawn, and the spruces are kept far enough from
   *  the track (TREES.cut in _high-places-climb-gl.ts) that none crosses the frame faster than the treads do. */
  pace: 2.2,
};
const WOOD: Vec3 = [0.8, 0.79, 0.75];
const STEEL: Vec3 = [0.62, 0.64, 0.66];
const TORCH: Vec3 = [0.9, 0.95, 1.0];
const hash1 = (n: number, k: number) => {
  const s = Math.sin(n * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

interface Stair {
  lines: Segment[];
  faces: Float32Array;
  faceCount: number;
}
function buildStair(az: number, at: Vec3, bearing: number, slide: number, torch: number, amb: Vec3, drop: number, st: Stair): void {
  st.lines.length = 0;
  st.faceCount = 0;
  if (drop > 9) return;
  const F: Vec3 = [Math.sin(az), Math.cos(az), 0];
  const R: Vec3 = [Math.cos(az), -Math.sin(az), 0];
  const tH: Vec3 = [Math.sin(bearing), Math.cos(bearing), 0];
  const cg = Math.cos(STAIR.grade);
  const sg = Math.sin(STAIR.grade);
  const ax: Vec3 = [tH[0] * cg, tH[1] * cg, sg];
  // toward the lake: to the right of the way up
  const lat: Vec3 = [Math.cos(bearing), -Math.sin(bearing), 0];
  const Q0: Vec3 = [R[0] * at[0] + F[0] * at[1], R[1] * at[0] + F[1] * at[1], at[2] - drop];
  // a point: s metres up the slope, l metres toward the lake, h metres above the treads' line, g metres level along the track
  const pt = (s: number, l: number, h: number, g = 0): Vec3 => [
    Q0[0] + s * ax[0] + l * lat[0] + g * tH[0],
    Q0[1] + s * ax[1] + l * lat[1] + g * tH[1],
    Q0[2] + s * ax[2] + h,
  ];
  const T = pt(STAIR.torch[0], STAIR.torch[1], STAIR.torch[2]);
  // the beam: up the stair and down onto the treads ahead
  const bm = Math.hypot(1.3 * cg, 1.3 * sg - 0.85);
  const beam: Vec3 = [(1.3 * ax[0]) / bm, (1.3 * ax[1]) / bm, (1.3 * ax[2] - 0.85) / bm];
  const r2 = STAIR.reach * STAIR.reach;
  /** the torch's light at a point, on a face whose normal is n (or none: an edge) */
  const light = (p: Vec3, n?: Vec3): number => {
    if (torch <= 0) return 0;
    const dx = p[0] - T[0];
    const dy = p[1] - T[1];
    const dz = p[2] - T[2];
    const d2 = dx * dx + dy * dy + dz * dz;
    const d = Math.sqrt(d2) || 1;
    const c = (dx * beam[0] + dy * beam[1] + dz * beam[2]) / d;
    const cone = smooth(0.05, 0.5, c);
    let k = 1;
    if (n) k = Math.max(0.1, -(n[0] * dx + n[1] * dy + n[2] * dz) / d);
    return (torch * cone * k * 2.3) / (1 + d2 / r2 + (d2 * d2) / (r2 * r2 * 5));
  };
  /** a surface's tone: its own colour in the sky's light and the torch's */
  const tone = (alb: Vec3, I: number, shade = 1): Vec3 => [
    Math.min(1, 0.011 + alb[0] * (amb[0] * shade + TORCH[0] * I)),
    Math.min(1, 0.011 + alb[1] * (amb[1] * shade + TORCH[1] * I)),
    Math.min(1, 0.013 + alb[2] * (amb[2] * shade + TORCH[2] * I)),
  ];
  const push = (p: Vec3, c: Vec3) => {
    let f = st.faces;
    const o = st.faceCount * 6;
    if (o + 6 > f.length) {
      f = new Float32Array(f.length * 2);
      f.set(st.faces);
      st.faces = f;
    }
    f[o] = p[0];
    f[o + 1] = p[1];
    f[o + 2] = p[2];
    f[o + 3] = c[0];
    f[o + 4] = c[1];
    f[o + 5] = c[2];
    st.faceCount++;
  };
  /** a face in one tone */
  const flat = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, col: Vec3) => {
    push(a, col);
    push(b, col);
    push(c, col);
    push(a, col);
    push(c, col);
    push(d, col);
  };
  const lum = (c: Vec3) => 0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2];
  const line = (a: Vec3, b: Vec3, width: number, c: Vec3, k: number, alpha = 1) => {
    const col: Vec3 = [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)];
    // a line on a black face is nothing
    if (lum(col) < 0.03 && k >= 1) return;
    st.lines.push({ a, b, width, col: [col[0], col[1], col[2], alpha] });
  };
  const up: Vec3 = [0, 0, 1];
  const west: Vec3 = [-lat[0], -lat[1], 0];
  const east: Vec3 = [lat[0], lat[1], 0];
  const piece = 0.31;

  // the stringers and the rails: the near pair shows its outer face (the torch is inside: dark), the far its inner
  for (const l of [STAIR.half, -STAIR.half]) {
    const far = l > 0;
    const n = far ? west : east;
    const off = far ? 0.05 : -0.05;
    for (let s = STAIR.from; s < STAIR.to - 1e-6; s += piece) {
      const s1 = Math.min(STAIR.to, s + piece);
      const sm = (s + s1) / 2;
      const Ib = far ? light(pt(sm, l, -0.1), n) : 0;
      flat(pt(s, l, -0.17), pt(s1, l, -0.17), pt(s1, l, -0.035), pt(s, l, -0.035), tone(STEEL, Ib * 0.55, 0.42));
      // the rail is a thin band: its light runs along it without a step
      const c0 = tone(STEEL, (far ? light(pt(s, l + off, STAIR.rail), n) : 0) * 0.9, far ? 0.7 : 0.5);
      const c1 = tone(STEEL, (far ? light(pt(s1, l + off, STAIR.rail), n) : 0) * 0.9, far ? 0.7 : 0.5);
      const r0 = pt(s, l + off, STAIR.rail - STAIR.railH);
      const r1 = pt(s1, l + off, STAIR.rail - STAIR.railH);
      const r2 = pt(s1, l + off, STAIR.rail);
      const r3 = pt(s, l + off, STAIR.rail);
      push(r0, c0);
      push(r1, c1);
      push(r2, c1);
      push(r0, c0);
      push(r2, c1);
      push(r3, c0);
      // the rail's top edge catches the light, on both rails; the lower bar is a thinner line
      const It = light(pt(sm, l + off, STAIR.rail));
      line(pt(s, l + off, STAIR.rail), pt(s1, l + off, STAIR.rail), 1.25, tone(STEEL, It * 1.5, 1.25), 1.3);
      const Im = light(pt(sm, l + off, STAIR.mid));
      line(pt(s, l + off, STAIR.mid), pt(s1, l + off, STAIR.mid), 1.6, tone(STEEL, Im * 0.8, 0.75), 1);
    }
  }
  // posts pass as the stair is climbed
  const j0 = Math.ceil((STAIR.from + slide) / STAIR.post);
  for (let j = j0; j * STAIR.post - slide < STAIR.to; j++) {
    const s = j * STAIR.post - slide;
    for (const l of [STAIR.half + 0.05, -STAIR.half - 0.05]) {
      const n2 = 3;
      for (let i = 0; i < n2; i++) {
        const h0 = -0.12 + ((STAIR.rail + 0.12) * i) / n2;
        const h1 = -0.12 + ((STAIR.rail + 0.12) * (i + 1)) / n2;
        line(pt(s, l, h0), pt(s, l, h1), 2.1, tone(STEEL, light(pt(s, l, (h0 + h1) / 2)) * 0.9, 0.6), 1);
      }
    }
  }
  // the planks
  const k0 = Math.ceil((STAIR.from + slide) / STAIR.step);
  for (let j = k0; j * STAIR.step - slide < STAIR.to; j++) {
    const s = j * STAIR.step - slide;
    const h1 = hash1(j, 1);
    const a = pt(s, -STAIR.half, 0);
    const b = pt(s, STAIR.half, 0);
    const c = pt(s, STAIR.half, 0, STAIR.plank);
    const d = pt(s, -STAIR.half, 0, STAIR.plank);
    // one tone a plank: its own weathered grey, the torch at its middle
    const alb: Vec3 = [WOOD[0] * (0.78 + 0.3 * h1), WOOD[1] * (0.78 + 0.3 * h1), WOOD[2] * (0.76 + 0.3 * h1)];
    const I = light(pt(s, 0, 0, STAIR.plank / 2), up);
    const top = tone(alb, I);
    flat(a, b, c, d, top);
    // its thickness: the face toward the way up is turned from the torch, and its west end
    const under = tone(alb, 0, 0.45);
    flat(pt(s, -STAIR.half, -STAIR.thick, STAIR.plank), pt(s, STAIR.half, -STAIR.thick, STAIR.plank), c, d, under);
    flat(pt(s, -STAIR.half, -STAIR.thick), pt(s, -STAIR.half, -STAIR.thick, STAIR.plank), d, a, tone(alb, I * 0.25, 0.6));
    // its edges: the arris toward the way up and the end, lighter; the edge toward the valley, a dark line
    line(d, c, 1.15, top, 1.32);
    line(a, d, 1.0, top, 1.2);
    line(a, b, 1.0, top, 0.55, 0.9);
    // its grain: lines along the plank, each a little bent, none quite reaching both ends
    const grains = 4 + Math.floor(hash1(j, 2) * 3);
    for (let g = 0; g < grains; g++) {
      const u0 = (g + 0.3 + 0.5 * hash1(j, 10 + g)) / grains;
      const from = -STAIR.half + 0.02 + 0.3 * STAIR.half * hash1(j, 20 + g);
      const to = STAIR.half - 0.02 - 0.3 * STAIR.half * hash1(j, 30 + g);
      const bend = (hash1(j, 40 + g) - 0.5) * 0.05;
      const mid = lerp(from, to, 0.35 + 0.3 * hash1(j, 50 + g));
      const g0 = STAIR.plank * u0;
      const g1 = STAIR.plank * Math.min(0.96, Math.max(0.04, u0 + bend / STAIR.plank));
      line(pt(s, from, 0.002, g0), pt(s, mid, 0.002, g1), 0.9, top, 0.62, 0.75);
      line(pt(s, mid, 0.002, g1), pt(s, to, 0.002, g0), 0.9, top, 0.62, 0.75);
    }
    // a knot on about one plank in three: a small dark eye the grain bends round
    if (hash1(j, 3) < 0.36) {
      const kl = (hash1(j, 4) - 0.5) * 1.4 * STAIR.half;
      const kg = STAIR.plank * (0.3 + 0.4 * hash1(j, 5));
      const rw = 0.035;
      const rg = 0.022;
      const ring: Vec3[] = [];
      for (let i = 0; i <= 6; i++) ring.push(pt(s, kl + rw * Math.cos((i / 6) * 2 * Math.PI), 0.003, kg + rg * Math.sin((i / 6) * 2 * Math.PI)));
      for (let i = 0; i < 6; i++) line(ring[i], ring[i + 1], 1.0, top, 0.48, 0.85);
    }
    // two screws at each end
    for (const l of [-STAIR.half + 0.05, STAIR.half - 0.05]) {
      for (const g of [0.06, STAIR.plank - 0.06]) line(pt(s, l - 0.008, 0.003, g), pt(s, l + 0.008, 0.003, g), 1.6, top, 0.4, 0.85);
    }
  }
}

// --- the swan ------------------------------------------------------------------------------------

interface Swan {
  /** per stroke, the J2000 unit vectors of its stars */
  strokes: Vec3[][];
  named: { key: string; name: string; v: Vec3 }[];
  /** every star of the figure, for the pointer's distance */
  all: Vec3[];
}
function swanOf(rec: ClimbRecord): Swan {
  const v = (k: string) => radecToVec(rec.swan.stars[k].ra_deg, rec.swan.stars[k].dec_deg) as Vec3;
  return {
    strokes: rec.swan.strokes.map((s) => s.map(v)),
    named: rec.swan.named.map((k) => ({ key: k, name: rec.swan.stars[k].name ?? k, v: v(k) })),
    all: Object.keys(rec.swan.stars).map(v),
  };
}
const norm = (a: Vec3): Vec3 => {
  const m = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / m, a[1] / m, a[2] / m];
};
/** The swan's lines for a reveal 0..1 (stroke by stroke) and an opacity; directions in (east, north, up). */
function swanLines(sw: Swan, H: Mat3, reveal: number, alpha: number, out: Segment[]): Segment[] {
  out.length = 0;
  if (alpha <= 0.004) return out;
  const total = sw.strokes.reduce((n, s) => n + s.length - 1, 0);
  let done = 0;
  for (const stroke of sw.strokes) {
    for (let k = 0; k + 1 < stroke.length; k++) {
      const part = clamp01(reveal * total - done);
      done++;
      if (part <= 0) continue;
      const a = apply(H, stroke[k]) as Vec3;
      const b = apply(H, stroke[k + 1]) as Vec3;
      // stand a little off each star, and draw as far as this stroke has got
      const gap = 0.013 / Math.max(0.05, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
      const t0 = gap;
      const t1 = lerp(gap, 1 - gap, part);
      const n = 6;
      for (let i = 0; i < n; i++) {
        const u0 = lerp(t0, t1, i / n);
        const u1 = lerp(t0, t1, (i + 1) / n);
        out.push({
          a: norm([lerp(a[0], b[0], u0), lerp(a[1], b[1], u0), lerp(a[2], b[2], u0)]),
          b: norm([lerp(a[0], b[0], u1), lerp(a[1], b[1], u1), lerp(a[2], b[2], u1)]),
          width: 1.2,
          col: [0.86, 0.9, 1.0, 0.62 * alpha],
        });
      }
    }
  }
  return out;
}

// --- mount -----------------------------------------------------------------------------------------

export interface ClimbHandle {
  /** the loop's clock, seconds */
  clock(): number;
  /** for checks: whether the GPU memory is held, the canvas's size, which passage the scroll stands in */
  state(): { released: boolean; canvas: [number, number]; zone: 'dusk' | 'climb' | 'rest' | null; dusk: number; near: boolean; rest: number; settle: number };
  /** The band runs on this many px past its own stretch, the stage held through them as a still backdrop
   *  (the top of the climb, drawn once). 0, the default, is the band as the lab has it. */
  setRest(px: number): void;
  /** For a page that lays its own sky above the stage: the sun's geometric altitude the dusk draws for the
   *  scroll as it stands (the passage's first until it starts). Null until the record is in. */
  evening(): { geo: number; d: number } | null;
  /** The altitude (degrees) of the sky along the stage's top edge at n points, left to right, for the camera
   *  at the foot of the climb; `above` continues the picture that many stage heights up. Null until the record is in. */
  edgeAltitude(n: number, above?: number): number[] | null;
  /** The height the reading shows, feet, while the climb itself is running on screen; null in the dusk, at
   *  rest, as a still and off screen. */
  heightFt(): number | null;
  destroy(): void;
}
export interface ClimbOptions {
  /** report frame intervals to the room's governor (true where no room loop does it, as on the lab page) */
  feedGovernor?: boolean;
  /** Set the scene up in small steps over many frames, and take its GPU memory back the same way, for a page
   *  that is being scrolled while the scene is still a screen and more away (a room). The same calls in the same
   *  order as the lab's all-at-once set-up, which this leaves as it is; if the stage reaches the window first,
   *  what is left is done at once. The pictures are decoded off the main thread for it. Off unless given. */
  gentle?: boolean;
  /** Seconds a title is owed once it has come up, however fast the page is flung on (off unless given; the lab
   *  page gives none). The dusk's stays its time out on the stage, and the climb's waits for it. The climb's,
   *  flung on past the band's own stretch (setRest), is marked for that time with data-climb-held on the band and
   *  stays `on`: the page moves it out over what follows, since the stage is under it there. */
  titleHold?: number;
  /** With titleHold: each title's place among a room's held titles (photography/high-places/_held.ts), so that one
   *  title is held at a time in the whole room. Given what to do when it must let go, it returns the room's one
   *  card to ask for. The climb's title is marked data-climb-held only once the card is its own (take() over 0),
   *  gives it up CARD_OUT_MS after the mark has gone (the page's fade), and lets go when told; each title says
   *  when it is up on the stage (here); the dusk's is not held while the visitor is going up (up). */
  titleHeld?: (letGo: () => void) => { here(on: boolean): void; take(): number; drop(): void; up(): boolean };
  /** Called once a round, the moment the climb reaches the top (the film's end, before the hold there): the room
   *  brings its photograph from the top station up then (photography/high-places/_night.ts). */
  onTop?: () => void;
}

export function mount(el: HTMLElement, opts: ClimbOptions = {}): ClimbHandle {
  const q = Q;
  const dbg = q.get('climb');
  const pinned = dbg === 'top' ? 1 : dbg !== null && dbg !== 'still' && Number.isFinite(Number(dbg)) ? clamp01(Number(dbg)) : null;
  const duskQ = q.get('dusk');
  const pinnedDusk = pinned === null && duskQ !== null && Number.isFinite(Number(duskQ)) ? clamp01(Number(duskQ)) : null;
  const swanHeld = q.get('swan') === '1';
  const cap = Number(q.get('cap')) > 0 ? Number(q.get('cap')) : CLIMB.cap;
  const log = q.has('climblog');
  const stage = el.querySelector<HTMLElement>('[data-climb-stage]')!;
  const canvas = el.querySelector<HTMLCanvasElement>('[data-climb-canvas]')!;
  const title = el.querySelector<HTMLElement>('[data-climb-title]');
  const duskTitle = el.querySelector<HTMLElement>('[data-dusk-title]');
  const duskBand = el.querySelector<HTMLElement>('[data-climb-dusk]');
  const readEl = el.querySelector<HTMLElement>('[data-climb-read]');
  const labels = [...el.querySelectorAll<HTMLElement>('[data-climb-star]')];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const gov = governor();
  const feed = opts.feedGovernor ?? !document.querySelector('[data-room]');
  const hold = Math.max(0, opts.titleHold ?? 0) * 1000;
  const gentle = !!opts.gentle;
  if (q.has('notitle')) el.dataset.notitle = '1';

  let assets: Assets | null = null;
  let gl: ClimbRenderer | null = null;
  let swan: Swan | null = null;
  let sun: SunTable | null = null;
  let sunOf: ((d: number) => number) | null = null;
  let failed = false;
  let raf = 0;
  let near = false;
  let close = false;
  let u = Number(q.get('at')) >= 0 && q.has('at') ? Number(q.get('at')) : CLIMB.enter;
  let shimmer = 0;
  let last = 0;
  let fade = 0;
  /** seconds the running fade takes */
  let fadeOver = CLIMB.fade;
  /** this round has reached the top (onTop said so) */
  let toppedRound = false;
  let slide = 0;
  let cssW = 0;
  let cssH = 0;
  let scale = 1;
  let odd = false;
  let stillDrawn = '';
  let duskDrawn = '';
  let readShown = '';
  let zone: 'dusk' | 'climb' | 'rest' | null = null;
  /** px the band runs on past its own stretch with the stage held as a backdrop (setRest; 0: the band as it is) */
  let rest = 0;
  let restDrawn = '';
  let settleShown = '';
  let titleK = 1;
  let releaseTimer = 0;
  const stair: Stair = { lines: [], faces: new Float32Array(6 * 6 * 900), faceCount: 0 };
  const swanSegs: Segment[] = [];
  // the swan: how much of it is drawn, and how much it shows
  let swanReveal = swanHeld ? 1 : 0;
  let swanAlpha = swanHeld ? 1 : 0;
  let pointer: { x: number; y: number; at: number } | null = null;
  // where the band and its dusk lie on the page; the titles: on by the scroll, and for a moment after an arrival
  let bandTop = 0;
  let bandH = 1;
  let duskH = 0;
  let stageLeft = 0;
  let vh = 1;
  let arrivedAt = -1e9;

  const still = () => reduce.matches || window.innerWidth < CLIMB.stillBelow || dbg === 'still' || gov.tier >= TIER_MAX;
  const canRun = () => near && !document.hidden && !failed;

  const measure = () => {
    const band = el.getBoundingClientRect();
    bandTop = band.top + window.scrollY;
    bandH = band.height;
    duskH = duskBand ? duskBand.getBoundingClientRect().height : 0;
    vh = window.innerHeight;
  };
  const size = () => {
    const r = stage.getBoundingClientRect();
    cssW = Math.max(1, Math.round(r.width));
    cssH = Math.max(1, Math.round(r.height));
    stageLeft = r.left;
    measure();
    if (gl?.released) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const tier = [1, 0.82, 0.66, 0.66, 0.66][Math.min(TIER_MAX, gov.tier)];
    scale = Math.min(dpr, Math.sqrt((cap * 1e6) / (cssW * cssH))) * tier;
    const w = Math.max(2, Math.round(cssW * scale));
    const h = Math.max(2, Math.round(cssH * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl?.drop();
      fade = 0;
      duskDrawn = '';
      restDrawn = '';
    }
  };
  /** The stage's top in the window, from the scroll alone (it holds at 0 while the band passes). */
  const stageTop = () => {
    const y = window.scrollY - bandTop;
    const held = bandH - cssH;
    return y < 0 ? -y : y > held ? held - y : 0;
  };
  /** The band's own foot has met the foot of the window: the stage is the backdrop (only with setRest). */
  const resting = () => rest > 0 && window.scrollY - bandTop >= bandH - rest - vh;
  /** Which of the two the scroll stands in (or, past them on a page that runs the band on, the rest). */
  const zoneNow = (): 'dusk' | 'climb' | 'rest' => {
    if (resting()) return 'rest';
    if (pinnedDusk !== null) return 'dusk';
    if (pinned !== null || duskH < 1) return 'climb';
    return window.scrollY - bandTop < duskH ? 'dusk' : 'climb';
  };
  /** The dusk's progress, 0..1, from the scroll alone. */
  const duskNow = (): number => {
    if (pinnedDusk !== null) return pinnedDusk;
    const y = (window.scrollY - bandTop) / vh;
    const end = duskH / vh - DUSK.beforeFoot;
    return clamp01((y - DUSK.from) / (end - DUSK.from));
  };

  /** The evening at the dusk's progress d. */
  const eveningAt = (d: number): Evening => {
    const s = sunAtGeo(sun!, sunOf!(d));
    const geo = s.geo;
    const sky = along(SKY_AT, geo);
    const duskSky = new Float32Array(15);
    for (let i = 0; i < 15; i++) duskSky[i] = sky[i] / 255;
    const amb = along(AMBIENT_AT, geo);
    // the sun's last light: the photograph's pink on its lit rock (227 168 151) less the sky's share; redder
    // and weaker as it goes down
    const k = Math.pow(smooth(-0.9, 2.4, s.app), 0.8);
    const sunCol: Vec3 = [1.3 * k, 0.6 * k * (0.72 + 0.28 * k), 0.33 * k * (0.5 + 0.5 * k)];
    const a = s.app * DEG;
    const z = s.az * DEG;
    const [az0, az1] = assets!.record.dusk.light.az_deg;
    const lamps = 1 - smooth(-8, -3, geo);
    return {
      ms: s.ms,
      duskSky,
      dusk: smooth(-17, -11, geo),
      ambient: [amb[0], amb[1], amb[2]],
      sunCol,
      sunDir: [Math.cos(a) * Math.sin(z), Math.cos(a) * Math.cos(z), Math.sin(a)],
      sunApp: s.app,
      sunGeo: geo,
      sunAzK: clamp01((s.az - az0) / (az1 - az0)),
      lamps,
      // the first stars come as the sky lets them, brightest first; by the end the lamps hold all but those
      limit: 5.0 - 8 * (1 - lamps),
      torch: 1 - smooth(-13, -10.5, geo),
    };
  };

  const frameFor = (p: number, time: number, ev: Evening | null = null): Frame => {
    const rec = assets!.record;
    const cam = cameraAt(rec, p, canvas.width, canvas.height);
    const ms = ev ? ev.ms : lerp(Date.parse(rec.time.start_utc), Date.parse(rec.time.end_utc), p);
    const H = horizonMatrix(julianDate(ms), rec.frame.origin.lat, rec.frame.origin.lon);
    const e = ev ?? NIGHT_EVENING;
    // the stair falls away below the view as it lifts to the sky (the last steps are onto the station's platform)
    const amb: Vec3 = [e.ambient[0] * 0.92, e.ambient[1] * 0.92, e.ambient[2] * 0.92];
    // (it keeps its place in the frame while the view turns out over the town)
    const turn = smoother(0, 0.17, p);
    const stairAz = (CLIMB.az0 + (CLIMB.azTown - CLIMB.az0) * turn) * DEG;
    const stairAt: Vec3 = [lerp(STAIR.at[0], STAIR.atTown[0], turn), lerp(STAIR.at[1], STAIR.atTown[1], turn), lerp(STAIR.at[2], STAIR.atTown[2], turn)];
    // (in the dusk it stands still: the climb has not begun)
    buildStair(stairAz, stairAt, rec.track.bearing_deg * DEG, ev ? 0 : slide, e.torch, amb, 10 * smoother(0.42, 0.75, p), stair);
    swanLines(swan!, H, swanReveal, swanAlpha, swanSegs);
    const wash = (1 - smooth(0.02, 0.9, p)) * e.lamps;
    const mw = smooth(0.35, 1, p);
    return {
      eye: cam.eye,
      right: cam.right,
      up: cam.up,
      fwd: cam.fwd,
      focal: cam.focal,
      hor: H as unknown as number[],
      wash,
      limit: ev ? ev.limit : lerp(5.0, 9.7, smooth(0.08, 1, p)),
      mw,
      time,
      stairs: stair.lines,
      faces: stair.faces,
      faceCount: stair.faceCount,
      swan: swanSegs,
      spruce: smoother(0.84, 1, p),
      fade,
      stride: gov.tier >= 2 ? 2 : 1,
      duskSky: e.duskSky,
      dusk: e.dusk,
      ambient: e.ambient,
      sunCol: e.sunCol,
      sunDir: e.sunDir,
      sunApp: e.sunApp,
      sunGeo: e.sunGeo,
      sunAzK: e.sunAzK,
      townLight: (0.35 + 0.75 * (1 - smooth(0.02, 0.9, p))) * e.lamps,
      deep: smooth(0.45, 1, p) * (1 - 0.8 * titleK),
      faint: mw,
      faintCeil: lerp(0.74, 0.12, Math.max(titleK, swanAlpha)),
      faintCount: [1100000, 760000, 500000, 380000, 380000][Math.min(TIER_MAX, gov.tier)],
      bright: (1 - titleK) * (1 - swanAlpha),
      farTrees: gov.tier < 2,
    };
  };

  /** The reading goes out and comes back as the loop comes round, so its numbers never snap. */
  let turnTimer = 0;
  const turnReading = () => {
    if (!readEl) return;
    readEl.dataset.turn = '1';
    window.clearTimeout(turnTimer);
    turnTimer = window.setTimeout(() => delete readEl.dataset.turn, 550);
  };
  const showReading = (p: number, atMs?: number) => {
    if (!readEl || !assets) return;
    // while the reading is out (the loop coming round) it keeps the top's numbers
    if (readEl.dataset.turn && readShown) return;
    const text = readingAt(assets.record, p, atMs);
    if (text !== readShown) {
      readShown = text;
      readEl.textContent = text;
    }
  };

  /** Where a J2000 direction falls on the stage, CSS px, or null behind the camera. */
  const place = (f: Frame, v: Vec3): [number, number] | null => {
    const d = apply(f.hor as unknown as Mat3, v);
    const z = d[0] * f.fwd[0] + d[1] * f.fwd[1] + d[2] * f.fwd[2];
    if (z < 0.05) return null;
    const x = (d[0] * f.right[0] + d[1] * f.right[1] + d[2] * f.right[2]) / z;
    const y = (d[0] * f.up[0] + d[1] * f.up[1] + d[2] * f.up[2]) / z;
    return [cssW / 2 + (x * f.focal) / scale, cssH / 2 - (y * f.focal) / scale];
  };

  const updateSwan = (f: Frame, dt: number, now: number) => {
    if (!swan) return;
    let want = swanHeld;
    if (!want && pointer && now - pointer.at > 220 && zone !== 'dusk') {
      // resting within a hand's width of the figure
      const reach = Math.max(150, cssW * 0.085);
      for (const v of swan.all) {
        const s = place(f, v);
        if (s && Math.hypot(s[0] - pointer.x, s[1] - pointer.y) < reach) {
          want = true;
          break;
        }
      }
    }
    if (want) {
      swanAlpha = Math.min(1, swanAlpha + dt / 0.35);
      swanReveal = Math.min(1, swanReveal + dt / 1.7);
    } else {
      swanAlpha = Math.max(0, swanAlpha - dt / 0.9);
      if (swanAlpha <= 0) swanReveal = 0;
    }
    const total = swan.strokes.reduce((n, s) => n + s.length - 1, 0);
    // a name comes once the line has reached its star
    const reached: Record<string, number> = { deneb: 0.01, sadr: 1 / total, gienah: (swan.strokes[0].length - 1 + swan.strokes[1].length - 1 + 1) / total };
    for (const lab of labels) {
      const key = lab.dataset.climbStar!;
      const star = swan.named.find((n) => n.key === key);
      const s = star ? place(f, star.v) : null;
      const on = s && swanAlpha > 0.01 ? swanAlpha * smooth(reached[key] ?? 0, (reached[key] ?? 0) + 0.12, swanReveal) : 0;
      if (on > 0.01 && s) {
        lab.style.opacity = on.toFixed(3);
        lab.style.transform = `translate3d(${(s[0] + 12).toFixed(1)}px, ${(s[1] - 16).toFixed(1)}px, 0)`;
      } else if (lab.style.opacity !== '0') lab.style.opacity = '0';
    }
  };

  /** The part of the Milky Way patch the upper climb looks at, for the faint field: its box in the patch's frame. */
  const faintBox = (): [number, number, number, number] => {
    const rec = assets!.record;
    const M = rec.milkyway.matrix;
    let lon0 = 9;
    let lon1 = -9;
    let lat0 = 9;
    let lat1 = -9;
    // widest shape the stage can take: its field at each step, a little over
    for (const p of [0.5, 0.62, 0.75, 0.88, 1]) {
      const cam = cameraAt(rec, p, 2000, 1000);
      const ms = lerp(Date.parse(rec.time.start_utc), Date.parse(rec.time.end_utc), p);
      const H = horizonMatrix(julianDate(ms), rec.frame.origin.lat, rec.frame.origin.lon) as unknown as number[];
      for (let i = -1; i <= 1; i += 0.25) {
        for (let j = -1; j <= 1; j += 0.25) {
          const x = (i * 1000 * 1.08) / cam.focal;
          const y = (j * 620 * 1.08) / cam.focal;
          const d = norm([cam.fwd[0] + x * cam.right[0] + y * cam.up[0], cam.fwd[1] + x * cam.right[1] + y * cam.up[1], cam.fwd[2] + x * cam.right[2] + y * cam.up[2]]);
          // (east, north, up) back to J2000 (the horizon matrix's transpose), then into the patch's frame
          const v = [H[0] * d[0] + H[3] * d[1] + H[6] * d[2], H[1] * d[0] + H[4] * d[1] + H[7] * d[2], H[2] * d[0] + H[5] * d[1] + H[8] * d[2]];
          const qx = M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2];
          const qy = M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2];
          const qz = M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2];
          const lon = Math.atan2(qy, qx);
          const lat = Math.asin(Math.max(-1, Math.min(1, qz)));
          lon0 = Math.min(lon0, lon);
          lon1 = Math.max(lon1, lon);
          lat0 = Math.min(lat0, lat);
          lat1 = Math.max(lat1, lat);
        }
      }
    }
    const hw = rec.milkyway.half_width_deg * DEG;
    const hh = rec.milkyway.half_height_deg * DEG;
    return [Math.max(-hw, lon0), Math.max(-hh, lat0), Math.min(hw, lon1), Math.min(hh, lat1)];
  };

  const drawStill = () => {
    if (!gl || !assets) return;
    size();
    // (held as a backdrop, setRest: the spruce goes off as the stage quietens, with the scroll; the photograph
    // that rises over it has the spruce itself)
    const spruce = rest > 0 ? 1 - Number(settleShown || 0) : 1;
    const key = `${canvas.width}x${canvas.height}|${swanHeld}${rest > 0 ? `|${spruce.toFixed(3)}` : ''}`;
    if (key === stillDrawn) return;
    stillDrawn = key;
    fade = 0;
    titleK = 1;
    const f = frameFor(1, DUSK.t0);
    if (rest > 0) f.spruce = spruce;
    gl.draw(f, scale);
    showReading(1);
    updateSwan(f, 1, performance.now());
    el.dataset.climb = 'still';
  };

  /** The dusk's frame for the scroll as it stands; drawn only when something has changed. */
  const drawDusk = (force = false) => {
    if (!gl || !assets) return;
    const d = duskNow();
    const key = `${d.toFixed(5)}|${canvas.width}x${canvas.height}`;
    if (!force && fade <= 0 && key === duskDrawn) return;
    duskDrawn = key;
    const ev = eveningAt(d);
    const f = frameFor(0, DUSK.t0, ev);
    f.fade = fade * fade * (3 - 2 * fade);
    gl.draw(f, scale);
    showReading(0, ev.ms);
  };

  /** The backdrop's picture (setRest): the top of the climb as the still has it, its sky and its ridge, without
   *  the spruce (the photograph that rises over it has the spruce itself). */
  const restFrame = (): Frame => {
    titleK = 1;
    const f = frameFor(1, DUSK.t0);
    f.spruce = 0;
    return f;
  };
  /** The backdrop, drawn when it is first wanted, when the canvas has changed, and while the scene's last
   *  picture fades over it. */
  const drawRest = () => {
    if (!gl || !assets) return;
    const key = `${canvas.width}x${canvas.height}`;
    if (fade <= 0 && key === restDrawn) return;
    restDrawn = key;
    const f = restFrame();
    f.fade = fade * fade * (3 - 2 * fade);
    gl.draw(f, scale);
    showReading(1);
  };

  const times: number[] = [];
  const frame = (now: number) => {
    raf = 0;
    if (!canRun() || !gl || !assets || gl.released) return;
    if (still()) {
      drawStill();
      return;
    }
    const dtMs = last ? now - last : 0;
    last = now;
    raf = requestAnimationFrame(frame);
    const dtReal = Math.min(0.1, dtMs / 1000);
    // the title's weight on the sky follows the title
    const wantK = title && title.dataset.on === '1' && !el.dataset.notitle ? 1 : 0;
    titleK = wantK > titleK ? Math.min(1, titleK + dtReal / 0.5) : Math.max(0, titleK - dtReal / 1.2);

    const z = zoneNow();
    if (z !== zone) {
      if (z === 'rest') {
        // the scene's own stretch is over: the picture as it stands gives way to the top's, which stays as the backdrop
        fade = 0;
        if (zone === 'dusk') drawDusk(true);
        else if (zone === 'climb') gl.draw(frameFor(pinned ?? progressAt(u), shimmer), scale);
        if (zone !== null) {
          gl.hold();
          fade = 1;
          fadeOver = REST.settle;
        }
        if (!swanHeld) swanAlpha = swanReveal = 0;
        for (const lab of labels) lab.style.opacity = '0';
        restDrawn = '';
        if (feed) gov.reset();
      } else if (zone === 'rest') {
        // back up into the scene: the backdrop's frame, fading over the scene's; the title stands as on any arrival
        fade = 0;
        gl.draw(restFrame(), scale);
        gl.hold();
        fade = 1;
        fadeOver = DUSK.back;
        duskDrawn = '';
        arrivedAt = now;
      } else if (zone === 'dusk' && z === 'climb') {
        // the dusk hands over: its last frame is the climb's first
        u = 0;
        slide = 0;
        shimmer = DUSK.t0;
        fade = 0;
        gl.drop();
        arrivedAt = now;
      } else if (zone === 'climb' && z === 'dusk') {
        // back up into the dusk: the climb's frame as it stands, fading over the dusk's
        const p = pinned ?? progressAt(u);
        fade = 0;
        gl.draw(frameFor(p, shimmer), scale);
        gl.hold();
        fade = 1;
        fadeOver = DUSK.back;
      }
      zone = z;
      setTitle();
    }

    if (z === 'rest') {
      if (fade > 0) fade = Math.max(0, fade - dtReal / fadeOver);
      drawRest();
      if (el.dataset.climb !== 'live') el.dataset.climb = 'live';
      if (fade === 0) {
        // settled: nothing more is drawn until the scroll leaves the rest or the canvas changes
        gl.drop();
        cancelAnimationFrame(raf);
        raf = 0;
      }
      return;
    }

    if (z === 'dusk') {
      if (fade > 0) fade = Math.max(0, fade - dtReal / fadeOver);
      drawDusk();
      if (fade === 0) gl.drop();
      if (el.dataset.climb !== 'live') el.dataset.climb = 'live';
      return;
    }

    if (feed && dtMs > 0) gov.frame(dtMs, now);
    // at the governor's third tier, every other frame
    odd = !odd;
    if (gov.tier >= 3 && odd) return;
    const dt = Math.min(0.1, (gov.tier >= 3 ? dtMs * 2 : dtMs) / 1000);
    shimmer += dt;
    let p: number;
    if (pinned !== null) p = pinned;
    else {
      const period = CLIMB.climb + CLIMB.hold;
      u += dt;
      if (u >= period) {
        // round again: the top is drawn once more and kept, and fades over the first seconds of the next climb
        u -= period;
        toppedRound = false;
        fade = 0;
        gl.draw(frameFor(1, shimmer), scale);
        gl.hold();
        fade = 1;
        fadeOver = CLIMB.fade;
        turnReading();
      }
      p = progressAt(u);
      if (p >= 1 && !toppedRound) {
        toppedRound = true;
        opts.onTop?.();
      }
      if (fade > 0) fade = Math.max(0, fade - dt / fadeOver);
      if (fade === 0) gl.drop();
    }
    if (p < 1) slide += dt * STAIR.pace;
    const f = frameFor(p, shimmer);
    // the fade eases at both ends
    f.fade = fade * fade * (3 - 2 * fade);
    updateSwan(f, dt, now);
    if (swanSegs.length || swanAlpha > 0) swanLines(swan!, f.hor as unknown as Mat3, swanReveal, swanAlpha, swanSegs);
    const t0 = log ? performance.now() : 0;
    gl.draw(f, scale);
    showReading(p);
    if (log) {
      times.push(performance.now() - t0);
      (window as unknown as { __climb: unknown }).__climb = { times, u, p, tier: gov.tier, scale, canvas: [canvas.width, canvas.height], landVerts: gl.landVerts, segs: stair.lines.length, faces: stair.faceCount };
    }
    if (el.dataset.climb !== 'live') el.dataset.climb = 'live';
  };
  const kick = () => {
    if (!raf && canRun() && gl && !gl.released) {
      last = 0;
      raf = requestAnimationFrame(frame);
    }
  };

  // the titles
  let titleTimer = 0;
  /** (titleHold) when each title first came up in this pass down the band; for the climb's, -1 once its stretch has
   *  been reached without it; whether the climb's is waiting for the dusk's */
  let duskSeen = 0;
  let climbSeen = 0;
  let waited = false;
  /** when the climb's held title is let go (0: the stage is not the backdrop; -1: it is, and nothing is held) */
  let heldUntil = 0;
  /** a title's way in, ms (the transition in _HighPlacesClimb.astro) */
  const IN_MS = 500;
  /** (titleHeld) the page's fade of the held title and its putting away, ms: the card is given up when both have run */
  const CARD_OUT_MS = 750;
  let carded = false;
  let cardTimer = 0;
  /** a title's way out, ms (the transition in _HighPlacesClimb.astro), and on a swap (data-swap there) */
  const TITLE_OUT_MS = 600;
  const SWAP_OUT_MS = 250;
  const CROSS_OLD = Q.get('titlecross') === 'old';
  /** when each title last went, and over how long */
  const offAt = { climb: -1e9, dusk: -1e9 };
  const offMs = { climb: TITLE_OUT_MS, dusk: TITLE_OUT_MS };
  const duskGate = hold > 0 ? (opts.titleHeld?.(() => {}) ?? null) : null;
  const climbGate =
    hold > 0
      ? (opts.titleHeld?.(() => {
          // told to let go: nothing is held from now, and it has had its time
          if (heldUntil > 0) heldUntil = -1;
          setTitle();
        }) ?? null)
      : null;
  const setTitle = () => {
    const now = performance.now();
    const y = window.scrollY - bandTop;
    const s = (y - duskH) / vh;
    let climbOn: boolean;
    let duskOn: boolean;
    // (a page that runs the band on: whether the stage is the backdrop now, and how far it has quietened)
    const atRest = resting();
    if (rest > 0) {
      const k = atRest ? smooth(0, REST.over * vh, y - (bandH - rest - vh)) : 0;
      const v = k <= 0.001 ? '' : k >= 0.999 ? '1' : k.toFixed(3);
      if (v !== settleShown) {
        settleShown = v;
        if (v) el.style.setProperty('--climb-settle', v);
        else el.style.removeProperty('--climb-settle');
      }
      if ((el.dataset.climbRest === '1') !== atRest) {
        if (atRest) el.dataset.climbRest = '1';
        else delete el.dataset.climbRest;
      }
    }
    if (still()) {
      climbOn = true;
      duskOn = false;
    } else if (atRest) {
      climbOn = false;
      duskOn = false;
    } else if (pinnedDusk !== null) {
      climbOn = false;
      duskOn = pinnedDusk <= 0.51;
    } else if (pinned !== null || duskH < 1) {
      climbOn = !near || s < CLIMB.titleUntil || now - arrivedAt < CLIMB.titleFor * 1000;
      duskOn = false;
    } else if (!near) {
      // off screen, whichever the visitor will meet first stands ready, whole, not fading in
      climbOn = y >= duskH;
      duskOn = !climbOn;
    } else if (y < duskH) {
      climbOn = false;
      duskOn = y < DUSK.titleUntil * vh;
    } else {
      climbOn = s < CLIMB.titleUntil || now - arrivedAt < CLIMB.titleFor * 1000;
      duskOn = false;
    }
    // A page may ask that a title flung past still gets its time (titleHold).
    let wake = 0;
    if (hold > 0 && !still() && pinned === null && pinnedDusk === null && duskH >= 1) {
      // (a pass begins above the band: both titles are owed their time again)
      if (y < -vh) {
        duskSeen = climbSeen = 0;
        waited = false;
      }
      // the stage is far enough into the window for a title on it to be read
      const up = near && y > -0.7 * vh;
      if (duskOn && up && !duskSeen) duskSeen = now;
      // (in a room, nothing is held while the visitor is going up: its time is over where they turn)
      if (duskSeen && duskGate?.up()) duskSeen = Math.min(duskSeen, now - IN_MS - hold);
      // the dusk's stays its time out on the stage, and the climb's waits for it
      const duskLeft = duskSeen ? duskSeen + IN_MS + hold - now : 0;
      if (!duskOn && duskLeft > 0 && y >= 0 && !atRest) {
        duskOn = true;
        wake = duskLeft;
        if (y >= duskH) {
          climbOn = false;
          waited = true;
        }
      } else if (waited) {
        // its wait is over: it stands as on an arrival
        waited = false;
        if (y >= duskH && !atRest) {
          arrivedAt = now;
          climbOn = true;
        }
      }
      // the climb's: flung on past the band's own stretch before it has had its time, it has the whole of it
      // again, held for the page to show over what follows
      if (!atRest) {
        heldUntil = 0;
        if (y >= duskH && !climbSeen) climbSeen = -1;
        if (climbOn && up && climbSeen <= 0) climbSeen = now;
      } else if (!heldUntil) heldUntil = climbSeen && (climbSeen < 0 || now < climbSeen + IN_MS + hold) ? now + IN_MS / 2 + hold : -1;
      const owed = atRest && heldUntil > now;
      // (it has had its time: not again in this pass)
      if (atRest && heldUntil > 0 && !owed) climbSeen = now - IN_MS - hold;
      // (in a room: held once the room's one card is its own; asked for again shortly while it is not. The dusk's
      // title says first whether it is still up on the stage: at rest it is not.)
      duskGate?.here(near && y > -0.3 * vh && !atRest && duskOn);
      const held = owed && (!climbGate || climbGate.take() > 0);
      if (climbGate) {
        if (held) {
          carded = true;
          window.clearTimeout(cardTimer);
        } else if (carded) {
          carded = false;
          cardTimer = window.setTimeout(() => climbGate.drop(), CARD_OUT_MS);
        } else if (!owed) climbGate.drop();
      }
      if (owed) {
        if (held) climbOn = true;
        const left = held ? heldUntil - now : Math.min(40, heldUntil - now);
        wake = wake > 0 ? Math.min(wake, left) : left;
      }
      if ((el.dataset.climbHeld === '1') !== held) {
        if (held) el.dataset.climbHeld = '1';
        else delete el.dataset.climbHeld;
      }
    }
    // One title on the stage at a time (pol-hp, October 16, 2026: a dash across the dusk's foot, either way, had the
    // one fading out over 600 ms while the other came in over 500, two flags in one place for about a quarter of a
    // second). Where one is to come up while the other is up or still fading, the other goes over SWAP_OUT_MS
    // (data-swap, _HighPlacesClimb.astro) and the one waits for it to have gone, then comes in as on any arrival.
    // ?titlecross=old: both at once, as before.
    if (!CROSS_OLD && title && duskTitle) {
      const swap = (want: boolean, el: HTMLElement, other: HTMLElement, otherWant: boolean, key: 'climb' | 'dusk') => {
        if (!want || el.dataset.on === '1') return want;
        const otherKey = key === 'climb' ? 'dusk' : 'climb';
        if (other.dataset.on === '1' && !otherWant) {
          // (the other goes now, quickly)
          other.dataset.swap = '';
          other.dataset.on = '0';
          offAt[otherKey] = now;
          offMs[otherKey] = SWAP_OUT_MS;
        }
        let left = offAt[otherKey] + offMs[otherKey] - now;
        if (other.dataset.on !== '1' && left > SWAP_OUT_MS + 20) {
          // (still on its own slower way out: the rest of that is run in SWAP_OUT_MS)
          const rate = left / SWAP_OUT_MS;
          for (const a of other.getAnimations?.() ?? []) if (a instanceof CSSTransition) a.playbackRate *= rate;
          offMs[otherKey] = now - offAt[otherKey] + SWAP_OUT_MS;
          left = SWAP_OUT_MS;
        }
        if (other.dataset.on !== '1' && left > 0) {
          wake = wake > 0 ? Math.min(wake, left) : left;
          return false;
        }
        return want;
      };
      climbOn = swap(climbOn, title, duskTitle, duskOn, 'climb');
      duskOn = swap(duskOn, duskTitle, title, climbOn, 'dusk');
      for (const [el, on, key] of [[title, climbOn, 'climb'], [duskTitle, duskOn, 'dusk']] as const) {
        if (on && el.dataset.on !== '1') delete el.dataset.swap;
        if (!on && el.dataset.on === '1') {
          offAt[key] = now;
          offMs[key] = TITLE_OUT_MS;
        }
      }
    }
    if (title && (title.dataset.on === '1') !== climbOn) title.dataset.on = climbOn ? '1' : '0';
    if (duskTitle && (duskTitle.dataset.on === '1') !== duskOn) duskTitle.dataset.on = duskOn ? '1' : '0';
    // (for a room's other titles: which of the two is up on the stage, once the stage's top is in the top third
    // of the window, where a held card stands)
    if (duskGate || climbGate) {
      const onStage = near && y > -0.3 * vh && !atRest;
      duskGate?.here(onStage && duskOn);
      climbGate?.here(onStage && climbOn);
    }
    window.clearTimeout(titleTimer);
    const left = CLIMB.titleFor * 1000 - (now - arrivedAt);
    if (climbOn && left > 0 && s >= CLIMB.titleUntil && !atRest) wake = wake > 0 ? Math.min(wake, left) : left;
    if (wake > 0) titleTimer = window.setTimeout(setTitle, wake + 30);
  };
  let queued = false;
  const onScroll = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      setTitle();
      // (the loop stops once the backdrop has settled: the scroll leaving the rest starts it again)
      if (rest > 0 && !raf && zone !== null && zoneNow() !== zone) kick();
      // (the still, held as a backdrop, follows the scroll into it)
      if (rest > 0 && near && gl && !gl.released && still()) drawStill();
    });
  };

  /** One frame at once, for where the scroll stands, so the scene is whole before it is seen. */
  const first = () => {
    if (!gl || !assets || gl.released) return;
    size();
    if (still()) {
      stillDrawn = '';
      drawStill();
      return;
    }
    zone = zoneNow();
    fade = 0;
    if (zone === 'rest') {
      restDrawn = '';
      drawRest();
    } else if (zone === 'dusk') drawDusk(true);
    else {
      const p = pinned ?? progressAt(u);
      gl.draw(frameFor(p, shimmer), scale);
      showReading(p);
    }
    el.dataset.climb = 'live';
  };

  // The gentle set-up: what is still to run, a few milliseconds a frame, and what follows it.
  let steps: Generator<Step, void, void> | null = null;
  let after: (() => void) | null = null;
  let stepRaf = 0;
  /** the shaders are compiled (gentle) */
  let ready = false;
  const STEP_MS = 3.5;
  const stepsFailed = (e: unknown) => {
    steps = null;
    after = null;
    failed = true;
    el.dataset.climb = 'none';
    console.warn('climb: the scene could not be set up', e);
  };
  const runSteps = () => {
    stepRaf = 0;
    if (!steps) return;
    const t0 = performance.now();
    let done = false;
    try {
      for (;;) {
        const r = steps.next();
        done = !!r.done;
        // (enough for this frame: the time is up, or something large has just gone to the GPU)
        if (done || r.value === 'frame' || performance.now() - t0 >= STEP_MS) break;
      }
    } catch (e) {
      stepsFailed(e);
      return;
    }
    if (!done) {
      stepRaf = requestAnimationFrame(runSteps);
      return;
    }
    steps = null;
    const then = after;
    after = null;
    then?.();
  };
  const begin = (gen: Generator<Step, void, void>, then: () => void) => {
    steps = gen;
    after = then;
    if (!stepRaf) stepRaf = requestAnimationFrame(runSteps);
  };
  /** All that is left of it, now (the stage has reached the window). */
  const flush = () => {
    while (steps) {
      cancelAnimationFrame(stepRaf);
      stepRaf = 0;
      const gen = steps;
      try {
        while (!gen.next().done);
      } catch (e) {
        stepsFailed(e);
        return;
      }
      if (steps === gen) steps = null;
      const then = after;
      after = null;
      then?.();
    }
  };

  let starting = false;
  const start = () => {
    if (assets || failed || starting) return;
    starting = true;
    load(gentle)
      .then((a) => {
        assets = a;
        swan = swanOf(a.record);
        sun = sunTable(a.record);
        sunOf = monotone([[0, DUSK.startGeo], ...DUSK.sun, [1, sun.geo[sun.geo.length - 1]]]);
        if (gentle) {
          gl = ClimbRenderer.lazy(canvas, a);
          if (!gl) {
            failed = true;
            el.dataset.climb = 'none';
            return;
          }
          begin(gl.programSteps(), () => {
            ready = true;
            if (gl) gl.faintBox = faintBox();
            if (close || near) acquire();
          });
          if (near) flush();
          return;
        }
        gl = ClimbRenderer.create(canvas, a);
        if (!gl) {
          failed = true;
          el.dataset.climb = 'none';
          return;
        }
        gl.faintBox = faintBox();
        if (!close) {
          // loaded for nothing yet: the scene is still far off
          gl.release();
          return;
        }
        first();
        kick();
      })
      .catch((e) => {
        failed = true;
        el.dataset.climb = 'none';
        console.warn(e);
      });
  };

  /** Give the scene's GPU memory back, and take it again. */
  const release = () => {
    if (!gl || near) return;
    if (gentle && ready && steps) {
      // (taking it back was under way: what it has taken so far is given back)
      cancelAnimationFrame(stepRaf);
      stepRaf = 0;
      steps = null;
      after = null;
      gl.abandon();
      return;
    }
    if (gl.released) return;
    cancelAnimationFrame(raf);
    raf = 0;
    gl.release();
    canvas.width = 1;
    canvas.height = 1;
    stillDrawn = '';
    duskDrawn = '';
    restDrawn = '';
    fade = 0;
    el.dataset.climb = 'idle';
  };
  const acquire = () => {
    if (!gl || !gl.released) return;
    if (gentle) {
      // a step at a time while the scene is still off screen; at once if the stage is in the window already
      if (ready && !steps)
        begin(gl.acquireSteps(), () => {
          first();
          kick();
        });
      if (near) flush();
      return;
    }
    gl.acquire();
    first();
  };

  const offs: (() => void)[] = [];
  const on = <K extends keyof WindowEventMap>(t: EventTarget, type: K | string, fn: EventListener, o?: AddEventListenerOptions) => {
    t.addEventListener(type, fn, o);
    offs.push(() => t.removeEventListener(type, fn, o));
  };
  // records and shaders are fetched and built while the scene is still two and a half screens off
  const nearIO = new IntersectionObserver(
    (es) => {
      if (es.some((e) => e.isIntersecting)) start();
    },
    { rootMargin: '250% 0px 250% 0px' },
  );
  nearIO.observe(el);
  // within a screen and a half the scene holds its GPU memory; farther off it gives it back
  const closeIO = new IntersectionObserver(
    (es) => {
      close = es.some((e) => e.isIntersecting);
      window.clearTimeout(releaseTimer);
      if (close) acquire();
      else releaseTimer = window.setTimeout(release, 400);
    },
    { rootMargin: '150% 0px 150% 0px' },
  );
  closeIO.observe(el);
  const seeIO = new IntersectionObserver(
    (es) => {
      const was = near;
      // on screen means some of it is: a band that only touches the window's edge is not
      near = es.some((e) => e.isIntersecting && e.intersectionRect.height > 1);
      if (near && !was) {
        arrivedAt = performance.now();
        acquire();
        // where the scroll stands now, without a hand-over: the clock carries on
        if (gl && !gl.released && !still()) {
          const z = zoneNow();
          if (z !== zone) {
            zone = z;
            fade = 0;
            duskDrawn = '';
          }
        }
        setTitle();
        kick();
      }
      if (!near && was) {
        cancelAnimationFrame(raf);
        raf = 0;
        gov.reset();
        setTitle();
      }
    },
    { rootMargin: '0px', threshold: [0, 0.001] },
  );
  seeIO.observe(el);
  on(document, 'visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else kick();
  });
  on(window, 'scroll', onScroll, { passive: true });
  const resized = () => {
    size();
    stillDrawn = '';
    duskDrawn = '';
    setTitle();
    if (gl && assets && !gl.released && (still() || !raf)) {
      if (still()) drawStill();
      else kick();
    }
  };
  on(window, 'resize', resized, { passive: true });
  on(window, 'load', resized);
  const ro = new ResizeObserver(() => {
    measure();
    setTitle();
  });
  ro.observe(document.body);
  reduce.addEventListener('change', resized);
  gov.onChange(() => {
    size();
    stillDrawn = '';
    duskDrawn = '';
    kick();
  });
  on(stage, 'pointermove', ((e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const x = e.clientX - stageLeft;
    const y = e.clientY - stageTop();
    if (!pointer || Math.hypot(x - pointer.x, y - pointer.y) > 5) pointer = { x, y, at: performance.now() };
  }) as EventListener, { passive: true });
  on(stage, 'pointerleave', (() => (pointer = null)) as EventListener, { passive: true });
  on(canvas, 'webglcontextlost', ((e: Event) => {
    e.preventDefault();
    if (gl) gl.lost = true;
  }) as EventListener);
  on(canvas, 'webglcontextrestored', (() => {
    gl?.restore();
    stillDrawn = '';
    duskDrawn = '';
    restDrawn = '';
    kick();
  }) as EventListener);
  measure();
  {
    const r = stage.getBoundingClientRect();
    cssW = Math.max(1, Math.round(r.width));
    cssH = Math.max(1, Math.round(r.height));
    stageLeft = r.left;
  }
  setTitle();

  return {
    clock: () => u,
    state: () => ({ released: !gl || gl.released, canvas: [canvas.width, canvas.height], zone, dusk: duskNow(), near, rest, settle: Number(settleShown || 0) }),
    setRest(px) {
      const v = Math.max(0, Math.round(px));
      if (v === rest) return;
      rest = v;
      if (v) {
        el.style.setProperty('--climb-rest', `${v}px`);
        el.dataset.climbBackdrop = '1';
      } else {
        el.style.removeProperty('--climb-rest');
        delete el.dataset.climbBackdrop;
      }
      measure();
      setTitle();
      kick();
    },
    evening: () => (sun && sunOf ? { geo: sunOf(duskNow()), d: duskNow() } : null),
    edgeAltitude(n, above = 0) {
      if (!assets) return null;
      const cam = cameraAt(assets.record, 0, cssW, cssH);
      const tx = cssW / (2 * cam.focal);
      const ty = (cssH / (2 * cam.focal)) * (1 + 2 * above);
      const out: number[] = [];
      for (let i = 0; i < n; i++) {
        const nx = n > 1 ? -1 + (2 * i) / (n - 1) : 0;
        const z = cam.fwd[2] + nx * tx * cam.right[2] + ty * cam.up[2];
        const m = Math.hypot(cam.fwd[0] + nx * tx * cam.right[0] + ty * cam.up[0], cam.fwd[1] + nx * tx * cam.right[1] + ty * cam.up[1], z);
        out.push(Math.asin(Math.max(-1, Math.min(1, z / m))) / DEG);
      }
      return out;
    },
    heightFt: () => (assets && near && zone === 'climb' && !still() && !document.hidden ? lerp(assets.record.track.valley_m, assets.record.track.top_m, pinned ?? progressAt(u)) / 0.3048 : null),
    destroy() {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(stepRaf);
      steps = null;
      after = null;
      window.clearTimeout(releaseTimer);
      window.clearTimeout(titleTimer);
      nearIO.disconnect();
      closeIO.disconnect();
      seeIO.disconnect();
      ro.disconnect();
      reduce.removeEventListener('change', resized);
      for (const off of offs) off();
    },
  };
}
