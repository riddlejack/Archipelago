// The fog passage's cloud bank, drawn in WebGL (used by _mountains.ts). Copied from the Abisko room's
// whiteout (abisko/_cloud.ts, October 1, 2026; rooms do not import across each other) and re-lit for this
// room: warm white over the coast's sand, cooling to blue-grey as it thins away over the valley (October 2:
// everywhere at once and a little unevenly, never along a line and never in cut-out holes; Jack saw the old top-down thinning as one hard band).
//
// Four layers of cloud, each a field of fractal noise with domain warping, shaded by its own density as
// seen from above (a top with clear air over it is lit, an underside with cloud over it is in shade), with
// a soft billowing top whose heads rise and fall along the screen. The layers differ in scale, softness,
// opacity and speed: the far ones large, pale and slow; the near one detailed, bright and fast, and solid
// below its edge, so it can cover the screen. Every layer drifts sideways on its own. The noise is baked
// once into a tileable texture (two density octaves, two warp fields) and read at several scales and
// rotations, so the bank is drawn at full device resolution cheaply and never repeats a shape visibly.
//
// Added for this room: a layer can be stretched sideways (`stretch` > 1: stratus, fog lying in a valley,
// rather than heaped cumulus), and under the layers a haze (the sea spray thickening before the bank comes)
// rises from the foot of the screen in the bank's own colour.

export type RGB = [number, number, number];

export interface CloudLayer {
  /** screen y (CSS px) of the layer's top line: nothing of it is above */
  edge: number;
  /** noise frequency, cycles per viewport height */
  freq: number;
  /** sideways drift, viewport heights */
  drift: number;
  /** 0..1: the layer thins everywhere, unevenly, and is gone at 1 */
  dissolve: number;
  /** greatest opacity */
  alpha: number;
  /** how far (viewport heights) the heads rise above the valleys between them */
  amp: number;
  /** depth (viewport heights) from a head's top to where the cloud is solid */
  depth: number;
  /** strength of the internal structure */
  contrast: number;
  /** softness of the alpha ramp (0 crisp .. 1 very soft) */
  soft: number;
  /** seed offset */
  seed: number;
  /** sideways stretch of the shapes (1 heaped, 3 or more long and flat, as fog lying in a valley) */
  stretch?: number;
}

export interface CloudColours {
  /** the body of the cloud */
  day: RGB;
  /** its undersides */
  shade: RGB;
  /** its lit tops */
  lit: RGB;
  /** the ground under it */
  night: RGB;
  /** 0..1, how much the ground tints the thin parts and the shade */
  nightK: number;
}

/** The haze under the layers: its strength (0..1 at the foot of the screen) and the screen y (CSS px) above which there is none. */
export interface Haze {
  k: number;
  top: number;
}

const VS = `attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

// Periodic gradient noise, so the baked texture tiles.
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
// billows: rounded masses (the peaks of |noise| are smooth), narrow creases between them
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
uniform vec4 uA[4]; // edge (css px), freq, drift, dissolve
uniform vec4 uB[4]; // alpha, amp, depth, contrast
uniform vec4 uC[4]; // soft, seed, stretch, low (0..1: how much the last of the thinning cloud lies low on the screen)
uniform vec2 uHaze; // strength, top (css px)
uniform vec3 uDay, uShade, uLit, uNight;
uniform float uNightK;
uniform vec2 uFoot; // y (css px) where the bank ends, and the fade above it

vec4 T(vec2 p){ return texture2D(uNoise, p); }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

// density of layer i at p (x and depth below its top line, in viewport heights). freq is the main
// billows' cycles per viewport height; the texture's R channel has a base period of 4, G of 8, B/A of 2.
float dens(vec2 p, float freq, float amp, float depth, float contrast, float seed, float dissolve, float t){
  // the heads along the top: a slow profile across the screen, two scales
  float h1 = T(vec2(p.x * freq * 0.09 + seed * 0.37, 0.29 + seed * 0.13 + t * 0.0006)).b;
  float h2 = T(vec2(p.x * freq * 0.21 + seed * 0.71, 0.61 + seed * 0.07)).a;
  float heads = smoothstep(0.3, 0.7, h1 * 0.62 + h2 * 0.38);
  heads = heads * heads * (3.0 - 2.0 * heads);
  // and rounded masses within them: a two-dimensional billow, so no column of the edge repeats the next
  float mass = T(rot(0.9 + seed) * p * freq * 0.16 + vec2(seed * 0.43, 0.17)).g;
  float rel = p.y - amp * (1.0 - heads) - amp * 0.55 * (0.62 - mass);
  // domain warp: the cloud folds and tears
  vec2 w = (T(rot(0.4 + seed) * p * freq * 0.11 + vec2(t * 0.0015, seed)).ba - 0.5) * (1.0 / freq);
  vec2 pw = p + w;
  float n1 = T(rot(1.1 + seed) * pw * (freq / 4.0) + vec2(seed * 0.21, t * 0.0009)).r;
  // rounded billows at the edge, smooth fbm inside, where creases would read as texture
  vec4 t2 = T(rot(2.3 + seed) * (pw + w * 0.6) * (freq * 2.2 / 8.0) + vec2(0.37, seed));
  float rim = 1.0 - smoothstep(0.0, depth * 1.2, rel);
  float n2 = mix(t2.r, t2.g, rim);
  float n3 = T(rot(-0.7 + seed) * (pw + w) * (freq * 5.0 / 8.0) + vec2(seed, 0.53)).g;
  float n = n1 * 0.6 + n2 * 0.32 + n3 * 0.08;
  // the structure shows at the edge and flattens with depth: the inside of a bank is a field of white
  float inner = 1.0 - smoothstep(0.02, depth * 2.0, rel);
  float e = smoothstep(-0.03, depth * 0.8, rel);
  // (this room: the inside of the bank keeps more of its structure, so full cover is never a blank screen; and as it
  // thins, its billows come back all through it, so what is left is cloud, not a veil)
  float d = e + (n - 0.5) * contrast * 1.5 * (0.3 + 0.7 * max(inner, min(1.0, dissolve * 2.5))) * smoothstep(-0.14, 0.04, rel);
  return d - dissolve * (1.25 - 0.6 * n);
}

vec4 layer(vec4 A, vec4 B, vec4 C, vec2 css, float hash){
  // a layer with no opacity costs nothing (the far layers once the ground has turned: the whole of the clearing)
  if (B.x <= 0.0) return vec4(0.0);
  vec2 p = vec2(css.x / uVH / max(1.0, C.z) + A.z, (css.y - A.x) / uVH);
  if (p.y < -0.16) return vec4(0.0);
  // The clearing (D = A.w, 0..1): the layer thins the way cloud does, everywhere at once and unevenly, so the valley
  // shows through ever thinner cloud; nothing is cut out of it and it has no edge or front anywhere. Each place's
  // opacity is smoothstep(x), x = the ramp's middle plus a soft field n times a spread. The middle is the inverse of
  // smoothstep at 1 - D, so the screen's mean opacity falls in step with the scroll (no slow start, no rush, no tail).
  // n is about unit-spread: two broad scales of the baked noise (features some 900 by 500 and 500 by 300 CSS px,
  // wider than tall as fog lies), carried with the layer and drifting, and the cloud's own main billows, so its denser
  // parts linger. The spread is widest in the middle of the clearing and narrows to nothing at both ends, so full
  // cover is whole and D = 1 is wholly clear. Toward the end the field leans a little toward the foot of the screen
  // (C.w, growing as D squared: the last wisps lie low, where the valley's hollows are; in the middle of the clearing
  // it is a fraction of the field, so it never reads as a front).
  float D = A.w;
  float thin = 1.0;
  if (D > 0.0) {
    if (D >= 1.0) return vec4(0.0);
    vec2 bp = vec2(p.x * 1.3, p.y * 1.5);
    float f = T(bp + vec2(C.y * 0.31, 0.47 + uTime * 0.002)).b * 0.62 + T(rot(0.6) * bp * 1.7 + vec2(0.13 - uTime * 0.0015, C.y)).a * 0.38;
    float body = T(rot(1.1 + C.y) * p * (A.y / 4.0) + vec2(C.y * 0.21, uTime * 0.0009)).r;
    float n = (mix(f, body, 0.35) - 0.5) * 17.0;
    float yN = clamp((css.y - uYOff) / (uRes.y / uDpr), 0.0, 1.0);
    n += C.w * D * D * (yN - 0.5) * 2.0;
    float x0 = 0.5 - sin(asin(2.0 * D - 1.0) / 3.0);
    float x = x0 + 0.3 * D * pow(1.0 - D, 0.6) * n;
    thin = smoothstep(0.0, 1.0, x);
    if (thin <= 0.0) return vec4(0.0);
  }
  // and its own structure shows more as it thins (Abisko's dissolve, gently, on a ramp that widens as it goes)
  float dz = D * 0.35;
  float d = dens(p, A.y, B.y, B.z, B.w, C.y, dz, uTime);
  float lo = 0.5 - 0.45 * C.x - 0.4 * D, hi = 0.5 + 0.45 * C.x + 0.2 * D;
  float al = smoothstep(lo, hi, d + (hash - 0.5) * 0.01);
  if (al <= 0.0) return vec4(0.0);
  // light from above: clear air over a point lights it, cloud over it shades it
  float du = dens(p - vec2(0.0, 0.06 / A.y * 2.0), A.y, B.y, B.z, B.w, C.y, dz, uTime);
  float lit = clamp(0.56 + (d - du) * 1.25, 0.0, 1.0);
  // light breaking through in slow, broad patches
  lit = clamp(lit + 0.22 * (T(p * 0.21 + vec2(uTime * 0.004, C.y)).b - 0.5), 0.0, 1.0);
  // thinning cloud is lit through: its shaded undersides lighten as it goes
  lit = mix(lit, 0.66 + 0.5 * (lit - 0.56), D);
  vec3 c = lit < 0.56 ? mix(uShade, uDay, lit / 0.56) : mix(uDay, uLit, (lit - 0.56) / 0.44);
  // the thin trailing parts and the shade take a little of the night ground while it is night
  c = mix(c, uNight, uNightK * (0.22 * (1.0 - al) * (1.0 - al) + 0.08 * (1.0 - lit)));
  al *= B.x * thin;
  return vec4(c * al, al);
}

void main(){
  vec2 css = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr + vec2(0.0, uYOff);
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
  // the haze: thickest at the foot of the screen, none above its top line, in the body's colour
  // (ramps written out, not smoothstep: a reversed smoothstep edge is NaN on Metal)
  float hbot = uRes.y / uDpr + uVH * 0.2;
  float hr = clamp((css.y - uHaze.y) / max(1.0, hbot - uHaze.y), 0.0, 1.0);
  float hf = clamp((css.y - uHaze.y) / (uVH * 0.18), 0.0, 1.0);
  float hz = uHaze.x * hr * hr * (3.0 - 2.0 * hr) * hf * hf * (3.0 - 2.0 * hf) * (0.86 + 0.14 * T(css * 0.0009 + vec2(uTime * 0.004, 0.0)).r);
  vec3 hc = mix(uDay, uShade, 0.18);
  o = o + vec4(hc * hz, hz) * (1.0 - o.a);
  o *= 1.0 - smoothstep(uFoot.x - uFoot.y, uFoot.x, css.y);
  o.rgb += (hash - 0.5) / 255.0 * o.a;
  gl_FragColor = o;
}`;

export class CloudBank {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext;
  private prog: WebGLProgram;
  private noise: WebGLTexture;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private w = 0;
  private h = 0;
  private dpr = 1;

  static create(canvas: HTMLCanvasElement): CloudBank | null {
    try {
      const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: true }) as WebGLRenderingContext | null;
      if (!gl) return null;
      return new CloudBank(canvas, gl);
    } catch {
      return null;
    }
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGLRenderingContext) {
    this.canvas = canvas;
    this.gl = gl;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    // bake the noise once
    const N = 1024;
    const bake = this.program(BAKE_FS);
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, N, N);
    gl.useProgram(bake);
    this.attrib(bake);
    gl.uniform2f(gl.getUniformLocation(bake, 'uSize'), N, N);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    this.noise = tex;
    this.prog = this.program(FS);
    gl.useProgram(this.prog);
    this.attrib(this.prog);
    for (const u of ['uRes', 'uDpr', 'uVH', 'uYOff', 'uTime', 'uNoise', 'uA', 'uB', 'uC', 'uDay', 'uShade', 'uLit', 'uNight', 'uNightK', 'uFoot', 'uHaze']) this.loc[u] = gl.getUniformLocation(this.prog, u);
  }

  private program(fs: string): WebGLProgram {
    const gl = this.gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`fog shader: ${gl.getShaderInfoLog(s)}`);
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`fog program: ${gl.getProgramInfoLog(p)}`);
    return p;
  }

  private attrib(p: WebGLProgram) {
    const gl = this.gl;
    const a = gl.getAttribLocation(p, 'aPos');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  }

  /** Size the canvas: CSS px and the device pixel ratio to draw at. */
  resize(w: number, h: number, dpr: number) {
    this.dpr = dpr;
    const W = Math.max(1, Math.round(w * dpr));
    const H = Math.max(1, Math.round(h * dpr));
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
    }
    this.w = w;
    this.h = h;
  }

  clear() {
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /**
   * Draw the four layers (back to front: far, far, mid, near). `vh` is the viewport height the layers are measured in;
   * `low` (0..1): how much the last of a thinning layer lies low on the screen.
   */
  draw(layers: CloudLayer[], col: CloudColours, vh: number, time: number, foot: [number, number] = [1e6, 1], yOff = 0, haze: Haze = { k: 0, top: 1e6 }, low = 0) {
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.noise);
    const L = this.loc;
    gl.uniform1i(L.uNoise, 0);
    gl.uniform2f(L.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(L.uDpr, this.canvas.width / this.w);
    gl.uniform1f(L.uVH, vh);
    gl.uniform1f(L.uYOff, yOff);
    gl.uniform1f(L.uTime, time);
    const A: number[] = [];
    const B: number[] = [];
    const C: number[] = [];
    for (const l of layers) {
      A.push(l.edge, l.freq, l.drift, l.dissolve);
      B.push(l.alpha, l.amp, l.depth, l.contrast);
      C.push(l.soft, l.seed, l.stretch ?? 1, low);
    }
    gl.uniform4fv(L.uA, A);
    gl.uniform4fv(L.uB, B);
    gl.uniform4fv(L.uC, C);
    const c = (k: string, v: RGB) => gl.uniform3f(L[k], v[0] / 255, v[1] / 255, v[2] / 255);
    c('uDay', col.day);
    c('uShade', col.shade);
    c('uLit', col.lit);
    c('uNight', col.night);
    gl.uniform1f(L.uNightK, col.nightK);
    gl.uniform2f(L.uFoot, foot[0], foot[1]);
    gl.uniform2f(L.uHaze, haze.k, haze.top);
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

/** "oklch(0.2 0.04 160)" to sRGB 0..255. */
export function oklchToRGB(css: string): RGB | null {
  const m = /oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(css);
  if (!m) return null;
  const L = Number(m[1]);
  const C = Number(m[2]);
  const h = (Number(m[3]) * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3;
  const mm = m_ ** 3;
  const s = s_ ** 3;
  const lin = [4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s];
  return lin.map((x) => {
    const v = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(Math.max(0, x), 1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, v)) * 255);
  }) as RGB;
}
