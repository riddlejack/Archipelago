// The climb's shaders (WebGL2, GLSL ES 3.00). One file so the sky's colour is written once and used by the
// sky itself, by the lake that mirrors it and by the haze over the far slopes. Metal-safe: every smoothstep's
// edges are in order, nothing tests for NaN.

const COMMON = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
#define PI 3.14159265359
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5;
  float s = 0.0;
  for (int k = 0; k < 4; k++) {
    s += a * vnoise(p);
    p = p * 2.03 + 17.1;
    a *= 0.5;
  }
  return s;
}
`;

// The sky's colour for a direction (east, north, up), without stars or Milky Way. Two skies are mixed: the
// night as the photograph has it (blue-violet above, a warm band low, from the towns down the valley), and
// the washed sky from inside the town's light (grey-violet above, warm and bright low). uWash runs from 1 at
// the valley station to 0 at the top; the wash also stands lower as it thins. In the dusk a third sky stands
// over both: the evening's own colours for the sun's height, which uDusk takes away as the night comes.
const SKY_FN = /* glsl */ `
uniform vec3 uNight[5];   // sRGB at the altitudes in uNightAlt, top first
uniform float uNightAlt[5];
uniform vec3 uWarm;       // the warm band low over the ridge
uniform vec3 uWashHi;     // the washed sky, high and low
uniform vec3 uWashLo;
uniform float uWash;
uniform float uTownAz;    // radians, where the town's glow is centred
uniform vec3 uDuskSky[5]; // the evening sky at the altitudes in uDuskAlt, top first
uniform float uDuskAlt[5];
uniform float uDusk;      // 1 the evening sky, 0 the night
vec3 nightSky(float alt) {
  vec3 c = uNight[0];
  for (int k = 0; k < 4; k++) {
    float t = clamp((uNightAlt[k] - alt) / max(uNightAlt[k] - uNightAlt[k + 1], 1e-3), 0.0, 1.0);
    c = mix(c, uNight[k + 1], t * t * (3.0 - 2.0 * t));
  }
  return c;
}
vec3 duskSky(float alt) {
  vec3 c = uDuskSky[0];
  for (int k = 0; k < 4; k++) {
    float t = clamp((uDuskAlt[k] - alt) / max(uDuskAlt[k] - uDuskAlt[k + 1], 1e-3), 0.0, 1.0);
    c = mix(c, uDuskSky[k + 1], t * t * (3.0 - 2.0 * t));
  }
  return c;
}
/** x: how much of the town's wash stands at this direction, 0..1 */
float washAt(float alt, float az) {
  float toward = 0.5 + 0.5 * cos(az - uTownAz);
  float h = mix(7.0, 30.0, uWash) * (0.75 + 0.25 * toward);
  return clamp(uWash * (0.5 + 0.5 * exp(-max(alt, 0.0) / h)), 0.0, 1.0);
}
vec3 skyColour(vec3 dir) {
  float alt = degrees(asin(clamp(dir.z, -1.0, 1.0)));
  float az = atan(dir.x, dir.y);
  vec3 night = nightSky(alt);
  vec3 wash = mix(uWashLo, uWashHi, smoothstep(2.0, 34.0, alt));
  float w = washAt(alt, az);
  // the wash is light added to the night (it never darkens it)
  vec3 c = max(night, mix(night, wash, w));
  if (uDusk > 0.0) c = mix(c, duskSky(alt), uDusk);
  return c;
}
`;

// The Milky Way's structure, from Gaia's map, for the sky's light and for the faint field alike. The map is
// true to about a twelfth of a degree and grainy at that size, so it is read twice: softened a little (what
// stands here) and softened a great deal (what stands round here). Where the first is darker than the second
// by a clear step there is dust; where it is brighter, a star cloud. The edge between is drawn: it is cut by
// a grain finer than the map, so a lane ends in a hard ragged line, as in the photograph, and not in a blur.
const MW_FN = /* glsl */ `
uniform sampler2D uMw;
uniform vec2 uMwSize;     // the map's size, texels
float mwNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7)), dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7)))) * 43758.5453);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
/** x: 1 in a dust lane; y: 0 outside a star cloud, 1 at its edge, rising to 2 in its heart; z: the band's own brightness, 0..1 */
vec3 mwAt(vec2 uv) {
  const vec3 W = vec3(0.3, 0.55, 0.15);
  vec2 tx = uv * uMwSize;
  float here = dot(textureLod(uMw, uv, 2.3).rgb, W);
  float mid = dot(textureLod(uMw, uv, 3.2).rgb, W);
  float round_ = dot(textureLod(uMw, uv, 6.0).rgb, W);
  float rel = (here - round_) / max(round_ - 0.1, 0.08);
  float g = 0.6 * (mwNoise(tx * 0.55 + 3.0) - 0.5) + 0.4 * (mwNoise(tx * 1.5 + 9.0) - 0.5);
  float r = rel + 0.075 * g;
  float dust = 1.0 - smoothstep(-0.135, -0.11, r);
  float cloud = smoothstep(0.075, 0.1, r) * (1.0 + smoothstep(0.1, 0.34, rel));
  return vec3(dust, cloud, clamp((mid - 0.27) / 0.36, 0.0, 1.0));
}
`;

export const SKY_VERT = /* glsl */ `#version 300 es
precision highp float;
out vec2 vNdc;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vNdc = p;
  gl_Position = vec4(p, 0.9999, 1.0);
}
`;

export const SKY_FRAG =
  COMMON +
  SKY_FN +
  MW_FN +
  /* glsl */ `
in vec2 vNdc;
out vec4 o;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uFwd;
uniform vec2 uTan;        // tan of half the field, x and y
uniform mat3 uToPatch;    // (east, north, up) to the Milky Way patch's frame
uniform vec2 uPatchHalf;  // radians
uniform float uMwGain;
uniform float uBright;    // 0 while type stands over the sky, 1 when it has gone
uniform float uTime;
void main() {
  vec3 dir = normalize(uFwd + vNdc.x * uTan.x * uRight + vNdc.y * uTan.y * uUp);
  float alt = degrees(asin(clamp(dir.z, -1.0, 1.0)));
  vec3 col = skyColour(dir);
  if (uMwGain > 0.002) {
    vec3 q = uToPatch * dir;
    vec2 ll = vec2(atan(q.y, q.x), asin(clamp(q.z, -1.0, 1.0)));
    vec2 uv = vec2(0.5 - ll.x / (2.0 * uPatchHalf.x), 0.5 - ll.y / (2.0 * uPatchHalf.y));
    vec2 e = smoothstep(vec2(0.0), vec2(0.04), uv) * smoothstep(vec2(0.0), vec2(0.04), 1.0 - uv);
    if (q.x > 0.0 && e.x * e.y > 0.0) {
      vec3 s = mwAt(uv);
      vec3 soft = textureLod(uMw, uv, 2.0).rgb;
      // the band's light where no lane lies; a cloud a step brighter, its heart another
      // (low down, in the valley's glow, a lane is only a little darker than the band)
      float body = (0.1 + 0.9 * s.z * s.z) * (1.0 - 0.78 * s.x * smoothstep(9.0, 22.0, alt)) * (1.0 + 0.62 * s.y);
      // its colour: the map's own, lifted toward the photograph's violet-blue; the clouds paler, toward lavender
      vec3 hue = mix(soft / max(dot(soft, vec3(0.3, 0.55, 0.15)), 0.05), vec3(0.84, 0.84, 1.26), 0.6);
      hue = mix(hue, vec3(1.0, 0.95, 1.14), 0.22 * s.y);
      // a fine grain, fixed to the sky: the band is stars the eye cannot separate
      vec2 cell = floor(uv * uMwSize * 3.4);
      float g = 0.7 + 0.6 * hash12(cell) * hash12(cell + 71.0) * 2.0;
      float ext = exp(-0.32 * (1.0 / max(sin(radians(max(alt, 1.5))), 0.03) - 1.0));
      float seen = uMwGain * ext * (1.0 - 0.92 * washAt(alt, atan(dir.x, dir.y)));
      col += hue * body * mix(0.3, 0.5, uBright) * g * seen * e.x * e.y;
    }
  }
  // the night sky keeps under the brightness at which white type still reads on it (4.5 to 1 needs a ground
  // under 0.18 of white; the sky's light eases toward 0.166 and never passes it). The stars are drawn over
  // this. The evening sky is not held: its type is dark.
  float Y = dot(pow(col, vec3(2.2)), vec3(0.2126, 0.7152, 0.0722));
  // (with no type over it, and the swan's names away, the Milky Way may stand twice as bright; where there is
  // no Milky Way yet, at the foot of the climb and in the dusk, the sky is the same with the title or without)
  float knee = 0.1;
  float top = mix(0.166, 0.36, uBright * smoothstep(0.0, 0.5, uMwGain));
  float Yc = Y < knee ? Y : knee + (top - knee) * (1.0 - exp(-(Y - knee) / (top - knee)));
  col *= mix(pow(Yc / max(Y, 1e-5), 1.0 / 2.2), 1.0, uDusk);
  // dither: a triangular grain of one 8-bit step, so the gradient never bands
  vec2 px = gl_FragCoord.xy;
  float d = hash12(px + fract(uTime) * 61.0) + hash12(px * 1.37 + 11.0 + fract(uTime) * 37.0) - 1.0;
  o = vec4(col + d / 255.0, 1.0);
}
`;

export const STAR_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aDir;    // J2000 unit vector
layout(location = 1) in vec4 aStar;   // V magnitude, r, g, b
uniform mat3 uHor;        // J2000 to (east, north, up)
uniform mat4 uViewProj;   // for a direction: rotation and projection only
uniform float uLimit;     // the faintest star the dark sky shows
uniform float uWash;
uniform float uTownAz;
uniform float uTime;
uniform float uPx;        // canvas px per CSS px
uniform float uDeep;      // 0 the eye's sky, 1 the photograph's: the faint stars stand out as they do in thirty seconds
out vec4 vCol;
out float vSigma;
out float vHalf;
void main() {
  vec3 d = uHor * aDir;
  float alt = degrees(asin(clamp(d.z, -1.0, 1.0)));
  float az = atan(d.x, d.y);
  float toward = 0.5 + 0.5 * cos(az - uTownAz);
  float h = mix(7.0, 30.0, uWash) * (0.75 + 0.25 * toward);
  float wash = clamp(uWash * (0.5 + 0.5 * exp(-max(alt, 0.0) / h)), 0.0, 1.0);
  float mag = aStar.x;
  // extinction and the wash both cost magnitudes
  float airmass = 1.0 / max(sin(radians(max(alt, 1.0))), 0.02);
  float limit = uLimit - 0.22 * (airmass - 1.0) - 5.2 * wash;
  float seen = clamp((limit - mag) / 1.4, 0.0, 1.0);
  seen = seen * seen * (3.0 - 2.0 * seen);
  // brightness: about a factor 1.6 per magnitude on screen (the eye's and the print's compression of 2.512);
  // under the dark sky the faint end is lifted, as a long exposure lifts it
  float b = pow(1.62, 5.9 - mag);
  b = max(b, uDeep * (0.86 - 0.075 * (mag - 6.0))) * (1.0 + 0.5 * uDeep);
  // scintillation: stronger low down, each star on its own phase
  float ph = fract(sin(dot(aDir.xy, vec2(127.1, 311.7))) * 43758.5453);
  float tw = 1.0 + (0.1 + 0.25 * clamp(1.6 - alt / 14.0, 0.0, 1.0)) * sin(uTime * (3.1 + 4.3 * ph) + ph * 40.0) * sin(uTime * (1.3 + 2.1 * ph) + ph * 17.0);
  float a = b * seen * tw;
  // a point: a faint star is one canvas pixel's worth of light with a hard heart; a bright one is wider
  vSigma = (0.5 + 0.24 * clamp(a, 0.0, 1.0) + 0.46 * sqrt(max(a - 1.0, 0.0))) * max(uPx, 1.0);
  vHalf = vSigma * 3.0 + 1.0;
  vCol = vec4(aStar.yzw, min(a, 1.0) * (0.6 + 0.4 * clamp(a, 0.0, 1.0)));
  vec4 p = uViewProj * vec4(d, 0.0);
  gl_Position = (d.z > -0.02 && seen > 0.002) ? vec4(p.xy, 0.0, p.w) : vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = vHalf * 2.0;
}
`;

export const STAR_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec4 vCol;
in float vSigma;
in float vHalf;
out vec4 o;
void main() {
  vec2 c = (gl_PointCoord - 0.5) * (vHalf * 2.0);
  float r2 = dot(c, c);
  float core = exp(-r2 / (2.0 * vSigma * vSigma));
  // bright stars keep a white heart
  vec3 col = mix(vCol.rgb, vec3(1.0), 0.4 * core * vCol.a);
  o = vec4(col * vCol.a * core, 1.0);
}
`;

// The faint field: the stars under HYG's limit, to about magnitude 12, which no catalogue here holds. They
// are drawn, not real: each vertex is given a place in the Milky Way patch from its own number, and is kept
// with a chance that follows Gaia's map there, so the field is thick in the star clouds and thin in the dust.
// Nothing is stored: the same number always gives the same star, fixed to the sky.
export const FAINT_VERT =
  /* glsl */ `#version 300 es
precision highp float;
precision highp int;
` +
  MW_FN +
  /* glsl */ `
uniform vec4 uBox;        // longitude and latitude in the patch's frame, radians: lon0, lat0, lon1, lat1
uniform vec2 uPatchHalf;  // radians
uniform mat3 uFromPatch;  // the patch's frame to (east, north, up) now
uniform mat4 uViewProj;
uniform float uGain;      // how much of the field shows: the Milky Way's own gain
uniform float uCeil;      // the brightest a drawn star may be (lower while the title stands over the sky)
uniform float uWash;
uniform float uTownAz;
uniform float uPx;
out vec4 vCol;
out float vSigma;
out float vHalf;
uint pcg(uint v) {
  uint s = v * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
void main() {
  const float K = 1.0 / 4294967296.0;
  uint h0 = pcg(uint(gl_VertexID));
  uint h1 = pcg(h0);
  uint h2 = pcg(h1);
  uint h3 = pcg(h2);
  uint h4 = pcg(h3);
  float lon = mix(uBox.x, uBox.z, float(h0) * K);
  float lat = asin(mix(sin(uBox.y), sin(uBox.w), float(h1) * K));
  vec2 uv = vec2(0.5 - lon / (2.0 * uPatchHalf.x), 0.5 - lat / (2.0 * uPatchHalf.y));
  // thick in the clouds, thin in the plain band, almost none in a lane
  vec3 s = mwAt(uv);
  float dens = (0.16 + 0.84 * s.z) * (1.0 - 0.8 * s.x) * (0.46 + 0.27 * s.y);
  float keep = step(float(h2) * K, dens);
  vec3 d = uFromPatch * vec3(cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat));
  float alt = degrees(asin(clamp(d.z, -1.0, 1.0)));
  float az = atan(d.x, d.y);
  float toward = 0.5 + 0.5 * cos(az - uTownAz);
  float hh = mix(7.0, 30.0, uWash) * (0.75 + 0.25 * toward);
  float wash = clamp(uWash * (0.5 + 0.5 * exp(-max(alt, 0.0) / hh)), 0.0, 1.0);
  float ext = exp(-0.3 * (1.0 / max(sin(radians(max(alt, 1.5))), 0.03) - 1.0));
  // many more faint than bright: the count rises about threefold a magnitude
  float t = float(h3) * K;
  float b = mix(0.28, 0.9, t * t * t);
  float a = min(b, uCeil) * uGain * ext * (1.0 - wash) * keep;
  vSigma = (0.47 + 0.2 * t * t) * max(uPx, 1.0);
  vHalf = vSigma * 2.6 + 0.8;
  // most are blue-white; one in seven is warm, as the photograph's are
  float warm = step(0.86, float(h4) * K);
  vCol = vec4(mix(vec3(0.74, 0.86, 1.0), vec3(1.0, 0.78, 0.56), warm), a);
  vec4 p = uViewProj * vec4(d, 0.0);
  gl_Position = (d.z > 0.0 && a > 0.004) ? vec4(p.xy, 0.0, p.w) : vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = vHalf * 2.0;
}
`;

export const FAINT_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec4 vCol;
in float vSigma;
in float vHalf;
out vec4 o;
void main() {
  vec2 c = (gl_PointCoord - 0.5) * (vHalf * 2.0);
  float core = exp(-dot(c, c) / (2.0 * vSigma * vSigma));
  o = vec4(vCol.rgb * vCol.a * core, 1.0);
}
`;

// The ground: one lattice vertex per half cell of the elevation model, its height read from the height
// texture with a Catmull-Rom filter (so a ridge 5 km off has no facets).
export const LAND_VERT = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in ivec2 aCell;   // lattice column and row (two per cell)
uniform sampler2D uHeight;
uniform ivec2 uGrid;      // cells
uniform vec4 uGeo;        // x0, dx, y0, dy
uniform vec2 uZ;          // z_min, z_max - z_min
uniform mat4 uViewProj;
uniform vec3 uEye;
uniform sampler2D uLake;
uniform vec4 uLakeGeo;    // x0, y1, 1 / width in metres, 1 / height in metres
uniform float uLevel;
uniform vec2 uFoot;       // the foot of the stairs
out vec3 vPos;
out float vFloor;         // 1 on the valley floor by the foot of the stairs
float h(ivec2 c) {
  vec4 t = texelFetch(uHeight, clamp(c, ivec2(0), uGrid - 1), 0);
  return (t.r * 255.0 * 256.0 + t.g * 255.0) / 65535.0;
}
vec4 cr(float t) {
  return vec4(((-0.5 * t + 1.0) * t - 0.5) * t, (1.5 * t - 2.5) * t * t + 1.0, ((-1.5 * t + 2.0) * t + 0.5) * t, (0.5 * t - 0.5) * t * t);
}
float hAt(vec2 g) {
  ivec2 i = ivec2(floor(g));
  vec2 f = g - vec2(i);
  vec4 wx = cr(f.x);
  vec4 wy = cr(f.y);
  float s = 0.0;
  for (int r = 0; r < 4; r++) {
    float row = wx.x * h(i + ivec2(-1, r - 1)) + wx.y * h(i + ivec2(0, r - 1)) + wx.z * h(i + ivec2(1, r - 1)) + wx.w * h(i + ivec2(2, r - 1));
    s += wy[r] * row;
  }
  return s;
}
void main() {
  vec2 g = vec2(aCell) * 0.5;
  float z = uZ.x + uZ.y * hAt(g);
  // the valley floor round the foot of the stairs: the surface model carries the town's roofs and trees there
  // as lumps a few metres high, and from the stairs they are seen edge on. The town is not drawn, so the floor
  // is its own smooth ground: the fan the stream built, falling nine metres from the foot of the stairs to the shore
  vec2 xy0 = vec2(uGeo.x + g.x * uGeo.y, uGeo.z - g.y * uGeo.w);
  float dF = distance(xy0, uFoot);
  float fl = (1.0 - smoothstep(480.0, 640.0, dF)) * (1.0 - smoothstep(uLevel + 16.0, uLevel + 30.0, z));
  vFloor = fl;
  z = mix(z, uLevel + 0.6 + 9.0 * pow(clamp(1.0 - dF / 330.0, 0.0, 1.0), 1.6), fl);
  // the canopy's edge: a few metres of roughness, each lattice point its own, where trees stand
  float rough = fract(sin(dot(vec2(aCell), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  vec2 xy = vec2(uGeo.x + g.x * uGeo.y, uGeo.z - g.y * uGeo.w);
  // (far slopes only: near the eye the lattice's points are metres apart on screen and would show as lumps)
  z += rough * 5.0 * (1.0 - smoothstep(1650.0, 1850.0, z)) * smoothstep(350.0, 1100.0, distance(xy, uEye.xy));
  // inside the lake's outline the ground goes under the water, so the shore is the outline's, not the cells'
  vec2 luv = vec2((xy.x - uLakeGeo.x) * uLakeGeo.z, (uLakeGeo.y - xy.y) * uLakeGeo.w);
  if (luv.x > 0.0 && luv.y > 0.0 && luv.x < 1.0 && luv.y < 1.0) z = textureLod(uLake, luv, 0.0).r > 0.5 ? min(z, uLevel - 1.5) : max(z, uLevel + 0.4);
  // the eye never ends up under the ground beside it: within forty metres the ground keeps below the eye,
  // and from there it may rise no faster than a steep cone (the slope the stairs climb is coarser than its cells)
  float d = distance(xy, uEye.xy);
  z = min(z, uEye.z - 2.5 + max(d - 40.0, 0.0) * 1.6);
  vPos = vec3(xy, z);
  gl_Position = uViewProj * vec4(vPos - uEye, 1.0);
}
`;

const GROUND_FN = /* glsl */ `
uniform sampler2D uHeight;
uniform sampler2D uLake;  // the lake (shore at 0.5)
uniform sampler2D uLight; // r, g: the skyline's altitude toward the setting sun along two bearings, (h + 4) * 8
uniform ivec2 uGrid;
uniform vec4 uGeo;
uniform vec2 uZ;
uniform vec4 uLakeGeo;    // x0, y1, 1 / width in metres, 1 / height in metres
uniform vec3 uAmbient;    // the evening sky's light on the ground (nothing at night)
uniform vec3 uSunCol;     // the sun's last light
uniform vec3 uSunDir;     // toward the sun (east, north, up)
uniform float uSunApp;    // its apparent altitude, degrees
uniform float uSunAzK;    // 0 at the light map's first bearing, 1 at its second
vec2 gridUv(vec2 xy) {
  return (vec2((xy.x - uGeo.x) / uGeo.y, (uGeo.z - xy.y) / uGeo.w) + 0.5) / vec2(uGrid);
}
float heightAt(vec2 xy) {
  vec4 t = texture(uHeight, gridUv(xy));
  return uZ.x + uZ.y * (t.r * 255.0 * 256.0 + t.g * 255.0) / 65535.0;
}
float lakeAt(vec2 xy) {
  vec2 uv = vec2((xy.x - uLakeGeo.x) * uLakeGeo.z, (uLakeGeo.y - xy.y) * uLakeGeo.w);
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return texture(uLake, uv).r;
}
/** How far the sun stands over the ground to the west of this place, degrees (under 0: in shadow). */
float sunOver(vec2 xy) {
  vec2 t = texture(uLight, gridUv(xy)).rg;
  return uSunApp - (mix(t.r, t.g, uSunAzK) * 255.0 / 8.0 - 4.0);
}
/** The slope's normal from the elevation model. */
vec3 normalAt(vec2 xy) {
  vec2 e = vec2(uGeo.y, uGeo.w) * 0.5;
  float hx = heightAt(xy + vec2(e.x, 0.0)) - heightAt(xy - vec2(e.x, 0.0));
  float hy = heightAt(xy + vec2(0.0, e.y)) - heightAt(xy - vec2(0.0, e.y));
  return normalize(vec3(-hx / (2.0 * e.x), -hy / (2.0 * e.y), 1.0));
}
/** Treetops: a jittered lattice c metres apart. x: 1 at a crown's middle, 0 between; y: the tree's own number. */
vec2 crowns(vec2 p, float c) {
  vec2 g = p / c;
  vec2 i = floor(g);
  vec2 f = g - i;
  float best = 9.0;
  float id = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 o2 = vec2(float(x), float(y));
      vec2 h = hash22(i + o2);
      vec2 d = o2 + 0.12 + 0.76 * h - f;
      float dd = dot(d, d);
      if (dd < best) {
        best = dd;
        id = h.x;
      }
    }
  }
  return vec2(1.0 - smoothstep(0.12, 0.62, sqrt(best)), id);
}
/** The beds of the limestone: x 1 on a ledge (the joint between two beds), y the bed's own number. */
vec2 beds(vec3 p, float sp) {
  float w = vnoise(p.xy * 0.0052) * 54.0 + vnoise(p.xy * 0.027 + 5.0) * 9.0;
  float s = (p.z + w + 0.05 * p.x - 0.03 * p.y) / sp;
  float k = floor(s);
  float f = s - k;
  float id = hash12(vec2(k, sp));
  // each bed its own thickness: the ledge sits where the bed ends
  float edge = 0.10 + 0.16 * id;
  return vec2(1.0 - smoothstep(edge * 0.55, edge, f), id);
}
/**
 * The ground's colour in the evening's light: rock in beds with ledges, forest, the last snow; the sky's light
 * from above and, where the sun still reaches, its last light on the faces turned to it. px: metres a pixel covers
 * here (detail under that is left out).
 */
vec3 eveningGround(vec3 pos, vec3 n, float open, float px, float floorK) {
  float steep = 1.0 - n.z;
  float tex = fbm(pos.xy * 0.011) * 0.55 + fbm(pos.xy * 0.06 + 7.0) * 0.45;
  // what the ground is: rock where it is steep, forest elsewhere and on the ledges, snow lying high on the flats
  float rock = smoothstep(0.2, 0.34, steep + 0.16 * (tex - 0.5) + 0.00006 * (pos.z - 900.0));
  vec2 bigBed = beds(pos, 52.0);
  vec2 bed = beds(pos, 15.0);
  float fineK = 1.0 - smoothstep(4.0, 11.0, px);
  // streaks down the face: water stains and gullies, along the fall line; joints cut the beds across
  vec2 tang = normalize(vec2(-n.y, n.x) + 1e-4);
  float alongFace = dot(pos.xy, tang);
  float streak = vnoise(vec2(alongFace * 0.11, pos.z * 0.012));
  float joint = smoothstep(0.86, 0.93, vnoise(vec2(alongFace * 0.55, pos.z * 0.05 + 4.0))) * fineK;
  // a ledge does not run the whole face: it comes and goes along it
  float run = smoothstep(0.34, 0.5, vnoise(vec2(alongFace * 0.02 + bed.y * 37.0, bed.y * 91.0)));
  float bigRun = smoothstep(0.25, 0.45, vnoise(vec2(alongFace * 0.008 + bigBed.y * 37.0, bigBed.y * 91.0)));
  float ledge = max(bigBed.x * bigRun, bed.x * run * fineK * 0.8);
  vec2 cr = crowns(pos.xy + 3.0 * tex, 7.5);
  float crownK = 1.0 - smoothstep(3.0, 9.0, px);
  float canopy = mix(0.62, 0.5 + 0.2 * cr.x + 0.16 * cr.y, crownK);
  vec3 forest = vec3(0.4, 0.48, 0.34) * canopy * (0.8 + 0.4 * tex);
  vec3 stone = vec3(0.6, 0.6, 0.62) * (0.72 + 0.22 * bed.y + 0.18 * bigBed.y) * (0.8 + 0.34 * streak) * (1.0 - 0.3 * joint);
  // trees stand on the ledges and in the gullies
  float green = max(ledge * (0.55 + 0.45 * tex), smoothstep(0.62, 0.8, streak) * 0.7);
  vec3 face = mix(stone, forest * 0.9, green);
  vec3 albedo = mix(forest, face, rock);
  float snowLine = smoothstep(1480.0, 1760.0, pos.z + 220.0 * (tex - 0.5));
  float patches = smoothstep(0.42, 0.56, fbm(pos.xy * 0.021 + 3.0)) * smoothstep(0.3, 0.6, vnoise(pos.xy * 0.13));
  float snow = snowLine * (1.0 - smoothstep(0.14, 0.34, steep)) * patches;
  albedo = mix(albedo, vec3(0.95, 0.96, 1.0), snow * 0.9);
  // the light. The sun is low: a face turned to it is bright, a ledge's flat top is not, and under each ledge
  // lies its own thin shadow
  float over = sunOver(pos.xy) + 0.5 * (tex - 0.5) + 0.25 * (streak - 0.5);
  float lit = smoothstep(-0.1, 0.1, over);
  float ndl = max(dot(n, uSunDir), 0.0);
  float facet = 0.5 + 0.7 * ndl + 0.42 * (streak - 0.5) * rock - 0.55 * ledge * rock - 0.3 * joint * rock + 0.22 * (bed.y - 0.5) * rock;
  float hollow = mix(0.72 + 0.28 * clamp(open * 3.0, -1.0, 1.0), 0.86, floorK);
  // the valley floor by the stairs is meadow and garden, deep in the mountain's shade: one dark tone, a fine grain
  albedo = mix(albedo, vec3(0.105, 0.13, 0.098), floorK);
  vec3 col = albedo * (uAmbient * (0.6 + 0.4 * n.z) * hollow * (1.0 - 0.3 * lit) + uSunCol * lit * clamp(facet, 0.0, 1.35));
  return col;
}
`;

// The lake: a mirror with a ripple. Each point shows the sky, or the slope, that its mirrored ray meets; the
// ripple smears that up and down, in streaks that lie across the line of sight. At night the slope is a dark
// shape; in the evening it is the wall, with the sun's last light where the sun reaches it.
const WATER_FN = /* glsl */ `
vec3 waterAt(vec3 pos, vec3 eye, float time) {
  vec3 toEye = eye - pos;
  float dist = length(toEye);
  vec3 view = toEye / dist;
  vec2 out2 = -normalize(toEye.xy);                 // away from the eye, level
  float along = dot(pos.xy - eye.xy, out2);
  float across = dot(pos.xy - eye.xy, vec2(-out2.y, out2.x));
  // ripples: long across the line of sight, short along it; where one is smaller than a pixel it averages out
  float fine = clamp(1.0 - fwidth(along) * 0.09, 0.0, 1.0);
  float rip = (fbm(vec2(across * 0.035, along * 0.26 - time * 0.22)) - 0.47) * fine;
  float slow = fbm(vec2(across * 0.004 + 3.0, along * 0.012 + time * 0.02)) - 0.47;
  // (in the evening the ripple shows more sky than a mirror would: a rough water's reflection stands higher)
  float lift = 2.0 * (rip * 0.075 + slow * 0.03) + uDusk * (0.17 + 0.7 * max(rip, 0.0));
  vec3 r = normalize(vec3(-view.xy, max(view.z + lift, 0.003)));
  // does the mirrored ray meet the slopes, and where?
  float hit = 0.0;
  float t = 60.0;
  float tHit = 0.0;
  vec2 dirXY = normalize(r.xy);
  float rise = r.z / max(length(r.xy), 1e-4);
  for (int k = 0; k < 15; k++) {
    float ground = heightAt(pos.xy + dirXY * t) - (pos.z + rise * t);
    float h = smoothstep(0.0, 10.0 + t * 0.02, ground);
    if (h > hit) {
      hit = h;
      tHit = t;
    }
    t *= 1.46;
  }
  vec3 sky = skyColour(r);
  vec3 land = skyColour(vec3(0.0, 0.0, 1.0)) * 0.16 * (1.0 - uDusk);
  if (uAmbient.b > 0.0005 && hit > 0.0) {
    // the wall in the water: its rock or its forest by its steepness, and the sun's light where it stands in it
    vec2 at = pos.xy + dirXY * tHit;
    vec3 n = normalAt(at);
    float rock = smoothstep(0.2, 0.34, 1.0 - n.z);
    vec3 albedo = mix(vec3(0.2, 0.25, 0.19), vec3(0.52, 0.52, 0.54), rock);
    float lit = smoothstep(-0.2, 0.2, sunOver(at));
    land += albedo * (uAmbient * 0.72 + uSunCol * lit * (0.5 + 0.5 * max(dot(n, uSunDir), 0.0)));
  }
  float fres = 0.03 + 0.97 * pow(1.0 - clamp(view.z + lift * 0.5, 0.0, 1.0), 5.0);
  // the water's own colour under the reflection: nothing at night, the evening's grey-blue while there is light
  vec3 body = vec3(0.008, 0.012, 0.017) + uAmbient * vec3(0.12, 0.15, 0.18);
  return mix(sky, land, hit) * fres * mix(0.9, 0.7, uDusk) + body;
}
`;

export const LAND_FRAG =
  COMMON +
  SKY_FN +
  GROUND_FN +
  WATER_FN +
  /* glsl */ `
in vec3 vPos;
in float vFloor;
out vec4 o;
uniform vec3 uEye;
uniform vec3 uTown;       // where the town's light comes from
uniform float uTownLight; // how strongly it lights the slopes
uniform vec3 uLampCol;
uniform float uLevel;
uniform float uTime;
uniform float uPxAngle;   // radians a canvas pixel covers at the middle of the view
void main() {
  vec2 fc = gl_FragCoord.xy;
  float dth = hash12(fc + fract(uTime) * 61.0) + hash12(fc * 1.37 + 11.0) - 1.0;
  // the shore is the lake's outline, not the lattice's: ground that lies inside the outline is water, and is
  // drawn as the water is (so the shore has no step and no gap, from any height)
  if (lakeAt(vPos.xy) > 0.5 && vPos.z < uLevel + 0.9) {
    o = vec4(waterAt(vec3(vPos.xy, uLevel), uEye, uTime) + dth / 255.0, 1.0);
    return;
  }
  vec3 n = normalize(mix(normalAt(vPos.xy), vec3(0.0, 0.0, 1.0), vFloor * 0.9));
  float open = texture(uHeight, gridUv(vPos.xy)).b * 255.0 / 128.0 - 1.0;   // -1 a hollow .. +1 a spur
  vec3 toEye = uEye - vPos;
  float dist = length(toEye);
  vec3 view = toEye / dist;
  float steep = 1.0 - n.z;
  float px = dist * uPxAngle;
  // the night: the slopes are dark forms. What shows is the forest's own grain, the valley's lamplight on the
  // faces turned to it, and a warm edge where a crest stands against the glow low in the sky behind it
  vec2 cr = crowns(vPos.xy, 9.5);
  float grain = mix(0.5, cr.x * (0.6 + 0.8 * cr.y), 1.0 - smoothstep(3.0, 9.0, px));
  vec3 toTown = uTown - vPos;
  float dTown = length(toTown);
  float facing = max(dot(n, toTown / dTown) * 0.8 + 0.2, 0.0);
  float town = uTownLight * facing * smoothstep(250.0, 1300.0, dTown) / (1.0 + dTown * dTown / 5.0e6);
  // the valley floor among the lamps is black to an eye full of lamplight, and so is the slope under the stairs
  float floorK = 1.0 - (1.0 - smoothstep(0.0, 0.05, steep)) * (1.0 - smoothstep(520.0, 640.0, vPos.z));
  float nearK = smoothstep(500.0, 1700.0, dist);
  vec3 low = skyColour(normalize(vec3(-view.xy, 0.06)));
  vec3 col = vec3(0.0135, 0.0125, 0.0135) * (0.55 + 0.9 * grain) * floorK;
  col += uLampCol * town * (0.016 + 0.034 * grain) * floorK * nearK;
  float rim = pow(1.0 - abs(dot(n, view)), 6.0) * smoothstep(0.1, 0.3, steep);
  col += low * rim * 0.16 * (1.0 - uDusk) * nearK;
  // the last snow, high on the flats, is the one pale thing: thin and broken
  float tex = fbm(vPos.xy * 0.02 + 3.0);
  float snow = smoothstep(1560.0, 1800.0, vPos.z + 160.0 * (tex - 0.5)) * (1.0 - smoothstep(0.16, 0.36, steep)) * smoothstep(0.46, 0.58, tex) * smoothstep(0.35, 0.6, vnoise(vPos.xy * 0.13));
  col += skyColour(vec3(0.0, 0.0, 1.0)) * snow * 0.3 * (1.0 - uDusk);
  // the evening: the same ground in the sky's light and the sun's
  if (uAmbient.b > 0.0005) col += eveningGround(vPos, n, open, px, vFloor);
  // the air between: far slopes take the colour of the sky low behind them
  float air = 1.0 - exp(-dist / mix(15000.0, 9000.0, uWash));
  col = mix(col, low * mix(0.55, 0.92, uDusk), air * mix(1.0, 0.45, uDusk));
  o = vec4(col + dth / 255.0, 1.0);
}
`;

export const LAKE_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;  // 0..1
uniform vec4 uBox;        // x0, y0, x1, y1
uniform float uLevel;
uniform mat4 uViewProj;
uniform vec3 uEye;
out vec3 vPos;
void main() {
  vPos = vec3(mix(uBox.xy, uBox.zw, aCorner), uLevel);
  gl_Position = uViewProj * vec4(vPos - uEye, 1.0);
}
`;

export const LAKE_FRAG =
  COMMON +
  SKY_FN +
  GROUND_FN +
  WATER_FN +
  /* glsl */ `
in vec3 vPos;
out vec4 o;
uniform vec3 uEye;
uniform float uTime;
void main() {
  // the plane is water inside the outline; outside it the ground shows (and is water itself where it lies inside)
  if (lakeAt(vPos.xy) < 0.5) discard;
  vec2 px = gl_FragCoord.xy;
  float d = hash12(px + fract(uTime) * 61.0) + hash12(px * 1.37 + 11.0) - 1.0;
  o = vec4(waterAt(vPos, uEye, uTime) + d / 255.0, 1.0);
}
`;

// The spruces. Two lattices, one shader. Round the track, every cell of a fine lattice holds a tree where the
// ground is forest (not the lake, the valley floor, rock, the track's own cutting). Across the lake, on the
// nearer hills, a coarser lattice holds a tree only where the slope turns away from the eye: there a tree
// stands against the sky or the wall behind, and the hill's edge is broken by spruce tops; on a slope that
// faces the eye a tree is dark on dark and is left out. No tree stands on the far ridge (its outline is the
// elevation model's, as the photograph has it) nor anywhere it would rise into the photograph's frame.
// Each is a flat cut-out turned to the eye: a narrow cone of drooping boughs, no two alike. Where each
// stands is drawn; that these slopes are spruce forest is the place's.
export const TREE_VERT =
  /* glsl */ `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec2 aCorner;   // x -1..1 across, y 0..1 up
uniform sampler2D uHeight;
uniform sampler2D uLake;
uniform ivec2 uGrid;
uniform vec4 uGeo;
uniform vec2 uZ;
uniform vec4 uLakeGeo;
uniform float uLevel;
uniform mat4 uViewProj;
uniform vec3 uEye;
uniform vec3 uRightLevel;  // the camera's right, level
uniform vec4 uField;       // the lattice: its south-west corner (x, y), a cell's metres, cells a side
uniform float uFar;        // 0 the lattice round the track, 1 the hills across the lake
uniform vec4 uNearBox;     // the fine lattice's box (x0, y0, x1, y1): the coarse one leaves it alone
uniform vec4 uTrack;       // the track: its foot (x, y) and its top (x, y)
uniform vec4 uKeep;        // the photograph's view from the top: eye z, azimuth, half-width (radians), the lowest altitude in frame (radians)
uniform vec2 uTopXY;
uniform vec2 uCut;         // the track's cutting: no spruce within x metres of the track, all of them from y
out vec2 vQ;
out vec3 vSeed;
out vec3 vRel;
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float heightAt(vec2 xy) {
  vec2 uv = (vec2((xy.x - uGeo.x) / uGeo.y, (uGeo.z - xy.y) / uGeo.w) + 0.5) / vec2(uGrid);
  vec4 t = textureLod(uHeight, uv, 0.0);
  return uZ.x + uZ.y * (t.r * 255.0 * 256.0 + t.g * 255.0) / 65535.0;
}
void main() {
  int n = int(uField.w);
  vec2 c = vec2(float(gl_InstanceID % n), float(gl_InstanceID / n));
  vec2 h = hash22(c + 0.5 + uFar * 19.0);
  vec2 h2 = hash22(c * 1.7 + 31.0);
  vec2 xy = uField.xy + (c + mix(0.08, -0.25, uFar) + mix(0.84, 1.5, uFar) * h) * uField.z;
  float z = heightAt(xy);
  vec2 grad = vec2(heightAt(xy + vec2(14.0, 0.0)) - heightAt(xy - vec2(14.0, 0.0)), heightAt(xy + vec2(0.0, 14.0)) - heightAt(xy - vec2(0.0, 14.0))) / 28.0;
  float slope = length(grad);
  float tall = mix(9.0, 21.0, h2.x * (0.4 + 0.6 * h2.x));
  float k = 1.0 - smoothstep(1.5, 2.3, slope);
  // the valley floor is the town's; the lake is the lake's; above the tree line stands none
  k *= smoothstep(uLevel + 15.0, uLevel + 24.0, z) * (1.0 - smoothstep(1500.0, 1700.0, z));
  vec2 luv = vec2((xy.x - uLakeGeo.x) * uLakeGeo.z, (uLakeGeo.y - xy.y) * uLakeGeo.w);
  if (luv.x > 0.0 && luv.y > 0.0 && luv.x < 1.0 && luv.y < 1.0 && textureLod(uLake, luv, 0.0).r > 0.3) k = 0.0;
  // the lattice's edge fades, so it never shows as a line
  vec2 edge = min(c, float(n) - 1.0 - c) / float(n);
  k *= smoothstep(0.0, 0.1, min(edge.x, edge.y));
  float dEye = distance(xy, uEye.xy);
  if (uFar < 0.5) {
    // the track's cutting is clear, the growth beside it young; and nothing right against the eye
    vec2 ab = uTrack.zw - uTrack.xy;
    float along = clamp(dot(xy - uTrack.xy, ab) / dot(ab, ab), -0.08, 1.12);
    float off = distance(xy, uTrack.xy + ab * along);
    // (the cutting is drawn wide: the climb is eighty minutes in twenty seconds, and a spruce closer than this
    // would cross the frame faster than the treads of the stair do; uCut is its near and far edge, metres)
    k *= smoothstep(uCut.x, uCut.y, off) * mix(0.5, 1.0, smoothstep(uCut.y, uCut.y + 110.0, off));
    k *= smoothstep(22.0, 40.0, dEye);
  } else {
    // only where the hill's surface turns from the eye (its edge against what is behind it), and not on the far ridge
    tall = mix(16.0, 32.0, h2.x * h2.x);
    vec3 nrm = normalize(vec3(-grad, 1.0));
    vec3 view = normalize(uEye - vec3(xy, z + tall));
    k *= 1.0 - smoothstep(0.06, 0.2, dot(nrm, view));
    k *= 1.0 - smoothstep(3300.0, 3700.0, distance(xy, uTopXY));
    if (xy.x > uNearBox.x && xy.y > uNearBox.y && xy.x < uNearBox.z && xy.y < uNearBox.w) k = 0.0;
    // a tree stands whole or not at all
    k = step(0.35, k);
  }
  // nothing stands into the photograph: a tree whose top would show from the top station in that frame is left out
  vec2 fromTop = xy - uTopXY;
  float dTop = length(fromTop);
  float azTop = atan(fromTop.x, fromTop.y);
  float dAz = abs(mod(azTop - uKeep.y + PI_, 2.0 * PI_) - PI_);
  float altTop = atan(z + tall - uKeep.x, max(dTop, 1.0));
  if (dAz < uKeep.z && altTop > uKeep.w) k = 0.0;
  tall *= k;
  float halfW = tall * (0.13 + 0.05 * h2.y + 0.05 * uFar);
  vec3 pos = vec3(xy, z - 1.2) + uRightLevel * (aCorner.x * halfW) + vec3(0.0, 0.0, aCorner.y * tall);
  vQ = aCorner;
  vSeed = vec3(h2.y, h.x, tall);
  vRel = pos - uEye;
  gl_Position = k > 0.02 ? uViewProj * vec4(vRel, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
`.replace(/PI_/g, '3.14159265359');

export const TREE_FRAG =
  COMMON +
  SKY_FN +
  /* glsl */ `
in vec2 vQ;
in vec3 vSeed;
in vec3 vRel;
out vec4 o;
uniform vec3 uAmbient;
uniform vec3 uRimCol;     // the valley's glow on a bough's edge
void main() {
  float v = vQ.y;
  float side = vQ.x < 0.0 ? 0.37 : 0.0;
  float tiers = 13.0 + 9.0 * vSeed.x;
  float s = v * tiers + side + vSeed.y * 5.0;
  float t = fract(s);
  // each tier of boughs its own reach, so no two trees and no two sides are alike
  float reach = 0.72 + 0.28 * fract(sin((floor(s) + side * 7.0) * 91.7 + vSeed.y * 40.0) * 43758.5453);
  // a narrow cone; each bough widest at its foot, drooping, and cut back toward the trunk above it
  float cone = pow(max(1.0 - v, 0.0), 0.9) * smoothstep(0.0, 0.05, v);
  float w = cone * mix(0.5, 1.0, t * t) * reach + 0.03;
  float u = abs(vQ.x);
  float aa = fwidth(u) + 0.5 * fwidth(w);
  float a = 1.0 - smoothstep(-aa, aa, u - w);
  if (a < 0.02) discard;
  // nearly black at night, with the glow caught along the boughs' outer edge; dark green in the evening
  float edge = 1.0 - smoothstep(0.0, 0.18 * cone + 0.02, w - u);
  vec3 col = vec3(0.0085, 0.009, 0.0085) + uRimCol * edge * (0.4 + 0.6 * v);
  col += uAmbient * vec3(0.135, 0.18, 0.115) * (0.5 + 0.7 * v) * (0.75 + 0.5 * t);
  // the air between, as on the slope it stands on
  float dist = length(vRel);
  vec3 low = skyColour(normalize(vec3(vRel.xy, 0.06 * length(vRel.xy))));
  float air = 1.0 - exp(-dist / mix(15000.0, 9000.0, uWash));
  col = mix(col, low * mix(0.55, 0.92, uDusk), air * mix(1.0, 0.45, uDusk));
  o = vec4(col, a);
}
`;

// A lamp: a hard point of light. Its size is the lamp's own at its distance, never under a canvas pixel;
// nothing spreads round it. In the mirror pass the same lamp is drawn at its reflection, drawn out along the
// line toward the eye and broken by the ripple. In the dusk each lamp comes on at its own height of the sun.
export const LAMP_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aLamp;    // power, colour index, seed, 0
uniform mat4 uViewProj;
uniform vec3 uEye;
uniform float uFocal;     // canvas px
uniform float uPx;
uniform float uMirror;    // 0 the lamp, 1 its reflection
uniform float uLevel;
uniform float uTime;
uniform float uWash;
uniform float uSunGeo;    // the sun's geometric altitude, degrees
uniform vec2 uFoot;       // the foot of the stairs
out vec3 vCol;
out vec3 vShape;          // core radius px, quad half-size px, mirror
out float vPower;
out float vSeed;
void main() {
  vec3 p = aPos;
  // over the smoothed valley floor by the foot of the stairs a lamp keeps its mast's height
  float dF = distance(p.xy, uFoot);
  p.z = max(p.z, mix(-1e4, uLevel + 3.4 + 9.0 * pow(clamp(1.0 - dF / 330.0, 0.0, 1.0), 1.6), 1.0 - smoothstep(480.0, 640.0, dF)));
  if (uMirror > 0.5) p.z = 2.0 * uLevel - p.z;
  vec3 rel = p - uEye;
  float dist = length(rel);
  float power = aLamp.x;
  int ci = int(aLamp.y + 0.5);
  vec3 col = ci == 0 ? vec3(1.0, 0.6, 0.22) : ci == 1 ? vec3(1.0, 0.84, 0.6) : ci == 2 ? vec3(0.78, 0.88, 1.0) : vec3(1.0, 0.7, 0.38);
  // street lamps come on together, a little after sunset; windows one by one through the dusk
  float thr = ci >= 2 ? -1.2 - 6.5 * aLamp.z : -3.3 - 1.5 * aLamp.z;
  float lampOn = 1.0 - smoothstep(thr - 0.35, thr + 0.35, uSunGeo);
  // a luminaire about four tenths of a metre across: its size on screen, never under a canvas pixel
  float true_ = 0.42 * uFocal / dist * (0.75 + 0.5 * power);
  float core = clamp(true_, 0.8 * max(uPx, 1.0), 3.6 * uPx);
  // what a distant lamp loses in size it loses in light, and the air takes more
  float far = clamp(true_ / (0.8 * max(uPx, 1.0)), 0.0, 1.0);
  float air = exp(-dist / mix(16000.0, 9000.0, uWash));
  float flick = 0.96 + 0.04 * sin(uTime * (2.0 + 5.0 * aLamp.z) + aLamp.z * 50.0);
  vPower = power * (0.34 + 0.66 * pow(far, 0.7)) * air * flick * lampOn;
  vCol = col;
  vSeed = aLamp.z;
  float half_ = core + 1.5;
  vShape = vec3(core, half_, uMirror);
  gl_Position = lampOn > 0.003 ? uViewProj * vec4(rel, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = uMirror > 0.5 ? max(core * 16.0, 10.0 * uPx) : half_ * 2.0;
}
`;

export const LAMP_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec3 vCol;
in vec3 vShape;
in float vPower;
in float vSeed;
uniform float uTime;
out vec4 o;
void main() {
  if (vShape.z > 0.5) {
    // the reflection: a narrow column, brightest at the mirror point, broken into dashes by the ripple
    float size = max(vShape.x * 16.0, 1.0);
    vec2 c = (gl_PointCoord - 0.5) * size;
    float across = 1.0 - smoothstep(vShape.x * 0.55, vShape.x * 0.55 + 1.0, abs(c.x));
    float along = exp(-abs(c.y) / (size * 0.16));
    float dash = smoothstep(0.35, 0.5, 0.5 + 0.5 * sin(c.y * 1.9 / max(vShape.x, 0.6) + uTime * (1.6 + vSeed) + vSeed * 40.0));
    float a = min(vPower * 2.2, 1.6) * across * along * dash * 0.7;
    o = vec4(vCol * a, 1.0);
    return;
  }
  vec2 c = (gl_PointCoord - 0.5) * (vShape.y * 2.0);
  float r = length(c);
  // a disc with a hard edge, one pixel of feather
  float core = 1.0 - smoothstep(vShape.x - 0.5, vShape.x + 0.5, r);
  vec3 col = mix(vCol, vec3(1.0, 0.98, 0.92), 0.3 * (1.0 - smoothstep(0.0, vShape.x, r)));
  o = vec4(col * min(vPower * 2.4, 1.2) * core, 1.0);
}
`;

// The main road's lit surface: a ribbon as wide as the road, lying on the ground, bright under each lamp and
// dimmer between (the light at each point is summed from the lamps that stand by it). Hard-edged: it is
// tarmac in lamplight, not a glow.
export const ROAD_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;     // the road's edge here
layout(location = 1) in vec2 aLight;   // the lamps' light on the road here, side (-1 or 1)
uniform mat4 uViewProj;
uniform vec3 uEye;
uniform vec2 uFoot;
uniform float uLevel;
out vec2 vLight;
out float vDist;
void main() {
  vec3 p = aPos;
  float dF = distance(p.xy, uFoot);
  p.z = mix(p.z, uLevel + 1.5 + 9.0 * pow(clamp(1.0 - dF / 330.0, 0.0, 1.0), 1.6), 1.0 - smoothstep(480.0, 640.0, dF));
  vec3 rel = p - uEye;
  vLight = aLight;
  vDist = length(rel);
  gl_Position = uViewProj * vec4(rel, 1.0);
}
`;

export const ROAD_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vLight;
in float vDist;
uniform float uSunGeo;
uniform float uWash;
uniform vec3 uAmbient;
out vec4 o;
void main() {
  float on = 1.0 - smoothstep(-4.4, -3.6, uSunGeo);
  float air = exp(-vDist / mix(16000.0, 9000.0, uWash));
  // the kerb the lamps stand on is the brighter side
  float l = min(vLight.x, 1.25);
  float light = (0.035 + 0.965 * l * l) * (0.84 + 0.16 * vLight.y) * air * on;
  // by day it is a pale line of tarmac (added over the ground's own colour)
  o = vec4(vec3(1.0, 0.8, 0.52) * light * 0.62 + uAmbient * 0.16, 1.0);
}
`;

// Fine lines (the rails, the treads' edges and grain, the swan): each segment a quad as wide as its line,
// feathered at the edge.
export const LINE_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aA;       // this end (camera space for the rails, a direction for the swan)
layout(location = 1) in vec3 aB;       // the other end
layout(location = 2) in vec4 aSide;    // side (-1 or 1), which end (0 or 1), width px, light
layout(location = 3) in vec4 aCol;
uniform mat4 uProj;       // camera space (or a direction) to clip
uniform vec2 uView;       // canvas px
uniform float uPx;
out vec4 vCol;
out float vAcross;
out float vHalf;
void main() {
  vec4 a = uProj * vec4(aA, 1.0);
  vec4 b = uProj * vec4(aB, 1.0);
  // keep both ends in front of the eye
  float near = 0.02;
  if (a.w < near && b.w < near) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  if (a.w < near) a = mix(a, b, (near - a.w) / (b.w - a.w));
  if (b.w < near) b = mix(b, a, (near - b.w) / (a.w - b.w));
  vec2 pa = a.xy / a.w * uView * 0.5;
  vec2 pb = b.xy / b.w * uView * 0.5;
  vec2 dir = pb - pa;
  float len = max(length(dir), 1e-4);
  dir /= len;
  vec2 nrm = vec2(-dir.y, dir.x);
  float half_ = max(aSide.z * uPx, 0.6) * 0.5 + 0.75;
  vec2 p = mix(pa, pb, aSide.y) + nrm * aSide.x * half_ + dir * (aSide.y * 2.0 - 1.0) * 0.5;
  vCol = aCol;
  vAcross = aSide.x * half_;
  vHalf = half_ - 0.75;
  // a hair nearer than the face the line lies on
  float z = mix(a.z / a.w, b.z / b.w, aSide.y) - 0.0004;
  gl_Position = vec4(p / (uView * 0.5), clamp(z, -1.0, 1.0), 1.0);
}
`;

export const LINE_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec4 vCol;
in float vAcross;
in float vHalf;
out vec4 o;
void main() {
  float a = 1.0 - smoothstep(vHalf - 0.25, vHalf + 0.75, abs(vAcross));
  // a line thinner than a pixel is a fainter line, not a narrower one
  a *= min(1.0, (vHalf * 2.0 + 0.4));
  o = vec4(vCol.rgb * vCol.a * a, vCol.a * a);
}
`;

// A picture laid on the screen: the spruce (its tracing), and a frame held over the next while it fades (the
// top over the first frames of the next climb; the climb over the dusk when the page is scrolled back up).
export const QUAD_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
uniform vec4 uRect;       // x0, y0, x1, y1 in clip space
uniform vec4 uUv;         // u0, v0, u1, v1
out vec2 vUv;
out vec2 vClip;
void main() {
  vUv = mix(uUv.xy, uUv.zw, aCorner);
  vClip = mix(uRect.xy, uRect.zw, aCorner);
  gl_Position = vec4(vClip, 0.0, 1.0);
}
`;

export const SPRUCE_FRAG =
  COMMON +
  /* glsl */ `
in vec2 vUv;
in vec2 vClip;
out vec4 o;
uniform sampler2D uTex;   // r: how brightly the needles were lit; a: the tree
uniform float uTime;
void main() {
  vec4 t = texture(uTex, vUv);
  // the tree is near black against the sky; its lower branches keep a little of the green the station's
  // lamp gave them, as the finished photograph does
  float low = smoothstep(0.4, 0.92, vUv.y);
  vec3 dark = vec3(0.012, 0.016, 0.014);
  vec3 lit = vec3(0.03, 0.2, 0.125) * t.r * t.r;
  vec3 col = dark + lit * (0.06 + 0.94 * low);
  float d = hash12(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5;
  o = vec4((col + d / 255.0) * t.a, t.a);
}
`;

export const FADE_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform float uAlpha;
void main() {
  o = vec4(texture(uTex, vUv).rgb * uAlpha, uAlpha);
}
`;

// Flat faces (the staircase's treads, rails and beams): one tone a face, solid, so the unlit stair is a
// black shape against the lake.
export const FACE_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;     // relative to the eye
layout(location = 1) in vec3 aCol;
uniform mat4 uProj;
out vec3 vCol;
void main() {
  vCol = aCol;
  gl_Position = uProj * vec4(aPos, 1.0);
}
`;

export const FACE_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec3 vCol;
out vec4 o;
void main() {
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  o = vec4(vCol + n / 255.0, 1.0);
}
`;
