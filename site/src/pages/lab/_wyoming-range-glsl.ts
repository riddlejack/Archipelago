// Shaders for the Wyoming room's range (_wyoming-range.ts). WebGL2, Metal-safe: no reversed smoothstep edges, no
// isnan, constant loop bounds.
//
// One full-frame pass. x across the canvas is bearing, y is elevation angle (true degrees; heights are drawn uView.w
// canvas px per degree, which the module sets a little taller than the horizontal scale). Per pixel:
//   the sky: a gradient by air mass from a top colour to a horizon colour, the glow round the sun, the twilight arch
//     on the sun's side and the earth's shadow with its pink belt on the other; then cloud, on shells above the eye:
//     thin high cloud drawn along the wind (one lookup of baked noise per octave, the texture's own mip chain fading
//     the detail with distance) and a middle deck marched through its thickness (near the horizon it is seen edge on);
//   the range: the four texels of the relief record round the pixel (distance, height, normal, openness, snow), each
//     shaded (forest, rock, talus, snow; the sun's real direction; first light by height) and hazed by its distance
//     through air that thins with height, then blended (so a near ridge has a clean edge against a far face); wooded
//     ground within about 12 km stands a tree's height taller, as a row of crowns (the record is bare earth);
//   its skyline: coverage from the skyline's own profile, so the edge is drawn to a fraction of a pixel;
//   the shafts: at sundown, how much of the line from the pixel to the sun stands clear of the skyline;
//   the land: everything nearer than the river benches and everything below the range's foot: a soft floor, or the
//     stretched land (below).
// Then, over the sky and the range, in the manner of Jack's own photograph (IMG_3307, a row of the picture pulled up
// the frame in columns):
//   the pulled columns: a row of colours (uRows, one texel a column, nearest: hard edges) drawn upward from the tree
//     line: the stretch replay's sweep, a held stretch, and up to eight pulls where the visitor clicked. Each column
//     has its own height and its own soft tip; fewer of them rise in front of the high peaks;
//   the tree line: the photographs' own cottonwoods and spruce (uTrees: luminance and cover), lit by this scene;
//   the stretched land: the part's row pulled down the page from the feet of the trees, each column starting at its
//     own height and coming in over its own length (no ruled line), shaded under the trees, calmer toward the bottom;
//   calm: inside a rectangle (feathered) the columns give up a third of their contrast to the broad colour of their
//     neighbours; a rectangle that asks for a hold (a lab page's title on the land) also has every column held light
//     enough, or dark enough, for its ink. The room's words ask for none: on the land they take the land's own ink
//     over calmed columns, and nothing is lifted or darkened under them;
//   haze: a rectangle that asks for it (text lying on the scene itself, anywhere on the canvas). The open sky is never
//     touched (the page changes its ink instead). The range's faces and the trees under the words go into the air in
//     front of them only as far as the ink needs (held()): what is already light enough for a dark ink, or dark
//     enough for a light one, is left exactly as it is, and what is not keeps part of its own contrast, so the range
//     is a paler range and not a blank. Where words cross the tree line the haze is the valley's own: it lies along
//     the trees' whole height for the width of the words and does not follow them up and down. Its edge is feathered
//     and broken by a slow field that is fixed in the scene, so it has no outline.
// A dither and a little grain at the end.

export const VS = `#version 300 es
in vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

// Tileable gradient-noise fbm, baked once: r broad, g middle, b fine, a a second broad field.
export const BAKE_FS = `#version 300 es
precision highp float;
uniform vec2 uSize;
out vec4 o;
vec2 h2(vec2 p, float s){
  p = vec2(dot(p, vec2(127.1, 311.7)) + s, dot(p, vec2(269.5, 183.3)) + s * 1.7);
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}
float gn(vec2 p, float per, float s){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(h2(mod(i, per), s), f);
  float b = dot(h2(mod(i + vec2(1.0, 0.0), per), s), f - vec2(1.0, 0.0));
  float c = dot(h2(mod(i + vec2(0.0, 1.0), per), s), f - vec2(0.0, 1.0));
  float d = dot(h2(mod(i + vec2(1.0, 1.0), per), s), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 uv, float per, float s, int oct){
  float v = 0.0, a = 0.5, t = 0.0;
  for (int k = 0; k < 7; k++){
    if (k >= oct) break;
    v += a * gn(uv * per, per, s + float(k) * 13.1);
    t += a; a *= 0.5; per *= 2.0;
  }
  return v / t;
}
void main(){
  vec2 uv = gl_FragCoord.xy / uSize;
  o = clamp(vec4(
    fbm(uv, 3.0, 1.0, 6) * 1.25 + 0.5,
    fbm(uv, 6.0, 5.0, 6) * 1.25 + 0.5,
    fbm(uv, 12.0, 9.0, 5) * 1.25 + 0.5,
    fbm(uv, 4.0, 17.0, 6) * 1.25 + 0.5), 0.0, 1.0);
}`;

export const FS = `#version 300 es
precision highp float;
precision highp sampler2D;
out vec4 o;

uniform vec2 uRes;
uniform vec4 uView;       // yaw, hfov (deg), the horizon's y from the top (px), px per true degree of elevation
uniform vec4 uPano;       // bearing_from, step_deg, angle_to, angle_step_deg
uniform vec2 uPanoSize;
uniform vec4 uCode;       // d_min (m), ln(d_max / d_min), z_min, z_max - z_min
uniform float uEye;       // m
uniform sampler2D uA;
uniform sampler2D uB;
uniform sampler2D uLine;  // the skyline, degrees, one row
uniform sampler2D uNoise;
uniform sampler2D uRows;   // the land's rows of colour, one texel a column, a row a part (nearest)
uniform sampler2D uBroad;  // the same rows blurred along the row (linear)
uniform sampler2D uTrees;  // the tree line: rgb the photographs' luminance times cover, a cover
uniform float uSeed;      // grain
uniform float uFade;      // this draw's opacity (the loop's cross-fade)

uniform vec3 uSunDir;     // east, north, up
uniform vec4 uSun;        // azimuth, apparent altitude, radius (deg), the disc's strength
uniform vec3 uSunCol;     // direct light on the range
uniform vec3 uAmbCol;     // sky light on the range
uniform float uLight[8];  // first light: the eastern horizon (deg) seen from 2100, 2400 ... 3900, 4150 m
uniform float uEast;      // 1 while the sun is in the east
uniform vec3 uSkyTop;
uniform vec3 uSkyHor;
uniform float uTurb;
uniform vec3 uGlowCol;
uniform vec4 uGlow;       // aureole strength and width (deg), wide glow strength and width (deg)
uniform vec3 uArchCol;
uniform vec3 uArch;       // twilight arch: strength, width in bearing (deg), fall in elevation (deg)
uniform vec3 uBeltCol;
uniform vec3 uShadowCol;
uniform vec4 uBelt;       // belt strength, the shadow's top (deg), belt width (deg), shadow strength
uniform vec3 uHazeCol;
uniform vec4 uHaze;       // density per km at the eye, scale height (m), forward gain, veil of the sun's glow
uniform float uRays;      // shafts: 0 none
uniform vec4 uCloud;      // high cover, middle cover, veil, how far the low sun lights the cloud from beneath
uniform vec2 uWind;       // how far down the wind the high cloud and the middle deck have travelled (km)
uniform vec2 uWindDir;    // unit, the way the cloud travels (east, north)
uniform vec3 uCloudLit;
uniform vec3 uCloudDark;
uniform vec3 uCloudRim;
uniform vec4 uLandA;      // how much of the land is the stretch (0 the soft floor .. 1), the land's top (deg), its fade (deg), columns across the canvas
uniform float uRowN;      // texels in a row
uniform vec3 uLandLight;
uniform vec4 uRowsA;      // the row shown, the row coming, how far the change has come (0..1), rows in the texture
uniform vec4 uRowMap;     // how each of the two rows lies along the canvas: up to this share of its width (x; z for the row coming) it shows this share of the row (y; w)
uniform vec4 uLandFx;     // contrast, the length of the trees' shade (px), calm at the bottom (0..1), the up-stretch's row
uniform vec4 uTreesA;     // the band's height (px), its foot below the land's top (px), its strength (0 none), unused
uniform vec3 uTreeLight;  // the light on the tree line (against a low sun the trees are near silhouettes; the land is not)
uniform vec4 uUp;         // the stretch: the sweep's front (in widths of the canvas), the letting go (0..1), held (0..1), seconds
uniform int uPullN;
uniform vec4 uPull[8];    // a pull: x (px), height (px), half width (px), seed
uniform float uPullK[8];  // its opacity
uniform int uCalmN;       // calm rectangles in use
uniform vec4 uCalm[12];   // calm rectangles: x0, y0, x1, y1 (px from the top left)
uniform vec4 uCalmB[12];  // feather (px), strength, ink over the sky dark (1) or light (0), ink over the land dark or light
uniform vec4 uCalmC[12];  // haze (0 none .. 1), how many times further the feather runs sideways, how broken its edge is, the hold on the land (0 none: calm only)
uniform vec4 uCalmD[12];  // what its ink needs of the ground under it: the least luminance a dark ink reads on, the most a light one does; the haze's own feather (px); unused
uniform float uDetail;    // 1 full, 0 the lean path (fewer cloud steps, no shafts)

const float PI = 3.14159265;

float hash12(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

float lineAt(float col){
  col = clamp(col, 0.0, uPanoSize.x - 1.001);
  float i = floor(col);
  float a = texelFetch(uLine, ivec2(int(i), 0), 0).r;
  float b = texelFetch(uLine, ivec2(int(i) + 1, 0), 0).r;
  return mix(a, b, col - i);
}

float airmass(float e){
  e = max(e, 0.0);
  return 1.0 / (sin(radians(e)) + 0.15 * pow(e + 3.885, -1.253));
}

// where a ray meets a shell h km above the eye (km east, north of the eye)
vec2 shell(vec3 v, float h){
  float rs = 6371.0 * max(v.z, 0.0);
  float dist = sqrt(rs * rs + 2.0 * 6371.0 * h + h * h) - rs;
  return dist * v.xy;
}

float firstLight(float z){
  // the sun's upper limb over the eastern horizon as this height sees it
  float t = clamp((z - 2100.0) / 300.0, 0.0, 6.999);
  int i = int(floor(t));
  float hz = i >= 6 ? mix(uLight[6], uLight[7], clamp((z - 3900.0) / 250.0, 0.0, 1.0)) : mix(uLight[i], uLight[i + 1], t - float(i));
  float lit = smoothstep(-0.16, 0.30, uSun.y + uSun.z - hz);
  return mix(1.0, lit, uEast);
}

vec3 skyBase(float bearing, float e, vec3 v, out float glowWide){
  float k = 1.0 - exp(-uTurb * airmass(e));
  vec3 c = mix(uSkyTop, uSkyHor, k);
  float cosg = clamp(dot(v, uSunDir), -1.0, 1.0);
  float g = degrees(acos(cosg));
  float daz = abs(mod(bearing - uSun.x + 540.0, 360.0) - 180.0);
  // the twilight arch on the sun's side, low
  c = mix(c, uArchCol, uArch.x * exp(-daz / uArch.y) * exp(-max(e, 0.0) / uArch.z));
  // the earth's shadow and the belt over it, on the far side
  float anti = exp(-(180.0 - daz) / 75.0);
  float sh = 1.0 - smoothstep(uBelt.y - 1.6, uBelt.y + 1.2, e);
  c = mix(c, uShadowCol, uBelt.w * anti * sh);
  float be = (e - uBelt.y - uBelt.z * 0.7) / uBelt.z;
  c = mix(c, uBeltCol, uBelt.x * anti * exp(-be * be));
  glowWide = uGlow.z * exp(-g / uGlow.w) * (0.45 + 0.55 * k);
  return c;
}

float ridge(float n){ return 1.0 - abs(2.0 * n - 1.0); }

// thin high cloud, drawn along the wind: fields of long soft filaments. 0..1
float cirrus(vec2 p, float cover){
  vec2 q = vec2(dot(p, vec2(uWindDir.y, -uWindDir.x)), dot(p, uWindDir) - uWind.x);   // km across the wind, along it
  float mask = texture(uNoise, q / vec2(130.0, 300.0) + vec2(0.11, 0.57)).a;
  // the filaments run down the wind, bent a little by a slow field (a hooked streak, not a ruled line)
  vec2 w = texture(uNoise, q / vec2(110.0, 260.0) + vec2(0.3, 0.8)).rg - 0.5;
  float qx = q.x + w.x * 13.0;
  float qy = q.y + w.y * 20.0;
  float fib = texture(uNoise, vec2(qx / 26.0, qy / 240.0), -0.5).r;
  float fine = texture(uNoise, vec2(qx / 7.0, qy / 110.0) + 0.37, -0.5).g;
  float hair = texture(uNoise, vec2(qx / 2.1, qy / 52.0) + 0.61).b;
  float body = ridge(fib);
  float d = body * body * 0.50 + fine * 0.36 + hair * 0.14;
  float thr = mix(0.92, 0.40, cover);
  float field = smoothstep(thr, thr + 0.30, mask * 0.80 + d * 0.20);
  return field * (0.22 + 0.78 * smoothstep(0.22, 0.74, d));
}

// the middle deck: fields of cloud in cells, with small detail at their edges. deckField says where the deck has
// cloud at all (x) and how it is pushed about (yz), once per pixel; deckCut is the density of one height's cut through
// it, 0..1 (f is the height in the deck: flat bases, domed tops, so the cells must clear a higher bar the higher the cut).
vec3 deckField(vec2 q, float cover){
  float mask = texture(uNoise, q / vec2(150.0, 230.0) + vec2(0.38, 0.46)).r;
  float thr = mix(0.84, 0.30, cover);
  return vec3(smoothstep(thr, thr + 0.24, mask), texture(uNoise, q / vec2(60.0, 80.0)).ga - 0.5);
}
float deckCut(vec2 q, vec3 fld, float f, out float det){
  float lumps = texture(uNoise, (q + fld.yz * 7.0) / vec2(40.0, 66.0) + vec2(0.2, 0.4)).g;
  float cells = texture(uNoise, (q + fld.yz * 4.0) / vec2(34.0, 50.0), -0.7).b;
  det = texture(uNoise, (q + fld.yz * 2.0) / vec2(6.5, 9.5) + 0.3, -0.6).g;
  float fine = texture(uNoise, q / vec2(1.7, 2.6) + 0.7, -0.4).b;
  float body = lumps * 0.50 + cells * 0.36 + (fld.x - 0.5) * 0.24 + (det - 0.5) * 0.19 + (fine - 0.5) * 0.08;
  float bar = 0.46 + 0.20 * f * f;
  return fld.x * smoothstep(bar, bar + 0.05, body);
}

// the distance (m) of the ground at a column and elevation angle (nearest texel)
float distAt(float cf, float e){
  float rowf = clamp((uPano.z - e) / uPano.w - 0.5, 0.0, uPanoSize.y - 1.0);
  float r = texelFetch(uA, ivec2(int(cf + 0.5), int(rowf + 0.5)), 0).r;
  return uCode.x * exp(r * uCode.y);
}
// distance, height, and whether the ground is a level meadow (1) at a column and elevation angle
vec4 groundAt(float cf, float e){
  float rowf = clamp((uPano.z - e) / uPano.w - 0.5, 0.0, uPanoSize.y - 1.0);
  ivec2 t = ivec2(int(cf + 0.5), int(rowf + 0.5));
  vec3 A = texelFetch(uA, t, 0).rgb;
  vec2 n = texelFetch(uB, t, 0).rg * 2.0 - 1.0;
  float nz = sqrt(max(1.0 - dot(n, n), 0.0004));
  float z = uCode.z + A.g * uCode.w;
  float meadow = (1.0 - smoothstep(2085.0, 2150.0, z)) * smoothstep(0.990, 0.9992, nz);
  return vec4(uCode.x * exp(A.r * uCode.y), z, meadow, 0.0);
}
// a line of far tree crowns: 0..1 along t, about one tree a unit, each where it likes: its own place, width and
// height, a spire or a rounder crown, and here and there none
float crown(float t){
  float i = floor(t);
  float best = 0.0;
  for (int k = -1; k <= 1; k++){
    float j = i + float(k);
    float h1 = fract(sin(j * 127.1 + 3.7) * 43758.5453);
    float h2 = fract(sin(j * 269.5 + 9.2) * 24634.6345);
    float h3 = fract(sin(j * 419.2 + 1.3) * 12414.1231);
    float c = j + 0.5 + (h2 - 0.5) * 0.9;
    float w = 0.22 + 0.62 * h3 * h3;
    float hgt = h1 < 0.14 ? 0.0 : 0.30 + 0.70 * h1 * h1;
    float d = clamp(1.0 - abs(t - c) / w, 0.0, 1.0);
    best = max(best, hgt * pow(d, mix(1.25, 0.55, h3)));
  }
  return best;
}

vec3 shadeTexel(ivec2 t, vec3 v, float veilGlow, float shaft, float treeK, out float ok){
  vec3 A = texelFetch(uA, t, 0).rgb;
  vec3 B = texelFetch(uB, t, 0).rgb;
  ok = step(A.r, 0.9975);
  float d = uCode.x * exp(A.r * uCode.y);
  float z = uCode.z + A.g * uCode.w;
  float open = (A.b * 255.0 - 128.0) / 127.0;
  vec3 n;
  n.xy = B.rg * 2.0 - 1.0;
  n.z = sqrt(max(1.0 - dot(n.xy, n.xy), 0.0004));
  float snow = B.b;

  // what the ground is, from its height and slope
  float grain = texture(uNoise, vec2(float(t.x), float(t.y) * 2.0) / 173.0).g - 0.5;
  float mott = texture(uNoise, vec2(float(t.x), float(t.y) * 0.6) / 37.0).b - 0.5;
  float trees = (1.0 - smoothstep(2620.0, 3120.0, z + grain * 420.0)) * smoothstep(0.50, 0.76, n.z + grain * 0.14);
  float level = (1.0 - smoothstep(2085.0, 2150.0, z)) * smoothstep(0.990, 0.9992, n.z);
  float cliff = 1.0 - smoothstep(0.42, 0.66, n.z);
  float talus = smoothstep(0.66, 0.80, n.z) * (1.0 - smoothstep(0.80, 0.93, n.z));
  vec3 rock = mix(vec3(0.215, 0.222, 0.238), vec3(0.138, 0.142, 0.160), cliff);
  rock = mix(rock, vec3(0.310, 0.305, 0.300), talus * 0.7);
  // gullies and ribs run down a face: a fine grain drawn out along the fall line
  float rib = texture(uNoise, vec2(float(t.x) / 23.0, float(t.y) / 190.0)).b - 0.5;
  float rib2 = texture(uNoise, vec2(float(t.x) / 7.0 + 0.4, float(t.y) / 61.0)).b - 0.5;
  rock *= 1.0 + mott * 0.50 + (rib * 0.55 + rib2 * 0.40) * (0.55 + 0.45 * cliff);
  float canopy = texture(uNoise, vec2(float(t.x), float(t.y) * 1.7) / 11.0).b - 0.5;
  vec3 alb = mix(rock, vec3(0.060, 0.090, 0.066) * (1.0 + mott * 0.6 + canopy * 0.9), max(trees, treeK));
  alb = mix(alb, vec3(0.19, 0.185, 0.12), level * 0.55 * (1.0 - treeK));
  float sn = smoothstep(0.30, 0.62, snow + mott * 0.10);
  alb = mix(alb, vec3(0.86, 0.90, 0.96), sn);

  // light: the sun where it is, the sky from above, hollows darker
  float ndl = dot(n, uSunDir);
  float lit = firstLight(z);
  float sunny = smoothstep(-0.10, 1.0, ndl) * 1.30 * (0.46 + 0.54 * clamp(1.0 + open * 1.8, 0.0, 1.0));
  float ao = clamp(1.0 + open * 0.85, 0.50, 1.22);
  vec3 col = alb * (uSunCol * sunny * lit + uAmbCol * (0.50 + 0.50 * n.z) * ao);

  // air: thinner with height, bluer with distance, brighter toward the sun
  float km = d * 0.001;
  float x = (z - uEye) / uHaze.y;
  float thin = abs(x) < 0.02 ? 1.0 : (1.0 - exp(-x)) / x;
  float tau = uHaze.x * km * clamp(thin, 0.05, 3.0);
  vec3 T = exp(-tau * vec3(0.72, 0.95, 1.30));
  float cosg = clamp(dot(v, uSunDir), -1.0, 1.0);
  float fwd = 1.0 + uHaze.z * (0.35 * cosg + 0.65 * cosg * abs(cosg));
  vec3 air = uHazeCol * fwd;
  col = col * T + air * (1.0 - T);
  // the sun's glow in the air in front of the ground
  col += uGlowCol * veilGlow * uHaze.w * (1.0 - T.g) * mix(1.0, shaft, 0.85);
  return col;
}

// how calm a point is asked to be by a rectangle: 1 inside, easing to 0 over its feather (fx times further sideways;
// wob pushes the edge in and out, never the inside)
float rectK(vec4 r, float feather, float fx, float wob, vec2 p){
  vec2 d = max(max(r.xy - p, p - r.zw), 0.0);
  d.x /= max(fx, 1.0);
  float t = clamp(1.0 - length(d) / max(feather, 1.0), 0.0, 1.0);
  t = clamp(t + wob * 2.6 * t * (1.0 - t), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
// A column's colour: its texel of the row, with a little of its difference from its two neighbours added. The canvas
// is drawn at about half the screen's resolution and shown enlarged, which lets a quarter of each neighbour into a
// one-pixel column; this gives the column back its own colour (k 0: none). The pulled columns take all of uSharp, the
// land half of it (it lies behind photographs and is the calmer of the two).
uniform float uSharp;
vec3 column(int tx, int row, float k){
  vec3 c = texelFetch(uRows, ivec2(tx, row), 0).rgb;
  if (k <= 0.0) return c;
  int last = int(uRowN) - 1;
  vec3 l = texelFetch(uRows, ivec2(max(tx - 1, 0), row), 0).rgb;
  vec3 r = texelFetch(uRows, ivec2(min(tx + 1, last), row), 0).rgb;
  return clamp(c + k * (c - 0.5 * (l + r)), 0.0, 1.0);
}
// where along a row (0..1) a share of the canvas's width shows: the row's first part over the canvas's first part
// (m.y of the row over m.x of the canvas), the rest over the rest; (0.5, 0.5) is the row laid evenly
float along(float u, vec2 m){
  return u < m.x ? u * (m.y / m.x) : m.y + (u - m.x) * ((1.0 - m.y) / (1.0 - m.x));
}
// hold a colour light enough for a dark ink (inkDark 1) or dark enough for a light one, by k
vec3 toInk(vec3 c, float k, float inkDark){
  float L = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float want = mix(min(L, 0.120), max(L, 0.260), inkDark);
  return c * mix(1.0, want / max(L, 0.004), k);
}
// Ground under words (the range's faces, the trees), held only as far as their ink needs. need.x is the least
// luminance the dark ink reads on, need.y the most the light one does. Under a dark ink, what is darker than its
// floor goes into the mist (the sky's own colour there) until it stands just above the floor, the darkest of it at
// the floor itself, still in its own order; what is already light enough is not touched at all, so a range that
// reads as it is stays exactly as it is. Under a light ink, what is lighter than its ceiling is dimmed to it the
// same way. kD and kL feather the two (the lift may lie along the valley; the dimming keeps to the words).
vec3 held(vec3 c, vec3 mist, float kD, float kL, float inkDark, vec2 need){
  const vec3 W = vec3(0.2126, 0.7152, 0.0722);
  const float KEEP = 0.08;
  float L = dot(c, W);
  vec3 a = c;
  if (L < need.x / (1.0 - KEEP)){
    float up = need.x + KEEP * L;
    float m = clamp((up - L) / max(dot(mist, W) - L, 0.001), 0.0, 1.0);
    a = mix(c, mist, m);
    a *= up / max(dot(a, W), 0.004);
  }
  vec3 b = c;
  float lo = need.y * (1.0 - 2.0 * KEEP);
  if (L > lo) b = c * ((lo + (L - lo) * (need.y - lo) / max(0.6 - lo, 0.01)) / L);
  return mix(mix(c, b, kL), mix(c, a, kD), inkDark);
}

void main(){
  vec2 px = gl_FragCoord.xy;
  float yTop = uRes.y - px.y;
  float bearing = uView.x + (px.x / uRes.x - 0.5) * uView.y;
  float e = (uView.z - yTop) / uView.w;
  float ppdH = uRes.x / uView.y;
  float eb = radians(bearing), ee = radians(e);
  vec3 v = vec3(sin(eb) * cos(ee), cos(eb) * cos(ee), sin(ee));
  float dither = ign(px);

  // the skyline at this bearing, and how much of the pixel is ground
  float colf = (bearing - uPano.x) / uPano.y - 0.5;
  float line = lineAt(colf);
  float slope = (lineAt(colf + 0.5) - lineAt(colf - 0.5)) / (uPano.y * ppdH) * uView.w;
  float cover = clamp((line - e) * uView.w / sqrt(1.0 + slope * slope) + 0.5, 0.0, 1.0);

  // the sun on the screen (round: the horizontal scale both ways)
  float sdx = (mod(bearing - uSun.x + 540.0, 360.0) - 180.0) * cos(radians(uSun.y)) * ppdH;
  float sdy = (e - uSun.y) * uView.w;
  float sd = length(vec2(sdx, sdy));
  float rpx = uSun.z * ppdH;

  // shafts: how much of the way from here to the sun stands clear of the skyline
  float shaft = 1.0;
  if (uRays > 0.001 && uDetail > 0.5){
    float acc = 0.0, wsum = 0.0;
    float db = mod(uSun.x - bearing + 540.0, 360.0) - 180.0;
    float de = uSun.y - e;
    for (int i = 0; i < 22; i++){
      float t = (float(i) + dither) / 22.0;
      float bb = bearing + db * t;
      float e2 = e + de * t;
      float l = lineAt((bb - uPano.x) / uPano.y - 0.5);
      float wgt = 0.35 + t;
      acc += wgt * clamp((e2 - l) * 6.0 + 0.5, 0.0, 1.0);
      wsum += wgt;
    }
    shaft = mix(1.0, acc / wsum, uRays);
  }

  // ---- sky
  vec3 col = vec3(0.0);
  float glowWide;
  vec3 sky = skyBase(bearing, e, v, glowWide);
  float aureole = uGlow.x * exp(-sd / (uGlow.y * ppdH));
  if (cover < 0.999){
    float cloudT = 1.0;
    vec3 skyc = sky;
    if (e > -0.3){
      vec3 vv = vec3(v.xy, max(v.z, 0.004));
      float k = 1.0 - exp(-uTurb * airmass(e));
      float cosg = clamp(dot(v, uSunDir), -1.0, 1.0);
      float toward = pow(max(cosg, 0.0), 6.0);
      // high cloud, behind everything
      if (uCloud.x > 0.004){
        vec2 p = shell(vv, 8.6);
        float reach = length(p);
        float dn = cirrus(p, uCloud.x) * 0.66;
        dn = max(dn, uCloud.z);
        dn *= 1.0 - smoothstep(240.0, 400.0, reach) * 0.8;
        vec3 cc = uCloudLit * (0.94 + 0.5 * toward) + uCloudRim * toward * 0.6;
        cc = mix(cc, uSkyHor, 0.70 * (1.0 - exp(-reach / 230.0)));
        skyc = mix(skyc, cc, dn);
        cloudT *= 1.0 - dn * 0.35;
      }
      // the middle deck, marched through its thickness
      if (uCloud.y > 0.004){
        float tau = 0.0, firstH = 0.0, firstD = 0.0, wsum = 0.0;
        int steps = uDetail > 0.5 ? 7 : 4;
        float pathKm = 0.32 / max(vv.z, 0.045);
        vec2 across = vec2(uWindDir.y, -uWindDir.x);
        vec2 p0 = shell(vv, 4.25);
        float reach = length(p0);
        vec3 fld = deckField(vec2(dot(p0, across), dot(p0, uWindDir) - uWind.y), uCloud.y);
        if (fld.x > 0.002){
          for (int i = 0; i < 7; i++){
            if (i >= steps) break;
            float f = (float(i) + dither) / float(steps);
            vec2 p = shell(vv, 4.1 + 0.32 * f);
            float det;
            float dn = deckCut(vec2(dot(p, across), dot(p, uWindDir) - uWind.y), fld, f, det);
            float dt = dn * pathKm / float(steps) * 2.4;
            float wgt = dt * exp(-tau);
            firstH += f * wgt;
            firstD += det * wgt;
            wsum += wgt;
            tau += dt;
          }
        }
        float a = (1.0 - exp(-tau)) * 0.94;
        float hgt = wsum > 0.0001 ? firstH / wsum : 0.0;
        float rough = wsum > 0.0001 ? firstD / wsum : 0.5;
        float thinness = exp(-tau * 0.75);
        // toward the sun a cloud is dark where it is thick and bright at its thin edges; away from it, lit on its
        // tops and where it bulges, grey beneath
        float back = smoothstep(-0.1, 0.95, cosg);
        float lightK = mix(0.30 + 0.22 * thinness + 0.42 * hgt + 0.55 * (rough - 0.4), 0.05 + 0.86 * thinness * thinness + 0.25 * (rough - 0.5), back);
        // a sun at the horizon lights the bases themselves
        lightK = mix(lightK, 0.50 + 0.30 * thinness + 0.45 * (rough - 0.4) + 0.15 * (1.0 - hgt), uCloud.w);
        vec3 cc = mix(uCloudDark, uCloudLit, clamp(lightK, 0.0, 1.0));
        cc += uCloudRim * (toward * (0.2 + 1.2 * thinness) + 0.30 * (1.0 - hgt) * uArch.x * thinness);
        cc = mix(cc, mix(uSkyHor, sky, 0.35), 0.80 * (1.0 - exp(-reach / 95.0)));
        skyc = mix(skyc, cc, a);
        cloudT *= 1.0 - a;
      }
    }
    // the sun: its glow in the air, shafted by the range; its disc behind the cloud
    skyc += uGlowCol * (glowWide * mix(1.0, shaft, 0.8) + aureole * (0.45 + 0.55 * cloudT) * mix(1.0, shaft, 0.5));
    float disc = 1.0 - smoothstep(rpx - 0.9, rpx + 0.9, sd);
    float limb = 0.75 + 0.25 * sqrt(max(1.0 - (sd * sd) / (rpx * rpx), 0.0));
    float burn = disc * limb * 5.0 + exp(-(sd * sd) / (rpx * rpx * 3.2)) * 0.9 + exp(-sd / (rpx * 3.4)) * 0.42;
    skyc += mix(uGlowCol, vec3(1.0, 0.96, 0.86), 0.6) * uSun.w * burn * (0.30 + 0.70 * cloudT);
    col = skyc;
  }

  // calm and haze: where text stands on the scene
  vec2 pTop = vec2(px.x, yTop);
  float sc = uRes.y / 1200.0;                                // lengths are given for a 1,200 px canvas
  float landTop = uView.z - uLandA.y * uView.w;              // px from the top
  float calm = 0.0, hz = 0.0, hzV = 0.0, holdL = 0.0, fray = 0.0, treeA = 0.0;
  float inkS = 0.0, inkL = 0.0, inkH = 0.0, wAll = 0.0, wH = 0.0, needV = 0.0, wV = 0.0;
  vec2 needH = vec2(0.0);
  // the valley: the tree line's own height, from a little above its crowns to its feet
  float bandTop = landTop - uTreesA.x * 0.92, bandBot = landTop + uTreesA.y;
  if (uCalmN > 0){
    // a slow field fixed in the scene: the mist's edge is the scene's, not the text's
    float mn = texture(uNoise, pTop / (vec2(1500.0, 620.0) * sc) + vec2(0.23, 0.71)).r
             + 0.5 * (texture(uNoise, pTop / (vec2(520.0, 230.0) * sc) + vec2(0.61, 0.17)).g - 0.5)
             + 0.4 * (texture(uNoise, pTop / (vec2(210.0, 74.0) * sc) + vec2(0.37, 0.53)).b - 0.5);
    for (int i = 0; i < 12; i++){
      if (i >= uCalmN) break;
      vec4 b = uCalmB[i];
      if (b.y > 0.0){
        vec4 r = uCalm[i];
        vec4 c = uCalmC[i];
        float k = rectK(r, b.x, c.y, c.z * (mn - 0.5), pTop) * b.y;
        calm = max(calm, k);
        holdL = max(holdL, k * c.w);
        // (the nearest rectangle's ink all but decides it: no ink is diluted under another's feather)
        float w = k * k * k;
        inkS += w * b.z; inkL += w * b.w; wAll += w;
        if (c.x > 0.0){
          // (the haze keeps to the words more closely than the calm does)
          float kh = rectK(r, min(b.x, uCalmD[i].z), c.y, c.z * (mn - 0.5), pTop) * b.y;
          hz = max(hz, kh * c.x);
          // words in the tree line: the haze is the valley's, the band's whole height for as far as the words run
          // and a little beyond (how much of it, by how much of the words' height lies in the band)
          float inBand = clamp((min(r.w, bandBot) - max(r.y, bandTop)) / max(min(r.w - r.y, bandBot - bandTop), 1.0), 0.0, 1.0);
          // (only under a dark ink: its trees are lifted; a light ink's are dark enough as they stand)
          float kv = rectK(vec4(r.x, -1.0e5, r.z, 1.0e5), b.x * 3.0, 1.0, c.z * (mn - 0.5), pTop) * b.y * smoothstep(0.0, 0.7, inBand) * b.z;
          hzV = max(hzV, kv * c.x);
          float wv = kv * kv * kv;
          needV += wv * uCalmD[i].x; wV += wv;
          float w2 = kh * kh * kh;
          inkH += w2 * b.z; needH += w2 * uCalmD[i].xy; wH += w2;
        }
        // the stretch leaves the sky clear where text stands on it (a rectangle that reaches into the sky)
        fray = max(fray, step(r.y, landTop - 20.0 * sc) * rectK(vec4(r.x, -1.0e5, r.z, 1.0e5), b.x, 1.0, 0.0, pTop) * b.y);
      }
    }
  }
  float inkSkyDark = inkS / max(wAll, 0.0001);
  float inkLandDark = inkL / max(wAll, 0.0001);
  float inkHoldDark = inkH / max(wH, 1.0e-6);
  vec2 inkNeed = needH / max(wH, 1.0e-6);
  float valleyNeed = needV / max(wV, 1.0e-6);
  // the mist's colour: the sky's own at this height (below the horizon, the horizon's), with the sun's wide glow in it
  vec3 mist = sky + uGlowCol * glowWide * 0.5;
  // the valley's haze lies in the tree line: it eases away above the crowns and below the trees' feet
  hzV *= smoothstep(bandTop - 34.0 * sc, bandTop + 6.0 * sc, yTop) * (1.0 - smoothstep(bandBot - 2.0 * sc, bandBot + 26.0 * sc, yTop));
  // (and it is not laid over words that wear a light ink there)
  hzV *= 1.0 - hz * (1.0 - inkHoldDark);

  // ---- the range
  float veil = glowWide + aureole * 0.5;
  if (cover > 0.001){
    float cf = clamp(colf, 0.0, uPanoSize.x - 1.001);
    vec3 g = vec3(0.0);
    float nearK = 0.0;
    // near wooded ground carries trees: two looks across the pixel where there are any, so their tips are not stepped
    float probe = distAt(cf, e - 0.24);
    int looks = (probe < 12500.0 && e < 2.0 && uDetail > 0.5) ? 2 : 1;
    for (int s = 0; s < 2; s++){
      if (s >= looks) break;
      float off = looks == 2 ? (float(s) - 0.5) * 0.5 : 0.0;
      float cfs = clamp(cf + off / (uPano.y * ppdH), 0.0, uPanoSize.x - 1.001);
      float es = e;
      float treeK = 0.0;
      if (probe < 12500.0 && e < 2.0){
        float reach = min(degrees(atan(18.0 / probe)), 0.24) * (1.0 - smoothstep(7500.0, 12500.0, probe));
        float spacing = max(7.0, probe * 0.0011);
        float tc = radians(uPano.x + (cfs + 0.5) * uPano.y) * probe / spacing;
        float lift = reach * (0.28 + 0.72 * max(crown(tc), 0.8 * crown(tc * 0.618 + 17.3)));
        vec4 g2 = groundAt(cfs, e - lift);
        // g2: distance, height, how level
        if (g2.x < 12500.0 && g2.z < 0.5){
          es = e - lift;
          treeK = 1.0 - smoothstep(9000.0, 12500.0, g2.x);
        }
      }
      float rowf = clamp((uPano.z - es) / uPano.w - 0.5, 0.0, uPanoSize.y - 1.001);
      ivec2 t0 = ivec2(int(floor(cfs)), int(floor(rowf)));
      vec2 f = vec2(cfs - floor(cfs), rowf - floor(rowf));
      float o00, o10, o01, o11;
      vec3 c00 = shadeTexel(t0, v, veil, shaft, treeK, o00);
      vec3 c10 = shadeTexel(t0 + ivec2(1, 0), v, veil, shaft, treeK, o10);
      vec3 c01 = shadeTexel(t0 + ivec2(0, 1), v, veil, shaft, treeK, o01);
      vec3 c11 = shadeTexel(t0 + ivec2(1, 1), v, veil, shaft, treeK, o11);
      float w00 = (1.0 - f.x) * (1.0 - f.y) * o00, w10 = f.x * (1.0 - f.y) * o10;
      float w01 = (1.0 - f.x) * f.y * o01, w11 = f.x * f.y * o11;
      float ws = w00 + w10 + w01 + w11;
      g += ws > 0.0001 ? (c00 * w00 + c10 * w10 + c01 * w01 + c11 * w11) / ws : sky;
      nearK += 1.0 - smoothstep(1500.0, 3600.0, distAt(cfs, es));
    }
    g /= float(looks);
    nearK /= float(looks);

    // the land: everything nearer than the river benches, and everything below the range's foot
    float edge = uLandA.y + (texture(uNoise, vec2(px.x / uRes.x * 2.3, 0.37)).g - 0.5) * 0.30;
    float landK = max(1.0 - smoothstep(edge - uLandA.z, edge, e), nearK * (1.0 - smoothstep(0.2, 0.6, e)));
    if (landK > 0.0 && uLandA.x < 0.999){
      float u = px.x / uRes.x;
      float depth = clamp((yTop - uView.z) / max(uRes.y - uView.z, 1.0), 0.0, 1.0);
      // a soft floor: sage, dry grass and rabbitbrush gold, out of focus, darker at its far edge
      float n1 = texture(uNoise, vec2(u * 0.9 + 0.13, pow(depth, 0.55) * 0.42 + 0.31)).r;
      float n2 = texture(uNoise, vec2(u * 1.7 + 0.41, pow(depth, 0.55) * 0.60 + 0.77)).a;
      float n3 = texture(uNoise, vec2(u * 4.3, pow(depth, 0.5) * 1.3)).g;
      vec3 sage = vec3(0.245, 0.215, 0.150);
      vec3 grass = vec3(0.262, 0.255, 0.105);
      vec3 gold = vec3(0.520, 0.360, 0.040);
      vec3 dark = vec3(0.060, 0.075, 0.045);
      vec3 land = mix(sage, grass, smoothstep(0.35, 0.65, n1));
      land = mix(land, gold, smoothstep(0.56, 0.74, n2) * 0.55 * smoothstep(0.05, 0.4, depth));
      land *= 0.86 + 0.28 * n3;
      land = mix(land, dark, exp(-depth * 9.0) * 0.55);
      land *= 1.0 - 0.30 * depth * depth;
      land *= uLandLight;
      land += uGlowCol * veil * 0.10 * mix(1.0, shaft, 0.8);
      if (holdL > 0.001) land = toInk(land, holdL, inkLandDark);
      g = mix(g, land, landK);
    }
    // haze: the faces go into the air in front of them, as far as the words' ink needs and no further
    if (hz > 0.001) g = held(g, mist, hz, hz, inkHoldDark, inkNeed);
    if (hzV > 0.001) g = held(g, mist, hzV, 0.0, 1.0, vec2(valleyNeed, 1.0));
    col = mix(col, g, cover);
  }

  // ---- the stretch: the pulled columns, the tree line, the stretched land
  float cu = px.x / uRes.x;
  float ctex = min(floor(cu * uLandA.w), uLandA.w - 1.0);   // this pixel's column
  float cmid = (ctex + 0.5) / uLandA.w;                      // its middle, 0..1 across
  int tx = int(cmid * uRowN);                                // its texel in a row: one real pixel of the photograph
  float yUp = landTop - yTop;                                // px above the land's top
  float landShown = 0.0;

  // the pulled columns
  if ((uUp.x > -0.5 || uUp.z > 0.0 || uPullN > 0) && yUp > -40.0 * sc){
    float h1 = hash12(vec2(ctex, 3.0)), h2 = hash12(vec2(ctex, 17.0)), h3 = hash12(vec2(ctex, 41.0));
    float top = 0.0;
    float topK = 1.0;
    float frontK = 1.0;
    // the replay's sweep (each column rises as the front passes it, a few late; then each lets go in its own time)
    // and the held stretch
    float late = h3 < 0.10 ? h2 * h2 * 0.45 : 0.0;
    float a = clamp((uUp.x - cmid - h2 * 0.05 - late) / 0.085, 0.0, 1.0);
    a = 1.0 - (1.0 - a) * (1.0 - a) * (1.0 - a);
    float b = clamp((uUp.y - h1 * 0.55) / 0.45, 0.0, 1.0);
    b = b * b * (3.0 - 2.0 * b);
    float amount = max(a * (1.0 - b), clamp(uUp.z * 1.3 - h2 * 0.3, 0.0, 1.0));
    // the stretch leaves the sky clear where text stands on it (a calm rectangle that reaches into the sky): the
    // curtain frays toward it, column by column, and none rises behind the words
    amount *= step(hash12(vec2(ctex, 23.0)), 1.0 - 1.12 * fray);
    if (amount > 0.0){
      // nearly every column runs off the top of the frame; a few stop on the range's faces
      float lineC = lineAt((uView.x + (cmid - 0.5) * uView.y - uPano.x) / uPano.y - 0.5);
      float h4 = hash12(vec2(ctex, 57.0));
      float breath = 1.0 + 0.05 * sin(uUp.w * 1.1 + h3 * 6.2831);
      float low = max(lineC, 0.5) * uView.w * (0.25 + 0.65 * h2) * breath;
      top = mix(low, landTop * 1.3 + 60.0, step(h1, 0.95)) * amount;
      // the columns stand in front of the range's foot and go behind its faces higher up (as the trees stand in
      // front of the columns in the photograph); one in eight stays in front all the way, so the peaks show
      // between the columns, whole
      frontK = mix(1.0, step(h4, 0.125), smoothstep(0.07, 0.40, e / max(line, 0.3)) * cover);
    }
    // the pulls
    for (int i = 0; i < 8; i++){
      if (i >= uPullN) break;
      vec4 P = uPull[i];
      float d = (cmid * uRes.x - P.x) / P.z;
      float dd = d * d;
      if (dd < 5.0 && P.y > 0.0){
        float r1 = hash12(vec2(ctex, P.w)), r2 = hash12(vec2(ctex, P.w + 7.3));
        // close at the middle, strays further out; each column its own height
        float t = step(r1, exp(-dd * 1.5) * 1.25) * P.y * (0.40 + 0.60 * r2) * (1.0 - 0.42 * min(dd, 1.0));
        if (t > top){ top = t; topK = uPullK[i]; frontK = 1.0; }
      }
    }
    if (top > 0.5){
      float soft = (4.0 + 0.30 * top * h3 * h3) * 1.0 + 3.0 * sc;
      float ua = (1.0 - smoothstep(top - soft, top, yUp)) * topK * frontK;
      if (ua > 0.001){
        vec3 uc = column(tx, int(uLandFx.w), uSharp);
        uc = pow(uc, vec3(2.2)) * uLandLight;
        if (calm > 0.001){
          vec3 ub = pow(texture(uBroad, vec2(cu, (uLandFx.w + 0.5) / uRowsA.w)).rgb, vec3(2.2)) * uLandLight;
          uc = toInk(mix(uc, ub, 0.35 * calm), calm, inkSkyDark);
          ua *= 1.0 - 0.30 * calm;
        }
        col = mix(col, uc, ua);
      }
    }
  }

  // the tree line, in front of the pulled columns
  if (uTreesA.z > 0.0){
    float ty = (landTop + uTreesA.y - yTop) / uTreesA.x;   // 0 at the trees' feet, 1 at the band's top
    if (ty > -0.14 && ty < 1.0){
      vec4 t = texture(uTrees, vec2(cu, 1.0 - max(ty, 0.012)));
      // (below their feet they go into the ground over a few pixels, never a cut)
      t *= smoothstep(-0.14, -0.01, ty);
      float ta = t.a;
      if (ta > 0.003){
        float L = pow(t.r / ta, 2.2);
        // dark blue-green in the shade, yellow-green where the photograph's sun is on the crowns
        vec3 tree = L * mix(vec3(0.60, 0.92, 0.62), vec3(1.10, 1.0, 0.36), smoothstep(0.015, 0.20, L));
        tree *= uTreeLight;
        // a little air in front of them
        vec3 T = exp(-uHaze.x * 0.3 * vec3(0.72, 0.95, 1.30));
        float cosg = clamp(dot(v, uSunDir), -1.0, 1.0);
        tree = tree * T + uHazeCol * (1.0 + uHaze.z * (0.35 * cosg + 0.65 * cosg * abs(cosg))) * (1.0 - T);
        tree += uGlowCol * veil * uHaze.w * (1.0 - T.g) * mix(1.0, shaft, 0.85);
        // haze: the mist lies in front of the trees (as far as the words' ink needs)
        if (hz > 0.001) tree = held(tree, mist, hz, hz, inkHoldDark, inkNeed);
        if (hzV > 0.001) tree = held(tree, mist, hzV, 0.0, 1.0, vec2(valleyNeed, 1.0));
        treeA = ta * uTreesA.z;
        col = mix(col, tree, treeA);
      }
    }
  }

  // the stretched land
  if (uLandA.x > 0.001 && yUp < 60.0 * sc){
    float g1 = hash12(vec2(ctex, 71.0)), g2 = hash12(vec2(ctex, 89.0));
    float wob = texture(uNoise, vec2(cu * 2.7, 0.61)).g - 0.5;
    // each column begins at its own height (a few well up among the trees) and comes in over its own length: most at
    // once, some slowly
    float start = landTop + ((g1 - 0.5) * 14.0 - 26.0 * pow(g1, 9.0) + wob * 26.0) * sc;
    float k = smoothstep(start, start + (g2 < 0.62 ? 1.5 : 6.0 + 60.0 * (g2 - 0.62)) * sc, yTop);
    if (k > 0.0){
      float tcol = clamp(uRowsA.z * 1.4 - g2 * 0.4, 0.0, 1.0);   // a change of part: each column in its own moment
      float ks = uSharp * 0.5;
      int txA = int(along(cmid, uRowMap.xy) * uRowN), txB = int(along(cmid, uRowMap.zw) * uRowN);
      vec3 sharp = tcol <= 0.0 ? column(txA, int(uRowsA.x), ks) : mix(column(txA, int(uRowsA.x), ks), column(txB, int(uRowsA.y), ks), tcol);
      vec3 broad = mix(texture(uBroad, vec2(along(cu, uRowMap.xy), (uRowsA.x + 0.5) / uRowsA.w)).rgb, texture(uBroad, vec2(along(cu, uRowMap.zw), (uRowsA.y + 0.5) / uRowsA.w)).rgb, uRowsA.z);
      sharp = pow(sharp, vec3(2.2));
      broad = pow(broad, vec3(2.2));
      float depth = clamp((yTop - landTop) / max(uRes.y - landTop, 1.0), 0.0, 1.0);
      // calmer toward the bottom; more contrast under a low sun, a little less at midday
      vec3 land = mix(sharp, broad, uLandFx.z * smoothstep(0.12, 1.0, depth));
      land = max(mix(broad, land, uLandFx.x), 0.0);
      // the trees' shade lies on the top of the land, longer late in the day
      land *= 1.0 - 0.50 * exp(-max(yTop - start, 0.0) / max(uLandFx.y * sc, 1.0));
      vec3 lit = uLandLight;
      land *= lit;
      land += uGlowCol * veil * 0.10 * mix(1.0, shaft, 0.8);
      // calm: the columns stay columns, with less of their contrast (under words that lie on them, most of it gone);
      // only where a rectangle asks for a hold is any column made lighter or darker than it is
      if (calm > 0.001){
        land = mix(land, broad * lit, min(0.34 * calm + 0.50 * hz, 0.84));
        if (holdL > 0.001) land = toInk(land, holdL, inkLandDark);
      }
      landShown = k * uLandA.x;
      col = mix(col, land, landShown);
    }
  }

  // a soft shoulder, display coding, dither and grain
  vec3 hi = max(col - 0.82, 0.0);
  col = min(col, 0.82) + 0.18 * (1.0 - exp(-hi / 0.18));
  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  // an unpatterned dither (two hashes: a triangular spread) and a trace of grain
  float gr = hash12(px + uSeed) + hash12(px * 1.37 + uSeed + 11.0) - 1.0;
  col += gr * (1.0 / 255.0 + 0.0035 + 0.0045 * landShown * (1.0 - calm));
  o = vec4(col, uFade);
}`;

// ---- the fine path: the range as a room's fixed host, at the screen's own pixels (_wyoming-range.ts, `fine`) ---------
//
// Three programs instead of one, because at the screen's own pixels the one full-frame pass would cost four times
// what it did:
//   FINE_FORMS_FS   once: the high cloud's forms (a tile of clumps drawn out into streaks), baked from the noise so a
//                   frame needs two lookups of it;
//   FINE_DECK_FS    every frame there is a middle deck, at a quarter of the canvas's resolution: the deck marched
//                   through its thickness as the first path marches it (its bodies are soft; the frame gives their
//                   edges back the screen's own pixels);
//   FINE_GROUND_FS  once per instant (the module keeps two instants and blends between them as the clock runs): the
//                   range's faces, the valley floor's far edge and the tree line, in a band of the canvas, display
//                   coded, colour times cover with cover in alpha;
//   FINE_FS         every frame: the sky, the cloud and the sun, and the band laid over them.
//
// What is the record and what is drawing, in the ground pass. The record (pipeline/wyoming_range.py fine: USGS 3DEP,
// about 10 m posts, 2.3 device pixels apart at the Grand Teton; OpenStreetMap's glaciers): where every face stands
// and how far, its slope and aspect, where a near ridge ends against a far face, the hollows and the spurs down to
// about 70 m, the mapped ice. The sun's direction is computed for the instant. Drawn, and anchored to the ground in
// space so that none of it moves with the window or the clock: below the posts, ribs and gullies that run down each
// face's own fall line (the contour's direction is the record's normal's; their forms are noise), lit as relief by
// the same sun; the rock's banding; the mottle of talus; the crowns of the forest and its ragged upper edge; the
// ragged edge of the snow (the record gives where snow can lie to about a post; the edge is drawn inside that).
const FINE_HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
out vec4 o;
uniform vec2 uRes;
uniform vec4 uView;       // yaw, hfov (deg), the horizon's y from the top (px), px per true degree of elevation
uniform vec4 uPano;       // bearing_from, step_deg, angle_to, angle_step_deg
uniform vec2 uPanoSize;
uniform vec4 uBand;       // the band's top (px from the canvas's top), its height (px), the land's top (deg), the floor: 1 drawn, 0 none
uniform sampler2D uLine;  // the skyline, degrees, one row
uniform sampler2D uNoise;
uniform float uSeed;
uniform vec3 uSunDir;
uniform vec4 uSun;
uniform vec3 uSunCol;
uniform vec3 uAmbCol;
uniform float uLight[8];
uniform float uEast;
uniform vec3 uSkyTop;
uniform vec3 uSkyHor;
uniform float uTurb;
uniform vec3 uGlowCol;
uniform vec4 uGlow;
uniform vec3 uArchCol;
uniform vec3 uArch;
uniform vec3 uBeltCol;
uniform vec3 uShadowCol;
uniform vec4 uBelt;
uniform vec3 uHazeCol;
uniform vec4 uHaze;
uniform float uRays;
const float PI = 3.14159265;

float hash12(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float lineAt(float col){
  col = clamp(col, 0.0, uPanoSize.x - 1.001);
  float i = floor(col);
  float a = texelFetch(uLine, ivec2(int(i), 0), 0).r;
  float b = texelFetch(uLine, ivec2(int(i) + 1, 0), 0).r;
  return mix(a, b, col - i);
}
float airmass(float e){
  e = max(e, 0.0);
  return 1.0 / (sin(radians(e)) + 0.15 * pow(e + 3.885, -1.253));
}
vec3 skyBase(float bearing, float e, vec3 v, out float glowWide){
  float k = 1.0 - exp(-uTurb * airmass(e));
  vec3 c = mix(uSkyTop, uSkyHor, k);
  float cosg = clamp(dot(v, uSunDir), -1.0, 1.0);
  float g = degrees(acos(cosg));
  float daz = abs(mod(bearing - uSun.x + 540.0, 360.0) - 180.0);
  c = mix(c, uArchCol, uArch.x * exp(-daz / uArch.y) * exp(-max(e, 0.0) / uArch.z));
  float anti = exp(-(180.0 - daz) / 75.0);
  float sh = 1.0 - smoothstep(uBelt.y - 1.6, uBelt.y + 1.2, e);
  c = mix(c, uShadowCol, uBelt.w * anti * sh);
  float be = (e - uBelt.y - uBelt.z * 0.7) / uBelt.z;
  c = mix(c, uBeltCol, uBelt.x * anti * exp(-be * be));
  glowWide = uGlow.z * exp(-g / uGlow.w) * (0.45 + 0.55 * k);
  return c;
}
// shafts: how much of the way from here to the sun stands clear of the skyline
float shaftAt(float bearing, float e, float dither){
  if (uRays <= 0.001) return 1.0;
  float acc = 0.0, wsum = 0.0;
  float db = mod(uSun.x - bearing + 540.0, 360.0) - 180.0;
  float de = uSun.y - e;
  for (int i = 0; i < 22; i++){
    float t = (float(i) + dither) / 22.0;
    float l = lineAt((bearing + db * t - uPano.x) / uPano.y - 0.5);
    float wgt = 0.35 + t;
    acc += wgt * clamp((e + de * t - l) * 6.0 + 0.5, 0.0, 1.0);
    wsum += wgt;
  }
  return mix(1.0, acc / wsum, uRays);
}
// the soft shoulder and the display's coding
vec3 tone(vec3 c){
  vec3 hi = max(c - 0.82, 0.0);
  c = min(c, 0.82) + 0.18 * (1.0 - exp(-hi / 0.18));
  return pow(max(c, 0.0), vec3(1.0 / 2.2));
}
// the valley floor's far edge: at and below it the flat (1), above it the range's own foot (0); a soft line, a little uneven
float floorK(float x, float e){
  float edge = uBand.z + (textureLod(uNoise, vec2(x / uRes.x * 2.3, 0.37), 0.0).g - 0.5) * 0.10;
  return 1.0 - smoothstep(edge - 0.07, edge, e);
}
`;

// The cloud's forms, baked once into a tile (it repeats; the frame lays a slow field over it so the repeat is not seen).
//   r  high cloud: clumps drawn out along a turning flow into streaks, and the streaks into hair
//   g  fine billows, for the edges of the middle deck
export const FINE_FORMS_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
out vec4 o;
uniform sampler2D uNoise;
uniform vec2 uSize;
float billow(float n){ return abs(2.0 * n - 1.0); }
// the way the high cloud's streaks run: down the wind (the tile's y), turned by a slow field
vec2 flow(vec2 p){
  vec2 c = textureLod(uNoise, p * 2.0 + 0.4, 2.5).ga - 0.5;
  return normalize(vec2(c.x * 2.2, 1.0));
}
// where the streaks begin: clumps, and smaller tufts in them
float source(vec2 p){
  float a = textureLod(uNoise, p * 2.0 + vec2(0.13, 0.71), 1.5).r;
  float b = textureLod(uNoise, p * 7.0 + vec2(0.57, 0.29), 1.0).g;
  return smoothstep(0.45, 0.72, a * 0.62 + b * 0.38);
}
void main(){
  vec2 uv = gl_FragCoord.xy / uSize;
  // high cloud: each clump is drawn out along the flow into a streak, and the streak is hair: fine noise drawn out
  // along the same path
  vec2 p = uv;
  float acc = 0.0, wsum = 0.0, hair = 0.0, hsum = 0.0;
  for (int i = 0; i < 32; i++){
    float s = (float(i) + 0.5) / 32.0;
    float w = exp(-s * 1.8);
    acc += source(p) * w;
    wsum += w;
    if (i < 12){
      float hw = 1.0 - float(i) / 12.0;
      // (each lookup at the level that this tile's texels can hold: nothing finer is baked in as grain)
      hair += (textureLod(uNoise, p * 17.0 + 0.3, 2.2).b * 0.6 + textureLod(uNoise, p * 37.0 + 0.6, 3.3).g * 0.4) * hw;
      hsum += hw;
    }
    p += flow(p) * (0.30 / 32.0);
  }
  float body = clamp(acc / wsum * 2.3, 0.0, 1.0);
  float strand = smoothstep(0.40, 0.60, hair / hsum);
  float high = body * (0.55 + 0.45 * strand);
  // fine billows, for the edges of the middle deck at the screen's own pixels
  float fine = billow(textureLod(uNoise, uv * 41.0 + 0.7, 3.5).b) * 0.6 + billow(textureLod(uNoise, uv * 13.0 + 0.15, 1.8).g) * 0.4;
  o = vec4(clamp(high, 0.0, 1.0), clamp(fine * 2.6, 0.0, 1.0), 0.0, 1.0);
}`;

export const FINE_GROUND_FS = FINE_HEAD + `
uniform vec3 uCode;       // d_min (m), ln(d_max / d_min), (1 - k) / (2 R): what curvature and refraction take from a height
uniform float uEye;       // m
uniform sampler2D uA;     // rg distance (16 bits, log), b openness
uniform sampler2D uB;     // rg normal (east, north), b snow
uniform sampler2D uTrees; // the tree line: the photographs' own colour times cover, a cover
uniform vec4 uTreesA;     // the band's height (px), its foot below the land's top (px), its strength (0 none), sharpness of its lookup
uniform vec3 uLandLight;
uniform vec3 uTreeLight;
uniform vec3 uFloor;      // the flat's far colour, linear, before its light

float firstLight(float z){
  float t = clamp((z - 2100.0) / 300.0, 0.0, 6.999);
  int i = int(floor(t));
  float hz = i >= 6 ? mix(uLight[6], uLight[7], clamp((z - 3900.0) / 250.0, 0.0, 1.0)) : mix(uLight[i], uLight[i + 1], t - float(i));
  float lit = smoothstep(-0.16, 0.30, uSun.y + uSun.z - hz);
  return mix(1.0, lit, uEast);
}
// a texel of the record: its distance (m; below 0: sky), and its normal's east and north, its openness, its snow
void texel(ivec2 t, out float d, out vec4 q){
  t = clamp(t, ivec2(0), ivec2(uPanoSize) - 1);
  vec3 A = texelFetch(uA, t, 0).rgb;
  vec3 B = texelFetch(uB, t, 0).rgb;
  float c = floor(A.r * 255.0 + 0.5) * 256.0 + floor(A.g * 255.0 + 0.5);
  d = c > 65534.5 ? -1.0 : uCode.x * exp(c / 65535.0 * uCode.y);
  q = vec4(B.rg * 2.0 - 1.0, (A.b * 255.0 - 128.0) / 127.0, B.b);
}
// noise fixed to the ground: uv in tiles, tileM the tile's length on the ground, foot the pixel's (m)
vec4 gn(vec2 uv, float tileM, float foot, float bias){
  return textureLod(uNoise, uv, max(log2(foot * 512.0 / tileM) + bias, 0.0));
}
float ridge(float n){ return 1.0 - abs(2.0 * n - 1.0); }

// The drawn relief at a place along a face's contour (c, m) and a height (z, m): x buttress and couloir (about 120 m
// across the fall line), y rib and gully (about 40 m), z crack and runnel (down to the pixel), each about -0.3..0.3
// and drawn out six to ten times as long down the fall line; w blocks and pockets, as wide as they are high (the
// face's own grain, in its own plane); sl its slope across the fall line (m per m).
const float RELIEF1 = 200.0, RELIEF2 = 74.0;
vec4 relief(float c, float z, vec2 off, float foot, out float sl){
  const float T1 = 1500.0, T2 = 520.0, T3 = 300.0;
  const float D1 = 9.0, D2 = 4.0;
  float a0 = gn(vec2((c - D1) / T1, z / (T1 * 6.0)) + off, T1, foot, 2.0).b;
  float a1 = gn(vec2((c + D1) / T1, z / (T1 * 6.0)) + off, T1, foot, 2.0).b;
  float b0 = gn(vec2((c - D2) / T2, z / (T2 * 8.0)) + off + 0.31, T2, foot, 1.2).b;
  float b1 = gn(vec2((c + D2) / T2, z / (T2 * 8.0)) + off + 0.31, T2, foot, 1.2).b;
  float k = gn(vec2(c / T3, z / (T3 * 10.0)) + off + 0.5, T3, foot, 0.4).g;
  float g = gn(vec2(c, z) / 400.0 + off + 0.77, 400.0, foot, 0.0).a;
  sl = RELIEF1 * (a1 - a0) / (2.0 * D1) + RELIEF2 * (b1 - b0) / (2.0 * D2);
  return vec4(0.5 * (a0 + a1), 0.5 * (b0 + b1), k, g) - 0.5;
}

// the length of air a distance is counted as (km), and the air's own light by the angle to the sun
float airKm(float km){ return 0.80 * (min(km, 16.0) + max(km - 16.0, 0.0) * 2.0); }
float airLight(float cosg){ return 1.0 + uHaze.z * (0.35 * cosg + 0.65 * cosg * abs(cosg)); }

// One point of a face. d its distance, q its normal's east and north, openness, snow (the record, interpolated
// within the face); v the ray; e its elevation angle; foot the pixel's length on the ground there (m).
vec3 shade(float d, vec4 q, vec3 v, float e, float veilGlow, float shaft, float foot){
  vec3 n = vec3(q.xy, sqrt(max(1.0 - dot(q.xy, q.xy), 0.0004)));
  float open = q.z;
  float snow = q.w;
  float z = uEye + d * tan(radians(e)) + d * d * uCode.z;
  vec3 P = d * v;                                           // m east, north and up of the eye: where the drawing is fixed

  // ---- what the ground is, from the record: height, slope, hollow or spur
  vec4 slow = textureLod(uNoise, P.xy / 5200.0 + 0.21, 0.0);                // slow fields, 900 m and under
  float low = slow.g - 0.5;
  vec4 mo = gn(P.xy / 940.0 + 0.4, 940.0, foot, 0.6);                       // mottle: 80 m down to a few pixels
  float mott = mo.b - 0.5;
  float steep = 1.0 - smoothstep(0.52, 0.93, n.z);
  float cliff = 1.0 - smoothstep(0.42, 0.66, n.z);
  float talus = smoothstep(0.66, 0.80, n.z) * (1.0 - smoothstep(0.80, 0.93, n.z));
  float level = (1.0 - smoothstep(2085.0, 2150.0, z)) * smoothstep(0.990, 0.9992, n.z);

  // ---- drawing, below the posts: ribs and gullies down the face's own fall line. The contour's direction is the
  // record's; a point's place along the contour is taken in the nearer two of twelve fixed directions and the two
  // drawings blended, so that a face that turns carries its ribs round with it.
  float th = mod(atan(n.x, -n.y), PI);
  float fs = th / (PI / 12.0);
  float i0 = floor(fs);
  float w1 = smoothstep(0.10, 0.90, fs - i0);
  float i1 = mod(i0 + 1.0, 12.0);
  float a0 = i0 * PI / 12.0, a1 = i1 * PI / 12.0;
  vec2 t0 = vec2(cos(a0), sin(a0)), t1 = vec2(cos(a1), sin(a1));
  float sl0, sl1;
  vec4 r0 = relief(dot(P.xy, t0), z, i0 * vec2(0.37, 0.61), foot, sl0);
  vec4 r1 = relief(dot(P.xy, t1), z, i1 * vec2(0.37, 0.61), foot, sl1);
  float norm = 1.0 / sqrt(w1 * w1 + (1.0 - w1) * (1.0 - w1));
  vec4 r = mix(r0, r1, w1) * norm;
  float hgt = r.x * 0.62 + r.y * 0.38;                      // above (spur) or below (gully) the face the record gives
  float gully = smoothstep(0.015, 0.085, -hgt);
  float spur = smoothstep(0.015, 0.085, hgt);

  // forest to about 2,900 m, on ground that can hold it: in stands, its upper edge ragged, the gullies through it bare
  float stand = slow.a - 0.5;
  float wood = (1.0 - smoothstep(2600.0, 3080.0, z + low * 560.0 + mott * 190.0 - hgt * 500.0)) * smoothstep(0.50, 0.76, n.z + low * 0.2);
  float chute = max(smoothstep(0.10, 0.42, -open), gully * smoothstep(2350.0, 2750.0, z)) * (1.0 - smoothstep(0.72, 0.92, n.z));
  wood *= (1.0 - 0.85 * chute) * (0.80 + 0.20 * smoothstep(-0.12, 0.05, stand + mott * 0.5));

  // how much of the drawing a face carries: most where the real relief is steep, little on gentle ground, none under forest
  float rockK = (0.26 + 0.74 * steep) * (1.0 - wood) * (1.0 - level);
  // the relief's own slope across the fall line turns the face a little to the sun or from it
  vec3 n2 = normalize(n - rockK * (vec3(t0, 0.0) * sl0 * (1.0 - w1) + vec3(t1, 0.0) * sl1 * w1) * norm);
  // banding: ledges that keep their height along a face, bent a little by the slow field
  float zb = z + low * 180.0;
  float band = gn(vec2(zb / 610.0, zb / 4700.0 + dot(P.xy, vec2(0.00011, 0.00007))), 610.0, foot, 0.5).r - 0.5;

  // ---- colour
  vec3 rock = mix(vec3(0.200, 0.206, 0.220), vec3(0.108, 0.112, 0.128), cliff);
  // scree lies in the gullies and on the aprons under the walls; spurs stand dark
  float scree = max(talus * 0.7, gully * smoothstep(0.36, 0.62, n.z) * 0.9);
  rock = mix(rock, vec3(0.400, 0.392, 0.380), scree);
  rock *= 1.0 - 0.34 * spur * (0.4 + 0.6 * cliff);
  // dark streaks down the walls (chimneys, wet rock) and pale slabs between them
  float streak = smoothstep(0.03, 0.16, -r.y - r.z * 0.6) * cliff;
  rock *= 1.0 - 0.48 * streak;
  rock *= 1.0 + mott * 0.34 + r.z * 0.80 * (0.35 + 0.65 * steep) + band * 0.46 * cliff;
  // the rock's own grain: blocks and pockets, pale faces and dark recesses, each a few pixels
  float grain = r.w * (0.30 + 0.70 * steep);
  rock *= 1.0 + grain * 0.75 + 0.30 * smoothstep(0.10, 0.14, grain) - 0.26 * smoothstep(0.10, 0.14, -grain);
  // outcrops in the scree and the slabs: small dark steps, sharp at their upper edge
  float crop = smoothstep(0.56, 0.60, mo.g + r.y * 0.9 + band * 0.25) * (1.0 - cliff) * (1.0 - level);
  rock *= 1.0 - 0.36 * crop;
  // forest: clumps of crowns, a few pixels each at this distance
  float crown = gn(P.xy / 250.0 + 0.7, 250.0, foot, 1.0).b - 0.5;
  vec3 forest = vec3(0.060, 0.090, 0.066) * (1.0 + mott * 0.40 + crown * 0.55 + stand * 0.6);
  vec3 shrub = vec3(0.150, 0.165, 0.105) * (1.0 + mott * 0.5 + r.z * 0.4);
  vec3 alb = mix(rock, shrub, chute * (1.0 - smoothstep(2500.0, 3050.0, z)) * (1.0 - cliff) * 0.8);
  // islands of low trees above the forest, on ground that is not wall: dark, small, drawn out down the slope
  float isle = smoothstep(0.585, 0.615, mo.a * 0.55 + r.y * 0.8 + 0.45 * mo.r) * (1.0 - smoothstep(3050.0, 3350.0, z + low * 300.0)) * (1.0 - cliff) * (1.0 - level);
  alb = mix(alb, forest * 1.15, max(wood, isle * 0.85));
  alb = mix(alb, vec3(0.19, 0.185, 0.12) * (1.0 + mott * 0.4), level * 0.55 * (1.0 - wood));
  // snow: the record says where it can lie; its edge is drawn: it keeps to the gullies and breaks on the ribs
  // (the middle of mapped ice stays whole)
  float ragged = 1.0 - 0.72 * smoothstep(0.50, 0.86, snow);
  float sv = snow + (-(r.x * 0.85 + r.y * 0.65 + r.z * 0.25) * (0.35 + 0.65 * steep) + mott * 0.12 + r.w * 0.20 + band * 0.10 * cliff) * ragged;
  float sn = smoothstep(0.455, 0.505, sv);
  // old ice low on a glacier is grey with rock
  float dirt = smoothstep(0.15, 0.55, mo.r - 0.25 + (3250.0 - z) / 1400.0);
  vec3 ice = mix(vec3(0.86, 0.90, 0.96), vec3(0.50, 0.53, 0.58), 0.55 * dirt);
  alb = mix(alb, ice, sn);

  // ---- light: the sun where it is, the sky from above, hollows darker
  // (snow lies smooth over the ribs)
  n2 = normalize(mix(n2, n, sn * 0.75));
  float ndl = dot(n2, uSunDir);
  float lit = firstLight(z);
  float sunny = smoothstep(-0.02, 0.70, ndl) * 1.42 * (0.40 + 0.60 * clamp(1.0 + open * 1.8, 0.0, 1.0));
  sunny *= 1.0 + wood * crown * 0.8;
  // (a gully's floor sees less of the sun and of the sky than the face the record gives)
  sunny *= 1.0 - 0.45 * rockK * gully * (1.0 - sn);
  float ao = clamp(1.0 + open * 0.85, 0.50, 1.22) * (1.0 + rockK * clamp(hgt * 3.4, -0.55, 0.25) * (1.0 - sn));
  vec3 col = alb * (uSunCol * sunny * lit + uAmbCol * (0.42 + 0.58 * n2.z) * ao);

  // ---- air: thinner with height, bluer with distance, brighter toward the sun
  // (drawn, not measured: the air between the range's front, 16 km off, and its far peaks is counted twice, so a
  // near buttress stands darker and clearer and a far peak paler)
  float km = d * 0.001;
  float x = (z - uEye) / uHaze.y;
  float thin = abs(x) < 0.02 ? 1.0 : (1.0 - exp(-x)) / x;
  float tau = uHaze.x * airKm(km) * clamp(thin, 0.05, 3.0);
  vec3 T = exp(-tau * vec3(0.72, 0.95, 1.30));
  float cosg = clamp(dot(v, uSunDir), -1.0, 1.0);
  float fwd = airLight(cosg);
  col = col * T + uHazeCol * fwd * (1.0 - T);
  col += uGlowCol * veilGlow * uHaze.w * (1.0 - T.g) * mix(1.0, shaft, 0.85);
  return col;
}

void main(){
  vec2 px = gl_FragCoord.xy;
  float yTop = uBand.x + uBand.y - px.y;
  float bearing = uView.x + (px.x / uRes.x - 0.5) * uView.y;
  float e = (uView.z - yTop) / uView.w;
  float ppdH = uRes.x / uView.y;
  float eb = radians(bearing), ee = radians(e);
  vec3 v = vec3(sin(eb) * cos(ee), cos(eb) * cos(ee), sin(ee));
  // (nothing here is dithered: the band's last row stands for every row below it)
  float dither = 0.5;

  // the skyline at this bearing, and how much of the pixel is ground
  float colf = (bearing - uPano.x) / uPano.y - 0.5;
  float line = lineAt(colf);
  float slope = (lineAt(colf + 0.5) - lineAt(colf - 0.5)) / (uPano.y * ppdH) * uView.w;
  float cover = clamp((line - e) * uView.w / sqrt(1.0 + slope * slope) + 0.5, 0.0, 1.0);

  // the sun's glow in the air in front of the ground
  float sdx = (mod(bearing - uSun.x + 540.0, 360.0) - 180.0) * cos(radians(uSun.y)) * ppdH;
  float sdy = (e - uSun.y) * uView.w;
  float sd = length(vec2(sdx, sdy));
  float shaft = shaftAt(bearing, e, dither);
  float kAir = 1.0 - exp(-uTurb * airmass(e));
  float glowWide = uGlow.z * exp(-degrees(acos(clamp(dot(v, uSunDir), -1.0, 1.0))) / uGlow.w) * (0.45 + 0.55 * kAir);
  float veil = glowWide + uGlow.x * exp(-sd / (uGlow.y * ppdH)) * 0.5;

  vec3 L = vec3(0.0);     // linear colour of the ground here
  float A = 0.0;          // how much of the pixel it covers
  float nearK = 0.0;
  if (cover > 0.001){
    // the record round this point: within one face it is interpolated and the face drawn once; where a near ridge
    // ends against a far face each is drawn from its own texels and the edge between them falls where the record
    // puts it, a pixel wide
    float es = min(e, line - 0.6 * uPano.w);
    float cf = clamp(colf, 0.0, uPanoSize.x - 1.001);
    float rowf = clamp((uPano.z - es) / uPano.w - 0.5, 0.0, uPanoSize.y - 1.001);
    ivec2 t0 = ivec2(int(floor(cf)), int(floor(rowf)));
    vec2 f = vec2(cf - floor(cf), rowf - floor(rowf));
    vec4 dd;
    vec4 q00, q10, q01, q11;
    texel(t0, dd.x, q00);
    texel(t0 + ivec2(1, 0), dd.y, q10);
    texel(t0 + ivec2(0, 1), dd.z, q01);
    texel(t0 + ivec2(1, 1), dd.w, q11);
    vec4 w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
    vec4 ok = step(0.0, dd);
    if (ok.x + ok.y + ok.z + ok.w < 0.5){
      // (a pixel under the drawn skyline whose texels are all sky: the first ground below it)
      for (int k = 2; k < 6; k++){
        texel(t0 + ivec2(f.x > 0.5 ? 1 : 0, k), dd.x, q00);
        if (dd.x > 0.0) break;
      }
      ok = vec4(step(0.0, dd.x), 0.0, 0.0, 0.0);
      w = vec4(1.0, 0.0, 0.0, 0.0);
    }
    w *= ok;
    vec4 dk = mix(vec4(1.0e9), dd, ok);
    float dmin = min(min(dk.x, dk.y), min(dk.z, dk.w));
    vec4 dj = dd * ok;
    float dmax = max(max(dj.x, dj.y), max(dj.z, dj.w));
    float ws = w.x + w.y + w.z + w.w;
    if (ws > 0.00001){
      float pxRad = radians(uView.y / uRes.x);
      if (dmax <= dmin * 1.006){
        float d = dot(w, dj) / ws;
        L = shade(d, (q00 * w.x + q10 * w.y + q01 * w.z + q11 * w.w) / ws, v, e, veil, shaft, d * pxRad);
        nearK = 1.0 - smoothstep(1500.0, 3600.0, d);
      } else {
        float ds = sqrt(dmin * dmax);
        vec4 wn = w * step(dj, vec4(ds));
        vec4 wf = w - wn;
        float sn = wn.x + wn.y + wn.z + wn.w, sf = wf.x + wf.y + wf.z + wf.w;
        float aa = clamp(0.42 * (uView.y / uRes.x) / uPano.y, 0.06, 0.5);
        float kN = smoothstep(0.5 - aa, 0.5 + aa, sn / (sn + sf));
        vec3 gN = vec3(0.0), gF = vec3(0.0);
        float dN = dmin, dF = dmax;
        if (kN > 0.002){
          dN = dot(wn, dj) / max(sn, 0.00001);
          gN = shade(dN, (q00 * wn.x + q10 * wn.y + q01 * wn.z + q11 * wn.w) / max(sn, 0.00001), v, e, veil, shaft, dN * pxRad);
        }
        if (kN < 0.998){
          dF = dot(wf, dj) / max(sf, 0.00001);
          gF = shade(dF, (q00 * wf.x + q10 * wf.y + q01 * wf.z + q11 * wf.w) / max(sf, 0.00001), v, e, veil, shaft, dF * pxRad);
        }
        L = mix(gF, gN, kN);
        nearK = 1.0 - smoothstep(1500.0, 3600.0, mix(dF, dN, kN));
      }
      A = cover;
    }
  }

  // the valley floor: at and below its far edge, and all ground nearer than the river benches; plain, lit, in a little air
  float cosg = clamp(dot(v, uSunDir), -1.0, 1.0);
  float fwd = airLight(cosg);
  float fk = max(floorK(px.x, e), nearK * (1.0 - smoothstep(0.2, 0.6, e)));
  if (fk > 0.0){
    if (uBand.w > 0.5){
      vec3 Tf = exp(-uHaze.x * 1.0 * vec3(0.72, 0.95, 1.30));
      vec3 fl = uFloor * uLandLight * Tf + uHazeCol * fwd * (1.0 - Tf);
      fl += uGlowCol * veil * 0.10 * mix(1.0, shaft, 0.8);
      L = mix(L, fl, fk);
      A = mix(A, 1.0, fk);
    } else A *= 1.0 - fk;
  }

  // the tree line, standing on the floor
  float landTop = uView.z - uBand.z * uView.w;
  float ty = (landTop + uTreesA.y - yTop) / uTreesA.x;        // 0 at the trees' feet, 1 at the band's top
  if (uTreesA.z > 0.0 && ty > 0.0 && ty < 1.0){
    // (the atlas runs a little past the canvas at each side, so the line's two ends, where its last stands come
    // down to the ground, fall outside the window)
    vec2 tuv = vec2(mix(0.012, 0.988, px.x / uRes.x), 1.0 - ty);
    vec4 t = textureGrad(uTrees, tuv, vec2(uTreesA.w / uRes.x, 0.0), vec2(0.0, uTreesA.w / uTreesA.x));
    // the feet go into the grass: an uneven line, tuft by tuft
    float tuftN = textureLod(uNoise, vec2(px.x / (uRes.y * 0.21), 0.63), 0.0).b + 0.5 * textureLod(uNoise, vec2(px.x / (uRes.y * 0.045), 0.17), 0.0).g;
    float ta = t.a * uTreesA.z * smoothstep(0.004, 0.018 + 0.05 * tuftN, ty);
    if (ta > 0.003){
      vec3 tree = pow(t.rgb / max(t.a, 0.004), vec3(2.2)) * uTreeLight;
      vec3 Tt = exp(-uHaze.x * 0.3 * vec3(0.72, 0.95, 1.30));
      tree = tree * Tt + uHazeCol * fwd * (1.0 - Tt);
      tree += uGlowCol * veil * uHaze.w * (1.0 - Tt.g) * mix(1.0, shaft, 0.85);
      float An = A * (1.0 - ta) + ta;
      L = (L * A * (1.0 - ta) + tree * ta) / max(An, 0.0001);
      A = An;
    }
  }
  o = vec4(tone(L) * A, A);
}`;

// What is soft in the sky, at a quarter of the canvas's resolution. The middle deck: r how much of the sky it hides,
// g its light (0 its shaded colour .. 1 its lit one), a how high in the deck the eye's ray first meets cloud. And
// b the shafts: how much of the way from here to the sun stands clear of the skyline (1 where there are none).
export const FINE_DECK_FS = FINE_HEAD + `
uniform vec4 uCloud;
uniform vec2 uWind;
uniform vec2 uWindDir;
uniform vec3 uDeck;       // canvas pixels to one of this pass's, this pass's height (px), unused
vec2 shell(vec3 v, float h){
  float rs = 6371.0 * max(v.z, 0.0);
  float dist = sqrt(rs * rs + 2.0 * 6371.0 * h + h * h) - rs;
  return dist * v.xy;
}
// (the first path's deck: fields of cloud in cells, with small detail at their edges; flat bases, domed tops)
vec3 deckField(vec2 q, float cover){
  float mask = texture(uNoise, q / vec2(150.0, 230.0) + vec2(0.38, 0.46)).r;
  float thr = mix(0.84, 0.30, cover);
  return vec3(smoothstep(thr, thr + 0.24, mask), texture(uNoise, q / vec2(60.0, 80.0)).ga - 0.5);
}
float deckCut(vec2 q, vec3 fld, float f, out float det){
  float lumps = texture(uNoise, (q + fld.yz * 7.0) / vec2(40.0, 66.0) + vec2(0.2, 0.4)).g;
  float cells = texture(uNoise, (q + fld.yz * 4.0) / vec2(34.0, 50.0), -0.7).b;
  det = texture(uNoise, (q + fld.yz * 2.0) / vec2(6.5, 9.5) + 0.3, -0.6).g;
  float fine = texture(uNoise, q / vec2(1.7, 2.6) + 0.7, -0.4).b;
  float body = lumps * 0.50 + cells * 0.36 + (fld.x - 0.5) * 0.24 + (det - 0.5) * 0.19 + (fine - 0.5) * 0.08;
  float bar = 0.46 + 0.20 * f * f;
  return fld.x * smoothstep(bar, bar + 0.07, body);
}
void main(){
  vec2 px = vec2(gl_FragCoord.x, uDeck.y - gl_FragCoord.y) * uDeck.x;   // the canvas pixel this one stands for, from the top left
  float bearing = uView.x + (px.x / uRes.x - 0.5) * uView.y;
  float e = (uView.z - px.y) / uView.w;
  float eb = radians(bearing), ee = radians(e);
  vec3 v = vec3(sin(eb) * cos(ee), cos(eb) * cos(ee), sin(ee));
  vec3 vv = vec3(v.xy, max(v.z, 0.004));
  float tau = 0.0, firstH = 0.0, firstD = 0.0, wsum = 0.0;
  const int STEPS = 9;
  float pathKm = 0.32 / max(vv.z, 0.045);
  vec2 across = vec2(uWindDir.y, -uWindDir.x);
  vec2 p0 = shell(vv, 4.25);
  vec3 fld = uCloud.y > 0.004 ? deckField(vec2(dot(p0, across), dot(p0, uWindDir) - uWind.y), uCloud.y) : vec3(0.0);
  if (fld.x > 0.002 && e > -0.3){
    for (int i = 0; i < STEPS; i++){
      float f = (float(i) + 0.5) / float(STEPS);
      vec2 p = shell(vv, 4.1 + 0.32 * f);
      float det;
      float dn = deckCut(vec2(dot(p, across), dot(p, uWindDir) - uWind.y), fld, f, det);
      float dt = dn * pathKm / float(STEPS) * 2.4;
      float wgt = dt * exp(-tau);
      firstH += f * wgt;
      firstD += det * wgt;
      wsum += wgt;
      tau += dt;
    }
  }
  float a = (1.0 - exp(-tau)) * 0.94;
  float hgt = wsum > 0.0001 ? firstH / wsum : 0.0;
  float rough = wsum > 0.0001 ? firstD / wsum : 0.5;
  float thinness = exp(-tau * 0.75);
  float cosg = clamp(dot(v, uSunDir), -1.0, 1.0);
  // toward the sun a cloud is dark where it is thick and bright at its thin edges; away from it, lit on its tops and
  // where it bulges, grey beneath; a sun at the horizon lights the bases themselves
  float back = smoothstep(-0.1, 0.95, cosg);
  float lightK = mix(0.30 + 0.22 * thinness + 0.42 * hgt + 0.55 * (rough - 0.4), 0.05 + 0.86 * thinness * thinness + 0.25 * (rough - 0.5), back);
  lightK = mix(lightK, 0.50 + 0.30 * thinness + 0.45 * (rough - 0.4) + 0.15 * (1.0 - hgt), uCloud.w);
  o = vec4(a, clamp(lightK, 0.0, 1.0), shaftAt(bearing, e, 0.5), hgt);
}`;

export const FINE_FS = FINE_HEAD + `
uniform sampler2D uG0;    // the band at the instant before
uniform sampler2D uG1;    // and at the instant after
uniform float uMix;
uniform sampler2D uForms; // the high cloud's forms, and fine billows
uniform sampler2D uDeckTex; // the middle deck, from its own pass
uniform vec3 uDeck;       // canvas pixels to one of the deck pass's, that pass's height and width (px)
uniform vec4 uCloud;      // high cover, middle cover, veil, how far the low sun lights the cloud from beneath
uniform vec2 uWind;       // how far down the wind the high cloud and the middle deck have travelled (km)
uniform vec2 uWindDir;
uniform vec3 uCloudLit;
uniform vec3 uCloudDark;
uniform vec3 uCloudRim;
// Words lying on the scene (the calm rectangles a page gives with haze; of the first path's calm only this is drawn
// here): under them the range's faces, the floor's edge and the trees go into the air in front of them, only as far
// as a dark ink needs and no further, each rectangle feathered and its edge broken by a slow field fixed in the scene.
// What is already light enough is not touched; the sky never is.
uniform int uCalmN;       // rectangles in use
uniform vec4 uCalm[12];   // x0, y0, x1, y1 (px from the top left)
uniform vec4 uCalmB[12];  // feather (px), strength, -, -
uniform vec4 uCalmC[12];  // haze (0 none .. 1), how many times further the feather runs sideways, how broken its edge is, -
uniform vec4 uCalmD[12];  // the least luminance its dark ink reads on, -, the haze's own feather (px), -
uniform vec4 uCalmBox;    // every rectangle with its feather lies inside this (px from the top left): nothing is asked outside it

// where a ray meets a shell h km above the eye (km east, north of the eye)
vec2 shell(vec3 v, float h){
  float rs = 6371.0 * max(v.z, 0.0);
  float dist = sqrt(rs * rs + 2.0 * 6371.0 * h + h * h) - rs;
  return dist * v.xy;
}
// (as the first path's) how calm a point is asked to be by a rectangle: 1 inside, easing to 0 over its feather
float rectK(vec4 r, float feather, float fx, float wob, vec2 p){
  vec2 d = max(max(r.xy - p, p - r.zw), 0.0);
  d.x /= max(fx, 1.0);
  float t = clamp(1.0 - length(d) / max(feather, 1.0), 0.0, 1.0);
  t = clamp(t + wob * 2.6 * t * (1.0 - t), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
// the screen's own coding (sRGB), for a luminance that means what a contrast ratio means
vec3 toLin(vec3 c){ return mix(c / 12.92, pow((max(c, 0.0) + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toDisp(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }

void main(){
  vec2 px = gl_FragCoord.xy;
  float yTop = uRes.y - px.y;
  // the band: the range, the floor's far edge and the trees, as baked (below the band its last row: the plain floor)
  float by = uBand.x + uBand.y - yTop;
  vec4 g = vec4(0.0);
  if (by < uBand.y){
    ivec2 t = ivec2(int(px.x), int(max(by, 0.5)));
    g = texelFetch(uG0, t, 0);
    if (uMix > 0.0) g = mix(g, texelFetch(uG1, t, 0), uMix);
  }
  float bearing = uView.x + (px.x / uRes.x - 0.5) * uView.y;
  float e = (uView.z - yTop) / uView.w;
  float ppdH = uRes.x / uView.y;
  float eb = radians(bearing), ee = radians(e);
  vec3 v = vec3(sin(eb) * cos(ee), cos(eb) * cos(ee), sin(ee));
  // where the ray meets the cloud's two shells, and how fast that changes across the screen (the lookups below sit
  // inside branches, so they are given their footprints)
  vec3 vv = vec3(v.xy, max(v.z, 0.004));
  vec2 across = vec2(uWindDir.y, -uWindDir.x);
  vec2 pH = shell(vv, 8.6), pM = shell(vv, 4.25);
  vec2 qH = vec2(dot(pH, across), dot(pH, uWindDir) - uWind.x);
  vec2 qM = vec2(dot(pM, across), dot(pM, uWindDir) - uWind.y);
  vec2 hx = dFdx(qH), hy = dFdy(qH), mx = dFdx(qM), my = dFdy(qM);

  // Words on the scene. Under each rectangle what is darker than the least luminance its ink reads on goes into the
  // mist (the sky's own colour at this height, with the sun's wide glow in it) until it stands just above that floor,
  // the darkest of it at the floor itself, still in its own order (the first path's held(), a dark ink's half, on the
  // band's own colour); feathered outside the rectangle. Where rectangles meet, the most that any of them asks.
  if (uCalmN > 0 && g.a > 0.004 && px.x > uCalmBox.x && px.x < uCalmBox.z && yTop > uCalmBox.y && yTop < uCalmBox.w){
    const vec3 W = vec3(0.2126, 0.7152, 0.0722);
    const float KEEP = 0.08;
    vec2 pTop = vec2(px.x, yTop);
    float sc = uRes.y / 1200.0;
    float mn = textureLod(uNoise, pTop / (vec2(1500.0, 620.0) * sc) + vec2(0.23, 0.71), 0.0).r
             + 0.5 * (textureLod(uNoise, pTop / (vec2(520.0, 230.0) * sc) + vec2(0.61, 0.17), 0.0).g - 0.5)
             + 0.4 * (textureLod(uNoise, pTop / (vec2(210.0, 74.0) * sc) + vec2(0.37, 0.53), 0.0).b - 0.5);
    vec3 c = toLin(g.rgb / g.a);
    float L = dot(c, W);
    float want = L;
    for (int i = 0; i < 12; i++){
      if (i >= uCalmN) break;
      vec4 b = uCalmB[i];
      vec4 cc = uCalmC[i];
      float floorL = uCalmD[i].x;
      if (b.y > 0.0 && cc.x > 0.0 && L < floorL / (1.0 - KEEP)){
        float kh = rectK(uCalm[i], min(b.x, uCalmD[i].z), cc.y, cc.z * (mn - 0.5), pTop) * b.y * cc.x;
        want = max(want, L + kh * (floorL + KEEP * L - L));
      }
    }
    if (want > L + 0.0005){
      float gw;
      vec3 mist = skyBase(bearing, e, v, gw);
      mist = toLin(tone(mist + uGlowCol * gw * 0.5));
      vec3 a = mix(c, mist, clamp((want - L) / max(dot(mist, W) - L, 0.001), 0.0, 1.0));
      a *= want / max(dot(a, W), 0.004);
      g.rgb = toDisp(a) * g.a;
    }
  }
  vec3 col = g.rgb;
  float alpha = 1.0;
  if (g.a < 0.999){
    float glowWide;
    vec3 sky = skyBase(bearing, e, v, glowWide);
    float sdx = (mod(bearing - uSun.x + 540.0, 360.0) - 180.0) * cos(radians(uSun.y)) * ppdH;
    float sdy = (e - uSun.y) * uView.w;
    float sd = length(vec2(sdx, sdy));
    float rpx = uSun.z * ppdH;
    // (the soft pass: the middle deck, and the shafts)
    vec4 dk = texture(uDeckTex, vec2(px.x / (uDeck.z * uDeck.x), 1.0 - yTop / (uDeck.y * uDeck.x)));
    float shaft = uRays > 0.001 ? dk.b : 1.0;
    float aureole = uGlow.x * exp(-sd / (uGlow.y * ppdH));
    float cloudT = 1.0;
    vec3 skyc = sky;
    if (e > -0.3){
      float cosg = clamp(dot(v, uSunDir), -1.0, 1.0);
      float toward = pow(max(cosg, 0.0), 6.0);
      // high cloud, behind everything: fields of it, each a flock of tufts with their streaks
      if (uCloud.x > 0.004){
        float reach = length(pH);
        float mask = textureGrad(uNoise, qH / vec2(130.0, 300.0) + vec2(0.11, 0.57), hx / vec2(130.0, 300.0), hy / vec2(130.0, 300.0)).a;
        float thr = mix(0.92, 0.40, uCloud.x);
        float field = smoothstep(thr, thr + 0.30, mask);
        float dn = 0.0;
        if (field > 0.0){
          // bodies of streaks, and inside them the same again three and a half times finer
          float a = textureGrad(uForms, qH / 64.0, hx / 64.0, hy / 64.0).r;
          float b = textureGrad(uForms, qH / 18.0 + vec2(0.37, 0.11), hx / 18.0, hy / 18.0).r;
          float d = a * 0.72 + b * 0.42 * smoothstep(0.0, 0.30, a);
          dn = field * smoothstep(0.05, 0.70, d) * 0.86;
        }
        dn = max(dn, uCloud.z);
        dn *= 1.0 - smoothstep(240.0, 400.0, reach) * 0.8;
        vec3 cc = uCloudLit * (0.94 + 0.5 * toward) + uCloudRim * toward * 0.6;
        cc = mix(cc, uSkyHor, 0.70 * (1.0 - exp(-reach / 230.0)));
        skyc = mix(skyc, cc, dn);
        cloudT *= 1.0 - dn * 0.35;
      }
      // the middle deck, from its own pass (soft bodies, a quarter of the canvas's resolution); its edges are
      // broken into wisps at the screen's own pixels
      if (uCloud.y > 0.004){
        float a = dk.r;
        if (a > 0.003){
          float reach = length(pM);
          float thinness = pow(max(1.0 - a / 0.94, 0.0), 0.75);
          float wisp = textureGrad(uForms, qM / 23.0 + vec2(0.23, 0.61), mx / 23.0, my / 23.0).g;
          a = clamp(a + (wisp - 0.45) * 1.1 * a * (1.0 - a), 0.0, 1.0);
          vec3 cc = mix(uCloudDark, uCloudLit, dk.g);
          cc += uCloudRim * (toward * (0.2 + 1.2 * thinness) + 0.30 * (1.0 - dk.a) * uArch.x * thinness);
          cc = mix(cc, mix(uSkyHor, sky, 0.35), 0.80 * (1.0 - exp(-reach / 95.0)));
          skyc = mix(skyc, cc, a);
          cloudT *= 1.0 - a;
        }
      }
    }
    // the sun: its glow in the air, shafted by the range; its disc behind the cloud
    skyc += uGlowCol * (glowWide * mix(1.0, shaft, 0.8) + aureole * (0.45 + 0.55 * cloudT) * mix(1.0, shaft, 0.5));
    float disc = 1.0 - smoothstep(rpx - 0.9, rpx + 0.9, sd);
    float limb = 0.75 + 0.25 * sqrt(max(1.0 - (sd * sd) / (rpx * rpx), 0.0));
    float burn = disc * limb * 5.0 + exp(-(sd * sd) / (rpx * rpx * 3.2)) * 0.9 + exp(-sd / (rpx * 3.4)) * 0.42;
    skyc += mix(uGlowCol, vec3(1.0, 0.96, 0.86), 0.6) * uSun.w * burn * (0.30 + 0.70 * cloudT);
    // no floor: below its edge nothing is drawn but the trees
    float keep = 1.0 - g.a;
    if (uBand.w < 0.5 && e < uBand.z + 0.06) keep *= 1.0 - floorK(px.x, e);
    col = g.rgb + tone(skyc) * keep;
    alpha = g.a + keep;
  }
  // an unpatterned dither (two hashes: a triangular spread); no grain
  float gr = hash12(px + uSeed) + hash12(px * 1.37 + uSeed + 11.0) - 1.0;
  col += gr * (1.0 / 255.0) * alpha;
  o = vec4(col, alpha);
}`;
