// The living sea's shader (see _sand-to-sea-sea.ts). One pass. The sea itself is every pixel from (where, when), so the
// picture is whole on every arrival and the same from above and from below; what the visitor does to it (the pointer's
// wake, a stone) is a simulated height field (components/room/water-sim.ts) whose slope is added to the sea's own
// before anything is lit, so a ring bends the glitter, the sky and the swell's faces it passes through.
//
// The surface is two things. The swell: six long waves a few degrees apart in direction, every one travelling
// downwind at the speed deep water gives its length (w^2 = g k), their groups coming from the waves crossing.
// Everything shorter (the wind ripple, the small facets): one random field with a continuous spectrum, baked once by
// the module (bakeWaves() in _sand-to-sea-sea.ts: thousands of waves of every length and heading about the wind,
// their energy falling steeply with frequency), read three times at different sizes and carried rigidly down the
// wind at different speeds. Nothing bends a phase, so nothing writhes; nothing is periodic at a visible pitch, so
// nothing weaves. (History, October 5, 2026: first each train's phase was bent on noise sliding at its own speed, and Jack objected; then twenty plain waves and a grain, which crossed into a lattice of small hard
// facets, which he compared to coarse inflatable fabric. Water's slopes are smooth and mostly long.)
//
import { WATER_SIM_GLSL } from '../../components/room/water-sim';
import { SHORE_GLSL, BEACH_LIN, SHORE_GONE, WT as LAND_W } from './_sand-to-sea-greening-glsl';

/** px/s^2 on the page: a wave L px long travels at sqrt(G L / 2 pi) px/s (230 px: 32 px/s) */
const G = 28;
interface Wave { len: number; ang: number; slope: number; sharp?: number }
/** The sea's waves, in the wind's frame (ang: radians off downwind). `slope` is each wave's steepest slope. */
const SWELL: Wave[] = [
  { len: 334, ang: 0.05, slope: 0.09, sharp: 1.4 }, { len: 263, ang: -0.13, slope: 0.105, sharp: 1.4 }, { len: 211, ang: 0.17, slope: 0.105, sharp: 1.3 },
  { len: 172, ang: -0.05, slope: 0.1, sharp: 1.2 }, { len: 139, ang: 0.24, slope: 0.085, sharp: 1.1 }, { len: 113, ang: -0.22, slope: 0.075, sharp: 1.0 },
];
const fl = (v: number) => { const t = v.toPrecision(7); return /[.e]/.test(t) ? t : t + '.0'; };
/** the steepest slope of exp(k (cos t - 1)) over t, for a crest sharpened by k */
const peak = (k: number) => { let m = 0; for (let i = 0; i < 400; i++) { const t = (i / 400) * Math.PI; m = Math.max(m, k * Math.sin(t) * Math.exp(k * (Math.cos(t) - 1))); } return m; };
function waves(list: Wave[], seed: number): string {
  return list.map((w, i) => {
    const k = (2 * Math.PI) / w.len, om = Math.sqrt(G * k), ph = ((Math.sin((i + 1) * 12.9898 * seed) * 43758.5453) % 1) * 6.2831853;
    const kx = k * Math.cos(w.ang), ky = k * Math.sin(w.ang);
    return `SW(${fl(kx)}, ${fl(ky)}, ${fl(om)}, ${fl(ph)}, ${fl(w.sharp!)}, ${fl(w.slope / (peak(w.sharp!) * k))})`;
  }).join('\n  ');
}
const SWELL_SUM = SWELL.reduce((a, w) => a + w.slope / (peak(w.sharp!) * ((2 * Math.PI) / w.len)), 0);
/** the baked field's tile, texels (see bakeWaves) */
export const WAVE_N = 256;

/** the linear luminance above which the water is held down behind words, and the ceiling it is pressed toward */
export const WORD_KNEE = 0.075, WORD_TOP = 0.155;

export const VS = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

/** rows of the state table (what each holds: see stateAt() in the module) */
export const LUT_COLS = 7;
export const MAX_RECTS = 16;
export const MAX_CALM = 8;

export const FS = `#version 300 es
precision highp float;
precision highp int;
out vec4 outColor;
uniform sampler2D uNoise;   // 512 px of smooth noise, four channels
uniform sampler2D uLut;     // the state down the page
uniform sampler2D uWave;    // the baked field of short waves: RG slope (downwind, across), B height, in units of their rms
uniform vec2 uRes;
uniform float uScale;       // canvas px per CSS px
uniform float uPan;         // the canvas's top, CSS px down the sea
uniform float uLen;         // the sea's length, CSS px
uniform float uVH;          // a screen, CSS px
uniform float uRail;        // the rail's right edge, CSS px (0: none)
uniform float uW;           // the window's width, CSS px
uniform float uT;           // the clock, s
uniform vec3 uTop;          // the flat colour at the top seam (sRGB)
uniform vec3 uFoot;         // the flat colour the sea's foot settles to (sRGB): the water's mean there, now
uniform vec4 uEnd[${LUT_COLS}];   // the ending's state now
uniform vec2 uWind;         // where the wind blows to (unit, page)
uniform float uWindK;       // its strength, 0..1 (the record's speed)
uniform float uGust;        // whitecaps, 0..1 (the record's gusts)
uniform vec2 uRoad;         // a point on the glitter road's axis: CSS px from the window's left, sea px down
uniform vec2 uLamp;         // the light, page px
uniform float uBeam;        // the beam's turn, radians
uniform vec4 uCalm[${MAX_CALM}];  // boxes of words on the water (its brightest things are held down behind them): left, right (window px), top, foot (sea px)
uniform int uCalmN;
uniform float uFade;        // 1: the top seam is a fade to nothing over whatever lies under the canvas (the room's ground)
uniform vec3 uMoon;         // the Moon over the night water: toward it on the page (unit), and its light (0: not up)
uniform vec4 uRect[${MAX_RECTS}];  // photographs on screen: left, top, right, foot (sea px); nothing is drawn under them
uniform int uRectN;
uniform float uSimK;        // how much of the simulated water's slope is shown
uniform float uShore;       // the mean shoreline, sea px down from the top (the greening's beach above it); < -1e5: no shore
${WATER_SIM_GLSL}
uniform float uDebug;

const float TAU = 6.28318530718;
const float WORD_KNEE = ${fl(WORD_KNEE)}, WORD_TOP = ${fl(WORD_TOP)};
float sat(float x) { return clamp(x, 0.0, 1.0); }
float ss(float a, float b, float x) { float t = sat((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
vec3 toSRGB(vec3 c) { c = max(c, vec3(0.0)); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
vec3 toLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
float lumL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec4 nz(vec2 p, float f) { return texture(uNoise, p * (5.0 / 512.0) / f); }

// the waves, in the wind's frame q; each adds its height and its slope
#define SW(kx, ky, om, ph, kk, amp) { float th = q.x * kx + q.y * ky - uT * om + ph; float e = exp(kk * (cos(th) - 1.0)); hS += amp * e; sS -= vec2(kx, ky) * (amp * kk * sin(th) * e); }
// the baked field read at px CSS px a texel, carried downwind at speed px/s; xy slope, z height (rms units)
vec3 wave(vec2 q, float px, float speed, vec2 off) {
  return (texture(uWave, vec2(q.x - uT * speed, q.y) / (px * ${WAVE_N}.0) + off).rgb - 0.5) * 9.0;
}
vec2 rot(vec2 v, float c, float s) { return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
${SHORE_GLSL}
const vec3 BEACH = vec3(${BEACH_LIN.map((v) => v.toFixed(4)).join(', ')});
const vec3 SANDBED = vec3(0.560, 0.372, 0.160);   // the same sand under clear water, sunlit

void main() {
  vec2 fc = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 p = fc / uScale + vec2(0.0, uPan);
  // under a photograph: nothing (it covers this)
  for (int i = 0; i < ${MAX_RECTS}; i++) {
    if (i >= uRectN) break;
    vec4 r = uRect[i];
    if (p.x > r.x && p.x < r.z && p.y > r.y && p.y < r.w) { outColor = vec4(0.0); return; }
  }
  if (p.y <= 0.0 || uDebug == 1.0) { outColor = vec4(uTop, 1.0) * (1.0 - uFade); return; }

  // ---- the shore (Mallorca's beach, where the greening's ground ends). One water from the beach to the open sea:
  // its colour is set by its depth over the bed and nothing else, and its surface is this sea's own waves. The wind
  // here blows off the land (the record's, down the page), so the water under the beach is in its lee: nearly
  // smooth at the sand, the waves growing with their fetch over the first screen. dOff: screens out from the still
  // waterline; dpx: px below the water's edge now (the swash slides a little way up the beach face and back, slowly).
  bool shore = uShore > -1e5;
  float dOff = 9.0, dpx = 9e5, fet = 1.0, Dz = 99.0, adv = 0.0, dTop = 9e5, sdPx = 0.0;
  // (toward the rail the bed falls away sooner, over a wide reach of the column: a deeper side of the bay)
  float railSide = uRail > 0.0 ? 1.0 - ss(uRail * 0.2, uRail + 0.42 * (uW - uRail), p.x) : 0.0;
  if (shore) {
    float xT = (p.x - uRail) * (${LAND_W.toFixed(1)} / max(1.0, uW - uRail));
    float ys = uShore + shoreDY(xT) * uVH;
    vec4 sn = nz(vec2(p.x, 3.0), 520.0);
    float r1 = 0.5 + 0.5 * sin(uT * TAU / 9.5 + 9.0 * sn.x), r2 = 0.5 + 0.5 * sin(uT * TAU / 6.1 + 13.0 * sn.y + 1.7);
    float run = 0.65 * r1 * r1 + 0.35 * r2;
    // (how fast the swash is coming in just now, 0..1: the foam is wider on an arriving swash)
    float q1 = 0.5 + 0.5 * sin((uT - 0.8) * TAU / 9.5 + 9.0 * sn.x), q2 = 0.5 + 0.5 * sin((uT - 0.8) * TAU / 6.1 + 13.0 * sn.y + 1.7);
    adv = sat((run - 0.65 * q1 * q1 - 0.35 * q2) * 4.0);
    // (the water's edge: from just under the greening's last sand, ${SHORE_GONE[1].toFixed(3)} of a screen above the shoreline, to 0.04 below)
    float ye = ys - uVH * shoreMouth(xT) + 3.0 * (nz(vec2(p.x, 40.0), 26.0).z - 0.5) + 1.5 * (nz(vec2(p.x, 3.0), 6.0).x - 0.5);
    float yw = ye + uVH * (0.04 - 0.046 * run);
    dpx = p.y - yw;
    dTop = p.y - (ye - 0.006 * uVH);   // px below the highest the swash reaches
    sdPx = ys - p.y;
    dOff = max(dpx, 0.0) / uVH;
    // the bed's depth, never a ruled gradient along the shore: it shelves faster in places, a bar lies a quarter of a
    // screen out (paler water over it, a trough inside it), and off the wash's mouth a channel runs out deeper
    float along = max(0.45, 1.0 + 0.32 * sin(xT / 290.0 + 0.7) + 0.18 * sin(xT / 113.0 + 2.1) + 0.6 * (sn.z - 0.5));
    float barC = 0.27 + 0.07 * sin(xT / 370.0 + 1.9) + 0.12 * (sn.w - 0.5);
    float bq = (dOff - barC) / 0.075, mq = (xT - 0.47 * ${LAND_W.toFixed(1)}) / (0.1 * ${LAND_W.toFixed(1)});
    // (inside the bay the water is shallow: depth is counted from the line of the beach either side of it, or the
    // bay's head, far from that line, would be the deepest water on the shore)
    float bb = (xT - 0.5 * ${LAND_W.toFixed(1)}) / (0.19 * ${LAND_W.toFixed(1)});
    float dE = max(dOff * 0.3, dOff - 0.8 * (0.15 * exp(-bb * bb) + shoreMouth(xT)));
    Dz = 5.2 * pow(dE, 1.2) * along * (1.0 + 2.4 * railSide) * (1.0 - 0.5 * exp(-bq * bq) * (0.5 + nz(vec2(p.x, 90.0), 300.0).x))
       * (1.0 + 0.4 * exp(-mq * mq) * ss(0.08, 0.3, dOff) * ss(600.0, 1200.0, uW));   // (no channel in a narrow window: there it is a ruled stripe)
    // (the waves grow with their fetch, and sooner where the water is already deep: deep water never lies flat)
    fet = max(mix(0.2, 1.0, ss(0.02, 0.85, (p.y - ys) / uVH)), 0.9 * (1.0 - exp(-Dz * 0.6)));
  }

  // ---- the state here
  float v = (clamp(p.y / uLen, 0.0, 1.0) * 255.0 + 0.5) / 256.0;
  vec4 S[${LUT_COLS}];
  float endK = texture(uLut, vec2(4.5 / ${LUT_COLS}.0, v)).y;
  for (int i = 0; i < ${LUT_COLS}; i++) S[i] = mix(texture(uLut, vec2((float(i) + 0.5) / ${LUT_COLS}.0, v)), uEnd[i], endK);
  vec3 DEEP = S[0].rgb, LIGHT = S[1].rgb, SKY = S[2].rgb, SUN = S[3].rgb, TINT = S[5].rgb;
  float night = S[0].a, beamK = S[1].a, glitK = S[2].a, roadW = S[3].a, foamK = S[4].z, tintK = S[5].a, low = S[4].x;
  // toward the sun on the page (west up, north right)
  vec2 sun = vec2(cos(S[4].w), sin(S[4].w));
  // the wind here: the replayed record where S[6].y says so, else the stretch's own strength
  float windK = mix(S[6].x, uWindK, S[6].y), gustK = mix(S[6].z, uGust, S[6].y), refl = S[6].w;

  // ---- words on the water. The sea is one sea from the window's left edge to its right: the same waves, the same
  // light. Behind words (the rail's, a label's, the ending's title) only its brightest things are held down, at the
  // very end (wordK), so the ink reads; nothing about the surface changes there.
  float wordK = uRail > 0.0 ? 1.0 - ss(uRail - 30.0, uRail + 150.0, p.x) : 0.0;
  if (uCalmN > 0) {
    float dd = 1e6;
    for (int i = 0; i < ${MAX_CALM}; i++) {
      if (i >= uCalmN) break;
      vec4 cb = uCalm[i];
      vec2 cd = max(vec2(cb.x - p.x, cb.z - p.y), vec2(p.x - cb.y, p.y - cb.w));
      dd = min(dd, length(max(cd, 0.0)) + min(max(cd.x, cd.y), 0.0));
    }
    wordK = max(wordK, 1.0 - ss(10.0, 190.0, dd));
  }

  // ---- the surface
  vec2 D = uWind, Dp = vec2(-D.y, D.x);
  vec2 q = vec2(dot(p, D), dot(p, Dp));
  // the gusts: patches of ruffled water running down the wind, long across it (cat's paws); they change how high the
  // ripple stands, never where its crests are
  vec4 gust = nz(vec2(q.x - uT * 38.0, q.y * 0.55) + vec2(13.0, 250.0), 560.0);
  vec4 nMid = nz(vec2(q.x - uT * 16.0, q.y * 0.6) + vec2(91.0, 37.0), 230.0);
  float paws = ss(0.36, 0.64, gust.x * 0.65 + nMid.z * 0.35);
  float wk = 0.45 + 0.55 * windK;
  float hS = 0.0;
  vec2 sS = vec2(0.0);
  ${waves(SWELL, 1.0)}
  // the short waves: the field twice at ripple size, a few degrees apart and at different speeds (so no crest stays
  // beside another for long), and once small, low, only in the gusts' patches (cat's paws: most of the sea has none)
  vec3 m1 = wave(q, 2.4, 20.0, vec2(0.0));
  vec3 m2 = wave(rot(q, 0.955, 0.296), 3.3, 24.0, vec2(0.37, 0.61));
  vec3 m3 = wave(rot(q, 0.980, -0.199), 1.3, 14.5, vec2(0.11, 0.73));
  vec3 f1 = wave(rot(q, 0.990, 0.141), 0.62, 9.5, vec2(0.53, 0.29));
  float rk = (0.4 + 0.6 * paws) * wk;
  float fk = (0.3 + 0.7 * paws) * (0.4 + 0.6 * wk);
  vec2 sR = m1.xy * 0.058 + rot(m2.xy, 0.955, -0.296) * 0.048 + rot(m3.xy, 0.980, 0.199) * 0.058;
  vec2 sF = rot(f1.xy, 0.990, -0.141) * 0.055;
  vec2 sq = (sS * wk + sR * rk + sF * fk) * fet;
  vec2 slSwell = (D * sS.x + Dp * sS.y) * wk * fet;
  vec2 s = D * sq.x + Dp * sq.y;
  // what the visitor has done to it: the simulated water's slope, added before anything is lit
  vec4 sim = waterSim(p);
  // (shown stronger than it is and pressed toward a ceiling: on a sea already full of waves a true ring is lost within
  // a couple of seconds, as it would be on the real sea; this keeps the far, faint rings readable and the splash from
  // being a spike)
  vec2 sw = sim.xy * uSimK;
  sw /= 1.0 + length(sw) / 0.34;
  s += sw;
  float steep = length(s);
  // the swell's height, 0 in the troughs to 1 on the highest crests (mean about 0.3), and the ripple's (about -2..2)
  float lift = (hS / ${fl(SWELL_SUM)} - 0.4) * 2.5 * fet + 0.3 + sim.z * 0.05;
  float rip = (m1.z * 0.78 + m2.z * 0.64) * 0.75;

  // ---- the water's own colour: deep and clear, lighter where the swell lifts it thin, with slow fields of lighter
  // and darker water lying across the wind (cloud shadow, depth)
  vec4 nBig = nz(vec2(q.x - uT * 4.0, q.y * 0.45) + vec2(400.0, 0.0), 1700.0);
  vec4 nBig2 = nz(vec2(q.x - uT * 2.5, q.y * 0.5) + vec2(0.0, 777.0), 800.0);
  float ptch = (nBig.x - 0.5) * 2.2 + (nBig2.y - 0.5) * 1.3;
  float bodyK = sat(0.22 + 0.30 * ptch + 0.40 * (lift - 0.3) + 0.07 * rip * rk);
  vec3 col = mix(DEEP, LIGHT, bodyK);
  // form: the faces turned to the light are lighter, the lee faces darker; strongly when the sun is low (a clean
  // ramp from dark to bright across each swell), hardly at all under a high sun, where the sea seen from straight
  // above has no lit side
  // (the ramp is the swell's; the small waves are taken at under half, or every ripple is embossed and the water
  // looks beaten out of metal)
  float face = dot(-(slSwell + (s - slSwell) * 0.42), sun);
  // (at 3.0 and 0.72 below, the low sun striped the whole window in bands of rose and violet, like a storm sky)
  col *= 1.0 + clamp(face * mix(mix(0.5, 1.7, low), 0.9, night), -0.45, 0.8);
  // the sky in the water. Seen from straight above the water gives back very little of it where it lies flat, more
  // where the small waves tilt it; a face tilted toward the glow gives back the glow (SKY), one tilted away the far
  // sky (TINT: deep, and at evening violet). Nothing pale is laid over the sea: its darks stay dark. (Until October 5
  // TINT lay on the water in wide patches at up to 40 per cent, and the long swell's faces took the sky too: Jack saw a grey film over the water, and streaks that read as a sea seen at an angle.)
  // (under a high sun the long swell's faces take none of it, or its long crests draw pale streaks that read as a
  // sea receding to a horizon; at a low sun they do, and that is the glow lying along each swell)
  float sk = sat(length(s - slSwell * 0.7 * (1.0 - low)) * 1.7);
  vec3 skyC = mix(TINT, SKY, ss(-0.10, 0.16, face));
  col = mix(col, skyC, (0.02 + mix(0.14, 0.46, low) * mix(sk * sk, sk, low)) * refl * (0.6 + 0.4 * paws));

  // ---- the sun's glitter: the facets tilted just so, gathered into a road toward the sun
  vec2 sp = vec2(-sun.y, sun.x);
  float lat = (p.x - uRoad.x) * sp.x + (p.y - uRoad.y) * sp.y * endK;
  vec2 want = sun * (-(0.2 - 0.07 * low)) + sp * (-lat / roadW);
  vec2 ds = s - want;
  // (a broad lobe: a glint has a gradient for an edge, as light on water does, and none is a hard chip)
  // (under a high sun the glints are small and few: seen from above the sun's patch is compact)
  float sig = mix(0.05, 0.096, sat(low * 2.0));
  float spark = exp(-dot(ds, ds) / (2.0 * sig * sig));
  // (a soft sheen under the glints, so the road is light on water and not specks)
  float sheen = exp(-dot(ds, ds) / (2.0 * sig * sig * 4.0));
  col += SUN * (spark * spark * mix(1.2, 2.2, low) + spark * mix(0.2, 0.5, low) + sheen * (0.02 + 0.2 * low)) * glitK;

  // ---- whitecaps: short broken flecks of foam where a ripple's crest tips over in a gust (DSC_6232: small white
  // dashes lying across the wind, in loose drifts, never a line)
  if (foamK > 0.01) {
    float brk = ss(0.50, 0.68, sat(lift) * 0.3 + gust.y * 0.45 + nMid.w * 0.35) * foamK * (0.25 + 0.75 * gustK);
    // small soft flecks (a few px, a little longer across the wind), kept where a ripple's crest runs
    vec4 cut = nz(vec2(q.x - uT * 9.0, q.y * 0.5), 1.5);
    vec4 cut2 = nz(vec2(q.x - uT * 12.0, q.y * 0.4) + vec2(31.0, 5.0), 3.6);
    float speck = ss(0.54, 0.9, cut.z * 0.62 + cut2.x * 0.38);
    float big = ss(0.6, 0.9, cut2.z * 0.7 + cut.x * 0.3) * ss(0.55, 0.72, nMid.x);
    float crest = ss(0.7, 1.7, rip);
    // (off: on the smooth surface the hard-edged flecks read as scraps of paper lying on the water, at any strength;
    // FOAM_SHOWN brings them back)
    const float FOAM_SHOWN = 0.0;
    float foam = sat((speck * crest * 1.5 + big * crest * 0.9) * brk) * 0.85 * FOAM_SHOWN;
    col = mix(col, mix(mix(SKY, vec3(1.0), 0.9), SKY * 1.6, night), foam);
  }

  // ---- the light: four beams turning about the lamp; a beam lights the faces turned to it and leaves the troughs dark
  if (beamK > 0.003) {
    vec2 lv = p - uLamp;
    float ld = length(lv);
    vec2 ldir = lv / max(ld, 1.0);
    float ang = atan(lv.y, lv.x);
    float b = 0.0, skirt = 0.0;
    for (int i = 0; i < 4; i++) {
      float da = ang - (uBeam + float(i) * 0.7853982);
      da = da - TAU * floor(da / TAU + 0.5);
      // a beam widens a little toward the lamp's foot and its edges are never ruled
      float wdt = 0.07 + 14.0 / (ld + 160.0);
      b += exp(-da * da / (2.0 * wdt * wdt));
      skirt += exp(-da * da / (2.0 * wdt * wdt * 14.0));
    }
    float fall = 1.0 / (1.0 + (ld * ld) / (2100.0 * 2100.0));
    float near = ss(60.0, 420.0, ld);
    float lit = (b + 0.07 * skirt) * fall * near * beamK;
    float towards = dot(-s, -ldir);                       // the face is turned to the lamp
    float faceL = 0.55 + sat(towards * 1.6) * 0.9 + 0.2 * sat(lift - 0.25);
    vec3 BEAM = vec3(1.0, 0.93, 0.78);
    vec3 lit0 = mix(LIGHT * 3.4 + vec3(0.02, 0.07, 0.1), BEAM, 0.3);
    col += lit0 * BEAM * lit * faceL * 0.62;
    // (the beam itself, faint in the air over the water)
    col += vec3(0.55, 0.66, 0.8) * lit * 0.075;
    // its glitter, back toward the lamp
    vec2 dl = s - ldir * 0.3;
    float sparkL = exp(-dot(dl, dl) / (2.0 * 0.055 * 0.055));
    col += BEAM * sparkL * lit * 1.5;
    // the loom round the lamp, always there: the light never goes out between the flashes, it turns away
    col += BEAM * LIGHT * (1.1 * exp(-ld / 520.0) + 0.45 * exp(-ld / 1500.0)) * beamK * (0.5 + 0.5 * faceL);
    col += BEAM * sparkL * 0.1 * exp(-ld / 1100.0) * near * beamK;
  }
  // ---- the Moon on the night water (it was up, high in the south): the facets turned to it glint, and the swell's
  // faces toward it are a little lighter; this carries the water between the light's groups of flashes
  if (uMoon.z > 0.0 && night > 0.01) {
    vec2 dm = s - uMoon.xy * 0.3;
    float sparkM = exp(-dot(dm, dm) / (2.0 * 0.05 * 0.05));
    float sheenM = exp(-dot(dm, dm) / (2.0 * 0.05 * 0.05 * 5.0)) * 0.4;
    vec3 MOON = vec3(0.62, 0.74, 0.92);
    col += MOON * (sparkM * 1.25 + sheenM * 0.07) * uMoon.z * night * (0.6 + 0.4 * paws);
    col *= 1.0 + 0.6 * uMoon.z * night * clamp(dot(-slSwell, uMoon.xy) * 1.6, -0.3, 0.6);
  }

  // ---- the shallows and the beach
  float wetMask = 1.0;
  if (shore && dOff < 1.2) {
    float bedVis = exp(-Dz * 1.25);
    // the bed: the beach's own sand going on under the water, paler where the sun reaches it through clear water;
    // low sand ripples lying along the shore and broad bars, seen through the surface (hardly bent by it: at 40 to
    // 540 px of bending the bed heaved with every wave and read as quilting)
    // (what the visitor does to the water bends the bed and its net of light: sw, the wake's and the stone's slope)
    vec2 pb = p + s * (8.0 + 70.0 * dOff) + sw * 110.0;
    vec4 bn = nz(pb, 260.0);
    float bth = TAU * (pb.y * 0.94 + pb.x * 0.34) / 38.0 + TAU * 2.4 * (bn.x - 0.5) + TAU * 0.9 * (nz(pb + 91.0, 70.0).y - 0.5);
    float brip = cos(bth - 0.55 * sin(bth));
    float bars = nz(pb * vec2(0.35, 1.0) + vec2(17.0, 300.0), 150.0).z - 0.5;
    vec3 bed = mix(BEACH * 0.7, SANDBED, ss(0.0, 0.075, dOff)) * (1.0 + (0.05 * brip + 0.22 * bars) * ss(0.012, 0.11, dOff));
    // the net of light on the bed: thin bright lines round soft darker cells (where two slow fields cross), small
    // and bright over the pale shallows, larger and fainter with depth, drifting down the wind and changing slowly.
    // Lines of light, not relief: nothing here is shaded like a surface.
    vec2 cw = D * uT;
    vec2 pc = p + (nz(p + vec2(31.0, 7.0) - cw * 2.0, 40.0).xy - 0.5) * 12.0 + sw * 110.0;
    float ca = nz(pc - cw * 3.0, 7.5).x, cb = nz(pc * 1.07 - cw * 0.8 + vec2(140.0, 60.0), 7.5).y;
    float cc = nz(pc * 0.6 - cw * 1.8 + 70.0, 7.5).z, cd = nz(pc * 0.64 - cw * 0.5 + vec2(9.0, 220.0), 7.5).w;
    float netF = sat(1.0 - abs(ca - cb) * 5.5), netC = sat(1.0 - abs(cc - cd) * 5.5);
    float net = mix(netF * netF * netF, netC * netC * netC, ss(0.03, 0.22, dOff));
    // (brighter in some places than others, as the waves over them are: the net is never one even mesh)
    net *= 0.35 + 1.3 * ss(0.3, 0.7, nz(p - cw * 2.5 + vec2(55.0, 410.0), 48.0).w);
    bed *= 1.0 + (0.3 * net - 0.05) * ss(0.004, 0.035, dOff) * (1.0 - 0.6 * railSide);
    // the water over it: red goes first, then green; what the water scatters back is its own blue-green
    vec3 shal = bed * exp(-Dz * vec3(3.4, 0.82, 0.5)) + vec3(0.010, 0.275, 0.40) * (1.0 - exp(-Dz * 1.7)) * exp(-Dz * 0.35);
    // (and a ring's faces show on the clear water as they do on the deep: lighter toward the sun, darker away)
    shal *= 1.0 + clamp(dot(-sw, sun) * 1.7, -0.25, 0.32);
    col = mix(col, shal, bedVis);
    // the water's edge: foam, in a broken lace (strands round holes, solid only at the very edge and only in
    // places), a few px wide on a swash that is going out and several times that on one that has just come in
    vec4 fz = nz(vec2(p.x, p.y * 1.4) + vec2(uT * 0.8, 0.0), 5.0);
    vec4 fy = nz(vec2(p.x * 0.7, p.y) + vec2(31.0, uT * 0.6), 13.0);
    float brk = ss(0.36, 0.58, fy.x * 0.6 + nz(vec2(p.x, uT * 1.2), 80.0).w * 0.4);
    float wF = 3.0 + 4.5 * fy.y + 13.0 * adv * (0.4 + fy.z);
    float band = ss(-1.2, 0.4, dpx) * (1.0 - ss(0.45 * wF, wF, dpx));
    float strands = 1.0 - ss(0.03, 0.1, abs(fz.x - fz.y));
    float solid = (1.0 - ss(0.6, 2.2, dpx)) * ss(0.3, 0.5, fz.z);
    col = mix(col, vec3(0.84, 0.87, 0.84), band * brk * max(solid, 0.8 * strands) * 0.62 * (1.0 - 0.5 * railSide));
    // the beach face above it: the wet sand the greening's ground ends on (the same grain and lineations), darker
    // where the swash has just been, and along the highest it reaches a thin broken line of what it left to dry
    wetMask = ss(-1.2, 1.2, dpx);
    vec3 beach = BEACH * (1.0 - 0.2 * ss(-3.0, 3.0, dTop) - 0.14 * exp(min(dpx, 0.0) / 20.0))
               * (1.0 + 0.06 * (texture(uNoise, fc / 512.0 * 3.7).x - 0.5) + 0.1 * (nz(p, 34.0).z - 0.5) + 0.16 * (nz(p, 2.2).y - 0.5) + 0.009 * beachLines(sdPx, p.x));
    beach = mix(beach, vec3(0.6, 0.56, 0.48), 0.08 * exp(-dTop * dTop / 5.0) * ss(0.35, 0.65, fy.w));
    beach *= 1.0 - 0.26 * shoreRailK(p.x, uRail);
    col = mix(beach, col, wetMask);
  }

  // behind words the brightest things are held down: a knee, so water darker than the knee is exactly the water
  // beside it and only what stands above it is pressed toward a ceiling (never a shade laid over the sea)
  // (the beach is sand, not water: it is left as the greening's own sand, which it meets)
  wordK *= wetMask;
  if (wordK > 0.0) {
    float L = lumL(col);
    float Lc = L <= WORD_KNEE ? L : WORD_KNEE + (WORD_TOP - WORD_KNEE) * (1.0 - exp(-(L - WORD_KNEE) / (WORD_TOP - WORD_KNEE)));
    col *= mix(1.0, Lc / max(L, 1e-4), wordK);
  }
  if (uDebug == 2.0) col = vec3(0.5 + s * 1.5, 0.5);
  if (uDebug == 3.0) col = vec3(0.5 + sim.xy * 2.0, 0.5 + sim.z * 0.2);

  vec3 o = toSRGB(col);
  // the top seam: the water comes alive out of the flat colour above (quickly: the act's first screen is alive)
  float topK = ss(0.0, 0.14 * uVH, p.y);
  o = mix(shore ? toSRGB(BEACH) : uTop, o, topK);
  // the foot: the water stills into its own mean colour, which whatever follows it continues
  float footK = 1.0 - ss(uLen - 0.13 * uVH, uLen - 2.0, p.y);
  o = mix(uFoot, o, footK);
  vec4 gr = texture(uNoise, fc / 512.0 * 3.7);
  o += (gr.y - gr.z) * 1.5 / 255.0 * topK * footK;
  // (in the room the top seam is a fade to the ground painted under the canvas: premultiplied)
  float al = mix(1.0, ss(0.0, 0.11 * uVH, p.y), uFade);
  outColor = vec4(o * al, al);
}`;
