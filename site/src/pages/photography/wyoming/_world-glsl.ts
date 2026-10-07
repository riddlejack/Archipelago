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
uniform vec4 uValley;    // .z 1: these are the crowns of the valley beyond the bench, which stand whole as far as the
                         // valley goes and thin with it at its far edge (FARFLAT_FS: the edge wanders between .x and
                         // .y, CSS px under the horizon); 0: the plane's
uniform vec3 uFlatFar;   // (the valley) the flat far off, under the trees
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
  vec3 far = flatAt(p, fa);
  float tint = max(smoothstep(uFade.x * 0.5, uFade.y * 0.92, Z) * uTint, hz);
  float left = 1.0 - smoothstep(uFade.x, uFade.y, Z);
  float drift = 1.0;
  if (uValley.z > 0.5){
    // The valley's crowns are never thinned into a soft ground (a half-gone crown over a smooth tone reads as a blur):
    // each stands whole, smaller the further off it is, down to a pixel or two; on the way it gives up its own
    // contrast to the flat's colour there (uTint of it, from uFade.x to uFade.y), so the grain is finer AND fainter
    // with distance; and at the valley's far edge it goes with the flat itself into the range's floor, by where its
    // foot stands (the same edge, the same curve as FARFLAT_FS's).
    float bx = aPos.x / max(Z, 0.5);
    float en = 0.50 * vnoise(vec2(bx * 36.0 + 11.0, 3.3)) + 0.32 * vnoise(vec2(bx * 110.0, 7.1)) + 0.18 * vnoise(vec2(bx * 340.0, 1.7));
    float edgeY = mix(uValley.x, uValley.y, en);
    left = smoothstep(edgeY - 3.0, edgeY + 27.0, uCam.w * sc);
    tint = uTint * smoothstep(uFade.x, uFade.y, Z);
    far = mix(far, uFlatFar, smoothstep(350.0, 1300.0, Z));
    // (and the valley's broad drifts, a little paler and darker over tens of metres of ground, are in the crowns'
    // own brightness: level bands of nothing, a few per cent, as the ground under them had)
    vec2 wd = turn(p);
    drift = 1.0 + 0.04 * gnoise(wd / 55.0 + vec2(5.0, 9.0)) + 0.04 * gnoise(wd / 160.0 + vec2(41.0, 13.0));
  }
  vFar = mix(far * uLight, uAir, hz);
  vP = vec4(lean, aMisc.y, tint, left);
  vTone = aMisc.z * drift;
  vUV = aUV;
  vQ = q;
  gl_Position = Z < uNear.x || vP.w <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : toClip(css);
}`;

export const BUSH_FS = `#version 300 es
precision highp float;
uniform sampler2D uAtlas;
uniform vec3 uLight;
uniform float uBias;     // the atlas is read this many sizes finer than the screen asks (0: as it asks). The valley's
                         // kept picture is drawn once and never moves, so it can be read finer without shimmering.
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
  vec4 c = texture(uAtlas, uv, uBias) * step(0.0, qx) * step(qx, 1.0);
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

/** The valley's flat beyond the bench's brow (the bench mode; _world.ts), as it is far off: the GROUND UNDER ITS
 *  CROWNS. Drawn ONCE into a picture that is kept (it never moves with the scroll), unlit and without the air: the
 *  hour's light and the air are put on when the picture is put back (BLIT_FS), so a change of hour costs nothing.
 *  - What is seen of the valley is its crowns (BUSH_VS, uValley): real ones from the atlas, whole, at every distance,
 *    each the size a bush has on screen there, down to a pixel or two under the trees. From seven metres up each row of
 *    them hides the ground behind it, so this ground shows only between the nearest of them and, under the trees, where
 *    the crowns and it thin together into the range's own floor.
 *  - So it is plain: the merged sage's colour, with drifts (paler where dry grass stands through the brush, darker
 *    where the brush is thick; noise ON THE GROUND, in metres, each scale gone to its mean before it is finer than the
 *    screen's pixels, nothing with an edge) only in its nearest part, and beyond that an even tone going to the far
 *    flat's, with level streaks a pixel or two deep at very low contrast. It carries no grain of its own: a soft
 *    pattern with nothing fine on it reads as out of focus (the gate, October 7: "a blurred band"). */
export const FARFLAT_FS = `#version 300 es
precision highp float;
precision highp int;
${NOISE}
${CAM}
uniform vec3 uFlat[3];   // paler grass, the merged sage, darker brush (display colour)
uniform vec2 uEdge;      // the plane's far edge wanders between these, CSS px under the horizon
uniform vec3 uFlatFar;   // the flat far off, under the trees
out vec4 o;
const mat2 R1 = mat2(0.8, 0.6, -0.6, 0.8);
const mat2 R2 = mat2(0.28, 0.96, -0.96, 0.28);
float oct(float lambda, float fa){ return smoothstep(2.0, 5.0, lambda / fa); }
void main(){
  vec2 s = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  float dy = s.y - uCam.y;
  if (dy <= uEdge.x - 3.0){ o = vec4(0.0); return; }
  float bx = (s.x - uCam.x) / uCam.z;
  float en = 0.50 * vnoise(vec2(bx * 36.0 + 11.0, 3.3)) + 0.32 * vnoise(vec2(bx * 110.0, 7.1)) + 0.18 * vnoise(vec2(bx * 340.0, 1.7));
  float edgeY = mix(uEdge.x, uEdge.y, en);
  // it thins into the range's own floor (which lies under it from 0.16 degree under the horizon) over a degree's
  // two thirds: no line where the two meet, at any hour
  float a = smoothstep(edgeY - 3.0, edgeY + 27.0, dy);
  if (a <= 0.0){ o = vec4(0.0); return; }
  float Z = uCam.z * uCam.w / dy;
  vec2 w = vec2(bx * Z, -Z);
  float fa = Z * Z / (uCam.z * uCam.w * uScale);        // ground under one device px along the view, m
  // the drifts: in the nearest part only (gone by where the ground can be seen under thinning crowns)
  float dk = 1.0 - smoothstep(140.0, 320.0, Z);
  float n4 = gnoise(R2 * w / 150.0 + vec2(41.0, 13.0)) * oct(150.0, fa);
  float n5 = gnoise(R1 * w / 420.0 + vec2(8.0, 60.0)) * oct(420.0, fa);
  vec3 col = uFlat[1] * (1.0 + 0.02 * n4 + 0.02 * n5);
  if (dk > 0.0){
    float n1 = gnoise(R1 * w / 9.0 + vec2(3.1, 0.7)) * oct(9.0, fa);
    float n2 = gnoise(R2 * w / 23.0 + vec2(17.0, 5.5)) * oct(23.0, fa);
    float n3 = gnoise(R1 * w / 60.0 + vec2(5.0, 9.0)) * oct(60.0, fa);
    float g1 = gnoise(R2 * w / 14.0 + vec2(9.0, 2.0)) * oct(14.0, fa) + gnoise(R1 * w / 37.0 + vec2(1.0, 2.0)) * oct(37.0, fa) + 0.8 * gnoise(R2 * w / 95.0 + vec2(7.0, 3.0)) * oct(95.0, fa) + 0.6 * gnoise(R1 * w / 260.0) * oct(260.0, fa);
    float b1 = gnoise(R1 * w / 17.0 + vec2(4.0, 8.0)) * oct(17.0, fa) + gnoise(R2 * w / 44.0 + vec2(6.0, 1.0)) * oct(44.0, fa) + 0.8 * gnoise(R1 * w / 120.0 + vec2(2.0, 9.0)) * oct(120.0, fa) + 0.6 * gnoise(R2 * w / 330.0) * oct(330.0, fa);
    col *= 1.0 + dk * (0.035 * n1 + 0.03 * n2 + 0.03 * n3);
    col = mix(col, uFlat[0], 0.38 * dk * smoothstep(-0.2, 1.6, g1));
    col = mix(col, uFlat[2], 0.38 * dk * smoothstep(-0.2, 1.6, b1));
  }
  // fine level streaks a device pixel or two deep, where the ground is far (very low contrast: the crowns are the grain)
  float st = gnoise(vec2(s.x / 26.0, s.y * uScale / 2.5) + 9.0) + 0.7 * gnoise(vec2(s.x / 9.0 + 3.0, s.y * uScale / 1.4)) + 0.6 * gnoise(vec2(s.x / 61.0 + 5.0, s.y * uScale / 4.2));
  col *= 1.0 + 0.025 * st * smoothstep(150.0, 420.0, Z);
  // toward the trees: the far flat
  col = mix(col, uFlatFar * (1.0 + 0.02 * n4 + 0.02 * n5 + 0.015 * st), smoothstep(350.0, 1300.0, Z));
  o = vec4(col * a, a);
}`;

/** The kept picture of the valley put back row for row, in the hour's light and behind the air of its distance (a
 *  veil from the brow on, deepening toward the trees: the valley is far, paler and bluer than the bench).
 *  Where the rail's words lie on it (uWords: _world.ts, the rail's words) the air on the flat is thicker, only as far
 *  as their ink needs: what is darker than the least luminance that ink reads on goes into the hour's air until it
 *  stands just above it, still in its own order (as the range does under them, lab/_wyoming-range-glsl.ts FINE_FS);
 *  the feather runs further sideways than up and down, so it lies level, as air on a flat does. */
export const WORDS = 6;
export const BLIT_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uOrigin;    // the kept picture's lower left corner on the canvas, device px
uniform vec2 uRes;
uniform float uScale;
uniform vec4 uCam;       // cx, horizon y, focal length (CSS px); the eye's height (m)
uniform vec3 uLight;
uniform vec3 uAir;
uniform vec3 uHaze;      // the veil at the brow (0..1); the air's length (m); the most air there is, at the trees
uniform int uWordsN;
uniform vec4 uWords[${WORDS}];   // the rail's words on the valley: x0, y0, x1, y1 (CSS px from the window's top left)
uniform vec4 uWordsB[${WORDS}];  // the least luminance their ink reads on; how far it is come (0..1); the feather (CSS px); how many times further it runs sideways
uniform vec4 uWordsBox;  // every rectangle with its feather lies inside this (CSS px): nothing is asked outside it
out vec4 o;
vec3 toLin(vec3 c){ return mix(c / 12.92, pow((max(c, 0.0) + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toDisp(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main(){
  vec4 c = texelFetch(uTex, ivec2(gl_FragCoord.xy - uOrigin), 0);
  vec2 s = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  float dy = max(s.y - uCam.y, 0.5);
  float Z = uCam.z * uCam.w / dy;
  float hz = min(1.0 - (1.0 - uHaze.x) * exp(-Z / uHaze.y), uHaze.z);
  vec3 rgb = mix(c.rgb * uLight, uAir * c.a, hz);
  if (uWordsN > 0 && c.a > 0.004 && s.x > uWordsBox.x && s.x < uWordsBox.z && s.y > uWordsBox.y && s.y < uWordsBox.w){
    const vec3 W = vec3(0.2126, 0.7152, 0.0722);
    const float KEEP = 0.08;
    vec3 l = toLin(rgb / c.a);
    float L = dot(l, W);
    // (where rectangles meet, the most that any of them asks)
    float want = L;
    for (int i = 0; i < ${WORDS}; i++){
      if (i >= uWordsN) break;
      vec4 r = uWords[i], b = uWordsB[i];
      if (b.y <= 0.0 || L >= b.x / (1.0 - KEEP)) continue;
      vec2 d = max(max(r.xy - s, s - r.zw), 0.0);
      d.x /= max(b.w, 1.0);
      float t = clamp(1.0 - length(d) / max(b.z, 1.0), 0.0, 1.0);
      want = max(want, L + t * t * (3.0 - 2.0 * t) * b.y * (b.x + KEEP * L - L));
    }
    if (want > L + 0.0005){
      vec3 air = toLin(uAir);
      vec3 a = mix(l, air, clamp((want - L) / max(dot(air, W) - L, 0.001), 0.0, 1.0));
      a *= want / max(dot(a, W), 0.004);
      rgb = toDisp(a) * c.a;
    }
  }
  o = vec4(rgb, c.a);
}`;
