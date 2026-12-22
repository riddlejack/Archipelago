// Shaders for the rain on the lens (_australia-rain.ts). Two passes into one transparent canvas over the wet
// photographs:
//   MIST   a pass over the canvas: the fine beads of condensation (procedural, on three grids, revealed by the
//          wetness the CPU keeps in a small field texture). Nothing else: no smear, no film, no haze; between the
//          beads and the drops, and where there is no water, the canvas stays transparent, so a wiped photograph
//          is exactly the photograph.
//   DROPS  one instanced quad per drop the CPU simulates (landing, growing, merging, running).
// Both draw a drop the same way: a small lens. Inside it, the photograph under it, upside down and seen over a
// wider field, a little soft; a dark band inside the rim where the rays leave at steep angles; the overcast sky
// reflected on the upper rim, a soft bright crescent inside the lower rim where the light from above is gathered,
// and one small sharp highlight; just outside the rim a faint shadow. Over a bright part of the photograph the
// dark band carries the drop, over a dark part the crescent, the rim light and the highlight (stronger there).
// Everything is cut to the wet photographs' rectangles (the panes, inset a pixel): the ground and the dry
// photographs are never drawn over.
// Coordinates: "host px", CSS px from the host's top-left; the canvas covers a rectangle of the host from uOrigin,
// at uScale canvas px per CSS px.

const COMMON = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
uniform vec2 uRes;      // canvas size, canvas px
uniform float uScale;   // canvas px per CSS px
uniform vec2 uOrigin;   // host px of the canvas's top-left
uniform sampler2DArray uLayers;
uniform vec4 uRect[8];  // the panes: host px x, y, w, h of each wet photograph with a layer
uniform float uLay[8];  // its layer
uniform float uPaneA[8];// how far its glass has come in (0..1: a photograph just arrived)
uniform int uNL;
uniform float uLayerPx; // layer size, texels
uniform vec3 uSky;      // the overcast light the water reflects

uint pcg(uint v){ uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
float rnd(inout uint s){ s = pcg(s); return float(s) * (1.0 / 4294967296.0); }

// The pane under host point p (inset a pixel), or -1.
int paneAt(vec2 p){
  for (int i = 0; i < 8; i++){
    if (i >= uNL) break;
    vec4 R = uRect[i];
    if (p.x > R.x + 1.0 && p.y > R.y + 1.0 && p.x < R.x + R.z - 1.0 && p.y < R.y + R.w - 1.0) return i;
  }
  return -1;
}
bool inPane(int i, vec2 p){
  vec4 R = uRect[i];
  return p.x > R.x + 1.0 && p.y > R.y + 1.0 && p.x < R.x + R.z - 1.0 && p.y < R.y + R.w - 1.0;
}

// Pane i's photograph at host point p (held to its edges); foot: CSS px of the scene per canvas px (picks the mip).
vec3 photo(int i, vec2 p, float foot){
  vec4 R = uRect[i];
  vec2 uv = clamp((p - R.xy) / R.zw, 0.0, 1.0);
  float t = foot * uLayerPx / min(R.z, R.w);
  return textureLod(uLayers, vec3(uv, uLay[i]), log2(max(t, 1.0)) + 0.6).rgb;
}

// One drop on pane i. c: centre (host px); v: this point in drop radii, already shaped; R: radius (CSS px);
// K: how many radii of the photograph the drop sees (inverted); a: opacity. Premultiplied colour out.
vec4 drop(int i, vec2 c, vec2 v, float R, float K, float a){
  float r = length(v);
  float px = 1.0 / (uScale * R);                      // one canvas px, in drop radii
  float Rd = R * uScale;
  // a drop smaller than a pixel covers only its share of it
  float share = Rd * Rd / (Rd * Rd + 0.4);
  float cov = clamp((1.0 - r) / (1.4 * px) + 0.5, 0.0, 1.0);
  if (cov <= 0.0){
    // just outside the rim, a faint shadow (the glass's light bent away by the water's edge)
    float sh = (1.0 - smoothstep(1.0, 1.0 + max(0.14, 2.0 * px), r)) * 0.2 * a * share;
    return vec4(0.0, 0.0, 0.0, sh);
  }
  if (a <= 0.0) return vec4(0.0);
  r = min(r, 1.0);
  float z = sqrt(max(0.0, 1.0 - r * r));             // the cap's height: 1 at the centre, 0 at the rim
  // what lies under the drop, on average: how bright the photograph is there
  vec3 under = photo(i, c, R * 1.5);
  float lum = dot(under, vec3(0.2126, 0.7152, 0.0722));
  // the photograph, upside down and wider, a little brighter (a lens gathers light) and soft
  vec3 col = photo(i, c - v * R * K, K / uScale) * 1.08 + 0.015;
  // the band inside the rim where the rays leave at steep angles: dark, more so at the bottom
  float e = smoothstep(0.48, 0.98, r);
  col *= 1.0 - e * e * (0.8 + 0.15 * clamp(v.y, -1.0, 1.0));
  // the sky on the rim (fresnel), on the upper side, where the glass faces it; more over a dark photograph
  float up = clamp(-v.y / max(r, 1e-3), 0.0, 1.0);
  float fres = pow(1.0 - z, 2.4);
  col += uSky * fres * (0.1 + 0.42 * up) * (1.3 - 0.7 * lum);
  // the light from above, gathered into the inside of the lower rim: a soft crescent
  float lower = clamp(v.y / max(r, 1e-3), 0.0, 1.0);
  float cres = smoothstep(0.36, 0.72, r) * (1.0 - smoothstep(0.76, 0.95, r)) * smoothstep(0.05, 0.9, lower);
  col += mix(uSky, under, 0.3) * cres * (0.62 - 0.3 * lum);
  // the highlight: the bright sky, small and sharp, upper left; a fainter second one opposite. When the drop
  // is too small to resolve it, it is spread over a pixel with the same energy, not blown up to a white dot.
  float s0 = 0.17;
  float sb = sqrt(s0 * s0 + 0.5 * px * px);
  float spec = (1.0 - smoothstep(sb * 0.55, sb * 1.15, length((v - vec2(-0.32, -0.42)) * vec2(1.0, 1.35)))) * pow((s0 * s0) / (sb * sb), 0.5);
  float s1 = 0.13;
  float sb1 = sqrt(s1 * s1 + 0.5 * px * px);
  float spec2 = (1.0 - smoothstep(sb1 * 0.5, sb1 * 1.2, length((v - vec2(0.3, 0.52)) * vec2(1.6, 1.0)))) * pow((s1 * s1) / (sb1 * sb1), 0.5);
  col += vec3(0.97, 0.98, 1.0) * spec * 0.95 + uSky * spec2 * 0.24;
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
uniform sampler2D uField;  // r: wetness 0..1
uniform vec2 uFieldSize;   // texels
uniform vec2 uFieldIJ0;    // the field column and row the texture starts at
uniform float uCell;       // CSS px per field texel
uniform vec3 uDens;        // how many cells of each grid hold a bead
out vec4 o;

float field(vec2 p){
  vec2 t = p / uCell - uFieldIJ0;
  return textureLod(uField, (t + 0.5) / uFieldSize, 0.0).r;
}

// One grid of beads: at most one bead per cell, kept inside its cell so a pixel only ever looks at its own.
// rad: radius range (CSS px); th: the wetness range over which this grid's beads appear (small ones first).
void beads(inout vec4 o, int i, vec2 p, float cell, uint g, float dens, vec2 rad, vec2 th){
  vec2 off = vec2(float(g) * 37.3, float(g) * 11.7);
  vec2 q = p + off;
  vec2 ci = floor(q / cell);
  uint s = pcg(uint(int(ci.x)) * 1973u + pcg(uint(int(ci.y)) * 9277u + g * 26699u));
  if (rnd(s) > dens) return;
  vec2 c = (ci + 0.16 + 0.68 * vec2(rnd(s), rnd(s))) * cell;
  float u = rnd(s);
  float t0 = mix(th.x, th.y, rnd(s));
  float w = field(c - off);
  float grow = smoothstep(t0, t0 + 0.14, w);
  if (grow <= 0.0) return;
  float R = mix(rad.x, rad.y, u * u) * (0.6 + 0.4 * grow);
  vec2 v = (q - c) / R;
  v.y *= v.y > 0.0 ? 0.93 : 1.07;
  if (dot(v, v) > 1.3 + 6.0 / (R * uScale)) return;
  vec4 d = drop(i, c - off, v, R, 2.4, 0.95 * smoothstep(0.0, 0.35, grow));
  o = d + o * (1.0 - d.a);
}

void main(){
  vec2 p = uOrigin + vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  o = vec4(0.0);
  int i = paneAt(p);
  if (i < 0) return;
  if (field(p) < 0.004) return;
  // three grids of beads: a fine mist first, then small beads, then a few larger ones as the glass wets
  beads(o, i, p, 10.0, 1u, uDens.x, vec2(0.7, 1.5), vec2(0.0, 0.5));
  beads(o, i, p, 22.0, 2u, uDens.y, vec2(1.4, 3.2), vec2(0.1, 0.7));
  beads(o, i, p, 40.0, 3u, uDens.z, vec2(2.8, 6.0), vec2(0.3, 0.9));
  o *= uPaneA[i];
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
in float aC; // the pane
out vec2 vP;
flat out vec4 vA;
flat out vec4 vB;
flat out int vI;
void main(){
  float ext = aA.z * (1.4 + aB.x) + 2.0 / uScale;
  vec2 p = aA.xy + aCorner * ext;
  vP = p;
  vec2 n = (p - uOrigin) * uScale / uRes * 2.0 - 1.0;
  gl_Position = vec4(n.x, -n.y, 0.0, 1.0);
  vA = aA;
  vB = aB;
  vI = int(aC + 0.5);
}`;

export const FS_DROP = `${COMMON}
in vec2 vP;
flat in vec4 vA;
flat in vec4 vB;
flat in int vI;
out vec4 o;
void main(){
  if (!inPane(vI, vP)) discard;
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
  o = drop(vI, c, v, R, vB.w, vA.w) * uPaneA[vI];
  if (o.a <= 0.0) discard;
}`;
