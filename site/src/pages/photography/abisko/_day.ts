// The Abisko room's day layer (registered on the room's layer hook, components/room/layers.ts), all of
// it behind the photographs, on the fixed sky host:
// - the whiteout: a cloud bank of four layers (_cloud.ts) rises from under the first night's story,
//   never behind it, as the gap before the day section scrolls through; it covers the screen and thins
//   away into the day page, white into white. The ground holds night under it and changes only once it
//   covers the whole viewport (the gap's data-swap, read by room-client.ts). The pinned rail's text fades
//   as the cloud climbs over it, switches to the day inks once while it is covered, and comes back.
// - then the day switches on, in one beat, once the cloud has gone from the whole screen (daySignal below;
//   the timeline is _arrival.ts): everything in this list from here down comes in together and goes
//   together, so a visitor who sees snow can crack the ice:
// - spindrift: sparse flakes in the margins and gutters, moving at the bearing and relative speed of
//   the recorded 10 m wind for the photograph in view, denser and faster when it blew harder;
// - frost at the viewport's edges, its reach from the recorded air temperature (colder, deeper),
//   never up to a photograph;
// - through the whole day, the ice under the pointer (_ice.ts, _ice/): one shared
//   crack network; a resting pointer grows a fracture, a slow one drags a crack, a click or tap opens black
//   ice and runs a fracture out through what is there; all of it heals by frosting over. Its range runs up
//   through the cloud gap and down through the dusk gap; this layer says each frame where the ground is ice
//   (iceGround, below): from the day's beat at the top to where the ground leaves day for the dusk;
// - the ice's title, "Click the ice" (_Abisko.astro), pinned at the top of the column on the rail title's
//   line: it goes at the visitor's first click or tap on the ice, or as soon as they scroll on; a line in
//   the rail says it again afterwards;
// - the day rail, as one piece: the title, the Sámi name, the dates, the lake map and the caption line (the
//   wind and temperature being drawn, in mph and °F, units.ts).
// The first row comes up after that beat (the gap's foot).
// The sled team over the dog rows is _team.ts.
//
// Everything stops while the day section and its gap are off screen, and the canvases let go of their
// memory (the cloud bank's, the frost's and the flakes' are each a full screen at device resolution) until
// the visitor comes near again. Their resolution follows the room's governor (components/room/governor.ts).
// Reduced motion and phones get
// still end states: a still bank drawn once into the gap, anchored to the page, ending in a soft foot above
// the ice's title with clean white ground from there down (a panel of the day ground, anchored to the page,
// so the ice and its title stand on white whatever the room's ground is doing); a light fixed scatter of
// flakes (reduced motion at rail widths only), the frost at its reach without growth; under reduced motion a
// click on the ice draws a finished fracture that fades (_ice.ts); phones keep the ice's growth on tap.
//
// Debug: ?day=whiteout:0.6 scrolls to that point of the whiteout, in viewport heights scrolled since the
// gap's top met the viewport's bottom (about 0.9: the story has left; 1.5: covered; 1.65 to 1.85: the cloud
// thins; 1.86: the day switches on; 1.94: the first row comes up); ?day=still forces the still states;
// ?day=off leaves the layer out; ?perf collects its time per frame in window.__dayPerf;
// ?wind=6,270 (m/s, from degrees) and ?frost=-12 (°C) override the record; ?ice=dwell:3, ?ice=click,
// ?ice=ring, ?ice=gutter, ?ice=text, ?ice=trail, ?ice=off and ?iceperf are the ice's (_ice.ts).
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { mountTeam } from './_team';
import { CloudBank, oklchToRGB, type CloudColours, type CloudLayer } from './_cloud';
import { degF, mph } from '../../../components/ledger/units';
import { governor, layerDpr, TIER_MAX } from '../../../components/room/governor';
import { mountIce, readIceDebug } from './_ice';
import {
  CALL_BOTTOM_VH,
  CALL_CLICK_MS,
  CALL_HOLD_MS,
  CALL_REST_MS,
  CALL_SCROLL_MS,
  CALL_TOP_PX,
  PASSAGE_FROM,
  PASSAGE_TO,
  callScrolledAway,
  DAY_IN_MS,
  DAY_OUT_MS,
  DISSOLVE_SPAN,
  PANEL_FADE,
  STILL_EDGE,
  STILL_FADE,
  SWAP_LEAD,
  coverA as coverAt,
  dayBound,
  dayLatch,
  dayOnA,
  dissolveAt,
  dissolveStartA,
  iceDusk,
  stillGeometry,
} from './_arrival';

interface DW {
  t: number;
  w: number;
  deg: number;
  from: string;
  at: string;
  basis: 'photo' | 'dog-yard';
  segment: string;
  point: { lat: number; lon: number };
  snow: number;
}
interface DayData {
  weather: Record<string, DW>;
  lake: string[];
  first: string;
  /** the cloud's shade: a cold blue from the day photographs' swatches */
  shade?: RGB;
}

const RAIL_MIN_W = 960;
const STILL_MAX_W = 768;
type RGB = [number, number, number];
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const hexRGB = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;

/** A small seeded generator, so the drift, the frost and the cracks are the same on every visit. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1_000_000) / 1_000_000;
  };
}

/** The flakes' and the frost's minus sign. */
const num = (x: number, d = 0) => {
  const v = x.toFixed(d);
  return v.startsWith('-') ? `−${v.slice(1)}` : v === (0).toFixed(d) && x < 0 ? v : v;
};

function readDebug() {
  const q = new URLSearchParams(location.search);
  const day = q.get('day');
  const wo = day && /^whiteout:(-?[\d.]+)$/.exec(day);
  const wind = q.get('wind')?.split(',').map(Number);
  const frost = q.get('frost');
  return {
    whiteout: wo ? Number(wo[1]) : null,
    still: day === 'still',
    wind: wind && wind.length === 2 && wind.every(Number.isFinite) ? { w: wind[0], deg: wind[1] } : null,
    frost: frost !== null && Number.isFinite(Number(frost)) ? Number(frost) : null,
  };
}

// --- the cloud bank's geometry -------------------------------------------------------------------
// In viewport heights. a = 0 when the gap's top meets the viewport's bottom; the gap is 1.85 viewports
// (_arrival.ts has the timeline: cover, swap, dissolve, day on, the gap's foot).
// Each moving layer's top line is at H * (1 + c - r * a) on screen: r is its speed against the page
// (the far ones slower than the page, the near ones faster), c where it starts; none ever rises above
// the gap's top, so nothing of the bank is ever behind the story above it.
type Look = Omit<CloudLayer, 'edge' | 'drift' | 'dissolve'>;
const MOVING: { r: number; c: number; v: number; look: Look }[] = [
  { r: 0.95, c: 0.04, v: 0.0035, look: { freq: 1.05, alpha: 0.6, amp: 0.3, depth: 0.5, contrast: 1.1, soft: 0.95, seed: 0.13 } },
  { r: 1.05, c: 0.1, v: 0.006, look: { freq: 1.5, alpha: 0.76, amp: 0.3, depth: 0.42, contrast: 1.25, soft: 0.75, seed: 0.41 } },
  { r: 1.2, c: 0.26, v: 0.009, look: { freq: 2.1, alpha: 0.86, amp: 0.28, depth: 0.34, contrast: 1.35, soft: 0.55, seed: 0.67 } },
  { r: 1.5, c: 0.56, v: 0.013, look: { freq: 2.9, alpha: 1, amp: 0.26, depth: 0.3, contrast: 1.4, soft: 0.45, seed: 0.89 } },
];
/** a at which the near layer covers the viewport */
const coverA = () => coverAt(MOVING[3].r, MOVING[3].c);
/** the rail's text comes back over this span of a once the ground is day */
const RAIL_BACK = 0.12;
/** the still bank, anchored in the gap: top lines in viewport heights below the gap's top. It ends in a soft
 * foot a little above the ice's title, with clean white ground (a panel of the day ground, anchored to the
 * page) from under its solid part to past the gap's foot: stillGeometry, _arrival.ts */
const STILL_LAYERS: { edge: number; look: Look }[] = MOVING.map((m, i) => ({ edge: [0.02, 0.06, 0.1, STILL_EDGE][i], look: m.look }));
const stillLayers = (vh: number): CloudLayer[] => STILL_LAYERS.map((l) => ({ ...l.look, edge: l.edge * vh, drift: 0, dissolve: 0 }));

// --- frost ---------------------------------------------------------------------------------------

interface FrostSeg {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** path distance from the seed, scaled by the seed's strength (corners grow farther) */
  d: number;
  w: number;
}

/**
 * Window frost: fern feathers from seeds at the corners and along the edges. A feather is a gently
 * curving stem with barbs on both sides at about 60° (ice is hexagonal), longest a third of the way
 * up and shortening to the tip; the long barbs carry barbs of their own. Grains of rime in between.
 */
function growFrost(vw: number, vh: number): FrostSeg[] {
  const r = rng(68_21);
  const segs: FrostSeg[] = [];
  const line = (x0: number, y0: number, x1: number, y1: number, d: number, w: number) => segs.push({ x0, y0, x1, y1, d, w });
  const barb = (x: number, y: number, a: number, len: number, d0: number, k: number, w: number, depth: number) => {
    const n = Math.max(1, Math.round(len / 3));
    const st = len / n;
    let px = x;
    let py = y;
    for (let i = 0; i < n; i++) {
      const nx = px + Math.cos(a) * st;
      const ny = py + Math.sin(a) * st;
      line(px, py, nx, ny, (d0 + i * st) / k, w);
      if (depth > 0 && i > 0 && len > 14) {
        const sub = (len - i * st) * 0.32;
        if (sub > 2) {
          for (const sd of [1, -1]) {
            const sa = a + sd * (Math.PI / 3);
            line(nx, ny, nx + Math.cos(sa) * sub, ny + Math.sin(sa) * sub, (d0 + i * st + sub) / k, w * 0.6);
          }
        }
      }
      px = nx;
      py = ny;
    }
  };
  const feather = (x: number, y: number, a: number, len: number, k: number, w: number) => {
    const turn = (r() - 0.5) * 0.006;
    const step = 2.4;
    let d = 0;
    for (let s = 0; s < len; s += step) {
      a += turn + (r() - 0.5) * 0.04;
      const nx = x + Math.cos(a) * step;
      const ny = y + Math.sin(a) * step;
      line(x, y, nx, ny, d / k, w);
      x = nx;
      y = ny;
      d += step;
      // barbs on both sides, a little irregular, longest about a third of the way up
      if (s > 4 && r() < 0.8) {
        const u = s / len;
        const env = Math.sin(Math.PI * Math.min(1, u * 1.35)) * (1 - u * 0.5);
        for (const sd of [1, -1]) {
          if (r() < 0.12) continue;
          const bl = len * 0.2 * env * (0.6 + r() * 0.6);
          if (bl < 2) continue;
          barb(x, y, a + sd * (Math.PI / 3) * (0.9 + r() * 0.2), bl, d, k, w * 0.62, bl > 12 ? 1 : 0);
        }
      }
    }
  };
  const corners: [number, number, number][] = [
    [0, 0, Math.PI / 4],
    [vw, 0, (3 * Math.PI) / 4],
    [0, vh, -Math.PI / 4],
    [vw, vh, (-3 * Math.PI) / 4],
  ];
  for (const [cx, cy, a0] of corners) {
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / (n - 1) - 0.5) * (Math.PI / 2) * 0.9 + (r() - 0.5) * 0.15;
      const ox = cx + (cx ? -1 : 1) * r() * 18;
      const oy = cy + (cy ? -1 : 1) * r() * 18;
      feather(ox, oy, a, 120 + r() * 160, 1, 1);
    }
  }
  // along the edges: smaller feathers pointing inward, reaching about half as far
  const edgeSeeds = Math.round((vw + vh) / 110);
  for (let i = 0; i < edgeSeeds; i++) {
    const side = Math.floor(r() * 4);
    const t = 0.1 + r() * 0.8;
    const [x, y, a] = side === 0 ? [t * vw, 0, Math.PI / 2] : side === 1 ? [t * vw, vh, -Math.PI / 2] : side === 2 ? [0, t * vh, 0] : [vw, t * vh, Math.PI];
    feather(x, y, a + (r() - 0.5) * 1.1, 40 + r() * 70, 0.55, 0.85);
  }
  // rime: grains, thick at the corners
  for (let i = 0; i < 900; i++) {
    const [cx, cy] = corners[i % 4];
    const rr = Math.pow(r(), 1.8) * 260;
    const th = r() * (Math.PI / 2);
    const x = cx ? cx - Math.cos(th) * rr : Math.cos(th) * rr;
    const y = cy ? cy - Math.sin(th) * rr : Math.sin(th) * rr;
    line(x, y, x + 0.6, y + 0.4, rr * 1.1, 1.6);
  }
  return segs.sort((p, q) => p.d - q.d);
}

/** How far the frost reaches (px of path from a corner) at an air temperature: none at or above 0 °C. */
export function frostReach(t: number): number {
  return t >= 0 ? 0 : Math.min(260, 50 + -t * 30);
}

// ---------------------------------------------------------------------------------------------------

function mountDay(hosts: LayerHosts, first: LayerState) {
  const room = hosts.room;
  const sky = hosts.sky;
  const raw = document.querySelector('[data-abisko-day]')?.textContent;
  if (!sky || !raw) return null;
  const data = JSON.parse(raw) as DayData;
  const payload = JSON.parse(room.querySelector('[data-room-payload]')?.textContent ?? '{}') as { grounds?: { day: string; dayHex: string; dayInk: string; dayInkMuted: string; dayAccent: string } };
  const gp = payload.grounds;
  if (!gp) return null;
  const debug = readDebug();
  const DAY: RGB = hexRGB(gp.dayHex);
  // the shade a quarter of the way to the day white: cloud shadow on a bright day is never deep
  const sw: RGB = data.shade ?? [136, 164, 190];
  const CLOUD_SHADE: RGB = [0, 1, 2].map((i) => Math.round(sw[i] + (DAY[i] - sw[i]) * 0.25)) as RGB;
  const lake = new Set(data.lake);

  const canvas = (z: number) => {
    const c = document.createElement('canvas');
    c.setAttribute('aria-hidden', 'true');
    Object.assign(c.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: String(z) });
    sky.appendChild(c);
    return c;
  };
  const frostC = canvas(4);
  const fxC = canvas(5);
  const fctx = frostC.getContext('2d')!;
  const xctx = fxC.getContext('2d')!;
  const maskC = document.createElement('canvas');
  const mctx = maskC.getContext('2d')!;
  // the frost and flakes canvases: full size only while the day is near (fxOn), one pixel otherwise
  let fxOn = false;
  const sizeFx = () => {
    for (const c of [frostC, fxC]) {
      const w = Math.round(W * dpr);
      const h = Math.round(H * dpr);
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
    }
    frostKey = '';
  };
  const releaseFx = () => {
    for (const c of [frostC, fxC]) c.width = c.height = 1;
    for (const c of [frostCache, frostLines]) if (c) c.width = c.height = 1;
    frostCache = null;
    frostLines = null;
    frostKey = '';
    fxDirty = false;
  };

  // the cloud bank (_cloud.ts): on the fixed sky host while it moves; under reduced motion and on
  // phones, a still bank drawn once into the gap itself, anchored to the page
  const gapEl = room.querySelector<HTMLElement>('[data-ground-gap][data-to="light"]');
  const cloudC = document.createElement('canvas');
  cloudC.setAttribute('aria-hidden', 'true');
  cloudC.className = 'cloud-bank';
  const bank = CloudBank.create(cloudC);
  if (bank) room.dataset.drift = '';
  // the ice's title (_Abisko.astro), in the gap above the day's first label
  const call = room.querySelector<HTMLElement>('[data-ice-call]');
  // the still bank's clean white ground (PANEL_TOP), behind the ice and everything else
  const panel = document.createElement('div');
  panel.setAttribute('aria-hidden', 'true');
  panel.dataset.dayPanel = '';
  Object.assign(panel.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '0', display: 'none', pointerEvents: 'none', zIndex: '0' });
  room.insertBefore(panel, sky);
  // the night ground's colour: the ground the room has just set (no style read)
  let nightCss = '';
  let nightRgb: RGB = [10, 22, 18];
  const nightRGB = (css?: string): RGB => {
    const c = css || getComputedStyle(room).getPropertyValue('--ambient');
    if (c !== nightCss) {
      nightCss = c;
      nightRgb = oklchToRGB(c) ?? [10, 22, 18];
    }
    return nightRgb;
  };
  const colours = (nightK: number, css?: string): CloudColours => ({ day: DAY, shade: CLOUD_SHADE, lit: [255, 255, 255], night: nightRGB(css), nightK });
  const gov = governor();

  // the caption line, in the rail under the photograph's caption (or under the day label below 960 px)
  const cap = document.createElement('p');
  cap.className = 'day-wind';
  cap.dataset.dayWind = '';
  // and under it in the rail, the ice's reminder (setHint)
  const hint = document.createElement('p');
  hint.className = 'day-wind day-ice';
  const placeCap = (vw: number) => {
    const at = vw >= RAIL_MIN_W ? room.querySelector('[data-room-now]') : room.querySelector('#day > .visit__label');
    if (at && cap.previousElementSibling !== at) at.after(cap);
  };

  const docTop = (el: HTMLElement | null) => (el ? el.getBoundingClientRect().top + window.scrollY : 0);

  // --- layout ---
  let W = 0;
  let H = 0;
  let gapTop = 0;
  let gapH = 0;
  let still = false;
  let stillDrawn = '';
  let frostSegs: FrostSeg[] = [];
  let frostCache: HTMLCanvasElement | null = null;
  let frostDrawnTo = -1;
  let frostLines: HTMLCanvasElement | null = null;
  let railEls: HTMLElement[] = [];
  let dpr = 1;
  /** a at which the near layer covers the whole viewport (moving), or the still bank does */
  let aCover = 1.5;
  /** a at which the near layer starts to dissolve, and at which the day switches on (_arrival.ts) */
  let aDis = 1.53;
  let aOn = 1.86;
  /** the still bank's foot and where the ice may start, px below the gap's top; the document y to which
   * its panel is solid */
  let stillFoot = 0;
  let stillIce = 0;
  let panelEnd = -Infinity;
  /** the document y of the title's foot (the rail's line takes over once it has scrolled away) */
  let callBottom = Infinity;
  /** a document y above which nothing of the ice is drawn (the still bank's solid part), or null */
  let clipY: number | null = null;
  const geometry = () => {
    gapTop = docTop(gapEl);
    gapH = gapEl?.offsetHeight ?? H * 2;
  };
  // Whether the bank is the still one. Reduced motion, phones and ?day=still say so at once; the governor's
  // last tier only while the passage is off screen (the still bank does not cover the top of the screen
  // where the moving one does, so a change in the middle of the passage showed the night ground there).
  let tierStill = gov.tier >= TIER_MAX;
  const wantStill = (st: LayerState) => {
    const t = gov.tier >= TIER_MAX;
    if (t !== tierStill) {
      const a = (st.scrollY + st.vh - gapTop) / Math.max(1, st.vh);
      if (!bank || !gapEl || a <= PASSAGE_FROM || a >= PASSAGE_TO) tierStill = t;
    }
    return st.reducedMotion || st.vw < STILL_MAX_W || debug.still || tierStill;
  };
  /** The baseline of an element's first line, viewport px (a zero-size inline-block sits on it). */
  const baseOf = (el: HTMLElement) => {
    const p = document.createElement('span');
    p.style.cssText = 'display:inline-block;width:0;height:0';
    el.appendChild(p);
    const y = p.getBoundingClientRect().top;
    p.remove();
    return y;
  };
  /** where the pinned title sits, viewport px: its name's baseline on the rail title's */
  let callTop = CALL_TOP_PX;
  /** the title is held at the top of the column (position: fixed) by the hold below */
  let callFixed = false;
  /** the page was carried in, not scrolled in: a chapter glide ended with the title held over the page it had carried
   * on past, or the day was there at once (a reload, a link, a jump: daySignal); the title goes once its hold has run */
  let carried = false;
  const placeCall = (st: LayerState) => {
    if (!call) return;
    call.toggleAttribute('data-still', still);
    const name = call.querySelector<HTMLElement>('h2');
    const railTitle = st.vw >= RAIL_MIN_W ? room.querySelector<HTMLElement>('.rail__title') : null;
    const inner = railTitle?.closest<HTMLElement>('.rail__inner');
    let top = CALL_TOP_PX;
    if (name && railTitle && inner) top = baseOf(railTitle) - inner.getBoundingClientRect().top + inner.scrollTop - (baseOf(name) - call.getBoundingClientRect().top);
    callTop = top;
    if (still && !callFixed) {
      call.style.top = '';
      return;
    }
    // pinned: the name's baseline on the rail title's, where the rail is pinned beside it
    call.style.top = `${top.toFixed(1)}px`;
  };
  const measure = (st: LayerState) => {
    const sizeChanged = st.vw !== W || st.vh !== H;
    W = st.vw;
    H = st.vh;
    const wasStill = still;
    still = wantStill(st);
    geometry();
    // the title: in the page where the bank is still, pinned on the rail title's line where it moves
    placeCall(st);
    dpr = layerDpr(gov.tier, Math.min(2, window.devicePixelRatio || 1), 'frost');
    if (fxOn) sizeFx();
    if (sizeChanged || !frostSegs.length) {
      frostSegs = growFrost(W, H);
      frostCache = null;
    }
    if (bank && gapEl) {
      if (still) {
        if (cloudC.parentElement !== gapEl) gapEl.prepend(cloudC);
        // The still bank ends in a soft foot a little above the ice's title (without one, 0.6 of a screen
        // above the gap's foot), across the whole width of the window, under the pinned rail as well as the
        // column. From under its solid part on down past the gap's foot the ground is the panel: clean white,
        // anchored to the page, so the bank and the panel cover the viewport before the room's ground turns,
        // and the title and the ice stand on white from the moment they scroll into view.
        const sg = stillGeometry(gapH, H, call && ice ? docTop(call) - gapTop : null);
        stillFoot = sg.foot;
        stillIce = sg.iceTop;
        const tall = stillFoot;
        const left = gapEl.getBoundingClientRect().left;
        Object.assign(cloudC.style, { position: 'absolute', left: `${-left}px`, top: '0', width: `${W}px`, height: `${tall}px`, pointerEvents: 'none', zIndex: '0' });
        const key = `${W}x${tall}x${H}x${left}`;
        if (stillDrawn !== key) {
          bank.resize(W, tall, Math.min(2, window.devicePixelRatio || 1));
          bank.draw(stillLayers(H), colours(1 - (st.ground.t ?? 0)), H, 7.3, [tall, H * STILL_FADE]);
          stillDrawn = key;
        }
        aCover = sg.cover;
        // the panel: solid until the viewport's bottom at the end of the ground's turn, and a little more
        panelEnd = gapTop + sg.panelSolidEnd;
        const fade = Math.round(H * PANEL_FADE);
        Object.assign(panel.style, {
          display: 'block',
          top: `${Math.round(gapTop + sg.panelTop - docTop(room))}px`,
          height: `${Math.round(sg.panelEnd - sg.panelTop)}px`,
          background: `linear-gradient(to bottom, var(--day-ground) 0, var(--day-ground) calc(100% - ${fade}px), color-mix(in oklab, var(--day-ground) 0%, transparent) 100%)`,
        });
        // nothing of the ice shows above the panel (a crack that runs up under the bank stops being drawn
        // under the bank's solid part)
        clipY = gapTop + sg.panelTop;
      } else {
        if (cloudC.parentElement !== sky) sky.prepend(cloudC);
        Object.assign(cloudC.style, { position: 'absolute', inset: '0', left: '0', top: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '3' });
        // the bank's canvas takes its full size only near the gap (drawCloud); until then it holds nothing
        if (wasStill || sizeChanged) cloudSized = false;
        stillDrawn = '';
        aCover = coverA();
        panel.style.display = 'none';
        panelEnd = -Infinity;
        clipY = null;
      }
      // where the ground may change: once the cloud covers the whole viewport
      gapEl.dataset.swap = (((aCover + SWAP_LEAD) - 0.5) * H / Math.max(1, gapH)).toFixed(4);
      // the dissolve starts where the ground has turned by the time the first pixel thins; the day
      // switches on where the last has gone
      aDis = dissolveStartA(aSwapEnd());
      aOn = dayOnA(aDis);
    }
    callBottom = call ? docTop(call) + call.offsetHeight : Infinity;
    ice?.clipTop(clipY);
    ice?.measure();
    railEls = [...room.querySelectorAll<HTMLElement>('.rail__inner > *')];
    placeCap(W);
  };

  // --- the bank: a = viewports scrolled since the gap's top met the viewport's bottom ---
  const aOf = (st: LayerState) => (st.scrollY + st.vh - gapTop) / st.vh;
  /** The swap's end, in a: the ground is day from here. */
  const aSwapEnd = () => 0.5 + ((Number(gapEl?.dataset.swap ?? 0.5) + 0.06) * gapH) / Math.max(1, H);
  let cloudOn = false;
  let cloudSized = false;
  let cloudDprNow = 0;
  const drawCloud = (st: LayerState, wind: { w: number; deg: number }) => {
    if (!bank || still) return;
    const a = aOf(st);
    const dEnd = aDis + DISSOLVE_SPAN;
    const on = a > -0.05 && a < dEnd + 0.05;
    // the canvas at full size from a screen before the bank rises until it has gone; one pixel otherwise
    const near = a > -1 && a < dEnd + 0.6;
    const want = layerDpr(gov.tier, Math.min(2, window.devicePixelRatio || 1), 'cloud');
    if (near && (!cloudSized || cloudDprNow !== want)) {
      bank.resize(W, H, want);
      cloudSized = true;
      cloudDprNow = want;
    } else if (!near && cloudSized) {
      bank.resize(1, 1, 1);
      cloudSized = false;
    }
    if (!on) {
      if (cloudOn) bank.clear();
      cloudOn = false;
      return;
    }
    cloudOn = true;
    const t = st.now / 1000;
    const east = Math.sin(((wind.deg + 180) * Math.PI) / 180) * Math.max(0.4, wind.w);
    const swapped = st.ground.t > 0.999;
    const dis = dissolveAt(a, aDis);
    const layers = MOVING.map((m, i): CloudLayer => {
      const edge = Math.max(H * (1 + m.c - m.r * a), H * (1 - a) + H * 0.04);
      const front = i === MOVING.length - 1;
      return { ...m.look, edge, drift: t * m.v * east, dissolve: front ? dis : 0, alpha: front || !swapped ? m.look.alpha : 0 };
    });
    bank.draw(layers, colours(1 - st.ground.t, st.ground.css), H, t);
  };

  // --- the rail over the bank: its text fades as the cloud climbs over it, switches to the day inks once,
  // while the bank covers it, and comes back as one piece with the day (Jack, October 2: the map used to wait
  // for the first row and left a hole under the dates): the title, the Sámi name, the dates, the map, the
  // caption and the wind line all take the day's beat. The caption's words still come only with a photograph
  // in view. Where the bank is still, they come back with the ground's turn, the map with them. ---
  let railTouched = false;
  /** the day's own lines (updateCap, setHint) set their own opacity, from the same signal */
  const ownOpacity = (el: HTMLElement) => el === cap || el === hint;
  const setRail = (st: LayerState) => {
    const a = aOf(st);
    const active = !!bank && st.vw >= RAIL_MIN_W && a > 0 && (still ? a < aSwapEnd() + RAIL_BACK + 0.05 : beat < 0.999 || a < aOn);
    if (!active) {
      if (railTouched) for (const el of railEls) if (!ownOpacity(el)) el.style.removeProperty('opacity');
      railTouched = false;
      ice?.railText(1);
      return;
    }
    railTouched = true;
    const back = still ? smooth((a - aSwapEnd()) / RAIL_BACK) : beat;
    // the ice's veils under the rail's words go with the words (where the bank is still the ice can be
    // live, on its white panel, while the rail's text is still away)
    ice?.railText(st.ground.t < 0.5 ? 0 : back);
    // the line where the bank first reads as cloud: the highest of the layers' heads, a little down
    const half = still
      ? gapTop - st.scrollY + H * (STILL_LAYERS[0].edge + 0.06)
      : Math.min(...MOVING.map((m) => Math.max(H * (1 + m.c - m.r * a), H * (1 - a) + H * 0.04))) + H * 0.06;
    const night = st.ground.t < 0.5;
    for (const el of railEls) {
      if (ownOpacity(el)) continue;
      let f = back;
      if (night) {
        const r = el.getBoundingClientRect();
        if (r.height === 0) continue;
        f = 1 - smooth((r.bottom - half) / (Math.min(r.height, 140) + H * 0.1));
      }
      el.style.opacity = f >= 0.999 ? '' : f.toFixed(3);
    }
  };

  // --- weather for the photograph in view ---
  let wNow: DW | null = data.weather[data.first] ?? null;
  const wind = { w: wNow?.w ?? 0, deg: wNow?.deg ?? 270 };
  let tNow = debug.frost ?? wNow?.t ?? 0;
  const pick = (st: LayerState) => {
    const id = st.active?.id;
    if (id && data.weather[id]) wNow = data.weather[id];
  };
  let capKey = '';
  let capO = '';
  /** The wind line: its words from the photograph in view, its opacity the day's signal itself. */
  const updateCap = (o: number) => {
    const op = o >= 0.999 ? '1' : o <= 0.001 ? '0' : o.toFixed(3);
    if (op !== capO) cap.style.opacity = capO = op;
    const w = wNow;
    if (!w) return;
    const ww = debug.wind ?? { w: w.w, deg: w.deg };
    const from = debug.wind ? compassOf(ww.deg) : w.from;
    const t = debug.frost ?? w.t;
    const key = `${ww.w}|${from}|${t}`;
    if (key === capKey) return;
    capKey = key;
    cap.textContent = `Snow drifting at the recorded wind · ${mph(ww.w)} mph from ${from} · ${degF(t)}`;
    cap.title = `${w.segment}: Open-Meteo ECMWF IFS model values for ${w.at}${w.basis === 'dog-yard' ? ' (the dog portraits carry no time; the time of Jack’s phone photograph from the dog yard)' : ''}, between the two model hours, at ${w.point.lat.toFixed(3)}° N ${w.point.lon.toFixed(3)}° E: wind at 33 ft ${mph(w.w)} mph (${w.w.toFixed(2)} m/s) from ${w.deg}°, air ${degF(w.t)} (${num(w.t, 1)} °C). No snow fell in that hour; the flakes are drawn.`;
  };

  // --- spindrift ---
  interface Flake {
    x: number;
    y: number;
    layer: number;
    ph: number;
    f: number;
    a: number;
  }
  // three depths: far flakes small and faint, the nearest few larger and soft, as if out of focus
  const LAYERS = [
    { r: 1.1, speed: 0.55, par: 0.12, alpha: 0.62, soft: 0.45 },
    { r: 1.7, speed: 0.8, par: 0.24, alpha: 0.6, soft: 0.5 },
    { r: 3.6, speed: 1.15, par: 0.38, alpha: 0.42, soft: 0.9 },
  ];
  const NMAX = 72;
  const fr = rng(1376);
  const flakes: Flake[] = Array.from({ length: NMAX }, (_, i) => ({ x: fr(), y: fr(), layer: i % 3, ph: fr() * Math.PI * 2, f: 0.4 + fr() * 0.9, a: 0 }));
  // shuffle so the first N of any density is spread over the layers and the screen
  const sprite = LAYERS.map((L) => {
    const c = document.createElement('canvas');
    const s = Math.ceil(L.r * 4 * dpr) + 2;
    c.width = c.height = s;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grd.addColorStop(0, 'rgba(104,128,160,0.9)');
    grd.addColorStop(1 - L.soft * 0.6, 'rgba(112,136,166,0.7)');
    grd.addColorStop(1, 'rgba(124,146,174,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, s, s);
    return c;
  });
  let lastNow = first.now;
  let lastScroll = first.scrollY;
  const windPx = (w: number) => 4 + 15 * w;
  const density = (w: number) => Math.min(1, 0.14 + w / 4.2);
  let fxDirty = false;
  const drawFx = (st: LayerState, dayK: number, dt: number) => {
    const ctx = xctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (fxDirty) ctx.clearRect(0, 0, st.vw, st.vh);
    fxDirty = false;
    if (dayK <= 0.01) return;
    const target = debug.wind ?? { w: wNow?.w ?? 0, deg: wNow?.deg ?? 270 };
    // ease towards the new photograph's wind over about a second and a half
    const k = Math.min(1, dt / 1500);
    wind.w += (target.w - wind.w) * k * 2;
    const dd = ((target.deg - wind.deg + 540) % 360) - 180;
    wind.deg = (wind.deg + dd * k * 2 + 360) % 360;
    const to = ((wind.deg + 180) * Math.PI) / 180;
    // looking down on the lake, north up: the flakes go where the wind blows
    const vx = Math.sin(to);
    const vy = -Math.cos(to);
    const n = Math.round(NMAX * density(wind.w));
    const dScroll = st.scrollY - lastScroll;
    const s = dt / 1000;
    const sp = windPx(wind.w);
    const turb = 3 + wind.w * 2.5;
    for (let i = 0; i < NMAX; i++) {
      const fl = flakes[i];
      const L = LAYERS[fl.layer];
      fl.a = still ? (i < n ? 1 : 0) : fl.a + ((i < n ? 1 : 0) - fl.a) * Math.min(1, s * 1.2);
      if (fl.a < 0.01 && i >= n) continue;
      if (!still) {
        fl.ph += s * fl.f * (0.8 + wind.w * 0.3);
        fl.x += ((vx * sp * L.speed + Math.cos(fl.ph * 1.3) * turb * 0.6) * s) / st.vw;
        fl.y += ((vy * sp * L.speed + Math.sin(fl.ph) * turb + 3) * s - dScroll * L.par) / st.vh;
        fl.x = ((fl.x % 1) + 1) % 1;
        fl.y = ((fl.y % 1) + 1) % 1;
      }
      const img = sprite[fl.layer];
      const size = img.width / dpr;
      ctx.globalAlpha = L.alpha * fl.a * dayK;
      ctx.drawImage(img, fl.x * (st.vw + 20) - 10 - size / 2, fl.y * (st.vh + 20) - 10 - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
    fxDirty = true;
  };

  // --- frost ---
  let reachNow = still ? frostReach(tNow) : 0;
  let frostKey = '';
  const frostRects = (st: LayerState) => {
    const out: DOMRect[] = [];
    for (const f of room.querySelectorAll<HTMLElement>('#day figure[data-photo], #day [data-clip], #day .team')) {
      const r = f.getBoundingClientRect();
      if (r.bottom > -20 && r.top < st.vh + 20) out.push(r);
    }
    return out;
  };
  const drawFrost = (st: LayerState, dayK: number, dt: number) => {
    // a phone's screen is small: the frost keeps the same share of it
    const target = frostReach(debug.frost ?? wNow?.t ?? tNow) * Math.min(1, Math.max(0.45, st.vw / 1200));
    if (still || debug.frost !== null) reachNow = target;
    else reachNow += Math.sign(target - reachNow) * Math.min(Math.abs(target - reachNow), (dt / 1000) * 90);
    const key = `${Math.round(reachNow)}|${st.scrollY}|${dayK.toFixed(2)}|${st.vw}x${st.vh}`;
    if (key === frostKey) return;
    frostKey = key;
    const ctx = fctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, st.vw, st.vh);
    if (dayK <= 0.01) return;
    // The crystals, grown into a cache: each frame draws only the segments the reach has newly passed,
    // each at the opacity it has once the frost has reached its target (the soft fade towards the target's
    // edge), so the growth costs a few strokes a frame and the grown frost is what it always was. A new
    // target (a warmer or colder photograph), or a reach that shrinks, starts the cache again.
    const rk = Math.round(reachNow);
    const T = Math.max(1, Math.round(target));
    // above freezing there is no frost: no cache is held for it
    if (rk <= 0 && target <= 0) {
      for (const c of [frostCache, frostLines]) if (c) c.width = c.height = 1;
      frostCache = null;
      frostLines = null;
      return;
    }
    const cw = Math.round(st.vw * dpr);
    const chh = Math.round(st.vh * dpr);
    if (!frostCache || frostCache.width !== cw || frostCache.height !== chh || frostCache.dataset.target !== String(T) || rk < frostDrawnTo - 12) {
      // two layers, the white edges under the lines, so a new segment's edge never covers an older line
      const c = frostCache ?? document.createElement('canvas');
      const l = frostLines ?? document.createElement('canvas');
      for (const x of [c, l]) {
        x.width = cw;
        x.height = chh;
        x.getContext('2d')!.clearRect(0, 0, cw, chh);
      }
      c.dataset.target = String(T);
      frostCache = c;
      frostLines = l;
      frostDrawnTo = -1;
    }
    if (rk > frostDrawnTo && frostLines) {
      const layers = [frostCache.getContext('2d')!, frostLines.getContext('2d')!];
      layers.forEach((g, pass) => {
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.lineCap = 'round';
        g.strokeStyle = pass ? 'rgba(104,136,174,0.55)' : 'rgba(255,255,255,0.9)';
        for (const sg of frostSegs) {
          if (sg.d <= frostDrawnTo) continue;
          if (sg.d > rk) break;
          const fade = 1 - smooth((sg.d - T * 0.7) / (T * 0.3));
          if (fade <= 0) continue;
          g.globalAlpha = fade;
          g.lineWidth = (pass ? 0.7 : 1.6) * sg.w;
          g.beginPath();
          g.moveTo(sg.x0 + (pass ? 0 : 0.4), sg.y0 + (pass ? 0 : 0.6));
          g.lineTo(sg.x1 + (pass ? 0 : 0.4), sg.y1 + (pass ? 0 : 0.6));
          g.stroke();
        }
        g.globalAlpha = 1;
      });
      frostDrawnTo = rk;
    }
    // a milky haze in the corners, as deep as the crystals
    ctx.globalAlpha = dayK;
    for (const [cx, cy] of [[0, 0], [st.vw, 0], [0, st.vh], [st.vw, st.vh]]) {
      const rad = Math.max(1, rk * 1.25);
      const grd = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      grd.addColorStop(0, 'rgba(196,214,234,0.6)');
      grd.addColorStop(0.5, 'rgba(208,224,240,0.26)');
      grd.addColorStop(1, 'rgba(220,232,244,0)');
      ctx.fillStyle = grd;
      ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    }
    ctx.globalAlpha = dayK;
    ctx.drawImage(frostCache, 0, 0, st.vw, st.vh);
    if (frostLines) ctx.drawImage(frostLines, 0, 0, st.vw, st.vh);
    ctx.globalAlpha = 1;
    // never up to a photograph: cut a soft margin around every one on screen. The soft-edged cut-outs are
    // drawn at a quarter of CSS resolution (a blur there is cheap) and laid on scaled up.
    const q = 0.25;
    const mw = Math.ceil(st.vw * q);
    const mh = Math.ceil(st.vh * q);
    if (maskC.width !== mw || maskC.height !== mh) {
      maskC.width = mw;
      maskC.height = mh;
    }
    mctx.setTransform(1, 0, 0, 1, 0, 0);
    mctx.clearRect(0, 0, mw, mh);
    mctx.filter = `blur(${(6 * q).toFixed(2)}px)`;
    mctx.fillStyle = '#000';
    for (const r of frostRects(st)) mctx.fillRect((r.left - 18) * q, (r.top - 18) * q, (r.width + 36) * q, (r.height + 36) * q);
    mctx.filter = 'none';
    ctx.globalCompositeOperation = 'destination-out';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(maskC, 0, 0, mw / q, mh / q);
    ctx.globalCompositeOperation = 'source-over';
  };

  // --- the ice under the pointer (_ice.ts) ---
  const iceDebug = readIceDebug();
  const ice = iceDebug === 'off' ? null : mountIce(room, sky, lake, iceDebug, (kind, byGhost) => onFracture(kind, byGhost));
  // Where the ground is ice. The ice's range runs from the top of the cloud gap down (its host lies behind
  // this sky host, so the bank is always over it); what bounds it at the top is the state, not a place on
  // the page. `k` is the ice's opacity and whether it is live (it takes clicks while k is above nothing);
  // `top` a document y above which a bank anchored to the page still lies.
  // - Moving: k is the day's signal itself (daySignal below), the same number the flakes and the frost are
  //   drawn with: they are on screen together or not at all, and the ice is at full strength whenever they
  //   are. The signal comes on only where the cloud has gone from every pixel, so none of the ice is ever
  //   seen through the bank or on the night ground.
  // - Still (reduced motion, phones, the last tier): the bank is anchored in the gap and ends in a soft
  //   foot above the title; ice starts where that foot has thinned to about a third, and the foot, lying
  //   over the ice, fades whatever runs up under it. There the ground is the panel, white whatever the
  //   room's ground is doing, so the ice is live as soon as it scrolls into view: full while the panel
  //   reaches the viewport's bottom, and the day's signal after that (the room's ground has turned by then).
  // - At the day's far end, either way: the range runs on through the dusk gap, and what bounds the ice is
  //   the ground again. It is whole while the ground is day (the last rows, the open white below them) and
  //   fades with the ground's first leaving of day (iceDusk, _arrival.ts), ahead of the flakes and the frost,
  //   which go on to the blue hour: live fractures fade out with it, and none is seen over the twilight.
  const iceAt = { k: 0, top: -Infinity };
  const iceGround = (st: LayerState, day: number) => {
    iceAt.k = st.ground.phase === 'blue-hour' ? day * iceDusk(st.ground.t) : day;
    iceAt.top = -Infinity;
    if (!bank || !gapEl || !still) return iceAt;
    iceAt.top = gapTop + stillIce;
    if (st.scrollY + H <= panelEnd) iceAt.k = 1;
    return iceAt;
  };

  // --- the day is here: one signal, 0..1, for the flakes, the frost, the ice, its title and the rail's
  // lines (Jack, October 2, asked that the ice take cracks only once the flakes have appeared).
  // Moving: it latches on where the cloud has gone from the whole screen (aOn) and comes in over DAY_IN_MS
  // in time, not with the scroll, so there is no place to stop where the snow shows and the ice is half
  // there; scrolling back up it goes the same way, and by the scroll alone just above the line, before the
  // cloud forms again. At the day's far end it follows the ground into the dusk, as it always did.
  // Still (reduced motion, phones) and without WebGL: it is the ground's own turn, with the scroll.
  let dayOn = false;
  let dayP = -1;
  /** the beat alone, 0..1: the signal without the ground's share (the rail takes it; its inks follow the ground) */
  let beat = 0;
  const daySignal = (st: LayerState, near: boolean, dt: number) => {
    const ground = near ? smooth((st.ground.t - 0.5) / 0.5) : 0;
    if (!bank || still) {
      dayOn = ground > 0.5;
      dayP = -1;
      beat = 1;
      return ground;
    }
    const a = aOf(st);
    dayOn = dayLatch(a, dayOn, aOn);
    // not seen yet (the page opened here, or came from far away): no fade to play. November 5 (Jack): an arrival
    // that finds the day already there is carried, as the chapter glide is: the title shows, holds, and goes, rather
    // than standing on its card over the dogs until the visitor scrolls
    if (!near || dayP < 0) {
      dayP = near ? (dayOn ? 1 : 0) : -1;
      if (dayP === 1) carried = true;
    }
    else dayP = clamp01(dayP + (dayOn ? dt / DAY_IN_MS : -dt / DAY_OUT_MS));
    beat = dayP < 0 ? (a >= aOn ? 1 : 0) : smooth(dayP) * dayBound(a, aOn);
    return ground * beat;
  };

  // --- the ice's title. Where the bank moves it is pinned at the top of the column and its opacity is the
  // day's signal: it comes in with the snow, the frost, the live ice and the rail. Where the bank is still
  // it is in the page, on the bank's white panel, simply there. It goes:
  // - for good, in a quick fade, at the visitor's first click or tap on the ice (anywhere, whenever);
  // - where it is pinned, as soon as they scroll on once it has appeared: a few px from where the scroll came
  //   to rest, or, if the scroll that brought it in never rested, a third of a screen past where it appeared.
  //   Gone that way, it is back only if they go up through the cloud and come down again.
  // Resting or moving the pointer, and the cracks that grows, leave it alone. Nothing moves when it goes.
  const coarse = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  let callGone = false; // dismissed by a click or tap
  let callScrolled = false; // dismissed by scrolling on
  let callOut = false; // its fade out has been started
  let callVis = false; // it is on screen (the data-on attribute: its sentence takes the ice's veil)
  let callWant = false;
  let callAt = 0;
  let callRest = false;
  let callMoveT = 0;
  let callLastY = 0;
  let callO = '';
  // the hold (CALL_HOLD_MS): when it ends (ms; -1 before it starts); held at the top of the column (fixed)
  // while the page has run on past the title's place, on its card (opaque, fitted to its lines: _Abisko.astro)
  let holdUntil = -1;
  let callPanel = false;
  let unfixAt = -1;
  if (call && ice) call.style.color = gp.dayInk;
  const setPanel = (on: boolean) => {
    if (!call || on === callPanel) return;
    callPanel = on;
    call.toggleAttribute('data-panel', on);
  };
  const fixCall = () => {
    if (!call || callFixed) return;
    const r = call.getBoundingClientRect();
    callFixed = true;
    // (its width is its lines' own, fit-content: rounded up, never down, or the longer line would wrap)
    Object.assign(call.style, { position: 'fixed', left: `${r.left.toFixed(1)}px`, width: `${Math.ceil(r.width)}px`, top: `${callTop.toFixed(1)}px`, bottom: 'auto', zIndex: '3' });
    // the gap is its own layer under the day's rows (Room.astro): lift it while the title is held over them
    if (gapEl) gapEl.style.zIndex = '2';
  };
  const unfixCall = () => {
    if (!call || !callFixed) return;
    callFixed = false;
    carried = false;
    unfixAt = -1;
    Object.assign(call.style, { position: '', left: '', width: '', bottom: '', zIndex: '' });
    if (gapEl) gapEl.style.zIndex = '';
    call.style.top = still && bank ? '' : `${callTop.toFixed(1)}px`;
    setPanel(false);
  };
  /** Hold the title on screen: fixed at the top of the column once its own place has gone up past there
   * (pinned: the gap's foot pushes the sticky title off; in the page: its place scrolls above the top), with a
   * card of the day ground under it while it is held over the page. */
  const holdCall = (st: LayerState) => {
    if (!call) return;
    if (!callFixed) {
      const r = call.getBoundingClientRect();
      if (r.top < callTop - 0.5) fixCall();
      else return;
    } else if (still && bank && gapEl) {
      // in the page: back to its place once that is on screen below the top again
      const natural = gapEl.getBoundingClientRect().bottom - (H * CALL_BOTTOM_VH) / 100 - call.offsetHeight;
      if (natural >= callTop) {
        unfixCall();
        return;
      }
    }
    // held over the page (photographs, a story's words): its card under it, so nothing shows through
    setPanel(true);
  };
  const setVis = (on: boolean) => {
    if (!call || on === callVis) return;
    callVis = on;
    call.toggleAttribute('data-on', on);
    // its lines join or leave the text the ice keeps a veil under (pinned, they are read with the rail's)
    if (still && bank) ice?.measure();
    else ice?.retext();
  };
  const dismissCall = (why: 'click' | 'scroll') => {
    if (!call || !ice) return;
    if (why === 'click') callGone = true;
    else callScrolled = true;
    if (callOut) return;
    callOut = true;
    call.style.transition = `opacity ${why === 'click' ? CALL_CLICK_MS : CALL_SCROLL_MS}ms ease`;
    call.style.opacity = callO = '0';
    setVis(false);
    if (callFixed) unfixAt = performance.now() + (why === 'click' ? CALL_CLICK_MS : CALL_SCROLL_MS) + 50;
  };
  const updateCall = (st: LayerState, day: number) => {
    if (!call || !ice) return;
    // a held title that has been dismissed goes back to its place once its fade has run
    if (callFixed && unfixAt >= 0 && st.now >= unfixAt) {
      unfixCall();
      // in the page (still), it is part of the page again: there, nothing but a click takes it for good
      if (still && bank && !callGone) {
        callScrolled = callOut = false;
        call.style.transition = 'none';
        call.style.opacity = callO = '1';
      }
    }
    if (callGone) return;
    const pinned = !(still && bank);
    // gone by scrolling on: armed again once the visitor is back above the line and the day has gone
    if (callScrolled && pinned && !dayOn && day <= 0.001) {
      callScrolled = callOut = false;
      holdUntil = -1;
    }
    if (callScrolled) return;
    if (!pinned) {
      // In the page (reduced motion, phones): the hold starts when the title is well on screen, and if the
      // page is flung on past it before the hold has run, it is held at the top for the rest of it, then goes
      // at the next scroll (and is back in its place in the page).
      const r = callFixed ? null : call.getBoundingClientRect();
      if (holdUntil < 0 && r && r.bottom > 0 && r.top < H * 0.8) holdUntil = st.now + CALL_HOLD_MS;
      const holding = holdUntil >= 0 && st.now < holdUntil;
      if (holding) {
        holdCall(st);
        callAt = callLastY = st.scrollY;
      } else if (callFixed && unfixAt < 0) {
        if (carried || callScrolledAway(st.scrollY - callAt, true, H)) dismissCall('scroll');
        else holdCall(st);
      }
      if (callO !== '1' && !callOut) {
        call.style.transition = 'none';
        call.style.opacity = callO = '1';
      }
      setVis(true);
      return;
    }
    // November 3: it speaks of the ice, so at the day's far end it goes with the ice (iceGround), ahead of the snow:
    // where the dusk has taken the ice it is neither shown nor held (landing in the gap above the ending, or coming
    // up from the storm, held it on its card over the dusk at the snow's strength, where no click found ice and no
    // scroll took it). `o` is its own signal: the day's, and the ice's share of it in the dusk.
    const dusk = st.ground.phase === 'blue-hour' ? iceDusk(st.ground.t) : 1;
    const o = day * dusk;
    const want = dayOn && st.ground.t > 0.5 && dusk > 0;
    if (want) {
      if (!callWant) {
        callAt = callLastY = st.scrollY;
        callRest = false;
        callMoveT = st.now;
      }
      // the hold: no scroll dismisses the title until CALL_HOLD_MS after it is fully shown; meanwhile it is
      // kept on screen however far the page runs on, and "scrolling on" is measured from where the page is
      // when the hold ends
      if (holdUntil < 0 && o >= 0.999) holdUntil = st.now + CALL_HOLD_MS;
      const holding = holdUntil < 0 || st.now < holdUntil;
      if (holding) {
        callAt = callLastY = st.scrollY;
        callRest = true;
        callMoveT = st.now;
      } else {
        if (carried && callFixed) {
          callWant = false;
          dismissCall('scroll');
          return;
        }
        // carried to where the title is in its own place: from here it is the visitor's scroll that takes it
        carried = false;
        if (st.scrollY !== callLastY) callMoveT = st.now;
        else if (!callRest && st.now - callMoveT > CALL_REST_MS) {
          callRest = true;
          callAt = st.scrollY;
        }
        callLastY = st.scrollY;
        if (callScrolledAway(st.scrollY - callAt, callRest, H)) {
          callWant = false;
          dismissCall('scroll');
          return;
        }
      }
    } else if (o <= 0.001) holdUntil = -1;
    callWant = want;
    const op = o >= 0.999 ? '1' : o <= 0.001 ? '0' : o.toFixed(3);
    if (op !== callO) {
      call.style.transition = 'none';
      call.style.opacity = callO = op;
    }
    setVis(o > 0.5);
    // held on screen while it shows; back in its place once it has gone with the day
    if (o > 0.001 && want) holdCall(st);
    else if (o <= 0.001) unfixCall();
  };
  // A glide by the chapter card (components/room/chapter-rail.ts) that ends with the title held on its card: where its
  // own place is on the screen (a glide up into the lake) it goes back there, off its card; where the glide has carried
  // the page on past it (down to the dogs) it goes once its hold has run, as if the visitor had scrolled on, rather than
  // standing over the chapter until the next scroll. A glide that ends on its place after it had gone by scrolling on
  // (the lake's chapter, from below) brings it back there: the visitor asked for the lake. A click on the ice still
  // takes it for good. A visitor's own scroll or fling keeps the rules above.
  addEventListener('chapterglide', (e) => {
    const phase = (e as CustomEvent<{ phase?: string }>).detail?.phase;
    if (phase === 'start') carried = false;
    if (phase !== 'end' || !call || !ice) return;
    const g = gapEl?.getBoundingClientRect();
    if (!g) return;
    const pinned = !(still && bank);
    // its own place: pinned, at the top of the column while the gap spans it; in the page (the still states), the
    // gap's foot less CALL_BOTTOM_VH (holdCall)
    const home = pinned ? g.top <= callTop + 0.5 && g.bottom >= callTop + call.offsetHeight : g.bottom - (H * CALL_BOTTOM_VH) / 100 - call.offsetHeight >= callTop;
    if (callFixed) {
      if (home) unfixCall();
      else carried = true;
    } else if (pinned && home && dayOn && callScrolled && !callGone) {
      callScrolled = callOut = false;
      holdUntil = -1;
      call.style.transition = `opacity ${DAY_IN_MS}ms ease`;
      call.style.opacity = callO = '1';
    }
  });
  function onFracture(kind: 'click' | 'dwell' | 'trail', byGhost = false) {
    if (!call) return;
    // from the first fracture on, the name carries its halo (_Abisko.astro): there may be black ice under it
    call.dataset.halo = '';
    // (the ghost pointer's click leaves the title up for the visitor's own: _ice.ts)
    if (kind === 'click' && !byGhost && !callGone) dismissCall('click');
  }
  // the rail's line, once the title has gone: the same thing said small. It comes in over HINT_MS and
  // otherwise takes the day's signal, like the wind line above it.
  hint.textContent = coarse ? 'The ice cracks where you tap.' : 'The ice cracks where you click.';
  const HINT_MS = 600;
  let hintP = 0;
  let hintO = '';
  const setHint = (st: LayerState, day: number, dt: number) => {
    const rail = st.vw >= RAIL_MIN_W && !!ice;
    if (rail && cap.nextElementSibling !== hint && cap.parentElement) cap.after(hint);
    else if (!rail && hint.parentElement) hint.remove();
    // the title is the one saying it until it has been dismissed (or, where it is in the page, scrolled past)
    const titled = !!call && !callGone && !callScrolled && !(still && bank && st.scrollY > callBottom);
    const on = rail && ice!.inRange(st) && !titled;
    hintP = clamp01(hintP + (on ? dt : -dt) / HINT_MS);
    // (in the dusk it goes with the ice it speaks of, ahead of the snow)
    const o = smooth(hintP) * day * (st.ground.phase === 'blue-hour' ? iceDusk(st.ground.t) : 1);
    const op = o >= 0.999 ? '1' : o <= 0.001 ? '0' : o.toFixed(3);
    if (op !== hintO) hint.style.opacity = hintO = op;
  };

  // --- the sled team ---
  const teamFrame = mountTeam(room, debug.still);

  // --- whiteout debug: scroll to the requested point ---
  if (debug.whiteout !== null && gapEl) {
    const go = () => window.scrollTo({ top: docTop(gapEl) - window.innerHeight + debug.whiteout! * window.innerHeight, behavior: 'instant' as ScrollBehavior });
    go();
    window.addEventListener('load', () => setTimeout(go, 50));
  }

  const perf = new URLSearchParams(location.search).has('perf') ? { drift: 0, fx: 0, team: 0, n: 0 } : null;
  if (perf) (window as unknown as { __dayPerf: typeof perf }).__dayPerf = perf;
  measure(first);
  window.addEventListener('resize', () => (W = -1), { passive: true });
  window.addEventListener('load', () => (W = -1));
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(() => (W = -1));
    ro.observe(room);
    if (gapEl) ro.observe(gapEl);
  }

  let tierSeen = gov.tier;
  return (st: LayerState) => {
    if (W === -1 || st.vw !== W || st.vh !== H || tierSeen !== gov.tier || still !== wantStill(st)) {
      tierSeen = gov.tier;
      measure(st);
    }
    const dt = Math.min(100, Math.max(0, st.now - lastNow));
    lastNow = st.now;
    pick(st);
    const T0 = performance.now();
    // the gap's place is read every frame, so a layout change above it (a disclosure opening, a
    // photograph loading) never leaves the bank or the swap a frame behind
    geometry();
    const dayRec = st.sections.find((s) => s.id === 'day');
    const near = !!dayRec && dayRec.top < st.scrollY + st.vh * 2 && dayRec.bottom > st.scrollY - st.vh;
    // the one signal: the flakes, the frost, the ice, its title and the rail all take it
    const day = daySignal(st, near, dt);
    drawCloud(st, wind);
    setRail(st);
    const T1 = performance.now();
    // phones: no flakes; reduced motion (and ?day=still): a light fixed scatter
    const snowOn = st.vw >= STILL_MAX_W;
    if (near && !fxOn) {
      fxOn = true;
      sizeFx();
    }
    if (near && fxOn) {
      drawFx(st, snowOn ? day : 0, dt);
      // the ice keeps its growth on phones (taps); it is still under reduced motion and at the still tier
      if (ice) {
        const at = iceGround(st, day);
        ice.frame(st, at.k, st.reducedMotion || debug.still || gov.tier >= TIER_MAX, at.top);
      }
      drawFrost(st, st.vw < STILL_MAX_W ? day * 0.8 : day, dt);
    } else if (fxOn) {
      fxOn = false;
      releaseFx();
      // gone on into the night past the day: the ice lets go of what it holds (above the day it keeps it,
      // as before: fractures the visitor left return with the snow)
      if (dayRec && st.scrollY > dayRec.bottom) ice?.release();
    }
    updateCall(st, day);
    const T2 = performance.now();
    updateCap(snowOn ? day : 0);
    setHint(st, day, dt);
    teamFrame?.(st);
    const T3 = performance.now();
    if (perf) {
      perf.drift += T1 - T0;
      perf.fx += T2 - T1;
      perf.team += T3 - T2;
      perf.n++;
    }
    lastScroll = st.scrollY;
  };
}

const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const compassOf = (deg: number) => POINTS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

let frameFn: ((st: LayerState) => void) | null = null;
registerRoomLayer('abisko', {
  animate: true,
  // frames from a screen before the cloud gap to a screen past the day section; none at night
  wants(st) {
    if (!frameFn) return false;
    const d = st.sections.find((x) => x.id === 'day');
    if (!d) return false;
    // the gap before the day is 185vh; two screens before the day's top is soon enough
    return d.top - st.vh * 2 < st.scrollY + st.vh * 2 && d.bottom > st.scrollY - st.vh;
  },
  mount(hosts, state) {
    if (new URLSearchParams(location.search).get('day') !== 'off') frameFn = mountDay(hosts, state);
  },
  frame(state) {
    frameFn?.(state);
  },
});
