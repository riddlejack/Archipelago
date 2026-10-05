// Palm Sunday: the passage into the section (raised palms and olive branches coming up across the window in that
// morning's wind, the overcast sky and Bernini's colonnade behind them) and the section's living ground (the square's
// paving under the cloud's drifting brightness, fronds moving in the rail column and in the bands between rows).
// Mounted in the room by palmsGround() (one line in _light.ts) and on the lab page, /lab/holy-cities-palms, by
// mountPalms(). The fronds: _palms-fronds.ts. The sky, the colonnade and the paving: _palms-ground.ts. The wind:
// _palms-wind.ts.
//
// WHAT IS DRAWN FROM WHAT
//   What is carried. Plain palm fronds, plaited straw-yellow palms and olive branches, each after Jack's frames of
//     13 April 2025 (rome-first-20250413-002, -006, -007, -010) and in colours sampled from them. They rise from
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
//     whole sky (a surface turned up is paler, one turned down deeper). On the paving the cloud's brightness drifts
//     slowly the way the wind blew (drawn: the record gives cover, not the cloud's shapes or its speed). The sundial
//     in the rail still shows the computed sun: it was there, behind the cloud.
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
// THE PASSAGE, by s = how far the top of its track has come up from the foot of the window, in screens (G: the
//   track's length, PALMS_SCREENS):
//   0 to 0.75    the first fronds come up from the window's foot under the last of the section above (in the room the
//                Wall's stone is paling into the day over exactly this stretch, _wall.ts WASH); the sky and the
//                colonnade come in behind them as the stone goes. No frond stands above the track's own top.
//   0.75         the stone has gone: the fronds hold the lower third and more
//   1.15 to 1.85 the title's stretch: the fronds under the title's box hold below it, the sky open behind the words
//   1.95 to 2.4  those rise too: the window is full, and nothing is over the scene from here
//   G - 0.6      the scene is let go: sky and colonnade travel up with the page, the paving comes up under them, the
//                fronds lower (the middle first) and lean out to the sides; the rail's stay, low
//   G            the first photograph's top meets the window's foot
//   Scroll only decides how far each frond has risen; sway, tremble, gusts and the cloud run on the scene's own clock.
//
// HOW IT IS DRAWN
//   The fronds are drawn every frame on 2D canvases at the screen's own pixels: the window is cut into upright strips
//   of at most 2.5 megapixels each (four at 2000×1200 on a 2x screen, 1000×2400 canvas pixels each: 2 to a CSS pixel),
//   and a frond is painted only into the strips it stands in. A strip with nothing in it is not touched. The colonnade
//   is drawn once at the same density into its own band; the paving once per tile (2.5 megapixels each, travelling with
//   the page); the sky is a gradient and two fields of cloud moved by the compositor, the cloud's brightness on the
//   paving a third.
//
// HOUSE RULES KEPT
//   Behind the photographs; fronds are drawn only in the rail column and in open bands of ground, never in the
//   gutters between photographs; the pointer does nothing over a photograph. No frond stands under the rail's text or
//   the title (each is held below them by its own leaflets' reach). Idle when the page says it is out of view or the
//   tab is hidden. governor.ts tiers: 0 full, 1 to 3 fewer pixels (1.5, 1.25 and 1 to a CSS pixel), 4 the still
//   frame. Reduced motion: the still frame (the fronds leaning in the mean wind, placed by scroll, nothing moving, no
//   pointer).
//   Debug: ?p=0..1 pins the passage (0 its start, 1 the photographs arrived), ?t=<seconds> the clock (no loop),
//   ?wind=<mph> the mean wind (gusts in the record's proportion), ?photo=<id> the hour, ?tier=0..4.
//   window.__palms: state(), move(x, y), click(x, y), render().
import { governor } from '../../../components/room/governor';
import { makeFrond, pose, paint, rng, BOX, type Frond, type Kind, type Pose } from './_palms-fronds';
import { colonnade, cloudField, drawPaving, SKY_CSS, COLONNADE_BAND, PX_PER_M, type Band, type Rect } from './_palms-ground';
import { windAt, MPH, type WindNow } from './_palms-wind';
import type { LightContext, LightHandle } from './_light';
import { announce, lite } from './_titles';

/** The way the passage's view looks, degrees clockwise from north: across the square to its northern colonnade. */
export const VIEW_BEARING = 0;
/** A frond's bend at its tip in a steady 10 mph (radians), before its own stiffness. */
const BEND_AT_10_MPH = 0.2;
/** The track's length in screens: the first photograph's top meets the window's foot at this s. */
export const PALMS_SCREENS = 4.1;
/** The scene is let go this many screens before the photographs come. */
const RELEASE_BEFORE = 0.6;
/** The title's stretch, in screens (the page shows its title between these). */
export const PALMS_TITLE: [number, number] = [1.15, 1.85];
/** The photograph whose minute the passage is blown by: the cardinals, the section's first. */
export const PALMS_FIRST = 'rome-first-20250413-007';
/** The ground is let go under the dome's way in (_shafts.ts), which has closed its dark over the window by then: it
 *  fades from the section's foot 0.78 of a screen above the window's middle to 0.88 above it (1.28 to 1.38 screens of
 *  that passage), and is idle after. */
const FOOT_FADE: [number, number] = [0.78, 0.88];

const BUDGET_PX = 2.5e6;
const TIER_PX = [2, 1.5, 1.25, 1, 2];
/** The paving comes in over this share of the window's height, under the colonnade's foot. */
const PAVE_FADE = 0.3;
const RAD = Math.PI / 180;
const T0 = 40;

export interface PalmsSun {
  /** The photograph's corrected instant: the wind and the cloud are read at it. */
  utc: string;
  azimuth?: number;
  altitude?: number;
}
export interface PalmsOptions {
  /** How far the top of the passage's track has come up from the foot of the window, in screens. */
  screens: () => number;
  /** The track's length in screens (default PALMS_SCREENS). */
  length?: () => number;
  /** The photograph in view, or null before any is. */
  photo: () => string | null;
  /** The photographs' rectangles in the window (CSS px): nothing answers the pointer there and no frond stands in
   *  the gutters between them. */
  clear: () => Rect[];
  /** The title's box in the window while it shows, CSS px: the fronds under it hold below it for its stretch. */
  title?: () => Rect | null;
  /** How much of the title is on screen now, 0 to 1, where it may stay longer than its stretch (_titles.ts): the fronds hold below it for as long. */
  titleShown?: () => number;
  /** The wind's minute for each photograph of the section (built from _sun-table.ts at page build). */
  suns: Record<string, PalmsSun>;
  /** CSS px from the window's left edge to the photographs' left edge: the rail's column, where fronds may stand
   *  beside the photographs (they pass behind the photographs' edge). */
  rail?: () => number;
  /** The rail's text and instrument as one box in the window (CSS px), or null: no frond stands under it. */
  railText?: () => Rect | null;
  /** The open bands of ground between rows of photographs, in page order, in the window (CSS px): fronds stand in each. */
  bands?: () => Rect[];
  /** 0, then to 1 as the section's foot leaves: the whole ground fades. */
  foot?: () => number;
  /** False while the section is out of view: the scene idles. */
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
  destroy: () => void;
}

interface Item {
  f: Frond;
  /** -1: of the crowd, rising from the window's foot; else the band it stands in. */
  band: number;
  /** Place across the window (crowd: a fraction of its width; band: CSS px), length against the window's (or the band's) height. */
  fx: number;
  size: number;
  lean: number;
  flex: number;
  om: number;
  ph: number;
  ph2: number;
  lag: number;
  riseAt: number;
  /** Stays after the passage, lowered until its top is this share of the window's height from the top (-1: leaves). */
  stay: number;
  // measured for the window
  x: number;
  L: number;
  top: number;
  /** Its blades' tips at rest and leaning out, relative to its base (x, y pairs): what it must keep clear of text. */
  tips: Float32Array;
  nt: number;
  /** How far it is held down to keep clear of the rail's text. */
  hold: number;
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
  const pinP = q.has('p') ? Math.min(1.4, Math.max(-0.2, Number(q.get('p')))) : null;
  const pinT = q.has('t') ? Number(q.get('t')) : null;
  const pinWind = q.has('wind') ? Math.max(0, Number(q.get('wind'))) : null;
  const pinPhoto = q.get('photo');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gov = governor();
  const still = () => reduced || gov.tier >= 4 || lite(); // a phone: the still (the fronds as the page has raised them)

  // --- the layers, back to front ----------------------------------------------------------------------------------
  const box = (parent: HTMLElement, css: string) => {
    const d = document.createElement('div');
    d.setAttribute('aria-hidden', 'true');
    d.style.cssText = css;
    parent.appendChild(d);
    return d;
  };
  const skyBox = box(host, `position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden;background:${SKY_CSS};opacity:0;will-change:transform,opacity`);
  const cloudMask = 'mask-image:linear-gradient(#000 0%,#000 52%,transparent 74%);-webkit-mask-image:linear-gradient(#000 0%,#000 52%,transparent 74%)';
  const cloudA = box(skyBox, `position:absolute;left:0;top:0;height:100%;background-repeat:repeat-x;will-change:transform;${cloudMask}`);
  const cloudB = box(skyBox, `position:absolute;left:0;top:0;height:100%;background-repeat:repeat-x;will-change:transform;${cloudMask}`);
  const farBox = box(skyBox, 'position:absolute;left:0;width:100%;opacity:0');
  const paveBox = box(host, 'position:absolute;left:0;top:0;width:100%;height:0;opacity:0;will-change:transform,opacity');
  const lightBox = box(host, 'position:absolute;left:0;top:0;width:100%;overflow:hidden;opacity:0;will-change:transform,opacity;mask-image:linear-gradient(transparent 0,#000 260px);-webkit-mask-image:linear-gradient(transparent 0,#000 260px)');
  const lightIn = box(lightBox, 'position:absolute;left:0;top:0;background-repeat:repeat;will-change:transform');
  const tileBox = box(host, 'position:absolute;left:0;top:0;width:100%;height:100%');
  // the cloud: two fields over the sky (a deeper grey and a brighter white), one over the paving (the dimmer light
  // under thicker cloud); made once
  cloudA.style.backgroundImage = `url(${cloudField(512, 256, 3, [158, 168, 184], 0.4, 0.4)})`;
  cloudB.style.backgroundImage = `url(${cloudField(512, 256, 11, [255, 255, 255], 0.45, 0.75)})`;
  lightIn.style.backgroundImage = `url(${cloudField(256, 256, 29, [92, 98, 112], 0.36, 0.17)})`;
  const LIGHT_TILE = 1500;
  lightIn.style.backgroundSize = `${LIGHT_TILE}px ${LIGHT_TILE}px`;

  let W = 1, H = 1, px = 1;
  interface Tile { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D; x0: number; x1: number; used: boolean; dirty: boolean }
  let tiles: Tile[] = [];
  let far: HTMLCanvasElement | null = null;
  let cloudW = [1, 1];
  // the paving's tiles: canvases reused as the page travels
  let paveH = 300;
  const paveTiles = new Map<number, HTMLCanvasElement>();
  const pavePool: HTMLCanvasElement[] = [];
  let items: Item[] = [];
  let railBox: Rect | null = null;
  let bandCount = 0;

  // --- the crowd's fronds, and those that stand in the bands -------------------------------------------------------
  const P: Pose = { x: 0, y: 0, L: 0, lean: 0, bend: 0, push: 0, gust: 0, t: 0, lk: 0.85, px: 0, py: 0, pr: 0, pk: 0 };
  const pad = (it: Item) => 0.2 * it.L + 14; // the stem's bare foot stays below the frame
  const TIPS = new Float32Array(1024);
  const mk = (kind: Kind, layer: number, R: () => number, band: number, fx: number, sz: number, lean: number): Item => ({
    f: makeFrond(kind, layer, Math.floor(R() * 1e9)), band, fx, size: kind === 'olive' ? sz * 0.82 : kind === 'woven' ? sz * 1.08 : sz, lean,
    flex: (kind === 'woven' ? 0.5 : kind === 'olive' ? 0.8 : 1.15) * (0.8 + R() * 0.4),
    om: (5.4 - layer * 1.3) * (0.75 + R() * 0.5), ph: R() * 6.283, ph2: R() * 6.283, lag: layer === 0 ? 1.1 + R() * 0.5 : layer === 1 ? 0.45 + R() * 0.3 : R() * 0.15,
    riseAt: 0.04 + 0.68 * Math.sqrt(R()), stay: -1, x: 0, L: 0, top: 0, tips: new Float32Array(0), nt: 0, hold: 0, p: 0, v: 0,
  });
  function build(): void {
    const R = rng(20250413);
    items = [];
    const wide = W / H / (2000 / 1200);
    const add = (layer: number, n: number, kinds: Kind[], size: [number, number], leanMax: number) => {
      for (let i = 0; i < n; i++) {
        const kind = kinds[Math.floor(R() * kinds.length)];
        const fx = -0.03 + 1.06 * ((i + 0.15 + R() * 0.7) / n);
        const sz = size[0] + R() * (size[1] - size[0]);
        let lean = (R() - 0.5) * 2 * leanMax;
        if (layer === 2) lean = (fx < 0.5 ? 1 : -1) * (0.12 + R() * leanMax); // the near ones cross the window
        if (kind === 'woven') lean *= 0.6; // a plaited palm is held upright
        items.push(mk(kind, layer, R, -1, fx, sz, lean));
      }
    };
    add(0, Math.round(34 * wide), ['palm', 'palm', 'olive', 'olive', 'woven', 'woven', 'woven'], [0.48, 0.7], 0.16);
    add(1, Math.round(19 * wide), ['palm', 'palm', 'olive', 'woven', 'woven', 'woven'], [0.74, 1.06], 0.2);
    add(2, Math.round(10 * wide), ['palm', 'palm', 'palm', 'olive', 'woven', 'woven'], [1.18, 1.56], 0.34);
    // the first to rise are near ones: a few large fronds, then the crowd
    const near = items.filter((it) => it.f.layer === 2);
    near.forEach((it, i) => { it.riseAt = 0.02 + (i / near.length) * 0.4; });
    // the bands: fuller, larger fronds across each, the far ones first
    const bands = o.bands?.() ?? [];
    bandCount = bands.length;
    bands.forEach((b, bi) => {
      const bw = b.right - b.left, bh = b.bottom - b.top;
      if (bw < 200 || bh < 120) return;
      const row = (layer: number, n: number, kinds: Kind[], size: [number, number], leanMax: number) => {
        for (let i = 0; i < n; i++) {
          const kind = kinds[Math.floor(R() * kinds.length)];
          const at = (i + 0.2 + R() * 0.6) / n;
          let lean = (R() - 0.5) * 2 * leanMax;
          if (at < 0.12) lean = Math.abs(lean) + 0.08; // the ones at the rail's side lean into the band
          if (kind === 'woven') lean *= 0.5;
          items.push(mk(kind, layer, R, bi, b.left + 0.06 * bh + at * (bw - 0.1 * bh), size[0] + R() * (size[1] - size[0]), lean));
        }
      };
      row(0, Math.round(bw / 120), ['palm', 'palm', 'olive', 'woven', 'woven'], [0.6, 0.9], 0.26);
      row(1, Math.round(bw / 180), ['palm', 'palm', 'olive', 'woven', 'woven'], [0.9, 1.16], 0.34);
      row(2, Math.round(bw / 250), ['palm', 'palm', 'palm', 'olive', 'woven'], [1.2, 1.5], 0.55);
    });
    measure();
  }

  /** How far a frond must be held down so none of its blades' tips stands in the box (its foot at baseY). */
  function need(it: Item, r: Rect, baseY: number, mx: number, my: number): number {
    let d = 0;
    const T = it.tips;
    for (let i = 0; i < it.nt; i += 2) {
      const x = it.x + T[i];
      if (x < r.left - mx || x > r.right + mx) continue;
      const y = baseY + T[i + 1];
      const over = r.bottom + my - y;
      if (over > d) d = over;
    }
    return d;
  }

  /** Each frond's place and reach in this window, which of the crowd stay in the rail's column, and what each must
   *  keep clear of. */
  function measure(): void {
    const rail = o.rail?.() ?? 0;
    railBox = o.railText?.() ?? null;
    const bands = o.bands?.() ?? [];
    let inRail = 0;
    for (const it of items) {
      const b = it.band >= 0 ? bands[it.band] : null;
      it.x = b || it.band >= 0 ? it.fx : it.fx * W;
      it.L = it.size * (b ? b.bottom - b.top : it.band >= 0 ? 0 : H);
      // its tips at rest and leaning out (as the crowd parts), about its base
      const side = it.x > (rail + W) / 2 ? 1 : -1;
      let nt = 0;
      const all = new Float32Array(TIPS.length * 2);
      it.top = 1e9;
      for (let k = 0; k < (it.band >= 0 ? 1 : 2); k++) {
        P.x = 0; P.y = 0; P.L = it.L; P.lean = it.lean + (k ? side * 0.42 : 0); P.bend = 0; P.push = 0; P.gust = 0; P.t = 0; P.pr = 0;
        const n = pose(it.f, P, TIPS);
        all.set(TIPS.subarray(0, n), nt);
        nt += n;
        if (k === 0) it.top = BOX.top;
      }
      it.tips = all.slice(0, nt);
      it.nt = nt;
      it.stay = -1;
      it.hold = 0;
      if (it.band >= 0) continue;
      if (it.f.layer < 2 && it.x > 24 && it.x < rail - 30 && rail > 200) it.stay = [0.56, 0.66, 0.5, 0.72, 0.6][inRail++ % 5];
      if (railBox) it.hold = need(it, railBox, H + pad(it), 34 + 0.04 * it.L, 44 + 0.05 * it.L);
    }
  }

  function resize(): void {
    W = Math.max(1, host.clientWidth);
    H = Math.max(1, host.clientHeight);
    const dpr = Math.min(2, devicePixelRatio || 1);
    px = Math.min(dpr, TIER_PX[Math.min(4, gov.tier)]);
    // the fronds' strips
    for (const t of tiles) t.c.remove();
    tiles = [];
    const n = Math.max(1, Math.ceil((W * H * px * px) / BUDGET_PX));
    const hpx = Math.round(H * px);
    for (let i = 0; i < n; i++) {
      const a = Math.round((i * W * px) / n), b = Math.round(((i + 1) * W * px) / n);
      const c = document.createElement('canvas');
      c.width = b - a;
      c.height = hpx;
      c.setAttribute('aria-hidden', 'true');
      c.style.cssText = `position:absolute;left:${a / px}px;top:0;width:${(b - a) / px}px;height:${hpx / px}px;display:block`;
      tileBox.appendChild(c);
      tiles.push({ c, ctx: c.getContext('2d')!, x0: a / px, x1: b / px, used: false, dirty: false });
    }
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
    lightBox.style.height = `${H + 300}px`;
    lightIn.style.width = `${W + LIGHT_TILE}px`;
    lightIn.style.height = `${H + 300 + LIGHT_TILE}px`;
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

  // --- the pointer ------------------------------------------------------------------------------------------------
  const ptr = { x: 0, y: 0, k: 0, on: false, at: 0 };
  const bursts: { x: number; y: number; t: number }[] = [];
  const overPhoto = (x: number, y: number) => o.clear().some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
  /** The scene's own part of the window: under the track's top while the section above is still leaving. */
  const inScene = (y: number) => y > H * (1 - o.screens());
  const move = (x: number, y: number) => {
    if (still() || pinT !== null || !live()) return;
    ptr.on = !overPhoto(x, y) && inScene(y);
    if (ptr.on) { ptr.x = x; ptr.y = y; ptr.at = clock(); }
    wake();
  };
  const click = (x: number, y: number) => {
    if (still() || pinT !== null || !live() || overPhoto(x, y) || !inScene(y)) return;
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
  /** Lay the tiles the window shows, the paving's top at `top` px down the window. */
  function pave(top: number): void {
    const k0 = Math.max(0, Math.floor(-top / paveH)), k1 = Math.floor((H - top) / paveH);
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
      c.style.cssText = `position:absolute;left:0;top:${k * paveH}px;width:${W}px;height:${paveH}px;display:block`;
      const g = c.getContext('2d')!;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, c.width, c.height);
      g.setTransform(px, 0, 0, px, 0, -k * paveH * px);
      drawPaving(g, W, k * paveH, (k + 1) * paveH, PAVE_FADE * H, paveBands());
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
  let titleKey = '';
  const titleHold = new Float32Array(512);

  function draw(): void {
    // the host is not laid out while its section is out of view: measure when it first is, and whenever it changes
    if (host.clientWidth > 0 && (host.clientWidth !== W || host.clientHeight !== H)) resize();
    if (W < 2) return;
    const t = clock();
    const dt = last ? Math.min(0.05, Math.max(0, t - last)) : 0.016;
    last = t;
    aim(pinT !== null || still() ? 10 : dt);
    const G = o.length?.() ?? PALMS_SCREENS;
    const RELEASE = G - RELEASE_BEFORE;
    const s = pinP !== null ? pinP * G : o.screens();
    const rects = o.clear();
    const rail = o.rail?.() ?? 0;
    const bands = o.bands?.() ?? [];
    if (bands.length !== bandCount) build();
    frames++;

    // the wind on the screen: the view looks along VIEW_BEARING; `lat` of it blows to the right, `away` from the viewer
    const mph = pinWind !== null ? pinWind : now.speed * MPH;
    const gustMph = pinWind !== null ? pinWind * (now.speed > 0.05 ? now.gust / now.speed : 1) : now.gust * MPH;
    const to = (now.from + 180 - VIEW_BEARING) * RAD;
    const lat = Math.sin(to), away = Math.cos(to);
    const bendAt = (v: number) => BEND_AT_10_MPH * (Math.max(0, v) / 10) ** 1.5;
    const dir = lat >= 0 ? 1 : -1;
    P.t = t;
    // the overcast flattens the light: under full cloud a surface's tone follows the sky a little less than under a broken one
    P.lk = 1 - 0.15 * now.cloud;

    // --- behind: the sky and the colonnade come in as the section above goes; the scene lifts away with the page
    const foot = Math.min(1, Math.max(0, o.foot?.() ?? 0));
    set(host, 'opacity', (1 - foot).toFixed(3));
    const kSky = smooth(0.2, 0.75, s);
    const shift = Math.max(0, s - RELEASE) * H;
    set(skyBox, 'display', shift < H ? '' : 'none');
    set(skyBox, 'opacity', kSky.toFixed(3));
    set(skyBox, 'transform', `translate3d(0,${(-shift).toFixed(1)}px,0)`);
    set(farBox, 'opacity', smooth(0.5, 0.95, s).toFixed(3));
    // the cloud drifts the way the wind blew, as the view has it: mostly away, a little to the left
    const drift = lat * 26;
    set(cloudA, 'transform', `translate3d(${(-(((t * -drift) % cloudW[0]) + cloudW[0]) % cloudW[0]).toFixed(1)}px,0,0)`);
    set(cloudB, 'transform', `translate3d(${(-(((t * -drift * 1.7 + 700) % cloudW[1]) + cloudW[1]) % cloudW[1]).toFixed(1)}px,0,0)`);
    // the paving: under the colonnade's foot until the scene is let go, then travelling with the page
    const paveTop = H * (1 - PAVE_FADE) - shift;
    pave(paveTop);
    set(paveBox, 'opacity', kSky.toFixed(3));
    set(paveBox, 'transform', `translate3d(0,${paveTop.toFixed(1)}px,0)`);
    // the cloud's brightness on the paving: seen from above with north up the screen, it travels with the wind
    set(lightBox, 'opacity', kSky.toFixed(3));
    const lightTop = paveTop + 0.08 * H;
    set(lightBox, 'transform', `translate3d(0,${Math.max(-300, lightTop).toFixed(1)}px,0)`);
    // (once its box is held at the window's top, the field itself travels with the page)
    const lx = ((t * 34 * Math.sin(to)) % LIGHT_TILE + LIGHT_TILE) % LIGHT_TILE, ly = ((t * 34 * Math.cos(to) + Math.max(0, -300 - lightTop)) % LIGHT_TILE + LIGHT_TILE) % LIGHT_TILE;
    set(lightIn, 'transform', `translate3d(${(lx - LIGHT_TILE).toFixed(1)}px,${(-ly).toFixed(1)}px,0)`);

    // --- the fronds: only in the rail column and in open strips of ground
    const pads = 13;
    const spans = rects.filter((r) => r.bottom > 0 && r.top < H).map((r) => [r.top - pads, r.bottom + pads]).sort((a, b) => a[0] - b[0]);
    const strips: [number, number, number, number][] = [];
    if (spans.length) {
      if (rail > 0) strips.push([0, 0, rail, H]);
      // the open strips between rows of photographs (a 12 px gutter is not one), back to the photographs' own edges:
      // the fronds pass behind them
      let y = 0;
      for (const [a, b] of spans) {
        const from = y === 0 ? 0 : y - pads;
        if (a > y && a + pads > from) strips.push([0, from, W, a + pads - from]);
        y = Math.max(y, b);
      }
      if (y < H) { const from = y === 0 ? 0 : y - pads; strips.push([0, from, W, H - from]); }
    }
    for (const tl of tiles) {
      tl.used = false;
      tl.ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    const open = (tl: Tile, clip: [number, number, number, number][] | null) => {
      const g = tl.ctx;
      if (!tl.used) {
        tl.used = true;
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, tl.c.width, tl.c.height);
        tl.dirty = true;
      }
      g.save();
      g.setTransform(px, 0, 0, px, -tl.x0 * px, 0);
      if (clip) {
        g.beginPath();
        for (const [x, y, w, h] of clip) g.rect(x, y, w, h);
        g.clip();
      }
    };

    const title = o.title?.() ?? null;
    const kTitle = title ? Math.max(1 - smooth(PALMS_TITLE[1] + 0.1, PALMS_TITLE[1] + 0.55, s), o.titleShown?.() ?? 0) : 0;
    if (title && kTitle > 0) {
      const key = `${Math.round(title.left)},${Math.round(title.right)},${Math.round(title.bottom)},${items.length},${W},${H}`;
      if (key !== titleKey) {
        titleKey = key;
        items.forEach((it, i) => { titleHold[i] = it.band < 0 ? need(it, title, H + pad(it), 40 + 0.06 * it.L, 40 + 0.05 * it.L) : 0; });
      }
    }
    const part = smooth(RELEASE, RELEASE + 0.9, s);
    // the pointer's hold eases in and out
    const want = ptr.on && t - ptr.at < 2.5 ? 1 : 0;
    ptr.k += (want - ptr.k) * (1 - Math.exp(-dt / (want ? 0.12 : 0.5)));
    P.px = ptr.x; P.py = ptr.y; P.pk = ptr.k;
    while (bursts.length && t - bursts[0].t > 6) bursts.shift();
    // no frond of the crowd stands above the track's own top while the section above is leaving
    const capY = H * (1 - s) + 0.06 * H;
    painted = 0;

    /** Blow one frond at its place and paint it into the strips it stands in. */
    const one = (it: Item, baseY: number, lean: number, clipped: Set<Tile>, clip: [number, number, number, number][] | null) => {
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
        const xr = it.x + Math.sin(lean) * (baseY - ptr.y);
        const R = 70 + 0.16 * it.L;
        const dx = xr - ptr.x;
        if (Math.abs(dx) < R) target = (dx >= 0 ? 1 : -1) * 0.3 * (1 - Math.abs(dx) / R) ** 2 * ptr.k * Math.min(1, (baseY - ptr.y) / (0.3 * it.L));
      }
      if (still() || pinT !== null) { it.p = 0; it.v = 0; }
      else { it.v += (46 * (target - it.p) - 5.5 * it.v) * dt; it.p += it.v * dt; }
      P.x = it.x; P.y = baseY; P.L = it.L * (1 - 0.1 * Math.min(1, Math.abs(away) * steady * it.flex * 2.2));
      P.lean = lean;
      P.bend = (lat * steady + osc + burst * 0.5) * it.flex;
      P.push = it.p;
      P.gust = g;
      P.pr = ptr.k > 0.01 ? 90 + 0.1 * it.L : 0;
      pose(it.f, P);
      const l = BOX.left - 4, r = BOX.right + 4;
      for (const tl of tiles) {
        if (r < tl.x0 || l > tl.x1) continue;
        if (!clipped.has(tl)) { open(tl, clip); clipped.add(tl); }
        paint(tl.ctx, it.f, P, px);
        painted++;
      }
    };

    // the crowd
    const opened = new Set<Tile>();
    const clipA = strips.length ? strips : null;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.band >= 0) continue;
      const rise = smooth(it.riseAt, it.riseAt + 0.45, s);
      if (rise <= 0) continue;
      const full = -it.top; // lowered this far, its top is under the window's foot
      // lowering: the middle first; the ones that stay come down to their height
      const mid = 1 - Math.min(1, Math.abs(it.x - (rail + W) / 2) / ((W - rail) / 2 + 1));
      const lowAt = RELEASE + 0.05 + (1 - mid) * 0.3;
      const low = smooth(lowAt, lowAt + 0.5, s);
      const restTop = H + pad(it) + it.top;
      const lowBy = it.stay < 0 ? full + 30 : Math.max(0, it.stay * H - restTop);
      let drop = (1 - rise) * (full + 30) + low * lowBy;
      drop = Math.max(drop, it.hold, capY - restTop);
      if (kTitle > 0) drop = Math.max(drop, titleHold[i] * kTitle);
      if (drop >= full + 30) continue;
      const lean = it.lean + (it.x > (rail + W) / 2 ? 1 : -1) * 0.42 * part * (it.stay < 0 ? 1 : 0.2);
      one(it, H + pad(it) + drop, lean, opened, clipA);
    }
    for (const tl of opened) tl.ctx.restore();
    // the bands: each band's fronds stand in it, rooted behind the row below, and travel with the page
    for (let b = 0; b < bands.length; b++) {
      const R = bands[b];
      if (R.bottom < -20 || R.top > H + 20) continue;
      const got = new Set<Tile>();
      const clip: [number, number, number, number][] = [[0, R.top, W, R.bottom - R.top]];
      for (const it of items) if (it.band === b) one(it, R.bottom + pad(it), it.lean, got, clip);
      for (const tl of got) tl.ctx.restore();
    }
    // a strip that held fronds last frame and holds none now is wiped once
    for (const tl of tiles) {
      if (!tl.used && tl.dirty) {
        tl.ctx.setTransform(1, 0, 0, 1, 0, 0);
        tl.ctx.clearRect(0, 0, tl.c.width, tl.c.height);
        tl.dirty = false;
      }
    }
  }

  // --- the loop: only while in view; the governor hears every frame ---------------------------------------------------
  let raf = 0;
  let prev = 0;
  const live = () => !document.hidden && (o.active?.() ?? true);
  function tick(ts: number): void {
    raf = 0;
    if (!live()) { prev = 0; return; }
    if (o.reportFrames && prev) gov.frame(ts - prev, ts);
    prev = ts;
    draw();
    if (!still() && pinT === null) raf = requestAnimationFrame(tick);
  }
  function wake(): void {
    if (!raf && live()) raf = requestAnimationFrame(tick);
  }
  const render = () => { if (!raf) { prev = 0; if (live()) draw(); if (!still() && pinT === null) wake(); } };
  // A still is drawn when the page moves. Where the title is timed (the governor's last tier and a phone; not under
  // reduced motion, where it only follows the page) it comes and goes after the page has stopped, and the fronds
  // that hold below it must follow: while it is on screen they are drawn again whenever its share changes. Without
  // this they stayed half lowered after a fling (tier 4, y 19200).
  let heldRaf = 0, heldWas = -1;
  const watchTitle = (): void => {
    heldRaf = 0;
    if (!live() || !still()) return;
    const k = o.titleShown?.() ?? 0;
    if (k !== heldWas) { heldWas = k; draw(); }
    if (k > 0) heldRaf = requestAnimationFrame(watchTitle);
  };
  const onScroll = () => {
    if (still() || pinT !== null) {
      if (live()) draw();
      if (!reduced && pinT === null && !heldRaf && (o.titleShown?.() ?? 0) > 0) { heldWas = o.titleShown?.() ?? 0; heldRaf = requestAnimationFrame(watchTitle); }
    } else wake();
  };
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
    canvas: tiles[0].c,
    render,
    relayout: () => { build(); titleKey = ''; render(); },
    move,
    click,
    state: () => ({
      megapixels: [...tiles.map((t) => (t.c.width * t.c.height) / 1e6), far ? (far.width * far.height) / 1e6 : 0, ...[...paveTiles.values()].map((c) => (c.width * c.height) / 1e6)],
      pxPerCss: px, strips: tiles.length, tier: gov.tier, still: still(), fronds: items.length, painted, frames,
      photo: aimed, mph: pinWind ?? now.speed * MPH, gustMph: now.gust * MPH, from: now.from, cloud: now.cloud, running: raf !== 0,
    }),
    destroy: () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(heldRaf);
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
      removeEventListener('pointermove', onMove);
      removeEventListener('click', onClick);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      for (const el of [skyBox, paveBox, lightBox, tileBox]) el.remove();
    },
  };
}

// ---- in the room ------------------------------------------------------------------------------------------------------

/**
 * Palm Sunday's ground in the room (_light.ts): the passage in its track at the head of #vatican (the fronds coming up
 * while the Wall's stone pales above them), then the paving behind #palm-sunday's rows, fronds in the rail's column
 * and in the two bands between rows, to the section's foot.
 */
export function palmsGround(ctx: LightContext): LightHandle {
  const section = ctx.section('palm-sunday');
  const track = ctx.room.querySelector<HTMLElement>('[data-hc-passage="palms"]');
  const none: LightHandle = { relayout() {}, destroy() {} };
  if (!section || !track) return none;
  const title = track.querySelector<HTMLElement>('[data-hc-title]');
  const said = announce(title, { ramp: 380 }); // its opacity is _titles.ts's
  const column = ctx.room.querySelector<HTMLElement>('.scroll');
  const bandEls = [...section.querySelectorAll<HTMLElement>('[data-hc-band]')];
  let suns: Record<string, PalmsSun> = {};
  try { suns = JSON.parse(title?.dataset.suns ?? '{}'); } catch { /* the wind is then the first photograph's hour */ }
  const pin = new URLSearchParams(location.search).get('p');

  // the page's boxes, read when they move and never in a frame
  let geo = { top: 0, G: PALMS_SCREENS, secBottom: 1, rail: 0, photos: [] as Rect[], bands: [] as Rect[], title: null as Rect | null, railText: null as Rect | null, vh: 1 };
  const read = () => {
    const vh = window.innerHeight;
    const tr = ctx.doc(track), s = ctx.doc(section);
    const col = column ? ctx.doc(column) : { left: 0, right: window.innerWidth, top: 0, bottom: 0 };
    const photos = ctx.photos('palm-sunday');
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
      secBottom: s.bottom,
      rail: desk ? Math.min(...photos.map((r) => r.left), col.left + 24) - window.scrollX : 0,
      photos,
      bands: bandEls.map((el) => ctx.doc(el)),
      title: tb,
      railText: text.length ? { left: Math.min(...text.map((r) => r.left)), top: Math.min(...text.map((r) => r.top)), right: Math.max(...text.map((r) => r.right)), bottom: Math.max(...text.map((r) => r.bottom)) } : null,
      vh,
    };
  };
  read();
  const screens = () => (window.scrollY + geo.vh - geo.top) / geo.vh;
  let on = false;
  const sync = () => {
    const s = pin !== null ? Number(pin) * geo.G : screens();
    const now = s > 0 && window.scrollY + geo.vh * (0.5 - FOOT_FADE[1]) < geo.secBottom;
    if (now !== on) {
      on = now;
      ctx.host.style.display = on ? '' : 'none';
    }
    said.say(on && s >= PALMS_TITLE[0] && s <= PALMS_TITLE[1] ? 1 : 0);
    return s;
  };
  ctx.host.style.display = 'none';
  const win = (r: Rect): Rect => ({ left: r.left - window.scrollX, top: r.top - window.scrollY, right: r.right - window.scrollX, bottom: r.bottom - window.scrollY });
  const palms = mountPalms(ctx.host, {
    screens,
    length: () => geo.G,
    photo: () => (ctx.room.dataset.active && suns[ctx.room.dataset.active] ? ctx.room.dataset.active : null),
    clear: () => geo.photos.map(win).filter((r) => r.bottom > -geo.vh && r.top < 2 * geo.vh),
    title: () => geo.title,
    titleShown: said.shown,
    suns,
    rail: () => geo.rail,
    railText: () => geo.railText,
    bands: () => geo.bands.map(win),
    // the ground is let go under the dome's way in, once that has closed its dark over the window (FOOT_FADE)
    foot: () => smooth(FOOT_FADE[0], FOOT_FADE[1], (window.scrollY + 0.5 * geo.vh - geo.secBottom) / geo.vh),
    active: () => { sync(); return on; },
  });
  (window as unknown as { __palms?: PalmsHandle }).__palms = palms;
  const onScroll = () => sync();
  window.addEventListener('scroll', onScroll, { passive: true });
  sync();
  return {
    relayout() { read(); sync(); palms.relayout(); },
    onScreen: () => on && !(palms.state().still as boolean),
    destroy() { window.removeEventListener('scroll', onScroll); palms.destroy(); },
  };
}
