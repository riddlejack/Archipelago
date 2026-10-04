// The shaders of the atlas's auroral oval (_atlas-oval.ts). The hand is the Abisko room's (atmosphere/aurora/
// renderer.ts): sheets of light standing on a folded foot line, a sharp lower border, rays of uneven height, light
// that adds where sheets overlap, a soft clip that keeps a bright curtain green. Here the sheets lie on a map: the
// foot line is the oval's equatorward edge, and the rays run poleward from it, as a curtain looks from a long way off.
//
// Metal-safe: every smoothstep has its edges in order, nothing tests for a non-finite value (values are clamped
// instead), loops have constant bounds.

const NOISE = `
float hash(float n){ return fract(sin(n) * 43758.5453123); }
float noise1(float x){
  float i = floor(x); float f = fract(x);
  float u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(hash(i), hash(i + 1.0), u);
}
`;

// One strip per sheet. Per sample the page gives the unfolded foot line (map units), its tangent along the oval and
// its normal towards the pole, and the distance along it in km; the folds, the curls, the rays' reach and the
// patches are worked out here, on the two clocks.
export const VERT_STRIP = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aBase;
layout(location = 1) in vec2 aT;
layout(location = 2) in vec2 aN;
layout(location = 3) in vec2 aUS; // km along the arc; 0 the edge under the border, 1 the edge over the rays
uniform vec4 uRect;   // the canvas in map units: left, top, width, height
uniform float uKm;    // km to a map unit
uniform float uGeoT;  // the folds' clock
uniform float uRayT;  // the rays' clock
uniform float uRich;  // 0..1: how tall the rays stand
uniform vec4 uSheet;  // seed, fold (km), layer (0 or 1), the arc's own reach (a factor)
uniform float uLit;
uniform vec4 uSpan;   // km along the arc: the light comes in over [x, y] and goes out over [z, w]
uniform vec3 uCurl0;  // a curl: its centre (km along), its radius (km), how far it is wound (0..1)
uniform vec3 uCurl1;
uniform float uMode;  // 0 a curtain; 1 the diffuse band it stands in, which follows its swings but never folds over
out float vU; out float vH; out float vTop; out float vW; out float vPath; out float vSpan;
float h1(float i){ return fract(sin(i * 127.1 + 311.7) * 43758.5453); }
float gn(float x){
  float i = floor(x); float f = x - i;
  float g0 = h1(i) * 2.0 - 1.0; float g1 = h1(i + 1.0) * 2.0 - 1.0;
  float u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return (g0 * f * (1.0 - u) + g1 * (f - 1.0) * u) * 2.2;
}
vec2 curl(vec3 c, float u){
  float W = max(c.y, 1.0) * 1.35;
  float ph = 6.2831853 * smoothstep(c.x - W, c.x + W, u);
  return vec2(-c.y * sin(ph), c.y * (1.0 - cos(ph))) * c.z;
}
// the folded foot line in the arc's own frame: km along it, km towards the pole
vec2 foot(float u){
  float t = uGeoT; float sd = uSheet.x; float fold = uSheet.y;
  float across = (uSheet.z - 0.5) * 12.0
    + gn(u * 0.0019 + sd * 7.1 + t * 0.006) * fold
    + gn(u * 0.0062 + sd * 1.7 - t * 0.011) * fold * 0.46
    + gn(u * 0.021 + sd * 3.3 - uRayT * 0.16) * 5.0;
  if (uMode > 0.5) return vec2(u, across);
  float along = u + gn(u * 0.0074 + sd * 5.3 + t * 0.009) * fold * 0.5;
  vec2 c = curl(uCurl0, u) + curl(uCurl1, u);
  return vec2(along + c.x, across + c.y);
}
void main(){
  float u = aUS.x; float sd = uSheet.x; float t = uGeoT;
  vec2 f = foot(u);
  vec2 tg = foot(u + 7.0) - foot(u - 7.0);
  // Where the foot line turns towards the pole the sheet doubles back over itself. On a map that turn would be a
  // straight edge along the rays, so the sheet's light is let down there: a fold reads as two soft sheets crossing.
  float c = abs(tg.x) / max(length(tg), 1e-3);
  vPath = 0.1 + 0.9 * smoothstep(0.0, 0.6, c);
  float top = (110.0 + (150.0 + 300.0 * uRich) * (0.5 + 0.5 * gn(u * 0.0038 + sd * 9.1 + t * 0.004))) * uSheet.w;
  float pn = 0.5 + 0.5 * gn(u * 0.0029 + sd * 4.3 + t * 0.005);
  float ptch = 0.12 + 0.88 * smoothstep(0.2, 0.7, pn);
  float span = smoothstep(uSpan.x, uSpan.y, u) * (1.0 - smoothstep(uSpan.z, uSpan.w, u));
  vW = uLit * ptch * span;
  vSpan = uLit * span;
  float h = aUS.y < 0.5 ? (uMode > 0.5 ? -110.0 : -36.0) : (uMode > 0.5 ? 560.0 : top + 90.0);
  vec2 p = aBase + aT * ((f.x - u) / uKm) + aN * ((f.y + h) / uKm);
  vU = u + uSheet.z * 173.3; vH = h; vTop = top;
  gl_Position = vec4((p.x - uRect.x) / uRect.z * 2.0 - 1.0, 1.0 - (p.y - uRect.y) / uRect.w * 2.0, 0.0, 1.0);
}
`;

export const FRAG_STRIP = `#version 300 es
precision highp float;
in float vU; in float vH; in float vTop; in float vW; in float vPath; in float vSpan;
uniform float uRayT;
uniform float uSharp;
uniform float uRich;
uniform float uOut;
uniform float uMode;
uniform vec3 uHem; uniform vec3 uGreen; uniform vec3 uTeal; uniform vec3 uPink; uniform vec3 uRed; uniform vec3 uViolet;
out vec4 o;
${NOISE}
// an octave fades out as it comes near a pixel's footprint (cycles per pixel f * du)
float lim(float n, float freq, float du){ return mix(0.5, n, 1.0 - smoothstep(0.18, 0.45, freq * du)); }
void main(){
  if (vSpan < 0.0005) discard;
  float rel = vH;
  float t = uRayT;
  if (uMode > 0.5) {
    // the diffuse light the curtains stand in: the oval itself, a soft band reaching towards the pole, uneven
    float vn = 0.5 * noise1(vU * 0.0041 - t * 0.02 + 11.0) + 0.5 * noise1(vU * 0.0013 + rel * 0.004 + t * 0.012);
    float veil = smoothstep(-100.0, 70.0, rel) * exp(-max(rel, 0.0) / 250.0) * (1.0 - smoothstep(360.0, 550.0, rel)) * (0.35 + 0.65 * vn);
    o = vec4(clamp(mix(uTeal, uGreen, 0.55) * veil * vSpan, vec3(0.0), vec3(48.0)) * uOut, 1.0);
    return;
  }
  float du = max(fwidth(vU), 1e-4);
  float dh = max(fwidth(vH), 1e-3);
  // the rays: four scales along the sheet (about 12, 32, 95 and 300 km), drifting at their own speeds
  float f1 = lim(noise1(vU * 0.085 + t * 1.5), 0.085, du);
  float f2 = lim(noise1(vU * 0.031 + t * 0.8 + 40.0), 0.031, du);
  float f3 = lim(noise1(vU * 0.0105 + t * 0.21 + 7.0), 0.0105, du);
  float f4 = noise1(vU * 0.0033 + t * 0.05 + 3.0);
  float sh = 1.2 + 3.0 * uSharp * (1.0 - 0.3 * uRich);
  float fine = 0.55 * pow(f1, sh) + 0.45 * pow(f2, sh * 0.8);
  float rays = clamp(0.14 + 1.3 * fine * (0.4 + f3) + 0.26 * f3 * f4, 0.0, 1.8);
  // each ray reaches its own height
  float topF = vTop * (0.34 + 0.5 * f3 * (0.55 + 0.45 * f4) + 0.16 * fine);
  float ab = max(rel, 0.0);
  float hgt = ab / max(topF, 1.0);
  // the border: sharp, never sharper than a pixel, with a faint glow under it
  float edgeW = max(1.5, dh * 1.4);
  float edge = smoothstep(-edgeW, edgeW * 0.6, rel) * 0.86 + 0.14 * exp(min(rel, 0.0) / 11.0) * smoothstep(-35.0, -18.0, rel);
  // brightest just over the border, then the rays' long tails, each to its own top
  float prof = 0.56 * exp(-ab / (15.0 + 12.0 * (1.0 - uSharp))) + 0.44 * exp(-ab / (0.42 * topF + 20.0)) * (1.0 - smoothstep(topF * 0.55, topF, rel));
  float g = edge * prof * rays;
  // colour up each ray: a yellow-green hem, the emerald body, teal, a violet where it thins out, and in the tall
  // rays of a disturbed hour a red tip; a pink fringe under the border of the sharpest rays
  vec3 col = mix(uHem, uGreen, smoothstep(2.0, 24.0, rel));
  col = mix(col, uTeal, smoothstep(0.16, 0.6, hgt) * 0.92);
  col = mix(col, uViolet, smoothstep(0.42, 0.88, hgt) * (0.55 + 0.4 * uRich));
  col = mix(col, uRed, smoothstep(0.66, 1.0, hgt) * uRich * (0.3 + 0.45 * f4));
  // the thin light high in a ray carries further than its share of the green
  col *= 1.0 + 0.9 * smoothstep(0.3, 0.9, hgt);
  float pkW = max(4.5, dh * 1.5);
  float pk = exp(-pow((rel + 3.0) / pkW, 2.0)) * uRich * uRich * 0.9 * rays * f2 * f2 * smoothstep(0.3, 0.9, uSharp);
  vec3 light = (col * g + uPink * pk) * vW * vPath;
  light = clamp(light, vec3(0.0), vec3(48.0));
  o = vec4(light * uOut, 1.0);
}
`;

export const VERT_QUAD = `#version 300 es
layout(location = 0) in vec2 p;
out vec2 vUv;
void main(){ vUv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }
`;

// quarter-resolution downsample (16 texels through 4 bilinear taps)
export const FRAG_DOWN = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;
out vec4 o;
void main(){
  vec2 d = uTexel;
  o = 0.25 * (texture(uTex, vUv + vec2(-d.x, -d.y)) + texture(uTex, vUv + vec2(d.x, -d.y)) + texture(uTex, vUv + vec2(-d.x, d.y)) + texture(uTex, vUv + vec2(d.x, d.y)));
}
`;

export const FRAG_BLUR = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;
out vec4 o;
void main(){
  vec4 s = texture(uTex, vUv) * 0.2270;
  s += (texture(uTex, vUv + uDir * 1.3846) + texture(uTex, vUv - uDir * 1.3846)) * 0.3162;
  s += (texture(uTex, vUv + uDir * 3.2308) + texture(uTex, vUv - uDir * 3.2308)) * 0.0703;
  o = s;
}
`;

/** How many pieces of text the composite keeps the light down under. */
export const MAX_GUARDS = 16;

// The composite: the light and its halo; nothing at the canvas's edges; a ceiling on the light's luminance near text
// (its brightness only: no shape is drawn); a soft clip that keeps green green; dither; premultiplied light out, with
// only part of the map hidden under it, so the relief shows through.
export const FRAG_COMPOSITE = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uLight;
uniform sampler2D uGlow;
uniform vec2 uRes;      // canvas px
uniform float uPx;      // canvas px to a CSS px
uniform float uIn;
uniform float uGain;
uniform float uBody;    // how much of the map the brightest light hides
uniform vec4 uFeather;  // CSS px over which the light falls to nothing at the canvas's left, top, right and bottom
uniform int uGuards;
uniform vec4 uGuardBox[${MAX_GUARDS}];  // centre x, y and half width, half height, CSS px in the canvas
uniform vec2 uGuardCap[${MAX_GUARDS}];  // the light's highest luminance there, and the px over which that lets go
out vec4 o;
${NOISE}
void main(){
  vec2 frag = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uPx;
  vec2 size = uRes / uPx;
  vec3 light = clamp(texture(uLight, vUv).rgb * uIn, vec3(0.0), vec3(64.0));
  vec3 glow = clamp(texture(uGlow, vUv).rgb * uIn, vec3(0.0), vec3(64.0));
  // a long exposure's halo, a little bluer than the light it comes from
  light += glow * vec3(0.5, 0.78, 0.8) * 0.85;
  light *= uGain;
  light *= smoothstep(0.0, uFeather.x, frag.x) * smoothstep(0.0, uFeather.y, frag.y) * smoothstep(0.0, uFeather.z, size.x - frag.x) * smoothstep(0.0, uFeather.w, size.y - frag.y);
  // soft clip on the brightest channel: a bright curtain stays green, its core goes to a pale yellow-green
  float lm = max(light.r, max(light.g, light.b));
  light *= lm > 1e-5 ? (1.0 - exp(-lm * 1.5)) / lm : 1.5;
  float sat = 1.0 - exp(-lm * 1.5);
  light += vec3(0.26, 0.08, 0.1) * smoothstep(0.75, 1.0, sat) * sat * 0.5;
  // near text the light is held under a luminance at which the text still reads
  float lum = dot(pow(max(light, vec3(0.0)), vec3(2.2)), vec3(0.2126, 0.7152, 0.0722));
  for (int i = 0; i < ${MAX_GUARDS}; i++) {
    if (i >= uGuards) break;
    vec2 d = abs(frag - uGuardBox[i].xy) - uGuardBox[i].zw;
    float near = 1.0 - smoothstep(0.0, uGuardCap[i].y, length(max(d, vec2(0.0))));
    float cap = uGuardCap[i].x;
    float held = cap * (1.0 - exp(-lum / cap));
    float k = pow(held / max(lum, 1e-6), 0.4545);
    float s = mix(1.0, min(k, 1.0), near);
    light *= s;
    lum *= pow(s, 2.2);
  }
  light = clamp(light, vec3(0.0), vec3(1.0));
  float m = max(light.r, max(light.g, light.b));
  // dither against banding, only where there is light
  float dn = (hash(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) + hash(dot(gl_FragCoord.xy, vec2(39.3468, 11.135))) - 1.0) / 255.0;
  light = max(light + dn * smoothstep(0.0, 0.012, m), vec3(0.0));
  o = vec4(light, m * uBody);
}
`;
