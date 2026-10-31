// The street part of the Holy Cities room (decisions page: the four "The street" rows, decision 6), second round:
// four grounds, each one real surface under its real light, seen as the eye sees the ground when walking: looking
// down. No building, no horizon. Lab: /lab/holy-cities-street. In the room it is mounted by streetGround(), at the
// end of this file (one line in _light.ts).
//
// What is drawn, and from what (each module's header has the detail):
//   Jerusalem  the Old City's limestone paving (_street-stone.ts) from "The green cart" and "The policeman", under
//              the market's awnings: slats of sun through the gaps where the computed sun (_sun.ts; the frame's row
//              in the page's `suns`) puts them for the minute of the photograph in view, the shadows of hanging
//              lamps and a wire of bulbs lying along the sun's bearing, dust in the beams. How strongly the sun
//              shows follows the modelled cloud for that frame's hour (_street-cloud.json: 68 to 90 percent on
//              7 February, 16 to 60 on the 8th, 42 to 63 on the 9th), and it comes and goes as cloud passes.
//   Rome       the river (_street-water.ts) from "The bridge at dusk". The paving runs to the quay's coping and the
//              water begins. As the page goes down the sun follows its computed path for Rome on 13 April 2025 from
//              42 minutes before sunset (19:49) to the end of civil dusk (20:18): its path of light on the water
//              leans by its bearing and goes out as it goes under; then dusk, the bridge's reflection with its
//              arches upside down, and the lamps' reflections coming on one after another.
//   Florence   winter grass by the river (_street-grass.ts) from "Two men on the grass": the water's far edge is a
//              bank, and the shadows of bare trees lie across the grass from the computed sun for each frame.
//   Vienna     the Belvedere's gravel and striped lawn (_street-gravel.ts) from "The nun at the Belvedere", under
//              the modelled cloud for that hour (55 percent at 15:00 on 31 March 2025, from the north-north-west,
//              after light showers): the cloud's shadow crossing, damp gravel, puddles holding the sky.
//
// How it is made. The surfaces are painted once into the page itself, in tiles that scroll with it (so a kerb, a
// bank, a border are where the page has them, and scrolling costs nothing); only the tiles near the window exist.
// The light is one canvas the size of the window, pinned to it, drawn 30 times a second while the street is in
// view: shade, slats, shadows, cloud, dusk, reflections. Light is soft, so it is drawn at one pixel to a CSS pixel
// (the shade and the tree and cloud shadows smaller still and scaled up); the surfaces are at the screen's own
// pixels. One place moves at a time: the one under the middle of the window.
//
// The inks. Dark on the paving, the grass and the gravel, light on the dusk water. Between pale water and dusk
// there is no tone on which either of the rail's inks reads, so dusk does not come with the scroll: where the sun
// goes under (the quay's edge a tenth of a screen above the window's top) it falls on its own clock in 0.7 s, and
// lifts the same way as the bank comes to the window's foot ("Back to February"), so the grass is never seen dark. The inks change once in
// each, as the light passes the tone between them.
//
// Estimated, not recorded: the scale; that the lane runs north; that up the page is west on the river; the
// awnings, lamps, trees, puddles; how fast cloud moves; every tone (set pale or dark enough for the rail's inks).
//
// governor.ts tiers: 0 full, 1 to 3 fewer pixels in the tiles (1.5, 1.25, 1 to a CSS pixel) and the light (0.75,
// 0.75, 0.5), 4 the still frame that reduced motion also gets. Debug: ?place=lane|rome|florence|vienna and
// ?way=<screens> scroll there on load, ?t=<s> pins the clock, ?photo=<id> the minute, ?dusk=0|1 the dusk,
// ?px=<n> the tiles' pixels per CSS pixel, ?tier=0..4.
import { governor } from '../../../components/room/governor';
import { sunDay, sunPosition } from './_sun';
import cloudRecord from './_street-cloud.json';
import { type Ctx, type Edges, RAIL, blob, clamp, css, lerp, mix, smooth } from './_street-kit';
import type { LightContext, LightHandle } from './_light';
import { announce, lite } from './_titles';
import { COPING, FOOT, type LampState, paintStone, stepLamps, stoneLayout, stoneLight, type StoneLight } from './_street-stone';
import { DUSK_WATER, type Ring, bridgeSpan, lampXs, paintWater, waterDay, waterDusk, waterRings } from './_street-water';
import { branchShadows, paintGrass, shadowClip } from './_street-grass';
import { cloudShadow, paintGravel, puddles } from './_street-gravel';

/** The way in: the height of its track in screens, and the stretch of it (screens since its top met the window's foot) the title stands for. */
export const STREET_WAY = 3.35;
export const STREET_TITLE: [number, number] = [1.08, 1.68];
/** The gaps between the places' rows, in screens: into Rome, into Florence, into Vienna. */
export const STREET_GAPS = { rome: 2.4, florence: 1.5, vienna: 1.0 } as const;
/** Where in each gap the ground changes, as a share of the gap's height: the quay's edge, the bank, the path's border. */
export const STREET_EDGES = { rome: 0.4 / 2.4, florence: 0.5, vienna: 0.45 } as const;
/** Where in the gap into Florence its dated line stands (a share of the gap's height from its top). */
export const STREET_DATED = 0.86;
/** The pale marble tone the page above the street ends in (the stand-in for Florence's wall). */
export const STREET_MARBLE = 'rgb(236,231,220)';
/** The first frame of each place: the minute its ground rests at when none of its photographs is in view. */
export const STREET_FIRST = { lane: 'jerusalem-20250207-001', rome: 'rome-first-20250413-012', florence: 'florence-20250216-002', vienna: 'vienna-20250331-001' } as const;

export interface StreetSun { utc: string; azimuth: number; altitude: number; section: string }
export interface StreetOptions {
  /** Where the grounds change, in CSS px below the top of the host: the quay's edge, the bank, the path's border. */
  edges: () => { quay: number; bank: number; path: number };
  /** The photograph in view, or null. */
  photo: () => string | null;
  /** Each street photograph's sun (from _sun-table.ts, at build). */
  suns: Record<string, StreetSun>;
  /** Told when the rail's inks should change: 'light' on the river at dusk, 'dark' elsewhere. */
  onInks?: (inks: 'dark' | 'light') => void;
  /** True where no room loop reports frame times to the governor (the lab page). */
  reportFrames?: boolean;
  /** False while the light should wait though the sheet is in view (the room: another scene is still the one
   *  moving, or the sheet has faded out): no loop runs, and a scroll still draws the frame where the page is. */
  run?: () => boolean;
}
export interface StreetHandle {
  render: () => void;
  relayout: () => void;
  destroy: () => void;
  state: () => Record<string, unknown>;
  /** whether its animation loop is running */
  looping: () => boolean;
}

const ROME = { lat: 41.9, lon: 12.46, date: '2025-04-13' } as const;
const P_FLIP = 0.1;
const Q_FLIP = -0.97;
const DUSK_S = 0.7;
const TILE = 120;

/** How strongly the sun shows in the lane for a frame's hour: the modelled cloud there (1 clear, 0.6 overcast). */
function laneStrength(utc: string): number {
  const rec = (cloudRecord as { records: Record<string, { hours: { time: string; cloud: number }[] }> }).records['jerusalem-2025-02-07-to-09'];
  const local = new Date(Date.parse(utc) + 2 * 3600000).toISOString().slice(0, 13) + ':00';
  const h = rec?.hours.find((x) => x.time === local);
  return 1 - 0.4 * ((h?.cloud ?? 60) / 100);
}

/** `host` is a sheet lying in the page under the street's sections, from the top of the way in to the foot of the
 *  last place (position absolute, behind the content). The surfaces and the light are put inside it. */
export function mountStreet(host: HTMLElement, opts: StreetOptions): StreetHandle {
  const q = new URLSearchParams(location.search);
  const pinT = q.has('t') ? Number(q.get('t')) : null;
  const pinPhoto = q.get('photo');
  const pinDusk = q.has('dusk') ? Number(q.get('dusk')) : null;
  const pinPx = q.has('px') ? clamp(Number(q.get('px')), 0.5, 3) : null;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || lite(); // a phone: the still
  const gov = governor();

  const tilesEl = document.createElement('div');
  tilesEl.style.cssText = 'position:absolute;inset:0;overflow:hidden;contain:strict;';
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:sticky;top:0;left:0;width:100%;pointer-events:none;z-index:1;';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;';
  wrap.appendChild(canvas);
  host.append(tilesEl, wrap);
  const ctx = canvas.getContext('2d')!;
  const mkLow = () => { const c = document.createElement('canvas'); return { c, g: c.getContext('2d')! }; };
  const lowA = mkLow(), lowB = mkLow(), cloudC = mkLow();
  let cloudImg: ImageData | null = null;

  let W = 0, H = 0, hostH = 0, s = 1, px = 2, opx = 1;
  let E: Edges = { quay: 1e6, bank: 2e6, path: 3e6, end: 4e6, UW: 2000, UH: 1200 };
  let edgesKey = '';
  const tiles = new Map<number, HTMLCanvasElement>();
  const pool: HTMLCanvasElement[] = [];
  let painted = 0, paintMs = 0;

  // --- Rome's evening: the sun's computed path from 42 minutes before sunset to the end of civil dusk -----------------
  const day = sunDay(ROME.lat, ROME.lon, ROME.date);
  const tSet = day.sunset ?? Date.parse('2025-04-13T17:49:00Z'), tDusk = day.civilDusk ?? Date.parse('2025-04-13T18:18:00Z');
  /** The sun where the page is: p is how far the quay's edge stands above the window's top, in screens. */
  const eveningAt = (p: number) => {
    const t = p < 0 ? lerp(tSet - 42 * 60000, tSet - 60000, clamp((p + 0.95) / 0.95)) : lerp(tSet - 60000, tDusk, clamp(p / 0.9));
    const sp = sunPosition(ROME.lat, ROME.lon, t);
    return { alt: sp.apparent, az: sp.azimuth };
  };

  // --- state on its own clocks -----------------------------------------------------------------------------------------
  const first = (id: string): StreetSun => opts.suns[id] ?? { utc: '2025-02-07T08:46:48Z', azimuth: 158.8, altitude: 40.4, section: 'old-city' };
  const sun = {
    lane: { az: first(STREET_FIRST.lane).azimuth, alt: first(STREET_FIRST.lane).altitude, k: laneStrength(first(STREET_FIRST.lane).utc) },
    lawn: { az: first(STREET_FIRST.florence).azimuth, alt: first(STREET_FIRST.florence).altitude },
  };
  type Place = 'lane' | 'rome' | 'florence' | 'vienna';
  const clocks: Record<Place, number> = { lane: pinT ?? 3, rome: pinT ?? 3, florence: pinT ?? 3, vienna: pinT ?? 3 };
  let last = 0, raf = 0, frames = 0, lastDraw = 0, drawMs = 0, lastTop = NaN, ticks = 0;
  let V = 0, started = false; // the dusk: 0 day, 1 dusk
  let inks: 'dark' | 'light' = 'dark';
  let S = { top: 0, y0: 0, p: -9, qq: -9, c: 0, place: 'lane' as Place };
  let layout: StoneLight | null = null;
  const lamps = new Map<number, LampState>();
  const lampOn: number[] = [];
  const rings: Ring[] = [];
  const pointer = { x: -9999, y: -9999, cy: -9999, at: -1e9, on: false, speed: 0, ringAt: 0 };
  const stir = { x: 0, y: 0, e: 0 };
  const spot = { x: 1000, y: 0, k: 0 };

  // --- layout ----------------------------------------------------------------------------------------------------------
  const pixels = () => pinPx ?? Math.min(Math.min(2, Math.max(1, devicePixelRatio || 1)), [2, 1.5, 1.25, 1, 1][gov.tier] ?? 1);
  function readEdges(): boolean {
    const e = opts.edges();
    hostH = host.clientHeight;
    const key = [e.quay, e.bank, e.path, hostH, W, H, px].map((v) => Math.round(v)).join(',');
    if (key === edgesKey) return false;
    edgesKey = key;
    E = { quay: e.quay / s, bank: e.bank / s, path: e.path / s, end: hostH / s, UW: W / s, UH: H / s };
    // what shows where a tile is not painted yet: each ground's own tone
    const st = (c: string, a: number, b: number) => `${c} ${Math.round(a)}px, ${c} ${Math.round(b)}px`;
    host.style.background = `linear-gradient(to bottom, ${st(STREET_MARBLE, 0, FOOT * s)}, ${st('rgb(228,218,198)', FOOT * s, e.quay)}, ${st('rgb(146,170,184)', e.quay, e.bank)}, ${st('rgb(164,183,98)', e.bank, e.path)}, ${st('rgb(236,234,228)', e.path, hostH)})`;
    for (const [i, c] of tiles) { c.remove(); pool.push(c); tiles.delete(i); }
    return true;
  }
  function relayout(): void {
    W = host.clientWidth || innerWidth;
    H = innerHeight;
    s = clamp(W / 2000, 0.5, 1.5);
    px = pixels();
    opx = Math.min(1, [1, 0.75, 0.75, 0.5, 0.5][gov.tier] ?? 1) * Math.min(1, 2.45e6 / (W * H));
    wrap.style.height = `${H}px`;
    wrap.style.marginBottom = `${-H}px`;
    canvas.width = Math.max(2, Math.round(W * opx));
    canvas.height = Math.max(2, Math.round(H * opx));
    lowA.c.width = Math.ceil(W / 5); lowA.c.height = Math.ceil(H / 5);
    lowB.c.width = Math.ceil(W / 2.5); lowB.c.height = Math.ceil(H / 2.5);
    edgesKey = '';
    readEdges();
    const gw = Math.ceil(E.UW / 24) + 1, gh = Math.ceil(E.UH / 24) + 1;
    cloudC.c.width = gw; cloudC.c.height = gh;
    cloudImg = cloudC.g.createImageData(gw, gh);
    render();
  }

  // --- the surfaces: tiles in the page --------------------------------------------------------------------------------
  function paintTile(i: number): void {
    const t0 = performance.now();
    const c = pool.pop() ?? document.createElement('canvas');
    const w = Math.round(W * px), h = Math.round(TILE * px);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    c.style.cssText = `position:absolute;left:0;top:${i * TILE}px;width:${W}px;height:${TILE}px;display:block;`;
    const g = c.getContext('2d', { alpha: false })!;
    const y0 = (i * TILE) / s, y1 = ((i + 1) * TILE) / s;
    g.setTransform(px * s, 0, 0, px * s, 0, -i * TILE * px);
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.fillStyle = STREET_MARBLE; g.fillRect(0, y0, E.UW, y1 - y0);
    if (y1 > E.quay && y0 < E.bank + 90) paintWater(g, E, y0, y1);
    if (y0 < E.quay + 30) paintStone(g, E, y0, y1);
    if (y1 > E.path - 4) paintGravel(g, E, y0, y1);
    if (y1 > E.bank - 90 && y0 < E.path + 12) paintGrass(g, E, y0, y1);
    tilesEl.appendChild(c);
    tiles.set(i, c);
    painted++;
    paintMs = performance.now() - t0;
  }
  let dirDown = true;
  /** Paints every tile the window shows that is not there yet, then one more ahead; lets go of the far ones. */
  function upkeep(): void {
    const top = -host.getBoundingClientRect().top;
    if (top + H < -H || top > hostH + H) return;
    const lastI = Math.ceil(hostH / TILE) - 1;
    const a = Math.max(0, Math.floor(top / TILE)), b = Math.min(lastI, Math.floor((top + H - 1) / TILE));
    for (let i = a; i <= b; i++) if (!tiles.has(i)) paintTile(i);
    const ka = Math.max(0, Math.floor((top - H * (dirDown ? 0.4 : 1.1)) / TILE)), kb = Math.min(lastI, Math.floor((top + H + H * (dirDown ? 1.1 : 0.4)) / TILE));
    for (const [i, c] of tiles) if (i < ka - 2 || i > kb + 2) { c.remove(); pool.push(c); tiles.delete(i); }
    if (pool.length > 6) pool.length = 6;
    const order: number[] = [];
    for (let k = 1; k <= kb - b || k <= a - ka; k++) { if (dirDown) { if (b + k <= kb) order.push(b + k); if (a - k >= ka) order.push(a - k); } else { if (a - k >= ka) order.push(a - k); if (b + k <= kb) order.push(b + k); } }
    for (const i of order) if (!tiles.has(i)) { paintTile(i); break; }
  }

  // --- where the page is ------------------------------------------------------------------------------------------------
  function read(): void {
    const r = host.getBoundingClientRect();
    const top = clamp(-r.top, 0, Math.max(0, hostH - H)); // the light's canvas, below the host's top (it is pinned)
    if (!Number.isNaN(lastTop) && top !== lastTop) dirDown = top > lastTop;
    const y0 = top / s, mid = y0 + E.UH / 2;
    const p = (y0 - E.quay) / E.UH, qq = (y0 - E.bank) / E.UH;
    const c = smooth(-1.0, -0.3, (y0 - E.path) / E.UH);
    const place: Place = mid < E.quay ? 'lane' : mid < E.bank ? 'rome' : mid < E.path ? 'florence' : 'vienna';
    S = { top, y0, p, qq, c, place };
  }
  const duskTarget = () => (pinDusk !== null ? pinDusk : S.p > P_FLIP && S.qq < Q_FLIP ? 1 : 0);
  const ease = (v: number) => v * v * v * (v * (v * 6 - 15) + 10);
  function setInks(): void {
    const want: 'dark' | 'light' = ease(V) >= 0.5 ? 'light' : 'dark';
    if (want !== inks) { inks = want; host.dataset.inks = inks; opts.onInks?.(inks); }
  }

  // --- the clocks' own motion ---------------------------------------------------------------------------------------------
  function step(dt: number, now: number): void {
    const id = pinPhoto ?? opts.photo();
    const sp = id ? opts.suns[id] : undefined;
    const e = reduced ? 1 : 1 - Math.exp(-dt / 1.1);
    const tl = sp && sp.section === 'old-city' ? sp : first(STREET_FIRST.lane);
    sun.lane.az += (tl.azimuth - sun.lane.az) * e;
    sun.lane.alt += (tl.altitude - sun.lane.alt) * e;
    sun.lane.k += (laneStrength(tl.utc) - sun.lane.k) * e;
    const tf = sp && sp.section === 'florence-street' ? sp : first(STREET_FIRST.florence);
    sun.lawn.az += (tf.azimuth - sun.lawn.az) * e;
    sun.lawn.alt += (tf.altitude - sun.lawn.alt) * e;
    // the dusk falls and lifts on its own clock
    const target = duskTarget();
    if (!started || still()) V = target; else V = target > V ? Math.min(target, V + dt / DUSK_S) : Math.max(target, V - dt / DUSK_S);
    started = true;
    setInks();
    if (still()) return;
    clocks[S.place] += dt;
    const here = pointer.on && now - pointer.at < 4000;
    const fresh = pointer.on && now - pointer.at < 160;
    pointer.speed *= Math.exp(-dt / 0.25);
    const py = S.y0 + pointer.cy / s;
    stir.e += ((fresh ? 1 : 0) - stir.e) * (1 - Math.exp(-dt / (fresh ? 0.25 : 1.7)));
    if (fresh) { stir.x += (pointer.x - stir.x) * (1 - Math.exp(-dt / 0.3)); stir.y += (py - stir.y) * (1 - Math.exp(-dt / 0.3)); }
    if (S.place === 'lane' && layout) stepLamps(layout, lamps, dt, clocks.lane, { x: pointer.x, y: py, on: fresh, speed: pointer.speed });
    // the lamps on the bridge come on one after another once it is dusk
    const n = lampXs(E).length;
    for (let i = 0; i < n; i++) {
      const on = V > 0.9 && S.p > 0.34 + (0.34 * i) / Math.max(1, n - 1) ? 1 : 0;
      lampOn[i] = (lampOn[i] ?? on) + (on - (lampOn[i] ?? on)) * (1 - Math.exp(-dt / 0.45));
    }
    for (const r of rings) r.t += dt;
    while (rings.length && rings[0].t > 4.6) rings.shift();
    if (fresh && py > E.quay + 40 && py < E.bank && now - pointer.ringAt > 190) { pointer.ringAt = now; rings.push({ x: pointer.x, y: py, t: 0 }); if (rings.length > 9) rings.shift(); }
    // the patch of sun under the cloud follows the pointer slowly
    const eS = 1 - Math.exp(-dt / 1.5);
    if (here) { spot.x += (pointer.x - spot.x) * eS; spot.y += (py - spot.y) * eS; }
    spot.k += ((here && S.place === 'vienna' ? 1 : 0) - spot.k) * (1 - Math.exp(-dt / 1.2));
  }

  // --- drawing: the light, in units ---------------------------------------------------------------------------------------
  const setLow = (L: { c: HTMLCanvasElement; g: Ctx }, y0: number): void => {
    L.g.setTransform(1, 0, 0, 1, 0, 0);
    L.g.globalCompositeOperation = 'source-over';
    L.g.clearRect(0, 0, L.c.width, L.c.height);
    L.g.setTransform(L.c.width / E.UW, 0, 0, L.c.height / E.UH, 0, (-y0 * L.c.height) / E.UH);
  };
  function draw(): void {
    const t0 = performance.now();
    const { y0, p, qq, c } = S, y1 = y0 + E.UH, UW = E.UW, UH = E.UH;
    const k = opx * s;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(k, 0, 0, k, 0, -y0 * k);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const Ve = ease(V), day = 1 - Ve;
    const romeSide = qq < Q_FLIP;
    const ev = eveningAt(p);
    // 1. the lane: shade, slats, lamp shadows, dust
    if (y0 < E.quay - COPING) {
      // the cloud passing: the sun's strength breathes, and goes as Rome's sun goes down
      const pass = reduced ? 0.9 : 0.8 + 0.2 * Math.sin(clocks.lane * 0.52) * Math.sin(clocks.lane * 0.19 + 1.3) + 0.1 * Math.sin(clocks.lane * 0.83);
      const kk = clamp(sun.lane.k * pass * 1.12) * day;
      layout = stoneLayout(E, y0, y1, sun.lane.az, sun.lane.alt, reduced ? 0 : clocks.lane);
      setLow(lowA, y0);
      stoneLight(ctx, lowA.g, E, y0, y1, layout, { az: sun.lane.az, alt: sun.lane.alt, k: kk }, clocks.lane, lamps, stir, () => {
        ctx.globalAlpha = day;
        ctx.drawImage(lowA.c, 0, y0, UW, UH);
        ctx.globalAlpha = 1;
      });
    } else layout = null;
    // 2. Florence: the trees' shadows on the grass and the walk
    if (y1 > E.bank - 40 && y0 < E.path + 2 * UH && c < 0.98 && day > 0.02) {
      setLow(lowB, y0);
      branchShadows(lowB.g, E, y0, y1, sun.lawn.az, sun.lawn.alt, reduced ? 0 : clocks.florence, stir);
      lowB.g.globalCompositeOperation = 'source-in';
      lowB.g.fillStyle = 'rgb(44,62,56)';
      lowB.g.fillRect(0, y0, UW, UH);
      const a = (1 - c) * day;
      // lighter under the rail's column (0.24 of it against 0.56), deepening to the right over 400 units: no step at the rail's edge
      const thin = lowB.g.createLinearGradient(RAIL - 30, 0, RAIL + 400, 0);
      for (let i = 0; i <= 8; i++) { const t = i / 8; thin.addColorStop(t, `rgba(0,0,0,${(0.24 / 0.56 + (1 - 0.24 / 0.56) * t * t * (3 - 2 * t)).toFixed(3)})`); }
      lowB.g.globalCompositeOperation = 'destination-in';
      lowB.g.fillStyle = thin;
      lowB.g.fillRect(0, y0, UW, UH);
      lowB.g.globalCompositeOperation = 'source-over';
      ctx.save();
      shadowClip(ctx, E, y1 + 10);
      ctx.globalAlpha = 0.56 * a;
      ctx.drawImage(lowB.c, 0, y0, UW, UH);
      ctx.restore();
    }
    // 3. Vienna: the cloud's shadow, open round the pointer's patch of sun, the puddles left bright
    if (c > 0.01 && cloudImg) {
      cloudShadow(cloudImg, 24, y0 - 12, reduced ? 0 : clocks.vienna, c, spot);
      cloudC.g.putImageData(cloudImg, 0, 0);
      setLow(lowB, y0);
      lowB.g.imageSmoothingEnabled = true; lowB.g.imageSmoothingQuality = 'high';
      lowB.g.drawImage(cloudC.c, 0, y0 - 12, cloudC.c.width * 24, cloudC.c.height * 24);
      lowB.g.globalCompositeOperation = 'destination-out';
      lowB.g.fillStyle = 'rgba(0,0,0,0.86)';
      for (const pd of puddles(E, y0, y1)) { lowB.g.beginPath(); blob(lowB.g, pd.pts); lowB.g.fill(); }
      ctx.drawImage(lowB.c, 0, y0, UW, UH);
    }
    // 4. the evening: the light warms and dims a little as the sun comes down, then dusk
    const pre = romeSide ? 0.2 * smooth(7, -1, ev.alt) * smooth(-1.6, -0.6, p) : 0;
    const veil = lerp(pre, 0.965, Ve);
    if (veil > 0.004) { ctx.fillStyle = css(mix([255, 190, 140], DUSK_WATER, Ve), veil); ctx.fillRect(0, y0, UW, UH); }
    // 5. the water's own light
    if (y1 > E.quay && y0 < E.bank + 40) {
      if (day > 0.02) waterDay(ctx, E, y0, y1, clocks.rome, { alt: romeSide ? ev.alt : -9, tilt: ev.az - 270 }, day);
      if (Ve > 0.02) waterDusk(ctx, E, y0, y1, clocks.rome, Ve, (i) => lampOn[i] ?? 0, rings);
      waterRings(ctx, E, rings, Ve);
    }
    frames++;
    drawMs += (performance.now() - t0 - drawMs) * 0.1;
  }

  function render(): void {
    if (!W) return;
    read();
    upkeep();
    step(still() ? 1 : 0, performance.now());
    draw();
    kick();
  }

  // --- the loop: only while in view ----------------------------------------------------------------------------------------
  const still = () => reduced || gov.tier >= 4 || pinT !== null;
  const runs = () => (opts.run ? opts.run() : true);
  const active = () => { const r = host.getBoundingClientRect(); return r.bottom > -H * 0.5 && r.top < H * 1.5; };
  function frame(now: number): void {
    raf = 0;
    if (document.hidden || !active() || !runs()) { last = 0; lastTop = NaN; return; }
    if (opts.reportFrames && last) gov.frame(now - last, now);
    last = now;
    if (++ticks % 40 === 0 && readEdges()) lastTop = NaN;
    read();
    upkeep();
    if (!still()) {
      const moved = S.top !== lastTop;
      if (moved || now - lastDraw >= 30) {
        const d = lastDraw ? Math.min(0.1, (now - lastDraw) / 1000) : 0.016;
        lastDraw = now;
        lastTop = S.top;
        step(d, now);
        draw();
      }
      raf = requestAnimationFrame(frame);
    }
  }
  function kick(): void {
    if (!raf && !still() && runs() && !document.hidden && active()) raf = requestAnimationFrame(frame);
  }

  const onScroll = () => { if (still() || !runs()) { if (active()) render(); } else kick(); };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const now = performance.now(), r = wrap.getBoundingClientRect();
    const x = (e.clientX - r.left) / s, cy = e.clientY - r.top;
    const dtm = Math.max(8, now - pointer.at);
    if (pointer.on) pointer.speed = Math.hypot(x - pointer.x, (cy - pointer.cy) / s) / (dtm / 1000);
    pointer.x = x; pointer.cy = cy; pointer.at = now;
    pointer.on = !(e.target instanceof Element && e.target.closest('img, figure, a, button'));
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
  gov.onChange(() => relayout());

  host.dataset.inks = inks;
  relayout();
  // debug: go to a place
  const go = q.get('place'), goWay = q.get('way');
  if (go || goWay) {
    const e = opts.edges();
    const y = goWay ? (Number(goWay) - 1) * H : go === 'lane' ? 2.1 * H : go === 'rome' ? e.quay + 0.72 * H : go === 'florence' ? e.bank + 0.95 * H : e.path + 0.55 * H;
    scrollTo(0, host.getBoundingClientRect().top + scrollY + y);
    render();
  }

  return {
    render,
    relayout,
    looping: () => raf !== 0,
    destroy() {
      cancelAnimationFrame(raf);
      removeEventListener('scroll', onScroll);
      removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', onVis);
      removeEventListener('resize', onResize);
      tilesEl.remove();
      wrap.remove();
    },
    state: () => {
      const top = -host.getBoundingClientRect().top;
      let on = 0;
      for (const [i, c] of tiles) if ((i + 1) * TILE > top && i * TILE < top + H) on += c.width * c.height;
      const B = bridgeSpan(E);
      return {
        ...S, V, inks, px, opx, s, tiles: tiles.size, tilesPainted: painted, tileMs: +paintMs.toFixed(1), tileMP: (Math.round(W * px) * Math.round(TILE * px)) / 1e6,
        lightMP: (canvas.width * canvas.height) / 1e6, onScreenMP: (on + canvas.width * canvas.height) / 1e6, frames, drawMs: +drawMs.toFixed(2), tier: gov.tier, still: still(), runs: runs(), active: active(),
        sunLane: { ...sun.lane }, sunLawn: { ...sun.lawn }, evening: eveningAt(S.p), lamps: [...lamps.entries()].map(([id, l]) => [id, +l.a.toFixed(3)]), lampOn: lampOn.map((v) => +v.toFixed(2)),
        rings: rings.length, spot: { ...spot }, stir: { ...stir }, slats: layout?.gaps.length ?? 0, pointer: { ...pointer },
        edges: { quay: E.quay * s, bank: E.bank * s, path: E.path * s }, bridge: { top: B.top * s, foot: B.foot * s }, flips: { rome: (E.quay + P_FLIP * E.UH) * s, florence: (E.bank + Q_FLIP * E.UH) * s },
      };
    },
  };
}

// ---- in the room ------------------------------------------------------------------------------------------------------

/**
 * THE STREET IN THE ROOM (_light.ts). The page gives it: the way in's track ([data-hc-passage="street"], the #street
 * section, STREET_WAY screens, with the title in it); the three stretches of open ground the surfaces change in
 * ([data-street-gap="rome|florence|vienna"], at the head of those sections); and, after #vienna, the room's own gap
 * before the next section (the track of the passage into Elsewhere, _colour.ts).
 *
 * The sheet the surfaces are painted into is made here and laid in the page's own flow, under the street's sections
 * and the rail, from the top of the way in to one screen into that last gap (it scrolls with the page; only the light is
 * pinned). The street's sections are light sections; the rail's inks are set here for as long as the sheet is under
 * the rail (data-hc-street on the room: dark on paving, grass and gravel, light on the river after dusk), each
 * change made once, as the dusk falls or lifts.
 *
 * The end. The gravel goes on under its cloud for the last gap's first screen while the next scene's dark closes
 * over it from the rail's side (_colour.ts: its box lies over this sheet, cut at a door's edge, and takes the rail's
 * inks as the edge crosses the rail). When the gap's top reaches the top of the window that scene covers the window:
 * the sheet is hidden under it at once (END_S is 0: nothing is seen to change), the light's loop stops, and the
 * rail's inks are no longer set here. The room turns its own ground to the dark a little later, under that scene
 * (this sets the gap's data-swap). Scrolling back, the same the other way.
 *
 * One scene at a time: the street's light waits (it is drawn where the page is, and no loop runs) until Florence's
 * wall above has faded and its scene is idle, and once the sheet has faded out.
 */
const WAY_RUN = 0.62;
const END_S = 0;
const END_SWAP = 0.2;

export function streetGround(ctx: LightContext): LightHandle {
  const none: LightHandle = { relayout() {}, destroy() {} };
  const room = ctx.room;
  const way = room.querySelector<HTMLElement>('[data-hc-passage="street"]');
  const gap = (id: string) => room.querySelector<HTMLElement>(`[data-street-gap="${id}"]`);
  const gRome = gap('rome'), gFlorence = gap('florence'), gVienna = gap('vienna');
  const scroll = room.querySelector<HTMLElement>('.scroll');
  const lastSec = ctx.section('vienna');
  if (!way || !gRome || !gFlorence || !gVienna || !scroll || !lastSec) return none;
  const after = lastSec.nextElementSibling as HTMLElement | null;
  const foot = after && after.matches('[data-ground-gap]') ? after : null;
  const title = way.querySelector<HTMLElement>('[data-hc-title]');
  let suns: Record<string, StreetSun> = {};
  try { suns = JSON.parse(title?.dataset.suns ?? '{}'); } catch { suns = {}; }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  ctx.host.style.display = 'none'; // the room's fixed box is not used: the sheet is in the page

  const sheet = document.createElement('div');
  sheet.dataset.hcStreetSheet = '';
  sheet.setAttribute('aria-hidden', 'true');
  sheet.style.cssText = 'position:absolute;z-index:-1;pointer-events:none;';
  scroll.prepend(sheet);

  let geo = { top: 0, bottom: 1, footTop: 0, quay: 0, bank: 0, path: 0, lastPhoto: 0, vh: 1, key: '' };
  const read = (): boolean => {
    const sc = ctx.doc(scroll), w = ctx.doc(way);
    const bottom = foot ? Math.min(ctx.doc(foot).bottom, ctx.doc(foot).top + window.innerHeight) : ctx.doc(lastSec).bottom;
    const edge = (el: HTMLElement, k: number) => { const r = ctx.doc(el); return r.top + k * (r.bottom - r.top) - w.top; };
    const shots = ctx.photos('vienna');
    const width = document.documentElement.clientWidth;
    sheet.style.left = `${-sc.left}px`;
    sheet.style.width = `${width}px`;
    sheet.style.top = `${w.top - sc.top}px`;
    sheet.style.height = `${bottom - w.top}px`;
    const g = { top: w.top, bottom, footTop: foot ? ctx.doc(foot).top : 0, quay: edge(gRome, STREET_EDGES.rome), bank: edge(gFlorence, STREET_EDGES.florence), path: edge(gVienna, STREET_EDGES.vienna), lastPhoto: shots.length ? Math.max(...shots.map((r) => r.bottom)) : ctx.doc(lastSec).bottom, vh: window.innerHeight };
    const key = [g.bottom - g.top, g.quay, g.bank, g.path, g.vh, width].map(Math.round).join(',');
    const changed = key !== geo.key;
    geo = { ...g, key };
    // the room turns its ground to the dark early in the last gap, under the gravel (ground.ts reads this off the gap)
    if (foot) foot.dataset.swap = String(END_SWAP);
    return changed;
  };
  const wayU = () => (window.scrollY + geo.vh - geo.top) / geo.vh;
  const inView = () => window.scrollY + geo.vh > geo.top && window.scrollY < geo.bottom;

  // the end's fade, and the inks
  let endV = 0;
  let endRaf = 0;
  let endLast = 0;
  let dusk: 'dark' | 'light' = 'dark';
  const smoothV = (v: number) => v * v * (3 - 2 * v);
  const endTarget = () => (foot ? (window.scrollY >= geo.footTop ? 1 : 0) : window.scrollY > geo.lastPhoto ? 1 : 0);
  const setInks = () => {
    const want = !inView() || smoothV(endV) >= 0.5 ? '' : dusk;
    if ((room.dataset.hcStreet ?? '') !== want) {
      if (want) room.dataset.hcStreet = want;
      else delete room.dataset.hcStreet;
    }
  };
  const showEnd = () => {
    const o = 1 - smoothV(endV);
    sheet.style.opacity = o >= 1 ? '' : o.toFixed(3);
    sheet.style.visibility = o <= 0 ? 'hidden' : '';
    setInks();
  };
  const endStep = (now: number) => {
    endRaf = 0;
    const target = endTarget();
    const dt = endLast ? Math.min(0.1, (now - endLast) / 1000) : 0.016;
    endLast = now;
    endV = target > endV ? Math.min(1, endV + dt / END_S) : Math.max(0, endV - dt / END_S);
    showEnd();
    if (endV !== target) endRaf = requestAnimationFrame(endStep);
    else {
      endLast = 0;
      h.render();
    }
  };
  let first = true;
  const syncEnd = () => {
    const target = endTarget();
    if (first || reduced || END_S <= 0) {
      first = false;
      endV = target;
      showEnd();
    } else if (endV !== target && !endRaf) endRaf = requestAnimationFrame(endStep);
    else setInks();
  };

  read();
  const h = mountStreet(sheet, {
    edges: () => ({ quay: geo.quay, bank: geo.bank, path: geo.path }),
    photo: () => {
      const a = room.dataset.active ?? '';
      return suns[a] ? a : null;
    },
    suns,
    onInks: (inks) => {
      dusk = inks;
      setInks();
    },
    // (Florence's scene is idle once its wall has faded, 0.6 of a screen after the way in's top has come into the window)
    run: () => wayU() >= WAY_RUN && endV < 1,
  });
  (window as unknown as { __street: StreetHandle }).__street = h;

  const said = announce(title, { ramp: 380 }); // its opacity is _titles.ts's
  const sync = () => {
    syncEnd();
    const u = wayU();
    said.say(u >= STREET_TITLE[0] && u <= STREET_TITLE[1] ? 1 : 0);
  };
  const onScroll = () => sync();
  window.addEventListener('scroll', onScroll, { passive: true });
  sync();
  return {
    relayout() {
      const changed = read();
      sync();
      if (changed) h.relayout();
      else if (inView()) h.render();
    },
    onScreen: () => h.looping() || endRaf !== 0,
    destroy() {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(endRaf);
      delete room.dataset.hcStreet;
      h.destroy();
      sheet.remove();
    },
  };
}
