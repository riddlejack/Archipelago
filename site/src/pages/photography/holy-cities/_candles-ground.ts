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
// Debug: ?ground=off takes it away; ?t=12.5 pins the clock (shared with the candles); ?tier=0..4.

import { governor } from '../../../components/room/governor';
import { lite } from './_titles';
import { DETAIL_FS, LIGHT_FS, MAX_LIGHTS, MAX_PHOTOS, QUAD_VS, STONE_FS } from './_candles-ground-glsl';
import type { FloatHandle } from './_candles-lights';
import type { CandlesHandle } from './_candles';

const RENDER_PX = 2.45e6;
const MARGIN = 0.12; // of the window's height, above and below
const PHOTO_OFF = 30;
const GAIN_UNDER_PHOTOS = 0.62;
const STILL_T = 3.7;
/** The hanging candles' light: the peak irradiance of the nearest; scaled by its opacity at rest. */
const FLOAT_I = 0.38;
/** The nave's stands, below the picture. */
const NAVE_I = 0.22;
const ALBEDO: [number, number, number] = [0.3, 0.26, 0.215];
const WARM: [number, number, number] = [1.0, 0.5, 0.17];
const DEEP: [number, number, number] = [0.85, 0.27, 0.06];
const SMOKE_C: [number, number, number] = [0.42, 0.25, 0.14];

export interface GroundOptions {
  scroll: HTMLElement; // the room's column (.scroll): the canvas is its first child, under every section
  photos: () => HTMLElement[]; // the photographs' frames in the stretch
  floats: FloatHandle | null;
  nave: CandlesHandle | null;
  /** document px: the ground at full above `from`, gone below `to` */
  fade: () => { from: number; to: number };
}
export interface GroundHandle {
  relayout(): void;
  onScreen(): boolean;
  info(): Record<string, unknown>;
  destroy(): void;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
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
  let detailP: ReturnType<typeof program>, lightP: ReturnType<typeof program>, stoneP: ReturnType<typeof program>;
  try {
    detailP = program(gl, QUAD_VS, DETAIL_FS);
    lightP = program(gl, QUAD_VS, LIGHT_FS);
    stoneP = program(gl, QUAD_VS, STONE_FS);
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
  function readFrames() {
    const y = window.scrollY;
    frames = o.photos().map((el) => {
      const r = el.getBoundingClientRect();
      return { el, top: r.top + y - 60, bottom: r.bottom + y + 60 };
    });
  }

  // ---- the loop
  const t0 = performance.now();
  const clock = () => (pinT !== null ? pinT : (performance.now() - t0) / 1000);
  const still = () => rmQuery.matches || gov.tier >= 4 || lite();
  let raf = 0;
  let visible = false;
  let lastDraw = 0;
  let drawn = { lights: 0, photos: 0, ms: 0, gain: 1 };
  const uL = new Float32Array(MAX_LIGHTS * 4);
  const uLs = new Float32Array(MAX_LIGHTS * 4);
  const uP = new Float32Array(MAX_PHOTOS * 4);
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
    visible = !document.hidden && sy < fade.to && bandTop + BH > 0;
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
    type Lt = { x: number; y: number; z: number; I: number; smoke: number; sway: number; seed: number };
    const ls: Lt[] = [];
    const reach = (z: number) => 5 * z + 40;
    let kindling = false; // a candle the visitor lit is still coming up: draw again, even when the clock is still
    if (o.floats) {
      for (const e of o.floats.entries()) {
        // its distance from the wall, px; a candle the visitor lights stands close to the stone, so its light is plain to see
        const z = e.born >= 0 ? 34 : 22 + 78 * Math.pow(1 - e.depth, 1.3);
        const f = flicker(t, e.seed, e.x);
        const kindle = e.born < 0 ? 1 : smooth(0, 1000, now - e.born);
        if (kindle < 1) kindling = true;
        const I = FLOAT_I * (e.a / 0.8) * Math.pow(42 / z, 1.3) * f.k * kindle * e.shown;
        const yb = e.yDoc - bandTop;
        // the flame on the page flickers with its light
        const onPage = yb > -120 && yb < BH + 120;
        if (onPage) {
          e.flame.style.opacity = isStill ? '' : (0.55 + 0.45 * f.k).toFixed(3);
          e.flame.style.transform = isStill ? '' : `translate3d(${(0.35 * f.sway).toFixed(2)}px,0,0)`;
        }
        if (I < 0.003) continue;
        if (yb < -reach(z) || yb > BH + reach(z) + 700) continue; // (smoke reaches 700 px above a flame)
        ls.push({ x: e.x, y: yb, z, I, smoke: e.seed < 0.4 ? 1 : 0, sway: f.sway, seed: e.seed });
      }
    }
    let mask = [-1e9, -1e9, -1e9, -1e9];
    if (o.nave?.geometry) {
      const g = o.nave.geometry();
      const foot = g.top + g.height;
      mask = [g.top + 0.3 * g.fadeTop, g.top + 1.1 * g.fadeTop, foot - 1.5 * g.fadeFoot, foot + 0.15 * g.fadeFoot];
      for (const e of o.nave.emitters?.() ?? []) {
        const w = smooth(foot - 1.7 * g.fadeFoot, foot - 0.6 * g.fadeFoot, e.yDoc);
        if (w <= 0.01) continue;
        const f = flicker(t, (e.x * 0.0137) % 1, e.x);
        const yb = foot - 0.55 * g.fadeFoot - bandTop;
        if (yb < -800 || yb > BH + 800) continue;
        ls.push({ x: e.x, y: yb, z: 120, I: NAVE_I * e.I * w * f.k, smoke: 0, sway: f.sway, seed: 0 });
      }
    }
    if (kindling) request();
    ls.sort((a, b) => b.I - a.I);
    const n = Math.min(MAX_LIGHTS, ls.length);
    for (let i = 0; i < n; i++) {
      const l = ls[i];
      uL.set([l.x, l.y, l.z, l.I], i * 4);
      uLs.set([l.smoke, l.sway, l.seed, 0], i * 4);
    }
    // the photographs on or near the band, where they are now (with any arrival transform)
    let np = 0;
    let share = 0;
    for (const f of frames) {
      if (f.bottom < bandTop || f.top > bandTop + BH || np >= MAX_PHOTOS) continue;
      const r = f.el.getBoundingClientRect();
      const top = r.top + sy - bandTop;
      uP.set([(r.left + r.right) / 2, top + r.height / 2, r.width / 2, r.height / 2], np * 4);
      np++;
      const vis = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0)) * Math.max(0, Math.min(r.right, W) - Math.max(r.left, 0));
      share += vis / (W * vh);
    }
    const gain = 1 - (1 - GAIN_UNDER_PHOTOS) * smooth(0.15, 0.6, share);

    // ---- pass 1: the light, at half resolution
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, lightFb);
    gl!.viewport(0, 0, lw, lh);
    gl!.disable(gl!.BLEND);
    gl!.useProgram(lightP.p);
    gl!.uniform2f(lightP.u.uSize, W, BH);
    gl!.uniform2f(lightP.u.uBand, bandTop, t);
    gl!.uniform4fv(lightP.u.uL, uL);
    gl!.uniform4fv(lightP.u.uLs, uLs);
    gl!.uniform1i(lightP.u.uN, n);
    gl!.uniform4fv(lightP.u.uP, uP);
    gl!.uniform1i(lightP.u.uNP, np);
    gl!.uniform1f(lightP.u.uOff, PHOTO_OFF);
    gl!.uniform1f(lightP.u.uAmbient, 0.0015);
    gl!.uniform1f(lightP.u.uSmoke, 0.22);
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
    gl!.uniform3fv(stoneP.u.uWarm, WARM);
    gl!.uniform3fv(stoneP.u.uDeep, DEEP);
    gl!.uniform3fv(stoneP.u.uAlbedo, ALBEDO);
    gl!.uniform3fv(stoneP.u.uSmokeC, SMOKE_C);
    gl!.uniform1f(stoneP.u.uExpo, 1.0);
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
    gl!.bindVertexArray(null);
    drawn = { lights: n, photos: np, ms: performance.now() - started, gain };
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
      gl!.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
    },
  };
}
