// The valley in fog at the head of the mountains section (slot `valley`; driven by _mountains.ts).
//
// The Jamison Valley seen from the cliff edge near Wentworth Falls, south-west over the valley: nine ridgelines
// computed from the Copernicus DEM by pipeline/australia_mountains.py, one per distance band, drawn far to near as
// blue silhouettes receding in aerial haze, with fog lying in the valley between them, as in Jack's photograph
// `bluemountainsfog` (its colours are sampled from that frame: the warm sky, the bands of blue, the pale fog).
//
// The arrival is a full-screen scene (sceneAt below): the fog passage thins away onto the valley filling the window
// (the rail is away meanwhile); once the fog has wholly gone the section's title comes up in the sky, in dark ink (the
// afternoon sky is the one part of the scene that is pale all through the title's replay, so the title needs nothing
// behind it); it holds for most of a screen of scroll and goes; as it goes the light goes down on the valley into the
// section's backdrop, and the lead and the first photographs come straight up over it. The backdrop is the same valley
// at dusk, in its own dark palette (BACKDROP below: deep blue ridges stepping back, the fog between them the palest
// thing in it, a deep slate sky), behind the lead, the photographs and the rail (back with the photographs), to the
// section's foot: through its closing beat (_Ending.astro, the shoes and Jack's line, a screen with no photograph), at
// whose foot it fades onto the room's night ground.
//
// Over the title the afternoon is replayed on its own clock from 2 pm on 19 March 2026, four and a half minutes of the
// record a second of the valley being visible (it starts when the fog first thins off it and pauses while it is off
// screen), to 4:28 pm, the section's first photograph, where it waits; behind the photographs the section's own clock
// carries it on (the ground's: the photographs' corrected times, civil dusk at the section's foot); as the closing beat
// comes up the screen it runs on from there to night (ENDING below), through the record's last hours: the low cloud
// closing in after seven, the fog up toward the rim, the sky through dusk to the end of nautical twilight. The fog's depth,
// the visibility, the rain and the low cloud follow the hourly modelled record (ECMWF IFS through Open-Meteo, eased
// between hours): the shower between two and three draws rain veils and hides the far ridges; the fog rises as the air
// saturates and fills the valley toward the rim by seven, when the low cloud closes in; the sky dims to dusk by the
// sun's computed altitude. The fog breathes and drifts on real time (half as fast behind the photographs).
//
// Rendering: WebGL2 into the window's own canvas (at most about 2 megapixels, the browser scaling it up; 30 frames a
// second over the title and 15 behind the photographs; nothing while off screen or under the fog bank, its buffer let go
// a screen away; slower and smaller at the room governor's higher tiers): per column, once, in a narrow pass, the
// bands' crest angles and distances read from a half-float texture, the forest canopy along each crest drawn as small
// crowns scaled by distance (the DSM's own 30 m cells are too coarse to show them), and the fog's top in front of each
// band; then per pixel, the elevation angle against those: the ridges, and the fog as a sheet in front of each band at
// the record's fog-top altitude, its top torn by baked tileable noise; aerial perspective from the visibility; film
// grain and a dither against banding. The scene's strength (the fog's clearing, the section's foot) is the canvas's
// own opacity, so the scroll through them draws nothing. The heights are drawn 1.5 times their true
// angle (the camera's vertical scale), and the About says so.
//
// Reduced motion and phones: one still frame at 5:40 pm, drawn once, pinned to the screen while the scene holds (no
// backdrop: the photographs follow on the section's ground); and one at night, drawn once with it and copied into the
// closing beat's own canvas, filling the beat, its sky and its floor fading into the ground above and below.
//
// Debug: ?valley=17:40 holds the replay at that local time; ?valley=still draws the still frame. Option: ?valleyreplay=reset
// (the replay starts again from 2 pm when the title is come back to from below; site-jp8).
import { minutesOf, sunAlt } from './_mountains-sun';
import { governor } from '../../../components/room/governor';
import { A_COVER, A_SWAP, DIS_START, clearAt } from './_mountains-fog';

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

/** The view: centre bearing and width (degrees), the vertical scale, and the elevation angle (true degrees) at the
 *  composition's top. */
export const VIEW = { yaw: 221, hfov: 58, exaggerate: 1.5, top: 5.6 };
/** The still frame's minute. */
export const STILL_AT = 17 * 60 + 40;

/** The view's width (degrees) for a window's shape, narrower on a narrow screen, and CSS px per true degree of
 *  elevation (the vertical scale is fixed: heights drawn VIEW.exaggerate times their true angle). */
export function viewFor(vw: number, vh: number) {
  const hfov = Math.min(VIEW.hfov * 1.15, Math.max(26, VIEW.hfov * (vw / Math.max(1, vh) / 1.75)));
  return { hfov, pxPerDeg: (vw * VIEW.exaggerate) / hfov };
}

/**
 * The skyline between two screen x (CSS px): per bearing sample, the highest crest of any band (true degrees, with room
 * for the drawn canopy); `q` picks which: 1 the highest of them, 0.5 the median (the skyline as it mostly runs).
 */
export function skyline(data: ValleyData, vw: number, vh: number, x0: number, x1: number, q = 1): number {
  const { hfov } = viewFor(vw, vh);
  const at = (x: number) => (VIEW.yaw + (x / Math.max(1, vw) - 0.5) * hfov - data.from) / data.step_deg;
  const i0 = Math.max(0, Math.floor(at(Math.min(x0, x1))));
  const i1 = Math.min(data.n - 1, Math.ceil(at(Math.max(x0, x1))));
  const tops: number[] = [];
  for (let i = i0; i <= i1; i++) {
    let m = -90;
    for (let k = 0; k < data.alt.length; k++) m = Math.max(m, data.alt[k][i] / 100 + (k <= 1 ? 0.5 : 0.25));
    tops.push(m);
  }
  if (!tops.length) return 0;
  tops.sort((p, r) => p - r);
  return tops[Math.min(tops.length - 1, Math.round(clamp01(q) * (tops.length - 1)))];
}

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

// The valley, in two passes. Coordinates: x across the canvas -> bearing; y -> elevation angle (degrees, drawn uEx
// times). Everything about a band that depends only on the column (its crest with the drawn canopy, its smoothed
// distance, the fog's top in front of it) is worked out once per column in a narrow pass (COLS_FS: one texel per canvas
// column and band, and a last row with the highest elevation any band reaches there); the full-frame pass reads those
// and does per pixel only what depends on the pixel's height: none of it above every band's reach, and under the
// nearest ridge that wholly covers a pixel nothing farther, since that ridge replaces it. The result is the same picture
// as one pass doing all of it per pixel (that one is still the path without float render targets).
const HEAD = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;        // seconds, real time (the fog's breath, the rain)
uniform vec4 uView;         // yaw, hfov, top angle, degrees per pixel vertically (true angle)
uniform vec4 uData;         // from bearing, step, n, bands
uniform float uEye;         // m
uniform vec4 uAir;          // fog top (m), visibility (km), cloud base (m), cloud cover 0..1
uniform vec4 uWet;          // rain 0..1, fog density 0..1, breath (m), exposure
uniform sampler2D uBands;   // RG16F: x bearing sample, y band; r crest angle (deg), g distance (km)
uniform sampler2D uNoise;
uniform float uMid[9];     // each band's middle distance (m)

const float R_E = 6371000.0;
vec4 N(vec2 p){ return texture(uNoise, p); }

vec2 band(float u, float k){
  return texture(uBands, vec2(u, (k + 0.5) / uData.w)).rg;
}
// elevation angle (deg) of a point at altitude z (m) and distance d (m) from the eye, with curvature and refraction
float angAt(float z, float d){ return degrees(atan(z - uEye - d * d * 0.87 / (2.0 * R_E), d)); }
// the bearing of a canvas column (x: device px from the left, at the pixel's centre)
float bearingAt(float x){ return uView.x + (x / uRes.x - 0.5) * uView.y; }

// Band i along the column at x: its top with the drawn canopy (true degrees), its distance (m), the fog's top in front of
// it (degrees), and the elevation above which it adds nothing, neither ridge nor fog.
vec4 column(float x, int i){
  float k = float(i);
  float b = bearingAt(x);
  float u = ((b - uData.x) / uData.y + 0.5) / uData.z;            // texture x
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
  // feathers: thin gaps between crowns along the very edge (a few pixels at most: on the nearest ridge, a couple of
  // hundred metres off, six metres would cut slats a tenth of the screen deep)
  float feather = near * smoothstep(0.55, 0.75, N(vec2(xm / 24.0, k * 1.3)).a) * min(degrees(6.0 / d), 0.12);
  float top = crest + canopy - feather;
  // the fog's top in front of it: a sheet at the record's fog-top altitude, breathing
  float df = uMid[i] * 0.8;
  float br = uWet.z * (N(vec2(b * 0.011 + uTime * 0.012, k * 0.31)).r - 0.5) * 2.0;
  float ft = angAt(uAir.x + br, df);
  // (above ft + 1.8 + d / 6000 neither the fog sheet, torn at most half a unit each way, nor its rising wisps reach)
  return vec4(top, d, ft, max(top, ft + 1.8 + d / 6000.0));
}
`;

/** The narrow pass: one texel per canvas column and band (column()), and in the last row the highest any band reaches. */
const COLS_FS = `${HEAD}
out vec4 o;
void main(){
  int row = int(gl_FragCoord.y);
  int nb = int(uData.w);
  if (row < nb){ o = column(gl_FragCoord.x, row); return; }
  float m = -1e9;
  for (int i = 0; i < 9; i++){
    if (i >= nb) break;
    m = max(m, column(gl_FragCoord.x, i).w);
  }
  o = vec4(m, 0.0, 0.0, 0.0);
}`;

/** The full-frame pass; with `cols` it reads the narrow pass, without it works each band's column out itself. */
const fragment = (cols: boolean) => `${HEAD.replace('#version 300 es', cols ? '#version 300 es\n#define COLS 1' : '#version 300 es')}
uniform vec3 uSkyTop, uSkyLow, uAirlight, uFog, uRidge, uCloud;
uniform float uTop;         // the composition's top on the canvas (device px from the top; more sky above it)
uniform vec4 uEdge;         // device px from the canvas top: the sky's fade in (from, to); the valley floor's fog foot (from, to)
uniform float uVis;         // the scene's own opacity (0..1)
uniform float uBack;        // 0 the title scene .. 1 the section's backdrop (its own dark palette)
uniform sampler2D uCols;    // the narrow pass (COLS)
out vec4 o;

float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
#ifdef COLS
vec4 bandAt(int i){ return texelFetch(uCols, ivec2(int(gl_FragCoord.x), i), 0); }
#else
vec4 bandAt(int i){ return column(gl_FragCoord.x, i); }
#endif

void main(){
  vec2 cpx = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);     // canvas px from the top left
  vec2 px = vec2(cpx.x, cpx.y - uTop);                            // px from the composition's top
  // nothing under the fog foot, or with the scene gone: the page's own ground shows
  if (cpx.y > uEdge.w || uVis <= 0.0){ o = vec4(0.0); return; }
  float b = bearingAt(px.x);                                      // bearing
  float e = uView.z - px.y * uView.w;                             // elevation angle (true)
  float rnd = hash(gl_FragCoord.xy + fract(uTime) * 91.0);
  float T8 = uTime;
  int nb = int(uData.w);

  // which bands show here: none above the highest any of them reaches; under the nearest ridge that wholly covers the
  // pixel (past its soft crest edge) nothing farther does, so the far-to-near pass below starts at that ridge
#ifdef COLS
  float reach = texelFetch(uCols, ivec2(int(gl_FragCoord.x), nb), 0).x;
#else
  float reach = 1e9;
#endif
  int k0 = nb;
  if (e < reach){
    for (int i = 0; i < 9; i++){
      if (i >= nb) break;
      vec4 c = bandAt(i);
      if (e < c.x && clamp((c.x - e) / (uView.w * (1.2 + c.y / 15000.0)), 0.0, 1.0) >= 1.0){ k0 = i; break; }
    }
  }

  vec3 col = vec3(0.0);
  if (k0 == nb){
    // the sky: the warm overcast of the photograph, brighter low; the cloud deck's soft undersides drifting
    float sk = clamp((e - (-2.0)) / (uView.z + 4.0), 0.0, 1.0);
    col = mix(uSkyLow, uSkyTop, smoothstep(0.0, 1.0, pow(sk, 0.55)));
    float sn = N(vec2(b * 0.006 + T8 * 0.006, e * 0.02)).r * 0.6 + N(vec2(b * 0.017 + T8 * 0.011, e * 0.05 + 0.3)).g * 0.4;
    col *= 0.92 + 0.16 * sn;
    // behind the photographs: long soft bands of cloud across the dusk sky, paler low, drifting
    if (uBack > 0.0){
      float st = N(vec2(b * 0.008 + T8 * 0.003, e * 0.11)).r * 0.65 + N(vec2(b * 0.021 - T8 * 0.002, e * 0.27 + 0.5)).b * 0.35;
      col = mix(col, uSkyLow * 1.1, uBack * 0.45 * smoothstep(0.48, 0.72, st) * (1.0 - 0.5 * sk));
    }
  }

  float vis = max(0.4, uAir.y) * 1000.0;
  if (e < reach){
    for (int i = 8; i >= 0; i--){
      if (i >= nb || i > k0) continue;
      vec4 c = bandAt(i);
      if (e >= c.w) continue;                                     // neither this ridge nor its fog reaches this high
      float k = float(i);
      float top = c.x;
      float d = c.y;
      float ft = c.z;
      float xm = radians(b) * d;
      float near = 1.0 - smoothstep(1500.0, 6000.0, d);
      if (e < top){
        // this ridge's ground: darkest along its crest, paler toward its foot where the valley's haze lies on it
        float below = (top - e);
        float foot = 1.0 - exp(-below / (0.35 + d / 9000.0));
        vec3 g = uRidge * (0.86 + 0.14 * N(vec2(xm / 1600.0, e * 0.4 + k)).g);
        // the forest's own texture on the near ridges: crowns catching light, dark gaps between them
        float tex = N(vec2(xm / 120.0, (e / max(0.01, degrees(40.0 / d))) + k * 3.1)).a;
        g *= 1.0 + near * (tex - 0.5) * 0.45;
        // (behind the photographs more so: each ridge dark along its crest, paling down into the air of the valley below
        // it, so the bands step back one behind another)
        g = mix(g, uAirlight, 0.10 + (0.22 + 0.3 * uBack) * foot);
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
      float flow = T8 * 0.018 * (1.0 + k * 0.12);
      // (the far bands' tears and wisps are read no finer than at 6 km: finer, a few pixels each, the noise aliases into a
      // row of zigzags along the far fog, which shows against the dusk sky behind the photographs)
      float dn = min(df, 6000.0);
      float tear = (N(vec2(radians(b) * dn / 2400.0 + flow, e * 0.09 + k * 0.17)).g - 0.5);
      float wisp = (N(vec2(radians(b) * dn / 700.0 - flow * 1.7, e * 0.25 + k)).b - 0.5);
      float soft = 0.25 + d / 12000.0;
      float edge = ft + tear * (0.9 + d / 8000.0) + wisp * 0.35 - e;
      float fa = smoothstep(-soft, soft * 2.2, edge) * uWet.y;
      // denser the deeper below its top
      fa *= 0.55 + 0.45 * smoothstep(0.0, 2.5 + d / 4000.0, edge);
      col = mix(col, uFog, clamp(fa, 0.0, 1.0) * (0.55 + 0.4 * exp(-df / 9000.0)));
      // wisps lifting off the fog's top and thinning as they rise
      float up = N(vec2(radians(b) * dn / 520.0 + k * 0.37 + flow * 0.6, (e - T8 * 0.05) * 0.55)).b;
      float rise = smoothstep(0.58, 0.86, up) * smoothstep(ft + 1.8 + d / 6000.0, ft + 0.1, e) * smoothstep(ft - 0.3, ft + 0.2, e);
      col = mix(col, uFog, rise * 0.3 * uWet.y);
    }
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

  // exposure
  col *= uWet.w;
  // behind the photographs (uBack): the backdrop's own palette keeps it dark (backdropLook); where the rain's veils or
  // the fog's wisps would lift a little past the fog's own colour, a soft knee eases them down (never clipped), so the
  // page's small grey text keeps about 4.4:1 everywhere over it
  if (uBack > 0.0){
    vec3 Y = vec3(0.2126, 0.7152, 0.0722);
    float lmax = 0.235, k0b = 0.2;
    float lg = dot(col, Y);
    float lc = lg < k0b ? lg : k0b + (lmax - k0b) * (1.0 - exp(-(lg - k0b) / (lmax - k0b)));
    col = mix(col, col * (lc / max(lg, 0.0001)), smoothstep(0.5, 1.0, uBack));
  }
  // no edges: the still frame's floor fog thickens and sinks into the page's ground below (uEdge.zw, always z < w); a
  // sky fading in from the page above is uEdge.xy (always x < y; both frames now pass it off the canvas)
  float aTop = smoothstep(uEdge.x, uEdge.y, cpx.y);
  float fl = uEdge.w - uEdge.z;
  float fogFoot = smoothstep(uEdge.z - 0.53 * fl, uEdge.z + 0.63 * fl, cpx.y);
  col = mix(col, uFog * uWet.w, fogFoot * 0.55);
  float aFoot = 1.0 - smoothstep(uEdge.z, uEdge.w, cpx.y);
  float a = aTop * aFoot * uVis;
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

type Look = ReturnType<typeof lookAt>;
type Palette = Pick<Look, 'skyTop' | 'skyLow' | 'airlight' | 'fog' | 'ridge' | 'cloud'>;
/**
 * The backdrop behind the photographs: the same valley at dusk in its own dark palette, keyed by the sun's altitude
 * (degrees) as the section's clock carries it toward night. Deep blue ridges, the far ones paler in the air between; the
 * fog lying between them the palest thing in it; the sky a deep slate, paler toward the skyline, a little rose low
 * around sunset. All of it dark enough for the photographs to glow against and for the page's texts to need nothing
 * behind them: the fog, the brightest, keeps the room's body ink (#ebe7e0) at 9:1 and its small grey text (#a8a39a) at
 * about 4.4:1; the sky, under the rail's texts, at 10:1 to 14:1 and 5:1 to 7:1. (The night ground is about 13 22 34;
 * the backdrop fades out onto it at the section's foot.)
 */
const BACKDROP: ({ alt: number } & Palette)[] = [
  { alt: 30, skyTop: [17, 27, 45], skyLow: [40, 53, 77], airlight: [32, 47, 72], fog: [42, 60, 90], ridge: [9, 16, 30], cloud: [28, 40, 60] },
  { alt: 8, skyTop: [16, 25, 43], skyLow: [44, 50, 74], airlight: [30, 44, 68], fog: [41, 58, 88], ridge: [8, 15, 28], cloud: [26, 37, 57] },
  { alt: 0, skyTop: [14, 22, 40], skyLow: [50, 44, 64], airlight: [26, 37, 60], fog: [38, 54, 83], ridge: [7, 13, 26], cloud: [23, 32, 51] },
  { alt: -6, skyTop: [11, 18, 34], skyLow: [30, 32, 52], airlight: [20, 30, 50], fog: [31, 44, 70], ridge: [6, 11, 22], cloud: [18, 26, 42] },
  { alt: -12, skyTop: [8, 13, 26], skyLow: [14, 19, 34], airlight: [13, 20, 34], fog: [20, 29, 48], ridge: [4, 8, 16], cloud: [12, 18, 30] },
];
const PALETTE_KEYS = ['skyTop', 'skyLow', 'airlight', 'fog', 'ridge', 'cloud'] as const;
function backdropAt(alt: number): Palette {
  const B = BACKDROP;
  const pick = (a: Palette, b: Palette, k: number) => Object.fromEntries(PALETTE_KEYS.map((n) => [n, mix(a[n], b[n], k)])) as Palette;
  if (alt >= B[0].alt) return B[0];
  for (let i = 1; i < B.length; i++) if (alt >= B[i].alt) return pick(B[i - 1], B[i], smooth((B[i - 1].alt - alt) / (B[i - 1].alt - B[i].alt)));
  return B[B.length - 1];
}
/**
 * The look eased into the backdrop (k: 0 the title scene .. 1 the backdrop): the record's fog, air and rain stay; the
 * colours go to the backdrop's palette and the exposure to its own (the palette carries the light). The cool grade
 * leads, so the warm afternoon sky never passes through brown on its way to the dusk's blues.
 */
export function backdropLook(look: Look, alt: number, k: number): Look {
  if (k <= 0) return look;
  const pal = backdropAt(alt);
  const cool = smooth(k * 2.5);
  const to = (c: number[], p: number[]): RGB => {
    const l = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
    const cc = mix(c, [l * 0.889, l * 1.01, Math.min(255, l * 1.232)], cool);
    return mix(cc, p, k);
  };
  const out = { ...look, exposure: look.exposure + (1 - look.exposure) * k };
  for (const n of PALETTE_KEYS) out[n] = to(look[n], pal[n]);
  return out;
}

/** the uniforms both passes read */
const SHARED = ['uRes', 'uTime', 'uView', 'uData', 'uEye', 'uAir', 'uWet', 'uBands', 'uNoise', 'uMid'];

export class ValleyRenderer {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private bands: WebGLTexture;
  private noise: WebGLTexture;
  private data: ValleyData;
  private mid: Float32Array;
  /** the narrow pass (COLS_FS) and its target, one texel per canvas column and band; null without float targets */
  private cols: { prog: WebGLProgram; loc: Record<string, WebGLUniformLocation | null>; tex: WebGLTexture | null; fb: WebGLFramebuffer | null; w: number } | null = null;

  /** `columns: false` draws everything per pixel in one pass (the path without float render targets; for checks). */
  static create(canvas: HTMLCanvasElement, data: ValleyData, o: { columns?: boolean } = {}): ValleyRenderer | null {
    try {
      const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
      if (!gl) return null;
      return new ValleyRenderer(canvas, gl, data, o.columns ?? true);
    } catch (e) {
      console.warn('valley:', e);
      return null;
    }
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, data: ValleyData, columns: boolean) {
    this.canvas = canvas;
    this.gl = gl;
    this.data = data;
    this.mid = new Float32Array(Array.from({ length: 9 }, (_, k) => (data.bands[k] ? Math.sqrt(data.bands[k][0] * data.bands[k][1]) : 1000)));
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
    const useCols = columns && !!gl.getExtension('EXT_color_buffer_float');
    this.prog = this.program(fragment(useCols));
    gl.useProgram(this.prog);
    this.attrib(this.prog);
    for (const u of [...SHARED, 'uSkyTop', 'uSkyLow', 'uAirlight', 'uFog', 'uRidge', 'uCloud', 'uTop', 'uEdge', 'uVis', 'uBack', 'uCols']) this.loc[u] = gl.getUniformLocation(this.prog, u);
    if (useCols) {
      const prog = this.program(COLS_FS);
      const loc: Record<string, WebGLUniformLocation | null> = {};
      for (const u of SHARED) loc[u] = gl.getUniformLocation(prog, u);
      this.cols = { prog, loc, tex: null, fb: null, w: 0 };
    }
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
    const c = this.cols;
    if (c?.tex) {
      this.gl.deleteTexture(c.tex);
      this.gl.deleteFramebuffer(c.fb);
      c.tex = c.fb = null;
      c.w = 0;
    }
  }

  clear() {
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /**
   * Draw the valley for a look into a canvas of `vw` x `vh` CSS px. `top`: the composition's top on the canvas (CSS px;
   * more sky above it); `edge`: the sky's fade in [from, to] and the fog foot [from, to], CSS px from the canvas top
   * (each pair strictly increasing); `vis` the scene's opacity; `back` 0 the title scene .. 1 the dark backdrop.
   */
  draw(look: ReturnType<typeof lookAt>, time: number, vw: number, vh: number, top: number, edge: [number, number, number, number], vis: number, back: number, breath: number) {
    const gl = this.gl;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const dpr = W / Math.max(1, vw);
    const L = this.loc;
    const d = this.data;
    const nb = d.bands.length;
    // the view: its width from the window's shape (narrower on a narrow screen), its vertical scale fixed
    const { hfov } = viewFor(vw, vh);
    const degPerPx = hfov / W / VIEW.exaggerate;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.bands);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.noise);
    const shared = (U: Record<string, WebGLUniformLocation | null>) => {
      gl.uniform2f(U.uRes, W, H);
      gl.uniform1f(U.uTime, time);
      gl.uniform4f(U.uView, VIEW.yaw, hfov, VIEW.top, degPerPx);
      gl.uniform4f(U.uData, d.from, d.step_deg, d.n, nb);
      gl.uniform1f(U.uEye, d.viewpoint.eye_m);
      gl.uniform4f(U.uAir, look.fogTop, look.vis, look.cloudBase, look.cloudCover);
      gl.uniform4f(U.uWet, look.rain, look.fogDensity, breath, look.exposure);
      gl.uniform1fv(U.uMid, this.mid);
      gl.uniform1i(U.uBands, 0);
      gl.uniform1i(U.uNoise, 1);
    };
    // the narrow pass: each band along each column, once
    const C = this.cols;
    if (C) {
      if (!C.tex || C.w !== W) {
        if (C.tex) gl.deleteTexture(C.tex);
        if (C.fb) gl.deleteFramebuffer(C.fb);
        C.tex = gl.createTexture()!;
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, C.tex);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, W, nb + 1);
        for (const [p, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
        C.fb = gl.createFramebuffer()!;
        gl.bindFramebuffer(gl.FRAMEBUFFER, C.fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, C.tex, 0);
        C.w = W;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, C.fb);
      gl.viewport(0, 0, W, nb + 1);
      gl.useProgram(C.prog);
      shared(C.loc);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, C.tex);
    }
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.prog);
    shared(L);
    gl.uniform1i(L.uCols, 2);
    gl.uniform1f(L.uTop, top * dpr);
    // (the shader's smoothstep edges must be strictly ordered: Metal gives NaN otherwise)
    const e0 = edge[0];
    const e1 = Math.max(edge[1], e0 + 1);
    const e2 = edge[2];
    const e3 = Math.max(edge[3], e2 + 1);
    gl.uniform4f(L.uEdge, e0 * dpr, e1 * dpr, e2 * dpr, e3 * dpr);
    gl.uniform1f(L.uVis, Number.isFinite(vis) ? Math.min(1, Math.max(0, vis)) : 0);
    gl.uniform1f(L.uBack, Number.isFinite(back) ? Math.min(1, Math.max(0, back)) : 0);
    const c = (k: string, v: number[]) => gl.uniform3f(L[k], v[0] / 255, v[1] / 255, v[2] / 255);
    c('uSkyTop', look.skyTop);
    c('uSkyLow', look.skyLow);
    c('uAirlight', look.airlight);
    c('uFog', look.fog);
    c('uRidge', look.ridge);
    c('uCloud', look.cloud);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}


// --- the arrival: what shows when (pure functions of the scroll and the viewport) -------------------------------

/**
 * The arrival scene at the head of the section, in viewport heights (V). _Valley.astro's CSS uses the same numbers
 * (the scene's 170vh, the title's sticky 8vh). ρ is the scene's top on screen over V (0 when the scene's top meets the
 * top of the screen, negative after); `a` is the fog passage's place (_mountains-fog.ts; a = 2.3 - ρ).
 * - The title comes up once the fog has wholly gone (clearAt: a = 2.3, ρ = 0), holds, and eases out over out0..out1.
 * - As it goes the light goes down on the valley into the section's backdrop over back0..back1 (its own dark palette,
 *   backdropLook), and the scene's foot is already coming up: the lead (under the scene, at (ρ + height) V) is low on
 *   the screen and comes up over lead0..lead1, the first row of photographs entering under it as the title finishes
 *   going (no stretch of the backdrop alone). The rail comes back once the backdrop is at rail[1] of its way (and goes
 *   again under rail[0]).
 * - The backdrop stays to the section's foot (the foot of its closing beat) and fades out, all at once, as that foot
 *   rises from end[0] to end[1].
 * - The composition: over the title, the highest crest under the title's columns lies skyGap below the title; in the
 *   backdrop, the skyline as it mostly runs across the window (the median crest) lies at `low` of the screen (the
 *   ridges fill the lower two thirds of the window).
 */
export const SCENE = {
  height: 1.7,
  titleTop: 0.08,
  out0: -0.8,
  out1: -0.92,
  back0: -0.8,
  back1: -1.12,
  lead0: -0.92,
  lead1: -1.04,
  rail: [0.85, 0.92] as const,
  skyGap: 0.06,
  low: 0.36,
  end: [0.9, 0.3] as const,
};

export interface SceneNow {
  /** the title's opacity (--pt-k) */
  title: number;
  /** the lead's opacity */
  lead: number;
  /** the valley picture's own opacity */
  valley: number;
  /** 0 the title scene .. 1 the section's backdrop */
  back: number;
  /** the lead's top, px from the top of the screen */
  capTop: number;
  /** anything of the valley can be on screen */
  drawn: boolean;
}

/**
 * What shows at a fog place `a`, a scene top ρ (viewport heights), a viewport height V (px), a scene height (V) and the
 * section's foot on screen (px). `fogStill`: the fog passage is the still bank (it runs on under the scene's head).
 */
export function sceneAt(a: number, rho: number, V: number, sceneH: number, foot: number, fogStill = false): SceneNow {
  const S = SCENE;
  const title = clearAt(a, fogStill) * (1 - smooth((S.out0 - rho) / (S.out0 - S.out1)));
  const lead = smooth((S.lead0 - rho) / (S.lead0 - S.lead1));
  const back = smooth((S.back0 - rho) / (S.back0 - S.back1));
  const valleyIn = smooth((a - A_COVER) / (A_SWAP - A_COVER));
  const end = smooth((foot - S.end[1] * V) / ((S.end[0] - S.end[1]) * V));
  const valley = valleyIn * end;
  return { title, lead, valley, back, capTop: (rho + sceneH) * V, drawn: valley > 0.001 };
}

/** Whether the rail is away: from the fog's full cover until the backdrop is dark under it (a state with a margin
 *  each way; its texts are the room's light inks). */
export function railGone(a: number, back: number, was: boolean): boolean {
  return a > (was ? A_COVER - 0.04 : A_COVER) && back < (was ? SCENE.rail[1] : SCENE.rail[0]);
}

/** The replay over the title: local minutes from 2 pm, record minutes a second of it being visible; it waits at
 *  4:28 pm, the section's first photograph (the section's clock, _mountains.ts, starts there). */
export const REPLAY = { from: 14 * 60, to: 16 * 60 + 28, rate: 4.5 };
export const replayMinute = (t: number) => Math.min(REPLAY.to, REPLAY.from + Math.max(0, t) * REPLAY.rate);

/**
 * The section's closing beat (_Ending.astro, a screen tall, the section's last item): while its top rises from `from`
 * to `to` of the screen's height (from the foot of the screen to its top) the valley's clock runs on from the section's
 * to night, the sun `nightAlt` degrees down (the end of nautical twilight; the backdrop's last key), so the beat is at
 * night once it fills the screen.
 */
export const ENDING = { from: 1, to: 0.04, nightAlt: -12 };
/** The local minute the sun goes down through an altitude (the computed track, interpolated). */
export function minuteAtAlt(track: { local: string; altitude_deg: number }[], alt: number): number {
  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1];
    const b = track[i];
    if (a.altitude_deg >= alt && b.altitude_deg < alt) {
      const k = (a.altitude_deg - alt) / (a.altitude_deg - b.altitude_deg);
      return minutesOf(a.local) + k * (minutesOf(b.local) - minutesOf(a.local));
    }
  }
  return minutesOf(track[track.length - 1].local);
}

/** At most this many pixels in the valley's canvas, whatever the window (it is soft: the browser scales it up). */
const MAX_PIXELS = 2e6;
/** The room's governor (components/room/governor.ts), tier by tier: the canvas's scale against MAX_PIXELS, then the
 *  frame interval (ms) over the title and behind the photographs. The valley keeps moving at every tier (the still
 *  frame is reduced motion's and the phones', as the fog's is). */
const TIER_LOOK = [
  { scale: 1, title: 33, back: 66 },
  { scale: 1, title: 33, back: 66 },
  { scale: 0.8, title: 33, back: 66 },
  { scale: 0.7, title: 50, back: 100 },
  { scale: 0.7, title: 100, back: 133 },
];

// ---------------------------------------------------------------------------------------------------------

interface MountOpts {
  hours: Hour[];
  track: { local: string; altitude_deg: number }[];
  sky: HTMLElement | null;
  /** the fog passage covers the whole screen */
  covered: () => boolean;
  /** the fog passage's place (its followed `a`), or null without the fog */
  fogA: () => number | null;
  /** the fog passage is the still bank */
  fogStill: () => boolean;
  /** the local minute the section's ground keeps at the middle of the screen (the photographs' clock), or null */
  sectionMinute: () => number | null;
  /** the room's rail: away while the scene fills the screen */
  rail: HTMLElement | null;
}

/**
 * Mount the valley. Moving: a canvas on the room's fixed sky host, the whole window and under the rail: the full
 * scene over the title, the backdrop behind the photographs. Still (reduced motion, phones): one frame drawn into a
 * canvas pinned (sticky) to the screen inside the scene. Either way the title, the lead and the rail are set here from
 * sceneAt; without WebGL they still are.
 */
export function mountValley(host: HTMLElement, data: ValleyData, opts: MountOpts) {
  const frameEl = host.querySelector<HTMLElement>('[data-valley-frame]');
  if (!frameEl) return null;
  const section = host.closest<HTMLElement>('#mountains');
  const clockEls = [...host.querySelectorAll<HTMLElement>('[data-valley-clock]')];
  const titleEl = host.querySelector<HTMLElement>('[data-valley-title]');
  const capEl = host.querySelector<HTMLElement>('[data-valley-cap]');
  // the closing beat, and its own canvas for the still night (reduced motion, phones)
  const endEl = section?.querySelector<HTMLElement>('[data-au-slot="ending"]') ?? null;
  const nightEl = endEl?.querySelector<HTMLCanvasElement>('[data-ending-night]') ?? null;
  const nightMin = minuteAtAlt(opts.track, ENDING.nightAlt);
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'au-valley';
  const r = ValleyRenderer.create(canvas, data);
  if (r) host.dataset.valleyOn = '';
  else host.dataset.valleyFailed = '';
  const gov = governor();
  const q = new URLSearchParams(location.search).get('valley');
  const pinned = q && /^\d{1,2}:\d{2}$/.test(q) ? minutesOf(q) : null;
  // (November 6, 2026, site-jp8) ?valleyreplay=reset: the replay over the title starts again from 2 pm whenever the scene
  // is come back to from below, so the title's valley is the same picture from above and from below (the proxy's
  // CATALOGUE 13). It is reset while the valley lies wholly behind the photographs (back 1), where the picture keeps
  // the section's own minute, so the reset itself never shows; scrolling back up, the light walks back to 2 pm. By
  // default the replay keeps its time, and from below the title shows the later afternoon it had reached.
  const resetFromBelow = new URLSearchParams(location.search).get('valleyreplay') === 'reset';
  const forceStill = q === 'still';
  let still: boolean | null = null;
  let stillKey = '';
  let lastClock = '';
  let lastDraw = 0;
  let lastNow = -1;
  let replayT = 0;
  let driftT = 11;
  let sized = '';
  let drawn = false;
  let near = false;
  let lastOp = '';
  let gone = false;
  const state = { minute: REPLAY.from, title: 0, lead: 0, valley: 0, back: 0, night: 0, rho: 0, a: 0, shift: 0, moved: '', railGone: false };

  const setClock = (min: number, w: Weather) => {
    const txt = `${clockText(min)} · humidity ${Math.round(w.rh)}% · ${rainWord(w)}`;
    if (txt === lastClock) return;
    lastClock = txt;
    const [t, h, rw] = txt.split(' · ');
    for (const el of clockEls) {
      const tEl = el.querySelector('[data-c-time]');
      const hEl = el.querySelector('[data-c-rh]');
      const wEl = el.querySelector('[data-c-word]');
      if (tEl) tEl.textContent = t;
      if (hEl) hEl.textContent = h;
      if (wEl) wEl.textContent = rw;
    }
  };

  // --- the composition's place: measured when the window or the title's size changes, never while scrolling ---
  let layoutKey = '';
  let titleShift = 0;
  let lowShift = 0;
  let layoutDirty = true;
  if (titleEl && 'ResizeObserver' in window) new ResizeObserver(() => (layoutDirty = true)).observe(titleEl);
  const layout = (vw: number, V: number) => {
    const key = `${vw}x${V}`;
    if (!layoutDirty && key === layoutKey) return;
    layoutDirty = false;
    layoutKey = key;
    const { pxPerDeg } = viewFor(vw, V);
    const yAt = (deg: number) => (VIEW.top - deg) * pxPerDeg; // a crest's y with the composition at the canvas top
    // the title pinned: its columns, and its foot (the How? line; an opened About hangs below it)
    let x0 = 0;
    let x1 = vw;
    let bottom = V * 0.4;
    if (titleEl) {
      const tr = titleEl.getBoundingClientRect();
      const last = titleEl.querySelector<HTMLElement>('.vt__how > summary') ?? titleEl;
      x0 = tr.left;
      x1 = tr.right;
      bottom = V * SCENE.titleTop + (last.getBoundingClientRect().bottom - tr.top);
    }
    titleShift = Math.min(V * 0.5, Math.max(-0.1 * V, bottom + SCENE.skyGap * V - yAt(skyline(data, vw, V, x0, x1, 1))));
    lowShift = SCENE.low * V - yAt(skyline(data, vw, V, 0, vw, 0.5));
  };

  const render = (min: number, time: number, vw: number, V: number, top: number, edge: [number, number, number, number], vis: number, back: number) => {
    const w = weatherAt(opts.hours, min);
    const alt = sunAlt(opts.track, min);
    const look = backdropLook(lookAt(w, alt, data.viewpoint.eye_m), alt, back);
    r?.draw(look, time, vw, V, top, edge, vis, back, 60 + 50 * smooth((w.rh - 85) / 15));
    setClock(min, w);
  };

  // the texts: one writer each, from sceneAt
  const shown = { title: '', lead: '' };
  if (titleEl && titleEl.getBoundingClientRect().top > window.innerHeight * 0.6) titleEl.dataset.wait = '';
  const setTexts = (now: SceneNow) => {
    const t = now.title.toFixed(3);
    if (titleEl && t !== shown.title) {
      titleEl.style.setProperty('--pt-k', t);
      titleEl.style.visibility = now.title > 0.002 ? '' : 'hidden';
      // its lines arrive one after another the first time it is up (the CSS staggers them)
      if (now.title > 0.5 && !('in' in titleEl.dataset)) titleEl.dataset.in = '';
      shown.title = t;
    }
    const l = now.lead.toFixed(3);
    if (capEl && l !== shown.lead) {
      capEl.style.opacity = l;
      capEl.style.visibility = now.lead > 0.002 ? '' : 'hidden';
      shown.lead = l;
    }
  };
  // the rail: wholly there or wholly away, a 200 ms fade between (as over the water)
  const setRail = (g: boolean) => {
    if (g === gone) return;
    gone = g;
    state.railGone = g;
    const rail = opts.rail;
    if (!rail) return;
    rail.style.transition = g ? 'opacity 200ms ease, visibility 0s linear 200ms' : 'opacity 200ms ease, visibility 0s';
    rail.style.opacity = g ? '0' : '';
    rail.style.visibility = g ? 'hidden' : '';
  };

  return {
    state,
    /** the valley's canvas, or null without WebGL: the window behind the photographs (on the fixed sky host) while it
     *  moves, which the rain on the lens refracts; the still frame inside the scene under reduced motion and on phones */
    canvas: r ? canvas : null,
    wants: () => near && !still,
    frame(st: { vw: number; vh: number; reducedMotion: boolean; now: number }) {
      const V = st.vh;
      const rect = frameEl.getBoundingClientRect();
      const rho = rect.top / V;
      const sceneH = rect.height / V;
      // the fog's place; without the fog, the same place from the scene's own rectangle (it sits right under the gap)
      const a = opts.fogA() ?? 2.3 - rho;
      const foot = section ? section.getBoundingClientRect().bottom : rect.bottom;
      // the closing beat's way up the screen: 0 until its top shows at the foot of the screen, 1 once it fills it
      const endTop = endEl ? endEl.getBoundingClientRect().top / V : Infinity;
      const night = smooth((ENDING.from - endTop) / (ENDING.from - ENDING.to));
      state.night = night;
      const now = sceneAt(a, rho, V, sceneH, foot, opts.fogStill());
      state.title = now.title;
      state.lead = now.lead;
      state.valley = now.valley;
      state.back = now.back;
      state.rho = rho;
      state.a = a;
      setTexts(now);
      setRail(railGone(a, now.back, gone));
      const dt = lastNow < 0 ? 0 : Math.min(0.1, Math.max(0, (st.now - lastNow) / 1000));
      lastNow = st.now;
      if (!r) return;
      const nowStill = st.reducedMotion || st.vw < 768 || forceStill;
      if (nowStill !== still) {
        still = nowStill;
        stillKey = '';
        sized = '';
        canvas.style.opacity = lastOp = '';
        if (still) frameEl.prepend(canvas);
        else if (opts.sky) opts.sky.appendChild(canvas);
        if (nightEl && !still) nightEl.style.display = '';
      }
      layout(st.vw, V);
      if (still) {
        near = false;
        const key = `${st.vw}x${V}x${rect.left}x${titleShift.toFixed(1)}`;
        if (key !== stillKey) {
          // pinned to the screen inside the scene (sticky), drawn once: the composition fills the screen (the still fog
          // bank's soft foot lies over its top as it comes up, _Valley.astro), its floor's fog sinking into the ground
          // at the foot
          Object.assign(canvas.style, { position: 'sticky', display: 'block', top: '0', left: 'auto', marginLeft: `${-rect.left}px`, width: `${st.vw}px`, height: `${V}px`, pointerEvents: 'none', zIndex: '0' });
          r.resize(st.vw, V, Math.min(Math.min(2, window.devicePixelRatio || 1), Math.sqrt(MAX_PIXELS / Math.max(1, st.vw * V))));
          // the closing beat's night first, copied into its own canvas: the backdrop's composition and palette at night,
          // filling the beat (a screen tall, the window wide, under the rail where there is one), its sky fading in from
          // the ground above and its floor's fog sinking into the ground below
          if (nightEl) {
            render(nightMin, 11.0, st.vw, V, lowShift, [0, 0.3 * V, 0.62 * V, V - 4], 1, 1);
            nightEl.width = canvas.width;
            nightEl.height = canvas.height;
            nightEl.getContext('2d')?.drawImage(canvas, 0, 0);
            Object.assign(nightEl.style, { display: 'block', left: `${-rect.left}px`, width: `${st.vw}px` });
          }
          const bottom = V - 4;
          render(pinned ?? STILL_AT, 11.0, st.vw, V, titleShift, [-2 * V, -V, bottom - 0.35 * V, bottom], 1, 0);
          stillKey = key;
        }
        return;
      }
      near = now.drawn && foot > 0;
      // off screen, gone, or wholly under the fog bank: no work (the buffer is kept, only cleared; let go once the scene
      // is more than a screen away)
      if (!near || opts.covered()) {
        if (drawn) r.clear();
        drawn = false;
        if (sized && (rect.top > 2 * V || foot < -V)) {
          r.release();
          sized = '';
        }
        return;
      }
      // the replay runs only while the title's valley can be seen: it starts when the bank first thins off it and
      // never carries time over from while it was off screen; the drift slows by half into the backdrop
      if (a >= DIS_START && now.back < 0.999) replayT += dt;
      else if (resetFromBelow && now.back >= 0.999 && opts.sectionMinute() !== null) replayT = 0;
      driftT += dt * (1 - 0.5 * now.back);
      const tl = TIER_LOOK[Math.min(TIER_LOOK.length - 1, Math.max(0, gov.tier))];
      const dpr = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / Math.max(1, st.vw * V))) * tl.scale;
      const key = `${st.vw}x${V}x${dpr.toFixed(3)}`;
      if (sized !== key) {
        Object.assign(canvas.style, { position: 'absolute', inset: '0', left: '0', top: '0', margin: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '1' });
        r.resize(st.vw, V, dpr);
        sized = key;
        lastDraw = 0;
        state.moved = '';
      }
      // the scene's strength is the canvas's own opacity (the picture under it does not change with it: a scroll through
      // the fog's clearing or the section's foot draws nothing)
      const op = now.valley >= 0.999 ? '' : now.valley.toFixed(3);
      if (op !== lastOp) canvas.style.opacity = lastOp = op;
      // a time-lapse, not an animation: 30 frames a second over the title, 15 in the backdrop; a scroll that moves the
      // composition or its light is drawn at once (at most 60 a second)
      const shift = titleShift + (lowShift - titleShift) * now.back;
      const moved = `${shift.toFixed(1)}:${now.back.toFixed(3)}`;
      const period = moved !== state.moved ? 16 : now.back > 0.999 ? tl.back : tl.title;
      if (st.now - lastDraw < period) return;
      lastDraw = st.now;
      state.moved = moved;
      state.shift = shift;
      const rm = replayMinute(replayT);
      const sm = opts.sectionMinute();
      const base = sm === null ? rm : rm + (Math.max(rm, sm) - rm) * now.back;
      const min = pinned ?? base + (Math.max(base, nightMin) - base) * night;
      state.minute = min;
      // (the edges are off the canvas: nothing fades at the top, no fog foot)
      render(min, driftT, st.vw, V, shift, [-2 * V, -V, 2 * V, 3 * V], 1, now.back);
      drawn = true;
    },
  };
}
