// The sage under the ride's rows (October 7, 2026, after Jack's first look at the studies: a ground under photographs
// is a surface that rides the page with them, quiet and a little opaque, like the Holy Cities wall that travels with the photographs; a held vista under the rows read as a backdrop the photographs sit on).
//
// - The material: the sagebrush standing on bare ground either side of the path in Jack's DSC_8047, quilted into one
//   sharp plate with no repeat inside it (pipeline/wyoming_sage.py, brush.webp; Efros and Freeman's image quilting:
//   patches joined along the cheapest cut, never blended), laid on the page at one plate pixel per device pixel on a
//   2x screen: the brush at a few feet, as from the saddle looking down beside the trail. It is anchored to the page
//   and scrolls with the photographs; beyond the plate it repeats mirrored. Nothing is cross-faded: bushes stand on
//   the photograph's own earth.
// - Quiet: lower contrast and saturation than the plate (its shadows kept), a touch paler along every photograph's
//   edge (VEIL_EDGE), and paler under the rail's words only as far as their ink needs (VEIL_WORDS).
// - The brush itself moves, and nothing else: in the gusts of the hour's modelled wind (ERA5 at the gate, for the
//   photograph the rail names, eased between hours on the ground's own clock) the bushes' tops lean downwind by a
//   couple of pixels, as high as they stand (the plate's height channel: the ground and the trunks' feet never move),
//   and a fine dust lifts off the bare earth in the gusts and drifts downwind. No layer slides over still brush.
// - No pointer response (Jack, October 6: the lean under the pointer felt off to him).
// - The run: from the foot of the vista passage (_sage.ts, slot `vista`) to the top of the water part; it comes in
//   over the vista's foot and goes out to the room's pale field above the water, both over ENDS of a screen.
// - Cost: one WebGL2 canvas the window's size plus a margin, moved with the page, drawn only in the open ground between
//   the photographs. Governor tiers: device px, 1.5, 1, 30 fps, a still frame. Phones (under 960 px) and reduced
//   motion: the still frame.
// Debug: ?brush=off | still; ?brusht=<s> pins the clock; ?veil=<0..1>. window.__brush.state().
import { governor } from '../../../components/room/governor';
import type { SageHour } from './_sage';

const ASSETS = '/photos/_lab/wyoming/';
/** plate px per CSS px */
const PLATE_K = 2;
/** the pale the surface is veiled toward (sRGB 0..1: the room's day ground), and how far, in the open, along a
 *  photograph (within EDGE_PX of its edge) and under the rail's words */
const PALE = [0.925, 0.915, 0.885] as const;
const VEIL = 0.06;
const VEIL_EDGE = 0.2;
const VEIL_WORDS = 0.8;
const VEIL_PHONE = 0.74;
const EDGE_PX = 120;
/** how far the tops lean in a full gust (plate px), and the share of the 10 m wind at the brush */
const LEAN = 4.5;
const CANOPY = 0.55;
/** how much of a screen the surface takes to come in at its top and to go at its foot */
const ENDS = 0.3;
const MARGIN = 0.1;
const MAX_PH = 24;
const EASE_S = 3.5;
const SETTLE_MS = 450;
const T0 = 40;
const TIERS = [
  { scale: 2, fps: 0, still: false },
  { scale: 1.5, fps: 0, still: false },
  { scale: 1, fps: 0, still: false },
  { scale: 1, fps: 30, still: false },
  { scale: 1, fps: 0, still: true },
];

const VS = `#version 300 es
in vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float;
uniform sampler2D uPlate;
uniform vec2 uPlateSize;
uniform vec2 uRes;
uniform float uScale;
uniform float uPan;          // page y (room px) of the canvas's top
uniform float uT;
uniform vec4 uWind;          // downwind on the page (x, y), gust speed (CSS px/s), strength 0..1
uniform vec4 uPh[${MAX_PH}];
uniform int uNPh;
uniform vec4 uWords;         // the rail's words (page px), or zero
uniform vec4 uRun;           // the surface's top, where it is whole, where it starts to go, its foot (page px)
uniform vec4 uVeil;          // open, along photographs, under words; the edge's reach (px)
uniform vec3 uPale;
uniform vec3 uMid;           // the brush's own middle tone, the pivot of its quieter contrast
out vec4 o;

float hash12(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float sdBox(vec2 p, vec4 r){ vec2 c = 0.5 * (r.xy + r.zw), h = 0.5 * (r.zw - r.xy); vec2 d = abs(p - c) - h; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }

void main(){
  vec2 p = vec2(gl_FragCoord.x / uScale, uPan + (uRes.y - gl_FragCoord.y) / uScale);   // page px
  float run = smoothstep(uRun.x, uRun.y, p.y) * (1.0 - smoothstep(uRun.z, uRun.w, p.y));
  if (run <= 0.0){ o = vec4(0.0); return; }
  float dPh = 1e5;
  for (int i = 0; i < ${MAX_PH}; i++){
    if (i >= uNPh) break;
    dPh = min(dPh, sdBox(p, uPh[i]));
  }
  if (dPh < 0.0){ o = vec4(0.0); return; }

  // the wind: gust fronts travelling downwind, broad across the wind, under a slower envelope of trains and lulls
  vec2 d = uWind.xy, nr = vec2(-d.y, d.x);
  float c = uWind.z, t = uT;
  vec2 bf = vec2(dot(p, d), dot(p, nr));
  float g1 = vnoise(vec2((bf.x - c * t) / 260.0, bf.y / 520.0));
  float g2 = vnoise(vec2((bf.x - 0.85 * c * t) / 150.0 + 3.1, bf.y / 300.0 + 1.7));
  float env = vnoise(vec2((bf.x - 0.9 * c * t) / 1400.0 + 5.3, bf.y / 2600.0 + 2.2));
  float G = smoothstep(0.4, 0.85, 0.55 * g1 + 0.45 * g2) * (0.3 + 0.7 * smoothstep(0.3, 0.72, env)) * uWind.w;
  // (the leaves never quite stop: a slow small sway under the gusts)
  float sway = (vnoise(vec2(p.x / 90.0 + t * 0.35, p.y / 90.0)) - 0.5) * 0.6;

  // the plate, mirrored beyond its edges; the brush's tops sampled where the leaning bush now stands
  vec2 tc = p * ${PLATE_K.toFixed(1)};
  float h0 = texture(uPlate, tc / uPlateSize).a;
  vec2 L = (d * G * ${LEAN.toFixed(2)} + vec2(sway, 0.0)) * h0 * h0;
  vec4 s = texture(uPlate, (tc - L) / uPlateSize);
  vec3 col = s.rgb;

  // dust off the bare earth in the gusts: fine motes carried downwind, each lifting, drifting and settling
  float bare = 1.0 - smoothstep(0.25, 0.5, h0);
  vec2 dp = vec2(bf.x - 1.3 * c * t, bf.y) / 7.0;
  vec2 cell = floor(dp);
  float life = fract(hash12(cell) * 7.0 + t * 0.25);
  vec2 at = vec2(hash12(cell + 3.1), hash12(cell + 7.7));
  float mote = smoothstep(0.42, 0.0, length(fract(dp) - at)) * step(0.82, hash12(cell + 11.0));
  col = mix(col, vec3(0.86, 0.82, 0.74), mote * sin(life * 3.14159) * smoothstep(0.45, 0.9, G) * bare * 0.7);

  // quiet: the veil, more along the photographs and under the rail's words
  float v = uVeil.x + (uVeil.y - uVeil.x) * (1.0 - smoothstep(0.0, uVeil.w, dPh));
  if (uWords.z > uWords.x){
    float dw = sdBox(p, uWords);
    v = max(v, uVeil.z * (1.0 - smoothstep(0.0, 150.0, dw)));
  }
  // quiet is lower contrast and lower saturation, not lighter: the brush keeps its own shadows; it pales toward the
  // room's ground only as far as the words over it need
  float g = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(g), col, 0.85);
  col = uMid + (col - uMid) * 0.88;
  col = mix(col, uPale, v);
  o = vec4(col * run, run);
}`;

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function mountBrush(o: { room: HTMLElement; hours: Record<string, SageHour>; times: Record<string, number>; fromSel: string; toSel: string }): void {
  const qs = new URLSearchParams(location.search);
  const qv = qs.get('brush') ?? '';
  if (qv === 'off') return;
  const pinT = qs.get('brusht') != null ? parseFloat(qs.get('brusht')!) : null;
  const veilQ = qs.get('veil') != null ? parseFloat(qs.get('veil')!) : null;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const room = o.room;

  const canvas = document.createElement('canvas');
  canvas.className = 'wy-brush';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;top:0;left:0;z-index:0;display:block;pointer-events:none;will-change:transform;visibility:hidden';
  canvas.width = canvas.height = 1;
  const glx = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!glx) return;
  const gl: WebGL2RenderingContext = glx;
  const field = room.querySelector('.wy-field');
  if (field) field.after(canvas);
  else (room.querySelector('.room-rise') ?? room.firstElementChild)?.after(canvas);

  const gov = governor();
  let tier = gov.tier;
  let dead = false;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    dead = true;
    canvas.style.visibility = 'hidden';
  });

  const vs = gl.createShader(gl.VERTEX_SHADER)!;
  gl.shaderSource(vs, VS);
  gl.compileShader(vs);
  const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
  gl.shaderSource(fs, FS);
  gl.compileShader(fs);
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.bindAttribLocation(prog, 0, 'aPos');
  gl.linkProgram(prog);
  let linked: boolean | null = null;
  const checkLinked = () => {
    if (linked !== null) return linked;
    linked = !!gl.getProgramParameter(prog, gl.LINK_STATUS);
    if (!linked) console.error('brush: shader', gl.getProgramInfoLog(prog), gl.getShaderInfoLog(fs));
    return linked;
  };
  const locs = new Map<string, WebGLUniformLocation | null>();
  const U = (n: string) => {
    if (!locs.has(n)) locs.set(n, gl.getUniformLocation(prog, n));
    return locs.get(n)!;
  };
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  // ---- the plate, after first paint
  let plate: WebGLTexture | null = null;
  let plateSize: [number, number] = [1, 1];
  const start = async () => {
    try {
      const img = new Image();
      img.decoding = 'async';
      img.src = ASSETS + 'brush.webp';
      await img.decode();
      const bmp = await createImageBitmap(img, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
      plateSize = [bmp.width, bmp.height];
      bmp.close();
      plate = tex;
      kick();
    } catch (err) {
      console.error('brush: plate', err);
      dead = true;
    }
  };
  type Idle = (f: () => void, o?: { timeout: number }) => number;
  const ric: Idle = (window as unknown as { requestIdleCallback?: Idle }).requestIdleCallback?.bind(window) ?? ((f) => window.setTimeout(f, 200));
  if (document.readyState === 'complete') ric(() => void start(), { timeout: 1200 });
  else window.addEventListener('load', () => ric(() => void start(), { timeout: 1200 }), { once: true });

  // ---- layout (page px from the room's top), on layout changes only
  let W = 1;
  let VH = 1;
  let CH = 1;
  let roomTop = 0;
  let roomLeft = 0;
  let scale = 1;
  let run: [number, number, number, number] = [0, 0, 0, 0];
  let photos: Box[] = [];
  let words: Box | null = null;
  let desk = true;
  const isStill = () => reduced || !desk || tier >= 4 || qv === 'still';
  const size = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    scale = Math.min(dpr, TIERS[Math.min(4, Math.max(0, tier))].scale);
    if (!desk) scale = Math.min(scale, 1.5);
    const cw = Math.max(1, Math.round(W * scale));
    const ch = Math.max(1, Math.round(CH * scale));
    canvas.style.width = `${W}px`;
    canvas.style.height = `${CH}px`;
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    scale = cw / W;
  };
  const measure = () => {
    const Y = window.scrollY;
    desk = matchMedia('(min-width: 960px)').matches;
    const rr = room.getBoundingClientRect();
    roomLeft = rr.left;
    roomTop = rr.top + Y;
    W = Math.round(rr.width);
    VH = window.innerHeight;
    CH = Math.round(VH * (1 + 2 * MARGIN));
    const doc = (el: Element): Box => {
      const r = el.getBoundingClientRect();
      return { x0: r.left - roomLeft, y0: r.top + Y - roomTop, x1: r.right - roomLeft, y1: r.bottom + Y - roomTop };
    };
    const from = room.querySelector(o.fromSel);
    const to = room.querySelector(o.toSel);
    const top = from ? doc(from).y1 - ENDS * VH : 0;
    const foot = to ? doc(to).y0 : 1e7;
    run = [top, top + ENDS * VH, foot - ENDS * VH * 1.4, foot];
    const settled = (el: Element): Box => {
      const b = doc(el);
      const a = el.closest('[data-arrive]');
      const tf = a ? getComputedStyle(a).transform : 'none';
      if (tf && tf !== 'none') {
        const ty = new DOMMatrixReadOnly(tf).m42;
        b.y0 -= ty;
        b.y1 -= ty;
      }
      return b;
    };
    photos = [...room.querySelectorAll('.scroll .photo__frame, .scroll video')].map(settled).filter((b) => b.x1 - b.x0 > 8 && b.y1 - b.y0 > 8 && b.y1 > run[0] && b.y0 < run[3]);
    // the rail's words, as one box in the window (the rail is pinned on a desk window)
    const inner = room.querySelector<HTMLElement>('.rail__inner');
    words = null;
    if (inner && desk) {
      const kids = [...inner.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width > 2 && r.height > 2);
      if (kids.length) words = { x0: Math.min(...kids.map((r) => r.left)) - roomLeft, y0: Math.min(...kids.map((r) => r.top)), x1: Math.max(...kids.map((r) => r.right)) - roomLeft, y1: Math.max(...kids.map((r) => r.bottom)) };
    }
    size();
  };

  // ---- the hour's wind, from the photograph the rail names (settled a moment), eased on the ground's own clock
  const hourOf = (id: string | undefined) => (id ? o.hours[id] : undefined);
  const windVec = (h: SageHour) => {
    // the page is the ground seen from above with the range to the west at its top: a wind from the north-west
    // blows down the page and to the right
    const to = ((h.from + 180) * Math.PI) / 180;
    const mps = h.kph / 3.6;
    return { x: Math.sin(to), y: Math.cos(to), speed: Math.max(40, mps * CANOPY * 70), strength: Math.min(1, 0.3 + mps / 4.5) };
  };
  let wind = windVec(hourOf(room.dataset.active) ?? Object.values(o.hours)[0]);
  let target = wind;
  let settle = 0;
  new MutationObserver(() => {
    clearTimeout(settle);
    settle = window.setTimeout(() => {
      const h = hourOf(room.dataset.active);
      if (h) {
        target = windVec(h);
        kick();
      }
      measureWords();
    }, SETTLE_MS);
  }).observe(room, { attributes: true, attributeFilter: ['data-active'] });
  const measureWords = () => {
    const inner = room.querySelector<HTMLElement>('.rail__inner');
    if (!inner || !desk) return;
    const kids = [...inner.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width > 2 && r.height > 2);
    if (kids.length) words = { x0: Math.min(...kids.map((r) => r.left)) - roomLeft, y0: Math.min(...kids.map((r) => r.top)), x1: Math.max(...kids.map((r) => r.right)) - roomLeft, y1: Math.max(...kids.map((r) => r.bottom)) };
  };

  // ---- the open ground in the window: the canvas's rows less the photographs, as boxes (page px)
  const rects: number[] = [];
  const openGround = (y0: number, y1: number) => {
    rects.length = 0;
    const ph = photos.filter((b) => b.y1 > y0 && b.y0 < y1);
    const ys = [y0, y1];
    for (const b of ph) {
      if (b.y0 + 1 > y0 && b.y0 + 1 < y1) ys.push(b.y0 + 1);
      if (b.y1 - 1 > y0 && b.y1 - 1 < y1) ys.push(b.y1 - 1);
    }
    ys.sort((a, b) => a - b);
    for (let i = 0; i + 1 < ys.length; i++) {
      const ya = ys[i];
      const yb = ys[i + 1];
      if (yb - ya < 0.01) continue;
      const row = ph.filter((b) => b.y0 + 1 <= ya && b.y1 - 1 >= yb).sort((a, b) => a.x0 - b.x0);
      let x = 0;
      for (const b of row) {
        if (b.x0 + 1 > x) rects.push(x, ya, b.x0 + 1, yb);
        x = Math.max(x, b.x1 - 1);
      }
      if (x < W) rects.push(x, ya, W, yb);
    }
  };

  const phU = new Float32Array(MAX_PH * 4);
  let t = pinT ?? T0;
  let drawn = 0;
  let gpuMs = 0;
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  let query: WebGLQuery | null = null;
  const render = (pan: number, still: boolean) => {
    if (!plate) return false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, plate);
    gl.uniform1i(U('uPlate'), 0);
    gl.uniform2f(U('uPlateSize'), ...plateSize);
    gl.uniform2f(U('uRes'), canvas.width, canvas.height);
    gl.uniform1f(U('uScale'), scale);
    gl.uniform1f(U('uPan'), pan);
    gl.uniform1f(U('uT'), t);
    gl.uniform4f(U('uWind'), wind.x, wind.y, wind.speed, still ? 0 : wind.strength);
    let n = 0;
    phU.fill(0);
    for (const b of photos) {
      if (b.y1 < pan - 200 || b.y0 > pan + CH + 200 || n >= MAX_PH) continue;
      phU.set([b.x0, b.y0, b.x1, b.y1], n * 4);
      n++;
    }
    gl.uniform4fv(U('uPh[0]'), phU);
    gl.uniform1i(U('uNPh'), n);
    const sy = window.scrollY - roomTop;
    if (words) gl.uniform4f(U('uWords'), words.x0, words.y0 + sy, words.x1, words.y1 + sy);
    else gl.uniform4f(U('uWords'), 0, 0, 0, 0);
    gl.uniform4f(U('uRun'), ...run);
    // (on a phone the captions lie on the ground between the photographs: the brush goes quiet under all of it)
    const v = veilQ ?? (desk ? VEIL : VEIL_PHONE);
    gl.uniform4f(U('uVeil'), v, Math.max(v, desk ? VEIL_EDGE : VEIL_PHONE), VEIL_WORDS, EDGE_PX);
    gl.uniform3f(U('uPale'), ...PALE);
    gl.uniform3f(U('uMid'), 0.52, 0.51, 0.47);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    openGround(Math.max(pan, run[0]), Math.min(pan + CH, run[3]));
    gl.enable(gl.SCISSOR_TEST);
    for (let i = 0; i < rects.length; i += 4) {
      const sx = Math.floor(rects[i] * scale);
      const ex = Math.ceil(rects[i + 2] * scale);
      const syT = Math.floor((rects[i + 1] - pan) * scale);
      const eyT = Math.ceil((rects[i + 3] - pan) * scale);
      if (ex <= sx || eyT <= syT) continue;
      gl.scissor(sx, canvas.height - eyT, ex - sx, eyT - syT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.SCISSOR_TEST);
    drawn++;
    return true;
  };

  let raf = 0;
  let last = 0;
  let lastDraw = 0;
  let lastKey = '';
  let lastTy = NaN;
  let shown = false;
  function frame(now: number) {
    raf = 0;
    if (dead || document.hidden) {
      last = 0;
      return;
    }
    if (!checkLinked()) return;
    const sy = window.scrollY - roomTop;
    const m = MARGIN * VH;
    const on = sy + VH + m > run[0] && sy - m < run[3];
    // over the brush, the rail's secondary words take deeper inks (_Wyoming.astro)
    const under = sy + VH * 0.5 > run[1] && sy + VH * 0.3 < run[2];
    const flag = under ? 'on' : 'off';
    if (room.dataset.brush !== flag) room.dataset.brush = flag;
    if (!on) {
      if (shown) {
        shown = false;
        canvas.style.visibility = 'hidden';
      }
      last = 0;
      lastKey = '';
      return;
    }
    const still = isStill();
    const pan = Math.round(Math.max(0, sy - m));
    if (pan !== lastTy) {
      lastTy = pan;
      canvas.style.transform = `translate3d(0, ${pan}px, 0)`;
    }
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    const running = !still && pinT == null;
    if (running) {
      t += dt;
      if (gov.forced === null && dt < 0.1) gov.frame(dt * 1000, now);
    }
    if (target !== wind) {
      const e = Math.min(1, (dt / EASE_S) * 2.2);
      const mix = (a: number, b: number) => a + (b - a) * e;
      const nx = mix(wind.x, target.x);
      const ny = mix(wind.y, target.y);
      const nl = Math.hypot(nx, ny) || 1;
      wind = { x: nx / nl, y: ny / nl, speed: mix(wind.speed, target.speed), strength: mix(wind.strength, target.strength) };
      if (Math.abs(wind.speed - target.speed) < 0.5 && Math.abs(wind.x - target.x) < 0.002) wind = target;
    }
    const fps = TIERS[Math.min(4, tier)].fps;
    const due = !fps || now - lastDraw >= 1000 / fps - 3;
    const key = `${pan}|${canvas.width}x${canvas.height}|${still}|${plate ? 1 : 0}`;
    if (due && (running || key !== lastKey)) {
      if (timer && !query) {
        query = gl.createQuery();
        gl.beginQuery(timer.TIME_ELAPSED_EXT, query!);
      }
      const ok = render(pan, still);
      if (timer && query) {
        gl.endQuery(timer.TIME_ELAPSED_EXT);
        const qq = query;
        const poll = () => {
          if (gl.getQueryParameter(qq, gl.QUERY_RESULT_AVAILABLE)) {
            gpuMs = gpuMs * 0.8 + (gl.getQueryParameter(qq, gl.QUERY_RESULT) / 1e6) * 0.2;
            gl.deleteQuery(qq);
            query = null;
          } else setTimeout(poll, 4);
        };
        setTimeout(poll, 4);
      }
      if (ok) {
        lastDraw = now;
        lastKey = key;
        if (!shown) {
          shown = true;
          canvas.style.visibility = 'visible';
        }
      }
    }
    if (running || !due) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  function kick() {
    if (!raf && !dead) raf = requestAnimationFrame(frame);
  }

  measure();
  let rz = 0;
  const again = () => {
    clearTimeout(rz);
    rz = window.setTimeout(() => {
      measure();
      lastKey = '';
      kick();
    }, 60);
  };
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(again);
    ro.observe(room);
    const inner = room.querySelector('.rail__inner');
    if (inner) ro.observe(inner);
  }
  window.addEventListener('resize', again);
  window.addEventListener('load', again);
  document.fonts?.ready.then(again);
  window.addEventListener('scroll', kick, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) kick();
  });
  gov.onChange((tr) => {
    if (dead) return;
    tier = tr;
    size();
    lastKey = '';
    kick();
  });
  kick();

  (window as unknown as { __brush: unknown }).__brush = {
    state: () => ({ t, tier, scale, gpuMs, drawn, shown, wind, run, photos: photos.length, words, size: [canvas.width, canvas.height], ready: !!plate }),
  };
}
