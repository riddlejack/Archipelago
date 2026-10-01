// The valley in fog at the head of the mountains section (slot `valley`; driven by _mountains.ts).
//
// The Jamison Valley seen from the cliff edge near Wentworth Falls, south-west over the valley: nine ridgelines
// computed from the Copernicus DEM by pipeline/australia_mountains.py, one per distance band, drawn far to near as
// blue silhouettes receding in aerial haze, with fog lying in the valley between them, as in Jack's photograph
// `bluemountainsfog` (its colours are sampled from that frame: the warm sky, the bands of blue, the pale fog).
//
// The afternoon is replayed on its own clock, 2 pm to 8 pm on 19 March 2026, about five minutes of the record a
// second: the fog's depth, the visibility, the rain and the low cloud follow the hourly modelled record (ECMWF IFS
// through Open-Meteo, eased between hours): the shower between two and three draws rain veils and hides the far
// ridges; the fog rises as the air saturates and fills the valley toward the rim by seven, when the low cloud closes
// in; the sky dims to dusk by the sun's computed altitude. At the end of the replay the valley holds a few seconds in
// the dark and dissolves back into two o'clock (a cross-fade, never a cut). The fog breathes slowly on real time.
//
// Rendering: WebGL2, one full-frame pass at device resolution into the band's own canvas: per pixel, the bearing and
// the elevation angle; the bands' crest angles and distances read from a half-float texture; the forest canopy along
// each crest drawn as small crowns scaled by distance (the DSM's own 30 m cells are too coarse to show them); the fog
// as a sheet in front of each band at the record's fog-top altitude, its top torn by baked tileable noise; aerial
// perspective from the visibility; film grain and a dither against banding. The heights are drawn 1.5 times their true
// angle (the camera's vertical scale), and the About says so.
//
// Reduced motion and phones: one still frame at 5:40 pm, drawn once.
//
// Debug: ?valley=17:40 holds the replay at that local time; ?valley=still draws the still frame.
import { minutesOf, sunAlt } from './_mountains-sun';
import { governor, layerDpr } from '../../../components/room/governor';

export interface ValleyData {
  from: number;
  step_deg: number;
  n: number;
  bands: [number, number][];
  alt: number[][];
  dist: number[][];
  viewpoint: { eye_m: number; lat: number; lon: number; name: string | null; open_from: number; open_to: number };
}
export interface Hour {
  utc: string;
  precipitation: number;
  relative_humidity_2m: number;
  cloud_cover_low: number;
  temperature_2m: number;
}

type RGB = [number, number, number];
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const mix = (a: number[], b: number[], k: number): RGB => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * k) as RGB;

/** The view: centre bearing and width (degrees), and the vertical scale. */
export const VIEW = { yaw: 221, hfov: 58, exaggerate: 1.5, top: 5.6 };
/** The replay: local minutes, and record minutes per real second. */
export const REPLAY = { from: 14 * 60, to: 20 * 60, rate: 8, hold: 4, fade: 2.5 };
/** The still frame's minute. */
export const STILL_AT = 17 * 60 + 40;

const VS = `#version 300 es
in vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

const BAKE = `#version 300 es
precision highp float;
uniform vec2 uSize;
out vec4 o;
vec2 h2(vec2 p, float s){ p = vec2(dot(p, vec2(127.1, 311.7)) + s, dot(p, vec2(269.5, 183.3)) + s * 1.7); return -1.0 + 2.0 * fract(sin(p) * 43758.5453123); }
float gn(vec2 p, float per, float s){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(h2(mod(i, per), s), f), b = dot(h2(mod(i + vec2(1, 0), per), s), f - vec2(1, 0));
  float c = dot(h2(mod(i + vec2(0, 1), per), s), f - vec2(0, 1)), d = dot(h2(mod(i + vec2(1, 1), per), s), f - vec2(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 uv, float per, float s, int oct){ float v = 0.0, a = 0.5, t = 0.0; for (int k = 0; k < 7; k++){ if (k >= oct) break; v += a * gn(uv * per, per, s + float(k) * 13.1); t += a; a *= 0.5; per *= 2.0; } return v / t; }
void main(){
  vec2 uv = gl_FragCoord.xy / uSize;
  o = clamp(vec4(fbm(uv, 4.0, 1.0, 6) * 0.9 + 0.5, fbm(uv, 8.0, 5.0, 5) * 0.9 + 0.5, fbm(uv, 2.0, 9.0, 4) * 0.9 + 0.5, fbm(uv, 16.0, 17.0, 3) * 0.9 + 0.5), 0.0, 1.0);
}`;

// The valley. Coordinates: x across the canvas -> bearing; y -> elevation angle (degrees, drawn uEx times).
const FS = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;        // seconds, real time (the fog's breath, the rain)
uniform vec4 uView;         // yaw, hfov, top angle, degrees per pixel vertically (true angle)
uniform vec4 uData;         // from bearing, step, n, bands
uniform float uEye;         // m
uniform vec4 uAir;          // fog top (m), visibility (km), cloud base (m), cloud cover 0..1
uniform vec4 uWet;          // rain 0..1, fog density 0..1, breath (m), exposure
uniform vec3 uSkyTop, uSkyLow, uAirlight, uFog, uRidge, uCloud;
uniform vec4 uBand;         // the band's top and height on the canvas (device px, from the top); the rail's right edge (px); fade
uniform float uFade;        // the loop's cross-fade to the dark (0..1)
uniform sampler2D uBands;   // RG16F: x bearing sample, y band; r crest angle (deg), g distance (km)
uniform sampler2D uNoise;
uniform float uMid[9];     // each band's middle distance (m)
out vec4 o;

const float R_E = 6371000.0;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec4 N(vec2 p){ return texture(uNoise, p); }

vec2 band(float u, float k){
  return texture(uBands, vec2(u, (k + 0.5) / uData.w)).rg;
}
// elevation angle (deg) of a point at altitude z (m) and distance d (m) from the eye, with curvature and refraction
float angAt(float z, float d){ return degrees(atan(z - uEye - d * d * 0.87 / (2.0 * R_E), d)); }

void main(){
  vec2 cpx = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);     // canvas px from the top left
  vec2 px = vec2(cpx.x, cpx.y - uBand.x);                         // px from the band's top
  float bandY = px.y / uBand.y;                                   // 0 at the band's top, 1 at its foot
  // nothing well outside the band: the page's own ground shows
  if (bandY < -0.3 || bandY > 1.25){ o = vec4(0.0); return; }
  float b = uView.x + (px.x / uRes.x - 0.5) * uView.y;           // bearing
  float e = uView.z - px.y * uView.w;                             // elevation angle (true)
  float u = ((b - uData.x) / uData.y + 0.5) / uData.z;            // texture x
  float rnd = hash(gl_FragCoord.xy + fract(uTime) * 91.0);
  float T8 = uTime;

  // the sky: the warm overcast of the photograph, brighter low; the cloud deck's soft undersides drifting
  float sk = clamp((e - (-2.0)) / (uView.z + 4.0), 0.0, 1.0);
  vec3 col = mix(uSkyLow, uSkyTop, smoothstep(0.0, 1.0, pow(sk, 0.55)));
  float sn = N(vec2(b * 0.006 + T8 * 0.006, e * 0.02)).r * 0.6 + N(vec2(b * 0.017 + T8 * 0.011, e * 0.05 + 0.3)).g * 0.4;
  col *= 0.92 + 0.16 * sn;

  float vis = max(0.4, uAir.y) * 1000.0;
  float fogTop = uAir.x;
  for (int i = 8; i >= 0; i--){
    float k = float(i);
    if (k >= uData.w) continue;
    vec2 bd = band(u, k);
    float crest = bd.x;
    // the crest's distance jumps where the highest point moves along the band: for the colour and the fog use it
    // smoothed across about two degrees, and the fog lies at the band's own middle distance
    float du = 1.0 / uData.z / uData.y;
    float ds = (band(u - du, k).y + band(u - du * 0.5, k).y + bd.y + band(u + du * 0.5, k).y + band(u + du, k).y) * 200.0;
    float d = max(150.0, mix(ds, uMid[i], 0.35));
    // the canopy along the crest: eucalypt crowns, feathery on the near ridges, scaled by distance
    float xm = radians(b) * d;
    float crowns = N(vec2(xm / 900.0, k * 0.137)).a * 0.55 + N(vec2(xm / 260.0, k * 0.29 + 0.5)).a * 0.3 + N(vec2(xm / 70.0, k * 0.61 + 0.2)).b * 0.15;
    float near = 1.0 - smoothstep(1500.0, 6000.0, d);
    float canopy = min(0.22 + 0.25 * near, degrees((14.0 + 10.0 * near) / d)) * smoothstep(0.38, 0.85, crowns);
    // feathers: thin gaps between crowns along the very edge
    float feather = near * smoothstep(0.55, 0.75, N(vec2(xm / 24.0, k * 1.3)).a) * degrees(6.0 / d);
    float top = crest + canopy - feather;
    if (e < top){
      // this ridge's ground: darkest along its crest, paler toward its foot where the valley's haze lies on it
      float below = (top - e);
      float foot = 1.0 - exp(-below / (0.35 + d / 9000.0));
      vec3 g = uRidge * (0.86 + 0.14 * N(vec2(xm / 1600.0, e * 0.4 + k)).g);
      // the forest's own texture on the near ridges: crowns catching light, dark gaps between them
      float tex = N(vec2(xm / 120.0, (e / max(0.01, degrees(40.0 / d))) + k * 3.1)).a;
      g *= 1.0 + near * (tex - 0.5) * 0.45;
      g = mix(g, uAirlight, 0.10 + 0.22 * foot);
      // aerial perspective
      float T = exp(-d / vis);
      g = mix(uAirlight, g, T);
      // the cloud deck: ridges above the cloud base are in the cloud
      float cb = angAt(uAir.z, d);
      float inCloud = uAir.w * smoothstep(cb - 0.25, cb + 0.6, e);
      g = mix(g, uCloud, inCloud * 0.85);
      // a soft edge on the crest (a lens, not a vector line), wider far off
      float aa = clamp((top - e) / (uView.w * (1.2 + d / 15000.0)), 0.0, 1.0);
      col = mix(col, g, aa);
    }
    // the fog lying in the valley in front of this ridge: a sheet at the fog's top altitude, pouring along the valley,
    // torn and breathing (time-lapse speed: the replay runs an afternoon in under a minute)
    float df = uMid[i] * 0.8;
    float br = uWet.z * (N(vec2(b * 0.011 + T8 * 0.012, k * 0.31)).r - 0.5) * 2.0;
    float ft = angAt(fogTop + br, df);
    float flow = T8 * 0.018 * (1.0 + k * 0.12);
    float tear = (N(vec2(radians(b) * df / 2400.0 + flow, e * 0.09 + k * 0.17)).g - 0.5);
    float wisp = (N(vec2(radians(b) * df / 700.0 - flow * 1.7, e * 0.25 + k)).b - 0.5);
    float soft = 0.25 + d / 12000.0;
    float edge = ft + tear * (0.9 + d / 8000.0) + wisp * 0.35 - e;
    float fa = smoothstep(-soft, soft * 2.2, edge) * uWet.y;
    // denser the deeper below its top
    fa *= 0.55 + 0.45 * smoothstep(0.0, 2.5 + d / 4000.0, edge);
    col = mix(col, uFog, clamp(fa, 0.0, 1.0) * (0.55 + 0.4 * exp(-df / 9000.0)));
    // wisps lifting off the fog's top and thinning as they rise
    float up = N(vec2(radians(b) * df / 520.0 + k * 0.37 + flow * 0.6, (e - T8 * 0.05) * 0.55)).b;
    float rise = smoothstep(0.58, 0.86, up) * smoothstep(ft + 1.8 + d / 6000.0, ft + 0.1, e) * smoothstep(ft - 0.3, ft + 0.2, e);
    col = mix(col, uFog, rise * 0.3 * uWet.y);
  }

  // rain: veils crossing the valley and fine streaks, when it falls
  if (uWet.x > 0.002){
    float veil = N(vec2(b * 0.02 + T8 * 0.05, 0.3)).g * 0.7 + N(vec2(b * 0.05 + T8 * 0.09, 0.7)).r * 0.3;
    col = mix(col, uAirlight * 1.02, uWet.x * 0.34 * smoothstep(0.38, 0.72, veil) * smoothstep(-8.0, 1.0, e));
    vec2 rp = vec2(px.x + px.y * 0.16, px.y) / uRes.y;
    float streak = N(vec2(rp.x * 11.0, rp.y * 0.55 - T8 * 2.1)).a;
    streak = smoothstep(0.78, 0.95, streak) * (0.5 + 0.5 * N(vec2(rp.x * 3.0, T8 * 0.3)).r);
    col = mix(col, uFog * 1.05, uWet.x * 0.12 * streak);
  }

  // exposure and the loop's dark
  col *= uWet.w;
  col = mix(col, vec3(0.016, 0.022, 0.04), uFade);
  // no edges: the sky fades into the page's ground above the band, the valley floor's fog sinks into it below; behind the
  // rail the scene steps back into the dark so the rail's text stays clear
  float aTop = smoothstep(-0.28, 0.2, bandY);
  float fogFoot = smoothstep(0.6, 0.95, bandY);
  col = mix(col, uFog * uWet.w, fogFoot * 0.55);
  float aFoot = 1.0 - smoothstep(0.76, 1.06, bandY);
  // behind the rail the scene thins into the dark like fog thinning: a long falloff (over 400 px past the rail) whose
  // edge wanders with the valley's own fog noise, so no boundary can be seen
  float wob = (N(vec2(cpx.y / uRes.y * 1.3 + T8 * 0.01, 0.73)).r - 0.5) * 260.0 * uBand.w + (N(vec2(cpx.y / uRes.y * 5.0, cpx.x / uRes.x * 2.0 + 0.2)).g - 0.5) * 120.0 * uBand.w;
  float rail = uBand.z > 0.0 ? 1.0 - smoothstep(uBand.z, uBand.z + 460.0 * uBand.w, cpx.x + max(0.0, wob)) : 0.0;
  float a = aTop * aFoot * (1.0 - 0.92 * rail);
  float grain = (N(gl_FragCoord.xy / 512.0 + vec2(rnd, fract(rnd * 7.0))).a - 0.5);
  col += col * grain * 0.06;
  col += (rnd - 0.5) / 255.0;
  col = clamp(col, 0.0, 1.0);
  o = vec4(col * a, a);
}`;

export interface Weather {
  minute: number;
  rh: number;
  rain: number; // mm/h
  low: number; // %
  temp: number;
}

/** The record at a local minute (Australia/Sydney, UTC+11 that day): humidity and low cloud eased between hours, the
 * hour's rain over the hour it fell in, eased into its neighbours. */
export function weatherAt(hours: Hour[], minute: number): Weather {
  // hour i covers [utc - 1 h, utc); its middle is at local (utcHour + 11) h - 30 min
  const loc = hours.map((h) => (new Date(h.utc).getUTCHours() + 11) * 60);
  const at = (f: (h: Hour) => number, mid: number) => {
    const xs = loc.map((x) => x - mid);
    if (minute <= xs[0]) return f(hours[0]);
    for (let i = 1; i < xs.length; i++) {
      if (minute <= xs[i]) {
        const k = smooth((minute - xs[i - 1]) / (xs[i] - xs[i - 1]));
        return f(hours[i - 1]) + (f(hours[i]) - f(hours[i - 1])) * k;
      }
    }
    return f(hours[hours.length - 1]);
  };
  return {
    minute,
    rh: at((h) => h.relative_humidity_2m, 0),
    rain: Math.max(0, at((h) => h.precipitation, 30)),
    low: at((h) => h.cloud_cover_low, 0),
    temp: at((h) => h.temperature_2m, 0),
  };
}

export function rainWord(w: Weather): string {
  if (w.rain >= 2.5) return 'rain';
  if (w.rain >= 0.5) return 'light rain';
  if (w.rain >= 0.1) return 'drizzle';
  if (w.rh >= 99) return 'fog';
  return 'overcast';
}

export function clockText(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.floor(min % 60);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/** The look for a minute: the record's fog and air, and the light. */
export function lookAt(w: Weather, alt: number, eye: number) {
  // the fog's top (m): low wisps on the valley floor in drier air, rising as the air saturates, filling toward the
  // rim (about 870 m here) once it has been saturated for a while and the low cloud is down
  const sat = smooth((w.rh - 80) / 20);
  const fogTop = 380 + 330 * sat + 120 * smooth((w.low - 60) / 40) * sat;
  const fogDensity = 0.45 + 0.55 * sat;
  // visibility (km): haze in humid air, rain (about 10 km at 1 mm/h, less in heavier rain), fog
  const visRH = 70 * Math.pow(1 - 0.9 * smooth((w.rh - 60) / 40), 1.3) + 4;
  const visRain = w.rain > 0.05 ? 11 / Math.pow(w.rain, 0.62) : 99;
  const vis = Math.min(visRH, visRain);
  // the cloud's base: about 400 m over the rim, lower as the low cloud closes in
  const cloudBase = eye + 420 - 330 * smooth((w.low - 30) / 70) * (0.5 + 0.5 * sat);
  const rain = smooth((w.rain - 0.08) / 6);
  // the light: full until the sun is low, through sunset and civil dusk to the end of nautical twilight (held a
  // little brighter than the eye would see it, as a photograph would be)
  const exposure = 0.3 + 0.7 * Math.pow(smooth((alt + 12) / 24), 1.2);
  // overcast greys in the shower; the photograph's warm grade otherwise, warmer as the sun gets low
  const grey = Math.max(rain, 0.25 * smooth((w.low - 50) / 50));
  const warm = 0.45 + 0.55 * smooth((24 - alt) / 22);
  const dusk = smooth((2 - alt) / 9);
  const night = smooth((-5 - alt) / 7);
  // the photograph's swatches: sky 187 162 147 high, 240 197 155 at the horizon; ridges 44 64 94 to 68 90 120; fog
  // 134 157 182 to 176 188 204
  let skyTop = mix([184, 166, 156], [187, 160, 145], warm);
  let skyLow = mix([226, 206, 186], [242, 196, 152], warm);
  skyTop = mix(skyTop, [148, 151, 158], grey);
  skyLow = mix(skyLow, [190, 188, 186], grey * 0.85);
  // dusk: the sky deepens to blue overhead, a rose band low where the sun went down; then night
  skyTop = mix(skyTop, [58, 74, 120], dusk);
  skyLow = mix(skyLow, [178, 122, 130], dusk * (1 - night));
  skyTop = mix(skyTop, [22, 32, 62], night);
  skyLow = mix(skyLow, [44, 56, 96], night);
  const airlight = mix(mix(mix([142, 160, 188], [150, 158, 170], grey), [70, 90, 140], dusk), [30, 42, 76], night);
  const fog = mix(mix(mix([184, 196, 214], [194, 197, 203], grey), [104, 122, 166], dusk), [40, 52, 86], night);
  const ridge = mix(mix([36, 56, 90], [30, 46, 78], dusk), [12, 20, 40], night);
  const cloud = mix(mix(mix([196, 194, 194], [172, 174, 178], grey), [74, 84, 116], dusk), [30, 38, 64], night);
  return { fogTop, fogDensity, vis, cloudBase, cloudCover: w.low / 100, rain, exposure, skyTop, skyLow, airlight, fog, ridge, cloud };
}

export class ValleyRenderer {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private bands: WebGLTexture;
  private noise: WebGLTexture;
  private data: ValleyData;

  static create(canvas: HTMLCanvasElement, data: ValleyData): ValleyRenderer | null {
    try {
      const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
      if (!gl) return null;
      return new ValleyRenderer(canvas, gl, data);
    } catch (e) {
      console.warn('valley:', e);
      return null;
    }
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, data: ValleyData) {
    this.canvas = canvas;
    this.gl = gl;
    this.data = data;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    // the noise, baked once
    const NS = 1024;
    const bake = this.program(BAKE);
    this.noise = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.noise);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, NS, NS, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [p, v] of [[gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.noise, 0);
    gl.viewport(0, 0, NS, NS);
    gl.useProgram(bake);
    this.attrib(bake);
    gl.uniform2f(gl.getUniformLocation(bake, 'uSize'), NS, NS);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    // the bands: crest angle (deg) and distance (km) per bearing sample, one row per band
    const nb = data.bands.length;
    const arr = new Float32Array(data.n * nb * 2);
    for (let k = 0; k < nb; k++) {
      for (let i = 0; i < data.n; i++) {
        arr[(k * data.n + i) * 2] = data.alt[k][i] / 100;
        arr[(k * data.n + i) * 2 + 1] = data.dist[k][i] / 100;
      }
    }
    this.bands = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.bands);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, data.n, nb, 0, gl.RG, gl.FLOAT, arr);
    for (const [p, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    this.prog = this.program(FS);
    gl.useProgram(this.prog);
    this.attrib(this.prog);
    for (const u of ['uRes', 'uTime', 'uView', 'uData', 'uEye', 'uAir', 'uWet', 'uSkyTop', 'uSkyLow', 'uAirlight', 'uFog', 'uRidge', 'uCloud', 'uBand', 'uFade', 'uBands', 'uNoise', 'uMid']) this.loc[u] = gl.getUniformLocation(this.prog, u);
  }

  private program(fs: string): WebGLProgram {
    const gl = this.gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`valley shader: ${gl.getShaderInfoLog(s)}`);
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`valley program: ${gl.getProgramInfoLog(p)}`);
    return p;
  }

  private attrib(p: WebGLProgram) {
    const gl = this.gl;
    const a = gl.getAttribLocation(p, 'aPos');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  }

  resize(w: number, h: number, dpr: number) {
    const W = Math.max(1, Math.round(w * dpr));
    const H = Math.max(1, Math.round(h * dpr));
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
    }
  }

  release() {
    this.resize(1, 1, 1);
  }

  clear() {
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /**
   * Draw the valley for a look. `band`: its top and height on the canvas in CSS px, the rail's right edge in CSS px (0:
   * no rail); `fade` the loop's dark.
   */
  draw(look: ReturnType<typeof lookAt>, time: number, band: { top: number; h: number; rail: number }, fade: number, breath: number) {
    const gl = this.gl;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const dpr = W / Math.max(1, this.canvas.clientWidth || W);
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.prog);
    const L = this.loc;
    const d = this.data;
    // the view: its width from the band's shape (narrower on a narrow screen), its vertical scale fixed
    const aspect = W / Math.max(1, band.h * dpr);
    const hfov = Math.min(VIEW.hfov * 1.15, Math.max(26, VIEW.hfov * (aspect / 1.75)));
    const degPerPx = hfov / W / VIEW.exaggerate;
    gl.uniform4f(L.uBand, band.top * dpr, band.h * dpr, band.rail * dpr, dpr);
    gl.uniform2f(L.uRes, W, H);
    gl.uniform1f(L.uTime, time);
    gl.uniform4f(L.uView, VIEW.yaw, hfov, VIEW.top, degPerPx);
    gl.uniform4f(L.uData, d.from, d.step_deg, d.n, d.bands.length);
    gl.uniform1f(L.uEye, d.viewpoint.eye_m);
    gl.uniform4f(L.uAir, look.fogTop, look.vis, look.cloudBase, look.cloudCover);
    gl.uniform4f(L.uWet, look.rain, look.fogDensity, breath, look.exposure);
    const c = (k: string, v: number[]) => gl.uniform3f(L[k], v[0] / 255, v[1] / 255, v[2] / 255);
    c('uSkyTop', look.skyTop);
    c('uSkyLow', look.skyLow);
    c('uAirlight', look.airlight);
    c('uFog', look.fog);
    c('uRidge', look.ridge);
    c('uCloud', look.cloud);
    gl.uniform1f(L.uFade, fade);
    gl.uniform1fv(L.uMid, new Float32Array(Array.from({ length: 9 }, (_, k) => (d.bands[k] ? Math.sqrt(d.bands[k][0] * d.bands[k][1]) : 1000))));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.bands);
    gl.uniform1i(L.uBands, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.noise);
    gl.uniform1i(L.uNoise, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

// ---------------------------------------------------------------------------------------------------------

interface MountOpts {
  hours: Hour[];
  track: { local: string; altitude_deg: number }[];
  sky: HTMLElement | null;
  /** the fog passage covers the whole screen */
  covered: () => boolean;
}

/**
 * Mount the valley. Moving: a canvas on the room's fixed sky host, the whole width of the window and under the rail,
 * drawn where the slot's spacer is on screen, with no edges. Still (reduced motion, phones): one frame drawn into a
 * canvas anchored in the slot, as wide as the window, its sky and foot fading into the page.
 */
export function mountValley(host: HTMLElement, data: ValleyData, opts: MountOpts) {
  const frameEl = host.querySelector<HTMLElement>('[data-valley-frame]');
  const clockEl = host.querySelector<HTMLElement>('[data-valley-clock]');
  if (!frameEl) return null;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'au-valley';
  const r = ValleyRenderer.create(canvas, data);
  if (!r) {
    host.dataset.valleyFailed = '';
    return null;
  }
  host.dataset.valleyOn = '';
  const gov = governor();
  const q = new URLSearchParams(location.search).get('valley');
  const pinned = q && /^\d{1,2}:\d{2}$/.test(q) ? minutesOf(q) : null;
  const forceStill = q === 'still';
  let still: boolean | null = null;
  let stillKey = '';
  let t0 = -1;
  let lastClock = '';
  let lastDraw = 0;
  let sized = '';
  let drawn = false;
  let near = false;
  const state = { minute: STILL_AT, fade: 0 };

  const setClock = (min: number, w: Weather) => {
    if (!clockEl) return;
    const txt = `${clockText(min)} · humidity ${Math.round(w.rh)}% · ${rainWord(w)}`;
    if (txt === lastClock) return;
    lastClock = txt;
    const [t, h, rw] = txt.split(' · ');
    const tEl = clockEl.querySelector('[data-c-time]');
    const hEl = clockEl.querySelector('[data-c-rh]');
    const wEl = clockEl.querySelector('[data-c-word]');
    if (tEl) tEl.textContent = t;
    if (hEl) hEl.textContent = h;
    if (wEl) wEl.textContent = rw;
  };
  const railRight = (vw: number) => (vw >= 960 ? (document.querySelector('.room .rail')?.getBoundingClientRect().right ?? 0) : 0);

  const render = (min: number, time: number, fade: number, band: { top: number; h: number; rail: number }) => {
    const w = weatherAt(opts.hours, min);
    const alt = sunAlt(opts.track, min);
    const look = lookAt(w, alt, data.viewpoint.eye_m);
    r.draw(look, time, band, fade, 60 + 50 * smooth((w.rh - 85) / 15));
    setClock(min, w);
  };

  // the passage's title: in as the fog clears and the valley comes up, out as the first photographs arrive
  const title = host.querySelector<HTMLElement>('[data-passage-title="valley"] .au-passage-title__body');
  let titleK = '';
  const label = document.querySelector<HTMLElement>('#mountains > .visit__label');
  const setTitle = (rect: DOMRect, vh: number) => {
    if (!title) return;
    const k = smooth((vh * 0.85 - rect.top) / (vh * 0.35)) * smooth((rect.bottom - vh * 0.52) / (vh * 0.22));
    const v = k.toFixed(3);
    if (v !== titleK) {
      title.style.setProperty('--pt-k', v);
      // the section's own small date line steps back while the title, which carries the date, is up
      label?.style.setProperty('--title-k', v);
      titleK = v;
    }
  };

  return {
    state,
    wants: () => near && !still,
    frame(st: { vw: number; vh: number; reducedMotion: boolean; now: number }) {
      const rect = frameEl.getBoundingClientRect();
      setTitle(rect, st.vh);
      const nowStill = st.reducedMotion || st.vw < 768 || forceStill;
      if (nowStill !== still) {
        still = nowStill;
        stillKey = '';
        sized = '';
        if (still) {
          frameEl.prepend(canvas);
        } else if (opts.sky) {
          opts.sky.appendChild(canvas);
        }
      }
      if (still) {
        const left = rect.left;
        const key = `${st.vw}x${rect.height}x${left}`;
        if (key !== stillKey && rect.height > 0) {
          const top = rect.height * 0.3;
          const tall = rect.height * 1.55;
          // under the still fog bank's tail (which lies over the valley's sky), above the page's ground
          Object.assign(canvas.style, { position: 'absolute', left: `${-left}px`, top: `${-top}px`, width: `${st.vw}px`, height: `${tall}px`, pointerEvents: 'none', zIndex: '-1' });
          r.resize(st.vw, tall, Math.min(2, window.devicePixelRatio || 1));
          render(pinned ?? STILL_AT, 11.0, 0, { top, h: rect.height, rail: st.vw >= 960 ? railRight(st.vw) - left + left : 0 });
          stillKey = key;
        }
        return;
      }
      // moving: the valley is far off, so it moves at a little over half the page's speed (parallax), meeting its
      // place in the column when the slot is near the top of the screen; so its ridges are already rising out of the
      // fog's last layers while the slot is still coming up from below
      const home = st.vh * 0.08;
      // (past its place it moves with the page, so its fading foot stays above the caption and the first photographs)
      const bandTop = rect.top > home ? home + (rect.top - home) * 0.55 : rect.top;
      near = bandTop + rect.height * 1.3 > 0 && bandTop - rect.height * 0.3 < st.vh;
      // off screen, or wholly under the fog bank: no work (the buffer is kept, only cleared)
      if (!near || opts.covered()) {
        if (drawn) r.clear();
        drawn = false;
        return;
      }
      const dpr = layerDpr(gov.tier, Math.min(2, window.devicePixelRatio || 1), 'cloud');
      const key = `${st.vw}x${st.vh}x${dpr}`;
      if (sized !== key) {
        Object.assign(canvas.style, { position: 'absolute', inset: '0', left: '0', top: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '1' });
        r.resize(st.vw, st.vh, dpr);
        sized = key;
        lastDraw = 0;
      }
      // a time-lapse, not an animation: 30 frames a second is plenty
      if (st.now - lastDraw < 30) return;
      lastDraw = st.now;
      const sec = st.now / 1000;
      if (t0 < 0) t0 = sec;
      // the replay's clock: 2 pm to 8 pm, then a hold in the dark and a cross-fade back to two
      const span = (REPLAY.to - REPLAY.from) / REPLAY.rate;
      const cycle = span + REPLAY.hold + REPLAY.fade;
      const c = (sec - t0) % cycle;
      let min: number;
      let fade = 0;
      if (pinned !== null) min = pinned;
      else if (c < span) min = REPLAY.from + c * REPLAY.rate;
      else if (c < span + REPLAY.hold) min = REPLAY.to;
      else {
        const f = (c - span - REPLAY.hold) / REPLAY.fade;
        fade = f < 0.5 ? smooth(f * 2) : 1 - smooth((f - 0.5) * 2);
        min = f < 0.5 ? REPLAY.to : REPLAY.from;
      }
      state.minute = min;
      state.fade = fade;
      render(min, sec, fade, { top: bandTop, h: rect.height, rail: railRight(st.vw) });
      drawn = true;
    },
  };
}
