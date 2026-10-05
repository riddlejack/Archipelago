// The street part of the Holy Cities room (decisions page: the four "The street" rows, decision 6): one passage down
// from the monuments into a lane of Jerusalem's Old City, then four places, each on the light of its own minute, and
// the changes of light between them. Lab: /lab/holy-cities-street. Nothing here is in the room page yet.
//
// What is drawn, and from what:
//   Jerusalem  a market lane (_street-lane.ts), from the nine street frames. The sun comes through the gaps between
//              the awnings and lies on the walls and the paving where the computed sun puts it for the minute of the
//              photograph in view (_sun.ts; the frame's row in the page's `suns`), easing from one minute to the next
//              on its own clock. How strongly it shows follows the modelled cloud for that frame's hour
//              (_street-cloud.json: 68 to 90 percent on 7 February, 16 to 60 on the 8th, 42 to 63 on the 9th), because
//              the frames themselves are in soft light: on 7 February nearly overcast.
//   Rome       the river at dusk (_street-river.ts), from "The bridge at dusk". Through the passage the sun follows
//              its computed path for Rome on 13 April 2025 from 42 minutes before sunset (19:49) to the end of civil
//              dusk (20:18): it meets the skyline at its bearing then (283 degrees) and goes under, the sky runs
//              through the evening's colours and the lamps come on left to right. The row rests at the end of civil
//              dusk, darker than the frame (whose clock reads 19:44 but whose lit lamps and half-second exposure look
//              20 to 30 minutes later): the rail's light ink needs the dark. The words say "about sunset to civil dusk".
//   Florence   a lawn by the river (_street-lawn.ts), from the five frames: bare February trees' shadows on the grass
//              at the computed sun for each frame's minute.
//   Vienna     the Belvedere under storm cloud (_street-vienna.ts), from "The nun at the Belvedere". Open-Meteo's
//              archive (ERA5, modelled) has 55 percent cloud at 15:00 and 47 at 16:00 on 31 March 2025, wind 13 mph
//              from the north-north-west, showers; so a little under half the ground is in sun at a time, and the
//              patches move from the north-north-west (as seen in a picture turned left to right). The busker's day,
//              3 February 2025, is in the record too (2 percent cloud at noon: the frame's hard sun); it has no
//              ground of its own.
//
// Estimated, not recorded: the lane's size and that it runs north (the market street inside the Damascus Gate runs
// about north to south; which lane each frame is in is not known); which way the views in Rome, Florence and Vienna
// face; the stone's and the sky's exact tones (set pale or dark enough for the rail's inks); the trees' places; how
// fast the cloud moves.
//
// How it is made: every scene is painted once, piece by piece, at the screen's own pixels (2 to a CSS pixel on Jack's
// screen) and composed every frame, with the light, the lamps, the cloth, the dust, the reflections, the branch
// shadows and the cloud drawn fresh, on four canvases that tile the window in horizontal strips (2.4 MP each at
// 2000 by 1200, 9.6 MP in all). 30 frames a second, only while the street is in view and the tab is showing; one
// place moves at a time. governor.ts tiers: 0 full, 1 to 3 fewer pixels (1.5, 1.25, 1 to a CSS pixel), 4 the still
// frame that reduced motion also gets. Debug: ?way=<screens> pins the way in, ?place=lane|rome|florence|vienna pins a
// place at rest, ?t=<s> the clock, ?photo=<id> the minute, ?px=<n> the pixels per CSS pixel, ?tier=0..4.
import { governor } from '../../../components/room/governor';
import { sunDay, sunPosition } from './_sun';
import cloudRecord from './_street-cloud.json';
import { type Ctx, type Layer, type Pt, type RGB, DH, DW, clamp, css, drawLayer, freeLayer, hash, layerMaker, lerp, mix, poly, smooth } from './_street-kit';
import { GAPS, LAMPS, LANE, type LaneLayers, type Slat, beamPoint, drawCloth, drawLamps, drawString, lampAt, laneLight, paintLane } from './_street-lane';
import { RIVER, RIVER_LAMPS, paintRiver, riverLamps, riverShade, riverShimmer, riverSky } from './_street-river';
import { lawnShadows, paintLawn } from './_street-lawn';
import { VIENNA, groundAt, paintVienna, viennaSky, viennaSun } from './_street-vienna';

/** The way in: the height of its track in screens, and the stretch of it (screens since its top met the window's foot) the title stands for. */
export const STREET_WAY = 3.35;
export const STREET_TITLE: [number, number] = [1.12, 1.8];
/** The gaps between the places' rows, in screens: into Rome, into Florence, into Vienna. */
export const STREET_GAPS = { rome: 1.6, florence: 1.0, vienna: 0.5 } as const;
/** Where in the gap into Florence its dated line stands (a share of the gap's height from its top). */
export const STREET_DATED = 0.86;
/** The pale marble tone the page above the street ends in (the stand-in for Florence's wall). */
export const STREET_MARBLE = 'rgb(236,231,220)';
/** The first frame of each place: the minute its ground rests at when none of its photographs is in view. */
export const STREET_FIRST = { lane: 'jerusalem-20250207-001', rome: 'rome-first-20250413-012', florence: 'florence-20250216-002', vienna: 'vienna-20250331-001' } as const;

export interface Rect { left: number; top: number; right: number; bottom: number }
export interface StreetSun { utc: string; azimuth: number; altitude: number; section: string }
export interface StreetOptions {
  /** Screens since the top of the way in's track met the window's foot (negative above it). */
  way: () => number;
  /** Each passage's progress, 0 where its gap's top meets the window's foot, 1 where its foot leaves the window's top. */
  toRome: () => number;
  toFlorence: () => number;
  toVienna: () => number;
  /** The photograph in view, or null. */
  photo: () => string | null;
  /** The rectangles to keep clear, in the window's px: the photographs on screen and the title while it shows. */
  clear: () => Rect[];
  /** Each street photograph's sun (from _sun-table.ts, at build). */
  suns: Record<string, StreetSun>;
  /** Whether any of the street is near the window. */
  active: () => boolean;
  /** Told when the rail's inks should change: 'light' on the river at dusk, 'dark' elsewhere. */
  onInks?: (inks: 'dark' | 'light') => void;
  /** True where no room loop reports frame times to the governor (the lab page). */
  reportFrames?: boolean;
}
export interface StreetHandle {
  render: () => void;
  relayout: () => void;
  destroy: () => void;
  state: () => Record<string, unknown>;
}

const ROME = { lat: 41.9, lon: 12.46, date: '2025-04-13' } as const;
const FLIP_FLORENCE = 0.3;
const SKY_LANE: RGB = [228, 231, 229];

/** How strongly the sun shows in the lane for a frame's hour: the modelled cloud there (1 clear, 0.4 overcast). */
function laneStrength(utc: string): number {
  const rec = (cloudRecord as { records: Record<string, { hours: { time: string; cloud: number }[] }> }).records['jerusalem-2025-02-07-to-09'];
  const local = new Date(Date.parse(utc) + 2 * 3600000).toISOString().slice(0, 13) + ':00';
  const h = rec?.hours.find((x) => x.time === local);
  return 1 - 0.6 * ((h?.cloud ?? 60) / 100);
}

export function mountStreet(host: HTMLElement, opts: StreetOptions): StreetHandle {
  const q = new URLSearchParams(location.search);
  const pinWay = q.has('way') ? Number(q.get('way')) : null;
  const pinPlace = q.get('place');
  const pinT = q.has('t') ? Number(q.get('t')) : null;
  const pinPhoto = q.get('photo');
  const pinPx = q.has('px') ? clamp(Number(q.get('px')), 0.5, 3) : null;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gov = governor();

  host.style.overflow = 'hidden';
  host.style.contain = 'strict';
  host.style.background = STREET_MARBLE;

  let W = 0, H = 0, px = 2, sx = 1, sy = 1;
  let strips: { c: HTMLCanvasElement; ctx: Ctx; top: number; h: number }[] = [];
  let scratch: HTMLCanvasElement | null = null, sctx: Ctx | null = null;
  let lane: LaneLayers | null = null, river: Layer | null = null, lawn: Layer | null = null, vienna: Layer | null = null;

  // --- Rome's evening: the sun's computed path from 42 minutes before sunset to the end of civil dusk -------------------
  const day = sunDay(ROME.lat, ROME.lon, ROME.date);
  const tSet = day.sunset ?? Date.parse('2025-04-13T17:49:00Z'), tDusk = day.civilDusk ?? Date.parse('2025-04-13T18:18:00Z');
  const azSet = sunPosition(ROME.lat, ROME.lon, tSet).azimuth;
  const eveningAt = (r: number) => {
    const p = sunPosition(ROME.lat, ROME.lon, lerp(tSet - 42 * 60000, tDusk, clamp((r - 0.02) / 0.6)));
    return { alt: p.apparent, off: p.azimuth - azSet };
  };
  let rFlip = 0.3;
  for (let r = 0; r <= 1; r += 0.002) if (eveningAt(r).alt < -0.75) { rFlip = r; break; }

  // --- state on its own clock ------------------------------------------------------------------------------------------
  const first = (id: string): StreetSun => opts.suns[id] ?? { utc: '2025-02-07T08:46:48Z', azimuth: 158.8, altitude: 40.4, section: 'old-city' };
  const sun = { lane: { az: first(STREET_FIRST.lane).azimuth, alt: first(STREET_FIRST.lane).altitude, k: laneStrength(first(STREET_FIRST.lane).utc) }, lawn: { az: first(STREET_FIRST.florence).azimuth, alt: first(STREET_FIRST.florence).altitude } };
  let clock = pinT ?? 0, last = 0, raf = 0, frames = 0, lastDraw = 0;
  const lampA = LAMPS.map(() => 0), lampV = LAMPS.map(() => 0);
  const stir = RIVER_LAMPS.map(() => 0);
  let clothStir = 0;
  const motes = Array.from({ length: 280 }, (_, i) => ({ gap: 2 + (i % (GAPS.length - 2)), u: hash(i, 1), v: hash(i, 2), s: hash(i, 3), sp: 0.4 + hash(i, 4), ox: 0, oy: 0, vx: 0, vy: 0, size: 1.3 + hash(i, 5) * 2 }));
  const pointer = { x: -9999, y: -9999, at: -1e9, on: false };
  const spot = { x: 0.4, z: 9, k: 0 };
  let inks: 'dark' | 'light' = 'dark';
  let S = { way: 0, r: 0, f: 0, v: 0 };
  let slats: Slat[] = [];

  // --- layout ----------------------------------------------------------------------------------------------------------
  function pixels(): number {
    if (pinPx !== null) return pinPx;
    const d = Math.min(2, Math.max(1, devicePixelRatio || 1));
    return Math.min(d, [2, 1.5, 1.25, 1, 1][gov.tier] ?? 1);
  }
  function relayout(): void {
    W = host.clientWidth || innerWidth;
    H = host.clientHeight || innerHeight;
    px = pixels();
    sx = W / DW;
    sy = H / DH;
    for (const s of strips) s.c.remove();
    strips = [];
    const n = Math.max(1, Math.ceil((W * H * px * px) / 2.45e6));
    const hEach = Math.ceil(H / n);
    for (let i = 0; i < n; i++) {
      const c = document.createElement('canvas');
      const top = i * hEach, h = Math.min(hEach, H - top);
      c.width = Math.round(W * px);
      c.height = Math.round(h * px);
      c.style.cssText = `position:absolute;left:0;top:${top}px;width:${W}px;height:${h}px;display:block;`;
      host.appendChild(c);
      const ctx = c.getContext('2d', { alpha: true })!;
      strips.push({ c, ctx, top, h });
    }
    scratch = document.createElement('canvas');
    scratch.width = Math.round(W * px);
    scratch.height = Math.round(hEach * px);
    sctx = scratch.getContext('2d')!;
    for (const l of lane ? [lane.L, lane.R, lane.floor, lane.roof] : []) freeLayer(l);
    freeLayer(river); freeLayer(lawn); freeLayer(vienna);
    lane = null; river = null; lawn = null; vienna = null;
    render();
  }
  const mk = () => layerMaker(px, sx, sy);
  const needLane = () => (lane ??= paintLane(mk()));
  const needRiver = () => (river ??= paintRiver(mk()));
  const needLawn = () => (lawn ??= paintLawn(mk()));
  const needVienna = () => (vienna ??= paintVienna(mk()));
  /** Paint what is coming, let go of what is two places behind (one piece of work a frame). */
  function housekeeping(): void {
    const { way, r, f, v } = S;
    if (f > 0.5 && lane) { for (const l of [lane.L, lane.R, lane.floor, lane.roof]) freeLayer(l); lane = null; }
    if ((v > 0.5 || way < 1) && river) { freeLayer(river); river = null; }
    if ((r < 0.3) && lawn) { freeLayer(lawn); lawn = null; }
    if (f < 0.3 && vienna) { freeLayer(vienna); vienna = null; }
    if (!river && way > STREET_WAY - 0.4 && v < 0.5) { needRiver(); return; }
    if (!lawn && r > 0.55) { needLawn(); return; }
    if (!vienna && f > 0.55) { needVienna(); return; }
    if (!lane && f < 0.4) needLane();
  }

  // --- where the page is ------------------------------------------------------------------------------------------------
  function read(): void {
    let way = pinWay ?? opts.way(), r = opts.toRome(), f = opts.toFlorence(), v = opts.toVienna();
    if (pinPlace === 'lane') { way = STREET_WAY + 1; r = f = v = 0; }
    else if (pinPlace === 'rome') { way = 9; r = 1; f = v = 0; }
    else if (pinPlace === 'florence') { way = 9; r = f = 1; v = 0; }
    else if (pinPlace === 'vienna') { way = 9; r = f = v = 1; }
    else if (pinWay !== null) r = f = v = 0;
    S = { way, r: clamp(r), f: clamp(f), v: clamp(v) };
    const want: 'dark' | 'light' = S.r > rFlip && S.f < FLIP_FLORENCE ? 'light' : 'dark';
    if (want !== inks) { inks = want; host.dataset.inks = inks; opts.onInks?.(inks); }
  }
  const place = () => (S.v >= 1 ? 'vienna' : S.v > 0 ? 'to-vienna' : S.f >= 1 ? 'florence' : S.f > 0 ? 'to-florence' : S.r >= 1 ? 'rome' : S.r > 0 ? 'to-rome' : S.way < STREET_WAY ? 'way' : 'lane');

  // --- the clock's own motion -------------------------------------------------------------------------------------------
  function step(dt: number): void {
    const id = pinPhoto ?? opts.photo();
    const s = id ? opts.suns[id] : undefined;
    const ease = reduced ? 1 : 1 - Math.exp(-dt / 1.1);
    const tl = s && s.section === 'old-city' ? s : first(STREET_FIRST.lane);
    sun.lane.az += (tl.azimuth - sun.lane.az) * ease;
    sun.lane.alt += (tl.altitude - sun.lane.alt) * ease;
    sun.lane.k += (laneStrength(tl.utc) - sun.lane.k) * ease;
    const tf = s && s.section === 'florence-street' ? s : first(STREET_FIRST.florence);
    sun.lawn.az += (tf.azimuth - sun.lawn.az) * ease;
    sun.lawn.alt += (tf.altitude - sun.lawn.alt) * ease;
    const here = pointer.on && performance.now() - pointer.at < 4000;
    const pl = place();
    if (pl === 'way' || pl === 'lane' || pl === 'to-rome') {
      // the lamps: pendulums in still air, pushed aside by the pointer and left to settle
      LAMPS.forEach((l, i) => {
        const { top, s: sc } = lampAt(l);
        const len = l.drop * sc, bx = top[0] + Math.sin(lampA[i]) * len, by = top[1] + Math.cos(lampA[i]) * len + rise();
        const w0 = Math.sqrt(9.8 / l.drop) * 0.8;
        let acc = -w0 * w0 * lampA[i] - 2 * 0.07 * w0 * lampV[i] + 0.11 * Math.sin(clock * (0.5 + 0.13 * i) + i * 1.7) + 0.05 * Math.sin(clock * 1.9 + i * 2.6);
        if (here) {
          const d = Math.hypot(bx - pointer.x, by - pointer.y), R = 110 + sc * 0.5;
          if (d < R) acc += (bx >= pointer.x ? 1 : -1) * (1 - d / R) * 5;
        }
        lampV[i] += acc * dt;
        lampA[i] = clamp(lampA[i] + lampV[i] * dt, -0.5, 0.5);
      });
      const cl = here && pointer.y - rise() < 260 && pointer.x > 620 && pointer.x < 1240 ? 1 : 0;
      clothStir += (cl - clothStir) * (1 - Math.exp(-dt / 0.6));
      for (const m of motes) {
        m.s += dt * 0.02 * m.sp;
        m.u += dt * 0.03 * Math.sin(clock * 0.3 + m.sp * 9);
        if (m.s > 1) { m.s = 0; m.u = Math.random(); m.v = Math.random(); }
        m.u = clamp(m.u, 0.02, 0.98);
        const p = beamPoint(m.gap, m.u, m.v, m.s, sun.lane.az, sun.lane.alt);
        if (p && here) {
          const dx = p[0] + m.ox - pointer.x, dy = p[1] + rise() + m.oy - pointer.y, d = Math.hypot(dx, dy);
          if (d < 190 && d > 1) { const k = ((1 - d / 190) ** 2) * 900 * dt; m.vx += (dx / d) * k - (dy / d) * k * 0.6; m.vy += (dy / d) * k + (dx / d) * k * 0.6; }
        }
        m.vx += (-m.ox * 0.5 - m.vx * 1.3) * dt;
        m.vy += (-m.oy * 0.5 - m.vy * 1.3) * dt;
        m.ox += m.vx * dt;
        m.oy += m.vy * dt;
      }
    }
    if (pl === 'rome' || pl === 'to-rome' || pl === 'to-florence') {
      RIVER_LAMPS.forEach(([x, y, sc], i) => {
        const my = RIVER.water + (RIVER.water - y) * 0.94 + 18 * sc;
        const near = here && Math.hypot(x - pointer.x, (my - pointer.y) * 0.8) < 130;
        stir[i] += ((near ? 1 : 0) - stir[i]) * (1 - Math.exp(-dt / (near ? 0.15 : 1.5)));
      });
    }
    if (pl === 'vienna' || pl === 'to-vienna') {
      const g = here ? groundAt(pointer.x, pointer.y) : null;
      const e = 1 - Math.exp(-dt / 1.6); // slowly: a gap in the cloud does not jump
      if (g) { spot.x += (g[0] / 1.5 - spot.x) * e; spot.z += (clamp(g[1], 2.6, 40) - spot.z) * e; }
      spot.k += ((g ? 1 : 0) - spot.k) * (1 - Math.exp(-dt / 1.2));
    }
  }

  // --- drawing (all in the picture's 2000 by 1200 units) --------------------------------------------------------------------
  /** How far the lane's picture still has to rise with the page before it is pinned (way in only). */
  const rise = () => (S.r > 0 ? 0 : clamp(1 - S.way) * DH);

  function laneGroup(ctx: Ctx, open: number, oy: number, lightK: number, floorOut = open, roofOut = open): void {
    const L = needLane();
    const lo = -open * 1000, ro = open * 1100, fo = floorOut * 620, uo = -roofOut * 420;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, oy, DW, DH - oy);
    ctx.clip();
    drawLayer(ctx, L.floor, 0, oy + fo);
    drawLayer(ctx, L.roof, 0, oy + uo);
    drawLayer(ctx, L.L, lo, oy);
    drawLayer(ctx, L.R, ro, oy);
    if (lightK > 0.01) {
      // the sun: every patch in one shape, so that where two overlap the stone is lit once
      ctx.beginPath();
      for (const s of slats) {
        const ox = s.on === 'L' ? lo : s.on === 'R' ? ro : 0, dy = oy + (s.on === 'floor' ? fo : 0);
        poly(ctx, s.pts.map((p): Pt => [p[0] + ox, p[1] + dy]));
      }
      ctx.globalCompositeOperation = 'color-dodge';
      ctx.fillStyle = css([70 + 60 * lightK, 56 + 50 * lightK, 20 + 30 * lightK]);
      ctx.fill('nonzero');
      ctx.globalCompositeOperation = 'source-over';
      // dust in the light
      ctx.fillStyle = `rgba(255,246,220,${(0.85 * lightK).toFixed(3)})`;
      const keep = clearRects;
      for (const m of motes) {
        const p = beamPoint(m.gap, m.u, m.v, m.s, sun.lane.az, sun.lane.alt);
        if (!p) continue;
        const x = p[0] + m.ox, y = p[1] + oy + m.oy + uo * 0.5;
        let hidden = false;
        for (const k of keep) if (x > k.left && x < k.right && y > k.top && y < k.bottom) { hidden = true; break; }
        if (hidden) continue;
        ctx.beginPath();
        ctx.arc(x, y, m.size * (0.7 + 0.5 * Math.sin(clock * 1.3 + m.sp * 20)), 0, 6.3);
        ctx.fill();
      }
    }
    drawCloth(ctx, clock, clothStir, 0, oy + uo);
    drawString(ctx, Math.sin(clock * 0.6) * 0.5 + lampA[0] * 2, 1, 0, oy + uo);
    drawLamps(ctx, lampA, 1, 0, oy + uo);
    ctx.restore();
  }

  function drawLanePlace(ctx: Ctx): void {
    const p = S.way, oy = rise();
    ctx.fillStyle = css(SKY_LANE);
    ctx.fillRect(0, oy, DW, DH - oy);
    if (oy > 0) { ctx.fillStyle = STREET_MARBLE; ctx.fillRect(0, 0, DW, oy + 0.5); }
    if (oy >= DH) return;
    const open = 0.2 * (1 - smooth(0.12, 1.08, p));
    laneGroup(ctx, open, oy, sun.lane.k * smooth(0.5, 1.15, p), 0, open);
    if (oy > 0) {
      // the marble's foot where it leaves the lane: one drawn line
      ctx.fillStyle = 'rgb(150,140,124)';
      ctx.fillRect(0, oy - 1, DW, 2);
    }
  }

  function drawRome(ctx: Ctx, alt: number, off: number, lampsOn: (i: number) => number, glare: number): void {
    const layer = needRiver();
    // the land and water, darkened by the hour, kept to their own shape; then the sky behind them
    drawLayer(ctx, layer);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = css(riverShade(alt));
    ctx.fillRect(0, 0, DW, DH);
    ctx.globalCompositeOperation = 'destination-in';
    drawLayer(ctx, layer);
    ctx.globalCompositeOperation = 'destination-over';
    riverSky(ctx, alt, off);
    ctx.globalCompositeOperation = 'source-over';
    const dusk = smooth(1, -5, alt);
    riverShimmer(ctx, clock, 0.25 + 0.75 * dusk, pointer.on ? pointer.x : -9999, pointer.y);
    riverLamps(ctx, RIVER_LAMPS.map((_, i) => lampsOn(i)), stir, clock);
    if (glare > 0.01) { ctx.fillStyle = css(SKY_LANE, glare); ctx.fillRect(0, 0, DW, DH); }
  }

  function drawFlorence(ctx: Ctx, flat: number): void {
    drawLayer(ctx, needLawn());
    lawnShadows(ctx, sun.lawn.az, sun.lawn.alt, clock, pointer.on ? pointer.x : -9999, pointer.y, 1 - flat);
    if (flat > 0.01) {
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = css(mix([255, 255, 255], [206, 214, 226], flat));
      ctx.fillRect(0, 0, DW, DH);
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  function drawVienna(ctx: Ctx): void {
    viennaSky(ctx, clock, -9);
    drawLayer(ctx, needVienna());
    // the sun's patches: gaps in the cloud crossing the ground from the north-north-west, and the pointer's own
    const spots: [number, number, number][] = [];
    for (let i = 0; i < 11; i++) {
      const sp = 1.5, x0 = hash(i, 11) * 44, z0 = hash(i, 12) * 58;
      const z = ((z0 - clock * sp * 0.78) % 58 + 58) % 58 + 1.5, x = ((x0 - clock * sp * 0.42) % 44 + 44) % 44 - 22;
      spots.push([x, z, 2.6 + hash(i, 13) * 4.2]);
    }
    if (spot.k > 0.02) spots.push([spot.x, spot.z, 1.7 * spot.k]);
    viennaSun(ctx, spots, 1);
  }

  /** The edge of light that brings Florence in over the river: everything left of it is the afternoon. */
  function sunEdge(f: number): number {
    // quick over the rail's column (its inks change as it passes: about 20 px of scroll), then at the page's pace
    if (f < FLIP_FLORENCE - 0.008) return -400 - (FLIP_FLORENCE - 0.008 - f) * 4000;
    if (f < FLIP_FLORENCE + 0.008) return lerp(-400, 560, (f - FLIP_FLORENCE + 0.008) / 0.016);
    return lerp(560, 2500, smooth(FLIP_FLORENCE + 0.008, 0.7, f) ** 0.8);
  }
  /** The cloud's shadow edge that brings Vienna in over Florence, from the right: lobed, as a cloud's shadow is. */
  const cloudEdge = (v: number, y: number) => lerp(2500, -500, smooth(0.22, 0.8, v)) + 120 * Math.sin(y * 0.0062 + 1.3) + 46 * Math.sin(y * 0.021 + 0.4) + (DH - y) * 0.22;

  let clearRects: Rect[] = [];
  function paint(ctx: Ctx): void {
    const { r, f, v } = S;
    if (v >= 1) { drawVienna(ctx); return; }
    if (v > 0) {
      drawFlorence(ctx, smooth(0.04, 0.3, v));
      const from = cloudEdge(v, 0);
      if (from < 2700) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cloudEdge(v, -10), -10);
        for (let y = 0; y <= DH + 20; y += 20) ctx.lineTo(cloudEdge(v, y), y);
        ctx.lineTo(DW + 10, DH + 20);
        ctx.lineTo(DW + 10, -10);
        ctx.closePath();
        ctx.clip();
        drawVienna(ctx);
        ctx.restore();
        // the shadow's edge itself: one line of weight
        ctx.beginPath();
        ctx.moveTo(cloudEdge(v, -10), -10);
        for (let y = 0; y <= DH + 20; y += 20) ctx.lineTo(cloudEdge(v, y), y);
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(60,70,90,0.5)';
        ctx.stroke();
      }
      return;
    }
    if (f >= 1) { drawFlorence(ctx, 0); return; }
    if (f > 0) {
      drawRome(ctx, eveningAt(1).alt, eveningAt(1).off, () => 1, 0);
      const e = sunEdge(f);
      if (e > -399) {
        const slope = 0.25, top = e + slope * 600, foot = e - slope * 600;
        // the first of the light ahead of the edge, on the dusk: soft, as light is
        const g = ctx.createLinearGradient(e, 0, e + 300, 75);
        g.addColorStop(0, 'rgba(255,226,170,0.5)');
        g.addColorStop(1, 'rgba(255,226,170,0)');
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = g;
        ctx.fillRect(Math.min(top, foot) - 10, 0, 480 + Math.abs(top - foot), DH);
        ctx.globalCompositeOperation = 'source-over';
        ctx.save();
        ctx.beginPath();
        poly(ctx, [[-10, -10], [top, -10], [foot, DH + 10], [-10, DH + 10]]);
        ctx.clip();
        drawFlorence(ctx, 0);
        ctx.restore();
      }
      return;
    }
    if (r >= 1) { drawRome(ctx, eveningAt(1).alt, eveningAt(1).off, () => 1, 0); return; }
    if (r > 0) {
      const ev = eveningAt(r);
      const N = RIVER_LAMPS.length;
      drawRome(ctx, ev.alt, ev.off, (i) => smooth(0, 0.03, r - (rFlip + 0.09 + (0.2 * i) / N)), 1 - smooth(0, 0.1, r));
      // the lane, opening: its halves stand in front until the sun is under, then go into shade and draw away
      const open = 0.26 * smooth(0.015, rFlip - 0.03, r) + 0.74 * smooth(rFlip + 0.03, 0.66, r);
      if (open < 0.995 && sctx && scratch) {
        const shade = smooth(rFlip - 0.004, rFlip + 0.004, r), warm = smooth(0.02, rFlip - 0.05, r) * (1 - shade);
        sctx.setTransform(1, 0, 0, 1, 0, 0);
        sctx.clearRect(0, 0, scratch.width, scratch.height);
        sctx.setTransform(ctx.getTransform());
        laneGroup(sctx, open, 0, sun.lane.k * (1 - smooth(0, rFlip * 0.8, r)), smooth(rFlip + 0.03, 0.66, r), smooth(0.01, rFlip - 0.08, r) * 1.6);
        sctx.globalCompositeOperation = 'source-atop';
        if (warm > 0.01) { sctx.fillStyle = `rgba(255,170,96,${(0.2 * warm).toFixed(3)})`; sctx.fillRect(0, 0, DW, DH); }
        if (shade > 0.01) { sctx.fillStyle = css(mix([20, 22, 38], [12, 15, 30], smooth(rFlip, 0.6, r)), 0.92 * shade); sctx.fillRect(0, 0, DW, DH); }
        sctx.globalCompositeOperation = 'source-over';
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(scratch, 0, 0);
        ctx.restore();
      }
      return;
    }
    drawLanePlace(ctx);
  }

  function draw(): void {
    if (!strips.length) return;
    clearRects = opts.clear().map((k) => ({ left: k.left / sx, right: k.right / sx, top: k.top / sy, bottom: k.bottom / sy }));
    slats = laneLight(sun.lane.az, sun.lane.alt);
    for (const s of strips) {
      const ctx = s.ctx;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, s.c.width, s.c.height);
      ctx.setTransform(px * sx, 0, 0, px * sy, 0, -s.top * px);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      paint(ctx);
    }
    frames++;
  }

  function render(): void {
    read();
    if (reduced || gov.tier >= 4) step(1);
    draw();
    kick();
  }

  // --- the loop: only while in view; the governor hears every frame where the page has no loop of its own ----------------
  const still = () => reduced || gov.tier >= 4 || pinT !== null;
  function frame(now: number): void {
    raf = 0;
    if (document.hidden || !opts.active()) { last = 0; return; }
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
    if (opts.reportFrames && last) gov.frame(now - last, now);
    last = now;
    if (!still()) {
      if (now - lastDraw >= 30) {
        const d = lastDraw ? Math.min(0.1, (now - lastDraw) / 1000) : dt;
        lastDraw = now;
        clock += d;
        read();
        step(d);
        draw();
        housekeeping();
      }
      raf = requestAnimationFrame(frame);
    }
  }
  function kick(): void {
    if (!raf && !still() && !document.hidden && opts.active()) raf = requestAnimationFrame(frame);
  }

  const onScroll = () => { if (still()) render(); else { read(); kick(); } };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    pointer.x = e.clientX / sx;
    pointer.y = e.clientY / sy;
    pointer.at = performance.now();
    pointer.on = !opts.clear().some((k) => e.clientX > k.left && e.clientX < k.right && e.clientY > k.top && e.clientY < k.bottom);
    kick();
  };
  const onLeave = () => { pointer.on = false; };
  const onVis = () => { last = 0; kick(); };
  let resizeT = 0;
  const onResize = () => { clearTimeout(resizeT); resizeT = window.setTimeout(relayout, 120); };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);
  document.addEventListener('visibilitychange', onVis);
  addEventListener('resize', onResize);
  gov.onChange(() => { if (pixels() !== px) relayout(); else render(); });

  read();
  host.dataset.inks = inks;
  relayout();

  return {
    render,
    relayout,
    destroy() {
      cancelAnimationFrame(raf);
      removeEventListener('scroll', onScroll);
      removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', onVis);
      removeEventListener('resize', onResize);
      for (const s of strips) s.c.remove();
    },
    state: () => ({
      place: place(), ...S, inks, rFlip, px, strips: strips.length, megapixels: strips.reduce((a, s) => a + s.c.width * s.c.height, 0) / 1e6, frames, tier: gov.tier, still: still(),
      sunLane: { ...sun.lane }, sunLawn: { ...sun.lawn }, evening: eveningAt(S.r), lamps: [...lampA], stir: [...stir], spot: { ...spot }, slats: slats.length, pointer: { ...pointer },
      painted: { lane: !!lane, river: !!river, lawn: !!lawn, vienna: !!vienna }, viennaGround: VIENNA.ground, laneFar: LANE.far,
    }),
  };
}
