// The greening passage's shaders. The ground is one full-screen pass at device resolution that draws the ground seen
// from straight above, analytically, from (x, y on the passage, the passage's own clock). Nothing is simulated or
// cached, so the picture at any place and moment is the same however the page arrived there (_sand-to-sea-greening.ts
// explains the passage). World units are CSS px; y runs down the passage from its top; u = y / viewport height.
//
//   dry sand    wind ripples (one skewed-cosine train, meandering, with defects where a second train takes over), lit
//               from the upper right; the shading is mapped onto the sunlit, middle and shadowed ripple tones sampled
//               from DSC_5106; fine grain at device pixels
//   the gloom   cloud shadow: a drifting field of cloud thickness (four octaves, domain-warped, on the record's wind)
//               with wide soft edges; in its shadow the sand is lit by the sky alone (cooler, greyer, darker, the
//               ripples flattened). It thickens down the page into the rain's overcast and thins again after it
//   rain        specks of darker sand where drops land (a grid of cells, each a drop every few seconds when the
//               record's hour rains), stains that stay and merge; the wetting front, troughs first; wet sand darker,
//               cooler and greyer than dry, with a sheen of the sky on the faces turned to it; water standing in the
//               ripple troughs, and on every patch of water a ring for every drop that lands on it
//   water       the trough water drains into threads running down the page (level lines of a noise stretched along
//               the flow), which converge and braid (a band of a second stretched noise inside a meandering belt that
//               widens into a stream); the surface moves downstream; it reflects a grey sky that brightens as the
//               rain passes
//   green       grass from the water's edge: a tile of blades seen from above (baked once on the GPU, BAKE_VS/FS
//               below) sampled at a slant, each blade shown once the local cover (high at the banks, falling with the
//               distance from the water; its level set by the record's greenness at the four marks) passes the
//               blade's own rank, and shown from its base up as it grows; gusts travel through it downwind
//   sea         the shore (wet sand, a soft swash edge of broken foam), turquoise shallows over the same ripples with
//               the same ripples moving on the surface, caustics, deepening to the dark blue, then the flat colour

export const VS = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

// ---------------------------------------------------------------- the grass tile, baked once
// Every blade is a thin curved ribbon (SEG segments), drawn as an instanced triangle strip into a square tile that
// repeats (each blade drawn again at the offsets that wrap it round the tile's edges). Two passes into two textures:
// pass 0 keeps, at each texel, the highest blade (depth = its height: what is seen from above when everything has
// grown); pass 1 the earliest-growing blade (depth = its rank: what is seen there first). Each texel holds the blade's
// height, its rank, how far along the blade the texel lies, and its coverage (an edge antialiased from the ribbon's
// distance), premultiplied by the coverage.
export const BAKE_SEG = 6;
export const BAKE_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform float uN;       // the tile, texels
uniform float uTx;      // texels per CSS px
uniform int uNC;        // the first uNC blades grow in clumps
uniform int uBase;      // the first blade of this chunk
uniform int uPass;      // 0: the highest blade; 1: the earliest
out vec4 vD;            // height, rank, along (0 base .. 1 tip), across (in half-widths)
out float vHW;          // the half-width here, texels
uint hsh(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
float rnd(inout uint s) { s = hsh(s + 0x9e3779b9u); return float(s >> 8) / 16777216.0; }
void main() {
  int inst = gl_InstanceID;
  int bi = uBase + inst / 9, cp = inst - (inst / 9) * 9;
  vec2 off = vec2(float(cp % 3 - 1), float(cp / 3 - 1)) * uN;
  uint s = hsh(uint(bi) * 2654435761u + 12345u);
  vec2 pos; float ang, len, h0, h1, rank;
  if (bi < uNC) {
    // a clump: blades from one crown, splayed outward, the clump growing more or less together
    int ci = bi / 24;
    uint cs = hsh(uint(ci) * 747796405u + 999u);
    vec2 c = vec2(rnd(cs), rnd(cs)) * uN;
    float R = (8.0 + 15.0 * rnd(cs)) * uTx;
    float crank = rnd(cs);
    float a = rnd(s) * 6.2832;
    float q = sqrt(rnd(s)) * 0.28 * R;
    pos = c + vec2(cos(a), sin(a)) * q;
    ang = a + (rnd(s) - 0.5) * 1.1;
    len = R * (0.5 + 0.6 * rnd(s));
    h0 = 0.22 + 0.12 * rnd(s); h1 = 0.68 + 0.32 * rnd(s);
    rank = mix(rnd(s), crank, 0.5);
  } else {
    // loose blades, lying any way
    pos = vec2(rnd(s), rnd(s)) * uN;
    ang = rnd(s) * 6.2832;
    len = (6.0 + 16.0 * rnd(s) * rnd(s) + 6.0 * rnd(s)) * uTx;
    h0 = 0.03 + 0.12 * rnd(s); h1 = 0.3 + 0.4 * rnd(s);
    rank = rnd(s);
  }
  float w = (0.32 + 0.3 * rnd(s)) * uTx;          // the half-width at the base
  float bend = (rnd(s) - 0.5) * 1.3;               // the blade curls, a radian or so over its length
  // the copies that wrap round the tile: only those that reach into it
  vec2 lo = pos + off - vec2(len + 2.0), hi = pos + off + vec2(len + 2.0);
  if (hi.x < 0.0 || hi.y < 0.0 || lo.x > uN || lo.y > uN) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vD = vec4(0.0); vHW = 0.0; return; }
  int seg = gl_VertexID >> 1;
  float side = (gl_VertexID & 1) == 0 ? -1.0 : 1.0;
  float t = float(seg) / ${BAKE_SEG.toFixed(1)};
  float th = ang + bend * t;
  vec2 ctr = abs(bend) < 1e-3 ? pos + len * t * vec2(cos(ang), sin(ang)) : pos + len / bend * vec2(sin(th) - sin(ang), cos(ang) - cos(th));
  vec2 nrm = vec2(-sin(th), cos(th));
  float hw = w * (1.0 - 0.88 * t) + 0.05;
  float ext = hw + 1.0;
  vec2 v = ctr + nrm * side * ext + off;
  float h = mix(h0, h1, t);
  vD = vec4(h, rank, t, side * ext / hw);
  vHW = hw;
  gl_Position = vec4(v / uN * 2.0 - 1.0, 0.0, 1.0);
}
`;
export const BAKE_FS = /* glsl */ `#version 300 es
precision highp float;
uniform int uPass;
in vec4 vD;
in float vHW;
out vec4 o;
void main() {
  float d = abs(vD.w) * vHW;
  float a = clamp(vHW + 0.5 - d, 0.0, 1.0);
  if (a <= 0.004) discard;
  // a blade is a touch higher along its midrib than at its edges
  float h = vD.x + 0.03 * (1.0 - d / (vHW + 0.5));
  o = vec4(clamp(h, 0.0, 1.0), vD.y, vD.z, 1.0) * a;
  // (an antialiased fringe loses to a whole blade below it, so blades cross without dark seams)
  gl_FragDepth = clamp(uPass == 0 ? 1.0 - 0.9 * h + 0.45 * (1.0 - a) : vD.y * 0.9 + 0.08 * (1.0 - a), 0.0, 1.0);
}
`;

/** The fragment shader, with the palette (linear RGB) injected as constants. */
export function fragmentShader(pal: Record<string, [number, number, number]>, tileCss: number): string {
  const consts = Object.entries(pal)
    .map(([k, c]) => `const vec3 ${k} = vec3(${c.map((v) => v.toFixed(5)).join(', ')});`)
    .join('\n');
  return /* glsl */ `#version 300 es
precision highp float;
precision highp int;
out vec4 outColor;

uniform sampler2D uNoise;   // 512 x 512, four channels of smooth noise (feature about 5 texels), repeating
uniform sampler2D uBladeA;  // the grass tile: the highest blade at each texel (height, rank, along, coverage; premultiplied)
uniform sampler2D uBladeB;  // the grass tile: the earliest-growing blade at each texel
uniform float uBladeLod;    // the tile's mip level for a device pixel
uniform vec2 uRes;          // canvas px
uniform float uScale;       // canvas px per CSS px
uniform float uPan;         // passage y (CSS px) at the canvas's top
uniform float uVH;          // viewport height, CSS px
uniform float uT;           // the passage's own clock, s
uniform float uHourS;       // seconds of clock per replayed hour
uniform float uHour0;       // the replayed hour at clock 0
uniform sampler2D uRateTex; // how much it rains, 0..1, per replayed hour (from the record): 24 x 1, linear, repeating
uniform float uAcc;         // the accumulated rain now, 0..1 (from the record)
uniform float uCloud;       // cloud cover now, 0..1 (from the record)
uniform vec2 uWind;         // the way the wind blows, a unit vector on screen (from the record)
uniform float uWindK;       // the wind's strength now, 0..1 (from the record)
uniform vec4 uMarkU;        // where the four greenness marks are, screens down the passage
uniform vec4 uMarkC;        // the green cover at each mark (from its NDVI)
uniform vec4 uMarkA;        // the growth level at each mark that gives that cover (calibrated: see the module)
uniform float uShoreU;      // the mean shoreline, screens down the passage
uniform float uLen;         // the passage's length, screens
uniform vec3 uTop;          // the flat ground above (sRGB 0..1)
uniform vec3 uDeep;         // the flat ground below (sRGB 0..1)
uniform float uDither;
uniform float uDebug;       // debug: 1 flat colour only; 2 dry sand only; 3 no drops; 4 no green; 5 no sea; 7 the cover mask

${consts}

const float TAU = 6.28318530718;
const float TILE = ${tileCss.toFixed(1)};   // the grass tile's period, CSS px
float sat(float x) { return clamp(x, 0.0, 1.0); }
// a smoothstep that accepts its edges either way round (no reversed builtin smoothstep: Metal)
float ss(float a, float b, float x) { float t = sat((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
vec3 toSRGB(vec3 c) { c = max(c, vec3(0.0)); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
float lumL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

// a cheap integer hash (lowbias32), three values of ten bits each from one call
uint hu(ivec2 c, int k) {
  uint x = uint(c.x) * 73856093u ^ uint(c.y) * 19349663u ^ uint(k) * 83492791u;
  x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16;
  return x;
}
vec3 h3(ivec2 c, int k) { uint x = hu(c, k); return vec3(uvec3(x, x >> 10, x >> 20) & 1023u) * (1.0 / 1024.0); }

// smooth noise, features about f CSS px across
vec4 nz(vec2 p, float f) { return texture(uNoise, p * (5.0 / 512.0) / f); }

// ---------------------------------------------------------------- the ripples
// across the crests: toward the light, so the faces turned to it are lit and the lee faces fall into shade
const vec2 RN = vec2(0.5500, -0.8352);
const vec2 RT = vec2(0.8352, 0.5500);   // along the crests
const float LAM = 21.0;                 // crest to crest, CSS px
const float SKEW = 0.62;                // the lee face steeper than the stoss
// height -1..1 (troughs to crests) and its slope along RN (per radian of phase), shifted by phase s (the sea's moving
// surface). One train, bent over long distances and meandering over short ones; a second train half a crest out of
// step takes over in patches, so crests fork and end as they do in sand.
vec2 ripple(vec2 p, float s) {
  vec4 a = nz(p, 1500.0);
  vec4 b = nz(p + vec2(311.0, 157.0), 170.0);
  float c = nz(p * vec2(1.0, 1.0) + vec2(73.0, 29.0), 60.0).y;
  float th = TAU * dot(p, RN) / LAM + TAU * 3.0 * (a.x - 0.5) + TAU * 2.2 * (b.x - 0.5) + TAU * 0.45 * (c - 0.5) + s;
  float thb = th + TAU * (0.5 + 1.2 * (a.y - 0.5));
  float m = ss(0.44, 0.56, a.z * 0.4 + b.z * 0.6);
  float g1 = th - SKEW * sin(th), g2 = thb - SKEW * sin(thb);
  float h = mix(cos(g1), cos(g2), m);
  float d = mix(-sin(g1) * (1.0 - SKEW * cos(th)), -sin(g2) * (1.0 - SKEW * cos(thb)), m);
  return vec2(h, d);
}

const vec3 LIGHT = vec3(0.6097, -0.4878, 0.6247); // from the upper right, about 39 degrees up
const vec2 LXY = vec2(0.7809, -0.6247);           // its direction on the ground (toward the light)

// the dry sand's colour for a shading value s (1 on level sand): DSC_5106's shadowed, middle and sunlit ripple tones
vec3 sandRamp(float s) {
  return s < 1.0 ? mix(SAND_SH, SAND_MID, ss(0.25, 1.0, s)) : mix(SAND_MID, SAND_LIT, ss(1.0, 1.6, s));
}

// ---------------------------------------------------------------- the record's rain, at any moment of the clock
float rainAt(float t) {
  return texture(uRateTex, vec2((uHour0 + t / uHourS + 0.5) / 24.0, 0.5)).r;
}

// ---------------------------------------------------------------- the gloom
// the gaps in the cloud: high where the sun gets through. Four octaves, warped, each drifting at its own pace on the
// wind (the cloud changes shape as it goes)
float cloudGap(vec2 p, vec2 drift) {
  vec2 q = p - drift;
  vec4 w = nz(q * 0.8 + vec2(91.0, 17.0), 700.0);
  q += (w.xy - 0.5) * 420.0;
  return nz(q, 1000.0).x * 0.5 + nz(q - drift * 0.18 + vec2(400.0, 77.0), 380.0).y * 0.28
       + nz(q - drift * 0.35 + vec2(13.0, 600.0), 140.0).z * 0.15 + nz(q - drift * 0.5 + vec2(222.0, 9.0), 48.0).w * 0.07;
}
// the ground in a cloud's shadow: lit by the sky alone (cooler and greyer), darker where the cloud is thicker
vec3 shadeOf(vec3 c, float thick) {
  vec3 g = mix(c, vec3(lumL(c)), 0.22) * vec3(0.9, 0.95, 1.02);
  return g * (0.8 - 0.13 * thick);
}

// ---------------------------------------------------------------- specks: drops landing on sand
// One grid of cells; each cell takes a drop every P seconds (P its own), at a place of its own in the cell, if the
// record's rain at that moment says so. A pixel looks at the four cells round it and at each one's last two drops.
// A drop darkens a ragged speck of sand at once and soaks in, fading over a few seconds (gone before its cell's
// third drop, so nothing pops).
float specks(vec2 p, float zone, float aa) {
  float o = 0.0;
  const float C = 13.0;
  vec2 g = p / C - 0.5;
  ivec2 b0 = ivec2(floor(g));
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    ivec2 c = b0 + ivec2(i, j);
    vec3 r1 = h3(c, 7);
    float P = 2.6 + 3.2 * r1.x;
    float ph = r1.y * P;
    float k = floor((uT + ph) / P);
    for (int s = 0; s < 2; s++) {
      float kk = k - float(s);
      vec3 r2 = h3(c, 7919 + int(kk) * 13 + 3);
      float tk = kk * P - ph;
      float age = uT - tk;
      if (age < 0.0) continue;
      if (r2.x >= rainAt(tk) * zone * 0.6) continue;
      vec2 d = p - (vec2(c) + 0.5 + r2.yz) * C;
      float dl = length(d);
      vec3 r3 = h3(c, 7919 + int(kk) * 13 + 5);
      float R = 0.6 + 1.1 * r3.x * r3.x;
      if (dl > R * 1.9 + aa) continue;
      // a ragged edge: the sand's own grain breaks it up (no clean disc)
      float Rr = R * (0.75 + 0.9 * nz(p + r3.yz * 40.0, 1.3).x);
      float spot = 1.0 - ss(Rr * 0.55 - aa, Rr * 1.15 + aa, dl);
      float life = ss(0.0, 0.05, age) * (1.0 - ss(0.5 * P, 1.9 * P, age));
      o = max(o, spot * life);
    }
  }
  return o;
}

// ---------------------------------------------------------------- the wetness field's marks
// scattered drop stains that have stayed: each one is on once the wetness level has passed its own threshold, and
// spreads as the level goes on rising (so the wet ground arrives drop by drop and merges)
float marks(vec2 p, float lvl, float aa) {
  float w = 0.0;
  const float C = 10.0;
  vec2 g = p / C - 0.5;
  ivec2 b0 = ivec2(floor(g));
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    ivec2 c = b0 + ivec2(i, j);
    vec3 r = h3(c, 911);
    float grow = sat((lvl - r.x * 0.9) / 0.12);
    if (grow <= 0.0) continue;
    vec3 r2 = h3(c, 913);
    vec2 d = p - (vec2(c) + 0.5 + r.yz) * C;
    float R = (0.8 + 1.7 * r2.x * r2.x) * (0.6 + 0.5 * grow) * (0.7 + 0.8 * nz(p + r2.yz * 30.0, 1.6).y);
    w = max(w, 1.0 - ss(R * 0.5 - aa, R * 1.2 + aa, length(d)));
  }
  return w;
}

// ---------------------------------------------------------------- rings on water
// a grid of its own (rings spread wider than a speck's cell): each cell a drop every second or so, if it rains. Two
// crests per drop, spreading and fading. out: xy the surface's slope (per CSS px), z the crests
vec3 rings(vec2 p, float zone) {
  vec3 o = vec3(0.0);
  const float C = 20.0;
  vec2 g = p / C - 0.5;
  ivec2 b0 = ivec2(floor(g));
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    ivec2 c = b0 + ivec2(i, j);
    vec3 r1 = h3(c, 4001);
    float P = 0.8 + 1.1 * r1.x;
    float ph = r1.y * P;
    float k = floor((uT + ph) / P);
    for (int s = 0; s < 2; s++) {
      float kk = k - float(s);
      vec3 r2 = h3(c, 4003 + int(kk) * 7);
      float tk = kk * P - ph;
      float age = uT - tk;
      if (age < 0.0 || age > 1.7 || r2.x >= rainAt(tk) * zone * 1.15) continue;
      vec2 d = p - (vec2(c) + 0.5 + 0.9 * (r2.yz - 0.5)) * C;
      float dl = length(d);
      vec2 dir = d / max(dl, 0.01);
      for (int n = 0; n < 2; n++) {
        float ag = age - float(n) * 0.26;
        if (ag <= 0.0) continue;
        float R = 0.6 + 12.5 * sqrt(ag);
        float wd = 1.0 + 0.6 * ag;
        float x = (dl - R) / wd;
        float amp = pow(1.0 - ag / 1.7, 1.5) * (n == 0 ? 1.0 : 0.6);
        float e = exp(-x * x);
        o.xy += dir * (-2.0 * x / wd) * e * amp;
        o.z += e * amp;
      }
    }
  }
  return o;
}

// ---------------------------------------------------------------- the passage's plan, down the page
// green cover from the record (for the readouts) and the growth level that gives it (calibrated), between the marks
// (geometric between the marks: the growth level runs over an order of magnitude, and an even ramp would close the
// cover in the first tenth of a stretch)
float gmix(float a, float b, float t) { return exp(mix(log(a), log(b), t)); }
float atMarks(float u, vec4 v, float before) {
  if (u < uMarkU.x) return mix(before, v.x, ss(uMarkU.x - 0.22, uMarkU.x, u));
  if (u < uMarkU.y) return gmix(v.x, v.y, ss(uMarkU.x, uMarkU.y, u));
  if (u < uMarkU.z) return gmix(v.y, v.z, ss(uMarkU.y, uMarkU.z, u));
  if (u < uMarkU.w) return gmix(v.z, v.w, (u - uMarkU.z) / (uMarkU.w - uMarkU.z));
  return v.w;
}
// the stream's line down the page (CSS px from the left), meandering
float midX(float y, float W) {
  float u = y / uVH;
  return W * (0.5 + 0.16 * sin(u * 1.7 + 0.4) + 0.06 * sin(u * 4.3 + 2.1));
}

// the wind's gusts, travelling across the ground: 0..1
float gust(vec2 p) {
  vec2 nr = vec2(-uWind.y, uWind.x);
  vec2 bf = vec2(dot(p, uWind), dot(p, nr));
  float c = 70.0 + 110.0 * uWindK;
  float g1 = nz(vec2(bf.x - c * uT, bf.y * 0.14), 55.0).x;
  float g2 = nz(vec2(bf.x - 0.85 * c * uT + 300.0, bf.y * 0.22 + 90.0), 30.0).y;
  float env = nz(vec2(bf.x - 0.9 * c * uT, bf.y * 0.25) + vec2(700.0, 30.0), 420.0).z;
  return ss(0.52, 0.76, 0.6 * g1 + 0.4 * g2 + 0.25 * (env - 0.5)) * (0.25 + 0.75 * uWindK) * ss(0.42, 0.62, env);
}

// ---------------------------------------------------------------- the sea
// the water's colour at p; water (out) 0..1 where the swash has reached, negative just above it (the wet shine)
vec3 sea(vec2 p, float u, float aa, out float water) {
  float ys = uShoreU * uVH + 0.035 * uVH * sin(p.x / 760.0 + 1.3) + 0.03 * uVH * (nz(vec2(p.x, 0.0), 420.0).x - 0.5) * 2.0;
  float sw = sin(uT * TAU / 7.0 + p.x / 520.0) * 0.5 + 0.5;
  // the swash's edge is never a ruled line: it scallops along the beach and the scallops drift
  float edgeY = ys - (6.0 + 22.0 * sw * sw) - 9.0 * (nz(vec2(p.x + uT * 6.0, uT * 3.0), 34.0).x - 0.5) * 2.0
              - 4.0 * (nz(vec2(p.x * 1.0 + 40.0, uT * 9.0), 9.0).y - 0.5) * 2.0;
  float dy = p.y - edgeY;
  // the film of the swash thins to nothing at its edge: no line, the wet sand shows through it
  water = ss(-1.0, 7.0, dy);
  if (water <= 0.0) { water = -ss(-70.0, 0.0, dy); return vec3(0.0); }
  float depth = max(0.0, (p.y - ys) / uVH);
  vec2 bedR = ripple(p, 0.0);
  vec3 bed = mix(WET_SAND, SAND_MID * 0.8, 0.35) * (0.8 + 0.2 * bedR.x);
  // the surface: the sand's ripples, now moving toward the shore; a longer swell further out
  float s = -uT * 2.6;
  vec2 sr = ripple(p, s);
  vec2 sl = RN * sr.y * (TAU / LAM) * 0.9;
  float th2 = TAU * dot(p, RN) / (LAM * 3.3) + TAU * 1.6 * (nz(p, 900.0).y - 0.5) - uT * 1.5;
  sl += RN * (-sin(th2)) * 0.25 * ss(0.05, 0.3, depth);
  // caustics on the bed in the shallows
  float c2 = sin(TAU * dot(p, vec2(0.83, 0.55)) / 31.0 - uT * 1.9 + 3.0 * nz(p, 120.0).y);
  float caus = pow(sat(1.0 - abs(sr.x + c2) * 0.6), 4.0);
  float kd = 1.0 - exp(-depth * 5.5);
  vec3 body = mix(mix(TURQ_L, TURQ, ss(0.0, 0.35, kd)), TURQ_D, ss(0.3, 0.7, kd));
  body = mix(body, mix(DEEP_L, DEEP, ss(0.0, 0.5, depth - 0.3)), ss(0.18, 0.42, depth));
  vec3 col = mix(bed * (1.0 + 0.9 * caus * (1.0 - kd)), body, sat(0.18 + kd * 1.05));
  // light on the surface: the sky in the faces turned up, a glint where a face meets the sun
  vec3 n = normalize(vec3(-sl, 1.0));
  vec3 rf = reflect(vec3(0.0, 0.0, -1.0), n);
  float spec = pow(sat(dot(rf, LIGHT)), 40.0);
  float sparkle = ss(0.66, 0.74, nz(p + vec2(uT * 11.0, -uT * 7.0), 16.0).x) * ss(0.6, 0.72, nz(p * 1.7 - vec2(uT * 5.0, uT * 9.0), 3.2).y);
  float fres = 0.03 + 0.35 * pow(1.0 - sat(n.z), 2.0);
  col = mix(col, SKY_BLUE, fres * 0.5);
  col += SUN * spec * sparkle * 2.2 * ss(-0.02, 0.05, depth);
  col *= 1.0 + 0.12 * sr.x * (1.0 - kd * 0.6);
  // the swash: thin water over the sand at its edge (the bed shows, a little of the sky), its edge broken by foam:
  // bubbles gathered in clots and strands that come and go with the wash, lace further back
  float film = ss(0.0, 30.0, dy);
  col = mix(mix(bed * 0.92, SKY_BLUE * 0.5 + bed * 0.6, 0.18), col, film);
  float fA = nz(p * vec2(1.0, 1.6) + vec2(uT * 7.0, uT * 2.0), 5.0).x;
  float fB = nz(p * vec2(0.6, 1.0) - vec2(uT * 3.0, 0.0) + 50.0, 18.0).y;
  float clots = ss(0.5, 0.66, fA * 0.55 + fB * 0.45);
  float edgeFoam = ss(0.0, 3.0, dy) * (1.0 - ss(3.0, 9.0 + 10.0 * sw * fB, dy)) * clots;
  float bub = ss(0.62, 0.72, nz(p + vec2(uT * 4.0, uT * 1.0), 1.6).z);
  float fil = abs(nz(p * vec2(1.0, 2.0) + vec2(uT * 3.0, uT * 5.0), 14.0).y - 0.5);
  float lace = (1.0 - ss(8.0, 60.0 + 30.0 * sw, dy)) * (1.0 - ss(0.012, 0.04, fil)) * ss(2.0, 10.0, dy) * ss(0.35, 0.6, fB);
  float foam = sat(edgeFoam * (0.55 + 0.45 * bub) + lace * 0.55 * (0.5 + 0.5 * bub));
  col = mix(col, FOAM, foam * 0.85);
  return col;
}

void main() {
  vec2 fc = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 p = fc / uScale + vec2(0.0, uPan);
  float aa = 0.6 / uScale;  // about a device pixel, CSS px
  float W = uRes.x / uScale;
  float u = p.y / uVH;
  if (u <= 0.0) { outColor = vec4(uTop, 1.0); return; }
  if (u >= uLen || uDebug == 1.0) { outColor = vec4(uDeep, 1.0); return; }

  // ---- the light: sun, and the gloom moving in on the record's wind, thickening into the rain's overcast
  float cover = 0.1 + 0.9 * ss(0.12, 0.92, u);
  cover *= 1.0 - 0.72 * ss(2.2, 2.95, u);
  cover = mix(cover, 0.08, ss(3.0, 3.5, u));
  vec2 drift = uWind * uT * 30.0;
  float gap = cloudGap(p, drift);
  float thr = mix(0.2, 0.86, cover);
  float sunK = ss(thr - 0.075, thr + 0.075, gap);
  float thick = sat((thr - gap) / 0.2);
  vec4 cA = nz(p, 700.0);   // the lie of the land: fixed to the page

  // ---- the sand: ripple shading from the height field (flattened where the sun is gone)
  vec2 rp = ripple(p, 0.0);
  float h = rp.x;
  vec2 grad = RN * rp.y * (TAU / LAM) * 1.5;   // the ripples stand about a twelfth of their spacing
  vec3 N = normalize(vec3(-grad, 1.0));
  float sh0 = dot(N, LIGHT) / LIGHT.z;
  float s = mix(1.0 + 0.35 * (sh0 - 1.0), sh0, sunK);
  vec3 grain = h3(ivec2(fc), 17);
  float mott = nz(p, 34.0).z - 0.5;
  vec3 sand = sandRamp(s) * (1.0 + 0.08 * (grain.x - 0.5) + 0.1 * mott) * (1.0 - 0.07 * ss(-0.2, -0.9, h));

  if (uDebug == 2.0) { outColor = vec4(toSRGB(mix(shadeOf(sand, thick), sand, sunK)), 1.0); return; }

  // ---- the water's plan (computed for every pixel: the derivatives need uniform control flow)
  // threads: level lines of a noise stretched down the page, pulled in toward the stream as they go
  float xm = midX(p.y, W);
  float conv = 1.0 + 0.9 * ss(1.7, 2.9, u);
  float NR = nz(vec2(xm + (p.x - xm) * conv, p.y * 0.2) + vec2(57.0, 0.0), 120.0).x;
  float gR = max(length(vec2(dFdx(NR), dFdy(NR))) * uScale, 1e-5);
  // the braids: a belt of water that meanders with the stream and widens, split by long bars (where a second
  // stretched noise is high)
  float NB = nz(vec2((p.x - xm) * 1.0, p.y * 0.15) + vec2(300.0, 11.0), 36.0).y;
  float gB = max(length(vec2(dFdx(NB), dFdy(NB))) * uScale, 1e-5);
  // the trough water's field
  float sheet = ss(1.0, 1.42, u) * (1.0 - ss(1.85, 2.45, u)) * (0.7 + 0.3 * uAcc);
  float macro = cA.z * 0.5 + nz(p, 90.0).w * 0.5;
  // CSS px from a thread's line (first order; held finite on the ridges between threads, where the slope vanishes)
  float dRc = abs(NR - 0.5) / max(gR, 0.0016);
  // (in the hollows the troughs brim over into sheets, the ripples' crests standing out of them)
  float wdT = sheet * (0.55 + 0.75 * ss(0.55, 0.36, macro)) - (0.5 + 0.5 * h) * 0.8 - (macro - 0.5) * 0.9 - 0.12 + 0.3 * exp(-dRc / 24.0) * sheet;
  float fwT = max(fwidth(wdT), 1e-4);

  float dW = 1e4;       // signed CSS px to the nearest running water (negative in it)
  float dG = 1e4;       // the same, for the grass: threads that have dried still green their line
  float flowK = 0.0;
  if (u > 1.15 && u < uShoreU + 0.3) {
    float wobble = 0.6 + 0.8 * nz(p, 130.0).y;
    // (a thread thins out where its line turns back on itself: two threads rising from one spring, never a hairpin)
    float wR = 4.2 * ss(1.18, 2.3, u) * wobble * ss(0.0009, 0.0024, gR);
    float far = abs(p.x - xm);
    float dryR = ss(2.75, 3.2, u) * ss(0.06 * W, 0.2 * W, far);
    // (a thread that has dried is no longer water, but the grass still follows its line)
    dW = dRc - wR * (1.0 - dryR) + 3.0 * dryR;
    dG = dRc - max(wR, 1.2);
    // the belt
    float B = (2.0 + W * (0.02 * ss(1.7, 2.3, u) + 0.06 * ss(2.2, 3.0, u) + 0.04 * ss(3.0, 3.4, u) + 0.035 * ss(3.4, 3.75, u)))
            * (0.8 + 0.4 * nz(vec2(p.x * 0.2, p.y), 160.0).x) * ss(1.6, 1.85, u);
    float dBelt = far - B;
    // the bars: only where the belt is wide enough to hold them, fewer toward the mouth
    float barT = 0.6 + 0.25 * (1.0 - ss(30.0, 90.0, B)) + 0.3 * ss(3.4, 3.65, u) + 0.3 * ss(0.5 * B, 0.9 * B, far);
    float dBar = (NB - barT) / gB;
    // (the banks are never ruled: they wander by a few px)
    float dS = max(dBelt, dBar) + 5.0 * (nz(p, 14.0).x - 0.5) * ss(8.0, 30.0, B);
    dW = min(dW, dS);
    dG = min(dG, dS);
    flowK = ss(1.3, 1.7, u);
  }
  float run = 1.0 - ss(-aa, aa, dW);
  float tw = ss(-fwT, fwT, wdT) * ss(0.95, 1.1, u);
  float water = max(run, tw);

  // ---- wetness: the front creeps with the accumulated rain, down the ripples (troughs first); stains stay
  float front = 1.0 - 0.12 * uAcc;
  float lvl = (u - front) / 0.32 + 0.9 * (cA.w - 0.5) + 0.25 * (nz(p, 26.0).x - 0.5);
  float wetC = ss(0.0, 0.5, lvl - 0.3 * h);
  float wet = wetC;
  if (lvl > -0.9 && wetC < 1.0) wet = max(wet, marks(p, sat(lvl * 0.8 + 0.7), aa));
  wet = max(wet, (1.0 - ss(0.0, 26.0, dW)) * ss(1.25, 1.5, u));

  // ---- fresh drops on the sand
  float rainZone = ss(0.6, 0.95, u) * (1.0 - ss(2.25, 2.85, u));
  float sp = 0.0;
  if (rainZone > 0.0 && water < 1.0 && uDebug != 3.0) sp = specks(p, rainZone, aa) * (1.0 - water);

  // wet sand: darker, cooler, greyer; its ripples carried by the sheen of the sky on the faces turned to it
  vec3 wetSand = mix(WET_SAND_SH, WET_SAND, ss(0.3, 1.25, s)) * (1.0 + 0.05 * (grain.x - 0.5)) * (1.0 + 0.08 * mott);
  float tilt = dot(grad, LXY);
  vec3 skyC = mix(mix(SKY_RAIN, SKY_CLEAR, ss(1.9, 3.1, u)), SKY_BLUE, ss(2.9, 3.6, u) * 0.45);
  vec3 sheen = skyC * (0.035 + 0.11 * ss(-0.1, 0.5, tilt) + 0.03 * (1.0 - ss(0.0, 6.0, abs(dW))));
  vec3 col = mix(sand, wetSand + sheen, wet);
  // a fresh speck: wetter than the wet around it, and much darker than dry sand
  col = mix(col, col * vec3(0.56, 0.52, 0.5), sp * mix(0.9, 0.5, wet));

  // ---- water: the bed through it, the sky in it, rings where drops land, the surface running downstream
  if (water > 0.0) {
    float dep = sat(-dW / 14.0) * run + 0.3 * tw;
    vec3 bedW = mix(wetSand * 0.8, RIVER, dep * run) * vec3(0.92, 0.97, 1.03);
    // near the sea the stream runs clear over pale sand, with the sea's colour coming into it
    bedW = mix(bedW, mix(SAND_MID * 0.5, mix(SAND_MID * 0.4, TURQ_L * 0.8, 0.6), sat(dep * 1.2)), ss(3.3, 3.72, u));
    vec3 rg = (rainZone > 0.0 && uDebug != 3.0) ? rings(p, rainZone) : vec3(0.0);
    // the surface downstream: a streaked pattern carried down at the threads' pace
    vec2 fp = vec2(p.x + 0.3 * (p.x - xm) * 0.0, (p.y - uT * 52.0) * 0.16);
    vec4 fn = nz(fp + vec2(0.0, 900.0), 4.0);
    vec4 fm = nz(vec2(p.x, (p.y - uT * 40.0) * 0.3) + 33.0, 9.0);
    vec2 fsl = ((fn.xy - 0.5) * vec2(0.55, 0.1) + (fm.xy - 0.5) * vec2(0.3, 0.1)) * flowK * run * (0.4 + 0.6 * dep);
    vec2 sl = rg.xy * 0.55 + fsl;
    float skyv = nz(p * 0.5 - drift * 0.5, 300.0).y;
    float refl = mix(0.74, 0.34, ss(2.1, 3.0, u)) * (1.0 - 0.35 * dep);
    float lit = refl * (1.0 + 3.2 * dot(sl, LXY) + 7.0 * dot(sl, sl)) * (0.75 + 0.6 * (skyv - 0.5));
    vec3 wcol = mix(bedW, skyC, sat(lit));
    wcol += skyC * rg.z * 0.3;
    // where the sun is back, a glint on the running surface
    wcol += SUN * pow(sat(fn.z * 1.6 - 0.75), 3.0) * 0.6 * sunK * run * ss(2.4, 2.9, u);
    // the dark meniscus at the edge
    float men = (1.0 - ss(0.0, 1.6, -dW)) * run + (1.0 - ss(0.0, 2.0 * fwT, wdT)) * tw * (1.0 - run);
    wcol *= 1.0 - 0.3 * men;
    col = mix(col, wcol, water);
  }

  // ---- the grass: out from the water's edge, its reach set by the record's greenness at the marks
  float cov = 0.0;
  if (u > 1.25 && uDebug != 4.0) {
    float shoreY = uShoreU * uVH + 0.035 * uVH * sin(p.x / 760.0 + 1.3);
    float greenEnd = shoreY - 0.075 * uVH + 0.04 * uVH * (cA.y - 0.5) * 2.0;
    float A = atMarks(u, uMarkA, -0.4);
    float reach = 0.3 + 1.1 * ss(0.3, 0.7, nz(p * vec2(1.0, 0.6), 190.0).x);
    float cL = A * (1.0 + 0.6 * (nz(p, 55.0).z - 0.5) * 2.0) - max(dG, 0.0) / (110.0 * reach);
    cL *= 1.0 - ss(greenEnd - 0.12 * uVH, greenEnd + 0.03 * uVH, p.y);
    cL *= ss(-2.5, 0.5, dW);                       // (blades lie a little way over the water)
    cL = min(cL, 1.0);
    if (cL > 0.0) {
      // the tile, sampled at a slant (its lattice never lines up with the page); the gusts lean the tips downwind:
      // two steps toward the part of a blade that now lies over this point
      float G = gust(p);
      vec2 lean = uWind * G * 5.0;
      const float ca = 0.9165, sa = 0.4;
      mat2 TR = mat2(ca, sa, -sa, ca);
      vec2 bt = TR * p / TILE;
      vec2 lb = TR * lean / TILE;
      float lod = uBladeLod;
      vec4 a0 = textureLod(uBladeA, bt, lod);
      float h0 = a0.r / max(a0.a, 0.004);
      vec4 a1 = textureLod(uBladeA, bt - lb * h0, lod);
      float h1 = a1.r / max(a1.a, 0.004);
      vec2 bq = bt - lb * h1;
      vec4 tA = textureLod(uBladeA, bq, lod);
      vec4 tB = textureLod(uBladeB, bq, lod);
      vec3 vA = tA.rgb / max(tA.a, 0.004);
      vec3 vB = tB.rgb / max(tB.a, 0.004);
      // a blade shows once the cover passes its rank, from its base up as it grows
      float gA = cL - vA.y, gB2 = cL - vB.y;
      float okA = ss(0.0, 0.03, gA) * ss(0.04, -0.02, vA.z - sat(0.2 + gA * 5.0));
      float okB = ss(0.0, 0.03, gB2) * ss(0.04, -0.02, vB.z - sat(0.2 + gB2 * 5.0));
      float cvA = tA.a * okA, cvB = tB.a * okB;
      vec3 bl = cvA > 0.02 ? vA : vB;
      float grown = cvA > 0.02 ? gA : gB2;
      cov = cvA > 0.02 ? cvA + (1.0 - cvA) * cvB : cvB;
      // the ground under the grass: darker with what grows on it, and in the blades' shade
      float dense = textureLod(uBladeA, bq, lod + 4.0).a * ss(0.0, 0.7, cL);
      vec4 sN = textureLod(uBladeA, bq + TR * vec2(LXY.x, LXY.y) * (3.5 / TILE), lod);
      float hN = sN.r / max(sN.a, 0.004);
      float shN = sN.a * ss(0.0, 0.05, cL - sN.g / max(sN.a, 0.004)) * mix(0.25, 0.55, sunK);
      vec3 under = mix(col, col * vec3(0.62, 0.66, 0.5), ss(0.05, 0.6, cL) * (1.0 - water));
      under *= 1.0 - 0.38 * dense - shN * ss(0.0, 0.1, hN);
      // a blade: its own tone (from its rank), patches toward the olive of the hills, fresh yellow-green when young;
      // dark into its base, lit toward its tip, paler on its underside where the gust lays it over
      float tone = fract(bl.y * 37.13);
      float patchK = nz(p, 700.0).w * 0.7 + nz(p + 70.0, 160.0).z * 0.3;
      vec3 base = tone < 0.5 ? mix(GR_D, GR_M, tone * 2.0) : mix(GR_M, GR_L, tone * 2.0 - 1.0);
      base = mix(base, mix(GR_O, GR_O2, tone), ss(0.38, 0.66, patchK) * 0.8);
      base = mix(base, GR_Y, ss(0.5, 0.25, patchK) * 0.35);
      base = mix(base, GR_Y, 0.45 * (1.0 - ss(0.0, 0.3, grown)));
      float hh = bl.x;
      vec3 bc = mix(GR_SH, base, ss(0.0, 0.42, hh));
      bc = mix(bc, GR_TIP, ss(0.5, 1.0, hh) * mix(0.15, 0.5, sunK));
      // in the shade of a taller blade
      bc *= 1.0 - 0.35 * ss(0.12, 0.35, hN - hh) * sN.a;
      float flip = ss(fract(bl.y * 91.7) - 0.12, fract(bl.y * 91.7) + 0.12, G * (0.35 + 0.8 * hh));
      bc = mix(bc, GR_U, 0.38 * flip);
      bc = mix(bc, GR_U, 0.04 * G);
      col = mix(under, bc, cov);
    }
  }
  if (uDebug == 7.0) { outColor = vec4(cov, water, 0.0, 1.0); return; }

  // ---- the shore and the sea
  if (u > uShoreU - 0.2 && uDebug != 5.0) {
    float wtr;
    vec3 sc = sea(p, u, aa, wtr);
    if (wtr < 0.0) col = mix(col, col * 0.82 + SKY_BLUE * 0.1, -wtr);
    else col = mix(col, sc, wtr);
  }

  // ---- the light over everything
  col = mix(shadeOf(col, thick), col, sunK);
  // the sunlit green a little warmer
  col *= mix(vec3(1.0), vec3(1.04, 1.02, 0.94), sunK * cov);
  vec3 o = toSRGB(col);
  // seamless into the flat grounds above and below
  float top = ss(0.035, 0.42, u + 0.05 * (nz(vec2(p.x, 0.0), 400.0).x - 0.5));
  float bot = ss(uLen - 0.42, uLen - 0.04, u + 0.05 * (nz(vec2(p.x, 7.0), 400.0).y - 0.5));
  o = mix(uTop, o, top);
  o = mix(o, uDeep, bot);
  o += (grain.y - grain.z) * uDither / 255.0 * top * (1.0 - bot);
  outColor = vec4(o, 1.0);
}
`;
}
