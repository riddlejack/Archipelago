// Shaders for _shafts.ts (the light inside St Peter's dome). The building is one signed distance field, set out from
// the measurements in _shafts-data.ts (its header lists the sources and what is estimated); everything is in the
// building's frame: x along the long axis toward the nave, y to its left, z up, metres, the origin on the floor under
// the dome's axis. The view is a plain (rectilinear) wide lens from the inside gallery, so a straight shaft stays straight.
//
//  SCENE      the distance field
//  GROUND_FS  the stone, its light (the sun through the windows, the windows' daylight, the light thrown back from
//             where a shaft lands) and the shafts themselves as lit air; also the depth the motes are hidden by
//  SHADOW_FS  how far each ray of each shaft travels before it meets stone (a small map per window)
//  COPY_FS   a tile's ground copied from its texture
//  MOTE_VS/FS the dust: points, bright only inside a shaft

export const QUAD_VS = `#version 300 es
layout(location=0) in vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

const SCENE = `
const float PI = 3.14159265359;
float sdBox2(vec2 p, vec2 c, vec2 h){ vec2 d = abs(p - c) - h; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float sdBox3(vec3 p, vec3 c, vec3 h){ vec3 d = abs(p - c) - h; return length(max(d, 0.0)) + min(max(d.x, max(d.y, d.z)), 0.0); }
// air inside a ring of the building: closer to the axis than R, between two heights. Each ring runs on through
// every neighbour at least as wide as itself, so no two meet at a seam inside the air.
float slab(vec2 q, float R, float z0, float z1){ return sdBox2(q, vec2((R - 40.0) * 0.5, (z0 + z1) * 0.5), vec2((R + 40.0) * 0.5, (z1 - z0) * 0.5)); }

// the drum from the ring over the pendentives up: (distance from the axis, height)
float airDrum(vec2 q){
  float d = slab(q, 20.68, 45.0, 48.4);
  d = min(d, slab(q, 20.4, 45.0, 50.95));
  d = min(d, slab(q, 20.83, 49.12, 50.95));
  d = min(d, slab(q, 20.39, 45.0, 52.12));
  d = min(d, slab(q, 19.9, 45.0, 52.35));
  d = min(d, slab(q, 19.15, 45.0, 81.0));
  d = min(d, slab(q, 21.1, 53.36, 56.8));
  d = min(d, slab(q, 20.97, 53.36, 72.25));
  d = min(d, slab(q, 21.65, 57.4, 70.7));
  d = min(d, slab(q, 21.45, 57.4, 71.95));
  d = min(d, slab(q, 21.6, 71.3, 71.95));
  d = min(d, slab(q, 21.1, 57.4, 72.25));
  d = min(d, slab(q, 20.67, 53.36, 81.0));
  d = min(d, slab(q, 21.61, 72.72, 81.0));
  d = min(d, slab(q, 21.7, 76.0, 81.0));
  d = min(d, max(length(vec2(q.x + 1.635, q.y - 78.98)) - 23.265, 80.0 - q.y));
  return d;
}
float oct(vec2 p, float inset){ vec2 a = abs(p); return max(max(a.x, a.y) - (20.8 - inset), (a.x + a.y) * 0.70710678 - (23.4 - inset)); }
// the crossing under the drum: the octagon between the piers, their entablature, the pendentives' sphere
float airCross(vec3 p){
  float o = oct(p.xy, 0.0);
  float d = max(o, abs(p.z - 12.8) - 12.8);
  d = min(d, max(oct(p.xy, 0.3), abs(p.z - 14.7) - 14.7));
  d = min(d, max(oct(p.xy, 1.1), abs(p.z - 21.0) - 21.0));
  float sp = p.z > 33.6 ? length(p - vec3(0.0, 0.0, 33.6)) - 24.74 : length(p.xy) - 24.74;
  vec2 a = abs(p.xy);
  d = min(d, max(max(max(a.x, a.y) - 20.8, sp), abs(p.z - 39.25) - 7.85));
  d = min(d, max(length(p.xy) - 19.0, abs(p.z - 30.0) - 30.0));
  return d;
}
// the four arms' vaults
float airArm(vec3 p){
  vec2 a = abs(p.xy);
  float al = max(a.x, a.y), la = min(a.x, a.y);
  float sec = p.z > 33.6 ? length(vec2(la, p.z - 33.6)) - 12.3 : la - 12.3;
  return max(max(sec, -p.z), max(19.5 - al, al - 75.0));
}
// a point in the nearest window's own frame: (out from the axis, across clockwise, which window)
vec3 winLocal(vec3 p){
  float a = atan(p.x, p.y);
  float k = floor((a - PI * 0.5) / (PI / 8.0) + 0.5);
  float b = PI * 0.5 + k * PI / 8.0;
  float s = sin(b), c = cos(b);
  return vec3(p.x * s + p.y * c, p.x * c - p.y * s, k);
}
// the opening through the wall: inner frame, the sloping sill and the recess, the glazed frame
float airWin(vec3 q){
  float a = sdBox3(q, vec3(21.8, 0.0, 63.035), vec3(0.8, 1.65, 2.535));
  float b = max(sdBox3(q, vec3(23.07, 0.0, 63.6), vec3(0.6, 1.65, 3.2)), (60.5 + 0.5 * (q.x - 22.5) - q.z) * 0.894);
  float c = sdBox3(q, vec3(23.475, 0.0, 63.885), vec3(0.475, 1.52, 2.535));
  float core = sdBox3(q, vec3(22.475, 0.0, 63.46), vec3(1.475, 1.52, 2.11));
  return min(min(a, core), min(b, c));
}
// the frame round the opening and its pediment: segmental on the axes and diagonals, triangular between
float winFrame(vec3 q, float k){
  float fr = sdBox3(q, vec3(21.62, 0.0, 63.2), vec3(0.2, 2.0, 3.2));
  float bar = sdBox3(q, vec3(21.55, 0.0, 66.85), vec3(0.3, 2.45, 0.25));
  float ped;
  if (mod(abs(k), 2.0) < 0.5) ped = max(max(length(vec2(q.y, q.z - 65.94)) - 2.76, 67.05 - q.z), abs(q.x - 21.55) - 0.3);
  else ped = max(max((abs(q.y) * 2.2 + (q.z - 67.1) * 2.45 - 5.39) / 3.293, 67.05 - q.z), abs(q.x - 21.55) - 0.3);
  float d = min(fr, min(bar, ped));
  return max(d, -sdBox3(q, vec3(21.5, 0.0, 63.035), vec3(1.3, 1.65, 2.535)));
}
// the pairs of pilasters between the windows, and the entablature breaking forward over each pair
float pilasters(vec3 p, out float across){
  float a = atan(p.x, p.y);
  float k = floor((a - PI * 0.5 - PI / 16.0) / (PI / 8.0) + 0.5);
  float b = PI * 0.5 + PI / 16.0 + k * PI / 8.0;
  float s = sin(b), c = cos(b);
  float xr = p.x * s + p.y * c, u = p.x * c - p.y * s;
  across = u;
  vec3 q = vec3(xr, abs(u), p.z);
  float d = sdBox3(q, vec3(21.56, 0.975, 64.05), vec3(0.3, 0.725, 6.65));
  d = min(d, sdBox3(q, vec3(21.5, 0.975, 57.8), vec3(0.34, 0.82, 0.4)));
  d = min(d, sdBox3(q, vec3(21.5, 0.975, 70.15), vec3(0.4, 0.9, 0.55)));
  d = min(d, sdBox3(q, vec3(21.3, 0.0, 71.5), vec3(0.45, 1.95, 0.8)));
  d = min(d, sdBox3(q, vec3(21.0, 0.0, 72.48), vec3(0.6, 2.1, 0.24)));
  return d;
}
// the gallery's rail: a top rail, a lower one and posts
float rail(vec3 p){
  float r = length(p.xy);
  float top = length(vec2(r - 19.25, p.z - 54.46)) - 0.035;
  float mid = length(vec2(r - 19.25, p.z - 53.9)) - 0.018;
  float a = atan(p.x, p.y);
  float b = (floor(a / (PI / 40.0)) + 0.5) * (PI / 40.0);
  float post = max(length(p.xy - 19.25 * vec2(sin(b), cos(b))) - 0.028, abs(p.z - 53.9) - 0.56);
  return min(top, min(mid, post));
}
float map(vec3 p){
  float r = length(p.xy);
  float air = min(airDrum(vec2(r, p.z)), min(airCross(p), airArm(p)));
  float d;
  if (p.z > 55.5 && p.z < 74.5 && r > 18.3) {
    vec3 w = winLocal(p);
    vec3 q = vec3(w.x, w.y, p.z);
    d = -min(air, airWin(q));
    d = min(d, winFrame(q, w.z));
    float u;
    d = min(d, pilasters(p, u));
  } else d = -air;
  if (p.z > 52.4 && p.z < 57.0 && r > 17.0 && r < 21.5) d = min(d, rail(p));
  return d;
}
`;

/** The beams' uniforms and a point's place in a beam, shared by the ground and the motes. */
const BEAMS = `
uniform vec3 uSun;            // the direction sunlight travels
uniform vec4 uBeamRect[4];    // u0, u1, h0, h1 at the inner frame's plane
uniform vec4 uBeamGeo[4];     // the window's bearing (rad), sideways and rise per metre outward, 1 where sun comes through
uniform vec4 uBeamK[4];       // edge scales across and up, the window's number, the beam's longest reach
uniform vec4 uBeamOn;         // how far each beam has come on (the way in brings them on one after another): 0 to 1
uniform sampler2D uShadow;    // 4 maps side by side: how far each ray goes before stone
// (across, height, distance along) of a point in beam i
vec3 beamAt(vec3 p, int i){
  float b = uBeamGeo[i].x;
  vec2 er = vec2(sin(b), cos(b));
  float s = (dot(p.xy, er) - 21.5) / dot(uSun.xy, er);
  vec3 q = p - s * uSun;
  return vec3(q.x * er.y - q.y * er.x, q.z, s);
}
float edge(float x, float w){ return smoothstep(-0.5 * w, 0.5 * w, x); }
// how much of the sun's disc a point of beam i sees through the opening (0 to 1): the shaft's shape, soft by the
// sun's own width (0.53 degrees: 0.0093 m per metre travelled)
float beamShape(vec3 c, int i){
  vec4 R = uBeamRect[i];
  float w = 0.035 + 0.0093 * max(c.z, 0.0);
  return edge((c.x - R.x) * uBeamK[i].x, w) * edge((R.y - c.x) * uBeamK[i].x, w) * edge((c.y - R.z) * uBeamK[i].y, w) * edge((R.w - c.y) * uBeamK[i].y, w);
}
// the glazing bars' shadow in beam i (four uprights, six cross bars, 0.06 m): sharp at the window, gone within some
// thirty feet as the sun's width washes it out
float beamBars(vec3 c, int i){
  float w = 0.03 + 0.0093 * (max(c.z, 0.0) + 2.4);
  float ug = c.x + 2.4 * uBeamGeo[i].y + 1.52, hg = c.y + 2.4 * uBeamGeo[i].z - 61.35;
  float du = abs(fract(ug / 0.608 + 0.5) - 0.5) * 0.608 * uBeamK[i].x;
  float dh = abs(fract(hg / 0.7243 + 0.5) - 0.5) * 0.7243 * uBeamK[i].y;
  float a = min(1.0, 0.06 / w);
  return (1.0 - a * max(0.0, 1.0 - du / w)) * (1.0 - a * max(0.0, 1.0 - dh / w));
}
float beamReach(vec3 c, int i){
  vec4 R = uBeamRect[i];
  vec2 t = clamp(vec2((c.x - R.x) / max(R.y - R.x, 0.01), (c.y - R.z) / max(R.w - R.z, 0.01)), 0.02, 0.98);
  return texture(uShadow, vec2((float(i) + t.x) * 0.25, t.y)).r;
}
`;

export const SHADOW_FS =
  HEAD +
  SCENE +
  `
uniform vec3 uSun;
uniform vec4 uBeamRect[4];
uniform vec4 uBeamGeo[4];
out vec4 o;
void main(){
  vec2 uv = gl_FragCoord.xy / vec2(256.0, 64.0);
  int i = int(min(3.0, floor(uv.x * 4.0)));
  vec2 t = vec2(fract(uv.x * 4.0), uv.y);
  vec4 R = uBeamRect[i];
  float b = uBeamGeo[i].x;
  vec3 er = vec3(sin(b), cos(b), 0.0), et = vec3(cos(b), -sin(b), 0.0);
  vec3 ro = 21.5 * er + mix(R.x, R.y, t.x) * et + vec3(0.0, 0.0, mix(R.z, R.w, t.y));
  float s = 0.6;
  for (int n = 0; n < 220; n++) {
    float d = map(ro + s * uSun);
    if (d < 0.01) break;
    s += d * 0.9;
    if (s > 140.0) break;
  }
  o = vec4(s, 0.0, 0.0, 1.0);
}`;

export const GROUND_FS =
  HEAD +
  SCENE +
  BEAMS +
  `
uniform vec2 uRes;
uniform vec3 uFrame;     // the lens's middle (px, y down) and its focal length (px)
uniform vec3 uEye;
uniform vec3 uFwd;
uniform vec3 uRight;
uniform vec3 uUp;
uniform int uSamples;    // 1 while the sun is moving, 4 for the frame that stays
uniform int uDepth;      // 1: write the distance to stone and nothing else
uniform int uPart;       // 0: what the sun does not change; 1: what it adds; 2: both, finished for the screen
uniform int uUseDepth;   // 1: take the distance to stone from uDepthIn
uniform sampler2D uDepthIn;
uniform float uSunB;     // the sun's bearing in the building's frame (rad)
uniform vec3 uBeamMid[4];// the middle of each beam at the inner frame's plane
uniform vec4 uWin[16];   // each window in the frame: x, y (px, y down), how bright, its halo's width (px)
uniform float uGain;
out vec4 o;

vec3 lin(float r, float g, float b){ return pow(vec3(r, g, b), vec3(2.2)); }
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float ign(vec2 p){ return fract(52.9829189 * fract(0.06711056 * p.x + 0.00583715 * p.y)); }
float vnoise(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float n = i.x + i.y * 57.0 + i.z * 113.0;
  vec4 a = fract(sin(vec4(n, n + 1.0, n + 57.0, n + 58.0)) * 43758.5453);
  vec4 b = fract(sin(vec4(n + 113.0, n + 114.0, n + 170.0, n + 171.0)) * 43758.5453);
  vec4 m = mix(a, b, f.z);
  vec2 y = mix(m.xy, m.zw, f.y);
  return mix(y.x, y.y, f.x);
}
vec3 normalAt(vec3 p, float e){
  vec2 k = vec2(1.0, -1.0);
  return normalize(k.xyy * map(p + k.xyy * e) + k.yyx * map(p + k.yyx * e) + k.yxy * map(p + k.yxy * e) + k.xxx * map(p + k.xxx * e));
}

const vec3 SUNC = vec3(1.0, 0.80, 0.52);   // the sun through glass on gilding: warm
const vec3 SKYC = vec3(0.84, 0.92, 1.0);   // the windows' daylight: cool, from IMG_1763's blown windows
const vec3 SKYL = vec3(0.93, 0.95, 1.0);   // that daylight on the stone beside the opening
uniform sampler2D uText;  // the frieze's inscription, once round the drum (letters 1, ground 0)

// what a surface is: its colour (linear), how much of it is gold leaf or gold tesserae (it glints), a normal for
// the glint (each tessera lies a little off the wall's own plane)
struct Mat { vec3 alb; float gold; vec3 nj; float glass; float metal; vec3 w; };

// a ground of gold tesserae: each a little lighter or darker than the next, dark joints between; uv in metres
void tesserae(inout Mat m, vec2 uv, vec3 n, float t, float depth){
  float cell = max(0.045, 0.0019 * t);
  vec2 g = uv / cell, i = floor(g), f = fract(g);
  float id = hash(i), id2 = hash(i + 19.7);
  float joint = smoothstep(0.0, 0.14, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
  m.alb = lin(0.80, 0.56, 0.20) * (0.4 + 0.6 * id) * mix(0.4, 1.0, joint) * depth;
  m.gold = 1.0;
  m.nj = normalize(n + 0.42 * (vec3(id, id2, hash(i + 41.3)) - 0.5));
}
// gold leaf on carved ornament: rib is the carving's own rhythm (0 in a hollow, 1 on a crest)
void gilt(inout Mat m, vec3 n, float rib){
  m.alb = lin(0.82, 0.60, 0.22) * (0.2 + 0.4 * rib);
  m.gold = 0.8;
  m.nj = normalize(n + vec3(0.0, 0.0, 0.5 * (rib - 0.5)));
}

Mat material(vec3 p, vec3 n, float t){
  Mat m;
  m.gold = 0.0; m.nj = n; m.glass = 0.0; m.metal = 0.0; m.w = vec3(0.0);
  vec3 cream = lin(0.78, 0.74, 0.65), pale = lin(0.76, 0.78, 0.77), blue = lin(0.20, 0.46, 0.55);
  vec3 grey = lin(0.36, 0.33, 0.29);
  float r = length(p.xy);
  float a = atan(p.x, p.y);
  m.alb = cream;
  if (p.z > 52.4 && p.z < 55.1 && r < 19.45 && rail(p) < 0.05) { m.metal = 1.0; m.alb = lin(0.30, 0.25, 0.18); return m; }
  if (p.z < 47.03) {
    if (p.z > 31.5) {
      if (oct(p.xy, 0.0) < -0.03) {
        // a pendentive: gold mosaic; its roundel (28 ft across) a blue-grey field in a gilt ring. The figure is not drawn.
        float da = mod(a - PI * 0.25, PI * 0.5);
        da = da > PI * 0.25 ? da - PI * 0.5 : da;
        float e = length(vec2(r * sin(da) / 3.6, (p.z - 41.0) / 5.3));
        tesserae(m, vec2(a * r, p.z), n, t, 0.8);
        if (e < 1.18 && e > 1.0) gilt(m, n, 0.5 + 0.5 * sin(e * 90.0));
        if (e < 1.0) { m.alb = lin(0.17, 0.25, 0.31) * (0.8 + 0.4 * hash(floor(vec2(a * r, p.z) / 0.12))); m.gold = 0.15; }
        return m;
      }
      // the arms' vaults and the arches' soffits: gilded coffers (IMG_1763 shows them; their pattern is simplified here
      // to one square coffer, a rosette in each)
      vec2 q2 = abs(p.xy);
      float al = max(q2.x, q2.y), la = min(q2.x, q2.y);
      // the wall over each arch, between two pendentives: the same mosaic
      if (al < 21.2) { tesserae(m, vec2(a * r, p.z), n, t, 0.8); return m; }
      vec2 cf = vec2(atan(la, max(p.z - 33.6, 0.0)) * 12.3, al) / 2.46;
      vec2 cg = abs(fract(cf) - 0.5);
      float inset = 0.5 - max(cg.x, cg.y);
      if (inset < 0.09) { gilt(m, n, 0.45 + 0.4 * smoothstep(0.0, 0.03, inset) * smoothstep(0.09, 0.06, inset)); m.nj = normalize(n + 0.25 * (vec3(hash(floor(cf * 40.0)), hash(floor(cf * 40.0) + 5.0), hash(floor(cf * 40.0) + 9.0)) - 0.5)); }
      else { m.alb = lin(0.34, 0.23, 0.10); m.gold = 0.3; }
      return m;
    }
    m.alb = p.z > 25.6 ? mix(grey, cream, 0.4) : grey;
    return m;
  }
  if (p.z < 53.4) {
    // the ring over the pendentives: the frieze's gold mosaic ground and its inscription between two gilt beads
    if (r > 20.6 && p.z > 48.98 && p.z < 51.09) {
      if (p.z < 49.12 || p.z > 50.95) { gilt(m, n, 0.5 + 0.5 * sin(a * r * 14.0)); return m; }
      tesserae(m, vec2(a * r, p.z), n, t, 1.0);
      float v = (p.z - 49.12) / 1.83;
      float ink = texture(uText, vec2(a / (2.0 * PI), v)).r;
      m.alb = mix(m.alb, lin(0.10, 0.30, 0.40) * 0.55, ink);
      m.gold *= 1.0 - smoothstep(0.15, 0.5, ink);
      return m;
    }
    if (n.z > 0.7) m.alb = mix(cream, grey, 0.55);
    return m;
  }
  if (p.z < 57.4) { m.alb = n.z > 0.7 ? mix(cream, grey, 0.6) : mix(cream, grey, 0.2); return m; }
  if (p.z > 72.7) {
    vec3 w = winLocal(p);
    if (p.z < 76.0) {
      // the attic: over each window a panel of gold-ground mosaic in a stone frame (the bust in it is not drawn)
      float px = abs(w.y), pz = p.z - 74.35;
      if (px < 2.5 && abs(pz) < 1.25 && r > 21.5) {
        tesserae(m, vec2(a * r, p.z), n, t, 0.9);
        float edge = min(2.5 - px, 1.25 - abs(pz));
        if (edge < 0.16) gilt(m, n, 0.5 + 0.5 * sin((px + pz) * 40.0));
        else if (length(vec2(px / 1.5, pz / 0.95)) < 1.0) { m.alb *= 0.42; m.gold = 0.35; }
      }
      return m;
    }
    // the dome: sixteen ribs over the pilasters, each with a blue band of gold stars; gold-ground mosaic between
    float u;
    pilasters(vec3(p.xy, 64.0), u);
    float shrink = clamp(1.0 - (p.z - 76.0) / 40.0, 0.2, 1.0);
    if (abs(u) < 1.7 * shrink) {
      if (abs(u) < 0.7 * shrink) {
        m.alb = blue * 0.8;
        vec2 st = vec2(u, mod(p.z, 1.3) - 0.65);
        if (length(st) < 0.2) gilt(m, n, 1.0);
      } else if (abs(u) > 1.45 * shrink || abs(u) < 0.9 * shrink) gilt(m, n, 0.7);
      return m;
    }
    tesserae(m, vec2(a * r, p.z), n, t, 0.75);
    return m;
  }
  vec3 w = winLocal(p);
  m.w = w;
  if (w.x > 23.8 && abs(w.y) < 1.5 && p.z > 61.38 && p.z < 66.39) { m.glass = 1.0; m.alb = vec3(1.0); return m; }
  if (w.x > 21.68) { m.alb = mix(cream, grey, 0.12); return m; }
  if (p.z > 70.7) {
    // the entablature: travertine, its frieze gilded ornament, a gilt bead under the cornice
    if (p.z > 71.3 && p.z < 71.95) gilt(m, n, 0.5 + 0.5 * sin(a * r * 9.0) * sin((p.z - 71.3) * 9.6));
    else if (p.z < 70.84 || (p.z > 72.12 && p.z < 72.25)) gilt(m, n, 0.5 + 0.5 * sin(a * r * 26.0));
    return m;
  }
  float u;
  float dp = pilasters(p, u);
  if (dp < 0.05) {
    if (p.z > 69.6) {
      // a Corinthian capital, gilded: two rows of leaves and the volutes, as a rhythm of crests and hollows
      float row = fract((p.z - 69.6) / 0.42);
      gilt(m, n, (0.35 + 0.65 * abs(sin(u * 17.0 + floor((p.z - 69.6) / 0.42) * 1.57))) * (0.55 + 0.45 * row));
    } else if (p.z < 58.2) m.alb = cream;
    else m.alb = pale;
    return m;
  }
  if (abs(u) < 0.26 && r > 21.5) { m.alb = blue; return m; }
  return m;
}

// the sun on the inside of a window's own opening (its sill and one jamb)
float tunnelSun(vec3 q, float k){
  float kk = mod(k + 16.0, 16.0), lit = 0.0;
  for (int i = 0; i < 4; i++) {
    float tau = uBeamGeo[i].y, m = uBeamGeo[i].z;
    if (abs(uBeamK[i].z - kk) > 0.5 || m <= 0.0) continue;
    float ok = step(q.z + (24.2 - q.x) * m, 66.42) * step(abs(q.y + (24.2 - q.x) * tau), 1.52);
    if (q.x < 23.6) ok *= step(61.35, q.z + (23.6 - q.x) * m) * step(abs(q.y + (23.6 - q.x) * tau), 1.52);
    if (q.x < 22.55) ok *= step(q.z + (22.55 - q.x) * m, 65.6);
    lit = max(lit, ok * uBeamOn[i]);
  }
  return lit;
}

uniform vec4 uLight;   // how strong: the windows' daylight on stone, the light thrown back from a landing, the glow of a shaft on the stone near it, the dark's own floor

// part 0: what does not change with the sun (the windows' daylight as on a dull day, the glass, the dark's floor);
// part 1: what the sun adds (the windows toward it brighter, its light where it lands, the light thrown back, the
// shafts' glow on the stone); part 2: both
vec3 shade(vec3 p, vec3 n, vec3 rd, float t, int part){
  Mat m = material(p, n, t);
  vec3 w = m.w;
  if (m.glass > 0.5) {
    // the glazing: daylight, brighter toward the sun, with its bars (four uprights, six cross bars)
    float b = PI * 0.5 + w.z * PI / 8.0;
    float toward = pow(max(cos(b - uSunB), 0.0), 2.0);
    float gx = abs(fract((w.y / 3.04 + 0.5) * 5.0 + 0.5) - 0.5) * 3.04 / 5.0;
    float gz = abs(fract((p.z - 61.35) / 5.07 * 7.0 + 0.5) - 0.5) * 5.07 / 7.0;
    float bar = 1.0 - 0.5 * max(smoothstep(0.04, 0.012, gx), smoothstep(0.036, 0.01, gz));
    // the panes are not even: old glass, a little darker toward the foot
    float pane = 0.9 + 0.1 * hash(floor(vec2((w.y / 3.04 + 0.5) * 5.0, (p.z - 61.35) / 5.07 * 7.0)) + w.z * 7.0);
    float k = bar * pane * (0.8 + 0.2 * smoothstep(61.35, 64.0, p.z));
    vec3 dull = SKYC * (2.6 * k);
    vec3 full = mix(SKYC, vec3(1.0, 0.98, 0.94), toward) * ((2.6 + 6.0 * toward) * k);
    return part == 0 ? dull : part == 1 ? full - dull : full;
  }
  float ao = 1.0;
  for (int i = 1; i <= 4; i++) {
    float h = 0.09 * float(i * i);
    ao *= clamp(0.3 + 0.7 * map(p + n * h) / h, 0.0, 1.0);
  }
  vec3 L0 = vec3(0.0), S0 = vec3(0.0), L1 = vec3(0.0), S1 = vec3(0.0);
  vec3 nj = m.nj;
  // the sixteen windows' daylight: strong beside each opening, all but gone across the drum. On gold each window
  // also shows as itself, small and bright, wherever a tessera happens to face the right way.
  for (int k = 0; k < 16; k++) {
    float b = PI * 0.5 + float(k) * PI / 8.0;
    vec3 er = vec3(sin(b), cos(b), 0.0);
    vec3 l = 21.9 * er + vec3(0.0, 0.0, 63.4) - p;
    float d2 = dot(l, l);
    l *= inversesqrt(d2);
    float more = 1.5 * pow(max(cos(b - uSunB), 0.0), 3.0);
    float face = max(dot(l, er), 0.0);
    float e = face * uLight.x / (d2 + 6.0);
    vec3 dl = SKYL * (e * max(dot(n, l), 0.0)), ds = vec3(0.0);
    if (m.gold > 0.0) {
      float nh = max(dot(nj, normalize(l - rd)), 0.0);
      ds = SKYL * (e * (70.0 * pow(nh, 70.0) + 3.0 * pow(nh, 5.0)) + 0.6 * face * pow(nh, 220.0));
    }
    L0 += dl; S0 += ds;
    L1 += dl * more; S1 += ds * more;
  }
  bool inWin = p.z > 57.4 && p.z < 72.7 && w.x > 21.68;
  if (inWin) L0 += SKYC * (0.02 + 0.42 * smoothstep(21.7, 23.9, w.x));
  L0 += vec3(0.024, 0.017, 0.010) * uLight.w * (0.55 + 0.45 * n.z);
  if (part >= 1) {
    // the sun: where a shaft lands, and inside the openings it comes through
    float sun = 0.0;
    for (int i = 0; i < 4; i++) {
      if (uBeamGeo[i].w < 0.5) continue;
      vec3 c = beamAt(p, i);
      if (c.z < 0.3) continue;
      float sh = beamShape(c, i);
      if (sh < 0.002) continue;
      float reach = beamReach(c, i);
      sun += uBeamOn[i] * sh * beamBars(c, i) * (1.0 - smoothstep(reach + 0.5, reach + 1.2, c.z));
    }
    if (inWin) sun = max(sun, tunnelSun(vec3(w.x, w.y, p.z), w.z));
    sun = min(sun, 1.0);
    L1 += SUNC * (9.0 * sun * max(dot(n, -uSun), 0.0));
    if (m.gold > 0.0) S1 += SUNC * (30.0 * sun * pow(max(dot(nj, normalize(-uSun - rd)), 0.0), 30.0));
    for (int i = 0; i < 4; i++) {
      if (uBeamGeo[i].w < 0.5) continue;
      vec4 R = uBeamRect[i];
      float reach = texture(uShadow, vec2((float(i) + 0.5) * 0.25, 0.5)).r;
      float area = (R.y - R.x) * (R.w - R.z) * uBeamOn[i];
      // the light thrown back from the landing
      vec3 l = uBeamMid[i] + (reach - 0.8) * uSun - p;
      float d2 = dot(l, l);
      l *= inversesqrt(d2);
      float e = area * uLight.y / (d2 + 10.0);
      L1 += SUNC * vec3(1.0, 0.86, 0.66) * (e * (0.25 + 0.75 * max(dot(n, l), 0.0)));
      if (m.gold > 0.0) { float nh = max(dot(nj, normalize(l - rd)), 0.0); S1 += SUNC * (e * (40.0 * pow(nh, 50.0) + 1.9 * pow(nh, 3.0))); }
      // from the sunlit sill and jamb of the window it came through
      l = uBeamMid[i] - p;
      d2 = dot(l, l);
      l *= inversesqrt(d2);
      e = area * 0.3 * uLight.y / (d2 + 5.0);
      L1 += SUNC * (e * max(dot(n, l), 0.0));
      // and the shaft's own glow on the stone it passes: the lit air nearest this point
      float s = clamp(dot(p - uBeamMid[i], uSun), 0.0, reach);
      l = uBeamMid[i] + s * uSun - p;
      d2 = dot(l, l);
      l *= inversesqrt(d2);
      e = area * uLight.z / (d2 + 7.0);
      L1 += SUNC * (e * (0.2 + 0.8 * max(dot(n, l), 0.0)));
      if (m.gold > 0.0) { float nh = max(dot(nj, normalize(l - rd)), 0.0); S1 += SUNC * (e * (40.0 * pow(nh, 50.0) + 1.9 * pow(nh, 3.0))); }
    }
  }
  vec3 gold = lin(1.0, 0.80, 0.42) * m.gold;
  vec3 c0 = (m.alb * L0 + gold * S0) * ao;
  if (m.metal > 0.5) c0 += SKYC * 0.012 * pow(max(n.z, 0.0), 2.0);
  vec3 c1 = (m.alb * L1 + gold * S1) * ao;
  return part == 0 ? c0 : part == 1 ? c1 : c0 + c1;
}

// the shafts: sunlight scattered toward the eye by the air along the view ray, beam by beam
vec3 shafts(vec3 rd, float tmax, float jit){
  float acc = 0.0;
  for (int i = 0; i < 4; i++) {
    if (uBeamGeo[i].w < 0.5) continue;
    vec3 c0 = beamAt(uEye, i);
    vec3 dc = beamAt(uEye + rd, i) - c0;
    dc += vec3(1e-6) * (1.0 - step(1e-6, abs(dc)));
    vec4 R = uBeamRect[i];
    vec3 lo = vec3(R.x - 0.5, R.z - 0.5, 0.0), hi = vec3(R.y + 0.5, R.w + 0.5, uBeamK[i].w);
    vec3 ta = (lo - c0) / dc, tb = (hi - c0) / dc;
    vec3 tn = min(ta, tb), tf = max(ta, tb);
    float t0 = max(max(tn.x, tn.y), max(tn.z, 0.0)), t1 = min(min(tf.x, tf.y), min(tf.z, tmax));
    if (t1 <= t0) continue;
    const int N = 22;
    float dt = (t1 - t0) / float(N), sum = 0.0;
    for (int j = 0; j < N; j++) {
      float t = t0 + (float(j) + jit) * dt;
      vec3 c = c0 + dc * t;
      float sh = beamShape(c, i);
      if (sh < 0.002) continue;
      float reach = beamReach(c, i);
      sh *= 1.0 - smoothstep(reach - 0.1, reach + 0.4, c.z);
      vec3 p = uEye + rd * t;
      sum += sh * beamBars(c, i) * (0.5 + 0.62 * vnoise(vec3(p.xy * 0.37, p.z * 0.27)) + 0.38 * vnoise(vec3(p.xy * 1.3 + 7.1, p.z * 0.9)));
    }
    acc += sum * dt * uBeamOn[i];
  }
  float mu = -dot(rd, uSun);
  float g = 0.6;
  float hg = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5);
  return SUNC * (acc * (0.026 + 0.072 * hg));
}

void main(){
  vec2 fc = gl_FragCoord.xy;
  vec3 col = vec3(0.0);
  float depth = 0.0;
  for (int si = 0; si < 4; si++) {
    if (si >= uSamples) break;
    vec2 off = uSamples == 1 ? vec2(0.5) : vec2(0.25 + 0.5 * float(si & 1), 0.25 + 0.5 * float(si >> 1)) + vec2(si < 2 ? 0.125 : -0.125, (si & 1) == 0 ? -0.125 : 0.125);
    vec2 px = vec2(floor(fc.x) + off.x, uRes.y - floor(fc.y) - off.y);
    vec3 rd = normalize(uFwd * uFrame.z + uRight * (px.x - uFrame.x) + uUp * (uFrame.y - px.y));
    float t = 0.02;
    bool hit = false;
    if (uUseDepth == 1) {
      // the distance to stone is already known for this pixel (the dust's depth map: same size, same rays)
      t = texelFetch(uDepthIn, ivec2(fc), 0).r;
      hit = t < 169.0;
    } else {
      for (int n = 0; n < 190; n++) {
        float d = map(uEye + rd * t);
        if (d < 0.0012 * t + 0.0015) { hit = true; break; }
        t += d * 0.9;
        if (t > 170.0) break;
      }
    }
    if (uDepth == 1) { depth += t; continue; }
    vec3 c = vec3(0.0);
    if (hit) {
      vec3 p = uEye + rd * t;
      c = shade(p, normalAt(p, 0.003 + 0.0012 * t), rd, t, uPart);
    }
    if (uPart >= 1) c += shafts(rd, t, fract(ign(fc) + 0.61803 * float(si)));
    col += c;
  }
  if (uDepth == 1) { o = vec4(depth / float(uSamples), 0.0, 0.0, 1.0); return; }
  col /= float(uSamples);
  if (uPart >= 1) {
    // the halo round each blown window (as in the photograph)
    vec2 at = vec2(fc.x, uRes.y - fc.y);
    for (int k = 0; k < 16; k++) {
      vec4 W = uWin[k];
      if (W.z <= 0.0) continue;
      vec2 d = (at - W.xy) / W.w;
      col += SKYC * (W.z / pow(1.0 + dot(d, d), 1.7));
    }
  }
  if (uPart < 2) { o = vec4(col, 1.0); return; }
  col *= uGain;
  col = col * col / (col + 0.007);
  col = 1.0 - exp(-col);
  col = pow(col, vec3(1.0 / 2.2));
  col += (hash(fc) + hash(fc + 17.31) - 1.0) / 255.0;
  o = vec4(col, 1.0);
}`;

/** While the sun moves: a tile's own stone (what the sun does not change, sharp) plus the sun's part at half size. */
export const MIX_FS =
  HEAD +
  `
uniform sampler2D uBase;
uniform sampler2D uSunTex;
uniform vec4 uPart;
uniform vec2 uRes;
uniform float uGain;
out vec4 o;
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 col = texture(uBase, uv).rgb + texture(uSunTex, mix(uPart.xy, uPart.zw, uv)).rgb;
  col *= uGain;
  col = col * col / (col + 0.007);
  col = 1.0 - exp(-col);
  col = pow(col, vec3(1.0 / 2.2));
  col += (hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 17.31) - 1.0) / 255.0;
  o = vec4(col, 1.0);
}`;

export const MOTE_VS =
  HEAD +
  BEAMS +
  `
layout(location=0) in vec3 aHome;
layout(location=1) in vec4 aSeed;
uniform float uTime;
uniform vec3 uEye;
uniform vec3 uFwd;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uFrame;     // the lens's middle (css px, y down) and its focal length (css px)
uniform vec2 uView;      // the window, css px
uniform vec4 uTile;      // this tile: x, y, width, height, css px
uniform float uPx;       // canvas px per css px
uniform sampler2D uDepthTex;
uniform vec4 uPuff[8];   // where the pointer stirred the air: x, y (css px), age (s), turn (-1 to 1)
uniform vec4 uRest;      // where the pointer rests: x, y, how settled (0 to 1), radius (css px)
uniform float uAmount;   // this set's share (two sets cross while the sun moves)
uniform float uStir;     // 1 moving, 0 stopped: scales what the pointer does
uniform float uKind;     // 0: dust. 1: glints, points fixed on the gold that catch a window as the clock runs
out vec2 vLook;          // brightness, radius (canvas px)
out vec3 vCol;

void main(){
  float T = uTime;
  vec3 s = aSeed.xyz * 6.2831853;
  float w1 = 0.11 + 0.10 * aSeed.w, w2 = 0.05 + 0.045 * aSeed.x;
  vec3 p = aHome
    + (0.3 + 0.45 * aSeed.y) * vec3(sin(T * w1 + s.x), cos(T * w1 * 0.83 + s.y), 0.7 * sin(T * w1 * 0.71 + s.z))
    + (0.8 + 0.9 * aSeed.z) * vec3(sin(T * w2 + s.y * 1.7), sin(T * w2 * 1.13 + s.z * 1.3), 0.45 * cos(T * w2 * 0.9 + s.x * 2.1));
  vLook = vec2(0.0);
  vCol = vec3(1.0);
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 1.0;
  if (uKind > 0.5) {
    // a glint: a tessera or a crest of gilding that turns a window's light to the eye for a moment. Where and how
    // often is drawn, not computed; it is brighter where a shaft passes close.
    vec3 g = aHome - uEye;
    float gd = length(g);
    float ga = dot(g, uFwd);
    if (ga < 0.3) return;
    vec2 gat = vec2(uFrame.x + uFrame.z * dot(g, uRight) / ga, uFrame.y - uFrame.z * dot(g, uUp) / ga);
    if (gat.x < -4.0 || gat.y < -4.0 || gat.x > uView.x + 4.0 || gat.y > uView.y + 4.0) return;
    if (gd > texture(uDepthTex, vec2(gat.x / uView.x, 1.0 - gat.y / uView.y)).r + 0.45) return;
    float near = 0.0;
    for (int i = 0; i < 4; i++) {
      if (uBeamGeo[i].w < 0.5) continue;
      vec3 c = beamAt(aHome, i);
      vec4 R = uBeamRect[i];
      vec2 off = vec2(c.x - clamp(c.x, R.x, R.y), c.y - clamp(c.y, R.z, R.w));
      near += uBeamOn[i] * step(0.0, c.z) * 9.0 / (dot(off, off) + 9.0);
    }
    float wink = pow(0.5 + 0.5 * sin(T * (0.22 + 0.5 * aSeed.x) + s.y), 14.0);
    float gb = (0.25 + 1.1 * min(near, 1.5)) * wink * (0.35 + 0.65 * aSeed.z) * uAmount;
    if (gb < 0.01) return;
    float gs = clamp((0.7 + 0.6 * aSeed.w) * pow(30.0 / gd, 0.4), 0.6, 1.5) * uPx;
    vLook = vec2(gb * min(1.0, gs * gs), max(gs, 1.0) * 0.5);
    vCol = mix(vec3(1.0, 0.74, 0.36), vec3(1.0, 0.90, 0.66), aSeed.y);
    gl_PointSize = gs < 1.4 ? 1.0 : ceil(gs) + 1.0;
    gl_Position = vec4((gat.x - uTile.x) / uTile.z * 2.0 - 1.0, 1.0 - (gat.y - uTile.y) / uTile.w * 2.0, 0.0, 1.0);
    return;
  }
  // where it is in the frame
  vec3 d = p - uEye;
  float ahead = dot(d, uFwd);
  if (ahead < 0.3) return;
  vec2 at = vec2(uFrame.x + uFrame.z * dot(d, uRight) / ahead, uFrame.y - uFrame.z * dot(d, uUp) / ahead);
  if (at.x < -60.0 || at.y < -60.0 || at.x > uView.x + 60.0 || at.y > uView.y + 60.0) return;
  // the pointer: each place it stirred pushes the dust out and round, and lets it curl back. The mote itself is
  // moved (across the view), so one pushed out of a shaft goes dark as any other would.
  float rest = 0.0;
  if (uStir > 0.0) {
    vec2 from = at;
    for (int j = 0; j < 8; j++) {
      vec4 P = uPuff[j];
      if (P.z < 0.0) continue;
      vec2 v = at - P.xy;
      float l = max(length(v), 1.0);
      float g = exp(-l * l / 14000.0);
      float push = 52.0 * g * (1.0 - exp(-P.z / 0.22)) * exp(-P.z / 1.7);
      float turn = P.w * 0.75 * g * (1.0 - exp(-P.z / 0.4)) * exp(-P.z / 2.3);
      at += (v / l) * push + vec2(-v.y, v.x) * turn;
    }
    vec2 moved = (at - from) * ahead / uFrame.z;
    p += uRight * moved.x - uUp * moved.y;
    d = p - uEye;
    vec2 v = at - uRest.xy;
    rest = uRest.z * exp(-dot(v, v) / (uRest.w * uRest.w));
  }
  // in a shaft?
  float light = 0.0;
  for (int i = 0; i < 4; i++) {
    if (uBeamGeo[i].w < 0.5) continue;
    vec3 c = beamAt(p, i);
    if (c.z < 0.0) continue;
    float sh = beamShape(c, i);
    if (sh < 0.004) continue;
    float reach = beamReach(c, i);
    light += uBeamOn[i] * sh * (1.0 - smoothstep(reach - 0.3, reach, c.z));
  }
  if (light < 0.004) return;
  if (at.x < -8.0 || at.y < -8.0 || at.x > uView.x + 8.0 || at.y > uView.y + 8.0) return;
  float dist = length(d);
  if (dist > texture(uDepthTex, vec2(at.x / uView.x, 1.0 - at.y / uView.y)).r - 0.25) return;
  float mu = -dot(d / dist, uSun);
  float g = 0.45;
  float phase = 0.45 + 0.55 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5);
  // a mote turns: it glints as its face comes round
  float turnT = T * (0.5 + 1.5 * aSeed.x) + s.z * 3.0;
  float glint = 0.5 + 0.3 * sin(turnT) + 1.1 * pow(max(sin(turnT * 0.61 + s.x * 5.0), 0.0), 10.0);
  float grain = 0.22 + 0.78 * aSeed.z * aSeed.z;
  // most of the dust is always there; a quarter shows only where the pointer rests in a shaft
  float held = step(0.74, aSeed.w);
  float b = 3.2 * light * phase * glint * grain * uAmount * mix(1.0 + 1.3 * rest, 2.2 * rest, held);
  float size = clamp((0.55 + 0.75 * aSeed.y * aSeed.w) * pow(16.0 / dist, 0.55), 0.42, 1.7) * uPx;
  if (b < 0.004) return;
  vLook = vec2(b * min(1.0, size * size), max(size, 1.0) * 0.5);
  // warm in the sun, a few paler: dust is not one colour
  vCol = mix(vec3(1.0, 0.84, 0.58), vec3(1.0, 0.97, 0.90), aSeed.x * aSeed.x);
  gl_PointSize = size < 1.4 ? 1.0 : ceil(size) + 1.0;
  gl_Position = vec4((at.x - uTile.x) / uTile.z * 2.0 - 1.0, 1.0 - (at.y - uTile.y) / uTile.w * 2.0, 0.0, 1.0);
}`;

/** A tile's ground copied across from its texture: uPart is the part of the texture to show (x0, y0, x1, y1; 0 to 1). */
export const COPY_FS =
  HEAD +
  `
uniform sampler2D uTex;
uniform vec4 uPart;
uniform vec2 uRes;
out vec4 o;
void main(){ o = vec4(texture(uTex, mix(uPart.xy, uPart.zw, gl_FragCoord.xy / uRes)).rgb, 1.0); }`;

export const MOTE_FS =
  HEAD +
  `
in vec2 vLook;
in vec3 vCol;
out vec4 o;
void main(){
  float a = vLook.x;
  if (vLook.y > 0.7) {
    float d = length(gl_PointCoord - 0.5) * (2.0 * vLook.y + 1.0);
    a *= clamp(vLook.y + 0.5 - d, 0.0, 1.0);
  }
  a = min(a, 1.0);
  o = vec4(vCol * a, a * 0.4);
}`;
