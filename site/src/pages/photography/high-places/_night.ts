// The last third of the room, set into the page (#hallstatt-evening, #sunset, #climb, #colophon): the record of the
// afternoon of 27 April 2025 and the sky that follows its sun, the dusk and the climb (lab/_high-places-climb.ts,
// in _Night.astro), and the night that stays behind the Milky Way photograph, the story and the colophon.
//
// 1. THE AFTERNOON'S SKY, a ground the whole width of the room (the rail's column and the photo column alike) under
//    #sunset, to the top of the dusk's stage. One pane, a window high, that holds at the top of the window while
//    the section passes (position: sticky; nothing reads the scroll to move it); its picture is a function of the
//    scroll alone, so the same place on the page shows the same sky from above and from below.
//    Until October 7, 2026 the pane began at the top of #hallstatt-evening and was the afternoon's ground too. The
//    afternoon stands on the lake's water now (Jack's ruling that day; lab/_high-places-dawn.ts, mounted by
//    _lake.ts): the pane begins a window above #sunset, under Meteora's pale field, so it is holding in the window
//    when that field goes out over it, as before. What the afternoon keeps of this module is the record: its sky's
//    measured blues and the sun's height at each row's time are handed to the water (afternoon(), on window.__night),
//    and the rail's inks there are the water's. Where the lake is not mounted (no WebGL2) the pane begins under
//    February's foot as it did, and is the afternoon's ground.
//    REAL
//    - each frame's instant (the content set's, on the offset Jack confirmed) and where the sun stood then over the
//      lake: its altitude and bearing a row a minute (Astronomy Engine; records/generated/high-places/evening.json,
//      pipeline/high_places_evening.py). 43.6 degrees up on bearing 237 at 15:37:55; 2.3 up on 288 at 19:51:59; set
//      at 20:11:46.
//    - the sky's blues: measured in the skies of his own frames (the camera's unedited JPEGs), high, middle and low
//      in each: DSC_7279 (17:33, the sun 25.4 degrees up) and DSC_7330-HDR (18:46, 13.1 up). The pale of the sky
//      toward the sun: DSC_7251 (15:37). The pink of the last light: the sunlit rock in DSC_7365 (19:51).
//    - the sun's height in the window: 58 degrees at the window's top, the horizon at its foot, even steps between.
//    DRAWN
//    - a row's time: the mean of its frames' (a row holds frames up to an hour and a half apart), reached when the
//      row is at the middle of the window; between rows the time runs evenly with the page; above the first row it
//      is the first frame's.
//    - the sky above the frames' own height (they reach about 20 degrees up): carried on up by each frame's own
//      step, never darker than dark type can stand on. Between the two measured frames, and from the later one to
//      19:51, the colours are mixed by the sun's altitude; at 19:51 and after they are the dusk scene's own evening
//      sky (eveningSky in the lab module: the alpenglow frame's sky, held a little deeper), so the two are one sky.
//    - the sun: a small white core and a wide aureole, warming as it lowers, and the band of pink along the horizon
//      at the end. Sideways it drifts right with its bearing (51 degrees across half the rail's width), not to the
//      scale of its height: it is kept in the rail's column, where the ground shows.
//    - under the alpenglow photograph the page looks up, from the horizon to the sky above the dusk scene's frame,
//      while the sun goes from 2.3 degrees up to 4.6 down (the scene's first instant): the pane's last row is then
//      the scene's own top row (the same colours by the same rule, at the altitudes of the stage's top edge), and
//      stays so while the stage rises and darkens. No step where the stage's edge is.
//    - at the head: Meteora's pale field (its last colour, read from the page) going out over 0.6 of a screen.
//    - where the band is the lab's still (reduced motion, below 960 px) there is no dusk: the sky under the alpenglow
//      photograph goes down to the night itself, and its last colour is laid a little way over the still's top edge.
//
//    THE EVENING ON THE LAKE'S WATER (October 8, 2026; Jack's ruling of October 7: the sunset's rows on the same
//    water, the water going to glass at blue hour into the dusk). Where the lake is mounted the pane is not painted
//    at all and there is no drawn sun: the lake's canvas runs on under #sunset to the top of the dusk's stage, and
//    this module hands it the evening as it handed it the afternoon (evening(), on window.__night): the same record
//    by the same rules, as a place on the page instead of a time of the scroll. A row of the page has the sky of the
//    instant the pane showed with that row at the window's middle. What the water gives back there:
//    - the sky at the height flat water looks to (22 degrees up in the afternoon, lower as the sun lowers), a facet
//      that leans away the sky lower down and one that leans toward the eye the sky higher up (DRAWN, as the
//      afternoon's);
//    - the sky toward the sun (the aureole's colours above, by the sun's height: gold, then the measured pink of
//      19:51), strongest in the sun's column and falling away to either side on a long tail, and the pink of the
//      last light across the whole width as the sun reaches the horizon (DRAWN: how much of each, set against the
//      pane's own brightness in the rail's column, measured);
//    - under the alpenglow photograph the wind drops out (glass), and from its foot down the water turns to blue
//      hour over a screen or so of the page and looks up as the pane did: a tenth of a screen above the stage every
//      column gives back the altitude of the dusk scene's own top row there, in the scene's own evening sky, so the
//      last row of water is the stage's first.
//    The sun is its glitter on the water: its own colour by its height (gold, then red, nothing once it has set),
//    the threshold its sparks need and how narrow its road is, row by row. sun(y) says where it stands in the window
//    at a scroll position (its column, and the height the pane drew it at), for the haze that clears over it
//    (_meteora.ts). The pane and its head are kept for a page without the lake's water (no WebGL2); with the water,
//    the head (Meteora's pale going out) is laid only where the haze is its still picture and does not clear itself.
//
// 2. THE DUSK AND THE CLIMB: the lab's band as it is. The room adds only the run past its own stretch (setRest): the
//    stage stays held to the foot of the page as the night behind everything that follows, under a veil.
//    A title flung past (the afternoon's, the dusk's, the climb's) is held for the rest of its time, one at a time
//    in the whole room and never on the way up (_held.ts).
//
// 3. THE RAIL over this part. Each block's ink is worked out from what is painted under it (the pane's sky; on the
//    lake's water, the evening's tables at the block's place on the page, the palest and the deepest a facet there
//    gives back; the sunset's label is a block too): dark through the
//    afternoon (the muted ink the lightest that still holds 4.6:1 there). Under the alpenglow photograph, as the sky
//    goes down through the luminance where neither a dark nor a pale ink holds 4.5:1, each block is away: the lines
//    go for good (they stay away while the dusk and the climb have the window), the room's title comes back white
//    once the sky under it is dark enough. Everything returns in the night's pale as the backdrop quietens. All of
//    it from the scroll alone. The rail's section is not one of these blocks: it takes its ink and its fade from
//    the lines beside it (_section.ts), so it goes and returns with them. Through the climb it is told the height
//    the scene shows (window.__hpSection.setClimb, and an `hp:climb` event on the room), though with the lines
//    away it is away too; SECTION_IN_CLIMB keeps it and the two lines beside it in the window for the climb.
//
// No layout is read in a scroll handler: the places are read once after each change of layout (read()), and each
// frame works from the scroll position. Debug: the lab's own (?dusk=, ?climb=, ?tier=); ?eve=<HH:MM> holds the sky
// at that time of the afternoon; ?climbsection keeps the rail's section in the window through the climb;
// window.__night holds the climb's handle and state().
import record from '../../../atmosphere/records/generated/high-places/evening.json';
import { CLIMB, DUSK, eveningSky, skyAtAltitude, mount as mountClimb, type ClimbHandle } from '../../lab/_high-places-climb';
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { HELD_ZONE, heldTitle } from './_held';

const ROOM = 'high-places';
type RGB = [number, number, number];

/** the sky's top in the window, degrees up (the foot is the horizon): the highest of the evening sky's own stops */
const A_TOP = 58;
/** the afternoon's dark ink, and the darkest and lightest its muted ink may be (relative luminance) */
const DARK: RGB = [11, 17, 24];
const MUTED: RGB = [30, 40, 52];
/** the night's pale inks (the room's own ink; a muted one light enough for the veiled sky and its stars) */
const PALE = '#ebe7e0';
const PALE_MUTED = '#c6c2ba';
const WHITE = '#ffffff';
/** a caption's muted words once the sky under it is dark (4.6:1 up to a ground of 0.15) */
const CAPTION_MUTED = '#eef0f5';
/** Meteora's field at its foot, if the page has not built it (lab/_high-places-haze.ts, FIELD at its foot) */
const PALE_FIELD: RGB = [214, 232, 220];
/** The dark ink goes between these luminances of the ground under a block (4.6:1 fails under 0.21), and white
 *  comes between these (4.6:1 fails over 0.178). */
const DARK_OUT = [0.215, 0.275];
const WHITE_IN = [0.168, 0.118];
/** Where the band is the lab's still (reduced motion, below 960 px: no dusk passage), the sky under the alpenglow
 *  photograph goes on down to the night the still stands in: the sun this far down (the evening sky's last colours). */
const NIGHT_GEO = -18;
/** seconds the dusk's and the climb's titles are owed once up, however fast the page is flung (the lab's titleHold) */
const TITLE_HOLD_S = 1.7;
/** the held title (as the water's, _lake.ts) */
const HOLD_MS = 1800;
const FADE_MS = 400;
const HELD_TOP = 30;
/** Keep the rail's section in the window through the climb, with the two lines it stands between (the climb's own
 *  line of the parts and the caption's place), so its dot is seen riding the track. Off: the brief has every line
 *  but the room's title away while a scene has the window. They come over SECTION_IN of a screen once the climb
 *  has the window, and go before its foot. */
const SECTION_IN_CLIMB = true;
const SECTION_IN = 0.18;
/** the afternoon's time begins this far above the foot of February, px; without the lake's water under the
 *  afternoon the sky begins there too, and takes the rail's lines 0.2 of HEAD_TOP further down */
const SKY_UNDER = 220;
const HEAD_TOP = 560;
/** the heights of the sun at which the sky toward it and its own light are handed to the water (degrees) */
const AURA_AT = [38, 25, 13];
const CORE_AT = [30, 13];
const AURA_WARM = 0.3;
/** the sun's height given to #sunset's warm February frames, and where it stands as the alpenglow photograph leaves */
const WARM_GEO = 7;
const PINK_GEO = 0.3;
/** The evening on the lake's water. Its tables begin EVE_ABOVE of a window above #sunset (under Meteora's pale
 *  ground) and hold EVE_NX places across the window and EVE_NY down the stretch. Flat water gives back the sky
 *  EVE_FLAT degrees up with the sun high and EVE_LOW with it on the horizon; a whole lean of a facet is EVE_SPAN
 *  degrees of sky. EVE_GLOW: how much of what flat water gives back in the sun's column is the sky toward the sun,
 *  with the sun high and low; it is at half that EVE_REACH_PX rail widths to either side. EVE_PINK: how much is the
 *  pink of the last light, the whole width. (A facet that leans away gives back more of both, one that leans toward
 *  the eye less: the gold and the pink are in the ripple, on water that is still the sky's pale blue, as the pane's
 *  rail column was: measured there at 2000 x 1200, mean about 180 200 229 through the warm rows.) EVE_NEED: the steepness a facet needs to spark (the lake's units), high
 *  sun and low; EVE_ROAD: the share of the window its glitter reaches across, high and low. INK_KNEE: the water's
 *  luminance between which the dark ink's knee behind words lets go. */
const EVE_ABOVE = 2.3;
/** ...and the afternoon's last hour is held down to this share of a window above #sunset, then runs on */
const EVE_TURN = 1.3;
/** ...and under the alpenglow photograph's foot the water has turned to the dusk scene's own sky by this share of a
 *  window above the stage */
const EVE_SCENE = 0.1;
const EVE_NX = 33;
const EVE_NY = 144;
const EVE_FLAT = 22;
const EVE_LOW = 18;
const EVE_SPAN = 12;
const EVE_GLOW = [0.26, 0.2];
const EVE_REACH_PX = 2.4;
const EVE_PINK = 0.1;
const EVE_NEED = [1.5, 1.12];
const EVE_ROAD = [0.9, 0.42];
const INK_KNEE = [0.17, 0.25];

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lin = (v: number) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const lum = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const css = (c: number[], a = 1) => (a >= 0.999 ? `rgb(${Math.round(c[0])} ${Math.round(c[1])} ${Math.round(c[2])})` : `rgb(${Math.round(c[0])} ${Math.round(c[1])} ${Math.round(c[2])} / ${Math.max(0, a).toFixed(3)})`);
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
/** A row of numbers along [x, row] stops, x falling; linear between. */
function along(stops: [number, number[]][], x: number): number[] {
  if (x >= stops[0][0]) return stops[0][1];
  for (let i = 0; i + 1 < stops.length; i++) {
    if (x >= stops[i + 1][0]) return mix(stops[i + 1][1], stops[i][1], (x - stops[i + 1][0]) / (stops[i][0] - stops[i + 1][0]));
  }
  return stops[stops.length - 1][1];
}

// --- the record --------------------------------------------------------------------------------------------------------
const SUN = (() => {
  const d = record.sun.data;
  const n = d.length / 4;
  const t = { n, sec: new Float64Array(n), geo: new Float64Array(n), app: new Float64Array(n), az: new Float64Array(n), start: Date.parse(record.sun.start_utc) };
  for (let i = 0; i < n; i++) {
    t.sec[i] = d[i * 4];
    t.geo[i] = d[i * 4 + 1] / 100;
    t.app[i] = d[i * 4 + 2] / 100;
    t.az[i] = d[i * 4 + 3] / 100;
  }
  return t;
})();
/** Where the sun stood at an instant of that afternoon. */
function sunAt(ms: number): { geo: number; app: number; az: number } {
  const s = (ms - SUN.start) / 1000;
  const step = record.sun.step_s;
  const x = Math.min(SUN.n - 1, Math.max(0, s / step));
  const i = Math.min(SUN.n - 2, Math.floor(x));
  const k = x - i;
  return { geo: lerp(SUN.geo[i], SUN.geo[i + 1], k), app: lerp(SUN.app[i], SUN.app[i + 1], k), az: lerp(SUN.az[i], SUN.az[i + 1], k) };
}
/** The instant the sun's centre stood at this geometric altitude (all afternoon it only sinks). */
function msAtGeo(geo: number): number {
  let lo = 0;
  let hi = SUN.n - 1;
  if (geo >= SUN.geo[0]) return SUN.start;
  if (geo <= SUN.geo[hi]) return SUN.start + SUN.sec[hi] * 1000;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (SUN.geo[mid] >= geo) lo = mid;
    else hi = mid;
  }
  return SUN.start + lerp(SUN.sec[lo], SUN.sec[hi], (SUN.geo[lo] - geo) / (SUN.geo[lo] - SUN.geo[hi])) * 1000;
}
const TIME = new Map(record.frames.map((f) => [f.id, Date.parse(f.utc)]));
const FIRST_MS = Date.parse(record.frames[0].utc);
const LAST = record.frames[record.frames.length - 1];
const AZ0 = record.frames[0].sun.az_deg;
const AZ1 = LAST.sun.az_deg;

/** A frame's sky as five colours at the evening sky's own altitudes (58, 30, 14, 6, 0 degrees up): its three
 *  measured colours at 30, 14 and 6, carried on up by its own step (no darker than `floor`) and on down to the
 *  horizon's haze. */
function frameSky(file: string, floor = 0.32): { geo: number; sky: number[] } {
  const f = record.sky.frames.find((x) => x.file === file);
  if (!f) throw new Error(`high-places: no sky measured in ${file}`);
  const b = f.boxes as unknown as Record<string, { rgb: number[] } | undefined>;
  const high = b.high!.rgb;
  const low = b.low!.rgb;
  const mid = b.mid?.rgb ?? mix(high, low, 0.5);
  let top = high;
  for (let k = 2; k >= 0; k -= 0.1) {
    top = high.map((v, i) => Math.max(0, Math.min(255, v + (v - mid[i]) * k)));
    if (lum(top) >= floor) break;
  }
  const foot = low.map((v, i) => Math.max(0, Math.min(255, v + (v - mid[i]) * 0.8)));
  return { geo: f.sun_geometric_alt_deg, sky: [...top, ...high, ...mid, ...low, ...foot] };
}
const SKY_B = frameSky('DSC_7279_camera.jpg');
const SKY_C = frameSky('DSC_7330-HDR_camera.jpg');
const GEO_L = LAST.sun.geometric_alt_deg;
const SKY_L = eveningSky(GEO_L);
/** The sky's five colours for the sun's geometric altitude: his frames', then the dusk scene's own. */
function skyFor(geo: number): number[] {
  if (geo <= GEO_L) return eveningSky(geo);
  if (geo >= SKY_B.geo) return SKY_B.sky;
  if (geo >= SKY_C.geo) return mix(SKY_C.sky, SKY_B.sky, (geo - SKY_C.geo) / (SKY_B.geo - SKY_C.geo));
  return mix(SKY_L, SKY_C.sky, (geo - GEO_L) / (SKY_C.geo - GEO_L));
}
/** the sky toward the sun (DSC_7251) and the last sunlight on the rock (DSC_7365) */
const TOWARD_SUN = (record.sky.frames.find((f) => f.file === 'DSC_7251_camera.jpg')?.boxes.high.rgb ?? [215, 244, 255]) as number[];
const LAST_LIGHT = record.last_light.rgb as number[];
// The sun's own colours by its apparent altitude (drawn; the ends are the two measured ones).
const CORE: [number, number[]][] = [
  [30, [255, 254, 246]],
  [13, [255, 245, 216]],
  [6, [255, 228, 182]],
  [2.3, [253, 202, 164]],
  [0, [246, 176, 150]],
  [-2, [228, 156, 146]],
];
const AURA: [number, number[]][] = [
  [38, TOWARD_SUN],
  [25, mix(TOWARD_SUN, [255, 244, 222], 0.35)],
  [13, [252, 236, 200]],
  [6, [248, 214, 176]],
  [2.3, LAST_LIGHT],
  [-3, mix(LAST_LIGHT, [170, 140, 176], 0.6)],
];

// --- the rail's hook: the section's dot rides the track during the climb -----------------------------------------------
type ClimbHook = { setClimb(ft: number | null): void };
function findHook(): ClimbHook | null {
  const ok = (v: unknown): v is ClimbHook => !!v && typeof (v as ClimbHook).setClimb === 'function';
  const w = window as unknown as Record<string, unknown>;
  for (const key of ['__hpSection', '__section', '__rail', '__hpRail']) {
    try {
      const v = w[key];
      if (ok(v)) return v;
      if (v && typeof v === 'object') for (const inner of Object.values(v as Record<string, unknown>)) if (ok(inner)) return inner;
    } catch {
      /* a getter that throws is not the hook */
    }
  }
  const el = document.querySelector('[data-slot="section"]') as unknown as Record<string, unknown> | null;
  for (const key of ['__section', '__handle', 'section', 'handle']) if (el && ok(el[key])) return el[key] as ClimbHook;
  return null;
}

function start(hosts: LayerHosts) {
  const room = hosts.room;
  const q = <T extends HTMLElement>(sel: string, from: ParentNode = room) => from.querySelector<T>(sel);
  const eve = q('#hallstatt-evening');
  // By light (October 5, 2026): the afternoon's rows are above Meteora and the sun goes down under it, in #sunset.
  // The sky is one ground from the foot of the lake's water to the dusk's stage; Meteora's field lies over the
  // middle of it, and the time stands still under that.
  const sun = (q('#sunset') ?? eve) as HTMLElement;
  const feb = q('#hallstatt-february');
  const band = q('[data-night] [data-climb]');
  const night = q('[data-night]');
  if (!eve || !band || !night) return null;
  const duskEl = q('[data-climb-dusk]', band);
  const call = q('[data-eve-call]', eve);
  const callIn = call ? q('[data-eve-in]', call) : null;
  const railInner = q('.rail__inner');
  const wide = matchMedia('(min-width: 960px)');
  const Q = new URLSearchParams(location.search);
  /** (?climbsection tries the section kept in the window through the climb) */
  const keepSection = SECTION_IN_CLIMB || Q.has('climbsection');
  const pinnedMs = (() => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(Q.get('eve') ?? '');
    if (!m) return null;
    const d = new Date(FIRST_MS);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), Number(m[1]) - record.utc_offset_hours, Number(m[2]));
  })();

  // --- the sky's own elements, under the rail and the column ---------------------------------------------------------
  const sky = document.createElement('div');
  sky.className = 'hp-sky';
  sky.setAttribute('aria-hidden', 'true');
  const pane = document.createElement('div');
  pane.className = 'hp-sky__pane';
  const head = document.createElement('div');
  head.className = 'hp-sky__head';
  sky.append(pane, head);
  // under the room's other grounds (Meteora's field lies over its head)
  room.prepend(sky);
  // (over the top of the band where it is the lab's still: see read())
  const lip = document.createElement('div');
  lip.className = 'hp-night__lip';
  lip.setAttribute('aria-hidden', 'true');
  night.append(lip);

  let onClimbTop = (): void => undefined;
  const climb: ClimbHandle = mountClimb(band, { feedGovernor: false, titleHold: TITLE_HOLD_S, gentle: true, titleHeld: heldTitle, onTop: () => onClimbTop() });

  // --- the climb's end: the photograph from the top comes up on its own ---------------------------------------------------
  // Jack, October 29, 2026: the photograph should rise on its own when the film ends, rather than making the visitor scroll to it. When the climb reaches the top while the visitor is
  // watching it (its stage in the window, the climb's stretch, nothing touched or scrolled for INPUT_QUIET_MS), the top
  // is held for TOP_HOLD_MS and then the page glides, over GLIDE_MS, to the photograph he took there (the Milky Way
  // from the top station), as a chapter's glide does. Any wheel, touch, key or press stops it where it is; a visitor
  // who scrolls on before the top is left to scroll. Once a visit. ?climbend=scroll: as before, nothing comes up.
  const TOP_HOLD_MS = 1000;
  const GLIDE_MS = 1700;
  const INPUT_QUIET_MS = 1200;
  if (Q.get('climbend') !== 'scroll') {
    let inputAt = -1e9;
    let glideRaf = 0;
    let glided = false;
    let holdTimer = 0;
    const stopGlide = () => {
      inputAt = performance.now();
      window.clearTimeout(holdTimer);
      holdTimer = 0;
      if (glideRaf) cancelAnimationFrame(glideRaf);
      glideRaf = 0;
    };
    for (const t of ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const) addEventListener(t, stopGlide, { passive: true, capture: true });
    let lastY = window.scrollY;
    addEventListener('scroll', () => {
      // (a scroll the glide did not make is the visitor's; November 3: during the glide too, where it stops the glide.
      // A jump with no wheel, key or press (the film recorder's scrollTo, find-in-page) was ignored here and the next
      // step wrote the glide's own position back over it. The glide's steps set lastY, so they never count.)
      if (Math.abs(window.scrollY - lastY) > 1) {
        if (glideRaf) stopGlide();
        else inputAt = performance.now();
      }
      lastY = window.scrollY;
    }, { passive: true });
    const watching = () => climb.state().zone === 'climb' && performance.now() - inputAt > INPUT_QUIET_MS && !document.hidden;
    const photo = q<HTMLElement>('[data-photo="hallstatt-apr-20250427-001"]');
    onClimbTop = () => {
      if (glided || !photo || holdTimer || !watching()) return;
      holdTimer = window.setTimeout(() => {
        holdTimer = 0;
        if (glided || !watching()) return;
        glided = true;
        const y0 = window.scrollY;
        // (where the photograph sits on the page, without the 28 px it waits below its place until it arrives,
        // Room.astro [data-arrive='pending']; read each frame, so it lands where the photograph ends up)
        const arrive = photo.closest<HTMLElement>('[data-arrive]');
        const top = () => {
          const ty = arrive ? new DOMMatrixReadOnly(getComputedStyle(arrive).transform).m42 : 0;
          return Math.round(photo.getBoundingClientRect().top + window.scrollY - ty);
        };
        if (top() <= y0 + 2) return;
        const t0 = performance.now();
        const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
        const step = (now: number) => {
          const t = Math.min(1, (now - t0) / GLIDE_MS);
          // (instant: the rooms' html { scroll-behavior: smooth } would make each step an animation of its own)
          window.scrollTo({ top: y0 + (top() - y0) * ease(t), behavior: 'instant' as ScrollBehavior });
          lastY = window.scrollY;
          glideRaf = t < 1 ? requestAnimationFrame(step) : 0;
        };
        glideRaf = requestAnimationFrame(step);
      }, TOP_HOLD_MS);
    };
  }

  // --- the climb's title, flung on past its stretch: held over what follows --------------------------------------------
  // (the lab module marks the band while it is owed its time; its own place is on the stage, which is under the
  // photograph by then, so the title itself is moved out onto a card at the top of the column, and back)
  const climbTitle = q('[data-climb-title]', band);
  const stageEl = q('[data-climb-stage]', band);
  const climbSec = q('#climb');
  if (climbTitle && stageEl && climbSec) {
    const box = document.createElement('div');
    box.className = 'hp-night__held';
    box.hidden = true;
    climbSec.append(box);
    let on = false;
    let backT = 0;
    const back = () => {
      if (on) return;
      stageEl.insertBefore(climbTitle, q('[data-climb-read]', stageEl));
      box.hidden = true;
    };
    const sync = () => {
      const want = band.dataset.climbHeld === '1';
      if (want === on) return;
      on = want;
      window.clearTimeout(backT);
      if (want) {
        box.hidden = false;
        box.append(climbTitle);
        // (shown on the next frame, so it comes in and is not simply there)
        requestAnimationFrame(() => on && box.setAttribute('data-on', ''));
      } else {
        box.removeAttribute('data-on');
        // back in the scene at once if the scene is what the visitor has gone back to; else when it has faded
        if (band.dataset.climbRest !== '1') back();
        else backT = window.setTimeout(back, 700);
      }
    };
    new MutationObserver(sync).observe(band, { attributes: true, attributeFilter: ['data-climb-held'] });
  }

  // --- writes, each only when its value changes --------------------------------------------------------------------------
  const last = new Map<string, string>();
  const put = (el: HTMLElement, key: string, name: string, value: string) => {
    if (last.get(key) === value) return;
    last.set(key, value);
    if (name.startsWith('--')) {
      if (value) el.style.setProperty(name, value);
      else el.style.removeProperty(name);
    } else (el.style as unknown as Record<string, string>)[name] = value;
  };
  const flag = (el: HTMLElement, name: string, on: boolean) => {
    if (el.hasAttribute(name) !== on) el.toggleAttribute(name, on);
  };
  const num = (x: number) => (x >= 0.999 ? '' : x <= 0.001 ? '0' : x.toFixed(3));

  // --- the places, read after each change of layout ---------------------------------------------------------------------
  let dirty = true;
  let vh = 1;
  let vw = 1;
  let paneH = 1;
  let railW = 0;
  let top = 0; // page y where the afternoon's time begins (under February's foot)
  let skyTop = 0; // page y of the sky's top: a window above #sunset; without the lake's water, `top`
  let inkTop = 0; // where the rail's lines become this part's, without the lake's water under the afternoon
  /** the lake's water, where it runs on under the afternoon (lab/_high-places-dawn.ts; _lake.ts mounts it first) */
  const lake = () => (window as unknown as { __dawn?: { railFoot?: () => number } }).__dawn ?? null;
  let onWater = false;
  /** the afternoon's light, for that water (lab/_high-places-dawn.ts, AfternoonLight): the same object until it changes */
  let aftLight: { skyHigh: number[]; skyLow: number[]; geoHigh: number; geoLow: number; knots: [number, number, number][]; aura: number[][]; core: number[][]; rail: number } | null = null;
  let aftKey = '';
  let bandTop = 0; // and of the stage's
  let sunTopY = 0; // #sunset's top
  let calm = [0, 1]; // the wind drops out of the water between these (page y: down the alpenglow photograph)
  /** the evening's light, for the lake's water (lab/_high-places-dawn.ts, EveningLight): the same object until it changes */
  let eveLight: { from: number; to: number; nx: number; ny: number; span: number; sky: Float32Array; rows: Float32Array; ground: [number, string][] } | null = null;
  let eveDirty = true;
  let eveGeo = NaN;
  let ownH = 1; // the band's own stretch
  let duskH = 0;
  let stillBand = false; // the band is the lab's still: one screen, no dusk
  let stuck = false; // the rail holds in the window (a wide page)
  /** the time keys: the window's middle line at this page y shows the sky of this instant */
  let keys: [number, number][] = [];
  let lastRowY = 0;
  let enterY = 0; // the middle line when the stage's top meets the foot of the window
  /** the continuation of the dusk scene's picture above its frame: altitudes, NY rows of NX, top row first */
  const NX = 9;
  const NY = 9;
  let cont: number[][] | null = null;
  let contKey = '';
  /** the window the rows made from the camera's constants (before the record is in) were made for */
  let contDrawn = '';
  /** the rail's blocks, where they stand in the window while the rail holds */
  interface Block {
    el: HTMLElement;
    /** the rail's (they stand in the window): the room's title, a line, one of the two beside the section; or a
     *  photograph's caption in the page (a narrow page shows them), which moves with it */
    kind: 'title' | 'line' | 'beside' | 'caption';
    /** where it stands in the window (the rail's), or on the page (a caption's) */
    y0: number;
    y1: number;
    x0: number;
    x1: number;
    ink: string;
    muted: string;
    o: string;
  }
  let blocks: Block[] = [];
  /** the afternoon's title: its top, and its heading's top and foot (page y) */
  let callTop = 0;
  let callHead = [0, 0];

  const readCont = () => {
    const key = `${vw}x${vh}`;
    if (cont && contKey === key) return;
    // (Until the record is in, this is asked every frame the sky is near the window, so that the record's rows are
    // taken the frame they come. The rows made from the constants meanwhile stand for the window they were made
    // for: made again every frame, they had the evening's tables made again every frame too, and handed to the lake
    // again, from the afternoon's top to two and a half screens above the dusk. Measured October 8, 2026: 2 to 3
    // ms of a frame, which a 120 Hz screen does not have.)
    if (cont && contDrawn === key && !climb.edgeAltitude(2)) return;
    contDrawn = key;
    const rows: number[][] = [];
    for (let j = 0; j < NY; j++) {
      const above = 1 - j / (NY - 1);
      let row = climb.edgeAltitude(NX, above);
      if (!row) {
        // before the record is in: the same camera, from its constants (a wide window; the record's is exact)
        const p = (CLIMB.pitch0 * Math.PI) / 180;
        const tx = Math.tan((CLIMB.hfov0 * Math.PI) / 360);
        const ty = ((tx * vh) / vw) * (1 + 2 * above);
        row = [];
        for (let i = 0; i < NX; i++) {
          const nx = -1 + (2 * i) / (NX - 1);
          row.push((Math.atan2(Math.sin(p) + ty * Math.cos(p), Math.hypot(Math.cos(p) - ty * Math.sin(p), nx * tx)) * 180) / Math.PI);
        }
      } else if (j === NY - 1) contKey = key;
      rows.push(row);
    }
    cont = rows;
    eveDirty = true;
  };

  const paleField = (): RGB => {
    // (the haze says its field's colour at its foot on the room)
    const said = /(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(room.style.getPropertyValue('--haze-foot'));
    if (said) return [Number(said[1]), Number(said[2]), Number(said[3])];
    const f = q('[data-haze-field]');
    if (f) {
      const fr = f.getBoundingClientRect();
      const er = sun.getBoundingClientRect();
      // only if the field does end where this part begins
      if (Math.abs(fr.bottom - er.top) < 6) {
        const grads = [...f.querySelectorAll<HTMLElement>('div')].filter((d) => d.style.background.includes('gradient'));
        const m = [...(grads[grads.length - 1]?.style.background ?? '').matchAll(/rgba?\((\d+),\s*(\d+),\s*(\d+)/g)];
        const c = m[m.length - 1];
        if (c) return [Number(c[1]), Number(c[2]), Number(c[3])];
      }
    }
    return PALE_FIELD;
  };

  const read = () => {
    dirty = false;
    const y = window.scrollY;
    vh = window.innerHeight;
    vw = room.clientWidth;
    const rr = room.getBoundingClientRect();
    const er = eve.getBoundingClientRect();
    const br = band.getBoundingClientRect();
    // (from under the water's last, whole stretch, if the lake is there)
    top = feb ? Math.min(er.top, feb.getBoundingClientRect().bottom - SKY_UNDER) + y : er.top + y;
    const sunTop = sun.getBoundingClientRect().top + y;
    sunTopY = sunTop;
    eveDirty = true;
    inkTop = feb ? top + SKY_UNDER + 0.2 * HEAD_TOP : top;
    onWater = sun !== eve && typeof lake()?.railFoot === 'function';
    // (a window above #sunset, under Meteora's field: the pane is holding in the window when the field goes out)
    skyTop = onWater ? sunTop - vh : top;
    bandTop = br.top + y;
    ownH = br.height - climb.state().rest;
    duskH = duskEl ? duskEl.getBoundingClientRect().height : 0;
    stillBand = duskH < 1;
    flag(night, 'data-still-band', stillBand);
    stuck = wide.matches;
    railW = stuck && railInner ? railInner.getBoundingClientRect().width : 0;
    put(night, 'vw', '--hp-night-vw', `${vw}px`);
    // the band runs on to the foot of the room, the stage held through it
    // (to the px above its foot: a px short would leave a line of the page's own colour under the night)
    climb.setRest(Math.max(0, Math.ceil(rr.bottom + y - (bandTop + ownH))));
    // the sky: from its top to the stage's
    put(sky, 'top', 'top', `${Math.round(skyTop - rr.top - y) - 1}px`);
    put(sky, 'height', 'height', `${Math.round(bandTop - skyTop) + 1}px`);
    // (on the lake's water the pane is not painted)
    put(pane, 'pane-d', 'display', onWater ? 'none' : '');
    paneH = pane.offsetHeight || vh;
    const pale = paleField();
    const stops = [0, 0.1, 0.24, 0.4, 0.55, 0.7, 0.85, 1].map((s) => `${css(pale, 1 - smooth((s - 0.08) / 0.92))} ${(s * 100).toFixed(0)}%`);
    put(head, 'head-bg', 'background', `linear-gradient(to bottom, ${stops.join(', ')})`);
    put(head, 'head-top', 'top', `${Math.round(sunTop - skyTop)}px`);
    // the rows and their times
    const rows: [number, number][] = [];
    let heldMs = FIRST_MS; // the last of the afternoon's rows: the time stands there while Meteora passes
    for (const el of sun === eve ? [...eve.children] : [...eve.children, ...sun.children]) {
      const ids = [...(el.matches('[data-photo]') ? [el] : el.querySelectorAll('[data-photo]'))].map((p) => (p as HTMLElement).dataset.photo ?? '');
      const times = ids.map((id) => TIME.get(id)).filter((t): t is number => t !== undefined);
      if (el.closest('[data-eve-call]') || !ids.length) continue;
      const r = el.getBoundingClientRect();
      // (#sunset's warm frames are February's: on this sky they are given the low gold sun of the evening, drawn)
      if (!times.length && sun !== eve && r.top + y >= sunTop) times.push(msAtGeo(WARM_GEO));
      if (!times.length) continue;
      const ms = times.reduce((a, b) => a + b, 0) / times.length;
      if (r.top + y < sunTop) heldMs = Math.max(heldMs, ms);
      rows.push([r.top + y + r.height / 2, ms]);
    }
    // (on the lake's water the time is a place on the page: it begins to run on under Meteora's pale ground, so the
    // turn from the afternoon's blue to the evening's gold is a long one and is over where the haze clears)
    if (sun !== eve) rows.push([onWater ? sunTop - EVE_TURN * vh : sunTop + 0.2 * vh, heldMs]);
    // the last light holds while the alpenglow photograph is in the window: the sun is on the horizon as its foot
    // reaches the window's middle, and only then does the page look up into the dusk
    const lastEl = sun !== eve ? [...sun.querySelectorAll<HTMLElement>('[data-photo]')].pop() : null;
    // (a third of a screen past its foot: the photograph has all but left before the pink starts to go)
    const lastFoot = lastEl ? lastEl.getBoundingClientRect().bottom + y + 0.35 * vh : 0;
    if (lastFoot) rows.push([lastFoot, msAtGeo(PINK_GEO)]);
    if (lastEl) {
      const lr = lastEl.getBoundingClientRect();
      calm = [lr.top + y + 0.2 * lr.height, lr.bottom + y];
    } else calm = [bandTop - 2 * vh, bandTop - vh];
    rows.sort((a, b) => a[0] - b[0]);
    // (a later row is never earlier than the one above it)
    for (let i = 1; i < rows.length; i++) rows[i][1] = Math.max(rows[i][1], rows[i - 1][1]);
    enterY = bandTop - vh / 2;
    lastRowY = rows.length ? rows[rows.length - 1][0] : top;
    if (lastFoot) lastRowY = Math.max(lastRowY, lastFoot);
    keys = [[top + vh / 2, FIRST_MS], ...rows.filter((r) => r[0] > top + vh / 2 && r[0] < enterY), [enterY, msAtGeo(DUSK.startGeo)]];
    for (let i = 1; i < keys.length; i++) keys[i][1] = Math.max(keys[i][1], keys[i - 1][1]);
    if (keys.length > 1 && lastRowY >= enterY) lastRowY = keys[keys.length - 2][0];
    // The afternoon's light, for the lake's water: the sky at its two measured hours, and at four places down the
    // page (the afternoon's own time keys: the row standing there) the sun's apparent height and the column its
    // light stands in (the rail's, drifting right with its bearing, as the pane's sun did).
    {
      const ak = keys.filter((k, i) => (sun !== eve ? k[0] < sunTop : i < keys.length - 1));
      const n = ak.length;
      const pick = n <= 4 ? [...ak] : [ak[0], ak[Math.round((n - 1) / 3)], ak[Math.round((2 * (n - 1)) / 3)], ak[n - 1]];
      while (pick.length && pick.length < 4) pick.push([pick[pick.length - 1][0] + 1, pick[pick.length - 1][1]]);
      const knots = pick.map(([py, ms]): [number, number, number] => {
        const s = sunAt(ms);
        const u = clamp01((s.az - AZ0) / (AZ1 - AZ0));
        return [Math.round(py), Math.round(s.app * 100) / 100, Math.round(stuck && railW > 0 ? railW * (0.3 + 0.5 * u) : vw * (0.2 + 0.36 * u))];
      });
      const key = JSON.stringify([knots, stuck ? railW : 0]);
      if (key !== aftKey) {
        aftKey = key;
        // (the sky toward the sun as the water gives it back: the pale measured in DSC_7251, with a part of the
        // warmth the pane's aureole was drawn with as the sun lowers; whole, that warmth greys the water's blue)
        const aura = AURA_AT.map((a) => mix(TOWARD_SUN, along(AURA, a), AURA_WARM));
        aftLight = knots.length === 4 ? { skyHigh: SKY_B.sky, skyLow: SKY_C.sky, geoHigh: SKY_B.geo, geoLow: SKY_C.geo, knots, aura, core: CORE_AT.map((a) => along(CORE, a)), rail: stuck ? railW : 0 } : null;
      }
    }
    readCont();
    // (the still's top edge: the sky's last colour laid a little way down over it, so no line is seen)
    if (stillBand) {
      const c = skyAtAltitude(eveningSky(NIGHT_GEO), cont ? cont[NY - 1][(NX - 1) >> 1] : 40);
      put(lip, 'lip-bg', 'background', `linear-gradient(to bottom, ${css(c)} 0, ${css(c, 0.86)} 22%, ${css(c, 0.55)} 50%, ${css(c, 0.2)} 78%, ${css(c, 0)} 100%)`);
    }
    // the rail's blocks
    const was = new Map(blocks.map((b) => [b.el, b]));
    blocks = [];
    if (stuck && railInner) {
      const add = (el: HTMLElement | null, kind: Block['kind']) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        if (r.height < 1) return;
        const old = was.get(el);
        blocks.push({ el, kind, y0: r.top, y1: r.bottom, x0: r.left - rr.left, x1: r.right - rr.left, ink: old?.ink ?? '', muted: old?.muted ?? '', o: old?.o ?? '' });
      };
      // (read where they stand while the rail holds: the rail's own box is at the window's top then)
      const shift = railInner.getBoundingClientRect().top;
      add(q('.rail__out', railInner), 'line');
      add(q('.rail__title', railInner), 'title');
      add(q('.hp-rail__places', railInner), 'line');
      const lis = [...railInner.querySelectorAll<HTMLElement>('.hp-rail__parts li')];
      // (the section stands between the last of the parts' lines and the caption)
      for (const li of lis) add(li, li === lis[lis.length - 1] ? 'beside' : 'line');
      add(q('.rail__now', railInner), 'beside');
      for (const b of blocks) {
        b.y0 -= shift;
        b.y1 -= shift;
      }
    }
    // (a narrow page shows each photograph's caption under it: the last ones stand where the sky goes dark)
    // (and on the lake's water the sunset's own label, at any width)
    if (!stuck || onWater) {
      // (the afternoon's own are the water's, where it runs on under them)
      for (const el of [...(onWater || stuck ? [] : eve.querySelectorAll<HTMLElement>('.photo__caption')), ...(sun === eve ? [] : sun.querySelectorAll<HTMLElement>(!onWater ? '.photo__caption' : stuck ? '.visit__label' : '.visit__label, .photo__caption'))]) {
        const r = el.getBoundingClientRect();
        if (r.height < 4 || r.width < 4) continue;
        const old = was.get(el);
        blocks.push({ el, kind: 'caption', y0: r.top + y, y1: r.bottom + y, x0: r.left - rr.left, x1: r.right - rr.left, ink: old?.ink ?? '', muted: old?.muted ?? '', o: old?.o ?? '' });
      }
    }
    for (const [el, b] of was) if (!blocks.some((x) => x.el === el)) release(b);
    if (call && callIn && !callIn.hasAttribute('data-held')) {
      call.style.minHeight = '';
      const c = callIn.getBoundingClientRect();
      const hd = (callIn.querySelector('h2') ?? callIn).getBoundingClientRect();
      callTop = c.top + y;
      callHead = [hd.top + y, hd.bottom + y];
      call.style.minHeight = `${call.offsetHeight}px`;
    }
  };

  // --- the sky's picture -----------------------------------------------------------------------------------------------------
  interface Sky {
    geo: number;
    app: number;
    az: number;
    /** 0 the afternoon's window (58 degrees to the horizon), 1 the sky above the dusk scene's frame */
    k: number;
    sky: number[];
  }
  let now: Sky = { geo: 40, app: 40, az: AZ0, k: 0, sky: SKY_B.sky };
  /** the pane's top in the window at a scroll (it holds at 0 while the section passes) */
  const paneTop = (y: number) => (y < skyTop ? skyTop - y : y > bandTop - paneH ? bandTop - paneH - y : 0);
  const skyAtScroll = (y: number): Sky => {
    if (pinnedMs !== null) {
      const s = sunAt(pinnedMs);
      return { ...s, k: 0, sky: skyFor(s.geo) };
    }
    if (y >= bandTop - vh) {
      // the stage is in the window: the sky is the scene's own, at the scene's own instant (the still's: the night)
      const geo = stillBand ? NIGHT_GEO : (climb.evening()?.geo ?? DUSK.startGeo);
      return { geo, app: geo, az: AZ1, k: 1, sky: skyFor(geo) };
    }
    const c = y + vh / 2;
    let ms = keys[0][1];
    for (let i = 0; i + 1 < keys.length; i++) {
      if (c <= keys[i][0]) break;
      ms = lerp(keys[i][1], keys[i + 1][1], clamp01((c - keys[i][0]) / Math.max(1, keys[i + 1][0] - keys[i][0])));
    }
    const s = sunAt(ms);
    const after = clamp01((c - lastRowY) / Math.max(1, enterY - lastRowY));
    // (above the still there is no dusk to take the light down: the sky does it here, from the last frame's to the night's)
    if (stillBand && after > 0) s.geo = lerp(GEO_L, NIGHT_GEO, after);
    return { ...s, k: smooth(after), sky: skyFor(s.geo) };
  };
  /** The altitude at a place in the pane (x, y as shares of it). */
  const altAt = (s: Sky, x: number, y: number): number => {
    const a0 = A_TOP * (1 - y);
    if (s.k <= 0 || !cont) return a0;
    const fx = clamp01(x) * (NX - 1);
    const fy = clamp01(y) * (NY - 1);
    const i = Math.min(NX - 2, Math.floor(fx));
    const j = Math.min(NY - 2, Math.floor(fy));
    const a1 = lerp(lerp(cont[j][i], cont[j][i + 1], fx - i), lerp(cont[j + 1][i], cont[j + 1][i + 1], fx - i), fy - j);
    return lerp(a0, a1, s.k);
  };
  /** The sky's own colour there (without the sun's light: the least it can be). */
  const colourAt = (s: Sky, x: number, y: number): number[] => skyAtAltitude(s.sky, altAt(s, x, y));

  // --- the evening on the lake's water ------------------------------------------------------------------------------------
  const PINK = mix(LAST_LIGHT, [236, 170, 168], 0.3);
  /** the column the sun stands in, by its bearing: in the rail's on a wide page, drifting right */
  const sunX = (az: number) => {
    const u = clamp01((az - AZ0) / (AZ1 - AZ0));
    return stuck && railW > 0 ? railW * (0.3 + 0.5 * u) : vw * (0.2 + 0.36 * u);
  };
  /** the sky's instant at a place on the page: the one the pane showed with that place at the window's middle */
  const skyAtPage = (py: number): Sky => {
    const p0 = calm[1];
    if (pinnedMs !== null || py <= p0) return skyAtScroll(py - vh / 2);
    // Under the alpenglow photograph's foot the turn to blue hour is a stretch of water, not a stretch of scroll: the
    // sun goes evenly from where it stood at the foot to the dusk scene's own first instant, and the water looks up
    // into the scene's sky, all the way down to just above the stage (a screen or so: a short turn would be a band).
    const t = clamp01((py - p0) / Math.max(1, bandTop - EVE_SCENE * vh - p0));
    const end = stillBand ? NIGHT_GEO : (climb.evening()?.geo ?? DUSK.startGeo);
    const a = skyAtScroll(p0 - vh / 2);
    const geo = lerp(a.geo, end, t);
    return { geo, app: lerp(a.app, end, t), az: lerp(a.az, AZ1, t), k: smooth(t), sky: skyFor(geo) };
  };
  /** What the water gives back at a place on the page (x in the window, CSS px), by how the facet there leans: -1
   *  away from the eye (the sky lower down), 0 flat, 1 toward the eye (the sky higher up). */
  const waterAt = (x: number, py: number, lean: number, s: Sky = skyAtPage(py)): number[] => {
    const low = smooth((14 - s.app) / 12);
    const day = 1 - s.k;
    const e0 = Math.max(0, lerp(EVE_FLAT, EVE_LOW, low) + lean * EVE_SPAN * day);
    // (looking up into the dusk: the altitudes above the stage's own top edge, a window of them)
    const e = s.k > 0 ? lerp(e0, altAt({ ...s, k: 1 }, stillBand ? 0.5 : x / vw, 1 - (bandTop - py) / vh), s.k) : e0;
    let c: number[] = skyAtAltitude(s.sky, e);
    const dx = (x - sunX(s.az)) / Math.max(120, EVE_REACH_PX * (stuck && railW > 0 ? railW : 0.3 * vw));
    const g = (lerp(EVE_GLOW[0], EVE_GLOW[1], low) * smooth((s.app + 4.2) / 4.2) * day * (1 - 0.8 * lean)) / (1 + dx * dx);
    c = mix(c, along(AURA, s.app), Math.min(1, g));
    const p = (EVE_PINK * smooth((15 - s.app) / 11) * (1 - smooth((-0.4 - s.app) / 3.2)) * day * Math.max(0, 1 - 1.5 * lean)) / (1 + 0.2 * dx * dx);
    return mix(c, PINK, Math.min(1, p));
  };
  const buildEvening = () => {
    eveDirty = false;
    if (!onWater) return (eveLight = null);
    const from = Math.round(sunTopY - EVE_ABOVE * vh);
    const to = bandTop;
    const sky = new Float32Array(EVE_NX * EVE_NY * 3 * 4);
    const rows = new Float32Array(EVE_NY * 8);
    const ground: [number, string][] = [];
    const xr = stuck && railW > 0 ? railW / 2 : vw * 0.3;
    for (let j = 0; j < EVE_NY; j++) {
      const py = from + ((to - from) * j) / (EVE_NY - 1);
      const s = skyAtPage(py);
      for (let z = 0; z < 3; z++) {
        for (let i = 0; i < EVE_NX; i++) {
          const c = waterAt((vw * i) / (EVE_NX - 1), py, z - 1, s);
          const o = ((z * EVE_NY + j) * EVE_NX + i) * 4;
          sky[o] = lin(c[0]);
          sky[o + 1] = lin(c[1]);
          sky[o + 2] = lin(c[2]);
          sky[o + 3] = 1;
        }
      }
      const low = smooth((14 - s.app) / 12);
      const core = along(CORE, s.app);
      const ca = smooth((s.app + 1.1) / 1.3) * (1 - s.k);
      const L = lum(waterAt(xr, py, 0, s));
      rows.set([lin(core[0]) * ca, lin(core[1]) * ca, lin(core[2]) * ca, lerp(EVE_NEED[0], EVE_NEED[1], low), sunX(s.az), 1 - smooth((py - calm[0]) / Math.max(1, calm[1] - calm[0])), smooth((L - INK_KNEE[0]) / (INK_KNEE[1] - INK_KNEE[0])), lerp(EVE_ROAD[0], EVE_ROAD[1], low)], j * 8);
      if (j % 9 === 0 || j === EVE_NY - 1) ground.push([Math.round(py), css(waterAt(vw * 0.6, py, 0, s))]);
    }
    eveLight = { from, to, nx: EVE_NX, ny: EVE_NY, span: EVE_SPAN, sky, rows, ground };
    return eveLight;
  };

  const paint = (s: Sky) => {
    const layers: string[] = [];
    const W = vw;
    const H = paneH;
    const aTop = altAt(s, 0.5, 0);
    const aBot = altAt(s, 0.5, 1);
    const yOf = (alt: number) => (H * (aTop - alt)) / Math.max(1e-3, aTop - aBot);
    // the sun: in the rail's column on a wide page, drifting right with its bearing
    const u = clamp01((s.az - AZ0) / (AZ1 - AZ0));
    const xs = stuck && railW > 0 ? railW * (0.3 + 0.5 * u) : W * (0.2 + 0.36 * u);
    const ys = yOf(s.app);
    const low = smooth((14 - s.app) / 12);
    const coreA = smooth((s.app + 1.1) / 1.3) * (1 - 0.12 * low);
    const auraA = 0.86 * smooth((s.app + 4.2) / 4.2);
    const bandA = 0.62 * smooth((15 - s.app) / 11) * (1 - smooth((-0.4 - s.app) / 3.2));
    if (coreA > 0.004 && ys < H + 160) {
      // the disc, a clean edge; its glare; (drawn larger than half a degree, as a sun in a picture is)
      const c = along(CORE, s.app);
      const rd = Math.max(8, Math.min(13, H * 0.0088));
      const at = `${xs.toFixed(1)}px ${ys.toFixed(1)}px`;
      layers.push(`radial-gradient(circle at ${at}, ${css(c, coreA)} 0, ${css(c, coreA)} ${(rd - 0.8).toFixed(1)}px, ${css(c, 0)} ${(rd + 0.8).toFixed(1)}px)`);
      const R = Math.max(70, H * 0.085);
      layers.push(`radial-gradient(circle ${R.toFixed(0)}px at ${at}, ${css(c, coreA * 0.86)} 0, ${css(c, coreA * 0.62)} 14%, ${css(c, coreA * 0.34)} 34%, ${css(c, coreA * 0.13)} 62%, ${css(c, 0)} 100%)`);
    }
    if (auraA > 0.004) {
      const c = along(AURA, s.app);
      const rx = H * lerp(0.58, 1.0, low);
      const ry = H * lerp(0.58, 0.42, low);
      layers.push(
        `radial-gradient(ellipse ${rx.toFixed(0)}px ${ry.toFixed(0)}px at ${xs.toFixed(1)}px ${ys.toFixed(1)}px, ${css(c, auraA)} 0, ${css(c, auraA * 0.8)} 8%, ${css(c, auraA * 0.55)} 20%, ${css(c, auraA * 0.3)} 38%, ${css(c, auraA * 0.12)} 62%, ${css(c, 0)} 100%)`,
      );
    }
    if (bandA > 0.004) {
      const c = mix(LAST_LIGHT, [236, 170, 168], 0.3);
      const yb = yOf(0);
      layers.push(
        `radial-gradient(ellipse ${(W * 1.25).toFixed(0)}px ${(H * 0.3).toFixed(0)}px at ${xs.toFixed(1)}px ${yb.toFixed(1)}px, ${css(c, bandA)} 0, ${css(c, bandA * 0.72)} 22%, ${css(c, bandA * 0.38)} 48%, ${css(c, bandA * 0.12)} 76%, ${css(c, 0)} 100%)`,
      );
    }
    // the sky down the middle of the pane, clear over its last third so the row along its foot shows through
    const col: string[] = [];
    const ys2 = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.7, 0.775, 0.85, 0.925, 1];
    for (const yy of ys2) col.push(`${css(colourAt(s, 0.5, yy), 1 - smooth((yy - 0.625) / 0.375))} ${(yy * 100).toFixed(1)}%`);
    layers.push(`linear-gradient(to bottom, ${col.join(', ')})`);
    // the row along its foot: the horizon in the afternoon; at the end the dusk scene's own top row
    const row: string[] = [];
    for (let i = 0; i < NX; i++) row.push(`${css(colourAt(s, stillBand ? 0.5 : i / (NX - 1), 1))} ${((i / (NX - 1)) * 100).toFixed(1)}%`);
    layers.push(`linear-gradient(to right, ${row.join(', ')})`);
    put(pane, 'pane-bg', 'backgroundImage', layers.join(', '));
  };

  // --- the rail ------------------------------------------------------------------------------------------------------------------
  const release = (b: Block) => {
    if (b.ink) {
      b.ink = '';
      b.muted = '';
      delete b.el.dataset.eveInk;
      b.el.style.removeProperty('--ink');
      b.el.style.removeProperty('--ink-muted');
    }
    if (b.o) {
      b.o = '';
      b.el.style.removeProperty('--eve-o');
    }
  };
  const give = (b: Block, ink: string, muted: string, kind: 'dark' | 'pale', o: number) => {
    // (the water and the haze give these same lines their inks above and take them away as they leave: what is on
    // the element is what counts, not what was last written here)
    if (ink !== b.ink || muted !== b.muted || b.el.style.getPropertyValue('--ink') !== ink) {
      b.ink = ink;
      b.muted = muted;
      b.el.dataset.eveInk = kind;
      b.el.style.setProperty('--ink', ink);
      b.el.style.setProperty('--ink-muted', muted);
    }
    const v = num(o);
    if (v !== b.o) {
      b.o = v;
      if (v) b.el.style.setProperty('--eve-o', v);
      else b.el.style.removeProperty('--eve-o');
    }
  };
  const rail = (y: number, s: Sky) => {
    if (!blocks.length) return;
    const pt = paneTop(y);
    const stageTop = bandTop - y; // the stage's top in the window (it holds at 0)
    // (the lines come back once the backdrop has begun to quieten)
    const settle = smooth((climb.state().settle - 0.25) / 0.75);
    const sc = y - bandTop; // the scroll into the band
    // (the section and the lines beside it through the climb, if kept: in once the climb has the window, out before its foot)
    const inClimb = keepSection ? smooth((sc - duskH) / (SECTION_IN * vh)) * (1 - smooth((sc - (ownH - vh - SECTION_IN * vh)) / (SECTION_IN * vh))) : 0;
    const from = onWater ? (lake()?.railFoot?.() ?? inkTop) : inkTop;
    for (const b of blocks) {
      // (a caption moves with the page: where it stands in the window now)
      const paged = b.kind === 'caption';
      const y0 = paged ? b.y0 - y : b.y0;
      const y1 = paged ? b.y1 - y : b.y1;
      if (paged && (y1 < -40 || y0 > vh + 40)) continue;
      // not over this part yet: the page's, or the water's (which hands them over where the haze has taken them)
      if (!paged && y + y1 <= from) {
        release(b);
        continue;
      }
      const mid = (y0 + y1) / 2;
      if (!paged && mid >= stageTop) {
        // over the stage: the scene, then the backdrop
        if (b.kind === 'title') give(b, WHITE, WHITE, 'pale', 1);
        else give(b, PALE, PALE_MUTED, 'pale', b.kind === 'beside' ? Math.max(inClimb, settle) : settle);
        continue;
      }
      // over the sky: the least and the most it is painted under the block
      let lo = 1;
      let hi = 0;
      for (const yy of [y0, y1]) {
        // (on the water: the place on the page under the block, the palest and the deepest a facet there gives back)
        const sp = onWater ? skyAtPage(y + yy) : null;
        for (const xx of [b.x0, (b.x0 + b.x1) / 2, b.x1]) {
          for (const L of sp ? [lum(waterAt(xx, y + yy, -1, sp)), lum(waterAt(xx, y + yy, 1, sp))] : [lum(colourAt(s, xx / vw, (yy - pt) / paneH))]) {
            lo = Math.min(lo, L);
            hi = Math.max(hi, L);
          }
        }
      }
      // (the sun's light only lifts the afternoon's sky; by the time white type comes it has gone, and its pink
      // stands lower than any block)
      const dark = (lo + hi) / 2 >= 0.195;
      if (dark) {
        const o = smooth((lo - DARK_OUT[0]) / (DARK_OUT[1] - DARK_OUT[0]));
        // the muted ink: the lightest that holds 4.6:1 on the least of the ground, never lighter than MUTED
        const want = Math.min(lum(MUTED), Math.max(lum(DARK), (lo + 0.05) / 4.65 - 0.05));
        const f = Math.min(1, (want / lum(MUTED)) ** (1 / 2.3));
        const muted = f >= 0.985 ? MUTED : MUTED.map((v) => Math.round(v * f));
        give(b, css(DARK), css(muted), 'dark', o);
      } else if (b.kind === 'title') give(b, WHITE, WHITE, 'pale', smooth((WHITE_IN[0] - hi) / (WHITE_IN[0] - WHITE_IN[1])));
      // (a caption comes back too, in white, its muted words where a pale grey holds: darker ground still)
      else if (paged) give(b, WHITE, CAPTION_MUTED, 'pale', smooth((0.15 - hi) / 0.05));
      else give(b, PALE, PALE_MUTED, 'pale', 0);
    }
  };

  // --- the section's dot on the track --------------------------------------------------------------------------------------
  let hook: ClimbHook | null = null;
  let hookTried = 0;
  let fed: number | null = null;
  let sent: number | null = null;
  const feed = (ft: number | null) => {
    const v = ft === null ? null : Math.round(ft / 10) * 10;
    // (also said on the room, for a rail that would rather listen: detail is the height in feet, or null)
    if (v !== sent) {
      sent = v;
      room.dispatchEvent(new CustomEvent('hp:climb', { detail: v }));
    }
    if (v === fed) return;
    if (!hook && performance.now() - hookTried > 1500) {
      hookTried = performance.now();
      hook = findHook();
    }
    if (!hook) return;
    try {
      hook.setClimb(v);
      fed = v;
    } catch {
      hook = null;
    }
  };

  // --- the afternoon's title: its hold -------------------------------------------------------------------------------------
  let callArmed = true;
  let callUntil = -1;
  let raf = 0;
  const tick = () => {
    raf = 0;
    apply(window.scrollY, performance.now());
  };
  // (the room's one card, _held.ts: told to let go, its hold is over now and it goes by its own fade)
  const callHeld = heldTitle(() => {
    callUntil = Math.min(callUntil, performance.now());
    if (!raf) raf = requestAnimationFrame(tick);
  });

  let climbing = false;
  const apply = (y: number, t: number) => {
    if (dirty) read();
    // the sky, while any of it is in the window (its time runs from the afternoon's top: the rail's inks follow it
    // through Meteora, where the pane is still under the pale field)
    if (y + vh > top - 4 && y < bandTop + 4) {
      if (!cont || !contKey) readCont();
      now = skyAtScroll(y);
      if (onWater) {
        // the evening's tables, made again when the layout or the dusk scene's own instant changes; the head only
        // where the haze does not clear itself
        const g = Math.round((stillBand ? NIGHT_GEO : (climb.evening()?.geo ?? DUSK.startGeo)) * 40);
        if (g !== eveGeo) {
          eveGeo = g;
          eveDirty = true;
        }
        if (eveDirty) buildEvening();
        put(head, 'head-d', 'display', room.hasAttribute('data-haze-clears') ? 'none' : '');
      } else if (y + vh > skyTop - 4) paint(now);
    }
    rail(y, now);
    // the climb's height, to the rail's section
    const sc = y - bandTop;
    climbing = !stillBand && sc >= duskH - 2 && sc < ownH - vh + 2;
    // (past the page's foot, where a trackpad lets the page be pulled up, the window shows the root's colour: the
    // night's own while the night is what stands there, not the room's ambient)
    flag(document.documentElement, 'data-hp-night', sc >= ownH - vh);
    feed(climbing ? climb.heightFt() : null);

    let callTimed = false;
    if (call && callIn && stuck) {
      if (y + vh < callTop) callArmed = true;
      else if (callArmed && y + vh >= callHead[1] && y <= callHead[0] - HELD_TOP) {
        callArmed = false;
        callUntil = t + HOLD_MS;
      }
      callTimed = y > callTop - HELD_TOP && t < callUntil + FADE_MS;
      // held once the room's one card is its own
      const k = callTimed ? callHeld.take() : 0;
      if (!callTimed) callHeld.drop();
      const up = k > 0;
      flag(callIn, 'data-held', up);
      flag(call, 'data-lift', up);
      // (up in its own place where a card stands: its heading in the top of the window)
      callHeld.here(!up && y <= callHead[0] && y >= callHead[0] - HELD_ZONE * vh);
      const f = (t >= callUntil ? 1 - smooth((t - callUntil) / FADE_MS) : 1) * k;
      put(callIn, 'call-o', '--hp-eve-o', up && f < 0.999 ? f.toFixed(3) : '');
    } else if (call && callIn && callIn.hasAttribute('data-held')) {
      // (the window narrowed while it was held)
      flag(callIn, 'data-held', false);
      flag(call, 'data-lift', false);
      callHeld.drop();
      callHeld.here(false);
    }
    if (callTimed && !raf) raf = requestAnimationFrame(tick);
  };

  // --- mounting ----------------------------------------------------------------------------------------------------------------
  const relayout = () => {
    dirty = true;
    if (!raf) raf = requestAnimationFrame(tick);
  };
  (window as unknown as { __night: Record<string, unknown> }).__night = {
    climb,
    /** the afternoon's light, for the lake's water (lab/_high-places-dawn.ts) */
    afternoon: () => aftLight,
    /** the evening's light, for the same water under #sunset (lab/_high-places-dawn.ts, EveningLight) */
    evening: () => {
      if (dirty) read();
      if (onWater && eveDirty) buildEvening();
      return eveLight;
    },
    /** where the sun stands in the window at a scroll position (CSS px): the column its glitter lies in on the water,
     *  and the height the sky's window gives it (58 degrees at the top, the horizon at the foot); `app` its height */
    sun: (y: number = window.scrollY) => {
      if (dirty) read();
      const s = skyAtScroll(y);
      return { x: sunX(s.az), y: paneTop(y) + paneH * (1 - s.app / A_TOP), app: s.app };
    },
    /** what the water gives back at a place in the window now, as worked out (for the checks) */
    water: (x: number, yWin: number, lean = 0) => {
      const c = waterAt(x, window.scrollY + yWin, lean);
      return { rgb: c.map(Math.round), lum: lum(c) };
    },
    state: () => ({ top, skyTop, onWater, bandTop, ownH, duskH, vh, vw, paneH, railW, keys: keys.map((k) => [Math.round(k[0]), new Date(k[1] + record.utc_offset_hours * 3600000).toISOString().slice(11, 19)]), enterY, lastRowY, sky: now, climbing, fed, hook: !!hook, blocks: blocks.map((b) => ({ kind: b.kind, y0: Math.round(b.y0), y1: Math.round(b.y1), ink: b.ink, muted: b.muted, o: b.o })) }),
    /** the sky's colour and luminance at a place in the window, as worked out (for the checks) */
    at: (x: number, yWin: number) => {
      const c = colourAt(now, x / vw, (yWin - paneTop(window.scrollY)) / paneH);
      return { rgb: c.map(Math.round), lum: lum(c) };
    },
    sunAt: (hhmm: string) => {
      const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(hhmm);
      const d = new Date(FIRST_MS);
      return m ? sunAt(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), Number(m[1]) - record.utc_offset_hours, Number(m[2]), Number(m[3] ?? 0))) : null;
    },
  };
  read();
  callArmed = stuck && window.scrollY + vh < callTop;
  apply(window.scrollY, performance.now());

  window.addEventListener('resize', relayout, { passive: true });
  window.addEventListener('load', relayout);
  wide.addEventListener('change', relayout);
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', relayout);
  const column = room.querySelector('.scroll');
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(relayout);
    if (column) ro.observe(column);
    if (railInner) ro.observe(railInner);
    for (const el of railInner?.children ?? []) ro.observe(el);
  }
  // (the record comes in while the scene is still two and a half screens off: the stage's own top row, then)
  const t0 = performance.now();
  const poll = window.setInterval(() => {
    if (climb.edgeAltitude(2)) {
      window.clearInterval(poll);
      cont = null;
      relayout();
    } else if (performance.now() - t0 > 120000) window.clearInterval(poll);
  }, 400);

  return { apply, wants: () => climbing };
}

let live: { apply: (y: number, now: number) => void; wants: () => boolean } | null = null;
registerRoomLayer(ROOM, {
  animate: true,
  wants: () => !!live?.wants(),
  mount(hosts) {
    live = start(hosts);
  },
  frame(st: LayerState) {
    live?.apply(st.scrollY, st.now);
  },
});
