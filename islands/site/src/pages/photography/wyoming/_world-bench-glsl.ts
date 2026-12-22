// Shaders of the bench (_world.ts; wyoming-decisions.md, "the camera stands on a bench"; planted by
// _world-bench.ts): the near ground that rides the page, as a mass of big crowns.
//
// The bench is drawn in PARALLEL projection: one scale, no vanishing point. A ground point X px right of the window's
// middle is at x = cx + X, always. Along the ride the ground is measured in `a`, CSS px along the ground from the brow
// toward the viewer: below the roll it lies flat on the page (a point one px further along is one px lower: it moves
// with the photographs, pixel for pixel), and over the last quarter turn it rolls away over the brow like a drum of
// radius R:
//   y(a) = browY + R (1 - cos(a / R))          for |a| <= R pi/2
//   y(a) = browY + R + (|a| - R pi/2)          beyond that
// (the two meet with the same slope, 1, and the same curvature, 0). Past the brow (a < 0) the ground goes down behind
// it, and what stands there sinks: nothing of it is drawn below the brow line. A crown stands upright and keeps its
// size wherever its foot is. World coordinates are page px (X across, A = scroll + a along the ride), so everything
// rides the page; only the wind and the pointer's gust run on a clock.
import { NOISE } from './_world-glsl';

/** how many of the pointer's gusts are alive at once */
export const PUFFS = 12;

const BENCH = `
uniform vec2 uRes;       // the target, device px
uniform float uScale;    // device px per CSS px
uniform vec4 uBench;     // the window's middle x, the brow's y, the roll's radius (CSS px); the roll's quarter arc (px along the ground)
float yOf(float a){ float c = min(abs(a), uBench.w); return uBench.y + uBench.z * (1.0 - cos(c / uBench.z)) + max(abs(a) - uBench.w, 0.0); }
`;

/** The wind at crown height: gust fronts crossing the ground downwind, in trains and lulls; and the pointer's gusts. */
const WIND = `
uniform vec4 uWind;      // downwind on the ground (X, G; unit), the gusts' speed over the ground (m/s), strength 0..1
uniform vec2 uGround;    // metres to a px of the bench: across, along the ride
uniform float uT;        // the world's clock (s)
uniform float uNow;      // the pointer's clock (s)
uniform vec4 uPuff[${PUFFS}];  // the pointer's gusts: where (X, A; page px), when (on uNow), how strong (0: none)
const float LEAN = 0.04;       // a crown's top in a full gust, in the heights it rises (with its breathing and sway: about 0.05)
const float PUFF_LEAN = 0.05;  // and in the pointer's
const float PUFF_PX = 250.0;   // how far the pointer's gust reaches, CSS px
const float PUFF_SPEED = 620.0;// and how fast it travels, px/s
float gustAt(vec2 p){
  vec2 d = uWind.xy;
  vec2 bf = vec2(dot(p, d), dot(p, vec2(-d.y, d.x)));
  float c = uWind.z * uT;
  float g1 = vnoise(vec2((bf.x - c) / 7.0, bf.y / 13.0));
  float g2 = vnoise(vec2((bf.x - 0.85 * c) / 3.1 + 3.1, bf.y / 6.4 + 1.7));
  float env = vnoise(vec2((bf.x - 0.9 * c) / 24.0 + 5.3, bf.y / 55.0 + 2.2));
  return smoothstep(0.36, 0.84, 0.55 * g1 + 0.45 * g2) * (0.22 + 0.78 * smoothstep(0.3, 0.7, env));
}
// how a crown standing at page point p is bent: across the view and along the ride (shares of its rise), and the gust there
vec3 bendAt(vec2 p, float sd){
  float g = gustAt(p * uGround) * uWind.w;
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
    if (tau <= 0.0 || tau > 1.6 || d > PUFF_PX) continue;
    // pushed over, then back a little past upright, then still: about 1.2 s
    float spring = exp(-3.6 * tau) * sin(6.9 * tau) * 2.04;
    pb += (v / max(d, 12.0)) * (q.w * (1.0 - smoothstep(0.3 * PUFF_PX, PUFF_PX, d)) * spring);
  }
  float pl = length(pb);
  if (pl > 1.0) pb /= pl;
  return vec3(b + pb * PUFF_LEAN, g);
}
`;

/** Under the crowns: the dark of the brush's own shade, opaque up to the brow line. It shows only in the chinks
 *  between crowns (there is no bare earth on the bench while no plant in the atlas has a foot to stand on it). */
export const BENCH_GROUND_FS = `#version 300 es
precision highp float;
precision highp int;
${NOISE}
${BENCH}
uniform float uScroll;   // the page's scroll (CSS px)
uniform vec3 uShadeCol;  // the brush's shade, in the hour's light
uniform float uMark;     // 1: one flat colour (a check's aid)
out vec4 o;
void main(){
  vec2 s = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  if (s.y < uBench.y){ o = vec4(0.0); return; }
  if (uMark > 0.5){ o = vec4(0.0, 1.0, 0.0, 1.0); return; }
  vec2 w = vec2(s.x - uBench.x, s.y + uScroll);
  float n = gnoise(w / vec2(90.0, 60.0) + vec2(3.1, 0.7)) + 0.5 * gnoise(w / vec2(23.0, 17.0) + vec2(17.0, 5.5));
  o = vec4(uShadeCol * (1.0 + 0.08 * n), 1.0);
}`;

const INST = `
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aPos;    // its foot: X, A - the band's A (page px); the sprite's width and height (CSS px)
layout(location = 2) in vec4 aUV;     // the sprite's rectangle in the texture, 0..1
layout(location = 3) in vec4 aMisc;   // its foot in the rectangle (x, y as shares), its brightness, a seed
layout(location = 4) in vec4 aTint;   // its mean colour (display); 0 sage, 1 another plant, 2 one in yellow flower
layout(location = 5) in vec4 aFlex;   // how far it bends against a sage; below this share of its height it is behind the next crowns (about); below this share surely, and not drawn; its row in the outlines (0..1)
uniform float uA0;       // px along the ground from the brow to the band's own A = 0 line
uniform float uBandA;    // the band's A (page px)
`;

/** The crowns: upright sprites at their own pixels, their feet on the ground wherever it is; bent by the wind from
 *  the foot. */
export const BENCH_PLANT_VS = `#version 300 es
precision highp float;
precision highp int;
${NOISE}
${BENCH}
${WIND}
${INST}
out vec2 vQ;
flat out vec4 vUV;
flat out vec4 vP;        // the bend across (sprite widths) and along (heights); the foot's x and y shares
flat out vec4 vC;        // its brightness, how far into the air, its kind, the gust on it
flat out vec3 vMean;
flat out vec4 vS;        // its size (CSS px), a seed, the share of its height below which it is behind the next crowns
flat out float vRow;     // its row in the outlines
void main(){
  float a = uA0 + aPos.y;
  vec2 size = aPos.zw;
  // (room either side of the sprite for its bend, and above it)
  float rise = aMisc.y * size.y;
  float m = 0.13 * aFlex.x * rise / size.x;
  float mt = 0.06 * aFlex.x * aMisc.y;
  // (nothing of it is drawn below where the nearer crowns surely hide it: _world-bench.ts, cutBelow)
  vec2 q = vec2(mix(-m, 1.0 + m, aCorner.x), mix(-mt, aFlex.z, aCorner.y));
  vec2 foot = vec2(uBench.x + aPos.x, yOf(a));
  vec2 css = foot + (q - aMisc.xy) * size;
  // beyond the brow the ground hides what is below the brow line
  if (a < 0.0 && css.y > uBench.y){ q.y -= (css.y - uBench.y) / size.y; css.y = uBench.y; }
  vec3 b = bendAt(vec2(aPos.x, uBandA + aPos.y), aMisc.w);
  vP = vec4(b.x * aFlex.x * rise / size.x, b.y * aFlex.x * 0.5 * aMisc.y, aMisc.x, aMisc.y);
  // the last rows before the brow take a little of the air
  vC = vec4(aMisc.z, 0.07 * (1.0 - smoothstep(-0.3 * uBench.w, uBench.w, a)), aTint.w, b.z);
  vMean = aTint.rgb;
  vS = vec4(size, aMisc.w, aFlex.y);
  vRow = aFlex.w;
  vUV = aUV;
  vQ = q;
  // (by the plant, never by the corner: a crown is drawn whole or not at all)
  float topY = foot.y - (aMisc.y + mt) * size.y;
  bool cull = aFlex.z <= 0.0 || topY > uRes.y / uScale + 2.0 || (a < 0.0 && topY > uBench.y) || foot.x + (1.0 + m) * size.x < 0.0 || foot.x - (1.0 + m) * size.x > uRes.x / uScale;
  gl_Position = cull ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(css.x * uScale / uRes.x * 2.0 - 1.0, 1.0 - css.y * uScale / uRes.y * 2.0, 0.0, 1.0);
}`;

export const BENCH_PLANT_FS = `#version 300 es
precision highp float;
precision highp int;
${NOISE}
uniform sampler2D uAtlas;
uniform sampler2D uProfile; // the crowns' outlines: red, a line inside the body; green, where there is shade under it
uniform vec4 uShadeUV;   // the shade's material: a piece of dark body in the atlas (its rectangle, 0..1)
uniform vec3 uShadePx;   // that piece's size as it is drawn, CSS px; 1 if there is one
uniform vec3 uLight;
uniform vec3 uAir;
uniform vec3 uShadeCol;  // the brush's own shade (display colour, unlit)
uniform vec4 uHour;      // how low the sun is (0 high, 1 on the horizon); the flutter's reach (CSS px); the clock; 1: mark the crowns
in vec2 vQ;
flat in vec4 vUV;
flat in vec4 vP;
flat in vec4 vC;
flat in vec3 vMean;
flat in vec4 vS;
flat in float vRow;
out vec4 o;
const float EDGE_PX = 2.2;   // a crown's edge is resolved over this much of the screen, device px
// the integral of smoothstep(0.12, 0.7, a) over a: the cut-out's cover, thresholded, summed along a line across an edge
float coverI(float a){ float t = clamp((a - 0.12) / 0.58, 0.0, 1.0); return 0.58 * t * t * t * (1.0 - 0.5 * t) + max(a - 0.7, 0.0); }
void main(){
  // nothing at the foot, most in the upper third: the foot never moves
  float hgt = clamp((vP.w - vQ.y) / vP.w, 0.0, 1.1);
  float k = hgt * hgt;
  vec2 qb = vec2(vQ.x - vP.x * k, vQ.y - vP.y * k);
  vec2 qq = qb;
  // in a gust the frond tips tremble (about a px; nothing in a lull)
  float fl = uHour.y * vC.w;
  if (fl > 0.01){
    vec2 c = (qq - vec2(vP.z, vP.w * 0.5)) / vec2(0.5, vP.w * 0.5);
    float outer = smoothstep(0.35, 0.95, length(c)) * smoothstep(0.25, 0.7, hgt);
    vec2 fp2 = qq * vS.xy;
    float ph = 3.1416 * (sin(fp2.x * 0.41 + vS.z * 40.0) * cos(fp2.y * 0.37 + vS.z * 17.0) + sin(fp2.x * 0.17 - fp2.y * 0.23));
    float tt = uHour.z * (11.0 + 6.0 * vS.z);
    qq += vec2(sin(tt + ph), 0.6 * cos(tt * 0.83 + ph * 1.7)) * (fl * outer) / vS.xy;
  }
  float inside = step(0.0, qq.x) * step(qq.x, 1.0) * step(0.0, qq.y) * step(qq.y, 1.0);
  // (at four fifths of its pixels the sprite is still read from its own pixels, not the next size down)
  vec4 c = texture(uAtlas, mix(vUV.xy, vUV.zw, clamp(qq, 0.0, 1.0)), -0.45) * inside;
  float al = smoothstep(0.12, 0.7, c.a);
  // The crown's own edge, resolved over about two device pixels. The cut-outs' edges are stepped, and the
  // threshold above takes a frond to air inside one pixel wherever the cut-out's cover falls steeply: hard, and
  // stair-stepped at 1:1. So where this pixel lies on an edge, its cover is the same threshold's mean over EDGE_PX of
  // screen across the edge (from how fast the cut-out's cover changes here, per pixel: no more reads of the atlas).
  // The same silhouette, the same threshold, the colour still this pixel's own; a slow change of cover (a soft tip)
  // is left as it is; nothing is added where the pixel is clear of the plant, so no rim of it reaches out.
  float slope = length(vec2(dFdx(c.a), dFdy(c.a)));
  if (c.a > 0.004 && c.a < 0.996){
    float hw = 0.5 * EDGE_PX * slope;
    if (hw > 0.02) al = (coverI(c.a + hw) - coverI(c.a - hw)) / (2.0 * hw);
  }
  // Under a crown is its own shade: from a line inside its body down to its rectangle's foot, wherever its outline
  // is solid (the edge of that either side broken, so it is never a straight side). It shows only where no nearer
  // crown stands in front: the dark between and under the crowns.
  float sk = 0.0;
  vec3 shade = uShadeCol;
  if (al < 0.995 && qb.x > 0.0 && qb.x < 1.0 && qb.y < 1.0){
    vec2 pr = texture(uProfile, vec2(qb.x, vRow)).rg;
    vec2 px = qb * vS.xy;
    if (pr.g > 0.08 && qb.y > pr.r){
      float rag = vnoise(vec2(px.y / 9.0 + vS.z * 50.0, vS.z * 13.0)) - 0.5;
      sk = smoothstep(0.35, 0.65, pr.g + 0.5 * rag) * smoothstep(pr.r, pr.r + 6.0 / vS.y, qb.y);
    }
    if (sk > 0.0 && uShadePx.z > 0.5){
      // the shade is a piece of his photographs (stems in their own shadow), laid at its own size and repeated, two
      // lays half a piece apart crossed over each other so that no edge of the piece shows; never turned over
      vec2 p = (px + vS.z * vec2(531.0, 277.0)) / uShadePx.xy;
      vec2 f1 = fract(p), f2 = fract(p + 0.5);
      vec2 e1 = 1.0 - abs(2.0 * f1 - 1.0), e2 = 1.0 - abs(2.0 * f2 - 1.0);
      float w1 = e1.x * e1.y + 0.001, w2 = e2.x * e2.y + 0.001;
      vec3 m1 = texture(uAtlas, mix(uShadeUV.xy, uShadeUV.zw, f1), -0.45).rgb;
      vec3 m2 = texture(uAtlas, mix(uShadeUV.xy, uShadeUV.zw, f2), -0.45).rgb;
      // (darker the further under the crown)
      float deep = clamp((qb.y - pr.r) * vS.y / 120.0, 0.0, 1.0);
      shade = (m1 * w1 + m2 * w2) / (w1 + w2) * mix(0.74, 0.52, deep);
    }
  }
  float alpha = al + (1.0 - al) * sk;
  if (alpha < 0.02){ discard; }
  vec3 col = c.rgb / max(c.a, 0.004);
  // the cut-out's rim is thin and may hold a little of what stood behind the plant: taken to the plant's own colour
  col = mix(vMean * 0.9, col, smoothstep(0.2, 0.75, c.a));
  // late in the day a little lower in contrast (its own shading stays); the light itself carries the warmth
  col = mix(col, vMean, 0.22 * uHour.x);
  // Depth between the rows is light: a crown is darker where it goes down behind the tops of the crowns in front of
  // it, and comes up into the light over the lower part of what shows.
  float seen = max(vS.w, 0.2) * vS.y;                    // px of it that show, about
  float up = (vS.w - vQ.y) * vS.y;                        // px above where the next crowns' tops are
  col *= mix(0.66, 1.0, smoothstep(-0.12, 0.5, up / seen));
  col = (col * al + shade * (1.0 - al) * sk) / max(alpha, 0.004);
  col *= vC.x * uLight;
  col = mix(col, uAir, vC.y);
  // (a check's aid: every crown one flat colour, a conspicuous one another, the shade under them a third)
  if (uHour.w > 0.5){ col = al > 0.5 ? (vC.z > 0.5 ? vec3(1.0, 0.6, 0.0) : vec3(1.0, 0.0, 1.0)) : vec3(0.0, 0.0, 1.0); alpha = step(0.5, alpha); }
  o = vec4(col * alpha, alpha);
}`;
