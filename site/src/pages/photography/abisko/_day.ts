// The Abisko room's day layer (registered on the room's layer hook, components/room/layers.ts), all of
// it behind the photographs, on the fixed sky host:
// - the whiteout: a cloud bank of four layers (_cloud.ts) rises from under the first night's story,
//   never behind it, as the gap before the day section scrolls through; it covers the screen and thins
//   away into the day page, white into white. The ground holds night under it and changes only once it
//   covers the whole viewport (the gap's data-swap, read by room-client.ts). The pinned rail's text fades
//   as the cloud climbs over it, switches to the day inks once while it is covered, and comes back.
// - spindrift: sparse flakes in the margins and gutters, moving at the bearing and relative speed of
//   the recorded 10 m wind for the photograph in view, denser and faster when it blew harder;
// - frost at the viewport's edges, its reach from the recorded air temperature (colder, deeper),
//   never up to a photograph;
// - in the ice-fishing and lake rows, a hairline crack grown from under a resting pointer in the
//   pattern of the room's ice-crack photograph, then healing;
// - one caption line in the rail: the wind and temperature it is drawing (in mph and °F, units.ts).
// The sled team over the dog rows is _team.ts.
//
// Everything stops while the day section and its gap are off screen, and the canvases let go of their
// memory (the cloud bank's, the frost's and the flakes' are each a full screen at device resolution) until
// the visitor comes near again. Their resolution follows the room's governor (components/room/governor.ts).
// Reduced motion and phones get
// still end states: a still bank drawn once into the gap, anchored to the page, a light fixed scatter of flakes (reduced motion at
// rail widths only), the frost at its reach without growth, no crack.
//
// Debug: ?day=whiteout:0.6 scrolls to that point of the whiteout, in viewport heights scrolled since the
// gap's top met the viewport's bottom (about 0.9: the story has left; 1.5: covered; 1.7: the day's first
// row comes up; 2: clear); ?day=still forces the still states;
// ?day=off leaves the layer out; ?perf collects its time per frame in window.__dayPerf;
// ?wind=6,270 (m/s, from degrees) and ?frost=-12 (°C) override the record; ?crack=900,-20 grows a
// crack at that x on the screen and that y below the top of the ice-crack row, and holds it.
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { mountTeam } from './_team';
import { CloudBank, oklchToRGB, type CloudColours, type CloudLayer } from './_cloud';
import { degF, mph } from '../../../components/ledger/units';
import { governor, layerDpr, TIER_MAX } from '../../../components/room/governor';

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
  const crack = q.get('crack')?.split(',').map(Number);
  return {
    whiteout: wo ? Number(wo[1]) : null,
    still: day === 'still',
    wind: wind && wind.length === 2 && wind.every(Number.isFinite) ? { w: wind[0], deg: wind[1] } : null,
    frost: frost !== null && Number.isFinite(Number(frost)) ? Number(frost) : null,
    crack: crack && crack.length === 2 && crack.every(Number.isFinite) ? { x: crack[0], y: crack[1] } : null,
  };
}

// --- the cloud bank's geometry -------------------------------------------------------------------
// In viewport heights. a = 0 when the gap's top meets the viewport's bottom; the gap is 1.7 viewports.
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
/** below a layer's top line, how far down it is opaque everywhere (heads, valleys and the soft ramp) */
const OPAQUE = 0.68;
/** a at which the near layer covers the viewport */
const coverA = () => (1 + MOVING[3].c + OPAQUE) / MOVING[3].r;
/** the near layer thins to nothing over this span of a, after the ground has turned */
const DISSOLVE_START = 1.6;
const DISSOLVE_END = 2.02;
/** the rail's text comes back over this span of a once the ground is day */
const RAIL_BACK = 0.12;
/** the still bank, anchored in the gap: top lines in viewport heights below the gap's top */
const STILL_LAYERS: { edge: number; look: Look }[] = MOVING.map((m, i) => ({ edge: [0.02, 0.06, 0.1, 0.14][i], look: m.look }));
const STILL_OPAQUE = STILL_LAYERS[3].edge + OPAQUE;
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

// --- the crack -------------------------------------------------------------------------------------

interface CrackSeg {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  d: number;
  w: number;
  milk: number;
}
interface Crack {
  x: number;
  y: number;
  segs: CrackSeg[];
  len: number;
  born: number;
  hold: boolean;
}

/** A crack like the room's ice-crack photograph: long, nearly straight primaries from one node, fine branches. */
function makeCrack(x: number, y: number, seed: number, now: number, hold = false): Crack {
  const r = rng(seed);
  const segs: CrackSeg[] = [];
  const n = 4 + Math.floor(r() * 3);
  const start = r() * Math.PI * 2;
  const run = (px: number, py: number, a: number, len: number, d0: number, w: number, milk: number, depth: number) => {
    let d = d0;
    let s = 0;
    while (s < len) {
      const step = depth === 0 ? 34 + r() * 60 : 14 + r() * 26;
      a += (r() - 0.5) * (depth === 0 ? 0.12 : 0.3);
      const nx = px + Math.cos(a) * step;
      const ny = py + Math.sin(a) * step;
      segs.push({ x0: px, y0: py, x1: nx, y1: ny, d, w: w * (1 - (0.5 * s) / len), milk: milk * Math.max(0, 1 - s / (len * 0.45)) });
      px = nx;
      py = ny;
      d += step;
      s += step;
      if (depth < 2 && r() < (depth === 0 ? 0.42 : 0.2)) {
        const side = r() < 0.5 ? -1 : 1;
        run(px, py, a + side * (0.4 + r() * 0.6), (len - s) * (0.25 + r() * 0.35) + 20, d, w * 0.55, milk * 0.3, depth + 1);
      }
    }
  };
  for (let i = 0; i < n; i++) {
    const a = start + (i / n) * Math.PI * 2 + (r() - 0.5) * 0.7;
    run(x, y, a, 220 + r() * 380, 0, 1, 1, 0);
  }
  const len = segs.reduce((m, s) => Math.max(m, s.d + Math.hypot(s.x1 - s.x0, s.y1 - s.y0)), 0);
  return { x, y, segs, len, born: now, hold };
}

const CRACK_GROW_MS = 1300;
const CRACK_HOLD_MS = 1600;
const CRACK_HEAL_MS = 2600;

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
  let lakeRows: HTMLElement[] = [];
  let railEls: HTMLElement[] = [];
  let dpr = 1;
  /** a at which the near layer covers the whole viewport (moving), or the still bank does */
  let aCover = 1.5;
  const geometry = () => {
    gapTop = docTop(gapEl);
    gapH = gapEl?.offsetHeight ?? H * 2;
  };
  const measure = (st: LayerState) => {
    const sizeChanged = st.vw !== W || st.vh !== H;
    W = st.vw;
    H = st.vh;
    const wasStill = still;
    still = st.reducedMotion || st.vw < STILL_MAX_W || debug.still || gov.tier >= TIER_MAX;
    geometry();
    dpr = layerDpr(gov.tier, Math.min(2, window.devicePixelRatio || 1), 'frost');
    if (fxOn) sizeFx();
    if (sizeChanged || !frostSegs.length) {
      frostSegs = growFrost(W, H);
      frostCache = null;
    }
    if (bank && gapEl) {
      if (still) {
        if (cloudC.parentElement !== gapEl) gapEl.prepend(cloudC);
        // the still bank runs on past the gap's foot, solid, behind the day's first rows, and fades out
        // there on the day ground: so it covers the viewport before the ground turns
        // and across the whole width of the window, under the pinned rail as well as the column
        const tall = gapH + H * 0.7;
        const left = gapEl.getBoundingClientRect().left;
        Object.assign(cloudC.style, { position: 'absolute', left: `${-left}px`, top: '0', width: `${W}px`, height: `${tall}px`, pointerEvents: 'none', zIndex: '0' });
        const key = `${W}x${gapH}x${H}x${left}`;
        if (stillDrawn !== key) {
          bank.resize(W, tall, Math.min(2, window.devicePixelRatio || 1));
          bank.draw(stillLayers(H), colours(1 - (st.ground.t ?? 0)), H, 7.3, [tall, H * 0.3]);
          stillDrawn = key;
        }
        aCover = STILL_OPAQUE + 1;
      } else {
        if (cloudC.parentElement !== sky) sky.prepend(cloudC);
        Object.assign(cloudC.style, { position: 'absolute', inset: '0', left: '0', top: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '3' });
        // the bank's canvas takes its full size only near the gap (drawCloud); until then it holds nothing
        if (wasStill || sizeChanged) cloudSized = false;
        stillDrawn = '';
        aCover = coverA();
      }
      // where the ground may change: once the cloud covers the whole viewport
      gapEl.dataset.swap = (((aCover + 0.03) - 0.5) * H / Math.max(1, gapH)).toFixed(4);
    }
    lakeRows = [...room.querySelectorAll<HTMLElement>('#day [data-photo]')]
      .filter((f) => lake.has(f.dataset.photo ?? ''))
      .map((f) => f.closest<HTMLElement>('.row') ?? f);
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
    const on = a > -0.05 && a < DISSOLVE_END + 0.05;
    // the canvas at full size from a screen before the bank rises until it has gone; one pixel otherwise
    const near = a > -1 && a < DISSOLVE_END + 0.6;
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
    const dis = smooth((a - DISSOLVE_START) / (DISSOLVE_END - DISSOLVE_START));
    const layers = MOVING.map((m, i): CloudLayer => {
      const edge = Math.max(H * (1 + m.c - m.r * a), H * (1 - a) + H * 0.04);
      const front = i === MOVING.length - 1;
      return { ...m.look, edge, drift: t * m.v * east, dissolve: front ? dis : 0, alpha: front || !swapped ? m.look.alpha : 0 };
    });
    bank.draw(layers, colours(1 - st.ground.t, st.ground.css), H, t);
  };

  // --- the rail over the bank: its text fades as the cloud climbs over it, switches to the day inks
  // once, while the bank covers it, and comes back ---
  let railTouched = false;
  let mapTouched = false;
  /** The day map comes in with the day's first row: from nothing as the row's top enters the screen to
   * full as the row's top reaches the map's own top edge in the pinned rail, so the two arrive together
   * and the map never stands alone on an empty white screen. */
  const setMap = (st: LayerState) => {
    const map = room.querySelector<HTMLElement>('.rail [data-map]');
    const row = room.querySelector<HTMLElement>('#day > .row, #day > .row-wrap');
    if (!map || !row || st.vw < RAIL_MIN_W) return;
    const rowTop = row.getBoundingClientRect().top;
    const mapTop = map.getBoundingClientRect().top;
    const k = st.ground.t < 0.5 ? 0 : smooth((st.vh - rowTop) / Math.max(1, st.vh - mapTop));
    if (k >= 0.999) {
      if (mapTouched) map.style.removeProperty('opacity');
      mapTouched = false;
      return;
    }
    mapTouched = true;
    map.style.opacity = k.toFixed(3);
  };
  const setRail = (st: LayerState) => {
    setMap(st);
    const a = aOf(st);
    const active = !!bank && st.vw >= RAIL_MIN_W && a > 0 && a < aSwapEnd() + RAIL_BACK + 0.05;
    if (!active) {
      if (railTouched) for (const el of railEls) if (!el.matches('[data-map]')) el.style.removeProperty('opacity');
      railTouched = false;
      return;
    }
    railTouched = true;
    const back = smooth((a - aSwapEnd()) / RAIL_BACK);
    // the line where the near layer is about half opaque (its heads' tops plus a little)
    // the line where the bank first reads as cloud: the highest of the layers' heads, a little down
    const half = still
      ? gapTop - st.scrollY + H * (STILL_LAYERS[0].edge + 0.06)
      : Math.min(...MOVING.map((m) => Math.max(H * (1 + m.c - m.r * a), H * (1 - a) + H * 0.04))) + H * 0.06;
    const night = st.ground.t < 0.5;
    for (const el of railEls) {
      if (el.matches('[data-map]')) continue;
      const r = el.getBoundingClientRect();
      if (r.height === 0) continue;
      const f = night ? 1 - smooth((r.bottom - half) / (Math.min(r.height, 140) + H * 0.1)) : back;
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
  const updateCap = (st: LayerState, show: boolean) => {
    const w = wNow;
    if (!w) return;
    const ww = debug.wind ?? { w: w.w, deg: w.deg };
    const from = debug.wind ? compassOf(ww.deg) : w.from;
    const t = debug.frost ?? w.t;
    const key = `${show}|${ww.w}|${from}|${t}`;
    if (key === capKey) return;
    capKey = key;
    cap.textContent = `Snow drifting at the recorded wind · ${mph(ww.w)} mph from ${from} · ${degF(t)}`;
    cap.title = `${w.segment}: Open-Meteo ECMWF IFS model values for ${w.at}${w.basis === 'dog-yard' ? ' (the dog portraits carry no time; the time of Jack’s phone photograph from the dog yard)' : ''}, between the two model hours, at ${w.point.lat.toFixed(3)}° N ${w.point.lon.toFixed(3)}° E: wind at 33 ft ${mph(w.w)} mph (${w.w.toFixed(2)} m/s) from ${w.deg}°, air ${degF(w.t)} (${num(w.t, 1)} °C). No snow fell in that hour; the flakes are drawn.`;
    cap.style.opacity = show ? '1' : '0';
    void st;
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

  // --- the crack ---
  let crack: Crack | null = null;
  let rest: { x: number; y: number; since: number } | null = null;
  let lastCrackAt: { x: number; y: number } | null = null;
  let crackSeed = 5;
  const inLake = (st: LayerState, x: number, y: number) => {
    if (st.vw >= RAIL_MIN_W && x < (room.querySelector('.rail')?.getBoundingClientRect().right ?? 0)) return false;
    return lakeRows.some((el) => {
      const r = el.getBoundingClientRect();
      return y >= r.top - 14 && y <= r.bottom + 14;
    });
  };
  const stepCrack = (st: LayerState) => {
    if (debug.crack && !crack) {
      // ?crack=x,y: x on the screen, y below the top of the row with the ice-crack photograph
      const row = lakeRows[lakeRows.length - 3] ?? lakeRows[0];
      if (row) crack = makeCrack(debug.crack.x, row.getBoundingClientRect().top + st.scrollY + debug.crack.y, 9, st.now - CRACK_GROW_MS, true);
    }
    if (still) return;
    const p = st.pointer;
    if (p && !debug.crack) {
      if (!rest || Math.hypot(p.x - rest.x, p.y - rest.y) > 5) rest = { x: p.x, y: p.y, since: st.now };
      const quiet = !crack || st.now - crack.born > CRACK_GROW_MS + CRACK_HOLD_MS;
      const moved = !lastCrackAt || Math.hypot(p.x - lastCrackAt.x, p.y + st.scrollY - lastCrackAt.y) > 90;
      if (st.now - rest.since > 320 && quiet && moved && inLake(st, p.x, p.y)) {
        crack = makeCrack(p.x, p.y + st.scrollY, crackSeed++, st.now);
        lastCrackAt = { x: p.x, y: p.y + st.scrollY };
      }
    }
  };
  const drawCrack = (st: LayerState, dayK: number) => {
    if (!crack) return;
    const age = st.now - crack.born;
    const grow = crack.hold ? 1 : 1 - Math.pow(1 - Math.min(1, age / CRACK_GROW_MS), 2.2);
    const heal = crack.hold ? 1 : 1 - smooth((age - CRACK_GROW_MS - CRACK_HOLD_MS) / CRACK_HEAL_MS);
    if (heal <= 0) {
      crack = null;
      return;
    }
    const reach = grow * crack.len;
    const ctx = xctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round';
    const oy = -st.scrollY;
    // milky edges near the node first, then the hairlines
    for (const pass of [0, 1]) {
      for (const s of crack.segs) {
        if (s.d > reach) continue;
        const L = Math.hypot(s.x1 - s.x0, s.y1 - s.y0);
        const k = Math.min(1, (reach - s.d) / L);
        const x1 = s.x0 + (s.x1 - s.x0) * k;
        const y1 = s.y0 + (s.y1 - s.y0) * k;
        if (pass === 0) {
          if (s.milk < 0.05) continue;
          ctx.strokeStyle = `rgba(150,172,196,${(0.13 * s.milk * heal * dayK).toFixed(3)})`;
          ctx.lineWidth = 2 + 7 * s.milk;
        } else {
          ctx.strokeStyle = `rgba(92,116,144,${(0.45 * heal * dayK).toFixed(3)})`;
          ctx.lineWidth = 0.45 + 0.7 * s.w;
        }
        ctx.beginPath();
        ctx.moveTo(s.x0, s.y0 + oy);
        ctx.lineTo(x1, y1 + oy);
        ctx.stroke();
      }
    }
    fxDirty = true;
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
    if (W === -1 || st.vw !== W || st.vh !== H || tierSeen !== gov.tier || still !== (st.reducedMotion || st.vw < STILL_MAX_W || debug.still || gov.tier >= TIER_MAX)) {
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
    drawCloud(st, wind);
    setRail(st);
    const T1 = performance.now();
    const dayRec = st.sections.find((s) => s.id === 'day');
    const near = !!dayRec && dayRec.top < st.scrollY + st.vh * 2 && dayRec.bottom > st.scrollY - st.vh;
    const dayK = near ? smooth((st.ground.t - 0.5) / 0.5) : 0;
    // phones: no flakes; reduced motion (and ?day=still): a light fixed scatter
    const snowOn = st.vw >= STILL_MAX_W;
    if (near && !fxOn) {
      fxOn = true;
      sizeFx();
    }
    if (near && fxOn) {
      drawFx(st, snowOn ? dayK : 0, dt);
      stepCrack(st);
      drawCrack(st, dayK);
      drawFrost(st, st.vw < STILL_MAX_W ? dayK * 0.8 : dayK, dt);
    } else if (fxOn) {
      fxOn = false;
      releaseFx();
    }
    const T2 = performance.now();
    updateCap(st, dayK > 0.5 && snowOn);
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
    // the gap before the day is 138vh; a screen and a half before it is soon enough
    return d.top - st.vh * 1.5 < st.scrollY + st.vh * 2 && d.bottom > st.scrollY - st.vh;
  },
  mount(hosts, state) {
    if (new URLSearchParams(location.search).get('day') !== 'off') frameFn = mountDay(hosts, state);
  },
  frame(state) {
    frameFn?.(state);
  },
});
