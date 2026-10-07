// Shaders of the Wyoming room's world (_world.ts): the ground plane, the bushes' shadows, the bushes, the mist.
//
// One camera for all of them (uCam: the window's middle x, the horizon's y, the focal length, all CSS px; the eye's
// height, metres). A ground point Z metres ahead and X metres right is at x = cx + f X / Z, y = hy + f EYE / Z.
// World coordinates are (X, G) in metres: X to the right of the view's axis, G along the ride, growing toward the
// viewer (down the page); a point at depth Z has G = uOff - Z, and uOff grows with the scroll, so the ground rides
// the page. Every pattern below is a function of (X, G) alone (it is the same ground every time it is on screen)
// except the wind and the mist's drift, which run on uT, the world's own clock.

/** value noise on an integer hash (the same hash in _world.ts, so the ground knows where the brush is thick) */
export const NOISE = `
uint hashu(uvec2 p){
  p *= uvec2(0x9E3779B1u, 0x85EBCA77u);
  uint h = p.x ^ (p.y + 0x165667B1u + (p.x << 6) + (p.x >> 2));
  h ^= h >> 15; h *= 0x2C1B3C6Du; h ^= h >> 12; h *= 0x297A2D39u; h ^= h >> 15;
  return h;
}
float hash21(ivec2 p){ return float(hashu(uvec2(p)) >> 8) * (1.0 / 16777216.0); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  ivec2 I = ivec2(i);
  return mix(mix(hash21(I), hash21(I + ivec2(1, 0)), f.x), mix(hash21(I + ivec2(0, 1)), hash21(I + ivec2(1, 1)), f.x), f.y);
}
// gradient noise, about -1..1 (no lattice of blocks: the ground's grain)
vec2 grad2(ivec2 p){ uint h = hashu(uvec2(p)); return vec2(float(h & 0xFFFFu), float(h >> 16)) * (2.0 / 65535.0) - 1.0; }
float gnoise(vec2 p){
  vec2 i = floor(p), f = p - i;
  ivec2 I = ivec2(i);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(grad2(I), f), b = dot(grad2(I + ivec2(1, 0)), f - vec2(1.0, 0.0));
  float c = dot(grad2(I + ivec2(0, 1)), f - vec2(0.0, 1.0)), d = dot(grad2(I + ivec2(1, 1)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.6;
}
// the planting field's axes are turned off the view's, so no line of its lattice runs to the vanishing point
vec2 turn(vec2 w){ return vec2(0.8 * w.x + 0.6 * w.y, -0.6 * w.x + 0.8 * w.y); }
`;

/** what the flat looks like from far off: the brush merged, by how thick it stands there. `fa` is the length of
 *  ground one device pixel covers along the view (m): every octave goes to its mean as its wavelength nears 2 px. */
const FLAT = `
uniform vec3 uFlat[3];   // open grass, sage, thick brush (display colour)
float octK(float lambda, float fa){ return smoothstep(2.0, 5.0, lambda / fa); }
float densityF(vec2 w, float fa){
  w = turn(w);
  float a = mix(0.5, vnoise(w / 9.0 + vec2(13.7, 4.1)), octK(9.0, fa));
  float b = mix(0.5, vnoise(w / 3.7 + vec2(2.3, 31.9)), octK(3.7, fa));
  float c = mix(0.5, vnoise(w / 21.0 + vec2(71.3, 9.4)), octK(21.0, fa));
  return clamp(0.5 * a + 0.28 * b + 0.34 * c - 0.06, 0.0, 1.0);
}
vec3 flatAt(vec2 w, float fa){
  float d = densityF(w, fa);
  float big = mix(0.5, vnoise(w / 64.0 + vec2(40.0, 3.0)), octK(64.0, fa));
  float huge = mix(0.5, vnoise(w * vec2(1.0 / 400.0, 1.0 / 150.0) + vec2(8.0, 60.0)), octK(150.0, fa));
  float k = clamp(0.62 * d + 0.50 * big + 0.36 * huge - 0.24, 0.0, 1.0);
  vec3 c = mix(uFlat[0], uFlat[1], smoothstep(0.14, 0.40, k));
  return mix(c, uFlat[2], smoothstep(0.50, 0.82, k));
}
`;

const CAM = `
uniform vec2 uRes;       // the canvas, device px
uniform float uScale;    // device px per CSS px
uniform vec4 uCam;       // cx, horizon y, focal length (CSS px); the eye's height (m)
uniform vec3 uLight;     // the hour's light on a display colour
uniform vec3 uAir;       // the air the far ground goes into
uniform vec4 uFar;       // the ground gives way to the merged flat from .x to .y m; the air's length (m); where
                         // the planted brush ends (m)
float hazeK(float Z){ return 1.0 - exp(-Z / uFar.z); }
`;

export const QUAD_VS = `#version 300 es
layout(location = 0) in vec2 aCorner;
void main(){ gl_Position = vec4(aCorner * 2.0 - 1.0, 0.0, 1.0); }`;

/** The ground: dry bare earth between the brush, the merged flat beyond it, the air at the horizon. */
export const GROUND_FS = `#version 300 es
precision highp float;
${NOISE}
${CAM}
${FLAT}
uniform float uOff;      // G of the eye's own foot (m): a point at depth Z has G = uOff - Z
uniform vec3 uEarth[3];  // bare earth: its middle, its darker, its paler (display colour)
uniform vec3 uGrass;     // dry grass
uniform vec2 uEdge;      // the plane's far edge wanders between these, CSS px under the horizon
uniform vec2 uSunX;      // which way the sun lies across the view (-1..1), how strongly it models the ground
uniform vec3 uFlatFar;   // the flat far off, as his frames have it: the merged brush goes to it beyond the planting
out vec4 o;

// the unfaded field (what _world.ts plants by)
float density(vec2 w){
  w = turn(w);
  return clamp(0.5 * vnoise(w / 9.0 + vec2(13.7, 4.1)) + 0.28 * vnoise(w / 3.7 + vec2(2.3, 31.9)) + 0.34 * vnoise(w / 21.0 + vec2(71.3, 9.4)) - 0.06, 0.0, 1.0);
}
const mat2 R1 = mat2(0.8, 0.6, -0.6, 0.8);
const mat2 R2 = mat2(0.28, 0.96, -0.96, 0.28);
// Grit at the size of a pixel or two wherever it lies: one layer per band of depth, each a fixed pattern on the
// ground, its grains as long along the view as that depth foreshortens them (so they stand about square on screen
// there), crossed over to the next band's with distance. Returns the fine grain, the clods' relief toward the sun,
// and small pebbles (pale, positive) with the dark at their feet (negative).
vec3 grit(vec2 w, float band, float fx){
  float Zi = 8.0 * pow(1.7, band);
  vec2 cell = vec2(0.0007 * Zi, 0.0007 * Zi * Zi / uCam.w);
  vec2 p = w / cell + band * 19.3;
  float aa = smoothstep(1.2, 2.4, cell.x / fx);      // on a small window the grain goes before it shimmers
  float fine = 0.55 * gnoise(R1 * p) + 0.30 * gnoise(R2 * p * 0.43 + 3.7) + 0.15 * gnoise(p * 0.17 + 8.1);
  vec2 q = R2 * p * 0.11;
  float relief = gnoise(q + vec2(5.1, 1.3)) - gnoise(q + R2 * vec2(uSunX.x * 0.3, 0.0) + vec2(5.1, 1.3));
  // pebbles: at most one to a cell of fifteen grains, round, a third of the cells
  vec2 pc = p / 15.0;
  vec2 ci = floor(pc), cf = pc - ci;
  uint h = hashu(uvec2(ivec2(ci)));
  float r0 = float(h & 255u) / 255.0, r1 = float((h >> 8) & 255u) / 255.0, r2 = float((h >> 16) & 255u) / 255.0, r3 = float(h >> 24) / 255.0;
  float peb = 0.0;
  if (r3 < 0.34){
    vec2 ctr = 0.25 + 0.5 * vec2(r0, r1);
    float rad = 0.035 + 0.075 * r2 * r2;
    float body = 1.0 - smoothstep(0.55, 1.0, length((cf - ctr) / vec2(rad * 1.25, rad)));
    float foot = 1.0 - smoothstep(0.3, 1.0, length((cf - ctr - vec2(-uSunX.x * rad * 0.5, rad * 0.75)) / vec2(rad * 1.5, rad * 0.8)));
    peb = body - 0.8 * foot * (1.0 - body);
  }
  return vec3(fine * aa, relief * aa, peb * aa);
}
void main(){
  vec2 s = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  float dy = s.y - uCam.y;
  if (dy <= uEdge.x - 2.0){ o = vec4(0.0); return; }
  // the far edge: brush standing in front of the feet of the range's own trees, its top uneven; a function of the
  // bearing alone, so it is as fixed in the window as the range is
  float bx = (s.x - uCam.x) / uCam.z;
  float en = 0.50 * vnoise(vec2(bx * 36.0 + 11.0, 3.3)) + 0.32 * vnoise(vec2(bx * 110.0, 7.1)) + 0.18 * vnoise(vec2(bx * 340.0, 1.7));
  float edgeY = mix(uEdge.x, uEdge.y, en);
  float a = smoothstep(edgeY - 1.5, edgeY + 2.0, dy);
  if (a <= 0.0){ o = vec4(0.0); return; }
  float Z = uCam.z * uCam.w / dy;
  vec2 w = vec2((s.x - uCam.x) * Z / uCam.z, uOff - Z);
  float fa = Z * Z / (uCam.z * uCam.w * uScale);     // ground under one device pixel, along the view (m)
  float fx = Z / (uCam.z * uScale);                   // and across it
  float flatK = smoothstep(uFar.x, uFar.y, Z);
  vec3 col = vec3(0.0);
  if (flatK < 1.0){
    float dens = density(w);
    // tone: broad patches of the earth's own colours, each octave gone to its mean before it could shimmer
    float nb = gnoise(R1 * w / 6.0 + vec2(3.1, 0.7)) * octK(6.0, fa);
    float nm = gnoise(R2 * w / 1.7 + vec2(17.0, 5.5)) * octK(1.7, fa);
    float ns = gnoise(R1 * w / 0.45 + vec2(5.0, 9.0)) * octK(0.45, fa);
    float nt = gnoise(R2 * w / 0.13 + vec2(1.0, 2.0)) * octK(0.13, fa);
    vec3 earth = mix(uEarth[1], uEarth[0], smoothstep(-0.45, 0.45, nb + 0.4 * nm));
    earth = mix(earth, uEarth[2], smoothstep(0.1, 0.7, nm + 0.5 * ns) * 0.55);
    // under thick brush the earth is darker with litter; in the openings paler, with dry grass through it
    earth *= 1.0 - 0.15 * smoothstep(0.42, 0.78, dens);
    earth = mix(earth, uGrass, 0.22 * (1.0 - smoothstep(0.18, 0.5, dens)) * smoothstep(0.0, 0.6, ns + nm));
    earth *= 1.0 + ns * 0.07 + nt * 0.06;
    // grit, clods and small pale pebbles, at the pixel's own size
    float bf = clamp(log(max(Z, 8.0) / 8.0) / log(1.7), 0.0, 5.0);
    float b0 = floor(bf), t = bf - b0;
    vec3 g0 = grit(w, b0, fx), g1 = grit(w, b0 + 1.0, fx);
    float nrm = inversesqrt((1.0 - t) * (1.0 - t) + t * t);
    float fine = (g0.x * (1.0 - t) + g1.x * t) * nrm;
    float relief = (g0.y * (1.0 - t) + g1.y * t) * nrm;
    float peb = g0.z * (1.0 - t) + g1.z * t;
    float nk = 1.0 - smoothstep(30.0, 70.0, Z);
    earth *= 1.0 + nk * (fine * 0.15 + relief * uSunX.y);
    earth = mix(earth, peb > 0.0 ? mix(uEarth[2], vec3(0.80, 0.78, 0.74), 0.5) : earth * 0.58, nk * min(abs(peb), 1.0) * 0.8);
    col = earth;
  }
  if (flatK > 0.0){
    // the merged flat: the planted brush's own colour where the planting ends, his frames' far flat beyond it
    vec3 fl = flatAt(w, fa);
    float farK = smoothstep(uFar.w * 1.25, uFar.w * 3.6, Z);
    fl = mix(fl, uFlatFar * (0.86 + 0.28 * dot(fl, vec3(0.3333)) / max(dot(uFlat[1], vec3(0.3333)), 0.01)), farK);
    col = mix(col, fl, flatK);
  }
  col *= uLight;
  col = mix(col, uAir, hazeK(Z));
  // (a little darker where it stands against the light under the range's trees)
  col *= mix(0.9, 1.0, smoothstep(0.0, 1.5 * uEdge.y, dy - edgeY));
  o = vec4(col * a, a);
}`;

const INST = `
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aPos;    // X, G - the chunk's G (m); the sprite's width and height on the ground (m)
layout(location = 2) in vec4 aUV;     // the sprite's rectangle in the atlas, 0..1
layout(location = 3) in vec4 aMisc;   // its foot in the rectangle (x, y as shares), its tone, a seed
layout(location = 4) in vec4 aTint;   // its mean colour (display), its kind
uniform float uZ0;       // depth of the chunk's own G = 0 line
uniform float uG0;       // the chunk's G (m)
uniform vec2 uNear;      // nothing nearer than .x m is drawn; .y unused
vec4 toClip(vec2 css){ return vec4(css.x * uScale / uRes.x * 2.0 - 1.0, 1.0 - css.y * uScale / uRes.y * 2.0, 0.0, 1.0); }
`;

/** A soft dark ellipse on the earth under each bush: darkest at its foot, and a lobe the way the sun throws it.
 *  (A stand-in for cast shadows, which come in a later pass; the foot is always inside it, so no bush floats.) */
export const SHADOW_VS = `#version 300 es
precision highp float;
${CAM}
${INST}
uniform vec4 uSun;       // the way a shadow falls on the ground (X, G; unit), its reach in plant radii, its strength
out vec2 vG;             // this point on the ground, in crown radii from the foot (x across, y toward the viewer)
flat out vec2 vOff;
out float vA;
void main(){
  float r = aPos.z * 0.40;
  vOff = uSun.xy * min(uSun.z, 1.4) * 0.55;
  vec2 lo = min(vec2(-1.0), vOff - vec2(1.2)), hi = max(vec2(1.0), vOff + vec2(1.2));
  vG = mix(lo, hi, aCorner);
  float Z = uZ0 - aPos.y;
  float sc = uCam.z / max(Z, 0.5);
  vec2 foot = vec2(uCam.x + aPos.x * sc, uCam.y + uCam.w * sc);
  // a radius along the view is foreshortened; never under a device pixel (it is drawn that share as dark instead)
  float along = r * uCam.w * sc / max(Z, 0.5);
  float minA = 1.0 / uScale;
  vA = min(1.0, along / minA) * uSun.w * (1.0 - smoothstep(uFar.x, uFar.y, Z)) * (aTint.w > 1.5 ? 0.5 : 1.0);
  along = max(along, minA);
  gl_Position = Z < uNear.x ? vec4(2.0, 2.0, 2.0, 1.0) : toClip(foot + vec2(vG.x * r * sc, vG.y * along));
}`;

export const SHADOW_FS = `#version 300 es
precision highp float;
uniform vec3 uShade;     // earth in shade (display colour, already in the hour's light)
in vec2 vG;
flat in vec2 vOff;
in float vA;
out vec4 o;
void main(){
  float core = 1.0 - smoothstep(0.1, 1.0, length(vG));
  float lobe = 1.0 - smoothstep(0.25, 1.2, length(vG - vOff));
  float a = vA * max(core, 0.8 * lobe);
  o = vec4(uShade * a, a);
}`;

/** The bushes: upright sprites planted on the ground, their tops leaning downwind in the gusts. */
export const BUSH_VS = `#version 300 es
precision highp float;
${NOISE}
${CAM}
${FLAT}
${INST}
uniform vec4 uWind;      // downwind on the ground (X, G; unit), the gusts' speed over the ground (m/s), strength 0..1
uniform float uT;
uniform vec2 uFade;      // the bushes go into the merged flat from .x to .y m
uniform float uTint;     // and are taken this far toward its colour on the way (the plane: 0.9)
const float MARGIN = 0.07;   // room either side of the sprite for its lean, in heights
const float LEAN = 0.05;     // the top's lean in a full gust, in heights
out vec2 vQ;
flat out vec4 vUV;
flat out vec4 vP;        // the lean (in sprite widths), the foot's y share, how far gone into the flat, how much is left
flat out vec3 vFar;
flat out float vTone;
void main(){
  float Z = uZ0 - aPos.y;
  float sc = uCam.z / max(Z, 0.5);
  float m = MARGIN * aPos.w / aPos.z;
  vec2 q = vec2(mix(-m, 1.0 + m, aCorner.x), aCorner.y);
  vec2 foot = vec2(uCam.x + aPos.x * sc, uCam.y + uCam.w * sc);
  vec2 css = foot + (q - aMisc.xy) * aPos.zw * sc;
  // the gusts: fronts travelling downwind over the ground, broad across the wind, under slower trains and lulls
  vec2 p = vec2(aPos.x, uG0 + aPos.y);
  vec2 d = uWind.xy;
  vec2 bf = vec2(dot(p, d), dot(p, vec2(-d.y, d.x)));
  float c = uWind.z;
  float g1 = vnoise(vec2((bf.x - c * uT) / 13.0, bf.y / 28.0));
  float g2 = vnoise(vec2((bf.x - 0.85 * c * uT) / 6.5 + 3.1, bf.y / 15.0 + 1.7));
  float env = vnoise(vec2((bf.x - 0.9 * c * uT) / 70.0 + 5.3, bf.y / 130.0 + 2.2));
  float G = smoothstep(0.38, 0.85, 0.55 * g1 + 0.45 * g2) * (0.3 + 0.7 * smoothstep(0.3, 0.72, env)) * uWind.w;
  float sd = aMisc.w;
  float flutter = 1.0 + 0.22 * sin(uT * (5.0 + 4.0 * sd) + sd * 40.0);
  float sway = 0.10 * uWind.w * sin(uT * (0.9 + 0.8 * sd) + sd * 17.0);
  float lean = (G * flutter + sway) * LEAN * d.x * (aPos.w / aPos.z);
  float fa = Z * Z / (uCam.z * uCam.w * uScale);
  float hz = hazeK(Z);
  vFar = mix(flatAt(p, fa) * uLight, uAir, hz);
  vP = vec4(lean, aMisc.y, max(smoothstep(uFade.x * 0.5, uFade.y * 0.92, Z) * uTint, hz), 1.0 - smoothstep(uFade.x, uFade.y, Z));
  vTone = aMisc.z;
  vUV = aUV;
  vQ = q;
  gl_Position = Z < uNear.x || vP.w <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : toClip(css);
}`;

export const BUSH_FS = `#version 300 es
precision highp float;
uniform sampler2D uAtlas;
uniform vec3 uLight;
in vec2 vQ;
flat in vec4 vUV;
flat in vec4 vP;
flat in vec3 vFar;
flat in float vTone;
out vec4 o;
void main(){
  // zero at the foot, growing with the height squared: the foot never moves
  float h = clamp((vP.y - vQ.y) / vP.y, 0.0, 1.0);
  float qx = vQ.x - vP.x * h * h;
  vec2 uv = vec2(mix(vUV.x, vUV.z, clamp(qx, 0.0, 1.0)), mix(vUV.y, vUV.w, vQ.y));
  vec4 c = texture(uAtlas, uv) * step(0.0, qx) * step(qx, 1.0);
  vec3 rgb = c.rgb * vTone * uLight;
  rgb = mix(rgb, vFar * c.a, vP.z);
  o = vec4(rgb, c.a) * vP.w;
}`;

/** The mist: the page's own pale ground lying over the world, fixed to the page, its edge in slow billows. */
export const MIST_FS = `#version 300 es
precision highp float;
${NOISE}
uniform vec2 uRes;
uniform float uScale;
uniform float uScroll;   // the page's scroll (CSS px)
uniform vec4 uMist;      // page y where the upper mist begins to thin, the length it thins over; page y where the
                         // lower mist is whole again, the length it gathers over
uniform vec3 uPale;
uniform vec3 uDrift;     // the billows' drift (page px per second: x, y), their own slow turning
uniform float uT;
out vec4 o;
void main(){
  vec2 s = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  float py = s.y + uScroll;
  float t = min((py - uMist.x) / uMist.y, (uMist.z - py) / uMist.w);
  if (t >= 1.0){ o = vec4(0.0); return; }
  if (t <= 0.0){ o = vec4(uPale, 1.0); return; }
  vec2 q = (vec2(s.x, py) - uDrift.xy * uT) / vec2(640.0, 400.0);
  vec2 wv = vec2(vnoise(q * 1.3 + vec2(7.1, uT * uDrift.z)), vnoise(q * 1.3 + vec2(31.7, 3.3 - uT * uDrift.z))) - 0.5;
  float n = 0.55 * vnoise(q + wv * 1.7) + 0.30 * vnoise(q * 2.2 + wv * 2.3 + 11.0) + 0.15 * vnoise(q * 4.6 + wv + 3.0);
  // the billows leave both ends exact: whole at one, gone at the other
  float ends = smoothstep(0.0, 0.2, t) * (1.0 - smoothstep(0.8, 1.0, t));
  float e = t + (n - 0.5) * 0.62 * ends;
  float d = 1.0 - smoothstep(0.02, 0.98, e);
  o = vec4(uPale * d, d);
}`;

/** The valley's flat beyond the bench's brow (the bench mode; _world.ts): the same plane, seen from higher and from
 *  a hundred metres off, where no bare earth shows between the brush: brush merged, at the grain brush has on screen
 *  at each distance, in broad patches, then the air. It does not move with the scroll, so it is the same ground
 *  every frame. Nothing is drawn below the brow (the bench hides it). */
export const FARFLAT_FS = `#version 300 es
precision highp float;
precision highp int;
${NOISE}
${CAM}
${FLAT}
uniform float uOff;      // G of the eye's own foot (m): a point at depth Z has G = uOff - Z
uniform vec3 uGrass;     // dry grass
uniform vec2 uEdge;      // the plane's far edge wanders between these, CSS px under the horizon
uniform vec3 uFlatFar;   // the flat far off, as his frames have it
out vec4 o;
void main(){
  vec2 s = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  float dy = s.y - uCam.y;
  if (dy <= uEdge.x - 2.0){ o = vec4(0.0); return; }
  float bx = (s.x - uCam.x) / uCam.z;
  float en = 0.50 * vnoise(vec2(bx * 36.0 + 11.0, 3.3)) + 0.32 * vnoise(vec2(bx * 110.0, 7.1)) + 0.18 * vnoise(vec2(bx * 340.0, 1.7));
  float edgeY = mix(uEdge.x, uEdge.y, en);
  float a = smoothstep(edgeY - 1.5, edgeY + 2.0, dy);
  if (a <= 0.0){ o = vec4(0.0); return; }
  float Z = uCam.z * uCam.w / dy;
  vec2 w = vec2((s.x - uCam.x) * Z / uCam.z, uOff - Z);
  float fa = Z * Z / (uCam.z * uCam.w * uScale);
  float fx = Z / (uCam.z * uScale);
  // Near the brow, the planted field's own colours (the brush planted there goes into them). Further off, patches as
  // the eye has them from here: wider than deep, and deeper the nearer they lie. They are laid out by bearing and by
  // the logarithm of the distance, which are the window's own x and (a function of) its y: the flat does not move,
  // and a pattern fixed in the window has no lattice running to the vanishing point (a world lattice, seen this
  // flat, shears into a fan).
  float lz = log(Z);
  vec3 fl = flatAt(w, fa);
  float p1 = gnoise(vec2(bx * 30.0 + 3.0, lz * 3.4));
  float p2 = gnoise(vec2(bx * 85.0 - 7.0, lz * 9.0 + 2.0));
  float p3 = gnoise(vec2(bx * 9.0 + 1.0, lz * 1.3 + 5.0));
  float kk = clamp(0.5 + 0.34 * p1 + 0.2 * p2 + 0.3 * p3, 0.0, 1.0);
  vec3 farc = mix(uFlat[0], uFlat[1], smoothstep(0.18, 0.5, kk));
  farc = mix(farc, uFlat[2], smoothstep(0.55, 0.88, kk));
  // drifts of dry grass through the brush
  float gr = gnoise(vec2(bx * 14.0 + 11.0, lz * 6.0)) + 0.5 * gnoise(vec2(bx * 47.0, lz * 15.0 + 4.0));
  farc = mix(farc, mix(uFlat[0], uGrass, 0.5), 0.42 * smoothstep(0.2, 0.75, gr));
  fl = mix(fl, farc, smoothstep(uFar.x * 0.9, uFar.y * 1.25, Z));
  // the brush itself: dabs about the size a bush has on screen at each distance, never under a few pixels, each lit
  // from above with the gap behind it dark
  float bushPx = max(uCam.z * 0.3 / Z, 1.25);              // half a bush there, CSS px
  float dab = 0.0, wsum = 0.0;
  for (int i = 0; i < 4; i++){
    float cell = 1.1 * exp2(float(i));                      // CSS px
    float lg = log2(bushPx / cell) - 0.3;
    float wgt = exp(-1.6 * lg * lg) * smoothstep(1.6, 2.4, cell * uScale);
    if (wgt < 0.02) continue;
    vec2 q = s / vec2(cell * 1.7, cell * 0.85) + float(i) * vec2(17.3, 5.1);
    q = vec2(0.94 * q.x + 0.34 * q.y, -0.34 * q.x + 0.94 * q.y);
    // a crown here, a gap there: one value to a cell of the lattice, its edge broken by a finer grain
    float n = 0.72 * vnoise(q) + 0.28 * (0.5 + 0.5 * gnoise(q * 2.3 + 3.0));
    dab += smoothstep(0.36, 0.6, n) * wgt;
    wsum += wgt;
  }
  dab = wsum > 0.0 ? dab / wsum : 0.5;
  float dk = 1.0 - 0.5 * smoothstep(450.0, 1500.0, Z);
  fl *= mix(1.0, mix(0.83, 1.09, dab), dk);
  float farK = smoothstep(uFar.w * 1.6, uFar.w * 5.0, Z);
  fl = mix(fl, uFlatFar * (0.84 + 0.3 * dot(fl, vec3(0.3333)) / max(dot(uFlat[1], vec3(0.3333)), 0.01)), farK);
  vec3 col = fl * uLight;
  col = mix(col, uAir, hazeK(Z));
  col *= mix(0.9, 1.0, smoothstep(0.0, 1.5 * uEdge.y, dy - edgeY));
  o = vec4(col * a, a);
}`;

/** A picture drawn once and kept (the flat beyond the bench, which does not move), put back row for row. */
export const BLIT_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uOrigin;    // the kept picture's lower left corner on the canvas, device px
out vec4 o;
void main(){ o = texelFetch(uTex, ivec2(gl_FragCoord.xy - uOrigin), 0); }`;
