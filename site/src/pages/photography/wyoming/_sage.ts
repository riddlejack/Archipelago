// The vista: the Wyoming room's one passage into the sage flat (October 7, 2026, third version). Jack's first look at
// the studies (docs/ideation/2026-10-06-studies-review-1.verbatim.md) ruled a held view under the photographs out (it read as a backdrop the photographs sit on); a view across the flat belongs in a passage, once. So: below
// the drawn Tetons, before the ride's first row, the page opens on the view from the saddle at the ranch across the
// sagebrush flat to the range, full bleed under the rail, held while about two thirds of a screen of scroll passes,
// then it scrolls away like anything else, and the sage under the rows (_brush.ts) takes over from its foot.
//
// - Sky and range: lab/_wyoming-range.ts in its ground mode: the western horizon from the ranch gate from the USGS
//   3DEP elevation model, lit and clouded for the hour of the flat's own photograph (DSC_8454, 4:13 pm, 9 August), so
//   the flat and the range are one light; its air thinned and greyed (`air`) so the range has relief; its
//   instant runs on at DRIFT times real time, so the cloud moves on its own clock.
// - The flat: the sunlit sage hillside in his DSC_8454 (9 August, 4:13 pm; the camera's JPEG), cut along its own
//   crest, laid under the horizon: a view across the sage from the saddle, in the same light as the range (the
//   passage is held at that photograph's hour).
//   It stands still: nothing slides over it (Jack: a moving layer over still brush read as the viewpoint sweeping).
// - The arrival is on the scene's own clock, never on the scroll (Jack dash-scrolls): while the passage comes up the
//   window the view is sky over the range's tops; once it has the window the land rises into view over TILT_S seconds,
//   eased, whatever the scroll does; if the visitor goes back up above it, it sinks again the same way.
// - Its top comes out of the room's pale ground over FADE_VH of the page (a gradient fixed to the page, not the view).
// - Cost: the range at 30 frames a second while on screen, the flat redrawn only when the view moves. Phones (under
//   960 px) and reduced motion: the risen view, still.
// Debug: ?sage=off; the range's own (?t=2025-08-10T14:00 holds its instant); ?air=d,g,a,s; window.__sage.
import { createRange, type Range } from '../../lab/_wyoming-range';

export interface SageHour {
  /** the hour's local time, "2025-08-09T14" */
  hour: string;
  /** the direction the wind blows from, degrees */
  from: number;
  kph: number;
  low: number;
  mid: number;
  high: number;
}

const ASSETS = '/photos/_lab/wyoming/';
/** the horizon risen (a share of the view's height from its top), and sunk below the view */
const HORIZON = 0.6;
const HORIZON_SKY = 1.45;
const TILT_S = 3.2;
/** the view's middle bearing and width, degrees */
const VIEW = { yaw: 268.5, hfov: 46 };
/** the range's air and light (lab/_wyoming-range.ts `air`) */
const AIR = { density: 0.6, grey: 0.2, ambient: 0.7, sun: 1.15 };
const DRIFT = 40;
/** how much of the page its top takes to come out of the pale ground (vh) */
const FADE_VH = 40;

const VS = `#version 300 es
in vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float;
uniform sampler2D uFlat;
uniform vec2 uFlatSize;
uniform vec2 uRes;
uniform float uScale;
uniform float uTop;          // the land's top (CSS px from the view's top)
uniform vec3 uAir;
uniform vec4 uWords;         // the rail's words (CSS px in the view), or zero
uniform vec3 uPale;
out vec4 o;
float sdBox(vec2 p, vec4 r){ vec2 c = 0.5 * (r.xy + r.zw), h = 0.5 * (r.zw - r.xy); vec2 d = abs(p - c) - h; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
void main(){
  vec2 s = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  float H = uRes.y / uScale, W = uRes.x / uScale;
  if (s.y < uTop - 0.05 * (H - uTop)){ o = vec4(0.0); return; }
  // the plate's top row a little above the land's top: the hill's own crest (its alpha) is the edge, so the hill
  // stands against the valley floor the range draws behind it
  float lift = 0.32 * (H - uTop);
  float kf = uFlatSize.y / max(H - uTop + lift, 1.0);
  vec2 tc = vec2(uFlatSize.x * 0.5 + (s.x - W * 0.5) * kf, (s.y - uTop + lift) * kf);
  float px = mod(tc.x, 2.0 * uFlatSize.x);
  tc.x = px < uFlatSize.x ? px : 2.0 * uFlatSize.x - px;
  tc.y = clamp(tc.y, 0.5, uFlatSize.y - 0.5);
  vec4 smp = texture(uFlat, tc / uFlatSize);
  vec3 col = smp.rgb;
  // (a little of the air on the hill's far crest, as in his frame; the edge itself stays sharp)
  float far = 1.0 - smoothstep(0.0, 120.0, s.y - uTop);
  col = mix(col, uAir, 0.18 * far);
  // under the rail's words the flat pales, as far as the dark ink needs
  if (uWords.z > uWords.x) col = mix(col, uPale, 0.5 * (1.0 - smoothstep(0.0, 170.0, sdBox(s, uWords))));
  float a = smp.a;
  o = vec4(col * a, a);
}`;

/** the photograph whose hour the passage holds: DSC_8454, the flat's own frame */
export const VISTA_PHOTO = 'wyoming-20250809-017';

export function mountSage(o: { room: HTMLElement; slot: HTMLElement; instant: number; fadeColor: string }): void {
  const qs = new URLSearchParams(location.search);
  if (qs.get('sage') === 'off') return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const room = o.room;
  const slot = o.slot;

  // the passage's host, the slot's place and height in the room, full width; the view held in it (sticky)
  const host = document.createElement('div');
  host.className = 'wy-vista';
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:absolute;left:0;right:0;top:0;height:0;z-index:0;pointer-events:none';
  const view = document.createElement('div');
  view.style.cssText = 'position:sticky;top:0;height:100vh;width:100%;overflow:hidden';
  const rangeCanvas = document.createElement('canvas');
  rangeCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  canvas.width = canvas.height = 1;
  view.append(rangeCanvas, canvas);
  const fade = document.createElement('div');
  fade.style.cssText = `position:absolute;left:0;right:0;top:0;height:${FADE_VH}vh;z-index:1;background:linear-gradient(to bottom, ${o.fadeColor} 0%, ${o.fadeColor} 12%, transparent 100%)`;
  host.append(view, fade);
  const field = room.querySelector('.wy-field');
  if (field) field.after(host);
  else (room.querySelector('.room-rise') ?? room.firstElementChild)?.after(host);

  const desk = () => matchMedia('(min-width: 960px)').matches;
  const still = () => reduced || !desk();
  const airQ = (qs.get('air') ?? '').split(',').map(Number);
  const air = { density: airQ[0] || AIR.density, grey: Number.isFinite(airQ[1]) ? airQ[1] : AIR.grey, ambient: airQ[2] || AIR.ambient, sun: airQ[3] || AIR.sun };
  const rangeOpts = { mode: 'ground' as const, horizon: still() ? HORIZON : HORIZON_SKY, yaw: VIEW.yaw, hfov: VIEW.hfov, land: 'soft' as const, finder: false, pull: false, drift: DRIFT, fps: 30, inkTarget: view, air };
  const range: Range = createRange(rangeCanvas, rangeOpts);
  range.setInstant(o.instant);

  // ---- the flat's canvas
  const glx = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, stencil: false });
  if (!glx) return;
  const gl: WebGL2RenderingContext = glx;
  const sh = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.bindAttribLocation(prog, 0, 'aPos');
  gl.linkProgram(prog);
  const U = (n: string) => gl.getUniformLocation(prog, n);
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  let flat: WebGLTexture | null = null;
  let flatSize: [number, number] = [1, 1];
  const start = async () => {
    const img = new Image();
    img.decoding = 'async';
    img.src = ASSETS + 'flat.webp';
    await img.decode();
    const bmp = await createImageBitmap(img, { colorSpaceConversion: 'none' });
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    flatSize = [bmp.width, bmp.height];
    bmp.close();
    flat = tex;
    lastTop = -1;
    kick();
  };
  type Idle = (f: () => void, o?: { timeout: number }) => number;
  const ric: Idle = (window as unknown as { requestIdleCallback?: Idle }).requestIdleCallback?.bind(window) ?? ((f) => window.setTimeout(f, 200));
  if (document.readyState === 'complete') ric(() => void start().catch((e) => console.error('vista:', e)), { timeout: 1200 });
  else window.addEventListener('load', () => ric(() => void start().catch((e) => console.error('vista:', e)), { timeout: 1200 }), { once: true });

  let scale = 1;
  let lastTop = -1;
  let wordsInView: [number, number, number, number] = [0, 0, 0, 0];
  const drawFlat = () => {
    if (!flat) return;
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.max(1, Math.round(r.width * dpr));
    const ch = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    scale = cw / Math.max(1, r.width);
    const lay = range.layout();
    gl.viewport(0, 0, cw, ch);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, flat);
    gl.uniform1i(U('uFlat'), 0);
    gl.uniform2f(U('uFlatSize'), ...flatSize);
    gl.uniform2f(U('uRes'), cw, ch);
    gl.uniform1f(U('uScale'), scale);
    gl.uniform1f(U('uTop'), Math.max(lay.horizonY, lay.landTopY));
    gl.uniform3f(U('uAir'), 0.62, 0.66, 0.66);
    gl.uniform4f(U('uWords'), ...wordsInView);
    gl.uniform3f(U('uPale'), 0.925, 0.915, 0.885);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  // ---- place the host on the slot (layout changes only)
  let slotTop = 0;
  let slotH = 0;
  const measure = () => {
    const rr = room.getBoundingClientRect();
    const sr = slot.getBoundingClientRect();
    slotTop = sr.top - rr.top;
    slotH = sr.height;
    host.style.top = `${slotTop}px`;
    host.style.height = `${slotH}px`;
    lastTop = -1;
    kick();
  };

  // ---- the frame: the tilt on its own clock, the rail's words calmed, the flat redrawn when the land moves
  let tilt = { from: rangeOpts.horizon, to: rangeOpts.horizon, start: 0 };
  let raf = 0;
  let calmOn = false;
  function frame(now: number) {
    raf = 0;
    const rr = room.getBoundingClientRect();
    const top = rr.top + slotTop; // the slot's top in the window
    const vh = window.innerHeight;
    const visible = top < vh && top + slotH > 0;
    const flag = visible && top < vh * 0.5 ? 'on' : 'off';
    if (room.dataset.sage !== flag) room.dataset.sage = flag;
    if (!visible) {
      if (calmOn) {
        range.setCalm(0, null);
        calmOn = false;
      }
      return;
    }
    // risen once the view has the window; sunk while it is still coming up from below the window's middle
    let want = tilt.to;
    if (top <= vh * 0.02) want = HORIZON;
    else if (top > vh * 0.45) want = HORIZON_SKY;
    if (still()) want = HORIZON;
    if (want !== tilt.to) tilt = { from: rangeOpts.horizon, to: want, start: now };
    const k = still() || !tilt.start ? 1 : Math.min(1, (now - tilt.start) / (TILT_S * 1000));
    const e = k * k * (3 - 2 * k);
    const hz = tilt.from + (tilt.to - tilt.from) * e;
    if (hz !== rangeOpts.horizon) {
      rangeOpts.horizon = hz;
      range.wake();
    }
    // the rail's words: the range goes into its air under them, as far as the dark ink needs
    const inner = room.querySelector<HTMLElement>('.rail__inner');
    const vr = view.getBoundingClientRect();
    if (inner && desk()) {
      const kids = [...inner.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width > 2 && r.height > 2);
      if (kids.length) {
        const x0 = Math.min(...kids.map((r) => r.left));
        const y0 = Math.min(...kids.map((r) => r.top));
        const x1 = Math.max(...kids.map((r) => r.right));
        const y1 = Math.max(...kids.map((r) => r.bottom));
        range.setCalm(0, { x: x0 - vr.left, y: y0 - vr.top, w: x1 - x0, h: y1 - y0, feather: 120, ink: 'dark', haze: 0.75, wear: { dark: true, lum: 0.1 } });
        calmOn = true;
        const wv: [number, number, number, number] = [x0 - vr.left, y0 - vr.top, x1 - vr.left, y1 - vr.top];
        if (wv.some((v, i) => Math.abs(v - wordsInView[i]) > 0.5)) {
          wordsInView = wv;
          lastTop = -1;
        }
      }
    }
    const landTop = Math.round(Math.max(range.layout().horizonY, range.layout().landTopY));
    if (landTop !== lastTop) {
      lastTop = landTop;
      drawFlat();
    }
    if (k < 1) raf = requestAnimationFrame(frame);
  }
  function kick() {
    if (!raf) raf = requestAnimationFrame(frame);
  }
  measure();
  if ('ResizeObserver' in window) new ResizeObserver(() => requestAnimationFrame(measure)).observe(room);
  window.addEventListener('resize', () => requestAnimationFrame(measure));
  window.addEventListener('load', () => requestAnimationFrame(measure));
  window.addEventListener('scroll', kick, { passive: true });

  (window as unknown as { __sage: unknown }).__sage = {
    state: () => ({ horizon: rangeOpts.horizon, tilt, slotTop, slotH, range: range.stats(), layout: range.layout(), flatReady: !!flat }),
  };
}
