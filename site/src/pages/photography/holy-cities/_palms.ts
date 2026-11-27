// Palm Sunday: the scene that opens Rome (raised palms and olive branches standing up from the window's foot in that
// morning's wind, the overcast sky and Bernini's colonnade behind them), and the ground of all of Rome's photographs
// (the square's paving, pale, travelling with the page, and a low stand of fronds along the window's foot from Palm
// Sunday's first photograph to the end of the dome's; from 21 April's label on, the paving alone, still).
// Mounted in the room by palmsGround() (one line in _light.ts) and on the lab page, /lab/holy-cities-palms, by
// mountPalms(). The fronds: _palms-fronds.ts. The sky, the colonnade and the paving: _palms-ground.ts. The wind:
// _palms-wind.ts.
//
// WHAT IS DRAWN FROM WHAT
//   What is carried. Plain palm fronds, plaited straw-yellow palms and olive branches, each after Jack's frames of
//     13 April 2025 (rome-first-20250413-002, -006, -007, -010) and in colours sampled from them. They stand up from
//     below the frame, as things held in hands do; no hands and no people are drawn.
//   The wind. ERA5 reanalysis through Open-Meteo's archive (modelled), hourly, at 10 m, for 41.9022 N 12.4572 E on
//     13 April 2025 (_palms-wind.json, with its request and retrieval date), read at the corrected minute of the
//     photograph in view: 3.2 to 4.9 m/s (7 to 11 mph) from the south-east and south-south-east across the hours of
//     the photographs, gusts 5.8 to 10.9 m/s (13 to 24 mph). The mean speed sets how far a frond leans, the hour's
//     gust how far a gust lays it over, the bearing which way: the view looks north across the square (VIEW_BEARING),
//     so a wind from 150° blows mostly away from the viewer and a little to the left; the fronds lean left by its
//     sideways part and nod away by the rest. Bend against speed is mine (BEND_AT_10_MPH, growing as speed to the
//     power 1.5): no measurement of a held frond's deflection is behind it. Gust timing is drawn (a travelling field);
//     the record has one gust figure an hour, not their moments.
//   The light. The same record has cloud cover at 99 to 100 percent all morning (modelled) and Jack's frames show a
//     white sky, so the morning is drawn overcast: no sun on anything and no shadow cast. The fronds are lit from the
//     whole sky (a surface turned up is paler, one turned down deeper). On the paving the cloud's uneven brightness
//     lies still (drawn: the record gives cover, not the cloud's shapes).
//   The sky and the colonnade behind: after rome-first-20250413-009 (see _palms-ground.ts for what is drawn and the
//     sources for the colonnade's parts).
//   The paving: sampietrini and radiating travertine bands (SOURCES), drawn from above, pale (see _palms-ground.ts).
//
// SOURCES (read October 4, 2026)
//   Wind and cloud: Open-Meteo Historical Weather API, https://open-meteo.com/en/docs/historical-weather-api (the
//     request is in _palms-wind.json); ERA5: Hersbach et al., Copernicus Climate Change Service, doi:10.24381/cds.adbb2d47.
//   Paving: "The paving is varied by radiating lines in travertine, to relieve what might otherwise be a sea of
//     setts": Wikipedia, "St. Peter's Square", https://en.wikipedia.org/wiki/St._Peter%27s_Square ; the setts are
//     sampietrini ("the pavement found in the historic district of Rome and in St. Peter's Square"): Wikipedia,
//     "Sampietrini", https://en.wikipedia.org/wiki/Sampietrini . That they are dark is from Jack's own frames
//     (rome-first-20250413-002, the ground at the frame's foot: 38,33,33). Their size here (12 cm) is my estimate
//     from that frame, not a cited figure.
//   The colonnade ("colossal Tuscan colonnades, four columns deep"; "140 over lifesize saints crown the cornice; the
//     coats of arms are of Alexander VII"): the same English page; the entablature without triglyphs and a saint over
//     each column: Italian Wikipedia, "Piazza San Pietro", https://it.wikipedia.org/wiki/Piazza_San_Pietro .
//
// THE SCENE AND THE GROUND (Jack, October 5, 2026: palms there from the start, no sinking below the colonnade, the pale
//   stone with fronds at the window's foot kept, the fronds stopping at 21 April's label). Nothing in the picture is
//   placed by the scroll: the sky, the colonnade and every frond stand where they stand in the window; scroll decides
//   only how much of the scene the page shows and which of it is there.
//   The head. The scene is fixed to the window and seen below its track's top, which travels with the page: above it
//     the room's plain day ground, below it the scene, over a soft edge REVEAL of the window's height. The palms are
//     up from the first row of the scene that shows.
//   The title. Pinned in its track, on the sky (PALMS_TITLE). The crowd (full strength: far, middle and near fronds,
//     as large and as many as on October 4) keeps clear of it, and of the rail's text, by where its fronds stand and
//     how long each is (fit(), from the title's box at layout, leaning either way by CROWD_SWING): low under the
//     words, the full height of the window to their right. The pale low stand stands behind the crowd.
//     The title gets out of the way (Jack, October 5: gone at the first click, so the palms can fill the screen with no words over them): a click in the scene (the gust) takes
//     it away at once, and it stays away while the scene is on screen (a fresh arrival may bring it back); by scroll
//     alone it goes after its stretch, and the scene is held full with no words on it for more than half a screen
//     before the first photograph comes up. Nothing moves into the space the words leave: the sky is open there.
//   The turn (TURN_AT). The scene does not move to give way to the ground: once the first photograph (the cardinals)
//     has come half way up the window, the sky, the colonnade and the crowd dissolve where they stand (behind the photograph, which covers them), over
//     FADE_MS on the scene's own clock, and the paving behind them is there (back the same way if the page goes back
//     up past that line). The scroll never holds the two half way, one ghosted over the other. The low stand at the
//     window's foot is the same fronds before, during and after. No paving is ever seen under the colonnade, and
//     nothing goes up or down.
//   The ground. The paving travels with the page from the track's top (hidden under the scene's sky until the turn) to
//     the foot of #rome-street, where it goes back into the day ground over STONE_FOOT of the window. The stand is
//     anchored to the window's foot (never to the page, so a frond never stands on nothing mid-screen), behind the
//     photographs, and from the turn on it shows in the rail's column only: across the photographs' column its tips
//     would show in the gaps between rows, standing on a photograph's top edge (at the turn the first photograph
//     already covers that part of it, so nothing is seen to go). Never in the 12 px gutters or the 24 px margin at the
//     right; on a phone (no rail's column) the paving is bare under the photographs. It dissolves
//     the same way when 21 April's label is STAND_AT of a screen below the window's foot (held to nothing by the
//     scroll over the last STAND_CAP, however fast the page is flung), so it is gone before that label is on screen;
//     from there on nothing is drawn but the still paving, and nothing answers the pointer.
//
// HOW IT IS DRAWN
//   The fronds are drawn every frame on 2D canvases at the screen's own pixels: the crowd's canvas fills the window,
//   the stand's its lowest STAND_H; each is cut into upright strips of at most 2.5 megapixels, and a frond is painted
//   only into the strips it stands in, and only if any of it is open (not behind a photograph). The colonnade is drawn
//   once at the same density into its own band; the paving once per tile (2.5 megapixels each), with the cloud's light
//   laid on it, the tiles travelling with the page; the sky is a gradient and two fields of cloud moved by the
//   compositor.
//
// HOUSE RULES KEPT
//   Behind the photographs; nothing over one; the pointer does nothing over a photograph. Idle when the page says it
//   is out of view or the tab is hidden, and when nothing on screen moves (the paving alone is moved only by the
//   page). governor.ts tiers: 0 full, 1 to 3 fewer pixels (1.5, 1.25 and 1 to a CSS pixel), 4 the still frame.
//   Reduced motion and phones: the still frame (the fronds leaning in the mean wind, nothing moving, no pointer).
//   Debug: ?t=<seconds> pins the clock (no loop), ?wind=<mph> the mean wind (gusts in the record's proportion),
//   ?photo=<id> the hour, ?tier=0..4, ?palms=off leaves the scene and its ground out of the room. The scroll is the rest of the state (nothing is placed by it, so any page offset
//   is a pinned state). window.__palms: state(), move(x, y), click(x, y), render().
import { governor } from '../../../components/room/governor';
import { makeFrond, pose, paint, rng, BOX, type Frond, type Kind, type Pose } from './_palms-fronds';
import { colonnade, cloudField, cloudCanvas, drawPaving, SKY_CSS, COLONNADE_BAND, PX_PER_M, type Band, type Rect } from './_palms-ground';
import { windAt, MPH, type WindNow } from './_palms-wind';
import type { LightContext, LightHandle } from './_light';
import { romeFronds } from './_rome-fronds';
import { HEAD_SCREENS } from './_rome-head';
import { announce, lite } from './_titles';

/** The way the scene's view looks, degrees clockwise from north: across the square to its northern colonnade. */
export const VIEW_BEARING = 0;
/** A frond's bend at its tip in a steady 10 mph (radians), before its own stiffness. */
const BEND_AT_10_MPH = 0.2;
/** The title scene's track, in screens: the first photograph's top meets the window's foot just after this. (The
 *  fixed scene's, which the lab page still mounts; the room's track is PALMS_TRACK_SCREENS.) */
export const PALMS_SCREENS = 2;
/** The room's track at Jack's window, windows: the head of Rome's shaft, from the opener's foot to Palm Sunday's
 *  first photograph (the sky, the frame of fronds, the stand over the rail: _rome-head.ts, whose HEAD_TRACK_CSS is
 *  the height the page gives it). */
export const PALMS_TRACK_SCREENS = HEAD_SCREENS;
/** The title's stretch, in screens of the track come up from the window's foot (pinned from 0.93 at 2000×1200): it is
 *  readable for half a screen, and gone (TITLE_RAMP) more than half a screen before the first photograph's top. */
export const PALMS_TITLE: [number, number] = [0.88, 1.4];
/** The title comes and goes over this many ms. */
const TITLE_RAMP = 200;
/** The photograph whose minute the scene is blown by: the cardinals, Rome's first. */
export const PALMS_FIRST = 'rome-first-20250413-017';
/** The scene's top edge: soft over this share of the window's height, below its track's top. */
const REVEAL = 0.25;
/** The turn into the ground comes when the first photograph's top has come this far up the window (screens), and
 *  goes back when it is lower again: a dissolve of FADE_MS on the scene's own clock, never a state the scroll holds
 *  half way. */
const TURN_AT = 0.5;
/** The stand goes when 21 April's label is this far below the window's foot (screens), the same way... */
const STAND_AT = 0.25;
/** ...and is held to nothing by the scroll over this last part of that, however fast the page is flung. */
const STAND_CAP = 0.12;
const FADE_MS = 900;
/** How far a crowd frond is fitted to lean either way (radians) and still keep its blades out of the title and the
 *  rail's text: more than the hour's strongest gust bends it, with the pointer's push and a click's burst. */
const CROWD_SWING = 0.5;
/** The paving goes back into the day ground over this share of the window's height, at #rome-street's foot. */
const STONE_FOOT = 0.3;
/** The stand's canvas: the lowest share of the window. */
const STAND_H = 0.36;

const BUDGET_PX = 2.5e6;
const TIER_PX = [2, 1.5, 1.25, 1, 2];
const RAD = Math.PI / 180;
const T0 = 40;
/** The cloud's light on the paving: one repeat, CSS px. */
const LIGHT_TILE = 1500;

export interface PalmsSun {
  /** The photograph's corrected instant: the wind and the cloud are read at it. */
  utc: string;
}
export interface PalmsOptions {
  /** The scene's top edge in the window (CSS px): its track's top. */
  top: () => number;
  /** The first photograph's top in the window (CSS px). */
  first: () => number;
  /** Where the stand stops, in the window (CSS px): 21 April's label (+Infinity for none). */
  stop: () => number;
  /** The paving's foot in the window (CSS px): it has gone back into the day ground there. */
  foot: () => number;
  /** The photograph in view, or null before any is. */
  photo: () => string | null;
  /** The photographs' rectangles in the window (CSS px): nothing answers the pointer there and no frond shows in
   *  the gutters between them. */
  clear: () => Rect[];
  /** The title's box in the window where it is pinned, CSS px: the crowd is composed clear of it. */
  title?: () => Rect | null;
  /** The wind's minute for each photograph of the section (built from _sun-table.ts at page build). */
  suns: Record<string, PalmsSun>;
  /** CSS px from the window's left edge to the photographs' left edge: the rail's column (0 where there is none). */
  rail?: () => number;
  /** The rail's text and instrument as one box in the window (CSS px), or null: no frond stands under it. */
  railText?: () => Rect | null;
  /** False while the scene and its ground are out of view: idle. */
  active?: () => boolean;
  /** True where no room loop reports frame times to the governor (the lab page). */
  reportFrames?: boolean;
}
export interface PalmsHandle {
  canvas: HTMLCanvasElement;
  render: () => void;
  /** The page's boxes have moved: measure again. */
  relayout: () => void;
  move: (x: number, y: number) => void;
  click: (x: number, y: number) => void;
  state: () => Record<string, unknown>;
  /** Whether anything on screen is moving on its own clock (keeps the room's loop running). */
  moving: () => boolean;
  destroy: () => void;
}

interface Item {
  f: Frond;
  /** true: of the low stand along the window's foot (kept under the photographs); false: of the scene's crowd. */
  stand: boolean;
  /** Place across the window, CSS px; length as a share of the window's height. */
  x: number;
  size: number;
  lean: number;
  flex: number;
  om: number;
  ph: number;
  ph2: number;
  lag: number;
  // measured for the window
  L: number;
  // the pointer's push: a spring
  p: number;
  v: number;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function hash1(n: number): number {
  let h = Math.imul(n | 0, 0x9e3779b1);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return ((h >>> 0) % 100000) / 100000;
}
/** Smooth value noise, 0..1. */
function noise(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = hash1(i), b = hash1(i + 1);
  return a + (b - a) * f * f * (3 - 2 * f);
}
/** The gusts: a field travelling toward +x at its own pace, changing as it goes, under slow trains and lulls.
 *  0 in the lulls, 1 at a gust's height; never periodic. */
function gustField(x: number, t: number): number {
  const a = noise(x / 950 - t * 0.38);
  const b = noise(x / 410 - t * 0.83 + 17.3);
  const train = 0.3 + 0.7 * smooth(0.25, 0.75, noise(t * 0.13 + 5.1));
  const g = Math.min(1, Math.max(0, (0.6 * a + 0.4 * b - 0.4) / 0.38));
  return g * g * (3 - 2 * g) * train;
}

export function mountPalms(host: HTMLElement, o: PalmsOptions): PalmsHandle {
  const q = new URLSearchParams(location.search);
  const pinT = q.has('t') ? Number(q.get('t')) : null;
  const pinWind = q.has('wind') ? Math.max(0, Number(q.get('wind'))) : null;
  const pinPhoto = q.get('photo');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gov = governor();
  const still = () => reduced || gov.tier >= 4 || lite(); // a phone: the still

  // --- the layers, back to front ----------------------------------------------------------------------------------
  // reveal: the window below the scene's top edge (it travels with the track's top, soft); inside it, `view` is held
  // still in the window, so nothing inside moves when the edge does
  const box = (parent: HTMLElement, css: string) => {
    const d = document.createElement('div');
    d.setAttribute('aria-hidden', 'true');
    d.style.cssText = css;
    parent.appendChild(d);
    return d;
  };
  const reveal = box(host, 'position:absolute;left:0;top:0;width:100%;overflow:hidden;will-change:transform');
  const view = box(reveal, 'position:absolute;left:0;top:0;width:100%;will-change:transform');
  // the paving's tiles stand in this box, each moved by its own transform (a container moved as one would be a
  // layer as long as the paving: thousands of pixels)
  const paveBox = box(view, 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden');
  // the scene is two boxes that dissolve together: the sky and the colonnade behind the stand, the crowd in front of it
  const sceneBox = box(view, 'position:absolute;left:0;top:0;width:100%;height:100%');
  const skyBox = box(sceneBox, `position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden;background:${SKY_CSS}`);
  const cloudMask = 'mask-image:linear-gradient(#000 0%,#000 52%,transparent 74%);-webkit-mask-image:linear-gradient(#000 0%,#000 52%,transparent 74%)';
  const cloudA = box(skyBox, `position:absolute;left:0;top:0;height:100%;background-repeat:repeat-x;will-change:transform;${cloudMask}`);
  const cloudB = box(skyBox, `position:absolute;left:0;top:0;height:100%;background-repeat:repeat-x;will-change:transform;${cloudMask}`);
  const farBox = box(skyBox, 'position:absolute;left:0;width:100%');
  const standCap = box(view, 'position:absolute;left:0;width:100%');
  const standBox = box(standCap, 'position:absolute;left:0;top:0;width:100%;height:100%');
  const crowdBox = box(view, 'position:absolute;left:0;top:0;width:100%;height:100%');
  // the cloud: a deeper grey and a brighter white over the sky (made once)
  cloudA.style.backgroundImage = `url(${cloudField(512, 256, 3, [158, 168, 184], 0.4, 0.4)})`;
  cloudB.style.backgroundImage = `url(${cloudField(512, 256, 11, [255, 255, 255], 0.45, 0.75)})`;
  // the cloud's uneven light on the paving, still (the dimmer light under thicker cloud)
  const lightField = cloudCanvas(256, 256, 29, [92, 98, 112], 0.36, 0.17);

  let W = 1, H = 1, px = 1;
  interface Tile { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D; x0: number; x1: number; y0: number; used: boolean; dirty: boolean }
  let crowdTiles: Tile[] = [];
  let standTiles: Tile[] = [];
  let far: HTMLCanvasElement | null = null;
  let cloudW = [1, 1];
  // the paving's tiles: canvases reused as the page travels
  let paveH = 300;
  let paveLen = -1;
  const paveTiles = new Map<number, HTMLCanvasElement>();
  const pavePool: HTMLCanvasElement[] = [];
  let items: Item[] = [];

  // --- the stand and the crowd --------------------------------------------------------------------------------------
  const P: Pose = { x: 0, y: 0, L: 0, lean: 0, bend: 0, push: 0, gust: 0, t: 0, lk: 0.85, px: 0, py: 0, pr: 0, pk: 0 };
  const pad = (it: Item) => 0.2 * it.L + 14; // the stem's bare foot stays below the frame
  const TIPS = new Float32Array(1024);
  const mk = (kind: Kind, layer: number, R: () => number, stand: boolean, x: number, sz: number, lean: number, haze?: number): Item => ({
    f: makeFrond(kind, layer, Math.floor(R() * 1e9), haze), stand, x, size: kind === 'olive' ? sz * 0.82 : kind === 'woven' ? sz * 1.08 : sz, lean,
    flex: (kind === 'woven' ? 0.5 : kind === 'olive' ? 0.8 : 1.15) * (0.8 + R() * 0.4),
    om: (5.4 - layer * 1.3) * (0.75 + R() * 0.5), ph: R() * 6.283, ph2: R() * 6.283, lag: layer === 0 ? 1.1 + R() * 0.5 : 0.45 + R() * 0.3,
    L: 0, p: 0, v: 0,
  });

  /** The highest a frond's blades reach at rest and leaning either way by `swing`, above its base: the share of its
   *  length (its tips over the box's x-range only, if a box is given). */
  function reach(it: Item, L: number, swing: number, r: Rect | null, mx: number): number {
    let up = 0;
    for (const k of [-1, -0.5, 0, 0.5, 1]) {
      P.x = it.x; P.y = 0; P.L = L; P.lean = it.lean + k * swing; P.bend = 0; P.push = 0; P.gust = 0; P.t = 0; P.pr = 0;
      const n = pose(it.f, P, TIPS);
      for (let i = 0; i < n; i += 2) {
        if (r && (TIPS[i] < r.left - mx || TIPS[i] > r.right + mx)) continue;
        if (-TIPS[i + 1] > up) up = -TIPS[i + 1];
      }
    }
    return up / L;
  }

  /** Each frond's length for this window, shortened where it would reach a box (the title, the rail's text, the top of
   *  the stand's canvas), and left out where that would make it a stub. */
  function fit(it: Item, boxes: { r: Rect | null; y: number; mx: number }[], swing = 0.3): boolean {
    let L = it.size * H;
    for (let pass = 0; pass < 4; pass++) {
      let worst = 1;
      for (const b of boxes) {
        const up = reach(it, L, swing, b.r, b.mx) * L; // how far above the window's foot plus pad its blades reach
        const room = H + pad({ ...it, L }) - b.y;
        if (up > room && up > 0) worst = Math.min(worst, room / up);
      }
      if (worst >= 1) break;
      L *= worst * 0.98;
    }
    it.L = L;
    return L - (0.2 * L + 14) > 0.07 * H;
  }

  function build(): void {
    const R = rng(20250413);
    items = [];
    const rail = Math.max(0, o.rail?.() ?? 0);
    const title = o.title?.() ?? null;
    const text = o.railText?.() ?? null;
    // the rail's caption grows and shrinks with the photograph in view: keep a margin under the box measured now
    const textBox = text ? { ...text, bottom: text.bottom + 90 } : null;
    const standTop = H * (1 - STAND_H) + 6;
    // the stand: along the whole foot of the window, every frond's base under it; a paler draw than the scene's own,
    // so that the room's dark ink reads on any of its pixels
    const nStand = Math.max(7, Math.round(W / 62));
    for (let i = 0; i < nStand; i++) {
      const kind = (['palm', 'palm', 'olive', 'olive', 'woven', 'woven', 'woven'] as Kind[])[Math.floor(R() * 7)];
      const layer = R() < 0.6 ? 1 : 0;
      const x = -24 + (W + 48) * ((i + 0.12 + R() * 0.76) / nStand);
      let lean = (R() - 0.5) * 0.4;
      if (kind === 'woven') lean *= 0.6; // a plaited palm is held upright
      const it = mk(kind, layer, R, true, x, 0.2 + R() * 0.17, lean, layer === 1 ? 0.42 : 0.5);
      if (fit(it, [{ r: null, y: standTop, mx: 0 }, { r: textBox, y: textBox ? textBox.bottom + 30 : -1e9, mx: 30 }])) items.push(it);
    }
    // the crowd: the scene's own, at full strength (October 4's sizes, colours and numbers: far, middle and near
    // fronds, the near ones crossing the window), standing up from the window's foot across all of it. Clear of the
    // title and the rail's text by where each stands and how long it is: each is fitted so that none of its blades,
    // leaning either way by as much as a gust, a push of the pointer and a click's burst lay it over (CROWD_SWING),
    // reaches into either box. Toward the right, past the title, they stand the full height of the window.
    const wide = W / H / (2000 / 1200);
    const keep = (it: Item) => fit(it, [{ r: title, y: title ? title.bottom + 40 : -1e9, mx: 36 }, { r: textBox, y: textBox ? textBox.bottom + 24 : -1e9, mx: 24 }], CROWD_SWING);
    const add = (layer: number, n: number, kinds: Kind[], size: [number, number], leanMax: number) => {
      for (let i = 0; i < n; i++) {
        const kind = kinds[Math.floor(R() * kinds.length)];
        const fx = -0.03 + 1.06 * ((i + 0.15 + R() * 0.7) / n);
        const sz = size[0] + R() * (size[1] - size[0]);
        let lean = (R() - 0.5) * 2 * leanMax;
        if (layer === 2) lean = (fx < 0.5 ? 1 : -1) * (0.12 + R() * leanMax); // the near ones cross the window
        if (kind === 'woven') lean *= 0.6; // a plaited palm is held upright
        const it = mk(kind, layer, R, false, fx * W, sz, lean);
        if (keep(it)) items.push(it);
      }
    };
    add(0, Math.round(34 * wide), ['palm', 'palm', 'olive', 'olive', 'woven', 'woven', 'woven'], [0.48, 0.7], 0.16);
    add(1, Math.round(19 * wide), ['palm', 'palm', 'olive', 'woven', 'woven', 'woven'], [0.74, 1.06], 0.2);
    add(2, Math.round(10 * wide), ['palm', 'palm', 'palm', 'olive', 'woven', 'woven'], [1.18, 1.56], 0.34);
    // painted back to front: the far crowd, the nearer crowd, then the stand
    items.sort((a, b) => (a.stand === b.stand ? a.f.layer - b.f.layer : a.stand ? 1 : -1));
  }

  function strips(parent: HTMLElement, y0: number, h: number): Tile[] {
    const n = Math.max(1, Math.ceil((W * h * px * px) / BUDGET_PX));
    const hpx = Math.round(h * px);
    const out: Tile[] = [];
    for (let i = 0; i < n; i++) {
      const a = Math.round((i * W * px) / n), b = Math.round(((i + 1) * W * px) / n);
      const c = document.createElement('canvas');
      c.width = b - a;
      c.height = hpx;
      c.setAttribute('aria-hidden', 'true');
      c.style.cssText = `position:absolute;left:${a / px}px;top:0;width:${(b - a) / px}px;height:${hpx / px}px;display:block`;
      parent.appendChild(c);
      out.push({ c, ctx: c.getContext('2d')!, x0: a / px, x1: b / px, y0, used: false, dirty: false });
    }
    return out;
  }

  function resize(): void {
    W = Math.max(1, host.clientWidth);
    H = Math.max(1, host.clientHeight);
    const dpr = Math.min(2, devicePixelRatio || 1);
    px = Math.min(dpr, TIER_PX[Math.min(4, gov.tier)]);
    const R = REVEAL * H;
    reveal.style.height = `${H + R}px`;
    reveal.style.maskImage = reveal.style.webkitMaskImage = `linear-gradient(transparent 0, #000 ${R}px)`;
    view.style.height = `${H}px`;
    // the fronds' strips
    for (const t of [...crowdTiles, ...standTiles]) t.c.remove();
    crowdTiles = strips(crowdBox, 0, H);
    const sh = Math.round(STAND_H * H);
    standCap.style.top = `${H - sh}px`;
    standCap.style.height = `${sh}px`;
    standTiles = strips(standBox, H - sh, sh);
    // the colonnade, once, in its band
    far?.remove();
    const bandH = (COLONNADE_BAND[1] - COLONNADE_BAND[0]) * H;
    far = colonnade(W, H, Math.min(px, Math.sqrt(BUDGET_PX / (W * bandH))));
    far.style.cssText = 'display:block;width:100%;height:100%';
    farBox.style.top = `${COLONNADE_BAND[0] * H}px`;
    farBox.style.height = `${bandH}px`;
    farBox.appendChild(far);
    // the cloud fields: wider than the window by one repeat, so a drift of one repeat comes back to the start
    cloudW = [Math.max(1400, W * 1.15), Math.max(1900, W * 1.6)];
    [cloudA, cloudB].forEach((el, i) => {
      el.style.width = `${W + cloudW[i]}px`;
      el.style.backgroundSize = `${cloudW[i]}px ${Math.round(H * 0.78)}px`;
    });
    // the paving's tiles
    for (const c of paveTiles.values()) c.remove();
    for (const c of pavePool) c.remove();
    paveTiles.clear();
    pavePool.length = 0;
    paveH = Math.max(120, Math.floor(BUDGET_PX / (W * px * px)));
    build();
  }

  // --- the wind, eased toward the photograph in view -----------------------------------------------------------------
  const now: WindNow = { speed: 0, gust: 0, from: 0, cloud: 1 };
  let aimed = '';
  function aim(dt: number): void {
    const id = pinPhoto && o.suns[pinPhoto] ? pinPhoto : (o.photo() ?? PALMS_FIRST);
    const s = o.suns[id] ?? o.suns[PALMS_FIRST];
    if (!s) return;
    const w = windAt(s.utc);
    const k = aimed === '' ? 1 : 1 - Math.exp(-dt / 0.9);
    aimed = id;
    now.speed += (w.speed - now.speed) * k;
    now.gust += (w.gust - now.gust) * k;
    now.from += ((((w.from - now.from + 540) % 360) - 180)) * k;
    now.cloud += (w.cloud - now.cloud) * k;
  }

  // --- what is on screen ------------------------------------------------------------------------------------------
  // the turn and the stand's going: each a state with the moment it last changed; the dissolve itself is the
  // compositor's (a CSS transition on the box's opacity), so it runs on the same clock in the still frame
  let turned: boolean | null = null, turnedAt = -1e9;
  let standing: boolean | null = null, standAt = -1e9;
  let standK = 0, top = 0, lastTop = NaN;
  const fading = (at: number) => performance.now() - at < FADE_MS + 80;
  const sceneOn = () => (turned === false || fading(turnedAt)) && top < H;
  const standOn = () => (standing === true || fading(standAt)) && standK > 0 && top < H;
  let settle = 0;
  /** Change a state; the first time, or when the page has jumped here (more than a screen since the last frame), at
   *  once; else over FADE_MS. */
  const flip = (el: HTMLElement, show: boolean, was: boolean | null): number => {
    const fade = was !== null && !document.hidden && Math.abs(top - lastTop) < H;
    el.style.transition = fade ? `opacity ${FADE_MS}ms ease` : 'none';
    el.style.opacity = show ? '1' : '0';
    // the box is let go (display) once the dissolve is done, which the loop may not be there to see
    clearTimeout(settle);
    settle = window.setTimeout(render, FADE_MS + 120);
    return fade ? performance.now() : -1e9;
  };
  const moving = () => !still() && pinT === null && (sceneOn() || standOn());

  // --- the pointer ------------------------------------------------------------------------------------------------
  const ptr = { x: 0, y: 0, k: 0, on: false, at: 0 };
  const bursts: { x: number; y: number; t: number }[] = [];
  const overPhoto = (x: number, y: number) => o.clear().some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
  /** Where the pointer may stir the fronds: under the scene's top edge, off the photographs, while any stand. */
  const answers = (x: number, y: number) => moving() && y > top && !overPhoto(x, y);
  const move = (x: number, y: number) => {
    if (still() || pinT !== null || !live()) return;
    ptr.on = answers(x, y);
    if (ptr.on) { ptr.x = x; ptr.y = y; ptr.at = clock(); }
    wake();
  };
  const click = (x: number, y: number) => {
    if (still() || pinT !== null || !live() || !answers(x, y)) return;
    bursts.push({ x, y, t: clock() });
    if (bursts.length > 4) bursts.shift();
    wake();
  };
  const onMove = (e: PointerEvent) => move(e.clientX, e.clientY);
  const onLeave = () => { ptr.on = false; };
  const onClick = (e: MouseEvent) => {
    const t = e.target as Element | null;
    if (t && t.closest('a, button, summary, input, [data-photo]')) return;
    click(e.clientX, e.clientY);
  };

  // --- the paving ---------------------------------------------------------------------------------------------------
  const paveBands = (): Band[] => {
    const rail = o.rail?.() ?? 0;
    return [
      { c: rail * 0.42 - 40, slope: 0.17, width: 0.62 * PX_PER_M },
      { c: rail * 0.42 + 0.62 * W - 500, slope: 0.23, width: 0.62 * PX_PER_M },
    ];
  };
  /** Lay the tiles the window shows: the paving's top at `y` px down the window, `len` px long. */
  function pave(y: number, len: number): void {
    if (Math.abs(len - paveLen) > 1) {
      // the paving's length has changed (a photograph above its foot has loaded): its foot is drawn again
      for (const [k, c] of paveTiles) { paveTiles.delete(k); c.style.display = 'none'; pavePool.push(c); }
      paveLen = len;
    }
    const last = Math.floor((len - 1) / paveH);
    const k0 = Math.max(0, Math.floor(-y / paveH)), k1 = Math.min(last, Math.floor((H - y) / paveH));
    for (const [k, c] of paveTiles) if (k < k0 - 1 || k > k1 + 1) { paveTiles.delete(k); c.style.display = 'none'; pavePool.push(c); }
    for (let k = k0; k <= k1; k++) {
      if (paveTiles.has(k)) continue;
      let c = pavePool.pop();
      if (!c) {
        c = document.createElement('canvas');
        c.width = Math.round(W * px);
        c.height = Math.round(paveH * px);
        c.setAttribute('aria-hidden', 'true');
        paveBox.appendChild(c);
      }
      c.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${paveH}px;display:block;will-change:transform`;
      c.dataset.k = String(k);
      const g = c.getContext('2d')!;
      const a = k * paveH, b = Math.min(len, (k + 1) * paveH);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, c.width, c.height);
      g.setTransform(px, 0, 0, px, 0, -a * px);
      drawPaving(g, W, a, b, 0, paveBands());
      // the cloud's light, still, laid in the paving's own frame so the tiles meet
      const pat = g.createPattern(lightField, 'repeat');
      if (pat) {
        pat.setTransform(new DOMMatrix().scale(LIGHT_TILE / lightField.width));
        g.fillStyle = pat;
        g.fillRect(0, a, W, b - a);
      }
      // the foot: back into the day ground
      const F = STONE_FOOT * H;
      if (b > len - F) {
        g.save();
        g.globalCompositeOperation = 'destination-out';
        const gr = g.createLinearGradient(0, len - F, 0, len);
        gr.addColorStop(0, 'rgba(0,0,0,0)');
        gr.addColorStop(1, 'rgba(0,0,0,1)');
        g.fillStyle = gr;
        g.fillRect(0, Math.max(a, len - F), W, b - Math.max(a, len - F));
        g.restore();
      }
      paveTiles.set(k, c);
    }
  }

  // --- one frame --------------------------------------------------------------------------------------------------
  const start = performance.now();
  const clock = () => (pinT !== null ? pinT : still() ? T0 : T0 + (performance.now() - start) / 1000);
  let last = 0;
  let frames = 0;
  let painted = 0;
  const set = (el: HTMLElement, prop: 'opacity' | 'transform' | 'display', v: string) => { if (el.style[prop] !== v) el.style[prop] = v; };

  function draw(): void {
    // the host is not laid out while it is out of view: measure when it first is, and whenever it changes
    if (host.clientWidth > 0 && (host.clientWidth !== W || host.clientHeight !== H)) resize();
    if (W < 2) return;
    const t = clock();
    const dt = last ? Math.min(0.05, Math.max(0, t - last)) : 0.016;
    last = t;
    aim(pinT !== null || still() ? 10 : dt);
    frames++;

    top = o.top();
    const first = o.first(), stop = o.stop(), foot = o.foot();
    const turn = (H - first) / H > TURN_AT;
    if (turn !== turned) { flip(crowdBox, !turn, turned); turnedAt = flip(sceneBox, !turn, turned); turned = turn; }
    const stand = stop - H > STAND_AT * H;
    if (stand !== standing) { standAt = flip(standBox, stand, standing); standing = stand; }
    standK = smooth(0, STAND_CAP * H, stop - H);
    lastTop = top;

    // --- the scene's top edge travels with the track; what is inside stays still in the window
    const ty = Math.min(H + 1, Math.max(-REVEAL * H, top));
    set(reveal, 'transform', `translate3d(0,${ty.toFixed(1)}px,0)`);
    set(view, 'transform', `translate3d(0,${(-ty).toFixed(1)}px,0)`);

    // --- behind: the sky and the colonnade, fading where they stand at the turn
    set(sceneBox, 'display', sceneOn() ? '' : 'none');
    set(crowdBox, 'display', sceneOn() ? '' : 'none');
    // the wind on the screen: the view looks along VIEW_BEARING; `lat` of it blows to the right, `away` from the viewer
    const to = (now.from + 180 - VIEW_BEARING) * RAD;
    const lat = Math.sin(to), away = Math.cos(to);
    if (sceneOn()) {
      // the cloud drifts the way the wind blew, as the view has it: mostly away, a little to the left
      const drift = lat * 26;
      set(cloudA, 'transform', `translate3d(${(-(((t * -drift) % cloudW[0]) + cloudW[0]) % cloudW[0]).toFixed(1)}px,0,0)`);
      set(cloudB, 'transform', `translate3d(${(-(((t * -drift * 1.7 + 700) % cloudW[1]) + cloudW[1]) % cloudW[1]).toFixed(1)}px,0,0)`);
    }
    // --- the paving, travelling with the page from the track's top to #rome-street's foot (under the sky until the turn)
    const paveOn = top < H && foot > 0;
    set(paveBox, 'display', paveOn && (turned || fading(turnedAt)) ? '' : 'none');
    if (paveOn) {
      pave(top, foot - top);
      for (const [k, c] of paveTiles) set(c, 'transform', `translate3d(0,${(top + k * paveH).toFixed(1)}px,0)`);
    }

    // --- the fronds
    const mph = pinWind !== null ? pinWind : now.speed * MPH;
    const gustMph = pinWind !== null ? pinWind * (now.speed > 0.05 ? now.gust / now.speed : 1) : now.gust * MPH;
    const bendAt = (v: number) => BEND_AT_10_MPH * (Math.max(0, v) / 10) ** 1.5;
    const dir = lat >= 0 ? 1 : -1;
    P.t = t;
    // the overcast flattens the light: under full cloud a surface's tone follows the sky a little less than under a broken one
    P.lk = 1 - 0.15 * now.cloud;
    // where they may show: the rail's column, and across the window where no row of photographs is (a 12 px gutter is
    // not open; the 24 px margin at the right is not either); with no photograph on screen, all of it
    const rail = o.rail?.() ?? 0;
    const pads = 13;
    const spans = o.clear().filter((r) => r.bottom > 0 && r.top < H).map((r) => [r.top - pads, r.bottom + pads]).sort((a, b) => a[0] - b[0]);
    const open: [number, number, number, number][] = [];
    if (spans.length) {
      if (rail > 0) open.push([0, 0, rail, H]);
      let y = 0;
      for (const [a, b] of spans) {
        const from = y === 0 ? 0 : y - pads;
        if (a > y && a + pads > from) open.push([0, from, W, a + pads - from]);
        y = Math.max(y, b);
      }
      if (y < H) { const from = y === 0 ? 0 : y - pads; open.push([0, from, W, H - from]); }
    } else open.push([0, 0, W, H]);

    for (const tl of [...crowdTiles, ...standTiles]) tl.used = false;
    // after the turn the stand shows in the rail's column only: across the column it would show its tips in the gaps
    // between rows, touching the photographs' edges (when the turn comes, the first photograph already hides the
    // stand's part in the column, so it goes unseen)
    const railOnly: [number, number, number, number][] = rail > 0 ? [[0, 0, rail, H]] : [];
    let clip = open;
    const begin = (tl: Tile) => {
      const g = tl.ctx;
      if (!tl.used) {
        tl.used = true;
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, tl.c.width, tl.c.height);
        tl.dirty = true;
        g.save();
        g.setTransform(px, 0, 0, px, -tl.x0 * px, -tl.y0 * px);
        g.beginPath();
        for (const [x, y, w, h] of clip) g.rect(x, y, w, h);
        g.clip();
      }
    };
    // the pointer's hold eases in and out
    const want = ptr.on && t - ptr.at < 2.5 ? 1 : 0;
    ptr.k += (want - ptr.k) * (1 - Math.exp(-dt / (want ? 0.12 : 0.5)));
    P.px = ptr.x; P.py = ptr.y; P.pk = ptr.k;
    while (bursts.length && t - bursts[0].t > 6) bursts.shift();
    painted = 0;
    const isOpen = (l: number, tp: number, r: number, b: number) => clip.some(([x, y, w, h]) => r > x && l < x + w && b > y && tp < y + h);

    /** Blow one frond at its place and paint it into the strips it stands in. */
    const one = (it: Item, tiles: Tile[]) => {
      const baseY = H + pad(it);
      // the wind at this frond, a moment later the further off it stands
      const g0 = gustField(it.x * dir, t - it.lag);
      let g = g0;
      let burst = 0;
      for (const b of bursts) {
        const age = t - b.t;
        const d = Math.hypot(it.x - b.x, baseY - 0.55 * it.L - b.y);
        const z = (d - 1250 * age) / 300;
        const pulse = Math.exp(-z * z) * Math.exp(-age / 1.7) / (1 + d / 1400);
        burst += (it.x >= b.x ? 1 : -1) * pulse;
        g = Math.min(1.4, g + pulse);
      }
      const w = mph + (gustMph - mph) * g0;
      const steady = bendAt(w);
      const osc = bendAt(mph) * 0.42 * (0.4 + g0) * (0.7 * Math.sin(it.om * t + it.ph) + 0.3 * Math.sin(it.om * 1.73 * t + it.ph2)) + 0.005 * Math.sin(0.5 * t + it.ph);
      // the pointer parts them: a spring toward the push, so they close behind it a little past upright
      let target = 0;
      if (ptr.k > 0.01 && ptr.y > baseY - it.L * 1.05 && ptr.y < baseY) {
        const xr = it.x + Math.sin(it.lean) * (baseY - ptr.y);
        const R = 70 + 0.16 * it.L;
        const dx = xr - ptr.x;
        if (Math.abs(dx) < R) target = (dx >= 0 ? 1 : -1) * 0.3 * (1 - Math.abs(dx) / R) ** 2 * ptr.k * Math.min(1, (baseY - ptr.y) / (0.3 * it.L));
      }
      if (still() || pinT !== null) { it.p = 0; it.v = 0; }
      else { it.v += (46 * (target - it.p) - 5.5 * it.v) * dt; it.p += it.v * dt; }
      P.x = it.x; P.y = baseY; P.L = it.L * (1 - 0.1 * Math.min(1, Math.abs(away) * steady * it.flex * 2.2));
      P.lean = it.lean;
      P.bend = (lat * steady + osc + burst * 0.5) * it.flex;
      P.push = it.p;
      P.gust = g;
      P.pr = ptr.k > 0.01 ? 90 + 0.1 * it.L : 0;
      pose(it.f, P);
      const l = BOX.left - 4, r = BOX.right + 4;
      if (!isOpen(l, BOX.top - 4, r, H)) return;
      for (const tl of tiles) {
        if (r < tl.x0 || l > tl.x1) continue;
        begin(tl);
        paint(tl.ctx, it.f, P, px);
        painted++;
      }
    };

    if (sceneOn()) for (const it of items) if (!it.stand) one(it, crowdTiles);
    set(standCap, 'display', standOn() ? '' : 'none');
    set(standCap, 'opacity', standK.toFixed(3));
    clip = turned ? railOnly : open;
    if (standOn() && clip.length) for (const it of items) if (it.stand) one(it, standTiles);
    // a strip that held fronds last frame and holds none now is wiped once
    for (const tl of [...crowdTiles, ...standTiles]) {
      if (tl.used) tl.ctx.restore();
      else if (tl.dirty) {
        tl.ctx.setTransform(1, 0, 0, 1, 0, 0);
        tl.ctx.clearRect(0, 0, tl.c.width, tl.c.height);
        tl.dirty = false;
      }
    }
  }

  // --- the loop: only while something on screen moves; the governor hears every frame -------------------------------
  let raf = 0;
  let prev = 0;
  const live = () => !document.hidden && (o.active?.() ?? true);
  function tick(ts: number): void {
    raf = 0;
    if (!live()) { prev = 0; return; }
    if (o.reportFrames && prev) gov.frame(ts - prev, ts);
    prev = ts;
    draw();
    if (moving()) raf = requestAnimationFrame(tick);
  }
  function wake(): void {
    if (!raf && live()) raf = requestAnimationFrame(tick);
  }
  const render = () => { if (!raf) { prev = 0; if (live()) draw(); if (moving()) wake(); } };
  // the page moving is the only thing that changes a still (and the paving's place once the fronds have gone): draw
  // at once; while the fronds move, the loop draws
  const onScroll = () => { if (raf) return; if (live()) draw(); if (moving()) wake(); };
  const onResize = () => { resize(); render(); };
  const onVis = () => { prev = 0; wake(); };
  gov.onChange(() => { resize(); render(); });
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVis);
  if (!reduced) {
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener('click', onClick);
    document.documentElement.addEventListener('pointerleave', onLeave);
  }
  resize();
  if (live()) draw();
  wake();

  return {
    canvas: crowdTiles[0].c,
    render,
    relayout: () => { build(); render(); },
    move,
    click,
    moving: () => live() && moving(),
    state: () => ({
      megapixels: [...crowdTiles, ...standTiles].map((t) => (t.c.width * t.c.height) / 1e6).concat(far ? [(far.width * far.height) / 1e6] : [], [...paveTiles.values()].map((c) => (c.width * c.height) / 1e6)),
      pxPerCss: px, tier: gov.tier, still: still(), crowd: items.filter((i) => !i.stand).length, stand: items.filter((i) => i.stand).length, painted, frames,
      turned, standing, standK, top, photo: aimed, mph: pinWind ?? now.speed * MPH, gustMph: now.gust * MPH, from: now.from, cloud: now.cloud, running: raf !== 0,
    }),
    destroy: () => {
      cancelAnimationFrame(raf);
      clearTimeout(settle);
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
      removeEventListener('pointermove', onMove);
      removeEventListener('click', onClick);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      reveal.remove();
    },
  };
}

// ---- in the room ------------------------------------------------------------------------------------------------------

/**
 * In the room (_light.ts), since October 7, 2026: the fronds standing in the page (_rome-fronds.ts), over Rome's
 * world (_rome-shaft.ts). The scene fixed to the window (mountPalms above: its reveal box, its CSS sky, the
 * line-drawn colonnade, the dissolve, the paving's tiles and the stand pinned in the rail) is off the page; it is
 * kept whole here for the lab page, /lab/holy-cities-palms, and fixedPalmsGround below is how the room mounted it.
 */
export function palmsGround(ctx: LightContext): LightHandle {
  return romeFronds(ctx);
}

/**
 * Rome's scene and ground as the room had them until October 7, 2026: the palms in their track (the whole of
 * #vatican), then the paving behind every photograph of Rome to the foot of #rome-street, the stand at the window's
 * foot to 21 April's label. Not mounted anywhere now.
 */
export function fixedPalmsGround(ctx: LightContext): LightHandle {
  const track = ctx.room.querySelector<HTMLElement>('[data-hc-passage="palms"]');
  const april = ctx.section('april-21');
  const street = ctx.section('rome-street');
  const none: LightHandle = { relayout() {}, destroy() {} };
  if (!track || !street || new URLSearchParams(location.search).get('palms') === 'off') return none;
  const title = track.querySelector<HTMLElement>('[data-hc-title]');
  // its opacity is _titles.ts's; its hold on a fling ends at the end of its stretch, and at once after a click
  let dismissed = false;
  const said = announce(title, { ramp: TITLE_RAMP, until: () => (dismissed ? -Infinity : geo.top + (PALMS_TITLE[1] + 0.08 - 1) * geo.vh) });
  const column = ctx.room.querySelector<HTMLElement>('.scroll');
  const stopEl = april?.querySelector<HTMLElement>('.visit__label') ?? april;
  const SECTIONS = ['palm-sunday', 'st-peters-dome', 'april-21', 'rome-street'];
  let suns: Record<string, PalmsSun> = {};
  try { suns = JSON.parse(title?.dataset.suns ?? '{}'); } catch { /* the wind is then the first photograph's hour */ }

  // the page's boxes, read when they move and never in a frame
  let geo = { top: 0, G: PALMS_SCREENS, first: 0, stop: Infinity, foot: 0, rail: 0, photos: [] as Rect[], title: null as Rect | null, railText: null as Rect | null, vh: 1 };
  const read = () => {
    const vh = window.innerHeight;
    const tr = ctx.doc(track);
    const col = column ? ctx.doc(column) : { left: 0, right: window.innerWidth, top: 0, bottom: 0 };
    const photos = ctx.photos(...SECTIONS);
    const firstEl = ctx.photo(PALMS_FIRST);
    const desk = col.left - window.scrollX > 200;
    const text = ctx.railText();
    let tb: Rect | null = null;
    if (title) {
      // where the title stands while it is pinned: its own box at its sticky place
      const r = title.getBoundingClientRect();
      const top = parseFloat(getComputedStyle(title).top) || 0;
      tb = { left: r.left, right: r.right, top, bottom: top + r.height };
    }
    geo = {
      top: tr.top,
      G: (tr.bottom - tr.top) / vh,
      first: firstEl ? ctx.doc(firstEl).top : tr.bottom,
      stop: stopEl ? ctx.doc(stopEl).top : Infinity,
      foot: ctx.doc(street).bottom,
      rail: desk ? Math.min(...photos.map((r) => r.left), col.left + 24) - window.scrollX : 0,
      photos,
      title: tb,
      railText: text.length ? { left: Math.min(...text.map((r) => r.left)), top: Math.min(...text.map((r) => r.top)), right: Math.max(...text.map((r) => r.right)), bottom: Math.max(...text.map((r) => r.bottom)) } : null,
      vh,
    };
  };
  read();
  // the page's offset, read once per frame (in sync, before the scene writes anything): reading it after a write would
  // make the browser lay the page out again, and the photographs' rectangles read it forty times a frame
  let X = window.scrollX, Y = window.scrollY;
  const screens = () => (Y + geo.vh - geo.top) / geo.vh;
  let on = false;
  const sync = () => {
    X = window.scrollX;
    Y = window.scrollY;
    const y = Y;
    const now = y + geo.vh > geo.top && y < geo.foot;
    if (now !== on) {
      on = now;
      ctx.host.style.display = on ? '' : 'none';
    }
    const s = screens();
    // the scene is on screen until its track has gone below the window or the turn has come (TURN_AT): a click's
    // dismissal lasts as long as that
    const scene = on && s > 0 && geo.first - y >= (1 - TURN_AT) * geo.vh;
    if (!scene) dismissed = false;
    said.say(scene && !dismissed && s >= PALMS_TITLE[0] && s <= PALMS_TITLE[1] ? 1 : 0);
  };
  // a click in the scene (the gust; anywhere under the track's top, not on a link, a control or a photograph) takes the
  // title away; under reduced motion and on a touch screen too, where no gust answers it
  const onClick = (e: MouseEvent) => {
    const t = e.target as Element | null;
    if (t && t.closest('a, button, summary, input, [data-photo]')) return;
    sync();
    if (dismissed || e.clientY < geo.top - Y || !(on && screens() > 0 && geo.first - Y >= (1 - TURN_AT) * geo.vh)) return;
    dismissed = true;
    sync();
  };
  window.addEventListener('click', onClick);
  ctx.host.style.display = 'none';
  const win = (r: Rect): Rect => ({ left: r.left - X, top: r.top - Y, right: r.right - X, bottom: r.bottom - Y });
  const palms = mountPalms(ctx.host, {
    top: () => geo.top - Y,
    first: () => geo.first - Y,
    stop: () => geo.stop - Y,
    foot: () => geo.foot - Y,
    photo: () => (ctx.room.dataset.active && suns[ctx.room.dataset.active] ? ctx.room.dataset.active : null),
    clear: () => geo.photos.map(win).filter((r) => r.bottom > -geo.vh && r.top < 2 * geo.vh),
    title: () => geo.title,
    suns,
    rail: () => geo.rail,
    railText: () => geo.railText,
    active: () => { sync(); return on; },
  });
  (window as unknown as { __palms?: PalmsHandle }).__palms = palms;
  const onScroll = () => sync();
  window.addEventListener('scroll', onScroll, { passive: true });
  sync();
  return {
    relayout() { read(); sync(); palms.relayout(); },
    onScreen: () => on && palms.moving(),
    destroy() { window.removeEventListener('scroll', onScroll); window.removeEventListener('click', onClick); palms.destroy(); },
  };
}
