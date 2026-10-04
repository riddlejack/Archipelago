// Palm Sunday: the passage into the section (raised palms and olive branches coming up across the window in that
// morning's wind) and the section's living ground (the square's paving under the moving shadows of fronds).
// One 2D canvas, at most 2.5 megapixels, mounted with mountPalms(); the lab page is /lab/holy-cities-palms.
// The fronds: _palms-fronds.ts. The sky, the colonnade and the paving: _palms-ground.ts. The wind: _palms-wind.ts.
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
//   The light. The sun's direction and height for the minute of the photograph in view (_sun.ts through the page).
//     The fronds are lit from that side; on the paving their shadows lie toward the bearing opposite the sun, as long
//     as the sun's height makes them. The record's cloud cover was 99 to 100 percent all morning and Jack's frames
//     show a white sky: the light is flat and the shadows are drawn soft and pale for that, not as on a clear day.
//   The sky and the colonnade behind: after rome-first-20250413-009, out of focus.
//   The paving: sampietrini and radiating travertine bands (SOURCES), drawn from above, pale (see _palms-ground.ts).
//
// SOURCES (read October 4, 2026)
//   Wind: Open-Meteo Historical Weather API, https://open-meteo.com/en/docs/historical-weather-api (the request is
//     in _palms-wind.json); ERA5: Hersbach et al., Copernicus Climate Change Service, doi:10.24381/cds.adbb2d47.
//   Paving: "The paving is varied by radiating lines in travertine, to relieve what might otherwise be a sea of
//     setts": Wikipedia, "St. Peter's Square", https://en.wikipedia.org/wiki/St._Peter%27s_Square ; the setts are
//     sampietrini ("the pavement found in the historic district of Rome and in St. Peter's Square"): Wikipedia,
//     "Sampietrini", https://en.wikipedia.org/wiki/Sampietrini . That they are dark is from Jack's own frames
//     (rome-first-20250413-002, the ground at the frame's foot: 38,33,33). Their size here (12 cm) is my estimate
//     from that frame, not a cited figure.
//   The colonnade ("colossal Tuscan colonnades, four columns deep", statues over the cornice): the same Wikipedia page.
//   The sun: _sun.ts (NOAA Solar Calculator, checked against the US Naval Observatory).
//
// THE PASSAGE, in screens of scroll since its top met the window's top (the page supplies this number):
//   0 to 1.2   the fronds rise, a few and then the crowd (RISE); the stand-in stone gives way to the sky
//   1.25 to 1.9 the title's stretch: the fronds under the title's box hold below it, the sky open behind the words
//   1.95 to 2.35 those rise too: the window is full
//   2.9 on     the scene is let go: sky and colonnade travel up with the page, the paving comes up under them, the
//              fronds lower (the middle first) and lean out to the sides; a few stay, low, in the rail column and
//              wherever the ground shows between rows of photographs
//   Scroll only decides how far each frond has risen; sway, tremble, gusts and shadows run on the scene's own clock.
//
// HOUSE RULES KEPT
//   Behind the photographs (the canvas is under the column); fronds are drawn only in the rail column and in open
//   bands of ground, never in the gutters between photographs; the pointer does nothing over a photograph. Idle when
//   the page says it is out of view or the tab is hidden. governor.ts tiers: 0 full (2.5 MP at most: at 2000×1200
//   about one canvas pixel to a CSS pixel), 1 to 3 smaller, 4 the still frame. Reduced motion: the still frame (the
//   fronds leaning in the mean wind, placed by scroll, nothing moving, no pointer).
//   Debug: ?p=0..1 pins the passage (0 its start, 1 the photographs arrived), ?t=<seconds> the clock (no loop),
//   ?wind=<mph> the mean wind (gusts in the record's proportion), ?photo=<id> the sun and the hour, ?tier=0..4.
//   window.__palms: state(), move(x, y), click(x, y), render().
import { governor } from '../../../components/room/governor';
import { makeFrond, pose, paint, silhouette, rng, type Frond, type Kind, type Pose } from './_palms-fronds';
import { skyScene, drawPaving, GROUND_HAZE, STONE, PX_PER_M, type Band, type Rect } from './_palms-ground';
import { windAt, MPH, type WindNow } from './_palms-wind';

/** The way the passage's view looks, degrees clockwise from north: across the square to its northern colonnade. */
export const VIEW_BEARING = 0;
/** A frond's bend at its tip in a steady 10 mph (radians), before its own stiffness. */
const BEND_AT_10_MPH = 0.2;
/** Screens of scroll: when the scene is let go, and when the photographs' top edge meets the window's foot. */
export const PALMS_RELEASE = 2.9;
export const PALMS_SCREENS = 3.5;
/** The title's stretch, in screens (the page shows its title between these). */
export const PALMS_TITLE: [number, number] = [1.25, 1.9];
/** The photograph whose minute the passage is lit and blown by: the cardinals, the section's first. */
export const PALMS_FIRST = 'rome-first-20250413-007';

const BUDGET_PX = 2.5e6;
const TIER_SCALE = [1, 0.86, 0.72, 0.6, 1];
const FOOT = 0.32;
const RAD = Math.PI / 180;
const T0 = 40;

export interface PalmsSun {
  azimuth: number;
  altitude: number;
  /** The photograph's corrected instant: the wind is read at it. */
  utc: string;
}
export interface PalmsOptions {
  /** Screens scrolled since the passage's top met the window's top (negative before, growing past the passage). */
  screens: () => number;
  /** The photograph in view, or null before any is. */
  photo: () => string | null;
  /** The photographs' rectangles in the window (CSS px): nothing answers the pointer there and no frond stands in
   *  the gutters between them. */
  clear: () => Rect[];
  /** The title's box in the window while it shows, CSS px: the fronds under it hold below it for its stretch. */
  title?: () => Rect | null;
  /** The sun and the minute for each photograph of the section (built from _sun-table.ts at page build). */
  suns: Record<string, PalmsSun>;
  /** CSS px from the window's left edge to the photograph column: the rail's column, where fronds may stand. */
  rail?: () => number;
  /** False while the section is out of view: the scene idles. */
  active?: () => boolean;
  /** True where no room loop reports frame times to the governor (the lab page). */
  reportFrames?: boolean;
}
export interface PalmsHandle {
  canvas: HTMLCanvasElement;
  render: () => void;
  move: (x: number, y: number) => void;
  click: (x: number, y: number) => void;
  state: () => Record<string, unknown>;
  destroy: () => void;
}

interface Item {
  f: Frond;
  /** Fractions: place across the window, length against its height. */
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
  left: number;
  right: number;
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

  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  canvas.setAttribute('aria-hidden', 'true');
  host.appendChild(canvas);
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const shade = document.createElement('canvas');
  const sctx = shade.getContext('2d')!;
  let sky: HTMLCanvasElement | null = null;

  let W = 1, H = 1, scale = 1;
  let items: Item[] = [];
  const still = () => reduced || gov.tier >= 4;

  // --- the crowd's fronds -------------------------------------------------------------------------------------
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
        items.push({
          f: makeFrond(kind, layer, Math.floor(R() * 1e9)), fx, size: kind === 'olive' ? sz * 0.82 : sz, lean,
          flex: (kind === 'woven' ? 0.5 : kind === 'olive' ? 0.8 : 1.15) * (0.8 + R() * 0.4),
          om: (5.4 - layer * 1.3) * (0.75 + R() * 0.5), ph: R() * 6.283, ph2: R() * 6.283, lag: layer === 0 ? 1.1 + R() * 0.5 : layer === 1 ? 0.45 + R() * 0.3 : R() * 0.15,
          riseAt: 0.04 + 0.72 * Math.sqrt(R()), stay: -1, x: 0, L: 0, top: 0, left: 0, right: 0, p: 0, v: 0,
        });
      }
    };
    add(0, Math.round(34 * wide), ['palm', 'palm', 'olive', 'olive', 'woven', 'woven'], [0.48, 0.7], 0.16);
    add(1, Math.round(18 * wide), ['palm', 'palm', 'olive', 'woven', 'woven'], [0.74, 1.06], 0.2);
    add(2, Math.round(9 * wide), ['palm', 'palm', 'palm', 'olive', 'woven'], [1.18, 1.56], 0.34);
    // the first to rise are near ones: a few large fronds, then the crowd
    const near = items.filter((it) => it.f.layer === 2);
    near.forEach((it, i) => { it.riseAt = 0.03 + (i / near.length) * 0.5; });
    measure();
  }

  const P: Pose = { x: 0, y: 0, L: 0, lean: 0, bend: 0, push: 0, gust: 0, t: 0, lx: 0.7, ly: -0.6, lk: 0.6, px: 0, py: 0, pr: 0, pk: 0 };
  const pad = (it: Item) => 0.2 * it.L + 14; // the stem's bare foot stays below the frame

  /** Each frond's place and reach in this window, and which stay as the section's ground. */
  function measure(): void {
    const rail = o.rail?.() ?? 0;
    let inRail = 0, inCol = 0;
    for (const it of items) {
      it.x = it.fx * W;
      it.L = it.size * H;
      const ext = { top: 1e9, left: 1e9, right: -1e9 };
      P.x = it.x; P.y = H + pad(it); P.L = it.L; P.lean = it.lean; P.bend = 0; P.push = 0; P.gust = 0; P.t = 0; P.pr = 0;
      pose(it.f, P, ext);
      it.top = ext.top; it.left = ext.left; it.right = ext.right;
      it.stay = -1;
      if (it.f.layer < 2 && it.x > 24 && it.x < rail - 36 && rail > 200) it.stay = [0.66, 0.74, 0.6, 0.8][inRail++ % 4];
      else if (it.f.layer === 1 && it.x > rail + 60 && inCol++ % 2 === 0) it.stay = [0.7, 0.62, 0.76][(inCol / 2) % 3 | 0];
    }
  }

  function resize(): void {
    W = Math.max(1, host.clientWidth);
    H = Math.max(1, host.clientHeight);
    const dpr = Math.min(2, devicePixelRatio || 1);
    scale = Math.min(dpr, Math.sqrt(BUDGET_PX / (W * H))) * TIER_SCALE[Math.min(4, gov.tier)];
    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(H * scale);
    shade.width = Math.max(2, Math.round(W / 5));
    shade.height = Math.max(2, Math.round(H / 5));
    sky = skyScene(W, H, FOOT);
    build();
  }

  // --- the wind and the sun, eased toward the photograph in view --------------------------------------------------
  const now: WindNow & { az: number; alt: number } = { speed: 0, gust: 0, from: 0, cloud: 1, az: 118, alt: 40 };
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
    now.az += (s.azimuth - now.az) * k;
    now.alt += (s.altitude - now.alt) * k;
  }

  // --- the pointer ------------------------------------------------------------------------------------------------
  const ptr = { x: 0, y: 0, k: 0, on: false, at: 0 };
  const bursts: { x: number; y: number; t: number }[] = [];
  const overPhoto = (x: number, y: number) => o.clear().some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
  const move = (x: number, y: number) => {
    if (still() || pinT !== null) return;
    ptr.on = !overPhoto(x, y);
    if (ptr.on) { ptr.x = x; ptr.y = y; ptr.at = clock(); }
    wake();
  };
  const click = (x: number, y: number) => {
    if (still() || pinT !== null || overPhoto(x, y)) return;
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

  // --- one frame --------------------------------------------------------------------------------------------------
  const start = performance.now();
  const clock = () => (pinT !== null ? pinT : still() ? T0 : T0 + (performance.now() - start) / 1000);
  let last = 0;
  const bands = (): Band[] => {
    const rail = o.rail?.() ?? 0;
    return [
      { c: rail * 0.42 - 0.17 * PALMS_RELEASE * H, slope: 0.17, width: 0.62 * PX_PER_M },
      { c: rail * 0.42 + 0.66 * W - 0.23 * PALMS_RELEASE * H, slope: 0.23, width: 0.62 * PX_PER_M },
    ];
  };
  let frames = 0;

  function draw(): void {
    const t = clock();
    const dt = last ? Math.min(0.05, Math.max(0, t - last)) : 0.016;
    last = t;
    aim(pinT !== null || still() ? 10 : dt);
    const s = pinP !== null ? pinP * PALMS_SCREENS : o.screens();
    const rects = o.clear();
    const rail = o.rail?.() ?? 0;
    frames++;

    // the wind on the screen: the view looks along VIEW_BEARING; `lat` of it blows to the right, `away` from the viewer
    const mph = pinWind !== null ? pinWind : now.speed * MPH;
    const gustMph = pinWind !== null ? pinWind * (now.speed > 0.05 ? now.gust / now.speed : 1) : now.gust * MPH;
    const to = (now.from + 180 - VIEW_BEARING) * RAD;
    const lat = Math.sin(to), away = Math.cos(to);
    const bendAt = (v: number) => BEND_AT_10_MPH * (Math.max(0, v) / 10) ** 1.5;
    const dir = lat >= 0 ? 1 : -1;
    // the light: toward the sun on the screen (right is VIEW_BEARING + 90°), flattened by the cloud
    const rel = (now.az - VIEW_BEARING) * RAD;
    const ch = Math.cos(now.alt * RAD);
    P.lx = Math.sin(rel) * ch; P.ly = -Math.sin(now.alt * RAD);
    P.lk = 1 - 0.35 * now.cloud;
    P.t = t;

    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    // --- behind: the stand-in stone, then the sky and colonnade, and the paving coming up under them
    const kSky = smooth(-0.15, 0.55, s);
    const shift = Math.max(0, s - PALMS_RELEASE) * H;
    const kPave = smooth(PALMS_RELEASE - 0.35, PALMS_RELEASE, s);
    const paveTop = Math.max(0, H - shift - FOOT * H);
    ctx.globalAlpha = 1;
    if (kSky < 1) { ctx.fillStyle = STONE; ctx.fillRect(0, 0, W, H); }
    ctx.globalAlpha = kSky;
    if (shift < H) {
      ctx.fillStyle = GROUND_HAZE;
      ctx.fillRect(0, paveTop, W, H - paveTop);
    }
    if (kPave > 0) {
      ctx.globalAlpha = kSky * kPave;
      drawPaving(ctx, W, paveTop, H, s * H, rects, bands());
      shadows(t, s, paveTop, mph, gustMph, bendAt);
    }
    ctx.globalAlpha = kSky;
    if (shift < H && sky) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sky, 0, -shift, W, H);
    }
    ctx.globalAlpha = 1;

    // --- the fronds: only in the rail column and in open bands of ground
    const pads = 13;
    const spans = rects.filter((r) => r.bottom > 0 && r.top < H).map((r) => [r.top - pads, r.bottom + pads]).sort((a, b) => a[0] - b[0]);
    ctx.save();
    if (spans.length) {
      ctx.beginPath();
      if (rail > 0) ctx.rect(0, 0, Math.max(0, rail - 6), H);
      // the open strips between rows of photographs (a 12 px gutter is not one), back to the photographs' own edges:
      // the fronds pass behind them
      let y = 0;
      for (const [a, b] of spans) {
        const from = y === 0 ? 0 : y - pads;
        if (a > y && a + pads > from) ctx.rect(0, from, W, a + pads - from);
        y = Math.max(y, b);
      }
      if (y < H) { const from = y === 0 ? 0 : y - pads; ctx.rect(0, from, W, H - from); }
      ctx.clip();
    }
    const title = o.title?.() ?? null;
    const kTitle = title ? 1 - smooth(PALMS_TITLE[1] + 0.05, PALMS_TITLE[1] + 0.45, s) : 0;
    const part = smooth(PALMS_RELEASE, PALMS_RELEASE + 0.9, s);
    // the pointer's hold eases in and out
    const want = ptr.on && t - ptr.at < 2.5 ? 1 : 0;
    ptr.k += (want - ptr.k) * (1 - Math.exp(-dt / (want ? 0.12 : 0.5)));
    P.px = ptr.x; P.py = ptr.y; P.pk = ptr.k;
    while (bursts.length && t - bursts[0].t > 6) bursts.shift();

    for (const it of items) {
      const rise = smooth(it.riseAt, it.riseAt + 0.45, s);
      if (rise <= 0) continue;
      const reach = H + pad(it) - it.top;
      // lowering: the middle first; the ones that stay come down to their height
      const mid = 1 - Math.min(1, Math.abs(it.x - (rail + W) / 2) / ((W - rail) / 2 + 1));
      const lowAt = PALMS_RELEASE + 0.05 + (1 - mid) * 0.3;
      const low = smooth(lowAt, lowAt + 0.5, s);
      const lowBy = it.stay < 0 ? reach + 20 : Math.max(0, it.stay * H - it.top);
      let drop = (1 - rise) * (reach + 20) + low * lowBy;
      if (title && kTitle > 0) {
        const m = 30 + 0.13 * it.L;
        if (it.right > title.left - m && it.left < title.right + m) drop = Math.max(drop, (title.bottom + 36 + 0.05 * it.L - it.top) * kTitle);
      }
      if (drop >= reach + 20) continue;
      // the wind at this frond, a moment later the further off it stands
      const g0 = gustField(it.x * dir, t - it.lag);
      let g = g0;
      let burst = 0;
      for (const b of bursts) {
        const age = t - b.t;
        const d = Math.hypot(it.x - b.x, H - 0.45 * it.L + drop - b.y);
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
      if (ptr.k > 0.01) {
        const base = H + pad(it) + drop;
        if (ptr.y > base - it.L * 1.05 && ptr.y < base) {
          const xr = it.x + Math.sin(it.lean) * (base - ptr.y);
          const R = 70 + 0.16 * it.L;
          const dx = xr - ptr.x;
          if (Math.abs(dx) < R) target = (dx >= 0 ? 1 : -1) * 0.3 * (1 - Math.abs(dx) / R) ** 2 * ptr.k * Math.min(1, (base - ptr.y) / (0.3 * it.L));
        }
      }
      if (still() || pinT !== null) { it.p = 0; it.v = 0; }
      else { it.v += (46 * (target - it.p) - 5.5 * it.v) * dt; it.p += it.v * dt; }
      P.x = it.x; P.y = H + pad(it) + drop; P.L = it.L * (1 - 0.1 * Math.min(1, Math.abs(away) * steady * it.flex * 2.2));
      P.lean = it.lean + (it.x > (rail + W) / 2 ? 1 : -1) * 0.42 * part * (it.stay < 0 ? 1 : 0.25);
      P.bend = (lat * steady + osc + burst * 0.5) * it.flex;
      P.push = it.p;
      P.gust = g;
      P.pr = ptr.k > 0.01 ? 90 + 0.1 * it.L : 0;
      pose(it.f, P);
      paint(ctx, it.f, P);
    }
    ctx.restore();
  }

  // --- the shadows on the paving: fronds held over it, out of the frame, thrown along the ground from the sun ------
  const casters = new Map<number, { f: Frond; x: number; y: number; L: number; lean: number; flex: number; om: number; ph: number }[]>();
  const CELL = 300;
  function castersIn(k: number) {
    let c = casters.get(k);
    if (!c) {
      const R = rng(7919 * k + 13);
      c = [];
      const n = 6 + Math.floor(R() * 3);
      for (let i = 0; i < n; i++) {
        const kind: Kind = (['palm', 'palm', 'olive', 'woven'] as Kind[])[Math.floor(R() * 4)];
        // the first of each cell is held where its shadow crosses the rail column (x < 0: px from the window's left)
        const x = i === 0 ? -(60 + R() * 420) : R();
        c.push({ f: makeFrond(kind, 0, Math.floor(R() * 1e9)), x, y: (k + R()) * CELL, L: (1.0 + R() * 0.6) * PX_PER_M * (kind === 'olive' ? 0.7 : 1), lean: (R() - 0.5) * 0.5, flex: kind === 'woven' ? 0.5 : 1, om: 2.6 + R() * 2, ph: R() * 6.28 });
      }
      if (casters.size > 60) casters.clear();
      casters.set(k, c);
    }
    return c;
  }
  const SP: Pose = { x: 0, y: 0, L: 0, lean: 0, bend: 0, push: 0, gust: 0, t: 0, lx: 0, ly: 0, lk: 0, px: 0, py: 0, pr: 0, pk: 0 };
  function shadows(t: number, s: number, paveTop: number, mph: number, gustMph: number, bendAt: (v: number) => number): void {
    const gy0 = s * H;
    // on the ground, seen from above with the view's bearing up the screen: the shadow lies away from the sun
    const b = (now.az + 180 - VIEW_BEARING) * RAD;
    const vx = Math.sin(b), vy = -Math.cos(b);
    const cot = Math.min(2.3, Math.max(0.45, 1 / Math.tan(Math.max(8, now.alt) * RAD)));
    const d = (now.from + 180 - VIEW_BEARING) * RAD;
    const wx = Math.sin(d), wy = -Math.cos(d);
    const psi = Math.atan2(vx, -vy);
    const across = wx * Math.cos(psi) + wy * Math.sin(psi);
    const k = shade.width / W;
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(0, 0, shade.width, shade.height);
    sctx.beginPath();
    const reach = 2 * PX_PER_M * cot;
    for (let c = Math.floor((gy0 + paveTop - reach) / CELL); c <= Math.floor((gy0 + H + reach) / CELL); c++) {
      for (const q of castersIn(c)) {
        const x = q.x < 0 ? -q.x : q.x * (W + 400) - 200, y = q.y - gy0;
        const g = gustField(x * wx + q.y * wy, t);
        const w = mph + (gustMph - mph) * g;
        sctx.setTransform(k, 0, 0, k, x * k, y * k);
        sctx.rotate(psi);
        sctx.scale(1, cot);
        SP.L = q.L; SP.lean = q.lean; SP.gust = g; SP.t = t;
        SP.bend = (across * bendAt(w) + bendAt(mph) * 0.42 * (0.4 + g) * Math.sin(q.om * t + q.ph)) * q.flex;
        pose(q.f, SP);
        silhouette(sctx, q.f, SP);
      }
    }
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.fillStyle = 'rgb(150,158,178)';
    sctx.fill();
    const a = ctx.globalAlpha;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, paveTop, W, H - paveTop);
    ctx.clip();
    ctx.globalAlpha = a * (0.7 - 0.15 * now.cloud); // the overcast's soft shadows: weaker than a clear day's
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(shade, 0, 0, W, H);
    ctx.restore();
    ctx.globalAlpha = a;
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
  const onScroll = () => { if (still() || pinT !== null) { if (live()) draw(); } else wake(); };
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
  draw();
  wake();

  return {
    canvas,
    render,
    move,
    click,
    state: () => ({
      megapixels: (canvas.width * canvas.height) / 1e6, pxPerCss: scale, tier: gov.tier, still: still(), fronds: items.length, frames,
      photo: aimed, mph: pinWind ?? now.speed * MPH, gustMph: now.gust * MPH, from: now.from, cloud: now.cloud, sunAz: now.az, sunAlt: now.alt, running: raf !== 0,
    }),
    destroy: () => {
      cancelAnimationFrame(raf);
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
      removeEventListener('pointermove', onMove);
      removeEventListener('click', onClick);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      canvas.remove();
    },
  };
}
