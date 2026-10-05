// Coloured light: the passage into "Elsewhere", the ground behind its rows, and the room's ending. One WebGL canvas,
// fixed to the window behind the photographs and under the rail.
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
//   to 0.30    the day outside (a pale ground: the lab's stand-in for the street's last ground)
//   0.30-0.33  the door's edge crosses the rail's column; the inks turn light at INK_AT, behind it
//   0.33-1.0   the edge crosses the window; behind it the floor, already holding the sky's dim colour
//   0.55-1.6   the sun comes through: opening by opening, soft at first and sharpening
//   0.9-1.5    the title (COLOUR_TITLE)
//   1.5-3.0    the floor alone; from 1.55 to 2.6 the sun goes on from 12:02 to 12:37 and the light crosses the floor
// Behind the rows: the same floor. With a photograph of the Sagrada Família in view its sun is that frame's; with
// one of the other three, most openings go out and a few pools are left. In the band between the rows, all of it.
// The ending, by e: from 0.14 to 0.8 the sun goes on from 12:37 to its setting at 18:52 (the pools swing round,
// lengthen, redden and go out opening by opening as the sky's light fails); from 0.8 the last pool lies under the
// link (it warms under the pointer), and fades as the colophon comes up. The visitor's candles burn on.
//
// The clock: the sun swings four minutes either side of the frame's minute every ninety seconds, so the pools slide;
// the veil of cloud ([ERA5], modelled: overcast) thins and thickens the direct light; dust drifts. The pointer leans
// the sun a little its way and stirs the dust; where it rests the stone brightens. A click on a dark part of the
// floor stands a candle there (up to MAX_CANDLES; the flame is the room's candle scene's, redrawn here because that
// scene keeps its flame inside its own shader; the colours are imported from _candles-data.ts).
//
// Budget: one canvas of at most 2.5 MP. Idle while the day covers the window, and once the ending is dark with no
// candle lit. The governor lowers the scale, then the rate (tier 3), then draws stills (tier 4), as reduced motion
// does: clock stopped, pointer unanswered, the page's place still deciding the picture.
//
// Debug: ?t=<s> pins the clock; ?photo=<id> pins the photograph in view; ?tier=0..4; ?cam=x,eye,yaw,pitch,z0.
import { governor } from '../../../components/room/governor';
import { sunDay, sunPosition } from './_sun';
import { CAMERA, DAY, FRAME_UTC, GLORY_BEARING, SAGRADA } from './_colour-data';
import { COLOUR_FS, COLOUR_VS, MAX_CANDLES } from './_colour-glsl';
import cloudRecord from './_colour-cloud.json';

/** The passage's track, in screens; the title's stretch within it; where the inks turn. */
export const COLOUR_SCREENS = 3;
export const COLOUR_TITLE: [number, number] = [0.9, 1.5];
export const INK_AT = 0.335;
/** Where in the passage the sun goes on from the first frame's minute to the second's. */
const SUN_ON: [number, number] = [1.55, 2.6];
/** The ending's track, in screens, and where in it the link shows. */
export const COLOUR_ENDING = 1.75;
export const COLOUR_LINK_AT = 0.8;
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

export interface ColourRect { left: number; top: number; right: number; bottom: number }
export interface ColourOptions {
  passage: () => number;
  ending: () => number;
  photo: () => string | null;
  clear: () => ColourRect[];
  link?: () => ColourRect | null;
  rail?: () => number;
  onInks?: (inks: 'dark' | 'light') => void;
  reducedMotion?: boolean;
  feedGovernor?: boolean;
}
export interface ColourHandle {
  relayout(): void;
  render(): void;
  onScreen(): boolean;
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
  const camQ = (q.get('cam') ?? '').split(',').map(Number);
  const cam = {
    x: Number.isFinite(camQ[0]) && q.has('cam') ? camQ[0] : CAMERA.x,
    eye: Number.isFinite(camQ[1]) ? camQ[1] : CAMERA.eye,
    yaw: Number.isFinite(camQ[2]) ? camQ[2] : CAMERA.yaw,
    pitch: Number.isFinite(camQ[3]) ? camQ[3] : CAMERA.pitch,
    z0: Number.isFinite(camQ[4]) ? camQ[4] : CAMERA.z0,
  };
  const rmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => o.reducedMotion ?? rmQuery.matches;
  const gov = governor();

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;';
  host.appendChild(canvas);
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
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
    for (const n of ['uRes', 'uPx', 'uTime', 'uCam', 'uR', 'uU', 'uF', 'uFocal', 'uZ0', 'uSun', 'uSunCol', 'uSoft', 'uSky', 'uAmt', 'uGain', 'uDoor', 'uPtr', 'uStir', 'uLast', 'uCandS', 'uCandW', 'uCandN', 'uQuality'])
      U[n] = gl.getUniformLocation(prog, n);
  }

  // --- the camera ---------------------------------------------------------------------------------------------------
  let W = 1, H = 1, px = 1, focal = 1;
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
    px = Math.min(dpr, Math.sqrt(MAX_PX / (W * H))) * k;
    canvas.width = Math.max(2, Math.round(W * px));
    canvas.height = Math.max(2, Math.round(H * px));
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

  function wants(): boolean {
    const { s, e } = place();
    if (s < 0.28) return false;
    if (e >= 1.24 && candles.length === 0) return false;
    return true;
  }

  function draw(dt: number): void {
    if (!gl || !prog) return;
    const { s, e, rail } = place();
    const t = pinT ?? (reduced() ? 0 : clock);
    const calm = still();

    // the inks: once, behind the door's edge
    const want = s >= INK_AT ? 'light' : 'dark';
    if (want !== inks) { inks = want; o.onInks?.(want); }

    // the door's edge, css px at mid height
    const slant = 0.05;
    const reach = rail + 70 + H * 0.5 * slant;
    let edge = -200;
    if (s >= 0.3) edge = s < 0.33 ? lerp(-60, reach, (s - 0.3) / 0.03) : lerp(reach, W + H * slant + 260, smooth(0.33, 1.0, s) ** 0.85);
    const doorOn = s < 1.0;

    // the photograph in view: whose sun, and how many openings
    const id = pinPhoto ?? o.photo();
    const frame = id && id in COLOUR_FRAMES ? (id === 'barcelona-20250310-002' ? 'nave' : 'light') : null;
    // whose sun: the frame's own; in the passage it goes on with the page, from 12:02 under the title to 12:37 at
    // its foot (the first row's); in the band between the rows, 12:37; behind another place's photograph, the sun of
    // the Sagrada Família frame it shares a row with. Decided by the page's place alone, so it is the same picture
    // arriving from above or below.
    const along = smooth(SUN_ON[0], SUN_ON[1], s);
    const sunTarget = frame ? (frame === 'nave' ? msNave : msLight) : s < COLOUR_SCREENS ? lerp(msLight, msNave, along) : id && ROW_OF_LIGHT.has(id) ? msLight : msNave;
    const amtTarget = id && !frame ? THIN : 1;
    const ease = calm ? 1 : 1 - Math.exp(-dt / 1.1);
    sunMs += (sunTarget - sunMs) * ease;
    amt += (amtTarget - amt) * ease;

    // the ending: the sun goes on to its setting
    const eSun = smooth(0.14, 0.8, e);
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
    const out = 1 - smooth(0.5, 0.86, e); // the openings go out one by one
    const direct = 10 * veil * arrive * low * (0.55 + 0.45 * out);
    const soft = 0.005 + 0.03 * (1 - arrive) + 0.006 * cloud.cover * (1 - breath) + 0.004 * eSun;
    const sky = 0.9 * skyIn * (0.55 + 0.45 * cloud.cover) * (1 - smooth(0.45, 0.88, e)) * lerp(0.92, 1.06, breath);
    const amount = Math.min(arrive * 1.05, amt) * out;
    const gain = 1 - smooth(0.86, 0.93, e);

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
    const lastK = smooth(COLOUR_LINK_AT - 0.08, COLOUR_LINK_AT + 0.02, e) * (1 - smooth(1.02, 1.22, e)) * (ptr.over ? 1.35 : 1);

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform1f(U.uPx, canvas.width / W);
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
    gl.uniform4f(U.uLast, link ? (link.left + link.right) / 2 : 0, link ? (link.top + link.bottom) / 2 + 6 : 0, link ? Math.max(190, (link.right - link.left) * 1.15) : 1, link ? lastK : 0);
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
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    state = { s, e, az: sun.azimuth, alt: sun.apparent, direct, sky, amount, soft, cover: cloud.cover, edge, photo: id };
  }
  let state: Record<string, unknown> = {};

  function frame(now: number): void {
    raf = 0;
    if (destroyed) return;
    const dtMs = lastNow ? now - lastNow : 16.7;
    lastNow = now;
    const live = wants() && !still() && !document.hidden;
    if (live) {
      if (o.feedGovernor) gov.frame(dtMs, now);
      skip = gov.tier === 3 ? !skip : false;
      const dt = Math.min(dtMs, 100) / 1000;
      clock += dt;
      if (!skip) draw(gov.tier === 3 ? dt * 2 : dt);
      running = true;
      raf = requestAnimationFrame(frame);
    } else {
      running = false;
      lastNow = 0;
      draw(1);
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
    if (target?.closest?.('a, button, input, summary, figure, img, [data-announce], [data-no-candle]')) return;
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
    // only on a dark part of the floor: read the painted pixel
    draw(0);
    const pxl = new Uint8Array(4);
    gl.readPixels(Math.round((x / W) * canvas.width), canvas.height - 1 - Math.round((y / H) * canvas.height), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pxl);
    const lum = (0.2126 * pxl[0] + 0.7152 * pxl[1] + 0.0722 * pxl[2]) / 255;
    if (lum > 0.3 && e < 0.5) return;
    if (candles.length >= MAX_CANDLES) candles.shift();
    candles.push({ x: p.x, z: p.z, seed: Math.random(), born: performance.now() });
    kick();
  };
  window.addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);
  window.addEventListener('click', onClick);
  const onScroll = () => kick();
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
    info: () => ({ canvases: 1, width: canvas.width, height: canvas.height, mp: (canvas.width * canvas.height) / 1e6, px, tier: gov.tier, running, candles: candles.length, inks, ...state }),
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('click', onClick);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      canvas.remove();
    },
  };
}
