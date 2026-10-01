// The Abisko room's day layer (registered on the room's layer hook, components/room/layers.ts), all of
// it behind the photographs, on the fixed sky host:
// - the whiteout: a bank of snow-cloud in three parallax layers rises from the bottom of the viewport
//   as the gap before the day section scrolls through, covers the screen, and the day arrives out of
//   it. The ground holds night under the drift and changes only once the drift covers the whole
//   viewport (the gap's data-swap, read by room-client.ts), so no mixture of night and day is ever on
//   screen. Text over the drift fades out as the drift's edge crosses it and back in with the day inks.
// - spindrift: sparse flakes in the margins and gutters, moving at the bearing and relative speed of
//   the recorded 10 m wind for the photograph in view, denser and faster when it blew harder;
// - frost at the viewport's edges, its reach from the recorded air temperature (colder, deeper),
//   never up to a photograph;
// - in the ice-fishing and lake rows, a hairline crack grown from under a resting pointer in the
//   pattern of the room's ice-crack photograph, then healing;
// - one caption line in the rail: the wind and temperature it is drawing.
// The sled team over the dog rows is _team.ts.
//
// Everything stops while the day section and its gap are off screen. Reduced motion and phones get
// still end states: a page-anchored bank in the gap, a light fixed scatter of flakes (reduced motion at
// rail widths only), the frost at its reach without growth, no crack.
//
// Debug: ?day=whiteout:0.6 scrolls to that point of the whiteout (0 = the gap's top at the viewport's
// bottom, 1 = the day section's top there, 1.6 = clear); ?day=still forces the still states;
// ?day=off leaves the layer out; ?perf collects its time per frame in window.__dayPerf;
// ?wind=6,270 (m/s, from degrees) and ?frost=-12 (°C) override the record; ?crack=900,-20 grows a
// crack at that x on the screen and that y below the top of the ice-crack row, and holds it.
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { INK, INK_MUTED } from '../../../components/room/room';
import { mountTeam } from './_team';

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
}

const RAIL_MIN_W = 960;
const STILL_MAX_W = 768;
type RGB = [number, number, number];
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`;
const mixRGB = (a: RGB, b: RGB, k: number): RGB => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * k)) as RGB;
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

// --- the drift ---------------------------------------------------------------------------------

interface DriftLayer {
  /** pre-rendered band: the billowed edge and the interior shading, at half resolution */
  band: HTMLCanvasElement;
  /** band height, CSS px */
  h: number;
  /** the solid colour below the band */
  fill: RGB;
  /** for each 8 px of x, the y in the band where the edge is half opaque */
  edge: Float32Array;
  /** rises s viewports per viewport scrolled, starting a0 viewports before the gap's top */
  s: number;
  a0: number;
  /** horizontal drift, px per second per m/s of wind */
  wx: number;
}

const DRIFT_SCALE = 0.5;
const EDGE_STEP = 8;

function makeDriftLayer(vw: number, vh: number, seed: number, opts: { rMin: number; rMax: number; interior: number; colour: RGB; shade: RGB; s: number; a0: number; wx: number; shadeA: number }): DriftLayer {
  const r = rng(seed);
  const E = vh * 0.26;
  const h = E + opts.interior * vh;
  const band = document.createElement('canvas');
  band.width = Math.ceil(vw * DRIFT_SCALE);
  band.height = Math.ceil(h * DRIFT_SCALE);
  const ctx = band.getContext('2d')!;
  ctx.scale(DRIFT_SCALE, DRIFT_SCALE);
  const base = E * 0.62;
  // puffs along the edge, in two tiers, wrapped at the sides
  const puffs: { x: number; y: number; r: number }[] = [];
  for (let x = -vh * 0.1; x < vw + vh * 0.1; ) {
    const rad = (opts.rMin + (opts.rMax - opts.rMin) * r()) * vh;
    puffs.push({ x, y: base + (r() - 0.35) * rad * 0.5, r: rad });
    if (r() < 0.7) {
      const rr = rad * (0.45 + r() * 0.25);
      puffs.push({ x: x + (r() - 0.5) * rad, y: base - rad * (0.35 + r() * 0.35), r: rr });
    }
    x += rad * (0.55 + r() * 0.4);
  }
  const all = puffs.flatMap((p) => [p, { ...p, x: p.x - vw }, { ...p, x: p.x + vw }]).filter((p) => p.x + p.r > 0 && p.x - p.r < vw);
  // (no blur filter: it would thin the band at the canvas's sides, where it wraps)
  ctx.fillStyle = rgba(opts.colour, 1);
  ctx.fillRect(0, base + vh * 0.02, vw, h);
  for (const p of all) {
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
    g.addColorStop(0, rgba(opts.colour, 1));
    g.addColorStop(0.62, rgba(opts.colour, 1));
    g.addColorStop(0.82, rgba(opts.colour, 0.55));
    g.addColorStop(1, rgba(opts.colour, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  // shade: the lower part of each puff a little bluer, as cloud is under its own top
  ctx.globalCompositeOperation = 'source-atop';
  for (const p of all) {
    const g = ctx.createRadialGradient(p.x, p.y + p.r * 0.75, 0, p.x, p.y + p.r * 0.75, p.r * 1.1);
    g.addColorStop(0, rgba(opts.shade, opts.shadeA));
    g.addColorStop(1, rgba(opts.shade, 0));
    ctx.fillStyle = g;
    ctx.fillRect(p.x - p.r * 1.2, p.y - p.r * 0.4, p.r * 2.4, p.r * 2.4);
  }
  // the interior: soft shading that thins with depth, so the bank has body as it passes. Drawn on a
  // coarse canvas and scaled up, so the faint gradients do not band.
  ctx.filter = 'none';
  const C = 8;
  const ic = document.createElement('canvas');
  ic.width = Math.ceil(vw / C);
  ic.height = Math.ceil(h / C);
  const ix = ic.getContext('2d')!;
  ix.scale(1 / C, 1 / C);
  const n = Math.round((opts.interior * vw) / 70);
  for (let i = 0; i < n; i++) {
    const y = base + r() * opts.interior * vh;
    const rad = vh * (0.07 + r() * 0.16);
    const x = r() * vw;
    const a = opts.shadeA * 0.8 * Math.pow(1 - (y - base) / (opts.interior * vh + 1), 1.4) * (0.5 + r() * 0.5);
    for (const ox of [0, -vw, vw]) {
      const g = ix.createRadialGradient(x + ox, y, 0, x + ox, y, rad);
      g.addColorStop(0, rgba(opts.shade, a));
      g.addColorStop(1, rgba(opts.shade, 0));
      ix.fillStyle = g;
      ix.fillRect(x + ox - rad, y - rad, rad * 2, rad * 2);
    }
  }
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(ic, 0, 0, vw, h);
  ctx.restore();
  // the band fades into the solid fill at its foot
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  const foot = ctx.createLinearGradient(0, h - vh * 0.08, 0, h);
  foot.addColorStop(0, rgba(opts.colour, 0));
  foot.addColorStop(1, rgba(opts.colour, 1));
  ctx.fillStyle = foot;
  ctx.fillRect(0, h - vh * 0.08, vw, vh * 0.08);
  // where the edge is half opaque, for the inks
  const edge = new Float32Array(Math.ceil(vw / EDGE_STEP) + 1);
  for (let i = 0; i < edge.length; i++) {
    const x = i * EDGE_STEP;
    let top = base + vh * 0.02;
    for (const p of all) {
      const dx = Math.abs(x - p.x);
      const rr = p.r * 0.8;
      if (dx < rr) top = Math.min(top, p.y - Math.sqrt(rr * rr - dx * dx));
    }
    edge[i] = top;
  }
  return { band, h, fill: opts.colour, edge, s: opts.s, a0: opts.a0, wx: opts.wx };
}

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
  const SHADE: RGB = [132, 152, 180];
  const lake = new Set(data.lake);

  const canvas = (z: number, scale = 1) => {
    const c = document.createElement('canvas');
    c.setAttribute('aria-hidden', 'true');
    Object.assign(c.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: String(z) });
    c.dataset.scale = String(scale);
    sky.appendChild(c);
    return c;
  };
  const driftC = canvas(3, DRIFT_SCALE);
  const frostC = canvas(4);
  const fxC = canvas(5);
  const dctx = driftC.getContext('2d')!;
  const fctx = frostC.getContext('2d')!;
  const xctx = fxC.getContext('2d')!;
  room.dataset.drift = '';

  // the caption line, in the rail under the photograph's caption (or under the day label below 960 px)
  const cap = document.createElement('p');
  cap.className = 'day-wind';
  cap.dataset.dayWind = '';
  const placeCap = (vw: number) => {
    const at = vw >= RAIL_MIN_W ? room.querySelector('[data-room-now]') : room.querySelector('#day > .visit__label');
    if (at && cap.previousElementSibling !== at) at.after(cap);
  };

  const gapEl = room.querySelector<HTMLElement>('[data-ground-gap][data-to="light"]');
  const docTop = (el: HTMLElement | null) => {
    let top = 0;
    for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) top += e.offsetTop;
    return top;
  };

  // --- layout, measured on resize and as photographs load ---
  let W = 0;
  let H = 0;
  let gapTop = 0;
  let gapH = 0;
  let layers: DriftLayer[] = [];
  let still = false;
  let frostSegs: FrostSeg[] = [];
  let frostCache: HTMLCanvasElement | null = null;
  let lakeRows: HTMLElement[] = [];
  let inkEls: HTMLElement[] = [];
  let dpr = 1;
  const measure = (st: LayerState) => {
    const sizeChanged = st.vw !== W || st.vh !== H;
    W = st.vw;
    H = st.vh;
    still = st.reducedMotion || st.vw < STILL_MAX_W || debug.still;
    gapTop = docTop(gapEl);
    gapH = gapEl?.offsetHeight ?? H;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [driftC, frostC, fxC]) {
      const k = Number(c.dataset.scale) * (c === driftC ? 1 : dpr);
      const w = Math.round(W * k);
      const h = Math.round(H * k);
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
    }
    if (sizeChanged || !layers.length) {
      const sky2: RGB = mixRGB(DAY, SHADE, 0.42);
      const sky1: RGB = mixRGB(DAY, SHADE, 0.22);
      layers = still
        ? [makeDriftLayer(W, H, 11, { rMin: 0.05, rMax: 0.12, interior: 0.3, colour: DAY, shade: SHADE, s: 0, a0: 0, wx: 0, shadeA: 0.22 })]
        : [
            makeDriftLayer(W, H, 31, { rMin: 0.07, rMax: 0.17, interior: 0.2, colour: sky2, shade: SHADE, s: 1.5, a0: -0.12, wx: 1.2, shadeA: 0.3 }),
            makeDriftLayer(W, H, 21, { rMin: 0.055, rMax: 0.13, interior: 0.25, colour: sky1, shade: SHADE, s: 1.75, a0: -0.04, wx: 2.4, shadeA: 0.26 }),
            makeDriftLayer(W, H, 11, { rMin: 0.045, rMax: 0.11, interior: 1.5, colour: DAY, shade: SHADE, s: 2.1, a0: 0.05, wx: 4, shadeA: 0.24 }),
          ];
      frostSegs = growFrost(W, H);
      frostCache = null;
    }
    // where the ground may change: once the front layer covers the viewport (or, still, the bank)
    if (gapEl) {
      const front = layers[layers.length - 1];
      const aCover = still ? 1 + 0.05 * (gapH / H) + (front.h * 0 + H * 0.26) / H : front.a0 + (H + 2 * H * 0.26) / (front.s * H) + 0.02;
      const p = (aCover * H - H / 2) / Math.max(1, gapH);
      gapEl.dataset.swap = p.toFixed(3);
    }
    lakeRows = [...room.querySelectorAll<HTMLElement>('#day [data-photo]')]
      .filter((f) => lake.has(f.dataset.photo ?? ''))
      .map((f) => f.closest<HTMLElement>('.row') ?? f);
    inkEls = [...room.querySelectorAll<HTMLElement>('.rail__inner > *, #night-one .as > *')];
    placeCap(W);
  };

  // --- the drift: where each layer's band top is on screen ---
  const aOf = (st: LayerState) => (st.scrollY + st.vh - gapTop) / st.vh;
  const tops = (st: LayerState) => {
    if (still) return [gapTop + gapH * 0.05 - st.scrollY];
    const a = aOf(st);
    return layers.map((l) => st.vh + st.vh * 0.02 - l.s * (a - l.a0) * st.vh);
  };
  let driftDrawn = false;
  const drawDrift = (st: LayerState, wind: { w: number; deg: number }) => {
    const a = aOf(st);
    const ys = tops(st);
    const swapped = st.ground.t > 0.999;
    const on = still ? ys[0] < st.vh && ys[0] + layers[0].h > -st.vh * 3 && a > -0.3 : a > -0.2 && a < 1.7;
    if (!on) {
      if (driftDrawn) {
        dctx.setTransform(1, 0, 0, 1, 0, 0);
        dctx.clearRect(0, 0, driftC.width, driftC.height);
        driftDrawn = false;
      }
      return;
    }
    driftDrawn = true;
    dctx.setTransform(DRIFT_SCALE, 0, 0, DRIFT_SCALE, 0, 0);
    dctx.clearRect(0, 0, st.vw, st.vh);
    // the wind's eastward part moves the bank sideways, slowly
    const east = Math.sin(((wind.deg + 180) * Math.PI) / 180) * Math.max(0.3, wind.w);
    const fade = still ? 1 : swapped ? 1 - smooth((a - 1.05) / 0.45) : 1;
    layers.forEach((l, i) => {
      const front = i === layers.length - 1;
      if (swapped && !front && !still) return;
      const y = ys[i];
      if (y > st.vh) return;
      dctx.globalAlpha = front ? fade : 1;
      const ox0 = still ? 0 : ((((st.now / 1000) * l.wx * east) % st.vw) + st.vw) % st.vw;
      const ox = Math.round(ox0 * DRIFT_SCALE) / DRIFT_SCALE;
      const yy = Math.round(y * DRIFT_SCALE) / DRIFT_SCALE;
      const ov = 2 / DRIFT_SCALE;
      if (ox > 0) dctx.drawImage(l.band, 0, 0, l.band.width, l.band.height, ox - st.vw - ov, yy, st.vw + ov, l.h);
      dctx.drawImage(l.band, 0, 0, l.band.width, l.band.height, ox, yy, st.vw + (ox > 0 ? 0 : ov), l.h);
      const foot = yy + l.h - 2;
      if (foot < st.vh) {
        dctx.fillStyle = rgba(l.fill, 1);
        dctx.fillRect(0, Math.max(0, foot), st.vw, st.vh - Math.max(0, foot));
      }
    });
    dctx.globalAlpha = 1;
  };
  /** Is the drift opaque at this viewport point (the edge's half-opaque line passed it)? */
  const covered = (st: LayerState, x: number, y: number) => {
    const ys = tops(st);
    const i = Math.max(0, Math.min(layers[0].edge.length - 1, Math.round(x / EDGE_STEP)));
    return layers.some((l, k) => {
      // the sideways drift is slow; the edge is taken unshifted
      return y > ys[k] + l.edge[i];
    });
  };
  /** The viewport y above which the drift is not yet opaque, at this x. */
  const edgeAt = (st: LayerState, x: number) => {
    const ys = tops(st);
    const i = Math.max(0, Math.min(layers[0].edge.length - 1, Math.round(x / EDGE_STEP)));
    return Math.min(...layers.map((l, k) => ys[k] + l.edge[i]));
  };
  // text over the drift: the day inks while the drift is behind it, until the ground itself turns
  let inked = false;
  let mapOverlay: HTMLElement | null = null;
  const clearMap = () => {
    if (!mapOverlay) return;
    for (const p of ['display', 'position', 'top', 'left', 'width', 'transition', 'opacity', '--ambient']) mapOverlay.style.removeProperty(p);
    mapOverlay = null;
  };
  const setInks = (st: LayerState) => {
    const active = st.ground.phase === 'whiteout' || (st.ground.phase === 'night' && st.ground.rise > 0);
    if (!active || st.ground.t > 0.5) {
      if (inked) {
        for (const el of inkEls) for (const p of ['--ink', '--ink-muted', '--ledger-ink', '--ledger-muted', '--accent', 'text-shadow', 'color', 'opacity']) el.style.removeProperty(p);
        clearMap();
        inked = false;
      }
      return;
    }
    inked = true;
    if (room.dataset.ink !== 'night') {
      clearMap();
      // the map in the rail with the day inks stands on the day ground, though the ground under the
      // drift is still night
      const map = room.querySelector<HTMLElement>('.rail [data-map]');
      if (map) {
        map.style.setProperty('--ambient', gp.day);
        mapOverlay = map;
      }
    }
    for (const el of inkEls) {
      const r = el.getBoundingClientRect();
      if (r.height === 0) continue;
      // the night instrument is drawn for the dark: it steps out as soon as the drift reaches it, and
      // the lake map steps in over the same place, so the rail is never half empty
      if (el.classList.contains('rail__instrument')) {
        // how much of the dial the drift has climbed over: the dial fades out and the map in as it does
        const fc = Math.min(1, Math.max(0, (r.bottom + 30 - edgeAt(st, r.left + r.width / 2)) / (r.height + 30)));
        el.style.opacity = fc > 0 ? (1 - fc).toFixed(2) : '';
        const map = room.querySelector<HTMLElement>('.rail [data-map]');
        if (map && room.dataset.ink === 'night' && st.vw >= RAIL_MIN_W) {
          Object.assign(map.style, { display: 'block', position: 'absolute', top: `${el.offsetTop}px`, left: `${el.offsetLeft}px`, width: `${el.offsetWidth}px`, transition: 'none', opacity: fc.toFixed(2) });
          // drawn on the day ground it is about to stand on
          map.style.setProperty('--ambient', gp.day);
          mapOverlay = map;
        } else clearMap();
        continue;
      }
      if (el.hasAttribute('data-map')) continue;
      // the inks of the larger part, and the block fades out as the drift's edge crosses it and back in
      // with the new inks, so no line ever needs a heavy halo to be read on the wrong ground
      const cx = r.left + Math.min(r.width, 160) / 2;
      const f = Math.min(1, Math.max(0, (r.bottom - edgeAt(st, cx)) / r.height));
      const day = f > 0.5;
      const op = f > 0 && f < 1 ? Math.max(0.12, Math.abs(2 * f - 1)) : 1;
      el.style.setProperty('opacity', op.toFixed(2));
      const ink = day ? gp.dayInk : INK;
      const muted = day ? gp.dayInkMuted : INK_MUTED;
      el.style.setProperty('--ink', ink);
      el.style.setProperty('--ink-muted', muted);
      el.style.setProperty('--ledger-ink', ink);
      el.style.setProperty('--ledger-muted', muted);
      el.style.setProperty('color', 'var(--ink)');
      if (day) el.style.setProperty('--accent', gp.dayAccent);
      else el.style.removeProperty('--accent');
      el.style.setProperty('text-shadow', day ? '0 0 6px rgb(255 255 255 / 0.6)' : '0 0 6px rgb(0 0 0 / 0.55)');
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
    cap.textContent = `Snow drifting at the recorded wind · ${ww.w.toFixed(1)} m/s from ${from} · ${num(Math.round(t))} °C`;
    cap.title = `${w.segment}: Open-Meteo ECMWF IFS model values for ${w.at}${w.basis === 'dog-yard' ? ' (the dog portraits carry no time; the time of Jack’s phone photograph from the dog yard)' : ''}, between the two model hours, at ${w.point.lat.toFixed(3)}° N ${w.point.lon.toFixed(3)}° E: 10 m wind ${w.w.toFixed(2)} m/s from ${w.deg}°, air ${num(w.t, 1)} °C. No snow fell in that hour; the flakes are drawn.`;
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
    // the crystals up to the reach, cached until the reach changes
    const rk = Math.round(reachNow);
    if (!frostCache || frostCache.dataset.reach !== String(rk)) {
      const c = frostCache ?? document.createElement('canvas');
      c.width = Math.round(st.vw * dpr);
      c.height = Math.round(st.vh * dpr);
      const g = c.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, st.vw, st.vh);
      // a milky haze in the corners, as deep as the crystals
      for (const [cx, cy] of [[0, 0], [st.vw, 0], [0, st.vh], [st.vw, st.vh]]) {
        const rad = rk * 1.25;
        const grd = g.createRadialGradient(cx, cy, 0, cx, cy, rad);
        grd.addColorStop(0, 'rgba(196,214,234,0.6)');
        grd.addColorStop(0.5, 'rgba(208,224,240,0.26)');
        grd.addColorStop(1, 'rgba(220,232,244,0)');
        g.fillStyle = grd;
        g.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
      }
      g.lineCap = 'round';
      // a white edge under each line, then the line: frost reads as a pale relief on the white
      for (const pass of [0, 1]) {
        g.strokeStyle = pass ? 'rgba(104,136,174,0.55)' : 'rgba(255,255,255,0.9)';
        for (const s of frostSegs) {
          if (s.d > rk) break;
          const fade = 1 - smooth((s.d - rk * 0.7) / (rk * 0.3));
          g.globalAlpha = fade;
          g.lineWidth = (pass ? 0.7 : 1.6) * s.w;
          g.beginPath();
          g.moveTo(s.x0 + (pass ? 0 : 0.4), s.y0 + (pass ? 0 : 0.6));
          g.lineTo(s.x1 + (pass ? 0 : 0.4), s.y1 + (pass ? 0 : 0.6));
          g.stroke();
        }
      }
      g.globalAlpha = 1;
      c.dataset.reach = String(rk);
      frostCache = c;
    }
    ctx.globalAlpha = dayK;
    ctx.drawImage(frostCache, 0, 0, st.vw, st.vh);
    ctx.globalAlpha = 1;
    // never up to a photograph: cut a soft margin around every one on screen
    ctx.globalCompositeOperation = 'destination-out';
    ctx.filter = 'blur(6px)';
    ctx.fillStyle = '#000';
    for (const r of frostRects(st)) ctx.fillRect(r.left - 18, r.top - 18, r.width + 36, r.height + 36);
    ctx.filter = 'none';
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
  if ('ResizeObserver' in window) new ResizeObserver(() => (W = -1)).observe(room);

  return (st: LayerState) => {
    if (W === -1 || st.vw !== W || st.vh !== H || still !== (st.reducedMotion || st.vw < STILL_MAX_W || debug.still)) measure(st);
    const dt = Math.min(100, Math.max(0, st.now - lastNow));
    lastNow = st.now;
    pick(st);
    const T0 = performance.now();
    drawDrift(st, wind);
    setInks(st);
    const T1 = performance.now();
    const dayRec = st.sections.find((s) => s.id === 'day');
    const near = !!dayRec && dayRec.top < st.scrollY + st.vh * 2 && dayRec.bottom > st.scrollY - st.vh;
    const dayK = near ? smooth((st.ground.t - 0.5) / 0.5) : 0;
    // phones: no flakes; reduced motion (and ?day=still): a light fixed scatter
    const snowOn = st.vw >= STILL_MAX_W;
    if (near || fxDirty) {
      drawFx(st, snowOn ? dayK : 0, dt);
      stepCrack(st);
      drawCrack(st, dayK);
      drawFrost(st, st.vw < STILL_MAX_W ? dayK * 0.8 : dayK, dt);
    } else if (frostKey !== '') {
      fctx.setTransform(1, 0, 0, 1, 0, 0);
      fctx.clearRect(0, 0, frostC.width, frostC.height);
      frostKey = '';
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
  mount(hosts, state) {
    if (new URLSearchParams(location.search).get('day') !== 'off') frameFn = mountDay(hosts, state);
  },
  frame(state) {
    frameFn?.(state);
  },
});
