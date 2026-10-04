// The night sky over the camp (the Sand to sea room's night-sky slot, _NightSky.astro): the stars of the night of 3 to
// 4 April 2025 over the camp south-east of Zagora (30.37 N, 5.77 W, from Jack's phone GPS), looking north, each drawn as
// its trail round the pole, and at the foot the dawn and the dunes going into the sand. Registered on the room's layer
// hook (components/room/layers.ts), so the room's one animation loop and its quality governor drive it.
//
// The sky is computed, not painted: the HYG catalogue the site already ships (atmosphere/sky/generated/stars.json, to
// magnitude 7), precessed to the date (atmosphere/sky/sky.ts, IAU 1976), each star's hour angle from Greenwich sidereal
// time at the camp's longitude. The camera is aimed at the celestial pole with a rectilinear lens (_night-sky-field.ts),
// so the Earth's turning is an exact rotation of the picture about the pole: every trail is a circular arc of ARC_DEG
// (about two and a half hours of turning) ending where its star is at the clock's hour, in the star's own colour (its
// B-V), its brightness and width from its magnitude, dimmed and reddened by the air near the horizon (Kasten and Young
// air mass). Each trail is drawn analytically on the GPU (one instanced draw of annular strips; the fragment shader
// measures the exact distance to the arc), so it is crisp at device resolution and nothing is a texture or a stamp.
//
// The clock: hours since 20:00 GMT on 3 April (Morocco kept GMT that week); it starts at HOURS0 (the arcs then begin
// just after astronomical dusk) and runs CLOCK_RATE hours of sky per second while the slot is on screen; leaving
// stops it, coming back carries on. Scroll never sets it. Every arc is whole from the first frame.
//
// Where: one WebGL2 canvas, page-anchored inside the slot's host and stretched to the window's left edge (under the
// rail), one window tall plus a margin above and below; it is moved to the part of the slot in view on each frame and
// redrawn there. It draws nothing while the slot is off screen or the page hidden. Its resolution: device pixels (up
// to 2x) at tiers 0 and 1, so a trail can be one device pixel wide and crisp; one pixel per CSS pixel from tier 2.
// What it draws over the room's ground (_ground.ts, which paints the sky's colours from _night-sky-field.ts): the
// trails (faint behind the story, whole in the open sky, thinning out into the dawn), then the dunes on the horizon in
// the same colours the ground has under them, so the canvas and the ground meet without a seam.
//
// Tiers (components/room/governor.ts): 0 every star to magnitude 7 with a glow on the bright ones; 1 to 6.4; 2 to 6.0,
// no glow, CSS-pixel resolution; 3 to 5.5, no glow, 30 fps; 4 the still. Reduced motion, phones (under 960 px) and
// tier 4: a still sky at STILL_HOURS, redrawn only as the page scrolls.
//
// Debug: ?sky=<hours since 20:00 GMT> holds the clock there (e.g. ?sky=3.5 is 23:30); ?tier=0..4 holds the tier;
// window.__nightsky has the state and the last frame's draw time.
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { governor } from '../../../components/room/governor';
import { apply, decodeStars, gmstDeg, julianDate, precessionMatrix, starColour, SIDEREAL_RATE, type StarsFile } from '../../../atmosphere/sky/sky';
import starsUrl from '../../../atmosphere/sky/generated/stars.json?url';
import { CAMP_LAT, CAMP_LON, PEAK_U, TITLE_WINDOW, backCrest, frontCrest, nightGeom, onNightEnds, skyLab, bodyLab, type Lab, type NightGeom } from './_night-sky-field';

/** 20:00 GMT, 3 April 2025: the clock's zero. */
const T0 = Date.UTC(2025, 3, 3, 20, 0, 0);
/** Where the clock starts, hours after T0: the trails then run from about 20:08, just after astronomical dusk. */
const HOURS0 = 2.6;
/** The still sky's hour (reduced motion, phones, the last tier): 23:30. */
const STILL_HOURS = 3.5;
/** Hours of sky per second on screen: an hour every 8 seconds. */
const CLOCK_RATE = 1 / 8;
/** Each trail: this many degrees of turning (2.46 hours). */
const ARC_DEG = 37;
/** Stars farther than this from the pole are never in the picture. */
const MAX_POLAR_DEG = 64;
/** The canvas reaches this share of a screen past the window above and below. */
const MARGIN = 0.06;
const SEGS = 48;
const RAIL_MIN_W = 960;

const TIERS = [
  { magMax: 7.0, glow: true, devicePx: true, fps: 60 },
  { magMax: 6.4, glow: true, devicePx: true, fps: 60 },
  { magMax: 6.0, glow: false, devicePx: false, fps: 60 },
  { magMax: 5.5, glow: false, devicePx: false, fps: 30 },
  { magMax: 5.5, glow: false, devicePx: false, fps: 0 },
];

const q = new URLSearchParams(location.search);
const pinned = q.get('sky') !== null && q.get('sky') !== '' && Number.isFinite(Number(q.get('sky'))) ? Number(q.get('sky')) : null;
const DEG = Math.PI / 180;

// --- shaders ------------------------------------------------------------------------------------------------------
const TRAIL_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aSeg;   // x: 0 at the head .. 1 at the tail; y: -1 inside, +1 outside
layout(location = 1) in vec4 aStar;  // tan(polar distance), hour angle at T0 (rad), intensity, core width (CSS px)
layout(location = 2) in vec4 aCol;   // colour (sRGB 0..1), magnitude
uniform vec2 uView;
uniform vec2 uPole;
uniform float uF;
uniform float uRot;
uniform float uArc;
uniform float uScale;
uniform float uGlow;
out float vS;
out float vR;
out float vI;
out float vW;
out float vG;
out float vSig;
out vec3 vCol;
out float vMag;
void main() {
  float r = uF * aStar.x;
  float w = max(aStar.w * uScale, 1.0);
  float glowAmp = uGlow * 0.22 * aStar.z * step(0.62, aStar.z);
  float sig = (1.2 + 2.6 * aStar.z) * uScale;
  float hw = glowAmp > 0.0 ? 3.0 * sig : 0.5 * w + 1.5;
  // the strip runs a little past the head for its round end
  float ext = hw / max(uArc * r, 1.0);
  float s = mix(-ext, 1.0, aSeg.x);
  float ang = aStar.y + uRot - s * uArc;
  vec2 dir = vec2(-sin(ang), -cos(ang));
  vec2 p = uPole + dir * (r + aSeg.y * hw);
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
  vS = s;
  vR = r;
  // (at one pixel per CSS pixel a trail is a pixel wide and keeps most of its light)
  vI = aStar.z * min(aStar.w * uScale + 0.3, 1.0);
  vW = w;
  vG = glowAmp;
  vSig = sig;
  vCol = aCol.rgb;
  vMag = aCol.a;
}`;

const TRAIL_FS = `#version 300 es
precision highp float;
in float vS;
in float vR;
in float vI;
in float vW;
in float vG;
in float vSig;
in vec3 vCol;
in float vMag;
uniform vec2 uView;
uniform vec2 uPole;
uniform float uF;
uniform float uArc;
uniform float uScale;
uniform float uTop;        // page y of the canvas's top row (CSS px)
uniform vec4 uEnv;         // page y: the slot's top, the story's top, the open sky's top, where the trails are whole
uniform float uStory;      // the trails' strength behind the story
uniform vec3 uDawn;        // page y: the dawn's start, its end, the horizon
uniform float uVh;
uniform float uVw;
uniform float uSinLat;
uniform float uCosLat;
uniform float uFade;
uniform float uFront[65];
uniform float uBack[65];
out vec4 outColor;
float crest(float u) {
  float t = clamp(u, 0.0, 1.0) * 64.0;
  int i = int(min(floor(t), 63.0));
  float f = t - float(i);
  float a = max(uFront[i], uBack[i]);
  float b = max(uFront[i + 1], uBack[i + 1]);
  return mix(a, b, f);
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, uView.y - gl_FragCoord.y);
  vec2 rel = px - uPole;
  float d = length(rel) - vR;
  float sPx = vS * uArc * vR;
  float dist = sPx < 0.0 ? length(vec2(sPx, d)) : abs(d);
  float core = clamp(0.5 * vW + 0.5 - dist, 0.0, 1.0) * vI;
  float glow = vG * exp(-dist * dist / (2.0 * vSig * vSig));
  float tail = 1.0 - smoothstep(0.78, 1.0, vS);
  float y = uTop + px.y / uScale;
  // in from the blue hour, faint behind the story, whole in the open sky
  float env = uStory * smoothstep(uEnv.x, uEnv.y, y);
  env = mix(env, 1.0, smoothstep(uEnv.z, uEnv.w, y));
  // the dawn: the faint stars go first, then the rest fade
  float t = smoothstep(uDawn.x, uDawn.y, y);
  float lim = 7.3 - 6.9 * pow(t, 1.5);
  env *= (1.0 - smoothstep(lim - 0.8, lim + 0.1, vMag)) * (1.0 - 0.65 * t * t);
  // under the dunes' crests, nothing
  float cy = uDawn.z - crest(px.x / uScale / uVw) * uVh;
  env *= clamp((cy - y) * uScale - 0.5, 0.0, 1.0);
  // the air: dimmer and redder toward the horizon
  vec2 g = vec2(rel.x, -rel.y) / uF;
  float sinAlt = (uSinLat + g.y * uCosLat) / sqrt(1.0 + dot(g, g));
  float altDeg = degrees(asin(clamp(sinAlt, -1.0, 1.0)));
  float X = altDeg > 0.0 ? 1.0 / (sin(radians(altDeg)) + 0.50572 * pow(altDeg + 6.07995, -1.6364)) : 40.0;
  float ext = pow(10.0, -0.4 * 0.22 * (X - 1.0));
  vec3 col = vCol * pow(vec3(1.0, 0.94, 0.82), vec3(min(X - 1.0, 6.0) * 0.35));
  float I = clamp((core + glow) * tail * env * ext * uFade, 0.0, 1.0);
  if (I < 0.0015) discard;
  outColor = vec4(col * I, I);
}`;

const QUAD_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
uniform vec4 uRect; // device px: x0, y0, x1, y1
uniform vec2 uView;
void main() {
  vec2 p = mix(uRect.xy, uRect.zw, aPos);
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
}`;

const DUNE_FS = `#version 300 es
precision highp float;
uniform vec2 uView;
uniform float uScale;
uniform float uTop;
uniform float uH;
uniform float uVh;
uniform float uVw;
uniform sampler2D uField;  // OKLab; row 0 the sky, row 1 the dunes' sand
uniform vec2 uFieldMap;    // page y of texel 0's centre, CSS px per texel
uniform float uFieldN;
uniform float uFront[65];
uniform float uBack[65];
uniform float uPeakU;
out vec4 outColor;
float prof(float u, bool front) {
  float t = clamp(u, 0.0, 1.0) * 64.0;
  int i = int(min(floor(t), 63.0));
  float f = t - float(i);
  return front ? mix(uFront[i], uFront[i + 1], f) : mix(uBack[i], uBack[i + 1], f);
}
vec3 field(float y, float row) {
  float x = clamp((y - uFieldMap.x) / uFieldMap.y + 0.5, 0.5, uFieldN - 0.5) / uFieldN;
  return texture(uField, vec2(x, row)).rgb;
}
vec3 oklabToSrgb(vec3 c) {
  float l_ = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
  float m_ = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
  float s_ = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
  float l = l_ * l_ * l_;
  float m = m_ * m_ * m_;
  float s = s_ * s_ * s_;
  vec3 lin = vec3(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
                  -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
                  -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);
  lin = clamp(lin, 0.0, 1.0);
  vec3 lo = lin * 12.92;
  vec3 hi = 1.055 * pow(lin, vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), lin));
}
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, uView.y - gl_FragCoord.y);
  float y = uTop + px.y / uScale;
  float u = px.x / uScale / uVw;
  float fy = uH - prof(u, true) * uVh;
  float by = uH - prof(u, false) * uVh;
  float cf = clamp((y - fy) * uScale + 0.5, 0.0, 1.0);
  float cb = clamp((y - by) * uScale + 0.5, 0.0, 1.0);
  float cover = max(cf, cb);
  if (cover <= 0.0) discard;
  vec3 sky = field(y, 0.25);
  vec3 body = field(y, 0.75);
  // the far dune in the haze between the sky and the sand; the near one the sand itself, its crest just catching
  // the dawn
  vec3 back = mix(sky, body, 0.55);
  // the far dune: a little light on its crest too
  back.x += 0.03 * exp(-max(0.0, y - by) / 3.0);
  // the near dune, as DSC_5104 has it: the windward side in the light, its crest catching the dawn, ripples running
  // along the slope (wider apart nearer the eye), the slip face past the crest in shade
  float below = max(0.0, y - fy);
  float peakY = uH - prof(uPeakU, true) * uVh;
  float dd = max(0.0, y - peakY) / uVw;
  float depth = below / (uH + 8.0 - fy);
  // the slip face's edge curves down and away from the crest; the shade thins out toward the horizon, so it never
  // meets the ground below as an edge
  float slip = smoothstep(-0.004, 0.025, u - uPeakU + 0.5 * dd - 2.2 * dd * dd) * (1.0 - smoothstep(0.25, 0.85, depth));
  vec3 near = body;
  near.x += 0.045 * exp(-below / 5.0) * (1.0 - slip);
  near.x += 0.025 * exp(-below / (0.06 * uVh)) * (1.0 - slip);
  float ph = log(1.0 + below / 6.0) * 9.0 + u * 3.0;
  float rip = pow(0.5 + 0.5 * cos(ph), 8.0) * smoothstep(0.0, 0.05, depth) * (1.0 - smoothstep(0.55, 1.0, depth)) * (1.0 - slip);
  near.x += 0.011 * rip;
  near.x -= 0.075 * slip;
  near.yz *= 1.0 - 0.15 * slip;
  vec3 lab = mix(back, near, cf);
  float fade = 1.0 - smoothstep(uH + 16.0, uH + 48.0, y);
  float a = cover * fade;
  vec3 rgb = oklabToSrgb(lab);
  rgb += (hash(gl_FragCoord.xy) + hash(gl_FragCoord.yx + 17.0) - 1.0) / 255.0;
  outColor = vec4(clamp(rgb, 0.0, 1.0) * a, a);
}`;

// --- the stars ----------------------------------------------------------------------------------------------------
interface Prepared {
  /** per instance: tanP, H0, intensity, width (CSS px) | r, g, b, magnitude */
  star: Float32Array;
  col: Float32Array;
  /** instances with magnitude at or under each tier's limit (they are sorted brightest first) */
  countFor: (magMax: number) => number;
  mags: Float32Array;
}

function prepare(f: StarsFile): Prepared {
  const stars = decodeStars(f);
  const jd = julianDate(T0);
  const P = precessionMatrix(jd);
  const lst = gmstDeg(jd) + CAMP_LON;
  const rows: number[][] = [];
  for (const s of stars) {
    const v = apply(P, s.v);
    const dec = Math.asin(Math.max(-1, Math.min(1, v[2])));
    const p = Math.PI / 2 - dec;
    if (p > MAX_POLAR_DEG * DEG) continue;
    const ra = Math.atan2(v[1], v[0]);
    const H0 = lst * DEG - ra;
    // brightness: a gentle power of the flux (a long stack keeps the faint stars, as IMG_1617 does); width with it,
    // from about one device pixel for the faintest to three for the brightest
    const I = Math.min(1, 0.95 * Math.pow(10, -0.4 * 0.25 * (s.mag - 1.2)));
    const w = 0.6 + 1.3 * I;
    const c = starColour(s.bv).map((x) => x / 255);
    // the camera's rendering: IMG_1617's and the clip's trails are blue-white with the odd warm one, so the B-V colour
    // is taken part way to a cool white; normalised so the brightest channel is 1
    const cool = [0.84, 0.91, 1];
    const sat = c.map((x, k) => x * 0.55 + cool[k] * 0.45);
    const mx = Math.max(...sat);
    rows.push([Math.tan(p), H0, I, w, sat[0] / mx, sat[1] / mx, sat[2] / mx, s.mag]);
  }
  rows.sort((a, b) => a[7] - b[7]);
  const star = new Float32Array(rows.length * 4);
  const col = new Float32Array(rows.length * 4);
  const mags = new Float32Array(rows.length);
  rows.forEach((r, i) => {
    star.set(r.slice(0, 4), i * 4);
    col.set(r.slice(4, 8), i * 4);
    mags[i] = r[7];
  });
  const countFor = (m: number) => {
    let n = 0;
    while (n < mags.length && mags[n] <= m) n++;
    return n;
  };
  return { star, col, countFor, mags };
}

// --- the renderer -------------------------------------------------------------------------------------------------
class SkyGL {
  gl: WebGL2RenderingContext;
  trail: WebGLProgram;
  dune: WebGLProgram;
  segVao: WebGLVertexArrayObject;
  quadVao: WebGLVertexArrayObject;
  starBuf: WebGLBuffer;
  colBuf: WebGLBuffer;
  fieldTex: WebGLTexture;
  count = 0;
  fieldN = 1;
  fieldMap: [number, number] = [0, 1];
  uT = new Map<string, WebGLUniformLocation | null>();
  uD = new Map<string, WebGLUniformLocation | null>();

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.trail = this.program(TRAIL_VS, TRAIL_FS);
    this.dune = this.program(QUAD_VS, DUNE_FS);
    // the strip: SEGS+1 pairs along the arc
    const seg = new Float32Array((SEGS + 1) * 4);
    for (let k = 0; k <= SEGS; k++) seg.set([k / SEGS, -1, k / SEGS, 1], k * 4);
    this.segVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.segVao);
    const sb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, sb);
    gl.bufferData(gl.ARRAY_BUFFER, seg, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.starBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.starBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);
    this.colBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.colBuf);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(2, 1);
    this.quadVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.quadVao);
    const qb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.fieldTex = gl.createTexture()!;
    for (const n of ['uView', 'uPole', 'uF', 'uRot', 'uArc', 'uScale', 'uGlow', 'uTop', 'uEnv', 'uStory', 'uDawn', 'uVh', 'uVw', 'uSinLat', 'uCosLat', 'uFade', 'uFront', 'uBack'])
      this.uT.set(n, gl.getUniformLocation(this.trail, n));
    for (const n of ['uRect', 'uView', 'uScale', 'uTop', 'uH', 'uVh', 'uVw', 'uField', 'uFieldMap', 'uFieldN', 'uFront', 'uBack', 'uPeakU'])
      this.uD.set(n, gl.getUniformLocation(this.dune, n));
  }

  program(vs: string, fs: string): WebGLProgram {
    const gl = this.gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`night sky shader: ${gl.getShaderInfoLog(s)}`);
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`night sky program: ${gl.getProgramInfoLog(p)}`);
    return p;
  }

  setStars(p: Prepared) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.starBuf);
    gl.bufferData(gl.ARRAY_BUFFER, p.star, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.colBuf);
    gl.bufferData(gl.ARRAY_BUFFER, p.col, gl.STATIC_DRAW);
    this.count = p.mags.length;
  }

  /** The ground's colours over the dunes' band, as a two-row OKLab texture. */
  setField(data: Float32Array, n: number, y0: number, step: number) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.fieldTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, n, 2, 0, gl.RGBA, gl.FLOAT, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.fieldN = n;
    this.fieldMap = [y0, step];
  }
}

// --- the layer ----------------------------------------------------------------------------------------------------
const titleK = (f: number) => {
  const w = TITLE_WINDOW;
  const sm = (x: number) => {
    const c = Math.min(1, Math.max(0, x));
    return c * c * (3 - 2 * c);
  };
  return Math.min(sm((f - w.in0) / (w.in1 - w.in0)), 1 - sm((f - w.out0) / (w.out1 - w.out0)));
};
/** Flung past, the title stays whole this long from when it was first whole, then fades. */
const TITLE_GRACE_S = 1.7;
const TITLE_FADE_S = 0.35;

const FRONT = Float32Array.from({ length: 65 }, (_, i) => frontCrest(i / 64));
const BACK = Float32Array.from({ length: 65 }, (_, i) => backCrest(i / 64));

let starsPromise: Promise<Prepared> | null = null;
const loadStars = () =>
  (starsPromise ??= fetch(starsUrl)
    .then((r) => r.json())
    .then((f: StarsFile) => prepare(f)));
// start the fetch with the page: the slot is a screen down
loadStars().catch(() => {});

registerRoomLayer('sand-to-sea', {
  animate: true,
  mount(hosts: LayerHosts, st0: LayerState) {
    const room = hosts.room;
    const host = room.querySelector<HTMLElement>('[data-sts-slot="night-sky"]');
    const pass = host?.parentElement ?? null;
    const story = room.querySelector<HTMLElement>('#story-star-trail');
    const open = room.querySelector<HTMLElement>('[data-sts-night-open]');
    const title = room.querySelector<HTMLElement>('[data-sts-sky-title]');
    if (!host || !pass || !story || !open) return;

    const canvas = document.createElement('canvas');
    canvas.className = 'sts-night__canvas';
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false });
    let sky: SkyGL | null = null;
    try {
      if (gl) sky = new SkyGL(gl);
    } catch (e) {
      console.error(e);
      sky = null;
    }

    const gov = governor();
    let tier = gov.tier;
    gov.onChange((t) => {
      tier = t;
      dirty = true;
    });

    // layout, read on mount and on layout changes only
    let G: NightGeom | null = null;
    let colLeft = 0;
    let vw = 0;
    let vh = 0;
    let desk = true;
    let ends: { top: Lab; sand: Lab } | null = null;
    let fieldKey = '';
    const measure = () => {
      const Y = window.scrollY;
      const pr = pass.getBoundingClientRect();
      const sr = story.getBoundingClientRect();
      const or = open.getBoundingClientRect();
      const hr = host.getBoundingClientRect();
      vw = document.documentElement.clientWidth;
      vh = window.innerHeight;
      colLeft = hr.left;
      desk = window.innerWidth >= RAIL_MIN_W;
      const was = G;
      G = nightGeom(pr.top + Y, pr.bottom + Y, sr.top + Y, or.top + Y, vh);
      // the page's layout moved under the title (photographs arriving on a reload part way down): its hold starts over
      if (was && Math.abs(was.open - G.open) > 1) wholeAt = -1;
      canvas.style.left = `${-colLeft}px`;
      canvas.style.width = `${vw}px`;
      canvas.style.height = `${Math.round(vh * (1 + 2 * MARGIN))}px`;
      if (title) title.style.setProperty('--sts-held-left', `${title.getBoundingClientRect().left}px`);
      buildField();
      dirty = true;
    };
    const buildField = () => {
      if (!sky || !G || !ends) return;
      const step = 2;
      const y0 = G.horizon - 0.3 * G.vh;
      const y1 = G.gapBot;
      const key = `${y0}|${y1}|${ends.top.join()}|${ends.sand.join()}`;
      if (key === fieldKey) return;
      fieldKey = key;
      const n = Math.max(2, Math.ceil((y1 - y0) / step) + 1);
      const data = new Float32Array(n * 2 * 4);
      for (let i = 0; i < n; i++) {
        const y = y0 + i * step;
        const s = skyLab(Math.min(y, G.horizon), G, ends.top);
        const b = bodyLab(y, G, ends.sand);
        data.set([s[0], s[1], s[2], 1], i * 4);
        data.set([b[0], b[1], b[2], 1], (n + i) * 4);
      }
      sky.setField(data, n, y0, step);
    };
    onNightEnds((top, sand) => {
      ends = { top, sand };
      buildField();
      dirty = true;
    });

    let prepared: Prepared | null = null;
    let fadeFrom = -1;
    loadStars()
      .then((p) => {
        prepared = p;
        sky?.setStars(p);
        // arriving while the sky is on screen (a slow network): the trails come up over half a second, once
        if (onScreen) fadeFrom = performance.now();
        dirty = true;
      })
      .catch((e) => console.error('night sky: no star catalogue', e));

    // the clock
    let hours = pinned ?? HOURS0;
    let lastNow = 0;
    let onScreen = false;
    let dirty = true;
    let lastDraw = 0;
    let lastTy = NaN;
    let lastHours = NaN;
    let lastTier = -1;
    let wholeAt = -1;
    let lastTitle = '';
    let still = false;
    const stats = { drawMs: 0, frames: 0, hours: 0, tier: 0, scale: 0, stars: 0, canvas: [0, 0] as [number, number] };
    (window as unknown as { __nightsky: unknown }).__nightsky = { stats, geom: () => G };

    const sizeCanvas = (scale: number) => {
      const w = Math.round(vw * scale);
      const h = Math.round(vh * (1 + 2 * MARGIN) * scale);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      stats.canvas = [w, h];
    };

    const draw = (ty: number, scale: number, fade: number) => {
      if (!sky || !G) return;
      const t0 = performance.now();
      const glc = sky.gl;
      const T = TIERS[Math.min(4, tier)];
      sizeCanvas(scale);
      glc.viewport(0, 0, canvas.width, canvas.height);
      glc.clearColor(0, 0, 0, 0);
      glc.clear(glc.COLOR_BUFFER_BIT);
      glc.enable(glc.BLEND);
      glc.blendFunc(glc.ONE, glc.ONE_MINUS_SRC_ALPHA);
      const top = G.gapTop + ty; // page y of the canvas's top row
      const view: [number, number] = [canvas.width, canvas.height];
      const poleX = colLeft + (vw - colLeft) * 0.6;
      // the trails
      if (prepared) {
        const n = prepared.countFor(T.magMax);
        stats.stars = n;
        const u = (k: string) => sky!.uT.get(k) ?? null;
        glc.useProgram(sky.trail);
        glc.uniform2f(u('uView'), view[0], view[1]);
        glc.uniform2f(u('uPole'), poleX * scale, (G.poleY - top) * scale);
        glc.uniform1f(u('uF'), G.F * scale);
        glc.uniform1f(u('uRot'), hours * SIDEREAL_RATE * 15 * DEG);
        glc.uniform1f(u('uArc'), ARC_DEG * DEG);
        glc.uniform1f(u('uScale'), scale);
        glc.uniform1f(u('uGlow'), T.glow ? 1 : 0);
        glc.uniform1f(u('uTop'), top);
        glc.uniform4f(u('uEnv'), G.gapTop + 0.02 * G.vh, G.storyTop + 0.1 * G.vh, G.open - 0.05 * G.vh, G.open + 0.15 * G.vh);
        glc.uniform1f(u('uStory'), 0.4);
        glc.uniform3f(u('uDawn'), G.horizon - 0.95 * G.vh, G.horizon - 0.12 * G.vh, G.horizon);
        glc.uniform1f(u('uVh'), G.vh);
        glc.uniform1f(u('uVw'), vw);
        glc.uniform1f(u('uSinLat'), Math.sin(CAMP_LAT * DEG));
        glc.uniform1f(u('uCosLat'), Math.cos(CAMP_LAT * DEG));
        glc.uniform1f(u('uFade'), fade);
        glc.uniform1fv(u('uFront'), FRONT);
        glc.uniform1fv(u('uBack'), BACK);
        glc.bindVertexArray(sky.segVao);
        glc.drawArraysInstanced(glc.TRIANGLE_STRIP, 0, (SEGS + 1) * 2, n);
      }
      // the dunes, where their band is in the canvas
      const b0 = G.horizon - 0.22 * G.vh;
      const b1 = G.horizon + 50;
      if (ends && b1 > top && b0 < top + vh * (1 + 2 * MARGIN)) {
        const u = (k: string) => sky!.uD.get(k) ?? null;
        glc.useProgram(sky.dune);
        glc.uniform4f(u('uRect'), 0, Math.max(0, (b0 - top) * scale), view[0], Math.min(view[1], (b1 - top) * scale));
        glc.uniform2f(u('uView'), view[0], view[1]);
        glc.uniform1f(u('uScale'), scale);
        glc.uniform1f(u('uTop'), top);
        glc.uniform1f(u('uH'), G.horizon);
        glc.uniform1f(u('uVh'), G.vh);
        glc.uniform1f(u('uVw'), vw);
        glc.activeTexture(glc.TEXTURE0);
        glc.bindTexture(glc.TEXTURE_2D, sky.fieldTex);
        glc.uniform1i(u('uField'), 0);
        glc.uniform2f(u('uFieldMap'), sky.fieldMap[0], sky.fieldMap[1]);
        glc.uniform1f(u('uFieldN'), sky.fieldN);
        glc.uniform1fv(u('uFront'), FRONT);
        glc.uniform1fv(u('uBack'), BACK);
        glc.uniform1f(u('uPeakU'), PEAK_U);
        glc.bindVertexArray(sky.quadVao);
        glc.drawArrays(glc.TRIANGLE_STRIP, 0, 4);
      }
      glc.bindVertexArray(null);
      stats.drawMs = performance.now() - t0;
      stats.frames++;
      stats.hours = hours;
      stats.tier = tier;
      stats.scale = scale;
    };

    const updateTitle = (st: LayerState): boolean => {
      if (!title || !G) return false;
      const f = (st.scrollY - G.open) / G.vh;
      const k = titleK(f);
      let shown = k;
      let grace = 0;
      if (!st.reducedMotion) {
        if (k >= 0.999 && wholeAt < 0) wholeAt = st.now;
        if (wholeAt >= 0) {
          const age = (st.now - wholeAt) / 1000;
          grace = age < TITLE_GRACE_S ? 1 : 1 - Math.min(1, (age - TITLE_GRACE_S) / TITLE_FADE_S);
          shown = Math.max(k, grace);
          if (k <= 0 && grace <= 0) wholeAt = -1;
        }
      }
      const held = grace > 0 && k < 1;
      const key = `${shown.toFixed(3)}|${held}`;
      if (key !== lastTitle) {
        lastTitle = key;
        title.style.opacity = shown.toFixed(3);
        title.style.visibility = shown > 0 ? 'visible' : 'hidden';
        title.classList.toggle('is-held', held);
      }
      return held || (wholeAt >= 0 && grace > 0 && grace < 1);
    };

    let titleBusy = false;
    const frame = (st: LayerState) => {
      if (!G) return;
      titleBusy = updateTitle(st);
      const Y = st.scrollY;
      const visible = Y + st.vh > G.gapTop && Y < G.gapBot && !document.hidden;
      const wasOn = onScreen;
      onScreen = visible;
      if (!visible) {
        lastNow = 0;
        return;
      }
      if (!sky) return;
      const T = TIERS[Math.min(4, tier)];
      still = st.reducedMotion || !desk || T.fps === 0;
      // the clock runs only while the sky is on screen, at its own pace; held by ?sky and in the still
      const now = st.now;
      if (pinned === null) {
        if (still) hours = STILL_HOURS;
        else {
          if (!wasOn && hours === STILL_HOURS) hours = HOURS0;
          if (lastNow && wasOn) hours += (Math.min(100, now - lastNow) / 1000) * CLOCK_RATE;
        }
      }
      lastNow = now;
      // 30 fps at tier 3
      if (T.fps === 30 && now - lastDraw < 30 && !dirty) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const scale = T.devicePx ? dpr : 1;
      const span = vh * (1 + 2 * MARGIN);
      const ty = Math.round(Math.max(0, Math.min(G.gapBot - G.gapTop - span, Y - MARGIN * vh - G.gapTop)));
      let fade = 1;
      if (fadeFrom >= 0) {
        fade = Math.min(1, (now - fadeFrom) / 500);
        if (fade >= 1) fadeFrom = -1;
      }
      if (!dirty && ty === lastTy && hours === lastHours && tier === lastTier && fade === 1) return;
      canvas.style.transform = `translate3d(0, ${ty}px, 0)`;
      draw(ty, scale, fade);
      dirty = false;
      lastTy = ty;
      lastHours = hours;
      lastTier = tier;
      lastDraw = now;
    };

    if (gl) {
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        sky = null;
      });
      canvas.addEventListener('webglcontextrestored', () => {
        try {
          sky = new SkyGL(gl);
          if (prepared) sky.setStars(prepared);
          fieldKey = '';
          buildField();
          dirty = true;
        } catch {
          sky = null;
        }
      });
    }

    measure();
    let lastSt = st0;
    const again = () =>
      requestAnimationFrame(() => {
        measure();
        frame(lastSt);
      });
    if ('ResizeObserver' in window) new ResizeObserver(again).observe(room);
    window.addEventListener('load', again);
    this.frame = (st: LayerState) => {
      lastSt = st;
      frame(st);
    };
    this.wants = (st: LayerState) => {
      if (titleBusy) return true;
      if (!G) return false;
      const on = st.scrollY + st.vh > G.gapTop && st.scrollY < G.gapBot;
      return on && !st.reducedMotion && desk && TIERS[Math.min(4, tier)].fps > 0 && (pinned === null || fadeFrom >= 0);
    };
    frame(st0);
  },
  frame() {},
  wants() {
    return false;
  },
});
