// The night sky over the camp (the Sand to sea room's night-sky slot, _NightSky.astro): the stars of the night of 3 to
// 4 April 2025 over the camp south-east of Zagora (30.37 N, 5.77 W, from Jack's phone GPS), looking north, each drawn as
// its trail round the pole, and at the foot the dawn and the dunes going into the sand. Registered on the room's layer
// hook (components/room/layers.ts), so the room's one animation loop and its quality governor drive it.
//
// The sky is computed, not painted. The stars: the HYG catalogue north of declination 25.5 to magnitude 10
// (_night-sky-stars.bin, 31,564 stars, 189 kB; made by _night-sky-stars.py from the copy of HYG v4.4 the sky pipeline
// fetched; source, licence and fetch date in _night-sky-stars.json), fetched after the page's first paint, precessed to
// the date (atmosphere/sky/sky.ts, IAU 1976), each star's hour angle from Greenwich sidereal time at the camp's
// longitude. The camera is aimed at the celestial pole with a rectilinear lens (_night-sky-field.ts), so the Earth's
// turning is an exact rotation of the picture about the pole: every trail is a circular arc of ARC_DEG ending where
// its star is at the clock's hour. The arc's length (20 degrees, an hour and twenty minutes of turning) is a choice
// made beside IMG_1617, whose own trails are about 5 degrees (12, 20 and 37 were tried); it is not his exposure. Colour from the star's B-V; brightness and width from its
// magnitude on a steep curve, as a long stack has them: the few hundred brightest are bold (up to three device pixels,
// with a soft glow), the faint thousands a fine mesh one device pixel wide; all dimmed and reddened by the air near
// the horizon (Kasten and Young air mass). Every trail is drawn analytically on the GPU (one instanced draw of annular
// strips; the fragment shader measures the exact distance to the arc), so it is crisp at device resolution and nothing
// is a texture or a stamp: 31,564 instances of 34 vertices cost under a millisecond here, so no part is baked.
//
// Under the trails the canvas adds what the room's ground (one colour per height, _ground.ts) cannot: the light dome
// of IMG_1617 under the pole, and the dawn's glow, which brightens to the right, toward where the sun was coming up
// (azimuth 72 to 83 degrees east of north, _night-sky-field.ts DAWN; the picture's right edge looks about 16 degrees
// east of north), and is nothing under the rail. Into the dawn the trails shorten to points and the faint ones go
// first, from the horizon up; the dunes' crests catch the first light as a rim.
//
// The clock: hours since 20:00 GMT on 3 April (Morocco kept GMT that week). It runs CLOCK_RATE hours of sky per
// second while the slot is on screen, from the first hour whose trails begin after astronomical dusk (20:05) to
// astronomical dawn (04:47), stands there a second and a half, then fades to the start of the night and up again. Leaving stops it,
// coming back carries on. Scroll never sets it. Dragging the open sky turns it (the sky follows the pointer round the
// pole; the hour is read out beside the pointer); letting go lets it run on from there. A drag never takes the wheel
// or a vertical touch pan (touch-action: pan-y).
//
// Where: one WebGL2 canvas, page-anchored inside the slot's host and stretched to the window's left edge (under the
// rail), one window tall plus a margin above and below; it is moved to the part of the slot in view on each frame and
// redrawn there. It draws nothing while the slot is off screen or the page hidden. Its resolution: device pixels (up
// to 2x) at tiers 0 and 1; one pixel per CSS pixel from tier 2.
//
// Tiers (components/room/governor.ts) thin the mesh, never empty it: 0 every star to magnitude 10 with a glow on the
// bright ones; 1 to 9.2; 2 to 8.4, no glow, CSS-pixel resolution; 3 to 7.8, 30 fps; 4 the still. Reduced motion,
// phones (under 960 px) and tier 4: a still sky at STILL_HOURS, redrawn only as the page scrolls (no drag on phones
// or under reduced motion).
//
// Debug: ?sky=<hours since 20:00 GMT> holds the clock there (e.g. ?sky=3.5 is 23:30); ?arc=<degrees>; ?tier=0..4
// holds the tier; window.__nightsky has the state and the last frame's draw time.
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { governor } from '../../../components/room/governor';
import { apply, gmstDeg, julianDate, precessionMatrix, radecToVec, starColour, SIDEREAL_RATE } from '../../../atmosphere/sky/sky';
import starsUrl from './_night-sky-stars.bin?url';
import starsMeta from './_night-sky-stars.json';
import { DESERT_RIPPLES } from './_sand-glsl';
import { CAMP_LAT, CAMP_LON, DAWN, DUSK_GMT, PEAK_U, TITLE_WINDOW, backCrest, frontCrest, nightGeom, onNightEnds, skyLab, bodyLab, type Lab, type NightGeom } from './_night-sky-field';

const q = new URLSearchParams(location.search);
const num = (k: string) => (q.get(k) !== null && q.get(k) !== '' && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : null);
const pinned = num('sky');
const DEG = Math.PI / 180;

/** 20:00 GMT, 3 April 2025: the clock's zero. */
const T0 = Date.UTC(2025, 3, 3, 20, 0, 0);
/** Each trail: this many degrees of turning (ARC_DEG / 15 hours). */
const ARC_DEG = num('arc') ?? 20;
const ARC_HOURS = ARC_DEG / 15 / SIDEREAL_RATE;
/** The night the clock runs through: the first hour whose trails begin after astronomical dusk, to astronomical dawn. */
const HOURS_MIN = DUSK_GMT - 20 + ARC_HOURS;
const HOURS_MAX = DAWN[0].gmt + 4;
/** Where the clock starts. */
const HOURS0 = Math.max(HOURS_MIN, 2.0);
/** The still sky's hour (reduced motion, phones, the last tier): 23:30. */
const STILL_HOURS = 3.5;
/** Hours of sky per second on screen: an hour every 8 seconds. */
const CLOCK_RATE = 1 / 8;
/** One turn of the sky, in clock hours: the clock wraps here unseen (Jack asked, October 5, for it to keep turning). */
const SIDEREAL_DAY_H = 24 / SIDEREAL_RATE;
/** Stars farther than this from the pole are never in the picture. */
const MAX_POLAR_DEG = 64;
/** The canvas reaches this share of a screen past the window above and below. */
const MARGIN = 0.06;
const SEGS = Math.max(8, Math.ceil(ARC_DEG / 1.25));
const RAIL_MIN_W = 960;
/** ?sky=one (November 6 2026, site-m9z): the drawn sky and IMG_1617 as one sky. The pole is put on his Polaris (the
 *  common centre of the photograph's trails, fitted from their directions: u 0.5214, v 0.0984 of the frame, the median
 *  angle error under 1.3 degrees in every quarter of it), so every computed arc round the two panels is a circle about
 *  the same point as his, at his scale there (his focal length is ONE_F of the frame's shown width: his pole stands
 *  3,270 px of a 3,200 px wide rendition over his horizon, 30.37 degrees down); and the radial law opens out from that
 *  scale (r = F tan p + K tan^6 p) so the horizon, 30.37 degrees from the pole, still falls on the page's own horizon
 *  under the open sky. Any law about one pole keeps the trails concentric, so the arcs continue his trails' curvature at
 *  the panels' edges whatever the scale. The arcs are his length (about 5 degrees, ONE_ARC_IN) near his pole and lengthen
 *  to ARC_DEG in the open sky; the sky's clock is still while either panel is in the window (nothing moves beside his
 *  photographs), and the ground round the panels takes his sky's tone (_night-sky-field.ts). */
const ONE = q.get('sky') === 'one';
const ONE_POLE: [number, number] = [0.5214, 0.0984];
const ONE_F = 1.74;
const ONE_ARC_IN = 5;
/** The dunes' ripples and the sand blown off their crests (site-6bh); ?sand=pale draws them as before. */
const FINE_DUNES = q.get('sand') !== 'pale';

const TIERS = [
  { magMax: 10.0, glow: true, devicePx: true, fps: 60 },
  { magMax: 9.2, glow: true, devicePx: true, fps: 60 },
  { magMax: 8.4, glow: false, devicePx: false, fps: 60 },
  { magMax: 7.8, glow: false, devicePx: false, fps: 30 },
  { magMax: 7.8, glow: false, devicePx: false, fps: 0 },
];

// --- shaders ------------------------------------------------------------------------------------------------------
const TRAIL_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aSeg;   // x: 0 at the head's end .. 1 at the tail's end; y: -1 inside, +1 outside
layout(location = 1) in vec4 aStar;  // tan(polar distance), hour angle at T0 (rad), magnitude, core width (device px)
layout(location = 2) in vec4 aCol;   // colour (sRGB 0..1), intensity
uniform vec2 uView;
uniform vec2 uPole;
uniform float uF;
uniform float uRot;
uniform float uArc;
uniform float uScale;      // canvas px per CSS px
uniform float uWk;         // canvas px per device px
uniform float uGlow;
uniform float uTop;        // page y of the canvas's top row (CSS px)
uniform vec4 uEnv;         // page y: the slot's top, the story's top, the open sky's top, where the trails are whole
uniform float uStory;      // the trails' strength behind the story
uniform vec3 uDawn;        // page y: the dawn's start, its end, the horizon
uniform float uSinLat;
uniform float uCosLat;
uniform float uFade;
uniform float uRail;      // canvas x where the rail ends: the trails are thinner under it, so its words read
uniform float uK;         // ?sky=one: the radial law's opening, canvas px (r = uF tan p + uK tan^6 p); 0 the lens
uniform vec3 uArcIn;      // ?sky=one: the arc near the pole (rad) and the radii it lengthens over to uArc (canvas px)
uniform vec4 uText;       // ?sky=one: the story's words (canvas px x0, y0, x1, y1): the trails faint behind them only
out float vS;
flat out float vR;
flat out float vL;
flat out float vW;
flat out float vG;
flat out float vSig;
flat out float vTail;
out float vI;
out vec3 vCol;
void main() {
  float tp = aStar.x;
  float r = max(uF * tp + uK * tp * tp * tp * tp * tp * tp, 3.0);
  float mag = aStar.z;
  float ang0 = aStar.y + uRot;
  // the dawn, by where the star's head is on the page: the trail shortens to a point
  float headY = uTop + (uPole.y - cos(ang0) * r) / uScale;
  float td = smoothstep(uDawn.x, uDawn.y, headY);
  float arc = uArcIn.x > 0.0 ? mix(uArcIn.x, uArc, smoothstep(uArcIn.y, uArcIn.z, r)) : uArc;
  float L = arc * r * (1.0 - smoothstep(0.0, 0.8, td));
  float w = max(aStar.w * uWk, 1.0) * (1.0 + 1.5 * td) + 1.2 * uWk * td;
  float gk = 1.0 - smoothstep(2.5, 5.6, mag);
  float glowAmp = uGlow * 0.3 * gk;
  float sig = (1.3 + 1.5 * gk) * uWk;
  float hw = glowAmp > 0.0 ? 0.5 * w + 2.6 * sig : 0.5 * w + 1.5;
  float s = mix(-hw, L + hw, aSeg.x);
  float ang = ang0 - s / r;
  vec2 dir = vec2(-sin(ang), -cos(ang));
  vec2 p = uPole + dir * (r + aSeg.y * hw);
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
  float y = uTop + p.y / uScale;
  // in from the blue hour, the brighter stars only and faint behind the story, whole in the open sky
  float open = smoothstep(uEnv.z, uEnv.w, y);
  float env = mix(uStory * smoothstep(uEnv.x, uEnv.y, y) * (1.0 - smoothstep(5.8, 7.6, mag)), 1.0, open);
  if (uK > 0.0) {
    // one sky: whole round the panels, faint behind the story's words only (as the whole story was)
    vec2 dt = max(max(uText.xy - p, p - uText.zw), vec2(0.0));
    float words = 1.0 - smoothstep(0.0, 90.0 * uScale, length(dt));
    env = mix(mix(smoothstep(uEnv.x, uEnv.y, y), env, words), 1.0, open);
  }
  // the dawn: the faint stars go first, from the horizon up
  float t = smoothstep(uDawn.x, uDawn.y, y);
  float lim = mix(12.2, 8.0, t);
  env *= 1.0 - smoothstep(lim - 2.2, lim, mag);
  // (thin under the whole of the rail's words, its right-hand numbers too; whole again a rail's width into the column)
  env *= mix(0.32, 1.0, smoothstep(0.92 * uRail, 1.9 * uRail + 1.0, p.x));
  // the air: dimmer and redder toward the horizon
  vec2 g = vec2(p.x - uPole.x, uPole.y - p.y) / uF;
  float sinAlt = (uSinLat + g.y * uCosLat) / sqrt(1.0 + dot(g, g));
  // (one sky: from the star's own polar distance and its angle round the pole)
  if (uK > 0.0) sinAlt = (uSinLat + tp * cos(ang) * uCosLat) / sqrt(1.0 + tp * tp);
  float altDeg = degrees(asin(clamp(sinAlt, -1.0, 1.0)));
  float X = altDeg > 0.0 ? 1.0 / (sin(radians(altDeg)) + 0.50572 * pow(altDeg + 6.07995, -1.6364)) : 40.0;
  float ext = pow(10.0, -0.4 * 0.2 * (X - 1.0));
  vS = s;
  vR = r;
  vL = L;
  vW = w;
  vG = glowAmp;
  vSig = sig;
  vTail = 1.0 - smoothstep(0.0, 0.6, td);
  // (a point holds less light than a trail: the dawn's points are lifted so they still read)
  vI = max(aCol.a, td) * env * mix(ext, sqrt(ext), td) * uFade;
  // (one sky: round his photograph the faint stars are lifted as his stack of 357 frames lifts them, so the arcs at
  // the panels' edges are as many as his; the gain is gone by the open sky)
  if (uArcIn.x > 0.0) vI = min(1.0, vI * mix(2.4, 1.0, smoothstep(uArcIn.y, uArcIn.z, r)));
  vCol = aCol.rgb * pow(vec3(1.0, 0.94, 0.82), vec3(min(X - 1.0, 6.0) * 0.35));
}`;

const TRAIL_FS = `#version 300 es
precision highp float;
in float vS;
flat in float vR;
flat in float vL;
flat in float vW;
flat in float vG;
flat in float vSig;
flat in float vTail;
in float vI;
in vec3 vCol;
uniform vec2 uView;
uniform vec2 uPole;
uniform float uScale;
uniform float uTop;
uniform vec3 uDawn;
out vec4 outColor;
void main() {
  vec2 px = vec2(gl_FragCoord.x, uView.y - gl_FragCoord.y);
  float d = length(px - uPole) - vR;
  float along = max(max(-vS, vS - vL), 0.0);
  float dist = length(vec2(along, d));
  float core = clamp(0.5 * vW + 0.5 - dist, 0.0, 1.0);
  float glow = vG * exp(-dist * dist / (2.0 * vSig * vSig));
  // the trail thins out toward its tail (a point has no tail)
  float tail = 1.0 - vTail * 0.85 * smoothstep(0.55 * vL, vL, vS);
  // under the horizon, nothing (the dunes stand over it)
  float y = uTop + px.y / uScale;
  float cut = clamp((uDawn.z - y) * uScale, 0.0, 1.0);
  float I = clamp((core + glow) * tail * vI * cut, 0.0, 1.0);
  if (I < 0.002) discard;
  outColor = vec4(vCol * I, I);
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

const OKLAB_GLSL = `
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
}`;

// The light the ground cannot hold (it has one colour per height): IMG_1617's light dome under the pole, and the
// dawn's glow, brightening toward the sun's bearing (to the right) and nothing left of uAz.x (the rail's edge).
const LIGHT_FS = `#version 300 es
precision highp float;
uniform vec2 uView;
uniform vec2 uPole;
uniform float uF;
uniform float uScale;
uniform float uTop;
uniform float uH;
uniform float uVh;
uniform float uVw;
uniform vec2 uAz;        // degrees east of north: where the glow begins (the rail's edge), where it is whole
uniform vec4 uUp;        // screens above the horizon: astronomical, nautical, civil dawn, sunrise
uniform float uSinLat;
uniform float uCosLat;
uniform float uK;        // ?sky=one: the radial law's opening (the trails' own)
out vec4 outColor;
${OKLAB_GLSL}
void main() {
  vec2 px = vec2(gl_FragCoord.x, uView.y - gl_FragCoord.y);
  float y = uTop + px.y / uScale;
  float up = (uH - y) / uVh;
  if (up < -0.01) discard;
  vec2 g = vec2(px.x - uPole.x, uPole.y - px.y) / uF;
  if (uK > 0.0) {
    // tan p from the radius, by Newton's steps on uF t + uK t^6 = rho
    float rho = length(g) * uF;
    float t = rho / uF;
    for (int i = 0; i < 6; i++) {
      float t5 = t * t * t * t * t;
      t -= (uF * t + uK * t5 * t - rho) / (uF + 6.0 * uK * t5);
    }
    g *= t / max(length(g), 1e-6);
  }
  float az = degrees(atan(g.x, uCosLat - g.y * uSinLat));
  // the dome: IMG_1617's glow (oklch 0.29 0.063 251), centred under the pole
  float dx = (px.x - uPole.x) / uScale / uVw;
  float dome = exp(-dx * dx / 0.085) * (1.0 - smoothstep(1.0, 1.85, up)) * smoothstep(0.42, 0.9, up);
  vec3 lab = vec3(0.31, -0.021, -0.062);
  float a = 0.5 * dome;
  // the dawn: rose from nautical dawn, amber at civil dawn, pale gold on the horizon
  float wAz = smoothstep(uAz.x, uAz.y, az);
  float t = 1.0 - smoothstep(uUp.w, uUp.y + 0.12, up);
  vec3 rose = vec3(0.6, 0.1, 0.02);
  vec3 amber = vec3(0.77, 0.06, 0.1);
  vec3 gold = vec3(0.9, 0.012, 0.09);
  float k1 = 1.0 - smoothstep(uUp.w + 0.02, uUp.z + 0.04, up);
  float k0 = 1.0 - smoothstep(uUp.z - 0.08, uUp.y - 0.05, up);
  vec3 dawn = mix(mix(rose, amber, k0), gold, k1 * k1);
  float da = wAz * pow(t, 1.35) * 0.94;
  // dawn over dome
  vec3 rgbDome = oklabToSrgb(lab);
  vec3 rgbDawn = oklabToSrgb(dawn);
  float n = (hash(gl_FragCoord.xy) + hash(gl_FragCoord.yx + 17.0) - 1.0) / 255.0;
  a = clamp(a + n * step(0.004, a), 0.0, 1.0);
  da = clamp(da + n * step(0.004, da), 0.0, 1.0);
  vec3 pre = rgbDome * a * (1.0 - da) + rgbDawn * da;
  float alpha = a * (1.0 - da) + da;
  if (alpha < 0.002) discard;
  outColor = vec4(pre, alpha);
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
uniform float uFine;       // 1 the dunes' ripples and blown sand (site-6bh), 0 as before (?sand=pale)
uniform sampler2D uNoise;  // the sand canvas's noise (_sand.ts, the greening's), once it has been made
uniform float uJoin;       // 1: the near dune's ripples are the ground's own field (DESERT_RIPPLES), 0: the dune's own
out vec4 outColor;
float sat(float x) { return clamp(x, 0.0, 1.0); }
float ss(float a, float b, float x) { float t = sat((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
vec4 nz(vec2 p, float f) { return texture(uNoise, p * (5.0 / 512.0) / f); }
const vec2 LXY = vec2(0.7809, -0.6247);
${DESERT_RIPPLES}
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
${OKLAB_GLSL}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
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
  // the sand blown off the crests (as over DSC_5104's and DSC_5106's): a soft warm haze just over each crest line,
  // in plumes along it, thickest toward the near dune's peak, where the wind takes the most
  float above = min(fy, by) - y;
  float plume = 0.0;
  if (uFine > 0.5 && above > -1.0) {
    float xs = px.x / uScale;
    float pl = vnoise(vec2(xs / 46.0 - above / 30.0, above / 22.0)) * 0.6 + vnoise(vec2(xs / 13.0 - above / 9.0, 7.0)) * 0.4;
    float near = mix(0.35, 1.0, smoothstep(0.2, uPeakU, u) * (1.0 - smoothstep(uPeakU, uPeakU + 0.12, u)));
    plume = exp(-max(0.0, above) / 14.0) * smoothstep(0.32, 0.8, pl) * near * 0.42;
  }
  if (cover <= 0.0 && plume <= 0.003) discard;
  vec3 sky = field(y, 0.25);
  vec3 body = field(y, 0.75);
  // the first light, stronger toward the sun's side (the right)
  float sun = 0.3 + 0.7 * smoothstep(0.15, 0.95, u);
  vec3 rimLab = vec3(0.93, 0.012, 0.075);
  // the far dune in the haze between the sky and the sand, its crest catching the first light as a thin rim
  vec3 back = mix(sky, body, 0.7);
  back = mix(back, rimLab, 0.6 * sun * exp(-max(0.0, y - by) / 2.4));
  back.x += 0.03 * exp(-max(0.0, y - by) / 5.0);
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
  // the ground's own ripples on the face (uJoin): xy the lee's and the stoss's share, z the broad swell's shade, w its light
  vec4 joinA = vec4(0.0);
  vec3 joinSh = vec3(0.0);
  float jFoot = 0.0;
  if (uFine > 0.5 && uJoin > 0.5) {
    // (November 6, Jack: "these lines aren't continuous. Like there's a kind of a gap, and the sand texture changes".
    // The face carries the sand canvas's desert field itself (_sand-glsl.ts DESERT_RIPPLES), at the page's own place
    // under the horizon, where the dune fades out over the ground, and drawn closer together up the face toward the
    // crest, farther from the eye: one train of lines from the crest to the open sand, no band between.)
    float xs = px.x / uScale;
    float face = 1.0 - slip;
    float dH = max(0.0, uH - y);
    vec2 q = vec2(xs, y - 6.0 * dH * dH / uVh);
    float H1 = duneA(q + LXY * 14.0), H0 = duneA(q - LXY * 14.0);
    float swl = (H1 - H0) * 11.0;
    float shadeS = ss(0.0, 0.3, -swl), litS = ss(0.0, 0.3, swl);
    vec3 ra = rippleA(q, 0.5 * (H0 + H1));
    // at the foot the sand canvas's own strengths (deep sand), so the two canvases draw one ground; up the face the
    // dune's quieter ones, the crest's light and the slip face's shade as before
    jFoot = 1.0 - ss(0.0, 0.09 * uVh, dH);
    float rk = ra.z * face * mix(1.0, 0.55, shadeS * jFoot);
    float mott = nz(q, 34.0).z - 0.5;
    joinA.x = mix(0.3, 0.72, jFoot) * rk * ra.x;
    joinA.y = mix(0.22, 0.6, jFoot) * rk * (1.0 - 0.6 * shadeS * jFoot) * ra.y;
    joinA.z = (0.62 * shadeS + 0.05 * max(0.0, -mott)) * face * jFoot;
    joinA.w = 0.22 * litS * face * jFoot;
    joinSh = mix(SHADE_A, SWELL_A, shadeS * (1.0 - ra.x));
    near.x += 0.035 * sun * exp(-below / (0.07 * uVh)) * face;
    near.x -= 0.05 * smoothstep(0.1, 0.9, depth) * (1.0 - sun) * face * (1.0 - jFoot);
    near.x -= 0.1 * slip;
    near.yz *= 1.0 - 0.1 * slip;
  } else if (uFine > 0.5) {
    // the windward face as DSC_5104 has it: lit toward the crest and the sun, falling into shade as it turns away
    // below; ripples across it (site-6bh), fine near the crest (farther from the eye) and wider apart toward the foot,
    // as on the photograph's dune: each a thin dark lee line with the lit face over it, drawn from the phase's own
    // footprint so no line aliases
    float xs = px.x / uScale;
    float face = 1.0 - slip;
    near.x += 0.035 * sun * exp(-below / (0.07 * uVh)) * face;
    near.x -= 0.05 * smoothstep(0.1, 0.9, depth) * (1.0 - sun) * face;
    float p0 = 1.7, p1 = 0.02;
    float warp = 26.0 * (vnoise(vec2(xs / 210.0, below / 90.0)) - 0.5) + 6.0 * (vnoise(vec2(xs / 41.0, below / 23.0 + 9.0)) - 0.5);
    float b2 = max(0.0, below + warp);
    // (and across the face on a slant, as the wind laid them, steeper nearer the eye: not along the crest)
    float th = log(1.0 + p1 * b2 / p0) / (p1 * p0) + 0.075 * (xs - uPeakU * uVw);
    float w = fwidth(th);
    float e = max(0.5 * w, 0.02);
    float f = fract(th);
    float lee = smoothstep(0.7 - e, 0.7 + e, f) * (1.0 - smoothstep(0.8, 1.0, f));
    float lit = smoothstep(0.18, 0.64, f) * (1.0 - smoothstep(0.7 - e, 0.7 + e, f));
    float seg = smoothstep(0.3, 0.75, vnoise(vec2(xs / 55.0, th * 1.3)));
    float carry = (1.0 - smoothstep(0.22, 0.4, w)) * smoothstep(0.0, 0.08, depth) * face * (1.0 - smoothstep(0.92, 1.0, depth));
    near.x += (0.03 * lit - 0.075 * lee * mix(0.3, 1.0, seg)) * carry * mix(0.55, 1.0, sun);
    // the slip face past the crest, in the crest's shadow: darker, smooth (sand avalanches there; no ripples)
    near.x -= 0.1 * slip;
    near.yz *= 1.0 - 0.1 * slip;
  } else {
    float ph = log(1.0 + below / 6.0) * 9.0 + u * 3.0;
    float rip = pow(0.5 + 0.5 * cos(ph), 8.0) * smoothstep(0.0, 0.05, depth) * (1.0 - smoothstep(0.55, 1.0, depth)) * (1.0 - slip);
    near.x += 0.011 * rip;
    near.x -= 0.075 * slip;
    near.yz *= 1.0 - 0.15 * slip;
  }
  // the rim: the crest line itself, lit
  near = mix(near, rimLab, 0.85 * sun * exp(-below / 2.6));
  vec3 lab = mix(back, near, cf);
  float fade = 1.0 - smoothstep(uH + 16.0, uH + 48.0, y);
  // the plume over the crest: lit dust, the rim's colour toward the sun
  lab = mix(lab, mix(vec3(0.74, 0.03, 0.07), rimLab, sun), plume * (1.0 - cover));
  float a = max(cover, plume) * fade;
  vec3 rgb = oklabToSrgb(lab);
  if (uJoin > 0.5 && uFine > 0.5) {
    // the ground's ripples and swells laid over the near dune as the sand canvas lays them over the ground (shade, then
    // light), so at the foot the two are one picture
    float k = cf * (1.0 - plume);
    rgb = mix(rgb, joinSh, sat(joinA.x + joinA.z) * k);
    rgb = mix(rgb, LIT_A, sat(joinA.y + joinA.w) * k);
  }
  rgb += (hash(gl_FragCoord.xy) + hash(gl_FragCoord.yx + 17.0) - 1.0) / 255.0;
  outColor = vec4(clamp(rgb, 0.0, 1.0) * a, a);
}`;

// --- the stars ----------------------------------------------------------------------------------------------------
interface Prepared {
  /** per instance: tanP, H0, magnitude, width (device px) | r, g, b, intensity */
  star: Float32Array;
  col: Float32Array;
  /** instances with magnitude at or under each tier's limit (they are sorted brightest first) */
  countFor: (magMax: number) => number;
  mags: Float32Array;
}
const sm = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

/** _night-sky-stars.bin: 6 bytes a star, brightest first (its layout is in _night-sky-stars.py). */
function prepare(buf: ArrayBuffer): Prepared {
  const meta = starsMeta as { count: number; dec_min: number; mag0: number; bytes_per_star: number };
  if (buf.byteLength !== meta.count * meta.bytes_per_star) throw new Error('night sky: the star catalogue is not the one its record names');
  const dv = new DataView(buf);
  const jd = julianDate(T0);
  const P = precessionMatrix(jd);
  const lst = gmstDeg(jd) + CAMP_LON;
  const star = new Float32Array(meta.count * 4);
  const col = new Float32Array(meta.count * 4);
  const mags = new Float32Array(meta.count);
  let n = 0;
  for (let i = 0; i < meta.count; i++) {
    const o = i * 6;
    const ra0 = (dv.getUint16(o, true) / 65536) * 360;
    const dec0 = meta.dec_min + ((90 - meta.dec_min) * dv.getUint16(o + 2, true)) / 65535;
    const mag = meta.mag0 + dv.getUint8(o + 4) * 0.05;
    const bvRaw = dv.getUint8(o + 5);
    const v = apply(P, radecToVec(ra0, dec0));
    const p = Math.PI / 2 - Math.asin(Math.max(-1, Math.min(1, v[2])));
    if (p > MAX_POLAR_DEG * DEG) continue;
    const H0 = lst * DEG - Math.atan2(v[1], v[0]);
    // as a long stack has them: everything to about magnitude 6 burns in whole, then a gentle power of the flux, so
    // the faint thousands stay as a mesh; width from three device pixels (magnitude 3 and brighter) to one (7.6 on)
    const I = Math.min(1, Math.pow(10, -0.4 * 0.34 * (mag - 6.2)));
    const w = 1 + 2 * sm((7.6 - mag) / 4.6);
    // colour from B-V, kept clear on the bright stars (blue-white, white, yellow, a few orange); the faint mesh is taken
    // most of the way to the steel blue IMG_1617's faint trails have
    const c = starColour(bvRaw === 255 ? null : bvRaw * 0.01 - 0.5).map((x) => x / 255);
    const mean = (c[0] + c[1] + c[2]) / 3;
    const vivid = c.map((x) => Math.min(1, Math.max(0, mean + (x - mean) * 1.7)));
    const steel = [0.74, 0.84, 1];
    const k = 0.12 + 0.6 * sm((mag - 5.5) / 3.5);
    const rgb = vivid.map((x, j) => x * (1 - k) + steel[j] * k);
    const mx = Math.max(...rgb);
    star.set([Math.tan(p), H0, mag, w], n * 4);
    col.set([rgb[0] / mx, rgb[1] / mx, rgb[2] / mx, I], n * 4);
    mags[n] = mag;
    n++;
  }
  const countFor = (m: number) => {
    // (sorted brightest first)
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (mags[mid] <= m) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return { star: star.subarray(0, n * 4), col: col.subarray(0, n * 4), countFor, mags: mags.subarray(0, n) };
}

// --- the renderer -------------------------------------------------------------------------------------------------
class SkyGL {
  gl: WebGL2RenderingContext;
  trail: WebGLProgram;
  dune: WebGLProgram;
  light: WebGLProgram;
  segVao: WebGLVertexArrayObject;
  quadVao: WebGLVertexArrayObject;
  starBuf: WebGLBuffer;
  colBuf: WebGLBuffer;
  fieldTex: WebGLTexture;
  /** the sand canvas's noise (_sand.ts publishes it once made): the near dune draws the ground's ripples on it */
  noiseTex: WebGLTexture | null = null;
  count = 0;
  fieldN = 1;
  fieldMap: [number, number] = [0, 1];
  uT = new Map<string, WebGLUniformLocation | null>();
  uD = new Map<string, WebGLUniformLocation | null>();
  uL = new Map<string, WebGLUniformLocation | null>();

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.trail = this.program(TRAIL_VS, TRAIL_FS);
    this.dune = this.program(QUAD_VS, DUNE_FS);
    this.light = this.program(QUAD_VS, LIGHT_FS);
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
    for (const n of ['uView', 'uPole', 'uF', 'uRot', 'uArc', 'uScale', 'uWk', 'uGlow', 'uTop', 'uEnv', 'uStory', 'uDawn', 'uSinLat', 'uCosLat', 'uFade', 'uRail', 'uK', 'uArcIn', 'uText'])
      this.uT.set(n, gl.getUniformLocation(this.trail, n));
    for (const n of ['uRect', 'uView', 'uPole', 'uF', 'uScale', 'uTop', 'uH', 'uVh', 'uVw', 'uAz', 'uUp', 'uSinLat', 'uCosLat', 'uK'])
      this.uL.set(n, gl.getUniformLocation(this.light, n));
    for (const n of ['uRect', 'uView', 'uScale', 'uTop', 'uH', 'uVh', 'uVw', 'uField', 'uFieldMap', 'uFieldN', 'uFront', 'uBack', 'uPeakU', 'uFine', 'uNoise', 'uJoin'])
      this.uD.set(n, gl.getUniformLocation(this.dune, n));
  }

  /** the noise texture, made from the sand canvas's bytes the first time they are there; null until then */
  noise(): WebGLTexture | null {
    if (this.noiseTex) return this.noiseTex;
    const bytes = (window as unknown as { __stsNoise?: Uint8Array }).__stsNoise;
    if (!bytes || bytes.length !== 512 * 512 * 4) return null;
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    this.noiseTex = t;
    return t;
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
// fetched once the page has painted (the slot begins at the foot of the first screen; the trails come up when it lands)
const loadStars = () =>
  (starsPromise ??= new Promise<void>((res) => requestAnimationFrame(() => setTimeout(res, 0)))
    .then(() => fetch(starsUrl))
    .then((r) => {
      if (!r.ok) throw new Error(`night sky: ${r.status} for the star catalogue`);
      return r.arrayBuffer();
    })
    .then(prepare));
loadStars().catch(() => {});

/** "11:40 pm GMT · 3 April 2025" for the clock's hour. */
function hourLabel(hours: number): string {
  const d = new Date(T0 + Math.round(hours * 60) * 60000);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'} GMT · ${d.getUTCDate()} April 2025`;
}

registerRoomLayer('sand-to-sea', {
  animate: true,
  mount(hosts: LayerHosts, st0: LayerState) {
    const room = hosts.room;
    const host = room.querySelector<HTMLElement>('[data-sts-slot="night-sky"]');
    const pass = host?.parentElement ?? null;
    const story = room.querySelector<HTMLElement>('#story-star-trail');
    const open = room.querySelector<HTMLElement>('[data-sts-night-open]');
    const title = room.querySelector<HTMLElement>('[data-sts-sky-title]');
    const dragZone = room.querySelector<HTMLElement>('[data-sts-sky-drag]');
    const hourEl = room.querySelector<HTMLElement>('[data-sts-sky-hour]');
    const hint = room.querySelector<HTMLElement>('[data-sts-sky-hint]');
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
    // ?sky=one: his Polaris on the page, his scale, the law's opening and the story's words (page px), measured below
    let one: { x: number; y: number; F: number; K: number; text: [number, number, number, number]; panels: [number, number]; arcR: [number, number] } | null = null;
    const poleXOf = () => (one ? one.x : colLeft + (vw - colLeft) * 0.6);
    /** tan p at a radius from the pole (CSS px), by the law in use */
    const tanAt = (rho: number) => {
      if (!G) return 0;
      if (!one) return rho / G.F;
      let t = rho / one.F;
      for (let i = 0; i < 8; i++) t -= (one.F * t + one.K * t ** 6 - rho) / (one.F + 6 * one.K * t ** 5);
      return t;
    };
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
      one = null;
      const img = ONE && desk ? story.querySelector<HTMLElement>('.sts-star__media .photo__frame') : null;
      if (img && G) {
        const b = img.getBoundingClientRect();
        const x = b.left + ONE_POLE[0] * b.width, y = b.top + Y + ONE_POLE[1] * b.height;
        const F = ONE_F * b.width;
        const tl = Math.tan(CAMP_LAT * DEG);
        const D = G.horizon - y;
        const K = Math.max(0, (D - F * tl) / tl ** 6);
        const tx = story.querySelector('.sts-star__text')?.getBoundingClientRect();
        const media = story.querySelector('.sts-star__media')?.getBoundingClientRect();
        G = { ...G, poleY: y, F };
        one = {
          x, y, F, K,
          text: tx ? [tx.left, tx.top + Y, tx.right, tx.bottom + Y] : [0, 0, 0, 0],
          panels: media ? [media.top + Y, media.bottom + Y] : [b.top + Y, b.bottom + Y],
          // the arcs are his length out to the panels' foot and ARC_DEG from half a screen into the open sky
          arcR: [Math.max(b.height * (1 - ONE_POLE[1]), 1), Math.max(or.top + Y + 0.5 * vh - y, b.height + 1)],
        };
      }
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
        // arriving while the sky is on screen: the trails come up over half a second, once
        if (onScreen) fadeFrom = performance.now();
        dirty = true;
      })
      .catch((e) => console.error('night sky: no star catalogue', e));

    // the clock
    let hours = pinned ?? HOURS0;
    let stillHours = STILL_HOURS;
    let lastNow = 0;
    let onScreen = false;
    let dirty = true;
    // the sand canvas's noise has come: the near dune is drawn again with the ground's ripples on it
    window.addEventListener('sts-noise', () => { dirty = true; });
    let lastDraw = 0;
    let lastTy = NaN;
    let lastHours = NaN;
    let lastTier = -1;
    let lastFade = NaN;
    let wholeAt = -1;
    let lastTitle = '';
    let still = false;
    let reduced = st0.reducedMotion;
    const stats = { drawMs: 0, frames: 0, hours: 0, tier: 0, scale: 0, stars: 0, canvas: [0, 0] as [number, number], dragging: false, label: '' };
    (window as unknown as { __nightsky: unknown }).__nightsky = { stats, geom: () => G, range: [HOURS_MIN, HOURS_MAX], arc: ARC_DEG };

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
      const bottom = top + vh * (1 + 2 * MARGIN);
      const view: [number, number] = [canvas.width, canvas.height];
      const poleX = poleXOf();
      const sinLat = Math.sin(CAMP_LAT * DEG);
      const cosLat = Math.cos(CAMP_LAT * DEG);
      // the dome and the dawn's glow, where their band is in the canvas
      const l0 = G.horizon - 1.9 * G.vh;
      const l1 = G.horizon + 2;
      if (l1 > top && l0 < bottom) {
        const u = (k: string) => sky!.uL.get(k) ?? null;
        glc.useProgram(sky.light);
        glc.uniform4f(u('uRect'), 0, Math.max(0, (l0 - top) * scale), view[0], Math.min(view[1], (l1 - top) * scale));
        glc.uniform2f(u('uView'), view[0], view[1]);
        glc.uniform2f(u('uPole'), poleX * scale, (G.poleY - top) * scale);
        glc.uniform1f(u('uF'), G.F * scale);
        glc.uniform1f(u('uScale'), scale);
        glc.uniform1f(u('uTop'), top);
        glc.uniform1f(u('uH'), G.horizon);
        glc.uniform1f(u('uVh'), G.vh);
        glc.uniform1f(u('uVw'), vw);
        // the bearing at the rail's edge on the horizon: the glow begins there (nothing under the rail)
        let az0 = Math.atan2((colLeft + 8 - poleX) / G.F, 1 / cosLat) / DEG;
        if (one) {
          const dx = colLeft + 8 - poleX, dy = G.horizon - G.poleY, rho = Math.hypot(dx, dy), t = tanAt(rho);
          az0 = Math.atan2((t * dx) / rho, cosLat + ((t * dy) / rho) * sinLat) / DEG;
        }
        glc.uniform1f(u('uK'), one ? one.K * scale : 0);
        glc.uniform2f(u('uAz'), az0, az0 + 36);
        glc.uniform4f(u('uUp'), DAWN[0].up, DAWN[1].up, DAWN[2].up, DAWN[3].up);
        glc.uniform1f(u('uSinLat'), sinLat);
        glc.uniform1f(u('uCosLat'), cosLat);
        glc.bindVertexArray(sky.quadVao);
        glc.drawArrays(glc.TRIANGLE_STRIP, 0, 4);
      }
      // the trails
      if (prepared && top < G.horizon) {
        // (a phone's narrow sky holds the same stars in a quarter of the pixels: the mesh is thinned to magnitude 8)
        const n = prepared.countFor(desk ? T.magMax : Math.min(T.magMax, 8));
        stats.stars = n;
        const u = (k: string) => sky!.uT.get(k) ?? null;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        glc.useProgram(sky.trail);
        glc.uniform2f(u('uView'), view[0], view[1]);
        glc.uniform2f(u('uPole'), poleX * scale, (G.poleY - top) * scale);
        glc.uniform1f(u('uF'), G.F * scale);
        glc.uniform1f(u('uRot'), hours * SIDEREAL_RATE * 15 * DEG);
        glc.uniform1f(u('uArc'), ARC_DEG * DEG);
        glc.uniform1f(u('uScale'), scale);
        glc.uniform1f(u('uWk'), scale / dpr);
        glc.uniform1f(u('uGlow'), T.glow ? 1 : 0);
        glc.uniform1f(u('uTop'), top);
        glc.uniform4f(u('uEnv'), G.gapTop + 0.02 * G.vh, G.storyTop + 0.1 * G.vh, G.open - 0.05 * G.vh, G.open + 0.15 * G.vh);
        glc.uniform1f(u('uStory'), 0.36);
        glc.uniform3f(u('uDawn'), G.horizon - DAWN[0].up * G.vh, G.horizon - 0.03 * G.vh, G.horizon);
        glc.uniform1f(u('uSinLat'), sinLat);
        glc.uniform1f(u('uCosLat'), cosLat);
        glc.uniform1f(u('uFade'), fade);
        glc.uniform1f(u('uRail'), (desk ? colLeft : 0) * scale);
        glc.uniform1f(u('uK'), one ? one.K * scale : 0);
        glc.uniform3f(u('uArcIn'), one ? ONE_ARC_IN * DEG : 0, one ? one.arcR[0] * scale : 0, one ? one.arcR[1] * scale : 1);
        if (one) glc.uniform4f(u('uText'), one.text[0] * scale, (one.text[1] - top) * scale, one.text[2] * scale, (one.text[3] - top) * scale);
        glc.bindVertexArray(sky.segVao);
        glc.drawArraysInstanced(glc.TRIANGLE_STRIP, 0, (SEGS + 1) * 2, n);
      }
      // the dunes, where their band is in the canvas
      const b0 = G.horizon - 0.26 * G.vh;
      const b1 = G.horizon + 50;
      if (ends && b1 > top && b0 < bottom) {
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
        glc.uniform1f(u('uFine'), FINE_DUNES ? 1 : 0);
        const nzT = FINE_DUNES ? sky.noise() : null;
        glc.activeTexture(glc.TEXTURE1);
        glc.bindTexture(glc.TEXTURE_2D, nzT ?? sky.fieldTex);
        glc.uniform1i(u('uNoise'), 1);
        glc.uniform1f(u('uJoin'), nzT ? 1 : 0);
        glc.activeTexture(glc.TEXTURE0);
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

    let hintOn = false;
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
      // the quiet line that stays once the title has gone, while the sky can be turned
      const on = shown <= 0 && f > TITLE_WINDOW.out1 && st.scrollY < G.horizon - 1.02 * G.vh && desk && !st.reducedMotion;
      if (hint && on !== hintOn) {
        hintOn = on;
        hint.classList.toggle('is-on', on);
      }
      return held || (wholeAt >= 0 && grace > 0 && grace < 1);
    };

    // --- the drag: the sky follows the pointer round the pole ---------------------------------------------------------
    let drag: { id: number; ang: number } | null = null;
    let hourHide = 0;
    // where the room's loop is not running (the still, a held clock), a drag draws its own frames
    let kicked = false;
    const kick = () => {
      if (kicked) return;
      kicked = true;
      requestAnimationFrame(() => {
        kicked = false;
        frame({ ...lastSt, scrollY: window.scrollY, now: performance.now() });
      });
    };
    const pointerAng = (e: PointerEvent): number | null => {
      if (!G) return null;
      const vx = e.clientX - poleXOf();
      const vy = e.clientY - (G.poleY - window.scrollY);
      // too near the pole the angle is all noise
      return Math.hypot(vx, vy) < 24 ? null : Math.atan2(-vx, -vy);
    };
    const showHour = (e: PointerEvent) => {
      if (!hourEl || !G) return;
      const label = hourLabel(still ? stillHours : hours);
      if (label !== stats.label) {
        stats.label = label;
        hourEl.textContent = label;
      }
      // beside the pointer, kept in the window and on the dark of the sky (never lower than nautical dawn's height)
      const x = Math.min(vw - 250, Math.max(colLeft + 12, e.clientX + 18));
      const y = Math.min(G.horizon - DAWN[1].up * G.vh - window.scrollY - 24, Math.min(vh - 40, Math.max(12, e.clientY + 22)));
      hourEl.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
      hourEl.classList.add('is-on');
      clearTimeout(hourHide);
    };
    const endDrag = () => {
      if (!drag) return;
      drag = null;
      stats.dragging = false;
      dragZone?.classList.remove('is-dragging');
      lastNow = 0;
      hourHide = window.setTimeout(() => hourEl?.classList.remove('is-on'), 1400);
    };
    if (dragZone) {
      dragZone.addEventListener('pointerdown', (e) => {
        if (!desk || reduced || !sky || !prepared || (e.pointerType === 'mouse' && e.button !== 0)) return;
        const a = pointerAng(e);
        drag = { id: e.pointerId, ang: a ?? NaN };
        stats.dragging = true;
        dragZone.classList.add('is-dragging');
        try {
          dragZone.setPointerCapture(e.pointerId);
        } catch {
          /* a synthetic pointer */
        }
        // a mouse press would start a text selection; a touch is left to the browser (pan-y scrolls the page)
        if (e.pointerType === 'mouse') {
          e.preventDefault();
          showHour(e);
        }
        dirty = true;
      });
      dragZone.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const a = pointerAng(e);
        if (a !== null && Number.isFinite(drag.ang)) {
          let d = a - drag.ang;
          if (d > Math.PI) d -= 2 * Math.PI;
          if (d < -Math.PI) d += 2 * Math.PI;
          const h = Math.min(HOURS_MAX, Math.max(HOURS_MIN, (still ? stillHours : hours) + d / (SIDEREAL_RATE * 15 * DEG)));
          if (still) stillHours = h;
          else hours = h;
        }
        if (a !== null) drag.ang = a;
        showHour(e);
        dirty = true;
        kick();
      });
      dragZone.addEventListener('pointerup', endDrag);
      dragZone.addEventListener('pointercancel', endDrag);
      dragZone.addEventListener('lostpointercapture', endDrag);
    }

    let titleBusy = false;
    let lastSt = st0;
    const frame = (st: LayerState) => {
      if (!G) return;
      reduced = st.reducedMotion;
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
      // the clock runs only while the sky is on screen, at its own pace; held by ?sky, by a drag and in the still
      const now = st.now;
      if (still) hours = stillHours;
      else if (pinned === null && !drag) {
        if (!wasOn && hours === stillHours) hours = HOURS0;
        // (one sky: still while his photographs are in the window)
        const beside = one ? Y < one.panels[1] && Y + st.vh > one.panels[0] : false;
        const dt = lastNow && wasOn && !beside ? Math.min(100, now - lastNow) / 1000 : 0;
        // the sky simply turns: no stop at dawn, no going back (one sidereal day on, the same stars are in the same place)
        hours += dt * CLOCK_RATE;
        if (hours >= HOURS_MIN + SIDEREAL_DAY_H) hours -= SIDEREAL_DAY_H;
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
        const k = Math.min(1, (now - fadeFrom) / 500);
        fade *= k;
        if (k >= 1) fadeFrom = -1;
      }
      if (!dirty && ty === lastTy && hours === lastHours && tier === lastTier && fade === lastFade) return;
      canvas.style.transform = `translate3d(0, ${ty}px, 0)`;
      draw(ty, scale, fade);
      dirty = false;
      lastTy = ty;
      lastHours = hours;
      lastTier = tier;
      lastFade = fade;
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
      if (titleBusy || drag || dirty) return true;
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
