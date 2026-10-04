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
// the valley station to 0 at the top; the wash also stands lower as it thins.
const SKY_FN = /* glsl */ `
uniform vec3 uNight[5];   // sRGB at the altitudes in uNightAlt, top first
uniform float uNightAlt[5];
uniform vec3 uWarm;       // the warm band low over the ridge
uniform vec3 uWashHi;     // the washed sky, high and low
uniform vec3 uWashLo;
uniform float uWash;
uniform float uTownAz;    // radians, where the town's glow is centred
vec3 nightSky(float alt) {
  vec3 c = uNight[0];
  for (int k = 0; k < 4; k++) {
    float t = clamp((uNightAlt[k] - alt) / max(uNightAlt[k] - uNightAlt[k + 1], 1e-3), 0.0, 1.0);
    c = mix(c, uNight[k + 1], t * t * (3.0 - 2.0 * t));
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
  return max(night, mix(night, wash, w));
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
  /* glsl */ `
in vec2 vNdc;
out vec4 o;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uFwd;
uniform vec2 uTan;        // tan of half the field, x and y
uniform mat3 uToPatch;    // (east, north, up) to the Milky Way patch's frame
uniform vec2 uPatchHalf;  // radians
uniform sampler2D uMw;
uniform float uMwGain;
uniform float uTime;
void main() {
  vec3 dir = normalize(uFwd + vNdc.x * uTan.x * uRight + vNdc.y * uTan.y * uUp);
  float alt = degrees(asin(clamp(dir.z, -1.0, 1.0)));
  vec3 col = skyColour(dir);
  // the Milky Way: Gaia's map, where the patch covers; it dims toward the horizon and under the wash
  vec3 q = uToPatch * dir;
  vec2 ll = vec2(atan(q.y, q.x), asin(clamp(q.z, -1.0, 1.0)));
  vec2 uv = vec2(0.5 - ll.x / (2.0 * uPatchHalf.x), 0.5 - ll.y / (2.0 * uPatchHalf.y));
  vec2 e = smoothstep(vec2(0.0), vec2(0.04), uv) * smoothstep(vec2(0.0), vec2(0.04), 1.0 - uv);
  if (q.x > 0.0 && e.x * e.y > 0.0) {
    vec3 m = texture(uMw, uv).rgb;
    // the map's floor (the sky away from the band) comes off and the band's own contrast is opened up; its
    // light is lifted a little toward blue-white, as the photograph has it
    float lum = dot(m, vec3(0.3, 0.55, 0.15));
    float band = max(lum - 0.15, 0.0) / 0.5;
    vec3 hue = mix(m / max(lum, 0.05), vec3(0.82, 0.88, 1.24), 0.5);
    vec3 light = hue * pow(band, 1.3) * 0.74;
    // a fine grain, fixed to the sky: the band is stars the eye cannot separate
    float g = 0.88 + 0.24 * hash12(floor(uv * vec2(8280.0, 7320.0)));
    float ext = exp(-0.32 * (1.0 / max(sin(radians(max(alt, 1.5))), 0.03) - 1.0));
    float seen = uMwGain * ext * (1.0 - 0.92 * washAt(alt, atan(dir.x, dir.y)));
    col += light * g * seen * e.x * e.y;
  }
  // the sky keeps under the brightness at which white type still reads on it (4.5 to 1 needs a ground under
  // 0.18 of white; the sky's light eases toward 0.166 and never passes it). The stars are drawn over this.
  float Y = dot(pow(col, vec3(2.2)), vec3(0.2126, 0.7152, 0.0722));
  float knee = 0.1;
  float top = 0.166;
  float Yc = Y < knee ? Y : knee + (top - knee) * (1.0 - exp(-(Y - knee) / (top - knee)));
  col *= pow(Yc / max(Y, 1e-5), 1.0 / 2.2);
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
out vec4 vCol;
out float vSize;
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
  // brightness: about a factor 1.6 per magnitude on screen (the eye's and the print's compression of 2.512)
  float b = pow(1.62, 5.9 - mag);
  // scintillation: stronger low down, each star on its own phase
  float ph = fract(sin(dot(aDir.xy, vec2(127.1, 311.7))) * 43758.5453);
  float tw = 1.0 + (0.1 + 0.25 * clamp(1.6 - alt / 14.0, 0.0, 1.0)) * sin(uTime * (3.1 + 4.3 * ph) + ph * 40.0) * sin(uTime * (1.3 + 2.1 * ph) + ph * 17.0);
  float a = b * seen * tw;
  // a faint star is a small dim point; a bright one grows a little and keeps a core
  float size = (1.25 + 0.9 * clamp(a, 0.0, 1.0) + 0.85 * sqrt(max(a - 1.0, 0.0))) * uPx;
  vSize = max(size * 2.0, 2.0);
  vCol = vec4(aStar.yzw, min(a, 1.0) * (0.55 + 0.45 * clamp(a, 0.0, 1.0)));
  vec4 p = uViewProj * vec4(d, 0.0);
  gl_Position = (d.z > -0.02 && seen > 0.002) ? vec4(p.xy, 0.0, p.w) : vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = vSize + 2.0;
}
`;

export const STAR_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec4 vCol;
in float vSize;
out vec4 o;
void main() {
  vec2 c = (gl_PointCoord - 0.5) * (vSize + 2.0);
  float r = length(c);
  float s = vSize * 0.25;
  float core = exp(-r * r / (2.0 * s * s));
  // bright stars keep a white heart
  vec3 col = mix(vCol.rgb, vec3(1.0), 0.35 * core * vCol.a);
  o = vec4(col * vCol.a * core, 1.0);
}
`;

// The ground: one lattice vertex per half cell of the elevation model, its height read from the height
// texture with a Catmull-Rom filter (so a ridge 5 km off has no facets), lit by the town from below.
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
out vec3 vPos;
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
  // the canopy's edge: a few metres of roughness, each lattice point its own, where trees stand
  float rough = fract(sin(dot(vec2(aCell), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  z += rough * 5.0 * (1.0 - smoothstep(1650.0, 1850.0, z));
  vec2 xy = vec2(uGeo.x + g.x * uGeo.y, uGeo.z - g.y * uGeo.w);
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
uniform sampler2D uLake;  // r: the lake (shore at 0.5), g: lamplight on the ground
uniform ivec2 uGrid;
uniform vec4 uGeo;
uniform vec2 uZ;
uniform vec4 uLakeGeo;    // x0, y1, 1 / width in metres, 1 / height in metres
uniform vec4 uHush;       // x, y of the valley station; inside the first radius no lamp is drawn, beyond the second all are
float heightAt(vec2 xy) {
  vec2 uv = (vec2((xy.x - uGeo.x) / uGeo.y, (uGeo.z - xy.y) / uGeo.w) + 0.5) / vec2(uGrid);
  vec4 t = texture(uHeight, uv);
  return uZ.x + uZ.y * (t.r * 255.0 * 256.0 + t.g * 255.0) / 65535.0;
}
vec2 lakeAt(vec2 xy) {
  vec2 uv = vec2((xy.x - uLakeGeo.x) * uLakeGeo.z, (uLakeGeo.y - xy.y) * uLakeGeo.w);
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec2(0.0);
  vec2 t = texture(uLake, uv).rg;
  return vec2(t.r, t.g * smoothstep(uHush.z, uHush.w, distance(xy, uHush.xy)));
}
`;

export const LAND_FRAG =
  COMMON +
  SKY_FN +
  GROUND_FN +
  /* glsl */ `
in vec3 vPos;
out vec4 o;
uniform vec3 uEye;
uniform vec3 uTown;       // where the town's light comes from
uniform float uTownLight; // how strongly it lights the slopes
uniform vec3 uLampCol;
uniform float uLevel;
uniform float uTime;
void main() {
  vec2 lk = lakeAt(vPos.xy);
  if (lk.r > 0.5 && vPos.z < uLevel) discard;
  // the slope: central differences half a cell either way
  vec2 e = vec2(uGeo.y, uGeo.w) * 0.5;
  float hx = heightAt(vPos.xy + vec2(e.x, 0.0)) - heightAt(vPos.xy - vec2(e.x, 0.0));
  float hy = heightAt(vPos.xy + vec2(0.0, e.y)) - heightAt(vPos.xy - vec2(0.0, e.y));
  vec3 n = normalize(vec3(-hx / (2.0 * e.x), -hy / (2.0 * e.y), 1.0));
  vec2 uv = (vec2((vPos.x - uGeo.x) / uGeo.y, (uGeo.z - vPos.y) / uGeo.w) + 0.5) / vec2(uGrid);
  float open = texture(uHeight, uv).b * 255.0 / 128.0 - 1.0;   // -1 a hollow .. +1 a spur
  vec3 toEye = uEye - vPos;
  float dist = length(toEye);
  vec3 view = toEye / dist;
  float steep = 1.0 - n.z;
  // what the ground is: forest on the slopes, pale rock where it is steep, the last snow high up
  float tex = fbm(vPos.xy * 0.011) * 0.55 + fbm(vPos.xy * 0.06 + 7.0) * 0.45;
  float rock = smoothstep(0.26, 0.44, steep + 0.14 * (tex - 0.5));
  vec3 albedo = mix(vec3(0.42, 0.47, 0.4) * (0.78 + 0.44 * tex), vec3(0.95, 0.9, 0.84) * (0.8 + 0.4 * tex), rock);
  float snow = smoothstep(1560.0, 1800.0, vPos.z + 160.0 * (tex - 0.5)) * (1.0 - smoothstep(0.2, 0.42, steep)) * smoothstep(0.42, 0.62, fbm(vPos.xy * 0.02 + 3.0));
  albedo = mix(albedo, vec3(1.35, 1.4, 1.5), snow * 0.7);
  // light: the night sky from above, and the town from below. The town's light reaches the far slopes; under
  // its own lamps the ground is lit by the lamps (the light map), not by this
  vec3 toTown = uTown - vPos;
  float dTown = length(toTown);
  float facing = max(dot(n, toTown / dTown) * 0.8 + 0.2, 0.0);
  float town = uTownLight * facing * smoothstep(250.0, 1300.0, dTown) / (1.0 + dTown * dTown / 5.0e6);
  float hollow = 0.7 + 0.3 * clamp(open * 3.0, -1.0, 1.0);
  vec3 zenith = skyColour(vec3(0.0, 0.0, 1.0));
  // the valley floor among the lamps is dark to an eye full of lamplight
  float floorK = 1.0 - 0.72 * (1.0 - smoothstep(0.0, 0.05, steep)) * (1.0 - smoothstep(520.0, 640.0, vPos.z));
  vec3 col = albedo * (zenith * (0.3 + 0.3 * n.z) * floorK + uLampCol * town * 0.5) * hollow;
  // lamplight on the ground by the streets
  // (a far town's pools are smaller than a pixel: there the light is the glow of the whole street)
  col += uLampCol * lk.g * (0.15 + 0.1 * albedo) * mix(1.0, 2.6, smoothstep(700.0, 2400.0, dist));
  // the air between: far slopes take the colour of the sky low behind them
  vec3 low = skyColour(normalize(vec3(-view.xy, 0.06)));
  float air = 1.0 - exp(-dist / mix(30000.0, 11000.0, uWash));
  col = mix(col, low * 0.55, air);
  vec2 px = gl_FragCoord.xy;
  float d = hash12(px + fract(uTime) * 61.0) + hash12(px * 1.37 + 11.0) - 1.0;
  o = vec4(col + d / 255.0, 1.0);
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

// The lake: a mirror with a ripple. Each point shows the sky, or the dark slope, that its mirrored ray meets;
// the ripple smears that up and down, in streaks that lie across the line of sight.
export const LAKE_FRAG =
  COMMON +
  SKY_FN +
  GROUND_FN +
  /* glsl */ `
in vec3 vPos;
out vec4 o;
uniform vec3 uEye;
uniform float uTime;
uniform vec3 uLampCol;
void main() {
  vec2 lk = lakeAt(vPos.xy);
  vec3 toEye = uEye - vPos;
  float dist = length(toEye);
  vec3 view = toEye / dist;
  vec2 out2 = -normalize(toEye.xy);                 // away from the eye, level
  // water where the outline says so, here or where this line of sight reaches the shallow bed just beyond
  // (the ground under the outline is a metre and a half down, so the shore has no gap seen from the land)
  float reach = min(1.6 * length(view.xy) / max(view.z, 0.02), 40.0);
  if (lk.r < 0.5 && lakeAt(vPos.xy + out2 * reach).r < 0.5) discard;
  float along = dot(vPos.xy - uEye.xy, out2);
  float across = dot(vPos.xy - uEye.xy, vec2(-out2.y, out2.x));
  // ripples: long across the line of sight, short along it; where one is smaller than a pixel it averages out
  float fine = clamp(1.0 - fwidth(along) * 0.09, 0.0, 1.0);
  float rip = (fbm(vec2(across * 0.035, along * 0.26 - uTime * 0.22)) - 0.47) * fine;
  float slow = fbm(vec2(across * 0.004 + 3.0, along * 0.012 + uTime * 0.02)) - 0.47;
  float lift = 2.0 * (rip * 0.075 + slow * 0.03);
  vec3 r = normalize(vec3(-view.xy, max(view.z + lift, 0.003)));
  // does the mirrored ray meet the slopes?
  float hit = 0.0;
  float t = 60.0;
  vec2 dirXY = normalize(r.xy);
  float rise = r.z / max(length(r.xy), 1e-4);
  for (int k = 0; k < 15; k++) {
    float ground = heightAt(vPos.xy + dirXY * t) - (vPos.z + rise * t);
    hit = max(hit, smoothstep(0.0, 10.0 + t * 0.02, ground));
    t *= 1.46;
  }
  vec3 sky = skyColour(r);
  vec3 land = skyColour(vec3(0.0, 0.0, 1.0)) * 0.16;
  float fres = 0.03 + 0.97 * pow(1.0 - clamp(view.z + lift * 0.5, 0.0, 1.0), 5.0);
  vec3 col = mix(sky, land, hit) * fres * 0.9 + vec3(0.008, 0.012, 0.017);
  // lamplight spilling onto the water at the shore
  col += uLampCol * lk.g * 0.2;
  vec2 px = gl_FragCoord.xy;
  float d = hash12(px + fract(uTime) * 61.0) + hash12(px * 1.37 + 11.0) - 1.0;
  o = vec4(col + d / 255.0, 1.0);
}
`;

// A lamp: a small hard light with a little glare. In the mirror pass the same lamp is drawn at its
// reflection, drawn out along the line toward the eye and broken by the ripple.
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
out vec3 vCol;
out vec3 vShape;          // core radius px, glare radius px, mirror
out float vPower;
out float vSeed;
void main() {
  vec3 p = aPos;
  if (uMirror > 0.5) p.z = 2.0 * uLevel - p.z;
  vec3 rel = p - uEye;
  float dist = length(rel);
  float power = aLamp.x;
  int ci = int(aLamp.y + 0.5);
  vec3 col = ci == 0 ? vec3(1.0, 0.63, 0.25) : ci == 1 ? vec3(1.0, 0.82, 0.56) : ci == 2 ? vec3(0.82, 0.9, 1.0) : vec3(1.0, 0.72, 0.4);
  // a luminaire about half a metre across: its size on screen, never under a canvas pixel
  float core = clamp(0.3 * uFocal / dist, 1.05 * uPx, 3.2 * uPx);
  // what a distant lamp loses in size it loses in light (inverse square past 500 m), and the air takes more
  float far = min(1.0, 500.0 / dist);
  float air = exp(-dist / mix(16000.0, 9000.0, uWash));
  float flick = 0.95 + 0.05 * sin(uTime * (2.0 + 5.0 * aLamp.z) + aLamp.z * 50.0);
  vPower = power * (0.62 + 0.38 * far * far) * air * flick;
  // glare: a small bloom round the brighter, nearer lamps; wider inside the town's own haze
  float glare = core * (2.6 + 2.6 * power) + (1.0 + 2.5 * uWash) * uPx * power * far;
  vCol = col;
  vSeed = aLamp.z;
  vShape = vec3(core, glare, uMirror);
  gl_Position = uViewProj * vec4(rel, 1.0);
  gl_PointSize = uMirror > 0.5 ? max(core * 16.0, 10.0 * uPx) : glare * 2.0 + 2.0;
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
    float across = exp(-c.x * c.x / (2.0 * vShape.x * vShape.x * 0.8));
    float along = exp(-abs(c.y) / (size * 0.16));
    float dash = 0.35 + 0.65 * smoothstep(0.25, 0.75, 0.5 + 0.5 * sin(c.y * 1.9 / max(vShape.x, 0.6) + uTime * (1.6 + vSeed) + vSeed * 40.0));
    float a = min(vPower * 2.2, 1.6) * across * along * dash * 0.8;
    o = vec4(vCol * a, 1.0);
    return;
  }
  vec2 c = (gl_PointCoord - 0.5) * (vShape.y * 2.0 + 2.0);
  float r = length(c);
  float q = r / vShape.x;
  float core = exp(-q * q * q * 0.9);
  float g = r / vShape.y;
  float glare = 0.14 / (1.0 + 18.0 * g * g) * (1.0 - smoothstep(0.6, 1.0, g));
  vec3 col = mix(vCol, vec3(1.0, 0.97, 0.9), 0.6 * core);
  o = vec4(col * min(vPower * 2.2, 1.6) * (core + glare), 1.0);
}
`;

// Fine lines (the rails, the treads, the swan): each segment a quad as wide as its line, feathered at the edge.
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

// A picture laid on the screen: the spruce (its tracing), and the last frame of the top held over the first
// frames of the next climb while it fades.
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

// Flat faces (the staircase's treads, rails and beams): lit per corner, solid, so the unlit stair is a black
// shape against the lake.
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
