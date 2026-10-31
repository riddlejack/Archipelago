// The cloud out of Jerusalem (?cover=cloud: the other version of join-table row 5; the fronds are the default and Jack
// rules between them, docs/ideation/2026-10-07-holy-cities-elevator-rulings.verbatim.md). The morning's overcast
// as a deck the camera goes down through: its first heads rise in front of Jerusalem's stone, it is whole for two
// windows of the page, and its underside goes into wisps on Rome's sky. The record has 99 to 100 percent cloud all
// morning (modelled: ERA5 through Open-Meteo, _palms-wind.json); its shapes are drawn, not recorded.
//
// The bank itself is the Abisko room's whiteout (abisko/_cloud.ts, copied October 7, 2026 as Australia copied it:
// rooms do not import across each other): four layers of fractal noise with domain warping, each shaded by its own
// density as lit from above (a top with clear air over it is lit, cloud with cloud over it is in shade), the far
// ones large, pale and slow, the near one detailed and solid, every one drifting sideways on its own. The noise is
// baked once into a tileable texture and read at several scales and rotations, so the bank is drawn at device
// resolution cheaply and no shape repeats visibly.
//
// Changed for this room:
//   - It stands in the page. Each layer's top line and its underside's line are places on the page (document px),
//     and the canvas is a band laid in .scroll that is moved with the page each frame and drawn for the stretch it
//     covers (as the world's canvas is): the same frame at a scroll position however it was reached.
//   - It has an underside. A layer is cloud between its top (billowing heads) and its foot (a second, lower edge
//     read upside down from another part of the noise, softer and more torn); under the foot is Rome's sky, which is
//     the same deck seen from below, so the wisps go into it without an edge.
//   - It is never a flat white: the inside of the deck keeps a little of its structure and drifts.
//   - Thin parts take the colour of what is behind them: Jerusalem's stone at its head, the sky at its foot.
//
// Mounted by _rome-shaft.ts when the cover is the cloud, and driven by its frame (one scroll read, one clock, so the
// world and the cloud are always of the same frame). Lines: _rome-head.ts.

import type { Head } from './_rome-head';

type RGB = [number, number, number];

interface Look {
  /** noise frequency, cycles per window height */
  freq: number;
  /** greatest opacity */
  alpha: number;
  /** how far (window heights) the heads rise above the valleys between them, and the depth from a head's top to where the cloud is solid */
  amp: number;
  depth: number;
  /** the same for the underside */
  ampU: number;
  depthU: number;
  contrast: number;
  /** softness of the alpha ramp (0 crisp .. 1 very soft) */
  soft: number;
  seed: number;
  /** sideways drift, window heights a second */
  v: number;
  /** its top line under the Old City's last photograph, and its underside's line under the line the cover is whole
   *  to, window heights. The near layer is whole from its top line + 1.34 amp + 0.8 depth to its underside's line -
   *  1.34 ampU - 0.8 depthU: between the two lines _rome-head.ts asks the cover to be whole between. */
  top: number;
  foot: number;
}
// far, far, mid, near (Abisko's four, their heads lower so the deck is whole within four tenths of a window)
const LAYERS: Look[] = [
  { freq: 1.05, alpha: 0.6, amp: 0.11, depth: 0.2, ampU: 0.1, depthU: 0.2, contrast: 1.1, soft: 0.95, seed: 0.13, v: 0.0035, top: 0.105, foot: 0.37 },
  { freq: 1.5, alpha: 0.76, amp: 0.11, depth: 0.18, ampU: 0.1, depthU: 0.18, contrast: 1.25, soft: 0.75, seed: 0.41, v: 0.006, top: 0.115, foot: 0.355 },
  { freq: 2.1, alpha: 0.86, amp: 0.1, depth: 0.15, ampU: 0.09, depthU: 0.15, contrast: 1.35, soft: 0.55, seed: 0.67, v: 0.009, top: 0.13, foot: 0.335 },
  { freq: 2.9, alpha: 1, amp: 0.085, depth: 0.12, ampU: 0.08, depthU: 0.13, contrast: 1.4, soft: 0.45, seed: 0.89, v: 0.013, top: 0.15, foot: 0.31 },
];
/** The band: the window and this share of its height above and below. */
const MARGIN = 0.1;
const RENDER_PX = 12.5e6;
/** The deck's body, its shade, its lit heads; Jerusalem's stone and Rome's sky, which its thin parts take. The body
 *  and the lit heads are the white of rome-first-20250413-009's sky (237,247,255) and a little over; the shade is
 *  the grey of that frame's thicker cloud. */
const DAY: RGB = [238, 242, 247];
const LIT: RGB = [252, 253, 255];
const SHADE: RGB = [176, 187, 203];
const STONE: RGB = [222, 208, 194];
const SKY: RGB = [226, 233, 242];
/** The least luminance the deck paints (its shade), for the rail's inks. */
export const CLOUD_LUM = 0.47;

const VS = `attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

// Periodic gradient noise, so the baked texture tiles (abisko/_cloud.ts).
const BAKE_FS = `precision highp float;
uniform vec2 uSize;
vec2 hash2(vec2 p, float s){
  p = vec2(dot(p, vec2(127.1, 311.7)) + s, dot(p, vec2(269.5, 183.3)) + s * 1.7);
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}
float gnoise(vec2 p, float period, float s){
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 i00 = mod(i, period), i10 = mod(i + vec2(1.0, 0.0), period), i01 = mod(i + vec2(0.0, 1.0), period), i11 = mod(i + vec2(1.0, 1.0), period);
  float a = dot(hash2(i00, s), f);
  float b = dot(hash2(i10, s), f - vec2(1.0, 0.0));
  float c = dot(hash2(i01, s), f - vec2(0.0, 1.0));
  float d = dot(hash2(i11, s), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 uv, float period, float s, int oct){
  float v = 0.0, a = 0.5, tot = 0.0;
  for (int k = 0; k < 7; k++){
    if (k >= oct) break;
    v += a * gnoise(uv * period, period, s + float(k) * 13.1);
    tot += a; a *= 0.52; period *= 2.0;
  }
  return v / tot;
}
float billow(vec2 uv, float period, float s){
  float v = 0.0, a = 0.5, tot = 0.0;
  for (int k = 0; k < 6; k++){
    v += a * abs(gnoise(uv * period, period, s + float(k) * 7.7)) * 2.2;
    tot += a; a *= 0.5; period *= 2.0;
  }
  return v / tot;
}
void main(){
  vec2 uv = gl_FragCoord.xy / uSize;
  float r = fbm(uv, 4.0, 1.0, 7) * 0.9 + 0.5;
  float g = billow(uv, 8.0, 5.0) * 0.95 + 0.02;
  float b = fbm(uv, 2.0, 9.0, 5) * 0.9 + 0.5;
  float a = fbm(uv, 2.0, 17.0, 5) * 0.9 + 0.5;
  gl_FragColor = clamp(vec4(r, g, b, a), 0.0, 1.0);
}`;

const FS = `precision highp float;
uniform vec2 uRes;
uniform float uDpr, uVH, uYOff, uTime;
uniform sampler2D uNoise;
uniform vec4 uA[4]; // the top line (document px), freq, drift (window heights), the underside's line (document px)
uniform vec4 uB[4]; // alpha, amp, depth, contrast
uniform vec4 uC[4]; // soft, seed, the underside's amp, its depth
uniform vec3 uDay, uShade, uLit, uStone, uSky;
uniform vec3 uSpan; // document px: nothing above x; the deck's middle; its last wisp

vec4 T(vec2 p){ return texture2D(uNoise, p); }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

// density at p (x, and depth in from an edge's line, in window heights): abisko/_cloud.ts dens(), with 'body': how
// much of its structure the inside of the deck keeps (Abisko's whiteout keeps none: a field of white)
float dens(vec2 p, float freq, float amp, float depth, float contrast, float seed, float t, float body){
  float h1 = T(vec2(p.x * freq * 0.09 + seed * 0.37, 0.29 + seed * 0.13 + t * 0.0006)).b;
  float h2 = T(vec2(p.x * freq * 0.21 + seed * 0.71, 0.61 + seed * 0.07)).a;
  float heads = smoothstep(0.3, 0.7, h1 * 0.62 + h2 * 0.38);
  heads = heads * heads * (3.0 - 2.0 * heads);
  float mass = T(rot(0.9 + seed) * p * freq * 0.16 + vec2(seed * 0.43, 0.17)).g;
  float rel = p.y - amp * (1.0 - heads) - amp * 0.55 * (0.62 - mass);
  vec2 w = (T(rot(0.4 + seed) * p * freq * 0.11 + vec2(t * 0.0015, seed)).ba - 0.5) * (1.0 / freq);
  vec2 pw = p + w;
  float n1 = T(rot(1.1 + seed) * pw * (freq / 4.0) + vec2(seed * 0.21, t * 0.0009)).r;
  vec4 t2 = T(rot(2.3 + seed) * (pw + w * 0.6) * (freq * 2.2 / 8.0) + vec2(0.37, seed));
  float rim = 1.0 - smoothstep(0.0, depth * 1.2, rel);
  float n2 = mix(t2.r, t2.g, rim);
  float n3 = T(rot(-0.7 + seed) * (pw + w) * (freq * 5.0 / 8.0) + vec2(seed, 0.53)).g;
  float n = n1 * 0.6 + n2 * 0.32 + n3 * 0.08;
  float inner = 1.0 - smoothstep(0.02, depth * 1.5, rel);
  float e = smoothstep(-0.03, depth * 0.8, rel);
  // (deep in the deck the structure can lower the density by a fifth at most: the deck stays whole)
  return e + (n - 0.5) * contrast * 1.5 * (body + (1.0 - body) * inner) * smoothstep(-0.14, 0.04, rel);
}
// a layer's density at a place on the page: the lesser of what its top and its underside give
float deck(vec4 A, vec4 B, vec4 C, vec2 css){
  vec2 pt = vec2(css.x / uVH + A.z, (css.y - A.x) / uVH);
  vec2 pu = vec2(css.x / uVH - A.z * 0.8 + 3.71 + C.y * 5.0, (A.w - css.y) / uVH);
  if (pt.y < -0.16 || pu.y < -0.16) return -1.0;
  float d = dens(pt, A.y, B.y, B.z, B.w, C.y, uTime, 0.2);
  // the underside: looser, more torn (read at a lower frequency, with more of its structure)
  if (pu.y < C.z + C.w * 2.4) d = min(d, dens(pu, A.y * 0.8, C.z, C.w, B.w * 1.25, C.y + 0.31, uTime, 0.2));
  return d;
}
vec4 layer(vec4 A, vec4 B, vec4 C, vec2 css, float hash){
  float d = deck(A, B, C, css);
  if (d < 0.0) return vec4(0.0);
  float lo = 0.5 - 0.45 * C.x, hi = 0.5 + 0.45 * C.x;
  float al = smoothstep(lo, hi, d + (hash - 0.5) * 0.01);
  if (al <= 0.0) return vec4(0.0);
  // light from above: clear air over a point lights it, cloud over it shades it
  float du = deck(A, B, C, css - vec2(0.0, 0.06 / A.y * 2.0 * uVH));
  float lit = clamp(0.56 + (d - max(du, 0.0)) * 1.25, 0.0, 1.0);
  vec3 c = lit < 0.56 ? mix(uShade, uDay, lit / 0.56) : mix(uDay, uLit, (lit - 0.56) / 0.44);
  // toward its underside the deck greys to the sky that is under it (the same deck, seen from below): its last
  // wisps are of that sky's own tone, a little deeper where they are thick
  float under = smoothstep(A.w - 0.8 * uVH, A.w - 0.04 * uVH, css.y);
  c = mix(c, uSky * (0.99 - 0.05 * (1.0 - lit)), under * 0.92);
  // its thin parts and its shade take what is behind them: the stone at the deck's head, the sky at its foot
  vec3 behind = mix(uStone, uSky, smoothstep(uSpan.y - 0.2 * uVH, uSpan.y + 0.2 * uVH, css.y));
  c = mix(c, behind, 0.3 * (1.0 - al) * (1.0 - al) + 0.07 * (1.0 - lit));
  al *= B.x;
  return vec4(c * al, al);
}

void main(){
  vec2 css = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr + vec2(0.0, uYOff);
  if (css.y < uSpan.x || css.y > uSpan.z) { gl_FragColor = vec4(0.0); return; }
  float hash = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  vec4 front = layer(uA[3], uB[3], uC[3], css, hash);
  vec4 o = front;
  if (front.a < 0.999) {
    vec4 l2 = layer(uA[2], uB[2], uC[2], css, hash);
    vec4 l1 = l2.a < 0.999 ? layer(uA[1], uB[1], uC[1], css, hash) : vec4(0.0);
    vec4 l0 = (l2.a < 0.999 && l1.a < 0.999) ? layer(uA[0], uB[0], uC[0], css, hash) : vec4(0.0);
    vec4 acc = l0;
    acc = l1 + acc * (1.0 - l1.a);
    acc = l2 + acc * (1.0 - l2.a);
    o = front + acc * (1.0 - front.a);
  }
  o.rgb += (hash - 0.5) / 255.0 * o.a;
  gl_FragColor = o;
}`;

export interface RomeCloud {
  /** Measure for the page as laid out: the head's lines, the window, where .scroll stands. */
  layout(head: Head, W: number, scrollTop: number, scrollLeft: number): void;
  /** Draw for this scroll position and clock; returns whether any of it is near the screen. */
  frame(sy: number, vh: number, t: number, still: boolean, tier: number): boolean;
  /** Whether a scroll position has any of it in the window (and so its clock is worth a frame). */
  onScreen(sy: number, vh: number): boolean;
  info(): Record<string, unknown>;
  destroy(): void;
}

/** Mount the cloud in the page: `before` is the element it is laid in front of in .scroll (over the world's canvas). */
export function mountRomeCloud(scroll: HTMLElement, before: Element | null): RomeCloud | null {
  const holder = document.createElement('div');
  holder.setAttribute('aria-hidden', 'true');
  holder.dataset.hcCloud = '';
  holder.style.cssText = 'position:absolute;left:0;top:0;z-index:0;pointer-events:none;will-change:transform;visibility:hidden';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block';
  holder.appendChild(canvas);
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false }) as WebGLRenderingContext | null;
  if (!gl) return null;
  const sh = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`rome cloud shader: ${gl.getShaderInfoLog(s)}`);
    return s;
  };
  const program = (fs: string) => {
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`rome cloud program: ${gl.getProgramInfoLog(p)}`);
    return p;
  };
  let prog: WebGLProgram;
  let noise: WebGLTexture;
  const loc: Record<string, WebGLUniformLocation | null> = {};
  try {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    // bake the noise once
    const N = 1024;
    const bake = program(BAKE_FS);
    noise = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, noise);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, noise, 0);
    gl.viewport(0, 0, N, N);
    gl.useProgram(bake);
    gl.uniform2f(gl.getUniformLocation(bake, 'uSize'), N, N);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    gl.deleteProgram(bake);
    prog = program(FS);
    for (const u of ['uRes', 'uDpr', 'uVH', 'uYOff', 'uTime', 'uNoise', 'uA', 'uB', 'uC', 'uDay', 'uShade', 'uLit', 'uStone', 'uSky', 'uSpan']) loc[u] = gl.getUniformLocation(prog, u);
    // (the first draw builds the graphics card's pipeline: spend that now, on one pixel)
    canvas.width = canvas.height = 1;
    gl.viewport(0, 0, 1, 1);
    gl.useProgram(prog);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  } catch (err) {
    console.error('holy cities: the cloud did not mount', err);
    return null;
  }
  scroll.insertBefore(holder, before);

  let head: Head | null = null;
  let W = 1;
  let BH = 1;
  let px = 1;
  let scrollTop = 0;
  let lastKey = '';
  let lastDraw = 0;
  let drawMs = 0;
  let shown = false;
  /** the deck's reach down the page: its first heads to its last wisp (with what the heads rise over their lines) */
  const span = (): [number, number] => (head ? [head.oc + 0.045 * head.vh, head.c1] : [0, 0]);
  const onScreen = (sy: number, vh: number) => { const [a, b] = span(); return b > a && sy + vh > a && sy < b; };

  return {
    layout(h, w, top, left) {
      head = h;
      W = w;
      scrollTop = top;
      holder.style.left = `${-left}px`;
      lastKey = '';
    },
    onScreen,
    frame(sy, vh, t, still, tier) {
      if (!head) return false;
      const [a, b] = span();
      BH = Math.round(vh * (1 + 2 * MARGIN));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      // governor.ts layerDpr('cloud'): the bank at one pixel per CSS pixel from tier 1
      px = Math.min(tier >= 1 ? Math.min(dpr, 1) : dpr, Math.sqrt(RENDER_PX / Math.max(1, W * BH)));
      const bandTop = Math.round((sy - MARGIN * vh) * px) / px;
      const near = !document.hidden && bandTop + BH > a && bandTop < b && b > a;
      if (near !== shown) {
        shown = near;
        holder.style.visibility = near ? '' : 'hidden';
        if (!near) { canvas.width = canvas.height = 1; lastKey = ''; }
      }
      if (!near) return false;
      const cw = Math.max(2, Math.round(W * px));
      const ch = Math.max(2, Math.round(BH * px));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
        canvas.style.width = `${W}px`;
        canvas.style.height = `${BH}px`;
        lastKey = '';
      }
      // it drifts slowly: a frame of its own every thirtieth of a second is enough; every frame the page moves
      const now = performance.now();
      const key = `${sy}|${vh}|${W}|${px}|${a}|${b}`;
      if (key === lastKey && (still || now - lastDraw < 33)) return true;
      lastKey = key;
      lastDraw = now;
      const began = now;
      holder.style.transform = `translate3d(0,${(bandTop - scrollTop).toFixed(3)}px,0)`;
      gl.viewport(0, 0, cw, ch);
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, noise);
      gl.uniform1i(loc.uNoise, 0);
      gl.uniform2f(loc.uRes, cw, ch);
      gl.uniform1f(loc.uDpr, cw / W);
      gl.uniform1f(loc.uVH, vh);
      gl.uniform1f(loc.uYOff, bandTop);
      gl.uniform1f(loc.uTime, t);
      const A: number[] = [];
      const B: number[] = [];
      const C: number[] = [];
      // (the wind that morning came from the south-south-east and the view looks north: the cloud drifts to the left)
      for (const l of LAYERS) {
        A.push(head.oc + l.top * vh, l.freq, t * l.v, head.cd + l.foot * vh);
        B.push(l.alpha, l.amp, l.depth, l.contrast);
        C.push(l.soft, l.seed, l.ampU, l.depthU);
      }
      gl.uniform4fv(loc.uA, A);
      gl.uniform4fv(loc.uB, B);
      gl.uniform4fv(loc.uC, C);
      const c = (k: string, v: RGB) => gl.uniform3f(loc[k], v[0] / 255, v[1] / 255, v[2] / 255);
      c('uDay', DAY); c('uShade', SHADE); c('uLit', LIT); c('uStone', STONE); c('uSky', SKY);
      gl.uniform3f(loc.uSpan, head.oc + 0.04 * vh, (head.c0 + head.cd) / 2, head.c1 + 2);
      gl.disable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      drawMs = performance.now() - began;
      return true;
    },
    info: () => ({ canvas: [canvas.width, canvas.height], megapixels: (canvas.width * canvas.height) / 1e6, px, shown, drawMs, span: span() }),
    destroy() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      holder.remove();
    },
  };
}
