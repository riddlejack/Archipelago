// Shaders for the rain on the lens (_australia-rain.ts). Two passes into one transparent canvas over the page:
//   MIST   a full-canvas pass: the fine beads of condensation (procedural, on three grids, revealed by the
//          wetness the CPU keeps in a small field texture), the faint veil they make over a photograph, and the
//          smear a wipe leaves for a few seconds (a short blur along the stroke, in streaks).
//   DROPS  one instanced quad per drop the CPU simulates (landing, growing, merging, running).
// Both draw a drop the same way: a small lens. Inside it, the photograph (or the ground) under it, upside down
// and seen over a wider field, a little soft; a dark band inside the rim where the rays leave at steep angles;
// the overcast sky reflected on the rim, gathered into a soft crescent at the bottom, a hairline meniscus, and
// one small sharp highlight (its energy kept, not blown up, when the drop is smaller than a pixel). Nothing is
// drawn where there is no water: the canvas stays transparent there, so the ground keeps its colour and the
// photographs are never redrawn except under the water on them.
// Coordinates: "host px", CSS px from the host's top-left; the canvas covers a band of the host starting at
// uOrigin, at uScale device px per CSS px.

const COMMON = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
uniform vec2 uRes;      // canvas size, device px
uniform float uScale;   // device px per CSS px
uniform vec2 uOrigin;   // host px of the canvas's top-left
uniform sampler2DArray uLayers;
uniform vec4 uRect[8];  // what lies under the glass: host px x, y, w, h of each surface with a layer
uniform float uLay[8];  // its layer
uniform float uPhoto[8];// 1 for a photograph, 0 for any other surface (a backdrop)
uniform int uNL;
uniform float uLayerPx; // layer size, texels
uniform vec3 uGround;   // the ground everywhere else
uniform vec3 uSky;      // the overcast light the water reflects

uint pcg(uint v){ uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
float rnd(inout uint s){ s = pcg(s); return float(s) * (1.0 / 4294967296.0); }

// What is under the glass at host point p; foot: CSS px of the scene per device px of the output (picks the mip).
vec3 scene(vec2 p, float foot){
  for (int i = 0; i < 8; i++){
    if (i >= uNL) break;
    vec4 R = uRect[i];
    vec2 uv = (p - R.xy) / R.zw;
    if (uv.x >= 0.0 && uv.y >= 0.0 && uv.x <= 1.0 && uv.y <= 1.0){
      float t = foot * uLayerPx / min(R.z, R.w);
      // (a canvas is transparent where it has drawn nothing: the ground shows there)
      vec4 c = textureLod(uLayers, vec3(uv, uLay[i]), log2(max(t, 1.0)) + 0.6);
      return mix(uGround, c.rgb, c.a);
    }
  }
  return uGround;
}

// One drop. c: centre (host px); v: this point in drop radii, already shaped; R: radius (CSS px);
// K: how many radii of the scene the drop sees (inverted); a: opacity. Premultiplied colour out.
vec4 drop(vec2 c, vec2 v, float R, float K, float a){
  float r = length(v);
  float px = 1.0 / (uScale * R);                      // one device px, in drop radii
  float cov = clamp((1.0 - r) / (1.6 * px) + 0.5, 0.0, 1.0);
  if (cov <= 0.0 || a <= 0.0) return vec4(0.0);
  r = min(r, 1.0);
  float z = sqrt(max(0.0, 1.0 - r * r));             // the cap's height: 1 at the centre, 0 at the rim
  // the scene, upside down and wider, a little brighter (a lens gathers light) and soft
  vec3 col = scene(c - v * R * K, K / uScale);
  col = col * 1.1 + 0.012;
  // the band inside the rim where the rays leave at steep angles: dark, more so at the bottom
  float e = smoothstep(0.42, 1.0, r);
  col *= 1.0 - e * e * (0.74 + 0.22 * clamp(v.y, -1.0, 1.0));
  // the sky on the rim (fresnel), brighter at the top, where the glass faces it
  float fres = pow(1.0 - z, 3.0);
  col += uSky * fres * (0.38 - 0.22 * clamp(v.y, -1.0, 1.0));
  // the light from above, focused into the inside of the lower rim
  float lower = clamp(v.y / max(r, 1e-3), 0.0, 1.0);
  float cres = smoothstep(0.5, 0.8, r) * (1.0 - smoothstep(0.82, 0.97, r)) * smoothstep(0.15, 0.95, lower);
  col += uSky * cres * 0.3;
  // the meniscus: a hairline of sky right at the edge, on the upper side
  float men = smoothstep(0.84, 0.95, r) * (1.0 - smoothstep(0.95, 1.0, r)) * clamp(0.3 - v.y, 0.0, 1.0);
  col += uSky * men * 0.32 * clamp(R * uScale / 4.0, 0.0, 1.0);
  // the highlight: the bright sky, small and sharp, upper left; a fainter second one opposite. When the drop
  // is too small to resolve it, it is spread over a pixel with the same energy, not blown up to a white dot.
  float s0 = 0.15;
  float sb = sqrt(s0 * s0 + 0.5 * px * px);
  float spec = (1.0 - smoothstep(sb * 0.6, sb * 1.2, length((v - vec2(-0.30, -0.42)) * vec2(1.0, 1.4)))) * pow((s0 * s0) / (sb * sb), 0.5);
  float s1 = 0.12;
  float sb1 = sqrt(s1 * s1 + 0.5 * px * px);
  float spec2 = (1.0 - smoothstep(sb1 * 0.5, sb1 * 1.2, length((v - vec2(0.28, 0.5)) * vec2(1.6, 1.0)))) * pow((s1 * s1) / (sb1 * sb1), 0.5);
  col += vec3(0.95, 0.97, 1.0) * spec * 0.9 + uSky * spec2 * 0.16;
  // a drop smaller than a pixel covers only its share of it
  float Rd = R * uScale;
  float share = Rd * Rd / (Rd * Rd + 0.4);
  return vec4(clamp(col, 0.0, 1.0), 1.0) * (cov * a * share);
}
`;

/** A full-canvas triangle; the fragment works out its host px itself. */
export const VS_FULL = `#version 300 es
void main(){
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export const FS_MIST = `${COMMON}
uniform sampler2D uField;  // r wetness 0..1, g smear, ba smear direction (cos 2θ, sin 2θ) in 0..1
uniform vec2 uFieldSize;   // texels
uniform float uFieldJ0;    // the field row the texture starts at
uniform float uCell;       // CSS px per field texel
uniform vec3 uDens;        // how many cells of each grid hold a bead
uniform float uVeil;       // the faint haze of a fully misted glass
out vec4 o;

vec4 field(vec2 p){
  vec2 t = p / uCell - vec2(0.0, uFieldJ0);
  return textureLod(uField, (t + 0.5) / uFieldSize, 0.0);
}
float hf(float i){ return float(pcg(uint(int(i) + 77777))) * (1.0 / 4294967296.0); }
float vn(float x){ float i = floor(x), f = fract(x); return mix(hf(i), hf(i + 1.0), f * f * (3.0 - 2.0 * f)); }

// One grid of beads: at most one bead per cell, kept inside its cell so a pixel only ever looks at its own.
// rad: radius range (CSS px); th: the wetness range over which this grid's beads appear (small ones first).
void beads(inout vec4 o, vec2 p, float cell, uint g, float dens, vec2 rad, vec2 th){
  vec2 q = p + vec2(float(g) * 37.3, float(g) * 11.7);
  vec2 ci = floor(q / cell);
  uint s = pcg(uint(int(ci.x)) * 1973u + pcg(uint(int(ci.y)) * 9277u + g * 26699u));
  if (rnd(s) > dens) return;
  vec2 c = (ci + 0.16 + 0.68 * vec2(rnd(s), rnd(s))) * cell;
  float u = rnd(s);
  float t0 = mix(th.x, th.y, rnd(s));
  float w = field(c - vec2(float(g) * 37.3, float(g) * 11.7)).r;
  float grow = smoothstep(t0, t0 + 0.14, w);
  if (grow <= 0.0) return;
  float R = mix(rad.x, rad.y, u * u) * (0.6 + 0.4 * grow);
  vec2 v = (q - c) / R;
  v.y *= v.y > 0.0 ? 0.93 : 1.07;
  if (dot(v, v) > 1.0 + 6.0 / (R * uScale)) return;
  vec4 d = drop(c - vec2(float(g) * 37.3, float(g) * 11.7), v, R, 2.4, 0.92 * smoothstep(0.0, 0.35, grow));
  o = d + o * (1.0 - d.a);
}

void main(){
  vec2 p = uOrigin + vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  vec4 f = field(p);
  o = vec4(0.0);
  if (f.r < 0.004 && f.g < 0.004) return;
  // the veil: a fully misted glass softens a photograph a little, and a wipe gives it back its contrast. Only
  // over the photographs (inset a pixel), whose edges are edges already: over the ground it would lift the
  // section's colour and end in a straight line wherever the glass is dry.
  float onPhoto = 0.0;
  for (int i = 0; i < 8; i++){
    if (i >= uNL) break;
    vec4 R = uRect[i];
    if (uPhoto[i] > 0.5 && p.x > R.x + 1.0 && p.y > R.y + 1.0 && p.x < R.x + R.z - 1.0 && p.y < R.y + R.w - 1.0) onPhoto = 1.0;
  }
  float veil = uVeil * f.r * f.r * onPhoto;
  o = vec4(uSky * veil, veil);
  // the smear a wipe leaves: a thin film in streaks along the stroke, fading over a few seconds
  if (f.g > 0.004){
    vec2 d2 = f.ba * 2.0 - 1.0;
    float a2 = 0.5 * atan(d2.y, d2.x + 1e-5);
    vec2 al = vec2(cos(a2), sin(a2));
    float across = dot(p, vec2(-al.y, al.x));
    float along = dot(p, al);
    float fine = vn(across * 0.75 + 3.0 * vn(along * 0.013));
    float broad = vn(across * 0.09 + 11.0);
    float streak = smoothstep(0.35, 0.95, fine) * (0.35 + 0.65 * broad) * (0.5 + 0.5 * vn(along * 0.02 + across * 0.04));
    // the film spreads what is behind it along the stroke (a short directional blur), in streaks, and
    // scatters a little of the sky's light
    vec3 sm = vec3(0.0);
    for (int k = -3; k <= 3; k++) sm += scene(p + al * (float(k) * 4.5 + (streak - 0.5) * 3.0), 3.0 / uScale);
    sm = sm / 7.0 * 0.92 + uSky * (0.07 + 0.16 * streak);
    float sa = f.g * (0.3 + 0.5 * streak);
    o = vec4(sm * sa, sa) + o * (1.0 - sa);
  }
  if (f.r < 0.004) return;
  // three grids of beads: a fine mist first, then small beads, then a few larger ones as the glass wets
  beads(o, p, 9.0, 1u, uDens.x, vec2(0.6, 1.35), vec2(0.0, 0.55));
  beads(o, p, 19.0, 2u, uDens.y, vec2(0.9, 2.3), vec2(0.15, 0.8));
  beads(o, p, 37.0, 3u, uDens.z, vec2(1.8, 4.2), vec2(0.4, 0.95));
}`;

/** One quad per drop, sized to its shape. */
export const VS_DROP = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uScale;
uniform vec2 uOrigin;
in vec2 aCorner;
in vec4 aA; // x, y (host px), radius, opacity
in vec4 aB; // tail stretch, wobble, wobble phase, K
out vec2 vP;
flat out vec4 vA;
flat out vec4 vB;
void main(){
  float ext = aA.z * (1.35 + aB.x) + 2.0 / uScale;
  vec2 p = aA.xy + aCorner * ext;
  vP = p;
  vec2 n = (p - uOrigin) * uScale / uRes * 2.0 - 1.0;
  gl_Position = vec4(n.x, -n.y, 0.0, 1.0);
  vA = aA;
  vB = aB;
}`;

export const FS_DROP = `${COMMON}
in vec2 vP;
flat in vec4 vA;
flat in vec4 vB;
out vec4 o;
void main(){
  vec2 c = vA.xy;
  float R = vA.z;
  vec2 v = (vP - c) / R;
  // on an upright glass a drop sags: fuller below, flatter above
  v.y *= v.y > 0.0 ? 0.9 : 1.1;
  // a running drop drags a tail upward, narrowing
  if (v.y < 0.0){
    v.y /= 1.0 + vB.x;
    v.x *= 1.0 + 0.9 * vB.x * min(1.0, -v.y);
  }
  // merged drops are irregular for a while
  float th = atan(v.y, v.x);
  v /= 1.0 + vB.y * (sin(2.0 * th + vB.z) + 0.6 * sin(3.0 * th + 1.7 * vB.z));
  o = drop(c, v, R, vB.w, vA.w);
  if (o.a <= 0.0) discard;
}`;
