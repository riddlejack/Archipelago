// Rome's fronds, standing in the page (October 7, 2026; join-table row 5 and the top of row 6 of
// docs/photography-run/rooms/holy-cities-decisions.md). The same palms, plaited palms and olive branches as
// _palms.ts drew (_palms-fronds.ts makes, poses and paints them; nothing of how they are drawn or moved is
// changed), but none of them is fixed to the window any more: every one has its place on the page and rides it with
// the photographs. Mounted by palmsGround() of _palms.ts (one line in _light.ts).
//
// WHAT STANDS WHERE (the lines are _rome-head.ts's; heights at Jack's window)
//   The stand. The crowd he liked, twice over and a little more: one rank with its feet behind the near balustrade's
//     rail (which hides their stalks, as stone hides what is behind it: each picture the fronds are clipped at the
//     rail's own skyline for the eye's height), one raised two metres, a thinner one higher still. The raised ranks
//     are carried on long stalks that run on down behind the rail (paintPole), so no stalk ends in the mass. From
//     the rail to about twelve feet they are dense; over that their tips thin against the sky as they did on the old
//     landing, and when the tips are about the window's middle the far arm's saints stand behind them. None stands
//     higher than the head's `tips` line however the wind takes it (the few that did are stood lower), and a crest
//     of the middle and far sizes stands with its tips just under that line, so the stand is many fronds from a
//     tenth of a window under its highest tip, not a few tips for half a window.
//   The frame (October 7, 2026; Jack: fronds along the top and the bottom, framing the Vatican as it moves). Between the cover's last blade and the stand's tips
//     the far arm stands in open sky, and the title after it. Down both sides of that opening the stand goes on up
//     to the cover's foot: the wings, fronds leaning in at the window's two edges (each on its stalk, which runs on
//     to the edge or to behind the rail, so none ends on the sky), as far in as leaves the arm's columns and the
//     title's clear with the wind's swing allowed for; above the opening and under it they lean further in, and
//     round its corners. So no window between the cover and the stand holds the arm alone: the cover's blades over
//     it, the wings at its sides, the stand's crest under it, each riding the page past it. The cover's last third
//     of a window has more hanging blades than the rest of it, for the same reason; those of the cover's that a
//     gust would swing down behind the title's words are stiffer and hung a little higher. In a window too narrow
//     for a wing beside the arm, that wing is left out. Under ?cover=cloud the wings and the crest are the same
//     and the deck's underside is the frame's top.
//   The title's sky (October 7, 2026). The title is on screen for as long as no frond is behind its words, and how
//     long that is is measured here on the fronds as built, each posed as the gustiest gust bends it and with the
//     fibres its blades' ends split into: it comes when the cover's last blade over its own columns is a hand over
//     it, and goes when the stand's highest blade under them is a hand under it (titleStretch). Over its columns
//     the cover's blades are hung to end TITLE_LIFT of a window above the cover's last blade elsewhere (c1), so it
//     comes that much sooner, with the cover's last blades still hanging at the window's top beside it; a wing's
//     fronds keep off its columns through that stretch too.
//   The thick frame (?frame=thick; _rome-head.ts chooses, and has what it is for): a shorter opening, the crest
//     three times as many fronds, the cover's last third of a window twice as many hanging blades. Nothing else
//     differs, and without the switch nothing does.
//   The cover out of Jerusalem (the default; ?cover=cloud puts the cloud there instead and none of these). A mass of
//     the same fronds two windows and more deep, every one rooted at one of the window's two sides: its stalk runs
//     on from its foot and off by that edge, so none ends inside the mass or on the sky. They point up where the
//     cover begins (its first tips rise in front of Jerusalem's stone), across through its middle, and down at its
//     foot (its last blades hang and thin on the sky).
//   Behind all of them, in the world's own canvas (_rome-shaft-glsl.ts MASS_FS): layers of far fronds and the pale
//     air inside the mass, so that between two drawn blades there is another frond, not sky.
//   Under the rail's lines everything is drawn pale (through more air, as the old stand in the rail was), so the
//     rail's dark ink reads on any of its pixels; the nearest, darkest fronds are not stood there, and a frond rooted
//     at the left edge (its stalk crosses the rail's column) is pale too.
//
// THE WIND, THE POINTER, THE CLICK: as _palms.ts had them (that morning's modelled wind at the minute of the
//   photograph in view; a spring that parts them round the pointer; a click's gust travelling out). The only change
//   is what a page-standing frond needs: the wind's sideways push is taken by how upright the frond is (a hanging
//   one swings the other way round its base; one reaching across the wind is not bent by it). Once, the ghost pointer
//   (components/room/ghost.ts) moves through them and clicks, so the visitor sees that they answer (see `unghost`).
//
// HOW IT IS DRAWN
//   Two bands of 2D canvases laid in the page (in .scroll, over the world's canvas, under every photograph), each
//   the window's size and a seventh above and below, in two upright strips. A picture is painted whole into the
//   hidden band for one scroll position and one instant (in one frame, or a strip a frame where a frame has not the
//   time: at 120 Hz), then shown where it was painted for, and the other band put away: no frame shows half a
//   picture. Between pictures the shown band rides the page with the photographs. A frond is posed and painted only
//   if it reaches into the band. Scroll places nothing: each frond's place is a number on the page.
//
// HOUSE RULES KEPT
//   Idle (no frame, the band hidden, its store given back) when none of it is within a window of the screen, and
//   when the tab is hidden. governor.ts tiers: 0 full, 1 to 3 fewer pixels (1.5, 1.25 and 1 to a CSS pixel), 4 the
//   still frame. Reduced motion and phones: the still frame (the fronds leaning in the mean wind, nothing moving,
//   no pointer), redrawn only as the page moves. Debug: ?t=<seconds> pins the clock, ?wind=<mph> the mean wind
//   (gusts in the record's proportion), ?calm no wind at all, ?photo=<id> the hour, ?tier=0..4, ?palms=off leaves
//   the drawn fronds and the title out (the world, the far fronds and the cloud stay), ?cover=cloud, ?frame=thick.
//   window.__palms: state(), move(x, y), click(x, y), render().
import { governor } from '../../../components/room/governor';
import { bandStill } from './_band-still';
import { heldFrond } from './_palms-held';
import { FOCAL_PX, WALL_M } from './_elevator';
import type { LightContext, LightHandle } from './_light';
import { HAZE_BY_LAYER, makeFrond, pose, paint, rng, tint, BOX, type Frond, type Kind, type Pose } from './_palms-fronds';
import { windAt, MPH, type WindNow } from './_palms-wind';
import { ARM_X, coverKind, HEAD, headLayout, RAIL_M, type Head } from './_rome-head';
import { Z_RAIL_BACK, Z_RAIL_FRONT } from './_rome-shaft-glsl';
import { announce, lite } from './_titles';
import { ghost, glide, rest, openAt } from '../../../components/room/ghost';
import { cue } from '../../../sound/cue';

/** As _palms.ts: the way the view looks (north across the square), a frond's bend in a steady 10 mph, the photograph
 *  whose minute the scene is blown by before any is in view, the title's ramp. */
const VIEW_BEARING = 0;
const BEND_AT_10_MPH = 0.2;
const FIRST = 'rome-first-20250413-017';
const TITLE_RAMP = 200;
/** The band: the window and this share of its height above and below. */
const MARGIN = 0.14;
/** A strip of the band: at most this many device pixels (two strips at Jack's window: a frond is painted once for
 *  each strip it stands in, and most stand in one). */
const STRIP_PX = 6.4e6;
const TIER_PX = [2, 1.5, 1.25, 1, 2];
/** The band's still under it (_band-still.ts, site-50o): its px to a CSS px by the governor's tier. */
const STILL_PX = [0.5, 0.45, 0.4, 0.35, 0.35];
/** THE RAIL'S SKYLINE ON THE COMPOSITOR (November 6, 2026; site-50o). A picture's fronds were clipped in the canvas at
 *  the rail's skyline for the eye it was painted for, and the world's canvas draws the rail for the eye of its own
 *  frame. The skyline moves against the page as the eye does (by Z/(wall + Z) of it: the rail's top is that far behind
 *  the wall plane), so a picture shown a frame or more after it was begun (two phases at 120 Hz, a late frame, a
 *  fling) stood its clip above the rail the world drew, and over a band of the far fronds' dark green the fronds
 *  were cut on a straight line. Now a picture is painted SKY_PAD of a window further down, and its band is clipped
 *  (a rectangle, on the compositor) at the skyline for the scroll of the frame it is shown in, the same scroll the
 *  world's canvas draws that frame with. */
const SKY_PAD = 0.1;
const RAD = Math.PI / 180;
const T0 = 40;
/** Under the rail's lines a frond is drawn through at least this much air (0 to 1): at 0.5 its darkest ink has a
 *  luminance of 0.27, and the rail's dark ink reads at 4.5:1 on it. */
const RAIL_HAZE = 0.52;
/** THE LEFT WING (October 16, 2026). A frond under the rail's column used to be made through RAIL_HAZE wherever it
 *  stood, so the left wing and the left of the stand were pale all the way down the window while the right wing
 *  stood in its own layers' colours (his photographs give no reason for the difference: the wings are the same
 *  crowd's fronds at the same distance). Now such a frond is drawn in its own layer's colours, and is taken through
 *  that air only as it comes up to the rail's text: by where its highest reach stands in the window in the picture
 *  painted (a picture is for one scroll position, and its band then rides the page whole, so a frond's tone never
 *  moves against the frond), wholly once its top is within RAIL_PAD of the text's foot, not at all RAIL_RAMP under
 *  that (its top as the picture poses it, in the wind). So on every pixel behind the rail's words it is as pale as
 *  before. And the left wing has its nearest fronds, as the right has. The still picture (reduced motion, a phone,
 *  tier 4) is repainted only every few dozen px of scroll and keeps the old way: pale throughout. Behind `?wing=new`
 *  (the room is one Jack approved: without the switch it is as it was, pale throughout, to the pixel). */
const WING_NEW = typeof location !== 'undefined' && new URLSearchParams(location.search).get('wing') === 'new';
/** THE FIRST SCREEN'S CORNERS (November 6, 2026; bead site-87j, a taste call for Jack). On the first screen the
 *  wings' highest tips show faintly at both lower corners under the cover (his frame arriving; he approved this front
 *  on October 9). `?wings=low` starts the wings WINGS_LOW px lower, so the first screen is the cover alone. Default:
 *  as approved. */
const WINGS_LOW = typeof location !== 'undefined' && new URLSearchParams(location.search).get('wings') === 'low' ? 120 : 0;
const RAIL_PAD = 24;
const RAIL_RAMP = 160;
/** Over the title's columns the cover's blades end this much of the elevation's window above the line of its last
 *  blade (c1), in any gust, and the title comes up that much sooner: while the cover's last blades still hang at
 *  the window's top beside it. */
const TITLE_LIFT = 0.08;

interface Item {
  f: Frond;
  /** 0 the cover's, 1 the stand's */
  set: 0 | 1;
  /** its base on the page: across the window, and under its own line (LINE below), css px */
  x: number;
  dy: number;
  line: number;
  L: number;
  lean: number;
  flex: number;
  om: number;
  ph: number;
  ph2: number;
  lag: number;
  /** its stalk run on from its base, away from the frond, to where it is hidden (behind the rail) or leaves the
   *  window (by a side edge): its length, px (0: its base is hidden as it stands), and how far it curves aside */
  pole: number;
  sag: number;
  /** how far it reaches from its base, with its swing and its stalk: up and down the page, left and right */
  up: number;
  down: number;
  left: number;
  right: number;
  /** under the rail's column (THE LEFT WING): its own haze, and the haze it has behind the rail's text */
  hz0?: number;
  hz1?: number;
  // the pointer's push: a spring
  p: number;
  v: number;
}
/** The lines an item's place is measured from (so the page may grow above it without the fronds being made again). */
const LINE = { c0: 0, cd: 1, c1: 2, rail: 3 } as const;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function hash1(n: number): number {
  let h = Math.imul(n | 0, 0x9e3779b1);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return ((h >>> 0) % 100000) / 100000;
}
function noise(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = hash1(i), b = hash1(i + 1);
  return a + (b - a) * f * f * (3 - 2 * f);
}
/** The gusts (_palms.ts's): a field travelling toward +x at its own pace, under slow trains and lulls. */
function gustField(x: number, t: number): number {
  const a = noise(x / 950 - t * 0.38);
  const b = noise(x / 410 - t * 0.83 + 17.3);
  const train = 0.3 + 0.7 * smooth(0.25, 0.75, noise(t * 0.13 + 5.1));
  const g = Math.min(1, Math.max(0, (0.6 * a + 0.4 * b - 0.4) / 0.38));
  return g * g * (3 - 2 * g) * train;
}

export function romeFronds(ctx: LightContext): LightHandle {
  const q = new URLSearchParams(location.search);
  const none: LightHandle = { relayout() {}, destroy() {} };
  ctx.host.remove(); // (laid in the page, not in the fixed host)
  const track = ctx.room.querySelector<HTMLElement>('[data-hc-passage="palms"]');
  const scroll = ctx.room.querySelector<HTMLElement>('.scroll');
  if (!track || !scroll || q.get('palms') === 'off') return none;
  const pinT = q.has('t') && Number.isFinite(Number(q.get('t'))) ? Number(q.get('t')) : null;
  const pinWind = q.has('calm') ? 0 : q.has('wind') ? Math.max(0, Number(q.get('wind'))) : null;
  const pinPhoto = q.get('photo');
  const skyQ = q.get('romesky') !== null && Number.isFinite(Number(q.get('romesky'))) ? Math.max(0, Number(q.get('romesky'))) : null;
  const cover = coverKind();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gov = governor();
  const still = () => reduced || gov.tier >= 4 || lite();

  // --- the title: its opacity is _titles.ts's; its hold on a fling ends at the end of its stretch, at once after a click
  const title = track.querySelector<HTMLElement>('[data-hc-title]');
  let dismissed = false;
  let stretch: [number, number] = [0, 0];
  const said = announce(title, { ramp: TITLE_RAMP, until: () => (dismissed ? -Infinity : stretch[1] + 40) });
  let suns: Record<string, { utc: string }> = {};
  try { suns = JSON.parse(title?.dataset.suns ?? '{}'); } catch { /* the wind is then the first photograph's hour */ }

  // --- the band, laid in the page over the world's canvas (which puts itself under this div)
  const layer = document.createElement('div');
  layer.setAttribute('aria-hidden', 'true');
  layer.dataset.hcFronds = '';
  layer.style.cssText = 'position:absolute;left:0;top:0;z-index:0;pointer-events:none;will-change:transform;display:none';
  let ref = scroll.firstElementChild;
  while (ref && (ref.tagName === 'CANVAS' || (ref as HTMLElement).dataset.hcCloud !== undefined)) ref = ref.nextElementSibling;
  scroll.insertBefore(layer, ref);

  // Two bands of strips, one shown while the other is painted: a picture is painted whole for one scroll position
  // and one instant of the clock (over one frame, or over two where one frame has not the time: see `phases`), and
  // only then shown, so no frame ever shows half of one.
  interface Strip { c: HTMLCanvasElement; g: CanvasRenderingContext2D; x0: number; x1: number; dirty: boolean }
  interface Band { el: HTMLDivElement; strips: Strip[]; top: number; whole: boolean; clipB: number }
  const mkBand = (): Band => {
    const el = document.createElement('div');
    el.style.cssText = 'position:absolute;left:0;top:0;will-change:transform;visibility:hidden';
    layer.appendChild(el);
    return { el, strips: [], top: 0, whole: false, clipB: -1 };
  };
  const bands: Band[] = [mkBand(), mkBand()];
  // the band's still (site-50o): the same fronds at rest down their whole reach, under the band, so a late picture
  // shows fronds past its edge, never a straight cut over the world's ground
  const bstill = bandStill({
    name: 'palms',
    parent: scroll,
    before: () => layer,
    span: () => {
      if (!items.length) return null;
      const [a, b] = span();
      return [Math.max(0, a - 40), b];
    },
    scale: () => STILL_PX[Math.min(4, gov.tier)],
    tileH: () => Math.floor(0.5 * VH),
    box: () => ({ left: parseFloat(layer.style.left) || 0, width: W, docTop: scrollDoc.top }),
    paint: (g, top, h, k) => paintStill(g, top, h, k),
  });
  let front = 0;
  let W = 1, VH = 1, BH = 1, px = 1;
  let scrollDoc = { left: 0, top: 0 };
  let head: Head = headLayout(ctx.room, skyQ, lite());
  let lines = [0, 0, 0, 0];
  let items: Item[] = [];
  let builtFor = '';
  let railEdge = 0;
  /** the rail's text's foot in the window, css px (THE LEFT WING): where its shown words end, and that followed over
   *  a tenth of a second when a caption comes and a third when it goes, so no frond's tone steps */
  let railFoot = 0;
  let railFootTo = 0;
  /** The foot of the rail's words that are shown (a caption's empty lines and a hidden line are not words), css px
   *  down the window, as the rail rests; and the site bar's height more while the bar is back over the window, since
   *  the pinned rail is then moved down by it (Room.astro). Read when the page is laid out and when the rail's words
   *  or the bar change, never in a frame. */
  const railWordsFoot = (): number => {
    const inner = ctx.room.querySelector<HTMLElement>('.rail__inner');
    if (!inner) return 0;
    const shift = new DOMMatrixReadOnly(getComputedStyle(inner).transform === 'none' ? undefined : getComputedStyle(inner).transform).m42;
    let b = 0;
    for (const el of inner.querySelectorAll<HTMLElement>('.rail__title, .rail__alt, [data-hc-when], .now__title, .now__sig, .now__exp, .hc-standin')) {
      if (!el.textContent?.trim()) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.height > 0) b = Math.max(b, r.bottom - shift);
    }
    const bar = document.querySelector<HTMLElement>('[data-sitebar]');
    const back = !!bar?.classList.contains('is-shown') && window.matchMedia('(min-width: 960px)').matches;
    return b + (back ? bar!.offsetHeight : 0);
  };
  /** the frame's wings: the left one keeps left of sideL, the right one right of sideR (css px across the window) */
  let sideL = 0;
  let sideR = 0;
  /** the title's words across the window, css px (left, right) */
  let words: [number, number] = [0, 0];
  /** the stand's highest reach over the rail, with its wings, px (for when any of it is near the screen) */
  let standUp = 0;
  /** how many of the cover's blades were stiffened or hung higher for the title */
  let lifted = 0;
  /** the title's clear sky, from the fronds as built: how far above c1 the cover's blades end over its columns (px;
   *  0 under the cloud), and the highest the stand reaches in them, px over the rail, in the gustiest gust */
  let titleLift = 0;
  let titleFoot = 0;
  let photos: { left: number; top: number; right: number; bottom: number }[] = [];
  let allocated = false;

  // --- the fronds ------------------------------------------------------------------------------------------------
  const P: Pose = { x: 0, y: 0, L: 0, lean: 0, bend: 0, push: 0, gust: 0, t: 0, lk: 0.85, px: 0, py: 0, pr: 0, pk: 0 };
  const pad = (L: number) => 0.2 * L + 14; // a stem's bare foot, before its first leaflets
  /** every blade's tip of a posed frond (pose()'s `tips`): for where a wing's fronds may stand */
  const TIPS = new Float32Array(1200);
  /** How far a frond reaches from its base at rest and swung either way: fills up, down, left, right. */
  function measure(it: Item, swing: number): void {
    let up = 0, down = 0, left = 0, right = 0;
    for (const k of [-1, 0, 1]) {
      P.x = 0; P.y = 0; P.L = it.L; P.lean = it.lean + k * swing; P.bend = 0; P.push = 0; P.gust = 0; P.t = 0; P.pr = 0;
      pose(it.f, P);
      up = Math.max(up, -BOX.top); down = Math.max(down, BOX.bottom); left = Math.max(left, -BOX.left); right = Math.max(right, BOX.right);
    }
    if (it.pole > 0) {
      const ex = -Math.sin(it.lean) * it.pole + Math.cos(it.lean) * it.sag, ey = Math.cos(it.lean) * it.pole + Math.sin(it.lean) * it.sag;
      up = Math.max(up, -ey); down = Math.max(down, ey); left = Math.max(left, -ex); right = Math.max(right, ex);
    }
    it.up = up + 6; it.down = down + 6; it.left = left + 6; it.right = right + 6;
  }
  /** A frond's stalk run on from its base (px in the band's own frame), in its stem's own ink: no frond ends in a cut. */
  function paintPole(g: CanvasRenderingContext2D, it: Item, bx: number, by: number): void {
    const sinL = Math.sin(it.lean), cosL = Math.cos(it.lean);
    const ax = -sinL, ay = cosL, nx = cosL, ny = sinL;
    const woven = it.f.kind === 'woven';
    const w0 = Math.max(woven ? 1.4 : 1.2, it.f.axes[0].w * it.L);
    const N = 6;
    g.beginPath();
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i <= N; i++) {
        const k = pass ? N - i : i;
        const u = k / N;
        const d = u * it.pole, off = it.sag * u * u, w = (pass ? 0.5 : -0.5) * w0 * (1 + 0.25 * u);
        const x = bx + ax * d + nx * (off + w), y = by + ay * d + ny * (off + w);
        if (pass === 0 && i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
    }
    g.closePath();
    g.fillStyle = woven ? it.f.ramp[2] : it.f.stem;
    g.fill();
    if (!woven && w0 >= 2.2) {
      // its upper side takes the sky, as the stem's does (_palms-fronds.ts paintAxes)
      const side = sinL > 0 ? -1 : 1;
      g.beginPath();
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const d = u * it.pole, off = it.sag * u * u + side * 0.2 * w0;
        const x = bx + ax * d + nx * off, y = by + ay * d + ny * off;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.strokeStyle = it.f.stemLit;
      g.lineWidth = Math.max(0.8, w0 * 0.3);
      g.lineCap = 'butt';
      g.stroke();
    }
  }

  function build(): void {
    let U = 1200 * head.scale; // the old scene's window height, at the elevation's scale: sizes are shares of it
    const key = `${W}|${U.toFixed(1)}|${Math.round(head.cd - head.c0)}|${Math.round(head.c1 - head.cd)}|${Math.round(head.c0 - head.fringe)}|${Math.round(railEdge)}|${cover}|${Math.round(head.rail - head.c1)}|${Math.round(head.rail - head.tips)}|${Math.round(sideL)}|${Math.round(sideR)}|${Math.round(words[0])}|${Math.round(words[1])}`;
    if (key === builtFor) return;
    builtFor = key;
    items = [];
    lifted = 0;
    titleLift = cover === 'fronds' ? TITLE_LIFT * U : 0;
    const wide = W / (2000 * head.scale);
    const SWING = 0.42;
    /** The most the wind bends a frond at its tip, before its own stiffness: a 20 mph gust half across the view
     *  (0.29) and the sway's swing on it (0.09). The frame's edges are placed for a frond bent this far either way. */
    const GUST_BEND = 0.38;
    /** How far past its tip a blade's end runs on in fibres (hair lines: _palms-fronds.ts leafDetail), for the i-th
     *  of the n numbers pose() gave as tips (the blades' own are the last of them). */
    const fibres = (it: Item, i: number, n: number): number => {
      const k = (i - n) / 2 + it.f.n;
      return k >= 0 && it.f.kind !== 'olive' && it.f.layer > 0 && it.f.lr[k] > 0.25 ? (0.045 + 0.06 * it.f.lr[k]) * it.f.ll[k] * it.L : 0;
    };
    /** One frond at a place; `order` decides who is painted over whom within a set. Left out where it would stand
     *  dark under the rail's lines. */
    const put = (R: () => number, kind: Kind, layer: number, set: 0 | 1, line: number, x: number, dy: number, size: number, lean: number, pale = false): Item | null => {
      const L = (kind === 'olive' ? size * 0.82 : kind === 'woven' ? size * 1.08 : size) * U;
      const seed = Math.floor(R() * 1e9);
      const flex = (kind === 'woven' ? 0.5 : kind === 'olive' ? 0.8 : 1.15) * (0.8 + R() * 0.4);
      const om = (5.4 - layer * 1.3) * (0.75 + R() * 0.5);
      const ph = R() * 6.283, ph2 = R() * 6.283;
      const lag = layer === 0 ? 1.1 + R() * 0.5 : 0.45 + R() * 0.3;
      const it: Item = { f: makeFrond(kind, layer, seed), set, x, dy, line, L, lean, flex, om, ph, ph2, lag, pole: 0, sag: 0, up: 0, down: 0, left: 0, right: 0, p: 0, v: 0 };
      measure(it, SWING);
      // under the rail's lines: pale, and never one of the nearest
      if (railEdge > 0) {
        const reach = pale ? -1e9 : it.x - it.left;
        let hz1 = -1;
        if (reach < railEdge + 40) {
          // (a nearest one only where its tone follows its place: THE LEFT WING)
          if (layer === 2 && (!WING_NEW || set !== 1)) return null;
          hz1 = Math.max(RAIL_HAZE, layer === 0 ? 0.56 : RAIL_HAZE);
        } else if (reach < railEdge + 330 && layer < 2) {
          const k = (reach - railEdge - 40) / 290;
          const own = layer === 0 ? 0.46 : 0.22;
          hz1 = RAIL_HAZE + (own - RAIL_HAZE) * k * k;
        }
        if (hz1 >= 0) {
          it.f = makeFrond(kind, layer, seed, hz1);
          if (WING_NEW) { it.hz0 = HAZE_BY_LAYER[layer]; it.hz1 = hz1; }
        }
      }
      return it;
    };
    const FAR: Kind[] = ['palm', 'palm', 'olive', 'olive', 'woven', 'woven', 'woven'];
    const MID: Kind[] = ['palm', 'palm', 'olive', 'woven', 'woven', 'woven'];
    const NEAR: Kind[] = ['palm', 'palm', 'palm', 'olive', 'woven', 'woven'];
    /**
     * A rank of the crowd as _palms.ts stood it (its sizes, kinds, leans and numbers, times `k`), its leaflets
     * beginning `foot` px from the line (down the page: positive), each foot `jit` px either way of that; `hang`:
     * upside down, hanging from the line.
     */
    const rank = (seed: number, set: 0 | 1, line: number, foot: number, jit: number, k: number, hang: boolean, layers = [0, 1, 2]): Item[] => {
      const R = rng(seed);
      const out: Item[] = [];
      const add = (layer: number, n: number, kinds: Kind[], size: [number, number], leanMax: number) => {
        for (let i = 0; i < n; i++) {
          let kind = kinds[Math.floor(R() * kinds.length)];
          if (hang && kind === 'woven') kind = 'palm'; // (a plaited palm is carried upright: none hangs)
          const fx = -0.03 + 1.06 * ((i + 0.15 + R() * 0.7) / n);
          const sz = size[0] + R() * (size[1] - size[0]);
          let lean = (R() - 0.5) * 2 * leanMax;
          if (layer === 2) lean = (fx < 0.5 ? 1 : -1) * (0.12 + R() * leanMax); // the near ones cross the window
          if (kind === 'woven') lean *= 0.6; // a plaited palm is held upright
          const j = (R() - 0.5) * 2 * jit;
          if (!layers.includes(layer)) continue;
          const Lk = (kind === 'olive' ? sz * 0.82 : kind === 'woven' ? sz * 1.08 : sz) * U;
          const it = hang
            ? put(R, kind, layer, set, line, fx * W, foot + j - pad(Lk), sz, Math.PI + lean)
            : put(R, kind, layer, set, line, fx * W, foot + j + pad(Lk), sz, lean);
          if (it) out.push(it);
        }
      };
      add(0, Math.round(34 * wide * k), FAR, [0.48, 0.7], 0.16);
      add(1, Math.round(19 * wide * k), MID, [0.74, 1.06], 0.2);
      add(2, Math.round(10 * wide * k), NEAR, [1.18, 1.56], 0.34);
      return out.sort((a, b) => a.f.layer - b.f.layer);
    };

    // ---- the stand: a rank of the smaller fronds highest and furthest back (they are thick where the mass's own air
    // ends, twelve feet over the rail), the raised rank, then the rank at the rail. The two raised ranks are carried
    // on long stalks: each runs on down from its frond's foot to behind the rail, as the rank at the rail's do.
    const stalked = (list: Item[]): Item[] => {
      for (const it of list) {
        const c = Math.cos(it.lean);
        if (it.dy < 0 && c > 0.3) { it.pole = (36 - it.dy) / c; it.sag = (hash1(Math.round(it.x * 7)) - 0.5) * 0.05 * it.pole; measure(it, SWING); }
      }
      return list;
    };
    // The stand's ceiling: no frond of it reaches higher over the rail than this, swung upright or not (the head's
    // `tips` line, less a little). The few of the raised ranks that would are stood lower by what they are over, each
    // to a ceiling a little its own, so their tips do not make a line.
    const TOP = head.rail - head.tips - 0.03 * U;
    const RC = rng(5150);
    const under = (list: Item[]): Item[] => {
      for (const it of list) {
        const over = it.up - 6 - it.dy - (TOP - RC() * 0.09 * U);
        if (over > 0) it.dy += over;
      }
      return list;
    };
    // The crest: the middle and far sizes, two to one, and a near one in seven, their tips within a sixth of a window
    // under the ceiling and most of them near it; carried on stalks as the raised ranks are. Behind every other
    // frond of the stand.
    const crest = (seed: number, n: number): Item[] => {
      const R = rng(seed);
      const out: Item[] = [];
      for (let i = 0; i < n; i++) {
        const layer = i % 7 === 3 ? 2 : i % 3 === 2 ? 0 : 1;
        const kinds = layer === 2 ? NEAR : layer ? MID : FAR;
        const kind = kinds[Math.floor(R() * kinds.length)];
        const fx = -0.03 + 1.06 * ((i + 0.15 + R() * 0.7) / n);
        const sz = layer === 2 ? 1.18 + R() * 0.24 : layer ? 0.74 + R() * 0.32 : 0.52 + R() * 0.18;
        let lean = (R() - 0.5) * 2 * 0.18;
        if (kind === 'woven') lean *= 0.6;
        const drop = R() * R() * 0.17 * U;
        const it = put(R, kind, layer, 1, LINE.rail, fx * W, 0, sz, lean);
        if (!it) continue;
        it.dy = it.up - 6 - (TOP - drop);
        out.push(it);
      }
      return out.sort((a, b) => a.f.layer - b.f.layer);
    };
    // A wing: the stand gone on up one side of the window, its fronds' tips from a quarter of a window inside the
    // cover's foot down to a third of a window inside the stand, one every twenty-second of a window, each leaning
    // in. Between the cover's last blade and the stand's ceiling (the opening's height: where the far arm and the
    // title pass) every blade of it keeps to its own side, `room` px from the edge, in the gustiest gust (posed bent
    // GUST_BEND either way), and it stands as far in as that leaves: a small upright one whole inside the edge, of
    // a large or leaning one only its inner leaflets in the window. Above the opening and under it a wing's fronds
    // lean further in, across the cover's foot and the stand's crest: the opening's corners. Each is carried on its
    // stalk, which runs on from its foot to the window's edge or to behind the rail, whichever it meets first, so
    // none ends on the sky. They are stiffer than the stand's (held nearer the hand), so they keep nearer their
    // side. The middle and far sizes by turns, and at the right (where the rail's lines are not) a near one now and
    // then; palms more than the stand has, so a wing is of the cover's green. Through the stretch above the opening
    // that the title comes up in (titleLift), it keeps off the title's columns too.
    const inward = (it: Item, right: boolean, ya: number, yb: number): number => {
      let m = -1e9;
      for (const b of [-1, 0, 1]) {
        P.x = 0; P.y = 0; P.L = it.L; P.lean = it.lean; P.bend = b * GUST_BEND * it.flex; P.push = 0; P.gust = b ? 1 : 0; P.t = 0; P.pr = 0;
        const n = pose(it.f, P, TIPS);
        for (let i = 0; i < n; i += 2) {
          if (TIPS[i + 1] < ya || TIPS[i + 1] > yb) continue;
          const x = right ? -TIPS[i] : TIPS[i];
          if (x > m) m = x;
        }
      }
      return m + 14 + (it.f.kind === 'woven' ? 0.03 * it.L : 0);
    };
    const wing = (seed: number, right: boolean, room: number): Item[] => {
      const out: Item[] = [];
      if (room < 0.13 * U) return out;
      const R = rng(seed);
      const yc = head.c1 - head.rail, yt = -TOP;
      const toTitle = right ? W - words[1] - 0.03 * U : words[0] - 0.03 * U; // from its edge to the title's columns
      // (its highest tips keep under the line the cover is whole to: nothing of it shows while the window is wholly cover)
      const y0 = Math.max(yc - 0.27 * U, head.cd - head.rail + 0.13 * U) + WINGS_LOW, y1 = yt + 0.32 * U;
      const n = Math.max(3, Math.round((y1 - y0) / (0.045 * U)));
      const sgn = right ? -1 : 1;
      for (let i = 0; i < n; i++) {
        const ty = y0 + ((i + 0.1 + R() * 0.8) / n) * (y1 - y0);
        // (with ?wing=new the left wing has its nearest fronds as the right has: THE LEFT WING)
        const layer = (right || WING_NEW) && i % 4 === 1 ? 2 : i % 2 ? 0 : 1;
        const kinds = layer === 2 ? NEAR : layer ? MID : FAR;
        let kind = kinds[Math.floor(R() * kinds.length)];
        const corner = ty < yc - 0.04 * U || ty > yt + 0.03 * U;
        if (kind !== 'palm' && (corner || R() < 0.45)) kind = 'palm'; // (and a plaited palm is carried upright)
        const sz = layer === 2 ? 0.95 + R() * 0.3 : layer ? 0.74 + R() * 0.32 : 0.5 + R() * 0.2;
        const it = put(R, kind, layer, 1, LINE.rail, right ? W + 60 : -60, 0, sz, 0);
        const r1 = R(), r2 = R(), r3 = R();
        if (!it) continue;
        it.flex *= 0.6;
        it.lean = sgn * (corner ? 0.42 + 0.4 * r1 : kind === 'woven' ? 0.04 + 0.2 * r1 : 0.06 + 0.44 * r1 * r1);
        it.dy = ty + 0.93 * it.L * Math.cos(it.lean);
        // its foot this far outside the edge (inside it: negative)
        const off = Math.max(-0.55 * room, inward(it, right, yc - 0.02 * U - it.dy, yt + 0.02 * U - it.dy) - room * (1 - 0.18 * r3),
          titleLift > 0 ? inward(it, right, yc - 0.02 * U - titleLift - it.dy, yc - 0.02 * U - it.dy) - toTitle : -1e9, corner ? (0.012 + 0.02 * r2) * U : -1e9);
        it.x = right ? W + off : -off;
        it.pole = Math.min((Math.max(0, -off) + 46) / Math.max(0.02, Math.sin(Math.abs(it.lean))), (36 - it.dy) / Math.cos(it.lean));
        it.sag = (r2 - 0.5) * 0.03 * it.pole;
        measure(it, SWING);
        out.push(it);
      }
      return out.sort((a, b) => a.f.layer - b.f.layer);
    };
    items.push(...stalked(crest(60413, Math.round(28 * wide * HEAD.crest))));
    items.push(...stalked(under(rank(4131, 1, LINE.rail, -0.95 * U, 0.08 * U, 0.8, false, [0, 1]))));
    items.push(...stalked(under(rank(20250413, 1, LINE.rail, -0.665 * U, 0.07 * U, 1, false))));
    // (the open head's stand is lower than a near frond is tall: there the rank at the rail is stood under the
    // ceiling too, its feet further down behind the balustrade. With a cover the ceiling is over all of them.)
    items.push(...(cover === 'open' ? under(rank(13042025, 1, LINE.rail, 0, 0, 1, false)) : rank(13042025, 1, LINE.rail, 0, 0, 1, false)));
    // The title goes as the stand comes up under it: the highest any of these reaches in the title's columns, bent
    // by the gustiest gust either way and parted by the pointer either way (bent, an arched or leaning one stands a
    // little over the ceiling it was stood under), each blade with its fibres run on straight up from its tip (at
    // Jack's window that comes to 4 px over the head's `tips` line: hair lines). The wings are not asked: in the
    // opening's height they keep off these columns, and under it they are lower.
    titleFoot = TOP;
    const wa = words[0] - 0.03 * U, wb = words[1] + 0.03 * U;
    for (const it of items) {
      if (it.x - it.left > wb || it.x + it.right < wa) continue;
      for (let k = 0; k < 9; k++) {
        const b = (k % 3) - 1;
        P.x = it.x; P.y = it.dy; P.L = it.L; P.lean = it.lean; P.bend = b * GUST_BEND * it.flex; P.push = (Math.floor(k / 3) - 1) * 0.3; P.gust = b ? 1 : 0; P.t = 0; P.pr = 0;
        const n = pose(it.f, P, TIPS);
        for (let i = 0; i < n; i += 2) if (TIPS[i] > wa && TIPS[i] < wb && fibres(it, i, n) - TIPS[i + 1] > titleFoot) titleFoot = fibres(it, i, n) - TIPS[i + 1];
      }
    }
    items.push(...wing(1304, false, sideL));
    items.push(...wing(2504, true, W - sideR));
    standUp = 0;
    for (const it of items) standUp = Math.max(standUp, it.up - it.dy);

    // ---- the cover: every frond of it is rooted at one of the window's two sides. Where one stands (its tip
    // anywhere across the window and down the cover) its stalk runs on from its foot and off by that edge, so none
    // ends in the mass or on the sky; it points up where the cover begins (its first tips rise in front of the
    // stone), across through its middle, down at its foot (its last blades hang on the sky).
    if (cover === 'fronds') {
      const len = head.cd - head.c0;
      const fr = head.c0 - head.fringe;
      const ft = head.c1 - head.cd;
      // (its fronds at the elevation's size, or smaller where the page has less room for its head and its foot)
      const UE = U;
      U = Math.min(U, fr / 0.43, ft / 0.4);
      const R = rng(7707);
      const span0 = -fr + 16, span1 = len + ft - 16;
      const made: Item[] = [];
      const place = (layer: number, n: number, kinds: Kind[], size: [number, number], from = span0) => {
        for (let i = 0; i < n; i++) {
          let kind = kinds[Math.floor(R() * kinds.length)];
          const sz = size[0] + R() * (size[1] - size[0]);
          // where its tip is: spread evenly down the cover (or down its foot, from `from`), anywhere across
          const ty = from + ((i + R()) / n) * (span1 - from);
          const tx = (0.02 + 0.96 * ((i * 0.6180339887 + R() * 0.35) % 1)) * W;
          const v = (ty - span0) / (span1 - span0);
          // how far it is turned from upright, by where down the cover its tip is
          let mag = 0.5 + 2.14 * smooth(0.06, 0.94, v) + (R() - 0.5) * 0.4;
          if (kind === 'woven' && mag > 0.62) kind = R() < 0.65 ? 'palm' : 'olive'; // (a plaited palm is carried upright)
          const kk = kind === 'olive' ? 0.82 : kind === 'woven' ? 1.08 : 1;
          const L = sz * kk * U;
          let right = R() < tx / W;      // rooted at the nearer side more often than not
          let done = false;
          for (let attempt = 0; attempt < 4 && !done; attempt++) {
            const lean = right ? -mag : mag;      // rooted at the right, it points left
            const sinL = Math.sin(lean), cosL = Math.cos(lean);
            const bx = tx - sinL * 0.93 * L, by = ty + cosL * 0.93 * L;      // its foot, from its tip
            const dist = right ? W + 46 - bx : bx + 46;
            const pole = Math.max(0, dist / Math.max(0.2, Math.abs(sinL)));
            const ey = by + cosL * pole;           // where its stalk leaves the window, px under the cover's first whole line
            // its foot and its stalk's whole run are inside the mass
            if (Math.abs(sinL) > 0.4 && by > -0.3 * fr && by < len - 20 && ey > 30 && ey < len - 20) {
              const it = put(R, kind, layer, 0, LINE.c0, bx, by, sz, lean, !right && railEdge > 0);
              if (it) {
                it.pole = pole;
                it.sag = (R() - 0.5) * 0.06 * pole;
                measure(it, SWING);
                made.push(it);
              }
              done = true;
            } else if (attempt % 2 === 0) right = !right;
            else mag += (Math.PI / 2 - mag) * 0.5;   // more nearly level: its stalk then leaves nearer its own height
          }
        }
      };
      const k = (len + fr + ft) / (2.87 * UE);
      place(0, Math.round(78 * wide * k), FAR, [0.48, 0.7]);
      place(1, Math.round(50 * wide * k), MID, [0.74, 1.06]);
      place(2, Math.round(26 * wide * k), NEAR, [1.12, 1.56]);
      // the frame's top: more hanging blades through the foot's last third of a window, so the cover's last blades
      // over the far arm are many (placed after the rest: the cover is the same fronds as it was, and these)
      const tail = span1 - 0.3 * U;
      place(0, Math.round(8 * wide * HEAD.foot), FAR, [0.48, 0.7], tail);
      place(1, Math.round(7 * wide * HEAD.foot), MID, [0.74, 1.06], tail);
      place(2, Math.round(5 * wide * HEAD.foot), NEAR, [1.12, 1.4], tail);
      // The title comes up as the cover's last blade over its own columns leaves its place (titleStretch below: the
      // line titleLift over c1, a hand over its top). A hanging blade swings lower as a gust straightens it. Any of
      // the cover's that would then reach under that line in the title's columns, the fibres of its blades' ends
      // counted, is made as stiff as a plaited palm (it swings a third as far), and hung higher by what it is still
      // over, so none is ever behind the words.
      const floor = len + ft + 0.012 * UE - titleLift;
      const xa = words[0] - 0.03 * UE, xb = words[1] + 0.03 * UE;
      const lowest = (it: Item): number => {
        let low = -1e9;
        for (const b of [-1, 0, 1]) {
          P.x = it.x; P.y = 0; P.L = it.L; P.lean = it.lean; P.bend = b * GUST_BEND * it.flex; P.push = 0; P.gust = b ? 1 : 0; P.t = 0; P.pr = 0;
          const n = pose(it.f, P, TIPS);
          for (let i = 0; i < n; i += 2) if (TIPS[i] > xa && TIPS[i] < xb && TIPS[i + 1] + fibres(it, i, n) > low) low = TIPS[i + 1] + fibres(it, i, n);
        }
        return it.dy + low;
      };
      for (const it of made) {
        if (xb <= xa || it.x - it.left > xb || it.x + it.right < xa || it.dy + it.down < floor) continue;
        if (lowest(it) <= floor) continue;
        it.flex = Math.min(it.flex, 0.45);
        const over = lowest(it) - floor;
        if (over > 0) it.dy -= over;
        lifted++;
      }
      items.push(...made.sort((a, b) => a.f.layer - b.f.layer));
      U = UE;
    }
  }

  function strips(): void {
    const n = Math.max(1, Math.ceil((W * BH * px * px) / STRIP_PX));
    const hpx = Math.round(BH * px);
    for (const band of bands) {
      for (const t of band.strips) t.c.remove();
      band.strips = [];
      band.whole = false;
      band.el.style.visibility = 'hidden';
      band.el.style.width = `${W}px`;
      band.el.style.height = `${hpx / px}px`;
      band.clipB = -1;
      bstill.show(null);
      for (let i = 0; i < n; i++) {
        const a = Math.round((i * W * px) / n), b = Math.round(((i + 1) * W * px) / n);
        const c = document.createElement('canvas');
        c.width = allocated ? b - a : 1;
        c.height = allocated ? hpx : 1;
        c.setAttribute('aria-hidden', 'true');
        c.style.cssText = `position:absolute;left:${a / px}px;top:0;width:${(b - a) / px}px;height:${hpx / px}px;display:block`;
        band.el.appendChild(c);
        band.strips.push({ c, g: c.getContext('2d')!, x0: a / px, x1: b / px, dirty: false });
      }
    }
    job = null;
  }
  /** The strips' store, taken only while the fronds are near the screen. */
  function allocate(on: boolean): void {
    if (on === allocated) return;
    allocated = on;
    const hpx = Math.round(BH * px);
    for (const band of bands) {
      for (const t of band.strips) {
        t.c.width = on ? Math.round(t.x1 * px) - Math.round(t.x0 * px) : 1;
        t.c.height = on ? hpx : 1;
        t.dirty = false;
      }
      band.whole = false;
      band.el.style.visibility = 'hidden';
    }
    bstill.show(null);
    job = null;
  }

  function measurePage(): void {
    head = headLayout(ctx.room, skyQ, lite());
    lines = [head.c0, head.cd, head.c1, head.rail];
    const text = ctx.railText();
    railFootTo = WING_NEW && text.length ? railWordsFoot() : 0;
    if (!railFoot) railFoot = railFootTo;
    railEdge = text.length ? Math.max(...text.map((r) => r.right)) : 0;
    photos = ctx.photos('opener', 'palm-sunday');
    // the frame's wings keep outside the far arm's columns and the title's (and a hand's breadth more)
    words = [W, 0];
    if (title) {
      for (const el of title.children) {
        const g = document.createRange();
        g.selectNodeContents(el);
        const q = g.getBoundingClientRect();
        if (q.width > 0) words = [Math.min(words[0], q.left), Math.max(words[1], q.right)];
      }
    }
    sideL = Math.max(0, Math.min(words[0] - 22, W / 2 + ARM_X[0] * W - 22));
    sideR = Math.min(W, W / 2 + ARM_X[1] * W + 28);
  }
  /** The title stands on open sky (its box where it is pinned): from where the cover's last blade over its columns
   *  has gone up past it to where the stand's highest blade under them comes up to it, a hand between each time,
   *  as build() left the two. */
  function titleStretch(): void {
    if (!title) return;
    const top = parseFloat(getComputedStyle(title).top) || 0;
    stretch = [head.c1 - titleLift - top + 24, head.rail - titleFoot - top - title.offsetHeight - 10 - Math.round(0.027 * W)];
    // (the far arm's saints now stand over the stand's blades on the title's side: it goes that much sooner, before
    // its last line meets their heads; the arm's size goes with the window's width)
  }
  function resize(): void {
    W = Math.max(1, document.documentElement.clientWidth);
    VH = Math.max(1, window.innerHeight);
    BH = Math.round(VH * (1 + 2 * MARGIN));
    const dpr = Math.min(2, devicePixelRatio || 1);
    px = Math.min(dpr, TIER_PX[Math.min(4, gov.tier)]);
    const r = scroll!.getBoundingClientRect();
    scrollDoc = { left: r.left, top: r.top + window.scrollY };
    layer.style.left = `${-r.left}px`;
    layer.style.width = `${W}px`;
    layer.style.height = '0';
    measurePage();
    strips();
    build();
    titleStretch();
    bstill.relayout();
  }

  // --- the wind, eased toward the photograph in view (as _palms.ts) -------------------------------------------------
  const now: WindNow = { speed: 0, gust: 0, from: 0, cloud: 1 };
  let aimed = '';
  /** the photograph whose wind blows has changed since the still was painted: paint it again at the next rest */
  let windMoved = false;
  function aim(dt: number): void {
    const act = ctx.room.dataset.active;
    const id = pinPhoto && suns[pinPhoto] ? pinPhoto : act && suns[act] ? act : FIRST;
    const s = suns[id] ?? suns[FIRST];
    if (!s) return;
    const w = windAt(s.utc);
    const k = aimed === '' ? 1 : 1 - Math.exp(-dt / 0.9);
    if (aimed !== id && aimed !== '') windMoved = true;
    aimed = id;
    now.speed += (w.speed - now.speed) * k;
    now.gust += (w.gust - now.gust) * k;
    now.from += ((((w.from - now.from + 540) % 360) - 180)) * k;
    now.cloud += (w.cloud - now.cloud) * k;
  }

  // --- what is on screen --------------------------------------------------------------------------------------------
  let sy = window.scrollY;
  /** the fronds' reach down the page: from the cover's first tips (or the stand's and its wings', under the cloud) to the rail */
  const span = (): [number, number] => [cover === 'fronds' ? head.fringe : Math.min(head.tips, head.rail - standUp) - 40, head.rail + 0.12 * VH];
  const near = (by: number) => { const [a, b] = span(); return sy + VH > a - by && sy < b + by; };
  const live = () => !document.hidden && near(0.3 * VH);
  const moving = () => !still() && pinT === null && live();

  // --- the pointer ------------------------------------------------------------------------------------------------
  const ptr = { x: 0, y: 0, k: 0, on: false, at: 0 };
  // THE RAISED FROND (_palms-held.ts, site-7xd): over the fronds the visitor's mouse pointer is a frond held up
  const held = heldFrond({ allowed: () => moving() });
  /** the pointer in the window, as it last moved; and whether it was over a link or a photograph's own element */
  const client = { x: -1, y: -1, interactive: false };
  /** the wind as the last picture was begun with it (the raised frond sways in it too) */
  const windHeld = { mph: 0, gustMph: 0, lat: 0, dir: 1 };
  const bursts: { x: number; y: number; t: number }[] = [];
  const overPhoto = (x: number, y: number) => photos.some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
  /** Where the pointer may stir them (document px): among the fronds, off the photographs. */
  const answers = (x: number, y: number) => { const [a] = span(); return moving() && y > a && y < head.rail && !overPhoto(x, y); };
  const move = (x: number, y: number) => {
    if (still() || pinT !== null || !live()) return;
    sy = window.scrollY;
    ptr.on = answers(x, y + sy);
    if (ptr.on) { ptr.x = x; ptr.y = y + sy; ptr.at = clock(); }
    wake();
  };
  /** a gust from (x, y) (window px); true if the fronds answered it */
  const click = (x: number, y: number): boolean => {
    sy = window.scrollY;
    if (still() || pinT !== null || !live() || !answers(x, y + sy)) return false;
    bursts.push({ x, y: y + sy, t: clock() });
    if (bursts.length > 4) bursts.shift();
    wake();
    return true;
  };
  /** the visitor has stirred the fronds themselves (the ghost pointer then has nothing to show them) */
  let found = false;
  // (the sound's cues, sound/cue.ts: nothing unless sound is on. They come from the visitor's own pointer only: the
  // ghost moves and clicks through move() and click(), and is silent.)
  const sp = { x: 0, y: 0, t: 0 };
  const onMove = (e: PointerEvent) => {
    move(e.clientX, e.clientY);
    client.x = e.clientX; client.y = e.clientY; client.interactive = interactive(e.target as Element | null);
    held.at(e.clientX, e.clientY, ptr.on && !client.interactive);
    if (!ptr.on) { sp.t = 0; return; }
    found = true;
    const t = e.timeStamp;
    const dt = sp.t ? Math.max(4, t - sp.t) : 0;
    const speed = dt && dt < 200 ? (Math.hypot(e.clientX - sp.x, e.clientY - sp.y) / dt) * 1000 : 0;
    sp.x = e.clientX; sp.y = e.clientY; sp.t = t;
    if (speed > 0) cue('fronds', { speed });
  };
  const onLeave = () => { ptr.on = false; client.x = -1; held.at(0, 0, false); };
  const interactive = (t: Element | null) => !!t && !!t.closest('a, button, summary, input, [data-photo]');
  /** The title's scene: the sky and the stand under it, to where the first photograph is half way up the window. */
  const inScene = () => sy + VH > head.c1 - 0.2 * VH && sy < head.first - 0.5 * VH;
  const onClick = (e: MouseEvent) => {
    if (interactive(e.target as Element | null)) return;
    if (click(e.clientX, e.clientY)) {
      cue('gust', { x: e.clientX });
      held.wave();
    }
    // a click in the scene takes the title away (under reduced motion and on a touch screen too, where no gust answers)
    sy = window.scrollY;
    if (!dismissed && inScene()) { dismissed = true; sayTitle(); }
  };
  function sayTitle(): void {
    if (!inScene()) dismissed = false;
    said.say(!dismissed && sy >= stretch[0] && sy <= stretch[1] ? 1 : 0);
  }

  // --- one picture ------------------------------------------------------------------------------------------------
  const start = performance.now();
  const clock = () => (pinT !== null ? pinT : still() ? T0 : T0 + (performance.now() - start) / 1000);
  let last = 0;
  let pictures = 0;
  let painted = 0;
  let cost = 0;      // main-thread ms the last whole picture took
  let shown = false;
  /** How many frames a picture is painted over: 1, or 2 (a strip a frame) where a whole one costs more than a frame can give. */
  let phases = 1;
  /** the display's frame period as the loop has met it, ms */
  let period = 1000 / 60;
  let lastTick = 0;
  let vel = 0;       // the page's speed, px a frame
  let lastSy = window.scrollY;
  /** the picture in hand: where its band stands, its instant, the wind and the pointer at it, and which strips are done */
  interface Job { top: number; t: number; lat: number; away: number; mph: number; gustMph: number; dir: number; clipTop: number; clipBottom: number; paintBottom: number; phase: number; ms: number; n: number; frozen: boolean; sy: number }
  let job: Job | null = null;
  /** what the shown picture was painted for (a still one is painted again only when these have moved) */
  let shownKey = '';
  const stillKey = () => `${Math.round(head.rail)}|${Math.round(head.c0)}|${W}|${px}|${items.length}`;

  /** The rail's skyline on the page for an eye (document px at the window's middle): its back edge while the eye is
   *  over the rail, its front edge under it. */
  const skylineAt = (eye: number): number => {
    const upM = (head.styl - eye) / head.m - RAIL_M; // the eye over the rail's top, metres
    const wall = WALL_M / head.scale;
    return eye + (upM * FOCAL_PX) / (wall + (upM > 0 ? Z_RAIL_BACK : Z_RAIL_FRONT));
  };
  /** A shown band clipped at the rail's skyline for the window as it stands now (THE RAIL'S SKYLINE ON THE COMPOSITOR). */
  const skyClip = (b: Band) => {
    const cut = Math.max(0, Math.min(BH, BH - (skylineAt(window.scrollY + VH / 2) - b.top)));
    if (Math.abs(cut - b.clipB) < 0.25) return;
    b.clipB = cut;
    b.el.style.clipPath = cut > 0 ? `inset(0 0 ${cut.toFixed(2)}px 0)` : '';
  };
  /** Begin a picture for the page as it stands: read the scroll, step the wind, the pointer and every spring once. */
  function begin(): Job {
    const t = clock();
    const dt = last ? Math.min(0.05, Math.max(0, t - last)) : 0.016;
    last = t;
    aim(pinT !== null || still() ? 10 : dt);
    // the band's top on a whole device pixel, so the strips are never resampled; led a little the way the page is going
    const lead = Math.max(-0.7, Math.min(0.7, (vel * 3) / (MARGIN * VH))) * MARGIN * VH;
    const top = Math.round((sy - MARGIN * VH + lead) * px) / px;
    // what hides them: over the cover nothing reaches up to the Old City's photographs; the stand ends at the rail's
    // skyline for this height of the eye (its back edge while the eye is over the rail, its front edge under it)
    const skyline = skylineAt(sy + VH / 2);
    // the wind on the screen: the view looks along VIEW_BEARING; `lat` of it blows to the right, `away` from the viewer
    const to = (now.from + 180 - VIEW_BEARING) * RAD;
    const lat = Math.sin(to), away = Math.cos(to);
    const mph = pinWind !== null ? pinWind : now.speed * MPH;
    const gustMph = pinWind !== null ? pinWind * (now.speed > 0.05 ? now.gust / now.speed : 1) : now.gust * MPH;
    const want = ptr.on && t - ptr.at < 2.5 ? 1 : 0;
    ptr.k += (want - ptr.k) * (1 - Math.exp(-dt / (want ? 0.12 : 0.5)));
    while (bursts.length && t - bursts[0].t > 6) bursts.shift();
    const frozen = still() || pinT !== null;
    // the pointer parts them: each frond a spring toward its push, so they close behind it a little past upright
    for (const it of items) {
      const by = lines[it.line] + it.dy;
      if (by - it.up > top + BH || by + it.down < top) { if (frozen) { it.p = 0; it.v = 0; } continue; }
      let target = 0;
      if (ptr.k > 0.01) {
        const sinL = Math.sin(it.lean), cosL = Math.cos(it.lean);
        const rx = ptr.x - it.x, ry = ptr.y - by;
        const along = rx * sinL - ry * cosL;
        if (along > 0 && along < it.L * 1.05) {
          const side = sinL * ry + cosL * rx; // the pointer's distance from the frond's line: positive on its clockwise side
          const Rr = 70 + 0.16 * it.L;
          if (Math.abs(side) < Rr) target = (side <= 0 ? 1 : -1) * 0.3 * (1 - Math.abs(side) / Rr) ** 2 * ptr.k * Math.min(1, along / (0.3 * it.L));
        }
      }
      if (frozen) { it.p = 0; it.v = 0; }
      else { it.v += (46 * (target - it.p) - 5.5 * it.v) * dt; it.p += it.v * dt; }
    }
    // (a caption coming is followed in about a tenth of a second, so its words are on pale fronds almost at once; one
    // going, over a third)
    railFoot += (railFootTo - railFoot) * (still() ? 1 : 1 - Math.exp(-dt / (railFootTo > railFoot ? 0.06 : 0.3)));
    windHeld.mph = mph; windHeld.gustMph = gustMph; windHeld.lat = lat; windHeld.dir = lat >= 0 ? 1 : -1;
    return { top, t, lat, away, mph, gustMph, dir: lat >= 0 ? 1 : -1, clipTop: head.oc + 10 - top, clipBottom: Math.min(BH, skyline - top), paintBottom: Math.min(BH, skyline - top + SKY_PAD * VH), phase: 0, ms: 0, n: 0, frozen, sy };
  }

  /** Paint the strips of one phase of the picture in hand into the hidden band; show the band when it is whole. */
  function paintPhase(j: Job): void {
    // Where the rail's skyline is over the band's top (the page has gone down past the stand) no frond can show in
    // the band: no picture is painted, and the last one stays where it stands on the page. (Until October 8, 2026
    // every frond of the stand's foot was posed and painted into a clip that held nothing, and the cleared strips
    // shown, each frame for the half window of scroll under the rail: the head of Palm Sunday's rows.)
    if (j.clipBottom <= Math.max(0, j.clipTop)) {
      painted = 0;
      cost = 0;
      job = null;
      return;
    }
    const began = performance.now();
    const back = bands[1 - front];
    const mine = back.strips.filter((_, i) => i % phases === j.phase);
    let lo = Infinity, hi = -Infinity;
    for (const tl of mine) {
      const g = tl.g;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, tl.c.width, tl.c.height);
      g.save();
      g.setTransform(px, 0, 0, px, -tl.x0 * px, 0);
      g.beginPath();
      g.rect(0, j.clipTop, W, Math.max(0, j.paintBottom - j.clipTop));
      g.clip();
      lo = Math.min(lo, tl.x0); hi = Math.max(hi, tl.x1);
    }
    drawItems(mine, j, lo, hi, px, false);
    for (const tl of mine) tl.g.restore();
    j.ms += performance.now() - began;
    j.phase++;
    if (j.phase < Math.min(phases, back.strips.length)) return;
    // whole: show it where it was painted for, and put the other away
    back.top = j.top;
    back.whole = true;
    back.el.style.transform = `translate3d(0,${(j.top - scrollDoc.top).toFixed(3)}px,0)`;
    skyClip(back);
    back.el.style.visibility = '';
    bands[front].el.style.visibility = 'hidden';
    bstill.show(j.top, BH);
    front = 1 - front;
    painted = j.n;
    cost = j.ms;
    pictures++;
    shownKey = `${stillKey()}|${j.frozen ? 1 : 0}`;
    job = null;
    // a whole picture in one frame while a frame has the time for it; else a strip a frame
    if (back.strips.length > 1) {
      if (cost > 0.46 * period) phases = 2;
      else if (cost < 0.3 * period) phases = 1;
    } else phases = 1;
  }

  /** The fronds that reach into one picture, into its canvases (each `g` clipped and set to the picture's top, at
   *  `scale` px to a CSS px). `rest`: the band's still (site-50o): no pointer, no click's burst, no spring, the left
   *  wing pale throughout, as the still picture has them. */
  function drawItems(mine: { g: CanvasRenderingContext2D; x0: number; x1: number }[], j: Job, lo: number, hi: number, scale: number, rest: boolean): void {
    const bendAt = (v: number) => BEND_AT_10_MPH * (Math.max(0, v) / 10) ** 1.5;
    P.t = j.t;
    P.lk = 1 - 0.15 * now.cloud;
    P.px = rest ? 0 : ptr.x; P.py = rest ? 0 : ptr.y - j.top; P.pk = rest ? 0 : ptr.k;
    if (j.paintBottom > j.clipTop) {
      // the stalks first: they are behind every frond
      for (const it of items) {
        if (it.pole <= 0) continue;
        const by = lines[it.line] + it.dy;
        if (by - it.up > j.top + BH || by + it.down < j.top) continue;
        for (const tl of mine) {
          if (it.x + it.right < tl.x0 || it.x - it.left > tl.x1) continue;
          paintPole(tl.g, it, it.x, by - j.top);
        }
      }
      for (const it of items) {
        const by = lines[it.line] + it.dy; // its base on the page
        if (by - it.up > j.top + BH || by + it.down < j.top) continue;
        if (it.x + it.right < lo || it.x - it.left > hi) continue;
        const sinL = Math.sin(it.lean), cosL = Math.cos(it.lean);
        // its middle, for a click's burst and the gusts' field
        const mx = it.x + sinL * 0.55 * it.L, my = by - cosL * 0.55 * it.L;
        const g0 = gustField(it.x * j.dir, j.t - it.lag);
        let g = g0;
        let burst = 0;
        for (const b of rest ? [] : bursts) {
          const age = j.t - b.t;
          const d = Math.hypot(mx - b.x, my - b.y);
          const z = (d - 1250 * age) / 300;
          const pulse = Math.exp(-z * z) * Math.exp(-age / 1.7) / (1 + d / 1400);
          // away from the click, by which side of the frond it was on
          burst += (sinL * (b.y - my) + cosL * (b.x - mx) <= 0 ? 1 : -1) * pulse;
          g = Math.min(1.4, g + pulse);
        }
        const w = j.mph + (j.gustMph - j.mph) * g0;
        const steady = bendAt(w);
        const osc = bendAt(j.mph) * 0.42 * (0.4 + g0) * (0.7 * Math.sin(it.om * j.t + it.ph) + 0.3 * Math.sin(it.om * 1.73 * j.t + it.ph2)) + 0.005 * Math.sin(0.5 * j.t + it.ph);
        P.x = it.x; P.y = by - j.top;
        P.L = it.L * (1 - 0.1 * Math.min(1, Math.abs(j.away) * steady * it.flex * 2.2));
        P.lean = it.lean;
        // (the wind's sideways push bends a standing frond one way and swings a hanging one the other)
        P.bend = (j.lat * steady * cosL + osc + burst * 0.5) * it.flex;
        P.push = rest ? 0 : it.p;
        P.gust = g;
        P.pr = !rest && ptr.k > 0.01 ? 90 + 0.1 * it.L : 0;
        pose(it.f, P);
        if (BOX.top - 4 > j.paintBottom || BOX.bottom + 4 < j.clipTop) continue;
        if (it.hz1 !== undefined && it.hz0 !== undefined) {
          // (THE LEFT WING: its own colours, taken through the rail's air as its top comes up to the rail's text)
          const u = rest || still() ? 1 : Math.min(1, Math.max(0, (railFoot + RAIL_PAD + RAIL_RAMP - (BOX.top + j.top - j.sy)) / RAIL_RAMP));
          tint(it.f, it.hz0 + (it.hz1 - it.hz0) * Math.round(u * u * (3 - 2 * u) * 40) / 40);
        }
        const l = BOX.left - 4, r = BOX.right + 4;
        for (const tl of mine) {
          if (r < tl.x0 || l > tl.x1) continue;
          paint(tl.g, it.f, P, scale);
          j.n++;
        }
      }
    }
  }

  /** The still's picture of the page's rows [top, top + h): the fronds as the still picture poses them (the mean wind
   *  of the photograph in view, the clock at T0), each clipped at the rail's skyline for an eye with those rows in
   *  the window's middle. */
  function paintStill(g: CanvasRenderingContext2D, top: number, h: number, k: number): boolean | 'empty' {
    if (!items.length || W < 2) return false;
    if (aimed === '') aim(10);
    const eye = top + h / 2;
    const skyline = skylineAt(eye);
    const to = (now.from + 180 - VIEW_BEARING) * RAD;
    const lat = Math.sin(to), away = Math.cos(to);
    const mph = pinWind !== null ? pinWind : now.speed * MPH;
    const gustMph = pinWind !== null ? pinWind * (now.speed > 0.05 ? now.gust / now.speed : 1) : now.gust * MPH;
    const j: Job = { top, t: T0, lat, away, mph, gustMph, dir: lat >= 0 ? 1 : -1, clipTop: head.oc + 10 - top, clipBottom: Math.min(h, skyline - top), paintBottom: Math.min(h, skyline - top), phase: 0, ms: 0, n: 0, frozen: true, sy: eye - VH / 2 };
    if (j.clipBottom <= Math.max(0, j.clipTop)) return 'empty';
    g.save();
    g.setTransform(k, 0, 0, k, 0, 0);
    g.beginPath();
    g.rect(0, j.clipTop, W, j.clipBottom - j.clipTop);
    g.clip();
    drawItems([{ g, x0: 0, x1: W }], j, 0, W, k, true);
    g.restore();
    return j.n > 0 ? true : 'empty';
  }

  /** Whether the still picture on show still serves: painted for this layout, and the window well inside its band. */
  const serves = () => {
    const f = bands[front];
    return f.whole && shownKey === `${stillKey()}|1` && sy - f.top > 0.3 * MARGIN * VH && f.top + BH - (sy + VH) > 0.3 * MARGIN * VH;
  };

  let raf = 0;
  function tick(ts: number): void {
    raf = 0;
    if (lastTick) {
      const d = ts - lastTick;
      // the display's own period: the shortest interval met lately (it creeps up, so a slower display is learnt too)
      if (d > 4 && d < 100) period = Math.max(6.9, Math.min(d, period * 1.02 + 0.02));
    }
    lastTick = ts;
    sy = window.scrollY;
    vel = sy - lastSy;
    lastSy = sy;
    sayTitle();
    const on = live();
    if (on !== shown) {
      shown = on;
      layer.style.display = on ? '' : 'none';
      if (!on) { job = null; lastTick = 0; bstill.show(null); }
      else if (bands[front].whole) bstill.show(bands[front].top, BH);
    }
    allocate(near(1.6 * VH) && !document.hidden);
    if (!on || W < 2) {
      held.at(0, 0, false);
      return;
    }
    const frozen = still() || pinT !== null;
    if (!job && (!frozen || !serves())) job = begin();
    if (job) paintPhase(job);
    if (bands[front].whole) skyClip(bands[front]);
    // the raised frond: where the pointer is now on the page (the page may have moved under it), in the wind
    if (client.x >= 0) held.at(client.x, client.y, !client.interactive && answers(client.x, client.y + sy));
    if (held.shown()) {
      const t = clock();
      const bendAt = (v: number) => BEND_AT_10_MPH * (Math.max(0, v) / 10) ** 1.5;
      const g0 = gustField(client.x * windHeld.dir, t);
      const w = windHeld.mph + (windHeld.gustMph - windHeld.mph) * g0;
      const osc = bendAt(windHeld.mph) * 0.42 * (0.4 + g0) * (0.7 * Math.sin(1.1 * t + 0.3) + 0.3 * Math.sin(1.9 * t + 1.7));
      held.frame({ bend: 0.6 * (windHeld.lat * bendAt(w) + osc), t, gust: g0 });
    }
    if (windMoved) { windMoved = false; bstill.dirty(-1e9, 1e9); }
    if (job || moving()) raf = requestAnimationFrame(tick);
    else lastTick = 0;
  }
  function wake(): void {
    if (!raf) raf = requestAnimationFrame(tick);
  }
  /** Paint a whole picture now (for the tools, and when the page is first laid out). */
  const render = () => {
    sy = window.scrollY;
    if (!live()) { wake(); return; }
    cancelAnimationFrame(raf);
    raf = 0;
    job = null;
    tick(performance.now());
    while (job) paintPhase(job);
    if (moving()) wake();
  };
  const onScroll = () => wake();
  let resizeQ = 0;
  const relayout = () => {
    cancelAnimationFrame(resizeQ);
    resizeQ = requestAnimationFrame(() => {
      const w = Math.max(1, document.documentElement.clientWidth), vh = Math.max(1, window.innerHeight);
      if (w !== W || vh !== VH) resize();
      else { const r = scroll!.getBoundingClientRect(); scrollDoc = { left: r.left, top: r.top + window.scrollY }; measurePage(); build(); titleStretch(); bstill.relayout(); }
      shownKey = '';
      wake();
    });
  };
  const onVis = () => { last = 0; lastTick = 0; wake(); };
  gov.onChange(() => { resize(); shownKey = ''; wake(); });
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', relayout);
  // (THE LEFT WING: the rail's caption comes and goes with the photograph in view, and the text's foot with it)
  if (WING_NEW && 'ResizeObserver' in window) {
    const again = () => {
      railFootTo = ctx.railText().length ? railWordsFoot() : 0;
      wake();
    };
    const foot = new ResizeObserver(again);
    const words = new MutationObserver(again);
    for (const el of ctx.room.querySelectorAll<HTMLElement>('.rail__now, .rail__instrument')) {
      foot.observe(el);
      words.observe(el, { subtree: true, childList: true, characterData: true, attributes: true });
    }
    const bar = document.querySelector<HTMLElement>('[data-sitebar]');
    if (bar) words.observe(bar, { attributes: true, attributeFilter: ['class'] });
  }
  document.addEventListener('visibilitychange', onVis);
  addEventListener('click', onClick);
  if (!reduced) {
    addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
  }
  resize();
  wake();

  const handle = {
    render,
    move,
    click,
    moving: () => moving(),
    state: () => ({
      bandStill: bstill.info(), held: held.state(), megapixels: bands.flatMap((b) => b.strips.map((t) => (t.c.width * t.c.height) / 1e6)), pxPerCss: px, tier: gov.tier, still: still(), cover,
      railFoot, railFootTo, tinted: items.filter((i) => i.hz1 !== undefined).length,
      fronds: items.length, stand: items.filter((i) => i.set === 1).length, standUp, sides: [sideL, sideR], words, lifted, titleLift, titleFoot, painted, pictures, drawMs: cost, phases, period, head, stretch, dismissed,
      photo: aimed, mph: pinWind ?? now.speed * MPH, gustMph: now.gust * MPH, from: now.from, cloud: now.cloud, running: raf !== 0,
    }),
  };
  (window as unknown as { __palms?: typeof handle }).__palms = handle;

  // --- the ghost pointer (components/room/ghost.ts): the fronds shown to be live, once ---------------------------------------
  // The first time the fronds are moving on screen and the page is at rest, a faint pointer comes in along the stand at
  // the window's foot and up into the fronds rooted at its right-hand side (sideR on), parting them as it goes, and
  // clicks among them: a gust goes out from there. Its click is the gust alone (click(), not the page's click): the
  // title stays up. Nothing is shown to a visitor who has already stirred them.
  const unghost = ghost({
    name: 'palms',
    el: track,
    // (the fronds are drawn on the page: answers() takes page px)
    frame: document.documentElement,
    where: () => {
      if (found || !moving()) return null;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const y0 = window.scrollY;
      // (where the crowd's tips begin in the window, and a place well inside the right-hand fronds)
      const low = Math.min(h - 0.08 * h, Math.max(0.55 * h, head.tips - y0 + 0.08 * h));
      const rx = Math.min(w - 0.03 * w, sideR + 0.45 * (w - sideR));
      const pts: [number, number][] = [
        [rx - 0.22 * w, Math.min(h - 0.02 * h, low + 0.06 * h)],
        [rx - 0.1 * w, low],
        [rx, low - 0.12 * h],
        [rx + 0.01 * w, low - 0.24 * h],
      ];
      if (!pts.every(([x, y]) => answers(x, y + y0) && openAt(x, y))) return null;
      // along the stand and up through the fronds (about 450 px a second), a breath, the gust
      return rest(rest([{ x: pts[0][0], y: pts[0][1], ms: 0 }, ...glide(pts, 300, 1500)], 2150), 3300, true);
    },
    move: (x, y) => move(x, y),
    press: (x, y) => click(x, y),
    end: onLeave,
  });

  return {
    relayout,
    onScreen: () => moving(),
    destroy() {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(resizeQ);
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', relayout);
      document.removeEventListener('visibilitychange', onVis);
      removeEventListener('click', onClick);
      removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      unghost();
      held.destroy();
      bstill.destroy();
      layer.remove();
    },
  };
}
