// Jerusalem's ground: the church's stone behind the photographs, from the top of the room to the Wall, lit by the
// candles and by nothing else (Jack, October 6, 2026, option A, "light on stone"; docs/photography-run/IMMERSION-2026-10-06.md).
//
//   import { mountCandleGround } from './_candles-ground';
//   const g = mountCandleGround({ scroll, photos, floats, nave, fade });
//   g.relayout(); g.info(); g.destroy();
//
// What it is. One canvas behind the photographs and under the rail, the whole width of the window, laid in the page
// (in `.scroll`, under every section's content) and moved with it, so the stone, its light and the photographs'
// shadows go up the screen exactly as the photographs do: the scroll only moves the page. It covers the window and a
// margin above and below, and is drawn for the stretch of the page it covers each frame.
//
// The wall is ashlar (_candles-ground-glsl.ts): courses of dressed limestone blocks, worn at the arrises, the faces
// tooled, pitted and sooted, dark brown where they are not lit. It is seen only by the candles in front of it:
//   - the small candles hanging in the gallery's black (_candles-lights.ts), each at its own distance from the wall:
//     the near ones (large, far from the wall) throw wide dim pools, the far ones (small, close to it) tight bright
//     ones that rake the stone so its joints and tooling stand out;
//   - the candles a visitor lights in that black (a click, as before): their light comes up with the flame;
//   - the nave's nearest stands (_candles.ts): their light falls on the stone below the picture as it fades out, so
//     the scene is the source of the ground under it rather than a picture in front of it.
// Each candle's flame and its light flicker together on one clock (flicker() below): a slow breathing, and every
// eleven seconds or so a draught crossing the window from the left that makes each flame in turn dip, flutter and
// sway, its light and its shadows with it. Some candles send up a thread of smoke that widens and breaks into curls
// as it climbs, seen only where a candle lights it, so it shows in the dark between and beside the photographs.
//
// The photographs hang PHOTO_OFF px off the wall: a candle farther out than that throws each photograph's shadow onto
// the stone away from it, and the stone right round a photograph is darker (occlusion), so the photographs, dark as
// they are, stay the brightest things and never stand as boxes on a lit ground. While photographs fill most of the
// window the whole ground drops (GAIN_UNDER_PHOTOS); in the open black it is at full.
//
// Under the nave's picture nothing of the wall shows (the picture is transparent where it is dark): the ground is
// black there and comes in through the picture's fall-off at its foot. Past the Holy Sepulchre's last photograph it
// fades out across the gap to the Wall, whose stone is _wall.ts's.
//
// Pointer: none of its own. The candle anywhere in the black (a click) is _candles-lights.ts's and the nave's; the
// ground answers it with light.
//
// Budget: two passes (the light at half resolution, the stone at RENDER_PX at most), idle off screen; the governor's
// tiers lower the scale, then (tier 3) the rate to thirty frames a second; tier 4, reduced motion and a phone draw
// still frames (the clock stopped at STILL_T, drawn again only when the page moves).
//
// Debug: ?ground=off takes it away; ?t=12.5 pins the clock (shared with the candles); ?tier=0..4; ?flock=now sends
// Florence's pigeons over at once.

import { governor } from '../../../components/room/governor';
import { lite } from './_titles';
import { AIR_FS, DETAIL_FS, LIGHT_FS, MAX_LEDGES, MAX_LIGHTS, MAX_PHOTOS, QUAD_VS, STONE_FS } from './_candles-ground-glsl';
import { LEDGE_H, LEDGE_OUT, ledgesBetween } from './_candles-wall';
import type { FloatHandle } from './_candles-lights';
import type { CandlesHandle } from './_candles';

const RENDER_PX = 2.45e6;
const MARGIN = 0.12; // of the window's height, above and below
const PHOTO_OFF = 30;
const GAIN_UNDER_PHOTOS = 0.62;
const STILL_T = 3.7;
/** The broad bounce off the lit stone, which reaches into the gutters between the photographs. */
const BOUNCE = 0.07;
/** The smoke's gain. */
const SMOKE = 0.55;
/** The lamps' and candles' light: the peak irradiance, scaled by each one's own strength and distance from the wall. */
const FLOAT_I = 0.4;
/** The nave's stands, on the coping that closes the picture. */
const NAVE_I = 0.3;
/** Where the coping closes the nave's picture, as a share of its height (the nave's canvases are clipped there). */
export const COPING_AT = 0.885;
const ALBEDO: [number, number, number] = [0.3, 0.26, 0.215];
const DEEP: [number, number, number] = [0.85, 0.55, 0.36]; // a dim light's tint (multiplies its own colour)
const SMOKE_C: [number, number, number] = [0.5, 0.42, 0.36];

export interface GroundOptions {
  room: HTMLElement; // the room's root (its data-ink says which inks the rail has)
  scroll: HTMLElement; // the room's column (.scroll): the canvas is its first child, under every section
  photos: () => HTMLElement[]; // the photographs' frames in the stretch
  floats: FloatHandle | null;
  nave: CandlesHandle | null;
  /** document px: the ground at full above `from`, gone below `to` */
  fade: () => { from: number; to: number };
  /** told where the coping closes the nave's picture (document px), whenever it moves */
  onCoping?: (y: number) => void;
  /** the landing: the opener photograph's frame and id; its colours are the ground of the first screen */
  opener?: { frame: HTMLElement; id: string } | null;
  /** the passage from those colours into the stone (document px): it begins to show at t0, the candles have it at t1 */
  passage?: () => { t0: number; t1: number };
  /** the daylight grounds laid over the room's own stone (document px: in from `from` to `full`, out from `end` to `to`) */
  overlays?: () => Overlay[];
  /** Florence's marble's element (drawn above this canvas): Florence's light is laid in it */
  florenceHost?: () => HTMLElement | null;
}
export interface Overlay {
  mode: 1 | 2 | 3 | 4; // 1 the Wall's plaza air, 2 St Peter's Square's colonnade shadows, 3 Florence's marble in the sun, 4 the Sagrada Família's floor
  /** mode 3: the document y where the room's inks turn for Elsewhere (the light leaves the marble there) */
  dusk?: number;
  from: number;
  full: number;
  end: number;
  to: number;
}
export interface GroundHandle {
  relayout(): void;
  onScreen(): boolean;
  info(): Record<string, unknown>;
  destroy(): void;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * The sun over St Peter's Square on Palm Sunday, 13 April 2025, from the first of Jack's frames to the last of that
 * morning (07:12 to 10:01 UTC; _sun.ts at the obelisk, 41.9022 N 12.4573 E): azimuth and altitude, degrees, by UTC
 * hour. Replayed over REPLAY_S seconds, again and again; at the seam the shadows go soft into the cloud and come back,
 * so nothing jumps.
 */
const PALM_SUN: [number, number, number][] = [[7.2, 104, 29], [7.5, 107.7, 31.7], [8, 114, 37], [9, 129.3, 46.5], [10, 149.5, 53.8], [10.03, 150, 54]];
const REPLAY_S = 150;
/** Florence, 15 February 2025: the sun from Jack's first frame of the day to his last from the bell tower (12:08 to
 *  14:52 UTC, _sun-table.ts): azimuth 192° to 233°, altitude 33° to 17°. Replayed over FLORENCE_S seconds. */
const FLORENCE_AZ: [number, number] = [192, 233];
const FLORENCE_S = 160;
/** The bell tower's shadow on the cathedral's flank, at Giotto's tower's width (14.45 m) at the cladding's scale. */
function towerShadow(t: number, W: number): { left: number; width: number; strength: number } {
  const ph = (((t / FLORENCE_S) % 1) + 1) % 1;
  const az = FLORENCE_AZ[0] + (FLORENCE_AZ[1] - FLORENCE_AZ[0]) * ph;
  const width = 0.34 * W;
  // the shadow slides east along the flank as the sun goes west; at the seam it goes soft and comes back
  const left = -width + ((az - FLORENCE_AZ[0]) / (FLORENCE_AZ[1] - FLORENCE_AZ[0])) * (W + width);
  const strength = 0.17 * Math.min(1, ph / 0.05, (1 - ph) / 0.05);
  return { left, width, strength };
}
/** A column of the colonnade, 16 m to the capital (Wikipedia, "St. Peter's Square"), at the paving's scale (_palms-ground.ts PX_PER_M, 280). */
const COLUMN_PX = 16 * 280;
export function palmSun(t: number): { dx: number; dy: number; len: number; strength: number; utc: number } {
  const ph = (((t / REPLAY_S) % 1) + 1) % 1;
  const h = PALM_SUN[0][0] + ph * (PALM_SUN[PALM_SUN.length - 1][0] - PALM_SUN[0][0]);
  let i = 0;
  while (i < PALM_SUN.length - 2 && h > PALM_SUN[i + 1][0]) i++;
  const [h0, a0, e0] = PALM_SUN[i];
  const [h1, a1, e1] = PALM_SUN[i + 1];
  const f = clamp01((h - h0) / (h1 - h0));
  const az = ((a0 + (a1 - a0) * f) * Math.PI) / 180;
  const alt = ((e0 + (e1 - e0) * f) * Math.PI) / 180;
  // the page as the square seen from above with south at its top: a shadow, pointing away from the sun, runs
  // (sin A, -cos A) across and down the page
  const strength = 0.27 * (1 - Math.max(1 - Math.min(1, ph / 0.06), Math.min(1, Math.max(0, (ph - 0.9) / 0.1))));
  return { dx: Math.sin(az), dy: -Math.cos(az), len: COLUMN_PX / Math.tan(alt), strength, utc: h };
}
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const frac = (x: number) => x - Math.floor(x);
const hash = (x: number) => frac(Math.sin(x * 127.1 + 311.7) * 43758.5453);

/**
 * A candle's flame at time t (s): k its brightness (about 1) and sway its sideways lean (px). A slow breath, and the
 * draughts: one crosses the window from the left every DRAUGHT_S seconds at DRAUGHT_V px/s, each its own strength;
 * where it passes, the flame dips, flutters at about eight a second for a moment, and sways, then settles.
 */
const DRAUGHT_S = 11;
const DRAUGHT_V = 700;
export function flicker(t: number, seed: number, x: number): { k: number; sway: number } {
  const a = seed * 6.2832;
  let k = 1 + 0.03 * Math.sin(1.9 * t + a) + 0.022 * Math.sin(4.3 * t + 2.7 * a) + 0.01 * Math.sin(9.7 * t + 5.1 * a);
  let sway = 1.2 * Math.sin(1.1 * t + a);
  const g0 = t - x / DRAUGHT_V + 3;
  const ev = Math.floor(g0 / DRAUGHT_S);
  const g = g0 - ev * DRAUGHT_S;
  const amp = 0.35 + 0.65 * hash(ev);
  if (g < 3.2) {
    const env = (g < 0.18 ? g / 0.18 : Math.exp(-(g - 0.18) / 0.65)) * amp * (0.65 + 0.35 * hash(seed * 91 + ev));
    k *= 1 - 0.2 * env + 0.13 * env * Math.sin(6.2832 * 8.3 * g + a);
    sway += env * 6 * Math.sin(6.2832 * 1.5 * g + a);
  }
  return { k, sway };
}

function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('candle ground shader: ' + gl.getShaderInfoLog(s));
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('candle ground program: ' + gl.getProgramInfoLog(p));
  const u: Record<string, WebGLUniformLocation | null> = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < n; i++) {
    const name = gl.getActiveUniform(p, i)!.name.replace(/\[0\]$/, '');
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

export function mountCandleGround(o: GroundOptions): GroundHandle {
  const query = new URLSearchParams(location.search);
  const none: GroundHandle = { relayout() {}, onScreen: () => false, info: () => ({ off: true }), destroy() {} };
  if (query.get('ground') === 'off') return none;
  const pinT = query.get('t') !== null && Number.isFinite(Number(query.get('t'))) ? Number(query.get('t')) : null;
  const rmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const gov = governor();

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.hcGround = '';
  canvas.style.cssText = 'position:absolute;left:0;top:0;z-index:0;display:block;pointer-events:none;will-change:transform;';
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
  if (!gl) return none;
  const floatOk = !!gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('OES_texture_float_linear');
  let detailP: ReturnType<typeof program>, lightP: ReturnType<typeof program>, stoneP: ReturnType<typeof program>, airP: ReturnType<typeof program>;
  try {
    detailP = program(gl, QUAD_VS, DETAIL_FS);
    lightP = program(gl, QUAD_VS, LIGHT_FS);
    stoneP = program(gl, QUAD_VS, STONE_FS);
    airP = program(gl, QUAD_VS, AIR_FS);
  } catch (err) {
    console.error(err);
    return none;
  }
  o.scroll.prepend(canvas);

  const quad = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const tex = (w: number, h: number, float: boolean, wrap: number) => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  };
  // the stone's surface, baked once
  const detail = tex(512, 512, false, gl.REPEAT);
  {
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, detail, 0);
    gl.viewport(0, 0, 512, 512);
    gl.useProgram(detailP.p);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    gl.bindTexture(gl.TEXTURE_2D, detail);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }
  // the landing's colours: the opener photograph's smallest rendition, blurred, as a small texture (black until it comes)
  const fieldTex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, fieldTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  if (o.opener) {
    fetch(`/photos/${o.opener.id}/480.webp`)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => createImageBitmap(b, { resizeWidth: 96, resizeHeight: 52, resizeQuality: 'medium' }))
      .then((bm) => {
        const c = document.createElement('canvas');
        c.width = 48;
        c.height = 26;
        const g = c.getContext('2d')!;
        g.filter = 'blur(1.2px)';
        // (drawn larger than the canvas so the blur does not darken the edges)
        g.drawImage(bm, -6, -4, 60, 34);
        bm.close();
        gl!.bindTexture(gl!.TEXTURE_2D, fieldTex);
        gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA8, gl!.RGBA, gl!.UNSIGNED_BYTE, c);
        request();
      })
      .catch((err) => console.error('holy cities: the landing colours did not load', err));
  }
  let light0: WebGLTexture | null = null;
  let light1: WebGLTexture | null = null;
  const lightFb = gl.createFramebuffer()!;
  let lw = 0;
  let lh = 0;

  // ---- geometry
  let W = 0; // css px
  let BH = 0; // the band's height, css px
  let px = 1;
  let scrollDoc = { left: 0, top: 0 };
  let tierSeen = -1;
  function size() {
    const vh = window.innerHeight;
    W = document.documentElement.clientWidth;
    BH = Math.round(vh * (1 + 2 * MARGIN));
    const dpr = Math.min(window.devicePixelRatio || 1, lite() ? 1.5 : 8);
    const tierK = [1, 0.85, 0.7, 0.6, 0.6][Math.min(4, gov.tier)];
    px = Math.min(dpr, Math.sqrt(RENDER_PX / Math.max(1, W * BH))) * tierK;
    tierSeen = gov.tier;
    const cw = Math.max(2, Math.round(W * px));
    const ch = Math.max(2, Math.round(BH * px));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    canvas.style.width = `${W}px`;
    canvas.style.height = `${BH}px`;
    const r = o.scroll.getBoundingClientRect();
    scrollDoc = { left: r.left, top: r.top + window.scrollY };
    canvas.style.left = `${-r.left}px`;
    const w2 = Math.max(2, Math.round(cw / 2));
    const h2 = Math.max(2, Math.round(ch / 2));
    if (w2 !== lw || h2 !== lh) {
      lw = w2;
      lh = h2;
      if (light0) gl!.deleteTexture(light0);
      if (light1) gl!.deleteTexture(light1);
      light0 = tex(lw, lh, floatOk, gl!.CLAMP_TO_EDGE);
      light1 = tex(lw, lh, floatOk, gl!.CLAMP_TO_EDGE);
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, lightFb);
      gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, light0, 0);
      gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT1, gl!.TEXTURE_2D, light1, 0);
      gl!.drawBuffers([gl!.COLOR_ATTACHMENT0, gl!.COLOR_ATTACHMENT1]);
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    }
  }

  // the photographs: their frames, and where they rest (document px; for culling only)
  let frames: { el: HTMLElement; top: number; bottom: number }[] = [];
  /** How dark a photograph's own edge is, 0..1 (1: black, as the candles photograph's is): the stone round it falls
   *  away to black over a wider margin, so it melts into the dark rather than standing as a box on the lit wall. */
  const darkEdge = new Map<HTMLElement, number>();
  const sampling = new Set<HTMLElement>();
  const sampleEdge = (el: HTMLElement) => {
    const id = el.closest<HTMLElement>('figure[data-photo]')?.dataset.photo;
    if (!id || sampling.has(el)) return;
    sampling.add(el);
    // (its smallest rendition, fetched and decoded off the main thread: reading the shown <img> decoded the whole
    // photograph on the main thread, 33 ms a photograph, as each one loaded during the first scroll)
    fetch(`/photos/${id}/480.webp`)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((blob) => createImageBitmap(blob, { resizeWidth: 24, resizeHeight: 24, resizeQuality: 'low' }))
      .then((bm) => {
        const c = document.createElement('canvas');
        c.width = 24;
        c.height = 24;
        const g = c.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(bm, 0, 0);
        bm.close();
        const d = g.getImageData(0, 0, 24, 24).data;
        let sum = 0;
        let n = 0;
        for (let y = 0; y < 24; y++)
          for (let x = 0; x < 24; x++) {
            if (x > 1 && x < 22 && y > 1 && y < 22) continue;
            const i = (y * 24 + x) * 4;
            sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
            n++;
          }
        darkEdge.set(el, 1 - smooth(8, 45, sum / n));
        request();
      })
      .catch(() => darkEdge.set(el, 0)); // (an image from elsewhere cannot be read: treat its edge as light)
  };
  let openerBox = { left: 0, top: 0, width: 1, height: 1 };
  function readFrames() {
    const y = window.scrollY;
    if (o.opener) {
      const r = o.opener.frame.getBoundingClientRect();
      openerBox = { left: r.left, top: r.top + y, width: Math.max(1, r.width), height: Math.max(1, r.height) };
    }
    frames = o.photos().map((el) => {
      const r = el.getBoundingClientRect();
      return { el, top: r.top + y - 60, bottom: r.bottom + y + 60 };
    });
  }

  // Florence's own overlay canvas, laid in the marble's element (made when first needed; the same shader)
  let side: { canvas: HTMLCanvasElement; gl: WebGL2RenderingContext; P: ReturnType<typeof program>; vao: WebGLVertexArrayObject; host: HTMLElement } | null = null;
  const sideOn = (host: HTMLElement) => {
    if (!side || side.host !== host) {
      side?.canvas.remove();
      const c = document.createElement('canvas');
      c.setAttribute('aria-hidden', 'true');
      c.style.cssText = 'position:absolute;z-index:1;left:0;top:0;display:block;pointer-events:none;will-change:transform;';
      const g = c.getContext('webgl2', { antialias: false, alpha: true, depth: false, stencil: false, premultipliedAlpha: true });
      if (!g) return null;
      const P = program(g, QUAD_VS, AIR_FS);
      const qb = g.createBuffer()!;
      g.bindBuffer(g.ARRAY_BUFFER, qb);
      g.bufferData(g.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), g.STATIC_DRAW);
      const v = g.createVertexArray()!;
      g.bindVertexArray(v);
      g.enableVertexAttribArray(0);
      g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
      g.bindVertexArray(null);
      host.appendChild(c);
      side = { canvas: c, gl: g, P, vao: v, host };
    }
    // (the marble lays and relays its own tiles in that element, and may take this canvas out with them)
    if (side.canvas.parentElement !== host) host.appendChild(side.canvas);
    const cw = canvas.width;
    const ch = canvas.height;
    if (side.canvas.width !== cw || side.canvas.height !== ch) {
      side.canvas.width = cw;
      side.canvas.height = ch;
    }
    side.canvas.style.width = `${W}px`;
    side.canvas.style.height = `${BH}px`;
    return side;
  };

  // ---- the loop
  const t0 = performance.now();
  const clock = () => (pinT !== null ? pinT : (performance.now() - t0) / 1000);
  const still = () => rmQuery.matches || gov.tier >= 4 || lite();
  let raf = 0;
  let visible = false;
  let lastDraw = 0;
  let drawn: Record<string, unknown> = { lights: 0, photos: 0, ms: 0, gain: 1 };
  const uL = new Float32Array(MAX_LIGHTS * 4);
  const uLs = new Float32Array(MAX_LIGHTS * 4);
  const uLc = new Float32Array(MAX_LIGHTS * 4);
  const uLedge = new Float32Array(MAX_LEDGES * 4);
  let copingSaid = NaN;
  let flock = { start: -1, y: 0, dir: 1 };
  // Florence's foot (see AIR_FS): where the room's inks turn for Elsewhere, and how far the light has gone
  let duskAt = 1e9;
  let duskK = 0;
  let duskLast = 0;
  let flockNext = query.get('flock') === 'now' ? 0 : 6; // ?flock=now: a pass of the pigeons as soon as Florence is in view
  const uP = new Float32Array(MAX_PHOTOS * 4);
  const uPk = new Float32Array(MAX_PHOTOS);
  const request = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };
  if (o.floats) o.floats.drive(true);

  function frame(now: number) {
    raf = 0;
    const vh = window.innerHeight;
    const sy = window.scrollY;
    const fade = o.fade();
    const bandTop = sy - MARGIN * vh;
    const ovs = (o.overlays?.() ?? []).filter((v) => bandTop < v.to && bandTop + BH > v.from);
    const inJer = bandTop < fade.to;
    visible = !document.hidden && bandTop + BH > 0 && (inJer || ovs.length > 0);
    if (!visible) {
      canvas.style.visibility = 'hidden';
      return;
    }
    canvas.style.visibility = '';
    const isStill = still();
    if (!isStill && pinT === null) request();
    if (gov.tier !== tierSeen) size();
    if (!isStill && (gov.tier === 3) && now - lastDraw < 30) return;
    lastDraw = now;
    const started = performance.now();
    const t = isStill ? STILL_T : clock();
    canvas.style.transform = `translate3d(0,${(bandTop - scrollDoc.top).toFixed(2)}px,0)`;

    // the lights within reach of the band
    type Lt = { x: number; y: number; z: number; I: number; col: [number, number, number]; smoke: number; sway: number; seed: number; lamp: number; power: number };
    const ls: Lt[] = [];
    const reach = (z: number) => 5 * z + 900; // (the bounce reaches farther than the pool)
    let kindling = false; // a candle the visitor lit is still coming up: draw again, even when the clock is still
    if (o.floats) {
      for (const e of o.floats.entries()) {
        const f = flicker(t, e.seed, e.x);
        const kindle = e.born < 0 ? 1 : smooth(0, 1000, now - e.born);
        if (kindle < 1) kindling = true;
        const I = FLOAT_I * e.I * Math.min(2.2, Math.pow(42 / e.z, 1.3)) * f.k * kindle * e.shown;
        const yb = e.yDoc - bandTop;
        // the flame on the page flickers with its light
        if (yb > -160 && yb < BH + 160) {
          e.flame.style.opacity = isStill ? '' : (0.6 + 0.4 * f.k).toFixed(3);
          e.flame.style.transform = isStill || e.kind === 'lamp' ? '' : `translate3d(${(0.3 * f.sway).toFixed(2)}px,0,0)`;
        }
        if (I < 0.003) continue;
        if (yb < -reach(e.z) || yb > BH + reach(e.z) + 520) continue; // (smoke climbs 520 px above a flame)
        ls.push({ x: e.x, y: yb, z: e.z, I, col: e.col, smoke: e.smoke, sway: f.sway, seed: e.seed, lamp: e.lamp ?? 0, power: FLOAT_I * e.I * f.k * kindle * e.shown });
      }
    }
    let mask = [-1e9, -1e9, -1e9, -1e9];
    let coping = -1e9;
    if (o.nave?.geometry) {
      const g = o.nave.geometry();
      coping = g.top + COPING_AT * g.height;
      mask = [g.top + 0.3 * g.fadeTop, g.top + 1.1 * g.fadeTop, coping - LEDGE_H / 2 + 1, 0];
      if (Math.abs(coping - copingSaid) > 0.5) {
        copingSaid = coping;
        o.onCoping?.(coping - LEDGE_H / 2);
      }
      // the stands behind the coping light its top
      for (const e of o.nave.emitters?.() ?? []) {
        if (e.z > 9) continue;
        const f = flicker(t, (e.x * 0.0137) % 1, e.x);
        const yb = coping - LEDGE_H / 2 - 40 - bandTop;
        if (yb < -600 || yb > BH + 600) continue;
        ls.push({ x: e.x, y: yb, z: 8, I: NAVE_I * e.I * f.k, col: [1, 0.5, 0.17], smoke: 0, sway: 0, seed: 0, lamp: 0, power: 0 });
      }
    }
    if (kindling) request();
    ls.sort((a, b) => Math.max(b.I, 0.4 * b.power) - Math.max(a.I, 0.4 * a.power));
    const n = Math.min(MAX_LIGHTS, ls.length);
    for (let i = 0; i < n; i++) {
      const l = ls[i];
      uL.set([l.x, l.y, l.z, l.I], i * 4);
      uLc.set([l.col[0], l.col[1], l.col[2], l.smoke], i * 4);
      uLs.set([l.sway, l.seed, l.lamp, l.power], i * 4);
    }
    // the ledges round the band, and the coping
    // (no ledge in the passage out of the landing's colours: one there read as an edge across the window)
    const passFloor = o.passage ? o.passage().t0 + 0.42 * window.innerHeight : -1e9;
    const lg = ledgesBetween(bandTop - 1100, bandTop + BH + 1100).filter((y) => y > passFloor && !(o.nave?.geometry && y > mask[0] - 60 && y < coping + 80));
    if (coping > -1e8) lg.push(coping);
    lg.sort((a, b) => Math.abs(a - (bandTop + BH / 2)) - Math.abs(b - (bandTop + BH / 2)));
    const nl = Math.min(MAX_LEDGES, lg.length);
    for (let i = 0; i < nl; i++) uLedge.set([lg[i] - bandTop, LEDGE_OUT, LEDGE_H, 0], i * 4);
    // the photographs on or near the band, where they are now (with any arrival transform)
    let np = 0;
    let share = 0;
    for (const f of frames) {
      if (f.bottom < bandTop || f.top > bandTop + BH || np >= MAX_PHOTOS) continue;
      const r = f.el.getBoundingClientRect();
      const top = r.top + sy - bandTop;
      uP.set([(r.left + r.right) / 2, top + r.height / 2, r.width / 2, r.height / 2], np * 4);
      if (!darkEdge.has(f.el)) sampleEdge(f.el);
      uPk[np] = darkEdge.get(f.el) ?? 0;
      np++;
      const vis = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0)) * Math.max(0, Math.min(r.right, W) - Math.max(r.left, 0));
      share += vis / (W * vh);
    }
    const gain = 1 - (1 - GAIN_UNDER_PHOTOS) * smooth(0.15, 0.6, share);

    gl!.bindVertexArray(vao);
    if (!inJer) {
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
      gl!.viewport(0, 0, canvas.width, canvas.height);
      gl!.clearColor(0, 0, 0, 0);
      gl!.clear(gl!.COLOR_BUFFER_BIT);
    } else {
    // ---- pass 1: the light, at half resolution
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, lightFb);
    gl!.viewport(0, 0, lw, lh);
    gl!.disable(gl!.BLEND);
    gl!.useProgram(lightP.p);
    gl!.uniform2f(lightP.u.uSize, W, BH);
    gl!.uniform2f(lightP.u.uBand, bandTop, t);
    gl!.uniform4fv(lightP.u.uL, uL);
    gl!.uniform4fv(lightP.u.uLs, uLs);
    gl!.uniform4fv(lightP.u.uLc, uLc);
    gl!.uniform1i(lightP.u.uN, n);
    gl!.uniform4fv(lightP.u.uLedge, uLedge);
    gl!.uniform1i(lightP.u.uNL, nl);
    gl!.uniform4fv(lightP.u.uP, uP);
    gl!.uniform1fv(lightP.u.uPk, uPk);
    gl!.uniform1i(lightP.u.uNP, np);
    gl!.uniform1f(lightP.u.uOff, PHOTO_OFF);
    gl!.uniform1f(lightP.u.uAmbient, 0.0015);
    gl!.uniform1f(lightP.u.uBounce, BOUNCE);
    gl!.bindVertexArray(vao);
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
    // ---- pass 2: the stone
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.useProgram(stoneP.p);
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D, detail);
    gl!.uniform1i(stoneP.u.uDetail, 0);
    gl!.activeTexture(gl!.TEXTURE1);
    gl!.bindTexture(gl!.TEXTURE_2D, light0);
    gl!.uniform1i(stoneP.u.uLight0, 1);
    gl!.activeTexture(gl!.TEXTURE2);
    gl!.bindTexture(gl!.TEXTURE_2D, light1);
    gl!.uniform1i(stoneP.u.uLight1, 2);
    gl!.uniform2f(stoneP.u.uSize, W, BH);
    gl!.uniform2f(stoneP.u.uBand, bandTop, t);
    gl!.uniform1f(stoneP.u.uPx, px);
    gl!.uniform4f(stoneP.u.uMask, mask[0], mask[1], mask[2], mask[3]);
    gl!.uniform2f(stoneP.u.uFade, fade.from, fade.to);
    gl!.uniform1f(stoneP.u.uGain, gain);
    gl!.uniform3fv(stoneP.u.uDeep, DEEP);
    gl!.uniform4fv(stoneP.u.uL, uL);
    gl!.uniform4fv(stoneP.u.uLs, uLs);
    gl!.uniform4fv(stoneP.u.uLc, uLc);
    gl!.uniform1i(stoneP.u.uN, n);
    gl!.uniform4fv(stoneP.u.uLedge, uLedge);
    gl!.uniform1i(stoneP.u.uNL, nl);
    gl!.uniform1f(stoneP.u.uSmoke, SMOKE);
    gl!.uniform3fv(stoneP.u.uAlbedo, ALBEDO);
    gl!.uniform3fv(stoneP.u.uSmokeC, SMOKE_C);
    gl!.uniform1f(stoneP.u.uExpo, 1.0);
    gl!.activeTexture(gl!.TEXTURE3);
    gl!.bindTexture(gl!.TEXTURE_2D, fieldTex);
    gl!.uniform1i(stoneP.u.uField, 3);
    if (o.opener && o.passage) {
      const pa = o.passage();
      gl!.uniform4f(stoneP.u.uPhoto, openerBox.left, openerBox.top, openerBox.width, openerBox.height);
      gl!.uniform4f(stoneP.u.uPass, pa.t0, pa.t1, 1, 0);
    } else gl!.uniform4f(stoneP.u.uPass, 0, 0, 0, 0);
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
    }
    // ---- the daylight grounds' air and light, each in its own stretch of the band. Florence's marble is drawn inside
    // the Duomo scene's track, above this canvas (_duomo.ts), so Florence's light goes on a canvas of its own laid in
    // the marble's element (`side`); the others are drawn here.
    if (ovs.some((v) => v.mode === 3) && !isStill && t > flockNext) {
      // the pigeons over Florence: a pass every twenty seconds or so, across the window where it is
      flock = { start: t, y: bandTop + BH * (0.3 + 0.4 * Math.random()), dir: Math.random() < 0.5 ? 1 : -1 };
      flockNext = t + (query.get('flock') === 'now' ? 4 : 17 + 14 * Math.random());
    }
    const f3 = ovs.find((v) => v.mode === 3);
    if (f3 && f3.dusk !== undefined) {
      duskAt = f3.dusk;
      const want = o.room.dataset.ink === 'night' && sy > duskAt - vh ? 1 : 0;
      const dt = duskLast ? Math.min(0.1, (now - duskLast) / 1000) : 0;
      duskK = isStill ? want : want > duskK ? Math.min(1, duskK + dt / 0.45) : Math.max(0, duskK - dt / 0.45);
      if (duskK !== want) request();
    }
    duskLast = now;
    const marble = o.florenceHost?.() ?? null;
    const here = ovs.filter((v) => !(v.mode === 3 && marble));
    // Florence's dusk drawn again here, under the marble, for where the marble fades itself out into the gap
    const underMarble = marble && f3 && f3.dusk !== undefined ? [{ ...f3, from: f3.dusk - 900, full: f3.dusk - 880, end: f3.to + 0.6 * vh, to: f3.to + 0.6 * vh }] : [];
    const there = marble ? ovs.filter((v) => v.mode === 3) : [];
    const air = (g: WebGL2RenderingContext, P: ReturnType<typeof program>, list: Overlay[], cw: number, ch: number, duskOnly = false) => {
      g.useProgram(P.p);
      g.uniform2f(P.u.uSize, W, BH);
      g.uniform2f(P.u.uBand, bandTop, t);
      g.uniform1f(P.u.uPx, px);
      g.uniform4fv(P.u.uP, uP);
      g.uniform1i(P.u.uNP, np);
      g.uniform1f(P.u.uGain, gain);
      const sun = palmSun(t);
      g.uniform4f(P.u.uSun, sun.dx, sun.dy, sun.len, sun.strength);
      const tw = towerShadow(t, W);
      g.uniform4f(P.u.uTower, tw.left, tw.width, tw.strength, 0);
      g.uniform4f(P.u.uFlock, flock.start, flock.y, flock.dir, flock.start > 0 ? 1 : 0);
      g.uniform4f(P.u.uDusk, duskAt, duskK, duskOnly ? 1 : 0, 0);
      // the Sagrada Família's light, drifting a little with the sun and breathing in the veil of cloud
      g.uniform4f(P.u.uGlass, 34 * Math.sin(t / 61), 46 * Math.sin(t / 87 + 1), 0.6 * (0.85 + 0.15 * Math.sin(t * 0.21) * Math.sin(t * 0.13)), 0.38);
      g.enable(g.SCISSOR_TEST);
      for (const v of list) {
        const y0 = Math.max(0, v.from - bandTop);
        const y1 = Math.min(BH, v.to - bandTop);
        if (y1 <= y0) continue;
        g.scissor(0, Math.floor((BH - y1) * px), cw, Math.ceil((y1 - y0) * px) + 1);
        g.uniform1i(P.u.uMode, v.mode);
        g.uniform4f(P.u.uRange, v.from, v.full, v.end, v.to);
        g.uniform4f(P.u.uCols, 120, v.from - 500, 1000, 460);
        g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
      }
      g.disable(g.SCISSOR_TEST);
    };
    if (here.length) {
      gl!.activeTexture(gl!.TEXTURE0);
      gl!.bindTexture(gl!.TEXTURE_2D, detail);
      gl!.useProgram(airP.p);
      gl!.uniform1i(airP.u.uDetail, 0);
      air(gl!, airP, here, canvas.width, canvas.height);
    }
    if (underMarble.length) {
      gl!.useProgram(airP.p);
      gl!.enable(gl!.BLEND);
      gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);
      air(gl!, airP, underMarble, canvas.width, canvas.height, true);
      gl!.disable(gl!.BLEND);
    }
    const sd = there.length && marble ? sideOn(marble) : null;
    if (sd) {
      const mr = marble!.getBoundingClientRect();
      sd.canvas.style.visibility = '';
      sd.canvas.style.transform = `translate3d(${(-mr.left).toFixed(2)}px,${(bandTop - (mr.top + sy)).toFixed(2)}px,0)`;
      sd.gl.viewport(0, 0, sd.canvas.width, sd.canvas.height);
      sd.gl.clearColor(0, 0, 0, 0);
      sd.gl.clear(sd.gl.COLOR_BUFFER_BIT);
      sd.gl.bindVertexArray(sd.vao);
      air(sd.gl, sd.P, there, sd.canvas.width, sd.canvas.height);
      sd.gl.bindVertexArray(null);
    } else if (side) side.canvas.style.visibility = 'hidden';
    gl!.bindVertexArray(null);
    drawn = { lights: n, photos: np, ms: performance.now() - started, gain, overlays: ovs.map((v) => v.mode).join(','), all: (o.overlays?.() ?? []).map((v) => `${v.mode}:${Math.round(v.from)}-${Math.round(v.to)}`).join(' '), marble: !!marble } as typeof drawn;
  }

  const onScroll = () => request();
  let resizeQ = 0;
  const relayout = () => {
    cancelAnimationFrame(resizeQ);
    resizeQ = requestAnimationFrame(() => {
      size();
      readFrames();
      request();
    });
  };
  const onVis = () => request();
  const onClick = () => requestAnimationFrame(() => request());
  window.addEventListener('click', onClick);
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', relayout);
  document.addEventListener('visibilitychange', onVis);
  rmQuery.addEventListener('change', onVis);
  gov.onChange(() => request());
  const ro = 'ResizeObserver' in window ? new ResizeObserver(relayout) : null;
  ro?.observe(o.scroll);
  size();
  readFrames();
  request();
  // (Florence's canvas and its shader made while the page is idle, not on the first frame Florence comes into view)
  const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  const early = () => {
    const h = o.florenceHost?.();
    const sd = h ? sideOn(h) : null;
    if (sd) sd.canvas.style.visibility = 'hidden';
  };
  if (o.florenceHost) ric ? ric(early, { timeout: 4000 }) : setTimeout(early, 2500);

  return {
    relayout,
    onScreen: () => visible && !still(),
    info: () => ({ canvas: [canvas.width, canvas.height], megapixels: (canvas.width * canvas.height) / 1e6, px, light: [lw, lh], float: floatOk, tier: gov.tier, still: still(), visible, ...drawn }),
    destroy() {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(resizeQ);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', relayout);
      window.removeEventListener('click', onClick);
      document.removeEventListener('visibilitychange', onVis);
      rmQuery.removeEventListener('change', onVis);
      ro?.disconnect();
      o.floats?.drive(false);
      side?.gl.getExtension('WEBGL_lose_context')?.loseContext();
      side?.canvas.remove();
      gl!.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
    },
  };
}
