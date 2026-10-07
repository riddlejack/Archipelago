// Shaders of the bench (_world.ts; wyoming-decisions.md, "the camera stands on a bench"): the near ground that rides
// the page, its plants, their shadows, the dust.
//
// The bench is drawn in PARALLEL projection: one scale, no vanishing point. A ground point X metres right of the
// window's middle is at x = cx + PXM X, always. Along the ride the ground is measured in `a`, CSS px along the ground
// from the brow toward the viewer (PXD = PXM DEPTH px to the metre): below the roll it lies flat on the page (a point
// one px further along is one px lower: it moves with the photographs, pixel for pixel), and over the last quarter
// turn it rolls away over the brow like a drum of radius R:
//   y(a) = browY + R (1 - cos(a / R))          for |a| <= R pi/2
//   y(a) = browY + R + (a - R pi/2)            below that
// (the two meet at a = R pi/2 with the same slope, 1, and the same curvature, 0). Past the brow (a < 0) a foot goes
// down behind it. World coordinates are (X, G) in metres, G growing toward the viewer, down the page; the ground on
// the brow line has G = uGb, which grows with the scroll, so every pattern below, being a function of (X, G) alone,
// rides the page. Plants stand upright and one size everywhere. Only the wind, the dust and the pointer's gust run
// on a clock.
import { NOISE } from './_world-glsl';

/** how many of the pointer's gusts are alive at once */
export const PUFFS = 12;

const BENCH = `
uniform vec2 uRes;       // the target, device px
uniform float uScale;    // device px per CSS px
uniform vec4 uBench;     // the window's middle x, the brow's y, the roll's radius (CSS px); CSS px per metre across
uniform vec3 uBench2;    // CSS px per metre along the ride; the roll's quarter arc (px along the ground); the openings' threshold
float yOf(float a){ float c = clamp(a, -uBench2.y, uBench2.y); return uBench.y + uBench.z * (1.0 - cos(c / uBench.z)) + max(a - uBench2.y, 0.0); }
float slopeOf(float a){ return a >= uBench2.y ? 1.0 : sin(min(abs(a), uBench2.y) / uBench.z); }
float aOf(float y){ float d = max(y - uBench.y, 0.0); return d >= uBench.z ? uBench2.y + d - uBench.z : uBench.z * acos(1.0 - d / uBench.z); }
// where the brush stands, 1, and where the bench's openings are, 0 (what _world.ts plants the bench by: openField())
float clump(vec2 w){
  w = vec2(0.8 * w.x + 0.6 * w.y, -0.6 * w.x + 0.8 * w.y);
  float o = 0.62 * vnoise(w / 1.5 + vec2(13.7, 4.1)) + 0.38 * vnoise(w / 0.7 + vec2(2.3, 31.9));
  return smoothstep(uBench2.z - 0.02, uBench2.z + 0.04, o);
}
`;

/** The wind at brush height: gust fronts crossing the ground downwind, in trains and lulls; and the pointer's gusts. */
const WIND = `
uniform vec4 uWind;      // downwind on the ground (X, G; unit), the gusts' speed over the ground (m/s), strength 0..1
uniform float uT;        // the world's clock (s)
uniform float uNow;      // the pointer's clock (s)
uniform vec4 uPuff[${PUFFS}];  // the pointer's gusts: where (X, G; m), when (on uNow), how strong (0: none)
const float LEAN = 0.058;      // a sage's top in a full gust, in heights
const float PUFF_LEAN = 0.05;  // and in the pointer's
const float PUFF_M = 2.2;      // how far the pointer's gust reaches, m
const float PUFF_SPEED = 6.0;  // and how fast it travels, m/s
float gustAt(vec2 p){
  vec2 d = uWind.xy;
  vec2 bf = vec2(dot(p, d), dot(p, vec2(-d.y, d.x)));
  float c = uWind.z * uT;
  float g1 = vnoise(vec2((bf.x - c) / 7.0, bf.y / 13.0));
  float g2 = vnoise(vec2((bf.x - 0.85 * c) / 3.1 + 3.1, bf.y / 6.4 + 1.7));
  float env = vnoise(vec2((bf.x - 0.9 * c) / 24.0 + 5.3, bf.y / 55.0 + 2.2));
  return smoothstep(0.36, 0.84, 0.55 * g1 + 0.45 * g2) * (0.22 + 0.78 * smoothstep(0.3, 0.7, env));
}
// how a plant at p is bent: across the view and along the ride (shares of its height, a sage's), and the gust there
vec3 bendAt(vec2 p, float sd){
  float g = gustAt(p) * uWind.w;
  float sway = 0.1 * uWind.w * sin(uT * (0.9 + 0.8 * sd) + sd * 17.0);
  float breathe = 1.0 + 0.16 * sin(uT * (3.1 + 2.3 * sd) + sd * 40.0);
  vec2 b = uWind.xy * (g * breathe + sway) * LEAN;
  vec2 pb = vec2(0.0);
  for (int i = 0; i < ${PUFFS}; i++){
    vec4 q = uPuff[i];
    if (q.w <= 0.0) continue;
    vec2 v = p - q.xy;
    float d = length(v);
    float tau = uNow - q.z - d / PUFF_SPEED;
    if (tau <= 0.0 || tau > 1.6 || d > PUFF_M) continue;
    // pushed over, then back a little past upright, then still: about 1.2 s
    float spring = exp(-3.6 * tau) * sin(6.9 * tau) * 2.04;
    pb += (v / max(d, 0.08)) * (q.w * (1.0 - smoothstep(0.3 * PUFF_M, PUFF_M, d)) * spring);
  }
  float pl = length(pb);
  if (pl > 1.0) pb /= pl;
  return vec3(b + pb * PUFF_LEAN, g);
}
`;

/** The bench's ground: pale dry soil, its litter, its stones, the soil under the brush, the shadows on it. */
export const BENCH_GROUND_FS = `#version 300 es
precision highp float;
precision highp int;
${NOISE}
${BENCH}
uniform float uGb;       // G (m) of the ground on the brow line
uniform vec3 uEarth[3];  // the soil: its middle, its darker, its paler (display colour)
uniform vec3 uStraw;     // dry grass lying on it
uniform vec3 uTwig;      // bleached wood
uniform vec3 uLitter;    // what the soil is multiplied by under the brush
uniform vec3 uCrest;     // what the ground goes to where it turns away at the brow: what grows on it, merged
uniform vec3 uLight;     // the hour's light on a display colour
uniform vec3 uAir;
uniform vec4 uSun;       // the way shadows fall on the ground (X, G; unit), how strongly the sun models it, how dark its shadows are
uniform vec3 uShade;     // what the ground is multiplied by in full shadow
uniform sampler2D uMask; // red: cast shadow; green: the soil under each plant
uniform vec3 uMaskRect;  // the mask covers the window's width (.x) from .y down .z (CSS px)
out vec4 o;
const mat2 R1 = mat2(0.8, 0.6, -0.6, 0.8);
const mat2 R2 = mat2(0.28, 0.96, -0.96, 0.28);

// One straight piece of litter to a cell of a turned lattice (it stays inside its cell, so the cell alone is read):
// its cover of this pixel, a number of its own, and the cover of the thin shadow beside it.
vec3 piece(vec2 w, vec2 fp, float cell, float turn, float salt, float occupy, vec2 len, float hw, float upright){
  float ca = cos(turn), sa = sin(turn);
  mat2 rot = mat2(ca, sa, -sa, ca);
  vec2 p = rot * w / cell + salt;
  vec2 ci = floor(p), cf = p - ci;
  uint h = hashu(uvec2(ivec2(ci) + ivec2(int(salt * 131.0), 7919)));
  float r0 = float(h & 255u) / 255.0, r1 = float((h >> 8) & 255u) / 255.0, r2 = float((h >> 16) & 255u) / 255.0, r3 = float(h >> 24) / 255.0;
  if (r3 > occupy) return vec3(0.0);
  // lying any way; or (upright) standing: up the screen, fanned a little
  float th = mix(r2 * 6.2832, 1.5708 + (r2 - 0.5) * 1.1, upright);
  vec2 dw = vec2(cos(th), -sin(th));
  vec2 dl = rot * dw;
  float lc = min(0.5 * mix(len.x, len.y, fract(r2 * 7.31 + r0)) / cell, 0.44);
  vec2 room = lc * abs(dl);
  vec2 ctr = room + (1.0 - 2.0 * room) * vec2(r0, r1);
  vec2 d = cf - ctr;
  float t = clamp(dot(d, dl), -lc, lc);
  vec2 off = (transpose(rot) * (d - dl * t)) * cell;       // from the nearest point of the piece, m
  float dist = length(off);
  vec2 n = dist > 1e-5 ? off / dist : vec2(-dw.y, dw.x);
  float f = abs(n.x) * fp.x + abs(n.y) * fp.y;             // the pixel's reach that way, m
  // thinner toward its ends (a blade: toward its tip)
  float along = t / lc;
  float thin = mix(1.0 - 0.55 * along * along, 1.0 - 0.75 * smoothstep(-0.6, 1.0, along), upright);
  float w2 = hw * thin;
  float cov = min(clamp((w2 + 0.5 * f - dist) / f, 0.0, 1.0), min(1.0, 2.0 * w2 / f));
  float side = step(0.0, dot(off, uSun.xy));
  float sh = clamp((w2 + 0.012 + 0.5 * f - dist) / f, 0.0, 1.0) * side * min(1.0, 0.03 / f);
  return vec3(cov, r1, max(sh - cov, 0.0));
}

// Fine dry blades standing on the ground, in tussocks: each has its foot at a ground point (so it rides with the
// ground), stands upright and keeps its height wherever the ground is. On the flat part they are thin grass among
// the litter; where the ground rolls away its rows close up under them, and on the brow they are its fringe: each
// comes up to the brow, stands on it a while, and goes down behind. Cover and a tone.
vec2 blades(vec2 s, float tk0){
  const float ROW = 0.16;                   // m between rows of feet (each foot off its row by up to hr of it)
  const float TALL = 16.0;                  // the tallest blade, CSS px
  const float CELL = 0.02;                  // m across between blades
  float e = uBench.y - s.y;                 // px above the brow line (negative on the ground)
  float cov = 0.0, tone = 0.0;
  float xm = (s.x - uBench.x) / uBench.w;
  float hr = 0.5 * ROW * uBench2.x;       // px along the ground
  // feet that could reach this pixel lie from here to TALL px below it: that stretch of ground, this side of the
  // brow; and above the brow line the same stretch beyond it
  float a0 = aOf(uBench.y + max(-e, 0.0)) - hr, a1 = aOf(uBench.y + max(TALL - e, 0.0)) + hr;
  for (int side = 0; side < 2; side++){
    if (side == 1 && e <= 0.0) break;
    float lo = side == 0 ? a0 : -a1, hi = side == 0 ? a1 : -a0;
    float r0 = ceil((uGb + lo / uBench2.x) / ROW);
    for (int k = 0; k < 16; k++){
      float row = r0 + float(k);
      float ar = (row * ROW - uGb) * uBench2.x;
      if (ar > hi) break;
      // tussocks: thick here, none there (the broad field is read once, at the pixel; each row has its own fine one)
      float rj = fract(row * 0.7548);
      float tk = tk0 * 0.62 + 0.38 * (0.5 + 0.5 * sin(xm * (31.0 + 22.0 * rj) + row * 2.4) * sin(xm * 9.7 + rj * 40.0));
      float thick = smoothstep(0.38, 0.72, tk);
      float jit = fract(row * 0.618) * 7.0;
      float ci = floor(xm / CELL + jit);
      for (int j = -1; j <= 1; j++){
        float c = ci + float(j);
        uint h = hashu(uvec2(ivec2(int(c), int(row))));
        float q0 = float(h & 255u) / 255.0, q1 = float((h >> 8) & 255u) / 255.0, q2 = float((h >> 16) & 255u) / 255.0, q3 = float(h >> 24) / 255.0;
        // (a thin stubble everywhere, so the brow, where a dozen rows stand on one line, is never bare)
        if (q3 > max(0.8 * thick, 0.2)) continue;
        float ab = ar + (fract(q3 * 13.7 + q0) - 0.5) * 2.0 * hr;
        if ((ab < 0.0) != (side == 1)) continue;
        float eh = e + yOf(ab) - uBench.y;  // px above its own foot
        float hgt = (2.0 + (TALL - 2.0) * q1 * q1 * q1) * (0.4 + 0.6 * thick);
        if (eh > hgt || eh < 0.0) continue;
        float bx = (c + 0.2 + 0.6 * q0 - jit) * CELL * uBench.w + uBench.x;
        float lean = (q2 - 0.5) * 0.9;
        float dx = abs(s.x - (bx + lean * eh * (0.4 + 0.6 * eh / hgt)));
        float wd = mix(0.5, 0.16, eh / hgt);  // hr width, CSS px
        float cc = clamp((wd - dx) * uScale + 0.5, 0.0, 1.0);
        if (cc > cov){ cov = cc; tone = 0.72 + 0.4 * q0 - 0.12 * (1.0 - eh / hgt); }
      }
    }
  }
  return vec2(cov, tone);
}

void main(){
  vec2 s = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  float dy = s.y - uBench.y;
  if (dy < 0.0){
    if (dy < -16.0){ o = vec4(0.0); return; }
    vec2 fr = blades(s, vnoise(vec2((s.x - uBench.x) / uBench.w / 0.5 + 3.7, uGb / 0.6)));
    vec3 fc = mix(uCrest, uStraw, 0.62) * fr.y * uLight;
    o = vec4(fc * fr.x, fr.x);
    return;
  }
  float a = aOf(s.y);
  float sl = max(slopeOf(a), 0.03);
  vec2 w = vec2((s.x - uBench.x) / uBench.w, uGb + a / uBench2.x);
  vec2 fp = vec2(1.0 / (uBench.w * uScale), 1.0 / (uBench2.x * sl * uScale));   // metres under one device px
  #define OCT(l) smoothstep(1.6, 4.0, (l) / fp.y)
  vec2 muv = vec2(s.x / uMaskRect.x, 1.0 - (s.y - uMaskRect.y) / uMaskRect.z);
  vec4 m = texture(uMask, muv);

  // the soil's tone: patches at the scale of metres, warmer here, cooler there
  float n1 = gnoise(R1 * w / 3.1 + vec2(3.1, 0.7));
  float n2 = gnoise(R2 * w / 1.1 + vec2(17.0, 5.5));
  float n3 = gnoise(R1 * w / 0.37 + vec2(5.0, 9.0)) * OCT(0.37);
  float warm = gnoise(R2 * w / 2.3 + vec2(41.0, 13.0));
  vec3 earth = mix(uEarth[1], uEarth[0], smoothstep(-0.55, 0.35, n1 + 0.45 * n2));
  earth = mix(earth, uEarth[2], smoothstep(0.05, 0.75, n2 + 0.5 * n3) * 0.6);
  earth *= mix(vec3(1.0), vec3(1.03, 1.0, 0.95), smoothstep(-0.25, 0.6, warm));
  earth *= mix(vec3(1.0), vec3(0.98, 1.0, 1.025), smoothstep(0.25, 0.8, -warm));
  // dry grass has stained the openings straw, in drifts
  float stain = smoothstep(0.05, 0.7, gnoise(R1 * w / 0.8 + vec2(9.0, 2.0)) + 0.6 * n3 + 0.3 * n1);
  earth = mix(earth, uStraw * 1.08, 0.17 * stain);

  // Deep under the brush (the mask's green: the soil each plant stands on, and on the bench they stand shoulder to
  // shoulder) the ground is hidden or in the dark, and is left plain: its grain, litter, stones and blades are drawn
  // only where earth can be seen, and go out as the soil darkens under a crown.
  float fineK = 1.0 - smoothstep(0.4, 0.58, m.g);
  // clods and grain, and the clods' relief toward the sun
  float c1 = 0.0;
  if (fineK > 0.0){
    vec2 q1 = R1 * w / 0.11 + 7.7;
    float cc = gnoise(q1);
    c1 = cc * OCT(0.11);
    float c2 = gnoise(R2 * w / vec2(0.04, 0.05) + 1.3) * OCT(0.04);
    float g1 = gnoise(w / vec2(0.012, 0.023) + 4.4) * OCT(0.014);
    float rel = (cc - gnoise(q1 - R1 * uSun.xy * 0.3)) * OCT(0.11);
    earth *= 1.0 + fineK * (0.035 * c1 + 0.04 * c2 + 0.1 * g1 + 0.045 * rel * uSun.z);
  }
  earth *= 1.0 + 0.05 * n3;

  // the soil under each plant: darker, thick with litter, its edge broken
  float under = smoothstep(0.22, 0.75, m.g * (0.75 + 0.5 * n3 + 0.3 * c1));
  earth *= mix(vec3(1.0), uLitter, under * 0.85);
  vec3 col = earth;

  if (fineK > 0.0){
  // litter: bleached twigs and dark ones, straw lying where it fell
  float patchy = smoothstep(-0.1, 0.5, n2 + 0.6 * n3);
  float tocc = 0.16 + 0.6 * under + 0.14 * patchy;
  vec3 dark = uTwig * vec3(0.36, 0.33, 0.33);
  vec3 t1 = piece(w, fp, 0.13, 0.54, 3.1, tocc, vec2(0.035, 0.11), 0.0034, 0.0);
  vec3 t2 = piece(w, fp, 0.21, -0.37, 8.3, tocc * 0.85, vec2(0.06, 0.18), 0.0042, 0.0);
  vec3 t3 = piece(w, fp, 0.085, 1.21, 5.9, 0.06 + 0.7 * under, vec2(0.02, 0.07), 0.0028, 0.0);
  vec3 s1 = piece(w, fp, 0.34, 0.91, 1.7, 0.25 + 0.55 * patchy, vec2(0.12, 0.29), 0.0022, 0.0);
  vec3 s2 = piece(w, fp, 0.19, -1.02, 6.1, 0.2 + 0.5 * patchy, vec2(0.06, 0.16), 0.002, 0.0);
  float shd = max(max(t1.z, t2.z), t3.z);
  col *= 1.0 - 0.2 * shd * uSun.z * fineK;
  col = mix(col, t3.y < 0.2 + 0.5 * under ? dark : uTwig * 0.94, t3.x * 0.55 * fineK);
  col = mix(col, t2.y < 0.1 + 0.55 * under ? dark : uTwig, t2.x * 0.6 * fineK);
  col = mix(col, t1.y < 0.1 + 0.55 * under ? dark : uTwig * (0.9 + 0.16 * t1.y), t1.x * 0.62 * fineK);
  col = mix(col, uStraw * (0.96 + 0.22 * s1.y), s1.x * 0.7 * fineK);
  col = mix(col, uStraw * (0.86 + 0.3 * s2.y), s2.x * 0.65 * fineK);

  // small stones, sparingly: pale, lit from the sun's side, dark at the foot
  {
    vec2 pc = R2 * w / 0.47 + 9.7;
    vec2 ci = floor(pc), cf = pc - ci;
    uint h = hashu(uvec2(ivec2(ci)));
    float r0 = float(h & 255u) / 255.0, r1 = float((h >> 8) & 255u) / 255.0, r2 = float((h >> 16) & 255u) / 255.0, r3 = float(h >> 24) / 255.0;
    if (r3 < 0.11){
      float rad = 0.01 + 0.026 * r2 * r2;                 // m
      vec2 dd = (transpose(R2) * (cf - (0.2 + 0.6 * vec2(r0, r1)))) * 0.47;
      // a stone stands up: seen from here it is about as tall as it is wide
      vec2 el = vec2(rad * (1.0 + 0.5 * r0), rad * 2.1);
      float e = length(dd / el) * (1.0 + 0.2 * sin(atan(dd.y, dd.x) * 3.0 + r0 * 6.2832) + 0.1 * sin(atan(dd.y, dd.x) * 5.0 + r1 * 6.2832));
      float f = fp.y / el.y;
      float body = clamp((1.0 - e) / max(f, 1e-4) + 0.5, 0.0, 1.0) * min(1.0, 1.4 / f);
      float foot = (1.0 - smoothstep(0.5, 1.5, length((dd - uSun.xy * rad * 0.9 - vec2(0.0, rad * 0.6)) / (el * 1.25)))) * min(1.0, 1.4 / f);
      vec3 st = mix(uEarth[2] * 0.96, vec3(0.7, 0.68, 0.65), 0.2 + 0.4 * r1) * (0.97 - 0.16 * dot(dd / el, uSun.xy) * uSun.z);
      col *= 1.0 - 0.42 * foot * (1.0 - body) * uSun.z * fineK;
      col = mix(col, st, body * 0.85 * fineK);
    }
  }
  }

  // the standing blades (everywhere by the brow, where they are its fringe), then the plants' shadows on all of it,
  // then the hour's light
  float bladeK = max(fineK, 1.0 - smoothstep(14.0, 22.0, dy));
  if (bladeK > 0.0){
    vec2 bl = blades(s, vnoise(vec2(w.x / 0.5 + 3.7, w.y / 0.6)));
    col = mix(col, mix(uCrest, uStraw, 0.62) * bl.y, bl.x * 0.85 * bladeK);
  }
  col *= mix(vec3(1.0), uShade, m.r * uSun.w);
  col *= uLight;
  // where the ground turns away at the brow its soil is hidden by what grows on it, and it pales a little into the air
  float gz = 1.0 - sl;
  gz = gz * sqrt(gz);
  vec3 crest = uCrest * uLight * (0.9 + 0.22 * n2 + 0.1 * n3 - 0.16 * m.g) * mix(vec3(1.0), uShade, 0.5 * m.r * uSun.w);
  col = mix(col, crest, 0.9 * gz);
  col = mix(col, uAir, 0.07 * (1.0 - sl));
  o = vec4(col, 1.0);
}`;

const INST = `
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aPos;    // X, G - the band's G (m); the sprite's width and height (m)
layout(location = 2) in vec4 aUV;     // the sprite's rectangle in the texture, 0..1
layout(location = 3) in vec4 aMisc;   // its foot in the rectangle (x, y as shares), its tone, a seed
layout(location = 4) in vec4 aTint;   // its mean colour (display), its kind (0 sage, 1 rabbitbrush, 2 grass, 3 forb, 4 a drawn tuft;
                                      // and 10 more if its own foot is not in the cut-out: it is drawn from where it stands up)
layout(location = 5) in vec4 aFlex;   // how far it bends against a sage; how dark its shadow; the soil under it (radius, m); spare
uniform float uA0;       // px along the ground from the brow to the band's own G = 0 line
uniform float uG0;       // the band's G (m)
`;

/** The plants: upright sprites, one size, their feet on the ground wherever it is; bent by the wind, feet planted. */
export const BENCH_PLANT_VS = `#version 300 es
precision highp float;
precision highp int;
${NOISE}
${BENCH}
${WIND}
${INST}
uniform float uSide;     // 0: draw what stands beyond the brow; 1: what stands this side of it
// (room either side of the sprite for its bend, and above it, in heights: by how far it bends against a sage)
out vec2 vQ;
flat out vec4 vUV;
flat out vec4 vP;        // the bend across (sprite widths) and along (heights); the foot's x and y shares
flat out vec4 vC;        // its tone, how far into the air, its kind, the gust on it
flat out vec3 vMean;
flat out vec3 vS;        // its size (CSS px), a seed
flat out float vBelow;   // how much of what hangs under its foot is drawn (none on the brow)
void main(){
  float a = uA0 + aPos.y * uBench2.x;
  vec2 size = aPos.zw * uBench.w;
  float m = (0.14 + 0.09 * aFlex.x) * aPos.w / aPos.z;
  float mt = 0.05 + 0.05 * aFlex.x;
  vec2 q = vec2(mix(-m, 1.0 + m, aCorner.x), mix(-mt, 1.0, aCorner.y));
  vec2 foot = vec2(uBench.x + aPos.x * uBench.w, yOf(a));
  vec2 css = foot + (q - aMisc.xy) * size;
  vec3 b = bendAt(vec2(aPos.x, uG0 + aPos.y), aMisc.w);
  vP = vec4(b.x * aFlex.x * aPos.w / aPos.z, b.y * aFlex.x * 0.5, aMisc.x, aMisc.y);
  vC = vec4(aMisc.z, 0.11 * (1.0 - smoothstep(-0.3 * uBench2.y, uBench2.y, a)), aTint.w, b.z);
  vMean = aTint.rgb;
  vS = vec3(size, aMisc.w);
  vBelow = smoothstep(0.0, 28.0, a);
  vUV = aUV;
  vQ = q;
  // (by the plant, never by the corner: a plant is drawn whole or not at all)
  bool cull = a < -uBench2.y || (a < 0.0) == (uSide > 0.5) || foot.y - (aMisc.y + mt) * size.y > uRes.y / uScale + 4.0;
  gl_Position = cull ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(css.x * uScale / uRes.x * 2.0 - 1.0, 1.0 - css.y * uScale / uRes.y * 2.0, 0.0, 1.0);
}`;

export const BENCH_PLANT_FS = `#version 300 es
precision highp float;
precision highp int;
${NOISE}
uniform sampler2D uAtlas;
uniform vec3 uLight;
uniform vec3 uAir;
uniform vec4 uHour;      // how low the sun is (0 high, 1 on the horizon); the flutter's reach (CSS px); the clock; 1: mark the crowns
in vec2 vQ;
flat in vec4 vUV;
flat in vec4 vP;
flat in vec4 vC;
flat in vec3 vMean;
flat in vec3 vS;
flat in float vBelow;
out vec4 o;
void main(){
  // nothing at the foot, most in the upper third: the foot never moves
  float hgt = clamp((vP.w - vQ.y) / vP.w, 0.0, 1.15);
  float k = hgt * hgt;
  vec2 qq = vec2(vQ.x - vP.x * k, vQ.y - vP.y * k);
  // in a gust the outer foliage trembles (about a px; nothing in a lull)
  float fl = uHour.y * vC.w;
  if (fl > 0.01){
    vec2 c = (qq - vec2(vP.z, vP.w * 0.5)) / vec2(0.5, vP.w * 0.5);
    float outer = smoothstep(0.3, 0.95, length(c)) * smoothstep(0.1, 0.55, hgt);
    vec2 fp2 = qq * vS.xy;
    float ph = 3.1416 * (sin(fp2.x * 0.83 + vS.z * 40.0) * cos(fp2.y * 0.71 + vS.z * 17.0) + sin(fp2.x * 0.31 - fp2.y * 0.47));
    float tt = uHour.z * (11.0 + 6.0 * vS.z);
    qq += vec2(sin(tt + ph), 0.6 * cos(tt * 0.83 + ph * 1.7)) * (fl * outer) / vS.xy;
  }
  float inside = step(0.0, qq.x) * step(qq.x, 1.0) * step(0.0, qq.y) * step(qq.y, 1.0);
  vec4 c = texture(uAtlas, mix(vUV.xy, vUV.zw, clamp(qq, 0.0, 1.0))) * inside;
  if (c.a < 0.02){ discard; }
  // the cut-out's rim is thin and pale with what stood behind the plant: drawn in, and taken to the plant's own colour
  float al = smoothstep(0.2, 0.68, c.a);
  vec3 col = c.rgb / max(c.a, 0.004);
  bool hidden = vC.z > 9.5;
  bool tuft = !hidden && vC.z > 3.5;
  if (!tuft) col = mix(vMean * 0.9, col, smoothstep(0.25, 0.8, c.a));
  // late in the day a little lower in contrast (its own shading stays); the light itself carries the warmth
  col = mix(col, vMean, 0.22 * uHour.x);
  // darker toward its foot, where it shades itself
  col *= mix(tuft ? 0.74 : 0.8, 1.0, smoothstep(0.0, tuft ? 0.55 : 0.4, hgt));
  col *= vC.x * uLight;
  col = mix(col, uAir, vC.y);
  if (vQ.y > vP.w) al *= vBelow;
  // a plant whose foot was hidden stands on its lowest wide row: nothing under it, its edge there ragged (grass
  // stands along it, in front)
  float up = (vP.w - vQ.y) * vS.y;       // CSS px above where it stands
  if (hidden && up < 6.0) al *= smoothstep(-0.5, 5.0, up - 4.0 * vnoise(vec2(vQ.x * vS.x / 5.0, vS.z * 91.0)));
  // (a check's aid: every crown one flat colour, the grass left out)
  if (uHour.w > 0.5){ if (tuft) discard; col = vec3(1.0, 0.0, 1.0); al = step(0.5, al); }
  o = vec4(col * al, al);
}`;

/** The plants' marks on the ground, drawn into the mask the ground reads: each plant's own silhouette thrown along
 *  the sun's azimuth, as long as its altitude makes it, softer the further from the foot (red); and the soil each
 *  stands on (green). Blended by the greater, so shadows that overlap are no darker than one. */
export const BENCH_MASK_VS = `#version 300 es
precision highp float;
precision highp int;
${NOISE}
${BENCH}
${WIND}
${INST}
uniform float uMode;     // 0: cast shadows; 1: the soil under each plant
uniform vec4 uSun;       // the way a shadow falls on the ground (X, G; unit); its length per unit of height; unused
uniform vec2 uPerp;      // across the sun's way, on the ground (unit)
uniform vec3 uMaskRect;  // the mask covers the window's width (.x) from .y down .z (CSS px)
out vec2 vQ;
flat out vec4 vUV;
flat out vec4 vP;        // the bend across (sprite widths), the foot's y share, strength, unused
void main(){
  float a = uA0 + aPos.y * uBench2.x;
  float sl = slopeOf(a);
  vec2 foot = vec2(uBench.x + aPos.x * uBench.w, yOf(a));
  vec2 g;
  if (uMode < 0.5){
    float m = 0.2 * aPos.w / aPos.z;
    vec2 q = vec2(mix(-m, 1.0 + m, aCorner.x), aCorner.y);
    float e = max(aMisc.y - q.y, 0.0) * aPos.w;          // m above the foot
    g = uPerp * ((q.x - aMisc.x) * aPos.z) + uSun.xy * (e * uSun.z);
    vec3 b = bendAt(vec2(aPos.x, uG0 + aPos.y), aMisc.w);
    vP = vec4(b.x * aFlex.x * aPos.w / aPos.z, aMisc.y, aFlex.y, 0.0);
    vQ = q;
  } else {
    vQ = aCorner * 2.0 - 1.0;
    g = vQ * aFlex.z;
    vP = vec4(0.0, 0.0, aFlex.w, 0.0);
  }
  vUV = aUV;
  vec2 css = foot + vec2(g.x * uBench.w, g.y * uBench2.x * sl);
  bool cull = a < 0.0;
  gl_Position = cull ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(css.x / uMaskRect.x * 2.0 - 1.0, 1.0 - (css.y - uMaskRect.y) / uMaskRect.z * 2.0, 0.0, 1.0);
}`;

export const BENCH_MASK_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uAtlas;
uniform float uMode;
in vec2 vQ;
flat in vec4 vUV;
flat in vec4 vP;
out vec4 o;
void main(){
  if (uMode < 0.5){
    float hgt = clamp((vP.y - vQ.y) / vP.y, 0.0, 1.0);
    float qx = vQ.x - vP.x * hgt * hgt;
    float inside = step(0.0, qx) * step(qx, 1.0);
    // the further from the foot, the softer (the sun is half a degree wide; the mip chain does the blurring)
    float al = textureLod(uAtlas, mix(vUV.xy, vUV.zw, vec2(clamp(qx, 0.0, 1.0), vQ.y)), 1.2 + 2.6 * hgt).a * inside;
    float v = smoothstep(0.04, 0.7, al) * vP.z * (1.0 - 0.3 * hgt);
    o = vec4(v, 0.0, 0.0, v);
  } else {
    float v = (1.0 - smoothstep(0.1, 1.0, length(vQ))) * vP.z;
    o = vec4(0.0, v, 0.0, v);
  }
}`;

/** Dust: in the stronger gusts a little pale dust lifts off the bare earth and runs downwind low over the ground,
 *  in streaks. Nothing in a lull. */
export const BENCH_DUST_FS = `#version 300 es
precision highp float;
precision highp int;
${NOISE}
${BENCH}
${WIND}
uniform float uGb;
uniform vec3 uDust;      // the dust's colour in the hour's light
uniform float uDustK;    // how much of it
out vec4 o;
void main(){
  vec2 s = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  float dy = s.y - uBench.y;
  if (dy < 0.0){ o = vec4(0.0); return; }
  float a = aOf(s.y);
  float sl = slopeOf(a);
  vec2 w = vec2((s.x - uBench.x) / uBench.w, uGb + a / uBench2.x);
  float lift = smoothstep(0.5, 0.92, gustAt(w)) * uWind.w * uDustK;
  if (lift <= 0.003){ o = vec4(0.0); return; }
  vec2 d = uWind.xy;
  vec2 bf = vec2(dot(w, d), dot(w, vec2(-d.y, d.x)));
  float c = uWind.z * uT;
  // it comes off the openings up wind of here
  float open = 1.0 - 0.85 * clump(w - d * 0.5);
  float s1 = gnoise(vec2((bf.x - 1.3 * c) / 1.5, bf.y / 0.2));
  float s2 = gnoise(vec2((bf.x - 1.7 * c) / 0.6 + 5.0, bf.y / 0.075 + 3.0));
  float s3 = vnoise(vec2((bf.x - 1.15 * c) / 3.2 + 9.0, bf.y / 0.7 + 1.0));
  float streak = smoothstep(0.05, 0.85, 0.5 + 0.6 * s1 + 0.42 * s2) * smoothstep(0.3, 0.72, s3);
  float al = lift * open * streak * 0.34 * smoothstep(0.0, 0.25, sl);
  o = vec4(uDust * al, al);
}`;
