// The aurora drawn in code, in WebGL, on a panorama (bearing across, elevation up, one angular scale
// both ways), from a few luminous curtains standing on an arc of the sky, the way the real thing
// stands on a line of field-aligned precipitation.
//
// The geometry is the physical one, simplified. Each curtain is a vertical sheet whose foot is a
// line in the horizontal plane: an arc along magnetic east-west at a distance D towards magnetic
// north, folded by smooth noise (long swings, shorter folds and small curls, all slow in time, larger
// when the field is disturbed). The foot line is sampled point by point and each point projected to
// its own bearing and distance s, so a fold seen at an angle doubles back on the screen as an S, the
// way folds look from the ground, rather than dipping into a V. A line of sight at elevation e meets
// the sheet at height h = s tan(e) + s^2 / 2R, and the light is a function of that height: the lower
// border near 105 km (lower in a substorm) is the brightest part but soft, green (557.7 nm) fading
// upward through the rays, which reach their own uneven heights; red (630 nm) high up when the field
// is well disturbed; a faint pink fringe under the border only near the night's peak. A sheet is
// optically thin, so where the line of sight runs along it (a fold seen edge-on, the arc's far ends)
// it is brighter by the path length, and where folds overlap their light adds.
//
// Two passes. The curtains are drawn as strips of quads (one per sample along the foot line,
// from under the lower border to above the tallest ray) into an offscreen buffer at the canvas's
// resolution, adding light. The composite pass blurs that a little across (a sheet has thickness),
// adds the diffuse glow and the veil, the twilight and the night sky's own light, applies extinction
// and the brightness from the record, soft-clips, and writes premultiplied light over the page.
//
// Everything that varies comes in from the activity signal (activity.ts); the page decides which
// minute is playing. The canvas is rendered at half resolution (the light is soft).

export interface AuroraParams {
  /** CSS px of the viewport the canvas covers */
  vw: number;
  vh: number;
  /** y (CSS px) of elevation zero */
  horizonY: number;
  /** CSS px per degree, both axes */
  ppd: number;
  /** bearing at CSS x = 0, degrees */
  bearing0: number;
  /** bearing of magnetic north, degrees */
  magNorth: number;
  /** signed distance of the main arc, km (positive: towards magnetic north) */
  arcKm: number;
  intensity: number;
  restless: number;
  activity: number;
  /** overall gain: 1 in an open sky band, lower behind the content (and with the ground's darkness) */
  gain: number;
  /** seconds, for the breathing; scroll does not move it */
  time: number;
  /** sun altitude (degrees) and azimuth, for the twilight glow */
  sunAlt: number;
  sunAz: number;
  /** the rail's width (CSS px): the light is dimmed behind it */
  railW: number;
  /** hover: centre (CSS px), radius, strength 0..1, and the pointer's x for the lean */
  hover: [number, number, number, number];
  leanX: number;
  /** how far an open band deepens the ground above the horizon, 0..1 */
  dark: number;
  /** degrees over which the light fades out at the horizon when no land is drawn */
  soft: number;
  /** palette, linear-ish sRGB 0..1 */
  green: [number, number, number];
  teal: [number, number, number];
  pink: [number, number, number];
  red: [number, number, number];
}

const R_EARTH = 6371;
/** samples along each curtain's foot line */
const N_SAMPLES = 200;
/** floats per vertex: x, y (CSS px), s, u, hl, top, w, foot */
const STRIDE = 8;

// --- noise, for the geometry (JS side) -------------------------------------------------------------

function hash1(i: number): number {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
/** 1D gradient noise with a quintic fade: smooth to the second derivative, about -1..1. */
function gnoise(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const g0 = hash1(i) * 2 - 1;
  const g1 = hash1(i + 1) * 2 - 1;
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  return (g0 * f * (1 - u) + g1 * (f - 1) * u) * 2.2;
}
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

interface Curtain {
  /** distance of the unfolded arc, km towards magnetic north */
  D: number;
  seed: number;
  weight: number;
}

/**
 * The curtains for a state of the field: the main arc where the record puts it; as the field is
 * disturbed, a fainter arc equatorward of it (nearer, so higher in the sky and taller), and in a
 * storm more poleward (farther, lower, fainter). A secondary arc never sits overhead, where a sheet
 * is seen edge-on as a line from the horizon to the zenith.
 */
function curtains(arc: number, a: number): Curtain[] {
  const away = (d: number) => smoothstep(70, 170, Math.abs(d));
  const eq = arc - 110 - 60 * a;
  const pole = arc + 120 + 60 * a;
  const far = arc + 260;
  const farther = arc + 360;
  return [
    { D: farther, seed: 5, weight: smoothstep(0.6, 0.9, a) * 0.45 * away(farther) },
    { D: far, seed: 4, weight: smoothstep(0.62, 0.9, a) * 0.5 * away(far) },
    { D: pole, seed: 2, weight: smoothstep(0.45, 0.85, a) * 0.5 * away(pole) },
    { D: arc, seed: 1, weight: 1 },
    { D: eq, seed: 3, weight: smoothstep(0.32, 0.7, a) * 0.6 * away(eq) },
  ];
}

const VERT_STRIP = `
attribute vec4 a0; // x, y (CSS px), s (km), u (km along)
attribute vec4 a1; // lower border height, ray top height (km), brightness, km per CSS px across
uniform vec2 uView; // CSS px
varying float vS;
varying float vU;
varying float vHl;
varying float vTop;
varying float vW;
varying float vFoot;
void main(){
  vS = a0.z; vU = a0.w; vHl = a1.x; vTop = a1.y; vW = a1.z; vFoot = a1.w;
  gl_Position = vec4(a0.x / uView.x * 2.0 - 1.0, 1.0 - a0.y / uView.y * 2.0, 0.0, 1.0);
}
`;

const FRAG_STRIP = `
precision highp float;
uniform float uResY;    // canvas px
uniform float uScale;   // canvas px per CSS px
uniform float uHorizon; // CSS px
uniform float uPpd;
uniform float uT;
uniform float uRest;
uniform float uAct;
uniform float uLeanX;
uniform float uOut;     // scale of what is stored (1 in a float buffer, less in 8 bits)
uniform vec3 uGreen;
uniform vec3 uTeal;
uniform vec3 uPink;
uniform vec3 uRed;
varying float vS;
varying float vU;
varying float vHl;
varying float vTop;
varying float vW;
varying float vFoot;
const float R = 6371.0;

float hash(float n){ return fract(sin(n) * 43758.5453123); }
float noise1(float x){
  float i = floor(x); float f = fract(x);
  float u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(hash(i), hash(i + 1.0), u);
}
// an octave's weight: fades out as its wavelength (km) comes near two canvas pixels at this distance
float band(float lambda, float pxKm){ return smoothstep(2.0, 5.0, lambda / pxKm); }

void main(){
  if (vW < 0.0005) discard;
  float y = (uResY - gl_FragCoord.y) / uScale;
  float e = (uHorizon - y) / uPpd;
  float te = tan(radians(clamp(e, -10.0, 89.5)));
  float h = vS * te + vS * vS / (2.0 * R);
  float rel = h - vHl;
  float pxKm = vFoot / uScale;
  // hover lean: the rays tilt towards the pointer, more the higher they reach
  float uu = vU + uLeanX * clamp(rel / 150.0, 0.0, 1.5);
  float t = uT;
  // the rays: three scales along the sheet, drifting slowly (faster when the field is restless);
  // the finest fade out where they would be finer than the screen can show
  float drift = t * (0.25 + 2.2 * uRest);
  float b1 = band(4.0, pxKm);
  float b2 = band(13.0, pxKm);
  float r1 = mix(0.5, noise1(uu * 0.21 + drift), b1);
  float r1b = mix(0.5, noise1(uu * 0.34 - drift * 0.7 + 40.0), b1);
  float r2 = mix(0.5, noise1(uu * 0.075 - drift * 0.3 + 7.0), b2);
  float r3 = noise1(uu * 0.02 + t * 0.008 + 3.0);
  float sharp = 1.3 + 2.6 * uRest + 1.4 * uAct;
  float fine = 0.5 * (pow(r1, sharp) + pow(r1b, sharp + 0.6));
  // brightness of a ray, and its own height: uneven, from the coarse and middle scales
  float rays = 0.35 + 0.9 * fine * (0.5 + r2) + 0.35 * r2;
  float topF = vHl + (vTop - vHl) * (0.35 + 0.75 * r2 * (0.55 + 0.45 * r3) + 0.25 * fine);
  // the lower border: soft, a quick rise with a broad glow under it
  float below = min(rel, 0.0);
  float ab = max(rel, 0.0);
  float rise = 0.6 * exp(below / (3.6 + 2.0 * (1.0 - uRest))) + 0.4 * exp(below / 15.0);
  // brightest just above the border, then the rays' long faint tails up to each ray's top
  float body = exp(-ab / (8.0 + 10.0 * (1.0 - uAct))) * (0.85 + 0.15 * smoothstep(0.0, 3.0, rel));
  float tail = exp(-ab / (34.0 + 46.0 * uAct)) * smoothstep(topF, topF - 45.0, h);
  float g = rise * (body * (0.55 + 0.5 * rays) + tail * 0.8 * rays);
  // red-violet tops, high and diffuse, only when the field is well disturbed
  float redAmt = smoothstep(0.75, 0.97, uAct) * 0.07;
  float rd = exp(-pow((h - 225.0 - 40.0 * r3) / (60.0 + 25.0 * uAct), 2.0)) * redAmt * (0.3 + 0.7 * r2);
  // a faint pink fringe under the green border, only near a strong substorm's peak
  float pinkAmt = smoothstep(0.8, 0.98, uAct) * (0.4 + 0.6 * uRest) * 0.14;
  float pk = exp(-pow((rel + 4.0) / 5.0, 2.0)) * pinkAmt * (0.4 + rays);
  vec3 col = mix(uGreen, uTeal, clamp(0.08 + ab / 150.0, 0.0, 0.7));
  vec3 light = (col * g + uRed * rd + uPink * pk) * vW;
  gl_FragColor = vec4(light * uOut, 1.0);
}
`;

const VERT_QUAD = `
attribute vec2 p;
void main(){ gl_Position = vec4(p, 0.0, 1.0); }
`;

const FRAG_COMPOSITE = `
precision highp float;
uniform sampler2D uTex;
uniform vec2 uRes;      // canvas px
uniform float uScale;   // canvas px per CSS px
uniform float uHorizon; // CSS px
uniform float uPpd;
uniform float uB0;
uniform float uMagN;
uniform float uArc;
uniform float uInt;
uniform float uAct;
uniform float uGain;
uniform float uT;
uniform float uSunAlt;
uniform float uSunAz;
uniform float uRail;
uniform vec4 uHover;
uniform vec3 uGreen;
uniform vec3 uTeal;
uniform float uDark;
uniform float uSoft;
uniform float uIn;      // 1 / the strips' storage scale

const float R = 6371.0;
float hash(float n){ return fract(sin(n) * 43758.5453123); }
float noise1(float x){
  float i = floor(x); float f = fract(x);
  float u = f * f * (3.0 - 2.0 * f);
  return mix(hash(i), hash(i + 1.0), u);
}
float noise2(vec2 x){
  vec2 i = floor(x); vec2 f = fract(x);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float n = i.x + i.y * 57.0;
  return mix(mix(hash(n), hash(n + 1.0), u.x), mix(hash(n + 57.0), hash(n + 58.0), u.x), u.y);
}

void main(){
  vec2 frag = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;  // CSS px, y down
  float x = frag.x;
  float b = uB0 + x / uPpd;
  float e = (uHorizon - frag.y) / uPpd;
  if (e < -2.0 - uSoft) { gl_FragColor = vec4(0.0); return; }
  float ee = max(e, 0.05);

  // the curtains, blurred a little across: a sheet has thickness, and a fold's edge is soft
  vec2 tc = gl_FragCoord.xy / uRes;
  float dx = 1.0 / uRes.x;
  vec3 light = (texture2D(uTex, tc).rgb * 0.24
    + (texture2D(uTex, tc + vec2(dx, 0.0)).rgb + texture2D(uTex, tc - vec2(dx, 0.0)).rgb) * 0.18
    + (texture2D(uTex, tc + vec2(2.0 * dx, 0.0)).rgb + texture2D(uTex, tc - vec2(2.0 * dx, 0.0)).rgb) * 0.1
    + (texture2D(uTex, tc + vec2(3.0 * dx, 0.0)).rgb + texture2D(uTex, tc - vec2(3.0 * dx, 0.0)).rgb) * 0.04
    + (texture2D(uTex, tc + vec2(0.0, 1.0 / uRes.y)).rgb + texture2D(uTex, tc - vec2(0.0, 1.0 / uRes.y)).rgb) * 0.06) * uIn;

  // the veil: when the field is well disturbed the whole sky between and behind the curtains glows a
  // faint green, patchy, strongest in the middle heights of the sky
  {
    float va = smoothstep(0.42, 0.85, uAct);
    float n = noise2(vec2(b * 0.035 + uT * 0.002, ee * 0.05 - uT * 0.001)) * 0.6 + noise2(vec2(b * 0.11, ee * 0.15 + uT * 0.003)) * 0.4;
    float shape = smoothstep(0.0, 10.0, ee) * exp(-ee / 50.0);
    light += mix(uGreen, uTeal, 0.35) * va * (0.03 + 0.1 * uInt) * shape * (0.45 + 0.9 * n);
  }

  // atmospheric extinction (Kasten and Young air mass), stronger for blue
  float am = 1.0 / (sin(radians(ee)) + 0.50572 * pow(ee + 6.07995, -1.6364));
  vec3 ext = exp(-vec3(0.10, 0.07, 0.16) * (am - 1.0) * 0.6);
  light *= ext;

  // brightness from the record, with a floor so the quiet arc is still there; none while the sun is
  // less than four degrees down, full only once it is thirteen degrees down (the sky is too bright before)
  float dep = -uSunAlt;
  float bright = (0.32 + 1.25 * pow(uInt, 0.85)) * uGain * smoothstep(4.0, 13.0, dep);
  light *= bright * 0.95;

  // twilight: the sky's own glow while the sun is less than 18 degrees down, strongest low and
  // towards the sun's azimuth; it fades with the sun's depression
  float tw = smoothstep(18.0, 4.0, dep);
  float toward = 0.5 + 0.5 * cos(radians(b - uSunAz));
  vec3 twc = mix(vec3(0.05, 0.11, 0.24), vec3(0.22, 0.20, 0.28), toward * smoothstep(9.0, 2.0, dep));
  light += twc * tw * exp(-ee / (10.0 + 14.0 * tw)) * 0.9 * uGain;
  // the night sky's own brightness, rising towards the horizon with the air mass (the curtains'
  // light scattered, airglow): it keeps the land a shade darker than the sky above it
  light += vec3(0.016, 0.034, 0.030) * (1.0 - exp(-0.35 * am)) * (0.5 + 0.9 * uInt) * uGain * smoothstep(4.0, 13.0, dep);
  // airglow, a very faint green band about ten degrees up on a dark night
  light += vec3(0.008, 0.018, 0.010) * exp(-pow((ee - 10.0) / 8.0, 2.0)) * smoothstep(12.0, 18.0, dep) * uGain;

  // hover: the curtain behind the photograph brightens gently around it
  if (uHover.w > 0.001) {
    float d = length(frag - uHover.xy) / max(uHover.z, 1.0);
    light *= 1.0 + 0.55 * uHover.w * exp(-d * d * 1.4);
  }
  // behind the rail, faint
  light *= mix(0.22, 1.0, smoothstep(uRail - 60.0, uRail + 80.0, x));
  // below the horizon the land takes over (the silhouette layer draws it); with no land drawn (the
  // band has scrolled away) the light fades out softly instead of stopping at a line
  light *= smoothstep(-2.0 - uSoft, uSoft * 0.6, e);

  // soft-clip so bright curtains saturate like light, not like paint: on the brightest channel, so a
  // bright curtain stays green (as in a photograph) instead of washing to white
  float lm = max(light.r, max(light.g, light.b));
  light *= lm > 1e-5 ? (1.0 - exp(-lm * 1.6)) / lm : 1.6;
  light = mix(light, vec3(1.0 - exp(-lm * 1.6)), smoothstep(1.4, 3.5, lm) * 0.35);
  // a whisper of noise against banding in the faint gradients
  light += (hash(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) - 0.5) / 255.0;
  light = max(light, 0.0);
  // an open band deepens the page's ground to a night sky above the horizon (the band is a window
  // onto the dark; the gutters keep the page's tint)
  float dark = uDark * smoothstep(-1.0, 1.5, e);
  vec3 darkCol = vec3(0.004, 0.012, 0.012) * dark;
  float m = max(light.r, max(light.g, light.b));
  // premultiplied light over that: coverage follows the light, so a faint curtain is nearly additive
  // and a bright one carries its own colour
  gl_FragColor = vec4(light + darkCol * (1.0 - m), max(dark, m));
}
`;

type GL = WebGLRenderingContext;

export class AuroraRenderer {
  readonly canvas: HTMLCanvasElement;
  private gl: GL;
  private strip: WebGLProgram;
  private comp: WebGLProgram;
  private ls: Record<string, WebGLUniformLocation | null> = {};
  private lc: Record<string, WebGLUniformLocation | null> = {};
  private quad: WebGLBuffer;
  private vbuf: WebGLBuffer;
  private verts = new Float32Array(5 * (N_SAMPLES - 1) * 6 * STRIDE);
  private fbo: WebGLFramebuffer;
  private tex: WebGLTexture;
  private texType: number;
  private outScale = 1;
  private fw = 0;
  private fh = 0;
  private aStrip0 = -1;
  private aStrip1 = -1;
  private aQuad = -1;
  scale = 0.5;

  static create(canvas: HTMLCanvasElement): AuroraRenderer | null {
    const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: true, powerPreference: 'low-power' });
    if (!gl) return null;
    try {
      return new AuroraRenderer(canvas, gl);
    } catch (e) {
      console.warn('aurora: WebGL program failed', e);
      return null;
    }
  }

  private constructor(canvas: HTMLCanvasElement, gl: GL) {
    this.canvas = canvas;
    this.gl = gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const prog = (v: string, f: string) => {
      const p = gl.createProgram()!;
      gl.attachShader(p, sh(gl.VERTEX_SHADER, v));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
      return p;
    };
    this.strip = prog(VERT_STRIP, FRAG_STRIP);
    this.comp = prog(VERT_QUAD, FRAG_COMPOSITE);
    for (const n of ['uView', 'uResY', 'uScale', 'uHorizon', 'uPpd', 'uT', 'uRest', 'uAct', 'uLeanX', 'uOut', 'uGreen', 'uTeal', 'uPink', 'uRed'])
      this.ls[n] = gl.getUniformLocation(this.strip, n);
    for (const n of ['uTex', 'uRes', 'uScale', 'uHorizon', 'uPpd', 'uB0', 'uMagN', 'uArc', 'uInt', 'uAct', 'uGain', 'uT', 'uSunAlt', 'uSunAz', 'uRail', 'uHover', 'uGreen', 'uTeal', 'uDark', 'uSoft', 'uIn'])
      this.lc[n] = gl.getUniformLocation(this.comp, n);
    this.aStrip0 = gl.getAttribLocation(this.strip, 'a0');
    this.aStrip1 = gl.getAttribLocation(this.strip, 'a1');
    this.aQuad = gl.getAttribLocation(this.comp, 'p');
    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.vbuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.verts.byteLength, gl.DYNAMIC_DRAW);
    // the offscreen buffer: half floats where the device can render to them, else 8 bits scaled down
    const hf = gl.getExtension('OES_texture_half_float');
    const hfc = gl.getExtension('EXT_color_buffer_half_float');
    this.tex = gl.createTexture()!;
    this.fbo = gl.createFramebuffer()!;
    this.texType = hf && hfc ? hf.HALF_FLOAT_OES : gl.UNSIGNED_BYTE;
    if (!this.allocTarget(4, 4)) {
      this.texType = gl.UNSIGNED_BYTE;
      if (!this.allocTarget(4, 4)) throw new Error('no render target');
    }
    this.outScale = this.texType === gl.UNSIGNED_BYTE ? 0.25 : 1;
  }

  private allocTarget(w: number, h: number): boolean {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, this.texType, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (ok) {
      this.fw = w;
      this.fh = h;
    }
    return ok;
  }

  resize(vw: number, vh: number): void {
    const w = Math.max(1, Math.round(vw * this.scale));
    const h = Math.max(1, Math.round(vh * this.scale));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    if (this.fw !== w || this.fh !== h) this.allocTarget(w, h);
  }

  /** The curtains' strips for this state, as triangles in CSS px; returns the vertex count. */
  private geometry(q: AuroraParams): number {
    const out = this.verts;
    const a = q.activity;
    const rest = q.restless;
    const t = q.time;
    const bc = q.bearing0 + q.vw / 2 / q.ppd;
    const toX = (bearing: number) => (bc - q.bearing0 + ((((bearing - bc + 540) % 360) + 360) % 360) - 180) * q.ppd;
    const elev = (h: number, s: number) => (Math.atan2(h - (s * s) / (2 * R_EARTH), s) * 180) / Math.PI;
    const kmPerPx = (Math.PI / 180) / q.ppd;
    let n = 0;
    const xs = new Float32Array(N_SAMPLES);
    const A = new Float32Array(N_SAMPLES);
    const C = new Float32Array(N_SAMPLES);
    const rec = new Float32Array(N_SAMPLES * 12);
    for (const cu of curtains(q.arcKm, a)) {
      if (cu.weight < 0.01) continue;
      const Dm = Math.max(Math.abs(cu.D), 140);
      const Umax = 2200;
      const T = Math.asinh(Umax / Dm);
      const sd = cu.seed;
      for (let j = 0; j < N_SAMPLES; j++) {
        const tau = -T + (2 * T * j) / (N_SAMPLES - 1);
        const u = Dm * Math.sinh(tau);
        // folds: the foot line wanders across the arc in long swings, shorter folds and small curls,
        // slowly in time; a little shear along the arc lets the folds roll over
        const fc =
          gnoise(u * 0.0024 + sd * 7.1 + t * 0.005) * (26 + 50 * a) +
          gnoise(u * 0.0075 + sd * 1.7 - t * 0.009) * (5 + 16 * a) +
          gnoise(u * 0.024 + sd * 3.3 - t * 0.016) * (1 + 4 * rest + 2 * a);
        const fa = gnoise(u * 0.009 + sd * 5.3 + t * 0.007) * (3 + 14 * a);
        A[j] = u + fa;
        C[j] = cu.D + fc;
      }
      for (let j = 0; j < N_SAMPLES; j++) {
        const u = Dm * Math.sinh(-T + (2 * T * j) / (N_SAMPLES - 1));
        const ax = A[j];
        const cy = C[j];
        const s = Math.max(1, Math.hypot(ax, cy));
        const bearing = q.magNorth + (Math.atan2(ax, cy) * 180) / Math.PI;
        const x = toX(bearing);
        xs[j] = x;
        // the line of sight against the sheet: optically thin, so brighter by the path length where
        // the sheet runs along the line of sight
        const j0 = Math.max(0, j - 1);
        const j1 = Math.min(N_SAMPLES - 1, j + 1);
        const tx = A[j1] - A[j0];
        const ty = C[j1] - C[j0];
        const tl = Math.hypot(tx, ty) || 1;
        const sin = Math.abs(tx * cy - ty * ax) / (tl * s);
        const path = 1 / Math.sqrt(sin * sin + 0.11);
        // patches: the curtain bright in places and nearly gone in others (more gaps when quiet)
        const pn = 0.5 + 0.5 * gnoise(u * 0.0062 + sd * 4.3 + t * 0.004);
        const patch = 0.12 + 0.88 * smoothstep(0.42 - 0.3 * a, 0.88 - 0.2 * a, pn);
        // the lower border, a little lower in a substorm, uneven along the arc
        const hl = 107 - 12 * a + gnoise(u * 0.011 + sd + t * 0.012) * 4 + gnoise(u * 0.045 + sd * 2 + t * 0.03) * 1.2;
        const top = hl + 70 + (50 + 150 * a) * (0.5 + 0.5 * gnoise(u * 0.004 + sd * 9.1 + t * 0.003));
        // curtains beyond about fourteen hundred kilometres are under the horizon in fact
        const fade = smoothstep(1500, 750, s) * smoothstep(Umax, Umax * 0.7, Math.abs(u));
        const w = cu.weight * patch * path * fade;
        const eb = elev(hl - 28, s);
        const et = Math.min(89.5, elev(top + 140, s));
        const r = j * 12;
        rec[r] = x;
        rec[r + 1] = q.horizonY - eb * q.ppd;
        rec[r + 2] = q.horizonY - et * q.ppd;
        rec[r + 3] = s;
        rec[r + 4] = u;
        rec[r + 5] = hl;
        rec[r + 6] = top;
        rec[r + 7] = w;
        rec[r + 8] = s * kmPerPx;
      }
      // two triangles per segment; a segment that jumps across the screen (behind the viewer) is left out
      const put = (j: number, topV: boolean) => {
        const r = j * 12;
        out[n++] = rec[r];
        out[n++] = topV ? rec[r + 2] : rec[r + 1];
        out[n++] = rec[r + 3];
        out[n++] = rec[r + 4];
        out[n++] = rec[r + 5];
        out[n++] = rec[r + 6];
        out[n++] = rec[r + 7];
        out[n++] = rec[r + 8];
      };
      for (let j = 0; j < N_SAMPLES - 1; j++) {
        if (Math.abs(xs[j + 1] - xs[j]) > q.vw * 0.4) continue;
        if (rec[j * 12 + 7] < 0.002 && rec[(j + 1) * 12 + 7] < 0.002) continue;
        const lo = Math.min(xs[j], xs[j + 1]);
        const hi = Math.max(xs[j], xs[j + 1]);
        if (hi < -20 || lo > q.vw + 20) continue;
        put(j, false);
        put(j, true);
        put(j + 1, false);
        put(j + 1, false);
        put(j, true);
        put(j + 1, true);
      }
    }
    return n / STRIDE;
  }

  draw(q: AuroraParams): void {
    const gl = this.gl;
    this.resize(q.vw, q.vh);
    const W = this.canvas.width;
    const H = this.canvas.height;
    const scale = W / q.vw;

    // pass 1: the curtains, adding light into the offscreen buffer
    const count = this.geometry(q);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (count > 0) {
      gl.useProgram(this.strip);
      const L = this.ls;
      gl.uniform2f(L.uView, q.vw, q.vh);
      gl.uniform1f(L.uResY, H);
      gl.uniform1f(L.uScale, scale);
      gl.uniform1f(L.uHorizon, q.horizonY);
      gl.uniform1f(L.uPpd, q.ppd);
      gl.uniform1f(L.uT, q.time);
      gl.uniform1f(L.uRest, q.restless);
      gl.uniform1f(L.uAct, q.activity);
      gl.uniform1f(L.uLeanX, q.leanX);
      gl.uniform1f(L.uOut, this.outScale);
      gl.uniform3f(L.uGreen, ...q.green);
      gl.uniform3f(L.uTeal, ...q.teal);
      gl.uniform3f(L.uPink, ...q.pink);
      gl.uniform3f(L.uRed, ...q.red);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.verts.subarray(0, count * STRIDE));
      gl.enableVertexAttribArray(this.aStrip0);
      gl.enableVertexAttribArray(this.aStrip1);
      gl.vertexAttribPointer(this.aStrip0, 4, gl.FLOAT, false, STRIDE * 4, 0);
      gl.vertexAttribPointer(this.aStrip1, 4, gl.FLOAT, false, STRIDE * 4, 16);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawArrays(gl.TRIANGLES, 0, count);
      gl.disable(gl.BLEND);
      gl.disableVertexAttribArray(this.aStrip0);
      gl.disableVertexAttribArray(this.aStrip1);
    }

    // pass 2: the composite onto the canvas
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.comp);
    const C = this.lc;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(C.uTex, 0);
    gl.uniform2f(C.uRes, W, H);
    gl.uniform1f(C.uScale, scale);
    gl.uniform1f(C.uHorizon, q.horizonY);
    gl.uniform1f(C.uPpd, q.ppd);
    gl.uniform1f(C.uB0, q.bearing0);
    gl.uniform1f(C.uMagN, q.magNorth);
    gl.uniform1f(C.uArc, q.arcKm);
    gl.uniform1f(C.uInt, q.intensity);
    gl.uniform1f(C.uAct, q.activity);
    gl.uniform1f(C.uGain, q.gain);
    gl.uniform1f(C.uT, q.time);
    gl.uniform1f(C.uSunAlt, q.sunAlt);
    gl.uniform1f(C.uSunAz, q.sunAz);
    gl.uniform1f(C.uRail, q.railW);
    gl.uniform4f(C.uHover, q.hover[0], q.hover[1], q.hover[2], q.hover[3]);
    gl.uniform3f(C.uGreen, ...q.green);
    gl.uniform3f(C.uTeal, ...q.teal);
    gl.uniform1f(C.uDark, q.dark);
    gl.uniform1f(C.uSoft, q.soft);
    gl.uniform1f(C.uIn, 1 / this.outScale);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(this.aQuad);
    gl.vertexAttribPointer(this.aQuad, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(this.aQuad);
  }

  clear(): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
}
