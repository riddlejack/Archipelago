// Coloured light: the passage into "Elsewhere", the ground behind its rows, and the room's ending. Fixed to the
// window behind the photographs and under the rail. In the room it is mounted by colourGround(), at the end of this
// file (one line in _light.ts); the lab page, /lab/holy-cities-colour, calls mountColour() itself.
//
//   import { mountColour } from './_colour';
//   const colour = mountColour(hostEl, {
//     passage: () => screens,        // how far the passage's track has come up from the window's foot, in screens
//                                    // (the track is COLOUR_SCREENS tall; the rows follow it)
//     ending: () => 0..1 and on,     // how far through the ending's track (COLOUR_ENDING screens) the page is; it may
//                                    // run past 1 as the colophon comes up (the last pool fades from 1.02 to 1.22)
//     photo: () => id | null,        // the photograph in view; null in the passage and in the band between the rows
//     clear: () => [rect, ...],      // WINDOW px: the photographs and any text on the ground. No candle is lit on
//                                    // or against one; a lit one dims as one comes near and is out before they meet
//     link: () => rect | null,       // WINDOW px: the link to the next room; the last pool lies under it
//     rail: () => px,                // the rail column's width (0 where there is none)
//     onInks: (inks) => {},          // 'dark' above the door, 'light' once the dark has crossed the rail: once, at INK_AT
//     run: () => boolean,            // optional: false while another scene is still the one moving (no loop runs;
//                                    // the picture is still drawn where the page is)
//     reducedMotion, feedGovernor    // optional
//   });
//   colour.relayout(); colour.info(); colour.destroy();
//
// What is drawn, from what, and what is estimated: _colour-data.ts (the sources' addresses are there). In short: the
// floor of the Sagrada Família's side nave on the Passion side, looking toward the Glory façade as IMG_1223 does.
// The sun stands where it stood at the minute of the photograph in view (10 March 2025, 12:02 or 12:37; _sun.ts), its
// light carried through the Passion side's glass to the floor and the columns' feet, in the colours of the two
// frames; the sky's light comes through both sides' glass, warm from the Passion side and cool from the Nativity
// side; the columns throw their shadows in each. At those minutes the sun reached the Passion side's glass only.
//
// The passage, by s (screens):
//   to INK_AT  the day outside: the page's own ground (in the room the street's gravel; on the lab page a pale
//              stand-in). The scene's box is cut at the door's edge, so the day is never drawn here.
//   at INK_AT  the door's edge crosses the rail's column on its own clock (DOOR_MS; never left half way, so the
//              rail is on the day with dark inks or on the dark with light ones), the inks turning as it passes
//   to 1.0     the edge crosses the window with the page; behind it the floor, already holding the sky's dim colour
//   0.55-1.6   the sun comes through: opening by opening, soft at first and sharpening
//   0.9-1.5    the title (COLOUR_TITLE)
//   1.5-3.0    the floor alone; from 1.55 to 2.6 the sun goes on from 12:02 to 12:37 and the light crosses the floor
// Behind the rows: the same floor. With a photograph of the Sagrada Família in view its sun is that frame's; with
// one of the other three, most openings go out and a few pools are left. In the band between the rows, all of it.
// The ending, by e: from 0.14 to 0.86 the sun goes on from 12:37 to its setting at 18:52 (the pools swing round,
// lengthen, redden and go out opening by opening as the sky's light fails); the last pool comes up where the link
// will stand from LAST_UP[0] to LAST_UP[1], while the red bars are still lying across the floor, so the window always
// holds light; the link shows in it from COLOUR_LINK_AT (it warms under the pointer); as the colophon comes up the
// pool dims to LAST_HOLD of itself and stays, the room's last light with the visitor's candles.
//
// The clock: the sun swings four minutes either side of the frame's minute every ninety seconds, so the pools slide;
// the veil of cloud ([ERA5], modelled: overcast) thins and thickens the direct light; dust drifts. The pointer leans
// the sun a little its way and stirs the dust; where it rests the stone brightens. A click on a dark part of the
// floor stands a candle there (up to MAX_CANDLES; the flame is the room's candle scene's, redrawn here because that
// scene keeps its flame inside its own shader; the colours are imported from _candles-data.ts).
//
// How it is drawn. One hidden WebGL2 canvas draws a region of the window at a time and hands it to plain 2D canvases
// in the page (as _wall.ts does): while the page is scrolling, the whole window at about one canvas pixel to a CSS
// pixel (the quick pass, every frame); once the page has rested for SETTLE_MS, strips at the screen's own pixels, each
// at most 2.5 megapixels (four at 2000×1200 on a 2x screen), laid over the quick canvas and all redrawn together
// SHARP_FPS times a second, so the tracery's edges, the leads, the columns' arrises and the motes are sharp at 2x
// while the light goes on moving. Where the light is soft it is the sun's own penumbra (uSoft, metres of blur per
// metre from the glass).
//
// Budget: no canvas over 2.5 MP; at 2000×1200 on a 2x screen, 12 MP on screen at rest (the quick canvas under four
// strips). Idle while the day covers the window, and once the ending is dark with no candle lit. The governor: tier
// 1 and 2 the quick pass only, at a lower scale; 3 at half rate; 4 stills, as reduced motion: clock stopped, pointer
// unanswered, the page's place still deciding the picture (drawn sharp at once).
//
// Debug: ?t=<s> pins the clock; ?photo=<id> pins the photograph in view; ?tier=0..4; ?cam=x,eye,yaw,pitch,z0;
// ?sfps=<n> the strips' rate.
import { governor } from '../../../components/room/governor';
import { sunDay, sunPosition } from './_sun';
import { CAMERA, DAY, FRAME_UTC, GLORY_BEARING, SAGRADA } from './_colour-data';
import { COLOUR_FS, COLOUR_VS, MAX_CANDLES } from './_colour-glsl';
import cloudRecord from './_colour-cloud.json';
import type { LightContext, LightHandle, LightRect } from './_light';
import { announce, lite } from './_titles';

/** The passage's track, in screens; the title's stretch within it; where the inks turn. */
export const COLOUR_SCREENS = 3;
export const COLOUR_TITLE: [number, number] = [0.9, 1.5];
export const INK_AT = 0.335;
/** The floor under the title's column is dark until this many screens of the passage (the sun goes on from SUN_ON). */
const COLOUR_TITLE_CLEAR = 2.2;
/** How long the door's edge takes to cross the rail's column, and how far into that the inks turn (ms). */
const DOOR_MS = 240;
const DOOR_INK_MS = 110;
/** Where in the passage the sun goes on from the first frame's minute to the second's. */
const SUN_ON: [number, number] = [1.55, 2.6];
/** The ending's track, in screens, and where in it the link shows. */
export const COLOUR_ENDING = 1.75;
export const COLOUR_LINK_AT = 0.74;
/** Where in the ending the last pool comes up (under where the link will stand). */
const LAST_UP: [number, number] = [0.42, 0.6];
export const COLOUR_LAST_AT = LAST_UP[0];
const LAST_HOLD = 0.6;
/** The next room after Holy Cities: `STAGE_ORDER` in photography/_home/_home.ts puts 'meteora' next, which is a part
 *  of the High places room (`STAGE_CONFIG.meteora.room` is 'mountains'; its title and address are high-places/_room.ts's
 *  TITLE and HREF). No room names its next room yet (high-places/_Colophon.astro says so), so these two are constants. */
export const NEXT_ROOM_TITLE = 'High places';
export const NEXT_ROOM_HREF = '/photography/high-places/';
/** The two frames of the Sagrada Família, and what share of the openings stay lit behind the other three. */
export const COLOUR_FRAMES = { 'barcelona-20250310-001': FRAME_UTC.light, 'barcelona-20250310-002': FRAME_UTC.nave } as const;
const THIN = 0.3;
/** The photographs that share a row with the 12:02 frame (ROWS, _room.ts): behind them the sun stays at that minute. */
const ROW_OF_LIGHT = new Set(['brussels-20250124-001', 'georgia-20250330-001']);
export const CANDLE_CLICK = true;
const MAX_PX = 2.5e6;
/** The sharp pass: how long the page must have rested, and how often the strips are redrawn. */
const SETTLE_MS = 180;
const SHARP_FPS = 30;

export interface ColourRect { left: number; top: number; right: number; bottom: number }
export interface ColourOptions {
  passage: () => number;
  ending: () => number;
  photo: () => string | null;
  clear: () => ColourRect[];
  link?: () => ColourRect | null;
  rail?: () => number;
  onInks?: (inks: 'dark' | 'light') => void;
  run?: () => boolean;
  reducedMotion?: boolean;
  feedGovernor?: boolean;
}
export interface ColourHandle {
  relayout(): void;
  render(): void;
  onScreen(): boolean;
  /** whether its animation loop is running */
  looping(): boolean;
  info(): Record<string, unknown>;
  destroy(): void;
}

const RAD = Math.PI / 180;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
type V3 = [number, number, number];

/** The cloud for a UTC hour of the day ([ERA5], modelled): cover 0 to 1, and the share of the light that is direct. */
function cloudAt(utcHours: number): { cover: number; direct: number } {
  const hours = cloudRecord.hours.map((h) => ({ at: Number(h.utc.slice(0, 2)), cover: h.cloud / 100, direct: h.shortwave > 0 ? h.direct / h.shortwave : 0 }));
  // radiation is the mean of the hour ending at `at`: centre it half an hour earlier
  const x = utcHours + 0.5;
  let a = hours[0], b = hours[hours.length - 1];
  for (let i = 0; i < hours.length - 1; i++) if (x >= hours[i].at && x <= hours[i + 1].at) { a = hours[i]; b = hours[i + 1]; }
  if (x <= hours[0].at) b = a;
  if (x >= hours[hours.length - 1].at) a = b;
  const t = a === b ? 0 : (x - a.at) / (b.at - a.at);
  return { cover: lerp(a.cover, b.cover, t), direct: lerp(a.direct, b.direct, t) };
}

export function mountColour(host: HTMLElement, o: ColourOptions): ColourHandle {
  const q = new URLSearchParams(location.search);
  const pinT = q.has('t') ? Number(q.get('t')) : null;
  const pinPhoto = q.get('photo');
  const sharpFps = q.has('sfps') ? Number(q.get('sfps')) : SHARP_FPS;
  const camQ = (q.get('cam') ?? '').split(',').map(Number);
  const cam = {
    x: Number.isFinite(camQ[0]) && q.has('cam') ? camQ[0] : CAMERA.x,
    eye: Number.isFinite(camQ[1]) ? camQ[1] : CAMERA.eye,
    yaw: Number.isFinite(camQ[2]) ? camQ[2] : CAMERA.yaw,
    pitch: Number.isFinite(camQ[3]) ? camQ[3] : CAMERA.pitch,
    z0: Number.isFinite(camQ[4]) ? camQ[4] : CAMERA.z0,
  };
  const rmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => o.reducedMotion ?? (rmQuery.matches || lite()); // a phone: the still
  const gov = governor();

  // the hidden canvas that draws, the quick whole-window copy, the sharp strips over it
  const glc = document.createElement('canvas');
  const gl = glc.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  const layer = <T extends HTMLElement>(el: T): T => {
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;';
    return el;
  };
  const quick = layer(document.createElement('canvas'));
  const q2d = quick.getContext('2d', { alpha: false })!;
  const sharpBox = layer(document.createElement('div'));
  sharpBox.style.visibility = 'hidden';
  host.append(quick, sharpBox);
  let strips: { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D; y0: number; h: number }[] = [];
  let prog: WebGLProgram | null = null;
  const U: Record<string, WebGLUniformLocation | null> = {};
  if (gl) {
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error('colour: shader', gl.getShaderInfoLog(s));
      return s;
    };
    prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, COLOUR_VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, COLOUR_FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) console.error('colour: link', gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['uPx', 'uWin', 'uOrg', 'uRegH', 'uTime', 'uCam', 'uR', 'uU', 'uF', 'uFocal', 'uZ0', 'uSun', 'uSunCol', 'uSoft', 'uSky', 'uAmt', 'uGain', 'uDoor', 'uPtr', 'uStir', 'uLast', 'uLastH', 'uCandS', 'uCandW', 'uCandN', 'uQuality'])
      U[n] = gl.getUniformLocation(prog, n);
  }

  // --- the camera ---------------------------------------------------------------------------------------------------
  let W = 1, H = 1, pxQ = 1, pxS = 1, bandH = 1, dual = false, focal = 1;
  const yaw = cam.yaw * RAD, pitch = cam.pitch * RAD;
  const fwd: V3 = [Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  const right: V3 = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const up: V3 = [fwd[1] * right[2] - fwd[2] * right[1], fwd[2] * right[0] - fwd[0] * right[2], fwd[0] * right[1] - fwd[1] * right[0]];
  const eye: V3 = [cam.x, cam.eye, CAMERA.z];
  /** Where a window point's ray meets the floor (x, z, distance), or null above the horizon. */
  const floorAt = (cx: number, cy: number): { x: number; z: number; t: number } | null => {
    const a = cx - W / 2, b = cy - H / 2;
    const d: V3 = [right[0] * a - up[0] * b + fwd[0] * focal, right[1] * a - up[1] * b + fwd[1] * focal, right[2] * a - up[2] * b + fwd[2] * focal];
    const l = Math.hypot(d[0], d[1], d[2]);
    if (d[1] / l > -1e-3) return null;
    const t = -eye[1] / (d[1] / l);
    return { x: eye[0] + (d[0] / l) * t, z: eye[2] + (d[2] / l) * t, t };
  };
  const project = (x: number, y: number, z: number) => {
    const v: V3 = [x - eye[0], y - eye[1], z - eye[2]];
    const zz = v[0] * fwd[0] + v[1] * fwd[1] + v[2] * fwd[2];
    return { x: W / 2 + (focal * (v[0] * right[0] + v[1] * right[1] + v[2] * right[2])) / zz, y: H / 2 - (focal * (v[0] * up[0] + v[1] * up[1] + v[2] * up[2])) / zz, depth: zz, dist: Math.hypot(v[0], v[1], v[2]) };
  };

  // --- state --------------------------------------------------------------------------------------------------------
  const sunset = sunDay(SAGRADA.lat, SAGRADA.lon, DAY).sunset ?? Date.parse(`${DAY}T17:52:00Z`);
  const msLight = Date.parse(FRAME_UTC.light), msNave = Date.parse(FRAME_UTC.nave);
  let sunMs = msLight; // eased toward the photograph in view
  let amt = 1; // eased share of openings lit behind the rows
  let inks: 'dark' | 'light' | null = null;
  let inn: boolean | null = null; // the door's edge has crossed the rail
  let doorTimer = 0, inkTimer = 0, clipNow = '', hidden: boolean | null = null;
  let movedAt = -1e9, sharpAt = 0, sharpShown = false, settleTimer = 0;
  const ptr = { x: -1e4, y: -1e4, sx: 0.5, sy: 0.5, lx: 0.5, ly: 0.5, over: false, speed: 0, rest: 0, on: false, turn: 0, moved: 0 };
  interface Candle { x: number; z: number; seed: number; born: number }
  const candles: Candle[] = [];
  let clock = 0, lastNow = 0, raf = 0, running = false, skip = false, destroyed = false;
  const still = () => reduced() || gov.tier >= 4 || pinT !== null;

  function resize(): void {
    W = host.clientWidth || innerWidth;
    H = host.clientHeight || innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const k = [1, 0.8, 0.62, 0.62, 0.62][gov.tier] ?? 0.62;
    pxQ = Math.min(dpr, Math.sqrt(MAX_PX / (W * H))) * k;
    quick.width = Math.max(2, Math.round(W * pxQ));
    quick.height = Math.max(2, Math.round(H * pxQ));
    // the sharp pass: the screen's own pixels, in strips of at most MAX_PX each
    dual = !!gl && (gov.tier === 0 || gov.tier === 4) && dpr > pxQ * 1.2;
    for (const st of strips) st.c.remove();
    strips = [];
    sharpBox.style.visibility = 'hidden';
    sharpShown = false;
    let stripH = 0;
    if (dual) {
      pxS = dpr;
      const sw = Math.round(W * pxS), total = Math.round(H * pxS);
      const n = Math.ceil((sw * total) / MAX_PX);
      stripH = Math.ceil(total / n);
      for (let y0 = 0; y0 < total; y0 += stripH) {
        const h = Math.min(stripH, total - y0);
        const c = document.createElement('canvas');
        c.width = sw; c.height = h;
        c.style.cssText = `position:absolute;left:0;top:${y0 / pxS}px;width:${W}px;height:${h / pxS}px;display:block;`;
        sharpBox.appendChild(c);
        strips.push({ c, ctx: c.getContext('2d', { alpha: false })!, y0, h });
      }
    }
    // the quick pass is drawn in bands no taller than a strip, so the hidden canvas stays one strip's size
    bandH = dual ? Math.ceil(quick.height / Math.ceil(quick.height / stripH)) : quick.height;
    glc.width = Math.max(quick.width, dual ? strips[0].c.width : 0);
    glc.height = Math.max(bandH, stripH);
    // 84° across a wide window; a tall one keeps the floor's depth instead
    focal = Math.max((0.5 * W) / Math.tan(42 * RAD), (0.5 * H) / Math.tan(34 * RAD));
  }

  /** The page's place: everything the scroll decides. */
  function place() {
    const s = o.passage();
    const e = clamp(o.ending(), 0, 1.5);
    const rail = o.rail?.() ?? 0;
    return { s, e, rail };
  }

  /** Whether the scene shows at all, and whether anything in it still moves (past the ending only a candle does). */
  const shows = () => place().s >= INK_AT;
  function wants(): boolean {
    const { s, e } = place();
    if (s < INK_AT) return false;
    if (e >= 1.24 && candles.length === 0) return false;
    return true;
  }

  /** One region of the window, drawn and handed to a 2D canvas: `y0` and `h` in that canvas's own pixels. */
  function region(ctx: CanvasRenderingContext2D, px: number, y0: number, w: number, h: number, dy: number): void {
    if (!gl) return;
    gl.viewport(0, 0, w, h);
    gl.uniform1f(U.uPx, px);
    gl.uniform2f(U.uOrg, 0, y0 / px);
    gl.uniform1f(U.uRegH, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ctx.drawImage(glc, 0, glc.height - h, w, h, 0, dy, w, h);
  }
  function paintQuick(): void {
    for (let y0 = 0; y0 < quick.height; y0 += bandH) region(q2d, quick.width / W, y0, quick.width, Math.min(bandH, quick.height - y0), y0);
  }
  function paintSharp(): void {
    for (const st of strips) region(st.ctx, pxS, st.y0, st.c.width, st.h, 0);
    if (!sharpShown) { sharpBox.style.visibility = 'visible'; sharpShown = true; }
  }
  const hideSharp = () => { if (sharpShown) { sharpBox.style.visibility = 'hidden'; sharpShown = false; } };
  const setInks = (want: 'dark' | 'light') => { if (want !== inks) { inks = want; o.onInks?.(want); } };

  /** Everything but the region: the page's place, the clocks' state, and the uniforms that follow from them. */
  function draw(dt: number): void {
    if (!gl || !prog) return;
    const { s, e, rail } = place();
    const t = pinT ?? (reduced() ? 0 : clock);
    const calm = still();

    // the door. Its edge crosses the rail's column at INK_AT on its own clock, the inks turning as it passes; from
    // there it crosses the window with the page. The box is cut at the edge: beyond it is the page's own day.
    const slant = 0.05;
    const reach = rail + 70 + H * 0.5 * slant;
    const nowIn = s >= INK_AT;
    const edge = !nowIn ? -H * slant - 80 : lerp(reach, W + H * slant + 260, smooth(INK_AT, 1.0, s) ** 0.85);
    const doorOn = s < 1.0;
    if (nowIn !== inn) {
      window.clearTimeout(doorTimer);
      window.clearTimeout(inkTimer);
      const want = nowIn ? 'light' : 'dark';
      if (inn !== null && !calm) {
        host.style.transition = `clip-path ${DOOR_MS}ms ease-out`;
        doorTimer = window.setTimeout(() => { host.style.transition = ''; }, DOOR_MS + 60);
        inkTimer = window.setTimeout(() => setInks(want), DOOR_INK_MS);
      } else {
        host.style.transition = '';
        setInks(want);
      }
      inn = nowIn;
    }
    const xt = Math.round(edge - H * 0.5 * slant), xb = Math.round(edge + H * 0.5 * slant);
    const clip = `polygon(0px 0px, ${xt}px 0px, ${xb}px ${H}px, 0px ${H}px)`;
    if (clip !== clipNow) { clipNow = clip; host.style.clipPath = clip; }
    const off = s < INK_AT - 0.5;
    if (off !== hidden) { hidden = off; host.style.visibility = off ? 'hidden' : ''; }

    // the photograph in view: whose sun, and how many openings
    const id = pinPhoto ?? o.photo();
    const frame = id && id in COLOUR_FRAMES ? (id === 'barcelona-20250310-002' ? 'nave' : 'light') : null;
    // whose sun: the frame's own; in the passage it goes on with the page, from 12:02 under the title to 12:37 at
    // its foot (the first row's); in the band between the rows, 12:37; behind another place's photograph, the sun of
    // the Sagrada Família frame it shares a row with. Decided by the page's place alone, so it is the same picture
    // arriving from above or below.
    const along = smooth(SUN_ON[0], SUN_ON[1], s);
    const sunTarget = frame ? (frame === 'nave' ? msNave : msLight) : s < COLOUR_SCREENS ? lerp(msLight, msNave, along) : id && ROW_OF_LIGHT.has(id) ? msLight : msNave;
    const amtTarget = id && !frame && e < 0.1 ? THIN : 1; // (all of it again as the ending begins)
    const ease = calm ? 1 : 1 - Math.exp(-dt / 1.1);
    sunMs += (sunTarget - sunMs) * ease;
    amt += (amtTarget - amt) * ease;

    // the ending: the sun goes on to its setting
    const eSun = smooth(0.14, 0.86, e);
    let ms = lerp(sunMs, sunset + 4 * 60000, eSun * eSun * (3 - 2 * eSun) * 0.4 + eSun * 0.6);
    // its own clock: ten minutes either side of the minute, every ninety seconds
    const swing = calm && pinT === null ? 0 : Math.sin((t / 90) * 2 * Math.PI);
    ms += swing * 4 * 60000 * (1 - eSun);
    const sun = sunPosition(SAGRADA.lat, SAGRADA.lon, ms);
    // the pointer leans it
    const lean = calm ? 0 : 1;
    const az = sun.azimuth + (ptr.lx - 0.5) * -2.4 * lean;
    const alt = Math.max(sun.apparent + (ptr.ly - 0.5) * 1.6 * lean, 0.2);
    const phi = (az - GLORY_BEARING) * RAD;
    const S: V3 = [Math.cos(alt * RAD) * Math.sin(phi), Math.sin(alt * RAD), Math.cos(alt * RAD) * Math.cos(phi)];

    // the cloud's veil ([ERA5]): overcast at his minutes, clearing through the afternoon
    const utcH = (ms - Date.parse(`${DAY}T00:00:00Z`)) / 3600000;
    const cloud = cloudAt(utcH);
    const breath = calm && pinT === null ? 0.62 : 0.5 + 0.3 * Math.sin(t * 0.52) + 0.2 * Math.sin(t * 0.83 + 1.7);
    const veil = lerp(1, lerp(0.5, 1, breath), cloud.cover); // the direct light under passing cloud
    // the air's toll on a low sun: dimmer and redder
    const am = 1 / Math.max(Math.sin(alt * RAD), 0.02);
    const ext: V3 = [Math.exp(-0.05 * (am - 1.4)), Math.exp(-0.11 * (am - 1.4)), Math.exp(-0.26 * (am - 1.4))];
    const low = smooth(0.2, 6, alt);
    // arrival: the sky's colour first, then the sun, opening by opening, sharpening
    const arrive = smooth(0.55, 1.6, s);
    const skyIn = smooth(0.33, 0.9, s);
    const out = 1 - smooth(0.58, 0.92, e); // the openings go out one by one
    const direct = 8.2 * veil * arrive * low * (0.55 + 0.45 * out);
    const soft = 0.003 + 0.03 * (1 - arrive) + 0.0022 * cloud.cover * (1 - breath) + 0.004 * eSun;
    const sky = 0.9 * skyIn * (0.55 + 0.45 * cloud.cover) * (1 - smooth(0.45, 0.92, e)) * lerp(0.92, 1.06, breath);
    const amount = Math.min(arrive * 1.05, amt) * out;
    const gain = 1 - smooth(0.9, 0.97, e);

    // the pointer on the floor
    let pf: { x: number; z: number; t: number } | null = null;
    if (ptr.on && !calm) pf = floorAt(ptr.x, ptr.y);
    ptr.speed *= Math.exp(-dt / 0.5);
    // the lean follows the pointer slowly
    const follow = calm ? 1 : 1 - Math.exp(-dt / 0.7);
    ptr.lx += ((ptr.on ? ptr.sx : 0.5) - ptr.lx) * follow;
    ptr.ly += ((ptr.on ? ptr.sy : 0.5) - ptr.ly) * follow;
    if (!calm) {
      ptr.rest = ptr.on && performance.now() - ptr.moved > 260 ? Math.min(1, ptr.rest + dt / 0.9) : Math.max(0, ptr.rest - dt / 0.35);
      ptr.turn += ptr.speed * dt * 2.2;
    }

    // the last pool, under the link
    const link = o.link?.() ?? null;
    const lastK = smooth(LAST_UP[0], LAST_UP[1], e) * lerp(1, LAST_HOLD, smooth(1.02, 1.22, e)) * (ptr.over ? 1.3 : 1);

    gl.uniform2f(U.uWin, W, H);
    gl.uniform1f(U.uTime, t);
    gl.uniform3f(U.uCam, eye[0], eye[1], eye[2]);
    gl.uniform3f(U.uR, right[0], right[1], right[2]);
    gl.uniform3f(U.uU, up[0], up[1], up[2]);
    gl.uniform3f(U.uF, fwd[0], fwd[1], fwd[2]);
    gl.uniform1f(U.uFocal, focal);
    gl.uniform1f(U.uZ0, cam.z0);
    gl.uniform3f(U.uSun, S[0], S[1], S[2]);
    gl.uniform3f(U.uSunCol, direct * ext[0], direct * ext[1], direct * ext[2]);
    gl.uniform1f(U.uSoft, soft);
    gl.uniform1f(U.uSky, sky);
    gl.uniform1f(U.uAmt, amount);
    gl.uniform1f(U.uGain, gain);
    gl.uniform3f(U.uDoor, edge, slant, doorOn ? 1 : 0);
    gl.uniform4f(U.uPtr, pf?.x ?? 0, pf?.z ?? 0, ptr.rest, pf && pf.t < 30 ? 1 : 0);
    gl.uniform4f(U.uStir, ptr.x, ptr.y, calm ? 0 : Math.min(1.6, ptr.speed / 500), ptr.turn);
    gl.uniform4f(U.uLast, link ? (link.left + link.right) / 2 : 0, link ? (link.top + link.bottom) / 2 : 0, link ? Math.max(Math.min(410, W * 0.42), (link.right - link.left) * 1.9) : 1, link ? lastK : 0);
    gl.uniform1f(U.uLastH, link ? (link.bottom - link.top) / 2 + 6 : 1);
    // the candles
    const cs = new Float32Array(MAX_CANDLES * 4), cw = new Float32Array(MAX_CANDLES * 4);
    const clear = candles.length ? o.clear() : [];
    const now = performance.now();
    candles.forEach((c, i) => {
      const p = project(c.x, 0, c.z);
      const scale = focal / p.depth;
      const top = p.y - 0.62 * scale, half = 0.11 * scale + 14;
      // it dims as a photograph or a line of text comes near it, and is out before they meet
      let room = 1;
      for (const r of clear) {
        const dx = Math.max(r.left - (p.x + half), p.x - half - r.right, 0), dy = Math.max(r.top - (p.y + 4), top - r.bottom, 0);
        room = Math.min(room, clamp((Math.hypot(dx, dy) - 8) / 40));
      }
      const k = calm ? 1 : clamp((now - c.born) / 1100);
      cs.set([p.x, p.y, scale, k * room * room], i * 4);
      cw.set([c.x, c.z, c.seed, p.dist], i * 4);
    });
    gl.uniform4fv(U.uCandS, cs);
    gl.uniform4fv(U.uCandW, cw);
    gl.uniform1i(U.uCandN, candles.length);
    gl.uniform1f(U.uQuality, gov.tier >= 3 ? 0 : 1);
    state = { s, e, az: sun.azimuth, alt: sun.apparent, direct, sky, amount, soft, cover: cloud.cover, edge, photo: id };
  }
  let state: Record<string, unknown> = {};

  const runs = () => (o.run ? o.run() : true);
  function frame(now: number): void {
    raf = 0;
    if (destroyed) return;
    const dtMs = lastNow ? now - lastNow : 16.7;
    lastNow = now;
    window.clearTimeout(settleTimer);
    const on = shows();
    const live = on && wants() && runs() && !still() && !document.hidden;
    if (live) {
      if (o.feedGovernor) gov.frame(dtMs, now);
      skip = gov.tier === 3 ? !skip : false;
      const dt = Math.min(dtMs, 100) / 1000;
      clock += dt;
      running = true;
      raf = requestAnimationFrame(frame);
      if (dual && gov.tier === 0 && now - movedAt > SETTLE_MS) {
        // at rest: the strips, all together, SHARP_FPS times a second
        if (now - sharpAt >= 1000 / sharpFps - 4) {
          draw(sharpAt ? Math.min(0.1, (now - sharpAt) / 1000) : dt);
          sharpAt = now;
          paintSharp();
        }
      } else if (!skip) {
        sharpAt = 0;
        draw(gov.tier === 3 ? dt * 2 : dt);
        hideSharp();
        paintQuick();
      }
    } else {
      running = false;
      lastNow = 0;
      sharpAt = 0;
      draw(1);
      if (!on) return; // the box is cut away or the ending is dark: nothing shows
      // still, or held (another scene is the one moving): the picture where the page is, sharp once the page rests
      const sharpNow = () => { if (!running && !destroyed && shows()) { draw(0); paintSharp(); } };
      if (dual && sharpShown && now - movedAt > SETTLE_MS) sharpNow();
      else {
        hideSharp();
        paintQuick();
        if (dual) settleTimer = window.setTimeout(sharpNow, SETTLE_MS);
      }
    }
  }
  const kick = () => { if (!raf && !destroyed) raf = requestAnimationFrame(frame); };

  // --- the pointer and the click --------------------------------------------------------------------------------------
  const onMove = (ev: PointerEvent) => {
    if (ev.pointerType === 'touch') return;
    const b = host.getBoundingClientRect();
    const x = ev.clientX - b.left, y = ev.clientY - b.top;
    if (ptr.on) ptr.speed = Math.min(2400, ptr.speed + Math.hypot(x - ptr.x, y - ptr.y) * 6);
    ptr.x = x; ptr.y = y; ptr.on = true; ptr.moved = performance.now();
    ptr.sx = clamp(x / W); ptr.sy = clamp(y / H);
    ptr.over = !!(ev.target as Element | null)?.closest?.('[data-colour-next]');
  };
  const onLeave = () => { ptr.on = false; };
  const onClick = (ev: MouseEvent) => {
    if (!CANDLE_CLICK || still() || !gl) return;
    const target = ev.target as Element | null;
    if (target?.closest?.('a, button, input, summary, details, figure, img, dialog, footer, aside, [data-announce], [data-no-candle]')) return;
    const { s, e } = place();
    if (s < 1.0) return;
    const b = host.getBoundingClientRect();
    const x = ev.clientX - b.left, y = ev.clientY - b.top;
    if (o.clear().some((r) => x > r.left - 16 && x < r.right + 16 && y > r.top - 16 && y < r.bottom + 16)) return;
    const p = floorAt(x, y);
    if (!p || p.t > 24) return;
    // not inside a column's foot
    for (const xc of [-15, -7.5, 7.5, 15]) {
      const k = Math.round((p.z - cam.z0) / 7.5);
      if (Math.hypot(p.x - xc, p.z - (cam.z0 + k * 7.5)) < 1.05) return;
    }
    // only on a dark part of the floor: draw that one pixel and read it
    draw(0);
    const pxl = new Uint8Array(4);
    gl.viewport(0, 0, 1, 1);
    gl.uniform1f(U.uPx, 1);
    gl.uniform2f(U.uOrg, Math.floor(x), Math.floor(y));
    gl.uniform1f(U.uRegH, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pxl);
    const lum = (0.2126 * pxl[0] + 0.7152 * pxl[1] + 0.0722 * pxl[2]) / 255;
    if (lum > 0.3 && e < 0.5) return;
    if (candles.length >= MAX_CANDLES) candles.shift();
    candles.push({ x: p.x, z: p.z, seed: Math.random(), born: performance.now() });
    kick();
  };
  window.addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);
  window.addEventListener('click', onClick);
  const onScroll = () => { movedAt = performance.now(); kick(); };
  window.addEventListener('scroll', onScroll, { passive: true });
  const onResize = () => { resize(); kick(); };
  window.addEventListener('resize', onResize);
  gov.onChange(() => { resize(); kick(); });
  rmQuery.addEventListener?.('change', kick);
  document.addEventListener('visibilitychange', kick);

  resize();
  kick();

  return {
    relayout: () => { resize(); kick(); },
    render: () => kick(),
    onScreen: () => wants(),
    looping: () => running,
    info: () => {
      const mp = [(quick.width * quick.height) / 1e6, ...strips.map((st) => (st.c.width * st.c.height) / 1e6)];
      return { canvases: mp.length, megapixels: mp, onScreenMP: mp.reduce((a, b) => a + b, 0), hiddenMP: (glc.width * glc.height) / 1e6, pxPerCss: sharpShown ? pxS : pxQ, sharp: sharpShown, tier: gov.tier, running, candles: candles.length, inks, ...state };
    },
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('click', onClick);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.clearTimeout(doorTimer);
      window.clearTimeout(inkTimer);
      window.clearTimeout(settleTimer);
      host.style.clipPath = '';
      host.style.transition = '';
      host.style.visibility = '';
      quick.remove();
      sharpBox.remove();
    },
  };
}

// ---- in the room ------------------------------------------------------------------------------------------------------

/**
 * COLOURED LIGHT IN THE ROOM (_light.ts). The page gives it: the gap before #elsewhere as the passage's track
 * (COLOUR_SCREENS screens, _room.ts GAP_VH, with the title in it); a band of the floor alone between Elsewhere's two
 * rows ([data-hc-band="floor"]); and, after the last row, the ending's track ([data-hc-ending], COLOUR_ENDING
 * screens) with the link to the next room in it ([data-colour-next]).
 *
 * The scene's box is fixed to the window and laid in the page's own column, over the street's sheet and under the
 * photographs and the rail (the room's fixed box lies under that sheet, so it is not used). The way in: the street's
 * gravel goes on scrolling under its cloud for the passage's first screen (_street.ts ends its sheet there), and the
 * box, cut at the door's edge, closes over it from the rail's side; when the gap's top reaches the window's top the
 * floor covers the window, the street's sheet is hidden under it and its loop stops, and this scene's clock starts
 * (`run`): one scene moving at a time. The rail's inks are this scene's from the moment the edge has crossed the rail
 * (data-hc-colour on the room: light) to the end of the page.
 */
export function colourGround(ctx: LightContext): LightHandle {
  const none: LightHandle = { relayout() {}, destroy() {} };
  const room = ctx.room;
  const sec = ctx.section('elsewhere');
  const gap = sec?.previousElementSibling as HTMLElement | null;
  const scroll = room.querySelector<HTMLElement>('.scroll');
  const ending = room.querySelector<HTMLElement>('[data-hc-ending]');
  const next = ending?.querySelector<HTMLElement>('[data-colour-next]') ?? null;
  if (!sec || !gap || !gap.matches('[data-ground-gap]') || !scroll || !ending || !next) return none;
  const title = gap.querySelector<HTMLElement>('[data-hc-title]');
  const band = sec.querySelector<HTMLElement>('[data-hc-band="floor"]');
  const rail = room.querySelector<HTMLElement>('.rail');
  const rowEls = [...sec.querySelectorAll<HTMLElement>('.row')];
  const frames = [...sec.querySelectorAll<HTMLElement>('figure[data-photo] .photo__frame')];
  const texts = [...sec.querySelectorAll<HTMLElement>('.visit__label'), ...room.querySelectorAll<HTMLElement>('#colophon :is(h2, dt, dd, p)')];
  ctx.host.style.display = 'none';

  const box = document.createElement('div');
  box.dataset.hcColour = '';
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:fixed;inset:0;z-index:-1;pointer-events:none;overflow:hidden;visibility:hidden;';
  const sheet = scroll.querySelector<HTMLElement>('[data-hc-street-sheet]');
  if (sheet) sheet.after(box);
  else scroll.prepend(box);
  // the jamb's shadow on the gravel, just outside the door's edge (never under the rail's text: the edge has passed it)
  const shade = document.createElement('div');
  shade.setAttribute('aria-hidden', 'true');
  const stops = [[0, 0.46], [0.18, 0.3], [0.45, 0.14], [0.75, 0.04], [1, 0]].map(([at, k]) => `rgba(10,10,14,${k}) ${at * 100}%`);
  shade.style.cssText = `position:fixed;top:-2vh;height:104vh;left:0;width:150px;z-index:-1;pointer-events:none;display:none;transform-origin:50% 50%;background:linear-gradient(to right, ${stops.join(', ')});`;
  box.after(shade);
  let shadeAt = '';
  const setShade = () => {
    const s = way();
    const edge = Number(h.info().edge);
    const on = s > INK_AT + 0.02 && s < 1 && Number.isFinite(edge);
    const v = on ? `${Math.round(edge)}` : '';
    if (v === shadeAt) return;
    shadeAt = v;
    shade.style.display = on ? 'block' : 'none';
    if (on) shade.style.transform = `translateX(${Math.round(edge)}px) skewX(${(Math.atan(0.05) * 180 / Math.PI).toFixed(3)}deg)`;
  };

  // the page's boxes, document px: read when they move and never in a frame
  interface Row { top: number; bottom: number; cells: string[] }
  let geo = { gapTop: 0, endTop: 0, endH: 1, rows: [] as Row[], band: null as LightRect | null, clear: [] as LightRect[], rail: 0, vh: 1 };
  const read = () => {
    const e = ctx.doc(ending);
    geo = {
      gapTop: ctx.doc(gap).top,
      endTop: e.top,
      endH: Math.max(1, e.bottom - e.top),
      rows: rowEls.map((r) => ({ top: ctx.doc(r).top, bottom: ctx.doc(r).bottom, cells: [...r.querySelectorAll<HTMLElement>('figure[data-photo]')].map((f) => f.dataset.photo ?? '') })),
      band: band ? ctx.doc(band) : null,
      clear: [...frames, ...texts].map((el) => ctx.doc(el)).filter((r) => r.right > r.left),
      rail: ctx.railText().length && rail ? rail.getBoundingClientRect().width : 0,
      vh: window.innerHeight,
    };
  };
  const way = () => (window.scrollY + geo.vh - geo.gapTop) / geo.vh;
  const end = () => Math.max(0, (window.scrollY + geo.vh - geo.endTop) / geo.endH);
  // the photograph in view, as the lab page has it: the row nearest the window's middle and, within it, the cell its
  // passing has reached; none while the band between the rows is nearer the middle, or while no row is in view
  const photo = (): string | null => {
    const y = window.scrollY, H = geo.vh;
    let best: string | null = null, bestD = Infinity;
    for (const r of geo.rows) {
      const top = r.top - y, bottom = r.bottom - y;
      if (bottom < H * 0.1 || top > H * 0.9) continue;
      const mid = (top + bottom) / 2, d = Math.abs(mid - H / 2);
      if (d < bestD) {
        bestD = d;
        const along = Math.min(0.999, Math.max(0, (H * 0.9 - mid) / (H * 0.8)));
        best = r.cells[Math.floor(along * r.cells.length)] ?? null;
      }
    }
    const b = geo.band;
    if (b && b.bottom - y > 0 && b.top - y < H && Math.abs((b.top + b.bottom) / 2 - y - H / 2) < bestD) return null;
    return best;
  };
  const win = (el: Element) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };

  read();
  const h = mountColour(box, {
    passage: way,
    ending: end,
    photo,
    clear: () => {
      const y = window.scrollY;
      const out = geo.clear.filter((r) => r.bottom - y > -40 && r.top - y < geo.vh + 40).map((r) => ({ left: r.left, top: r.top - y, right: r.right, bottom: r.bottom - y }));
      if (next.hasAttribute('data-live')) out.push(win(next));
      return out;
    },
    link: () => (end() > COLOUR_LAST_AT - 0.05 ? win(next) : null),
    rail: () => geo.rail,
    onInks: (inks) => room.toggleAttribute('data-hc-colour', inks === 'light'),
    // (the street's cloud is the scene that moves until the floor has closed over the window)
    run: () => way() >= 1,
  });
  (window as unknown as { __colour: ColourHandle }).__colour = h;

  let nextOn = false;
  // its opacity is _titles.ts's. Held on a fling, it is let go before the sun's light, going on with the page, reaches its column
  const said = announce(title, { ramp: 380, until: () => geo.gapTop + (COLOUR_TITLE_CLEAR - 1) * geo.vh });
  const sync = () => {
    const s = way();
    const on = s >= COLOUR_TITLE[0] && s <= COLOUR_TITLE[1];
    said.say(on ? 1 : 0);
    const n = end() >= COLOUR_LINK_AT;
    if (n !== nextOn) { nextOn = n; next.toggleAttribute('data-live', n); }
    if (s > 0 && s < 1.2) requestAnimationFrame(() => requestAnimationFrame(setShade));
  };
  // reached by the keyboard before the page has come to it: the page goes to where the link stands in its pool
  const onFocus = () => { if (!nextOn) window.scrollTo({ top: geo.endTop - geo.vh + 0.9 * geo.endH }); };
  next.addEventListener('focus', onFocus);
  const onScroll = () => sync();
  window.addEventListener('scroll', onScroll, { passive: true });
  sync();
  return {
    relayout() {
      read();
      sync();
      h.relayout();
    },
    onScreen: () => h.looping(),
    destroy() {
      window.removeEventListener('scroll', onScroll);
      next.removeEventListener('focus', onFocus);
      room.removeAttribute('data-hc-colour');
      h.destroy();
      box.remove();
      shade.remove();
    },
  };
}
