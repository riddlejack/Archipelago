// Holy Cities, the lights going down and the door of light: pinned stills for Jack to approve or refuse (lab only).
//
//   ?state=sepulchre            the Holy Sepulchre group on its ground (scroll for the second and third rows)
//   ?state=door&open=0..1       the passage from the church to the Wall; 0 the door shut, 1 the Wall's ground
//   ?state=wall                 the Western Wall group on its ground, after the door
//
// Nothing moves: every state is a still, the same for a visitor who prefers reduced motion and on a phone. The
// ground is one WebGL2 canvas fixed behind the page, re-drawn only on load, resize and scroll; at most 2.45
// megapixels whatever the window and the pixel ratio (the ground is soft light, dithered; the hard edges are drawn
// analytically). The candle flames' cores are SVG over it, at the screen's own resolution, so they stay crisp at 2x.
// The passage's shaders are in _holy-cities-door-glsl.ts; `window.__door.bench(n, open?)` times n frames of it.
//
// What is SAMPLED (all from Jack's photographs; values and the method in _holy-cities-door-palette.ts):
//   - the church's black (DSC_7346's edges: 0 0 0), so the candles photograph has no rectangle round it;
//   - the colour of each Holy Sepulchre photograph's edges, which the ground continues a little way where it meets
//     the frame, and each photograph's light by height (the brightest tenth of 16 bands), which the ground carries
//     beside the frame at the same height: the gold beside the lattice window, the teal beside the scarf;
//   - the candle flames: their heights in the frame, their size (5 x 21 px in the 1200 px frame), the core's colour,
//     the base's orange, and the halo's fall-off, ring by ring, out to the dim red of the arch they light;
//   - the Wall's stone, band by band in each of the five Wall frames, and the paler top and warmer middle of all
//     five together: the daylight through the door, the Wall's ground, and the stone colour of the church's walls
//     and floor in the passage (the light on them is daylight; the colour of the stone is the Wall's).
// What is DRAWN (designed here, not measured):
//   - where the continuation candles stand (a stand of five tapers, one tall taper, a stand of three, a single,
//     then one beside each of the next two rows), at the sampled heights and sizes, fewer with distance;
//   - the passage. Up to 0.08 (the slit, approved as it is): a door of 2.3 x 4.6 m (1:2) in a stone wall 1 m thick,
//     two leaves opening inward, the viewer 14 m away; the floor and the air lit by the daylight seen through the
//     slit (Lambert's polygon form factor), the polished floor's reflection, the eye's exposure and glare. After it
//     the light carries the passage, not the geometry: the slit widens to the whole door by 0.3 while the leaves and
//     the wall's depth go to nothing (a clean opening in a thin dark plane) and the viewer walks toward it, looking
//     up into the light, so the lintel and the floor line leave the frame by 0.3 and the jambs by 0.9. The eye: the
//     exposure falls to the daylight's own; a share of the opening's light is spread over the eye (four Gaussian
//     widths, a hand's width to most of the screen, taken from the opening, not added, so the light is continuous
//     across the hard jambs); the daylight in the opening is brightest near its top (paler, cooler: the sky's) and
//     resolves into the Wall's ground by height; the dark lifts from the opening outward toward the Wall's stone,
//     and at 1 the screen is exactly the Wall's ground. The candles go out of the frame as the viewer passes the
//     near ones and drown as the light round them grows past them. The schedule is the curves after `curve()`;
//   - the quiet variation of the Wall's ground (two octaves of smooth noise in tone and in warmth, between the
//     soldier's warm stone and the prayer shawl's cool grey); no blocks, joints or notes are drawn.
import { CHURCH, WALL, WALL_GROUND, FLAME, FLAME_HEIGHTS, type ChurchPhoto } from './_holy-cities-door-palette';
import { VERT, COMMON, CANDLES, WALL_FIELD, AIR_FRAG, PASSAGE_FRAG } from './_holy-cities-door-glsl';

export type DoorState = 'sepulchre' | 'door' | 'wall';
export const THUMB = (id: string) => `http://127.0.0.1:8774/img/thumbs/${id}.jpg`;
const MAX_PIXELS = 2.45e6;
/** the eye's exposure in the dark church, relative to the Wall's daylight (1) */
const E0 = 14;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const hex = (h: string): [number, number, number] => {
  const s = h.replace('#', '');
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
};
const lin1 = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const lin = (h: string): [number, number, number] => hex(h).map((c) => lin1(c / 255)) as [number, number, number];
const srgb1 = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const relLum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** OKLCH to sRGB (0..1, clipped), for the label inks. */
function oklch(L: number, C: number, hDeg: number): [number, number, number] {
  const h = (hDeg * Math.PI) / 180;
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return [r, g, bb].map((c) => clamp01(srgb1(clamp01(c)))) as [number, number, number];
}

// ---------------------------------------------------------------------------------------------------------------
// The candles beyond the photograph (state 1). Drawn: positions are chosen; heights and sizes are the frame's.
// `at`: where the stand is, as a share of the ground between the frame's right edge and the window's; flames: [dx px
// at a 1200 px frame, height in the frame, size].
const STANDS: { at: number; v: number; flames: [number, number, number][] }[] = [
  // a stand of five tapers, like the stands in the frame; tips at the clusters' heights
  { at: 0.17, v: 0.5, flames: [[0, -0.004, 1], [10, -0.013, 0.95], [19, 0.003, 1], [29, -0.008, 0.9], [37, 0.006, 0.85]] },
  // one tall taper, as the one at 0.40 in the frame
  { at: 0.43, v: FLAME_HEIGHTS.tallest + 0.006, flames: [[0, 0, 0.95]] },
  // a stand of three, further off and smaller
  { at: 0.63, v: 0.517, flames: [[0, 0, 0.78], [9, -0.009, 0.74], [17, 0.003, 0.76]] },
  // one, further still
  { at: 0.87, v: 0.474, flames: [[0, 0, 0.62]] },
];

/** The passage's candles, in the church's space (m): x across, y up, z away from the viewer. Drawn. */
const DOOR_CANDLES: [number, number, number, number][] = [
  // a stand of five on the left
  [-3.3, 1.62, 6.2, 1], [-3.18, 1.55, 6.2, 1], [-3.06, 1.66, 6.25, 1], [-2.95, 1.58, 6.2, 0.95], [-2.84, 1.64, 6.25, 0.9],
  // a tall single on the right, nearer
  [2.6, 1.95, 4.6, 1],
  // a stand of three on the right, further
  [2.2, 1.6, 9.4, 1], [2.31, 1.56, 9.4, 1], [2.41, 1.63, 9.45, 1],
  // two singles far off by the door's wall
  [-2.1, 1.7, 12.2, 1], [3.6, 1.55, 12.6, 1],
];

// ---------------------------------------------------------------------------------------------------------------
const FRAG = `#version 300 es
precision highp float;
precision highp int;
out vec4 o;
uniform vec2 uRes;       // canvas px
uniform vec2 uView;      // window, CSS px
uniform int uMode;       // 0 church ground, 2 wall ground
uniform sampler2D uChurch;  // 208 x n: top 0..47, right 48..95, bottom 96..143, left 144..191, breath 192..207 (sRGB)
uniform sampler2D uStone;   // 8 x n (sRGB)
uniform vec4 uRect[6];      // photographs on screen, CSS px (x0, y0, x1, y1)
uniform int uRow[6];
uniform int uN;
uniform float uBreath, uRailX;
uniform float uBreathK[6];
uniform float uEdgeK[6];
uniform float uEdgeL[6];
${COMMON}
${CANDLES}
${WALL_FIELD}
// n samples from column base: the edges have 48, the breath 16
vec3 strip(int row, int base, float t, int n) {
  float fn = float(n);
  float x = clamp(t * fn - 0.5, 0.0, fn - 1.0);
  int i0 = int(floor(x)); int i1 = min(i0 + 1, n - 1); float f = x - float(i0);
  vec3 a = texelFetch(uChurch, ivec2(base + i0, row), 0).rgb;
  vec3 b = texelFetch(uChurch, ivec2(base + i1, row), 0).rgb;
  return toLin(mix(a, b, f));
}
vec3 stone(int row, float t) {
  float x = clamp(t * 8.0 - 0.5, 0.0, 7.0);
  int i0 = int(floor(x)); int i1 = min(i0 + 1, 7); float f = x - float(i0);
  return toLin(mix(texelFetch(uStone, ivec2(i0, row), 0).rgb, texelFetch(uStone, ivec2(i1, row), 0).rgb, f));
}

// ---------------- the church's ground ----------------
vec3 churchGround(vec2 p) {
  float d1 = 1e6, d2 = 1e6;
  for (int i = 0; i < 6; i++) {
    if (i >= uN) break;
    vec4 r = uRect[i]; float d = length(p - clamp(p, r.xy, r.zw));
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  // 0 in a gutter between two photographs, 1 in open ground: the gutters stay the church's black
  float openG = smoothstep(20.0, 110.0, d1 + d2);
  vec3 L = vec3(0.0);
  for (int i = 0; i < 6; i++) {
    if (i >= uN) break;
    vec4 r = uRect[i]; int row = uRow[i];
    vec2 q = clamp(p, r.xy, r.zw); vec2 dv = p - q; float d = length(dv);
    if (d <= 0.0) continue;
    float u = (q.x - r.x) / (r.z - r.x), v = (q.y - r.y) / (r.w - r.y);
    vec3 side = dv.x < 0.0 ? strip(row, 144, v, 48) : strip(row, 48, v, 48);
    vec3 tb = dv.y < 0.0 ? strip(row, 0, u, 48) : strip(row, 96, u, 48);
    float wx = abs(dv.x), wy = abs(dv.y);
    vec3 ce = (side * wx + tb * wy) / max(wx + wy, 1e-4);
    // the frame's own edge light, carried a short way out (a feather, so a lit edge is not cut off)
    L += ce * uEdgeK[i] * exp(-d / uEdgeL[i]) * openG;
    // its light by height, beside it: from nothing at the frame's edge (whose dark it matches) to a breath a
    // hand's width out, then away into the dark; softened along the height; never into the rail
    float hgt = r.w - r.y;
    float vv = (p.y - r.y) / hgt;
    float ax = abs(dv.x);
    if (ax > 0.0 && uBreathK[i] > 0.0) {
      vec3 b = vec3(0.0);
      for (int k = -3; k <= 3; k++) b += strip(row, 192, clamp(vv + float(k) * 0.06, 0.0, 1.0), 16) * (4.0 - abs(float(k)));
      b /= 16.0;
      b = max(mix(vec3(lum(b)), b, 1.5), 0.0);
      float dy = max(max(-vv, vv - 1.0), 0.0);
      float vf = exp(-dy * dy / (0.2 * 0.2));
      float ramp = (1.0 - exp(-ax / 90.0)) * exp(-ax / 420.0);
      float rail = mix(0.55, 1.0, smoothstep(uRailX - 220.0, uRailX + 40.0, p.x));
      L += b * uBreath * uBreathK[i] * ramp * vf * rail * openG;
    }
  }
  L += candles(p, 1.0) * smoothstep(0.0, 150.0, d1);
  return L;
}

// ---------------- the Wall's ground ----------------
vec3 wallGround(vec2 p) {
  vec3 c = wallField(vec2(p.x, p.y - uFieldY));
  // beside a photograph the ground takes the colour of its stone at that height (the soldier's warm stone, the
  // prayer shawl's grey), at the ground's own tone: no darker ring round a frame
  vec3 hue = vec3(0.0); float wsum = 0.0;
  for (int i = 0; i < 6; i++) {
    if (i >= uN) break;
    vec4 r = uRect[i]; vec2 q = clamp(p, r.xy, r.zw); float d = length(p - q);
    if (d <= 0.0) continue;
    float vv = (p.y - r.y) / (r.w - r.y);
    float dy = max(max(-vv, vv - 1.0), 0.0);
    vec3 st = stone(uRow[i], clamp(vv, 0.0, 1.0));
    float w = exp(-d / 240.0) * exp(-dy * dy / 0.04);
    hue += st / lum(st) * w; wsum += w;
  }
  if (wsum > 0.0) c = mix(c, lum(c) * hue / wsum, min(wsum, 1.0) * 0.5);
  return c;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * (uView / uRes);
  vec3 c = uMode == 0 ? churchGround(p) : wallGround(p);
  vec3 s = toSrgb(c);
  // dither: triangular noise of one level, per canvas pixel
  vec2 fp = floor(gl_FragCoord.xy);
  s += (rnd(fp, 1u) - rnd(fp, 2u)) / 255.0;
  o = vec4(s, 1.0);
}`;

// ---------------------------------------------------------------------------------------------------------------
interface Mounted {
  render(): void;
}

function shader(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
  return s;
}

function dataTexture(gl: WebGL2RenderingContext, w: number, h: number, rgb: number[][]) {
  const data = new Uint8Array(w * h * 4);
  rgb.forEach((c, i) => data.set([c[0], c[1], c[2], 255], i * 4));
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  return t;
}
const samples = (s: string) => s.split(' ').map(hex);

/** The flame's core, drawn in SVG at the screen's resolution: a slender spindle, the core's cream in the middle,
 *  the base's orange at its foot and edges, soft at the rim (no outline). Local units: 1 = the flame's height. */
function flameDefs(svg: SVGSVGElement) {
  const ns = 'http://www.w3.org/2000/svg';
  const defs = document.createElementNS(ns, 'defs');
  defs.innerHTML = `
    <radialGradient id="fl-outer" cx="0.5" cy="0.66" r="0.62" fx="0.5" fy="0.74">
      <stop offset="0" stop-color="${FLAME.core}" stop-opacity="1"/>
      <stop offset="0.4" stop-color="#fff0d0" stop-opacity="1"/>
      <stop offset="0.7" stop-color="#ffc874" stop-opacity="0.95"/>
      <stop offset="0.88" stop-color="${FLAME.base}" stop-opacity="0.6"/>
      <stop offset="1" stop-color="#e0661a" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="fl-inner" cx="0.5" cy="0.6" r="0.5">
      <stop offset="0" stop-color="#fffef8" stop-opacity="1"/>
      <stop offset="0.6" stop-color="${FLAME.core}" stop-opacity="0.9"/>
      <stop offset="1" stop-color="${FLAME.core}" stop-opacity="0"/>
    </radialGradient>
    <symbol id="flame" viewBox="-0.2 -1.04 0.4 1.26" overflow="visible">
      <path fill="url(#fl-outer)" d="M0.035,-1 C0.05,-0.82 0.128,-0.58 0.126,-0.31 C0.124,-0.05 0.074,0.12 0,0.12 C-0.074,0.12 -0.124,-0.05 -0.12,-0.3 C-0.116,-0.56 -0.02,-0.8 0.035,-1 Z"/>
      <ellipse fill="url(#fl-inner)" cx="0.002" cy="-0.22" rx="0.062" ry="0.3"/>
    </symbol>`;
  svg.appendChild(defs);
}
function placeFlame(svg: SVGSVGElement, x: number, y: number, hPx: number, lean: number, opacity: number) {
  const ns = 'http://www.w3.org/2000/svg';
  const g = document.createElementNS(ns, 'use');
  g.setAttribute('href', '#flame');
  // the symbol's box is 0.4 x 1.26 flame heights, its origin 0.2 in and 1.04 down
  const w = 0.4 * hPx, h = 1.26 * hPx;
  g.setAttribute('x', String(-0.2 * hPx));
  g.setAttribute('y', String(-1.04 * hPx));
  g.setAttribute('width', String(w));
  g.setAttribute('height', String(h));
  // y is the flame's centre (the bloom's centre); the symbol's origin is the flame's foot
  // no two alike: a little narrower or wider, by the lean
  const sx = 0.86 + 0.2 * (((lean * 7.31) % 1 + 1) % 1);
  g.setAttribute('transform', `translate(${x.toFixed(2)} ${(y + 0.42 * hPx).toFixed(2)}) rotate(${lean.toFixed(1)}) scale(${sx.toFixed(3)} 1)`);
  if (opacity < 1) g.setAttribute('opacity', opacity.toFixed(3));
  svg.appendChild(g);
}

// ---------------------------------------------------------------------------------------------------------------
// The passage's schedule: what `open` does, as smooth monotone curves through chosen values (designed, not measured).
/** Monotone cubic through the knots (Fritsch and Butland), flat outside them. */
function curve(k: [number, number][]) {
  const n = k.length;
  const h: number[] = [], s: number[] = [];
  for (let i = 0; i < n - 1; i++) { h.push(k[i + 1][0] - k[i][0]); s.push((k[i + 1][1] - k[i][1]) / h[i]); }
  const m: number[] = [s[0]];
  for (let i = 1; i < n - 1; i++) m.push(s[i - 1] * s[i] <= 0 ? 0 : (3 * (h[i - 1] + h[i])) / ((2 * h[i] + h[i - 1]) / s[i - 1] + (h[i] + 2 * h[i - 1]) / s[i]));
  m.push(s[n - 2]);
  return (x: number) => {
    if (x <= k[0][0]) return k[0][1];
    if (x >= k[n - 1][0]) return k[n - 1][1];
    let i = 0;
    while (x > k[i + 1][0]) i++;
    const t = (x - k[i][0]) / h[i], t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * k[i][1] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * k[i + 1][1] + (t3 - t2) * h[i] * m[i + 1];
  };
}
/** The slit of 0.08, where the new passage starts from (the leaves 24 degrees open, as before). */
const O8 = 0.08;
const G8 = Math.pow(O8 / 0.45, 1.4);
const TH8 = Math.acos(1 - G8);
const DOOR = { W: 2.3, Hd: 4.6, D: 14, eye: 1.6, camX: 0.22 };
const S8 = 0.5 * DOOR.W * G8;
/** half the opening's width in the door's plane (m): the slit, then the whole door by 0.3 */
const SLIT = curve([[O8, S8], [0.14, 0.2], [0.2, 0.42], [0.26, 0.8], [0.3, 0.5 * DOOR.W]]);
/** the viewer's approach, as how much larger the door looks than from 14 m: the lintel and the floor line leave the
 *  frame by 0.3, the jambs by 0.9 */
const ZOOM = curve([[O8, 1], [0.15, 1.25], [0.22, 1.75], [0.3, 2.65], [0.4, 3.4], [0.5, 4.2], [0.6, 4.9], [0.7, 5.6], [0.85, 7.0], [1, 11.5]]);
/** where the horizon sits on the screen (share of its height): the viewer looks up into the light as they come */
const CY = curve([[O8, 0.44], [0.15, 0.49], [0.22, 0.57], [0.3, 0.66], [1, 0.66]]);
/** the eye's exposure above the daylight's, as a share of what it was at 0.08 */
const EXPO = curve([[O8, 1], [0.14, 0.8], [0.2, 0.6], [0.27, 0.4], [0.35, 0.25], [0.5, 0.09], [0.6, 0.04], [0.7, 0.015], [0.85, 0.002], [1, 0]]);
/** the near glare round the opening, as a share of what it was */
const NEAR = curve([[O8, 1], [0.2, 0.6], [0.3, 0.2], [0.4, 0], [1, 0]]);
/** the bloom: strength (times the opening's exposed luminance), widths (shares of the window's height), weights */
const BLOOM = curve([[O8, 0], [0.14, 0.35], [0.2, 0.5], [0.35, 0.7], [0.5, 0.66], [0.6, 0.5], [0.7, 0.28], [0.85, 0.05], [1, 0]]);
const BLOOM_SIG = [0.008, 0.04, 0.13, 0.4];
const BLOOM_W = [0.18, 0.4, 0.26, 0.16];
/** the eye's fall-off toward the edges of the view */
const VIG = curve([[O8, 0], [0.2, 0.45], [0.5, 0.38], [0.6, 0.22], [0.7, 0.12], [0.85, 0.03], [0.9, 0], [1, 0]]);
/** the veil: its strength, and the stone tone it takes the dark to (a share of the Wall's ground) */
const LIFT = curve([[O8, 0], [0.3, 0], [0.4, 1.0], [0.5, 2.8], [0.6, 5.8], [0.7, 8.5], [0.85, 14], [1, 18]]);
const LIFT_TO = curve([[O8, 0.85], [0.5, 0.9], [0.6, 0.93], [0.7, 0.95], [0.85, 0.955], [1, 1]]);
/** the daylight's brightest height and spread (shares of the window's height), how much brighter it is there than the
 *  Wall's ground, and the share of the veil that comes from the opening's whole height rather than from there */
const DAY_Y = 0.1, DAY_SPREAD = 0.3;
/** the depth of the slow swells in the daylight while the eye adapts (0 at the slit and at 1) */
const DAY_VAR = curve([[O8, 0], [0.2, 0.1], [0.35, 0.14], [0.6, 0.12], [0.85, 0.04], [1, 0]]);
const DAY_PEAK = curve([[O8, 0], [0.2, 2.5], [0.35, 2.2], [0.5, 1.0], [0.6, 0.55], [0.7, 0.25], [0.85, 0.03], [1, 0]]);
/** the church's own light (its walls and floor, the air) as the eye adapts to the daylight */
const DIM = curve([[O8, 1], [0.2, 0.75], [0.35, 0.4], [0.6, 0.25], [1, 0.2]]);
/** how soft the jambs are (CSS px at a 1200 px window), from the moment the opening is a plain rectangle */
const SOFT = curve([[0.3, 0.001], [0.6, 3], [0.85, 9], [1, 12]]);

function erfJ(x: number) {
  const s = Math.sign(x); x = Math.abs(x); const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return s * y;
}
function boxBlurJ(px: number, py: number, R: number[], s: number) {
  const k = 0.70710678 / s;
  return 0.25 * (erfJ((R[2] - px) * k) - erfJ((R[0] - px) * k)) * (erfJ((R[3] - py) * k) - erfJ((R[1] - py) * k));
}

// ---------------------------------------------------------------------------------------------------------------
export function mountDoorLab(opts: { canvas: HTMLCanvasElement; state: DoorState; open: number; svgPage: SVGSVGElement; svgFixed: SVGSVGElement }): Mounted {
  const { canvas, state, svgPage, svgFixed } = opts;
  const open = clamp01(opts.open);
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: true })!;
  if (!gl) throw new Error('WebGL2 unavailable');
  const program = (fs: string) => {
    const p = gl.createProgram()!;
    gl.attachShader(p, shader(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, shader(gl, gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'a');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    const cache = new Map<string, WebGLUniformLocation | null>();
    const U = (n: string) => { if (!cache.has(n)) cache.set(n, gl.getUniformLocation(p, n)); return cache.get(n)!; };
    return { p, U };
  };
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  // the passage draws with its own two programs; the church's and the Wall's grounds with the first
  const ground = state === 'door' ? null : program(FRAG);
  const air = state === 'door' ? program(AIR_FRAG) : null;
  const pass = state === 'door' ? program(PASSAGE_FRAG) : null;
  const main = (ground ?? pass)!;
  const U = main.U;
  gl.useProgram(main.p);

  // data: the church photographs' edges and light by height; the Wall photographs' stone by height
  const churchKeys = Object.keys(CHURCH) as (keyof typeof CHURCH)[];
  const wallKeys = Object.keys(WALL) as (keyof typeof WALL)[];
  if (ground) {
    const churchRows: number[][] = [];
    for (const k of churchKeys) {
      const ph: ChurchPhoto = CHURCH[k];
      churchRows.push(...samples(ph.top), ...samples(ph.right), ...samples(ph.bottom), ...samples(ph.left), ...samples(ph.breath));
    }
    const wallRows: number[][] = [];
    for (const k of wallKeys) wallRows.push(...WALL[k].stone.split(' ').map(hex));
    gl.activeTexture(gl.TEXTURE0);
    dataTexture(gl, 208, churchKeys.length, churchRows);
    gl.uniform1i(U('uChurch'), 0);
    gl.activeTexture(gl.TEXTURE1);
    dataTexture(gl, 8, wallKeys.length, wallRows);
    gl.uniform1i(U('uStone'), 1);
  }

  const g3 = (n: string, h: string) => gl.uniform3fv(U(n), lin(h));
  g3('uWTop', WALL_GROUND.top); g3('uWUpper', WALL_GROUND.upper); g3('uWLower', WALL_GROUND.lower);
  g3('uWBottom', WALL_GROUND.bottom); g3('uWCool', WALL_GROUND.cool); g3('uWWarm', WALL_GROUND.warm);
  // the daylight that comes in: the Wall's paler stone, as light; the church's stone colour: the Wall's warm stone
  // half the Wall's pale stone, half a neutral of the same luminance: the flat sky's light with the stone's
  const top = lin(WALL_GROUND.top);
  const topL = relLum(...top);
  const skyCol = top.map((c) => 0.5 * c + 0.5 * topL);
  const st = lin(WALL_GROUND.warm);
  const stL = relLum(...st);
  const stoneCol = st.map((c) => (0.5 * (c / stL) + 0.5) * 0.32);
  if (ground) gl.uniform1f(U('uBreath'), 0.012);
  // the breath by photograph (the candles' light continues as candle points instead; the scarf's teal is dim in
  // its frame and needs more to be seen at all)
  const breathK: Record<string, number> = { candles: 0, window: 1, scarf: 3.5, priest: 1, procession: 1 };
  // the edge feather: the candles photograph's own black is matched in full where it meets the ground (its edges
  // are 0 0 0 but for the lit plinth at the left, 10 to 21 red); the others' lit edges are only softened
  const edgeK: Record<string, number> = { candles: 1, window: 0.1, scarf: 0.1, priest: 0.25, procession: 0.25 };
  const edgeL: Record<string, number> = { candles: 26, window: 6, scarf: 6, priest: 12, procession: 12 };

  if (ground) gl.uniform1i(U('uMode'), state === 'sepulchre' ? 0 : 2);
  if (state === 'door') flameDefs(svgFixed);
  else if (state === 'sepulchre') flameDefs(svgPage);

  // the passage: constants for both of its programs, and the air's target (a quarter of the canvas each way)
  let airTarget: { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number } | null = null;
  const halfFloat = state === 'door' && !!gl.getExtension('EXT_color_buffer_float');
  if (air && pass) {
    for (const pr of [air, pass]) {
      gl.useProgram(pr.p);
      gl.uniform3fv(pr.U('uSkyCol'), skyCol);
      gl.uniform1f(pr.U('uSky'), 3.0);
      gl.uniform1f(pr.U('uAmb'), 0.9);
      gl.uniform1f(pr.U('uSigma'), 0.004);
    }
    gl.useProgram(pass.p);
    gl.uniform3fv(pass.U('uStoneCol'), stoneCol);
    gl.uniform1f(pass.U('uPolish'), 0.05);
    gl.uniform1i(pass.U('uAir'), 2);
  }
  const airFor = (cw: number, ch: number) => {
    const w = Math.ceil(cw / 4), h = Math.ceil(ch / 4);
    if (airTarget && airTarget.w === w && airTarget.h === h) return airTarget;
    if (airTarget) { gl.deleteTexture(airTarget.tex); gl.deleteFramebuffer(airTarget.fb); }
    const tex = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) { gl.deleteTexture(tex); gl.deleteFramebuffer(fb); return null; }
    airTarget = { tex, fb, w, h };
    return airTarget;
  };

  const info: Record<string, unknown> = { state, open };
  (window as unknown as { __door: unknown }).__door = info;

  const rail = () => (innerWidth >= 900 ? Math.min(340, Math.max(260, 0.24 * innerWidth)) : 0);

  /** The passage's space at `o`: up to 0.08 the leaves open on the slit as before; after it the slit widens to the
   *  whole door while the leaves and the wall's depth go to nothing, and the viewer walks toward it. */
  function passageAt(o: number, vw: number, vh: number) {
    const { W, Hd, D, eye, camX } = DOOR;
    const f = 1.22 * vh;
    const r = rail();
    const cx = r > 0 ? r + (vw - r) / 2 : vw / 2;
    let theta: number, lw: number, th: number, T: number, zc: number, cyK: number, gap: number;
    if (o <= O8) {
      // the leaves: a slit at 0.08 (as the first version: shut at 0)
      const g = Math.pow(clamp01(o / 0.45), 1.4);
      theta = Math.acos(1 - g); lw = 0.5 * W; th = 0.09; T = 1.0; zc = 0; cyK = 0.44; gap = g;
    } else {
      const s = SLIT(o);
      theta = TH8 * (1 - smooth(O8, 0.18, o));
      th = 0.09 * (1 - smooth(O8, 0.14, o));
      lw = Math.max(0, (0.5 * W - s) / Math.cos(theta));
      if (lw < 1e-4) lw = 0;
      T = 1 - smooth(O8, 0.2, o);
      zc = D - D / ZOOM(o);
      cyK = CY(o);
      gap = s / (0.5 * W);
    }
    const cy = cyK * vh;
    const proj = (x: number, y: number, z: number) => [cx + (f * (x - camX)) / (z - zc), cy - (f * (y - eye)) / (z - zc)];
    // the visible opening on screen: the outer face's opening, narrowed to the gap between the leaves
    let rect: [number, number, number, number];
    if (zc >= D + T) rect = [0, 0, vw, vh];
    else {
      const [ox0, oy0] = proj(-0.5 * W, Hd, D + T);
      const [ox1, oy1] = proj(0.5 * W, 0, D + T);
      let x0 = ox0, x1 = ox1;
      if (lw > 0) {
        const zf = D - lw * Math.sin(theta), xL = -0.5 * W + lw * Math.cos(theta);
        // the free edge and its outer corner
        const xc = xL + th * Math.sin(theta), zcn = zf + th * Math.cos(theta);
        if (zf > zc + 0.05 && zcn > zc + 0.05) {
          x0 = Math.max(x0, proj(xL, 0, zf)[0], proj(xc, 0, zcn)[0]);
          x1 = Math.min(x1, proj(-xL, 0, zf)[0], proj(-xc, 0, zcn)[0]);
        }
      }
      rect = [x0, oy0, x1, oy1];
    }
    const cr = [Math.max(0, rect[0]), Math.max(0, rect[1]), Math.min(vw, rect[2]), Math.min(vh, rect[3])];
    const cover = Math.max(0, cr[2] - cr[0]) * Math.max(0, cr[3] - cr[1]) / (vw * vh);
    // the leaves' extent on screen, while they stand at an angle in front of the wall's plane: there the air ends
    // on the leaf beside the slit and on the plane through it, an edge the quarter-resolution air cannot follow, so
    // it is drawn at full resolution (once the leaves lie in the plane every ray's air ends on it)
    let band = [0, 0, 0, 0];
    if (lw > 0 && theta > 1e-3 && zc < D - lw * Math.sin(theta) - 0.05) {
      const zf = D - lw * Math.sin(theta);
      const yTop = proj(0, Hd, zf)[1], yBot = proj(0, 0, zf)[1];
      band = [rect[0] - 56, Math.min(yTop, rect[1]) - 16, rect[2] + 56, Math.max(yBot, rect[3]) + 16];
    }
    return { theta, lw, th, T, zc, cy, gap, f, cx, proj, rect, clip: cr, cover, band };
  }

  let renders = 0;
  function render(openAt = open) {
    info.renders = ++renders;
    const vw = innerWidth, vh = innerHeight;
    const dpr = devicePixelRatio || 1;
    const s = Math.min(dpr, Math.sqrt(MAX_PIXELS / (vw * vh)));
    const cw = Math.round(vw * s), ch = Math.round(vh * s);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    gl.viewport(0, 0, cw, ch);
    gl.useProgram(main.p);
    gl.uniform2f(U('uRes'), cw, ch);
    gl.uniform2f(U('uView'), vw, vh);
    info.canvas = { w: cw, h: ch, mp: +((cw * ch) / 1e6).toFixed(3), cssPerPx: +(1 / s).toFixed(3), dpr };

    const cand: number[] = [];
    let nc = 0;
    const flamesOut: [number, number, number, number, number][] = [];
    if (state === 'sepulchre' || state === 'wall') {
      const imgs = [...document.querySelectorAll<HTMLImageElement>(`[data-state="${state}"] img[data-key]`)];
      const rects: number[] = [];
      const rows: number[] = [];
      for (const im of imgs) {
        const r = im.getBoundingClientRect();
        if (r.bottom < -400 || r.top > vh + 400 || rects.length >= 24) continue;
        rects.push(r.left, r.top, r.right, r.bottom);
        const key = im.dataset.key!;
        rows.push(state === 'sepulchre' ? churchKeys.indexOf(key as never) : wallKeys.indexOf(key as never));
      }
      while (rects.length < 24) rects.push(-1e5, -1e5, -1e5 + 1, -1e5 + 1);
      while (rows.length < 6) rows.push(0);
      gl.uniform4fv(U('uRect'), new Float32Array(rects));
      gl.uniform1iv(U('uRow'), new Int32Array(rows.slice(0, 6)));
      const keysOn = imgs.filter((im) => { const r = im.getBoundingClientRect(); return !(r.bottom < -400 || r.top > vh + 400); }).map((im) => im.dataset.key!);
      const bk = keysOn.map((k) => breathK[k] ?? 0);
      while (bk.length < 6) bk.push(0);
      gl.uniform1fv(U('uBreathK'), new Float32Array(bk.slice(0, 6)));
      const ek = keysOn.map((k) => edgeK[k] ?? 0.2), el = keysOn.map((k) => edgeL[k] ?? 10);
      while (ek.length < 6) { ek.push(0); el.push(10); }
      gl.uniform1fv(U('uEdgeK'), new Float32Array(ek.slice(0, 6)));
      gl.uniform1fv(U('uEdgeL'), new Float32Array(el.slice(0, 6)));
      gl.uniform1f(U('uRailX'), rail());
      gl.uniform1i(U('uN'), Math.min(6, imgs.filter((im) => { const r = im.getBoundingClientRect(); return !(r.bottom < -400 || r.top > vh + 400); }).length));
    }
    if (state === 'sepulchre') {
      // candles beyond the header photograph, in page coordinates, then moved with the scroll
      const head = document.querySelector<HTMLImageElement>('[data-key="candles"]')!;
      const hr = head.getBoundingClientRect();
      const top = hr.top + scrollY, h = hr.height, right = hr.right;
      const k = h / 1200;
      const strip = vw - right;
      if (strip >= 120) {
        for (const sd of STANDS) {
          const x0 = right + Math.max(sd.at * strip, 46 * k);
          for (const [dx, dv, sz] of sd.flames) {
            const x = x0 + dx * k;
            if (x > vw - 14 * k) continue;
            flamesOut.push([x, top + (sd.v + dv) * h, sz, 1, ((x * 7.3 + sd.v * 91) % 9) - 4.5]);
          }
        }
      } else {
        // a phone: the frame spans the column, so its candles continue in the band under it, across the width
        const kk = Math.max(k, 0.55);
        for (const sd of STANDS) {
          const x0 = hr.left + (0.1 + 0.8 * sd.at) * hr.width;
          for (const [dx, dv, sz] of sd.flames) {
            flamesOut.push([x0 + dx * kk, top + h + 30 + (sd.v - 0.5 + dv) * 160 * kk, sz * (kk / k), 1, ((x0 * 7.3 + sd.v * 91) % 9) - 4.5]);
          }
        }
      }
      // down the page, fewer: one beside the second row, one beside the third
      const rowsEl = [...document.querySelectorAll<HTMLElement>('[data-state="sepulchre"] .row')];
      const beside = (el: HTMLElement | undefined, side: 'left' | 'right', v: number, sz: number) => {
        if (!el) return;
        const cells = el.querySelectorAll('img');
        const a = cells[0].getBoundingClientRect(), b = cells[cells.length - 1].getBoundingClientRect();
        const margin = side === 'right' ? vw - b.right : a.left - (rail() + 0);
        if (margin < 70) return;
        const x = side === 'right' ? b.right + margin * 0.58 : a.left - margin * 0.55;
        flamesOut.push([x, a.top + scrollY + v * a.height, sz, 1, side === 'right' ? 3 : -2.5]);
      };
      beside(rowsEl[0], 'right', 0.31, 0.6);
      beside(rowsEl[1], 'left', 0.47, 0.5);
      for (const [x, y, sz, gain] of flamesOut) {
        if (nc >= 24) break;
        cand.push(x, y - scrollY, sz * k, gain); nc++;
      }
    }

    if (state === 'door' && air && pass) {
      const { D, eye, camX } = DOOR;
      const P = passageAt(openAt, vw, vh);
      const P8 = passageAt(O8, vw, vh);
      const { f, cx, cy, zc, rect, proj } = P;
      // the eye: as the first version up to 0.08 (exposure from how much of the screen is daylight); after it the
      // exposure falls to the daylight's own on a curve, from wherever 0.08 left it in this window
      const expo8 = Math.pow(E0, 1 - Math.pow(P8.cover, 0.25));
      const late = openAt > O8;
      const expo = late ? 1 + (expo8 - 1) * EXPO(openAt) : Math.pow(E0, 1 - Math.pow(P.cover, 0.25));
      const dark = late ? (expo8 / E0) * Math.pow(expo / expo8, 0.35) : expo / E0;
      const glare = rect[2] > rect[0] ? 0.22 * expo * (late ? NEAR(openAt) : 1 - smooth(0.6, 0.95, P.cover)) : 0;
      const lift = late ? LIFT(openAt) : 0;
      const liftTo = LIFT_TO(openAt);
      const liftAll = smooth(0.88, 1, openAt);
      const liftSig = [0.15 * vh, 0.4 * vh, 1.0 * vh];
      const liftW = [0.3, 0.35, 0.35];
      const soft = late && openAt >= 0.3 ? SOFT(openAt) * (vh / 1200) : 0;
      const fieldOnly = zc >= D + P.T ? 1 : 0;
      // the daylight's brightest height (the sky's, above the middle), and how much the church's own light fades
      const dayY = DAY_Y * vh, daySpread = DAY_SPREAD * vh, dayPeak = late ? DAY_PEAK(openAt) : 0;
      const dim = late ? DIM(openAt) : 1;
      const nearProf = 0.6 * smooth(O8, 0.35, openAt);
      const geo = (pr: { U: (n: string) => WebGLUniformLocation | null }) => {
        gl.uniform2f(pr.U('uView'), vw, vh);
        gl.uniform3f(pr.U('uCam'), camX, eye, zc);
        gl.uniform1f(pr.U('uF'), f);
        gl.uniform2f(pr.U('uC'), cx, cy);
        gl.uniform4f(pr.U('uDoor'), DOOR.W, DOOR.Hd, D, P.T);
        gl.uniform2f(pr.U('uLeaf'), P.lw, P.th);
        gl.uniform1f(pr.U('uTheta'), P.theta);
        gl.uniform1f(pr.U('uGap'), P.gap);
      };
      // first draw: the air, a quarter of the resolution
      const tgt = halfFloat ? airFor(cw, ch) : null;
      if (tgt) {
        gl.useProgram(air.p);
        geo(air);
        gl.uniform2f(air.U('uRes'), tgt.w, tgt.h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, tgt.fb);
        gl.viewport(0, 0, tgt.w, tgt.h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, cw, ch);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, tgt.tex);
      }
      gl.useProgram(pass.p);
      geo(pass);
      gl.uniform2f(pass.U('uRes'), cw, ch);
      // without a half-float target the air is drawn at full resolution everywhere
      const band = tgt ? P.band : [-1, -1, vw + 1, vh + 1];
      gl.uniform4f(pass.U('uBand'), band[0], band[1], band[2], band[3]);
      gl.uniform1f(pass.U('uExpo'), expo);
      gl.uniform1f(pass.U('uFieldOnly'), fieldOnly);
      gl.uniform4f(pass.U('uGlareRect'), rect[0], rect[1], rect[2], rect[3]);
      gl.uniform1f(pass.U('uGlare'), glare);
      gl.uniform4f(pass.U('uApRect'), rect[0], rect[1], rect[2], rect[3]);
      gl.uniform4f(pass.U('uLiftRect'), P.clip[0], P.clip[1], P.clip[2], P.clip[3]);
      gl.uniform1f(pass.U('uSoft'), soft);
      gl.uniform3f(pass.U('uLiftSig'), liftSig[0], liftSig[1], liftSig[2]);
      gl.uniform3f(pass.U('uLiftW'), liftW[0], liftW[1], liftW[2]);
      gl.uniform1f(pass.U('uLift'), lift);
      gl.uniform1f(pass.U('uLiftTo'), liftTo);
      gl.uniform1f(pass.U('uLiftAll'), liftAll);
      gl.uniform1f(pass.U('uFieldY'), 0);
      gl.uniform1f(pass.U('uFieldH'), vh);
      gl.uniform1f(pass.U('uLeafWall'), smooth(O8, 0.13, openAt));
      // the polished floor's reflection of the opening, a little clearer as it lengthens toward the viewer
      gl.uniform1f(pass.U('uPolish'), 0.05 + 0.05 * smooth(O8, 0.22, openAt));
      gl.uniform1f(pass.U('uDim'), dim);
      gl.uniform3f(pass.U('uDay'), dayY, daySpread, dayPeak);
      gl.uniform1f(pass.U('uDayVar'), late ? DAY_VAR(openAt) : 0);
      // the eye's fall-off, centred on the opening at the daylight's brightest height
      const vigX = Math.min(vw, Math.max(0, 0.5 * (P.clip[0] + P.clip[2])));
      gl.uniform4f(pass.U('uVig'), vigX, 0.42 * vh, late ? VIG(openAt) : 0, 0.62 * Math.hypot(vw, vh));
      gl.uniform1f(pass.U('uNearProf'), nearProf);
      const bloom = late ? BLOOM(openAt) : 0;
      // the opening's base luminance, exposed: the Wall's ground at mid-height is about 0.27
      const bloomL = 0.27 * expo;
      const bloomSig = BLOOM_SIG.map((v) => v * vh);
      gl.uniform1f(pass.U('uBloom'), bloom);
      gl.uniform1f(pass.U('uBloomL'), bloomL);
      gl.uniform4f(pass.U('uBloomSig'), bloomSig[0], bloomSig[1], bloomSig[2], bloomSig[3]);
      gl.uniform4f(pass.U('uBloomW'), BLOOM_W[0], BLOOM_W[1], BLOOM_W[2], BLOOM_W[3]);
      gl.uniform3fv(pass.U('uBloomCol'), skyCol.map((v) => v / relLum(skyCol[0], skyCol[1], skyCol[2])));
      // the veil at a point, as the shader has it (for the candles)
      const veil = (x: number, y: number) => {
        let L = 0;
        if (lift > 0) {
          const G = (liftW[0] * spreadJ(x, y, liftSig[0]) + liftW[1] * spreadJ(x, y, liftSig[1]) + liftW[2] * spreadJ(x, y, liftSig[2])) / (1 + dayPeak);
          L = 1 - Math.exp(-lift * G);
        }
        return 1 - (1 - L) * (1 - liftAll);
      };
      const skyL = relLum(skyCol[0], skyCol[1], skyCol[2]);
      // the opening's light spread by a Gaussian of width sg, as the shader's spread(): whole height plus the band
      const spreadJ = (x: number, y: number, sg: number) => {
        const k = 0.70710678 / sg, R = P.clip;
        const bx = 0.5 * (erfJ((R[2] - x) * k) - erfJ((R[0] - x) * k)), by = 0.5 * (erfJ((R[3] - y) * k) - erfJ((R[1] - y) * k));
        const stt = Math.hypot(daySpread, sg), dy = y - dayY;
        return bx * by * (1 + dayPeak * (daySpread / stt) * Math.exp(-0.5 * dy * dy / (stt * stt)));
      };
      const bloomAt = (x: number, y: number) => bloom * bloomL * BLOOM_W.reduce((a, w, i) => a + w * spreadJ(x, y, bloomSig[i]), 0);
      info.door = {
        theta: +(P.theta * 180 / Math.PI).toFixed(1), leaf: +P.lw.toFixed(3), T: +P.T.toFixed(2), zc: +zc.toFixed(2), cy: Math.round(cy),
        cover: +P.cover.toFixed(4), expo: +expo.toFixed(3), dark: +dark.toFixed(3), glare: +glare.toFixed(3), lift: +lift.toFixed(2),
        soft: +soft.toFixed(2), rect: rect.map((v) => Math.round(v)), band: P.band.map((v) => Math.round(v)), air: tgt ? `${tgt.w}x${tgt.h} half-float` : 'full resolution',
      };
      // the candles: projected; they leave the frame as the viewer walks past them, fade a little as the eye adapts,
      // and each goes as the light round it (the near glare and the veil) grows past it
      const drowned: number[] = [];
      for (const [x, y, z, sz] of DOOR_CANDLES) {
        const dz = z - zc;
        if (dz < 0.6) continue;
        const [sx, sy] = proj(x, y, z);
        if (sx < -40 || sx > vw + 40 || sy < -40 || sy > vh + 40) continue;
        const near = smooth(0.6, 1.8, dz);
        const inLight = smooth(-30, 10, Math.min(sx - rect[0], rect[2] - sx, sy - rect[1], rect[3] - sy));
        let gain = dark * near * (1 - inLight);
        if (late) {
          const nearG = glare * skyL * (0.55 * boxBlurJ(sx, sy, rect, 3) + 0.3 * boxBlurJ(sx, sy, rect, 16) + 0.15 * boxBlurJ(sx, sy, rect, 90));
          const around = nearG + bloomAt(sx, sy) + veil(sx, sy) * liftTo * 0.27;
          gain *= 1 - smooth(0.004, 0.025, around);
          drowned.push(+around.toFixed(3));
          // the nearest candles are walked past before the light reaches them: they go out of the frame's edge
          // fading over its last twentieth, never cut by it
          const edge = Math.min(sx, vw - sx, sy, vh - sy);
          gain *= 1 - smooth(O8, 0.1, openAt) * (1 - smooth(0, 0.05 * vw, edge));
        }
        if (gain < 0.01) continue;
        const size = (sz * 5.0) / dz * (vh / 1200);
        flamesOut.push([sx, sy, size, gain, ((x * 13.7 + z * 3.1) % 9) - 4.5]);
        if (nc < 24) { cand.push(sx, sy, size, gain); nc++; }
      }
      (info.door as Record<string, unknown>).candles = flamesOut.length;
      if (late) (info.door as Record<string, unknown>).around = drowned;
    }
    if (state === 'wall') {
      gl.uniform1f(U('uFieldY'), -scrollY);
    } else if (ground) {
      gl.uniform1f(U('uFieldY'), 0);
    }
    gl.uniform1f(U('uFieldH'), vh);
    while (cand.length < 96) cand.push(0, 0, 0, 0);
    gl.uniform4fv(U('uCand'), new Float32Array(cand));
    gl.uniform1i(U('uNC'), nc);
    const t0 = performance.now();
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    info.drawMs = Math.round(performance.now() - t0);

    // flames' cores (SVG): page coordinates for the church, window coordinates for the passage
    const headH = state === 'sepulchre' ? document.querySelector<HTMLImageElement>('[data-key="candles"]')!.getBoundingClientRect().height : 1200;
    const svg = state === 'sepulchre' ? svgPage : svgFixed;
    svg.querySelectorAll('use').forEach((u) => u.remove());
    for (const [x, y, sz, gain, lean] of flamesOut) {
      // a flame of the frame is 21 px of its 1200 (sampled); the drawn spindle's visible core is about 0.85 of its box
      const hPx = 25 * sz * (state === 'sepulchre' ? headH / 1200 : 1);
      placeFlame(svg, x, y, hPx, lean, Math.min(1, gain));
    }
    info.flames = flamesOut.length;

    // label inks, computed from the painted ground under each label
    for (const el of document.querySelectorAll<HTMLElement>(`[data-state="${state}"] [data-label]`)) {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) continue;
      const x0 = Math.max(0, Math.floor((r.left - 6) * s)), x1 = Math.min(cw, Math.ceil((r.right + 6) * s));
      const y0 = Math.max(0, Math.floor((r.top - 6) * s)), y1 = Math.min(ch, Math.ceil((r.bottom + 6) * s));
      const w = x1 - x0, h = y1 - y0;
      if (w <= 0 || h <= 0) continue;
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(x0, ch - y1, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let lo = 1, hi = 0;
      for (let i = 0; i < w * h; i++) {
        const Y = relLum(lin1(px[i * 4] / 255), lin1(px[i * 4 + 1] / 255), lin1(px[i * 4 + 2] / 255));
        lo = Math.min(lo, Y); hi = Math.max(hi, Y);
      }
      const target = 5.2;
      let ink: [number, number, number] = [1, 1, 1];
      let ratio = 0;
      if (hi < 0.18) {
        // a dark ground: the candle halo's cream, as dark as it can be and still read
        let L = 0.4;
        for (; L <= 0.98; L += 0.005) {
          ink = oklch(L, 0.055, 72);
          ratio = (relLum(...ink.map(lin1) as [number, number, number]) + 0.05) / (hi + 0.05);
          if (ratio >= target) break;
        }
      } else {
        // a pale ground: the Wall's shadowed stone, as light as it can be and still read
        let L = 0.6;
        for (; L >= 0.05; L -= 0.005) {
          ink = oklch(L, 0.022, 62);
          ratio = (lo + 0.05) / (relLum(...ink.map(lin1) as [number, number, number]) + 0.05);
          if (ratio >= target) break;
        }
      }
      const c = ink.map((v) => Math.round(v * 255));
      el.style.color = `rgb(${c[0]} ${c[1]} ${c[2]})`;
      el.dataset.contrast = ratio.toFixed(2);
      info.ink = { color: c, ratio: +ratio.toFixed(2), groundLum: [+lo.toFixed(4), +hi.toFixed(4)] };
    }
  }

  // the passage's cost, for checking: n frames at a moving `open`, each waited for (draw, then one pixel read back)
  if (state === 'door') {
    info.bench = (n = 200, at?: number) => {
      const ts: number[] = [];
      for (let i = 0; i < n; i++) {
        const o = at ?? O8 + (1 - O8) * ((i * 0.6180339887) % 1);
        const t0 = performance.now();
        render(o);
        ts.push(performance.now() - t0);
      }
      render(open);
      ts.sort((a, b) => a - b);
      return { n, median: +ts[n >> 1].toFixed(2), p90: +ts[Math.floor(n * 0.9)].toFixed(2), min: +ts[0].toFixed(2), max: +ts[n - 1].toFixed(2) };
    };
  }

  return { render: () => render(open) };
}
