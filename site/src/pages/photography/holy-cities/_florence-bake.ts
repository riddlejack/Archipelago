// Florence's ground, what is made once (October 7, 2026, second round): the textures the frame's shaders read, so that
// a frame is lookups, light and haze, and the canvas can be drawn at the screen's own pixels. Nothing here runs in a
// frame. Everything is drawn by the GPU into a texture (one draw each) and given its smaller copies.
//
//   noise     1024 square, four fields of tileable cloud (five octaves, 16 cells to the texture at the coarsest): what
//             the shaders' fbm() was, as one lookup.
//   hash      256 square, four numbers a texel, no pattern: a tile's or a block's own numbers. Read with nearest
//             filtering it gives each tile one value; made smaller by the GPU's own filtering it averages, so tiles
//             too small to see do not sparkle.
//   carrara   2048 square, tileable, 840 texels to the metre (the wall's own device pixels at 2x): white marble with
//             its grey veining, clouding, grain and pits. Each slab of the wall takes its own place in it and its own
//             turn, at whole texels, so that at 2x a texel is a pixel.
//   serpentine, rosso   1024 square, tileable: the green from Prato and the red.
//   tile      1024 square, eight by eight tiles' faces: terracotta's own mottle, patina in blotches, a worn foot.
//   hills     the far ranges and the plain under them, as the window sees them (made again when the window changes).
//   cirrus    the thin cloud's cover, one long strip that the frame slides along on its own clock.
import { NOISE_GLSL } from './_florence-glsl';

export interface Prog { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }

export function program(gl: WebGL2RenderingContext, vs: string, fs: string, attribs: string[]): Prog {
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s) ?? '';
      const m = log.match(/ERROR: \d+:(\d+)/);
      const line = m ? src.split('\n')[Number(m[1]) - 1] : '';
      throw new Error(`florence shader: ${log} ${line ? `>> ${line.trim()}` : ''}`);
    }
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  attribs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('florence program: ' + gl.getProgramInfoLog(p));
  const u: Record<string, WebGLUniformLocation | null> = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < n; i++) {
    const name = gl.getActiveUniform(p, i)!.name.replace(/\[0\]$/, '');
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

const QUAD_VS = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aPos;
void main() { gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0); }`;

/** Tileable noise: value noise on a lattice that wraps every `per` cells, and octaves of it. */
const PERIODIC = /* glsl */ `
float hash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float pn(vec2 p, vec2 per, float seed) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 i0 = mod(i, per), i1 = mod(i + 1.0, per);
  float a = hash3(vec3(i0, seed)), b = hash3(vec3(i1.x, i0.y, seed)), c = hash3(vec3(i0.x, i1.y, seed)), d = hash3(vec3(i1, seed));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
// uv: any whole-number mix of the texture's own coordinates (so it wraps); cells: lattice cells to one turn of it
float pfbm(vec2 uv, vec2 cells, float seed, int oct) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= oct) break;
    s += a * pn(uv * cells, cells, seed + float(i) * 17.0);
    n += a; cells *= 2.0; a *= 0.5;
  }
  return s / n;
}
float ridge(float v) { return 1.0 - abs(2.0 * v - 1.0); }
`;

const HEAD = /* glsl */ `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 uSize;
`;

const NOISE_FS = /* glsl */ `${HEAD}${PERIODIC}
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  o = vec4(pfbm(uv, vec2(16.0), 1.0, 5), pfbm(uv, vec2(16.0), 2.0, 5), pfbm(uv, vec2(16.0), 3.0, 5), pfbm(uv, vec2(16.0), 4.0, 5));
}`;

/** The marbles are written in linear light into sRGB textures (the GPU keeps their darks). */
const CARRARA_FS = /* glsl */ `${HEAD}${PERIODIC}
uniform vec3 uWhite;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  // the block's own flow: the veins' line wanders across it
  vec2 w = vec2(pfbm(uv, vec2(2.0), 11.0, 4), pfbm(uv, vec2(2.0), 12.0, 4)) - 0.5;
  vec2 w2 = vec2(pfbm(uv, vec2(5.0), 13.0, 3), pfbm(uv, vec2(5.0), 14.0, 3)) - 0.5;
  vec2 q = uv + w * 0.2 + w2 * 0.035;
  // two families of veins, each along its own slant (whole-number slants, so the texture wraps)
  vec2 d1 = vec2(q.x + q.y, q.y - q.x);
  vec2 d2 = vec2(2.0 * q.x - q.y, q.x + 2.0 * q.y);
  // (long in their own line and close across it, as a slab sawn across the bedding shows them: no rings)
  float r1 = ridge(pfbm(d1, vec2(1.0, 5.0), 21.0, 3));
  float r1b = ridge(pfbm(d2, vec2(1.0, 3.0), 22.0, 3));
  float r2 = ridge(pfbm(d1 + w2 * 0.6, vec2(3.0, 8.0), 23.0, 4));
  float lie = smoothstep(0.34, 0.7, pfbm(q, vec2(2.0), 24.0, 4));              // where the veining gathers
  float lie2 = smoothstep(0.42, 0.72, pfbm(q, vec2(3.0), 25.0, 3));
  float band = pow(r1, 5.0) * (0.3 + 0.7 * lie) + 0.8 * pow(r1b, 7.0) * lie2 * (1.0 - lie);
  float brk = pfbm(q, vec2(14.0), 26.0, 3);
  float thread = pow(r1, 40.0) * (0.3 + 0.7 * brk) * (0.3 + 0.7 * lie) + 0.7 * pow(r1b, 46.0) * lie2 * (1.0 - lie) * (0.3 + 0.7 * brk);
  float hairs = pow(r2, 30.0) * smoothstep(0.46, 0.7, pfbm(q, vec2(2.0), 27.0, 3));
  float cloud = pfbm(uv, vec2(3.0), 28.0, 5);
  float cloud2 = pfbm(uv, vec2(9.0), 29.0, 4);
  vec3 c = uWhite * (0.95 + 0.07 * cloud + 0.03 * (cloud2 - 0.5));
  // the grey of the veins: a cool grey, a little blue in the densest of it
  vec3 grey = vec3(0.40, 0.41, 0.435);
  c = mix(c, grey, clamp(0.15 * band + 0.38 * thread + 0.18 * hairs, 0.0, 0.7));
  c = mix(c, uWhite * vec3(0.93, 0.935, 0.945), 0.4 * smoothstep(0.45, 0.8, cloud) * lie);
  // the grain (sugar-fine crystals), and pits where the weather has opened the stone, each lit on its lower lip
  float g = pn(uv * 384.0, vec2(384.0), 31.0) - 0.5;
  float g2 = pn(uv * 1024.0, vec2(1024.0), 32.0) - 0.5;
  float pitAt = pn(uv * 256.0, vec2(256.0), 33.0);
  float pitUp = pn((uv + vec2(0.0, 1.2 / uSize.y)) * 256.0, vec2(256.0), 33.0);
  float where = smoothstep(0.4, 0.7, pfbm(uv, vec2(5.0), 34.0, 3));
  float pit = smoothstep(0.83, 0.96, pitAt) * where;
  float lip = (smoothstep(0.83, 0.96, pitUp) - smoothstep(0.83, 0.96, pitAt)) * where;
  c *= 1.0 + 0.035 * g + 0.02 * g2 - 0.14 * pit + 0.05 * lip;
  o = vec4(max(c, 0.0), 1.0);
}`;

const SERPENTINE_FS = /* glsl */ `${HEAD}${PERIODIC}
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 w = vec2(pfbm(uv, vec2(3.0), 41.0, 4), pfbm(uv, vec2(3.0), 42.0, 4)) - 0.5;
  vec2 q = uv + w * 0.16;
  float cell = pfbm(q, vec2(9.0), 43.0, 3);
  float th = ridge(pfbm(q, vec2(11.0, 6.0), 44.0, 3));
  float thread = pow(th, 22.0) * smoothstep(0.4, 0.75, pfbm(q, vec2(3.0), 45.0, 3));
  vec3 c = mix(vec3(0.058, 0.088, 0.070), vec3(0.105, 0.155, 0.125), smoothstep(0.35, 0.75, cell));
  c = mix(c, vec3(0.30, 0.34, 0.31), 0.45 * thread);
  c = mix(c, vec3(0.19, 0.21, 0.195), 0.22 + 0.2 * pfbm(uv, vec2(2.0), 46.0, 4));   // the dull skin
  c *= 1.0 + 0.06 * (pn(uv * 256.0, vec2(256.0), 47.0) - 0.5) + 0.03 * (pn(uv * 512.0, vec2(512.0), 48.0) - 0.5);
  o = vec4(c, 1.0);
}`;

const ROSSO_FS = /* glsl */ `${HEAD}${PERIODIC}
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 w = vec2(pfbm(uv, vec2(2.0), 51.0, 4), pfbm(uv, vec2(2.0), 52.0, 4)) - 0.5;
  vec2 q = uv + w * 0.2;
  float cl = pfbm(q, vec2(4.0), 53.0, 4);
  vec3 c = mix(vec3(0.56, 0.33, 0.26), vec3(0.40, 0.19, 0.15), smoothstep(0.35, 0.75, cl));
  float th = ridge(pfbm(q, vec2(6.0, 9.0), 54.0, 3));
  c = mix(c, vec3(0.72, 0.62, 0.55), 0.5 * pow(th, 20.0) * smoothstep(0.4, 0.7, pfbm(q, vec2(2.0), 55.0, 3)));
  c *= 1.0 + 0.06 * (pn(uv * 256.0, vec2(256.0), 56.0) - 0.5) + 0.03 * (pn(uv * 512.0, vec2(512.0), 57.0) - 0.5);
  o = vec4(c, 1.0);
}`;

/**
 * Eight by eight tiles' faces. r: the clay's own mottle (0.5 is none); g: patina, how readily this place of the face
 * blackens (blotches, more toward the foot and the edges where the wet stays); b: a worn pale scuff; a: fine grit.
 */
const TILE_FS = /* glsl */ `${HEAD}${PERIODIC}
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 t = uv * 8.0;
  vec2 f = fract(t);
  vec2 id = floor(t);
  float seed = 60.0 + id.x * 3.0 + id.y * 29.0;
  // (each face has its own noise, wrapped to the face, so no blotch runs on into the next tile)
  vec2 w = vec2(pfbm(f, vec2(2.0), seed + 1.0, 3), pfbm(f, vec2(2.0), seed + 2.0, 3)) - 0.5;
  vec2 q = f + w * 0.3;
  float mottle = 0.6 * pfbm(q, vec2(3.0), seed + 3.0, 4) + 0.4 * pfbm(f, vec2(9.0), seed + 4.0, 3);
  float blot = pfbm(q, vec2(2.0, 3.0), seed + 5.0, 4);
  float fine = pfbm(f, vec2(7.0), seed + 6.0, 3);
  float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  float foot = 1.0 - smoothstep(0.0, 0.55, f.y);
  float pat = smoothstep(0.38, 0.66, blot + 0.16 * foot + 0.12 * (1.0 - smoothstep(0.0, 0.16, edge)) + 0.25 * (fine - 0.5));
  // runs of it down the face from a blotch
  float run = pfbm(vec2(f.x, f.y * 0.25), vec2(8.0, 1.0), seed + 7.0, 2);
  pat = max(pat, 0.7 * smoothstep(0.62, 0.8, run) * smoothstep(0.3, 0.6, blot));
  float scuff = smoothstep(0.66, 0.85, pfbm(q, vec2(4.0, 2.0), seed + 8.0, 3)) * (0.4 + 0.6 * smoothstep(0.1, 0.5, f.y));
  float grit = pn(f * 48.0, vec2(48.0), seed + 9.0);
  o = vec4(mottle, pat, scuff, grit);
}`;

// --- the sky's two pieces (display values, as the sky's own shader works) ---------------------------------------------------
const SKY_COMMON = /* glsl */ `
vec3 s8(float r, float g, float b) { return vec3(r, g, b) / 255.0; }
`;

/** The far hills and the plain: colour over nothing (premultiplied), for a strip of the sky from uTe.x (foot) to uTe.y. */
const HILLS_FS = /* glsl */ `${HEAD}${NOISE_GLSL}${SKY_COMMON}
uniform vec2 uTa;      // the tangent across at the strip's left and right edges
uniform vec2 uTe;      // the tangent up at its foot and its top
uniform float uAA;     // a texel, in tangent
// a range's skyline: broad shoulders, a few summits, small breaks along the crest
float ridgeline(float b, float i) {
  float h0 = i < 0.5 ? 0.05 : i < 1.5 ? 0.038 : i < 2.5 ? 0.027 : 0.016;
  float am = i < 0.5 ? 0.075 : i < 1.5 ? 0.06 : i < 2.5 ? 0.046 : 0.03;
  float fr = i < 0.5 ? 1.25 : i < 1.5 ? 2.1 : i < 2.5 ? 3.4 : 5.6;
  float q = b * fr + i * 7.7;
  float n = 0.52 * vnoise(vec2(q, i * 3.1)) + 0.27 * vnoise(vec2(q * 2.3, i * 3.1 + 1.7)) + 0.13 * vnoise(vec2(q * 5.1, i * 3.1 + 3.1)) + 0.08 * vnoise(vec2(q * 13.0, i * 3.1 + 5.1));
  return h0 + am * (n - 0.42);
}
void main() {
  vec2 st = gl_FragCoord.xy / uSize;
  float ta = mix(uTa.x, uTa.y, st.x), te = mix(uTe.x, uTe.y, st.y);
  vec4 acc = vec4(0.0);
  float px = uAA;
  // four ranges in the haze, each nearer one a tone deeper (dusk-blue at this bearing, as -004 has them), mist lying
  // in the valleys between; under them the plain, where the town is lost in the haze
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float top = ridgeline(ta, fi);
    float k = 1.0 - smoothstep(-px, px, te - top);
    vec3 tn = i == 0 ? s8(84.0, 113.0, 134.0) : i == 1 ? s8(66.0, 96.0, 119.0) : i == 2 ? s8(50.0, 79.0, 102.0) : s8(37.0, 62.0, 84.0);
    float rel = fbm(vec2(ta * (26.0 + 20.0 * fi), te * 150.0 + fi * 9.0));
    tn *= 0.9 + 0.2 * rel;
    tn += vec3(0.035, 0.028, 0.012) * smoothstep(0.5, 0.8, rel) * (0.4 + 0.2 * fi);
    float nextTop = i < 3 ? ridgeline(ta, fi + 1.0) : -0.004;
    tn = mix(tn, s8(84.0, 112.0, 131.0), 0.62 * smoothstep(top - 0.006, nextTop - 0.004, te) * (1.0 - 0.2 * fi));
    acc = mix(acc, vec4(tn, 1.0), k);
  }
  float fall = smoothstep(0.004, -0.03, te);
  vec3 plain = mix(s8(80.0, 104.0, 121.0), s8(44.0, 68.0, 90.0), smoothstep(-0.01, -0.15, te));
  // (no roof or street is drawn: a grain, finer toward the hills, as a town's is from far)
  float town = vnoise(vec2(ta * 420.0, te * 900.0)) - 0.5;
  plain *= 1.0 + 0.07 * town * smoothstep(-0.12, -0.005, te) + 0.06 * (fbm(vec2(ta * 9.0, te * 60.0)) - 0.5);
  plain += vec3(0.02, 0.012, 0.0) * smoothstep(0.1, 0.4, town) * smoothstep(-0.1, -0.01, te);
  acc = mix(acc, vec4(plain, 1.0), fall);
  o = acc;
}`;

/** The cirrus's cover: across, uPeriod units of the sky's own p.x (the strip's last tenth runs back into its first); up, the tangent from 0.04 to 0.3. */
const CIRRUS_FS = /* glsl */ `${HEAD}${NOISE_GLSL}
uniform float uPeriod;
float cover(float x, float te) {
  vec2 p = vec2(x, te * 11.0);
  vec2 w = vec2(fbm(p * 0.55 + 3.1), fbm(p * 0.55 + 11.7)) - 0.5;
  float skein = smoothstep(0.5, 0.72, fbm(vec2(p.x * 0.6 + w.x * 1.1 + p.y * 0.5, p.y * 1.15 + w.y * 0.9) + 1.3));
  vec2 f = vec2(p.x * 1.1 + w.x * 3.0 + p.y * 2.6, p.y * 10.0 + w.y * 6.0 - p.x * 1.6);
  float fib = fbm(f);
  float fine = vnoise(f * vec2(3.5, 5.0) + 9.0);
  float low = smoothstep(0.04, 0.085, te) * (1.0 - smoothstep(0.16, 0.3, te));
  return skein * smoothstep(0.36, 0.72, fib) * (0.55 + 0.45 * fine) * 0.46 * low;
}
void main() {
  vec2 st = gl_FragCoord.xy / uSize;
  float x = st.x * uPeriod, te = mix(0.04, 0.3, st.y);
  float k = smoothstep(0.9, 1.0, st.x);
  float a = cover(x, te);
  if (k > 0.0) a = mix(a, cover(x - uPeriod, te), k);
  o = vec4(a / 0.46, 0.0, 0.0, 1.0);
}`;

export const CARRARA_PX_PER_M = 840;
export const CARRARA_SIZE = 2048;
export const CIRRUS_PERIOD = 16;
/** The cirrus strip's top and foot, as tangents above the eye's level (the sky's own). */
export const CIRRUS_TE: [number, number] = [0.04, 0.3];
/** The hills' strip: its top (the highest summit is under it). */
export const HILLS_TOP = 0.115;

export interface FlorenceTextures {
  noise: WebGLTexture;
  hash: WebGLTexture;
  carrara: WebGLTexture;
  serpentine: WebGLTexture;
  rosso: WebGLTexture;
  tile: WebGLTexture;
  cirrus: WebGLTexture;
  /** the hills, for a window: made by hills() */
  hills: WebGLTexture | null;
  hillsFor: string;
  /** the strip's edges: tangent across (left, right) and up (foot, top) */
  hillsTa: [number, number];
  hillsTe: [number, number];
}

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Opts { internal: number; format: number; type: number; mips: boolean; wrapS: number; wrapT: number; mag?: number; min?: number; aniso?: number }

function texture(gl: WebGL2RenderingContext, w: number, h: number, o: Opts, data: ArrayBufferView | null = null): WebGLTexture {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  if (data) gl.texImage2D(gl.TEXTURE_2D, 0, o.internal, w, h, 0, o.format, o.type, data);
  else gl.texStorage2D(gl.TEXTURE_2D, o.mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, o.internal, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, o.wrapS);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, o.wrapT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, o.mag ?? gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.min ?? (o.mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR));
  if (o.aniso) {
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(o.aniso, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number));
  }
  return t;
}

/** One draw of a full quad into a texture (all of it), then its smaller copies. `quad` is a VAO of the unit quad at location 0. */
function draw(gl: WebGL2RenderingContext, quad: WebGLVertexArrayObject, t: WebGLTexture, w: number, h: number, fs: string, set: (p: Prog) => void, mips: boolean): void {
  const p = program(gl, QUAD_VS, fs, ['aPos']);
  const fb = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  gl.viewport(0, 0, w, h);
  gl.disable(gl.SCISSOR_TEST);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  gl.disable(gl.CULL_FACE);
  gl.colorMask(true, true, true, true);
  gl.useProgram(p.p);
  gl.uniform2f(p.u.uSize, w, h);
  set(p);
  gl.bindVertexArray(quad);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.bindVertexArray(null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fb);
  gl.deleteProgram(p.p);
  if (mips) {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
}

/** The white of Carrara as the marbles' texture holds it (linear light): a clean, faintly cool white. */
export const CARRARA_WHITE: [number, number, number] = [0.80, 0.80, 0.795];

export function bakeTextures(gl: WebGL2RenderingContext, quad: WebGLVertexArrayObject): FlorenceTextures {
  const R = gl.REPEAT, C = gl.CLAMP_TO_EDGE;
  const noise = texture(gl, 1024, 1024, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, mips: true, wrapS: R, wrapT: R, aniso: 2 });
  draw(gl, quad, noise, 1024, 1024, NOISE_FS, () => {}, true);
  const rnd = mulberry(20250215);
  const bytes = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(rnd() * 256);
  const hash = texture(gl, 256, 256, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, mips: false, wrapS: R, wrapT: R, mag: gl.NEAREST, min: gl.LINEAR_MIPMAP_LINEAR, aniso: 8 }, bytes);
  gl.generateMipmap(gl.TEXTURE_2D);
  const srgb = { internal: gl.SRGB8_ALPHA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, mips: true, wrapS: R, wrapT: R };
  const carrara = texture(gl, CARRARA_SIZE, CARRARA_SIZE, { ...srgb, aniso: 16 });
  draw(gl, quad, carrara, CARRARA_SIZE, CARRARA_SIZE, CARRARA_FS, (p) => gl.uniform3f(p.u.uWhite, ...CARRARA_WHITE), true);
  const serpentine = texture(gl, 1024, 1024, { ...srgb, aniso: 16 });
  draw(gl, quad, serpentine, 1024, 1024, SERPENTINE_FS, () => {}, true);
  const rosso = texture(gl, 1024, 1024, { ...srgb, aniso: 16 });
  draw(gl, quad, rosso, 1024, 1024, ROSSO_FS, () => {}, true);
  const tile = texture(gl, 1024, 1024, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, mips: true, wrapS: R, wrapT: R, aniso: 8 });
  draw(gl, quad, tile, 1024, 1024, TILE_FS, () => {}, true);
  const cirrus = texture(gl, 4096, 1024, { internal: gl.R8, format: gl.RED, type: gl.UNSIGNED_BYTE, mips: false, wrapS: R, wrapT: C });
  draw(gl, quad, cirrus, 4096, 1024, CIRRUS_FS, (p) => gl.uniform1f(p.u.uPeriod, CIRRUS_PERIOD), false);
  return { noise, hash, carrara, serpentine, rosso, tile, cirrus, hills: null, hillsFor: '', hillsTa: [0, 1], hillsTe: [0, 1] };
}

/**
 * The hills' strip for a window: `ta` the tangents across at the canvas's left and right edges, `teFoot` the tangent
 * at the lowest row the far view can show, `perTexel` the tangent one canvas pixel covers. Made again only when those change.
 */
export function bakeHills(gl: WebGL2RenderingContext, quad: WebGLVertexArrayObject, tx: FlorenceTextures, ta: [number, number], teFoot: number, perTexel: number, width: number): void {
  const key = [ta[0].toFixed(5), ta[1].toFixed(5), teFoot.toFixed(5), perTexel.toFixed(7), width].join(',');
  if (key === tx.hillsFor && tx.hills) return;
  const max = Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
  const w = Math.min(max, Math.max(2, Math.round(width)));
  const h = Math.min(max, Math.max(2, Math.ceil((HILLS_TOP - teFoot) / perTexel)));
  // (the strip's top is laid on a whole texel over its foot, so that a texel is a pixel of the canvas)
  const te: [number, number] = [teFoot, teFoot + h * perTexel];
  if (tx.hills) gl.deleteTexture(tx.hills);
  tx.hills = texture(gl, w, h, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, mips: false, wrapS: gl.CLAMP_TO_EDGE, wrapT: gl.CLAMP_TO_EDGE });
  draw(gl, quad, tx.hills, w, h, HILLS_FS, (p) => {
    gl.uniform2f(p.u.uTa, ta[0], ta[1]);
    gl.uniform2f(p.u.uTe, te[0], te[1]);
    gl.uniform1f(p.u.uAA, 2 * perTexel);
  }, false);
  tx.hillsFor = key;
  tx.hillsTa = ta;
  tx.hillsTe = te;
}

export function dropTextures(gl: WebGL2RenderingContext, tx: FlorenceTextures): void {
  for (const t of [tx.noise, tx.hash, tx.carrara, tx.serpentine, tx.rosso, tx.tile, tx.cirrus, tx.hills]) if (t) gl.deleteTexture(t);
}
