// The lake act in the room (#hallstatt and #hallstatt-february): the two lab pieces set into the page.
//
// 1. Hold still (lab/_high-places-still.ts) in its band (_HoldStill.astro). From 960 px, with motion:
//    - The hand-off from the opening photograph. The scene's picture is that photograph's own, in the same crop.
//      The stage's ground is the photograph's own file. At the top of the page the stage is not shown and the scene
//      rests (held at its finished photograph, drawing nothing). As soon as the page moves the stage is shown,
//      exactly over the photograph and looking exactly like it, and the scene is let go: its frames come in over
//      the photograph in half a second, rippling. Over the first GROW of a screen of scroll the picture grows from
//      the photograph's place in the column to the whole window (a transform anchored to the page: the same going
//      down and coming back). Back at the top the frames go out the same way and the stage is put away. One
//      picture on screen the whole way. (Measured at 2000 x 1200, 2x: the stage's ground against the photograph
//      under it differs by 5 levels on average, the resampling of one file drawn two ways; nothing is cut.)
//    - The rail. Its lines other than the room's title fade over the first tenth of a screen, before the picture
//      reaches them. The title stays: the room's pale ink left of the picture's edge and the scene's black right of
//      it, cut at the edge itself as it passes under the letters (--hp-split). When the stage starts to leave it
//      fades, and the whole rail comes back as one piece, in the water's ink, once the stage's foot has left the
//      top of the window. The same in reverse.
//    - The build. The scroll places the picture and nothing else (Jack, October 7, 2026: otherwise the way someone scrolls could break it; his brief of that day, rooms/mountains.kickoff-3.md: never part-faded, whatever the scroll, and never hurried by one). When the
//      scene has the window (`whole`) this module says so (`begin()`), and the scene's clock runs the build from
//      there at its own pace, the same for every visitor.
//      Wheel scrolling further down is held meanwhile (LOCK). A page that has gone by the whole band (`foot`) with
//      the build unfinished completes it unseen (`finish()`), so from below the stage is always the finished
//      photograph.
//    - The scene's title and counter are whole or away, never between by the scroll. They come up in 300 ms when
//      the build's clock begins and the scene has the window (data-still-run from the scene, data-here from here;
//      the styles in _HoldStill.astro), and are away in 200 ms whenever the scene has not (the picture is leaving
//      the window's size on the way back up). The title goes as the finished photograph arrives, on the scene's
//      clock; the counter reads "68 frames · 16.7 s open" on the finished photograph for 2.4 s, then goes. Nothing
//      is held on a card (Jack, October 5, 2026; _held.ts).
//      The water's own title (_WaterCall.astro, not mounted now), which stands in the page, keeps its hold.
//    From 960 px under reduced motion the scene is the finished photograph: it comes in over the opener by opacity
//    over FADE_IN of a screen, nothing grows, and its title is up for a stretch of the scroll (TITLE_ON). Below
//    960 px it is a block in the page.
// 2. The lake (lab/_high-places-dawn.ts), mounted once on the room: one water from the band's foot through
//    February and on under the afternoon of 27 April (#hallstatt-evening) to where Meteora's haze takes the window
//    (`range`), the room's photographs as what hides it and as its walls, every block of type the room sets on it
//    given the water's ink. There is no view across the lake under the scene (Jack, October 7, 2026: the view is his
//    photograph; _DawnBand.astro is kept, unmounted). What stands at the water's head is the Hold still stage, which
//    always leaves as the finished photograph: under its foot the water carries that photograph's reflection on, at
//    the photograph's own scale and place (`head`: where the stage puts the picture; the lake has the image), until
//    it is complete, and then gives way to the lake's own light over a screen (Jack, October 7, 2026). The lake
//    stack's story is set down where the reflection is complete (--hp-reflect, his layout A: the finished reflection with open water to itself), and the rail's lines stay away until the completed reflection has passed
//    them (RAIL_GIVE). Both are worked out with the layout (read()): they follow the photograph's
//    scale and crop in the window. Nothing of the lake is under the stage while that covers the window.
//    The photograph's own water (above the stage's foot, once the build is done) and the lake's are one water to the
//    pointer (lab/_high-places-reflect-glsl.ts): `head` below is all this module gives to that; the lake tells the
//    photograph's water where the foot is, and the two share the pointer, the look-up and the settling there.
//    The afternoon (Jack, October 7, 2026: it stands on the water, no second ground): from JOIN_ABOVE px above
//    February's foot the light of 27 April arrives on the same water, over a screen or more, to the top of the
//    afternoon's first row (`afternoon`); the afternoon's title stands in that stretch. Its sky and its sun are the
//    room's record, kept by _night.ts (`afternoonLight`). The water runs on under the haze's rising bands, to where
//    the haze has closed and its own pale ground has come in over the water (HAZE_COVER of a screen past the
//    passage's top meeting the foot of the window); from there the lake draws nothing. The lake lies under the
//    haze's ground in the room (`under()`), so that ground covers its foot. The rail's lines are the lake's down to
//    RAIL_TO of a screen under the passage's top, where the haze has already taken them.
//    The evening (October 8, 2026; the ruled plan's joins 6 and 7): the same water runs on under #sunset to the top
//    of the dusk's stage. Its box is one, from the band's foot to the stage; between the haze's closing and EVE_UNDER
//    of a screen above #sunset, where Meteora's pale ground covers it, it draws nothing (`occluded`). From there it
//    is drawn in the evening's light, already there when the haze at Meteora's foot thins over it; that light is
//    the room's record, kept by _night.ts (`eveningLight`), which also gives the inks over that stretch: the water
//    is held behind the sunset's label and captions as behind its own type (`typeHeld`).
//
// WITHOUT THE STACK (the default since October 28, 2026; Jack found it a gimmick and wanted just the finished photograph). ?stack=on is all of 1. above. Without it the scene is the finished photograph
// from the start (the lab's photograph-only mode, `photo`), its water answering the pointer as it did once the build
// was done: no frames, no title, no counter, no hold on the wheel. From 960 px the band runs only as far as the picture
// takes to grow to the window (_HoldStill.astro), so the stage starts to leave as it arrives at the window's size, and
// the water carries its reflection on as before. Back at the top, once the stage is put away, the water is still
// again, the photograph's and the lake's (oneCalm; Jack, November 5, 2026: "in case someone wants to see it from
// scratch"). Under reduced motion the picture comes in by opacity and leaves at once. Below 960 px there is no scene
// block: the opening photograph is the water's head.
//
// No layout is read in a scroll handler: the places are read once after each change of layout (read()), and each
// frame works from the scroll position alone. Debug: the lab pieces' own (?still=, ?water=, ?tier=, ?at=);
// window.__lake holds the two handles and state().
import { STILL, anchor, mount as mountStill, type StillHandle } from '../../lab/_high-places-still';
import { mount as mountDawn, reflectionRun, type AfternoonLight, type DawnHandle, type DawnHead, type EveningLight } from '../../lab/_high-places-dawn';
import { registerRoomLayer, type LayerHosts } from '../../../components/room/layers';
import { HELD_ZONE, heldTitle } from './_held';
import { oneCalm, oneGhost } from '../../lab/_high-places-reflect-glsl';
import { ghost, glide, rest, openAt, CONTROLS, WORDS } from '../../../components/room/ghost';

const ROOM = 'high-places';
/** the 68 frames build into the opening photograph (?stack=on; the root's flag, set before the first paint) */
const STACK = typeof document !== 'undefined' && document.documentElement.dataset.hpStack === 'on';
/** the cue that the water is live (the ghost pointer, below): ?lakecue=stone, a stone on its own; ?lakecue=off, none */
const LAKE_CUE = typeof location === 'undefined' ? 'ghost' : (new URLSearchParams(location.search).get('lakecue') ?? 'ghost');
/** the picture grows from the opener's place to the whole window over this share of a screen of scroll (the
 *  band's run without the stack is as long: _HoldStill.astro) */
const GROW = 0.55;
/** The stack builds by itself (lab/_high-places-still.ts, `auto`). Jack, October 5, 2026: a quick scroll must not rush the visitor past it; a scroll holds the page a moment while it plays. So: once the scene has the window (LOCK of a screen past that), wheel scrolling further
 *  down is held until the build is done. A held push changes nothing in the build (his brief of October 7: no scroll may hurry it). The hold lasts as long as the build's pace, and the wait for the frames to come in before it
 *  (half a second at most); it is given up LOCK_SLACK_MS after the pace's length whatever has happened, and is not
 *  taken at all until the scene's files are in. The page is always held at that one place, the top of the pinned
 *  stage's stretch, where nothing shows that it is held: a page that runs on between two wheel events (a fling
 *  whose events cannot be cancelled is put back at each one) has the whole stretch to run in before the stage
 *  would start to leave. A page that has got past that stretch all the same is let go.
 *  Scrolling by other means is not held: the build plays on at its pace while the stage leaves. */
const LOCK = 0.03;
const LOCK_SLACK_MS = 1500;
/** reduced motion: the finished photograph comes in over the opener over this share of a screen */
const FADE_IN = 0.12;
/** reduced motion: the scene's title, its way in, its stay and its way out, in screens of scroll from the scene
 *  having the window */
const TITLE_IN = 0.05;
const TITLE_ON = 0.5;
const TITLE_OUT = 0.08;
/** the water's own title: once it has come up it stays at least this long, then goes in FADE_MS */
const HOLD_MS = 1800;
const FADE_MS = 400;
/** where a held title stands, px from the window's top */
const HELD_TOP = 30;
/** The lit mountainside the scene's title stands on, right of the rail and left of the church tower, ends at this
 *  row of the picture (image px of 2264: below it are the village's roofs and trees, where black does not hold;
 *  measured on frame 1 and on the finished photograph, the darker of the two, for windows from 960 x 700 to
 *  2560 x 1300). The title is fitted above it: moved up first (never above TITLE_TOP_MIN), then its lines set
 *  smaller (never under LINES_MIN of their size). */
const SAFE_ROW = 760;
const TITLE_TOP_MIN = 28;
const LINES_MIN = 0.7;
/** the rail's lines are away within this share of a screen; the room's title fades over EXIT as the stage leaves */
const RAIL_OUT = 0.085;
const EXIT = 0.06;
/** the rail comes back over this many px of scroll once the stage's foot is CLEAR px above the title */
const BACK = 100;
const CLEAR = 6;
/** ...and, on the way to the water, as far again as the photograph's reflection runs under the stage's foot (it is
 *  as bright as the photograph, and pale lines do not hold on it), and RAIL_GIVE of a screen into its give-way.
 *  RAIL_GIVE was 0.42 until the review pass of October 8, 2026: the rail waited until the water in its column had
 *  come down to about the lake's own (0.14 under the title), and so stayed away some 800 px after the stage's foot
 *  had left the window. It is 0.13 now, and the rail is back 340 px sooner, over BACK px (36 before: the lake
 *  holds what is brighter down behind the rail's lines as they come, and over 36 px that showed as the give-way's
 *  pale streak dimming at a stroke). Tried at 0 (back as the completed reflection passes the title, 500 px
 *  sooner): the type holds there too (the ground behind it at 0.11 linear luminance, 0.137 at its brightest, 5.3
 *  to 1 under the pale ink at worst, as it has further down the lake), but only because the lake holds the whole
 *  column down behind it, teal and streak alike, and the rail arrives on a sheet of darkened water. At 0.13 only
 *  the streak is held. ?railgive=<share of a screen> to try another. */
const RAIL_GIVE_TRY = typeof location === 'undefined' ? NaN : Number(new URLSearchParams(location.search).get('railgive') ?? NaN);
const RAIL_GIVE = Number.isFinite(RAIL_GIVE_TRY) ? RAIL_GIVE_TRY : 0.13;
/** the lake stack's story begins this far under where the reflection is complete (px) */
const STORY_UNDER = 24;
/** the scene's frames come in over the photograph in half a second (the transition in _HoldStill.astro, and the
 *  scene's own release); back at the top, the stage is put away HIDE_MS after they have started to go */
const HIDE_MS = 600;
/** Where the water's reset fires (bead site-uka, a taste call for Jack; his ask of November 5: "if you scroll back
 *  into the water, your existing ripples should go away"). `top` (the default, the bead's pick): when the stage is put
 *  away at the very top, HIDE_MS after its frames start to go, out of sight (a wheel or fling "all the way up" landed
 *  there every time). `near`: also once the picture has stayed within NEAR_GROW of its growth from the opener's place
 *  for HIDE_MS after the page last moved (the faint ripples a visitor sees at y 65 to 110, the picture back in its
 *  frame, go then, on screen).
 *  `now`: at the top with no grace, as the frames start to go. ?waterreset=top|near|now. */
const RESET = (() => {
  const v = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('waterreset');
  return v === 'near' || v === 'now' ? v : 'top';
})();
const NEAR_GROW = 0.1;
/** the afternoon's light begins to arrive this far above February's foot (in the open water under its last row,
 *  where the lake has come out of February's dark), and takes at least JOIN_MIN of a screen */
const JOIN_ABOVE = 380;
const JOIN_MIN = 1.01;
/** The haze (lab/_high-places-haze.ts, its timeline in screens since the passage's top met the foot of the window):
 *  it has closed at 1.14 and its pale ground is whole under it at 1.24. The water lies under its rising bands to
 *  the window's foot at HAZE_COVER, and draws nothing from there. Where the haze is its still picture (reduced
 *  motion, below 960 px) the bank has closed HAZE_STILL of a screen under the passage's top and the ground has come
 *  in under it by there. */
const HAZE_COVER = 1.27;
const HAZE_STILL = 0.84;
/** the rail's lines are the lake's to this share of a screen under the passage's top (each is away, ahead of the
 *  haze, by the time the haze's top line reaches it) */
const RAIL_TO = 0.1;
/** the evening's water is drawn from when the window's foot is this share of a screen above #sunset's top (the haze
 *  at Meteora's foot is whole to about a screen above it, and thins from there) */
const EVE_UNDER = 1.15;

/** every block of type the room sets on the water: each takes its ink from the water under it */
const ON_WATER = ['.visit__label', '.hs__kicker', '.hs__title', '.story-text p', '.lline__line', '.lline__how', '.hp-call__draft', '.hp-call__title', '.hp-call__line', '.photo__caption', '.hp-pic__sig'];
/** ...and the afternoon's own title (_EveningCall.astro) */
const ON_AFTERNOON = ['.visit__label', '.hp-eve__draft', '.hp-eve__title', '.hp-eve__line', '.photo__caption', '.hp-pic__sig'];
const TYPE = ['.rail__out', '.rail__title', '.hp-rail__places', '.hp-rail__parts li', '.rail__now', ...ON_WATER.map((s) => `:is(#hallstatt, #hallstatt-february) ${s}`), ...ON_AFTERNOON.map((s) => `#hallstatt-evening ${s}`)].join(', ');
/** the rail's pieces that are not type: the instrument's heading, its drawing, the drawing's labels and its About */
const RAIL_PIECES = ['.hps__what', '.hps__sec > svg', '.hps__sec > svg text', '.hps-about'].map((s) => `.rail .hp-rail__section ${s}`).join(', ');
/** what hides the water wholly: the photographs' own frames */
const COVERS = '[data-photo] img, [data-photo] video, .hp-pic__frame img, [data-water-cover]';

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

function start(hosts: LayerHosts) {
  const room = hosts.room;
  const q = <T extends HTMLElement>(sel: string, from: ParentNode = room) => from.querySelector<T>(sel);
  const band = q('[data-hold]');
  const feb = q('#hallstatt-february');
  if (!band || !feb) return null;
  // the afternoon, and the passage the haze rises in (the lake runs on under both, where they are)
  const eve = q('#hallstatt-evening');
  const hazeGap = q('#meteora [data-haze-gap]');
  // the sunset's rows and the dusk's stage (the lake runs on under the one to the top of the other)
  const sunset = q('#sunset');
  const duskBand = q('[data-night] [data-climb]');
  const pin = q('[data-hold-pin]', band)!;
  const frameEl = q('.still__frame', band)!;
  const stage = q('.still', band)!;
  const over = q('[data-still-over]', band)!;
  const title = q('[data-still-title]', over)!;
  // (without the stack the scene's title is never shown: it is no passage's title, for the checks either)
  if (!STACK) title.removeAttribute('data-announce');
  const call = q('[data-water-call]');
  const callIn = call ? q('[data-call-in]', call) : null;
  const opener = q('#hallstatt > figure[data-photo] .photo__frame');
  const openerImg = opener?.querySelector('img') ?? null;
  const rail = q('.rail');
  const railTitle = rail ? q('.rail__title', rail) : null;
  if (!opener) return null;

  const wide = matchMedia('(min-width: 960px)');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  // --- writes, each only when its value changes ---------------------------------------------------------------
  const last = new Map<string, string>();
  const put = (el: HTMLElement, key: string, name: string, value: string) => {
    if (last.get(key) === value) return;
    last.set(key, value);
    if (name.startsWith('--')) value ? el.style.setProperty(name, value) : el.style.removeProperty(name);
    else (el.style as unknown as Record<string, string>)[name] = value;
  };
  const flag = (el: HTMLElement, name: string, on: boolean) => {
    if (el.hasAttribute(name) !== on) el.toggleAttribute(name, on);
  };
  const num = (x: number) => (x >= 0.999 ? '' : x <= 0.001 ? '0' : x.toFixed(3));

  // --- the places, read after each change of layout --------------------------------------------------------------
  type Mode = 'live' | 'fade' | 'flat';
  let mode: Mode = 'flat';
  let dirty = true;
  let vh = 0;
  let bandTop = 0;
  let foot = 0; // page y of the band's foot: where the water begins
  let pinEnd = 0; // the scroll at which the stage starts to leave
  let whole = 0; // the scroll at which the scene has the window
  let run = 0; // how far under the stage's foot the photograph's reflection is complete (px)
  let tIn = 0; // reduced motion: the title is fully up
  let tOut = 0; // and starts to go
  /** the opener's picture and the scene's at rest (cover-fitted to the window), in the pinned stage's own frame */
  let O = { x: 0, y: 0, w: 1 };
  let F = { x: 0, y: 0, w: 1, h: 1 };
  /** the room's title in the window: its box's left and right, its top */
  let tl = 0;
  let tr = 0;
  let tt = 0;
  /** the water's own title, in the page: its top, and its heading's top and foot (page y) */
  let callTop = 0;
  let callHead = [0, 0];

  /** The photograph as the stage shows it when it leaves: cover-fitted to the window from 960 px, to the scene's own
   *  block below that, held where the scene holds it. Its left edge and width, and the share of its height at which
   *  the stage's foot cuts it. */
  const pictureBox = (): DawnHead | null => {
    const flat = mode === 'flat';
    // (below 960 px without the stack there is no scene block: the opening photograph is the water's head)
    const sr = flat ? (STACK ? stage : opener).getBoundingClientRect() : pin.getBoundingClientRect();
    const bw = flat ? sr.width : room.clientWidth;
    const bh = flat ? sr.height : window.innerHeight;
    if (bw < 2 || bh < 2) return null;
    const s = Math.max(bw / STILL.w, bh / STILL.h);
    const at = anchor(bw / bh);
    const w = STILL.w * s;
    const h = STILL.h * s;
    return { left: sr.left + (bw - w) * at.x, width: w, v: (bh - (bh - h) * at.y) / h };
  };
  /** The reflection's run under the stage's foot, and the story set down under it (the room's styles take
   *  --hp-reflect as the story's distance from the band's foot). */
  const reflection = () => {
    const pb = pictureBox();
    run = pb ? reflectionRun(pb) : 0;
    put(room, 'reflect', '--hp-reflect', pb ? `${(run + STORY_UNDER).toFixed(1)}px` : '');
  };

  const read = () => {
    dirty = false;
    const was = mode;
    mode = !wide.matches ? 'flat' : reduce.matches ? 'fade' : 'live';
    band.dataset.hold = mode;
    if (mode !== was) {
      // every inline value belongs to the mode that set it
      for (const [key] of last) last.delete(key);
      stage.style.transform = '';
      frameEl.style.opacity = '';
      for (const name of ['--hp-vw', '--hp-opener', '--hp-fx', '--hp-fy', '--hp-fw', '--hp-fh']) band.style.removeProperty(name);
      over.style.removeProperty('--hp-title-o');
      over.style.removeProperty('--hp-title-top');
      over.style.removeProperty('--hp-fit');
      rail?.style.removeProperty('--hp-rail-o');
      railTitle?.style.removeProperty('--hp-split');
      railTitle?.style.removeProperty('--hp-title-a');
      here = false;
      flag(band, 'data-here', false);
      callHeld.drop();
      callHeld.here(false);
      if (call && callIn) {
        flag(callIn, 'data-held', false);
        flag(call, 'data-lift', false);
        callIn.style.removeProperty('--hp-call-o');
        call.style.minHeight = '';
      }
      flag(band, 'data-on', false);
      flag(band, 'data-in', false);
      shown = false;
    }
    if (mode === 'flat') {
      stage.style.backgroundImage = '';
      reflection();
      water?.measure();
      return;
    }
    // the stage's ground: the opening photograph's own file, once the browser has chosen it
    if (openerImg?.currentSrc) put(stage, 'ground', 'backgroundImage', `url("${openerImg.currentSrc}")`);
    const y = window.scrollY;
    const vw = room.clientWidth;
    vh = window.innerHeight;
    const o = opener.getBoundingClientRect();
    const s = Math.max(vw / STILL.w, vh / STILL.h);
    const at = anchor(vw / vh);
    F = { w: STILL.w * s, h: STILL.h * s, x: (vw - STILL.w * s) * at.x, y: (vh - STILL.h * s) * at.y };
    put(band, 'vw', '--hp-vw', `${vw}px`);
    put(band, 'opener', '--hp-opener', `${o.height.toFixed(2)}px`);
    put(band, 'fx', '--hp-fx', `${F.x.toFixed(2)}px`);
    put(band, 'fy', '--hp-fy', `${F.y.toFixed(2)}px`);
    put(band, 'fw', '--hp-fw', `${F.w.toFixed(2)}px`);
    put(band, 'fh', '--hp-fh', `${F.h.toFixed(2)}px`);
    // (the band's own box, now that it has the photograph's height)
    const b = band.getBoundingClientRect();
    const p = pin.getBoundingClientRect();
    bandTop = b.top + y;
    foot = b.bottom + y;
    pinEnd = foot - vh;
    O = { x: o.left - p.left, y: o.top + y - bandTop, w: o.width };
    whole = bandTop + (mode === 'live' ? GROW : FADE_IN) * vh;
    tIn = whole + TITLE_IN * vh;
    tOut = tIn + TITLE_ON * vh;
    if (railTitle) {
      const r = railTitle.getBoundingClientRect();
      tl = r.left - p.left;
      tr = r.right - p.left;
      tt = Math.max(0, Math.min(r.top, vh));
    }
    fit(F.y + SAFE_ROW * s - 8);
    reflection();
    if (call && callIn && !callIn.hasAttribute('data-held')) {
      // (its block keeps its height while the title is held out of it)
      call.style.minHeight = '';
      const c = callIn.getBoundingClientRect();
      const hd = (callIn.querySelector('h2') ?? callIn).getBoundingClientRect();
      callTop = c.top + y;
      callHead = [hd.top + y, hd.bottom + y];
      call.style.minHeight = `${call.offsetHeight}px`;
    }
    // (the lake reads its own places, and the photograph at its head, once the scene's are set)
    water?.measure();
  };
  /** The scene's title above `safe` (px from the stage's top): at the lab's place and size where it fits there. */
  const fit = (safe: number) => {
    over.style.removeProperty('--hp-title-top');
    over.style.removeProperty('--hp-fit');
    let h = title.offsetHeight;
    if (title.offsetTop + h <= safe) return;
    let k = 1;
    while (TITLE_TOP_MIN + h > safe && k > LINES_MIN + 0.001) {
      k = Math.max(LINES_MIN, k - 0.04);
      over.style.setProperty('--hp-fit', k.toFixed(2));
      h = title.offsetHeight;
    }
    over.style.setProperty('--hp-title-top', `${Math.max(TITLE_TOP_MIN, Math.floor(safe - h))}px`);
  };

  // --- the scene -----------------------------------------------------------------------------------------------------
  let water: DawnHandle | null = null;
  let still: StillHandle | null = null;
  let hazeTop = 1e12; // page y of the haze passage's top
  let coverFrom = 1e12; // page y from which the haze's pale ground covers the water
  let eveTop = 0; // page y from which the evening's water is uncovered (0: no evening)
  let placed = false; // the lake has been put under the room's other grounds
  const hazeLive = () => hazeGap?.dataset.hazeMode === 'live';
  let shown = false; // the scene is shown (the page has left the top)
  let railBack = 1; // how much of the rail's lines is back on the water
  let here = false; // the scene has the window (with motion: the page is at `whole` or past it)
  let seen = 0; // the furthest down the page has been found (for the checks)
  let hideT = 0;
  // the hold while the stack builds (see LOCK): when it was taken (0: it has not been), and where the page is kept
  let lockedSince = 0;
  // (?waterreset=near: the stay near the top, and whether its reset has fired)
  let nearT = 0;
  let nearY = NaN;
  let nearDone = false;
  const holdAt = () => Math.round(whole + LOCK * vh);
  const show = (on: boolean) => {
    if (on === shown) return;
    shown = on;
    clearTimeout(hideT);
    if (on) {
      flag(band, 'data-on', true);
      flag(band, 'data-in', true);
      // (once the stack has built it stays built: the stage is then the finished photograph, growing)
      if (!still?.done()) still?.glass(false);
    } else {
      // back at the top: the frames go out over the photograph's own file, the scene rests, and the stage is put
      // away. A build that had not finished begins again from here, and may hold the page again
      flag(band, 'data-in', false);
      still?.glass(true);
      lockedSince = 0;
      if (RESET === 'now') oneCalm();
      hideT = window.setTimeout(() => {
        if (shown) return;
        flag(band, 'data-on', false);
        // The stage is put away and the opening photograph is the page's again: the water under it is still for the
        // next way down, the photograph's and the lake's, every ripple the visitor left gone (Jack, November 5, 2026:
        // "once it turns back into the photo ... if you scroll back into the water, your existing ripples should go
        // away"). Out of sight here: the stage has gone, and the lake is a screen and more below.
        oneCalm();
      }, mode === 'live' ? HIDE_MS : 0);
    }
  };

  // --- the water's own title: its hold --------------------------------------------------------------------------------
  let callArmed = true;
  let callUntil = -1;
  let raf = 0;
  const tick = () => {
    raf = 0;
    apply(window.scrollY, performance.now());
  };
  // The room's one card (_held.ts). Told to let go, a title's hold is over now and it goes by its own fade.
  const letGo = () => {
    if (!raf) raf = requestAnimationFrame(tick);
  };
  const callHeld = heldTitle(() => {
    callUntil = Math.min(callUntil, performance.now());
    letGo();
  });

  const apply = (y: number, now: number) => {
    if (dirty) read();
    // (every ground of the room is prepended to it as it mounts: by the first frame they all have, and the lake goes
    // under the haze's pale ground, which then covers its foot)
    if (!placed && water) {
      placed = true;
      water.under();
    }
    if (mode === 'flat') return;
    if (y > seen) seen = y;
    const yy = y - bandTop;
    show(yy > 0.5);
    if (RESET === 'near' && mode === 'live') {
      // (the picture nearly back in its frame, and kept there: the water still again; once a stay)
      const near = yy > 0.5 && yy < NEAR_GROW * GROW * vh;
      if (!near) {
        clearTimeout(nearT);
        nearT = 0;
        if (yy >= NEAR_GROW * GROW * vh) nearDone = false;
      } else if (!nearDone && (!nearT || y !== nearY)) {
        // (HIDE_MS after the page last moved there: a scroll still under way lays the resting pointer's trail)
        nearY = y;
        clearTimeout(nearT);
        nearT = window.setTimeout(() => {
          const z = window.scrollY - bandTop;
          if (z > 0.5 && z < NEAR_GROW * GROW * vh) {
            nearDone = true;
            oneCalm();
          }
          nearT = 0;
        }, HIDE_MS);
      }
    }

    // the scene's place: from the opener's to the window's
    let edge = F.x; // the picture's left edge in the window
    if (mode === 'live') {
      const e = smooth(yy / (GROW * vh));
      if (e >= 1) put(stage, 'transform', 'transform', '');
      else {
        const w = O.w + (F.w - O.w) * e;
        const ry = O.y + (F.y - O.y) * e;
        edge = O.x + (F.x - O.x) * e;
        put(stage, 'transform', 'transform', `translate3d(${(edge - F.x).toFixed(2)}px,${(ry - F.y).toFixed(2)}px,0) scale(${(w / F.w).toFixed(5)})`);
      }
      // The build: the scroll says only that the scene has the window (its clock begins then, and takes nothing
      // more from here), and that the page has gone by the whole band (it is completed, unseen). The title and
      // the counter are up while the scene has the window, by a flag: whole or away.
      here = y >= whole;
      flag(band, 'data-here', here);
      if (here && STACK) still?.begin();
      if (y >= foot && STACK) still?.finish();
    } else put(frameEl, 'opacity', 'opacity', num(smooth(yy / (FADE_IN * vh))));

    // the rail: its lines away while the scene has the window, back as one piece once its foot has left
    const onWater = y >= foot - tt;
    const back = smooth((y - (foot - tt + CLEAR + run + RAIL_GIVE * vh)) / BACK);
    railBack = back;
    if (rail) put(rail, 'rail', '--hp-rail-o', num(Math.max(1 - smooth(yy / (RAIL_OUT * vh)), back)));
    if (railTitle) {
      const leaving = 1 - smooth((y - pinEnd) / (EXIT * vh));
      let split = '';
      let a = 1;
      if (onWater) a = back;
      else if (mode === 'live') {
        // the room's ink left of the picture's edge, the scene's right of it
        const x = Math.min(tr - tl, Math.max(0, edge - tl));
        split = x >= tr - tl - 0.5 ? '' : `${x.toFixed(1)}px`;
        a = leaving;
      } else {
        // the photograph comes in over the title's ground: the title is away while it does, then in the scene's ink
        const f = yy / (FADE_IN * vh);
        split = f < 0.5 ? '' : '0px';
        a = Math.max(1 - smooth(f / 0.4), smooth((f - 0.6) / 0.4)) * leaving;
      }
      put(railTitle, 'split', '--hp-split', split);
      put(railTitle, 'title-a', '--hp-title-a', num(a));
    }

    // the scene's title under reduced motion: up for a stretch of the scroll, as the photograph comes in by the
    // scroll there. (With motion nothing of it is set from the scroll: see `here`.)
    if (mode === 'fade' && STACK) {
      const T = smooth((y - whole) / (TITLE_IN * vh)) * (1 - smooth((y - tOut) / (TITLE_OUT * vh)));
      put(over, 'title-o', '--hp-title-o', T <= 0.001 ? '' : T >= 0.999 ? '1' : T.toFixed(3));
    }

    // the water's own title stands in the page; flung past before it has been on screen HOLD_MS, it is held at the
    // top of the column for the rest of that time, once the card is its own
    let callTimed = false;
    if (call && callIn) {
      if (y + vh < callTop) callArmed = true;
      else if (callArmed && y + vh >= callHead[1] && y <= callHead[0] - HELD_TOP) {
        callArmed = false;
        callUntil = now + HOLD_MS;
      }
      callTimed = y > callTop - HELD_TOP && now < callUntil + FADE_MS;
      const k = callTimed ? callHeld.take() : 0;
      if (!callTimed) callHeld.drop();
      const up = k > 0;
      flag(callIn, 'data-held', up);
      flag(call, 'data-lift', up);
      // (up in its own place where a card stands: its heading in the top of the window)
      callHeld.here(!up && y <= callHead[0] && y >= callHead[0] - HELD_ZONE * vh);
      const f = (now >= callUntil ? 1 - smooth((now - callUntil) / FADE_MS) : 1) * k;
      put(callIn, 'call-o', '--hp-call-o', up && f < 0.999 ? f.toFixed(3) : '');
    }
    if (callTimed && !raf) raf = requestAnimationFrame(tick);
  };

  // --- mounting ----------------------------------------------------------------------------------------------------------
  const relayout = () => {
    dirty = true;
    if (!raf) raf = requestAnimationFrame(tick);
  };
  (window as unknown as { __lake: Record<string, unknown> }).__lake = {
    get still() {
      return still;
    },
    get water() {
      return water;
    },
    state: () => ({ mode, shown, here, seen, vh, bandTop, foot, pinEnd, whole, run, railBack, tIn, tOut, tOutEnd: tOut + TITLE_OUT * vh, O, F, title: { tl, tr, tt }, lockedSince, holdAt: holdAt() }),
  };
  read();
  callArmed = mode !== 'flat' && window.scrollY + vh < callTop;
  water = mountDawn(room, {
    feedGovernor: true,
    type: TYPE,
    covers: COVERS,
    // (the stage covers the whole window from when the scene has it until it starts to leave; the haze, from when
    // it has closed and its own ground is under it)
    occluded: (y) => {
      const h = window.innerHeight;
      if (mode === 'live' && shown && y >= whole + 2 && y < pinEnd - 2) return true;
      // (under Meteora's pale ground, to where the evening's water comes out from under it)
      const hazed = hazeLive() ? y + h >= hazeTop + HAZE_COVER * h : eveTop > 0 && y >= coverFrom;
      return hazed && (eveTop <= 0 || y + h < eveTop);
    },
    // (the rail's lines are away until the stage's foot has gone by: the water is held down behind them only then)
    railShown: () => (mode === 'flat' ? 1 : railBack),
    // (the instrument's heading, drawing and About take an ink of their own where the afternoon's light arrives
    // under the rail: the dawn's TURN_X; elsewhere _section.ts gives the instrument its neighbours' ink)
    railPieces: RAIL_PIECES,
    // from the foot of the Hold still band (the stage's foot as it leaves) to where the haze has covered the water;
    // without an afternoon, to the foot of February's rows
    range: (hr) => {
      const from = band.getBoundingClientRect().bottom - hr.top;
      if (!eve) return [from, feb.getBoundingClientRect().bottom - hr.top];
      if (!hazeGap) return [from, eve.getBoundingClientRect().bottom - hr.top];
      const g = hazeGap.getBoundingClientRect();
      const h = window.innerHeight;
      hazeTop = g.top + window.scrollY;
      // (no haze drawn at all: its pale ground comes in down the whole passage, over the water)
      const hm = hazeGap.dataset.hazeMode;
      const cover = g.top - hr.top + (hm === 'live' || hm === undefined ? (HAZE_COVER + 0.03) * h : hm === 'still' ? HAZE_STILL * h : g.height);
      coverFrom = cover + hr.top + window.scrollY;
      if (!sunset || !duskBand) return [from, cover];
      // (on under Meteora, covered, and the sunset's rows, to the top of the dusk's stage)
      eveTop = sunset.getBoundingClientRect().top + window.scrollY - EVE_UNDER * h;
      return [from, duskBand.getBoundingClientRect().top - hr.top];
    },
    afternoon: (hr) => {
      if (!eve) return null;
      const from = feb.getBoundingClientRect().bottom - hr.top - JOIN_ABOVE;
      const row = eve.querySelector('.row, :scope > figure[data-photo]');
      const to = Math.max(from + JOIN_MIN * window.innerHeight, row ? row.getBoundingClientRect().top - hr.top : 0);
      const g = hazeGap?.getBoundingClientRect() ?? null;
      const end = g ? g.top - hr.top : eve.getBoundingClientRect().bottom - hr.top;
      return { from, to, railTo: end + (g ? RAIL_TO * window.innerHeight : 0), stirTo: end };
    },
    afternoonLight: () => (window as unknown as { __night?: { afternoon?: () => AfternoonLight | null } }).__night?.afternoon?.() ?? null,
    eveningLight: () => (window as unknown as { __night?: { evening?: () => EveningLight | null } }).__night?.evening?.() ?? null,
    typeHeld: '#sunset .visit__label, #sunset .photo__caption',
    // the photograph at the water's head, whose reflection the water carries on
    head: pictureBox,
    // The dawn's clock (minutes after 06:00) at the window's middle: 06:40 at the top, the stack and its story by
    // 07:00, April's dawn rows round 07:20, the open water 07:32, and the sun clearing the ridge (07:41) while
    // February's rows have the window, 07:46 at their foot. It runs on its own between and only hurries toward these.
    clockMarks: (hr) => {
      const at = (el: Element | null, k = 0) => (el ? el.getBoundingClientRect().top + k * el.getBoundingClientRect().height - hr.top : null);
      const febRows = feb.querySelectorAll('.row');
      const list: [number | null, number][] = [
        [0, 40],
        [at(q('#story-lake') ?? q('.hs--lake')), 58],
        [at(q('#hallstatt > figure[data-photo]:not(:first-of-type)') ?? null), 72],
        [at(q('#hallstatt'), 1) , 92],
        [at(febRows[0] ?? null, 0.5), 100],
        [at(febRows[febRows.length - 1] ?? null, 1), 106],
      ];
      return list.filter((m): m is [number, number] => m[0] !== null);
    },
    // February's frames are dark (the boat, the ferry at dusk, the black water): the ground's gain goes down under them
    dark: (hr) => {
      const rows = feb.querySelectorAll('.row');
      return rows.length ? [rows[0].getBoundingClientRect().top - hr.top, rows[rows.length - 1].getBoundingClientRect().bottom - hr.top] : null;
    },
  });
  // (every ground of the room is prepended to it as it mounts, in the same turn as this one: after it, the lake is
  // put under them all)
  requestAnimationFrame(() => {
    placed = true;
    water?.under();
  });
  // (the haze changes its picture with the governor's last tier, reduced motion and the window's width: the water's
  // foot follows)
  if (hazeGap) new MutationObserver(() => water?.measure()).observe(hazeGap, { attributes: true, attributeFilter: ['data-haze-mode'] });
  // the scene, once the opening photograph itself is in (it is the first thing the visitor sees; the scene's own
  // first image is nearly as large)
  const mountScene = () => {
    // (without the stack, below 960 px, there is no scene to show: it is mounted if the window widens)
    if (still || (!STACK && !wide.matches)) return;
    relayout();
    still = mountStill(stage, { over, vars: pin, auto: STACK, photo: !STACK });
    if (mode !== 'flat' && !shown) still.glass(true);
  };
  if (!openerImg || (openerImg.complete && openerImg.naturalWidth)) mountScene();
  else {
    openerImg.addEventListener('load', mountScene, { once: true });
    openerImg.addEventListener('error', mountScene, { once: true });
    window.setTimeout(mountScene, 2500);
  }

  // the hold while the stack builds (see LOCK). Nothing the page shows is set from the scroll between `whole` and
  // `pinEnd` (the stage is pinned and whole, the rail's lines are away, the title is on its flag), so the page being
  // put back there cannot be seen.
  window.addEventListener(
    'wheel',
    (e) => {
      if (!STACK || mode !== 'live' || !still || e.deltaY <= 0 || e.ctrlKey || still.done() || !still.ready()) return;
      const y = window.scrollY;
      const at = holdAt();
      if (y >= pinEnd || y + e.deltaY <= at) return;
      const now = performance.now();
      if (!lockedSince) lockedSince = now;
      if (now - lockedSince > still.length() * 1000 + LOCK_SLACK_MS) return;
      // (Chrome lets a wheel event be cancelled only if the first of its gesture was: where it cannot be, the page
      // is put back, at once, since under the pinned stage that cannot be seen. A page still short of the hold,
      // its picture still growing, goes on to it at the room's own eased scroll.)
      if (e.cancelable) e.preventDefault();
      if (Math.abs(y - at) > 0.5) window.scrollTo({ top: at, behavior: y > at ? 'instant' : 'auto' });
    },
    { passive: false },
  );
  // (a tab that was hidden before the build had finished starts it again: so may the hold)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) lockedSince = 0;
  });
  window.addEventListener('resize', relayout, { passive: true });
  window.addEventListener('load', relayout);
  wide.addEventListener('change', relayout);
  if (!STACK) wide.addEventListener('change', () => wide.matches && mountScene());
  reduce.addEventListener('change', relayout);
  const column = room.querySelector('.scroll');
  if (column && 'ResizeObserver' in window) new ResizeObserver(relayout).observe(column);
  // (the scene says where the church tower stands in its box by custom properties on the pin: the title is fitted again)
  new MutationObserver(relayout).observe(pin, { attributes: true, attributeFilter: ['style'] });

  // --- the ghost pointer (components/room/ghost.ts): the water shown to be live, once ------------------------------------
  // Jack, October 28, 2026: an automatic ripple, or a dropped stone, to show the water is live, and the ghost pointer approved for this water among others. The ghost
  // does both: the first time a stretch of the window's width is water and the page is at rest, a faint pointer
  // drags across it, right to left and a little down and up, rests, and drops a stone where it stopped. A stone alone
  // would show that the water moves; the pointer shows that it is the visitor's pointer that moves it. It lays its
  // strokes through the one pointer's own path (oneGhost: a path of its own, never joined to the visitor's), on the
  // photograph's water or the lake under it, wherever the window has water then. Nothing is shown to a visitor who has
  // already touched the water. ?lakecue=stone: the stone alone, no pointer drawn; ?lakecue=off: no cue.
  if (LAKE_CUE !== 'off') {
    const stoneOnly = LAKE_CUE === 'stone';
    const wet = (x: number, y: number) => oneGhost.on(x, y) && openAt(x, y, `${CONTROLS}, ${WORDS}`);
    ghost({
      name: 'lake',
      el: q('#hallstatt') ?? opener,
      drawn: !stoneOnly,
      where: () => {
        if (oneGhost.found()) return null;
        const w = window.innerWidth;
        const h = window.innerHeight;
        for (const fy of [0.78, 0.72, 0.84, 0.66, 0.6]) {
          const y = fy * h;
          if (stoneOnly) {
            if (wet(0.58 * w, y)) return rest([{ x: 0.58 * w, y, ms: 0 }], 0, true).concat({ x: 0.58 * w, y, ms: 1200 });
            continue;
          }
          const pts: [number, number][] = [
            [0.76 * w, y + 0.05 * h],
            [0.62 * w, y + 0.075 * h],
            [0.47 * w, y + 0.045 * h],
            [0.38 * w, y],
          ];
          if (!pts.every(([x, py]) => wet(x, py))) continue;
          // in, a breath, the drag (about 560 px a second at his window), a breath, the stone, its rings opening
          return rest(rest([{ x: pts[0][0], y: pts[0][1], ms: 0 }, ...glide(pts, 360, 1350)], 2000), 3100, true);
        }
        return null;
      },
      move: (x, y) => oneGhost.move(x, y),
      press: (x, y) => void oneGhost.stone(x, y),
      end: () => oneGhost.end(),
    });
  }

  return apply;
}

let apply: ((y: number, now: number) => void) | null = null;
registerRoomLayer(ROOM, {
  mount(hosts) {
    apply = start(hosts);
  },
  frame(st) {
    apply?.(st.scrollY, st.now);
  },
});
