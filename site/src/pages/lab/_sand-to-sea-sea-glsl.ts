// The living sea's shader (see _sand-to-sea-sea.ts). One pass. The sea itself is every pixel from (where, when), so the
// picture is whole on every arrival and the same from above and from below; what the visitor does to it (the pointer's
// wake, a stone) is a simulated height field (components/room/water-sim.ts) whose slope is added to the sea's own
// before anything is lit, so a ring bends the glitter, the sky and the swell's faces it passes through.
//
// The surface is a sum of plain waves (WAVES below): three bands (swell, wind ripple, the finest facets), each a
// handful of waves a few degrees apart in direction, every one travelling downwind at the speed deep water gives
// its length (w^2 = g k). Nothing bends a wave's phase: the groups, the short crests and the glints' wandering come
// from the waves crossing, as they do on the sea. (Until October 5, 2026 each train's phase was bent on noise fields
// that slid along at their own speeds, which made the crests writhe, and Jack objected.)
//
// The page looks straight down on the water with west at the top and north to the right. p is in CSS px: x from the
// window's left, y down the sea from its top. What changes down the page (the water's colours, the sky in its faces,
// the sun's colour and height, how much night there is, where the beam turns) is read from a small table (uLut, one
// row per stretch of page, linear RGB, half floats) written by the module from its regimes; the ending's row is
// replaced by the module's own clock (uEnd).

import { WATER_SIM_GLSL } from '../../components/room/water-sim';

/** px/s^2 on the page: a wave L px long travels at sqrt(G L / 2 pi) px/s (230 px: 32 px/s) */
const G = 28;
interface Wave { len: number; ang: number; slope: number; sharp?: number }
/** The sea's waves, in the wind's frame (ang: radians off downwind). `slope` is each wave's steepest slope. */
const SWELL: Wave[] = [
  { len: 334, ang: 0.05, slope: 0.09, sharp: 1.4 }, { len: 263, ang: -0.13, slope: 0.105, sharp: 1.4 }, { len: 211, ang: 0.17, slope: 0.105, sharp: 1.3 },
  { len: 172, ang: -0.05, slope: 0.1, sharp: 1.2 }, { len: 139, ang: 0.24, slope: 0.085, sharp: 1.1 }, { len: 113, ang: -0.22, slope: 0.075, sharp: 1.0 },
];
// (the ripple's crests lie across the wind and are short because waves a few degrees apart cross, not because two
// trains cross at a wide angle, which weaves a lattice of diamonds)
const RIPPLE: Wave[] = [
  { len: 67, ang: 0.12, slope: 0.055 }, { len: 53, ang: -0.21, slope: 0.06 }, { len: 43.5, ang: 0.27, slope: 0.06 }, { len: 36, ang: -0.06, slope: 0.065 },
  { len: 29.4, ang: 0.19, slope: 0.065 }, { len: 24.1, ang: -0.3, slope: 0.06 }, { len: 19.8, ang: 0.02, slope: 0.06 }, { len: 16.3, ang: -0.16, slope: 0.055 },
];
const FINE: Wave[] = [
  { len: 12.4, ang: 0.3, slope: 0.055 }, { len: 9.7, ang: -0.42, slope: 0.055 }, { len: 7.9, ang: 0.1, slope: 0.055 },
  { len: 6.4, ang: -0.22, slope: 0.05 }, { len: 5.3, ang: 0.5, slope: 0.045 }, { len: 4.4, ang: -0.55, slope: 0.04 },
];
const fl = (v: number) => { const t = v.toPrecision(7); return /[.e]/.test(t) ? t : t + '.0'; };
/** the steepest slope of exp(k (cos t - 1)) over t, for a crest sharpened by k */
const peak = (k: number) => { let m = 0; for (let i = 0; i < 400; i++) { const t = (i / 400) * Math.PI; m = Math.max(m, k * Math.sin(t) * Math.exp(k * (Math.cos(t) - 1))); } return m; };
function waves(list: Wave[], kind: 'S' | 'R' | 'F', seed: number): string {
  return list.map((w, i) => {
    const k = (2 * Math.PI) / w.len, om = Math.sqrt(G * k), ph = ((Math.sin((i + 1) * 12.9898 * seed) * 43758.5453) % 1) * 6.2831853;
    const kx = k * Math.cos(w.ang), ky = k * Math.sin(w.ang);
    // S: a sharpened crest, height amp * e in (0, amp]; R, F: a plain wave
    if (kind === 'S') return `SW(${fl(kx)}, ${fl(ky)}, ${fl(om)}, ${fl(ph)}, ${fl(w.sharp!)}, ${fl(w.slope / (peak(w.sharp!) * k))})`;
    if (kind === 'R') return `RW(${fl(kx)}, ${fl(ky)}, ${fl(om)}, ${fl(ph)}, ${fl(w.slope / k)}, ${i % 2 ? 'mB' : 'mA'})`;
    // (a wave too short for the canvas's pixels is left out before it can shimmer)
    return `FW(${fl(kx)}, ${fl(ky)}, ${fl(om)}, ${fl(ph)}, ${fl(w.slope / k)}, ${fl(w.len)})`;
  }).join('\n  ');
}
const SWELL_SUM = SWELL.reduce((a, w) => a + w.slope / (peak(w.sharp!) * ((2 * Math.PI) / w.len)), 0);
const RIPPLE_SUM = RIPPLE.reduce((a, w) => a + (w.slope * w.len) / (2 * Math.PI), 0);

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
#define RW(kx, ky, om, ph, amp, m) { float th = q.x * kx + q.y * ky - uT * om + ph; hR += amp * m * cos(th); sR -= vec2(kx, ky) * (amp * m * sin(th)); }
#define FW(kx, ky, om, ph, amp, len) { float th = q.x * kx + q.y * ky - uT * om + ph; sF -= vec2(kx, ky) * (amp * sin(th) * sat((len * uScale - 2.2) / 1.6)); }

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
  float hS = 0.0, hR = 0.0;
  // (two families of ripple, each standing higher in its own drifting patches: no pattern holds for long)
  float mA = 0.45 + 1.1 * ss(0.3, 0.7, nMid.x), mB = 0.45 + 1.1 * ss(0.3, 0.7, nMid.y);
  vec2 sS = vec2(0.0), sR = vec2(0.0), sF = vec2(0.0);
  ${waves(SWELL, 'S', 1.0)}
  ${waves(RIPPLE, 'R', 2.3)}
  ${waves(FINE, 'F', 3.7)}
  // the finest facets are not all trains: a grain of small tilts carried down the wind whole (it slides, it is never
  // bent), so the waves' crossings never settle into a weave
  vec4 nF = nz(vec2(q.x - uT * 6.5, q.y * 0.3) + vec2(7.0, 19.0), 7.0);
  sF = sF * 0.9 + vec2(nF.x - 0.5, (nF.y - 0.5) * 0.4) * 0.26 * sat((7.0 * uScale - 2.2) / 3.0);
  float rk = (0.35 + 0.65 * paws) * wk;
  float fk = 0.5 + 0.5 * rk;
  vec2 sq = sS * wk + sR * rk + sF * fk;
  vec2 slSwell = (D * sS.x + Dp * sS.y) * wk;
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
  // the swell's height, 0 in the troughs to 1 on the highest crests (mean about 0.3), and the ripple's, -1..1
  float lift = (hS / ${fl(SWELL_SUM)} - 0.4) * 2.5 + 0.3 + sim.z * 0.05;
  float rip = hR / ${fl(RIPPLE_SUM)} * 2.4;

  // ---- the water's own colour: deep and clear, lighter where the swell lifts it thin, with slow fields of lighter
  // and darker water lying across the wind (cloud shadow, depth)
  vec4 nBig = nz(vec2(q.x - uT * 4.0, q.y * 0.45) + vec2(400.0, 0.0), 1700.0);
  vec4 nBig2 = nz(vec2(q.x - uT * 2.5, q.y * 0.5) + vec2(0.0, 777.0), 800.0);
  float ptch = (nBig.x - 0.5) * 2.2 + (nBig2.y - 0.5) * 1.3;
  float bodyK = sat(0.26 + 0.36 * ptch + 0.34 * (lift - 0.3) + 0.07 * rip * rk);
  vec3 col = mix(DEEP, LIGHT, bodyK);
  // the far sky's colour lying on the water in patches (rose and slate at evening)
  col = mix(col, TINT, tintK * ss(0.25, 0.75, nBig2.x * 0.6 + nBig.z * 0.4));
  // form: the faces turned to the light are lighter, the lee faces darker
  float face = dot(-s, sun);
  col *= 1.0 + clamp(face * mix(1.5, 0.9, night), -0.4, 0.6);
  // the sky in the steeper faces
  float sk = sat(steep * 1.45);
  col = mix(col, SKY, (0.035 + 0.5 * sk * sk) * refl * (0.55 + 0.45 * paws));

  // ---- the sun's glitter: the facets tilted just so, gathered into a road toward the sun
  vec2 sp = vec2(-sun.y, sun.x);
  float lat = (p.x - uRoad.x) * sp.x + (p.y - uRoad.y) * sp.y * endK;
  vec2 want = sun * (-(0.2 - 0.07 * low)) + sp * (-lat / roadW);
  vec2 ds = s - want;
  float sig = 0.05 + 0.012 * low;
  float spark = exp(-dot(ds, ds) / (2.0 * sig * sig));
  // (a soft sheen under the glints, so the road is light on water and not specks)
  float sheen = exp(-dot(ds, ds) / (2.0 * sig * sig * 12.0));
  col += SUN * (spark * 3.2 + sheen * (0.16 + 0.2 * low)) * glitK;

  // ---- whitecaps: short broken flecks of foam where a ripple's crest tips over in a gust (DSC_6232: small white
  // dashes lying across the wind, in loose drifts, never a line)
  if (foamK > 0.01) {
    float brk = ss(0.50, 0.68, sat(lift) * 0.3 + gust.y * 0.45 + nMid.w * 0.35) * foamK * (0.25 + 0.75 * gustK);
    // small soft flecks (a few px, a little longer across the wind), kept where a ripple's crest runs
    vec4 cut = nz(vec2(q.x - uT * 9.0, q.y * 0.5), 1.5);
    vec4 cut2 = nz(vec2(q.x - uT * 12.0, q.y * 0.4) + vec2(31.0, 5.0), 3.6);
    float speck = ss(0.60, 0.80, cut.z * 0.62 + cut2.x * 0.38);
    float big = ss(0.66, 0.84, cut2.z * 0.7 + cut.x * 0.3) * ss(0.55, 0.72, nMid.x);
    float crest = ss(0.75, 1.5, rip);
    float foam = sat((speck * crest * 1.5 + big * crest * 0.9) * brk);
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
    float faceL = 0.5 + sat(towards * 2.4) + 0.2 * sat(lift - 0.25);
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
    float sheenM = exp(-dot(dm, dm) / (2.0 * 0.05 * 0.05 * 10.0)) * 0.5;
    vec3 MOON = vec3(0.62, 0.74, 0.92);
    col += MOON * (sparkM * 1.25 + sheenM * 0.07) * uMoon.z * night * (0.6 + 0.4 * paws);
    col *= 1.0 + 0.6 * uMoon.z * night * clamp(dot(-slSwell, uMoon.xy) * 1.6, -0.3, 0.6);
  }

  // behind words the brightest things are held down: a knee, so water darker than the knee is exactly the water
  // beside it and only what stands above it is pressed toward a ceiling (never a shade laid over the sea)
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
  o = mix(uTop, o, topK);
  // the foot: the water stills into its own mean colour, which whatever follows it continues
  float footK = 1.0 - ss(uLen - 0.2 * uVH, uLen - 2.0, p.y);
  o = mix(uFoot, o, footK);
  vec4 gr = texture(uNoise, fc / 512.0 * 3.7);
  o += (gr.y - gr.z) * 1.5 / 255.0 * topK * footK;
  // (in the room the top seam is a fade to the ground painted under the canvas: premultiplied)
  float al = mix(1.0, ss(0.0, 0.11 * uVH, p.y), uFade);
  outColor = vec4(o * al, al);
}`;
