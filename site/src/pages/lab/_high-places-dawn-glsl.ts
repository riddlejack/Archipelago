// The dawn's shader (lab/_high-places-dawn.ts): one fragment shader for the whole window, computing every pixel from
// where it looks. The camera stands where Jack stood in the lake on 28 April 2025, its eye EYE m over the water,
// looking across the lake toward the sunrise; nothing about it follows the scroll.
//
//  - Above the horizon: the sky (a clear dawn sky, its glow toward the sun), and the ground the panorama holds
//    (dawn-terrain.png, dawn-normal.png: Copernicus GLO-30 seen from that spot): shaded by the sky's blue, lit by the
//    sun only from the minute the sun clears that spot's own skyline, hazed with distance, snow above SNOW m.
//  - Below it: the lake. Every pixel is a point on the water; its surface tilts with the wind's ripple (catspaws
//    drifting downwind) and with the simulated water the visitor disturbs (components/room/water-sim.ts, in cm on
//    the lake's own plane), and gives back the sky and the ground above by Fresnel's law (held up a little, as a
//    still lake at dawn reads), over the lake's own dark green.
//  - Mist: a layer lying on the water, thick where the line of sight runs long and low through it, in drifting
//    wisps, none in the first tens of metres; lit by the sky, and toward the sun by the sun.
//  - The sun once it clears the ridge, its glare round the ridge's edge before, and the rays through the haze.
//  - Nothing is drawn under a photograph (uRect). The type that stands on this ground is dark: nothing is painted
//    darker than uFloor (relative luminance), a soft knee under it, so dark ink holds 4.5:1 everywhere.
//  - The foot: the ground goes out over uFade CSS px above uFoot (the canvas is premultiplied).
import { WATER_SIM_GLSL } from '../../components/room/water-sim';

export const MAX_RECTS = 24;

export const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

export const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;          // canvas, device px
uniform float uDpr;         // device px per CSS px
uniform vec2 uView;         // the window, CSS px
uniform vec3 uCam;          // yaw (radians), focal length (CSS px), the horizon's y (CSS px)
uniform float uEye;         // m over the water
uniform vec4 uPano;         // first bearing, bearings across, top elevation, elevations down (degrees)
uniform vec2 uDist;         // the terrain's distance encoding
uniform vec2 uAlt;          // the terrain's height encoding
uniform sampler2D uTerrain; // R distance, G minute lit, B steepness, A ground
uniform sampler2D uNormal;  // R east, G north, B height
uniform sampler2D uNoise;   // R value noise, GB its gradient, A a second noise; tiles
uniform float uMinute;      // minutes after 06:00
uniform vec3 uSun;          // toward the sun (x east, y up, z north)
uniform vec2 uSunPx;        // the sun in the window, CSS px (may be off it)
uniform float uSunVis;      // how much of the disc stands over the ridge
uniform float uRays;        // the rays' strength
uniform vec3 uSunLow;      // the sun's light low over the ridges, warm
uniform vec3 uZen, uHor, uGlow, uSunCol, uAmb, uMistCol, uBody;
uniform float uHaze;        // 1/m
uniform vec3 uMist;         // density (1/m), the layer's height (m), the near clear distance (m)
uniform float uMistLit;     // the sun on the mist, 0..1
uniform vec2 uWind;         // m/s on the plane, the camera's frame (x right, y forward)
uniform float uRipple;      // the ripple's strength (the wind's)
uniform float uT;           // seconds
uniform float uSnow;        // m
uniform float uFloor;
uniform float uCap;          // under dark photographs: nothing brighter than this (pale type)
uniform float uGain;         // 0 the dawn as it is, 1 its dark under dark photographs
uniform float uLook;         // 0 the misty dawn, 1 the backlit ridge as dark as the ferry and rays frames
uniform vec3 uRailBox;       // the rail's lines: right edge, foot (window CSS px), the floor's feather
uniform vec4 uType[8];       // words in the column on screen (window CSS px)
uniform int uTypeN;
uniform vec3 uNext[8];       // the afternoon's sky down the window, sRGB, at 0, 1/7 .. 1 of its height
uniform float uNextOn;
uniform vec3 uHazeCol;    // the morning's haze, what darks are lifted toward
uniform vec2 uFoot;         // the ground's foot (page CSS px), the stretch over which it becomes the afternoon's sky
uniform float uCanvasTop;   // the canvas's top on the page (CSS px): it rides the page
uniform float uScroll;      // the window's top on the page
uniform float uWinH;        // the window's height
uniform vec3 uBand;         // the dawn's view: its band's top on the page, its height, the blend into the water
uniform vec4 uDark;         // the darkened water under February: in from .x to .y, out from .z to .w (page px)
uniform vec2 uWindPx;       // the wind's drift on the water seen from above, px/s
uniform vec3 uWaterSky;     // the sky the water seen from above gives back (linear)
uniform vec3 uWaterDeep;    // the lake's own colour under it
uniform float uQuiet;
uniform float uFore;       // the water seen at a slant: the page's height to the water's (rings are ellipses)       // how much of the water's own play is kept under the rows (0 flat, 1 all)
uniform float uSimK;
uniform vec4 uRect[${MAX_RECTS}];
uniform int uRectN;
uniform float uDebug;
out vec4 o;
${WATER_SIM_GLSL}
const float PI = 3.14159265;
const float DEG = 0.01745329;
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 toSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float n2(vec2 p) { return textureLod(uNoise, p, 0.0).r; }
float fbm(vec2 p) { return 0.55 * n2(p) + 0.28 * n2(p * 2.03 + 0.31) + 0.17 * n2(p * 4.11 + 0.67); }

vec3 camRight, camFwd;
bool lobes = true; // the sky's narrow glow round the sun (left out of a reflection, which draws it as glitter)
float c0shade;
float litBehind;
// the world direction of a pixel (CSS px)
vec3 rayOf(vec2 px, out vec2 d) {
  d = vec2((px.x - uView.x * 0.5) / uCam.y, (uCam.z - px.y) / uCam.y);
  return normalize(camRight * d.x + vec3(0.0, d.y, 0.0) + camFwd);
}

vec3 skyCol(vec3 dir) {
  float e = max(dir.y, 0.0);
  vec3 c = mix(uHor, uZen, pow(e, 0.55));
  float cs = max(dot(dir, uSun), 0.0);
  // the glow toward the sun: a wide warm lobe low in the sky, and a tighter bright one round the disc
  c += uGlow * (0.45 * pow(cs, 5.0) * (1.0 - 0.6 * e) + (lobes ? 0.5 * pow(cs, 60.0) + 1.2 * pow(cs, 900.0) : 0.0));
  return c;
}

// the ground (or the sky) along a direction above the water: colour, and how far it is (m; 1e6 for the sky)
vec3 above(vec3 dir, float lod, out float dist, out float cover) {
  float b = atan(dir.x, dir.z) / DEG;
  // (the far shore stands at the horizon: the panorama's rows under it are water, which this does not draw)
  float el = max(asin(clamp(dir.y, -1.0, 1.0)) / DEG, 0.012);
  vec2 uv = vec2(mod(b - uPano.x + 720.0, 360.0) / uPano.y, (uPano.z - el) / uPano.w);
  vec3 sky = skyCol(dir);
  dist = 1e6;
  cover = 0.0;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return sky;
  vec4 t = textureLod(uTerrain, uv, lod);
  // the trees along every crest: the skyline is raised by crowns about 18 m tall and as wide, at the distance of
  // the ground just under it (the elevation model's 30 m cells round them off)
  if (t.a < 0.98 && lod < 1.0 && el > 0.35) {
    vec4 tb = textureLod(uTerrain, uv + vec2(0.0, 0.45 / uPano.w), lod);
    if (tb.a > 0.02) {
      float db = uDist.x * exp(tb.r * log(uDist.y / uDist.x));
      float crown = 18.0 / db / DEG;                       // degrees
      float bb = b / crown;
      float tree = n2(vec2(bb * 0.0625, 0.13)) * 0.6 + n2(vec2(bb * 0.17, 0.61)) * 0.4;
      float rise = crown * (0.25 + 0.95 * smoothstep(0.25, 0.8, tree)) * smoothstep(1.2, 4.0, crown * uCam.y * DEG);
      vec4 tr = textureLod(uTerrain, uv + vec2(0.0, rise / uPano.w), lod);
      if (tr.a > t.a) { t = vec4(tb.rgb, max(t.a, tr.a)); }
    }
  }
  cover = t.a;
  if (cover < 0.002) return sky;
  vec4 nn = textureLod(uNormal, uv, lod);
  float d = uDist.x * exp(t.r * log(uDist.y / uDist.x));
  dist = d;
  vec2 ne = nn.rg * 2.0 - 1.0;
  vec3 n = vec3(ne.x, sqrt(max(0.0, 1.0 - dot(ne, ne))), ne.y);
  float alt = uAlt.x + nn.b * 255.0 * uAlt.y;
  float steep = t.b;
  // the ground: forest, rock where it is steep, snow high where it can lie
  float tex = n2(uv * vec2(140.0, 52.0)) * 0.6 + n2(uv * vec2(520.0, 190.0)) * 0.4;
  vec3 alb = mix(vec3(0.055, 0.075, 0.062), vec3(0.17, 0.165, 0.16), smoothstep(0.55, 0.9, steep));
  float snow = smoothstep(uSnow - 120.0, uSnow + 160.0, alt + (tex - 0.5) * 260.0) * (1.0 - smoothstep(0.62, 0.85, steep));
  alb = mix(alb * (0.75 + 0.5 * tex), vec3(0.72, 0.75, 0.80), snow);
  float lit = smoothstep(-2.0, 3.0, uMinute - t.g * 255.0);
  float ndl = max(dot(n, uSun), 0.0);
  // shaded by the open sky (more on faces that look up, least on the ones that face us under the trees), lit by
  // the sun where it has reached
  float up = clamp(n.y, 0.0, 1.0);
  // the forest: crowns about CROWN m across wherever they are (each a little lit on its top, dark between), drawn
  // only where a crown is a few pixels wide
  float ang = atan(dir.x, dir.z);
  vec2 cq = vec2(ang, asin(clamp(dir.y, -1.0, 1.0)) * 2.2) * d / 18.0;
  float crownPx = 18.0 / d * uCam.y;
  float crowns = n2(cq / 16.0) * 0.65 + n2(cq / 7.0 + 0.5) * 0.35;
  float forest = (1.0 - smoothstep(0.55, 0.9, steep)) * (1.0 - snow) * smoothstep(2.5, 7.0, crownPx);
  c0shade = mix(1.0, 0.45 + 1.1 * smoothstep(0.3, 0.75, crowns), forest);
  // (the sky toward the sun is the bright part of it: a face turned that way, even in shade, takes more of it; the
  // spurs and gullies show by that)
  vec2 sh = normalize(uSun.xz + 1e-4);
  float toward = clamp(dot(normalize(n.xz + 1e-4), sh) * length(n.xz), -1.0, 1.0);
  float open = (1.9 + 3.0 * up * up) * (1.0 + 0.9 * toward) * (0.7 + 0.6 * tex);
  float near = 1.0 - smoothstep(1800.0, 4500.0, d);
  float look = mix(0.3, 1.0, uLook) * near;
  vec3 c = alb * 1.6 * c0shade * (uAmb * open * (1.0 - 0.45 * look) + uSunLow * ndl * lit * 4.0);
  litBehind = lit * smoothstep(0.0, 0.25, ndl + 0.1) * cover;
  // the air between: thick in the valley, thinner over the tops (the haze lies low), blue near, the low sky's pale
  // far; the layer the eye looks through to a top is averaged over the climb
  float dh = max(alt - uAlt.x - 10.0, 1.0) / 900.0;
  float thin = (1.0 - exp(-dh)) / dh;
  vec3 low = skyCol(normalize(vec3(dir.x, 0.03, dir.z)));
  float f = 1.0 - exp(-d * uHaze * (0.35 + 0.65 * thin) * (1.0 - 0.5 * look));
  vec3 hz = mix(uAmb * 1.05, low, smoothstep(0.2, 0.9, f));
  c = mix(c, hz, f);
  return mix(sky, c, smoothstep(0.0, 1.0, cover));
}

// The mist: a layer on the water whose density falls off with height (uMist.y m to 1/e), none in the first uMist.z m
// from the eye, in wisps that drift with the wind and rise. Along a line of sight from the eye that climbs g m a
// metre (falls, if negative) for a horizontal L m toward the camera-frame direction dirXZ: how much it hides.
float mistAlong(vec2 dirXZ, float g, float L) {
  float near = uMist.z;
  if (L <= near) return 0.0;
  float H = uMist.y;
  // where along it the layer is: for a ray that climbs, where it is about H up; otherwise its far part
  float s = g > 1e-4 ? clamp((H - uEye) / g, near, L) : mix(near, L, 0.7);
  float h = max(uEye + g * s, 0.0);
  // (in the eye's own angles, which do not race near the horizon: wisps long across and short in height, drifting
  // with the wind across the view and rising; a second, finer set where it is near)
  float bdeg = atan(dirXZ.x, dirXZ.y) / DEG;
  float hdeg = atan(h - uEye, s) / DEG;
  float drift = uWind.x * uT / max(s, 200.0) / DEG;   // degrees the wind has carried it across
  float a = fbm(vec2((bdeg - drift) * 0.013, hdeg * 0.07 - uT * 0.0012 + s * 0.00004));
  float bb = fbm(vec2((bdeg - drift * 1.3) * 0.04 + 3.7, hdeg * 0.2 - uT * 0.003 + s * 0.0001));
  float m = smoothstep(0.42, 0.82, a * 0.7 + bb * 0.45);
  // the density integrated along the line through the layer (closed form for an exponential layer)
  float len = min(L, 3000.0) - near;
  float h0 = uEye + g * near;
  float k = g * len / H;
  float col = abs(k) < 1e-3 ? len * exp(-h0 / H) : H / g * exp(-h0 / H) * (1.0 - exp(-k));
  return 1.0 - exp(-uMist.x * col * (0.08 + 2.6 * m));
}
vec3 mistLight(vec3 dir, float sunlit) {
  float cs = max(dot(dir, uSun), 0.0);
  float on = max(uMistLit, sunlit);
  return uMistCol + uGlow * (0.35 * pow(cs, 4.0) + 0.6 * pow(cs, 30.0)) * (0.35 + 0.65 * on) + uSunLow * on * (0.22 + 0.3 * pow(cs, 3.0));
}

// The dawn's view, once, in its band: px in the band (CSS px), the band as the camera's window (uView, uCam).
vec3 vista(vec2 px, vec2 pp, out float groundCover) {
  litBehind = 0.0;
  float yaw = uCam.x;
  camFwd = vec3(sin(yaw), 0.0, cos(yaw));
  camRight = vec3(cos(yaw), 0.0, -sin(yaw));
  vec2 d;
  vec3 dir = rayOf(px, d);
  vec3 col;
  groundCover = 0.0;
  float px2m = 1.0 / uCam.y; // radians per CSS px
  if (d.y > -0.0004) {
    // ------------------------------------------------------------------ above the water
    float dist, cover;
    litBehind = 0.0;
    col = above(dir, 0.0, dist, cover);
    groundCover = cover;
    float sunlitMist = litBehind * 0.85;
    // mist on the far water and against the shore, a low band; it runs up to its height
    float hor = sqrt(1.0 + d.x * d.x);
    float m = mistAlong(vec2(d.x, 1.0) / hor, d.y / hor, min(dist, 6000.0));
    col = mix(col, mistLight(dir, sunlitMist), m);
  } else {
    // ------------------------------------------------------------------ the water
    float t = uEye / -d.y;          // m forward to the point on the water
    vec2 P = vec2(d.x * t, t);      // the point, m right and forward of the eye
    float foot = t * t / (uEye * uCam.y); // m of water per CSS px down the window there
    float footX = t / uCam.y;
    // the wind's ripple: three scales of gradient noise in the plane, running downwind, in drifting patches
    vec2 wdir = normalize(uWind + 1e-5);
    mat2 toWind = mat2(wdir.y, wdir.x, -wdir.x, wdir.y);
    vec2 q = toWind * P;            // across, along the wind
    float paw = smoothstep(0.35, 0.8, fbm(q * vec2(0.035, 0.02) - vec2(0.0, uT * 0.05)));
    vec2 slope = vec2(0.0);
    float amp = uRipple * (0.12 + 0.88 * paw) * (0.25 + 0.75 * smoothstep(7.0, 30.0, t));
    for (int k = 0; k < 3; k++) {
      float L = k == 0 ? 2.4 : k == 1 ? 0.75 : 0.26;   // m: the noise's feature size at each scale
      float spd = sqrt(9.81 * L / 6.2832) * 0.6;       // m/s downwind, as waves that long run
      vec2 uvw = vec2(q.x / (L * 9.0), (q.y - spd * uT) / (L * 5.0)) + float(k) * 0.37;
      // (read with the texture's own filtering, anisotropic: far off, the ripple averages out down the window,
      // where it is foreshortened, and stays across it, so the reflections there break into level streaks)
      vec2 g = texture(uNoise, uvw).gb * 2.0 - 1.0;
      float vis = smoothstep(1.0, 4.0, L / footX);
      float a = amp * (k == 0 ? 0.05 : k == 1 ? 0.035 : 0.025) * vis;
      slope += transpose(toWind) * g * a;
    }
    // and a long, slow undulation under all of it (the lake is never quite a mirror)
    vec2 ug = textureLod(uNoise, vec2(q.x / 40.0, (q.y - 0.35 * uT) / 26.0) + 0.71, 0.0).gb * 2.0 - 1.0;
    slope += transpose(toWind) * ug * 0.02 * smoothstep(0.4, 2.0, 6.0 / max(foot, footX * 0.5));
    // the simulated water: cm on the plane (x right, y forward)
    vec4 s = waterSim(vec2(pp.x, pp.y / uFore));
    vec2 simSlope = s.xy * uSimK;
    slope += simSlope;
    // the surface's normal in the camera's frame, then the world's
    vec3 nc = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 n = normalize(camRight * nc.x + vec3(0.0, nc.y, 0.0) + camFwd * nc.z);
    vec3 r = reflect(dir, n);
    r.y = max(r.y, 0.002);
    r = normalize(r);
    // far off, the ripple's detail is finer than a pixel: the reflection is read blurred, as the eye sees it
    float lod = clamp(log2(max(foot * 4.0, 1e-4) / 0.02) - 2.0, 0.0, 4.5);
    float dist, cover;
    lobes = false;
    vec3 refl = above(r, lod, dist, cover);
    lobes = true;
    float open = 1.0 - smoothstep(0.0, 0.5, cover);
    // (the sky's glow round the sun, mirrored: the calm near water would give it back as one blinding disc)
    { float lr = lum(refl); refl *= lr > 0.75 ? (0.75 + 0.25 * (1.0 - exp(-(lr - 0.75) / 0.25))) / lr : 1.0; }
    groundCover = 1.0;
    // (and the mist it is seen through, mirrored)
    float rh = length(r.xz);
    vec2 rc = vec2(dot(r, camRight), dot(r, camFwd)) / max(rh, 1e-4);
    refl = mix(refl, mistLight(normalize(vec3(r.x, 0.02, r.z)), litBehind * 0.85), mistAlong(rc, r.y / max(rh, 1e-4), min(dist, 6000.0)));
    float cosI = max(dot(-dir, n), 0.0);
    float F = 0.02 + 0.98 * pow(1.0 - cosI, 5.0);
    // (a still lake at dawn: held up a little, as the photographs read; at the window's foot, where the water is a
    // few metres off and shallow, it shows its bed as it does under the tripod in IMG_1917)
    float shallow = 1.0 - smoothstep(3.5, 11.0, t);
    F = mix(mix(0.62, 1.0, F), mix(0.16, 1.0, F), shallow);
    vec3 body = uBody * (uAmb * 0.9 + 0.1);
    if (shallow > 0.0) {
      // stones a few centimetres across under a few tens of centimetres of water, moved by the surface's slope
      vec2 b = P + slope * 0.9;
      float st = n2(b * 0.95) * 0.6 + n2(b * 2.3 + 0.4) * 0.4;
      float gaps = smoothstep(0.35, 0.6, st);
      vec3 bed = mix(vec3(0.06, 0.065, 0.06), vec3(0.34, 0.31, 0.25), gaps) * (uAmb * 1.5 + 0.2);
      body = mix(body, bed, shallow * 0.85);
    }
    col = mix(body, refl, F);
    // what the visitor stirs up catches the bright sky toward the sun on the faces that turn to it and loses it on the
    // others (a mirror of a dark ridge would otherwise hide the rings in it)
    vec2 sunC = normalize(vec2(dot(uSun, camRight), dot(uSun, camFwd)) + 1e-4);
    float tilt = dot(simSlope, sunC) * -1.0 + simSlope.y * 0.6;
    col += (uGlow * 0.6 + uHor * 0.5) * clamp(tilt * 3.5, -0.35, 0.8);
    // the sun on the water once it is over the ridge: its glitter where the facets catch it
    // The sun's road on the water: the glow round the sun, mirrored, only where a facet of the ripple turns it to the eye:
    // a path that breaks into glitter with the catspaws, never one bright patch. (Before the sun is up, its glow over
    // the ridge does the same, fainter.)
    float cs = max(dot(r, uSun), 0.0);
    float lobe = 0.5 * pow(cs, 60.0) + 1.2 * pow(cs, 900.0);
    float sparkle = smoothstep(0.5, 0.9, n2(vec2(P.x * 3.1, P.y * 1.4) + vec2(0.0, uT * 0.35)) * 0.6 + n2(vec2(P.x * 7.3, P.y * 3.2) - vec2(uT * 0.21, 0.0)) * 0.4);
    float facets = smoothstep(0.003, 0.02, length(slope));
    col += uGlow * lobe * open * (0.18 + 2.4 * sparkle * facets);
    col += uSunCol * pow(cs, 2600.0) * 9.0 * facets * sparkle * uSunVis * open;
    // mist over the water, from the clear stretch at the shore out to the point
    float hor = sqrt(1.0 + d.x * d.x);
    float m = mistAlong(vec2(d.x, 1.0) / hor, d.y / hor, t * hor);
    col = mix(col, mistLight(normalize(vec3(dir.x, 0.02, dir.z)), 0.0), m);
  }
  // the glare round the sun, over whatever stands in front of it, and the rays through the haze
  vec2 sv = px - uSunPx;
  float rr = length(sv);
  float side = smoothstep(-0.02, 0.02, d.y + 0.02);
  col += uSunCol * uSunVis * (exp(-rr / 16.0) * 1.6 + exp(-rr / 120.0) * 0.18);
  col += uGlow * uRays * exp(-rr / 320.0) * 0.22;
  if (uRays > 0.001) {
    // the rays: the sun's light through the gaps in the ridge's trees, in the air over it (while the sun is behind the
    // ridge only the sky carries them; once it is up they reach down into the valley's haze too); broad and soft
    float a = atan(sv.y, sv.x);
    float st = n2(vec2(a * 1.3 + uT * 0.0025, 0.31)) * 0.6 + n2(vec2(a * 3.1 - uT * 0.002, 0.73)) * 0.4;
    float beams = smoothstep(0.38, 0.92, st) * exp(-rr / 650.0) * smoothstep(40.0, 260.0, rr);
    float air = mix(1.0 - smoothstep(0.0, 0.6, groundCover), 0.55, uSunVis);
    col += uGlow * beams * uRays * air * 0.32;
  }
  return col;
}

// The lake under the rows, seen from above and riding the page (pp: page CSS px): the dawn sky given back by a
// surface the wind ripples in drifting catspaws and the visitor stirs (water-sim.ts, in page px), over the lake's own
// colour, held quiet so the photographs stay the subject.
vec3 surface(vec2 pp) {
  vec2 w = uWindPx * uT;
  float paw = smoothstep(0.32, 0.8, fbm((pp + w * 0.5) / vec2(1100.0, 700.0)));
  vec2 g1 = texture(uNoise, (pp + w) / vec2(300.0, 170.0)).gb * 2.0 - 1.0;
  vec2 g2 = texture(uNoise, (pp + w * 1.3) / vec2(105.0, 60.0) + 0.37).gb * 2.0 - 1.0;
  vec2 g3 = texture(uNoise, (pp + w * 1.7) / vec2(38.0, 22.0) + 0.71).gb * 2.0 - 1.0;
  vec2 slope = (g1 * 0.045 + g2 * 0.03 + g3 * 0.018) * uRipple * (0.2 + 0.8 * paw);
  vec2 ug = textureLod(uNoise, pp / vec2(1700.0, 1100.0) + vec2(0.0, uT * 0.004) + 0.53, 0.0).gb * 2.0 - 1.0;
  slope += ug * 0.025;
  vec4 s = waterSim(vec2(pp.x, pp.y / uFore));
  vec2 simSlope = s.xy * uSimK;
  // (pressed toward a ceiling, as the sea's: the faint far rings stay readable and a splash is never a spike)
  simSlope /= 1.0 + length(simSlope) / 0.3;
  slope = slope * uQuiet + simSlope;
  // Seen from a little above, looking out over the water toward the sunrise, the surface gives back the sky about
  // twenty-five degrees up; a facet that tips toward the eye gives back sky higher up, one that tips away the low
  // sky and its glow, one turned toward the sun the glow round it. So a ring or a wake shows as the sky's own light
  // moving in it (lighter and darker bands, a glint on the side toward the sun), as rings on a still lake do, and
  // nothing is shaded like a relief.
  float e = clamp(0.44 - slope.y * 7.0, 0.03, 1.35);
  float az = slope.x * 7.0;
  vec3 dir = normalize(camRight * sin(az) * cos(e) + vec3(0.0, sin(e), 0.0) + camFwd * cos(az) * cos(e));
  vec3 refl = mix(uWaterSky, skyCol(dir), 0.55);
  float F = mix(0.62, 0.36, smoothstep(0.1, 0.9, e));
  vec3 col = mix(uWaterDeep, refl, F);
  // the facets turned just so give back the glow over the ridge: a soft glint along the crests on the side toward the
  // sun (a gradient for an edge, as light on water has), so stirred water shines and is not embossed
  vec2 sunP = normalize(vec2(dot(uSun, camRight), -dot(uSun, camFwd)) + 1e-4);
  vec2 dsl = slope - sunP * 0.085;
  float glint = exp(-dot(dsl, dsl) / (2.0 * 0.055 * 0.055));
  col += (uGlow * 0.5 + uWaterSky * 0.2) * glint * smoothstep(0.0, 0.08, length(simSlope));
  // once the sun is up, it glitters where the ripple's facets catch it
  float sparkle = smoothstep(0.62, 0.95, n2((pp + w * 2.0) / vec2(14.0, 9.0)) * 0.6 + n2((pp - w) / vec2(31.0, 17.0) + 0.4) * 0.4);
  col += uSunLow * sparkle * paw * uSunVis * 0.35;
  // a faint mist drifting over it
  float mi = smoothstep(0.45, 0.85, fbm((pp + w * 0.25) / vec2(1500.0, 520.0) + vec2(0.0, uT * 0.002)));
  col = mix(col, uMistCol * 0.95, mi * 0.22 * (0.4 + 0.6 * uMist.x / 0.0005));
  return col;
}

void main() {
  vec2 cp = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  vec2 pp = vec2(cp.x, uCanvasTop + cp.y);      // page px
  for (int i = 0; i < ${MAX_RECTS}; i++) {
    if (i >= uRectN) break;
    vec4 r = uRect[i];
    if (pp.x > r.x && pp.x < r.z && pp.y > r.y && pp.y < r.w) discard;
  }
  vec2 wp = vec2(pp.x, pp.y - uScroll);          // window px
  float yaw = uCam.x;
  camFwd = vec3(sin(yaw), 0.0, cos(yaw));
  camRight = vec3(cos(yaw), 0.0, -sin(yaw));
  float vy = pp.y - uBand.x;
  float wV = 1.0 - smoothstep(uBand.y - uBand.z, uBand.y + 40.0, vy);
  vec3 col = vec3(0.0);
  float groundCover = 1.0;
  float d = 1.0;
  if (wV > 0.001) col = vista(vec2(pp.x, vy), pp, groundCover);
  if (wV < 0.999) col = mix(surface(pp), col, wV);
  // under February's dark frames the water's gain goes down, page by page
  float g = smoothstep(uDark.x, uDark.y, pp.y) * (1.0 - smoothstep(uDark.z, uDark.w, pp.y));
  // a soft shoulder over the brightest light (the sun's glare and its reflection), so nothing burns out flat
  col = mix(col, 0.78 + 0.2 * (1.0 - exp(-(col - 0.78) / 0.2)), step(0.78, col));
  // Where type stands (the rail's lines, the words in the column) nothing is darker than the floor, so dark type
  // holds on every pixel there: what is darker is seen through more of the morning's haze (mixed toward the haze's
  // own colour until it is as light as the floor, with a soft knee). Elsewhere the darks are the dawn's own.
  float fr = uRailBox.z;
  float railM = uRailBox.x > 0.0 ? (1.0 - smoothstep(uRailBox.x, uRailBox.x + fr, wp.x)) * (1.0 - smoothstep(uRailBox.y, uRailBox.y + fr, wp.y)) : 0.0;
  float typeM = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= uTypeN) break;
    vec4 q = uType[i];
    vec2 dd = max(max(q.xy - wp, wp - q.zw), 0.0);
    typeM = max(typeM, 1.0 - smoothstep(0.0, fr, length(dd)));
  }
  // (where type stands the two inks have their own grounds: the floor holds for the dark ink while the gain is under
  // 0.45, and the cap for the pale ink is whole from 0.8; the blocks are away between, _high-places-dawn.ts)
  float typeK = max(railM, typeM);
  float floorK = typeK * (1.0 - smoothstep(0.45, 0.6, g));
  float L0 = lum(col);
  float K = uFloor + 0.1;
  if (L0 < K && floorK > 0.001) {
    float target = uFloor + (K - uFloor) * pow(max(L0, 0.0) / K, 0.8);
    float t = clamp((target - L0) / max(lum(uHazeCol) - L0, 1e-4), 0.0, 1.0);
    col = mix(col, uHazeCol, t * floorK);
  }
  // under dark photographs the ground's gain goes down: the same dawn, darker and bluer, nothing brighter than the cap
  if (g > 0.001) {
    vec3 dk = col * vec3(0.20, 0.23, 0.29);
    float Ld = lum(dk);
    dk *= min(1.0, uCap * 0.95 / max(Ld, 1e-4));
    col = mix(col, dk, g);
  }
  float capK = typeK * smoothstep(0.6, 0.8, g);
  if (capK > 0.001) {
    float Lc = lum(col);
    if (Lc > uCap * 0.95) col = mix(col, col * (uCap * 0.95 / Lc), capK);
  }
  if (uDebug > 0.5) col = vec3(fract(pp.y / 100.0));
  vec3 s8 = toSrgb(col);
  // the foot: the dawn's sky and the afternoon's are one sky at two hours; over its last uFoot.y px the picture
  // becomes the afternoon's own colours, height for height, so where the box ends the sky under it goes on
  if (uNextOn > 0.5) {
    float yy = clamp(wp.y / uWinH, 0.0, 1.0) * 7.0;
    int i0 = int(min(floor(yy), 6.0));
    vec3 nx = mix(uNext[i0], uNext[i0 + 1], yy - float(i0));
    s8 = mix(s8, nx, smoothstep(uFoot.x - uFoot.y, uFoot.x - 2.0, pp.y));
  }
  s8 += (hash(gl_FragCoord.xy + fract(uT)) - 0.5) / 255.0;
  o = vec4(s8, 1.0);
}`;
